import "./usage-activity-morph.css";
import { mountUsageSkyline, disposeUsageSkyline } from "./usage-skyline";

type Daily = { date: string; total: string | number | null };
type Pose = "plane" | "morph" | "space";

/** Map dates (not array offsets) to their actual boxes including horizontal scroll.
 * One batched layout read per transition/resize; never once per animation frame. */
function planeLayout(stage: HTMLElement) {
  const origin = stage.getBoundingClientRect();
  return new Map(Array.from(stage.querySelectorAll<HTMLElement>(".usage-cell[data-date]"), cell => {
    const r = cell.getBoundingClientRect();
    return [cell.dataset.date!, {x:r.left-origin.left,y:r.top-origin.top,w:r.width,h:r.height,color:cell.style.backgroundColor}];
  }));
}

export function presentActivity(stage: HTMLElement, toSpace: boolean, rows: Daily[], label: (row: Daily) => string,
    axis: string, valueLabel: (value:number) => string, reduced: boolean) {
  const flat = stage.querySelector<HTMLElement>(".usage-activity-flat")!;
  const sky = stage.querySelector<HTMLElement>(".usage-skyline")!;
  const reset = stage.querySelector<HTMLButtonElement>(".usage-skyline-reset")!;
  if (!toSpace && sky.hidden) return;
  const fresh = sky.hidden;
  sky.hidden = false;
  const chart = mountUsageSkyline(sky, rows, label, axis, valueLabel);
  const setPose = (pose:Pose) => {
    stage.dataset.pose = pose;
    flat.inert = pose !== "plane";
    sky.inert = pose !== "space";
    reset.hidden = pose !== "space";
    if (pose==="plane") { sky.hidden=true;reset.onclick=null;disposeUsageSkyline(sky); }
  };
  if (stage.dataset.target === (toSpace?"space":"plane") && !fresh && !reduced) return;
  stage.dataset.target = toSpace?"space":"plane";
  reset.onclick=()=>chart.resetCamera();
  chart.morphView(toSpace, fresh, reduced, () => planeLayout(stage), setPose);
}
