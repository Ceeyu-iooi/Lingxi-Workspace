// @ts-nocheck
// Compatibility controller: retain the validated interactions during the React migration.
/* Prompt-Tools / Skills-Manager presentation adapted to the workbench UI contract.
 * Their MIT source licences are retained in static/vendor; all storage uses owned HTTP APIs. */
import { heatLevel, inspectMatrix, segmentedBar } from "../app/workbench-charts";
import { skillCategories } from "../../src/shared/skill-presentation";

(() => {
  const U = () => window.WorkbenchUI,
    e = (s) => U().e(s),
    q = (s, r = document) => r.querySelector(s),
    qa = (s, r = document) => [...r.querySelectorAll(s)];
  const current = (root, owner) =>
    root.isConnected && typeof user !== "undefined" && user?.username === owner;
  const fileData = async (file) => {
    const bytes = new Uint8Array(await file.arrayBuffer());
    let value = "";
    for (let i = 0; i < bytes.length; i += 8192)
      value += String.fromCharCode(...bytes.slice(i, i + 8192));
    return btoa(value);
  };
  function shell(root, title, desc, actions) {
    root.classList.add("wb-fixed-layout");
    root.innerHTML = `<header class="wb-page-head"><div><h1>${e(title)}</h1><p>${e(desc)}</p></div><div class="wb-page-actions">${actions}</div></header><div class="wb-library-tabs"></div><div class="wb-library-content"></div>`;
    return q(".wb-library-content", root);
  }
  function modal(title, body, { close } = {}) {
    return U().dialog(title, body, { beforeClose: close });
  }
  /* 技能管理中台：信息架构与视觉语言对照 skills-manager（MIT）。
     * 侧边导航改为模块内上部横向导航；扫描与预览只读，不执行 SKILL.md 或脚本。
     * 数据只来自 /api/skill-manager/*。 */
  async function skills(root) {
    const owner = user.username;
    const signal = root._wbAbort?.signal;
    const esc = (v) => e(String(v ?? ""));

    const iconPaths = {
      terminal: '<rect x="2" y="4" width="20" height="16" rx="3"/><path d="m6 9 3 3-3 3m6 0h5"/>',
      design: '<path d="M7 3h10v4H7zm0 4-3 8 8 6 8-6-3-8M12 21v-6"/><circle cx="12" cy="13" r="2"/>',
      chart: '<path d="M3 3v18h18M8 16v-5m5 5V5m5 11V8"/>',
      workflow: '<rect x="3" y="3" width="7" height="6" rx="2"/><rect x="14" y="15" width="7" height="6" rx="2"/><path d="M6.5 9v6a3 3 0 0 0 3 3H14m-4-12h4.5a3 3 0 0 1 3 3v6"/>',
      dashboard: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/>',
      layers: '<polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/>',
      bot: '<rect x="3" y="11" width="18" height="10" rx="2"/><circle cx="12" cy="5" r="2"/><path d="M12 7v4"/><line x1="8" y1="16" x2="8" y2="16"/><line x1="16" y1="16" x2="16" y2="16"/>',
      globe: '<circle cx="12" cy="12" r="10"/><path d="M2 12h20"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/>',
      settings: '<line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/><line x1="1" y1="14" x2="7" y2="14"/><line x1="9" y1="8" x2="15" y2="8"/><line x1="17" y1="16" x2="23" y2="16"/>',
      search: '<circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>',
      plus: '<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>',
      chevronRight: '<polyline points="9 18 15 12 9 6"/>',
      chevronDown: '<polyline points="6 9 12 15 18 9"/>',
      folder: '<path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>',
      folderOpen: '<path d="M6 14l1.45-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.55 6a2 2 0 0 1-1.94 1.5H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H18a2 2 0 0 1 2 2v2"/>',
      fileText: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/><line x1="10" y1="9" x2="8" y2="9"/>',
      refresh: '<path d="M23 4v6h-6"/><path d="M1 20v-6h6"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10"/><path d="M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/>',
      x: '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
      check: '<polyline points="20 6 9 17 4 12"/>',
      alert: '<path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>',
      link: '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
      copy: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
      trash: '<polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
      edit: '<path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.12 2.12 0 0 1 3 3L12 15l-4 1 1-4z"/>',
      grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/>',
      list: '<line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/>',
      scan: '<path d="M3 7V5a2 2 0 0 1 2-2h2"/><path d="M17 3h2a2 2 0 0 1 2 2v2"/><path d="M21 17v2a2 2 0 0 1-2 2h-2"/><path d="M7 21H5a2 2 0 0 1-2-2v-2"/><line x1="7" y1="12" x2="17" y2="12"/>',
      lock: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
      arrowRight: '<line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/>',
      download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>',
      upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/>',
      spark: '<path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1"/>',
      external: '<path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/>',
      clock: '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
    };
    const icon = (name, size = 16, cls = "") =>
      `<svg class="skm-ico ${cls}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${iconPaths[name] || ""}</svg>`;

    const state = {
      view: "library",
      overview: null,
      agents: [],
      tags: [],
      activity: [],
      scan: null,
      settings: null,
      library: {
        items: [], total: 0, q: "", agent: "", category: "", attention: "", view: "grid",
        offset: 0, limit: 12, loading: false, loaded: false, error: "",
      },
      detail: null,
      error: "",
      busy: false,
    };

    const api = (method, path, body) =>
      U().request(method, "/api/skill-manager" + path, body, { signal });

    const nf = (n) => Number(n || 0).toLocaleString("zh-CN");
    const fmtBytes = (n) => {
      const v = Number(n || 0);
      if (!v) return "0 B";
      if (v < 1024) return `${v} B`;
      if (v < 1024 * 1024) return `${(v / 1024).toFixed(1)} KB`;
      return `${(v / 1024 / 1024).toFixed(1)} MB`;
    };
    const fmtTime = (iso) => {
      if (!iso) return "未知";
      const d = new Date(iso);
      if (Number.isNaN(d.getTime())) return String(iso);
      const diff = Date.now() - d.getTime();
      if (diff >= 0 && diff < 60e3) return "刚刚";
      if (diff >= 0 && diff < 36e5) return `${Math.floor(diff / 60e3)} 分钟前`;
      if (diff >= 0 && diff < 864e5) return `${Math.floor(diff / 36e5)} 小时前`;
      return d.toLocaleDateString("zh-CN", { month: "2-digit", day: "2-digit" });
    };
    const zhName = (item) => {
      const v = String(item?.displayName || "").trim();
      if (!v || v === item?.name || v === "自定义技能") return "";
      return v;
    };
    const zhDescription = (item) => {
      const v = String(item?.displayDescription || "").trim();
      if (!v || v === "暂无中文简介，可在详情中补充。") return "";
      return v;
    };
    const stripFrontmatter = (text) => String(text || "").replace(/^\uFEFF?---\r?\n[\s\S]*?\r?\n---\r?\n?/, "");
    const sourceType = (type) => ({
      local: "本机目录", adopted: "已收录", git: "Git 仓库", archive: "压缩包",
      market: "技能市场", manual: "手动添加",
    }[type] || "本机目录");
    const sourceIcon = (type) => (type === "git" || type === "archive" || type === "market" ? "link" : "folder");
    const libraryStatusText = (s) => ({ ok: "可用", missing: "库内缺少文件", modified: "已修改" }[s] || "未知");
    const presentationText = (s) => ({
      custom: "当前 Profile 覆盖", catalog: "本地词目", source: "源文件提供", untranslated: "缺少中文资料",
    }[s] || "缺少中文资料");
    const deployText = (s) => ({
      absent: "未放入目录", linked: "已链接", copied: "已复制", different: "内容不同", external: "外部目录", unreadable: "不可读",
    }[s] || "未放入目录");
    const upstreamText = (s) => ({
      unknown: "未检查", current: "来源提交相同", behind: "来源仓库有更新", "local-changes": "本地提交较新",
      diverged: "已分叉", unavailable: "上游不可用",
    }[s] || "未检查");
    const deployedAgents = (s) => (s?.agents || []).filter((a) => a.deployed);
    const agentName = (id) => (state.agents.find((a) => a.id === id) || {}).name || id || "Agent";
    const agentTone = { shared: "indigo", codex: "zinc", claude: "orange", cursor: "blue", gemini: "sky", dsh: "green" };
    const agentTile = (a, size = 36) => {
      const id=a?.id||a?.agentId;
      const tone = agentTone[id] || "violet";
      const brands={codex:"openai-blossom-black.svg",claude:"agent-claude.svg",cursor:"agent-cursor.svg",gemini:"agent-gemini.svg",dsh:"dsh-logo.svg",opencode:"agent-opencode.svg",copilot:"agent-copilot.svg",antigravity:"agent-antigravity.svg"};
      const asset=Object.hasOwn(brands,id)?brands[id]:null;
      const label=asset?`<img src="assets/${asset}" alt="">`:icon(id==="shared"?"layers":"bot",16);
      return `<span class="skm-agent-tile skm-tone-${tone}${size <= 28 ? " is-sm" : ""}" aria-hidden="true">${label}</span>`;
    };

    function libraryStatusPill(skill) {
      const status=skill.libraryStatus;
      const sourceOnly=status==="missing" && skill.source?.type==="adopted" && deployedAgents(skill).length>0;
      if (sourceOnly) return '<span class="skm-mini-pill" title="已登记的来源目录仍有此技能；中央库未保存副本。">仅在来源目录</span>';
      const tone=status==="ok" ? "ok" : status==="missing" ? "danger" : "warn";
      return `<span class="skm-mini-pill is-${tone}">${libraryStatusText(status)}</span>`;
    }
    function statusPills(skill) {
      const out = [];
      if (skill.libraryStatus && skill.libraryStatus !== "ok") out.push(libraryStatusPill(skill));
      if (skill.presentationSource === "untranslated") {
        out.push('<span class="skm-mini-pill">缺少中文资料</span>');
      }
      if (hasSourceChange(skill)) out.push(`<span class="skm-mini-pill is-warn">${upstreamText(skill.upstream.status)}</span>`);
      if (skill.upstream?.status === "unavailable") out.push('<span class="skm-mini-pill">上游不可用</span>');
      if (skill.warning) out.push('<span class="skm-mini-pill is-warn" title="' + esc(skill.warning) + '">需检查</span>');
      return out.join("");
    }

    const categoryIcon = {
      "开发与运维":"terminal", "设计与媒体":"design", "科研与数据":"chart",
      "写作与沟通":"edit", "办公与文档":"fileText", "工作流与工具":"workflow",
    };
    function skillCard(skill) {
      const zh = zhName(skill);
      const desc = zhDescription(skill) || String(skill.description || "").trim();
      const agents = deployedAgents(skill);
      const tags = (skill.tags || []).slice(0, 5);
      const title = String(skill.name || skill.displayName || "未命名技能");
      return `<article class="skm-card" data-skill-category="${esc(skill.category||"其他")}" data-open-skill="${esc(skill.id)}" role="button" tabindex="0" aria-label="打开技能 ${esc(title)}">
        <div class="skm-card-head">
          <span class="skm-glyph">${icon(Object.hasOwn(categoryIcon, skill.category) ? categoryIcon[skill.category] : "layers", 20)}<span class="skm-dot${agents.length ? " is-on" : ""}" title="${agents.length ? "已部署到 " + esc(agents.map((a) => a.name).join("、")) : "未放入 Agent 目录"}"></span></span>
          <div class="skm-card-titles">
            <h3 class="skm-card-title" title="${esc(title)}">${esc(title)}</h3>
            ${zh ? `<p class="skm-card-zh" title="${esc(zh)}">${esc(zh)}</p>` : ""}
          </div>
          <span class="skm-card-pills">${statusPills(skill)}</span>
        </div>
        <p class="skm-card-desc">${desc ? esc(desc) : "暂无简介"}</p>
        <div class="skm-card-tags">${skill.category?`<span class="skm-tag skm-function">${esc(skill.category)}</span>`:""}${tags.map((t) => `<span class="skm-tag">${esc(t)}</span>`).join("")}${(skill.tags || []).length > 5 ? `<span class="skm-tag is-more">+${skill.tags.length - 5}</span>` : ""}</div>
        <div class="skm-card-foot">
          <span class="skm-card-source">${icon(sourceIcon(skill.source?.type), 14)}<span>${esc(sourceType(skill.source?.type))}</span></span>
          <span class="skm-agent-dots">
            ${agents.slice(0, 6).map((a) => `<span class="skm-agent-dot" title="${esc(a.name)}">${agentTile(a, 20)}</span>`).join("")}
            ${agents.length > 6 ? `<span class="skm-agent-more">+${agents.length - 6}</span>` : ""}
            ${agents.length ? "" : '<span class="skm-agent-none">未放入目录</span>'}
          </span>
        </div>
      </article>`;
    }

    function skillRow(skill) {
      const zh = zhName(skill);
      const desc = zhDescription(skill) || String(skill.description || "").trim();
      const agents = deployedAgents(skill);
      return `<article class="skm-row" data-open-skill="${esc(skill.id)}" role="button" tabindex="0" aria-label="打开技能 ${esc(skill.name)}">
        <span class="skm-dot${agents.length ? " is-on" : ""}"></span>
        <div class="skm-row-main">
          <div class="skm-row-title">${esc(skill.name)}${zh ? `<span class="skm-row-zh">${esc(zh)}</span>` : ""}</div>
          <p class="skm-row-desc">${desc ? esc(desc) : "暂无简介"}</p>
        </div>
        <div class="skm-row-tags">${(skill.tags || []).slice(0, 3).map((t) => `<span class="skm-tag">${esc(t)}</span>`).join("")}</div>
        <div class="skm-row-source">${icon(sourceIcon(skill.source?.type), 14)}${esc(sourceType(skill.source?.type))}</div>
        <div class="skm-agent-dots">${agents.slice(0, 4).map((a) => `<span class="skm-agent-dot" title="${esc(a.name)}">${agentTile(a, 20)}</span>`).join("")}${agents.length ? "" : '<span class="skm-agent-none">未放入目录</span>'}</div>
      </article>`;
    }

    function emptyState({ title, hint, action = "", extra = "" } = {}) {
      return `<div class="skm-empty">
        <span class="skm-empty-icon">${icon("layers", 48)}</span>
        <h3>${esc(title)}</h3>
        <p>${esc(hint)}</p>
        ${extra ? `<div class="skm-empty-extra">${extra}</div>` : ""}
        ${action || ""}
      </div>`;
    }

    function pageHead(title, { badge = "", sub = "", actions = "" } = {}) {
      return `<header class="skm-page-head">
        <div class="skm-page-head-main">
          <h1 class="skm-page-title">${esc(title)}${badge ? `<span class="skm-badge">${badge}</span>` : ""}</h1>
          ${sub ? `<p class="skm-page-sub">${sub}</p>` : ""}
        </div>
        ${actions ? `<div class="skm-page-actions">${actions}</div>` : ""}
      </header>`;
    }

    function alertBox(message, retry = true) {
      return `<div class="skm-alert" role="alert">${icon("alert", 16)}<span>${esc(message)}</span>${retry ? '<button class="skm-link" data-act="retry">重试</button>' : ""}</div>`;
    }

    // 视图与 Agent 筛选各自保持单一入口。
    function navItem(view, label, ico, count, cls = "") {
      const active = state.view === view;
      return `<button type="button" role="tab" aria-selected="${active}" data-act="nav" data-view="${view}" aria-label="${esc(label)}"${active ? ' aria-current="page"' : ""}>
        ${icon(ico, 15, "skm-nav-ico")}<span class="skm-nav-label">${esc(label)}</span>${count != null ? `<span class="skm-nav-count">${nf(count)}</span>` : ""}</button>`;
    }

    function topbarHTML() {
      return `<nav class="module-rail" role="tablist" aria-label="技能管理导航">
          ${navItem("library", "技能库", "layers", null)}
          ${navItem("readme", "README", "fileText")}
          ${navItem("calls", "调用统计", "dashboard")}
          ${navItem("settings", "设置", "settings")}
        </nav>
        <div class="skm-topbar-actions">
          <button class="skm-icon-btn" data-act="refresh" aria-label="刷新数据" title="刷新数据">${icon("refresh", 16)}</button>

        </div>`;
    }

    const hasSourceChange = skill => ["behind", "diverged"].includes(skill.upstream?.status);
    const needsReview = skill => !!skill.warning || ["missing", "modified"].includes(skill.libraryStatus) ||
      skill.upstream?.status === "unavailable";
    const attentionFilters = [
      ["", "全部状态", () => true],
      ["review", "需核对", needsReview],
      ["changes", "来源有变动", hasSourceChange],
      ["translate", "缺少中文资料", skill => skill.presentationSource === "untranslated"],
    ];
    function libraryFiltered() {
      const filter = attentionFilters.find(([key]) => key === state.library.attention);
      return filter && filter[0] ? state.library.items.filter(filter[2]) : state.library.items;
    }

    function libraryResultsHTML() {
      const l = state.library;
      if (l.loading && !l.loaded) {
        return `<div class="skm-skeleton">${Array.from({ length: 6 }).map(() => '<div class="skm-skeleton-card"></div>').join("")}</div>`;
      }
      const notice = l.error ? alertBox(l.error) : "";
      if (l.error && !l.items.length) return notice;
      const items = libraryFiltered();
      if (l.offset >= items.length) l.offset = 0;
      const start = l.offset;
      const page = items.slice(start, start + l.limit);
      if (!items.length) {
        if (l.error) return notice;
        const filtered = l.q || l.agent || l.category || l.attention;
        const totalZero = !filtered && l.total === 0;
        return emptyState({
          title: totalZero ? "技能库还没有技能" : "没有匹配的技能",
          hint: totalZero
            ? "中央技能库为空。扫描本机已登记的 Agent 目录以收录技能。"
            : "当前筛选条件下没有匹配的技能。可以清除筛选，或换一个关键词。",
          action: filtered
            ? '<button class="skm-btn skm-btn-secondary" data-act="clear-filters">清除筛选</button>'
            : "",
        });
      }
      const table = () => `<div class="skm-table-wrap skm-readme-table" tabindex="0" role="region" aria-labelledby="skill-readme-caption"><table class="skm-table">
        <caption id="skill-readme-caption">技能功能与可用目录</caption>
        <colgroup><col class="skm-readme-name"><col><col class="skm-readme-agent"></colgroup>
        <thead><tr><th scope="col">技能</th><th scope="col">功能</th><th scope="col">Agent</th></tr></thead>
        <tbody>${page.map(skill => `<tr>
          <th scope="row"><button type="button" class="skm-link" data-open-skill="${esc(skill.id)}">${esc(skill.name || skill.displayName || "未命名技能")}</button>${zhName(skill) ? `<small>${esc(zhName(skill))}</small>` : ""}</th>
          <td>${esc(zhDescription(skill) || skill.description || "暂无简介")}</td>
          <td>${esc(deployedAgents(skill).map(agent => agent.name).join("、") || "未放入目录")}</td>
        </tr>`).join("")}</tbody>
      </table></div>`;
      const body = state.view === "readme" ? table() : l.view === "grid"
        ? `<div class="skm-card-grid">${page.map(skillCard).join("")}</div>`
        : `<div class="skm-rows">${page.map(skillRow).join("")}</div>`;
      const pages = Math.max(1, Math.ceil(items.length / l.limit));
      const pageNo = Math.floor(start / l.limit) + 1;
      const pager = `<div class="skm-pager">
        <span class="skm-pager-meta">第 ${nf(start + 1)}–${nf(Math.min(start + l.limit, items.length))} 项，共 ${nf(items.length)} 项</span>
        <div class="skm-pager-actions">
          <button class="skm-btn skm-btn-secondary skm-btn-sm" data-act="lib-page" data-dir="-1" ${pageNo <= 1 ? "disabled" : ""}>${icon("chevronRight", 14, "skm-flip")}上一页</button>
          <span class="skm-pager-no">第 ${pageNo} / ${pages} 页</span>
          <button class="skm-btn skm-btn-secondary skm-btn-sm" data-act="lib-page" data-dir="1" ${pageNo >= pages ? "disabled" : ""}>下一页${icon("chevronRight", 14)}</button>
        </div>
      </div>`;
      return notice + (l.error ? '<p class="skm-meta-note">以下为上次成功查询的快照，不代表当前筛选结果。</p>' : "") + body + pager;
    }

    function agentNavigation() {
      const current = state.library.agent;
      return `<nav class="skm-agent-nav" aria-label="按 Agent 筛选">
        <button type="button" data-act="library-agent" data-agent="" aria-pressed="${!current}">全部 Agent</button>
        ${state.agents.filter(agent => agent.enabled || agent.id === current).map(agent =>
          `<button type="button" data-act="library-agent" data-agent="${esc(agent.id)}" aria-pressed="${current === agent.id}">
            ${agentTile(agent, 18)}<span>${esc(agent.name)}</span>
          </button>`).join("")}
      </nav>`;
    }
    function libraryHTML() {
      const l = state.library;
      return `<div class="skm-page">
        ${pageHead(state.view === "readme" ? "技能 README" : "技能库", { badge: nf(libraryFiltered().length), actions: `<button class="skm-btn skm-btn-secondary skm-btn-sm" data-act="check-updates">检查更新</button><button class="skm-btn skm-btn-primary skm-btn-sm" data-act="scan">${icon("scan", 15)}扫描本机</button>` })}
        ${agentNavigation()}
        <div class="skm-toolbar-wrap">
        <div class="skm-toolbar">
          <div class="skm-toolbar-main">
            <label class="skm-search">${icon("search", 16)}<input class="skm-input" type="search" data-lib-search placeholder="搜索技能名称或简介" value="${esc(l.q)}" aria-label="搜索技能" autocomplete="off" spellcheck="false"></label>
          </div>
          <div class="skm-toolbar-actions">
            <div class="skm-availability"><select aria-label="按技能状态筛选" data-skill-attention>${attentionFilters.map(([id,label])=>`<option value="${id}" ${l.attention===id?"selected":""}>${label}</option>`).join("")}</select></div>
            <div class="skm-segmented is-icon" role="group" aria-label="视图"${state.view === "readme" ? " hidden" : ""}>
              <button class="skm-seg skm-seg-icon${l.view === "grid" ? " is-active" : ""}" data-act="lib-view" data-view="grid" aria-pressed="${l.view === "grid"}" aria-label="网格视图" title="网格视图">${icon("grid", 15)}</button>
              <button class="skm-seg skm-seg-icon${l.view === "list" ? " is-active" : ""}" data-act="lib-view" data-view="list" aria-pressed="${l.view === "list"}" aria-label="列表视图" title="列表视图">${icon("list", 15)}</button>
            </div>
          </div>
        </div>
        <div class="skm-chip-row skm-function-filters" role="group" aria-label="技能功能分类">${["",...skillCategories].map(category=>`<button class="skm-chip${l.category===category?" is-active":""}" data-act="lib-category" data-category="${esc(category)}" aria-pressed="${l.category===category}">${esc(category||"全部功能")}</button>`).join("")}</div>
        </div>
        <div data-lib-results>${libraryResultsHTML()}</div>
      </div>`;
    }

    function agentSettingsRows() {
      return state.agents.map((a) => `<div class="skm-set-row">
        <div class="skm-set-label"><div class="skm-set-name">${agentTile(a, 24)}<b>${esc(a.name)}</b><span class="skm-mini-pill">${a.origin === "builtin" ? "内置" : "自定义"}</span><span class="skm-status ${a.exists ? "is-ok" : "is-muted"}"><span class="skm-dot sm${a.exists ? " is-on" : ""}"></span>${a.exists ? "已创建" : "未创建"}</span></div>
          <code class="skm-path" title="${esc(a.globalPath)}">${esc(a.globalPath || "未设置")}</code></div>
        <div class="skm-set-control"><button class="skm-switch${a.enabled ? " is-on" : ""}" role="switch" aria-checked="${a.enabled}" data-act="agent-toggle" data-id="${esc(a.id)}" aria-label="${a.enabled ? "停用" : "启用"} ${esc(a.name)}"><span></span></button><button class="skm-icon-btn" data-act="edit-agent" data-id="${esc(a.id)}" title="编辑目录">${icon("edit", 15)}</button>
          ${a.origin === "builtin"
            ? `<button class="skm-btn skm-btn-ghost skm-btn-sm" data-act="agent-restore" data-id="${esc(a.id)}">恢复默认</button>`
            : `<button class="skm-btn skm-btn-ghost skm-btn-sm is-danger" data-act="agent-delete" data-id="${esc(a.id)}">移除</button>`}
        </div>
      </div>`).join("");
    }

    function settingsHTML() {
      const s = state.settings;
      const o = state.overview;
      const scan = o?.scan;
      return `<div class="skm-page is-narrow">
        ${pageHead("设置", { sub: "中央技能库、同步方式与只读边界。所有修改只写入当前 Profile，不改动源技能文件。" })}
        ${state.error ? alertBox(state.error) : ""}
        <section class="skm-section">
          <div class="skm-section-head"><h2 class="skm-section-title">支持的 Agents（${nf(state.agents.filter((a) => a.exists).length)}/${nf(state.agents.length)}）</h2><button class="skm-btn skm-btn-ghost skm-btn-sm" data-act="new-agent">${icon("plus", 14)}自定义 Agent</button></div>
          <div class="skm-panel skm-set-list">${agentSettingsRows()}</div>
        </section>
        <section class="skm-section">
          <h2 class="skm-section-title">全局配置</h2>
          <div class="skm-panel skm-set-list">
            <div class="skm-set-row">
              <div class="skm-set-label"><b>中央技能库路径</b><p>所有技能的中央副本与索引快照都保存在这里。</p><code class="skm-path" title="${esc(s?.libraryRoot || o?.library?.root || "")}">${esc(s?.libraryRoot || o?.library?.root || "读取中…")}</code></div>
              <div class="skm-set-control"><button class="skm-btn skm-btn-secondary skm-btn-sm" data-act="edit-library">${icon("folderOpen", 14)}更改目录</button></div>
            </div>
            <div class="skm-set-row">
              <div class="skm-set-label"><b>默认同步方式</b><p>符号链接占用空间更小，复制则在目标目录保留独立副本。</p></div>
              <div class="skm-set-control"><div class="skm-segmented" role="group" aria-label="默认同步方式">
                <button class="skm-seg${s?.defaultMode === "symlink" ? " is-active" : ""}" data-act="set-mode" data-mode="symlink">符号链接</button>
                <button class="skm-seg${s?.defaultMode === "copy" ? " is-active" : ""}" data-act="set-mode" data-mode="copy">复制</button>
              </div></div>
            </div>
            <div class="skm-set-row">
              <div class="skm-set-label"><b>索引状态</b><p>${scan ? `上次索引 ${esc(fmtTime(scan.at))}，读取 ${nf(scan.visited)} 个目录，收录 ${nf(scan.count)} 项。` : "尚未建立索引。扫描只读取已登记目录，不会执行技能内容。"}</p>${scan ? `<span class="skm-mini-pill ${scan.limited ? "is-warn" : "is-ok"}">${scan.limited ? "达到扫描上限" : "只读索引完成"}</span>` : ""}</div>
              <div class="skm-set-control"><button class="skm-btn skm-btn-secondary skm-btn-sm" data-act="scan">${icon("scan", 14)}重建索引</button></div>
            </div>
          </div>
        </section>
        <section class="skm-section">
          <h2 class="skm-section-title">只读与安全边界</h2>
          <div class="skm-panel skm-readonly">
            <div class="skm-readonly-row">${icon("lock", 16)}<div><b>不执行任何技能内容</b><span>SKILL.md 只作为文本预览；不会运行脚本、命令、安装器或 MCP 服务。</span></div></div>
            <div class="skm-readonly-row">${icon("folder", 16)}<div><b>只扫描已登记目录</b><span>只读取已登记的目录。</span></div></div>
            <div class="skm-readonly-row">${icon("fileText", 16)}<div><b>中文展示不改源文件</b><span>中文名称与简介来自本地词目或当前 Profile 覆盖，不会上传或改写 SKILL.md。</span></div></div>
          </div>
        </section>
      </div>`;
    }

    // A query runs only while this view is requested. Never send paths or
    // execute a scan from a chart interaction.
    const callSources = {
      codex: { name:"Codex", note:"仅统计本机日志明确选用并加载的技能，不代表执行成功。" },
      shared: { name:"共享技能", note:"Codex 已加载的 .agents/skills 共享技能，属于 Codex 总数的子集。" },
      claude: { name:"Claude Code", note:"仅统计本机日志中的 Skill 工具请求，不代表执行成功。" },
    };
    const calls = { source:"codex", days:30, day:"", result:null, loading:false, error:"", ticket:0 };
    const shareFormat = new Intl.NumberFormat("zh-CN",{style:"percent",maximumFractionDigits:1});
    const shareOf = (count,total) => Number.isFinite(total) && total>0 && Number.isFinite(count) && count>=0 && count<=total ? count/total : null;
    const shareLabel = ratio => ratio==null ? "未知" : ratio>0 && ratio<0.001 ? "<0.1%" : shareFormat.format(ratio);
    function callView() {
      const value = calls.result;
      const scope=callSources[calls.source];
      const heading = pageHead("技能调用", {
        sub:scope.note,
        actions:`<div class="skm-segmented" role="group" aria-label="统计范围">${[7,30,90].map(d=>
          `<button type="button" class="skm-seg${calls.days===d?' is-active':''}" data-act="calls-days" data-days="${d}" aria-pressed="${calls.days===d}">近 ${d} 天</button>`).join("")}</div>`,
      });
      const filters = '<div class="skm-segmented skm-call-filters" role="group" aria-label="调用来源">'+
        Object.entries(callSources).map(([key, item]) =>
          '<button type="button" class="skm-seg'+(calls.source===key?' is-active':'')+'" data-act="calls-source" data-source="'+key+'" aria-pressed="'+(calls.source===key)+'">'+agentTile({id:key},18)+item.name+'</button>'
        ).join("")+"</div>";
      const notice = calls.error ? `<div class="skm-alert" role="alert">${esc(calls.error)}<button class="skm-link" data-act="calls-retry">重试</button></div>` : "";
      if (!value) return heading + filters + notice + (calls.loading ? '<p role="status">正在读取调用记录…</p>' : '');
      const peak = Math.max(...value.daily.map(d=>d.calls??0),1);
      const daily = new Map(value.daily.map(d=>[d.day,d.calls]));
      const first = Date.parse(value.start+"T00:00:00Z");
      const offset = (new Date(first).getUTCDay()+6)%7, width=Math.ceil((offset+value.days)/7);
      const calendar = Array.from({length:7},(_,row)=>
        `<span class="lx-heat-label">周${"一二三四五六日"[row]}</span>`+
        Array.from({length:width},(_,column)=>{
          const i = column*7+row-offset;
          if(i<0 || i>=value.days)return '<span></span>';
          const date = new Date(first+i*86400000).toISOString().slice(0,10);
          const n = daily.get(date);
          const title = date+" · "+(n==null?"无可核验记录":nf(n)+" 次调用");
          return `<button type="button" data-cell="${date}" data-column="${column}" data-act="calls-day" data-level="${heatLevel(n,peak)}" aria-label="${title}" aria-pressed="${value.focus===date}" tabindex="${(value.focus||value.end)===date?0:-1}"></button>`;
        }).join("")).join("");
      const known = n=>n==null?"—":nf(n);
      const status = !value.enabled ? value.partial ? "采集已关闭，部分历史记录无法核验" : "采集已关闭，仅展示历史记录" : value.collecting ? "正在采集，仅展示已读取部分" : value.partial ? "部分记录无法核验" : "本机记录";
      const summary = value.focus || value.start+" 至 "+value.end;
      return heading+filters+notice+`<section class="skm-calls" aria-busy="${calls.loading}">
        <header class="skm-call-scope"><span>${summary}</span><span class="skm-call-source" data-caution="${!value.enabled||value.partial||value.collecting}">${status}</span>
        ${!value.enabled?'<a href="#/settings/usage">设置用量采集</a>':""}</header>
        <div class="skm-call-stats">
          <div><span>${scope.name} · 调用次数</span><strong>${known(value.total)}</strong></div>
          <div><span>不同技能</span><strong>${known(value.distinctSkills)}</strong></div>
          <div><span>调用最多</span><strong>${esc(value.ranked[0]?.skill||"—")}</strong></div>
        </div>
        <div class="skm-call-grid"><section>
          <header><h3>调用日历</h3><button type="button" class="skm-link" data-act="calls-clear" ${value.focus?'':'hidden'}>查看整个时段</button></header>
          <div class="skm-call-calendar" data-period="${value.days}"><div class="lx-heat-grid" data-call-grid style="--columns:${width}" role="group" aria-label="调用日历，用方向键浏览，按回车查看当天排行">${calendar}</div></div>
          <div class="lx-heat-caption"><span data-day-label aria-live="polite">选一天查看技能排行</span><span class="lx-scale">少 <i data-level="0"></i><i data-level="1"></i><i data-level="2"></i><i data-level="3"></i><i data-level="4"></i> 多</span></div>
          <p class="skm-inline-note">虚线表示没有可核验的记录；上海时间。</p>
        </section>
        <section><header><h3>技能排行</h3><span>${value.focus||"近 "+value.days+" 天"}</span></header>
          <ol>${value.ranked.map((row,i)=>{
            const ratio = shareOf(row.calls,value.total);
            return `<li><details class="skm-call-rank"><summary data-skill-rank="${i}">
              <span class="skm-rank-name">${esc(row.skill)}</span><b>${nf(row.calls)} 次</b>
              ${ratio==null?'':segmentedBar(ratio)}
            </summary><div class="skm-rank-facts"><span>${esc(scope.name)} · ${esc(summary)}</span><span>已记录调用占比 <strong>${esc(shareLabel(ratio))}</strong></span></div></details></li>`;
          }).join("")}</ol>
          ${!value.ranked.length?`<p class="skm-inline-note" role="status">${value.total===0?"这段记录里没有技能调用。":!value.enabled?"请在用量采集中启用 "+(calls.source==="claude"?"Claude Code":"Codex")+"。":"所选日期暂无可核验的调用记录。"}</p>`:""}
        </section></div>
        <p class="skm-inline-note" role="note">仅在本机汇总，不上传。普通文件读取、部署和对话提及不计入调用。</p>
      </section>`;
    }

    async function loadCalls(days=calls.days, day=calls.day, source=calls.source) {
      const ticket = ++calls.ticket;
      const previousDay = calls.day;
      const newScope=source!==calls.source || days!==calls.days;
      if (newScope || day!==calls.day) calls.result=null;
      Object.assign(calls,{days,day,source,loading:true,error:""});
      const host=q("[data-skm-page]",root);
      const focused=document.activeElement;
      const cell=focused?.dataset.cell || (focused?.dataset.act==="calls-clear" ? previousDay : "");
      const restore=focused?.dataset.act==="calls-source" ? '[data-act="calls-source"][data-source="'+source+'"]' :
        cell ? `[data-cell="${CSS.escape(cell)}"]` : focused?.dataset.days ? `[data-days="${days}"]` : "";
      // Keep the interactive date matrix mounted during a day lookup.
      if (newScope || !q("[data-call-grid]",host)) {
        paintPage();
        if (restore && document.activeElement===document.body) q(restore,host)?.focus({preventScroll:true});
      }
      else {
        q(".skm-calls",host).setAttribute("aria-busy","true");
        qa("[data-days]",host).forEach(b=>{
          b.classList.toggle("is-active",b.dataset.days===String(days));
          b.setAttribute("aria-pressed",String(b.dataset.days===String(days)));
        });
      }
      try {
        const data=await api("GET","/calls?"+new URLSearchParams({days:String(days),day,source}));
        if (ticket!==calls.ticket || signal?.aborted || !current(root,owner)) return;
        if ((data.source ?? "claude")!==source) throw Error("调用来源不匹配，请更新本机服务后重试。");
        calls.result=data;
      } catch (err) {
        if(ticket!==calls.ticket || signal?.aborted) return;
        calls.error=err.message||"暂时无法读取技能调用";
      } finally {
        if(ticket===calls.ticket && !signal?.aborted && state.view==="calls" && current(root,owner)) {
          calls.loading=false;
          const canRestore=restore && (document.activeElement===focused || document.activeElement===document.body || document.activeElement===q(restore,host));
          paintPage();
          if(canRestore) q(restore,host)?.focus({preventScroll:true});
        }
      }
    }

    function pageHTML() {
      if (state.view === "calls") return callView();
      if (state.view === "settings") return settingsHTML();
      return libraryHTML();
    }

    function sheetHTML() {
      return `<div class="skm-sheet-backdrop" data-act="close-sheet"></div>
        <section class="skm-sheet-panel" role="dialog" aria-modal="true" aria-label="技能详情">
          <button class="skm-sheet-close" data-act="close-sheet" aria-label="关闭详情">${icon("x", 18)}</button>
          <div class="skm-sheet-scroll"><div class="skm-sheet-body" data-sheet-body></div></div>
        </section>`;
    }

    function docSection(d) {
      const zh = zhName(d);
      const desc = zhDescription(d) || String(d.description || "").trim();
      const agents = state.agents || [];
      const badges = d.agents || [];
      const deployed = agents.filter((a) => badges.some((b) => b.agentId === a.id && b.deployed));
      const metadata = [
        ["路径", d.path],
        ["来源类型", sourceType(d.source?.type)],
        ["来源地址", d.source?.url],
        ["来源引用", d.source?.ref],
        ["来源修订", d.source?.revision],
        ["快照摘要", d.digest],
        ["文件数", d.files ? String(d.files) : ""],
        ["占用空间", d.bytes != null ? fmtBytes(d.bytes) : ""],
        ["更新时间", d.updatedAt ? new Date(d.updatedAt).toLocaleString("zh-CN") : ""],
        ["来源更新", d.upstream?.checkedAt ? upstreamText(d.upstream.status) : ""],
        ["上次检查", d.upstream?.checkedAt ? fmtTime(d.upstream.checkedAt) : ""],
        ["检查说明", d.upstream?.error],
        ["内容与快照", d.contentMatchesSnapshot == null ? "" : d.contentMatchesSnapshot ? "一致" : d.source?.revision ? "不一致" : "无修订记录"],
      ].filter(([, v]) => v);
      const entries = d.entries || [];
      const deployRows = agents.map((a) => {
        const badge = badges.find((b) => b.agentId === a.id && b.deployed);
        return `<div class="skm-deploy-row">
          ${agentTile(a, 28)}
          <div class="skm-deploy-main"><b>${esc(a.name)}</b><span class="skm-deploy-path">${badge ? esc(badge.path || "") : esc(a.globalPath || "")}</span></div>
          ${badge ? `<span class="skm-mini-pill is-ok">${esc(deployText(badge.status))}</span><button class="skm-btn skm-btn-ghost skm-btn-sm" data-act="undeploy" data-skill="${esc(d.id)}" data-agent="${esc(a.id)}">移除</button>` : `<button class="skm-btn skm-btn-secondary skm-btn-sm" data-act="deploy" data-skill="${esc(d.id)}" data-agent="${esc(a.id)}" ${a.exists ? "" : "disabled title=" + JSON.stringify("Agent 目录未创建")}>放入目录</button>`}
        </div>`;
      }).join("");
      const content = stripFrontmatter(d.content || "");
      return `<div class="skm-doc">
        <header class="skm-doc-head">
          <div class="skm-doc-titles">
            <h2>${esc(d.name)}</h2>
            ${zh ? `<p class="skm-doc-zh">${esc(zh)}</p>` : ""}
            <p class="skm-doc-desc">${desc ? esc(desc) : "源文件未提供简介。"}</p>
          </div>
        </header>
        <div class="skm-doc-meta">
          ${libraryStatusPill(d)}
          <span class="skm-mini-pill">${presentationText(d.presentationSource)}</span>
          <span class="skm-mini-pill">${sourceType(d.source?.type)}</span>
          ${(d.tags || []).map((t) => `<span class="skm-tag">${esc(t)}</span>`).join("")}
          <span class="skm-doc-meta-time">${icon("clock", 13)}${esc(fmtTime(d.updatedAt))}</span>
        </div>
        <div class="skm-doc-path">${icon("folder", 14)}<code class="skm-path" title="${esc(d.path)}">${esc(d.path || "—")}</code><button class="skm-icon-btn" data-act="copy" data-copy="${esc(d.path || "")}" title="复制路径">${icon("copy", 14)}</button></div>
        <div class="skm-doc-actions">
          <button class="skm-btn skm-btn-secondary skm-btn-sm" data-act="edit-zh" data-id="${esc(d.id)}">${icon("edit", 14)}编辑中文展示</button>
          <button class="skm-btn skm-btn-ghost skm-btn-sm" data-act="open-dir" data-path="${esc(d.path || "")}">${icon("folderOpen", 14)}复制目录路径</button>
        </div>
        <section class="skm-doc-section">
          <h3 class="skm-section-title">放入 Agent 目录</h3>
          <div class="skm-panel skm-deploy-list">${deployRows}</div>
          <p class="skm-inline-note">放入目录会复制或链接当前技能目录，不会执行其中脚本。</p>
        </section>
        ${metadata.length ? `<section class="skm-doc-section">
          <button class="skm-meta-toggle" data-act="toggle-meta" aria-expanded="false">${icon("chevronDown", 14, "skm-meta-chev")}<span>来源与索引元信息</span></button>
          <div class="skm-panel skm-meta-card" data-meta hidden><div class="skm-meta-grid">${metadata.map(([k, v]) => `<div class="skm-kv"><span>${esc(k)}</span><b class="skm-mono" title="${esc(v)}">${esc(v)}</b></div>`).join("")}</div></div>
        </section>` : ""}
        ${entries.length ? `<section class="skm-doc-section">
          <details class="skm-files"><summary>技能目录文件（${nf(entries.length)}）</summary><div class="skm-file-list">${entries.map((f) => `<code>${esc(f)}</code>`).join("")}</div></details>
        </section>` : ""}
        <section class="skm-doc-section">
          <h3 class="skm-section-title">SKILL.md</h3>
          ${content ? `<div class="skm-markdown" data-doc-md></div>` : `<p class="skm-inline-note">没有可用的 SKILL.md 正文。${d.fileExists === "no" ? "源文件当前不可读，也不会执行其中的内容。" : ""}</p>`}
        </section>
        <footer class="skm-doc-foot">${icon("lock", 13)}只读预览 · 不执行技能内容 · 中文展示只写入当前 Profile</footer>
      </div>`;
    }

    async function openSheet(id) {
      state.lastFocus = document.activeElement;
      const sheet = q("[data-skm-sheet]", root);
      sheet.hidden = false;
      requestAnimationFrame(() => sheet.classList.add("is-open"));
      const body = q("[data-sheet-body]", sheet);
      body.innerHTML = `<div class="skm-sheet-loading">${icon("refresh", 18, "skm-spin")}正在读取技能详情…</div>`;
      const ticket = (state.sheetTicket = (state.sheetTicket || 0) + 1);
      try {
        const d = await api("GET", "/skill?id=" + encodeURIComponent(id));
        if (ticket !== state.sheetTicket || !root.isConnected) return;
        state.detail = d;
        body.innerHTML = docSection(d);
        const md = q("[data-doc-md]", body);
        if (md) U().markdown(md, stripFrontmatter(d.content || ""));
        q(".skm-sheet-close", sheet)?.focus();
        syncUnsaved();
      } catch (err) {
        if (signal?.aborted) return;
        body.innerHTML = `<div class="skm-sheet-error">${alertBox(err.message || "读取技能详情失败")}</div>`;
      }
    }

    function closeSheet(force) {
      const sheet = q("[data-skm-sheet]", root);
      if (!sheet || sheet.hidden) return;
      sheet.classList.remove("is-open");
      state.sheetTicket = (state.sheetTicket || 0) + 1;
      const closeTicket = state.sheetTicket;
      const done = () => {
        if (!sheet.isConnected || closeTicket !== state.sheetTicket) return;
        sheet.hidden = true;
        q("[data-sheet-body]", sheet).innerHTML = "";
        state.detail = null;
        delete root._wbUnsaved;
        try { state.lastFocus?.focus?.(); } catch {}
      };
      if (force) done();
      else setTimeout(done, 160);
    }

    function syncUnsaved() {
      delete root._wbUnsaved;
    }

    function paintTop() {
      const top = q("[data-skm-topbar]", root);
      if (!top) return;
      if (!top.firstElementChild) top.innerHTML=topbarHTML();
      for (const tab of qa('[role=tab]',top)) {
        const active=tab.dataset.view===state.view;
        tab.setAttribute('aria-selected',String(active));
        if (active) tab.setAttribute('aria-current','page');
        else tab.removeAttribute('aria-current');
      }
    }

    function bindCallInspection(host) {
      const matrix=q("[data-call-grid]",host), chart=q(".skm-call-grid",host);
      if (!matrix || !chart) return;
      inspectMatrix(matrix,button=>q("[data-day-label]",host).textContent=button.getAttribute("aria-label"),7);
      const result=calls.result, scope=callSources[calls.source].name;
      const selector="[data-cell],summary[data-skill-rank]";
      let active=null, pointer=null, keyboard=null;
      const kit=window.usageCharts;
      if (!kit) return;
      const tip=kit.tooltip(chart,()=>{pointer=keyboard=null;hide();});
      const pick=target=>target instanceof Element ? target.closest(selector) : null;
      function hide() {
        if(active) active.removeAttribute("aria-describedby");
        active=null;
        tip?.hide();
      }
      function show(target) {
        if (!target || !chart.contains(target) || !tip) { hide(); return; }
        if (target===active) return;
        hide();
        active=target;
        const row=result.ranked[Number(target.dataset.skillRank)];
        const content=target.hasAttribute("data-cell")
          ? {primary:scope, date:target.getAttribute("aria-label")}
          : {primary:row.skill,date:result.focus||result.start+" 至 "+result.end,rows:[
              {label:scope+" 调用",value:nf(row.calls)+" 次"},
              {label:"已记录调用占比",value:shareLabel(shareOf(row.calls,result.total))}
            ]};
        const rect=target.getBoundingClientRect();
        tip.show(content, rect.right, rect.top + Math.min(12,rect.height/2));
        target.setAttribute("aria-describedby",tip.id);
      }
      chart.addEventListener("pointerover",ev=>{
        if (ev.pointerType==="touch") return;
        const point=pick(ev.target); if (point===pointer) return;
        pointer=point; show(pointer||keyboard);
      });
      chart.addEventListener("pointerleave",()=>{pointer=null;show(keyboard);});
      chart.addEventListener("focusin",ev=>{keyboard=pick(ev.target);show(keyboard);});
      chart.addEventListener("focusout",ev=>{keyboard=pick(ev.relatedTarget);show(keyboard||pointer);});
      // Native disclosure supports mouse, touch, Enter and Space without any query.
      chart.addEventListener("click",ev=>{if(pick(ev.target)?.matches("summary")) hide();});
      function dismissOnEscape(ev) {
        if(ev.key!=="Escape") return;
        const details=chart.contains(ev.target) ? pick(ev.target)?.closest("details") : null;
        if (!active && !details?.open) return;
        if(details) details.open=false;
        hide();
      }
      // Hover can be active while keyboard focus is elsewhere.
      document.addEventListener("keydown",dismissOnEscape);
      const reposition=()=>{const previous=active;if(previous){hide();show(previous);}};
      window.addEventListener("resize",reposition);
      chart.addEventListener("scroll",reposition,true);
      kit.track(chart,()=>{
        document.removeEventListener("keydown",dismissOnEscape);
        window.removeEventListener("resize",reposition);
      });
    }

    function paintPage() {
      const host = q("[data-skm-page]", root);
      if (!host) return;
      host.innerHTML = pageHTML();
      bindCallInspection(host);
      const active = q("[data-skm-topbar] [aria-selected=true]", root);
      if (active && !active.contains(document.activeElement)) {
        // 仅在导航后把焦点交给页面标题，避免打断正在输入的搜索框。
        if (state.focusPage) {
          state.focusPage = false;
          const title = q(".skm-page-title", host);
          if (title) { title.tabIndex = -1; title.focus({ preventScroll: true }); }
        }
      }
    }

    function paint() {
      paintTop();
      paintPage();
    }

    async function loadOverview(force) {
      try {
        const d = await api("GET", "/overview");
        if (signal?.aborted) return;
        state.overview = d;
        state.agents = d.agents || [];
        state.tags = d.tags || [];
        state.activity = d.activity || [];
        state.scan = d.scan || null;
        state.error = "";
      } catch (err) {
        if (signal?.aborted) return;
        state.error = err.message || "读取概览失败";
      }
    }

    async function loadSettings() {
      try {
        state.settings = await api("GET", "/settings");
      } catch (err) {
        if (!signal?.aborted) state.settings = null;
      }
    }

    let updateCheck;
    function checkSkillUpdates(force = false) {
      if (updateCheck) return force ? updateCheck.then(() => checkSkillUpdates(true)) : updateCheck;
      updateCheck = api("POST", "/updates", {force}).then(async response => {
        if (signal?.aborted || !root.isConnected) return;
        if (force) {
          const changed = response.items.filter(item => ["behind","diverged"].includes(item.status)).length;
          const unavailable = response.items.filter(item => item.status === "unavailable").length;
          notify(response.items.length ? `已检查 ${response.items.length} 项技能，${changed} 项的来源有更新${unavailable ? `，${unavailable} 项无法核对` : ""}` : "暂无带来源版本的 GitHub 技能");
        }
        if (response.items.length) {
          for (const item of state.library.items) {
            const match = response.items.find(update => update.id === item.id);
            if (match) item.upstream = match;
          }
          if (state.detail && response.items.some(item => item.id === state.detail.id)) await reloadDetail(state.detail.id);
          paintLibraryResults();
        }
      }).catch(error => {
        if (force && !signal?.aborted) notify(error.message || "检查更新失败", "error");
      }).finally(() => { updateCheck = null; });
      return updateCheck;
    }
    let libraryRequest = 0, loadedQuery = "";
    async function loadLibrary() {
      clearTimeout(state.searchTimer);
      const ticket = ++libraryRequest;
      const l = state.library;
      const params = new URLSearchParams({limit:"100"});
      if (l.q) params.set("q", l.q);
      if (l.category) params.set("category", l.category);
      if (l.agent) params.set("agent", l.agent);
      const scope = params.toString();
      if (scope !== loadedQuery) l.loaded = false;
      l.loading = true;
      l.error = "";
      paintLibraryResults();
      try {
        const first = await api("GET", "/library?" + params);
        if (signal?.aborted || ticket !== libraryRequest) return;
        const items = [...(first.items || [])];
        const seen = new Set(items.map(item => item.id));
        for (let offset = items.length; offset && offset < first.total;) {
          params.set("offset", String(offset));
          const result = await api("GET", "/library?" + params);
          if (signal?.aborted || ticket !== libraryRequest) return;
          const batch = result.items || [];
          if (!batch.length) throw Error("技能列表已变化，请刷新后重试");
          for (const item of batch) {
            if (!seen.has(item.id)) { items.push(item); seen.add(item.id); }
          }
          offset += batch.length;
        }
        if (first.total != null && items.length !== first.total) throw Error("技能列表已变化，请刷新后重试");
        l.items = items;
        l.total = first.total ?? items.length;
        l.loaded = true;
        loadedQuery = scope;
        if (l.offset >= libraryFiltered().length) l.offset = 0;
      } catch (err) {
        if (signal?.aborted || ticket !== libraryRequest) return;
        l.error = err.message || "读取技能库失败";
        // Only replace the last successful result when every page has arrived.
      } finally {
        if (!signal?.aborted && ticket === libraryRequest) {
          l.loading = false;
          paintLibraryResults();
        }
      }
    }

    function paintLibraryResults() {
      const host = q("[data-lib-results]", root);
      if (!host) return;
      host.innerHTML = libraryResultsHTML();
      const total = q("[data-lib-total]", root);
      if (total) total.textContent = nf(state.library.total);
      const badge = q(".skm-page-title .skm-badge", root);
      if (badge && state.view !== "settings") badge.textContent = state.library.loading ? "…" : nf(libraryFiltered().length);
      host.setAttribute("aria-busy", String(state.library.loading));
    }

    async function go(view) {
      if (state.view !== view) closeSheet(true);
      state.view = view;
      state.error = "";
      state.focusPage = true;
      paintTop();
      paintPage();
      if (view === "calls") { await loadCalls(); return; }
      if (!state.overview) { await loadOverview(); paint(); }
      if (view === "settings" && !state.settings) { await loadSettings(); paintPage(); }
      if (state.view === view && view !== "settings" && !state.library.loaded) await loadLibrary();
      paintTop();
    }

    function notify(msg, kind) { U().notify(msg, { kind: kind || "success" }); }

    async function refreshAll() {
      if(state.view==="calls") return loadCalls();
      await Promise.all([loadOverview(true), loadSettings()]);
      state.library.loaded = false;
      paint();
      if (state.view !== "settings" && state.view !== "calls") await loadLibrary();
      notify("数据已刷新");
    }

    async function scanLibrary(button) {
      if (button) { button.disabled = true; }
      try {
        const task = await U().request("POST", "/api/skills/scan", {}, { signal });
        await U().job(task, { signal });
        await loadOverview(true);
        state.library.loaded = false;
        state.library.offset = 0;
        paint();
        if (state.view !== "settings" && state.view !== "calls") await loadLibrary();
        notify("只读索引已更新", "success");
      } catch (err) {
        if (!signal?.aborted) notify(err.message || "扫描失败", "error");
      } finally {
        if (button?.isConnected) button.disabled = false;
      }
    }

    function dialogForm(fields) {
      return `<form class="skm-form" data-form>${fields.map((f) => f.type === "checkbox"
        ? `<label class="skm-check"><input type="checkbox" name="${esc(f.name)}" ${f.checked ? "checked" : ""}><span>${esc(f.label)}</span></label>`
        : `<label class="skm-field"><span>${esc(f.label)}</span>${f.multiline
          ? `<textarea class="skm-input" name="${esc(f.name)}" rows="3" maxlength="${f.max || 320}" placeholder="${esc(f.placeholder || "")}">${esc(f.value || "")}</textarea>`
          : `<input class="skm-input" type="text" name="${esc(f.name)}" value="${esc(f.value || "")}" maxlength="${f.max || 200}" placeholder="${esc(f.placeholder || "")}" autocomplete="off" spellcheck="false">`}</label>`).join("")}${fields.note ? `<p class="skm-inline-note">${esc(fields.note)}</p>` : ""}</form>`;
    }

    function openAgentEditor(agent) {
      const isNew = !agent;
      const a = agent || { id: "", name: "", globalPath: "", projectRelative: "", enabled: true, origin: "custom" };
      const body = `<div class="skm-dialog">
        ${dialogForm([
          { name: "id", label: "Agent 标识（字母、数字、_ . -）", value: a.id, max: 48 },
          { name: "name", label: "显示名称", value: a.name, max: 60 },
          { name: "path", label: "全局技能目录（本机绝对路径）", value: a.globalPath || "", max: 400 },
          { name: "projectRelative", label: "项目相对目录（可选）", value: a.projectRelative || "", max: 200 },
          { type: "checkbox", name: "enabled", label: "启用此 Agent", checked: a.enabled !== false },
        ])}
        <p class="skm-inline-note">只读取这个目录，不会创建、改写或执行目录中的任何内容。</p>
        <div class="skm-dialog-actions"><button class="skm-btn skm-btn-secondary" data-dlg-cancel>取消</button><button class="skm-btn skm-btn-primary" data-dlg-save>${isNew ? "添加 Agent" : "保存"}</button></div>
      </div>`;
      const dlg = U().dialog(isNew ? "添加自定义 Agent" : "编辑 Agent 目录", body);
      q("[data-dlg-cancel]", dlg.body).onclick = () => dlg.close(true);
      q("[data-dlg-save]", dlg.body).onclick = async () => {
        const form = q("[data-form]", dlg.body);
        const data = Object.fromEntries(new FormData(form).entries());
        const payload = { id: String(data.id || "").trim(), name: String(data.name || "").trim(), path: String(data.path || "").trim(), projectRelative: String(data.projectRelative || "").trim(), enabled: !!form.querySelector('[name="enabled"]').checked };
        if (!payload.id || !payload.name) return notify("请填写 Agent 标识与名称", "error");
        if (!/^[A-Za-z0-9_.-]{1,48}$/.test(payload.id)) return notify("Agent 标识只能包含字母、数字、_ . -", "error");
        if (payload.path && !/^[A-Za-z]:[\\/]|^\//.test(payload.path)) return notify("请填写本机绝对路径", "error");
        try {
          await api("POST", "/agents", payload);
          dlg.close(true);
          await loadOverview(true);
          paint();
          notify(isNew ? "已添加 Agent" : "Agent 目录已保存");
        } catch (err) { notify(err.message || "保存失败", "error"); }
      };
    }

    function confirmDialog(title, message, onConfirm, confirmLabel) {
      const body = `<div class="skm-dialog"><p class="skm-confirm-text">${esc(message)}</p><div class="skm-dialog-actions"><button class="skm-btn skm-btn-secondary" data-dlg-cancel>取消</button><button class="skm-btn skm-btn-danger" data-dlg-save>${esc(confirmLabel || "确认")}</button></div></div>`;
      const dlg = U().dialog(title, body);
      q("[data-dlg-cancel]", dlg.body).onclick = () => dlg.close(true);
      q("[data-dlg-save]", dlg.body).onclick = async () => {
        try { await onConfirm(); dlg.close(true); } catch (err) { notify(err.message || "操作失败", "error"); }
      };
    }

    function editPresentation(id) {
      const d = state.detail;
      if (!d) return;
      const body = `<div class="skm-dialog">
        <p class="skm-inline-note">中文展示来自本地词目或当前 Profile 覆盖，不会修改 SKILL.md，也不会上传正文。标题与简介都必须包含中文。</p>
        ${dialogForm([
          { name: "title", label: "中文名称（最多 80 字）", value: zhName(d), max: 80 },
          { name: "description", label: "中文简介（最多 320 字）", value: zhDescription(d), max: 320, multiline: true },
        ])}
        <div class="skm-dialog-actions"><button class="skm-btn skm-btn-ghost" data-dlg-clear>清除覆盖</button><button class="skm-btn skm-btn-secondary" data-dlg-cancel>取消</button><button class="skm-btn skm-btn-primary" data-dlg-save>保存到当前 Profile</button></div>
      </div>`;
      const dlg = U().dialog("编辑中文展示", body);
      q("[data-dlg-cancel]", dlg.body).onclick = () => dlg.close(true);
      q("[data-dlg-clear]", dlg.body).onclick = async () => {
        try {
          await api("POST", "/presentation", { id, title: "清除中文展示", description: "清除当前 Profile 中的中文覆盖", clear: true });
          dlg.close(true);
          await reloadDetail(id);
          notify("已清除中文覆盖");
        } catch (err) { notify(err.message || "清除失败", "error"); }
      };
      q("[data-dlg-save]", dlg.body).onclick = async () => {
        const form = q("[data-form]", dlg.body);
        const title = String(q('[name="title"]', form).value || "").trim();
        const description = String(q('[name="description"]', form).value || "").trim();
        if (!title || !/[\u3400-\u9fff]/.test(title)) return notify("中文名称必须包含中文", "error");
        if (!description || !/[\u3400-\u9fff]/.test(description)) return notify("中文简介必须包含中文", "error");
        try {
          const d2 = await api("POST", "/presentation", { id, title, description });
          dlg.close(true);
          state.detail = d2;
          const bodyHost = q("[data-sheet-body]", root);
          if (bodyHost) {
            bodyHost.innerHTML = docSection(d2);
            const md = q("[data-doc-md]", bodyHost);
            if (md) U().markdown(md, stripFrontmatter(d2.content || ""));
          }
          notify("中文展示已保存");
        } catch (err) { notify(err.message || "保存失败", "error"); }
      };
    }

    async function reloadDetail(id) {
      const d = await api("GET", "/skill?id=" + encodeURIComponent(id));
      if (signal?.aborted || state.detail?.id !== id) return;
      state.detail = d;
      const host = q("[data-sheet-body]", root);
      if (host) {
        host.innerHTML = docSection(d);
        const md = q("[data-doc-md]", host);
        if (md) U().markdown(md, stripFrontmatter(d.content || ""));
      }
    }

    async function deployAction(skillId, agentId, deploy) {
      try {
        const payload = { skillId, agentId };
        if (deploy) payload.mode = state.settings?.defaultMode || "symlink";
        await api("POST", deploy ? "/deploy" : "/undeploy", payload);
        notify(deploy ? "已放入 Agent 目录" : "已从 Agent 移除");
        await reloadDetail(skillId);
        await loadOverview(true);
        paintTop();
      } catch (err) { notify(err.message || "操作失败", "error"); }
    }

    function bindEvents(app) {
      app.addEventListener("click", async (ev) => {
        const card = ev.target.closest("[data-open-skill]");
        if (card && app.contains(card)) { await openSheet(card.dataset.openSkill); return; }
        const target = ev.target.closest("[data-act]");
        if (!target || !app.contains(target)) return;
        const act = target.dataset.act;
        if (act === "calls-source" && Object.hasOwn(callSources,target.dataset.source)) {
          if (target.dataset.source!==calls.source) return loadCalls(calls.days,"",target.dataset.source);
          return;
        }
        if (act === "calls-days") return loadCalls(Number(target.dataset.days),"");
        if (act === "calls-day") return loadCalls(calls.days,target.dataset.cell===calls.day?"":target.dataset.cell);
        if (act === "calls-clear") return loadCalls(calls.days,"");
        if (act === "calls-retry") return loadCalls();
        if (act === "nav") { closeSheet(true); await go(target.dataset.view); return; }
        if (act === "library-agent") {
          const id = target.dataset.agent;
          if (id === state.library.agent) return;
          state.library.agent = id;
          state.library.offset = 0;
          app.querySelectorAll("[data-act=library-agent]").forEach(button =>
            button.setAttribute("aria-pressed", String(button.dataset.agent === id)));
          await loadLibrary();
          return;
        }
        if (act === "lib-category") { state.library.category = target.dataset.category; state.library.offset = 0; await loadLibrary(); paintPage(); q(`[data-act=lib-category][data-category="${CSS.escape(state.library.category)}"]`,root)?.focus({preventScroll:true}); return; }
        if (act === "lib-view") {
          state.library.view = target.dataset.view === "list" ? "list" : "grid";
          qa('[data-act="lib-view"]',root).forEach(button=>{
            const active=button.dataset.view===state.library.view;
            button.classList.toggle("is-active",active);
            button.setAttribute("aria-pressed",String(active));
          });
          paintLibraryResults();
          return;
        }
        if (act === "lib-page") {
          const dir = Number(target.dataset.dir || 0);
          const max = Math.max(1, Math.ceil(libraryFiltered().length / state.library.limit));
          const page = Math.min(max, Math.max(1, Math.floor(state.library.offset / state.library.limit) + 1 + dir));
          state.library.offset = (page - 1) * state.library.limit;
          paintLibraryResults();
          q("[data-lib-results]", root)?.scrollIntoView({ block: "nearest" });
          return;
        }
        if (act === "clear-filters") {
          Object.assign(state.library, { q: "", agent: "", category: "", attention: "", offset: 0 });
          await loadLibrary();
          paintPage();
          return;
        }
        if (act === "refresh") { await refreshAll(); return; }
        if (act === "check-updates") { target.disabled = true; try { await checkSkillUpdates(true); } finally { target.disabled = false; } return; }
        if (act === "scan") { await scanLibrary(target); return; }
        if (act === "new-agent") { openAgentEditor(null); return; }
        if (act === "edit-agent") { openAgentEditor(state.agents.find((a) => a.id === target.dataset.id)); return; }
        if (act === "agent-toggle") {
          const a = state.agents.find((x) => x.id === target.dataset.id);
          if (!a) return;
          target.disabled = true;
          try {
            const d = await api("POST", "/agents", { id: a.id, enabled: !a.enabled });
            state.agents = d.items || state.agents;
            if (state.overview) state.overview.agents = state.agents;
            paint();
            notify(!a.enabled ? "Agent 已启用" : "Agent 已停用");
          } catch (err) { notify(err.message || "操作失败", "error"); target.disabled = false; }
          return;
        }
        if (act === "agent-restore") {
          const id = target.dataset.id;
          confirmDialog("恢复默认目录", `确定将「${agentName(id)}」的全局目录恢复为默认路径吗？`, async () => {
            await api("POST", "/agents", { id, restore: true });
            await loadOverview(true);
            paint();
            notify("已恢复默认目录");
          }, "恢复默认");
          return;
        }
        if (act === "agent-delete") {
          const id = target.dataset.id;
          confirmDialog("移除自定义 Agent", `确定移除「${agentName(id)}」吗？只会移除登记，不会删除本机目录。`, async () => {
            await api("POST", "/agents", { id, delete: true });
            await loadOverview(true);
            await go("settings");
            notify("已移除 Agent");
          }, "移除");
          return;
        }
        if (act === "edit-library") {
          const current = state.settings?.libraryRoot || state.overview?.library?.root || "";
          const body = `<div class="skm-dialog"><p class="skm-inline-note">中央技能库路径必须是本机绝对路径。修改后不会移动或删除已有文件。</p>${dialogForm([{ name: "root", label: "中央技能库绝对路径", value: current, max: 400 }])}<div class="skm-dialog-actions"><button class="skm-btn skm-btn-secondary" data-dlg-cancel>取消</button><button class="skm-btn skm-btn-primary" data-dlg-save>保存</button></div></div>`;
          const dlg = U().dialog("更改中央技能库目录", body);
          q("[data-dlg-cancel]", dlg.body).onclick = () => dlg.close(true);
          q("[data-dlg-save]", dlg.body).onclick = async () => {
            const dir = String(q('[name="root"]', dlg.body).value || "").trim();
            if (!dir || !/^[A-Za-z]:[\\/]|^\//.test(dir)) return notify("请填写本机绝对路径", "error");
            try {
              await api("POST", "/settings", { libraryRoot: dir });
              dlg.close(true);
              await Promise.all([loadOverview(true), loadSettings()]);
              paint();
              notify("中央技能库路径已保存");
            } catch (err) { notify(err.message || "保存失败", "error"); }
          };
          return;
        }
        if (act === "set-mode") {
          try {
            await api("POST", "/settings", { defaultMode: target.dataset.mode });
            await loadSettings();
            paintPage();
            notify("默认同步方式已更新");
          } catch (err) { notify(err.message || "保存失败", "error"); }
          return;
        }
        if (act === "open-skill") { await openSheet(target.dataset.openSkill); return; }
        if (act === "close-sheet") { closeSheet(); return; }
        if (act === "copy" || act === "open-dir") {
          const value = target.dataset.copy || target.dataset.path || "";
          if (!value) return;
          try { await navigator.clipboard.writeText(value); notify("路径已复制"); }
          catch { notify("无法访问剪贴板", "error"); }
          return;
        }
        if (act === "deploy") { await deployAction(target.dataset.skill, target.dataset.agent, true); return; }
        if (act === "undeploy") { await deployAction(target.dataset.skill, target.dataset.agent, false); return; }
        if (act === "toggle-meta") {
          const expanded = target.getAttribute("aria-expanded") === "true";
          target.setAttribute("aria-expanded", expanded ? "false" : "true");
          const card = q("[data-meta]", target.parentElement);
          if (card) card.hidden = expanded;
          return;
        }
        if (act === "edit-zh") { editPresentation(state.detail?.id); return; }
        if (act === "retry") { await refreshAll(); return; }
      });

      app.addEventListener("change", ev => {
        if (!ev.target.matches("[data-skill-attention]")) return;
        state.library.attention = ev.target.value;
        state.library.offset = 0;
        paintLibraryResults();
      });
      app.addEventListener("input", (ev) => {
        const input = ev.target.closest("[data-lib-search]");
        if (!input) return;
        ++libraryRequest; // Invalidate in-flight responses during the search debounce as well.
        state.library.q = input.value;
        state.library.offset = 0;
        clearTimeout(state.searchTimer);
        state.searchTimer = setTimeout(() => loadLibrary(), 220);
      });

      app.addEventListener("keydown", async (ev) => {
        const card = ev.target.closest?.("[data-open-skill]");
        if (card && (ev.key === "Enter" || ev.key === " ")) {
          ev.preventDefault();
          await openSheet(card.dataset.openSkill);
          return;
        }
        const sheet = q("[data-skm-sheet]", root);
        if (sheet && !sheet.hidden) {
          if (ev.key === "Escape") { ev.preventDefault(); closeSheet(); return; }
          if (ev.key === "Tab") {
            const focusables = [...sheet.querySelectorAll("button, [href], input, textarea, [tabindex]:not([tabindex='-1'])")].filter((el) => !el.disabled && el.offsetParent !== null);
            if (!focusables.length) return;
            const first = focusables[0], last = focusables[focusables.length - 1];
            if (ev.shiftKey && document.activeElement === first) { ev.preventDefault(); last.focus(); }
            else if (!ev.shiftKey && document.activeElement === last) { ev.preventDefault(); first.focus(); }
          }
        }
      });
    }

    function injectCss() {
      if (document.querySelector("link[data-skill-manager-css]")) return;
      const link = document.createElement("link");
      link.rel = "stylesheet";
      link.href = "/skill-manager.css";
      link.dataset.skillManagerCss = "1";
      document.head.append(link);
    }

    injectCss();
    root.classList.add("wb-fixed-layout");
    root.innerHTML = `<div class="skm-app skm-catalog" data-skm>
      <header class="skm-topbar" data-skm-topbar aria-label="技能管理导航"></header>
      <div class="skm-main" data-skm-main><div class="skm-main-scroll"><div data-skm-page></div></div></div>
      <div class="skm-sheet" data-skm-sheet hidden></div>
      <div class="skm-live" aria-live="polite"></div>
    </div>`;
    const app = q("[data-skm]", root);
    const sheet = q("[data-skm-sheet]", root);
    sheet.innerHTML = sheetHTML();
    bindEvents(app);
    delete root._wbUnsaved;
    const priorDispose = root._wbDispose;
    root._wbDispose = () => {
      clearTimeout(state.searchTimer);
      try { priorDispose?.(); } catch {}
    };
    paint();
    await Promise.all([loadOverview(), loadSettings()]);
    if (signal?.aborted || !root.isConnected) return;
    if ((state.overview?.libraryTotal || 0) > 0) await loadLibrary();
    paint();
    if (state.view !== "settings" && !state.library.loaded) await loadLibrary();
    if (!signal?.aborted) void checkSkillUpdates();
  }

  window.LibraryViews = { ...(window.LibraryViews || {}), skills };
})();
