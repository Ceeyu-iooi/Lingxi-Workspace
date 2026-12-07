// MySQL 8.4+, InnoDB. All account-owned keys start with account_id.
// No SQLite dialect translation or blocking database calls in the cloud service.
export const schema = [
  `CREATE TABLE IF NOT EXISTS cloud_schema(version INT PRIMARY KEY, applied_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3))`,
  `CREATE TABLE IF NOT EXISTS accounts(
 id CHAR(32) CHARACTER SET ascii PRIMARY KEY, email VARCHAR(254) COLLATE utf8mb4_0900_as_ci NOT NULL UNIQUE,
 display_name VARCHAR(80) NOT NULL, password_hash VARCHAR(256) CHARACTER SET ascii NOT NULL,
 role ENUM('user','admin') NOT NULL DEFAULT 'user', status ENUM('active','suspended') NOT NULL DEFAULT 'active',
 auth_version BIGINT UNSIGNED NOT NULL DEFAULT 0,
 created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3), updated_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3))`,
  `CREATE TABLE IF NOT EXISTS email_challenges(
 email VARCHAR(254) COLLATE utf8mb4_0900_as_ci NOT NULL, purpose ENUM('register','reset') NOT NULL,
 digest CHAR(64) CHARACTER SET ascii NOT NULL, expires_at BIGINT UNSIGNED NOT NULL,
 attempts INT NOT NULL DEFAULT 0, sent_at BIGINT UNSIGNED NOT NULL, PRIMARY KEY(email,purpose))`,
  `CREATE TABLE IF NOT EXISTS sessions(
 digest CHAR(64) CHARACTER SET ascii PRIMARY KEY, account_id CHAR(32) CHARACTER SET ascii NOT NULL,
 expires_at BIGINT UNSIGNED NOT NULL, created_at BIGINT UNSIGNED NOT NULL,
 INDEX session_account(account_id), INDEX session_expiry(expires_at), FOREIGN KEY(account_id) REFERENCES accounts(id) ON DELETE CASCADE)`,
  `CREATE TABLE IF NOT EXISTS login_attempts(email VARCHAR(254) COLLATE utf8mb4_0900_as_ci PRIMARY KEY,failures INT NOT NULL DEFAULT 0,window_start BIGINT UNSIGNED NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS devices(
 id CHAR(32) CHARACTER SET ascii PRIMARY KEY, account_id CHAR(32) CHARACTER SET ascii NOT NULL,
 name VARCHAR(80) NOT NULL, token_digest CHAR(64) CHARACTER SET ascii NOT NULL UNIQUE,
 current_snapshot CHAR(32) CHARACTER SET ascii NULL, revoked_at BIGINT UNSIGNED NULL,
 created_at BIGINT UNSIGNED NOT NULL, last_sync BIGINT UNSIGNED NULL,
 INDEX device_account(account_id), FOREIGN KEY(account_id) REFERENCES accounts(id) ON DELETE CASCADE)`,
  `CREATE TABLE IF NOT EXISTS device_grants(
 digest CHAR(64) CHARACTER SET ascii PRIMARY KEY, user_code CHAR(9) CHARACTER SET ascii NOT NULL UNIQUE,
 name VARCHAR(80) NOT NULL, account_id CHAR(32) CHARACTER SET ascii NULL,
 expires_at BIGINT UNSIGNED NOT NULL, last_poll BIGINT UNSIGNED NOT NULL DEFAULT 0,
 INDEX grant_expiry(expires_at), FOREIGN KEY(account_id) REFERENCES accounts(id) ON DELETE CASCADE)`,
  `CREATE TABLE IF NOT EXISTS sync_snapshots(
 id CHAR(32) CHARACTER SET ascii PRIMARY KEY, account_id CHAR(32) CHARACTER SET ascii NOT NULL,
 device_id CHAR(32) CHARACTER SET ascii NOT NULL, status ENUM('uploading','committed') NOT NULL DEFAULT 'uploading',
 expected_pages INT UNSIGNED NOT NULL, created_at BIGINT UNSIGNED NOT NULL, committed_at BIGINT UNSIGNED NULL,
 INDEX snapshot_device(account_id,device_id,created_at), FOREIGN KEY(device_id) REFERENCES devices(id) ON DELETE CASCADE)`,
  `CREATE TABLE IF NOT EXISTS sync_pages(
 snapshot_id CHAR(32) CHARACTER SET ascii NOT NULL, page_no INT UNSIGNED NOT NULL,
 digest CHAR(64) CHARACTER SET ascii NOT NULL, record_count INT UNSIGNED NOT NULL, PRIMARY KEY(snapshot_id,page_no),
 FOREIGN KEY(snapshot_id) REFERENCES sync_snapshots(id) ON DELETE CASCADE)`,
  `CREATE TABLE IF NOT EXISTS sync_records(
 account_id CHAR(32) CHARACTER SET ascii NOT NULL, device_id CHAR(32) CHARACTER SET ascii NOT NULL,
 snapshot_id CHAR(32) CHARACTER SET ascii NOT NULL, page_no INT UNSIGNED NOT NULL, position INT UNSIGNED NOT NULL,
 collection VARCHAR(80) CHARACTER SET ascii NOT NULL, record_key CHAR(64) CHARACTER SET ascii NOT NULL,
 payload JSON NOT NULL, PRIMARY KEY(snapshot_id,page_no,position), INDEX records_account(account_id,collection,device_id),
 FOREIGN KEY(snapshot_id) REFERENCES sync_snapshots(id) ON DELETE CASCADE)`,
  `CREATE TABLE IF NOT EXISTS usage_metrics(
 account_id CHAR(32) CHARACTER SET ascii NOT NULL, device_id CHAR(32) CHARACTER SET ascii NOT NULL,
 snapshot_id CHAR(32) CHARACTER SET ascii NOT NULL, event_key CHAR(64) CHARACTER SET ascii NOT NULL,
 source VARCHAR(40) NOT NULL, model VARCHAR(255) NOT NULL, at VARCHAR(40) CHARACTER SET ascii NOT NULL,
 input_tokens BIGINT UNSIGNED NULL, output_tokens BIGINT UNSIGNED NULL, cached_tokens BIGINT UNSIGNED NULL,
 reasoning_tokens BIGINT UNSIGNED NULL, total_tokens DECIMAL(65,0) NULL, duration_ms BIGINT UNSIGNED NULL,
 cost DECIMAL(65,30) NULL, currency VARCHAR(8) NULL, details JSON NOT NULL,
 PRIMARY KEY(snapshot_id,event_key), INDEX usage_account_time(account_id,at),
 INDEX usage_account_source(account_id,source,at), FOREIGN KEY(snapshot_id) REFERENCES sync_snapshots(id) ON DELETE CASCADE)`,
  `CREATE TABLE IF NOT EXISTS audit_events(
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, account_id CHAR(32) CHARACTER SET ascii NULL,
 action VARCHAR(80) NOT NULL, target_id VARCHAR(80) NOT NULL, at BIGINT UNSIGNED NOT NULL,
 INDEX audit_account(account_id,at))`,
  `INSERT IGNORE INTO cloud_schema(version) VALUES(1)`,
];
