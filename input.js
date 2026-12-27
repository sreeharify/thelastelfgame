// The camera is the controller: your head aims, your fist throws bombs.
// Arrow keys / Space take over ONLY when there is no camera, or its picture stays black.
G.Input = (() => {
  const VISION = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';
  const MODELS = 'https://storage.googleapis.com/mediapipe-models/';
  const mobile = () => document.body.classList.contains('mobile');
  // fallback = no head tracking: phones (touch), or developer mode (Right Ctrl + `)
  const state = { x: 0, y: 0, face: false, fallback: false, dev: false, hand: '' };
  let onDev = null;
  const keys = {}, touch = { x: 0, y: 0 };
  const queue = { bomb: false, confirm: false, pause: false, left: false, right: false };
  let video, statusEl, faceModel, handModel, stream = null, loading = null, wanted = false;
  let lastVideoTime = -1, frame = 0, raw = { x: 0, y: 0 }, neutral = null, samples = [];
  let lastSeen = 0, luma = 128, lumaAt = 0;

  const status = t => { if (statusEl) statusEl.textContent = t; };

  addEventListener('keydown', e => {
    keys[e.code] = true;
    if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
    if (e.repeat) return;
    if (e.code === 'Backquote' && keys.ControlRight) {
      e.preventDefault();
      state.dev = !state.dev; state.fallback = state.dev || mobile();
      document.getElementById('camBox').classList.toggle('hidden', !wanted || state.fallback);
      if (onDev) onDev(state.dev);
    }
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
      { numHands: 2, minHandDetectionConfidence: 0.35, minHandPresenceConfidence: 0.35, minTrackingConfidence: 0.35 });
    report('hand', 1);
  }
  const loadModels = onProgress => {
    if (onProgress) report = onProgress;
    return loading || (loading = createModels().catch(e => { loading = null; throw e; }));
  };

  async function hasCamera() {
    try { return (await navigator.mediaDevices.enumerateDevices()).some(d => d.kind === 'videoinput'); }
    catch (e) { return true; }        // cannot tell: ask for it
  }

  const probe = document.createElement('canvas'); probe.width = 32; probe.height = 24;
  const pctx = probe.getContext('2d', { willReadFrequently: true });
  function brightness() {
    if (video.readyState < 2) return { mean: 0, max: 0 };
    pctx.drawImage(video, 0, 0, 32, 24);
    const d = pctx.getImageData(0, 0, 32, 24).data;
    let sum = 0, max = 0;
    for (let i = 0; i < d.length; i += 4) { const v = d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11; sum += v; if (v > max) max = v; }
    return { mean: sum / 768, max };
  }
  // true when the picture stays pitch black for five seconds
  function staysBlack() {
    return new Promise(done => {
      const from = performance.now();
      const check = () => {
        const b = brightness();
        if (b.mean > 7 || b.max > 45) return done(false);
        if (performance.now() - from > 5000) return done(true);
        setTimeout(check, 200);
      };
      check();
    });
  }
  const release = () => { if (stream) { stream.getTracks().forEach(t => t.stop()); stream = null; } };

  // The camera is asked for ONCE, then stays open. A computer cannot play without it.
  // returns 'ok', 'nocamera', 'black', 'denied' or 'failed'
  async function request() {
    video = video || document.getElementById('cam');
    statusEl = statusEl || document.getElementById('camStatus');
    if (mobile()) { state.fallback = true; return 'ok'; }          // phones play by touch
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return 'denied';
    if (!stream && !(await hasCamera())) return 'nocamera';
    try {
      if (!stream) {
        status('Starting camera…');
        stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' }, audio: false });
        video.srcObject = stream;
        await video.play();
      }
    } catch (err) {
      console.warn(err);
      release();
      return err.name === 'NotFoundError' || err.name === 'OverconstrainedError' ? 'nocamera' : 'denied';
    }
    if (await staysBlack()) { release(); return 'black'; }
    try { status('Loading motion capture…'); await loadModels(); }
    catch (err) { console.warn(err); return 'failed'; }
    status('Look straight ahead…');
    return 'ok';
  }

  // tracking is only used while you are on the gun; the camera itself is left running
  function setTracking(on) {
    wanted = on;
    document.getElementById('camBox').classList.toggle('hidden', !on || state.fallback);
    state.x = state.y = raw.x = raw.y = 0;        // the centre you set the first time is kept (C sets it again)
  }

  function readFace(lm) {
    const L = lm[234], R = lm[454], nose = lm[1], top = lm[10], chin = lm[152], a = lm[33], b = lm[263];
    const width = Math.abs(R.x - L.x) || 0.001, height = Math.abs(chin.y - top.y) || 0.001;
    const eyesY = (a.y + b.y) / 2;
    return {
      yaw: -(nose.x - (L.x + R.x) / 2) / width,
      pitch: -(nose.y - eyesY) / height,
      px: -(nose.x - 0.5), py: -(nose.y - 0.5),
      roll: Math.abs(Math.atan2(b.y - a.y, Math.abs(b.x - a.x) || 0.001))
    };
  }

  // how open a hand is: about 2 with fingers straight, about 1 in a tight fist
  function openness(lm) {
    const d = (a, b) => Math.hypot(lm[a].x - lm[b].x, lm[a].y - lm[b].y, (lm[a].z || 0) - (lm[b].z || 0));
    return [[8, 5], [12, 9], [16, 13], [20, 17]].reduce((sum, [tip, mcp]) => sum + d(tip, 0) / (d(mcp, 0) || 1e-6), 0) / 4;
  }

  // A bomb is thrown when a hand CLOSES: it need not open fully first. Each hand is followed on its own.
  function fistTrigger() {
    const hands = {};
    let fired = -1e9;
    return (key, open, now) => {
      const h = hands[key] || (hands[key] = { past: [], low: 0, ready: true, seen: -1e9, trough: 0 });
      if (now - h.seen > 900) { h.past = []; h.ready = true; h.low = 0; }
      h.seen = now;
      h.past.push([now, open]);
      while (now - h.past[0][0] > 1500) h.past.shift();
      if (!h.ready) {                      // wait until the fingers loosen again
        h.trough = Math.min(h.trough, open);
        if (open > h.trough + 0.18) { h.ready = true; h.past = [[now, open]]; h.low = 0; }
        return false;
      }
      const peak = Math.max(...h.past.map(p => p[1]));
      if (!(open < 1.48 && peak - open > 0.24)) { h.low = 0; return false; }
      h.low = h.low || now;
      if (now - h.low < 60 || now - fired < 500) return false;
      fired = now; h.ready = false; h.trough = open; h.low = 0;
      return true;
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
        // the centre is only taken while you face the screen straight on
        if (Math.abs(f.yaw) < 0.075 && f.roll < 0.14) samples.push(f);
        else samples.length = 0;
        state.centering = !samples.length;
        if (samples.length > 14) {
          neutral = {};
          for (const k in f) neutral[k] = samples.reduce((s, v) => s + v[k], 0) / samples.length;
          neutral.yaw = Math.max(-0.025, Math.min(0.025, neutral.yaw));
          neutral.px = Math.max(-0.12, Math.min(0.12, neutral.px));
          status('Tracking ✓  (C = re-centre)');
        } else status(samples.length ? 'Hold still…' : 'Look straight at the screen');
      } else {
        const C = G.CONFIG;
        raw.x = (f.yaw - neutral.yaw) * C.faceSensitivityX + (f.px - neutral.px) * 0.9;
        raw.y = (f.pitch - neutral.pitch) * C.faceSensitivityY + (f.py - neutral.py) * 1.0;
      }
    }
    if (slow || frame % 2 === 0) {
      const h = handModel.recognizeForVideo(img, now + 1);
      const sides = h.handednesses || h.handedness || [], list = h.worldLandmarks && h.worldLandmarks.length ? h.worldLandmarks : h.landmarks || [];
      let shown = '';
      list.forEach((lm, i) => {
        let open = openness(lm);
        const guess = h.gestures && h.gestures[i] && h.gestures[i][0];
        if (guess && guess.categoryName === 'Closed_Fist' && guess.score > 0.5) open = Math.min(open, 1.3);
        const side = (sides[i] && sides[i][0] && sides[i][0].categoryName) || 'hand';
        shown = open < 1.45 ? 'Fist ✊' : 'Hand seen ✋';
        if (checkFist(list.length > 1 && i && side === ((sides[0] && sides[0][0]) || {}).categoryName ? side + '2' : side, open, now)) queue.bomb = true;
      });
      if (shown) status(shown); else if (neutral) status('Tracking ✓');
    }
  }

  const clamp = v => Math.max(-1, Math.min(1, v));
  // direction from arrows / WASD / the on-screen stick: x = right, y = up
  // no argument: any keys or the touch stick. 'wasd' or 'arrows': only that set (two players)
  const axis = only => {
    const d = (arrow, letter) => ((only !== 'wasd' && keys[arrow]) || (only !== 'arrows' && keys[letter]) ? 1 : 0);
    return {
      x: clamp(d('ArrowRight', 'KeyD') - d('ArrowLeft', 'KeyA') + (only ? 0 : touch.x)),
      y: clamp(d('ArrowUp', 'KeyW') - d('ArrowDown', 'KeyS') + (only ? 0 : touch.y))
    };
  };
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

  const take = name => { const v = queue[name]; queue[name] = false; return v; };

  return { state, update, take, press, axis, touch, drag, setTracking, request, loadModels, hasCamera, recalibrate, fistTrigger, openness, set onDev(fn) { onDev = fn; } };
})();
