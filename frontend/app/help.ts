import './help.css';
import {placePoint} from './tooltip-position';
/** Explanatory prose becomes discoverable help; errors, permissions and unknown states stay visible. */
export function helpButton(text:string){const button=document.createElement('button');button.type='button';button.className='wb-help';button.dataset.help=text;button.setAttribute('aria-label','查看说明');button.innerHTML='<svg viewBox="0 0 16 16" fill="none" aria-hidden="true"><circle cx="8" cy="8" r="6.3"/><path d="M6.5 6a1.6 1.6 0 0 1 3.1.4c0 1.2-1.6 1.2-1.6 2.5M8 11.3h.01"/></svg>';return button;}
let tip:HTMLDivElement|null=null,active:HTMLElement|null=null;
function hide(){active?.removeAttribute('aria-describedby');active=null;tip?.remove();tip=null;}
function show(button:HTMLElement){hide();active=button;tip=document.createElement('div');tip.className='wb-help-tooltip';tip.id='workbench-help-tip';tip.role='tooltip';tip.textContent=button.dataset.help||'';(button.closest('dialog[open]')||document.body).append(tip);button.setAttribute('aria-describedby',tip.id);const r=button.getBoundingClientRect();placePoint(tip,r.left+r.width/2,r.top,8);}
document.addEventListener('pointerover',event=>{const b=(event.target as Element).closest<HTMLElement>('.wb-help');if(b&&b!==active)show(b);});
document.addEventListener('pointerout',event=>{if(active?.contains(event.target as Node)&&!active.contains((event as PointerEvent).relatedTarget as Node))hide();});
document.addEventListener('focusin',event=>{const b=(event.target as Element).closest<HTMLElement>('.wb-help');if(b)show(b);});
document.addEventListener('focusout',event=>{if(active?.contains(event.target as Node))hide();});
document.addEventListener('click',event=>{const b=(event.target as Element).closest<HTMLElement>('.wb-help');if(b){event.preventDefault();event.stopPropagation();if(active!==b)show(b);}});
document.addEventListener('keydown',event=>{if(event.key==='Escape')hide();});
window.addEventListener('resize',hide);document.addEventListener('scroll',()=>{const b=active;if(b&&document.activeElement===b)requestAnimationFrame(()=>{if(b.isConnected&&document.activeElement===b)show(b);});else hide();},true);
const prose='.control-heading>div>p,.wb-setting-switch>span>small,.usage-agent-cost-note,.usage-quota-daily p.meta,.backup-heading>div>p,.lingxi-avatar-editor>small,.skm-inline-note';
function annotate(root:ParentNode){
 const targets=[...(root instanceof Element&&root.matches(prose)?[root]:[]),...root.querySelectorAll(prose)];
 for(const node of targets){if(node.querySelector('a,input,button')||node.getAttribute('role')||!node.textContent?.trim()||/没有可用|不可读|失败|未返回|错误|无法|暂无/.test(node.textContent))continue;const parent=node.parentElement;const heading=node.matches('.skm-inline-note')?(parent?.querySelector('h2,h3,label')||node.previousElementSibling||parent):node.previousElementSibling||parent;const text=node.textContent.trim();if(heading&&!heading.querySelector('.wb-help'))heading.append(helpButton(text));node.remove();}
 for(const number of root.querySelectorAll<HTMLElement>('.usage-stat-card>strong[title]')){const label=number.previousElementSibling;if(!label)continue;let b=label.querySelector<HTMLElement>('.wb-help');if(!b){b=helpButton(number.title);label.append(b);}b.dataset.help=number.title;}
}
let queued=false;new MutationObserver(records=>{if(active&&!active.isConnected)hide();if(queued||records.every(r=>(r.target as Element).closest?.('.wb-help,.wb-help-tooltip')))return;queued=true;queueMicrotask(()=>{queued=false;annotate(document);});}).observe(document.documentElement,{childList:true,subtree:true,attributes:true,attributeFilter:['title']});
annotate(document);
