import type SQLite from "./sqlite.ts";
import { parseExact, type JsonObject } from "./profile.ts";

/**
 * A fork can arrive before its parent. Narrow by the entire connected component,
 * not just edited files or their current cursors: archived evidence may be the
 * only surviving copy of a child's lineage. Edges are merely a conservative
 * read index; only the retained evidence below can prove inheritance.
 */
export function affectedEvidence(db: SQLite, owner: string, incoming: JsonObject[]) {
  if (!db.inTransaction) throw Error("需要在采集事务中读取关联证据");
  db.exec(`CREATE TABLE IF NOT EXISTS codex_fork_edges(
    owner TEXT NOT NULL,child TEXT NOT NULL,parent TEXT NOT NULL,
    PRIMARY KEY(owner,child,parent)) WITHOUT ROWID;
    CREATE INDEX IF NOT EXISTS codex_fork_parent ON codex_fork_edges(owner,parent,child);
    CREATE TABLE IF NOT EXISTS codex_fork_revisions(owner TEXT PRIMARY KEY,version INTEGER NOT NULL)`);
  const revision = () => db.prepare("SELECT version FROM codex_coverage_versions WHERE owner=?").get(owner)?.version ?? 0;
  const previous = db.prepare("SELECT version FROM codex_fork_revisions WHERE owner=?").get(owner);
  const edge = db.prepare("INSERT OR IGNORE INTO codex_fork_edges VALUES(?,?,?)");
  // A lineage repeats on every response. Write each edge only once per pass.
  const seen = new Map<string, Set<string>>();
  const link = (session: string, parent?: string) => {
    if (!parent || session == null) return;
    let known = seen.get(session);
    if (!known) seen.set(session, known = new Set());
    if (known.has(parent)) return;
    edge.run(owner, session, parent);
    known.add(parent);
  };
  if (previous?.version !== revision()) {
    // First upgrade or out-of-band evidence changes. Read just lineage once,
    // in pack order. Never inflate all token snapshots into a JS array.
    db.prepare("DELETE FROM codex_fork_edges WHERE owner=?").run(owner);
    const sql = db.usageStorage
      ? `SELECT s.value AS session,lingxi_read_payload(p.delta,p.pack,p.ordinal,5) AS lineage
         FROM compact_codex_evidence e INDEXED BY compact_codex_payload_scan
         JOIN usage_strings s ON s.k=e.session JOIN usage_payloads p ON p.k=e.payload
         WHERE e.owner=(SELECT k FROM usage_strings WHERE value=?) ORDER BY e.payload`
      : "SELECT session,lineage FROM codex_evidence WHERE owner=?";
    for (const row of db.prepare(sql).iterate(owner)) {
      link(row.session, JSON.parse(row.lineage)?.parent);
    }
  }

  const changed = new Set<string>();
  for (const e of incoming) {
    changed.add(e.session);
    link(e.session, e.lineage?.parent);
  }
  // UNION (not UNION ALL) terminates for cycles and multiple parent claims.
  const component = db.prepare(`WITH RECURSIVE affected(session) AS (
    SELECT value FROM json_each(?)
    UNION SELECT e.child FROM codex_fork_edges e JOIN affected a ON e.parent=a.session WHERE e.owner=?
    UNION SELECT e.parent FROM codex_fork_edges e JOIN affected a ON e.child=a.session WHERE e.owner=?
  ) SELECT a.session, EXISTS(SELECT 1 FROM codex_fork_edges e WHERE e.owner=? AND e.parent=a.session) AS is_parent FROM affected a`);
  const members = component.all(JSON.stringify([...changed]), owner, owner, owner);
  const parents = new Set(members.filter(r => r.is_parent).map(r => r.session));
  // Forked sessions need ancestry and late-parent correction. For an isolated
  // session there are exactly two ways an old row can affect this batch:
  // identical stable ID, or an overlapping snapshot at the same session/time.
  // Resolve those keys through the existing indexes *before* unpacking data.
  const family = parents.size > 0;
  const args = family
    ? [owner, JSON.stringify(members.map(r => r.session))]
    : [owner, JSON.stringify(incoming.map(e=>e.id)),
       JSON.stringify(incoming.filter(e=>e.id.startsWith('codex:v4:s:') && e.verified && e.at)
         .map(e=>[e.session,e.at])), owner];
  const compactKeys = family
    ? "e.session IN (SELECT k FROM usage_strings WHERE value IN (SELECT value FROM json_each(?)))"
    : `e.id IN (
        SELECT k FROM usage_ids WHERE lingxi_id(value) IN (SELECT value FROM json_each(?))
        UNION
        SELECT prior.id FROM json_each(?) j
        CROSS JOIN compact_codex_evidence prior INDEXED BY compact_codex_origin
        WHERE prior.owner=(SELECT k FROM usage_strings WHERE value=?)
        AND prior.session=(SELECT k FROM usage_strings WHERE value=json_extract(j.value,'$[0]'))
        AND prior.at=json_extract(j.value,'$[1]')
      )`;
  const legacyKeys = family
    ? "session IN (SELECT value FROM json_each(?))"
    : `id IN (
        SELECT value FROM json_each(?)
        UNION
        SELECT prior.id FROM json_each(?) j CROSS JOIN codex_evidence prior
        WHERE prior.owner=? AND prior.session=json_extract(j.value,'$[0]') AND prior.at=json_extract(j.value,'$[1]')
      )`;
  // Unary + keeps numeric pack order while preventing SQLite from picking
  // an owner-wide payload index scan just to avoid sorting a few matching IDs.
  const sql = db.usageStorage
    ? `SELECT lingxi_id(i.value) id,e.verified,s.value session,e.at,
         lingxi_read_payload(p.delta,p.pack,p.ordinal,0) cumulative,
         lingxi_read_payload(p.delta,p.pack,p.ordinal,1) last_usage,
         lingxi_read_payload(p.delta,p.pack,p.ordinal,5) lineage,
         lingxi_read_payload(p.delta,p.pack,p.ordinal,2) usage,
         m.value model,r.value reason
       FROM compact_codex_evidence e ${family ? "INDEXED BY compact_codex_origin" : ""}
       JOIN usage_ids i ON i.k=e.id JOIN usage_strings s ON s.k=e.session
       JOIN usage_payloads p ON p.k=e.payload
       LEFT JOIN usage_strings m ON m.k=e.model LEFT JOIN usage_strings r ON r.k=e.reason
       WHERE e.owner=(SELECT k FROM usage_strings WHERE value=?) AND ${compactKeys}
       ORDER BY +e.payload`
    : `SELECT id,verified,session,at,cumulative,last_usage,lineage,usage,model,reason
       FROM codex_evidence WHERE owner=? AND ${legacyKeys} ORDER BY +rowid`;
  function* rows() {
    if(!incoming.length) return;
    for (const row of db.prepare(sql).iterate(...args)) {
      row.lineage = JSON.parse(row.lineage);
      if (row.lineage?.parent || parents.has(row.session) || row.id.startsWith("codex:v4:s:")) {
        row.cumulative = parseExact(row.cumulative);
        row.last_usage = parseExact(row.last_usage);
      }
      yield row as JsonObject;
    }
  }
  return {
    parents,
    rows: rows(),
    commit() {
      db.prepare("INSERT OR REPLACE INTO codex_fork_revisions VALUES(?,?)").run(owner, revision());
    },
  };
}
