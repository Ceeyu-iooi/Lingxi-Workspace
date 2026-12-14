import type {JsonObject} from './profile.ts';
import {ExactSum} from './exact-sum.ts';
/** Each response is assigned to its reported Shanghai timestamp; no redistribution of daily totals. */
export function hourlyUsage(rows:Iterable<JsonObject>){
 const bins=Array.from({length:168},(_,index)=>({weekday:Math.floor(index/24),hour:index%24,total:0n,cost:new ExactSum(),requests:0,unknownTokens:0,unpricedRequests:0}));
 for(const row of rows){const at=Date.parse(row.at);if(!Number.isFinite(at))continue;const date=new Date(at+28800000),bin=bins[date.getUTCDay()*24+date.getUTCHours()];bin.requests++;if(row.total==null)bin.unknownTokens++;else bin.total+=BigInt(row.total);if(row.cost==null)bin.unpricedRequests++;else bin.cost.add(row.cost);}
 return bins.map(bin=>({...bin,total:bin.unknownTokens===bin.requests&&bin.requests?null:bin.total<=BigInt(Number.MAX_SAFE_INTEGER)?Number(bin.total):bin.total.toString(),cost:bin.requests&&bin.unpricedRequests===bin.requests?null:bin.cost.result()??'0'}));
}
