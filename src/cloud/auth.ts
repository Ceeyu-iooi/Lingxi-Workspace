import type { FastifyInstance, FastifyRequest, FastifyReply } from "fastify";
import type { CloudConfig } from "./config.ts";
import { CloudStore, rows, type SQL } from "./store.ts";
import type { Mailer } from "./mail.ts";
import {
  digest,
  email,
  equal,
  id,
  otp,
  otpDigest,
  password,
  passwordHash,
  problem,
  token,
  verifyPassword,
} from "./security.ts";
export interface Account {
  id: string;
  email: string;
  display_name: string;
  role: "user" | "admin";
  status: string;
  password_hash?: string;
  auth_version?: string | number;
}
export class Auth {
  constructor(
    readonly store: CloudStore,
    readonly config: CloudConfig,
  ) {}
  async account(request: FastifyRequest, admin = false): Promise<Account> {
    const value = (request.cookies as Record<string, string>).lingxi_session;
    const [account] = await rows<Account>(
      this.store.pool,
      `SELECT a.id,a.email,a.display_name,a.role,a.status FROM accounts a JOIN sessions s ON s.account_id=a.id WHERE s.digest=? AND s.expires_at>? AND a.status='active'`,
      [digest(value || ""), Date.now()],
    );
    if (!account) throw problem(401, "请先登录账号");
    if (admin && account.role !== "admin")
      throw problem(403, "此操作需要管理员权限");
    return account;
  }
  async device(request: FastifyRequest, db: SQL = this.store.pool) {
    const value =
      String(request.headers.authorization || "").match(
        /^Bearer ([A-Za-z0-9_-]{43})$/,
      )?.[1] || "";
    const [device] = await rows(
      db,
      `SELECT d.* FROM devices d JOIN accounts a ON a.id=d.account_id WHERE d.token_digest=? AND d.revoked_at IS NULL AND a.status='active'`,
      [digest(value)],
    );
    if (!device) throw problem(401, "设备授权无效或已撤销");
    return device;
  }
  cookie(reply: FastifyReply, value: string) {
    reply.setCookie("lingxi_session", value, {
      httpOnly: true,
      secure: !this.config.development,
      sameSite: "strict",
      path: "/",
      maxAge: 7 * 86400,
    });
  }
  async session(
    account: Account,
    reply: FastifyReply,
    expectedHash: string,
    expectedVersion: string | number = 0,
  ) {
    const value = token();
    await this.store.transaction(async (db) => {
      const [current] = await rows<Account>(
        db,
        "SELECT password_hash,status,auth_version FROM accounts WHERE id=? FOR UPDATE",
        [account.id],
      );
      if (
        !current ||
        current.status !== "active" ||
        String(current.auth_version) !== String(expectedVersion) ||
        !equal(current.password_hash || "", expectedHash)
      )
        throw problem(401, "账号状态已变化，请重新登录");
      await db.execute("INSERT INTO sessions VALUES(?,?,?,?)", [
        digest(value),
        account.id,
        Date.now() + 7 * 86400000,
        Date.now(),
      ]);
    });
    this.cookie(reply, value);
    return { account };
  }
}
const authLimit = { rateLimit: { max: 10, timeWindow: "1 minute" } };
export async function authRoutes(
  app: FastifyInstance,
  auth: Auth,
  mailer: Mailer,
) {
  const { store, config } = auth;
  const dummy = await passwordHash(token());
  const body = (r: FastifyRequest) => r.body as Record<string, any>;
  // The row lock makes challenge consumption and account changes atomic.
  // Failed attempts must COMMIT rather than being rolled back with an exception.
  async function consume(
    db: SQL,
    address: string,
    purpose: string,
    code: unknown,
  ) {
    const [challenge] = await rows(
      db,
      "SELECT * FROM email_challenges WHERE email=? AND purpose=? FOR UPDATE",
      [address, purpose],
    );
    if (
      !challenge ||
      Number(challenge.expires_at) <= Date.now() ||
      challenge.attempts >= 5
    )
      return false;
    await db.execute(
      "UPDATE email_challenges SET attempts=attempts+1 WHERE email=? AND purpose=?",
      [address, purpose],
    );
    if (
      typeof code !== "string" ||
      !/^\d{6}$/.test(code) ||
      !equal(challenge.digest, otpDigest(config.secret, address, purpose, code))
    )
      return false;
    await db.execute(
      "DELETE FROM email_challenges WHERE email=? AND purpose=?",
      [address, purpose],
    );
    return true;
  }
  app.get("/api/auth/config", async () => ({
    emailEnabled: !!config.smtp && !!config.from,
    passwordMinLength: 12,
  }));
  app.post("/api/auth/code", { config: authLimit }, async (request) => {
    const b = body(request),
      address = email(b.email),
      purpose = b.purpose;
    if (!["register", "reset"].includes(purpose))
      throw problem(400, "验证码用途不正确");
    if (!config.smtp || !config.from)
      throw problem(503, "邮件服务尚未启用，请联系管理员");
    await store.transaction(async (db) => {
      // Lock a stable primary key even on first issuance, across app instances.
      await db.execute(
        `INSERT IGNORE INTO email_challenges VALUES(?,?,?,0,0,0)`,
        [address, purpose, "0".repeat(64)],
      );
      const [last] = await rows(
        db,
        "SELECT * FROM email_challenges WHERE email=? AND purpose=? FOR UPDATE",
        [address, purpose],
      );
      if (Date.now() - Number(last.sent_at) < 60000)
        throw problem(429, "请在 60 秒后重新获取验证码");
      const [existing] = await rows(
        db,
        "SELECT id FROM accounts WHERE email=?",
        [address],
      );
      const code = otp();
      // Return the same result for existing/non-existing accounts.
      if (
        (purpose === "register" && !existing) ||
        (purpose === "reset" && existing)
      )
        await mailer.send(address, purpose, code);
      await db.execute(
        "UPDATE email_challenges SET digest=?,expires_at=?,attempts=0,sent_at=? WHERE email=? AND purpose=?",
        [
          otpDigest(config.secret, address, purpose, code),
          Date.now() + 600000,
          Date.now(),
          address,
          purpose,
        ],
      );
    });
    return {
      message: "若邮箱可用于此操作，验证码将发送到该邮箱",
      retryAfter: 60,
    };
  });
  app.post(
    "/api/auth/register",
    { config: authLimit },
    async (request, reply) => {
      const b = body(request),
        address = email(b.email),
        hash = await passwordHash(password(b.password));
      const name =
        typeof b.displayName === "string" ? b.displayName.trim() : "";
      if (!name || name.length > 80) throw problem(400, "名称需为 1–80 个字符");
      const result = await store.transaction(async (db) => {
        if (!(await consume(db, address, "register", b.code))) return null;
        const [existing] = await rows(
          db,
          "SELECT id FROM accounts WHERE email=?",
          [address],
        );
        if (existing) return null;
        const account: Account = {
          id: id(),
          email: address,
          display_name: name,
          role: "user",
          status: "active",
        };
        await db.execute(
          "INSERT INTO accounts(id,email,display_name,password_hash,role) VALUES(?,?,?,?,?)",
          [account.id, address, name, hash, account.role],
        );
        await store.audit(db, account.id, "account.register");
        return account;
      });
      if (!result) throw problem(400, "验证码无效、已过期或此邮箱不可注册");
      return auth.session(result, reply, hash);
    },
  );
  app.post("/api/auth/login", { config: authLimit }, async (request, reply) => {
    const b = body(request),
      address = email(b.email);
    if (typeof b.password !== "string" || b.password.length > 128)
      throw problem(400, "邮箱或密码不正确");
    const allowed = await store.transaction(async (db) => {
      await db.execute(
        "INSERT IGNORE INTO login_attempts(email,window_start) VALUES(?,?)",
        [address, Date.now()],
      );
      const [attempt] = await rows(
        db,
        "SELECT * FROM login_attempts WHERE email=? FOR UPDATE",
        [address],
      );
      if (Date.now() - Number(attempt.window_start) >= 900000) {
        await db.execute(
          "UPDATE login_attempts SET failures=1,window_start=? WHERE email=?",
          [Date.now(), address],
        );
        return true;
      }
      if (attempt.failures >= 10) return false;
      await db.execute(
        "UPDATE login_attempts SET failures=failures+1 WHERE email=?",
        [address],
      );
      return true;
    });
    if (!allowed) throw problem(429, "尝试次数过多，请在 15 分钟后重试");
    const [account] = await rows<Account>(
      store.pool,
      "SELECT * FROM accounts WHERE email=?",
      [address],
    );
    const valid = await verifyPassword(
      b.password,
      account?.password_hash || dummy,
    );
    if (!valid || !account || account.status !== "active")
      throw problem(401, "邮箱或密码不正确");
    await store.pool.execute("DELETE FROM login_attempts WHERE email=?", [
      address,
    ]);
    const { password_hash, ...safe } = account;
    return auth.session(safe, reply, password_hash!, account.auth_version);
  });
  app.post("/api/auth/reset", { config: authLimit }, async (request) => {
    const b = body(request),
      address = email(b.email),
      hash = await passwordHash(password(b.password));
    const success = await store.transaction(async (db) => {
      if (!(await consume(db, address, "reset", b.code))) return false;
      const [account] = await rows(
        db,
        "SELECT id FROM accounts WHERE email=? FOR UPDATE",
        [address],
      );
      if (!account) return false;
      await db.execute(
        "UPDATE accounts SET password_hash=?,auth_version=auth_version+1 WHERE id=?",
        [hash, account.id],
      );
      await db.execute("DELETE FROM sessions WHERE account_id=?", [account.id]);
      await db.execute(
        "UPDATE devices SET revoked_at=? WHERE account_id=? AND revoked_at IS NULL",
        [Date.now(), account.id],
      );
      await db.execute("DELETE FROM device_grants WHERE account_id=?", [
        account.id,
      ]);
      await store.audit(db, account.id, "account.password_reset");
      return true;
    });
    if (!success) throw problem(400, "验证码无效或已过期，请重新获取");
    return { message: "密码已重置，请重新登录并连接设备" };
  });
  app.get("/api/auth/session", async (request) => ({
    account: await auth.account(request),
  }));
  app.post("/api/auth/logout", async (request, reply) => {
    await store.pool.execute("DELETE FROM sessions WHERE digest=?", [
      digest(request.cookies.lingxi_session || ""),
    ]);
    reply.clearCookie("lingxi_session", { path: "/" });
    return { ok: true };
  });
  app.post("/api/devices/authorize", { config: authLimit }, async (request) => {
    const name = body(request)?.name;
    if (typeof name !== "string" || !name.trim() || name.length > 80)
      throw problem(400, "设备名称需为 1–80 个字符");
    const value = token(),
      code = token().replace(/[-_]/g, "").slice(0, 8).toUpperCase(),
      userCode = code.slice(0, 4) + "-" + code.slice(4);
    await store.pool.execute(
      "INSERT INTO device_grants(digest,user_code,name,expires_at) VALUES(?,?,?,?)",
      [digest(value), userCode, name.trim(), Date.now() + 600000],
    );
    return {
      device_code: value,
      user_code: userCode,
      verification_uri: config.origin + "/account",
      expires_in: 600,
      interval: 5,
    };
  });
  app.post("/api/devices/approve", { config: authLimit }, async (request) => {
    const account = request.headers.authorization ? { id: (await auth.device(request)).account_id } : await auth.account(request);
    const code = body(request)?.user_code;
    if (typeof code !== "string" || !/^\w{4}-\w{4}$/.test(code))
      throw problem(400, "请输入设备上显示的设备码");
    const [grant] = await rows(
      store.pool,
      "SELECT name FROM device_grants WHERE user_code=? AND expires_at>? AND account_id IS NULL",
      [code.toUpperCase(), Date.now()],
    );
    if (!grant) throw problem(400, "设备码无效、已过期或已被使用");
    const [changed]: any = await store.pool.execute(
      "UPDATE device_grants SET account_id=? WHERE user_code=? AND account_id IS NULL AND expires_at>?",
      [account.id, code.toUpperCase(), Date.now()],
    );
    if (changed.affectedRows !== 1) throw problem(409, "设备码已被使用");
    await store.audit(store.pool, account.id, "device.approve");
    return { ok: true, name: grant.name };
  });
  app.get("/api/devices/preview", { config: authLimit }, async (request) => {
    if (request.headers.authorization) await auth.device(request);
    else await auth.account(request);
    const code = (request.query as any)?.code;
    if (typeof code !== "string" || !/^\w{4}-\w{4}$/.test(code))
      throw problem(400, "请输入设备上显示的设备码");
    const [grant] = await rows(
      store.pool,
      "SELECT name FROM device_grants WHERE user_code=? AND expires_at>? AND account_id IS NULL",
      [code.toUpperCase(), Date.now()],
    );
    if (!grant) throw problem(400, "设备码无效、已过期或已被使用");
    return { name: grant.name };
  });
  app.post(
    "/api/devices/token",
    { config: { rateLimit: { max: 30, timeWindow: "1 minute" } } },
    async (request, reply) => {
      const value = body(request)?.device_code;
      if (typeof value !== "string" || value.length !== 43)
        throw problem(400, "设备请求不正确");
      const result = await store.transaction(async (db) => {
        const [grant] = await rows(
          db,
          "SELECT * FROM device_grants WHERE digest=? FOR UPDATE",
          [digest(value)],
        );
        if (!grant || Number(grant.expires_at) <= Date.now())
          return { error: "expired_token" };
        if (Date.now() - Number(grant.last_poll) < 5000)
          return { error: "slow_down" };
        await db.execute(
          "UPDATE device_grants SET last_poll=? WHERE digest=?",
          [Date.now(), digest(value)],
        );
        if (!grant.account_id) return { error: "authorization_pending" };
        const [account] = await rows<Account>(
          db,
          "SELECT id,email,display_name,role,status FROM accounts WHERE id=? AND status='active'",
          [grant.account_id],
        );
        if (!account) return { error: "access_denied" };
        const accessToken = token(),
          deviceId = id();
        await db.execute(
          "INSERT INTO devices(id,account_id,name,token_digest,created_at) VALUES(?,?,?,?,?)",
          [
            deviceId,
            grant.account_id,
            grant.name,
            digest(accessToken),
            Date.now(),
          ],
        );
        await db.execute("DELETE FROM device_grants WHERE digest=?", [
          digest(value),
        ]);
        await store.audit(db, account.id, "device.connected", deviceId);
        return {
          access_token: accessToken,
          token_type: "Bearer",
          device_id: deviceId,
          account,
        };
      });
      return reply.code("error" in result ? 400 : 200).send(result);
    },
  );
  app.get("/api/devices/current", async (request) => {
    const device = await auth.device(request);
    return { id: device.id };
  });
  app.get("/api/devices", async (request) => {
    const account = request.headers.authorization ? {id:(await auth.device(request)).account_id} : await auth.account(request);
    return {
      data: await rows(
        store.pool,
        "SELECT id,name,created_at,last_sync,revoked_at FROM devices WHERE account_id=? ORDER BY created_at DESC",
        [account.id],
      ),
    };
  });
  app.post<{ Params: { id: string } }>(
    "/api/devices/:id/revoke",
    async (request) => {
      const account = request.headers.authorization ? {id:(await auth.device(request)).account_id} : await auth.account(request);
      await store.transaction(async (db) => {
        await db.execute(
          "UPDATE devices SET revoked_at=? WHERE id=? AND account_id=? AND revoked_at IS NULL",
          [Date.now(), request.params.id, account.id],
        );
        await store.audit(db, account.id, "device.revoke", request.params.id);
      });
      return { ok: true };
    },
  );
}
