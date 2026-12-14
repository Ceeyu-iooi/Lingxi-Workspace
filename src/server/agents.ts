import {
  existsSync,
  statSync,
  realpathSync,
  mkdirSync,
  rmSync,
} from "node:fs";
import { join, basename, extname } from "node:path";
import Database from "./sqlite.ts";
import {
  Monitor,
  normalizeTokens,
  integer,
  addCount,
  canonical,
  iso,
} from "./monitor.ts";
import { hash, parseExact, uid, type JsonObject } from "./profile.ts";
import { records, listFiles } from "./log-readers.ts";
import { isExtraAgent, type ExtraAgentSource } from "../shared/local-agent-sources.ts";
import { initSkillCalls, saveSkillCalls, type observations } from "./skill-calls.ts";
import { readLocalAgent } from "./local-agent-readers.ts";

type ReadState = [string, JsonObject];
export class Agents {
  private tasks = new Map<string, Promise<JsonObject>>();
  constructor(readonly monitor: Monitor,private allowed=(source:string)=>true) {
    if(monitor){this.reconcileZcode();initSkillCalls(monitor.profile);}
  }
  private reconcileZcode() {
    const p=this.monitor.profile;
    if(p.read<JsonObject>('zcode-accounting-policy',{}).version===19)return;
    const evidence=p.db.prepare("SELECT id,raw,verified FROM agent_evidence WHERE owner=? AND source='zcode'").iterate(p.owner);
    const logs:string[]=[];let database=false;
    for(const row of evidence){const raw=parseExact(row.raw);if(raw.origin==='database')database=true;else if(raw.origin==='model_io'&&row.verified)logs.push(row.id);}
    if(!database)return;
    p.transaction(()=>{
      const prior=p.db.prepare('SELECT * FROM events WHERE owner=? AND id=?'),retire=p.db.prepare('INSERT OR REPLACE INTO agent_retired VALUES(?,?,?,?)'),remove=p.db.prepare('DELETE FROM events WHERE owner=? AND id=?'),mark=p.db.prepare("UPDATE agent_evidence SET verified=0,reason='unverified_source_overlap',version='usage-v20' WHERE owner=? AND id=?");
      for(const id of logs){const old=prior.get(p.owner,id);if(old){retire.run(p.owner,id,canonical(old),'unverified_source_overlap');remove.run(p.owner,id);}mark.run(p.owner,id);}
      p.write('zcode-accounting-policy',{version:19,excludedLogs:logs.length});
    });
  }
  private store(source: string, items: JsonObject[], reads: ReadState[], calls: ReturnType<typeof observations>[] = []) {
    if(!this.allowed(source))throw Error('日志监测已停止');
    const p = this.monitor.profile,
      db = p.db,
      owner = p.owner;
    let imported = 0,
      updated = 0;
    p.transaction(() => {
      for (const record of items) {
        if(source==='claude' && record.evidence.requestId)for(const legacy of record.evidence.supersedes||[]) {
          const old=db.prepare('SELECT * FROM events WHERE owner=? AND id=?').get(owner,legacy);
          const prior=db.prepare('SELECT raw FROM agent_evidence WHERE owner=? AND id=?').get(owner,legacy);
          if(!prior)continue;
          const e=parseExact(prior.raw);
          if(e.identity!==record.evidence.messageId || e.model!==record.evidence.model || !["input","output","cached","reasoning","total"].every(key=>e.usage?.[key]==null||record.usage?.[key]!=null&&BigInt(e.usage[key])<=BigInt(record.usage[key])) || old && old.at!==record.at)continue;
          if(old){db.prepare('INSERT OR REPLACE INTO agent_retired VALUES(?,?,?,?)').run(owner,legacy,canonical(old),'stable_request_identity');db.prepare('DELETE FROM events WHERE owner=? AND id=?').run(owner,legacy);updated++;}
          db.prepare("UPDATE agent_evidence SET verified=0,reason='stable_request_identity' WHERE owner=? AND id=?").run(owner,legacy);
        }

        for(const id of record.evidence.supersedes||[]){
          const prior=db.prepare('SELECT raw FROM agent_evidence WHERE owner=? AND id=?').get(owner,id);
          if(!prior)continue;
          const evidence=parseExact(prior.raw);
          if(source!=='dsh'||evidence.session!==record.evidence.session||!evidence.identity||canonical(evidence.identity)!==canonical(record.evidence.identity)||evidence.time!==record.evidence.time||canonical(evidence.usage)!==canonical(record.evidence.usage))continue;
          const old=db.prepare('SELECT * FROM events WHERE owner=? AND id=?').get(owner,id);
          if(old){db.prepare('INSERT OR REPLACE INTO agent_retired VALUES(?,?,?,?)').run(owner,id,canonical(old),'duplicate_retry_signal');db.prepare('DELETE FROM events WHERE owner=? AND id=?').run(owner,id);updated++;}
          db.prepare("UPDATE agent_evidence SET verified=0,reason='duplicate_retry_signal' WHERE owner=? AND id=?").run(owner,id);
        }
        let reason = record.reason || "verified";
        const id = record.id,
          prior = db
            .prepare("SELECT * FROM agent_evidence WHERE owner=? AND id=?")
            .get(owner, id) as JsonObject | undefined;
        if (
          prior &&
          source === "zcode" &&
          parseExact(prior.raw).origin === "database" &&
          record.evidence.origin !== "database"
        )
          continue;
        if(prior && ["claude","opencode"].includes(source)) {
          const previous=parseExact(prior.raw);
          const oldTotal=BigInt(previous.usage?.total??0),newTotal=BigInt(record.usage?.total??0);
          if(oldTotal>newTotal || oldTotal===newTotal && (prior.reason === "conflicting_evidence" || canonical(previous.usage)===canonical(record.usage) && prior.reason===reason && previous.cacheWriteTokens===record.evidence.cacheWriteTokens && previous.cacheWrite1hTokens===record.evidence.cacheWrite1hTokens && previous.durationMs===record.evidence.durationMs))continue;
          if(oldTotal===newTotal && canonical(previous.usage)!==canonical(record.usage)){
            reason="conflicting_evidence";
            record.evidence={...record.evidence,conflictingUsage:[previous.usage,record.usage]};
          }
        }
        const raw=canonical(record.evidence),verified=reason==="verified";
        if (prior && prior.raw === raw && prior.reason === reason) continue;
        const old = db
          .prepare("SELECT * FROM events WHERE owner=? AND id=?")
          .get(owner, id) as JsonObject | undefined;
        if (old) {
          db.prepare(
            "INSERT OR REPLACE INTO agent_retired VALUES(?,?,?,?)",
          ).run(owner, id, canonical(old), "corrected_evidence");
          db.prepare("DELETE FROM events WHERE owner=? AND id=?").run(
            owner,
            id,
          );
          updated++;
        }
        db.prepare(
          "INSERT OR REPLACE INTO agent_evidence VALUES(?,?,?,?,?,?,?,?)",
        ).run(
          owner,
          id,
          source,
          raw,
          hash(raw),
          isExtraAgent(source)?"local-v5":source==="dsh"?"harness-v22":"usage-v20",
          Number(verified),
          reason,
        );
        db.prepare("DELETE FROM usage_activity WHERE owner=? AND id=?").run(owner,"request:"+id);
        if (verified) {
          const meta = Object.fromEntries(
            Object.entries(record).filter(
              ([k]) => !["evidence", "reason", "usage"].includes(k),
            ),
          );
          const added = this.monitor.record(null, meta, record.usage);
          if (!old) imported += added;
        }
      }
      saveSkillCalls(p, calls);
      for (const [path, state] of reads)
        db.prepare("INSERT OR REPLACE INTO agent_reads VALUES(?,?,?,?)").run(
          owner,
          source,
          path,
          canonical(state),
        );
    });
    return { imported, updated };
  }
  coverage(source: string) {
    const p = this.monitor.profile,
      rows = p.db
        .prepare(
          "SELECT reason,count(*) count FROM agent_evidence WHERE owner=? AND source=? GROUP BY reason",
        )
        .all(p.owner, source) as JsonObject[],
      reasons = Object.fromEntries(rows.map((r) => [r.reason, r.count])),
      reads = p.db
        .prepare("SELECT state FROM agent_reads WHERE owner=? AND source=?")
        .all(p.owner, source) as JsonObject[],
      readErrors = reads.filter((r) => parseExact(r.state).error).length;
    return {
      incomplete:
        !!readErrors ||
        rows.some((r) => r.reason !== "verified" && r.count > 0),
      reasons,
      readErrors,
      unverifiedLegacy: 0,
      message: "仅统计已核验的本机消费证据；缺失与冲突记录未补数",
      source,
      parserVersion: isExtraAgent(source)?"local-v5":source==="dsh"?"harness-v22":"usage-v20",
    };
  }
  get running() {
    return !!this.tasks.size;
  }
  async idle() {
    await Promise.allSettled(this.tasks.values());
  }
  sync(source: string, root: string) {
    const old=this.tasks.get(source);if(old)return old;
    const task=Promise.resolve().then<JsonObject>(()=>source==='dsh'?this.scanDSH(root):source==='zcode'?this.scanZcode(root):isExtraAgent(source)?this.scanExtra(source, root):Promise.reject(Error('来源不正确')));
    this.tasks.set(source, task);
    task
      .finally(() => {
        if (this.tasks.get(source) === task) this.tasks.delete(source);
      })
      .catch(() => {});
    return task;
  }
  private async scanExtra(source: ExtraAgentSource, root: string) {
    if (!root) throw Error("请先配置本机用量文件或导出目录");
    const { profile } = this.monitor;
    const owner = profile.owner;
    const canonicalRoot = realpathSync(root);
    const valid = (p: string) => source === "opencode" ? /\.(json|db|sqlite)$/i.test(p)
      : source === "copilot" ? /\.(json|jsonl|ndjson|db|sqlite)$/i.test(p) : /\.(jsonl|ndjson)$/i.test(p);
    const files = statSync(canonicalRoot).isDirectory()
      ? await listFiles(canonicalRoot, valid, 50000)
      : valid(canonicalRoot) ? [canonicalRoot] : [];
    if (files.length > 1 && files.some(file => /\.(db|sqlite)$/i.test(file)))
      throw Error("请单独选择用量数据库，避免与导出文件重复采集");
    const known = new Map<string, JsonObject>(profile.db.prepare("SELECT path,state FROM agent_reads WHERE owner=? AND source=?")
      .all(owner, source).map(row => [String(row.path), parseExact(String(row.state))]));
    const origin = files.some(file => /\.(db|sqlite)$/i.test(file)) ? "database" : "export";
    if (source === "copilot" && [...known.values()].some(state => state.origin && state.origin !== origin))
      throw Error("此资料已采集另一种 Copilot 来源，无法证明两种来源的记录互不重叠");
    const signature = (file: string) => [file, file + "-wal"].map(name => {
      const stats = statSync(name, { bigint: true, throwIfNoEntry: false });
      return stats ? String(stats.size) + ":" + String(stats.mtimeNs) : "";
    }).join("/");
    const reads: ReadState[] = [];
    const items: JsonObject[] = [];
    const errors: JsonObject[] = [];
    const calls: ReturnType<typeof observations>[] = [];
    const readerVersion = source === "claude" ? "local-v5-skills-1" : "local-v5";
    let pending = 0, scanned = 0;
    for (const file of files) {
      if (!this.allowed(source)) throw Error("日志监测已停止");
      const version = signature(file), prior = known.get(file);
      if (prior?.readerVersion === readerVersion && prior?.signature === version && (!prior.error || Date.now() - Number(prior.checkedAt) < 300000)) continue;
      if (reads.length >= 32) { pending++; continue; }
      const state: JsonObject = { signature: version, checkedAt: Date.now(), readerVersion };
      try {
        const result = await readLocalAgent(source, file);
        if (signature(file) !== version) throw Error("文件仍在写入，下次重试");
        if (result.skillCalls) calls.push(result.skillCalls);
        items.push(...result.records);
        state.origin = result.records.length ? origin : prior?.origin;
        scanned++;
        if (result.gaps) state.error = "部分记录缺少稳定的时间、用量或有证据冲突";
      } catch (error) {
        state.error = error instanceof Error ? error.message.slice(0, 160) : "读取失败";
      }
      if (state.error) errors.push({file:basename(file),error:state.error});
      reads.push([file, state]);
    }
    if (!files.length) throw Error("目录中未发现支持的用量文件");
    if (profile.owner !== owner) throw Error("Profile 已切换");
    return { files:files.length, scanned, attempted:reads.length, ...this.store(source, items, reads, calls),
      errors, pending, truncated:pending > 0, syncedAt:iso() };
  }
  async parseDSH(file: string, metadata?: JsonObject) {
    const rows: JsonObject[] = [];
    for await (const row of records(file, {
      compressed: true,
      maxBytes: 256 * 1024 * 1024,
    }))
      if (row && typeof row === "object" && !Array.isArray(row)) {
        // Keep only accounting context while folding the transcript. Large
        // user/tool/assistant bodies are never retained in the scan array.
        if(row.type==='session')rows.push({type:row.type,id:row.id,version:row.version,isSeeded:row.isSeeded,seedLength:row.seedLength,cwd:row.cwd});
        else if (row.type === "session/title" && metadata && typeof row.data?.title === "string") {
          metadata.title = row.data.title.trim().slice(0, 300);
        }
        else if(row.type==='session/end-seed')rows.push({type:row.type,seq:row.seq,data:{inherited:row.data?.inherited}});
        else if(['request/header','llm/retry-started','assistant/message','assistant/attempt','compaction/summary'].includes(row.type)) {
          const d=row.data||{},source=d.message?.source||d.source||{},lastUsage=(d.stream||[]).findLast((item:JsonObject)=>item.type==='chunk'&&item.chunk?.type==='usage'&&item.chunk.usage&&typeof item.chunk.usage==='object'&&!Array.isArray(item.chunk.usage));
          rows.push({type:row.type,time:row.time,seq:row.seq,data:{
            turn:d.turn,step:d.step,attemptId:d.attemptId,retryId:d.retryId,compactionId:d.compactionId,
            usage:d.usage,header:d.header?{config:d.header.config}:undefined,inherited:d.inherited,
            message:{id:d.message?.id,source:{model:source.model,provider:source.provider,replayState:{response:{responseModel:source.replayState?.response?.responseModel}}}},
            stream:lastUsage?[lastUsage]:[],timing:(d.stream||[]).flatMap((entry:JsonObject)=>[entry.time,entry.time0]).filter((time:unknown)=>typeof time==='number'&&Number.isFinite(time)&&Number(time)>0),
          }});
        }
      }
    const header = rows.find((r) => r.type === "session") || {},
      sid = header.id,
      version = header.version ?? null;
    if (typeof sid !== "string" || !sid || ![null, 2, 3, 4].includes(version))
      throw new Error("Harness 会话头或版本不受支持");
    if (metadata) metadata.session = sid;
    const seeded = header.isSeeded === true || header.seedLength != null,
      cuts = rows
        .filter(
          (r) =>
            r.type === "session/end-seed" &&
            r.data?.inherited === true &&
            Number.isInteger(r.seq),
        )
        .map((r) => r.seq),
      cut = Number.isInteger(header.seedLength)
        ? header.seedLength
        : (cuts.at(-1) ?? null);
    if (seeded && cut === null)
      throw new Error("Harness 继承会话缺少可核验的边界");
    let model: any = null,
      provider: any = null;
    const settlements = new Map<string, JsonObject>(),
      retrySignals = new Set<string>(),
      legacyRetry = new Map<string,number>(),
      retry = new Map<string, number>();
    for (const r of rows) {
      const kind = r.type,
        d = r.data || {};
      if (kind === "request/header") {
        model = d.header?.config?.model ?? null;
        provider = d.header?.config?.provider ?? null;
        continue;
      }
      const slot = [d.turn ?? null, d.step ?? null],
        slotKey = canonical(slot);
      if (kind === "llm/retry-started") {
        legacyRetry.set(slotKey,(legacyRetry.get(slotKey)||0)+1);
        if(Number.isInteger(r.seq)||d.retryId||d.attemptId){
          const notice=canonical([slot,r.seq??null,d.retryId??null,d.attemptId??null]);
          if(retrySignals.has(notice))continue;
          retrySignals.add(notice);
        }
        retry.set(slotKey, (retry.get(slotKey) || 0) + 1);
        continue;
      }
      if (
        ![
          "assistant/message",
          "assistant/attempt",
          "compaction/summary",
        ].includes(kind)
      )
        continue;
      if (seeded && (!Number.isInteger(r.seq) || r.seq < cut)) continue;
      const message = d.message || {},
        source = message.source || d.source || {},
        served =
          source.replayState?.response?.responseModel || source.model || model,
        routed = source.provider || provider;
      let usage = kind !== "assistant/attempt" ? d.usage : null;
      if (!usage || typeof usage !== "object" || Array.isArray(usage)) {
        const chunks = (d.stream || [])
          .filter(
            (x: JsonObject) => x.type === "chunk" && x.chunk?.type === "usage",
          )
          .map((x: JsonObject) => x.chunk.usage);
        usage = chunks
          .reverse()
          .find((x: any) => x && typeof x === "object" && !Array.isArray(x));
      }
      if (!usage) continue;
      const attempt = retry.get(slotKey) || 0;
      let identity =
        kind === "assistant/attempt"
          ? d.attemptId || d.retryId || null
          : message.id || d.compactionId || null;
      if (kind === "compaction/summary" && !identity)
        identity = ["summary", r.seq ?? null, r.time ?? null];
      const stable = [
          sid,
          kind === "compaction/summary" ? kind : "settlement",
          slot,
          attempt,
          slot.every((x) => x === null) || kind === "compaction/summary"
            ? identity
            : null,
        ],
        id = "dsh:" + hash(canonical(stable));
      usage = Object.fromEntries(
        Object.entries(usage).filter(([k]) =>
          [
            "inputTokens",
            "outputTokens",
            "cacheReadTokens",
            "cacheWriteTokens",
            "reasoningTokens",
            "totalTokens",
          ].includes(k),
        ),
      );
      let reason = "verified",
        normalized: JsonObject | null = null,
        at = "";
      const evidence: Record<string, any> = {
        kind,
        session: sid,
        version,
        time: r.time ?? null,
        seq: r.seq ?? null,
        turn: slot[0],
        step: slot[1],
        attempt,
        identity,
        model: served,
        provider: routed,
        usage,
        seedCut: cut,
        streamStart: d.timing?.length?d.timing.reduce((n:number,t:number)=>Math.min(n,t),Infinity):null,streamEnd:d.timing?.length?d.timing.reduce((n:number,t:number)=>Math.max(n,t),0):null,
        ...((legacyRetry.get(slotKey)||0)!==attempt&&identity?{supersedes:[...new Set([...(settlements.get(id)?.evidence.supersedes||[]),'dsh:'+hash(canonical(stable.map((v,i)=>i===3?(legacyRetry.get(slotKey)||0):v)))])]}:{}),
      };
      try {
        if (typeof r.time !== "number" || r.time <= 0)
          throw new Error("missing_timestamp");
        at = iso(r.time / 1000);
        if (typeof served !== "string" || !served)
          throw new Error("missing_model");
        for (const value of Object.values(usage)) {
          try {
            if (value === null) throw new Error();
            integer(value);
          } catch {
            throw new Error("invalid_usage");
          }
        }
        const input = usage.inputTokens,
          cached = usage.cacheReadTokens,
          written = usage.cacheWriteTokens,
          total = usage.totalTokens,
          output = usage.outputTokens;
        // DSH reports prompt tokens as uncached input + cache reads + cache writes.
        // Newer logs omit inputTokens/cacheWriteTokens, but the provider total always
        // equals prompt + output (verified across every stored row), so the prompt
        // total is recoverable exactly instead of being stored as unknown.
        let complete: number | bigint | null = null,
          derived: string | null = null;
        if (input != null && cached != null && written != null)
          complete = addCount(input, cached, written);
        else if (total != null && output != null) {
          const prompt = BigInt(total) - BigInt(output);
          if (
            prompt >= 0 &&
            (cached == null || cached <= prompt) &&
            (written == null || written <= prompt)
          ) {
            complete = integer(prompt);
            derived = "total_tokens - output_tokens";
          }
        }
        if (derived) evidence.derived = derived;
        normalized = normalizeTokens({
          input_tokens: complete,
          output_tokens: usage.outputTokens,
          total_tokens: usage.totalTokens,
          cached_input_tokens: cached,
          cache_write_input_tokens: written,
          reasoning_output_tokens: usage.reasoningTokens,
        });
        if (!normalized || normalized.total == null)
          throw new Error("missing_usage");
      } catch (error: any) {
        reason = [
          "missing_timestamp",
          "missing_model",
          "invalid_usage",
          "missing_usage",
        ].includes(error.message)
          ? error.message
          : "conflicting_usage";
        at = iso(0);
      }
      settlements.set(id, {
        id,
        at,
        source: "dsh",
        agent: "DeepSeek Harness",
        provider: routed || "未标注",
        model: served || "未识别模型",
        session: sid,
        project: String(header.cwd || ""),
        status: "success",
        auth_mode: "unconfirmed",
        duration_ms:evidence.streamEnd>evidence.streamStart?evidence.streamEnd-evidence.streamStart:null,
        started_at:evidence.streamEnd>evidence.streamStart?new Date(evidence.streamStart).toISOString():null,
        ended_at:evidence.streamEnd>evidence.streamStart?new Date(evidence.streamEnd).toISOString():null,
        usage: normalized,
        evidence,
        reason,
      });
    }
    return [...settlements.values()];
  }
  private async scanDSH(root: string) {
    if (!existsSync(root) || !statSync(root).isDirectory())
      throw new Error("Harness sessions 目录不存在");
    root = realpathSync(root);
    const p = this.monitor.profile,
      owner = p.owner,
      known = new Map(
        (
          p.db
            .prepare(
              "SELECT path,state FROM agent_reads WHERE owner=? AND source='dsh'",
            )
            .all(owner) as JsonObject[]
        ).map((r) => [r.path, parseExact(r.state)]),
      ),
      files = (await listFiles(root, (n) => /^session.*\.jsonl/.test(n))).sort().reverse(),
      items: JsonObject[] = [],
      reads: ReadState[] = [],
      errors: JsonObject[] = [];
    let scanned = 0,
      pending = 0;
    for (const file of files) {
      if(!this.allowed("dsh"))throw Error("日志监测已停止");
      const stat = statSync(file, { bigint: true }),
        fingerprint: JsonObject = {
          size: Number(stat.size),
          mtime: String(stat.mtimeNs),
        },
        prior = known.get(file) || {};
      if (
        prior.size === fingerprint.size &&
        prior.mtime === fingerprint.mtime &&
        prior.readerVersion === "harness-v22" &&
        !prior.error
      )
        continue;
      if (reads.length >= (known.size?128:32)) {
        pending++;
        continue;
      }
      try {
        fingerprint.readerVersion = "harness-v22";
        if (fingerprint.size > 128 * 1024 * 1024)
          throw new Error("Harness 文件超过单次读取限制");
        items.push(...(await this.parseDSH(file, fingerprint)));
        scanned++;
        const after = statSync(file, { bigint: true });
        if (after.size !== stat.size || after.mtimeNs !== stat.mtimeNs)
          fingerprint.error = "文件正在写入，将继续采集";
      } catch (error: any) {
        fingerprint.error =
          "Harness 证据读取失败：" + error.message.slice(0, 100);
        errors.push({ file: basename(file), error: fingerprint.error });
      }
      reads.push([file, fingerprint]);
    }
    if (owner !== p.owner) throw new Error("Profile 已切换");
    return {
      files: files.length,
      scanned,
      ...this.store("dsh", items, reads),
      errors: errors.slice(0, 100),
      truncated: !!pending,
      pending,
      syncedAt: iso(),
      coverage:
        "Harness 本机真实用量；未含无 usage 的标题、搜索等调用，不自动归属 API Key",
    };
  }
  private async scanZcode(root: string) {
    if (!existsSync(root)) throw new Error("ZCode 用量目录不存在");
    root = realpathSync(root);
    const p = this.monitor.profile,
      owner = p.owner,
      known = new Map(
        (
          p.db
            .prepare(
              "SELECT path,state FROM agent_reads WHERE owner=? AND source='zcode'",
            )
            .all(owner) as JsonObject[]
        ).map((r) => [r.path, parseExact(r.state)]),
      ),
      database =
        statSync(root).isFile() && [".sqlite", ".db"].includes(extname(root))
          ? root
          : existsSync(join(root, "db", "db.sqlite"))
            ? join(root, "db", "db.sqlite")
            : join(root, "db.sqlite"),
      items = new Map<string, JsonObject>(),
      reads: ReadState[] = [],
      errors: JsonObject[] = [];
    let files = 0,
      scanned = 0,
      pending = 0,
      databaseIdentity = known.get(database)?.identity || false;
    const normalize = (u: JsonObject) => {
      const input = u.input_tokens,
        out = u.output_tokens,
        cached = u.cached_input_tokens,
        written = u.cache_write_input_tokens,
        total = u.total_tokens;
      if (
        [input, out, cached, written, total].every((v) => v != null) &&
        BigInt(total) !== BigInt(input) + BigInt(out)
      ) {
        if (
          BigInt(total) ===
          BigInt(input) + BigInt(cached) + BigInt(written) + BigInt(out)
        )
          u = { ...u, input_tokens: addCount(input, cached, written) };
        else throw new Error("ZCode 完整输入、缓存与总 Token 冲突");
      }
      return normalizeTokens(u);
    };
    const accept = (r: JsonObject, origin: string) => {
      scanned++;
      const id =
          "zcode:" +
          hash(String(r.session_id || "") + ":" + String(r.request_id)),
        u = r.usage;
      let reason = "verified",
        counts: JsonObject | null = null,
        at = "";
      try {
        if (r.stamp == null) throw new Error();
        at = iso(r.stamp);
        counts = normalize(u);
        if (!counts || counts.total == null || !r.model_id) throw new Error();
      } catch {
        reason = "conflicting_or_missing_usage";
        at = iso(0);
        counts = null;
      }
      if (origin === "model_io" && (existsSync(database) || this.monitor.profile.read<JsonObject>('zcode-accounting-policy',{}).version===19))
        reason = "unverified_source_overlap";
      const evidence = {
          usage: Object.fromEntries(
            [
              "input_tokens",
              "output_tokens",
              "total_tokens",
              "cached_input_tokens",
              "cache_write_input_tokens",
              "reasoning_output_tokens",
            ].map((k) => [k, u[k] ?? null]),
          ),
          request: r.request_id,
          model: r.model_id ?? null,
          provider: r.provider_id ?? null,
          timestamp: r.stamp ?? null,
          durationMs:r.duration_ms??null,startedAt:at,endedAt:r.completed_at??null,
          origin,
        },
        record = {
          id,
          at,
          source: "zcode",
          agent: r.agent || "ZCode",
          provider: r.provider_id || "未标注",
          model: r.model_id || "未识别模型",
          session: r.session_id || "",
          project: r.project || "",
          status: r.status || "success",
          duration_ms: r.duration_ms || null,
          started_at:r.duration_ms>0?at:null,ended_at:r.duration_ms>0?new Date(Date.parse(at)+Number(r.duration_ms)).toISOString():null,
          auth_mode: "unconfirmed",
          usage: counts,
          evidence,
          reason,
        };
      if (!items.has(id) || origin === "database") items.set(id, record);
    };
    if (existsSync(database)) {
      files++;
      const paths = [database, database + "-wal"],
        stats = () =>
          paths.map((file) =>
            existsSync(file)
              ? [
                  String(statSync(file, { bigint: true }).size),
                  String(statSync(file, { bigint: true }).mtimeNs),
                ]
              : null,
          ),
        state: JsonObject = { files: stats(),readerVersion:"zcode-timing-v2" },
        prior = known.get(database) || {};
      if (prior.readerVersion!=="zcode-timing-v2" || canonical(prior.files) !== canonical(state.files) || prior.error) {
        const temp = join(p.root, "runtime", "zcode-read-" + uid());
        mkdirSync(temp, { recursive: true });
        try {
          const target = join(temp, "db.sqlite");
          let stable = false;
          for (let i = 0; i < 3; i++) {
            const before = stats();
            const sourceDB=new Database(database,{readonly:true,fileMustExist:true});
            try{await sourceDB.backup(target);}finally{sourceDB.close();}
            const after = stats();
            if (canonical(before) === canonical(after)) {
              stable = true;
              state.files = after;
              break;
            }
          }
          if (!stable) throw new Error("ZCode 正在写入，请稍后同步");
          const db = new Database(target);
          try {
            const columns = new Set(
              (
                db
                  .prepare("PRAGMA table_info(model_usage)")
                  .all() as JsonObject[]
              ).map((r) => r.name),
            );
            databaseIdentity = columns.has("logical_request_id");
            state.identity = databaseIdentity;
            if (
              [
                "id",
                "model_id",
                "started_at",
                "input_tokens",
                "output_tokens",
                "computed_total_tokens",
              ].some((k) => !columns.has(k))
            )
              throw new Error("数据库缺少受支持的 model_usage 表");
            const names = [
              "id",
              "logical_request_id",
              "attempt_index",
              "session_id",
              "model_id",
              "provider_id",
              "agent",
              "status",
              "started_at",
              "duration_ms",
              "completed_at",
              "input_tokens",
              "output_tokens",
              "reasoning_tokens",
              "cache_read_input_tokens",
              "cache_creation_input_tokens",
              "provider_total_tokens",
              "computed_total_tokens",
            ].filter((k) => columns.has(k));
            for (const raw of db
              .prepare(
                "SELECT " +
                  names.join(",") +
                  " FROM model_usage ORDER BY started_at,id",
              )
              .safeIntegers()
              .iterate() as Iterable<JsonObject>) {
              const r = Object.fromEntries(
                Object.entries(raw).map(([k, v]) => [
                  k,
                  typeof v === "bigint" && v <= BigInt(Number.MAX_SAFE_INTEGER)
                    ? Number(v)
                    : v,
                ]),
              );
              accept(
                {
                  ...r,
                  usage: {
                    input_tokens: r.input_tokens,
                    output_tokens: r.output_tokens,
                    total_tokens:
                      r.provider_total_tokens ?? r.computed_total_tokens,
                    cached_input_tokens: r.cache_read_input_tokens ?? null,
                    cache_write_input_tokens:
                      r.cache_creation_input_tokens ?? null,
                    reasoning_output_tokens: r.reasoning_tokens ?? null,
                  },
                  request_id:
                    String(r.logical_request_id || r.id) +
                    ":" +
                    String(r.attempt_index || 0),
                  stamp:
                    typeof r.started_at === "number"
                      ? r.started_at / 1000
                      : null,
                },
                "database",
              );
            }
          } finally {
            db.close();
          }
        } catch (error: any) {
          state.error = "ZCode 证据读取失败：" + error.message.slice(0, 100);
          errors.push({ file: basename(database), error: state.error });
        } finally {
          rmSync(temp, { recursive: true, force: true });
        }
        reads.push([database, state]);
      }
    }
    for (const file of statSync(root).isDirectory()
      ? await listFiles(root, (n) => /^model-io-.*\.jsonl$/.test(n))
      : []) {
      files++;
      const stat = statSync(file, { bigint: true }),
        state: JsonObject = {
          size: Number(stat.size),
          mtime: String(stat.mtimeNs),
          databaseMode: existsSync(database) ? databaseIdentity : null,
        };
      if (canonical(known.get(file)) === canonical(state)) continue;
      if (reads.length >= (known.size?128:32)) {
        pending++;
        continue;
      }
      const readState = { offset: 0 };
      try {
        for await (const x of records(file, { state: readState })) {
          if (x.type !== "model_io") continue;
          if (!("requestId" in x)) throw new Error();
          const response = x.response || {},
            u = response.usage || {},
            model = x.model || {};
          accept(
            {
              request_id: String(x.requestId) + ":" + String(x.attempt || 0),
              stamp:
                typeof x.startedAt === "number"
                  ? x.startedAt / 1000
                  : x.startedAt,
              session_id: x.sessionId || "",
              model_id: response.modelId || model.modelId,
              provider_id: model.providerId,
              status: x.error ? "error" : "success",
              duration_ms: x.durationMs,
              usage: {
                input_tokens: u.inputTokens,
                output_tokens: u.outputTokens,
                total_tokens: u.totalTokens,
                cached_input_tokens: u.cacheReadTokens,
                cache_write_input_tokens:
                  u.cacheWriteTokens ?? u.cacheCreationTokens,
                reasoning_output_tokens: u.reasoningTokens,
              },
            },
            "model_io",
          );
        }
        if (readState.offset < Number(stat.size)) state.error = "尾行尚未完成";
      } catch {
        state.error = "ZCode JSONL 证据读取失败";
        errors.push({ file: basename(file), error: state.error });
      }
      reads.push([file, state]);
    }
    if (owner !== p.owner) throw new Error("Profile 已切换");
    const stored=this.store("zcode", [...items.values()], reads);
    this.reconcileZcode();
    return {
      files,
      scanned,
      ...stored,
      errors: errors.slice(0, 100),
      truncated: !!pending,
      pending,
      syncedAt: iso(),
      coverage: "ZCode 数据库优先；无法证明独立消费的响应日志保留证据、不叠加，缺失或冲突未补数",
    };
  }
}
