// @ts-nocheck
import { agendaBucket, agendaDay, agendaOrder, agendaLabels } from "../app/task-agenda";
// A single page: work first, then a compact view of each connected module.
(() => {
  const day=agendaDay;
  const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const compact=v=>v==null?'—':new Intl.NumberFormat('zh-CN',{notation:'compact',maximumFractionDigits:1}).format(Number(v));
  function mount(root,{state,complete,add,toast}){
    const date=day(Date.now()),tasks=state.tasks||[],projects=state.projects||[],pending=agendaOrder(tasks.filter(t=>!t.done),date),done=tasks.filter(t=>t.done),active=projects.filter(p=>p.status==='active');
    const signature=JSON.stringify([state.projects,state.tasks,date,state.transactions?.length]);
    if(root._overviewSignature===signature&&root.querySelector('.overview-board'))return;
    root._overviewSignature=signature;root._overviewAbort?.abort();const abort=new AbortController();root._overviewAbort=abort;
    root._wbDispose=()=>{abort.abort();root._overviewDraft=root.querySelector('[data-quick-task]')?.value||root._overviewDraft||'';};
    const filters=[['all','全部'],['overdue',agendaLabels.overdue],['today',agendaLabels.today],['unscheduled',agendaLabels.unscheduled]];
    let scope=root._agendaScope||'all';
    const byScope=key=>key==='all'?pending:pending.filter(t=>agendaBucket(t,date)===key);
    const projectNames=new Map(projects.map(p=>[p.id,p.name]));
    const caption=t=>[projectNames.get(t.projectId)||'独立待办',t.dueAt?'截止 '+day(t.dueAt):t.startAt?'开始 '+day(t.startAt):'未排期',t.location].filter(Boolean).map(esc).join(' · ');
    const icons={projects:"M4 6h16v13H4z M7 3v6m10-6v6M7 13l2 2 4-4",usage:"M4 5v14h16M8 15v-3m4 3V8m4 7v-5",finance:"M4 6h16v13H4z M4 10h16m-5 5h2",prompts:"M6 3h9l4 4v14H6z M9 12h7m-7 4h7",skills:"m12 3 9 5-9 5-9-5 9-5z M3 12l9 5 9-5m-18 4 9 5 9-5"};
    const icon=route=>`<span class="ob-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="${icons[route]}"/></svg></span>`;
    const heading=(label,route,extra='')=>`<header class="ob-card-heading"><a href="#/${route}" aria-label="查看${label}">${icon(route)}<h3>${label}</h3><span>${extra||""} ↗</span></a></header>`;
    const task=t=>`<div class="ob-task-row"><span class="ob-task-dot ${t.dueAt&&day(t.dueAt)<date?'late':''}"></span><div><strong>${esc(t.title)}</strong><small>${caption(t)}</small></div><button type="button" data-complete="${esc(t.id)}" aria-label="完成 ${esc(t.title)}">完成</button></div>`;
    (window.workbenchDesign?.paint||((n,h)=>n.innerHTML=h))(root,`<section class="overview-board ob-dashboard"><header class="ob-top"><div><h1>工作总览</h1></div><time datetime="${date}">${esc(date.replaceAll('-',' / '))}</time></header><div class="ob-dashboard-grid"><section class="ob-focus">${heading('项目与待办','projects',pending.length?pending.length+' 项待办':'')}<div class="ob-agenda" role="group" aria-label="筛选未完成待办">${filters.map(([key,label])=>`<button type="button" data-agenda="${key}" aria-pressed="${scope===key}">${label} <b>${byScope(key).length}</b></button>`).join('')}</div><div data-queue aria-live="polite"></div><form class="ob-quick-add"><input id="overview-add" data-quick-task aria-label="添加待办" placeholder="添加一件待办…" maxlength="300" value="${esc(root._overviewDraft||'')}"><button type="submit" aria-label="添加待办">添加待办</button></form><div class="ob-project-strip" ${tasks.length||active.length?"":"hidden"}><span>${active.length} 个进行中项目</span><span>已完成 ${done.length} / ${tasks.length} 项</span><div class="ob-bar"><i style="width:${tasks.length?done.length/tasks.length*100:0}%"></i></div></div></section><section class="ob-module ob-usage">${heading('用量监测','usage','近 7 天')}<div class="ob-usage-number"><span data-ob-tokens>—</span><small>Codex · 已知 Token</small></div><div class="ob-spark" data-ob-spark aria-label="最近七天已采集用量"></div><div class="ob-usage-bottom"><span data-ob-requests>正在读取本机记录…</span><span data-ob-cost></span></div></section><section class="ob-module ob-finance">${heading('记账','finance')}<p class="ob-caption">本月支出 · CNY</p><strong class="ob-money" data-ob-expense>—</strong><div class="ob-finance-pair" hidden><span>收入 <b data-ob-income>—</b></span><span>结余 <b data-ob-net>—</b></span></div></section></div><footer class="ob-library-strip"><a href="#/prompts">${icon("prompts")}<strong>提示词</strong><b data-ob-prompts>—</b><span aria-hidden="true">↗</span></a><a href="#/skills">${icon("skills")}<strong>技能库</strong><b data-ob-skills>—</b><span aria-hidden="true">↗</span></a><span class="ob-cache-state" data-ob-status role="status">正在读取模块摘要</span></footer></section>`);
    const queue=root.querySelector('[data-queue]');
    const paintQueue=()=>{
      const items=byScope(scope),upcoming=items[0];
      const empty={all:'从一件待办开始',overdue:'没有逾期事项',today:'今天没有截止事项',unscheduled:'没有未排期事项'};
      const bucket=upcoming&&agendaBucket(upcoming,date);
      queue.innerHTML=upcoming?`<div class="ob-focus-title" data-deadline="${bucket}">
        <span>${bucket==='planned'?'下一步':agendaLabels[bucket]}</span>
        <h2>${esc(upcoming.title)}</h2><p>${caption(upcoming)}</p>
        <button type="button" data-complete="${esc(upcoming.id)}" aria-label="完成 ${esc(upcoming.title)}">完成</button>
        </div><div class="ob-task-list">${items.slice(1,4).map(task).join('')}</div>`:`<p class="ob-empty-hint">${empty[scope]}</p>`;
    };
    root.querySelectorAll('[data-agenda]').forEach(button=>button.onclick=()=>{
      root._agendaScope=scope=button.dataset.agenda;
      root.querySelectorAll('[data-agenda]').forEach(b=>b.setAttribute('aria-pressed',String(scope===b.dataset.agenda)));
      paintQueue();
    });
    paintQueue();
    queue.onclick=async event=>{
      const button=event.target.closest('[data-complete]');
      if(!button||root._completing)return;
      button.disabled=true;root._completing=true;
      try{
        const next=await complete(button.dataset.complete);
        if(!abort.signal.aborted&&next){
          const restore=document.activeElement===button||document.activeElement===document.body;
          mount(root,{state:next,complete,add,toast});
          if(restore)root.querySelector('[data-complete], [data-quick-task]')?.focus({preventScroll:true});
        }
      }catch(error){if(!abort.signal.aborted)toast(error.message,{kind:'error'});}
      finally{root._completing=false;if(button.isConnected)button.disabled=false;}
    };
    const input=root.querySelector('[data-quick-task]');root._overviewDraft=input.value;input.oninput=()=>root._overviewDraft=input.value;
    root.querySelector('form').onsubmit=async event=>{event.preventDefault();const title=input.value.trim(),button=event.currentTarget.querySelector('button');if(!title||button.disabled)return;button.disabled=true;try{await add(title);if(root._overviewDraft?.trim()===title){root._overviewDraft='';const live=root.querySelector('[data-quick-task]');if(live?.value.trim()===title)live.value='';}}catch(error){if(input.isConnected)toast(error.message,{kind:'error'});}finally{if(button.isConnected)button.disabled=false;}};
    async function load(){
      try{const data=await window.workbenchRequest('GET','/api/overview',undefined,{signal:abort.signal});if(abort.signal.aborted)return;
        const summary=data.usage.summary;
        const count=summary?.requests==null?'请求数未知':summary.requests.toLocaleString()+' 次请求 · 已采集范围';
        const put=(key,value)=>root.querySelector(`[data-ob-${key}]`).textContent=value;
        put('tokens',compact(data.usage.summary?.total));put('requests',count);
        root.querySelector('[data-ob-cost]').title=data.usage.valuation?.costUnknown?data.usage.valuation.costUnknown+' 条缺价未计入；全球标准文本档基准，非实际账单':'全球标准文本档基准估算，非实际账单';
        put('cost',data.usage.valuation?.pricedRequests?(data.usage.valuation.costUnknown?'已知 API 估算 ¥':'API 估算 ¥')+Number(data.usage.valuation.costs.CNY).toLocaleString('zh-CN',{maximumFractionDigits:2}):'费用待核验');
        if(data.finance.transactionCount){
          root.querySelector(".ob-finance-pair").hidden=false;
          for(const key of ["expense","income","net"])put(key,Number(data.finance[key]).toLocaleString("zh-CN",{minimumFractionDigits:2,maximumFractionDigits:2}));
        }else {put("expense","本月暂无交易");root.querySelector(".ob-finance").dataset.empty="";}
        put('prompts',data.prompts+' 项');put('skills',data.skills+' 项');
        const daily=data.usage.daily||[],max=Math.max(1,...daily.map(r=>Number(r.knownTotal??r.total??0)));
        root.querySelector('[data-ob-spark]').innerHTML=daily.length?daily.slice(-7).map(r=>`<button type="button" data-date="${esc(r.date)}" data-value="${esc(r.knownTotal??r.total??'未知')}" aria-label="${esc(r.date)} · ${esc(r.knownTotal??r.total??'未知')} Token"><i style="height:${Math.max(2,Number(r.knownTotal??r.total??0)/max*100)}%"></i><small>${esc(r.date?.slice(5))}</small></button>`).join(''):'<p class="ob-hint">暂无已采集用量</p>';
        const message=q=>q.dataset.date+" · "+q.dataset.value+" Token";
        root.querySelectorAll("[data-ob-spark] button").forEach(button=>{
          const reveal=()=>put("requests",message(button));
          const reset=()=>put("requests",count);
          button.onfocus=reveal;button.onpointerenter=reveal;button.onblur=reset;button.onpointerleave=()=>{if(document.activeElement!==button)reset();};
          button.onclick=()=>{button.focus({preventScroll:true});reveal();};
        });
        put('status','');
      }catch(error){if(!abort.signal.aborted){root.querySelector('[data-ob-status]').innerHTML='模块摘要读取失败 <button type="button">重试</button>';root.querySelector('[data-ob-status] button').onclick=load;root.querySelector('[data-ob-requests]').textContent='暂时无法读取';}}
    }
    void load();
  }
  window.overviewBoard={mount};
})();
