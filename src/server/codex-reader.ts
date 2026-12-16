import {createReadStream, statSync, type BigIntStats} from "node:fs";
import {createHash} from "node:crypto";
import {basename} from "node:path";
import {normalizeTokens,integer,addCount,subtractCount,canonical,iso} from "./monitor.ts";
import {hash,parseExact,type JsonObject} from "./profile.ts";
import {observeCodexSkillLoad} from "./codex-skill-observations.ts";
import {observations as skillObservations} from "./skill-calls.ts";
import {records} from "./log-readers.ts";
const FIELDS = ["input", "output", "cached", "reasoning", "total"];
const real = (c: JsonObject | null) =>
  !!(
    c &&
    ["input", "output", "total"].every((k) => c[k] != null) &&
    BigInt(c.input) + BigInt(c.output) === BigInt(c.total) &&
    c.total > 0 &&
    (c.cached == null || c.cached <= c.input) &&
    (c.reasoning == null || c.reasoning <= c.output)
  );
const identical = (a: any, b: any) => canonical(a) === canonical(b);
const identityCounts = (c: JsonObject | null) =>
  c
    ? Object.fromEntries(
        Object.entries(c).map(([k, v]) => [
          k,
          ["cached", "reasoning"].includes(k) && v == null ? 0 : v,
        ]),
      )
    : null;
function decode(raw: any): JsonObject | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const cached = "cached_input_tokens" in raw ? raw.cached_input_tokens : 0,
    written =
      "cache_write_input_tokens" in raw ? raw.cache_write_input_tokens : 0,
    reasoning =
      "reasoning_output_tokens" in raw ? raw.reasoning_output_tokens : 0;
  if (cached == null || written == null || reasoning == null)
    throw new Error("日志 Token 明细不能是 null");
  for (const v of [
    raw.input_tokens,
    raw.output_tokens,
    raw.total_tokens,
    cached,
    written,
    reasoning,
  ])
    if (v != null) integer(v);
  const value = { ...raw },
    input = raw.input_tokens,
    output = raw.output_tokens,
    total = raw.total_tokens;
  if (
    input != null &&
    output != null &&
    total != null &&
    BigInt(total) !== BigInt(input) + BigInt(output) &&
    BigInt(total) ===
      BigInt(input) + BigInt(cached) + BigInt(written) + BigInt(output)
  )
    value.input_tokens = addCount(input, cached, written);
  if (input === 0 && output === 0 && total > 0)
    return {
      input: 0,
      output: 0,
      total,
      cached,
      reasoning: raw.reasoning_output_tokens ?? null,
    };
  return normalizeTokens(value);
}
function difference(current: JsonObject | null, previous: JsonObject | null) {
  if (
    !current ||
    !previous ||
    ["input", "output", "total"].some(
      (k) =>
        current[k] == null || previous[k] == null || current[k] < previous[k],
    )
  )
    return null;
  return Object.fromEntries(
    FIELDS.map((k) => [
      k,
      current[k] != null && previous[k] != null && current[k] >= previous[k]
        ? subtractCount(current[k], previous[k])
        : null,
    ]),
  );
}
export type CodexJob = { path: string; cursor?: { offset: number; state: string } };
// Some Windows/network filesystems report inode 0. Prefer birth time there;
// prefix verification, not the availability of an inode, authorizes resuming.
export const fileIdentity = (stat:BigIntStats) => stat.ino
  ? stat.dev + ":" + stat.ino
  : stat.dev + ":created:" + (stat.birthtimeNs ?? "unknown");
export const fileRevision = (stat:BigIntStats) =>
  `${fileIdentity(stat)}:${stat.size}:${stat.mtimeNs}:${stat.ctimeNs}`;

// A matching inode, header or tail alone cannot prove that an editor did not
// replace bytes in the middle. Stream old bytes through SHA-256, never through
// JSON.parse or SQLite. An unmatched prefix always goes back to the full reader.
async function prefix(file:string, end:number) {
  const digest = createHash("sha256");
  if (end) {
    const stream = createReadStream(file, {start:0, end:end-1, highWaterMark:1024*1024});
    for await (const bytes of stream) digest.update(bytes);
    if (stream.bytesRead !== end) throw Error("Codex 日志在读取时被截断");
  }
  return digest;
}

export async function parseCodexFile(file:string, cursor?:CodexJob["cursor"], limit=Infinity) {
    const stat = statSync(file, {bigint:true});
    const compressed = file.toLowerCase().endsWith('.zst');
    const size = Number(stat.size);
    let digest = createHash("sha256"), start = 0, replayUntil = 0;
    let state:JsonObject = {lineage:{}}, pendingMirror:JsonObject|null = null;
    const turns = new Map<string,JsonObject>();
    if (cursor) {
      const previous = parseExact(cursor.state), resume = previous.resume;
      if (previous.scannerVersion === 7 && previous.skillVersion === 1 && previous.fileId === fileIdentity(stat) && resume?.version === 1) {
        if (compressed && previous.more && previous.size===size &&
            previous.mtime===String(stat.mtimeNs) && previous.ctime===String(stat.ctimeNs)) {
          start = resume.decodedOffset;
        } else if (!compressed && cursor.offset>0 && cursor.offset<size &&
                   (previous.more || previous.size<size)) {
          const known = await prefix(file, cursor.offset);
          if (known.copy().digest("hex") === resume.sha256) {
            digest = known;
            start = cursor.offset;
          }
        }
        if (start && resume.replay) {
          replayUntil = start;
          start = 0;
          digest = createHash("sha256");
        } else if (start) {
          const {session, project, lineage, headerParent} = previous;
          const {provider, model, counts, durableCounts} = resume;
          state = {session, project, lineage, headerParent, provider, model, counts, durableCounts};
          pendingMirror = resume.mirror;
          for (const [key,startAt,models] of resume.turns) {
            turns.set(key,{startAt,models:new Set(models)});
          }
        }
      }
    }
    const observations:JsonObject[] = [], timings:JsonObject[] = [];
    const skillCalls = skillObservations();
    const readerState = {offset:start};
    let hashed = start, stopped = false;
    for await (let record of records(file, {
      allowLargeResponse: true,
      codexUsageOnly: true,
      onCodexSkillMessage: row => {
        if (readerState.offset >= replayUntil) observeCodexSkillLoad(row,state,turns,skillCalls);
      },
      compressed,
      start,
      end: compressed || !size ? undefined : size-1,
      state: readerState,
      onChunk: compressed ? undefined : chunk => {digest.update(chunk); hashed+=chunk.length;},
      stopAfterLine: () => {
        // An unusual number of concurrent open turns may exceed the cursor
        // budget. Rebuild context from the source without re-emitting history.
        if (readerState.offset <= replayUntil) {
          observations.length = timings.length = 0;
          return false;
        }
        stopped = observations.length+timings.length+skillCalls.calls.length >= limit && (compressed || readerState.offset < size);
        return stopped;
      },
    })) {
      if (!record || typeof record !== "object" || Array.isArray(record))
        continue;
      if(record.type==='session_meta'||record.type==='turn_context'||record.type==='event_msg'&&['task_started','turn_started','thread_settings_applied'].includes(record.payload?.type))pendingMirror=null;
      const durable = record.type === 'token_usage_record';
      if (durable) {
        const p=record.payload;
        if (!p?.usage || !p.thread_token_usage) throw Error('持久用量记录缺少单次或累计用量');
        record={...record,type:'event_msg',payload:{type:'token_count',response_id:p.response_id,model:p.model,info:{last_token_usage:p.usage,total_token_usage:p.thread_token_usage}}};
      }
      const payload = record.payload || {};
      if (typeof payload !== "object" || Array.isArray(payload)) continue;
      if(record.type==='event_msg' && ['task_started','turn_started'].includes(payload.type)){
        const at=Date.parse(record.timestamp);
        if(Number.isFinite(at)) turns.set(hash(String(payload.turn_id||'active')), {
          startAt:new Date(at).toISOString(), models:new Set<string>(),
        });
      } else if(record.type==='event_msg' && ['task_complete','task_completed','turn_completed','turn_aborted'].includes(payload.type)){
        const key=hash(String(payload.turn_id||'active')), turn=turns.get(key), end=Date.parse(record.timestamp);
        if(turn && Number.isFinite(end) && (!state.lineage.parent||end>Date.parse(state.lineage.before))){
          const models=[...turn.models];
          timings.push({
            id:'codex-turn:'+hash(canonical(payload.turn_id?[payload.turn_id]:[state.session,turn.startAt,record.timestamp])),
            source:'codex', session:state.session, project:state.project, provider:state.provider,
            model:models.length===1?models[0]:'', startAt:turn.startAt, endAt:new Date(end).toISOString(), kind:'turn',
          });
        }
        turns.delete(key);
      }
      if (record.type === "session_meta") {
        state.session = String(payload.id || payload.session_id || "");
        state.provider = String(payload.model_provider || "未标注");
        state.project = String(payload.cwd || "");
        const child = payload.source?.subagent;
        const parent = child?.thread_spawn?.parent_thread_id || (child ? payload.parent_thread_id : undefined);
        state.headerParent = typeof parent === 'string' && parent !== state.session ? parent : null;
        state.lineage = {};
        if (
          payload.forked_from_id &&
          payload.timestamp &&
          /([zZ]|[+-]\d{2}:?\d{2})$/.test(String(payload.timestamp))
        )
          try {
            state.lineage = {
              parent: String(payload.forked_from_id),
              before: iso(payload.timestamp),
            };
          } catch {}
      } else if (record.type === 'event_msg' && payload.type === 'thread_settings_applied') {
        if (typeof payload.thread_settings?.model === 'string') state.model=payload.thread_settings.model;
      } else if (record.type === "turn_context")
        state.model = String(payload.model || "未识别模型");
      else if (record.type === "event_msg" && payload.type === "token_count") {
        const info = payload.info || {};
        if (typeof info !== "object" || Array.isArray(info))
          throw new Error("用量信息结构不正确");
        const current = decode(info.total_token_usage);
        if (!current || current.total == null) continue;
        const previous = (durable ? state.durableCounts : state.counts) || null;
        if(durable)state.durableCounts=current;else state.counts=current;
        const response =
          payload.response_id || info.response_id || record.response_id;
        const responseId = response
          ? "codex:v4:r:" + hash(canonical([state.session, "response", String(response)]))
          : null;
        const lastRaw = info.last_token_usage,
          last = decode(lastRaw),
          hasLast = real(last),
          context = !!(
            last &&
            last.input === 0 &&
            last.output === 0 &&
            last.total > 0
          ),
          delta = difference(current, previous),
          baseline = hasLast ? difference(current, last) : null;
        const mirror = !durable && pendingMirror && identical(identityCounts(last),identityCounts(pendingMirror.last_usage)) &&
          (!responseId || !pendingMirror.id.startsWith("codex:v4:r:") || responseId===pendingMirror.id);
        const paired: JsonObject | null = pendingMirror;
        if(!durable)pendingMirror=null;
        if (!response && !mirror && identical(previous, current)) continue;
        let usage = hasLast
            ? last
            : lastRaw == null && real(delta)
              ? delta
              : null,
          reason = usage
            ? "verified"
            : current.total === 0
              ? "empty_snapshot"
              : context
                ? "context_estimate"
                : "unverifiable_usage";
        if (context) usage = null;
        else if (hasLast && !identical(delta,last)) {
          if (!baseline) reason = "counter_mismatch";
          else if (Object.values(baseline).some(Boolean)) reason = "history_gap";
        }
        let at = "";
        try {
          if (
            !record.timestamp ||
            !/([zZ]|[+-]\d{2}:?\d{2})$/.test(String(record.timestamp))
          )
            throw new Error();
          at = iso(record.timestamp);
        } catch {
          reason = "missing_timestamp";
          usage = null;
        }
        const model=String(info.model || payload.model || state.model || '未识别模型');
        // Duration has a model only when exactly one distinct model occurred.
        for(const turn of turns.values())if(turn.models.size<2)turn.models.add(model);
        if (!state.session) {
          reason = "missing_session";
          usage = null;
        } else if (
          ["未识别模型", "未标注"].includes(model)
        ) {
          reason = "missing_model";
          usage = null;
        }
        const id = responseId ?? "codex:v4:s:" + hash(canonical([
          state.session, at || record.timestamp, identityCounts(current), identityCounts(last),
        ]));
        const raw = Object.fromEntries(
          ["total_token_usage", "last_token_usage"].map((kind) => [
            kind,
            Object.fromEntries(
              Object.entries(info[kind] || {}).filter(([k]) =>
                [
                  "input_tokens",
                  "output_tokens",
                  "total_tokens",
                  "cached_input_tokens",
                  "cache_write_input_tokens",
                  "reasoning_output_tokens",
                ].includes(k),
              ),
            ),
          ]),
        );
        if(mirror && paired?.id===id)continue;
        if(mirror){usage=null;reason='duplicate_usage_mirror';}
        const observation: JsonObject={
          id,
          session: state.session || "",
          at,
          provider: state.provider || "未标注",
          model,
          cumulative: current,
          last_usage: last,
          usage,
          baseline,
          reason,
          verified: Number(usage !== null),
          project: state.project || "",
          lineage: { ...state.lineage, recordKind:durable?'durable':'ui', ...(mirror?{mirrorOf:paired?.id}:{}) },
          raw,
        };
        observations.push(observation);
        if(durable)pendingMirror=usage?{id,last_usage:last}:null;
      }
    }
    // The stream may have read ahead beyond the last complete newline.
    // Never hash or acknowledge a partial record as committed evidence.
    const offset = compressed ? (stopped ? 0 : size) : readerState.offset;
    if (!compressed && hashed!==offset) digest = await prefix(file, offset);
    const final = statSync(file,{bigint:true});
    if (fileRevision(final) !== fileRevision(stat)) {
      // A live file may grow while we parse the fixed-size snapshot. Only
      // commit if the entire consumed prefix remained unchanged.
      if (compressed || final.size <= stat.size || fileIdentity(final)!==fileIdentity(stat) ||
          (await prefix(file,offset)).digest("hex")!==digest.copy().digest("hex")) {
        throw Error("Codex 日志在读取时变化，将在下次采集重试");
      }
    }
    const boundary = {version:1, ...(compressed ? {decodedOffset:readerState.offset} : {sha256:digest.digest("hex")})};
    let resume:JsonObject|null = null;
    if(!compressed || stopped) {
      const context = turns.size<=128 ? {
        provider:state.provider, model:state.model,
        counts:state.counts, durableCounts:state.durableCounts,
        mirror:pendingMirror,
        turns:Array.from(turns, ([key,t])=>[key,t.startAt,[...t.models]]),
      } : null;
      resume = context && Buffer.byteLength(canonical(context))<=64*1024
        ? {...boundary,...context} : {...boundary,replay:true};
    }
    return {
      path: file, offset,
      state: {
        scannerVersion: 7, skillVersion: 1,
        mtime: String(stat.mtimeNs), ctime: String(stat.ctimeNs),
        fileId: fileIdentity(stat), size, more:stopped,
        session: state.session, project: state.project, lineage: state.lineage,
        headerParent: state.headerParent,
        // Only minimal usage and open-turn context. Never serialize the last
        // record, unconsumed tail, chat, tool arguments or response body.
        resume,
      },
      observations, timings, skillCalls,
    };
}

export async function readCodexJob(job:CodexJob) {
  try {
    return {path:job.path, item:await parseCodexFile(job.path, job.cursor, 4096)};
  } catch(error:any) {
    return {path:job.path, error:{file:basename(job.path),error:String(error.message).slice(0,160)}};
  }
}
