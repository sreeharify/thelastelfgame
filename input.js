// The camera is the controller: your head aims, your fist throws bombs.
// Arrow keys / Space take over ONLY when there is no camera, or its picture stays black.
G.Input = (() => {
  const VISION = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';
  const MODELS = 'https://storage.googleapis.com/mediapipe-models/';
  const state = { x: 0, y: 0, face: false, fallback: false, hand: '' };
  const keys = {}, touch = { x: 0, y: 0 };
  const queue = { bomb: false, confirm: false, pause: false, left: false, right: false };
  let video, statusEl, faceModel, handModel, stream = null, loading = null, wanted = false;
  let lastVideoTime = -1, frame = 0, raw = { x: 0, y: 0 }, neutral = null, samples = [];
  let lastSeen = 0, luma = 128, lumaAt = 0;
  const VIRTUAL = /virtual|fake|dummy|manycam|snap camera|xsplit/i;

  const status = t => { if (statusEl) statusEl.textContent = t; };

  addEventListener('keydown', e => {
    keys[e.code] = true;
    if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
    if (e.repeat) return;
    if (e.code === 'Space' && state.fallback) queue.bomb = true;
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') queue.left = true;
    if (e.code === 'ArrowRight' || e.code === 'KeyD') queue.right = true;
    if (e.code === 'Enter') { queue.confirm = true; e.preventDefault(); }
    if (e.code === 'KeyP' || e.code === 'Escape') queue.pause = true;
    if (e.code === 'KeyC') recalibrate();
  });
  addEventListener('keyup', e => { keys[e.code] = false; if (e.code === 'Space') e.preventDefault(); });
  addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
  const press = name => { queue[name] = true; };

  function recalibrate() { neutral = null; samples = []; }

  // computers without a graphics card run the tracking on the processor instead
  function softwareOnly() {
    try {
      const gl = document.createElement('canvas').getContext('webgl');
      const info = gl.getExtension('WEBGL_debug_renderer_info');
      return /swiftshader|llvmpipe|software|basic render/i.test(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
    } catch (e) { return false; }
  }

  // Downloads a file and reports how much has arrived. Gives up if nothing arrives for 25 seconds.
  async function download(url, onBytes) {
    const stop = new AbortController();
    let timer;
    const alive = () => { clearTimeout(timer); timer = setTimeout(() => stop.abort(), 25000); };
    try {
      alive();
      const res = await fetch(url, { signal: stop.signal });
      if (!res.ok) throw new Error(url + ' ' + res.status);
      if (!res.body) { const all = new Uint8Array(await res.arrayBuffer()); onBytes(all.length); return all; }
      const reader = res.body.getReader(), parts = [];
      let size = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        alive(); parts.push(value); size += value.length; onBytes(size);
      }
      const all = new Uint8Array(size);
      let at = 0;
      for (const p of parts) { all.set(p, at); at += p.length; }
      return all;
    } finally { clearTimeout(timer); }
  }
  const within = (promise, seconds) => new Promise((ok, no) => {
    const t = setTimeout(() => no(new Error('took too long')), seconds * 1000);
    promise.then(v => { clearTimeout(t); ok(v); }, e => { clearTimeout(t); no(e); });
  });

  // report(step, share 0..1 of that step, note) keeps the loading screen honest
  let report = () => {};
  async function createModels() {
    report('engine', 0);
    const vision = await within(import(VISION + '/vision_bundle.mjs'), 45);
    const files = await within(vision.FilesetResolver.forVisionTasks(VISION + '/wasm'), 45);
    report('engine', 1);

    const FACE = MODELS + 'face_landmarker/face_landmarker/float16/1/face_landmarker.task';
    const HAND = MODELS + 'gesture_recognizer/gesture_recognizer/float16/1/gesture_recognizer.task';
    // rough sizes in MB, only used to draw the bar
    const got = [0, 0, 0], size = [9.5, 3.8, 8.4];
    const count = i => bytes => {
      got[i] = bytes / 1048576;
      const share = got.reduce((s, v, k) => s + Math.min(v, size[k]), 0) / size.reduce((a, b) => a + b);
      report('files', Math.min(0.99, share), (got[0] + got[1] + got[2]).toFixed(1) + ' MB received');
    };
    report('files', 0);
    const [, face, hand] = await Promise.all([
      // fetched ahead so the browser already has it; if this fails the engine fetches it itself
      files.wasmBinaryPath ? download(files.wasmBinaryPath, count(0)).catch(() => null) : null,
      download(FACE, count(1)),
      download(HAND, count(2))
    ]);
    report('files', 1);

    const make = async (Cls, data, extra) => {
      const build = delegate => within(Cls.createFromOptions(files, Object.assign({ baseOptions: { modelAssetBuffer: data.slice(), delegate }, runningMode: 'VIDEO' }, extra)), 40);
      if (softwareOnly()) return build('CPU');
      try { return await build('GPU'); } catch (e) { console.warn(e); return build('CPU'); }
    };
    report('face', 0);
    faceModel = await make(vision.FaceLandmarker, face, { numFaces: 1 });
    report('face', 1);
    // the gesture recogniser knows what a closed fist and an open palm look like
    report('hand', 0);
    handModel = await make(vision.GestureRecognizer, hand,
      { numHands: 1, minHandDetectionConfidence: 0.45, minHandPresenceConfidence: 0.45, minTrackingConfidence: 0.45 });
    report('hand', 1);
  }
  const loadModels = onProgress => {
    if (onProgress) report = onProgress;
    return loading || (loading = createModels().catch(e => { loading = null; throw e; }));
  };

  // Looks through the video input devices. The browser lists them without asking for permission.
  async function hasCamera() {
    const md = navigator.mediaDevices;
    if (!md || !md.getUserMedia) return false;      // the page cannot use a camera at all
    try { return (await md.enumerateDevices()).some(d => d.kind === 'videoinput'); }
    catch (e) { return true; }        // cannot tell: ask for it
  }

  // No camera: go straight to the arrow keys. Returns true if there is one.
  // Going back to the camera is left to request(), which checks that it really works.
  async function scan() {
    // hard check: a desktop-looking device never reaches the camera (skipped once the camera is running)
    const found = (!!stream || (await looksLikeLaptop()) !== false) && (await hasCamera());
    if (!found) useKeyboard();
    return found;
  }

  // Battery check: true = sees a battery, false = looks like a desktop, null = browser cannot say
  async function looksLikeLaptop() {
    try {
      const b = await navigator.getBattery();
      return !b.charging || b.level < 1;
    } catch (e) { return null; }      // browser without the battery API
  }

  const probe = document.createElement('canvas'); probe.width = 32; probe.height = 24;
  const pctx = probe.getContext('2d', { willReadFrequently: true });
  function brightness() {
    if (video.readyState < 2) return { mean: 0, max: 0 };
    pctx.drawImage(video, 0, 0, 32, 24);
    const d = pctx.getImageData(0, 0, 32, 24).data;
    let sum = 0, max = 0;
    for (let i = 0; i < d.length; i += 4) { const v = d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11; sum += v; if (v > max) max = v; }
    return { mean: sum / 768, max, pixels: d };
  }
  // true when three seconds pass without a live picture: pitch black, or a still image
  // (a real sensor always flickers a little, a virtual camera's placeholder does not)
  function looksDead() {
    return new Promise(done => {
      const from = performance.now();
      let first = null;
      const check = () => {
        const b = brightness();
        if (b.pixels && (b.mean > 7 || b.max > 45)) {
          if (!first) first = b.pixels;
          else if (b.pixels.some((v, i) => v !== first[i])) return done(false);
        }
        if (performance.now() - from > 3000) return done(true);
        setTimeout(check, 200);
      };
      check();
    });
  }
  function useKeyboard() {
    state.fallback = true;
    if (stream) { stream.getTracks().forEach(t => t.stop()); stream = null; }
    const box = document.getElementById('camBox');
    if (box) box.classList.add('hidden');
    status('No camera: arrows aim, Space throws');
  }

  // The camera is asked for ONCE, then stays open for the whole session.
  // returns 'ok', 'keyboard' (no usable camera), 'denied' or 'failed'
  async function request() {
    video = video || document.getElementById('cam');
    statusEl = statusEl || document.getElementById('camStatus');
    if (!stream && !(await scan())) return 'keyboard';
    try {
      if (!stream) {
        status('Starting camera…');
        const size = { width: { ideal: 640 }, height: { ideal: 480 } };
        stream = await navigator.mediaDevices.getUserMedia({ video: Object.assign({ facingMode: 'user' }, size), audio: false });
        // names are only readable after permission: swap a virtual camera for a real one
        if (VIRTUAL.test(stream.getVideoTracks()[0].label)) {
          const real = (await navigator.mediaDevices.enumerateDevices()).find(d => d.kind === 'videoinput' && d.label && !VIRTUAL.test(d.label));
          stream.getTracks().forEach(t => t.stop()); stream = null;
          if (!real) { useKeyboard(); return 'keyboard'; }
          stream = await navigator.mediaDevices.getUserMedia({ video: Object.assign({ deviceId: { exact: real.deviceId } }, size), audio: false });
        }
        // unplugged while playing: carry on with the arrow keys
        stream.getVideoTracks().forEach(t => t.addEventListener('ended', useKeyboard));
        video.srcObject = stream;
        await video.play();
      }
    } catch (err) {
      console.warn(err);
      // refused: keep them on the camera path so the game can ask again
      if (err.name === 'NotAllowedError' || err.name === 'SecurityError') return 'denied';
      useKeyboard(); return 'keyboard';   // missing, busy or broken camera
    }
    if (await looksDead()) { useKeyboard(); return 'keyboard'; }
    try { status('Loading motion capture…'); await loadModels(); }
    catch (err) { console.warn(err); return 'failed'; }
    status('Look straight ahead…');
    state.fallback = false;
    return 'ok';
  }

  // tracking is only used while you are on the gun; the camera itself is left running
  function setTracking(on) {
    wanted = on;
    document.getElementById('camBox').classList.toggle('hidden', !on || state.fallback);
    state.x = state.y = raw.x = raw.y = 0;
    if (on) recalibrate();
  }

  function readFace(lm) {
    const L = lm[234], R = lm[454], nose = lm[1], top = lm[10], chin = lm[152];
    const width = Math.abs(R.x - L.x) || 0.001, height = Math.abs(chin.y - top.y) || 0.001;
    const eyesY = (lm[33].y + lm[263].y) / 2;
    return {
      yaw: -(nose.x - (L.x + R.x) / 2) / width,
      pitch: -(nose.y - eyesY) / height,
      px: -(nose.x - 0.5), py: -(nose.y - 0.5)
    };
  }

  // What the hand is doing: 'fist', 'open' or '' (not sure).
  // lm = 3D hand points, gesture = the recogniser's guess
  function readHand(lm, gesture) {
    const d = (a, b) => Math.hypot(lm[a].x - lm[b].x, lm[a].y - lm[b].y, (lm[a].z || 0) - (lm[b].z || 0));
    // how far each fingertip reaches compared with its knuckle (about 2 when straight, 1 when curled)
    const reach = [[8, 5], [12, 9], [16, 13], [20, 17]].map(([tip, mcp]) => d(tip, 0) / (d(mcp, 0) || 1e-6));
    const mean = reach.reduce((a, b) => a + b) / 4, curled = reach.filter(r => r < 1.38).length, straight = reach.filter(r => r > 1.6).length;
    const name = gesture ? gesture.categoryName : '', score = gesture ? gesture.score : 0;
    if (name === 'Open_Palm' && score > 0.5) return 'open';
    if (straight >= 3) return 'open';
    if (name === 'Closed_Fist' && score > 0.55 && mean < 1.5) return 'fist';
    if (curled === 4 && mean < 1.25 && (name === '' || name === 'None' || name === 'Closed_Fist')) return 'fist';
    return '';
  }

  // One bomb per fist: an open hand first, then close it. Held for a moment, so flicker never throws.
  function fistTrigger() {
    let armed = false, fistSince = 0, openSince = 0, goneSince = 0, fired = -1e9;
    return (pose, now) => {              // pose = 'fist' | 'open' | '' | null (no hand in view)
      if (pose === null) {
        fistSince = openSince = 0;
        goneSince = goneSince || now;
        if (now - goneSince > 1500) armed = false;
        return false;
      }
      goneSince = 0;
      if (pose === 'open') {
        fistSince = 0; openSince = openSince || now;
        if (now - openSince >= 60) armed = true;
        return false;
      }
      openSince = 0;
      if (pose !== 'fist') { fistSince = 0; return false; }
      fistSince = fistSince || now;
      if (armed && now - fistSince >= 110 && now - fired > 450) { armed = false; fired = now; return true; }
      return false;
    };
  }
  const checkFist = fistTrigger();

  // dark rooms and weak webcams: brighten the picture before reading it
  const boost = document.createElement('canvas'); boost.width = 640; boost.height = 480;
  const bctx = boost.getContext('2d');
  function picture(now) {
    if (now - lumaAt > 700) { lumaAt = now; luma = brightness().mean; }
    if (luma > 95 || !('filter' in bctx)) return video;
    bctx.filter = `brightness(${Math.min(2.4, 105 / Math.max(luma, 20)).toFixed(2)}) contrast(1.15)`;
    bctx.drawImage(video, 0, 0, 640, 480);
    return boost;
  }

  function track(now) {
    if (!stream || !faceModel || !handModel || video.currentTime === lastVideoTime || video.readyState < 2) return;
    lastVideoTime = video.currentTime; frame++;
    const slow = G.LOW || 0;                               // only set when the game is running badly
    if (slow && frame % 2 === 0) return;
    const img = picture(now);
    const res = faceModel.detectForVideo(img, now);
    if (res.faceLandmarks && res.faceLandmarks[0]) {
      const f = readFace(res.faceLandmarks[0]);
      lastSeen = now;
      if (!neutral) {
        samples.push(f);
        if (samples.length > 18) {
          neutral = {};
          for (const k in f) neutral[k] = samples.reduce((s, v) => s + v[k], 0) / samples.length;
          status('Tracking ✓  (C = re-centre)');
        }
      } else {
        const C = G.CONFIG;
        raw.x = (f.yaw - neutral.yaw) * C.faceSensitivityX + (f.px - neutral.px) * 0.9;
        raw.y = (f.pitch - neutral.pitch) * C.faceSensitivityY + (f.py - neutral.py) * 1.0;
      }
    }
    if (slow || frame % 2 === 0) {
      const h = handModel.recognizeForVideo(img, now + 1);
      const lm = (h.worldLandmarks && h.worldLandmarks[0]) || (h.landmarks && h.landmarks[0]);
      const pose = lm ? readHand(lm, h.gestures && h.gestures[0] && h.gestures[0][0]) : null;
      state.hand = pose === null ? '' : pose === 'open' ? 'Hand open ✋' : pose === 'fist' ? 'Fist ✊' : 'Hand seen';
      if (state.hand) status(state.hand); else if (neutral) status('Tracking ✓');
      if (checkFist(pose, now)) queue.bomb = true;
    }
  }

  const clamp = v => Math.max(-1, Math.min(1, v));
  // direction from arrows / WASD / the on-screen stick: x = right, y = up
  const axis = () => ({
    x: clamp((keys.ArrowRight || keys.KeyD ? 1 : 0) - (keys.ArrowLeft || keys.KeyA ? 1 : 0) + touch.x),
    y: clamp((keys.ArrowUp || keys.KeyW ? 1 : 0) - (keys.ArrowDown || keys.KeyS ? 1 : 0) + touch.y)
  });
  // dragging a finger aims, on phones without a camera
  function drag(dx, dy) { if (wanted && state.fallback) { state.x = clamp(state.x + dx); state.y = clamp(state.y + dy); } }

  function update(dt, now) {
    if (!wanted) return;
    try { track(now); } catch (e) { console.warn(e); }
    state.face = !!(stream && neutral && now - lastSeen < 1000);
    const k = axis();
    let tx = state.x, ty = state.y, speed = G.CONFIG.aimStiffness;
    if (state.fallback) { if (k.x || k.y) { tx = clamp(state.x + k.x * dt * 1.8); ty = clamp(state.y + k.y * dt * 1.8); speed = 60; } }
    else if (state.face) {       // ignore tiny wobbles so the gun holds steady
      if (Math.abs(raw.x - state.x) > 0.025) tx = clamp(raw.x);
      if (Math.abs(raw.y - state.y) > 0.025) ty = clamp(raw.y);
    }
    const t = Math.min(1, dt * speed);
    state.x += (tx - state.x) * t;
    state.y += (ty - state.y) * t;
  }

  // scan when the game loads, and again whenever a device is plugged in or removed
  scan();
  if (navigator.mediaDevices && navigator.mediaDevices.addEventListener) navigator.mediaDevices.addEventListener('devicechange', scan);

  const take = name => { const v = queue[name]; queue[name] = false; return v; };

  return { state, update, take, press, axis, touch, drag, setTracking, request, loadModels, hasCamera, scan, looksLikeLaptop, recalibrate, fistTrigger, readHand };
})();
