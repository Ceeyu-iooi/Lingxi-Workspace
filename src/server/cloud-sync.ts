import type { FastifyInstance } from "fastify";
import { hostname } from "node:os";
import { createReadStream, mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline";
import {
  ProfileStore,
  atomicJson,
  readJson,
  hash,
  uid,
  type JsonObject,
} from "./profile.ts";
import type { CloudRecord, CloudLinkState } from "../shared/cloud-sync.ts";
import { CLOUD_ORIGIN } from "../shared/cloud-service.ts";
interface Link {
  origin: string;
  token: string;
  deviceId: string;
  accountEmail: string;
  enabled: boolean;
  includeBusiness: boolean;
  lastSync: string | null;
}
const metricTables = [
  "current_model_prices",
  "value_fx",
  "codex_weekly_daily",
  "radar_values",
];
const businessTables = [
  "prompts",
  "prompt_folders",
  "prompt_versions",
  "prompt_events",
  "prompt_evaluations",
];
const documentEntities = new Set([
  "projects",
  "tasks",
  "summaries",
  "activities",
  "transactions",
]);
const safeOrigin = (value: unknown) => {
  if (typeof value !== "string") throw Error("请填写账号服务地址");
  const url = new URL(value);
  if (
    url.protocol !== "https:" &&
    !(
      url.protocol === "http:" &&
      ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
    )
  )
    throw Error("账号服务必须使用 HTTPS；本机调试可使用 HTTP");
  if (
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash
  )
    throw Error("请填写服务 origin，不包含路径或凭据");
  return url.origin;
};
export class CloudSync {
  private grant: {
    origin: string;
    device_code: string;
    expires: number;
  } | null = null;
  private busy = false;
  private authenticating = false;
  private failure: string | null = null;
  private stopped = false;
  private controller = new AbortController();
  private timer: ReturnType<typeof setInterval>;
  constructor(private profile: ProfileStore) {
    this.timer = setInterval(() => {
      if (!this.profile.meta || this.busy) return;
      const l = this.link();
      if (
        l?.enabled &&
        Date.now() - Date.parse(l.lastSync || "1970-01-01") >= 1800000
      )
        void this.sync().catch(() => {});
    }, 60000);
    this.timer.unref();
  }
  private file() {
    return join(
      this.profile.root,
      "data",
      "credentials",
      this.profile.owner,
      "cloud-link.json",
    );
  }
  private link() {
    return this.profile.meta ? readJson<Link | null>(this.file(), null) : null;
  }
  state(): CloudLinkState {
    const l = this.link();
    return {
      connected: !!l,
      origin: l?.origin || process.env.LINGXI_ACCOUNT_ORIGIN || CLOUD_ORIGIN,
      deviceId: l?.deviceId || "",
      accountEmail: l?.accountEmail || "",
      enabled: !!l?.enabled,
      includeBusiness: !!l?.includeBusiness,
      lastSync: l?.lastSync || null,
      status: this.busy ? "uploading" : this.failure ? "error" : "idle",
      error: this.failure,
    };
  }
  async authenticate(action: string, body: JsonObject, initialize: () => void) {
    if (!["config", "code", "reset", "login", "register"].includes(action)) throw Error("账号操作不正确");
    if(this.authenticating || this.busy) throw Error("账号或同步操作进行中，请稍后重试");
    this.authenticating = true;
    const origin = safeOrigin(process.env.LINGXI_ACCOUNT_ORIGIN || CLOUD_ORIGIN);
    const call = async (path: string, data?: unknown, cookie?: string) => {
      const response = await fetch(origin + path, {
        method: data === undefined ? "GET" : "POST", redirect: "error",
        signal: AbortSignal.any([this.controller.signal, AbortSignal.timeout(30000)]),
        headers: { "Content-Type": "application/json", Origin: origin, ...(cookie ? { Cookie: cookie } : {}) },
        ...(data === undefined ? {} : { body: JSON.stringify(data) }),
      });
      const value = await response.json();
      if(!response.ok) throw Error(value.error || "账号服务请求失败，请稍后重试");
      return { value, cookie: response.headers.getSetCookie().map(c => c.split(";")[0]).join("; ") };
    };
    let session = "";
    try {
      if(["login", "register"].includes(action) && this.link()) throw Error("本机已连接账号；请先断开后再切换");
      const result = await call("/api/auth/" + action, action === "config" ? undefined : body);
      if(!["login", "register"].includes(action)) return result.value;
      session = result.cookie;
      if(!session || !result.value.account?.email) throw Error("登录响应不完整，请重试");
      if(!this.profile.meta) {
        const name = String(result.value.account.display_name || result.value.account.email.split("@")[0]);
        this.profile.create([...name].slice(0,30).join("")); initialize();
      }
      const grant = await this.pair(origin, true);
      await call("/api/devices/approve", {user_code:grant.user_code}, session);
      const state = await this.poll(true);
      if("pending" in state) throw Error("设备授权尚未完成，请重试");
      return state;
    } finally {
      if(session) await call("/api/auth/logout", {}, session).catch(()=>{});
      this.authenticating = false;
    }
  }
  private async request(
    origin: string,
    path: string,
    body?: unknown,
    token?: string,
    method = "POST",
  ) {
    const response = await fetch(origin + path, {
      method,
      redirect: "error",
      signal: AbortSignal.any([
        this.controller.signal,
        AbortSignal.timeout(30000),
      ]),
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: "Bearer " + token } : {}),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const text = await response.text();
    if (text.length > 2 * 1024 * 1024) throw Error("服务响应超出限制");
    let value: any;
    try {
      value = JSON.parse(text);
    } catch {
      throw Error("账号服务未返回有效 JSON");
    }
    if (
      !response.ok &&
      !["authorization_pending", "slow_down"].includes(value.error)
    )
      throw Error(value.error || "账号服务请求失败");
    return value;
  }
  async pair(origin: unknown, signingIn = false) {
    if(this.authenticating && !signingIn) throw Error("账号操作进行中，请稍后重试");
    if (this.busy) throw Error("同步期间不能更换账号服务");
    const target = safeOrigin(origin),
      result = await this.request(target, "/api/devices/authorize", {
        name: hostname(),
      });
    if (
      typeof result.device_code !== "string" ||
      typeof result.user_code !== "string"
    )
      throw Error("设备授权响应不正确");
    this.grant = {
      origin: target,
      device_code: result.device_code,
      expires: Date.now() + 600000,
    };
    // Never trust a remote verification URL to open a different site.
    return {
      user_code: result.user_code,
      verification_uri: target + "/account",
      expires_in: 600,
      interval: 5,
    };
  }
  async poll(signingIn = false) {
    if(this.authenticating && !signingIn) throw Error("账号操作进行中，请稍后重试");
    const grant = this.grant;
    if (!grant || grant.expires < Date.now())
      throw Error("设备码已过期，请重新连接");
    const result = await this.request(grant.origin, "/api/devices/token", {
      device_code: grant.device_code,
    });
    if (result.error) return { pending: true, error: result.error };
    if (
      typeof result.access_token !== "string" ||
      !result.account?.email ||
      !result.device_id
    )
      throw Error("设备授权响应不正确");
    if (this.grant !== grant) throw Error("设备授权请求已被替换");
    // A profile cannot silently start uploading to a newly bound account.
    atomicJson(this.file(), {
      origin: grant.origin,
      token: result.access_token,
      deviceId: result.device_id,
      accountEmail: result.account.email,
      enabled: false,
      includeBusiness: false,
      lastSync: null,
    });
    this.grant = null;
    this.failure = null;
    return this.state();
  }
  configure(b: JsonObject) {
    if(this.authenticating) throw Error("账号操作进行中，请稍后重试");
    if (this.busy) throw Error("请等待同步结束再修改同步范围");
    const l = this.link();
    if (!l) throw Error("请先连接账号");
    if (
      typeof b.enabled !== "boolean" ||
      typeof b.includeBusiness !== "boolean"
    )
      throw Error("同步配置不正确");
    atomicJson(this.file(), {
      ...l,
      enabled: b.enabled,
      includeBusiness: b.includeBusiness,
    });
    return this.state();
  }
  disconnect() {
    if(this.authenticating) throw Error("账号操作进行中，请稍后重试");
    if (this.busy) throw Error("请等待同步结束再断开连接");
    if (this.profile.meta) rmSync(this.file(), { force: true });
    this.grant = null;
    this.failure = null;
    return this.state();
  }
  private *records(includeBusiness: boolean): Generator<CloudRecord> {
    const db = this.profile.db;
    const exists = (name: string) =>
      !!db
        .prepare(
          "SELECT 1 FROM sqlite_schema WHERE name=? AND type IN ('table','view')",
        )
        .get(name);
    const clean = (value: any): any =>
      typeof value === "bigint"
        ? value.toString()
        : value instanceof Uint8Array
          ? { $binary: Buffer.from(value).toString("base64") }
          : Array.isArray(value)
            ? value.map(clean)
            : value && typeof value === "object"
              ? Object.fromEntries(
                  Object.entries(value).map(([k, v]) => [k, clean(v)]),
                )
              : value;
    const manifest: { collection: string; count: number }[] = [];
    const tables = [
      "events",
      ...metricTables,
      ...(includeBusiness ? ["documents", ...businessTables] : []),
    ];
    for (const table of tables) {
      if (!exists(table)) continue;
      const fields = db.prepare(`PRAGMA table_info("${table}")`).all();
      const owner = fields.some((r: any) => r.name === "owner")
        ? "owner"
        : fields.some((r: any) => r.name === "namespace")
          ? "namespace"
          : null;
      const sql =
        `SELECT * FROM "${table}"` + (owner ? ` WHERE "${owner}"=?` : "");
      let count = 0;
      for (const row of db
        .prepare(sql)
        .safeIntegers()
        .iterate(...(owner ? [this.profile.owner] : []))) {
        if (table === "documents" && !documentEntities.has(row.entity))
          continue;
        const payload = clean(row);
        delete payload.owner;
        delete payload.namespace;
        if (table === "events") {
          // Upload minimal accounting context; never device paths or source text.
          payload.project = payload.project
            ? "project:" + hash(String(payload.project))
            : "";
          payload.session = payload.session
            ? "session:" + hash(String(payload.session))
            : "";
          payload.at = new Date(payload.at).toISOString();
        }
        if (table === "radar_values") {
          delete payload.fingerprint;
        }
        const key =
          table === "events"
            ? hash(payload.source + "\0" + payload.id)
            : hash(JSON.stringify(payload));
        count++;
        yield { collection: table, key, payload };
      }
      manifest.push({ collection: table, count });
    }
    yield {
      collection: "cloud_manifest",
      key: hash("manifest"),
      payload: {
        format: 1,
        profileId: this.profile.owner,
        createdAt: new Date().toISOString(),
        tokenBasis: "complete-input-output",
        tables: manifest,
        localOnly: [
          "credentials",
          "raw agent logs",
          "collector cursors",
          "rebuildable caches",
          "local paths",
          "settings",
          "skill bodies",
        ],
      },
    };
  }
  async sync() {
    if(this.authenticating) throw Error("账号操作进行中，请稍后重试");
    if (this.stopped) throw Error("后台正在关闭");
    if (this.busy) throw Error("已有同步正在执行");
    const l = this.link();
    if (!l) throw Error("请先连接账号");
    this.busy = true;
    this.failure = null;
    const spool = join(
      this.profile.root,
      "runtime",
      "cloud-sync-" + uid() + ".ndjson",
    );
    mkdirSync(join(this.profile.root, "runtime"), { recursive: true });
    try {
      // Consistent read transaction; spool bounded pages before any network I/O.
      // This never backs up or uploads credentials, browser files or source logs.
      const { openSync, writeSync, closeSync } = await import("node:fs");
      const fd = openSync(spool, "wx", 0o600);
      let pages = 0;
      this.profile.db.exec("BEGIN");
      try {
        let records: CloudRecord[] = [],
          bytes = 0;
        const flush = () => {
          if (!records.length) return;
          writeSync(fd, JSON.stringify({ records }) + "\n");
          pages++;
          records = [];
          bytes = 0;
        };
        for (const record of this.records(l.includeBusiness)) {
          const size = Buffer.byteLength(JSON.stringify(record));
          if (size > 1500000)
            throw Error("单条同步资料超过 1.5 MB，请缩小该资料后重试");
          if (records.length >= 256 || bytes + size > 1500000) flush();
          records.push(record);
          bytes += size;
        }
        flush();
        this.profile.db.exec("COMMIT");
      } catch (error) {
        this.profile.db.exec("ROLLBACK");
        throw error;
      } finally {
        closeSync(fd);
      }
      const snapshot = await this.request(
        l.origin,
        "/api/sync/snapshots",
        { pages },
        l.token,
      );
      const input = createReadStream(spool),
        lines = createInterface({ input, crlfDelay: Infinity });
      let page = 0;
      try {
        for await (const line of lines) {
          const body = JSON.parse(line);
          let completed = false;
          for (let attempt = 0; attempt < 3 && !completed; attempt++) {
            try {
              await this.request(
                l.origin,
                `/api/sync/snapshots/${snapshot.id}/pages/${page}`,
                body,
                l.token,
                "PUT",
              );
              completed = true;
            } catch (error) {
              if (attempt === 2) throw error;
            }
          }
          page++;
        }
      } finally {
        lines.close();
        input.destroy();
      }
      await this.request(
        l.origin,
        `/api/sync/snapshots/${snapshot.id}/commit`,
        {},
        l.token,
      );
      atomicJson(this.file(), { ...l, lastSync: new Date().toISOString() });
      return {
        snapshotId: snapshot.id,
        pages,
        ...this.state(),
        status: "idle",
      };
    } catch (error) {
      this.failure =
        error instanceof Error ? error.message : "同步失败，稍后可重试";
      throw error;
    } finally {
      rmSync(spool, { force: true });
      this.busy = false;
    }
  }
  async close() {
    this.stopped = true;
    clearInterval(this.timer);
    this.controller.abort();
    while (this.busy) await new Promise((r) => setTimeout(r, 20));
  }
}
export function cloudSyncRoutes(app: FastifyInstance, profile: ProfileStore, initialize: () => void = () => {}) {
  const cloud = new CloudSync(profile);
  app.addHook("preHandler", async (request, reply) => {
    if (
      request.url.split("?")[0].startsWith("/api/cloud/") &&
      !["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(request.ip)
    )
      return reply.code(403).send({ error: "账号与本地同步仅允许本机操作" });
  });
  app.get("/api/cloud/status", () => cloud.state());
  app.get("/api/cloud/auth/config", () => cloud.authenticate("config", {}, initialize));
  for(const action of ["code", "reset", "login", "register"]) app.post("/api/cloud/auth/" + action, request => cloud.authenticate(action, (request.body || {}) as JsonObject, initialize));
  app.post("/api/cloud/pair", (request) =>
    cloud.pair((request.body as any)?.origin),
  );
  app.post("/api/cloud/poll", () => cloud.poll());
  app.post("/api/cloud/config", (request) =>
    cloud.configure(request.body as JsonObject),
  );
  app.post("/api/cloud/sync", () => cloud.sync());
  app.post("/api/cloud/disconnect", () => cloud.disconnect());
  return cloud;
}
