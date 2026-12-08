import "./help";
import "./usage-dashboard.css";
import "./current-prices-host";
import "./taskbar-settings-host";
import "./settings-autosave";
import "./startup";

import "./motion";
import "./brand";
import "./surfaces";
import "./overlay";
import "./updates";
import "./resources";
import { Icon } from "./papilot-settings-icons";
import { CloudUsage } from "./cloud-usage";
import React, { useLayoutEffect, useState, useSyncExternalStore } from "react";
import { createRoot } from "react-dom/client";
import { installRuntime } from "virtual:lingxi-runtime";
import { disposePapilotSettings, mountPapilotSelects, mountPapilotThemeModes, renderPapilotSettings } from "./papilot-settings";
import type { ProfileSession, RuntimeInfo } from "../../src/shared/contracts";

Object.assign(window, { WorkbenchPapilotSettings: { render: renderPapilotSettings, dispose: disposePapilotSettings, mountThemeModes: mountPapilotThemeModes, mountSelects: mountPapilotSelects } });

interface Runtime {
  render(): void;
  refresh(): Promise<unknown>;
  getUser(): ProfileSession["user"];
}
declare global {
  interface Window {
    workbenchRuntime?: RuntimeInfo;
    workbenchDesktop?: { applicationReady?: () => Promise<void> };
    lingxiRuntime?: Runtime;
    workbenchAppearance?: {
      setTheme: (value: string, origin?: Event) => void;
      commitTheme: (value: string, origin?: Event) => Promise<void>;
    };
    workbenchNotify?: (message: string) => void;
  }
}
const routes = [
  ["overview", "总览", "layers"],
  ["projects", "项目与待办", "calendar"],


  ["finance", "记账", "book"],
  ["usage", "用量监测", "chart"],
  ["prompts", "提示词管理", "paper"],
  ["skills", "技能管理", "library"],
] as const;
const subscribe = (notify: () => void) => {
  window.addEventListener("hashchange", notify);
  return () => window.removeEventListener("hashchange", notify);
};
const readRoute = () =>
  location.hash.replace(/^#\//, "").split("/")[0] || "overview";
const readHash = () => location.hash || "#/overview";

/* Each page owns a stable host for the existing chart/editor/interaction adapters.
 * React controls application navigation; adapters preserve focus and DOM state. */
function Page({ route, ready }: { route: string; ready: boolean }) {
  const hash = useSyncExternalStore(subscribe, readHash);
  useLayoutEffect(() => {
    if (ready) {
      window.lingxiRuntime?.render();
      const presented=(window as any).WorkbenchStartup.finish();
      if (
        window.workbenchRuntime?.version === __LINGXI_VERSION__ &&
        (window.lingxiRuntime?.getUser() ||
          document.getElementById("profile-create-form"))
      )
        void presented.then(()=>window.workbenchDesktop?.applicationReady?.()).catch(() => {});
    }
  }, [route, hash, ready]);
  return null;
}
function OverviewPage({ ready }: { ready: boolean }) {
  return <Page route="overview" ready={ready} />;
}
function ProjectsPage({ ready }: { ready: boolean }) {
  return <Page route="projects" ready={ready} />;
}
function FinancePage({ ready }: { ready: boolean }) {
  return <Page route="finance" ready={ready} />;
}
function UsagePage({ ready }: { ready: boolean }) {
  return <Page route="usage" ready={ready} />;
}
function PromptsPage({ ready }: { ready: boolean }) {
  return <Page route="prompts" ready={ready} />;
}
function SkillsPage({ ready }: { ready: boolean }) {
  return <Page route="skills" ready={ready} />;
}
function SettingsPage({ ready }: { ready: boolean }) {
  return <Page route="settings" ready={ready} />;
}
const pages: Record<string, React.ComponentType<{ ready: boolean }>> = {
  overview: OverviewPage,
  projects: ProjectsPage,
  finance: FinancePage,
  usage: UsagePage,
  prompts: PromptsPage,
  skills: SkillsPage,
  settings: SettingsPage,
};

function Menus() {
  const action = (value: string, event: React.MouseEvent) => {
    if (value === "search") (window as any).WorkbenchCommands?.open();
    if (value === "sidebar") document.getElementById("sidebar-toggle")?.click();
    if (value === "theme")
      window.workbenchAppearance?.commitTheme(
        document.documentElement.dataset.theme === "dark" ? "light" : "dark",
        event.nativeEvent,
      );
    if (value === "zoom-reset") {
      (window as any).WorkbenchPageZoom?.set(100);
    }
    event.currentTarget.closest("details")?.removeAttribute("open");
  };
  return (
    <div className="workbench-menubar">
      <details name="lingxi-title-menu" className="workbench-menu-compact">
        <summary aria-label="应用菜单">菜单</summary>
        <div className="workbench-menu">
          <strong>文件</strong><a href="#/prompts">提示词库</a><a href="#/settings/data">数据与备份</a>
          <strong>编辑</strong><button onClick={(e)=>action('search',e)}>搜索与跳转</button>
          <strong>视图</strong><button onClick={(e)=>action('sidebar',e)}>收起 / 展开侧边栏</button><button onClick={(e)=>action('theme',e)}>切换主题</button><button onClick={(e)=>action('zoom-reset',e)}>实际大小</button>
          <strong>帮助</strong><a href="#/settings/shortcuts">快捷键</a><button type="button" data-resource-manager>资源管理器</button><a href="preview.html">设计预览</a><a href="git-timeline.html">Git 时间轴</a><a href="architecture.html">技术架构</a>
        </div>
      </details>
      <details name="lingxi-title-menu">
        <summary>文件</summary>
        <div className="workbench-menu">
          <a href="#/prompts">提示词库</a>
          <a href="#/settings/data">导入 / 导出 / 备份</a>
        </div>
      </details>
      <details name="lingxi-title-menu">
        <summary>编辑</summary>
        <div className="workbench-menu">
          <button data-menu="search" onClick={(e) => action("search", e)}>
            搜索与跳转
          </button>
          <a href="#/skills">本地技能</a>
        </div>
      </details>
      <details name="lingxi-title-menu">
        <summary>视图</summary>
        <div className="workbench-menu">
          <button onClick={(e) => action("sidebar", e)}>
            收起 / 展开侧边栏
          </button>
          <button onClick={(e) => action("theme", e)}>切换主题</button>
          <button onClick={(e) => action("zoom-reset", e)}>实际大小</button>
          <a href="#/settings/appearance">界面设置</a>
          <a href="account-sync.html">账号与同步</a>
        </div>
      </details>
      <details name="lingxi-title-menu">
        <summary>帮助</summary>
        <div className="workbench-menu">
          <a href="#/settings/shortcuts">快捷键</a>
          <button type="button" data-resource-manager>资源管理器</button><a href="preview.html">设计预览</a><a href="git-timeline.html">Git 时间轴</a><a href="architecture.html">技术架构</a>
        </div>
      </details>
    </div>
  );
}
function App() {
  const route = useSyncExternalStore(subscribe, readRoute),
    [ready, setReady] = useState(false),
    [startupError, setStartupError] = useState(""),
    PageView = pages[route] || OverviewPage;
  useLayoutEffect(() => {
    let alive = true;
    (async () => {
      const response = await fetch("/api/cloud/status");
      if (!response.ok || !(await response.json()).connected) {
        location.replace("account-sync.html?startup=1");
        return new Promise<Runtime>(() => {});
      }
      const verified = await fetch("/api/cloud/verify");
      if (!verified.ok) {
        location.replace("account-sync.html?startup=1");
        return new Promise<Runtime>(() => {});
      }
      return installRuntime();
    })()
      .then((runtime) => {
        window.lingxiRuntime = runtime;
        if (alive) setReady(true);
      })
      .catch((error) => {
        if (!alive) return;
        setStartupError(error.message);
        void Promise.resolve((window as any).WorkbenchStartup?.finish()).then(() => window.workbenchDesktop?.applicationReady?.());
      });
    const closeMenus = (event: MouseEvent) => {
      const target=event.target instanceof Element?event.target:null;
      const summary=target?.closest('.workbench-menubar summary');
      const active=summary?.closest('details');
      document.querySelectorAll<HTMLDetailsElement>('.workbench-menubar details[open]').forEach(menu=>{if(menu!==active)menu.open=false;});
    };
    const escapeMenus=(event:KeyboardEvent)=>{if(event.key!=='Escape')return;const menu=document.querySelector<HTMLDetailsElement>('.workbench-menubar details[open]');if(!menu)return;event.preventDefault();menu.open=false;menu.querySelector<HTMLElement>('summary')?.focus();};
    const placeMenu=(event:Event)=>{const menu=event.target;if(!(menu instanceof HTMLDetailsElement)||!menu.open||!menu.closest('.workbench-menubar'))return;document.querySelectorAll<HTMLDetailsElement>('.workbench-menubar details[open]').forEach(other=>{if(other!==menu)other.open=false;});const panel=menu.querySelector<HTMLElement>('.workbench-menu');if(!panel)return;panel.style.removeProperty('translate');const rect=panel.getBoundingClientRect();if(rect.right>innerWidth-8)panel.style.translate=Math.min(0,innerWidth-8-rect.right)+'px 0';};
    document.addEventListener('click',closeMenus);
    document.addEventListener('keydown',escapeMenus);
    document.addEventListener('toggle',placeMenu,true);
    return () => {
      alive = false;
      document.removeEventListener("click", closeMenus);
      document.removeEventListener("keydown", escapeMenus);
      document.removeEventListener("toggle", placeMenu, true);
    };
  }, []);
  if (!ready) return <main id="main" className="wb-starting">
    <p role={startupError ? "alert" : "status"}>{startupError ? "启动失败：" + startupError : "正在验证账号…"}</p>
    {startupError && <a href="account-sync.html?startup=1">返回账号入口</a>}
  </main>;
  return (
    <div id="app" className="layout">
      <header className="shell-bar">
        <div className="shell-heading">
          <button
            id="sidebar-toggle"
            type="button"
            aria-label="收起侧边栏"
            aria-expanded="true"
            title="收起侧边栏"
          >
            ☰
          </button>
          <span className="shell-label">
            个人工作空间 <span className="shell-divider">/</span>{" "}
            <span id="shell-page">总览</span>
          </span>
        </div>
        <Menus />
        <button
          id="theme-toggle"
          className="theme-toggle"
          type="button"
          aria-pressed="false"
          onClick={(event) => window.workbenchAppearance?.commitTheme(
            document.documentElement.dataset.theme === "dark" ? "light" : "dark",
            event.nativeEvent,
          )}
        >
          <span className="theme-symbol" aria-hidden="true">
            ◐
          </span>
          <span id="theme-label">深色模式</span>
        </button>
      </header>
      <aside className="side">
        <button
          className="brand workbench-brand"
          id="workbench-brand"
          type="button"
          aria-label="灵犀工作坊，收起侧边栏"
          aria-expanded="true"
          title="收起侧边栏 · Ctrl+B"
        >
          <span className="brand-knot" aria-hidden="true">
            <img
              className="brand-knot-light"
              src="assets/lingxi-logo.svg"
              alt=""
            />
            <img
              className="brand-knot-dark"
              src="assets/lingxi-logo.svg"
              alt=""
            />
          </span>
          <span className="brand-name" aria-hidden="true">
            <span>灵犀</span>
            <span className="brand-suffix">工作坊</span>
          </span>
        </button>
        <div className="hello" id="side-hello">
          专注今天
        </div>
        <nav id="nav">
          {routes.map(([view, label, icon]) => (
            <a
              id={
                ["usage", "prompts", "skills"].includes(view)
                  ? view + "-nav"
                  : undefined
              }
              href={"#/" + view}
              data-view={view}
              className={"nav-item" + (route === view ? " on active" : "")}
              key={view}
            >
              <Icon name={icon} size={20}/>
              <span className="nav-label">{label}</span>
            </a>
          ))}
        </nav>
        <div className="side-foot">
          <a className="nav-item" href="account-sync.html"><Icon name="user" size={20}/><span className="nav-label">账号与同步</span></a>
          <button
            id="control-profile"
            className="profile-trigger"
            type="button"
            aria-label="个人资料与设置"
          />
          <span className="footer-status" hidden />
        </div>
      </aside>
      <div className="main-shell">
        <main id="main" hidden={route === "usage"}>
          <PageView ready={ready} />
        </main>
        {ready && route === "usage" && <main><CloudUsage /></main>}
      </div>
      <div id="toast" className="toast" role="status" aria-live="polite" />
    </div>
  );
}
createRoot(document.getElementById("react-root")!).render(<App />);
