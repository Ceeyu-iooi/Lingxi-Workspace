import {Decimal} from 'decimal.js';
import {hash,encode,type ProfileStore,type JsonObject} from './profile.ts';
import type {OfficialRate} from './official-pricing.ts';
export const CURRENT_PRICE_POLICY='current-model-table-v1';
const components=['input','output','cached','write','write1h'] as const;
const claudeSource='https://platform.claude.com/docs/en/about-claude/pricing';
/** Current standard text rates; one-hour cache writes remain separate from five-minute writes. */
const claudeDefaults=[
 ['claude-opus-4',15,75,1.5,18.75,30],['claude-opus-4-1',15,75,1.5,18.75,30],
 ...['4-5','4-6','4-7','4-8','5'].map(v=>['claude-opus-'+v,5,25,.5,6.25,10]),
 ['claude-opus-5-5',4,20,.2,5,8],
 ...['4','4-5','4-6'].map(v=>['claude-sonnet-'+v,3,15,.3,3.75,6]),
 ['claude-sonnet-5',2,10,.2,2.5,4],['claude-sonnet-5-5',2,10,.1,2.5,4],['claude-haiku-4-5',1,5,.1,1.25,2],
 ['claude-fable-5-2',8,40,.2,10,16],['claude-mythos-5-2',8,40,.2,10,16],
];
export class CurrentPrices{
 constructor(private profile:ProfileStore,rates:readonly OfficialRate[]){
  const db=profile.db;db.exec('CREATE TABLE IF NOT EXISTS current_model_prices(model TEXT PRIMARY KEY,provider TEXT NOT NULL,currency TEXT NOT NULL,quote TEXT NOT NULL,source TEXT NOT NULL,updated_at TEXT NOT NULL);CREATE TABLE IF NOT EXISTS current_price_ownership(model TEXT PRIMARY KEY,managed INTEGER NOT NULL);');
  if(!db.prepare("SELECT 1 FROM app_meta WHERE key='autoreview_zero_price_v1'").get())profile.transaction(()=>{
   const quote=encode(Object.fromEntries(components.map(key=>[key,'0']))),now=new Date().toISOString();
   for(const model of ['codex-auto-review','codex-autoreview','gpt-auto-review','auto-review','autoreview'])db.prepare('INSERT OR REPLACE INTO current_model_prices VALUES(?,?,?,?,?,?)').run(model,'OpenAI','USD',quote,'user-configured:autoreview-zero',now);
   db.prepare("INSERT INTO app_meta VALUES('autoreview_zero_price_v1','user-request')").run();
   if(db.prepare("SELECT 1 FROM sqlite_schema WHERE name='radar_meta'").get()){db.prepare('UPDATE radar_meta SET version=version+1 WHERE id=1').run();if(profile.owner&&db.prepare("SELECT 1 FROM sqlite_schema WHERE name='valuation_dirty'").get()){const names=['codex-auto-review','codex-autoreview','gpt-auto-review','auto-review','autoreview'],where='owner=? AND model IN ('+names.map(()=>'?').join(',')+')',args=[profile.owner,...names];db.prepare('DELETE FROM radar_values WHERE owner=? AND id IN (SELECT id FROM events WHERE '+where+')').run(profile.owner,...args);db.prepare('INSERT OR IGNORE INTO valuation_dirty SELECT owner,id FROM events WHERE '+where).run(...args);db.prepare("INSERT OR IGNORE INTO usage_dirty SELECT owner,source,date(at,'+8 hours') FROM events WHERE "+where+" GROUP BY owner,source,date(at,'+8 hours')").run(...args);}}
  });
  if(db.prepare("SELECT 1 FROM app_meta WHERE key='current_model_prices_initialized'").get()){this.adoptDefaults(rates);return;}
  profile.transaction(()=>{
   const save=db.prepare('INSERT OR IGNORE INTO current_model_prices VALUES(?,?,?,?,?,?)'),now=new Date().toISOString();
   for(const rate of rates){const q=rate.quote.peak;if(!q||rate.basis==='official_alias')continue;save.run(rate.modelName.toLowerCase(),rate.provider,rate.currency,encode({...q,write1h:null}),rate.sourceUrl,now);}
   for(const [model,input,output,cached,write,write1h]of claudeDefaults)save.run(String(model),'Anthropic','USD',encode({input:String(input),output:String(output),cached:String(cached),write:String(write),write1h:String(write1h)}),claudeSource,now);
   db.prepare("INSERT INTO app_meta VALUES('current_model_prices_initialized',?)").run(CURRENT_PRICE_POLICY);
  });
  this.adoptDefaults(rates);
 }
 private adoptDefaults(rates:readonly OfficialRate[]){
  const db=this.profile.db;if(db.prepare("SELECT 1 FROM app_meta WHERE key='current_price_ownership_initialized'").get())return;
  this.profile.transaction(()=>{
   const mark=db.prepare('INSERT OR IGNORE INTO current_price_ownership VALUES(?,1)');
   for(const rate of rates){if(rate.basis==='official_alias'||!rate.quote.peak)continue;const model=rate.modelName.toLowerCase(),row=db.prepare('SELECT provider,currency,quote,source FROM current_model_prices WHERE model=?').get(model);if(row&&row.provider===rate.provider&&row.currency===rate.currency&&row.source===rate.sourceUrl&&row.quote===encode({...rate.quote.peak,write1h:null}))mark.run(model);}
   db.prepare("INSERT INTO app_meta VALUES('current_price_ownership_initialized','1')").run();
  });
 }
 applyOfficial(rows:readonly {model:string;provider:string;currency:string;quote:JsonObject;source:string}[]){
  const db=this.profile.db;let added=0,updated=0;
  this.profile.transaction(()=>{for(const item of rows){const model=item.model.toLowerCase(),old=db.prepare('SELECT * FROM current_model_prices WHERE model=?').get(model),ownership=db.prepare('SELECT managed FROM current_price_ownership WHERE model=?').get(model);if(ownership?.managed===0||old&&!ownership)continue;const quote=encode({...item.quote,write1h:null});if(old&&old.provider===item.provider&&old.currency===item.currency&&old.quote===quote&&old.source===item.source)continue;db.prepare('INSERT OR REPLACE INTO current_model_prices VALUES(?,?,?,?,?,?)').run(model,item.provider,item.currency,quote,item.source,new Date().toISOString());db.prepare('INSERT OR REPLACE INTO current_price_ownership VALUES(?,1)').run(model);old?updated++:added++;}if(added||updated)this.changed();});
  return {added,updated};
 }
 rows():JsonObject[]{return this.profile.db.prepare('SELECT * FROM current_model_prices ORDER BY provider,model').all().map((r:JsonObject)=>({...r,quote:JSON.parse(r.quote),id:r.model,sourceUrl:r.source,sourceType:'current-table',basis:'current_model_table',updatedAt:r.updated_at}));}
 index(){const map=new Map<string,JsonObject>();for(const row of this.rows()){const value={...row,day:'current',digest:hash(encode(row)),snapshotSource:'current-model-table'};map.set(row.model.toLowerCase(),value);map.set((row.provider+'/'+row.model).toLowerCase(),value);}return map;}
 save(value:JsonObject,version:number){
  const p=this.profile,db=p.db;
  if(value.version!==version)throw Object.assign(Error('模型价表已更新，请刷新后保留输入重试'),{statusCode:409});
  const model=String(value.model||'').trim().toLowerCase(),provider=String(value.provider||'').trim(),currency=String(value.currency||'USD');
  if(!/^[a-z0-9][a-z0-9._:/-]{0,179}$/.test(model)||!provider||provider.length>80||!['USD','CNY'].includes(currency))throw Error('请填写有效模型名称、厂商与币种');
  const quote:JsonObject={};for(const key of components){const n=value.quote?.[key];if(n==null||n===''){quote[key]=null;continue;}if(typeof n!=='string'||!/^\d{1,8}(?:\.\d{1,12})?$/.test(n)||new Decimal(n).gt('10000000'))throw Error('单价必须是每百万Token的非负十进制数');quote[key]=new Decimal(n).toString();}
  const source=String(value.source||'').trim();if(source&&!/^https:\/\/[^\s]+$/.test(source))throw Error('价格来源须为HTTPS页面');
  p.transaction(()=>{db.prepare('INSERT OR REPLACE INTO current_model_prices VALUES(?,?,?,?,?,?)').run(model,provider,currency,encode(quote),source,new Date().toISOString());db.prepare('INSERT OR REPLACE INTO current_price_ownership VALUES(?,0)').run(model);this.changed();});
  return {ok:true,model};
 }
 remove(model:string,expected:number,version:number){if(expected!==version)throw Object.assign(Error('模型价表已更新，请刷新后重试'),{statusCode:409});this.profile.transaction(()=>{this.profile.db.prepare('DELETE FROM current_model_prices WHERE model=?').run(model);this.profile.db.prepare('INSERT OR REPLACE INTO current_price_ownership VALUES(?,0)').run(model);this.changed();});return {ok:true};}
 private changed(){const db=this.profile.db;db.prepare('UPDATE radar_meta SET version=version+1 WHERE id=1').run();db.prepare('DELETE FROM radar_values').run();db.prepare("INSERT OR IGNORE INTO valuation_dirty SELECT owner,id FROM events").run();db.prepare("INSERT OR IGNORE INTO usage_dirty SELECT owner,source,date(at,'+8 hours') FROM events GROUP BY owner,source,date(at,'+8 hours')").run();}
}
