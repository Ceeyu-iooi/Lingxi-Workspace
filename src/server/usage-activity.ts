import {hash,type ProfileStore,type JsonObject} from './profile.ts';
import {addDays,shanghaiDay} from './usage-summary.ts';
import {localAgentIds,isLocalAgent} from '../shared/local-agent-sources.ts';
const union=(rows:[number,number][])=>{let start=0,end=0,sum=0;for(const [a,b]of rows.sort((x,y)=>x[0]-y[0])){if(a>end){sum+=Math.max(0,end-start);start=a;end=b;}else end=Math.max(end,b);}return sum+Math.max(0,end-start);};
export class UsageActivity{
 constructor(private p:ProfileStore){const db=p.db;db.exec('CREATE TABLE IF NOT EXISTS usage_activity(owner TEXT,id TEXT,source TEXT,session TEXT,model TEXT,provider TEXT,project TEXT,start_at TEXT,end_at TEXT,kind TEXT,PRIMARY KEY(owner,id));CREATE INDEX IF NOT EXISTS activity_range ON usage_activity(owner,end_at,start_at);');for(const op of ['INSERT','UPDATE','DELETE']){const row=op==='DELETE'?'OLD':'NEW';db.exec(`CREATE TRIGGER IF NOT EXISTS activity_${op.toLowerCase()} AFTER ${op} ON usage_activity BEGIN INSERT INTO usage_versions(owner,version) VALUES(${row}.owner,1) ON CONFLICT(owner) DO UPDATE SET version=version+1; END;`);}}
 put(row:JsonObject){const start=Date.parse(row.startAt),end=Date.parse(row.endAt);if(!isLocalAgent(row.source)||!Number.isFinite(start)||!Number.isFinite(end)||end<start||end-start>7*86400000)return;const p=this.p,id=String(row.id||hash(JSON.stringify([row.source,row.session,row.startAt,row.endAt,row.kind]))),values=[p.owner,id,row.source,row.session||'',row.model||'',row.provider||'',row.project||'',new Date(start).toISOString(),new Date(end).toISOString(),row.kind||'request'];const previous=p.db.prepare('SELECT * FROM usage_activity WHERE owner=? AND id=?').get(p.owner,id);if(previous&&JSON.stringify(Object.values(previous))===JSON.stringify(values))return;p.db.prepare('INSERT OR REPLACE INTO usage_activity VALUES(?,?,?,?,?,?,?,?,?,?)').run(...values);}
 enrich(data:JsonObject,params:JsonObject){
  const p=this.p,activityStart=data.activity?.[0]?.date||data.range.start,rangeEnd=data.range.end,start=Date.parse(addDays(activityStart,-1)+'T16:00:00Z'),end=Date.parse(rangeEnd+'T16:00:00Z');
  const where=['owner=?','end_at>=?','start_at<?',"(kind!='request' OR EXISTS(SELECT 1 FROM events e WHERE e.owner=usage_activity.owner AND e.id=substr(usage_activity.id,9)))"],args:any[]=[p.owner,new Date(start).toISOString(),new Date(end).toISOString()];
  if(isLocalAgent(params.scope)){where.push('source=?');args.push(params.scope);}else{where.push('source IN ('+localAgentIds.map(()=>'?').join(',')+')');args.push(...localAgentIds);}
  if(params.source){where.push('source=?');args.push(params.source);}
  for(const key of ['provider','project'])if(params[key]){where.push(key+'=?');args.push(params[key]);}
  const models=params.models||(params.model?[params.model]:[]);if(models.length){where.push('model IN ('+models.map(()=>'?').join(',')+')');args.push(...models);}
  if(params.connection_id)where.push('0');
  const rows=p.db.prepare('SELECT * FROM usage_activity WHERE '+where.join(' AND ')).all(...args) as JsonObject[],days=new Map<string,[number,number][]>();
  const selectedStart=params.period==='24h'?Date.now()-86400000:Date.parse(addDays(data.range.start,-1)+'T16:00:00Z'),selected:[number,number][]=[];let workMs=0;
  const sessions=new Set<string>();for(const row of rows){const from=Date.parse(row.start_at),to=Date.parse(row.end_at);if(to<=from)continue;const a=Math.max(from,selectedStart),b=Math.min(to,end);if(b>a){selected.push([a,b]);workMs+=b-a;sessions.add(row.source+'\0'+row.session);}
   for(let day=shanghaiDay(Math.max(from,start,params.period==='24h'?selectedStart:start));day<=shanghaiDay(Math.min(to,end-1));day=addDays(day,1)){const lo=Math.max(from,params.period==='24h'?selectedStart:start,Date.parse(addDays(day,-1)+'T16:00:00Z')),hi=Math.min(to,Date.parse(day+'T16:00:00Z'));if(hi>lo)(days.get(day)||days.set(day,[]).get(day)!).push([lo,hi]);}}
  const decorate=(items:JsonObject[])=>items?.map(row=>({...row,durationMs:days.has(row.date)?union(days.get(row.date)!):null,durationIntervals:days.get(row.date)?.length||0}));
  data.activity=decorate(data.activity);data.daily=decorate(data.daily);data.duration={activeMs:selected.length?union(selected):null,workMs:selected.length?workMs:null,intervals:selected.length,sessions:sessions.size,method:'reported-intervals',partial:true};
  return data;
 }
}
