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
 JOIN sync_snapshots s ON s.id=m.snapshot_id WHERE m.account_id=?`;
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
