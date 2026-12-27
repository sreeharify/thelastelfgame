// The living title picture (title.png) and the storybook (1.png … 14.png).
G.Title = (() => {
  const $ = id => document.getElementById(id);
  const canvas = $('titleFx'), x = canvas.getContext('2d');
  let on = false, t = 0;
  const rand = (a, b) => a + Math.random() * (b - a);

  const snow = Array.from({ length: 170 }, () => ({ x: Math.random(), y: Math.random(), r: rand(0.6, 3.6), v: rand(0.02, 0.09), p: rand(0, 6) }));
  const sparks = Array.from({ length: 40 }, () => ({ x: rand(0.42, 0.82), y: rand(0.6, 0.79), p: rand(0, 6), v: rand(0.8, 2.4) }));
  const glints = Array.from({ length: 16 }, () => ({ x: rand(0.2, 0.8), y: rand(0.2, 0.52), p: rand(0, 6), v: rand(0.6, 1.6) }));

  if ($('titleImg')) {
    $('titleImg').onerror = () => $('title').classList.add('noart');    // title.png not there yet
  }

  function resize() { canvas.width = innerWidth; canvas.height = innerHeight; }
  addEventListener('resize', resize); resize();

  function show(v, prompt) {
    const img = $('titleImg');                 // set on first show: by then the picture is in memory
    if (v && img && !img.getAttribute('src')) img.src = (window.Files && window.Files.url('title.png')) || (window.Files && !window.Files.local ? 'data:,' : 'title.png');
    on = v;
    $('title').classList.toggle('hidden', !v);
    $('pressEnter').classList.toggle('hidden', !prompt);
  }

  // out of the fog: the picture sharpens, the fog parts, a light sweeps across, and only then PRESS ENTER
  let readyAt = 0;
  function reveal() {
    const el = $('title');
    el.classList.remove('reveal'); void el.offsetWidth; el.classList.add('reveal');
    readyAt = performance.now() + 5000;
    setTimeout(() => el.classList.remove('reveal'), 6500);
  }

  function draw(dt) {
    if (!on) return;
    t += dt;
    const w = canvas.width, h = canvas.height;
    x.clearRect(0, 0, w, h);
    x.globalCompositeOperation = 'lighter';
    // aurora curtains waving along the top edge
    for (let k = 0; k < 3; k++) {
      for (let i = 0; i <= 60; i++) {
        const px = i / 60 * w, wave = Math.sin(i * 0.19 + t * (0.5 + k * 0.2) + k * 2) + Math.sin(i * 0.07 - t * 0.33);
        const len = h * Math.max(0.02, 0.11 + 0.05 * wave + k * 0.02), a = 0.02 + 0.015 * Math.sin(i * 0.5 + t * 2 + k);
        const g = x.createLinearGradient(0, 0, 0, len);
        g.addColorStop(0, k === 2 ? `rgba(150,90,255,${a})` : `rgba(60,255,170,${a})`); g.addColorStop(1, 'rgba(60,255,170,0)');
        x.fillStyle = g; x.beginPath(); x.ellipse(px, 0, w / 34, len, 0, 0, 7); x.fill();
      }
    }
    const dot = (px, py, r, color, a) => {
      const g = x.createRadialGradient(px, py, 0, px, py, r);
      g.addColorStop(0, `rgba(${color},${a})`); g.addColorStop(1, `rgba(${color},0)`);
      x.fillStyle = g; x.fillRect(px - r, py - r, r * 2, r * 2);
    };
    for (const s of sparks) dot(s.x * w, s.y * h - Math.sin(t * s.v + s.p) * 4, 7 + Math.sin(t * s.v * 3 + s.p) * 3, '255,190,90', 0.25 + 0.22 * Math.sin(t * s.v * 2 + s.p));
    for (const s of glints) {                       // frost glinting on the letters
      const a = Math.max(0, Math.sin(t * s.v + s.p)) ** 8;
      if (a < 0.02) continue;
      dot(s.x * w, s.y * h, 16, '210,240,255', a * 0.8);
      x.fillStyle = `rgba(230,250,255,${a})`; x.fillRect(s.x * w - 14, s.y * h - 0.5, 28, 1); x.fillRect(s.x * w - 0.5, s.y * h - 14, 1, 28);
    }
    x.globalCompositeOperation = 'source-over';
    // snow: thickest towards the sides and bottom
    for (const s of snow) {
      s.y += s.v * dt; s.x += Math.sin(t * 0.7 + s.p) * 0.012 * dt;
      if (s.y > 1.02) { s.y = -0.02; s.x = Math.random(); }
      const edge = Math.min(1, Math.abs(s.x - 0.5) * 1.6 + s.y * 0.35);
      x.fillStyle = `rgba(235,246,255,${0.2 + edge * 0.65})`;
      x.beginPath(); x.arc(s.x * w, s.y * h, s.r * (0.6 + edge * 0.7), 0, 7); x.fill();
    }
    // drifting ground mist and a frosty rim
    for (let i = 0; i < 6; i++) dot(((i / 6 + t * 0.012) % 1.2 - 0.1) * w, h * (0.96 + 0.02 * Math.sin(t + i)), h * 0.28, '170,200,240', 0.13);
    const rim = x.createRadialGradient(w / 2, h / 2, h * 0.45, w / 2, h / 2, Math.hypot(w, h) * 0.58);
    rim.addColorStop(0, 'rgba(200,230,255,0)'); rim.addColorStop(1, `rgba(200,230,255,${0.22 + Math.sin(t * 0.8) * 0.05})`);
    x.fillStyle = rim; x.fillRect(0, 0, w, h);
  }

  // ---------- the storybook ----------
  const PAGES = 14, STRIPS = 14;
  let images = [], page = 0, turning = null, finished = null;

  function preload() {
    if (images.length) return;
    for (let i = 1; i <= PAGES; i++) { const im = new Image(); im.onerror = () => im.failed = true; im.src = (window.Files && window.Files.url(i + '.png')) || (window.Files && !window.Files.local ? 'data:,' : i + '.png'); images.push(im); }
  }
  const face = i => images[i] && !images[i].failed ? `url(${images[i].src})` : 'linear-gradient(135deg,#1a2a4a,#0b1426)';
  const label = i => images[i] && !images[i].failed ? '' : `<span>Page ${i + 1}<br><small>add ${i + 1}.png to the folder</small></span>`;

  function story(done) {
    preload(); page = 0; turning = null; finished = done;
    $('story').classList.remove('hidden', 'closing');
    paint($('pageUnder'), 0);
    $('leaf').innerHTML = '';
    $('pageNo').textContent = '1 / ' + PAGES;
    G.Input.take('confirm');
  }
  function paint(el, i) { el.style.backgroundImage = face(i); el.innerHTML = label(i); }

  // the leaf is cut into thin strips joined edge to edge, so it can bend as it turns
  function turn() {
    if (turning) return;
    if (page >= PAGES - 1) {
      $('black').classList.add('show'); $('blackText').innerHTML = '';     // the last page fades into pitch black
      $('story').classList.add('closing');
      const done = finished; finished = null;
      if (done) setTimeout(() => { $('story').classList.add('hidden'); done(); }, 900);
      return;
    }
    G.Audio.play('page');
    const book = $('book'), bw = book.clientWidth, bh = book.clientHeight, leaf = $('leaf');
    leaf.innerHTML = '';
    let parent = leaf; const strips = [];
    for (let i = 0; i < STRIPS; i++) {
      const s = document.createElement('div'); s.className = 'strip';
      s.style.width = bw / STRIPS + 1 + 'px'; s.style.left = (i ? bw / STRIPS : 0) + 'px';
      const front = document.createElement('div'); front.className = 'front';
      front.style.backgroundImage = face(page); front.style.backgroundSize = bw + 'px ' + bh + 'px'; front.style.backgroundPosition = -i * bw / STRIPS + 'px 0';
      const back = document.createElement('div'); back.className = 'back';
      const shade = document.createElement('div'); shade.className = 'shade';
      front.appendChild(shade); s.append(front, back); parent.appendChild(s); parent = s;
      strips.push({ s, shade });
    }
    page++;
    paint($('pageUnder'), page);
    $('pageNo').textContent = (page + 1) + ' / ' + PAGES;
    turning = { t: 0, strips };
  }
  function updateStory(dt) {
    if ($('story').classList.contains('hidden')) return false;
    if (G.Input.take('confirm')) turn();
    if (turning) {
      turning.t = Math.min(1, turning.t + dt / 1.15);
      const k = turning.t, e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
      const curl = Math.sin(e * Math.PI) * 74;               // how much the paper bends
      turning.strips.forEach(({ s, shade }, i) => {
        const base = i ? 0 : -180 * e, bend = curl / STRIPS * (i ? 1 : 0.2) * (i / STRIPS * 1.8);
        s.style.transform = `rotateY(${base + bend}deg)`;
        shade.style.opacity = Math.sin(e * Math.PI) * (0.15 + i / STRIPS * 0.45);
      });
      $('turnShadow').style.opacity = Math.sin(e * Math.PI) * 0.7;
      $('turnShadow').style.left = (1 - e) * 100 - 30 + '%';
      if (k >= 1) { turning = null; $('leaf').innerHTML = ''; $('turnShadow').style.opacity = 0; }
    }
    return true;
  }
  $('story').addEventListener('pointerdown', turn);

  return { show, draw, story, updateStory, preload, reveal, get ready() { return performance.now() >= readyAt; } };
})();
