import type { Count, SessionUsageResult } from '../../src/shared/session-usage';
import { isNamedUserSession } from '../../src/shared/session-visibility';

export type FlowProject = NonNullable<SessionUsageResult['projects']>[number];
export interface FlowLeaf { label: string; value: bigint; requests: number; }
export interface FlowGroup extends FlowLeaf { leaves: FlowLeaf[]; }
export interface SessionFlow {
  /** Positive, reported token mass only. Unknown is never treated as verified zero. */
  value: bigint; unknown: number; zeros: number; groups: FlowGroup[];
}
const exact = (value: Count): bigint | null =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? BigInt(value) :
  typeof value === 'string' && /^\d+$/.test(value) ? BigInt(value) : null;
const order = (a: FlowLeaf, b: FlowLeaf) => a.value === b.value ? a.label.localeCompare(b.label,'zh-CN') : a.value > b.value ? -1 : 1;
const sum = (name:string, rows: FlowLeaf[]): FlowLeaf =>
  rows.reduce((all,r) => ({label:name,value:all.value+r.value,requests:all.requests+r.requests}), {label:name,value:0n,requests:0});
/** The API assigns each filtered request to a single project/session bucket. Sum the
 * leaf level only; project.total and fullTotal are not additional contributions. */
export function sessionFlowData(projects: FlowProject[], groupCap=7, leafCap=3): SessionFlow {
  let unknown=0, zeros=0, value=0n;
  const groups: FlowGroup[]=[];
  for (const project of projects) {
    let name=project.project.split(/[\\/]/).filter(Boolean).at(-1) || '未记录工作区';
    const named: FlowLeaf[]=[];
    const unnamed: FlowLeaf={label:'未命名及内部会话',value:0n,requests:0};
    for (const s of project.sessions) {
      const v=exact(s.total);
      if(v===null){unknown++;continue;}
      if(v===0n){zeros++;continue;}
      value+=v;
      if(!isNamedUserSession(s)){unnamed.value+=v;unnamed.requests+=s.requests;continue;}
      named.push({label:s.title!.trim(),value:v,requests:s.requests});
    }
    named.sort(order);
    const visible=named.slice(0,Math.max(1,leafCap));
    if(named.length>visible.length)visible.push(sum('其余 '+(named.length-visible.length)+' 个会话',named.slice(visible.length)));
    if(unnamed.value)visible.push(unnamed);
    if(visible.length)groups.push({...sum(name,visible),leaves:visible});
  }
  groups.sort(order);
  if(groups.length>groupCap){
    const rest=groups.splice(Math.max(1,groupCap-1));
    const remainder=sum('其余 '+rest.length+' 个项目',rest);
    groups.push({...remainder,leaves:[{...remainder,label:'其余项目会话'}]});
  }
  return {value,unknown,zeros,groups};
}