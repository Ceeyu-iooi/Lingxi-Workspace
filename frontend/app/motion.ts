// Shared presentation lifecycle; business values and persistence stay unchanged.
import './page-zoom';
import './overlay';
import '../../static/refinements.css';
import '../../static/interaction-surfaces.css';
const quiet = () => document.documentElement.dataset.motion === 'reduced' || matchMedia('(prefers-reduced-motion: reduce)').matches;
const ease = 'cubic-bezier(.22,1,.36,1)';
const nativeShow = HTMLDialogElement.prototype.showModal;
const nativeClose = HTMLDialogElement.prototype.close;
const closing = new WeakSet<HTMLDialogElement>();
let pointerActivation = false;
let activationTimer = 0;
document.addEventListener('click', event => {
  pointerActivation = event.detail > 0;
  clearTimeout(activationTimer);
  activationTimer = window.setTimeout(() => { pointerActivation = false; }, 0);
}, true);

function animateDialog(dialog: HTMLDialogElement, leaving = false) {
  const rest = { opacity: 1, transform: 'scale(1)' };
  const faded = { opacity: 0, transform: 'scale(.98)' };
  const animations = dialog.getAnimations();
  const interrupted = animations.length && getComputedStyle(dialog);
  const initial = interrupted ? {opacity: interrupted.opacity, transform: interrupted.transform} : leaving ? rest : faded;
  animations.forEach(animation => animation.cancel());
  return dialog.animate([initial, leaving ? faded : rest], {
    duration: leaving ? 120 : 180,
    easing: ease,
  }).finished.catch(() => {});
}
const dragDisposers=new WeakMap<HTMLDialogElement,()=>void>();
function draggable(dialog:HTMLDialogElement,header:HTMLElement){
 dragDisposers.get(dialog)?.();let x=0,y=0,startX=0,startY=0,baseX=0,baseY=0,id:number|null=null,frame=0;
 const abort=new AbortController();
 const paint=()=>{frame=0;const rect=dialog.getBoundingClientRect(),scale=rect.width/Math.max(1,dialog.offsetWidth)||1;dialog.style.translate=`${x/scale}px ${y/scale}px`;};
 const clamp=()=>{if(!dialog.open||closing.has(dialog)||dialog.getAnimations().some(animation=>animation.pending||animation.playState==='running'))return;const rect=dialog.getBoundingClientRect();x+=Math.max(12-rect.left,Math.min(0,innerWidth-12-rect.right));y+=Math.max(12-rect.top,Math.min(0,innerHeight-12-rect.bottom));paint();};
 header.addEventListener('pointerdown',event=>{if(event.button!==0||(event.target as Element).closest('button,a,input,select,textarea,summary,[role=button]'))return;dialog.getAnimations().forEach(animation=>animation.cancel());startX=event.clientX;startY=event.clientY;baseX=x;baseY=y;id=event.pointerId;header.setPointerCapture(id);dialog.dataset.dragging='';event.preventDefault();},{signal:abort.signal});
 header.addEventListener('pointermove',event=>{if(id!==event.pointerId)return;const rect=dialog.getBoundingClientRect();x=Math.max(x+12-rect.left,Math.min(baseX+event.clientX-startX,x+innerWidth-12-rect.right));y=Math.max(y+12-rect.top,Math.min(baseY+event.clientY-startY,y+innerHeight-12-rect.bottom));if(!frame)frame=requestAnimationFrame(paint);},{signal:abort.signal});
 const finish=()=>{id=null;delete dialog.dataset.dragging;};header.addEventListener('pointerup',finish,{signal:abort.signal});header.addEventListener('pointercancel',finish,{signal:abort.signal});header.addEventListener('lostpointercapture',finish,{signal:abort.signal});window.addEventListener('resize',clamp,{signal:abort.signal});
 const observer=new MutationObserver(()=>{if(id===null)clamp();});observer.observe(document.documentElement,{attributes:true,attributeFilter:['style','data-ui-scale']});
 const dispose=()=>{abort.abort();observer.disconnect();cancelAnimationFrame(frame);dialog.style.removeProperty('translate');dragDisposers.delete(dialog);};dialog.addEventListener('close',dispose,{once:true});dragDisposers.set(dialog,dispose);return clamp;
}
HTMLDialogElement.prototype.showModal = function () {
  const header=this.querySelector<HTMLElement>('.control-dialog-head,.settings-center-head,.wb-dialog-head');
  if(header&&!header.querySelector('.lingxi-window-logo')){const logo=document.createElement('img');logo.className='lingxi-window-logo';logo.src='assets/lingxi-logo.svg';logo.alt='灵犀';header.prepend(logo);}
  if(header&&!header.querySelector('.dialog-brand-title')){const title=header.querySelector('h2,h3'),logo=header.querySelector('.lingxi-window-logo');if(title&&logo){const group=document.createElement('div');group.className='dialog-brand-title';header.prepend(group);group.append(logo,title);}}
  if (!(this as any)._motionCancelInstalled) {
    (this as any)._motionCancelInstalled=true;
    this.addEventListener('cancel',event=>{if(!event.defaultPrevented){event.preventDefault();this.close();}});
  }
  this.querySelectorAll('.control-dialog-actions,.wb-dialog-foot').forEach(footer=>{const buttons=[...footer.children].filter(child=>child instanceof HTMLButtonElement);buttons.sort((a,b)=>Number(a.classList.contains('btn')&&!a.classList.contains('ghost')&&!a.classList.contains('danger'))-Number(b.classList.contains('btn')&&!b.classList.contains('ghost')&&!b.classList.contains('danger'))).forEach(button=>footer.append(button));});
  nativeShow.call(this);
  const clamp=header&&!this.classList.contains('valuation-modal')?draggable(this,header):undefined;
  if (pointerActivation && !(this as any)._skipMotion && !quiet()) {
    void animateDialog(this).then(() => clamp?.());
  } else clamp?.();
};
HTMLDialogElement.prototype.close = function (value?: string) {
  if (!this.open || closing.has(this)) return;
  closing.add(this);
  const finish = () => { closing.delete(this); if (this.open) nativeClose.call(this, value); };
  if (!pointerActivation || quiet() || (this as any)._skipMotion) finish();
  else void animateDialog(this, true).then(finish);
};
function rows(root: HTMLElement, scrolling = false, _keepVisible = false) {
  // Work surfaces stay visible while scrolling. A short arrival belongs to the
  // whole destination rather than a cascade that repeatedly hides its controls.
  if (quiet() || scrolling) return () => {};
  const animation = root.animate(
    [{ opacity: .92, transform: 'translateY(4px)' }, { opacity: 1, transform: 'none' }],
    { duration: 180, easing: ease },
  );
  const stop = () => { if (quiet()) animation.cancel(); };
  const media = matchMedia('(prefers-reduced-motion: reduce)');
  media.addEventListener('change', stop);
  const preferences = new MutationObserver(stop);
  preferences.observe(document.documentElement, { attributes: true, attributeFilter: ['data-motion'] });
  return () => { animation.cancel(); preferences.disconnect(); media.removeEventListener('change', stop); };
}

/** Keep a single highlight behind the live, reorderable controls. CSS offsets
 * remain in the rail's coordinates at every page zoom and scroll position. */
function navigationRail(track: HTMLElement, vertical = false) {
  const selector = vertical ? '.nav-item.on' : '[role="tab"][aria-selected="true"]';
  let previous: HTMLElement | null = null;
  const align = () => {
    const selected = track.querySelector<HTMLElement>(selector);
    if (vertical && selected !== previous) {
      previous?.removeAttribute('aria-current');
      selected?.setAttribute('aria-current', 'page');
    }
    const changed = selected !== previous;
    previous = selected;
    if (!selected?.offsetWidth) {
      track.removeAttribute('data-rail');
      return;
    }
    const { offsetLeft: x, offsetTop: y, offsetWidth: width, offsetHeight: height } = selected;
    const start = vertical ? y : x;
    const size = vertical ? height : width;
    const scroll = vertical ? track.scrollTop : track.scrollLeft;
    const viewport = vertical ? track.clientHeight : track.clientWidth;
    const inset = vertical ? 0 : 4;
    const delta = start < scroll + inset ? start - scroll - inset
      : Math.max(0, start + size + inset - scroll - viewport);
    track.style.setProperty('--rail-x', x + 'px');
    track.style.setProperty('--rail-y', y + 'px');
    track.style.setProperty('--rail-w', width + 'px');
    track.style.setProperty('--rail-h', height + 'px');
    const mounted = track.hasAttribute('data-rail');
    track.dataset.rail = vertical ? 'side' : 'tabs';
    if (delta) track.scrollBy({
      left: vertical ? 0 : delta, top: vertical ? delta : 0,
      behavior: changed && mounted && !quiet() ? 'smooth' : 'instant',
    });
  };
  const resize = new ResizeObserver(align);
  resize.observe(track);
  for (const item of track.children) resize.observe(item);
  const state = new MutationObserver(align);
  state.observe(track, {
    childList: true, subtree: true, attributes: true,
    attributeFilter: [vertical ? 'class' : 'aria-selected'],
  });
  align();
  return () => { resize.disconnect(); state.disconnect(); };
}

(window as any).WorkbenchMotion = {rows,quiet,navigationRail,closeNow(dialog: HTMLDialogElement){(dialog as any)._skipMotion=true;nativeClose.call(dialog);delete (dialog as any)._skipMotion;}};
export { rows, quiet };
