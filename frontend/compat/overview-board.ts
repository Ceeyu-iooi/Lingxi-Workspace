// @ts-nocheck
import { heatLevel, inspectMatrix, segmentedBar } from "../app/workbench-charts";
import { agendaBucket, agendaDay, agendaOrder, agendaLabels } from "../app/task-agenda";
// A single page: work first, then a compact view of each connected module.
(() => {
  const day=agendaDay;
  const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const compact=v=>v==null?'—':new Intl.NumberFormat('zh-CN',{notation:'compact',maximumFractionDigits:1}).format(Number(v));
  function mount(root,{state,complete,add,toast}){
    const saved=root._wbSaved?.custom;
    if(saved){
      root._obTab=saved.tab==="insight"?"insight":"work";
      root._obChart=saved.chart==="bar"?"bar":"line";
      root._obHourRange=saved.period==="30"?"30":"7";
      root._agendaScope=["today","overdue","planned","unscheduled"].includes(saved.scope)?saved.scope:"all";
    }
    root._wbSnapshot=()=>({tab:root._obTab,chart:root._obChart,period:root._obHourRange,scope:root._agendaScope});
    const date=day(Date.now()),tasks=state.tasks||[],projects=state.projects||[],pending=agendaOrder(tasks.filter(t=>!t.done),date),done=tasks.filter(t=>t.done),active=projects.filter(p=>p.status==='active');
    const signature=JSON.stringify([state.projects,state.tasks,date,state.transactions?.length]);
    if(root._overviewSignature===signature&&root.querySelector('.overview-board'))return;
    root._overviewSignature=signature;root._overviewAbort?.abort();const abort=new AbortController();root._overviewAbort=abort;
    root._wbDispose=()=>{abort.abort();window.usageCharts.dispose(root);root._overviewDraft=root.querySelector('[data-quick-task]')?.value??root._overviewDraft??'';};
    const filters=[['all','全部'],['overdue',agendaLabels.overdue],['today',agendaLabels.today],['planned',agendaLabels.planned],['unscheduled',agendaLabels.unscheduled]];
    let scope=root._agendaScope||'all';
    const byScope=key=>key==='all'?pending:pending.filter(t=>agendaBucket(t,date)===key);
    const projectNames=new Map(projects.map(p=>[p.id,p.name]));
    const caption=t=>[projectNames.get(t.projectId)||'独立待办',t.dueAt?'截止 '+day(t.dueAt):t.startAt?'开始 '+day(t.startAt):'未排期',t.location].filter(Boolean).map(esc).join(' · ');
    const icons={active:"M4 6h6l2 2h8v11H4z M8 15l3-3 2 2 3-3",projects:"M4 6h16v13H4z M7 3v6m10-6v6M7 13l2 2 4-4",usage:"M4 5v14h16M8 15v-3m4 3V8m4 7v-5",finance:"M4 6h16v13H4z M4 10h16m-5 5h2",prompts:"M6 3h9l4 4v14H6z M9 12h7m-7 4h7",skills:"m12 3 9 5-9 5-9-5 9-5z M3 12l9 5 9-5m-18 4 9 5 9-5"};
    const icon=route=>`<span class="ob-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="${icons[route]}"/></svg></span>`;
    const heading=(label,route,extra='')=>`<header class="ob-card-heading"><a href="#/${route}" aria-label="查看${label}">${icon(route)}<h3>${label}</h3><span>${extra||""}<svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M4 12 12 4M4 4h8v8"/></svg></span></a></header>`;
    const task=(t,first=false)=>{
      const bucket=agendaBucket(t,date);
      return `<div class="ob-task-row" data-deadline="${bucket}"${first?' data-next':''}>
        <i class="ob-task-dot" aria-hidden="true"></i>
        <div><strong>${esc(t.title)}</strong><small><span class="ob-deadline">${agendaLabels[bucket]}</span> ${caption(t)}</small></div>
        <button type="button" data-complete="${esc(t.id)}" aria-label="完成 ${esc(t.title)}">完成</button>
      </div>`;
    };
    const rows = new Map(projects.map(p=>[p.id,{name:p.name,id:p.id,count:0,done:0}]));
    const days = new Map(Array.from({length:7},(_,i)=>[day(Date.parse(date+'T00:00Z')-(6-i)*86400000),{created:0,completed:0}]));
    const bucketCounts = new Map(Object.keys(agendaLabels).map(k=>[k,0]));
    for(const task of tasks){
      const row=rows.get(task.projectId);
      if(row){row.count++;row.done+=Number(!!task.done);}
      const bucket=agendaBucket(task,date);
      bucketCounts.set(bucket,bucketCounts.get(bucket)+1);
      const created=days.get(day(task.createdAt)),completed=days.get(day(task.completedAt));
      if(created)created.created++;
      if(task.done&&completed)completed.completed++;
    }
    const ranked=[...rows.values()].filter(r=>r.count).sort((a,b)=>(b.count-b.done)-(a.count-a.done)||b.count-a.count||a.name.localeCompare(b.name,"zh-CN")).slice(0,6);
    const projectList=ranked.map(r=>`<li><span>${esc(r.name)}</span><b>${r.done} / ${r.count}</b>${segmentedBar(r.done/r.count)}</li>`).join("");
    const states={active:"进行中",waiting:"等待中",done:"已完成"};
    const overviewProjects=projects.slice().sort((a,b)=>{
      const rank={active:0,waiting:1,done:2};
      return (rank[a.status]??3)-(rank[b.status]??3) ||
        (rows.get(b.id).count-rows.get(b.id).done)-(rows.get(a.id).count-rows.get(a.id).done);
    }).slice(0,3).map(p=>{
      const status=states[p.status]?p.status:"other";
      const project=rows.get(p.id);
      return `<li><span>${esc(p.name)}</span><small>${project.done} / ${project.count}</small><b data-project-status="${status}">${states[status]||"未标注"}</b></li>`;
    }).join("");
    const peak=Math.max(1,...[...days.values()].flatMap(d=>[d.created,d.completed]));
    const bars=[...days].map(([key,d],i)=>{
      const label=`${key} · 新建 ${d.created} 项，已完成 ${d.completed} 项`;
      return `<button type="button" data-cell="${key}" aria-label="${label}" tabindex="${i===6?0:-1}"><i style="height:${d.created/peak*100}%"></i><i style="height:${d.completed/peak*100}%"></i><span>${key.slice(5).replace("-","/")}</span></button>`;
    }).join("");
    const tones={done:"success",today:"warning",overdue:"danger",planned:"accent",unscheduled:"ink-3"};
    let offset=0;
    const distribution=[...bucketCounts].map(([key,n])=>{
      if(!n)return "";
      const share=n/tasks.length*100;
      const circle=`<circle cx="50" cy="50" r="40" pathLength="100" stroke="var(--${tones[key]})" stroke-dasharray="${Math.max(share-.5,share*.85)} 100" stroke-dashoffset="${-offset}" />`;
      offset+=share;return circle;
    }).join("");
    const legend=[...bucketCounts].filter(([,n])=>n).map(([key,n])=>`<li><i style="background:var(--${tones[key]})"></i>${agendaLabels[key]}<b>${n}</b></li>`).join("");
    const metric=(color,route,label,value,detail,symbol=route)=>`<a href="#/${route}" class="ob-index" style="--tone:var(--${color})">
      <span>${icon(symbol)}${label}</span><strong>${value}</strong><small>${detail}</small></a>`;
    const chartControls=(field,choices,current,label)=>`<div class="ob-choices" role="group" aria-label="${label}">${choices.map(([key,name])=>`<button type="button" data-${field}="${key}" aria-pressed="${current===key}">${name}</button>`).join("")}</div>`;
    window.usageCharts.dispose(root);
    (window.workbenchDesign?.paint||((n,h)=>n.innerHTML=h))(root,`<section class="overview-board ob-dashboard" aria-label="工作总览">
      <header class="ob-top">
        <div class="module-rail" role="tablist" aria-label="总览视图">
          <button role="tab" type="button" data-ob-tab="work" aria-selected="true">工作台</button>
          <button role="tab" type="button" data-ob-tab="insight" aria-selected="false">数据洞察</button>
        </div>
        <time datetime="${date}">${esc(date.replaceAll('-',' / '))}</time>
      </header>
      <section class="ob-indices" aria-label="工作摘要">
        ${metric("warning","projects","待办事项",pending.length,`今天截止 ${bucketCounts.get("today")} · <span${bucketCounts.get("overdue")?' class="ob-late"':''}>逾期 ${bucketCounts.get("overdue")}</span>`)}
        ${metric("success","projects","进行中项目",active.length,`完成 ${done.length} / ${tasks.length} 项任务`,"active")}
        ${metric("accent","usage","Codex · 近 7 天",'<span data-ob-tokens>—</span>','已采集 Token')}
        ${metric("danger","finance","本月支出",'<span data-ob-expense>—</span>','人民币 · CNY')}
      </section>
      <div class="ob-dashboard-grid" data-ob-panel="work">
        <section class="ob-focus">${heading('近期待办','projects',pending.length?pending.length+' 项':'')}
          <div class="ob-agenda" role="group" aria-label="筛选未完成待办">${filters.map(([key,label])=>`<button type="button" data-agenda="${key}" aria-pressed="${scope===key}">${label} <b>${key==="all"?pending.length:bucketCounts.get(key)}</b></button>`).join('')}</div>
          <div data-queue aria-live="polite"></div>
          <form class="ob-quick-add"><input id="overview-add" data-quick-task aria-label="添加待办" placeholder="添加一件待办…" maxlength="300" value="${esc(root._overviewDraft||'')}"><button type="submit" aria-label="添加待办">添加待办</button></form>
          <div class="ob-rail-projects">
            <header><h3>项目状态</h3><small>已完成 / 总数</small></header>
            ${overviewProjects?`<ul>${overviewProjects}</ul>`:'<p class="ob-caption">还没有项目</p>'}
          </div>
        </section>
        <div class="ob-reports">
          <section class="ob-module ob-usage">${heading('用量趋势','usage','近 7 天')}
            <div class="ob-section-tools"><span>Codex · 每日 Token</span>${chartControls("ob-chart",[["line","折线"],["bar","柱状"]],root._obChart||"line","用量趋势图")}</div>
            <div class="ob-trend" data-ob-spark aria-label="最近七天已采集用量"></div>
            <div class="ob-usage-bottom"><span data-ob-requests>正在读取本机记录…</span><span data-ob-cost></span></div>
          </section>
          <div class="ob-report-summary">
            <section class="ob-module ob-finance">${heading('本月收支','finance')}
              <div class="ob-finance-pair" hidden><span>收入 <b data-ob-income>—</b></span><span>结余 <b data-ob-net>—</b></span></div>
              <p class="ob-caption" data-ob-trades>正在读取本月账单…</p>
            </section>
            <section class="ob-module ob-resources">
              <h3>工作资料</h3>
              <div class="ob-library-strip">
                <a href="#/prompts">${icon("prompts")}<strong>提示词</strong><b data-ob-prompts>—</b></a>
                <a href="#/skills">${icon("skills")}<strong>技能库</strong><b data-ob-skills>—</b></a>
              </div>
            </section>
          </div>
        </div>
      </div>
      <div class="ob-insights" data-ob-panel="insight" hidden>
        <section class="ob-hourly">
          <div class="ob-section-tools"><h3>AI 活跃时段</h3>${chartControls("ob-hour-range",[["7","近 7 天"],["30","近 30 天"]],root._obHourRange||"7","全部本机 Agent 统计时段")}</div>
          <p>全部本机 Agent · 按星期和小时汇总请求</p>
          <div data-ob-hourly></div>
        </section>
        <section class="ob-ranking"><h3>项目进度</h3><p>按未完成数排列 · 已完成 / 总数</p><ol>${projectList}</ol>${projectList?'':'<p>暂无已分配给项目的待办</p>'}</section>
        <section><h3>近 7 天任务变化</h3><p class="ob-bar-key"><i></i>新建<i></i>完成</p>
          <div class="ob-day-bars" role="group" aria-label="新建与完成，左右键查看日期">${bars}</div>
          <p role="status" data-ob-bar-label></p>
        </section>
        <section><h3>任务分布</h3><p>当前全部项目与独立待办</p>
          ${tasks.length?`<div class="ob-distribution"><div><svg viewBox="0 0 100 100" aria-hidden="true" fill="none" stroke-width="12">${distribution}</svg><strong>${tasks.length} 项</strong></div><ul>${legend}</ul></div>`:'<p>暂无待办</p>'}
        </section>
      </div>
      <p class="ob-cache-state" data-ob-status role="status">正在读取模块摘要</p>
    </section>`);
    const q=s=>root.querySelector(s);
    const matrix=q(".ob-day-bars");
    inspectMatrix(matrix,button=>q("[data-ob-bar-label]").textContent=button.getAttribute("aria-label"),7,abort.signal);
    q("[data-ob-bar-label]").textContent=matrix.lastElementChild.getAttribute("aria-label");
    const choose=(selector,value,attr)=>root.querySelectorAll(selector).forEach(b=>b.setAttribute("aria-pressed",String(b.dataset[attr]===value)));
    let timeRequest,loadedRange="";
    const loadHeat=async()=>{
      const range=root._obHourRange||"7";
      if(loadedRange===range)return;
      loadedRange="";
      timeRequest?.abort();
      const request=timeRequest=new AbortController();
      const host=q("[data-ob-hourly]");
      host.innerHTML='<p role="status">正在读取时段…</p>';
      try{
        const data=await window.workbenchRequest("GET","/api/usage/hourly?scope=overview&period="+range,undefined,{signal:AbortSignal.any([request.signal,abort.signal])});
        if(abort.signal.aborted||request.signal.aborted)return;
        const cells=new Map(data.cells.map(c=>[c.weekday*24+c.hour,c.requests]));
        const peak=Math.max(...cells.values());
        loadedRange=range;
        if(!Number.isFinite(peak)||peak<=0){host.innerHTML='<p role="status">这段时间没有已采集的本机请求</p>';return;}
        const grid=[1,2,3,4,5,6,0].map((weekday,row)=>{
          const label="周"+"日一二三四五六"[weekday];
          return `<span class="lx-heat-label">${label}</span>`+Array.from({length:24},(_,h)=>{
            const count=cells.get(weekday*24+h);
            const detail=`${label} ${String(h).padStart(2,"0")}:00 · ${count?count.toLocaleString("zh-CN")+" 次请求":"无已采集请求"}`;
            return `<button type="button" data-cell="${row*24+h}" data-level="${heatLevel(count,peak)}" aria-label="${detail}" tabindex="${row===0&&h===0?0:-1}"></button>`;
          }).join("");
        }).join("");
        host.innerHTML=`<div class="ob-hour-scroll"><div class="lx-heat-grid" role="group" aria-label="活跃时段，方向键查看请求量" style="--columns:24">${grid}
          <span></span>${[0,4,8,12,16,20].map(h=>`<small>${h}时</small>`).join("")}</div></div>
          <div class="lx-heat-caption"><span data-ob-cell aria-live="polite">上海时间 · 请选择时段</span><span class="lx-scale">少 <i data-level="0"></i><i data-level="1"></i><i data-level="2"></i><i data-level="3"></i><i data-level="4"></i> 多</span></div>`;
        const gridNode=q(".ob-hour-scroll .lx-heat-grid");
        inspectMatrix(gridNode,b=>q("[data-ob-cell]").textContent=b.getAttribute("aria-label"),24);
      }catch{
        if(abort.signal.aborted||request.signal.aborted)return;
        host.innerHTML='<p role="status">时段读取失败 <button type="button">重试</button></p>';
        host.querySelector("button").onclick=loadHeat;
      }
    };
    const showPanel=name=>{
      root._obTab=name;
      root.querySelectorAll("[data-ob-tab]").forEach(b=>b.setAttribute("aria-selected",String(b.dataset.obTab===name)));
      root.querySelectorAll("[data-ob-panel]").forEach(el=>el.hidden=el.dataset.obPanel!==name);
      if(name==="insight")void loadHeat();
      else timeRequest?.abort();
    };
    root.querySelectorAll("[data-ob-tab]").forEach(b=>b.onclick=()=>showPanel(b.dataset.obTab));
    root.querySelectorAll("[data-ob-hour-range]").forEach(b=>b.onclick=()=>{
      root._obHourRange=b.dataset.obHourRange;
      choose("[data-ob-hour-range]",root._obHourRange,"obHourRange");
      void loadHeat();
    });
    root.querySelectorAll("[data-ob-chart]").forEach(b=>b.onclick=()=>{
      root._obChart=b.dataset.obChart;
      choose("[data-ob-chart]",root._obChart,"obChart");
      const plot=q(".ob-trend .usage-plot");
      if(plot){plot.dataset.mode=root._obChart;window.usageCharts.update(plot);}
    });
    showPanel(root._obTab||"work");
    const queue=root.querySelector('[data-queue]');
    const paintQueue=()=>{
      const items=byScope(scope);
      const empty={all:'从一件待办开始',overdue:'没有逾期事项',today:'今天没有截止事项',planned:'没有其他已排期事项',unscheduled:'没有未排期事项'};
      queue.innerHTML=items.length?`<div class="ob-task-list">${items.slice(0,4).map((t,i)=>task(t,i===0)).join('')}</div>`:`<p class="ob-empty-hint">${empty[scope]}</p>`;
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
        put('trades',data.finance.transactionCount?data.finance.transactionCount.toLocaleString('zh-CN')+' 笔交易 · 人民币':'本月暂无交易');
        if(data.finance.transactionCount){
          root.querySelector(".ob-finance-pair").hidden=false;
          for(const key of ["expense","income","net"])put(key,Number(data.finance[key]).toLocaleString("zh-CN",{minimumFractionDigits:2,maximumFractionDigits:2}));
        }else put("expense","—");
        put('prompts',data.prompts+' 项');put('skills',data.skills+' 项');
        const daily=(data.usage.daily||[]).slice(-7);
        const chart=q("[data-ob-spark]");
        const hasData=daily.some(r=>r.requests>0 && r.total!=null);
        chart.innerHTML=hasData?window.usageCharts.trend(daily,"近七天每日 Token",root._obChart||"line"):'<p class="ob-empty-hint">暂无可核验的每日用量</p>';
        if(hasData){
          const plot=q(".ob-trend .usage-plot");
          Object.assign(plot.dataset,{axisInset:"compact",transition:"vertical"});
          window.usageCharts.mount(chart);
        }
        put('status','');
      }catch(error){if(!abort.signal.aborted){root.querySelector('[data-ob-status]').innerHTML='模块摘要读取失败 <button type="button">重试</button>';root.querySelector('[data-ob-status] button').onclick=load;root.querySelector('[data-ob-requests]').textContent='暂时无法读取';root.querySelector('[data-ob-trades]').textContent='暂时无法读取';}}
    }
    void load();
  }
  window.overviewBoard={mount};
})();
