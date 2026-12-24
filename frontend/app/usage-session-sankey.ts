import { compactCount, formatCount } from '../../src/shared/session-usage';
import { sessionFlowData, type FlowProject, type FlowLeaf } from './usage-session-flow-data';
import './usage-session-sankey.css';

const enc=(v:unknown)=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
const tones=['#4387ce','#46a590','#ab7dd3','#df9961','#689d71','#cb789f','#738cac'];
let chartId=0;
const fraction=(a:bigint,b:bigint)=>b?Number(a*1000000000n/b)/1e9:0;
interface Target { name:string; source:string; group:number; leaf:number; row:FlowLeaf }
const band=(x:number,y:number,ex:number,ey:number,w:number)=>{
  const a=x+(ex-x)*.55,b=x+(ex-x)*.45;
  return `M${x} ${y} C${a} ${y} ${b} ${ey} ${ex} ${ey} v${w} C${b} ${ey+w} ${a} ${y+w} ${x} ${y+w} Z`;
};
export function renderSessionSankey(host:HTMLElement,projects:FlowProject[]) {
  const {value,groups,unknown,zeros}=sessionFlowData(projects);
  const note=[unknown ? `${unknown} 个会话未报告 Token，不计入流宽` : '',zeros ? `${zeros} 个会话为 0 Token` : ''].filter(Boolean).join(' · ');
  const title=unknown?'已知 Token':'总 Token';
  if (!value) {
    host.innerHTML=`<div class="session-flow-empty" role="status"><b>${unknown?'暂无已报告的正值':'暂无 Token 流量'}</b>${note?'<span>'+enc(note)+'</span>':''}</div>`;
    return;
  }
  const id='session-flow-'+(++chartId);
  const W=820, x0=12, x1=288,x2=582, bar=7;
  const count=groups.reduce((n,g)=>n+g.leaves.length,0);
  const mass=Math.max(96,Math.min(184,96+count*4)),pad=18,gap=14;
  const H=mass+count*pad+(groups.length-1)*gap+12;
  const targets:Target[]=[],bands:string[]=[],nodes:string[]=[],defs:string[]=[];
  const register=(t:Target)=>{targets.push(t);return targets.length-1};
  const appendBand=(d:string,key:number,gradient:string)=>bands.push(`<path class="session-flow-band" data-key="${key}" d="${d}" fill="url(#${id}-${gradient})"/>`);
  const node=(x:number,y:number,h:number,key:number,color:string,label:string,width:number)=>{
    const r=targets[key],end=Math.max(.45,h),cy=y+h/2;
    // Each leaf has its own readable row even when the ribbon is subpixel.
    nodes.push(`<g class="session-flow-node" tabindex="0" role="button" data-key="${key}" aria-label="${enc(r.source+' → '+r.name+'，'+formatCount(r.row.value.toString())+' Token')}">
      <rect class="session-flow-hit" x="${x-2}" y="${cy-Math.max(17,end)/2}" width="${width}" height="${Math.max(17,end)}" rx="3"/>
      <rect x="${x}" y="${y}" width="${bar}" height="${end}" rx="2.5" fill="${color}"/>
      <svg x="${x+12}" y="${cy-10}" width="${width-14}" height="20" overflow="hidden"><text y="14">${enc(label)}</text></svg></g>`);
  };
  let sy=(H-mass)/2, cursor=6;
  const total:FlowLeaf={label:title,value,requests:groups.reduce((n,g)=>n+g.requests,0)};
  const root=register({name:title,source:'筛选范围',row:total,group:-1,leaf:-1});
  node(x0,(H-mass)/2,mass,root,'#5894c7',title,126);
  groups.forEach((g,i)=>{
    const color=tones[i%tones.length], gh=mass*fraction(g.value,value);
    const gy=cursor+g.leaves.length*pad/2;
    defs.push(`<linearGradient id="${id}-a${i}" x1="0" x2="1" y1="0" y2="0" gradientUnits="objectBoundingBox"><stop stop-color="#739dcc"/><stop offset="1" stop-color="${color}"/></linearGradient><linearGradient id="${id}-b${i}"><stop stop-color="${color}"/><stop offset="1" stop-color="${color}" stop-opacity=".57"/></linearGradient>`);
    const project=register({source:title,name:g.label,row:g,group:i,leaf:-1});
    appendBand(band(x0+bar,sy,x1,gy,gh),project,'a'+i);sy+=gh;
    node(x1,gy,gh,project,color,g.label,230);
    let source=gy;
    g.leaves.forEach((leaf,j)=>{
      const h=mass*fraction(leaf.value,value), ey=cursor+pad/2;
      const k=register({source:g.label,name:leaf.label,row:leaf,group:i,leaf:j});
      appendBand(band(x1+bar,source,x2,ey,h),k,'b'+i);
      node(x2,ey,h,k,color,leaf.label,222);
      cursor+=h+pad;source+=h;
    });
    cursor+=gap;
  });
  host.innerHTML=`<div class="session-flow-meta"><span><i></i>Token 流向</span><strong title="${formatCount(value.toString())}">${enc(compactCount(value.toString()))} <small>Token</small></strong></div>
  <div class="session-flow-scroll" role="region" tabindex="0" aria-label="会话桑基图，可横向滚动">
    <div class="session-flow-inner"><div class="session-flow-columns"><span>汇总</span><span>项目</span><span>会话</span></div>
    <svg class="session-flow-svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="group" aria-label="Token 用量从汇总经项目流向会话"><defs>${defs.join('')}</defs>${bands.join('')}${nodes.join('')}</svg></div>
  </div><div class="session-flow-tip" hidden aria-live="polite"></div>${note?`<p class="session-flow-note">${enc(note)}</p>`:''}`;
  const tip=host.querySelector<HTMLElement>('.session-flow-tip')!;
  const svg=host.querySelector<SVGSVGElement>('.session-flow-svg')!;
  const marks=Array.from(svg.querySelectorAll<SVGElement>('[data-key]'));
  const keyOf=(el:Element|null)=>el && svg.contains(el) ? el.closest('[data-key]')?.getAttribute('data-key') : null;
  let pinned:string|undefined;
  function show(key:string|null|undefined,e?:PointerEvent) {
    const t=key!=null ? targets[Number(key)]:null;
    if(!t){for(const mark of marks)mark.classList.remove('muted','lit');tip.hidden=true;return;}
    for(const mark of marks){
      const other=targets[Number(mark.dataset.key)];
      const match=t.group<0||other.group<0||(other.group===t.group&&(other.leaf<0||t.leaf<0||t.leaf===other.leaf));
      mark.classList.toggle('muted',!match);mark.classList.toggle('lit',match);
    }
    tip.innerHTML=`<span>${enc(t.source)} → ${enc(t.name)}</span><b>${formatCount(t.row.value.toString())} Token</b><small>${formatCount(t.row.requests)} 次请求 · ${(fraction(t.row.value,value)*100).toFixed(1)}% ${unknown?'已知用量':'总量'}</small>`;
    tip.hidden=false;
    const bounds=host.getBoundingClientRect();
    const focus=svg.querySelector('g[data-key="'+key+'"]')!.getBoundingClientRect();
    const x=(e?e.clientX:focus.left)-bounds.left+12,y=(e?e.clientY:focus.bottom)-bounds.top+8;
    tip.style.left=Math.max(4,Math.min(bounds.width-tip.offsetWidth-4,x))+'px';
    tip.style.top=Math.max(4,Math.min(bounds.height-tip.offsetHeight-4,y))+'px';
  }
  svg.onpointerover=e=>{if(!pinned) show(keyOf(e.target as Element),e);};
  svg.onpointerleave=()=>{if(!pinned)show(keyOf(document.activeElement));};
  svg.addEventListener('focusin',e=>{pinned=undefined;show(keyOf(e.target as Element));});
  svg.addEventListener('focusout',e=>{if(!pinned)show(keyOf(e.relatedTarget as Element|null));});
  svg.onclick=e=>{const k=keyOf(e.target as Element);pinned=k&&k!==pinned?k:undefined;show(pinned);};
  svg.onkeydown=e=>{
    const k=keyOf(e.target as Element);
    if(e.key==='Escape'){pinned=undefined;show(null);}
    if(k!=null&&(e.key===' '||e.key==='Enter')){e.preventDefault();pinned=pinned===k?undefined:k;show(pinned);}
  };
}