// Sound. Music and a few effects come from mp3 files next to the game (see SOUNDS.txt);
// everything else is made on the spot, quietly.
G.Audio = (() => {
  let ctx, out, noiseBuf, unlocked = false;
  const files = {};

  // Online the files are already in memory (see boot.js). Opened from a folder, the browser reads them directly;
  // a file may then be named in small or capital letters.
  function load(name) {
    if (files[name]) return files[name];
    const f = files[name] = { ok: false, bad: false, pool: [], next: 0, gain: 0 };
    const stored = window.Files && !window.Files.local;
    const names = stored ? [window.Files.url(name + '.mp3')].filter(Boolean) : [name + '.mp3', name.toUpperCase() + '.mp3', name.toUpperCase() + '.MP3'];
    const a = new Audio(); a.preload = 'auto';
    if (!names.length) { f.bad = true; f.ready = Promise.resolve(); f.pool.push(a); return f; }
    let tries = 0;
    f.ready = new Promise(done => {
      const good = () => { f.ok = true; done(); };
      a.addEventListener('canplaythrough', good);
      a.addEventListener('loadeddata', good);
      a.addEventListener('error', () => {
        if (++tries < names.length) { a.src = names[tries]; a.load(); }
        else { f.bad = true; done(); }
      });
    });
    a.src = names[0];
    f.pool.push(a);
    return f;
  }

  function init() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) {
        ctx = new AC();
        const soft = ctx.createDynamicsCompressor();       // keeps sudden pile-ups from getting loud
        soft.threshold.value = -20; soft.ratio.value = 8; soft.connect(ctx.destination);
        out = ctx.createGain(); out.gain.value = 0.22; out.connect(soft);
        noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
        const d = noiseBuf.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      }
    }
    if (ctx && ctx.state === 'suspended') ctx.resume();
  }
  // browsers only allow sound after a key press, tap or click
  function unlock() {
    init();
    if (unlocked) return;
    unlocked = true;
    for (const k in files) if (!files[k].ok && !files[k].bad) files[k].pool[0].load();
  }
  addEventListener('keydown', unlock);
  addEventListener('pointerdown', unlock);

  function tone(freq, dur, type = 'square', vol = 0.2, slide = 0, delay = 0) {
    if (!ctx) return;
    const t = ctx.currentTime + delay, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
    g.gain.setValueAtTime(0.001, t); g.gain.linearRampToValueAtTime(vol, t + 0.008); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(out); o.start(t); o.stop(t + dur + 0.02);
  }
  function noise(dur, vol, cutoff) {
    if (!ctx) return;
    const t = ctx.currentTime, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noiseBuf; f.type = 'lowpass'; f.frequency.value = cutoff;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(f); f.connect(g); g.connect(out); s.start(t); s.stop(t + dur);
  }

  // every effect: [stand-in sound, shortest gap between two plays in seconds, file volume, file name]
  const SFX = {
    ui_move:    [() => tone(520, 0.05, 'triangle', 0.1), 0.07, 0.3],
    ui_select:  [() => tone(700, 0.12, 'triangle', 0.18, 500), 0.08, 0.45],
    page:       [() => noise(0.35, 0.16, 2500), 0.1, 0.5],
    siren:      [() => { for (let i = 0; i < 4; i++) tone(600, 0.45, 'sine', 0.2, 450, i * 0.5); }, 1, 0.45, 'siren'],
    phone_buzz: [() => tone(150, 0.3, 'square', 0.08), 0.3, 0.4],
    sip:        [() => noise(0.4, 0.09, 900), 0.5, 0.8, 'siptea'],
    screen_beep:[() => tone(1200, 0.08, 'sine', 0.15), 0.1, 0.35],
    jump:       [() => noise(0.25, 0.2, 700), 0.2, 0.4],
    hit:        [() => tone(300, 0.03, 'triangle', 0.04), 0.14, 0.15],
    enemy_die:  [() => noise(0.08, 0.09, 1100), 0.12, 0.2],
    explosion:  [() => { noise(0.7, 0.4, 450); tone(90, 0.5, 'sine', 0.3, -60); }, 0.22, 0.45],
    bomb_throw: [() => tone(250, 0.3, 'triangle', 0.14, 400), 0.15, 0.4],
    bomb_ready: [() => { tone(660, 0.1, 'sine', 0.12); tone(990, 0.15, 'sine', 0.12, 0, 0.1); }, 0.8, 0.35],
    barricade_break: [() => noise(0.35, 0.25, 1400), 0.2, 0.4],
    enemy_gun:  [() => noise(0.06, 0.07, 2200), 0.18, 0.2],
    laser:      [() => tone(1400, 0.2, 'sine', 0.06, -1000), 0.2, 0.2],
    hurt:       [() => tone(180, 0.18, 'triangle', 0.18, -90), 0.4, 0.4],
    death:      [() => { tone(400, 1.2, 'sawtooth', 0.2, -340); noise(0.6, 0.3, 800); }, 1, 0.6],
    coin:       [() => tone(1100, 0.06, 'sine', 0.08, 400), 0.08, 0.2],
    build:      [() => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.18, 'triangle', 0.16, 0, i * 0.08)), 0.4, 0.45],
    gift_pickup:[() => { tone(784, 0.12, 'sine', 0.15); tone(1175, 0.2, 'sine', 0.12, 0, 0.09); }, 0.2, 0.35],
    gift_load:  [() => noise(0.15, 0.16, 600), 0.2, 0.35],
    santa_scared: [() => tone(330, 0.35, 'sine', 0.2, -110), 4, 0.5],
    santa_hoho: [() => { [220, 196, 175].forEach((f, i) => tone(f, 0.22, 'sine', 0.2, -30, i * 0.24)); }, 3, 0.55],
    wave_start: [() => tone(160, 0.6, 'triangle', 0.22, 100), 0.8, 0.4],
    wave_clear: [() => [523, 784, 1047].forEach((f, i) => tone(f, 0.2, 'triangle', 0.16, 0, i * 0.1)), 0.8, 0.45],
    boss_roar:  [() => { tone(110, 1.1, 'sawtooth', 0.22, -60); noise(0.9, 0.2, 300); }, 1.5, 0.6],
    boss_attack:[() => { noise(0.5, 0.22, 900); tone(200, 0.5, 'triangle', 0.18, -140); }, 0.6, 0.45],
    boss_down:  [() => { tone(220, 1.6, 'sawtooth', 0.22, -180); noise(1.2, 0.25, 600); }, 1, 0.6],
    star:       [() => { noise(0.18, 0.1, 500); tone(660, 0.3, 'triangle', 0.09, 500); }, 0.1, 0.35],
    fireworks:  [() => { noise(0.4, 0.18, 2000); tone(900, 0.4, 'sine', 0.07, -500); }, 0.35, 0.35]
  };
  const fileOf = name => SFX[name][3] || 'sfx_' + name;
  const last = {}, playing = {};
  function play(name, vol = 1) {
    const def = SFX[name], now = performance.now() / 1000;
    if (!unlocked || !def || now - (last[name] || 0) < def[1]) return;
    last[name] = now;
    const f = load(fileOf(name));
    if (!f.ok) return def[0]();
    let a = f.pool.find(x => x.paused || x.ended);
    if (!a) { if (f.pool.length < 3) { a = f.pool[0].cloneNode(); f.pool.push(a); } else a = f.pool[f.next++ % f.pool.length]; }
    a.volume = Math.min(1, def[2] * vol);
    try { a.currentTime = 0; } catch (e) {}
    a.play().catch(() => {});
    playing[name] = a;
  }
  // fade one effect out early (the siren, when you put the phone away)
  function hush(name) {
    const a = playing[name];
    if (!a || a.paused) return;
    let v = a.volume;
    const t = setInterval(() => { v -= 0.05; a.volume = Math.max(0, v); if (v <= 0) { a.pause(); clearInterval(t); } }, 40);
  }

  // long sounds that run while something is happening
  const run = { on: false, t: 0 };
  let gunOn = false, gunBuffer = null, gunGain = null, gunLevel = 0, decoding = false;
  function startGun() {
    if (decoding || gunGain || !ctx || !G.GUN_LOOP) return;
    decoding = true;
    const raw = atob(G.GUN_LOOP), bytes = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
    ctx.decodeAudioData(bytes.buffer, buffer => {
      gunBuffer = buffer;
      gunGain = ctx.createGain(); gunGain.gain.value = 0; gunGain.connect(ctx.destination);
      const src = ctx.createBufferSource(); src.buffer = gunBuffer; src.loop = true; src.connect(gunGain); src.start();
    }, () => { decoding = false; });
  }
  function loop(name, on) { if (name === 'gun') gunOn = on; else if (name === 'run') run.on = on; }
  const stopLoops = () => { gunOn = run.on = false; };
  function updateLoops(dt) {
    if (unlocked) startGun();
    if (gunGain) {
      gunLevel = Math.max(0, Math.min(1, gunLevel + (gunOn ? dt * 25 : -dt * 14)));
      gunGain.gain.value = gunLevel * 0.16;
    }
    if (run.on && (run.t -= dt) <= 0) { run.t = 0.28; noise(0.09, 0.12, 800); }
  }

  // ---------- music: one track at a time, always faded, never restarted while it stays the same ----------
  const TRACKS = { title: 'titlemenutrack', base: 'basemusic', tense: 'tensetrack', win: 'wintrack', lose: 'losetrack' };
  const WHICH = { title: 'title', story: 'title', porch: 'base', arrival: 'tense', base: 'base', danger: 'tense', drive: 'tense', chase: 'tense', city: 'tense', fly: 'tense', boss: 'tense', win: 'win', lose: 'lose' };
  let wanted = null, level = 0.32, beat = 0, step = 0;
  function music(name) {
    if (name == null) { wanted = null; return; }
    // the level screens carry on with whatever battle or camp music was already playing
    if (name === 'map') { if (wanted === 'tense' || wanted === 'base') return; name = 'danger'; }
    const next = WHICH[name.split('_')[0]] || 'tense';
    level = name === 'porch' ? 0.3 : next === 'tense' ? 0.28 : 0.32;
    // a song that had stopped starts again from the beginning, never from where it was left
    if (next !== wanted) { const f = load(TRACKS[next]); if (f.ok && (f.pool[0].paused || next === 'win' || next === 'lose')) try { f.pool[0].currentTime = 0; } catch (e) {} }
    wanted = next;
  }
  function updateMusic(dt) {
    if (!unlocked) return;
    let missing = false;
    for (const key in TRACKS) {
      const f = files[TRACKS[key]];
      const on = key === wanted;
      if (!f) { if (on) load(TRACKS[key]); continue; }
      if (f.bad) { if (on) missing = true; continue; }
      const a = f.pool[0];
      a.loop = key !== 'win' && key !== 'lose';
      // about a second and a half to fade in or out
      f.gain += Math.max(-dt * 0.25, Math.min(dt * 0.22, (on ? level : 0) - f.gain));
      // the title song fades out before it loops and fades back in after
      const d = a.duration, edge = key === 'title' && d > 8 && isFinite(d) ? Math.max(0.03, Math.min(1, a.currentTime / 2.5, (d - a.currentTime) / 3.5)) : 1;
      a.volume = Math.max(0, Math.min(1, f.gain * edge));
      if (on && a.paused && !(a.ended && !a.loop)) a.play().catch(() => {});
      else if (!on && f.gain <= 0.001 && !a.paused) a.pause();
    }
    // no file yet: a very soft jingle stands in
    if (missing && (beat -= dt) <= 0) {
      const tense = wanted === 'tense';
      beat = tense ? 0.32 : 0.55;
      const tune = [659, 659, 659, 0, 659, 659, 659, 0, 659, 784, 523, 587, 659, 0, 0, 0];
      const n = tune[step++ % tune.length];
      if (n) tone(tense ? n / 2 : n, 0.22, 'triangle', 0.03);
    }
  }
  function update(dt) { updateMusic(dt); updateLoops(dt); }

  // fetch every sound file that exists; missing ones are simply skipped
  function preload() {
    const names = [...Object.values(TRACKS), ...Object.keys(SFX).map(fileOf)];
    return names.map(n => load(n).ready);
  }

  const names = () => [...Object.values(TRACKS), ...Object.keys(SFX).map(fileOf)];
  return { init, unlock, play, hush, loop, stopLoops, music, update, preload, names };
})();
