import { renderSessionSankey } from './usage-session-sankey';
import { helpButton } from './help';
import { modelBrand } from '../../src/shared/model-brand';
import { formatCount, formatRate, tokenCountTitle, type SessionUsageResult, type ProjectSession } from '../../src/shared/session-usage';
import { isNamedUserSession } from '../../src/shared/session-visibility';

type Group = NonNullable<SessionUsageResult['projects']>[number];
type Direction = 1 | -1;
const date = new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Shanghai' });
const collator = new Intl.Collator('zh-CN', {numeric: true});
const escape = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, c =>
  ({'&': '&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]!));
const batchSize = 50;

export function compareTable(a: unknown, b: unknown, direction: Direction, numeric = false) {
  if (a == null || b == null) return a == null ? (b == null ? 0 : 1) : -1;
  if (numeric && typeof a === "number" && typeof b === "number") return (a-b) * direction;
  if (numeric && /^\d+$/.test(String(a)) && /^\d+$/.test(String(b))) {
    const first = BigInt(String(a)), second = BigInt(String(b));
    return (first > second ? 1 : first < second ? -1 : 0) * direction;
  }
  return (numeric ? Number(a) - Number(b) : collator.compare(String(a), String(b))) * direction;
}

export function sortableHeaders(section: HTMLElement, labels: string[], column: number, direction: Direction) {
  const row = section.querySelector<HTMLTableRowElement>('thead tr')!;
  const signature = labels.join('|');
  if (row.dataset.labels !== signature) {
    row.innerHTML = labels.map((name, i) =>
      `<th scope="col"><button type="button" data-sort-col="${i}">${escape(name)} <span class="usage-sort-icon" aria-hidden="true"><svg viewBox="0 0 12 16"><path class="sort-up" d="m3 6 3-3 3 3"/><path class="sort-down" d="m3 10 3 3 3-3"/></svg></span></button></th>`
    ).join('');
    row.dataset.labels = signature;
  }
  Array.from(row.cells).forEach((th, i) => {
    const selected = i === column;
    th.setAttribute('aria-sort', selected ? (direction === 1 ? 'ascending' : 'descending') : 'none');
    th.querySelector('span')!.dataset.direction = selected ? (direction === 1 ? 'up' : 'down') : 'none';
    th.querySelector('button')!.setAttribute('aria-label', labels[i] + '，' + (selected ? (direction === 1 ? '升序' : '降序') : '点击排序'));
  });
}

export function sessionShell() {
  return `<section class="control-section usage-table-panel" data-usage-sessions hidden>
    <div class="section-title session-heading"><h3>会话<span class="usage-session-count"></span></h3><div class="session-view-actions">
      <div class="session-view-switch" role="radiogroup" aria-label="会话呈现形式" hidden>
        <button type="button" role="radio" aria-checked="true" data-view="table">手风琴表格</button>
        <button type="button" role="radio" aria-checked="false" tabindex="-1" data-view="flow">桑基图</button>
      </div><button class="session-fold" type="button" disabled>全部收起</button></div></div>
    <p data-session-status role="status"></p>
    <div class="control-table-wrap" tabindex="0" role="region" aria-label="按项目查看会话" hidden>
      <table class="control-table" aria-label="项目与会话用量"><thead><tr></tr></thead><tbody></tbody></table>
    </div>
    <div class="session-flow" aria-label="会话 Token 流向" hidden></div>
  </section>`;
}

type LoadModels = (row: ProjectSession, project: string, signal: AbortSignal) => Promise<ProjectSession['modelTotals']>;
const pendingTrees = new WeakMap<HTMLElement, () => void>();

export function cancelSessionDetails(section: HTMLElement) {
  pendingTrees.get(section)?.();
  pendingTrees.delete(section);
}

export function resetSessionTree(section: HTMLElement, message = '') {
  cancelSessionDetails(section);
  const tbody = section.querySelector('tbody')!;
  tbody.onclick = section.querySelector('thead')!.onclick = null;
  tbody.replaceChildren();
  const fold = section.querySelector<HTMLButtonElement>('.session-fold')!;
  fold.onclick = null;
  const switcher = section.querySelector<HTMLElement>('.session-view-switch')!;
  switcher.onclick = switcher.onkeydown = null;
  switcher.hidden = true;
  fold.hidden = false;
  const flow = section.querySelector<HTMLElement>('.session-flow')!;
  flow.hidden = true;
  flow.replaceChildren();
  fold.disabled = true;
  section.querySelector<HTMLElement>('.control-table-wrap')!.hidden = true;
  section.querySelector('.usage-session-count')!.textContent = '';
  section.querySelector('.wb-help')?.remove();
  section.querySelector('[data-session-status]')!.textContent = message;
}

function cells(row: Group | ProjectSession) {
  const time = row.lastAt ? Date.parse(row.lastAt) : NaN;
  const rate = row.cacheHitRate;
  const partial = rate != null && row.cacheCoverage != null && row.cacheCoverage < 1;
  const width = rate == null ? 0 : Math.max(0, Math.min(1,rate)) * 100;
  return `<td title="${escape(tokenCountTitle(row))}">${escape(formatCount(row.total))}</td>
    <td>${escape(formatCount(row.requests))}</td>
    <td><span class="session-rate">${rate != null ? `<i style="--hit:${width}%" aria-hidden="true"></i>` : ''}${partial ? '已知 ' : ''}${formatRate(rate)}</span></td>
    <td>${Number.isFinite(time) ? date.format(time) : '—'}</td>`;
}

function models(row: ProjectSession, parent: string) {
  const peak = row.modelTotals.reduce((high, model) => Math.max(high, Number(model.total) || 0), 1);
  const bars = row.modelTotals.map(model => {
    const width = Math.max(0, Math.min(100, (Number(model.total)||0) / peak * 100));
    const name = model.model || '未识别模型';
    const color = modelBrand(model.provider, model.model).color;
    return `<li><span title="${escape(name)}">${escape(name)}</span><span class="usage-session-track" aria-hidden="true"><i style="inline-size:${width}%;background:${escape(color)}"></i></span><b>${escape(formatCount(model.total))}</b></li>`;
  }).join('');
  return `<tr class="usage-session-detail" data-parent="${parent}"><td colspan="5">${bars ? `<ul aria-label="各模型 Token">${bars}</ul>` : '暂无模型明细'}</td></tr>`;
}

function toggle(id: string, title: string, open: boolean, count?: number) {
  const icon = count != null
    ? '<path d="M2 6V4.5A1.5 1.5 0 0 1 3.5 3h3L9 5.5h7.5A1.5 1.5 0 0 1 18 7v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2zM2 8h16"/>'
    : '<path d="M4 3h12a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H8l-5 3v-3a2 2 0 0 1-1-2V5a2 2 0 0 1 2-2ZM6 8h8M6 11h5"/>';
  const content = `<svg class="session-kind" viewBox="0 0 20 20" aria-hidden="true">${icon}</svg><span class="session-name">${escape(title)}</span>`;
  if (count === 0) return `<span class="session-static" title="${escape(title)}">${content}</span>`;
  return `<button type="button" class="usage-session-toggle" data-session-toggle="${id}" aria-expanded="${open}" title="${escape(title)}">
    <svg class="session-chevron" viewBox="0 0 16 16" aria-hidden="true"><path d="m6 4 4 4-4 4"/></svg>${content}
    ${count == null ? '' : `<small aria-label="${count} 条可展开会话">${formatCount(count)}</small>`}</button>`;
}

function more(kind: 'project' | 'session', remaining: number, parent = '') {
  if (remaining <= 0) return '';
  return `<tr class="usage-session-more" data-parent="${parent}"><td colspan="5">
    <button type="button" data-more="${kind}">再显示 ${Math.min(remaining,batchSize)} 个${kind === 'project' ? '项目' : '会话'}<span>剩余 ${formatCount(remaining)}</span></button>
  </td></tr>`;
}

/** Render only the current batch. Toggling a branch never rebuilds unrelated
 * rows; hidden titles are filtered only for display, never for totals. */
export function mountSessionTree(section: HTMLElement, projects: Group[], loadModels?: LoadModels) {
  resetSessionTree(section, projects.length ? '' : '所选范围暂无会话记录');
  if (!projects.length) return;
  const wrap = section.querySelector<HTMLElement>('.control-table-wrap')!;
  const tbody = section.querySelector('tbody')!;
  const fold = section.querySelector<HTMLButtonElement>('.session-fold')!;
  const expanded = new Set<string>();
  const pending = new Map<string, AbortController>();
  const cancel = (branch = '') => {
    for (const [id, controller] of pending) {
      if (branch && id !== branch && !id.startsWith(branch + '-session-')) continue;
      controller.abort();
      pending.delete(id);
    }
  };
  pendingTrees.set(section, cancel);
  const detail = (item: ProjectSession, parent: string, message = '正在读取模型明细…') =>
    loadModels && item.detailSource
      ? `<tr class="usage-session-detail" data-parent="${parent}"><td colspan="5" role="status">${message}</td></tr>`
      : models(item, parent);
  const fetchModels = async (id: string, parent: string, item: ProjectSession, project: string) => {
    if (!loadModels || !item.detailSource) return;
    const controller = new AbortController();
    pending.set(id, controller);
    const message = '模型明细读取失败，请收起后重试。';
    try {
      const values = await loadModels(item, project, controller.signal);
      if (controller.signal.aborted) return;
      item.modelTotals = values;
      delete item.detailSource;
    } catch {
      if (controller.signal.aborted) return;
    } finally {
      if (pending.get(id) === controller) pending.delete(id);
    }
    // Sorting can move the row while loading. Never replace the control or
    // its neighbours; resolve the visible placeholder at commit time.
    if (!expanded.has(id) || !section.isConnected) return;
    const target = tbody.querySelector(`[data-session-toggle="${id}"]`)?.closest('tr')?.nextElementSibling;
    if (target?.classList.contains('usage-session-detail')) target.outerHTML = detail(item, parent, message);
  };
  const limits = new Map<string, number>();
  const visibleOrder = new Map<string, number[]>();
  let column = 1, direction: Direction = -1;
  let unnamed = 0;
  const groups = projects.map((group, index) => {
    const named = group.sessions.reduce((n, row) => n + Number(isNamedUserSession(row)), 0);
    unnamed += group.sessions.length - named;
    const name = group.project?.split(/[\\/]/).filter(Boolean).at(-1) || '未记录工作区';
    return {group, index, name, named};
  });
  section.querySelector('.usage-session-count')!.textContent = formatCount(groups.length) + ' 个项目';
  if (unnamed) section.querySelector('h3')!.append(helpButton(`${unnamed} 条未命名或内部会话也计入统计。`));
  const metric = (row: Group | ProjectSession, name: string) => [name, row.total, row.requests, row.cacheHitRate, row.lastAt][column];
  const rank = (a: unknown, b: unknown) => compareTable(a, b, direction, column >= 1 && column <= 3);
  const limit = (key: string) => limits.get(key) ?? batchSize;
  const children = (project: string, from = 0) => {
    const {group, named} = groups[Number(project.split('-')[1])];
    // Sort each expanded branch once per sort, not again for every batch.
    let order = visibleOrder.get(project);
    if (!order) {
      order = [];
      for (let i=0;i<group.sessions.length;i++) if (isNamedUserSession(group.sessions[i])) order.push(i);
      const value = (i: number) => metric(group.sessions[i], group.sessions[i].title!);
      order.sort((a,b) => rank(value(a),value(b)));
      visibleOrder.set(project,order);
    }
    return order.slice(from, limit(project)).map(i => {
      const row = group.sessions[i];
      const id = project + '-session-' + i;
      return `<tr class="usage-session-row" data-parent="${project}"><th scope="row">${toggle(id, row.title!.trim(), expanded.has(id))}</th>${cells(row)}</tr>`
        + (expanded.has(id) ? detail(row, project, pending.has(id) ? undefined : '模型明细读取失败，请收起后重试。') : '');
    }).join('') + more('session', named - limit(project), project);
  };
  const roots = (from = 0) => {
    const sorted = [...groups].sort((a,b) => rank(metric(a.group, a.name), metric(b.group, b.name)));
    return sorted.slice(from, limit('')).map(({group, index, name, named}) => {
      const id = 'project-' + index;
      const open = expanded.has(id);
      return `<tr class="usage-session-project"><th scope="row">${toggle(id, name, open, named)}</th>${cells(group)}</tr>`
        + (open ? children(id) : '');
    }).join('') + more('project', groups.length - limit(''));
  };
  const render = () => {
    sortableHeaders(section, ['项目／会话', 'Token', '请求数', '缓存命中', '最近活动'], column, direction);
    tbody.innerHTML = roots();
    fold.disabled = !expanded.size;
  };
  section.querySelector('thead')!.onclick = event => {
    const button = (event.target as Element).closest<HTMLButtonElement>('[data-sort-col]');
    if (!button) return;
    const next = Number(button.dataset.sortCol);
    direction = next === column ? (direction === 1 ? -1 : 1) : next === 0 ? 1 : -1;
    column = next;
    visibleOrder.clear();
    render();
    wrap.scrollTop = 0;
  };
  tbody.onclick = event => {
    const button = (event.target as Element).closest<HTMLButtonElement>('button');
    const row = button?.closest('tr');
    if (!button || !row) return;
    const parent = row.dataset.parent || '';
    if (button.hasAttribute('data-more')) {
      const from = limit(parent);
      limits.set(parent, from + batchSize);
      const before = row.previousElementSibling;
      row.insertAdjacentHTML('beforebegin', parent ? children(parent, from) : roots(from));
      const first = before?.nextElementSibling;
      row.remove();
      const focus = first?.querySelector('button') || wrap;
      focus.focus({preventScroll:true});
      return;
    }
    const id = button.dataset.sessionToggle;
    if (!id) return;
    if (expanded.has(id)) {
      expanded.delete(id);
      cancel(id);
      if (parent) row.nextElementSibling?.remove();
      else {
        while (row.nextElementSibling?.getAttribute('data-parent') === id) row.nextElementSibling.remove();
        for (const key of expanded) if (key.startsWith(id + '-session-')) expanded.delete(key);
        limits.delete(id);
        visibleOrder.delete(id);
      }
    } else {
      expanded.add(id);
      if (parent) {
        const [, group, , child] = id.split('-');
        const project = groups[Number(group)].group;
        const item = project.sessions[Number(child)];
        row.insertAdjacentHTML('afterend', detail(item, parent));
        void fetchModels(id, parent, item, project.project);
      } else row.insertAdjacentHTML('afterend', children(id));
    }
    button.setAttribute('aria-expanded', String(expanded.has(id)));
    fold.disabled = !expanded.size;
  };
  fold.onclick = () => {
    cancel();
    expanded.clear();
    limits.clear();
    visibleOrder.clear();
    render();
    wrap.scrollTop = 0;
    wrap.querySelector<HTMLButtonElement>('tbody button')?.focus({preventScroll:true});
  };
  const switcher = section.querySelector<HTMLElement>('.session-view-switch')!;
  const flow = section.querySelector<HTMLElement>('.session-flow')!;
  const choices = [...switcher.querySelectorAll<HTMLButtonElement>('[data-view]')];
  function setView(next: string) {
    const showFlow = next === 'flow';
    switcher.dataset.mode = showFlow ? 'flow' : 'table';
    for (const b of choices) {
      const selected = b.dataset.view === switcher.dataset.mode;
      b.setAttribute('aria-checked', String(selected));
      b.tabIndex = selected ? 0 : -1;
    }
    wrap.hidden = fold.hidden = showFlow;
    flow.hidden = !showFlow;
    if (showFlow && !flow.firstChild) renderSessionSankey(flow, projects);
  }
  switcher.onclick = e => {
    const view = (e.target as Element).closest<HTMLButtonElement>('[data-view]')?.dataset.view;
    if (view) setView(view);
  };
  switcher.onkeydown = e => {
    if (!['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
    e.preventDefault();
    const i = choices.findIndex(b => b === document.activeElement);
    const next = choices[e.key === 'Home' ? 0 : e.key === 'End' ? choices.length-1 : (i+1)%choices.length];
    setView(next.dataset.view!);
    next.focus();
  };
  switcher.hidden = false;
  render();
  setView(switcher.dataset.mode || 'table');
}
