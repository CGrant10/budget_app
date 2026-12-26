'use strict';

const VERSION = '5.86.0';
const DEFAULT_CATEGORIES = ['Food','Gas','Car','Boat','Tools','Home','Entertainment','Health','Gambling','Other'];

function getCategories() {
  const s = loadSettings();
  return [...DEFAULT_CATEGORIES, ...(s.customCategories || [])];
}

// The same categories, ordered so the ones you actually use drift to the front.
// Each past transaction contributes a recency-decayed vote (half-life 60 days), so
// the order tracks current habits instead of freezing on whatever you logged a year
// ago — and it moves gradually, never jumping around after a single entry. Ties
// (including every category with no history) keep the declared order, so a fresh
// install looks exactly like it does today.
function getCategoriesByUsage() {
  const cats = getCategories();
  const dayNum = s => {
    const [y, m, d] = String(s).split('-').map(Number);
    return Math.floor(Date.UTC(y, m - 1, d) / 86400000);
  };
  const todayNum = dayNum(today());
  const score = {};
  for (const t of (state.transactions || [])) {
    if (!t.category || t._xfer || t.type === 'transfer') continue;
    const age = t.date ? Math.max(0, todayNum - dayNum(t.date)) : 0;
    score[t.category] = (score[t.category] || 0) + Math.pow(0.5, age / 60);
  }
  return cats
    .map((c, i) => ({ c, i, s: score[c] || 0 }))
    .sort((a, b) => (b.s - a.s) || (a.i - b.i))
    .map(x => x.c);
}

// ── auto-categorization ──────────────────────────────────────────────────────
// Guesses a category from a transaction description. Priority:
//   1) your own history — a past transaction with the same (normalized) description
//   2) built-in merchant/keyword hints
//   3) 'Other'
// Built-in hints map to the default categories; learned matches can be any
// category you've used (including custom ones).
const _CAT_KEYWORDS = [
  ['Food',          ['restaurant','cafe','coffee','starbucks','dunkin','mcdonald','burger','pizza','taco','chipotle','grocery','groceries','supermarket',' market','doordash','uber eats','ubereats','grubhub','deli','bakery','diner','sushi','subway','wendy','kfc','panera','safeway','kroger','aldi','trader joe','whole foods','food']],
  ['Gas',           ['fuel','shell','chevron','exxon','mobil','marathon','speedway','conoco','sunoco','valero','citgo','petro','gas station',' gas']],
  ['Car',           ['car wash','autozone','o\'reilly','oreilly','napa','tire','mechanic','dmv','parking','toll','jiffy lube','auto parts']],
  ['Home',          ['rent','mortgage','lowes','home depot','ikea','furniture','electric','water bill','utility','utilities','internet','comcast','xfinity','spectrum','at&t','verizon','t-mobile','insurance']],
  ['Entertainment', ['netflix','spotify','hulu','disney','movie','cinema','theater','theatre','steam','xbox','playstation','hbo','prime video','concert','ticketmaster','twitch']],
  ['Health',        ['pharmacy','cvs','walgreens','doctor','dental','dentist','clinic','hospital','gym','fitness','medical','rite aid']],
  ['Gambling',      ['sportsbook','casino','betting',' wager',' bet ','poker','blackjack','roulette','slots','jackpot','lottery','draftkings','fanduel','betmgm','caesars']],
  ['Tools',         ['hardware','harbor freight','ace hardware',' tool']],
];
function _normDesc(s) {
  return (s || '').toLowerCase().replace(/[0-9]+/g, '').replace(/[^a-z& ]/g, ' ').replace(/\s+/g, ' ').trim();
}
// Build a normalized-description → most-frequent-category index from history.
// Pass the result into _guessCategory to avoid rebuilding it per row on import.
function _learnedCategoryMap() {
  const counts = {};
  for (const t of state.transactions) {
    if (!t.description || !t.category || t.category === 'Other' || t.type === 'income') continue;
    const k = _normDesc(t.description);
    if (!k) continue;
    (counts[k] || (counts[k] = {}))[t.category] = (counts[k][t.category] || 0) + 1;
  }
  const out = {};
  for (const k in counts) out[k] = Object.entries(counts[k]).sort((a, b) => b[1] - a[1])[0][0];
  return out;
}
function _guessCategory(description, type, learned, accountId=currentAccountId) {
  if (type === 'income') return 'Income';
  if (!description) return 'Other';
  const rule=!learned && categoryRule(description,accountId);
  if(rule)return rule;
  const norm = _normDesc(description);
  const map  = learned || _learnedCategoryMap();
  if (norm && map[norm]) return map[norm];
  const lc = ' ' + description.toLowerCase() + ' ';
  for (const [cat, words] of _CAT_KEYWORDS) {
    for (const w of words) { if (lc.includes(w)) return cat; }
  }
  return 'Other';
}

// Reusable line-icon SVGs (Feather-style) — used in place of emoji on buttons/labels.
function _svg(inner, size) {
  return `<svg viewBox="0 0 24 24" width="${size||14}" height="${size||14}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-2px">${inner}</svg>`;
}
const ICONS = {
  download: _svg('<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>'),
  upload:   _svg('<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/>'),
  dollar:   _svg('<line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/>'),
  link:     _svg('<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>', 11),
  card:     _svg('<rect x="1" y="4" width="22" height="16" rx="2"/><line x1="1" y1="10" x2="23" y2="10"/>'),
  bank:     _svg('<line x1="3" y1="21" x2="21" y2="21"/><polyline points="5 7 12 3.5 19 7"/><line x1="5" y1="10" x2="5" y2="18"/><line x1="10" y1="10" x2="10" y2="18"/><line x1="14" y1="10" x2="14" y2="18"/><line x1="19" y1="10" x2="19" y2="18"/>'),
  bell:     _svg('<path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/>'),
  bellOff:  _svg('<path d="M13.73 21a2 2 0 0 1-3.46 0"/><path d="M18.63 13A17.89 17.89 0 0 1 18 8"/><path d="M6.26 6.26A5.86 5.86 0 0 0 6 8c0 7-3 9-3 9h14"/><path d="M18 8a6 6 0 0 0-9.33-5"/><line x1="1" y1="1" x2="23" y2="23"/>'),
  refresh:  _svg('<polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/>'),
};

// ── Release notes ────────────────────────────────────────────────────────────
// ONLY the current release lives here. Both readers — the About page and the
// ── What's New / changelog ──────────────────────────────────────────────────
// docs/changelog.json is the single source. It used to be an archive that nothing
// read, with the current release ALSO hand-copied into an inline array here — and
// that is exactly how the popup broke: five releases shipped with changelog.json
// updated and the inline copy left on 5.54.0, so `find(c => c.version === VERSION)`
// matched nothing. Worse, the no-match branch still wrote the seen-version flag, so
// it failed silently and permanently rather than complaining once.
//
// Now it is fetched instead of duplicated, lazily — only on the first launch of a
// version you haven't seen, so a normal launch reads nothing. It's in the service
// worker's precache (see ASSETS in sw.js) so it works offline like everything else.
// The inline entry below is a last-resort fallback for the one case a fetch can't
// cover: a brand-new install that goes offline before the precache lands.
let _changelogCache = null;

async function _loadChangelog() {
  if (_changelogCache) return _changelogCache;
  try {
    const res = await fetch('./changelog.json', { cache: 'no-cache' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const json = await res.json();
    if (Array.isArray(json) && json.length) { _changelogCache = json; return json; }
    throw new Error('changelog.json was not a non-empty array');
  } catch (e) {
    console.warn('Budget DAWGs: could not load changelog.json —', e.message);
    return CHANGELOG_FALLBACK;
  }
}

const CHANGELOG_FALLBACK = [
  { version: VERSION, date: '2026-12-22', changes: [
    "See the full release notes on the About screen.",
  ]},
];

// Shared neutral dark base — pure grey, no color cast
const _D = { bg:'#111112', surface:'#1a1a1b', surface2:'#242425', card:'#1e1e1f', text:'#e2e2e4', muted:'#888890', border:'#28282a', font:'default' };

const THEMES = {
  dark: {
    label:'Dark', shortLabel:'Green',
    ..._D, bg:'#101314', surface:'#171c1e', surface2:'#242b2c', card:'#1c2224',
    text:'#edf2f1', muted:'#a3b0ae', border:'#303839',
    accent:'#75d8b1', accent2:'#95bbee', success:'#79d8aa', warn:'#e7bb7a', danger:'#f28b85',
    grad:'linear-gradient(135deg, #283530 0%, #62b898 100%)',
    cats:{ Food:'#62b898', Gas:'#c05858', Car:'#6888a8', Boat:'#4898a8', Tools:'#b87840', Home:'#7ca048', Entertainment:'#8890a8', Health:'#4090a8', Other:'#787880' },
  },
  oled: {
    label:'OLED Black', shortLabel:'OLED',
    bg:'#000000', surface:'#0a0a0a', surface2:'#101010', card:'#0c0c0c',
    text:'#e2e2e4', muted:'#888890', border:'#1c1c1c',
    accent:'#62b898', accent2:'#997060', success:'#62b898', warn:'#c0a038', danger:'#c05050',
    grad:'linear-gradient(135deg, #000a04 0%, #62b898 100%)',
    font:'default',
    cats:{ Food:'#62b898', Gas:'#c05858', Car:'#6888a8', Boat:'#4898a8', Tools:'#b87840', Home:'#7ca048', Entertainment:'#8890a8', Health:'#4090a8', Other:'#787880' },
  },
  vscode: {
    label:'VS Code',
    bg:'#1e1e1e', surface:'#252526', surface2:'#2d2d2d', card:'#252526',
    text:'#d4d4d4', muted:'#6a9955', border:'#3e3e42',
    accent:'#569cd6', accent2:'#4ec9b0', success:'#4ec9b0', warn:'#ce9178', danger:'#f44747',
    grad:'linear-gradient(135deg, #1a3a5c 0%, #569cd6 100%)',
    font:'vscode',
    cats:{ Food:'#4ec9b0', Gas:'#f44747', Car:'#569cd6', Boat:'#9cdcfe', Tools:'#ce9178', Home:'#b5cea8', Entertainment:'#c586c0', Health:'#4fc1ff', Other:'#858585' },
  },
  powershell: {
    label:'PowerShell',
    bg:'#101d30', surface:'#192a41', surface2:'#243a54', card:'#1e3048',
    text:'#eaf0f6', muted:'#a3b6ca', border:'#334d68',
    accent:'#83c7db', accent2:'#d8c88f', success:'#8ac8a6', warn:'#d8c88f', danger:'#ee9b9d',
    grad:'linear-gradient(135deg, #192a41 0%, #25637e 100%)',
    font:'powershell',
    cats:{ Food:'#26c6da', Gas:'#ef5350', Car:'#42a5f5', Boat:'#29b6f6', Tools:'#ffa726', Home:'#66bb6a', Entertainment:'#ab47bc', Health:'#26c6da', Other:'#8ab8d0' },
    action:'#25637e',
  },
  cmd: {
    label:'CMD',
    bg:'#101612', surface:'#19221c', surface2:'#243028', card:'#1d2821',
    text:'#e0eae2', muted:'#a0b5a5', border:'#35473b',
    accent:'#97cba6', accent2:'#c2d8b0', success:'#97cba6', warn:'#d4c28c', danger:'#e79e9c',
    grad:'linear-gradient(135deg, #19221c 0%, #315f3b 100%)',
    font:'cmd',
    cats:{ Food:'#00c300', Gas:'#ff3333', Car:'#00aaff', Boat:'#00ffff', Tools:'#ffaa00', Home:'#aaff00', Entertainment:'#ff55ff', Health:'#00aaff', Other:'#888888' },
    action:'#315f3b',
  },
  kali: {
    label: 'Kali Linux',
    bg: '#141b27', surface: '#1c2737', surface2: '#28384c', card: '#213044',
    text: '#e8eef5', muted: '#a3b4c7', border: '#35495f',
    accent: '#81c8dc', accent2: '#9eb7e1', success: '#89c7aa', warn: '#d9c18c', danger: '#ec9b9b',
    grad: 'linear-gradient(135deg, #1c2737 0%, #27647c 100%)',
    font: 'kali',
    cats: { Food:'#00ff88', Gas:'#e74c3c', Car:'#267bf0', Boat:'#00d4ff', Tools:'#f39c12', Home:'#2ecc71', Entertainment:'#9b59b6', Health:'#00d4ff', Other:'#4a6a7a' },
    action:'#27647c',
  },
  mintlinux: {
    label: 'Linux Mint',
    bg: '#1c2128', surface: '#22272e', surface2: '#2d333b', card: '#22272e',
    text: '#adbac7', muted: '#97a5b3', border: '#373e47',
    accent: '#87cf3e', accent2: '#5fa832', success: '#87cf3e', warn: '#d9a520', danger: '#e05252',
    grad: 'linear-gradient(135deg, #1c3010 0%, #87cf3e 100%)',
    font: 'default',
    cats: { Food:'#87cf3e', Gas:'#e05252', Car:'#4080c0', Boat:'#40c0b0', Tools:'#d9a520', Home:'#87cf3e', Entertainment:'#a070c0', Health:'#4898c8', Other:'#768390' },
  },
  ubuntu: {
    label: 'Ubuntu',
    bg: '#21171f', surface: '#2b2029', surface2: '#3a2b36', card: '#31242e',
    text: '#f0ebef', muted: '#bdabb8', border: '#513d4c',
    accent: '#e9a17c', accent2: '#c8a0c5', success: '#a6c596', warn: '#dfc18c', danger: '#ed9b9f',
    grad: 'linear-gradient(135deg, #2b2029 0%, #a34f2f 100%)',
    font: 'ubuntu',
    cats: { Food:'#6cc644', Gas:'#e95420', Car:'#4284f3', Boat:'#6cc644', Tools:'#f39c12', Home:'#6cc644', Entertainment:'#77216f', Health:'#4284f3', Other:'#a08898' },
    action:'#a34f2f',
  },
  light: {
    label:'Light', shortLabel:'Mint',
    bg:'#f4f7f6', surface:'#ffffff', surface2:'#e7efeb', card:'#ffffff',
    accent:'#117057', accent2:'#456997', success:'#167350', warn:'#91620e', danger:'#b32f41',
    grad:'linear-gradient(135deg, #1a4030 0%, #5ab592 100%)',
    text:'#1d1d1f', muted:'#5b5b60', border:'#e3e3e6', light:true, font:'default',
    cats:{ Food:'#4aaa80', Gas:'#a84040', Car:'#4858a0', Boat:'#308898', Tools:'#986030', Home:'#608038', Entertainment:'#804898', Health:'#308898', Other:'#606078' },
  },
  denim: {
    label:'Denim', shortLabel:'Blue',
    ..._D,
    accent:'#6090b4', accent2:'#a88050', success:'#62a880', warn:'#c0a038', danger:'#c05050',
    cats:{ Food:'#52a872', Gas:'#c05858', Car:'#4070b0', Boat:'#3898b8', Tools:'#b07840', Home:'#608898', Entertainment:'#6060a8', Health:'#3898b8', Other:'#607898' },
  },
  ember: {
    label:'Ember', shortLabel:'Orange',
    ..._D,
    accent:'#b88252', accent2:'#b06248', success:'#52a872', warn:'#c0a038', danger:'#c05050',
    cats:{ Food:'#78a858', Gas:'#c85040', Car:'#b07830', Boat:'#509880', Tools:'#c86830', Home:'#a89840', Entertainment:'#b06070', Health:'#609878', Other:'#988060' },
  },
  jurassicpark: {
    label:'Gold', shortLabel:'Gold',
    ..._D,
    accent:'#b8a048', accent2:'#b06040', success:'#5aaa40', warn:'#c8a020', danger:'#c84030',
    cats:{ Food:'#5aaa40', Gas:'#c84030', Car:'#c8a020', Boat:'#409870', Tools:'#c86020', Home:'#80a830', Entertainment:'#a07020', Health:'#50a860', Other:'#788858' },
  },
  darkslate: {
    label:'Slate', shortLabel:'Slate',
    ..._D,
    accent:'#8890a0', accent2:'#7a8090', success:'#8890a0', warn:'#c0a038', danger:'#c05050',
    grad:'linear-gradient(135deg, #1c2028 0%, #8890a0 100%)',
    cats:{ Food:'#7888a0', Gas:'#c05858', Car:'#6878a8', Boat:'#5888a0', Tools:'#b07840', Home:'#788888', Entertainment:'#887898', Health:'#5898a8', Other:'#787880' },
  },
  lux: {
    label:'Obsidian', shortLabel:'Obsidian',
    bg:'#0c0d10', surface:'#15171c', surface2:'#1e2128', card:'#16181d',
    text:'#eceef2', muted:'#8a8f9c', border:'rgba(212,175,98,.16)',
    accent:'#1fa97a', accent2:'#d4af62', success:'#2bbd86', warn:'#d4af62', danger:'#d6614e',
    grad:'linear-gradient(135deg, #15171c 0%, #1fa97a 100%)', font:'default',
    cats:{ Food:'#1fa97a', Gas:'#d6614e', Car:'#5b8bb0', Boat:'#3f9aa8', Tools:'#d4af62', Home:'#7ca25a', Entertainment:'#9a7cc0', Health:'#4f9ab0', Other:'#8a8f9c' },
  },
  auto: { label:'Auto (System)', shortLabel:'Auto', ..._D, accent:'#62b898', accent2:'#a07858', success:'#62b898', warn:'#c0a038', danger:'#c05050', grad:'linear-gradient(135deg, #283530 0%, #62b898 100%)' },
  custom: {
    label:'Custom', shortLabel:'Custom',
    ..._D,
    accent:'#62b898', accent2:'#62b898', success:'#62b898', warn:'#c0a038', danger:'#c05050',
    grad:'linear-gradient(135deg, #242425 0%, #62b898 100%)',
  },
  customlight: {
    label:'Custom', shortLabel:'Custom',
    bg:'#f5f5f7', surface:'#ffffff', surface2:'#ececef', card:'#ffffff',
    text:'#1d1d1f', muted:'#5b5b60', border:'#e3e3e6', light:true, font:'default',
    accent:'#5ab592', accent2:'#5ab592', success:'#5ab592', warn:'#a08030', danger:'#c05050',
    grad:'linear-gradient(135deg, #d8d8d5 0%, #5ab592 100%)',
  },
  // ── Light mode accent variants ──────────────────────────────────────────
  lightsky: {
    label:'Sky', shortLabel:'Sky',
    bg:'#f5f5f7', surface:'#ffffff', surface2:'#ececef', card:'#ffffff',
    accent:'#5492bc', accent2:'#c07840', success:'#2e9a68', warn:'#b07800', danger:'#a84040',
    grad:'linear-gradient(135deg, #1a304a 0%, #5492bc 100%)',
    text:'#1d1d1f', muted:'#5b5b60', border:'#e3e3e6', light:true, font:'default',
    cats:{ Food:'#2e9a68', Gas:'#a84040', Car:'#5492bc', Boat:'#2888a8', Tools:'#986030', Home:'#608038', Entertainment:'#7848a8', Health:'#3888a0', Other:'#606078' },
  },
  lightrose: {
    label:'Rose', shortLabel:'Rose',
    bg:'#f5f5f7', surface:'#ffffff', surface2:'#ececef', card:'#ffffff',
    accent:'#b05878', accent2:'#987838', success:'#2ea870', warn:'#988018', danger:'#a84040',
    grad:'linear-gradient(135deg, #4a1a2c 0%, #b05878 100%)',
    text:'#1d1d1f', muted:'#5b5b60', border:'#e3e3e6', light:true, font:'default',
    cats:{ Food:'#2ea870', Gas:'#a84040', Car:'#4858a8', Boat:'#308898', Tools:'#986030', Home:'#608038', Entertainment:'#b05878', Health:'#308898', Other:'#606078' },
  },
  lightsand: {
    label:'Sand', shortLabel:'Sand',
    bg:'#f5f5f7', surface:'#ffffff', surface2:'#ececef', card:'#ffffff',
    accent:'#a8843c', accent2:'#c05830', success:'#2ea870', warn:'#988018', danger:'#a84040',
    grad:'linear-gradient(135deg, #4a3010 0%, #a8843c 100%)',
    text:'#1d1d1f', muted:'#5b5b60', border:'#e3e3e6', light:true, font:'default',
    cats:{ Food:'#2ea870', Gas:'#a84040', Car:'#4858a0', Boat:'#308898', Tools:'#a8843c', Home:'#608038', Entertainment:'#804898', Health:'#308898', Other:'#606078' },
  },
  amber: {
    label:'Jurassic III · Amber', shortLabel:'Amber', mascot:'./amber-fossil.webp',
    bg:'#fbf7ed', surface:'#fffdf7', surface2:'#f0ecdf', card:'#fffdf7',
    accent:'#984606', accent2:'#245529', action:'#17431e', success:'#28652c', warn:'#974700', danger:'#ad3228',
    text:'#142e18', muted:'#4d5946', border:'#d6d7c5', light:true, font:'system',
    cats:{ Food:'#396036', Gas:'#a35621', Car:'#475a6c', Boat:'#396b70', Tools:'#946113', Home:'#5d632f', Entertainment:'#795078', Health:'#22695d', Other:'#56594e' },
  },
  lightsilver: {
    label:'Silver', shortLabel:'Silver',
    bg:'#f5f5f7', surface:'#ffffff', surface2:'#ececef', card:'#ffffff',
    accent:'#70788a', accent2:'#8a8080', success:'#4a9870', warn:'#988018', danger:'#a84040',
    grad:'linear-gradient(135deg, #282c38 0%, #70788a 100%)',
    text:'#1d1d1f', muted:'#5b5b60', border:'#e3e3e6', light:true, font:'default',
    cats:{ Food:'#4a9870', Gas:'#a84040', Car:'#5068a0', Boat:'#407890', Tools:'#986030', Home:'#608038', Entertainment:'#706890', Health:'#407890', Other:'#606078' },
  },
  // ── Pokémon themes ──────────────────────────────────────────────────────
  gengar: {
    label:'Gengar', shortLabel:'Gengar', pokemon:true, mascot:'./poke-gengar.gif',
    tagline:'DEBT DIES<br>IN THE DARK.', splashTagline:'Ghost-type budgeting.',
    bg:'#110f19', surface:'#1c1828', surface2:'#2d2540', card:'#211c30',
    text:'#f4f1fb', muted:'#afa5c6', border:'#39324d',
    accent:'#bc9aff', accent2:'#8ca0fa', success:'#67dabc', warn:'#ebc980', danger:'#fa879c',
    gl1:'rgba(179,136,255,.95)', gl2:'rgba(236,90,210,.85)',
    grad:'linear-gradient(135deg, #2a2236 0%, #b388ff 100%)', font:'default',
    cats:{ Food:'#b388ff', Gas:'#ff6b6b', Car:'#7c8cff', Boat:'#5fd6c0', Tools:'#d9a520', Home:'#9a7cff', Entertainment:'#e07cd0', Health:'#5fb6e0', Other:'#9a8fb0' },
  },
  bloodmoon: {
    label:'Blood Moon', shortLabel:'Blood Moon', pokemon:true, mascot:'./poke-gengar.gif',
    tagline:'DEBT DIES<br>IN THE DARK.', splashTagline:'Ghost-type budgeting.',
    bg:'#0d0b17', surface:'#181525', surface2:'#231c36', card:'#181525',
    text:'#f8f6ff', muted:'#beb7d0', border:'#352e46', font:'system',
    accent:'#c9a8ff', accent2:'#83eadc', success:'#83eadc', warn:'#ebc980', danger:'#ff889f',
    cats:{ Food:'#83eadc', Gas:'#fa96b8', Car:'#a9b9ff', Boat:'#5fd6c0', Tools:'#d9a520', Home:'#a8b8ff', Entertainment:'#c9a8ff', Health:'#5fb6e0', Other:'#aba3c1' },
  },
  charizard: {
    label:'Charizard', shortLabel:'Charizard', pokemon:true, mascot:'./poke-charizard.gif',
    tagline:'REDUCE IT<br>TO ASH.', splashTagline:'Burn through debt.',
    bg:'#1b1410', surface:'#291e17', surface2:'#39291f', card:'#30231b',
    text:'#f4eee8', muted:'#bdaa9c', border:'#513d2e',
    accent:'#f0ac7b', accent2:'#dec08d', success:'#93c4a3', warn:'#dec08d', danger:'#ed9999',
    gl1:'rgba(255,90,40,.95)', gl2:'rgba(255,200,70,.85)',
    grad:'linear-gradient(135deg, #291e17 0%, #a8542c 100%)', font:'default',
    cats:{ Food:'#ffb14d', Gas:'#ff5a3c', Car:'#ff7a3c', Boat:'#5fc0d6', Tools:'#e0a020', Home:'#ff9a52', Entertainment:'#e07cd0', Health:'#5fb6e0', Other:'#b29a8c' },
    action:'#a8542c',
  },
  squirtle: {
    label:'Squirtle', shortLabel:'Squirtle', pokemon:true, mascot:'./poke-squirtle.gif',
    tagline:'WASH AWAY<br>YOUR DEBT.', splashTagline:'Make it rain.',
    bg:'#111a22', surface:'#192731', surface2:'#243744', card:'#1e2e3a',
    text:'#eaf2f6', muted:'#a4b8c4', border:'#354e5e',
    accent:'#8ac7e2', accent2:'#a0d4d6', success:'#92c8ad', warn:'#ddc58d', danger:'#ed9b9b',
    gl1:'rgba(70,166,236,.95)', gl2:'rgba(120,235,235,.85)',
    grad:'linear-gradient(135deg, #192731 0%, #286682 100%)', font:'default',
    cats:{ Food:'#46a6ec', Gas:'#ff6b6b', Car:'#5a7cf0', Boat:'#46c0ec', Tools:'#e0a020', Home:'#52c0a0', Entertainment:'#9a7cff', Health:'#46a6ec', Other:'#8aa4b1' },
    action:'#286682',
  },
  // ── Sports team themes ──────────────────────────────────────────────────
  bears: {
    label:'Chicago Bears', shortLabel:'Bears', team:true, mascot:'./team-bears.png',
    tagline:'BEAR DOWN<br>ON YOUR BUDGET.', splashTagline:'Bear Down, Chicago.',
    bg:'#0d1622', surface:'#152336', surface2:'#23364b', card:'#192a3e',
    text:'#edf0f4', muted:'#a3afbf', border:'#304054',
    accent:'#ffa876', accent2:'#91bded', success:'#83c7a5', warn:'#dcbb7c', danger:'#ef9494',
    gl1:'rgba(227,90,35,.95)', gl2:'rgba(95,150,235,.85)',
    grad:'linear-gradient(135deg, #172333 0%, #b6532e 100%)', font:'system',
    cats:{ Food:'#e35a23', Gas:'#ff6b6b', Car:'#5a7cf0', Boat:'#46c0ec', Tools:'#e0a020', Home:'#e8852a', Entertainment:'#9a7cff', Health:'#46a6ec', Other:'#8b97ad' },
    action:'#b6532e',
  },
  dodgers: {
    label:'LA Dodgers', shortLabel:'Dodgers', team:true, mascot:'./team-dodgers.png',
    tagline:'THINK BLUE,<br>SPEND LESS.', splashTagline:'It’s time for Dodger baseball.',
    bg:'#101b29', surface:'#172638', surface2:'#213349', card:'#1c2d40',
    text:'#edf2f7', muted:'#a0b0c4', border:'#30455a',
    accent:'#8ab9e8', accent2:'#e4a1a4', success:'#83c7a5', warn:'#dcc18a', danger:'#ef9494',
    gl1:'rgba(58,134,214,.95)', gl2:'rgba(239,62,66,.85)',
    grad:'linear-gradient(135deg, #172638 0%, #285e99 100%)', font:'system',
    cats:{ Food:'#3a86d6', Gas:'#ef3e42', Car:'#5a7cf0', Boat:'#46c0ec', Tools:'#e0a020', Home:'#52a0d6', Entertainment:'#9a7cff', Health:'#46a6ec', Other:'#8ba0bd' },
    action:'#285e99',
  },
  knights: {
    label:'Vegas Golden Knights', shortLabel:'Knights', team:true, mascot:'./team-knights.png',
    tagline:'GO KNIGHT<br>OR GO HOME.', splashTagline:'Knights of the realm.',
    bg:'#151719', surface:'#1e2226', surface2:'#2d3236', card:'#24282c',
    text:'#eff0ee', muted:'#a7afb7', border:'#373e48',
    accent:'#e4c583', accent2:'#c6aeb4', success:'#87c2a3', warn:'#d3bb87', danger:'#e69aa5',
    gl1:'rgba(193,164,99,.98)', gl2:'rgba(200,16,46,.85)',
    grad:'linear-gradient(135deg, #20252c 0%, #796132 100%)', font:'system',
    cats:{ Food:'#c1a463', Gas:'#c8102e', Car:'#5a7cf0', Boat:'#46c0ec', Tools:'#d8b66a', Home:'#a0894f', Entertainment:'#9a7cff', Health:'#46a6ec', Other:'#99a1a6' },
    action:'#796132',
  },
  celtics: {
    label:'Boston Celtics', shortLabel:'Celtics', team:true, mascot:'./team-celtics.png',
    tagline:'BUDGET<br>DIFFERENT HERE.', splashTagline:'Banner 18.',
    bg:'#111b17', surface:'#19271f', surface2:'#23352c', card:'#1d2e25',
    text:'#eef2ef', muted:'#a0b5a8', border:'#34493d',
    accent:'#88c7a9', accent2:'#d5bb87', success:'#88c7a9', warn:'#d5bb87', danger:'#ec9999',
    gl1:'rgba(33,176,102,.95)', gl2:'rgba(186,150,83,.85)',
    grad:'linear-gradient(135deg, #19271f 0%, #256747 100%)', font:'system',
    cats:{ Food:'#21b066', Gas:'#ff6b6b', Car:'#5a7cf0', Boat:'#46c0ec', Tools:'#ba9653', Home:'#2bbf74', Entertainment:'#9a7cff', Health:'#46a6ec', Other:'#87a492' },
    action:'#256747',
  },
};

let CAT_COLORS = {
  Food:          '#4ecb8d',
  Gas:           '#f76a6a',
  Car:           '#7c6af7',
  Boat:          '#4ecbcb',
  Tools:         '#f7936a',
  Home:          '#8dcb4e',
  Entertainment: '#f76ab5',
  Health:        '#4eaecb',
  Gambling:      '#f0b44d',
  Other:         '#9896a4',
};

// ── empty state ────────────────────────────────────────────────────────────
function emptyState(title, hint = '') {
  return `<div class="empty-state">
    <img src="${mascotSrc()}" class="empty-dob" alt="">
    <div class="empty-title">${title}</div>
    ${hint ? `<div class="empty-hint">${hint}</div>` : ''}
  </div>`;
}

// ── haptic feedback ────────────────────────────────────────────────────────
// Global on/off (default on). A light single tap-tick from the global listener
// and a handler's own light tick for the same gesture are coalesced so a tap
// never stutters; multi-pulse confirmation patterns (add/delete/milestone)
// always fire, so you still feel the press-tick + the result.
function _hapticsOn() { return loadSettings().hapticsOff !== true; }
let _lastHapticTs = 0;
function haptic(pattern = [10]) {
  if (!_hapticsOn()) return;
  if (!navigator.vibrate) return;
  const now = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
  const isLight = Array.isArray(pattern) ? (pattern.length === 1 && pattern[0] <= 12) : (pattern <= 12);
  if (isLight && (now - _lastHapticTs) < 130) return;   // dedupe redundant light ticks
  _lastHapticTs = now;
  try { navigator.vibrate(pattern); } catch(e) {}
}

// One delegated listener gives every control a subtle tap-tick, so the whole app
// feels responsive without wiring haptics into each handler. Fires on pointerdown
// for immediacy; only for deliberate controls (not scrollable rows). Attached once.
let _tapHapticsBound = false;
function initTapHaptics() {
  if (_tapHapticsBound) return;
  _tapHapticsBound = true;
  document.addEventListener('pointerdown', e => {
    const el = e.target.closest('button, [role="button"], input[type="checkbox"], input[type="radio"], select, .nav-btn, .dawg-nav-btn');
    if (!el || el.disabled || el.getAttribute('aria-disabled') === 'true') return;
    haptic([5]);
  }, { capture: true, passive: true });
}

// ── audio ──────────────────────────────────────────────────────────────────
window.AudioContext = window.AudioContext || window.webkitAudioContext;
let _audioCtx = null;
function getAudio() { return _audioCtx || (_audioCtx = new AudioContext()); }

function playSound(type) {
  if (localStorage.getItem('sounds') === 'off') return;
  try {
    const ctx = getAudio();
    function note(freq, start, dur) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'triangle';
      o.frequency.value = freq;
      g.gain.setValueAtTime(0.25, ctx.currentTime + start);
      g.gain.linearRampToValueAtTime(0, ctx.currentTime + start + dur);
      o.connect(g); g.connect(ctx.destination);
      o.start(ctx.currentTime + start);
      o.stop(ctx.currentTime + start + dur + 0.05);
    }
    if (type === 'income') {
      note(523, 0, .08); note(659, .08, .08); note(784, .16, .15);
    } else {
      note(494, 0, .12); note(392, .12, .12); note(330, .24, .15); note(262, .39, .2);
    }
  } catch(e) {}
}

// ── roasts ─────────────────────────────────────────────────────────────────
const ROASTS = [
  "That's me money you're wasting on {cat}!",
  "You spent HOW MUCH on {cat}?! Me claws are shaking!",
  "I've seen barnacles with better budgets!",
  "Are ye made of money?! Because I'm not!",
  "Every dollar on {cat} is a dollar I could've had!",
  "SpongeBob spends less than you!",
  "That category is hemorrhaging money!",
  "I'm not cheap — YOU'RE irresponsible!",
];

function showRoast(msg) {
  const el = document.createElement('div');
  el.className = 'roast-toast';
  el.textContent = '🦀 ' + msg;
  const existingToasts = document.querySelectorAll('.roast-toast, .alert-toast');
  const offset = existingToasts.length * 60;
  el.style.top = `calc(var(--topbar-h, 56px) + var(--safe-top, 0px) + 12px + ${offset}px)`;
  document.body.appendChild(el);
  setTimeout(() => {
    el.classList.add('toast-dismiss');
    setTimeout(() => el.remove(), 260);
  }, 3500 - 260);
}

function checkRoast(category) {
  const m = localMonthKey();
  const total = state.transactions
    .filter(t => t.type === 'expense' && t.category === category && t.date.startsWith(m))
    .reduce((s, t) => s + t.amount, 0);
  const limit = parseFloat(state.budgets[category] || 0);
  if (!limit) return;
  if (total > limit) {
    const quip = ROASTS[Math.floor(Math.random() * ROASTS.length)].replace('{cat}', category);
    showRoast(quip);
  }
}

// ── paycheck schedule helpers ──────────────────────────────────────────────
function _nextPayDate(dateStr, frequency) {
  const d = new Date(dateStr + 'T00:00:00');
  switch (frequency) {
    case 'weekly':       d.setDate(d.getDate() + 7);  break;
    case 'biweekly':     d.setDate(d.getDate() + 14); break;
    case 'semimonthly':
      if (d.getDate() < 15) d.setDate(15);
      else { d.setMonth(d.getMonth() + 1); d.setDate(1); }
      break;
    case 'monthly':      d.setMonth(d.getMonth() + 1); break;
    default:             d.setDate(d.getDate() + 14);
  }
  return d.toISOString().slice(0, 10);
}

function _payMonthlyMultiplier(frequency) {
  return { weekly: 4.33, biweekly: 2.167, semimonthly: 2, monthly: 1 }[frequency] || 2.167;
}

// ── Gross-to-net paycheck estimator ────────────────────────────────────────
function _estimateNetPay({ gross, frequency, filingStatus, stateTaxPct, pretaxDeductions }) {
  const periods = { weekly:52, biweekly:26, semimonthly:24, monthly:12 }[frequency] || 26;
  const annualGross   = gross * periods;
  const annualPreTax  = pretaxDeductions * periods;
  const stdDeduction  = filingStatus === 'married' ? 30000 : 15000;
  const taxableIncome = Math.max(0, annualGross - stdDeduction - annualPreTax);

  // 2025 US federal income tax brackets
  const brackets = filingStatus === 'married'
    ? [[23850,.10],[96950,.12],[206700,.22],[394600,.24],[501050,.32],[751600,.35],[Infinity,.37]]
    : [[11925,.10],[48475,.12],[103350,.22],[197300,.24],[250525,.32],[626350,.35],[Infinity,.37]];
  let annualFed = 0, prev = 0;
  for (const [limit, rate] of brackets) {
    if (taxableIncome <= prev) break;
    annualFed += Math.min(taxableIncome - prev, limit - prev) * rate;
    prev = limit;
  }

  const perCheckFed   = annualFed / periods;
  const fica          = gross * 0.0765;           // SS 6.2% + Medicare 1.45%
  const stateTax      = gross * (stateTaxPct / 100);
  const net           = Math.max(0, gross - perCheckFed - fica - stateTax - pretaxDeductions);
  return { gross, perCheckFed, fica, stateTax, pretaxDeductions, net };
}

// ── Transaction animations ─────────────────────────────────────────────────
// Expense = evil doberman, Income = hype doberman, Paycheck = extra hype
const _EXPENSE_MSGS = [
  "Woof. Wallet just got bitten.",
  "Ruff. Another one gone.",
  "Budget took damage. Oof.",
  "The dawg is not pleased.",
  "Money out. Dawg growling.",
  "Another bite out of the bag.",
];
const _INCOME_MSGS = [
  "Ka-ching! Secured.",
  "Dawg eatin' good!",
  "Money in the bag!",
  "The dawg gets paid.",
  "Secured. No cap.",
  "Stack it up, dawg.",
];
const _PAYCHECK_MSGS = [
  "PAYDAY DROPPED!",
  "THE CHECK CLEARED!",
  "GET PAID, DAWG.",
  "PAYCHECK HIT DIFFERENT.",
  "DIRECT DEPOSIT SECURED.",
];

const _TRANSFER_MSGS = [
  'TRANSFER SENT.',
  'FUNDS MOVED.',
  'ACCOUNTS SYNCED.',
  'MONEY SHIFTED.',
];

function _escHtml(s) {
  return String(s).replace(/[&<>"']/g, c =>
    ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
}

// acctId — the account the transaction was posted to. Defaults to the current one.
// It matters because the skinned animation leads with the balance, and
// _postTxnToAccount() leaves the current account's balance untouched when the
// transaction belongs to a different account: counting a balance that didn't move
// would be a lie.
function showRobbery(amount, desc, acctId, cat) { _showTxnAnim('expense', amount, desc, acctId, cat); }
function showPayday(amount, desc, acctId, cat)  { _showTxnAnim('income',  amount, desc, acctId, cat); }
function showTransfer(amount, desc, acctId, cat) { _showTxnAnim('transfer', amount, desc, acctId, cat); }

// ── Skinned transaction animation ────────────────────────────────────────────
// Leads with the balance and counts to it, rather than the terminal card the
// standard themes use. Skins only — the themed flavour text and the per-terminal
// shell syntax are part of the standard themes' identity and stay untouched.
function _txnAnimSkinnedCard(type, amount, desc, sameAcct, accent, cat) {
  const isExpense  = type === 'expense';
  const isTransfer = type === 'transfer';
  const { income, expense } = totals();
  const after  = (state.startingBalance || 0) + income - expense;
  // The transaction is already saved by the time this runs, so `after` is the
  // truth and the starting figure is derived by reversing the delta.
  const before = isExpense || isTransfer ? after + amount : after - amount;
  const signed = `${isExpense || isTransfer ? '−' : '+'}${fmt(amount)}`;
  // Category is passed in explicitly. It was briefly read off the last row in
  // state.transactions, which only holds while the animation fires immediately
  // after a push — any other caller would have shown the previous entry's
  // category, which is worse than showing none.
  const shownCat = cat && cat !== 'Transfer' && cat !== 'Payment' ? _escHtml(cat) : '';
  const memo     = (desc && desc !== '—') ? _escHtml(desc) : '';
  const chip     = [shownCat, memo].filter(Boolean).join(' · ');

  const label = !sameAcct ? 'Saved' : isTransfer ? 'Balance after transfer' : 'New balance';

  return `
    <div class="txn-anim-card txn-a-card">
      <div class="txn-a-lbl">${label}</div>
      ${sameAcct
        ? `<div class="txn-a-bal money" data-txn-count
                data-from="${before}" data-to="${after}">${fmt(after)}</div>`
        : `<div class="txn-a-bal money">${signed}</div>`}
      ${sameAcct ? `<div class="txn-a-delta money" style="color:${accent}">${signed}</div>` : ''}
      ${chip ? `<div class="txn-a-chip">${chip}</div>` : ''}
      <div class="txn-anim-progress"><div class="txn-anim-progress-bar"></div></div>
    </div>`;
}

// Count the balance figure from its old value to its new one.
// The destination is already in the DOM before this runs, so if frames never
// arrive (backgrounded tab, reduced-motion renderer) the figure still reads
// correctly instead of freezing on the previous balance.
function _runTxnCount(el) {
  const node = el.querySelector('[data-txn-count]');
  if (!node) return;
  const from = parseFloat(node.dataset.from), to = parseFloat(node.dataset.to);
  if (!isFinite(from) || !isFinite(to)) return;
  if (document.body.classList.contains('fx-reduced') ||
      matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const DUR = 760, start = performance.now() + 90;
  const ease = x => 1 - Math.pow(1 - x, 3);
  const step = now => {
    const p = Math.min(1, Math.max(0, (now - start) / DUR));
    node.textContent = fmt(from + (to - from) * ease(p));
    if (p < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

function _showPaycheckToast(amount) {
  // Auto-paycheck fires from _checkPaychecks — reuse the full anim
  _showTxnAnim('income', amount, 'Paycheck');
}

// Per-theme flavor for the transaction "terminal boot" animation.
// Pokémon themes → eerie on-theme lines (no glitch); terminal themes → that shell's syntax; everything else → default DAWG.
function _txnFlavor(isExpense, isTransfer, isPaycheck) {
  const theme = loadSettings().theme || 'dark';
  const t = THEMES[theme] || {};
  const k = isExpense ? 'expense' : isTransfer ? 'transfer' : 'income';

  const POKE = {
    gengar:{ expense:['the shadows stir…','draining your wallet…','it hides in your shadow'],
             income:['a presence lingers…','tribute accepted…','the dark provides'],
             transfer:['the shadows stir…','phasing funds across…','now you see it…'] },
    charizard:{ expense:['embers wake…','scorching the ledger…','reduced to ash'],
                income:['the flame is fed…','fuel secured…','the fire grows'],
                transfer:['embers wake…','carrying the flame…','spreading the burn'] },
    squirtle:{ expense:['the tide turns…','washing it away…','swallowed by the deep'],
               income:['the current returns…','the well fills…','the tide brings plenty'],
               transfer:['the tide turns…','redirecting the current…','it flows elsewhere'] }
  };
  const lines = POKE[theme === 'bloodmoon' ? 'gengar' : theme];
  if (t.pokemon && lines) {
    const p = lines[k];
    return { title:`${theme}:~$`, prompt:'&gt;', cmt:'//', ok:'',
      l1:p[0], l2:p[1], headline:p[2], calm:false, cmtMemo:true,
      sprite: t.mascot ? `<img class="txn-term-spr" src="${t.mascot}" alt="">` : '' };
  }

  const TERM = {
    vscode:    { title:'budget.py',           prompt:'&gt;&gt;&gt;', cmt:'#',  lang:'py' },
    powershell:{ title:'PS budgetdawgs&gt;',  prompt:'PS&gt;',        cmt:'#',  lang:'ps' },
    cmd:       { title:'C:\\budgetdawgs&gt;', prompt:'&gt;',          cmt:'::', lang:'cmd'},
    kali:      { title:'┌──(kali㉿dawgs)',    prompt:'$',            cmt:'#',  lang:'bash'},
    mintlinux: { title:'dawgs@mint:~$',       prompt:'$',            cmt:'#',  lang:'bash'},
    ubuntu:    { title:'dawgs@ubuntu:~$',     prompt:'$',            cmt:'#',  lang:'bash'}
  };
  if (TERM[theme]) {
    const c = TERM[theme]; let l1, l2;
    if (c.lang === 'py')       { l1=`<span class="txn-kw">auth</span>.session()`; l2=`<span class="txn-kw">ledger</span>.post(<span class="txn-str">"${k}"</span>)`; }
    else if (c.lang === 'ps')  { const v = isExpense?'New-Expense':isTransfer?'Move-Funds':'Add-Income'; l1=`<span class="txn-kw">$s</span> = Connect-Budget`; l2=`<span class="txn-kw">${v}</span> -Amount`; }
    else if (c.lang === 'cmd') { l1=`auth.exe /session`; l2=`post <span class="txn-kw">${k.toUpperCase()}</span>`; }
    else                       { l1=`./auth <span class="txn-kw">--session</span>`; l2=`budget post <span class="txn-kw">--${k}</span>`; }
    const hl = isExpense ? 'posted to ledger' : isTransfer ? 'moved between accounts' : 'funds received';
    return { title:c.title, prompt:c.prompt, cmt:c.cmt, ok:' <span class="txn-ok">ok</span>',
      l1, l2, headline:hl, calm:false, cmtMemo:true, sprite:'' };
  }

  // Default DAWG (and any other theme) — original behavior
  const verb = isTransfer ? 'transfer' : isPaycheck ? 'deposit' : isExpense ? 'expense' : 'income';
  return { title:'budgetdawgs:~$', prompt:'&gt;', cmt:'//', ok:' <span class="txn-ok">ok</span>',
    l1:'auth session…', l2:`posting ${verb}…`, headline:null, calm:false, cmtMemo:false, sprite:'' };
}

function _showTxnAnim(type, amount, desc, acctId, cat) {
  document.getElementById('txn-anim')?.remove();
  if (!loadSettings().transactionEffects || _reduceMotion()) {
    showAlert(`${type === 'transfer' ? 'Transfer recorded' : type === 'income' ? 'Income added' : 'Expense added'} · ${fmt(amount)}`);
    return;
  }

  const isExpense  = type === 'expense';
  const isTransfer = type === 'transfer';
  const isPaycheck = !isExpense && !isTransfer && /paycheck|pay.?check|direct.?deposit|payday|salary|wages|payroll/i.test(desc || '');
  const variant    = isPaycheck ? 'paycheck' : type;

  const msgs     = isTransfer ? _TRANSFER_MSGS : isPaycheck ? _PAYCHECK_MSGS : (isExpense ? _EXPENSE_MSGS : _INCOME_MSGS);
  const amtStr   = isTransfer ? fmt(amount) : `${isExpense ? '−' : '+'}${fmt(amount)}`;

  // ── Terminal Boot: a mini command log types itself out, then the amount ──
  const accent = isExpense ? 'var(--danger)' : isTransfer ? 'var(--accent)' : isPaycheck ? '#ffd60a' : 'var(--success)';
  const fl       = _txnFlavor(isExpense, isTransfer, isPaycheck);
  const headline = fl.headline || msgs[Math.floor(Math.random() * msgs.length)];
  const memo     = (desc && desc !== '—') ? _escHtml(desc) : '';

  // line delays (seconds) — memo line is optional, so timings shift when absent
  const dMemo = memo ? '0.78s' : null;
  const dBig  = memo ? '1.12s' : '0.78s';
  const dMsg  = memo ? '1.46s' : '1.12s';

  const memoLine = memo
    ? (fl.cmtMemo
        ? `<div class="txn-tline" style="--d:${dMemo}"><span class="txn-cmt">${fl.cmt} ${memo}</span></div>`
        : `<div class="txn-tline" style="--d:${dMemo}">&gt; memo: ${memo}</div>`)
    : '';

  const skinned = !!activeSkin();

  const el = document.createElement('div');
  el.id        = 'txn-anim';
  el.className = `txn-anim txn-anim--${variant}${skinned ? ' txn-anim--a' : ''}`;
  el.style.setProperty('--txn-accent', accent);
  el.innerHTML = skinned
    ? _txnAnimSkinnedCard(type, amount, desc,
        acctId === undefined || acctId === currentAccountId, accent, cat)
    : `
    <div class="txn-anim-card txn-term">
      <div class="txn-term-bar">
        <span class="txn-term-dot"></span><span class="txn-term-dot"></span><span class="txn-term-dot"></span>
        <span class="txn-term-title">${fl.title}</span>${fl.sprite}
      </div>
      <div class="txn-term-body">
        <div class="txn-tline" style="--d:.06s">${fl.prompt} ${fl.l1}${fl.ok}</div>
        <div class="txn-tline" style="--d:.42s">${fl.prompt} ${fl.l2}${fl.ok}</div>
        ${memoLine}
        <div class="txn-tbig${fl.calm ? ' txn-tbig--calm' : ''}" style="--d:${dBig}"><span class="txn-tamt">${amtStr}</span><span class="txn-tcur">▋</span></div>
        <div class="txn-tline txn-tmsg" style="--d:${dMsg}">${fl.cmt} ${_escHtml(headline)}</div>
      </div>
      <div class="txn-anim-progress"><div class="txn-anim-progress-bar"></div></div>
    </div>`;

  document.body.appendChild(el);
  if (skinned) _runTxnCount(el);

  // The counting card says what it needs to in well under the terminal's runtime.
  const dur = skinned ? (isPaycheck ? 2600 : 2100) : (isPaycheck ? 3600 : 2700);
  requestAnimationFrame(() => {
    const bar = el.querySelector('.txn-anim-progress-bar');
    if (bar) { bar.style.transition = `width ${dur}ms linear`; bar.style.width = '0%'; }
  });

  const timer = setTimeout(() => _dismissTxnAnim(el), dur);
  el.addEventListener('click', () => { clearTimeout(timer); _dismissTxnAnim(el); }, { once: true });
}

function _dismissTxnAnim(el) {
  if (!el?.isConnected) return;
  el.classList.add('txn-anim--out');
  setTimeout(() => el?.remove(), 380);
}

let _paychecksRunning = false;
async function _checkPaychecks() {
  // Fires on every window focus — bail if a prior run is still awaiting, or two
  // concurrent runs read the same un-persisted schedule and post duplicate paychecks.
  if (_paychecksRunning) return;
  _paychecksRunning = true;
  try {
  const today = new Date(); today.setHours(0,0,0,0);
  const todayStr = localDateStr(today);
  let changed = false;
  for (const acct of state.accounts) {
    if (acct.archived) continue;
    const ps = acct.paySchedule;
    if (!ps?.enabled || !ps.amount || !ps.nextPayDate) continue;
    // Process all missed pay dates up to and including today. Guard caps catch-up at
    // 600 periods so a stale/garbled nextPayDate (e.g. an old backup) can't flood the ledger.
    let guard = 0;
    while (ps.nextPayDate <= todayStr && ps.lastAutoAdded !== ps.nextPayDate && guard++ < 600) {
      const payDate = ps.nextPayDate; // capture before advancing
      const prevId = currentAccountId;
      // Post net paycheck to the source account
      currentAccountId = acct.id;
      _loadAccountData(acct.id);
      await api.addTransaction({
        type: 'income', amount: ps.amount,
        description: ps.description || 'Paycheck',
        category: 'Income', date: payDate, account: acct.id,
      });
      currentAccountId = prevId;
      _loadAccountData(prevId);
      // Auto-contribute to linked retirement accounts
      const linkedRetire = state.accounts.filter(ra =>
        !ra.archived && RETIRE_TYPES.includes(ra.type) && ra.linkedPaycheckAcctId === acct.id
      );
      for (const retAcct of linkedRetire) {
        const gross     = ps.grossAmount || 0;
        const empAmt    = +((gross * (retAcct.myContribPct    || 0) / 100) + (retAcct.myContribAmt    || 0)).toFixed(2);
        const matchAmt  = +((gross * (retAcct.employerMatchPct || 0) / 100) + (retAcct.employerMatchAmt || 0)).toFixed(2);
        const savedId2  = currentAccountId;
        currentAccountId = retAcct.id;
        _loadAccountData(retAcct.id);
        if (empAmt > 0) {
          await api.addTransaction({
            type: 'income', amount: empAmt,
            description: `${ps.description || 'Paycheck'} — My Contribution`,
            category: 'Income', date: payDate, account: retAcct.id,
          });
        }
        if (matchAmt > 0) {
          await api.addTransaction({
            type: 'income', amount: matchAmt,
            description: `${ps.description || 'Paycheck'} — Employer Match`,
            category: 'Income', date: payDate, account: retAcct.id,
          });
        }
        currentAccountId = savedId2;
        _loadAccountData(savedId2);
      }
      ps.lastAutoAdded = payDate;
      ps.nextPayDate   = _nextPayDate(payDate, ps.frequency);
      changed = true;
      if (acct.id === currentAccountId) _showPaycheckToast(ps.amount, ps.nextPayDate);
    }
  }
  if (changed) { await api.saveAccounts(state.accounts); render(); }
  } finally {
    _paychecksRunning = false;
  }
}

// Auto-posts standalone retirement contributions on each scheduled date (incl. missed ones).
async function _checkContributions() {
  const todayStr = today();
  let changed = false;
  for (const acct of state.accounts) {
    if (acct.archived) continue;
    if (!RETIRE_TYPES.includes(acct.type)) continue;
    const cs = acct.contribSchedule;
    if (!cs?.enabled || !cs.amount || !cs.nextDate) continue;
    let guard = 0;
    while (cs.nextDate <= todayStr && cs.lastAutoAdded !== cs.nextDate && guard++ < 600) {
      const d = cs.nextDate;
      _postTxnToAccount(acct.id, {
        type: 'income', amount: cs.amount, description: 'Scheduled contribution',
        category: 'Income', date: d, account: acct.id,
      });
      cs.lastAutoAdded = d;
      cs.nextDate = _nextPayDate(d, cs.frequency);
      changed = true;
    }
  }
  if (changed) { await api.saveAccounts(state.accounts); render(); }
}

// ── Add Contribution modal ─────────────────────────────────────────────────
function showAddContribModal(acctId) {
  if (state.accounts.find(a=>a.id===acctId)?.archived) { _toast('Restore this account before recording a contribution.'); return; }
  const acct    = state.accounts.find(a => a.id === acctId);
  const typeName = (RETIRE_LIMITS[acct?.type] || {}).label || 'Retirement';
  const todayStr = today();
  const ov = document.createElement('div');
  ov.style.cssText = 'position:fixed;inset:0;z-index:10001;background:rgba(0,0,0,.75);display:flex;align-items:flex-end;justify-content:center;padding:0';
  ov.innerHTML = `
    <div style="background:var(--card);border:1.5px solid var(--border);border-radius:22px 22px 0 0;padding:24px 20px 36px;width:100%;max-width:480px;box-shadow:0 -8px 40px rgba(0,0,0,.6)">
      <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:18px">
        <span style="font-size:1rem;font-weight:800;color:var(--text)">Add Contribution</span>
        <button id="_ac-close" style="background:none;border:none;color:var(--muted);font-size:1.4rem;cursor:pointer;line-height:1;padding:0 2px">&times;</button>
      </div>
      <p style="font-size:.78rem;color:var(--muted);margin:0 0 16px">${acct?.name} · ${typeName}</p>
      <div style="margin-bottom:12px">
        <label style="font-size:.72rem;font-weight:700;text-transform:uppercase;letter-spacing:.06em;color:var(--muted);display:block;margin-bottom:5px">Amount</label>
        <div style="position:relative">
          <span style="position:absolute;left:12px;top:50%;transform:translateY(-50%);color:var(--muted);font-size:.9rem">$</span>
          <input id="_ac-amount" type="number" inputmode="decimal" step="0.01" min="0" placeholder="0.00"
            style="width:100%;box-sizing:border-box;padding:11px 12px 11px 26px;background:var(--surface2);border:1.5px solid var(--border);border-radius:11px;color:var(--text);font-size:1rem;font-weight:700;font-family:var(--font-body);outline:none">
        </div>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:12px">
        <div>
          <label style="font-size:.72rem;font-weight:700;text-transform:uppercase;letter-spacing:.06em;color:var(--muted);display:block;margin-bottom:5px">Date</label>
          <input id="_ac-date" type="date" value="${todayStr}"
            style="width:100%;box-sizing:border-box;padding:11px 10px;background:var(--surface2);border:1.5px solid var(--border);border-radius:11px;color:var(--text);font-size:.88rem;font-family:var(--font-body);outline:none">
        </div>
        <div>
          <label style="font-size:.72rem;font-weight:700;text-transform:uppercase;letter-spacing:.06em;color:var(--muted);display:block;margin-bottom:5px">Type</label>
          <select id="_ac-type"
            style="width:100%;box-sizing:border-box;padding:11px 10px;background:var(--surface2);border:1.5px solid var(--border);border-radius:11px;color:var(--text);font-size:.88rem;font-family:var(--font-body);outline:none;cursor:pointer">
            <option value="contribution">My Contribution</option>
            <option value="match">Employer Match</option>
            <option value="rollover">Rollover</option>
            <option value="other">Other</option>
          </select>
        </div>
      </div>
      <div style="margin-bottom:20px">
        <label style="font-size:.72rem;font-weight:700;text-transform:uppercase;letter-spacing:.06em;color:var(--muted);display:block;margin-bottom:5px">Note <span style="font-weight:400">(optional)</span></label>
        <input id="_ac-note" type="text" placeholder="e.g. Bi-weekly contribution"
          style="width:100%;box-sizing:border-box;padding:11px 12px;background:var(--surface2);border:1.5px solid var(--border);border-radius:11px;color:var(--text);font-size:.88rem;font-family:var(--font-body);outline:none">
      </div>
      <button id="_ac-save" style="width:100%;padding:14px;background:var(--accent);color:var(--on-accent);border:none;border-radius:13px;font-size:.95rem;font-weight:800;cursor:pointer;font-family:var(--font-body)">Add Contribution</button>
      <div id="_ac-err" style="color:var(--danger);font-size:.78rem;text-align:center;margin-top:8px;display:none"></div>
    </div>`;
  document.body.appendChild(ov);
  const amtEl  = ov.querySelector('#_ac-amount');
  const dateEl = ov.querySelector('#_ac-date');
  const typeEl = ov.querySelector('#_ac-type');
  const noteEl = ov.querySelector('#_ac-note');
  const errEl  = ov.querySelector('#_ac-err');
  const saveBtn = ov.querySelector('#_ac-save');
  setTimeout(() => amtEl.focus(), 80);
  ov.querySelector('#_ac-close').addEventListener('click', () => ov.remove());
  ov.addEventListener('click', e => { if (e.target === ov) ov.remove(); });
  saveBtn.addEventListener('click', async () => {
    const amount = parseFloat(amtEl.value);
    if (!amount || amount <= 0) {
      errEl.textContent = 'Please enter a valid amount.';
      errEl.style.display = '';
      return;
    }
    const typeLabels = { contribution: 'My Contribution', match: 'Employer Match', rollover: 'Rollover', other: 'Contribution' };
    const desc = noteEl.value.trim() || typeLabels[typeEl.value] || 'Contribution';
    const savedId = currentAccountId;
    currentAccountId = acctId;
    _loadAccountData(acctId);
    await api.addTransaction({ type: 'income', amount, description: desc, category: 'Income', date: dateEl.value, account: acctId });
    currentAccountId = savedId;
    _loadAccountData(savedId);
    ov.remove();
    render();
  });
}

// ── utilities ──────────────────────────────────────────────────────────────
function _debounce(fn, ms = 250) {
  let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}
// Visually boost bar fill — makes small values look less empty while 100% stays 100%.
// x^0.6 curve: 10%→25%, 20%→38%, 30%→49%, 50%→66%, 75%→83%, 100%→100%
function _boostBar(pct) {
  if (pct <= 0) return 0;
  return +(Math.pow(Math.min(pct, 100) / 100, 0.6) * 100).toFixed(1);
}

async function _hashPin(pin) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('dawg:' + pin));
  return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2,'0')).join('');
}

function manageModalFocus(overlay, initial, dismiss) {
  const previous = document.activeElement;
  const background = document.getElementById('app');
  const wasInert = background?.inert;
  if (background && !background.contains(overlay)) background.inert = true;
  const dialog = overlay.querySelector('[role="dialog"]') || overlay.firstElementChild;
  dialog?.setAttribute('role', 'dialog');
  dialog?.setAttribute('aria-modal', 'true');
  if (dialog) dialog.tabIndex = -1;
  const keys = e => {
    if (e.key === 'Escape') { e.preventDefault(); dismiss(); return; }
    if (e.key !== 'Tab') return;
    const items = [...overlay.querySelectorAll('button, input, select, a[href], [tabindex="0"]')]
      .filter(el => !el.disabled && el.getClientRects().length);
    const first = items[0], last = items[items.length - 1];
    if (!first) { e.preventDefault(); dialog?.focus(); }
    else if (e.shiftKey && (document.activeElement === first || !overlay.contains(document.activeElement))) {
      e.preventDefault(); last.focus();
    } else if (!e.shiftKey && (document.activeElement === last || !overlay.contains(document.activeElement))) {
      e.preventDefault(); first.focus();
    }
  };
  overlay.addEventListener('keydown', keys);
  (initial || dialog)?.focus({ preventScroll: true });
  return () => {
    overlay.removeEventListener('keydown', keys);
    if (background) background.inert = wasInert;
    if (previous?.isConnected) previous.focus({ preventScroll: true });
  };
}

function showConfirmModal({ title, message, confirmText = 'Confirm', cancelText = 'Cancel', danger = false, onConfirm, onCancel, extraAction } = {}) {
  const ov = document.createElement('div');
  ov.className='everyday-confirm';
  ov.style.cssText = 'position:fixed;inset:0;z-index:10001;background:rgba(0,0,0,.75);display:flex;align-items:center;justify-content:center;padding:20px;box-sizing:border-box';
  ov.innerHTML = `<div style="background:var(--card);border:1.5px solid var(--border);border-radius:18px;padding:24px 20px;max-width:320px;width:100%;max-height:calc(100dvh - 40px);overflow-y:auto;box-shadow:0 8px 40px rgba(0,0,0,.6)">
    ${title ? `<h2 id="confirm-modal-title" style="font-size:1rem;font-weight:800;color:var(--text);margin:0 0 8px">${title}</h2>` : ''}
    <p style="font-size:.87rem;color:var(--muted);margin:0 0 20px;line-height:1.55">${message}</p>
    <div style="display:flex;gap:10px">
      <button id="_mc-cancel" style="flex:1;padding:10px;border:1.5px solid var(--border);border-radius:10px;background:var(--surface2);color:var(--text);font-size:.88rem;font-weight:700;cursor:pointer;font-family:var(--font-body)">${cancelText}</button>
      <button id="_mc-confirm" class="${danger ? '' : 'halo-primary'}" style="flex:1;padding:10px;border:none;border-radius:10px;background:${danger?'var(--danger)':'var(--accent)'};color:${danger?'var(--on-danger)':'var(--on-accent)'};font-size:.88rem;font-weight:700;cursor:pointer;font-family:var(--font-body)">${confirmText}</button>
    </div>
  </div>`;
  document.body.appendChild(ov);
  const close = (cb) => { ov.remove(); releaseFocus(); cb?.(); };
  if (extraAction) {
    const action=document.createElement('button');
    action.type='button'; action.className='btn-secondary tool-extra'; action.textContent=extraAction.label;
    action.onclick=()=>close(extraAction.run);
    ov.firstElementChild.insertBefore(action, ov.firstElementChild.lastElementChild);
  }
  if (title) ov.firstElementChild.setAttribute('aria-labelledby', 'confirm-modal-title');
  const releaseFocus = manageModalFocus(ov, ov.querySelector('#_mc-cancel'), () => close(onCancel));
  ov.querySelector('#_mc-confirm').addEventListener('click', () => close(onConfirm));
  ov.querySelector('#_mc-cancel').addEventListener('click',  () => close(onCancel));
  ov.addEventListener('click', e => { if (e.target === ov) close(onCancel); });
}

// Promise-based confirm (resolves true on confirm, false on cancel/dismiss).
function confirmAsync(opts) {
  return new Promise(res => showConfirmModal({ ...opts, onConfirm: () => res(true), onCancel: () => res(false) }));
}

function showPinSetupModal(onSuccess) {
  const ov = document.createElement('div');
  ov.style.cssText = 'position:fixed;inset:0;z-index:10001;background:rgba(0,0,0,.75);display:flex;align-items:center;justify-content:center;padding:20px;box-sizing:border-box';
  ov.innerHTML = `<div style="background:var(--card);border:1.5px solid var(--border);border-radius:18px;padding:24px 20px;max-width:300px;width:100%;box-shadow:0 8px 40px rgba(0,0,0,.6)">
    <div style="font-size:1rem;font-weight:800;color:var(--text);margin-bottom:16px">Set PIN</div>
    <div style="display:flex;flex-direction:column;gap:12px">
      <input id="_pin-in1" type="password" inputmode="numeric" maxlength="4" placeholder="4-digit PIN"
        style="padding:10px 12px;border:1.5px solid var(--border);border-radius:10px;background:var(--surface2);color:var(--text);font-size:1.1rem;font-family:var(--font-body);letter-spacing:.3em;text-align:center;outline:none;width:100%;box-sizing:border-box">
      <input id="_pin-in2" type="password" inputmode="numeric" maxlength="4" placeholder="Confirm PIN"
        style="padding:10px 12px;border:1.5px solid var(--border);border-radius:10px;background:var(--surface2);color:var(--text);font-size:1.1rem;font-family:var(--font-body);letter-spacing:.3em;text-align:center;outline:none;width:100%;box-sizing:border-box">
      <div id="_pin-err" style="font-size:.8rem;color:var(--danger);min-height:18px;text-align:center"></div>
      <div style="display:flex;gap:10px">
        <button id="_pin-cancel" style="flex:1;padding:10px;border:1.5px solid var(--border);border-radius:10px;background:var(--surface2);color:var(--text);font-size:.88rem;font-weight:700;cursor:pointer;font-family:var(--font-body)">Cancel</button>
        <button id="_pin-save" style="flex:1;padding:10px;border:none;border-radius:10px;background:var(--accent);color:var(--on-accent);font-size:.88rem;font-weight:700;cursor:pointer;font-family:var(--font-body)">Save PIN</button>
      </div>
    </div>
  </div>`;
  document.body.appendChild(ov);
  ov.querySelector('#_pin-cancel').addEventListener('click', () => ov.remove());
  ov.addEventListener('click', e => { if (e.target === ov) ov.remove(); });
  ov.querySelector('#_pin-save').addEventListener('click', async () => {
    const p1 = ov.querySelector('#_pin-in1').value;
    const p2 = ov.querySelector('#_pin-in2').value;
    const err = ov.querySelector('#_pin-err');
    if (!/^\d{4}$/.test(p1)) { err.textContent = 'PIN must be exactly 4 digits.'; return; }
    if (p1 !== p2) { err.textContent = 'PINs do not match.'; return; }
    const hash = await _hashPin(p1);
    localStorage.setItem('slawminyaw_pin', hash);
    ov.remove();
    onSuccess?.();
  });
}

// Brief non-blocking message. _showSaveError below predates this and stays as-is;
// this is the neutral version for things that aren't errors.
function _toast(msg, ms = 3200) {
  const el = document.createElement('div');
  document.querySelectorAll('.app-toast').forEach(t=>t.remove());
  el.className = 'app-toast';
  el.setAttribute('role','status');
  el.style.cssText = 'position:fixed;bottom:90px;left:50%;transform:translateX(-50%);z-index:10008;'
    + 'background:var(--surface2);border:1px solid var(--border);color:var(--text);padding:10px 18px;'
    + 'border-radius:10px;font-size:.85rem;font-weight:600;pointer-events:none;text-align:center;'
    + 'max-width:78vw;box-shadow:0 6px 24px rgba(0,0,0,.4)';
  el.textContent = msg;
  document.body.appendChild(el);
  const reminder = document.getElementById('backup-resume-notice');
  if (reminder) el.style.bottom = (reminder.offsetHeight + 102) + 'px';
  setTimeout(() => el.remove(), ms);
}

function _showSaveError() {
  // Show a non-blocking toast if a localStorage save fails
  const el = document.createElement('div');
  el.style.cssText = 'position:fixed;bottom:90px;left:50%;transform:translateX(-50%);z-index:10002;background:var(--danger);color:var(--on-danger);padding:10px 18px;border-radius:10px;font-size:.85rem;font-weight:700;pointer-events:none;text-align:center';
  el.textContent = '⚠ Save failed — storage may be full';
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 4000);
}

// ── spending alert ─────────────────────────────────────────────────────────
function showAlert(msg) {
  const el = document.createElement('div');
  el.className = 'alert-toast';
  el.setAttribute('role', 'status');
  el.setAttribute('aria-live', 'polite');
  el.textContent = msg;
  const existingToasts = document.querySelectorAll('.roast-toast, .alert-toast');
  const offset = existingToasts.length * 60;
  el.style.top = `calc(var(--topbar-h, 56px) + var(--safe-top, 0px) + 12px + ${offset}px)`;
  document.body.appendChild(el);
  setTimeout(() => {
    el.classList.add('toast-dismiss');
    setTimeout(() => el.remove(), 260);
  }, 4500 - 260);
}

function checkSpendingAlert(category) {
  const m = localMonthKey();
  const spent = state.transactions
    .filter(t => t.type === 'expense' && t.category === category && t.date.startsWith(m))
    .reduce((s, t) => s + t.amount, 0);
  const limit = parseFloat(state.budgets[category] || 0);
  if (!limit) return;
  const pct = spent / limit;
  if (pct >= 1) {
    showAlert(`🚨 Over budget! ${category}: ${fmt(spent)} / ${fmt(limit)}`);
  } else if (pct >= 0.8) {
    showAlert(`⚠️ ${category} at ${Math.round(pct * 100)}% of budget (${fmt(spent)} / ${fmt(limit)})`);
  }
}

// ── state + localStorage ───────────────────────────────────────────────────
let state = { transactions: [], weekly_plan: {}, budgets: {}, bills: [], goals: [], challenges: [], accounts: [], startingBalance: 0 };
let lastCalcPerWeek = 0;
let lastCalcPerDay  = 0;
let _wkCalcTimer    = null;
let dashChartMode = 'bar';
let currentAccountId = 'main';
const STORAGE_KEY  = 'slawminyaw';
const SETTINGS_KEY = 'slawminyaw_settings';
const ACCOUNTS_KEY = 'slawminyaw_accounts';
const NOTES_KEY = 'slawminyaw_notes';
function loadNotes() {
  try { return JSON.parse(localStorage.getItem(NOTES_KEY) || '[]'); } catch { return []; }
}
function saveNotes(notes) {
  try { localStorage.setItem(NOTES_KEY, JSON.stringify(notes)); } catch(e) { console.warn('Budget DAWGs: notes save failed', e); }
}
function accountDataKey(id) { return 'slawminyaw_data_' + id; }

// Settings are read on every render and every tab swipe, so the JSON.parse adds
// up. Cache the parsed object and hand back a shallow copy (cheap, and avoids
// callers aliasing the cache). saveSettings refreshes the cache.
let _settingsCache = null;
function loadSettings() {
  if (!_settingsCache) {
    try { _settingsCache = JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}'); } catch { _settingsCache = {}; }
  }
  return { ..._settingsCache };
}
function saveSettings(s) {
  _settingsCache = s;
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(s)); } catch(e) { console.warn('Budget DAWGs: settings save failed', e); }
}
function defaultAccounts() { return [{ id: 'main', name: 'Main', type: 'checking' }]; }

// ── Spending-breakdown category visibility ───────────────────────────────────
// Categories the user has toggled off are hidden from the breakdown lists
// (dashboard card + Insights range summary). Totals and percentages still
// include them — this only hides the row. Persisted in settings so the choice
// sticks and is shared across both views.
function getHiddenCats() {
  const h = loadSettings().hiddenBreakdownCats;
  return Array.isArray(h) ? h : [];
}
function isCatHidden(cat) { return getHiddenCats().includes(cat); }
function toggleHiddenCat(cat) {
  const s = loadSettings();
  const h = Array.isArray(s.hiddenBreakdownCats) ? s.hiddenBreakdownCats.slice() : [];
  const i = h.indexOf(cat);
  if (i >= 0) h.splice(i, 1); else h.push(cat);
  s.hiddenBreakdownCats = h;
  saveSettings(s);
}
// ── Average-spending exclusions ──────────────────────────────────────────────
// Separate from the breakdown's hiddenBreakdownCats: these categories (and,
// optionally, bill payments) are left OUT of the Insights "Average spending"
// figures so the average reflects only the discretionary spending you care about.
function getAvgExcludedCats() {
  const h = loadSettings().avgExcludeCats;
  return Array.isArray(h) ? h : [];
}
function isAvgCatExcluded(cat) { return getAvgExcludedCats().includes(cat); }
function toggleAvgExcludedCat(cat) {
  const s = loadSettings();
  const h = Array.isArray(s.avgExcludeCats) ? s.avgExcludeCats.slice() : [];
  const i = h.indexOf(cat);
  if (i >= 0) h.splice(i, 1); else h.push(cat);
  s.avgExcludeCats = h;
  saveSettings(s);
}
function getAvgExcludeBills() { return !!loadSettings().avgExcludeBills; }
function toggleAvgExcludeBills() {
  const s = loadSettings();
  s.avgExcludeBills = !s.avgExcludeBills;
  saveSettings(s);
}

// Toggle-chip row listing every category present (shown + hidden). Off chips are
// dimmed. `cats` is [{name, color}]. Caller wires clicks on `.cat-toggle`.
function _catToggleChipsHTML(cats) {
  if (!cats || !cats.length) return '';
  return `<div class="cat-toggle-row">${cats.map(c => {
    const off = isCatHidden(c.name);
    return `<button type="button" class="cat-toggle${off ? ' cat-toggle-off' : ''}" data-cat="${_escHtml(c.name)}" aria-pressed="${off ? 'false' : 'true'}" title="${off ? 'Show' : 'Hide'} ${_escHtml(c.name)}">
      <span class="cat-dot" style="background:${c.color}"></span>${_escHtml(c.name)}</button>`;
  }).join('')}</div>`;
}

// Credit cards and loans are debt — you pay these down, you don't budget weekly spending
// against them, so the Weekly Planner is hidden for them.
function _isDebtAcct(a) { return !!a && (a.type === 'credit' || a.type === 'loan'); }
function _currentAcct() { return state.accounts.find(a => a.id === currentAccountId); }

// Simple (Tracker) mode hides the budgeting features for users who only want
// to track balance + transactions. 'full' is the default for existing users.
function isSimpleMode() { return loadSettings().appMode === 'simple'; }

// ── Categorical palette for skinned charts ──────────────────────────────────
// CAT_COLORS only names 9 categories, so anything else (Groceries, Dining, any
// custom category) fell through to var(--accent) and the spending wheel came out
// as one flat green. These are the validated 8-slot categorical palette: fixed
// hue order, light + dark steps selected for their own surface. Verified with the
// data-viz validator against every skin surface (adjacent pairlist, ok: true).
// Two light slots sit under 3:1 on white, so the legend's visible category names
// and amounts are load-bearing — they satisfy the relief rule. Don't cycle past
// slot 8; extra categories fold to the neutral.
const SKIN_CAT_LIGHT = ['#2a78d6','#eb6834','#1baf7a','#eda100','#e87ba4','#008300','#4a3aa7','#e34948'];
const SKIN_CAT_DARK  = ['#3987e5','#d95926','#199e70','#c98500','#d55181','#008300','#9085e9','#e66767'];
const SKIN_CAT_OTHER = { light: '#8a8f94', dark: '#6f777e' };

// Colour follows the category, never its rank — so the wheel doesn't repaint when
// spending reorders the slices. Slots are assigned from a stable alphabetical
// ordering of every category the account has ever used.
let _skCatMap = null, _skCatMapVer = -1;
function _skCatSlots() {
  if (_skCatMap && _skCatMapVer === _calcVer) return _skCatMap;
  // Categories actually in use take the first slots, so charts — which only ever
  // show used categories — stay inside the 8-slot palette. (Seeding the map with
  // every CAT_COLORS name burned slots on unused ones and greyed out the largest
  // slice.) Configured-but-unused categories follow, so list dots still get a
  // colour instead of all collapsing to the neutral.
  const used = new Set();
  for (const t of (state.transactions || [])) if (t.category) used.add(t.category);
  const rest = new Set([...Object.keys(CAT_COLORS), ...Object.keys(state.budgets || {})]
                        .filter(n => !used.has(n)));
  const sorted = [...[...used].sort((a, b) => a.localeCompare(b)),
                  ...[...rest].sort((a, b) => a.localeCompare(b))];
  _skCatMap = {}; sorted.forEach((n, i) => { _skCatMap[n] = i; });
  _skCatMapVer = _calcVer;
  return _skCatMap;
}
function skinCatColor(cat) {
  const dark = !document.body.classList.contains('light');
  const pal  = dark ? SKIN_CAT_DARK : SKIN_CAT_LIGHT;
  const slot = _skCatSlots()[cat];
  if (slot === undefined || slot >= pal.length) return SKIN_CAT_OTHER[dark ? 'dark' : 'light'];
  return pal[slot];
}

// Single place every category swatch resolves through, so the whole app (budgets,
// breakdown, insights, ledger dots) picks up the categorical palette under a skin
// and keeps the theme's own colours otherwise.
//
// Charts go through skinCatColor and obey the palette rules strictly — 8 slots,
// then the neutral, never a cycled 9th hue. Plain list dots (budget form rows,
// ledger rows, bills) cycle the palette instead: a category list can run well past
// eight, and a wall of identical grey dots is worse than a repeated hue in a place
// where the colour is decorative rather than load-bearing.
function catColor(cat, fallback = 'var(--accent)') {
  if (!activeSkin()) return CAT_COLORS[cat] || fallback;
  const dark = !document.body.classList.contains('light');
  const pal  = dark ? SKIN_CAT_DARK : SKIN_CAT_LIGHT;
  const slot = _skCatSlots()[cat];
  if (slot === undefined) return SKIN_CAT_OTHER[dark ? 'dark' : 'light'];
  return pal[slot % pal.length];
}

// Splits a formatted amount into the parts the skinned hero styles separately:
// a superscript currency mark, the whole number, and de-emphasised cents.
function _skMoneyParts(n) {
  const neg = n < 0;
  const s   = fmt(Math.abs(n));                 // e.g. "$4,182.65"
  const m   = s.match(/^([^\d-]*)([\d,]+)(?:\.(\d+))?/);
  return { cur: (neg ? '−' : '') + (m?.[1] || '$'), whole: m?.[2] || '0', cents: m?.[3] || '00' };
}

// ── Runway ───────────────────────────────────────────────────────────────────
// Replaces the sparkline under the skinned balance. The balance figure already
// answers "how much do I have", so this answers the different question: how long
// does it last. Nothing here needs new input — the floor comes from the weekly
// plan's stop_at plus bills still due, and the burn rate from logged spending.
//
// Bills are deliberately excluded from the burn rate (via isExcludedFromSpend,
// the same test the Weekly Planner uses): they're already subtracted once as part
// of the floor, so counting them again would understate the runway twice over.
const SK_RUNWAY_WINDOW = 30;   // trailing days used to average the burn rate
const SK_RUNWAY_FULL   = 30;   // days of runway that read as a "full" meter

function _skRunway(sk) {
  const floor     = Math.max(0, (sk.stopAt || 0) + (sk.billsLeft || 0));
  const spendable = sk.balance - floor;

  // Trailing discretionary spend → average daily burn
  const since = new Date(); since.setHours(0, 0, 0, 0);
  since.setDate(since.getDate() - (SK_RUNWAY_WINDOW - 1));
  const sinceStr = since.toISOString().split('T')[0];
  let spent = 0;
  for (const t of state.transactions) {
    if (t.type === 'expense' && t.date >= sinceStr && !isExcludedFromSpend(t)) spent += t.amount;
  }
  const burn = spent / SK_RUNWAY_WINDOW;

  // Same vocabulary as the main branch below — one quantity, one name for it.
  const foot = `<div class="sk-rw-foot"><span>${floor > 0
    ? '<b class="sk-rw-floor">' + fmt(floor) + '</b> kept in reserve' : 'no buffer set'}</span></div>`;

  // Below the floor: a runway is meaningless, so say the actually-useful thing.
  if (spendable <= 0) {
    return `<div class="sk-rw sk-rw-over">
      <div class="sk-rw-line">Below your floor by <b class="money">${fmt(Math.abs(spendable))}</b></div>
      <div class="sk-track over"><i style="width:100%"></i></div>
      ${foot}</div>`;
  }
  // No spending history yet — don't invent a burn rate.
  if (burn <= 0) {
    return `<div class="sk-rw">
      <div class="sk-rw-line"><b class="money">${fmt(spendable)}</b> spendable</div>
      <div class="sk-rw-foot"><span>no spending in the last ${SK_RUNWAY_WINDOW} days to pace it against</span></div>
    </div>`;
  }

  const days = Math.floor(spendable / burn);

  // Not even one day's worth at the current pace — "through <yesterday>" would be
  // nonsense, so say the plain thing instead.
  if (days < 1) {
    return `<div class="sk-rw sk-rw-over">
      <div class="sk-rw-line"><b class="money">${fmt(spendable)}</b> spendable — under a day
        at your recent ${fmt(burn)}/day</div>
      <div class="sk-track low"><i style="width:2%"></i></div>
      ${foot}</div>`;
  }

  // The runway counts today as the first of its days, so the last day the money
  // still stretches to is today + (N-1). Adding the full N double-counted today
  // and dated a 5-day runway to the 6th day.
  const end  = new Date(); end.setHours(0, 0, 0, 0);
  end.setDate(end.getDate() + days - 1);
  const endLbl = end.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  const pct   = Math.min(days / SK_RUNWAY_FULL, 1) * 100;
  const level = days < 7 ? ' low' : days < 14 ? ' mid' : '';
  // Past a couple of months "157 days" stops meaning anything — say months.
  const span = days >= 60
    ? `${(days / 30.44).toFixed(1)} months`
    : `${days} day${days === 1 ? '' : 's'}`;

  // The old line was just "Covers 5 days at your recent pace, $38/day" — which
  // never said WHAT it was covering, so the 5 came out of nowhere. The two inputs
  // are now both on screen: the money being divided (balance minus floor) and the
  // rate it's divided by. Read top to bottom it's a sentence with no missing term.
  //
  // "at your recent pace" is load-bearing: this figure is the trailing burn rate
  // (actual spend ÷ 30 days), NOT the Weekly Planner's per-day allowance
  // (available ÷ days left in the month). Both were labelled "/day", which read as
  // a contradiction. Don't swap in the allowance — runway is available ÷ per-day,
  // so with the allowance it would always resolve to "days left in the month" and
  // tell you nothing.
  return `<div class="sk-rw">
    <div class="sk-rw-line"><b class="money">${fmt(spendable)}</b> spendable lasts
      <b class="money sk-rw-span">${span}</b> at your recent ${fmt(burn)}/day</div>
    <div class="sk-track${level}"><i style="width:${pct.toFixed(1)}%"></i></div>
    <div class="sk-rw-foot"><span>through ${endLbl}</span>${floor > 0
      ? `<span><b class="sk-rw-floor">${fmt(floor)}</b> kept in reserve</span>` : ''}</div>
  </div>`;
}

// ── Daily inspiration ────────────────────────────────────────────────────────
// Deliberately original lines rather than famous quotations. Attributed quotes
// circulate misattributed constantly, and shipping a wrong attribution into the
// app is a factual error I'd rather not risk — these also sit closer to the app's
// own voice. Everything is local, so it works offline like the rest of the PWA.
const INSPO = [
  'Every dollar you name is a dollar that stops wandering off.',
  'A budget is just you deciding before the shop does.',
  'Small leaks sink big boats. Check the small leaks.',
  'You cannot out-earn a hole you refuse to look at.',
  'Boring money is the point. Boring money buys quiet.',
  'Spending is a habit. Habits answer to attention.',
  'The cheapest month is the one you planned in advance.',
  'Money you track behaves better than money you hope about.',
  'Progress is unglamorous and it counts anyway.',
  'You are allowed to want things. Plan for them instead of ambushing yourself.',
  'A balance is a fact. A budget is a decision.',
  'Future you is a real person. Leave them something.',
  'One good week does not fix a bad system. Fix the system.',
  'Saving is not deprivation. It is paying yourself first in line.',
  'The best time to look at your money is when you do not want to.',
  'Debt is just a bill from a decision you already made. Pay it and move on.',
  'You do not need more income to need a plan.',
  'Nobody drifts into being good with money.',
  'What gets measured stops being mysterious.',
  'Cheap and frugal are different. Pick the second one.',
  'An emergency fund turns a crisis into an inconvenience.',
  'Comparison is expensive. Buy less of it.',
  'The goal is not to spend nothing. The goal is to spend on purpose.',
  'A plan you actually follow beats a perfect plan you abandon.',
  'Every no is quietly a yes to something you wanted more.',
  'Interest works while you sleep, for you or against you. Choose.',
  'You can start over on a Tuesday. Nothing about this needs a Monday.',
  'Rich is a number. Comfortable is a habit.',
  'Track the ordinary weeks. That is where the money actually lives.',
  'Automate the good decisions so willpower gets a day off.',
  'A missed budget is data, not a verdict.',
  'The point of money is the life it buys. Do not forget the life part.',
  'Pay attention now or pay interest later.',
  'You are not behind. You are just started.',
  'Consistency is the whole trick. There is no other trick.',
  'Look at the number. The number is not scarier than not knowing.',
];

// Stable for the whole day, so it reads as "today's" line rather than noise that
// changes on every re-render. Tapping the shuffle button overrides it for the
// session (_inspoIdx), and midnight returns you to the day's line.
let _inspoIdx = null;
function _inspoDailyIdx() {
  const key = today();                       // YYYY-MM-DD
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) | 0;
  return Math.abs(h) % INSPO.length;
}
function inspoLine() { return INSPO[_inspoIdx ?? _inspoDailyIdx()]; }

function _inspoHtml() {
  return `<div class="inspo" id="inspo">
    <span class="inspo-text" id="inspo-text">${_escHtml(inspoLine())}</span>
    <button class="inspo-btn" id="inspo-btn" type="button" aria-label="Show another line">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"
           stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M21 2v6h-6"/><path d="M3 12a9 9 0 0 1 15-6.7L21 8"/>
        <path d="M3 22v-6h6"/><path d="M21 12a9 9 0 0 1-15 6.7L3 16"/>
      </svg>
    </button>
  </div>`;
}

// ── Bills block ──────────────────────────────────────────────────────────────
// Replaces the old Income | Spent | Bills due row. Income and Spent were already
// on screen twice over — the hero delta gives the month's net, the donut breaks
// spending down by category, and the runway/weekly meter cover the pace — so the
// only one of the three carrying unique information was bills. A bare total is
// thinner than it needs to be, though, so this shows what's actually coming.
const SK_BILLS_WINDOW = 45;   // days ahead to look; wide enough to catch next month
const SK_BILLS_SHOWN  = 3;

function _skBills(sk) {
  const upcoming = (typeof getUpcomingBills === 'function' ? getUpcomingBills(SK_BILLS_WINDOW) : []);
  const head = `<div class="sk-shead">
      <span class="sk-eyebrow">Bills due</span>
      <span class="sk-more" data-sk-go="bills">All</span>
    </div>`;

  if (!upcoming.length) {
    return `<div class="sk-card sk-bills">${head}
      <div class="sk-empty">Nothing due in the next ${SK_BILLS_WINDOW} days.</div></div>`;
  }

  const total = upcoming.reduce((s, b) => s + (parseFloat(b.amount) || 0), 0);
  const rows = upcoming.slice(0, SK_BILLS_SHOWN).map(b => {
    const d    = billDaysUntil(b);
    const when = billDueLabel(d);
    // Only the genuinely imminent ones get colour; everything else stays neutral
    // so the row doesn't read as a wall of warnings.
    const urgent = d <= 2 ? ' urgent' : d <= 5 ? ' soon' : '';
    return `<div class="sk-brow">
      <span class="sk-bname">${_escHtml(b.name)}</span>
      <span class="sk-bwhen${urgent}">${when}</span>
      <span class="sk-bamt money">${fmt(b.amount)}</span>
    </div>`;
  }).join('');

  const more = upcoming.length > SK_BILLS_SHOWN
    ? `<div class="sk-bmore">+${upcoming.length - SK_BILLS_SHOWN} more</div>` : '';

  return `<div class="sk-card sk-bills">${head}
    <div class="sk-btot"><span class="money">${fmt(total)}</span>
      <span class="sk-bcount">across ${upcoming.length} bill${upcoming.length === 1 ? '' : 's'}</span></div>
    ${rows}${more}</div>`;
}

// The skinned dashboard — mirrors the clean-mockups.html layout using real data.
// Month nav + privacy button reuse the stock ids so their handlers still bind.
function renderDashboardSkinned(sk) {
  const bal   = _skMoneyParts(sk.balance);
  const left  = Math.max(0, sk.perWeek - sk.weekSpent);
  const wkPct = sk.perWeek > 0 ? Math.min(sk.weekSpent / sk.perWeek * 100, 100) : 0;
  const over  = sk.perWeek > 0 && sk.weekSpent > sk.perWeek;

  const donut = (() => {
    // Every category with spending is drawn — this used to slice(0, 5), which
    // silently dropped the rest AND left the ring short, because the slices were
    // sized against the full month total while only five of them were rendered.
    // The denominator is now the sum of what's actually shown, so the ring closes.
    const cats  = sk.cats;
    const total = cats.reduce((s, [, amt]) => s + amt, 0);
    if (!total || !cats.length) return '';
    const C = 2 * Math.PI * 38; let off = 0;
    // With many categories a 2.5-unit gap eats the smallest slices outright.
    const gap = cats.length > 6 ? 1.2 : 2.5;
    const segs = cats.map(([cat, amt]) => {
      const len = (amt / total) * C;
      const s = `<circle cx="52" cy="52" r="38" fill="none" stroke="${skinCatColor(cat)}"
        stroke-width="11" stroke-dasharray="${Math.max(0, len - gap).toFixed(1)} ${(C - len + gap).toFixed(1)}"
        stroke-dashoffset="${(-off).toFixed(1)}"/>`;
      off += len; return s;
    }).join('');
    const legend = cats.map(([cat, amt]) => `<div class="sk-lrow">
        <span class="sk-dot" style="background:${skinCatColor(cat)}"></span>
        <span class="sk-lname">${_escHtml(cat)}</span>
        <span class="sk-lval money">${fmt(amt)}</span></div>`).join('');
    return `<div class="sk-card">
      <div class="sk-shead"><span class="sk-eyebrow">Where it went</span>
        <span class="sk-more" data-sk-go="breakdown">Details</span></div>
      <div class="sk-donutwrap">
        <svg class="sk-donut" viewBox="0 0 104 104">${segs}</svg>
        <div class="sk-legend">${legend}</div>
      </div></div>`;
  })();

  const txns = sk.txns.length ? sk.txns.slice(0, 5).map(t => {
    const inc  = t.type === 'income';
    const dlbl = t.date === sk.todayStr ? 'Today'
               : t.date === sk.yesterdayStr ? 'Yesterday' : (t.date || '').slice(5);
    return `<div class="sk-trow">
      <span class="sk-tico" style="background:${skinCatColor(t.category)}"></span>
      <span class="sk-tmain">
        <span class="sk-tname">${_escHtml(t.description || t.category || '—')}</span>
        <span class="sk-tmeta">${_escHtml(t.category || '')} · ${dlbl}</span>
      </span>
      <span class="sk-tamt money${inc ? ' in' : ''}">${inc ? '+' : '−'}${fmt(t.amount)}</span>
    </div>`;
  }).join('') : '<div class="sk-empty">No transactions yet.</div>';

  return `<div class="dawg-page sk-page${!sk.isPastDash ? ' home-current' : ''}">
    ${gettingStartedHtml()}
    ${backupBannerHtml()}
    <div class="sk-topbar">
      <span class="sk-title">Overview</span>
      <span class="sk-acct" data-sk-go="accounts">${_escHtml(sk.acctName)}</span>
    </div>

    ${!sk.isPastDash ? renderHomeSpending(sk.homeSpendingInputs, true) : ''}

    <div class="dawg-month-nav sk-mnav">
      <button class="dawg-mnav-btn" id="dash-month-prev">‹</button>
      <span class="dawg-mnav-label">${sk.dashMonthLabel}${sk.isPastDash ? '' : ' · Now'}</span>
      <button class="dawg-mnav-btn dawg-mnav-next${!sk.isPastDash ? ' dawg-mnav-disabled' : ''}" id="dash-month-next">›</button>
    </div>

    ${renderMonthComparison(true, dashMonth, !sk.isPastDash)}

    <div class="sk-hero">
      <button class="dash-privacy-btn sk-eye${_amountsHidden() ? ' is-hidden' : ''}" id="dash-privacy-btn"
        aria-label="Toggle balance privacy" aria-pressed="${_amountsHidden() ? 'true' : 'false'}">${_eyeIconSvg(_amountsHidden())}</button>
      <div class="sk-eyebrow">${sk.isPastDash ? _escHtml(sk.dashMonthLabel) + ' balance' : 'Account balance'}</div>
      <div class="sk-amt money" style="color:${sk.balColor}">
        <!-- Kept in the markup but never shown under a skin (see .sk-ghost in the
             stylesheet). It used to hold the mascot that appeared while balances
             were hidden; the skinned dashboard is mascot-free in every state now.
             Left in place so the privacy toggle stays a pure class flip on <body>
             with no re-render, and so restoring the figure is a CSS-only change. -->
        <span class="sk-ghost" aria-hidden="true"></span>
        <span class="sk-cur">${bal.cur}</span>${bal.whole}<span class="sk-cents">.${bal.cents}</span>
      </div>
      ${!sk.isPastDash ? `<details class="home-chart"><summary>Balance runway</summary>${_skRunway(sk)}</details>` : _skRunway(sk)}
    </div>

    ${_skBills(sk)}

    <div class="sk-card gambling-card">
      <div class="sk-shead"><span class="sk-eyebrow">Gambling · ${_escHtml(sk.dashMonthLabel)}</span></div>
      ${_gamblingTrackerBody(sk.gamblingMonth, sk.gamblingAll)}
    </div>

    ${donut}

    <div class="sk-card">
      <div class="sk-shead"><span class="sk-eyebrow">Recent</span>
        <span class="sk-more" data-sk-go="ledger">All</span></div>
      ${txns}
    </div>

    ${_inspoHtml()}
  </div>`;
}

// ── Clean app-wide skins (Settings → Appearance → App skin) ─────────────────
// A skin overrides the neutral palette (bg/surface/text/muted/border) plus the
// type + geometry tokens, but NEVER --accent: your theme's accent always shows
// through, so a skin composes with whichever theme you're on rather than
// replacing it. `light` decides which set of existing component rules applies
// (body.light), since two of the three skins are light-mode designs.
// The palettes themselves live in CSS on body.skin-* — a declaration on <body>
// resolves ahead of applyTheme()'s inline :root values for everything inside the
// app, so turning a skin off needs no "restore" step. JS only needs the bits CSS
// can't reach: the body classes, the light/dark component set, and theme-color.
const SKINS = {
  ledger: { label: 'Ledger', blurb: 'Editorial · warm light · serif figures',
            light: true,  bg: '#fbfaf7', swatch: '#fbfaf7' },
  quiet:  { label: 'Quiet',  blurb: 'Soft dark · elevated cards · calm',
            light: false, bg: '#0e1013', swatch: '#0e1013' },
  grid:   { label: 'Grid',   blurb: 'Swiss · monospace figures · structural',
            light: true,  bg: '#ffffff', swatch: '#ffffff' },
};
function activeSkin() { const k = loadSettings().skin; return SKINS[k] ? k : ''; }

// ── Readable ink on a filled button (--on-accent / --on-danger) ─────────────
// Filled buttons used to hardcode their text colour: `color: var(--bg)` on an
// accent fill, and a literal `white` on a danger fill. Both are only right for
// some palettes. `--bg` is near-black on the 22 dark themes (fine) but near-WHITE
// on the light themes and the two light skins, so "Save", "Add Bill" and every
// other primary button rendered white-on-mint at 2.3:1. Literal white on --danger
// fails on a dozen themes whose red is light (Gengar's is 2.8:1).
//
// So the ink is computed instead of assumed: keep the palette's own choice when it
// already reads, otherwise fall back to black or white — whichever wins on that
// fill. Themes that were already correct are untouched, and the `custom` /
// `customlight` themes get the right answer for whatever accent the user picked,
// which no static stylesheet could do.
const _AA_SMALL = 4.5;                       // WCAG AA for normal-size text

function _rgb(c) {
  c = String(c).trim();
  let m = c.match(/^#?([0-9a-f]{3})$/i);
  if (m) { const h = m[1]; c = '#' + h[0]+h[0] + h[1]+h[1] + h[2]+h[2]; }
  m = c.match(/^#?([0-9a-f]{6})$/i);
  if (m) { const n = parseInt(m[1], 16); return { r: n >> 16 & 255, g: n >> 8 & 255, b: n & 255 }; }
  m = c.match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/i);
  return m ? { r: +m[1], g: +m[2], b: +m[3] } : null;
}
function _relLum({ r, g, b }) {
  const f = v => { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); };
  return .2126 * f(r) + .7152 * f(g) + .0722 * f(b);
}
function _contrast(a, b) {
  const x = _rgb(a), y = _rgb(b);
  if (!x || !y) return 0;
  const [hi, lo] = [_relLum(x), _relLum(y)].sort((p, q) => q - p);
  return (hi + .05) / (lo + .05);
}
// Ink for text sitting on `fill`, preferring `preferred` when it's legible there.
// Every one of the 28 theme accents clears AA against black or white (the tightest
// is Lightrose at 4.65), so the fallback always succeeds.
function _inkOn(fill, preferred) {
  if (preferred && _contrast(preferred, fill) >= _AA_SMALL) return preferred;
  return _contrast('#000000', fill) >= _contrast('#ffffff', fill) ? '#000000' : '#ffffff';
}

// ── Hue-preserving lightness shifts ─────────────────────────────────────────
// Used to make a theme's accent legible on a background it was never designed for
// (see _stampSkinSafeColors). Only L moves — H and S are held — so Gengar stays
// purple and Dodgers stays blue. Deepening a colour is the one adjustment that
// doesn't change which colour it is.
function _toHsl({ r, g, b }) {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  const l = (mx + mn) / 2;
  if (!d) return { h: 0, s: 0, l };
  const s = l > .5 ? d / (2 - mx - mn) : d / (mx + mn);
  const h = mx === r ? ((g - b) / d + (g < b ? 6 : 0))
          : mx === g ? (b - r) / d + 2
          :            (r - g) / d + 4;
  return { h: h * 60, s, l };
}
function _hslHex({ h, s, l }) {
  h = ((h % 360) + 360) % 360; s = Math.min(1, Math.max(0, s)); l = Math.min(1, Math.max(0, l));
  const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs((h / 60) % 2 - 1)), m = l - c / 2;
  const seg = [[c,x,0],[x,c,0],[0,c,x],[0,x,c],[x,0,c],[c,0,x]][Math.floor(h / 60) % 6];
  return '#' + seg.map(v => Math.round((v + m) * 255).toString(16).padStart(2, '0')).join('');
}
// Moves `hex` lighter (+) or darker (-) by `pct` points of lightness.
function _shiftL(hex, pct) {
  const c = _rgb(hex); if (!c) return hex;
  const h = _toHsl(c); h.l += pct / 100;
  return _hslHex(h);
}
// Moves `hex` until it reads on `against`, or gives up at the end of the ramp and
// returns the most legible point it reached.
//
// Direction is taken from the background, not fixed: deepen against a light page,
// lighten against a dark one. Hardcoding "darken" was wrong for half the app — it
// pushed --danger the wrong way on every dark theme, which is why #c05050 sat at
// 4.05:1 on the default theme and got no better.
function _shiftToContrast(hex, against, target = _AA_SMALL) {
  const c = _rgb(hex), bg = _rgb(against);
  if (!c || !bg) return hex;
  if (_contrast(hex, against) >= target) return hex;   // already reads — leave as authored
  const base = _toHsl(c);
  const dir  = _relLum(bg) > .5 ? -1 : +1;
  let best = hex, bestCr = _contrast(hex, against);
  for (let step = 2; step <= 100; step += 2) {
    const cand = _hslHex({ ...base, l: base.l + dir * step / 100 });
    const cr   = _contrast(cand, against);
    if (cr > bestCr) { best = cand; bestCr = cr; }
    if (cr >= target) return cand;
  }
  return best;
}
function readableThemeColor(color, backgrounds) {
  return backgrounds.reduce((value, background) => _shiftToContrast(value, background), color);
}

// Stamps --on-accent / --on-danger from whatever palette is currently resolved on
// <body>. Must run after BOTH applyTheme and applySkin, since a skin changes --bg
// (which is the preferred ink) without touching --accent.
function _stampInkTokens() {
  const cs   = getComputedStyle(document.body);
  const get  = p => cs.getPropertyValue(p).trim();
  const bg   = get('--bg') || '#101216';
  const action = get('--action-base') || get('--accent');
  document.documentElement.style.setProperty('--action', action);
  document.documentElement.style.setProperty('--on-action', _inkOn(action, _inkOn(get('--accent'), bg)));
  const pairs = [['--on-accent', get('--accent'), bg],
                 ['--on-danger', get('--danger'), '#ffffff']];
  for (const [token, fill, preferred] of pairs) {
    if (!fill) continue;
    document.documentElement.style.setProperty(token, _inkOn(fill, preferred));
  }
  document.documentElement.style.setProperty('--halo-fill-start', _shiftToContrast(action, '#ffffff', 5));
  document.documentElement.style.setProperty('--halo-fill-end', _shiftToContrast(action, '#ffffff', 6.8));
  _stampButtonFill();
}

// Theme foregrounds must read on both the page and its raised surfaces.
// Always start from the authored palette so applying a skin repeatedly cannot
// compound the lightness adjustment. Theme hue is preserved on light and dark.
let _rawPalette = null;

function _stampSkinSafeColors(pageBg) {
  if (!_rawPalette || !pageBg) return;
  const root = document.documentElement;
  const css = getComputedStyle(document.body);
  const surfaces = [pageBg, ...['--surface', '--surface2', '--card'].map(token => css.getPropertyValue(token).trim())].filter(Boolean);
  const adj = {};
  for (const [name, raw] of Object.entries(_rawPalette)) {
    if (!raw || name === 'gradient') continue;   // gradient is rebuilt below, not shifted
    adj[name] = readableThemeColor(raw, surfaces);
    root.style.setProperty('--' + name, adj[name]);
  }
  // Rebuild the gradient ONLY when --accent itself moved.
  //
  // Gating this on "did anything shift" was wrong twice over. --danger moves on most
  // dark themes (#c05050 sits at 4.05 on #111112), and --accent2 moves on many more —
  // it does double duty as a gradient stop AND as the text colour for bill and
  // breakdown amounts, so it has to stay legible. Either one firing threw away a
  // hand-authored `grad` whose accent had not changed at all, on 14 themes.
  // The gradient is decorative; keeping what the theme author wrote wins.
  const accentMoved = adj.accent !== _rawPalette.accent;
  if (accentMoved && adj.accent) {
    root.style.setProperty('--accent-gradient',
      `linear-gradient(135deg, ${adj.accent} 0%, ${adj.accent2 || adj.accent} 100%)`);
  } else if (_rawPalette.gradient) {
    root.style.setProperty('--accent-gradient', _rawPalette.gradient);
  }
}

// Legacy controls retain a subtle gradient using the same action color and ink
// as Daily UI controls, including sheets rendered outside the main app.
function _stampButtonFill() {
  const cs     = getComputedStyle(document.body);
  const accent = cs.getPropertyValue('--action').trim() || cs.getPropertyValue('--accent').trim();
  const ink    = cs.getPropertyValue('--on-action').trim() || cs.getPropertyValue('--on-accent').trim() || '#ffffff';
  if (!accent) return;
  const inkRgb = _rgb(ink);
  const dir    = inkRgb && _relLum(inkRgb) < .5 ? +1 : -1;   // dark ink → lighten the far stop
  const far    = _shiftL(accent, dir * 14);
  const ok     = _contrast(ink, accent) >= _AA_SMALL && _contrast(ink, far) >= _AA_SMALL;
  document.documentElement.style.setProperty('--btn-fill',
    ok ? `linear-gradient(135deg, ${accent} 0%, ${far} 100%)` : accent);
}

// Applies a beta skin. Must run AFTER applyTheme(), which resets body.light and
// theme-color from the theme — the skin gets the last word on both.
function _stampMutedContrast() {
  const css = getComputedStyle(document.body);
  const muted = readableThemeColor(css.getPropertyValue('--muted').trim(),
    ['--bg', '--surface', '--surface2', '--card'].map(token => css.getPropertyValue(token).trim()));
  document.documentElement.style.setProperty('--muted', muted);
  document.body.style.setProperty('--muted', muted);
}

function applySkin(key) {
  const skin = SKINS[key];
  document.body.style.removeProperty('--muted');
  document.body.classList.remove(...Object.keys(SKINS).map(k => 'skin-' + k));
  document.body.classList.toggle('skinned', !!skin);
  if (!skin) {
    // No skin: the page background is the theme's own, which applyTheme just stamped.
    _stampSkinSafeColors(document.documentElement.style.getPropertyValue('--bg').trim());
    _stampInkTokens();
    _stampMutedContrast();
    return;
  }
  document.body.classList.add('skin-' + key);
  document.body.classList.toggle('light', !!skin.light);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', skin.bg);
  // applyTheme() stamps the theme palette inline on :root, which the body-scoped
  // skin CSS shadows for everything inside <body> — but <html> itself keeps the
  // theme's --bg and shows through on overscroll. Mirror the skin's resolved
  // values back onto :root so the two agree. Read from the computed body style
  // rather than a second copy of the palette, so CSS stays the single source.
  const cs = getComputedStyle(document.body);
  ['--bg', '--surface', '--surface2', '--card', '--text', '--muted', '--border']
    .forEach(p => document.documentElement.style.setProperty(p, cs.getPropertyValue(p).trim()));
  // Order matters: deepen the accent for this skin's background first, then compute
  // the ink for filled buttons from the deepened value — not the authored one.
  _stampSkinSafeColors(skin.bg);
  _stampInkTokens();
  _stampMutedContrast();
}

const NAV_ITEMS = [
  { key: 'dashboard', label: 'Dashboard', required: true,
    icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/></svg>` },
  { key: 'add',       label: 'Add',
    icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><line x1="12" y1="8" x2="12" y2="16"/><line x1="8" y1="12" x2="16" y2="12"/></svg>` },
  { key: 'ledger',    label: 'Ledger',
    icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="4" y="2" width="16" height="20" rx="2"/><line x1="8" y1="8" x2="16" y2="8"/><line x1="8" y1="12" x2="16" y2="12"/><line x1="8" y1="16" x2="13" y2="16"/></svg>` },
  { key: 'weekly',    label: 'Weekly',
    icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="3" y="4" width="18" height="17" rx="2"/><line x1="3" y1="9" x2="21" y2="9"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="16" y1="2" x2="16" y2="6"/></svg>` },
  { key: 'bills',     label: 'Bills',
    icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="4" y="2" width="16" height="20" rx="2"/><line x1="8" y1="7" x2="16" y2="7"/><path d="M12 10v7M14.5 11.5a2.5 2.5 0 0 0-5 0c0 1.5 1.1 2.2 2.5 2.7s2.5 1.2 2.5 2.7a2.5 2.5 0 0 1-5 0"/></svg>` },
  { key: 'debt',      label: 'Debt',
    icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="2" y="6" width="20" height="14" rx="2"/><line x1="2" y1="11" x2="22" y2="11"/><line x1="6" y1="15" x2="9" y2="15"/></svg>` },
  { key: 'goals',     label: 'Goals',
    icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.2" fill="currentColor" stroke="none"/></svg>` },
  { key: 'import',    label: 'Backups',
    icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M12 3v13"/><polyline points="7,12 12,17 17,12"/><path d="M3 19h18"/></svg>` },
  { key: 'budgets',   label: 'Budgets',
    icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><line x1="5" y1="20" x2="5" y2="9"/><line x1="12" y1="20" x2="12" y2="3"/><line x1="19" y1="20" x2="19" y2="13"/></svg>` },
  { key: 'notes',     label: 'Notes',
    icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="13" y2="17"/></svg>` },
  { key: 'settings',  label: 'Settings',
    icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="3"/><path d="M12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42"/></svg>` },
  { key: 'about',     label: 'About',     required: true,
    icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><line x1="12" y1="11" x2="12" y2="17"/><circle cx="12" cy="7.5" r=".6" fill="currentColor" stroke="none"/></svg>` },
];

const DEFAULT_NAV_LAYOUT = ['add', 'ledger', 'weekly', 'settings'];

function loadNavLayout() {
  const s = loadSettings();
  if (s.navLayout && Array.isArray(s.navLayout) && s.navLayout.length >= 1) {
    const allKeys = NAV_ITEMS.filter(n => !n.required).map(n => n.key);
    const valid = s.navLayout.filter(k => allKeys.includes(k));
    if (valid.length >= 1) {
      const padded = [...valid];
      for (const def of DEFAULT_NAV_LAYOUT) {
        if (padded.length >= 4) break;
        if (!padded.includes(def)) padded.push(def);
      }
      return padded.slice(0, 4);
    }
  }
  return [...DEFAULT_NAV_LAYOUT];
}
function saveNavLayout(layout) {
  const s = loadSettings(); s.navLayout = layout.slice(0, 4); saveSettings(s);
}

function applySettings() {
  const s = loadSettings();
  applyNavPosition(s.navPosition || 'bottom');
  applyNavItems(s.hiddenTabs || []);
  applyTheme(s.theme || 'dark');
  // "Reduce motion & effects" — freezes the infinite idle glitch loops to save
  // battery and calm the UI. CSS handles the rest via body.fx-reduced.
  document.body.classList.toggle('fx-reduced', !!s.reduceFx);
  // Beta skins restyle every page's existing markup. applyTheme() re-applies the
  // skin's token overrides, so it must run after the theme — see applySkin().
  applySkin(activeSkin());
  // Privacy: blur all money amounts if the user left "hide balances" on.
  _applyAmountsHidden();
}


function themeFontPreference(settings = {}) {
  if (['theme', 'default', 'system', 'terminal'].includes(settings.fontPreference)) return settings.fontPreference;
  // System/Terminal were explicit choices in older versions. Other stored
  // values were also auto-written by applyTheme, so they follow the theme.
  return ['system', 'terminal'].includes(settings.fontStyle) ? settings.fontStyle : 'theme';
}

function resolveThemeFont(theme, settings = {}) {
  const preference = themeFontPreference(settings);
  return preference === 'theme' ? (THEMES[theme]?.font || 'default') : preference;
}

function applyFontStyle(style) {
  document.body.toggleAttribute('data-native-font',themeFontPreference(loadSettings())==='theme');
  const map = {
    default:    "'Plus Jakarta Sans', sans-serif",
    system:     "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
    terminal:   "'Consolas', 'Menlo', 'Monaco', 'Courier New', monospace",
    // Theme-specific authentic fonts
    vscode:     "'Consolas', 'Menlo', 'Monaco', 'Courier New', monospace",
    powershell: "'Cascadia Code', 'Cascadia Mono', 'Consolas', 'Courier New', monospace",
    cmd:        "'Lucida Console', 'Consolas', 'Courier New', monospace",
    kali:       "'JetBrains Mono', 'Fira Code', 'Consolas', 'Courier New', monospace",
    ubuntu:     "'Ubuntu Mono', 'Consolas', 'Courier New', monospace",
  };
  // Lazy-load Cascadia Code only when the PowerShell theme is active
  if (style === 'powershell' && !document.getElementById('font-cascadia')) {
    const l = document.createElement('link');
    l.id   = 'font-cascadia'; l.rel = 'stylesheet';
    l.href = 'https://cdn.jsdelivr.net/npm/@fontsource/cascadia-code@4.2.1/index.css';
    document.head.appendChild(l);
  }
  document.documentElement.style.setProperty('--font-body', map[style] || map.default);
}

function applyNavPosition(pos) {
  const app = document.getElementById('app');
  app.classList.remove('nav-top', 'nav-bottom', 'nav-left', 'nav-right');
  app.classList.add('nav-' + pos);

  const isSide      = pos === 'left' || pos === 'right';
  const nav         = document.querySelector('.bottom-nav');
  const headerRight = document.querySelector('.header-right');
  const soundsBtn   = document.getElementById('sounds-toggle');
  const homeBtn     = document.getElementById('acct-home-btn');

  if (isSide && nav) {
    // Brand mark — doberman image
    if (!nav.querySelector('.nav-side-brand')) {
      const brand = document.createElement('div');
      brand.className = 'nav-side-brand';
      const img = document.createElement('img');
      img.src = mascotSrc();
      img.alt = 'Budget DAWGs';
      img.className = 'nav-side-dob';
      brand.appendChild(img);
      nav.insertBefore(brand, nav.firstChild);
    }
    // Footer — accounts (home) button + sounds
    if (!nav.querySelector('.nav-side-footer')) {
      const footer = document.createElement('div');
      footer.className = 'nav-side-footer';
      if (homeBtn)   footer.appendChild(homeBtn);
      if (soundsBtn) footer.appendChild(soundsBtn);
      nav.appendChild(footer);
    }
  } else {
    // Remove sidebar chrome
    nav?.querySelector('.nav-side-brand')?.remove();
    const footer = nav?.querySelector('.nav-side-footer');
    if (footer) {
      // Restore sounds + home btn to header-right
      if (headerRight) {
        if (homeBtn)   headerRight.insertBefore(homeBtn, headerRight.firstChild);
        if (soundsBtn) headerRight.appendChild(soundsBtn);
      }
      footer.remove();
    }
  }
}

function applyNavItems(hiddenTabs) {
  NAV_ITEMS.forEach(item => {
    const btn = document.querySelector(`.nav-btn[data-tab="${item.key}"]`);
    if (btn) btn.style.display = hiddenTabs.includes(item.key) ? 'none' : '';
  });
}

// ── Your own mascot photo ────────────────────────────────────────────────────
// Stored under its own localStorage key, NOT inside settings. Two reasons: the
// settings blob is written on nearly every interaction and saveSettings()
// swallows failures, so a photo big enough to hit the quota there would silently
// stop settings from saving at all. Keeping it separate means a quota failure is
// isolated to the photo and can be reported honestly.
const MASCOT_KEY = 'slawminyaw_mascot';
let _customMascotCache;   // undefined = not read yet; '' = none set

// ── Splash pre-paint hint ───────────────────────────────────────────────────
// The splash used to be hardcoded to the Doberman in index.html and only got the
// real mascot once app.js reached applyTheme() — which lands after the splash has
// already been painted, so a Gengar or a custom photo appeared to swap in halfway
// through the zoom-out. Fixing that means resolving the mascot BEFORE first paint,
// which means without app.js.
//
// So applyTheme() leaves a note for the next launch: the few small values the
// inline script in index.html needs to paint the right first frame. Written here
// rather than duplicated as a theme table inline, so there's one source of truth —
// change a theme's mascot or tagline and the splash follows on the next launch
// with nothing to keep in sync.
//
// Deliberately does NOT include the photo itself. That's a data URL big enough to
// matter and it already lives under MASCOT_KEY; copying it would double the storage
// for the one thing most likely to hit the quota (see the note on MASCOT_KEY above).
// The inline script reads the photo straight from MASCOT_KEY and prefers it over
// anything here, so a stale hint can never resurface an old mascot.
const SPLASH_HINT_KEY = 'slawminyaw_splash';

function _saveSplashHint(t, theme, photo) {
  try {
    localStorage.setItem(SPLASH_HINT_KEY, JSON.stringify({
      m:   t.mascot || '',                                  // theme mascot path, '' = Doberman
      tag: t.splashTagline || 'Money on a leash.',
      cls: t.pokemon ? 'theme-pokemon theme-' + theme
         : t.team    ? 'theme-team theme-' + theme
         : theme === 'amber' ? 'theme-amber' : '',
      px:  (t.pokemon && !photo) ? 'pixelated' : 'auto',
    }));
  } catch (e) { /* a stale or missing hint just means the old Doberman-first frame */ }
}

function customMascot() {
  if (_customMascotCache === undefined) {
    try { _customMascotCache = localStorage.getItem(MASCOT_KEY) || ''; }
    catch { _customMascotCache = ''; }
  }
  return _customMascotCache;
}
// Returns true on success, false if storage rejected it (quota).
function setCustomMascot(dataUrl) {
  try {
    if (dataUrl) localStorage.setItem(MASCOT_KEY, dataUrl);
    else         localStorage.removeItem(MASCOT_KEY);
    _customMascotCache = dataUrl || '';
    return true;
  } catch { return false; }
}

// A phone photo is several megabytes — far too big to sit in localStorage beside
// your financial data. Whatever square the user framed is rescaled to 320px, which
// is larger than the biggest place it's drawn (the 222px splash), then encoded as
// JPEG. Typical result is 20–50 KB.
const MASCOT_MAX = 320;

// Cut `size`x`size` source pixels starting at (sx, sy) down to a 320px square.
function _encodeMascot(img, sx, sy, size) {
  const c = document.createElement('canvas');
  c.width = c.height = MASCOT_MAX;
  const ctx = c.getContext('2d');
  // White underlay: a transparent PNG would otherwise flatten to black in JPEG.
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, MASCOT_MAX, MASCOT_MAX);
  ctx.drawImage(img, sx, sy, size, size, 0, 0, MASCOT_MAX, MASCOT_MAX);
  try { return c.toDataURL('image/jpeg', 0.85); } catch { return null; }
}

// Framing step — drag to move, pinch/slider/wheel to zoom, then confirm.
// Geometry: the <img> is sized to dispW x dispH and centred in a square stage of
// side S, then nudged by (tx, ty). At zoom 1 it is scaled to *cover* the stage, so
// there is never a gap. Panning is clamped to |tx| <= (dispW - S) / 2 (and the same
// for ty), which is exactly the slack between the image and the frame.
// onDone(dataUrl) on confirm; onDone(null) if the file wasn't a readable image.
// Cancelling closes without calling back at all.
function openMascotCropper(file, onDone) {
  const url = URL.createObjectURL(file);
  const img = new Image();

  img.onerror = () => { URL.revokeObjectURL(url); onDone(null); };
  img.onload = () => {
    const nw = img.naturalWidth, nh = img.naturalHeight;

    const el = document.createElement('div');
    el.id = 'mascot-crop';
    el.className = 'mcrop';
    el.innerHTML = `
      <div class="mcrop-card" role="dialog" aria-modal="true" aria-label="Position your photo">
        <div class="mcrop-title">Position your photo</div>
        <div class="mcrop-stage"><img class="mcrop-img" alt=""></div>
        <div class="mcrop-zoom">
          <span aria-hidden="true">−</span>
          <input type="range" class="mcrop-range" min="1" max="4" step="0.01" value="1"
                 aria-label="Zoom">
          <span aria-hidden="true">+</span>
        </div>
        <p class="mcrop-hint">Drag to move · pinch or use the slider to zoom</p>
        <div class="mcrop-btns">
          <button class="btn-secondary mcrop-cancel" type="button">Cancel</button>
          <button class="btn-primary mcrop-save" type="button">Use photo</button>
        </div>
      </div>`;
    document.body.appendChild(el);

    const stage  = el.querySelector('.mcrop-stage');
    const imgEl  = el.querySelector('.mcrop-img');
    const range  = el.querySelector('.mcrop-range');
    imgEl.src = url;

    let S = stage.getBoundingClientRect().width || 240;
    let zoom = 1, tx = 0, ty = 0;

    // Derived from the live S, not captured once — the stage can be remeasured
    // after layout settles, and a stale cover scale would let a gap open up.
    const baseScale = () => Math.max(S / nw, S / nh);
    const total = () => baseScale() * zoom;
    const dispW = () => nw * total();
    const dispH = () => nh * total();
    const clamp = () => {
      const mx = Math.max(0, (dispW() - S) / 2);
      const my = Math.max(0, (dispH() - S) / 2);
      tx = Math.min(mx, Math.max(-mx, tx));
      ty = Math.min(my, Math.max(-my, ty));
    };
    const draw = () => {
      clamp();
      imgEl.style.width  = dispW() + 'px';
      imgEl.style.height = dispH() + 'px';
      imgEl.style.transform = `translate(-50%, -50%) translate(${tx}px, ${ty}px)`;
    };
    draw();

    // Zoom about the centre of the frame, keeping the same point under it.
    const setZoom = z => {
      const prev = total();
      zoom = Math.min(4, Math.max(1, z));
      const ratio = total() / prev;
      tx *= ratio; ty *= ratio;
      if (range.value !== String(zoom)) range.value = zoom;
      draw();
    };

    // ── pan + pinch ─────────────────────────────────────────────────────────
    const pts = new Map();
    let startDist = 0, startZoom = 1;
    stage.addEventListener('pointerdown', e => {
      stage.setPointerCapture(e.pointerId);
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pts.size === 2) {
        const [a, b] = [...pts.values()];
        startDist = Math.hypot(a.x - b.x, a.y - b.y) || 1;
        startZoom = zoom;
      }
    });
    stage.addEventListener('pointermove', e => {
      const p = pts.get(e.pointerId);
      if (!p) return;
      if (pts.size === 1) {
        tx += e.clientX - p.x;
        ty += e.clientY - p.y;
        p.x = e.clientX; p.y = e.clientY;
        draw();
      } else if (pts.size === 2) {
        p.x = e.clientX; p.y = e.clientY;
        const [a, b] = [...pts.values()];
        setZoom(startZoom * (Math.hypot(a.x - b.x, a.y - b.y) / startDist));
      }
    });
    const release = e => { pts.delete(e.pointerId); };
    stage.addEventListener('pointerup', release);
    stage.addEventListener('pointercancel', release);
    // Desktop convenience; the slider is the primary control on touch.
    stage.addEventListener('wheel', e => {
      e.preventDefault();
      setZoom(zoom * (e.deltaY < 0 ? 1.08 : 1 / 1.08));
    }, { passive: false });
    range.addEventListener('input', () => setZoom(parseFloat(range.value)));

    // ── close / confirm ─────────────────────────────────────────────────────
    const close = () => {
      document.removeEventListener('keydown', onKey);
      URL.revokeObjectURL(url);
      el.remove();
    };
    const onKey = e => {
      if (e.key === 'Escape') { close(); }
      else if (e.key === 'Enter') { save(); }
    };
    const save = () => {
      // Map the visible frame back to source pixels.
      const t = total();
      const size = S / t;
      const sx = (dispW() / 2 - S / 2 - tx) / t;
      const sy = (dispH() / 2 - S / 2 - ty) / t;
      // Guard against sub-pixel drift pushing the rect outside the bitmap.
      const cx = Math.max(0, Math.min(nw - size, sx));
      const cy = Math.max(0, Math.min(nh - size, sy));
      const out = _encodeMascot(img, cx, cy, size);
      close();
      onDone(out);
    };
    el.querySelector('.mcrop-cancel').addEventListener('click', close);
    el.querySelector('.mcrop-save').addEventListener('click', save);
    el.addEventListener('click', e => { if (e.target === el) close(); });
    document.addEventListener('keydown', onKey);

    // The stage width isn't final until layout settles on some phones.
    requestAnimationFrame(() => {
      const w = stage.getBoundingClientRect().width;
      if (w && Math.abs(w - S) > 0.5) { S = w; draw(); }
    });
  };

  img.src = url;
}

// Current mascot image — your own photo if you've set one, else the Pokémon/team
// sprite for those themes, else the Doberman.
function mascotSrc() {
  const custom = customMascot();
  if (custom) return custom;
  const t = THEMES[loadSettings().theme];
  return (t && t.mascot) ? t.mascot : './doberman.webp';
}
// Dashboard hero tagline — themed for Pokémon, else the DAWG "LOCK TF IN." glitch tagline
function heroTaglineHTML() {
  const t = THEMES[loadSettings().theme];
  if (t && (t.pokemon || t.team) && t.tagline) return `<div class="dawg-hero-tagline">${t.tagline}</div>`;
  return `<div class="dawg-hero-tagline">YOUR DAWG<br>IS WATCHING.<br><em class="dawg-lockin" data-glitch="LOCK TF IN.">LOCK TF IN.</em></div>`;
}
// Dashboard hero mascot — the Gengar theme shows the full ghost line (Haunter · Gengar ·
// Gastly). Gengar (center) is the vibrant Gen-4 sprite; the animated Gen-5 flankers keep
// the group in motion. Every other theme keeps the single mascot + bark pair untouched.
function heroMascotHTML() {
  // Your own photo replaces the whole arrangement, including the Gengar trio —
  // one photo flanked by two Pokémon would read as an accident.
  if (loadSettings().theme === 'gengar' && !customMascot()) {
    return `<div class="dawg-hero-dob gengar-trio">
        <img src="./poke-haunter.gif" class="gtrio-side gtrio-l" alt="">
        <img src="./poke-gengar.gif"  class="gtrio-mid" alt="">
        <img src="./poke-gastly.gif"  class="gtrio-side gtrio-r" alt="">
      </div>`;
  }
  return `<div class="dawg-hero-dob">
          <img src="${mascotSrc()}" class="dawg-dob-idle" alt="">
          <img src="./maddawg.webp" class="dawg-dob-bark" alt="">
        </div>`;
}

// Ambient particle overlay for Pokémon themes. Removed for all other themes.
// The darkened corner vignette that used to sit under these particles is gone —
// it dimmed the whole page and fought the palette on every Pokémon theme.
function _applyThemeFx(theme) {
  document.getElementById('poke-fx')?.remove();
  const t = THEMES[theme] || {};
  if (!t.pokemon || theme === 'bloodmoon') return;
  const fx = document.createElement('div');
  fx.id = 'poke-fx';
  fx.setAttribute('aria-hidden', 'true');
  let inner = '';
  const rnd = (a, b) => a + Math.random() * (b - a);
  if (theme === 'charizard' || theme === 'squirtle') {
    const cls = theme === 'charizard' ? 'pf-ember' : 'pf-bubble';
    for (let i = 0; i < 9; i++) {
      const left  = rnd(4, 94).toFixed(1);
      const dur   = rnd(5, 9).toFixed(1);
      const delay = rnd(0, dur).toFixed(1);           // negative → already mid-flight, desynced
      const dx    = Math.round(rnd(-26, 26));
      const sz    = (theme === 'charizard' ? rnd(3, 6) : rnd(5, 11)).toFixed(1);
      inner += `<i class="${cls}" style="left:${left}%;width:${sz}px;height:${sz}px;--dx:${dx}px;animation-duration:${dur}s;animation-delay:-${delay}s"></i>`;
    }
  }
  fx.innerHTML = inner;
  document.body.appendChild(fx);
}

function applyTheme(theme) {
  if (theme === 'auto') {
    theme = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  const t = THEMES[theme] || THEMES.dark || THEMES[Object.keys(THEMES)[0]];
  const root = document.documentElement;
  root.style.setProperty('--bg',       t.bg);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t.bg);
  root.style.setProperty('--surface',  t.surface);
  root.style.setProperty('--surface2', t.surface2);
  root.style.setProperty('--card',     t.card);
  root.style.setProperty('--accent',   t.accent);
  root.style.setProperty('--action-base', t.action || '');
  root.style.setProperty('--accent2',  t.accent2);
  root.style.setProperty('--accent-gradient', t.grad || `linear-gradient(135deg, ${t.accent} 0%, ${t.accent2} 100%)`);
  root.style.setProperty('--success',  t.success);
  root.style.setProperty('--warn',     t.warn);
  root.style.setProperty('--danger',   t.danger);
  root.style.setProperty('--text',     t.text);
  root.style.setProperty('--muted',    t.muted);
  root.style.setProperty('--border',   t.border);
  // RGB-split glitch colors — theme-specific, fall back to the classic red/cyan
  root.style.setProperty('--gl-1', t.gl1 || 'rgba(255,48,48,.9)');
  root.style.setProperty('--gl-2', t.gl2 || 'rgba(0,216,255,.9)');
  document.body.classList.toggle('light', !!t.light);
  document.body.classList.toggle('theme-amber', theme === 'amber');
  document.body.classList.toggle('theme-lux', theme === 'lux');  // luxury flourishes (gold micro-accents)
  // Terminal theme body classes — used for code-syntax styled titles in CSS
  document.body.classList.remove('theme-vscode', 'theme-powershell', 'theme-cmd', 'theme-kali', 'theme-mintlinux', 'theme-ubuntu');
  if (['vscode', 'powershell', 'cmd', 'kali', 'mintlinux', 'ubuntu'].includes(theme)) {
    document.body.classList.add('theme-' + theme);
  }
  // Pokémon themes — body.theme-pokemon gates off the Doberman/glitch identity (see CSS)
  document.body.classList.remove('theme-pokemon','theme-team','theme-gengar','theme-bloodmoon','theme-charizard','theme-squirtle','theme-bears','theme-dodgers','theme-knights','theme-celtics');
  if (t.pokemon) document.body.classList.add('theme-pokemon', 'theme-' + theme);
  if (t.team)    document.body.classList.add('theme-team', 'theme-' + theme);
  _applyThemeFx(theme);
  // Swap mascot + splash tagline on the persistent (non-re-rendered) elements
  const _photo  = customMascot();
  const _mascot = _photo || t.mascot || './doberman.webp';
  // Gates off the two-frame Doberman bark (there is no bark frame for a photo) —
  // the same thing body.theme-pokemon / body.theme-team already do for their
  // mascots, and it rounds the photo wherever it's drawn small.
  document.body.classList.toggle('mascot-photo', !!_photo);
  // Exposed as a CSS var so the skins can paint the active mascot as a silhouette
  // (CSS mask + currentColor). The theme supplies the character — Gengar on the
  // Gengar theme, the Doberman by default — and the skin supplies the treatment.
  root.style.setProperty('--mascot-url', `url("${_mascot}")`);
  // Pixel sprites only look right at whole-number scale; photos must not be.
  root.style.setProperty('--mascot-pixelated', (t.pokemon && !_photo) ? 'pixelated' : 'auto');
  document.querySelectorAll('.splash-dob-idle, .brand-dob, .dawg-nav-dob, .nav-side-dob').forEach(img => { img.src = _mascot; });
  const _splashTag = document.querySelector('.splash-tagline');
  if (_splashTag) _splashTag.textContent = t.splashTagline || 'Money on a leash.';
  _saveSplashHint(t, theme, _photo);
  // Custom / Customlight themes: apply the saved custom accent color
  if (theme === 'custom' || theme === 'customlight') {
    const _cc = loadSettings().customAccent;
    if (_cc) {
      root.style.setProperty('--accent',          _cc);
      root.style.setProperty('--accent2',         _cc);
      root.style.setProperty('--success',         _cc);
      root.style.setProperty('--accent-gradient', `linear-gradient(135deg, ${t.surface2} 0%, ${_cc} 100%)`);
    }
  }
  // Snapshot what the theme actually asked for, AFTER the custom-accent override
  // above, so a user-picked accent is what gets adjusted for a light skin rather
  // than the theme's placeholder. _stampSkinSafeColors() derives from this rather
  // than from :root, which is what stops repeated applySkin() calls compounding.
  _rawPalette = {
    accent:   root.style.getPropertyValue('--accent').trim()   || t.accent,
    accent2:  root.style.getPropertyValue('--accent2').trim()  || t.accent2,
    success:  root.style.getPropertyValue('--success').trim()  || t.success,
    warn:     root.style.getPropertyValue('--warn').trim()     || t.warn,
    danger:   root.style.getPropertyValue('--danger').trim()   || t.danger,
    gradient: root.style.getPropertyValue('--accent-gradient').trim(),
  };
  // Update category colors to match theme
  if (t.cats) Object.assign(CAT_COLORS, t.cats);
  // Theme changes never save over a font preference.
  applyFontStyle(resolveThemeFont(theme, loadSettings()));
  // All themes use the DAWG layout — always enable dawg-mode
  document.getElementById('app')?.classList.add('dawg-mode');
  // Beta skin gets the last word: it overrides body.light + theme-color above.
  applySkin(activeSkin());
  _overviewSparkCleanup?.redraw?.();
}

function _save() {
  _calcVer++;  // invalidate totals/monthTotals memos
  try {
    localStorage.setItem(accountDataKey(currentAccountId), JSON.stringify({
      transactions:    state.transactions,
      weekly_plan:     state.weekly_plan,
      budgets:         state.budgets,
      bills:           state.bills,
      goals:           state.goals,
      challenges:      state.challenges,
      startingBalance: state.startingBalance,
      ...(state.reconciliation ? { reconciliation: state.reconciliation } : {}),
      ...(state.reconciliationDraft ? { reconciliationDraft: state.reconciliationDraft } : {}),
    }));
    return true;
  } catch(e) { _showSaveError(); return false; }
}
function _saveAccounts() {
  try {
    localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(state.accounts));
  } catch(e) { _showSaveError(); }
}
// ── Boot timing readout ──────────────────────────────────────────────────────
// Diagnostic, and deliberately blunt about what it can and can't tell us.
// app.js is one blocking <script>, so the gap between the marks either side of it
// covers fetch + parse + compile + top-level execution. Resource timing gives us
// the fetch portion, so the remainder is the parse/compile/execute cost — the
// number that decides whether splitting the file would buy anything, because
// that cost is paid on every launch no matter how good the caching is.
function bootTimings() {
  const b = window.__boot;
  if (!b || !b.afterApp) return null;
  const total = b.afterApp - b.beforeApp;
  let fetchMs = null, fromCache = null, bytes = null, fetchInsideWindow = 0;
  try {
    const e = performance.getEntriesByType('resource')
      .find(r => r.name.endsWith('/app.js') || r.name.endsWith('app.js'));
    if (e) {
      fetchMs   = e.duration;
      fromCache = e.transferSize === 0;
      bytes     = e.decodedBodySize || null;
      // The preload scanner usually starts app.js downloading long before the
      // inline mark ahead of it runs, so most or all of the fetch happens OUTSIDE
      // the measured window. Subtracting the whole fetch would then wrongly
      // cancel out the parse cost — only the overlapping part belongs to us.
      fetchInsideWindow = Math.max(0, Math.min(e.responseEnd, b.afterApp) - b.beforeApp);
    }
  } catch {}
  return {
    scriptTotal: total,
    fetchMs,
    fromCache,
    bytes,
    parseExec: Math.max(0, total - fetchInsideWindow),
    fetchOverlapMs: fetchInsideWindow,
    firstRender: b.firstRender || null,
  };
}

function bootTimingHtml() {
  const t = bootTimings();
  if (!t) return '';
  const ms = n => (n == null ? '—' : (n < 10 ? n.toFixed(1) : Math.round(n)) + 'ms');
  const kb = n => (n == null ? '—' : Math.round(n / 1024) + 'KB');
  return `
    <div class="form-card">
      <h2 class="section-title" style="margin-bottom:8px">Startup</h2>
      <p class="code-hint" style="margin-bottom:12px">How long this launch took. Here to answer one question: is the size of the app's code actually slowing down opening it? Reading and preparing the code happens every single launch, no matter what's cached.</p>
      <div class="boot-rows">
        <div class="boot-row"><span>Reading + preparing the code</span><b>${ms(t.parseExec)}</b></div>
        <div class="boot-row"><span>Fetching the file${t.fromCache ? ' (from this device)' : ' (over the network)'}</span><b>${ms(t.fetchMs)}</b></div>
        <div class="boot-row"><span>Code size</span><b>${kb(t.bytes)}</b></div>
        <div class="boot-row"><span>Until the first screen appeared</span><b>${ms(t.firstRender)}</b></div>
      </div>
      <p class="code-hint" style="margin-top:10px">"Until the first screen appeared" includes the splash screen and unlock, so it's always the biggest number — the one that matters here is the first row.</p>
    </div>`;
}

// ── Screenshot mode ──────────────────────────────────────────────────────────
// Swaps every figure in the app for a coherent invented dataset so a screenshot
// can be shared without exposing real finances. "Coherent" is the point: the
// balance, the spending wheel, the runway, the week meter and the ledger are all
// derived from one set of transactions, so they agree with each other the way a
// real account does.
//
// It works by writing the demo dataset over the real storage keys, having first
// copied the real ones into a single backup entry. That means none of the ~20
// places that read account data need to know demo mode exists. Three safety
// properties hold this together:
//   1. The backup is written BEFORE anything is overwritten, so the real data
//      always exists in two places or one — never zero.
//   2. The flag is in memory only, so a fresh launch is never in demo mode.
//   3. If a backup is still present at boot, the last session ended without
//      restoring (a crash, a force-quit) — so boot restores it automatically.
const DEMO_BACKUP_KEY = 'slawminyaw_demo_backup';
let _demoMode = false;

function isDemoMode() { return _demoMode; }

// Fixed, not random: screenshots should be reproducible, and a random dataset
// would look different in every shot of the same screen.
function _demoDataset() {
  const d = new Date(); d.setHours(0, 0, 0, 0);
  const day = n => { const x = new Date(d); x.setDate(x.getDate() - n);
                     return x.toISOString().split('T')[0]; };
  const T = [];
  let i = 0;
  const add = (type, amount, date, category, description) =>
    T.push({ id: 'demo' + (++i), type, amount, date, category, description, ts: Date.now() - i * 1000 });

  // Two paychecks and a side payment — enough for the income figures to look real.
  add('income', 2480.00, day(24), 'Income', 'Direct deposit');
  add('income', 2480.00, day(10), 'Income', 'Direct deposit');
  add('income',  180.00, day(17), 'Income', 'Refund');

  // Spread across nine categories so the wheel has something to show.
  const spend = [
    ['Food', 'Corner deli',      42.80,  1], ['Food', 'Groceries',       96.15,  3],
    ['Food', 'Coffee',            5.40,  0], ['Food', 'Pizza night',     28.00,  6],
    ['Gas',  'Fuel stop',        58.20,  2], ['Gas',  'Fuel stop',       61.05,  9],
    ['Car',  'Oil change',       74.00,  5], ['Car',  'Parking',         12.00, 12],
    ['Home', 'Hardware store',   38.60,  4], ['Home', 'Light bulbs',     16.25, 11],
    ['Health', 'Pharmacy',       23.10,  7], ['Health', 'Gym',           35.00, 15],
    ['Entertainment', 'Cinema',  31.00,  8], ['Entertainment', 'Records', 22.50, 19],
    ['Tools', 'Drill bits',      27.40, 13], ['Boat', 'Mooring fee',     45.00, 21],
    ['Other', 'Post office',      9.80, 16], ['Food', 'Takeaway',        34.70, 18],
    ['Gas',  'Fuel stop',        55.90, 22], ['Home', 'Cleaning',        18.40, 25],
  ];
  spend.forEach(([cat, desc, amt, ago]) => add('expense', amt, day(ago), cat, desc));

  return {
    accounts: [
      { id: 'main',    name: 'Checking', type: 'checking' },
      { id: 'savings', name: 'Savings',  type: 'savings'  },
    ],
    data: {
      main: {
        transactions: T,
        startingBalance: 1850,
        weekly_plan: { stop_at: '500', bills: '340' },
        bills: [
          { id: 'db1', name: 'Rent',      amount: 1250, dueDay: 1,  category: 'Home' },
          { id: 'db2', name: 'Phone',     amount:   45, dueDay: 12, category: 'Other' },
          { id: 'db3', name: 'Internet',  amount:   62, dueDay: 18, category: 'Home' },
          { id: 'db4', name: 'Insurance', amount:  118, dueDay: 24, category: 'Car' },
        ],
        budgets: { Food: 400, Gas: 200, Entertainment: 120 },
        goals: [{ id: 'dg1', name: 'New outboard', target: 4000, current: 1450 }],
        challenges: [],
      },
      savings: {
        transactions: [{ id: 'ds1', type: 'income', amount: 300,
                         date: day(10), category: 'Income', description: 'Transfer in' }],
        startingBalance: 5200,
        weekly_plan: {}, bills: [], budgets: {}, goals: [], challenges: [],
      },
    },
  };
}

// The financial keys demo mode swaps. Snapshots are deliberately NOT included:
// they are the user's safety net and overwriting them would put the demo set
// inside their restore points.
function _demoSwappableKeys() {
  const keys = [ACCOUNTS_KEY];
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k && k.startsWith('slawminyaw_data_')) keys.push(k);
  }
  return keys;
}

function enterDemoMode() {
  if (_demoMode) return true;
  try {
    // 1 · back up first, so the real data is never the only copy of itself
    const backup = {};
    _demoSwappableKeys().forEach(k => { backup[k] = localStorage.getItem(k); });
    localStorage.setItem(DEMO_BACKUP_KEY, JSON.stringify(backup));

    // 2 · overwrite with the demo set
    const demo = _demoDataset();
    _demoSwappableKeys().forEach(k => {
      if (k !== ACCOUNTS_KEY) localStorage.removeItem(k);
    });
    localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(demo.accounts));
    Object.entries(demo.data).forEach(([id, d]) =>
      localStorage.setItem(accountDataKey(id), JSON.stringify(d)));

    _demoMode = true;
    state.accounts   = demo.accounts;
    currentAccountId = 'main';
    _loadAccountData('main');
    _calcVer++;
    return true;
  } catch (e) {
    // Storage refused us partway: put back whatever we managed to save.
    exitDemoMode();
    return false;
  }
}

function exitDemoMode() {
  let raw = null;
  try { raw = localStorage.getItem(DEMO_BACKUP_KEY); } catch {}
  if (!raw) { _demoMode = false; return false; }
  try {
    const backup = JSON.parse(raw);
    // Clear anything demo mode created that wasn't in the backup.
    _demoSwappableKeys().forEach(k => {
      if (!(k in backup)) localStorage.removeItem(k);
    });
    Object.entries(backup).forEach(([k, v]) => {
      if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v);
    });
    localStorage.removeItem(DEMO_BACKUP_KEY);
    _demoMode = false;
    try { state.accounts = JSON.parse(localStorage.getItem(ACCOUNTS_KEY) || '[]'); } catch {}
    if (!state.accounts.some(a => a.id === currentAccountId)) {
      currentAccountId = state.accounts[0]?.id || 'main';
    }
    _loadAccountData(currentAccountId);
    _calcVer++;
    return true;
  } catch (e) { return false; }
}

// Called during boot: a leftover backup means the previous session ended while
// demo mode was on, so the real data is still sitting in the backup entry.
function recoverFromDemoMode() {
  let has = null;
  try { has = localStorage.getItem(DEMO_BACKUP_KEY); } catch {}
  if (!has) return false;
  _demoMode = true;          // so exitDemoMode treats this as an active swap
  return exitDemoMode();
}

function _loadAccountData(id) {
  if ((state.accounts || []).find(a=>a.id===id)?.archived) { id=activeAccounts()[0]?.id || id; currentAccountId=id; }
  let d = {};
  try { d = JSON.parse(localStorage.getItem(accountDataKey(id)) || '{}'); } catch(e) { d = {}; }
  state.transactions    = d.transactions    || [];
  state.weekly_plan     = d.weekly_plan     || {};
  state.budgets         = d.budgets         || {};
  state.bills           = d.bills           || [];
  state.goals           = d.goals           || [];
  state.challenges      = d.challenges      || [];
  state.startingBalance = parseFloat(d.startingBalance) || 0;
  state.reconciliation = d.reconciliation || null;
  state.reconciliationDraft = d.reconciliationDraft || null;
  // Every load replaces the calculation inputs, including direct Accounts-page
  // switches, browser-back navigation, and restores of the same account ID.
  _calcVer++;
}

const api = {
  async load() {
    const accStr = localStorage.getItem(ACCOUNTS_KEY);
    let parsedAccts = null;
    if (accStr) {
      try { parsedAccts = JSON.parse(accStr); }
      catch (e) { console.error('Corrupt accounts data — keeping a backup and resetting', e);
        try { localStorage.setItem(ACCOUNTS_KEY + '_corrupt_backup', accStr); } catch {} }
    }
    if (Array.isArray(parsedAccts) && parsedAccts.length) {
      state.accounts = parsedAccts;
    } else if (accStr && parsedAccts === null) {
      // Stored data was present but unparseable — fall back to defaults rather than bricking boot.
      state.accounts = defaultAccounts();
      _saveAccounts();
    } else {
      // Migrate from old single-key format
      let old = {};
      try { old = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}'); } catch { old = {}; }
      state.accounts = old.accounts || defaultAccounts();
      _saveAccounts();
      if (old.transactions !== undefined || old.budgets !== undefined) {
        localStorage.setItem(accountDataKey('main'), JSON.stringify({
          transactions: old.transactions || [],
          weekly_plan:  old.weekly_plan  || {},
          budgets:      old.budgets      || {},
          bills:        old.bills        || [],
          goals:        old.goals        || [],
        }));
      }
    }
    if (!state.accounts.length) state.accounts = defaultAccounts();
    if (!state.accounts.find(a => a.id === 'main')) {
      state.accounts.unshift({ id: 'main', name: 'Main', type: 'checking' });
      _saveAccounts();
    }
    if (!state.accounts.some(a => a.id === currentAccountId && !a.archived)) currentAccountId = activeAccounts()[0]?.id || 'main';
    _loadAccountData(currentAccountId);
  },
  async switchAccount(id, useSkeleton = false) {
    currentAccountId = id;
    _loadAccountData(id);
    updateAccountSwitcher();
    currentTab = 'dashboard'; // always land on dashboard when switching accounts
    // Rebuild the bottom nav for this account (e.g. hide Weekly for debt accounts)
    renderDawgNav();
    // Sync nav active states — switchAccount bypasses showTab() so we do it here
    document.querySelectorAll('.nav-btn').forEach(b =>
      b.classList.toggle('active', b.dataset.tab === 'dashboard'));
    document.querySelectorAll('.dawg-nav-btn[data-tab]').forEach(b =>
      b.classList.toggle('dawg-nav-active', b.dataset.tab === 'dashboard'));
    // In-app switches show a brief shimmer so the new account's data feels loaded
    if (useSkeleton) {
      const _m = document.getElementById('main-content');
      if (_m) { _pageTransition = 'fade'; _m.innerHTML = _dawgSkeleton(); await new Promise(r => setTimeout(r, 260)); }
    }
    render();
  },
  async addAccount(name, type) {
    const id = 'acct_' + Date.now();
    state.accounts.push({ id, name, type });
    _saveAccounts();
    localStorage.setItem(accountDataKey(id), JSON.stringify({
      transactions: [], weekly_plan: {}, budgets: {}, bills: [], goals: []
    }));
    updateAccountSwitcher();
  },
  async deleteAccount(id) {
    if (id === 'main') return;
    state.accounts = state.accounts.filter(a => a.id !== id);
    localStorage.removeItem(accountDataKey(id));
    _saveAccounts();
    if (currentAccountId === id) {
      currentAccountId = 'main';
      _loadAccountData('main');
    }
    updateAccountSwitcher();
  },
  async renameAccount(id, name) {
    const acct = state.accounts.find(a => a.id === id);
    if (acct) { acct.name = name; _saveAccounts(); updateAccountSwitcher(); }
  },
  async addTransaction(t)          { state.transactions.push(t); _save(); },
  async deleteTransaction(idx, { undo = true } = {}) {
    if (undo) changeLedgerWithUndo('Transaction deleted', () => state.transactions.splice(idx,1));
    else { state.transactions.splice(idx,1); _save(); }
  },
  async patchTransaction(idx, upd) { changeLedgerWithUndo('Transaction updated', () => { Object.assign(state.transactions[idx],upd); if (state.transactions[idx].type !== 'expense' || state.transactions[idx]._xfer || state.transactions[idx]._billTxnId) delete state.transactions[idx].status; }); },
  async saveWeeklyPlan(plan)       { state.weekly_plan = plan; _save(); },
  async saveBudgets(b)             { state.budgets = b; _save(); },
  async saveBills(bills)           { state.bills = bills; _save(); },
  async saveGoals(goals)           { state.goals = goals; _save(); },
  async saveChallenges(c)          { state.challenges = c; _save(); },
  async saveAccounts(accounts)     { state.accounts = accounts; _saveAccounts(); },
};

// ── recurring ──────────────────────────────────────────────────────────────
async function processRecurring() {
  const currentMonth = localMonthKey();
  const sources = new Map();
  for (const t of state.transactions) {
    if (t.recurring !== true) continue;
    // Older monthly copies inherited the original timestamp and recurring flag.
    // Keep one schedule per source, without removing any recorded money. Entries
    // without an identity stay independent: matching labels alone aren't proof
    // that two user-entered schedules are the same.
    const sourceId = t._recurringSourceId || (t.ts != null
      ? JSON.stringify(['monthly', currentAccountId, t.ts, t.type, t.amount, t.category, t.description])
      : 'monthly-' + crypto.randomUUID());
    t._recurringSourceId = sourceId;
    const source = sources.get(sourceId);
    const postedMonth = [t.recur_month || '', (t.date || '').slice(0, 7)].sort().pop();
    if (source) {
      t.recurring = false;
      source.recur_month = [source.recur_month || '', postedMonth].sort().pop();
    } else {
      t.recur_month = postedMonth;
      sources.set(sourceId, t);
    }
  }
  let nextStamp = state.transactions.reduce((max, t) => Math.max(max, Number(t.ts) || 0), Date.now());
  for (const t of sources.values()) {
    if (t.recur_month < currentMonth) {
      state.transactions.push({
        ...t, date: currentMonth + '-01', recur_month: currentMonth,
        recurring: false, ts: ++nextStamp,
      });
      t.recur_month = currentMonth;
    }
  }
  // Monthly interest for credit/loan accounts (current account only)
  const acct = state.accounts.find(a => a.id === currentAccountId);
  if (acct && (acct.type === 'credit' || acct.type === 'loan') &&
      parseFloat(acct.interest_rate || 0) > 0 &&
      acct.last_interest_month !== currentMonth) {
    let ai = 0, ae = 0;
    for (const t of state.transactions) { if (t.type==='income') ai+=t.amount; else ae+=t.amount; }
    const bal = Math.max(0, (state.startingBalance || 0) + ae - ai);
    if (bal > 0) {
      const monthlyInterest = parseFloat((bal * parseFloat(acct.interest_rate) / 100 / 12).toFixed(2));
      if (monthlyInterest >= 0.01) {
        const interestId = `_interest_${currentMonth}_${acct.id}`;
        if (!state.transactions.find(t => t.id === interestId)) {
          state.transactions.push({
            id: interestId, type:'expense', amount: monthlyInterest,
            category:'Interest', description:`Interest charge (${acct.interest_rate}% APR)`,
            date: currentMonth + '-01', _auto: true,
          });
        }
      }
    }
    acct.last_interest_month = currentMonth;
    _saveAccounts();
  }
  _save();
}

// ── helpers ────────────────────────────────────────────────────────────────
// ── computation cache — invalidated on every _save() ────────────────────────
let _calcVer = 0;          // bumped by _save(); memos keyed on this
let _totalsCache = null;   // { ver, result }
const _monthCache = {};    // { [monthStr+ver]: result }
let _runBalCache = null;   // { ver, map } — memo for calcRunningBalances()
let _balAsOfCache = { ver: -1, m: {} };  // memo for balanceAsOf(), keyed by dateStr
let _netWorthCache = null; // { key, result } — memo for getNetWorth()

function totals() {
  if (_totalsCache && _totalsCache.ver === _calcVer) return _totalsCache.result;
  let income = 0, expense = 0;
  const centsByCategory = Object.create(null);
  for (const t of state.transactions) {
    const amount = bankMatchCents(t.amount);
    if (amount === null || amount < 0) continue;
    if (t.type === 'income') income += amount;
    else if (t.type === 'expense') { expense += amount; centsByCategory[t.category] = (centsByCategory[t.category] || 0) + amount; }
  }
  const bycat = Object.fromEntries(Object.entries(centsByCategory).map(([key,value]) => [key,value/100]));
  const result = {income:income/100,expense:expense/100,bycat};
  _totalsCache = { ver: _calcVer, result };
  return result;
}


// Current months compare matching calendar days; completed months compare in full.
// Transfers move money between accounts and are not income or spending.
// Use the same exclusions as weekly/daily spending, including bill payments
// and balance adjustments. Refunds reverse spending; regular income is ignored.
function calculateMonthComparison(transactions, month, asOf = today()) {
  const previous = shiftMonthKey(month, -1);
  const [year, number] = previous.split('-').map(Number);
  const currentMonth = asOf.slice(0, 7) === month;
  const day = currentMonth ? Number(asOf.slice(8, 10)) : 31;
  const [currentYear, currentNumber] = month.split('-').map(Number);
  const end = month + '-' + String(Math.min(day, new Date(currentYear, currentNumber, 0).getDate())).padStart(2, '0');
  const previousEnd = previous + '-' + String(Math.min(day, new Date(year, number, 0).getDate())).padStart(2, '0');
  const total = (key, cutoff) => {
    const result = { income: 0, expense: 0, refunds: 0, net: 0, count: 0 };
    for (const t of transactions || []) {
      if (!t.date || !t.date.startsWith(key + '-') || t.date > cutoff || t._xfer || !['income', 'expense'].includes(t.type)) continue;
      const amount = Number(t.amount);
      if (!Number.isFinite(amount) || isExcludedFromSpend(t)) continue;
      if (t.type === 'expense') {
        result.expense += amount;
        result.count++;
      } else if (isRefundIncome(t)) {
        result.refunds += amount;
        result.count++;
      }
    }
    result.expense = Math.max(0, result.expense - result.refunds);
    result.net = result.income - result.expense;
    return result;
  };
  return { month, previous, end, previousEnd, currentMonth, current: total(month, end), prior: total(previous, previousEnd) };
}

// Monthly pace uses the whole prior month as its baseline. Matching-day totals
// remain available separately for category reports; neither view uses weeks.
function calculateMonthlyPace(transactions, month, asOf = today()) {
  const comparison = calculateMonthComparison(transactions, month, asOf);
  const prior = calculateMonthComparison(transactions, comparison.previous, asOf).current;
  const [year, number] = month.split('-').map(Number);
  const daysInMonth = new Date(year, number, 0).getDate();
  const future = month > asOf.slice(0, 7);
  const daysElapsed = future ? 0 : comparison.currentMonth ? Number(asOf.slice(8, 10)) : daysInMonth;
  const round = amount => Math.round(amount * 100) / 100;
  const spent = round(comparison.current.expense);
  const baseline = round(prior.expense);
  const projected = daysElapsed > 0 && comparison.current.count > 0 ? round(spent / daysElapsed * daysInMonth) : null;
  const delta = projected === null ? null : round(projected - baseline);
  // Five percent prevents tiny changes from constantly flipping the live label.
  // Finished months show exact recorded differences instead of a forecast.
  const tolerance = comparison.currentMonth ? baseline * 0.05 : 0;
  const status = future ? 'future' : !prior.count ? 'no-baseline' : projected === null ? 'empty'
    : Math.abs(delta) <= tolerance + 0.005 ? 'on' : delta < 0 ? 'under' : 'over';
  return { ...comparison, prior, daysInMonth, daysElapsed, spent, baseline, projected, delta, status,
    expectedByNow: round(baseline * daysElapsed / daysInMonth) };
}

function monthlyPaceSummary(pace) {
  const {status, currentMonth, delta} = pace;
  if (status === 'future') return {headline:'Pace starts when the month begins', detail:'Future entries are not used to estimate your current spending pace.', tone:''};
  if (status === 'no-baseline') return {headline:'No comparison yet', detail:'Record last month’s discretionary spending to establish a baseline.', tone:''};
  if (status === 'empty') return {headline:'No spending recorded yet', detail:'Add this month’s spending to estimate your pace.', tone:''};
  const difference = Math.abs(delta) < 0.005 ? 'the same as last month' : `${fmt(Math.abs(delta))} ${delta < 0 ? 'less' : 'more'} than last month`;
  if (!currentMonth) return {
    headline: delta === 0 ? 'Spending is unchanged' : `${fmt(Math.abs(delta))} ${delta < 0 ? 'less' : 'more'} spent`,
    detail:`${monthKeyLabel(pace.month)} vs ${monthKeyLabel(pace.previous)} · complete months.`,
    tone:status === 'under' ? ' comparison-better' : status === 'over' ? ' comparison-worse' : '',
  };
  return {
    headline:status === 'on' ? 'On pace' : status === 'under' ? 'Under pace' : 'Over pace',
    detail:`At this rate, you’ll finish ${difference}.`,
    tone:status === 'over' ? ' comparison-worse' : ' comparison-better',
  };
}

function renderMonthComparison(skinned = false, month = dashMonth, compact = false) {
  const pace = calculateMonthlyPace(state.transactions, month);
  const summary = monthlyPaceSummary(pace);
  const current = pace.currentMonth;
  const title = current ? 'Monthly spending pace' : 'Spending vs last month';
  const showDifference = current && ['on', 'under', 'over'].includes(pace.status);
  const difference = showDifference ? `${fmt(Math.abs(pace.delta))} ${pace.delta < 0 ? 'under' : pace.delta > 0 ? 'over' : 'difference'}` : '';
  const compactAmount = showDifference ? ` · ${fmt(Math.abs(pace.delta))}${pace.status === 'on' ? pace.delta < 0 ? ' under' : pace.delta > 0 ? ' over' : ' difference' : ''}` : '';
  const shortDate = value => new Date(value + 'T12:00:00').toLocaleDateString('en-US', {month:'short', day:'numeric'});
  return `<section class="${skinned ? 'sk-card' : 'dawg-section-card'} month-comparison${compact ? ' month-comparison-compact' : ''}" aria-label="${title}">
    ${compact ? `<details class="month-pace-details"><summary><span>Monthly pace</span><span class="pace-compact-status${summary.tone}">${summary.headline}<strong class="comparison-value">${compactAmount}</strong></span></summary>` : `<div class="comparison-summary"><span class="${skinned ? 'sk-eyebrow' : 'dawg-card-title'}">${title}</span><span class="comparison-amount${!current ? ' comparison-value' : ''}${summary.tone}">${summary.headline}${showDifference ? `<strong class="pace-difference comparison-value">${difference}</strong>` : ''}</span></div>`}
    ${current ? `<div class="pace-estimate"><span>Estimated month-end</span><strong class="comparison-value">${pace.projected === null ? '—' : fmt(pace.projected)}</strong></div>` : ''}
    <p class="comparison-caption${pace.delta !== null && !['no-baseline','future'].includes(pace.status) ? ' comparison-value' : ''}">${summary.detail}</p>
    ${pace.status !== 'future' ? `<dl class="pace-totals"><div><dt>${current ? 'Spent so far' : monthKeyLabel(month)}</dt><dd class="comparison-value">${fmt(pace.spent)}</dd></div><div><dt>Last month · full month</dt><dd class="comparison-value">${pace.prior.count ? fmt(pace.baseline) : '—'}</dd></div></dl>` : ''}
    ${current ? `<${compact ? 'div' : 'details'} class="pace-method">${compact ? `<h3>How pace works · through ${shortDate(pace.end)}</h3>` : `<summary>How pace works · through ${shortDate(pace.end)}</summary>`}<p>${pace.daysElapsed} of ${pace.daysInMonth} days. The estimate extends your daily average across this month; large purchases or missing entries can change it. ${pace.prior.count ? `<span class="comparison-value">Last month’s total spread across this month would be ${fmt(pace.expectedByNow)} by today.</span> ` : ''}On pace means within 5% of last month’s full total. Bills, transfers, and excluded entries are omitted; refunds reduce spending.</p></${compact ? 'div' : 'details'}>` : ''}
    ${compact ? '</details>' : ''}
  </section>`;
}

// Read-only forecast for one cash account. Scheduled pay is shown separately;
// it never enters the recorded balance or the allowance before it arrives.
function calculatePaydayForecast({account, transactions = [], bills = [], plan = {}, startingBalance = 0}, asOf = today()) {
  const schedule = account?.paySchedule;
  if (!account || ['credit', 'loan', 'roth_ira', 'traditional_ira', '401k', 'hsa'].includes(account.type) || !schedule?.enabled) return null;
  const validDate = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value + 'T12:00:00Z')) && new Date(value + 'T12:00:00Z').toISOString().slice(0, 10) === value;
  const paycheck = Number(schedule.amount);
  const payDate = schedule.nextPayDate;
  const dayNumber = value => Date.parse(value + 'T12:00:00Z') / 86400000;
  if (!validDate(payDate) || !validDate(asOf) || !Number.isFinite(paycheck) || paycheck <= 0 || payDate <= asOf || dayNumber(payDate) - dayNumber(asOf) > 366) return {status:'review'};
  const round = value => Math.round(value * 100) / 100;
  const days = dayNumber(payDate) - dayNumber(asOf);
  let balance = Number.isFinite(Number(startingBalance)) ? Number(startingBalance) : 0;
  const events = [];
  for (const t of transactions) {
    const amount = Number(t.amount);
    if (!validDate(t.date) || !Number.isFinite(amount) || amount < 0 || !['income', 'expense'].includes(t.type)) continue;
    const change = t.type === 'income' ? amount : -amount;
    if (t.date <= asOf) balance += change;
    // The horizon ends before payday's deposits. Payday expenses are held first.
    else if (t.date <= payDate && (t.type === 'expense' || t.date < payDate)) events.push({date:t.date, dueDate:t.date, label:t.description || t.category || 'Recorded entry', change, kind:'recorded'});
  }
  let month = asOf.slice(0, 7);
  let billsTotal = 0;
  while (month <= payDate.slice(0, 7)) {
    for (const bill of bills) {
      const amount = billOccurrenceAmount(bill,month);
      const paid = Array.isArray(bill.paidMonths) ? bill.paidMonths : bill.paidMonth ? [bill.paidMonth] : [];
      const dueDate = billOccurrenceDate(bill,month);
      if (!dueDate || paid.includes(month) || dueDate > payDate || !Number.isFinite(amount) || amount <= 0) continue;
      // Current-month overdue bills remain due today; earlier months aren't
      // invented as arrears when the bill has no historical schedule data.
      events.push({date:dueDate < asOf ? asOf : dueDate, dueDate, label:bill.name || 'Bill', change:-amount, kind:'bill'});
      billsTotal += amount;
    }
    month = shiftMonthKey(month, 1);
  }
  events.sort((a, b) => a.date.localeCompare(b.date) || a.change - b.change);
  balance = round(balance);
  let running = balance, lowest = balance, lowestDate = asOf;
  for (const event of events) {
    running = round(running + event.change);
    event.balance = running;
    if (running < lowest) { lowest = running; lowestDate = event.date; }
  }
  const buffer = Math.max(0, Number(plan.stop_at) || 0);
  // Preserve a manually chosen reserve without subtracting the same bills twice.
  const extraReserve = plan.bills_source === 'tracked' ? 0 : Math.max(0, (Number(plan.bills) || 0) - billsTotal);
  const protectedAmount = round(buffer + extraReserve);
  const allowance = round(Math.max(0, lowest - protectedAmount));
  return {status:'ready', payDate, paycheck:round(paycheck), days, balance, billsTotal:round(billsTotal), buffer,
    extraReserve:round(extraReserve), lowest, lowestDate, allowance, gap:round(Math.max(0, protectedAmount - lowest)),
    perDay:Math.floor(allowance / days * 100) / 100, beforePay:running, events};
}

function renderPaydayTimeline(f) {
  const date = value => new Date(value + 'T12:00:00').toLocaleDateString('en-US', {month:'short', day:'numeric'});
  return `<details class="pace-method payday-details"><summary>Payday timeline &amp; calculation</summary>
      <p>Only this account. Includes this month’s overdue bills and bills due through payday; review earlier unpaid months separately in Bills. Balances below include dated entries before everyday spending. Payday expenses are held before any deposits.</p>
      <ol class="payday-timeline"><li><span>Today · recorded balance</span><strong class="comparison-value">${fmt(f.balance)}</strong></li>
      ${f.events.map(event => `<li><span>${date(event.date)} · ${_escHtml(event.label)}${event.dueDate < today() ? ' (overdue)' : ''}<small>${event.kind === 'bill' ? 'Unpaid bill' : 'Dated entry'} · <span class="comparison-value">${event.change < 0 ? '−' : '+'}${fmt(Math.abs(event.change))}</span></small></span><strong class="comparison-value">${fmt(event.balance)}</strong></li>`).join('')}
      <li><span>${date(f.payDate)} · expected paycheck<small>Not yet included in your recorded balance or allowance</small></span><strong class="comparison-value">+${fmt(f.paycheck)}</strong></li></ol>
      <p class="comparison-value">Allowance = lowest scheduled balance ${fmt(f.lowest)} − buffer ${fmt(f.buffer)} − additional manual reserve ${fmt(f.extraReserve)}, with a minimum of $0. Bills are deducted once. A manual reserve is held only for the amount above the bills shown here.</p>
      <p>The daily amount divides this allowance across today through the day before payday. Earlier income can increase later balances; the allowance conservatively protects the lowest balance. Unrecorded spending and other recurring entries can change the result. Weekly limits use a separate monthly window.</p>
      <div class="payday-actions"><button type="button" class="btn-secondary" data-payday-go="bills">Review bills</button><button type="button" class="btn-secondary" data-payday-go="weekly">Buffer &amp; reserve</button><button type="button" class="btn-secondary" data-payday-go="accounts">Paycheck schedule</button></div>
    </details>`;
}

function renderPaydayForecast(skinned = false) {
  const forecast = calculatePaydayForecast({account:_currentAcct(), transactions:state.transactions, bills:state.bills,
    plan:state.weekly_plan || {}, startingBalance:state.startingBalance});
  if (!forecast) return '';
  const cardClass = skinned ? 'sk-card' : 'dawg-section-card';
  const titleClass = skinned ? 'sk-eyebrow' : 'dawg-card-title';
  if (forecast.status !== 'ready') return `<section class="${cardClass} payday-card" aria-label="Before next payday"><span class="${titleClass}">Before next payday</span><p class="code-hint">Review your paycheck amount and next date in Accounts. A payment due today must be recorded before forecasting the next payday.</p><button type="button" class="btn-secondary" data-payday-go="accounts">Review paycheck</button></section>`;
  const f = forecast;
  const date = value => new Date(value + 'T12:00:00').toLocaleDateString('en-US', {month:'short', day:'numeric'});
  return `<section class="${cardClass} payday-card" aria-label="Before next payday">
    <div class="comparison-summary"><span class="${titleClass}">Before next payday</span><span class="payday-date">${date(f.payDate)}</span></div>
    <div class="payday-allowance"><strong class="comparison-value">${fmt(f.allowance)}</strong><span>estimated spending allowance</span></div>
    <p class="comparison-caption"><span class="comparison-value">${fmt(f.perDay)} per day</span> across ${f.days} day${f.days === 1 ? '' : 's'}, until payday.</p>
    ${f.gap > 0 ? `<p class="payday-warning comparison-value">${fmt(f.gap)} gap after bills, your buffer, and any extra reserve. Review before spending.</p>` : ''}
    <dl class="pace-totals"><div><dt>Unpaid bills through payday</dt><dd class="comparison-value">${fmt(f.billsTotal)}</dd></div><div><dt>Lowest scheduled balance</dt><dd class="comparison-value">${fmt(f.lowest)} · ${date(f.lowestDate)}</dd></div></dl>
    ${renderPaydayTimeline(f)}
  </section>`;
}


// The selector changes the displayed period, never the saved spending plan.
// Reuse the same dynamic daily/monthly allowance as Weekly; track the weekly target separately.
function homeSpendingView(period, dailyLimit, weeklySummary, forecast) {
  const canForecast = forecast?.status === 'ready';
  const selected = period === 'day' ? 'day' : period === 'payday' && canForecast ? 'payday' : 'week';
  return {period:selected, amount:selected === 'day' ? (Number.isFinite(Number(dailyLimit)) ? Math.max(0, Number(dailyLimit)) : 0) : selected === 'payday' ? forecast.allowance : weeklySummary.left};
}

function renderHomeSpending(inputs, skinned = false) {
  const {dailyLimit, weeklySummary, daySpent, weekSpent, math} = inputs;
  const forecast = calculatePaydayForecast({account:_currentAcct(), transactions:state.transactions, bills:state.bills,
    plan:state.weekly_plan || {}, startingBalance:state.startingBalance});
  const savedPeriod = loadSettings().homeSpendPeriod || (forecast?.status === 'ready' ? 'payday' : 'week');
  const view = homeSpendingView(savedPeriod, dailyLimit, weeklySummary, forecast);
  const payday = view.period === 'payday';
  const label = view.period === 'day' ? 'Daily allowance' : payday ? 'Cash available until payday' : 'Left to spend this week';
  const date = value => new Date(value + 'T12:00:00').toLocaleDateString('en-US', {month:'short', day:'numeric'});
  const explanation = view.period === 'day' ? 'Dynamic daily allowance · same as Weekly' : payday
    ? `Cash forecast through ${date(forecast.payDate)} · bills and buffer reserved`
    : weeklySummary.target > 0 ? 'Your weekly target, capped by the available limit' : 'Weekly allowance from your monthly plan';
  return `<section class="${skinned ? 'sk-card' : 'dawg-section-card'} home-spending" aria-label="Available to spend">
    <h2 class="${skinned ? 'sk-eyebrow' : 'dawg-card-title'}">Available to spend</h2>
    <div class="home-periods" role="group" aria-label="Spending period">
      ${[['day','Today'],['week','This week'],['payday','Until payday']].map(([key,text]) => `<button type="button" data-home-period="${key}" aria-pressed="${view.period === key}"${key === 'payday' && forecast?.status !== 'ready' ? ' disabled title="Set a future paycheck date in Accounts"' : ''}>${text}</button>`).join('')}
    </div>
    <div class="home-spend-result" aria-live="polite"><span class="home-spend-label">${label}</span><strong class="comparison-value">${fmt(view.amount)}</strong><p>${explanation}</p>
      <p class="comparison-value">${payday ? `${fmt(forecast.perDay)} per day across ${forecast.days} days${weeklySummary.target > 0 ? ' · weekly target shown in This week' : ''}` : `${fmt(view.period === 'day' ? daySpent : weekSpent)} spent ${view.period === 'day' ? 'today' : 'this week'}`}</p>
    </div>
    ${!payday ? `<div class="home-spend-meter">${SpendingMeters.render({period:view.period,spent:view.period === 'day' ? daySpent : weekSpent,allowed:view.period === 'day' ? dailyLimit : weeklySummary.limit})}</div>` : ''}
    ${payday && forecast.gap > 0 ? `<p class="home-spend-warning comparison-value">${fmt(forecast.gap)} gap after bills and your protected balance. Review before spending.</p>` : ''}
    ${payday ? renderPaydayTimeline(forecast) : `<details class="pace-method"><summary>How this amount is calculated</summary>
      <dl class="home-math"><div><dt>Balance used by your plan</dt><dd class="comparison-value">${fmt(math.balance)}</dd></div><div><dt>Protected buffer</dt><dd class="comparison-value">${fmt(math.stopAt)}</dd></div><div><dt>${state.weekly_plan?.bills_source === 'tracked' ? 'Unpaid monthly bills' : 'Manual monthly bills reserve'}</dt><dd class="comparison-value">${fmt(math.bills)}</dd></div></dl>
      <p>${view.period === 'day' ? `The remaining balance is spread over ${math.days} calendar days left in this month, including today. This is the same daily allowance shown in Weekly. Your weekly target is tracked separately; it does not cap this amount. Recorded purchases already reduce this balance.` : 'The available weekly limit comes from the remaining monthly balance. The amount left uses the lower of your preferred weekly target and that limit, minus this week’s discretionary spending.'} Bills, transfers, and excluded entries are outside discretionary spending. Refunds reduce spending.</p>
      <p>Payday uses dated bills through the next paycheck, so its window can differ from the monthly plan.</p><button type="button" class="btn-secondary" data-payday-go="weekly">Review spending plan</button></details>`}
    ${forecast?.status !== 'ready' ? `<p class="home-schedule-note">${forecast?.status === 'review' ? 'Review your next paycheck date and amount.' : 'Set a paycheck schedule to unlock the payday view.'} <button type="button" data-payday-go="accounts">Accounts</button></p>` : ''}
    <button type="button" class="home-review-bills" data-payday-go="bills">Review bills · ${state.bills.filter(b => billOccurrenceDate(b,localMonthKey()) && !isBillPaidFor(b, localMonthKey())).length} unpaid this month</button>
  </section>`;
}

function goalSavedAmount(goal) {
  const current = Number(goal.current ?? goal.saved ?? 0);
  return Number.isFinite(current) ? Math.max(0, current) : 0;
}

function dashboardLimitStats(inputs) {
  const amount = value => Number.isFinite(Number(value)) ? Math.max(0, Math.round(Number(value) * 100) / 100) : 0;
  const weekly = inputs.weeklySummary;
  // Compare today's spending with Weekly's live daily allowance. It already
  // reflects recorded purchases; do not subtract spending from it a second time.
  const dayLimit = amount(homeSpendingView('day', inputs.dailyLimit, weekly, null).amount);
  const weekLimit = amount(weekly.limit);
  const daySpent = amount(inputs.daySpent), weekSpent = amount(inputs.weekSpent);
  return [
    {key:'day', label:'Today', limit:dayLimit, left:dayLimit, spent:daySpent, over:amount(daySpent - dayLimit),
      percent:dayLimit > 0 ? Math.min(100, daySpent / dayLimit * 100) : daySpent > 0 ? 100 : 0},
    {key:'week', label:'This week', limit:weekLimit, left:amount(weekLimit - weekSpent), spent:weekSpent, over:amount(weekSpent - weekLimit),
      percent:weekLimit > 0 ? Math.min(100, weekSpent / weekLimit * 100) : weekSpent > 0 ? 100 : 0},
  ];
}

// Current-month overdue bills plus dated obligations within the next seven days.
// Paid status is scoped to the occurrence's month, including prepayments.
function dashboardUpcomingBills(bills, asOf = today(), days = 7) {
  const dayNumber = value => Date.parse(value + 'T12:00:00Z') / 86400000;
  const end = new Date((dayNumber(asOf) + days) * 86400000).toISOString().slice(0, 10);
  const rows = [];
  for (let month = asOf.slice(0, 7); month <= end.slice(0, 7); month = shiftMonthKey(month, 1)) {
    (bills || []).forEach((bill, index) => {
      const paid = Array.isArray(bill.paidMonths) ? bill.paidMonths : bill.paidMonth ? [bill.paidMonth] : [];
      const date = billOccurrenceDate(bill,month);
      const amount = billOccurrenceAmount(bill,month);
      if (!date || paid.includes(month) || date > end || !Number.isFinite(amount) || amount < 0) return;
      rows.push({index, name:bill.name || 'Bill', amount, date, days:dayNumber(date) - dayNumber(asOf)});
    });
  }
  return rows.sort((a,b) => a.date.localeCompare(b.date) || a.index - b.index);
}

// Seven calendar days of recorded cash balances, including today. UTC date
// arithmetic keeps the window stable through month/year and DST changes.
function dashboardBalanceHistory(transactions, startingBalance, asOf = today(), days = 7) {
  const end = Date.parse(asOf + 'T12:00:00Z');
  const dates = Array.from({length:days}, (_, i) => new Date(end - (days - 1 - i) * 86400000).toISOString().slice(0,10));
  let balance = Number.isFinite(Number(startingBalance)) ? Number(startingBalance) : 0;
  const changes = new Map(dates.map(date => [date, 0]));
  for (const transaction of transactions || []) {
    const amount = Number(transaction.amount);
    if (!transaction.date || transaction.date > asOf || !Number.isFinite(amount) || !['income','expense'].includes(transaction.type)) continue;
    const change = transaction.type === 'income' ? amount : -amount;
    if (transaction.date < dates[0]) balance += change;
    else if (changes.has(transaction.date)) changes.set(transaction.date, changes.get(transaction.date) + change);
  }
  return dates.map(date => { balance += changes.get(date); return {date, balance:+balance.toFixed(2)}; });
}

function dashboardTransactionIcon(transaction) {
  if (transaction.type === 'income') return 'arrow-down-left';
  if (transaction._xfer) return 'arrow-up-right';
  if (isBillTxn(transaction)) return 'calendar-blank';
  const description = String(transaction.description || '').toLowerCase();
  if (/\b(coffee|cafe|café|espresso|starbucks)\b/.test(description)) return 'coffee';
  if (/\b(grocer(?:y|ies)?|supermarket|aldi|costco)\b/.test(description)) return 'shopping-cart';
  if (transaction.category === 'Food') return 'fork-knife';
  if (transaction.category === 'Gas') return 'gas-pump';
  if (transaction.category === 'Car') return 'car';
  if (transaction.category === 'Home') return 'house';
  return 'arrow-up-right';
}

// Shared category treatment keeps recent activity and Ledger visually aligned.
function transactionSymbol(transaction) {
  const tone = transaction.type === 'income' ? 'var(--success)' : catColor(transaction.category, 'var(--muted)');
  return `<span class="overview-entry-icon" style="--category-tone:${_escHtml(tone)}" aria-hidden="true"><span class="overview-icon overview-icon-${dashboardTransactionIcon(transaction)}"></span></span>`;
}

function dashboardMonthContext(month, asOf = today()) {
  const current = asOf.slice(0,7);
  const selected = /^\d{4}-\d{2}$/.test(month || '') && bankMatchDate(month+'-01') && month >= '1900-01' && month <= current ? month : current;
  const end = new Date(selected+'-01T12:00:00Z'); end.setUTCMonth(end.getUTCMonth()+1,0);
  return {month:selected, current, past:selected<current, start:selected+'-01', end:end.toISOString().slice(0,10),
    asOf:selected<current ? end.toISOString().slice(0,10) : asOf};
}

function dashboardMonthCashflow(transactions, month) {
  let income=0, expense=0;
  for(const t of transactions || []) {
    const amount=Number(t.amount);
    if(!bankMatchDate(t.date) || !t.date.startsWith(month) || !Number.isFinite(amount) || amount<0)continue;
    if(t.type==='income')income+=amount;
    if(t.type==='expense')expense+=amount;
  }
  return {income:+income.toFixed(2),expense:+expense.toFixed(2),net:+(income-expense).toFixed(2)};
}

function dashboardMonthBills(bills, month) {
  return (bills || []).flatMap((bill,index)=>{
    const date=billOccurrenceDate(bill,month), amount=billOccurrenceAmount(bill,month);
    if(!date || !Number.isFinite(amount) || amount<0)return [];
    const paid=(Array.isArray(bill.paidMonths)?bill.paidMonths:bill.paidMonth?[bill.paidMonth]:[]).includes(month);
    return [{index,name:bill.name || 'Bill',date,amount,paid,days:0}];
  }).sort((a,b)=>Number(a.paid)-Number(b.paid)||a.date.localeCompare(b.date)||a.index-b.index);
}

function renderEverydayDashboard(balance, inputs, gamblingMonth, gamblingAll) {
  const period=dashboardMonthContext(dashMonth);
  const options=homeOptions();
  const stats = dashboardLimitStats(inputs);
  if(options.period==='week') stats.reverse();
  const payday=options.period==='payday' && !period.past ? calculatePaydayForecast({account:_currentAcct(),transactions:state.transactions,
    bills:state.bills,plan:state.weekly_plan||{},startingBalance:state.startingBalance}) : null;
  const balanceDetails = accountBalanceSummary(state.transactions,state.startingBalance,period.asOf);
  const cashflow=period.past ? dashboardMonthCashflow(state.transactions,period.month) : null;
  const bills = period.past ? dashboardMonthBills(state.bills,period.month) : dashboardUpcomingBills(state.bills);
  const overdue = bills.filter(b => b.days < 0).length;
  const recent = (state.transactions || []).map((t,index) => ({...t,index}))
    .filter(t => t.date && t.date <= period.asOf && (!period.past || t.date.startsWith(period.month)) && ['income','expense'].includes(t.type))
    .sort((a,b) => b.date.localeCompare(a.date) || (b.ts || 0) - (a.ts || 0) || b.index - a.index).slice(0,options.count);
  const shortDate = value => new Date(value + 'T12:00:00').toLocaleDateString('en-US',{month:'short',day:'numeric'});
  const history = dashboardBalanceHistory(state.transactions, state.startingBalance,period.asOf,options.days);
  const icon = name => `<span class="overview-icon overview-icon-${name}" aria-hidden="true"></span>`;
  const arrow = icon('arrow-right'), add = icon('plus');
  return `<div class="dawg-page overview-page${activeSkin() ? ' sk-page' : ''}">
    ${gettingStartedHtml()}${backupBannerHtml()}
    <header class="overview-heading"><div class="overview-identity"><button id="home-records" type="button" aria-label="Personal records" title="Personal records"><img class="overview-mark" src="${mascotSrc()}" alt=""></button><div><h1>${period.past ? 'Month in review' : 'Overview'}</h1></div></div>
    <nav class="overview-month-nav" aria-label="Dashboard month"><button type="button" id="dash-month-prev" class="overview-month-arrow" aria-label="Previous month"${period.month <= '1900-01' ? ' disabled' : ''}>${arrow}</button><label><span class="sr-only">Dashboard month</span><input type="month" id="dash-month-select" value="${period.month}" min="1900-01" max="${period.current}" aria-label="Dashboard month"></label><button type="button" id="dash-month-next" class="overview-month-arrow" aria-label="Next month"${!period.past ? ' disabled' : ''}>${arrow}</button>${period.past ? '<button type="button" class="overview-month-current" id="dash-month-current" aria-label="Back to this month">This month</button>' : ''}</nav>
      <button type="button" class="overview-privacy dash-privacy-btn" id="dash-privacy-btn" aria-label="Toggle balance privacy" aria-pressed="${_amountsHidden()}">${_eyeIconSvg(_amountsHidden())}</button></header>
    <div class="overview-summary">
    <section class="overview-balance" aria-label="Account balance and ${options.days}-day history">
      ${period.past ? `<div class="overview-balance-main"><span class="overview-eyebrow">Recorded month-end balance</span><strong class="overview-balance-amount comparison-value${balance<0?' is-negative':''}">${fmt(balance)}</strong></div>` : `<button type="button" class="overview-balance-main overview-balance-match" id="overview-match-bank" aria-label="Match this account balance with your bank"><span class="overview-balance-label"><span class="overview-eyebrow">${balanceDetails.invalid ? 'Balance needs review' : balanceDetails.pending ? 'Available balance' : 'Account balance'}</span><span class="overview-balance-action">Match bank ${arrow}</span></span><strong data-balance="${balance}" class="overview-balance-amount comparison-value${balance < 0 ? ' is-negative' : ''}">${fmt(balance)}</strong>${balanceDetails.invalid ? '<span class="overview-bank-details">Some recorded values need review before matching.</span>' : balanceDetails.pending ? `<span class="overview-bank-details comparison-value">Current / posted ${fmt(balanceDetails.posted)} · Pending ${fmt(balanceDetails.pendingAmount)}</span>` : ''}</button>`}
      <button type="button" class="overview-spark" id="overview-history-preview" aria-label="View balance history for the last ${options.days} days"><span class="overview-spark-label">${options.days} days</span><span class="overview-spark-plot"><canvas id="overview-sparkline" data-days="${options.days}" data-as-of="${period.asOf}" aria-hidden="true"></canvas></span><span class="overview-spark-dates"><span>${shortDate(history[0].date)}<span class="chart-start comparison-value"> · ${fmt(history[0].balance)}</span></span><span>${shortDate(history[Math.floor(history.length/2)].date)}</span><span>${period.past ? shortDate(period.asOf) : 'Today'}</span></span></button>
    </section>
    ${period.past ? `<section class="overview-month-cash" aria-label="Recorded monthly cash flow"><div><span>Money in</span><strong class="comparison-value">${fmt(cashflow.income)}</strong></div><div><span>Money out</span><strong class="comparison-value">${fmt(cashflow.expense)}</strong></div><p class="comparison-value">Net change ${cashflow.net < 0 ? '−' : '+'}${fmt(Math.abs(cashflow.net))} · recorded cash movements</p></section>` : `    <section class="overview-spending" aria-labelledby="overview-spending-title"><h2 id="overview-spending-title" class="sr-only">Spending room</h2>
      ${payday?.status==='ready'?`<button class="overview-link home-payday" type="button" id="home-payday">Until payday <strong class="comparison-value">${fmt(payday.allowance)}</strong></button>`:''}
      <div class="overview-quickbar" aria-label="Daily and weekly limits">
      ${stats.map(s => {
        const settings = loadSettings();
        const badge = SpendingMeters.resolve(s.key, settings).badge;
        const meter = SpendingMeters.render({period:s.key,spent:s.spent,allowed:s.limit,label:s.label+' spending'}, settings);
        return `<button type="button" class="overview-limit${s.over > 0 ? ' is-over' : ''}" data-overview-limit="${s.key}" aria-label="${s.label}: ${fmt(s.spent)} spent of ${fmt(s.limit)} allowed. ${s.over > 0 ? fmt(s.over)+' over limit.' : s.key === 'day' ? 'Daily allowance, same as Weekly.' : fmt(s.left)+' left.'} View calculation."><span class="overview-limit-heading"><span class="overview-limit-label">${s.label}</span><span class="overview-limit-number-row${badge ? ' has-meter-badge' : ''}">${badge ? meter : ''}<span class="overview-limit-value"><strong class="comparison-value">${fmt(s.over > 0 ? s.over : s.left)}</strong><span>${s.over > 0 ? 'over limit' : s.key === 'day' ? 'allowance' : 'left'}</span></span></span></span>
        ${badge ? '' : meter}
        <span class="overview-limit-totals"><span>Spent</span><strong class="comparison-value overview-spent-amount">${fmt(s.spent)}</strong><span>Allowed</span><strong class="comparison-value">${fmt(s.limit)}</strong></span></button>`;
      }).join('')}
      </div>${inputs.math.billMismatch ? `<button type="button" id="overview-reserve-review" class="overview-reserve-review"><span class="overview-reserve-dot" aria-hidden="true"></span><span>Bills reserve needs review</span>${arrow}</button>` : ''}${inputs.math.balance <= inputs.math.stopAt + inputs.math.bills ? '<p class="overview-reserve-note">Bills and buffer use your balance.</p>' : ''}
    </section>`}
    </div>
    ${period.past?'':`<nav class="tool-nav home-fast" aria-label="Planning tools">
      <button class="overview-link" type="button" id="home-trial">Can I afford it? ${arrow}</button>
      <button type="button" class="overview-link" id="home-alerts">${ICONS.bell} Alerts <span id="alert-count"></span></button>
    </nav>`}
    <div class="overview-columns">
      <section class="overview-activity" aria-labelledby="overview-activity-title"><div class="overview-section-heading"><h2 id="overview-activity-title">${period.past ? 'Month’s activity' : 'Recent activity'}</h2><div class="overview-activity-actions">${!period.past ? `<button type="button" class="overview-add" data-overview-go="add"><span class="overview-add-face">${add}<span>Add</span></span></button>` : ''}<button type="button" class="overview-link" data-overview-go="ledger"${period.past ? ` data-overview-month="${period.month}"` : ''}>Ledger ${arrow}</button></div></div>
        ${recent.length ? `<div class="overview-list">${recent.map(t => `<button type="button" class="overview-activity-row" data-overview-txn="${t.index}">
          ${transactionSymbol(t)}<span class="overview-entry-main"><strong>${_escHtml(t.description || t.category || 'Entry')}</strong><small title="${_escHtml(t.category || 'Other')} · ${t.date === today() ? 'Today' : shortDate(t.date)}">${_escHtml(t.category || 'Other')} · ${t.date === today() ? 'Today' : shortDate(t.date)}</small></span><span class="overview-entry-amount comparison-value${t.type === 'income' ? ' is-income' : ''}">${t.type === 'income' ? '+' : '−'}${fmt(Number(t.amount) || 0)}</span></button>`).join('')}</div>` : period.past ? '<div class="overview-empty"><p>No recorded entries in this month.</p><span>Choose another month to review your history.</span></div>' : '<div class="overview-empty"><p>Your first entry starts here.</p><span>Tap Add to record a purchase or income.</span></div>'}
      </section>
      <section class="overview-bills" aria-labelledby="overview-bills-title"><div class="overview-section-heading"><div><h2 id="overview-bills-title">${period.past ? 'Month’s bills' : 'Upcoming bills'}</h2>${overdue ? `<p class="overview-overdue">${overdue} overdue</p>` : ''}</div><button type="button" class="overview-link" data-overview-go="bills" data-overview-month="${period.month}">View all ${arrow}</button></div>
        ${bills.length ? `<div class="overview-list">${bills.slice(0,2).map(b => `<button type="button" class="overview-bill-row" data-overview-bill="${b.index}" data-overview-month="${b.date.slice(0,7)}"><span class="overview-entry-icon${b.days < 0 ? ' is-overdue' : ''}" aria-hidden="true">${icon(/\b(internet|wifi|broadband)\b/i.test(b.name) ? 'wifi' : /\b(car|auto)\b/i.test(b.name) ? 'car' : 'calendar-blank')}</span><span class="overview-entry-main"><strong>${_escHtml(b.name)}</strong><small${b.days < 0 ? ' class="overview-overdue"' : ''}>${period.past ? (b.paid ? 'Paid' : 'Unpaid')+' · '+shortDate(b.date) : b.days < 0 ? 'Overdue · '+shortDate(b.date) : b.days === 0 ? 'Due today' : b.days === 1 ? 'Tomorrow · '+shortDate(b.date) : new Date(b.date+'T12:00:00').toLocaleDateString('en-US',{weekday:'short'})+' · '+shortDate(b.date)}</small></span><span class="overview-entry-amount comparison-value">${fmt(b.amount)}</span></button>`).join('')}</div>` : period.past ? '<div class="overview-empty"><p>No bills recorded for this month.</p></div>' : '<div class="overview-empty"><p>No unpaid bills due in the next 7 days.</p><span>Review your full schedule in Bills.</span></div>'}
      </section>
    </div>
    <nav class="tool-nav home-links" aria-label="Home tools">
      <button type="button" class="overview-link" id="home-calendar"><span class="overview-icon overview-icon-calendar-blank" aria-hidden="true"></span>Calendar</button>
      <button type="button" class="overview-link" id="home-recap">Monthly recap</button>
      <button type="button" class="overview-link" data-overview-go="insights">Insights</button>
      <button type="button" class="overview-link" id="home-layout">Customize</button>
    </nav>
    <details class="overview-more"><summary>More insights</summary><div class="overview-more-body">
      ${renderMonthComparison(!!activeSkin(), dashMonth, true)}${!period.past ? renderPaydayForecast(!!activeSkin()) : ''}
      <details class="home-chart overview-history" id="home-chart"><summary>Balance history</summary><div class="dawg-sparkline-wrap"><canvas id="dawg-sparkline"></canvas></div><div class="dawg-time-btns"><span class="dawg-tbtn-pill"></span>${[['1w','1W'],['1m','1M'],['3m','3M'],['6m','6M'],['1y','1Y'],['all','ALL']].map(([range,label]) => `<button type="button" class="dawg-tbtn${range === 'all' ? ' dawg-tbtn-active' : ''}" data-range="${range}">${label}</button>`).join('')}</div></details>
      <details class="overview-gambling"><summary>Gambling summary</summary><div class="gambling-card">${_gamblingTrackerBody(gamblingMonth,gamblingAll)}</div></details>
      <div class="overview-secondary-actions"><button type="button" class="overview-link" data-overview-go="insights">Open Insights ${arrow}</button>${!period.past ? '<button type="button" class="overview-link" id="dash-reconcile">Match my bank</button>' : ''}</div>
    </div></details>
  </div>`;
}

// The tiny graph is drawn locally: it stays available offline without loading
// the interactive chart library. Its observer is disconnected on every render.
function attachOverviewSparkline() {
  const canvas = document.getElementById('overview-sparkline');
  if (!canvas) return;
  const history = dashboardBalanceHistory(state.transactions, state.startingBalance,canvas.dataset.asOf || today(),Number(canvas.dataset.days)||7);
  const draw = () => {
    if (!canvas.isConnected) return;
    const width = canvas.clientWidth, height = canvas.clientHeight;
    const context = canvas.getContext('2d');
    if (!context || !width || !height) return;
    const scale = window.devicePixelRatio || 1;
    canvas.width = Math.round(width * scale); canvas.height = Math.round(height * scale);
    context.scale(scale, scale);
    const palette = getComputedStyle(canvas);
    const color = palette.getPropertyValue(balanceAsOf(canvas.dataset.asOf || today()) < 0 ? '--danger' : '--accent').trim();
    const values = history.map(point => point.balance);
    const low = Math.min(...values), high = Math.max(...values);
    const points = values.map((value,index) => ({x:7 + index / (history.length-1) * (width - 14), y:high === low ? height / 2 : 7 + (high - value) / (high - low) * (height - 16)}));
    const trace = () => {
      context.beginPath(); context.moveTo(points[0].x,points[0].y);
      points.slice(1).forEach((point,index) => {
        const previous = points[index], mid = (previous.x + point.x) / 2;
        context.bezierCurveTo(mid,previous.y,mid,point.y,point.x,point.y);
      });
    };
    const markers=points.length<=7 ? points : points.filter((_,i)=>i%Math.ceil(points.length/6)===0 || i===points.length-1);
    context.save();
    context.strokeStyle = palette.color;
    context.globalAlpha = .24;
    context.setLineDash([2, 4]);
    for (const {x} of markers) {
      context.beginPath(); context.moveTo(x, 2); context.lineTo(x, height); context.stroke();
    }
    context.restore();
    trace();
    context.lineTo(points.at(-1).x,height); context.lineTo(points[0].x,height); context.closePath();
    const wash = context.createLinearGradient(0, 0, 0, height);
    wash.addColorStop(0, color); wash.addColorStop(1, 'transparent');
    context.fillStyle = wash; context.globalAlpha = .20; context.fill(); context.globalAlpha = 1;
    trace();
    context.strokeStyle = color; context.lineWidth = 2; context.lineJoin = 'round'; context.stroke();
    context.fillStyle = color;
    for (const {x,y} of markers) {
      context.beginPath(); context.arc(x,y,2,0,Math.PI*2); context.fill();
    }
    const last = points.at(-1);
    context.globalAlpha = .18;
    context.beginPath(); context.arc(last.x,last.y,7,0,Math.PI*2); context.fill();
    context.globalAlpha = 1;
    context.beginPath(); context.arc(last.x,last.y,3.5,0,Math.PI*2); context.fill();
  };
  draw();
  const observer = new ResizeObserver(draw); observer.observe(canvas);
  _overviewSparkCleanup = () => {observer.disconnect();clearTimeout(reset);};
  _overviewSparkCleanup.redraw = draw;
  const button=document.getElementById('overview-history-preview');
  const dates=button.querySelector('.overview-spark-dates'), initial=dates.innerHTML;
  let reset;
  chartTouch(canvas,history.length,i=>{
    const day=history[i];
    dates.innerHTML=`<strong>${financeLabel(day.date)}</strong><strong class="comparison-value">${fmt(day.balance)}</strong>`;
    canvas.parentElement.style.setProperty('--cursor',100*i/(history.length-1)+'%');
    clearTimeout(reset);
    reset=setTimeout(()=>{dates.innerHTML=initial;canvas.parentElement.style.removeProperty('--cursor');},2200);
  },true);
  button.onclick=()=>exploreBalances(canvas.dataset.asOf,history.length);
}

function goalTargetAmount(goal) {
  const target = Number(goal.target);
  return Number.isFinite(target) ? Math.max(0, target) : 0;
}

function monthTotals(monthStr) {
  const key = monthStr + '|' + _calcVer;
  if (_monthCache[key]) return _monthCache[key];
  let income = 0, expense = 0;
  const centsByCategory = Object.create(null);
  for (const t of state.transactions) {
    if (!t.date || !t.date.startsWith(monthStr)) continue;
    const amount = bankMatchCents(t.amount);
    if (amount === null || amount < 0) continue;
    if (t.type === 'income') income += amount;
    else if (t.type === 'expense') { expense += amount; centsByCategory[t.category] = (centsByCategory[t.category] || 0) + amount; }
  }
  const bycat = Object.fromEntries(Object.entries(centsByCategory).map(([category,value])=>[category,value/100]));
  const result = {income:income/100,expense:expense/100,bycat};
  // Prune old keys (keep cache from growing unbounded across month browsing)
  const keys = Object.keys(_monthCache);
  if (keys.length > 12) delete _monthCache[keys[0]];
  _monthCache[key] = result;
  return result;
}

// Gambling entries use the normal transaction ledger: payouts are income and
// wagers/losses are expenses. Keeping the calculation pure makes the dashboard
// summary easy to verify and lets imported transactions participate too.
function isGamblingTransaction(t) {
  if (!t || t._xfer || !['income', 'expense'].includes(t.type)) return false;
  const category = String(t.category || '').trim().toLowerCase();
  if (category === 'gambling') return true;
  // "Redeem" is also used for gambling payouts in the ledger.
  const redeemLabel = /^(?:redeem(?:ed)?|redemption)$/;
  if (t.type === 'income' && redeemLabel.test(category)) return true;
  // Older quick-add wins lost their category. Recognize clearly labeled payouts
  // in generic income without rewriting the ledger or requiring a loss entry.
  if (t.type !== 'income' || !['', 'income', 'other'].includes(category)) return false;
  const description = String(t.description || '').toLowerCase();
  if (isRefundIncome(t) || /\b(payroll|paycheck|salary|wages|employer)\b/.test(description)) return false;
  if (redeemLabel.test(description.trim())) return true;
  return /\b(gambling|sportsbook|casino|betting|wager|poker|blackjack|roulette|slots|jackpot|lottery|draftkings|fanduel|betmgm|caesars)\b/.test(description);
}

function calculateGamblingTotals(transactions, monthStr = '') {
  let wins = 0, losses = 0;
  for (const t of (transactions || [])) {
    if (!isGamblingTransaction(t)) continue;
    if (monthStr && (!t.date || !t.date.startsWith(monthStr))) continue;
    const amount = Number(t.amount);
    if (!Number.isFinite(amount) || amount <= 0) continue;
    if (t.type === 'income') wins += amount;
    else if (t.type === 'expense') losses += amount;
  }
  return { wins, losses, net: wins - losses };
}

// The dashboard belongs to one account, but a gambling result does not. A
// payout may land in checking while the wager came from cash or a different
// bank account. Reading only state.transactions made "all-time" mean "this
// account", which could show a loss even when the person was up overall.
function gamblingTransactionsAcrossAccounts() {
  const accounts = Array.isArray(state.accounts) && state.accounts.length
    ? state.accounts : [{ id: currentAccountId }];
  const combined = [];
  for (const account of accounts) {
    if (String(account.id) === String(currentAccountId)) {
      combined.push(...(state.transactions || []));
      continue;
    }
    try {
      const saved = JSON.parse(localStorage.getItem(accountDataKey(account.id)) || '{}');
      combined.push(...(saved.transactions || []));
    } catch { /* A damaged account should not hide results from healthy ones. */ }
  }
  return combined;
}

function _gamblingTrackerBody(month, all) {
  const monthNetColor = month.net >= 0 ? 'var(--success)' : 'var(--danger)';
  const allNetColor   = all.net >= 0 ? 'var(--success)' : 'var(--danger)';
  const signed = n => n === 0 ? fmt(0) : `${n > 0 ? '+' : '−'}${fmt(Math.abs(n))}`;
  return `<div class="gambling-stats">
      <div class="gambling-stat"><span>MONTH WINS</span><strong class="money gambling-win">${fmt(month.wins)}</strong></div>
      <div class="gambling-stat"><span>MONTH LOSSES</span><strong class="money gambling-loss">${fmt(month.losses)}</strong></div>
      <div class="gambling-stat gambling-net"><span>MONTH NET</span><strong class="money" style="color:${monthNetColor}">${signed(month.net)}</strong></div>
    </div>
    <div class="gambling-foot">
      <span>OVERALL NET · ALL ACCOUNTS</span>
      <strong class="money" style="color:${allNetColor}">${signed(all.net)}</strong>
    </div>
    <div class="gambling-actions">
      <button type="button" class="gambling-action gambling-action-loss" id="gambling-log-loss">Log loss</button>
      <button type="button" class="gambling-action gambling-action-win" id="gambling-log-win">Log win</button>
    </div>
    <p class="gambling-hint">All accounts included · log wagers as losses and total payouts as wins.</p>`;
}

// Average actual spending (per day / week / month) over a trailing window of the
// current account's expense history. Rate-based: weekly and monthly are the daily
// average scaled, so the three numbers stay internally consistent. Counts the same
// non-income transactions as monthTotals() so it matches the "Expenses" figures.
function _spendingAverages(windowDays = 90) {
  const exCats  = getAvgExcludedCats();
  const exBills = getAvgExcludeBills();
  let earliest = null;
  const exps = [];
  for (const t of state.transactions) {
    if (t.type === 'income' || !t.date) continue;
    if (exBills && isBillTxn(t)) continue;               // user excluded bill payments
    if (exCats.includes(t.category)) continue;           // user excluded this category
    exps.push(t);
    if (!earliest || t.date < earliest) earliest = t.date;
  }
  if (!exps.length) return null;
  const todayD = new Date(); todayD.setHours(0, 0, 0, 0);
  const firstD = new Date(earliest + 'T00:00:00');
  const spanDays = Math.max(1, Math.floor((todayD - firstD) / 86400000) + 1);
  const win = Math.min(windowDays, spanDays);          // don't divide by more days than we have
  const cutoff = new Date(todayD); cutoff.setDate(cutoff.getDate() - (win - 1));
  const cutoffStr = localDateStr(cutoff);
  const todayStr = today();
  let total = 0;
  for (const t of exps) {
    if (t.date >= cutoffStr && t.date <= todayStr) total += Number(t.amount) || 0;
  }
  const daily = total / win;
  return { daily, weekly: daily * 7, monthly: daily * 365.25 / 12, windowDays: win, total };
}

// True if the current account has any expense transaction at all (before exclusions).
function _hasAnyExpense() {
  return state.transactions.some(t => t.type !== 'income' && t.date);
}

// Chip row for the Average-spending card: a Bills toggle (if any bill payments
// exist) plus one chip per expense category. Dimmed = excluded from the average.
// Handler is wired in attachInsights on `.avg-cat-toggle`.
function _avgExclusionChipsHTML() {
  const set = new Map();
  for (const t of state.transactions) {
    if (t.type === 'income' || !t.date) continue;
    const c = t.category || 'Other';
    if (!set.has(c)) set.set(c, catColor(c, '#9896a4'));
  }
  const cats = [...set.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  const billsOff = getAvgExcludeBills();
  const anyBills = state.transactions.some(isBillTxn);
  const billChip = anyBills
    ? `<button type="button" class="cat-toggle avg-cat-toggle${billsOff ? ' cat-toggle-off' : ''}" data-avgbills="1" aria-pressed="${billsOff ? 'false' : 'true'}" title="${billsOff ? 'Include' : 'Exclude'} bill payments">🧾 Bills</button>`
    : '';
  const catChips = cats.map(([name, color]) => {
    const off = isAvgCatExcluded(name);
    return `<button type="button" class="cat-toggle avg-cat-toggle${off ? ' cat-toggle-off' : ''}" data-cat="${_escHtml(name)}" aria-pressed="${off ? 'false' : 'true'}" title="${off ? 'Include' : 'Exclude'} ${_escHtml(name)}"><span class="cat-dot" style="background:${color}"></span>${_escHtml(name)}</button>`;
  }).join('');
  if (!billChip && !catChips) return '';
  return `<div class="avg-exclude-wrap">
    <div class="avg-exclude-hint">Tap an item to leave it out of the average.</div>
    ${billChip ? `<div class="avg-exclude-group">
      <div class="avg-exclude-lbl">Recurring</div>
      <div class="cat-toggle-row">${billChip}</div>
    </div>` : ''}
    ${catChips ? `<div class="avg-exclude-group">
      <div class="avg-exclude-lbl">Categories</div>
      <div class="cat-toggle-row">${catChips}</div>
    </div>` : ''}
  </div>`;
}

// Collapsible "Adjust" control for the average card: a one-line summary of what's
// excluded, tappable to reveal the exclusion chips. Kept collapsed by default so
// the card stays clean. forceOpen keeps it open when there's nothing left to average.
function _avgAdjustHTML(forceOpen) {
  const open = _avgExcludeOpen || !!forceOpen;
  const exCats  = getAvgExcludedCats();
  const parts   = [];
  if (getAvgExcludeBills()) parts.push('Bills');
  parts.push(...exCats);
  const summary = parts.length
    ? `Excluding ${parts.map(_escHtml).join(', ')}`
    : 'Counting all spending';
  return `<div class="avg-adjust${open ? ' is-open' : ''}">
    <button type="button" class="avg-adjust-toggle" id="avg-adjust-toggle" aria-expanded="${open ? 'true' : 'false'}">
      <span class="avg-adjust-summary">${summary}</span>
      <span class="avg-adjust-action">${open ? 'Done' : 'Adjust'}<span class="avg-adjust-caret">${open ? '▴' : '▾'}</span></span>
    </button>
    ${open ? _avgExclusionChipsHTML() : ''}
  </div>`;
}

// Cached formatter — ~8× faster than calling toLocaleString() with options each time
const _usd = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
function fmt(n) { return '$' + _usd.format(Number(n)); }

// Returns YYYY-MM-DD for any Date in LOCAL time (never UTC — toISOString flips at ~6 pm US).
function localDateStr(d) {
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
}
function today() { return localDateStr(new Date()); }
// Returns YYYY-MM for any Date in LOCAL time. Use instead of toISOString().slice(0,7),
// which uses UTC and can roll to the next month on the last evening of a month (US).
function localMonthKey(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`;
}

// _escHtml is defined once, earlier in the file (escapes & < > " '). This spot
// used to redefine a weaker copy that dropped the single-quote escape; removed
// so the complete version wins everywhere.

// ── "commonly used" expense templates ────────────────────────────────────────
// Surfaces expenses the user logs on a (roughly) twice-a-week-or-more
// cadence — e.g. a daily coffee — so we can offer a one-tap pre-fill on the
// Add page and the quick-add sheet. Expenses only; learns the usual price.
// Deterministic (pure read of state.transactions) so callers can recompute it
// to map a chip index back to its template.
function getCommonTemplates(limit = 3) {
  const txns = state.transactions || [];
  if (txns.length < 6) return [];
  const WINDOW      = 30;   // days of history considered
  const MIN_DAYS    = 4;    // distinct days seen → an emerging habit, not a one-off
  const MAX_GAP     = 3;    // median spacing ≤ every third day (twice-a-week+)
  const STALE_AFTER = 7;    // drop it only if not seen in the last week

  const dayNum = s => {     // YYYY-MM-DD → integer day index (local, DST-safe)
    const [y, m, d] = s.split('-').map(Number);
    return Math.floor(Date.UTC(y, m - 1, d) / 86400000);
  };
  const todayNum = dayNum(today());
  const cutoff   = todayNum - WINDOW;

  // Normalize a description for grouping: case-insensitive, punctuation- and
  // whitespace-agnostic — so "Coffee", "coffee" and "coffee." are the same word,
  // but genuinely different words (coffee vs Starbucks) stay separate.
  const norm = s => s.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, '').replace(/\s+/g, ' ').trim();

  const groups = new Map();
  for (const t of txns) {
    if (t.type !== 'expense' || t._xfer) continue;
    if (t.category === 'Transfer' || t.category === 'Payment') continue;
    if (!t.date) continue;
    const dn = dayNum(t.date);
    if (dn < cutoff || dn > todayNum) continue;
    const desc = (t.description || '').trim();
    const cat  = t.category || 'Other';
    const key  = `${cat}|${norm(desc)}`;
    let g = groups.get(key);
    if (!g) { g = { cat, days: [], amounts: [], descFreq: new Map() }; groups.set(key, g); }
    g.days.push(dn);
    g.amounts.push(Number(t.amount) || 0);
    if (desc) g.descFreq.set(desc, (g.descFreq.get(desc) || 0) + 1);  // track original spellings for the label
  }

  const out = [];
  for (const g of groups.values()) {
    const uniqDays = [...new Set(g.days)].sort((a, b) => a - b);
    if (uniqDays.length < MIN_DAYS) continue;
    if (todayNum - uniqDays[uniqDays.length - 1] > STALE_AFTER) continue;
    const gaps = [];
    for (let i = 1; i < uniqDays.length; i++) gaps.push(uniqDays[i] - uniqDays[i - 1]);
    gaps.sort((a, b) => a - b);
    const median = gaps[Math.floor(gaps.length / 2)];
    if (median > MAX_GAP) continue;
    // usual price = most frequent amount; tie-break → most recent
    const freq = new Map();
    g.amounts.forEach(a => freq.set(a, (freq.get(a) || 0) + 1));
    let amount = g.amounts[g.amounts.length - 1], best = -1;
    for (const [a, c] of freq) if (c > best) { best = c; amount = a; }
    // label = most-frequently-typed original spelling for this group
    let desc = '', dBest = -1;
    for (const [d, c] of g.descFreq) if (c > dBest) { dBest = c; desc = d; }
    out.push({ type: 'expense', category: g.cat, description: desc, amount, count: uniqDays.length });
  }
  out.sort((a, b) => b.count - a.count);
  return out.slice(0, limit);
}

// ── animated count-ups ───────────────────────────────────────────────────────
// Rolls a number from its previously-shown value to the new one with easing —
// the single biggest "premium" tell on the balance hero and stat tiles. Honors
// reduced-motion (OS pref or the in-app "Reduce motion & effects" setting).
function _reduceMotion() {
  if (loadSettings().reduceFx) return true;
  return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
}

// ── privacy: hide balances (blur all money amounts) ──────────────────────────
function _amountsHidden() { return !!loadSettings().hideAmounts; }
function _eyeIconSvg(hidden) {
  return hidden
    ? '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>'
    : '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>';
}
function _applyAmountsHidden() { document.body.classList.toggle('amounts-hidden', _amountsHidden()); }
function toggleAmountsHidden() {
  const s = loadSettings();
  s.hideAmounts = !s.hideAmounts;
  saveSettings(s);
  _applyAmountsHidden();
  try { navigator.vibrate && navigator.vibrate(8); } catch {}
  // Refresh any visible eye toggles to match the new state.
  document.querySelectorAll('.dash-privacy-btn').forEach(b => {
    b.classList.toggle('is-hidden', s.hideAmounts);
    b.title = s.hideAmounts ? 'Show amounts' : 'Hide amounts';
    b.setAttribute('aria-pressed', s.hideAmounts ? 'true' : 'false');
    b.innerHTML = _eyeIconSvg(s.hideAmounts);
  });
  const cb = document.getElementById('hide-amounts-settings');
  if (cb) cb.checked = s.hideAmounts;
}
function _countUp(el, from, to, fmtFn, duration = 700) {
  const ease = t => 1 - Math.pow(1 - t, 3);  // easeOutCubic
  const start = performance.now();
  function frame(now) {
    const t = Math.min(1, (now - start) / duration);
    el.textContent = fmtFn(from + (to - from) * ease(t));
    if (t < 1) requestAnimationFrame(frame);
    else el.textContent = fmtFn(to);
  }
  requestAnimationFrame(frame);
}
// Scan a container for [data-countup] elements and roll each from 0 to its
// target. Runs on every dashboard/accounts render so the number feels alive
// each time you land on the page (not just once). Honors reduced-motion.
function _runCountUps(root) {
  (root || document).querySelectorAll('[data-countup]').forEach(el => {
    const to = parseFloat(el.getAttribute('data-countup'));
    if (isNaN(to)) return;
    const fmtFn = el.getAttribute('data-countup-int')
      ? (v => Math.round(v).toLocaleString('en-US'))
      : fmt;
    if (_reduceMotion()) { el.textContent = fmtFn(to); return; }
    _countUp(el, 0, to, fmtFn);
  });
}

// ── premium chart defaults ───────────────────────────────────────────────────
// One-time global Chart.js styling so every chart (spending, insights, debt)
// gets smooth easing, rounded bars, and a polished floating tooltip without
// per-chart config. Chart.js loads before app.js, so window.Chart exists here.
function _initChartDefaults() {
  if (!window.Chart) return;
  const C = window.Chart;
  C.defaults.font.family = "'Plus Jakarta Sans', system-ui, -apple-system, sans-serif";
  C.defaults.font.size = 11;
  C.defaults.animation = _reduceMotion()
    ? false
    : { duration: 750, easing: 'easeOutQuart' };
  C.defaults.elements.bar.borderRadius = 6;
  C.defaults.elements.bar.borderSkipped = false;
  C.defaults.elements.point.radius = 0;
  C.defaults.elements.point.hoverRadius = 4;
  C.defaults.elements.line.tension = 0.4;
  Object.assign(C.defaults.plugins.tooltip, {
    backgroundColor: 'rgba(18,18,22,.94)',
    titleColor: '#ffffff',
    bodyColor: '#e6e6ea',
    padding: 10,
    cornerRadius: 10,
    borderColor: 'rgba(255,255,255,.08)',
    borderWidth: 1,
    boxPadding: 5,
    titleFont: { weight: '700', size: 12 },
    bodyFont: { weight: '500', size: 12 },
  });
}

// Chart.js is lazy-loaded (not a render-blocking <script>) so the app paints and
// becomes interactive without waiting on ~200KB. _ensureChart() injects it once,
// applies our defaults, and resolves; chart-creating code awaits it. If it fails
// to load (offline), charts are simply skipped — the rest of the app is fine.
let _chartPromise = null;
function _ensureChart() {
  if (window.Chart) return Promise.resolve(true);
  if (_chartPromise) return _chartPromise;
  _chartPromise = new Promise(resolve => {
    const s = document.createElement('script');
    s.src = 'https://cdn.jsdelivr.net/npm/chart.js@4/dist/chart.umd.min.js';
    s.onload  = () => { _initChartDefaults(); resolve(true); };
    s.onerror = () => { _chartPromise = null; resolve(false); };
    document.head.appendChild(s);
  });
  return _chartPromise;
}
// Run fn once Chart.js is available. If it's already loaded (every render after
// the first), run synchronously — matching the original, proven creation timing.
// Only the very first chart waits on the lazy download.
function _withChart(fn) {
  if (window.Chart) { fn(); return; }
  _ensureChart().then(ok => { if (ok && window.Chart) fn(); });
}

// ── backup reminder ──────────────────────────────────────────────────────────
// Whole numbers of days since the last JSON backup, or null if never.
function daysSinceBackup() {
  const s = loadSettings();
  if (!s.lastBackupDate) return null;
  const last = new Date(s.lastBackupDate + 'T00:00:00');
  const now  = new Date(); now.setHours(0, 0, 0, 0);
  return Math.max(0, Math.round((now - last) / 86400000));
}
function markBackupDone() {
  completeGettingStartedStep('backup');
  const s = loadSettings(); s.lastBackupDate = today(); saveSettings(s);
}

// ── Daily auto-backup to one file ───────────────────────────────────────────
// Written after a cache clear wiped everything: restore points and snapshots both
// live in localStorage, so they die with exactly the event you need them for. This
// puts a copy on the actual filesystem, outside the browser's reach.
//
// The mechanism is the File System Access API. The point of it here is that a
// download can't overwrite — the browser appends "(1)", "(2)" and you end up with
// a folder full of near-identical files. Instead the user picks the destination
// ONCE; the resulting FileSystemFileHandle is kept and re-opened for writing every
// day after, so it's the same file being replaced. One file, no rotation.
//
// The handle goes in IndexedDB because a handle is structured-cloneable but not
// JSON-serialisable, so localStorage cannot hold it. Losing the handle (site data
// cleared again) only costs re-picking the file — the backup on disk is untouched,
// which is the whole idea.
const _FSDB = { name: 'slawminyaw_fs', store: 'handles', key: 'autoBackup' };

function autoBackupSupported() {
  return typeof window !== 'undefined' && 'showSaveFilePicker' in window;
}
function _fsOpen() {
  return new Promise((res, rej) => {
    const req = indexedDB.open(_FSDB.name, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(_FSDB.store);
    req.onsuccess = () => res(req.result);
    req.onerror   = () => rej(req.error);
  });
}
function _fsTx(mode, fn) {
  return _fsOpen().then(db => new Promise((res, rej) => {
    const tx = db.transaction(_FSDB.store, mode);
    const rq = fn(tx.objectStore(_FSDB.store));
    rq.onsuccess = () => res(rq.result);
    rq.onerror   = () => rej(rq.error);
  })).catch(e => { console.warn('Budget DAWGs: backup handle store failed —', e && e.message); return null; });
}
const _fsGetHandle = ()  => _fsTx('readonly',  st => st.get(_FSDB.key));
const _fsPutHandle = (h) => _fsTx('readwrite', st => st.put(h, _FSDB.key));
const _fsDelHandle = ()  => _fsTx('readwrite', st => st.delete(_FSDB.key));

// Transaction counting for the guard below reuses the existing _payloadTxnCount()
// defined alongside _applyBackupPayload — no second copy.

// Writes the payload over the chosen file.
//
// The guard matters more than the write. An automatic overwrite is dangerous in
// precisely the situation this feature exists for: open the app after site data has
// been cleared and the in-memory state is EMPTY, so a blind daily write would
// replace a good backup with nothing and destroy the only surviving copy. So it
// reads the file first and refuses to trade a populated backup for an empty one.
async function _writeAutoBackup(handle, { force = false } = {}) {
  const payload = _buildBackupPayload();
  const fresh   = _payloadTxnCount(payload);
  if (!force) {
    let existing = 0;
    try {
      const txt = await (await handle.getFile()).text();
      if (txt.trim()) existing = _payloadTxnCount(JSON.parse(txt));
    } catch { /* unreadable or empty file — nothing to protect */ }
    if (existing > 0 && fresh === 0) {
      return { ok: false, reason: 'refused: app has no transactions but the backup file has ' +
                                  existing + ' — not overwriting' };
    }
  }
  // Chromium's writable streams commit on close() via a swap file, so an
  // interrupted write leaves the previous contents intact rather than a half file.
  const w = await handle.createWritable();
  await w.write(JSON.stringify(payload, null, 2));
  await w.close();
  const s = loadSettings();
  s.autoBackup     = true;
  s.autoBackupName = handle.name || s.autoBackupName || 'backup.json';
  s.lastAutoBackup = today();
  saveSettings(s);
  markBackupDone();          // counts as a backup, so the stale-backup banner rests
  return { ok: true, txns: fresh };
}

// One-time setup: user picks the destination, and it's written straight away so
// they can see it worked rather than waiting a day to find out.
async function chooseAutoBackupFile() {
  const handle = await window.showSaveFilePicker({
    suggestedName: 'budget-dawgs-backup.json',
    types: [{ description: 'Budget DAWGs backup', accept: { 'application/json': ['.json'] } }],
  });
  await _fsPutHandle(handle);
  document.getElementById('backup-resume-notice')?.remove();
  return _writeAutoBackup(handle, { force: true });   // brand-new file, nothing to protect
}

async function disableAutoBackup() {
  await _fsDelHandle();
  document.getElementById('backup-resume-notice')?.remove();
  const s = loadSettings();
  s.autoBackup = false; delete s.autoBackupName; delete s.lastAutoBackup;
  saveSettings(s);
}

// Boot check. Returns a status the UI can show; never throws.
// 'prompt' is the one case that can't be handled silently: Chromium drops file
// permission back to prompt in a new session and requestPermission() needs a user
// gesture, so the UI has to offer a button rather than us failing quietly.
// getHandle is a parameter rather than a direct call so the handle source can be
// substituted — a real FileSystemFileHandle only comes from a file picker, which
// needs a user gesture, so this is the only way to exercise the branches below.
async function maybeAutoBackup(getHandle = _fsGetHandle) {
  const s = loadSettings();
  if (!s.autoBackup || !autoBackupSupported()) return { state: 'off' };
  if (s.lastAutoBackup === today())            return { state: 'done-today' };
  const handle = await getHandle();
  if (!handle) { return { state: 'no-handle' }; }
  let perm = 'denied';
  try { perm = await handle.queryPermission({ mode: 'readwrite' }); } catch {}
  if (perm !== 'granted') return { state: 'needs-permission', handle };
  try {
    const r = await _writeAutoBackup(handle);
    return r.ok ? { state: 'written', txns: r.txns } : { state: 'refused', reason: r.reason };
  } catch (e) {
    console.warn('Budget DAWGs: auto-backup write failed —', e && e.message);
    return { state: 'error', reason: e && e.message };
  }
}

// One unobtrusive action before the browser's own file-access prompt.
function showBackupResumeNotice(handle) {
  if (document.getElementById('backup-resume-notice')) return;
  const notice = document.createElement('aside');
  notice.id = 'backup-resume-notice';
  notice.className = 'backup-resume-notice';
  notice.setAttribute('aria-label', 'Daily backup');
  notice.innerHTML = `<div><strong>Daily backup paused</strong><p id="backup-resume-message" role="status">Resume to update your backup file.</p></div><button type="button" id="backup-resume-action">Resume</button><button type="button" id="backup-resume-dismiss" aria-label="Dismiss backup reminder">×</button>`;
  document.body.appendChild(notice);
  document.querySelectorAll('.app-toast').forEach(toast => { toast.style.bottom = (notice.offsetHeight + 102) + 'px'; });
  notice.querySelector('#backup-resume-dismiss').addEventListener('click', () => notice.remove());
  notice.querySelector('#backup-resume-action').addEventListener('click', async event => {
    const button = event.currentTarget;
    button.disabled = true;
    // Use the handle already loaded at boot. No IndexedDB task may consume the
    // click's transient activation before the native permission request.
    const result = await resumeAutoBackup(() => handle);
    if (result.state === 'written') { notice.remove(); _toast('✓ Backup updated'); return; }
    if (result.state === 'refused') { notice.remove(); showAutoBackupOutcome(result); return; }
    button.disabled = false;
    notice.querySelector('#backup-resume-message').textContent = result.state === 'denied'
      ? 'File access was not granted. Your backup is unchanged.'
      : 'Could not update the file. Try again from Backup tools.';
  });
}

function showAutoBackupOutcome(result) {
  if (!result) return;
  if (result.state === 'needs-permission') { showBackupResumeNotice(result.handle); return; }
  if (result.state === 'refused') {
    showConfirmModal({
      title: 'Backup not overwritten', danger: true,
      message: 'This app currently has no transactions, but your backup file does — so it was '
             + 'left alone rather than replaced with an empty one. If your data is missing, '
             + 'import that file before doing anything else.',
      confirmText: 'Got it', cancelText: 'Open Import',
      onCancel: () => { currentTab = 'import'; render(); },
    });
  } else if (result.state === 'no-handle') _toast('Auto-backup needs the file choosing again');
  else if (result.state === 'error') _toast('Backup could not update. Check Backup tools.');
}

let _autoBackupCheckTask = null;
function _runAutoBackupCheck() {
  if (_autoBackupCheckTask || document.getElementById('backup-resume-notice')) return _autoBackupCheckTask;
  _autoBackupCheckTask = maybeAutoBackup().then(showAutoBackupOutcome)
    .catch(() => _toast('Backup could not update. Check Backup tools.'))
    .finally(() => { _autoBackupCheckTask = null; });
  return _autoBackupCheckTask;
}

let _backupResumeTask = null;
// A supplied handle is used synchronously, preserving the button's activation.
// Coalesce repeated requests so one click sequence cannot open two permission
// prompts or race two writes to the same file.
function resumeAutoBackup(getHandle = _fsGetHandle) {
  if (_backupResumeTask) return _backupResumeTask;
  _backupResumeTask = (async () => {
    try {
      const source = getHandle();
      const handle = source && typeof source.then === 'function' ? await source : source;
      if (!handle) return { state: 'no-handle' };
      const perm = await handle.requestPermission({ mode: 'readwrite' });
      if (perm !== 'granted') return { state: 'denied' };
      const result = await _writeAutoBackup(handle);
      return result.ok ? { state: 'written', txns: result.txns } : { state: 'refused', reason: result.reason };
    } catch (error) { return { state: 'error', reason: error && error.message }; }
  })().finally(() => { _backupResumeTask = null; });
  return _backupResumeTask;
}

// ── restore points (automatic local snapshots) ──────────────────────────────
// A safety net against accidental in-app data loss (bad overwrite-import, bulk
// delete). Full data blobs kept in localStorage, newest few only, quota-safe.
const SNAPSHOTS_KEY = 'slawminyaw_snapshots';
const MAX_SNAPSHOTS = 4;

// Build the complete backup payload (same shape the JSON export writes).
function _buildBackupPayload() {
  _save();  // flush current account so its stored data is fresh
  const accountData = {};
  (state.accounts || []).forEach(a => {
    try { accountData[a.id] = JSON.parse(localStorage.getItem(accountDataKey(a.id)) || '{}'); }
    catch { accountData[a.id] = {}; }
  });
  return {
    _backupVersion: VERSION,
    _backupCreatedAt: new Date().toISOString(),
    _multiAccount:  true,
    accounts:       state.accounts,
    currentAccountId,
    accountData,
    notes:          state.notes,
    settings:       loadSettings(),
    // Legacy single-account fields so older versions can still restore:
    transactions:   state.transactions,
    weekly_plan:    state.weekly_plan,
    budgets:        state.budgets,
    bills:          state.bills,
    goals:          state.goals,
    challenges:     state.challenges,
    startingBalance: state.startingBalance,
    ...(state.reconciliation ? { reconciliation: state.reconciliation } : {}),
      ...(state.reconciliationDraft ? { reconciliationDraft: state.reconciliationDraft } : {}),
  };
}

function backupPreviewData(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Invalid backup file');
  if (data.notes !== undefined && !Array.isArray(data.notes)) throw new Error('Invalid notes');
  if (data.settings !== undefined && (!data.settings || typeof data.settings !== 'object' || Array.isArray(data.settings))) throw new Error('Invalid settings');
  const multi = data._multiAccount === true;
  if (multi && (!data.accountData || typeof data.accountData !== 'object' || Array.isArray(data.accountData))) throw new Error('Missing account data');
  if (!multi && !Array.isArray(data.transactions)) throw new Error('Missing transactions');
  const accounts = data.accounts || defaultAccounts();
  if (!Array.isArray(accounts) || !accounts.length) throw new Error('No accounts in backup');
  if (accounts.every(a=>a?.archived)) throw new Error('A backup must include at least one active account.');
  if (!multi && accounts.find(a=>a?.id===data.currentAccountId)?.archived) throw new Error('The legacy backup’s selected account is archived.');
  const ids = new Set();
  const legacyId = accounts.find(a => a?.id === data.currentAccountId)?.id || accounts.find(a => a?.id === 'main')?.id || accounts[0]?.id;
  const rows = accounts.map(account => {
    if (!account || typeof account.id !== 'string' || !account.id || ids.has(account.id)) throw new Error('Invalid or duplicate account');
    ids.add(account.id);
    const content = multi ? data.accountData[account.id] : account.id === legacyId ? data : {};
    if (!content || typeof content !== 'object' || Array.isArray(content)) throw new Error('Missing data for an account');
    for (const field of ['weekly_plan', 'budgets']) {
      if (content[field] !== undefined && (!content[field] || typeof content[field] !== 'object' || Array.isArray(content[field]))) throw new Error(`Invalid ${field}`);
    }
    for (const field of ['bills', 'goals', 'challenges']) {
      if (content[field] !== undefined && !Array.isArray(content[field])) throw new Error(`Invalid ${field}`);
    }
    const txns = content.transactions || [];
    if (!Array.isArray(txns) || txns.some(t => !t || !['income', 'expense'].includes(t.type) || !Number.isFinite(Number(t.amount)) || Number(t.amount) < 0)) throw new Error('Invalid transactions');
    const opening = Number(content.startingBalance || 0);
    if (!Number.isFinite(opening)) throw new Error('Invalid starting balance');
    const debt = account.type === 'credit' || account.type === 'loan';
    const movement = txns.reduce((sum, t) => sum + (t.type === 'income' ? 1 : -1) * Number(t.amount), 0);
    return { name:account.name || 'Account', type:account.type || 'checking', debt, balance: debt ? opening - movement : opening + movement, count:txns.length };
  });
  const date = data._backupCreatedAt ? new Date(data._backupCreatedAt) : null;
  return { rows, count:rows.reduce((sum, row) => sum + row.count, 0), createdAt: date && Number.isFinite(date.getTime()) ? date.toISOString() : null };
}

function restoreBackupWithUndo(raw) {
  backupPreviewData(raw);
  const data = JSON.parse(JSON.stringify(raw));
  const contents = data._multiAccount ? Object.values(data.accountData) : [data];
  contents.forEach(content => {
    if (content.transactions) content.transactions = content.transactions.map(transaction => ({...transaction, amount:Number(transaction.amount)}));
    if (content.startingBalance !== undefined) content.startingBalance = Number(content.startingBalance);
  });
  const accounts = data.accounts || defaultAccounts();
  const previousId = currentAccountId;
  const keys = new Set([ACCOUNTS_KEY, SETTINGS_KEY, NOTES_KEY, accountDataKey(previousId), ...state.accounts.map(account => accountDataKey(account.id)), ...accounts.map(account => accountDataKey(account.id))]);
  if (!takeSnapshot('before-restore')) throw new Error('An undo point could not be saved. Download a backup file and free browser storage before restoring.');
  const before = new Map([...keys].map(key => [key, localStorage.getItem(key)]));
  try {
    _applyBackupPayload(data);
    const expected = new Map([[ACCOUNTS_KEY, JSON.stringify(accounts)], [NOTES_KEY, JSON.stringify(data.notes || [])]]);
    if (data.settings) expected.set(SETTINGS_KEY, JSON.stringify(data.settings));
    if (data._multiAccount) accounts.forEach(account => expected.set(accountDataKey(account.id), JSON.stringify(data.accountData[account.id] || {})));
    else expected.set(accountDataKey(currentAccountId), JSON.stringify({transactions:data.transactions || [], weekly_plan:data.weekly_plan || {}, budgets:data.budgets || {}, bills:data.bills || [], goals:data.goals || [], challenges:data.challenges || [], startingBalance:Number(data.startingBalance) || 0, ...(data.reconciliation ? {reconciliation:data.reconciliation} : {}), ...(data.reconciliationDraft ? {reconciliationDraft:data.reconciliationDraft} : {})}));
    if ([...expected].some(([key, value]) => localStorage.getItem(key) !== value)) throw new Error('Backup could not be saved completely');
  } catch (error) {
    // Remove newly written values first, freeing space for the original values.
    [...keys].forEach(key => localStorage.removeItem(key));
    before.forEach((value, key) => { if (value !== null) localStorage.setItem(key, value); });
    _settingsCache = null;
    currentAccountId = previousId;
    state.accounts = JSON.parse(localStorage.getItem(ACCOUNTS_KEY) || '[]');
    state.notes = loadNotes();
    _loadAccountData(previousId);
    updateAccountSwitcher();
    throw new Error('Restore could not finish. Your previous data has been kept; its undo point is also available.');
  }
}

function showBackupRestorePreview(data, filename) {
  const preview = backupPreviewData(data);
  const date = preview.createdAt ? new Date(preview.createdAt).toLocaleString() : 'Date unavailable — older backup';
  const overlay = document.createElement('div');
  overlay.className = 'backup-preview-overlay';
  overlay.innerHTML = `<div class="backup-preview-card" role="dialog" aria-modal="true" aria-labelledby="backup-preview-title">
    <h2 id="backup-preview-title">Review backup before restore</h2>
    <p class="code-hint">${_escHtml(filename)}<br>${_escHtml(date)}</p>
    <p>${preview.count} transactions across ${preview.rows.length} accounts.</p>
    <div class="backup-preview-rows">${preview.rows.map(row => `<div><span><strong>${_escHtml(row.name)}</strong><small>${row.count} transactions · ${row.debt ? 'Owed' : 'Balance'}</small></span><strong class="money">${fmt(row.balance)}</strong></div>`).join('')}</div>
    <p class="code-hint">Replaces all current accounts, transactions, bills, plans, goals, notes, and included settings. Your current data will be saved as an undo point on this device. Keep a backup file too: clearing browser data removes undo points.</p>
    <div class="backup-preview-actions"><button type="button" id="backup-preview-cancel" class="btn-secondary">Cancel</button><button type="button" id="backup-preview-restore" class="btn-primary">Restore this backup</button></div>
  </div>`;
  document.body.appendChild(overlay);
  const close = () => { overlay.remove(); releaseFocus(); };
  const releaseFocus = manageModalFocus(overlay, overlay.querySelector('#backup-preview-cancel'), close);
  overlay.querySelector('#backup-preview-cancel').addEventListener('click', close);
  overlay.addEventListener('click', e => { if (e.target === overlay) close(); });
  overlay.querySelector('#backup-preview-restore').addEventListener('click', () => {
    try { restoreBackupWithUndo(data); }
    catch (error) {
      close();
      applySettings(); render();
      showStatus('json-import-status', `Restore stopped: ${error.message}`, 'error', 0);
      return;
    }
    applySettings();
    close();
    render();
    showStatus('json-import-status', `Restored ${preview.count} transactions. Your previous data is in Restore points.`, 'success', 0);
  });
}

function _payloadTxnCount(data) {
  if (data && data._multiAccount && data.accountData) {
    return Object.values(data.accountData).reduce((s, d) => s + ((d.transactions || []).length), 0);
  }
  return (data && data.transactions ? data.transactions.length : 0);
}

// Apply a backup payload to app state (shared by JSON restore + restore points).
function _applyBackupPayload(data) {
  const isMulti  = data._multiAccount === true && data.accountData;
  const acctList = data.accounts || defaultAccounts();
  if (data.settings && typeof data.settings === 'object') saveSettings(data.settings);
  state.notes = data.notes || [];
  saveNotes(state.notes);
  if (isMulti) {
    state.accounts = acctList.length ? acctList : defaultAccounts();
    _saveAccounts();
    state.accounts.forEach(account => {
      localStorage.setItem(accountDataKey(account.id), JSON.stringify(data.accountData[account.id] || {}));
    });
    const startId = state.accounts.find(a => a.id === data.currentAccountId) ? data.currentAccountId : state.accounts[0].id;
    currentAccountId = startId;
    _loadAccountData(startId);
  } else {
    state.transactions = data.transactions || [];
    state.weekly_plan  = data.weekly_plan  || {};
    state.budgets      = data.budgets      || {};
    state.bills        = data.bills        || [];
    state.goals        = data.goals        || [];
    state.challenges   = data.challenges   || [];
    state.startingBalance = Number(data.startingBalance) || 0;
    state.reconciliation = data.reconciliation || null;
    state.reconciliationDraft = data.reconciliationDraft || null;
    state.accounts = acctList.length ? acctList : defaultAccounts();
    currentAccountId = state.accounts.find(a => a.id === data.currentAccountId)?.id || state.accounts.find(a => a.id === 'main')?.id || state.accounts[0].id;
    state.accounts.filter(account => account.id !== currentAccountId).forEach(account => localStorage.setItem(accountDataKey(account.id), '{}'));
    _save(); _saveAccounts();
  }
  updateAccountSwitcher();
}

function loadSnapshots() {
  try { return JSON.parse(localStorage.getItem(SNAPSHOTS_KEY) || '[]'); } catch { return []; }
}
// Persist snapshots, dropping the oldest until the write fits under the quota.
function _writeSnapshots(list) {
  let arr = list.slice();
  while (arr.length) {
    try { localStorage.setItem(SNAPSHOTS_KEY, JSON.stringify(arr)); return true; }
    catch (e) { arr.shift(); }   // over quota — drop oldest and retry
  }
  return false;
}
function takeSnapshot(reason) {
  // Never let the demo dataset become a restore point — it would then be
  // restorable as though it were real history.
  if (_demoMode) return false;
  try {
    const payload = _buildBackupPayload();
    const list = loadSnapshots();
    list.push({ ts: Date.now(), reason: reason || 'auto', txnCount: _payloadTxnCount(payload), payload });
    while (list.length > MAX_SNAPSHOTS) list.shift();
    return _writeSnapshots(list);
  } catch (e) { return false; }
}
// One automatic snapshot per calendar day, taken at startup.
function maybeDailySnapshot() {
  const s = loadSettings();
  if (s.lastSnapshotDate === today()) return;
  takeSnapshot('daily');
  const s2 = loadSettings(); s2.lastSnapshotDate = today(); saveSettings(s2);
}
const BACKUP_STALE_DAYS = 30;
let _backupBannerDismissed = false;   // per-session
function completeGettingStartedStep(step) {
  if (_demoMode) return;
  const settings = loadSettings();
  if (!settings.gettingStarted) return;
  settings.gettingStarted.steps = { ...settings.gettingStarted.steps, [step]: true };
  saveSettings(settings);
}

function gettingStartedHtml() {
  if (_demoMode || _isDebtAcct(_currentAcct())) return '';
  const setup = loadSettings().gettingStarted;
  if (!setup || setup.dismissed) return '';
  const settings = loadSettings(), done = setup.steps || {};
  const paycheck = _currentAcct()?.paySchedule;
  const steps = [
    {key:'balance', label:'Set your opening balance', detail:'The balance when you start tracking, including $0.', action:'Set balance', tab:'accounts', done:done.balance || state.startingBalance !== 0},
    {key:'bills', label:'Add your bills', detail:'Keep due dates and payments in one place.', action:'Add bills', tab:'bills', done:done.bills || state.bills.length > 0, skip:'No bills to add'},
    {key:'paycheck', label:'Choose how to record income', detail:'Set a paycheck schedule, or add income manually.', action:'Set schedule', tab:'accounts', done:done.paycheck || (paycheck?.enabled && paycheck.amount > 0 && paycheck.nextPayDate), skip:'Use manual income'},
    {key:'plan', label:'Protect your spending money', detail:'Choose a bills reserve and minimum balance.', action:'Set plan', tab:'weekly', done:done.plan || !!state.weekly_plan.saved_date || !!state.weekly_plan.smart_plan_date},
    {key:'backup', label:'Keep a backup file', detail:'A file protects you if browser data is cleared.', action:'Back up', tab:'import', done:done.backup || !!settings.lastBackupDate},
  ];
  const completed = steps.filter(step => step.done).length;
  if (completed === steps.length) return '';
  return `<section class="setup-card" aria-labelledby="setup-title">
    <div class="setup-heading"><h2 id="setup-title">Get started</h2><button type="button" id="setup-dismiss" class="btn-xs">Skip setup</button></div>
    <p class="code-hint">${completed} of ${steps.length} complete. Use the steps that fit you; return from Menu → Getting started.</p>
    <ul class="setup-steps">${steps.filter(step => !step.done).map(step => `<li>
      <div><strong>${step.label}</strong><p>${step.detail}</p></div>
      <div class="setup-actions"><button type="button" class="btn-secondary" data-setup-go="${step.tab}" data-setup-step="${step.key}">${step.action}</button>
      ${step.skip ? `<button type="button" class="btn-xs" data-setup-skip="${step.key}">${step.skip}</button>` : ''}</div>
    </li>`).join('')}</ul>
  </section>`;
}

function attachGettingStarted() {
  document.getElementById('setup-dismiss')?.addEventListener('click', () => {
    const settings = loadSettings(); settings.gettingStarted.dismissed = true; saveSettings(settings); render();
  });
  document.querySelectorAll('[data-setup-skip]').forEach(button => button.addEventListener('click', () => {
    completeGettingStartedStep(button.dataset.setupSkip); render();
  }));
  document.querySelectorAll('[data-setup-go]').forEach(button => button.addEventListener('click', () => {
    if (button.dataset.setupGo === 'accounts') _pendingAccountExpand = currentAccountId;
    if (button.dataset.setupGo === 'import') _dataToolsView = 'backup';
    showTab(button.dataset.setupGo);
  }));
}

function backupStatusHtml() {
  const n = daysSinceBackup();
  const hasData = (state.transactions?.length || 0) > 0;
  let txt, color;
  if (n === null)      { txt = hasData ? 'Never backed up yet — download one to be safe' : 'No backup yet'; color = hasData ? 'var(--warn)' : 'var(--muted)'; }
  else if (n === 0)    { txt = '✓ Backed up today'; color = 'var(--success)'; }
  else                 { txt = `Last backup: ${n} day${n !== 1 ? 's' : ''} ago`; color = n > BACKUP_STALE_DAYS ? 'var(--warn)' : 'var(--muted)'; }
  return `<p class="code-hint" id="backup-status" style="margin-top:8px;color:${color}">${txt}</p>`;
}

function backupStatusLabel() {
  const n = daysSinceBackup();
  if (n === null) return 'No device backup yet';
  if (n === 0) return 'Backed up today';
  return `Last backup ${n} day${n !== 1 ? 's' : ''} ago`;
}
// Banner shown atop the dashboard when a backup is overdue.
function backupBannerHtml() {
  if (_backupBannerDismissed) return '';
  if ((state.transactions?.length || 0) === 0) return '';
  const n = daysSinceBackup();
  if (n !== null && n <= BACKUP_STALE_DAYS) return '';
  const msg = n === null ? "You haven't backed up your data yet." : `It's been ${n} days since your last backup.`;
  return `
    <div class="backup-banner" id="backup-banner">
      <span class="backup-banner-icon">⚠</span>
      <span class="backup-banner-msg">${msg} Your data lives only on this device.</span>
      <button class="backup-banner-go" id="backup-banner-go">Back up</button>
      <button class="backup-banner-x" id="backup-banner-x" aria-label="Dismiss">✕</button>
    </div>`;
}

function showStatus(id, msg, type, ms = 3000) {
  const el = document.getElementById(id);
  if (!el) return;
  el.setAttribute('role', 'status');
  el.setAttribute('aria-live', type === 'error' ? 'assertive' : 'polite');
  el.textContent = msg;
  el.className = `form-status ${type}`;
  if (ms) setTimeout(() => { el.textContent = ''; el.className = 'form-status'; }, ms);
}

// ── calculator keypad for amount entry ──────────────────────────────────────
// Safe left-to-right evaluator for + − × ÷ with normal precedence. No eval().
function _evalExpr(raw) {
  let expr = String(raw).replace(/[×x]/g, '*').replace(/÷/g, '/').replace(/−/g, '-');
  while (/[+\-*/.]$/.test(expr)) expr = expr.slice(0, -1);   // drop trailing operator/dot
  if (!expr) return NaN;
  const tokens = expr.match(/(\d*\.?\d+)|[+\-*/]/g);
  if (!tokens) return NaN;
  const mid = [];   // pass 1: resolve * and /
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (t === '*' || t === '/') {
      const a = mid.pop(), b = parseFloat(tokens[++i]);
      if (!isFinite(a) || !isFinite(b)) return NaN;
      mid.push(t === '*' ? a * b : a / b);
    } else if (t === '+' || t === '-') { mid.push(t); }
    else mid.push(parseFloat(t));
  }
  let res = mid[0];   // pass 2: resolve + and -
  for (let i = 1; i < mid.length; i += 2) {
    const op = mid[i], v = mid[i + 1];
    if (!isFinite(v)) return NaN;
    res = op === '+' ? res + v : res - v;
  }
  return isFinite(res) ? res : NaN;
}

// Opens an on-screen calculator keypad that writes its result into `target` (an input).
function openCalcKeypad(target) {
  if (!target) return;
  document.getElementById('calc-overlay')?.remove();
  let expr = (target.value !== '' && isFinite(parseFloat(target.value))) ? String(parseFloat(target.value)) : '';
  const keys = [['7','7'],['8','8'],['9','9'],['/','÷'],['4','4'],['5','5'],['6','6'],['*','×'],['1','1'],['2','2'],['3','3'],['-','−'],['C','C'],['0','0'],['.','.'],['+','+']];
  const ov = document.createElement('div');
  ov.id = 'calc-overlay';
  ov.className = 'calc-overlay';
  ov.innerHTML = `
    <div class="calc-card" role="dialog" aria-label="Calculator">
      <div class="calc-display">
        <div class="calc-display-nums"><div class="calc-expr" id="calc-expr">${expr || '0'}</div><div class="calc-res" id="calc-res"></div></div>
        <button class="calc-back" id="calc-back" aria-label="Backspace">⌫</button>
      </div>
      <div class="calc-grid">
        ${keys.map(([k, lbl]) => `<button class="calc-key${'+-*/'.includes(k) ? ' calc-op' : k === 'C' ? ' calc-fn' : ''}" data-k="${k}">${lbl}</button>`).join('')}
      </div>
      <div class="calc-actions">
        <button class="calc-cancel" id="calc-cancel">Cancel</button>
        <button class="calc-done" id="calc-done">Done</button>
      </div>
    </div>`;
  document.body.appendChild(ov);
  const exprEl = ov.querySelector('#calc-expr');
  const resEl  = ov.querySelector('#calc-res');
  const refresh = () => {
    exprEl.textContent = expr || '0';
    const hasOp = /[+\-*/]/.test(expr.slice(1));
    const r = _evalExpr(expr);
    resEl.textContent = (hasOp && isFinite(r)) ? '= ' + fmt(Math.max(0, Math.round(r * 100) / 100)) : '';
  };
  const press = k => {
    if (k === 'C') expr = '';
    else if ('+-*/'.includes(k)) {
      if (!expr) { if (k === '-') expr = '-'; }
      else if ('+-*/'.includes(expr.slice(-1))) expr = expr.slice(0, -1) + k;
      else expr += k;
    } else if (k === '.') {
      const seg = expr.split(/[+\-*/]/).pop();
      if (!seg.includes('.')) expr += (seg === '' ? '0.' : '.');
    } else expr += k;
    refresh();
  };
  ov.querySelectorAll('.calc-key').forEach(b => b.addEventListener('click', () => press(b.dataset.k)));
  ov.querySelector('#calc-back').addEventListener('click', () => { expr = expr.slice(0, -1); refresh(); });
  const close = () => ov.remove();
  ov.querySelector('#calc-cancel').addEventListener('click', close);
  ov.querySelector('#calc-done').addEventListener('click', () => {
    const r = _evalExpr(expr);
    const v = isFinite(r) ? Math.max(0, Math.round(r * 100) / 100) : 0;
    target.value = v || '';
    target.dispatchEvent(new Event('input', { bubbles: true }));
    close();
  });
  ov.addEventListener('click', e => { if (e.target === ov) close(); });
  refresh();
}

let _returnToBankReview = null;
function bankReviewStorageStamp(raw) {
  if (!raw) return raw;
  try { const data = JSON.parse(raw); delete data.reconciliationDraft; return JSON.stringify(data); }
  catch { return raw; }
}
function persistBankReviewDraft(accountId, draft) {
  const key = accountDataKey(accountId);
  const data = JSON.parse(localStorage.getItem(key) || '{}');
  data.reconciliationDraft = draft;
  localStorage.setItem(key, JSON.stringify(data));
  if (accountId === currentAccountId) state.reconciliationDraft = draft;
}
async function returnToBankReview() {
  const back = _returnToBankReview;
  if (!back) return false;
  _returnToBankReview = null;
  if (currentAccountId !== back.accountId) await api.switchAccount(back.accountId);
  showingAccountPicker = false;
  _pageTransition = 'none'; showTab('ledger'); showReconcileModal();
  return true;
}
function refreshLedgerUndoStorage() {
  if (_ledgerUndo?.accountId === currentAccountId && _ledgerUndo.after === JSON.stringify(state.transactions)) {
    _ledgerUndo.stored = localStorage.getItem(accountDataKey(currentAccountId));
  }
}

// ── Review posted balances; corrections require an explicit Ledger adjustment ──
function bankMatchCents(value) {
  if (!['number', 'string'].includes(typeof value) || String(value).trim() === '') return null;
  const cents = Math.round(Number(value) * 100);
  return Number.isSafeInteger(cents) ? cents : null;
}

// One dated, cent-based balance for Home, account summaries and bank comparison.
// Pending purchases reserve cash once; future entries are a forecast, not cash today.
function accountBalanceSummary(transactions, opening, asOf, debt = false) {
  const openingCents = bankMatchCents(opening ?? 0);
  let invalid = openingCents === null || !bankMatchDate(asOf) ? 1 : 0;
  let income = 0, postedExpense = 0, pendingExpense = 0, pending = 0, future = 0;
  for (const transaction of transactions || []) {
    if (!transaction || !bankMatchDate(transaction.date)) { invalid++; continue; }
    if (transaction.date > asOf) { future++; continue; }
    const amount = bankMatchCents(transaction.amount);
    if (!['income','expense'].includes(transaction.type) || amount === null || amount < 0) { invalid++; continue; }
    if (transaction.type === 'income') income += amount;
    else if (isPendingPurchase(transaction)) { pendingExpense += amount; pending++; }
    else postedExpense += amount;
  }
  const direction = debt ? -1 : 1;
  const posted = (openingCents ?? 0) + direction * (income - postedExpense);
  const available = posted - direction * pendingExpense;
  if (![income,postedExpense,pendingExpense,posted,available].every(Number.isSafeInteger)) invalid++;
  return {valid:invalid === 0,invalid,opening:(openingCents ?? 0)/100,income:income/100,
    postedExpense:postedExpense/100,pendingAmount:pendingExpense/100,pending,future,
    posted:posted/100,available:available/100};
}

function bankMatchDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '')) return false;
  const date = new Date(value + 'T12:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function bankMatchKey(transaction, duplicate = false) {
  return JSON.stringify([transaction.date, transaction.type, bankMatchCents(transaction.amount),
    String(transaction.description || '').trim().toLowerCase(), ...(duplicate ? [] : [transaction.ts ?? null])]);
}

function bankMatchRows(transactions, asOf) {
  if (!bankMatchDate(asOf)) return [];
  return (transactions || []).flatMap((transaction, index) => {
    if (!transaction || isPendingPurchase(transaction) || !bankMatchDate(transaction.date) || transaction.date > asOf ||
        !['income', 'expense'].includes(transaction.type)) return [];
    const cents = bankMatchCents(transaction.amount);
    return cents !== null && cents >= 0 ? [{ transaction, index, cents }] : [];
  });
}

function bankMatchSelection(transactions, checkpoint) {
  const remaining = new Map();
  for (const key of Array.isArray(checkpoint?.matched) ? checkpoint.matched : []) remaining.set(key, (remaining.get(key) || 0) + 1);
  const selected = new Set();
  (transactions || []).forEach((transaction, index) => {
    if (isPendingPurchase(transaction)) return;
    const key = bankMatchKey(transaction), count = remaining.get(key) || 0;
    if (count > 0) { selected.add(index); remaining.set(key, count - 1); }
  });
  return selected;
}

function bankMatchSummary(transactions, opening, debt, asOf, target, selected) {
  const openingCents = bankMatchCents(opening), targetCents = bankMatchCents(target);
  if (openingCents === null || targetCents === null || !bankMatchDate(asOf)) return null;
  const rows = bankMatchRows(transactions, asOf);
  // Refuse to silently ignore malformed recorded amounts/dates in imported data.
  const invalid = (transactions || []).some(t => !t || !bankMatchDate(t.date) ||
    (t.date <= asOf && (!['income', 'expense'].includes(t.type) || bankMatchCents(t.amount) === null || bankMatchCents(t.amount) < 0)));
  if (invalid) return null;
  let cleared = openingCents, recorded = openingCents, count = 0;
  for (const { transaction, index, cents } of rows) {
    const movement = cents * (transaction.type === 'income' ? 1 : -1) * (debt ? -1 : 1);
    recorded += movement;
    if (selected.has(index)) { cleared += movement; count++; }
  }
  const difference = targetCents - cleared;
  if (![recorded, cleared, difference].every(Number.isSafeInteger)) return null;
  return { cleared: cleared / 100, recorded: recorded / 100, difference: difference / 100,
    matched: count, unchecked: rows.length - count, future: (transactions || []).filter(t => t.date > asOf).length, pending: (transactions || []).filter(t => t.date <= asOf && isPendingPurchase(t)).length };
}

// Quick matching can compare the same available balance shown on Home, or a posted statement.
function bankBalancePreview(transactions, opening, debt, asOf, target, balanceBasis = 'available') {
  if (!['available','posted'].includes(balanceBasis) || (debt && balanceBasis !== 'posted')) return null;
  let raw = typeof target === 'number' ? String(target) : typeof target === 'string' ? target.trim() : '';
  raw = raw.replace(/^\$\s*/, '').replace(/^-\$\s*/, '-');
  if (!/^-?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{0,2})?$/.test(raw) && !/^-?\.\d{1,2}$/.test(raw)) return null;
  const targetCents = bankMatchCents(raw.replace(/,/g, ''));
  if (targetCents === null) return null;
  const rows = bankMatchRows(transactions, asOf), selected = new Set(rows.map(row => row.index));
  const summary = accountBalanceSummary(transactions, opening, asOf, debt);
  if (!summary.valid) return null;
  const pendingCents = bankMatchCents(summary.pendingAmount);
  const currentCents = bankMatchCents(balanceBasis === 'available' ? summary.available : summary.posted);
  const postedTargetCents = targetCents + (balanceBasis === 'available' ? pendingCents : 0);
  const differenceCents = targetCents - currentCents;
  if (![pendingCents,currentCents,postedTargetCents,differenceCents].every(Number.isSafeInteger)) return null;
  return {selected, bank:targetCents/100, current:currentCents/100, posted:summary.posted,
    postedTarget:postedTargetCents/100, difference:differenceCents/100, pending:summary.pending, pendingAmount:pendingCents/100};
}

function bankMatchDiagnostics(transactions, opening, debt, asOf, target, basis) {
  const summary = accountBalanceSummary(transactions,opening,asOf,debt);
  const comparison = bankBalancePreview(transactions,opening,debt,asOf,target,basis);
  const groups = new Map();
  let adjustments = 0;
  for (const transaction of transactions || []) {
    if (!transaction || !bankMatchDate(transaction.date) || transaction.date > asOf) continue;
    const amount = bankMatchCents(transaction.amount);
    if (amount === null || amount < 0 || !['income','expense'].includes(transaction.type)) continue;
    const key = bankMatchKey(transaction,true);
    const group = groups.get(key) || {count:0,pending:0};
    group.count++; if (isPendingPurchase(transaction)) group.pending++;
    groups.set(key,group);
    if (transaction._bankAdjustment) adjustments++;
  }
  const duplicates = [...groups.values()].filter(group=>group.count > 1);
  const mixedPending = duplicates.filter(group=>group.pending > 0 && group.pending < group.count).length;
  const otherBasis = basis === 'available' ? 'posted' : 'available';
  const alternative = !debt && comparison ? bankBalancePreview(transactions,opening,false,asOf,target,otherBasis) : null;
  return {summary,comparison,duplicateGroups:duplicates.length,mixedPending,adjustments,
    matchingBasis:comparison?.difference !== 0 && alternative?.difference === 0 ? otherBasis : null};
}

function bankPendingStamp(transactions, asOf) {
  return JSON.stringify((transactions || []).filter(t => t.date <= asOf && isPendingPurchase(t)).map(t => bankMatchKey(t)).sort());
}

function bankLedgerStamp(transactions, opening, asOf) {
  return JSON.stringify([bankMatchCents(opening), bankMatchRows(transactions, asOf).map(row => bankMatchKey(row.transaction)).sort()]);
}

function bankMatchStatus() {
  if (state.reconciliationDraft) return state.reconciliationDraft.mode === 'quick' ? 'Unfinished balance comparison saved on this device.' : 'Unfinished bank review saved on this device.';
  const checkpoint = state.reconciliation;
  if (!checkpoint || !bankMatchDate(checkpoint.asOf) || bankMatchCents(checkpoint.balance) === null) return 'Compare recorded and bank balances using the same balance type.';
  const available = checkpoint.balanceBasis === 'available' && bankMatchCents(checkpoint.bankBalance) !== null;
  const changed = checkpoint.stamp !== bankLedgerStamp(state.transactions, state.startingBalance || 0, checkpoint.asOf) ||
    (available && checkpoint.pendingStamp !== bankPendingStamp(state.transactions,checkpoint.asOf));
  return `Last ${checkpoint.reviewOnly ? 'reviewed' : 'matched'} ${checkpoint.asOf} · ${fmt(available ? checkpoint.bankBalance : checkpoint.balance)}${available ? ' available' : ' current / posted'}${checkpoint.reviewOnly ? ' · unchecked entries remain in your balance' : ''}${changed ? ' · Ledger changed; review again' : ''}`;
}

function saveBankMatch({ accountId, transactions, opening, asOf, target, selected, expectedStorage, adjustmentReason = null, balanceBasis = 'posted' }) {
  if (currentAccountId !== accountId || JSON.stringify(state.transactions) !== JSON.stringify(transactions) || state.startingBalance !== opening) {
    throw new Error('Your Ledger changed. Close this review and open Match my bank again.');
  }
  const storedRaw = localStorage.getItem(accountDataKey(accountId));
  const stored = storedRaw ? JSON.parse(storedRaw) : null;
  if ((expectedStorage !== undefined && bankReviewStorageStamp(storedRaw) !== bankReviewStorageStamp(expectedStorage)) || (stored &&
      (JSON.stringify(stored.transactions || []) !== JSON.stringify(transactions) || Number(stored.startingBalance || 0) !== Number(opening || 0)))) {
    throw new Error('Your Ledger changed in storage. Reload the app and start this review again.');
  }
  if (asOf > today()) throw new Error('Choose today or an earlier statement date.');
  const account = state.accounts.find(a => a.id === accountId);
  const debt = ['credit','loan'].includes(account?.type);
  const availablePreview = balanceBasis === 'available' ? bankBalancePreview(transactions, opening || 0, debt, asOf, target, balanceBasis) : null;
  if (!['available','posted'].includes(balanceBasis) || (balanceBasis === 'available' && !availablePreview)) throw new Error('Enter a valid bank balance.');
  const postedTarget = availablePreview ? availablePreview.postedTarget : target;
  let result = bankMatchSummary(transactions, opening || 0, debt, asOf, postedTarget, selected);
  if (balanceBasis === 'available' && result?.unchecked) throw new Error('Available balance matching uses all posted entries.');
  if (!result) throw new Error('Enter a valid balance and review any invalid Ledger entries.');
  const adjusting = adjustmentReason !== null;
  if (adjusting && (!String(adjustmentReason).trim() || String(adjustmentReason).trim().length > 160)) {
    throw new Error('Add a reason for the adjustment (up to 160 characters).');
  }
  if (result.difference !== 0 && (!adjusting || result.unchecked)) {
    throw new Error('The checked balance must match your bank before saving. Check all posted entries before recording an adjustment.');
  }
  const previous = state.reconciliation, previousDraft = state.reconciliationDraft, previousTransactions = state.transactions;
  const finalSelected = new Set(selected);
  if (adjusting && result.difference !== 0) {
    const adjustment = {date:asOf, type:(result.difference > 0) !== debt ? 'income' : 'expense',
      amount:Math.abs(result.difference), category:'Adjustment', description:String(adjustmentReason).trim(),
      excludeFromBudget:true, _bankAdjustment:true, ts:Date.now()};
    state.transactions = [...transactions, adjustment];
    finalSelected.add(transactions.length);
    result = bankMatchSummary(state.transactions, opening || 0, debt, asOf, postedTarget, finalSelected);
  }
  state.reconciliationDraft = null;
  state.reconciliation = { asOf, balance: bankMatchCents(postedTarget) / 100, balanceBasis, reviewOnly:result.unchecked > 0,
    ...(availablePreview ? {bankBalance:availablePreview.bank, pendingStamp:bankPendingStamp(state.transactions,asOf)} : {}), savedAt: new Date().toISOString(),
    matched: bankMatchRows(state.transactions, asOf).filter(row => finalSelected.has(row.index)).map(row => bankMatchKey(row.transaction)),
    stamp: bankLedgerStamp(state.transactions, opening || 0, asOf) };
  if (!_save()) {
    state.transactions = previousTransactions; state.reconciliation = previous; state.reconciliationDraft = previousDraft;
    throw new Error('The match could not be saved. Your transactions and previous match have been kept.');
  }
  return result;
}

function showReconcileModal(resume) {
  if (document.getElementById('reconcile-overlay')) return;
  document.querySelectorAll('.app-toast').forEach(t=>t.remove());
  const accountId = currentAccountId, account = state.accounts.find(a => a.id === accountId);
  const transactions = JSON.parse(JSON.stringify(state.transactions)), opening = state.startingBalance;
  const expectedStorage = localStorage.getItem(accountDataKey(accountId));
  const debt = ['credit','loan'].includes(account?.type);
  const draft = state.reconciliationDraft;
  const selected = draft || state.reconciliation
    ? bankMatchSelection(transactions, draft ? {matched:draft.selected} : state.reconciliation)
    : new Set(bankMatchRows(transactions, today()).map(row => row.index));
  const draftDate = draft && bankMatchDate(draft.asOf) && draft.asOf <= today() ? draft.asOf : today();
  const quick = draft?.quick || {};
  const quickDate = bankMatchDate(quick.asOf) && quick.asOf <= today() ? quick.asOf : today();
  const quickBalanceBasis = ['available','posted'].includes(quick.balanceBasis) ? quick.balanceBasis : state.reconciliation?.balanceBasis === 'posted' ? 'posted' : 'available';
  let mode = draft?.mode === 'review' ? 'review' : 'quick';
  const overlay = document.createElement('div');
  overlay.id = 'reconcile-overlay';
  overlay.className = 'bank-match-overlay';
  overlay.innerHTML = `<section class="reconcile-card bank-match-card" role="dialog" aria-modal="true" aria-labelledby="bank-match-title">
    <header class="bank-match-heading"><div><h2 id="bank-match-title">Match my bank</h2><p>${_escHtml(account?.name || 'Account')}</p></div><button type="button" id="reconcile-cancel" class="bank-match-close" aria-label="Close bank review">×</button></header>
    <div class="bank-match-modes" role="group" aria-label="Bank matching method"><button type="button" data-bank-mode="quick">Compare balance</button><button type="button" data-bank-mode="review">Review entries</button></div>
    <div class="bank-match-body bank-quick-body" id="reconcile-quick-body">
      <p class="bank-match-help">Compare the same account, date and balance type. A difference does not change your Ledger.</p>
      <div class="bank-quick-label"><label for="reconcile-quick-input">Bank ${debt ? 'balance owed' : 'balance'} ($)</label>${debt ? '<input type="hidden" id="reconcile-quick-basis" value="posted">' : `<select id="reconcile-quick-basis" class="form-input" aria-label="Bank balance type"><option value="available"${quickBalanceBasis !== 'posted' ? ' selected' : ''}>Available</option><option value="posted"${quickBalanceBasis === 'posted' ? ' selected' : ''}>Current / posted</option></select>`}</div>
      <input type="text" id="reconcile-quick-input" class="form-input bank-quick-input" inputmode="decimal" enterkeyhint="done" autocomplete="off" placeholder="0.00" value="${_escHtml(String(quick.target ?? ''))}">
      <div id="reconcile-quick-summary" class="bank-match-summary" aria-live="polite"></div>
      <p id="reconcile-quick-pending" class="bank-match-help"></p>
      <div id="reconcile-quick-explanation" class="bank-match-explanation" aria-live="polite"></div>
      <details class="bank-match-resolution statement-check"><summary>Compare a bank CSV</summary>
        <p>Choose posted entries from this account. Use ISO or US dates and signed amounts (negative for spending), or Debit and Credit columns. Comparison stays on this device. Review and approve each Ledger change separately.</p>
        <input type="file" id="statement-file" accept=".csv,text/csv" aria-label="Bank CSV">
        <label><input type="checkbox" id="statement-reverse"> Positive amounts are purchases (untyped amounts only)</label>
        <div class="bank-match-fields"><label>From<input type="date" class="form-input" id="statement-from"></label><label>Through<input type="date" class="form-input" id="statement-to"></label></div>
        <div id="statement-result" aria-live="polite"></div>
      </details>
      <details class="bank-match-resolution"><summary>How this balance adds up</summary><div id="reconcile-quick-breakdown"></div><p class="bank-match-help">Opening balance belongs before your first recorded entry. Future entries are excluded. Bank deposit holds, card authorizations, tips, interest or fees can also differ from what is recorded here.</p></details>
      ${transactions.some(t=>isPendingPurchase(t) && t.date<=today())?'<button type="button" id="reconcile-pending-review" class="bank-match-more">Review pending purchases</button>':''}
      <button type="button" id="reconcile-quick-ledger" class="bank-match-more">Review Ledger entries</button>
      <label class="bank-match-consent" id="reconcile-quick-consent-row" hidden><input type="checkbox" id="reconcile-quick-consent"><span id="reconcile-quick-consent-text"></span></label>
      <details class="bank-match-resolution"><summary>Date &amp; adjustment note</summary><label class="bank-match-help">As of<input type="date" id="reconcile-quick-date" class="form-input" value="${quickDate}" max="${today()}"></label><label class="bank-match-help">Note (optional)<input type="text" id="reconcile-quick-note" class="form-input" maxlength="160" placeholder="Bank balance adjustment" value="${_escHtml(String(quick.note || ''))}"></label></details>
    </div>
    <div class="bank-match-body" id="reconcile-review-body" hidden>
      <p class="bank-match-help">Enter your bank’s <strong>posted ${debt ? 'balance owed' : 'balance'}</strong>, not its available balance. Review the entries below; pending purchases are kept separate.</p>
      <div class="bank-match-fields"><label>Statement date<input type="date" id="reconcile-date" class="form-input" value="${draftDate}" max="${today()}" required></label><label>${debt ? 'Balance owed' : 'Posted balance'} ($)<input type="number" id="reconcile-input" class="form-input" inputmode="decimal" step="0.01" placeholder="0.00" value="${_escHtml(String(draft?.target ?? ''))}" required></label></div>
      ${debt ? '<p class="bank-match-help">A negative balance owed represents a credit on your account.</p>' : ''}
      <div id="reconcile-diff" class="bank-match-summary" aria-live="polite"></div><p id="reconcile-pending" class="bank-match-help"></p>
      <div class="bank-match-list-heading"><h3>Statement entries</h3><span id="reconcile-count"></span></div>
      <input id="reconcile-search" class="form-input" type="search" placeholder="Find an entry" aria-label="Find a statement entry">
      <div class="bank-match-tools"><button type="button" id="reconcile-select">Check all posted</button><button type="button" id="reconcile-clear">Uncheck all posted</button></div>
      <div id="reconcile-entries" class="bank-match-entries"></div>
      <button type="button" id="reconcile-more" class="bank-match-more" hidden>Show more entries</button>
      <button type="button" id="reconcile-add-entry" class="bank-match-more">Add missing transaction</button>
      <details id="reconcile-adjustment" class="bank-match-resolution" hidden><summary>Resolve a remaining difference</summary><p class="bank-match-help">Add missing purchases or income first. If you have checked every posted entry and still need to correct the balance, record a separate adjustment. It changes your account balance, stays in Ledger, and is excluded from weekly spending.</p><p id="reconcile-adjustment-preview" class="bank-match-help"></p><label class="bank-match-help">Reason<input type="text" id="reconcile-adjustment-reason" class="form-input" maxlength="160" placeholder="e.g. Correct opening balance"></label><label class="bank-match-consent"><input type="checkbox" id="reconcile-adjustment-confirm"> Record this adjustment and match my bank</label></details>
      <details class="bank-match-resolution"><summary>Review details</summary><p class="bank-match-help">Opening balance: ${fmt(opening || 0)}${debt ? ' owed' : ''}. Bills and transfers count once. Unchecked entries stay in Ledger and your budget. Your review saves on this device, including when you add a missing transaction.</p><button type="button" id="reconcile-discard" class="bank-match-more">Discard this draft</button></details>
    </div>
    <p id="reconcile-error" role="alert" class="bank-match-error bank-match-shared-error"></p><button type="button" id="reconcile-close-unsaved" class="bank-match-more" hidden>Close without saving draft</button>
    <footer class="bank-match-footer bank-quick-footer" id="reconcile-quick-footer"><p id="reconcile-quick-result">Enter your bank balance.</p><button type="button" id="reconcile-quick-save" class="btn-primary" disabled>Save match</button></footer>
    <footer class="bank-match-footer" id="reconcile-review-footer" hidden><p id="reconcile-result">Enter a balance to compare.</p><button type="button" id="reconcile-save" class="btn-primary" disabled>Save match</button></footer>
  </section>`;
  document.body.appendChild(overlay);
  const input = overlay.querySelector('#reconcile-input'), date = overlay.querySelector('#reconcile-date');
  const search = overlay.querySelector('#reconcile-search'), save = overlay.querySelector('#reconcile-save');
  const error = overlay.querySelector('#reconcile-error');
  const quickInput=overlay.querySelector('#reconcile-quick-input'), quickAsOf=overlay.querySelector('#reconcile-quick-date');
  const quickBasis=overlay.querySelector('#reconcile-quick-basis'), quickNote=overlay.querySelector('#reconcile-quick-note'), quickSave=overlay.querySelector('#reconcile-quick-save');
  const quickConsent = overlay.querySelector('#reconcile-quick-consent');
  let visible = [], filtered = [], limit = 100, completed = false, draftTimer = null, dirty = !!draft;
  function saveDraft() {
    clearTimeout(draftTimer);
    if (completed || !dirty) return true;
    const saved = {mode, asOf:date.value, target:input.value, selected:[...selected].map(i => bankMatchKey(transactions[i])),
      quick:{asOf:quickAsOf.value,target:quickInput.value,balanceBasis:quickBasis.value,note:quickNote.value}, savedAt:new Date().toISOString()};
    try {
      const undo=_ledgerUndo;
      const stillCurrent=undo?.accountId===accountId && undo.stored===localStorage.getItem(accountDataKey(accountId));
      persistBankReviewDraft(accountId,saved);
      if(stillCurrent)refreshLedgerUndoStorage();
      return true;
    }
    catch { error.textContent = 'This draft could not be saved. You can keep reviewing or close without saving it.'; overlay.querySelector('#reconcile-close-unsaved').hidden=false; return false; }
  }
  const queueDraft = () => { if(!dirty)return; clearTimeout(draftTimer); draftTimer = setTimeout(saveDraft,200); };
  const hidden = () => { if(document.visibilityState==='hidden')saveDraft(); };
  const close = () => { if(!saveDraft())return false; window.removeEventListener('pagehide',saveDraft); document.removeEventListener('visibilitychange',hidden); overlay.remove(); releaseFocus(); return true; };
  attachStatementReview(overlay,transactions,debt,resume?.statement,()=>{
    dirty=true;
    if(!close()){completed=true;close();_toast('Ledger updated. Review draft could not be saved.');}
  });
  window.addEventListener('pagehide',saveDraft);
  document.addEventListener('visibilitychange',hidden);
  const releaseFocus = manageModalFocus(overlay, mode === 'quick' ? quickInput : input, close);
  function refreshQuick() {
    const result = bankBalancePreview(transactions, opening || 0, debt, quickAsOf.value, quickInput.value, quickBasis.value);
    const current = result || bankBalancePreview(transactions, opening || 0, debt, quickAsOf.value, 0, quickBasis.value);
    const diagnostics = bankMatchDiagnostics(transactions,opening || 0,debt,quickAsOf.value,quickInput.value,quickBasis.value);
    const summary = diagnostics.summary;
    const valid = !!result && quickAsOf.value <= today();
    const adjusting = valid && result.difference !== 0;
    overlay.querySelector('#reconcile-quick-consent-row').hidden = !adjusting;
    if (!adjusting) quickConsent.checked = false;
    quickSave.disabled = !valid || (adjusting && !quickConsent.checked);
    quickSave.textContent = adjusting ? 'Record adjustment' : 'Save match';
    overlay.querySelector('#reconcile-quick-consent-text').textContent = adjusting
      ? `Add a ${fmt(Math.abs(result.difference))} balance adjustment to Ledger. I have reviewed the difference.` : '';
    const label = debt ? 'App posted balance owed' : quickBasis.value === 'available' ? 'App available balance' : 'App current / posted';
    overlay.querySelector('#reconcile-quick-summary').innerHTML = `<div><span>${label}</span><strong>${current ? fmt(current.current) : '—'}</strong></div><div class="bank-match-difference"><span>${result?.difference === 0 ? 'Balances match' : 'Difference to review'}</span><strong>${result ? (result.difference < 0 ? '−' : result.difference > 0 ? '+' : '')+fmt(Math.abs(result.difference)) : '—'}</strong></div>`;
    overlay.querySelector('#reconcile-quick-summary').classList.toggle('is-matched',valid && result.difference === 0);
    overlay.querySelector('#reconcile-quick-pending').textContent = current?.pending
      ? debt ? `${fmt(current.pendingAmount)} pending charges are excluded from the posted balance owed.`
        : `Current / posted ${fmt(summary.posted)} − pending ${fmt(summary.pendingAmount)} = available ${fmt(summary.available)}. Home shows available.`
      : debt ? 'Compare balance owed. Available credit is a different figure.' : 'No pending purchases recorded through this date. Current and available are equal in the app.';
    const notes = [];
    if (diagnostics.matchingBasis) notes.push(`<p>Your bank amount matches the app’s <strong>${diagnostics.matchingBasis === 'posted' ? 'current / posted' : 'available'}</strong> balance. Check the label in your bank before adjusting.</p><button type="button" class="bank-match-more" data-bank-compare-basis="${diagnostics.matchingBasis}">Compare ${diagnostics.matchingBasis === 'posted' ? 'Current / posted' : 'Available'} instead</button>`);
    if (adjusting && summary.pending) notes.push('<p>Check pending amounts first. Holds and final posted amounts can differ; update the existing purchase when it clears.</p>');
    if (adjusting && diagnostics.duplicateGroups) notes.push(`<p>${diagnostics.duplicateGroups} group${diagnostics.duplicateGroups === 1 ? '' : 's'} of similar entries to review${diagnostics.mixedPending ? '; includes pending and posted copies' : ''}. Similar purchases may be legitimate.</p>`);
    if (adjusting && diagnostics.adjustments) notes.push(`<p>${diagnostics.adjustments} previous bank adjustment${diagnostics.adjustments === 1 ? ' is' : 's are'} already included. Adding a missing purchase after correcting its balance can count the same money twice.</p>`);
    if (summary.invalid) notes.push(`<p>${summary.invalid} invalid balance or Ledger value${summary.invalid === 1 ? ' needs' : 's need'} review before matching.</p>`);
    if (quickAsOf.value <= today()) notes.push(bankInvestigation(transactions,state.reconciliation,quickAsOf.value,result,quickBasis.value,debt));
    overlay.querySelector('#reconcile-quick-explanation').innerHTML = notes.join('');
    const rows = [[debt ? 'Opening amount owed' : 'Opening balance',summary.opening],['Recorded income',summary.income],['Posted expenses',summary.postedExpense],['Current / posted',summary.posted],['Pending purchases',summary.pendingAmount],[debt ? 'Including pending charges' : 'Available balance',summary.available]];
    overlay.querySelector('#reconcile-quick-breakdown').innerHTML = `<dl class="bank-balance-breakdown">${rows.map(([name,value])=>`<div><dt>${name}</dt><dd>${fmt(value)}</dd></div>`).join('')}</dl>${summary.future ? `<p class="bank-match-help">${summary.future} future-dated entr${summary.future === 1 ? 'y is' : 'ies are'} excluded from this balance.</p>` : ''}${quickAsOf.value !== today() ? '<p class="bank-match-help">Older dates use the pending statuses currently recorded in the app.</p>' : ''}`;
    overlay.querySelector('#reconcile-quick-result').textContent = !bankMatchDate(quickAsOf.value) || quickAsOf.value > today()
      ? 'Choose today or an earlier date.' : !current ? 'Review the opening balance and invalid Ledger dates or amounts first.' : !result ? (quickInput.value.trim() ? 'Enter a valid amount, such as 1,234.56.' : 'Enter your bank balance.')
      : result.difference === 0 ? `Matches this balance type. ${quickBasis.value === 'posted' && summary.pending && !debt ? 'Home is lower by recorded pending purchases.' : 'Your transactions stay unchanged.'}`
      : !quickConsent.checked ? 'Review the difference above. A balance adjustment is optional and changes your Ledger.'
      : `Records a ${fmt(Math.abs(result.difference))} ${((result.difference > 0) !== debt) ? 'income' : 'expense'} adjustment. ${debt ? 'Posted balance owed' : 'App '+quickBasis.value+' balance'} becomes ${fmt(result.bank)}${quickAsOf.value === today() ? '' : ' as of '+quickAsOf.value}. Excluded from weekly spending.`;
    queueDraft();
  }
  function setMode(next, focus = true) {
    mode = next;
    for (const key of ['quick','review']) {
      overlay.querySelector('#reconcile-'+key+'-body').hidden = key !== mode;
      overlay.querySelector('#reconcile-'+key+'-footer').hidden = key !== mode;
      overlay.querySelector(`[data-bank-mode="${key}"]`).setAttribute('aria-pressed',String(key===mode));
    }
    if (focus) (mode === 'quick' ? quickInput : input).focus({preventScroll:true});
    queueDraft();
  }
  overlay.querySelectorAll('[data-bank-mode]').forEach(button=>button.addEventListener('click',()=>{dirty=true;setMode(button.dataset.bankMode);}));
  for (const field of [quickInput,quickAsOf,quickBasis]) field.addEventListener('input',()=>{dirty=true;quickConsent.checked=false;refreshQuick();});
  quickBasis.addEventListener('change',()=>{dirty=true;quickConsent.checked=false;refreshQuick();});
  quickNote.addEventListener('input',()=>{dirty=true;refreshQuick();});
  quickConsent.addEventListener('change',refreshQuick);
  overlay.querySelector('#reconcile-quick-explanation').addEventListener('click',event=>{
    const button=event.target.closest('[data-bank-compare-basis]');
    if (!button) return;
    quickBasis.value=button.dataset.bankCompareBasis;dirty=true;quickConsent.checked=false;refreshQuick();
  });
  overlay.querySelector('#reconcile-pending-review')?.addEventListener('click',()=>{
    if(close())pendingCenter();
  });
  overlay.querySelector('#reconcile-quick-ledger').addEventListener('click',()=>{
    dirty=true;if(!close())return;
    ledgerStatusFilter='all';ledgerFilter='';ledgerCatFilter='';ledgerTypeFilter='all';ledgerAllAccounts=false;ledgerDateFrom='';ledgerDateTo='';ledgerView='transactions';showTab('ledger');
  });
  quickInput.addEventListener('keydown',event=>{if(event.key==='Enter'&&!event.isComposing){event.preventDefault();if(!quickSave.disabled)quickSave.click();}});
  quickSave.addEventListener('click',()=>{
    const result=bankBalancePreview(transactions,opening||0,debt,quickAsOf.value,quickInput.value,quickBasis.value);
    if (!result || quickSave.disabled || (result.difference !== 0 && !quickConsent.checked)) return;
    quickSave.disabled=true;
    try { saveBankMatch({accountId,transactions,opening,asOf:quickAsOf.value,target:result.bank,selected:result.selected,expectedStorage,
      balanceBasis:quickBasis.value,adjustmentReason:result.difference!==0 ? quickNote.value.trim() || 'Bank balance adjustment' : null}); }
    catch(e){error.textContent=e.message;refreshQuick();return;}
    completed=true;clearTimeout(draftTimer);close();render();_toast(result.difference===0 ? '✓ Bank match saved.' : '✓ Balance updated. Adjustment recorded in Ledger.');
  });
  function refreshSummary() {
    const result = bankMatchSummary(transactions, opening || 0, debt, date.value, input.value, selected);
    const comparison = result || bankMatchSummary(transactions, opening || 0, debt, date.value, 0, selected);
    const valid = !!result && date.value <= today();
    const canAdjust = valid && result.difference !== 0 && result.unchecked === 0;
    const consent = overlay.querySelector('#reconcile-adjustment-confirm');
    const reason = overlay.querySelector('#reconcile-adjustment-reason');
    overlay.querySelector('#reconcile-adjustment').hidden = !canAdjust;
    if (!canAdjust) consent.checked = false;
    const adjusting = canAdjust && consent.checked && !!reason.value.trim();
    save.disabled = !valid || (result.difference !== 0 && !adjusting);
    save.textContent = adjusting ? 'Add adjustment & match' : result?.unchecked ? 'Save review' : 'Save match';
    queueDraft();
    const rows = bankMatchRows(transactions, date.value), checked = rows.filter(row => selected.has(row.index)).length;
    overlay.querySelector('#reconcile-count').textContent = `${checked} of ${rows.length} checked`;
    overlay.querySelector('#reconcile-diff').innerHTML = `<div><span>Reviewed balance${debt ? ' owed' : ''}</span><strong>${comparison ? fmt(comparison.cleared) : '—'}</strong></div><div><span>Bank balance${debt ? ' owed' : ''}</span><strong>${result ? fmt(Number(input.value)) : '—'}</strong></div><div class="bank-match-difference"><span>${result?.difference === 0 ? 'Balances match' : 'Remaining difference'}</span><strong>${result ? fmt(Math.abs(result.difference)) : '—'}</strong></div>`;
    const pending = transactions.filter(t => bankMatchDate(t.date) && t.date <= date.value && isPendingPurchase(t));
    const pendingTotal = pending.reduce((sum,t) => sum + (bankMatchCents(t.amount) || 0),0) / 100;
    overlay.querySelector('#reconcile-pending').textContent = pending.length
      ? `${pending.length} pending · ${fmt(pendingTotal)} reserved in your budget, excluded from this posted balance.`
      : 'Posted entries only. No pending purchases on this date.';
    overlay.querySelector('#reconcile-adjustment-preview').textContent = canAdjust
      ? `This adds a ${fmt(Math.abs(result.difference))} ${((result.difference > 0) !== debt) ? 'income' : 'expense'} adjustment dated ${date.value}. Your posted ${debt ? 'balance owed' : 'balance'} becomes ${fmt(Number(input.value))}.`
      : '';
    const message = !bankMatchDate(date.value) || date.value > today() ? 'Choose today or an earlier statement date.'
      : !result ? (input.value === '' ? 'Enter your posted bank balance.' : 'Check your balance and any invalid Ledger entries.')
      : result.difference === 0 ? `${result.unchecked ? 'Checked entries match; unchecked entries still affect the app balance' : 'Balances match'} · ${result.unchecked} unchecked${result.future ? ` · ${result.future} later entries excluded` : ''}`
      : `Bank is ${fmt(Math.abs(result.difference))} ${result.difference > 0 ? (debt ? 'more owed' : 'higher') : (debt ? 'less owed' : 'lower')}.${result.unchecked ? ` Review ${result.unchecked} unchecked ${result.unchecked === 1 ? 'entry' : 'entries'}.` : ' Add missing entries or review the difference below.'}`;
    overlay.querySelector('#reconcile-result').textContent = message;
    overlay.querySelector('#reconcile-diff').classList.toggle('is-matched', valid && result.difference === 0);
  }
  function refreshEntries() {
    const rows = bankMatchRows(transactions, date.value), duplicates = new Map();
    rows.forEach(row => { const key = bankMatchKey(row.transaction, true); duplicates.set(key, (duplicates.get(key) || 0) + 1); });
    const query = search.value.trim().toLowerCase();
    filtered = rows.filter(({ transaction: t }) => `${t.description || ''} ${t.category || ''} ${t.amount} ${t.date}`.toLowerCase().includes(query)).sort((a,b) => b.transaction.date.localeCompare(a.transaction.date) || b.index-a.index);
    visible = filtered.slice(0, limit);
    overlay.querySelector('#reconcile-select').textContent = query ? `Check results (${filtered.length})` : `Check all posted (${filtered.length})`;
    overlay.querySelector('#reconcile-clear').textContent = query ? 'Uncheck results' : 'Uncheck all posted';
    overlay.querySelector('#reconcile-more').hidden = filtered.length <= limit;
    overlay.querySelector('#reconcile-more').textContent = `Show more entries (${visible.length} of ${filtered.length})`;
    overlay.querySelector('#reconcile-entries').innerHTML = visible.length ? visible.map(({ transaction: t, index }) => `<label class="bank-match-row"><input type="checkbox" data-bank-index="${index}"${selected.has(index) ? ' checked' : ''}><span class="bank-match-description"><strong>${_escHtml(t.description || t.category || 'Transaction')}</strong><small>${_escHtml(t.date)} · ${_escHtml(t.category || 'Other')}${duplicates.get(bankMatchKey(t, true)) > 1 ? '<span class="bank-match-duplicate">Possible duplicate — review both</span>' : ''}</small></span><span class="bank-match-amount">${t.type === 'income' ? '+' : '−'}${fmt(t.amount)}</span></label>`).join('') : '<p class="bank-match-help">No entries for this date or search.</p>';
    refreshSummary();
  }
  overlay.querySelector('#reconcile-adjustment-confirm').addEventListener('change', refreshSummary);
  overlay.querySelector('#reconcile-adjustment-reason').addEventListener('input', refreshSummary);
  input.addEventListener('input', () => { dirty=true; overlay.querySelector('#reconcile-adjustment-confirm').checked=false; refreshSummary(); });
  date.addEventListener('input', () => { dirty=true; overlay.querySelector('#reconcile-adjustment-confirm').checked=false; limit = 100; refreshEntries(); });
  search.addEventListener('input', () => { limit = 100; refreshEntries(); });
  overlay.querySelector('#reconcile-more').addEventListener('click', () => { limit += 100; refreshEntries(); });
  overlay.querySelector('#reconcile-entries').addEventListener('change', event => {
    const index = Number(event.target.dataset.bankIndex);
    if (!Number.isInteger(index) || !event.target.matches('[data-bank-index]')) return;
    dirty=true;
    if (event.target.checked) selected.add(index); else selected.delete(index);
    refreshSummary();
  });
  overlay.querySelector('#reconcile-select').addEventListener('click', () => { dirty=true; filtered.forEach(row => selected.add(row.index)); refreshEntries(); });
  overlay.querySelector('#reconcile-clear').addEventListener('click', () => { dirty=true; filtered.forEach(row => selected.delete(row.index)); refreshEntries(); });
  overlay.querySelector('#reconcile-add-entry').addEventListener('click', () => {
    dirty=true; if(!close())return; _returnToBankReview = {accountId, date:date.value}; showTab('add');
  });
  overlay.querySelector('#reconcile-discard').addEventListener('click', () => {
    completed = true; clearTimeout(draftTimer);
    try { const key=accountDataKey(accountId), data=JSON.parse(localStorage.getItem(key)||'{}'); delete data.reconciliationDraft; localStorage.setItem(key,JSON.stringify(data)); state.reconciliationDraft=null; }
    catch { completed=false; error.textContent='The draft could not be cleared. Try again.'; return; }
    close(); render();
  });
  overlay.querySelector('#reconcile-close-unsaved').addEventListener('click',()=>{completed=true;clearTimeout(draftTimer);close();});
  overlay.querySelector('#reconcile-cancel').addEventListener('click', close);
  overlay.addEventListener('click', event => { if (event.target === overlay) close(); });
  save.addEventListener('click', () => {
    save.disabled = true;
    const adjusting = overlay.querySelector('#reconcile-adjustment-confirm').checked;
    try { saveBankMatch({ accountId, transactions, opening, asOf: date.value, target: input.value, selected, expectedStorage,
      adjustmentReason:adjusting ? overlay.querySelector('#reconcile-adjustment-reason').value : null }); }
    catch (e) { error.textContent = e.message; refreshSummary(); return; }
    completed = true; clearTimeout(draftTimer); close(); render(); _toast(adjusting ? '✓ Adjustment recorded and bank matched.' : state.reconciliation?.reviewOnly ? '✓ Review saved. Unchecked entries still affect your balance.' : '✓ Bank match saved. Your transactions are unchanged.');
  });
  refreshEntries(); refreshQuick(); setMode(mode,false);
}

// ── sounds toggle ──────────────────────────────────────────────────────────
function initSoundsToggle() {
  const btn = document.getElementById('sounds-toggle');
  if (!btn) return;
  btn.innerHTML = localStorage.getItem('sounds') === 'off' ? ICONS.bellOff : ICONS.bell;
  btn.onclick = () => {
    const off = localStorage.getItem('sounds') === 'off';
    localStorage.setItem('sounds', off ? 'on' : 'off');
    btn.innerHTML = off ? ICONS.bell : ICONS.bellOff;
  };
}

// ── health score ───────────────────────────────────────────────────────────
function calcHealthScore() {
  const m = localMonthKey();
  const { income, expense } = recordedCashflow(state.transactions, m + '-01', today());

  // ── Savings Rate (50 pts) ──────────────────────────────────────
  let savingsScore, savingsLabel;
  if (income <= 0) {
    savingsScore = 25; savingsLabel = 'No income recorded yet';
  } else {
    const rate = (income - expense) / income;
    const pct  = (rate * 100).toFixed(0);
    if      (rate >= 0.30) { savingsScore = 50; savingsLabel = `Recorded surplus: ${pct}% of income — excellent`; }
    else if (rate >= 0.20) { savingsScore = 40; savingsLabel = `Recorded surplus: ${pct}% of income — great`; }
    else if (rate >= 0.10) { savingsScore = 28; savingsLabel = `Recorded surplus: ${pct}% of income — good, aim for 20%+`; }
    else if (rate >= 0.01) { savingsScore = 15; savingsLabel = `Recorded surplus: ${pct}% — aim for 10%+`; }
    else if (rate >= -0.05){ savingsScore = 5;  savingsLabel = 'Nearly breaking even'; }
    else                   { savingsScore = 0;  savingsLabel = 'Spending more than earning'; }
  }

  // ── Balance Health (25 pts) ────────────────────────────────────
  let balanceScore, balanceLabel;
  {
    let allIncome = 0, allExpense = 0;
    for (const acctId of [currentAccountId]) {
      const d = JSON.parse(localStorage.getItem(accountDataKey(acctId)) || '{}');
      const txns = d.transactions || [];
      for (const t of txns) {
        if (t.type === 'income') allIncome += t.amount;
        else allExpense += t.amount;
      }
    }
    const balance = (state.startingBalance || 0) + allIncome - allExpense;
    if (income <= 0) {
      balanceScore = 12; balanceLabel = 'No income to compare buffer against';
    } else {
      const ratio = balance / income;
      const rx    = ratio.toFixed(1);
      if      (ratio >= 3)   { balanceScore = 25; balanceLabel = `Strong buffer — ${rx}× monthly income`; }
      else if (ratio >= 1)   { balanceScore = 18; balanceLabel = `Healthy buffer — ${rx}× monthly income`; }
      else if (ratio >= 0.5) { balanceScore = 12; balanceLabel = 'Thin buffer — aim for 1 month of income'; }
      else if (balance > 0)  { balanceScore = 6;  balanceLabel = 'Positive balance but low buffer'; }
      else                   { balanceScore = 0;  balanceLabel = 'Balance is negative'; }
    }
  }

  // ── Bills (25 pts) ─────────────────────────────────────────────
  const billHealth = calculateBillHealth(state.bills, m);
  const billScore = billHealth.score, billLabel = billHealth.label;

  const total = Math.min(savingsScore + balanceScore + billScore, 100);
  let grade, color;
  if      (total >= 90) { grade = 'A+'; color = 'var(--success)'; }
  else if (total >= 80) { grade = 'A';  color = 'var(--success)'; }
  else if (total >= 70) { grade = 'B';  color = '#8dcb4e'; }
  else if (total >= 55) { grade = 'C';  color = 'var(--warn)'; }
  else if (total >= 40) { grade = 'D';  color = 'var(--accent2)'; }
  else                  { grade = 'F';  color = 'var(--danger)'; }

  return { total, grade, color, savingsScore, balanceScore, billScore,
           savingsLabel, balanceLabel, billLabel };
}

// ── tabs ───────────────────────────────────────────────────────────────────
let currentTab = 'dashboard';
let dashMonth = localMonthKey();
let _latestDashboardLimitMath = null;
let debtSubTab = 'credit'; // 'credit' | 'loan'
let _pendingAccountExpand = null; // account id to auto-expand when Accounts tab renders
let _quickAddType = null;         // pre-select expense/income when navigating from Quick Add tile
let _quickAddCategory = null;     // optionally pre-select a category from a dashboard action
let debtCalcMode = 'snowball'; // 'snowball' | 'avalanche'
let debtMonthlyPay = '';
let showingAccountPicker = false;
let _pageTransition = 'fade'; // 'fade' | 'slide-left' | 'slide-right'
let _slideCleanupTimer  = null;  // tracks in-flight slide animation cleanup
let _slidePendingHTML  = null;  // newHTML of the currently-animating slide (used to recover on rapid re-nav)
// ── back-navigation stack ──────────────────────────────────────────────────
let _navStack = [];        // [{tab, picker, accountId}]
let _navigatingBack = false;
function _navPush() {
  if (_navigatingBack) return;
  _navStack.push({ tab: currentTab, picker: showingAccountPicker, accountId: currentAccountId });
  history.pushState({ dawgNav: true }, '');
}
// Logical order for slide direction — dashboard is the centre point.
// Tabs to its LEFT slide left-to-right when selected from dashboard (content comes from left = "move right").
// Tabs to its RIGHT slide right-to-left when selected from dashboard (content comes from right = "move left").
// Only these tabs get directional slides; hamburger-only pages fade.
const NAV_TABS = ['dashboard','add','ledger','weekly','bills','debt','goals','import','budgets','retirement','insights','settings'];
let selectedLedgerIdx = null;
let ledgerFilter = '';
let ledgerSort = 'date-desc';
let ledgerTypeFilter = 'all';
let ledgerStatusFilter = 'all';
let ledgerView = 'transactions';   // 'transactions' (non-bill) | 'bills'
let billsMonth = localMonthKey();   // YYYY-MM shown on the Bills page
let _billDetailOpen = null;          // UI-only: selected account/month/bill disclosure
let _haloRuntime = null;            // Shared presentation only; never stores financial state
const _haloReveals = new WeakMap();
let ledgerCatFilter = '';
let ledgerDateFrom = '';
let ledgerDateTo = '';
let _ledgerShowAll = false;          // when true, render the full filtered list (past the cap)
const LEDGER_CAP = 300;              // max rows put in the DOM at once before a "Show all" button
let ledgerFiltersOpen = false;
let ledgerToolsOpen = false;
let ledgerAllAccounts = false;       // when true, the ledger searches across every account (read-only)
let _ledgerSelectMode = false;       // multi-select mode in the transactions ledger
let _ledgerSelected = new Set();     // real indices (_i) into state.transactions
let _insightTimer = null;
let _overviewSparkCleanup = null;
let _dawgSparkGlobal = null; // module-level ref so tab switches can destroy it
let _splitRows    = []; // [{cat, amount}] for split-transaction mode

function showAccountEdit(acctId) {
  _pendingAccountExpand = acctId;
  showTab('accounts');
}

function showTab(key) {
  // Weekly Planner is not applicable to debt accounts — send them to the Debt view instead.
  if (key === 'weekly' && _isDebtAcct(_currentAcct())) key = 'debt';
  _navPush();
  if (currentTab === 'ledger' && key !== 'ledger') {
    ledgerFilter = ''; ledgerSort = 'date-desc'; ledgerTypeFilter = 'all'; ledgerStatusFilter = 'all';
    ledgerCatFilter = ''; ledgerDateFrom = ''; ledgerDateTo = ''; ledgerView = 'transactions';
  }
  if (currentTab === 'bills' && key !== 'bills') billsMonth = localMonthKey();
  if (_insightTimer) { clearInterval(_insightTimer); _insightTimer = null; }
  if (_dawgSparkGlobal) { _dawgSparkGlobal.destroy(); _dawgSparkGlobal = null; }
  // Re-apply the active theme if leaving the about page (about used to reset it; no longer needed)
  const activeTheme = (loadSettings().theme) || 'dark';
  if (currentTab === 'about' && key !== 'about') {
    applyTheme(activeTheme);
  }
  // Always keep dawg-mode (universal layout)
  document.getElementById('app')?.classList.add('dawg-mode');
  // Dashboard always zooms in; slide between other nav tabs; hamburger pages fade
  // In DAWG mode the visual order is: [slot0] [slot1] [🐕 dashboard] [slot2] [slot3]
  // so we derive direction from visual position rather than NAV_TABS order.
  if (key === 'dashboard') {
    _pageTransition = 'zoom-in';
  } else if (document.getElementById('app')?.classList.contains('dawg-mode')) {
    const layout = loadNavLayout(); // [slot0, slot1, slot2, slot3]
    // visual positions: slot0→0, slot1→1, dashboard→2, slot2→3, slot3→4, unlisted→-1
    const visPos = (k) => {
      if (k === 'dashboard') return 2;
      const li = layout.indexOf(k);
      return li === 0 ? 0 : li === 1 ? 1 : li === 2 ? 3 : li === 3 ? 4 : -1;
    };
    const fv = visPos(currentTab);
    const tv = visPos(key);
    if (fv !== -1 && tv !== -1 && fv !== tv) {
      _pageTransition = tv > fv ? 'slide-right' : 'slide-left';
    } else {
      _pageTransition = 'fade';
    }
  } else {
    const fromIdx = NAV_TABS.indexOf(currentTab);
    const toIdx   = NAV_TABS.indexOf(key);
    const bothInNav = fromIdx !== -1 && toIdx !== -1;
    _pageTransition = (bothInNav && fromIdx !== toIdx)
      ? (toIdx > fromIdx ? 'slide-right' : 'slide-left')
      : 'fade';
  }
  currentTab = key;
  document.querySelectorAll('.nav-btn').forEach(b =>
    b.classList.toggle('active', b.dataset.tab === key));
  document.querySelectorAll('.dawg-nav-btn[data-tab]').forEach(b =>
    b.classList.toggle('dawg-nav-active', b.dataset.tab === key));
  if (!['dashboard','ledger','weekly'].includes(key)) _screenFlash();
  render();
}

// ── chart ──────────────────────────────────────────────────────────────────
let spendingChart = null;
let _insightsChart = null;
let _insTrend = { labels: [], data: [] };   // 6-month expense trend, set by renderInsights()
let _avgExcludeOpen = false;                 // is the average-spending "Adjust" panel expanded?
let _insRangeOpen   = false;                 // is the Insights custom-range summary expanded?

function showCatModal(cat) {
  const m = dashMonth;
  const txns = state.transactions
    .filter(t => t.type === 'expense' && t.category === cat && t.date.startsWith(m))
    .sort((a, b) => b.date.localeCompare(a.date));
  const total = txns.reduce((s, t) => s + t.amount, 0);
  const _catCol = catColor(cat);
  const rowsHtml = txns.length
    ? txns.map(t => `<div class="cat-modal-row"><span class="cat-modal-date">${t.date.slice(5)}</span><span class="cat-modal-desc">${_escHtml(t.description)}</span><span class="cat-modal-amt">-${fmt(t.amount)}</span></div>`).join('')
    : '<p style="color:var(--muted);font-size:.85rem;text-align:center;padding:12px">No transactions</p>';

  let overlay = document.getElementById('cat-modal-overlay');
  if (overlay) overlay.remove();
  overlay = document.createElement('div');
  overlay.id = 'cat-modal-overlay';
  overlay.className = 'cat-modal-overlay';
  overlay.innerHTML = `
    <div class="cat-modal-card">
      <div class="cat-modal-header">
        <span class="cat-dot" style="background:${_catCol}"></span>
        <span class="cat-modal-title">${cat}</span>
        <span class="cat-modal-total" style="color:var(--danger)">-${fmt(total)}</span>
        <button class="cat-modal-close" id="cat-modal-close">✕</button>
      </div>
      <div class="cat-modal-rows">${rowsHtml}</div>
    </div>`;
  document.body.appendChild(overlay);
  document.getElementById('cat-modal-close')?.addEventListener('click', () => overlay.remove());
  overlay.addEventListener('click', e => { if (e.target === overlay) overlay.remove(); });
}


function getMonthCatData(monthStr) {
  const m = monthStr || localMonthKey();
  const { bycat } = monthTotals(m);
  const entries = Object.entries(bycat).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  return {
    labels: entries.map(([c]) => c),
    data:   entries.map(([, v]) => v),
    colors: entries.map(([c]) => catColor(c, '#9896a4')),
  };
}

// Per-category expense totals between two YYYY-MM-DD dates (inclusive). Skips
// internal transfers; returns categories sorted high→low plus a grand total,
// income in the same window, and the transaction count. Used by the custom
// date-range summary on the Insights page.
function rangeCategoryTotals(start, end) {
  // tolerate inputs given in either order
  if (start && end && start > end) { const t = start; start = end; end = t; }
  const bycat = {}, bycatN = {};
  let total = 0, income = 0, count = 0;
  for (const t of (state.transactions || [])) {
    if (t._xfer || (t.category === 'Adjustment' && t.excludeFromBudget)) continue;
    if (!t.date) continue;
    if (start && t.date < start) continue;
    if (end && t.date > end) continue;
    const amt = Number(t.amount) || 0;
    if (t.type === 'income') { income += amt; continue; }
    if (t.type !== 'expense') continue;
    if (t.category === 'Transfer' || t.category === 'Payment') continue;
    const cat = t.category || 'Other';
    bycat[cat] = (bycat[cat] || 0) + amt;
    bycatN[cat] = (bycatN[cat] || 0) + 1;
    total += amt; count++;
  }
  const cats = Object.entries(bycat)
    .filter(([, v]) => v > 0)
    .map(([name, amt]) => ({ name, amt, count: bycatN[name] || 0, color: catColor(name, '#9896a4') }))
    .sort((a, b) => b.amt - a.amt);
  return { cats, total, income, count, start, end };
}

// End-of-month YYYY-MM-DD for a YYYY-MM key (handles 28/29/30/31).
function _monthEndDate(mKey) {
  const [y, m] = mKey.split('-').map(Number);
  const last = new Date(y, m, 0).getDate();
  return `${mKey}-${String(last).padStart(2, '0')}`;
}

// Inner markup for the Insights date-range summary results — recomputed on
// every "Run summary" tap, so it lives in its own function.
function _rangeSummaryHTML(start, end) {
  const { cats, total, income, count } = rangeCategoryTotals(start, end);
  if (!count) return '<p class="code-hint" style="margin:6px 0 0">No expenses recorded in this range.</p>';
  const max = Math.max(...cats.map(c => c.amt), 1);
  const rows = cats.map(c => `
    <div class="ins-cat">
      <div class="ins-cat-top">
        <span><span class="cat-dot" style="background:${c.color}"></span>${_escHtml(c.name)}</span>
        <span>${fmt(c.amt)} <span style="color:var(--muted);font-size:.7rem">${(c.amt / total * 100).toFixed(0)}%</span></span>
      </div>
      <div class="ins-bar-bg"><div class="ins-bar-fill" style="width:${(c.amt / max * 100).toFixed(1)}%;background:${c.color}"></div></div>
    </div>`).join('');
  return `
    <div class="ins-row ins-row-net" style="margin:10px 0 4px"><span>Total spent</span><span style="color:var(--danger);font-weight:700">${fmt(total)}</span></div>
    <p class="code-hint" style="margin:0 0 10px">${count} transaction${count === 1 ? '' : 's'} across ${cats.length} categor${cats.length === 1 ? 'y' : 'ies'}${income > 0 ? ` · ${fmt(income)} income` : ''}</p>
    ${rows}`;
}

function attachDashboard() {
  // Debt dashboard quick-add — must be wired before any early-return guards
  const debtQuickAdd = document.getElementById('debt-dash-quick-add');
  if (debtQuickAdd) {
    debtQuickAdd.addEventListener('click', () => showTab('add'));
  }

  // Starting balance (first-run card) — also before early-return
  const sbSave = document.getElementById('starting-bal-save');
  if (sbSave) {
    sbSave.addEventListener('click', async () => {
      const val = parseFloat(document.getElementById('starting-bal-input')?.value);
      if (isNaN(val)) return;
      state.startingBalance = val;
      _save();
      const st = document.getElementById('starting-bal-status');
      if (st) { st.textContent = '✓ Balance set!'; }
      setTimeout(() => render(), 800);
    });
  }

  const chartEl = document.getElementById('spending-chart');
  if (!chartEl) return;
  if (spendingChart) { spendingChart.destroy(); spendingChart = null; }

  // Read current theme colors so charts adapt to any theme (dark, light, ocean, etc.)
  const cs        = getComputedStyle(document.documentElement);
  const textColor = cs.getPropertyValue('--text').trim()   || '#e8e6f0';
  const mutedColor= cs.getPropertyValue('--muted').trim()  || '#b0aec8';
  const gridColor = cs.getPropertyValue('--border').trim() || '#2e2e40';
  const bgColor   = cs.getPropertyValue('--bg').trim()     || '#0f0f14';

  if (dashChartMode === 'bar') {
    const { labels, data, colors } = getMonthCatData(dashMonth);
    if (!data.length) {
      const wrap = chartEl.closest('.chart-wrap');
      if (wrap) wrap.innerHTML = '<p class="empty-msg" style="padding:40px 0;text-align:center">No spending this month yet.</p>';
    } else {
      _withChart(() => { if (!document.body.contains(chartEl) || !chartEl.getContext || !chartEl.getContext('2d')) return; Chart.getChart(chartEl)?.destroy(); spendingChart = new Chart(chartEl, {
        type: 'bar',
        data: {
          labels,
          datasets: [{
            label: 'Spent',
            data,
            backgroundColor: colors,
            borderRadius: 6,
            borderSkipped: false,
          }],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          onClick: (event, elements) => {
            if (!elements.length) return;
            const cat = labels[elements[0].index];
            showCatModal(cat);
          },
          plugins: {
            legend: { display: false },
            tooltip: {
              callbacks: { label: ctx => ` ${fmt(ctx.raw)}` },
            },
          },
          scales: {
            x: { ticks: { color: mutedColor, font: { size: 11 } }, grid: { color: 'transparent' } },
            y: { ticks: { color: mutedColor, font: { size: 11 }, callback: v => '$' + v }, grid: { color: gridColor } },
          },
        },
      }); });
    }
  } else {
    const { labels, data, colors } = getMonthCatData(dashMonth);
    if (!data.length) {
      const wrap = chartEl.closest('.chart-wrap');
      if (wrap) wrap.innerHTML = '<p class="empty-msg" style="padding:40px 0;text-align:center">No spending this month yet.</p>';
    } else {
      const total = data.reduce((s, v) => s + v, 0);
      _withChart(() => { if (!document.body.contains(chartEl) || !chartEl.getContext || !chartEl.getContext('2d')) return; Chart.getChart(chartEl)?.destroy(); spendingChart = new Chart(chartEl, {
        type: 'pie',
        data: {
          labels,
          datasets: [{ data, backgroundColor: colors, borderColor: bgColor, borderWidth: 1 }],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          onClick: (event, elements) => {
            if (!elements.length) return;
            const cat = labels[elements[0].index];
            showCatModal(cat);
          },
          plugins: {
            legend: {
              position: 'right',
              align: 'center',
              labels: {
                color: textColor,
                font: { size: 12, family: 'Plus Jakarta Sans' },
                boxWidth: 13,
                padding: 10,
                generateLabels: (chart) => {
                  const ds = chart.data.datasets[0];
                  return chart.data.labels.map((lbl, i) => ({
                    text: `${lbl}  ${fmt(ds.data[i])}  (${((ds.data[i]/total)*100).toFixed(0)}%)`,
                    fillStyle: ds.backgroundColor[i],
                    strokeStyle: 'transparent',
                    fontColor: textColor,
                    lineWidth: 0,
                    hidden: false,
                    index: i,
                  }));
                },
              },
            },
            tooltip: {
              callbacks: {
                label: ctx => ` ${ctx.label}: ${fmt(ctx.raw)}  (${((ctx.raw/total)*100).toFixed(1)}%)`,
              },
            },
          },
        },
      }); });
    }
  }

  // Month navigator handlers
  document.getElementById('dash-month-prev')?.addEventListener('click', () => {
    const yr = parseInt(dashMonth.slice(0,4)), mo = parseInt(dashMonth.slice(5,7)) - 1;
    const d = new Date(yr, mo - 1, 1);
    dashMonth = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2,'0');
    render();
  });
  document.getElementById('dash-month-next')?.addEventListener('click', () => {
    const now = localMonthKey();
    if (dashMonth >= now) return;
    const yr = parseInt(dashMonth.slice(0,4)), mo = parseInt(dashMonth.slice(5,7)) - 1;
    const d = new Date(yr, mo + 1, 1);
    dashMonth = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2,'0');
    render();
  });

  // Use onclick to prevent duplicate handlers accumulating across re-renders
  const toggleBtn = document.getElementById('chart-toggle-btn');
  if (toggleBtn) {
    toggleBtn.onclick = () => {
      dashChartMode = dashChartMode === 'bar' ? 'pie' : 'bar';
      if (spendingChart) { spendingChart.destroy(); spendingChart = null; }
      // Always rebuild a fresh canvas to avoid Chart.js state issues
      const wrap = document.querySelector('.chart-wrap');
      if (wrap) wrap.innerHTML = '<canvas id="spending-chart"></canvas>';
      const btn = document.getElementById('chart-toggle-btn');
      if (btn) btn.textContent = dashChartMode === 'bar' ? '🥧 Pie' : '📊 Bar';
      const titleEl = document.querySelector('.chart-section-title');
      if (titleEl) titleEl.textContent = 'This Month by Category';
      attachDashboard();
    };
  }

  // Rotating insights card
  const rotator = document.getElementById('insight-rotator');
  if (rotator) {
    try {
      const allInsights = JSON.parse(rotator.dataset.insights || '[]');
      if (allInsights.length > 1) {
        let insightIdx = 0;
        if (_insightTimer) clearInterval(_insightTimer);
        _insightTimer = setInterval(() => {
          insightIdx = (insightIdx + 1) % allInsights.length;
          const textEl  = document.getElementById('insight-text');
          const dots    = rotator.querySelectorAll('.insight-dot');
          if (textEl) {
            textEl.style.transition = 'opacity .15s, transform .15s';
            textEl.style.opacity = '0';
            textEl.style.transform = 'translateY(-8px)';
            setTimeout(() => {
              textEl.textContent = allInsights[insightIdx];
              textEl.style.transition = 'none';
              textEl.style.transform = 'translateY(10px)';
              textEl.style.filter = 'drop-shadow(-4px 0 0 var(--accent)) drop-shadow(4px 0 0 rgba(255,60,120,.7)) brightness(1.4)';
              // force reflow
              void textEl.offsetHeight;
              textEl.style.transition = 'opacity .2s, transform .2s, filter .15s';
              textEl.style.opacity = '1';
              textEl.style.transform = 'translateY(0)';
              textEl.style.filter = 'none';
            }, 160);
          }
          dots.forEach((d, i) => d.classList.toggle('active', i === insightIdx));
        }, 4000);
      }
    } catch(e) {}
  }
}

// ── milestones ─────────────────────────────────────────────────────────────
function checkMilestones(prevBal, newBal) {
  if (prevBal < 0 && newBal >= 0) { haptic([40, 80, 40, 80, 80]); setTimeout(showBalanceMilestone, 500); }
}

function getWeekNumber(d) {
  const jan1 = new Date(d.getFullYear(), 0, 1);
  return Math.ceil(((d - jan1) / 86400000 + jan1.getDay() + 1) / 7);
}

function checkWeekMilestone() {
  const perWeek = parseFloat(state.weekly_plan?.per_week || 0);
  if (!perWeek) return;
  const today = new Date();
  if (today.getDay() !== 0) return;
  const mon = new Date(today); mon.setDate(today.getDate() - 6);
  const monStr   = localDateStr(mon);
  const todayStr = localDateStr(today);
  const weekSpent = discretionarySpend(state.transactions
    .filter(t => t.date >= monStr && t.date <= todayStr));
  const isoWeek = today.getFullYear() + '-W' + String(getWeekNumber(today)).padStart(2, '0');
  if (weekSpent < perWeek && localStorage.getItem('last_week_celebrated') !== isoWeek) {
    localStorage.setItem('last_week_celebrated', isoWeek);
    setTimeout(showWeekWin, 500);
  }
}

function appendAccountTransactions(accountId, entries) {
  const account = state.accounts.find(a=>a.id===accountId && !a.archived);
  if (!account) throw new Error('Choose an active account.');
  const key=accountDataKey(accountId);
  const stored=JSON.parse(localStorage.getItem(key)||'{}');
  const prior=stored.transactions||[];
  if (accountId === currentAccountId) {
    const before=state.transactions;
    if(JSON.stringify(prior)!==JSON.stringify(before))throw Error('Your Ledger changed in another tab. Reload before adding.');
    state.transactions=[...before,...entries];
    if (!_save()) { state.transactions=before; throw new Error('The entry could not be saved. Nothing was added.'); }
  } else {
    const data=stored;
    data.transactions=[...prior,...entries];
    try { localStorage.setItem(key,JSON.stringify(data)); }
    catch { throw new Error('The entry could not be saved. Nothing was added.'); }
    _calcVer++;
  }
  _ledgerUndo={label:entries.length>1?'Split added':'Entry added',added:true,accountId,before:prior,
    after:JSON.stringify([...prior,...entries]),stored:localStorage.getItem(key)};
}

// Local purchase state. Older entries are posted; transfers and bill payments
// remain posted. A pending purchase still reserves its full amount everywhere.
function isPendingPurchase(transaction) {
  return transaction?.type === 'expense' && transaction.status === 'pending' && !transaction._xfer && !transaction._billTxnId;
}
function purchaseStatus(transaction) { return isPendingPurchase(transaction) ? 'pending' : 'posted'; }

function activeAccounts() { return (state.accounts || []).filter(account => !account.archived); }

// One month has at most one occurrence for the supported bill schedules. Legacy
// bills stay monthly. Anchors retain day 29/30/31 when shorter months clamp it.
function billOccurrenceDate(bill, month) {
  if (!/^\d{4}-\d{2}$/.test(month || '') || Number(month.slice(5)) < 1 || Number(month.slice(5)) > 12) return null;
  const saved = bill.occurrences?.[month]?.date;
  if (typeof saved === 'string' && saved.slice(0,7) === month && /^\d{4}-\d{2}-\d{2}$/.test(saved)) {
    const parsed=new Date(saved+'T12:00:00Z');
    if (Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0,10)===saved) return saved;
  }
  const frequency = bill.frequency || 'monthly';
  if (!['monthly','quarterly','annual','once'].includes(frequency)) return null;
  const anchor = bill.startDate;
  let day = Number(bill.dueDay) || 1;
  if (anchor) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(anchor)) return null;
    const parsed = new Date(anchor + 'T12:00:00Z');
    if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0,10) !== anchor) return null;
    const distance = (Number(month.slice(0,4))-Number(anchor.slice(0,4)))*12 + Number(month.slice(5))-Number(anchor.slice(5,7));
    if (distance < 0 || (frequency === 'once' && distance !== 0) ||
        (frequency === 'quarterly' && distance % 3 !== 0) || (frequency === 'annual' && distance % 12 !== 0)) return null;
    day = Number(anchor.slice(8));
  } else if (frequency !== 'monthly') return null;
  return `${month}-${String(billDueDay(day, month)).padStart(2,'0')}`;
}
function billOccurrenceAmount(bill, month) {
  const amount = Number(bill.occurrences?.[month]?.amount ?? bill.amount);
  return Number.isFinite(amount) && amount >= 0 ? amount : NaN;
}
function billDaysUntil(bill, month = localMonthKey(), asOf = today()) {
  const date = billOccurrenceDate(bill, month);
  return date ? (Date.parse(date+'T12:00:00Z')-Date.parse(asOf+'T12:00:00Z'))/86400000 : Infinity;
}
function billScheduleLabel(bill) {
  return ({monthly:'Monthly',quarterly:'Quarterly',annual:'Yearly',once:'One time'})[bill.frequency || 'monthly'] || 'Schedule';
}
function rememberBillOccurrence(bill, month) {
  const date = billOccurrenceDate(bill, month);
  if (!date) return;
  if (!bill.occurrences || typeof bill.occurrences !== 'object') bill.occurrences = {};
  if (!bill.occurrences[month]) bill.occurrences[month] = {date, amount:billOccurrenceAmount(bill,month)};
}

// A single immediate undo, scoped to its account. Never replace newer data from
// another tab. Programmatic bill-payment operations explicitly opt out.
let _ledgerUndo = null;
function changeLedgerWithUndo(label, change) {
  const before = JSON.parse(JSON.stringify(state.transactions));
  const storedBefore = localStorage.getItem(accountDataKey(currentAccountId));
  if (storedBefore) {
    const stored = JSON.parse(storedBefore);
    if (JSON.stringify(stored.transactions || []) !== JSON.stringify(before)) throw new Error('Your Ledger changed in another tab. Reload before editing.');
  }
  try {
    change();
    if (!_save()) throw new Error('The change could not be saved.');
  } catch (error) { state.transactions = before; throw error; }
  _ledgerUndo = {label, accountId:currentAccountId, before,
    after:JSON.stringify(state.transactions), stored:localStorage.getItem(accountDataKey(currentAccountId))};
}
function ledgerUndoHtml() {
  if (!_ledgerUndo || _ledgerUndo.accountId !== currentAccountId || _ledgerUndo.after !== JSON.stringify(state.transactions)) return '';
  return `<aside class="ledger-undo" role="status"><span>${_escHtml(_ledgerUndo.label)}</span><button type="button" id="ledger-undo">Undo</button><button type="button" id="ledger-undo-dismiss" aria-label="Dismiss Undo">×</button></aside>`;
}
function undoLedgerChange() {
  const action = _ledgerUndo;
  if (!action || action.accountId !== currentAccountId || action.after !== JSON.stringify(state.transactions) ||
      action.stored !== localStorage.getItem(accountDataKey(currentAccountId))) throw new Error('Other changes were saved. Use a restore point to review earlier data.');
  const after = state.transactions;
  state.transactions = JSON.parse(JSON.stringify(action.before));
  if (!_save()) { state.transactions = after; throw new Error('Undo could not be saved.'); }
  _ledgerUndo = null;
}

function accountArchiveReason(id) {
  const account = state.accounts.find(a => a.id === id);
  if (!account) return 'Account not found.';
  if (account.archived) return '';
  if (activeAccounts().length <= 1) return 'Keep at least one active account.';
  const data = id === currentAccountId ? state : JSON.parse(localStorage.getItem(accountDataKey(id)) || '{}');
  let balance = Number(data.startingBalance) || 0;
  const debt = ['credit','loan'].includes(account.type);
  for (const t of data.transactions || []) balance += (t.type === 'income' ? 1 : -1) * (debt ? -1 : 1) * Number(t.amount);
  // Zero has the same meaning for assets and debt, including overpaid cards.
  if (!Number.isFinite(balance) || Math.round(balance*100) !== 0) return 'Bring this account’s balance to $0 before archiving.';
  if ((data.transactions || []).some(isPendingPurchase)) return 'Post or remove pending purchases before archiving.';
  if ((data.bills || []).some(b => billOccurrenceDate(b,localMonthKey()) && !isBillPaidFor(b,localMonthKey()))) return 'Resolve or move this month’s unpaid bills before archiving.';
  for (const owner of state.accounts) {
    const ownerData = owner.id === currentAccountId ? state : JSON.parse(localStorage.getItem(accountDataKey(owner.id)) || '{}');
    if ((ownerData.bills || []).some(b => b.linkedAccountId === id)) return 'Unlink bill payments to this account before archiving.';
  }
  return '';
}
async function setAccountArchived(id, archived) {
  const account = state.accounts.find(a => a.id === id);
  if (!account) throw new Error('Account not found.');
  if (archived) {
    const reason = accountArchiveReason(id);
    if (reason) throw new Error(reason);
  }
  const before = JSON.parse(JSON.stringify(state.accounts));
  account.archived = !!archived;
  if (archived) {
    account.archivedAt = today();
    if (account.paySchedule) account.paySchedule.enabled = false;
    if (account.contribSchedule) account.contribSchedule.enabled = false;
  } else delete account.archivedAt;
  try { localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(state.accounts)); }
  catch (error) { state.accounts = before; throw new Error('The account change could not be saved.'); }
  if (archived && currentAccountId === id) {
    currentAccountId = activeAccounts()[0].id; _loadAccountData(currentAccountId);
  }
  updateAccountSwitcher();
}

// ── bills helpers ──────────────────────────────────────────────────────────
function billDueDay(dueDay, monthKey = localMonthKey()) {
  const [year, month] = monthKey.split('-').map(Number);
  return Math.min(Math.max(1, Number(dueDay) || 1), new Date(year, month, 0).getDate());
}
function getDaysUntilDue(dueDay, monthKey = localMonthKey()) {
  const now = new Date();
  const [year, month] = monthKey.split('-').map(Number);
  // Unpaid bills belong to the selected month. A past due date is overdue,
  // not next month's bill. UTC day arithmetic avoids daylight-saving offsets.
  return (Date.UTC(year, month - 1, billDueDay(dueDay, monthKey)) -
    Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())) / 86400000;
}
function billDueLabel(days) {
  if (days < 0) return `Overdue by ${Math.abs(days)} day${days === -1 ? '' : 's'}`;
  return days === 0 ? 'Due today' : days === 1 ? 'Due tomorrow' : `in ${days} days`;
}

function budgetReserveHtml(balance, buffer, bills, trackedBills) {
  const tracked = state.weekly_plan?.bills_source === 'tracked';
  const available = Math.max(0, balance - buffer - bills);
  const mismatch = Math.abs(trackedBills - bills) >= 0.01;
  return `<details class="reserve-explanation">
    <summary>How your spending plan is calculated</summary>
    <div class="reserve-explanation-body">
      <div><span>Current balance</span><strong>${fmt(balance)}</strong></div>
      <div><span>Protected buffer</span><strong>−${fmt(buffer)}</strong></div>
      <div><span>${tracked ? 'Tracked unpaid bills' : 'Manual bills reserve'}</span><strong>−${fmt(bills)}</strong></div>
      <div class="reserve-result"><span>Available for your plan</span><strong>${fmt(available)}</strong></div>
      <p>${tracked ? 'The reserve follows this month’s unpaid bills and updates when you mark them paid.' : 'The bills reserve is set manually in Weekly.'} ${!tracked && mismatch ? `Your tracked unpaid bills total ${fmt(trackedBills)}; they do not automatically change this reserve.` : tracked ? '' : 'Your tracked unpaid bills match this reserve.'} Allowances use the days left in this month.</p>
      <button type="button" class="btn-secondary" data-plan-review>Review spending plan</button>
    </div>
  </details>`;
}

function getUpcomingBills(days = 7) {
  const m = localMonthKey();
  return state.bills
    .filter(b => billOccurrenceDate(b,m) && !isBillPaidFor(b, m) && billDaysUntil(b,m) <= days)
    .sort((a, b) => billDaysUntil(a,m) - billDaysUntil(b,m));
}

// ── bill badge ─────────────────────────────────────────────────────────────
function updateBillBadge() {
  const count = getUpcomingBills(3).length;
  document.querySelectorAll('.nav-bill-badge').forEach(el => el.remove());
  if (count > 0) {
    const btn = document.querySelector('.nav-btn[data-tab="bills"]');
    if (btn) {
      const badge = document.createElement('span');
      badge.className = 'nav-bill-badge';
      badge.textContent = count;
      btn.appendChild(badge);
    }
  }
}

// ── notes badge ─────────────────────────────────────────────────────────────
function updateNotesBadge() {
  const todayStr = today();
  const count = loadNotes().filter(n => !n.done && n.dueDate && n.dueDate <= todayStr).length;
  document.querySelectorAll('.nav-notes-badge').forEach(el => el.remove());
  if (count > 0) {
    [
      document.querySelector('.nav-btn[data-tab="notes"]'),
      document.querySelector('.dawg-nav-btn[data-tab="notes"]'),
    ].filter(Boolean).forEach(btn => {
      const badge = document.createElement('span');
      badge.className = 'nav-notes-badge nav-bill-badge';
      badge.textContent = count;
      btn.style.position = 'relative';
      btn.appendChild(badge);
    });
  }
}

let _shownNotesAlert = false;
function checkNotesAlert() {
  if (_shownNotesAlert) return;
  _shownNotesAlert = true;
  const todayStr = today();
  const overdue  = loadNotes().filter(n => !n.done && n.dueDate && n.dueDate < todayStr);
  const dueToday = loadNotes().filter(n => !n.done && n.dueDate === todayStr);
  if (overdue.length === 0 && dueToday.length === 0) return;
  const parts = [];
  if (overdue.length)  parts.push(`${overdue.length} overdue reminder${overdue.length > 1 ? 's' : ''}`);
  if (dueToday.length) parts.push(`${dueToday.length} due today`);
  setTimeout(() => showAlert(`📝 ${parts.join(' · ')} — check your Notes`), 600);
}

// ── net worth ──────────────────────────────────────────────────────────────
function getNetWorth() {
  // Re-parsing every account's full localStorage blob is the costly part. The
  // Balance changes follow saves, account changes or a new day making a future
  // entry current. Include all three in the key and skip parsing on repeat renders.
  const key = _calcVer + '|' + today() + '|' + state.accounts.map(a => a.id + ':' + a.type + ':' + a.name).join('|');
  if (_netWorthCache && _netWorthCache.key === key) return _netWorthCache.result;
  const items = state.accounts.map(a => {
    const d = JSON.parse(localStorage.getItem(accountDataKey(a.id)) || '{}');
    const isDebt = a.type === 'credit' || a.type === 'loan';
    const summary = accountBalanceSummary(d.transactions || [], d.startingBalance || 0, today(), isDebt);
    const balance = isDebt ? -summary.available : summary.available;
    return { name: a.name, balance, type: a.type };
  });
  const total = items.reduce((sum, account) => sum + (bankMatchCents(account.balance) || 0), 0) / 100;
  _netWorthCache = { key, result: { accounts: items, total } };
  return _netWorthCache.result;
}

// ── running balances ──────────────────────────────────────────────────────
function calcRunningBalances() {
  if (_runBalCache && _runBalCache.ver === _calcVer) return _runBalCache.map;
  const sorted = state.transactions
    .map((t, i) => ({ ...t, _i: i }))
    .sort((a, b) => a.date.localeCompare(b.date) || a._i - b._i);
  let running = bankMatchCents(state.startingBalance || 0) ?? 0;
  const map = {};
  for (const t of sorted) {
    const amount = bankMatchCents(t.amount);
    if (amount !== null && amount >= 0 && ['income','expense'].includes(t.type)) running += t.type === 'income' ? amount : -amount;
    map[t._i] = running/100;
  }
  _runBalCache = { ver: _calcVer, map };
  return map;
}

// ── spending insights ──────────────────────────────────────────────────────
function getSpendingInsights(monthStr) {
  const refDate = monthStr
    ? new Date(parseInt(monthStr.slice(0,4)), parseInt(monthStr.slice(5,7)) - 1, 1)
    : new Date();
  const thisM = monthStr || localMonthKey(refDate);
  const cur = recordedCashflow(state.transactions, thisM + '-01', thisM === localMonthKey() ? today() : _monthEndDate(thisM));
  const insights = [];

  // Savings rate this month
  if (cur.income > 0) {
    const rate  = ((cur.income - cur.expense) / cur.income * 100).toFixed(0);
    const saved = cur.income - cur.expense;
    if (saved > 0) insights.push(`💰 You've kept ${rate}% of income this month — ${fmt(saved)} recorded surplus`);
    else insights.push(`⚠️ Spending exceeds income by ${fmt(-saved)} this month`);
  }

  // Use the same monthly forecast and full-month baseline as Home.
  const pace = calculateMonthlyPace(state.transactions, thisM);
  if (['on', 'under', 'over'].includes(pace.status)) {
    const summary = monthlyPaceSummary(pace);
    insights.push(`${summary.headline}: ${summary.detail}${pace.currentMonth ? ` Estimated discretionary month-end: ${fmt(pace.projected)}.` : ''}`);
  }

  // Biggest category this month
  const cats = Object.entries(cur.bycat).sort((a, b) => b[1] - a[1]);
  if (cats.length > 0) insights.push(`🔺 Top spend: ${cats[0][0]} at ${fmt(cats[0][1])}`);

  return insights;
}

// ── debt payoff calculator ─────────────────────────────────────────────────
function calcDebtPayoff(owed, apr, monthlyPmt) {
  const pmt  = parseFloat(monthlyPmt || 0);
  const rate = parseFloat(apr || 0) / 100 / 12; // monthly interest rate
  if (!owed || owed <= 0 || pmt <= 0) return null;
  // If payment doesn't cover first month's interest, payoff is impossible
  if (rate > 0 && pmt <= owed * rate) return null;
  let bal               = owed;
  let months            = 0;
  let totalInterestPaid = 0;
  const MAX             = 600; // 50-year cap
  while (bal > 0.01 && months < MAX) {
    const monthlyInterest = rate > 0 ? bal * rate : 0;
    totalInterestPaid += monthlyInterest;
    bal = bal + monthlyInterest - pmt;
    if (bal < 0) bal = 0;
    months++;
  }
  if (months >= MAX) return null;
  const dt = new Date();
  dt.setMonth(dt.getMonth() + months);
  const totalPaid     = +(owed + totalInterestPaid).toFixed(2);
  const totalInterest = +(Math.max(0, totalInterestPaid)).toFixed(2);
  return {
    months,
    label:         dt.toLocaleDateString('en-US', { month: 'long', year: 'numeric' }),
    totalPaid,
    totalInterest,
  };
}

// ── debt ───────────────────────────────────────────────────────────────────
function renderDebt() {
  const creditAccts = activeAccounts().filter(a => a.type === 'credit');
  const loanAccts   = activeAccounts().filter(a => a.type === 'loan');
  const allDebt     = [...creditAccts, ...loanAccts];

  if (allDebt.length === 0) {
    return `<div class="page">
      <h1 class="page-title">Debt</h1>
      <p class="page-sub">credit cards &amp; loans</p>
      <div class="form-card" style="text-align:center;padding:32px 20px">
        <div style="margin-bottom:12px;color:var(--muted)">${_svg('<rect x="1" y="4" width="22" height="16" rx="2"/><line x1="1" y1="10" x2="23" y2="10"/>', 34)}</div>
        <p style="color:var(--muted);font-size:.9rem">No credit card or loan accounts yet.</p>
        <p style="color:var(--muted);font-size:.82rem;margin-top:6px">Go to Settings → Accounts and add an account with type <strong>Credit</strong> or <strong>Loan</strong>, then set the starting balance to what you currently owe.</p>
      </div>
    </div>`;
  }

  // Calculate owed amount for each account
  function getOwed(acct) {
    const d = JSON.parse(localStorage.getItem(accountDataKey(acct.id)) || '{}');
    const txns = d.transactions || [];
    const startingBal = parseFloat(d.startingBalance) || 0;
    let income = 0, expense = 0;
    for (const t of txns) { if (t.type === 'income') income += t.amount; else expense += t.amount; }
    return { owed: Math.max(0, startingBal + expense - income), txns, startingBal, income, expense };
  }

  const totalOwed = allDebt.reduce((s, a) => s + getOwed(a).owed, 0);
  const totalMinPmt = allDebt.reduce((s, a) => s + (getOwed(a).owed > 0 ? (parseFloat(a.monthly_payment) || 0) : 0), 0);

  // Determine which sub-tabs have accounts
  const hasCredit = creditAccts.length > 0;
  const hasLoans  = loanAccts.length  > 0;
  // Snap debtSubTab to a valid value
  if (debtSubTab === 'credit' && !hasCredit) debtSubTab = 'loan';
  if (debtSubTab === 'loan'   && !hasLoans)  debtSubTab = 'credit';

  const subNavHtml = (hasCredit && hasLoans) ? `
    <div class="debt-subnav">
      <button class="debt-pill${debtSubTab === 'credit' ? ' active' : ''}" data-sub="credit">${ICONS.card} Credit Cards</button>
      <button class="debt-pill${debtSubTab === 'loan'   ? ' active' : ''}" data-sub="loan">${ICONS.bank} Loans</button>
    </div>` : '';

  const acctList = debtSubTab === 'credit' ? creditAccts : loanAccts;

  const acctCards = acctList.map(acct => {
    const { owed, txns, startingBal } = getOwed(acct);
    const paidDown = Math.max(0, startingBal - owed);
    const pct      = startingBal > 0 ? Math.min(paidDown / startingBal * 100, 100) : 0;
    const barColor = pct >= 75 ? 'var(--success)' : pct >= 40 ? 'var(--warn)' : 'var(--accent)';

    // Payment transactions (income = paying down the debt)
    const payments = txns.filter(t => t.type === 'income').sort((a, b) => b.date.localeCompare(a.date));
    const lastPmt  = payments[0];

    const paymentRows = payments.slice(0, 20).map(t => `
      <div class="debt-txn-row">
        <span class="debt-txn-date">${t.date}</span>
        <span class="debt-txn-desc">${_escHtml(t.description || 'Payment')}</span>
        <span class="debt-txn-amt success">-${fmt(t.amount)}</span>
      </div>`).join('');

    // Charge/expense transactions
    const charges = txns.filter(t => t.type === 'expense').sort((a, b) => b.date.localeCompare(a.date));
    const chargeRows = charges.slice(0, 20).map(t => `
      <div class="debt-txn-row">
        <span class="debt-txn-date">${t.date}</span>
        <span class="debt-txn-desc">${_escHtml(t.description || t.category || '—')}</span>
        <span class="debt-txn-amt danger">+${fmt(t.amount)}</span>
      </div>`).join('');

    const progressHtml = startingBal > 0 ? `
      <div class="debt-progress-wrap">
        <div class="debt-progress-bg">
          <div class="debt-progress-fill" style="width:${pct.toFixed(1)}%;background:${barColor}"></div>
        </div>
        <div class="debt-progress-labels">
          <span style="color:var(--muted);font-size:.75rem">Paid: ${fmt(paidDown)} (${pct.toFixed(0)}%)</span>
          <span style="color:var(--muted);font-size:.75rem">Original: ${fmt(startingBal)}</span>
        </div>
      </div>` : '';

    const lastPmtHtml = lastPmt ? `
      <div class="debt-last-pmt">Last payment: <strong style="color:var(--success)">-${fmt(lastPmt.amount)}</strong> on ${lastPmt.date}</div>` : '';

    const _po = calcDebtPayoff(owed, acct.interest_rate, acct.monthly_payment);
    const _noPayoff = acct.monthly_payment && owed > 0 && !_po;
    const payoffHtml = _po
      ? `<div class="debt-payoff-row">
          <span class="debt-payoff-label">Est. payoff</span>
          <span class="debt-payoff-val" style="color:var(--success)">${_po.label}</span>
          <span class="debt-payoff-sub">${_po.months} mo · ${fmt(_po.totalInterest)} interest · ${fmt(_po.totalPaid)} total</span>
        </div>`
      : _noPayoff
        ? `<div class="debt-payoff-row" style="color:var(--warn)">⚠️ Monthly payment doesn't cover interest — increase it</div>`
        : '';

    return `
      <div class="debt-acct-card">
        <div class="debt-acct-header">
          <div class="debt-acct-name">${_escHtml(acct.name)}</div>
          <div class="debt-acct-type">${acct.type === 'loan' ? `${ICONS.bank} Loan` : `${ICONS.card} Credit`}</div>
        </div>
        <div class="debt-owed-row">
          <span class="debt-owed-label">OWED</span>
          <div style="display:flex;align-items:center;gap:8px">
            <span class="debt-owed-value" style="color:${owed > 0 ? 'var(--danger)' : 'var(--success)'}">${fmt(owed)}</span>
            <button class="debt-bal-edit-btn" data-id="${acct.id}" data-starting="${startingBal}" title="Edit starting balance">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
            </button>
          </div>
        </div>
        ${progressHtml}
        ${lastPmtHtml}
        ${payoffHtml}
        <div class="debt-section-toggle" data-id="${acct.id}" data-section="payments">
          <span>Payments (${payments.length})</span><span class="debt-toggle-arrow">▼</span>
        </div>
        <div class="debt-txn-list hidden" id="debt-payments-${acct.id}">${paymentRows || '<p class="empty-msg">No payments recorded.</p>'}</div>
        ${charges.length ? `
        <div class="debt-section-toggle" data-id="${acct.id}" data-section="charges">
          <span>${acct.type === 'loan' ? 'Fees / Charges' : 'Charges'} (${charges.length})</span><span class="debt-toggle-arrow">▼</span>
        </div>
        <div class="debt-txn-list hidden" id="debt-charges-${acct.id}">${chargeRows}</div>` : ''}
      </div>`;
  }).join('');

  // ── payoff calculator ──────────────────────────────────────────────────────
  const payoffCalcHtml = (() => {
    const budget = parseFloat(debtMonthlyPay) || 0;
    // Build sorted debt list for the chosen strategy
    const debtList = allDebt.map(a => {
      const { owed } = getOwed(a);
      return { name: a.name, owed };
    }).filter(d => d.owed > 0);

    let resultHtml = '';
    if (budget > 0 && debtList.length > 0) {
      const sorted = [...debtList].sort((a, b) =>
        debtCalcMode === 'snowball' ? a.owed - b.owed : b.owed - a.owed);
      // Simulate month-by-month payoff
      const remaining = sorted.map(d => ({ ...d }));
      const payoffMonths = {};
      let month = 0;
      const MAX = 600;
      while (remaining.some(d => d.owed > 0.01) && month < MAX) {
        month++;
        let leftover = budget;
        for (const d of remaining) {
          if (d.owed <= 0) continue;
          const pay = Math.min(leftover, d.owed);
          d.owed -= pay;
          leftover -= pay;
          if (d.owed < 0.01 && !payoffMonths[d.name]) {
            const dt = new Date(); dt.setMonth(dt.getMonth() + month);
            payoffMonths[d.name] = { months: month, label: dt.toLocaleDateString('en-US', { month: 'short', year: 'numeric' }) };
          }
          if (leftover <= 0) break;
        }
      }
      const totalMonths = month >= MAX ? null : month;
      resultHtml = `
        <div class="debt-calc-results">
          ${sorted.map(d => {
            const r = payoffMonths[d.name];
            return `<div class="debt-calc-row">
              <span class="debt-calc-name">${d.name}</span>
              <span class="debt-calc-date" style="color:var(--success)">${r ? r.label : '50+ yrs'}</span>
            </div>`;
          }).join('')}
          ${totalMonths ? `<div class="debt-calc-total">🏁 Debt-free by <strong>${(() => { const dt = new Date(); dt.setMonth(dt.getMonth() + totalMonths); return dt.toLocaleDateString('en-US',{month:'long',year:'numeric'}); })()}</strong> (${totalMonths} mo)</div>` : '<div class="debt-calc-total" style="color:var(--warn)">Increase budget to pay off in under 50 years</div>'}
        </div>`;
    }

    return `
      <div class="debt-calc-card">
        <h2 class="section-title" style="margin:0 0 10px">Payoff Calculator</h2>
        <div class="debt-calc-strategy">
          <button class="debt-pill${debtCalcMode === 'snowball' ? ' active' : ''}" id="debt-calc-snowball">❄️ Snowball</button>
          <button class="debt-pill${debtCalcMode === 'avalanche' ? ' active' : ''}" id="debt-calc-avalanche">🏔️ Avalanche</button>
        </div>
        <div class="debt-calc-hint">${debtCalcMode === 'snowball' ? 'Smallest balance first — quick wins' : 'Largest balance first — total focus'}</div>
        <div class="form-row" style="margin:10px 0 0">
          <label class="form-label">Monthly payment budget ($)</label>
          <input type="number" id="debt-monthly-pay" class="form-input" placeholder="e.g. 500.00" value="${debtMonthlyPay}" step="0.01" inputmode="decimal">
        </div>
        ${resultHtml}
      </div>`;
  })();

  return `
    <div class="page">
      <h1 class="page-title">Debt</h1>
      <p class="page-sub">credit cards &amp; loans</p>
      <div class="debt-summary-card">
        <div class="debt-summary-label">TOTAL OWED</div>
        <div class="debt-summary-value" style="color:${totalOwed > 0 ? 'var(--danger)' : 'var(--success)'}">${fmt(totalOwed)}</div>
        <div class="debt-summary-sub">${allDebt.length} account${allDebt.length !== 1 ? 's' : ''}${totalMinPmt > 0 ? ` · ${fmt(totalMinPmt)}/mo minimum` : ''}</div>
      </div>
      ${payoffCalcHtml}
      ${subNavHtml}
      <div class="debt-acct-list">${acctCards}</div>
    </div>`;
}

function attachDebt() {
  // Sub-tab pills (credit/loan)
  document.querySelectorAll('.debt-pill[data-sub]').forEach(btn => {
    btn.addEventListener('click', () => { debtSubTab = btn.dataset.sub; render(); });
  });

  // Payoff calculator strategy buttons
  document.getElementById('debt-calc-snowball')?.addEventListener('click', () => { debtCalcMode = 'snowball'; render(); });
  document.getElementById('debt-calc-avalanche')?.addEventListener('click', () => { debtCalcMode = 'avalanche'; render(); });

  // Monthly payment input — re-calc on change
  document.getElementById('debt-monthly-pay')?.addEventListener('input', e => {
    debtMonthlyPay = e.target.value;
    // Debounce: wait 600ms then re-render
    clearTimeout(attachDebt._payTimer);
    attachDebt._payTimer = setTimeout(() => render(), 600);
  });

  // Edit starting balance (pencil icon on OWED row)
  document.querySelectorAll('.debt-bal-edit-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const id          = btn.dataset.id;
      const acct        = state.accounts.find(a => a.id === id);
      const currentStart = parseFloat(btn.dataset.starting) || 0;
      const overlay = document.createElement('div');
      overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.72);z-index:9999;display:flex;align-items:center;justify-content:center;padding:20px;box-sizing:border-box';
      overlay.innerHTML = `
        <div style="background:var(--card);border-radius:20px;padding:24px 20px;max-width:320px;width:100%;box-shadow:0 8px 40px rgba(0,0,0,.6)">
          <div style="font-size:.95rem;font-weight:800;color:var(--text);margin-bottom:4px">${acct?.name || 'Account'}</div>
          <div style="font-size:.76rem;color:var(--muted);margin-bottom:18px;line-height:1.5">Update the original loan or credit balance. This sets the starting point — existing transactions are not changed.</div>
          <label style="font-size:.7rem;font-weight:700;text-transform:uppercase;letter-spacing:.07em;color:var(--muted);display:block;margin-bottom:5px">Starting Balance ($)</label>
          <div style="position:relative;margin-bottom:18px">
            <span style="position:absolute;left:12px;top:50%;transform:translateY(-50%);color:var(--muted);pointer-events:none">$</span>
            <input type="number" id="debt-bal-inp" value="${currentStart.toFixed(2)}" inputmode="decimal" step="0.01" min="0"
              style="width:100%;background:var(--bg);border:2px solid var(--accent);border-radius:10px;padding:10px 10px 10px 26px;font-size:1.05rem;color:var(--text);font-family:var(--font-body);box-sizing:border-box">
          </div>
          <div style="display:flex;gap:10px">
            <button id="debt-bal-cancel" style="flex:1;background:var(--border);color:var(--text);border:none;border-radius:10px;padding:12px;font-size:.88rem;font-weight:700;cursor:pointer;font-family:var(--font-body)">Cancel</button>
            <button id="debt-bal-save" style="flex:2;background:var(--accent);color:var(--btn-text,#000);border:none;border-radius:10px;padding:12px;font-size:.88rem;font-weight:700;cursor:pointer;font-family:var(--font-body)">Save</button>
          </div>
        </div>`;
      document.body.appendChild(overlay);
      const inp = document.getElementById('debt-bal-inp');
      inp?.focus(); inp?.select();
      overlay.addEventListener('click', e => { if (e.target === overlay) overlay.remove(); });
      document.getElementById('debt-bal-cancel')?.addEventListener('click', () => overlay.remove());
      document.getElementById('debt-bal-save')?.addEventListener('click', () => {
        const newBal = Math.max(0, parseFloat(inp?.value) || 0);
        const key = accountDataKey(id);
        const d   = JSON.parse(localStorage.getItem(key) || '{}');
        d.startingBalance = newBal;
        localStorage.setItem(key, JSON.stringify(d));
        overlay.remove();
        render();
      });
    });
  });

  // Expand/collapse payment and charge lists
  document.querySelectorAll('.debt-section-toggle').forEach(toggle => {
    toggle.addEventListener('click', () => {
      const id      = toggle.dataset.id;
      const section = toggle.dataset.section;
      const list    = document.getElementById(`debt-${section}-${id}`);
      const arrow   = toggle.querySelector('.debt-toggle-arrow');
      if (!list) return;
      const open = list.classList.toggle('hidden');
      if (arrow) arrow.textContent = open ? '▼' : '▲';
    });
  });
}

// ── account picker ─────────────────────────────────────────────────────────
// "today" / "yesterday" / "3 days ago" / a date, for account last-activity lines.
function _relDayLabel(iso) {
  try {
    const d = new Date(iso + 'T00:00:00');
    const now = new Date(); now.setHours(0, 0, 0, 0);
    const days = Math.round((now - d) / 86400000);
    if (days <= 0) return 'today';
    if (days === 1) return 'yesterday';
    if (days < 7) return days + ' days ago';
    if (days < 14) return 'last week';
    if (days < 60) return Math.round(days / 7) + ' weeks ago';
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  } catch { return iso; }
}

function renderAccountPicker() {
  // Deeper, lower-glare tones than the raw status palette — neon green/yellow washed out
  // in light mode and glared in dark mode. These keep the per-type coding but stay readable
  // as both the icon stroke and its tinted chip on either background.
  const TYPE_COLORS = { checking:'#4a82d6', savings:'#28a048', credit:'#e23b30', loan:'#b8910a', cash:'#2faf72', roth_ira:'#7568e8', traditional_ira:'#4a82d6', '401k':'#28a048', hsa:'#1aa99a' };
  let _assets = 0, _debts = 0, _nwDelta = 0;
  const _thisMonth = localMonthKey();
  const acctInfo = state.accounts.map(acct => {
    const d        = JSON.parse(localStorage.getItem(accountDataKey(acct.id)) || '{}');
    const txns     = d.transactions || [];
    const isDebt = acct.type === 'credit' || acct.type === 'loan';
    const asOf = today();
    const summary = accountBalanceSummary(txns, d.startingBalance || 0, asOf, isDebt);
    let mInc = 0, mExp = 0, last = '';
    for (const t of txns) {
      if (!bankMatchDate(t.date) || t.date > asOf) continue;
      const amount = bankMatchCents(t.amount);
      if (amount === null || amount < 0 || !['income','expense'].includes(t.type)) continue;
      if (t.date.startsWith(_thisMonth)) { if (t.type === 'income') mInc += amount; else mExp += amount; }
      if (t.date > last) last = t.date;
    }
    const balance = isDebt ? Math.max(0, summary.available) : summary.available;
    const move = (isDebt ? mExp-mInc : mInc-mExp)/100;
    if (isDebt) { _debts += balance; _nwDelta -= move; }
    else        { _assets += balance; _nwDelta += move; }
    return { acct, isDebt, balance, move, last };
  }).filter(info => !info.acct.archived);
  // Retain the existing account selectors for switching and entrance effects;
  // the shared Daily UI layer presents them as compact, grouped rows.
  const rowHtml = ({ acct, isDebt, balance, move, last }) => {
    const balLabel = isDebt ? `Owes ${fmt(balance)}` : fmt(balance);
    const typeLbl = ACCT_TYPE_META.find(type => type.key === acct.type)?.label || 'Account';
    const stripe   = TYPE_COLORS[acct.type] || 'var(--accent)';
    // On a debt account a falling balance is the good direction, so the colour is
    // keyed to whether the movement helps you, not to its raw sign.
    const helps    = isDebt ? move <= 0 : move >= 0;
    const moveHtml = move
      ? `<span class="acct-card-move" style="color:${helps ? 'var(--success)' : 'var(--danger)'}">${move >= 0 ? '+' : '−'}${fmt(Math.abs(move))}</span>`
      : '<span class="acct-card-move acct-card-move--flat">no change</span>';
    const typeIcon = ({checking:'bank',savings:'vault',credit:'credit-card',loan:'money',cash:'wallet'})[acct.type] || 'chart-line-up';
    return `
      <button type="button" class="acct-row acct-card daily-account-row" data-id="${acct.id}" style="--acct-c:${stripe}" aria-label="${_escHtml(acct.name)}, ${_escHtml(typeLbl)}, ${_escHtml(balLabel)}${acct.id === currentAccountId ? ', active account' : ''}" aria-current="${acct.id === currentAccountId ? 'true' : 'false'}">
        <span class="daily-account-icon" aria-hidden="true"><span class="overview-icon daily-icon-${typeIcon}"></span></span>
        <span class="daily-account-info"><strong class="acct-row-name">${_escHtml(acct.name)}</strong><small>${_escHtml(typeLbl)}${acct.id === currentAccountId ? ' · Active' : ''}${last ? ' · '+_relDayLabel(last) : ''}</small></span>
        <span class="daily-account-figures"><strong class="acct-row-bal comparison-value${isDebt || balance < 0 ? ' daily-owed' : ''}">${isDebt ? '<small>Owes </small>' : ''}<span data-wallet-balance="${balance}">${fmt(balance)}</span></strong><small class="daily-account-movement comparison-value">${move ? moveHtml+' this month' : 'No change this month'}</small></span>
        <span class="overview-icon overview-icon-arrow-right daily-account-arrow" aria-hidden="true"></span>
      </button>`;
  };
  const GROUPS = [
    { label: 'Cash',      types: ['checking','savings','cash'] },
    { label: 'Investing', types: ['roth_ira','traditional_ira','401k','hsa'] },
    { label: 'Debt',      types: ['credit','loan'] },
  ];
  const _knownTypes = new Set(GROUPS.flatMap(g => g.types));
  const groupBlock = (label, items, isDebtGroup) => {
    if (!items.length) return '';
    const sub = items.reduce((s, x) => s + x.balance, 0);
    return `<div class="acct-grp"><span>${label}</span><span style="color:${isDebtGroup ? 'var(--danger)' : 'var(--muted)'}">${isDebtGroup ? '−' : ''}${fmt(sub)}</span></div>${items.map(rowHtml).join('')}`;
  };
  const rows = GROUPS.map(g => groupBlock(g.label, acctInfo.filter(x => g.types.includes(x.acct.type)), g.label === 'Debt')).join('')
    + groupBlock('Other', acctInfo.filter(x => !_knownTypes.has(x.acct.type)), false);

  const count = activeAccounts().length;
  const nw = _assets - _debts;
  const assetPct = (_assets + _debts) > 0 ? (_assets / (_assets + _debts) * 100) : 100;
  const _stale = _latestVersion && _latestVersion !== VERSION;
  // The mascot (or your own photo) shares the block with net worth rather than
  // sitting in a hero of its own — one block fewer before the first account, which
  // matters because the cards are taller than the rows they replaced.
  return `
    <div class="dawg-page acct-picker-page daily-wallet">
      <header class="daily-wallet-heading"><div class="overview-identity"><img class="overview-mark" src="${mascotSrc()}" alt=""><div><h1>Accounts</h1><p>${count} account${count === 1 ? '' : 's'}</p></div></div><button type="button" class="overview-link" id="wallet-manage-btn">Manage <span class="overview-icon overview-icon-arrow-right" aria-hidden="true"></span></button></header>
      <section class="acct-nw2 daily-wallet-summary" aria-label="Net worth across accounts"><span class="daily-wallet-label">Net worth</span><strong class="acct-nw2-value daily-wallet-value comparison-value${nw < 0 ? ' daily-owed' : ''}" data-countup="${nw}" data-countup-key="networth">${fmt(nw)}</strong>
        <span class="daily-wallet-change comparison-value">${_nwDelta >= 0 ? '+' : '−'}${fmt(Math.abs(_nwDelta))} this month</span>
        <div class="acct-nw2-meter" aria-hidden="true"><i class="seg-a" style="width:${assetPct.toFixed(1)}%"></i><i class="seg-d" style="width:${(100 - assetPct).toFixed(1)}%"></i></div>
        <div class="daily-wallet-facts"><div><span>Assets</span><strong class="comparison-value">${fmt(_assets)}</strong></div><div><span>Debt</span><strong class="comparison-value${_debts > 0 ? ' daily-owed' : ''}">${fmt(_debts)}</strong></div></div>
      </section>
      <div class="acct-list acct-list-scroll">${rows}<details class="daily-wallet-status"><summary>App status${_stale ? ' · Update available' : ''}</summary><div class="daily-wallet-status-body"><span class="acct-picker-ver">v${VERSION}${_stale ? ' · Out of date' : _upToDate ? ' · Up to date' : ''}</span><button id="acct-force-update-btn" class="overview-link">${_stale ? 'Update to v'+_latestVersion : 'Check for update'}</button></div></details></div>
      <div class="acct-qa-bar"><button class="acct-qa-btn" id="acct-qa-btn"><span class="overview-icon overview-icon-plus" aria-hidden="true"></span>Add transaction</button></div>
    </div>`;
}

// ── Color utility functions ────────────────────────────────────────────────
function _hslToRgb(h, s, l) {
  s /= 100; l /= 100;
  const k = n => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = n => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return [Math.round(f(0) * 255), Math.round(f(8) * 255), Math.round(f(4) * 255)];
}
function _rgbToHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  let h = 0, s = 0;
  const l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r: h = ((g - b) / d + (g < b ? 6 : 0)) / 6; break;
      case g: h = ((b - r) / d + 2) / 6; break;
      case b: h = ((r - g) / d + 4) / 6; break;
    }
  }
  return [Math.round(h * 360), Math.round(s * 100), Math.round(l * 100)];
}
function _hexToHsl(hex) {
  if (!hex || hex.length < 7) return [160, 55, 55];
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return _rgbToHsl(r, g, b);
}
function _hslToHex(h, s, l) {
  const [r, g, b] = _hslToRgb(h, s, l);
  return '#' + [r, g, b].map(v => v.toString(16).padStart(2, '0')).join('');
}
function _drawColorWheel(canvas, lightness) {
  const ctx = canvas.getContext('2d');
  const w = canvas.width, h = canvas.height;
  const cx = w / 2, cy = h / 2, r = Math.min(cx, cy) - 1;
  const img = ctx.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = x - cx, dy = y - cy;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist > r) { img.data[(y * w + x) * 4 + 3] = 0; continue; }
      const hue = ((Math.atan2(dy, dx) * 180 / Math.PI) + 360) % 360;
      const sat = (dist / r) * 100;
      const [rv, gv, bv] = _hslToRgb(hue, sat, lightness);
      const i = (y * w + x) * 4;
      img.data[i] = rv; img.data[i + 1] = gv; img.data[i + 2] = bv; img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
}
function _openColorPicker(currentHex, onApply) {
  document.getElementById('_cw')?.remove();
  const [initH, initS, initL] = _hexToHsl(currentHex || '#62b898');
  let pickH = initH, pickS = initS, pickL = Math.max(18, Math.min(82, initL));
  const WS = 220;

  const overlay = document.createElement('div');
  overlay.id = '_cw';
  overlay.style.cssText = 'position:fixed;inset:0;z-index:11000;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.6);backdrop-filter:blur(6px)';

  const panel = document.createElement('div');
  panel.style.cssText = 'background:var(--card);border-radius:22px;padding:22px;width:264px;box-shadow:0 24px 80px rgba(0,0,0,.85);display:flex;flex-direction:column;align-items:center;gap:14px';

  const titleEl = document.createElement('div');
  titleEl.style.cssText = 'font-size:.7rem;font-weight:700;letter-spacing:.12em;color:var(--muted);text-transform:uppercase;align-self:flex-start';
  titleEl.textContent = 'Custom Accent Color';

  const wheelWrap = document.createElement('div');
  wheelWrap.style.cssText = 'position:relative;width:220px;height:220px;flex-shrink:0';

  const wheelCanvas = document.createElement('canvas');
  wheelCanvas.width = wheelCanvas.height = WS;
  wheelCanvas.style.cssText = 'width:220px;height:220px;display:block;border-radius:50%;cursor:crosshair;touch-action:none';
  wheelWrap.appendChild(wheelCanvas);

  const dot = document.createElement('div');
  dot.style.cssText = 'position:absolute;width:14px;height:14px;border-radius:50%;border:2.5px solid #fff;box-shadow:0 1px 6px rgba(0,0,0,.7);pointer-events:none;transform:translate(-50%,-50%);transition:none';
  wheelWrap.appendChild(dot);

  const brightRow = document.createElement('div');
  brightRow.style.cssText = 'display:flex;align-items:center;gap:10px;width:100%';
  const brightLbl = document.createElement('span');
  brightLbl.style.cssText = 'font-size:.66rem;color:var(--muted);white-space:nowrap;min-width:64px';
  brightLbl.textContent = 'Brightness';
  const brightInput = document.createElement('input');
  brightInput.type = 'range'; brightInput.min = '18'; brightInput.max = '82';
  brightInput.value = String(pickL); brightInput.className = 'slider'; brightInput.style.flex = '1';
  brightRow.appendChild(brightLbl); brightRow.appendChild(brightInput);

  const previewRow = document.createElement('div');
  previewRow.style.cssText = 'display:flex;align-items:center;gap:14px;width:100%';
  const preview = document.createElement('div');
  preview.style.cssText = `width:52px;height:52px;border-radius:50%;background:${currentHex || '#62b898'};box-shadow:0 4px 20px rgba(0,0,0,.4);flex-shrink:0`;
  const hexLbl = document.createElement('div');
  hexLbl.style.cssText = 'font-size:.88rem;font-weight:700;color:var(--text);letter-spacing:.06em';
  hexLbl.textContent = (currentHex || '#62b898').toUpperCase();
  previewRow.appendChild(preview); previewRow.appendChild(hexLbl);

  const btnRow = document.createElement('div');
  btnRow.style.cssText = 'display:flex;gap:10px;width:100%';
  const cancelBtn = document.createElement('button');
  cancelBtn.style.cssText = 'flex:1;padding:12px;border-radius:12px;border:1.5px solid var(--border);background:var(--surface2);color:var(--text);font-size:.88rem;font-weight:700;cursor:pointer;font-family:var(--font-body)';
  cancelBtn.textContent = 'Cancel';
  const applyBtn = document.createElement('button');
  applyBtn.style.cssText = `flex:2;padding:12px;border-radius:12px;border:none;background:${currentHex || '#62b898'};color:#fff;font-size:.88rem;font-weight:700;cursor:pointer;font-family:var(--font-body)`;
  applyBtn.textContent = 'Apply';
  btnRow.appendChild(cancelBtn); btnRow.appendChild(applyBtn);

  panel.append(titleEl, wheelWrap, brightRow, previewRow, btnRow);
  overlay.appendChild(panel);
  document.body.appendChild(overlay);

  let curHex = currentHex || '#62b898';

  const updatePreview = () => {
    curHex = _hslToHex(pickH, pickS, pickL);
    preview.style.background = curHex;
    hexLbl.textContent = curHex.toUpperCase();
    applyBtn.style.background = curHex;
  };

  const positionDot = () => {
    const r2 = (WS / 2) - 1;
    const scale = 220 / WS;
    const dx = Math.cos(pickH * Math.PI / 180) * (pickS / 100) * r2;
    const dy = Math.sin(pickH * Math.PI / 180) * (pickS / 100) * r2;
    dot.style.left = ((WS / 2 + dx) * scale) + 'px';
    dot.style.top  = ((WS / 2 + dy) * scale) + 'px';
  };

  const pickFromPoint = (clientX, clientY) => {
    const rect = wheelCanvas.getBoundingClientRect();
    const scale = WS / rect.width;
    const cx = WS / 2, cy = WS / 2, r2 = cx - 1;
    let px = (clientX - rect.left) * scale;
    let py = (clientY - rect.top)  * scale;
    const ddx = px - cx, ddy = py - cy;
    const dist = Math.sqrt(ddx * ddx + ddy * ddy);
    if (dist > r2) { px = cx + (ddx / dist) * r2; py = cy + (ddy / dist) * r2; }
    pickH = ((Math.atan2(py - cy, px - cx) * 180 / Math.PI) + 360) % 360;
    pickS = Math.min((Math.sqrt((px - cx) ** 2 + (py - cy) ** 2) / r2) * 100, 100);
    positionDot();
    updatePreview();
  };

  let dragging = false;
  const onMouseDown = e => { dragging = true; pickFromPoint(e.clientX, e.clientY); };
  const onMouseMove = e => { if (dragging) pickFromPoint(e.clientX, e.clientY); };
  const onMouseUp   = () => { dragging = false; };
  const onTouch = e => { e.preventDefault(); const t = e.touches[0] || e.changedTouches[0]; if (t) pickFromPoint(t.clientX, t.clientY); };
  wheelCanvas.addEventListener('mousedown', onMouseDown);
  window.addEventListener('mousemove', onMouseMove);
  window.addEventListener('mouseup', onMouseUp);
  wheelCanvas.addEventListener('touchstart', onTouch, { passive: false });
  wheelCanvas.addEventListener('touchmove',  onTouch, { passive: false });

  brightInput.addEventListener('input', () => {
    pickL = parseInt(brightInput.value);
    _drawColorWheel(wheelCanvas, pickL);
    updatePreview();
  });

  cancelBtn.addEventListener('click', () => { window.removeEventListener('mousemove', onMouseMove); window.removeEventListener('mouseup', onMouseUp); overlay.remove(); });
  applyBtn.addEventListener('click',  () => { window.removeEventListener('mousemove', onMouseMove); window.removeEventListener('mouseup', onMouseUp); overlay.remove(); onApply(curHex); });
  overlay.addEventListener('click', e => { if (e.target === overlay) { window.removeEventListener('mousemove', onMouseMove); window.removeEventListener('mouseup', onMouseUp); overlay.remove(); } });

  _drawColorWheel(wheelCanvas, pickL);
  positionDot();
  updatePreview();
}

// ── splash screen ──────────────────────────────────────────────────────────
// How long the splash is guaranteed to stay up. Data loading now runs alongside
// it, so this is the floor on launch time rather than something added to it.
//
// 900ms was too tight to be a splash: the entrance animations all land by ~600ms,
// so the last of them (the READY line) had barely settled before the whole thing
// zoomed out — five things happening at once and then gone, which reads as choppy
// rather than fast. The CSS delays now run out to 1.9s (READY is last in, at 1.66s)
// and this holds long enough to let them finish and sit for a beat. Ceiling is the
// inline escape hatch in index.html, which dismisses at 2600ms whatever happens here.
const SPLASH_MIN_MS = 2200;
// Reduced motion strips every splash animation to nothing, so the long hold would
// just be two seconds of a static screen. Those users get the old short launch.
const SPLASH_MIN_MS_REDUCED = 800;
// Long enough for the exit animation to play out before the node is torn down.
// Must stay ahead of the .dismiss animation duration in style.css.
const SPLASH_EXIT_MS = 760;

function runSplash() {
  return new Promise(resolve => {
    const el        = document.getElementById('splash-screen');
    if (!el) return resolve();

    let done = false;

    const toggleBtn = document.getElementById('splash-anim-toggle');

    const startAnim = () => el.classList.add('splash-glitch-on');
    const stopAnim  = () => el.classList.remove('splash-glitch-on');

    const animPref = localStorage.getItem('splashAnim');
    const animOn   = animPref !== 'false';
    if (animOn) startAnim();

    if (toggleBtn) {
      toggleBtn.textContent = animOn ? '✦ hide effects' : '✦ show effects';
      toggleBtn.addEventListener('click', e => {
        e.stopPropagation();
        const currently = el.classList.contains('splash-glitch-on');
        if (currently) {
          stopAnim();
          localStorage.setItem('splashAnim', 'false');
          toggleBtn.textContent = '✦ show effects';
        } else {
          localStorage.setItem('splashAnim', 'true');
          toggleBtn.textContent = '✦ hide effects';
          startAnim();
        }
      });
    }

    const finish = () => {
      if (done) return;
      done = true;
      stopAnim();
      el.classList.add('dismiss');
      // Resolve as the fade STARTS, not after it. Boot awaits this promise, so
      // waiting out the 450ms fade put it on the critical path for no reason —
      // the fade can finish while the app is already loading behind it.
      resolve();
      // Must outlast the exit animation, or the node is torn down mid-zoom.
      setTimeout(() => { if (el.parentNode) el.remove(); }, SPLASH_EXIT_MS);
    };
    // Minimum display time, not a fixed wait. This used to be 4200ms while the
    // inline escape hatch in index.html independently hid the splash at 2600ms —
    // each with its own `done` flag, so the inline dismissal never released this
    // promise. The result was ~2s of blank screen after the splash had gone,
    // before any data loading started, and a ~4.9s launch.
    setTimeout(finish, _reduceMotion() ? SPLASH_MIN_MS_REDUCED : SPLASH_MIN_MS);
    el.addEventListener('click', finish, { once: true });
    setTimeout(() => { if (!done) { done = true; if (el.parentNode) el.remove(); resolve(); } }, 6000);
  });
}

// ── render ─────────────────────────────────────────────────────────────────
const ANIM_CLASSES = ['anim-slide-right','anim-slide-left','anim-fade-up','anim-zoom-in','anim-zoom-out'];

// Selectors for every "card / row" element that should stagger in on page load.
// Delays are injected inline. Wallet rows fade without moving their bordered edges.
const STAGGER_SEL = [
  '.dawg-section-card',
  '.dawg-balance-card',
  '.dawg-overview-card',
  '.dawg-breakdown-card',
  '.dawg-due-tile',
  '.dawg-txn-row',
  '.dawg-goal-row',
  '.ledger-row',
  '.bill-card',
  '.goal-card',
  '.debt-acct-card',
  '.budget-row',
  '.ret-acct-card',
  '.ret-dash-card',
  '.ret-proj-card',
  '.pw-txn-row',
  '.acct-row',
  '.challenge-card',
  '.form-card',
  '.acct-settings-card',
  '.week-tracker',
  '.ibp-card',
  '.budget-suggest-banner',
].join(',');

// Same cascade as the accounts page: fade + slide-in from left, staggered 50ms per item
function _applyStagger(container) {
  const root = container || document.getElementById('main-content');
  if (!root) return;
  root.querySelectorAll(STAGGER_SEL).forEach((el, i) => {
    const delay = (Math.min(i, 8) * 0.05).toFixed(2);
    const animation = el.classList.contains('daily-account-row') ? 'accountRowFade' : 'acctRowIn';
    el.style.animation = `${animation} .3s cubic-bezier(.22,1,.36,1) ${delay}s both`;
  });
}

function _applyPageTransition(main, oldHTML, transType) {
  // In-place re-render (e.g. editing/deleting a ledger row): no scroll reset, no animation.
  // The caller restores scrollTop after render() so the user stays where they were.
  if (transType === 'none') { _pageTransition = 'fade'; return; }
  // Always reset scroll to top on every navigation
  main.scrollTop = 0;
  // Reset global flag immediately so re-entrant calls default to fade
  _pageTransition = 'fade';

  const isSlide = (transType === 'slide-right' || transType === 'slide-left') && oldHTML && oldHTML.trim();

  if (transType?.startsWith('zoom') && _reduceMotion()) { main.classList.remove(...ANIM_CLASSES); return; }
  if (!isSlide) {
    // Non-slide: use existing CSS animation class approach
    main.classList.remove(...ANIM_CLASSES);
    void main.offsetWidth;
    if      (transType === 'zoom-in')  main.classList.add('anim-zoom-in');
    else if (transType === 'zoom-out') main.classList.add('anim-zoom-out');
    else                               main.classList.add('anim-fade-up');
    // *** Critical: strip the class once the animation ends so overflow:hidden
    // from anim-zoom-in/out never persists and blocks scrolling ***
    main.addEventListener('animationend', () => main.classList.remove(...ANIM_CLASSES), { once: true });
    // Stagger cards/rows in — runs in same JS task so browser paints initial
    // opacity:0 state before the animation begins (no flash)
    _applyStagger();
    return;
  }

  // ── True dual-panel slide ──────────────────────────────────────────────────
  // Two root problems with naive approaches:
  //   1. Setting main.innerHTML = newHTML fires a paint of the new page before
  //      the track is built → user sees a flash of the new content.
  //   2. void offsetWidth doesn't guarantee the browser commits a frame with the
  //      initial transform before the transition starts → abrupt snap.
  //
  // Fix:
  //   • Move the already-rendered new-content nodes (don't copy via innerHTML)
  //     into the incoming panel so the browser never paints new content solo.
  //   • Use double-rAF so frame 1 commits old-content-visible initial state,
  //     frame 2 kicks off the CSS transition → guaranteed smooth start.

  const isRight = transType === 'slide-right';
  const dur     = 340;
  const ease    = 'cubic-bezier(0.22, 1, 0.36, 1)';
  const newHTML = main.innerHTML;           // capture for cleanup restore
  _slidePendingHTML = newHTML;
  // Use clientHeight without forcing a reflow via offsetHeight;
  // fall back to window.innerHeight if main hasn't painted yet
  const trackH  = main.clientHeight || window.innerHeight;

  // ── Build the incoming (new) panel by MOVING live nodes out of main ────────
  // This means the browser never gets a chance to paint main.innerHTML = newHTML
  // directly — those nodes go straight into the panel without an intermediate paint.
  const newPanel = document.createElement('div');
  newPanel.className='page-slide-panel';
  newPanel.style.cssText = 'width:50%;flex-shrink:0;height:100%;overflow:hidden;';
  while (main.firstChild) newPanel.appendChild(main.firstChild);

  // ── Build the outgoing (old) panel from the captured HTML string ───────────
  const oldPanel = document.createElement('div');
  oldPanel.className='page-slide-panel';
  oldPanel.inert=true;
  oldPanel.setAttribute('aria-hidden','true');
  oldPanel.style.cssText = 'width:50%;flex-shrink:0;height:100%;overflow:hidden;';
  oldPanel.innerHTML = oldHTML;

  // ── Assemble 200%-wide flex track ─────────────────────────────────────────
  // isRight: [old | new], initial translateX(0)   → final translateX(-50%)
  // isLeft:  [new | old], initial translateX(-50%) → final translateX(0)
  const track = document.createElement('div');
  track.style.cssText = `display:flex;width:200%;height:${trackH}px;will-change:transform;transform:${isRight ? 'translateX(0)' : 'translateX(-50%)'};`;
  track.appendChild(isRight ? oldPanel : newPanel);
  track.appendChild(isRight ? newPanel : oldPanel);

  main.style.overflow = 'hidden';
  main.appendChild(track);

  // Stagger items in as the panel slides in — same cascade as accounts page.
  // This fires once here. Cleanup will freeze (not restart) the animations.
  _applyStagger(newPanel);

  // ── Double-rAF: commit initial transform before CSS transition fires ────────
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      track.style.transition = `transform ${dur}ms ${ease}`;
      track.style.transform  = isRight ? 'translateX(-50%)' : 'translateX(0)';
    });
  });

  // ── After animation: freeze stagger styles then move nodes (no innerHTML flash) ─
  _slideCleanupTimer = setTimeout(() => {
    _slideCleanupTimer = null;
    _slidePendingHTML  = null;
    // Clear inline animation so items stay at their final rendered state
    // (animation:none removes fill-mode, leaving element at natural opacity:1)
    newPanel.querySelectorAll(STAGGER_SEL).forEach(el => { el.style.animation = ''; });
    const frag = document.createDocumentFragment();
    while (newPanel.firstChild) frag.appendChild(newPanel.firstChild);
    main.innerHTML = '';
    main.style.overflow = '';
    main.appendChild(frag);
    attachHandlers();
    updateBillBadge();
    updateNotesBadge();
    updateDawgTopbar();
  }, dur + 84);
}

// Re-render the current tab without scrolling back to the top or replaying the page
// animation — used for in-place mutations (ledger edit/delete) so the user keeps position.
function rerenderKeepScroll() {
  const main = document.getElementById('main-content');
  const y = main ? main.scrollTop : 0;
  _pageTransition = 'none';
  render();
  const m2 = document.getElementById('main-content');
  if (m2) m2.scrollTop = y;
}

// Existing non-native accordions share the same reveal timing as native details.
function _haloReveal(panel, open, display = '') {
  if(!panel)return;
  const prior=_haloReveals.get(panel), current=panel.getBoundingClientRect().height;
  prior?.animation.cancel();
  const overflow=prior?.overflow ?? panel.style.overflow;
  if(document.body.classList.contains('fx-reduced') || matchMedia('(prefers-reduced-motion: reduce)').matches) {
    panel.style.display=display;panel.style.overflow=overflow;_haloReveals.delete(panel);return;
  }
  panel.style.display='block';panel.style.overflow='hidden';
  const full=panel.scrollHeight;
  const animation=panel.animate([{height:(prior?current:open?0:full)+'px',opacity:open ? .5 : 1},{height:(open?full:0)+'px',opacity:open?1:.5}],{duration:240,easing:'cubic-bezier(.2,.75,.25,1)'});
  _haloReveals.set(panel,{animation,overflow});
  animation.onfinish=()=>{if(_haloReveals.get(panel)?.animation!==animation)return;panel.style.display=display;panel.style.overflow=overflow;_haloReveals.delete(panel);};
}

// Shared Soft Halo presentation. Existing controls keep their own behavior;
// decorative selections follow their checked/active state and survive re-renders.
function _ensureHaloUI() {
  if (_haloRuntime) { _haloRuntime.queue(); return; }
  const groups = '.entry-type-segments,.entry-status-segments,.ledger-view-tabs,.type-pills,.wk-seg,.data-tabs,.bank-match-modes,.fas-type-row,.home-periods';
  const memory = new Map(), watched = new Set(), details = new WeakMap(), placedKeys = new WeakMap();
  let frame = 0, lastContext = '';
  const reduced = () => document.body.classList.contains('fx-reduced') || matchMedia('(prefers-reduced-motion: reduce)').matches;
  const context = () => `${currentAccountId}:${currentTab}:${showingAccountPicker?'picker':'page'}`;
  const queue = () => { if (!frame) frame=requestAnimationFrame(sync); };
  const resize = new ResizeObserver(queue);
  function watch(el) { if(!watched.has(el)){watched.add(el);resize.observe(el);} }
  function selected(el) {
    return el.matches('[aria-pressed="true"],[aria-selected="true"],.active,.fas-expense-active,.fas-income-active,.fas-transfer-active') || !!el.querySelector('input:checked');
  }
  function place(host, item, key, className, selectedKey, animate, inset=0, scope=context()) {
    let thumb=[...host.children].find(el=>el.classList.contains(className));
    if(!thumb) {thumb=document.createElement('span');thumb.className=className;thumb.setAttribute('aria-hidden','true');host.prepend(thumb);}
    watch(host);
    const known=placedKeys.has(thumb);
    placedKeys.set(thumb,key);
    const animations=thumb.getAnimations();
    if(!item || !host.clientWidth || !host.clientHeight || !item.offsetWidth || !item.offsetHeight) {
      animations.forEach(animation=>animation.cancel());thumb.style.opacity='0';memory.delete(key);return false;
    }
    // Local layout offsets exclude press/zoom/slide transforms. Screen-space
    // rectangles made a moving ancestor distort the indicator's own geometry.
    const pose={x:item.offsetLeft+inset,y:item.offsetTop+inset,w:Math.max(0,item.offsetWidth-inset*2),h:Math.max(0,item.offsetHeight-inset*2)};
    pose.x=Math.max(0,Math.min(pose.x,host.clientWidth-pose.w));
    pose.y=Math.max(0,Math.min(pose.y,host.clientHeight-pose.h));
    const before=memory.get(key);
    const same=before && before.scope===scope && before.selected===selectedKey && ['x','y','w','h'].every(k=>Math.abs(before[k]-pose[k])<.1);
    if(same && known && thumb.style.opacity==='1')return true;
    const slide=animate && before && before.scope===scope && (before.selected!==selectedKey || (!known && before.visual)) && before.hostWidth===host.clientWidth && before.hostHeight===host.clientHeight && !reduced();
    let from=before?.visual || before;
    if(slide && animations.length) {
      const style=getComputedStyle(thumb),matrix=new DOMMatrix(style.transform);
      from={x:matrix.m41,y:matrix.m42,w:parseFloat(style.width),h:parseFloat(style.height)};
    }
    animations.forEach(animation=>animation.cancel());
    const transform=`translate(${pose.x}px,${pose.y}px)`;
    thumb.style.transform=transform;thumb.style.width=pose.w+'px';thumb.style.height=pose.h+'px';thumb.style.opacity='1';
    // A single animation owns motion. Initial placement, page entry, account
    // changes and resizing snap to the correct box before it becomes visible.
    if(slide)thumb.animate([{transform:`translate(${from.x}px,${from.y}px)`,width:from.w+'px',height:from.h+'px'},{transform,width:pose.w+'px',height:pose.h+'px'}],{duration:240,easing:'cubic-bezier(.2,.75,.25,1)'});
    memory.set(key,{...pose,scope,selected:selectedKey,hostWidth:host.clientWidth,hostHeight:host.clientHeight});
    if(memory.size>128)memory.delete(memory.keys().next().value);
    return true;
  }
  function navigation() {
    const nav=document.getElementById('dawg-bottom-nav');
    if(!nav)return;
    const item=showingAccountPicker?null:nav.querySelector(`.dawg-nav-btn[data-tab="${currentTab}"]`) || nav.querySelector('.dawg-nav-center-btn');
    nav.querySelectorAll('.dawg-nav-btn').forEach(button=>{const active=button===item;if(button.classList.contains('halo-nav-current')!==active)button.classList.toggle('halo-nav-current',active);});
    // Navigation may glide between destinations, but never across accounts or
    // from the hidden Accounts overview's uninitialized position.
    place(nav,item,'navigation','halo-nav-thumb',item?.dataset.tab,true,3,`${currentAccountId}:${showingAccountPicker?'picker':'page'}`);
  }
  function controls(root, animate) {
    root.querySelectorAll(groups).forEach((group,index)=>{
      const items=[...group.children].filter(el=>el.matches('button,label'));
      if(!items.length)return;
      if(!group.classList.contains('halo-group'))group.classList.add('halo-group');
      const item=items.find(selected);
      items.forEach(button=>{const active=button===item;if(button.classList.contains('halo-choice-active')!==active)button.classList.toggle('halo-choice-active',active);});
      const name=group.id || group.className.replace(/\bhalo-(?:group|ready)\b/g,'').trim();
      const key=`${context()}:${name}:${index}`;
      const ready=place(group,item,key,'halo-selection',items.indexOf(item),animate);
      if(group.classList.contains('halo-ready')!==ready)group.classList.toggle('halo-ready',ready);
    });
    root.querySelectorAll('.daily-page details,.overview-page details').forEach(el=>{
      if(!el.matches('.ledger-row-actions,.row-actions') && !el.classList.contains('halo-disclosure'))el.classList.add('halo-disclosure');
    });
  }
  function capture(root) {
    // Ledger redraws replace the tab nodes. Carry the current animated position,
    // rather than its last destination, into the replacement controls.
    root.querySelectorAll('.halo-selection').forEach(thumb=>{
      const key=placedKeys.get(thumb),entry=memory.get(key);
      if(!entry || !thumb.getAnimations().length)return;
      const style=getComputedStyle(thumb),matrix=new DOMMatrix(style.transform);
      entry.visual={x:matrix.m41,y:matrix.m42,w:parseFloat(style.width),h:parseFloat(style.height)};
    });
  }
  function prepare(root) {
    const scope=context(), animate=lastContext===scope;
    navigation();controls(root,animate);lastContext=scope;SpendingMeters.mount(root);
  }
  function sync() {
    frame=0;
    for(const el of watched)if(!el.isConnected){resize.unobserve(el);watched.delete(el);}
    const scope=context(), animate=lastContext===scope;
    navigation();
    // Only the live incoming panel can change size during a slide. Its local
    // offsets remain valid while the track moves; outgoing HTML stays untouched.
    const incoming=document.querySelector('#main-content .page-slide-panel:not([aria-hidden="true"])');
    if(_slidePendingHTML) {if(incoming)controls(incoming,animate);}
    else controls(document,animate);
    lastContext=scope;SpendingMeters.mount(document);
  }
  // Animate native disclosures without replacing their summary, inputs, focus
  // order or toggle events. Reduced-motion users retain native instant toggles.
  document.addEventListener('click',event=>{
    const summary=event.target.closest('summary');
    const el=summary?.parentElement;
    if(!el?.matches('details.halo-disclosure') || event.defaultPrevented || event.target.closest('button,input,select,a'))return;
    if(reduced())return;
    event.preventDefault();
    const prior=details.get(el), open=prior?!prior.open:!el.open;
    const height=el.getBoundingClientRect().height;
    prior?.animation.cancel();
    el.open=true;
    const end=open?el.getBoundingClientRect().height:summary.getBoundingClientRect().height+el.clientTop*2;
    el.style.overflow='hidden';
    const animation=el.animate([{height:height+'px'},{height:end+'px'}],{duration:240,easing:'cubic-bezier(.2,.75,.25,1)'});
    details.set(el,{open,animation});
    animation.onfinish=()=>{if(details.get(el)?.animation!==animation)return;el.open=open;el.style.overflow='';details.delete(el);queue();};
  });
  document.addEventListener('change',queue);
  document.addEventListener('click',queue);
  window.addEventListener('resize',queue);
  document.fonts?.ready.then(queue);
  const observer=new MutationObserver(queue);
  observer.observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['class','aria-pressed','aria-selected','open','disabled']});
  _haloRuntime={queue,prepare,capture};queue();
}

function render() {
  if (_overviewSparkCleanup) { _overviewSparkCleanup(); _overviewSparkCleanup = null; }
  if (spendingChart) { spendingChart.destroy(); spendingChart = null; }
  if (_insightsChart) { _insightsChart.destroy(); _insightsChart = null; }
  const main = document.getElementById('main-content');
  const appEl = document.getElementById('app');
  appEl?.classList.add('daily-ui');
  _ensureHaloUI();
  main.dataset.page = showingAccountPicker ? 'wallet' : currentTab;

  // Cancel any still-running slide cleanup from a previous transition.
  // Restore the last incoming page before capturing/rendering the next one.
  // Doing this after the new markup was written replaced the requested page.
  if (_slideCleanupTimer) {
    clearTimeout(_slideCleanupTimer);
    _slideCleanupTimer = null;
    if (_slidePendingHTML !== null) {
      const _m = document.getElementById('main-content');
      if (_m) { _m.style.overflow = ''; _m.innerHTML = _slidePendingHTML; }
      _slidePendingHTML = null;
    }
  }

  _haloRuntime.capture(main);
  // Capture old content + transition type BEFORE overwriting innerHTML
  const _oldHTML   = main ? main.innerHTML : '';
  const _transType = _pageTransition;

  if (showingAccountPicker) {
    appEl?.classList.add('picker-mode');
    main.innerHTML = renderAccountPicker();
    main.firstElementChild?.classList.add('daily-page');
    _haloRuntime.prepare(main);
    _applyPageTransition(main, _oldHTML, _transType);
    let accountOpening = false;
    document.querySelectorAll('.acct-row').forEach(tile => {
      const figure=tile.querySelector('[data-wallet-balance]');
      if(figure)animateAccountBalance(figure,tile.dataset.id,Number(figure.dataset.walletBalance));
      tile.addEventListener('click', async () => {
        if (accountOpening) return;
        accountOpening = true;
        _navPush();
        _pageTransition = 'zoom-in';
        showingAccountPicker = false;        // set BEFORE switchAccount so its render() sees correct state
        await api.switchAccount(tile.dataset.id); // internally calls render() — no extra call needed
      });
    });
    document.getElementById('wallet-manage-btn')?.addEventListener('click', () => { showingAccountPicker = false; showTab('accounts'); });
    document.getElementById('acct-force-update-btn')?.addEventListener('click', () => _showUpdateTerminal());
    document.getElementById('acct-qa-btn')?.addEventListener('click', _showFastAdd);
    document.querySelectorAll('input:not([type="radio"]):not([type="checkbox"]):not([type="color"]):not([type="range"]):not([type="date"])').forEach(el => el.setAttribute('enterkeyhint', 'done'));
    _runCountUps(main);  // roll the Net Worth total
    updateDawgTopbar();
    return;
  }

  appEl?.classList.remove('picker-mode');

  // For slide transitions _applyPageTransition will move the live nodes out of
  // main into the sliding track — so main.innerHTML must already contain the
  // new content when it's called, but the browser must NOT have painted it yet.
  // All of this is synchronous JS, so no intermediate paint occurs.
  switch (currentTab) {
    case 'dashboard': main.innerHTML = renderDashboardDawg(); break;
    case 'add':       main.innerHTML = renderAdd();       break;
    case 'ledger':    main.innerHTML = renderLedger();    break;
    case 'weekly':    main.innerHTML = renderWeekly();    break;
    case 'bills':     main.innerHTML = renderBills();     break;
    case 'insights':  main.innerHTML = renderInsights();  break;
    case 'breakdown': main.innerHTML = renderBreakdown(); break;
    case 'report':    main.innerHTML = renderReport();    break;
    case 'debt':      main.innerHTML = renderDebt();      break;
    case 'goals':     main.innerHTML = renderGoals();     break;
    case 'import':    main.innerHTML = renderImport();    break;
    case 'budgets':     main.innerHTML = renderBudgets();     break;
    case 'challenges':  main.innerHTML = renderChallenges();  break;
    case 'retirement':  main.innerHTML = renderRetirement();  break;
    case 'accounts':    main.innerHTML = renderAccounts();    break;
    case 'notes':     main.innerHTML = renderNotes();     break;
    case 'wrapped':   main.innerHTML = renderWrapped();   break;
    case 'settings':  main.innerHTML = renderSettings();  break;
    case 'about':     main.innerHTML = renderAbout();     break;
  }
  const surface = main.firstElementChild;
  if (surface && !surface.classList.contains('overview-page')) {
    surface.classList.add('daily-page');
    if (!surface.querySelector('h1')) {
      const title = currentTab === 'retirement' ? 'Retirement'
        : currentTab === 'wrapped' ? 'Year in review'
        : _currentAcct()?.name || 'Overview';
      const subtitle = currentTab === 'retirement' ? 'Accounts and contributions'
        : currentTab === 'wrapped' ? 'Your recorded money, in perspective'
        : _isDebtAcct(_currentAcct()) ? 'Balance and payoff'
        : RETIRE_TYPES.includes(_currentAcct()?.type) ? 'Portfolio and contributions' : 'Monthly overview';
      surface.insertAdjacentHTML('afterbegin', `<header class="daily-page-heading"><h1 class="page-title">${_escHtml(title)}</h1><p class="page-sub">${subtitle}</p></header>`);
    }
  }
  _haloRuntime.prepare(main);
  _applyPageTransition(main, _oldHTML, _transType);
  if (!_slidePendingHTML) attachHandlers(); // slide transition calls attachHandlers() in its own cleanup; skip here to avoid attaching twice
  updateBillBadge();
  updateNotesBadge();
  updateDawgTopbar();
  // Negative balance warning — show once per session when dashboard is visible
  if (currentTab === 'dashboard' && !_shownNegativePopup) {
    const _curD  = state.accounts?.find(a => a.id === currentAccountId);
    const _isDbt = _curD?.type === 'credit' || _curD?.type === 'loan';
    if (!_isDbt) {
      const { income: _i, expense: _e } = totals();
      if ((state.startingBalance || 0) + _i - _e < 0) {
        _shownNegativePopup = true;
        setTimeout(showNegativeBalancePopup, 350); // slight delay so page renders first
      }
    }
  }
  // Show "Done" checkmark on mobile keyboard for all text/number inputs
  document.querySelectorAll('input:not([type="radio"]):not([type="checkbox"]):not([type="color"]):not([type="range"]):not([type="date"])').forEach(el => el.setAttribute('enterkeyhint', 'done'));
}

// ── DAWG sparkline data ────────────────────────────────────────────────────
function getDawgSparklineData(range, maxDateStr = null) {
  // When browsing a past month, cap the graph at the end of that month
  const now = maxDateStr ? new Date(maxDateStr + 'T00:00:00') : new Date();
  now.setHours(0,0,0,0);
  let cutoff = null;
  if      (range === '1w') { cutoff = new Date(now); cutoff.setDate(now.getDate() - 7); }
  else if (range === '1m') { cutoff = new Date(now); cutoff.setMonth(now.getMonth() - 1); }
  else if (range === '3m') { cutoff = new Date(now); cutoff.setMonth(now.getMonth() - 3); }
  else if (range === '6m') { cutoff = new Date(now); cutoff.setMonth(now.getMonth() - 6); }
  else if (range === '1y') { cutoff = new Date(now); cutoff.setFullYear(now.getFullYear() - 1); }
  const allTxns = [...state.transactions].sort((a,b) => a.date.localeCompare(b.date));
  if (!allTxns.length && !state.startingBalance) return { labels:[], data:[] };
  const startDate = cutoff || (allTxns.length ? new Date(allTxns[0].date + 'T00:00:00') : new Date(now));
  const cutoffStr = startDate.toISOString().split('T')[0];
  let runBal = state.startingBalance || 0;
  allTxns.filter(t => t.date < cutoffStr).forEach(t => {
    runBal += t.type === 'income' ? t.amount : -t.amount;
  });
  const deltaMap = {};
  allTxns.filter(t => t.date >= cutoffStr).forEach(t => {
    deltaMap[t.date] = (deltaMap[t.date] || 0) + (t.type === 'income' ? t.amount : -t.amount);
  });
  const labels = [], data = [];
  const d = new Date(startDate);
  while (d <= now) {
    const ds = d.toISOString().split('T')[0];
    runBal += deltaMap[ds] || 0;
    labels.push(ds.slice(5));
    data.push(+runBal.toFixed(2));
    d.setDate(d.getDate() + 1);
  }
  return { labels, data };
}

// ── balance as of date ─────────────────────────────────────────────────────
function balanceAsOf(dateStr) {
  if (_balAsOfCache.ver !== _calcVer) _balAsOfCache = { ver: _calcVer, m: {} };
  if (dateStr in _balAsOfCache.m) return _balAsOfCache.m[dateStr];
  const summary = accountBalanceSummary(state.transactions, state.startingBalance, dateStr);
  const bal = summary.available;
  _balAsOfCache.m[dateStr] = bal;
  return bal;
}

// ── Retirement account dashboard ───────────────────────────────────────────
function renderRetirementDashboard(acct) {
  const bal      = _retireBalance(acct.id);
  const ytd      = _ytdContributions(acct.id);
  const lim      = RETIRE_LIMITS[acct.type] || { base: 6000, label: acct.type };
  const curYear  = new Date().getFullYear();
  const age      = acct.birthYear ? curYear - parseInt(acct.birthYear) : null;
  const annualLimit = (age && age >= (lim.catchupAge || 50) && lim.catchup) ? lim.catchup : lim.base;
  const pct      = annualLimit > 0 ? Math.min(ytd / annualLimit * 100, 100) : 0;
  const bar      = _boostBar(pct);
  const isOver   = ytd > annualLimit;
  const remaining = Math.max(0, annualLimit - ytd);
  const RETIRE_COLORS = { roth_ira:'#7c6fff', traditional_ira:'#5b8de8', '401k':'#32d74b', hsa:'#2dd4bf' };
  const color    = RETIRE_COLORS[acct.type] || 'var(--accent)';
  const typeName = lim.label;

  // All-time contributions (all income transactions ever)
  const d = JSON.parse(localStorage.getItem(accountDataKey(acct.id)) || '{}');
  const allTxns  = d.transactions || [];
  const startBal = parseFloat(d.startingBalance) || 0;
  const allTimeContribs = allTxns.filter(t => t.type === 'income').reduce((s, t) => s + t.amount, 0);
  const totalInvested   = startBal + allTimeContribs;
  const growth          = Math.max(0, bal - totalInvested);

  // Projection using FV formula: compounds existing balance + ongoing contributions
  const rate    = (acct.expectedReturn != null ? acct.expectedReturn : 7) / 100 / 12;
  const retAge  = 65;
  const curAge  = age || 35;
  const months  = Math.max(0, (retAge - curAge) * 12);
  // Estimate monthly contribution from paycheck settings, falling back to annualised YTD
  let monthlyContrib = 0;
  const linkedAcct = state.accounts.find(a => a.id === acct.linkedPaycheckAcctId);
  if (linkedAcct?.paySchedule?.enabled) {
    const ps = linkedAcct.paySchedule;
    const gross = ps.grossAmount || 0;
    const periodsPerYear = { weekly:52, biweekly:26, semimonthly:24, monthly:12 }[ps.frequency] || 26;
    const empPerCheck   = (gross * (acct.myContribPct    || 0) / 100) + (acct.myContribAmt    || 0);
    const matchPerCheck = (gross * (acct.employerMatchPct || 0) / 100) + (acct.employerMatchAmt || 0);
    monthlyContrib = (empPerCheck + matchPerCheck) * periodsPerYear / 12;
  } else if (acct.contribSchedule?.enabled && acct.contribSchedule.amount) {
    const cs = acct.contribSchedule;
    const periodsPerYear = { weekly:52, biweekly:26, semimonthly:24, monthly:12 }[cs.frequency] || 12;
    monthlyContrib = cs.amount * periodsPerYear / 12;
  } else if (ytd > 0) {
    // Annualise YTD: divide by months elapsed so far this year
    const monthsElapsed = new Date().getMonth() + 1;
    monthlyContrib = (ytd / monthsElapsed);
  }
  let projected = bal;
  if (months > 0) {
    if (rate > 0) {
      const growth = Math.pow(1 + rate, months);
      projected = bal * growth + monthlyContrib * (growth - 1) / rate;
    } else {
      projected = bal + monthlyContrib * months;
    }
  }

  // Recent contributions (last 5 income txns)
  const recentContribs = allTxns
    .filter(t => t.type === 'income')
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 5);
  const recentRows = recentContribs.map(t => `
    <div class="ret-dash-contrib-row">
      <span class="ret-dash-contrib-date">${t.date}</span>
      <span class="ret-dash-contrib-desc">${_escHtml(t.description || 'Contribution')}</span>
      <span class="ret-dash-contrib-amt" style="color:var(--success)">+${fmt(t.amount)}</span>
    </div>`).join('');

  // Employer match card
  const hasMatch = acct.myContribPct != null || acct.employerMatchPct != null;
  const myPct    = parseFloat(acct.myContribPct)     || 0;
  const empPct   = parseFloat(acct.employerMatchPct) || 0;
  const matchHtml = hasMatch ? `
    <div class="ret-dash-card">
      <div class="ret-dash-card-title">Contribution Split</div>
      <div class="ret-dash-match-rows">
        ${acct.myContribPct != null ? `<div class="ret-dash-match-row">
          <span class="ret-dash-match-lbl">My Contribution</span>
          <span class="ret-dash-match-val">${myPct}%</span>
        </div>` : ''}
        ${acct.employerMatchPct != null ? `<div class="ret-dash-match-row">
          <span class="ret-dash-match-lbl">Employer Match</span>
          <span class="ret-dash-match-val" style="color:var(--success)">${empPct}%</span>
        </div>` : ''}
        ${(acct.myContribPct != null && acct.employerMatchPct != null) ? `<div class="ret-dash-match-row ret-dash-match-total">
          <span class="ret-dash-match-lbl">Total Effective Rate</span>
          <span class="ret-dash-match-val">${(myPct + empPct).toFixed(1)}%</span>
        </div>` : ''}
      </div>
    </div>` : '';

  return `<div class="dawg-page ret-dash-page">
    <div class="ret-dash-hero" style="--ret-color:${color};position:relative">
      <button class="dash-acct-edit-btn" id="dash-acct-edit" title="Edit account settings">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
      </button>
      <div class="ret-dash-hero-glow"></div>
      <div class="ret-dash-acct-type" style="color:${color}">${typeName}</div>
      <div class="ret-dash-balance">${fmt(bal)}</div>
      <div class="ret-dash-bal-lbl">Portfolio Value</div>
      ${growth > 0 ? `<div class="ret-dash-growth-chip">
        <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:middle;margin-right:3px"><polyline points="23 6 13.5 15.5 8.5 10.5 1 18"/><polyline points="17 6 23 6 23 12"/></svg>
        +${fmt(growth)} growth
      </div>` : ''}
      <div class="dawg-sparkline-wrap ret-spark-wrap"><canvas id="dawg-sparkline"></canvas></div>
      <div class="dawg-time-btns ret-time-btns">
        <span class="dawg-tbtn-pill"></span>
        <button class="dawg-tbtn" data-range="1w">1W</button>
        <button class="dawg-tbtn dawg-tbtn-active" data-range="1m">1M</button>
        <button class="dawg-tbtn" data-range="3m">3M</button>
        <button class="dawg-tbtn" data-range="6m">6M</button>
        <button class="dawg-tbtn" data-range="1y">1Y</button>
        <button class="dawg-tbtn" data-range="all">ALL</button>
      </div>
    </div>

    <div class="ret-dash-grid">
      <div class="ret-dash-stat">
        <div class="ret-dash-stat-val">${fmt(totalInvested)}</div>
        <div class="ret-dash-stat-lbl">Total Invested</div>
      </div>
      <div class="ret-dash-stat">
        <div class="ret-dash-stat-val" style="color:${color}">${fmt(ytd)}</div>
        <div class="ret-dash-stat-lbl">${curYear} Contributions</div>
      </div>
      <div class="ret-dash-stat">
        <div class="ret-dash-stat-val">${fmt(remaining)}</div>
        <div class="ret-dash-stat-lbl">Limit Remaining</div>
      </div>
      <div class="ret-dash-stat">
        <div class="ret-dash-stat-val" style="color:var(--success)">${fmt(projected)}</div>
        <div class="ret-dash-stat-lbl">Projected @ ${retAge}</div>
      </div>
    </div>

    ${matchHtml}

    <div class="ret-dash-card">
      <div class="ret-dash-card-title">${curYear} IRS Limit</div>
      <div class="ret-dash-limit-row">
        <span class="ret-dash-limit-pct">${pct.toFixed(0)}%</span>
        <span class="ret-dash-limit-frac${isOver ? ' ret-over' : ''}">${fmt(ytd)} / ${fmt(annualLimit)}</span>
      </div>
      <div class="ret-bar-wrap"><div class="ret-bar" style="width:${bar}%;background:${isOver ? 'var(--danger)' : color}"></div></div>
      <div class="ret-contrib-remain" style="margin-top:5px">${isOver
        ? '<span style="color:var(--danger);font-weight:700">Over limit — consult a tax advisor</span>'
        : fmt(remaining) + ' remaining this year'}</div>
    </div>

    <div class="ret-dash-card">
      <div class="ret-dash-card-title">Recent Contributions</div>
      ${recentRows || '<p style="font-size:.82rem;color:var(--muted);text-align:center;padding:16px 0">No contributions recorded yet.</p>'}
    </div>

    <button class="ret-add-btn" id="ret-dash-add-contrib" style="margin-top:4px">
      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:middle;margin-right:5px"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="16"/><line x1="8" y1="12" x2="16" y2="12"/></svg>Add Contribution
    </button>
  </div>`;
}

// ── Dashboard tile layout ──────────────────────────────────────────────────
const DASH_TILE_META = {
  'budget-week':    { label: 'Weekly Limit',         icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/><circle cx="12" cy="16" r="3"/></svg>` },
  'budget-day':     { label: 'Dynamic Daily Limit',  icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/></svg>` },
  'breakdown':      { label: 'Spending Breakdown',   icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="6" x2="15" y2="6"/><line x1="3" y1="18" x2="9" y2="18"/></svg>` },
  'goals':          { label: 'Savings Goals',        icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/></svg>` },
  'transactions':   { label: 'Recent Transactions',  icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="5" width="20" height="14" rx="2"/><line x1="2" y1="10" x2="22" y2="10"/></svg>` },
  'networth':       { label: 'Net Worth',            icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="22 7 13.5 15.5 8.5 10.5 2 17"/><polyline points="16 7 22 7 22 13"/></svg>` },
  'bills-upcoming': { label: 'Upcoming Bills',       icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="9" y1="13" x2="15" y2="13"/><line x1="9" y1="17" x2="12" y2="17"/></svg>` },
  'debt-summary':   { label: 'Debt Summary',         icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="1" y="4" width="22" height="16" rx="2"/><line x1="1" y1="10" x2="23" y2="10"/></svg>` },
  'weekly-plan':    { label: 'Weekly Plan Snapshot', icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>` },
  'budgets-cats':   { label: 'Category Budgets',     icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/><line x1="1" y1="14" x2="7" y2="14"/><line x1="9" y1="8" x2="15" y2="8"/><line x1="17" y1="16" x2="23" y2="16"/></svg>` },
  'monthly-stats':  { label: 'Monthly Stats',        icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>` },
  'gambling':       { label: 'Gambling Tracker',     icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="4"/><circle cx="8" cy="8" r="1" fill="currentColor"/><circle cx="16" cy="8" r="1" fill="currentColor"/><circle cx="8" cy="16" r="1" fill="currentColor"/><circle cx="16" cy="16" r="1" fill="currentColor"/><circle cx="12" cy="12" r="1" fill="currentColor"/></svg>` },
  'quick-add':      { label: 'Quick Add',            icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="16"/><line x1="8" y1="12" x2="16" y2="12"/></svg>` },
};
const DEFAULT_DASH_LAYOUT = [
  { id: 'budget-week',    size: 'half', visible: true  },
  { id: 'budget-day',     size: 'half', visible: true  },
  { id: 'breakdown',      size: 'full', visible: true  },
  { id: 'gambling',       size: 'full', visible: true  },
  { id: 'goals',          size: 'full', visible: true  },
  { id: 'transactions',   size: 'full', visible: true  },
  { id: 'networth',       size: 'full', visible: false },
  { id: 'bills-upcoming', size: 'full', visible: true  },
  { id: 'debt-summary',   size: 'full', visible: false },
  { id: 'weekly-plan',    size: 'half', visible: false },
  { id: 'budgets-cats',   size: 'full', visible: false },
  { id: 'monthly-stats',  size: 'half', visible: false },
  { id: 'quick-add',      size: 'half', visible: false },
];
const DASH_PRESETS = {
  default:  [
    { id:'budget-week',    size:'half', visible:true  }, { id:'budget-day',     size:'half', visible:true  },
    { id:'breakdown',      size:'full', visible:true  }, { id:'gambling',       size:'full', visible:true  },
    { id:'goals',          size:'full', visible:true  },
    { id:'transactions',   size:'full', visible:true  },
    { id:'networth',       size:'full', visible:false }, { id:'bills-upcoming', size:'full', visible:false },
    { id:'debt-summary',   size:'full', visible:false }, { id:'weekly-plan',    size:'half', visible:false },
    { id:'budgets-cats',   size:'full', visible:false }, { id:'monthly-stats',  size:'half', visible:false },
    { id:'quick-add',      size:'half', visible:false },
  ],
  budget: [
    { id:'budget-week',    size:'full', visible:true  }, { id:'budget-day',     size:'full', visible:true  },
    { id:'breakdown',      size:'full', visible:true  }, { id:'budgets-cats',   size:'full', visible:true  },
    { id:'weekly-plan',    size:'half', visible:true  }, { id:'gambling',       size:'full', visible:true  },
    { id:'monthly-stats',  size:'half', visible:true  }, { id:'transactions',   size:'half', visible:true  },
    { id:'goals',          size:'half', visible:true  }, { id:'bills-upcoming', size:'full', visible:false },
    { id:'networth',       size:'full', visible:false }, { id:'debt-summary',   size:'full', visible:false },
    { id:'quick-add',      size:'half', visible:false },
  ],
  compact: [
    { id:'budget-week',    size:'half', visible:true  }, { id:'budget-day',     size:'half', visible:true  },
    { id:'weekly-plan',    size:'half', visible:true  }, { id:'monthly-stats',  size:'half', visible:true  },
    { id:'quick-add',      size:'half', visible:true  }, { id:'gambling',       size:'full', visible:true  },
    { id:'bills-upcoming', size:'half', visible:true  },
    { id:'transactions',   size:'full', visible:true  }, { id:'breakdown',      size:'full', visible:false },
    { id:'goals',          size:'full', visible:false },
    { id:'networth',       size:'full', visible:false }, { id:'budgets-cats',   size:'full', visible:false },
    { id:'debt-summary',   size:'full', visible:false },
  ],
  spending: [
    { id:'breakdown',      size:'full', visible:true  }, { id:'budgets-cats',   size:'full', visible:true  },
    { id:'transactions',   size:'full', visible:true  }, { id:'gambling',       size:'full', visible:true  },
    { id:'budget-week',    size:'half', visible:true  },
    { id:'budget-day',     size:'half', visible:true  }, { id:'monthly-stats',  size:'half', visible:true  },
    { id:'goals',          size:'half', visible:false },
    { id:'networth',       size:'full', visible:false }, { id:'bills-upcoming', size:'full', visible:false },
    { id:'debt-summary',   size:'full', visible:false }, { id:'weekly-plan',    size:'half', visible:false },
    { id:'quick-add',      size:'half', visible:false },
  ],
};
// Curated dashboard for Simple (Tracker) mode: balance card + sparkline stay (baked in),
// plus a lean monthly summary, recent transactions, and quick-add. No budgeting tiles.
const SIMPLE_DASH_LAYOUT = [
  { id: 'monthly-stats',  size: 'full', visible: true  },
  { id: 'gambling',       size: 'full', visible: true  },
  { id: 'transactions',   size: 'full', visible: true  },
  { id: 'quick-add',      size: 'half', visible: true  },
];
function loadDashLayout() {
  if (isSimpleMode()) return SIMPLE_DASH_LAYOUT.map(t => ({...t}));
  const saved = loadSettings().dashLayout;
  if (!saved || !Array.isArray(saved)) return DEFAULT_DASH_LAYOUT.map(t => ({...t}));
  const out = saved.filter(t => DASH_TILE_META[t.id]);
  Object.keys(DASH_TILE_META).forEach(id => {
    if (!out.find(t => t.id === id)) out.push({...(DEFAULT_DASH_LAYOUT.find(d => d.id === id) || { id, size:'full', visible:false })});
  });
  return out;
}
function saveDashLayout(layout) {
  const s = loadSettings(); s.dashLayout = layout; saveSettings(s);
}
function enterDashEditMode() {
  if (document.getElementById('dash-edit-ov')) return;

  // Working copy of layout — includes ALL tiles (visible + hidden)
  let layout = loadDashLayout();
  Object.keys(DASH_TILE_META).forEach(id => {
    if (!layout.find(t => t.id === id))
      layout.push({ id, size: 'full', visible: false });
  });

  // ── SVG helpers ───────────────────────────────────────────────────────────
  const SVG_EXPAND   = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/></svg>`;
  const SVG_COMPRESS = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="4 14 10 14 10 20"/><polyline points="20 10 14 10 14 4"/><line x1="14" y1="10" x2="21" y2="3"/><line x1="3" y1="21" x2="10" y2="14"/></svg>`;
  const SVG_EYE      = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>`;
  const SVG_EYE_OFF  = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>`;
  const SVG_DRAG     = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="9" cy="5" r="1" fill="currentColor"/><circle cx="15" cy="5" r="1" fill="currentColor"/><circle cx="9" cy="12" r="1" fill="currentColor"/><circle cx="15" cy="12" r="1" fill="currentColor"/><circle cx="9" cy="19" r="1" fill="currentColor"/><circle cx="15" cy="19" r="1" fill="currentColor"/></svg>`;

  // ── Overlay shell ─────────────────────────────────────────────────────────
  const ov = document.createElement('div');
  ov.id = 'dash-edit-ov';
  ov.className = 'dash-edit-ov';
  document.body.appendChild(ov);

  // ── Build / rebuild the sheet contents ───────────────────────────────────
  function rebuild() {
    const tilesHtml = layout.filter(t => !(!_isDebtAcct(_currentAcct()) && dashMonth === localMonthKey() && ['budget-week','budget-day'].includes(t.id))).map(t => {
      const meta   = DASH_TILE_META[t.id] || { label: t.id, icon: '' };
      const isFull = t.size === 'full';
      return `
        <div class="dem-tile${t.visible ? '' : ' dem-hidden'}" data-id="${t.id}" data-size="${t.size}">
          <div class="dem-drag-handle" title="Drag to reorder">${SVG_DRAG}</div>
          <div class="dem-tile-body">
            <span class="dem-tile-icon">${meta.icon || ''}</span>
            <span class="dem-tile-name">${meta.label}</span>
            ${!t.visible ? '<span class="dem-hidden-badge">Hidden</span>' : ''}
          </div>
          <div class="dem-tile-ctrls">
            <button class="dem-btn dem-size-btn" data-id="${t.id}" title="${isFull ? 'Make half-width' : 'Make full-width'}">
              ${isFull ? SVG_COMPRESS : SVG_EXPAND}
              <span>${isFull ? 'Full' : 'Half'}</span>
            </button>
            <button class="dem-btn dem-vis-btn${t.visible ? '' : ' dem-vis-off'}" data-id="${t.id}" title="${t.visible ? 'Hide' : 'Show'}">
              ${t.visible ? SVG_EYE : SVG_EYE_OFF}
            </button>
          </div>
        </div>`;
    }).join('');

    ov.innerHTML = `
      <div class="dash-edit-sheet" id="dash-edit-sheet">
        <div class="dem-grabber"></div>
        <div class="dem-hdr">
          <span class="dem-title">Customize Layout</span>
          <button class="dem-close" id="dem-close">✕</button>
        </div>
        <div class="dem-presets-row">
          <button class="dem-preset" data-preset="default">Default</button>
          <button class="dem-preset" data-preset="budget">Budget</button>
          <button class="dem-preset" data-preset="compact">Compact</button>
          <button class="dem-preset" data-preset="spending">Spending</button>
        </div>
        <p class="dem-hint">Drag to reorder · tap icons to resize or show/hide</p>
        <div class="dem-mockup-grid" id="dem-mockup-grid">${tilesHtml}</div>
        <div class="dem-footer">
          <button class="dem-done" id="dem-done">Done</button>
        </div>
      </div>`;

    attachHandlers();
  }

  // ── Sync layout array from current DOM order ──────────────────────────────
  function syncFromDOM() {
    const grid = ov.querySelector('#dem-mockup-grid');
    if (!grid) return;
    const dom = [...grid.querySelectorAll('.dem-tile')].map(el => {
      const id  = el.dataset.id;
      const old = layout.find(t => t.id === id) || {};
      return { id, size: el.dataset.size, visible: old.visible ?? true };
    });
    // Keep any tiles not rendered (safety net)
    layout.forEach(t => { if (!dom.find(d => d.id === t.id)) dom.push({...t}); });
    layout = dom;
  }

  // ── Event handlers ────────────────────────────────────────────────────────
  function attachHandlers() {
    // Backdrop close
    ov.addEventListener('click', e => { if (e.target === ov) exitEdit(false); }, { once: true });

    // X close
    ov.querySelector('#dem-close')?.addEventListener('click', () => exitEdit(false));

    // Preset pills
    ov.querySelectorAll('.dem-preset').forEach(btn => {
      btn.addEventListener('click', () => {
        layout = (DASH_PRESETS[btn.dataset.preset] || DEFAULT_DASH_LAYOUT).map(t => ({...t}));
        rebuild();
      });
    });

    // Size toggle — update data attribute + layout, then refresh just that tile block
    ov.querySelectorAll('.dem-size-btn').forEach(btn => {
      btn.addEventListener('click', e => {
        e.stopPropagation();
        const id = btn.dataset.id;
        const t  = layout.find(x => x.id === id);
        if (!t) return;
        t.size = t.size === 'full' ? 'half' : 'full';
        const tile = ov.querySelector(`.dem-tile[data-id="${id}"]`);
        if (tile) {
          tile.dataset.size = t.size;
          // Refresh just the controls label without full rebuild
          const isFull = t.size === 'full';
          btn.innerHTML = `${isFull ? SVG_COMPRESS : SVG_EXPAND}<span>${isFull ? 'Full' : 'Half'}</span>`;
          btn.title = isFull ? 'Make half-width' : 'Make full-width';
        }
      });
    });

    // Visibility toggle
    ov.querySelectorAll('.dem-vis-btn').forEach(btn => {
      btn.addEventListener('click', e => {
        e.stopPropagation();
        const id = btn.dataset.id;
        const t  = layout.find(x => x.id === id);
        if (!t) return;
        t.visible = !t.visible;
        const tile = ov.querySelector(`.dem-tile[data-id="${id}"]`);
        if (tile) {
          tile.classList.toggle('dem-hidden', !t.visible);
          // Update badge
          tile.querySelector('.dem-hidden-badge')?.remove();
          if (!t.visible) {
            const body = tile.querySelector('.dem-tile-body');
            const badge = document.createElement('span');
            badge.className = 'dem-hidden-badge';
            badge.textContent = 'Hidden';
            body.appendChild(badge);
          }
          btn.classList.toggle('dem-vis-off', !t.visible);
          btn.innerHTML = t.visible ? SVG_EYE : SVG_EYE_OFF;
          btn.title = t.visible ? 'Hide' : 'Show';
        }
      });
    });

    // Done
    ov.querySelector('#dem-done')?.addEventListener('click', () => exitEdit(true));

    // Drag to reorder
    attachDrag(ov.querySelector('#dem-mockup-grid'));
  }

  // ── Drag-to-reorder within the mockup grid ───────────────────────────────
  function attachDrag(grid) {
    if (!grid) return;
    let dragging = null, ghost = null, pholder = null, offX = 0, offY = 0;
    let rafId = null, lastInsertKey = null;

    grid.addEventListener('pointerdown', e => {
      // Only initiate drag from the handle (makes accidental drags on buttons impossible)
      const handle = e.target.closest('.dem-drag-handle');
      const tile   = handle?.closest('.dem-tile');
      if (!tile) return;
      e.preventDefault();

      dragging = tile;
      const r = tile.getBoundingClientRect();
      offX = e.clientX - r.left;
      offY = e.clientY - r.top;

      // Ghost — scaled clone that follows the pointer
      ghost = tile.cloneNode(true);
      ghost.style.cssText = `position:fixed;left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;z-index:10002;pointer-events:none;opacity:.9;box-shadow:0 16px 48px rgba(0,0,0,.55);border-radius:14px;transform:scale(1.04);transition:transform .12s ease;`;
      document.body.appendChild(ghost);

      // Placeholder replaces the tile — only ONE slot used (no double-space)
      pholder = document.createElement('div');
      pholder.className = 'dem-pholder';
      pholder.dataset.size = tile.dataset.size;
      tile.replaceWith(pholder);  // tile is detached from grid

      lastInsertKey = null;
      grid.setPointerCapture(e.pointerId);
    });

    grid.addEventListener('pointermove', e => {
      if (!dragging || !ghost) return;
      const cx = e.clientX, cy = e.clientY;

      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        rafId = null;
        if (!ghost) return;
        ghost.style.left = (cx - offX) + 'px';
        ghost.style.top  = (cy - offY) + 'px';

        // Find closest sibling tile and insert placeholder before/after it
        let best = null, bestDist = Infinity;
        grid.querySelectorAll('.dem-tile').forEach(w => {
          const r  = w.getBoundingClientRect();
          const my = (r.top + r.bottom) / 2;
          const d  = Math.abs(cy - my);
          if (d < bestDist) { bestDist = d; best = w; }
        });
        if (best) {
          const r   = best.getBoundingClientRect();
          const mcx = (r.left + r.right) / 2;
          const mcy = (r.top + r.bottom) / 2;
          let side;
          if (Math.abs(cy - mcy) < r.height * 0.45) {
            side = cx < mcx ? 'B' : 'A'; // same row — use X
          } else {
            side = cy < mcy ? 'B' : 'A';
          }
          const key = side + (best.dataset.key || best.dataset.tile || '');
          if (key !== lastInsertKey) {
            lastInsertKey = key;
            if (side === 'B') best.before(pholder); else best.after(pholder);
          }
        }
      });
    });

    function drop(commit) {
      if (!dragging) return;
      if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
      ghost?.remove(); ghost = null;
      if (pholder) {
        pholder.replaceWith(dragging); // always restore tile to grid
        if (commit) syncFromDOM();
      }
      pholder = null; dragging = null; lastInsertKey = null;
    }
    grid.addEventListener('pointerup',     () => drop(true));
    grid.addEventListener('pointercancel', () => drop(false));
  }

  // ── Exit ──────────────────────────────────────────────────────────────────
  function exitEdit(save) {
    ov.remove();
    if (save) { syncFromDOM(); saveDashLayout(layout); render(); }
  }

  rebuild();
}

// ── DAWG dashboard layout ──────────────────────────────────────────────────
// Shimmer placeholder shown briefly while switching accounts — mirrors the dashboard shape
function _dawgSkeleton() {
  return `<div class="dawg-skel">
    <div class="skbar" style="height:158px;margin-bottom:10px"></div>
    <div class="skbar-grid">
      <div class="skbar" style="height:92px"></div>
      <div class="skbar" style="height:92px"></div>
      <div class="skbar skbar-full" style="height:132px"></div>
      <div class="skbar skbar-full" style="height:120px"></div>
    </div>
  </div>`;
}


function renderDashboardDawg() {
  const _curAcctD = state.accounts.find(a => a.id === currentAccountId);
  const _isDebt   = _curAcctD?.type === 'credit' || _curAcctD?.type === 'loan';

  // Retirement accounts get their own focused dashboard — no budget/spending data
  if (_curAcctD && RETIRE_TYPES.includes(_curAcctD.type)) {
    return renderRetirementDashboard(_curAcctD);
  }

  const now      = new Date();
  const currentM = `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}`;
  const isPastDash = dashMonth < currentM;
  const [dashYr, dashMo] = dashMonth.split('-').map(Number);
  // Last day of the browsed month (used for past-month balance and sparkline clipping)
  const dashMonthEndStr = new Date(dashYr, dashMo, 0).toISOString().split('T')[0];
  const balAsOfStr = isPastDash ? dashMonthEndStr : today();

  // Balance as of the end of the browsed month (not all-time live balance)
  let balance;
  if (_isDebt) {
    balance = Math.max(0,accountBalanceSummary(state.transactions,state.startingBalance,balAsOfStr,true).available);
  } else {
    balance = balanceAsOf(balAsOfStr);
  }

  // Balance color: red if negative (non-debt), or debt color scale
  let balColor = 'var(--text)';
  if (!_isDebt && balance < 0) {
    balColor = 'var(--danger)';
  } else if (_isDebt) {
    const _limit = parseFloat(_curAcctD.credit_limit || 0);
    const _pct   = _limit > 0 ? Math.min(balance / _limit, 1) : (balance > 0 ? 1 : 0);
    const _hue   = Math.round(120 * (1 - _pct));
    balColor     = `hsl(${_hue},70%,${document.body.classList.contains('light')?'35%':'55%'})`;
  }
  // Payment due date for debt accounts (always based on today, not browsed month)
  let paymentDueStr = '';
  if (_isDebt && _curAcctD.payment_due_day) {
    const _day = parseInt(_curAcctD.payment_due_day);
    const _now = new Date(); _now.setHours(0,0,0,0);
    let _due = new Date(_now.getFullYear(), _now.getMonth(), _day);
    if (_due <= _now) _due = new Date(_now.getFullYear(), _now.getMonth()+1, _day);
    const _daysUntil = Math.round((_due - _now) / 86400000);
    paymentDueStr = _daysUntil === 0
      ? '⚠️ Payment due today!'
      : _daysUntil <= 3
        ? `⚠️ Payment due in ${_daysUntil} day${_daysUntil===1?'':'s'}`
        : `Payment due ${_due.toLocaleDateString('en-US',{month:'short',day:'numeric'})}`;
  }
  const dashMonthLabel = new Date(dashYr, dashMo - 1, 1)
    .toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  // Monthly totals reflect the browsed month
  const { income: mInc, expense: mExp, bycat } = monthTotals(dashMonth);
  const gamblingTransactions = gamblingTransactionsAcrossAccounts();
  const gamblingMonth = calculateGamblingTotals(gamblingTransactions, dashMonth);
  const gamblingAll   = calculateGamblingTotals(gamblingTransactions);
  const monthDelta = mInc - mExp; // net for the browsed month (works for both debt and checking)
  const deltaColor = _isDebt
    ? (monthDelta > 0 ? 'var(--success)' : 'var(--muted)')
    : (monthDelta >= 0 ? 'var(--success)' : 'var(--danger)');
  const deltaArrow = monthDelta > 0 ? '▲' : '▼';
  // balLast = balance at end of month prior to dashMonth (for % delta calc)
  const prevMonthEndStr = new Date(dashYr, dashMo - 1, 0).toISOString().split('T')[0];
  const balLast = balanceAsOf(prevMonthEndStr);
  const deltaPct = balLast !== 0 ? Math.abs(monthDelta / Math.abs(balLast) * 100) : 0;
  const deltaStr = _isDebt
    ? (monthDelta > 0 ? `▼ ${fmt(monthDelta)} paid this month` : 'No payments this month')
    : `${deltaArrow} ${fmt(Math.abs(monthDelta))} (${deltaPct.toFixed(1)}%) this month`;

  // ── Budget overview ────────────────────────────────────────────────────────
  const _wp      = state.weekly_plan;
  const _wkNow   = new Date(); _wkNow.setHours(0,0,0,0);
  const _wkMon   = new Date(_wkNow);
  _wkMon.setDate(_wkNow.getDate() - (_wkNow.getDay() === 0 ? 6 : _wkNow.getDay() - 1));
  const _monStr  = _wkMon.toISOString().split('T')[0];
  const _todayStr2 = today();
  const weekSpent = discretionarySpend(state.transactions.filter(t=>t.date >= _monStr && t.date <= _todayStr2));
  const daySpent = discretionarySpend(state.transactions.filter(t=>t.date === _todayStr2));

  // Plan settings
  const _dashLiveBal = balanceAsOf(today());
  const _dashBills   = weeklyBillsReserve(_wp);
  const _dashStopAt  = parseFloat(_wp?.stop_at || 0) || 0;
  // Month-based window — same math as the Weekly Planner so the per-week / per-day tiles match.
  const { daysLeft: _dashDays, weeksLeft: _dashWeeks } = monthWindow(_wkNow, _wkMon);
  const _dashAvail = Math.max(0, _dashLiveBal - _dashStopAt - _dashBills);
  const _trackedBillsDue = billsStillDueTotal();
  const _billReserveMismatch = state.bills.length > 0 && Math.abs(_trackedBillsDue - _dashBills) >= 0.01;

  // The committed per-week/day limit.
  // Priority: fresh live computation → budget_per_week → per_week → saved_date reconstruction
  // → start-of-week balance reconstruction (last resort when user dipped into buffer)
  const _getLimit = (weeks, days) => {
    if (_dashAvail > 0) return { week: _dashAvail / weeks, day: _dashAvail / days };
    const bpw = parseFloat(_wp?.budget_per_week) || parseFloat(_wp?.per_week) || 0;
    const bpd = parseFloat(_wp?.budget_per_day)  || parseFloat(_wp?.per_day)  || 0;
    // Derive per-day from per-week when budget_per_day was never seeded
    if (bpw > 0) return { week: bpw, day: bpd > 0 ? bpd : bpw / 7 };
    if (_wp?.saved_date) {
      const a = Math.max(0, balanceAsOf(_wp.saved_date) - _dashStopAt - _dashBills);
      if (a > 0) return { week: weeks > 0 ? a / weeks : 0, day: days > 0 ? a / days : 0 };
    }
    // Last resort: reconstruct from balance at the start of this week (before any spending this week).
    // This recovers the limit for users whose stored per_week was zeroed before budget_per_week was added.
    const _prevSun    = new Date(_wkMon); _prevSun.setDate(_wkMon.getDate() - 1);
    const _prevSunStr = _prevSun.toISOString().split('T')[0];
    const _wkStartAvail = Math.max(0, balanceAsOf(_prevSunStr) - _dashStopAt - _dashBills);
    if (_wkStartAvail > 0) return { week: weeks > 0 ? _wkStartAvail / weeks : 0, day: days > 0 ? _wkStartAvail / days : 0 };
    return { week: 0, day: 0 };
  };
  const { week: _livePerWeek, day: _livePerDay } = _getLimit(_dashWeeks, _dashDays);
  const _weeklySummary = weeklySpendingSummary(dynamicSpendingLimit(_dashLiveBal, _dashStopAt, _dashBills, _dashWeeks), weekSpent, _wp.smart_target_weekly);
  _latestDashboardLimitMath = {
    balance: _dashLiveBal,
    stopAt: _dashStopAt,
    bills: _dashBills,
    trackedBills: _trackedBillsDue,
    billMismatch: _billReserveMismatch,
    monday: _monStr,
    days: _dashDays,
    weeks: _dashWeeks,
    perDay: dynamicSpendingLimit(_dashLiveBal, _dashStopAt, _dashBills, _dashDays),
    perWeek: _livePerWeek,
    weeklyFromSaved: _dashAvail <= 0 && _livePerWeek > 0,
    daySpent,
    weeklyLeft: _weeklySummary.left, weeklySpent: weekSpent, weeklyLimit: _weeklySummary.limit, weeklyOver: _weeklySummary.over,
  };

  const homeSpendingInputs = {dailyLimit:_latestDashboardLimitMath.perDay, weeklySummary:_weeklySummary, daySpent, weekSpent, math:_latestDashboardLimitMath};
  if (!_isDebt && !isSimpleMode()) return renderEverydayDashboard(balance, homeSpendingInputs, gamblingMonth, gamblingAll);

  // Is the live balance already below the buffer floor?
  // When true, both budget tiles should show FAILED regardless of this week's spending.
  const _belowBuffer   = _dashLiveBal < (_dashStopAt + _dashBills);
  const _bufferDeficit = _belowBuffer ? Math.max(0, (_dashStopAt + _dashBills) - _dashLiveBal) : 0;

  const weekBudget = _livePerWeek;
  const totalBudget = weekBudget || Object.values(state.budgets||{}).reduce((s,v)=>s+(parseFloat(v)||0), 0);
  const budgetSpent = weekBudget && !isPastDash ? weekSpent : mExp;
  const budgetPct   = totalBudget > 0 ? Math.min(budgetSpent / totalBudget * 100, 100) : 0;
  const budgetColor = budgetPct >= 90 ? 'var(--danger)' : budgetPct >= 75 ? 'var(--warn)' : 'var(--accent)';
  const budgetLbl   = weekBudget ? 'weekly' : 'monthly';

  // Per-day budget (remaining weekly budget spread across days left this week) —
  // used by the budget-day tile color. The daily-history view now lives on the
  // Weekly Planner page (see buildDailyHistoryHTML / calcWeekly).
  const _todayDayIdx = Math.round((_wkNow - _wkMon) / 86400000);
  const _daysLeft    = Math.max(1, 7 - _todayDayIdx);
  const dayBudget    = _livePerWeek > 0 && !isPastDash
    ? Math.max(0, _livePerWeek - weekSpent) / _daysLeft
    : 0;
  const _ds           = loadSettings();
  const _showInsights = _ds.dawgInsights === true;

  const totalMExp     = Object.values(bycat).reduce((s,v)=>s+v, 0);
  const allCatEntries = Object.entries(bycat).filter(([,v])=>v>0).sort((a,b)=>b[1]-a[1]);
  // Dashboard preview: top 8 of the categories not hidden on the Breakdown page
  const catEntries    = allCatEntries.filter(([cat]) => !isCatHidden(cat)).slice(0, 8);
  const _si = p => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${p}</svg>`;
  const catIcons = {
    'Food':          _si('<path d="M3 2v7c0 1.1.9 2 2 2s2-.9 2-2V2"/><path d="M7 2v20"/><path d="M21 15V2a5 5 0 0 0-5 5v6h5"/><path d="M21 22v-7"/>'),
    'Snacks':        _si('<circle cx="12" cy="12" r="10"/><circle cx="8.5" cy="9.5" r="1.5" fill="currentColor" stroke="none"/><circle cx="15" cy="13" r="1.5" fill="currentColor" stroke="none"/><circle cx="10" cy="15.5" r="1.5" fill="currentColor" stroke="none"/>'),
    'Gas':           _si('<line x1="3" y1="22" x2="15" y2="22"/><line x1="4" y1="9" x2="14" y2="9"/><path d="M14 22V4a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v18"/><path d="M14 13h2a2 2 0 0 1 2 2v2a1 1 0 0 0 2 0V9l-3-3"/>'),
    'Car':           _si('<path d="M14 16H9m10 0h3v-3.15a1 1 0 0 0-.84-.99L16 11l-2.7-3.6A2 2 0 0 0 11.7 6H5a2 2 0 0 0-1.8 1.1L2.2 9.85A2 2 0 0 0 2 10.8V16h2"/><circle cx="6.5" cy="16.5" r="2.5"/><circle cx="16.5" cy="16.5" r="2.5"/>'),
    'Boat':          _si('<circle cx="12" cy="5" r="3"/><line x1="12" y1="22" x2="12" y2="8"/><path d="M5 12H2a10 10 0 0 0 20 0h-3"/>'),
    'Tools':         _si('<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/>'),
    'Home':          _si('<path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/>'),
    'Transport':     _si('<rect x="1" y="3" width="15" height="13"/><path d="M16 8h4l3 3v5h-7V8z"/><circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/>'),
    'Housing':       _si('<path d="M6 22V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18"/><path d="M2 22h20"/><path d="M9 7h1m4 0h1M9 11h1m4 0h1M9 15h1m4 0h1"/>'),
    'Entertainment': _si('<rect x="2" y="6" width="20" height="12" rx="2"/><path d="M12 12h.01"/><path d="M7 12v-2m0 4v-2m2-2h2"/>'),
    'Health':        _si('<polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/>'),
    'Gambling':      _si('<rect x="3" y="3" width="18" height="18" rx="4"/><circle cx="8" cy="8" r="1" fill="currentColor"/><circle cx="16" cy="8" r="1" fill="currentColor"/><circle cx="8" cy="16" r="1" fill="currentColor"/><circle cx="16" cy="16" r="1" fill="currentColor"/><circle cx="12" cy="12" r="1" fill="currentColor"/>'),
    'Shopping':      _si('<path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/>'),
    'Income':        _si('<polyline points="23 6 13.5 15.5 8.5 10.5 1 18"/><polyline points="17 6 23 6 23 12"/>'),
    'Other':         _si('<circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/>'),
  };
  const _iconFallback = _si('<line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/>');
  const _iconIncome   = catIcons['Income'];

  const spendHtml = catEntries.length ? catEntries.map(([cat,amt]) => {
    const pct      = totalMExp > 0 ? (amt/totalMExp*100).toFixed(0) : 0;
    const rawPct   = totalMExp > 0 ? amt/totalMExp*100 : 0;
    const barW     = _boostBar(rawPct);
    const _catCol = catColor(cat);
    return `<div class="dawg-cat-row">
      <span class="dawg-cat-icon">${catIcons[cat]||_iconFallback}</span>
      <span class="dawg-cat-name">${cat}</span>
      <div class="dawg-cat-bar-wrap"><div class="dawg-cat-bar" style="--cat-c:${_catCol};width:${barW}%;background:${_catCol}"></div></div>
      <span class="dawg-cat-amt">${fmt(amt)}</span>
      <span class="dawg-cat-pct">${pct}%</span>
    </div>`;
  }).join('') : (allCatEntries.length ? '<p class="dawg-empty">All categories hidden from preview — manage on the full breakdown page.</p>' : '<p class="dawg-empty">No spending this month</p>');

  const goals = state.goals || [];
  const goalsHtml = goals.slice(0,3).map(g => {
    const pct = goalTargetAmount(g) > 0 ? Math.min(goalSavedAmount(g)/goalTargetAmount(g)*100,100) : 0;
    return `<div class="dawg-goal-row">
      <div class="dawg-goal-icon">🎯</div>
      <div class="dawg-goal-info">
        <div class="dawg-goal-name">${_escHtml(g.name)}</div>
        <div class="dawg-goal-sub">${fmt(goalSavedAmount(g))} / ${fmt(goalTargetAmount(g))}</div>
      </div>
      <div class="dawg-goal-right">
        <div class="dawg-goal-bar-wrap"><div class="dawg-goal-bar" style="width:${pct.toFixed(1)}%"></div></div>
        <span class="dawg-goal-pct">${pct.toFixed(0)}%</span>
      </div>
    </div>`;
  }).join('');

  const todayStr = today();
  const yesterdayStr = new Date(Date.now()-86400000).toISOString().split('T')[0];
  const recentTxns = [...state.transactions]
    .filter(t => (_isDebt ? t.type === 'income' : true) && t.date.startsWith(dashMonth))
    .sort((a,b) => b.date.localeCompare(a.date) || (b.ts||0) - (a.ts||0))
    .slice(0, 10);
  const txnHtml = recentTxns.length ? recentTxns.map(t => {
    const isInc  = t.type === 'income';
    const color  = isInc ? 'var(--success)' : 'var(--danger)';
    const sign   = isInc ? '+' : '−';
    const icon   = isInc ? _iconIncome : (catIcons[t.category] || _iconFallback);
    const dlbl   = t.date === todayStr ? 'Today' : t.date === yesterdayStr ? 'Yesterday' : t.date.slice(5);
    return `<div class="dawg-txn-row">
      <div class="dawg-txn-icon">${icon}</div>
      <div class="dawg-txn-info">
        <div class="dawg-txn-desc">${_escHtml(t.description || t.category || '—')}</div>
        <div class="dawg-txn-date">${dlbl}</div>
      </div>
      <div class="dawg-txn-amt" style="color:${color}">${sign}${fmt(t.amount)}</div>
    </div>`;
  }).join('') : '<p class="dawg-empty">No transactions yet</p>';

  const multiAcct = state.accounts && state.accounts.length > 1;
  const _curAcct  = state.accounts.find(a => a.id === currentAccountId);
  const _acctName = _curAcct?.name || 'Account';

  // ── Beta skins: the clean directions use their own dashboard layout ─────────
  // The skins are defined by a layout the stock dashboard doesn't have (serif/mono
  // hero with superscript $, hairline 3-up stat row, allowance meter, donut +
  // legend, recent list). Re-colouring the stock markup can't produce it, so the
  // skinned dashboard is built here from the same numbers computed above.
  if (activeSkin() && !_isDebt) {
    const _sk = {
      balance, balColor, mInc, mExp, monthDelta, deltaPct, isPastDash, homeSpendingInputs,
      dashMonthLabel, acctName: _acctName,
      weekSpent, perWeek: _weeklySummary.limit, daySpent, weeklySummary: _weeklySummary,
      billsLeft: _dashBills, daysLeft: _dashDays, stopAt: _dashStopAt,
      // Uncapped on purpose: catEntries is the top-8 *preview* for the stock
      // dashboard's category list, which has a "Details" link to see the rest.
      // The skinned donut has no such link, so a cap there just loses data.
      cats: allCatEntries.filter(([cat]) => !isCatHidden(cat)), catTotal: totalMExp,
      txns: recentTxns, todayStr, yesterdayStr,
      gamblingMonth, gamblingAll,
    };
    return renderDashboardSkinned(_sk);
  }

  return `<div class="dawg-page${!_isDebt && !isPastDash ? ' home-current' : ''}">
    ${gettingStartedHtml()}
    ${backupBannerHtml()}
    <div class="dawg-hero">
      <div class="dawg-hero-glow"></div>
      <div class="dawg-hero-inner">
        ${heroTaglineHTML()}
        ${heroMascotHTML()}
      </div>
    </div>

    ${!_isDebt && !isPastDash ? renderHomeSpending(homeSpendingInputs) : ''}

    <div class="dawg-month-nav">
      <button class="dawg-mnav-btn" id="dash-month-prev">‹</button>
      <span class="dawg-mnav-label">${dashMonthLabel}${isPastDash ? '' : ' · Now'}</span>
      <button class="dawg-mnav-btn dawg-mnav-next${!isPastDash ? ' dawg-mnav-disabled' : ''}" id="dash-month-next">›</button>
    </div>

    ${!_isDebt ? renderMonthComparison(false, dashMonth, !isPastDash) : ''}

    <div class="dawg-balance-card" style="position:relative">
      <button class="dash-privacy-btn${_amountsHidden() ? ' is-hidden' : ''}" id="dash-privacy-btn" title="${_amountsHidden() ? 'Show amounts' : 'Hide amounts'}" aria-label="Toggle balance privacy" aria-pressed="${_amountsHidden() ? 'true' : 'false'}">${_eyeIconSvg(_amountsHidden())}</button>
      <button class="dash-acct-edit-btn" id="dash-acct-edit" title="Edit account settings">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
      </button>
      <div class="dawg-balance-label">${_isDebt ? (_curAcctD?.type==='loan' ? 'LOAN BALANCE' : 'BALANCE OWED') : 'ACCOUNT BALANCE'}</div>
      <div class="dawg-balance-amt" style="color:${balColor}" data-countup="${balance}" data-countup-key="balance-${currentAccountId}">${fmt(balance)}</div>
      ${paymentDueStr ? `<div class="dawg-balance-due" style="color:${parseInt(_curAcctD?.payment_due_day)>0&&Math.round((new Date(new Date().getFullYear(),new Date().getMonth(),parseInt(_curAcctD.payment_due_day))-new Date())/86400000)<=3?'var(--warn)':'var(--muted)'}">${paymentDueStr}</div>` : ''}
      ${_isDebt ? `<div class="dawg-balance-delta" style="color:${deltaColor}">${deltaStr}</div>` : ''}
      ${isPastDash ? '' : '<button id="dash-reconcile" class="dash-reconcile-btn"><svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-2px;margin-right:4px"><polyline points="17 1 21 5 17 9"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><polyline points="7 23 3 19 7 15"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/></svg>Reconcile to bank</button>'}
      ${!_isDebt && !isPastDash ? '<details class="home-chart" id="home-chart"><summary>Balance history</summary>' : ''}
      <div class="dawg-sparkline-wrap"><canvas id="dawg-sparkline"></canvas></div>
      <div class="dawg-time-btns">
        <span class="dawg-tbtn-pill"></span>
        <button class="dawg-tbtn" data-range="1w">1W</button>
        <button class="dawg-tbtn dawg-tbtn-active" data-range="1m">1M</button>
        <button class="dawg-tbtn" data-range="3m">3M</button>
        <button class="dawg-tbtn" data-range="6m">6M</button>
        <button class="dawg-tbtn" data-range="1y">1Y</button>
        <button class="dawg-tbtn" data-range="all">ALL</button>
      </div>
      ${!_isDebt && !isPastDash ? '</details>' : ''}
    </div>

    ${(() => {
      // Build tile HTML map — only tiles that have content get included
      const _tileHtml = {};

      // Budget tiles (only if weekly plan exists and not debt account)
      if (!_isDebt) {
        const C = 175.93;
        // ── Per-week tile: mirrors the planner's THIS WEEK tracker exactly ─────
        if (_livePerWeek > 0 || weekSpent > 0 || _belowBuffer) {
          const wkFailed = _belowBuffer || (_livePerWeek > 0 && weekSpent > _livePerWeek);
          const wkPct    = wkFailed ? 100 : (_livePerWeek > 0 ? Math.min(weekSpent / _livePerWeek * 100, 100) : (weekSpent > 0 ? 100 : 0));
          const wkColor  = wkFailed || wkPct >= 90 ? 'var(--danger)' : wkPct >= 80 ? 'var(--warn)' : 'var(--accent)';
          const wkDash   = (C * (1 - wkPct / 100)).toFixed(1);
          _tileHtml['budget-week'] = `
            <div class="dawg-limit-head">
              <span class="dawg-card-title">AVAILABLE WEEKLY LIMIT</span>
              <button class="limit-info-btn" data-limit-kind="weekly" aria-label="How the weekly limit is calculated">i</button>
            </div>
            <div class="dawg-limit-value" style="color:${wkColor}">${fmt(_livePerWeek)}</div>
            <div class="dawg-limit-row"><span>Spent this week</span><strong>${fmt(weekSpent)}</strong></div>
            <div class="dawg-meter"><i style="width:${Math.min(wkPct, 100).toFixed(1)}%;background:${wkColor}"></i></div>
            ${wkFailed ? `<div class="dawg-tile-sub" style="color:var(--danger)">${_belowBuffer ? `−${fmt(_bufferDeficit)} below buffer` : `+${fmt(weekSpent - _livePerWeek)} over`}</div>` : ''}`;
        }
        // ── Per-day tile: adjusted daily allowance ───────────────────────────
        // = (current balance − buffer − bills) ÷ days left in the month. Uses the
        // live balance and remaining days, so it self-corrects daily: underspend
        // and tomorrow rises, overspend and it falls — landing on your buffer at
        // month end. ($0 while below the buffer floor.)
        const _perDayLimit = dynamicSpendingLimit(_dashLiveBal, _dashStopAt, _dashBills, _dashDays);
        if (_perDayLimit > 0 || daySpent > 0 || _belowBuffer) {
          const dayFailed = _belowBuffer || (_perDayLimit > 0 && daySpent > _perDayLimit);
          const dayPct    = dayFailed ? 100 : (_perDayLimit > 0 ? Math.min(daySpent / _perDayLimit * 100, 100) : (daySpent > 0 ? 100 : 0));
          const dayColor  = dayFailed || dayPct >= 90 ? 'var(--danger)' : dayPct >= 75 ? 'var(--warn)' : 'var(--accent)';
          const dayDash   = (C * (1 - dayPct / 100)).toFixed(1);
          _tileHtml['budget-day'] = `
            <div class="dawg-limit-head">
              <span class="dawg-card-title">DAILY ALLOWANCE</span>
              <button class="limit-info-btn" data-limit-kind="daily" aria-label="How the daily allowance is calculated">i</button>
            </div>
            <div class="dawg-limit-value" style="color:${dayColor}">${fmt(_perDayLimit)}</div>
            <div class="dawg-limit-row"><span>Spent today</span><strong>${fmt(daySpent)}</strong></div>
            <div class="dawg-meter"><i style="width:${Math.min(dayPct, 100).toFixed(1)}%;background:${dayColor}"></i></div>
            ${dayFailed ? `<div class="dawg-tile-sub" style="color:var(--danger)">${_belowBuffer ? `−${fmt(_bufferDeficit)} below buffer` : `+${fmt(daySpent - _perDayLimit)} over`}</div>` : ''}`;
        }

      }

      // Spending breakdown
      if (_isDebt ? _curAcctD?.type !== 'loan' : true) {
        _tileHtml['breakdown'] = `
          <div class="dawg-card-title">SPENDING BREAKDOWN</div>
          <div class="dawg-cat-list dawg-cat-list--wide">${spendHtml}</div>
          <button class="dawg-view-btn" id="dawg-goto-breakdown">VIEW FULL BREAKDOWN ›</button>`;
      }

      // Debt details (always shown for debt accounts, not in layout grid — rendered separately below)
      const debtHtml = _isDebt ? (() => {
        const _payoff = calcDebtPayoff(balance, _curAcctD?.interest_rate, _curAcctD?.monthly_payment);
        const _noPayoff = _curAcctD?.monthly_payment && balance > 0 && !_payoff;
        return `<div class="dawg-section-card dawg-due-tile">
          <div class="dawg-section-hdr"><span class="dawg-card-title">DEBT DETAILS</span></div>
          <div class="dawg-due-body">
            ${paymentDueStr ? `<span class="dawg-due-date" style="color:${paymentDueStr.startsWith('⚠️')?'var(--warn)':'var(--text)'}">${paymentDueStr}</span>` : ''}
            ${_curAcctD?.interest_rate ? `<span class="dawg-due-apr">${_curAcctD.interest_rate}% APR</span>` : ''}
            ${_curAcctD?.monthly_payment ? `<span class="dawg-due-apr">${fmt(_curAcctD.monthly_payment)}/mo payment</span>` : ''}
          </div>
          ${_payoff ? `<div class="dawg-payoff-est">
            <span class="dawg-payoff-label">EST. PAYOFF</span>
            <span class="dawg-payoff-date">${_payoff.label}</span>
            <span class="dawg-payoff-sub">${_payoff.months} mo · ${fmt(_payoff.totalInterest)} in interest</span>
          </div>` : ''}
          ${_noPayoff ? `<div class="dawg-payoff-est" style="color:var(--warn)">⚠️ Payment doesn't cover interest — increase monthly payment</div>` : ''}
          ${!_curAcctD?.monthly_payment ? `<div style="font-size:.75rem;color:var(--muted);margin-top:6px">Set a monthly payment in Settings → Accounts to see payoff estimate</div>` : ''}
        </div>`;
      })() : '';

      // Goals
      if (goals.length) {
        _tileHtml['goals'] = `
          <div class="dawg-section-hdr">
            <span class="dawg-card-title">SAVINGS GOALS</span>
            <button class="dawg-view-all" id="dawg-goto-goals">VIEW ALL</button>
          </div>
          ${goalsHtml}`;
      }

      // Transactions
      {
        _tileHtml['transactions'] = `
          <div class="dawg-section-hdr">
            <span class="dawg-card-title">${isPastDash ? dashMonthLabel.toUpperCase() + ' TRANSACTIONS' : 'RECENT TRANSACTIONS'}</span>
            <button class="dawg-view-all" id="dawg-goto-txns">VIEW ALL</button>
          </div>
          ${recentTxns.length ? txnHtml : `<p class="dawg-empty">No transactions in ${dashMonthLabel}</p>`}`;
      }

      // Net worth
      if (!_isDebt) {
        const nw = getNetWorth();
        if (state.accounts.length >= 1) {
          _tileHtml['networth'] = `
            <div class="dawg-section-hdr"><span class="dawg-card-title">NET WORTH</span></div>
            <div style="font-size:1.4rem;font-weight:700;color:${nw.total >= 0 ? 'var(--success)' : 'var(--danger)'};margin-bottom:10px">${fmt(nw.total)}</div>
            ${nw.accounts.map(a => {
              const isDebtA = a.type === 'credit' || a.type === 'loan';
              return `<div style="display:flex;justify-content:space-between;align-items:center;padding:4px 0;border-bottom:1px solid var(--border)">
                <span style="font-size:.82rem;color:var(--text)">${_escHtml(a.name)}${isDebtA ? `<span style="font-size:.7rem;color:var(--muted);margin-left:4px">(${a.type})</span>` : ''}</span>
                <span style="font-size:.82rem;font-weight:600;color:${a.balance >= 0 ? 'var(--success)' : 'var(--danger)'}">${fmt(a.balance)}</span>
              </div>`;
            }).join('')}`;
        }
      }

      // Insights
      const insHtml = (() => {
        if (!_showInsights || _isDebt) return '';
        const ins = getSpendingInsights(dashMonth);
        if (!ins.length) return '';
        return `<div class="dawg-section-card" style="margin-bottom:14px">
          <div class="dawg-section-hdr"><span class="dawg-card-title">SPENDING INSIGHTS</span></div>
          ${ins.map(i => `<div style="font-size:.82rem;color:var(--text);padding:5px 0;border-bottom:1px solid var(--border);line-height:1.45">${i}</div>`).join('')}
        </div>`;
      })();

      // ── NEW TILES ──────────────────────────────────────────────────────────

      // Upcoming Bills
      {
        const _curMonth = localMonthKey();
        const _unpaid   = [...state.bills]
          .filter(b => billOccurrenceDate(b,_curMonth) && !isBillPaidFor(b, _curMonth))
          .sort((a,b) => billDaysUntil(a) - billDaysUntil(b))
          .slice(0, 5);
        if (_unpaid.length) {
          const _billTotal = _unpaid.reduce((s,b) => s + b.amount, 0);
          const _billRows  = _unpaid.map(b => {
            const _d    = billDaysUntil(b);
            const _col  = _d < 0 ? 'var(--danger)' : _d <= 3 ? 'var(--warn)' : 'var(--muted)';
            const _dlbl = _d < 0 ? 'OVERDUE' : _d === 0 ? 'TODAY' : _d === 1 ? 'TOMORROW' : `${_d}d`;
            return `<div class="dawg-bill-row">
              <span class="dawg-bill-name">${_escHtml(b.name)}</span>
              <span class="dawg-bill-due" style="color:${_col}">${_dlbl}</span>
              <span class="dawg-bill-amt">${fmt(b.amount)}</span>
            </div>`;
          }).join('');
          _tileHtml['bills-upcoming'] = `
            <div class="dawg-section-hdr">
              <span class="dawg-card-title">UPCOMING BILLS</span>
              <button class="dawg-view-all" id="dawg-goto-bills">VIEW ALL</button>
            </div>
            ${_billRows}
            <div style="display:flex;justify-content:space-between;align-items:center;padding:5px 0 0;border-top:1px solid var(--border);margin-top:4px">
              <span style="font-size:.72rem;color:var(--muted);letter-spacing:.04em">TOTAL UPCOMING</span>
              <span style="font-size:.88rem;font-weight:700;color:var(--text)">${fmt(_billTotal)}</span>
            </div>`;
        }
      }

      // Debt Summary
      {
        const _nwAll    = getNetWorth();
        const _debtAcct = _nwAll.accounts.filter(a => a.type === 'credit' || a.type === 'loan');
        if (_debtAcct.length) {
          const _totalOwed = _debtAcct.reduce((s,a) => s + Math.abs(a.balance), 0);
          const _debtRows  = _debtAcct.map(a => {
            const _owed = Math.abs(a.balance);
            const _col  = _owed > 0 ? 'var(--danger)' : 'var(--success)';
            return `<div style="display:flex;justify-content:space-between;align-items:center;padding:4px 0;border-bottom:1px solid var(--border)">
              <div style="min-width:0;flex:1">
                <span style="font-size:.82rem;color:var(--text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${_escHtml(a.name)}</span>
                <span style="font-size:.68rem;color:var(--muted);margin-left:4px;text-transform:capitalize">${a.type}</span>
              </div>
              <span style="font-size:.82rem;font-weight:700;color:${_col};flex-shrink:0;margin-left:8px">${_owed > 0 ? fmt(_owed) : '✓ Paid off'}</span>
            </div>`;
          }).join('');
          _tileHtml['debt-summary'] = `
            <div class="dawg-section-hdr">
              <span class="dawg-card-title">DEBT SUMMARY</span>
              <button class="dawg-view-all" id="dawg-goto-debt">VIEW ALL</button>
            </div>
            ${_debtRows}
            <div style="display:flex;justify-content:space-between;align-items:center;padding:5px 0 0;border-top:1px solid var(--border);margin-top:2px">
              <span style="font-size:.72rem;color:var(--muted);letter-spacing:.04em">TOTAL OWED</span>
              <span style="font-size:.88rem;font-weight:700;color:${_totalOwed>0?'var(--danger)':'var(--success)'}">${_totalOwed > 0 ? fmt(_totalOwed) : '✓ Debt free!'}</span>
            </div>`;
        }
      }

      // Weekly Plan Snapshot — month-based, mirrors the Weekly Planner page
      {
        const _perDay   = _livePerDay;                 // available ÷ days left this month
        const _billAmt  = _dashBills;
        if (!isPastDash && (_perDay > 0 || _dashAvail > 0 || _billAmt > 0)) {
          const _monName = _wkNow.toLocaleDateString('en-US', { month: 'long' });
          const _overDay = _perDay > 0 && daySpent > _perDay;
          const _pdColor = _overDay ? 'var(--danger)'
            : dayBudget > 0
              ? (daySpent / dayBudget >= 0.75 ? 'var(--warn)' : 'var(--accent)')
              : 'var(--accent)';
          const _perDayDisplay = _overDay
            ? `<span class="dash-glitch-failed" style="font-size:1rem;font-weight:700;color:var(--danger);letter-spacing:.06em">FAILED</span>`
            : `<span style="font-size:1rem;font-weight:700;color:${_pdColor}">${_perDay > 0 ? fmt(_perDay) : '—'}</span>`;
          _tileHtml['weekly-plan'] = `
            <div class="dawg-card-title">WEEKLY PLAN</div>
            <div style="display:flex;flex-direction:column;gap:6px;margin-top:8px">
              <div style="display:flex;justify-content:space-between;align-items:center">
                <span style="font-size:.72rem;color:var(--muted)">THIS MONTH</span>
                <span style="font-size:.88rem;font-weight:700;color:var(--accent)">${fmt(_dashAvail)}</span>
              </div>
              <div style="display:flex;justify-content:space-between;align-items:center">
                <span style="font-size:.72rem;color:var(--muted)">PER DAY</span>
                ${_perDayDisplay}
              </div>
              <div style="display:flex;justify-content:space-between;align-items:center">
                <span style="font-size:.72rem;color:var(--muted)">SPENT TODAY</span>
                <span style="font-size:.88rem;font-weight:600;color:var(--text)">${fmt(daySpent)}</span>
              </div>
              <div style="display:flex;justify-content:space-between;align-items:center">
                <span style="font-size:.72rem;color:var(--muted)">DAYS LEFT IN ${_monName.toUpperCase()}</span>
                <span style="font-size:.88rem;font-weight:600;color:var(--text)">${_dashDays}</span>
              </div>
              ${_billAmt > 0 ? `<div style="display:flex;justify-content:space-between;align-items:center;padding-top:4px;border-top:1px solid var(--border)">
                <span style="font-size:.72rem;color:var(--muted)">BILLS RESERVED</span>
                <span style="font-size:.78rem;color:var(--warn)">${fmt(_billAmt)}</span>
              </div>` : ''}
            </div>
            <button class="dawg-view-btn" id="dawg-goto-weekly">UPDATE PLAN ›</button>`;
        }
      }

      // Category Budgets
      {
        const _budgets = state.budgets || {};
        const _budgetCats = Object.entries(_budgets).filter(([,v]) => parseFloat(v) > 0);
        if (_budgetCats.length) {
          const _catSpend = {};
          state.transactions
            .filter(t => t.type === 'expense' && t.date.startsWith(dashMonth))
            .forEach(t => { _catSpend[t.category] = (_catSpend[t.category] || 0) + t.amount; });
          const _bcRows = _budgetCats.map(([cat, cap]) => {
            const _spent  = _catSpend[cat] || 0;
            const _limit  = parseFloat(cap);
            const _pct    = _limit > 0 ? Math.min(_spent / _limit * 100, 100) : 0;
            const _color  = _pct >= 100 ? 'var(--danger)' : _pct >= 75 ? 'var(--warn)' : 'var(--accent)';
            const _barW   = _boostBar(_pct);
            return `<div class="dawg-bcat-row">
              <span class="dawg-bcat-name"><span class="dawg-bcat-icon">${catIcons[cat]||_iconFallback}</span>${cat}</span>
              <div class="dawg-bcat-bar-wrap"><div class="dawg-bcat-bar" style="width:${_barW}%;background:${_color}"></div></div>
              <span class="dawg-bcat-amt" style="color:${_color}">${fmt(_spent)}<span style="color:var(--muted);font-weight:400"> /${fmt(_limit)}</span></span>
            </div>`;
          }).join('');
          _tileHtml['budgets-cats'] = `
            <div class="dawg-section-hdr">
              <span class="dawg-card-title">CATEGORY BUDGETS</span>
              <button class="dawg-view-all" id="dawg-goto-budgets-page">MANAGE</button>
            </div>
            ${_bcRows}`;
        }
      }

      // Gambling tracker
      _tileHtml['gambling'] = `
        <div class="dawg-card-title">GAMBLING · ${_escHtml(dashMonthLabel)}</div>
        ${_gamblingTrackerBody(gamblingMonth, gamblingAll)}`;

      // Monthly Stats
      {
        const _mNet = mInc - mExp;
        _tileHtml['monthly-stats'] = `
          <div class="dawg-card-title">MONTHLY STATS</div>
          <div style="display:flex;flex-direction:column;gap:6px;margin-top:8px">
            <div style="display:flex;justify-content:space-between;align-items:center">
              <span style="font-size:.72rem;color:var(--muted)">INCOME</span>
              <span style="font-size:.9rem;font-weight:700;color:var(--success)">+${fmt(mInc)}</span>
            </div>
            <div style="display:flex;justify-content:space-between;align-items:center">
              <span style="font-size:.72rem;color:var(--muted)">EXPENSES</span>
              <span style="font-size:.9rem;font-weight:700;color:var(--danger)">-${fmt(mExp)}</span>
            </div>
            <div style="display:flex;justify-content:space-between;align-items:center;padding-top:5px;border-top:1px solid var(--border)">
              <span style="font-size:.72rem;color:var(--muted)">NET</span>
              <span style="font-size:1rem;font-weight:700;color:${_mNet >= 0 ? 'var(--success)' : 'var(--danger)'}">${_mNet >= 0 ? '+' : ''}${fmt(_mNet)}</span>
            </div>
          </div>`;
      }

      // Quick Add
      {
        _tileHtml['quick-add'] = `
          <div class="dawg-card-title">QUICK ADD</div>
          <div class="dawg-qa-wrap">
            <button class="dawg-qa-btn dawg-qa-expense" id="dawg-qa-expense">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
              EXPENSE
            </button>
            <button class="dawg-qa-btn dawg-qa-income" id="dawg-qa-income">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="7 17 12 12 17 17"/><polyline points="7 11 12 6 17 11"/></svg>
              INCOME
            </button>
          </div>`;
      }

      // Build the tile grid from layout
      const layout = loadDashLayout();
      const visibleTiles = layout.filter(t => t.visible && _tileHtml[t.id] && !(!_isDebt && !isPastDash && ['budget-week','budget-day'].includes(t.id)));
      const tileHtml = t => {
        const isTile = (t.id === 'budget-week' || t.id === 'budget-day');
        const cls = isTile ? 'dawg-budget-tile' : 'dawg-section-card';
        return `<div class="dawg-tile-wrap ${cls}" data-id="${t.id}" data-size="${t.size}">${_tileHtml[t.id]}</div>`;
      };
      const primaryIds = new Set(['budget-week', 'budget-day', 'bills-upcoming', 'transactions']);
      const primaryTiles = visibleTiles.filter(t => primaryIds.has(t.id));
      const secondaryTiles = visibleTiles.filter(t => !primaryIds.has(t.id));
      const collapseSecondary = !_isDebt && !isSimpleMode() && primaryTiles.length > 0 && secondaryTiles.length > 0;
      const gridHtml = collapseSecondary
        ? `<div class="dawg-tile-grid" id="dawg-tile-grid">${primaryTiles.map(tileHtml).join('')}</div>
           <details class="dash-more-details" id="dash-more-details">
             <summary><span>MORE DETAILS</span><span class="dash-more-count">${secondaryTiles.length}</span></summary>
             <div class="dawg-tile-grid dash-secondary-grid">${secondaryTiles.map(tileHtml).join('')}</div>
           </details>`
        : `<div class="dawg-tile-grid" id="dawg-tile-grid">${visibleTiles.map(tileHtml).join('')}</div>`;

      return `
        ${debtHtml}
        ${gridHtml}
        <button class="dash-layout-btn" id="dash-layout-btn">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:middle;margin-right:5px"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></svg>Customize Layout
        </button>
        ${insHtml}
        ${_inspoHtml()}`;
    })()}
  </div>`;
}

// ── dashboard ──────────────────────────────────────────────────────────────
// ── income budget planner ──────────────────────────────────────────────────
function getIncomeBudgetPlan() {
  const acct = state.accounts.find(a => a.id === currentAccountId);
  const ps   = acct?.paySchedule;
  if (!ps?.enabled || !ps.amount) return null;

  const monthlyIncome = ps.amount * _payMonthlyMultiplier(ps.frequency);
  const totalBills    = state.bills.reduce((s, b) => s + b.amount, 0);
  const savings       = Math.round(monthlyIncome * 0.20 / 5) * 5;
  const disposable    = Math.max(0, monthlyIncome - totalBills - savings);

  // Spending split of disposable income
  const splits = {
    Food:           0.26,
    Gas:            0.12,
    Car:            0.13,
    Home:           0.14,
    Entertainment:  0.10,
    Health:         0.09,
    Tools:          0.06,
    Boat:           0.04,
    Other:          0.06,
  };
  const suggestions = {};
  for (const [cat, pct] of Object.entries(splits)) {
    const v = Math.round(disposable * pct / 5) * 5;
    if (v > 0) suggestions[cat] = v;
  }

  return {
    monthlyIncome,
    perPaycheck: ps.amount,
    frequency:   ps.frequency,
    totalBills,
    savings,
    disposable,
    suggestions,
  };
}

// ── budgets ────────────────────────────────────────────────────────────────
const _BUDGET_PRESETS = {
  Food:          400,
  Gas:           150,
  Car:           200,
  Boat:          100,
  Tools:         75,
  Home:          300,
  Entertainment: 100,
  Health:        100,
  Other:         150,
};

function getSmartBudgetSuggestions() {
  const now = new Date();
  // Build a Set of the 3 prior month prefixes for fast membership test
  const monthSet = new Set();
  for (let i = 1; i <= 3; i++) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    monthSet.add(`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`);
  }
  // Single pass: accumulate per-category totals keyed by "cat|month"
  const byKey = {};
  for (const t of state.transactions) {
    // Suggestions represent discretionary spending. Bills, transfers and anything
    // explicitly excluded from the weekly plan already have their own place.
    if (t.type !== 'expense' || !t.date || t._xfer || isExcludedFromSpend(t)) continue;
    const m = t.date.slice(0, 7);
    if (!monthSet.has(m)) continue;
    const k = `${t.category}|${m}`;
    byKey[k] = (byKey[k] || 0) + t.amount;
  }
  const calculated = {};
  for (const cat of getCategories()) {
    const monthlySums = [...monthSet].map(m => byKey[`${cat}|${m}`] || 0).filter(v => v > 0);
    if (monthlySums.length >= 1) {
      const avg = monthlySums.reduce((s,v) => s+v, 0) / monthlySums.length;
      calculated[cat] = Math.ceil(avg / 5) * 5;
    }
  }

  if (Object.keys(calculated).length > 0) {
    return { suggestions: calculated, isPreset: false };
  }

  // No history yet — return sensible starter defaults for built-in categories only
  const presets = {};
  for (const cat of getCategories()) {
    if (_BUDGET_PRESETS[cat]) presets[cat] = _BUDGET_PRESETS[cat];
  }
  return { suggestions: presets, isPreset: true };
}

// Build a conservative spending target from the most recent eight weeks. Bills,
// transfers and user-excluded purchases are omitted; refunds reduce the net total.
// The result is capped by the Weekly Planner's live safe-to-spend figure.
function analyzeSmartBudget(txns, safeWeekly = null, refDate = new Date()) {
  const end = new Date(refDate); end.setHours(0, 0, 0, 0);
  const start = new Date(end); start.setDate(end.getDate() - 55);
  const startStr = localDateStr(start);
  const endStr = localDateStr(end);
  const grossByCategory = {};
  let gross = 0;
  let refunds = 0;
  let earliest = null;

  for (const t of (txns || [])) {
    if (!t?.date || t.date < startStr || t.date > endStr || t._xfer || isExcludedFromSpend(t)) continue;
    if (t.type === 'expense') {
      const amount = Number(t.amount) || 0;
      if (amount <= 0) continue;
      const category = t.category || 'Other';
      grossByCategory[category] = (grossByCategory[category] || 0) + amount;
      gross += amount;
      if (!earliest || t.date < earliest) earliest = t.date;
    } else if (isRefundIncome(t)) {
      refunds += Number(t.amount) || 0;
      if (!earliest || t.date < earliest) earliest = t.date;
    }
  }

  if (gross <= 0) return null;
  const net = Math.max(0, gross - refunds);
  const first = earliest ? new Date(earliest + 'T00:00:00') : start;
  const observedDays = Math.max(14, Math.min(56, Math.round((end - first) / 86400000) + 1));
  const observedWeeks = observedDays / 7;
  const historyWeekly = net / observedWeeks;
  const historyWithRoom = historyWeekly * 1.08;
  const hasSafeLimit = safeWeekly !== null && safeWeekly !== undefined && Number.isFinite(Number(safeWeekly));
  const safeLimit = hasSafeLimit ? Math.max(0, Number(safeWeekly)) : null;
  const cappedWeekly = hasSafeLimit ? Math.min(historyWithRoom, safeLimit) : historyWithRoom;
  const roundedWeekly = Math.max(0, Math.round(cappedWeekly / 5) * 5);
  const weeklyTarget = hasSafeLimit ? Math.min(roundedWeekly, safeLimit) : roundedWeekly;
  const dailyTarget = weeklyTarget / 7;
  const monthlyTarget = weeklyTarget * 52 / 12;
  const refundScale = gross > 0 ? net / gross : 0;
  const netByCategory = Object.fromEntries(
    Object.entries(grossByCategory).map(([cat, amount]) => [cat, amount * refundScale])
  );
  const netCategoryTotal = Object.values(netByCategory).reduce((sum, amount) => sum + amount, 0);
  const categoryBudgets = {};
  if (netCategoryTotal > 0 && monthlyTarget > 0) {
    for (const [cat, amount] of Object.entries(netByCategory)) {
      const suggested = monthlyTarget * amount / netCategoryTotal;
      categoryBudgets[cat] = Math.max(5, Math.round(suggested / 5) * 5);
    }
  }

  return {
    categoryBudgets,
    weeklyTarget,
    dailyTarget,
    historyWeekly,
    safeWeekly: safeLimit,
    observedDays,
    netSpend: net,
    refunds,
  };
}

function getSmartSpendingPlan() {
  const { income, expense } = totals();
  const balance = (state.startingBalance || 0) + income - expense;
  const settings = weeklyPlanInputs();
  const stopAt = Math.max(0, Number(settings.stop_at) || 0);
  const bills = weeklyBillsReserve(settings);
  const now = new Date(); now.setHours(0, 0, 0, 0);
  const monday = new Date(now);
  monday.setDate(now.getDate() - (now.getDay() === 0 ? 6 : now.getDay() - 1));
  const { weeksLeft } = monthWindow(now, monday);
  const safeWeekly = dynamicSpendingLimit(balance, stopAt, bills, weeksLeft);
  return analyzeSmartBudget(state.transactions, safeWeekly, now);
}

function showSmartBudgetPlanner() {
  if (currentTab === 'weekly' && !validateWeeklyPlanForm()) return;
  const plan = getSmartSpendingPlan();
  if (!plan) {
    _toast('Add at least two weeks of spending to build a smart budget.');
    return;
  }
  if (plan.weeklyTarget <= 0 || !Object.keys(plan.categoryBudgets).length) {
    _toast('Your safe spending limit is $0. Adjust your bills or minimum balance first.');
    return;
  }
  const rows = Object.entries(plan.categoryBudgets)
    .sort((a, b) => b[1] - a[1])
    .map(([cat, amount]) => `<div class="smart-plan-row"><span class="cat-dot" style="background:${catColor(cat, '#9896a4')}"></span><span>${_escHtml(cat)}</span><strong>${fmt(amount)}/mo</strong></div>`)
    .join('');
  const ov = document.createElement('div');
  ov.className = 'smart-plan-overlay';
  ov.innerHTML = `<div class="smart-plan-modal" role="dialog" aria-modal="true" aria-labelledby="smart-plan-title">
    <div class="smart-plan-head"><div><span class="smart-plan-kicker">PREVIEW</span><h2 id="smart-plan-title">Suggested spending plan</h2></div><button class="smart-plan-close" aria-label="Close">×</button></div>
    <div class="smart-plan-targets">
      <div><span>Weekly target</span><strong>${fmt(plan.weeklyTarget)}</strong></div>
      <div><span>Daily target</span><strong>${fmt(plan.dailyTarget)}</strong></div>
    </div>
    <div class="smart-plan-meta">Based on ${Math.round(plan.observedDays / 7)} weeks of recent spending. Available weekly limit: ${fmt(plan.safeWeekly)}.</div><p class="code-hint">Apply saves these category budgets and your weekly target, together with the plan settings shown on Weekly.</p>
    <div class="smart-plan-rows">${rows}</div>
    <div class="smart-plan-actions"><button class="btn-secondary" id="smart-plan-cancel">Cancel</button><button class="btn-primary" id="smart-plan-apply">Apply Plan</button></div>
  </div>`;
  document.body.appendChild(ov);
  const close = () => { ov.remove(); releaseFocus(); };
  const releaseFocus = manageModalFocus(ov, ov.querySelector('#smart-plan-cancel'), close);
  ov.querySelector('.smart-plan-close').addEventListener('click', close);
  ov.querySelector('#smart-plan-cancel').addEventListener('click', close);
  ov.addEventListener('click', e => { if (e.target === ov) close(); });
  ov.querySelector('#smart-plan-apply').addEventListener('click', async () => {
    await api.saveBudgets({ ...state.budgets, ...plan.categoryBudgets });
    await api.saveWeeklyPlan({
      ...weeklyPlanInputs(),
      smart_target_weekly: plan.weeklyTarget,
      smart_target_daily: plan.dailyTarget,
      smart_plan_date: today(),
    });
    completeGettingStartedStep('plan');
    close();
    render();
    _toast('Category budgets and weekly target saved.');
  });
}

function renderBudgets() {
  const m = localMonthKey();
  const { bycat } = monthTotals(m);

  // ── Income Budget Planner card ───────────────────────────────────────────
  const plan = getIncomeBudgetPlan();
  const freqLabel = { weekly:'week', biweekly:'2 weeks', semimonthly:'semi-month', monthly:'month' };
  const planHtml = plan ? (() => {
    const rows = Object.entries(plan.suggestions).map(([cat, amt]) => {
      const pct      = plan.disposable > 0 ? Math.round(amt / plan.disposable * 100) : 0;
      const _catCol = catColor(cat, '#9896a4');
      return `<div class="ibp-row">
        <span class="cat-dot" style="background:${_catCol}"></span>
        <span class="ibp-cat">${cat}</span>
        <div class="ibp-bar-wrap"><div class="ibp-bar" style="width:${_boostBar(pct)}%;background:${_catCol}"></div></div>
        <span class="ibp-pct">${pct}%</span>
        <span class="ibp-amt">${fmt(amt)}</span>
        <button class="budget-suggest-apply ibp-apply" data-cat="${cat}" data-amt="${amt}" style="padding:3px 8px;font-size:.68rem">Apply</button>
      </div>`;
    }).join('');
    return `
    <div class="ibp-card">
      <div class="ibp-hdr">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>
        Income Budget Planner
      </div>
      <div class="ibp-income-row">
        <div class="ibp-income-block">
          <span class="ibp-income-lbl">Per paycheck</span>
          <span class="ibp-income-val">${fmt(plan.perPaycheck)}</span>
          <span class="ibp-income-sub">every ${freqLabel[plan.frequency]||plan.frequency}</span>
        </div>
        <div class="ibp-income-block">
          <span class="ibp-income-lbl">Monthly est.</span>
          <span class="ibp-income-val">${fmt(plan.monthlyIncome)}</span>
          <span class="ibp-income-sub">gross</span>
        </div>
        <div class="ibp-income-block">
          <span class="ibp-income-lbl">After bills</span>
          <span class="ibp-income-val" style="color:var(--accent)">${fmt(plan.disposable + plan.savings)}</span>
          <span class="ibp-income-sub">−${fmt(plan.totalBills)} bills</span>
        </div>
      </div>
      <div class="ibp-savings-row">
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21V5a2 2 0 0 0-2-2H7a2 2 0 0 0-2 2v16m14 0H5m14 0h2M5 21H3m2 0v-4a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v4"/></svg>
        Suggested savings: <strong>${fmt(plan.savings)}/mo</strong>
        <span style="color:var(--muted);font-size:.7rem"> (20% of income)</span>
      </div>
      <p style="font-size:.72rem;color:var(--muted);margin-bottom:8px">Remaining ${fmt(plan.disposable)} split across spending categories:</p>
      <div class="ibp-rows">${rows}</div>
      <button id="ibp-apply-all" class="btn-primary" style="width:100%;margin-top:10px;font-size:.82rem">Apply All to Budget Limits</button>
    </div>`;
  })() : '';

  const { suggestions, isPreset } = getSmartBudgetSuggestions();
  const hasSuggestions = Object.keys(suggestions).length > 0;
  const suggestionsHtml = hasSuggestions ? `
    <div class="budget-suggest-banner${isPreset ? ' budget-suggest-preset' : ''}">
      <div class="budget-suggest-hdr">
        ${isPreset
          ? `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>
            Starter Budget Pack`
          : `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="8"/><line x1="12" y1="12" x2="12" y2="16"/></svg>
            Smart Suggestions`
        }
        <span style="font-size:.75rem;font-weight:500;color:var(--muted)">
          ${isPreset ? 'common starting points — adjust to your life' : 'based on your last 3 months'}
        </span>
      </div>
      ${isPreset ? `<p style="font-size:.75rem;color:var(--muted);margin-bottom:10px;line-height:1.4">No spending history yet. Here are reasonable defaults to get you started — apply any and edit the numbers to fit your situation.</p>` : ''}
      <div class="budget-suggest-chips">
        ${Object.entries(suggestions).map(([cat, amt]) => {
          const _catCol = catColor(cat, '#9896a4');
          return `<div class="budget-suggest-chip">
            <span class="cat-dot" style="background:${_catCol}"></span>
            <span class="budget-suggest-cat">${cat}</span>
            <span class="budget-suggest-amt">${fmt(amt)}</span>
            <button class="budget-suggest-apply" data-cat="${cat}" data-amt="${amt}">Apply</button>
          </div>`;
        }).join('')}
      </div>
      <button id="budget-apply-all" class="btn-secondary" style="margin-top:10px;width:100%">${isPreset ? 'Apply All Defaults' : 'Apply All Suggestions'}</button>
    </div>` : '';
  const rows = getCategories().map(cat => {
    const spent    = bycat[cat] || 0;
    const limit    = parseFloat(state.budgets[cat] || 0);
    const pct      = limit > 0 ? Math.min(spent / limit * 100, 100) : 0;
    const _catCol = catColor(cat, '#9896a4');
    const barColor = pct >= 90 ? 'var(--danger)' : pct >= 75 ? 'var(--warn)' : _catCol;
    const progressHtml = limit > 0 ? `
      <div class="budget-progress-wrap">
        <div class="breakdown-bar-bg small"><div class="breakdown-bar-fill" style="width:${_boostBar(pct)}%;background:${barColor}"></div></div>
        <span class="budget-spent-lbl" style="color:${barColor}">${fmt(spent)} / ${fmt(limit)}</span>
      </div>` : '';
    return `
      <div class="form-row budget-row">
        <label class="form-label"><span class="cat-dot" style="background:${_catCol}"></span>${cat}</label>
        <input type="number" class="form-input" id="budget-${cat}" placeholder="no limit" value="${state.budgets[cat] || ''}" inputmode="decimal">
        ${progressHtml}
      </div>`;
  }).join('');
  return `
    <div class="page">
      <h1 class="page-title">Budget Limits</h1>
      <p class="page-sub">monthly cap per category</p>
      ${planHtml}
      ${suggestionsHtml}
      <div class="form-card">
        ${rows}
        <div class="btn-row">
          <button id="save-budgets" class="btn-primary">Save</button>
          <span id="budgets-status"></span>
        </div>
      </div>
    </div>`;
}

function attachBudgets() {
  // Apply single chip (smart suggestion OR planner row)
  document.querySelectorAll('.budget-suggest-apply').forEach(btn => {
    btn.addEventListener('click', () => {
      const inp = document.getElementById('budget-' + btn.dataset.cat);
      if (inp) { inp.value = btn.dataset.amt; btn.textContent = '✓'; btn.disabled = true; }
    });
  });
  // Apply all smart suggestions
  document.getElementById('budget-apply-all')?.addEventListener('click', () => {
    const { suggestions } = getSmartBudgetSuggestions();
    Object.entries(suggestions).forEach(([cat, amt]) => {
      const inp = document.getElementById('budget-' + cat);
      if (inp) inp.value = amt;
    });
    document.querySelectorAll('.budget-suggest-apply').forEach(btn => { btn.textContent = '✓'; btn.disabled = true; });
  });
  // Apply all planner suggestions
  document.getElementById('ibp-apply-all')?.addEventListener('click', () => {
    const plan = getIncomeBudgetPlan();
    if (!plan) return;
    Object.entries(plan.suggestions).forEach(([cat, amt]) => {
      const inp = document.getElementById('budget-' + cat);
      if (inp) inp.value = amt;
    });
    document.querySelectorAll('.ibp-apply').forEach(btn => { btn.textContent = '✓'; btn.disabled = true; });
  });
  document.getElementById('save-budgets')?.addEventListener('click', async () => {
    const dict = {};
    getCategories().forEach(cat => {
      const val = document.getElementById('budget-' + cat)?.value;
      if (val) dict[cat] = parseFloat(val);
    });
    await api.saveBudgets(dict);
    const status = document.getElementById('budgets-status');
    if (status) { status.textContent = '✓ Saved'; setTimeout(() => { status.textContent = ''; }, 3000); }
  });
}

// ── challenges ─────────────────────────────────────────────────────────────
const CHALLENGE_TYPES = {
  no_spend_weekend: {
    name: 'No-Spend Weekend',
    icon: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="4.93" y1="4.93" x2="19.07" y2="19.07"/></svg>`,
    desc: 'No non-essential spending Sat & Sun. Auto-tracked each weekend.',
  },
  '52_week': {
    name: '52-Week Challenge',
    icon: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>`,
    desc: 'Check off each week of the year as you hit your weekly goal.',
  },
  spending_freeze: {
    name: 'Spending Freeze',
    icon: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="2" x2="12" y2="22"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>`,
    desc: 'Zero spending in a chosen category for a set number of days.',
  },
  beat_last_month: {
    name: 'Beat Last Month',
    icon: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 6 13.5 15.5 8.5 10.5 1 18"/><polyline points="17 6 23 6 23 12"/></svg>`,
    desc: 'Spend less this month than last month in a chosen category.',
  },
};

function _challengeAutoStatus(ch) {
  // Returns 'pass'|'fail'|'pending' for auto-tracked challenges based on transactions
  const today = new Date(); today.setHours(0,0,0,0);
  if (ch.type === 'no_spend_weekend') {
    // Check the most recently passed weekend (last Sat-Sun pair)
    const day = today.getDay(); // 0=Sun … 6=Sat
    const lastSun = new Date(today); lastSun.setDate(today.getDate() - (day === 0 ? 0 : day));
    const lastSat = new Date(lastSun); lastSat.setDate(lastSun.getDate() - 1);
    const fmt2 = d => d.toISOString().slice(0, 10);
    const spent = state.transactions.filter(t =>
      t.type === 'expense' && (t.date === fmt2(lastSat) || t.date === fmt2(lastSun))
    ).reduce((s, t) => s + t.amount, 0);
    return spent > 0 ? 'fail' : 'pass';
  }
  if (ch.type === 'spending_freeze') {
    const cat     = ch.data.category;
    const endDate = ch.data.endDate;
    const start   = ch.started;
    const spent   = state.transactions.filter(t =>
      t.type === 'expense' && t.category === cat && t.date >= start && t.date <= endDate
    ).reduce((s, t) => s + t.amount, 0);
    if (ch.data.endDate < today.toISOString().slice(0,10)) return spent === 0 ? 'pass' : 'fail';
    return spent > 0 ? 'fail' : 'pending';
  }
  if (ch.type === 'beat_last_month') {
    const cat    = ch.data.category;
    const target = ch.data.target;
    const month  = ch.data.month;
    const spent  = state.transactions.filter(t =>
      t.type === 'expense' && t.category === cat && t.date.startsWith(month)
    ).reduce((s, t) => s + t.amount, 0);
    const curMonth = localMonthKey(today);
    if (curMonth > month) return spent < target ? 'pass' : 'fail';
    return spent < target ? 'pending' : 'fail';
  }
  return 'pending';
}

function renderChallenges() {
  const today    = new Date(); today.setHours(0,0,0,0);
  const todayStr = today.toISOString().slice(0, 10);
  const active   = state.challenges.filter(c => c.status === 'active');
  const done     = state.challenges.filter(c => c.status !== 'active');

  const catOptions = getCategories().map(c => `<option>${_escHtml(c)}</option>`).join('');

  const cardHtml = ch => {
    const def      = CHALLENGE_TYPES[ch.type] || {};
    const statusCls = ch.status === 'completed' ? 'completed' : ch.status === 'abandoned' ? 'abandoned' : 'active';
    const badgeTxt  = ch.status === 'completed' ? 'Done' : ch.status === 'abandoned' ? 'Abandoned' : 'Active';

    let progressHtml = '';
    let extraHtml    = '';
    let autoStatus   = '';

    if (ch.type === '52_week') {
      const checked  = ch.data.checkedWeeks || [];
      const cells    = Array.from({ length: 52 }, (_, i) => {
        const wk = i + 1;
        const isDone = checked.includes(wk);
        // Rough current week of year
        const start  = new Date(ch.started + 'T00:00:00');
        const elapsed = Math.floor((today - start) / 604800000) + 1;
        const isCur  = wk === elapsed;
        return `<div class="challenge-week-cell${isDone ? ' done' : isCur ? ' current' : ''}" data-id="${ch.id}" data-wk="${wk}" title="Week ${wk}">${wk}</div>`;
      }).join('');
      const pct = Math.round((checked.length / 52) * 100);
      progressHtml = `
        <div class="challenge-progress-bar"><div class="challenge-progress-fill" style="width:${pct}%"></div></div>`;
      extraHtml = `<div class="challenge-week-grid">${cells}</div>`;
    } else if (ch.type === 'no_spend_weekend') {
      const weekends = ch.data.completedWeekends || [];
      const total    = weekends.length;
      const pct      = Math.min(Math.round((total / 8) * 100), 100); // show out of ~8 weekends
      autoStatus     = _challengeAutoStatus(ch);
      progressHtml   = `
        <div style="font-size:.75rem;color:var(--muted);margin-bottom:6px">
          ${total} weekend${total !== 1 ? 's' : ''} completed
          ${autoStatus === 'pass' ? '<span style="color:var(--success);font-weight:700;margin-left:6px">✓ This weekend</span>' : autoStatus === 'fail' ? '<span style="color:var(--danger);font-weight:700;margin-left:6px">✗ Spending detected</span>' : ''}
        </div>
        <div class="challenge-progress-bar"><div class="challenge-progress-fill" style="width:${pct}%"></div></div>`;
    } else if (ch.type === 'spending_freeze') {
      autoStatus   = _challengeAutoStatus(ch);
      const days   = Math.max(0, Math.ceil((new Date(ch.data.endDate + 'T00:00:00') - today) / 86400000));
      progressHtml = `
        <div style="font-size:.75rem;color:var(--muted);margin-bottom:6px">
          ${_escHtml(ch.data.category)} · ${days} day${days !== 1 ? 's' : ''} left
          ${autoStatus === 'pass' ? '<span style="color:var(--success);font-weight:700;margin-left:6px">✓ On track</span>' : autoStatus === 'fail' ? '<span style="color:var(--danger);font-weight:700;margin-left:6px">✗ Spending detected</span>' : ''}
        </div>`;
    } else if (ch.type === 'beat_last_month') {
      autoStatus   = _challengeAutoStatus(ch);
      const spent  = state.transactions.filter(t =>
        t.type === 'expense' && t.category === ch.data.category && t.date.startsWith(ch.data.month)
      ).reduce((s, t) => s + t.amount, 0);
      const pct    = ch.data.target > 0 ? Math.min(Math.round((spent / ch.data.target) * 100), 100) : 0;
      const barCol = pct >= 100 ? 'var(--danger)' : pct >= 80 ? 'var(--warn)' : 'var(--accent)';
      progressHtml = `
        <div style="font-size:.75rem;color:var(--muted);margin-bottom:6px">
          ${_escHtml(ch.data.category)} · ${fmt(spent)} of ${fmt(ch.data.target)} target
          ${autoStatus === 'pass' ? '<span style="color:var(--success);font-weight:700;margin-left:6px">✓ Winning</span>' : autoStatus === 'fail' ? '<span style="color:var(--danger);font-weight:700;margin-left:6px">✗ Over target</span>' : ''}
        </div>
        <div class="challenge-progress-bar"><div class="challenge-progress-fill" style="width:${pct}%;background:${barCol}"></div></div>`;
    }

    const streakHtml = ch.streak > 0 ? `<div class="challenge-streak">
      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/></svg>
      ${ch.streak} streak
    </div>` : '';

    const actionBtns = ch.status === 'active' ? `
      <button class="btn-xs challenge-abandon-btn" data-id="${ch.id}" style="background:rgba(255,69,58,.12);color:var(--danger);border-color:rgba(255,69,58,.3)">Abandon</button>
    ` : '';

    return `
      <div class="challenge-card challenge-${statusCls}" data-id="${ch.id}">
        <div class="challenge-card-hdr">
          <div class="challenge-icon">${def.icon || ''}</div>
          <div class="challenge-name">${ch.name || def.name}</div>
          <span class="challenge-status-badge ${statusCls}">${badgeTxt}</span>
        </div>
        <div class="challenge-desc">${def.desc || ''}</div>
        ${streakHtml}
        ${progressHtml}
        ${extraHtml}
        <div class="challenge-actions">${actionBtns}</div>
      </div>`;
  };

  const activeHtml = active.length
    ? active.map(cardHtml).join('')
    : emptyState('No active challenges', 'Start one below to build the habit');

  const doneHtml = done.length
    ? `<h2 class="section-title" style="margin-top:18px">Past Challenges</h2>${done.map(cardHtml).join('')}`
    : '';

  return `
    <div class="page">
      <h1 class="page-title">Challenges</h1>
      <p class="page-sub">push yourself, build better habits</p>

      <div class="challenge-grid">
        ${activeHtml}
        ${doneHtml}
      </div>

      <div class="challenge-add-form">
        <h2 class="section-title" style="margin:0 0 12px">Start a Challenge</h2>
        <div class="challenge-type-grid">
          ${Object.entries(CHALLENGE_TYPES).map(([key, def]) => `
            <button class="challenge-type-btn" data-type="${key}">
              <span class="challenge-type-icon">${def.icon}</span>
              <span class="challenge-type-name">${def.name}</span>
              <span class="challenge-type-desc">${def.desc}</span>
            </button>
          `).join('')}
        </div>

        <div id="challenge-form-fields" style="display:none">
          <div class="form-row" id="challenge-cat-row" style="display:none">
            <label class="form-label">Category</label>
            <select id="challenge-cat" class="form-input">${catOptions}</select>
          </div>
          <div class="form-row" id="challenge-days-row" style="display:none">
            <label class="form-label">Duration (days)</label>
            <input type="number" id="challenge-days" class="form-input" placeholder="30" min="1" max="365" inputmode="numeric">
          </div>
          <div id="challenge-status" class="form-status"></div>
          <button id="challenge-start-btn" class="btn-primary" style="width:100%">Start Challenge</button>
        </div>
      </div>
    </div>`;
}

function attachChallenges() {
  let selectedType = null;

  const fieldsEl = document.getElementById('challenge-form-fields');
  const catRow   = document.getElementById('challenge-cat-row');
  const daysRow  = document.getElementById('challenge-days-row');

  document.querySelectorAll('.challenge-type-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.challenge-type-btn').forEach(b => b.classList.remove('selected'));
      btn.classList.add('selected');
      selectedType = btn.dataset.type;
      fieldsEl.style.display = 'block';
      catRow.style.display  = (selectedType === 'spending_freeze' || selectedType === 'beat_last_month') ? '' : 'none';
      daysRow.style.display = (selectedType === 'spending_freeze') ? '' : 'none';
    });
  });

  document.getElementById('challenge-start-btn')?.addEventListener('click', async () => {
    if (!selectedType) { showStatus('challenge-status', 'Pick a challenge type.', 'error'); return; }
    const today   = new Date(); today.setHours(0,0,0,0);
    const todayStr = today.toISOString().slice(0,10);
    const def      = CHALLENGE_TYPES[selectedType];
    let data       = {};

    if (selectedType === 'spending_freeze') {
      const cat  = document.getElementById('challenge-cat')?.value;
      const days = parseInt(document.getElementById('challenge-days')?.value);
      if (!cat)              { showStatus('challenge-status', 'Pick a category.', 'error'); return; }
      if (!days || days < 1) { showStatus('challenge-status', 'Enter a valid duration.', 'error'); return; }
      const end = new Date(today); end.setDate(end.getDate() + days - 1);
      data = { category: cat, endDate: end.toISOString().slice(0,10) };
    } else if (selectedType === 'beat_last_month') {
      const cat = document.getElementById('challenge-cat')?.value;
      if (!cat) { showStatus('challenge-status', 'Pick a category.', 'error'); return; }
      const now = new Date();
      const month = `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}`;
      const prevM = new Date(now.getFullYear(), now.getMonth()-1, 1);
      const prevKey = `${prevM.getFullYear()}-${String(prevM.getMonth()+1).padStart(2,'0')}`;
      const lastSpent = state.transactions
        .filter(t => t.type==='expense' && t.category===cat && t.date.startsWith(prevKey))
        .reduce((s,t) => s+t.amount, 0);
      const target = lastSpent > 0 ? lastSpent : 100;
      data = { category: cat, month, target };
    } else if (selectedType === 'no_spend_weekend') {
      data = { completedWeekends: [] };
    } else if (selectedType === '52_week') {
      data = { checkedWeeks: [] };
    }

    // Prevent duplicate active same-type challenges
    if (state.challenges.some(c => c.type === selectedType && c.status === 'active')) {
      showStatus('challenge-status', 'You already have an active challenge of this type.', 'error');
      return;
    }

    state.challenges.push({
      id: Date.now(),
      type: selectedType,
      name: def.name,
      started: todayStr,
      status: 'active',
      streak: 0,
      data,
    });
    await api.saveChallenges(state.challenges);
    render();
  });

  // 52-week check-off
  document.querySelectorAll('.challenge-week-cell').forEach(cell => {
    cell.addEventListener('click', async () => {
      const id = parseInt(cell.dataset.id);
      const wk = parseInt(cell.dataset.wk);
      const ch = state.challenges.find(c => c.id === id);
      if (!ch || ch.status !== 'active') return;
      ch.data.checkedWeeks = ch.data.checkedWeeks || [];
      if (ch.data.checkedWeeks.includes(wk)) {
        ch.data.checkedWeeks = ch.data.checkedWeeks.filter(w => w !== wk);
      } else {
        ch.data.checkedWeeks.push(wk);
        // Streak = consecutive weeks from week 1
        let streak = 0;
        for (let i = 1; i <= 52; i++) {
          if (ch.data.checkedWeeks.includes(i)) streak++;
          else break;
        }
        ch.streak = streak;
        // Complete at 52
        if (ch.data.checkedWeeks.length >= 52) {
          ch.status = 'completed';
          await api.saveChallenges(state.challenges);
          _showChallengeComplete(ch);
          return;
        }
      }
      await api.saveChallenges(state.challenges);
      render();
    });
  });

  // No-spend weekend: auto-check last weekend on page load
  const noSpendActive = state.challenges.filter(c => c.type === 'no_spend_weekend' && c.status === 'active');
  noSpendActive.forEach(async ch => {
    const status = _challengeAutoStatus(ch);
    if (status === 'pass') {
      const today  = new Date(); today.setHours(0,0,0,0);
      const day    = today.getDay();
      const lastSun = new Date(today); lastSun.setDate(today.getDate() - (day === 0 ? 0 : day));
      const weekKey = lastSun.toISOString().slice(0,10);
      ch.data.completedWeekends = ch.data.completedWeekends || [];
      if (!ch.data.completedWeekends.includes(weekKey)) {
        ch.data.completedWeekends.push(weekKey);
        ch.streak = ch.data.completedWeekends.length;
        await api.saveChallenges(state.challenges);
      }
    }
  });

  // Spending freeze / beat last month: auto-complete if passed
  const autoCheck = state.challenges.filter(c =>
    (c.type === 'spending_freeze' || c.type === 'beat_last_month') && c.status === 'active'
  );
  autoCheck.forEach(async ch => {
    const status = _challengeAutoStatus(ch);
    if (status === 'pass') {
      const todayStr = today();
      const endPast = ch.type === 'spending_freeze'
        ? ch.data.endDate < todayStr
        : ch.data.month < todayStr.slice(0,7);
      if (endPast && ch.status !== 'completed') {
        ch.status = 'completed';
        await api.saveChallenges(state.challenges);
        _showChallengeComplete(ch);
        return;
      }
    }
  });

  // Abandon button
  document.querySelectorAll('.challenge-abandon-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const id = parseInt(btn.dataset.id);
      const ch = state.challenges.find(c => c.id === id);
      if (!ch) return;
      showConfirmModal({
        title: 'Abandon Challenge',
        message: `Give up on "${ch.name}"? You can always start a new one.`,
        confirmText: 'Abandon',
        danger: true,
        onConfirm: async () => {
          ch.status = 'abandoned';
          await api.saveChallenges(state.challenges);
          render();
        },
      });
    });
  });
}

function _showChallengeComplete(ch) {
  const ov = document.createElement('div');
  ov.className = 'challenge-celebrate';
  ov.innerHTML = `
    <div class="challenge-celebrate-inner">
      <div class="challenge-celebrate-icon">
        <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22"/><path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2Z"/></svg>
      </div>
      <div class="challenge-celebrate-title">Challenge Complete!</div>
      <div class="challenge-celebrate-sub">${ch.name} — well done, you crushed it!</div>
      <button class="btn-primary" style="width:100%" id="challenge-celebrate-close">Nice!</button>
    </div>`;
  document.body.appendChild(ov);
  ov.querySelector('#challenge-celebrate-close')?.addEventListener('click', () => { ov.remove(); render(); });
}

// ── add ────────────────────────────────────────────────────────────────────
function renderAdd() {
  const _adv = isSimpleMode() ? ' style="display:none"' : '';   // hide advanced rows in Simple mode
  // Autocomplete suggestions from past transaction descriptions (most recent first)
  const _descSeen = new Set();
  const _descSugg = [...state.transactions].reverse()
    .map(t => t.description).filter(d => d && d !== '—')
    .filter(d => { const k = d.trim().toLowerCase(); if (_descSeen.has(k)) return false; _descSeen.add(k); return true; })
    .slice(0, 60)
    .map(d => `<option value="${String(d).replace(/"/g, '&quot;')}"></option>`).join('');
  const catOptions  = getCategories().map(c => `<option>${_escHtml(c)}</option>`).join('');
  const acctOptions = activeAccounts().map(a => `<option value="${a.id}"${a.id === currentAccountId ? ' selected' : ''}>${_escHtml(a.name)}</option>`).join('');
  const toAcctOptions = activeAccounts().map(a => `<option value="${a.id}"${a.id === currentAccountId ? ' selected' : ''}>${_escHtml(a.name)}</option>`).join('');
  return `
    <div class="page entry-page">
      <h1 class="page-title">Add Entry</h1>
      ${_returnToBankReview ? '<div class="entry-review-return"><span>Bank review saved</span><button type="button" class="overview-link" id="add-return-review">Return to review →</button></div>' : ''}
      <form class="form-card entry-card entry-form" id="entry-form" autocomplete="off">

        <div class="form-row">
          <label class="form-label sr-only">Entry type</label>
          <div class="radio-group entry-type-segments">
            <label class="radio-label"><input type="radio" name="etype" value="expense" checked> Expense</label>
            <label class="radio-label"><input type="radio" name="etype" value="income"> Income</label>
            <label class="radio-label"><input type="radio" name="etype" value="transfer"> Transfer</label>
          </div>
        </div>
        <div class="entry-money-grid">
        <div class="form-row">
          <label class="form-label" for="add-amount">Amount ($)</label>
          <div class="amount-wrap">
            <input type="number" id="add-amount" enterkeyhint="next" aria-describedby="add-amount-error" class="form-input" placeholder="0.00" step="0.01" min="0" inputmode="decimal">
            <button type="button" id="add-calc-btn" class="calc-trigger" aria-label="Open calculator" title="Calculator">
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="2" width="16" height="20" rx="2"/><line x1="8" y1="6" x2="16" y2="6"/><line x1="8" y1="11" x2="8" y2="11"/><line x1="12" y1="11" x2="12" y2="11"/><line x1="16" y1="11" x2="16" y2="11"/><line x1="8" y1="15" x2="8" y2="15"/><line x1="12" y1="15" x2="12" y2="15"/><line x1="16" y1="15" x2="16" y2="18"/></svg>
            </button>
          </div>
          <div id="add-amount-error" class="form-status" aria-live="polite"></div>
        </div>

        <div class="form-row" id="add-cat-row">
          <label class="form-label" for="add-cat">Category</label>
          <div style="flex:1">
            <select id="add-cat" class="form-input">${getCategories().map(c=>`<option value="${_escHtml(c)}">${_escHtml(c)}</option>`).join('')}<option value="__custom__">Custom…</option></select>
            <input type="text" id="add-cat-custom" aria-label="Custom category" class="form-input" placeholder="Type custom category" style="display:none;margin-top:6px">
          </div>
        </div>
        </div>
        <div class="form-row" id="add-desc-row">
          <label class="form-label" for="add-desc">Description</label>
          <input type="text" id="add-desc" enterkeyhint="done" class="form-input" placeholder="Merchant or 24.50 gas yesterday" list="desc-suggestions" autocomplete="off">
          <datalist id="desc-suggestions">${_descSugg}</datalist>
        </div>
        <div id="entry-tools"><button type="button" class="overview-link" id="quick-fill" hidden></button>
          <div id="entry-recent" aria-label="Recent purchases"></div></div>
        <details class="entry-options" id="add-options">
          <summary><span class="entry-details-label">Details</span><span id="entry-details-summary">Account, status &amp; date</span></summary>
          <div class="entry-options-body">
        <div class="form-row">
          <label class="form-label" for="add-acct">From Account</label>
          <select id="add-acct" class="form-input form-select">${acctOptions}</select>
        </div>
        <div class="form-row" id="add-to-acct-row" style="display:none">
          <label class="form-label" for="add-to-acct">To / Pay</label>
          <select id="add-to-acct" class="form-input form-select">${toAcctOptions}</select>
        </div>
        <div class="entry-shortcuts" id="entry-shortcuts"><button type="button" data-entry-option="split-toggle">Split categories</button><button type="button" data-entry-option="add-recurring">Repeat monthly</button></div>

        <fieldset class="entry-purchase-status" id="add-purchase-status"><legend>Purchase status</legend><div class="entry-status-segments"><label><input type="radio" name="purchase-status" value="posted" checked><span>Posted</span></label><label><input type="radio" name="purchase-status" value="pending"><span>Pending</span></label></div><p class="code-hint">Pending purchases reserve money on their entry date. Posting won’t deduct again.</p></fieldset>
        <div class="form-row">
          <label class="form-label" for="add-date">Date</label>
          <input type="date" id="add-date" class="form-input" value="${_returnToBankReview?.date || today()}">
        </div>
        <div class="form-row" id="add-recurring-row"${_adv}>
          <label class="form-label">Recurring</label>
          <label class="radio-label"><input type="checkbox" id="add-recurring"> Auto-add monthly</label>
        </div>
        <div class="form-row" id="add-exclude-row"${_adv}>
          <label class="form-label">Weekly budget</label>
          <label class="radio-label"><input type="checkbox" id="add-exclude-budget"> Don't count toward weekly spending</label>
        </div>
        <div class="form-row" id="add-split-row"${_adv}>
          <label class="form-label" style="align-self:flex-start;padding-top:2px">Split</label>
          <div style="flex:1">
            <label class="radio-label" style="margin-bottom:4px">
              <input type="checkbox" id="split-toggle"> Split between categories
            </label>
            <div id="split-section" style="display:none;margin-top:8px">
              <div id="split-rows-container"></div>
              <button type="button" id="split-add-row-btn" class="btn-xs" style="margin-top:4px">+ Add split</button>
              <div id="split-summary" style="font-size:.8rem;margin-top:6px;font-weight:600"></div>
            </div>
          </div>
        </div>
        ${(() => {
          const tmpls = getCommonTemplates();
          if (!tmpls.length) return '';
          return `<div class="form-row tmpl-row" id="add-tmpl-row">
          <label class="form-label">Frequent</label>
          <div class="tmpl-chips" id="add-tmpl-chips">
            ${tmpls.map((t, i) => `<button type="button" class="tmpl-chip" data-tmpl="${i}" title="Tap to fill — logged ~daily">
              <span class="cat-dot" style="background:${catColor(t.category, '#9896a4')}"></span>
              <span class="tmpl-chip-lbl">${_escHtml(t.description || t.category)}</span>
              <span class="tmpl-chip-amt">${fmt(t.amount)}</span>
            </button>`).join('')}
          </div>
        </div>`;
        })()}
          </div>
        </details>
        <div class="entry-save-bar"><div id="add-status" class="form-status" role="status"></div><button type="submit" id="add-btn" class="btn-primary">Add transaction</button></div>
      </form>
    </div>`;
}

// ── ledger ─────────────────────────────────────────────────────────────────
// Build the form only when its row opens. This also discards unsaved edits on Cancel.
function ledgerEditFields(index) {
  const t=state.transactions[index], cats=getCategories();
  const allCats   = cats.includes(t.category) ? cats : [...cats, t.category];
  const catOptions = allCats.map(c =>
      `<option value="${_escHtml(c)}"${c === t.category ? ' selected' : ''}>${_escHtml(c)}</option>`).join('');
  return `
          <h3 class="ie-heading">Edit transaction</h3>
          <div class="ie-grid">
            <label class="ie-field">Type<select class="form-input ie-type"><option value="expense"${t.type === 'expense' ? ' selected' : ''}>Expense</option><option value="income"${t.type === 'income' ? ' selected' : ''}>Income</option></select></label>
            <label class="ie-field">Amount ($)<input type="number" class="form-input ie-amount" value="${_escHtml(t.amount)}" step="0.01" min="0.01" inputmode="decimal"></label>
            <label class="ie-field">Date<input type="date" class="form-input ie-date" value="${_escHtml(t.date)}"></label>
            <label class="ie-field">Category<select class="form-input ie-cat">${catOptions}</select></label>
            <label class="ie-field ie-field-wide">Description<input type="text" class="form-input ie-desc" value="${_escHtml(t.description||'')}" placeholder="Description"></label>
          </div>
          ${t.type === 'expense' && !t._xfer && !isBillTxn(t) ? `<label class="ie-status-label">Purchase status<select class="form-input ie-status" aria-label="Purchase status"><option value="posted"${!isPendingPurchase(t) ? ' selected' : ''}>Posted</option><option value="pending"${isPendingPurchase(t) ? ' selected' : ''}>Pending</option></select></label>` : ''}
          <label class="ie-exclude-label"><input type="checkbox" class="ie-exclude"${t.excludeFromBudget ? ' checked' : ''}> Don't count toward weekly spending</label>
          <div class="ie-btns">
            <button class="btn-sm ie-save" data-idx="${index}">Save changes</button>
            <button class="ie-cancel">Cancel</button>
          </div>`;
}

function renderLedger() {
  // Read live disclosure state before replacing the page. Native toggle events
  // can be queued after a fast filter change or a page transition.
  ledgerFiltersOpen = document.getElementById('ledger-filter-options')?.open ?? ledgerFiltersOpen;
  ledgerToolsOpen = document.getElementById('ledger-tools-options')?.open ?? ledgerToolsOpen;
  const cats = getCategories();
  const density = loadSettings().ledgerDensity === 'compact' ? 'compact' : 'comfortable';
  const catOptFilter = cats.map(c =>
    `<option value="${_escHtml(c)}"${c === ledgerCatFilter ? ' selected' : ''}>${_escHtml(c)}</option>`).join('');

  let rows = state.transactions.map((t, i) => ({ ...t, _i: i }));
  // Split into Bills (logged from the Bills tab) vs normal Transactions before any other filter.
  const _allBillRows = rows.filter(isBillTxn);
  const _allTxnRows  = rows.filter(t => !isBillTxn(t));
  rows = ledgerView === 'bills' ? _allBillRows : _allTxnRows;
  // Cross-account search (read-only): pull non-bill transactions from every
  // account, each tagged with its source. Running balances / inline edit don't
  // apply across accounts, so these rows are view-only.
  const _crossAcct = ledgerAllAccounts && ledgerView !== 'bills' && state.accounts.length > 1;
  if (_crossAcct) {
    rows = [];
    state.accounts.forEach(a => {
      let d; try { d = JSON.parse(localStorage.getItem(accountDataKey(a.id)) || '{}'); } catch { d = {}; }
      (d.transactions || []).forEach((t, i) => {
        if (isBillTxn(t)) return;
        rows.push({ ...t, _i: i, _acctName: a.name });
      });
    });
  }
  if (ledgerStatusFilter !== 'all') rows = rows.filter(t => purchaseStatus(t) === ledgerStatusFilter);
  if (ledgerTypeFilter !== 'all') rows = rows.filter(t => t.type === ledgerTypeFilter);
  if (ledgerCatFilter)  rows = rows.filter(t => t.category === ledgerCatFilter);
  if (ledgerDateFrom)   rows = rows.filter(t => t.date >= ledgerDateFrom);
  if (ledgerDateTo)     rows = rows.filter(t => t.date <= ledgerDateTo);
  if (ledgerFilter) rows=rows.filter(t=>matchesLedgerQuery(t,ledgerFilter));

  rows.sort((a, b) => {
    if (ledgerSort === 'date-desc')   return b.date.localeCompare(a.date) || b._i - a._i;
    if (ledgerSort === 'date-asc')    return a.date.localeCompare(b.date) || a._i - b._i;
    if (ledgerSort === 'amount-desc') return b.amount - a.amount;
    if (ledgerSort === 'amount-asc')  return a.amount - b.amount;
    return 0;
  });

  const runBal = calcRunningBalances();
  const acctById = new Map(state.accounts.map(a => [a.id, a]));
  // Cap how many rows hit the DOM at once — long ledgers otherwise build
  // thousands of nodes on every render/search keystroke.
  const totalRows = rows.length;
  const capped    = !_ledgerShowAll && totalRows > LEDGER_CAP;
  const visRows   = capped ? rows.slice(0, LEDGER_CAP) : rows;
  const dateLabel = new Intl.DateTimeFormat('en-US', {month:'short', day:'numeric', year:'numeric'});
  const rowsHtml = visRows.map(t => {
    const sign      = t.type === 'income' ? '+' : '−';
    const cls       = t.type === 'income' ? 'income' : 'expense';
    const prefix    = t.recurring ? '↻ ' : '';
    const exTag     = (t.excludeFromBudget && !isBillTxn(t)) ? ' <span class="ledger-extag">not in weekly</span>' : '';
    const date = bankMatchDate(t.date) ? dateLabel.format(new Date(t.date + 'T12:00:00')) : t.date;
    const acct      = acctById.get(t.account || 'main');
    const acctBadge = acct && acct.id !== 'main' ? `<span class="acct-badge">${_escHtml(acct.name)}</span>` : '';
    const identity = `<div class="ledger-main">
      ${transactionSymbol(t)}
      <div class="ledger-desc">${prefix}${_escHtml(t.description || t.category || 'Transaction')}</div>
      <div class="ledger-meta"><time>${_escHtml(date)}</time><span class="ledger-category">${_escHtml(t.category)}</span></div>
      <div class="ledger-tags">${_crossAcct ? `<span class="acct-badge">${_escHtml(t._acctName)}</span>` : acctBadge}${exTag}${isPendingPurchase(t) ? '<span class="purchase-pending">Pending</span>' : ''}</div>
    </div>`;
    // Cross-account rows are read-only: account badge, no running balance / edit / delete.
    if (_crossAcct) {
      return `
      <div class="ledger-row ledger-row-ro">
        <div class="ledger-row-inner">
          ${identity}
          <div class="ledger-right">
            <div class="ledger-amt ${cls}">${sign}${fmt(t.amount)}</div>
          </div>
        </div>
      </div>`;
    }
    return `
      <div class="ledger-row${_ledgerSelectMode && _ledgerSelected.has(t._i) ? ' row-selected' : ''}" data-idx="${t._i}">
        <div class="ledger-row-inner">
          ${identity}
          <div class="ledger-right">
            <div class="ledger-amt ${cls}">${sign}${fmt(t.amount)}</div>
            <div class="ledger-running-bal">Bal. ${fmt(runBal[t._i])}</div>
            <details class="ledger-row-actions">
              <summary aria-label="Actions for ${_escHtml(t.description || 'transaction')}">⋯</summary>
              <div>
                ${isPendingPurchase(t) ? `<button type="button" class="ledger-post-btn" data-idx="${t._i}">Mark posted</button>` : ''}
                <button class="ledger-edit-btn" data-idx="${t._i}" aria-label="Edit ${_escHtml(t.description||'transaction')}">Edit</button>
                ${!isBillTxn(t) && !t._xfer && !t._bankAdjustment ? `<button type="button" class="ledger-copy">Duplicate</button>
                  ${t.type==='expense' && merchantKey(t.description) && merchantKey(t.description)!=='—'?'<button type="button" class="ledger-rule">Favorites &amp; rules</button>':''}`:''}
                <button class="ledger-delete" data-idx="${t._i}" aria-label="Delete ${_escHtml(t.description||'transaction')}">Delete</button>
              </div>
            </details>
          </div>
        </div>
        <div class="ledger-inline-edit"></div>
      </div>`;
  }).join('');

  return `
    <div class="page ledger-page">
      <header class="ledger-heading">
        <h1 class="page-title">Ledger</h1>
        <p class="page-sub">${rows.length} ${ledgerView === 'bills' ? 'bill' : 'transaction'}${rows.length !== 1 ? 's' : ''}${_crossAcct ? ' · all accounts (read-only)' : ''}</p>
        <button type="button" id="ledger-bank-match" class="overview-link" aria-describedby="ledger-match-status">${state.reconciliationDraft ? state.reconciliationDraft.mode === 'quick' ? 'Resume balance update' : 'Resume bank review' : 'Match my bank'} ${ICONS.chevronRight || '→'}</button>
      </header>
      <p id="ledger-match-status" class="${state.reconciliation || state.reconciliationDraft ? 'ledger-match-status comparison-value' : 'sr-only'}">${_escHtml(bankMatchStatus())}</p>
      ${ledgerUndoHtml()}
      <div class="ledger-toolbar">
      <div class="ledger-view-tabs">
        <button class="lv-tab${ledgerView === 'transactions' ? ' active' : ''}" data-view="transactions" aria-pressed="${ledgerView === 'transactions'}">Transactions${_allTxnRows.length ? ` <span class="lv-count">${_allTxnRows.length}</span>` : ''}</button>
        <button class="lv-tab${ledgerView === 'bills' ? ' active' : ''}" data-view="bills" aria-pressed="${ledgerView === 'bills'}">Bill payments${_allBillRows.length ? ` <span class="lv-count">${_allBillRows.length}</span>` : ''}</button>
      </div>
      <div class="ledger-filter-bar">
        <div class="lf-row1 ledger-search-box">
          <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="10" cy="10" r="6.5"/><path d="m15 15 6 6"/></svg>
          <input type="search" id="ledger-search" class="form-input lf-search" placeholder="Merchant or amount" value="${_escHtml(ledgerFilter)}" aria-label="Search transactions">
        </div>
        <details id="ledger-filter-options" class="ledger-options"${ledgerFiltersOpen ? ' open' : ''}>
          <summary><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 7h4m4 0h10M3 17h10m4 0h4"/><circle cx="9" cy="7" r="2"/><circle cx="15" cy="17" r="2"/></svg>Filters <span>${[ledgerStatusFilter !== 'all', ledgerTypeFilter !== 'all', !!ledgerCatFilter, !!ledgerDateFrom, !!ledgerDateTo, ledgerAllAccounts].filter(Boolean).length || ''}</span></summary>
          <div class="ledger-options-body">
          <div class="lf-row1">
          <select id="ledger-sort" aria-label="Sort transactions" class="form-input lf-sort">
            <option value="date-desc"${ledgerSort === 'date-desc' ? ' selected' : ''}>Newest</option>
            <option value="date-asc"${ledgerSort === 'date-asc' ? ' selected' : ''}>Oldest</option>
            <option value="amount-desc"${ledgerSort === 'amount-desc' ? ' selected' : ''}>$ High</option>
            <option value="amount-asc"${ledgerSort === 'amount-asc' ? ' selected' : ''}>$ Low</option>
          </select>
          <button id="ledger-density" class="lf-density-btn" title="Row density" aria-label="Toggle row density (currently ${density})">${density === 'compact' ? '≣' : '≡'}</button>
          ${state.accounts.length > 1 ? `<button${ledgerView === 'bills' ? ' hidden' : ''} id="ledger-all-accts" class="lf-density-btn${ledgerAllAccounts ? ' lf-allacct-on' : ''}" title="Search across all accounts" aria-label="Toggle search across all accounts" aria-pressed="${ledgerAllAccounts}"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg></button>` : ''}
        </div>
        <div class="lf-row2">
          <div class="type-pills">
            <button class="type-pill${ledgerTypeFilter === 'all' ? ' active' : ''}" data-type="all" aria-pressed="${ledgerTypeFilter === 'all'}">All</button>
            <button class="type-pill${ledgerTypeFilter === 'income' ? ' active' : ''}" data-type="income" aria-pressed="${ledgerTypeFilter === 'income'}">Income</button>
            <button class="type-pill${ledgerTypeFilter === 'expense' ? ' active' : ''}" data-type="expense" aria-pressed="${ledgerTypeFilter === 'expense'}">Expense</button>
          </div>
          <select id="ledger-cat-filter" aria-label="Filter by category" class="form-input lf-cat">
            <option value="">All categories</option>
            ${catOptFilter}
          </select>
        </div>
        <div class="lf-row3"><label class="ledger-status-filter">Status<select id="ledger-status-filter" class="form-input" aria-label="Filter purchase status"><option value="all"${ledgerStatusFilter === 'all' ? ' selected' : ''}>All statuses</option><option value="posted"${ledgerStatusFilter === 'posted' ? ' selected' : ''}>Posted</option><option value="pending"${ledgerStatusFilter === 'pending' ? ' selected' : ''}>Pending purchases</option></select></label></div>
        <div class="lf-row3">
          <label class="ledger-date">From<input type="date" id="ledger-date-from" class="form-input lf-date" value="${ledgerDateFrom}" aria-label="From date"></label>
          <label class="ledger-date">To<input type="date" id="ledger-date-to" class="form-input lf-date" value="${ledgerDateTo}" aria-label="To date"></label>
        </div>
          </div>
        </details>
        <details id="ledger-tools-options" class="ledger-options"${ledgerToolsOpen || _ledgerSelectMode ? ' open' : ''}>
          <summary>Tools <i class="overview-icon overview-icon-caret-right" aria-hidden="true"></i></summary>
          <div class="ledger-options-body lf-row4">
          <button id="ledger-pending" class="btn-xs">Pending purchases</button>
          <button id="ledger-shortcuts" class="btn-xs">Favorites &amp; rules</button>
          <button id="ledger-export-csv" class="btn-xs"><svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-2px;margin-right:3px"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>CSV</button>
          <button id="ledger-find-dupes" class="btn-xs" title="Scan for duplicate transactions"><svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-2px;margin-right:3px"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/></svg>Duplicates</button>
          <button id="ledger-find-amount" class="btn-xs" title="Find transactions that add up to an amount"><svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-2px;margin-right:3px"><circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>Find $</button>
          <button${ledgerView === 'bills' || _crossAcct ? ' hidden' : ''} id="ledger-select-toggle" class="btn-xs${_ledgerSelectMode ? ' btn-xs-active' : ''}" title="Select multiple to delete or recategorize"><svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-2px;margin-right:3px"><polyline points="9 11 12 14 22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>${_ledgerSelectMode ? 'Cancel' : 'Select'}</button>
        </div>
        </details>
        <button id="ledger-clear-filters" class="lf-clear-btn"${(ledgerFilter || ledgerStatusFilter !== 'all' || ledgerTypeFilter !== 'all' || ledgerCatFilter || ledgerDateFrom || ledgerDateTo) ? '' : ' hidden'}>✕ Clear filters</button>
      </div>
      </div>
      <div class="ledger-list${density === 'compact' ? ' compact' : ''}${_ledgerSelectMode ? ' select-mode' : ''}">
        ${rowsHtml || (state.transactions.length === 0
          ? emptyState('No transactions yet', 'Tap Add to log your first one')
          : ledgerView === 'bills'
            ? '<p style="padding:24px 0;text-align:center;color:var(--muted);font-size:.85rem">No bill payments yet. Mark a bill paid in Menu → Bills and choose Log &amp; Deduct.</p>'
            : '<p style="padding:24px 0;text-align:center;color:var(--muted);font-size:.85rem">No matching transactions</p>')}
        ${capped ? `<button id="ledger-show-all" class="lf-clear-btn" style="margin:12px auto 0;display:block">Show all ${totalRows} ${ledgerView === 'bills' ? 'bills' : 'transactions'} (showing ${LEDGER_CAP})</button>` : ''}
      </div>
      ${_ledgerSelectMode ? `<div class="ledger-select-bar" id="ledger-select-bar">
        <span class="lsb-count" id="lsb-count">${_ledgerSelected.size} selected</span>
        <div class="lsb-actions">
          <button class="lsb-btn" id="lsb-recat"${_ledgerSelected.size ? '' : ' disabled'}>Recategorize</button>
          <button class="lsb-btn lsb-del" id="lsb-delete"${_ledgerSelected.size ? '' : ' disabled'}>Delete</button>
          <button class="lsb-btn lsb-done" id="lsb-done">Done</button>
        </div>
      </div>` : ''}
    </div>`;
}

// Group this account's transactions by type + amount + normalized description.
// Any group with more than one member is a likely accidental double-entry
// (e.g. a bill or charge logged twice). Skips internal transfers.
function _findDuplicateGroups() {
  const norm = s => (s || '').trim().toLowerCase().replace(/\s+/g, ' ');
  const groups = new Map();
  for (const t of (state.transactions || [])) {
    if (t._xfer) continue;
    const k = `${t.type}|${(Number(t.amount) || 0).toFixed(2)}|${norm(t.description)}`;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(t);
  }
  return [...groups.values()]
    .filter(g => g.length > 1)
    .sort((a, b) => b.length - a.length || (Number(b[0].amount) || 0) - (Number(a[0].amount) || 0));
}

// Modal that lists suspected duplicate transactions with a one-tap delete on
// each copy. Rebuilds after every delete so the list stays accurate.
function showDuplicatesModal() {
  const ov = document.createElement('div');
  ov.style.cssText = 'position:fixed;inset:0;z-index:10001;background:rgba(0,0,0,.75);display:flex;align-items:center;justify-content:center;padding:16px;box-sizing:border-box';
  document.body.appendChild(ov);
  const close = () => ov.remove();
  ov.addEventListener('click', e => { if (e.target === ov) close(); });

  function build() {
    const groups = _findDuplicateGroups();
    const extraValue = groups.reduce((s, g) =>
      s + g.slice(1).reduce((x, t) => x + (t.type === 'expense' ? (Number(t.amount) || 0) : 0), 0), 0);
    const listHtml = groups.length ? groups.map((g, gi) => {
      const rows = g.map((t, ri) => {
        const bill = isBillTxn(t) ? ' <span class="dupe-bill-tag">bill</span>' : '';
        const sign = t.type === 'income' ? '+' : '−';
        return `<div class="dupe-row">
          <div class="dupe-row-info">
            <span class="dupe-row-desc">${_escHtml(t.description || t.category || '(no description)')}${bill}</span>
            <span class="dupe-row-date">${t.date || '—'}${t.category ? ` · ${_escHtml(t.category)}` : ''}</span>
          </div>
          <span class="dupe-row-amt ${t.type}">${sign}${fmt(Math.abs(Number(t.amount) || 0))}</span>
          <button class="btn-xs btn-danger dupe-del" data-gi="${gi}" data-ri="${ri}">Delete</button>
        </div>`;
      }).join('');
      return `<div class="dupe-group">
        <div class="dupe-group-hdr">${g.length}× ${fmt(Math.abs(Number(g[0].amount) || 0))} — ${_escHtml(g[0].description || g[0].category || '(no description)')}</div>
        ${rows}
      </div>`;
    }).join('') : '<p class="code-hint" style="text-align:center;padding:24px 0">No duplicate transactions found in this account. 🎉</p>';

    ov.innerHTML = `<div class="dupe-modal">
      <div class="dupe-modal-hdr"><span>Find duplicates</span><button class="dupe-close" aria-label="Close">✕</button></div>
      ${groups.length ? `<p class="code-hint" style="margin:0 0 10px">${groups.length} group${groups.length === 1 ? '' : 's'} of repeated transactions (same amount, type &amp; description).${extraValue > 0 ? ` Extra expense copies total <strong>${fmt(extraValue)}</strong>.` : ''} Delete the accidental copy in each — this is permanent.</p>` : ''}
      <div class="dupe-list">${listHtml}</div>
      <button class="btn-secondary dupe-done" style="width:100%;margin-top:12px">Done</button>
    </div>`;

    ov.querySelector('.dupe-close').addEventListener('click', close);
    ov.querySelector('.dupe-done').addEventListener('click', close);
    ov.querySelectorAll('.dupe-del').forEach(btn => {
      btn.addEventListener('click', () => {
        const t = groups[+btn.dataset.gi]?.[+btn.dataset.ri];
        if (!t) return;
        showConfirmModal({
          title: 'Delete transaction',
          message: `Delete ${fmt(Math.abs(Number(t.amount) || 0))} "${_escHtml(t.description || t.category || '')}" on ${t.date || '—'}? This cannot be undone.`,
          confirmText: 'Delete', danger: true,
          onConfirm: async () => {
            const idx = state.transactions.indexOf(t);
            if (idx >= 0) await api.deleteTransaction(idx);
            build();      // refresh the modal list
            render();     // refresh the ledger behind it
          },
        });
      });
    });
  }
  build();
}

// Subset-sum finder: which expenses in [start,end] add up to `amountCents`,
// as single items, pairs, or triples. Uses integer cents (no float drift) and
// a sorted list with early breaks. Caps results per size so a common amount
// can't flood the UI. Triples are skipped past a candidate cap for speed.
function _findAmountCombos(amountCents, start, end, maxResults = 30) {
  const T = amountCents;
  const cand = [];
  for (const t of (state.transactions || [])) {
    if (t._xfer || t.type !== 'expense') continue;
    if (t.category === 'Transfer' || t.category === 'Payment') continue;
    if (!t.date || (start && t.date < start) || (end && t.date > end)) continue;
    cand.push({ t, c: Math.round((Number(t.amount) || 0) * 100) });
  }
  cand.sort((a, b) => a.c - b.c);
  const n = cand.length;
  const singles = [], pairs = [], triples = [];

  for (let i = 0; i < n; i++) if (cand[i].c === T) singles.push([cand[i].t]);

  for (let i = 0; i < n && pairs.length < maxResults; i++) {
    if (cand[i].c * 2 > T) break;                 // smallest partner ≥ cand[i], so no pair possible past here
    for (let j = i + 1; j < n; j++) {
      const s = cand[i].c + cand[j].c;
      if (s === T) { pairs.push([cand[i].t, cand[j].t]); if (pairs.length >= maxResults) break; }
      else if (s > T) break;                      // sorted asc → larger j only grows the sum
    }
  }

  const tripleCap = n <= 500;                      // O(n²·early-break); skip on huge ranges
  if (tripleCap) {
    for (let i = 0; i < n && triples.length < maxResults; i++) {
      if (cand[i].c * 3 > T) break;
      for (let j = i + 1; j < n && triples.length < maxResults; j++) {
        if (cand[i].c + cand[j].c * 2 > T) break;  // remaining third ≥ cand[j]
        for (let k = j + 1; k < n; k++) {
          const s = cand[i].c + cand[j].c + cand[k].c;
          if (s === T) { triples.push([cand[i].t, cand[j].t, cand[k].t]); if (triples.length >= maxResults) break; }
          else if (s > T) break;
        }
      }
    }
  }
  return { singles, pairs, triples, n, maxResults, triplesSkipped: !tripleCap };
}

// Modal: enter an amount + date range, list single / pair / triple expense
// combinations that sum to it. Investigative (no edits) — handy for tracking
// down which charges make up a bank-vs-app difference.
function showAmountFinderModal() {
  const ov = document.createElement('div');
  ov.style.cssText = 'position:fixed;inset:0;z-index:10001;background:rgba(0,0,0,.75);display:flex;align-items:center;justify-content:center;padding:16px;box-sizing:border-box';
  ov.innerHTML = `<div class="dupe-modal">
    <div class="dupe-modal-hdr"><span>Find matching amount</span><button class="dupe-close" aria-label="Close">✕</button></div>
    <p class="code-hint" style="margin:0 0 10px">Enter an amount and a date range — see which expenses add up to it (alone, or in twos and threes).</p>
    <div class="amtf-controls">
      <div class="amtf-amt-wrap"><span class="amtf-dollar">$</span><input type="number" id="amtf-amount" class="form-input" placeholder="0.00" step="0.01" min="0" inputmode="decimal" style="padding-left:22px"></div>
      <div class="amtf-dates">
        <input type="date" id="amtf-start" class="form-input" value="${localMonthKey()}-01" max="${today()}" title="From">
        <span class="lf-dash">—</span>
        <input type="date" id="amtf-end" class="form-input" value="${today()}" max="${today()}" title="To">
      </div>
      <button id="amtf-run" class="btn-primary" style="width:100%">Find combinations</button>
    </div>
    <div id="amtf-results" class="dupe-list"></div>
    <button class="btn-secondary dupe-done" style="width:100%;margin-top:12px">Done</button>
  </div>`;
  document.body.appendChild(ov);
  const close = () => ov.remove();
  ov.addEventListener('click', e => { if (e.target === ov) close(); });
  ov.querySelector('.dupe-close').addEventListener('click', close);
  ov.querySelector('.dupe-done').addEventListener('click', close);

  const comboBlock = (items, targetCents) => {
    const lines = items.map(t => `<div class="combo-item"><span class="combo-item-desc">${t.date || '—'} · ${_escHtml(t.description || t.category || '(no description)')}</span><span class="combo-item-amt">${fmt(Math.abs(Number(t.amount) || 0))}</span></div>`).join('');
    const sum = items.length > 1 ? `<div class="combo-sum">= ${fmt(targetCents / 100)}</div>` : '';
    return `<div class="combo">${lines}${sum}</div>`;
  };
  const section = (title, combos, targetCents, note) => {
    if (!combos.length) return '';
    return `<div class="amtf-section"><div class="amtf-section-hdr">${title} <span class="lv-count">${combos.length}${note || ''}</span></div>${combos.map(c => comboBlock(c, targetCents)).join('')}</div>`;
  };

  const run = () => {
    const amount = parseFloat(ov.querySelector('#amtf-amount').value);
    const start  = ov.querySelector('#amtf-start').value;
    const end    = ov.querySelector('#amtf-end').value;
    const out    = ov.querySelector('#amtf-results');
    if (isNaN(amount) || amount <= 0) { out.innerHTML = '<p class="code-hint" style="text-align:center;padding:16px 0">Enter an amount to search for.</p>'; return; }
    const cents = Math.round(amount * 100);
    const { singles, pairs, triples, maxResults, triplesSkipped } = _findAmountCombos(cents, start, end);
    const total = singles.length + pairs.length + triples.length;
    if (!total) { out.innerHTML = `<p class="code-hint" style="text-align:center;padding:16px 0">No expenses add up to ${fmt(amount)} in this range${triplesSkipped ? ' (too many transactions to check triples — narrow the range)' : ''}.</p>`; return; }
    const cap = (arr) => arr.length >= maxResults ? `+` : '';
    out.innerHTML =
      section('Single expense', singles, cents, cap(singles)) +
      section('Pairs', pairs, cents, cap(pairs)) +
      section('Triples', triples, cents, cap(triples)) +
      (triplesSkipped ? '<p class="code-hint" style="margin:8px 0 0">Triples skipped — too many transactions in range. Narrow the dates to check them.</p>' : '');
  };
  ov.querySelector('#amtf-run').addEventListener('click', run);
  ov.querySelector('#amtf-amount').addEventListener('keydown', e => { if (e.key === 'Enter') run(); });
  setTimeout(() => ov.querySelector('#amtf-amount')?.focus(), 60);
}

// ── weekly ─────────────────────────────────────────────────────────────────
function renderWeekly() {
  // Debt accounts (credit cards, loans) aren't budgeted weekly — they're paid down.
  if (_isDebtAcct(_currentAcct())) {
    return `
      <div class="page">
        <h1 class="page-title">Weekly Planner</h1>
        <div class="form-card" style="text-align:center;padding:28px 20px">
          <div style="font-size:2rem;margin-bottom:8px">💳</div>
          <p style="font-size:1rem;font-weight:700;color:var(--text);margin-bottom:6px">Not for debt accounts</p>
          <p class="page-sub" style="margin-bottom:18px">Credit cards and loans aren't budgeted week-to-week — the goal is to pay them off. Use the Debt view to track payoff progress.</p>
          <button class="btn-primary" onclick="showTab('debt')">Go to Debt</button>
        </div>
      </div>`;
  }
  const wp = state.weekly_plan;
  const tracked = wp.bills_source === 'tracked';
  const target = Number(wp.smart_target_weekly) || 0;
  return `
    <div class="page weekly-page">
      <h1 class="page-title">Weekly planner</h1>
      <div class="weekly-layout">
      <div class="weekly-plan-column">
      <div id="wk-live"></div>
      <div class="week-review-links">
        <button type="button" class="overview-link" id="week-check">Weekly check-in</button>
        <button type="button" class="overview-link" id="week-recovery">Recovery plan</button>
      </div>
      <details class="wk-plan-details" id="wk-plan-details">
        <summary>Budget setup <span>Target, bills &amp; suggestions</span></summary>
      <div class="wk-plan-heading">
        <h2 class="wk-sec">Your plan</h2>
        <button id="smart-budget-btn" class="smart-budget-btn">${target > 0 ? 'Suggest a new target' : 'Suggest my budget'}</button>
      </div>
      <div class="form-card">
        <div class="form-row">
          <label class="form-label" for="wk-target">Weekly spending target ($, optional)</label>
          <input type="number" id="wk-target" class="form-input" value="${target || ''}" min="0" step="0.01" inputmode="decimal" placeholder="Use available limit" aria-describedby="wk-target-hint">
          <p id="wk-target-hint" class="code-hint">Your preferred pace. Spending remaining uses the lower of your target and available limit.</p>
        </div>
        <div class="form-row">
          <label class="form-label" for="wk-reserve-source">Bills reserve</label>
          <select id="wk-reserve-source" class="form-input form-select">
            <option value="manual"${!tracked ? ' selected' : ''}>Set an amount manually</option>
            <option value="tracked"${tracked ? ' selected' : ''}>Use this month's unpaid bills</option>
          </select>
          <p class="code-hint" id="wk-reserve-hint">${tracked ? 'Updates as you mark bills paid. Your manual amount is kept for switching back.' : 'Your saved amount stays independent of Bills. Switch above to keep them in sync.'}</p>
        </div>
        <div class="form-row">
          <label class="form-label" for="wk-bills">Manual bills reserve ($)</label>
          <input type="number" id="wk-bills" class="form-input" value="${_escHtml(String(wp.bills ?? 0))}" min="0" step="0.01" inputmode="decimal"${tracked ? ' disabled' : ''}>
        </div>
        <div class="form-row">
          <label class="form-label" for="wk-stop-at">Protected minimum balance ($)</label>
          <input type="number" id="wk-stop-at" class="form-input" value="${_escHtml(String(wp.stop_at ?? 0))}" min="0" step="0.01" inputmode="decimal">
        </div>
        <p class="code-hint" id="wk-plan-note"></p>
        <div id="wk-plan-error" class="form-status" role="status"></div>
        <div class="btn-row">
          <button id="wk-save" class="btn-primary">Save plan</button>
          <span id="wk-save-status" class="status-inline" role="status"></span>
        </div>
      </div>
      </details>
      </div>
      <div id="wk-hist-card" class="form-card" style="display:none">
        <div class="wk-hist-head">
          <h2 class="section-title" style="margin:0">Spending history</h2>
          <div class="wk-seg" id="wk-hist-seg" role="tablist">
            <button class="wk-seg-btn" data-view="day" role="tab">Daily</button>
            <button class="wk-seg-btn" data-view="week" role="tab">Weekly</button>
          </div>
        </div>
        <div id="wk-dh-body"></div>
      </div>
      </div>
    </div>`;
}

// Count the Mondays from `startMon` through `end` (inclusive) — i.e. how many weekly
// budget rows remain between this week and the end of the month. Always at least 1.
function weeksFromMonday(startMon, end) {
  let c = 0; const d = new Date(startMon);
  while (d <= end) { c++; d.setDate(d.getDate() + 7); }
  return Math.max(1, c);
}

// Days and weekly rows remaining in the calendar month containing `refDate`. Shared by the
// Weekly Planner and the dashboard budget tiles so the two always show the same numbers.
function monthWindow(refDate, monday) {
  const d = new Date(refDate); d.setHours(0, 0, 0, 0);
  const monthEnd = new Date(d.getFullYear(), d.getMonth() + 1, 0);
  return {
    monthEnd,
    daysLeft:  Math.max(1, Math.round((monthEnd - d) / 86400000) + 1),
    weeksLeft: weeksFromMonday(monday, monthEnd),
  };
}

// Dynamic allowance used by the dashboard and Weekly Planner. The current live
// balance is deliberately used: purchases lower tomorrow's pace, while income and
// refunds raise it. `periods` includes the current day/week.
function dynamicSpendingLimit(balance, stopAt, bills, periods) {
  const available = Math.max(0, (Number(balance) || 0) - (Number(stopAt) || 0) - (Number(bills) || 0));
  return periods > 0 ? available / periods : 0;
}

function billsStillDueTotal(month = localMonthKey(), bills = state.bills) {
  return (bills || [])
    .filter(b => billOccurrenceDate(b,month) && !isBillPaidFor(b, month))
    .reduce((sum, b) => { const amount=billOccurrenceAmount(b,month); return sum+(Number.isFinite(amount)?amount:0); }, 0);
}

function weeklyBillsReserve(plan = state.weekly_plan, bills = state.bills, month = localMonthKey()) {
  return plan?.bills_source === 'tracked'
    ? billsStillDueTotal(month, bills)
    : Math.max(0, Number(plan?.bills) || 0);
}

function weeklySpendingSummary(ceiling, spent, target = 0) {
  ceiling = Math.max(0, Number(ceiling) || 0);
  spent = Math.max(0, Number(spent) || 0);
  target = Math.max(0, Number(target) || 0);
  const limit = target > 0 ? Math.min(target, ceiling) : ceiling;
  return { ceiling, spent, target, limit, left: Math.max(0, limit - spent), over: Math.max(0, spent - limit) };
}

function calculateBillHealth(bills, month, asOf = today()) {
  bills = bills.filter(b => billOccurrenceDate(b,month));
  const dueDate = b => billOccurrenceDate(b,month);
  const eligible = bills.filter(b => dueDate(b) < asOf);
  const overdue = eligible.filter(b => !isBillPaidFor(b, month));
  const dueToday = bills.filter(b => dueDate(b) === asOf && !isBillPaidFor(b, month));
  const upcoming = bills.filter(b => dueDate(b) > asOf && !isBillPaidFor(b, month));
  const score = eligible.length ? Math.round(25 * (1 - overdue.length / eligible.length)) : 25;
  const label = overdue.length ? `${overdue.length} overdue bill${overdue.length === 1 ? '' : 's'} — review Bills`
    : !bills.length ? 'No bills tracked'
    : dueToday.length ? `No overdue bills · ${dueToday.length} due today`
    : upcoming.length ? `No overdue bills · ${upcoming.length} upcoming`
    : 'All bills paid for this month';
  return { score, label, overdue: overdue.length, dueToday: dueToday.length, upcoming: upcoming.length };
}

// A "bill" transaction is one logged from the Bills tab's "Mark Paid" action.
function isBillTxn(t) { return !!(t && t._billTxnId); }

// A transaction is left out of discretionary weekly/daily spending if it's a bill payment
// or the user flagged it "don't count toward weekly spending" when adding/editing it.
function isExcludedFromSpend(t) { return isBillTxn(t) || (t && t.excludeFromBudget === true); }

// Refunds reverse discretionary spending. Regular paychecks and other income still
// affect the available balance without erasing what was spent. A refund can be
// identified either by its category or its description so existing entries work too.
function isRefundIncome(t) {
  if (!t || t.type !== 'income' || t._xfer || isExcludedFromSpend(t)) return false;
  const label = `${t.category || ''} ${t.description || ''}`.toLowerCase();
  return /\brefund(?:ed|s)?\b|\breimburse(?:d|ment|ments)?\b/.test(label);
}

function discretionarySpend(txns) {
  let expenses = 0, refunds = 0;
  for (const t of (txns || [])) {
    if (isExcludedFromSpend(t)) continue;
    if (t.type === 'expense') expenses += Number(t.amount) || 0;
    else if (isRefundIncome(t)) refunds += Number(t.amount) || 0;
  }
  return Math.max(0, expenses - refunds);
}

// ── bill paid-month model ────────────────────────────────────────────────────
// A bill can be paid for several months at once (e.g. paying next month early), so we
// track a set of YYYY-MM keys plus the logged expense txn id per month. These helpers
// lazily migrate the older single `paidMonth` / `loggedTxnId` shape.
function billPaidMonths(b) {
  if (!Array.isArray(b.paidMonths)) b.paidMonths = b.paidMonth ? [b.paidMonth] : [];
  return b.paidMonths;
}
function billLoggedTxns(b) {
  if (!b.loggedTxns || typeof b.loggedTxns !== 'object') {
    b.loggedTxns = {};
    if (b.loggedTxnId && b.paidMonth) b.loggedTxns[b.paidMonth] = b.loggedTxnId;
  }
  return b.loggedTxns;
}
function isBillPaidFor(b, mKey) { return billPaidMonths(b).includes(mKey); }
function markBillPaid(b, mKey, txnId) {
  rememberBillOccurrence(b,mKey);
  const arr = billPaidMonths(b);
  if (!arr.includes(mKey)) arr.push(mKey);
  if (txnId) billLoggedTxns(b)[mKey] = txnId;
}
function markBillUnpaid(b, mKey) {
  const arr = billPaidMonths(b);
  const idx = arr.indexOf(mKey);
  if (idx !== -1) arr.splice(idx, 1);
  const logged = billLoggedTxns(b);
  const txnId  = logged[mKey] || null;
  delete logged[mKey];
  return txnId;
}
function curMonthKey() { return localMonthKey(); }
function shiftMonthKey(mKey, delta) {
  const [y, mo] = mKey.split('-').map(Number);
  const d = new Date(y, mo - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}
function monthKeyLabel(mKey) {
  const [y, mo] = mKey.split('-').map(Number);
  return new Date(y, mo - 1, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
}
// Badge for a bill card. Urgency (TODAY / in Nd) only shown for the current month.
function billBadgeHtml(b, mKey, isCurrentMonth) {
  if (isBillPaidFor(b, mKey)) return '<span class="bill-badge paid">PAID</span>';
  const d = billDaysUntil(b,mKey);
  if (d < 0) return '<span class="bill-badge overdue">OVERDUE</span>';
  if (!isCurrentMonth) return `<span class="bill-badge upcoming">${billOccurrenceDate(b,mKey) || 'Not scheduled'}</span>`;
  if (d === 0) return '<span class="bill-badge due-today">TODAY</span>';
  if (d <= 3)  return `<span class="bill-badge due-soon">in ${d}d</span>`;
  if (d <= 7)  return `<span class="bill-badge upcoming-soon">in ${d}d</span>`;
  return `<span class="bill-badge upcoming">${billOccurrenceDate(b,mKey) || 'Not scheduled'}</span>`;
}

// ── bill → loan link ─────────────────────────────────────────────────────────
// Per-bill record of the payment txn posted to its linked loan account, keyed by month.
function billLinkedTxns(b) {
  if (!b.linkedTxns || typeof b.linkedTxns !== 'object') b.linkedTxns = {};
  return b.linkedTxns;
}
// Post `txn` to another account's stored data WITHOUT switching the active account, so the
// in-memory state (and any object references we're mid-mutation on) stay intact.
function _postTxnToAccount(acctId, txn) {
  if (acctId === currentAccountId) { state.transactions.push(txn); _save(); return; }
  const key = accountDataKey(acctId);
  const d = JSON.parse(localStorage.getItem(key) || '{}');
  d.transactions = d.transactions || [];
  d.transactions.push(txn);
  localStorage.setItem(key, JSON.stringify(d));
}
function _removeTxnFromAccount(acctId, payId) {
  if (acctId === currentAccountId) {
    const i = state.transactions.findIndex(t => t._billPayId === payId);
    if (i !== -1) { state.transactions.splice(i, 1); _save(); }
    return;
  }
  const key = accountDataKey(acctId);
  const d = JSON.parse(localStorage.getItem(key) || '{}');
  if (!Array.isArray(d.transactions)) return;
  const i = d.transactions.findIndex(t => t._billPayId === payId);
  if (i !== -1) { d.transactions.splice(i, 1); localStorage.setItem(key, JSON.stringify(d)); }
}
// Date a loan payment within the month it pays for (the bill's due day), or today if it's
// the current month — so it lands in the right month on the loan's history.
function _billPayDate(bill, mKey) {
  return mKey === localMonthKey() ? today() : (billOccurrenceDate(bill,mKey) || `${mKey}-01`);
}
// A loan/credit payment is an INCOME txn on that account (reduces "owed").
function postLoanPayment(bill, mKey) {
  const acctId = bill.linkedAccountId;
  if (!acctId || !state.accounts.find(a => a.id === acctId && !a.archived)) return;
  if (billLinkedTxns(bill)[mKey]) return;   // already posted for this month
  const payId = 'billpay-' + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36);
  _postTxnToAccount(acctId, {
    type: 'income', amount: billOccurrenceAmount(bill,mKey), description: bill.name + ' payment',
    category: 'Payment', date: _billPayDate(bill, mKey), account: acctId, _billPayId: payId,
  });
  billLinkedTxns(bill)[mKey] = payId;
}
function removeLoanPayment(bill, mKey) {
  const acctId = bill.linkedAccountId;
  const payId  = billLinkedTxns(bill)[mKey];
  delete billLinkedTxns(bill)[mKey];
  if (acctId && payId) _removeTxnFromAccount(acctId, payId);
}

// Which Spending-History view is showing on the Weekly Planner ('day' | 'week').
let _plannerHistView = 'day';

// Attach collapse/expand handlers for the week-by-week breakdown (year → month →
// week → transactions). Used by the Per Week view; safe to call on any scope.
function _attachWkbToggles(scope) {
  if (!scope) return;
  const wire = (sel, bodyFromHdr, chevronSel, openChar, closeChar) => {
    scope.querySelectorAll(sel).forEach(hdr => {
      const toggle = () => {
        const body = bodyFromHdr(hdr);
        if (!body) return;
        const chevron = chevronSel ? hdr.querySelector(chevronSel) : null;
        const open = body.style.display === 'none' || (chevronSel ? false : body.style.display !== 'block');
        body.style.display = open ? '' : 'none';
        hdr.dataset.open = String(open);
        hdr.setAttribute('aria-expanded', String(open));
        if (chevron) chevron.textContent = open ? openChar : closeChar;
      };
      hdr.addEventListener('click', toggle);
      hdr.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } });
    });
  };
  wire('.wkb-year-toggle',  h => h.nextElementSibling, '.wkb-month-chevron', '▲', '▶');
  wire('.wkb-month-toggle', h => h.nextElementSibling, '.wkb-month-chevron', '▲', '▶');
  // Week rows show/hide their transactions (display:block toggled)
  scope.querySelectorAll('.wkb-header').forEach(hdr => {
    const toggle = () => {
      const txns = hdr.nextElementSibling;
      const tog  = hdr.querySelector('.pw-week-toggle');
      const open = txns.style.display !== 'block';
      txns.style.display = open ? 'block' : 'none';
      hdr.setAttribute('aria-expanded', String(open));
      if (tog) tog.textContent = open ? '▲' : '▼';
    };
    hdr.addEventListener('click', toggle);
    hdr.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } });
  });
}

// The per-day budget that was in effect on a given date: (balance entering that
// day − buffer − bills) ÷ days remaining in that day's month (including the day).
// "Entering that day" = balance through the prior day, so the day's own spending
// doesn't shrink its own budget. Uses the current buffer/bills settings.
function dailyBudgetFor(dateStr, buffer, bills) {
  const d = new Date(dateStr + 'T00:00:00');
  const prev = new Date(d); prev.setDate(d.getDate() - 1);
  const startBal = balanceAsOf(localDateStr(prev));
  const monthEnd = new Date(d.getFullYear(), d.getMonth() + 1, 0);
  const daysRem  = Math.max(1, Math.round((monthEnd - d) / 86400000) + 1);
  return Math.max(0, startBal - (buffer || 0) - (bills || 0)) / daysRem;
}

// Daily history — ~2 months of per-day spend grouped by week. Current week is
// expanded; previous weeks collapse into native <details>. Each day is measured
// against the budget that applied THAT day (today uses the live figure; past
// days reconstruct from that day's starting balance via dailyBudgetFor).
// Returns inner HTML, or '' when there's no data to show.
function buildDailyHistoryHTML(todayPerDay, buffer, bills) {
  const _today = today();
  const _now = new Date(); _now.setHours(0, 0, 0, 0);
  const _mon = new Date(_now); _mon.setDate(_now.getDate() - (_now.getDay() === 0 ? 6 : _now.getDay() - 1));
  const _fmtMD = dt => dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  // ~2 months of daily history (the full ledger lives in the Per Week breakdown).
  const _cutoff = new Date(_now); _cutoff.setDate(_now.getDate() - 62);
  const groups = [];
  for (let w = 0; w < 14; w++) {
    const wMon = new Date(_mon); wMon.setDate(_mon.getDate() - w * 7);
    const wSunChk = new Date(wMon); wSunChk.setDate(wMon.getDate() + 6);
    if (w > 0 && wSunChk < _cutoff) break;   // past the 2-month window
    const days = [];
    for (let i = 0; i < 7; i++) {
      const d = new Date(wMon); d.setDate(wMon.getDate() + i);
      const dStr = localDateStr(d);
      if (dStr > _today) break;   // no future days in the current week
      const spent = discretionarySpend(state.transactions.filter(t => t.date === dStr));
      const budget = dStr === _today ? todayPerDay : dailyBudgetFor(dStr, buffer, bills);
      days.push({ dStr, spent, budget, isToday: dStr === _today, label: d.toLocaleDateString('en-US', { weekday: 'short' }), dayNum: d.getDate() });
    }
    if (!days.length) continue;
    const total = days.reduce((s, d) => s + d.spent, 0);
    if (w > 0 && total === 0) continue;   // skip empty past weeks (no noise)
    const wSun = new Date(wMon); wSun.setDate(wMon.getDate() + 6);
    const endDt = new Date(days[days.length - 1].dStr + 'T00:00:00');
    groups.push({
      relLabel: w === 0 ? 'This week' : w === 1 ? 'Last week' : `${_fmtMD(wMon)} – ${_fmtMD(wSun)}`,
      rangeLabel: `${_fmtMD(wMon)} – ${_fmtMD(w === 0 ? endDt : wSun)}`,
      total, days,
    });
  }
  if (!groups.length) return '';
  const row = d => {
    const _b    = d.budget;
    const _pct  = _b > 0 ? d.spent / _b : (d.spent > 0 ? 1 : 0);
    const _over = _b > 0 && d.spent > _b;
    const _color = _over ? 'var(--danger)' : _pct >= 0.75 ? 'var(--warn)' : 'var(--accent)';
    const _barW = Math.min(_pct * 100, 100).toFixed(1);
    return `<div class="dh-row${d.isToday ? ' dh-row--today' : ''}">
      <span class="dh-day">${d.label} ${d.dayNum}</span>
      <div class="dh-bar-wrap">
        <div class="dh-bar" style="width:${_barW}%;background:${_color}"></div>
        ${_over ? `<div class="dh-bar-mark"></div>` : ''}
      </div>
      <span class="dh-amt" style="color:${d.spent > 0 ? _color : 'var(--muted)'}">${fmt(d.spent)}<span class="dh-amt-of"> / ${fmt(_b)}</span></span>
    </div>`;
  };
  const cur = groups[0], prev = groups.slice(1);
  const curHtml = `
    <div class="dh-week-hdr dh-week-hdr--current">
      <span class="dh-week-name">${cur.relLabel}</span>
      <span class="dh-week-total">${fmt(cur.total)}</span>
    </div>
    <div class="dh-list">${cur.days.map(row).join('')}</div>`;
  const prevHtml = prev.map(g => `
    <details class="dh-week">
      <summary class="dh-week-hdr">
        <span class="dh-week-caret">›</span>
        <span class="dh-week-name">${g.relLabel}</span>
        ${g.relLabel !== g.rangeLabel ? `<span class="dh-week-sub">${g.rangeLabel}</span>` : ''}
        <span class="dh-week-total">${fmt(g.total)}</span>
      </summary>
      <div class="dh-list">${g.days.map(row).join('')}</div>
    </details>`).join('');
  return `${curHtml}${prevHtml}`;
}

function calcWeekly() {
  const liveBalance = balanceAsOf(today());
  const preview = weeklyPlanInputs();
  const bills = weeklyBillsReserve(preview);
  const stopAt = Math.max(0, Number(preview.stop_at) || 0);
  const now    = new Date(); now.setHours(0,0,0,0);
  const monday = new Date(now);
  monday.setDate(now.getDate() - (now.getDay() === 0 ? 6 : now.getDay() - 1));
  const mondayStr = monday.toISOString().split('T')[0];

  // ── Month-based budgeting ────────────────────────────────────────────────
  // Spend the current spendable balance across THIS calendar month. The weekly and
  // daily limits spread that balance over the time still remaining in the month.
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const { monthEnd, daysLeft: days, weeksLeft: weeks } = monthWindow(now, monday);
  const currentMonthLabel = now.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

  const available  = Math.max(0, liveBalance - stopAt - bills);
  const perWeek    = dynamicSpendingLimit(liveBalance, stopAt, bills, weeks);
  lastCalcPerWeek  = perWeek;
  lastCalcPerDay   = dynamicSpendingLimit(liveBalance, stopAt, bills, days);
  const perDay     = lastCalcPerDay;
  // Bills (logged from the Bills tab) are reserved separately via the "Fixed bills" field,
  // so they must NOT count toward discretionary weekly/daily spending.
  // Paychecks and ordinary income do not cancel spending. Refund income reverses the
  // purchase it belongs to, so it reduces the amount used from this week's limit.
  const weekNet = discretionarySpend(state.transactions.filter(t => t.date >= mondayStr && t.date <= today()));
  // Effective weekly limit. Prefer the live monthly figure; only fall back to a saved or
  // reconstructed value when the spendable balance has hit 0 (user dipped into the buffer).
  let _effectivePerWeek;
  if (perWeek > 0) {
    _effectivePerWeek = perWeek;
  } else {
    const savedPerWeek = parseFloat(state.weekly_plan?.budget_per_week || 0)
                      || parseFloat(state.weekly_plan?.per_week || 0) || 0;
    if (savedPerWeek > 0) {
      _effectivePerWeek = savedPerWeek;
    } else {
      const _prevSun      = new Date(monday); _prevSun.setDate(monday.getDate() - 1);
      const _prevSunStr   = _prevSun.toISOString().split('T')[0];
      const _wkStartAvail = Math.max(0, balanceAsOf(_prevSunStr) - stopAt - bills);
      _effectivePerWeek   = weeks > 0 ? _wkStartAvail / weeks : 0;
    }
  }
  // weekBudget = the fixed limit for display (denominator)
  const summary = weeklySpendingSummary(perWeek, weekNet, preview.smart_target_weekly);
  _effectivePerWeek = summary.limit;
  const weekBudget = summary.limit;
  const _wkFailed = summary.over > 0;
  // Bar goes past 100% when over limit (capped at 150% visually), turns red
  const weekPct     = weekBudget > 0 ? Math.min(weekNet / weekBudget, 1.5) : 0;
  const barColor    = _wkFailed ? 'var(--danger)' : weekPct >= 0.8 ? 'var(--warn)' : 'var(--success)';

  // Adjusted per day: remaining weekly budget spread across days left in this week (including today)
  const _todayWkIdx   = now.getDay() === 0 ? 6 : now.getDay() - 1; // 0=Mon … 6=Sun
  const _daysLeftWk   = Math.max(1, 7 - _todayWkIdx);
  const adjustedPerDay = _effectivePerWeek > 0 ? Math.max(0, _effectivePerWeek - weekNet) / _daysLeftWk : 0;
  // Pace = how you're tracking against spreading the weekly budget evenly across the 7 days.
  // By end of day N you "should" have spent (weeklyBudget/7 × N). The gap is the dollar amount
  // you're over (spent faster → behind) or under (spent slower → ahead) that even pace.
  const _wkDailyTarget = _effectivePerWeek > 0 ? _effectivePerWeek / 7 : 0;
  const _daysElapsedWk = _todayWkIdx + 1;                       // Mon=1 … today
  const _expectedByNow = _wkDailyTarget * _daysElapsedWk;
  const _paceGap       = weekNet - _expectedByNow;              // + = behind (overspent), − = ahead
  const _paceThresh    = Math.max(1, _wkDailyTarget * 0.05);    // ignore rounding noise
  const _adjSub        = _effectivePerWeek <= 0      ? 'set a weekly budget'
                       : _paceGap >  _paceThresh     ? `↓ ${fmt(_paceGap)} behind pace`
                       : _paceGap < -_paceThresh     ? `↑ ${fmt(-_paceGap)} ahead of pace`
                       : 'on track';
  const _adjColor      = _effectivePerWeek <= 0  ? 'var(--muted)'
                       : _paceGap >  _paceThresh ? 'var(--danger)'
                       : _paceGap < -_paceThresh ? 'var(--success)'
                       : 'var(--accent)';

  const _reservedLabel  = [stopAt > 0 ? `${fmt(stopAt)} stop-at` : '', bills > 0 ? `${fmt(bills)} bills` : ''].filter(Boolean).join(' + ');
  const _perWeekCardVal = _effectivePerWeek;
  const _perWeekCardSub = _wkFailed ? `+${fmt(weekNet - _effectivePerWeek)} over limit` : `across ${weeks} week${weeks!==1?'s':''} left`;
  const _perWeekColor   = _wkFailed ? 'var(--danger)' : 'var(--warn)';
  const _monthName      = now.toLocaleDateString('en-US', { month: 'long' });
  const thisWeekTxns = state.transactions.filter(t=>t.date>=mondayStr).sort((a,b)=>b.date.localeCompare(a.date));
  const thisWeekTxnHtml = thisWeekTxns.length
    ? thisWeekTxns.map(t=>`<div class="pw-txn-row"><span class="pw-txn-date">${t.date}</span><span class="pw-txn-amt" style="color:${t.type==='income'?'var(--success)':'var(--danger)'}">${t.type==='income'?'+':'−'}${fmt(t.amount)}</span><span class="pw-txn-cat">${_escHtml(t.category||'')}</span><span class="pw-txn-desc">${_escHtml(t.description||'')}</span></div>`).join('')
    : '<p class="pw-empty">No transactions yet this week.</p>';

  const monLabel = monday.toLocaleDateString('en-US',{month:'short',day:'numeric'});

  // The breakdown spans the current calendar month end-to-end — every week of the month
  // renders regardless of the paycheck date. listEnd = the last day of the month.
  const listEnd    = monthEnd;
  const listEndStr = listEnd.toISOString().split('T')[0];

  // Start from the Monday of the week containing the 1st of the month, so the whole month
  // shows; reach further back only if there is older transaction data worth displaying.
  const monthFirstMonday = new Date(monthStart);
  monthFirstMonday.setDate(monthStart.getDate() - ((monthStart.getDay() + 6) % 7));
  // Per-week breakdown spans ALL history: start at the Monday of the week containing the
  // earliest transaction, through the end of the current month.
  let startMonday = new Date(monthFirstMonday);
  let _earliestTx = null;
  for (const t of state.transactions) { if (_earliestTx === null || t.date < _earliestTx) _earliestTx = t.date; }
  if (_earliestTx) {
    const _e = new Date(_earliestTx + 'T00:00:00');
    const _eMon = new Date(_e); _eMon.setDate(_e.getDate() - ((_e.getDay() + 6) % 7));
    if (_eMon < startMonday) startMonday = _eMon;
  }

  const totalDaysSpan = Math.round((listEnd - startMonday) / 86400000) + 1;
  const totalWeeks    = Math.max(1, Math.ceil(totalDaysSpan / 7));

  const txnRow = t => `<div class="pw-txn-row"><span class="pw-txn-date">${t.date}</span><span class="pw-txn-amt" style="color:${t.type==='income'?'var(--success)':'var(--danger)'}">${t.type==='income'?'+':'−'}${fmt(t.amount)}</span><span class="pw-txn-cat">${_escHtml(t.category||'')}</span><span class="pw-txn-desc">${_escHtml(t.description||'')}</span></div>`;

  // 1) Build each week's row, tagged with its month/year.
  const _weekItems = [];
  Array.from({length: totalWeeks}, (_, w) => {
    const sd = new Date(startMonday); sd.setDate(startMonday.getDate() + w*7);
    const ed = new Date(startMonday); ed.setDate(startMonday.getDate() + (w+1)*7 - 1);
    if (ed > listEnd) ed.setTime(listEnd.getTime());
    const sdS = sd.toISOString().split('T')[0];
    const edS = ed.toISOString().split('T')[0];
    const isCurrent  = sdS <= mondayStr && mondayStr <= edS;
    const isPast     = edS < mondayStr;
    if (!isPast && !isCurrent && sdS >= listEndStr) return;
    const monthLabel = sd.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
    const monthName  = sd.toLocaleDateString('en-US', { month: 'long' });
    const year       = sd.getFullYear();
    const lbl = `${sd.toLocaleDateString('en-US',{month:'short',day:'numeric'})} – ${ed.toLocaleDateString('en-US',{month:'short',day:'numeric'})}`;
    const wkTxns = state.transactions.filter(t=>t.date>=sdS&&t.date<=edS);
    const wkExp  = discretionarySpend(wkTxns);
    const wkNet  = wkExp;
    const txnHtml = wkTxns.length
      ? wkTxns.sort((a,b)=>b.date.localeCompare(a.date)).map(txnRow).join('')
      : '<p class="pw-empty">No transactions.</p>';
    const isCurrentMonth = monthLabel === currentMonthLabel;
    let rowHtml;
    if (isPast) {
      let _hInc = 0, _hExp = 0;
      for (const t of state.transactions) {
        if (t.date < sdS) { if (t.type==='income') _hInc+=t.amount; else _hExp+=t.amount; }
      }
      const _histBal = (state.startingBalance || 0) + _hInc - _hExp;
      const _histAvail = Math.max(0, _histBal - stopAt - bills);
      const _histMonthEnd = new Date(sd.getFullYear(), sd.getMonth() + 1, 0);
      const _histWeeks    = weeksFromMonday(sd, _histMonthEnd);
      const _histPerWk    = _histWeeks > 0 ? _histAvail / _histWeeks : 0;
      const pastPct      = _histPerWk > 0 ? Math.min(wkExp / _histPerWk * 100, 100) : 0;
      const pastBarColor = wkExp > _histPerWk && _histPerWk > 0 ? 'var(--danger)' : wkExp >= _histPerWk * 0.8 && _histPerWk > 0 ? 'var(--warn)' : 'var(--muted)';
      const spentColor   = _histPerWk > 0 && wkExp > _histPerWk ? 'var(--danger)' : wkExp > 0 ? 'var(--text)' : 'var(--muted)';
      const spentLabel   = wkExp > 0 ? `${fmt(wkExp)} / ${fmt(_histPerWk)}` : 'No spending';
      const miniBar      = _histPerWk > 0 ? `<div class="breakdown-bar-bg small" style="flex:1;margin:0 8px"><div class="breakdown-bar-fill" style="width:${pastPct.toFixed(1)}%;background:${pastBarColor}"></div></div>` : `<span style="flex:1"></span>`;
      const displayLabel = `<span class="wkb-amounts" style="color:${spentColor}">${spentLabel}</span>`;
      rowHtml = `<div class="wkb-row wkb-past"><div class="wkb-header" role="button" tabindex="0" aria-expanded="false"><span class="week-dates">${lbl}</span>${miniBar}${displayLabel}<span class="pw-week-toggle">▼</span></div><div class="pw-week-txns">${txnHtml}</div></div>`;
    } else {
      const _rowDenominator = _effectivePerWeek > 0 ? _effectivePerWeek : (wkNet > 0 ? wkNet : perWeek);
      const wkPct   = _rowDenominator > 0 ? Math.min(wkNet/_rowDenominator*100,100) : 0;
      const wkColor = isCurrent && _wkFailed ? 'var(--danger)' : wkPct>=80?'var(--warn)':wkNet>0?'var(--success)':'var(--muted)';
      const badge   = isCurrent ? '<span class="wkb-current-badge">This week</span>' : '';
      rowHtml = `<div class="wkb-row${isCurrent?' wkb-current':''}"><div class="wkb-header" role="button" tabindex="0" aria-expanded="false">${badge}<span class="week-dates">${lbl}</span><div class="breakdown-bar-bg small"><div class="breakdown-bar-fill" style="width:${wkPct.toFixed(1)}%;background:${wkColor}"></div></div><span class="wkb-amounts" style="color:${wkColor}">${fmt(wkNet)} / ${fmt(_rowDenominator)}</span><span class="pw-week-toggle">▼</span></div><div class="pw-week-txns">${txnHtml}</div></div>`;
    }
    _weekItems.push({ monthLabel, monthName, year, isCurrentMonth, exp: wkExp, rowHtml });
  });

  // 2) Group: months normally; once history spans ≥ 12 months, wrap months in
  //    collapsible year sections (year → month → week → transactions).
  const _distinctMonths = new Set(_weekItems.map(i => i.monthLabel)).size;
  const _yearMode = _distinctMonths >= 12;
  const _curYearNum = now.getFullYear();
  const _yearTotals = {};
  if (_yearMode) _weekItems.forEach(i => { _yearTotals[i.year] = (_yearTotals[i.year] || 0) + i.exp; });
  const allRowsHtml = [];
  let lastYear = null, lastMonth = null;
  for (const it of _weekItems) {
    if (_yearMode && it.year !== lastYear) {
      if (lastMonth !== null) allRowsHtml.push(`</div>`);   // close month body
      if (lastYear !== null)  allRowsHtml.push(`</div>`);   // close year body
      lastMonth = null; lastYear = it.year;
      const yOpen = it.year === _curYearNum;
      allRowsHtml.push(`<div class="wkb-year-header wkb-year-toggle" data-open="${yOpen}" role="button" tabindex="0" aria-expanded="${yOpen}">${it.year}<span class="wkb-year-total comparison-value">${fmt(_yearTotals[it.year])} spent</span><span class="wkb-month-chevron">${yOpen ? '▲' : '▶'}</span></div>`);
      allRowsHtml.push(`<div class="wkb-year-body"${yOpen ? '' : ' style="display:none"'}>`);
    }
    if (it.monthLabel !== lastMonth) {
      if (lastMonth !== null) allRowsHtml.push(`</div>`);   // close previous month body
      lastMonth = it.monthLabel;
      const _mhBudget = it.isCurrentMonth ? ` <span class="comparison-value" style="font-weight:600;color:var(--accent);font-size:.82em">· ${fmt(available)} to spend</span>` : '';
      const _mLabel = _yearMode ? it.monthName : it.monthLabel;
      allRowsHtml.push(`<div class="wkb-month-header wkb-month-toggle" data-open="${it.isCurrentMonth}" role="button" tabindex="0" aria-expanded="${it.isCurrentMonth}">${_mLabel}${_mhBudget}<span class="wkb-month-chevron">${it.isCurrentMonth ? '▲' : '▶'}</span></div>`);
      allRowsHtml.push(`<div class="wkb-month-body"${it.isCurrentMonth ? '' : ' style="display:none"'}>`);
    }
    allRowsHtml.push(it.rowHtml);
  }
  if (lastMonth !== null) allRowsHtml.push(`</div>`);       // close last month body
  if (_yearMode && lastYear !== null) allRowsHtml.push(`</div>`); // close last year body
  const breakdownHtml = allRowsHtml.join('');

  // ── Write summary + this-week tracker to #wk-live (always updated) ─────
  const liveEl = document.getElementById('wk-live');
  if (!liveEl) return;
  // One figure, answering the question the page is opened to ask, with the
  // supporting numbers on a hairline row beneath — the pattern the skinned
  // dashboard already uses. Replaces four visually identical cards, one of which
  // repeated the balance already shown at the top of the page, and another of
  // which showed the same number as THIS MONTH whenever a single week remained.
  const _left = summary.left;
  const planNote = document.getElementById('wk-plan-note');
  if (planNote) planNote.textContent = `${fmt(liveBalance)} balance − ${fmt(stopAt)} protected − ${fmt(bills)} bills = ${fmt(available)} for the month. Available weekly limit: ${fmt(perWeek)}. Your target can lower this limit; it never raises it.`;
  const _stats = [
    ['Available daily', fmt(perDay) + SpendingMeters.render({period:'day',spent:discretionarySpend(state.transactions.filter(t => t.date === today())),allowed:perDay,label:'Today spending'})],
    ['This month', fmt(available)],
    ['Balance',    fmt(liveBalance)],
  ].map(([l, v]) => `<div class="wk-stat"><span class="wk-stat-l">${l}</span><span class="wk-stat-v">${v}</span></div>`).join('');
  const _weeklyMeter = SpendingMeters.render({period:'week',spent:weekNet,allowed:weekBudget,label:'This week spending'});
  const _weeklyMeterBadge = SpendingMeters.resolve('week',loadSettings()).badge;
  liveEl.innerHTML = `
    <div class="week-tracker wk-hero">
      <div class="wt-header">
        <span class="wt-label">${_wkFailed ? 'Over your limit' : 'Left to spend this week'}</span>
        <span class="wt-dates">Mon ${monLabel} – today</span>
      </div>
      <div class="wt-amounts${_weeklyMeterBadge ? ' wk-amount-meter-row' : ''}">
        ${_weeklyMeterBadge ? _weeklyMeter : ''}<span class="wt-spent wk-hero-val comparison-value" style="color:${barColor}">${_wkFailed ? '+' + fmt(weekNet - _effectivePerWeek) : fmt(_left)}</span>
      </div>
      <div class="wk-hero-sub comparison-value">${fmt(weekNet)} spent of ${fmt(weekBudget)}${_wkFailed ? ' · over limit' : ''}</div>
      ${_weeklyMeterBadge ? '' : `<div class="wk-spending-meter">${_weeklyMeter}</div>`}
      <div class="plan-facts">
        <div><span>Your weekly target</span><strong>${summary.target > 0 ? fmt(summary.target) : 'Not set'}</strong></div>
        <div><span>Available weekly limit</span><strong>${fmt(summary.ceiling)}</strong></div>
      </div>
      <p class="code-hint">${summary.target > summary.ceiling ? 'Your target is above the available limit. Remaining spending uses the available limit.' : summary.target > 0 ? 'Remaining spending follows your target while protecting your bills and minimum balance.' : 'No target set. Remaining spending uses your available limit.'}</p>
      <div class="wk-statrow">${_stats}</div>
      <div class="wt-txns-section">
        <button type="button" class="wt-txns-toggle" aria-expanded="false" aria-controls="wk-current-entries">This week’s transactions<span class="overview-icon overview-icon-caret-right" aria-hidden="true"></span></button>
        <div class="pw-week-txns wt-txns-body" id="wk-current-entries">${thisWeekTxnHtml}</div>
      </div>
    </div>`;
  SpendingMeters.mount(liveEl);
  liveEl.querySelector('.wt-txns-toggle')?.addEventListener('click', function() {
    const body = this.nextElementSibling;
    const open = body.style.display !== 'block';
    body.style.display = open ? 'block' : 'none';
    this.setAttribute('aria-expanded', String(open));
  });

  // ── Spending history — switchable Per Day / Per Week views on one card ─────
  const dhBody = document.getElementById('wk-dh-body');
  if (dhBody) {
    // Prominent "spent / limit" stat per view (e.g. $10 / $100).
    const _todayStr = today();
    const _todaySpent = discretionarySpend(state.transactions.filter(t => t.date === _todayStr));
    const _statColor = (spent, lim) => spent > lim && lim > 0 ? 'var(--danger)' : (lim > 0 && spent >= lim * 0.8 ? 'var(--warn)' : 'var(--accent)');
    const _statHtml = (spent, lim, cap) => lim > 0
      ? `<div class="wk-hist-stat"><span class="wk-hist-stat-val comparison-value" style="color:${_statColor(spent, lim)}">${fmt(spent)} <span class="wk-hist-stat-of">/ ${fmt(lim)}</span></span><span class="wk-hist-stat-cap">${cap}</span></div>`
      : '';

    const _dailyRows = buildDailyHistoryHTML(perDay, stopAt, bills);
    const _dailyHtml  = _dailyRows  ? _statHtml(_todaySpent, perDay, 'spent today · daily allowance') + _dailyRows : '';
    const _weeklyHtml = breakdownHtml ? _statHtml(weekNet, _effectivePerWeek, 'this week · per-week limit') + breakdownHtml : '';

    const card = document.getElementById('wk-hist-card');
    const seg  = document.getElementById('wk-hist-seg');
    if (!_dailyHtml && !_weeklyHtml) {
      if (card) card.style.display = 'none';
    } else {
      if (card) card.style.display = '';
      let _view = _plannerHistView;
      if (_view === 'day'  && !_dailyHtml)  _view = 'week';
      if (_view === 'week' && !_weeklyHtml) _view = 'day';
      // Render both views once and toggle visibility, so the Per Week breakdown's
      // collapse handlers survive view switches (no re-attach needed).
      dhBody.innerHTML =
        `<div id="wk-dh-day"${_view === 'day' ? '' : ' style="display:none"'}>${_dailyHtml}</div>` +
        `<div id="wk-dh-week"${_view === 'week' ? '' : ' style="display:none"'}>${_weeklyHtml}</div>`;
      _attachWkbToggles(document.getElementById('wk-dh-week'));
      const _dayDiv  = document.getElementById('wk-dh-day');
      const _weekDiv = document.getElementById('wk-dh-week');
      if (seg) {
        seg.querySelectorAll('.wk-seg-btn').forEach(b => {
          const _has = b.dataset.view === 'week' ? !!_weeklyHtml : !!_dailyHtml;
          b.classList.toggle('active', b.dataset.view === _view);
          b.setAttribute('aria-selected', String(b.dataset.view === _view));
          b.disabled = !_has;
          b.onclick = () => {
            if (b.disabled) return;
            _plannerHistView = b.dataset.view;
            if (_dayDiv)  _dayDiv.style.display  = b.dataset.view === 'day'  ? '' : 'none';
            if (_weekDiv) _weekDiv.style.display = b.dataset.view === 'week' ? '' : 'none';
            seg.querySelectorAll('.wk-seg-btn').forEach(x => {
              x.classList.toggle('active', x === b);
              x.setAttribute('aria-selected', String(x === b));
            });
          };
        });
      }
    }
  }
}

// ── bills ──────────────────────────────────────────────────────────────────
function renderBills() {
  const m = billsMonth, isCurMonth = m === curMonthKey(), [mY,mM] = m.split('-').map(Number);
  const calendar = loadSettings().billsView === 'calendar';
  const debtAccts = activeAccounts().filter(a => ['credit','loan'].includes(a.type));
  const linkOpts = selected => '<option value="">Not linked</option>'+debtAccts.map(a=>`<option value="${_escHtml(a.id)}"${a.id===selected?' selected':''}>${_escHtml(a.name)}</option>`).join('');
  const frequencies = selected => [['monthly','Monthly'],['quarterly','Every 3 months'],['annual','Yearly'],['once','One time']].map(([key,label])=>`<option value="${key}"${key===selected?' selected':''}>${label}</option>`).join('');
  const billRow = (b,i) => {
    const date = billOccurrenceDate(b,m), paid = isBillPaidFor(b,m), amount = billOccurrenceAmount(b,m);
    const deducted = paid && !!billLoggedTxns(b)[m];
    const linkName = state.accounts.find(a=>a.id===b.linkedAccountId)?.name;
    const frequency = b.frequency || 'monthly';
    const anchor = b.startDate || date || today();
    const detailKey = `${currentAccountId}:${m}:${b.id ?? 'legacy-'+i+'-'+b.name}`;
    const expanded = _billDetailOpen === detailKey;
    const primary = date ? `<button type="button" class="btn-xs bill-paid-btn${paid?' bill-unpaid-btn':''}" data-idx="${i}" data-paid="${paid}">${paid?'Mark unpaid':'Mark paid'}</button>` : '';
    const days = date ? billDaysUntil(b,m) : null;
    const badge = paid ? '<span class="bill-badge paid">Paid</span>' : date && isCurMonth && days === 1 ? '<span class="bill-badge due-soon">Tomorrow</span>' : date ? billBadgeHtml(b,m,isCurMonth) : '<span class="bill-badge">Not due this month</span>';
    return `<article class="bill-card bill-halo-row${paid && date ? ' bill-card-paid':''}${expanded?' is-expanded':''}" data-bill-index="${i}" data-bill-key="${_escHtml(detailKey)}">
      <button type="button" class="bill-card-main bill-summary-toggle" data-bill-toggle="${i}" aria-expanded="${expanded}" aria-controls="bill-details-${i}" aria-label="${expanded?'Collapse':'Expand'} ${_escHtml(b.name)} details">
        <span class="cat-dot" style="background:${catColor(b.category,'#9896a4')}"></span><span class="bill-card-info"><span class="bill-card-name">${_escHtml(b.name)}</span><span class="bill-card-meta">${date ? new Date(date+'T12:00:00').toLocaleDateString('en-US',{month:'short',day:'numeric'}) : _escHtml(b.startDate || 'day '+b.dueDay)}${badge}</span></span><span class="bill-card-right"><span class="bill-card-amt">${Number.isFinite(amount)?fmt(amount):'Review amount'}</span></span>
      </button>
      <div class="bill-card-actions">${!expanded && !paid ? primary : ''}<button type="button" class="bill-disclosure" data-bill-toggle="${i}" aria-expanded="${expanded}" aria-controls="bill-details-${i}" aria-label="${expanded?'Collapse':'Expand'} ${_escHtml(b.name)} details"><span class="overview-icon overview-icon-caret-right" aria-hidden="true"></span></button></div>
      <div class="bill-reveal" id="bill-details-${i}" aria-hidden="${!expanded}"${expanded?'':' inert'}><div class="bill-reveal-clip"><div class="bill-reveal-body">
        <div class="bill-detail-facts"><div><span class="overview-icon overview-icon-house" aria-hidden="true"></span><span><small>Category</small><strong>${_escHtml(b.category || 'Other')}</strong></span></div><div><span class="overview-icon overview-icon-calendar-blank" aria-hidden="true"></span><span><small>Schedule</small><strong>${_escHtml(billScheduleLabel(b))}</strong></span></div></div>
        ${linkName ? `<p class="bill-detail-link">Pays ${_escHtml(linkName)}</p>` : ''}
        ${date && paid ? `<p class="bill-deduct-note ${deducted?'is-deducted':'not-deducted'}">${deducted ? `${fmt(amount)} deducted from cash` : 'Cash expense not logged here'}</p>`:''}
        <div class="bill-detail-actions"><div class="bill-detail-primary">${expanded || paid ? primary : ''}</div><button type="button" class="btn-xs bill-edit-btn" data-idx="${i}">Edit bill</button></div>
        ${date && paid && !deducted ? `<button type="button" class="btn-xs bill-deduct-btn" data-idx="${i}">Deduct cash</button>`:''}
      <div class="bill-edit-form" id="bill-edit-${i}" style="display:none">
        <label class="form-label" for="bill-edit-name-${i}">Bill name</label><input id="bill-edit-name-${i}" class="form-input bill-edit-name" value="${_escHtml(b.name)}">
        <label class="form-label" for="bill-edit-amount-${i}">Scheduled amount ($)</label><input id="bill-edit-amount-${i}" class="form-input bill-edit-amount" type="number" value="${_escHtml(String(b.amount ?? ''))}" step="0.01" min="0.01" inputmode="decimal">
        <label class="form-label" for="bill-edit-frequency-${i}">Repeats</label><select id="bill-edit-frequency-${i}" class="form-input bill-edit-frequency">${frequencies(frequency)}</select>
        <label class="bill-schedule-day"${frequency!=='monthly'?' hidden':''}>Due day (1–31)<input class="form-input bill-edit-dueday" type="number" min="1" max="31" value="${Number(b.dueDay)||Number(anchor.slice(8))||1}"></label>
        <label class="bill-schedule-date"${frequency==='monthly'?' hidden':''}>${frequency==='once'?'Due date':'First due date'}<input class="form-input bill-edit-date" type="date" value="${_escHtml(anchor)}"></label>
        <label class="form-label" for="bill-edit-cat-${i}">Category</label><select id="bill-edit-cat-${i}" class="form-input bill-edit-cat">${getCategories().map(c=>`<option${c===b.category?' selected':''}>${_escHtml(c)}</option>`).join('')}</select>
        ${debtAccts.length ? `<label class="form-label" for="bill-edit-link-${i}">Pays a loan or card (optional)</label><select id="bill-edit-link-${i}" class="form-input bill-link-select" data-idx="${i}">${linkOpts(b.linkedAccountId)}</select><p class="code-hint">Changing the link updates its recorded loan payments.</p>`:''}
        <p class="code-hint">Changes apply to unrecorded occurrences. Recorded payments keep their original dates and amounts.</p><div class="bill-edit-actions"><button type="button" class="btn-sm bill-edit-save" data-idx="${i}">Save changes</button><button type="button" class="btn-xs bill-edit-cancel" data-idx="${i}">Cancel</button><button type="button" class="btn-xs btn-danger bill-delete-btn" data-idx="${i}">Delete bill</button></div>
      </div></div></div></div></article>`;
  };
  const scheduled = state.bills.map((b,i)=>({b,i,date:billOccurrenceDate(b,m)})).filter(row=>row.date).sort((a,b)=>Number(isBillPaidFor(a.b,m))-Number(isBillPaidFor(b.b,m)) || a.date.localeCompare(b.date) || a.i-b.i);
  const other = state.bills.map((b,i)=>({b,i})).filter(({b})=>!billOccurrenceDate(b,m));
  const total = scheduled.reduce((sum,{b})=>{const amount=billOccurrenceAmount(b,m);return sum+(Number.isFinite(amount)?amount:0);},0);
  const unpaid = billsStillDueTotal(m);
  const firstDay = new Date(mY,mM-1,1).getDay(), daysInMonth = new Date(mY,mM,0).getDate();
  const dayHeaders=['S','M','T','W','T','F','S'].map(day=>`<div class="bcal-hdr">${day}</div>`).join('');
  let cells='<div class="bcal-cell"></div>'.repeat(firstDay);
  for(let day=1;day<=daysInMonth;day++) {
    const date=`${m}-${String(day).padStart(2,'0')}`, rows=scheduled.filter(row=>row.date===date);
    const status=!rows.length?'':rows.every(row=>isBillPaidFor(row.b,m))?'bill-paid':date<today()?'bill-overdue':'bill-soon';
    cells+=`<div class="bcal-cell ${date===today()?'today':''} ${status}" data-day="${day}"${rows.length?` role="button" tabindex="0" aria-label="${date}, ${rows.length} bill${rows.length===1?'':'s'}"`:''}><span class="bcal-num">${day}</span>${rows.length?'<span class="bcal-dot"></span>':''}</div>`;
  }
  return `<div class="page bills-page"><h1 class="page-title">Bills</h1><p class="page-sub">What’s due and what’s paid.</p>
    <div class="bills-month-nav"><button type="button" class="bills-month-arrow" id="bills-month-prev" aria-label="Previous month">‹</button><div class="bills-month-label">${monthKeyLabel(m)}${isCurMonth?'':' <button type="button" class="bills-month-today" id="bills-month-today">Today</button>'}</div><button type="button" class="bills-month-arrow" id="bills-month-next" aria-label="Next month">›</button></div>
    <div class="bills-sum3"><div class="bsum-blk"><span class="bsum-k">Total due</span><strong class="bsum-v">${fmt(total)}</strong></div><div class="bsum-blk"><span class="bsum-k">Remaining</span><strong id="bills-still-due" class="bsum-v">${fmt(unpaid)}</strong></div><div class="bsum-blk"><span class="bsum-k">Paid</span><strong id="bills-paid-total" class="bsum-v">${fmt(Math.max(0,total-unpaid))}</strong></div></div>
    <div class="bills-view-options"><div class="bills-view-track" role="group" aria-label="Bill view" data-calendar="${calendar}"><span class="bills-view-thumb" aria-hidden="true"></span><button type="button" data-bills-view="list" aria-pressed="${!calendar}">List</button><button type="button" data-bills-view="calendar" aria-pressed="${calendar}">Calendar</button></div><button type="button" id="bill-create-open"><span class="overview-icon overview-icon-plus" aria-hidden="true"></span> Add bill</button></div>
    <div id="bills-view-content"><div class="bill-cal bills-calendar-pane"${calendar?'':' hidden'}><div class="bcal-grid" id="bcal-grid">${dayHeaders}${cells}</div><div id="bcal-day-detail" class="bcal-day-detail" style="display:none"></div><div class="bcal-legend3"><span><i class="lg-paid"></i>Paid</span><span><i class="lg-soon"></i>Due</span><span><i class="lg-over"></i>Overdue</span></div></div>
    <div class="bills-list">${scheduled.length?scheduled.map(({b,i})=>billRow(b,i)).join(''):'<div class="overview-empty"><p>No bills due this month.</p><span>Add a bill or review your other schedules below.</span></div>'}</div>
    </div>${other.length?`<details class="bill-other-schedules"><summary>Other schedules (${other.length})</summary>${other.map(({b,i})=>billRow(b,i)).join('')}</details>`:''}
    <details class="bill-create" id="bill-create"${state.bills.length?'':' open'}><summary>Add a bill</summary><div class="form-card">
      <label class="form-label" for="bill-name">Bill name</label><input id="bill-name" class="form-input" placeholder="e.g. Insurance">
      <label class="form-label" for="bill-amount">Amount ($)</label><input id="bill-amount" class="form-input" type="number" min="0.01" step="0.01" inputmode="decimal" placeholder="0.00">
      <label class="form-label" for="bill-frequency">Repeats</label><select id="bill-frequency" class="form-input">${frequencies('monthly')}</select>
      <label class="bill-schedule-day">Due day (1–31)<input id="bill-dueday" class="form-input" type="number" min="1" max="31" placeholder="e.g. 15"></label>
      <label class="bill-schedule-date" hidden>First due date<input id="bill-date" class="form-input" type="date" value="${today()}"></label>
      <label class="form-label" for="bill-cat">Category</label><select id="bill-cat" class="form-input">${getCategories().map(c=>`<option>${_escHtml(c)}</option>`).join('')}</select>
      ${debtAccts.length?`<label class="form-label" for="bill-link">Pays a loan or card (optional)</label><select id="bill-link" class="form-input">${linkOpts('')}</select>`:''}
      <p class="code-hint">Yearly and quarterly bills appear only in their due months. Dates at the end of short months use that month’s last day.</p>
      <div id="bill-status" class="form-status" role="status"></div><button type="button" id="bill-add-btn" class="btn-primary">Add bill</button>
    </div></details>
  </div>`;
}


function refreshBillsView(billIndex) {
  const day = document.querySelector('.bcal-selected')?.dataset.day;
  const main = document.getElementById('main-content');
  const scroll = main?.scrollTop || 0;
  rerenderKeepScroll();
  if (day) document.querySelector(`#bcal-grid [data-day="${day}"]`)?.click();
  if (main) main.scrollTop = scroll;
  const focus = day
    ? document.querySelector(`#bcal-day-detail [data-bidx="${billIndex}"]`)
    : document.querySelector(`.bill-card[data-bill-index="${billIndex}"] .bill-card-actions > .bill-paid-btn`) || document.querySelector(`.bill-card[data-bill-index="${billIndex}"].is-expanded .bill-paid-btn`) || document.querySelector(`.bill-card[data-bill-index="${billIndex}"] .bill-summary-toggle`);
  focus?.focus({ preventScroll: true });
}

function attachBills() {
  const setExpanded = (card, open) => {
    card.classList.toggle('is-expanded',open);
    card.querySelectorAll('[data-bill-toggle]').forEach(button=>{
      button.setAttribute('aria-expanded',String(open));
      button.setAttribute('aria-label',(open?'Collapse':'Expand')+' '+state.bills[Number(card.dataset.billIndex)].name+' details');
    });
    const panel=card.querySelector('.bill-reveal');
    if(!open && panel.contains(document.activeElement))card.querySelector('.bill-summary-toggle').focus({preventScroll:true});
    panel.inert=!open; panel.setAttribute('aria-hidden',String(!open));
    const pay=card.querySelector('.bill-paid-btn');
    if(pay && pay.dataset.paid==='false') {
      if(open)card.querySelector('.bill-detail-primary').append(pay);
      else card.querySelector('.bill-card-actions').prepend(pay);
    }
  };
  document.querySelectorAll('[data-bill-toggle]').forEach(button=>button.addEventListener('click',()=>{
    const card=button.closest('.bill-card'), open=!card.classList.contains('is-expanded');
    document.querySelectorAll('.bill-halo-row.is-expanded').forEach(other=>{if(other!==card)setExpanded(other,false);});
    setExpanded(card,open);_billDetailOpen=open?card.dataset.billKey:null;
  }));
  document.querySelectorAll('[data-bills-view]').forEach(button=>button.addEventListener('click',()=>{
    const calendar=button.dataset.billsView==='calendar';
    const track=document.querySelector('.bills-view-track');
    if(track.dataset.calendar===String(calendar))return;
    const settings=loadSettings();settings.billsView=calendar?'calendar':'list';saveSettings(settings);
    track.dataset.calendar=String(calendar);
    track.querySelectorAll('button').forEach(tab=>tab.setAttribute('aria-pressed',String(tab===button)));
    document.querySelector('.bills-calendar-pane').hidden=!calendar;
    if(!settings.reduceFx && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const content=document.getElementById('bills-view-content');
      content.getAnimations().forEach(animation=>animation.cancel());
      content.animate([{opacity:.6,transform:`translateX(${calendar?10:-10}px)`},{opacity:1,transform:'translateX(0)'}],{duration:220,easing:'cubic-bezier(.2,.75,.25,1)'});
    }
  }));
  document.getElementById('bill-create-open')?.addEventListener('click',()=>{const form=document.getElementById('bill-create');form.open=true;document.getElementById('bill-name').focus();});
  document.querySelectorAll('#bill-frequency,.bill-edit-frequency').forEach(select=>select.addEventListener('change',()=>{
    const form=select.closest('.bill-edit-form') || document.getElementById('bill-create');
    form.querySelector('.bill-schedule-day').hidden=select.value!=='monthly';
    form.querySelector('.bill-schedule-date').hidden=select.value==='monthly';
  }));
  // Reconcile: make sure every linked + already-paid bill has its loan payment posted.
  // Covers bills linked (or paid) before this feature existed. The postLoanPayment guard
  // (skip if linkedTxns[month] already set) prevents duplicates and respects manual deletes.
  (async () => {
    let changed = false;
    for (const b of state.bills) {
      if (!b.linkedAccountId) continue;
      for (const mKey of billPaidMonths(b)) {
        if (!billLinkedTxns(b)[mKey]) { postLoanPayment(b, mKey); changed = true; }
      }
    }
    if (changed) await api.saveBills(state.bills);
  })();

  document.getElementById('bill-add-btn')?.addEventListener('click', async () => {
    const name    = document.getElementById('bill-name').value.trim();
    const amount  = parseFloat(document.getElementById('bill-amount').value);
    const dueDay  = parseInt(document.getElementById('bill-dueday').value);
    const category = document.getElementById('bill-cat').value;
    const frequency=document.getElementById('bill-frequency').value;
    const startDate=document.getElementById('bill-date').value;
    if (!name) { showStatus('bill-status', 'Enter a bill name.', 'error'); return; }
    if (isNaN(amount) || amount <= 0) { showStatus('bill-status', 'Enter a valid amount.', 'error'); return; }
    if (frequency === 'monthly' && (isNaN(dueDay) || dueDay < 1 || dueDay > 31)) { showStatus('bill-status', 'Enter a day 1–31.', 'error'); return; }
    if (frequency !== 'monthly' && !bankMatchDate(startDate)) { showStatus('bill-status','Choose a valid first due date.','error'); return; }
    const linkedAccountId = document.getElementById('bill-link')?.value || null;
    state.bills.push({ id: Date.now(), name, amount:+amount.toFixed(2), frequency, ...(frequency!=='monthly'?{startDate}:{}), dueDay:frequency==='monthly'?dueDay:Number(startDate.slice(8)), category, paidMonths: [], loggedTxns: {}, linkedTxns: {}, linkedAccountId });
    await api.saveBills(state.bills);
    render();
  });

  // Month navigator
  document.getElementById('bills-month-prev')?.addEventListener('click', () => { billsMonth = shiftMonthKey(billsMonth, -1); render(); });
  document.getElementById('bills-month-next')?.addEventListener('click', () => { billsMonth = shiftMonthKey(billsMonth, +1); render(); });
  document.getElementById('bills-month-today')?.addEventListener('click', () => { billsMonth = curMonthKey(); render(); });

  // Deduct cash for a bill that's marked paid but never logged the expense (recovers a
  // missed deduction without unmarking/re-marking).
  document.querySelectorAll('.bill-deduct-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
      const i = parseInt(btn.dataset.idx);
      const m = billsMonth;
      const b = state.bills[i];
      if (billLoggedTxns(b)[m]) { render(); return; }   // already deducted
      const billTxnId = 'billtxn-' + Date.now().toString(36);
      await api.addTransaction({
        type: 'expense', amount: billOccurrenceAmount(b,m), description: b.name,
        category: b.category, date: today(),
        account: currentAccountId, _billTxnId: billTxnId,
      });
      markBillPaid(b, m, billTxnId);
      await api.saveBills(state.bills);
      showAlert(`✓ ${fmt(billOccurrenceAmount(b,m))} deducted for ${b.name}`);
      render();
    });
  });

  document.querySelectorAll('.bill-paid-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
      const i    = parseInt(btn.dataset.idx);
      const paid = btn.dataset.paid === 'true';
      const m    = billsMonth;
      const isCurMonth = m === curMonthKey();

      const refreshCard = () => refreshBillsView(i);

      if (paid) {
        // Marking unpaid — remove this month's logged expense (if one was logged)
        const b2          = state.bills[i];
        const storedTxnId = markBillUnpaid(b2, m);
        if (b2.linkedAccountId) await removeLoanPayment(b2, m);   // reverse the loan payment
        let txnIdx        = -1;
        if (storedTxnId) txnIdx = state.transactions.findIndex(t => t._billTxnId === storedTxnId);
        if (txnIdx === -1) {
          // Fallback: an expense in that month matching this bill's name + amount
          const bName = (b2.name || '').trim().toLowerCase();
          const bAmt  = billOccurrenceAmount(b2,m);
          for (let j = state.transactions.length - 1; j >= 0; j--) {
            const t = state.transactions[j];
            if (t.type === 'expense' && isBillTxn(t) && +t.amount === bAmt &&
                (t.description || '').trim().toLowerCase() === bName &&
                (t.date || '').startsWith(m)) { txnIdx = j; break; }
          }
        }
        await api.saveBills(state.bills);
        if (txnIdx !== -1) {
          await api.deleteTransaction(txnIdx,{undo:false});
          showAlert(`↩ ${b2.name} marked unpaid — expense removed from ledger`);
        } else {
          showAlert(`↩ ${b2.name} marked unpaid`);
        }
        refreshCard();
      } else {
        // Marking paid — mark, pay down the linked loan (if any), then ask about cash.
        const b = state.bills[i];
        markBillPaid(b, m, null);
        if (b.linkedAccountId) await postLoanPayment(b, m);   // always pay down the loan
        await api.saveBills(state.bills);
        haptic([20, 40, 20]);
        const linkName    = b.linkedAccountId ? (state.accounts.find(a => a.id === b.linkedAccountId)?.name) : null;
        const curAcctName = state.accounts.find(a => a.id === currentAccountId)?.name || 'this account';
        showConfirmModal({
          title: 'Mark Paid',
          message: linkName
            ? `Paid ${fmt(billOccurrenceAmount(b,m))} toward ${_escHtml(linkName)} — its balance is updated. Also deduct this from your ${_escHtml(curAcctName)} balance as an expense?`
            : `"${_escHtml(b.name)}" is now marked paid for ${monthKeyLabel(m)}. Also log a ${fmt(billOccurrenceAmount(b,m))} expense and deduct it from your balance? Skip this if you've already recorded the payment.`,
          confirmText: 'Log & Deduct',
          cancelText: 'Just Mark Paid',
          onConfirm: async () => {
            const billTxnId = 'billtxn-' + Date.now().toString(36);
            await api.addTransaction({
              type: 'expense', amount: billOccurrenceAmount(b,m), description: b.name,
              category: b.category, date: today(),
              account: currentAccountId, _billTxnId: billTxnId,
            });
            markBillPaid(b, m, billTxnId);
            await api.saveBills(state.bills);
            refreshCard();
          },
          onCancel: refreshCard,
        });
      }
    });
  });

  // Edit an existing bill — reveal the inline form, then save its fields back to the bill.
  document.querySelectorAll('.bill-edit-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const i = parseInt(btn.dataset.idx);
      const form = document.getElementById(`bill-edit-${i}`);
      if (!form) return;
      const open = form.style.display !== 'none';
      form.style.display = open ? 'none' : '';
      if (!open) form.querySelector('.bill-edit-name')?.focus();
    });
  });
  document.querySelectorAll('.bill-edit-cancel').forEach(btn => {
    btn.addEventListener('click', () => {
      const i = parseInt(btn.dataset.idx);
      const form = document.getElementById(`bill-edit-${i}`);
      if (form) {form.style.display='none';form.closest('.bill-card').querySelector('.bill-edit-btn')?.focus({preventScroll:true});}
    });
  });
  document.querySelectorAll('.bill-edit-save').forEach(btn => {
    btn.addEventListener('click', async () => {
      const i = parseInt(btn.dataset.idx);
      const b = state.bills[i];
      if (!b) return;
      const form   = document.getElementById(`bill-edit-${i}`);
      const name   = form.querySelector('.bill-edit-name').value.trim();
      const amount = parseFloat(form.querySelector('.bill-edit-amount').value);
      const dueDay = parseInt(form.querySelector('.bill-edit-dueday').value);
      const category = form.querySelector('.bill-edit-cat').value;
      const frequency=form.querySelector('.bill-edit-frequency').value;
      const startDate=form.querySelector('.bill-edit-date').value;
      const newLink=form.querySelector('.bill-link-select')?.value || null;
      if (!name) { showAlert('Enter a bill name.'); return; }
      if (isNaN(amount) || amount <= 0) { showAlert('Enter a valid amount.'); return; }
      if (frequency === 'monthly' && (isNaN(dueDay) || dueDay < 1 || dueDay > 31)) { showAlert('Enter a day 1–31.'); return; }
      if (frequency !== 'monthly' && !bankMatchDate(startDate)) { showAlert('Choose a valid first due date.'); return; }
      for (const month of billPaidMonths(b)) rememberBillOccurrence(b,month);
      if (newLink !== (b.linkedAccountId || null) && billPaidMonths(b).length) {
        if (!await confirmAsync({title:'Change payment link?',message:'This updates the linked loan payments for this bill’s recorded paid occurrences.',confirmText:'Update link'})) return;
      }
      if (newLink !== (b.linkedAccountId || null)) {
        for (const month of Object.keys(billLinkedTxns(b))) removeLoanPayment(b,month);
        b.linkedAccountId=newLink;
        if (newLink) for (const month of billPaidMonths(b)) postLoanPayment(b,month);
      }
      b.name=name; b.amount=+amount.toFixed(2); b.category=category; b.frequency=frequency;
      b.dueDay=frequency==='monthly'?dueDay:Number(startDate.slice(8));
      if (frequency==='monthly') delete b.startDate; else b.startDate=startDate;
      await api.saveBills(state.bills);
      render();
    });
  });

  document.querySelectorAll('.bill-delete-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const i = parseInt(btn.dataset.idx);
      const b = state.bills[i];
      const loggedIds = Object.values(billLoggedTxns(b)).filter(Boolean);
      const extra = loggedIds.length ? ' Any logged expenses for this bill will also be removed from your ledger.' : '';
      showConfirmModal({
        title: 'Delete Bill',
        message: `Delete "${_escHtml(b.name)}"? This cannot be undone.${extra}`,
        confirmText: 'Delete', danger: true,
        onConfirm: async () => {
          // Remove every logged expense for this bill (re-find each time — indices shift on delete)
          for (const id of loggedIds) {
            const ti = state.transactions.findIndex(t => t._billTxnId === id);
            if (ti !== -1) await api.deleteTransaction(ti,{undo:false});
          }
          // Reverse every linked loan payment this bill made
          for (const mKey of Object.keys(billLinkedTxns(b))) await removeLoanPayment(b, mKey);
          state.bills.splice(i, 1);
          await api.saveBills(state.bills);
          render();
        },
      });
    });
  });

  // ── calendar day click ────────────────────────────────────────────────────
  const curM2   = billsMonth;
  const detailEl = document.getElementById('bcal-day-detail');
  let activeDay  = null;

  document.querySelectorAll('#bcal-grid .bcal-cell[data-day]').forEach(cell => {
    cell.addEventListener('click', () => {
      const day = parseInt(cell.dataset.day);
      const bills = state.bills.filter(b => billOccurrenceDate(b,curM2) === `${curM2}-${String(day).padStart(2,'0')}`);
      if (!bills.length) return;

      // Toggle off if clicking the same day
      if (activeDay === day) {
        activeDay = null;
        detailEl.style.display = 'none';
        document.querySelectorAll('#bcal-grid .bcal-cell').forEach(c => c.classList.remove('bcal-selected'));
        return;
      }
      activeDay = day;
      document.querySelectorAll('#bcal-grid .bcal-cell').forEach(c => c.classList.remove('bcal-selected'));
      cell.classList.add('bcal-selected');

      const mo   = monthKeyLabel(curM2).split(' ')[0];
      const rows = bills.map((b, idx) => {
        const paid    = isBillPaidFor(b, curM2);
        const color   = catColor(b.category, '#9896a4');
        const billIdx = state.bills.indexOf(b);
        return `
          <div class="bcal-detail-row">
            <span class="cat-dot" style="background:${color}"></span>
            <div class="bcal-detail-info">
              <div class="bcal-detail-name">${_escHtml(b.name)}</div>
              <div class="bcal-detail-meta">${_escHtml(b.category)} · ${fmt(billOccurrenceAmount(b,curM2))}</div>
            </div>
            <button class="btn-xs bcal-quick-paid" data-bidx="${billIdx}" data-paid="${paid}"
              style="${paid ? 'background:rgba(50,215,75,.15);color:var(--success);border-color:rgba(50,215,75,.3)' : ''}">
              ${paid ? '✓ Paid' : 'Mark Paid'}
            </button>
          </div>`;
      }).join('');

      detailEl.innerHTML = `
        <div class="bcal-detail-hdr">${mo} ${day}</div>
        ${rows}`;
      detailEl.style.display = '';

      // Quick-pay from detail panel (marks paid only — never logs/deducts)
      detailEl.querySelectorAll('.bcal-quick-paid').forEach(btn => {
        btn.addEventListener('click', async () => {
          const bi   = parseInt(btn.dataset.bidx);
          const wasPaid = btn.dataset.paid === 'true';
          if (wasPaid) {
            const txnId = markBillUnpaid(state.bills[bi], curM2);
            if (txnId) { const ti = state.transactions.findIndex(t => t._billTxnId === txnId); if (ti !== -1) await api.deleteTransaction(ti,{undo:false}); }
            if (state.bills[bi].linkedAccountId) await removeLoanPayment(state.bills[bi], curM2);
          } else {
            markBillPaid(state.bills[bi], curM2, null);
            if (state.bills[bi].linkedAccountId) await postLoanPayment(state.bills[bi], curM2);
          }
          await api.saveBills(state.bills);
          refreshBillsView(bi);
        });
      });
    });
  });
}

// ── insights & trends ───────────────────────────────────────────────────────
// Read any account's stored transactions + starting balance (current account uses live state).
function _acctData(acctId) {
  return (acctId === currentAccountId)
    ? { transactions: state.transactions, startingBalance: state.startingBalance }
    : JSON.parse(localStorage.getItem(accountDataKey(acctId)) || '{}');
}
// Asset-direction balance (startingBalance + income − expense).
function _acctAssetBalance(acctId) {
  const d = _acctData(acctId);
  return accountBalanceSummary(d.transactions || [],d.startingBalance || 0,today()).available;
}
// Debt-direction "owed" (startingBalance + charges − payments), floored at 0.
function _acctOwed(acctId) {
  const d = _acctData(acctId);
  const summary = accountBalanceSummary(d.transactions || [],d.startingBalance || 0,today(),true);
  return {owed:Math.max(0,summary.available),startingBal:summary.opening};
}

function recordedCashflow(transactions, start, end) {
  const result = { income:0, expense:0, count:0, bycat:{} };
  for (const transaction of transactions || []) {
    if (!transaction.date || transaction.date < start || transaction.date > end || transaction._xfer ||
        (transaction.category === 'Adjustment' && transaction.excludeFromBudget)) continue;
    const amount = Number(transaction.amount);
    if (!Number.isFinite(amount) || amount < 0) continue;
    if (transaction.type === 'income') result.income += amount;
    else if (transaction.type === 'expense') {
      result.expense += amount;
      result.bycat[transaction.category || 'Other'] = (result.bycat[transaction.category || 'Other'] || 0) + amount;
    } else continue;
    result.count++;
  }
  return result;
}

function financialReviewHtml(month) {
  const pace = calculateMonthlyPace(state.transactions, month);
  const cashflow = recordedCashflow(state.transactions, `${month}-01`, pace.end);
  const overdue = month === localMonthKey() ? calculateBillHealth(state.bills, month).overdue : 0;
  let title, detail, action, tab;
  if (overdue) {
    title = `${overdue} overdue bill${overdue === 1 ? '' : 's'} to review`;
    detail = 'Check the due dates and record payments so your bill status and spending plan stay current.';
    action = 'Review Bills'; tab = 'bills';
  } else if (['on', 'under', 'over'].includes(pace.status)) {
    const summary = monthlyPaceSummary(pace);
    title = pace.currentMonth ? `Monthly spending: ${summary.headline.toLowerCase()}` : summary.headline;
    detail = `${summary.detail} ${pace.currentMonth ? 'This estimate uses your daily average and last month’s full discretionary total. ' : ''}Review the transactions, then adjust your plan if needed.`;
    action = 'Review transactions'; tab = 'ledger';
  } else if (cashflow.income > cashflow.expense) {
    title = `${fmt(cashflow.income - cashflow.expense)} recorded surplus`;
    detail = 'This is income minus recorded spending, not a savings deposit. Cover upcoming bills before deciding what to put toward a goal.';
    action = 'Review savings goals'; tab = 'goals';
  } else {
    title = 'Choose a spending pace';
    detail = 'Your weekly target can stay below your available limit while protecting bills and your minimum balance.';
    action = 'Review your plan'; tab = 'weekly';
  }
  return `<section class="review-card" aria-label="Next useful step"><span class="review-eyebrow">NEXT USEFUL STEP</span>
    <h2>${title}</h2><p>${detail}</p><button type="button" class="btn-secondary" data-review-go="${tab}" data-review-month="${month}">${action}</button></section>`;
}

function attachFinancialReview() {
  document.querySelectorAll('[data-review-go]').forEach(button => button.addEventListener('click', () => {
    if (button.dataset.reviewGo === 'ledger') {
      ledgerFilter = ''; ledgerCatFilter = ''; ledgerTypeFilter = 'all'; ledgerAllAccounts = false;
      ledgerDateFrom = button.dataset.reviewMonth + '-01';
      ledgerDateTo = calculateMonthComparison(state.transactions, button.dataset.reviewMonth).end;
      ledgerView = 'transactions'; ledgerFiltersOpen = true;
    }
    showTab(button.dataset.reviewGo);
  }));
}

function renderInsights() {
  const curM    = localMonthKey();
  const prevM   = shiftMonthKey(curM, -1);
  const comparison = calculateMonthComparison(state.transactions, curM);
  const cur = recordedCashflow(state.transactions, curM + '-01', today());
  const prev = recordedCashflow(state.transactions, prevM + '-01', comparison.previousEnd);
  const net     = cur.income - cur.expense;
  const rate    = cur.income > 0 ? (net / cur.income * 100) : 0;


  // 6-month expense trend
  const labels = [], data = [];
  for (let i = 5; i >= 0; i--) {
    const d  = new Date(); d.setDate(1); d.setMonth(d.getMonth() - i);
    const mk = localMonthKey(d);
    labels.push(d.toLocaleDateString('en-US', { month: 'short' }));
    data.push(+recordedCashflow(state.transactions, mk + '-01', mk === curM ? today() : _monthEndDate(mk)).expense.toFixed(2));
  }
  _insTrend = { labels, data };
  const maxExp = Math.max(...data, 1);

  // Top categories this month, with month-over-month change
  const categories = Object.entries(cur.bycat).sort((a,b) => b[1] - a[1]);
  const cd = {labels:categories.map(([name]) => name), data:categories.map(([,amount]) => amount), colors:categories.map(([name]) => catColor(name, '#9896a4'))};
  const prevByCat = prev.bycat || {};
  const topCats = cd.labels.map((lbl, idx) => ({
    name: lbl, amt: cd.data[idx], color: cd.colors[idx] || '#9896a4', prev: prevByCat[lbl] || 0,
  })).slice(0, 6);
  const topMax = Math.max(...topCats.map(c => c.amt), 1);

  // Net worth across all accounts
  let assets = 0, debts = 0;
  state.accounts.forEach(a => {
    if (a.type === 'credit' || a.type === 'loan') debts += _acctOwed(a.id).owed;
    else assets += _acctAssetBalance(a.id);
  });
  const netWorth = assets - debts;

  // Debt payoff progress
  const debtAccts = state.accounts.filter(a => a.type === 'credit' || a.type === 'loan');
  const debtRows = debtAccts.map(a => {
    const o = _acctOwed(a.id);
    const pct = o.startingBal > 0 ? Math.min(100, Math.max(0, (o.startingBal - o.owed) / o.startingBal * 100)) : 0;
    return { name: a.name, owed: o.owed, start: o.startingBal, pct };
  });

  const rateColor = rate >= 20 ? 'var(--success)' : rate >= 0 ? 'var(--warn)' : 'var(--danger)';


  return `
    <div class="page">
      <h1 class="page-title">Insights</h1>
      <p class="page-sub">${_escHtml(_currentAcct()?.name || 'Account')} · ${monthKeyLabel(curM)} through today</p>
      <nav class="tool-nav" aria-label="Account reports">
        <button type="button" class="overview-link" id="ins-alerts">Alerts</button>
        <button type="button" class="overview-link" id="ins-health">Data health</button>
        <button type="button" class="overview-link" id="ins-records">Personal records</button>
        <button type="button" class="overview-link" id="ins-subscriptions">Subscriptions</button>
        <button type="button" class="overview-link" id="ins-calendar">Financial calendar</button>
        <button type="button" class="overview-link" id="ins-recap">Monthly recap</button>
      </nav>
      ${financialReviewHtml(curM)}
      ${renderMonthComparison(false, curM)}

      <div class="cards-grid summary-cards" style="margin-bottom:12px">
        <div class="card">
          <div class="card-title">NET WORTH</div>
          <div class="card-value" style="color:${netWorth >= 0 ? 'var(--success)' : 'var(--danger)'}">${fmt(netWorth)}</div>
          <div class="card-sub">All accounts · ${fmt(assets)} assets − ${fmt(debts)} debt</div>
        </div>
        <div class="card">
          <div class="card-title">RECORDED SURPLUS RATE</div>
          <div class="card-value" style="color:${rateColor}">${rate.toFixed(0)}%</div>
          <div class="card-sub">${fmt(net)} income minus spending</div>
        </div>
      </div>

      <div class="ins-section">
        <div class="ins-section-hdr">Recorded cashflow · this account</div><p class="code-hint">Includes bill payments. Transfers and balance adjustments are excluded. Surplus is not money deposited into savings.</p>
        <div class="ins-row"><span>Income</span><span style="color:var(--success);font-weight:700">${fmt(cur.income)}</span></div>
        <div class="ins-row"><span>Expenses</span><span style="color:var(--danger);font-weight:700">${fmt(cur.expense)}</span></div>
        <div class="ins-row ins-row-net"><span>Net</span><span style="color:${net >= 0 ? 'var(--success)' : 'var(--danger)'};font-weight:700">${fmt(net)}</span></div>
      </div>

      <div class="ins-section">
        <div class="ins-section-hdr">Spending — last 6 months</div>
        <p class="code-hint" style="margin:6px 0 10px">${fmt(cur.expense)} recorded this month through today. Earlier bars show complete months.</p>
        <div style="height:170px"><canvas id="insights-trend"></canvas></div>
      </div>

      ${(() => {
        if (!_hasAnyExpense()) return '';
        const avg = _spendingAverages();
        const body = avg ? `
        <div class="ins-row"><span>Per day</span><span style="font-weight:700">${fmt(avg.daily)}</span></div>
        <div class="ins-row"><span>Per week</span><span style="font-weight:700">${fmt(avg.weekly)}</span></div>
        <div class="ins-row"><span>Per month</span><span style="font-weight:700">${fmt(avg.monthly)}</span></div>
        <p class="code-hint" style="margin:8px 0 0">Based on the last ${avg.windowDays} day${avg.windowDays === 1 ? '' : 's'} of expenses.</p>`
        : `<p class="code-hint" style="margin:6px 0 0">Everything's excluded right now — tap a chip below to add it back.</p>`;
        return `<div class="ins-section">
        <div class="ins-section-hdr">Average spending</div>
        ${body}
        ${_avgAdjustHTML(!avg)}
      </div>`;
      })()}

      <div class="ins-section">
        <div class="ins-section-hdr">Top categories</div><p class="code-hint">Recorded spending, including bills. Changes compare the same calendar days last month.</p>
        ${topCats.length ? topCats.map(c => {
          const chg = c.amt - c.prev;
          const chgStr = c.prev > 0 ? `<span style="color:${chg > 0 ? 'var(--danger)' : 'var(--success)'};font-size:.7rem">${chg > 0 ? '▲' : '▼'} ${fmt(Math.abs(chg))}</span>` : '<span style="color:var(--muted);font-size:.7rem">new</span>';
          return `<div class="ins-cat">
            <div class="ins-cat-top"><span><span class="cat-dot" style="background:${c.color}"></span>${_escHtml(c.name)}</span><span>${fmt(c.amt)} ${chgStr}</span></div>
            <div class="ins-bar-bg"><div class="ins-bar-fill" style="width:${(c.amt / topMax * 100).toFixed(1)}%;background:${c.color}"></div></div>
          </div>`;
        }).join('') : '<p class="code-hint" style="margin:0">No spending recorded this month yet.</p>'}
      </div>

      ${debtRows.length ? `<div class="ins-section">
        <div class="ins-section-hdr">Debt payoff</div>
        ${debtRows.map(d => `<div class="ins-cat">
          <div class="ins-cat-top"><span>${d.name}</span><span>${fmt(d.owed)} left${d.start > 0 ? ` · ${d.pct.toFixed(0)}% paid` : ''}</span></div>
          <div class="ins-bar-bg"><div class="ins-bar-fill" style="width:${d.pct.toFixed(1)}%;background:var(--success)"></div></div>
        </div>`).join('')}
      </div>` : ''}

      <div class="ins-section" id="range-summary-card">
        <button type="button" class="ins-collapse-hdr" id="range-toggle" aria-expanded="${_insRangeOpen ? 'true' : 'false'}">
          <span class="ins-section-hdr" style="border:none;padding:0;margin:0">Custom range summary</span>
          <span class="avg-adjust-action">${_insRangeOpen ? 'Hide' : 'Open'}<span class="avg-adjust-caret">${_insRangeOpen ? '▴' : '▾'}</span></span>
        </button>
        ${_insRangeOpen ? `
        <p class="code-hint" style="margin:10px 0 10px">Pick a start and end date to total your spending by category.</p>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:10px">
          <div>
            <label class="form-label" for="range-start" style="font-size:.7rem">From</label>
            <input type="date" id="range-start" class="form-input" value="${curM}-01" max="${today()}">
          </div>
          <div>
            <label class="form-label" for="range-end" style="font-size:.7rem">To</label>
            <input type="date" id="range-end" class="form-input" value="${today()}" max="${today()}">
          </div>
        </div>
        <button class="btn-primary" id="range-run-btn" style="width:100%">Run summary</button>
        <div id="range-summary-results">${_rangeSummaryHTML(curM + '-01', today())}</div>` : ''}
      </div>

      <div class="ins-actions">
        <button class="btn-primary" id="insights-goto-report" style="width:100%">📊 Monthly cashflow report ›</button>
        <button class="btn-secondary" id="insights-goto-ledger" style="width:100%">View full ledger ›</button>
      </div>
    </div>`;
}

function attachInsights() {
  document.getElementById('ins-calendar')?.addEventListener('click',()=>showMoneyMonth(localMonthKey()));
  document.getElementById('ins-recap')?.addEventListener('click',()=>showMoneyMonth(localMonthKey(),true));
  attachFinancialReview();
  if (_insightsChart) { _insightsChart.destroy(); _insightsChart = null; }
  const el = document.getElementById('insights-trend');
  if (el) _withChart(() => {
    if (!document.body.contains(el)) return;
    if (!el.getContext || !el.getContext('2d')) return;  // canvas can't yield a 2D context yet
    Chart.getChart(el)?.destroy();   // clear any chart left on this canvas before reusing it
    const cs     = getComputedStyle(document.documentElement);
    const accent = (cs.getPropertyValue('--accent') || '#4ecb8d').trim();
    const muted  = (cs.getPropertyValue('--muted')  || '#999').trim();
    _insightsChart = new Chart(el, {
      type: 'bar',
      data: { labels: _insTrend.labels, datasets: [{ data: _insTrend.data, backgroundColor: accent, borderRadius: 6, maxBarThickness: 38 }] },
      options: {
        responsive: true, maintainAspectRatio: false,
        plugins: { legend: { display: false }, tooltip: { callbacks: { label: c => fmt(c.parsed.y) } } },
        scales: {
          x: { ticks: { color: muted }, grid: { display: false } },
          y: { ticks: { color: muted, callback: v => '$' + v }, grid: { color: 'rgba(128,128,128,.12)' }, beginAtZero: true },
        },
      },
    });
  });
  document.getElementById('insights-goto-ledger')?.addEventListener('click', () => showTab('ledger'));
  document.getElementById('insights-goto-report')?.addEventListener('click', () => showTab('report'));

  // Custom range summary: expand/collapse
  document.getElementById('range-toggle')?.addEventListener('click', () => {
    _insRangeOpen = !_insRangeOpen;
    haptic([6]);
    rerenderKeepScroll();
  });

  // Average-spending: expand/collapse the exclusion panel
  document.getElementById('avg-adjust-toggle')?.addEventListener('click', () => {
    _avgExcludeOpen = !_avgExcludeOpen;
    haptic([6]);
    rerenderKeepScroll();
  });
  // Average-spending exclusion chips (Bills + per-category)
  document.querySelectorAll('.avg-cat-toggle').forEach(chip => {
    chip.addEventListener('click', () => {
      if (chip.dataset.avgbills) toggleAvgExcludeBills();
      else toggleAvgExcludedCat(chip.dataset.cat);
      haptic([6]);
      rerenderKeepScroll();
    });
  });

  // Custom date-range category summary
  const runRange = () => {
    const start = document.getElementById('range-start')?.value;
    const end   = document.getElementById('range-end')?.value;
    const out   = document.getElementById('range-summary-results');
    if (!out) return;
    if (!start || !end) { out.innerHTML = '<p class="code-hint" style="margin:6px 0 0">Pick both a start and end date.</p>'; return; }
    out.innerHTML = _rangeSummaryHTML(start, end);
    haptic([6]);
  };
  document.getElementById('range-run-btn')?.addEventListener('click', runRange);
}

// ── full spending breakdown page ─────────────────────────────────────────────
// The dashboard only previews the top 8 categories; this page lists every
// category for the current month and lets the user pick which ones to hide
// from that dashboard preview (tap a chip to toggle). Hidden categories still
// appear here (dimmed, tagged) — they're only suppressed on the dashboard.
function renderBreakdown() {
  const mk = localMonthKey();
  const { bycat } = monthTotals(mk);
  const all = Object.entries(bycat).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1])
    .map(([name, amt]) => ({ name, amt, color: catColor(name, '#9896a4') }));
  const total = all.reduce((s, c) => s + c.amt, 0);
  const max   = Math.max(...all.map(c => c.amt), 1);
  const hiddenCount = all.filter(c => isCatHidden(c.name)).length;
  const toggles = _catToggleChipsHTML(all);
  const rows = all.length ? all.map(c => {
    const hidden = isCatHidden(c.name);
    return `<div class="ins-cat${hidden ? ' brk-hidden' : ''}">
      <div class="ins-cat-top">
        <span><span class="cat-dot" style="background:${c.color}"></span>${_escHtml(c.name)}${hidden ? ' <span class="brk-hidden-tag">hidden</span>' : ''}</span>
        <span>${fmt(c.amt)} <span style="color:var(--muted);font-size:.7rem">${(c.amt / total * 100).toFixed(0)}%</span></span>
      </div>
      <div class="ins-bar-bg"><div class="ins-bar-fill" style="width:${(c.amt / max * 100).toFixed(1)}%;background:${c.color}"></div></div>
    </div>`;
  }).join('') : '<p class="code-hint" style="margin:6px 0 0">No spending recorded this month yet.</p>';
  return `
    <div class="page">
      <h1 class="page-title">Spending Breakdown</h1>
      <p class="page-sub">${monthKeyLabel(mk)}</p>
      <div class="form-card">
        <div class="ins-row ins-row-net" style="margin:0 0 4px"><span>Total spent</span><span style="color:var(--danger);font-weight:700">${fmt(total)}</span></div>
        ${all.length ? `<p class="code-hint" style="margin:0 0 10px">Tap a category to hide it from the dashboard preview (top 8 shown there).${hiddenCount ? ` <strong>${hiddenCount} hidden.</strong>` : ''}</p>
        ${toggles}` : ''}
        ${rows}
      </div>
      <button class="btn-secondary" id="breakdown-back" style="width:100%">‹ Back to dashboard</button>
    </div>`;
}

function attachBreakdown() {
  document.getElementById('breakdown-back')?.addEventListener('click', () => showTab('dashboard'));
  document.querySelectorAll('.cat-toggle').forEach(chip => {
    chip.addEventListener('click', () => { toggleHiddenCat(chip.dataset.cat); haptic([6]); render(); });
  });
}

// ── monthly summary report ───────────────────────────────────────────────────
// A generate-and-tweak spending report for one month: income, spending, net
// (what you keep / could save), and a per-category list where you can
// include/exclude categories to see the effect on the total and savings.
let _reportMonth = null;          // YYYY-MM being reported (defaults to last month)
let _reportExcluded = new Set();  // category names excluded from this report's totals

function renderReport() {
  if (!_reportMonth) _reportMonth = shiftMonthKey(curMonthKey(), -1);   // default: last month
  const m = _reportMonth;
  const isCur  = m === curMonthKey();
  const isLast = m === shiftMonthKey(curMonthKey(), -1);
  const { cats, income } = rangeCategoryTotals(m + '-01', isCur ? today() : _monthEndDate(m));
  const included = cats.filter(c => !_reportExcluded.has(c.name));
  const excluded = cats.filter(c => _reportExcluded.has(c.name));
  const spent = included.reduce((s, c) => s + c.amt, 0);
  const excludedTotal = excluded.reduce((s, c) => s + c.amt, 0);
  const txns = included.reduce((s, c) => s + c.count, 0);
  const net  = income - spent;
  const rate = income > 0 ? (net / income * 100) : 0;
  const max  = Math.max(...cats.map(c => c.amt), 1);
  const rateColor = rate >= 20 ? 'var(--success)' : rate >= 0 ? 'var(--warn)' : 'var(--danger)';

  const catRows = cats.length ? cats.map(c => {
    const off = _reportExcluded.has(c.name);
    const pct = (!off && spent > 0) ? `<span class="report-cat-pct">${(c.amt / spent * 100).toFixed(0)}%</span>` : '';
    return `<label class="report-cat${off ? ' report-cat-off' : ''}">
      <input type="checkbox" class="report-cat-cb" data-cat="${_escHtml(c.name)}"${off ? '' : ' checked'}>
      <span class="cat-dot" style="background:${c.color}"></span>
      <span class="report-cat-name">${_escHtml(c.name)}</span>
      <span class="report-cat-meta">${c.count}×</span>
      <span class="report-cat-amt">${fmt(c.amt)} ${pct}</span>
    </label>
    <div class="ins-bar-bg report-cat-bar"><div class="ins-bar-fill" style="width:${(c.amt / max * 100).toFixed(1)}%;background:${c.color};${off ? 'opacity:.35' : ''}"></div></div>`;
  }).join('') : `<p class="code-hint" style="margin:6px 0 0">No spending recorded in ${monthKeyLabel(m)}.</p>`;

  return `
    <div class="page">
      <h1 class="page-title">Monthly Report</h1>
      <p class="page-sub">${_escHtml(_currentAcct()?.name || 'Account')} · recorded spending &amp; scenarios</p>
      ${financialReviewHtml(m)}

      <div class="bills-month-nav">
        <button class="bills-month-arrow" id="report-prev" aria-label="Previous month">‹</button>
        <div class="bills-month-label">${monthKeyLabel(m)}${!isLast ? ' <button class="bills-month-today" id="report-lastmonth">Last month</button>' : ''}</div>
        <button class="bills-month-arrow" id="report-next" aria-label="Next month"${isCur ? ' disabled style="opacity:.35"' : ''}>›</button>
      </div>

      <div class="cards-grid summary-cards" style="margin-bottom:14px">
        <div class="card">
          <div class="card-title">SPENT</div>
          <div class="card-value" style="color:var(--danger)">${fmt(spent)}</div>
          <div class="card-sub">${txns} transaction${txns === 1 ? '' : 's'} · ${included.length} categor${included.length === 1 ? 'y' : 'ies'}</div>
        </div>
        <div class="card">
          <div class="card-title">${excluded.length ? 'SCENARIO SURPLUS' : 'RECORDED SURPLUS'}</div>
          <div class="card-value" style="color:${net >= 0 ? 'var(--success)' : 'var(--danger)'}">${fmt(net)}</div>
          <div class="card-sub">${income > 0 ? `${rate.toFixed(0)}% of recorded income` : 'no income logged'}</div>
        </div>
      </div>

      <p class="code-hint">${excluded.length ? 'Scenario only: excluded categories remain in your ledger.' : 'Surplus is recorded income minus spending, not a savings deposit.'} ${isCur ? 'This month is through today.' : 'This is a complete month.'}</p>
      <div class="form-card">
        <div class="ins-row"><span>Income</span><span style="color:var(--success);font-weight:700">${fmt(income)}</span></div>
        <div class="ins-row"><span>Spending${excluded.length ? ' (included)' : ''}</span><span style="color:var(--danger);font-weight:700">${fmt(spent)}</span></div>
        <div class="ins-row ins-row-net"><span>${excluded.length ? 'Hypothetical surplus' : 'Income minus spending'}</span><span style="color:${net >= 0 ? 'var(--success)' : 'var(--danger)'};font-weight:800">${fmt(net)}</span></div>
        ${excluded.length ? `<p class="code-hint" style="margin:8px 0 0">Excluding ${excluded.length} categor${excluded.length === 1 ? 'y' : 'ies'} (${fmt(excludedTotal)}). ${net >= 0 ? `Scenario removes ${fmt(excludedTotal)} of recorded spending.` : ''} <button class="report-reset-btn" id="report-reset">Include all</button></p>` : ''}
      </div>

      <div class="form-card">
        <h2 class="section-title" style="margin:0 0 4px">Categories</h2>
        <p class="code-hint" style="margin:0 0 10px">Untick a category to exclude it from the totals above — see what you'd save without it.</p>
        ${catRows}
      </div>

      <button class="btn-secondary" id="report-back" style="width:100%">‹ Back to Insights</button>
    </div>`;
}

function attachReport() {
  attachFinancialReview();
  document.getElementById('report-back')?.addEventListener('click', () => showTab('insights'));
  document.getElementById('report-prev')?.addEventListener('click', () => { _reportMonth = shiftMonthKey(_reportMonth, -1); render(); });
  document.getElementById('report-next')?.addEventListener('click', () => {
    if (_reportMonth >= curMonthKey()) return;   // don't go into the future
    _reportMonth = shiftMonthKey(_reportMonth, +1); render();
  });
  document.getElementById('report-lastmonth')?.addEventListener('click', () => { _reportMonth = shiftMonthKey(curMonthKey(), -1); render(); });
  document.getElementById('report-reset')?.addEventListener('click', () => { _reportExcluded.clear(); render(); });
  document.querySelectorAll('.report-cat-cb').forEach(cb => {
    cb.addEventListener('change', () => {
      const cat = cb.dataset.cat;
      if (cb.checked) _reportExcluded.delete(cat); else _reportExcluded.add(cat);
      haptic([6]);
      render();
    });
  });
}

// ── goals ──────────────────────────────────────────────────────────────────
function renderGoals() {
  const health = calcHealthScore();
  const hBar = (score, max, label, desc) => {
    const pct = Math.round((score / max) * 100);
    const barColor = pct >= 80 ? 'var(--success)' : pct >= 50 ? 'var(--warn)' : 'var(--danger)';
    return `
      <div class="health-bar-row">
        <div style="display:flex;justify-content:space-between;align-items:baseline;margin-bottom:3px">
          <span class="health-bar-label">${label}</span>
          <span class="health-bar-score">${score}/${max}</span>
        </div>
        <div class="breakdown-bar-bg"><div class="breakdown-bar-fill" style="width:${pct}%;background:${barColor}"></div></div>
        ${desc ? `<p class="health-metric-detail">${desc}</p>` : ''}
      </div>`;
  };

  const goalsHtml = state.goals.length ? state.goals.map((g, i) => {
    const pct      = goalTargetAmount(g) > 0 ? Math.min(goalSavedAmount(g) / goalTargetAmount(g) * 100, 100) : 0;
    const barColor = pct >= 100 ? 'var(--success)' : pct >= 60 ? 'var(--accent)' : 'var(--accent2)';
    return `
      <div class="goal-card">
        <div class="goal-header">
          <span class="goal-name">${_escHtml(g.name)}</span>
          <details class="row-actions"><summary aria-label="Actions for ${_escHtml(g.name)}">⋯</summary><div><button type="button" class="btn-xs btn-danger goal-delete-btn" data-idx="${i}" aria-label="Delete ${_escHtml(g.name)}">Delete goal</button></div></details>
        </div>
        <div class="goal-amounts">${fmt(goalSavedAmount(g))} <span class="goal-of">of</span> ${fmt(goalTargetAmount(g))}</div>
        <div class="breakdown-bar-bg" style="margin:8px 0">
          <div class="breakdown-bar-fill" style="width:${pct.toFixed(1)}%;background:${barColor}"></div>
        </div>
        <div class="goal-pct">${pct.toFixed(0)}% complete${pct >= 100 ? ' 🎉' : ''}</div>
        <p class="code-hint">Track money you’ve already saved.</p>
        <div class="goal-add-row">
          <label class="sr-only" for="goal-progress-${i}">Saved amount to add to ${_escHtml(g.name)}</label><input id="goal-progress-${i}" type="number" class="form-input goal-add-input" placeholder="Amount to add" step="0.01" min="0" inputmode="decimal" style="flex:1;padding:8px 10px;font-size:13px">
          <button class="btn-sm goal-add-btn" data-idx="${i}">Record</button>
        </div>
      </div>`;
  }).join('') : emptyState('No savings goals yet', 'Choose Add goal to start tracking');

  return `
    <div class="page">
      <div class="goals-heading"><h1 class="page-title">Goals</h1><button type="button" class="btn-secondary" id="goal-create-open">Add goal</button></div>
      <p class="page-sub">Track what you’ve saved and what you’re working toward</p>
      <h2 class="section-title">Savings Goals</h2>
      ${state.goals.length ? (() => {
        const saved  = state.goals.reduce((s, g) => s + (goalSavedAmount(g) || 0), 0);
        const target = state.goals.reduce((s, g) => s + (goalTargetAmount(g)  || 0), 0);
        const pct    = target > 0 ? Math.min(saved / target * 100, 100) : 0;
        return `<div class="goals-total-card">
          <div class="goals-total-row"><span>Total saved</span><span style="color:var(--success);font-weight:700">${fmt(saved)}</span></div>
          <div class="goals-total-row"><span>Total target</span><span style="font-weight:700">${fmt(target)}</span></div>
          <div class="breakdown-bar-bg" style="margin-top:6px"><div class="breakdown-bar-fill" style="width:${pct.toFixed(1)}%;background:var(--accent)"></div></div>
          <div style="font-size:.72rem;color:var(--muted);margin-top:4px">${pct.toFixed(0)}% of all goals · ${fmt(Math.max(0, target - saved))} to go</div>
        </div>`;
      })() : ''}
      <div class="goals-list">${goalsHtml}</div>
      <details class="goals-create" id="goal-create"${state.goals.length ? '' : ' open'}><summary>Add a savings goal</summary>
      <div class="form-card" style="margin-top:16px">
        <h2 class="section-title" style="margin:0 0 8px">Add Savings Goal</h2>
        <div class="form-row">
          <label class="form-label" for="goal-name">Goal name</label>
          <input type="text" id="goal-name" class="form-input" placeholder="e.g. Emergency Fund">
        </div>
        <div class="form-row">
          <label class="form-label" for="goal-target">Target amount ($)</label>
          <input type="number" id="goal-target" class="form-input" placeholder="5000.00" step="0.01" min="0" inputmode="decimal">
        </div>
        <div id="goal-status" class="form-status"></div>
        <button id="goal-add-btn" class="btn-primary">Add Goal</button>
      </div>
      </details>
      <details class="goals-health"><summary>Financial health · ${health.total}/100</summary>
      <div class="health-card" style="border-color:${health.color}">
        <div class="health-header">
          <div>
            <div class="health-title">FINANCIAL HEALTH</div>
            <div class="health-sub">this month's snapshot</div>
          </div>
          <div class="health-score-block">
            <div class="health-score" style="color:${health.color}">${health.total}</div>
            <div class="health-grade" style="color:${health.color}">${health.grade}</div>
          </div>
        </div>
        <p class="code-hint">Based on recorded income, spending, and bills already due. Surplus is not a savings deposit.</p>
        <div class="health-bars">
          ${hBar(health.savingsScore, 50, 'Recorded Surplus',    health.savingsLabel)}
          ${hBar(health.balanceScore, 25, 'Balance Buffer',  health.balanceLabel)}
          ${hBar(health.billScore,    25, 'Bills',           health.billLabel)}
        </div>
        <button type="button" id="health-review-bills" class="btn-secondary">Review bill status</button>
      </div>
      </details>
    </div>`;
}

function attachGoals() {
  document.getElementById('goal-create-open')?.addEventListener('click', () => {
    const section = document.getElementById('goal-create'); section.open = true;
    document.getElementById('goal-name').focus();
  });
  document.getElementById('health-review-bills')?.addEventListener('click', () => showTab('bills'));
  document.getElementById('goal-add-btn')?.addEventListener('click', async () => {
    const name   = document.getElementById('goal-name').value.trim();
    const target = parseFloat(document.getElementById('goal-target').value);
    if (!name) { showStatus('goal-status', 'Enter a goal name.', 'error'); return; }
    if (isNaN(target) || target <= 0) { showStatus('goal-status', 'Enter a valid target.', 'error'); return; }
    state.goals.push({ id: Date.now(), name, target, current: 0 });
    await api.saveGoals(state.goals);
    render();
  });

  document.querySelectorAll('.goal-add-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
      const i      = parseInt(btn.dataset.idx);
      const input  = btn.closest('.goal-add-row').querySelector('.goal-add-input');
      const amount = parseFloat(input.value);
      if (isNaN(amount) || amount <= 0) return;
      state.goals[i].current = goalSavedAmount(state.goals[i]) + amount;
      await api.saveGoals(state.goals);
      render();
    });
  });

  document.querySelectorAll('.goal-delete-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const i = parseInt(btn.dataset.idx);
      showConfirmModal({
        title: 'Delete Goal', danger: true,
        message: `Delete "${state.goals[i].name}"? This cannot be undone.`,
        confirmText: 'Delete',
        onConfirm: async () => { state.goals.splice(i, 1); await api.saveGoals(state.goals); render(); },
      });
    });
  });
}

// The auto-backup card. Deliberately at the top of Import / Export: it's the thing
// that would have prevented the data loss, and it's set up once and then forgotten.
function autoBackupCardHtml() {
  const s = loadSettings();
  if (!autoBackupSupported()) {
    return `<div class="form-card">
      <h2 class="section-title" style="margin-bottom:6px">${ICONS.download} Daily auto-backup</h2>
      <p class="code-hint">This browser can't write to a file on its own, so auto-backup isn't
        available here. It works in Edge and Chrome on a computer. On this device, use
        <strong>Download backup (JSON)</strong> above now and then.</p>
    </div>`;
  }
  const on   = !!s.autoBackup;
  const when = s.lastAutoBackup === today() ? 'today'
             : s.lastAutoBackup ? s.lastAutoBackup : 'not yet';
  return `<div class="form-card" id="autobackup-card">
    <h2 class="section-title" style="margin-bottom:6px">${ICONS.download} Daily auto-backup</h2>
    ${on ? `
      <p class="code-hint" style="margin-bottom:4px">Saving to
        <strong>${_escHtml(s.autoBackupName || 'your chosen file')}</strong>, once a day when you
        open the app. The same file is replaced each time, so it never piles up.</p>
      <p class="code-hint" style="margin-bottom:12px">Last saved: <strong>${_escHtml(when)}</strong></p>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button id="autobk-now" class="btn-xs btn-accent">Save now</button>
        <button id="autobk-change" class="btn-xs">Change file…</button>
        <button id="autobk-off" class="btn-xs btn-danger">Turn off</button>
      </div>
    ` : `
      <p class="code-hint" style="margin-bottom:12px">Keeps a copy of everything in a file on this
        computer, updated once a day. Pick the file once — after that it's replaced in place, so
        you get one backup rather than a folder full of them. Restore points inside the app live
        in browser storage and are lost if you clear it; this is not.</p>
      <button id="autobk-setup" class="btn-primary">${ICONS.download} Choose backup file…</button>
    `}
    <p class="code-hint" id="autobk-status" style="margin-top:10px;margin-bottom:0"></p>
  </div>`;
}

// ── import ─────────────────────────────────────────────────────────────────
let _dataToolsView = 'backup';

function renderImport() {
  return `
    <div class="page data-page">
      <h1 class="page-title">Data &amp; backups</h1>
      <p class="page-sub">Protect your data or work with spreadsheets</p>
      <div class="data-tabs" role="group" aria-label="Data tools">
        <button type="button" id="data-backup-tab" aria-pressed="${_dataToolsView === 'backup'}">Backup &amp; Recovery</button>
        <button type="button" id="data-spreadsheets-tab" aria-pressed="${_dataToolsView === 'spreadsheets'}">Spreadsheets</button>
      </div>
      <section id="data-backup-panel"${_dataToolsView !== 'backup' ? ' hidden' : ''} aria-label="Backup and recovery">
        <div class="form-card" id="backup-section">
          <h2 class="section-title">Your backup file</h2>
          <p class="code-hint">A complete copy of all accounts, transactions, bills, plans, goals, and settings. Keep the file somewhere you can find it if browser data is cleared.</p>
          <button id="export-json-btn" class="btn-primary">${ICONS.download} Download backup (JSON)</button>
          ${backupStatusHtml()}
        </div>
        ${autoBackupCardHtml()}
        <div class="form-card">
          <h2 class="section-title">Restore a backup file</h2>
          <p class="code-hint">Preview the accounts and balances before replacing your current data. An undo point must be saved on this device before restore can proceed.</p>
          <div id="json-import-status" class="form-status" role="status"></div>
          <button type="button" id="choose-json-backup" class="btn-secondary">Preview backup file…</button>
          <input type="file" id="import-json-file" accept=".json" hidden>
        </div>
        ${_restorePointsHtml()}
      </section>
      <section id="data-spreadsheets-panel"${_dataToolsView !== 'spreadsheets' ? ' hidden' : ''} aria-label="Spreadsheet tools">
        <p class="code-hint">CSV files contain transactions. Use Backup &amp; Recovery for a complete app backup.</p>
      <div class="form-card">
        <h2 class="section-title" style="margin-bottom:6px">${ICONS.download} Export to Excel / CSV</h2>
        <p class="code-hint" style="margin-bottom:12px">Opens directly in Excel. Includes Date, Type, Category, Description, Amount, Signed Amount, Running Balance, Account, and Recurring columns.</p>
        <div style="display:flex;flex-direction:column;gap:8px">
          <button id="export-csv-btn" class="btn-primary">${ICONS.download} Export This Account (CSV)</button>
          <button id="export-csv-all-btn" class="btn-primary" style="background:var(--surface2);border:1px solid var(--border);color:var(--text)">${ICONS.download} Export All Accounts (CSV)</button>
        </div>
      </div>

      <div class="form-card">
        <h2 class="section-title" style="margin-bottom:6px">${ICONS.upload} Import from Excel / CSV</h2>
        <p class="code-hint">Accepts files saved from Excel as CSV. Required columns: <strong>Date</strong> and <strong>Amount</strong>. Optional: Type, Category, Description, Account.</p>
        <p class="code-hint" style="margin-top:6px">Date formats accepted: <code>2026-05-20</code>, <code>5/20/2026</code>, <code>05/20/26</code></p>
        <p class="code-hint" style="margin-top:4px">Also works with most bank export formats (Debit/Credit columns, accounting negatives, etc.)</p>
        <button id="export-template-btn" class="btn-xs" style="margin-top:8px;margin-bottom:2px">${ICONS.download} Download blank template</button>
        <div style="display:flex;gap:8px;margin-top:12px;margin-bottom:4px">
          <button id="import-mode-append" class="import-mode-btn import-mode-active" data-mode="append" style="flex:1">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:middle;margin-right:4px"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
            Append
          </button>
          <button id="import-mode-overwrite" class="import-mode-btn" data-mode="overwrite" style="flex:1">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:middle;margin-right:4px"><polyline points="1 4 1 10 7 10"/><path d="M3.51 15a9 9 0 1 0 .49-4"/></svg>
            Overwrite
          </button>
        </div>
        <p id="import-mode-hint" class="code-hint" style="margin-top:4px;margin-bottom:0">Adds new transactions on top of existing ones.</p>
        <div id="import-status" class="form-status" style="margin-top:8px"></div>
        <button type="button" id="choose-csv-file" class="btn-primary">Choose CSV or Excel File…</button>
        <input type="file" id="import-file" accept=".csv,.xlsx,.xls,.txt" hidden>
        <div id="import-preview" style="display:none;margin-top:12px;padding:12px;background:var(--surface2);border-radius:14px;border:1px solid var(--border)"></div>
      </div>

      </section>
    </div>`;
}

// Reason → friendly label for a restore point.
function _snapReasonLabel(r) {
  return ({
    'daily':             'Daily auto-save',
    'before-restore':    'Before restore',
    'before-bulk-delete':'Before bulk delete',
    'before-import':     'Before import',
  })[r] || 'Snapshot';
}
// Restore-points card: automatic on-device snapshots, newest first.
function _restorePointsHtml() {
  const snaps = loadSnapshots().slice().reverse();
  const rows = snaps.length
    ? snaps.map(s => {
        const d = new Date(s.ts);
        const when = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) + ' · ' +
                     d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
        return `<div class="restore-pt-row">
          <div class="restore-pt-info">
            <div class="restore-pt-when">${when}</div>
            <div class="restore-pt-meta">${_snapReasonLabel(s.reason)} · ${s.txnCount} txn${s.txnCount !== 1 ? 's' : ''}</div>
          </div>
          <button class="btn-xs restore-pt-btn" data-snap-ts="${s.ts}">Restore</button>
        </div>`;
      }).join('')
    : '<p class="code-hint" style="margin:0">No restore points yet — one is saved automatically each day you open the app, and before any bulk delete, import, or restore.</p>';
  return `<div class="form-card">
    <h2 class="section-title" style="margin-bottom:6px"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px;margin-right:5px"><path d="M3 3v5h5"/><path d="M3.05 13A9 9 0 1 0 6 5.3L3 8"/><path d="M12 7v5l3 3"/></svg>Restore points</h2>
    <p class="code-hint" style="margin-bottom:10px">Automatic on-device snapshots — undo a bulk delete, import, or restore. Keeps the last ${MAX_SNAPSHOTS}. Clearing browser data removes these; a backup file protects you separately.</p>
    <div id="restore-pt-status" class="form-status" style="margin-bottom:6px"></div>
    <div class="restore-pt-list">${rows}</div>
  </div>`;
}

// ── notes & reminders ─────────────────────────────────────────────────────
function _notesSort(notes) {
  const todayStr = today();
  return [...notes].sort((a, b) => {
    // done items always last
    if (a.done !== b.done) return a.done ? 1 : -1;
    // among undone: overdue first, then due today, then upcoming, then no date
    const aOver = a.dueDate && a.dueDate < todayStr;
    const bOver = b.dueDate && b.dueDate < todayStr;
    const aToday = a.dueDate === todayStr;
    const bToday = b.dueDate === todayStr;
    const aRank = a.done ? 4 : aOver ? 0 : aToday ? 1 : a.dueDate ? 2 : 3;
    const bRank = b.done ? 4 : bOver ? 0 : bToday ? 1 : b.dueDate ? 2 : 3;
    if (aRank !== bRank) return aRank - bRank;
    // within same rank sort by date ascending then by createdAt
    if (a.dueDate && b.dueDate) return a.dueDate.localeCompare(b.dueDate);
    return (a.createdAt || '').localeCompare(b.createdAt || '');
  });
}

function renderNotes() {
  const notes = loadNotes();
  const sorted = _notesSort(notes);
  const todayStr = today();

  const noteHtml = n => {
    const isOverdue  = !n.done && n.dueDate && n.dueDate < todayStr;
    const isDueToday = !n.done && n.dueDate === todayStr;
    const statusCls  = isOverdue ? 'note-card-overdue' : isDueToday ? 'note-card-today' : '';
    let dateLine = '';
    if (n.dueDate) {
      const d = new Date(n.dueDate + 'T00:00:00');
      const label = d.toLocaleDateString(undefined, { month:'short', day:'numeric', year:'numeric' });
      const tag = isOverdue ? '⚠ Overdue' : isDueToday ? '📅 Today' : '📅';
      dateLine = `<span class="note-date-tag ${isOverdue ? 'note-tag-overdue' : isDueToday ? 'note-tag-today' : 'note-tag-upcoming'}">${tag} ${label}</span>`;
    }
    return `<div class="note-card ${statusCls} ${n.done ? 'note-card-done' : ''}" data-id="${n.id}">
      <label class="note-check-wrap">
        <input type="checkbox" class="note-done-cb" data-id="${n.id}" ${n.done ? 'checked' : ''}>
        <span class="note-check-box"></span>
      </label>
      <div class="note-body">
        <span class="note-text">${n.text.replace(/</g,'&lt;').replace(/>/g,'&gt;')}</span>
        ${dateLine}
      </div>
      <button class="note-del-btn" data-id="${n.id}" aria-label="Delete note">✕</button>
    </div>`;
  };

  const listHtml = sorted.length
    ? sorted.map(noteHtml).join('')
    : emptyState('No notes yet', 'Add a reminder below');

  return `<div class="page">
    <h1 class="page-title">Notes &amp; Reminders</h1>
    <p class="page-sub">jot it down, set a date, get reminded</p>
    <div class="form-card">
      <h2 class="section-title" style="margin:0 0 10px">Add Note</h2>
      <div class="form-row">
        <label class="form-label">Note</label>
        <input type="text" id="note-text-input" class="form-input" placeholder="e.g. Owe Cole $40 for dinner" maxlength="200" autocomplete="off">
      </div>
      <div class="form-row">
        <label class="form-label">Reminder date <span style="color:var(--muted);font-weight:400">(optional)</span></label>
        <input type="date" id="note-date-input" class="form-input">
      </div>
      <div id="note-status" class="form-status"></div>
      <button id="note-add-btn" class="btn-primary">Add Note</button>
    </div>
    <h2 class="section-title" style="margin-top:20px">Your Notes</h2>
    <div class="notes-list" id="notes-list">${listHtml}</div>
  </div>`;
}

function attachNotes() {
  document.getElementById('note-add-btn')?.addEventListener('click', () => {
    const textEl = document.getElementById('note-text-input');
    const dateEl = document.getElementById('note-date-input');
    const status = document.getElementById('note-status');
    const text = textEl?.value.trim();
    if (!text) { if (status) { status.textContent = 'Note text is required.'; status.style.color = 'var(--danger)'; } return; }
    const notes = loadNotes();
    notes.push({ id: Date.now().toString(36) + Math.random().toString(36).slice(2,6), text, dueDate: dateEl?.value || null, done: false, createdAt: new Date().toISOString() });
    saveNotes(notes);
    if (textEl) textEl.value = '';
    if (dateEl) dateEl.value = '';
    if (status) { status.textContent = 'Note added!'; status.style.color = 'var(--success)'; setTimeout(() => { if (status) status.textContent = ''; }, 2000); }
    document.getElementById('notes-list').innerHTML = _notesSort(notes).map(n => {
      const todayStr = today();
      const isOverdue  = !n.done && n.dueDate && n.dueDate < todayStr;
      const isDueToday = !n.done && n.dueDate === todayStr;
      const statusCls  = isOverdue ? 'note-card-overdue' : isDueToday ? 'note-card-today' : '';
      let dateLine = '';
      if (n.dueDate) {
        const d = new Date(n.dueDate + 'T00:00:00');
        const label = d.toLocaleDateString(undefined, { month:'short', day:'numeric', year:'numeric' });
        const tag = isOverdue ? '⚠ Overdue' : isDueToday ? '📅 Today' : '📅';
        dateLine = `<span class="note-date-tag ${isOverdue ? 'note-tag-overdue' : isDueToday ? 'note-tag-today' : 'note-tag-upcoming'}">${tag} ${label}</span>`;
      }
      return `<div class="note-card ${statusCls} ${n.done ? 'note-card-done' : ''}" data-id="${n.id}">
        <label class="note-check-wrap">
          <input type="checkbox" class="note-done-cb" data-id="${n.id}" ${n.done ? 'checked' : ''}>
          <span class="note-check-box"></span>
        </label>
        <div class="note-body">
          <span class="note-text">${n.text.replace(/</g,'&lt;').replace(/>/g,'&gt;')}</span>
          ${dateLine}
        </div>
        <button class="note-del-btn" data-id="${n.id}" aria-label="Delete note">✕</button>
      </div>`;
    }).join('') || emptyState('No notes yet', 'Add a reminder below');
    updateNotesBadge();
    playSound('success');
  });

  document.getElementById('notes-list')?.addEventListener('change', e => {
    if (!e.target.classList.contains('note-done-cb')) return;
    const id = e.target.dataset.id;
    const notes = loadNotes();
    const n = notes.find(x => x.id === id);
    if (n) { n.done = e.target.checked; saveNotes(notes); }
    const card = e.target.closest('.note-card');
    if (card) {
      card.classList.toggle('note-card-done', e.target.checked);
      if (e.target.checked) { card.classList.remove('note-card-overdue','note-card-today'); }
    }
    updateNotesBadge();
  });

  document.getElementById('notes-list')?.addEventListener('click', e => {
    const btn = e.target.closest('.note-del-btn');
    if (!btn) return;
    const id = btn.dataset.id;
    const notes = loadNotes().filter(x => x.id !== id);
    saveNotes(notes);
    btn.closest('.note-card')?.remove();
    if (!document.querySelector('.note-card')) {
      document.getElementById('notes-list').innerHTML = emptyState('No notes yet', 'Add a reminder below');
    }
    updateNotesBadge();
  });
}

// ── notifications ──────────────────────────────────────────────────────────
async function requestNotifPermission() {
  if (!('Notification' in window)) return false;
  const p = await Notification.requestPermission();
  return p === 'granted';
}

async function checkBillNotifications() {
  if (!('Notification' in window)) return;
  const s = loadSettings();
  if (!s.notifications) return;
  if (Notification.permission !== 'granted') return;
  const todayStr = today();
  if (s.lastNotifDate === todayStr) return;
  const due = getUpcomingBills(3);
  if (!due.length) return;
  const reg = await navigator.serviceWorker?.ready.catch(() => null);
  due.forEach(b => {
    const d = billDaysUntil(b);
    const when = billDueLabel(d);
    const opts = { body: `${fmt(billOccurrenceAmount(b,localMonthKey()))} — ${when}`, icon: 'icon-192.png', badge: 'icon-192.png', tag: `bill-${b.id||b.name}` };
    if (reg) reg.showNotification(`📑 ${b.name}`, opts);
    else new Notification(`📑 ${b.name}`, opts);
  });
  s.lastNotifDate = todayStr;
  saveSettings(s);
}

// ── retirement hub ─────────────────────────────────────────────────────────
function renderRetirement() {
  const accts  = activeAccounts().filter(a => RETIRE_TYPES.includes(a.type));
  const curYear = new Date().getFullYear();

  if (!accts.length) {
    return `<div class="dawg-page" style="display:flex;align-items:center;justify-content:center;min-height:70vh">
      <div class="ret-empty">
        <div class="ret-empty-icon">
          <svg width="56" height="56" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 6 13.5 15.5 8.5 10.5 1 18"/><polyline points="17 6 23 6 23 12"/></svg>
        </div>
        <div class="ret-empty-title">No Active Retirement Accounts</div>
        <div class="ret-empty-sub">Add a Roth IRA, Traditional IRA, 401(k), or HSA in Manage Accounts to start tracking your future.</div>
        <button class="ret-empty-btn" id="ret-go-accounts">Manage Accounts</button>
      </div>
    </div>`;
  }

  const totalBalance = accts.reduce((s, a) => s + _retireBalance(a.id), 0);
  const RETIRE_COLORS = { roth_ira:'#7c6fff', traditional_ira:'#5b8de8', '401k':'#32d74b', hsa:'#2dd4bf' };

  const accountCards = accts.map(a => {
    const bal   = _retireBalance(a.id);
    const ytd   = _ytdContributions(a.id);
    const lim   = RETIRE_LIMITS[a.type] || { base: 6000, label: a.type };
    const age   = a.birthYear ? curYear - parseInt(a.birthYear) : null;
    const annualLimit = (age && age >= (lim.catchupAge || 50) && lim.catchup) ? lim.catchup : lim.base;
    const pct   = annualLimit > 0 ? Math.min(ytd / annualLimit * 100, 100) : 0;
    const bar   = _boostBar(pct);
    const isOver   = ytd > annualLimit;
    const remaining = Math.max(0, annualLimit - ytd);
    const color     = RETIRE_COLORS[a.type] || 'var(--accent)';
    const typeName  = lim.label;
    return `
      <div class="ret-acct-card">
        <div class="ret-acct-header">
          <div>
            <div class="ret-acct-name">${_escHtml(a.name)}</div>
            <div class="ret-acct-badge" style="background:${color}22;color:${color}">${typeName}</div>
          </div>
          <div class="ret-acct-bal">${fmt(bal)}</div>
        </div>
        <div class="ret-contrib-wrap">
          <div class="ret-contrib-row">
            <span class="ret-contrib-lbl">${curYear} Contributions</span>
            <span class="ret-contrib-val${isOver ? ' ret-over' : ''}">${fmt(ytd)} / ${fmt(annualLimit)}</span>
          </div>
          <div class="ret-bar-wrap"><div class="ret-bar" style="width:${bar}%;background:${isOver ? 'var(--danger)' : color}"></div></div>
          <div class="ret-contrib-remain">${isOver
            ? '<span style="color:var(--danger);font-weight:700">Over limit — consult a tax advisor</span>'
            : fmt(remaining) + ' remaining this year'}</div>
        </div>
        <button class="ret-add-btn" data-id="${a.id}">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:middle;margin-right:5px"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="16"/><line x1="8" y1="12" x2="16" y2="12"/></svg>Add Contribution
        </button>
      </div>`;
  }).join('');

  // Default projector values: prefer first acct's stored settings
  const firstAcct    = accts[0];
  const bYear        = firstAcct?.birthYear ? parseInt(firstAcct.birthYear) : null;
  const defaultAge   = bYear ? Math.max(18, Math.min(79, curYear - bYear)) : 35;
  const defaultReturn = firstAcct?.expectedReturn != null ? firstAcct.expectedReturn : 7;

  const projOptions = accts.map(a =>
    `<option value="${a.id}" data-bal="${_retireBalance(a.id)}">${_escHtml(a.name)} (${RETIRE_LIMITS[a.type]?.label || a.type})</option>`
  ).join('');

  return `<div class="dawg-page ret-page">
    <div class="ret-hero">
      <div class="ret-hero-glow"></div>
      <div class="ret-hero-lbl">Total Retirement</div>
      <div class="ret-hero-total">${fmt(totalBalance)}</div>
      <div class="ret-hero-sub">${accts.length} account${accts.length !== 1 ? 's' : ''} · ${curYear}</div>
    </div>

    <div class="ret-section-hdr">Accounts</div>
    ${accountCards}

    <div class="ret-proj-card">
      <div class="ret-proj-title">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 6 13.5 15.5 8.5 10.5 1 18"/><polyline points="17 6 23 6 23 12"/></svg>
        Growth Projector
      </div>
      <div class="ret-proj-form">
        <div class="ret-proj-field">
          <label class="ret-proj-lbl">Account</label>
          <select id="ret-proj-acct" class="ret-proj-select">${projOptions}</select>
        </div>
        <div class="ret-proj-row2">
          <div class="ret-proj-field">
            <label class="ret-proj-lbl">Monthly Contribution</label>
            <div class="ret-proj-input-wrap"><span class="ret-proj-prefix">$</span><input type="number" id="ret-proj-contrib" class="ret-proj-input ret-proj-pfx" value="500" min="0" step="10" inputmode="decimal"></div>
          </div>
          <div class="ret-proj-field">
            <label class="ret-proj-lbl">Annual Return</label>
            <div class="ret-proj-input-wrap"><input type="number" id="ret-proj-return" class="ret-proj-input ret-proj-sfx" value="${defaultReturn}" min="0" max="20" step="0.5" inputmode="decimal"><span class="ret-proj-suffix">%</span></div>
          </div>
        </div>
        <div class="ret-proj-row2">
          <div class="ret-proj-field">
            <label class="ret-proj-lbl">Current Age</label>
            <input type="number" id="ret-proj-age" class="ret-proj-input" value="${defaultAge}" min="18" max="80" step="1" inputmode="numeric">
          </div>
          <div class="ret-proj-field">
            <label class="ret-proj-lbl">Retire At Age</label>
            <input type="number" id="ret-proj-retire-age" class="ret-proj-input" value="65" min="40" max="90" step="1" inputmode="numeric">
          </div>
        </div>
      </div>
      <div id="ret-proj-result" class="ret-proj-result"></div>
    </div>
  </div>`;
}

function attachRetirement() {
  // Empty state — go to Manage Accounts
  document.getElementById('ret-go-accounts')?.addEventListener('click', () => {
    currentTab = 'accounts';
    render();
    document.querySelectorAll('.nav-btn').forEach(b => b.classList.toggle('active', b.dataset.tab === 'accounts'));
  });

  // Add Contribution buttons — open dedicated contribution modal
  document.querySelectorAll('.ret-add-btn').forEach(btn => {
    btn.addEventListener('click', () => showAddContribModal(btn.dataset.id));
  });

  // Growth Projector
  const elAcct    = document.getElementById('ret-proj-acct');
  const elContrib = document.getElementById('ret-proj-contrib');
  const elReturn  = document.getElementById('ret-proj-return');
  const elAge     = document.getElementById('ret-proj-age');
  const elRetAge  = document.getElementById('ret-proj-retire-age');
  if (!elAcct) return;

  function _calcFV(pv, pmt, annualRatePct, years) {
    const r = annualRatePct / 100 / 12;
    const n = Math.max(0, Math.round(years * 12));
    if (n === 0) return pv;
    if (r === 0) return pv + pmt * n;
    return pv * Math.pow(1 + r, n) + pmt * ((Math.pow(1 + r, n) - 1) / r);
  }

  function recalcProjector() {
    const opt  = elAcct.options[elAcct.selectedIndex];
    const pv   = opt ? parseFloat(opt.dataset.bal) || 0 : 0;
    const pmt  = Math.max(0, parseFloat(elContrib?.value) || 0);
    const rate = Math.max(0, parseFloat(elReturn?.value)  || 7);
    const curAge = parseInt(elAge?.value)    || 35;
    const retAge = parseInt(elRetAge?.value) || 65;
    const years  = Math.max(0, retAge - curAge);
    const fv     = _calcFV(pv, pmt, rate, years);
    const totalContribs = pmt * years * 12;
    const growth = Math.max(0, fv - pv - totalContribs);

    // 5-year milestones (skip final year — already shown as total)
    const milestones = [];
    for (let y = 5; y < years; y += 5) {
      milestones.push({ age: curAge + y, bal: _calcFV(pv, pmt, rate, y) });
    }

    const resultEl = document.getElementById('ret-proj-result');
    if (!resultEl) return;
    resultEl.innerHTML = `
      <div class="ret-proj-total">${fmt(fv)}</div>
      <div class="ret-proj-sub">Projected at age ${retAge} · ${years} year${years !== 1 ? 's' : ''}</div>
      <div class="ret-proj-bk">
        <div class="ret-proj-bk-item">
          <div class="ret-proj-bk-val">${fmt(pv)}</div>
          <div class="ret-proj-bk-lbl">Starting</div>
        </div>
        <div class="ret-proj-bk-item">
          <div class="ret-proj-bk-val">${fmt(totalContribs)}</div>
          <div class="ret-proj-bk-lbl">Contributions</div>
        </div>
        <div class="ret-proj-bk-item">
          <div class="ret-proj-bk-val" style="color:var(--success)">${fmt(growth)}</div>
          <div class="ret-proj-bk-lbl">Growth</div>
        </div>
      </div>
      ${milestones.length ? `<div class="ret-proj-milestones">
        ${milestones.map(m => `<div class="ret-proj-ms"><span class="ret-proj-ms-age">Age ${m.age}</span><span class="ret-proj-ms-bal">${fmt(m.bal)}</span></div>`).join('')}
      </div>` : ''}`;
  }

  [elAcct, elContrib, elReturn, elAge, elRetAge].forEach(el => {
    el?.addEventListener('input',  recalcProjector);
    el?.addEventListener('change', recalcProjector);
  });
  recalcProjector();
}

// ── DAWG Wrapped — a Spotify-Wrapped-style recap of the year ─────────────────
function renderWrapped() {
  const year = String(new Date().getFullYear());
  const _real = t => t.category !== 'Transfer' && t.category !== 'Payment' && !t._xfer;
  let txns = state.transactions.filter(t => (t.date || '').startsWith(year) && _real(t));
  let periodLabel = year;
  if (txns.length < 1) { txns = state.transactions.filter(_real); periodLabel = 'All Time'; }

  if (!txns.length) {
    return `<div class="page wrapped-page">
      <div class="wrap-hero"><div class="wrap-hero-title">WRAPPED</div></div>
      ${emptyState('Nothing to wrap yet', 'Log some transactions and come back')}
    </div>`;
  }

  let income = 0, expense = 0, expenseCount = 0, biggest = null;
  const byCat = {}, byMonth = {};
  for (const t of txns) {
    if (t.type === 'income') income += t.amount;
    else if (t.type === 'expense') {
      expense += t.amount; expenseCount++;
      byCat[t.category] = (byCat[t.category] || 0) + t.amount;
      const mk = (t.date || '').slice(0, 7);
      byMonth[mk] = (byMonth[mk] || 0) + t.amount;
      if (!biggest || t.amount > biggest.amount) biggest = t;
    }
  }
  const net         = income - expense;
  const savingsRate = income > 0 ? Math.round((income - expense) / income * 100) : 0;
  const topCat      = Object.entries(byCat).sort((a, b) => b[1] - a[1])[0];
  const topMonth    = Object.entries(byMonth).sort((a, b) => b[1] - a[1])[0];
  const monthName   = topMonth ? new Date(topMonth[0] + '-01T00:00:00').toLocaleDateString('en-US', { month: 'long' }) : '—';
  const _topCatCol  = topCat ? catColor(topCat[0]) : 'var(--accent)';

  const stat = (label, value, sub, color) => `
    <div class="wrap-stat">
      <div class="wrap-stat-label">${label}</div>
      <div class="wrap-stat-value"${color ? ` style="color:${color}"` : ''}>${value}</div>
      ${sub ? `<div class="wrap-stat-sub">${sub}</div>` : ''}
    </div>`;

  return `<div class="page wrapped-page">
    <div class="wrap-hero">
      <div class="wrap-hero-kicker">${periodLabel} · DAWG</div>
      <div class="wrap-hero-title">WRAPPED</div>
      <div class="wrap-hero-sub">Your money, unleashed.</div>
    </div>
    <div class="wrap-grid">
      ${stat('You spent', fmt(expense), `across ${expenseCount} transaction${expenseCount !== 1 ? 's' : ''}`, 'var(--danger)')}
      ${stat('You brought in', fmt(income), 'total income', 'var(--success)')}
      ${stat(net >= 0 ? 'You saved' : 'You overspent', fmt(Math.abs(net)), net >= 0 ? `${savingsRate}% savings rate` : 'spent more than you earned', net >= 0 ? 'var(--success)' : 'var(--danger)')}
      ${topCat ? stat('Top category', topCat[0], `${fmt(topCat[1])} — your biggest habit`, _topCatCol) : ''}
      ${biggest ? stat('Biggest splurge', fmt(biggest.amount), `${_escHtml(biggest.description || biggest.category)} · ${biggest.date}`, 'var(--warn)') : ''}
      ${topMonth ? stat('Spendiest month', monthName, `${fmt(topMonth[1])} flew out the door`, 'var(--accent)') : ''}
    </div>
    <p class="wrap-foot">Based on ${txns.length} transactions${periodLabel === year ? ` in ${year}` : ''}. Keep your DAWG fed. 🐾</p>
  </div>`;
}

// ── settings ───────────────────────────────────────────────────────────────
function renderSettings() {
  const s            = loadSettings();
  const theme        = s.theme || 'dark';
  const customCats   = s.customCategories || [];
  const fontStyle    = themeFontPreference(s);
  const customAccent = s.customAccent || '';
  const bioEnabled   = !!localStorage.getItem('slawminyaw_biometric_cred');

  const fontBtns = [
    { key:'theme',    label:'Theme font', sub:'Follows your theme' },
    { key:'default',  label:'App font',  sub:'Plus Jakarta Sans' },
    { key:'system',   label:'System',   sub:'iOS / Segoe UI' },
    { key:'terminal', label:'Terminal', sub:'Consolas / Menlo' },
  ].map(f => `<button class="nav-pos-btn${fontStyle === f.key ? ' active' : ''}" data-font-style="${f.key}" aria-pressed="${fontStyle === f.key}" style="line-height:1.3"><span style="display:block">${f.label}</span><span style="font-size:.72rem;color:var(--muted);font-weight:400;font-family:'Plus Jakarta Sans',sans-serif">${f.sub}</span></button>`).join('');

  const customCatRows = customCats.length ? customCats.map((c, i) => `
    <div class="custom-cat-row">
      <span class="custom-cat-name">${_escHtml(c)}</span>
      <button class="btn-xs btn-danger custom-cat-del" data-idx="${i}">✕</button>
    </div>`).join('') : '<p style="font-size:.8rem;color:var(--muted);margin-bottom:6px">No custom categories yet.</p>';

  const TERMINAL_KEYS = ['vscode','powershell','cmd','kali','mintlinux','ubuntu'];
  const POKEMON_KEYS  = Object.keys(THEMES).filter(key => THEMES[key].pokemon);
  const TEAM_KEYS     = ['bears','dodgers','knights','celtics'];
  const isTerminal = TERMINAL_KEYS.includes(theme);
  const isPokemon  = POKEMON_KEYS.includes(theme);
  const isTeam     = TEAM_KEYS.includes(theme);
  const isLight    = !isTerminal && !isPokemon && !isTeam && !!THEMES[theme]?.light;
  const activeMode = isPokemon ? 'pokemon' : isTeam ? 'team' : isTerminal ? 'terminal' : isLight ? 'light' : 'dark';

  const DARK_ACCENTS  = ['dark','lux','oled','denim','ember','jurassicpark','darkslate','auto','custom'];
  const LIGHT_ACCENTS = ['light','lightsky','lightrose','lightsand','lightsilver','customlight','amber'];

  const accentChip = (key, active) => {
    const t = THEMES[key];
    if (!t) return '';
    if (key === 'amber') {
      return `<button type="button" class="theme-accent-chip${active ? ' active' : ''}" data-theme="amber" aria-pressed="${active}">
        <img src="${t.mascot}" width="56" height="28" alt="">${t.label}
      </button>`;
    }
    const lbl = t.shortLabel || t.label;
    let dot;
    if (key === 'custom' || key === 'customlight') {
      dot = customAccent
        ? `background:${customAccent}`
        : `background:conic-gradient(#e05858,#d4a030,#62b898,#5492bc,#8868c0,#e05858)`;
    } else if (key === 'lux') {
      // Distinctive emerald→gold dot so the premium theme reads as special
      dot = `background:linear-gradient(135deg, ${t.accent} 40%, ${t.accent2})`;
    } else {
      dot = t.light ? `border:2px solid ${t.accent};background:var(--surface)` : `background:${t.accent}`;
    }
    const chipId = key === 'custom' ? ' id="custom-theme-chip"' : key === 'customlight' ? ' id="customlight-theme-chip"' : '';
    return `<button class="theme-accent-chip${active ? ' active' : ''}" data-theme="${key}" title="${t.label}"${chipId}>
      <span class="theme-accent-dot" style="${dot}"></span>
      <span class="theme-accent-lbl">${lbl}</span>
    </button>`;
  };

  const terminalChip = key => {
    const t = THEMES[key];
    return `<button class="theme-terminal-chip${theme === key ? ' active' : ''}" data-theme="${key}">
      <span class="theme-accent-dot" style="background:${t.accent}"></span>
      ${t.label}
    </button>`;
  };

  const pokeChip = key => {
    const t = THEMES[key];
    return `<button class="theme-poke-chip${theme === key ? ' active' : ''}" data-theme="${key}">
      <span class="theme-poke-spr"><img src="${t.mascot}" alt=""></span>
      <span class="theme-poke-lbl">${t.label}</span>
    </button>`;
  };

  const teamChip = key => {
    const t = THEMES[key];
    return `<button class="theme-poke-chip theme-team-chip${theme === key ? ' active' : ''}" data-theme="${key}">
      <span class="theme-poke-spr theme-team-spr"><img src="${t.mascot}" alt=""></span>
      <span class="theme-poke-lbl">${t.shortLabel || t.label}</span>
    </button>`;
  };

  const _mode = s.appMode === 'simple' ? 'simple' : 'full';
  return `
    <div class="page">
      <h1 class="page-title">Settings</h1>
      <input type="search" id="set-search" class="set-search" placeholder="Search settings…"
             autocomplete="off" aria-label="Search settings">

      <section class="set-g" data-g="look">
        <button class="set-g-head" type="button" aria-expanded="false">
          <span class="set-g-ico" aria-hidden="true">◐</span>
          <span class="set-g-t">Look<span class="set-g-sub">Theme, skin, mascot, font, motion</span></span>
          <span class="set-g-caret" aria-hidden="true">›</span>
        </button>
        <div class="set-g-body">
        <div class="set-row" data-keys="theme dark light colour color accent gengar blood moon gastly haunter pokemon terminal team vscode powershell cmd kali ubuntu mint lux oled denim ember jurassic amber spinosaurus">
          <label class="form-label" style="margin-bottom:8px">Theme</label>
          <div class="theme-mode-row">
          <button class="theme-mode-btn${activeMode === 'dark'     ? ' active' : ''}" data-mode="dark">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>
            Dark
          </button>
          <button class="theme-mode-btn${activeMode === 'light'    ? ' active' : ''}" data-mode="light">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/></svg>
            Light
          </button>
          <button class="theme-mode-btn${activeMode === 'terminal' ? ' active' : ''}" data-mode="terminal">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="4 17 10 11 4 5"/><line x1="12" y1="19" x2="20" y2="19"/></svg>
            Terminal
          </button>
          <button class="theme-mode-btn${activeMode === 'pokemon' ? ' active' : ''}" data-mode="pokemon">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><line x1="3" y1="12" x2="21" y2="12"/><circle cx="12" cy="12" r="3"/></svg>
            Pokémon
          </button>
          <button class="theme-mode-btn${activeMode === 'team' ? ' active' : ''}" data-mode="team">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2 4 5v6c0 5 3.5 8 8 11 4.5-3 8-6 8-11V5z"/></svg>
            Teams
          </button>
        </div>

        <div id="theme-accent-section" style="${(activeMode === 'terminal' || activeMode === 'pokemon' || activeMode === 'team') ? 'display:none' : ''}">
          <p class="code-hint" style="margin-bottom:8px">Accent color</p>
          <div class="theme-accent-grid" id="theme-accent-grid">
            ${activeMode === 'light'
              ? LIGHT_ACCENTS.map(k => accentChip(k, k === theme)).join('')
              : DARK_ACCENTS.map(k => accentChip(k, k === theme)).join('')
            }
          </div>
        </div>

        <div id="theme-terminal-section" style="${activeMode !== 'terminal' ? 'display:none' : ''}">
          <p class="code-hint" style="margin-bottom:6px">IDE &amp; Shell</p>
          <div class="theme-terminal-chips">
            ${['vscode','powershell','cmd'].map(terminalChip).join('')}
          </div>
          <p class="code-hint" style="margin:10px 0 6px">Linux</p>
          <div class="theme-terminal-chips">
            ${['kali','mintlinux','ubuntu'].map(terminalChip).join('')}
          </div>
        </div>

        <div id="theme-pokemon-section" style="${activeMode !== 'pokemon' ? 'display:none' : ''}">
          <p class="code-hint" style="margin-bottom:8px">Choose a mascot and palette. Blood Moon adds a horror illustration to Home.</p>
          <div class="theme-poke-chips">
            ${POKEMON_KEYS.map(pokeChip).join('')}
          </div>
        </div>

        <div id="theme-team-section" style="${activeMode !== 'team' ? 'display:none' : ''}">
          <p class="code-hint" style="margin-bottom:8px">Rep your team — swaps the mascot to the team logo with its colors &amp; slogan. (Logos are team trademarks — personal use.)</p>
          <div class="theme-poke-chips">
            ${TEAM_KEYS.map(teamChip).join('')}
          </div>
        </div>
        </div>

        <div class="set-row" data-keys="skin skins ledger quiet grid beta clean minimal flat">
          <label class="form-label" style="margin-bottom:8px">App skin</label>
          <p class="code-hint" style="margin-bottom:10px">A clean, minimal re-skin of every page. Your theme's accent colour still shows through, so a skin layers on top of whichever theme you're using.</p>
          <div class="skin-list">
            <button class="skin-row${activeSkin() === '' ? ' active' : ''}" data-skin="">
              <span class="skin-sw skin-sw-off"></span>
              <span class="skin-txt"><span class="skin-name">Off</span><span class="skin-blurb">Standard DAWG look</span></span>
              ${activeSkin() === '' ? '<span class="skin-check">✓</span>' : ''}
            </button>
            ${Object.entries(SKINS).map(([key, s]) => `
              <button class="skin-row${activeSkin() === key ? ' active' : ''}" data-skin="${key}">
                <span class="skin-sw" style="background:${s.swatch}"></span>
                <span class="skin-txt"><span class="skin-name">${s.label}</span><span class="skin-blurb">${s.blurb}</span></span>
                ${activeSkin() === key ? '<span class="skin-check">✓</span>' : ''}
              </button>`).join('')}
          </div>
        </div>

        <div class="set-row" data-keys="mascot photo picture doberman dog avatar image crop">
          <label class="form-label" style="margin-bottom:8px">Your mascot</label>
          <p class="code-hint" style="margin-bottom:10px">Use your own photo instead of the Doberman. It shows in the bottom bar, on the accounts overview, the splash screen and empty screens. You'll get to move and zoom it before it's saved, then it's shrunk to 320px — about as much room as a single receipt.</p>
          <div class="mascot-pick">
            <span class="mascot-prev${customMascot() ? '' : ' is-default'}"
                  style="background-image:url('${customMascot() || './doberman.webp'}')"></span>
            <div class="mascot-pick-btns">
              <button class="btn-sm" id="mascot-choose" type="button">${customMascot() ? 'Change photo' : 'Choose photo'}</button>
              ${customMascot() ? '<button class="btn-secondary" id="mascot-clear" type="button">Use the Doberman</button>' : ''}
            </div>
            <input type="file" id="mascot-file" accept="image/*" hidden>
          </div>
          <p class="code-hint" id="mascot-msg" style="margin-top:8px;display:none"></p>
        </div>

        <div class="set-row" data-keys="font typeface text style cascadia mono system terminal">
          <label class="form-label" style="margin-bottom:8px">Font</label>
          <p class="code-hint" style="margin-bottom:10px">Theme font follows your theme. Choose another font to keep it across theme changes.</p>
          <div class="nav-pos-grid theme-font-options">${fontBtns}</div>
        </div>

        ${SpendingMeters.settingsHtml(s)}

        <div class="set-row" data-keys="animation animations motion glitch splash haptics vibrate battery reduce effects still">
          <label class="form-label" style="margin-bottom:8px">Motion &amp; effects</label>
          <div class="form-row">
          <label class="form-label" style="display:flex;align-items:center;gap:10px;cursor:pointer">
            <input type="checkbox" id="splash-anim-settings" ${localStorage.getItem('splashAnim') !== 'false' ? 'checked' : ''} style="accent-color:var(--accent);width:16px;height:16px">
            Splash screen glitch effects
          </label>
        </div>
        <div class="form-row" style="margin-top:10px">
          <label class="form-label" style="display:flex;align-items:center;gap:10px;cursor:pointer">
            <input type="checkbox" id="reduce-fx-settings" ${s.reduceFx ? 'checked' : ''} style="accent-color:var(--accent);width:16px;height:16px">
            Reduce motion &amp; effects
          </label>
          <p class="code-hint" style="margin-top:6px">Freezes the looping glitch animations across the app — calmer UI and better battery life. Page transitions stay snappy.</p>
        </div>
        <div class="form-row" style="margin-top:10px">
          <label class="form-label" style="display:flex;align-items:center;gap:10px;cursor:pointer">
            <input type="checkbox" id="haptics-settings" ${loadSettings().hapticsOff ? '' : 'checked'} style="accent-color:var(--accent);width:16px;height:16px">
            Haptic feedback
          </label>
          <p class="code-hint" style="margin-top:6px">A subtle vibration tick when you tap buttons and controls. Turn off if you'd rather the app stay silent. (Phones only.)</p>
        </div>
        </div>

        <div class="set-row" data-keys="transaction animation effects confirmation purchase income">
          <label class="form-label" style="display:flex;align-items:center;gap:10px;cursor:pointer">
            <input type="checkbox" id="transaction-effects-settings"${s.transactionEffects ? ' checked' : ''} style="accent-color:var(--accent);width:16px;height:16px">
            Animated transaction confirmations
          </label>
          <p class="code-hint">Show your theme’s celebration after saving. Off uses a short confirmation. Reduce motion takes precedence.</p>
        </div>

        <div class="set-row" data-keys="screenshot demo fake invented numbers share zero privacy">
          <label class="form-label" style="margin-bottom:8px">Screenshot mode</label>
          <p class="code-hint" style="margin-bottom:10px">Replaces every figure in the app with invented ones that add up, so you can screenshot the look without showing your own finances. Your real data is set aside untouched and comes straight back when you turn this off — and it always comes back by itself next time you open the app.</p>
          <label class="form-label" style="display:flex;align-items:center;gap:10px;cursor:pointer">
            <input type="checkbox" id="demo-mode-toggle"${isDemoMode() ? ' checked' : ''} style="accent-color:var(--accent);width:16px;height:16px">
            <span>Show invented numbers</span>
          </label>
          <p class="code-hint" id="demo-mode-msg" style="margin-top:8px;display:none"></p>
        </div>
</div>
      </section>

      <section class="set-g" data-g="money">
        <button class="set-g-head" type="button" aria-expanded="false">
          <span class="set-g-ico" aria-hidden="true">▤</span>
          <span class="set-g-t">Money<span class="set-g-sub">Mode, categories, accounts</span></span>
          <span class="set-g-caret" aria-hidden="true">›</span>
        </button>
        <div class="set-g-body">
        <div class="set-row" data-keys="mode simple tracker full budgeting features">
          <label class="form-label" style="margin-bottom:8px">App mode</label>
          <p class="code-hint" style="margin-bottom:10px">Simple mode hides budgeting features for a clean balance + transactions tracker. Nothing is deleted — switch back anytime.</p>
          <div class="mode-toggle">
          <button class="mode-opt${_mode === 'full' ? ' active' : ''}" data-mode="full">
            <span class="mode-opt-title">Full Budgeting</span>
            <span class="mode-opt-sub">Planner, bills, goals, debt, breakdowns</span>
          </button>
          <button class="mode-opt${_mode === 'simple' ? ' active' : ''}" data-mode="simple">
            <span class="mode-opt-title">Simple Tracking</span>
            <span class="mode-opt-sub">Just balance &amp; transactions</span>
          </button>
        </div>
        </div>

        <div class="set-row" data-keys="category categories tags spending custom add">
          <label class="form-label" style="margin-bottom:8px">Custom categories</label>
          <p class="code-hint" style="margin-bottom:10px">Add categories beyond the built-in ones.</p>
          <div class="custom-cat-list">${customCatRows}</div>
        <div style="display:flex;gap:8px">
          <input type="text" id="new-cat-input" class="form-input" placeholder="Category name" style="flex:1">
          <button id="add-cat-btn" class="btn-sm">Add</button>
        </div>
        <span id="cat-status" class="form-status" style="font-size:11px"></span>
        </div>

        <div class="set-row" data-keys="account accounts bank checking savings debt manage switch">
          <button class="set-link" id="goto-accounts-card" type="button">
            <span class="set-link-t">Manage accounts<span class="set-g-sub">${state.accounts.length} account${state.accounts.length !== 1 ? 's' : ''}</span></span>
            <span class="set-g-caret">›</span>
          </button>
        </div>
</div>
      </section>

      <section class="set-g" data-g="lock">
        <button class="set-g-head" type="button" aria-expanded="false">
          <span class="set-g-ico" aria-hidden="true">▲</span>
          <span class="set-g-t">Privacy &amp; lock<span class="set-g-sub">PIN, phone unlock, hidden amounts</span></span>
          <span class="set-g-caret" aria-hidden="true">›</span>
        </button>
        <div class="set-g-body">
        <div class="set-row" data-keys="pin passcode password security lock biometric fingerprint face id unlock">
          <label class="form-label" style="margin-bottom:8px">PIN &amp; phone lock</label>
          <p class="code-hint" style="margin-bottom:10px">Require a 4-digit PIN to open the app.</p>
          ${localStorage.getItem('slawminyaw_pin') ? `
        <div style="display:flex;align-items:center;gap:12px">
          <span style="font-size:.9rem;color:var(--success)">PIN Enabled ✓</span>
          <button id="pin-remove-btn" class="btn-xs btn-danger">Remove PIN</button>
        </div>` : `
        <button id="pin-set-btn" class="btn-sm">Set PIN</button>`}
        <span id="pin-status" class="form-status" style="font-size:11px;margin-top:8px"></span>
        <div style="margin-top:16px;padding-top:16px;border-top:1px solid var(--border)">
          <p class="code-hint" style="margin-bottom:10px">Use your phone's built-in lock (Face ID, fingerprint, or pattern) to unlock the app.</p>
          ${bioEnabled ? `
          <div style="display:flex;align-items:center;gap:12px">
            <span style="font-size:.9rem;color:var(--success)">Phone Lock Enabled ✓</span>
            <button id="bio-remove-btn" class="btn-xs btn-danger">Remove</button>
          </div>` : `
          <button id="bio-set-btn" class="btn-sm"${!window.PublicKeyCredential ? ' disabled title="Not supported on this device/browser"' : ''}>Enable Phone Lock</button>`}
          <span id="bio-status" class="form-status" style="font-size:11px;margin-top:8px"></span>
        </div>
        </div>
        <div class="set-row" data-keys="hide balances blur amounts privacy eye public hidden secret">
          <label class="form-label" style="display:flex;align-items:center;gap:10px;cursor:pointer">
            <input type="checkbox" id="hide-amounts-settings" ${s.hideAmounts ? 'checked' : ''} style="accent-color:var(--accent);width:16px;height:16px">
            Hide balances (blur amounts)
          </label>
          <p class="code-hint" style="margin-top:6px">Blurs every dollar amount across the app so you can open it in public. Tap the eye icon on the balance card to toggle it any time.</p>
        </div>
</div>
      </section>

      <section class="set-g" data-g="alerts">
        <button class="set-g-head" type="button" aria-expanded="false">
          <span class="set-g-ico" aria-hidden="true">◔</span>
          <span class="set-g-t">Alerts<span class="set-g-sub">Bill reminders</span></span>
          <span class="set-g-caret" aria-hidden="true">›</span>
        </button>
        <div class="set-g-body">
        <div class="set-row" data-keys="notification notifications push alerts reminder bills due permission">
          <label class="form-label" style="margin-bottom:8px">Bill reminders</label>
          <div class="form-row">
          <label class="form-label" style="display:flex;align-items:center;gap:10px;cursor:pointer">
            <input type="checkbox" id="notif-toggle" ${s.notifications ? 'checked' : ''} style="accent-color:var(--accent);width:16px;height:16px">
            Bill reminders
          </label>
          <p class="code-hint" style="margin-top:6px">You'll be notified about bills due within 3 days each time you open the app. Requires notification permission.</p>
        </div>
        ${typeof Notification !== 'undefined' && Notification.permission !== 'granted' ? `<button id="notif-enable-btn" class="btn-sm" style="margin-top:4px">Enable Notifications</button>` : ''}
        </div>
</div>
      </section>

      <section class="set-g" data-g="data">
        <button class="set-g-head" type="button" aria-expanded="false">
          <span class="set-g-ico" aria-hidden="true">▣</span>
          <span class="set-g-t">Data<span class="set-g-sub">Import, export, about</span></span>
          <span class="set-g-caret" aria-hidden="true">›</span>
        </button>
        <div class="set-g-body">
        <div class="set-row" data-keys="import export csv backup download upload spreadsheet restore">
          <button class="set-link" type="button" onclick="showTab('import')">
            <span class="set-link-t">Import / Export<span class="set-g-sub">${backupStatusLabel()}</span></span>
            <span class="set-g-caret">›</span>
          </button>
        </div>
        <div class="set-row" data-keys="about version update changelog whats new diagnostics startup performance">
          <button class="set-link" type="button" onclick="showTab('about')">
            <span class="set-link-t">About<span class="set-g-sub">v${VERSION}</span></span>
            <span class="set-g-caret">›</span>
          </button>
        </div>
</div>
      </section>
      <p class="set-nores" id="set-nores" hidden>Nothing matches that.</p>

    </div>`;
}

// Which settings groups are open, and the current search text. Held outside the
// render so they survive it: changing a skin, theme or mascot re-renders this page,
// and collapsing everything underneath the user mid-task would be worse than the
// scrolling this replaced.
let _setOpenGroups = new Set();
let _setQuery = '';

function _setApplyFilter() {
  const q = _setQuery.trim().toLowerCase();
  let hits = 0;
  document.querySelectorAll('.set-g').forEach(g => {
    let shown = 0;
    g.querySelectorAll('.set-row').forEach(r => {
      const match = !q || (r.dataset.keys || '').includes(q);
      r.hidden = !match;
      if (match) shown++;
    });
    g.hidden = !!q && shown === 0;
    // Searching opens the groups holding matches; clearing the box returns to
    // whatever the user had open, rather than leaving the page sprawled open.
    const open = q ? shown > 0 : _setOpenGroups.has(g.dataset.g);
    const wasOpen=g.classList.contains('open');
    g.classList.toggle('open', open);
    if(wasOpen!==open)_haloReveal(g.querySelector('.set-g-body'),open);
    g.querySelector('.set-g-head')?.setAttribute('aria-expanded', open ? 'true' : 'false');
    hits += shown;
  });
  const nores = document.getElementById('set-nores');
  if (nores) nores.hidden = hits > 0;
}

function attachSettings() {
  SpendingMeters.bindSettings();
  // ── group headers + search ─────────────────────────────────────────────────
  document.querySelectorAll('.set-g-head').forEach(head => {
    head.addEventListener('click', () => {
      const g = head.closest('.set-g');
      const key = g.dataset.g;
      if (_setOpenGroups.has(key)) _setOpenGroups.delete(key); else _setOpenGroups.add(key);
      _setApplyFilter();
      haptic([8]);
    });
  });
  const _search = document.getElementById('set-search');
  if (_search) {
    _search.value = _setQuery;                 // survives a re-render
    _search.addEventListener('input', e => { _setQuery = e.target.value; _setApplyFilter(); });
  }
  _setApplyFilter();                           // restore open groups / active search

  // App mode (Full vs Simple/Tracker)
  document.querySelectorAll('.mode-opt').forEach(btn => {
    btn.addEventListener('click', () => {
      const mode = btn.dataset.mode;
      if (isSimpleMode() === (mode === 'simple')) return;  // no change
      const s = loadSettings(); s.appMode = mode; saveSettings(s);
      showTab('dashboard');  // land somewhere valid for the new mode
    });
  });

  // Font style switcher
  document.querySelectorAll('[data-font-style]').forEach(btn => {
    btn.addEventListener('click', () => {
      const s = loadSettings();
      s.fontPreference = btn.dataset.fontStyle;
      s.fontStyle = btn.dataset.fontStyle;
      saveSettings(s);
      applyFontStyle(resolveThemeFont(s.theme || 'dark', s));
      render();
    });
  });

  // Theme mode toggle (Dark / Light / Terminal)
  const _applyThemeKey = key => {
    const s = loadSettings();
    s.theme = key;
    saveSettings(s);
    applyTheme(key);
    render();
  };

  document.querySelectorAll('.theme-mode-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const mode = btn.dataset.mode;
      const cur  = loadSettings().theme || 'dark';
      // If already in this mode, do nothing
      const isTerminal = ['vscode','powershell','cmd','kali','mintlinux','ubuntu'].includes(cur);
      const isPokemon  = !!THEMES[cur]?.pokemon;
      const isTeam     = ['bears','dodgers','knights','celtics'].includes(cur);
      const curMode    = isPokemon ? 'pokemon' : isTeam ? 'team' : isTerminal ? 'terminal' : THEMES[cur]?.light ? 'light' : 'dark';
      if (mode === curMode) return;
      // Switch to default theme for new mode
      const defaults = { dark:'dark', light:'light', terminal:'vscode', pokemon:'gengar', team:'bears' };
      _applyThemeKey(defaults[mode] || 'dark');
    });
  });

  // Accent swatches
  document.querySelectorAll('.theme-accent-chip').forEach(chip => {
    chip.addEventListener('click', () => _applyThemeKey(chip.dataset.theme));
  });

  // Terminal chips
  document.querySelectorAll('.theme-terminal-chip').forEach(chip => {
    chip.addEventListener('click', () => _applyThemeKey(chip.dataset.theme));
  });

  // Pokémon chips
  document.querySelectorAll('.theme-poke-chip').forEach(chip => {
    chip.addEventListener('click', () => _applyThemeKey(chip.dataset.theme));
  });

  // Custom accent color wheel — dark variant
  document.getElementById('custom-theme-chip')?.addEventListener('click', e => {
    e.stopPropagation();
    const _s = loadSettings();
    const initial = _s.customAccent || THEMES[_s.theme === 'custom' ? 'dark' : (_s.theme || 'dark')]?.accent || '#62b898';
    _openColorPicker(initial, hex => {
      const _s2 = loadSettings();
      _s2.customAccent = hex;
      _s2.theme = 'custom';
      saveSettings(_s2);
      applyTheme('custom');
      render();
    });
  });
  // Custom accent color wheel — light variant
  document.getElementById('customlight-theme-chip')?.addEventListener('click', e => {
    e.stopPropagation();
    const _s = loadSettings();
    const initial = _s.customAccent || THEMES.light?.accent || '#5ab592';
    _openColorPicker(initial, hex => {
      const _s2 = loadSettings();
      _s2.customAccent = hex;
      _s2.theme = 'customlight';
      saveSettings(_s2);
      applyTheme('customlight');
      render();
    });
  });

  // Go to accounts page
  document.getElementById('goto-accounts-card')?.addEventListener('click', () => {
    showTab('accounts');
  });

  // Custom categories (Settings page)
  document.getElementById('add-cat-btn')?.addEventListener('click', () => {
    const input = document.getElementById('new-cat-input');
    const name = input.value.trim();
    if (!name) { showStatus('cat-status', 'Enter a category name.', 'error'); return; }
    const s = loadSettings();
    const custom = s.customCategories || [];
    if (DEFAULT_CATEGORIES.includes(name) || custom.includes(name)) {
      showStatus('cat-status', 'Category already exists.', 'error'); return;
    }
    custom.push(name);
    s.customCategories = custom;
    saveSettings(s);
    input.value = '';
    showStatus('cat-status', `✓ "${name}" added.`, 'success');
    render();
  });

  document.querySelectorAll('.custom-cat-del').forEach(btn => {
    btn.addEventListener('click', () => {
      const idx = parseInt(btn.dataset.idx);
      const s = loadSettings();
      const custom = s.customCategories || [];
      custom.splice(idx, 1);
      s.customCategories = custom;
      saveSettings(s);
      render();
    });
  });

  document.getElementById('notif-toggle')?.addEventListener('change', async e => {
    const s = loadSettings();
    s.notifications = e.target.checked;
    saveSettings(s);
    if (e.target.checked) await requestNotifPermission();
  });

  document.getElementById('notif-enable-btn')?.addEventListener('click', async () => {
    await requestNotifPermission();
    render();
  });

  // PIN lock
  document.getElementById('pin-set-btn')?.addEventListener('click', () => {
    showPinSetupModal(() => { showStatus('pin-status', '✓ PIN set.', 'success'); render(); });
  });

  document.getElementById('pin-remove-btn')?.addEventListener('click', () => {
    showConfirmModal({
      title: 'Remove PIN', danger: true,
      message: 'Remove your PIN lock? Anyone will be able to open the app.',
      confirmText: 'Remove',
      onConfirm: () => { localStorage.removeItem('slawminyaw_pin'); render(); },
    });
  });

  // Biometric / phone lock
  document.getElementById('bio-set-btn')?.addEventListener('click', async () => {
    showStatus('bio-status', 'Setting up…', 'info');
    const ok = await setupBiometric();
    if (ok) {
      showStatus('bio-status', '✓ Phone lock enabled.', 'success');
      render();
    } else {
      showStatus('bio-status', 'Setup failed — biometric may not be supported on this device/browser.', 'error');
    }
  });

  document.getElementById('bio-remove-btn')?.addEventListener('click', () => {
    showConfirmModal({
      title: 'Remove Phone Lock', danger: true,
      message: 'Remove biometric lock? Anyone will be able to open the app.',
      confirmText: 'Remove',
      onConfirm: () => { localStorage.removeItem('slawminyaw_biometric_cred'); render(); },
    });
  });

  // Splash animation toggle (also accessible from splash screen button)
  document.getElementById('splash-anim-settings')?.addEventListener('change', e => {
    localStorage.setItem('splashAnim', e.target.checked ? 'true' : 'false');
  });

  document.getElementById('reduce-fx-settings')?.addEventListener('change', e => {
    const s = loadSettings();
    s.reduceFx = e.target.checked;
    saveSettings(s);
    document.body.classList.toggle('fx-reduced', e.target.checked);
  });

  document.getElementById('transaction-effects-settings')?.addEventListener('change', e => {
    const s = loadSettings();
    s.transactionEffects = e.target.checked;
    saveSettings(s);
  });

  document.getElementById('hide-amounts-settings')?.addEventListener('change', e => {
    const s = loadSettings();
    s.hideAmounts = e.target.checked;
    saveSettings(s);
    _applyAmountsHidden();
  });

  document.getElementById('haptics-settings')?.addEventListener('change', e => {
    const s = loadSettings();
    s.hapticsOff = !e.target.checked;
    saveSettings(s);
    if (e.target.checked) haptic([10]);   // confirmation buzz when turning it on
  });

  document.querySelectorAll('.skin-row').forEach(btn => {
    btn.addEventListener('click', () => {
      const s = loadSettings();
      s.skin = btn.dataset.skin || '';
      saveSettings(s);
      // applyTheme re-runs the theme, then hands off to applySkin — so switching
      // a skin off cleanly restores the theme's own palette and light/dark mode.
      applyTheme(s.theme || 'dark');
      haptic([10]);
      render();   // repaint Settings so the active row + checkmark update
    });
  });

  // ── Screenshot mode ────────────────────────────────────────────────────────
  document.getElementById('demo-mode-toggle')?.addEventListener('change', e => {
    const msg = document.getElementById('demo-mode-msg');
    const say = (text, bad) => {
      if (!msg) return;
      msg.textContent = text;
      msg.style.display = text ? '' : 'none';
      msg.style.color = bad ? 'var(--danger)' : 'var(--muted)';
    };
    if (e.target.checked) {
      if (!enterDemoMode()) {
        e.target.checked = false;
        say('Couldn\'t switch over — there wasn\'t room to set your data aside, so nothing was changed.', true);
        return;
      }
    } else if (!exitDemoMode()) {
      e.target.checked = true;
      say('Couldn\'t restore your data just now. Leave this on and try again — your data is still saved.', true);
      return;
    }
    haptic([10]);
    showTab('dashboard');   // land on the screen most worth photographing
  });

  // ── Your mascot photo ──────────────────────────────────────────────────────
  const _mascotMsg = (text, bad) => {
    const el = document.getElementById('mascot-msg');
    if (!el) return;
    el.textContent = text;
    el.style.display = text ? '' : 'none';
    el.style.color = bad ? 'var(--danger)' : 'var(--muted)';
  };
  document.getElementById('mascot-choose')?.addEventListener('click', () => {
    document.getElementById('mascot-file')?.click();
  });
  document.getElementById('mascot-file')?.addEventListener('change', e => {
    const file = e.target.files && e.target.files[0];
    // Clear the input so picking the same file twice still fires a change event.
    e.target.value = '';
    if (!file) return;
    _mascotMsg('');
    openMascotCropper(file, dataUrl => {
      if (dataUrl === null) {
        _mascotMsg('That file couldn\'t be read as an image. Try a JPG or PNG.', true);
        return;
      }
      if (!setCustomMascot(dataUrl)) {
        _mascotMsg('There wasn\'t room to save it. Free up some space and try again — your data is untouched.', true);
        return;
      }
      applyTheme(loadSettings().theme || 'dark');   // repaints the persistent images + CSS var
      haptic([10]);
      render();
    });
  });
  document.getElementById('mascot-clear')?.addEventListener('click', () => {
    setCustomMascot('');
    applyTheme(loadSettings().theme || 'dark');
    haptic([10]);
    render();
  });
}

// ── accounts management page ──────────────────────────────────────────────
function _ordinal(n) {
  const v = n % 100;
  return n + (['th','st','nd','rd'][(v - 20) % 10] || ['th','st','nd','rd'][v] || 'th');
}
function _fmtCurrency(n) {
  if (n == null || isNaN(n)) return '';
  return n < 0 ? '-$' + Math.abs(n).toFixed(2) : '$' + n.toFixed(2);
}
let _shownNegativePopup = false;
function showNegativeBalancePopup() {
  showAlert('Your balance is below zero. Review your transactions or reconcile it with your bank.');
}

const _ACCT_SVG = {
  checking: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:middle;flex-shrink:0"><line x1="3" y1="22" x2="21" y2="22"/><line x1="6" y1="18" x2="6" y2="11"/><line x1="10" y1="18" x2="10" y2="11"/><line x1="14" y1="18" x2="14" y2="11"/><line x1="18" y1="18" x2="18" y2="11"/><polygon points="12 2 22 7 2 7"/></svg>`,
  savings:  `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:middle;flex-shrink:0"><circle cx="12" cy="12" r="10"/><line x1="12" y1="6" x2="12" y2="18"/><path d="M15 9a3 3 0 0 0-6 0c0 3 6 3 6 6a3 3 0 0 1-6 0"/></svg>`,
  credit:   `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:middle;flex-shrink:0"><rect x="1" y="4" width="22" height="16" rx="2"/><line x1="1" y1="10" x2="23" y2="10"/><line x1="5" y1="15" x2="8" y2="15"/></svg>`,
  loan:     `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:middle;flex-shrink:0"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="12" y2="17"/></svg>`,
  cash:            `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:middle;flex-shrink:0"><line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>`,
  roth_ira:        `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:middle;flex-shrink:0"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>`,
  traditional_ira: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:middle;flex-shrink:0"><polyline points="21 8 21 21 3 21 3 8"/><rect x="1" y="3" width="22" height="5"/><line x1="10" y1="12" x2="14" y2="12"/></svg>`,
  '401k':          `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:middle;flex-shrink:0"><polyline points="23 6 13.5 15.5 8.5 10.5 1 18"/><polyline points="17 6 23 6 23 12"/></svg>`,
  hsa:             `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:middle;flex-shrink:0"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>`,
};
const ACCT_TYPE_META = [
  { key:'checking',        icon:_ACCT_SVG.checking,        label:'Checking'       },
  { key:'savings',         icon:_ACCT_SVG.savings,         label:'Savings'        },
  { key:'credit',          icon:_ACCT_SVG.credit,          label:'Credit'         },
  { key:'loan',            icon:_ACCT_SVG.loan,            label:'Loan'           },
  { key:'cash',            icon:_ACCT_SVG.cash,            label:'Cash'           },
  { key:'roth_ira',        icon:_ACCT_SVG.roth_ira,        label:'Roth IRA'       },
  { key:'traditional_ira', icon:_ACCT_SVG.traditional_ira, label:'Traditional IRA'},
  { key:'401k',            icon:_ACCT_SVG['401k'],         label:'401(k)'         },
  { key:'hsa',             icon:_ACCT_SVG.hsa,             label:'HSA'            },
];

const RETIRE_TYPES = ['roth_ira', 'traditional_ira', '401k', 'hsa'];
const RETIRE_LIMITS = {
  roth_ira:        { base: 7000,  catchup: 8000,  catchupAge: 50, label: 'Roth IRA'        },
  traditional_ira: { base: 7000,  catchup: 8000,  catchupAge: 50, label: 'Traditional IRA' },
  '401k':          { base: 23500, catchup: 31000, catchupAge: 50, label: '401(k)'          },
  hsa:             { base: 4300,  family:  8550,                   label: 'HSA'             },
};
function _retireBalance(acctId) {
  const d = JSON.parse(localStorage.getItem(accountDataKey(acctId)) || '{}');
  return accountBalanceSummary(d.transactions || [],d.startingBalance || 0,today()).available;
}
function _ytdContributions(acctId) {
  const year = String(new Date().getFullYear());
  const d = JSON.parse(localStorage.getItem(accountDataKey(acctId)) || '{}');
  return (d.transactions || [])
    .filter(t => t.type === 'income' && (t.date || '').startsWith(year))
    .reduce((s, t) => s + t.amount, 0);
}

function _buildAccountCards() {
  const _calSvg = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:middle;margin-right:3px"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>`;
  return state.accounts.filter(a => !a.archived).map((a) => {
    const isDebtAcct   = a.type === 'credit' || a.type === 'loan';
    const isRetireAcct = RETIRE_TYPES.includes(a.type);
    const dueDay = a.payment_due_day || '';
    const typeChips = ACCT_TYPE_META.map(t => `
      <button type="button" class="acct-type-chip${a.type === t.key ? ' active' : ''}" data-type="${t.key}" data-id="${a.id}">
        ${t.icon} ${t.label}
      </button>`).join('');
    // Use != null so 0 is treated as a valid value (not falsy)
    const fmtApr = (a.interest_rate != null) ? parseFloat(a.interest_rate).toFixed(2) + '%' : '';
    const fmtPmt = a.monthly_payment ? '$' + parseFloat(a.monthly_payment).toFixed(2) : '';
    const dueDateDisplay = dueDay ? _ordinal(dueDay) : 'Choose due date';
    const typeMeta = ACCT_TYPE_META.find(t => t.key === a.type) || ACCT_TYPE_META[0];
    // Paycheck schedule (checking / savings / cash only — not debt, not retirement)
    const ps = a.paySchedule || {};
    const freqOpts = ['weekly','biweekly','semimonthly','monthly']
      .map(f => `<option value="${f}"${ps.frequency===f?' selected':''}>${{weekly:'Weekly',biweekly:'Bi-weekly',semimonthly:'Semi-monthly (1st & 15th)',monthly:'Monthly'}[f]}</option>`)
      .join('');
    // Standalone retirement contribution schedule
    const cs = a.contribSchedule || {};
    const csFreqOpts = ['weekly','biweekly','semimonthly','monthly']
      .map(f => `<option value="${f}"${cs.frequency===f?' selected':''}>${{weekly:'Weekly',biweekly:'Bi-weekly',semimonthly:'Semi-monthly (1st & 15th)',monthly:'Monthly'}[f]}</option>`)
      .join('');
    // Paycheck accounts available to link to a retirement account
    const paycheckAcctOpts = state.accounts
      .filter(ac => !ac.archived && ac.type !== 'credit' && ac.type !== 'loan' && !RETIRE_TYPES.includes(ac.type) && ac.paySchedule?.enabled)
      .map(ac => `<option value="${ac.id}"${ac.id === a.linkedPaycheckAcctId ? ' selected' : ''}>${_escHtml(ac.name)}</option>`)
      .join('');
    const retireFields = isRetireAcct ? `
      <div style="margin-top:12px;padding-top:12px;border-top:1px solid var(--border)">
        <span style="font-size:.78rem;font-weight:700;text-transform:uppercase;letter-spacing:.07em;color:var(--muted);display:block;margin-bottom:8px">Retirement Settings</span>
        <div class="form-row" style="margin-bottom:8px">
          <label class="form-label" style="font-size:.72rem">Birth Year (for catch-up limits)</label>
          <input type="number" class="form-input acct-birth-year" data-id="${a.id}" value="${a.birthYear || ''}" placeholder="e.g. 1985" inputmode="numeric" min="1930" max="2006" step="1">
        </div>
        <div class="form-row" style="margin-bottom:8px">
          <label class="form-label" style="font-size:.72rem">Expected Annual Return (%)</label>
          <input type="number" class="form-input acct-exp-return" data-id="${a.id}" value="${a.expectedReturn != null ? a.expectedReturn : 7}" placeholder="7" inputmode="decimal" min="0" max="30" step="0.5">
        </div>
        <div class="form-row" style="margin-bottom:8px">
          <label class="form-label" style="font-size:.72rem">My Contribution <span style="font-weight:400;color:var(--muted)">(fill one or both)</span></label>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
            <div style="position:relative">
              <input type="number" class="form-input acct-contrib-pct" data-id="${a.id}" value="${a.myContribPct != null ? a.myContribPct : ''}" placeholder="% of gross" inputmode="decimal" min="0" max="100" step="0.5" style="padding-right:28px">
              <span style="position:absolute;right:10px;top:50%;transform:translateY(-50%);font-size:.72rem;color:var(--muted);pointer-events:none">%</span>
            </div>
            <div style="position:relative">
              <span style="position:absolute;left:10px;top:50%;transform:translateY(-50%);font-size:.72rem;color:var(--muted);pointer-events:none">$</span>
              <input type="number" class="form-input acct-contrib-amt" data-id="${a.id}" value="${a.myContribAmt != null ? a.myContribAmt : ''}" placeholder="flat / check" inputmode="decimal" min="0" step="0.01" style="padding-left:22px">
            </div>
          </div>
        </div>
        <div class="form-row" style="margin-bottom:8px">
          <label class="form-label" style="font-size:.72rem">Employer Match <span style="font-weight:400;color:var(--muted)">(fill one or both)</span></label>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
            <div style="position:relative">
              <input type="number" class="form-input acct-employer-match" data-id="${a.id}" value="${a.employerMatchPct != null ? a.employerMatchPct : ''}" placeholder="% of gross" inputmode="decimal" min="0" max="100" step="0.5" style="padding-right:28px">
              <span style="position:absolute;right:10px;top:50%;transform:translateY(-50%);font-size:.72rem;color:var(--muted);pointer-events:none">%</span>
            </div>
            <div style="position:relative">
              <span style="position:absolute;left:10px;top:50%;transform:translateY(-50%);font-size:.72rem;color:var(--muted);pointer-events:none">$</span>
              <input type="number" class="form-input acct-employer-match-amt" data-id="${a.id}" value="${a.employerMatchAmt != null ? a.employerMatchAmt : ''}" placeholder="flat / check" inputmode="decimal" min="0" step="0.01" style="padding-left:22px">
            </div>
          </div>
        </div>
        <div class="form-row" style="margin-bottom:4px">
          <label class="form-label" style="font-size:.72rem">Auto-contribute from paycheck</label>
          ${paycheckAcctOpts
            ? `<select class="form-input form-select acct-paycheck-link" data-id="${a.id}">
                <option value="">— none —</option>
                ${paycheckAcctOpts}
              </select>
              <p style="font-size:.69rem;color:var(--muted);margin:4px 0 0">When a paycheck fires on the linked account, contributions are automatically posted here using the gross pay amount above.</p>`
            : `<p style="font-size:.72rem;color:var(--muted);margin:4px 0 0">No paycheck schedule active. Enable a paycheck schedule on a checking/savings account first, then come back here to link it.</p>`
          }
        </div>
        <div class="form-row" style="margin-bottom:4px;padding-top:10px;border-top:1px solid var(--border)">
          <label class="acct-pay-toggle-wrap" style="display:flex;align-items:center;gap:6px;cursor:pointer;margin-bottom:6px">
            <input type="checkbox" class="acct-contrib-enabled" data-id="${a.id}"${cs.enabled ? ' checked' : ''}>
            <span style="font-size:.72rem;font-weight:600;color:var(--text)">Scheduled contribution</span>
          </label>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
            <div style="position:relative">
              <span style="position:absolute;left:10px;top:50%;transform:translateY(-50%);font-size:.72rem;color:var(--muted);pointer-events:none">$</span>
              <input type="number" class="form-input acct-contrib-sched-amt" data-id="${a.id}" value="${cs.amount != null ? cs.amount : ''}" placeholder="amount" inputmode="decimal" min="0" step="0.01" style="padding-left:22px">
            </div>
            <select class="form-input form-select acct-contrib-freq" data-id="${a.id}">${csFreqOpts}</select>
          </div>
          <input type="date" class="form-input acct-contrib-nextdate" data-id="${a.id}" value="${cs.nextDate || ''}" style="margin-top:8px">
          <p style="font-size:.69rem;color:var(--muted);margin:4px 0 0">Auto-adds this contribution on each scheduled date — even dates missed while the app was closed.</p>
        </div>
      </div>` : '';
    const paycheckSection = (!isDebtAcct && !isRetireAcct) ? `
      <div class="acct-pay-section" style="margin-top:12px;padding-top:12px;border-top:1px solid var(--border)">
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px">
          <span style="font-size:.78rem;font-weight:700;text-transform:uppercase;letter-spacing:.07em;color:var(--muted)">Paycheck Schedule</span>
          <label class="acct-pay-toggle-wrap" style="display:flex;align-items:center;gap:6px;cursor:pointer">
            <span style="font-size:.72rem;color:var(--muted)">${ps.enabled ? 'On' : 'Off'}</span>
            <div class="toggle-pill${ps.enabled?' toggle-pill-on':''}">
              <input type="checkbox" class="acct-pay-enabled" data-id="${a.id}" ${ps.enabled?'checked':''} style="display:none">
              <span class="toggle-knob"></span>
            </div>
          </label>
        </div>
        <div class="acct-pay-fields" style="${ps.enabled?'':'display:none'}">
          <div class="form-row" style="margin-bottom:6px">
            <label class="form-label" style="font-size:.72rem">Amount per paycheck (net/take-home)</label>
            <input type="number" class="form-input acct-pay-amount" data-id="${a.id}" placeholder="e.g. 2500" value="${ps.amount||''}" inputmode="decimal" step="0.01" min="0">
          </div>
          <div class="form-row" style="margin-bottom:6px">
            <label class="form-label" style="font-size:.72rem">Gross pay per check <span style="font-weight:400;color:var(--muted)">(for retirement auto-contributions)</span></label>
            <input type="number" class="form-input acct-pay-gross" data-id="${a.id}" placeholder="e.g. 3000" value="${ps.grossAmount||''}" inputmode="decimal" step="0.01" min="0">
          </div>
          <button type="button" class="est-toggle-btn" data-id="${a.id}">
            <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:middle;margin-right:4px"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>Don't know your net pay? Estimate it
          </button>
          <div class="est-panel" id="est-panel-${a.id}" style="display:none">
            <div class="est-panel-inner">
              <div class="est-row2">
                <div class="est-field">
                  <label class="est-lbl">Gross pay / check</label>
                  <div class="est-input-wrap"><span class="est-prefix">$</span><input type="number" class="form-input est-gross est-pfx" data-id="${a.id}" placeholder="3000" inputmode="decimal" step="0.01" min="0"></div>
                </div>
                <div class="est-field">
                  <label class="est-lbl">Filing status</label>
                  <select class="form-input form-select est-filing" data-id="${a.id}">
                    <option value="single">Single</option>
                    <option value="married">Married</option>
                  </select>
                </div>
              </div>
              <div class="est-row2">
                <div class="est-field">
                  <label class="est-lbl">State income tax %</label>
                  <div class="est-input-wrap"><input type="number" class="form-input est-state-tax est-sfx" data-id="${a.id}" placeholder="5.0" inputmode="decimal" step="0.1" min="0" max="20"><span class="est-suffix">%</span></div>
                </div>
                <div class="est-field">
                  <label class="est-lbl">Pre-tax deductions / check</label>
                  <div class="est-input-wrap"><span class="est-prefix">$</span><input type="number" class="form-input est-pretax est-pfx" data-id="${a.id}" placeholder="0" inputmode="decimal" step="0.01" min="0"></div>
                </div>
              </div>
              <div class="est-hint">Pre-tax deductions = 401(k), HSA, health insurance taken out before taxes</div>
              <div class="est-result" id="est-result-${a.id}" style="display:none">
                <div class="est-result-rows" id="est-result-rows-${a.id}"></div>
                <button type="button" class="est-use-btn" id="est-use-${a.id}">Use estimated net as my paycheck amount</button>
              </div>
            </div>
          </div>
          <div class="form-row" style="margin-bottom:8px;margin-top:10px">
            <label class="form-label" style="font-size:.72rem">Pay frequency</label>
            <select class="form-input form-select acct-pay-freq" data-id="${a.id}">${freqOpts}</select>
          </div>
          <div class="form-row" style="margin-bottom:8px">
            <label class="form-label" style="font-size:.72rem">Next pay date</label>
            <input type="date" class="form-input acct-pay-nextdate" data-id="${a.id}" value="${ps.nextPayDate||''}">
          </div>
          <div class="form-row" style="margin-bottom:4px">
            <label class="form-label" style="font-size:.72rem">Label (optional)</label>
            <input type="text" class="form-input acct-pay-desc" data-id="${a.id}" placeholder="Paycheck" value="${_escHtml(ps.description||'')}">
          </div>
          ${ps.nextPayDate ? `<p style="font-size:.7rem;color:var(--accent);margin-top:4px">Next auto-entry: ${ps.nextPayDate}</p>` : ''}
        </div>
      </div>` : '';

    const billFillOpts = state.bills.length
      ? state.bills.map(b => `<option value="${b.id}" data-amount="${b.amount}" data-day="${b.dueDay}">${_escHtml(b.name)} · ${fmt(b.amount)} · due day ${b.dueDay}</option>`).join('')
      : '';
    const debtFields = isDebtAcct ? `
      <div class="acct-settings-debt" style="margin-top:10px">
        ${billFillOpts ? `<div style="margin-bottom:10px">
          <label class="form-label" style="font-size:.72rem">Fill from a bill</label>
          <select class="form-input form-select acct-bill-fill" data-id="${a.id}" style="font-size:.82rem">
            <option value="">— pick a bill to auto-fill amount &amp; due day —</option>
            ${billFillOpts}
          </select>
        </div>` : ''}
        <input type="text" class="form-input acct-interest-input acct-fmt-pct" data-id="${a.id}"
          value="${fmtApr}" placeholder="APR %"
          inputmode="decimal" title="Annual interest rate %">
        <div>
          <input type="hidden" class="acct-due-day-input" data-id="${a.id}" value="${dueDay}">
          <button type="button" class="acct-day-picker-btn" data-id="${a.id}">
            ${_calSvg}${dueDateDisplay}
          </button>
        </div>
        <input type="text" class="form-input acct-payment-input acct-fmt-cur" data-id="${a.id}"
          value="${fmtPmt}" placeholder="Mo. payment $"
          inputmode="decimal" style="grid-column:1/-1" title="Fixed monthly payment amount">
        <div class="acct-day-grid-wrap" id="day-grid-${a.id}" style="display:none">
          ${Array.from({length:28},(_,i)=>i+1).map(d =>
            `<button type="button" class="acct-day-opt${dueDay===d?' acct-day-opt-active':''}" data-day="${d}" data-id="${a.id}">${d}</button>`
          ).join('')}
        </div>
      </div>` : '';
    return `
    <div class="acct-settings-card acct-card-collapsed">
      <div class="acct-card-header" data-id="${a.id}">
        <div style="display:flex;align-items:center;gap:8px;min-width:0;overflow:hidden">
          <span class="acct-card-name">${_escHtml(a.name)}</span>
          <span class="acct-card-type-lbl" style="font-size:11px;color:var(--muted);white-space:nowrap">${typeMeta.icon} ${typeMeta.label}</span>
          ${a.id === currentAccountId ? '<span class="acct-badge" style="font-size:9px">active</span>' : ''}
        </div>
        <div style="display:flex;align-items:center;gap:6px;flex-shrink:0">
          ${a.id !== currentAccountId ? `<button class="btn-xs acct-switch-btn" data-id="${a.id}">Switch</button>` : ''}
          <button type="button" class="acct-card-toggle" data-id="${a.id}" aria-label="Expand">›</button>
        </div>
      </div>
      <div class="acct-card-body" style="display:none">
        <input type="text" class="form-input acct-name-input" value="${_escHtml(a.name)}" data-id="${a.id}"
          style="width:100%;margin-bottom:10px;font-size:16px;font-weight:600;box-sizing:border-box${a.id === currentAccountId ? ';border-color:var(--accent)' : ''}"
          placeholder="Account name">
        <p style="font-size:11px;color:var(--muted);margin:0 0 6px;text-transform:uppercase;letter-spacing:.06em">Account Type</p>
        <input type="hidden" class="acct-type-select" data-id="${a.id}" value="${a.type}">
        <div class="acct-type-chips" data-id="${a.id}" style="margin-bottom:10px">${typeChips}</div>
        ${debtFields}
        ${paycheckSection}
        ${retireFields}
        <div class="acct-settings-actions" style="margin-top:10px">
          <button class="btn-xs btn-accent acct-edit-save-btn" data-id="${a.id}">Save</button>
          <button type="button" class="btn-xs acct-archive-btn" data-id="${a.id}">Archive</button>
          ${a.id !== 'main' ? `<button class="btn-xs btn-danger acct-delete-btn" data-id="${a.id}">Delete</button>` : ''}
        </div>
      </div>
    </div>`;
  }).join('');
}

function renderAccounts() {
  const accountCards = _buildAccountCards();
  return `
    <div class="page accounts-page">
      <div style="display:flex;align-items:center;gap:10px;margin-bottom:4px">
        <button id="accounts-back-btn" style="background:none;border:none;color:var(--accent);font-size:.85rem;font-weight:700;cursor:pointer;padding:4px 0;font-family:var(--font-body);display:flex;align-items:center;gap:4px;letter-spacing:.04em">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink:0"><polyline points="15 18 9 12 15 6"/></svg>Settings
        </button>
      </div>
      <h1 class="page-title" style="margin-top:0">Manage accounts</h1>

      <div class="form-card">
        <h2 class="section-title" style="margin-bottom:4px">Starting Balance</h2>
        <p class="code-hint" style="margin-bottom:10px">The balance before your first recorded transaction. Today’s balance adds recorded cash movements through today to it. Use Match my bank to compare a current balance.</p>
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
          <input type="text" id="starting-bal-settings" class="form-input acct-fmt-cur" value="${_fmtCurrency(state.startingBalance)}" placeholder="$0.00" inputmode="decimal" style="flex:1;min-width:120px;border-color:var(--accent);border-width:2px;font-weight:600">
          <button id="starting-bal-settings-save" class="btn-sm">Save</button>
          <span id="starting-bal-settings-status" class="status-inline"></span>
        </div>
      </div>

      <div class="form-card">
        <h2 class="section-title" style="margin-bottom:4px">Your Accounts</h2>
        <p class="code-hint" style="margin-bottom:12px">Edit name or type, then tap Save. Archive a closed account at $0 to keep its history. Delete permanently removes its data.</p>
        <div class="accounts-list">${accountCards}</div>
        ${state.accounts.some(a => a.archived) ? `<details class="archived-accounts"><summary>Archived accounts (${state.accounts.filter(a => a.archived).length})</summary>${state.accounts.filter(a=>a.archived).map(a=>`<div class="archived-account"><span><strong>${_escHtml(a.name)}</strong><small>History kept · schedules paused</small></span><button type="button" class="btn-sm acct-restore-btn" data-id="${_escHtml(a.id)}">Restore</button></div>`).join('')}</details>` : ''}
        <span id="acct-status" class="form-status" style="font-size:11px"></span>
      </div>

      <div class="form-card">
        <h2 class="section-title" style="margin-bottom:8px">Add Account</h2>
        <input type="text" id="new-acct-name" class="form-input" placeholder="Account name" style="width:100%;box-sizing:border-box;margin-bottom:8px">
        <p style="font-size:11px;color:var(--muted);margin:0 0 6px;text-transform:uppercase;letter-spacing:.06em">Account Type</p>
        <div class="acct-type-chips new-acct-type-chips" style="margin-bottom:12px">
          ${ACCT_TYPE_META.map((t, i) => `
            <button type="button" class="acct-type-chip new-acct-type-chip${i === 0 ? ' active' : ''}" data-type="${t.key}">
              ${t.icon} ${t.label}
            </button>`).join('')}
        </div>
        <input type="hidden" id="new-acct-type" value="checking">
        <button id="add-acct-btn" class="btn-sm">Add Account</button>
        <span id="new-acct-status" class="form-status" style="font-size:11px"></span>
      </div>
    </div>`;
}

function attachAccounts() {
  document.querySelectorAll('.acct-archive-btn').forEach(button => button.addEventListener('click', async () => {
    const reason = accountArchiveReason(button.dataset.id);
    if (reason) { _toast(reason,5000); return; }
    const ok = await confirmAsync({title:'Archive this account?',message:'Its history and balances are kept. It leaves everyday account lists, and automatic entries and reminders pause. Restore it from Manage accounts at any time.',confirmText:'Archive'});
    if (!ok) return;
    try { await setAccountArchived(button.dataset.id,true); showingAccountPicker=false; currentTab='accounts'; render(); _toast('Account archived. History kept.'); }
    catch(error) { _toast(error.message,5000); }
  }));
  document.querySelectorAll('.acct-restore-btn').forEach(button => button.addEventListener('click', async () => {
    try { await setAccountArchived(button.dataset.id,false); render(); _toast('Account restored. Review schedules before enabling them again.'); }
    catch(error) { _toast(error.message,5000); }
  }));
  // Auto-expand a specific account card (e.g. when navigating from dashboard edit button)
  if (_pendingAccountExpand) {
    const targetCard = document.querySelector(`.acct-settings-card .acct-card-header[data-id="${_pendingAccountExpand}"]`)?.closest('.acct-settings-card');
    if (targetCard) {
      targetCard.classList.remove('acct-card-collapsed');
      const body   = targetCard.querySelector('.acct-card-body');
      const toggle = targetCard.querySelector('.acct-card-toggle');
      if (body)   body.style.display = '';
      if (toggle) toggle.textContent = '∨';
      setTimeout(() => targetCard.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80);
    }
    _pendingAccountExpand = null;
  }

  document.getElementById('accounts-back-btn')?.addEventListener('click', () => {
    _pageTransition = 'slide-right';
    currentTab = 'settings';
    render();
  });

  // Starting balance blur/focus formatting
  const _startBalInp = document.getElementById('starting-bal-settings');
  if (_startBalInp) {
    _startBalInp.addEventListener('focus', () => {
      _startBalInp.value = _startBalInp.value.replace(/[$,]/g, '');
    });
    _startBalInp.addEventListener('blur', () => {
      const n = parseFloat(_startBalInp.value.replace(/[$,]/g, ''));
      _startBalInp.value = _fmtCurrency(n);
    });
  }

  document.getElementById('starting-bal-settings-save')?.addEventListener('click', () => {
    const raw = document.getElementById('starting-bal-settings')?.value.replace(/[$,]/g, '');
    const val = parseFloat(raw);
    state.startingBalance = isNaN(val) ? 0 : val;
    _save();
    completeGettingStartedStep('balance');
    showStatus('starting-bal-settings-status', '✓ Saved', 'success', 2000);
    if (val < 0) { _shownNegativePopup = true; showNegativeBalancePopup(); }
  });

  // Currency/percent input auto-formatting
  document.querySelectorAll('.acct-fmt-cur').forEach(inp => {
    inp.addEventListener('focus', () => {
      inp.value = inp.value.replace(/[$,]/g, '');
    });
    inp.addEventListener('blur', () => {
      const n = parseFloat(inp.value.replace(/[$,]/g, ''));
      inp.value = _fmtCurrency(n);
    });
  });
  document.querySelectorAll('.acct-fmt-pct').forEach(inp => {
    inp.addEventListener('focus', () => {
      inp.value = inp.value.replace(/%/g, '');
    });
    inp.addEventListener('blur', () => {
      const n = parseFloat(inp.value.replace(/%/g, ''));
      inp.value = isNaN(n) ? '' : n.toFixed(2) + '%';
    });
  });

  // Account type chips (existing accounts)
  document.querySelectorAll('.acct-type-chip:not(.new-acct-type-chip)').forEach(btn => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.id;
      const type = btn.dataset.type;
      const hidden = document.querySelector(`.acct-type-select[data-id="${id}"]`);
      if (hidden) hidden.value = type;
      document.querySelectorAll(`.acct-type-chip[data-id="${id}"]`).forEach(b =>
        b.classList.toggle('active', b.dataset.type === type)
      );
    });
  });

  // Account type chips (new account)
  document.querySelectorAll('.new-acct-type-chip').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.new-acct-type-chip').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      const hidden = document.getElementById('new-acct-type');
      if (hidden) hidden.value = btn.dataset.type;
    });
  });

  // Collapsible card headers
  document.querySelectorAll('.acct-card-header').forEach(hdr => {
    hdr.addEventListener('click', e => {
      if (e.target.closest('.acct-switch-btn')) return;
      triggerIconGlitch(hdr);
      const card   = hdr.closest('.acct-settings-card');
      const body   = card.querySelector('.acct-card-body');
      const toggle = card.querySelector('.acct-card-toggle');
      const opening = card.classList.contains('acct-card-collapsed');
      card.classList.toggle('acct-card-collapsed', !opening);
      body.style.display = opening ? '' : 'none';
      _haloReveal(body,opening,opening?'':'none');
      if (toggle) toggle.textContent = opening ? '∨' : '›';
    });
  });

  // Paycheck estimator — toggle panel
  document.querySelectorAll('.est-toggle-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const id    = btn.dataset.id;
      const panel = document.getElementById(`est-panel-${id}`);
      if (!panel) return;
      const open = panel.style.display === 'none';
      panel.style.display = open ? '' : 'none';
      btn.classList.toggle('est-toggle-open', open);
    });
  });

  // Paycheck estimator — live calculation
  function _runEstimator(id) {
    const card       = document.querySelector(`.acct-settings-card .acct-card-header[data-id="${id}"]`)?.closest('.acct-settings-card');
    if (!card) return;
    const grossEl    = card.querySelector(`.est-gross[data-id="${id}"]`);
    const filingEl   = card.querySelector(`.est-filing[data-id="${id}"]`);
    const stateEl    = card.querySelector(`.est-state-tax[data-id="${id}"]`);
    const pretaxEl   = card.querySelector(`.est-pretax[data-id="${id}"]`);
    const freqEl     = card.querySelector(`.acct-pay-freq[data-id="${id}"]`);
    const resultEl   = document.getElementById(`est-result-${id}`);
    const rowsEl     = document.getElementById(`est-result-rows-${id}`);
    if (!grossEl || !resultEl || !rowsEl) return;
    const gross = parseFloat(grossEl.value) || 0;
    if (gross <= 0) { resultEl.style.display = 'none'; return; }
    const result = _estimateNetPay({
      gross,
      frequency:      freqEl?.value || 'biweekly',
      filingStatus:   filingEl?.value || 'single',
      stateTaxPct:    parseFloat(stateEl?.value) || 0,
      pretaxDeductions: parseFloat(pretaxEl?.value) || 0,
    });
    rowsEl.innerHTML = `
      <div class="est-row"><span>Gross pay</span><span>${fmt(result.gross)}</span></div>
      <div class="est-row"><span>Federal income tax (est.)</span><span class="est-deduct">−${fmt(result.perCheckFed)}</span></div>
      <div class="est-row"><span>Social Security + Medicare</span><span class="est-deduct">−${fmt(result.fica)}</span></div>
      ${result.stateTax > 0 ? `<div class="est-row"><span>State income tax</span><span class="est-deduct">−${fmt(result.stateTax)}</span></div>` : ''}
      ${result.pretaxDeductions > 0 ? `<div class="est-row"><span>Pre-tax deductions</span><span class="est-deduct">−${fmt(result.pretaxDeductions)}</span></div>` : ''}
      <div class="est-row est-row-net"><span>Estimated take-home</span><span style="color:var(--success)">${fmt(result.net)}</span></div>`;
    resultEl.style.display = '';
    const useBtn = document.getElementById(`est-use-${id}`);
    if (useBtn) useBtn.dataset.net = result.net.toFixed(2);
  }

  document.querySelectorAll('.est-gross, .est-filing, .est-state-tax, .est-pretax').forEach(el => {
    el.addEventListener('input', () => {
      const id = el.dataset.id;
      if (id) _runEstimator(id);
    });
    el.addEventListener('change', () => {
      const id = el.dataset.id;
      if (id) _runEstimator(id);
    });
  });
  // Also re-run when frequency changes since it affects federal tax
  document.querySelectorAll('.acct-pay-freq').forEach(sel => {
    sel.addEventListener('change', () => {
      const id = sel.dataset.id;
      if (id) _runEstimator(id);
    });
  });

  // "Use this amount" button
  document.querySelectorAll('[id^="est-use-"]').forEach(btn => {
    btn.addEventListener('click', () => {
      const id     = btn.id.replace('est-use-', '');
      const net    = parseFloat(btn.dataset.net) || 0;
      const card   = document.querySelector(`.acct-settings-card .acct-card-header[data-id="${id}"]`)?.closest('.acct-settings-card');
      const amtInp = card?.querySelector(`.acct-pay-amount[data-id="${id}"]`);
      if (amtInp && net > 0) {
        amtInp.value = net.toFixed(2);
        // Flash the input green briefly
        amtInp.style.borderColor = 'var(--success)';
        setTimeout(() => amtInp.style.borderColor = '', 1500);
        // Collapse the estimator
        const panel = document.getElementById(`est-panel-${id}`);
        const toggleBtn = card?.querySelector(`.est-toggle-btn[data-id="${id}"]`);
        if (panel) panel.style.display = 'none';
        if (toggleBtn) toggleBtn.classList.remove('est-toggle-open');
      }
    });
  });

  // Paycheck toggle — show/hide fields live
  document.querySelectorAll('.acct-pay-enabled').forEach(chk => {
    const card   = chk.closest('.acct-settings-card');
    const fields = card?.querySelector('.acct-pay-fields');
    const pill   = chk.closest('.toggle-pill');
    const lbl    = chk.closest('.acct-pay-toggle-wrap')?.querySelector('span');
    chk.addEventListener('change', () => {
      if (fields) fields.style.display = chk.checked ? '' : 'none';
      if (pill)   pill.classList.toggle('toggle-pill-on', chk.checked);
      if (lbl)    lbl.textContent = chk.checked ? 'On' : 'Off';
    });
  });

  // Account edit save — handles name, type, debt fields, and paycheck schedule
  document.querySelectorAll('.acct-edit-save-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
      const id   = btn.dataset.id;
      const acct = state.accounts.find(a => a.id === id);
      if (!acct) return;
      const card    = btn.closest('.acct-settings-card');
      const newName = card.querySelector(`.acct-name-input[data-id="${id}"]`)?.value.trim();
      const newType = card.querySelector(`.acct-type-select[data-id="${id}"]`)?.value;
      if (!newName) { showStatus('acct-status', 'Account name cannot be empty.', 'error'); return; }
      acct.name = newName;
      if (newType) acct.type = newType;
      // Debt fields (only present for credit/loan)
      const rateRaw = card.querySelector(`.acct-interest-input[data-id="${id}"]`)?.value.replace(/%/g,'').trim();
      const day     = card.querySelector(`.acct-due-day-input[data-id="${id}"]`)?.value.trim();
      const pmtRaw  = card.querySelector(`.acct-payment-input[data-id="${id}"]`)?.value.replace(/[$,]/g,'').trim();
      if (rateRaw !== undefined) acct.interest_rate   = rateRaw !== '' ? parseFloat(rateRaw) : undefined;
      if (day     !== undefined) acct.payment_due_day = day     ? parseInt(day)              : undefined;
      if (pmtRaw  !== undefined) acct.monthly_payment = pmtRaw  ? parseFloat(pmtRaw)         : undefined;
      // Retirement fields
      const birthYearEl  = card.querySelector(`.acct-birth-year[data-id="${id}"]`);
      const expReturnEl  = card.querySelector(`.acct-exp-return[data-id="${id}"]`);
      if (birthYearEl)  acct.birthYear      = birthYearEl.value.trim();
      if (expReturnEl)  acct.expectedReturn  = parseFloat(expReturnEl.value) || 7;
      const contribPctEl  = card.querySelector(`.acct-contrib-pct[data-id="${id}"]`);
      const contribAmtEl  = card.querySelector(`.acct-contrib-amt[data-id="${id}"]`);
      const matchPctEl    = card.querySelector(`.acct-employer-match[data-id="${id}"]`);
      const matchAmtEl    = card.querySelector(`.acct-employer-match-amt[data-id="${id}"]`);
      if (contribPctEl) acct.myContribPct      = contribPctEl.value.trim()  !== '' ? parseFloat(contribPctEl.value)  : undefined;
      if (contribAmtEl) acct.myContribAmt       = contribAmtEl.value.trim()  !== '' ? parseFloat(contribAmtEl.value)  : undefined;
      if (matchPctEl)   acct.employerMatchPct   = matchPctEl.value.trim()    !== '' ? parseFloat(matchPctEl.value)    : undefined;
      if (matchAmtEl)   acct.employerMatchAmt   = matchAmtEl.value.trim()    !== '' ? parseFloat(matchAmtEl.value)    : undefined;
      const paycheckLinkEl = card.querySelector(`.acct-paycheck-link[data-id="${id}"]`);
      if (paycheckLinkEl) acct.linkedPaycheckAcctId = paycheckLinkEl.value || undefined;
      // Standalone contribution schedule (retirement accounts)
      const csEnabledEl = card.querySelector(`.acct-contrib-enabled[data-id="${id}"]`);
      if (csEnabledEl) {
        const csAmt  = parseFloat(card.querySelector(`.acct-contrib-sched-amt[data-id="${id}"]`)?.value || '0') || 0;
        const csFreq = card.querySelector(`.acct-contrib-freq[data-id="${id}"]`)?.value || 'monthly';
        const csDate = card.querySelector(`.acct-contrib-nextdate[data-id="${id}"]`)?.value || '';
        acct.contribSchedule = {
          ...(acct.contribSchedule || {}),
          enabled:   csEnabledEl.checked,
          amount:    csAmt,
          frequency: csFreq,
          nextDate:  csDate,
        };
      }
      // Paycheck schedule (non-debt, non-retirement accounts)
      const payEnabledEl  = card.querySelector(`.acct-pay-enabled[data-id="${id}"]`);
      if (payEnabledEl) {
        const payAmt   = parseFloat(card.querySelector(`.acct-pay-amount[data-id="${id}"]`)?.value || '0') || 0;
        const payGross = parseFloat(card.querySelector(`.acct-pay-gross[data-id="${id}"]`)?.value  || '0') || 0;
        const payFreq  = card.querySelector(`.acct-pay-freq[data-id="${id}"]`)?.value || 'biweekly';
        const payDate  = card.querySelector(`.acct-pay-nextdate[data-id="${id}"]`)?.value || '';
        const payDesc  = card.querySelector(`.acct-pay-desc[data-id="${id}"]`)?.value.trim() || 'Paycheck';
        acct.paySchedule = {
          ...(acct.paySchedule || {}),
          enabled:     payEnabledEl.checked,
          amount:      payAmt,
          grossAmount: payGross || undefined,
          frequency:   payFreq,
          nextPayDate: payDate,
          description: payDesc,
        };
      }
      await api.saveAccounts(state.accounts);
      updateAccountSwitcher();
      // Update card header in-place so the card stays expanded
      const nameDisp = card.querySelector('.acct-card-name');
      if (nameDisp) nameDisp.textContent = newName;
      const typeDisp = card.querySelector('.acct-card-type-lbl');
      if (typeDisp && newType) {
        const tm = ACCT_TYPE_META.find(t => t.key === newType);
        if (tm) typeDisp.innerHTML = `${tm.icon} ${tm.label}`;
      }
      // Flash the button green
      const origHtml = btn.innerHTML;
      btn.textContent = '✓ Saved';
      btn.style.cssText += ';background:var(--success,#2ea84e);border-color:var(--success,#2ea84e)';
      setTimeout(() => {
        btn.textContent = 'Save';
        btn.style.background = 'var(--accent)';
        btn.style.borderColor = 'var(--accent)';
      }, 2000);
    });
  });

  // Switch account — stays on accounts page
  document.querySelectorAll('.acct-switch-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      currentAccountId = btn.dataset.id;
      _shownNegativePopup = false; // reset so popup can fire for the new account
      _loadAccountData(btn.dataset.id);
      updateAccountSwitcher();
      render();
    });
  });

  // Fill debt fields from an existing bill
  const _billFillCalSvg = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:middle;margin-right:3px"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>`;
  document.querySelectorAll('.acct-bill-fill').forEach(sel => {
    sel.addEventListener('change', () => {
      if (!sel.value) return;
      const id   = sel.dataset.id;
      const opt  = sel.options[sel.selectedIndex];
      const amt  = parseFloat(opt.dataset.amount) || 0;
      const day  = parseInt(opt.dataset.day) || 0;
      const card = sel.closest('.acct-settings-card');
      // Fill monthly payment
      const pmtInput = card.querySelector(`.acct-payment-input[data-id="${id}"]`);
      if (pmtInput) pmtInput.value = '$' + amt.toFixed(2);
      // Fill due day
      if (day) {
        const hidden = card.querySelector(`.acct-due-day-input[data-id="${id}"]`);
        if (hidden) hidden.value = day;
        const pickerBtn = card.querySelector(`.acct-day-picker-btn[data-id="${id}"]`);
        if (pickerBtn) pickerBtn.innerHTML = `${_billFillCalSvg}${_ordinal(day)}`;
        card.querySelectorAll(`.acct-day-opt[data-id="${id}"]`).forEach(b =>
          b.classList.toggle('acct-day-opt-active', parseInt(b.dataset.day) === day)
        );
      }
      sel.value = ''; // reset picker
    });
  });

  // Due day picker
  document.querySelectorAll('.acct-day-picker-btn').forEach(btn => {
    btn.addEventListener('click', e => {
      e.stopPropagation();
      const id   = btn.dataset.id;
      const grid = document.getElementById(`day-grid-${id}`);
      if (!grid) return;
      const isOpen = grid.style.display !== 'none';
      document.querySelectorAll('.acct-day-grid-wrap').forEach(g => { g.style.display = 'none'; });
      if (!isOpen) grid.style.display = 'grid';
    });
  });

  const _calSvgInline = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:middle;margin-right:3px"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>`;
  document.querySelectorAll('.acct-day-opt').forEach(btn => {
    btn.addEventListener('click', () => {
      const id  = btn.dataset.id;
      const day = parseInt(btn.dataset.day);
      const hidden = document.querySelector(`.acct-due-day-input[data-id="${id}"]`);
      if (hidden) hidden.value = day;
      const pickerBtn = document.querySelector(`.acct-day-picker-btn[data-id="${id}"]`);
      if (pickerBtn) {
        pickerBtn.innerHTML = `${_calSvgInline}${_ordinal(day)}`;
      }
      document.querySelectorAll(`.acct-day-opt[data-id="${id}"]`).forEach(b =>
        b.classList.toggle('acct-day-opt-active', parseInt(b.dataset.day) === day)
      );
      const grid = document.getElementById(`day-grid-${id}`);
      if (grid) grid.style.display = 'none';
    });
  });

  document.addEventListener('click', () => {
    document.querySelectorAll('.acct-day-grid-wrap').forEach(g => { g.style.display = 'none'; });
  }, { once: true });


  document.getElementById('add-acct-btn')?.addEventListener('click', async () => {
    const name = document.getElementById('new-acct-name').value.trim();
    const type = document.getElementById('new-acct-type').value;
    if (!name) { showStatus('new-acct-status', 'Enter an account name.', 'error'); return; }
    await api.addAccount(name, type);
    showStatus('new-acct-status', `✓ "${name}" added.`, 'success');
    document.getElementById('new-acct-name').value = '';
    render();
  });

  document.querySelectorAll('.acct-delete-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
      const id   = btn.dataset.id;
      const acct = state.accounts.find(a => a.id === id);
      if (!acct) return;
      showConfirmModal({
        title: `Delete "${_escHtml(acct.name)}"?`, danger: true,
        message: 'All transactions, budgets, and bills for this account will be permanently removed.',
        confirmText: 'Delete Account',
        onConfirm: async () => { await api.deleteAccount(id); render(); },
      });
    });
  });
}

// ── about ──────────────────────────────────────────────────────────────────
const QUOTES = [
  "A budget is telling your money where to go instead of wondering where it went. — Dave Ramsey",
  "Do not save what is left after spending, but spend what is left after saving. — Warren Buffett",
  "Wealth is not about having a lot of money; it's about having a lot of options. — Chris Rock",
  "Financial freedom is available to those who learn about it and work for it. — Robert Kiyosaki",
  "It's not how much money you make, but how much money you keep. — Robert Kiyosaki",
  "The secret to wealth is simple: find a way to do more for others than anyone else does. — Tony Robbins",
  "Money is a tool. Used properly it makes something beautiful; used wrong, it makes a mess. — Bradley Vinson",
  "Every dollar you own is a soldier you can send to work for you. — Unknown",
];

function renderAbout() {
  const quote    = QUOTES[Math.floor(Math.random() * QUOTES.length)];
  const built    = new Date().getFullYear();
  const s        = loadSettings();
  const userName = s.name || null;
  // Only show the changelog entry for the current exact version.
  // This render is synchronous, so it uses whatever _loadChangelog() has already
  // cached — normally warm, because the What's New check runs during boot idle. If
  // it isn't yet, kick a load and re-render once, rather than showing nothing.
  if (!_changelogCache) {
    _loadChangelog().then(log => {
      if (log !== CHANGELOG_FALLBACK && currentTab === 'about') render();
    });
  }
  const changelogHtml = (_changelogCache || CHANGELOG_FALLBACK)
    .filter(e => e.version === VERSION).map(entry => `
    <div style="margin-bottom:18px">
      <div style="display:flex;align-items:baseline;gap:10px;margin-bottom:6px">
        <span style="font-size:.95rem;font-weight:700;color:var(--accent)">v${entry.version}</span>
        <span style="font-size:.72rem;color:var(--muted)">${entry.date}</span>
      </div>
      <ul style="margin:0;padding-left:16px;list-style:disc">
        ${entry.changes.map(c => `<li style="font-size:.82rem;color:var(--text);line-height:1.55;margin-bottom:3px">${c}</li>`).join('')}
      </ul>
    </div>
  `).join('');
  return `
    <div class="page">
      <h1 class="page-title">About</h1>
      <div class="form-card about-intro" style="text-align:center;padding:24px 20px">
        <img src="${mascotSrc()}" alt="Budget DAWGs"
             style="width:100%;height:auto;display:block;margin:0 auto 16px;filter:drop-shadow(0 4px 24px rgba(0,0,0,0.7))">
        <div style="font-size:.75rem;color:var(--muted);letter-spacing:.08em;text-transform:uppercase;margin-bottom:4px">Version</div>
        <div style="font-size:1.1rem;font-weight:600;color:var(--text);margin-bottom:20px">v${VERSION}</div>
        <hr style="border:none;border-top:1px solid var(--border);margin:0 0 20px">
        <div style="font-size:.75rem;color:var(--muted);letter-spacing:.08em;text-transform:uppercase;margin-bottom:10px">Quote of the Day</div>
        <p style="font-size:.9rem;color:var(--text);line-height:1.6;font-style:italic;margin:0">"${quote}"</p>
      </div>
      <div class="form-card" style="margin-top:20px">
        <div style="font-size:.75rem;color:var(--muted);letter-spacing:.08em;text-transform:uppercase;margin-bottom:14px">What's New</div>
        ${changelogHtml}
      </div>
      <div class="form-card" style="text-align:center;margin-top:20px">
        <p class="code-hint" style="margin-bottom:12px">New here? Get a quick walkthrough of everything the app can do.</p>
        <p class="code-hint" style="margin-bottom:12px">If the app feels out of date, tap below to clear the cache and reload the latest version.</p>
        <button id="force-update-btn" class="btn-primary" style="width:100%">${ICONS.refresh} Force Update</button>
        <div id="force-update-status" class="form-status" style="margin-top:8px"></div>
      </div>
      <details class="about-diagnostics"><summary>Diagnostics</summary>${bootTimingHtml()}</details>
      <p style="text-align:center;font-size:.75rem;color:var(--muted);margin-top:8px">© ${built} SlawMinYaw's Budget DAWGs. All rights reserved.</p>
    </div>`;
}

// ── walkthrough tour ──────────────────────────────────────────────────────
function attachAbout() {
  document.getElementById('force-update-btn')?.addEventListener('click', async () => {
    const btn    = document.getElementById('force-update-btn');
    const status = document.getElementById('force-update-status');
    btn.disabled = true;
    btn.textContent = 'Clearing cache…';
    try {
      const keys = await caches.keys();
      await Promise.all(keys.map(k => caches.delete(k)));
      if ('serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map(r => r.unregister()));
      }
      // Clear seen-version so What's New popup fires after reload
      localStorage.removeItem('slawminyaw_seen_version');
      btn.textContent = 'Reloading…';
      window.location.href = window.location.pathname + '?v=' + Date.now();
    } catch(e) {
      status.textContent = 'Error: ' + e.message;
      btn.disabled = false;
      btn.innerHTML = `${ICONS.refresh} Force Update`;
    }
  });
}

// ── csv helper ─────────────────────────────────────────────────────────────
// Properly handles RFC-4180 quoted fields, escaped double-quotes (""), and
// the UTF-8 BOM Excel sometimes prepends.
function parseCSVLine(line) {
  const result = []; let cur = '', inQ = false, i = 0;
  while (i < line.length) {
    const ch = line[i];
    if (inQ) {
      if (ch === '"' && line[i+1] === '"') { cur += '"'; i += 2; continue; } // escaped ""
      if (ch === '"') { inQ = false; i++; continue; }
      cur += ch;
    } else {
      if (ch === '"') { inQ = true; i++; continue; }
      if (ch === ',') { result.push(cur.trim()); cur = ''; i++; continue; }
      cur += ch;
    }
    i++;
  }
  result.push(cur.trim());
  return result;
}

// Parse a date string from many formats Excel produces → YYYY-MM-DD
function parseExcelDate(raw) {
  const s = (raw || '').trim().replace(/"/g, '');
  if (!s) return null;
  // Already ISO format
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  // M/D/YYYY or MM/DD/YYYY or M/D/YY
  const mdyMatch = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})$/);
  if (mdyMatch) {
    let [, m, d, y] = mdyMatch;
    if (y.length === 2) y = parseInt(y) < 50 ? '20' + y : '19' + y;
    return `${y}-${m.padStart(2,'0')}-${d.padStart(2,'0')}`;
  }
  // Try native Date parse as a last resort
  const dt = new Date(s);
  if (!isNaN(dt)) return dt.toISOString().slice(0, 10);
  return null;
}

// Swipe exposes the same actions as the keyboard-accessible menu.
function attachSwipeDelete() {
  document.querySelectorAll('.ledger-row:not(.ledger-row-ro)').forEach(row=>{
    const menu=row.querySelector('.ledger-row-actions');
    if(!menu)return;
    let start;
    row.ontouchstart=e=>{
      start=e.touches.length===1 && !e.target.closest('.ledger-inline-edit') ? e.touches[0] : null;
    };
    row.ontouchend=e=>{
      if(!start || _ledgerSelectMode || !e.changedTouches.length)return;
      const end=e.changedTouches[0], dx=end.clientX-start.clientX, dy=end.clientY-start.clientY;
      start=null;
      if(Math.abs(dx)<45 || Math.abs(dx)<2*Math.abs(dy))return;
      document.querySelectorAll('.ledger-row-actions[open]').forEach(m=>m.open=false);
      menu.open=dx<0;
    };
  });
}

// ── event handlers ─────────────────────────────────────────────────────────
// ── focus trap (accessible modal dialogs: drawer, bell panel) ───────────────
// Moves focus into the panel, keeps Tab/Shift-Tab cycling inside it, closes on
// Esc, and restores focus to the trigger on release. Returns a release fn.
const _FOCUSABLE_SEL = 'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';
function _trapFocus(container, onEscape) {
  if (!container) return () => {};
  const prevFocus = document.activeElement;
  const onKey = e => {
    if (e.key === 'Escape') { e.preventDefault(); onEscape && onEscape(); return; }
    if (e.key !== 'Tab') return;
    const items = [...container.querySelectorAll(_FOCUSABLE_SEL)].filter(el => el.offsetParent !== null);
    if (!items.length) return;
    const first = items[0], last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  };
  document.addEventListener('keydown', onKey, true);
  requestAnimationFrame(() => container.querySelector(_FOCUSABLE_SEL)?.focus());
  return () => {
    document.removeEventListener('keydown', onKey, true);
    if (prevFocus && typeof prevFocus.focus === 'function') prevFocus.focus();
  };
}

// ── DAWG utility functions ─────────────────────────────────────────────────
function openDawgDrawer() {
  const overlay = document.getElementById('dawg-drawer-overlay');
  const drawer  = document.getElementById('dawg-drawer');
  if (!overlay || !drawer) return;
  // Hide budgeting entries in Simple (Tracker) mode
  const simple = isSimpleMode();
  drawer.querySelectorAll('.dawg-drawer-item[data-budgeting]').forEach(el => {
    el.style.display = simple ? 'none' : '';
  });
  overlay.classList.remove('hidden');
  drawer.classList.remove('hidden');
  requestAnimationFrame(() => drawer.classList.add('open'));
  drawer._releaseTrap = _trapFocus(drawer, closeDawgDrawer);
}
function closeDawgDrawer() {
  const drawer  = document.getElementById('dawg-drawer');
  const overlay = document.getElementById('dawg-drawer-overlay');
  if (!drawer) return;
  drawer._releaseTrap?.(); drawer._releaseTrap = null;
  drawer.classList.remove('open');
  setTimeout(() => {
    drawer.classList.add('hidden');
    overlay?.classList.add('hidden');
  }, 250);
}
function getDawgNotifications() {
  const notes = [];
  notes.push({ type:'update', icon:'🆕', title:`v${VERSION} installed`, body:'Budget DAWGs is up to date' });
  const now = new Date(); now.setHours(0,0,0,0);
  const curMonth = `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}`;
  (state.bills||[]).forEach(b => {
    if (isBillPaidFor(b, curMonth)) return; // already paid this month
    const d = billDaysUntil(b);
    if (d <= 3) {
      notes.push({ type:'bill', icon:'📄', title:`${b.name} ${d < 0 ? 'overdue' : 'due'}`, body: billDueLabel(d) });
    }
  });
  const { expense: _mExp } = monthTotals(curMonth);
  const _tBudget = Object.values(state.budgets||{}).reduce((s,v)=>s+(parseFloat(v)||0),0);
  if (_tBudget > 0 && _mExp > _tBudget) {
    notes.push({ type:'warn', icon:'⚠️', title:'Over budget', body:`${fmt(_mExp - _tBudget)} over monthly budget` });
  }
  return notes;
}
function updateDawgBellBadge() {
  const badge = document.getElementById('dawg-bell-badge');
  if (!badge) return;
  const hasAlerts = getDawgNotifications().some(n => n.type !== 'update');
  badge.classList.toggle('hidden', !hasAlerts);
}
function updateDawgTopbar() {
  const acct      = state.accounts.find(a => a.id === currentAccountId);
  const multiAcct = (state.accounts || []).length > 1;
  const name      = acct?.name || 'Account';
  const nameEl    = document.getElementById('dawg-topbar-acct-name');
  const iconEl    = document.getElementById('dawg-topbar-acct-icon');
  const pill      = document.getElementById('dawg-acct-switch');
  const acctsBtn  = document.getElementById('dawg-accts-btn');
  if (nameEl) nameEl.textContent = name;
  if (iconEl) iconEl.innerHTML = _ACCT_SVG[acct?.type] || _ACCT_SVG.checking;
  if (pill) {
    pill.title     = multiAcct ? 'Switch account' : name;
    pill.className = `dawg-acct-pill ${multiAcct ? 'dawg-acct-pill-multi' : 'dawg-acct-pill-solo'}`;
    let arrow = pill.querySelector('.dawg-acct-pill-arrow');
    if (multiAcct && !arrow) {
      pill.insertAdjacentHTML('beforeend', '<span class="dawg-acct-pill-arrow">▾</span>');
    } else if (!multiAcct && arrow) {
      arrow.remove();
    }
  }
  // Always show the accounts grid button — useful even with one account
  if (acctsBtn) acctsBtn.style.display = '';
  updateDawgBellBadge();
}
function toggleDawgAcctDropdown() {
  const panel = document.getElementById('dawg-acct-dropdown');
  if (!panel) return;
  if (!panel.classList.contains('hidden')) {
    panel.classList.add('hidden');
    return;
  }
  // Always position below the fixed topbar
  panel.style.top    = 'calc(var(--topbar-h) + var(--safe-top) + 8px)';
  panel.style.bottom = 'auto';
  const rows = activeAccounts().map(a => {
    const isActive = a.id === currentAccountId;
    return `<button class="dawg-acct-dd-row${isActive ? ' active' : ''}" data-id="${a.id}">
      <span class="dawg-acct-dd-icon">${_ACCT_SVG[a.type] || _ACCT_SVG.checking}</span>
      <span class="dawg-acct-dd-name">${_escHtml(a.name)}</span>
      ${isActive ? '<span class="dawg-acct-dd-check">✓</span>' : ''}
    </button>`;
  }).join('');
  panel.innerHTML = `<div class="dawg-acct-dd-header">ACCOUNTS</div>${rows}`;
  panel.classList.remove('hidden');
  panel.querySelectorAll('.dawg-acct-dd-row').forEach(btn => {
    btn.addEventListener('click', async () => {
      panel.classList.add('hidden');
      if (btn.dataset.id !== currentAccountId) {
        await api.switchAccount(btn.dataset.id, true);
      }
    });
  });
  if (!panel._closeListener) {
    panel._closeListener = e => {
      const navBtn  = document.getElementById('dawg-nav-accts');
      const pillBtn = document.getElementById('dawg-acct-switch');
      if (!panel.contains(e.target) &&
          e.target !== navBtn  && !navBtn?.contains(e.target) &&
          e.target !== pillBtn && !pillBtn?.contains(e.target)) {
        panel.classList.add('hidden');
        document.removeEventListener('click', panel._closeListener);
        panel._closeListener = null;
      }
    };
    setTimeout(() => document.addEventListener('click', panel._closeListener), 10);
  }
}

function toggleDawgBell() {
  const panel = document.getElementById('dawg-bell-panel');
  if (!panel) return;
  const closeBell = () => {
    panel.classList.add('hidden');
    if (panel._closeListener) { document.removeEventListener('click', panel._closeListener); panel._closeListener = null; }
    panel._releaseTrap?.(); panel._releaseTrap = null;
  };
  if (panel.classList.contains('hidden')) {
    const notes = getDawgNotifications();
    panel.innerHTML = `<div class="dawg-notif-header">NOTIFICATIONS</div>` +
      (notes.length
        ? notes.map(n => `<div class="dawg-notif-row"><span class="dawg-notif-icon">${n.icon}</span><div class="dawg-notif-body"><div class="dawg-notif-title">${_escHtml(n.title)}</div><div class="dawg-notif-sub">${_escHtml(n.body)}</div></div></div>`).join('')
        : `<div class="dawg-notif-empty">No new notifications</div>`);
    panel.classList.remove('hidden');
    panel._releaseTrap = _trapFocus(panel, closeBell);
    panel._closeListener = e => {
      if (!panel.contains(e.target) && e.target.id !== 'dawg-bell') closeBell();
    };
    setTimeout(() => document.addEventListener('click', panel._closeListener), 10);
  } else {
    closeBell();
  }
}

function showDashboardLimitMath(kind = 'daily') {
  const m = _latestDashboardLimitMath;
  if (!m) return;
  const daily = kind === 'daily';
  const periods = daily ? m.days : m.weeks;
  const result = daily ? m.perDay : m.perWeek;
  const unit = daily ? `day${periods !== 1 ? 's' : ''}` : `week${periods !== 1 ? 's' : ''}`;
  const available = Math.max(0, m.balance - m.stopAt - m.bills);
  const resultLine = !daily && m.weeklyFromSaved
    ? `<strong style="color:var(--accent);font-size:1rem">${fmt(result)} saved weekly limit</strong><br><span style="color:var(--muted)">Kept from your last positive calculation because the current available amount is ${fmt(available)}.</span>`
    : `${fmt(available)} ÷ ${periods} ${unit} remaining<br><strong style="color:var(--accent);font-size:1rem">= ${fmt(result)}</strong>`;
  const dailyAllowed = Math.round(m.perDay * 100) / 100;
  const dailySpent = Math.round(m.daySpent * 100) / 100;
  const dailyOver = Math.max(0, Math.round((dailySpent - dailyAllowed) * 100) / 100);
  const weeklyAllowed = Math.round(m.weeklyLimit * 100) / 100;
  const weeklySpent = Math.round(m.weeklySpent * 100) / 100;
  const weeklyOver = Math.max(0, Math.round((weeklySpent - weeklyAllowed) * 100) / 100);
  const weeklyLeft = Math.max(0, Math.round((weeklyAllowed - weeklySpent) * 100) / 100);
  const dailyDetail = daily && Number.isFinite(m.daySpent)
    ? `<br><br><strong>${fmt(dailySpent)} spent today of ${fmt(dailyAllowed)} allowed.${dailyOver > 0 ? '<br>'+fmt(dailyOver)+' over the daily allowance.' : ''}</strong>` : '';
  const dailyNote = daily ? `<br><br>This is Weekly’s live daily allowance: remaining monthly spending money divided by days left. It recalculates as your balance changes.${Number.isFinite(m.weeklyLeft) ? `<br><br>Your weekly target is tracked separately: <strong>${weeklyOver > 0 ? fmt(weeklyOver)+' over the weekly limit' : fmt(weeklyLeft)+' left this week'}</strong>. It does not cap the daily allowance.` : ''}` : '';
  const weeklyDetail = !daily && Number.isFinite(m.weeklyLeft)
    ? `<br><br>${fmt(weeklySpent)} spent of ${fmt(weeklyAllowed)}.<br><strong>${weeklyOver > 0 ? fmt(weeklyOver)+' over limit' : fmt(weeklyLeft)+' left this week'}</strong>` : '';
  const mismatch = m.billMismatch
    ? `<br><br><span style="color:var(--warn);font-weight:700">Bills reserve differs:</span> the plan reserves ${fmt(m.bills)}, while the Bills page has ${fmt(m.trackedBills)} still due.`
    : '';
  showConfirmModal({
    title: daily ? 'Daily allowance' : 'Weekly limit',
    extraAction: m.monday && !_isDebtAcct(_currentAcct()) ? {label:'Can I afford it?', run:()=>showPurchasePreview(m)} : null,
    message: `${fmt(m.balance)} balance<br>− ${fmt(m.stopAt)} minimum balance<br>− ${fmt(m.bills)} bills still due<br><strong style="color:var(--text)">= ${fmt(available)} available</strong><br><br>${resultLine}${dailyDetail}${dailyNote}${weeklyDetail}${mismatch}`,
    confirmText: 'Open Planner',
    cancelText: 'Close',
    onConfirm: () => showTab('weekly'),
  });
}

function showDashboardReserveReview() {
  const math = _latestDashboardLimitMath;
  if (!math?.billMismatch) return;
  showConfirmModal({
    title: 'Review bills reserve',
    message: `Your plan reserves <strong class="comparison-value">${fmt(math.bills)}</strong> for bills.<br>Tracked unpaid bills this month total <strong class="comparison-value">${fmt(math.trackedBills)}</strong>.<br><br>Your allowance uses the plan’s reserve. Compare these amounts in Weekly and choose the reserve that fits your plan.`,
    confirmText: 'Open Planner',
    cancelText: 'Close',
    onConfirm: () => showTab('weekly'),
  });
}

function attachDashboardDawg() {
  attachHomeTools();
  document.getElementById('home-payday')?.addEventListener('click',()=>{
    document.querySelector('.overview-more').open=true;
    document.querySelector('.payday-card')?.scrollIntoView({block:'center'});
  });
  attachOverviewSparkline();
  document.getElementById('overview-reserve-review')?.addEventListener('click', showDashboardReserveReview);
  document.querySelectorAll('[data-overview-limit]').forEach(button => button.addEventListener('click', () => showDashboardLimitMath(button.dataset.overviewLimit === 'day' ? 'daily' : 'weekly')));
  const resetLedger = () => { ledgerStatusFilter='all'; ledgerFilter = ''; ledgerCatFilter = ''; ledgerTypeFilter = 'all'; ledgerAllAccounts = false; ledgerDateFrom = ''; ledgerDateTo = ''; ledgerView = 'transactions'; };
  document.querySelectorAll('[data-overview-go]').forEach(button => button.addEventListener('click', () => {
    if (button.dataset.overviewGo === 'ledger') { resetLedger(); if(button.dataset.overviewMonth){const period=dashboardMonthContext(button.dataset.overviewMonth);ledgerDateFrom=period.start;ledgerDateTo=period.end;ledgerFiltersOpen=true;} }
    if (button.dataset.overviewGo === 'bills') billsMonth = button.dataset.overviewMonth || localMonthKey();
    showTab(button.dataset.overviewGo);
  }));
  document.querySelectorAll('[data-overview-txn]').forEach(button => button.addEventListener('click', () => {
    const transaction = state.transactions[Number(button.dataset.overviewTxn)];
    if (!transaction) return;
    resetLedger(); ledgerFilter = String(transaction.description || '').toLowerCase(); ledgerDateFrom = transaction.date; ledgerDateTo = transaction.date;
    ledgerView = isBillTxn(transaction) ? 'bills' : 'transactions'; ledgerFiltersOpen = true; showTab('ledger');
  }));
  document.querySelectorAll('[data-overview-bill]').forEach(button => button.addEventListener('click', () => {
    billsMonth = button.dataset.overviewMonth; showTab('bills');
  }));
  document.querySelectorAll('[data-home-period]').forEach(button => button.addEventListener('click', () => {
    const period = button.dataset.homePeriod; const settings = loadSettings();
    settings.homeSpendPeriod = period; saveSettings(settings); render();
    document.querySelector(`[data-home-period="${period}"]`)?.focus({preventScroll:true});
  }));
  attachGettingStarted();
  document.querySelectorAll('[data-payday-go]').forEach(button => button.addEventListener('click', () => showTab(button.dataset.paydayGo)));
  document.getElementById('dash-open-weekly')?.addEventListener('click', () => showTab('weekly'));
  document.getElementById('dash-open-bills')?.addEventListener('click', () => showTab('bills'));
  document.querySelectorAll('[data-plan-review]').forEach(btn => btn.addEventListener('click', () => showTab('weekly')));
  // Roll the balance hero (and any other [data-countup] stats) to their values
  _runCountUps(document.getElementById('main-content'));
  // Backup reminder banner
  document.getElementById('backup-banner-x')?.addEventListener('click', () => {
    _backupBannerDismissed = true;
    document.getElementById('backup-banner')?.remove();
  });
  document.getElementById('backup-banner-go')?.addEventListener('click', () => {
    _dataToolsView = 'backup';
    showTab('import');
    setTimeout(() => document.getElementById('backup-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 150);
  });
  document.getElementById('dash-reconcile')?.addEventListener('click', showReconcileModal);
  document.getElementById('overview-match-bank')?.addEventListener('click', showReconcileModal);
  document.getElementById('dash-privacy-btn')?.addEventListener('click', toggleAmountsHidden);
  document.querySelectorAll('.limit-info-btn').forEach(btn =>
    btn.addEventListener('click', () => showDashboardLimitMath(btn.dataset.limitKind)));

  // Skinned dashboard: "Details" / "All" / account chip jump to the real pages.
  document.querySelectorAll('[data-sk-go]').forEach(el => {
    el.addEventListener('click', () => showTab(el.dataset.skGo));
  });

  // Daily inspiration — shuffle to a different line. Swaps the text in place
  // rather than re-rendering, so the page doesn't jump under your thumb.
  document.getElementById('inspo-btn')?.addEventListener('click', () => {
    const el = document.getElementById('inspo-text');
    if (!el || INSPO.length < 2) return;
    const cur = _inspoIdx ?? _inspoDailyIdx();
    let next = cur;
    while (next === cur) next = Math.floor(Math.random() * INSPO.length);
    _inspoIdx = next;
    el.classList.remove('inspo-in');
    void el.offsetWidth;                    // restart the fade
    el.textContent = INSPO[next];
    el.classList.add('inspo-in');
    haptic([8]);
  });

  // LOCK TF IN tap glitch
  const _lockinEl = document.querySelector('.dawg-lockin');
  if (_lockinEl) {
    _lockinEl.style.cursor = 'pointer';
    _lockinEl.addEventListener('click', () => {
      _lockinEl.classList.remove('lockin-glitch-tap');
      void _lockinEl.offsetWidth;
      _lockinEl.classList.add('lockin-glitch-tap');
      _lockinEl.addEventListener('animationend', () => _lockinEl.classList.remove('lockin-glitch-tap'), { once: true });
    });
  }

  // Dashboard edit account button (all account types)
  document.getElementById('dash-acct-edit')?.addEventListener('click', () => showAccountEdit(currentAccountId));
  // Retirement dashboard: Add Contribution button
  document.getElementById('ret-dash-add-contrib')?.addEventListener('click', () => showAddContribModal(currentAccountId));

  document.getElementById('dash-layout-btn')?.addEventListener('click', enterDashEditMode);
  document.getElementById('dawg-goto-budgets')?.addEventListener('click',      () => showTab('weekly'));
  document.getElementById('dawg-goto-ledger')?.addEventListener('click',       () => showTab('ledger'));
  document.getElementById('dawg-goto-breakdown')?.addEventListener('click',    () => showTab('breakdown'));
  document.getElementById('dawg-goto-goals')?.addEventListener('click',        () => showTab('goals'));
  document.getElementById('dawg-goto-txns')?.addEventListener('click',         () => showTab('ledger'));
  // New tile nav buttons
  document.getElementById('dawg-goto-bills')?.addEventListener('click',        () => showTab('bills'));
  document.getElementById('dawg-goto-debt')?.addEventListener('click',         () => showTab('debt'));
  document.getElementById('dawg-goto-weekly')?.addEventListener('click',       () => showTab('weekly'));
  document.getElementById('dawg-goto-budgets-page')?.addEventListener('click', () => showTab('budgets'));
  // Quick Add tile buttons — pre-select expense or income type
  document.getElementById('dawg-qa-expense')?.addEventListener('click', () => { _quickAddType = 'expense'; showTab('add'); });
  document.getElementById('dawg-qa-income')?.addEventListener('click',  () => { _quickAddType = 'income';  showTab('add'); });
  document.getElementById('gambling-log-loss')?.addEventListener('click', () => {
    _quickAddType = 'expense'; _quickAddCategory = 'Gambling'; showTab('add');
  });
  document.getElementById('gambling-log-win')?.addEventListener('click', () => {
    _quickAddType = 'income'; _quickAddCategory = 'Gambling'; showTab('add');
  });

  document.getElementById('dash-month-select')?.addEventListener('change',event=>{
    const period=dashboardMonthContext(event.target.value);
    dashMonth=period.month; render();
  });
  document.getElementById('dash-month-current')?.addEventListener('click',()=>{dashMonth=localMonthKey();render();});
  // Month navigator
  document.getElementById('dash-month-prev')?.addEventListener('click', () => {
    if(dashMonth <= '1900-01')return;
    const yr = parseInt(dashMonth.slice(0,4)), mo = parseInt(dashMonth.slice(5,7));
    const d  = new Date(yr, mo - 2, 1); // mo-1 for 0-index, then -1 more for previous month
    dashMonth = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2,'0');
    render();
  });
  document.getElementById('dash-month-next')?.addEventListener('click', () => {
    const now = localMonthKey();
    if (dashMonth >= now) return;
    const yr = parseInt(dashMonth.slice(0,4)), mo = parseInt(dashMonth.slice(5,7));
    const d  = new Date(yr, mo, 1); // mo already 0-indexed offset by +1 = next month
    dashMonth = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2,'0');
    render();
  });

  // Sparkline — clip to end of browsed month when navigating past months
  const _isPastSpark = dashMonth < localMonthKey();
  const _sparkMaxDate = _isPastSpark ? (() => {
    const [sy, sm] = dashMonth.split('-').map(Number);
    return new Date(sy, sm, 0).toISOString().split('T')[0];
  })() : null;
  let _dawgSpark = null;
  function buildSparkline(range) {
    const canvas = document.getElementById('dawg-sparkline');
    if (!canvas) return;
    const _sparkWrap = canvas.closest('.dawg-sparkline-wrap');
    if (_dawgSpark) { _dawgSpark.destroy(); _dawgSpark = null; _dawgSparkGlobal = null; }
    const { labels, data } = getDawgSparklineData(range, _sparkMaxDate);
    if (!data.length) { _sparkWrap?.classList.add('chart-ready'); return; }
    const ctx  = canvas.getContext('2d');
    const grad = ctx.createLinearGradient(0, 0, 0, canvas.offsetHeight||80);
    // Debt sparkline: red when high balance, yellow mid, green when low
    const _spAcct    = state.accounts.find(a => a.id === currentAccountId);
    const _spIsDebt  = _spAcct?.type === 'credit' || _spAcct?.type === 'loan';
    let _sparkClrRgb, _sparkClr;
    if (_spIsDebt) {
      let _spInc = 0, _spExp = 0;
      for (const t of state.transactions) { if (t.type==='income') _spInc+=t.amount; else _spExp+=t.amount; }
      const _spBal   = Math.max(0,(state.startingBalance||0)+_spExp-_spInc);
      const _spLimit = parseFloat(_spAcct?.credit_limit||0) || parseFloat(state.startingBalance||0) || 1;
      const _spRatio = Math.min(_spBal/_spLimit,1);
      if (_spRatio > 0.5) { _sparkClrRgb='220,50,50';  _sparkClr='#dc3232'; }
      else if (_spRatio > 0.25) { _sparkClrRgb='220,160,40'; _sparkClr='#dca028'; }
      else { _sparkClrRgb='50,200,80'; _sparkClr='#32c850'; }
    } else {
      const _spBalDate = _sparkMaxDate || today();
      const _spCurBal  = balanceAsOf(_spBalDate);
      if (_spCurBal < 0) {
        _sparkClrRgb = '220,50,50';
        _sparkClr    = getComputedStyle(document.documentElement).getPropertyValue('--danger').trim() || '#dc3232';
      } else {
        _sparkClrRgb = '98,184,152';
        _sparkClr    = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim();
      }
    }
    if (typeof _sparkClr === 'string') {
      const rgb = _rgb(_sparkClr);
      if (rgb) _sparkClrRgb = `${rgb.r},${rgb.g},${rgb.b}`;
    }
    // VS Code theme: multi-color horizontal gradient line
    const _vsTheme = (loadSettings().theme) || 'dark';
    if (_vsTheme === 'vscode' && !_spIsDebt) {
      const _vsW = canvas.offsetWidth || 300;
      const _vsGrad = ctx.createLinearGradient(0, 0, _vsW, 0);
      _vsGrad.addColorStop(0,    '#569cd6');
      _vsGrad.addColorStop(0.35, '#4ec9b0');
      _vsGrad.addColorStop(0.7,  '#c586c0');
      _vsGrad.addColorStop(1,    '#9cdcfe');
      _sparkClr    = _vsGrad;
      _sparkClrRgb = '86,156,214';
    }
    grad.addColorStop(0, `rgba(${_sparkClrRgb},.28)`);
    grad.addColorStop(1, `rgba(${_sparkClrRgb},0)`);

    // Horizontal gradient for the line: fades from transparent on left → full color on right
    const _lineGrad = ctx.createLinearGradient(0, 0, canvas.offsetWidth || 300, 0);
    _lineGrad.addColorStop(0,   `rgba(${_sparkClrRgb}, 0.05)`);
    _lineGrad.addColorStop(0.3, `rgba(${_sparkClrRgb}, 0.25)`);
    _lineGrad.addColorStop(1,   `rgba(${_sparkClrRgb}, 1)`);
    // For VS Code theme the line uses a multi-color gradient; keep the string for the dot
    const _sparkClrStr = (typeof _sparkClr === 'string') ? _sparkClr : `rgb(${_sparkClrRgb})`;

    const _DRAW_MS = 2200;  // ms per left→right pass
    const _easeIO  = t => t < 0.5 ? 2*t*t : -1+(4-2*t)*t;

    const _MON_ABBR = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
    const _pulsePlugin = {
      id: 'dawgPulse',
      afterInit(chart) {
        chart._drawPhase = _reduceMotion() ? 1 : 0;
        if (_reduceMotion()) return;
        let _lastTs = null;
        const tick = ts => {
          if (!chart.canvas?.isConnected) return;
          const dt = _lastTs ? Math.min(ts - _lastTs, 60) : 0;
          _lastTs  = ts;
          // Continuous 0→1 cycle, wraps seamlessly
          chart._drawPhase = (chart._drawPhase + dt / _DRAW_MS) % 1;
          chart.draw();
          chart._pulseRaf = requestAnimationFrame(tick);
        };
        chart._pulseRaf = requestAnimationFrame(tick);
      },
      afterDraw(chart) {
        const meta = chart.getDatasetMeta(0);
        if (!meta?.data?.length) return;
        const { chartArea, ctx: c } = chart;
        const raw     = chart._drawPhase ?? 0;
        const phase   = _easeIO(raw);
        const revealX = chartArea.left + (chartArea.right - chartArea.left) * phase;
        const h       = (chartArea.bottom - chartArea.top) + 12;
        const y0      = chartArea.top - 6;

        // Month boundary markers — subtle vertical hairlines with month label
        // labels are "MM-DD" strings; draw a marker wherever the month number changes
        const pts = meta.data;
        if (labels.length > 1) {
          let prevMo = labels[0].slice(0, 2);
          for (let i = 1; i < labels.length; i++) {
            const mo = labels[i].slice(0, 2);
            if (mo !== prevMo && pts[i]) {
              const mx = pts[i].getProps(['x'], true).x;
              // Hairline
              c.save();
              c.strokeStyle = 'rgba(255,255,255,.09)';
              c.lineWidth = 1;
              c.setLineDash([3, 5]);
              c.beginPath();
              c.moveTo(mx, chartArea.top);
              c.lineTo(mx, chartArea.bottom);
              c.stroke();
              // Month label
              const moIdx = parseInt(mo, 10) - 1;
              c.font = '500 9px "Plus Jakarta Sans", sans-serif';
              c.fillStyle = 'rgba(110,110,115,.7)';
              c.textAlign = 'center';
              c.fillText(_MON_ABBR[moIdx] || mo, mx, chartArea.bottom + 10);
              c.restore();
            }
            prevMo = mo;
          }
        }

        // Overwrite effect: fade the undrawn right portion proportional to how far
        // through the pass we are — new line overwrites old, old slowly ghosts away
        c.save();
        c.globalCompositeOperation = 'destination-out';
        c.globalAlpha = raw;
        c.fillRect(revealX, y0, (chartArea.right - revealX) + 6, h);
        c.restore();

        // Dot at the current draw tip
        const total = pts.length - 1;
        const pos   = phase * total;
        const i0    = Math.max(0, Math.min(Math.floor(pos), total - 1));
        const frac  = pos - i0;
        const p0    = pts[i0].getProps(['x','y'], true);
        const p1    = pts[Math.min(i0+1, total)].getProps(['x','y'], true);
        const dotX  = p0.x + frac*(p1.x - p0.x);
        const dotY  = p0.y + frac*(p1.y - p0.y);

        c.save();
        c.globalAlpha = 1;
        c.shadowColor = _sparkClrStr;
        c.shadowBlur  = 5;
        c.beginPath(); c.arc(dotX, dotY, 2.4, 0, Math.PI*2);
        c.fillStyle = _sparkClrStr; c.fill();
        c.restore();
      },
      beforeDestroy(chart) {
        if (chart._pulseRaf) { cancelAnimationFrame(chart._pulseRaf); chart._pulseRaf = null; }
      }
    };
    _withChart(() => {
    if (!document.body.contains(canvas) || (document.getElementById('home-chart') && !document.getElementById('home-chart').open) || document.querySelector('.overview-more:not([open])')) return;
    if (!canvas.getContext || !canvas.getContext('2d')) return;  // canvas can't yield a 2D context yet
    Chart.getChart(canvas)?.destroy();   // clear any chart left on this canvas before reusing it
    _dawgSpark = _dawgSparkGlobal = new Chart(canvas, {
      type:'line',
      data:{ labels, datasets:[{ data, borderColor:_lineGrad, borderWidth:2, pointRadius:0, tension:0.4, fill:true, backgroundColor:grad }] },
      plugins:[_pulsePlugin],
      options:{
        responsive:true, maintainAspectRatio:false,
        layout:{ padding:{ bottom:14 } },
        plugins:{ legend:{display:false}, tooltip:{enabled:false} },
        scales:{ x:{display:false}, y:{display:false} },
        animation:{ duration:0 }   // plugin drives all animation
      }
    });
    _sparkWrap?.classList.add('chart-ready');
    });
  }
  document.querySelectorAll('.dawg-tbtn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.dawg-tbtn').forEach(b => b.classList.remove('dawg-tbtn-active'));
      btn.classList.add('dawg-tbtn-active');
      _moveTbtnPill();
      buildSparkline(btn.dataset.range);
    });
  });
  // Default to ALL so the graph shows the full balance history as one continuous line
  document.querySelectorAll('.dawg-tbtn').forEach(b =>
    b.classList.toggle('dawg-tbtn-active', b.dataset.range === 'all'));
  requestAnimationFrame(_moveTbtnPill);
  const history = document.getElementById('home-chart');
  if (history) history.addEventListener('toggle', () => {
    if (history.open) { buildSparkline(document.querySelector('.dawg-tbtn-active')?.dataset.range || 'all'); requestAnimationFrame(_moveTbtnPill); }
    else if (_dawgSpark) { _dawgSpark.destroy(); _dawgSpark = null; _dawgSparkGlobal = null; }
  });
  else buildSparkline('all');
  document.querySelector('.overview-more')?.addEventListener('toggle', event => {
    if (event.currentTarget.open && history?.open) {
      buildSparkline(document.querySelector('.dawg-tbtn-active')?.dataset.range || 'all');
      requestAnimationFrame(_moveTbtnPill);
    } else if (!event.currentTarget.open && _dawgSpark) {
      _dawgSpark.destroy(); _dawgSpark = null; _dawgSparkGlobal = null;
    }
  });

}

// Slide the segmented-control pill under the active range button (per container)
function _moveTbtnPill() {
  document.querySelectorAll('.dawg-time-btns').forEach(c => {
    const pill = c.querySelector('.dawg-tbtn-pill');
    const act  = c.querySelector('.dawg-tbtn-active');
    if (pill && act) { pill.style.left = act.offsetLeft + 'px'; pill.style.width = act.offsetWidth + 'px'; }
  });
}

// ── Fast-add bottom sheet ──────────────────────────────────────────────────
function _showFastAdd() {
  if (document.getElementById('fast-add-sheet')) return;
  const cats     = getCategoriesByUsage();
  const todayStr = today();
  const accounts = activeAccounts();
  const multiAcct = accounts.length > 1;
  const tmpls    = getCommonTemplates();

  // Account chips for a picker; `selId` is highlighted (null = none selected yet)
  const acctChips = (selId) => accounts.map(a =>
    `<button class="fas-acct-chip${a.id === selId ? ' fas-acct-active' : ''}" data-acct="${a.id}">${_escHtml(a.name)}</button>`
  ).join('');

  const overlay = document.createElement('div');
  overlay.id        = 'fast-add-overlay';
  overlay.className = 'fast-add-overlay';

  overlay.innerHTML = `
    <div id="fast-add-sheet" class="fast-add-sheet">
      <div class="fas-grabber" aria-hidden="true"></div><div class="fas-header"><h2 id="fas-title">Add transaction</h2><button type="button" id="fas-close" aria-label="Close add transaction">×</button></div><div class="fas-body">
      <div class="fas-type-row">
        <button class="fas-type-btn fas-expense-active" data-type="expense">Expense</button>
        <button class="fas-type-btn" data-type="income">Income</button>
        ${multiAcct ? `<button class="fas-type-btn" data-type="transfer">Transfer</button>` : ''}
      </div>
      ${tmpls.length ? `
      <div class="fas-field" id="fas-tmpl-field">
        <label class="fas-label">Frequent</label>
        <div class="fas-cats" id="fas-tmpls">
          ${tmpls.map((t, i) => `<button class="tmpl-chip" data-tmpl="${i}">
            <span class="cat-dot" style="background:${catColor(t.category, '#9896a4')}"></span>
            <span class="tmpl-chip-lbl">${_escHtml(t.description || t.category)}</span>
            <span class="tmpl-chip-amt">${fmt(t.amount)}</span>
          </button>`).join('')}
        </div>
      </div>` : ''}
      <div class="fas-amount-row">
        <span class="fas-currency">$</span>
        <input type="number" id="fas-amount" class="fas-amount-input" placeholder="0.00"
               inputmode="decimal" step="0.01" min="0" enterkeyhint="next" aria-label="Amount in dollars" aria-describedby="fas-error" autocomplete="off">
      </div>
      <div class="fas-field"><label class="fas-label" for="fas-desc">Description</label><input type="text" id="fas-desc" class="fas-desc-input" placeholder="Optional description" enterkeyhint="done" autocomplete="off"></div>
      ${multiAcct ? `
      <div class="fas-field">
        <label class="fas-label" id="fas-from-label">Account</label>
        <div class="fas-accts" id="fas-from-accts">${acctChips(currentAccountId)}</div>
      </div>
      <div class="fas-field" id="fas-to-field" style="display:none">
        <label class="fas-label">To account</label>
        <div class="fas-accts" id="fas-to-accts">${acctChips(null)}</div>
      </div>` : ''}
      <div class="fas-field" id="fas-cat-field">
        <label class="fas-label">Category</label>
        <div class="fas-cats" id="fas-cats">
          ${cats.map((c, i) => `<button class="fas-cat-chip${i === 0 ? ' fas-cat-active' : ''}" data-cat="${_escHtml(c)}">${_escHtml(c)}</button>`).join('')}
        </div>
      </div>
      <label class="fas-pending" id="fas-pending-row"><input type="checkbox" id="fas-pending"> Pending purchase</label>
      </div><div class="fas-footer"><p id="fas-error" class="form-status" aria-live="polite"></p><button id="fas-submit" class="fas-submit-btn btn-primary">Add transaction</button></div>
    </div>`;

  document.body.appendChild(overlay);
  overlay.querySelector('#fast-add-sheet').setAttribute('aria-labelledby','fas-title');
  // The keyboard opens only after a user chooses an input. Keep the footer
  // inside the visible viewport, including keyboards that overlay the layout.
  const viewport = window.visualViewport;
  let viewportFrame;
  function fitViewport() {
    overlay.style.setProperty('--fas-viewport-top', (viewport?.offsetTop || 0)+'px');
    overlay.style.setProperty('--fas-viewport-height', (viewport?.height || window.innerHeight)+'px');
    cancelAnimationFrame(viewportFrame);
    viewportFrame=requestAnimationFrame(()=>{
      const active=document.activeElement;
      if(active?.matches('input') && overlay.contains(active)) active.scrollIntoView({block:'nearest'});
    });
  }
  fitViewport();
  viewport?.addEventListener('resize',fitViewport);
  viewport?.addEventListener('scroll',fitViewport);
  window.addEventListener('resize',fitViewport);
  const releaseFocus=manageModalFocus(overlay,overlay.querySelector('#fas-close'),()=>close());
  overlay.querySelector('#fas-close').addEventListener('click',()=>close());
  overlay.querySelector('#fas-amount').addEventListener('keydown',event=>{
    if(event.key==='Enter') {event.preventDefault();overlay.querySelector('#fas-desc').focus();}
  });

  let selType    = 'expense';
  let selCat     = cats[0];
  let catTouched = false;   // true once you pick a category yourself
  let fromAcct = currentAccountId;
  let toAcct   = null;

  function applyType(type) {
    selType = type;
    overlay.querySelector('#fas-pending-row').hidden = type !== 'expense';
    overlay.querySelectorAll('.fas-type-btn').forEach(b =>
      b.classList.remove('fas-expense-active','fas-income-active','fas-transfer-active'));
    const cls = type === 'income' ? 'fas-income-active' : type === 'transfer' ? 'fas-transfer-active' : 'fas-expense-active';
    overlay.querySelector(`.fas-type-btn[data-type="${type}"]`)?.classList.add(cls);
    const isXfer = type === 'transfer';
    const toField  = overlay.querySelector('#fas-to-field');
    const catField = overlay.querySelector('#fas-cat-field');
    if (toField)  toField.style.display  = isXfer ? '' : 'none';
    if (catField) catField.style.display = isXfer ? 'none' : '';
    const fromLabel = overlay.querySelector('#fas-from-label');
    if (fromLabel) fromLabel.textContent = isXfer ? 'From account' : 'Account';
    overlay.querySelector('#fas-submit').textContent = isXfer ? 'Transfer' : 'Add transaction';
  }

  overlay.querySelectorAll('.fas-type-btn').forEach(btn =>
    btn.addEventListener('click', () => applyType(btn.dataset.type)));

  overlay.querySelectorAll('.fas-cat-chip').forEach(chip => {
    chip.addEventListener('click', () => {
      overlay.querySelectorAll('.fas-cat-chip').forEach(c => c.classList.remove('fas-cat-active'));
      chip.classList.add('fas-cat-active');
      selCat = chip.dataset.cat;
      catTouched = true;   // a manual pick wins; stop auto-categorizing
    });
  });

  // Auto-suggest a category from the description, same as the Add Entry page:
  // your own history first, then the built-in merchant hints. Expense only, and
  // never once you've picked a category yourself.
  const pickCat = (cat) => {
    const chip = [...overlay.querySelectorAll('.fas-cat-chip')].find(c => c.dataset.cat === cat);
    if (!chip) return;
    overlay.querySelectorAll('.fas-cat-chip').forEach(c => c.classList.remove('fas-cat-active'));
    chip.classList.add('fas-cat-active');
    selCat = cat;
    try { chip.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' }); } catch (e) {}
  };
  const autoCat = () => {
    if (catTouched || selType !== 'expense') return;
    const guess = _guessCategory(overlay.querySelector('#fas-desc')?.value.trim(), 'expense', null, fromAcct);
    if (guess && (guess !== 'Other' || categoryRule(_fasDesc.value,fromAcct))) pickCat(guess);
  };
  const _fasDesc = overlay.querySelector('#fas-desc');
  _fasDesc?.addEventListener('input', _debounce(autoCat, 350));
  _fasDesc?.addEventListener('blur', autoCat);

  // Account pickers (from / to)
  const wireAccts = (containerId, onPick) => {
    overlay.querySelectorAll(`#${containerId} .fas-acct-chip`).forEach(chip => {
      chip.addEventListener('click', () => {
        overlay.querySelectorAll(`#${containerId} .fas-acct-chip`).forEach(c => c.classList.remove('fas-acct-active'));
        chip.classList.add('fas-acct-active');
        onPick(chip.dataset.acct);
      });
    });
  };
  wireAccts('fas-from-accts', id => { fromAcct = id; autoCat(); });
  wireAccts('fas-to-accts',   id => { toAcct = id; });

  // "Frequent" template chips — tap to pre-fill amount / category / description
  overlay.querySelectorAll('#fas-tmpls .tmpl-chip').forEach(chip => {
    chip.addEventListener('click', () => {
      const t = tmpls[+chip.dataset.tmpl];
      if (!t) return;
      applyType('expense');
      const amtEl = overlay.querySelector('#fas-amount');
      if (amtEl) amtEl.value = t.amount;
      const descEl = overlay.querySelector('#fas-desc');
      if (descEl) descEl.value = t.description || '';
      selCat     = t.category;
      catTouched = true;   // the habit carries its own category — don't second-guess it
      overlay.querySelectorAll('.fas-cat-chip').forEach(c =>
        c.classList.toggle('fas-cat-active', c.dataset.cat === t.category));
      // If the habit's category isn't one of the rendered chips (e.g. a custom /
      // imported category), add it so the selection is actually visible.
      if (![...overlay.querySelectorAll('.fas-cat-chip')].some(c => c.dataset.cat === t.category)) {
        const catBox = overlay.querySelector('#fas-cats');
        if (catBox) {
          const nc = document.createElement('button');
          nc.className = 'fas-cat-chip fas-cat-active';
          nc.dataset.cat = t.category;
          nc.textContent = t.category;
          nc.addEventListener('click', () => {
            overlay.querySelectorAll('.fas-cat-chip').forEach(c => c.classList.remove('fas-cat-active'));
            nc.classList.add('fas-cat-active');
            selCat = nc.dataset.cat;
            catTouched = true;
          });
          catBox.prepend(nc);
        }
      }
      overlay.querySelectorAll('#fas-tmpls .tmpl-chip').forEach(c => c.classList.remove('tmpl-chip-active'));
      chip.classList.add('tmpl-chip-active');
      haptic([8]);
    });
  });

  // Push a history entry so the phone/browser back button closes the sheet
  // instead of leaving the page. close(fromPop=true) is called by the popstate
  // handler (the entry is already consumed); otherwise we pop it ourselves.
  history.pushState({ dawgSheet: true }, '');
  let _closing = false;
  function close(fromPop) {
    if (_closing) return;
    _closing = true;
    viewport?.removeEventListener('resize',fitViewport);
    viewport?.removeEventListener('scroll',fitViewport);
    window.removeEventListener('resize',fitViewport);
    cancelAnimationFrame(viewportFrame);
    releaseFocus();
    overlay.classList.add('fast-add-out');
    setTimeout(() => overlay.remove(), 260);
    if (!fromPop) {
      try { if (history.state && history.state.dawgSheet) history.back(); } catch (e) {}
    }
  }
  overlay._closeFromPop = () => close(true);
  overlay.addEventListener('click', e => { if (e.target === overlay) close(); });

  overlay.querySelector('#fas-submit').addEventListener('click', async event => {
    const submit=event.currentTarget;if(submit.disabled)return;submit.disabled=true;
    try {
    const amount = parseFloat(overlay.querySelector('#fas-amount').value);
    const error=overlay.querySelector('#fas-error');
    error.textContent='';
    if (!Number.isFinite(amount) || amount <= 0) { error.textContent='Enter an amount greater than zero.'; return; }
    overlay.querySelector('#fas-desc').blur();
    const desc = overlay.querySelector('#fas-desc').value.trim();

    if (selType === 'transfer') {
      if (!toAcct || toAcct === fromAcct) {
        error.textContent='Choose a different destination account.';
        const toField = overlay.querySelector('#fas-to-field');
        toField?.classList.add('fas-shake');
        setTimeout(() => toField?.classList.remove('fas-shake'), 450);
        return;
      }
      const toA = accounts.find(a => a.id === toAcct);
      const frA = accounts.find(a => a.id === fromAcct);
      const toIsDebt = toA && (toA.type === 'credit' || toA.type === 'loan');
      const stamp = Date.now();
      // Money leaves the source (excluded from weekly spend — it's a move, not spending)
      _postTxnToAccount(fromAcct, {
        type: 'expense', amount, date: todayStr, category: 'Transfer',
        description: (toIsDebt ? 'Payment → ' : 'Transfer → ') + (toA?.name || 'Other'),
        account: fromAcct, ts: stamp, excludeFromBudget: true, _xfer: 1,
      });
      // Money arrives at the destination — for a credit/loan this reduces what's owed
      _postTxnToAccount(toAcct, {
        type: 'income', amount, date: todayStr, category: toIsDebt ? 'Payment' : 'Transfer',
        description: (toIsDebt ? 'Payment ← ' : 'Transfer ← ') + (frA?.name || 'Other'),
        account: toAcct, ts: stamp + 1, _xfer: 1,
      });
      if (fromAcct === currentAccountId || toAcct === currentAccountId) await autoUpdateWeeklyPlan();
      haptic([10]);
      showTransfer(amount, desc || (toA?.name || ''));
      close(); render(); return;
    }

    const finalDesc = desc || (selType === 'income' ? 'Income' : selCat);
    // Keep payouts in the tracker even when no wagers/losses have been logged.
    const incomeCategory = ['gambling', 'redeem', 'redeemed', 'redemption'].includes(String(selCat).trim().toLowerCase()) ? String(selCat).trim()
      : isRefundIncome({ type: 'income', category: selCat, description: finalDesc })
        ? 'Refund' : 'Income';
    const t = {
      type: selType, amount,
      description: finalDesc,
      category: selType === 'income' ? incomeCategory : selCat,
      account: fromAcct,
      date: todayStr,
      ts: Date.now(),
    };
    if (selType === 'expense') t.status = overlay.querySelector('#fas-pending').checked ? 'pending' : 'posted';
    if(possibleDuplicate(entryHistory(fromAcct),t)) {
      overlay.inert=true;
      let proceed;
      try {
        proceed=await confirmAsync({title:'Possible duplicate',
          message:`A similar ${_escHtml(finalDesc)} entry for ${fmt(amount)} already exists. Add it again?`,
          confirmText:'Add anyway',cancelText:'Cancel'});
      } finally { overlay.inert=false; }
      if(!proceed || _closing) {error.textContent='Cancelled — duplicate not added.'; return;}
    }
    appendAccountTransactions(fromAcct,[t]);
    if (fromAcct === currentAccountId) {
      await autoUpdateWeeklyPlan();
      refreshLedgerUndoStorage();
    }
    haptic([10]);
    if (selType === 'expense') { showRobbery(amount, finalDesc, fromAcct, selCat); checkRoast(selCat); checkSpendingAlert(selCat); }
    else showPayday(amount, finalDesc, fromAcct, incomeCategory);
    close();
    render();
    showAddedUndo();
    } catch(error) { overlay.querySelector('#fas-error').textContent=error.message || 'The entry could not be saved.'; }
    finally { if(!_closing)submit.disabled=false; }
  });
}

function attachHandlers() {
  attachFinanceTools();
  attachReviews();
  switch (currentTab) {
    case 'dashboard':
      attachDashboardDawg();
      break;
    case 'add':       attachAdd();       break;
    case 'ledger':    attachLedger();    break;
    case 'weekly':    attachWeekly(); calcWeekly(); break;
    case 'bills':     attachBills();     break;
    case 'insights':  attachInsights();  break;
    case 'breakdown': attachBreakdown(); break;
    case 'report':    attachReport();    break;
    case 'debt':      attachDebt();      break;
    case 'goals':     attachGoals();     break;
    case 'import':    attachImport();    break;
    case 'budgets':     attachBudgets();     break;
    case 'challenges':  attachChallenges();  break;
    case 'retirement':  attachRetirement();  break;
    case 'accounts':    attachAccounts();    break;
    case 'notes':     attachNotes();     break;
    case 'settings':  attachSettings();  break;
    case 'about':     attachAbout();     break;
  }
}

async function autoUpdateWeeklyPlan() {
  const wp = state.weekly_plan;
  if (!wp) return;
  const liveBalance = balanceAsOf(today());
  const bills    = weeklyBillsReserve(wp);
  const stopAt   = parseFloat(wp.stop_at || 0) || 0;
  const now      = new Date(); now.setHours(0,0,0,0);
  const monday   = new Date(now); monday.setDate(now.getDate() - (now.getDay() === 0 ? 6 : now.getDay() - 1));
  const { daysLeft: days, weeksLeft: weeks } = monthWindow(now, monday);  // month-based, matches planner
  const available = Math.max(0, liveBalance - stopAt - bills);
  const perWeek  = dynamicSpendingLimit(liveBalance, stopAt, bills, weeks);
  const perDay   = dynamicSpendingLimit(liveBalance, stopAt, bills, days);
  // budget_per_week/day = the committed limit — only updated when budget is positive,
  // so it survives when the user dips into their buffer (available = 0).
  const budgetPerWeek = available > 0 ? perWeek : (parseFloat(wp.budget_per_week) || parseFloat(wp.per_week) || 0);
  const budgetPerDay  = available > 0 ? perDay  : (parseFloat(wp.budget_per_day)  || parseFloat(wp.per_day)  || 0);
  // per_week/per_day always store the last known positive limit — never 0 — so the
  // fallback chain in _getLimit and calcWeekly can always recover the committed budget.
  await api.saveWeeklyPlan({ ...wp, per_week: budgetPerWeek, per_day: budgetPerDay, budget_per_week: budgetPerWeek, budget_per_day: budgetPerDay });
}

function attachAdd() {
  function updateEntryDetails() {
    const type=document.querySelector('input[name="etype"]:checked')?.value || 'expense';
    const account=document.getElementById('add-acct')?.selectedOptions[0]?.textContent || 'Account';
    const date=document.getElementById('add-date')?.value;
    const parts=[account];
    if(type==='transfer') parts.push('to '+(document.getElementById('add-to-acct')?.selectedOptions[0]?.textContent || 'account'));
    else if(document.getElementById('split-toggle')?.checked) parts.push('Split categories');
    if(type==='expense') parts.push(document.querySelector('input[name="purchase-status"]:checked')?.value === 'pending' ? 'Pending' : 'Posted');
    if(date && date!==today()) parts.push(date);
    if(document.getElementById('add-recurring')?.checked)parts.push('Repeats monthly');
    const summary=document.getElementById('entry-details-summary');
    if(summary)summary.textContent=parts.filter(Boolean).join(' · ');
  }
  document.getElementById('entry-form')?.addEventListener('submit',event=>{event.preventDefault();document.getElementById('add-btn')?.click();});
  for(const event of ['input','change']) document.getElementById('entry-form')?.addEventListener(event,updateEntryDetails);
  document.getElementById('add-amount')?.addEventListener('keydown',event=>{
    if(event.key!=='Enter'||event.isComposing)return;
    event.preventDefault();
    const transfer=document.querySelector('input[name="etype"]:checked')?.value==='transfer';
    if(transfer)document.getElementById('add-options').open=true;
    document.getElementById(transfer?'add-to-acct':'add-desc')?.focus();
  });
  document.getElementById('add-return-review')?.addEventListener('click', returnToBankReview);
  document.querySelectorAll('[data-entry-option]').forEach(button => button.addEventListener('click', () => {
    document.getElementById('add-options').open = true;
    const option=document.getElementById(button.dataset.entryOption);
    if (option) { option.checked=true; option.dispatchEvent(new Event('change',{bubbles:true})); option.focus(); }
  }));
  // Pre-select type if arriving from Quick Add tile
  if (_quickAddType) {
    const radio = document.querySelector(`input[name="etype"][value="${_quickAddType}"]`);
    if (radio) { radio.checked = true; radio.dispatchEvent(new Event('change', { bubbles: true })); }
    _quickAddType = null;
  }
  if (_quickAddCategory) {
    const cat = document.getElementById('add-cat');
    if (cat && [...cat.options].some(o => o.value === _quickAddCategory)) {
      cat.value = _quickAddCategory;
      cat._userTouched = true;
    }
    _quickAddCategory = null;
  }

  // ── "Frequent" template chips — tap to pre-fill (expenses only) ───────────
  document.querySelectorAll('#add-tmpl-chips .tmpl-chip').forEach(chip => {
    chip.addEventListener('click', () => {
      const t = getCommonTemplates()[+chip.dataset.tmpl];
      if (!t) return;
      const expRadio = document.querySelector('input[name="etype"][value="expense"]');
      if (expRadio && !expRadio.checked) { expRadio.checked = true; expRadio.dispatchEvent(new Event('change', { bubbles: true })); }
      const amtEl = document.getElementById('add-amount');
      if (amtEl) amtEl.value = t.amount;
      const descEl = document.getElementById('add-desc');
      if (descEl) descEl.value = t.description || '';
      const catEl = document.getElementById('add-cat');
      if (catEl) {
        catEl._userTouched = true;  // don't let auto-categorize override the chip
        if ([...catEl.options].some(o => o.value === t.category)) {
          catEl.value = t.category;
          const ci = document.getElementById('add-cat-custom');
          if (ci) ci.style.display = 'none';
        } else {
          catEl.value = '__custom__';
          const ci = document.getElementById('add-cat-custom');
          if (ci) { ci.style.display = ''; ci.value = t.category; }
        }
      }
      document.querySelectorAll('#add-tmpl-chips .tmpl-chip').forEach(c => c.classList.remove('tmpl-chip-active'));
      chip.classList.add('tmpl-chip-active');
      updateEntryDetails();
      if (amtEl) { amtEl.focus(); amtEl.select(); }  // ready to tweak today's price
      haptic([8]);
    });
  });

  // ── split helpers ───────────────────────────────────────────────────────
  const cats = getCategories();
  if (!_splitRows.length) {
    _splitRows = [{ cat: cats[0], amount: '' }, { cat: cats[0], amount: '' }];
  }

  function updateSplitSummary() {
    const total     = parseFloat(document.getElementById('add-amount')?.value || 0);
    const allocated = _splitRows.reduce((s, r) => s + (parseFloat(r.amount) || 0), 0);
    const rem       = +(total - allocated).toFixed(2);
    const el        = document.getElementById('split-summary');
    if (!el) return;
    if (total > 0) {
      const done = Math.abs(rem) < 0.005;
      el.textContent = done
        ? `✓ ${fmt(allocated)} of ${fmt(total)} — fully split`
        : rem > 0
          ? `${fmt(allocated)} split · ${fmt(rem)} remaining`
          : `Over-allocated by ${fmt(-rem)}`;
      el.style.color = done ? 'var(--success)' : 'var(--warn)';
    } else { el.textContent = ''; }
  }

  function renderSplitRows() {
    const container = document.getElementById('split-rows-container');
    if (!container) return;
    container.innerHTML = _splitRows.map((row, i) => `
      <div class="split-row" style="display:flex;gap:6px;margin-bottom:6px;align-items:center">
        <select class="form-input split-cat" data-idx="${i}" style="flex:1;padding:6px 8px;font-size:13px">
          ${cats.map(c => `<option${c === row.cat ? ' selected' : ''}>${_escHtml(c)}</option>`).join('')}
        </select>
        <input type="number" class="form-input split-amount" data-idx="${i}"
          value="${row.amount}" placeholder="$0.00" step="0.01" min="0" inputmode="decimal"
          style="width:92px;padding:6px 8px;font-size:13px">
        ${_splitRows.length > 2 ? `<button type="button" class="btn-xs btn-danger split-del-row" data-idx="${i}"
          style="flex-shrink:0">✕</button>` : ''}
      </div>`).join('');
    updateSplitSummary();
    container.querySelectorAll('.split-cat').forEach(sel => {
      sel.addEventListener('change', () => { _splitRows[+sel.dataset.idx].cat = sel.value; });
    });
    container.querySelectorAll('.split-amount').forEach(inp => {
      inp.addEventListener('input', () => {
        _splitRows[+inp.dataset.idx].amount = inp.value;
        updateSplitSummary();
      });
    });
    container.querySelectorAll('.split-del-row').forEach(btn => {
      btn.addEventListener('click', () => { _splitRows.splice(+btn.dataset.idx, 1); renderSplitRows(); });
    });
  }

  document.getElementById('split-toggle')?.addEventListener('change', e => {
    const on      = e.target.checked;
    const section = document.getElementById('split-section');
    const catRow  = document.getElementById('add-cat-row');
    if (section) section.style.display = on ? '' : 'none';
    if (catRow)  catRow.style.display  = on ? 'none' : '';
    if (on) {
      const selected=document.getElementById('add-cat').value;
      if(cats.includes(selected) && !_splitRows.some(r=>r.amount)) _splitRows[0].cat=selected;
      renderSplitRows();
    }
  });

  document.getElementById('split-add-row-btn')?.addEventListener('click', () => {
    _splitRows.push({ cat: cats[0], amount: '' });
    renderSplitRows();
  });

  document.getElementById('add-amount')?.addEventListener('input', () => {
    const amount = document.getElementById('add-amount');
    if (Number(amount.value) > 0) {
      amount.removeAttribute('aria-invalid');
      document.getElementById('add-amount-error').textContent = '';
    }
    if (document.getElementById('split-toggle')?.checked) updateSplitSummary();
  });

  // Calculator keypad for the amount field
  document.getElementById('add-calc-btn')?.addEventListener('click', () => openCalcKeypad(document.getElementById('add-amount')));

  // Show/hide custom category text input when "Custom…" is selected
  document.getElementById('add-cat')?.addEventListener('change', e => {
    e.target._userTouched = true;  // stop auto-categorization from overriding a manual pick
    const customInp = document.getElementById('add-cat-custom');
    if (customInp) customInp.style.display = e.target.value === '__custom__' ? '' : 'none';
  });

  // Auto-suggest a category from the description as you type (expense only),
  // unless you've manually chosen one. Never overrides a manual pick.
  const _descEl = document.getElementById('add-desc');
  const _catEl  = document.getElementById('add-cat');
  if (_descEl && _catEl) {
    const _autoCat = () => {
      if (_catEl._userTouched) return;
      const etype = document.querySelector('input[name="etype"]:checked')?.value || 'expense';
      if (etype !== 'expense') return;
      const guess = _guessCategory(_descEl.value.trim(), 'expense', null, document.getElementById('add-acct').value);
      if (guess && (guess !== 'Other' || categoryRule(_descEl.value,document.getElementById('add-acct').value)) && [..._catEl.options].some(o => o.value === guess)) {
        _catEl.value = guess; updateEntryDetails();
      }
    };
    _descEl.addEventListener('input', _debounce(_autoCat, 350));
    _descEl.addEventListener('blur', _autoCat);
    document.getElementById('add-acct').addEventListener('change',_autoCat);
  }

  // Show/hide transfer-specific fields
  document.querySelectorAll('input[name="etype"]').forEach(radio => {
    radio.addEventListener('change', () => {
      const isTransfer = radio.value === 'transfer';
      if(isTransfer) document.getElementById('add-options').open=true;
      document.getElementById('add-purchase-status').hidden = radio.value !== 'expense';
      document.getElementById('entry-shortcuts').hidden = isTransfer || isSimpleMode();
      const toRow      = document.getElementById('add-to-acct-row');
      const catRow     = document.getElementById('add-cat-row');
      const recurRow   = document.getElementById('add-recurring-row');
      const excludeRow = document.getElementById('add-exclude-row');
      const descRow    = document.getElementById('add-desc-row');
      const splitRow   = document.getElementById('add-split-row');
      if (toRow)    toRow.style.display    = isTransfer ? '' : 'none';
      if (catRow)   catRow.style.display   = isTransfer ? 'none' : (document.getElementById('split-toggle')?.checked ? 'none' : '');
      const _hideAdv = isTransfer || isSimpleMode();   // advanced rows stay hidden in Simple mode
      if (recurRow) recurRow.style.display = _hideAdv ? 'none' : '';
      if (excludeRow) excludeRow.style.display = _hideAdv ? 'none' : '';
      if (descRow)  descRow.style.display  = isTransfer ? 'none' : '';
      if (splitRow) splitRow.style.display = _hideAdv ? 'none' : '';
    });
  });

  attachEntryTools();
  fillEntryCopy();
  document.getElementById('add-purchase-status').hidden = document.querySelector('input[name="etype"]:checked')?.value !== 'expense';
  document.querySelector('input[name="etype"]:checked')?.dispatchEvent(new Event('change'));
  updateEntryDetails();
  document.getElementById('add-btn')?.addEventListener('click', async event => {
    event.preventDefault();
    document.getElementById('add-desc')?.blur();
    const submit=event.currentTarget; if(submit.disabled)return; submit.disabled=true;
    try {
    const amtVal = document.getElementById('add-amount').value;
    if (!amtVal && !document.getElementById('entry-tools').hidden && !document.getElementById('quick-fill').hidden) {
      document.getElementById('quick-fill').click();
      showStatus('add-status','Check the details, then tap Add transaction to save.','success');
      return;
    }
    const amount = parseFloat(amtVal);
    if (!amtVal || isNaN(amount) || amount <= 0) {
      const field = document.getElementById('add-amount');
      field.setAttribute('aria-invalid', 'true');
      showStatus('add-amount-error', 'Enter an amount greater than zero.', 'error', 0);
      field.focus();
      return;
    }
    const type = document.querySelector('input[name="etype"]:checked').value;
    const date = document.getElementById('add-date').value || today();
    const purchaseState = type === 'expense' && document.querySelector('input[name="purchase-status"]:checked')?.value === 'pending' ? 'pending' : 'posted';
    const destination = state.accounts.find(a=>a.id===document.getElementById('add-acct').value);
    if (!destination || destination.archived) { showStatus('add-status','Choose an active account.','error'); return; }

    if(type!=='transfer') {
      const description=document.getElementById('add-desc').value.trim() || '—';
      const category=document.getElementById('add-cat').value;
      const history=entryHistory(destination.id);
      const splits=document.getElementById('split-toggle').checked ? _splitRows : [];
      const duplicate=possibleDuplicate(history,{type,amount,date,description,category}) ||
        splits.some(row=>possibleDuplicate(history,{type,amount:row.amount,date,description,category:row.cat}));
      if(duplicate && !await confirmAsync({title:'Possible duplicate',
        message:`A similar entry for “${_escHtml(description)}” exists on this date or was just added. Check the amount and any splits before saving again.`,
        confirmText:'Add anyway',cancelText:'Cancel'})) {
        showStatus('add-status','Cancelled — duplicate not added.','error'); return;
      }
    }

    // ── Split transaction mode ─────────────────────────────────────────────
    if (document.getElementById('split-toggle')?.checked && type !== 'transfer') {
      const allocated = _splitRows.reduce((s, r) => s + (parseFloat(r.amount) || 0), 0);
      if (_splitRows.some(r=>{
        if (r.amount==='') return false;
        const cents=bankMatchCents(r.amount);
        return !(cents>0) || Math.abs(Number(r.amount)*100-cents)>1e-6;
      })) {
        showStatus('add-status','Each split needs a positive amount with up to two decimals.','error'); return;
      }
      if (Math.abs(allocated - amount) > 0.005) {
        showStatus('add-status', `Split total ${fmt(allocated)} must equal ${fmt(amount)}. Adjust your splits.`, 'error');
        return;
      }
      const desc        = document.getElementById('add-desc').value.trim() || '—';
      const acct        = document.getElementById('add-acct').value;
      const isRecurring = document.getElementById('add-recurring').checked;
      const isExclude   = document.getElementById('add-exclude-budget')?.checked;
      let count = 0; const entries=[];
      const stamp = Date.now();
      for (const row of _splitRows) {
        const splitAmt = parseFloat(row.amount);
        if (!splitAmt || splitAmt <= 0) continue;
        const t = { type, amount: splitAmt, description: desc, category: row.cat,
                    account: acct, date, recurring: isRecurring, ts: stamp + count };
        if (type === 'expense') t.status=purchaseState;
        if (isRecurring) t.recur_month = localMonthKey();
        if (isExclude)   t.excludeFromBudget = true;
        entries.push(t);
        count++;
      }
      appendAccountTransactions(acct,entries);
      showStatus('add-status', `✓ Split into ${count} entries (${fmt(amount)} total)`, 'success');
      document.getElementById('add-amount').value = '';
      document.getElementById('add-desc').value   = '';
      document.getElementById('add-recurring').checked = false;
    if (document.getElementById('add-exclude-budget')) document.getElementById('add-exclude-budget').checked = false;
      _splitRows = [{ cat: cats[0], amount: '' }, { cat: cats[0], amount: '' }];
      document.getElementById('split-toggle').checked = false;
      document.getElementById('split-section').style.display = 'none';
      document.getElementById('add-cat-row').style.display   = '';
      document.getElementById('entry-form').dispatchEvent(new Event('entry-saved'));
      playSound(type);
      haptic([30]);
      await autoUpdateWeeklyPlan();
      refreshLedgerUndoStorage();showAddedUndo();
      if (_returnToBankReview) await returnToBankReview();
      return;
    }

    if (type === 'transfer') {
      const toAcctId   = document.getElementById('add-to-acct')?.value;
      const curAcctId  = document.getElementById('add-acct').value || currentAccountId;
      if (!toAcctId || toAcctId === curAcctId) {
        showStatus('add-status', 'Choose a different destination account.', 'error'); return;
      }
      const toAcct      = state.accounts.find(a => a.id === toAcctId);
      const toAcctName  = toAcct?.name || 'Other';
      const curAcctName = state.accounts.find(a => a.id === curAcctId)?.name || 'Other';
      const toIsDebt    = toAcct && (toAcct.type === 'credit' || toAcct.type === 'loan');
      const stamp = Date.now();
      // Money LEAVES the source account (excluded from weekly spend — it's a move, not spending)
      _postTxnToAccount(curAcctId, {
        type: 'expense', amount, date, category: 'Transfer',
        description: (toIsDebt ? 'Payment → ' : 'Transfer → ') + toAcctName,
        account: curAcctId, ts: stamp, excludeFromBudget: true, _xfer: 1,
      });
      // Money ARRIVES at the destination — for a credit/loan this income reduces what's owed
      _postTxnToAccount(toAcctId, {
        type: 'income', amount, date, category: toIsDebt ? 'Payment' : 'Transfer',
        description: (toIsDebt ? 'Payment ← ' : 'Transfer ← ') + curAcctName,
        account: toAcctId, ts: stamp + 1, _xfer: 1,
      });
      await autoUpdateWeeklyPlan();
      showStatus('add-status', `✓ ${toIsDebt ? 'Paid' : 'Moved'} ${fmt(amount)} to ${toAcctName}`, 'success');
      document.getElementById('add-amount').value = '';
      playSound('transfer');
      haptic([20, 40, 20]);
      showTransfer(amount, (toIsDebt ? 'Payment → ' : 'Transfer → ') + toAcctName);
      if (_returnToBankReview) await returnToBankReview(); else render(); return;
    }

    const isRecurring = document.getElementById('add-recurring').checked;
    // Category: dropdown with "Custom…" option reveals a free-text input.
    const _catSel = document.getElementById('add-cat');
    let chosenCat = _catSel?.value === '__custom__'
      ? (document.getElementById('add-cat-custom')?.value.trim() || 'Other')
      : ((_catSel?.value || '').trim() || 'Other');
    if (!getCategories().includes(chosenCat)) {
      const s = loadSettings();
      const custom = s.customCategories || [];
      if (!custom.includes(chosenCat)) { custom.push(chosenCat); s.customCategories = custom; saveSettings(s); }
    }
    const isExclude = document.getElementById('add-exclude-budget')?.checked;
    const t = {
      type,
      amount,
      description: document.getElementById('add-desc').value.trim() || '—',
      category:    chosenCat,
      account:     document.getElementById('add-acct').value,
      date,
      recurring:   isRecurring,
      ts:          Date.now()
    };
    if (type === 'expense') t.status=purchaseState;
    if (isRecurring) t.recur_month = localMonthKey();
    if (isExclude)   t.excludeFromBudget = true;
    let prevBal = 0;
    for (const tx of state.transactions) prevBal += tx.type==='income' ? tx.amount : -tx.amount;
    appendAccountTransactions(t.account,[t]);
    await autoUpdateWeeklyPlan(); // runs on every transaction so dashboard always matches planner
    refreshLedgerUndoStorage();showAddedUndo();
    const newBal = prevBal + (t.type==='income' ? t.amount : -t.amount);
    showStatus('add-status', `✓ Added ${t.type}: ${fmt(t.amount)} (${t.category})`, 'success');
    document.getElementById('add-amount').value = '';
    document.getElementById('add-desc').value   = '';
    document.getElementById('add-recurring').checked = false;
    if (document.getElementById('add-exclude-budget')) document.getElementById('add-exclude-budget').checked = false;
    document.getElementById('entry-form').dispatchEvent(new Event('entry-saved'));
    playSound(t.type);
    haptic(t.type === 'income' ? [20, 50, 20] : [30]);
    if (t.type === 'expense') showRobbery(t.amount, t.description, undefined, t.category);
    else if (t.type === 'income') showPayday(t.amount, t.description, undefined, t.category);
    else if (t.type === 'transfer') showTransfer(t.amount, t.description);
    if (t.type === 'expense') { checkRoast(t.category); checkSpendingAlert(t.category); }
    checkMilestones(prevBal, newBal);
    checkWeekMilestone();
    if (_returnToBankReview) await returnToBankReview();
    } catch(error) { showStatus('add-status',error.message || 'The entry could not be saved.','error',0); }
    finally { updateEntryDetails(); if(submit.isConnected)submit.disabled=false; }
  });
}

function exportCSV(allAccounts = false) {
  // Collect transactions — either active account or every account
  let txns = [];
  if (allAccounts) {
    for (const acct of state.accounts) {
      const d = JSON.parse(localStorage.getItem(accountDataKey(acct.id)) || '{}');
      (d.transactions || []).forEach(t => txns.push({ ...t, _acctName: acct.name }));
    }
  } else {
    txns = state.transactions.map(t => ({
      ...t,
      _acctName: state.accounts.find(a => a.id === (t.account||'main'))?.name || 'Main',
    }));
  }

  // Sort oldest → newest so Excel running-balance formula works top-down
  txns.sort((a,b) => a.date.localeCompare(b.date) || (a.ts||0) - (b.ts||0));

  // Build running balance column
  let running = allAccounts ? 0 : (state.startingBalance || 0);
  const rows = [[
    'Date', 'Type', 'Category', 'Description', 'Amount',
    'Signed Amount', 'Running Balance', 'Account', 'Recurring', 'Status',
  ]];
  for (const t of txns) {
    const signed = t.type === 'income' ? t.amount : -t.amount;
    running += signed;
    rows.push([
      t.date,
      t.type.charAt(0).toUpperCase() + t.type.slice(1),
      t.category || 'Other',
      t.description || '',
      t.amount.toFixed(2),       // always positive — use Type to know direction
      signed.toFixed(2),         // negative = expense, positive = income
      running.toFixed(2),
      t._acctName || 'Main',
      t.recurring ? 'Yes' : 'No',
      purchaseStatus(t) === 'pending' ? 'Pending' : 'Posted',
    ]);
  }

  // RFC-4180 quoting + UTF-8 BOM so Excel opens it correctly without a wizard
  const q  = v => `"${String(v).replace(/"/g, '""')}"`;
  const csv = '﻿' + rows.map(r => r.map(q).join(',')).join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const a    = document.createElement('a');
  a.href     = URL.createObjectURL(blob);
  const suffix = allAccounts ? 'all-accounts' : (state.accounts.find(x=>x.id===currentAccountId)?.name||'account').toLowerCase().replace(/\s+/g,'-');
  a.download = `budget-dawgs-${suffix}-${today()}.csv`;
  document.body.appendChild(a); a.click(); document.body.removeChild(a);
  URL.revokeObjectURL(a.href);
}

function exportCSVTemplate() {
  const header  = ['Date','Type','Category','Description','Amount','Account'];
  const example = ['2026-05-20','Expense','Food','Grocery run','87.50','Main'];
  const q   = v => `"${String(v).replace(/"/g,'""')}"`;
  const csv = '﻿' + [header, example].map(r => r.map(q).join(',')).join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const a    = document.createElement('a');
  a.href     = URL.createObjectURL(blob);
  a.download = 'budget-dawgs-import-template.csv';
  document.body.appendChild(a); a.click(); document.body.removeChild(a);
  URL.revokeObjectURL(a.href);
}

function attachLedger() {
  document.getElementById('ledger-status-filter')?.addEventListener('change',event=>{ledgerStatusFilter=event.target.value;_refreshLedgerList();});
  document.getElementById('ledger-undo-dismiss')?.addEventListener('click',()=>{_ledgerUndo=null;render();});
  document.getElementById('ledger-undo')?.addEventListener('click',async()=>{
    try { undoLedgerChange(); await autoUpdateWeeklyPlan();
      refreshLedgerUndoStorage(); render(); _toast('Change undone.'); }
    catch(error) { _toast(error.message,5000); }
  });
  document.getElementById('ledger-bank-match')?.addEventListener('click', showReconcileModal);
  document.getElementById('ledger-filter-options')?.addEventListener('toggle', e => { if (e.target.isConnected) ledgerFiltersOpen = e.target.open; });
  document.getElementById('ledger-tools-options')?.addEventListener('toggle', e => { if (e.target.isConnected) ledgerToolsOpen = e.target.open; });
  document.getElementById('ledger-search')?.addEventListener('input', _debounce(e => {
    // Update ONLY the list — never re-render the whole page, or the search box would lose
    // focus and the mobile keyboard would close after each keystroke.
    ledgerFilter = e.target.value.toLowerCase();
    _ledgerShowAll = false;  // a new search starts capped again
    _refreshLedgerList();
  }, 200));
  document.getElementById('ledger-sort')?.addEventListener('change', e => {
    ledgerSort = e.target.value; _refreshLedgerList();
  });
  document.getElementById('ledger-cat-filter')?.addEventListener('change', e => {
    ledgerCatFilter = e.target.value; _refreshLedgerList();
  });
  document.getElementById('ledger-date-from')?.addEventListener('change', e => {
    ledgerDateFrom = e.target.value; _refreshLedgerList();
  });
  document.getElementById('ledger-date-to')?.addEventListener('change', e => {
    ledgerDateTo = e.target.value; _refreshLedgerList();
  });
  document.querySelectorAll('.type-pill').forEach(btn => {
    btn.addEventListener('click', () => {
      ledgerTypeFilter = btn.dataset.type;
      _ledgerShowAll = false;
      _refreshLedgerList();
    });
  });
  document.querySelectorAll('.lv-tab').forEach(btn => {
    btn.addEventListener('click', () => {
      if (ledgerView === btn.dataset.view) return;
      ledgerView = btn.dataset.view;
      _ledgerShowAll = false;
      _refreshLedgerList();
    });
  });
  document.getElementById('ledger-density')?.addEventListener('click', () => {
    const s = loadSettings();
    s.ledgerDensity = s.ledgerDensity === 'compact' ? 'comfortable' : 'compact';
    saveSettings(s);
    // Toggle in place — no full re-render, so scroll position and search focus are kept.
    const list = document.querySelector('.ledger-list');
    if (list) list.classList.toggle('compact', s.ledgerDensity === 'compact');
    const btn = document.getElementById('ledger-density');
    if (btn) { btn.textContent = s.ledgerDensity === 'compact' ? '≣' : '≡'; btn.setAttribute('aria-label', `Toggle row density (currently ${s.ledgerDensity})`); }
  });

  document.getElementById('ledger-all-accts')?.addEventListener('click', () => {
    ledgerAllAccounts = !ledgerAllAccounts;
    _ledgerShowAll = false;
    _refreshLedgerList();
  });

  document.getElementById('ledger-clear-filters')?.addEventListener('click', () => {
    ledgerFilter = ''; ledgerTypeFilter = 'all'; ledgerStatusFilter = 'all'; ledgerCatFilter = '';
    ledgerDateFrom = ''; ledgerDateTo = '';
    _refreshLedgerList();
  });

  _attachLedgerRows();

  document.getElementById('ledger-export-csv')?.addEventListener('click', () => exportCSV(false));
  document.getElementById('ledger-find-dupes')?.addEventListener('click', showDuplicatesModal);
  document.getElementById('ledger-find-amount')?.addEventListener('click', showAmountFinderModal);

  // ── multi-select ──
  document.getElementById('ledger-select-toggle')?.addEventListener('click', () => {
    _ledgerSelectMode = !_ledgerSelectMode;
    if (!_ledgerSelectMode) _ledgerSelected.clear();
    rerenderKeepScroll();
  });
  document.getElementById('lsb-done')?.addEventListener('click', _exitLedgerSelect);
  document.getElementById('lsb-delete')?.addEventListener('click', () => {
    const n = _ledgerSelected.size;
    if (!n) return;
    showConfirmModal({
      title: `Delete ${n} transaction${n !== 1 ? 's' : ''}?`, danger: true,
      message: `This removes ${n} selected transaction${n !== 1 ? 's' : ''}. A restore point is saved first, so you can undo it from Import → Restore points.`,
      confirmText: 'Delete',
      onConfirm: async () => {
        try {
        if (!_demoMode && !takeSnapshot('before-bulk-delete')) throw new Error('A restore point could not be saved. Download a backup and free storage before deleting.');
        const objs = _selectedTxnObjs();
        changeLedgerWithUndo(`${n} transactions deleted`,()=>{state.transactions = state.transactions.filter(t => !objs.has(t));});
        await autoUpdateWeeklyPlan();
      refreshLedgerUndoStorage();
        _ledgerSelectMode = false; _ledgerSelected.clear();
        rerenderKeepScroll();
        } catch(error) { _toast(error.message,5000); }
      },
    });
  });
  document.getElementById('lsb-recat')?.addEventListener('click', () => {
    if (!_ledgerSelected.size) return;
    _showBulkRecatModal(async cat => {
      try {
      if (!_demoMode && !takeSnapshot('before-category-change')) throw new Error('A restore point could not be saved. Download a backup and free storage before editing.');
      const objs = _selectedTxnObjs();
      changeLedgerWithUndo('Categories updated',()=>{state.transactions.forEach(t => { if (objs.has(t)) t.category = cat; });});
      await autoUpdateWeeklyPlan();
      refreshLedgerUndoStorage();
      _ledgerSelectMode = false; _ledgerSelected.clear();
      rerenderKeepScroll();
      } catch(error) { _toast(error.message,5000); }
    });
  });
}

// Update results and control state in place. Tabs, their moving highlight, disclosure
// panels and the focused search field survive every filter/view change.
function _refreshLedgerList() {
  const curList = document.querySelector('.ledger-list');
  if (!curList) { render(); return; }
  const tmp = document.createElement('div');
  tmp.innerHTML = renderLedger();
  const newList = tmp.querySelector('.ledger-list');
  if (newList) {
    curList.replaceChildren(...newList.childNodes);
    curList.className = newList.className;
  }
  document.querySelectorAll('.ledger-view-tabs .lv-tab,.type-pills .type-pill').forEach(btn => {
    const active = btn.classList.contains('lv-tab') ? btn.dataset.view === ledgerView : btn.dataset.type === ledgerTypeFilter;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', String(active));
  });
  ['ledger-search','ledger-sort','ledger-cat-filter','ledger-status-filter','ledger-date-from','ledger-date-to'].forEach(id => {
    const current = document.getElementById(id), next = tmp.querySelector(`#${id}`);
    if (current && next && current.value !== next.value) current.value = next.value;
  });
  ['ledger-all-accts','ledger-select-toggle','ledger-clear-filters'].forEach(id => {
    const current = document.getElementById(id), next = tmp.querySelector(`#${id}`);
    if (!current || !next) return;
    current.hidden = next.hidden;
    current.className = next.className;
    if (next.hasAttribute('aria-pressed')) current.setAttribute('aria-pressed', next.getAttribute('aria-pressed'));
  });
  const filterCount = document.querySelector('#ledger-filter-options summary span');
  if (filterCount) filterCount.textContent = tmp.querySelector('#ledger-filter-options summary span').textContent;
  _haloRuntime.queue();
  const newSub = tmp.querySelector('.page-sub');
  const curSub = document.querySelector('.page .page-sub');
  if (newSub && curSub) curSub.textContent = newSub.textContent;
  _attachLedgerRows();
}

// Attach a SINGLE delegated click handler to the ledger list (instead of one
// listener per row × four button types). The .ledger-list element persists
// across partial search refreshes, so a flag prevents double-binding; a full
// render() replaces the element, so the fresh one rebinds once.
function _attachLedgerRows() {
  const list = document.querySelector('.ledger-list');
  if (list && !list._delegated) {
    list._delegated = true;
    list.addEventListener('click', _onLedgerListClick);
  }
  attachSwipeDelete();
}

// ── ledger multi-select helpers ─────────────────────────────────────────────
function _updateSelectBar() {
  const n = _ledgerSelected.size;
  const c = document.getElementById('lsb-count'); if (c) c.textContent = `${n} selected`;
  const del = document.getElementById('lsb-delete'); if (del) del.disabled = n === 0;
  const rec = document.getElementById('lsb-recat');  if (rec) rec.disabled = n === 0;
}
function _exitLedgerSelect() {
  _ledgerSelectMode = false;
  _ledgerSelected.clear();
  rerenderKeepScroll();
}
// The transaction objects currently selected (identity-based, so index shifts
// during the mutation don't matter).
function _selectedTxnObjs() {
  return new Set([..._ledgerSelected].map(i => state.transactions[i]).filter(Boolean));
}
function _showBulkRecatModal(onPick) {
  const cats = getCategories();
  const ov = document.createElement('div');
  ov.style.cssText = 'position:fixed;inset:0;z-index:10001;background:rgba(0,0,0,.75);display:flex;align-items:center;justify-content:center;padding:20px;box-sizing:border-box';
  ov.innerHTML = `<div style="background:var(--card);border:1.5px solid var(--border);border-radius:18px;padding:24px 20px;max-width:320px;width:100%;box-shadow:var(--elev-3)">
    <div style="font-size:1rem;font-weight:800;color:var(--text);margin-bottom:14px">Recategorize ${_ledgerSelected.size} transaction${_ledgerSelected.size !== 1 ? 's' : ''}</div>
    <select id="_bulk-recat-sel" class="form-input" style="width:100%;margin-bottom:16px">${cats.map(c => `<option>${_escHtml(c)}</option>`).join('')}</select>
    <div style="display:flex;gap:10px">
      <button id="_bulk-recat-cancel" style="flex:1;padding:10px;border:1.5px solid var(--border);border-radius:10px;background:var(--surface2);color:var(--text);font-weight:700;cursor:pointer;font-family:var(--font-body)">Cancel</button>
      <button id="_bulk-recat-ok" style="flex:1;padding:10px;border:none;border-radius:10px;background:var(--accent);color:var(--on-accent);font-weight:700;cursor:pointer;font-family:var(--font-body)">Apply</button>
    </div>
  </div>`;
  document.body.appendChild(ov);
  const close = () => ov.remove();
  ov.querySelector('#_bulk-recat-cancel').addEventListener('click', close);
  ov.addEventListener('click', e => { if (e.target === ov) close(); });
  ov.querySelector('#_bulk-recat-ok').addEventListener('click', () => {
    const cat = ov.querySelector('#_bulk-recat-sel').value;
    close();
    onPick(cat);
  });
}

async function saveLedgerEdit(idx,edit) {
  const amount=Number(edit.querySelector('.ie-amount').value), date=edit.querySelector('.ie-date').value;
  if (!Number.isFinite(amount) || amount<=0 || !bankMatchDate(date)) throw Error('Enter a valid amount and date.');
  await api.patchTransaction(idx, {
    amount, date,
    status: edit.querySelector('.ie-status')?.value || 'posted',
    type: edit.querySelector('.ie-type').value,
    category: edit.querySelector('.ie-cat').value,
    description: edit.querySelector('.ie-desc').value,
    excludeFromBudget: !!edit.querySelector('.ie-exclude')?.checked,
  });
  await autoUpdateWeeklyPlan();
  refreshLedgerUndoStorage();
}

async function _onLedgerListClick(e) {
  // In select mode, any tap on a row toggles its selection (in place, no re-render).
  if (_ledgerSelectMode) {
    const selRow = e.target.closest('.ledger-row');
    if (selRow && selRow.dataset.idx != null) {
      const i = parseInt(selRow.dataset.idx);
      if (_ledgerSelected.has(i)) { _ledgerSelected.delete(i); selRow.classList.remove('row-selected'); }
      else { _ledgerSelected.add(i); selRow.classList.add('row-selected'); }
      _updateSelectBar();
      return;
    }
    // not a row (e.g. "Show all") → fall through to normal handling
  }

  const shortcut=e.target.closest('.ledger-copy,.ledger-rule');
  if(shortcut) {
    const t=state.transactions[Number(shortcut.closest('.ledger-row').dataset.idx)];
    if(!t || t._xfer || t._bankAdjustment || isBillTxn(t))return;
    if(shortcut.classList.contains('ledger-copy'))duplicateEntry(t);
    else shortcutManager(t);
    return;
  }
  const editBtn = e.target.closest('.ledger-edit-btn');
  if (editBtn) {
    e.stopPropagation();
    const row     = editBtn.closest('.ledger-row');
    const editDiv = row.querySelector('.ledger-inline-edit');
    const isOpen  = editDiv.style.display === 'block';
    row.querySelector('.ledger-row-actions')?.removeAttribute('open');
    document.querySelectorAll('.ledger-inline-edit').forEach(d => d.style.display = 'none');
    document.querySelectorAll('.ledger-row').forEach(r => r.classList.remove('selected'));
    if (!isOpen) {
      if(window.matchMedia('(max-width: 640px)').matches)return mobileLedgerEditor(Number(row.dataset.idx));
      editDiv.innerHTML=ledgerEditFields(Number(row.dataset.idx));
      editDiv.style.display='block';
      row.classList.add('selected');
    }
    return;
  }

  const postButton = e.target.closest('.ledger-post-btn');
  if (postButton) {
    e.stopPropagation();
    postButton.closest('details')?.removeAttribute('open');
    reviewEntry({index:Number(postButton.dataset.idx),guard:reviewGuard()});
    return;
  }
  const saveBtn = e.target.closest('.ie-save');
  if (saveBtn) {
    e.stopPropagation();
    const idx  = parseInt(saveBtn.dataset.idx);
    const edit = saveBtn.closest('.ledger-inline-edit');
    try { await saveLedgerEdit(idx,edit); rerenderKeepScroll(); }
    catch(error) { _toast(error.message,5000); }
    return;
  }

  const cancelBtn = e.target.closest('.ie-cancel');
  if (cancelBtn) {
    e.stopPropagation();
    cancelBtn.closest('.ledger-inline-edit').style.display = 'none';
    cancelBtn.closest('.ledger-row').classList.remove('selected');
    return;
  }

  const delBtn = e.target.closest('.ledger-delete');
  if (delBtn) {
    e.stopPropagation();
    const idx = parseInt(delBtn.dataset.idx);
    const t   = state.transactions[idx];
    showConfirmModal({
      title: 'Delete Transaction', danger: true,
      message: `Delete "${_escHtml(t.description)}" (${fmt(t.amount)})? You can undo this from the Ledger banner.`,
      confirmText: 'Delete',
      onConfirm: async () => { try { await api.deleteTransaction(idx); selectedLedgerIdx = null; rerenderKeepScroll(); } catch(error) { _toast(error.message,5000); } },
    });
    return;
  }

  if (e.target.closest('#ledger-show-all')) {
    _ledgerShowAll = true;
    _refreshLedgerList();
  }
}

function weeklyPlanInputs() {
  if (currentTab !== 'weekly' || !document.getElementById('wk-bills')) return state.weekly_plan;
  return {
    ...state.weekly_plan,
    bills: document.getElementById('wk-bills').value,
    stop_at: document.getElementById('wk-stop-at').value,
    bills_source: document.getElementById('wk-reserve-source').value,
    smart_target_weekly: document.getElementById('wk-target').value,
  };
}

function validateWeeklyPlanForm() {
  for (const id of ['wk-bills', 'wk-stop-at', 'wk-target']) {
    const field = document.getElementById(id);
    if (!field || field.disabled) continue;
    if (!Number.isFinite(Number(field.value)) || Number(field.value) < 0 || field.validity.badInput) {
      showStatus('wk-plan-error', 'Use an amount of zero or more.', 'error', 0);
      field.focus(); return false;
    }
  }
  const error = document.getElementById('wk-plan-error');
  if (error) error.textContent = '';
  return true;
}

function attachWeekly() {
  const _debouncedCalc = () => { clearTimeout(_wkCalcTimer); _wkCalcTimer = setTimeout(calcWeekly, 300); };
  ['wk-bills','wk-stop-at','wk-target'].forEach(id => {
    document.getElementById(id)?.addEventListener('change', _debouncedCalc);
    document.getElementById(id)?.addEventListener('input',  _debouncedCalc);
  });
  document.getElementById('wk-reserve-source')?.addEventListener('change', e => {
    const tracked = e.target.value === 'tracked';
    document.getElementById('wk-bills').disabled = tracked;
    document.getElementById('wk-reserve-hint').textContent = tracked
      ? 'Updates as you mark bills paid. Your manual amount is kept for switching back.'
      : 'Your saved amount stays independent of Bills. Switch above to keep them in sync.';
    calcWeekly();
  });
  document.getElementById('smart-budget-btn')?.addEventListener('click', showSmartBudgetPlanner);
  document.getElementById('wk-save')?.addEventListener('click', async () => {
    if (!validateWeeklyPlanForm()) return;
    calcWeekly();
    const plan = {
      ...state.weekly_plan,
      ...weeklyPlanInputs(),
      smart_target_weekly: Number(document.getElementById('wk-target').value) || 0,
      smart_target_daily: (Number(document.getElementById('wk-target').value) || 0) / 7,
      stop_at:         document.getElementById('wk-stop-at').value,
      per_week:        lastCalcPerWeek,
      per_day:         lastCalcPerDay,
      budget_per_week: lastCalcPerWeek > 0 ? lastCalcPerWeek : (parseFloat(state.weekly_plan?.budget_per_week) || 0),
      budget_per_day:  lastCalcPerDay  > 0 ? lastCalcPerDay  : (parseFloat(state.weekly_plan?.budget_per_day)  || 0),
      saved_date:      today(),
    };
    await api.saveWeeklyPlan(plan);
    completeGettingStartedStep('plan');
    const el = document.getElementById('wk-save-status');
    if (el) { el.textContent = '✓ Saved'; setTimeout(() => { el.textContent = ''; }, 3000); }
  });

  // ── Forfeit / undo forfeit past week ────────────────────────────────────
  document.getElementById('wk-dh-body')?.addEventListener('click', async e => {
    const btn = e.target.closest('.wkb-forfeit-btn');
    if (!btn) return;
    e.stopPropagation(); // don't trigger the row expand toggle
    const weekStart   = btn.dataset.week;
    const wp          = { ...state.weekly_plan };
    const forfeited   = [...(wp.forfeitedWeeks || [])];
    const idx         = forfeited.indexOf(weekStart);
    if (idx !== -1) { forfeited.splice(idx, 1); }
    else            { forfeited.push(weekStart); }
    wp.forfeitedWeeks = forfeited;
    await api.saveWeeklyPlan(wp);
    calcWeekly();
  });
}

function attachImport() {
  const selectView = view => {
    _dataToolsView = view;
    document.getElementById('data-backup-panel').hidden = view !== 'backup';
    document.getElementById('data-spreadsheets-panel').hidden = view !== 'spreadsheets';
    document.getElementById('data-backup-tab').setAttribute('aria-pressed', String(view === 'backup'));
    document.getElementById('data-spreadsheets-tab').setAttribute('aria-pressed', String(view === 'spreadsheets'));
  };
  document.getElementById('data-backup-tab')?.addEventListener('click', () => selectView('backup'));
  document.getElementById('data-spreadsheets-tab')?.addEventListener('click', () => selectView('spreadsheets'));
  document.getElementById('choose-json-backup')?.addEventListener('click', () => {
    const input = document.getElementById('import-json-file'); input.value = ''; input.click();
  });
  document.getElementById('choose-csv-file')?.addEventListener('click', () => document.getElementById('import-file').click());
  // ── daily auto-backup ─────────────────────────────────────────────────────
  const abStatus = (msg, kind) => {
    const el = document.getElementById('autobk-status');
    if (!el) return;
    el.textContent = msg;
    el.style.color = kind === 'ok' ? 'var(--success)'
                   : kind === 'bad' ? 'var(--danger)' : 'var(--muted)';
  };
  // The picker and requestPermission both need to run inside the click, so these
  // handlers must not await anything before calling them.
  const abPick = async () => {
    try {
      const r = await chooseAutoBackupFile();
      if (r.ok) { abStatus(`✓ Saved ${r.txns} transaction${r.txns === 1 ? '' : 's'}.`, 'ok'); render(); }
      else abStatus(r.reason, 'bad');
    } catch (e) {
      // AbortError just means they closed the picker — not worth a scary message.
      if (e && e.name === 'AbortError') abStatus('Cancelled — nothing changed.');
      else abStatus('Could not set that up: ' + (e && e.message), 'bad');
    }
  };
  document.getElementById('autobk-setup')?.addEventListener('click', abPick);
  document.getElementById('autobk-change')?.addEventListener('click', abPick);
  const saveNow = document.getElementById('autobk-now');
  if (saveNow) {
    // Warm IndexedDB before enabling the action, so requestPermission runs in
    // the actual click rather than after an asynchronous storage transaction.
    saveNow.disabled = true;
    _fsGetHandle().then(handle => {
      if (!saveNow.isConnected) return;
      saveNow.disabled = false;
      saveNow.addEventListener('click', async () => {
        saveNow.disabled = true;
        abStatus('Saving…');
        const r = await resumeAutoBackup(() => handle);
        if (r.state === 'written') { document.getElementById('backup-resume-notice')?.remove(); abStatus(`✓ Saved ${r.txns} transaction${r.txns === 1 ? '' : 's'}.`, 'ok'); render(); }
        else if (r.state === 'refused') abStatus(r.reason, 'bad');
        else if (r.state === 'denied') abStatus('Permission denied, so nothing was written.', 'bad');
        else if (r.state === 'no-handle') abStatus('The file link was lost — choose the file again.', 'bad');
        else abStatus('Could not save: ' + (r.reason || r.state), 'bad');
        saveNow.disabled = false;
      });
    });
  }
  document.getElementById('autobk-off')?.addEventListener('click', async () => {
    if (!await confirmAsync({ title: 'Turn off auto-backup?',
      message: 'The file already on disk is kept — it just stops being updated.',
      confirmText: 'Turn off', danger: true })) return;
    await disableAutoBackup();
    render();
  });

  // ── import mode toggle (append / overwrite) ───────────────────────────────
  let importMode = 'append';
  const hintEl = document.getElementById('import-mode-hint');
  document.querySelectorAll('.import-mode-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      importMode = btn.dataset.mode;
      document.querySelectorAll('.import-mode-btn').forEach(b => b.classList.remove('import-mode-active'));
      btn.classList.add('import-mode-active');
      if (hintEl) hintEl.textContent = importMode === 'overwrite'
        ? 'Replaces ALL existing transactions with the imported file. Cannot be undone.'
        : 'Adds new transactions on top of existing ones.';
      // Clear any pending preview when mode switches
      const prev = document.getElementById('import-preview');
      if (prev) { prev.style.display = 'none'; prev.innerHTML = ''; }
      const fileEl = document.getElementById('import-file');
      if (fileEl) fileEl.value = '';
    });
  });

  document.getElementById('import-json-file')?.addEventListener('change', e => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = ev => {
      try {
        const data = JSON.parse(ev.target.result);
        showBackupRestorePreview(data, file.name);

      } catch(err) {
        showStatus('json-import-status', `Error: ${err.message}`, 'error', 0);
      }
    };
    reader.readAsText(file);
  });

  document.getElementById('export-csv-btn')?.addEventListener('click', () => exportCSV(false));
  document.getElementById('export-csv-all-btn')?.addEventListener('click', () => exportCSV(true));
  document.getElementById('export-template-btn')?.addEventListener('click', exportCSVTemplate);

  // Restore points — roll back to an automatic snapshot
  document.querySelectorAll('.restore-pt-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const ts = Number(btn.dataset.snapTs);
      const snap = loadSnapshots().find(s => s.ts === ts);
      if (!snap) { showStatus('restore-pt-status', 'That restore point is no longer available.', 'error', 0); return; }
      const d = new Date(snap.ts);
      const when = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) + ' ' + d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
      showConfirmModal({
        title: 'Restore this snapshot?', danger: true,
        message: `Replace all current data with the snapshot from ${when} (${snap.txnCount} transaction${snap.txnCount !== 1 ? 's' : ''})? Your current data is saved as a new restore point first, so this is reversible.`,
        confirmText: 'Restore',
        onConfirm: () => {
          try { restoreBackupWithUndo(snap.payload); }
          catch (error) {
            showStatus('restore-pt-status', `Restore stopped: ${error.message}`, 'error', 0);
            return;
          }
          applySettings();
          render();
          showStatus('restore-pt-status', `✓ Restored snapshot from ${when}.`, 'success', 0);
        },
      });
    });
  });

  document.getElementById('export-json-btn')?.addEventListener('click', () => {
    const payload = JSON.stringify(_buildBackupPayload(), null, 2);
    const blob = new Blob([payload], { type: 'application/json' });
    const a    = document.createElement('a');
    a.href     = URL.createObjectURL(blob);
    a.download = `budget-dawgs-backup-${today()}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
    markBackupDone();
    const st = document.getElementById('backup-status');
    if (st) { st.textContent = '✓ Backed up today'; st.style.color = 'var(--success)'; }
    const banner = document.getElementById('backup-banner');
    if (banner) banner.remove();
  });

  document.getElementById('import-file')?.addEventListener('change', e => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = ev => {
      try {
        // Strip BOM if Excel added one
        const raw   = ev.target.result.replace(/^﻿/, '');
        // Split on \r\n or \n
        const lines = raw.split(/\r?\n/);
        if (lines.length < 2) { showStatus('import-status', 'File appears empty.', 'error', 0); return; }

        // Normalise header names — handle many bank/Excel column name variations
        const rawHeaders = parseCSVLine(lines[0]);
        const headers    = rawHeaders.map(h => h.replace(/"/g,'').trim().toLowerCase());

        // Map common column-name aliases to canonical names
        const alias = {
          date:        ['date','transaction date','trans date','posting date','posted date','value date'],
          status:      ['status','purchase status','transaction status'],
          type:        ['type','transaction type','trans type','debit/credit'],
          amount:      ['amount','transaction amount','trans amount','debit amount','credit amount','withdrawal','deposit','sum'],
          description: ['description','desc','memo','narrative','details','payee','merchant','name','note','notes'],
          category:    ['category','cat','label','tag'],
          account:     ['account','account name','acct','account number'],
        };

        const colIdx = {};
        for (const [canon, variants] of Object.entries(alias)) {
          const idx = headers.findIndex(h => variants.includes(h));
          if (idx !== -1) colIdx[canon] = idx;
        }

        if (colIdx.date === undefined && colIdx.amount === undefined) {
          showStatus('import-status', 'Could not detect Date or Amount columns. Check column headers match the expected format.', 'error', 0);
          return;
        }

        // Parse all rows first (preview + commit in one pass)
        const parsed = []; let errors = 0;
        const _learned = _learnedCategoryMap();  // build history index once for auto-categorization
        for (let i = 1; i < lines.length; i++) {
          const line = lines[i].trim();
          if (!line) continue;
          try {
            const vals = parseCSVLine(line);
            const get  = key => colIdx[key] !== undefined ? (vals[colIdx[key]] || '').replace(/"/g,'').trim() : '';

            // Date — try multiple formats
            const dateRaw = get('date');
            const date    = parseExcelDate(dateRaw) || today();

            // Amount — strip $, commas, spaces; handle (123.45) = negative
            let amtStr = get('amount').replace(/[$,\s]/g, '');
            let amount = 0;
            if (/^\([\d.]+\)$/.test(amtStr)) {
              // Accounting negative format: (123.45)
              amount = parseFloat(amtStr.slice(1, -1));
            } else {
              amount = parseFloat(amtStr);
            }
            if (isNaN(amount) || amount === 0) { errors++; continue; }
            amount = Math.abs(amount);

            // Type — infer from column name or value
            let type = 'expense';
            const rawType = get('type').toLowerCase();
            if (rawType.includes('income') || rawType.includes('credit') || rawType.includes('deposit')) {
              type = 'income';
            } else if (rawType.includes('expense') || rawType.includes('debit') || rawType.includes('withdrawal')) {
              type = 'expense';
            } else if (rawType === 'income' || rawType === 'expense' || rawType === 'transfer') {
              type = rawType;
            }
            // If column was "signed amount", negative = expense, positive = income
            if (colIdx.amount !== undefined && headers[colIdx.amount] === 'signed amount') {
              const signed = parseFloat((vals[colIdx.amount] || '0').replace(/[$,\s]/g,''));
              type   = signed >= 0 ? 'income' : 'expense';
              amount = Math.abs(signed);
            }

            const _desc = get('description');
            parsed.push({
              status: type==='expense' && get('status').toLowerCase()==='pending' ? 'pending' : 'posted',
              date,
              type,
              category:    get('category') || _guessCategory(_desc, type, _learned),
              description: _desc || '—',
              amount,
              account:     currentAccountId,
              ts:          Date.now() + i,
            });
          } catch(err) { errors++; }
        }

        if (!parsed.length) {
          showStatus('import-status', `No valid rows found.${errors ? ` (${errors} rows had errors)` : ''}`, 'error', 0);
          return;
        }

        // Show preview before committing
        const previewEl = document.getElementById('import-preview');
        if (previewEl) {
          const sample = parsed.slice(0, 5);
          previewEl.innerHTML = `
            <div style="font-size:.78rem;color:var(--muted);margin-bottom:8px">
              Preview — first ${Math.min(5, parsed.length)} of ${parsed.length} rows
              ${errors ? `<span style="color:var(--warn)"> · ${errors} rows skipped</span>` : ''}
            </div>
            <div style="overflow-x:auto">
              <table style="width:100%;border-collapse:collapse;font-size:.75rem">
                <tr style="color:var(--muted)">
                  <th style="text-align:left;padding:4px 6px">Date</th>
                  <th style="text-align:left;padding:4px 6px">Type</th>
                  <th style="text-align:left;padding:4px 6px">Category</th>
                  <th style="text-align:left;padding:4px 6px">Description</th>
                  <th style="text-align:right;padding:4px 6px">Amount</th>
                </tr>
                ${sample.map(t => `<tr style="border-top:1px solid var(--border)">
                  <td style="padding:4px 6px">${t.date}</td>
                  <td style="padding:4px 6px;color:${t.type==='income'?'var(--success)':'var(--danger)'}">${t.type}</td>
                  <td style="padding:4px 6px">${_escHtml(t.category)}</td>
                  <td style="padding:4px 6px;max-width:130px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${_escHtml(t.description)}</td>
                  <td style="padding:4px 6px;text-align:right">${fmt(t.amount)}</td>
                </tr>`).join('')}
              </table>
            </div>
            <div style="display:flex;gap:8px;margin-top:10px">
              <button id="import-confirm-btn" class="btn-primary" style="flex:1">Import ${parsed.length} Transactions</button>
              <button id="import-cancel-btn" class="btn-sm">Cancel</button>
            </div>`;
          previewEl.style.display = '';

          document.getElementById('import-confirm-btn')?.addEventListener('click', async () => {
            const doImport = async () => {
              const importBtn = document.getElementById('import-confirm-btn');
              if (importBtn) { importBtn.disabled = true; importBtn.textContent = 'Importing…'; }
              takeSnapshot('before-import');   // safety net before applying an import
              if (importMode === 'overwrite') {
                state.transactions = [];
              }
              for (const t of parsed) await api.addTransaction(t);
              _save();
              previewEl.style.display = 'none';
              const modeNote = importMode === 'overwrite' ? ' (replaced existing)' : '';
              showStatus('import-status', `✓ Imported ${parsed.length} transactions.${errors?` (${errors} skipped)`:''}${modeNote}`, 'success', 0);
              render();
            };

            if (importMode === 'overwrite') {
              showConfirmModal({
                title: 'Overwrite All Transactions?',
                message: `This will permanently delete all ${state.transactions.length} existing transaction${state.transactions.length !== 1 ? 's' : ''} and replace them with the ${parsed.length} rows from your file. This cannot be undone.`,
                confirmText: 'Yes, Overwrite',
                danger: true,
                onConfirm: doImport,
              });
            } else {
              await doImport();
            }
          });
          document.getElementById('import-cancel-btn')?.addEventListener('click', () => {
            previewEl.style.display = 'none';
            showStatus('import-status', 'Import cancelled.', 'error', 2000);
          });
        } else {
          // Fallback: commit immediately if preview element missing
          if (importMode === 'overwrite') state.transactions = [];
          parsed.forEach(t => state.transactions.push(t));
          _save();
          showStatus('import-status', `✓ Imported ${parsed.length} transactions.`, 'success', 0);
          render();
        }
      } catch(err) {
        showStatus('import-status', `Error reading file: ${err.message}`, 'error', 0);
      }
    };
    reader.readAsText(file, 'utf-8');
  });
}

// ── account switcher ───────────────────────────────────────────────────────
function updateAccountSwitcher() {
  const sel = document.getElementById('account-switcher');
  if (!sel) return;
  if (activeAccounts().length <= 1) {
    sel.style.display = 'none';
    document.getElementById('acct-home-btn')?.remove();
    return;
  }
  sel.style.display = '';
  sel.innerHTML = activeAccounts().map(a =>
    `<option value="${a.id}"${a.id === currentAccountId ? ' selected' : ''}>${_escHtml(a.name)}</option>`
  ).join('');
  // Inject home/picker button once
  if (!document.getElementById('acct-home-btn')) {
    const btn = document.createElement('button');
    btn.id        = 'acct-home-btn';
    btn.className = 'acct-home-btn';
    btn.title     = 'All Accounts';
    btn.textContent = '⊞';
    sel.insertAdjacentElement('beforebegin', btn);
    btn.addEventListener('click', () => {
      _navPush();
      _pageTransition = 'zoom-out';
      showingAccountPicker = true;
      render();
    });
  }
}

// ── version check ──────────────────────────────────────────────────────────
let _upToDate     = false;  // true when version.txt confirms we're on latest
let _latestVersion = null;  // set to the live version string if newer than ours

async function checkForUpdate() {
  try {
    const res  = await fetch('./version.txt?_=' + Date.now(), { cache: 'no-cache' });
    const live = (await res.text()).trim();
    if (!live) return;
    if (live !== VERSION) {
      // A newer version is available — update state and refresh picker if open
      const changed = _latestVersion !== live;
      _upToDate      = false;
      _latestVersion = live;
      if (changed && showingAccountPicker) render();
    } else {
      // We are on the latest version
      const changed = !_upToDate;
      _upToDate      = true;
      _latestVersion = VERSION;
      if (changed && showingAccountPicker) render();
    }
  } catch(e) { /* offline — skip */ }
}

async function forceUpdate() {
  // Clear the "seen version" flag so the What's New popup fires after reload
  localStorage.removeItem('slawminyaw_seen_version');
  try {
    // Delete the app's cached assets so the reload repopulates from the network.
    // (Keep the Google-fonts cache — it never changes.)
    if (window.caches) {
      const keys = await caches.keys();
      await Promise.all(keys.filter(k => !/fonts/i.test(k)).map(k => caches.delete(k)));
    }
    // IMPORTANT: do NOT unregister the service worker. Keeping it registered means
    // the reload below stays CONTROLLED, so it flows through the SW's network-first
    // (cache:'no-cache') fetch handler and pulls fresh app.js/style.css immediately.
    // Unregistering made the reload uncontrolled, so the browser's own HTTP cache
    // served stale files — the update only appeared after leaving + reopening the app.
    // Also nudge the SW to fetch any new sw.js in the background.
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg) { try { await reg.update(); } catch (e) {} }
    }
  } catch (e) { /* best-effort — fall through to reload regardless */ }
  // Cache-busting navigation so the HTML is re-fetched; sub-resources come fresh
  // via the controlling SW's no-cache fetch.
  window.location.replace(window.location.pathname + '?v=' + Date.now());
}

// Terminal-style update flow — types a boot log, then installs or reports up-to-date.
function _showUpdateTerminal() {
  if (document.getElementById('update-term-overlay')) return;
  haptic([10]);

  const overlay = document.createElement('div');
  overlay.id        = 'update-term-overlay';
  overlay.className = 'update-term-overlay';
  overlay.style.setProperty('--txn-accent', 'var(--accent)');
  overlay.innerHTML = `
    <div class="upd-term">
      <div class="txn-term-bar">
        <span class="txn-term-dot"></span><span class="txn-term-dot"></span><span class="txn-term-dot"></span>
        <span class="txn-term-title">budgetdawgs:~$ update</span>
      </div>
      <div class="txn-term-body" id="upd-term-body"></div>
    </div>`;
  document.body.appendChild(overlay);

  const body = overlay.querySelector('#upd-term-body');
  const addLine = (html, cls = '') => {
    const d = document.createElement('div');
    d.className = 'upd-line' + (cls ? ' ' + cls : '');
    d.innerHTML = html;
    body.appendChild(d);
  };
  let canClose = false;
  const close = () => { overlay.classList.add('update-term-out'); setTimeout(() => overlay.remove(), 260); };
  overlay.addEventListener('click', () => { if (canClose) close(); });

  setTimeout(() => addLine('&gt; checking remote……'), 200);
  setTimeout(() => addLine('&gt; comparing version……'), 800);
  setTimeout(async () => {
    await checkForUpdate();
    const newer = _latestVersion && _latestVersion !== VERSION;
    if (newer) {
      addLine(`&gt; <span class="upd-ok">v${_latestVersion} found</span> — installing <span class="txn-tcur">▋</span>`, 'upd-big');
      setTimeout(() => forceUpdate(), 1200); // navigates away (reload)
    } else {
      addLine(`&gt; <span class="upd-ok">up to date ✓</span> (v${VERSION})`, 'upd-big');
      addLine('// tap to close', 'upd-dim');
      canClose = true;
      setTimeout(() => { if (overlay.isConnected) close(); }, 2400);
    }
  }, 1450);
}

// ── what's new popup ──────────────────────────────────────────────────────
async function maybeShowWhatsNew() {
  const seenKey = 'slawminyaw_seen_version';
  if (localStorage.getItem(seenKey) === VERSION) return;
  const log   = await _loadChangelog();
  const entry = log.find(function(c) { return c.version === VERSION; });
  // Deliberately does NOT mark the version seen when there's no entry. Doing that
  // is what turned a missing changelog entry into a permanent silent no-op: the
  // flag was set on the first launch, so even shipping the entry later couldn't
  // bring the popup back. Now it stays pending and says so.
  if (!entry || !entry.changes.length) {
    console.warn('Budget DAWGs: no changelog entry for v' + VERSION + ' — What\'s New skipped.');
    return;
  }

  // Build with DOM methods — no nested template literals
  const overlay = document.createElement('div');
  overlay.id = 'whats-new-overlay';
  overlay.style.cssText = 'position:fixed;inset:0;z-index:10000;background:rgba(0,0,0,.7);backdrop-filter:blur(6px);display:flex;align-items:center;justify-content:center;padding:20px;';

  const card = document.createElement('div');
  card.style.cssText = 'background:var(--surface);border:1px solid var(--border);border-radius:22px;padding:24px 22px 20px;max-width:420px;width:100%;box-shadow:0 8px 48px rgba(0,0,0,.7);max-height:80dvh;display:flex;flex-direction:column;overflow:hidden;';

  const header = document.createElement('div');
  header.style.cssText = 'display:flex;align-items:center;gap:12px;margin-bottom:16px;flex-shrink:0';
  header.innerHTML = '<img src="' + mascotSrc() + '" style="width:44px;height:44px;object-fit:contain;flex-shrink:0" alt="">';
  const htext = document.createElement('div');
  const hlabel = document.createElement('div');
  hlabel.style.cssText = 'font-size:.65rem;font-weight:800;letter-spacing:.12em;color:var(--muted);text-transform:uppercase';
  hlabel.textContent = "What's New";
  const htitle = document.createElement('div');
  htitle.style.cssText = 'font-size:1.1rem;font-weight:800;color:var(--text)';
  htitle.textContent = 'Budget DAWGs v' + VERSION;
  htext.appendChild(hlabel);
  htext.appendChild(htitle);
  header.appendChild(htext);

  const list = document.createElement('ul');
  list.style.cssText = 'list-style:none;padding:0;margin:0;overflow-y:auto;flex:1;display:flex;flex-direction:column;gap:8px;padding-right:4px;';
  entry.changes.forEach(function(change) {
    const li = document.createElement('li');
    li.style.cssText = 'display:flex;gap:10px;align-items:flex-start;background:var(--surface2);border-radius:12px;padding:10px 12px;';
    const bullet = document.createElement('span');
    bullet.style.cssText = 'color:var(--accent);font-size:.9rem;flex-shrink:0;margin-top:1px';
    bullet.textContent = '✶';
    const text = document.createElement('span');
    text.style.cssText = 'font-size:.84rem;color:var(--text);line-height:1.45';
    text.textContent = change;
    li.appendChild(bullet);
    li.appendChild(text);
    list.appendChild(li);
  });

  const btn = document.createElement('button');
  btn.id = 'whats-new-ok';
  btn.style.cssText = 'margin-top:18px;width:100%;padding:14px;flex-shrink:0;background:var(--accent);color:#000;border:none;border-radius:13px;font-family:var(--font-body);font-size:.9rem;font-weight:800;cursor:pointer;letter-spacing:.04em;transition:opacity .15s;';
  btn.textContent = 'Got it';

  card.appendChild(header);
  card.appendChild(list);
  card.appendChild(btn);
  overlay.appendChild(card);
  document.body.appendChild(overlay);

  function dismiss() {
    localStorage.setItem(seenKey, VERSION);
    overlay.style.transition = 'opacity .25s';
    overlay.style.opacity = '0';
    setTimeout(function() { if (overlay.parentNode) overlay.remove(); }, 260);
  }
  btn.addEventListener('click', dismiss);
  overlay.addEventListener('click', function(e) { if (e.target === overlay) dismiss(); });
}

// ── dollar burst ───────────────────────────────────────────────────────────
function spawnDollarBurst(originEl) {
  const rect    = originEl.getBoundingClientRect();
  const cx      = rect.left + rect.width  / 2;
  const cy      = rect.top  + rect.height / 2;
  const theme   = (loadSettings().theme) || 'dark';
  const symbols = theme === 'gengar' || theme === 'bloodmoon'
    ? ['👻','🔮','👻','⚡','🔮','👻','✨']
    : theme === 'jurassicpark'
    ? ['🦖','🌿','🦖','🦕','🌿','🦖','🦕']
    : ['$','$','$','💸','$','💵','$'];
  const count   = 7;
  for (let i = 0; i < count; i++) {
    const el  = document.createElement('span');
    el.className = 'dollar-particle';
    el.textContent = symbols[i % symbols.length];
    // Spread evenly + tiny jitter so they fan out
    const angle = (i / count) * 360 + (Math.random() - 0.5) * 25;
    const dist  = 32 + Math.random() * 36;
    const dx    = Math.cos(angle * Math.PI / 180) * dist;
    const dy    = Math.sin(angle * Math.PI / 180) * dist - 10;
    const rot   = (Math.random() - 0.5) * 200;
    const delay = Math.random() * 60;
    el.style.cssText = `left:${cx}px;top:${cy}px;--dx:${dx}px;--dy:${dy}px;--rot:${rot}deg;animation-delay:${delay}ms`;
    document.body.appendChild(el);
    el.addEventListener('animationend', () => el.remove());
  }
}

// ── nav icon glitch ────────────────────────────────────────────────────────
function triggerNavGlitch(btn) {
  btn.classList.remove('nav-glitch-tap');
  void btn.offsetWidth; // force reflow to restart animation
  btn.classList.add('nav-glitch-tap');
  btn.addEventListener('animationend', () => btn.classList.remove('nav-glitch-tap'), { once: true });
}

// ── Screen flash + page-title glitch on tab navigation ─────────────────────
function _screenFlash() {
  // Capture NOW — _applyPageTransition resets _pageTransition to 'fade' ~1 rAF later
  const _isSlide = _pageTransition === 'slide-right' || _pageTransition === 'slide-left';
  // (Accent full-screen flash overlay removed — it tinted the whole UI on every
  //  navigation. The page-title glitch below is kept.)
  // Slides take 340ms — wait until the panel finishes sliding in before glitching the title
  // Fade/zoom: 80ms is enough for the new page to be visible
  setTimeout(() => {
    const _t = document.querySelector('.page-title');
    if (!_t) return;
    _t.classList.remove('page-title-glitch');
    void _t.offsetWidth;
    _t.classList.add('page-title-glitch');
    _t.addEventListener('animationend', () => _t.classList.remove('page-title-glitch'), { once: true });
  }, _isSlide ? 390 : 80);
}

// Universal icon tap glitch — same RGB-split effect on any element
function triggerIconGlitch(el) {
  if (!el) return;
  el.classList.remove('icon-glitch-tap');
  void el.offsetWidth;
  el.classList.add('icon-glitch-tap');
  el.addEventListener('animationend', () => el.classList.remove('icon-glitch-tap'), { once: true });
}

// ── biometric helpers ──────────────────────────────────────────────────────
function _b64ToUint8(b64) {
  const bin = atob(b64.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(bin, c => c.charCodeAt(0));
}
function _uint8ToB64(buf) {
  return btoa(String.fromCharCode(...new Uint8Array(buf)))
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
}
async function setupBiometric() {
  if (!window.PublicKeyCredential) return false;
  try {
    const chal = crypto.getRandomValues(new Uint8Array(32));
    const uid  = crypto.getRandomValues(new Uint8Array(16));
    const cred = await navigator.credentials.create({ publicKey: {
      challenge: chal,
      rp: { name: 'Budget DAWGs', id: window.location.hostname },
      user: { id: uid, name: 'dawg-user', displayName: 'Budget DAWGs User' },
      pubKeyCredParams: [{ alg: -7, type: 'public-key' }, { alg: -257, type: 'public-key' }],
      authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' },
      timeout: 60000,
    }});
    if (!cred) return false;
    localStorage.setItem('slawminyaw_biometric_cred', _uint8ToB64(cred.rawId));
    return true;
  } catch(e) { return false; }
}
async function verifyBiometric() {
  const credB64 = localStorage.getItem('slawminyaw_biometric_cred');
  if (!credB64 || !window.PublicKeyCredential) return false;
  try {
    const chal = crypto.getRandomValues(new Uint8Array(32));
    const assertion = await navigator.credentials.get({ publicKey: {
      challenge: chal,
      rpId: window.location.hostname,
      userVerification: 'required',
      allowCredentials: [{ id: _b64ToUint8(credB64), type: 'public-key' }],
      timeout: 60000,
    }});
    return !!assertion;
  } catch(e) { return false; }
}

// ── pin lock ───────────────────────────────────────────────────────────────
function showPinLock(onSuccess) {
  const existing = document.getElementById('pin-lock-overlay');
  if (existing) existing.remove();
  const saved      = localStorage.getItem('slawminyaw_pin');
  const bioEnabled = !!localStorage.getItem('slawminyaw_biometric_cred');

  function showPinUI() {
    if (!saved) { onSuccess(); return; }
    let entered = '';
    const overlay = document.createElement('div');
    overlay.id = 'pin-lock-overlay';
    overlay.className = 'pin-lock-overlay';
    overlay.innerHTML = `
      <div class="pin-lock-card">
        <div class="pin-lock-title">Enter PIN</div>
        <div class="pin-dots" id="pin-dots">
          <span class="pin-dot"></span><span class="pin-dot"></span><span class="pin-dot"></span><span class="pin-dot"></span>
        </div>
        <div class="pin-numpad">
          ${[1,2,3,4,5,6,7,8,9,'',0,'⌫'].map(k => `<button class="pin-key${k===''?' pin-key-blank':''}" data-key="${k}">${k}</button>`).join('')}
        </div>
        <div id="pin-error" class="pin-error"></div>
      </div>`;
    document.body.appendChild(overlay);
    function updateDots() {
      overlay.querySelectorAll('.pin-dot').forEach((d, i) => d.classList.toggle('filled', i < entered.length));
    }
    overlay.querySelectorAll('.pin-key').forEach(btn => {
      btn.addEventListener('click', () => {
        const k = btn.dataset.key;
        if (k === '⌫') { entered = entered.slice(0, -1); }
        else if (k !== '' && entered.length < 4) { entered += k; }
        updateDots();
        if (entered.length === 4) {
          const checkPin = async () => {
            let match = false;
            if (saved.length === 4) {
              // Legacy plain-text PIN — verify and silently migrate to hash
              match = (entered === saved);
              if (match) { const h = await _hashPin(entered); localStorage.setItem('slawminyaw_pin', h); }
            } else {
              match = ((await _hashPin(entered)) === saved);
            }
            if (match) { overlay.remove(); onSuccess(); }
            else {
              overlay.querySelector('#pin-error').textContent = 'Incorrect PIN';
              entered = ''; updateDots();
              setTimeout(() => { if (overlay.isConnected) overlay.querySelector('#pin-error').textContent = ''; }, 1500);
            }
          };
          checkPin();
        }
      });
    });
  }

  if (!saved && !bioEnabled) { onSuccess(); return; }

  // Push a history entry so the back button can't bypass the lock screen
  history.pushState({ dawgLock: true }, '');

  if (bioEnabled) {
    // Block the UI immediately so the app content isn't visible while waiting
    const blocker = document.createElement('div');
    blocker.id = 'bio-lock-overlay';
    blocker.style.cssText = 'position:fixed;inset:0;z-index:9998;background:var(--bg,#0f0f14);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:18px';
    blocker.innerHTML = `
      <img src="${mascotSrc()}" style="width:90px;opacity:.75;filter:drop-shadow(0 4px 20px rgba(0,0,0,.7))">
      <div style="font-size:.9rem;color:var(--muted,#b0aec8);letter-spacing:.04em">Verifying identity…</div>`;
    document.body.appendChild(blocker);

    verifyBiometric().then(ok => {
      blocker.remove();
      if (ok) { onSuccess(); return; }
      if (saved) showPinUI();
      else onSuccess();
    }).catch(() => {
      blocker.remove();
      if (saved) showPinUI();
      else onSuccess();
    });
    return;
  }
  showPinUI();
}

function makeDawgNavBtn(key) {
  const item   = NAV_ITEMS.find(n => n.key === key) || { key, label: key };
  const srcSvg = document.querySelector(`.nav-btn[data-tab="${key}"] .nav-icon svg`);
  const btn    = document.createElement('button');
  btn.className    = 'dawg-nav-btn';
  btn.dataset.tab  = key;
  btn.innerHTML    = `<span class="dawg-nav-icon">${srcSvg ? srcSvg.outerHTML : ''}</span><span class="dawg-nav-lbl">${item.label}</span>`;
  btn.addEventListener('click', () => { triggerNavGlitch(btn); showTab(btn.dataset.tab); });
  return btn;
}

// For debt accounts, swap the (inapplicable) Weekly slot for the next sensible tab.
function _navKeyForAccount(key, layout) {
  if (key === 'weekly' && _isDebtAcct(_currentAcct())) {
    for (const alt of ['debt', 'ledger', 'bills', 'budgets']) {
      if (!layout.includes(alt)) return alt;
    }
    return 'debt';
  }
  return key;
}

function renderDawgNav() {
  const nav    = document.getElementById('dawg-bottom-nav');
  const center = nav?.querySelector('.dawg-nav-center-btn');
  if (!nav || !center) return;
  const layout = loadNavLayout().map((k, _i, arr) => _navKeyForAccount(k, arr)); // 4 keys

  // Remove old configurable buttons
  nav.querySelectorAll('.dawg-nav-btn:not(.dawg-nav-center-btn)').forEach(b => b.remove());

  // Left 2: insert before center; Right 2: append after center
  nav.insertBefore(makeDawgNavBtn(layout[0]), center);
  nav.insertBefore(makeDawgNavBtn(layout[1]), center);
  nav.appendChild(makeDawgNavBtn(layout[2]));
  nav.appendChild(makeDawgNavBtn(layout[3]));

  // Sync active state
  nav.querySelectorAll('.dawg-nav-btn[data-tab]').forEach(b =>
    b.classList.toggle('dawg-nav-active', b.dataset.tab === currentTab));
}

function openNavEditSheet() {
  if (document.getElementById('nav-edit-ov')) return;

  const NAV_SLOTS = 4;
  let slots = [...loadNavLayout()]; // 4 keys currently in nav
  let selectedSlot = null;          // index 0-3 of the slot being edited

  const ov = document.createElement('div');
  ov.id = 'nav-edit-ov';
  ov.className = 'dash-edit-ov';
  document.body.appendChild(ov);

  function itemFor(key) { return NAV_ITEMS.find(n => n.key === key); }

  function buildSlotsHtml() {
    // Visual order mirrors the actual nav bar: slot0 slot1 [🐕] slot2 slot3
    return `
      <div class="nem-slots" id="nem-slots">
        ${slots.map((key, i) => {
          const item = itemFor(key);
          const active = i === selectedSlot ? ' nem-slot-active' : '';
          return `<button class="nem-slot-btn${active}" data-slot="${i}">
            <span class="nem-slot-num">${i < 2 ? i + 1 : i + 2}</span>
            <span class="nem-slot-icon">${item?.icon || ''}</span>
            <span class="nem-slot-lbl">${item?.label || key}</span>
          </button>`;
        }).join('')}
      </div>`;
  }

  function buildPickerHtml() {
    if (selectedSlot === null) {
      return `<p class="nem-picker-hint">Tap a slot above to change it</p>`;
    }
    const currentKey = slots[selectedSlot];
    const available  = NAV_ITEMS.filter(n => !n.required);
    const options = available.map(item => {
      const isCurrent    = item.key === currentKey;
      const isOtherSlot  = !isCurrent && slots.includes(item.key);
      return `<button class="nem-pick-btn${isCurrent ? ' nem-pick-current' : ''}" data-pick="${item.key}">
        <span class="nem-pick-icon">${item.icon}</span>
        <span class="nem-pick-lbl">${item.label}</span>
        ${isCurrent    ? '<span class="nem-pick-check">✓</span>'  : ''}
        ${isOtherSlot  ? '<span class="nem-pick-swap">⇄ swap</span>' : ''}
      </button>`;
    }).join('');
    return `
      <p class="nem-picker-label">Slot ${selectedSlot < 2 ? selectedSlot + 1 : selectedSlot + 2} — pick a section:</p>
      <div class="nem-picker">${options}</div>`;
  }

  function rebuild() {
    ov.innerHTML = `
      <div class="dash-edit-sheet" id="nav-edit-sheet">
        <div class="dem-grabber"></div>
        <div class="dem-hdr">
          <span class="dem-title">Customize Nav Bar</span>
          <button class="dem-close" id="nem-close">✕</button>
        </div>
        <p class="dem-hint">Tap a slot · pick a section to swap it in</p>
        ${buildSlotsHtml()}
        <div class="nem-picker-wrap" id="nem-picker-wrap">${buildPickerHtml()}</div>
        <div class="dem-footer">
          <button class="dem-done" id="nem-done">Done</button>
        </div>
      </div>`;
    attachHandlers();
  }

  function attachHandlers() {
    ov.addEventListener('click', e => { if (e.target === ov) exitEdit(false); });
    ov.querySelector('#nem-close')?.addEventListener('click', () => exitEdit(false));
    ov.querySelector('#nem-done')?.addEventListener('click',  () => exitEdit(true));

    // Slot button taps — select or deselect
    ov.querySelector('#nem-slots')?.addEventListener('click', e => {
      const btn = e.target.closest('.nem-slot-btn');
      if (!btn) return;
      const idx = parseInt(btn.dataset.slot, 10);
      selectedSlot = (selectedSlot === idx) ? null : idx;
      rebuild();
    });

    // Picker taps — assign or swap
    ov.querySelector('#nem-picker-wrap')?.addEventListener('click', e => {
      const btn = e.target.closest('.nem-pick-btn');
      if (!btn || selectedSlot === null) return;
      const pickedKey  = btn.dataset.pick;
      const currentKey = slots[selectedSlot];
      if (pickedKey === currentKey) { selectedSlot = null; rebuild(); return; }
      // If picked key is in another slot, swap those two slots
      const otherIdx = slots.indexOf(pickedKey);
      if (otherIdx !== -1) slots[otherIdx] = currentKey;
      slots[selectedSlot] = pickedKey;
      selectedSlot = null;
      rebuild();
    });
  }

  function exitEdit(save) {
    ov.remove();
    if (save) { saveNavLayout(slots); renderDawgNav(); }
  }

  rebuild();
}

// ── init ───────────────────────────────────────────────────────────────────
document.querySelectorAll('.nav-btn').forEach(btn =>
  btn.addEventListener('click', () => {
    triggerNavGlitch(btn);
    showTab(btn.dataset.tab);
  }));

// DAWG bottom nav — built dynamically from saved layout
renderDawgNav();
document.getElementById('dawg-nav-accts')?.addEventListener('click', () => {
  const _centerBtn = document.getElementById('dawg-nav-accts');
  if (_centerBtn) {
    _centerBtn.classList.remove('nav-dob-tap');
    void _centerBtn.offsetWidth;
    _centerBtn.classList.add('nav-dob-tap');
    // Listen on the child img — that's where the animation runs
    const _dobImg = _centerBtn.querySelector('.dawg-nav-dob') || _centerBtn;
    _dobImg.addEventListener('animationend', () => _centerBtn.classList.remove('nav-dob-tap'), { once: true });
  }
  showTab('dashboard');
});
// Long-press on DAWG nav bar opens nav customization
(function() {
  const _nav = document.getElementById('dawg-bottom-nav');
  if (!_nav) return;
  let _lpt = null, _sx = 0, _sy = 0;
  const _clear = () => { clearTimeout(_lpt); _lpt = null; };
  _nav.addEventListener('pointerdown', e => {
    if (e.target.closest('.dawg-nav-center-btn')) return;
    _sx = e.clientX; _sy = e.clientY;
    _lpt = setTimeout(() => { _clear(); openNavEditSheet(); }, 600);
  });
  _nav.addEventListener('pointerup',     _clear);
  _nav.addEventListener('pointercancel', _clear);
  // Only cancel if the finger actually moved (8px threshold prevents phantom micro-moves)
  _nav.addEventListener('pointermove', e => {
    if (Math.abs(e.clientX - _sx) > 8 || Math.abs(e.clientY - _sy) > 8) _clear();
  });
})();
// DAWG persistent topbar — hamburger, accounts grid, account pill (permanent HTML elements)
document.getElementById('dawg-hamburger')?.addEventListener('click', () => {
  triggerIconGlitch(document.getElementById('dawg-hamburger'));
  openDawgDrawer();
});
document.getElementById('dawg-accts-btn')?.addEventListener('click', () => {
  triggerIconGlitch(document.getElementById('dawg-accts-btn'));
  _navPush();
  _pageTransition = 'zoom-out';
  showingAccountPicker = true;
  render();
});
document.getElementById('dawg-acct-switch')?.addEventListener('click', () => {
  triggerIconGlitch(document.getElementById('dawg-acct-switch'));
  toggleDawgAcctDropdown();
});
// DAWG drawer close + item listeners (permanent HTML elements)
document.getElementById('dawg-drawer-close')?.addEventListener('click', closeDawgDrawer);
document.getElementById('dawg-drawer-overlay')?.addEventListener('click', closeDawgDrawer);
document.querySelectorAll('.dawg-drawer-item').forEach(btn =>
  btn.addEventListener('click', () => {
    const icon = btn.querySelector('.dawg-di-icon');
    if (icon) triggerIconGlitch(icon);
    closeDawgDrawer();
    if (btn.dataset.tab === '__setup__') {
      const settings = loadSettings();
      settings.gettingStarted = { ...(settings.gettingStarted || {steps:{}}), dismissed:false };
      saveSettings(settings); showTab('dashboard');
    }
    else if (btn.dataset.tab === '__accounts__') { _navPush(); showingAccountPicker = true; render(); }
    else showTab(btn.dataset.tab);
  }));

// ── PWA install prompt ────────────────────────────────────────────────────
let _pwaInstallPrompt = null;

// Chrome/Edge/Android: browser fires this when the app is installable
window.addEventListener('beforeinstallprompt', e => {
  e.preventDefault();
  _pwaInstallPrompt = e;
  const btn = document.getElementById('pwa-install-btn');
  if (btn) {
    btn.classList.remove('hidden');
    const lbl = document.getElementById('pwa-install-lbl');
    if (lbl) lbl.textContent = 'Add to Home Screen';
  }
});

// Hide the button once the app has been installed
window.addEventListener('appinstalled', () => {
  _pwaInstallPrompt = null;
  document.getElementById('pwa-install-btn')?.classList.add('hidden');
});

// iOS/Safari doesn't fire beforeinstallprompt — detect it and show a tip button instead
(function() {
  const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);
  const isInStandaloneMode = window.navigator.standalone === true;
  if (isIos && !isInStandaloneMode) {
    const btn = document.getElementById('pwa-install-btn');
    if (btn) {
      btn.classList.remove('hidden');
      const lbl = document.getElementById('pwa-install-lbl');
      if (lbl) lbl.textContent = 'Add to Home Screen (iOS tip)';
    }
  }
})();

document.getElementById('pwa-install-btn')?.addEventListener('click', async () => {
  // iOS: show a tip since the browser handles installation manually
  const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);
  if (isIos || !_pwaInstallPrompt) {
    closeDawgDrawer();
    setTimeout(() => {
      alert('To install: tap the Share button (the box with an arrow) at the bottom of Safari, then tap "Add to Home Screen".');
    }, 300);
    return;
  }
  closeDawgDrawer();
  _pwaInstallPrompt.prompt();
  const { outcome } = await _pwaInstallPrompt.userChoice;
  if (outcome === 'accepted') {
    _pwaInstallPrompt = null;
    document.getElementById('pwa-install-btn')?.classList.add('hidden');
  }
});


// Default keyboard Done dismisses the keyboard; the compact entry form and
// explicit input handlers own their Next/Save behavior.
document.addEventListener('keydown', e => {
  if (e.key !== 'Enter' || e.defaultPrevented || e.isComposing) return;
  const el = e.target;
  if (el.closest('#entry-form')) return;
  if (el.tagName !== 'INPUT' && el.tagName !== 'SELECT') return;
  // Let date inputs handle Enter natively
  if (el.type === 'date') return;
  e.preventDefault();
  el.blur();
}, { passive: false });

// System back button — navigates within the app before exiting
window.addEventListener('popstate', () => {
  // Lock screens always block back navigation
  if (document.getElementById('pin-lock-overlay') || document.getElementById('bio-lock-overlay')) {
    history.pushState({ dawgLock: true }, '');
    return;
  }
  const toolClose=document.querySelector('.tool-overlay [data-close]');
  if(toolClose) {toolClose.click();history.pushState({dawgNav:true},'');return;}
  // Close the quick-add sheet first if it's open (its history entry was just consumed)
  const fastAdd = document.getElementById('fast-add-overlay');
  if (fastAdd) { (fastAdd._closeFromPop || (() => fastAdd.remove()))(); return; }
  const bankReview=document.getElementById('reconcile-overlay');
  if (bankReview) { bankReview.querySelector('#reconcile-cancel').click(); history.pushState({dawgNav:true},''); return; }
  // Close any open modal/drawer first before actually going back
  const drawer = document.getElementById('dawg-drawer');
  if (drawer && !drawer.classList.contains('hidden')) { closeDawgDrawer(); history.pushState({ dawgNav: true }, ''); return; }
  const dropdown = document.getElementById('dawg-acct-dropdown');
  if (dropdown && !dropdown.classList.contains('hidden')) { dropdown.classList.add('hidden'); history.pushState({ dawgNav: true }, ''); return; }
  // Navigate to previous app state
  if (_navStack.length > 0) {
    const prev = _navStack.pop();
    _navigatingBack = true;
    // Restore account if it changed
    if (prev.accountId && prev.accountId !== currentAccountId) {
      currentAccountId = prev.accountId;
      _loadAccountData(prev.accountId);
      updateAccountSwitcher();
    }
    showingAccountPicker = prev.picker;
    const _bFromIdx = NAV_TABS.indexOf(currentTab);
    const _bToIdx   = NAV_TABS.indexOf(prev.tab);
    const _bBothNav = _bFromIdx !== -1 && _bToIdx !== -1;
    _pageTransition = (prev.picker || showingAccountPicker)
      ? 'zoom-out'
      : (prev.tab === 'dashboard')
        ? 'zoom-out'
        : (_bBothNav && _bFromIdx !== _bToIdx)
          ? (_bToIdx < _bFromIdx ? 'slide-left' : 'slide-right')
          : 'fade';
    currentTab = prev.tab;
    if (_dawgSparkGlobal) { _dawgSparkGlobal.destroy(); _dawgSparkGlobal = null; }
    document.querySelectorAll('.nav-btn').forEach(b =>
      b.classList.toggle('active', b.dataset.tab === prev.tab));
    document.querySelectorAll('.dawg-nav-btn[data-tab]').forEach(b =>
      b.classList.toggle('dawg-nav-active', b.dataset.tab === prev.tab));
    render();
    _navigatingBack = false;
  }
  // If stack is empty, fall through — browser exits the PWA (correct behaviour)
});

(async () => {
  // Test harness (tests.html) loads app.js only to exercise the pure helpers — skip boot.
  if (window.__APP_TEST__) return;
  // If a lock is configured, cover the app content immediately so it can't be
  // glimpsed between the splash fading out and the biometric/PIN overlay appearing.
  const _hasLock = !!localStorage.getItem('slawminyaw_pin') || !!localStorage.getItem('slawminyaw_biometric_cred');
  let _earlyBlocker = null;
  if (_hasLock) {
    _earlyBlocker = document.createElement('div');
    _earlyBlocker.style.cssText = 'position:fixed;inset:0;z-index:9997;background:var(--bg,#0f0f14)';
    document.body.appendChild(_earlyBlocker);
  }
  // Start reading data WHILE the splash is up rather than after it. Both only
  // touch localStorage and memory — nothing is rendered until the callback below —
  // so the splash minimum and the load overlap instead of stacking.
  // Before anything reads storage: if the last session ended while screenshot
  // mode was on, the real data is still in the backup entry. Put it back.
  recoverFromDemoMode();
  const _freshInstall = !localStorage.getItem(ACCOUNTS_KEY) && !localStorage.getItem(STORAGE_KEY);
  const _loadStarted = api.load();
  // Don't let a load failure surface as an unhandled rejection while we wait on
  // the splash; the await below re-throws it into the existing try/catch.
  _loadStarted.catch(() => {});

  await runSplash();
  showPinLock(async () => {
    _earlyBlocker?.remove();
    try {
    await _loadStarted;
    if (_freshInstall && !loadSettings().gettingStarted) {
      const settings = loadSettings(); settings.gettingStarted = { steps: {} }; saveSettings(settings);
    }
    await processRecurring();
    initSoundsToggle();
    initTapHaptics();
    applySettings();
    maybeDailySnapshot();   // one automatic restore point per day
    // Re-fit logo once custom fonts finish loading — applySettings fires before
    // web fonts are ready, so the first measurement uses the fallback font width.
    updateAccountSwitcher();
    document.getElementById('account-switcher')?.addEventListener('change', async e => {
      await api.switchAccount(e.target.value, true);
    });
    if (state.accounts.length > 1) showingAccountPicker = true;
    // Seed base history entry — back button will hit popstate with an empty stack and exit cleanly
    history.replaceState({ dawgBase: true }, '');
    render();
    if (window.__boot) window.__boot.firstRender = performance.now();
    // Reveal the app now that the first frame is painted — eliminates the raw-HTML flash.
    // Belt AND braces: this was rAF-only, which leaves the app at opacity 0 forever if
    // frames never arrive (throttled or backgrounded renderer) — a blank screen once the
    // splash has gone. It matters more now that the splash exits by opening a hole onto
    // the app: the hole must reveal something. Both paths are idempotent.
    const _revealApp = () => {
      const appEl = document.getElementById('app');
      if (appEl) appEl.style.opacity = '1';
    };
    requestAnimationFrame(_revealApp);
    setTimeout(_revealApp, 60);
    // Defer non-critical startup work — badges, bill/notes notifications,
    // what's-new modal, paycheck/contribution catch-up, and the update check —
    // to idle time so none of it competes with first paint or the user's first tap.
    const _runIdle = (typeof requestIdleCallback === 'function')
      ? cb => requestIdleCallback(cb, { timeout: 2000 })
      : cb => setTimeout(cb, 200);
    _runIdle(() => {
      updateBillBadge();
      checkBillNotifications();
      updateNotesBadge();
      checkNotesAlert();
      maybeShowWhatsNew();
      _runAutoBackupCheck();
      _checkPaychecks();
      _checkContributions();
      checkForUpdate();
      // Charts stay truly on-demand. Warming Chart.js here made every launch fetch
      // and parse it even when the user never opened a chart.
    });

    // ── swipe between tabs ────────────────────────────────────────────────
    (function attachSwipeTabs() {
      const mc = document.getElementById('main-content');
      if (!mc) return;
      let tx0 = 0, ty0 = 0, swipeTouchTarget = null;
      mc.addEventListener('touchstart', e => {
        tx0 = e.touches[0].clientX; ty0 = e.touches[0].clientY;
        swipeTouchTarget = e.target;
      }, { passive: true });
      mc.addEventListener('touchend', e => {
        // Never swipe tabs when the accounts overview or an account is showing
        if (showingAccountPicker) return;
        // Respect row actions, the balance chart, and horizontal shortcut gestures.
        if (swipeTouchTarget?.closest('.ledger-row,.overview-spark,.tool-overlay,#entry-recent')) return;
        // Never swipe tabs when the gesture started on a range slider
        if (swipeTouchTarget && (
          (swipeTouchTarget.tagName === 'INPUT' && swipeTouchTarget.type === 'range') ||
          swipeTouchTarget.classList.contains('slider')
        )) return;
        const dx = e.changedTouches[0].clientX - tx0;
        const dy = Math.abs(e.changedTouches[0].clientY - ty0);
        if (Math.abs(dx) < 55 || dy > 45) return;
        const _settings = loadSettings();
        const isDawg    = THEMES[(_settings.theme)||'dark']?.dawg;
        let visible;
        if (isDawg) {
          // In DAWG mode only swipe between the 5 nav bar tabs
          visible = loadNavLayout();
        } else {
          const hidden = _settings.hiddenTabs || [];
          visible = NAV_ITEMS.map(n => n.key).filter(k => !hidden.includes(k));
        }
        const idx = visible.indexOf(currentTab);
        if (dx < 0 && idx < visible.length - 1) showTab(visible[idx + 1]);
        else if (dx > 0 && idx > 0)              showTab(visible[idx - 1]);
      }, { passive: true });
    })();

    // ── pull to refresh ───────────────────────────────────────────────────
    (function attachPullToRefresh() {
      const mc = document.getElementById('main-content');
      if (!mc) return;
      const ind = document.createElement('div');
      ind.className = 'ptr-indicator';
      ind.innerHTML = '<div class="ptr-spinner"></div>';
      (document.getElementById('app') || document.body).appendChild(ind);
      const TH = 72; // pull distance (px) to trigger a refresh
      let startY = 0, dist = 0, active = false, refreshing = false;
      mc.addEventListener('touchstart', e => {
        // Only arm at the very top of the scroll, and not over the accounts picker
        if (refreshing || mc.scrollTop > 0 || showingAccountPicker) { active = false; return; }
        startY = e.touches[0].clientY; active = true; dist = 0;
      }, { passive: true });
      mc.addEventListener('touchmove', e => {
        if (!active || refreshing) return;
        dist = e.touches[0].clientY - startY;
        if (dist <= 0) { ind.style.transform = ''; ind.style.opacity = ''; return; }
        const pull = Math.min(dist * 0.5, 90);
        ind.style.transform = `translateX(-50%) translateY(${pull}px)`;
        ind.style.opacity = Math.min(pull / TH, 1);
        ind.classList.toggle('ptr-ready', dist > TH);
      }, { passive: true });
      mc.addEventListener('touchend', () => {
        if (!active || refreshing) return;
        active = false;
        if (dist > TH) {
          refreshing = true;
          ind.classList.add('ptr-spinning');
          ind.style.transform = 'translateX(-50%) translateY(60px)';
          ind.style.opacity = '1';
          setTimeout(() => {
            rerenderKeepScroll();
            ind.classList.remove('ptr-spinning', 'ptr-ready');
            ind.style.transform = ''; ind.style.opacity = '';
            refreshing = false;
          }, 520);
        } else {
          ind.style.transform = ''; ind.style.opacity = '';
          ind.classList.remove('ptr-ready');
        }
      }, { passive: true });
    })();

    // ── auto-theme: update when system preference changes ─────────────────
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
      const s = loadSettings();
      if ((s.theme || 'dark') === 'auto') { applySettings(); rerenderKeepScroll(); }
    });

    // Re-run paycheck / contribution catch-up when the app regains focus.
    // (Initial run is deferred to idle above.)
    window.addEventListener('focus', _checkPaychecks);
    window.addEventListener('focus', _checkContributions);

    // Check for a new version on focus and every 2 minutes while open.
    // (Initial check is deferred to idle above.)
    window.addEventListener('focus', checkForUpdate);
    setInterval(checkForUpdate, 120_000);

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('./sw.js').then(reg => {
        reg.update();
        window.addEventListener('focus', () => reg.update());
      }).catch(() => {});
      // Auto-reload when a NEW service worker takes over a page that was ALREADY
      // controlled (a genuine background update). Skip the first-claim case: right
      // after a forced update the page reloads uncontrolled, then the fresh SW claims
      // it via clients.claim() — reloading again there caused a double splash.
      let _swReloaded = false;
      const _wasControlled = !!navigator.serviceWorker.controller;
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (!_wasControlled || _swReloaded) return;
        _swReloaded = true;
        window.location.reload();
      });
    }
    } catch(err) {
      // Surface init errors — always make the app visible so the error message isn't hidden
      console.error('[Budget DAWGs] Init error:', err);
      const appEl2 = document.getElementById('app');
      if (appEl2) appEl2.style.opacity = '1';
      const mc = document.getElementById('main-content');
      if (mc) mc.innerHTML = `<div style="padding:32px 24px;text-align:center">
        <div style="font-size:1.1rem;font-weight:700;color:var(--danger);margin-bottom:8px">Something went wrong loading the app.</div>
        <div style="font-size:.85rem;color:var(--muted);margin-bottom:20px">${err?.message || 'Unknown error'}</div>
        <button onclick="location.reload()" style="padding:12px 28px;background:var(--accent);color:#000;border:none;border-radius:12px;font-weight:700;font-size:.9rem;cursor:pointer">Reload</button>
      </div>`;
    }
  });
})();
