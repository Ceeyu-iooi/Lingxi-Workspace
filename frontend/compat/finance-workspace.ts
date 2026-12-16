// @ts-nocheck
// Finance owns its query/view state; charts, date overlay and radios are shared with usage.
(() => {
 const views=new WeakMap(),e=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const cents=r=>BigInt(Math.round(Number(r.amount)*100));
 const cash=v=>{const negative=v<0n;if(negative)v=-v;return(negative?'−':'')+'¥'+(v/100n).toLocaleString('zh-CN')+'.'+String(v%100n).padStart(2,'0')};
 const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 const day=d=>d.toISOString().slice(0,10);
 function bounds(f,rows){const now=today(),d=new Date(now+'T00:00:00Z'),month=(offset,last=false)=>day(new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+offset+(last?1:0),last?0:1)));switch(f.period){case'custom':return[f.start_date,f.end_date];case'month':return[month(0),month(0,true)];case'last-month':return[month(-1),month(-1,true)];case'today':return[now,now];case'yesterday':d.setUTCDate(d.getUTCDate()-1);return[day(d),day(d)];case'year':return[now.slice(0,4)+'-01-01',now];case'recent-year':d.setUTCFullYear(d.getUTCFullYear()-1);return[day(d),now];case'all':return[rows.reduce((s,r)=>s<r.date?s:r.date,now),rows.reduce((s,r)=>s>r.date?s:r.date,now)];default:d.setUTCDate(d.getUTCDate()-(Number(f.period)||30)+1);return[day(d),now]}}
 const dialog=`<dialog id="bill-dialog" class="bill-dialog"><h3>核对账单</h3><p id="bill-count"></p><div id="bill-rows" class="bill-rows"></div><div id="bill-pagination"></div><p role="status" id="bill-status"></p><div class="dialog-actions"><button class="btn ghost" id="bill-cancel">取消</button><button class="btn" id="bill-confirm">确认导入</button></div></dialog>`;
 function mount(root,options){
  const prefs=(()=>{try{return JSON.parse(options.storage.getItem('wb-finance-view')||'{}')}catch{return{}}})();
  const s={view:"analysis",rows:[],colors:options.colors,storage:options.storage,month:options.month,reveal:options.reveal,page:0,sort:'date',direction:'desc',metric:['expense','income','net'].includes(prefs.metric)?prefs.metric:'expense',mode:prefs.mode==='bar'?'bar':'line',distribution:prefs.distribution==='income'?'income':'expense'};
  root.innerHTML=`<div class="finance-workspace usage-host usage-stable"><section class="finance-filters" aria-label="账单筛选"><header class="finance-scope">
    <div class="module-rail" role="tablist" aria-label="记账视图">
      <button type="button" role="tab" aria-selected="true" data-finance-view="analysis">收支分析</button>
      <button type="button" role="tab" aria-selected="false" data-finance-view="ledger">交易明细</button>
    </div><span role="status" data-finance-scope></span><button type="button" class="btn ghost" data-finance-reset>重置筛选</button></header><div class="usage-toolbar"><label>时间范围<select id="finance-period"></select></label><label>分类<select id="finance-category"><option value="">全部分类</option></select></label><label>收支<select id="finance-kind"><option value="">全部收支</option><option value="expense">支出</option><option value="income">收入</option></select></label><button class="btn upload-btn" type="button" data-bill-upload>导入账单</button><input id="bill-file" type="file" accept=".csv,.tsv,.xlsx" hidden></div>
    <div class="usage-table-tools finance-table-tools"><label>关键词<input id="finance-query" type="search" placeholder="搜索交易"></label><label>最低金额<input id="finance-min" type="number" min="0" step="0.01"></label><label>最高金额<input id="finance-max" type="number" min="0" step="0.01"></label></div><p role="alert" class="finance-error" tabindex="-1" hidden></p>
  </section>
  <section class="finance-stats">${[['expense','支出'],['income','收入'],['net','净结余']].map(([key,label])=>`<div><small>${label}</small><strong data-finance-total="${key}">—</strong></div>`).join('')}</section><section class="usage-lifetime finance-insights">${[['count','交易笔数'],['average','日均支出'],['largest','最大单笔支出'],['days','活跃天数']].map(([key,label])=>`<div><strong data-finance-insight="${key}">—</strong><span class="usage-lifetime-caption">${label}</span></div>`).join('')}</section><div class="usage-charts finance-charts"><section class="control-section finance-trend"><div class="section-title usage-chart-heading"><h3>收支趋势</h3><div class="usage-chart-tools"><div data-finance-metric class="radio-inputs"></div><div data-finance-mode class="radio-inputs"></div></div></div>${window.usageCharts.trend([],'收支金额')}</section><section class="control-section finance-distribution"><div class="section-title usage-pie-heading"><h3>资金分布</h3><div data-finance-distribution class="radio-inputs"></div></div><div class="usage-pie-layout usage-interactive-pie" data-models="[]"><div class="usage-donut interactive"><svg viewBox="0 0 200 200" role="group" aria-label="收支分类占比"></svg><strong>—</strong></div><div class="usage-legend"></div><div class="usage-pie-empty">暂无分类记录</div></div></section></div><section class="control-section finance-highlights"><h3>重点支出</h3><div data-finance-highlights></div></section><section class="control-section usage-table-panel finance-ledger" hidden><h3>交易明细 <small data-finance-count></small></h3><div class="control-table-wrap"><table class="control-table"><thead><tr>${[['date','日期'],['title','交易'],['category','分类'],['kind','收支'],['amount','金额']].map(([key,label])=>`<th ${key==='amount'?'class="numeric"':''} aria-sort="${key==='date'?'descending':'none'}"><button type="button" data-finance-sort="${key}">${label}<span aria-hidden="true">${key==='date'?' ↓':''}</span></button></th>`).join('')}</tr></thead><tbody id="finance-rows"></tbody></table></div><div class="finance-pagination"><button class="btn ghost" data-finance-prev>上一页</button><span data-finance-page></span><button class="btn ghost" data-finance-next>下一页</button></div></section>${dialog}</div>`;
  const q=selector=>root.querySelector(selector);s.q=q;
  root._wbSnapshot=()=>({view:s.view,sort:s.sort,direction:s.direction});
  const saved=root._wbSaved?.custom;
  if(['date','category','amount','title','kind'].includes(saved?.sort)){
    s.sort=saved.sort;
    s.direction=saved.direction==='asc'?'asc':'desc';
  }
  const show=(name,findId='')=>{
    if(!q('.finance-error').hidden){draw(s);if(!q('.finance-error').hidden){q('.finance-error').focus();return;}}
    const ledger=name==='ledger';
    s.view=name;
    root.querySelectorAll('[data-finance-view]').forEach(el=>el.setAttribute('aria-selected',String(el.dataset.financeView===name)));
    root.querySelectorAll('.finance-highlights,.finance-insights,.finance-charts').forEach(el=>el.hidden=ledger);
    q('.finance-ledger').hidden=!ledger;
    if(s.range)draw(s,findId);
  };
  if(saved?.view==='ledger')show('ledger');
  root.querySelectorAll('[data-finance-view]').forEach(el=>el.onclick=()=>show(el.dataset.financeView));
  const persist=()=>s.storage.setItem('wb-finance-view',JSON.stringify({range:s.range.params(),metric:s.metric,mode:s.mode,distribution:s.distribution}));
  const update=()=>{s.page=0;draw(s);persist()};
  s.range=window.usageFilters.range(root,update,{selector:'#finance-period',initial:'month',monthFirst:true});if(prefs.range)s.range.restore(prefs.range);
  const radio=(selector,label,items,key)=>{const host=q(selector);window.WorkbenchUI.radio(host,{label,items,value:s[key],onChange:value=>{s[key]=value;radio(selector,label,items,key);draw(s);persist()}});s.radios??=[];if(!s.radios.includes(host))s.radios.push(host)};
  radio('[data-finance-metric]','趋势统计',[['expense','支出'],['income','收入'],['net','净结余']],'metric');radio('[data-finance-mode]','趋势图类型',[['line','曲线'],['bar','柱状']],'mode');radio('[data-finance-distribution]','资金分布',[['expense','资金去向'],['income','资金来源']],'distribution');
  const abort=new AbortController();let timer;for(const el of root.querySelectorAll('#finance-category,#finance-kind,#finance-query,#finance-min,#finance-max'))el.addEventListener(el.tagName==='SELECT'?'change':'input',()=>{clearTimeout(timer);timer=setTimeout(update,120)},{signal:abort.signal});
  q('[data-bill-upload]').onclick=()=>q('#bill-file').click();
  q('[data-finance-reset]').onclick=()=>{
    clearTimeout(timer);
    for(const id of ['category','kind','query','min','max'])q('#finance-'+id).value='';
    s.range.restore({period:'month'});
    window.roundedSelects?.scan();
    update();
  };
  q('[data-finance-highlights]').onclick=event=>{
    const button=event.target.closest('[data-find-entry]');
    if(!button)return;
    clearTimeout(timer);
    show('ledger',button.dataset.findEntry);
  };
  root.querySelectorAll('[data-finance-sort]').forEach(button=>button.addEventListener('click',()=>{const key=button.dataset.financeSort;s.direction=s.sort===key&&s.direction==='desc'?'asc':'desc';s.sort=key;s.page=0;draw(s)},{signal:abort.signal}));
  q('[data-finance-prev]').onclick=()=>{s.page--;draw(s)};q('[data-finance-next]').onclick=()=>{s.page++;draw(s)};
  for(const chart of root.querySelectorAll('.usage-plot,.usage-interactive-pie'))Object.assign(chart.dataset,{metric:'cost',currency:'CNY',unit:'',transition:'vertical',axisInset:'compact'});
  window.usageCharts.mount(root);root._financeUpdate=()=>draw(s);q('#bill-dialog').addEventListener('cancel',event=>{if(q('#bill-confirm').disabled){event.preventDefault();event.stopImmediatePropagation()}},{capture:true,signal:abort.signal});
  root._wbDispose=()=>{options.onDispose?.();clearTimeout(timer);abort.abort();s.radios.forEach(host=>window.WorkbenchReact?.unmount?.(host));window.usageCharts.dispose(root);views.delete(root)};views.set(root,s);return s;
 }
 function draw(s,findId=''){const q=s.q,[start,end]=bounds(s.range.params(),s.rows),category=q('#finance-category').value,kind=q('#finance-kind').value,query=q('#finance-query').value.trim().toLocaleLowerCase(),min=q('#finance-min').value,max=q('#finance-max').value,error=q('.finance-error');error.hidden=true;
  const scope=q('[data-finance-scope]');
  if(!q('#finance-min').validity.valid||!q('#finance-max').validity.valid||(start&&end&&start>end)||(min!==''&&max!==''&&Number(min)>Number(max))||Number(min)<0||Number(max)<0){error.textContent='请检查日期和金额范围，金额最多两位小数';error.hidden=false;scope.textContent='筛选无效 · 保留上次结果';return}
  const rows=s.rows.filter(r=>(!start||r.date>=start)&&(!end||r.date<=end)&&(!category||r.category===category)&&(!kind||r.kind===kind)&&(!query||(r.title+' '+r.category+' '+r.date).toLocaleLowerCase().includes(query))&&(min===''||Number(r.amount)>=Number(min))&&(max===''||Number(r.amount)<=Number(max)));
  scope.textContent=`${start} 至 ${end} · ${rows.length.toLocaleString('zh-CN')} 笔`;
  let spent=0n,earned=0n,largest=0n;
  const daily=new Map(),groups=new Map(),highlights=[];
  for(const r of rows){
    const n=cents(r),income=r.kind==='income';
    if(income)earned+=n;else spent+=n;
    if(s.view==='ledger')continue;
    if(!income){
      if(n>largest)largest=n;
      // Keep only the top three outflows; don't duplicate and sort the whole ledger.
      const pos=highlights.findIndex(prev=>Number(r.amount)>Number(prev.amount)||
        Number(r.amount)===Number(prev.amount)&&r.date>prev.date);
      if(pos>=0)highlights.splice(pos,0,r);else if(highlights.length<3)highlights.push(r);
      if(highlights.length>3)highlights.pop();
    }
    const d=daily.get(r.date)||{expense:0n,income:0n};
    d[income?'income':'expense']+=n;
    daily.set(r.date,d);
    if(r.kind===s.distribution)groups.set(r.category,(groups.get(r.category)||0n)+n);
  }
  const days=Math.max(1,Math.round((Date.parse(end)-Date.parse(start))/86400000)+1),number=(selector,text)=>window.workbenchDesign.number(q(selector),text);
  for(const [key,n]of[['expense',spent],['income',earned],['net',earned-spent]])number(`[data-finance-total="${key}"]`,cash(n));
  if(s.view==='analysis'){
    for(const [key,text]of[['count',rows.length.toLocaleString('zh-CN')],['average',cash((spent+BigInt(Math.floor(days/2)))/BigInt(days))],['largest',cash(largest)],['days',daily.size.toLocaleString('zh-CN')]])number(`[data-finance-insight="${key}"]`,text);
    const series=[],step=Math.max(1,Math.ceil(days/120)),buckets=new Map(),first=Date.parse(start+'T00:00:00Z');for(const [date,d]of daily){const i=Math.floor((Date.parse(date+'T00:00:00Z')-first)/86400000/step),n=s.metric==='net'?d.income-d.expense:d[s.metric];buckets.set(i,(buckets.get(i)||0n)+n)}for(let i=0;i<days;i+=step)series.push({date:day(new Date(first+i*86400000)),total:Number(buckets.get(i/step)||0n)/100});
    const plot=q('.usage-plot'),signature=JSON.stringify([series,s.mode,s.metric]);if(plot.dataset.financeSignature!==signature){plot.dataset.financeSignature=signature;plot.dataset.series=JSON.stringify(series);plot.dataset.mode=s.mode;plot.dataset.signed=String(s.metric==='net');plot.dataset.axisLabel='¥';window.usageCharts.update(plot)}
    const pie=q('.usage-interactive-pie'),models=window.usageCharts.models([...groups].map(([model,n])=>({model,provider:'',total:Number(n)/100}))).map(r=>({...r,color:s.colors[r.model]||r.color})),modelSignature=JSON.stringify(models);if(pie.dataset.models!==modelSignature){pie.dataset.models=modelSignature;window.usageCharts.update(pie)}q('.usage-pie-empty').hidden=!!models.length;number('.usage-donut strong',window.usageCharts.money(Number(s.distribution==='income'?earned:spent)/100,'CNY'));q('.usage-donut strong').title=cash(s.distribution==='income'?earned:spent);
    q('[data-finance-highlights]').innerHTML=highlights.map(r=>`<article><button type="button" data-find-entry="${e(r.id)}" aria-label="在明细中定位 ${e(r.title)} · ${e(r.date)} · ${cash(cents(r))}"><span><strong>${e(r.title)}</strong><small>${e(r.date)} · ${e(r.category)}</small></span><b>${cash(cents(r))} ↘</b></button></article>`).join('')||'<p class="empty">暂无支出</p>';
    return;
  }
  rows.sort((a,b)=>{const n=s.sort==='amount'?Number(a.amount)-Number(b.amount):String(a[s.sort]).localeCompare(String(b[s.sort]),'zh-CN');return(s.direction==='asc'?n:-n)||b.date.localeCompare(a.date)||a.id.localeCompare(b.id)});const pages=Math.max(1,Math.ceil(rows.length/50));
  const index=findId?rows.findIndex(row=>row.id===findId):-1;
  s.page=index<0?Math.max(0,Math.min(s.page,pages-1)):Math.floor(index/50);
  q('#finance-rows').innerHTML=rows.slice(s.page*50,s.page*50+50).map(r=>`<tr${r.id===findId?' tabindex="-1" data-located':''}><td>${e(r.date)}</td><td title="${e(r.title)}">${e(r.title)}</td><td>${e(r.category)}</td><td><span class="finance-kind" data-kind="${r.kind==='income'?'income':'expense'}">${r.kind==='income'?'收入':'支出'}</span></td><td class="numeric">${r.kind==='income'?'+':'−'}${cash(cents(r))}</td></tr>`).join('')||'<tr><td colspan="5" class="empty">没有符合条件的交易</td></tr>';
  if(index>=0){
    const row=q('[data-located]');
    row.focus({preventScroll:true});
    row.scrollIntoView({block:'center',inline:'nearest'});
    const scroller=row.closest('.control-table-wrap');
    if(scroller && scroller.scrollTop < scroller.querySelector('thead').offsetHeight) scroller.scrollTop=0;
  }else if(findId)scope.textContent+=' · 该交易已不在筛选结果中';
  q('[data-finance-count]').textContent=rows.length+' 笔';q('[data-finance-page]').textContent=(s.page+1)+' / '+pages;q('[data-finance-prev]').disabled=!s.page;q('[data-finance-next]').disabled=s.page>=pages-1;
  q('.control-table thead').querySelectorAll('th').forEach(th=>{const b=th.querySelector('button'),on=b.dataset.financeSort===s.sort;th.setAttribute('aria-sort',on?(s.direction==='asc'?'ascending':'descending'):'none');b.querySelector('span').textContent=on?(s.direction==='asc'?' ↑':' ↓'):''});
 }
 window.financeWorkspace={render(root,options){const s=views.get(root)||mount(root,options);if(s.month!==options.month||s.reveal!==options.reveal){s.month=options.month;s.reveal=options.reveal;const [year,month]=options.month.split('-').map(Number);s.range.restore({period:'custom',start_date:options.month+'-01',end_date:day(new Date(Date.UTC(year,month,0)))});s.page=0} s.rows=options.rows;const select=s.q('#finance-category'),previous=select.value,values=[...new Set(s.rows.map(r=>r.category))].sort();if(select.dataset.values!==JSON.stringify(values)){select.dataset.values=JSON.stringify(values);select.innerHTML='<option value="">全部分类</option>'+values.map(c=>`<option value="${e(c)}">${e(c)}</option>`).join('');select.value=values.includes(previous)?previous:''}draw(s)}};
})();
