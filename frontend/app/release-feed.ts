export type PublicNote = { kind: string; text: string };
export type PublicRelease = {
  tag: string;
  title: string;
  date: string;
  url: string;
  prerelease: boolean;
  notes: PublicNote[];
  cover: string;
};
const repo = "Ceeyu-iooi/Lingxi-Workspace",
  github = "https://github.com/" + repo + "/releases/tag/";
export const validTag = (v: unknown): v is string =>
  typeof v === "string" && /^v?\d+\.\d+\.\d+(?:[-.][A-Za-z0-9.-]+)?$/.test(v);
export const validEntry = (v: any): v is PublicRelease =>
  !!v &&
  validTag(v.tag) &&
  v.url === github + encodeURIComponent(v.tag) &&
  Number.isFinite(Date.parse(v.date)) &&
  typeof v.title === "string" &&
  Array.isArray(v.notes) &&
  v.notes.every(
    (n: any) =>
      typeof n?.text === "string" && ["新增", "改进", "修复"].includes(n.kind),
  );
const plain = (s: string) =>
  s
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/<[^>]+>|https?:\/\/\S+|[`*_]/g, "")
    .trim();
export function parseNotes(body: string) {
  const lines: PublicNote[] = [];
  let kind = "改进";
  for (const raw of body.split(/\r?\n/)) {
    const line = plain(raw)
      .replace(/^\s*#+\s*/, "")
      .trim();
    if (!line || /^(?:更新内容|版本说明|更新日志|无新增功能[。.]?)$/.test(line))
      continue;
    if (
      /^(下载|系统要求|校验|安装说明|附件|资产|注意|Download|安装包|升级说明)([：:]|$)/i.test(
        line,
      )
    ) {
      kind = "";
      continue;
    }
    if (
      /^(新增|改进|优化|修复|变更|功能|亮点|Features|Fixes|Changes|Improvements)(?:内容|功能|项目)?[：:]?$/i.test(
        line,
      )
    ) {
      kind = /修复|fix/i.test(line)
        ? "修复"
        : /新增|功能|features/i.test(line)
          ? "新增"
          : "改进";
      continue;
    }
    if (
      !kind ||
      /sha256|\.exe\b|\.zip\b|\.yml\b|installer|portable|^v?\d+\.\d+\.\d+$|^\(?#[0-9]+\)?$/i.test(
        line,
      )
    )
      continue;
    const text = line.replace(/^(?:[•+\-]\s*|\d+[.、)]\s*)/, "").trim();
    if (text.length >= 4 && !lines.some((x) => x.text === text))
      lines.push({ kind, text });
  }
  return lines;
}
export function fromApi(r: any): PublicRelease | null {
  if (
    !r ||
    r.draft ||
    !validTag(r.tag_name) ||
    !Number.isFinite(Date.parse(r.published_at || r.created_at))
  )
    return null;
  const tag = r.tag_name;
  const title = plain(String(r.name || ""))
    .replace(
      new RegExp(
        "^v?" +
          tag.replace(/^v/, "").replaceAll(".", "\\.") +
          "\\s*[:：·-]?\\s*",
      ),
      "",
    )
    .trim();
  return {
    tag,
    title,
    date: r.published_at || r.created_at,
    url: github + encodeURIComponent(tag),
    prerelease: Boolean(r.prerelease),
    notes: parseNotes(String(r.body || "")),
    cover: "covers/" + tag + ".webp",
  };
}
export async function currentPublicTags(): Promise<PublicRelease[]> {
  // Never send cookies or an account token. A failed page must not replace the offline archive.
  const out: PublicRelease[] = [];
  const signal = AbortSignal.timeout(15000);
  for (let i = 1; i <= 30; i++) {
    const r = await fetch(
      "https://api.github.com/repos/" +
        repo +
        "/releases?per_page=100&page=" +
        i,
      {
        headers: { Accept: "application/vnd.github+json" },
        credentials: "omit",
        referrerPolicy: "no-referrer",
        signal,
      },
    );
    if (!r.ok) throw Error("GitHub " + r.status);
    const data = await r.json();
    if (!Array.isArray(data)) throw Error("archive");
    for (const v of data) {
      const entry = fromApi(v);
      if (entry) out.push(entry);
    }
    if (data.length < 100) break;
  }
  if (!out.length) throw Error("archive");
  return out.sort((a, b) => b.date.localeCompare(a.date));
}
