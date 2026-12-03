import '../../static/vendor/token-monitor/activity-skyline3d.js';
const controllers=new WeakMap<HTMLElement,any>();
export function mountUsageSkyline(host:HTMLElement,rows:any[],label:(row:any)=>string,axisLabel="Token",valueLabel:(value:number)=>string=value=>String(Math.round(value))){
 let state=controllers.get(host);if(!state){const charts=(window as any).usageCharts,tip=charts.tooltip(host);let pointer:{x:number;y:number}|null=null;
 const controller=(window as any).TokenMonitorActivitySkyline3D.createSkylineController(host,{onHover:(hit:any)=>{if(!hit){tip.hide();return;}const row=hit.cell.original;tip.show(state.label(row),pointer?.x??hit.anchorRect.left,pointer?.y??hit.anchorRect.top);},onInteract:()=>tip.hide()});
 const canvas=host.querySelector('canvas')!;canvas.setAttribute('aria-label','每日活动3D柱状图，方向键旋转，Shift方向键平移，加减缩放，0重置');canvas.removeAttribute('aria-labelledby');canvas.removeAttribute('aria-describedby');
 const abort=new AbortController();canvas.addEventListener('pointermove',event=>{pointer={x:event.clientX,y:event.clientY};},{capture:true,signal:abort.signal});canvas.addEventListener('keydown',()=>{pointer=null;},{signal:abort.signal});
 const observer=new ResizeObserver(()=>controller.resize());observer.observe(host);const theme=new MutationObserver(()=>{if(state?.rows)mountUsageSkyline(host,state.rows,state.label,state.axisLabel,state.valueLabel);else controller.refreshTheme();});theme.observe(document.documentElement,{attributes:true,attributeFilter:['data-theme','class','style']});
 state={controller,label};controllers.set(host,state);charts.track(host,()=>{abort.abort();observer.disconnect();theme.disconnect();controller.destroy();controllers.delete(host);tip.hide();});}
 state.label=label;state.rows=rows;state.axisLabel=axisLabel;state.valueLabel=valueLabel;
 const pad=(new Date(rows[0]?.date+'T00:00:00Z').getUTCDay()+6)%7||0,max=Math.max(1,...rows.map(row=>Number(row.total)||0));
 const cells=rows.map((row,i)=>({date:row.date,col:Math.floor((i+pad)/7),row:(i+pad)%7,cost:Math.max(0,Number(row.total)||0),color:(window as any).usageView.heatColor(Math.max(0,Number(row.total)||0)/max),intensity:row.total==null?0:Math.max(0,Math.min(4,Math.ceil(Number(row.total)/max*4))),original:row}));
 const monthLabels=rows.flatMap((row,i)=>i===0||row.date.endsWith('-01')?[{col:Math.floor((i+pad)/7),label:row.date.slice(0,7)}]:[]);
 state.controller.setData({cells,monthLabels,monthLabel:(m:any)=>m.label,axisLabel,valueLabel,weeks:Math.ceil((rows.length+pad)/7),metric:'cost',reducedMotion:document.documentElement.dataset.motion==='reduced'||matchMedia('(prefers-reduced-motion:reduce)').matches,animateEntry:false});
 return state.controller;
}
export function disposeUsageSkyline(host:HTMLElement){(window as any).usageCharts?.dispose(host);controllers.delete(host);}
