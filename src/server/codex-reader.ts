import {statSync} from "node:fs";
import {normalizeTokens,integer,addCount,subtractCount,canonical,iso} from "./monitor.ts";
import {hash,type JsonObject} from "./profile.ts";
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
export async function parseCodexFile(file: string) {
    const state: JsonObject = { lineage: {} },
      observations: JsonObject[] = [],
      readerState = { offset: 0 };
    let pendingMirror: JsonObject | null = null;
    const timings:JsonObject[]=[],turns=new Map<string,JsonObject>();
    for await (let record of records(file, {
      allowLargeResponse: true,
      codexUsageOnly: true,
      compressed: file.toLowerCase().endsWith('.zst'),
      state: readerState,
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
      if(record.type==='event_msg'&&['task_started','turn_started'].includes(payload.type)){
        const at=Date.parse(record.timestamp);if(Number.isFinite(at))turns.set(String(payload.turn_id||'active'),{startAt:new Date(at).toISOString(),models:new Set<string>()});
      }else if(record.type==='event_msg'&&['task_complete','task_completed','turn_completed','turn_aborted'].includes(payload.type)){
        const key=String(payload.turn_id||'active'),turn=turns.get(key),end=Date.parse(record.timestamp);if(turn&&Number.isFinite(end)&&(!state.lineage.parent||end>Date.parse(state.lineage.before))){const models=[...turn.models];timings.push({id:'codex-turn:'+hash(canonical(payload.turn_id?[payload.turn_id]:[state.session,turn.startAt,record.timestamp])),source:'codex',session:state.session,project:state.project,provider:state.provider,model:models.length===1?models[0]:'',startAt:turn.startAt,endAt:new Date(end).toISOString(),kind:'turn'});}turns.delete(key);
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
        const lastRaw = info.last_token_usage,
          last = decode(lastRaw),
          context = !!(
            last &&
            last.input === 0 &&
            last.output === 0 &&
            last.total > 0
          ),
          delta = difference(current, previous),
          baseline = real(last) ? difference(current, last) : null;
        const mirror = !durable && pendingMirror && identical(identityCounts(last),identityCounts(pendingMirror.last_usage)) &&
          (!response || !pendingMirror.response || String(response)===String(pendingMirror.response));
        const paired: JsonObject | null = pendingMirror;
        if(!durable)pendingMirror=null;
        if (identical(previous, current) && !response && !mirror) continue;
        let usage = real(last)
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
        else if (
          real(last) &&
          !identical(delta, last) &&
          baseline &&
          Object.values(baseline).some(Boolean)
        )
          reason = "history_gap";
        else if (real(last) && !identical(delta, last) && !baseline)
          reason = "counter_mismatch";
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
        for(const turn of turns.values())turn.models.add(model);
        if (!state.session) {
          reason = "missing_session";
          usage = null;
        } else if (
          ["未识别模型", "未标注"].includes(model)
        ) {
          reason = "missing_model";
          usage = null;
        }
        const identity = response
            ? [state.session, "response", String(response)]
            : [
                state.session,
                at || record.timestamp,
                identityCounts(current),
                identityCounts(last),
              ],
          id =
            "codex:v4:" + (response ? "r:" : "s:") + hash(canonical(identity));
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
        if(durable)pendingMirror=usage?{...observation,response}:null;
      }
    }
    const stat = statSync(file, { bigint: true });
    return {
      path: file,
      offset: file.toLowerCase().endsWith('.zst') ? Number(stat.size) : readerState.offset,
      state: {
        scannerVersion: 6,
        mtime: String(stat.mtimeNs),
        size: Number(stat.size),
        session: state.session,
        project: state.project,
        lineage: state.lineage,
        headerParent: state.headerParent,
      },
      observations,timings,
    };
  }
