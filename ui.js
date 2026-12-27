// HUD, popups, banners, menus and the small overlays.
G.UI = (() => {
  const $ = id => document.getElementById(id);
  const cache = {};
  let bannerTimer, toastTimer;

  const set = (id, val) => { if (cache[id] !== val) { cache[id] = val; $(id).textContent = val; } };
  function health(id, share) {
    const w = Math.max(0, Math.ceil(share * 100));
    if (cache[id] !== w) { cache[id] = w; $(id).style.width = w + '%'; }
  }
  function bombMeter(count, cap, charge) {
    const key = count + '/' + cap;
    if (cache.bombs !== key) {
      cache.bombs = key;
      $('bombSlots').innerHTML = Array.from({ length: cap }, (_, i) => `<span class="${i < count ? 'full' : ''}">💣</span>`).join('');
    }
    $('bombFill').style.width = (count >= cap ? 100 : charge * 100).toFixed(0) + '%';
  }

  // hits: the heart row flashes and shakes, the lost amount floats off it, viewfinder corners flash red;
  // below half health the edges of the screen turn red, deeper the lower it gets
  const was = { player: 1, santa: 1 }, lostSum = { player: 0, santa: 0 }, told = { player: 0, santa: 0 };
  function hitFeedback(who, share) {
    const lost = was[who] - share;
    was[who] = share;
    if (lost <= 0.001) return;
    lostSum[who] += lost;
    const now = performance.now();
    if (now - told[who] < 350) return;
    told[who] = now;
    const row = $(who + 'Hp').closest('.row'), tag = document.createElement('em');
    row.classList.remove('hit'); void row.offsetWidth; row.classList.add('hit');
    tag.textContent = '-' + Math.max(1, Math.round(lostSum[who] * 100)); lostSum[who] = 0;
    row.appendChild(tag); setTimeout(() => tag.remove(), 900);
    const lens = $('lens'); lens.classList.remove('show'); void lens.offsetWidth; lens.classList.add('show');
    lens.querySelector('b').textContent = who === 'santa' ? 'SANTA IS HIT!' : 'YOU ARE HIT!';
  }
  function danger(share) {
    const v = share >= 0.5 ? 0 : Math.min(1, (0.5 - share) / 0.45);
    if (cache.low !== v) { cache.low = v; $('low').style.opacity = v; $('low').classList.toggle('pulse', share < 0.25); }
  }
  function hud(d) {
    hitFeedback('player', d.player); hitFeedback('santa', d.santa); danger(Math.max(0, Math.min(d.player, d.santa)));
    health('playerHp', d.player); health('santaHp', d.santa);
    set('score', String(Math.floor(d.score)).padStart(6, '0'));
    set('multi', 'x' + d.multi);
    set('kills', d.kills);
    set('coins', d.coins);
    set('timer', d.timer);
    set('stageLabel', d.label);
    set('hint', d.hint || '');
    $('coinPill').classList.toggle('hidden', d.turret);
    $('bombBox').classList.toggle('hidden', !d.turret);
    if (d.turret) bombMeter(d.bombs, d.cap, d.charge);
    $('progressFill').style.width = (d.progress * 100).toFixed(1) + '%';
    [...$('stageSteps').children].forEach((s, i) => s.classList.toggle('on', i === d.step));
  }

  function popup(text, x, y, color) {
    if ($('popups').childElementCount > 14) $('popups').firstChild.remove();
    const el = document.createElement('div');
    el.className = 'pop'; el.textContent = text;
    el.style.left = x + 'px'; el.style.top = y + 'px';
    if (color) el.style.color = color;
    $('popups').appendChild(el);
    setTimeout(() => el.remove(), 900);
  }
  function banner(title, sub = '', time = 2200) {
    const b = $('banner');
    b.querySelector('h2').textContent = title;
    b.querySelector('p').textContent = sub;
    b.classList.add('show');
    clearTimeout(bannerTimer);
    bannerTimer = setTimeout(() => b.classList.remove('show'), time);
  }
  function toast(text, time = 2600) {
    const t = $('toast');
    t.textContent = text; t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), time);
  }

  // moving silhouettes that show what to do: 'head', 'fist' or 'again'
  function gesture(kind) {
    if (cache.gesture === kind) return;
    cache.gesture = kind;
    $('gesture').className = kind ? kind + (G.Input.state.fallback && kind !== 'move' ? ' keys' : '') : 'hidden';
  }
  // the two sets of keys, ticked off as each player tries theirs
  function duo(ready) {
    const el = $('duo');
    el.classList.toggle('hidden', !ready);
    if (ready) [...el.children].forEach((c, i) => c.classList.toggle('done', ready[i]));
  }
  function boss(share) {
    $('boss').classList.toggle('hidden', share == null);
    if (share == null) return;
    $('bossFill').style.width = Math.max(0, share * 100).toFixed(1) + '%';
    set('bossPct', Math.ceil(Math.max(0, share) * 100) + '%');
  }
  // arrow at the edge of the screen when Santa is out of view
  function santaArrow(x, y) {
    const a = $('santaArrow');
    if (x == null) return a.classList.add('hidden');
    a.classList.remove('hidden');
    a.style.left = x + 'px'; a.style.top = y + 'px';
  }

  // ---------- menus (mouse or keyboard) ----------
  let buttons = [], selected = 0;
  const els = () => [...$('buttons').children];
  function highlight() { els().forEach((b, i) => b.classList.toggle('sel', i === selected)); }
  function screen(o) {
    $('banner').classList.remove('show');
    const card = document.querySelector('.card');
    card.className = 'card' + (o.levels ? ' levels' : '') + (o.art ? ' art' : '') + (o.credits ? ' menu' : '');
    $('screen').className = (o.art ? 'art' : '') + (o.levels ? ' mapbg' : '');
    $('screenTag').textContent = o.tag || '';
    $('screenTitle').innerHTML = o.title || '';
    $('screenText').textContent = o.text || '';
    $('screenStats').innerHTML = o.stats || '';
    buttons = o.buttons;
    const focus = buttons.findIndex(b => b[2] && b[2].focus);
    selected = focus >= 0 ? focus : Math.max(0, buttons.findIndex(b => !(b[2] && b[2].off)));
    $('buttons').innerHTML = buttons.map((b, i) => {
      const x = b[2] || {};
      const tag = x.href ? 'a' : 'button', link = x.href ? `href="${x.href}" target="_blank" rel="noopener"` : '';   // a real link survives more embeds
      return `<${tag} ${link} tabindex="-1" class="${i ? '' : 'first'} ${x.cls || ''}" style="${x.style || ''}">${b[0]}</${tag}>`;
    }).join('');
    els().forEach((el, i) => {
      el.onmouseenter = () => { if (!(buttons[i][2] || {}).off) { selected = i; highlight(); } };
      if ((buttons[i][2] || {}).href) el.onclick = () => G.Audio.play('ui_select');
      else el.onpointerdown = e => { e.preventDefault(); if (e.button) return; selected = i; press(); };
    });
    highlight();
    G.Input.take('confirm'); G.Input.take('left'); G.Input.take('right');
  }
  const isOpen = () => !$('screen').classList.contains('hidden');
  const hideScreen = () => $('screen').classList.add('hidden');
  function press() {
    const b = buttons[selected];
    if (!isOpen() || !b || (b[2] && b[2].off)) return;
    if ((b[2] || {}).href) return els()[selected].click();
    G.Audio.init(); G.Audio.play('ui_select'); b[1]();
  }
  // a small box in the middle of the screen; a click, tap or Enter closes it
  function modal(title, text) {
    let box = $('modal');
    if (!box) { box = document.createElement('div'); box.id = 'modal'; document.body.appendChild(box); }
    box.innerHTML = `<div><h3>${title}</h3><p>${text}</p><button tabindex="-1">OK</button></div>`;
    box.className = 'show';
    box.onpointerdown = e => { e.preventDefault(); e.stopPropagation(); G.Audio.play('ui_select'); box.className = ''; };
  }
  function menu() {
    if (!isOpen()) return;
    const box = $('modal');
    if (box && box.className) { if (G.Input.take('confirm')) box.className = ''; G.Input.take('left'); G.Input.take('right'); return; }
    const step = (G.Input.take('right') ? 1 : 0) - (G.Input.take('left') ? 1 : 0);
    if (step && buttons.length) {
      do selected = (selected + step + buttons.length) % buttons.length; while (buttons[selected][2] && buttons[selected][2].off);
      highlight(); G.Audio.play('ui_move');
    }
    if (G.Input.take('confirm')) press();
  }

  function reticle(show, nx, ny, lock) {
    const r = $('reticle');
    r.classList.toggle('hidden', !show);
    if (!show) return;
    r.style.left = (nx + 1) / 2 * innerWidth + 'px';
    r.style.top = (1 - ny) / 2 * innerHeight + 'px';
    r.classList.toggle('lock', lock);
  }
  const showHud = v => { $('hud').classList.toggle('hidden', !v); if (!v) { santaArrow(null); boss(null); gesture(null); duo(null); } };
  const vignette = v => $('vignette').style.opacity = v;
  const calm = () => { cache.low = null; $('low').style.opacity = 0; $('low').classList.remove('pulse'); $('lens').classList.remove('show'); was.player = was.santa = 1; };
  const blood = v => $('blood').classList.toggle('show', v);
  const cinema = (on, title = '', sub = '') => {
    if (on) { $('banner').classList.remove('show'); $('toast').classList.remove('show'); }
    $('cinema').classList.toggle('show', on);
    $('cineTitle').textContent = title; $('cineSub').textContent = sub;
  };

  // the stars slam down one at a time, then the country you have just opened is unveiled
  let awards = [];
  function award(stars, unlock, still) {
    awards.forEach(clearTimeout); awards = [];
    document.querySelectorAll('.unlock').forEach(e => e.remove());
    const list = [...document.querySelectorAll('.bigstars span')];
    if (still) { list.slice(0, stars).forEach(s => s.classList.add('on', 'still')); return; }
    const later = (ms, fn) => awards.push(setTimeout(fn, ms));
    for (let i = 0; i < stars; i++) later(500 + i * 620, () => {
      const s = list[i];
      if (!s.isConnected) return;
      s.classList.add('on'); G.Audio.play('star');
      for (let k = 0; k < 14; k++) {
        const bit = document.createElement('i'), a = k / 14 * Math.PI * 2, d = 50 + Math.random() * 50;
        bit.style.setProperty('--x', Math.cos(a) * d + 'px'); bit.style.setProperty('--y', Math.sin(a) * d + 'px');
        s.appendChild(bit); setTimeout(() => bit.remove(), 800);
      }
      const card = document.querySelector('.card');
      card.classList.remove('jolt'); void card.offsetWidth; card.classList.add('jolt');
    });
    if (!unlock) return;
    later(900 + stars * 620, () => {
      if (!list[0] || !list[0].isConnected) return;
      const el = document.createElement('div');
      el.className = 'unlock';
      el.innerHTML = `<h2>NEW COUNTRY UNLOCKED</h2><div class="tile"><div class="art" style="background-image:${unlock.image.replace(/"/g, '&quot;')}"></div><div class="lockIcon">🔒</div></div><h3>${unlock.name}</h3><small>click to continue</small>`;
      document.body.appendChild(el);
      G.Audio.play('wave_clear', 0.45);
      later(1100, () => G.Audio.play('star', 0.7));
      const close = () => el.remove();
      later(600, () => el.onpointerdown = e => { e.stopPropagation(); close(); });
      later(5200, close);
    });
  }

  // time stands still while you learn a trick
  function freeze(title, sub, tag) {
    const el = $('freeze');
    el.classList.toggle('show', !!title);
    if (title) $('banner').classList.remove('show');
    if (title) el.innerHTML = `<div><small>${tag || '⏸ TIME FROZEN'}</small><h2>${title}</h2>${sub ? `<p>${sub}</p>` : ''}</div>`;
  }
  return { modal, freeze, duo, award, hud, popup, banner, toast, gesture, boss, santaArrow, screen, hideScreen, isOpen, menu, reticle, calm, showHud, vignette, blood, cinema };
})();
