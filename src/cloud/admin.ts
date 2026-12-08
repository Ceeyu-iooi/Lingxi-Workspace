import { freemem, totalmem, loadavg, availableParallelism } from "node:os";
import { statfs } from "node:fs/promises";
import type { FastifyRequest, FastifyInstance } from "fastify";
import type { Auth } from "./auth.ts";
import { rows } from "./store.ts";
import { problem } from "./security.ts";
export interface Metric {
  at: number;
  requests: number;
  errors: number;
  elapsedMs: number;
  rss: number;
  heap: number;
}
export function adminRoutes(
  app: FastifyInstance,
  auth: Auth,
  metrics: Metric[],
  requireAdmin: (request: FastifyRequest) => { id: string },
) {
  const store = auth.store;
  app.get("/api/admin/overview", async (request) => {
    requireAdmin(request);
    const [[accounts], [devices], [snapshots], [database]] = await Promise.all([
      rows(
        store.pool,
        "SELECT COUNT(*) total,SUM(status='active') active FROM accounts",
      ),
      rows(
        store.pool,
        "SELECT COUNT(*) total,SUM(revoked_at IS NULL) active FROM devices",
      ),
      rows(
        store.pool,
        "SELECT COUNT(*) total,SUM(status='uploading') pending FROM sync_snapshots",
      ),
      rows(
        store.pool,
        "SELECT SUM(data_length+index_length) bytes FROM information_schema.tables WHERE table_schema=DATABASE()",
      ),
    ]);
    const disk = await statfs(process.cwd()).catch(() => null);
    return {
      host: { memoryUsed: totalmem() - freemem(), memoryTotal: totalmem(), load: loadavg(), cores: availableParallelism(),
        diskUsed: disk ? (disk.blocks - disk.bfree) * disk.bsize : null,
        diskTotal: disk ? disk.blocks * disk.bsize : null },
      accounts,
      devices,
      snapshots,
      database,
      uptime: process.uptime(),
      metrics,
    };
  });
  app.get("/api/admin/accounts", async (request) => {
    requireAdmin(request);
    const q = request.query as any;
    const offset = Math.min(1000000, Math.max(0, Number(q.offset) || 0)),
      limit = Math.min(100, Math.max(1, Number(q.limit) || 25));
    const search = typeof q.q === "string" ? q.q.slice(0, 254) : "";
    const where = search ? " WHERE email LIKE ? OR display_name LIKE ?" : "";
    const args = search ? ["%" + search + "%", "%" + search + "%"] : [];
    const [count] = await rows(
      store.pool,
      "SELECT COUNT(*) total FROM accounts" + where,
      args,
    );
    const data = await rows(
      store.pool,
      `SELECT id,email,display_name,role,status,created_at FROM accounts${where} ORDER BY created_at DESC LIMIT ${Math.floor(limit)} OFFSET ${Math.floor(offset)}`,
      args,
    );
    return { data, total: Number(count.total) };
  });
  app.get<{ Params: { id: string } }>(
    "/api/admin/accounts/:id",
    async (request) => {
      requireAdmin(request);
      const [data] = await rows(
        store.pool,
        "SELECT id,email,display_name,role,status,created_at FROM accounts WHERE id=?",
        [request.params.id],
      );
      if (!data) throw problem(404, "账号不存在");
      return { data };
    },
  );
  app.put<{ Params: { id: string } }>(
    "/api/admin/accounts/:id",
    async (request) => {
      const actor = requireAdmin(request),
        b = request.body as any;
      if (!["active", "suspended"].includes(b.status))
        throw problem(400, "账号状态不正确");
      const name = typeof b.display_name === "string" ? b.display_name.trim() : null;
      if (name !== null && (!name || [...name].length > 80))
        throw problem(400, "名称需为 1–80 个字符");
      if (actor.id === request.params.id)
        throw problem(400, "不能停用自己的管理员账号");
      await store.transaction(async (db) => {
        const [target] = await rows(
          db,
          "SELECT id,role,status FROM accounts WHERE id=? FOR UPDATE",
          [request.params.id],
        );
        if (!target) throw problem(404, "账号不存在");
        if (target.role === "admin")
          throw problem(403, "管理员账号通过受限维护命令管理");
        await db.execute(
          "UPDATE accounts SET display_name=COALESCE(?,display_name),auth_version=auth_version+?,status=? WHERE id=?",
          [name, target.status !== b.status ? 1 : 0, b.status, target.id],
        );
        if (b.status === "suspended") {
          await db.execute("DELETE FROM sessions WHERE account_id=?", [
            target.id,
          ]);
          await db.execute(
            "UPDATE devices SET revoked_at=? WHERE account_id=? AND revoked_at IS NULL",
            [Date.now(), target.id],
          );
          await db.execute("DELETE FROM device_grants WHERE account_id=?", [
            target.id,
          ]);
        }
        await store.audit(db, actor.id, "admin.account.update", target.id);
      });
      return { data: { id: request.params.id, status: b.status, ...(name ? { display_name: name } : {}) } };
    },
  );
  app.get("/api/admin/storage", async (request) => {
    requireAdmin(request);
    const data = await rows(store.pool,
      `WITH grouped AS (
         SELECT r.account_id, r.collection, COUNT(*) records, SUM(JSON_STORAGE_SIZE(r.payload)) bytes
         FROM sync_records r GROUP BY r.account_id, r.collection
       ), ranked AS (
         SELECT account_id, SUM(bytes) bytes FROM grouped GROUP BY account_id
       )
       SELECT a.id, a.email, g.collection, g.records, g.bytes,
         (SELECT SUM(bytes) FROM ranked) all_bytes
       FROM ranked r JOIN accounts a ON a.id=r.account_id JOIN grouped g ON g.account_id=r.account_id
       ORDER BY r.bytes DESC,a.id,g.bytes DESC`);
    return { data };
  });
  app.get("/api/admin/database", async (request) => {
    requireAdmin(request);
    const data = await rows(
      store.pool,
      `SELECT TABLE_NAME AS id,TABLE_NAME AS table_name,TABLE_ROWS AS table_rows,DATA_LENGTH AS data_length,INDEX_LENGTH AS index_length FROM information_schema.tables WHERE table_schema=DATABASE() ORDER BY TABLE_NAME`,
    );
    const status = await store.pool.query(
      "SHOW GLOBAL STATUS WHERE Variable_name IN ('Threads_connected','Threads_running','Slow_queries','Questions','Uptime','Innodb_buffer_pool_reads','Innodb_buffer_pool_read_requests')",
    );
    return { data, status: status[0] };
  });
  app.get("/api/admin/devices", async (request) => {
    requireAdmin(request);
    return {
      data: await rows(
        store.pool,
        "SELECT d.id,d.name,a.email,d.created_at,d.last_sync,d.revoked_at FROM devices d JOIN accounts a ON a.id=d.account_id ORDER BY d.created_at DESC LIMIT 100",
      ),
    };
  });
  app.post<{ Params: { id: string } }>(
    "/api/admin/devices/:id/revoke",
    async (request) => {
      const actor = requireAdmin(request);
      await store.transaction(async (db) => {
        await db.execute("UPDATE devices SET revoked_at=? WHERE id=?", [
          Date.now(),
          request.params.id,
        ]);
        await store.audit(
          db,
          actor.id,
          "admin.device.revoke",
          request.params.id,
        );
      });
      return { ok: true };
    },
  );
  app.get("/api/admin/audit", async (request) => {
    requireAdmin(request);
    return {
      data: await rows(
        store.pool,
        "SELECT id,account_id,action,target_id,at FROM audit_events ORDER BY id DESC LIMIT 100",
      ),
    };
  });
}
