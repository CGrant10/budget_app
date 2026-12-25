'use strict';

// A statement is a temporary comparison. Only individually approved edits reach the Ledger.
function reviewGuard() {
  const id=currentAccountId, key=accountDataKey(id);
  const stamp=()=>bankReviewStorageStamp(localStorage.getItem(key));
  const original=stamp(), rows=JSON.stringify(state.transactions);
  return ()=>{
    if(id!==currentAccountId || rows!==JSON.stringify(state.transactions) || original!==stamp())
      throw Error('This account changed. Reopen the review before saving.');
  };
}
function merchantWords(name) {
  return merchantKey(name).normalize('NFKD').replace(/[\u0300-\u036f]/g,'')
    .split(/[^\p{L}\p{N}]+/u).filter(w=>w.length>1 && !/^\d+$|^(pos|purchase|card|visa|debit|credit|checkcard|pending|payment|online|inc|llc|sq|tst|auth|transaction|www|com)$/.test(w));
}
function statementCandidates(bank,pool,taken) {
  const result=[], words=merchantWords(bank.description);
  for(const row of pool) {
    if(taken.has(row.index) || Math.sign(bank.cents)!==Math.sign(row.cents))continue;
    const gap=Math.abs(Date.parse(bank.date)-Date.parse(row.date))/86400000;
    if(gap>(row.pending?7:4))continue;
    const same=bank.cents===row.cents;
    const similar=words.some(w=>row.words.includes(w)) || (words.length && words.join('')===row.words.join(''));
    // A different amount is only a clue for an unsettled purchase at the same merchant.
    if(!same && !(row.pending && similar))continue;
    const reason=!same ? (Math.abs(row.cents)>Math.abs(bank.cents)?'Possible hold released':'Possible tip or final charge')
      : similar?'Similar merchant and amount':'Same amount only';
    result.push({...row,reason,score:(same?20:0)+(similar?12:0)-gap});
  }
  return result.sort((a,b)=>b.score-a.score);
}
function guideStatement(host,report,transactions,guard,finish,statement,list) {
  const pool=report.ledgerOnly.slice();
  transactions.forEach((t,index)=>{
    if(!bankMatchDate(t.date) || t.date>today())return;
    const pending=isPendingPurchase(t);
    const outside=t.date<statement.from || t.date>statement.to;
    if(!pending && !outside)return;
    const cents=bankMatchCents(t.amount);
    if(!(cents>0))return;
    pool.push({date:t.date,description:t.description||'',index,pending,outside,cents:t.type==='income'?cents:-cents});
  });
  for(const row of pool)row.words=merchantWords(row.description);
  const pairs=new Map(), skipped=new Set();
  const carried=statement.carry;
  delete statement.carry;
  if(carried) {
    // Reuse explicit pairs only while reviewing this file and range. Exact matches take precedence.
    const byLine=new Map(report.remaining.map(r=>[r.line,r]));
    const available=new Map(pool.map(r=>[r.index,r]));
    for(const [line,index] of carried.pairs) {
      const row=byLine.get(line), candidate=available.get(index);
      if(row && candidate && !candidate.pending && row.cents===candidate.cents) {
        pairs.set(row,index);available.delete(index);
      }
    }
    for(const line of carried.skipped)if(byLine.has(line))skipped.add(byLine.get(line));
  }
  const amount=cents=>(cents<0?'−':'+')+fmt(Math.abs(cents)/100);
  function draw() {
    const taken=new Set(pairs.values());
    const unresolved=report.remaining.filter(r=>!pairs.has(r));
    const bank=unresolved.find(r=>!skipped.has(r));
    const others=report.ledgerOnly.filter(r=>!taken.has(r.index));
    const choices=bank?statementCandidates(bank,pool,taken):[];
    const total=rows=>rows.reduce((sum,r)=>sum+r.cents,0);
    const bankTotal=total(unresolved), ledgerTotal=total(others);
    const boundary=report.difference-bankTotal+ledgerTotal;
    host.innerHTML=`<p>${pairs.size} paired for this review · ${unresolved.length} bank entries left. Pairing leaves your dates, balances and Ledger unchanged.</p>
      ${bank?`<section class="review-item">
        <small>Bank · ${bank.date}</small>
        ${toolRow(bank.description||'No description',amount(bank.cents))}
        ${choices.length?'<p>Check the merchant, date and amount before choosing a match.</p>':'<p>No nearby match found. Check for transfers or bill payments before adding.</p>'}
        ${choices.slice(0,8).map((r,i)=>`<button class="notice-item" data-pair="${i}">
          <strong>${_escHtml(r.description||'Entry')} · <b class="comparison-value">${amount(r.cents)}</b></strong>
          <span>${r.date} · ${r.reason}${r.outside?' · outside range':''}</span>
          <span>${r.pending?'Review pending purchase':'Pair for this review'}</span></button>`).join('')}
        ${choices.length>8?'<p>Showing the eight closest matches. Check Ledger for additional entries.</p>':''}
        <div class="review-actions"><button class="overview-link" data-add-bank ${bank.date>today()?'disabled':''}>Review as new</button>
        <button class="overview-link" data-skip>Skip</button></div></section>`:''}
      ${pairs.size||skipped.size?'<button class="overview-link" data-reset>Restart review</button>':''}
      <p>Signed activity in this date range</p>
      ${toolRow('Unresolved bank entries',amount(bankTotal))}
      ${toolRow('Less unresolved Ledger entries',amount(ledgerTotal))}
      ${boundary?toolRow('Paired across dates',amount(boundary)):''}
      ${list('Bank · unresolved',unresolved)}${list('Ledger · still to verify',others)}
      <p>${!others.length&&!unresolved.length?'All rows reviewed. ':''}A posting outside the selected dates can leave a difference. Widen the dates to include both sides. Check the balance above before saving a bank match.</p>`;
    const edit=index=>{
      const accepted=[...pairs].map(([r,i])=>[r.line,i]);
      accepted.push([bank.line,index??transactions.length]);
      reviewEntry({index,bank,guard,finish,statement:{...statement,pairs:accepted,skipped:[...skipped].map(r=>r.line)}});
    };
    host.querySelectorAll('[data-pair]').forEach(b=>b.onclick=()=>{
      const row=choices[b.dataset.pair];
      if(row.pending)return edit(row.index);
      pairs.set(bank,row.index);draw();
    });
    const bind=(selector,fn)=>{const b=host.querySelector(selector);if(b)b.onclick=fn;};
    bind('[data-add-bank]',()=>edit(null));
    bind('[data-skip]',()=>{skipped.add(bank);draw();});
    bind('[data-reset]',()=>{pairs.clear();skipped.clear();draw();});
  }
  draw();
}

function pendingCenter() {
  const guard=reviewGuard();
  const pending=state.transactions.map((t,index)=>({t,index})).filter(({t})=>isPendingPurchase(t)&&t.date<=today())
    .sort((a,b)=>a.t.date.localeCompare(b.t.date));
  const {root,close}=openTool('Pending purchases',`<p>${_escHtml(_currentAcct().name)} · Oldest first</p>
    ${pending.length?`<div class="tool-highlight"><span>${pending.length} pending</span><strong class="comparison-value">${fmt(pending.reduce((sum,{t})=>sum+bankMatchCents(t.amount),0)/100)}</strong></div>
    <p>Select a purchase to confirm its final amount. Check for a separate posted entry first.</p>`:'<p>All caught up. Purchases marked Pending in Add Entry will appear here until they post.</p>'}
    ${pending.map(({t,index})=>`<button class="notice-item" data-pending="${index}"><strong>${_escHtml(t.description||t.category)} · <b class="comparison-value">${fmt(t.amount)}</b></strong>
      <span>${_escHtml(t.date)}${t.date<=financeDay(today(),-7)?' · Check with your bank':''}</span></button>`).join('')}`);
  root.querySelectorAll('[data-pending]').forEach(b=>b.onclick=()=>{
    try {guard();}catch(e){_toast(e.message);return;}
    close();reviewEntry({index:Number(b.dataset.pending),guard});
  });
}

function reviewEntry({index,bank,guard,finish,statement}) {
  try{guard();}catch(err){_toast(err.message);return;}
  const prior=index==null?null:state.transactions[index];
  const type=prior?.type||(bank.cents<0?'expense':'income');
  const name=prior?.description || bank?.description || (prior?.category||'Bank entry');
  const date=bank?.date||prior.date;
  const amount=bank?Math.abs(bank.cents)/100:Number(prior.amount);
  const category=prior?.category||_guessCategory(name,type,null,currentAccountId)||'Other';
  const {root,close}=openTool(prior?'Confirm posted purchase':'Review new entry',`
    <p>${_escHtml(_currentAcct().name)} · ${type==='expense'?'Purchase':'Income'}</p>
    <div class="review-item"><strong>${_escHtml(name)}</strong>
    ${prior?toolRow('Pending · '+prior.date,fmt(prior.amount)):''}
    ${bank?toolRow('Bank · '+bank.date+' · '+bank.description,fmt(amount)):''}</div>
    <form class="review-form">
      <label>Final amount ($)<input class="form-input" name="amount" inputmode="decimal" type="number" required min=".01" step=".01" value="${amount}" ${bank?'readonly':''}></label>
      <label>Posted date<input class="form-input" name="date" type="date" required max="${today()}" value="${_escHtml(date)}" ${bank?'readonly':''}></label>
      ${prior?'':`<label>Category<select class="form-input" name="category">${[...new Set([category,...getCategories(),type==='income'?'Income':'Other'])].map(c=>`<option>${_escHtml(c)}</option>`).join('')}</select></label>`}
      <div class="review-impact" aria-live="polite"></div>
      <p>${prior?'Updates this purchase in place, including its date.':'Creates a separate posted entry. Use the regular transfer or bill tools for linked payments.'} Undo is available in Ledger.</p>
      <p role="alert" class="tool-warning"></p>
      <button class="btn-primary">${prior?'Update and mark posted':'Add posted entry'}</button>
    </form>`);
  const form=root.querySelector('form'), fields=form.elements;
  function preview() {
    const value=bankMatchCents(fields.amount.value);
    const duplicate=state.transactions.some((t,i)=>i!==index && t.type===type &&
      Math.abs(Date.parse(t.date)-Date.parse(fields.date.value))<=4*86400000 && bankMatchCents(t.amount)===value);
    const delta=(value-(prior?bankMatchCents(prior.amount):0))*(type==='expense'?-1:1)*(_isDebtAcct(_currentAcct())?-1:1);
    form.querySelector('.review-impact').innerHTML=value>0?toolRow(_isDebtAcct(_currentAcct())?'Change in amount owed':'Change in available balance',(delta<0?'−':'+')+fmt(Math.abs(delta)/100))+
      (duplicate?'<p class="tool-warning">Another entry has this amount within four days. Check for a duplicate before saving.</p>':''):'';
  }
  form.oninput=preview;preview();
  form.onsubmit=async e=>{
    e.preventDefault();
    const submit=form.querySelector('button');
    if(submit.disabled)return;
    submit.disabled=true;
    try {
      guard();
      const cents=bankMatchCents(fields.amount.value), date=fields.date.value;
      if(!(cents>0)||!bankMatchDate(date)||date>today())throw Error('Check the amount and posting date.');
      const update={date,amount:cents/100,status:'posted'};
      if(prior && !isPendingPurchase(prior))throw Error('This purchase is no longer pending.');
      const entry=prior?null:{...update,type,description:name,category:fields.category.value,account:currentAccountId,ts:Date.now()};
      changeLedgerWithUndo(prior?'Purchase posted':'Statement entry added',()=>{
        if(prior)Object.assign(state.transactions[index],update);
        else state.transactions.push(entry);
      });
    } catch(err){form.querySelector('[role=alert]').textContent=err.message;submit.disabled=false;return;}
    close();
    if(finish)finish();
    await autoUpdateWeeklyPlan();refreshLedgerUndoStorage();
    haptic([10]);render();
    if(statement)showReconcileModal({statement});
    else _toast('Saved to Ledger. Undo is available there.');
  };
}

// Optional plans live with account-scoped preferences. They never move money or edit limits.
function planningPrefs() {
  const plans=loadSettings().planningTools;
  return (Array.isArray(plans)&&plans.find(p=>p.account===currentAccountId)) || {account:currentAccountId};
}
function savePlanningPrefs(patch) {
  const settings=loadSettings(), old=settings.planningTools;
  const others=Array.isArray(old)?old.filter(p=>p.account!==currentAccountId):[];
  settings.planningTools=others.concat({...planningPrefs(),...patch});
  saveSettings(settings);
  if(JSON.stringify(JSON.parse(localStorage.getItem(SETTINGS_KEY)||'{}').planningTools)!==JSON.stringify(settings.planningTools)) {
    _settingsCache=null;_toast('Could not save preferences. Check your device storage.');return false;
  }
  haptic([10]);return true;
}
function weekReport(data,date) {
  const dow=new Date(date+'T12:00:00Z').getUTCDay()||7;
  const start=financeDay(date,1-dow), next=financeDay(start,7);
  const rows=offset=>{
    const from=financeDay(start,offset), to=financeDay(date,offset);
    return data.transactions.filter(t=>t.date>=from && t.date<=to);
  };
  const current=rows(0), previous=rows(-7);
  const balance=accountBalanceSummary(data.transactions,data.startingBalance,date);
  if(!balance.valid)return null;
  const weeks=monthWindow(new Date(date+'T00:00:00'),new Date(start+'T00:00:00')).weeksLeft;
  const reserve=weeklyBillsReserve(data.plan,data.bills.map(b=>({...b})),date.slice(0,7));
  const ceiling=dynamicSpendingLimit(balance.available,Number(data.plan.stop_at)||0,reserve,weeks);
  const summary=weeklySpendingSummary(ceiling,discretionarySpend(current),data.plan.smart_target_weekly);
  const categories=rows=>{
    const sums=new Map();
    for(const t of rows)if(t.type==='expense' && !isExcludedFromSpend(t) && !t._xfer) {
      const key=t.category||'Other';sums.set(key,(sums.get(key)||0)+bankMatchCents(t.amount));
    }
    return sums;
  };
  const prior=categories(previous);
  const biggest=[...categories(current)].sort((a,b)=>b[1]-a[1])[0];
  const days=forecastDays(data,date,15);
  const bills=days.filter(d=>d.date>=next && d.date<financeDay(next,7))
    .flatMap(d=>d.items).filter(i=>i.kind==='bill' && i.cents<0).reduce((sum,i)=>sum-i.cents,0);
  return {summary,start,next,bills:days.length?bills:null,biggest,prior:prior.get(biggest?.[0]),previous:discretionarySpend(previous)};
}
function recoveryChoices(over,date,next) {
  const end=_monthEndDate(date.slice(0,7));
  const monthDays=Number(end.slice(-2))-Number(date.slice(-2));
  const choices=[];
  const total=bankMatchCents(over);
  if(!(total>0))return choices;
  const add=(name,start,count)=>choices.push({name,start,end:financeDay(start,count-1),total,daily:Math.ceil(total/count)});
  add('Next week',next,7);
  if(monthDays)add('Rest of this month',financeDay(date,1),monthDays);
  return choices;
}
function weeklyReview(recovery=false) {
  const date=today(), data=financeData();
  if(_isDebtAcct(data.account))return _toast('Open a cash account to review its spending plan.');
  const report=weekReport(data,date);
  if(!report)return _toast('Check your Ledger amounts and dates before opening this report.');
  const {summary,start,next,bills,biggest,prior,previous}=report;
  const over=bankMatchCents(summary.over)/100;
  const options=recoveryChoices(over,date,next);
  const saved=planningPrefs().recovery;
  const active=saved?.end>=date?saved:null;
  const tip=over && biggest?`Start with ${biggest[0]}, your largest category. Cutting spending by ${fmt(options[0].daily/100)} a day next week would offset this overage.`:
    bills>0?'Review upcoming bills before committing any unused budget.':
    biggest?'Review '+biggest[0]+' first if you want to trim spending.':'Log everyday purchases to see your largest category.';
  const {root,close}=openTool(recovery?'Recovery plan':'Weekly check-in',`
    <p>${_escHtml(data.account.name)} · ${financeLabel(start)} – ${financeLabel(date)} · Saved budget</p>
    <div class="tool-highlight ${over?'review-over':''}"><span>${over?'Over limit':'Left this week'}</span><strong class="comparison-value">${fmt(over||summary.left)}</strong></div>
    ${toolRow('Spending',fmt(summary.spent)+' of '+fmt(summary.limit))}
    ${!recovery?`<div class="record-goal ${over?'review-over':''}"><progress aria-label="Weekly spending" max="${summary.limit||1}" value="${summary.spent}"></progress></div>
      ${toolRow('Last week through this day',fmt(previous))}
      ${biggest?toolRow('Largest category · '+biggest[0],fmt(biggest[1]/100)):''}
      ${prior?toolRow(biggest[0]+' vs. same days last week',prior===biggest[1]?'Unchanged':fmt(Math.abs(biggest[1]-prior)/100)+(prior>biggest[1]?' less':' more')):''}
      ${toolRow('Next week’s scheduled bills',bills===null?'Check Ledger':fmt(bills/100))}
      <p class="${over?'comparison-value':''}">${_escHtml(tip)}</p>
      <button class="overview-link" data-recover>${active?'View recovery plan':over?'Choose a recovery plan':'Review weekly budget'} →</button>`:
      `${active?`<div class="review-item"><strong>Current plan · ${financeLabel(active.start)} – ${financeLabel(active.end)}</strong>
        ${toolRow('Aim to spend less each day',fmt(active.daily/100))}<button class="overview-link" data-stop>End plan</button></div>`:''}
      <p>${over?'Choose a daily reduction to offset this overage. Amounts round up to the nearest cent. Saving replaces the previous reminder.':'You’re within your weekly limit. Recovery options appear when you go over.'} Your actual limits and balances stay unchanged.</p>
      ${options.map((item,i)=>`<button class="notice-item" data-recovery="${i}"><strong>${item.name}</strong>
        <span class="comparison-value">Spend ${fmt(item.daily/100)} less per day · ${financeLabel(item.start)} – ${financeLabel(item.end)}</span></button>`).join('')}
      <button class="overview-link" data-keep>Leave plan unchanged</button>`}`);
  if(!recovery) {
    root.querySelector('[data-recover]').onclick=()=>{close();if(over||active)weeklyReview(true);else showTab('weekly');};
    if(summary.limit>0&&!over&&summary.spent>0)root.querySelector('.record-goal').classList.add('on-track');
    return;
  }
  const save=plan=>{
    if(!savePlanningPrefs({recovery:plan}))return;
    close();attachReviews();_toast(plan?'Recovery reminder saved.':'Recovery reminder ended.');
  };
  root.querySelectorAll('[data-recovery]').forEach(b=>b.onclick=()=>save(options[b.dataset.recovery]));
  const stop=root.querySelector('[data-stop]');
  if(stop)stop.onclick=()=>save(null);
  root.querySelector('[data-keep]').onclick=close;
}

function reviewNotices(date,plan) {
  const notes=[];
  if(new Date(date+'T12:00:00Z').getUTCDay()===0)
    notes.push({title:'Your Sunday check-in',body:'Review this week’s spending and next week’s bills.',action:'week'});
  if(plan?.end>=date)notes.push({title:'Recovery plan',body:`Aim to spend ${fmt(plan.daily/100)} less each day · ${financeLabel(plan.start)} – ${financeLabel(plan.end)}`,action:'recovery'});
  return notes;
}

function unmatchedTransfers(rows,otherRows) {
  // Transfers are recorded as an expense and an income one millisecond apart.
  const key=(t,source)=>JSON.stringify([t.date,bankMatchCents(t.amount),source,t.type==='expense'?t.ts:Number(t.ts)-1]);
  const available=new Map();
  for(const t of otherRows)if(t._xfer && t.ts!=null) {
    const k=key(t,t.type==='expense');available.set(k,(available.get(k)||0)+1);
  }
  return rows.filter(t=>{
    if(!t._xfer)return false;
    const k=key(t,t.type!=='expense');
    if(t.ts==null || !available.get(k))return true;
    available.set(k,available.get(k)-1);return false;
  });
}
function healthCenter() {
  const data=financeData(), date=today(), rows=data.transactions;
  const age=daysSinceBackup(), last=loadSettings().lastBackupDate;
  const duplicates=_findDuplicateGroups().filter(group=>{
    const dates=group.map(t=>t.date).filter(bankMatchDate).sort();
    return dates.some((d,i)=>i>0 && Date.parse(d)-Date.parse(dates[i-1])<=3*86400000);
  });
  const stale=rows.filter(t=>isPendingPurchase(t)&&t.date<=financeDay(date,-7));
  const invalid=rows.filter(t=>!bankMatchDate(t.date)||!(bankMatchCents(t.amount)>0)||!['expense','income'].includes(t.type));
  let transfers;
  try {transfers=unmatchedTransfers(rows,state.accounts.filter(a=>a.id!==currentAccountId).flatMap(a=>_acctData(a.id).transactions||[]));}
  catch {transfers=null;}
  const recurring=suggestedSubscriptions(rows,date).filter(t=>t.increase);
  const checkpoint=state.reconciliation;
  const changed=checkpoint && (checkpoint.stamp!==bankLedgerStamp(rows,data.startingBalance,checkpoint.asOf) ||
    (checkpoint.balanceBasis==='available' && checkpoint.pendingStamp!==bankPendingStamp(rows,checkpoint.asOf)));
  const link=(key,title,detail)=>`<button class="notice-item" data-health="${key}"><strong>${_escHtml(title)}</strong><span class="comparison-value">${_escHtml(detail)}</span></button>`;
  const {root,close}=openTool('Data health',`<p>${_escHtml(data.account.name)} · Local checks. Review suggestions before making changes.</p>
    ${link('backup','Last backup · all accounts',age===null?'No backup recorded':last+' · '+(age?age+' days ago':'Today'))}
    ${link('bank',invalid.length?'Check recorded amounts or dates':changed?'Balance history changed':'Bank comparison',bankMatchStatus())}
    ${link('duplicates','Potential duplicates',duplicates.length+' groups within three days · Review all repeated amounts and merchants')}
    ${link('pending','Pending for at least a week',stale.length+' purchases to verify')}
    ${link('subscriptions','Possible recurring price increases',recurring.length+' merchants to review')}
    ${link('transfer','Unpaired transfers',transfers?transfers.length+' missing a matching time, date or amount':'Could not read every account')}
    ${(transfers||[]).slice(0,20).map((t,i)=>link('row'+i,t.description||'Transfer',t.date+' · '+fmt(t.amount))).join('')}
    ${invalid.length?link('invalid','Review Ledger',invalid.length+' entries with unusual amounts, types or dates'):''}
    <p>Older or imported transfers may lack matching timestamps. Compare both accounts before editing either side. Bank checks use your last saved comparison.</p>`);
  const actions={backup:()=>{_dataToolsView='backup';showTab('import');},bank:showReconcileModal,
    duplicates:showDuplicatesModal,pending:pendingCenter,subscriptions:subscriptionReport,
    invalid:()=>openReviewLedger(''),transfer:()=>openReviewLedger('')};
  (transfers||[]).slice(0,20).forEach((t,i)=>actions['row'+i]=()=>openReviewLedger(t.description||'',t.date));
  root.querySelectorAll('[data-health]').forEach(b=>b.onclick=()=>{close();actions[b.dataset.health]();});
}
function openReviewLedger(term,date='') {
  ledgerFilter=term;ledgerDateFrom=ledgerDateTo=date;ledgerCatFilter='';
  ledgerTypeFilter=ledgerStatusFilter='all';ledgerView='transactions';ledgerAllAccounts=false;showTab('ledger');
}

// Scenario estimates are copies. Use 28 completed calendar days, including zero-spend days.
function spendingBaseline(rows,date) {
  const first=financeDay(date,-28);
  const everyday=t=>!t._xfer && !t.recurring && !t._recurringSourceId && !t._bankAdjustment && !isExcludedFromSpend(t);
  const sample=rows.filter(t=>t.date>=first && t.date<date && everyday(t));
  const daily=Math.round(bankMatchCents(discretionarySpend(sample))/28);
  const scheduled=new Map();
  for(const t of rows)if(t.date>date && t.type==='expense' && everyday(t))
    scheduled.set(t.date,(scheduled.get(t.date)||0)+bankMatchCents(t.amount));
  return {daily,scheduled};
}
function scenarioDays(days,baseline,mode) {
  const daily=Math.round(baseline.daily*({typical:1,cautious:1.25,light:.75}[mode]||0));
  let extra=0;
  return days.map((d,i)=>{
    const spend=i?Math.max(0,daily-(baseline.scheduled.get(d.date)||0)):0;
    extra+=spend;
    const items=spend?[...d.items,{kind:'estimate',label:'Estimated everyday spending',cents:-spend}]:d.items;
    return {...d,items,balance:(bankMatchCents(d.balance)-extra)/100};
  });
}
function scenarioSelect(baseline) {
  return `<label class="forecast-mode">Spending estimate
    <select class="form-input" aria-label="Spending estimate">
      <option value="scheduled">Scheduled only</option>
      <option value="typical">Typical · 28-day average</option>
      <option value="cautious">Conservative · 25% more</option>
      <option value="light">Optimistic · 25% less</option>
    </select></label>
    <p class="baseline-hint comparison-value" hidden>Typical daily spend is ${fmt(baseline.daily/100)} over 28 days, including days without entries. Estimates start tomorrow and count recorded everyday purchases toward that day’s estimate.</p>`;
}
function purchaseLow(days,start,cents,repeat) {
  if(!days.length || start<0)return null;
  let cost=0, low=Infinity;
  days.forEach((day,i)=>{
    if(i===start || (repeat && i>start && day.date.endsWith('-01')))cost+=cents;
    low=Math.min(low,bankMatchCents(day.balance)-cost);
  });
  return low;
}
function purchaseDetails(days,amount,repeat,math) {
  if(!days.length)return '';
  const cents=bankMatchCents(amount);
  const payday=days.findIndex((d,i)=>i>0 && d.items.some(t=>t.kind==='income' && t.projected && t.cents>0));
  const low=purchaseLow(days,0,cents,repeat);
  const comparison=payday<0?'':toolRow('Wait until '+financeLabel(days[payday].date),fmt(purchaseLow(days,payday,cents,repeat)/100));
  const goalRows=state.goals.map(g=>{
    const gap=bankMatchCents(goalTargetAmount(g)-goalSavedAmount(g));
    if(!(gap>0))return '';
    const room=Math.max(0,bankMatchCents(math.balance-math.stopAt-math.bills));
    const before=Math.min(gap,room),after=Math.min(gap,Math.max(0,room-cents));
    return toolRow(g.name||'Goal',fmt(before/100)+' → '+fmt(after/100));
  }).join('');
  return `<details class="tool-list"><summary>Buy now or wait?${goalRows?' · Savings goals':''}</summary>
    <p>Lowest balance over the same 90 days, including the time before purchase.</p>
    ${toolRow('Buy today',fmt(low/100))}${comparison||'<p>No scheduled paycheck in the next 90 days.</p>'}
    ${goalRows?'<p>What you could put toward each goal today, separately, before and after this purchase. Saved amounts stay unchanged.</p>'+goalRows:''}</details>`;
}
function wishlistPanel(root,math,preview,input,repeat,getDays) {
  const panel=root.querySelector('#wish-panel'), selected=new Set();
  const name=panel.querySelector('input'), rows=panel.querySelector('.wish-items');
  const items=()=>planningPrefs().wishlist||[];
  function draw() {
    const days=getDays();
    let total=0;
    rows.innerHTML=items().map((item,i)=>{
      const after=preview(item.cents/100);
      const trial=after&&days.length?trialAssessment(item.cents/100,after,math,days,item.repeat):null;
      const timing=!trial?'Check forecast':trial.shortfall?(trial.wait>0?'Estimate · '+financeLabel(days[trial.wait].date):'No qualifying deposit in 30 days'):
        trial.level==='success'?'Within plan today':'Check daily or weekly limit';
      if(selected.has(i))total+=item.cents;
      return `<div class="wish-row"><label class="sub-row"><input type="checkbox" data-wish="${i}" ${selected.has(i)?'checked':''}>
        <span>${_escHtml(item.name)}<small>${timing}</small></span>
        <span class="comparison-value">${fmt(item.cents/100)}${item.repeat?'/mo':''}</span></label>
        <button class="overview-link" aria-label="Remove ${_escHtml(item.name)}" data-forget="${i}">×</button></div>`;
    }).join('') || '<p>Save a purchase to compare it later. No Ledger entries are created.</p>';
    const selectedRows=items().filter((_,i)=>selected.has(i));
    const mixed=new Set(selectedRows.map(r=>r.repeat)).size>1;
    rows.innerHTML+=selected.size?`<button class="btn-secondary comparison-value" data-combine ${mixed?'disabled':''}>Preview ${selected.size} · ${fmt(total/100)}</button>
      ${mixed?'<p>Group monthly purchases separately from one-time purchases.</p>':''}`:'';
    rows.querySelectorAll('[data-wish]').forEach(b=>b.onchange=()=>{
      const i=Number(b.dataset.wish);if(b.checked)selected.add(i);else selected.delete(i);draw();
      rows.querySelectorAll('[data-wish]')[i]?.focus({preventScroll:true});
    });
    rows.querySelectorAll('[data-forget]').forEach(b=>b.onclick=()=>{
      if(savePlanningPrefs({wishlist:items().filter((_,i)=>i!==Number(b.dataset.forget))})){selected.clear();draw();}
    });
    const combine=rows.querySelector('[data-combine]');
    if(combine)combine.onclick=()=>{
      input.value=(total/100).toFixed(2);repeat.checked=selectedRows[0].repeat;
      input.dispatchEvent(new Event('input'));panel.open=false;root.querySelector('#trial-summary').scrollIntoView({block:'nearest'});
    };
  }
  panel.querySelector('[data-save-wish]').onclick=()=>{
    const cents=bankMatchCents(input.value);
    if(!input.validity.valid || !(cents>0))return _toast('Enter an amount above first.');
    const entry={name:name.value.trim()||'Purchase',cents,repeat:repeat.checked};
    if(savePlanningPrefs({wishlist:items().concat(entry)})){name.value='';draw();}
  };
  panel.ontoggle=()=>{if(panel.open)draw();};
  return draw;
}

function accountAlerts() {
  const data=financeData(), date=today();
  const extra=_isDebtAcct(data.account)||isSimpleMode()?[]:reviewNotices(date,planningPrefs().recovery);
  return extra.concat(financeAlerts(data,state.reconciliation,date));
}

const displayedBalances=new Map();
function animateAccountBalance(el,id,balance) {
  if(!el||!Number.isFinite(balance))return;
  const previous=displayedBalances.get(id);
  displayedBalances.set(id,balance);
  if(previous==null || previous===balance || _reduceMotion() || _amountsHidden())return;
  _countUp(el,previous,balance,fmt,330);
}
function attachReviews() {
  const bind=(id,fn)=>{const b=document.getElementById(id);if(b)b.onclick=fn;return b;};
  bind('ledger-pending',pendingCenter);
  bind('ins-health',healthCenter);
  bind('week-check',()=>weeklyReview());
  const recover=bind('week-recovery',()=>weeklyReview(true));
  if(recover) {
    const plan=planningPrefs().recovery;
    recover.textContent='Recovery plan';
    if(plan?.end>=today())recover.innerHTML+=' <span class="comparison-value">· '+fmt(plan.daily/100)+'/day less</span>';
  }
  const balance=document.querySelector('#overview-match-bank .overview-balance-amount');
  if(balance)animateAccountBalance(balance,currentAccountId,Number(balance.dataset.balance));
}
function mobileLedgerEditor(index) {
  const guard=reviewGuard();
  const {root,close}=openTool('Edit transaction',`<div class="ledger-sheet">${ledgerEditFields(index)}</div>`);
  const edit=root.querySelector('.ledger-sheet');
  edit.querySelector('.ie-heading').remove();
  edit.querySelector('.ie-cancel').onclick=close;
  edit.querySelector('.ie-save').onclick=async e=>{
    const save=e.currentTarget;
    save.disabled=true;
    try {
      guard();
      await saveLedgerEdit(index,edit);
      close();haptic([10]);rerenderKeepScroll();_toast('Transaction updated.');
    }catch(error){save.disabled=false;_toast(error.message,5000);}
  };
}
