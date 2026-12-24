import "../../static/vendor/token-monitor/activity-skyline3d.js";

type ActivityRow = { date: string; total: number | string | null };
type Hit = { cell: { original: ActivityRow }; pointer: { x: number; y: number } };
type Controller = {
  setData(data: Record<string, unknown>): void;
  morphView(toSpace: boolean, fresh: boolean, reduced: boolean, layout: () => Map<string,{x:number;y:number;w:number;h:number;color:string}>, onPose:(pose:"plane"|"morph"|"space")=>void): void;
  resize(): void;
  resetCamera(): void;
  refreshTheme(): void;
  destroy(): void;
};
type ChartState = {
  controller: Controller;
  rows: ActivityRow[];
  label: (row: ActivityRow) => string;
  valueLabel: (value: number) => string;
  axisLabel: string;
  theme?: string;
  reducedMotion?: boolean;
};
const controllers = new WeakMap<HTMLElement, ChartState>();

function create(host: HTMLElement, initial: Omit<ChartState, "controller">) {
  const charts = (window as any).usageCharts;
  const tip = charts.tooltip(host);
  const controller: Controller = (window as any).TokenMonitorActivitySkyline3D.createSkylineController(host, {
    onHover: (hit: Hit | null) => {
      if (!hit) return tip.hide();
      tip.show(state.label(hit.cell.original), hit.pointer.x, hit.pointer.y);
    },
    onInteract: () => tip.hide(),
  });
  const state: ChartState = { controller, ...initial };
  controllers.set(host, state);
  const canvas = host.querySelector("canvas")!;
  canvas.setAttribute("aria-label", "每日活动3D柱状图，方向键旋转，Shift方向键平移，加减缩放，0重置");
  canvas.removeAttribute("aria-labelledby");
  canvas.removeAttribute("aria-describedby");
  const observer = new ResizeObserver(() => controller.resize());
  observer.observe(host);
  // Moving a window between monitors can change DPR without changing CSS size.
  let density: MediaQueryList;
  const watchDensity = () => {
    density = matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`);
    density.addEventListener("change", onDensity, { once: true });
  };
  const onDensity = () => {
    if (controllers.get(host) !== state) return;
    watchDensity();
    controller.resize();
  };
  watchDensity();
  const media = matchMedia("(prefers-reduced-motion: reduce)");
  const refresh = () => {
    if (controllers.get(host) !== state) return;
    if (!update(state, state.rows)) controller.refreshTheme();
  };
  const theme = new MutationObserver(refresh);
  theme.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-theme", "data-motion", "class", "style"],
  });
  media.addEventListener("change", refresh);
  charts.track(host, () => {
    observer.disconnect();
    theme.disconnect();
    density.removeEventListener("change", onDensity);
    media.removeEventListener("change", refresh);
    controller.destroy();
    controllers.delete(host);
    tip.hide();
  });
  return state;
}

function update(state: ChartState, rows: ActivityRow[], axisChanged = false) {
  const { theme, motion } = document.documentElement.dataset;
  const reducedMotion = motion === "reduced" || matchMedia("(prefers-reduced-motion: reduce)").matches;
  // Only these fields participate in the daily skyline and tooltip. Do not keep
  // entire per-model usage histories alive after a new snapshot arrives.
  if (!axisChanged && state.theme === theme && state.reducedMotion === reducedMotion &&
      state.rows.length === rows.length &&
      rows.every(({ date, total }, i) => date === state.rows[i].date && total === state.rows[i].total)) return false;
  state.rows = rows.map(({ date, total }) => ({ date, total }));
  state.theme = theme;
  state.reducedMotion = reducedMotion;
  const pad = (new Date(rows[0]?.date + "T00:00:00Z").getUTCDay() + 6) % 7 || 0;
  const max = rows.reduce((high, row) => Math.max(high, Number(row.total) || 0), Number.EPSILON);
  const cells = state.rows.map((row, i) => {
    const cost = Math.max(0, Number(row.total) || 0);
    return {
      date: row.date, col: Math.floor((i + pad) / 7), row: (i + pad) % 7, cost,
      color: (window as any).usageView.heatColor(cost / max),
      intensity: Math.min(4, Math.ceil(cost / max * 4)),
      original: row,
    };
  });
  const monthLabels = rows.flatMap((row, i) => i === 0 || row.date.endsWith("-01")
    ? [{ col: Math.floor((i + pad) / 7), label: row.date.slice(0, 7) }] : []);
  state.controller.setData({
    cells, monthLabels, axisLabel: state.axisLabel, valueLabel: state.valueLabel,
    weeks: Math.ceil((rows.length + pad) / 7), metric: "cost", reducedMotion, animateEntry: false,
  });
  return true;
}

export function mountUsageSkyline(host: HTMLElement, rows: ActivityRow[], label: ChartState["label"],
    axisLabel = "Token", valueLabel: ChartState["valueLabel"] = value => String(Math.round(value))) {
  const state = controllers.get(host) ?? create(host, { rows: [], label, axisLabel, valueLabel });
  const axisChanged = state.axisLabel !== axisLabel;
  state.label = label;
  state.axisLabel = axisLabel;
  state.valueLabel = valueLabel;
  update(state, rows, axisChanged);
  return state.controller;
}

export function disposeUsageSkyline(host: HTMLElement) {
  (window as any).usageCharts?.dispose(host);
  controllers.delete(host);
}
