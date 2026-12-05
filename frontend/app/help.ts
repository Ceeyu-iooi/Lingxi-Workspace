import './help.css';
import {placePoint} from './tooltip-position';
/** Explanatory prose becomes discoverable help; errors, permissions and unknown states stay visible. */
export function helpButton(text:string){const button=document.createElement('button');button.type='button';button.className='wb-help';button.dataset.help=text;button.setAttribute('aria-label','查看说明');button.innerHTML='<svg viewBox="0 0 16 16" fill="none" aria-hidden="true"><circle cx="8" cy="8" r="6.3"/><path d="M6.5 6a1.6 1.6 0 0 1 3.1.4c0 1.2-1.6 1.2-1.6 2.5M8 11.3h.01"/></svg>';return button;}
let tip:HTMLDivElement|null=null,active:HTMLElement|null=null;
function hide(){active?.removeAttribute('aria-describedby');active=null;tip?.remove();tip=null;}
function show(button:HTMLElement,point?:{x:number;y:number}){hide();active=button;tip=document.createElement('div');tip.className='wb-help-tooltip';tip.id='workbench-help-tip';tip.role='tooltip';tip.textContent=button.dataset.help||'';(button.closest('dialog[open]')||document.body).append(tip);button.setAttribute('aria-describedby',tip.id);const r=button.getBoundingClientRect();placePoint(tip,point?.x??r.right,point?.y??r.top,8);}
document.addEventListener('pointerover',event=>{const b=(event.target as Element).closest<HTMLElement>('.wb-help');if(b&&b!==active)show(b,{x:event.clientX,y:event.clientY});});
document.addEventListener('pointermove',event=>{if(active?.contains(event.target as Node)&&tip)placePoint(tip,event.clientX,event.clientY,8);});
document.addEventListener('pointerout',event=>{if(active?.contains(event.target as Node)&&!active.contains((event as PointerEvent).relatedTarget as Node))hide();});
document.addEventListener('focusin',event=>{const b=(event.target as Element).closest<HTMLElement>('.wb-help');if(b)show(b);});
document.addEventListener('focusout',event=>{if(active?.contains(event.target as Node))hide();});
document.addEventListener('click',event=>{const b=(event.target as Element).closest<HTMLElement>('.wb-help');if(b){event.preventDefault();event.stopPropagation();if(b.dataset.helpAction==='prices'){hide();b.dispatchEvent(new CustomEvent('usage-prices',{bubbles:true}));return;}if(active!==b)show(b);}});
document.addEventListener('keydown',event=>{if(event.key==='Escape')hide();});
window.addEventListener('resize',hide);document.addEventListener('scroll',()=>{const b=active;if(b&&document.activeElement===b)requestAnimationFrame(()=>{if(b.isConnected&&document.activeElement===b)show(b);});else hide();},true);
const prose='.control-heading>div>p,.wb-setting-switch>span>small,.usage-agent-cost-note,.usage-quota-daily p.meta,.backup-heading>div>p,.lingxi-avatar-editor>small,.skm-inline-note,.current-price-note,.current-price-table>header>div>p:not([data-price-unit])';
function annotate(root:ParentNode){
 const targets=[...(root instanceof Element&&root.matches(prose)?[root]:[]),...root.querySelectorAll(prose)];
 for(const node of targets){if(node.querySelector('a,input,button')||node.getAttribute('role')||!node.textContent?.trim()||/没有可用|不可读|失败|未返回|错误|无法|暂无/.test(node.textContent))continue;const parent=node.parentElement;const heading=node.matches('.skm-inline-note')?(parent?.querySelector('h2,h3,label')||node.previousElementSibling||parent):node.previousElementSibling||parent;const text=node.textContent.trim();if(heading&&!heading.querySelector('.wb-help'))heading.append(helpButton(text));node.remove();}
 for(const number of root.querySelectorAll<HTMLElement>('.usage-stat-card>strong[title]')){const label=number.previousElementSibling;if(!label)continue;let text=number.title;if(/^[\d,.\s]+$/.test(text)){number.removeAttribute('title');continue;}if(number.matches('[data-summary-cost]'))text='按当前单价估算，点击查看本范围模型价格。';else if(number.matches('[data-stat=active]'))text='重叠时间只算一次。';else if(number.matches('[data-stat=work]'))text='并行请求分别计时。';let b=label.querySelector<HTMLElement>('.wb-help');if(!b){b=helpButton(text);label.append(b);}b.dataset.help=text;if(number.matches('[data-summary-cost]')){b.dataset.helpAction='prices';b.setAttribute('aria-label','查看本范围模型价格');}number.removeAttribute('title');}
}
const pending=new Set<Element>();let queued=false;
new MutationObserver(records=>{
 if(active&&!active.isConnected)hide();
 for(const record of records){
  const target=record.target as Element;
  if(target.closest?.('.wb-help,.wb-help-tooltip'))continue;
  if(record.type==='attributes'){if(target.matches('.usage-stat-card>strong[title]'))pending.add(target.parentElement!);}
  else {
   // Numeric RAF updates add text nodes. They must not rescan the entire app.
   if(target.matches?.(prose))pending.add(target);
   for(const node of record.addedNodes)if(node instanceof Element&&!node.matches('.wb-help,.wb-help-tooltip'))pending.add(node);
  }
 }
 if(queued||!pending.size)return;queued=true;
 queueMicrotask(()=>{queued=false;const roots=[...pending];pending.clear();for(const root of roots)if(root.isConnected&&!roots.some(other=>other!==root&&other.contains(root)))annotate(root);});
}).observe(document.documentElement,{childList:true,subtree:true,attributes:true,attributeFilter:['title']});
annotate(document);
