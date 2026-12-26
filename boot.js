// Loading screen: the game's code first, then motion capture, then any pictures and sounds you added.
(() => {
  const $ = id => document.getElementById(id);
  const MOBILE = /Android|iPhone|iPad|iPod|Mobi/i.test(navigator.userAgent) ||
    (navigator.maxTouchPoints > 1 && matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches);
  if (MOBILE) document.body.classList.add('mobile');

  const SCRIPTS = ['https://cdn.jsdelivr.net/npm/three@0.149.0/build/three.min.js',
    ...['config', 'audio', 'input', 'ui', 'world', 'assets', 'meshes', 'models', 'maps', 'effects', 'swarm', 'track', 'turret', 'base', 'title', 'cine', 'touch', 'game'].map(n => n + '.js?v=8')];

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
  const image = src => new Promise(ok => { const i = new Image(); i.onload = i.onerror = ok; i.src = src; });

  async function boot() {
    step('game', 'Game world', 'busy');
    for (let i = 0; i < SCRIPTS.length; i++) {
      show(i / SCRIPTS.length * 0.25, 'Loading the North Pole…');
      try { await script(SCRIPTS[i]); }
      catch (src) { return fail('Could not load ' + String(src).split('/').pop().split('?')[0] + '. Check your internet and the game folder.'); }
    }
    step('game', 'Game world', 'done');

    // motion capture is the controller, so it is essential whenever there is a camera
    if (await window.G.Input.hasCamera()) {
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

    // your own pictures and sounds: wait for the ones that are there
    const extra = [
      image('title.png'), ...Array.from({ length: 14 }, (_, i) => image(i + 1 + '.png')),
      ...window.G.REGIONS.map(r => image(r.cover + '.png')), ...window.G.Audio.preload()
    ];
    let done = 0;
    step('extra', 'Pictures and sounds', 'busy', '0 / ' + extra.length);
    show(0.84, 'Loading pictures and sounds…');
    await Promise.all(extra.map(p => limit(p, 9000).then(() => {
      done++; bar(0.84 + done / extra.length * 0.16); step('extra', 'Pictures and sounds', 'busy', done + ' / ' + extra.length);
    })));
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
