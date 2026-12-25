'use strict';

// Account-scoped reports. Dates are calendar keys, money is in cents until display.
function financeDay(date, offset=0) {
  return new Date(Date.parse(date+'T12:00:00Z')+offset*86400000).toISOString().slice(0,10);
}
function financeLabel(date) {
  return new Date(date+'T12:00:00').toLocaleDateString('en-US',{month:'short',day:'numeric'});
}
function financeData() {
  return {transactions:state.transactions,account:_currentAcct(),plan:state.weekly_plan||{},
    bills:state.bills,startingBalance:state.startingBalance};
}
function forecastDays(data,start,days) {
  const end=financeDay(start,days-1), result=[];
  for(let month=start.slice(0,7);month<=end.slice(0,7);month=shiftMonthKey(month,1)) {
    const calendar=calendarMonth(data,month,start);
    if(!calendar) return [];
    result.push(...calendar.days.filter(d=>d.date>=start && d.date<=end));
  }
  return result;
}
function trialAssessment(amount,after,math,days,monthly) {
  const cents=bankMatchCents(amount);
  const floor=bankMatchCents(math.stopAt);
  const reserve=bankMatchCents(math.stopAt+math.bills);
  const evaluate=(start)=>{
    let charges=0, low=Infinity;
    for(let i=start;i<days.length;i++) {
      // Monthly entries in this app repeat on the first of the next month.
      if(i===start || (monthly && days[i].date.endsWith('-01'))) charges++;
      low=Math.min(low,bankMatchCents(days[i].balance)-floor-charges*cents);
    }
    return low;
  };
  const shortfall=Math.max(0,reserve-bankMatchCents(after.balance),bankMatchCents(after.payday?.gap)||0,-evaluate(0));
  // Look for a future deposit that leaves enough room through the forecast.
  const wait=shortfall ? days.findIndex((day,i)=>i>0 && i<=30 && day.items.some(t=>t.cents>0) &&
    bankMatchCents(day.balance)-cents>=reserve && evaluate(i)>=0) : 0;
  return {shortfall, wait, level:shortfall?'danger':after.week.over || after.day.over || !days.length?'warn':'success'};
}
function trialStatus(amount,before,after,math,days,monthly) {
  const result=trialAssessment(amount,after,math,days,monthly);
  const label={danger:'Would dip into reserves',warn:'Use caution',success:'Within your plan'}[result.level];
  const message=result.shortfall ? `${fmt(result.shortfall/100)} short of covering scheduled costs and protected money.` :
    !days.length ? 'Check future entries before relying on the forecast.' :
    after.week.over ? `${fmt(after.week.over)} over your weekly limit.` :
    after.day.over ? `${fmt(after.day.over)} over your daily allowance.` : 'Your limits and scheduled expenses are covered in this estimate.';
  const wait=!days.length?'':result.wait>0 ? `First projected date with enough cash after reserves is ${financeLabel(days[result.wait].date)} (${result.wait} days).` :
    result.wait<0 ? 'No qualifying deposit in the next 30 days.' : '';
  const bars=(key,title)=>`<div class="trial-bars"><span>${title}</span>${[before,after].map((r,i)=>
    `<div role="img" aria-label="${i?'After':'Now'} · ${fmt(r[key].spent)} of ${fmt(r[key].limit)}"><i style="width:${r[key].percent}%;background:var(--${r[key].over?'danger':'accent'})"></i></div>`).join('')}</div>`;
  return `<div class="trial-verdict" style="--signal:var(--${result.level})"><strong>${label}</strong><p>${message} ${wait}</p></div>
    ${bars('day','Daily use')}${bars('week','Weekly use')}
    <p>${monthly?`${fmt(amount*12)} per year. Repeats on the first of each month. `:''}90-day estimate using your selected spending assumption. Future everyday spending and changes to limits can affect it.</p>`;
}

function merchantKey(name) {
  return String(name||'').trim().toLowerCase().replace(/\s+/g,' ');
}
function suggestedSubscriptions(transactions,asOf) {
  const merchants=new Map(), list=[];
  const oldest=financeDay(asOf,-760);
  for(const t of transactions) {
    const key=merchantKey(t.description);
    if(t.date<oldest || !key || key==='—' || t.type!=='expense' || t._xfer || t._bankAdjustment || isPendingPurchase(t) ||
      !bankMatchDate(t.date) || t.date>asOf || !(bankMatchCents(t.amount)>0)) continue;
    if(!merchants.has(key)) merchants.set(key,[]);
    merchants.get(key).push(t);
  }
  for(const rows of merchants.values()) {
    rows.sort((a,b)=>a.date.localeCompare(b.date));
    const last=rows.at(-1), prior=rows.at(-2);
    if(!prior)continue;
    const gap=(a,b)=>(Date.parse(a.date)-Date.parse(b.date))/86400000;
    const interval=gap(last,prior);
    const annual=interval>=355 && interval<=375;
    if(!annual && !(interval>=25 && interval<=35 && (last.recurring || prior.recurring || last._billTxnId ||
      (rows.length>=3 && gap(prior,rows.at(-3))>=25 && gap(prior,rows.at(-3))<=35))))continue;
    const cost=bankMatchCents(last.amount), previous=bankMatchCents(prior.amount);
    if(cost<previous*.5 || cost>previous*1.6)continue;
    const month=shiftMonthKey(last.date.slice(0,7),annual?12:1);
    const day=Math.max(...rows.slice(annual?-2:-3).map(t=>Number(t.date.slice(8))));
    const next=month+'-'+String(billDueDay(day,month)).padStart(2,'0');
    if(next<financeDay(asOf,-7))continue;
    list.push({name:last.description,cost,annual,next,increase:Math.max(0,cost-previous),year:cost*(annual?1:12)});
  }
  return list.sort((a,b)=>a.next.localeCompare(b.next));
}

function subscriptionReport() {
  const items=suggestedSubscriptions(state.transactions,today());
  const total=items.reduce((sum,t)=>sum+t.year,0);
  const {root}=openTool('Subscriptions',`<p>Estimated from posted charges with the same merchant and a regular monthly or yearly pattern. Check each renewal with the provider.</p>
    ${!items.length ? '<p>No patterns yet. Most monthly subscriptions need three charges, or two for a scheduled entry. Annual plans need two years.</p>' :
      `<div class="tool-highlight"><span>Monthly average</span><strong class="comparison-value">${fmt(total/1200)}</strong></div>
      ${toolRow('Estimated annual cost',fmt(total/100))}
      <p>Select charges to estimate savings. This doesn’t cancel or edit anything.</p>
      ${items.map((t,i)=>`<label class="sub-row"><input type="checkbox" value="${i}"><span>${_escHtml(t.name)}<small>${t.next<today()?'Check renewal':'Expected'} · ${t.next}${t.increase?` · Up ${fmt(t.increase/100)}`:''}</small></span><span class="comparison-value">${fmt(t.cost/100)}<small>${t.annual?'Yearly':'Monthly'}</small></span></label>`).join('')}
      <output id="saved-cost" aria-live="polite">${toolRow('Potential annual savings',fmt(0))}</output>`}`);
  root.onchange=()=>{
    const saved=[...root.querySelectorAll('input:checked')].reduce((s,input)=>s+items[input.value].year,0);
    root.querySelector('#saved-cost').innerHTML=toolRow('Potential annual savings',fmt(saved/100));
  };
}

function financeAlerts(data,checkpoint,asOf) {
  const notes=[], category=new Map(), prior=new Map(), recent=[];
  const cutoff=financeDay(asOf,-7), baseline=financeDay(asOf,-97);
  const month=asOf.slice(0,7), previous=shiftMonthKey(month,-1);
  const priorEnd=previous+'-'+String(billDueDay(Number(asOf.slice(8)),previous)).padStart(2,'0');
  for(const t of data.transactions) {
    if(t.date<=baseline || t.date>asOf || !bankMatchDate(t.date) || t.type!=='expense' || isExcludedFromSpend(t) || t._xfer)continue;
    const amount=bankMatchCents(t.amount);
    if(!(amount>0))continue;
    const key=t.category||'Other';
    if(t.date>cutoff)recent.push(t);
    else if(t.date>baseline) {
      if(!prior.has(key))prior.set(key,[]);
      prior.get(key).push(amount);
    }
    if(!category.has(key))category.set(key,[0,0]);
    if(t.date.startsWith(month))category.get(key)[0]+=amount;
    if(t.date.startsWith(previous) && t.date<=priorEnd)category.get(key)[1]+=amount;
  }
  const upcoming=data.bills.length ? forecastDays(data,asOf,14) : [];
  const breach=upcoming.find(d=>d.low && d.items.some(t=>t.kind==='bill'));
  if(breach)notes.push({title:'Bills could put you below your minimum',body:`Projected close on ${financeLabel(breach.date)} · ${fmt(breach.balance)}`,action:'calendar',month:breach.date.slice(0,7)});
  for(const t of recent.sort((a,b)=>b.amount-a.amount)) {
    const samples=prior.get(t.category||'Other');
    if(!samples || samples.length<4)continue;
    samples.sort((a,b)=>a-b);
    const median=samples[Math.floor(samples.length/2)];
    if(bankMatchCents(t.amount)>=Math.max(3*median,median+2500)) {
      notes.push({title:'Larger than usual',body:`${t.description||t.category} · ${fmt(t.amount)} compared with a typical ${fmt(median/100)} in this category.`,action:'ledger',date:t.date});
      break;
    }
  }
  const trend=[...category].filter(([,v])=>v[1]>0 && v[0]-v[1]>=Math.max(2000,v[1]*.25))
    .sort((a,b)=>(b[1][0]-b[1][1])-(a[1][0]-a[1][1]))[0];
  if(trend)notes.push({title:`${trend[0]} spending is up`,body:`${fmt((trend[1][0]-trend[1][1])/100)} more than last month through the same day.`,action:'recap'});
  for(const t of suggestedSubscriptions(data.transactions,asOf).filter(t=>t.increase || t.next<=financeDay(asOf,7)).slice(0,4)) {
    notes.push({title:t.increase?'Possible price increase':'Check a recurring charge',
      body:`${t.name} · ${fmt(t.cost/100)}${t.increase?' (up '+fmt(t.increase/100)+')':''} · estimated renewal ${t.next}.`,action:'subscriptions'});
  }
  if(data.transactions.some(t=>t.date<=asOf) && (!checkpoint || checkpoint.reviewOnly || !bankMatchDate(checkpoint.asOf) || checkpoint.asOf<=financeDay(asOf,-14)))
    notes.push({title:'Check your bank balance',body:checkpoint && !checkpoint.reviewOnly?'Last full match · '+checkpoint.asOf:'Save a full match to start tracking changes.',action:'bank'});
  return notes;
}

function openFinanceAlerts() {
  const alerts=accountAlerts();
  const {root,close}=openTool('Alerts',`<p>${_escHtml(_currentAcct()?.name||'This account')} · on this device</p>
    ${alerts.map((note,i)=>`<button type="button" class="notice-item" data-notice="${i}"><strong>${_escHtml(note.title)}</strong>
      <span class="comparison-value">${_escHtml(note.body)}</span></button>`).join('')||'<p>No unusual spending or reminders right now.</p>'}
    <button class="overview-link" id="review-plans">Review subscriptions →</button>
    <details class="tool-list"><summary>How alerts work</summary><p>Large purchases are at least triple the typical category charge and at least $25 above it, using four or more purchases in the preceding 90 days. Spending trends flag increases of at least $20 and 25%. Bills look ahead two weeks. A bank reminder appears after 14 days without a full match.</p></details>`);
  const actions={week:()=>weeklyReview(),recovery:()=>weeklyReview(true),bank:showReconcileModal,subscriptions:subscriptionReport,calendar:note=>showMoneyMonth(note.month),
    recap:()=>showMoneyMonth(localMonthKey(),true),ledger:note=>{
      ledgerDateFrom=ledgerDateTo=note.date;ledgerFilter=ledgerCatFilter='';
      ledgerStatusFilter=ledgerTypeFilter='all';ledgerAllAccounts=false;ledgerView='transactions';ledgerFiltersOpen=true;
      showTab('ledger');
    }};
  root.querySelectorAll('[data-notice]').forEach(b=>b.onclick=()=>{const note=alerts[b.dataset.notice];close();actions[note.action](note);});
  root.querySelector('#review-plans').onclick=()=>{close();subscriptionReport();};
}


// Bound records to one year. Aggregate history once, including days without entries.
function moneyRecords(data,asOf,reserve) {
  const start=financeDay(asOf,-365), floor=Number(data.plan.stop_at)||0;
  let first=asOf, balance=bankMatchCents(data.startingBalance||0);
  const daily=new Map(), months=new Map();
  for(const t of data.transactions) {
    if(!bankMatchDate(t.date) || t.date>asOf || !['income','expense'].includes(t.type))continue;
    const cents=bankMatchCents(t.amount);
    if(cents==null || cents<0)continue;
    if(t.date<first)first=t.date;
    if(t.date<start) {balance+=t.type==='expense'?-cents:cents;continue;}
    if(!daily.has(t.date))daily.set(t.date,[]);
    daily.get(t.date).push(t);
    const month=t.date.slice(0,7);
    if(!months.has(month))months.set(month,[]);
    months.get(month).push(t);
  }
  let streak=0,longest=0,week=null,bestWeek=null,within=0;
  for(let date=first<start?start:first;date<asOf;date=financeDay(date,1)) {
    const rows=daily.get(date)||[];
    const daysLeft=Number(_monthEndDate(date.slice(0,7)).slice(8))-Number(date.slice(8))+1;
    const limit=bankMatchCents(dynamicSpendingLimit(balance/100,floor,reserve,daysLeft));
    const spent=bankMatchCents(discretionarySpend(rows));
    if(spent<=limit) {streak++;within++;} else streak=0;
    longest=Math.max(longest,streak);
    const weekday=new Date(date+'T12:00:00Z').getUTCDay();
    if(weekday===1)week={date,rows:[]};
    if(week)week.rows.push(...rows);
    if(week && weekday===0 && week.rows.some(t=>t.type==='expense' && !isExcludedFromSpend(t))) {
      const total=bankMatchCents(discretionarySpend(week.rows));
      if(!bestWeek || total<bestWeek.total)bestWeek={date:week.date,total};
    }
    for(const t of rows)balance+=(t.type==='expense'?-1:1)*bankMatchCents(t.amount);
  }
  let bestMonth=null,improvement=null;
  const last=shiftMonthKey(asOf.slice(0,7),-1);
  for(const [month,rows] of months) {
    if(month>last || month+'-01'<first || month+'-01'<start)continue;
    const flow=recordedCashflow(rows,month+'-01',_monthEndDate(month));
    const net=bankMatchCents(flow.income-flow.expense);
    if(net>0 && (!bestMonth || net>bestMonth.net))bestMonth={month,net};
    if(month!==last || !flow.count) continue;
    const previous=shiftMonthKey(month,-1);
    if(previous+'-01'<first)continue;
    const prior=recordedCashflow(months.get(previous),previous+'-01',_monthEndDate(previous));
    for(const [name,amount] of Object.entries(prior.bycat)) {
      const drop=bankMatchCents(amount-(flow.bycat[name]||0));
      if(drop>0 && (!improvement || drop>improvement.drop))improvement={name,drop};
    }
  }
  return {bestWeek,bestMonth,improvement,longest,within};
}
function showMoneyRecords() {
  const data=financeData();
  const records=moneyRecords(data,today(),weeklyBillsReserve(data.plan,data.bills.map(b=>({...b}))));
  const {bestWeek,bestMonth,improvement,longest,within}=records;
  const milestone=[7,14,30,60,90,180,365].find(n=>n>within)||365;
  openTool('Personal records',`<p>Past 365 days · ${_escHtml(data.account?.name||'Current account')}</p>
    <div class="tool-highlight"><span>Longest streak within your daily limit</span><strong>${longest} days</strong></div>
    <div class="record-goal on-track"><strong>${within} of ${milestone} days within budget</strong>
    <progress max="${milestone}" value="${within}"></progress></div>
    ${toolRow('Lowest spending week',bestWeek?`${fmt(bestWeek.total/100)} · ${bestWeek.date}`:'No full active week yet')}
    ${toolRow('Best monthly surplus',bestMonth?`${fmt(bestMonth.net/100)} · ${monthKeyLabel(bestMonth.month)}`:'No full month with a surplus yet')}
    ${toolRow('Biggest spending drop',improvement?`${improvement.name} · ${fmt(improvement.drop/100)} less`:'No drop to compare yet')}
    <p>Records start with your first entry and use completed days. Streaks include no-spend days and use the current reserve and minimum to reconstruct limits. Weekly records use full Monday–Sunday weeks with discretionary expenses.</p>
    <p>Surplus is income minus expenses. Category drops compare the last two complete months. Gaps in your Ledger can affect these results.</p>`);
}

function historyEvents(rows,start,end) {
  const events=new Map();
  for(const t of rows) {
    if(t.date<start || t.date>end || !bankMatchDate(t.date) || t._xfer || t._bankAdjustment || !(Number(t.amount)>0))continue;
    if(!events.has(t.date))events.set(t.date,[]);
    events.get(t.date).push({label:t.description||t.category||'Entry',kind:t._billTxnId?'bill':t.type,cents:(t.type==='income'?1:-1)*bankMatchCents(t.amount)});
  }
  return events;
}
function chartTouch(target,count,select,dragOnly=false) {
  let down=null,dragged=false;
  function inspect(e) {
    const box=target.getBoundingClientRect();
    select(Math.round(Math.max(0,Math.min(1,(e.clientX-box.left)/box.width))*(count-1)));
  }
  target.onpointerdown=e=>{
    if(!e.isPrimary || e.button!==0)return;
    down=e.clientX;dragged=false;
    target.setPointerCapture(e.pointerId);
    if(!dragOnly)inspect(e);
  };
  target.onpointermove=e=>{
    if(down===null || !e.isPrimary)return;
    if(Math.abs(e.clientX-down)>4)dragged=true;
    if(dragged)inspect(e);
  };
  target.onpointerup=target.onpointercancel=()=>{down=null;};
  target.onclick=e=>{
    if(dragged && e.detail){e.preventDefault();e.stopPropagation();}
    dragged=false;
  };
}

function exploreBalances(asOf,range) {
  const data=financeData(), projection=asOf===today()?forecastDays(data,asOf,31):[];
  const baseline=spendingBaseline(data.transactions,asOf);
  const {root,close}=openTool('Balance history',`<div class="range-buttons" role="group" aria-label="Chart range">
    ${[7,14,30,90].map(n=>`<button data-days="${n}">${n}D</button>`).join('')}</div>
    <div class="chart-caption" aria-live="polite"></div>
    <div class="finance-plot"></div><div class="finance-axis"></div>
    <input type="range" aria-label="Inspect date" class="history-cursor" min="0" step="1">
    <div class="chart-key"><span>● Income</span><span>■ Bills</span><span>◆ Purchases ≥ $100</span></div>
    ${projection.length?`<label class="projection-toggle"><input type="checkbox"> Include forecast</label>
      <div class="timeline-settings" hidden>
      <select class="form-input" aria-label="Forecast length"><option value="14">14 days</option><option value="30">30 days</option></select>
      ${scenarioSelect(baseline)}<button type="button" class="overview-link comparison-value" id="timeline-low"></button></div>`:''}
    <div class="point-activity"></div><p class="chart-help"></p>
    <button class="overview-link" id="full-history">Open full history →</button>`);
  const plot=root.querySelector('.finance-plot'), cursor=root.querySelector('.history-cursor');
  const toggle=root.querySelector('input[type=checkbox]');
  const events=historyEvents(data.transactions,financeDay(asOf,-89),asOf);
  function draw() {
    root.querySelectorAll('[data-days]').forEach(b=>b.setAttribute('aria-pressed',String(Number(b.dataset.days)===range)));
    const points=dashboardBalanceHistory(data.transactions,data.startingBalance,asOf,range);
    const settings=root.querySelector('.timeline-settings');
    let lowest;
    if(settings)settings.hidden=!toggle.checked;
    if(toggle?.checked) {
      const mode=settings.querySelector('.forecast-mode select').value;
      settings.querySelector('.baseline-hint').hidden=mode==='scheduled';
      const future=scenarioDays(projection,baseline,mode).slice(1,Number(settings.querySelector('select').value)+1);
      lowest=range+future.reduce((best,d,i)=>d.balance<future[best].balance?i:best,0);
      points.push(...future);
    }
    const values=points.map(p=>p.balance), max=Math.max(...values), min=Math.min(...values);
    const x=i=>8+344*i/(points.length-1);
    const y=i=>max===min?72:10+124*(max-values[i])/(max-min);
    const line=(start,end)=>Array.from({length:end-start},(_,i)=>x(start+i)+','+y(start+i)).join(' ');
    plot.innerHTML=`<svg viewBox="0 0 360 146" aria-hidden="true">
      ${[10,72,134].map(v=>`<path d="M8 ${v}H352" stroke="var(--border)" stroke-dasharray="3 4"/>`).join('')}
      <polyline points="${line(0,range)}" fill="none" stroke="var(--accent)" stroke-width="2.5" stroke-linejoin="round"/>
      ${toggle?.checked?`<polyline points="${line(range-1,points.length)}" fill="none" stroke="var(--text)" stroke-dasharray="4 4" stroke-width="2"/>`:''}
      ${points.map((p,i)=>{
        const items=p.items||events.get(p.date)||[];
        return (items.some(t=>t.cents>0)?`<circle cx="${x(i)}" cy="${y(i)-4}" r="4" fill="var(--success)"/>`:'')+
          (items.some(t=>t.kind==='bill')?`<rect x="${x(i)-3}" y="${y(i)-3}" width="6" height="6" fill="var(--warn)"/>`:'')+
          (i===lowest?`<circle cx="${x(i)}" cy="${y(i)}" r="7" fill="none" stroke="var(--warn)" stroke-width="2"/>`:'')+
          (items.some(t=>t.cents<=-10000 && !['bill','estimate'].includes(t.kind))?`<path d="M${x(i)} ${y(i)}l4 4 -4 4 -4 -4Z" fill="var(--danger)"/>`:'');
      }).join('')}
      <g class="chart-pin"><path d="M0 0V146" stroke="var(--muted)"/><circle r="5" stroke="var(--card)" stroke-width="2" fill="var(--accent)"/></g>
      </svg>`;
    if(!_reduceMotion())plot.animate([{opacity:.4},{opacity:1}],{duration:220});
    root.querySelector('.finance-axis').innerHTML=[0,Math.floor((points.length-1)/2),points.length-1]
      .map(i=>`<span>${financeLabel(points[i].date)}</span>`).join('');
    const pin=plot.querySelector('.chart-pin');
    cursor.max=points.length-1;
    function select(i) {
      const point=points[i];
      cursor.value=i;
      cursor.setAttribute('aria-valuetext',point.date+(_amountsHidden()?'':' '+fmt(point.balance)));
      pin.setAttribute('transform',`translate(${x(i)} 0)`);
      pin.querySelector('circle').setAttribute('cy',y(i));
      root.querySelector('.chart-caption').innerHTML=`<span>${point.date} · ${i<range?'Recorded':'Projected'}</span><strong class="comparison-value">${fmt(point.balance)}</strong>`;
      const items=point.items||events.get(point.date)||[];
      root.querySelector('.point-activity').innerHTML=items.map(t=>toolRow(t.label,(t.cents<0?'−':'+')+fmt(Math.abs(t.cents)/100))).join('')||'<p>No purchases or deposits for this day.</p>';
    }
    root.querySelector('.chart-help').textContent=toggle?.checked?'The dashed line uses scheduled activity and the selected spending estimate.':'Drag the line or move the slider to see daily balances. Transfers and adjustments affect the balance but are omitted from activity here.';
    if(lowest!=null) {
      const low=root.querySelector('#timeline-low');
      low.textContent='Lowest forecast · '+financeLabel(points[lowest].date)+' · '+fmt(points[lowest].balance)+' →';
      low.onclick=()=>select(lowest);
    }
    cursor.oninput=()=>select(Number(cursor.value));
    chartTouch(plot,points.length,select);
    select(points.length-1);
  }
  root.querySelectorAll('[data-days]').forEach(b=>b.onclick=()=>{range=Number(b.dataset.days);draw();});
  if(toggle)toggle.onchange=draw;
  root.querySelectorAll('.timeline-settings select').forEach(s=>s.onchange=draw);
  root.querySelector('#full-history').onclick=()=>{
    close();
    const history=document.getElementById('home-chart');
    document.querySelector('.overview-more').open=true;history.open=true;
    history.querySelector('summary').focus({preventScroll:true});
    history.scrollIntoView({behavior:_reduceMotion()?'instant':'smooth',block:'center'});
  };
  draw();
}

function matchesLedgerQuery(t,raw) {
  const query=merchantKey(raw);
  const text=merchantKey([t.description,t.category,t._acctName].filter(Boolean).join(' '));
  const amount=Number(t.amount);
  return query.split(' ').every(token=>{
    if(text.includes(token) || (token.includes('-') && t.date?.includes(token)))return true;
    const numeric=token.replace(/^\$/,'').replaceAll(',','');
    if(!/^\d*\.?\d+$/.test(numeric))return false;
    return token.includes('$') || numeric.includes('.') ? bankMatchCents(numeric)===bankMatchCents(amount)
      : String(amount).includes(numeric);
  });
}
function accountShortcuts(id) {
  const entries=loadSettings().entryShortcuts;
  return Array.isArray(entries)?entries.filter(item=>item?.account===id):[];
}
function categoryRule(description,id) {
  const key=merchantKey(description);
  return accountShortcuts(id).find(item=>item.rule && item.key===key)?.category;
}
function shortcutManager(t=null) {
  const id=currentAccountId, key=merchantKey(t?.description);
  const {root,close}=openTool('Favorites & rules','<div id="merchant-options"></div>');
  const content=root.querySelector('#merchant-options');
  function save(items) {
    const settings=loadSettings();
    const others=Array.isArray(settings.entryShortcuts)?settings.entryShortcuts.filter(item=>item?.account!==id):[];
    saveSettings({...settings,entryShortcuts:others.concat(items)});
  }
  function draw() {
    const rows=accountShortcuts(id);
    const existing=rows.find(r=>r.key===key);
    content.innerHTML=`<p>${_escHtml(_currentAcct()?.name||'Current account')} · Favorites appear in Add Entry. Rules suggest a category for this exact merchant. Manual choices take priority.</p>
      ${t?`<h3>${_escHtml(t.description)}</h3>
        <label class="projection-toggle"><input type="checkbox" id="pin-entry" ${existing?.favorite?'checked':''}> Favorite this purchase · ${fmt(t.amount)}</label>
        <label class="projection-toggle"><input type="checkbox" id="use-rule" ${existing?.rule?'checked':''}> Use this category for future purchases</label>
        <select class="form-input" aria-label="Merchant category" id="rule-category">${[...new Set([...getCategories(),t.category,existing?.category].filter(Boolean))].map(c=>`<option ${c===(existing?.category||t.category)?'selected':''}>${_escHtml(c)}</option>`).join('')}</select>
        <button class="btn-primary" id="save-shortcut">Save preferences</button>`:''}
      ${rows.map((r,i)=>`<div class="tool-row"><span>${_escHtml(r.description)}<br>${r.favorite?'★ ':''}${r.rule?_escHtml(r.category):'Favorite'}</span><button class="overview-link" data-remove="${i}">Remove</button></div>`).join('')}
      ${!rows.length && !t?'<p>Choose a purchase in Ledger and tap ⋯ → Favorites &amp; rules.</p>':''}`;
    content.querySelectorAll('[data-remove]').forEach(b=>b.onclick=()=>{
      save(rows.filter((_,i)=>i!==Number(b.dataset.remove)));draw();
    });
    if(t)content.querySelector('#save-shortcut').onclick=()=>{
      const rule=content.querySelector('#use-rule').checked, favorite=content.querySelector('#pin-entry').checked;
      const next=rows.filter(r=>r.key!==key);
      if(rule || favorite)next.unshift({key,description:t.description,account:id,rule,favorite,
        category:content.querySelector('#rule-category').value,amount:favorite?Number(t.amount):null});
      save(next);close();_toast('Merchant preferences updated.');
    };
  }
  draw();
}

// Copies are reviewable drafts. Never carry over IDs, automation or transaction links.
let entryCopy=null;
function duplicateEntry(t) {
  entryCopy={type:t.type,amount:t.amount,description:t.description,category:t.category,exclude:!!t.excludeFromBudget};
  _quickAddType=t.type;
  showTab('add');
}
function fillEntryCopy() {
  if(!entryCopy)return;
  const copy=entryCopy;entryCopy=null;
  const field=id=>document.getElementById('add-'+id);
  field('amount').value=copy.amount;
  field('desc').value=copy.description||'';
  const cat=field('cat'), custom=![...cat.options].some(o=>o.value===copy.category);
  cat.value=custom?'__custom__':copy.category;
  cat.dispatchEvent(new Event('change',{bubbles:true}));
  if(custom)field('cat-custom').value=copy.category||'Other';
  field('exclude-budget').checked=copy.exclude;
  if(copy.exclude)field('options').open=true;
  field('amount').dispatchEvent(new Event('input',{bubbles:true}));
  showStatus('add-status','Copy for today. Review before saving.','success');
}

function showAddedUndo() {
  document.querySelector('#added-undo')?.remove();
  const action=_ledgerUndo;
  if(!action?.added)return;
  const host=document.getElementById('main-content');
  if(!host || !['wallet','add'].includes(host.dataset.page))return;
  const bar=document.createElement('aside');
  bar.className='ledger-undo';bar.id='added-undo';bar.setAttribute('role','status');
  bar.innerHTML=`<span>${_escHtml(action.label)} · ${_escHtml(state.accounts.find(a=>a.id===action.accountId)?.name||'Account')}</span>
    <button type="button">Undo</button><button type="button" aria-label="Dismiss Undo">×</button>`;
  const [undo,dismiss]=bar.querySelectorAll('button');
  dismiss.onclick=()=>{if(_ledgerUndo===action)_ledgerUndo=null;bar.remove();};
  undo.onclick=async()=>{
    undo.disabled=true;
    try {
      if(_ledgerUndo!==action)throw Error('This undo expired.');
      if(action.accountId===currentAccountId) {
        undoLedgerChange();await autoUpdateWeeklyPlan();
      } else {
        const key=accountDataKey(action.accountId);
        if(localStorage.getItem(key)!==action.stored)throw Error('Account changed. Review Ledger before making changes.');
        const snapshot=JSON.parse(action.stored);
        snapshot.transactions=action.before;
        localStorage.setItem(key,JSON.stringify(snapshot));
        _ledgerUndo=null;_calcVer++;
      }
      bar.remove();
      if(showingAccountPicker)render();
      else document.getElementById('entry-form')?.dispatchEvent(new Event('history-updated'));
      _toast('Entry undone.');
    } catch(err){undo.disabled=false;_toast(err.message,5000);}
  };
  const target=host.querySelector('.acct-list,.entry-page');
  if(target)target.prepend(bar);
}

function attachFinanceTools() {
  const bind=(id,fn)=>{const b=document.getElementById(id);if(b)b.onclick=fn;};
  bind('home-trial',()=>showPurchasePreview(_latestDashboardLimitMath));
  bind('home-alerts',openFinanceAlerts);
  const counter=document.getElementById('alert-count');
  if(counter) {
    const check=()=>{
      if(!counter.isConnected || currentTab!=='dashboard' || showingAccountPicker)return;
      const count=accountAlerts().length;
      counter.textContent=count||'';
    };
    if(window.requestIdleCallback)window.requestIdleCallback(check,{timeout:1500});
    else setTimeout(check,250);
  }
  bind('ins-alerts',openFinanceAlerts);
  bind('ins-subscriptions',subscriptionReport);
  bind('ins-records',showMoneyRecords);
  bind('home-records',showMoneyRecords);
  bind('ledger-shortcuts',()=>shortcutManager());
}
