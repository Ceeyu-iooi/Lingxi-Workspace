/** Numeric interpolation shared by usage metrics and the taskbar panel. */
const counters = new WeakMap<HTMLElement,{value:number;frame:number;cancel:()=>void}>();
export function animateCount(node:HTMLElement,target:number|null,format:(value:number|null)=>string,replay=false,quiet=false){
 const exact=exactCounters.get(node);if(exact){cancelAnimationFrame(exact.frame);exactCounters.delete(node);}
 const old=counters.get(node);old?.cancel();
 const from=replay?0:old?.value??target;
 const state={value:from??0,frame:0,cancel:()=>{cancelAnimationFrame(state.frame);motion?.cancel()}};
 let motion:Animation|undefined;
 counters.set(node,state);
 const paint=(value:number|null)=>{state.value=value??0;node.textContent=format(value)};
 if(target===null||!Number.isFinite(target)||from===null||quiet||!old&&!replay||from===target){paint(target);return state.cancel}
 if(replay)motion=node.animate([{transform:'translateY(4px)'},{transform:'translateY(0)'}],{duration:280,easing:'cubic-bezier(.2,.7,.3,1)'});
 const start=performance.now();
 const tick=(now:number)=>{if(!node.isConnected)return;const p=Math.min(1,(now-start)/280);paint(p===1?target:from+(target-from)*(1-(1-p)**3));if(p<1)state.frame=requestAnimationFrame(tick)};
 state.frame=requestAnimationFrame(tick);return state.cancel;
}

/** Same numeric progression for integers beyond Number's exact range. */
const exactCounters=new WeakMap<HTMLElement,{value:bigint;frame:number}>();
export function animateExactCount(node:HTMLElement,text:string,format:(value:string)=>string,replay=false,quiet=false){
 counters.get(node)?.cancel();counters.delete(node);
 const old=exactCounters.get(node);if(old)cancelAnimationFrame(old.frame);
 const target=BigInt(text),from=replay?0n:old?.value??target,state={value:from,frame:0};exactCounters.set(node,state);
 const paint=(value:bigint)=>{state.value=value;node.textContent=format(value.toString());};
 if(quiet||from===target){paint(target);return;}
 const start=performance.now(),tick=(now:number)=>{if(!node.isConnected)return;const p=Math.min(1,(now-start)/280),part=BigInt(Math.round((1-(1-p)**3)*1000000));paint(p===1?target:from+(target-from)*part/1000000n);if(p<1)state.frame=requestAnimationFrame(tick);};state.frame=requestAnimationFrame(tick);
}
