'use strict';

// Presentation-only spending charts. Artwork is separate from the normalized
// data paths: changing a style or animating a highlight never changes a value.
const SpendingMeters = (() => {
  const own = (object, key) => Object.prototype.hasOwnProperty.call(object, key);
  const rail = 'M8 12 H136';
  const ring = 'M50 14 A36 36 0 1 1 50 86 A36 36 0 1 1 50 14';
  const presets = {
    classic:{name:'Clean rail',group:'Minimal',path:rail},
    edge:{name:'OLED edge',group:'Minimal',path:rail},
    satin:{name:'Satin rail',group:'Minimal',path:rail},
    pebble:{name:'Soft Pebble',group:'Minimal',badge:true,path:'M50 13 H66 Q87 13 87 34 V66 Q87 87 66 87 H34 Q13 87 13 66 V34 Q13 13 34 13 Z'},
    skyarc:{name:'Open arc',group:'Minimal',badge:true,path:'M22 78 A40 40 0 1 1 78 78'},
    chrome:{name:'Silver ring',group:'Minimal',badge:true,path:ring},
    denim:{name:'Stitched rail',group:'Materials',path:rail},
    ember:{name:'Ember channel',group:'Materials',path:rail},
    teeth:{name:'Amber teeth',group:'Materials',path:rail},
    brass:{name:'Etched brass',group:'Materials',path:rail},
    steel:{name:'Steel rail',group:'Materials',path:'M10 12 H134'},
    inlay:{name:'Emerald inlay',group:'Materials',path:rail},
    layered:{name:'Layered rail',group:'Materials',path:rail},
    editor:{name:'Editor status',group:'Tech & hardware',path:'M14 12 H130'},
    terminal:{name:'PowerShell blocks',group:'Tech & hardware',path:rail,segments:true},
    command:{name:'Command blocks',group:'Tech & hardware',path:rail,segments:true},
    circuit:{name:'Circuit rail',group:'Tech & hardware',path:'M8 16 H36 L44 8 H100 L108 16 H136'},
    desktop:{name:'Desktop panel',group:'Tech & hardware',path:rail},
    orbital:{name:'Orbital arc',group:'Tech & hardware',badge:true,path:ring,segments:true},
    bits:{name:'Memory Rail',group:'Tech & hardware',path:rail,segments:true},
    core:{name:'Core Ring',group:'Tech & hardware',badge:true,path:ring,asset:'core-frame.png',view:'3.1250 2.6042 93.2292 94.2708'},
    hex:{name:'Circuit Cell',group:'Tech & hardware',badge:true,path:'M50 12 L83 31 V69 L50 88 L17 69 V31 Z',segments:true},
    ghost:{name:'Ghost energy',group:'Characters',badge:true,path:ring,asset:'ghost-frame.png',view:'9.3750 12.5000 80.2083 77.6042'},
    dragon:{name:'Flame-forged rail',group:'Characters',path:'M10 12 H134'},
    shell:{name:'Shell current',group:'Characters',badge:true,path:'M50 15 C70 15 82 28 83 47 C84 66 74 82 61 88 C54 92 46 92 39 88 C26 82 16 66 17 47 C18 28 30 15 50 15 Z',asset:'shell-frame.png',view:'9.8958 6.2500 79.1667 88.5417'},
    field:{name:'Football field',group:'Sports',path:'M8 12 H136'},
    diamond:{name:'Baseball diamond',group:'Sports',badge:true,path:'M50 12 L88 50 L50 88 L12 50 Z'},
    shield:{name:'Forged shield',group:'Sports',badge:true,path:'M50 16 Q65 19 77 25 L74 54 Q69 72 50 85 Q31 72 26 54 L23 25 Q35 19 50 16 Z',asset:'knights-frame.png',view:'13.5417 4.6875 72.9167 87.5000'},
    court:{name:'Court arc',group:'Sports',badge:true,path:'M14 76 A36 36 0 0 1 86 76'},
  };
  const themes = {
    dark:'classic',oled:'edge',vscode:'editor',powershell:'terminal',cmd:'command',kali:'circuit',mintlinux:'desktop',ubuntu:'orbital',
    light:'pebble',denim:'denim',ember:'ember',jurassicpark:'brass',darkslate:'steel',lux:'inlay',auto:'classic',custom:'classic',customlight:'pebble',
    lightsky:'skyarc',lightrose:'satin',lightsand:'layered',amber:'teeth',lightsilver:'chrome',gengar:'ghost',bloodmoon:'ghost',charizard:'dragon',squirtle:'shell',
    bears:'field',dodgers:'diamond',knights:'shield',celtics:'court',
  };
  const escape = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const cents = value => Number.isFinite(Number(value)) ? Math.max(0, Math.round(Number(value) * 100) / 100) : 0;
  const money = new Intl.NumberFormat('en-US', {style:'currency',currency:'USD'});
  let serial = 0, observer = null, pausedBound = false;
  const watched = new Set();

  function resolve(period, settings = {}, systemDark) {
    const preference = period === 'day' ? settings.dailyMeterStyle : settings.weeklyMeterStyle;
    let theme = own(themes, settings.theme) ? settings.theme : 'dark';
    if (theme === 'auto') {
      const dark = typeof systemDark === 'boolean' ? systemDark : typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)').matches : true;
      theme = dark ? 'dark' : 'light';
    }
    const key = preference !== 'theme' && own(presets, preference) ? preference : themes[theme];
    return {key,theme,...presets[key],motion:settings.meterMotion === 'still' ? 'still' : 'subtle'};
  }
  function values(spent, allowed) {
    spent = cents(spent); allowed = cents(allowed);
    return {spent,allowed,over:cents(spent-allowed),percent:allowed > 0 ? Math.min(100, spent / allowed * 100) : spent > 0 ? 100 : 0};
  }
  function guides(key) {
    // Tick marks and guide lines are chart axes; they carry no invented values.
    if (key === 'field') return 'M8 5 H136 M8 19 H136 M20 7 V17 M40 7 V17 M60 7 V17 M80 7 V17 M100 7 V17 M120 7 V17';
    if (key === 'editor') return 'M10 5 H5 V19 H10 M134 5 H139 V19 H134';
    if (key === 'denim') return 'M9 4 H135 M9 20 H135';
    if (['steel','ember','dragon','bits'].includes(key)) return 'M9 3 H135 L142 10 V14 L135 21 H9 L2 14 V10 Z';
    if (['brass','inlay','layered','desktop'].includes(key)) return 'M8 4 H136 M8 20 H136';
    if (key === 'court') return 'M14 83 H86 M28 77 A22 22 0 0 1 72 77';
    if (key === 'diamond') return 'M50 5 L95 50 L50 95 L5 50 Z';
    if (key === 'chrome') return 'M50 8 A42 42 0 1 1 50 92 A42 42 0 1 1 50 8';
    return '';
  }
  function render({period='week',spent=0,allowed=0,label='',preview=false} = {}, settings = loadSettings()) {
    const design = resolve(period, settings), value = values(spent,allowed);
    const id = `spend-meter-${++serial}`, badge = !!design.badge, view = badge ? (design.view || '0 0 100 100') : '0 0 144 24';
    const width = design.key === 'shield' ? 3.5 : badge ? 5 : design.key === 'edge' ? 2 : 6;
    const segments = design.segments ? ' stroke-dasharray="3.5 1.5"' : '';
    const guide = guides(design.key);
    const description = `${money.format(value.spent)} spent of ${money.format(value.allowed)} allowed${value.over > 0 ? ', '+money.format(value.over)+' over limit' : ''}${preview ? ', example values' : ''}`;
    const path = `d="${design.path}" pathLength="100"`;
    const wrapper = `<span class="spending-meter meter-${design.key}${badge ? ' meter-badge' : ' meter-rail'}${value.over > 0 ? ' meter-over' : ''}" data-meter-style="${design.key}" data-meter-period="${period === 'day' ? 'day' : 'week'}" data-meter-motion="${design.motion}" data-meter-active="${value.percent > 0}" data-meter-percent="${value.percent.toFixed(5)}" role="progressbar" aria-label="${escape(label || (period === 'day' ? 'Daily spending' : 'Weekly spending'))}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(value.percent)}" aria-valuetext="${escape(description)}">`;
    if (design.key === 'teeth') {
      return `${wrapper}<span class="tooth-strip" aria-hidden="true" style="--spent:${value.percent.toFixed(5)}%"></span></span>`;
    }
    return `${wrapper}
      ${design.asset ? `<img class="meter-art" src="./meter-assets/${design.asset}" alt="" aria-hidden="true" width="100" height="100">` : ''}
      <svg class="meter-chart" viewBox="${view}" preserveAspectRatio="${badge ? 'xMidYMid meet' : 'none'}" aria-hidden="true" focusable="false">
        <defs><mask id="${id}" maskUnits="userSpaceOnUse" x="0" y="0" width="${badge ? 100 : 144}" height="${badge ? 100 : 24}"><path ${path} fill="none" stroke="white" stroke-width="${width+2}" stroke-linecap="butt" stroke-dasharray="${value.percent.toFixed(5)} 100"/></mask></defs>
        <path class="meter-track" ${path} fill="none" stroke-width="${width}"${segments}/>
        ${value.percent > 0 ? `<path class="meter-fill" ${path} fill="none" stroke-width="${width}" mask="url(#${id})"${segments}/><path class="meter-idle" ${path} fill="none" stroke-width="${Math.max(1.5,width-2)}" stroke-dasharray="4 96" mask="url(#${id})"/>` : ''}
        ${guide ? `<path class="meter-guides" d="${guide}" fill="none"/>` : ''}
      </svg>
    </span>`;
  }
  function options(selected) {
    const groups = [...new Set(Object.values(presets).map(p => p.group))];
    return `<option value="theme"${!own(presets,selected) ? ' selected' : ''}>Match theme</option>` + groups.map(group => `<optgroup label="${group}">${Object.entries(presets).filter(([,p]) => p.group === group).map(([key,p]) => `<option value="${key}"${selected === key ? ' selected' : ''}>${p.name}</option>`).join('')}</optgroup>`).join('');
  }
  function previews(settings = loadSettings()) {
    return ['day','week'].map(period => `<div class="meter-preview"><span>${period === 'day' ? 'Daily' : 'Weekly'} · ${resolve(period,settings).name}</span>${render({period,spent:period === 'day' ? 80 : 240,allowed:period === 'day' ? 150 : 200,preview:true},settings)}</div>`).join('');
  }
  function settingsHtml(settings = loadSettings()) {
    return `<div class="set-row meter-settings" data-keys="spending meters progress bars bar daily weekly shapes ring shield theme idle animation still hardware field ghost pebble">
      <h3 class="form-label">Spending meters</h3><p class="code-hint">Match theme chooses a design made for your theme. You can choose a different style for Daily and Weekly.</p>
      <div class="meter-settings-fields"><label for="daily-meter-style">Daily style<select id="daily-meter-style" class="form-input">${options(settings.dailyMeterStyle)}</select></label><label for="weekly-meter-style">Weekly style<select id="weekly-meter-style" class="form-input">${options(settings.weeklyMeterStyle)}</select></label></div>
      <label class="meter-motion-label" for="meter-motion">Idle motion<select id="meter-motion" class="form-input"><option value="subtle"${settings.meterMotion !== 'still' ? ' selected' : ''}>Subtle</option><option value="still"${settings.meterMotion === 'still' ? ' selected' : ''}>Still</option></select></label>
      <p class="code-hint">Reduce motion takes precedence. Meter values and positions stay steady.</p>
      <div id="meter-previews" class="meter-preview-grid">${previews(settings)}</div><p class="code-hint">Example values shown in previews.</p>
      <button type="button" class="btn-xs" id="meter-reset-theme">Match theme for both</button><p class="code-hint" id="meter-settings-status" role="status"></p>
    </div>`;
  }
  function bindSettings() {
    const refresh = () => {
      const area = document.getElementById('meter-previews');
      if (area) { area.innerHTML = previews(); mount(area); }
      const status = document.getElementById('meter-settings-status');
      if (status) status.textContent = 'Meter preferences saved.';
    };
    for (const [id,key] of [['daily-meter-style','dailyMeterStyle'],['weekly-meter-style','weeklyMeterStyle'],['meter-motion','meterMotion']]) {
      document.getElementById(id)?.addEventListener('change',event => {
        const value = event.target.value;
        if (key === 'meterMotion' ? !['still','subtle'].includes(value) : value !== 'theme' && !own(presets,value)) return;
        const settings = loadSettings(); settings[key] = value; saveSettings(settings); refresh();
      });
    }
    document.getElementById('meter-reset-theme')?.addEventListener('click',() => {
      const settings = loadSettings(); settings.dailyMeterStyle='theme'; settings.weeklyMeterStyle='theme'; saveSettings(settings);
      document.getElementById('daily-meter-style').value='theme'; document.getElementById('weekly-meter-style').value='theme'; refresh();
    });
  }
  function mount(root = document) {
    if (!pausedBound) {
      const pause = () => document.body.classList.toggle('meter-page-paused', document.hidden);
      document.addEventListener('visibilitychange',pause); pause(); pausedBound = true;
    }
    if (!observer && typeof IntersectionObserver === 'function') observer = new IntersectionObserver(entries => {
      for (const entry of entries) entry.target.classList.toggle('meter-visible',entry.isIntersecting);
    });
    for (const node of watched) if (!node.isConnected) { observer?.unobserve(node); watched.delete(node); }
    root.querySelectorAll('.spending-meter').forEach(node => {
      if (watched.has(node)) return;
      watched.add(node);
      if (observer) observer.observe(node); else node.classList.add('meter-visible');
    });
  }
  return {resolve,values,render,settingsHtml,bindSettings,mount,themes,presets};
})();
