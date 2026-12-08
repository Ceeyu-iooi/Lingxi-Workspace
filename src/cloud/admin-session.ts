import type { FastifyInstance, FastifyRequest } from "fastify";
import { digest, problem, token, verifyPassword } from "./security.ts";

export function adminSessionRoutes(app: FastifyInstance, secure: boolean) {
  const sessions = new Map<string, number>();
  const maxAge = 3600;
  const name = "lingxi_admin";
  const key = (request: FastifyRequest) => digest(request.cookies[name] || "");
  const requireAdmin = (request: FastifyRequest) => {
    if ((sessions.get(key(request)) || 0) <= Date.now()) {
      sessions.delete(key(request));
      throw problem(401, "请先登录管理后台");
    }
    return { id: "Admin", display_name: "Admin", role: "admin" };
  };
  app.post("/api/admin/login", {
    config: { rateLimit: { max: 5, timeWindow: "1 minute" } },
  }, async (request, reply) => {
    const hash = process.env.LINGXI_ADMIN_PASSWORD_HASH;
    if (!hash) throw problem(503, "管理后台尚未配置登录凭据");
    const body = request.body as { username?: unknown; password?: unknown };
    if (typeof body.password !== "string" || body.password.length > 128)
      throw problem(401, "用户名或密码不正确");
    const valid = await verifyPassword(body.password, hash);
    if (!valid || body.username !== "Admin") throw problem(401, "用户名或密码不正确");
    sessions.delete(key(request));
    const now = Date.now();
    for (const [id, expires] of sessions) if (expires <= now) sessions.delete(id);
    if (sessions.size >= 64) throw problem(429, "管理会话已满，请稍后重试");
    const value = token();
    sessions.set(digest(value), now + maxAge * 1000);
    reply.setCookie(name, value, { secure, httpOnly: true, sameSite: "strict", path: "/", maxAge });
    return { account: { id: "Admin", display_name: "Admin", role: "admin" } };
  });
  app.get("/api/admin/session", request => ({ account: requireAdmin(request) }));
  app.post("/api/admin/logout", (request, reply) => {
    sessions.delete(key(request));
    reply.clearCookie(name, { path: "/" });
    return { ok: true };
  });
  return requireAdmin;
}
