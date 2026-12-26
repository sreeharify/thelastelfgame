// Loading screen: the game's code first, then motion capture, then any pictures and sounds you added.
(() => {
  const $ = id => document.getElementById(id);
  // phones and tablets only: a computer with a touch screen is still a computer
  const MOBILE = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (MOBILE) document.body.classList.add('mobile');

  // ---- your pictures and sounds, held in memory so nothing streams during play ----
  const store = {};
  const Files = window.Files = {
    local: location.protocol === 'file:',        // opened from a folder: the files are already on this computer
    url: name => store[name] || null
  };
  // fetch one file completely. Gives up only when nothing arrives for 30 seconds, and tries three times.
  async function fetchFile(names, onBytes) {
    for (const name of names) {
      for (let attempt = 0; attempt < 3; attempt++) {
        const stop = new AbortController();
        let timer; const alive = () => { clearTimeout(timer); timer = setTimeout(() => stop.abort(), 30000); };
        try {
          alive();
          const res = await fetch(name, { signal: stop.signal });
          // some hosts answer a missing file with the home page
          if (!res.ok || /text\/html/i.test(res.headers.get('content-type') || '')) { clearTimeout(timer); if (res.status >= 500) continue; break; }
          const reader = res.body.getReader(), parts = [];
          for (;;) { const { done, value } = await reader.read(); if (done) break; alive(); parts.push(value); onBytes(value.length); }
          clearTimeout(timer);
          const type = name.toLowerCase().endsWith('.mp3') ? 'audio/mpeg' : 'image/png';
          store[names[0]] = URL.createObjectURL(new Blob(parts, { type }));
          return true;
        } catch (e) { clearTimeout(timer); console.warn(name, e); }
      }
    }
    return false;
  }
  // several at a time
  async function together(list, size, work) {
    let next = 0;
    await Promise.all(Array.from({ length: size }, async () => { while (next < list.length) await work(list[next++]); }));
  }

  const SCRIPTS = ['https://cdn.jsdelivr.net/npm/three@0.149.0/build/three.min.js',
    ...['config', 'gunloop', 'audio', 'input', 'ui', 'quests', 'world', 'assets', 'meshes', 'models', 'maps', 'effects', 'swarm', 'track', 'turret', 'base', 'title', 'cine', 'touch', 'game'].map(n => n + '.js?v=9')];

  // ---- what the loading screen shows ----
  const bar = share => {
    const p = Math.round(share * 100);
    $('loadFill').style.width = p + '%'; $('loadPct').textContent = p + '%';
  };
  const show = (share, text) => { bar(share); $('loadText').textContent = text; };
  // one line per step: a spinner while it runs, a tick when it is done
  function step(id, label, state, note) {
    let li = $('step_' + id);
    if (!li) { li = document.createElement('li'); li.id = 'step_' + id; li.innerHTML = '<i></i><span></span><em></em>'; $('loadSteps').appendChild(li); }
    li.className = state;
    li.querySelector('span').textContent = label;
    if (note !== undefined) li.querySelector('em').textContent = note;
  }
  function fail(text) {
    $('loader').classList.add('failed');
    document.querySelectorAll('#loadSteps li.busy').forEach(li => li.className = 'bad');
    $('loadText').textContent = text;
    const b = $('loadRetry'); b.hidden = false; b.onclick = () => location.reload();
    addEventListener('keydown', e => { if (e.code === 'Enter') location.reload(); });
  }
  const script = src => new Promise((ok, no) => {
    const s = document.createElement('script');
    s.src = src; s.onload = ok; s.onerror = () => no(src);
    document.body.appendChild(s);
  });
  const limit = (p, ms) => Promise.race([p, new Promise(ok => setTimeout(ok, ms))]);

  async function boot() {
    step('game', 'Game world', 'busy');
    for (let i = 0; i < SCRIPTS.length; i++) {
      show(i / SCRIPTS.length * 0.25, 'Loading the North Pole…');
      try { await script(SCRIPTS[i]); }
      catch (src) { return fail('Could not load ' + String(src).split('/').pop().split('?')[0] + '. Check your internet and the game folder.'); }
    }
    step('game', 'Game world', 'done');

    // motion capture is the controller, so it is essential whenever there is a camera
    if (!MOBILE && await window.G.Input.hasCamera()) {
      const parts = {
        engine: ['Motion capture engine', 0.25, 0.3], files: ['Downloading tracking files', 0.3, 0.7],
        face: ['Starting face tracking', 0.7, 0.77], hand: ['Starting hand tracking', 0.77, 0.84]
      };
      // if a step runs long, say that it is still working
      let began = Date.now();
      const patience = setInterval(() => {
        if (Date.now() - began > 8000) $('loadText').textContent = 'Still working. The first visit takes longer, later ones are quick.';
      }, 1000);
      let current = '';
      try {
        await window.G.Input.loadModels((id, share, note) => {
          const [label, from, to] = parts[id];
          if (current !== id) { current = id; began = Date.now(); $('loadText').textContent = 'Setting up motion capture…'; }
          bar(from + (to - from) * share);
          step(id, label, share >= 1 ? 'done' : 'busy', note);
        });
      } catch (e) {
        console.warn(e);
        return fail('Motion capture stopped responding. Check your internet, then try again.');
      } finally { clearInterval(patience); }
    }

    // your own pictures and sounds: every one is downloaded completely before the game opens
    const images = ['title.png', ...Array.from({ length: 14 }, (_, i) => i + 1 + '.png'), ...window.G.REGIONS.map(r => r.cover + '.png')];
    step('extra', 'Pictures and sounds', 'busy');
    show(0.84, 'Downloading pictures and sounds…');
    if (!Files.local) {
      const wanted = images.map(n => [n]).concat(window.G.Audio.names().map(n => /^sfx_/.test(n) ? [n + '.mp3'] : [n + '.mp3', n.toUpperCase() + '.mp3', n.toUpperCase() + '.MP3']));
      let done = 0, bytes = 0, missing = 0;
      const tell = () => step('extra', 'Pictures and sounds', 'busy', done + ' / ' + wanted.length + ' · ' + (bytes / 1048576).toFixed(1) + ' MB');
      await together(wanted, 5, async names => {
        const ok = await fetchFile(names, n => { bytes += n; tell(); });
        if (!ok) missing++;
        done++; bar(0.84 + done / wanted.length * 0.14); tell();
      });
    }
    // unpack the pictures and open the sounds now, not in the middle of the game
    show(0.98, 'Getting them ready…');
    await Promise.all(images.map(n => limit(new Promise(ok => {
      const src = Files.local ? n : Files.url(n);
      if (!src) return ok();
      const img = new Image(); (window.keptImages = window.keptImages || []).push(img);
      img.onload = () => (img.decode ? img.decode() : Promise.resolve()).then(ok, ok);
      img.onerror = ok; img.src = src;
    }), 20000)));
    await limit(Promise.all(window.G.Audio.preload()), 10000);
    step('extra', 'Pictures and sounds', 'done', '');

    show(1, '✓ All loaded. No issues found.');
    $('loader').classList.add('ready');
    await new Promise(ok => setTimeout(ok, 1200));
    window.G.Game.start();
    $('loader').classList.add('gone');
    setTimeout(() => $('loader').remove(), 700);
  }
  boot().catch(e => { console.error(e); fail('Something went wrong while loading.'); });
})();
