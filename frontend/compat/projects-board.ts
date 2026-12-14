// @ts-nocheck
import { agendaBucket, agendaDay, agendaLabels, agendaOrder } from "../app/task-agenda";
(() => {
  const day=agendaDay;
  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const timeFormatter=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
  const shift=(date,n)=>new Date(Date.parse(date+'T00:00:00Z')+n*86400000).toISOString().slice(0,10);
  const inputTime=value=>{if(!value||!Number.isFinite(Date.parse(value)))return '';return timeFormatter.format(new Date(value)).replace(' ','T');};
  const timeText=value=>inputTime(value).replace('T',' ');
  function mount(root,{state,api,write,remove,refresh,toast}) {
    if(root._projects){root._projects.update(state);return;}
    const saved=root._wbSaved?.custom||{};
    let snapshot=state,selected=saved.selected||'',view=saved.view||'gantt',anchor=saved.anchor||day(new Date()),span=saved.span||14,limit=100,editing=null,editorGeneration=0,alive=true,projectEditing=null;
    root.innerHTML=`<div class="greet task-page-heading"><div><h2>项目与待办</h2></div><button class="btn" id="task-new">＋ 新建待办</button></div>
    <div class="task-layout"><aside class="task-directory"><div class="task-directory-head"><h3>项目</h3><span id="project-count" class="meta"></span></div><input type="search" id="project-search" aria-label="搜索项目" placeholder="搜索项目"><nav id="project-list" aria-label="项目筛选"></nav><form id="project-form"><label for="proj-add-name" class="meta" id="project-form-label">创建项目</label><div class="project-create-row"><input id="proj-add-name" aria-label="项目名称" placeholder="项目名称" maxlength="100" required><button class="btn ghost" id="project-create" type="submit">创建</button></div><div id="project-edit-actions" hidden><select id="project-status" aria-label="项目状态"><option value="active">进行中</option><option value="waiting">等待中</option><option value="done">已完成</option></select><button class="btn ghost" type="button" id="project-cancel">取消编辑</button></div><p class="task-error" id="project-error" role="alert"></p></form></aside>
    <section class="task-workspace"><header class="task-workspace-heading"><div><h3 id="project-tasks-title">全部待办</h3><p id="project-task-count" class="meta" role="status"></p></div><div class="module-rail" role="tablist" aria-label="待办视图">
      <button type="button" role="tab" aria-selected="true" data-view="gantt">甘特图</button>
      <button type="button" role="tab" aria-selected="false" data-view="agenda">按日分组</button>
      <button type="button" role="tab" aria-selected="false" data-view="list">列表</button></div></header>
    <form class="task-editor" id="task-editor" hidden><header><h4 id="task-editor-title">新建待办</h4><button class="btn ghost" type="button" id="task-close" aria-label="关闭待办编辑">×</button></header><div class="task-ai-input"><label for="task-source">从文本识别</label><textarea id="task-source" rows="2" maxlength="8000" placeholder="例如：明天下午三点，在会议室讨论项目排期"></textarea><div><label for="task-analysis-engine" class="meta">识别引擎</label><select id="task-analysis-engine" aria-label="待办识别引擎"><option value="jieba">Jieba 本地 NLP（不联网）</option><option value="llm">大模型 API</option></select><span id="task-ai-engine" class="meta">本地识别无需 API Key</span><a href="#/settings/modelProvider" class="task-config-link">配置引擎</a><button type="button" class="btn ghost" id="task-parse">识别时间、地点与主题</button></div></div>
    <div class="task-fields"><label class="task-title-field">主题<input id="task-title" maxlength="300" required placeholder="要做什么"></label><label>开始时间<input id="task-start" type="datetime-local"></label><label>结束／截止时间<input id="task-end" type="datetime-local"></label><label>地点<input id="task-location" maxlength="200" placeholder="可不填写"></label><label>项目<select id="task-project"><option value="">未归组</option></select></label><label class="task-title-field">关键词<input id="task-keywords" placeholder="用逗号分隔，可不填写"></label></div><p class="task-error" id="task-form-error" role="alert"></p><footer><span class="meta" id="task-editor-notice">未填写日期的事项保留在未排期</span><button type="button" class="btn ghost" id="task-cancel">取消</button><button class="btn" type="submit" id="task-save">保存待办</button></footer></form>
    <div class="task-toolbar"><input type="search" id="task-search" placeholder="搜索主题、地点或关键词" aria-label="搜索待办"><select id="task-state" aria-label="待办状态"><option value="">全部状态</option><option value="open">未完成</option><option value="overdue">已逾期</option><option value="today">今天截止</option><option value="unscheduled">未排期</option><option value="done">已完成</option></select></div>
    <div class="gantt-toolbar" id="gantt-toolbar"><div><button type="button" class="btn ghost" id="gantt-prev" aria-label="上一个时间段">‹</button><button type="button" class="btn ghost" id="gantt-today">今天</button><button type="button" class="btn ghost" id="gantt-next" aria-label="下一个时间段">›</button></div><label>起始日期<input id="gantt-date" type="date" aria-label="甘特图起始日期"></label><select id="gantt-span" aria-label="甘特图天数"><option value="14">两周</option><option value="30">一个月</option></select><span class="meta" id="gantt-range"></span></div><div id="task-board"></div><button type="button" class="btn ghost" id="task-more" hidden>加载更多事项</button></section></div>`;
    const q=s=>root.querySelector(s),paint=window.workbenchDesign?.paint||((el,html)=>el.innerHTML=html);
    const editor=q('#task-editor'),formValues=()=>['task-source','task-title','task-start','task-end','task-location','task-project','task-keywords','task-analysis-engine'].map(id=>q('#'+id).value).join('\u0001');
    let initialForm='',saving=false,parsing=false;
    q('#task-state').value=saved.taskState||'';
    const filtered=()=>{
      const status=q('#task-state').value,term=q('#task-search').value.trim().toLocaleLowerCase(),today=day(Date.now());
      return snapshot.tasks.filter(t=>
        (selected==='ungrouped'?!t.projectId:!selected||t.projectId===selected)&&
        (!status||(status==='open'?!t.done:agendaBucket(t,today)===status))&&
        (!term||[t.title,t.location,...(t.keywords||[])].join(' ').toLocaleLowerCase().includes(term)));
    };
    const badge=t=>{
      const bucket=agendaBucket(t,day(Date.now()));
      return ['overdue','today'].includes(bucket)?`<span class="task-deadline" data-deadline="${bucket}">${agendaLabels[bucket]}</span>`:'';
    };
    const dates=t=>({start:day(t.startAt||t.dueAt),end:day(t.dueAt||t.startAt)});
    const projectStats=new Map(),folded=new Set();
    const meta=t=>[t.startAt?timeText(t.startAt):null,t.dueAt?(t.startAt?'至 ':'截止 ')+timeText(t.dueAt):null,t.location,projectStats.get(t.projectId)?.name].filter(Boolean).map(esc).join(' · ');
    function taskRow(t){return `<article class="task-list-row ${t.done?'is-done':''}"><input type="checkbox" data-complete="${esc(t.id)}" ${t.done?'checked':''} aria-label="${t.done?'重新打开':'完成'}：${esc(t.title)}"><button type="button" class="task-row-title" data-edit-task="${esc(t.id)}"><strong>${badge(t)}${esc(t.title)}</strong><small>${meta(t)||'未排期'}</small></button><button type="button" class="btn ghost task-delete" data-delete-task="${esc(t.id)}" aria-label="删除：${esc(t.title)}">删除</button></article>`;}
    async function action(button,fn){if(button.disabled)return;button.disabled=true;try{await fn();const next=await refresh();if(alive&&root.isConnected)update(next);}catch(error){if(alive){update(snapshot);toast(error.message);}}finally{if(button.isConnected)button.disabled=false;}}
    function paintTasks(){
      const tasks=filtered(),end=shift(anchor,span-1),today=day(new Date());
      const remaining=tasks.reduce((n,t)=>n+Number(!t.done),0);
      q('#project-task-count').textContent=`${remaining} 项未完成 · ${tasks.length-remaining} 项已完成`;
      q('#gantt-toolbar').hidden=view!=='gantt';q('#gantt-date').value=anchor;q('#gantt-span').value=String(span);q('#gantt-range').textContent=anchor.replaceAll('-','.')+' — '+end.replaceAll('-','.');
      root.querySelectorAll('[data-view]').forEach(b=>b.setAttribute('aria-selected',String(b.dataset.view===view)));
      let html='';
      if(view==='list'){html=agendaOrder(tasks,today).slice(0,limit).map(taskRow).join('');q('#task-more').hidden=tasks.length<=limit;}
      else if(view==='agenda'){
        // Group by actual due day (or start day); never attach an invented date.
        const groups=new Map();
        for(const t of agendaOrder(tasks,today)){
          const key=day(t.dueAt||t.startAt)||'未排期';
          if(!groups.has(key))groups.set(key,[]);
          groups.get(key).push(t);
        }
        let available=limit;
        for(const key of [...groups.keys()].sort()){
          if(available<=0)break;
          const rows=groups.get(key),shown=rows.slice(0,available);
          const done=rows.reduce((n,t)=>n+Number(t.done),0);
          available-=shown.length;
          const label=key===today?'今天 · '+key:key;
          const status=done===rows.length?'done':key===today?'today':'other';
          html+=`<details class="task-day" data-day="${key}" data-state="${status}" ${folded.has(key)?'':'open'}>
            <summary>${label}<span>${done} / ${rows.length} 已完成${shown.length<rows.length?' · 已显示 '+shown.length+' 项':''}</span></summary>
            ${shown.map(taskRow).join('')}
          </details>`;
        }
        q('#task-more').hidden=tasks.length<=limit;
      }
      else{
        const scheduled=tasks.filter(t=>dates(t).start),visible=scheduled.filter(t=>dates(t).start<=end&&dates(t).end>=anchor),unscheduled=tasks.filter(t=>!dates(t).start);
        const columns=Array.from({length:span},(_,i)=>{const d=shift(anchor,i),week=new Date(d+'T00:00Z').getUTCDay();return `<span class="gantt-day ${[0,6].includes(week)?'is-weekend':''} ${d===today?'is-today':''}"><strong>${d.slice(5).replace('-','/')}</strong><small>${['日','一','二','三','四','五','六'][week]}</small></span>`;}).join('');
        const row=t=>{const d=dates(t),left=Math.max(0,(Date.parse(d.start)-Date.parse(anchor))/86400000),right=Math.min(span,(Date.parse(d.end)-Date.parse(anchor))/86400000+1),isLate=agendaBucket(t,today)==='overdue';return `<div class="gantt-row ${t.done?'is-done':''}"><div class="gantt-identity"><input type="checkbox" data-complete="${esc(t.id)}" ${t.done?'checked':''} aria-label="${t.done?'重新打开':'完成'}：${esc(t.title)}"><button type="button" data-edit-task="${esc(t.id)}" title="${esc(t.title)}"><strong>${esc(t.title)}</strong><small>${badge(t)}${esc(t.location||'')}</small></button></div><div class="gantt-lane"><button type="button" class="gantt-bar ${isLate?'is-late':''}" style="left:${left*42+4}px;width:${Math.max(12,(right-left)*42-8)}px" data-edit-task="${esc(t.id)}" title="${esc(t.title+' · '+meta(t))}" aria-label="编辑 ${esc(t.title)}，${esc(meta(t))}"><span>${esc(t.title)}</span></button></div></div>`;};
        html=`<div class="gantt-scroll" tabindex="0" aria-label="甘特图，可横向滚动"><div class="gantt-grid" style="--gantt-days:${span};--gantt-track:${span*42}px"><div class="gantt-header"><div class="gantt-identity">事项</div><div class="gantt-calendar">${columns}</div></div>${visible.slice(0,limit).map(row).join('')||'<div class="gantt-empty">当前日期范围没有排期事项</div>'}</div></div>`;
        if(scheduled.length>visible.length)html+=`<p class="task-range-notice">${scheduled.length-visible.length} 项在当前日期范围之外，<button type="button" data-show-all-list>在列表查看全部匹配项</button></p>`;
        if(unscheduled.length)html+=`<section class="task-unscheduled"><header><h4>未排期</h4><span class="meta">${unscheduled.length} 项</span></header>${unscheduled.slice(0,limit).map(taskRow).join('')}</section>`;
        q('#task-more').hidden=visible.length<=limit&&unscheduled.length<=limit;
      }
      paint(q('#task-board'),html||'<div class="empty">没有匹配事项，可新建待办或调整筛选。</div>');
      root.querySelectorAll('.task-day').forEach(el=>el.ontoggle=()=>{
        if(!el.isConnected)return;
        if(el.open)folded.delete(el.dataset.day);else folded.add(el.dataset.day);
      });
      const showList=q('[data-show-all-list]');
      if(showList)showList.onclick=()=>{view='list';paintTasks();q('[data-view=list]').focus({preventScroll:true});};
      root.querySelectorAll('[data-edit-task]').forEach(b=>b.onclick=()=>openEditor(snapshot.tasks.find(t=>t.id===b.dataset.editTask)));
      root.querySelectorAll('[data-complete]').forEach(b=>b.onchange=()=>action(b,()=>write('tasks',b.dataset.complete,{done:b.checked})));
      root.querySelectorAll('[data-delete-task]').forEach(b=>b.onclick=()=>{const t=snapshot.tasks.find(t=>t.id===b.dataset.deleteTask);if(confirm(`删除「${t.title}」？`))action(b,()=>remove('tasks',t.id));});
    }
    function update(next){
      snapshot=next;if(selected&&selected!=='ungrouped'&&!snapshot.projects.some(p=>p.id===selected))selected='';
      projectStats.clear();
      for(const p of snapshot.projects)projectStats.set(p.id,{name:p.name,count:0,done:0});
      let pending=0,ungrouped=0;
      for(const task of snapshot.tasks){
        if(!task.done){pending++;if(!task.projectId)ungrouped++;}
        const stats=projectStats.get(task.projectId);
        if(stats){stats.count++;if(task.done)stats.done++;}
      }
      const term=q('#project-search').value.trim().toLocaleLowerCase(),projects=snapshot.projects.filter(p=>p.name.toLocaleLowerCase().includes(term));q('#project-count').textContent=snapshot.projects.length+' 个';
      const item=(id,label,count)=>`<button type="button" class="task-project-pick" data-project="${esc(id)}" aria-current="${selected===id?'true':'false'}"><span>${esc(label)}</span><small>${count}</small></button>`;
      paint(q('#project-list'),item('','全部待办',pending)+item('ungrouped','未归组',ungrouped)+projects.map(p=>{const {count,done}=projectStats.get(p.id);return `<div class="task-project-entry">${item(p.id,p.name,count-done)}<div class="task-project-meta"><span data-status="${esc(p.status)}">${done}/${count} 已完成 · ${{active:'进行中',waiting:'等待中',done:'已完成'}[p.status]||esc(p.status)}</span><button type="button" data-project-edit="${esc(p.id)}" aria-label="编辑项目 ${esc(p.name)}">编辑</button><button type="button" data-project-delete="${esc(p.id)}" aria-label="删除项目 ${esc(p.name)}">删除</button></div></div>`;}).join(''));
      const projectSelect=q('#task-project'),chosen=projectSelect.value;paint(projectSelect,'<option value="">未归组</option>'+snapshot.projects.map(p=>`<option value="${esc(p.id)}">${esc(p.name)}</option>`).join(''));projectSelect.value=chosen;
      const name=selected==='ungrouped'?'未归组':snapshot.projects.find(p=>p.id===selected)?.name||'全部待办';q('#project-tasks-title').textContent=name;
      root.querySelectorAll('[data-project]').forEach(b=>b.onclick=()=>{selected=b.dataset.project;limit=100;update(snapshot);});
      root.querySelectorAll('[data-project-edit]').forEach(b=>b.onclick=()=>{const p=snapshot.projects.find(p=>p.id===b.dataset.projectEdit);projectEditing=p.id;q('#proj-add-name').value=p.name;q('#project-status').value=p.status;q('#project-form-label').textContent='编辑项目';q('#project-create').textContent='保存';q('#project-edit-actions').hidden=false;q('#proj-add-name').focus();});
      root.querySelectorAll('[data-project-delete]').forEach(b=>b.onclick=()=>{const p=snapshot.projects.find(p=>p.id===b.dataset.projectDelete);if(confirm(`删除项目「${p.name}」及其待办？`))action(b,()=>remove('projects',p.id));});paintTasks();
    }
    function closeEditor(force=false){if(saving)return false;if(!force&&!editor.hidden&&formValues()!==initialForm&&!confirm('放弃未保存的待办修改？'))return false;editorGeneration++;editor.hidden=true;editing=null;return true;}
    function openEditor(task){if(!closeEditor())return;editing=task?.id||null;editor.hidden=false;q('#task-editor-title').textContent=task?'编辑待办':'新建待办';q('#task-source').value='';q('#task-title').value=task?.title||'';q('#task-start').value=inputTime(task?.startAt);q('#task-end').value=inputTime(task?.dueAt);q('#task-location').value=task?.location||'';q('#task-keywords').value=(task?.keywords||[]).join('，');q('#task-project').value=task?.projectId||(selected==='ungrouped'?'':selected);q('#task-form-error').textContent='';q('#task-editor-notice').textContent='未填写日期的事项保留在未排期';initialForm=formValues();q('#task-title').focus();editor.scrollIntoView({block:'nearest',behavior:'instant'});const generation=editorGeneration;api('GET','/api/ai/config').then(config=>{if(alive&&!editor.hidden&&generation===editorGeneration)q('#task-ai-engine').textContent=config.configured?`${config.provider} · ${config.model}`:'未配置大模型，可使用 Jieba 本地 NLP';}).catch(()=>{if(alive)q('#task-ai-engine').textContent='暂时无法读取引擎配置';});}
    q('#task-new').onclick=()=>openEditor(null);q('#task-close').onclick=q('#task-cancel').onclick=()=>closeEditor();
    q('#task-parse').onclick=async()=>{
      if(parsing||saving)return;const text=q('#task-source').value.trim();if(!text){q('#task-form-error').textContent='请先填写原文';q('#task-source').focus();return;}
      const generation=editorGeneration,values=formValues();parsing=true;q('#task-parse').disabled=true;q('#task-parse').textContent='正在识别…';q('#task-form-error').textContent='';
      try{const result=await api('POST','/api/ai/parse',{text,engine:q('#task-analysis-engine').value});if(!alive||editor.hidden||generation!==editorGeneration)return;if(formValues()!==values){q('#task-form-error').textContent='内容已修改，请重新识别';return;}q('#task-title').value=result.title||'';q('#task-start').value=inputTime(result.startAt);q('#task-end').value=inputTime(result.dueAt);q('#task-location').value=result.location||'';q('#task-keywords').value=(result.keywords||[]).join('，');q('#task-editor-notice').textContent=result.notice||'已提取，请核对后保存';}
      catch(error){if(alive&&generation===editorGeneration)q('#task-form-error').textContent=error.message;}
      finally{parsing=false;if(alive){q('#task-parse').disabled=false;q('#task-parse').textContent='识别时间、地点与主题';}}
    };
    editor.onsubmit=async event=>{
      event.preventDefault();if(saving||parsing)return;const start=q('#task-start').value,end=q('#task-end').value;if(start&&end&&start>end){q('#task-form-error').textContent='结束时间不能早于开始时间';return;}
      const values=formValues(),id=editing;const payload={title:q('#task-title').value.trim(),startAt:start||null,dueAt:end||null,location:q('#task-location').value.trim(),projectId:q('#task-project').value||null,keywords:q('#task-keywords').value.split(/[,，]/).map(s=>s.trim()).filter(Boolean).slice(0,5)};
      saving=true;q('#task-save').disabled=true;q('#task-form-error').textContent='';
      try{const result=await write('tasks',id,payload);if(!alive)return;if(formValues()===values){saving=false;closeEditor(true);}else{editing=result.task?.id||id;initialForm=values;q('#task-editor-notice').textContent='刚才的内容已保存，新增修改尚未保存';}toast('待办已保存');const next=await refresh();if(alive)update(next);}
      catch(error){if(alive)q('#task-form-error').textContent=error.message;}
      finally{saving=false;if(alive)q('#task-save').disabled=false;}
    };
    q('#project-form').onsubmit=async event=>{event.preventDefault();const name=q('#proj-add-name').value.trim(),button=q('#project-create');if(!name||button.disabled)return;button.disabled=true;q('#project-error').textContent='';const id=projectEditing;try{await write('projects',id,{name,status:q('#project-status').value});if(!alive)return;if(q('#proj-add-name').value.trim()===name)resetProject();const next=await refresh();if(alive)update(next);}catch(error){if(alive)q('#project-error').textContent=error.message;}finally{if(alive)button.disabled=false;}};
    function resetProject(){projectEditing=null;q('#proj-add-name').value='';q('#project-form-label').textContent='创建项目';q('#project-create').textContent='创建';q('#project-edit-actions').hidden=true;}
    q('#project-cancel').onclick=resetProject;q('#project-search').oninput=()=>update(snapshot);q('#task-search').oninput=()=>{limit=100;paintTasks();};
    q('#task-state').onchange=()=>{
      limit=100;
      if(view==='gantt'&&['overdue','today','unscheduled'].includes(q('#task-state').value))view='list';
      paintTasks();
    };
    root.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>{view=b.dataset.view;paintTasks();});q('#gantt-prev').onclick=()=>{anchor=shift(anchor,-span);paintTasks();};q('#gantt-next').onclick=()=>{anchor=shift(anchor,span);paintTasks();};q('#gantt-today').onclick=()=>{anchor=day(new Date());paintTasks();};q('#gantt-date').onchange=()=>{if(q('#gantt-date').value){anchor=q('#gantt-date').value;paintTasks();}};q('#gantt-span').onchange=()=>{span=Number(q('#gantt-span').value);paintTasks();};q('#task-more').onclick=()=>{limit+=100;paintTasks();};
    root._wbBusy=()=>saving||parsing||q('#project-create').disabled;root._wbSnapshot=()=>({selected,view,anchor,span,taskState:q('#task-state').value,projectEditor:{id:projectEditing,name:q('#proj-add-name').value,status:q('#project-status').value},editor:editor.hidden?null:{id:editing,values:['task-source','task-title','task-start','task-end','task-location','task-project','task-keywords','task-analysis-engine'].map(id=>q('#'+id).value)}});root._projects={update};root._wbDispose=()=>{alive=false;editorGeneration++;root._projects=null;};update(state);if(saved.projectEditor){projectEditing=saved.projectEditor.id||null;q('#proj-add-name').value=saved.projectEditor.name||'';q('#project-status').value=saved.projectEditor.status||'active';if(projectEditing){q('#project-form-label').textContent='编辑项目';q('#project-create').textContent='保存';q('#project-edit-actions').hidden=false;}}if(saved.editor){openEditor(snapshot.tasks.find(t=>t.id===saved.editor.id));editing=saved.editor.id||null;['task-source','task-title','task-start','task-end','task-location','task-project','task-keywords','task-analysis-engine'].forEach((id,i)=>{q('#'+id).value=saved.editor.values[i]||(id==='task-analysis-engine'?'jieba':'');});}
  }
  window.projectsBoard={mount};
})();
