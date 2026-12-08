import Fastify from "fastify";
import cookie from "@fastify/cookie";
import rateLimit from "@fastify/rate-limit";
import { createReadStream, existsSync, statSync, readFileSync } from "node:fs";
import { resolve, extname, sep } from "node:path";
import { pathToFileURL } from "node:url";
import { cloudConfig, type CloudConfig } from "./config.ts";
import { CloudStore } from "./store.ts";
import { Auth, authRoutes } from "./auth.ts";
import { createMailer, type Mailer } from "./mail.ts";
import { adminRoutes, type Metric } from "./admin.ts";
import { adminSessionRoutes } from "./admin-session.ts";
import { syncRoutes } from "./sync.ts";
export async function createCloud(
  config: CloudConfig,
  options: { store?: CloudStore; mailer?: Mailer } = {},
) {
  const version =
    process.env.LINGXI_CLOUD_VERSION ||
    JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8"))
      .version ||
    "development";
  const store = options.store || new CloudStore(config.mysql);
  await store.initialize();
  const app = Fastify({
    logger: false,
    bodyLimit: 2 * 1024 * 1024,
    trustProxy: config.trustedProxies?.length ? config.trustedProxies : false,
    requestTimeout: 30000,
  });
  await app.register(cookie);
  await app.register(rateLimit, {
    max: 180,
    timeWindow: "1 minute",
    keyGenerator: (r) => r.ip,
  });
  app.addHook("onRequest", async (request, reply) => {
    reply.headers({
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
      "Content-Security-Policy":
        "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
    });
    const origin = request.headers.origin;
    if (origin && origin !== config.origin)
      return reply.code(403).send({ error: "请求来源不正确" });
    if (
      (request.cookies.lingxi_session || request.url.startsWith("/api/admin/")) &&
      !["GET", "HEAD", "OPTIONS"].includes(request.method) &&
      origin !== config.origin
    )
      return reply.code(403).send({ error: "请从账号页面发起此操作" });
    if (!config.development)
      reply.header("Strict-Transport-Security", "max-age=31536000");
  });
  app.addHook("preValidation", async (request, reply) => {
    if (
      ["POST", "PUT", "PATCH"].includes(request.method) &&
      (!request.body ||
        typeof request.body !== "object" ||
        Array.isArray(request.body))
    )
      return reply.code(400).send({ error: "请提交 JSON 对象" });
  });
  app.setErrorHandler((error, _request, reply) => {
    const status = (error as any).statusCode || 500;
    reply.code(status >= 400 && status <= 599 ? status : 500).send({
      error:
        status < 500
          ? (error as Error).message
          : status === 503
            ? (error as Error).message
            : "服务暂时不可用，请稍后重试",
    });
  });
  const auth = new Auth(store, config);
  await authRoutes(app, auth, options.mailer || createMailer(config));
  await syncRoutes(app, auth);
  const metrics: Metric[] = [];
  let requests = 0,
    errors = 0,
    elapsedMs = 0;
  app.addHook("onResponse", (request, reply, done) => {
    if (request.url.startsWith("/api/")) {
      requests++;
      if (reply.statusCode >= 500) errors++;
      elapsedMs += reply.elapsedTime;
    }
    done();
  });
  const sample = () => {
    const memory = process.memoryUsage();
    metrics.push({
      at: Date.now(),
      requests,
      errors,
      elapsedMs,
      rss: memory.rss,
      heap: memory.heapUsed,
    });
    if (metrics.length > 180) metrics.shift();
    requests = errors = elapsedMs = 0;
  };
  sample();
  const sampler = setInterval(sample, 10000);
  sampler.unref();
  adminRoutes(app, auth, metrics, adminSessionRoutes(app, !config.development));
  app.get("/health", async () => {
    await store.pool.query("SELECT 1");
    return {
      status: "ok",
      service: "lingxi-cloud",
      version,
      database: "mysql",
      emailEnabled: !!config.smtp && !!config.from,
    };
  });
  const assets = resolve(config.assets),
    types: Record<string, string> = {
      ".html": "text/html; charset=utf-8",
      ".js": "text/javascript; charset=utf-8",
      ".css": "text/css; charset=utf-8",
      ".svg": "image/svg+xml",
      ".woff2": "font/woff2",
      ".png": "image/png",
      ".ico": "image/x-icon",
    };
  app.setNotFoundHandler((request, reply) => {
    if (request.url.startsWith("/api/"))
      return reply.code(404).send({ error: "接口不存在" });
    const pathname = new URL(request.url, "http://localhost").pathname;
    const file =
      ["/", "/account", "/admin", "/setup"].includes(pathname) ||
      pathname.startsWith("/admin/")
        ? resolve(assets, "index.html")
        : resolve(assets, "." + pathname);
    if (
      !file.startsWith(assets + sep) ||
      !existsSync(file) ||
      !statSync(file).isFile() ||
      !types[extname(file)]
    )
      return reply.code(404).send({ error: "页面不存在" });
    return reply.type(types[extname(file)]).send(createReadStream(file));
  });
  // Keep current and one previous committed snapshot as a recovery baseline.
  const cleanup = setInterval(() => {
    void store.pool
      .query(
        `DELETE FROM sync_snapshots WHERE created_at<${Date.now() - 86400000} AND id IN (SELECT id FROM (SELECT s.id,ROW_NUMBER() OVER(PARTITION BY device_id ORDER BY committed_at DESC,id DESC) n FROM sync_snapshots s WHERE status='committed') old WHERE n>2) AND id NOT IN (SELECT current_snapshot FROM devices WHERE current_snapshot IS NOT NULL)`,
      )
      .catch(() => {});
    void store.pool
      .execute("DELETE FROM sessions WHERE expires_at<?", [Date.now()])
      .catch(() => {});
    void store.pool
      .execute("DELETE FROM device_grants WHERE expires_at<?", [Date.now()])
      .catch(() => {});
    void store.pool
      .execute("DELETE FROM email_challenges WHERE expires_at<?", [Date.now()])
      .catch(() => {});
    void store.pool
      .execute("DELETE FROM login_attempts WHERE window_start<?", [
        Date.now() - 86400000,
      ])
      .catch(() => {});
    void store.pool
      .execute(
        "DELETE FROM sync_snapshots WHERE status='uploading' AND created_at<?",
        [Date.now() - 1800000],
      )
      .catch(() => {});
  }, 3600000);
  cleanup.unref();
  app.addHook("onClose", async () => {
    clearInterval(sampler);
    clearInterval(cleanup);
    await store.close();
  });
  return app;
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  const config = cloudConfig(),
    app = await createCloud(config);
  await app.listen({ host: config.host, port: config.port });
  console.info("Lingxi cloud listening on " + config.host + ":" + config.port);
  for (const signal of ["SIGTERM", "SIGINT"] as const)
    process.once(signal, () => void app.close());
}
