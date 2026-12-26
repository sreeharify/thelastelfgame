// Sound. Drop mp3 files with the names in SOUNDS.txt into this folder and they are used
// automatically; anything missing is replaced by a simple built-in beep.
G.Audio = (() => {
  let ctx, out, noiseBuf, unlocked = false;
  const files = {}, loops = {};
  let music = null, musicName = '', wanted = '', beat = 0;

  function load(name) {
    if (files[name]) return files[name];
    const f = files[name] = { ok: false, bad: false, pool: [], next: 0 };
    const a = new Audio(); a.preload = 'auto';
    a.addEventListener('canplaythrough', () => f.ok = true, { once: true });
    a.addEventListener('loadeddata', () => f.ok = true, { once: true });
    a.addEventListener('error', () => f.bad = true);
    a.src = name + '.mp3';
    f.pool.push(a);
    return f;
  }

  function init() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) {
        ctx = new AC();
        out = ctx.createGain(); out.gain.value = 0.4; out.connect(ctx.destination);
        noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
        const d = noiseBuf.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      }
    }
    if (ctx && ctx.state === 'suspended') ctx.resume();
  }
  // browsers only allow sound after a key press or click
  function unlock() {
    init();
    if (unlocked) return;
    unlocked = true;
    if (music) music.play().catch(() => {});
    for (const k in loops) if (loops[k].on) loops[k].a.play().catch(() => {});
  }
  addEventListener('keydown', unlock);
  addEventListener('pointerdown', unlock);

  function tone(freq, dur, type = 'square', vol = 0.2, slide = 0, delay = 0) {
    if (!ctx) return;
    const t = ctx.currentTime + delay, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(out); o.start(t); o.stop(t + dur);
  }
  function noise(dur, vol, cutoff) {
    if (!ctx) return;
    const t = ctx.currentTime, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noiseBuf; f.type = 'lowpass'; f.frequency.value = cutoff;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(f); f.connect(g); g.connect(out); s.start(t); s.stop(t + dur);
  }

  // every effect: [stand-in beep, shortest gap between two plays in seconds, volume]
  const SFX = {
    ui_move:    [() => tone(520, 0.05, 'triangle', 0.1), 0.05, 0.5],
    ui_select:  [() => tone(700, 0.12, 'triangle', 0.2, 500), 0.05, 0.7],
    page:       [() => noise(0.35, 0.18, 2500), 0.1, 0.8],
    siren:      [() => { for (let i = 0; i < 4; i++) tone(600, 0.45, 'sawtooth', 0.16, 500, i * 0.5); }, 1, 1],
    phone_buzz: [() => tone(150, 0.3, 'square', 0.2), 0.2, 0.8],
    sip:        [() => noise(0.4, 0.1, 900), 0.5, 0.8],
    screen_beep:[() => tone(1200, 0.08, 'sine', 0.2), 0.08, 0.6],
    jump:       [() => noise(0.25, 0.25, 700), 0.2, 0.8],
    hit:        [() => tone(300, 0.04, 'square', 0.05), 0.09, 0.35],
    enemy_die:  [() => noise(0.1, 0.16, 1100), 0.07, 0.45],
    explosion:  [() => { noise(0.8, 0.6, 500); tone(90, 0.6, 'sine', 0.4, -60); }, 0.12, 0.9],
    bomb_throw: [() => tone(250, 0.3, 'sawtooth', 0.15, 400), 0.1, 0.8],
    bomb_ready: [() => { tone(660, 0.1, 'triangle', 0.2); tone(990, 0.15, 'triangle', 0.2, 0, 0.1); }, 0.2, 0.8],
    barricade_break: [() => noise(0.4, 0.4, 1400), 0.15, 0.9],
    enemy_gun:  [() => noise(0.08, 0.14, 2600), 0.1, 0.5],
    laser:      [() => tone(1400, 0.2, 'sawtooth', 0.08, -1000), 0.1, 0.5],
    hurt:       [() => tone(180, 0.2, 'sawtooth', 0.22, -100), 0.25, 0.8],
    death:      [() => { tone(400, 1.2, 'sawtooth', 0.3, -340); noise(0.6, 0.5, 800); }, 1, 1],
    coin:       [() => tone(1100, 0.07, 'square', 0.08, 400), 0.05, 0.4],
    build:      [() => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.18, 'triangle', 0.22, 0, i * 0.08)), 0.3, 0.8],
    gift_pickup:[() => { tone(784, 0.12, 'sine', 0.25); tone(1175, 0.2, 'sine', 0.2, 0, 0.09); }, 0.15, 0.7],
    gift_load:  [() => noise(0.15, 0.25, 600), 0.15, 0.7],
    santa_scared: [() => tone(330, 0.35, 'sine', 0.3, -110), 2, 0.9],
    santa_hoho: [() => { [220, 196, 175].forEach((f, i) => tone(f, 0.22, 'sine', 0.3, -30, i * 0.24)); }, 1, 0.9],
    wave_start: [() => tone(160, 0.6, 'sawtooth', 0.2, 100), 0.5, 0.8],
    wave_clear: [() => [523, 784, 1047].forEach((f, i) => tone(f, 0.2, 'triangle', 0.25, 0, i * 0.1)), 0.5, 0.9],
    boss_roar:  [() => { tone(110, 1.1, 'sawtooth', 0.35, -60); noise(0.9, 0.3, 300); }, 1, 1],
    boss_attack:[() => { noise(0.5, 0.35, 900); tone(200, 0.5, 'sawtooth', 0.2, -140); }, 0.6, 0.9],
    boss_down:  [() => { tone(220, 1.6, 'sawtooth', 0.35, -180); noise(1.2, 0.4, 600); }, 1, 1],
    horn:       [() => { tone(392, 0.25, 'sawtooth', 0.14); tone(330, 0.3, 'sawtooth', 0.14, 0, 0.12); }, 0.3, 0.7],
    fireworks:  [() => { noise(0.5, 0.3, 2000); tone(900, 0.4, 'sine', 0.1, -500); }, 0.2, 0.7]
  };
  const last = {};
  function play(name, vol = 1) {
    const def = SFX[name], now = performance.now() / 1000;
    if (!unlocked || !def || now - (last[name] || 0) < def[1]) return;
    last[name] = now;
    const f = load('sfx_' + name);
    if (!f.ok) return def[0]();
    let a = f.pool.find(x => x.paused || x.ended);
    if (!a) { if (f.pool.length < 4) { a = f.pool[0].cloneNode(); f.pool.push(a); } else a = f.pool[f.next++ % f.pool.length]; }
    a.volume = Math.min(1, def[2] * vol);
    try { a.currentTime = 0; } catch (e) {}
    a.play().catch(() => {});
  }

  // long sounds that run while something is happening: gun, engine, footsteps, rockets, wind
  const LOOPS = {
    gun: [0.45, () => { noise(0.05, 0.14, 3000); tone(140, 0.04, 'square', 0.07, -60); }, 0.07],
    jeep_engine: [0.4, () => tone(58, 0.12, 'sawtooth', 0.04), 0.1],
    run: [0.7, () => noise(0.09, 0.18, 800), 0.28],
    rocket: [0.5, () => noise(0.2, 0.14, 500), 0.12],
    wind: [0.35, () => {}, 1]
  };
  function loop(name, on, vol = 1) {
    const def = LOOPS[name];
    let l = loops[name];
    if (!l) { const a = new Audio('loop_' + name + '.mp3'); a.loop = true; l = loops[name] = { a, on: false, bad: false, t: 0 }; a.addEventListener('error', () => l.bad = true); }
    l.a.volume = Math.min(1, def[0] * vol);
    if (on === l.on) return;
    l.on = on;
    if (on) { if (unlocked && !l.bad) l.a.play().catch(() => {}); }
    else l.a.pause();
  }
  const stopLoops = () => { for (const k in loops) loop(k, false); };

  // one music track at a time, cross-faded. Falls back to a shared track when a special one is missing.
  const FALLBACK = { chase_mideast: 'chase', city_mideast: 'city', chase_europe: 'chase', city_europe: 'city', danger: 'chase', drive: 'chase', map: 'title', story: 'title', porch: 'title', arrival: 'win', fly: 'chase', boss: 'chase' };
  function setMusic(name) { wanted = name; }
  function update(dt) {
    // jingle and loop stand-ins when there is no file
    if (unlocked) {
      for (const k in loops) { const l = loops[k]; if (l.on && l.bad && (l.t -= dt) <= 0) { l.t = LOOPS[k][2]; LOOPS[k][1](); } }
    }
    if (!wanted) return;
    let name = wanted, f = load('music_' + name);
    if (f.bad && FALLBACK[name]) { name = FALLBACK[name]; f = load('music_' + name); }
    if (name !== musicName && f.ok) {
      const old = music; musicName = name; music = f.pool[0]; music.loop = !/win|lose/.test(name); music.volume = 0;
      try { music.currentTime = 0; } catch (e) {}
      if (unlocked) music.play().catch(() => {});
      if (old) fade(old);
    }
    if (music && musicName === name && f.ok) music.volume = Math.min(0.55, music.volume + dt * 0.6);
    if (f.bad) {                               // no music file: keep a soft jingle going
      if (music) { fade(music); music = null; musicName = ''; }
      const calm = /title|story|porch|map|win|arrival/.test(wanted);
      if (unlocked && (beat -= dt) <= 0) {
        beat = calm ? 0.55 : 0.3;
        const tune = [659, 659, 659, 0, 659, 659, 659, 0, 659, 784, 523, 587, 659, 0, 0, 0];
        const n = tune[(setMusic.i = (setMusic.i || 0) + 1) % tune.length];
        if (n) tone(n, 0.22, 'triangle', calm ? 0.035 : 0.05);
      }
    }
  }
  function fade(a) {
    const t = setInterval(() => { a.volume = Math.max(0, a.volume - 0.05); if (a.volume <= 0) { a.pause(); clearInterval(t); } }, 60);
  }

  const preload = () => Object.keys(SFX).forEach(n => load('sfx_' + n));
  preload();

  return { init, play, loop, stopLoops, music: setMusic, update };
})();
