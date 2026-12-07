import { CloudStore, rows } from "./store.ts";
import { email, password, passwordHash, id } from "./security.ts";
// Administrative recovery is an explicit OS-authorized command, never an HTTP backdoor.
const command = process.argv[2];
if (command !== "admin")
  throw Error(
    "用法：LINGXI_ADMIN_EMAIL=... LINGXI_ADMIN_PASSWORD=... node manage.mjs admin",
  );
if (!process.env.MYSQL_URL) throw Error("缺少 MYSQL_URL");
const address = email(process.env.LINGXI_ADMIN_EMAIL),
  hash = await passwordHash(password(process.env.LINGXI_ADMIN_PASSWORD));
const store = new CloudStore(process.env.MYSQL_URL);
try {
  await store.initialize();
  await store.transaction(async (db) => {
    const [existing] = await rows(
      db,
      "SELECT id FROM accounts WHERE email=? FOR UPDATE",
      [address],
    );
    const accountId = existing?.id || id();
    if (existing)
      await db.execute(
        "UPDATE accounts SET role='admin',status='active',password_hash=?,auth_version=auth_version+1 WHERE id=?",
        [hash, accountId],
      );
    else
      await db.execute(
        "INSERT INTO accounts(id,email,display_name,password_hash,role) VALUES(?,?,?,?,'admin')",
        [accountId, address, "管理员", hash],
      );
    await db.execute("DELETE FROM sessions WHERE account_id=?", [accountId]);
    await db.execute(
      "UPDATE devices SET revoked_at=? WHERE account_id=? AND revoked_at IS NULL",
      [Date.now(), accountId],
    );
    await db.execute("DELETE FROM device_grants WHERE account_id=?", [
      accountId,
    ]);
    await store.audit(db, accountId, "maintenance.admin");
  });
  console.info("管理员已配置；密码不会显示");
} finally {
  await store.close();
}
