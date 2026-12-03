import { existsSync, statSync, realpathSync } from "node:fs";
import { join, basename, dirname } from "node:path";
import { Monitor, canonical, iso } from "./monitor.ts";
import { parseExact, type JsonObject } from "./profile.ts";
import { listFiles } from "./log-readers.ts";
import { parseCodexFile } from "./codex-reader.ts";
import { parseCodexBatch } from "./codex-reader-pool.ts";
import { CompactCodexWriter } from "./usage-storage.ts";

const FAILED_READ_RETRY_MS = 5 * 60 * 1000;

export class Codex {
  private scanning: Promise<JsonObject> | null = null;
  private rootJobs = new Map<string,Promise<JsonObject>>();
  private failedReads = new Map<string, { version: string; retryAt: number }>();
  private coverageCache:{key:string;value:JsonObject}|null=null;
  constructor(readonly monitor: Monitor,private allowed=()=>true) {
    const db=monitor.profile.db;db.exec('CREATE TABLE IF NOT EXISTS codex_coverage_versions(owner TEXT PRIMARY KEY,version INTEGER NOT NULL)');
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
    const begun=performance.now();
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
      profile = this.monitor.profile,
      owner = profile.owner,
      db = profile.db,
      cursors = new Map(
        (
          db
            .prepare("SELECT * FROM cursors WHERE owner=?")
            .all(owner) as JsonObject[]
        ).map((r) => [r.path, r]),
      ),
      parsed: JsonObject[] = [],
      errors: JsonObject[] = [];
    let pending = 0;
    const discovered=performance.now();
    const changed = new Map<string, string>();
    const now = Date.now();
    for (const [file, failure] of this.failedReads) {
      if (failure.retryAt <= now) this.failedReads.delete(file);
    }
    for (const file of files) {
      if(!this.allowed())throw Error('日志监测已停止');
      const stat = statSync(file, { bigint: true, throwIfNoEntry: false });
      if (!stat) continue;
      const version = `${stat.size}:${stat.mtimeNs}`;
      if (this.failedReads.get(file)?.version === version) continue;
      const prior = cursors.get(file),
        state = prior ? parseExact(prior.state) : {};
      if (
        prior &&
        prior.offset === Number(stat.size) &&
        state.mtime === String(stat.mtimeNs) &&
        state.scannerVersion === 6
      )
        continue;
      if (changed.size >= (cursors.size?256:32)) {
        pending++;
        continue;
      }
      changed.set(file, version);
    }
    for(const result of await parseCodexBatch([...changed.keys()])){
      if(result.item){
        this.failedReads.delete(result.path);
        parsed.push(result.item);
      }
      else if(result.error){
        this.failedReads.set(result.path, {
          version: changed.get(result.path)!,
          retryAt: Date.now() + FAILED_READ_RETRY_MS,
        });
        errors.push(result.error);
        db.prepare("INSERT OR REPLACE INTO codex_reads VALUES(?,?,?)").run(
          owner,
          result.path,
          result.error.error,
        );
      }
    }
    if (owner !== profile.owner) throw new Error("Profile 已切换");
    if(!this.allowed())throw Error('日志监测已停止');
    const parsedAt=performance.now();
    // Nothing changed: previously reconciled evidence cannot acquire a new
    // ancestor or conflict. Avoid decoding the entire retained history again.
    if (!parsed.length) return {imported:0,corrected:0,scanned:0,attempted:changed.size,files:files.length,errors,truncated:!!pending,pending,syncedAt:iso()};
    let imported = 0,
      corrected = 0;
    profile.transaction(() => {
      const writer=db.usageStorage?new CompactCodexWriter(db,owner):null;
      const retained: JsonObject[] = (
            db
              .prepare(
                "SELECT id,verified,session,at,cumulative,last_usage,lineage,usage,model,reason FROM codex_evidence WHERE owner=?",
              )
              .all(owner) as JsonObject[]
          ).map((r) => ({
            ...r,
            cumulative: parseExact(r.cumulative),
            last_usage: parseExact(r.last_usage),
            lineage: parseExact(r.lineage),
          })),
        pool = [...retained, ...parsed.flatMap((r) => r.observations)],
        existingById = new Map<string, JsonObject>(retained.map(e=>[e.id,e])),
        snapshots = new Map<string, Map<string, JsonObject>>(),
        inherited = new Map<string, string[]>(),
        ancestors = new Map<string, JsonObject>();
      const rememberSnapshot = (e:JsonObject) => {
        if(!e.id.startsWith('codex:v4:s:'))return;
        const key=canonical([e.session,e.at]);
        let bucket=snapshots.get(key);
        if(!bucket)snapshots.set(key,bucket=new Map());
        bucket.set(e.id,e);
      };
      retained.forEach(rememberSnapshot);
      for (const e of pool) {
        const key = canonical([e.session, e.cumulative, e.last_usage]);
        (inherited.get(key) || inherited.set(key, []).get(key)!).push(e.at);
        if (e.lineage?.parent) ancestors.set(e.session, e.lineage);
      }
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
      for (const e of pool) {
        if (!e.verified || !e.id || !e.lineage?.parent) continue;
        let relation = e.lineage,
          seen = new Set([e.session]);
        while (relation?.parent && !seen.has(relation.parent)) {
          seen.add(relation.parent);
          if (
            (
              inherited.get(
                canonical([relation.parent, e.cumulative, e.last_usage]),
              ) || []
            ).some((at) => at && at <= relation.before)
          ) {
            retire(e.id, "inherited_copy");
            db.prepare(
              "UPDATE codex_evidence SET verified=0,usage='null',reason='inherited_copy' WHERE owner=? AND id=?",
            ).run(owner, e.id);
            e.verified=0;e.reason='inherited_copy';e.usage='null';
            break;
          }
          relation = ancestors.get(relation.parent);
        }
      }
      for (const item of parsed) {
        for(const timing of item.timings||[])this.monitor.activity.put(timing);
        db.prepare("DELETE FROM codex_reads WHERE owner=? AND path=?").run(
          owner,
          item.path,
        );
        for (const e of item.observations as JsonObject[]) {
          let relation = e.lineage,
            seen = new Set([e.session]),
            shared = false;
          while (relation?.parent && !seen.has(relation.parent)) {
            seen.add(relation.parent);
            if (
              (
                inherited.get(
                  canonical([relation.parent, e.cumulative, e.last_usage]),
                ) || []
              ).some((at) => at && at <= relation.before)
            ) {
              shared = true;
              break;
            }
            relation = ancestors.get(relation.parent);
          }
          if (shared) {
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
            ...columns.map((k) =>
              [
                "cumulative",
                "last_usage",
                "usage",
                "baseline",
                "raw",
                "lineage",
              ].includes(k)
                ? canonical(e[k])
                : e[k],
            ),
          );
          const stored={...e,usage:canonical(e.usage)};
          existingById.set(e.id,stored);
          rememberSnapshot(stored);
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
          existingById.set(e.id,{...e,usage:canonical(e.usage)});
          rememberSnapshot(existingById.get(e.id)!);
        }
        db.prepare("INSERT OR REPLACE INTO cursors VALUES(?,?,?,?)").run(
          owner,
          item.path,
          item.offset,
          canonical(item.state),
        );
      }
      if(writer)imported+=writer.flush();
      db.prepare("INSERT OR REPLACE INTO codex_meta VALUES(?,?)").run(owner, 4);
    });
    return {
      imported,
      corrected,
      scanned: parsed.length,
      attempted: changed.size,
      files: files.length,
      errors,
      truncated: !!pending,
      pending,
      syncedAt: iso(),
      timings:{discoverMs:discovered-begun,parseMs:parsedAt-discovered,commitMs:performance.now()-parsedAt},
    };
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
