// Renderer, lighting, sky, aurora, mountains, snow and the three environments.
G.World = (() => {
  const T = THREE, W = {};
  const rand = (a, b) => a + Math.random() * (b - a);
  const FOG = 0x16294a;
  T.ColorManagement.legacyMode = false;   // true-to-life colours under lighting

  // Full quality, unless the game really cannot keep 20 frames a second.
  const phone = document.body.classList.contains('mobile');
  // Graphics level, stored per device. 0 = full. Every time a phone drops the picture it goes one down.
  //   1 = fewer pixels          2 = bare: few pixels, plain sky, no mountains, no roadside houses
  let safe = 0;
  try { safe = Math.min(2, +localStorage.getItem('sb_safe') || 0); } catch (e) { /* storage blocked */ }
  const renderer = new T.WebGLRenderer({ canvas: document.getElementById('game'), antialias: !phone, powerPreference: 'high-performance' });
  // phones draw at 1080p (their short side), computers at up to 1.25x
  const ratioFor = level => !phone ? Math.min(devicePixelRatio, 1.25)
    : level === 2 ? Math.min(devicePixelRatio, 0.9)
    : level === 1 ? Math.min(devicePixelRatio, 1.25)
    : Math.min(devicePixelRatio, Math.max(1, 1080 / Math.max(320, Math.min(innerWidth, innerHeight))));
  let sharpest = ratioFor(safe);
  let low = 0, frames = 0, since = 0;
  renderer.setPixelRatio(sharpest);
  renderer.setSize(innerWidth, innerHeight);
  renderer.shadowMap.enabled = !phone;                    // shadows cost phones a second pass over everything
  renderer.shadowMap.type = T.PCFShadowMap;
  renderer.outputEncoding = T.sRGBEncoding;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;

  // watches the frame rate over 4 seconds; below 20 it switches to a lighter picture (two steps)
  function adapt(seconds) {
    if (seconds > 0.6 || document.hidden) { frames = since = 0; return; }   // loading hiccups do not count
    frames++; since += seconds;
    if (since < 4) return;
    const fps = frames / since; frames = 0; since = 0;
    if (fps >= 20 || low >= 2) return;
    low++; G.LOW = low;
    renderer.setPixelRatio(phone ? sharpest * (low === 1 ? 0.72 : 0.5) : low === 1 ? 0.7 : 0.45); renderer.setSize(innerWidth, innerHeight);
    moon.castShadow = false;
    flakeGeo.setDrawRange(0, low === 1 ? 600 : 250);
    G.CONFIG.swarmCity = low === 1 ? 220 : 140; G.CONFIG.swarmBase = low === 1 ? 100 : 70;
    G.UI.toast('Smoother graphics turned on');
  }

  // ---------- phones: notice a dead picture, recover, and say what happened ----------
  let gpu = '?';
  try {
    const gl = renderer.getContext(), info = gl.getExtension('WEBGL_debug_renderer_info');
    gpu = gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
  } catch (e) { /* not told */ }
  let lastError = '', lastCode = '', losses = 0;
  addEventListener('error', e => { lastError = (e.message || 'error') + ' @ ' + String(e.filename || '').split('/').pop() + ':' + e.lineno; });
  addEventListener('unhandledrejection', e => { lastError = 'promise: ' + String(e.reason && e.reason.message || e.reason); });
  function report() {
    const c = renderer.domElement;
    const overlays = ['black', 'story', 'title'].filter(id => {
      const el = document.getElementById(id), st = el && getComputedStyle(el);
      return st && st.display !== 'none' && st.visibility !== 'hidden' && +st.opacity > 0.5;
    });
    return `build ${G.BUILD} · graphics level ${safe} · ${lastCode || 'picture ok'} · resets ${losses}\n` +
      `${gpu}\nscreen ${innerWidth}x${innerHeight} @${devicePixelRatio} · drawing ${c.width}x${c.height}\n` +
      `covering: ${overlays.join(', ') || 'nothing'} · error: ${lastError || 'none'}`;
  }
  function note(title) {
    let el = document.getElementById('blackNote');
    if (!el) { el = document.createElement('div'); el.id = 'blackNote'; document.body.appendChild(el); }
    el.innerHTML = '<b></b><pre></pre><button data-a="close">CLOSE</button> <button data-a="light">LIGHTER GRAPHICS</button> <button data-a="full">FULL GRAPHICS</button>';
    el.querySelector('b').textContent = title + ' — screenshot this for the developer';
    el.querySelector('pre').textContent = report();
    for (const btn of el.querySelectorAll('button')) btn.onpointerdown = e => {
      e.preventDefault(); e.stopPropagation();
      const a = btn.dataset.a;
      el.remove();
      if (a === 'close') return;
      try { localStorage.setItem('sb_safe', a === 'full' ? 0 : Math.min(2, safe + 1)); } catch (err) { /* storage blocked */ }
      location.reload();
    };
  }
  // the parts of the scene that are switched off one level at a time
  const plain = [];
  function applyLevel() {
    sharpest = ratioFor(safe);
    renderer.setPixelRatio(sharpest); renderer.setSize(innerWidth, innerHeight);
    renderer.shadowMap.enabled = !phone;
    W.lite = safe >= 2;
    for (const fn of plain) fn(safe);
  }
  function stepDown() {
    safe = Math.min(2, safe + 1);
    try { localStorage.setItem('sb_safe', safe); } catch (e) { /* storage blocked */ }
  }
  let lost = 0;
  renderer.domElement.addEventListener('webglcontextlost', e => {
    e.preventDefault();                                   // ask the browser to give it back
    losses++; lastCode = 'BLACK-LOST';
    if (phone) stepDown();
    note('The phone reset the graphics');
    lost = setTimeout(() => location.reload(), 8000);     // never came back: progress is saved, start over
  });
  // it came back: carry on where you were, drawing less
  renderer.domElement.addEventListener('webglcontextrestored', () => { clearTimeout(lost); applyLevel(); });

  let watch = 0, dark = 0;
  const dot = new Uint8Array(4);
  function check(seconds) {
    if (!phone || document.hidden || (watch += seconds) < 1) return;
    watch = 0;
    const gl = renderer.getContext(), w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
    let light = 0;
    for (const [x, y] of [[0.2, 0.8], [0.5, 0.5], [0.8, 0.3], [0.5, 0.9], [0.3, 0.2], [0.7, 0.7]]) {
      gl.readPixels(Math.floor(w * x), Math.floor(h * y), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, dot);
      light = Math.max(light, dot[0], dot[1], dot[2]);
    }
    if (light > 3) { dark = 0; return; }
    if (++dark !== 3) return;
    const broken = !camera.position.toArray().every(Number.isFinite) || !Number.isFinite(camera.aspect);
    lastCode = 'BLACK-' + (gl.isContextLost() ? 'LOST' : broken ? 'CAM' : !w || !h ? 'SIZE' : 'GL' + gl.getError());
    console.warn(lastCode);
    if (broken) camera.position.set(0, 20, 30);
    stepDown(); applyLevel(); resize();
    note('The picture went black');
  }

  const scene = new T.Scene();
  scene.fog = new T.FogExp2(FOG, 0.011);
  const camera = new T.PerspectiveCamera(72, innerWidth / innerHeight, 0.1, 1500);
  // (a phone can report a size of zero for a moment while turning or going full screen: ignore that)
  function resize() {
    if (!innerWidth || !innerHeight) return;
    camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight);
  }
  addEventListener('resize', resize);
  addEventListener('orientationchange', () => setTimeout(resize, 400));
  document.addEventListener('fullscreenchange', () => setTimeout(resize, 400));

  // ---------- lights ----------
  const hemi = new T.HemisphereLight(0x9ec7ff, 0x3a4a70, 0.95); scene.add(hemi);
  const moon = new T.DirectionalLight(0xcfe0ff, 1.15);
  moon.castShadow = true;
  moon.shadow.mapSize.set(1024, 1024);
  Object.assign(moon.shadow.camera, { left: -45, right: 45, top: 45, bottom: -45, near: 1, far: 160 });
  moon.shadow.bias = -0.0008;
  scene.add(moon, moon.target);

  // ---------- shared helpers ----------
  const mats = {};
  const mat = (color, o = {}) => {
    const key = color + JSON.stringify(o);
    return mats[key] || (mats[key] = o.metalness ? new T.MeshStandardMaterial(Object.assign({ color, roughness: 0.75 }, o))
      : new T.MeshLambertMaterial(Object.assign({ color }, o)));
  };
  const geo = {
    box: new T.BoxGeometry(1, 1, 1), sphere: new T.SphereGeometry(1, 14, 10),
    cyl: new T.CylinderGeometry(1, 1, 1, 12), cone: new T.ConeGeometry(1, 1, 10)
  };
  function mesh(g, color, sx, sy, sz, x = 0, y = 0, z = 0, parent, o) {
    const m = new T.Mesh(geo[g] || g, mat(color, o));
    m.scale.set(sx, sy, sz); m.position.set(x, y, z);
    m.castShadow = true; m.receiveShadow = true;
    if (parent) parent.add(m);
    return m;
  }
  function glowTexture() {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.35, 'rgba(255,255,255,.55)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.fillRect(0, 0, 64, 64);
    return new T.CanvasTexture(c);
  }
  const glowTex = glowTexture();
  function glow(color, size, parent, x = 0, y = 0, z = 0) {
    const s = new T.Sprite(new T.SpriteMaterial({ map: glowTex, color, blending: T.AdditiveBlending, depthWrite: false, transparent: true }));
    s.scale.setScalar(size); s.position.set(x, y, z);
    if (parent) parent.add(s);
    return s;
  }

  // ---------- sky, aurora, mountains (follow the camera, so they never end) ----------
  const sky = new T.Group(); scene.add(sky);
  const skyMat = new T.ShaderMaterial({
    side: T.BackSide, depthWrite: false, fog: false,
    uniforms: { time: { value: 0 }, murk: { value: 0 }, haze: { value: new T.Color() }, top: { value: new T.Color() }, low: { value: new T.Color() }, aurora: { value: 1 } },
    vertexShader: 'varying vec3 p; void main(){ p=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `
      uniform float time, aurora, murk; uniform vec3 top, low, haze; varying vec3 p;
      float h(vec2 v){ return fract(sin(dot(v,vec2(12.9898,78.233)))*43758.5453); }
      float n(vec2 v){ vec2 i=floor(v), f=fract(v); f=f*f*(3.-2.*f);
        return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
      void main(){
        vec3 d=normalize(p);
        vec3 col=mix(low, top, smoothstep(0.,.6,d.y));
        vec2 sv=vec2(atan(d.z,d.x)*180., d.y*260.);
        float star=step(.994,h(floor(sv)))*smoothstep(.08,.3,d.y);
        col+=star*(.5+.5*sin(time*2.+h(floor(sv))*60.));
        // aurora: ribbons wrapped round the sky
        vec2 a=d.xz/max(length(d.xz),.001);
        for(int k=0;k<3;k++){
          float fk=float(k);
          float wave=n(a*2.2+vec2(time*.04+fk*7.,fk))*.28;
          float base=.10+fk*.09+wave;
          float band=smoothstep(base-.015,base+.02,d.y)*(1.-smoothstep(base+.02,base+.30,d.y));
          float rays=.35+.65*n(a*38.+vec2(time*.5+fk,0.));
          vec3 tint=mix(vec3(.05,.95,.55), vec3(.45,.2,.95), smoothstep(base,base+.24,d.y));
          col+=tint*band*rays*n(a*3.+vec2(-time*.06,fk*3.))*.85*aurora;
        }
        gl_FragColor=vec4(mix(col,haze,murk),1.);
      }`
  });
  const dome = new T.Mesh(new T.SphereGeometry(900, 32, 24), skyMat); dome.renderOrder = -2; sky.add(dome);
  glow(0xdbe8ff, 90, sky, -250, 320, -520).material.fog = false;

  // Mountains are recoloured per region: each vertex remembers whether it is rock or snow cap.
  const peaks = [], peakMats = [];
  function mountainRing(radius, count, hMin, hMax) {
    const m = new T.MeshLambertMaterial({ vertexColors: true, fog: false, flatShading: true });
    peakMats.push(m);
    for (let i = 0; i < count; i++) {
      const height = rand(hMin, hMax), width = height * rand(0.9, 1.5);
      const g = new T.ConeGeometry(width, height, 9, 6);
      const pos = g.attributes.position, kind = [];
      for (let v = 0; v < pos.count; v++) {
        const x = pos.getX(v), y = pos.getY(v), z = pos.getZ(v);
        const t = y / height + 0.5;
        const j = 1 + 0.22 * Math.sin(x * 0.31 + i) * Math.cos(z * 0.27 + y * 0.2);
        if (t < 0.98) pos.setXYZ(v, x * j, y, z * j);
        kind.push([t + 0.06 * Math.sin(x * 0.2 + z * 0.3) > 0.6, Math.max(0, 0.75 - t)]);
      }
      g.setAttribute('color', new T.Float32BufferAttribute(new Float32Array(pos.count * 3), 3));
      g.computeVertexNormals();
      peaks.push({ g, kind });
      const a = i / count * Math.PI * 2 + rand(-0.08, 0.08);
      const mt = new T.Mesh(g, m);
      mt.position.set(Math.cos(a) * radius, height / 2 - 14, Math.sin(a) * radius);
      sky.add(mt);
    }
  }
  mountainRing(520, 18, 110, 220);
  mountainRing(360, 22, 45, 100);
  const flatSky = new T.MeshBasicMaterial({ side: T.BackSide, depthWrite: false, fog: false });
  plain.push(level => {
    dome.material = level >= 2 ? flatSky : skyMat;
    flatSky.color.copy(skyMat.uniforms.low.value);
    for (const m of sky.children) if (m !== dome) m.visible = level < 2;
  });

  // ---------- ground ----------
  function snowTexture() {
    const c = document.createElement('canvas'); c.width = c.height = 256;
    const x = c.getContext('2d'); x.fillStyle = '#c9d8ee'; x.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 2600; i++) {
      x.fillStyle = `rgba(${Math.random() < 0.5 ? '255,255,255' : '130,160,205'},${rand(0.08, 0.4)})`;
      x.beginPath(); x.arc(rand(0, 256), rand(0, 256), rand(0.6, 3.5), 0, 7); x.fill();
    }
    const t = new T.CanvasTexture(c);
    t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(90, 90); t.encoding = T.sRGBEncoding;
    t.anisotropy = 4;
    return t;
  }
  const groundTex = snowTexture();
  const ground = new T.Mesh(new T.PlaneGeometry(900, 900), new T.MeshLambertMaterial({ map: groundTex }));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);

  // ---------- falling snow ----------
  const FLAKES = 1500, flakes = new Float32Array(FLAKES * 3);
  for (let i = 0; i < FLAKES; i++) { flakes[i * 3] = rand(-40, 40); flakes[i * 3 + 1] = rand(0, 28); flakes[i * 3 + 2] = rand(-40, 40); }
  const flakeGeo = new T.BufferGeometry(); flakeGeo.setAttribute('position', new T.BufferAttribute(flakes, 3));
  const snowfall = new T.Points(flakeGeo, new T.PointsMaterial({ map: glowTex, size: 0.18, transparent: true, depthWrite: false, opacity: 0.9 }));
  snowfall.frustumCulled = false; scene.add(snowfall);

  // ---------- regions ----------
  let theme = G.THEMES.snow, wind = 0, storm = 0, murk = 0;
  const clearFog = new T.Color();
  // weather swallows the sky and the mountains too
  function setMurk(amount, color, gust) {
    storm = amount * gust;
    if (amount === murk && !amount) return;
    murk = amount;
    skyMat.uniforms.murk.value = amount;
    skyMat.uniforms.haze.value.set(color);
    scene.fog.color.copy(clearFog).lerp(skyMat.uniforms.haze.value, amount);
    for (const m of sky.children) if (m !== dome) m.visible = amount < 0.35 && safe < 2;
  }
  function setTheme(name) {
    theme = G.THEMES[name]; wind = theme.wind;
    lit = -1;
    skyMat.uniforms.top.value.set(theme.skyTop); skyMat.uniforms.low.value.set(theme.skyLow);
    skyMat.uniforms.aurora.value = theme.aurora;
    scene.fog.color.set(theme.fog); clearFog.set(theme.fog); hemi.color.set(theme.hemiSky); hemi.groundColor.set(theme.hemiGround);
    moon.color.set(theme.moon); snowfall.material.color.set(theme.flake);
    snowfall.material.size = theme.rain ? 0.13 : 0.18;
    ground.material.color.set(theme.ground);
    const rock = new T.Color(theme.mountain), cap = new T.Color(theme.cap), haze = new T.Color(theme.fog), c = new T.Color();
    for (const { g, kind } of peaks) {
      const col = g.attributes.color;
      kind.forEach(([top, mist], v) => { c.copy(top ? cap : rock).lerp(haze, mist); col.setXYZ(v, c.r, c.g, c.b); });
      col.needsUpdate = true;
    }
    daylight(0);
  }

  // ---------- day and night ----------
  // hour: 0 = midnight, 0.5 = noon. One full day passes every DAY seconds of play.
  const DAY = 420;
  let hour = 0.02, lit = -1;
  const tint = (target, night, dusk, day, sun, twilight) => target.set(night).lerp(tmpC.set(day), sun).lerp(tmpC.set(dusk), twilight);
  const tmpC = new T.Color();
  function daylight(dt) {
    hour = (hour + dt / DAY) % 1;
    const height = -Math.cos(hour * Math.PI * 2);                      // -1 midnight .. 1 noon
    const sun = Math.max(0, Math.min(1, (height + 0.35) / 0.9));
    const twilight = Math.max(0, 1 - Math.abs(height + 0.05) * 2.6) * 0.75;
    if (Math.abs(height - lit) < 0.004) return;
    lit = height;
    const d = theme.day;
    tint(skyMat.uniforms.top.value, theme.skyTop, 0x3b2a6a, d.skyTop, sun, twilight);
    tint(skyMat.uniforms.low.value, theme.skyLow, 0xff8a5a, d.skyLow, sun, twilight);
    tint(clearFog, theme.fog, 0xc07a78, d.fog, sun, twilight);
    scene.fog.color.copy(clearFog).lerp(skyMat.uniforms.haze.value, murk);
    tint(hemi.color, theme.hemiSky, 0xffb090, 0xe8f4ff, sun, twilight);
    hemi.groundColor.set(theme.hemiGround);
    tint(moon.color, theme.moon, 0xffa060, 0xfff0d0, sun, twilight);
    hemi.intensity = 0.68 + sun * 0.32; moon.intensity = 0.8 + sun * 0.55;
    renderer.toneMappingExposure = 1.15 - sun * 0.25;
    skyMat.uniforms.aurora.value = theme.aurora * (1 - sun);
    flatSky.color.copy(skyMat.uniforms.low.value);
    for (const m of peakMats) m.color.setScalar(1 + sun * 0.7);
  }
  const setHour = h => { hour = h; lit = -9; daylight(0); };

  // ---------- props ----------
  const TREES = ['treeA', 'treeB', 'treeC', 'treeX'];
  function palm(s) {
    const g = new T.Group();
    let x = 0;
    for (let i = 0; i < 6; i++) { x += i * 0.06; mesh('cyl', i % 2 ? 0x8a5a30 : 0x74482a, 0.26 - i * 0.018, 1.05, 0.26 - i * 0.018, x, 0.5 + i, 0, g).rotation.z = -i * 0.05; }
    for (let i = 0; i < 7; i++) {
      const a = i / 7 * Math.PI * 2, leaf = new T.Group(); leaf.position.set(x, 6.1, 0); leaf.rotation.y = a; g.add(leaf);
      mesh('box', i % 2 ? 0x2f9a58 : 0x257a48, 0.55, 0.07, 1.7, 0, 0.12, 0.85, leaf).rotation.x = -0.25;
      mesh('box', 0x2f9a58, 0.35, 0.06, 1.4, 0, -0.25, 2.2, leaf).rotation.x = 0.55;
    }
    for (let i = 0; i < 3; i++) mesh('sphere', 0x6a4020, 0.22, 0.26, 0.22, x + Math.cos(i * 2) * 0.3, 5.8, Math.sin(i * 2) * 0.3, g);
    g.scale.setScalar(s);
    return g;
  }
  function pine(s = 1, kind = 0) {
    if (theme.trees === 'palm') return palm(s * (0.8 + kind * 0.12));
    if (theme.trees !== 'pine') return G.Maps.tree(theme.trees, s, kind);
    const g = new T.Group();
    G.Assets.mesh(TREES[kind], g, 0, 0, 0, 3.6 * s);
    return g;
  }
  function rock(s = 1) {
    const g = new T.Group();
    if (!theme.snowy) { mesh('sphere', theme.rock, 1.1, 0.7, 0.9, 0, 0.2, 0, g); mesh('sphere', theme.rock, 0.6, 0.5, 0.6, 0.8, 0.1, 0.4, g); }
    else G.Assets.mesh('rocks', g, 0, 0, 0, 1);
    g.scale.setScalar(s);
    return g;
  }
  function lamp(color) {
    const g = new T.Group();
    G.Assets.mesh('lantern', g, 0, 0, 0, 2.3);
    glow(color, 2.6, g, 0, 3.35, 0);
    return g;
  }
  const paneMat = new T.MeshBasicMaterial({ color: 0xffc45c });
  // a flat sandstone house with a dome, front facing +Z
  function domeHouse(w, h, d) {
    const g = new T.Group(), wall = [0xd9b07a, 0xc99663, 0xe6c692, 0xb9825a][Math.floor(rand(0, 4))];
    mesh('box', wall, w, h, d, 0, h / 2, 0, g);
    mesh('box', 0xf0dcae, w + 0.4, 0.35, d + 0.4, 0, h, 0, g);
    const r = Math.min(w, d) * 0.34;
    mesh('sphere', [0x1f8a8a, 0x2a6ab0, 0xc9912a][Math.floor(rand(0, 3))], r, r * 1.15, r, 0, h, 0, g);
    mesh('cone', 0xffd24a, 0.18, 1, 0.18, 0, h + r * 1.15 + 0.4, 0, g);
    mesh('box', 0x6a4028, w * 0.2, 2.2, 0.2, 0, 1.1, d / 2, g);
    for (let y = 2.6; y < h - 0.6; y += 2.2) for (const i of [-1, 1]) {
      const p = new T.Mesh(geo.box, paneMat); p.scale.set(w * 0.14, 1, 0.1); p.position.set(i * w * 0.28, y, d / 2 + 0.03); g.add(p);
    }
    return g;
  }
  // a house in the style of the region, front facing +Z
  const paneGeo = new T.PlaneGeometry(1, 1);
  function house(w, h, d) {
    if (theme.houses === 'dome') return domeHouse(w, h, d);
    if (theme.houses !== 'cabin') return G.Maps.house(theme.houses, w, h, d);
    const g = new T.Group(), body = new T.Group(), A = G.Assets;
    const floors = Math.max(1, Math.round(h / 4.2)), fh = h / floors;
    const piece = (name, x, y, z, ry, sx, sy, sz = 1.4) => {
      const m = new T.Mesh(A.geo(name, false), mergedMat);
      m.position.set(x, y, z); m.rotation.y = ry; m.scale.set(sx, sy, sz);
      // wall pieces are modelled half a tile in front of their centre
      m.position.x -= Math.sin(ry) * 0.5 * sz; m.position.z -= Math.cos(ry) * 0.5 * sz;
      body.add(m);
    };
    for (let f = 0; f < floors; f++) {
      const y = f * fh;
      for (const i of [-1, 1]) {
        const door = f === 0 && i === -1;
        piece(door ? 'door' : 'window', i * w / 4, y, d / 2, 0, w / 2, fh);
        piece('wall', i * w / 4, y, -d / 2, Math.PI, w / 2, fh);
        piece('wall', i * w / 2, y, 0, i * Math.PI / 2, d, fh);
        if (!door) { const p = new T.Mesh(paneGeo, paneMat); p.scale.set(w * 0.22, fh * 0.42, 1); p.position.set(i * w / 4, y + fh * 0.52, d / 2 - 0.12); g.add(p); }
      }
    }
    const rh = Math.min(w * 0.45, 4);
    piece('gable', 0, h, d / 2, 0, w, rh);
    piece('gable', 0, h, -d / 2, Math.PI, w, rh);
    const roof = new T.Mesh(A.geo('roof', false), mergedMat);
    roof.position.y = h; roof.scale.set(w * 0.95, rh, d / 1.2); body.add(roof);
    body.add(A.mesh('wreath', null, -w / 4, fh * 0.78, d / 2 + 0.25, Math.min(1.6, fh * 0.4)));
    const walls = new T.Mesh(merge(body), mergedMat); walls.castShadow = true; walls.receiveShadow = true;
    g.add(walls);
    return g;
  }

  // Join many small meshes into one coloured shape (much faster to draw).
  const mergedMat = new T.MeshLambertMaterial({ vertexColors: true });
  function merge(group) {
    const pos = [], nor = [], col = [];
    group.updateMatrixWorld(true);
    group.traverse(o => {
      if (!o.isMesh) return;
      const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
      g.applyMatrix4(o.matrixWorld);
      const p = g.attributes.position.array, n = g.attributes.normal.array, c = o.material.color;
      const vc = o.material.vertexColors && g.attributes.color ? g.attributes.color.array : null;
      for (let i = 0; i < p.length; i += 3) {
        pos.push(p[i], p[i + 1], p[i + 2]); nor.push(n[i], n[i + 1], n[i + 2]);
        const ao = 1 - 0.3 * Math.max(0, -n[i + 1]);      // baked shade on undersides: costs nothing while playing
        if (vc) col.push(vc[i] * ao, vc[i + 1] * ao, vc[i + 2] * ao); else col.push(c.r * ao, c.g * ao, c.b * ao);
      }
      g.dispose();
    });
    const out = new T.BufferGeometry();
    out.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    out.setAttribute('normal', new T.Float32BufferAttribute(nor, 3));
    out.setAttribute('color', new T.Float32BufferAttribute(col, 3));
    return out;
  }

  const camPos = new T.Vector3();
  // focus = the point the moonlight shadows should be centred on
  function update(dt, t, focus) {
    daylight(dt);
    skyMat.uniforms.time.value = t;
    camera.getWorldPosition(camPos);
    const f = focus || camPos;
    sky.position.set(camPos.x, f.y - 2, camPos.z);
    moon.position.set(f.x - 30, f.y + 45, f.z - 20); moon.target.position.copy(f);
    snowfall.position.set(f.x, f.y, f.z);
    for (let i = 0; i < FLAKES; i++) {
      flakes[i * 3 + 1] -= dt * (theme.rain ? 22 : 2 + (i % 5) * 0.3);
      flakes[i * 3] += (Math.sin(t + i) * 0.5 + wind + storm * 22) * dt;
      if (flakes[i * 3] > 40) flakes[i * 3] -= 80;
      if (flakes[i * 3 + 1] < 0) flakes[i * 3 + 1] += 28;
    }
    flakeGeo.attributes.position.needsUpdate = true;
  }

  Object.assign(W, { renderer, scene, camera, ground, groundTex, update, merge, mergedMat, paneMat, pine, rock, lamp, house, mesh, mat, glow, glowTex, geo, rand, setTheme, setHour, setMurk, adapt, check, report, note, lite: safe >= 2 });
  if (safe >= 2) applyLevel();
  Object.defineProperty(W, 'theme', { get: () => theme, configurable: true });   // changes with the map
  return W;
})();
