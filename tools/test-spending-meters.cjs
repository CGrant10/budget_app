const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname,'../docs/app.js'),'utf8');
const context = vm.createContext({Intl,loadSettings:()=>({})});
vm.runInContext(fs.readFileSync(path.join(__dirname,'../docs/meters.js'),'utf8'),context);
const meters = vm.runInContext('SpendingMeters',context);
const themeBlock = source.slice(source.indexOf('const THEMES = {'),source.indexOf('\nlet CAT_COLORS'));
const keys = [...themeBlock.matchAll(/^  ([a-z][a-z0-9]*):/gm)].map(m=>m[1]);
assert.equal(keys.length,30);assert.deepEqual(Object.keys(meters.themes).sort(),keys.sort());
for(const theme of keys){const settings={theme};const before=JSON.stringify(settings);for(const period of ['day','week']){const d=meters.resolve(period,settings,true);assert(meters.presets[d.key],theme);const html=meters.render({period,spent:80,allowed:150},settings);assert(html.includes('aria-valuenow="53"'));assert(html.includes('$80.00 spent of $150.00 allowed'));assert(!/NaN|Infinity|undefined/.test(html));}assert.equal(JSON.stringify(settings),before);}
assert.equal(meters.resolve('day',{theme:'gengar'}).key,'ghost');assert.equal(meters.resolve('week',{theme:'bears'}).key,'field');assert.equal(meters.resolve('week',{theme:'knights'}).key,'shield');assert.equal(meters.resolve('day',{theme:'auto'},false).key,'pebble');assert.equal(meters.resolve('day',{theme:'auto'},true).key,'classic');
for (const period of ['day','week']) {
  assert.equal(meters.resolve(period,{theme:'bloodmoon'}).key,'ghost');
  const teeth = meters.render({period,spent:12.5,allowed:40},{theme:'amber'});
  assert(teeth.includes('data-meter-style="teeth"'));
  assert(teeth.includes('--spent:31.25000%'));
  assert(teeth.includes('$12.50 spent of $40.00 allowed'));
}
assert.equal(meters.resolve('week',{theme:'amber',weeklyMeterStyle:'pebble'}).key,'pebble');
const worker = fs.readFileSync(path.join(__dirname,'../docs/sw.js'),'utf8');
for (const file of ['bloodmoon.webp','amber-fossil.webp','amber-river.webp','meter-assets/amber-tooth.webp']) {
  assert(fs.existsSync(path.join(__dirname,'../docs',file)),file);
  assert(worker.includes(`"./${file}"`),file);
}
const independent={theme:'bears',dailyMeterStyle:'shield',weeklyMeterStyle:'pebble',meterMotion:'still'};assert.equal(meters.resolve('day',independent).key,'shield');assert.equal(meters.resolve('week',independent).key,'pebble');assert.equal(meters.resolve('week',independent).motion,'still');
for(const invalid of ['missing','__proto__','toString','<script>',null,{},22]){assert.equal(meters.resolve('day',{theme:'gengar',dailyMeterStyle:invalid}).key,'ghost');assert.equal(meters.resolve('week',{theme:invalid}).key,'classic');}
for(const [spent,allowed,over,percent]of [[0,0,0,0],[10,0,10,100],[50,50,0,100],[80,50,30,100],[10.014,10.005,0,100],[-10,50,0,0],[Infinity,NaN,0,0]]){const before=JSON.stringify({spent,allowed});const v=meters.values(spent,allowed);assert.equal(v.over,over);assert.equal(v.percent,percent);assert.equal(JSON.stringify({spent,allowed}),before);}
assert.equal(meters.values(10.02,10.01).over,.01);
const html=meters.render({period:'day',spent:80,allowed:50,label:'" <img src=x onerror=alert(1)>'},{theme:'knights'});assert(html.includes('aria-valuenow="100"'));assert(html.includes('$30.00 over limit'));assert(!html.includes('label=""'));assert(!html.includes('<img src=x'));assert(html.includes('aria-label="&quot; &lt;img'));
const empty=meters.render({spent:0,allowed:0},{theme:'gengar'});assert(!empty.includes('class="meter-fill"'));assert(!empty.includes('class="meter-idle"'));
for(const p of Object.values(meters.presets))if(p.asset)assert(fs.existsSync(path.join(__dirname,'../docs/meter-assets',p.asset)),p.asset);
assert(!fs.readFileSync(path.join(__dirname,'../docs/meters.js'),'utf8').includes('state.transactions'),'presentation does not touch financial state');
console.log('Spending-meter checks passed: all 30 theme mappings, independent overrides, Auto light/dark, invalid/prototype-safe preferences, exact displayed cents, zero and over-limit progress, accessible full-value descriptions, escaped labels and asset availability.');
