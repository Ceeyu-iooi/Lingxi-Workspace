import {Decimal} from 'decimal.js';
import {quotaWindows} from '../shared/usage-presentation.ts';
import {addDays,shanghaiDay} from './usage-summary.ts';
import {type ProfileStore,type JsonObject} from './profile.ts';
/** Measured weekly-quota deltas only: resets, gaps and midnight boundaries never become fabricated history. */
export class QuotaHistory{
 constructor(private p:ProfileStore){p.db.exec('CREATE TABLE IF NOT EXISTS codex_weekly_daily(owner TEXT,account TEXT,day TEXT,consumed TEXT NOT NULL,first_at TEXT,last_at TEXT,samples INTEGER,partial INTEGER,PRIMARY KEY(owner,account,day))');}
 observe(snapshot:JsonObject){
  const window=quotaWindows(snapshot.quota).find(w=>w.minutes===10080),at=Date.parse(snapshot.observedAt),account=snapshot.accountIdentity;
  if(!window||window.reset==null||!account||!Number.isFinite(at)||snapshot.stale)return;
  const p=this.p,day=shanghaiDay(at),used=new Decimal(100).minus(String(window.remaining)),key='codex-weekly-observation',previous=p.read<JsonObject>(key,{});
  if(previous.account===account&&Date.parse(previous.at)>=at)return;
  p.transaction(()=>{
   const prior=p.db.prepare('SELECT * FROM codex_weekly_daily WHERE owner=? AND account=? AND day=?').get(p.owner,account,day) as JsonObject|undefined;
   let delta=new Decimal(0),partial=prior?.partial??1;
   const paired=previous.account===account&&previous.reset===window.reset&&shanghaiDay(previous.at)===day;
   if(paired&&used.gte(previous.used)){delta=used.minus(previous.used);if(at-Date.parse(previous.at)>600000)partial=1;}
   else if(previous.account===account&&shanghaiDay(previous.at)!==day)p.db.prepare('UPDATE codex_weekly_daily SET partial=1 WHERE owner=? AND account=? AND day=?').run(p.owner,account,shanghaiDay(previous.at));
   if(!paired||used.lt(previous.used))partial=1;
   p.db.prepare('INSERT INTO codex_weekly_daily VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(owner,account,day) DO UPDATE SET consumed=excluded.consumed,last_at=excluded.last_at,samples=excluded.samples,partial=excluded.partial').run(p.owner,account,day,new Decimal(prior?.consumed||0).plus(delta).toString(),prior?.first_at||snapshot.observedAt,snapshot.observedAt,(prior?.samples||0)+1,partial);
   p.write(key,{account,at:snapshot.observedAt,reset:window.reset,used:used.toString()});
  });
 }
 daily(start:string,end:string){const p=this.p,saved=p.read<JsonObject>('codex-quota-cache',{}),account=saved.accountIdentity;const rows=account?p.db.prepare('SELECT * FROM codex_weekly_daily WHERE owner=? AND account=? AND day>=? AND day<=? ORDER BY day').all(p.owner,account,start,end) as JsonObject[]:[];const byDay=new Map(rows.map(r=>[r.day,r]));if(!rows.length)return {series:[],basis:'weekly-quota',unit:'percent',observedOnly:true};start=rows[0].day>start?rows[0].day:start;const days:JsonObject[]=[];for(let day=start;day<=end;day=addDays(day,1)){const row=byDay.get(day);days.push({date:day,total:row&&row.samples>1?Number(row.consumed):null,partial:!!row?.partial,samples:row?.samples||0,firstAt:row?.first_at||null,lastAt:row?.last_at||null});}return {series:days,basis:'weekly-quota',unit:'percent',observedOnly:true,notice:'仅累计实际观测到的周额度增量；首次读取、跨日和重置边界及未观测时段保留缺口，不能由Token或剩余额度反推历史。'};}
}
