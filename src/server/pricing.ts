import {CurrentPrices,CURRENT_PRICE_POLICY} from './current-prices.ts';
import {localAgentIds,isLocalAgent} from '../shared/local-agent-sources.ts';
import { Decimal } from 'decimal.js';
import { deflateSync, inflateSync } from 'node:zlib';
import {writeCompactValuation,writeCompactValuationBatch,packPendingUsage,compactEventProjection} from './usage-storage.ts';
import { Monitor, canonical, iso } from "./monitor.ts";
import { hash, parseExact, encode, uid, type JsonObject } from "./profile.ts";
import { Control } from "./control.ts";
import { shanghaiDay, addDays } from "./usage-summary.ts";
import {collectMirror,collectCurrentCatalogue,compareMirror,mirrorDigest,REGISTRY,CURRENT_PRICES,type PriceLoader,type PriceSnapshot} from './price-source.ts';
import {
  OFFICIAL_POLICY,
  OFFICIAL_SOURCES,
  collectOfficial,
  officialLinks,
  officialQuoteFor,
  officialRate,
  officialSnapshot,
  officialRates,
  mergePublishedReview,
  readPublishedReview,
  shanghaiPeak,
  type OfficialSource,
  type PublishedModel,
  type OfficialRate,
} from './official-pricing.ts';
import {get as httpsGet,Agent} from 'node:https';
import {HttpsProxyAgent} from 'https-proxy-agent';

const VALUATION_POLICY = CURRENT_PRICE_POLICY;

/**
 * The price table read from the vendors' own pages, kept per Profile.
 *
 * The transcription in `official-pricing.ts` is the reviewed baseline; this is
 * what the last daily read actually found, so a model published yesterday is
 * priced today without waiting for a release. It is replaced atomically and only
 * by a read that finished at least one row.
 */
const LIVE_TABLE_KEY = 'official_live_table';
type LiveTable = { rates: OfficialRate[]; report: Record<string, unknown> };

/** Prices read for this profile, or null when nothing readable was stored yet. */
function liveTable(db: JsonObject): LiveTable | null {
  const row = db.prepare('SELECT value FROM app_meta WHERE key=?').get(LIVE_TABLE_KEY) as JsonObject | undefined;
  if (!row || typeof row.value !== 'string') return null;
  try {
    const parsed = JSON.parse(row.value) as LiveTable;
    return Array.isArray(parsed.rates) && parsed.rates.length ? parsed : null;
  } catch {
    return null;
  }
}

const STRIP_PREFIX = /^chatgpt-web\//;
const FX_URL =
    "https://www.bankofcanada.ca/valet/observations/FXUSDCAD,FXCNYCAD/json",
  SCENARIO = "official-deepseek-peak-offpeak/text";
type Loader = PriceLoader;
/** Every host we may read prices from. Official pages first, mirrors last. */
const PRICE_HOSTS = ["api-docs.deepseek.com", "platform.kimi.com", "docs.anthropic.com", "platform.claude.com", "platform.openai.com", "developers.openai.com", "open.bigmodel.cn", "docs.bigmodel.cn", "ai.google.dev", "aistudio.google.com", "help.aliyun.com", "www.minimax.io", "www.bankofcanada.ca", "raw.githubusercontent.com", "api.github.com", "ai.cloudprice.net"];
const priceTransport = new Agent({keepAlive:true,maxSockets:4,maxCachedSessions:0});
let priceProxy:HttpsProxyAgent<string>|undefined;
function publicTransport(host:string){
  const proxy=process.env.LINGXI_PRICE_PROXY||process.env.https_proxy||process.env.HTTPS_PROXY;
  const excluded=(process.env.no_proxy||process.env.NO_PROXY||'').split(',').some(rule=>{const name=rule.trim().toLowerCase().replace(/:443$/,'');return name==='*'||name===host||name.startsWith('.')&&host.endsWith(name)||name.startsWith('*.')&&host.endsWith(name.slice(1));});
  return proxy&&!excluded?(priceProxy ||=new HttpsProxyAgent(proxy,{keepAlive:true,maxSockets:4})):priceTransport;
}
export async function loadPrice(url: string, etag = "", hop = 0) {
  if (!PRICE_HOSTS.includes(new URL(url).hostname))
    throw new Error("价格来源不受支持");
  /* Public idempotent GET only. Keep TLS verification and avoid broken resumed
     handshakes seen on some networks. Never retry a model/credential request. */
  const attempt=()=>new Promise<{body:string|null,etag:string}>((resolve,reject)=>{
    const request=httpsGet(url,{agent:publicTransport(new URL(url).hostname),signal:AbortSignal.timeout(20000),headers:{'User-Agent':'Lingxi-Usage','Accept':'text/html,application/json',...(etag?{'If-None-Match':etag}:{})}},response=>{
      if(response.statusCode===304){response.resume();resolve({body:null,etag});return;}
      /* Official pricing pages migrate (for example platform.openai.com now
         redirects to developers.openai.com). Follow the redirect so a moved
         page still counts as the official source instead of becoming an error. */
      const location=response.headers.location;
      if(response.statusCode&&[301,302,303,307,308].includes(response.statusCode)&&location){
        response.resume();
        const target=new URL(location,url);
        if(hop>=3){resolve({body:null,etag});return;}
        loadPrice(target.toString(),etag,hop+1).then(resolve,reject);
        return;
      }
      if(response.statusCode!==200){response.resume();reject(Object.assign(Error('价格网络读取失败'),{status:response.statusCode}));return;}
      const chunks:Buffer[]=[];let bytes=0;
      response.on('data',(chunk:Buffer)=>{bytes+=chunk.length;if(bytes>12*1024*1024){response.destroy(Error('价格响应过大'));return;}chunks.push(chunk);});
      response.on('end',()=>resolve({body:Buffer.concat(chunks).toString('utf8'),etag:String(response.headers.etag||'')}));
      response.on('error',reject);
    });request.on('error',reject);
  });
  try{return await attempt();}catch(error:any){
    if(error.status){
      // Preserve the status code so callers can distinguish throttling from real failures,
      // and name the host so the message is actionable instead of generic.
      const host = (() => { try { return new URL(url).hostname; } catch { return "价格来源"; } })();
      throw Object.assign(
        Error(
          error.status === 403 || error.status === 429
            ? `公开价格接口限流（${host} HTTP ${error.status}），请稍后刷新；缓存保留`
            : `公开价格接口读取失败（${host} HTTP ${error.status}）；缓存保留`,
        ),
        { status: error.status },
      );
    }
    if(/ECONNRESET|ETIMEDOUT|EPIPE|ABORT_ERR/.test(String(error.code)))try{return await attempt();}catch{}
    throw Error('公开价格网络连接失败，请检查网络后重试；缓存保留');
  }
}
const QUIET_KEYS = new Set(['pricingNotes','aliasNote']);
/** Peak windows are structured fields here, not a note the rule parser has to guess at. */
export function validatePrices(body: string, expected?: string) {
  const data = parseExact(body),
    day = data.effectiveDate,
    generated = data.generatedAt;
  if (
    !data ||
    typeof data !== "object" ||
    ![1, "1", "1.0.0"].includes(data.schemaVersion) ||
    data.billingUnit !== "per_1m_tokens"
  )
    throw new Error("价格结构版本或单位不受支持");
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(day || "") ||
    Number.isNaN(Date.parse(day)) ||
    new Date(day).toISOString().slice(0, 10) !== day ||
    typeof generated !== "string" ||
    !/([zZ]|[+-]\d{2}:?\d{2})$/.test(generated) ||
    Number.isNaN(Date.parse(generated)) ||
    generated.slice(0, 10) !== day ||
    day > new Date().toISOString().slice(0, 10) ||
    (expected && expected !== day)
  )
    throw new Error("价格日期不正确");
  if (!Array.isArray(data.models) || data.models.length > 20000)
    throw new Error("模型目录不正确");
  const seen = new Set<string>(),
    models: JsonObject[] = [];
  for (const r of data.models) {
    if (
      !r ||
      typeof r.id !== "string" ||
      !r.id ||
      r.id.length > 300 ||
      seen.has(r.id)
    )
      throw new Error("模型身份不正确或重复");
    seen.add(r.id);
    const quote: JsonObject = {};
    for (const [key, field] of [
      ["input", "inputPricePer1M"],
      ["output", "outputPricePer1M"],
      ["cached", "cacheReadPricePer1M"],
      ["write", "cacheWritePricePer1M"],
    ]) {
      const value = r[field];
      if (value == null) {
        quote[key] = null;
        continue;
      }
      if (typeof value === "boolean") throw new Error("价格不是有效数值");
      let number: Decimal;
      try {
        number = new Decimal(String(value));
      } catch {
        throw new Error("价格不是有效数值");
      }
      if (!number.isFinite() || number.lt(0) || number.gt(100000))
        throw new Error("价格超出范围");
      quote[key] = number.toString();
    }
    const source =
        typeof r.sourceUrl === "string" && r.sourceUrl.startsWith("https://")
          ? r.sourceUrl
          : r.sourceType === 'official' ? OFFICIAL_SOURCES.deepseekPricing.url : REGISTRY,
      notes = String(r.pricingNotes || "").slice(0, 2000),
      unsupported =
        /阶梯|分时|batch|priority|regional|audio|image|tts|超过|above|tiered|threshold/i.test(
          notes,
        ) ||
        (Array.isArray(r.pricingRules)
          ? r.pricingRules.length > 0
          : r.pricingRules && typeof r.pricingRules === "object"
            ? Object.keys(r.pricingRules).length > 0
            : !!r.pricingRules) ||
        /\b(?:audio|tts|image|sora|video)\b/i.test(r.id);
    models.push({
      model: r.id,
      provider: String(r.provider || ""),
      currency: r.currency ?? null,
      quote,
      source,
      sourceType: r.sourceType ?? null,
      integrityIssue: null,
      dimensions: Array.isArray(r.dimensions)?r.dimensions:[],
      detailId:r.detailId??null,
      currentSource:r.currentSource??null,
      snapshotAt:r.snapshotAt??null,
      referenceBands:Array.isArray(r.referenceBands)?r.referenceBands:null,
      notes,
      // Peak/off-peak is described by structured fields and handled by evaluate();
      // a note that merely mentions 高峰 must not disqualify an official row.
      peakTimezone: r.peakTimezone ?? null,
      peakWindows: Array.isArray(r.peakWindows) ? r.peakWindows : null,
      offPeakFraction: r.offPeakFraction ?? null,
      peakQuote: r.peakInputPricePer1M == null && r.peakOutputPricePer1M == null ? null : {
        input: rate(r.peakInputPricePer1M,'peak'),output: rate(r.peakOutputPricePer1M,'peak'),
        cached: rate(r.peakCacheReadPricePer1M,'peak'),write: rate(r.peakCacheWritePricePer1M,'peak'),
      },
      offPeakQuote: r.offPeakInputPricePer1M == null && r.offPeakOutputPricePer1M == null ? null : {
        input: rate(r.offPeakInputPricePer1M,'off-peak'),output: rate(r.offPeakOutputPricePer1M,'off-peak'),
        cached: rate(r.offPeakCacheReadPricePer1M,'off-peak'),write: rate(r.offPeakCacheWritePricePer1M,'off-peak'),
      },
      estimated: r.estimated === true,
      estimatedFrom: r.estimatedFrom ?? null,
      gapDays: Number.isInteger(r.gapDays) ? r.gapDays : 0,
      tableEffective: r.tableEffective ?? null,
      fetchedAt: r.fetchedAt ?? null,
      fetchedSha256: r.fetchedSha256 ?? null,
      basis: r.basis ?? null,
      aliasRouting: r.aliasRouting ?? null,
      aliasNote: r.aliasNote ?? null,
      aliasUrl: r.aliasUrl ?? null,
      unsupported: unsupported||r.registryComplex===true,
    });
  }
  return { day, models, coverage:data.coverage??null, scope:data.scope??null };
}
function rate(value: unknown, label: string): string | null {
  if (value == null) return null;
  const number = new Decimal(String(value));
  if (!number.isFinite() || number.lt(0) || number.gt(100000)) throw new Error(label + '价格超出范围');
  return number.toString();
}
// Bound retained lookup data by encoded size as well as entry count. Empty
// misses consume a budget too; unknown historical dates cannot grow forever.
class BudgetMap<V> extends Map<string,V> {
  private sizes=new Map<string,number>();
  private bytes=0;
  get allocatedBytes(){return this.bytes;}
  constructor(private budget:number,private limit=512){super();}
  override set(key:string,value:V){
    this.delete(key);
    const bytes=(Buffer.byteLength(key)+Buffer.byteLength(encode(value)??''))*2+128;
    if(bytes>this.budget)return this;
    super.set(key,value);this.sizes.set(key,bytes);this.bytes+=bytes;
    while(this.bytes>this.budget||this.size>this.limit)this.delete(this.keys().next().value!);
    return this;
  }
  override delete(key:string){this.bytes-=this.sizes.get(key)??0;this.sizes.delete(key);return super.delete(key);}
  override clear(){super.clear();this.sizes.clear();this.bytes=0;}
}
export class Pricing {
  private current!:CurrentPrices;
  private preparedUpdates:Map<string,JsonObject>|null=null;
  /** Table in force for this profile, read once per instance. */
  private rates:readonly OfficialRate[]|null=null;
  refreshing = false;
  task: JsonObject = { status: "idle", errors: [] };
  private syncJob: Promise<JsonObject> | null = null;
  private priceJob:Promise<JsonObject>|null=null;
  private dayCache=new Map<string,{digest:string,bytes:number,models:Map<string,JsonObject>}>();
  private dayBytes=0;
  private lookupVersion=-1;
  private fxCache=new BudgetMap<JsonObject|undefined>(512*1024);
  private proofCache=new Map<string,string>();
  private proofBytes=0;
  private formulaCache=new BudgetMap<{fingerprint:string,value:JsonObject}>(2*1024*1024);
  private rawCache=new BudgetMap<JsonObject>(1024*1024,512);
  private historyCache=new BudgetMap<JsonObject|null>(2*1024*1024,2048);
  /** Only official rows are indexed: a mirror row can never be reached by a lookup. */
  private lookupDay(_day:string){
    const cached=this.dayCache.get("current");if(cached)return cached.models;
    const index=this.current.index();for(const rate of this.liveRates()){const target=index.get(rate.modelName.toLowerCase())||(rate.alias?.routing?index.get(rate.alias.routing.toLowerCase()):undefined);if(target){index.set(rate.modelName.toLowerCase(),target);index.set(rate.model.toLowerCase(),target);index.set(rate.id.toLowerCase(),target);}}
    const bytes=encode([...index]).length*2;this.dayCache.set("current",{digest:String(this.version()),bytes,models:index});this.dayBytes=bytes;return index;
  }

  private lookupFx(at:string){const day=shanghaiDay(at);if(this.fxCache.has(day))return this.fxCache.get(day);const result=this.monitor.profile.db.prepare("SELECT * FROM value_fx WHERE day>=? AND day<=? ORDER BY day DESC LIMIT 1").get(addDays(day,-7),day) as JsonObject|undefined;this.fxCache.set(day,result);return result;}
  resources(){return {cacheBytes:this.dayBytes+this.proofBytes+this.fxCache.allocatedBytes+this.formulaCache.allocatedBytes+this.rawCache.allocatedBytes+this.historyCache.allocatedBytes,budgetBytes:16*1024*1024};}
  constructor(readonly monitor: Monitor) {
    monitor.profile.db.exec(
      `CREATE TABLE IF NOT EXISTS app_meta(key TEXT PRIMARY KEY,value TEXT);CREATE TABLE IF NOT EXISTS registry_file_cache(blob TEXT PRIMARY KEY,body TEXT,source TEXT);CREATE TABLE IF NOT EXISTS radar_days(day TEXT PRIMARY KEY,body TEXT,digest TEXT,source TEXT,observed TEXT);CREATE TABLE IF NOT EXISTS radar_meta(id INTEGER PRIMARY KEY,version INTEGER);INSERT OR IGNORE INTO radar_meta VALUES(1,0);CREATE TABLE IF NOT EXISTS radar_fetches(url TEXT PRIMARY KEY,etag TEXT,attempt REAL,success REAL,failures INTEGER,error TEXT);CREATE TABLE IF NOT EXISTS value_fx(day TEXT PRIMARY KEY,usd_cad TEXT,cny_cad TEXT,source TEXT,observed TEXT,digest TEXT);CREATE TABLE IF NOT EXISTS radar_values(owner TEXT,id TEXT,currency TEXT,fingerprint TEXT,result TEXT,PRIMARY KEY(owner,id,currency));CREATE TABLE IF NOT EXISTS radar_observations(url TEXT,digest TEXT,body TEXT,observed TEXT,PRIMARY KEY(url,digest));CREATE TABLE IF NOT EXISTS evidence_blobs(digest TEXT PRIMARY KEY,codec TEXT NOT NULL,raw_size INTEGER NOT NULL,body BLOB NOT NULL);`,
    );
    this.current=new CurrentPrices(monitor.profile,this.liveRates());
    const db=monitor.profile.db;db.exec("CREATE TABLE IF NOT EXISTS usage_dirty(owner TEXT,source TEXT,day TEXT,PRIMARY KEY(owner,source,day));CREATE TABLE IF NOT EXISTS valuation_dirty(owner TEXT,id TEXT,PRIMARY KEY(owner,id));CREATE TABLE IF NOT EXISTS valuation_rule(owner TEXT PRIMARY KEY,rule TEXT);");
    // 计价队列覆盖所有本地采集来源：codex 依赖账号证据，dsh/zcode 依赖 agent_evidence。
    // 缺证据的行不会静默被跳过，而是由 evaluate() 记下 valueReason。
    for(const op of ['INSERT','UPDATE']){db.exec('DROP TRIGGER IF EXISTS value_event_'+op.toLowerCase());db.exec(`CREATE TRIGGER IF NOT EXISTS value_event_${op.toLowerCase()} AFTER ${op} ON events WHEN NEW.source IN ('codex','zcode','dsh','claude','copilot','opencode','antigravity') BEGIN INSERT OR IGNORE INTO valuation_dirty VALUES(NEW.owner,NEW.id); END;`);}
    for(const op of ['INSERT','UPDATE','DELETE'])db.exec('DROP TRIGGER IF EXISTS value_agent_evidence_'+op.toLowerCase());
    for(const table of ['codex_evidence','agent_evidence'])for(const op of ['INSERT','UPDATE','DELETE']){const row=op==='DELETE'?'OLD':'NEW';db.exec(`CREATE TRIGGER IF NOT EXISTS value_${table}_${op.toLowerCase()} AFTER ${op} ON ${table} BEGIN INSERT OR IGNORE INTO valuation_dirty VALUES(${row}.owner,${row}.id); END;`);}
    for(const table of ['radar_days','value_fx'])for(const op of ['INSERT','UPDATE']){
      const condition=table==='radar_days'?"e.at>=NEW.day||'T00:00:00' AND e.at<date(NEW.day,'+2 days')||'T00:00:00'":"e.at>=date(NEW.day,'-1 day')||'T16:00:00' AND e.at<date(NEW.day,'+7 days')||'T16:00:00'";
      const name=`value_${table}_${op.toLowerCase()}`,sql=`CREATE TRIGGER ${name} AFTER ${op} ON ${table} BEGIN INSERT OR IGNORE INTO valuation_dirty SELECT e.owner,e.id FROM usage_versions u CROSS JOIN events e ON e.owner=u.owner WHERE e.source IN ('codex','zcode','dsh','claude','copilot','opencode','antigravity') AND ${condition}; END`;
      const old=db.prepare("SELECT sql FROM sqlite_schema WHERE type='trigger' AND name=?").get(name);
      if(old?.sql!==sql){db.exec('DROP TRIGGER IF EXISTS '+name);db.exec(sql);}
    }
    const rule=db.prepare('SELECT rule FROM valuation_rule WHERE owner=?').get(monitor.profile.owner) as JsonObject|undefined;
    if(rule?.rule!==VALUATION_POLICY) monitor.profile.transaction(()=>{
      db.prepare("DELETE FROM radar_values WHERE owner=? AND id IN (SELECT id FROM events WHERE owner=? AND source IN ('zcode','dsh'))").run(monitor.profile.owner,monitor.profile.owner);
      db.prepare("DELETE FROM valuation_dirty WHERE owner=? AND id IN (SELECT id FROM events WHERE owner=? AND source IN ('zcode','dsh'))").run(monitor.profile.owner,monitor.profile.owner);
      // Existing daily cubes must not serve poisoned cached amounts until the
      // next explicit network refresh. Invalidate only affected local results.
      db.prepare('DELETE FROM radar_values WHERE owner=?').run(monitor.profile.owner);
      db.prepare("INSERT OR IGNORE INTO usage_dirty SELECT owner,source,date(at,'+8 hours') FROM events WHERE owner=? GROUP BY owner,source,date(at,'+8 hours')").run(monitor.profile.owner);
      db.prepare("INSERT OR IGNORE INTO valuation_dirty SELECT owner,id FROM events WHERE owner=? AND source IN ('codex','zcode','dsh','claude','copilot','opencode','antigravity')").run(monitor.profile.owner);
      db.prepare('INSERT OR REPLACE INTO valuation_rule VALUES(?,?)').run(monitor.profile.owner,VALUATION_POLICY);
    });
  }
  private refreshLookups(version=this.version()) {
    if(this.lookupVersion!==version){this.lookupVersion=version;this.dayCache.clear();this.dayBytes=0;this.fxCache.clear();this.formulaCache.clear();}
  }
  store(body: string) {
    const cached=this.proofCache.get(body);if(cached)return cached;
    const raw = Buffer.from(body);
    if (raw.length > 12 * 1024 * 1024) throw new Error("证据超过保存限制");
    const digest = hash(raw);
    if(!this.monitor.profile.db.prepare('SELECT 1 FROM evidence_blobs WHERE digest=?').get(digest))this.monitor.profile.db
      .prepare("INSERT OR IGNORE INTO evidence_blobs VALUES(?,?,?,?)")
      .run(digest, "zlib", raw.length, deflateSync(raw, { level: 6 }));
    const reference="@blob:"+digest;this.proofCache.set(body,reference);this.proofBytes+=raw.length*2;while(this.proofBytes>2*1024*1024||this.proofCache.size>128){const first=this.proofCache.keys().next().value!;this.proofBytes-=Buffer.byteLength(first)*2;this.proofCache.delete(first);}return reference;
  }
  body(value: string) {
    if (!value.startsWith("@blob:")) return value;
    const digest = value.slice(6),
      row = this.monitor.profile.db
        .prepare("SELECT * FROM evidence_blobs WHERE digest=?")
        .get(digest) as JsonObject | undefined;
    if (
      !row ||
      row.codec !== "zlib" ||
      row.raw_size < 0 ||
      row.raw_size > 12 * 1024 * 1024
    )
      throw new Error("压缩证据不存在或结构错误");
    let raw: Buffer;
    try {
      raw = inflateSync(row.body, { maxOutputLength: row.raw_size + 1 });
    } catch {
      throw new Error("压缩证据损坏");
    }
    if (raw.length !== row.raw_size || hash(raw) !== digest)
      throw new Error("压缩证据摘要校验失败");
    return raw.toString("utf8");
  }
  /** The table in force for this Profile: the last read, else the transcription. */
  liveRates(): readonly OfficialRate[] {
    if (this.rates) return this.rates;
    const stored = liveTable(this.monitor.profile.db)?.rates;
    return (this.rates = stored ?? officialRates());
  }
  /**
   * Merge a fresh page read into the table in force.
   *
   * Nothing is guessed: a row needs readable input and output prices to be
   * priced, and a row that disagrees with the transcription is replaced by the
   * page — that is what "read it automatically" means here. Returns null when
   * no complete row was read, so an unreadable page never empties the table.
   */
  liveReview(published: { source: OfficialSource; rows: PublishedModel[] }[]): LiveTable | null {
    if (!published.some((table) => table.rows.length)) return null;
    const current = this.liveRates();
    const review = readPublishedReview(published, current);
    const merged = mergePublishedReview(review, current, shanghaiDay(iso()));
    const sources = published.map((table) => ({ vendor: table.source.vendor, models: table.rows.length }));
    return { rates: merged.rates, report: { ...merged.report, sources } };
  }
  version() {
    return (
      this.monitor.profile.db
        .prepare("SELECT version FROM radar_meta WHERE id=1")
        .get() as JsonObject
    ).version;
  }
  index(){const fx=new Map(this.monitor.profile.db.prepare('SELECT * FROM value_fx').all().map((r:JsonObject)=>[r.day,r]));return {prices:this.current.index(),fx,version:this.version()};}
  fxCurrent(){this.refreshLookups();const row=this.lookupFx(new Date().toISOString());return row?{day:row.day,usdCny:new Decimal(row.usd_cad).div(row.cny_cad).toString(),source:row.source,observed:row.observed}: {day:null,usdCny:null};}
  state(_options:JsonObject={}){const models=this.current.rows();return {version:this.version(),policy:CURRENT_PRICE_POLICY,models,totalIntervals:models.length,fxDays:this.index().fx.size,refreshing:this.refreshing,task:this.task,currentOnly:true};}
  saveCurrent(value:JsonObject){const result=this.current.save(value,this.version());this.refreshLookups();this.monitor.responseCache.clear();return {...result,version:this.version()};}
  removeCurrent(model:string,version:number){const result=this.current.remove(model,version,this.version());this.refreshLookups();this.monitor.responseCache.clear();return {...result,version:this.version()};}
  refreshPrices(loader:Loader=loadPrice):Promise<JsonObject>{
    if(this.priceJob)return this.priceJob;
    const job=this.collectPrices(loader);this.priceJob=job;void job.finally(()=>{if(this.priceJob===job)this.priceJob=null;}).catch(()=>{});return job;
  }
  private async collectPrices(loader:Loader){
    const collected=await collectOfficial({loader,tablesOnly:true});
    const review=readPublishedReview(collected.published,this.liveRates());
    const rows=review.rates.flatMap(row=>{const source=collected.published.find(table=>table.source.vendor===row.vendor&&table.rows.includes(row))?.source.url;if(!source)return [];return [{model:row.model,provider:row.vendor,currency:row.currency,quote:{input:row.quote.input,output:row.quote.output,cached:row.quote.cached,write:row.vendor==='OpenAI'?null:row.quote.write},source}];});
    const changed=this.current.applyOfficial(rows);
    if(changed.added||changed.updated){this.refreshLookups();this.monitor.responseCache.clear();}
    const missing=Object.values(OFFICIAL_SOURCES).filter(s=>s.kind==='official_table'&&!collected.published.some(p=>p.source.url===s.url&&p.rows.some(row=>review.rates.includes(row)))).map(s=>({source:s.url,error:'官方价格表没有可核验的完整价格，保留现有价格'}));
    return {pricesChecked:rows.length,pricesAdded:changed.added,pricesUpdated:changed.updated,errors:missing,gaps:[...collected.gaps,...review.partial],observed:collected.observedAt};
  }
  sync(
    start: string,
    end: string,
    options: {
      rows?: JsonObject[];
      catalogDate?: string;
      scope?: string;
      loader?: Loader;
      force?: boolean;
      progress?: (v: JsonObject) => void;
      check?: () => void;
    } = {},
  ): Promise<JsonObject> {
    const previous = this.syncJob,
      next = (
        previous ? previous.catch(() => undefined) : Promise.resolve()
      ).then(() => this.collect(start, end, options));
    this.syncJob = next;
    next
      .finally(() => {
        if (this.syncJob === next) this.syncJob = null;
      })
      .catch(() => {});
    return next;
  }
  private async collect(
    start: string,
    end: string,
    options: {
      rows?: JsonObject[];
      catalogDate?: string;
      scope?: string;
      loader?: Loader;
      force?: boolean;
      progress?: (v: JsonObject) => void;
      check?: () => void;
    },
  ) {
    const today=shanghaiDay(new Date());if(!/^\d{4}-\d{2}-\d{2}$/.test(start)||!/^\d{4}-\d{2}-\d{2}$/.test(end)||start>end||end>today)throw Error('汇率日期范围不正确');
    const p=this.monitor.profile,db=p.db,network=options.loader||loadPrice,observed=iso(),errors:JsonObject[]=[];let fxDays=0;
    try{options.check?.();const latest=db.prepare('SELECT max(day) day,min(day) first FROM value_fx WHERE day>=? AND day<=?').get(addDays(start,-7),end) as JsonObject;
      const first=options.force||!latest.first||latest.first>start?addDays(start,-7):latest.day?addDays(latest.day,-2):addDays(start,-7);
      const {body}=await network(FX_URL+'?start_date='+first+'&end_date='+end);const response=parseExact(body||'{}');if(!Array.isArray(response.observations))throw Error('汇率格式不正确');
      const rows:JsonObject[]=[];let last='';for(const r of response.observations){const day=r.d,usd=new Decimal(String(r.FXUSDCAD?.v)),cny=new Decimal(String(r.FXCNYCAD?.v));if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||day<first||day>end||last&&day<=last||[usd,cny].some(n=>!n.isFinite()||n.lte('.001')||n.gte(100)))throw Error('汇率数据不正确');last=day;rows.push({day,usd_cad:usd.toString(),cny_cad:cny.toString(),source:FX_URL,observed,digest:hash(body!)});}
      options.check?.();p.transaction(()=>{for(const row of rows){const old=db.prepare('SELECT usd_cad,cny_cad FROM value_fx WHERE day=?').get(row.day);if(old&&old.usd_cad===row.usd_cad&&old.cny_cad===row.cny_cad)continue;db.prepare('INSERT OR REPLACE INTO value_fx VALUES(?,?,?,?,?,?)').run(row.day,row.usd_cad,row.cny_cad,row.source,row.observed,row.digest);fxDays++;}if(fxDays){db.prepare('UPDATE radar_meta SET version=version+1 WHERE id=1').run();db.prepare('INSERT OR IGNORE INTO valuation_dirty SELECT owner,id FROM events WHERE owner=?').run(p.owner);}});
    }catch(error){options.check?.();errors.push({source:FX_URL,error:'汇率更新失败，保留已有汇率',detail:(error as Error).message});}
    this.refreshLookups();return {pricesChecked:0,pricesAdded:0,fxDays,errors,gaps:[],observed,currentOnly:true};
  }
  evaluate(row:JsonObject,raw:JsonObject|undefined,currency:string,version=this.version()){
    this.refreshLookups(version);
    const model=String(row.model).replace(STRIP_PREFIX,''),price=this.lookupDay('current').get(model.toLowerCase());
    const fail=(reason:string,proof:JsonObject={})=>({cost:null,currency,valueReason:reason,valueProof:proof,valueParts:{},valueVersion:version});
    if(row.total!=null&&BigInt(row.total)===0n)return {cost:'0',currency,valueReason:'priced',valueProof:{policy:CURRENT_PRICE_POLICY},valueParts:{},valueVersion:version};
    if(!price)return fail('missing_current_price',{model,policy:CURRENT_PRICE_POLICY});
    if(Object.values(price.quote).every(value=>value==='0'))return {cost:'0',currency,valueReason:'priced',valueProof:{policy:CURRENT_PRICE_POLICY,model,source:price.source,quote:price.quote},valueParts:{input:'0',cached:'0',write:'0',output:'0'},valueVersion:version};
    if(!raw)return fail('missing_usage_evidence');
    const u=raw.last_token_usage&&Object.keys(raw.last_token_usage).length?raw.last_token_usage:raw.usage;
    if(!u)return fail('missing_usage_evidence');
    const write=raw.cacheWriteTokens??u.cache_write_input_tokens??u.cache_creation_input_tokens??u.cacheWriteTokens??0,write1h=raw.cacheWrite1hTokens??0;
    if([row.input,row.output,row.cached].some(n=>n==null))return fail('missing_usage_details');
    let written:bigint,oneHour:bigint;try{written=BigInt(write);oneHour=BigInt(write1h);}catch{return fail('conflicting_usage_evidence');}
    if(written<0n||oneHour<0n||oneHour>written||BigInt(row.cached)+written>BigInt(row.input))return fail('conflicting_usage_evidence');
    let incoming=u.input??u.input_tokens??u.inputTokens,outgoing=u.output??u.output_tokens??u.outputTokens,cached=u.cached??u.cached_input_tokens??u.cacheReadTokens,total=u.total??u.total_tokens??u.totalTokens;
    if('inputTokens' in u&&incoming!=null&&cached!=null)incoming=BigInt(incoming)+BigInt(cached)+written;
    if(incoming==null&&total!=null&&outgoing!=null)incoming=BigInt(total)-BigInt(outgoing);
    if(total==null&&incoming!=null&&outgoing!=null)total=BigInt(incoming)+BigInt(outgoing);
    if([incoming,outgoing,total,cached].every(v=>v!=null)&&BigInt(incoming)+BigInt(outgoing)!==BigInt(total)&&BigInt(incoming)+BigInt(cached)+written+BigInt(outgoing)===BigInt(total))incoming=BigInt(incoming)+BigInt(cached)+written;
    if([row.input,row.output,row.total,row.cached].some((v,i)=>v==null||[incoming,outgoing,total,cached][i]==null||BigInt(v)!==BigInt([incoming,outgoing,total,cached][i])))return fail('conflicting_usage_evidence');
    if(raw.model&&String(raw.model).replace(STRIP_PREFIX,'').toLowerCase()!==model.toLowerCase())return fail('conflicting_model_evidence');
    const quantities:JsonObject={input:BigInt(row.input)-BigInt(row.cached)-written,cached:row.cached,output:row.output,write:written-oneHour,write1h:oneHour};
    if(Object.entries(quantities).some(([k,v])=>BigInt(v)!==0n&&price.quote[k]==null))return fail('missing_component_price',{model});
    const parts:Record<string,Decimal>=Object.fromEntries(Object.entries(quantities).map(([key,value])=>[key,new Decimal(String(value)).times(price.quote[key]||'0').div(1000000)]));
    const proof:JsonObject={policy:CURRENT_PRICE_POLICY,model,source:price.source,priceDate:'current',updatedAt:price.updatedAt,quote:price.quote,priceCurrency:price.currency,assumptions:['所有日期按当前模型表单价估算，非实际账单',...(write===0&&raw.cacheWriteTokens==null&&u.cache_write_input_tokens==null?['未报告缓存写入，按未写入情景估算']:[])]};
    if(price.currency!==currency){const fx=this.lookupFx(row.at);if(!fx)return fail('missing_historical_fx',proof);const ratio=new Decimal(fx.usd_cad).div(fx.cny_cad);for(const key in parts)parts[key]=price.currency==='USD'?parts[key].times(ratio):parts[key].div(ratio);proof.fx={rate:ratio.toString(),rateDate:fx.day,usageDate:shanghaiDay(row.at),source:fx.source,digest:fx.digest};}
    const amount=Object.values(parts).reduce((sum,n)=>sum.plus(n),new Decimal(0));parts.write=parts.write.plus(parts.write1h);delete parts.write1h;
    return {cost:amount.toString(),currency,valueReason:'priced',valueProof:proof,valueParts:Object.fromEntries(Object.entries(parts).map(([k,v])=>[k,v.toString()])),valueVersion:version};
  }
  /** Dashboard reads prepared hot amounts only; evidence validation belongs to the background queue. */
  cachedRows(rows:JsonObject[],currency='USD'){
    if(!['USD','CNY'].includes(currency))throw Error('等价值币种须为 USD 或 CNY');
    const db=this.monitor.profile.db,name=currency.toLowerCase(),owner=this.monitor.profile.owner;
    if(db.usageStorage){
      const read=db.prepare('SELECT lingxi_decimal(v.'+name+'_cost) cost,v.'+name+'_reason reason,'+['input','cached','write','output'].map(part=>part==='output'?`lingxi_decimal_output(v.${name}_output,v.${name}_cost,v.${name}_input,v.${name}_cached,v.${name}_write) AS output`:`lingxi_decimal(v.${name}_${part}) AS ${part}`).join(',')+' FROM compact_valuations v WHERE v.owner=(SELECT k FROM usage_strings WHERE value=?) AND v.id=(SELECT k FROM usage_ids WHERE lingxi_id(value)=?) AND NOT EXISTS(SELECT 1 FROM compact_valuation_dirty d WHERE d.owner=v.owner AND d.id=v.id)');
      return rows.map(row=>{const value=read.get(owner,row.id) as JsonObject|undefined;return {...row,cost:value?.cost??null,currency,valueReason:value?.reason||'valuation_pending',valueParts:value?Object.fromEntries(['input','cached','write','output'].map(part=>[part,value[part]])):{}};});
    }
    const read=db.prepare('SELECT result FROM radar_values v WHERE owner=? AND id=? AND currency=? AND NOT EXISTS(SELECT 1 FROM valuation_dirty d WHERE d.owner=v.owner AND d.id=v.id)');
    return rows.map(row=>{const saved=read.get(owner,row.id,currency) as JsonObject|undefined,value=saved?parseExact(saved.result):null;return {...row,...value,cost:value?.cost??null,currency,valueReason:value?.valueReason||'valuation_pending'};});
  }
  rows(rows: JsonObject[], currency = 'USD', readonly = false, includeProof = false) {
    if(!['USD','CNY'].includes(currency))throw new Error('等价值币种须为 USD 或 CNY');
    const p=this.monitor.profile,db=p.db,read=db.prepare('SELECT fingerprint,result FROM radar_values WHERE owner=? AND id=? AND currency=?'),codex=db.prepare('SELECT raw FROM codex_evidence WHERE owner=? AND id=? AND verified=1'),agent=db.prepare('SELECT raw FROM agent_evidence WHERE owner=? AND id=? AND verified=1'),save=db.prepare('INSERT OR REPLACE INTO radar_values VALUES(?,?,?,?,?)');
    const version=this.version();this.refreshLookups(version);
    const updates:JsonObject[]=[];
    const result=rows.map(row=>{
      const keys=row._storageKeys,name=currency.toLowerCase();
      const old=keys?db.prepare('SELECT lower(hex('+name+'_fingerprint)) fingerprint,'+name+'_payload payload FROM compact_valuations WHERE owner=? AND id=?').get(keys.owner,keys.id):read.get(p.owner,row.id,currency) as JsonObject|undefined;
      const day=shanghaiDay(row.at),model=String(row.model).replace(STRIP_PREFIX,''),price=this.lookupDay(day).get(model.toLowerCase()),previous=this.lookupDay(addDays(day,-1)).get(model.toLowerCase()),fx=price?.currency===currency?null:this.lookupFx(row.at);
      const rawText=price?.unsupported?undefined:keys?db.prepare('SELECT lingxi_read_payload(p.delta,p.pack,p.ordinal,'+(row.source==='codex'?4:0)+') raw FROM compact_'+(row.source==='codex'?'codex_evidence':'agent_evidence')+' e JOIN usage_payloads p ON p.k=e.payload WHERE e.owner=? AND e.id=? AND e.verified=1').get(keys.owner,keys.id)?.raw:((row.source==='codex'?codex:agent).get(p.owner,row.id) as JsonObject|undefined)?.raw;
      let raw=rawText?this.rawCache.get(rawText):undefined;if(rawText&&!raw){raw=parseExact(rawText);if(rawText.length<8000)this.rawCache.set(rawText,raw!);}
      const signature=canonical([VALUATION_POLICY,row.source,model,row.at,shanghaiDay(row.at),row.input,row.output,row.cached,row.total,raw?[raw.model,raw.last_token_usage&&Object.keys(raw.last_token_usage).length?raw.last_token_usage:raw.usage,raw.cacheWriteTokens,raw.cacheWrite1hTokens]:null,price?.digest||null,previous?.digest||null,fx?[fx.day,fx.usd_cad,fx.cny_cad]:null,currency]);
      let memo=this.formulaCache.get(signature);const fingerprint=memo?.fingerprint||hash(signature);let value:JsonObject;
      // Preparation only needs changed results. A matching persisted fingerprint
      // must not decompress the old result just to throw it away afterwards.
      if(this.preparedUpdates&&old?.fingerprint===fingerprint)return row;
      if(old?.fingerprint===fingerprint)value=parseExact(keys?db.prepare('SELECT lingxi_read_payload(delta,pack,ordinal,0) result FROM usage_payloads WHERE k=?').get(old.payload).result:old.result);
      else{if(!memo){const evaluated=this.evaluate(row,raw,currency,version),{valueProof,valueVersion,currency:unusedCurrency,...rest}=evaluated;const compact:JsonObject=rest;compact._proof=this.store(encode(valueProof||{}));memo={fingerprint,value:compact};this.formulaCache.set(signature,memo);while(this.formulaCache.size>512)this.formulaCache.delete(this.formulaCache.keys().next().value!);}value=memo.value;updates.push({id:row.id,fingerprint,value,keys:row._storageKeys,source:row.source,day:shanghaiDay(row.at)});}
      value={...value,currency,valueVersion:version};
      if(includeProof&&value._proof){value={...value,valueProof:parseExact(this.body(value._proof))};delete value._proof;}
      return {...row,...value};
    });
    if(updates.length&&this.preparedUpdates){for(const row of updates){const saved=this.preparedUpdates.get(row.id)||{id:row.id,keys:row.keys,source:row.source,day:row.day};saved[currency.toLowerCase()]=row;this.preparedUpdates.set(row.id,saved);}}else if(updates.length)p.transaction(()=>{db.exec("CREATE TABLE IF NOT EXISTS usage_dirty(owner TEXT,source TEXT,day TEXT,PRIMARY KEY(owner,source,day))");const dirty=db.prepare("INSERT OR IGNORE INTO usage_dirty VALUES(?,?,?)");for(const r of updates){if(db.usageStorage)writeCompactValuation(db,p.owner,r.id,currency,r.fingerprint,r.value,r.keys);else save.run(p.owner,r.id,currency,r.fingerprint,encode(r.value));dirty.run(p.owner,r.source,r.day);}});
    if(updates.length)this.monitor.responseCache.clear();
    return result;
  }
  requirements(scope='') {
    const p=this.monitor.profile,where=scope?' AND source=?':'';return p.db.prepare("SELECT DISTINCT substr(at,1,10) AS day,model FROM events WHERE owner=? AND source IN ('codex','zcode','dsh','claude','copilot','opencode','antigravity')"+where+" ORDER BY day").all(...(scope?[p.owner,scope]:[p.owner])).map((row:JsonObject)=>({at:row.day+'T00:00:00Z',model:row.model}));
  }
  /** 待计价队列里是否还有该来源的行（供后台批量消化判断，不写库）。 */
  hasPending(scope: string) {
    const p = this.monitor.profile, db = p.db;
    const compact = db.usageStorage;
    const ownerKey = compact ? (db.prepare('SELECT k FROM usage_strings WHERE value=?').get(p.owner)?.k ?? null) : null;
    if (compact && ownerKey == null) return false;
    const stmt = compact
      ? db.prepare('SELECT 1 FROM compact_valuation_dirty d CROSS JOIN compact_events e WHERE d.owner=? AND d.id=e.id AND e.owner=d.owner AND e.source=(SELECT k FROM usage_strings WHERE value=?) LIMIT 1')
      : db.prepare('SELECT 1 FROM valuation_dirty d CROSS JOIN events e WHERE d.owner=? AND d.id=e.id AND e.owner=d.owner AND e.source=? LIMIT 1');
    return !!stmt.get(...(compact ? [ownerKey, scope] : [p.owner, scope]));
  }
  /**
   * 把还没有等价值的事件补进计价队列。
   * 紧凑存储迁移时会丢弃 value_* 触发器（触发器无法挂在视图上），所以本地来源
   * （dsh/zcode）没有自动入队的途径，必须显式回填；这里按事件倒序限量，避免一次性扫全库。
   */
  backfillQueue(scope: string, limit = 4000) {
    const p = this.monitor.profile, db = p.db;
    const compact = !!db.usageStorage;
    const ownerKey = compact ? (db.prepare('SELECT k FROM usage_strings WHERE value=?').get(p.owner)?.k ?? null) : null;
    if (compact && ownerKey == null) return 0;
    const source = String(scope);
    const sql = compact
      ? 'INSERT OR IGNORE INTO compact_valuation_dirty(owner,id) SELECT e.owner,e.id FROM compact_events e WHERE e.owner=? AND e.source=(SELECT k FROM usage_strings WHERE value=?) AND NOT EXISTS(SELECT 1 FROM compact_valuations v WHERE v.owner=e.owner AND v.id=e.id) ORDER BY e.at DESC LIMIT ?'
      : 'INSERT OR IGNORE INTO valuation_dirty(owner,id) SELECT e.owner,e.id FROM events e WHERE e.owner=? AND e.source=? AND NOT EXISTS(SELECT 1 FROM radar_values v WHERE v.owner=e.owner AND v.id=e.id) ORDER BY e.at DESC LIMIT ?';
    const before = compact
      ? Number((db.prepare('SELECT count(*) AS n FROM compact_valuation_dirty WHERE owner=?').get(ownerKey) as JsonObject).n)
      : Number((db.prepare('SELECT count(*) AS n FROM valuation_dirty WHERE owner=?').get(p.owner) as JsonObject).n);
    db.prepare(sql).run(...(compact ? [ownerKey, source, limit] : [p.owner, source, limit]));
    const after = compact
      ? Number((db.prepare('SELECT count(*) AS n FROM compact_valuation_dirty WHERE owner=?').get(ownerKey) as JsonObject).n)
      : Number((db.prepare('SELECT count(*) AS n FROM valuation_dirty WHERE owner=?').get(p.owner) as JsonObject).n);
    return after - before;
  }
  /** 后台消化本地来源的待计价队列；返回处理是否仍有剩余。 */
  private settlements=new Map<string,Promise<boolean>>();
  async idle(){await Promise.allSettled([...this.settlements.values()]);}
  settleLocal(scope:string,check:()=>void=()=>{}):Promise<boolean>{
    const key=this.monitor.profile.owner+'\0'+scope,old=this.settlements.get(key);if(old)return old;
    const pending=this.settleLocalRows(scope,check);this.settlements.set(key,pending);
    void pending.finally(()=>{if(this.settlements.get(key)===pending)this.settlements.delete(key);}).catch(()=>{});return pending;
  }
  private async settleLocalRows(scope: string, check: () => void = () => {}) {
    const queued = this.backfillQueue(scope);
    if (!queued && !this.hasPending(scope)) return false;
    // A no-op price check must not evict every filter/Agent snapshot.
    try { await this.prepareRows(scope, check); }
    finally { this.monitor.refreshSnapshots(); }
    return this.hasPending(scope);
  }
  async prepareRows(scope:string,check:()=>void=()=>{},progress?:(v:JsonObject)=>void){
    const p=this.monitor.profile,db=p.db,where=scope?' AND e.source=?':'';
    const compact=db.usageStorage,ownerKey=compact?db.prepare('SELECT k FROM usage_strings WHERE value=?').get(p.owner)?.k:null;
    if(compact&&ownerKey==null){check();progress?.({phase:'valuation',completed:0,total:0});return;}
    if(compact)db.exec('CREATE TABLE IF NOT EXISTS usage_dirty(owner TEXT,source TEXT,day TEXT,PRIMARY KEY(owner,source,day))');
    const stmt=db.prepare(compact?'SELECT '+compactEventProjection()+',d.owner AS storage_owner,d.id AS storage_id FROM compact_valuation_dirty d CROSS JOIN compact_events e WHERE e.owner=d.owner AND e.id=d.id AND d.owner=?'+(scope?' AND e.source=(SELECT k FROM usage_strings WHERE value=?)':'')+' LIMIT 64':'SELECT e.* FROM valuation_dirty d CROSS JOIN events e WHERE d.owner=? AND e.owner=d.owner AND e.id=d.id'+where+' LIMIT 64').safeIntegers();
    const args=[compact?ownerKey:p.owner,...(scope?[scope]:[])];
    const preferred=compact&&scope==='codex'?db.prepare('SELECT '+compactEventProjection()+',d.owner AS storage_owner,d.id AS storage_id,x.payload AS proof_payload FROM compact_codex_evidence x INDEXED BY compact_codex_payload_scan CROSS JOIN compact_valuation_dirty d CROSS JOIN compact_events e WHERE x.owner=? AND x.payload>? AND d.owner=x.owner AND d.id=x.id AND e.owner=d.owner AND e.id=d.id AND e.source=(SELECT k FROM usage_strings WHERE value=?) ORDER BY x.payload LIMIT 64').safeIntegers():null;
    let proofCursor:number|bigint=0;
    let completed=0;const total=progress?Number((db.prepare("SELECT count(*) AS n FROM valuation_dirty d JOIN events e ON e.owner=d.owner AND e.id=d.id WHERE d.owner=?"+(scope?" AND e.source=?":"")).get(...(scope?[p.owner,scope]:[p.owner])) as JsonObject).n):0;
    while(true){
      let savedRows:JsonObject[]=preferred?.all(ownerKey,proofCursor,scope)||[];
      if(savedRows.length)proofCursor=savedRows.at(-1)!.proof_payload;else savedRows=stmt.all(...args);
      const batch=savedRows.map((saved:JsonObject)=>{
        const {storage_owner,storage_id,proof_payload,...values}=saved;
        const row=Object.fromEntries(Object.entries(values).map(([key,value])=>[key,typeof value==='bigint'&&value<=BigInt(Number.MAX_SAFE_INTEGER)?Number(value):value]));
        if(compact)Object.defineProperty(row,'_storageKeys',{value:{owner:storage_owner,id:storage_id}});
        return row;
      });
      if(!batch.length)break;check();
      batch.sort((a:JsonObject,b:JsonObject)=>String(a.at).localeCompare(String(b.at)));
      const days:JsonObject[][]=[];for(const row of batch){const group=days.at(-1);if(group&&String(group[0].at).slice(0,10)===String(row.at).slice(0,10))group.push(row);else days.push([row]);}
      const groups=days.every(group=>{const day=shanghaiDay(group[0].at);return this.dayCache.has(day)&&this.dayCache.has(addDays(day,-1));})?[batch]:days;
      // One durable commit per bounded batch: both currencies, queue removal
      // and evidence sealing succeed together, without weakening WAL durability.
      try{p.transaction(()=>{if(compact)this.preparedUpdates=new Map();try{for(const group of groups)for(const currency of ['USD','CNY'])this.rows(group,currency);if(this.preparedUpdates){const dirty=db.prepare('INSERT OR IGNORE INTO usage_dirty VALUES(?,?,?)');writeCompactValuationBatch(db,p.owner,[...this.preparedUpdates.values()]);for(const row of this.preparedUpdates.values())dirty.run(p.owner,row.source,row.day);}}finally{this.preparedUpdates=null;}const remove=db.prepare(compact?'DELETE FROM compact_valuation_dirty WHERE owner=? AND id=?':'DELETE FROM valuation_dirty WHERE owner=? AND id=?');for(const row of batch){if(compact)remove.run(ownerKey,row._storageKeys.id);else remove.run(p.owner,row.id);}packPendingUsage(db,128);check();});}
      catch(error){
        // Proofs and formula results created in this transaction may refer to
        // rolled-back rows. A retry must rebuild them from persistent data.
        this.proofCache.clear();this.proofBytes=0;this.formulaCache.clear();
        throw error;
      }
      completed+=batch.length;progress?.({phase:"valuation",completed,total:Math.max(completed,total)});await new Promise(resolve=>setImmediate(resolve));
    }
    return completed;
  }
  /**
   * Detail view for one official row.
   *
   * There is no aggregation API for the official tables we can read, so this returns
   * exactly what the cited page states — both peak windows, the off-peak fraction
   * and the effective dates — instead of proxying a third-party detail endpoint.
   */
  async details(params:JsonObject){const model=String(params.model||'').toLowerCase(),row=this.current.index().get(model);if(!row)throw Error('模型未在当前价表中');return row;}
  matchModels(models:unknown){
    if(!Array.isArray(models)||models.length>500||models.some(model=>typeof model!=='string'||model.length>300))throw Error('模型列表不正确');this.refreshLookups();const index=this.lookupDay('current');return {version:this.version(),rows:[...new Set(models)].map(requested=>{const row=index.get(requested.toLowerCase().replace(STRIP_PREFIX,''));return {requested,matched:row?.model||null,provider:row?.provider||'',currency:row?.currency||null,quote:row?.quote||null};})};
  }
  catalog(params:JsonObject){let rows=this.current.rows();const search=String(params.search||'').toLowerCase();if(search)rows=rows.filter(row=>(row.model+' '+row.provider).toLowerCase().includes(search));return {rows,total:rows.length,version:this.version(),currentOnly:true,policy:CURRENT_PRICE_POLICY};}
  async history(_params:JsonObject){throw Object.assign(Error('模型价格历史已取消，请查看当前模型价表'),{statusCode:410});}
  fxSeries(params: JsonObject) {
    const end = params.end || shanghaiDay(new Date()),
      start = params.start || addDays(end, -30),
      chosen = params.date || end;
    if (
      start > end ||
      chosen > shanghaiDay(new Date()) ||
      end > shanghaiDay(new Date()) ||
      (Date.parse(end) - Date.parse(start)) / 86400000 > 1096
    )
      throw new Error("汇率日期范围不正确");
    let card: JsonObject | null = null;
    const series: JsonObject[] = [];
    for (const row of this.monitor.profile.db
      .prepare("SELECT * FROM value_fx WHERE day>=? AND day<=? ORDER BY day")
      .all(
        addDays(start < chosen ? start : chosen, -7),
        end > chosen ? end : chosen,
      ) as JsonObject[]) {
      const rate = new Decimal(row.usd_cad).div(row.cny_cad),
        item = {
          date: row.day,
          usdCny: rate.toString(),
          cnyUsd: new Decimal(1).div(rate).toString(),
          source: row.source,
        };
      if (row.day >= start && row.day <= end) series.push(item);
      if (
        row.day <= chosen &&
        (Date.parse(chosen) - Date.parse(row.day)) / 86400000 <= 7
      )
        card = { ...item, requestedDate: chosen, carried: row.day !== chosen };
    }
    return {
      series,
      card,
      start,
      end,
      source: "https://www.bankofcanada.ca/valet/",
    };
  }
  /** Official table for a model name, or null when the vendor page is link-only. */
  officialDetail(model: string) {
    return officialRate(model, this.liveRates());
  }
}
function officialRateByModel(model: string, rates: readonly OfficialRate[]): OfficialRate | null {
  return officialRate(model, rates);
}
/** The quote shown for a day: the table's peak column, labelled as such. */
function officialRateQuote(rate: OfficialRate, day: string) {
  const applicable = officialQuoteFor(rate, day);
  if (applicable.status === 'unknown') return {} as Record<string, string | null>;
  return { input: rate.quote.peak.input, output: rate.quote.peak.output, cached: rate.quote.peak.cached, write: rate.quote.peak.write };
}
export class ValuationTasks {
  private live = new Set<string>();
  async idle() {
    while (this.running)
      await new Promise((resolve) => setTimeout(resolve, 25));
  }
  constructor(
    readonly pricing: Pricing,
    readonly control: Control,
    readonly syncAgent: (scope: string) => Promise<unknown>,
  ) {}
  autoStatus(){
    const p=this.control.profile,history=p.read<JsonObject>('pricing-auto-update',{});
    return {enabled:this.control.state().config.fxAutoUpdate!==false,timezone:'Asia/Shanghai',
      ...history,modelPrices:p.read<JsonObject>('model-pricing-auto-update',{}),task:this.status('codex'),pricePolicy:VALUATION_POLICY,
      notice:'按上海日期每天自动获取汇率和可核验的官方模型价格；手动修改的价格保留。'};
  }
  setAuto(enabled:unknown){
    if(typeof enabled!=='boolean')throw Error('自动更新设置必须为布尔值');
    this.control.saveConfig({fxAutoUpdate:enabled});
    if(enabled)this.tickAuto();
    return this.autoStatus();
  }
  tickAuto(){
    const profile=this.control.profile,priceDay=shanghaiDay(new Date()),priceState=profile.read<JsonObject>('model-pricing-auto-update',{});
    if(this.control.state().config.fxAutoUpdate!==false&&priceState.lastSuccessDay!==priceDay&&Date.now()-Number(priceState.attemptedMs||0)>=900000){
      profile.write('model-pricing-auto-update',{...priceState,attemptedMs:Date.now(),lastAttemptDay:priceDay});
      void this.pricing.refreshPrices().then(result=>profile.write('model-pricing-auto-update',{lastAttemptDay:priceDay,lastSuccessDay:result.errors.length?priceState.lastSuccessDay:priceDay,attemptedMs:Date.now(),updatedAt:iso(),errors:result.errors})).catch(()=>profile.write('model-pricing-auto-update',{...priceState,lastAttemptDay:priceDay,attemptedMs:Date.now(),updatedAt:iso(),errors:[{error:'官方模型价格更新失败，保留已有价格'}]}));
    }
    if(this.pricing.refreshing||this.control.state().config.fxAutoUpdate===false)return;
    const p=this.control.profile,day=shanghaiDay(new Date()),state=p.read<JsonObject>('pricing-auto-update',{});if(state.lastSuccessDay===day||Date.now()-Number(state.attemptedMs||0)<900000)return;
    p.write('pricing-auto-update',{...state,attemptedMs:Date.now(),lastAttemptDay:day});
    const days=this.pricing.requirements().map(row=>shanghaiDay(row.at)),start=days.sort()[0]||day;
    void this.pricing.sync(start,day).then(result=>{p.write('pricing-auto-update',{lastAttemptDay:day,lastSuccessDay:result.errors?.length?state.lastSuccessDay:day,attemptedMs:Date.now(),updatedAt:iso(),errors:result.errors});}).catch(()=>{});
  }
  private flag(scope: string) {
    // 计价开关按来源分别记录（codexValuationEnabled、dshValuationEnabled…）。
    // 非 codex 来源的逐条计价不依赖准备任务，但开关名仍需合法，避免写入任意配置键。
    if (!/^[A-Za-z][A-Za-z0-9_-]*$/.test(scope))
      throw new Error("计价工具不正确");
    return scope + "ValuationEnabled";
  }
  status(scope: string) {
    this.flag(scope);
    const p = this.control.profile,
      state = p.read<JsonObject>("valuation-" + scope, {
        status: "idle",
        scope,
      });
    if (state.status === "running" && !this.live.has(state.id)) {
      Object.assign(state, {
        status: "failed",
        error: "后台重启，准备尚未完成；请重试或取消",
      });
      p.write("valuation-" + scope, state);
    }
    if(state.coverage&&state.versions?.rule!==VALUATION_POLICY){
      delete state.coverage;delete state.versions;
      if(state.status==='complete')state.status='stale';
      p.write('valuation-'+scope,state);
    }
    return state;
  }
  disable(scope: string) {
    const p = this.control.profile,
      state = this.status(scope);
    if(state.status!=="complete")Object.assign(state, { status: "cancelled", finished: Date.now() / 1000 });
    p.transaction(() => {
      p.write("valuation-" + scope, state);
      this.control.saveConfig({ [this.flag(scope)]: false });
    });
    return {
      features: Object.fromEntries(
        Object.entries(this.control.state().config).filter(
          ([k]) =>
            k.endsWith("ValuationEnabled") ||
            ["promptAutosave", "promptAIEnabled"].includes(k),
        ),
      ),
      task: state,
    };
  }
  start(scope: string, background = false) {
    const current = this.status(scope);
    if (current.status === "running") return current;
    const p = this.control.profile;
    if(!background && current.coverage){this.control.saveConfig({[this.flag(scope)]:true});return {...current,status:'complete'};}
    const id = uid(),
      owner = p.owner,
      state: JsonObject = {
        background,
        ...(background?{coverage:current.coverage,versions:current.versions}:{}),
        id,
        scope,
        status: "running",
        phase: "usage",
        completed: 0,
        total: 1,
        created: Date.now() / 1000,
        deadline: Date.now() / 1000 + 300,
      };
    this.live.add(id);
    if(!background)this.control.saveConfig({ [this.flag(scope)]: false });
    const enableAfter = !background || this.control.state().config[this.flag(scope)] === true;
    p.write("valuation-" + scope, state);
    const check = () => {
        const saved = p.read<JsonObject>("valuation-" + scope, {});
        if (owner !== p.owner || saved.id !== id || saved.status !== "running")
          throw new Error("计价准备已取消");
        if (Date.now() / 1000 >= state.deadline)
          throw new Error("准备超过五分钟，请重试或取消");
      },
      update = (values: JsonObject) => {
        check();
        Object.assign(state, values);
        p.write("valuation-" + scope, state);
      };
    Promise.resolve()
      .then(async () => {
        check();
        const rows = this.pricing.requirements(scope),
          dates = rows
            .map((r) => new Date(r.at).toISOString().slice(0, 10))
            .sort(),
          today = new Date().toISOString().slice(0, 10);
        update({ phase: "prices", completed: 0, total: new Set(dates).size });
        const result = await this.pricing.sync(
          dates[0] || today,
          dates.at(-1) || today,
          { rows, scope, force: background, progress: update, check },
        );
        if (result.errors.length)
          throw new Error("官方价格页或汇率网络同步失败；缓存保留，请重试或取消");
        update({ phase: "valuation", completed: 0, total: 2 });
        const coverage: JsonObject = {};
        let stable = false;
        while (!stable) {
          await this.pricing.prepareRows(scope,check,update);
          for (const [n, currency] of ["USD", "CNY"].entries()) {
            check();
            const snapshot = this.pricing.monitor.snapshot({
              scope,
              source: scope,
              period: "all",
              value_currency: currency,
              valuation_enabled: true,
            });
            this.pricing.monitor.snapshot({
              scope,
              source: scope === "codex" ? scope : "",
              period: "30",
              value_currency: currency,
              valuation_enabled: true,
            });
            coverage[currency] = {
              summary: snapshot.valuation?.summary,
              issues: snapshot.valuation?.issues || {},
              priceVersion: this.pricing.version(),
              dataVersion: snapshot.dataVersion,
            };
            update({ phase: "valuation", completed: n + 1, total: 2 });
          }
          stable = ["dataVersion", "priceVersion"].every(
            (k) => coverage.USD[k] === coverage.CNY[k],
          );
          if (!stable) update({ phase: "valuation", completed: 0, total: 2 });
        }
        check();
        Object.assign(state, {
          status: "complete",
          phase: "ready",
          coverage,
          versions: {
            rule:VALUATION_POLICY,
            priceAndFx: coverage.USD.priceVersion,
            usage: coverage.USD.dataVersion,
          },
          finished: Date.now() / 1000,
        });
        p.transaction(() => {
          this.control.saveConfig({ [this.flag(scope)]: enableAfter });
          p.write("valuation-" + scope, state);
        });
      })
      .catch((error) => {
        const saved = p.read<JsonObject>("valuation-" + scope, {});
        if (saved.id === id && saved.status === "running") {
          Object.assign(saved, {
            status: "failed",
            error:
              error.message?.slice(0, 400) ||
              "准备失败，缓存保留；请重试或取消",
            finished: Date.now() / 1000,
          });
          p.write("valuation-" + scope, saved);
        }
      })
      .finally(() => this.live.delete(id));
    return { ...state };
  }
  get running() {
    return !!this.live.size;
  }
}
