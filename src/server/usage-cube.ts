import { ExactSum } from './exact-sum.ts';
import {compactEventProjection} from './usage-storage.ts';
import { type ProfileStore, type JsonObject, encode, parseExact } from './profile.ts';
import {usageView, TOKEN_BASIS} from '../shared/usage-metrics.ts';
import { FIELDS, addDays, dateRange, shanghaiDay } from './usage-summary.ts';
import { isLocalAgent, localAgentIds } from '../shared/local-agent-sources.ts';
// Stored UTC timestamps use six fractional digits or no fraction at whole
// seconds. ISO's millisecond + Z spelling sorts *after* records on the boundary.
const rollingStart = () => new Date(Date.now()-86400000).toISOString().replace('.000Z','+00:00').replace('Z','000+00:00');
/** Incremental daily summaries; raw events and their evidence remain authoritative. */
export class UsageCube {
 constructor(private profile:ProfileStore){
  const db=profile.db;db.exec(`CREATE TABLE IF NOT EXISTS usage_cube(owner TEXT,source TEXT,day TEXT,dims TEXT,payload TEXT,PRIMARY KEY(owner,source,day,dims));CREATE TABLE IF NOT EXISTS usage_dirty(owner TEXT,source TEXT,day TEXT,PRIMARY KEY(owner,source,day));CREATE TABLE IF NOT EXISTS usage_cube_meta(owner TEXT PRIMARY KEY);`);
  for(const op of ['INSERT','UPDATE','DELETE']){const row=op==='DELETE'?'OLD':'NEW';db.exec(`CREATE TRIGGER IF NOT EXISTS cube_${op.toLowerCase()} AFTER ${op} ON events BEGIN INSERT OR IGNORE INTO usage_dirty VALUES(${row}.owner,${row}.source,date(${row}.at,'+8 hours'));${op==='UPDATE'?"INSERT OR IGNORE INTO usage_dirty VALUES(OLD.owner,OLD.source,date(OLD.at,'+8 hours'));":''} END;`);}
  db.exec("CREATE TABLE IF NOT EXISTS usage_cube_cache_pairs(owner TEXT PRIMARY KEY,version INTEGER NOT NULL DEFAULT 1)");
  if(!(db.prepare('PRAGMA table_info(usage_cube_cache_pairs)').all() as JsonObject[]).some(column=>column.name==='version'))db.exec('ALTER TABLE usage_cube_cache_pairs ADD COLUMN version INTEGER NOT NULL DEFAULT 1');
  profile.transaction(()=>{
   if(db.prepare('SELECT version FROM usage_cube_cache_pairs WHERE owner=?').get(profile.owner)?.version!==3){this.invalidate();db.prepare('INSERT INTO usage_cube_cache_pairs(owner,version) VALUES(?,3) ON CONFLICT(owner) DO UPDATE SET version=3').run(profile.owner);}
  });
  let sequence=0;const sums=new Map<number,ExactSum>();db.aggregate('lingxi_exact_sum',{useBigIntArguments:true,start:()=>{const id=++sequence;sums.set(id,new ExactSum());return id;},step:(id:number|bigint,value:any)=>{const key=Number(id);if(value!=null)sums.get(key)!.add(value);return key;},result:(id:number|bigint)=>{const key=Number(id),result=sums.get(key)!.result();sums.delete(key);return result;}});
 }
 invalidate(){const p=this.profile;p.db.prepare("INSERT OR IGNORE INTO usage_dirty SELECT owner,source,date(at,'+8 hours') FROM events WHERE owner=? GROUP BY owner,source,date(at,'+8 hours')").run(p.owner);}
 flush(){
  const p=this.profile,db=p.db,dirty=db.prepare('SELECT source,day FROM usage_dirty WHERE owner=?').all(p.owner) as JsonObject[];
  if(!dirty.length)return;
  const fields=FIELDS.map(key=>{const expression=key==='nonCachedTotal'?'CASE WHEN e.cached IS NOT NULL AND e.total>=e.cached THEN e.total-e.cached END':key==='fullTotal'?'e.total':'e.'+key;return `COALESCE(${key==='nonCachedTotal'?'lingxi_exact_sum':'SUM'}(${expression}),0) AS ${key},SUM((${expression}) IS NULL) AS missing_${key}`}).join(',');
  const both = "e.input IS NOT NULL AND e.cached IS NOT NULL";
  const paired = (sum: string) => ["input","cached"].map(key =>
    `${sum}(CASE WHEN ${both} THEN e.${key} ELSE 0 END) AS paired_${key}`).join(",");
  const amounts=['USD','CNY'].map(currency=>{const name=currency.toLowerCase();if(db.usageStorage)return `lingxi_exact_sum(lingxi_decimal(v.${name}_cost)) AS ${name}_cost,SUM(v.${name}_cost IS NULL) AS ${name}_unknown,v.${name}_reason AS ${name}_reason,`+['input','cached','write','output'].map(part=>`lingxi_exact_sum(${part==='output'?`lingxi_decimal_output(v.${name}_output,v.${name}_cost,v.${name}_input,v.${name}_cached,v.${name}_write)`:`lingxi_decimal(v.${name}_${part})`}) AS ${name}_${part}`).join(',');return `lingxi_exact_sum(json_extract(${name}.result,'$.cost')) AS ${name}_cost,SUM(json_extract(${name}.result,'$.cost') IS NULL) AS ${name}_unknown,json_extract(${name}.result,'$.valueReason') AS ${name}_reason,`+['input','cached','write','output'].map(part=>`lingxi_exact_sum(json_extract(${name}.result,'$.valueParts.${part}')) AS ${name}_${part}`).join(',');}).join(',');
  const eventSource=db.usageStorage?'(SELECT '+compactEventProjection('ce')+',ce.owner AS storage_owner,ce.id AS storage_id FROM compact_events ce WHERE ce.owner=(SELECT k FROM usage_strings WHERE value=?) AND ce.source=(SELECT k FROM usage_strings WHERE value=?) AND ce.at>=? AND ce.at<?) e':'events e';
  const sql=`SELECT e.source,e.agent,e.provider,e.model,e.project,e.connection_id,COALESCE(e.currency,'CNY') AS actual_currency,MAX(e.at) AS at,COUNT(*) AS observations,${fields},${paired("SUM")},SUM(${both}) AS paired_requests,SUM(e.status IN ('error','failed','cancelled')) AS failures,lingxi_exact_sum(e.cost) AS actual_cost,SUM(e.cost IS NULL) AS actual_unknown,${amounts} FROM ${eventSource} ${db.usageStorage?"LEFT JOIN compact_valuations v ON v.owner=e.storage_owner AND v.id=e.storage_id":"LEFT JOIN radar_values usd ON usd.owner=e.owner AND usd.id=e.id AND usd.currency='USD' LEFT JOIN radar_values cny ON cny.owner=e.owner AND cny.id=e.id AND cny.currency='CNY'"} WHERE ${db.usageStorage?'':'e.owner=? AND e.source=? AND e.at>=? AND e.at<? AND '}e.source NOT IN ('codex-cumulative','unverified') AND NOT(e.source='codex' AND e.id LIKE 'codex:%' AND e.id NOT LIKE 'codex:v4:%') GROUP BY e.source,e.agent,e.provider,e.model,e.project,e.connection_id,actual_currency,usd_reason,cny_reason`;const query=db.prepare(sql),fallback=db.prepare(sql.replace(paired("SUM"),paired("lingxi_exact_sum")).replace(/COALESCE\(SUM\(e\.(input|output|cached|reasoning|total)\),0\)/g,'lingxi_exact_sum(e.$1)'));const read=(...args:any[])=>{try{return query.all(...args);}catch(error:any){if(!/integer overflow/i.test(error.message))throw error;return fallback.all(...args);}};
  p.transaction(()=>{const remove=db.prepare('DELETE FROM usage_cube WHERE owner=? AND source=? AND day=?'),save=db.prepare('INSERT INTO usage_cube VALUES(?,?,?,?,?)'),clean=db.prepare('DELETE FROM usage_dirty WHERE owner=? AND source=? AND day=?');for(const item of dirty){remove.run(p.owner,item.source,item.day);for(const row of read(p.owner,item.source,addDays(item.day,-1)+'T16:00:00',item.day+'T16:00:00') as JsonObject[]){save.run(p.owner,item.source,item.day,encode([row.agent,row.provider,row.model,row.project,row.connection_id,row.actual_currency,row.usd_reason,row.cny_reason]),encode(row));}clean.run(p.owner,item.source,item.day);}});
 }
 rows(scope='',currency?:string,paired?:{currency:string;rows:JsonObject[]}):JsonObject[]{
  this.flush();const p=this.profile,where=['owner=?'],args:any[]=[p.owner];
  if(isLocalAgent(scope)){where.push('source=?');args.push(scope);}
  else if(scope==='overview'){where.push('source IN ('+localAgentIds.map(()=>'?').join(',')+')');args.push(...localAgentIds);}
  else if(scope==='api'){where.push('source NOT IN ('+localAgentIds.map(()=>'?').join(',')+')');args.push(...localAgentIds);}
  const result:JsonObject[]=[];
  // Read and decode each day/dimension once for the raw and priced snapshots.
  for(const saved of p.db.prepare('SELECT day,payload FROM usage_cube WHERE '+where.join(' AND ')+' ORDER BY day DESC').iterate(...args)){
   const r=parseExact(saved.payload),base:any={tokenBasis:TOKEN_BASIS,source:r.source,agent:r.agent,provider:r.provider,model:r.model,project:r.project,connection_id:r.connection_id,at:r.at,local_date:saved.day,granularity:'summary',status:'observed',_aggregate:{observations:r.observations,pairedInput:r.paired_input,pairedCached:r.paired_cached,pairedRequests:r.paired_requests,failures:r.failures,unknownFields:Object.fromEntries(FIELDS.map(key=>[key,r['missing_'+key]])),unknown:r.missing_total}};
   for(const key of FIELDS){const n=BigInt(r[key]);base[key]=n<=BigInt(Number.MAX_SAFE_INTEGER)?Number(n):n;}
   base._usd={cost:r.usd_cost,unknown:r.usd_unknown,requests:r.observations};
   const project=(target?:string)=>{
    const name=(target||'').toLowerCase(),reason=r[name+'_reason'],costUnknown=target?r[name+'_unknown']:r.actual_unknown;
    return {...base,currency:target||r.actual_currency,cost:target?r[name+'_cost']:r.actual_cost,
     valueParts:target?Object.fromEntries(['input','cached','write','output'].map(key=>[key,r[name+'_'+key]])):{},
     _aggregate:{...base._aggregate,costUnknown,pricedRequests:r.observations-costUnknown,
      valueIssues:target&&reason&&reason!=='priced'?{[reason]:costUnknown}:{} }};
   };
   result.push(project(currency));
   if(paired)paired.rows.push(project(paired.currency));
  }
  return result;
 }
 private selection(params:JsonObject,range:{start:string;end:string}){
  const where=['owner=?','at>=?','at<?',"source NOT IN ('codex-cumulative','unverified')","NOT(source='codex' AND id LIKE 'codex:%' AND id NOT LIKE 'codex:v4:%')"],args:any[]=[this.profile.owner,addDays(range.start,-1)+'T16:00:00',range.end+'T16:00:00'];
  if(isLocalAgent(params.scope)){where.push('source=?');args.push(params.scope);}else if(params.scope==='overview'){where.push('source IN ('+localAgentIds.map(()=>'?').join(',')+')');args.push(...localAgentIds);}
  else if(params.scope==='api'){where.push('source NOT IN ('+localAgentIds.map(()=>'?').join(',')+')');args.push(...localAgentIds);}for(const key of ['source','provider','project','connection_id'])if(params[key]){where.push(key+'=?');args.push(params[key]);}const models=params.models|| (params.model?[params.model]:[]);if(models.length){where.push('model IN ('+models.map(()=>'?').join(',')+')');args.push(...models);}
  if(params.period==='24h'){where.push('at>=?');args.push(rollingStart());}
  return {where,args};
 }
 private compactSelection(params:JsonObject,range:{start:string;end:string},groupSessions=false){
   const args:any[]=[this.profile.owner,addDays(range.start,-1)+'T16:00:00',range.end+'T16:00:00'];
   const owner='owner=(SELECT k FROM usage_strings WHERE value=?)';
   let at='at';
   if(groupSessions&&params.period!=='24h'){
    // compact_events_scope covers owner/time, but not session/model. When
    // a broad range covers >= 1/4 of this owner, walking the clustered PK
    // beats a random table lookup for each event. Bound the probe by 4x the
    // selected range, using only covering index entries, not an owner scan.
    const db=this.profile.db;
    const n=db.prepare('SELECT count(*) AS n FROM compact_events WHERE '+owner+' AND at>=? AND at<?').get(...args).n;
    const larger=db.prepare('SELECT 1 FROM compact_events WHERE '+owner+' ORDER BY at LIMIT 1 OFFSET ?').get(args[0],4*n);
    // Unary + excludes only the time term from SQLite index selection;
    // both the stored ISO dates and their bound endpoints are TEXT.
    if(!larger)at='+at';
   }
   const where=[owner,at+'>=?',at+'<?'];
   const source=(values:readonly string[],exclude=false)=>{where.push('source '+(exclude?'NOT IN':'IN')+' (SELECT k FROM usage_strings WHERE value IN ('+values.map(()=>'?').join(',')+'))');args.push(...values);};
   source(['codex-cumulative','unverified'],true);
   // Known packed v4 prefixes need no JS identity decoder. Generic/legacy IDs
   // still receive exactly the public identity exclusion used by selection().
   const identity="(CASE typeof(u.value) WHEN 'blob' THEN CASE WHEN substr(u.value,1,1)=x'01' THEN CAST(substr(u.value,2,length(u.value)-33) AS TEXT) ELSE '' END ELSE u.value END)";

   if(isLocalAgent(params.scope))source([params.scope]);else if(params.scope==='overview')source(localAgentIds);else if(params.scope==='api')source(localAgentIds,true);
   for(const key of ['source','provider','project','connection_id'])if(params[key]){where.push(key+'=(SELECT k FROM usage_strings WHERE value=?)');args.push(params[key]);}
   const models=params.models||(params.model?[params.model]:[]);if(models.length){where.push('model IN (SELECT k FROM usage_strings WHERE value IN ('+models.map(()=>'?').join(',')+'))');args.push(...models);}
   if(params.period==='24h'){where.push('at>=?');args.push(rollingStart());}
   // Filter source/model keys before decoding any candidate Codex identity.
   where.push("NOT(source IS (SELECT k FROM usage_strings WHERE value='codex') AND EXISTS(SELECT 1 FROM usage_ids u WHERE u.k=compact_events.id AND "+identity+" LIKE 'codex:%' AND "+identity+" NOT LIKE 'codex:v4:%'))");
   return {where,args};
 }

 /** A cursor for the two detail aggregators. Keep the shared selection, not
  * several copies of the matching event history. Project ancestry needs only
  * the narrow identity projection; charges use hot, clean valuations only. */
 details(params:JsonObject,detail?:{source:string;sessions:string[]}) {
  const db=this.profile.db;
  const selection=(range:{start:string;end:string})=>db.usageStorage
    ? this.compactSelection(params,range) : this.selection(params,range);
  const table=db.usageStorage?'compact_events':'events';
  let earliest: string | undefined;
  if (params.period==='all') {
   const {where,args}=selection({start:'2000-01-01',end:shanghaiDay(new Date())});
   const first=db.prepare('SELECT min(at) AS at FROM '+table+' WHERE '+where.join(' AND ')).get(...args)?.at;
   if (first) earliest=shanghaiDay(first);
  }
  const [start,end]=dateRange(30,params,earliest);
  const {where,args}=selection({start,end});
  if(detail){
   // Keep request identities separate from the user's model/project filters.
   // Match the same ECMAScript trim() as aggregateSessions, including old logs.
   const trimChars='\t\n\v\f\r \u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000\ufeff';
   where.push(db.usageStorage?'source=(SELECT k FROM usage_strings WHERE value=?)':'source=?');
   where.push(db.usageStorage
    ? 'session IN (SELECT k FROM usage_strings WHERE trim(value,?) IN (SELECT value FROM json_each(?)))'
    : 'trim(session,?) IN (SELECT value FROM json_each(?))');
   args.push(detail.source,trimChars,JSON.stringify(detail.sessions));
  }
  const text=(key:string)=>db.usageStorage
    ? '(SELECT value FROM usage_strings WHERE k=compact_events.'+key+') AS '+key : key;

  function* rows(kind:'hourly'|'sessions'|'projects',currency?:string):Generator<JsonObject> {
   const fields=['at'];
   if (kind!=='hourly') fields.push(...['source','session','project'].map(text));
   if (kind==='sessions') fields.push(...['agent','provider','model','status'].map(text),'input','output','cached','reasoning');
   if (kind!=='projects') {
    fields.push('total');
    if (currency==='USD'||currency==='CNY') {
     if (db.usageStorage) {
      fields.push(`(SELECT lingxi_decimal(v.${currency.toLowerCase()}_cost) FROM compact_valuations v
       WHERE v.owner=compact_events.owner AND v.id=compact_events.id
       AND NOT EXISTS (SELECT 1 FROM compact_valuation_dirty d WHERE d.owner=v.owner AND d.id=v.id)) AS cost`);
     } else {
      fields.push(`(SELECT v.result FROM radar_values v WHERE v.owner=events.owner AND v.id=events.id
       AND v.currency='${currency}' AND NOT EXISTS (SELECT 1 FROM valuation_dirty d WHERE d.owner=v.owner AND d.id=v.id)) AS valuation`);
     }
    } else fields.push('cost',text('currency'));
   }
   const sql='SELECT '+fields.join(',')+' FROM '+table+' WHERE '+where.join(' AND ')+' ORDER BY at DESC';
   for (const row of db.prepare(sql).iterate(...args)) {
    if (kind!=='hourly') row.local_date=shanghaiDay(row.at);
    if (kind!=='projects'&&(currency==='USD'||currency==='CNY')) {
     row.currency=currency;
     if (!db.usageStorage) row.cost=row.valuation?parseExact(row.valuation)?.cost??null:null;
    }
    yield row;
   }
  }
  return {range:{start,end},rows};
 }
 sessionCounts(params:JsonObject,range:{start:string;end:string}){
  const db=this.profile.db,compact=db.usageStorage;
  const {where,args}=compact?this.compactSelection(params,range,true):this.selection(params,range);
  const empty=compact?"(SELECT k FROM usage_strings WHERE value='')":"''";
  // Keep distinct identities in SQLite, not one JS object per session.
  return db.prepare(`SELECT count(*) FILTER(WHERE known) AS sessions,
    coalesce(sum(n) FILTER(WHERE NOT known),0) AS unknownSessions FROM (
      SELECT session IS NOT NULL AND session IS NOT ${empty} AS known,count(*) AS n
      FROM ${compact?'compact_events':'events'} WHERE ${where.join(' AND ')}
      GROUP BY source,session
    )`).get(...args);
 }
 recent(params:JsonObject,range:{start:string;end:string}):JsonObject[]{
  const db=this.profile.db,compact=db.usageStorage;
  const {where,args}=compact?this.compactSelection(params,range):this.selection(params,range);
  const select=compact?'SELECT '+compactEventProjection('ce')+' FROM (SELECT * FROM compact_events WHERE '+where.join(' AND ')+') ce':'SELECT * FROM events WHERE '+where.join(' AND ');
  const query=db.prepare(select+' ORDER BY at DESC'+(params.include_all?'':' LIMIT 100'));
  // The SQLite adapter already preserves unsafe integers as bigint.
  return Array.from(query.iterate(...args),({owner,...row})=>usageView(row));
 }
}
