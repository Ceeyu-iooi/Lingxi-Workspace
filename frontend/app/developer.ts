import "./overlay";
import {
  currentPublicTags,
  validEntry,
  type PublicRelease as Release,
} from "./release-feed";
import "./developer.css";
import { installAppearance } from "virtual:lingxi-appearance";
installAppearance();
fetch("/api/control")
  .then((r) => (r.ok ? r.json() : null))
  .then((v) => {
    if (v?.config) (window as any).workbenchAppearance?.config(v.config);
  })
  .catch(() => {});
const pages = [
  { id: "design", title: "设计预览", en: "Design system", src: "preview.html" },
  {
    id: "system",
    title: "系统架构",
    en: "System architecture",
    src: "developer/system.html",
  },
  {
    id: "git",
    title: "Git 时间轴",
    en: "Git timeline",
    src: "git-timeline.html",
  },
  {
    id: "workflow",
    title: "版本管理",
    en: "Release workflow",
    src: "developer/gitflow.html",
  },
  { id: "changelog", title: "变更日志", en: "Release archive", src: "" },
] as const;
const nav = document.querySelector<HTMLElement>(".dev-nav")!,
  body = document.querySelector<HTMLElement>("#dev-content")!,
  dialog = document.querySelector<HTMLDialogElement>("#dev-detail")!;
const el = <T extends keyof HTMLElementTagNameMap>(
  tag: T,
  cls = "",
  content = "",
) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (content) e.textContent = content;
  return e;
};
function link(text: string, href: string, cls = "", ext = false) {
  const a = el("a", cls, text);
  a.href = href;
  if (ext) {
    a.target = "_blank";
    a.rel = "noopener noreferrer";
  }
  return a;
}
function returnFocus() {
  dialog.close();
}
dialog.querySelector("button")!.addEventListener("click", returnFocus);
dialog.addEventListener("click", (e) => {
  if (e.target === dialog) {
    const r = dialog.getBoundingClientRect();
    if (
      e.clientX < r.left ||
      e.clientX > r.right ||
      e.clientY < r.top ||
      e.clientY > r.bottom
    )
      returnFocus();
  }
});
const format = (d: string) =>
  new Intl.DateTimeFormat("zh-CN", {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "Asia/Shanghai",
  }).format(new Date(d));
const shortTitle = (r: Release) =>
  r.title ||
  r.notes[0]?.text.replace(/[（(]#\d+[）)].*$/u, "").split(/[。；;]/u)[0] ||
  "版本 " + r.tag;
function details(r: Release) {
  const wrap = document.querySelector<HTMLElement>("#dev-detail-body")!;
  const title = el("h2", "", "版本 " + r.tag);
  title.id = "dev-detail-title";
  wrap.replaceChildren(
    title,
    el(
      "p",
      "dev-meta",
      format(r.date) + " · " + (r.prerelease ? "预发布" : "正式发布"),
    ),
  );
  for (const kind of ["新增", "改进", "修复"]) {
    const notes = r.notes.filter((n) => n.kind === kind);
    if (!notes.length) continue;
    const list = el("ol");
    for (const note of notes) list.append(el("li", "", note.text));
    wrap.append(el("h3", "", kind), list);
  }
  wrap.append(link("在 GitHub 查看完整 Release ↗", r.url, "dev-action", true));
  dialog.showModal();
}
let allowRemoteCover = false;
let cache: Release[] | null = null,
  pending: Promise<Release[]> | null = null;
function load(): Promise<Release[]> {
  if (cache) return Promise.resolve(cache);
  return (pending ??= (async () => {
    const r = await fetch("developer/releases.json");
    if (!r.ok) throw new Error(String(r.status));
    const d = await r.json();
    if (!Array.isArray(d.entries)) throw Error("archive");
    const rows = d.entries.filter(validEntry) as Release[];
    if (!rows.length) throw Error("empty archive");
    cache = rows;
    return rows;
  })().finally(() => {
    pending = null;
  }));
}
function releaseCard(r: Release) {
  const card = el("article", "dev-card");
  card.dataset.materialSurface = "card";
  const img = el("img", "dev-cover");
  img.alt = "";
  img.loading = "lazy";
  img.decoding = "async";
  img.width = 480;
  img.height = 320;
  img.src = "developer/covers/" + encodeURIComponent(r.tag) + ".webp";
  const art = el("div", "dev-art");
  art.append(img);
  const missing = () => {
    img.remove();
    art.append(el("strong", "dev-missing-cover", r.tag));
  };
  img.addEventListener(
    "error",
    () => {
      if (!allowRemoteCover) {
        missing();
        return;
      }
      img.referrerPolicy = "no-referrer";
      img.addEventListener("error", missing, { once: true });
      img.src =
        "https://raw.githubusercontent.com/Ceeyu-iooi/Lingxi-Workspace/main/static/developer/covers/" +
        encodeURIComponent(r.tag) +
        ".webp";
    },
    { once: true },
  );
  const inner = el("div", "dev-card-content"),
    meta = el("div", "dev-card-meta");
  meta.append(el("span", "dev-tag", r.tag), el("time", "", format(r.date)));
  const heading = el("h3", "", shortTitle(r));
  heading.title = heading.textContent || "";
  const counts = el("div", "dev-counts");
  for (const kind of ["新增", "改进", "修复"]) {
    const n = r.notes.filter((c) => c.kind === kind).length;
    if (n) counts.append(el("span", "", kind + " " + n));
  }
  const foot = el("div", "dev-card-links"),
    btn = el("button", "dev-note-button", "版本详情");
  btn.type = "button";
  btn.setAttribute("aria-label", "查看 " + r.tag + " 版本详情");
  btn.addEventListener("click", () => details(r));
  foot.append(btn, link("GitHub ↗", r.url, "", true));
  inner.append(meta, heading, counts, foot);
  card.append(art, inner);
  return card;
}
function diagramUrl(src: string) {
  const u = new URL(src, location.href);
  const root = document.documentElement;
  u.searchParams.set("theme", root.dataset.theme === "dark" ? "dark" : "light");
  u.searchParams.set("material", root.dataset.interfaceStyle || "classic");
  return u.href;
}
function updateDiagram() {
  const f = body.querySelector<HTMLIFrameElement>("iframe[data-archify]");
  if (!f) return;
  const r = document.documentElement;
  f.contentWindow?.postMessage(
    {
      type: "lingxi:diagram-appearance",
      material: r.dataset.interfaceStyle || "classic",
      theme: r.dataset.theme === "dark" ? "dark" : "light",
    },
    "*",
  );
}
new MutationObserver(updateDiagram).observe(document.documentElement, {
  attributes: true,
  attributeFilter: ["data-theme", "data-interface-style"],
});
let run = 0,
  query = "",
  channel = "all",
  limit = 9;
function displayArchive(rows: Release[]) {
  const ctl = el("div", "dev-controls"),
    input = el("input", "dev-search"),
    select = el("select", "dev-select"),
    stat = el("p", "dev-meta"),
    grid = el("div", "dev-grid"),
    more = el("button", "dev-more", "显示更多版本");
  input.type = "search";
  input.placeholder = "搜索版本或更新内容";
  input.setAttribute("aria-label", input.placeholder);
  input.value = query;
  select.setAttribute("aria-label", "发布渠道");
  for (const [v, t] of [
    ["all", "全部版本"],
    ["stable", "正式发布"],
    ["pre", "预发布"],
  ]) {
    let opt = el("option", "", t);
    opt.value = v;
    select.append(opt);
  }
  select.value = channel;
  more.type = "button";
  stat.setAttribute("role", "status");
  const renderCards = () => {
    const s = query.trim().toLocaleLowerCase(),
      matches = rows.filter(
        (r) =>
          (channel === "all" || (channel === "pre") === r.prerelease) &&
          (!s ||
            [r.tag, r.title, ...r.notes.map((n) => n.text)]
              .join(" ")
              .toLowerCase()
              .includes(s)),
      );
    grid.replaceChildren(...matches.slice(0, limit).map(releaseCard));
    stat.textContent = matches.length + " 个版本" + (s ? " · 搜索结果" : "");
    more.hidden = limit >= matches.length;
    if (!matches.length) grid.append(el("p", "dev-empty", "没有匹配的版本。"));
  };
  input.addEventListener("input", () => {
    query = input.value;
    limit = 9;
    renderCards();
  });
  select.addEventListener("change", () => {
    channel = select.value;
    limit = 9;
    renderCards();
  });
  more.onclick = () => {
    limit += 9;
    renderCards();
  };
  ctl.append(input, select, stat);
  body.append(ctl, grid, more);
  renderCards();
}
async function route() {
  const version = ++run;
  const key =
    location.hash.slice(1) || new URLSearchParams(location.search).get("view");
  const page = pages.find((p) => p.id === key) ?? pages[0];
  if (dialog.open) dialog.close();
  nav.replaceChildren(
    ...pages.map((p, i) => {
      const a = link(p.title, "#" + p.id, "dev-tab");
      if (p === page) a.setAttribute("aria-current", "page");
      a.dataset.index = String(i);
      return a;
    }),
  );
  const header = el("div", "dev-section-title"),
    left = el("div");
  left.append(
    el("p", "dev-eyebrow", page.en.toUpperCase()),
    el("h2", "", page.title),
  );
  header.append(left);
  body.replaceChildren(header);
  if (page.src) {
    const isArch = page.id === "system" || page.id === "workflow";
    const href = isArch ? diagramUrl(page.src) : page.src;
    header.append(link("独立打开 ↗", href, "dev-back", true));
    const stage = el("div", "dev-stage");
    stage.dataset.materialSurface = "card";
    const frame = el("iframe");
    frame.title = page.title;
    frame.src = href;
    if (isArch) {
      frame.dataset.archify = "1";
      frame.sandbox.add("allow-scripts", "allow-downloads");
      frame.addEventListener("load", updateDiagram);
    }
    stage.append(frame);
    body.append(stage);
    return;
  }
  const sync = el("button", "dev-note-button", "同步 GitHub");
  sync.type = "button";
  header.append(sync);
  const info = el("p", "dev-meta");
  info.setAttribute("role", "status");
  body.append(info);
  let busy = false;
  async function refresh() {
    if (busy) return;
    busy = true;
    sync.disabled = true;
    info.textContent = "正在核对公开 Release…";
    try {
      const latest = await currentPublicTags();
      if (version !== run) return;
      allowRemoteCover = true;
      cache = latest;
      while (info.nextElementSibling) info.nextElementSibling.remove();
      displayArchive(latest);
      info.textContent = "已同步 GitHub";
    } catch {
      if (version === run)
        info.textContent = "GitHub 暂不可用，保留已收录的版本。";
    } finally {
      busy = false;
      sync.disabled = false;
    }
  }
  sync.onclick = () => void refresh();
  const status = el("p", "dev-meta", "正在读取版本记录…");
  status.setAttribute("role", "status");
  body.append(status);
  try {
    const rows = await load();
    if (version !== run) return;
    status.remove();
    displayArchive(rows);
    if (!rows.some((r) => r.tag.replace(/^v/, "") === __LINGXI_VERSION__))
      void refresh();
  } catch {
    if (version !== run) return;
    status.textContent = "未能读取版本记录。";
    let retry = el("button", "dev-note-button", "重试");
    retry.onclick = () => void route();
    body.append(retry);
  }
}
nav.addEventListener("keydown", (e) => {
  const t = (e.target as HTMLElement).closest<HTMLElement>("[data-index]");
  if (!t) return;
  const i = Number(t.dataset.index),
    j = (
      {
        ArrowRight: (i + 1) % pages.length,
        ArrowLeft: (i + pages.length - 1) % pages.length,
        Home: 0,
        End: pages.length - 1,
      } as Record<string, number>
    )[e.key];
  if (j === undefined) return;
  e.preventDefault();
  location.hash = pages[j].id;
  requestAnimationFrame(() =>
    nav.querySelector<HTMLElement>('[data-index="' + j + '"]')?.focus(),
  );
});
window.addEventListener("hashchange", route);
void route();
