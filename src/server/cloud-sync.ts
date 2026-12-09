import type { FastifyInstance } from "fastify";
import { hostname } from "node:os";
import { Worker } from "node:worker_threads";
import { existsSync } from "node:fs";
import { createReadStream, mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline";
import {
  ProfileStore,
  atomicJson,
  readJson,
  uid,
  type JsonObject,
} from "./profile.ts";
import type { CloudLinkState } from "../shared/cloud-sync.ts";
import { CLOUD_ORIGIN } from "../shared/cloud-service.ts";
import { dailyDashboard } from "./cloud-usage-dashboard.ts";
interface Link {
  origin: string;
  token: string;
  deviceId: string;
  accountEmail: string;
  enabled: boolean;
  includeBusiness: boolean;
  lastSync: string | null;
  expiresAt?: number;
}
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
  private sessionLink: Link | null = null;
  private authenticating = false;
  private failure: string | null = null;
  private stopped = false;
  private controller = new AbortController();
  private retryAfter = 0;
  private timer: ReturnType<typeof setInterval>;
  constructor(private profile: ProfileStore) {
    this.timer = setInterval(() => {
      if (!this.profile.meta || this.busy || Date.now() < this.retryAfter) return;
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
    const link = this.sessionLink ?? (this.profile.meta ? readJson<Link | null>(this.file(), null) : null);
    return link && (!link.expiresAt || link.expiresAt > Date.now()) ? link : null;
  }
  private saveLink(link: Link) {
    if (this.sessionLink) this.sessionLink = link;
    else atomicJson(this.file(), link);
  }
  async verify() {
    const link = this.link();
    if (!link) return this.state();
    await this.request(link.origin, "/api/devices/current", undefined, link.token);
    return this.state();
  }
  async usage(view: "summary" | "daily") {
    const link = this.link();
    if (!link) throw Object.assign(Error("请先登录账号"), {statusCode: 401});
    return this.request(link.origin, "/api/usage/" + view, undefined, link.token);
  }
  async dashboard(query: JsonObject, view?: "hourly" | "sessions") {
    const link = this.link();
    if (!link) throw Object.assign(Error("请先登录账号"), {statusCode: 401});
    const search = new URLSearchParams();
    for (const [key, values] of Object.entries(query)) {
      for (const value of Array.isArray(values) ? values : [values])
        if (typeof value === "string") search.append(key, value);
    }
    let data;
    try {
      data = await this.request(link.origin, "/api/usage/dashboard" + (view ? "/" + view : "") + "?" + search, undefined, link.token);
    } catch (error) {
      if (view || (error as {statusCode?: number}).statusCode !== 404) throw error;
      const [summary, daily] = await Promise.all([this.usage("summary"), this.usage("daily")]);
      data = dailyDashboard(summary, daily.data, query);
    }
    if (this.link()?.token !== link.token) throw Object.assign(Error("账号已切换，请重新读取用量"), {statusCode: 401});
    return data;
  }
  async grantDevice(rawCode: unknown, approve: boolean) {
    const link = this.link();
    if (!link) throw Object.assign(Error("请先登录账号"), { statusCode: 401 });
    const code = typeof rawCode === "string" ? rawCode.trim().toUpperCase() : "";
    if (!/^[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(code))
      throw Object.assign(Error("请输入设备上显示的设备码"), { statusCode: 400 });
    return this.request(link.origin, approve ? "/api/devices/approve" : "/api/devices/preview?code=" + encodeURIComponent(code),
      approve ? { user_code: code } : undefined, link.token);
  }
  async devices(revoke?: string) {
    const link = this.link();
    if (!link) throw Object.assign(Error("请先登录账号"), { statusCode: 401 });
    if (revoke && (!/^[a-f0-9]{32}$/.test(revoke) || revoke === link.deviceId))
      throw Object.assign(Error("请从退出账号操作管理本机权限"), { statusCode: 400 });
    return this.request(link.origin, revoke ? "/api/devices/" + revoke + "/revoke" : "/api/devices",
      revoke ? {} : undefined, link.token);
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
        headers: { Origin: origin, ...(cookie ? { Cookie: cookie } : {}), ...(data === undefined ? {} : { "Content-Type": "application/json" }) },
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
      const linked = this.link();
      if (linked) {
        if (body.remember !== "yes") {
          rmSync(this.file(), { force: true });
          this.sessionLink = linked;
        } else this.saveLink({ ...linked, expiresAt: Date.now() + 30 * 86400000 });
      }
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
    method = body === undefined ? "GET" : "POST",
  ) {
    const response = await fetch(origin + path, {
      method,
      redirect: "error",
      signal: AbortSignal.any([
        this.controller.signal,
        AbortSignal.timeout(30000),
      ]),
      headers: {
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        ...(token ? { Authorization: "Bearer " + token } : {}),
      },
      ...(body === undefined ? {} : { body: typeof body === "string" ? body : JSON.stringify(body) }),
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
      throw Object.assign(Error(value.error || "账号服务请求失败"), { statusCode: response.status });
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
    this.sessionLink = null;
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
    this.saveLink({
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
    this.sessionLink = null;
    this.grant = null;
    this.failure = null;
    return this.state();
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
    try {
      mkdirSync(join(this.profile.root, "runtime"), { recursive: true });
      // The worker uses a separate read-only connection and a consistent SQLite snapshot.
      const compiled = new URL("./cloud-snapshot-worker.mjs", import.meta.url);
      const worker = new Worker(existsSync(compiled) ? compiled : new URL("./cloud-snapshot-worker.ts", import.meta.url), {
        workerData: { root: this.profile.root, owner: this.profile.owner, includeBusiness: l.includeBusiness, spool },
      });
      const pages = await new Promise<number>((resolve, reject) => {
        let result: number | undefined;
        let workerError: Error | undefined;
        const abort = () => { void worker.terminate(); };
        this.controller.signal.addEventListener("abort", abort, { once: true });
        worker.once("message", (value: { pages: number }) => { result = value.pages; });
        worker.once("error", (error) => { workerError = error; });
        worker.once("exit", (code) => {
          this.controller.signal.removeEventListener("abort", abort);
          if (code === 0 && result !== undefined) resolve(result);
          else reject(workerError || Error(this.stopped ? "后台正在关闭" : "生成同步快照失败"));
        });
      });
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
          const body = line;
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
      this.saveLink({ ...l, lastSync: new Date().toISOString() });
      return {
        snapshotId: snapshot.id,
        pages,
        ...this.state(),
        status: "idle",
      };
    } catch (error) {
      this.retryAfter = Date.now() + 5 * 60000;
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
  app.post("/api/cloud/devices/preview", request => cloud.grantDevice((request.body as JsonObject)?.code, false));
  app.post("/api/cloud/devices/approve", request => cloud.grantDevice((request.body as JsonObject)?.code, true));
  app.get("/api/cloud/devices", () => cloud.devices());
  app.post<{Params: {id: string}}>("/api/cloud/devices/:id/revoke", request => cloud.devices(request.params.id));
  app.get("/api/cloud/verify", () => cloud.verify());
  app.get("/api/cloud/usage/summary", () => cloud.usage("summary"));
  app.get("/api/cloud/usage/daily", () => cloud.usage("daily"));
  app.get<{Querystring: JsonObject}>("/api/cloud/usage/dashboard", request => cloud.dashboard(request.query));
  app.get<{Querystring: JsonObject}>("/api/cloud/usage/dashboard/hourly", request => cloud.dashboard(request.query, "hourly"));
  app.get<{Querystring: JsonObject}>("/api/cloud/usage/dashboard/sessions", request => cloud.dashboard(request.query, "sessions"));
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
