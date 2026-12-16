import { existsSync, statSync, realpathSync } from "node:fs";
import { join, basename, dirname } from "node:path";
import { Monitor, canonical, iso } from "./monitor.ts";
import type { JsonObject } from "./profile.ts";
import { listFiles } from "./log-readers.ts";
import { fileIdentity, fileRevision, parseCodexFile, type CodexJob } from "./codex-reader.ts";
import { parseCodexBatch } from "./codex-reader-pool.ts";
import { affectedEvidence } from "./codex-evidence.ts";
import { initSkillCalls, saveSkillCalls } from "./skill-calls.ts";
import { CompactCodexWriter } from "./usage-storage.ts";

const FAILED_READ_RETRY_MS = 5 * 60 * 1000;

export class Codex {
  private scanning: Promise<JsonObject> | null = null;
  private rootJobs = new Map<string,Promise<JsonObject>>();
  private failedReads = new Map<string, { version: string; retryAt: number }>();
  private coverageCache:{key:string;value:JsonObject}|null=null;
  private compact = false;
  constructor(readonly monitor: Monitor,private allowed=()=>true) {
    this.installCoverage();
    initSkillCalls(monitor.profile);
  }
  private installCoverage() {
    const db=this.monitor.profile.db;
    this.compact=db.usageStorage;
    this.coverageCache=null;
    db.exec('CREATE TABLE IF NOT EXISTS codex_coverage_versions(owner TEXT PRIMARY KEY,version INTEGER NOT NULL)');
    for(const table of [db.usageStorage?'compact_codex_evidence':'codex_evidence','codex_reads'])for(const op of ['INSERT','UPDATE','DELETE']){const row=op==='DELETE'?'OLD':'NEW',owner=table.startsWith('compact_')?'(SELECT value FROM usage_strings WHERE k='+row+'.owner)':row+'.owner';db.exec(`CREATE TRIGGER IF NOT EXISTS coverage_${table}_${op.toLowerCase()} AFTER ${op} ON ${table} BEGIN INSERT INTO codex_coverage_versions VALUES(${owner},1) ON CONFLICT(owner) DO UPDATE SET version=version+1; END;`);}
  }
  parse(file:string){return parseCodexFile(file);}
  get running() {
    return !!this.scanning;
  }
  async idle() {
    await this.scanning?.catch(() => {});
  }
  sync(root: string) {
    const active=this.rootJobs.get(root);
    if(active)return active;
    const previous = this.scanning,
      next = (
        previous ? previous.catch(() => undefined) : Promise.resolve()
      ).then(() => this.scan(root));
    this.scanning = next;
    this.rootJobs.set(root,next);
    next
      .finally(() => {
        if (this.scanning === next) this.scanning = null;
        if(this.rootJobs.get(root)===next)this.rootJobs.delete(root);
      })
      .catch(() => {});
    return next;
  }
  private async scan(root: string) {
    // A fresh Profile is switched to packed storage after the first Monitor
    // is constructed. Its old table triggers do not survive this conversion.
    if (this.compact !== this.monitor.profile.db.usageStorage) this.installCoverage();
    const begun=performance.now();
    const profile=this.monitor.profile, owner=profile.owner, db=profile.db;
    const check = () => {
      if(owner !== profile.owner || db !== profile.db) throw new Error("Profile 已切换");
      if(!this.allowed()) throw Error("日志监测已停止");
    };
    if (!existsSync(root) || !statSync(root).isDirectory())
      throw new Error("Codex sessions 目录不存在");
    const canonicalRoot = realpathSync(root),
      roots = [canonicalRoot],
      sibling = join(
        dirname(canonicalRoot),
        basename(canonicalRoot) === "sessions"
          ? "archived_sessions"
          : "sessions",
      );
    if (
      ["sessions", "archived_sessions"].includes(basename(canonicalRoot)) &&
      existsSync(sibling)
    )
      roots.push(realpathSync(sibling));
    const files = [
        ...new Set(
          (
            await Promise.all(
              roots.map((r) => listFiles(r, (n) => /\.jsonl(?:\.zst)?$/i.test(n))),
            )
          ).flat(),
        ),
      ].sort().reverse(),
      cursors = new Map<string, JsonObject>(),
      parsed: JsonObject[] = [],
      errors: JsonObject[] = [];
    check();
    // Keep only the cheap revision tuple for unchanged files. Decode an exact
    // resume context only when the corresponding log actually changed.
    const saved = db.prepare(`SELECT path,offset,
      json_extract(state,'$.size') AS size, json_extract(state,'$.more') AS more,
      json_extract(state,'$.mtime') AS mtime, json_extract(state,'$.ctime') AS ctime,
      json_extract(state,'$.fileId') AS fileId, json_extract(state,'$.scannerVersion') AS scannerVersion,
      json_extract(state,'$.skillVersion') AS skillVersion
      FROM cursors WHERE owner=?`);
    for (const cursor of saved.iterate(owner)) cursors.set(cursor.path, cursor);
    let pending = 0;
    const discovered=performance.now();
    const changed = new Map<string, string>();
    const jobs:CodexJob[] = [];
    const readState = db.prepare("SELECT offset,state FROM cursors WHERE owner=? AND path=?");
    const now = Date.now();
    for (const [file, failure] of this.failedReads) {
      if (failure.retryAt <= now) this.failedReads.delete(file);
    }
    for (const file of files) {
      if(!this.allowed())throw Error('日志监测已停止');
      const stat = statSync(file, { bigint: true, throwIfNoEntry: false });
      if (!stat) continue;
      const version = fileRevision(stat);
      if (this.failedReads.get(file)?.version === version) continue;
      const prior = cursors.get(file);
      if (prior?.scannerVersion === 7 && prior.skillVersion === 1 && !prior.more && prior.mtime === String(stat.mtimeNs) &&
          (prior.fileId == null ? prior.offset === Number(stat.size) :
            prior.size === Number(stat.size) && prior.fileId === fileIdentity(stat) &&
            prior.ctime === String(stat.ctimeNs))) continue;
      if (changed.size >= (cursors.size?256:32)) {
        pending++;
        continue;
      }
      changed.set(file, version);
      jobs.push({path:file, cursor:prior ? readState.get(owner,file) : undefined});
    }
    let scanned=0, imported=0, corrected=0, commitMs=0, retained=0;
    const flush = () => {
      if(!parsed.length) return;
      check();
      const started = performance.now();
      const committed = this.commitBatch(parsed);
      commitMs += performance.now()-started;
      imported += committed.imported;
      corrected += committed.corrected;
      scanned += parsed.length;
      parsed.length = 0;
      retained = 0;
    };
    for await (const result of parseCodexBatch(jobs)) {
      check();
      if(result.item){
        this.failedReads.delete(result.path);
        if(result.item.state.more) pending++;
        const count = result.item.observations.length + result.item.timings.length + result.item.skillCalls.calls.length;
        if(retained+count>4096) flush();
        parsed.push(result.item);
        retained += count;
        if(parsed.length>=32 || retained>=2048) {
          flush();
          await new Promise<void>(resolve=>setImmediate(resolve));
        }
      } else if(result.error){
        this.failedReads.set(result.path, {
          version: changed.get(result.path)!,
          retryAt: Date.now() + FAILED_READ_RETRY_MS,
        });
        errors.push(result.error);
        db.prepare("INSERT OR REPLACE INTO codex_reads VALUES(?,?,?)").run(
          owner, result.path, result.error.error,
        );
      }
    }
    check();
    flush();
    return {
      imported, corrected, scanned, attempted:changed.size, files:files.length,
      errors, truncated:!!pending, pending, syncedAt:iso(),
      timings:{discoverMs:discovered-begun, parseMs:performance.now()-discovered-commitMs, commitMs},
    };
  }
  private commitBatch(parsed:JsonObject[]) {
    const profile=this.monitor.profile, db=profile.db, owner=profile.owner;
    let imported=0, corrected=0;
    profile.transaction(() => {
      const writer=db.usageStorage?new CompactCodexWriter(db,owner):null;
      const incoming = parsed.flatMap(item => item.observations);
      const affected = affectedEvidence(db, owner, incoming);
      const existingById = new Map<string, JsonObject>(),
        snapshots = new Map<string, Map<string, JsonObject>>(),
        inherited = new Map<string, string>(),
        ancestors = new Map<string, JsonObject>(),
        children: JsonObject[] = [];
      const rememberSnapshot = (e:JsonObject) => {
        if(!e.id.startsWith('codex:v4:s:'))return;
        const key=canonical([e.session,e.at]);
        let bucket=snapshots.get(key);
        if(!bucket)snapshots.set(key,bucket=new Map());
        bucket.set(e.id,e);
      };
      const indexFamily = (e: JsonObject) => {
        if (affected.parents.has(e.session) && e.at) {
          const key = canonical([e.session, e.cumulative, e.last_usage]);
          const previous = inherited.get(key);
          if (!previous || e.at < previous) inherited.set(key, e.at);
        }
        if (e.lineage?.parent) {
          ancestors.set(e.session, e.lineage);
          if (e.verified) children.push(e);
        }
      };
      for (const e of affected.rows) {
        existingById.set(e.id, e);
        rememberSnapshot(e);
        indexFamily(e);
      }
      incoming.forEach(indexFamily);
      const isInherited = (e: JsonObject) => {
        if (!e.lineage?.parent) return false;
        const seen = new Set([e.session]);
        let link = e.lineage;
        while (link?.parent && !seen.has(link.parent)) {
          seen.add(link.parent);
          const when = inherited.get(canonical([link.parent, e.cumulative, e.last_usage]));
          if (when && when <= link.before) return true;
          link = ancestors.get(link.parent);
        }
        return false;
      };
      const retire = (id: string, reason: string) => {
        if(writer)imported+=writer.flush();
        const old = db
          .prepare("SELECT * FROM events WHERE owner=? AND id=?")
          .get(owner, id) as JsonObject | undefined;
        if (old) {
          db.prepare(
            "INSERT OR IGNORE INTO codex_retired VALUES(?,?,?,?,?)",
          ).run(owner, id, canonical(old), reason, iso());
          db.prepare("DELETE FROM events WHERE owner=? AND id=?").run(
            owner,
            id,
          );
          corrected++;
        }
      };
      // A newly received parent can prove an unchanged child was inherited.
      // Recheck retained evidence without rereading every unchanged log file.
      for (const e of children) {
        if (!e.id || !isInherited(e)) continue;
        retire(e.id, "inherited_copy");
        db.prepare(
          "UPDATE codex_evidence SET verified=0,usage='null',reason='inherited_copy' WHERE owner=? AND id=?",
        ).run(owner, e.id);
        e.verified=0;e.reason='inherited_copy';e.usage='null';
      }
      for (const item of parsed) {
        for(const timing of item.timings||[])this.monitor.activity.put(timing);
        db.prepare("DELETE FROM codex_reads WHERE owner=? AND path=?").run(
          owner,
          item.path,
        );
        for (const e of item.observations as JsonObject[]) {
          if (isInherited(e)) {
            e.usage = null;
            e.verified = 0;
            e.reason = "inherited_copy";
            retire(e.id, "inherited_copy");
          }
          if(e.reason==='duplicate_usage_mirror')retire(e.id,'duplicate_usage_mirror');
          const existing = existingById.get(e.id);
          if (existing?.verified && e.verified) {
            if (
              existing.usage !== canonical(e.usage) ||
              existing.model !== e.model
            ) {
              e.usage = null;
              e.verified = 0;
              e.reason = "conflicting_evidence";
              retire(e.id, e.reason);
            } else {
              db.prepare("INSERT OR IGNORE INTO codex_links VALUES(?,?,?)").run(
                owner,
                item.path,
                e.id,
              );
              continue;
            }
          } else if (
            existing &&
            !["inherited_copy","duplicate_usage_mirror"].includes(e.reason) &&
            (existing.verified ||
              ["conflicting_evidence", "conflicting_snapshot"].includes(
                existing.reason,
              ))
          ) {
            db.prepare("INSERT OR IGNORE INTO codex_links VALUES(?,?,?)").run(
              owner,
              item.path,
              e.id,
            );
            continue;
          }
          if (e.id.startsWith("codex:v4:s:") && e.verified && e.at) {
            // The compatibility view's ordering made this query scan all of
            // the owner's evidence for every snapshot. The transaction already
            // owns this exact evidence set; index only the same session/time.
            const candidates = [...(snapshots.get(canonical([e.session,e.at]))?.values()||[])]
                .filter(c=>c.id!==e.id&&(c.verified||c.reason==='conflicting_snapshot')),
              end = BigInt(e.cumulative.total),
              start = end - BigInt(e.usage.total);
            let conflicting = false;
            for (const c of candidates) {
              const last = c.last_usage;
              if (!last) continue;
              const otherEnd = BigInt(c.cumulative.total),
                otherStart = otherEnd - BigInt(last.total);
              if (
                (start > otherStart ? start : otherStart) <
                (end < otherEnd ? end : otherEnd)
              ) {
                retire(c.id, "conflicting_snapshot");
                db.prepare(
                  "UPDATE codex_evidence SET verified=0,reason='conflicting_snapshot' WHERE owner=? AND id=?",
                ).run(owner, c.id);
                c.verified=0;c.reason='conflicting_snapshot';
                conflicting = true;
              }
            }
            if (conflicting) {
              e.usage = null;
              e.verified = 0;
              e.reason = "conflicting_snapshot";
            }
          }
          const columns = [
            "id",
            "session",
            "at",
            "provider",
            "model",
            "cumulative",
            "last_usage",
            "usage",
            "baseline",
            "reason",
            "verified",
            "raw",
            "lineage",
          ];
          const encoded=Object.fromEntries(columns.map(k=>[k,
            ['cumulative','last_usage','usage','baseline','raw','lineage'].includes(k)?canonical(e[k]):e[k]]));
          const meta={id:e.id,at:e.at,source:'codex',agent:'Codex',provider:e.provider,model:e.model,session:e.session,project:e.project,auth_mode:'local-log'};
          if(writer)imported+=writer.add({...encoded,owner},e.verified?this.monitor.formatEvent(null,meta,e.usage):null,item.path);
          else {
          db.prepare(
            "INSERT OR REPLACE INTO codex_evidence VALUES(" +
              Array(14).fill("?").join(",") +
              ")",
          ).run(
            owner,
            ...columns.map(k => encoded[k]),
          );
          db.prepare("INSERT OR IGNORE INTO codex_links VALUES(?,?,?)").run(
            owner,
            item.path,
            e.id,
          );
          if (e.verified)
            imported += this.monitor.record(
              null,
              {
                id: e.id,
                at: e.at,
                source: "codex",
                agent: "Codex",
                provider: e.provider,
                model: e.model,
                session: e.session,
                project: e.project,
                auth_mode: "local-log",
              },
              e.usage,
            );
          }
          // Keep no references to the raw evidence beyond this batch. Responses
          // need only identity/conflict fields; snapshots also need their intervals.
          const stored: JsonObject = { id:e.id, verified:e.verified, reason:e.reason,
            usage:encoded.usage, model:e.model };
          if (e.id.startsWith("codex:v4:s:")) {
            Object.assign(stored, { session:e.session, at:e.at, cumulative:e.cumulative, last_usage:e.last_usage });
            rememberSnapshot(stored);
          }
          existingById.set(e.id, stored);
        }
      }
      if(writer)imported+=writer.flush();
      saveSkillCalls(profile, parsed.map(item => item.skillCalls).filter(batch => batch.days.size), "codex");
      // The cursor and the observations it covers become visible together.
      // A failed final pack or cursor trigger rolls the entire batch back.
      for (const item of parsed) {
        db.prepare("INSERT OR REPLACE INTO cursors VALUES(?,?,?,?)").run(
          owner,
          item.path,
          item.offset,
          canonical(item.state),
        );
      }
      affected.commit();
      db.prepare("INSERT OR REPLACE INTO codex_meta VALUES(?,?)").run(owner, 4);
    });
    return {imported,corrected};
  }
  coverage() {
    const p=this.monitor.profile,db=p.db,owner=p.owner;
    const version=db.prepare('SELECT version FROM codex_coverage_versions WHERE owner=?').get(owner)?.version||0,key=owner+':'+version;
    if(this.coverageCache?.key===key)return structuredClone(this.coverageCache.value);
    // Most evidence is verified. Read its hot reason counts without decompressing cumulative snapshots.
    const compact=db.usageStorage,groups=(compact?db.prepare('SELECT s.value reason,COUNT(*) n FROM compact_codex_evidence e JOIN usage_strings s ON s.k=e.reason WHERE e.owner=(SELECT k FROM usage_strings WHERE value=?) GROUP BY e.reason'):db.prepare('SELECT reason,COUNT(*) n FROM codex_evidence WHERE owner=? GROUP BY reason')).all(owner) as JsonObject[];
    const issues:JsonObject={};for(const row of groups)if(!['verified','context_estimate','empty_snapshot','inherited_copy','history_gap'].includes(row.reason))issues[row.reason]=Number(row.n);
    if(groups.some(row=>row.reason==='history_gap')){
      // Only sessions with gaps need cumulative/baseline comparison; preserve exact previous semantics.
      const rows=(compact?db.prepare("SELECT e.session,lingxi_read_payload(p.delta,p.pack,p.ordinal,0) cumulative,lingxi_read_payload(p.delta,p.pack,p.ordinal,3) baseline,s.value reason FROM compact_codex_evidence e JOIN usage_payloads p ON p.k=e.payload JOIN usage_strings s ON s.k=e.reason WHERE e.owner=(SELECT k FROM usage_strings WHERE value=?) AND e.session IN (SELECT session FROM compact_codex_evidence WHERE owner=(SELECT k FROM usage_strings WHERE value=?) AND reason=(SELECT k FROM usage_strings WHERE value='history_gap'))"):db.prepare("SELECT session,cumulative,baseline,reason FROM codex_evidence WHERE owner=? AND session IN (SELECT session FROM codex_evidence WHERE owner=? AND reason='history_gap')")).all(owner,owner) as JsonObject[];
      const known=new Set(rows.map(row=>canonical([row.session,row.cumulative])));let missing=0;for(const row of rows)if(row.reason==='history_gap'&&!known.has(canonical([row.session,row.baseline])))missing++;if(missing)issues.history_gap=missing;
    }
    const failed=Number(db.prepare('SELECT count(*) count FROM codex_reads WHERE owner=?').get(owner)?.count||0);if(failed)issues.unreadable_sources=failed;
    const value={version:4,incomplete:!!Object.keys(issues).length,issues,message:Object.keys(issues).length?'历史记录不完整，仅统计已核验用量':''};this.coverageCache={key,value};return structuredClone(value);
  }
}
