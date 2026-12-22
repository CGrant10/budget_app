const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const read=file=>fs.readFileSync(path.join(__dirname,'../docs',file),'utf8');
const source=read('app.js');
const ctx=vm.createContext({Date,fmt:String,loadSettings:()=>({entryShortcuts:[
  {account:'one',key:'store 4',rule:true,category:'Food'},
  {account:'two',key:'store 4',rule:true,category:'Gas'}
]})});
for(const name of ['bankMatchCents','bankMatchDate','accountBalanceSummary','isPendingPurchase','_monthEndDate',
  'billDueDay','billOccurrenceAmount','billOccurrenceDate','_nextPayDate','shiftMonthKey','isBillTxn','isRefundIncome',
  'isExcludedFromSpend','discretionarySpend','recordedCashflow','dynamicSpendingLimit','dashboardLimitStats',
  'weeklySpendingSummary','homeSpendingView','calculatePaydayForecast']) {
  const start=source.indexOf('function '+name+'(');
  assert(start>=0,name);
  vm.runInContext(source.slice(start,source.indexOf('\n}',start)+2),ctx);
}
vm.runInContext(read('everyday.js'),ctx);
vm.runInContext(read('finance.js'),ctx);
const expense=(description,date,amount,extra={})=>({description,type:'expense',date,amount,category:'Food',...extra});
const recurring=[expense('TV','2027-12-31',15),expense('tv','2028-01-31',15),expense('TV','2028-02-29',19.50)];
const asOf='2028-03-03';
const monthly=ctx.suggestedSubscriptions(recurring,asOf)[0];
assert.equal(monthly.year,23400);
assert.equal(monthly.increase,450);
assert.equal(monthly.next,'2028-03-31');
assert.equal(ctx.suggestedSubscriptions(recurring.slice(1),asOf).length,0,'two ordinary charges are insufficient');
assert.equal(ctx.suggestedSubscriptions(recurring,'2028-04-30').length,0,'stale charges are ignored');
const annual=ctx.suggestedSubscriptions([expense('Membership','2027-02-28',99),expense('Membership','2028-02-29',99)],asOf)[0];
assert.equal(annual.year,9900);
assert.equal(annual.next,'2029-02-28');
for(const extra of [{_xfer:1},{status:'pending'},{_bankAdjustment:true},{type:'income'}])
  assert.equal(ctx.suggestedSubscriptions(recurring.map(t=>({...t,...extra})),asOf).length,0);

const data={transactions:[...recurring,expense('Deposit','2027-12-01',650,{type:'income'}),
  expense('Deposit','2028-01-01',900,{type:'income'}),expense('Deposit','2028-02-01',800,{type:'income'}),
  ...[1,2,3,4].map(n=>expense('Lunch','2028-02-0'+n,12)),expense('Large purchase',asOf,150)],
  bills:[{amount:100,dueDay:4,name:'Phone'}],account:{type:'checking'},plan:{stop_at:2700},startingBalance:500};
const original=JSON.stringify(data);
const notes=ctx.financeAlerts(data,null,asOf);
for(const action of ['bank','calendar','ledger','subscriptions','recap'])assert(notes.some(n=>n.action===action),action);
assert(!ctx.financeAlerts(data,{asOf},asOf).some(n=>n.action==='bank'));
const records=ctx.moneyRecords(data,asOf,0);
assert.equal(records.bestMonth.month,'2028-01');
assert(records.bestWeek.total>0 && records.longest>0);
assert.equal(ctx.moneyRecords({...data,transactions:[]},asOf,0).within,0);
assert.equal(ctx.forecastDays(data,asOf,90).length,90);
const sample={balance:50,day:{over:0},week:{over:0}};
const math={stopAt:100,bills:0};
const days=Array.from({length:90},(_,i)=>({date:ctx.financeDay(asOf,i),balance:i<3?200:350,items:i===3?[{cents:15000}]:[]}));
const trial=ctx.trialAssessment(150,sample,math,days,false);
assert.equal(trial.wait,3);
assert.equal(trial.level,'danger');
assert.equal(ctx.trialAssessment(150,sample,math,days,true).wait,-1);
assert.equal(ctx.trialAssessment(55,{...sample,balance:145},math,days,false).level,'success');
assert.equal(ctx.trialAssessment(55,{...sample,balance:145,day:{over:1}},math,days,false).level,'warn');
assert.equal(ctx.trialAssessment(90,{...sample,balance:110},math,days,true).level,'danger');
assert.equal(JSON.stringify(data),original,'all previews leave the input unchanged');
assert(ctx.matchesLedgerQuery(expense('Coffee shop',asOf,'1234.50'),'coffee $1,234.50'));
assert(!ctx.matchesLedgerQuery(expense('Coffee shop',asOf,'1234.50'),'coffee $234.50'));
assert.equal(ctx.categoryRule(' Store   4 ','one'),'Food');
assert.equal(ctx.categoryRule('STORE 4','two'),'Gas');
assert.equal(ctx.categoryRule('Store 40','two'),undefined);
assert(read('index.html').indexOf('finance.js')<read('index.html').indexOf('app.js"></script>'));
assert(read('sw.js').includes('./finance.js'));
console.log('Finance insights, subscription estimates, purchase timing, merchant rules and search passed.');
