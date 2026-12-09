// @ts-nocheck
import {helpButton} from "../app/help";
import { designPalette } from "../../src/shared/design-palette";
import { animateCount, animateExactCount } from "../app/count-motion";
import { mountUsageSkyline, disposeUsageSkyline } from "../app/usage-skyline";
import { formatCount, formatRate, tokenCountTitle } from "../../src/shared/session-usage";
// Compatibility controller: retain the validated interactions during the React migration.
(() => {
  const states = new WeakMap(),
    counters = new WeakMap();
  const agentScope = (scope) => scope==="overview"||["codex","zcode","dsh","claude","copilot","opencode","antigravity"].includes(scope);
  const e = (s) =>
    String(s ?? "").replace(
      /[&<>"']/g,
      (c) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[c],
    );
  const q = (s, r) => r.querySelector(s),
    all = (s, r) => [...r.querySelectorAll(s)];
  const dateFormat = new Intl.DateTimeFormat("zh-CN", {
      timeZone: "Asia/Shanghai",
    }),
    timestampFormat = new Intl.DateTimeFormat("zh-CN", {
      timeZone: "Asia/Shanghai",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
      second: "numeric",
      hour12: false,
    });
  const countUnit=value=>{if(value==null)return '';const n=BigInt(value);for(const [base,unit]of [[100000000n,'亿'],[10000n,'万']])if(n>=base){const v=(n*100n+base/2n)/base;return (v/100n).toString()+'.'+(v%100n).toString().padStart(2,'0')+unit;}return '';};
  const fmt = (n) => window.usageCharts.format(n),
    full = (n) => window.usageCharts.full(n);
  const quiet = () =>
    document.documentElement.dataset.motion === "reduced" ||
    matchMedia("(prefers-reduced-motion: reduce)").matches;
  const money = (n, currency) => window.usageCharts.money(n, currency);
  const costRows = (
    rows,
    available = true,
    currency = "CNY",
    partial = false,
  ) =>
    rows.map((r) => ({
      ...r,
      total: !available
        ? null
        : r.costUnknown && !(partial && r.requests > r.costUnknown)
          ? null
          : (r.costs?.[currency] ?? (r.requests === 0 ? 0 : null)),
      unknown: !available ? 1 : r.costUnknown || 0,
      provided: available && !r.costUnknown,
      cumulativeTotal: available ? r.cumulativeCost : null,
      cumulativeUnknown: available ? r.cumulativeCostUnknown : 1,
      models: (r.models || []).map((m) => ({
        ...m,
        total:
          m.costUnknown && !(partial && m.requests > m.costUnknown)
            ? null
            : (m.costs?.[currency] ?? 0),
      })),
    }));
  /**
   * Priced ledger for the current scope. Every local source (dsh/zcode) now carries
   * official prices, so the cost views must not be limited to codex any more. When the
   * payload has no explicit `costAvailable` flag, "there is at least one priced row"
   * is the honest reading: unpriced rows still count as unknown, never as zero.
   */
  const valueSnapshot = (state) => {
    if (state.snapshot.dataSource?.kind?.startsWith("cloud")) return null;
    if(state.scope==='api')return state.snapshot;
    const ledger=state.snapshot.valuation;
    if(ledger){
      if(ledger.costAvailable!==undefined)return ledger;
      return {...ledger,costAvailable:(Number(ledger.summary&&ledger.summary.pricedRequests)||0)>0};
    }
    if(state.scope!=='codex')return null;
    const unknown=rows=>(rows||[]).map(row=>({...row,costUnknown:row.requests||1,pricedRequests:0,cost:null,costs:{CNY:null,USD:null}}));
    return {...state.snapshot,costCurrency:'CNY',cachedAvailable:false,activity:unknown(state.snapshot.activity),daily:unknown(state.snapshot.daily),groups:unknown(state.snapshot.groups),events:unknown(state.snapshot.events)};
  };
  const chartIcon = (mode) =>
    '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 3v17h17" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>' +
    (mode === "bar"
      ? '<path d="M8 16V9m5 7V5m5 11v-4" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/>'
      : '<path d="m6 15 4-6 4 3 6-7" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>') +
    "</svg>";

  function number(el, value, raw = false, suffix = "", replay = false) {
    if (!el) return;
    const previous=counters.get(el), signature=JSON.stringify([value,raw,suffix,el.dataset.currency]);
    if(!replay&&previous===signature)return;
    counters.set(el,signature);
    if(typeof value==="string"&&/^\d+$/.test(value)){if(BigInt(value)>BigInt(Number.MAX_SAFE_INTEGER)){el.dataset.value=value;el.style.setProperty("--number-chars",String(formatCount(value).length));animateExactCount(el,value,v=>formatCount(v)+suffix,replay,quiet());return;}value=Number(value);}
    el.dataset.value=Number.isFinite(value)?String(value):"";
    const format=v=>(Number.isFinite(v)?raw==="money"?money(v,el.dataset.currency):raw?full(Math.round(v)):fmt(Math.round(v)):"—")+suffix;
    if(raw)el.style.setProperty("--number-chars",String(format(value).length));
    animateCount(el,Number.isFinite(value)?value:null,format,replay,quiet());
  }

  function options(select, values, first = "全部") {
    const current = select.value,
      signature = JSON.stringify([first, values]);
    if (select.dataset.optionsKey !== signature) {
      select.innerHTML =
        `<option value="">${first}</option>` +
        values
          .map(
            (x) =>
              `<option value="${e(x)}">${e({ official: "官方账户汇总", codex: "本机日志", zcode: "ZCode 日志", dsh: "Harness 日志" }[x] || x)}</option>`,
          )
          .join("");
      select.dataset.optionsKey = signature;
    }
    select.value = values.includes(current) ? current : "";
  }
  function tableShell(index) {
    const headers = index
      ? ["时间", "Agent", "实际模型 / 请求模型", "Token", "状态", "耗时"]
      : [
          "最新日期",
          "来源 / Agent",
          "服务商 / 模型",
          "输入",
          "输出",
          "缓存",
          "推理",
          "Token",
          "请求 / 失败",
        ];
    return `<section class="control-section usage-table-panel" data-usage-table data-table-index="${index}"><h3><span data-table-title>${index ? "最近请求" : "来源与模型明细"}</span><small class="usage-table-count" data-table-count></small></h3><div class="usage-table-tools" hidden></div><div class="control-table-wrap"><table class="control-table"><thead><tr>${headers.map((h) => `<th>${h}</th>`).join("")}</tr></thead><tbody></tbody></table></div></section>`;
  }
  function init(root) {
    if (states.has(root)) return states.get(root);
    root.classList.add('usage-dashboard');
    const card=(label,slot,extra='')=>`<article class="usage-stat-card"><span class="usage-stat-label">${label}</span><strong ${slot}>—</strong><small class="usage-unit">${extra}</small></article>`;
    root.innerHTML=`<div class="usage-dashboard-cards"><div class="usage-metric-grid usage-metric-primary">${card('预估费用','data-summary-cost')} ${['总 Token','非缓存输入','输出 Token','缓存 Token'].map((label,i)=>card(label,'data-summary="'+i+'"')).join('')}</div><div class="usage-metric-grid usage-metric-secondary">${card('记录活跃时长','data-stat="active"')}${card('AI 工时','data-stat="work"')}${card('会话数','data-stat="sessions"')}${card('请求数','data-summary="4"')}${card('活跃天数','data-stat="days"')}</div></div><div class="usage-overview-extras" hidden><div class="usage-account-layout"><section class="control-section usage-quota-daily"><div class="section-title"><h3>周额度每日消耗</h3><div data-quota-period></div></div><div data-quota-bars></div></section></div><div class="usage-agent-distributions"></div></div><section class="control-section usage-activity"><div class="section-title"><h3 title="截至今天的近一年每日活动">每日活动</h3><div class="usage-heat-modes" role="group" aria-label="活动统计方式"></div></div><div class="usage-activity-flat"><div class="usage-heat-months"></div><div class="usage-heatmap"></div></div><div class="usage-skyline" hidden></div><button type="button" class="btn ghost usage-skyline-reset" hidden>重置视角</button><div class="usage-axis"><span data-heat-start></span><span class="usage-heat-legend">少 <i class="usage-heat-gradient" aria-hidden="true"></i> 多</span><span data-heat-end></span></div></section><div class="usage-charts"><section class="control-section"><div class="section-title usage-chart-heading"><button class="btn ghost usage-chart-mode" data-chart-mode="line" aria-label="切换为柱状图" title="切换为柱状图" aria-pressed="false">${chartIcon('line')}</button><h3>每日 Token 趋势</h3></div>${window.usageCharts.trend([])}<div class="usage-axis"><span data-trend-start></span><span data-trend-peak></span><span data-trend-end></span></div></section><section class="control-section"><h3>模型用量占比</h3><div class="usage-pie-layout usage-interactive-pie" data-models="[]"><div class="usage-donut interactive"><svg viewBox="0 0 200 200" role="group" aria-label="模型 Token 占比"></svg><strong>—</strong></div><div class="usage-legend"></div><div class="usage-pie-empty">暂无模型用量</div></div></section></div>${tableShell(0)}${sessionShell()}${tableShell(1)}<div class="usage-updated"></div>`;
    const toolbar = root.parentElement.querySelector(".usage-toolbar");
    if (toolbar) root.prepend(toolbar);
    const accountSlot = root.parentElement.querySelector(".usage-account-slot");
    if (accountSlot) q(".usage-account-layout", root).prepend(accountSlot);
    const state = {
      snapshot: null,
      heat: "day",activityMetric:"token",activityView:"flat",
      mode: "line",
      metrics: { heat: false, charts: false, pie: false },
      signatures: {},
      heatAnimations: new Set(),
      heatTimers: new Set(),
    };
    states.set(root, state);
    root.addEventListener('usage-prices',()=>{const snapshot=state.snapshot;if(snapshot)void window.LingxiCurrentPrices.matches([...new Set(snapshot.groups.map(row=>row.model).filter(Boolean))],snapshot.range);});
    const themeObserver=new MutationObserver(()=>{if(state.snapshot)heat(root,state);});themeObserver.observe(document.documentElement,{attributes:true,attributeFilter:["data-theme"]});window.usageCharts.track(root,()=>themeObserver.disconnect());
    all("[data-heat-mode]", root).forEach(
      (b) =>
        (b.onclick = () => {
          if (state.heat === b.dataset.heatMode) return;
          state.heat = b.dataset.heatMode;
          heat(root, state, true);
        }),
    );
    q("[data-chart-mode]", root).onclick = () => {
      state.mode = state.mode === "line" ? "bar" : "line";
      charts(root, state);
    };
    const heading = q(".usage-chart-heading", root);
    const pieHeading = q(".usage-charts", root).children[1];
    const pieTitle = q("h3", pieHeading),
      pieTools = document.createElement("div");
    pieTools.className = "section-title usage-pie-heading";
    pieTitle.before(pieTools);
    pieTools.append(pieTitle);
    const distribution=document.createElement('div');distribution.className='usage-distributions';pieHeading.before(distribution);distribution.append(pieHeading);
    const sessionPanel=document.createElement('section');sessionPanel.className='control-section';sessionPanel.dataset.sessionDistribution='';sessionPanel.innerHTML='<div class="section-title"><h3>会话用量占比</h3><div class="usage-distribution-tools"><div data-session-grouping></div><div data-session-metric></div></div></div><div data-session-pie><p class="empty">滚动到这里时读取会话</p></div>';distribution.append(sessionPanel);
    const sessionGrouping=()=>window.WorkbenchUI.radio(q('[data-session-grouping]',root),{label:'占比分组',items:[['session','会话'],['project','项目']],value:state.sessionGrouping||'session',onChange:value=>{state.sessionGrouping=value;sessionGrouping();if(state.sessionData)sessionDistribution(root,state.sessionData);}});sessionGrouping();
    const sessionMetric=()=>window.WorkbenchUI.radio(q('[data-session-metric]',root),{label:'会话占比统计量',items:[['token','Token'],['cost','费用']],value:state.sessionMetric||'token',onChange:value=>{state.sessionMetric=value;sessionMetric();if(state.sessionData)sessionDistribution(root,state.sessionData);}});sessionMetric();
    const chartTools = document.createElement("div");
    chartTools.className = "usage-chart-tools";
    chartTools.setAttribute("role", "group");
    chartTools.setAttribute("aria-label", "图表显示");
    chartTools.append(q("[data-chart-mode]", root));
    heading.append(chartTools);
    [
      ["heat", q(".usage-heat-modes", root)],
      ["charts", chartTools],
      ["pie", pieTools],
    ].forEach(([key, target]) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "btn ghost usage-money-toggle";
      b.textContent = "￥";
      b.dataset.metric = key;
      b.hidden = true;
      b.setAttribute("aria-label", "切换费用显示");
      b.title = "切换费用显示";
      b.setAttribute("aria-pressed", "false");
      if (key === "heat") target.prepend(b);
      else target.append(b);
      b.onclick = () => {
        const selected =
          !state.metrics[key];
        if (key === "heat") state.metrics.heat = selected;
        else state.metrics[key] = selected;
        b.setAttribute("aria-pressed", String(selected));
        b.setAttribute(
          "aria-label",
          selected ? "切换 Token 显示" : "切换费用显示",
        );
        b.title = b.getAttribute("aria-label");
        if (key === "heat") heat(root, state, true);
        else charts(root, state);
      };
    });
    q(".usage-charts", root).dataset.pieHidden = "false";
    all("[data-usage-table]", root).forEach((section, i) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "btn ghost usage-money-toggle";
      b.dataset.tableMoney = String(i);
      b.hidden = true;
      b.setAttribute("aria-pressed", "false");
      b.setAttribute("aria-label", "切换 API 等价值");
      if (i === 0) q(".usage-table-tools", section).append(b);
      b.onclick = () => {
        state.metrics["table" + i] = !state.metrics["table" + i];
        b.setAttribute("aria-pressed", String(state.metrics["table" + i]));
        window.usageRadios?.sync(root);
        table(root, state, i, true);
      };
      q("thead",section).onclick=event=>{
        const button=event.target.closest("[data-sort-col]");
        if(!button)return;
        const column=Number(button.dataset.sortCol),previous=section._sort||[0,-1];
        section._sort=[column,previous[0]===column?-previous[1]:column===0?-1:1];
        table(root,state,i);
      };
    });
    window.usageCharts.mount(root);
    window.usageRadios?.mount(root);
    window.usageRadios?.sync(root);
    return state;
  }
  function heat(root, state, animate = false) {
    const s = state.snapshot;
    if (!s) return;
    const valued = valueSnapshot(state),
      currency = valued?.costCurrency || s.costCurrency;
    const money = (n) => window.usageCharts.money(n, currency);
    const duration=state.activityMetric==="duration",cash = !!valued && (state.activityMetric==="cost"||state.metrics.heat),
      activity = window.usageCharts.heatSeries(
        cash
          ? costRows(
              valued.activity || valued.daily,
              valued.costAvailable,
              currency,
              agentScope(state.scope),
            )
          : duration?(s.activity||s.daily).map(row=>({...row,total:row.durationMs,provided:row.durationMs!=null,unknown:row.durationMs==null?1:0})):s.activity || s.daily,
        state.heat,
      ),
      map = q(".usage-heatmap", root),
      max = Math.max(Number.EPSILON, ...activity.map((r) => r.total || 0));
    q('.usage-activity h3',root).textContent=duration?'每日记录时长':cash?'每日预估费用':'每日 Token 活动';
    root.dataset.activityMetric=state.activityMetric;root.dataset.activityView=state.activityView;
    const skyline=q('.usage-skyline',root),flat=q('.usage-activity-flat',root),reset=q('.usage-skyline-reset',root);
    const durationText=ms=>ms==null?'未报告时长':ms<60000?(ms/1000).toFixed(1)+' 秒':Math.floor(ms/3600000)+'h '+Math.floor(ms%3600000/60000)+'m';
    const activityLabel=row=>row.date+'\n'+(row.total==null?(duration?'未报告时长':cash?'费用未知':'用量未知'):duration?durationText(row.total):cash?money(row.total):formatCount(row.total)+' Token');
    q('.usage-heat-legend',root).dataset.unknown=String(state.activityView==='3d'&&activity.some(row=>row.total==null));
    const switched=skyline.hidden!==(state.activityView!=='3d');
    let previousLayer=null;
    if(switched&&!quiet()){const outgoing=skyline.hidden?flat:skyline;previousLayer=outgoing.cloneNode(true);previousLayer.inert=true;previousLayer.setAttribute('aria-hidden','true');previousLayer.style.cssText='position:absolute;pointer-events:none;z-index:1;left:'+outgoing.offsetLeft+'px;top:'+outgoing.offsetTop+'px;width:'+outgoing.offsetWidth+'px;height:'+outgoing.offsetHeight+'px';const before=outgoing.querySelector('canvas'),after=previousLayer.querySelector('canvas');if(before&&after)after.getContext('2d')?.drawImage(before,0,0);q('.usage-activity',root).append(previousLayer);previousLayer.animate([{opacity:1},{opacity:0}],{duration:260,easing:'cubic-bezier(.22,1,.36,1)'}).finished.catch(()=>{}).finally(()=>previousLayer.remove());}
    skyline.hidden=state.activityView!=='3d';flat.hidden=!skyline.hidden;reset.hidden=skyline.hidden;
    if(switched&&!quiet()){const visible=skyline.hidden?flat:skyline;visible.getAnimations().forEach(a=>a.cancel());visible.animate([{opacity:0,transform:'scale(.985)'},{opacity:1,transform:'scale(1)'}],{duration:260,easing:'cubic-bezier(.22,1,.36,1)'});}

    if(!skyline.hidden){const controller=mountUsageSkyline(skyline,activity,activityLabel,duration?'时长（小时）':cash?currency:'Token',value=>duration?(value/3600000).toFixed(1):cash?money(value):fmt(Math.round(value)));reset.onclick=()=>controller.resetCamera();q('[data-heat-start]',root).textContent=activity[0]?.date||'—';q('[data-heat-end]',root).textContent=activity.at(-1)?.date||'—';window.usageRadios?.sync(root);return;}
    disposeUsageSkyline(skyline);
    all("[data-heat-mode]", root).forEach((b) => {
      const selected = b.dataset.heatMode === state.heat;
      b.classList.toggle("selected", selected);
      b.setAttribute("aria-pressed", String(selected));
    });
    root.dataset.heatViewMode = state.heat;
    const dateKey = activity.map((r) => r.date).join(",");
    if (state.signatures.heatDates !== dateKey) {
      const padding =
        (new Date(activity[0]?.date + "T00:00:00Z").getUTCDay() + 6) % 7 || 0;
      if (!map.children.length) {
        map.innerHTML =
          Array.from(
            { length: padding },
            () => '<div aria-hidden="true" class="usage-heat-padding"></div>',
          ).join("") +
          activity
            .map(() => '<div class="usage-cell level-0" tabindex="0"></div>')
            .join("");
        window.usageCharts.mount(root);
      } else {
        all(".usage-heat-padding", map).forEach((c) => c.remove());
        for (let i = 0; i < padding; i++) {
          const blank = document.createElement("div");
          blank.className = "usage-heat-padding";
          blank.setAttribute("aria-hidden", "true");
          map.prepend(blank);
        }
      }
      const months = new Map(),
        columns = Math.ceil((activity.length + padding) / 7);
      activity.forEach((r, i) => {
        if (i === 0 || r.date.endsWith("-01"))
          months.set(
            Math.floor((i + padding) / 7),
            Number(r.date.slice(5, 7)) + "月",
          );
      });
      q(".usage-heat-months", root).innerHTML = [...months]
        .map(
          ([column, name]) =>
            `<span style="left:${Math.min(96, (column / columns) * 100)}%">${name}</span>`,
        )
        .join("");
      state.signatures.heatDates = dateKey;
    }
    const cancel = () => {
      state.heatTimers.forEach(clearTimeout);
      state.heatTimers.clear();
      state.heatAnimations.forEach((a) => a.cancel());
      state.heatAnimations.clear();
    };
    if (!state.heatCleanup) {
      const media = matchMedia("(prefers-reduced-motion: reduce)"),
        change = () => {
          cancel();
          if (media.matches) state.heatFinish?.();
        };
      media.addEventListener("change", change);
      window.usageCharts.track(map.parentElement, () => {
        cancel();
        media.removeEventListener("change", change);
      });
      state.heatCleanup = true;
    }
    const cells = all(".usage-cell", map),
      padding = all(".usage-heat-padding", map).length,
      columns = Math.ceil(map.children.length / 7);
    const key = JSON.stringify([activity, state.heat, cash]);
    // Keep empty cells theme-aware without forcing layout after counter updates.
    const surface = heatColor(0);
    const paint = (cell, r, motion) => {
      const before = cell.style.backgroundColor || surface,
        color = r.total ? heatColor(r.total / max) : surface;
      const label = duration?activityLabel(r):`${r.caption || r.date}\n${r.provided === false ? (r.total ? "已知 " + (cash ? money(r.total) : fmt(r.total) + " Token") : "未返回" + (cash ? "费用" : "用量")) : cash ? money(r.total) : fmt(r.total) + " Token"}`;
      const renderKey = color + "\n" + label;
      if (cell.dataset.heatRenderKey === renderKey) return;
      cell.dataset.heatRenderKey = renderKey;
      cell.classList.remove(
        "level-0",
        "level-1",
        "level-2",
        "level-3",
        "level-4",
      );
      cell.classList.add(
        "level-" + (!r.total ? 0 : Math.min(4, Math.ceil((r.total / max) * 4))),
      );
      cell.style.background = color;
      Object.assign(cell.dataset, {
        intensity: r.total ? r.total / max : 0,
        date: r.date,
        total: r.total || 0,
        heatLabel: label,
      });
      cell.setAttribute("aria-label", label);
      if (motion) {
        const a = cell.animate(
          [{ backgroundColor: before }, { backgroundColor: color }],
          {
            duration: 160,
            delay: motion.delay || 0,
            easing: "ease-out",
            fill: "backwards",
          },
        );
        state.heatAnimations.add(a);
        a.onfinish = a.oncancel = () => state.heatAnimations.delete(a);
      }
    };
    state.heatFinish = () => {
      cells.forEach((cell, i) => {
        if (activity[i]) paint(cell, activity[i], false);
      });
      window.usageCharts.update(map);
    };
    if (animate || state.signatures.heatValues !== key) {
      cancel();
      state.signatures.heatValues = key;
      if (quiet()) state.heatFinish();
      else {
        cells.forEach((cell, i) => {
          if (!activity[i]) return;
          const n = i + padding,
            delay =
              ((Math.floor(n / 7) + (n % 7)) / Math.max(1, columns + 5)) * 100;
          cell.dataset.updateDelay = delay;
          paint(cell, activity[i], { delay });
        });
        window.usageCharts.update(map);
      }
    }
    const legend = q(".usage-heat-gradient", root);
    legend.style.background =
      "linear-gradient(90deg, " +
      [0,.25,.5,.75,1]
        .map(n => heatColor(n) + " " + n * 100 + "%")
        .join(", ") +
      ")";
    legend.title =
      "0 — " +
      (cash
        ? money(Math.max(0, ...activity.map((r) => r.total || 0)))
        : fmt(Math.max(0, ...activity.map((r) => r.total || 0))) + " Token");
    q(".usage-heat-legend", root).setAttribute(
      "aria-label",
      (cash ? "费用" : "Token") + "活动颜色：从少到多",
    );
    q("[data-heat-start]", root).textContent = activity[0]?.date || "—";
    q("[data-heat-end]", root).textContent = activity.at(-1)?.date || "—";
    window.usageRadios?.sync(root);
  }
  function charts(root, state) {
    const s = state.snapshot;
    if (!s) return;
    const valued = valueSnapshot(state),
      currency = valued?.costCurrency || s.costCurrency;
    const money = (n) => window.usageCharts.money(n, currency);
    const cash = !!valued && state.metrics.charts,
      pieCash = !!valued && state.metrics.pie,
      daily = cash
        ? costRows(
            valued.daily,
            valued.costAvailable,
            currency,
            agentScope(state.scope),
          )
        : s.daily,
      groups = pieCash
        ? costRows(
            valued.groups,
            valued.costAvailable,
            currency,
            agentScope(state.scope),
          )
        : s.groups;
    const trendCash = cash;
    root.dataset.trendPeriod = "day";
    const trendDaily = daily,
      plot = q(".usage-charts .usage-plot", root),
      button = q("[data-chart-mode]", root),
      pie = q(".usage-charts .usage-interactive-pie", root),
      series = trendDaily.map((r) => ({
        ...r,
        date: r.date,
        endDate: r.endDate,
        total: typeof r.total==="string"?Number(r.total):r.total,
        exactTotal: typeof r.total==="string"?r.total:undefined,
        models: r.models || [],
        provided: r.provided,
      }));
    plot.dataset.granularity='day';
    plot.dataset.experimental = String(trendCash && agentScope(state.scope));
    pie.dataset.experimental = String(pieCash && agentScope(state.scope));
    plot.dataset.transition =
      plot.dataset.metric && plot.dataset.metric !== (trendCash ? "cost" : "token")
        ? "vertical"
        : "reveal";
    plot.dataset.metric = trendCash ? "cost" : "token";
    pie.dataset.metric = pieCash ? "cost" : "token";
    q(".usage-chart-heading h3", root).textContent = trendCash
      ? "每日费用趋势"
      : "每日 Token 趋势";
    q(".usage-pie-heading h3", root).textContent = pieCash
      ? "模型费用占比" + (s.groups.some((g) => g.costUnknown) ? "（已知）" : "")
      : "模型用量占比";
    plot
      .querySelector("svg")
      .setAttribute(
        "aria-label",
        (cash ? "每日费用趋势" : "每日 Token 趋势") +
          "，左右方向键查看每日用量",
      );
    pie
      .querySelector("svg")
      .setAttribute("aria-label", pieCash ? "模型费用占比" : "模型 Token 占比");
    const keys = [
      ...new Set(
        s.groups.map((r) =>
          JSON.stringify([r.provider || "", r.model || "未区分模型"]),
        ),
      ),
    ].sort((a, b) => a.localeCompare(b));
    if (button.dataset.iconMode !== state.mode) {
      button.innerHTML = chartIcon(state.mode);
      button.dataset.iconMode = state.mode;
    }
    button.dataset.chartMode = state.mode;
    button.setAttribute("aria-pressed", String(state.mode === "bar"));
    button.setAttribute(
      "aria-label",
      state.mode === "bar" ? "切换为曲线图" : "切换为柱状图",
    );
    button.title = button.getAttribute("aria-label");
    root.dataset.chartViewMode = state.mode;
    if (plot.dataset.valueCurrency && plot.dataset.valueCurrency !== currency)
      plot.dataset.transition = "vertical";
    plot.dataset.valueCurrency = currency || "";
    const trendKey = JSON.stringify([series, state.mode, keys, trendCash, currency]);
    if (state.signatures.trend !== trendKey) {
      plot.dataset.series = JSON.stringify(series);
      plot.dataset.mode = state.mode;
      plot.dataset.modelKeys = JSON.stringify(keys);
      window.usageCharts.update(plot);
      state.signatures.trend = trendKey;
    }
    const models = JSON.stringify(window.usageCharts.models(groups)),
      pieKey = models + pieCash + currency;
    if (state.signatures.pie !== pieKey) {
      pie.dataset.models = models;
      window.usageCharts.update(pie);
      state.signatures.pie = pieKey;
    }
    const pieRows = JSON.parse(models);
    const center = q(".usage-charts .usage-donut strong", root);
    center.style.visibility = pieRows.length ? "visible" : "hidden";
    q(".usage-pie-empty", root).hidden = !!pieRows.length;
    q(".usage-pie-empty", root).textContent = pieCash
      ? "暂无模型费用"
      : "暂无模型用量";
    q("[data-trend-start]", root).textContent = trendDaily[0]?.date || "—";
    q("[data-trend-end]", root).textContent =
      trendDaily.at(-1)?.endDate || trendDaily.at(-1)?.date || "—";
    window.usageRadios?.sync(root);
    const known = series.filter((r) => Number.isFinite(r.total));
    q("[data-trend-peak]", root).textContent =
      (trendCash && known.length < trendDaily.length ? "已知峰值 " : "视窗峰值 ") +
      (known.length
        ? trendCash
          ? money(Math.max(0, ...known.map((r) => r.total)))
          : fmt(Math.max(0, ...known.map((r) => r.total)))
        : "—");
  }
  function compareTable(a,b,direction,numeric=false){
    if(a==null||b==null)return a==null?(b==null?0:1):-1;
    if(numeric&&/^\d+$/.test(String(a))&&/^\d+$/.test(String(b))){
      const first=BigInt(a),second=BigInt(b);
      return (first>second?1:first<second?-1:0)*direction;
    }
    return (numeric?Number(a)-Number(b):String(a).localeCompare(String(b),"zh-CN",{numeric:true}))*direction;
  }

  function sortableHeaders(section,labels,column,direction){
    const row=q("thead tr",section);
    const signature=labels.join("\0");
    if(row.dataset.labels!==signature){
      row.innerHTML=labels.map((name,i)=>`<th scope="col"><button type="button" data-sort-col="${i}">${e(name)} <span aria-hidden="true"></span></button></th>`).join("");
      row.dataset.labels=signature;
    }
    all("th",row).forEach((th,i)=>{
      th.setAttribute("aria-sort",i===column?(direction===1?"ascending":"descending"):"none");
      const icon=q('span',th);icon.className='usage-sort-icon';icon.dataset.direction=i===column?(direction===1?'up':'down'):'none';icon.innerHTML='<svg viewBox="0 0 12 16" aria-hidden="true"><path class="sort-up" d="m3 6 3-3 3 3"/><path class="sort-down" d="m3 10 3 3 3-3"/></svg>';q('button',th).setAttribute('aria-label',labels[i]+'，'+(i===column?(direction===1?'升序':'降序'):'点击排序'));
    });
  }

  function sessionDistribution(root,data){
    const state=states.get(root);if(!state)return;state.sessionData=data;
    const cash=state.sessionMetric==='cost',host=q('[data-session-pie]',root),currency=state.snapshot?.valuation?.costCurrency||'CNY';
    const project=state.sessionGrouping==='project',projectName=path=>String(path||'').replace(/[\\/]+$/,'').split(/[\\/]/).at(-1)||'未识别项目';
    const sessions=project?data.projects||[]:data.shares||[],rows=sessions.map(row=>({identity:project?row.project:JSON.stringify([row.sources,row.session]),provider:project?'':row.sources?.join(' / ')||'未识别来源',model:project?projectName(row.project):row.title?.trim()||(!row.session?'未识别会话':'未命名会话'),total:cash?row.costs?.find(c=>c.currency===currency)?.amount??null:row.total}));
    rows.sort((a,b)=>Number(b.total||0)-Number(a.total||0));const shown=rows.filter(r=>r.total!=null).slice(0,20),rest=rows.filter(r=>r.total!=null).slice(20);if(rest.length)shown.push({provider:'',model:'其他 '+rest.length+' 个'+(project?'项目':'会话'),total:window.usageCharts.sum(rest.map(r=>r.total))});
    window.usageCharts.dispose(host);host.innerHTML=window.usageCharts.donut(shown)||'<p class="empty">'+(cash?(rows.some(row=>row.total!=null)?'已知'+(project?'项目':'会话')+'费用为零':'暂无已定价的'+(project?'项目':'会话')+'用量'):'暂无已知会话用量')+'</p>';const pie=q('.usage-pie-layout',host);if(pie){pie.dataset.metric=cash?'cost':'token';pie.dataset.currency=currency;}const heading=q('[data-session-distribution] h3',root);heading.textContent=(project?'项目':'会话')+(cash?'费用占比':'用量占比');if(sessions.some(row=>cash?row.costs?.some(c=>c.unpricedRequests>0)||!row.costs?.length:row.total==null))heading.append(helpButton(cash?'只比较已定价的部分，未定价用量不计入占比。':'只比较已返回的 Token，未返回的部分不计入占比。'));window.usageCharts.mount(host);
  }
  function sessionShell(){
    return '<section class="control-section usage-table-panel" data-usage-sessions hidden><h3>会话</h3><p data-session-status aria-live="polite"></p><div class="control-table-wrap"><table class="control-table"><thead><tr></tr></thead><tbody></tbody></table></div></section>';
  }

  function updateSessions(root,query,version,available){
    const section=q("[data-usage-sessions]",root);
    const status=q("[data-session-status]",section),tbody=q("tbody",section);
    section.hidden=!available;
    if(!available){section._sessionRequest?.controller.abort();section._sessionRequest=null;return;}
    if(section._sessionPending?.query!==query||section._sessionPending?.version!==version){const state=states.get(root);if(state)state.sessionData=null;const pie=q('[data-session-pie]',root);if(pie){window.usageCharts.dispose(pie);pie.innerHTML='<p class="empty">正在读取会话…</p>';}}
    section._sessionPending={query,version,available};
    if(!section._sessionObserver){
      const observer=new IntersectionObserver(entries=>{
        section._sessionIntersections??=new Set();entries.forEach(entry=>{if(entry.isIntersecting)section._sessionIntersections.add(entry.target);else section._sessionIntersections.delete(entry.target);});section._sessionVisible=section._sessionIntersections.size>0;
        if(section._sessionVisible){const next=section._sessionPending;if(next)updateSessions(root,next.query,next.version,next.available);}
        else {section._sessionRequest?.controller.abort();section._sessionRequest=null;}
      },{rootMargin:'200px'});
      observer.observe(section);const distribution=q('[data-session-distribution]',root);if(distribution)observer.observe(distribution);section._sessionObserver=observer;
      window.usageCharts.track(section,()=>{observer.disconnect();section._sessionRequest?.controller.abort();section._sessionPending=null;section._sessionCache?.clear();});
    }
    // Session detail is an independent, potentially large query. Never put it
    // ahead of a filter action while its table is far below the viewport.
    if(!section._sessionVisible)return;
    const key=query+"|"+version+"|"+Math.floor(Date.now()/60000);
    if(section._sessionRequest?.key===key)return;
    section._sessionRequest?.controller.abort();
    const controller=new AbortController();
    section._sessionRequest={key,controller};
    tbody.replaceChildren();
    status.textContent="正在读取会话…";
    const params=new URLSearchParams(query);
    params.set("project_tree","workbench");
    const cached=section._sessionCache?.get(key);
    (cached?Promise.resolve(cached):window.workbenchRequest("GET","/api/cloud/usage/dashboard/sessions?"+params,undefined,{signal:controller.signal})).then(data=>{
      if(controller.signal.aborted||!root.isConnected)return;
      section._sessionCache??=new Map();section._sessionCache.set(key,data);
      while(section._sessionCache.size>8)section._sessionCache.delete(section._sessionCache.keys().next().value);
      sessionDistribution(root,data);
      const projects=data.projects||[];
      const expanded=new Set();
      const rate=row=>row.cacheCoverage<1&&row.cacheHitRate!=null?"已知 "+formatRate(row.cacheHitRate):formatRate(row.cacheHitRate);
      const date=value=>value?dateFormat.format(new Date(value)):"—";
      let sort=[1,-1];
      const cells=row=>`<td title="${e(tokenCountTitle(row))}">${formatCount(row.total)}</td><td>${formatCount(row.requests)}</td><td>${rate(row)}</td><td>${date(row.lastAt)}</td>`;
      const toggle=(id,title)=>`<button type="button" class="usage-session-toggle" data-session-toggle="${e(id)}" aria-expanded="${expanded.has(id)}" title="${e(title)}"><span aria-hidden="true">›</span><span>${e(title)}</span></button>`;
      const models=rows=>{
        const peak=Math.max(1,...rows.map(model=>Number(model.total)||0));
        return rows.length?`<ul>${rows.map(model=>{
          const brand=modelBrand(model.provider,model.model);
          const width=Math.max(0,Math.min(100,(Number(model.total)||0)/peak*100));
          return `<li><span>${e(model.model||"未识别模型")}</span><span class="usage-session-track" aria-hidden="true"><i style="inline-size:${width}%;background:${e(brand.color)}"></i></span><b title="${formatCount(model.total)}">${formatCount(model.total)}</b></li>`;
        }).join("")}</ul>`:"暂无模型明细";
      };
      const render=()=>{
        const [column,direction]=sort;
        sortableHeaders(section,["项目／会话","Token","请求数","缓存命中","时间"],column,direction);
        const rank=(a,b)=>compareTable(a,b,direction,column>=1&&column<=3);
        const metric=row=>[row.title||row.project,row.total,row.requests,row.cacheHitRate,row.lastAt][column];
        tbody.innerHTML=projects.map((group,index)=>({group,index})).sort((a,b)=>rank(metric(a.group),metric(b.group))).map(({group,index})=>{
          const project="project-"+index;
          const name=group.project?.split(/[\\/]/).filter(Boolean).at(-1)||"未记录工作区";
          const named=group.sessions.filter(isNamedUserSession);
          const sessions=expanded.has(project)?named.map((row,number)=>({row,number})).sort((a,b)=>rank(metric(a.row),metric(b.row))).map(({row,number})=>{
            const id=project+"-session-"+number;
            return `<tr class="usage-session-row"><th scope="row">${toggle(id,row.title.trim())}</th>${cells(row)}</tr>${expanded.has(id)?`<tr class="usage-session-detail"><td colspan="5">${models(row.modelTotals)}</td></tr>`:""}`;
          }).join(""):"";
          return `<tr class="usage-session-project"><th scope="row">${named.length?toggle(project,name):e(name)}</th>${cells(group)}</tr>${sessions}`;
        }).join("");
      };
      q("thead",section).onclick=event=>{
        const button=event.target.closest("[data-sort-col]");if(!button)return;
        const column=Number(button.dataset.sortCol);
        sort=[column,sort[0]===column?-sort[1]:column===0?1:-1];render();
        q(`[data-sort-col="${column}"]`,section)?.focus({preventScroll:true});
      };
      tbody.onclick=event=>{
        const button=event.target.closest("[data-session-toggle]");if(!button)return;
        const id=button.dataset.sessionToggle;
        if(expanded.has(id))expanded.delete(id);else expanded.add(id);
        render();
        q(`[data-session-toggle="${id}"]`,tbody)?.focus({preventScroll:true});
      };
      const unnamed=projects.reduce((count,group)=>count+group.sessions.filter(row=>!isNamedUserSession(row)).length,0);
      status.textContent=projects.length?"":"所选范围暂无会话记录";
      const heading=q("h3",section);heading.querySelector('.wb-help')?.remove();if(unnamed)heading.append(helpButton(`${unnamed} 条未命名或内部会话也计入统计。`));
      render();
    }).catch(error=>{
      if(!controller.signal.aborted&&root.isConnected){section._sessionRequest=null;status.textContent="会话读取失败："+error.message;}
    });
  }

  function table(root, state, index, animated = false) {
    const s = state.snapshot;
    if (!s) return;
    const valued = valueSnapshot(state),
      cash =
        index === 0 && !!valued && state.metrics["table" + index];
    const section = all("[data-usage-table]", root)[index],
      entries = index
        ? cash
          ? valued.events
          : s.events
        : cash
          ? valued.groups
          : s.groups;
    const headers = index
      ? [
          "时间",
          "Agent",
          "实际模型 / 请求模型",
          cash ? (state.scope==="codex"||state.scope==="api"?"API 参考费用":"费用（官方价）") : "统计 Token",
          "状态",
          "耗时",
        ]
      : [
          "最新日期",
          "来源 / Agent",
          "服务商 / 模型",
          ...(cash
            ? [
                "普通输入金额",
                "输出金额",
                "缓存命中金额",
                "缓存写入金额",
                state.scope === "codex" || state.scope === "api"
                  ? "API 等价值 · 实验"
                  : "费用合计 · 官方价",
              ]
            : ["输入", "输出", "缓存", "推理", "统计 Token"]),
          "请求 / 失败",
        ];
    const [column,direction]=section._sort||[0,-1];
    sortableHeaders(section,headers,column,direction);
    const metric=(row,i)=>{
      if(i===0)return row.at||null;
      if(index)return [null,row.agent,row.model,row.total,row.status,row.duration_ms][i]??null;
      if(i===1)return [row.source,row.agent].filter(Boolean).join(" / ");
      if(i===2)return [row.provider,row.model].filter(Boolean).join(" / ");
      if(i===8)return s.aggregated?row.platformRequests:row.requests;
      const field=(cash?["input","output","cached","write","total"]:["input","output","cached","reasoning","total"])[i-3];
      if(cash)return row.pricedRequests?(field==="total"?row.costs?.[valued.costCurrency]:row.valueParts?.[field]):null;
      return row.requests&&row.unknownFields?.[field]===row.requests?null:row[field];
    };
    const rows=[...entries].sort((a,b)=>compareTable(metric(a,column),metric(b,column),direction,column>=3&&(!index||column===3||column===5)));
    const amount = (row, k) =>
      row.unknownFields?.[k] === row.requests && row.requests
        ? "—"
        : row[k]!=null
          ? formatCount(row[k])
          : "—";
    const valueCell = (r) => {
      const total = index
        ? r.cost == null
          ? null
          : Number(r.cost)
        : r.pricedRequests
          ? r.costs?.[valued.costCurrency]
          : r.requests
            ? null
            : 0;
      return total == null
        ? "—"
        : (r.costUnknown ? "已知 " : "") + money(total, valued.costCurrency);
    };
    const html = rows
      .map(
        (r) =>
          `<tr data-model="${e(r.model)}" data-at="${e(r.at)}" data-total="${r.total ?? ""}">${index ? `<td>${e(timestampFormat.format(new Date(r.at)))}</td><td>${e(r.agent)}</td><td>${e(r.model)}${r.requested_model ? `<br><small>${e(r.requested_model)}</small>` : ""}</td><td title="${e(tokenCountTitle(r))}">${amount(r, "total")}</td><td>${r.status === "error" ? "失败" : "已记录"}</td><td>${r.duration_ms ? fmt(r.duration_ms) + " ms" : "—"}</td>` : `<td>${r.at ? e(dateFormat.format(new Date(r.at))) : "—"}</td><td>${e(r.source === "official-api" ? "官方 API" : r.source)}${r.agent ? " / " + e(r.agent) : ""}</td><td><span class="usage-model-cell"><span>${e(r.provider)}<br><small>${e(r.model)}</small></span></span></td>${["input", "output", "cached", "reasoning", "total"].map((k) => `<td title="${e(k==="total"?tokenCountTitle(r):formatCount(r[k]))}">${amount(r, k)}</td>`).join("")}<td>${s.aggregated ? (Number.isFinite(r.platformRequests) ? fmt(r.platformRequests) : "—") : fmt(r.requests) + " / " + fmt(r.failures)}</td>`}</tr>`,
      )
      .join("");
    const signature = JSON.stringify([html, cash, valued?.costCurrency]);
    const tbody = q("tbody", section);
    if (state.signatures["table" + index] !== signature) {
      tbody.innerHTML = html;
      state.signatures["table" + index] = signature;
      if (animated && !quiet())
        tbody.animate(
          [{ transform: "translateY(6px)" }, { transform: "translateY(0)" }],
          { duration: 240, easing: "ease-out" },
        );
    }
    if (cash)
      all("tbody tr", section).forEach((tr, i) => {
        const r = rows[i],
          cells = all("td", tr);
        if (index) {
          cells[3].textContent = valueCell(r);
          cells[3].title =
            r.cost == null
              ? "价格或计费明细不完整"
              : JSON.stringify(r.valueProof);
          cells[4].textContent = r.cost == null ? "金额未知" : "已折算";
        } else {
          ["input", "output", "cached", "write"].forEach((key, n) => {
            cells[n + 3].textContent = r.pricedRequests
              ? (r.costUnknown ? "已知 " : "") +
                money(Number(r.valueParts[key]), valued.costCurrency)
              : "—";
            cells[n + 3].title = "API 等价值（实验）";
          });
          cells[7].textContent = valueCell(r);
          cells[7].title = "API 等价值（实验）";
        }
      });
    q("[data-table-count]", section).textContent = fmt(rows.length) + " 条";
    if (index)
      q("[data-table-title]", section).textContent = s.aggregated ? "平台汇总记录" : "最近请求";
  }
  function update(root, s) {
    const updateStarted = performance.now();
    const state = init(root),
      unknown =
        s.dataSource?.available === false ||
        (["official-provider-api", "official-codex-account"].includes(
          s.origin,
        ) &&
          !s.available) ||
        (s.origin !== "official-codex-account" &&
          s.accounting?.incomplete &&
          !s.lifetime?.requests),
      scope = root.dataset.usageScope || s.origin,
      entering = state.scope !== scope || state.entryPending;
    state.entryPending=false;
    if(entering){root.dataset.usageEntry=String(Number(root.dataset.usageEntry||0)+1);const shell=root.closest(".usage-stable");if(shell)shell.dataset.usageEntry=root.dataset.usageEntry;}
    if (
      agentScope(scope) &&
      entering
    ) {
      for (const key of Object.keys(state.metrics)) state.metrics[key] = false;
      all("[data-metric],[data-table-money]", root).forEach((b) =>
        b.setAttribute("aria-pressed", "false"),
      );
    }
    state.scope = scope;
    state.snapshot = s;
    root.dataset.usageOrigin = s.origin || "codex";
    const valued = valueSnapshot(state),
      currency = valued?.costCurrency || s.costCurrency || "CNY";
    all("button[data-metric]", root).forEach((b) => {
      b.hidden = !valued && scope !== "codex";
      b.textContent = currency === "USD" ? "$" : "￥";
      b.title = agentScope(scope)
        ? "切换 Token／API 等价值（实验）"
        : "切换 Token／费用";
      b.setAttribute("aria-label", b.title);
    });
    all("[data-table-money]", root).forEach((b) => {
      b.hidden = !valued;
      b.textContent = currency === "USD" ? "$" : "￥";
    });
    all(
      ".usage-plot,.usage-interactive-pie,[data-finance],.usage-donut strong",
      root,
    ).forEach((el) => (el.dataset.currency = currency));
    const summaryCard = q('[data-summary="4"]', root).parentElement;
    [...summaryCard.children].forEach((el) => {
      el.hidden = el.classList.contains("usage-account-finance")
        ? scope !== "api"
        : scope === "api";
    });
    all("[data-finance]", root).forEach((el) => {
      const n = s.accountFinance?.[el.dataset.finance];
      el.previousElementSibling.textContent =
        s.accountFinance?.scope === "key"
          ? el.dataset.finance === "balance"
            ? "Key 配额"
            : "Key 累计消费"
          : el.dataset.finance === "balance"
            ? "账户余额"
            : "账户累计消费";
      number(el, Number.isFinite(n) ? n : null, "money", "", entering);
      el.title = Number.isFinite(n)
        ? (s.costCurrency === "USD" ? "$" : "￥") + n.toFixed(6)
        : "未返回";
    });
    const cashCard = agentScope(scope) && !!valued,
      lifetime = [
        s.lifetime.total,
        s.lifetime.peak,
        s.lifetime.currentStreak,
        s.lifetime.longestStreak,
      ];
    all("[data-lifetime]", root).forEach((el, i) => {
      number(el, unknown ? null : lifetime[i], true, i > 1 ? " 天" : "", entering);
      el.nextElementSibling.textContent =
        i < 2
          ? (i ? "单日峰值" : "累计") + " Token"
          : i === 2
            ? "当前连续"
            : "最长连续";
    });

    const summary = ["total", "input", "output", "cached"].map((k) =>
      unknown ||
      (s.summary.requests &&
        s.summary.unknownFields?.[k] === s.summary.requests)
        ? null
        : s.summary[k],
    );
    summary[1]=s.summary.nonCachedInput??(s.summary.input==null||s.summary.cached==null?null:(BigInt(s.summary.input)-BigInt(s.summary.cached)).toString());
    summary.push(
      unknown
        ? null
        : s.aggregated
          ? s.platformRequests
          : s.summary.requestCount !== undefined
            ? s.summary.requestCount
            : s.summary.requests,
    );
    all("[data-summary]", root).forEach((el, i) => {
      number(el,summary[i],true,"",entering);if(i<4)el.title=full(summary[i]);
      el.nextElementSibling.textContent = (i===1&&s.summary.cacheCoverage<1?'已知 ':'')+countUnit(summary[i]);
      if(i===0)el.title=tokenCountTitle(s.summary);
    });
    const formatDuration=ms=>ms==null?'—':ms<60000?Math.floor(ms/1000)+'s':Math.floor(ms/3600000)+'h '+Math.floor(ms%3600000/60000)+'m';
    for(const [key,ms] of [['active',s.duration?.activeMs],['work',s.duration?.workMs]]){const el=q('[data-stat='+key+']',root);el.style.setProperty('--number-chars',String(formatDuration(ms??null).length));animateCount(el,ms??null,formatDuration,entering,quiet());}
    for(const key of ['active','work'])q('[data-stat='+key+']',root).title='仅明确起止时间；'+(s.duration?.intervals||0)+' 个区间。并行区间在活跃时长中合并，AI工时分别累加。';
    number(q('[data-stat=sessions]',root),s.summary.sessions??null,true,'',entering);q('[data-stat=sessions]',root).title=s.summary.unknownSessions?'仅已识别会话；部分请求未报告会话标识':'';
    number(q('[data-stat=days]',root),(s.daily||[]).filter(row=>row.requests>0).length,true,'',entering);
    const cost=valued?.summary,amount=cost?.pricedRequests?cost.costs?.[currency]:cost?.requests===0?0:null;const costNode=q('[data-summary-cost]',root);costNode.dataset.currency=currency;number(costNode,amount,'money','',entering);q('[data-summary-cost]',root).title=cost?`${cost.pricedRequests} / ${cost.requests} 条可估算；所有日期按当前模型表，非实际账单`:'暂无可估算费用';
    const usdNode=costNode.nextElementSibling;usdNode.classList.add('usage-cost-usd');const usd=valued?.usdSummary?.cost??(currency==='USD'?amount:null);animateCount(usdNode,usd,v=>v==null?'$—':'$'+v.toFixed(2),entering,quiet());
    overview(root,state);
    const mainBound = performance.now();
    heat(root, state, entering);
    const heatBound = performance.now();
    charts(root, state);
    const chartBound = performance.now();
    table(root, state, 0, true);
    table(root, state, 1, true);
    root.dataset.updateStages = JSON.stringify({
      main: mainBound - updateStarted,
      heat: heatBound - mainBound,
      charts: chartBound - heatBound,
      tables: performance.now() - chartBound,
    });
    const updateNote=q('.usage-updated',root),message=(s.valuationPending?'费用正在后台更新。':s.valuationErrors?.length?'费用更新失败，可稍后重试。':'')+(s.dataSource?.message||s.accounting?.incomplete&&s.accounting.message||'');updateNote.replaceChildren();if(message)updateNote.append(helpButton(message));updateNote.append(document.createTextNode('更新 '+new Date(s.updatedAt||Date.now()).toLocaleTimeString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false})));
  }
  function paintHourly(root){const state=states.get(root),data=state.hourData,host=q('[data-hourly-map]',root);if(!host)return;window.usageCharts.dispose(host);if(!data){host.innerHTML='<p class="empty">正在读取分时活动…</p>';return;}const metric=state.hourMetric||'token',field=metric==='cost'?'cost':metric==='duration'?'durationMs':'total',max=Math.max(1,...data.cells.map(row=>Number(row[field])||0)),weekdays=['周日','周一','周二','周三','周四','周五','周六'];
    host.innerHTML='<div class="usage-hourly-scroll"><div class="usage-hour-grid">'+weekdays.map((day,weekday)=>'<span class="usage-hour-day">'+day+'</span>'+data.cells.filter(row=>row.weekday===weekday).map(row=>'<button type="button" class="usage-hour-cell" data-hour-index="'+(row.weekday*24+row.hour)+'" style="background:'+heatColor((Number(row[field])||0)/max)+'" aria-label="'+day+' '+row.hour+'时"></button>').join('')).join('')+'<span></span>'+Array.from({length:24},(_,hour)=>'<span class="usage-hour-tick">'+(hour%3?'':String(hour).padStart(2,'0'))+'</span>').join('')+'</div></div><div class="usage-hour-legend">少 <i></i> 多</div>';
    const tip=window.usageCharts.tooltip(host);host.querySelectorAll('[data-hour-index]').forEach(cell=>{const row=data.cells[Number(cell.dataset.hourIndex)],value=row[field],primary=value==null?'未返回':metric==='cost'?(data.currency==='USD'?'$':'￥')+Number(value).toFixed(2):metric==='duration'?Math.floor(value/60000)+' 分钟':formatCount(value)+' Token';const show=event=>{const box=cell.getBoundingClientRect();tip.show({primary,date:weekdays[row.weekday]+' '+String(row.hour).padStart(2,'0')+':00–'+String(row.hour+1).padStart(2,'0')+':00',rows:[{label:row.requests+' 次请求',value:(metric==='cost'?row.unpricedRequests:row.unknownTokens)?'含未返回部分':''}]},event?.clientX??box.right,event?.clientY??box.top);};cell.onpointerenter=cell.onpointermove=show;cell.onfocus=()=>show();cell.onpointerleave=cell.onblur=()=>tip.hide();});
  }
  function updateHourly(root,query,version){const state=states.get(root);if(!state)return;state.hourPending={query,version};if(state.scope!=='overview'){state.hourRequest?.controller.abort();return;}const host=q('[data-hourly-map]',root);if(!host)return;if(!state.hourObserver){state.hourObserver=new IntersectionObserver(entries=>{state.hourVisible=entries[0].isIntersecting;if(state.hourVisible&&state.hourPending)updateHourly(root,state.hourPending.query,state.hourPending.version);else state.hourRequest?.controller.abort();},{rootMargin:'200px'});state.hourObserver.observe(host);window.usageCharts.track(root,()=>{state.hourObserver.disconnect();state.hourRequest?.controller.abort();});}const key=query+'|'+version+'|'+Math.floor(Date.now()/60000);if(state.hourKey!==key){state.hourData=null;state.hourKey=key;paintHourly(root);}if(!state.hourVisible||state.hourRequest?.key===key&&!state.hourRequest.controller.signal.aborted)return;state.hourRequest?.controller.abort();const controller=new AbortController();state.hourRequest={key,controller};window.workbenchRequest('GET','/api/cloud/usage/dashboard/hourly?'+query,undefined,{signal:controller.signal}).then(data=>{if(controller.signal.aborted||state.hourKey!==key)return;state.hourData=data;paintHourly(root);}).catch(error=>{if(!controller.signal.aborted)host.innerHTML='<p class="empty">分时活动读取失败，请切换筛选重试。</p>';});}
  function overview(root,state){
    const block=q('.usage-overview-extras',root);block.hidden=state.scope!=='overview';if(block.hidden)return;
    const snapshot=state.snapshot,valued=valueSnapshot(state),host=q('.usage-agent-distributions',root),labels={codex:'Codex',zcode:'ZCode',dsh:'DeepSeek Harness',claude:'Claude Code',copilot:'GitHub Copilot',opencode:'OpenCode',antigravity:'Antigravity'};
    const cloud = snapshot.dataSource?.kind?.startsWith("cloud");
    const dailyOnly = snapshot.dataSource?.kind === "cloud-daily";
    q(".usage-account-layout", root).hidden = cloud;
    const token=(snapshot.agentTotals||[]).map(row=>({provider:row.source,model:labels[row.source]||row.source,total:row.total})),cost=(valued?.agentTotals||[]).map(row=>({provider:row.source,model:labels[row.source]||row.source,total:row.costs?.[valued.costCurrency]}));
    if(!host.dataset.composed){host.innerHTML='<section class="control-section"><div class="section-title"><h3>工具用量占比</h3><div data-tool-metric></div></div><div data-tool-pie></div></section><section class="control-section usage-hourly"><div class="section-title"><h3>分时活跃</h3><div data-hour-metric></div></div><div data-hourly-map></div></section>';host.dataset.composed='true';}
    const paintTool=()=>{const cash=state.toolMetric==='cost',seat=q('[data-tool-pie]',host);window.usageCharts.dispose(seat);seat.innerHTML=window.usageCharts.donut(cash?cost:token)||'<p class="empty">'+(cash&&cost.some(row=>row.total!=null)?'已知费用为零':'暂无已知用量')+'</p>';const pie=q('.usage-pie-layout',seat);if(pie){pie.dataset.metric=cash?'cost':'token';pie.dataset.currency=valued?.costCurrency||'CNY';}window.usageCharts.mount(seat);};
    host.hidden = dailyOnly;
    if (dailyOnly) return;
    if (!cloud) {
      window.WorkbenchUI.radio(q('[data-tool-metric]',host),{label:'工具占比统计量',items:[['token','Token'],['cost','费用']],value:state.toolMetric||'token',onChange:value=>{state.toolMetric=value;overview(root,state);}});
      window.WorkbenchUI.radio(q('[data-hour-metric]',host),{label:'分时活跃统计量',items:[['token','Token'],['cost','费用'],['duration','时长']],value:state.hourMetric||'token',onChange:value=>{state.hourMetric=value;overview(root,state);paintHourly(root);}});
    }
    const signature=JSON.stringify([token,cost,valued?.costCurrency,state.toolMetric]);if(host.dataset.signature!==signature){paintTool();host.dataset.signature=signature;}
    if (cloud) return;
    if(!state.quotaMounted){state.quotaMounted=true;state.quotaDays=7;const choices=q('[data-quota-period]',root),bars=q('[data-quota-bars]',root);let generation=0;const load=async()=>{const ticket=++generation;state.quotaFetched=Date.now();bars.setAttribute('aria-busy','true');window.WorkbenchUI.radio(choices,{label:'额度消耗日期',items:[[7,'7D'],[30,'30D'],[90,'90D']],value:state.quotaDays,onChange:days=>{state.quotaDays=days;void load();}});try{const result=await window.workbenchRequest('GET','/api/codex/quota/daily?days='+state.quotaDays);if(ticket!==generation||!root.isConnected)return;window.usageCharts.dispose(bars);const series=(result.series||[]).map(row=>({date:row.date,total:row.total??0,models:[],observed:row.total!=null,note:row.total==null?'未观测，显示为0':row.partial?'部分观测':''}));bars.innerHTML=window.usageCharts.trend(series,'周额度每日消耗','bar');const plot=q('.usage-plot',bars);plot.dataset.format='percent';plot.dataset.unit='';plot.dataset.axisLabel='额度';plot.dataset.axisInset='compact';plot.dataset.yAxis='hidden';plot.dataset.tooltipDetail='value';window.usageCharts.mount(bars);if(!series.some(row=>row.total>0)){const empty=document.createElement('div');empty.className='usage-chart-empty';empty.role='status';empty.textContent=series.some(row=>row.observed)?'本期暂无消耗':'暂无额度记录';bars.append(empty);}}catch(error){if(ticket===generation)bars.textContent='额度记录读取失败，可切换日期重试';}finally{if(ticket===generation)bars.setAttribute('aria-busy','false');}};state.loadQuota=load;void load();}else if(Date.now()-state.quotaFetched>60000){void state.loadQuota();}

  }
  function heatColor(value) {
    const palette=designPalette[document.documentElement.dataset.theme==='dark'?'dark':'light'];
    const heatStops=[0,.25,.5,.75,1].map((stop,i)=>[stop,palette['heat-'+i].slice(1).match(/../g).map(value=>parseInt(value,16))]);
    const t = Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0,
      index = heatStops.findIndex(
        (s, i) => i < heatStops.length - 1 && t <= heatStops[i + 1][0],
      ),
      [from, a] = heatStops[index],
      [to, b] = heatStops[index + 1],
      p = (t - from) / (to - from);
    return (
      "rgb(" + a.map((v, i) => Math.round(v + (b[i] - v) * p)).join(", ") + ")"
    );
  }
  function policy() {}
  window.addEventListener("workbench:usage-enter",()=>{document.querySelectorAll("#usage-body").forEach(root=>{const state=states.get(root);if(state?.snapshot){state.entryPending=true;update(root,state.snapshot);}});});
  window.usageView = { init, update, updateSessions, updateHourly, number, options, heatColor, policy,setActivity(root,metric,view){const state=states.get(root);if(!state)return;if(metric)state.activityMetric=metric;if(view)state.activityView=view;state.metrics.heat=state.activityMetric==="cost";heat(root,state,true);} };
})();
