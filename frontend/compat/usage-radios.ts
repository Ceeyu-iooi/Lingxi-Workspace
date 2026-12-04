// @ts-nocheck
// Compatibility controller: retain the validated interactions during the React migration.
/* Real JellyRadio controls adapt the original independent chart state/actions. */
(() => {
  const states = new WeakMap();
  function group(host, title, choices, change) {
    const root = document.createElement("div");
    root.className = "radio-inputs";
    host.append(root);
    let value = choices[0][0];
    const render = () =>
      window.WorkbenchUI.radio(root, {
        label: title,
        items: choices,
        value,
        onChange: next => { value = next; render(); change(next); },
      });
    render();
    return {
      root,
      set(v, costLabel) {
        value = v;
        if (costLabel)
          choices.forEach((c) => {
            if (c[0] === "cost") c[1] = costLabel;
          });
        render();
      },
    };
  }
  function mount(root) {
    if (states.has(root)) return;
    const heat = root.querySelector(".usage-heat-modes"),
      charts = root.querySelector(".usage-chart-tools");
    const old = [
      ...root.querySelectorAll(
        "[data-heat-mode],[data-chart-mode],button[data-metric],.usage-pie-toggle",
      ),
    ];
    old.forEach((button) => button.classList.add("usage-radio-action"));
    const s = {};
    s.metricHeat=group(heat,'活动统计量',[["token","Token"],["cost","费用"],["duration","时长"]],value=>window.usageView.setActivity(root,value));
    s.activityView=group(heat,'活动视图',[["flat","平面"],["3d","3D"]],value=>window.usageView.setActivity(root,null,value));
    s.chart = group(
      charts,
      "趋势图类型",
      [
        ["line", "曲线"],
        ["bar", "柱状"],
      ],
      (v) => {
        const b = root.querySelector("[data-chart-mode]");
        if (b.dataset.chartMode !== v) b.click();
      },
    );
    s.metricChart = group(
      charts,
      "图表统计量",
      [
        ["token", "Token"],
        ["cost", "费用"],
      ],
      (v) => {
        const b = charts.querySelector("[data-metric=charts]");
        if ((b.getAttribute("aria-pressed") === "true") !== (v === "cost"))
          b.click();
      },
    );
    s.metricPie = group(root.querySelector('.usage-pie-heading'),'模型占比统计量',[["token","Token"],["cost","费用"]],value=>{const button=root.querySelector('[data-metric=pie]');if((button.getAttribute('aria-pressed')==='true')!==(value==='cost'))button.click();});
    s.tables=[...root.querySelectorAll("[data-usage-table]")].slice(0,1).map((section,i)=>{const host=document.createElement("div");host.className="table-metric-radio";section.querySelector("h3").after(host);const button=section.querySelector("[data-table-money]");button.classList.add("usage-radio-action");return group(host,"表格统计量",[["token","用量"],["cost","价格"]],value=>{if((button.getAttribute("aria-pressed")==="true")!==(value==="cost"))button.click();});});
    states.set(root, s);
  }
  function sync(root) {
    const s = states.get(root);
    if (!s) return;
    s.activityView.set(root.dataset.activityView||"flat");
    s.metricHeat.set(root.dataset.activityMetric||"token");
    s.chart.set(root.dataset.chartViewMode || "line");
    s.tables.forEach((radio,i)=>{const b=root.querySelector("[data-table-money=\""+i+"\"]");radio.root.parentElement.hidden=b.hidden;radio.set(b.getAttribute("aria-pressed")==="true"?"cost":"token");});
    for (const [name, key] of [

      ["metricChart", "charts"],
      ["metricPie", "pie"],
    ]) {
      const button = root.querySelector("button[data-metric=" + key + "]");
      s[name].root.hidden = button.hidden;
      s[name].set(
        button.getAttribute("aria-pressed") === "true" ? "cost" : "token",
        "费用",
      );
    }
  }
  window.usageRadios = { mount, sync };
})();
