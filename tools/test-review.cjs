const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const read=name=>fs.readFileSync(path.join(__dirname,'../docs',name),'utf8');
const app=read('app.js');
const ctx=vm.createContext({Date,fmt:value=>value.toFixed(2)});
for(const name of ['bankMatchCents','bankMatchDate','accountBalanceSummary','isPendingPurchase','bankMatchRows',
  'billDueDay','billOccurrenceAmount','billOccurrenceDate','_monthEndDate','shiftMonthKey','_nextPayDate',
  'billPaidMonths','weeksFromMonday','monthWindow','weeklyBillsReserve','billsStillDueTotal','weeklySpendingSummary',
  'dynamicSpendingLimit','isBillTxn','isExcludedFromSpend','isRefundIncome','discretionarySpend']) {
  const start=app.indexOf('function '+name+'(');
  assert(start>=0,name);
  vm.runInContext(app.slice(start,app.indexOf('\n}',start)+2),ctx);
}
for(const file of ['everyday.js','finance.js','review.js'])vm.runInContext(read(file),ctx);
vm.runInContext('function isBillPaidFor(b,key){return billPaidMonths(b).includes(key)}',ctx);
const expense=(description,amount,date,extras={})=>({description,amount,date,type:'expense',...extras});
const date='2028-02-27'; // Sunday, leap year
const purchase=expense('Café Station',38,'2028-02-24',{status:'pending'});
const bank={date,description:'TST* CAFE STATION #3321',cents:-4500};
const candidate=(t,index)=>({index,date:t.date,cents:-ctx.bankMatchCents(t.amount),
  pending:ctx.isPendingPurchase(t),words:ctx.merchantWords(t.description)});
const pool=[candidate(purchase,0),candidate(expense('Book Store',45,date),1),
  candidate(expense('CAFE Station',45,'2028-02-23'),2),
  candidate(expense('Café Station',45,'2028-02-22'),3),
  candidate(expense('Cafe',39,date),4)];
const find=(row,taken=[])=>ctx.statementCandidates(row,pool,new Set(taken));
assert.equal(find(bank)[0].index,2,'tolerate posting dates and merchant prefixes');
assert.deepEqual(Array.from(find(bank),c=>c.index),[2,1,0]);
assert.equal(find(bank,[1,2])[0].index,0,'pending tip');
assert.equal(find(bank,[0,1,2]).length,0,'a row cannot be paired twice');
assert.equal(find({...bank,cents:4500}).length,0,'opposite signs never match');
assert.equal(find({...bank,cents:-2200})[0].index,0,'lower final amount');
assert.equal(find({...bank,cents:-2200,description:'Unknown'}).length,0);
const report=ctx.compareStatement([bank,bank],[purchase,expense(bank.description,45,date)],date,date);
assert.equal(report.exact,1);
assert.equal(report.remaining.length,1);
assert.equal(report.difference,-4500);
const next='2028-02-28';
const options=ctx.recoveryChoices(84,date,next);
assert.equal(options[0].daily,1200);
assert.equal(options[0].end,'2028-03-05');
assert.equal(options[1].daily,4200);
assert.equal(ctx.recoveryChoices(0,date,next).length,0);
assert.equal(ctx.recoveryChoices(84,'2028-02-29','2028-03-06').length,1);
assert.equal(ctx.reviewNotices(date,options[0]).length,2);
assert.equal(ctx.reviewNotices('2028-03-06',options[0]).length,0);
const data={account:{name:'Checking'},plan:{smart_target_weekly:50,bills_source:'tracked'},startingBalance:1000,
  transactions:[purchase,expense('Market',98,date),expense('Electric',140,date,{_billTxnId:'a'}),
    expense('Refund',2,date,{type:'income',category:'Refund'}),expense('Book',8,'2028-02-20')],
  bills:[{name:'Gas',dueDay:1,amount:35}]};
const snapshot=JSON.stringify(data);
const week=ctx.weekReport(data,date);
assert.equal(week.summary.over,84);
assert.equal(week.bills,3500);
assert.equal(week.previous,8);
assert.equal(week.next,next);
assert.equal(JSON.stringify(data),snapshot);
const sample=[expense('Groceries',280,'2028-02-10'),expense('Fuel',3,next),
  expense('Phone',75,date),expense('Bill',100,'2028-02-15',{recurring:true})];
const baseline=ctx.spendingBaseline(sample,date);
assert.equal(baseline.daily,1000);
const days=[{date,balance:200,items:[]},{date:next,balance:197,items:[]},
  {date:'2028-03-01',balance:207,items:[]}];
assert.equal(ctx.scenarioDays(days,baseline,'scheduled')[2].balance,207);
assert.equal(ctx.scenarioDays(days,baseline,'typical')[1].balance,190,'no double counting future expenses');
assert.equal(ctx.scenarioDays(days,baseline,'cautious')[2].balance,185);
assert.equal(ctx.scenarioDays(days,baseline,'light')[2].balance,195);
assert.equal(days[1].items.length,0);
assert.equal(ctx.purchaseLow(days,0,2000,false),17700);
assert.equal(ctx.purchaseLow(days,0,2000,true),16700);
assert.equal(ctx.purchaseLow(days,2,2000,true),18700);
const transfer=expense('Transfer',50,date,{_xfer:1,ts:100});
const incoming={...transfer,type:'income',ts:101};
assert.equal(ctx.unmatchedTransfers([transfer],[incoming]).length,0);
assert.equal(ctx.unmatchedTransfers([incoming],[transfer]).length,0);
assert.equal(ctx.unmatchedTransfers([transfer,transfer],[incoming]).length,1);
assert.equal(ctx.unmatchedTransfers([transfer],[{...incoming,amount:49.99}]).length,1);
assert(read('index.html').includes('src="review.js"'));
assert(read('sw.js').includes('./review.js'));
console.log('Statement matching, pending amounts, weekly check-in, recovery, scenarios and transfer checks passed.');
