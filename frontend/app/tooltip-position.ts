export function placePoint(popup:HTMLElement,x:number,y:number,gap=8){
 popup.style.position='fixed';popup.style.left='0px';popup.style.top='0px';popup.style.maxHeight=(innerHeight-24)+'px';
 const r=popup.getBoundingClientRect(),scale=r.width/Math.max(1,parseFloat(getComputedStyle(popup).width))||1;
 const preferred=x+gap,above=y-gap-r.height;
 const left=Math.max(12,Math.min(gap===0?x:preferred+r.width<=innerWidth-12?preferred:x-gap-r.width,innerWidth-r.width-12)),top=gap===0?Math.min(y,innerHeight-r.height-12):above>=12?above:Math.min(innerHeight-r.height-12,y+gap);
 popup.style.left=(left-r.left)/scale+'px';popup.style.top=(Math.max(12,top)-r.top)/scale+'px';
}
