// Derived from the opt-in Claude Code and Codex readers. Never read files from
// this module, accept arbitrary paths from the browser, or retain tool arguments.
import {hash, type JsonObject, type ProfileStore} from "./profile.ts";
import {addDays, shanghaiDay} from "./usage-summary.ts";

type Observations = {
  days: Map<string, boolean>;
  calls: {key: string; day: string; skill: string; shared?: boolean}[];
};
export const observations = (): Observations => ({days: new Map(), calls: []});

export function observeSkillCalls(row: JsonObject, out: Observations) {
  const m = row.message;
  if (row.type !== "assistant" || !m || m.model === "<synthetic>" ||
      (m.role && m.role !== "assistant") || !Array.isArray(m.content) || !m.content.length ||
      typeof row.timestamp !== "string" || !/(Z|[+-]\d\d:\d\d)$/i.test(row.timestamp) ||
      !Number.isFinite(Date.parse(row.timestamp))) return;
  const day = shanghaiDay(row.timestamp);
  let observed = false, partial = false;
  for (const block of m.content) {
    if (!block || typeof block !== "object" || !["text","thinking","redacted_thinking","tool_use"].includes(block.type)) continue;
    observed = true;
    if (block.type !== "tool_use" || block.name !== "Skill") continue;
    const name = block.input?.skill;
    if (typeof block.id !== "string" || !/^[\w-]{1,256}$/.test(block.id) ||
        typeof name !== "string" || !/^[\p{L}\p{N}_][\p{L}\p{N}._:-]{0,127}$/u.test(name)) {
      partial = true;
      continue;
    }
    // Claude tool_use IDs survive transcript copies and streamed snapshots.
    out.calls.push({key:hash("claude:skill:" + block.id), day, skill:name});
  }
  if (observed) out.days.set(day, partial || !!out.days.get(day));
}

export function initSkillCalls(profile: ProfileStore) {
  profile.db.exec(`
    CREATE TABLE IF NOT EXISTS observed_skill_days(
      owner TEXT NOT NULL, day TEXT NOT NULL, partial INTEGER NOT NULL,
      PRIMARY KEY(owner,day)) WITHOUT ROWID;
    CREATE TABLE IF NOT EXISTS observed_skill_calls(
      owner TEXT NOT NULL, key TEXT NOT NULL, day TEXT NOT NULL, skill TEXT,
      PRIMARY KEY(owner,key)) WITHOUT ROWID;
    CREATE INDEX IF NOT EXISTS observed_skill_range ON observed_skill_calls(owner,day,skill);
    CREATE TABLE IF NOT EXISTS codex_skill_days(
      owner TEXT NOT NULL, day TEXT NOT NULL, partial INTEGER NOT NULL,
      PRIMARY KEY(owner,day)) WITHOUT ROWID;
    CREATE TABLE IF NOT EXISTS codex_skill_calls(
      owner TEXT NOT NULL, key TEXT NOT NULL, day TEXT NOT NULL, skill TEXT, shared INTEGER NOT NULL,
      PRIMARY KEY(owner,key)) WITHOUT ROWID;
    CREATE INDEX IF NOT EXISTS codex_skill_range ON codex_skill_calls(owner,day,shared,skill);
  `);
}

// Called inside the same transaction as the successful stable-file cursors.
// A conflicting ID must never count as two different skills or dates.
export function saveSkillCalls(profile: ProfileStore, batches: Observations[], source: "claude" | "codex" = "claude") {
  if (!batches.length) return;
  const codex = source === "codex";
  const table = codex ? "codex_skill" : "observed_skill";
  const day = profile.db.prepare(`INSERT INTO ${table}_days VALUES(?,?,?)
    ON CONFLICT(owner,day) DO UPDATE SET partial=1 WHERE excluded.partial>partial`);
  const call = profile.db.prepare(`INSERT INTO ${table}_calls VALUES(?,?,?,?${codex ? ",?" : ""})
    ON CONFLICT(owner,key) DO UPDATE SET skill=NULL
    WHERE skill IS NULL OR skill!=excluded.skill OR day!=excluded.day ${codex ? "OR shared!=excluded.shared" : ""} RETURNING day,skill`);
  for (const batch of batches) {
    for (const [date, partial] of batch.days) day.run(profile.owner,date,Number(partial));
    for (const event of batch.calls) {
      const conflict = call.get(profile.owner,event.key,event.day,event.skill,...(codex ? [Number(event.shared === true)] : []));
      if (conflict?.skill === null) {
        day.run(profile.owner,conflict.day,1);
        day.run(profile.owner,event.day,1);
      }
    }
  }
}

export function skillCallSummary(profile: ProfileStore, query: JsonObject, enabled: boolean, collection?: JsonObject) {
  const days = [7,30,90].includes(Number(query.days)) ? Number(query.days) : 30;
  const end = shanghaiDay(Date.now()), start = addDays(end,1-days);
  const focus = typeof query.day === "string" && /^\d{4}-\d\d-\d\d$/.test(query.day) &&
    query.day >= start && query.day <= end && Number.isFinite(Date.parse(query.day)) && addDays(query.day,0) === query.day ? query.day : "";
  const {owner,db} = profile;
  const source = query.source ?? "claude";
  if (source !== "codex" && source !== "shared" && source !== "claude") throw Error("技能来源不正确");
  const table = source === "claude" ? "observed_skill" : "codex_skill";
  const daily = db.prepare(`SELECT d.day, count(c.skill) AS calls, max(d.partial) OR count(c.key)>count(c.skill) AS partial
    FROM ${table}_days d LEFT JOIN ${table}_calls c ON d.owner=c.owner AND d.day=c.day ${source==="shared" ? "AND c.shared=1" : ""}
    WHERE d.owner=? AND d.day BETWEEN ? AND ? GROUP BY d.day ORDER BY d.day`).all(owner,start,end);
  const scope = [owner,focus || start,focus || end];
  const ranked = db.prepare(`SELECT skill, count(*) AS calls, count(*) OVER() AS distinctSkills FROM ${table}_calls
    WHERE owner=? AND day BETWEEN ? AND ? AND skill IS NOT NULL ${source==="shared" ? "AND shared=1" : ""}
    GROUP BY skill ORDER BY calls DESC,skill COLLATE NOCASE,skill LIMIT 12`).all(...scope);
  const coverage = daily.filter(row=>!focus || row.day===focus);
  const collecting = enabled && collection?.status==="collecting";
  // A failed source stays in retry cooldown even after the next scheduler tick.
  const failure = enabled && (!!collection?.error || collection?.status==="error" ||
    (source !== "claude" && !!db.prepare("SELECT 1 FROM codex_reads WHERE owner=? LIMIT 1").get(owner)));
  const partial = failure || coverage.some(d=>d.partial);
  const calls = coverage.reduce((n,d)=>n+Number(d.calls),0);
  const known = !!coverage.length && (calls>0 || !(partial || collecting));
  return {
    source,enabled,days,start,end,focus,partial,
    collecting,
    daily:daily.map(d=>({day:d.day,calls:d.calls || (d.partial || failure || collecting ? null : 0)})),
    total: known ? calls : null,
    distinctSkills:known ? (ranked[0]?.distinctSkills ?? 0) : null,
    ranked:ranked.map(({skill,calls})=>({skill,calls})),
  };
}
