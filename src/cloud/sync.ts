import type { FastifyInstance } from "fastify";
import type { Auth } from "./auth.ts";
import { rows } from "./store.ts";
import { digest, id, problem } from "./security.ts";
import {
  cloudCollections,
  tokenFields,
  type CloudRecord,
} from "../shared/cloud-sync.ts";
import { Decimal } from "decimal.js";
import { dashboardQuery, dashboardRollup, type CloudUsageDay } from "../server/cloud-usage-dashboard.ts";
import { Dataset, dateRange, addDays } from "../server/usage-summary.ts";
import { encodeApi, type JsonObject } from "../server/profile.ts";
import { sessionUsage } from "../server/session-usage.ts";
import { hourlyUsage } from "../server/hourly-activity.ts";
const collections = new Set<string>(cloudCollections);
export function decimalCost(value: unknown) {
  if (value == null) return null;
  if (
    !["number", "string"].includes(typeof value) ||
    String(value).length > 128
  )
    throw problem(400, "费用格式不正确");
  let amount: Decimal;
  try {
    amount = new Decimal(value as string);
  } catch {
    throw problem(400, "费用格式不正确");
  }
  if (
    !amount.isFinite() ||
    amount.decimalPlaces() > 30 ||
    amount.abs().gte("1e35")
  )
    throw problem(400, "费用精度不正确");
  return amount.toFixed();
}
function count(value: unknown, field: string) {
  if (value === null || value === undefined) return null;
  if (typeof value === "number" && !Number.isSafeInteger(value))
    throw problem(400, field + " 不是精确整数");
  const text = String(value);
  if (!/^\d{1,19}$/.test(text) || BigInt(text) > 9223372036854775807n)
    throw problem(400, field + " 超出范围");
  return text;
}
export function checkRecord(record: CloudRecord) {
  if (
    !record ||
    !collections.has(record.collection) ||
    !/^([a-f0-9]{64})$/.test(record.key) ||
    !record.payload ||
    Array.isArray(record.payload) ||
    typeof record.payload !== "object"
  )
    throw problem(400, "同步记录不正确");
  if (record.collection !== "events") return;
  const p = record.payload as Record<string, any>;
  for (const field of ["id", "source", "model", "at"])
    if (typeof p[field] !== "string") throw problem(400, "用量字段不完整");
  if (
    p.id.length > 1024 ||
    p.source.length > 40 ||
    p.model.length > 255 ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(p.at) ||
    !Number.isFinite(Date.parse(p.at)) ||
    new Date(p.at).toISOString() !== p.at
  )
    throw problem(400, "用量身份或时间不正确");
  for (const key of tokenFields) count(p[key], key);
  if (
    p.input != null &&
    p.output != null &&
    p.total != null &&
    BigInt(p.total) !== BigInt(p.input) + BigInt(p.output)
  )
    throw problem(400, "总 Token 必须等于完整输入加完整输出");
  if (p.input != null && p.cached != null && BigInt(p.cached) > BigInt(p.input))
    throw problem(400, "缓存不能超过输入 Token");
  if (
    p.output != null &&
    p.reasoning != null &&
    BigInt(p.reasoning) > BigInt(p.output)
  )
    throw problem(400, "推理不能超过输出 Token");
  decimalCost(p.cost);
  if (
    p.currency != null &&
    (typeof p.currency !== "string" || p.currency.length > 8)
  )
    throw problem(400, "币种不正确");
}
// Only committed snapshots contribute. An interrupted/retried upload never
// changes visible data. Stable source/id identities deduplicate across devices.
const visible = `SELECT m.*,ROW_NUMBER() OVER(PARTITION BY m.event_key ORDER BY s.committed_at DESC,m.device_id) AS rank_no
 FROM usage_metrics m JOIN devices d ON d.current_snapshot=m.snapshot_id AND d.id=m.device_id
 JOIN sync_snapshots s ON s.id=m.snapshot_id WHERE m.account_id=? AND s.status='committed'`;
const tokenColumns = { input: "input_tokens", output: "output_tokens", cached: "cached_tokens", reasoning: "reasoning_tokens", total: "total_tokens" };
const dashboardEvents = `
  SELECT v.at,v.source,v.model,v.duration_ms,
    ${Object.entries(tokenColumns).map(([key, column]) => `v.${column} AS \`${key}\``).join(",")},
    COALESCE(v.details->>'$.provider','') provider,
    COALESCE(v.details->>'$.project','') project,
    COALESCE(v.details->>'$.agent','') agent,
    COALESCE(v.details->>'$.status','') status,
    COALESCE(v.details->>'$.session','') session_id,
    COALESCE(v.details->>'$.requested_model','') requested_model,
    DATE_FORMAT(CONVERT_TZ(STR_TO_DATE(LEFT(v.at,19),'%Y-%m-%dT%H:%i:%s'),'+00:00','+08:00'),'%Y-%m-%d') day
  FROM (${visible}) v WHERE rank_no=1`;
const filterDashboard = (params: JsonObject) => {
  const where: string[] = [], args: string[] = [];
  if (params.models && (params.models.length > 60 || params.models.some((model: unknown) => typeof model !== "string" || model.length > 300)))
    throw problem(400, "模型筛选格式不正确");
  for (const field of ["source", "provider", "project"]) {
    const value = params[field];
    if (typeof value === "string" && value) { where.push(field + "=?"); args.push(value); }
  }
  const models = params.models?.filter(Boolean) || [];
  if (models.length) { where.push("model IN (" + models.map(() => "?").join(",") + ")"); args.push(...models); }
  return { where, args };
};
export async function syncRoutes(app: FastifyInstance, auth: Auth) {
  const store = auth.store;
  app.post("/api/sync/snapshots", async (request) => {
    const device = await auth.device(request),
      b = request.body as any;
    if (!Number.isInteger(b.pages) || b.pages < 1 || b.pages > 100000)
      throw problem(400, "同步页数不正确");
    const snapshot = id();
    await store.transaction(async (db) => {
      // Serialize per device, bound abandoned generations.
      await rows(db, "SELECT id FROM devices WHERE id=? FOR UPDATE", [
        device.id,
      ]);
      await db.execute(
        "DELETE FROM sync_snapshots WHERE device_id=? AND status='uploading'",
        [device.id],
      );
      await db.execute(
        "INSERT INTO sync_snapshots(id,account_id,device_id,expected_pages,created_at) VALUES(?,?,?,?,?)",
        [snapshot, device.account_id, device.id, b.pages, Date.now()],
      );
    });
    return { id: snapshot };
  });
  app.put<{ Params: { id: string; page: string } }>(
    "/api/sync/snapshots/:id/pages/:page",
    async (request) => {
      const device = await auth.device(request),
        b = request.body as any,
        page = Number(request.params.page);
      if (
        !Number.isInteger(page) ||
        page < 0 ||
        !Array.isArray(b.records) ||
        b.records.length > 256
      )
        throw problem(400, "同步批次不正确");
      b.records.forEach(checkRecord);
      const hash = digest(JSON.stringify(b.records));
      await store.transaction(async (db) => {
        const [snapshot] = await rows(
          db,
          "SELECT * FROM sync_snapshots WHERE id=? AND device_id=? AND account_id=? FOR UPDATE",
          [request.params.id, device.id, device.account_id],
        );
        if (
          !snapshot ||
          snapshot.status !== "uploading" ||
          Number(snapshot.created_at) < Date.now() - 1800000 ||
          page >= snapshot.expected_pages
        )
          throw problem(409, "同步已过期或页号不正确");
        const [old] = await rows(
          db,
          "SELECT digest FROM sync_pages WHERE snapshot_id=? AND page_no=?",
          [snapshot.id, page],
        );
        if (old) {
          if (old.digest !== hash) throw problem(409, "重试批次内容不一致");
          return;
        }
        const records = b.records as CloudRecord[];
        const rawRows: (string | number | null)[][] = [];
        const usageRows: (string | number | null)[][] = [];
        for (const [position, record] of records.entries()) {
          const payload = JSON.stringify(record.payload);
          rawRows.push([device.account_id, device.id, snapshot.id, page, position, record.collection, record.key, payload]);
          if (record.collection !== "events") continue;
          const p = record.payload;
          usageRows.push([
            device.account_id, device.id, snapshot.id, digest(String(p.source) + "\0" + String(p.id)),
            String(p.source), String(p.model), String(p.at), count(p.input, "input"), count(p.output, "output"),
            count(p.cached, "cached"), count(p.reasoning, "reasoning"), count(p.total, "total"),
            count(p.duration_ms, "duration_ms"), decimalCost(p.cost), p.currency ? String(p.currency) : null, payload,
          ]);
        }
        if (rawRows.length) await db.execute(
          "INSERT INTO sync_records VALUES " + rawRows.map(() => "(?,?,?,?,?,?,?,?)").join(","),
          rawRows.flat(),
        );
        if (usageRows.length) await db.execute(
          "INSERT INTO usage_metrics VALUES " + usageRows.map(() => "(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)").join(","),
          usageRows.flat(),
        );
        await db.execute("INSERT INTO sync_pages VALUES(?,?,?,?)", [
          snapshot.id,
          page,
          hash,
          b.records.length,
        ]);
      });
      return { ok: true, digest: hash };
    },
  );
  app.post<{ Params: { id: string } }>(
    "/api/sync/snapshots/:id/commit",
    async (request) => {
      const device = await auth.device(request);
      return store.transaction(async (db) => {
        // Device lock also serializes snapshot promotion against revocation.
        const [current] = await rows(
          db,
          "SELECT d.* FROM devices d JOIN accounts a ON a.id=d.account_id WHERE d.id=? AND d.revoked_at IS NULL AND a.status='active' FOR UPDATE",
          [device.id],
        );
        if (!current) throw problem(401, "设备授权已撤销");
        const [snapshot] = await rows(
          db,
          "SELECT * FROM sync_snapshots WHERE id=? AND device_id=? AND account_id=? FOR UPDATE",
          [request.params.id, device.id, device.account_id],
        );
        if (!snapshot) throw problem(404, "同步不存在");
        if (snapshot.status === "committed")
          return { ok: true, id: snapshot.id };
        if (Number(snapshot.created_at) < Date.now() - 1800000)
          throw problem(409, "同步已过期");
        const [pages] = await rows(
          db,
          "SELECT COUNT(*) n FROM sync_pages WHERE snapshot_id=?",
          [snapshot.id],
        );
        if (Number(pages.n) !== snapshot.expected_pages)
          throw problem(409, "同步尚未上传完整");
        const time = Date.now();
        await db.execute(
          "UPDATE sync_snapshots SET status='committed',committed_at=? WHERE id=?",
          [time, snapshot.id],
        );
        await db.execute(
          "UPDATE devices SET current_snapshot=?,last_sync=? WHERE id=?",
          [snapshot.id, time, device.id],
        );
        await store.audit(db, device.account_id, "sync.commit", snapshot.id);
        return { ok: true, id: snapshot.id };
      });
    },
  );
  app.get("/api/usage/summary", async (request) => {
    const account = request.headers.authorization ? { id: (await auth.device(request)).account_id } : await auth.account(request);
    const [result] = await rows(
      store.pool,
      `SELECT COUNT(*) requests,SUM(total_tokens) knownTotal,SUM(total_tokens IS NULL) unknownTotal,
      SUM(input_tokens) input,SUM(output_tokens) output,SUM(cached_tokens) cached,SUM(reasoning_tokens) reasoning,
      SUM(input_tokens IS NULL) unknownInput,SUM(output_tokens IS NULL) unknownOutput,
      SUM(cached_tokens IS NULL) unknownCached,SUM(reasoning_tokens IS NULL) unknownReasoning
      FROM (${visible}) v WHERE rank_no=1`,
      [account.id],
    );
    return {
      ...result,
      total:
        Number(result.unknownTotal) > 0 ? null : (result.knownTotal ?? "0"),
      tokenBasis: "complete-input-output",
    };
  });
  app.get("/api/usage/daily", async (request) => {
    const account = request.headers.authorization ? { id: (await auth.device(request)).account_id } : await auth.account(request);
    return {
      data: await rows(
        store.pool,
        `SELECT DATE_FORMAT(CONVERT_TZ(STR_TO_DATE(LEFT(at,19),'%Y-%m-%dT%H:%i:%s'),'+00:00','+08:00'),'%Y-%m-%d') day,
      COUNT(*) requests,SUM(total_tokens) knownTotal,SUM(total_tokens IS NULL) unknownTotal FROM (${visible}) v WHERE rank_no=1 GROUP BY day ORDER BY day DESC LIMIT 366`,
        [account.id],
      ),
    };
  });
  app.get<{ Querystring: JsonObject }>("/api/usage/dashboard", async (request, reply) => {
    const account = request.headers.authorization ? { id: (await auth.device(request)).account_id } : await auth.account(request);
    const params = dashboardQuery(request.query);
    const filters = filterDashboard(params);
    const source = typeof params.scope === "string" && params.scope !== "overview" ? params.scope : "";
    const recent = params.period === "24h" ? new Date(Date.now() - 86400000).toISOString() : "";
    const fields = Object.keys(tokenColumns).map(key => `SUM(\`${key}\`) AS \`${key}\`, SUM(\`${key}\` IS NULL) missing_${key}`).join(",");
    const grouped = await rows<CloudUsageDay & JsonObject>(store.pool,
      `SELECT day,source,provider,project,agent,model, MAX(at) at, COUNT(*) requests, ${fields},
        SUM(status IN ('error','failed','cancelled')) failures,
        SUM(IF(input IS NOT NULL AND cached IS NOT NULL,input,0)) pairedInput,
        SUM(IF(input IS NOT NULL AND cached IS NOT NULL,cached,0)) pairedCached,
        SUM(input IS NOT NULL AND cached IS NOT NULL) pairedRequests,
        SUM(total IS NULL OR cached IS NULL) missingNonCached,
        SUM(IF(total IS NOT NULL AND cached IS NOT NULL,total - cached,0)) nonCachedTotal
      FROM (${dashboardEvents}) dashboard_data ${source ? "WHERE source=?" : ""}
      GROUP BY day,source,provider,project,agent,model${recent ? ", dashboard_data.at >= ?" : ""} LIMIT 25001`,
      [account.id, ...(source ? [source] : []), ...(recent ? [recent] : [])]);
    if (grouped.length > 25000) throw problem(422, "账号用量维度过多，请选择单个工具查看");
    const dataset = new Dataset(grouped.map(row => dashboardRollup({
      ...row, knownTotal: row.total, unknownTotal: row.missing_total,
      unknownFields: { input: row.missing_input, output: row.missing_output, cached: row.missing_cached, reasoning: row.missing_reasoning, nonCachedTotal: row.missingNonCached },
    })));
    const snapshot = dataset.snapshot(params, 30, 366);
    const after = new Date(snapshot.range.start + "T00:00:00+08:00").toISOString();
    const before = new Date(addDays(snapshot.range.end, 1) + "T00:00:00+08:00").toISOString();
    const [events, [revision]] = await Promise.all([rows(store.pool, `SELECT at,source,agent,provider,model,requested_model,input,output,cached,reasoning,total,status,duration_ms FROM (${dashboardEvents}) dashboard_data
      WHERE at>=? AND at<?${source ? " AND source=?" : ""}${filters.where.length ? " AND " + filters.where.join(" AND ") : ""}
      ORDER BY at DESC LIMIT 100`,
      [account.id, recent || after, before, ...(source ? [source] : []), ...filters.args]),
    rows(store.pool, "SELECT MAX(s.committed_at) updatedAt FROM devices d JOIN sync_snapshots s ON s.id=d.current_snapshot WHERE d.account_id=?", [account.id])]);
    return reply.type("application/json").send(encodeApi({
      ...snapshot, query: params, events,
      dataSource: { kind: "cloud", message: "当前账号已同步的云端用量" },
      dataVersion: Number(revision?.updatedAt || 0),
      updatedAt: revision?.updatedAt ? new Date(Number(revision.updatedAt)).toISOString() : snapshot.updatedAt,
    }));
  });
  app.get<{ Params: { view: string }; Querystring: JsonObject }>("/api/usage/dashboard/:view", async (request, reply) => {
    const view = request.params.view;
    if (view !== "sessions" && view !== "hourly") throw problem(404, "用量视图不存在");
    const account = request.headers.authorization ? { id: (await auth.device(request)).account_id } : await auth.account(request);
    const params = dashboardQuery(request.query);
    const filters = filterDashboard(params);
    const scope = typeof params.scope === "string" ? params.scope : "overview";
    if (scope !== "overview") { filters.where.push("source=?"); filters.args.push(scope); }
    if (params.period !== "all") {
      const [start,end] = dateRange(30, params);
      filters.where.push("at>=?","at<?");
      filters.args.push(params.period === "24h" ? new Date(Date.now()-86400000).toISOString() : new Date(start+"T00:00:00+08:00").toISOString(),new Date(addDays(end,1)+"T00:00:00+08:00").toISOString());
    }
    const events = await rows(store.pool, `SELECT at,source,agent,provider,model,project,session_id AS \`session\`,input,output,cached,reasoning,total,status,duration_ms
      FROM (${dashboardEvents}) dashboard_data${filters.where.length ? " WHERE " + filters.where.join(" AND ") : ""} LIMIT 50001`,
      [account.id, ...filters.args]);
    if (events.length > 50000) throw problem(422, "明细超过五万条，请缩短时间范围");
    const data = view === "sessions"
      ? sessionUsage(new Dataset(events), { scope, params, limit: params.limit, projectTree: true })
      : { cells: hourlyUsage(events) };
    return reply.type("application/json").send(encodeApi(data));
  });
  app.get("/api/sync/snapshots", async (request) => {
    const account = await auth.account(request);
    return {
      data: await rows(
        store.pool,
        `SELECT s.id,s.device_id,s.committed_at,s.expected_pages,d.name FROM sync_snapshots s JOIN devices d ON d.current_snapshot=s.id WHERE s.account_id=? ORDER BY s.committed_at DESC`,
        [account.id],
      ),
    };
  });
  app.get<{ Params: { id: string; page: string } }>(
    "/api/sync/snapshots/:id/pages/:page",
    async (request) => {
      const account = await auth.account(request),
        page = Number(request.params.page);
      if (!Number.isInteger(page) || page < 0) throw problem(400, "页码不正确");
      const data = await rows(
        store.pool,
        `SELECT r.collection,r.record_key AS \`key\`,r.payload FROM sync_records r JOIN sync_snapshots s ON s.id=r.snapshot_id WHERE r.account_id=? AND r.snapshot_id=? AND r.page_no=? AND s.status='committed' ORDER BY r.position`,
        [account.id, request.params.id, page],
      );
      return { records: data };
    },
  );
}
