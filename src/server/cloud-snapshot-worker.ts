import { parentPort, workerData } from "node:worker_threads";
import { openSync, writeSync, closeSync } from "node:fs";
import { join } from "node:path";
import Database from "./sqlite.ts";
import { registerStorageFunctions, registerUsagePayloadReaders } from "./usage-storage.ts";
import { hash } from "./profile.ts";
import type { CloudRecord } from "../shared/cloud-sync.ts";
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
function *records(db: Database, owner: string, includeBusiness: boolean): Generator<CloudRecord> {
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
      const ownerColumn = fields.some((r: any) => r.name === "owner")
        ? "owner"
        : fields.some((r: any) => r.name === "namespace")
          ? "namespace"
          : null;
      const sql =
        `SELECT * FROM "${table}"` + (ownerColumn ? ` WHERE "${ownerColumn}"=?` : "");
      let count = 0;
      for (const row of db
        .prepare(sql)
        .safeIntegers()
        .iterate(...(ownerColumn ? [owner] : []))) {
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
        profileId: owner,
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

const { root, owner, includeBusiness, spool } = workerData as { root: string; owner: string; includeBusiness: boolean; spool: string };
const db = new Database(join(root, "data", "storage", "workbench.sqlite"), { readonly: true, fileMustExist: true });
let fd: number | undefined;
try {
  registerStorageFunctions(db);
  registerUsagePayloadReaders(db);
  db.exec("PRAGMA busy_timeout=15000; BEGIN");
  fd = openSync(spool, "wx", 0o600);
  let pages = 0, recordsPage: string[] = [], bytes = 0;
  const flush = () => {
    if (!recordsPage.length) return;
    writeSync(fd!, '{"records":[' + recordsPage.join(",") + "]}\n");
    pages++; recordsPage = []; bytes = 0;
  };
  for (const record of records(db, owner, includeBusiness)) {
    const encoded = JSON.stringify(record);
    const size = Buffer.byteLength(encoded) + 1;
    if (size > 1500000) throw Error("单条同步资料超过 1.5 MB，请缩小该资料后重试");
    if (recordsPage.length >= 256 || bytes + size > 1500000) flush();
    recordsPage.push(encoded); bytes += size;
  }
  flush();
  db.exec("COMMIT");
  parentPort!.postMessage({ pages });
} catch (error) {
  if (db.inTransaction) db.exec("ROLLBACK");
  throw error;
} finally {
  if (fd !== undefined) closeSync(fd);
  db.close();
}
