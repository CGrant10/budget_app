const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const read=name=>fs.readFileSync(path.join(__dirname,'../docs',name),'utf8');
const source=read('app.js');
const ctx=vm.createContext({Date,fmt:String});
for(const name of ['parseCSVLine','parseExcelDate','bankMatchCents','bankMatchDate','isPendingPurchase','bankMatchRows',
  'bankMatchKey','bankMatchSelection','_escHtml','accountBalanceSummary','dashboardBalanceHistory','localDateStr',
  'isBillTxn','isExcludedFromSpend','isRefundIncome','discretionarySpend','homeSpendingView','dashboardLimitStats',
  'weeklySpendingSummary','dynamicSpendingLimit','calculatePaydayForecast','billOccurrenceAmount','billOccurrenceDate',
  'billDueDay','_nextPayDate','shiftMonthKey','_monthEndDate']) {
  const start=source.indexOf('function '+name+'(');
  assert(start>=0,name);
  vm.runInContext(source.slice(start,source.indexOf('\n}',start)+2),ctx);
}
vm.runInContext(read('everyday.js'),ctx);
const date='2028-02-28';
const purchase={type:'expense',description:'Gas',amount:'15.75',date,ts:5};
const rows=ctx.statementRows('Posted Date,Description,Amount\n02/28/2028,Gas,-15.75\n2028-02-28,Gas,-15.75\n2028-02-29,"Foo, inc","$1,234.56"');
assert.equal(rows[2].cents,123456);
assert.equal(ctx.statementRows('Date,Amount\n02/29/28,10',true)[0].cents,-1000);
assert.equal(ctx.statementRows('Date,Debit,Credit\n02/29/28,10,')[0].cents,-1000);
assert.equal(ctx.statementRows('Date,Type,Amount\n02/29/28,Expense,10')[0].cents,-1000);
for(const raw of ['02/29/27,1','02/28/28,1e3','02/29/28,1.125','02/29/28,1,000']) {
  assert.throws(()=>ctx.statementRows('Date,Amount\n'+raw));
}
const pending={...purchase,status:'pending'};
const report=ctx.compareStatement(rows,[purchase,pending,{...purchase,description:'Other'}],date,'2028-02-29');
assert.equal(report.exact,1);
assert.equal(report.difference,123456,'statement minus Ledger in signed cents');
assert.throws(()=>ctx.statementRows('Date,Amount,Status\n02/29/28,-15.75,Pending'),/pending/);
assert.equal(report.bankOnly.length,1);
assert.equal(report.ledgerOnly.length,1);
assert.equal(report.review.length,1);
assert.equal(ctx.compareStatement(rows,[purchase,pending],date,date).bankOnly.length,1);
const checkpoint={asOf:date,matched:[ctx.bankMatchKey(purchase)]};
const investigation=ctx.bankInvestigation([purchase,pending,{...purchase,description:'<new>'}],checkpoint,date,{difference:15.75},'posted',false);
assert.match(investigation,/1 new or changed posted/);
assert.match(investigation,/&lt;new&gt;/);
assert.doesNotMatch(investigation,/<new>/);
assert.doesNotMatch(ctx.bankInvestigation([purchase],{...checkpoint,reviewOnly:true},date,null,'posted',false),/Since/);
assert.equal(ctx.parseQuickExpense('$24.50 gas yesterday','2028-03-01').date,'2028-02-29');
assert.equal(ctx.parseQuickExpense('24.50 gas yesterday',date).description,'gas');
assert.equal(ctx.parseQuickExpense('0 gas',date),null);
assert(ctx.possibleDuplicate([pending],{...purchase,description:' GAS '}));
assert(!ctx.possibleDuplicate([pending],{...purchase,amount:15.76}));
const data={transactions:[pending,{date,type:'income',category:'Refund',amount:20}],
  startingBalance:300,bills:[{name:'Rent',amount:45,dueDay:29},{amount:7,dueDay:29,paidMonths:['2028-02']}],
  account:{type:'checking',paySchedule:{enabled:true,nextPayDate:'2028-03-01',amount:700,frequency:'weekly'}},
  plan:{smart_target_weekly:60,stop_at:100,bills_source:'tracked'}};
const before=JSON.stringify(data);
const preview=ctx.previewPurchase(70,{days:2,weeks:1,stopAt:100,bills:45},data,date,date);
assert.equal(preview.balance,234.25);
assert.equal(preview.week.over,5.75,'refund offsets part of hypothetical purchase');
assert.equal(preview.day.limit,44.63);
assert.equal(preview.payday.allowance,89.25);
const feb=ctx.calendarMonth(data,'2028-02',date);
assert.equal(feb.days.length,29);
assert.equal(feb.days.at(-1).balance,259.25);
const march=ctx.calendarMonth(data,'2028-03',date);
assert.equal(march.days[0].balance,959.25,'carry forward bills and include payday');
const scheduled={type:'income',date:'2028-03-01',amount:700,description:'Paycheck'};
assert.equal(ctx.calendarMonth({...data,transactions:[...data.transactions,scheduled]},'2028-03',date).days[0].balance,959.25);
assert.equal(ctx.calendarMonth({...data,account:{type:'credit'},transactions:[purchase]},'2028-02',date).days[27].balance,315.75);
assert.equal(JSON.stringify(data),before,'previews must leave financial inputs unchanged');
assert.equal(ctx.dashboardBalanceHistory([purchase],400,date,90).at(-1).balance,384.25);
assert.equal(ctx.homeOptions({days:0,order:['bills','bills','invalid']}).order.join(','),'bills,spending,activity');
assert.equal(ctx.homeOptions({days:0}).days,7);
assert.match(read('sw.js'),/\.\/everyday\.js/);
console.log('Everyday planning, entry, statement comparison and dashboard preferences passed.');
