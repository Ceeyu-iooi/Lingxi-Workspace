import mysql, {
  type PoolConnection,
  type Pool,
  type RowDataPacket,
} from "mysql2/promise";
import { schema } from "./schema.ts";
import { readFileSync } from "node:fs";
export type SQL = Pick<Pool, "execute" | "query"> | PoolConnection;
export async function rows<T = Record<string, any>>(
  db: SQL,
  sql: string,
  args: any[] = [],
): Promise<T[]> {
  const [result] = await db.execute<RowDataPacket[]>(sql, args);
  return result as T[];
}
export class CloudStore {
  readonly pool: Pool;
  constructor(url: string) {
    const parsed = new URL(url);
    if (parsed.protocol !== "mysql:") throw Error("MYSQL_URL 必须使用 mysql:");
    this.pool = mysql.createPool({
      host: parsed.hostname,
      port: Number(parsed.port || 3306),
      user: decodeURIComponent(parsed.username),
      password: decodeURIComponent(parsed.password),
      database: parsed.pathname.slice(1),
      connectionLimit: 8,
      queueLimit: 64,
      waitForConnections: true,
      connectTimeout: 10000,
      enableKeepAlive: true,
      charset: "utf8mb4",
      supportBigNumbers: true,
      bigNumberStrings: true,
      decimalNumbers: false,
      multipleStatements: false,
      ...(process.env.MYSQL_SSL_CA
        ? {
            ssl: {
              ca: readFileSync(process.env.MYSQL_SSL_CA),
              rejectUnauthorized: true,
              verifyIdentity: true,
            },
          }
        : {}),
    });
  }
  async initialize() {
    const db = await this.pool.getConnection();
    let locked = false;
    try {
      const [lock] = await rows(
        db,
        "SELECT GET_LOCK('lingxi-cloud-schema',10) acquired",
      );
      if (Number(lock.acquired) !== 1)
        throw Error("数据库模式正在升级，请稍后重试");
      locked = true;
      await db.query(schema[0]);
      const [version] = await rows(
        db,
        "SELECT MAX(version) n FROM cloud_schema",
      );
      if (Number(version.n) > 2)
        throw Error("数据库模式高于当前程序版本，拒绝降级启动");
      for (const ddl of schema.slice(1)) await db.query(ddl);
      if (Number(version.n) < 2) {
        const columns = await rows(
          db,
          "SHOW COLUMNS FROM accounts LIKE 'auth_version'",
        );
        if (!columns.length)
          await db.query(
            "ALTER TABLE accounts ADD COLUMN auth_version BIGINT UNSIGNED NOT NULL DEFAULT 0",
          );
        const [cost] = await rows(
          db,
          "SHOW COLUMNS FROM usage_metrics LIKE 'cost'",
        );
        if (cost.Type !== "decimal(65,30)")
          await db.query(
            "ALTER TABLE usage_metrics MODIFY COLUMN cost DECIMAL(65,30) NULL",
          );
        await db.execute("INSERT IGNORE INTO cloud_schema(version) VALUES(2)");
      }
    } finally {
      if (locked) await db.query("SELECT RELEASE_LOCK('lingxi-cloud-schema')");
      db.release();
    }
  }
  async transaction<T>(fn: (db: PoolConnection) => Promise<T>) {
    const db = await this.pool.getConnection();
    try {
      await db.beginTransaction();
      const result = await fn(db);
      await db.commit();
      return result;
    } catch (error) {
      await db.rollback();
      throw error;
    } finally {
      db.release();
    }
  }
  audit(db: SQL, account: string | null, action: string, target = "") {
    return db.execute(
      "INSERT INTO audit_events(account_id,action,target_id,at) VALUES(?,?,?,?)",
      [account, action, target, Date.now()],
    );
  }
  async close() {
    await this.pool.end();
  }
}
