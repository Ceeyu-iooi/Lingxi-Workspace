// Codex's SkillInstructions fragment is tagged by the host, not by the text of
// a user prompt: openai/codex, codex-rs/ext/skills/src/fragments.rs. Never
// dereference the path, execute a command or forward a message to the UI.
import { hash, type JsonObject } from "./profile.ts";
import { shanghaiDay } from "./usage-summary.ts";
import type { observations } from "./skill-calls.ts";

type Evidence = ReturnType<typeof observations>;
const selected = "skills.selected_skill_instructions";
const anonymousTurn = hash("active");

// Directory membership for *this load*, not the skill's current deployment.
// Accept native local paths only. Cloud skill:// packages do not prove a
// locally shared skill, even if their resource IDs contain .agents/skills.
function classify(text: unknown) {
  if (typeof text !== "string" || !text.trimEnd().endsWith("</skill>")) return;
  const match = /^<skill>\s*<name>([\p{L}\p{N}_][\p{L}\p{N}._:-]{0,127})<\/name>\s*<path>([^<>\x00-\x1f]{1,4096})<\/path>/u.exec(text);
  if (!match) return;
  // Windows may preserve an extended local drive prefix. UNC is not local.
  const path = match[2].replaceAll("\\", "/").replace(/^\/\/\?\/(?=[a-z]:\/)/i, "");
  if (!/^(?:[a-z]:|~)?\/(?!\/)/i.test(path) ||
      /\/(?:\.{1,2})\//.test(path) || !/\/[^/]+\/SKILL\.md$/i.test(path)) return;
  const normalized = /^[a-z]:/i.test(path) ? path.toLowerCase() : path;
  return { skill:match[1], shared:normalized.includes("/.agents/skills/") };
}

export function observeCodexSkillLoad(
  row: JsonObject, state: JsonObject, turns: Map<string, JsonObject>, out: Evidence,
) {
  const item = row.payload, meta = item?.internal_chat_message_metadata_passthrough;
  if (row.type !== "response_item" || item?.type !== "message" || item.role !== "user" ||
      !Array.isArray(item.content) || !state.session || !meta ||
      typeof row.timestamp !== "string" || !/(Z|[+-]\d\d:\d\d)$/i.test(row.timestamp)) return;
  const at = Date.parse(row.timestamp);
  if (!Number.isFinite(at) || (state.lineage?.parent && at <= Date.parse(state.lineage.before))) return;
  const kinds = meta.content_item_kinds, attribution = meta.content_item_metadata;
  const withKinds = Array.isArray(kinds) && kinds.length === item.content.length;
  const withSource = Array.isArray(attribution) && attribution.length === item.content.length;
  const day = shanghaiDay(at);
  // A skills provenance alone is not proof: the catalog uses it too.
  if (!withKinds || (attribution != null && !withSource)) {
    if ((Array.isArray(kinds) && kinds.includes(selected)) ||
        (Array.isArray(attribution) && attribution.some(entry => entry?.provenance?.type === "skills"))) {
      out.days.set(day, true);
    }
    return;
  }

  // A repeated context snapshot is not another invocation. Prefer the native
  // turn ID; use a single unambiguous open turn or a stable item ID otherwise.
  const turn = turns.size === 1 ? turns.keys().next().value : undefined;
  const id = typeof meta.turn_id === "string" && meta.turn_id ? hash(meta.turn_id)
    : turn && turn !== anonymousTurn ? turn
    : typeof item.id === "string" && item.id ? hash("item:" + item.id) : undefined;
  let selectedCount = 0;
  for (const [i,part] of item.content.entries()) {
    const provenance = withSource ? attribution[i]?.provenance?.type : undefined;
    if (kinds[i] !== selected) continue;
    if (provenance && provenance !== "skills" && provenance !== "unknown") {
      out.days.set(day, true);
      continue;
    }
    // Keep a single hostile line from flooding the bounded Worker queue.
    if (++selectedCount > 128) {
      out.days.set(day, true);
      return;
    }
    const fact = part?.type === "input_text" ? classify(part.text) : undefined;
    if (!fact || !id) {
      out.days.set(day, true);
      continue;
    }
    if (!out.days.has(day)) out.days.set(day, false);
    out.calls.push({key:hash("codex:skill:" + id + ":" + fact.skill), day, ...fact});
  }
}
