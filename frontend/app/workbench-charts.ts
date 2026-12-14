/** One keyboard stop per matrix; arrow navigation and the live readout match pointer inspection. */
export function inspectMatrix(host: HTMLElement, report: (button: HTMLButtonElement) => void, width: number, signal?: AbortSignal) {
  const cells = Array.from(host.querySelectorAll<HTMLButtonElement>("button[data-cell]"));
  // Calendar rows render Monday-first; the week seam and Home/End are chronological.
  const calendar = cells[0]?.hasAttribute("data-column");
  if (calendar) cells.sort((a,b) => (a.dataset.cell || "").localeCompare(b.dataset.cell || ""));
  const select = (button: HTMLButtonElement, focus = false) => {
    const previous = host.querySelector<HTMLButtonElement>('[data-cell][tabindex="0"]');
    if (previous && previous !== button) previous.tabIndex = -1;
    button.tabIndex = 0;
    if (focus) { button.focus({preventScroll:true}); button.scrollIntoView({block:'nearest',inline:'nearest'}); }
    report(button);
  };
  host.addEventListener("focusin", event => {
    if (event.target instanceof HTMLButtonElement) select(event.target);
  },{signal});
  host.onpointerover = event => {
    const button = (event.target as Element).closest<HTMLButtonElement>("[data-cell]");
    if (button) report(button);
  };
  host.onpointerleave = () => {
    const button = host.querySelector<HTMLButtonElement>('[data-cell][tabindex="0"]');
    if (button) report(button);
  };
  host.onkeydown = event => {
    if (!(event.target instanceof HTMLButtonElement)) return;
    const i = cells.indexOf(event.target);
    const x = calendar ? width : 1, y = calendar ? 1 : width;
    const position: Record<string,number> = {
      ArrowRight:i+x, ArrowLeft:i-x, ArrowDown:i+y, ArrowUp:i-y, Home:0, End:cells.length-1
    };
    if (i < 0 || !Object.hasOwn(position,event.key)) return;
    event.preventDefault();
    const next=cells[position[event.key]];
    if (next) select(next,true);
  };
}

export function segmentedBar(fraction: number) {
  const percent = Math.min(100, Math.max(0, fraction * 100)) || 0;
  return `<span class="lx-rank-bar" aria-hidden="true"><i style="width:${percent}%"></i></span>`;
}

export function heatLevel(count: number | null, peak: number) {
  return count == null ? "missing" : count <= 0 ? "0" : String(Math.max(1,Math.ceil(4*count/Math.max(1,peak))));
}
