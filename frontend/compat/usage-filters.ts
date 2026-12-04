// @ts-nocheck
import { modelFamilies } from "../../src/shared/model-families";
// Compatibility controller: retain the validated interactions during the React migration.
(() => {
  window.usageProviders = {
    openrouter: { name: "OpenRouter", url: "https://openrouter.ai/api/v1" },
    newapi: { name: "New API", url: "" },
    sub2api: { name: "Sub2API", url: "" },
    custom_balance: { name: "自定义余额", url: "" },
    siliconflow: { name: "硅基流动", url: "https://api.siliconflow.cn/v1" },
    moonshot: { name: "Moonshot", url: "https://api.moonshot.cn/v1" },
    minimax: { name: "MiniMax", url: "https://api.minimaxi.com/v1" },
  };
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
  const presets = [
    ["all", "全部"],
    ["7", "近 7 天"],
    ["30", "近 30 天"],
    ["month", "本月"],
    ["last-month", "上月"],
    ["recent-year", "近一年"],
    ["year", "本年"],
    ["custom", "自定义"],
  ];
  const date = (d) => d.toISOString().slice(0, 10),
    today = () =>
      new Intl.DateTimeFormat("sv-SE", {
        timeZone: "Asia/Shanghai",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(new Date());
  const chevron =
    '<svg class="usage-filter-chevron" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m6 9 6 6 6-6" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const caption = (text) =>
    '<span class="usage-filter-label">' + e(text) + "</span>" + chevron;
  function range(root, changed, options = {}) {
    const select = root.querySelector(options.selector || "#usage-days"),
      label = select.parentElement;
    if(options.segmented)for(const node of [...label.childNodes])if(node.nodeType===3)node.textContent="";
    const rangePresets=options.segmented?[["today","今天"],["week","本周"],["month","本月"],["24h","24H"],["7","7D"],["30","30D"],["90","90D"],["all","全部"],["custom","自定义"]]:presets;
    select.innerHTML = rangePresets
      .map(([v, t]) => `<option value="${v}">${t}</option>`)
      .join("");
    select.value = options.initial || "30";
    select.hidden = true;
    const shell = document.createElement("div");
    shell.className = "usage-date-range";
    shell.innerHTML =
      '<button type="button" class="usage-filter-button" aria-expanded="false">' +
      caption(presets.find(([value])=>value===select.value)?.[1]||"近 30 天") +
      '</button><div class="usage-date-popover" data-custom="false" hidden><div class="usage-date-presets"></div><div class="usage-date-body" aria-hidden="true"><div class="usage-calendars"></div><p class="usage-date-error" role="status"></p></div></div>';
    if(options.segmented){label.classList.add('usage-time-slot');label.after(shell);}else label.append(shell);
    const button = shell.querySelector("button"),
      popup = shell.querySelector(".usage-date-popover"),
      body = shell.querySelector(".usage-date-body"),
      error = shell.querySelector("[role=status]");
    let start = "",
      end = "",
      applied = null, releaseOverlay = null;
    const months = {
      start: new Date(today().slice(0, 8) + "01T00:00:00Z"),
      end: new Date(today().slice(0, 8) + "01T00:00:00Z"),
    };
    const panelWidth=()=>{const target=button,rect=target.getBoundingClientRect(),scale=rect.width/Math.max(1,target.offsetWidth);return popup.dataset.custom==='true'?Math.min(720*scale,innerWidth-24):rect.width;};
    body.inert = true;body.hidden=true;
    const expand = (value) => {
      popup.dataset.custom = String(value);
      body.inert = !value;body.hidden=!value;
      body.setAttribute("aria-hidden", String(!value));
      if(!popup.hidden)window.WorkbenchOverlay.place(popup,button,panelWidth());
    };
    const close = (focus = false) => {
      releaseOverlay?.();releaseOverlay=null;popup.hidden = true;
      button.setAttribute("aria-expanded", "false");
      if (focus) (chips?.querySelector('[aria-checked="true"]')||button).focus({ preventScroll: true });
    };
    const chips=options.segmented?document.createElement("div"):null;
    if(chips){chips.className="usage-period-chips";chips.setAttribute("role","group");chips.setAttribute("aria-label","时间范围");label.prepend(chips);}
    const title = () => {
      button.innerHTML = caption(
        select.value === "custom" && applied
          ? `${applied.start_date} — ${applied.end_date}`
          : rangePresets.find(([v]) => v === select.value)?.[1] || "时间范围",
      );
      if(options.segmented){const endDate=today(),d=new Date(endDate+'T00:00:00Z');let lo=endDate;if(select.value==='custom'&&applied){lo=applied.start_date;button.innerHTML=caption(lo+' → '+applied.end_date);}else{if(/^\d+$/.test(select.value))d.setUTCDate(d.getUTCDate()-Number(select.value)+1);else if(select.value==='week')d.setUTCDate(d.getUTCDate()-(d.getUTCDay()+6)%7);else if(select.value==='month')d.setUTCDate(1);else if(select.value==='24h')d.setUTCDate(d.getUTCDate()-1);lo=date(d);button.innerHTML=caption(select.value==='all'?'全部日期':lo+' → '+endDate);}}
      button.title = button.textContent;
      if(chips){window.WorkbenchUI.radio(chips,{label:"时间范围",equalWidth:true,items:rangePresets,value:select.value,onChange:value=>{if(value==="custom"){select.value="custom";title();button.click();expand(true);if(monthPicker){monthPicker.hidden=false;calendars.hidden=true;renderMonths();}render();}else{select.value=value;close();title();changed();}}});shell.dataset.segmented="true";button.hidden=false;}
    };
    const validEnd = (d) =>
      !!start &&
      d >= start &&
      d <= today() &&
      (Date.parse(d) - Date.parse(start)) / 86400000 < 366;
    const apply = () => {
      if (!end || !validEnd(end)) return;
      const next = { period: "custom", start_date: start, end_date: end },
        different =
          select.value !== "custom" ||
          JSON.stringify(applied) !== JSON.stringify(next);
      select.value = "custom";
      applied = next;
      title();
      if (different) changed();
    };
    const presetList = shell.querySelector(".usage-date-presets");
    presetList.innerHTML = rangePresets
      .map(
        ([v, t]) =>
          `<button type="button" data-preset="${v}" aria-pressed="false">${t}</button>`,
      )
      .join("");
    const calendars = shell.querySelector(".usage-calendars");
    calendars.innerHTML = ["start", "end"]
      .map(
        (role) =>
          `<section data-calendar="${role}"><div class="usage-calendar-heading"><button type="button" data-nav="-1" aria-label="${role === "start" ? "起始" : "终止"}上一月">‹</button><strong></strong><button type="button" data-nav="1" aria-label="${role === "start" ? "起始" : "终止"}下一月">›</button></div><div class="usage-calendar-grid"></div></section>`,
      )
      .join("");
    let monthYear=Number(today().slice(0,4));
    const monthPicker=options.monthFirst?document.createElement("section"):null;
    const renderMonths=()=>{
      if(!monthPicker)return;
      monthPicker.innerHTML='<div class="usage-calendar-heading"><button type="button" data-year="-1" aria-label="上一年">‹</button><strong>'+monthYear+'年</strong><button type="button" data-year="1" aria-label="下一年" '+(monthYear>=Number(today().slice(0,4))?'disabled':'')+'>›</button></div><div class="usage-month-grid">'+Array.from({length:12},(_,i)=>{const m=monthYear+'-'+String(i+1).padStart(2,'0');return '<button type="button" data-month="'+m+'" '+(m>today().slice(0,7)?'disabled':'')+'>'+(i+1)+'月</button>'}).join('')+'</div><button type="button" class="btn ghost" data-pick-days>按日期选择</button>';
    };
    if(monthPicker){
      monthPicker.className='usage-month-picker';calendars.before(monthPicker);calendars.hidden=true;renderMonths();
      monthPicker.onclick=event=>{const b=event.target.closest('button');if(!b||b.disabled)return;
        if(b.dataset.year){monthYear+=Number(b.dataset.year);renderMonths();return}
        if(b.hasAttribute('data-pick-days')){monthPicker.hidden=true;calendars.hidden=false;render();return}
        if(b.dataset.month){const [y,m]=b.dataset.month.split('-').map(Number);start=b.dataset.month+'-01';end=date(new Date(Date.UTC(y,m,0)));applied={period:'custom',start_date:start,end_date:end};select.value='custom';title();close(true);changed();}
      };
    }
    const render = () => {
      const focused = document.activeElement,
        role = focused?.closest("[data-calendar]")?.dataset.calendar,
        focusDate = focused?.dataset.date;
      presetList
        .querySelectorAll("[data-preset]")
        .forEach((b) =>
          b.setAttribute(
            "aria-pressed",
            String(
              b.dataset.preset ===
                (popup.dataset.custom === "true" ? "custom" : select.value),
            ),
          ),
        );
      calendars.querySelectorAll("[data-calendar]").forEach((section) => {
        const role = section.dataset.calendar,
          first = months[role],
          days = new Date(
            Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0),
          ).getUTCDate();
        section.querySelector("strong").textContent =
          (role === "start" ? "起始：" : "终止：") +
          first.getUTCFullYear() +
          "年" +
          (first.getUTCMonth() + 1) +
          "月";
        section.querySelector('[data-nav="1"]').disabled =
          first.getUTCFullYear() +
            "-" +
            String(first.getUTCMonth() + 1).padStart(2, "0") >=
          today().slice(0, 7);
        section.querySelector(".usage-calendar-grid").innerHTML =
          ["日", "一", "二", "三", "四", "五", "六"]
            .map((x) => "<span>" + x + "</span>")
            .join("") +
          "<span></span>".repeat(first.getUTCDay()) +
          Array.from({ length: days }, (_, i) => {
            const d = date(
                new Date(
                  Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), i + 1),
                ),
              ),
              selected = d === (role === "start" ? start : end),
              inRange = start && end && d >= start && d <= end;
            return `<button type="button" data-date="${d}" aria-label="${role === "start" ? "起始" : "终止"} ${d}" aria-pressed="${selected}" class="${selected ? "selected " : ""}${inRange ? "in-range" : ""}" ${d > today() || (role === "end" && !validEnd(d)) ? "disabled" : ""}>${i + 1}</button>`;
          }).join("");
      });
      if (role && focusDate) {
        const target = calendars.querySelector(
          `[data-calendar="${role}"] [data-date="${focusDate}"]`,
        );
        if (target && !target.disabled) target.focus({ preventScroll: true });
      }
      error.textContent = start && !end ? "请选择终止日期" : "";
    };
    presetList.onclick = (event) => {
      const choice = event.target.closest("[data-preset]");
      if (!choice) return;
      if (choice.dataset.preset === "custom") {
        expand(true);
        if(monthPicker){monthPicker.hidden=false;calendars.hidden=true;renderMonths();}
        render();
        return;
      }
      select.value = choice.dataset.preset;
      expand(false);
      title();
      render();
      close(true);
      changed();
    };
    calendars.onclick = (event) => {
      const section = event.target.closest("[data-calendar]"),
        target = event.target.closest("button");
      if (!section || !target || target.disabled) return;
      const role = section.dataset.calendar;
      if (target.dataset.nav) {
        months[role].setUTCMonth(
          months[role].getUTCMonth() + Number(target.dataset.nav),
        );
        render();
        return;
      }
      if (!target.dataset.date) return;
      if (role === "start") {
        start = target.dataset.date;
        if (end && !validEnd(end)) end = "";
        if (months.end < months.start) months.end = new Date(months.start);
      } else end = target.dataset.date;
      apply();
      render();
    };
    button.onclick = () => {
      if (!popup.hidden) {
        close();
        return;
      }
      expand(false);
      render();
      popup.hidden = false;
      releaseOverlay=window.WorkbenchOverlay.follow(popup,button,panelWidth,()=>close());
      button.setAttribute("aria-expanded", "true");
    };
    select.addEventListener("change", () => {
      title();
    });
    const outside = (ev) => {
        if (!shell.contains(ev.target)&&!popup.contains(ev.target)) close();
      },
      escape = (ev) => {
        if (ev.key === "Escape") {
          close();
          (chips?.querySelector('[aria-checked="true"]')||button).focus();
        }
      };
    document.addEventListener("pointerdown", outside);
    shell.addEventListener("keydown", escape);
    popup.addEventListener("keydown",escape);
    window.usageCharts.track(root,()=>{releaseOverlay?.();popup.remove();});
    window.usageCharts.track(root, () =>
      document.removeEventListener("pointerdown", outside),
    );
    title();
    return {
      params: () =>
        select.value === "custom" && applied
          ? { ...applied }
          : { period: select.value },
      restore(value){
        if(value?.start_date&&value?.end_date){applied={period:"custom",start_date:value.start_date,end_date:value.end_date};select.value='custom';}
        else if([...select.options].some(o=>o.value===String(value?.period)))select.value=String(value.period);
        title();
      },
      select,
      title,
    };
  }
  function keys(root, changed) {
    const shell = document.createElement("details");
    shell.className = "usage-key-picker";
    shell.innerHTML =
      '<summary class="usage-filter-button">' +
      caption("全部") +
      '</summary><div class="usage-key-options"></div>';
    const options=shell.querySelector(".usage-key-options");
    let rows = [],
      selected = [];
    const paint = () => {
      const active = document.activeElement,
        focusKey =
          shell.contains(active) && active.matches("input")
            ? active.hasAttribute("data-all")
              ? "[data-all]"
              : `input[value="${CSS.escape(active.value)}"]`
            : null;
      shell.querySelector("summary").innerHTML = caption(
        selected.length === 1
          ? rows.find((r) => r.id === selected[0])?.name || "APIKey"
          : selected.length
            ? selected.length + " 个 APIKey"
            : "全部",
      );
      options.innerHTML =
        '<label><input type="checkbox" data-all ' +
        (!selected.length ? "checked" : "") +
        ">全部</label>" +
        rows
          .map(
            (r) =>
              `<label><input type="checkbox" value="${e(r.id)}" ${selected.includes(r.id) ? "checked" : ""}>${e(r.name)}</label>`,
          )
          .join("");
      options.querySelector("[data-all]").onchange = () => {
        selected = [];
        paint();
        changed();
      };
      options.querySelectorAll("input[value]").forEach(
        (input) =>
          (input.onchange = () => {
            selected = [...options.querySelectorAll("input[value]:checked")].map(
              (x) => x.value,
            );
            paint();
            changed();
          }),
      );
      if (focusKey)
        options.querySelector(focusKey)?.focus({ preventScroll: true });
    };
    window.usageCharts.track(root,window.WorkbenchOverlay.disclosure(shell,shell.querySelector(".usage-key-options")));
    return {
      shell,
      get: () => [...selected],
      set: (value = []) => {
        selected = value.filter((id) => rows.some((r) => r.id === id));
        paint();
      },
      update: (value) => {
        rows = value;
        selected = selected.filter((id) => rows.some((r) => r.id === id));
        paint();
      },
    };
  }
  function models(root, select, changed, key) {
    select.hidden = true;
    let values = [],
      rows = [],
      restored = false,
      scope = "";
    const shell = document.createElement("details");
    shell.className = "usage-key-picker usage-model-picker";
    shell.innerHTML =
      '<summary class="usage-filter-button" aria-haspopup="true" aria-expanded="false">' +
      caption("全部模型") +
      '</summary><div class="usage-model-popover"><div class="usage-model-families"></div><div class="usage-model-options"><label class="usage-model-all"><input type="checkbox" data-all>全部模型</label></div><p class="usage-model-empty" hidden>没有匹配的模型</p></div>';
    select.before(shell);
    const summary = shell.querySelector("summary"),
      families = shell.querySelector(".usage-model-families"),
      list = shell.querySelector(".usage-model-options"),
      allBox = shell.querySelector("[data-all]"),
      empty = shell.querySelector(".usage-model-empty"),
      nodes = new Map();
    const storage = () => (typeof key === "function" ? key() : key);
    const save = () => {
      if (storage())
        window.wbLayoutStorage?.setItem(storage(), JSON.stringify(values));
    };
    const filter = () => {empty.hidden=rows.length>0;};
    const paint = () => {
      summary.querySelector(".usage-filter-label").textContent =
        values.length === 1
          ? values[0]
          : values.length
            ? "已选 " + values.length + " 个模型"
            : "全部模型";
      summary.title = values.length ? values.join("、") : "全部模型";
      allBox.checked = !values.length;
      allBox.closest("label").classList.toggle("selected", !values.length);
      nodes.forEach((label, value) => {
        const input = label.querySelector("input");
        input.checked = !values.length || values.includes(value);
        label.classList.toggle("selected", input.checked);
      });
      families.querySelectorAll('summary input').forEach(input=>{const group=modelFamilies(rows).find(g=>g.label===input.value),n=values.length?(group?.models.filter(m=>values.includes(m)).length||0):(group?.models.length||0);input.checked=!!group&&n===group.models.length;input.indeterminate=n>0&&!input.checked;});
      select.value = values[0] || "";
    };
    const load = () => {
      const next = storage() || "";
      if (restored && scope === next) return;
      scope = next;
      restored = true;
      try {
        const saved = JSON.parse(window.wbLayoutStorage?.getItem(next) || "[]");
        values = Array.isArray(saved)
          ? [...new Set(saved.filter((v) => typeof v === "string" && v))].sort()
          : [];
      } catch {
        values = [];
      }

      paint();
    };
    const set = (next = [], persist = true) => {
      if(next.length>100){window.workbenchNotify?.("最多选择100个模型，请缩小范围");paint();return false;}
      values = [
        ...new Set(next.filter((v) => typeof v === "string" && v)),
      ].sort();
      if (persist) save();
      paint();
    };
    const update = (next) => {
      load();
      rows = [...new Set(next)].sort();
      const priorOpen=new Map([...families.querySelectorAll('details')].map(n=>[n.dataset.family,n.open]));families.replaceChildren();for(const g of modelFamilies(rows)){const group=document.createElement('details');group.className='usage-model-family';group.dataset.family=g.label;group.open=priorOpen.get(g.label)??g.label==='GPT';group.innerHTML='<summary><label><input type="checkbox" value="'+e(g.label)+'"><span>'+e(g.label)+'</span></label><span aria-hidden="true" class="usage-family-chevron">⌄</span></summary><div class="usage-family-models"></div>';group.querySelector('input').onclick=event=>event.stopPropagation();families.append(group);}
      families.querySelectorAll('summary input').forEach(input=>input.onchange=()=>{const group=modelFamilies(rows).find(g=>g.label===input.value);if(!group)return;set(input.checked?[...new Set([...values,...group.models])]:(values.length?values:rows).filter(m=>!group.models.includes(m)));changed();});
      let removed = false;
      nodes.forEach((label, value) => {
        if (!rows.includes(value)) {
          if (label.contains(document.activeElement))
            summary.focus({ preventScroll: true });
          label.remove();
          nodes.delete(value);
        }
      });
      rows.forEach((value) => {
        if (nodes.has(value)) {const group=[...families.children].find(g=>modelFamilies([value])[0]?.label===g.dataset.family);group?.querySelector('.usage-family-models').append(nodes.get(value));return;}
        const label = document.createElement("label"),
          input = document.createElement("input");
        input.type = "checkbox";
        input.value = value;
        const caption=document.createElement("span");caption.textContent=value;caption.title=value;label.append(input,caption);
        const group=[...families.children].find(g=>modelFamilies([value])[0]?.label===g.dataset.family);(group?.querySelector('.usage-family-models')||list).append(label);
        nodes.set(value, label);
        input.onchange = () => {
          const chosen = new Set(values.length?values:rows);
          if (input.checked) chosen.add(value);
          else chosen.delete(value);
          set([...chosen]);
          changed();
        };
      });
      const valid = values.filter((v) => rows.includes(v));
      removed = valid.length !== values.length;
      if (removed) {
        values = valid;
        save();
      }
      paint();
      filter();
      return removed;
    };
    allBox.onchange = () => {
      set([]);
      changed();
    };

    window.usageCharts.track(root,window.WorkbenchOverlay.disclosure(shell,shell.querySelector(".usage-model-popover"),()=>Math.min(innerWidth-24,Math.max(summary.getBoundingClientRect().width,280*summary.getBoundingClientRect().width/Math.max(1,summary.offsetWidth)))));
    select.addEventListener("change", () => {
      set(select.value ? [select.value] : []);
      changed();
    });
    const handleModelKey = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        shell.open = false;
        summary.focus({ preventScroll: true });
        return;
      }
      if (event.target === summary && event.key === "ArrowDown") {
        event.preventDefault();
        shell.open = true;
        allBox.focus();
        return;
      }
      const inputs = [
          allBox, ...families.querySelectorAll("summary input"),
          ...[...nodes.values()]
            .filter((label) => !label.hidden && label.closest("details")?.open)
            .map((label) => label.querySelector("input")),
        ],
        index = inputs.indexOf(event.target);
      if (index < 0) return;
      if (["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) {
        event.preventDefault();
        const target =
          inputs[
            event.key === "Home"
              ? 0
              : event.key === "End"
                ? inputs.length - 1
                : (index +
                    (event.key === "ArrowDown" ? 1 : -1) +
                    inputs.length) %
                  inputs.length
          ];
        target.focus({ preventScroll: true });
        const box = list.getBoundingClientRect(),
          row = target.closest("label").getBoundingClientRect();
        if (row.top < box.top) list.scrollTop -= box.top - row.top;
        else if (row.bottom > box.bottom)
          list.scrollTop += row.bottom - box.bottom;
      } else if ([" ", "Enter"].includes(event.key)) {
        event.preventDefault();
        event.target.checked = !event.target.checked;
        event.target.dispatchEvent(new Event("change", { bubbles: true }));
      }
    };shell.addEventListener("keydown",handleModelKey);list.parentElement.addEventListener("keydown",handleModelKey);
    const outside = (event) => {
      if (!shell.contains(event.target)&&!list.parentElement.contains(event.target)) shell.open = false;
    };
    document.addEventListener("pointerdown", outside);
    window.usageCharts.track(root, () =>
      document.removeEventListener("pointerdown", outside),
    );
    const picker = { shell, get: () => [...values], set, update, load };
    select._modelPicker = picker;
    load();
    return picker;
  }
  window.usageFilters = {
    range,
    keys,
    models,
    supplierId: (r) =>
      r.kind === "custom"
        ? "custom:" + (r.supplierName || new URL(r.apiUrl).hostname)
        : r.kind,
    presets,
  };
})();
