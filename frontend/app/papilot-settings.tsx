/* SettingsDialog shell from PapilotAI/papilot (MIT). See THIRD_PARTY_NOTICES.md. */
import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { Icon } from "./papilot-settings-icons";
import { ChipSelect } from "./papilot-chip-select";
import { presetPalette } from "../../src/shared/theme-presets";

interface SettingsEntry { page: string; label: string; icon: string; keywords: string }
interface SettingsFrame {
  groups: { label: string; entries: SettingsEntry[] }[];
  page: string;
  title: string;
  showIndex: boolean;
  english: boolean;
  goTo: (page: string) => void;
  close: () => void;
}

function SettingsDialog({ groups, page, title, showIndex, english, goTo, close }: SettingsFrame) {
  const section = useRef<HTMLElement>(null);
  const [showCategories, setShowCategories] = useState(showIndex);
  const [query, setQuery] = useState("");
  const t = (en: string, zh: string) => english ? en : zh;
  useLayoutEffect(() => { setShowCategories(showIndex); }, [page, showIndex]);
  useLayoutEffect(() => {
    const element = section.current!;
    element.querySelector(".settings-content")!.scrollTop = 0;
    const target = showCategories
      ? element.querySelector<HTMLElement>('.settings-category[aria-current="page"]') || element.querySelector<HTMLInputElement>('.settings-search input')
      : element.querySelector<HTMLElement>('#settings-title');
    if (target?.getClientRects().length) target.focus({ preventScroll: true });
  }, [page, showCategories]);
  function browseCategories() { setShowCategories(true); }
  function selectPage(next: string) {
    if (next === page) setShowCategories(false);
    goTo(next);
  }
  const search = query.trim().toLocaleLowerCase();
  const visibleGroups = groups.map(group => ({ ...group, entries: group.entries.filter(entry => `${group.label} ${entry.label} ${entry.keywords || ''}`.toLocaleLowerCase().includes(search)) })).filter(group => group.entries.length);
  return <section ref={section} className={'modal settings-dialog' + (showCategories ? ' settings-browse' : '')}>
    <button type="button" className="modal-close icon-button" aria-label={t('Close', '关闭设置中心')} onClick={close}><Icon name="close"/></button>
    <aside className="settings-sidebar">
      <h2 className="settings-sidebar-title">{t('Settings', '设置')}</h2>
      <label className="settings-search"><Icon name="search" size={17}/><input type="search" aria-label={t('Search settings', '搜索设置')} placeholder={t('Search settings', '搜索设置')} value={query} onChange={event => setQuery(event.target.value)}/></label>
      <nav className="settings-categories" aria-label={t('Settings categories', '设置分类')}>
        {visibleGroups.map(group => <section className="settings-category-group" key={group.label}>
          <h3>{group.label}</h3>
          {group.entries.map(entry => <button type="button" key={entry.label} className="settings-category" data-settings-page={entry.page} aria-current={entry.page === page ? 'page' : undefined} onClick={() => selectPage(entry.page)}>
            <Icon name={entry.icon} size={18}/><span>{entry.label}</span>
          </button>)}
        </section>)}
        {!visibleGroups.length && <p className="settings-search-empty">{t('No matching settings', '没有匹配的设置')}</p>}
      </nav>
      <div className="settings-sidebar-bottom">
        <footer className="settings-footer"><span>灵犀工作坊 · v{__LINGXI_VERSION__}</span><a href="https://github.com/Ceeyu-iooi/Lingxi-Workspace" target="_blank" rel="noopener noreferrer" aria-label={`GitHub · ${t('Opens in a new tab', '在新标签页打开')}`}><Icon name="github" size={16}/></a></footer>
      </div>
    </aside>
    <div className={`settings-content settings-content-${page}`}>
      <header className="settings-content-header">
        <button type="button" className="settings-back settings-mobile-back" onClick={browseCategories}><Icon name="chevronLeft" size={14}/>{t('Settings', '设置')}</button>
        <h2 id="settings-title" tabIndex={-1}>{title}</h2>
      </header>
      <div id="settings-panel" className="settings-page"/>
    </div>
  </section>;
}

const roots = new WeakMap<HTMLElement, Root>();
export function mountPapilotSelects(form: HTMLFormElement) {
  const controls = Array.from(form.querySelectorAll<HTMLSelectElement>("select[data-papilot-control]")).map(select => {
    const host = document.createElement("span");
    host.style.display = "contents";
    select.after(host);
    const root = createRoot(host);
    const label = select.getAttribute("aria-label") || select.labels?.[0]?.querySelector("span")?.textContent || "设置选项";
    const update = () => root.render(<ChipSelect label={label} value={select.value} disabled={select.disabled}
      options={Array.from(select.options, option => ({ value: option.value, label: option.text, disabled: option.disabled }))}
      onChange={value => {
        select.value = value;
        select.dispatchEvent(new Event("change", { bubbles: true }));
        update();
      }}/>);
    return { update, dispose: () => queueMicrotask(() => root.unmount()) };
  });
  return { update: () => controls.forEach(control => control.update()), dispose: () => controls.forEach(control => control.dispose()) };
}
type ColorMode = "light" | "dark";
function MiniWorkspace({ preset, mode }: { preset: string; mode: ColorMode }) {
  const palette = presetPalette(preset, mode);
  const style = {
    "--sidebar": palette.sidebar,
    "--accent": palette.accent,
    ...(mode === "dark" ? {
      "--bg": "#2c2c2c", "--canvas": "#1e1e1e", "--line": "#444", "--line-strong": "#4d4d4d", "--text-2": "#b3b3b3", "--text-3": "#8c8c8c",
    } : {
      "--bg": "#fff", "--canvas": "#f5f5f5", "--line": "#e6e6e6", "--line-strong": "#d9d9d9", "--text-2": "#5e5e5e", "--text-3": "#8f8f8f",
    }),
  } as CSSProperties;
  return <span className="appearance-mini" style={style}>
    <span className="appearance-mini-sidebar"><Icon name="paper" size={10}/><i/><i/><i/></span>
    <span className="appearance-mini-page"><b/><i/><i/><i/><em/><i/><i/></span>
    <span className="appearance-mini-chat"><b/><i/><i/><em/><i/><span/></span>
  </span>;
}

export function mountPapilotThemeModes(host: HTMLElement, current: string, preset: string) {
  const root = createRoot(host);
  roots.set(host, root);
  const modes = { system: ["system", "跟随系统", "monitor"], light: ["zai-light", "浅色", "sun"], dark: ["zai-dark", "深色", "moon"] } as const;
  flushSync(() => root.render(<div className="settings-row">
    <span className="settings-name" id="appearance-mode">模式</span>
    <div className="appearance-modes" role="radiogroup" aria-labelledby="appearance-mode">
      {(['system', 'light', 'dark'] as const).map(mode => <label className="appearance-mode" key={mode}>
        <input type="radio" name="appearanceTheme" value={modes[mode][0]} defaultChecked={current === modes[mode][0]}/>
        <span className={`appearance-preview appearance-preview-${mode}`} aria-hidden="true">
          <MiniWorkspace preset={preset} mode={mode === 'system' ? 'light' : mode}/>
          {mode === 'system' && <span className="appearance-preview-half"><MiniWorkspace preset={preset} mode="dark"/></span>}
        </span>
        <span className="appearance-mode-label"><Icon name={modes[mode][2]} size={13}/>{modes[mode][1]}</span>
      </label>)}
    </div>
  </div>));
}

export function renderPapilotSettings(host: HTMLElement, props: SettingsFrame) {
  let root = roots.get(host);
  if (!root) {
    host.replaceChildren();
    host.classList.add("papilot-settings-host");
    root = createRoot(host);
    roots.set(host, root);
  }
  flushSync(() => root!.render(<SettingsDialog {...props}/>));
  return host.querySelector<HTMLElement>("#settings-panel")!;
}

export function disposePapilotSettings(host: HTMLElement) {
  const root = roots.get(host);
  roots.delete(host);
  if (root) queueMicrotask(() => root.unmount());
}
