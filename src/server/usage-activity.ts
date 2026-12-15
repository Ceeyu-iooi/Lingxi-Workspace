import {hash,type ProfileStore,type JsonObject} from './profile.ts';
import {addDays,shanghaiDay} from './usage-summary.ts';
import {localAgentIds,isLocalAgent} from '../shared/local-agent-sources.ts';
const union=(rows:[number,number][])=>{let start=0,end=0,sum=0;for(const [a,b]of rows.sort((x,y)=>x[0]-y[0])){if(a>end){sum+=Math.max(0,end-start);start=a;end=b;}else end=Math.max(end,b);}return sum+Math.max(0,end-start);};
export class UsageActivity{
 private revision: number|string|undefined;
 private intervals: JsonObject[]|undefined;
 /** Hot interval metadata only; no evidence payloads or per-filter SQL rescans. */
 private readIntervals(version:number|string):JsonObject[]{
  if(this.revision===version&&this.intervals)return this.intervals;
  this.intervals=undefined;this.revision=version;
  const rows=this.p.db.prepare("SELECT source,session,model,provider,project,start_at,end_at FROM usage_activity WHERE owner=? AND (kind!='request' OR EXISTS(SELECT 1 FROM events e WHERE e.owner=usage_activity.owner AND e.id=substr(usage_activity.id,9)))").all(this.p.owner) as JsonObject[];
  const parsed:JsonObject[]=rows.map(row=>({...row,from:Date.parse(row.start_at),to:Date.parse(row.end_at)}));
  // Keep metadata bounded. Oversized Profiles still use the same exact path.
  if(rows.length<=24000)this.intervals=parsed;
  return parsed;
 }
 constructor(private p:ProfileStore){const db=p.db;db.exec('CREATE TABLE IF NOT EXISTS usage_activity(owner TEXT,id TEXT,source TEXT,session TEXT,model TEXT,provider TEXT,project TEXT,start_at TEXT,end_at TEXT,kind TEXT,PRIMARY KEY(owner,id));CREATE INDEX IF NOT EXISTS activity_range ON usage_activity(owner,end_at,start_at);');for(const op of ['INSERT','UPDATE','DELETE']){const row=op==='DELETE'?'OLD':'NEW';db.exec(`CREATE TRIGGER IF NOT EXISTS activity_${op.toLowerCase()} AFTER ${op} ON usage_activity BEGIN INSERT INTO usage_versions(owner,version) VALUES(${row}.owner,1) ON CONFLICT(owner) DO UPDATE SET version=version+1; END;`);}}
 put(row:JsonObject){const start=Date.parse(row.startAt),end=Date.parse(row.endAt);if(!isLocalAgent(row.source)||!Number.isFinite(start)||!Number.isFinite(end)||end<start||end-start>7*86400000)return;const p=this.p,id=String(row.id||hash(JSON.stringify([row.source,row.session,row.startAt,row.endAt,row.kind]))),values=[p.owner,id,row.source,row.session||'',row.model||'',row.provider||'',row.project||'',new Date(start).toISOString(),new Date(end).toISOString(),row.kind||'request'];const previous=p.db.prepare('SELECT * FROM usage_activity WHERE owner=? AND id=?').get(p.owner,id);if(previous&&JSON.stringify(Object.values(previous))===JSON.stringify(values))return;p.db.prepare('INSERT OR REPLACE INTO usage_activity VALUES(?,?,?,?,?,?,?,?,?,?)').run(...values);}
 hourly(params:JsonObject,range:{start:string;end:string},version:number|string){
  const start=params.period==='24h'?Date.now()-86400000:Date.parse(addDays(range.start,-1)+'T16:00:00Z'),end=Date.parse(range.end+'T16:00:00Z'),models=new Set(params.models||(params.model?[params.model]:[])),hours=new Map<number,[number,number][]>();
  for(const row of this.readIntervals(version)){if(!isLocalAgent(row.source)||params.connection_id||isLocalAgent(params.scope)&&row.source!==params.scope||['source','provider','project'].some(key=>params[key]&&row[key]!==params[key])||models.size&&!models.has(row.model))continue;const from=Math.max(start,row.from),to=Math.min(end,row.to);for(let h=Math.floor(from/3600000);h<=Math.floor((to-1)/3600000);h++){const lo=Math.max(from,h*3600000),hi=Math.min(to,(h+1)*3600000);if(hi>lo)(hours.get(h)||hours.set(h,[]).get(h)!).push([lo,hi]);}}
  const bins=Array.from({length:168},()=>({durationMs:null as number|null,intervals:0}));for(const [hour,intervals]of hours){const d=new Date(hour*3600000+28800000),bin=bins[d.getUTCDay()*24+d.getUTCHours()];bin.durationMs=(bin.durationMs||0)+union(intervals);bin.intervals+=intervals.length;}return bins;
 }
 enrich(data:JsonObject,params:JsonObject,version:number|string=Date.now()){
  const p=this.p,activityStart=data.activity?.[0]?.date||data.range.start,rangeEnd=data.range.end,calendarEnd=data.activity?.at(-1)?.date||rangeEnd,start=Date.parse(addDays(activityStart,-1)+'T16:00:00Z'),end=Date.parse(rangeEnd+'T16:00:00Z'),calendarLimit=Date.parse(calendarEnd+'T16:00:00Z');
  const models=new Set(params.models||(params.model?[params.model]:[]));
  const rows=this.readIntervals(version).filter(row=>!params.connection_id&&row.to>=start&&row.from<calendarLimit&&(isLocalAgent(params.scope)?row.source===params.scope:isLocalAgent(row.source))&&['source','provider','project'].every(key=>!params[key]||row[key]===params[key])&&(!models.size||models.has(row.model))),days=new Map<string,[number,number][]>();
  const selectedStart=params.period==='24h'?Date.now()-86400000:Date.parse(addDays(data.range.start,-1)+'T16:00:00Z'),selected:[number,number][]=[];let workMs=0;
  const sessions=new Set<string>();for(const row of rows){const from=row.from,to=row.to;if(to<=from)continue;const a=Math.max(from,selectedStart),b=Math.min(to,end);if(b>a){selected.push([a,b]);workMs+=b-a;sessions.add(row.source+'\0'+row.session);}
   const floor=params.period==='24h'?selectedStart:start;
   // Shanghai uses UTC+8 without DST. Numeric day boundaries avoid thousands
   // of Intl formatting/ISO parsing calls for every filter transition.
   for(let ordinal=Math.floor((Math.max(from,start,floor)+28800000)/86400000),last=Math.floor((Math.min(to,calendarLimit)-1+28800000)/86400000);ordinal<=last;ordinal++){const lo=Math.max(from,floor,ordinal*86400000-28800000),hi=Math.min(to,(ordinal+1)*86400000-28800000),day=String(ordinal);if(hi>lo)(days.get(day)||days.set(day,[]).get(day)!).push([lo,hi]);}}
  const totals=new Map([...days].map(([day,intervals])=>[day,{durationMs:union(intervals),durationIntervals:intervals.length}]));
  const decorate=(items:JsonObject[])=>items?.map(row=>({...row,...(totals.get(String(Date.parse(row.date+'T00:00:00Z')/86400000))||{durationMs:null,durationIntervals:0})}));
  data.activity=decorate(data.activity);data.daily=decorate(data.daily);data.duration={activeMs:selected.length?union(selected):null,workMs:selected.length?workMs:null,intervals:selected.length,sessions:sessions.size,method:'reported-intervals',partial:true};
  return data;
 }
}
