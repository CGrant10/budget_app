'use strict';

// Read-only planning and comparison tools. Financial records stay in app.js.
function statementRows(text, reverseSign = false) {
  const [header,...lines] = text.replace(/^\uFEFF/,'').trim().split(/\r?\n/);
  const headers = parseCSVLine(header).map(x => x.toLowerCase().replace(/[^a-z]/g,''));
  const col = (...keys) => keys.map(k=>headers.indexOf(k)).find(i=>i>=0);
  const when = col('posteddate','postingdate','postdate','date','transactiondate');
  const desc = col('description','merchant','payee','name','memo','details');
  const value = col('amount','transactionamount'), debit = col('debit','withdrawal'), credit = col('credit','deposit');
  const type = col('type','transactiontype'), status=col('status','transactionstatus');
  if (when == null || (value == null && (debit == null || credit == null))) throw Error('Use Date and Amount or separate Debit and Credit columns.');
  const money = s => {
    const raw = s.replace(/^\((.+)\)$/,'-$1').replace(/^(-?)\$/, '$1');
    return /^[-+]?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(raw) ? bankMatchCents(raw.replaceAll(',','')) : null;
  };
  const entries = [];
  lines.forEach((line,i)=>{
    if (!line.trim()) return;
    const cells = parseCSVLine(line);
    if (/pending|processing/i.test(cells[status]||'')) throw Error(`Line ${i+2} is pending. Use a bank export of posted entries only.`);
    const date = /^\d{4}-\d\d-\d\d$|^\d\d?[/-]\d\d?[/-]\d{2,4}$/.test(cells[when]) && parseExcelDate(cells[when]);
    let cents;
    if (value != null) {
      cents = money(cells[value] || '');
      if (cents != null) {
        const kind = cells[type]?.toLowerCase();
        if (['expense','debit','withdrawal'].includes(kind)) cents = -Math.abs(cents);
        else if (['income','credit','deposit'].includes(kind)) cents = Math.abs(cents);
        else if (reverseSign) cents *= -1;
      }
    } else {
      const out = money(cells[debit] || '0'), incoming = money(cells[credit] || '0');
      cents = out == null || incoming == null || (out && incoming) ? null : Math.abs(incoming)-Math.abs(out);
    }
    if (cells.length !== headers.length || !date || !bankMatchDate(date) || !cents || (line.match(/"/g)||[]).length%2)
      throw Error(`Check line ${i+2}. Use a valid date, one nonzero amount and one line per entry.`);
    entries.push({date,description:cells[desc] || '', cents});
  });
  if (!entries.length) throw Error('No statement transactions found.');
  return entries.sort((a,b)=>a.date.localeCompare(b.date));
}

// Consume exact matches once. Equal amounts alone are insufficient proof.
function compareStatement(entries, transactions, start, end) {
  const ledger = bankMatchRows(transactions,end).filter(r=>r.transaction.date>=start).map(({transaction:t,cents,index})=>
    ({index,date:t.date,description:t.description||'',cents:t.type==='expense' ? -cents : cents}));
  const key = r => JSON.stringify([r.cents,r.date,r.description.trim().toLowerCase()]);
  const buckets = new Map();
  for (const row of ledger) {
    if (!buckets.has(key(row))) buckets.set(key(row),[]);
    buckets.get(key(row)).push(row);
  }
  const used = new Set(), remaining = [];
  for (const row of entries) {
    if (row.date < start || row.date > end) continue;
    const exact = row.description.trim() && buckets.get(key(row))?.pop();
    if (exact) used.add(exact);
    else remaining.push(row);
  }
  const ledgerOnly = ledger.filter(row=>!used.has(row));
  const amounts = new Set(ledgerOnly.map(r=>r.cents));
  const sum=rows=>rows.reduce((total,row)=>total+row.cents,0);
  const difference=sum(remaining)-sum(ledgerOnly);
  if(!Number.isSafeInteger(difference)) throw Error('The statement total is too large to compare accurately.');
  return {exact:used.size, difference, ledgerOnly,remaining, bankOnly:remaining.filter(r=>!amounts.has(r.cents)),
    review:remaining.filter(r=>amounts.has(r.cents))};
}

function attachStatementReview(overlay, transactions, debt, resume, finish) {
  const input = overlay.querySelector('#statement-file'), output = overlay.querySelector('#statement-result');
  const reverse = overlay.querySelector('#statement-reverse');
  const from = overlay.querySelector('#statement-from'), to = overlay.querySelector('#statement-to');
  let csv = '', carry=resume;
  const guard=reviewGuard();
  function compare(reset) {
    if (!csv) return;
    try {
      const rows = statementRows(csv,reverse.checked);
      rows.forEach((r,i)=>r.line=i);
      if (reset) { from.value=rows[0].date; to.value=rows.at(-1).date; }
      if (!from.value || !to.value || from.value>to.value) throw Error('Check your statement dates.');
      const report = compareStatement(rows, transactions, from.value,to.value);
      const list = (title,items) => !items.length ? '' : `<details class="tool-list" open><summary>${title} · ${items.length}</summary>
        ${items.slice(0,100).map(r=>toolRow(`${r.date} · ${r.description || 'No description'}`,(r.cents<0?'−':'+')+fmt(Math.abs(r.cents)/100))).join('')}
        ${items.length>100 ? '<p>Showing the first 100. Narrow the dates to see more.</p>' : ''}</details>`;
      const delta=report.difference*(debt?-1:1);
      output.innerHTML = `<div class="tool-highlight"><span>Posted activity<br>Bank − Ledger${debt?' · owed':''}</span>
        <strong class="comparison-value">${delta<0?'−':delta>0?'+':''}${fmt(Math.abs(delta)/100)}</strong></div>
        <p>${report.exact} exact matches by date, signed amount and description. This difference covers activity in the selected dates only. Check opening balances and pending purchases separately.</p>
        <div class="guided-review"></div>`;
      guideStatement(output.querySelector('.guided-review'),report,transactions,guard,finish,
        {csv,from:from.value,to:to.value,reverse:reverse.checked,carry},list);
      carry=null;
    } catch(e) { output.textContent=e.message; }
  }
  input.onchange = async () => {
    csv=''; output.textContent='';
    const file=input.files[0];
    if (!file) return;
    if (file.size > 3000000) { output.textContent='Choose a CSV under 3 MB.'; return; }
    try {
      const data=await file.text();
      if (input.files[0]!==file) return;
      if (!data.trim()) throw Error();
      csv=data; compare(true);
    } catch { output.textContent='Could not read this file. Try a UTF-8 CSV.'; }
  };
  for (const el of [reverse,from,to]) el.onchange=()=>compare(false);
  if(resume) {
    csv=resume.csv;from.value=resume.from;to.value=resume.to;reverse.checked=resume.reverse;
    input.closest('details').open=true;
    compare(false);
    requestAnimationFrame(()=>output.scrollIntoView({block:'nearest'}));
  }
}

function bankInvestigation(transactions, checkpoint, asOf, result, basis, debt) {
  if (!bankMatchDate(asOf)) return '';
  const last = checkpoint && !checkpoint.reviewOnly && bankMatchDate(checkpoint.asOf) && checkpoint.asOf<=asOf ? checkpoint.asOf : null;
  const rows=transactions.filter(t=>t.date<=asOf && bankMatchDate(t.date) && ['income','expense'].includes(t.type));
  // Match the saved identities, including repeated amounts and same-day edits.
  const matched=last && Array.isArray(checkpoint.matched) ? bankMatchSelection(rows,checkpoint) : null;
  const changes=matched ? rows.filter((t,i)=>!isPendingPurchase(t) && !matched.has(i)) : [];
  const removed=matched ? checkpoint.matched.length-matched.size : 0;
  const delta=bankMatchCents(result?.difference);
  const note=matched ? `<details class="tool-list"><summary>Since ${last} · ${changes.length} new or changed posted</summary>
    ${removed?`<p>${removed} previously matched entries changed or disappeared. Check edits and deletions.</p>`:''}
    ${changes.sort((a,b)=>b.date.localeCompare(a.date)).slice(0,30).map(t=>toolRow(t.date+' · '+(t.description||t.category||'Entry'),(t.type==='expense'?'−':'+')+fmt(t.amount))).join('')}
    ${changes.length>30?'<p>Showing the 30 most recent changes.</p>':''}
    <p>Compares posted entries through ${asOf} with your last full match. Check pending purchases separately.</p></details>` : '';
  if (!delta) return note;
  const suspects=rows.filter(t=>{
    const effect=bankMatchCents(t.amount)*(t.type==='income'?1:-1)*(debt?-1:1);
    return isPendingPurchase(t) && basis==='posted' ? effect===delta : -effect===delta;
  }).sort((a,b)=>b.date.localeCompare(a.date));
  const direction=(delta>0)!==debt ? 'income' : 'an expense';
  return note+`<p>Look for ${direction} of <strong class="comparison-value">${fmt(Math.abs(delta)/100)}</strong> missing from Ledger, or check for an extra entry in the opposite direction.</p>`+
    (suspects.length ? `<details class="tool-list"><summary>Check ${suspects.length} entries of this size</summary>${suspects.slice(0,20).map(t=>toolRow(t.description || t.category || 'Entry',t.date+(isPendingPurchase(t)?' · pending':''))).join('')}<p>Amount matches are clues only. Verify against your statement.</p></details>` : '');
}

function toolRow(label,value) {
  return `<div class="tool-row"><span>${_escHtml(label)}</span><strong class="comparison-value">${_escHtml(value)}</strong></div>`;
}


function openTool(title, content) {
  document.querySelectorAll('.app-toast').forEach(t=>t.remove());
  const overlay=document.createElement('div');
  overlay.className='tool-overlay';
  overlay.innerHTML=`<section class="tool-panel" role="dialog" aria-labelledby="tool-title">
    <header><h2 id="tool-title">${_escHtml(title)}</h2><button type="button" class="overview-link" data-close>Close</button></header>
    <div class="tool-content">${content}</div></section>`;
  document.body.appendChild(overlay);
  const viewport=window.visualViewport;
  function fit() {
    overlay.style.height=(viewport?.height || window.innerHeight)+'px';
    overlay.style.top=(viewport?.offsetTop || 0)+'px';
  }
  fit();
  viewport?.addEventListener('resize',fit);
  viewport?.addEventListener('scroll',fit);
  const close = ()=>{
    viewport?.removeEventListener('resize',fit);
    viewport?.removeEventListener('scroll',fit);
    overlay.remove(); release();
  };
  const release=manageModalFocus(overlay, overlay.querySelector('[data-close]'), close);
  overlay.querySelector('[data-close]').onclick=close;
  overlay.onclick=e=>{if(e.target===overlay) close();};
  return {root:overlay,close};
}

function previewPurchase(amount, math, data, asOf, monday) {
  const transactions=amount ? [...data.transactions,{type:'expense',amount,date:asOf}] : data.transactions;
  const balance=accountBalanceSummary(transactions,data.startingBalance,asOf);
  if (!balance.valid) return null;
  const daySpent=discretionarySpend(transactions.filter(t=>t.date===asOf));
  const weekSpent=discretionarySpend(transactions.filter(t=>t.date>=monday && t.date<=asOf));
  const allowance=n=>dynamicSpendingLimit(balance.available,math.stopAt,math.bills,n);
  const weeklySummary=weeklySpendingSummary(allowance(math.weeks),weekSpent,data.plan.smart_target_weekly);
  const [day,week]=dashboardLimitStats({daySpent,weekSpent,dailyLimit:allowance(math.days),weeklySummary});
  const payday=calculatePaydayForecast({...data,transactions},asOf);
  return {balance:balance.available,day,week,payday:payday?.status==='ready' ? payday : null};
}

function showPurchasePreview(math) {
  const data={account:_currentAcct(),transactions:state.transactions,bills:state.bills,plan:state.weekly_plan||{},startingBalance:state.startingBalance};
  const asOf=today();
  // The slider needs this week's entries and upcoming activity, not a
  // full Ledger scan per input. Carry earlier activity into the opening.
  const opening=accountBalanceSummary(data.transactions,data.startingBalance,financeDay(math.monday,-1));
  const windowData=opening.valid ? {...data,startingBalance:opening.available,
    transactions:data.transactions.filter(t=>t.date>=math.monday)} : data;
  const preview=amount=>previewPurchase(amount,math,windowData,asOf,math.monday);
  const before=preview(0), scheduled=forecastDays(data,asOf,90), baseline=spendingBaseline(data.transactions,asOf);
  let days=scheduled;
  const ceiling=Math.min(5000,Math.max(200,Math.ceil((before?.week.limit||0)*2/100)*100));
  const {root,close}=openTool('Can I afford it?',`<label for="trial-amount">Purchase today ($)</label>
    <input class="form-input" type="number" min="0.01" step="0.01" inputmode="decimal" id="trial-amount" placeholder="0.00">
    <input type="range" id="trial-slider" aria-label="Purchase amount in dollars" min="0" max="${ceiling}" step="1" value="0">
    <label class="projection-toggle"><input type="checkbox" id="trial-repeat"> Repeat monthly</label>
    ${scenarioSelect(baseline)}
    <div id="trial-summary" aria-live="polite"></div>
    <details class="tool-list" id="wish-panel"><summary>Wishlist · compare purchases</summary>
      <div class="review-actions"><input aria-label="Purchase name" class="form-input" placeholder="Purchase name" maxlength="80">
        <button type="button" class="overview-link" data-save-wish>Save amount</button></div>
      <div class="wish-items"></div></details>
    <p>Preview only. Add Entry lets you review the purchase before saving.</p>
    <button class="btn-primary" id="trial-add" type="button" disabled>Continue to Add Entry</button>`);
  const input=root.querySelector('#trial-amount'), add=root.querySelector('#trial-add');
  const slider=root.querySelector('#trial-slider'), repeat=root.querySelector('#trial-repeat');
  function update() {
    const after=input.validity.valid && bankMatchCents(input.value)>0 ? preview(Number(input.value)) : null;
    add.disabled=!before || !after;
    const summary=root.querySelector('#trial-summary');
    const detailsOpen=!!summary.querySelector('details[open]');
    if (!before) { summary.textContent='Review invalid Ledger amounts or dates before previewing.'; return; }
    const row=(name,fn)=>`<div><span>${name}</span><strong class="comparison-value">${fn(before)}</strong><strong class="comparison-value">${after ? fn(after) : '—'}</strong></div>`;
    summary.innerHTML=`<div class="trial-grid"><div><span></span><span>Now</span><span>After</span></div>
      ${row('Balance',r=>fmt(r.balance))}${row('Daily allowance',r=>fmt(r.day.limit))}
      ${row('This week',r=>r.week.over ? fmt(r.week.over)+' over' : fmt(r.week.left)+' left')}
      ${before.payday ? row('Until payday',r=>r.payday.gap ? fmt(r.payday.gap)+' short' : fmt(r.payday.allowance)) : ''}</div>
      ${!input.validity.valid ? '<p>Enter a positive amount with up to two decimal places.</p>' : ''}
      ${after?trialStatus(Number(input.value),before,after,math,days,repeat.checked)+purchaseDetails(days,Number(input.value),repeat.checked,math):''}
      ${!before.payday ? '<p>Set a future paycheck in Accounts for a payday estimate.</p>' : ''}`;
    if(detailsOpen && summary.querySelector('details'))summary.querySelector('details').open=true;
  }
  input.oninput=()=>{
    slider.max=Math.max(ceiling,Math.ceil(Number(input.value)||0));slider.value=input.value||0;update();
  };
  slider.oninput=()=>{input.value=slider.value==='0'?'':slider.value;update();};
  const mode=root.querySelector('.forecast-mode select');
  const refreshWishlist=wishlistPanel(root,math,preview,input,repeat,()=>days);
  mode.onchange=()=>{
    days=scenarioDays(scheduled,baseline,mode.value);
    root.querySelector('.baseline-hint').hidden=mode.value==='scheduled';
    if(root.querySelector('#wish-panel').open)refreshWishlist();
    update();
  };
  repeat.onchange=update;
  update();
  add.onclick=()=>{
    close(); _quickAddType='expense'; showTab('add');
    const amount=document.getElementById('add-amount');
    amount.value=input.value; amount.dispatchEvent(new Event('input',{bubbles:true}));
    if(repeat.checked) {
      document.getElementById('add-options').open=true;
      const box=document.getElementById('add-recurring');
      box.checked=true;box.dispatchEvent(new Event('change',{bubbles:true}));
    }
  };
}

function parseQuickExpense(raw, asOf) {
  const match=raw.trim().match(/^\$?(\d+(?:\.\d{1,2})?)\s+(.+?)(?:\s+(today|yesterday))?$/i);
  if (!match || !(bankMatchCents(match[1])>0)) return null;
  const d=new Date(asOf+'T12:00:00');
  if (match[3]?.toLowerCase()==='yesterday') d.setDate(d.getDate()-1);
  return {amount:Number(match[1]),description:match[2].trim(),date:localDateStr(d)};
}

function entryHistory(accountId) {
  try {return _acctData(accountId).transactions||[];}
  catch {return [];}
}

function attachEntryTools() {
  const form=document.getElementById('entry-form');
  if(!form) return;
  const field=id=>form.querySelector('#add-'+id);
  const desc=field('desc'), amount=field('amount'), category=field('cat'), account=field('acct');
  const bar=form.querySelector('#entry-tools'), fill=bar.querySelector('#quick-fill'), recent=bar.querySelector('#entry-recent');
  function update() {
    bar.hidden=form.querySelector('[name="etype"]:checked')?.value!=='expense';
    desc.placeholder=bar.hidden ? 'Description' : 'Merchant or 24.50 gas yesterday';
    const parsed=parseQuickExpense(desc.value,today());
    fill.hidden=!parsed;
    if (parsed) fill.textContent=`Fill ${fmt(parsed.amount)} · ${parsed.date===today()?'Today':'Yesterday'}`;
    recent.hidden=!!desc.value || !!amount.value;
  }
  function populate(row) {
    if (!row) return;
    amount.value=row.amount; desc.value=row.description;
    if(row.date) field('date').value=row.date;
    if (!category._userTouched) {
      const guess=categoryRule(row.description,account.value) || row.category || _guessCategory(row.description,'expense',null,account.value) || 'Other';
      const listed=[...category.options].some(o=>o.value===guess);
      category.value=listed ? guess : '__custom__';
      field('cat-custom').style.display=listed ? 'none' : '';
      if (!listed) field('cat-custom').value=guess;
      if (row.category) category._userTouched=true;
    }
    amount.dispatchEvent(new Event('input',{bubbles:true}));
    update();
  }
  function shortcuts() {
    const favorites=accountShortcuts(account.value).filter(r=>r.favorite);
    const seen=new Set(favorites.map(r=>r.key));
    const choices=favorites.concat(entryHistory(account.value).filter(t=>t.type==='expense' && !t._xfer && !isExcludedFromSpend(t)
      && t.date<=today() && t.amount>0 && t.description && t.description!=='—')
      .sort((a,b)=>b.date.localeCompare(a.date)||(b.ts||0)-(a.ts||0))
      .filter(t=>{const key=String(t.description).trim().toLowerCase(); if(seen.has(key)) return false; seen.add(key); return true;}).slice(0,3));
    recent.innerHTML=choices.map((t,i)=>`<button type="button" data-recent="${i}">${t.favorite?"★ ":""}${_escHtml(t.description)} <span class="comparison-value">${fmt(t.amount)}</span></button>`).join('');
    recent.onclick=e=>{
      const choice=choices[e.target.closest('[data-recent]')?.dataset.recent];
      if(choice) populate({...choice,date:null});
    };
    update();
  }
  fill.onclick=()=>populate(parseQuickExpense(desc.value,today()));
  desc.addEventListener('keydown',e=>{
    if(e.key==='Enter' && !e.isComposing && !bar.hidden && !fill.hidden) {e.preventDefault();fill.click();}
  });
  form.addEventListener('input',update); form.addEventListener('change',update);
  account.addEventListener('change',shortcuts);
  form.addEventListener('history-updated',shortcuts);
  form.addEventListener('entry-saved',()=>{
    category._userTouched=false;
    shortcuts();
  });
  shortcuts();
}

function possibleDuplicate(history, entry) {
  const normal=s=>String(s||'').trim().toLowerCase();
  return history.find(t=>!t._xfer && t.type===entry.type && bankMatchCents(t.amount)===bankMatchCents(entry.amount)
    && normal(t.description)===normal(entry.description)
    && (t.date===entry.date || (t.category===entry.category && Date.now()-t.ts<120000)));
}


// Forecasts start with recorded entries, then layer scheduled events in cents.
// Keep the entire intervening period when paging forward to a later month.
function calendarMonth(data, month, asOf) {
  const start=month+'-01', end=_monthEndDate(month), current=asOf.slice(0,7);
  const events=new Map();
  const add=(date,label,cents,kind,projected=false)=>{
    if(!events.has(date)) events.set(date,[]);
    const list=events.get(date);
    // A scheduled occurrence already recorded under the same name, date
    // and amount consumes one matching row, never another scheduled event.
    const recorded=projected && list.find(row=>!row.projected && !row.paired && row.cents===cents &&
      String(row.label).trim().toLowerCase()===String(label).trim().toLowerCase());
    if (recorded) {recorded.paired=true;return;}
    list.push({label,cents,kind,projected});
  };
  const debt=['credit','loan'].includes(data.account?.type);
  const signed=debt ? -1 : 1;
  let balance=bankMatchCents(data.startingBalance ?? 0);
  if (balance===null) return null;
  for(const t of data.transactions) {
    if(!bankMatchDate(t.date)) return null;
    if(t.date>end) continue;
    const cents=bankMatchCents(t.amount);
    if(cents==null || cents<0 || !['expense','income'].includes(t.type)) return null;
    const amount=cents*(t.type==='income'?1:-1);
    // Earlier recorded activity needs no calendar rows or matching buckets.
    if(t.date<start && t.date<asOf) {balance+=signed*amount;continue;}
    add(t.date,t.description||t.category||'Recorded entry',amount,isBillTxn(t)?'bill':t.type);
  }
  const ps=data.account?.paySchedule;
  const paycheck=bankMatchCents(ps?.amount);
  if (!debt && ps?.enabled && paycheck>0 && bankMatchDate(ps.nextPayDate) && ps.nextPayDate>asOf) {
    for(let date=ps.nextPayDate; date<=end;) {
      add(date,ps.description||'Paycheck',paycheck,'income',true);
      const next=_nextPayDate(date,ps.frequency);
      if(!bankMatchDate(next) || next<=date) break;
      date=next;
    }
  }
  for(let key=current; key<=month; key=shiftMonthKey(key,1)) {
    for(const bill of data.bills) {
      const date=billOccurrenceDate(bill,key);
      const paid=bill.paidMonths || [bill.paidMonth];
      const cents=bankMatchCents(billOccurrenceAmount(bill,key));
      if(!date || paid.includes(key) || !(cents>0)) continue;
      add(date<asOf?asOf:date,(bill.name||'Bill')+(date<asOf?' · overdue '+date:''),-cents,'bill',true);
    }
    if(key>current) {
      for(const t of data.transactions) {
        if(t.recurring!==true || t.date.slice(0,7)>=key || t.recur_month>=key) continue;
        const cents=bankMatchCents(t.amount);
        if(cents>0) add(key+'-01',t.description||t.category||'Monthly entry',t.type==='expense'?-cents:cents,'recurring',true);
      }
    }
  }
  for(const [date,list] of events) if(date<start) for(const item of list) balance+=signed*item.cents;
  const days=[];
  for(let i=1;i<=Number(end.slice(-2));i++) {
    const date=month+'-'+String(i).padStart(2,'0');
    const items=events.get(date)||[];
    for(const item of items) balance+=signed*item.cents;
    if(!Number.isSafeInteger(balance)) return null;
    days.push({date,items,balance:balance/100,low:!debt && balance<bankMatchCents(data.plan.stop_at||0)});
  }
  return {days,debt};
}

function recapMarkup(month) {
  const cmp=calculateMonthComparison(state.transactions,month);
  const totals=recordedCashflow(state.transactions,month+'-01',cmp.end);
  if(!totals.count) return '<p>No recorded income or spending for this month.</p>';
  const previous=recordedCashflow(state.transactions,cmp.previous+'-01',cmp.previousEnd);
  const top=Object.entries(totals.bycat).sort((a,b)=>b[1]-a[1])[0];
  const buffer=Number(state.weekly_plan?.stop_at)||0;
  const reserve=weeklyBillsReserve(state.weekly_plan,state.bills.map(b=>({...b})));
  const days=Array.from({length:Number(cmp.end.slice(-2))},(_,i)=>{
    const date=month+'-'+String(i+1).padStart(2,'0');
    const rows=state.transactions.filter(t=>t.date===date);
    const limit=date===today() ? dynamicSpendingLimit(balanceAsOf(date),buffer,reserve,Number(_monthEndDate(month).slice(-2))-i)
      : dailyBudgetFor(date,buffer,reserve);
    return {date,expense:recordedCashflow(rows,date,date).expense,within:bankMatchCents(discretionarySpend(rows))<=bankMatchCents(limit)};
  });
  const peak=days.reduce((a,b)=>a.expense>=b.expense?a:b);
  const delta=bankMatchCents(totals.expense)-bankMatchCents(previous.expense);
  const net=totals.income-totals.expense;
  return `<p>${monthKeyLabel(month)}${cmp.currentMonth?' through today':''} · ${totals.count} entries</p>
    <div class="tool-highlight"><span>${net<0?'Net shortfall':'Net surplus'}</span><strong class="comparison-value">${fmt(Math.abs(net))}</strong></div>
    ${toolRow('Income',fmt(totals.income))}${toolRow('Spending',fmt(totals.expense))}
    ${previous.count ? toolRow('Spending vs '+monthKeyLabel(cmp.previous),delta ? fmt(Math.abs(delta)/100)+(delta>0?' more':' less') : 'Unchanged') : '<p>No earlier activity to compare.</p>'}
    ${top ? toolRow('Top category · '+top[0],fmt(top[1])) : ''}
    ${peak.expense ? toolRow('Highest spend · '+peak.date,fmt(peak.expense)) : ''}
    ${toolRow('Days within allowance',days.filter(d=>d.within).length+' of '+days.length)}
    <p>Cash flow includes bills and excludes transfers and balance adjustments. A surplus is income minus spending. Daily comparisons use discretionary spending and reconstruct past allowances with today’s reserve and minimum. Days with no spending count.</p>
    <div class="recap-bars" aria-label="Daily expenses">${days.map(d=>`<i title="${d.date} · ${fmt(d.expense)}" style="height:${peak.expense?100*d.expense/peak.expense:0}%" class="${d===peak?'peak':''}"></i>`).join('')}</div>
    <div class="tool-row"><span>Day 1</span><span>Daily spending</span><span>Day ${days.length}</span></div>`;
}

function showMoneyMonth(month,recap=false) {
  const {root}=openTool(recap?'Monthly recap':'Financial calendar',`<div class="tool-month">
    <button aria-label="Previous month" type="button">‹</button><strong></strong><button aria-label="Next month" type="button">›</button>
    </div><div id="month-report"></div>`);
  const [prev,next]=root.querySelectorAll('.tool-month button'), report=root.querySelector('#month-report');
  const now=today(), current=now.slice(0,7);
  function draw() {
    prev.disabled=month<='1900-01'; next.disabled=month>=(recap?current:shiftMonthKey(current,12));
    root.querySelector('.tool-month strong').textContent=monthKeyLabel(month);
    if(recap) { report.innerHTML=recapMarkup(month); return; }
    const result=calendarMonth({...state,account:_currentAcct(),plan:state.weekly_plan||{}},month,now);
    if(!result) {report.textContent='Check Ledger dates and amounts before projecting balances.';return;}
    const {days,debt}=result;
    const offset=new Date(month+'-01T12:00:00').getDay();
    const compact=new Intl.NumberFormat('en-US',{notation:'compact',maximumFractionDigits:1});
    report.innerHTML=`<div class="money-calendar">${['Su','Mo','Tu','We','Th','Fr','Sa'].map(d=>`<span>${d}</span>`).join('')}
      ${days.map((d,i)=>`<button type="button" data-date="${d.date}" aria-label="${d.date}, ${fmt(d.balance)}${d.low?', below minimum':''}, ${d.items.length} entries" class="${d.low?'low':''}" ${!i?`style="grid-column-start:${offset+1}"`:''}>
        ${i+1}<small class="comparison-value">${compact.format(d.balance)}</small>
        <span>${[...new Set(d.items.map(e=>e.kind))].map(k=>`<i class="${k}"></i>`).join('')}</span></button>`).join('')}</div>
      <div class="calendar-key"><span><i class="income"></i>Income</span><span><i class="bill"></i>Bills</span><span><i></i>Other entries</span></div>
      <section id="day-breakdown" aria-live="polite"></section>
      <p>Daily ${debt?'amount owed':'balances'} in dollars, rounded in the grid. Today onward includes unpaid bills, scheduled paychecks, monthly repeats and dated entries. This month’s overdue bills are held today. Check for duplicate schedules.${debt?'':' A red date flags a balance below your minimum.'}</p>`;
    function select(date) {
      const day=days.find(d=>d.date===date);
      for(const btn of report.querySelectorAll('[data-date]')) btn.setAttribute('aria-pressed',String(date===btn.dataset.date));
      report.querySelector('#day-breakdown').innerHTML=`<div class="tool-highlight"><span>${date}<br>${date>=now?'Projected':'Recorded'} ${debt?'owed':'close'}</span><strong class="comparison-value">${fmt(day.balance)}</strong></div>
        ${day.low?'<p class="tool-warning">Below your minimum balance</p>':''}
        ${day.items.map(item=>toolRow(item.label+(item.projected?' · scheduled':''),(item.cents<0?'−':'+')+fmt(Math.abs(item.cents)/100))).join('')||'<p>No activity for this date.</p>'}`;
    }
    report.onclick=e=>{const btn=e.target.closest('button[data-date]'); if(btn)select(btn.dataset.date);};
    select(month===current?now:days[0].date);
  }
  prev.onclick=()=>{month=shiftMonthKey(month,-1);draw();};
  next.onclick=()=>{month=shiftMonthKey(month,1);draw();};
  draw();
}


const homeSections={spending:'Spending limits',activity:'Recent activity',bills:'Upcoming bills'};
function homeOptions(saved=loadSettings().homeLayout) {
  const keys=Object.keys(homeSections);
  const pick=(value,choices)=>choices.includes(value)?value:choices[0];
  const list=value=>Array.isArray(value)?value.filter(k=>keys.includes(k)):[];
  return {
    order:[...new Set([...list(saved?.order),...keys])], hidden:list(saved?.hidden),
    days:pick(saved?.days,[7,14,30,90]), count:pick(saved?.count,[4,6,8,12]),
    density:pick(saved?.density,['comfortable','compact']),
    period:pick(saved?.period,['day','week','payday'])
  };
}

function editHomeLayout() {
  let draft=homeOptions();
  const {root,close}=openTool('Customize Home',`<div id="home-preferences"></div>
    <div class="tool-buttons"><button type="button" class="overview-link" id="layout-reset">Reset</button>
    <button type="button" class="btn-primary" id="layout-save">Save layout</button></div>`);
  const box=root.querySelector('#home-preferences');
  const select=(key,title,choices)=>`<label class="tool-row">${title}<select class="form-input" data-pref="${key}">${choices.map(([k,v])=>`<option value="${k}" ${k===draft[key]?'selected':''}>${v}</option>`).join('')}</select></label>`;
  function draw() {
    box.innerHTML=`<p>Balance stays first. Choose the sections below it and their order.</p>
      ${draft.order.map((k,i)=>`<div class="tool-order">
        <label><input type="checkbox" data-section="${k}" ${draft.hidden.includes(k)?'':'checked'}> ${homeSections[k]}</label>
        ${[-1,1].map(d=>`<button type="button" data-move="${k}" data-step="${d}" aria-label="Move ${homeSections[k]} ${d<0?'up':'down'}" ${draft.order[i+d]?'':'disabled'}>${d<0?'↑':'↓'}</button>`).join('')}</div>`).join('')}
      ${select('days','Balance chart',[7,14,30,90].map(n=>[n,n+' days']))}
      ${select('count','Recent entries',[4,6,8,12].map(n=>[n,n]))}
      ${select('density','Row spacing',[['comfortable','Comfortable'],['compact','Compact']])}
      ${select('period','Show first',[['day','Today'],['week','This week'],['payday','Until payday']])}
      <p>Payday needs a future paycheck in Accounts. Your daily and weekly limits stay available.</p>`;
  }
  box.onchange=e=>{
    const {section,pref}=e.target.dataset;
    if(section) draft.hidden=draft.order.filter(k=>!box.querySelector(`[data-section="${k}"]`).checked);
    if(pref) draft[pref]=['count','days'].includes(pref)?Number(e.target.value):e.target.value;
  };
  box.onclick=e=>{
    const {move,step}=e.target.dataset;
    if(!move)return;
    const i=draft.order.indexOf(move), j=i+Number(step);
    [draft.order[i],draft.order[j]]=[draft.order[j],draft.order[i]];
    draw();
    const control=box.querySelector(`[data-move="${move}"][data-step="${step}"]:enabled`);
    (control || box.querySelector(`[data-section="${move}"]`))?.focus();
  };
  root.querySelector('#layout-reset').onclick=()=>{draft=homeOptions({});draw();};
  root.querySelector('#layout-save').onclick=()=>{
    saveSettings({...loadSettings(),homeLayout:draft});
    close();render();
    document.getElementById('home-layout')?.focus({preventScroll:true});
  };
  draw();
}

function attachHomeTools() {
  const page=document.querySelector('.overview-page');
  if (!page) return;
  const options=homeOptions(), summary=page.querySelector('.overview-summary'), columns=page.querySelector('.overview-columns');
  const slots={spending:page.querySelector('.overview-spending,.overview-month-cash'),activity:page.querySelector('.overview-activity'),bills:page.querySelector('.overview-bills')};
  const visible=options.order.filter(k=>!options.hidden.includes(k));
  for(const key of options.hidden) slots[key]?.remove();
  visible.forEach((key,i)=>(i?columns:summary).append(slots[key]));
  summary.classList.toggle('home-solo',visible.length===0);
  columns.classList.toggle('home-solo',visible.length<3);
  if(visible.length<2) columns.remove();
  page.classList.toggle('home-compact',options.density==='compact');
  page.querySelector('#home-layout').onclick=editHomeLayout;
  page.querySelector('#home-calendar').onclick=()=>showMoneyMonth(dashMonth);
  page.querySelector('#home-recap').onclick=()=>showMoneyMonth(dashMonth,true);
}
