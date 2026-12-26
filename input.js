// Keyboard everywhere. Camera (head aim + fist bomb) ONLY while on the turret.
G.Input = (() => {
  const VISION = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';
  const MODELS = 'https://storage.googleapis.com/mediapipe-models/';
  const state = { x: 0, y: 0, face: false, fallback: false };
  const keys = {};
  const queue = { bomb: false, confirm: false, pause: false, summon: false, left: false, right: false };
  let video, statusEl, faceModel, handModel, stream = null, loading = null, wanted = false, opening = false;
  let lastVideoTime = -1, frame = 0, raw = { x: 0, y: 0 }, neutral = null, samples = [];
  let lastSeen = 0;

  const status = t => { if (statusEl) statusEl.textContent = t; };

  addEventListener('keydown', e => {
    keys[e.code] = true;
    if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
    if (e.repeat) return;
    if (e.code === 'KeyB' && state.fallback) queue.bomb = true;      // only if the camera fails
    if (e.code === 'KeyE') queue.summon = true;
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') queue.left = true;
    if (e.code === 'ArrowRight' || e.code === 'KeyD') queue.right = true;
    if (e.code === 'Enter') { queue.confirm = true; e.preventDefault(); }
    if (e.code === 'KeyP' || e.code === 'Escape') queue.pause = true;
    if (e.code === 'KeyC') recalibrate();
  });
  addEventListener('keyup', e => { keys[e.code] = false; if (e.code === 'Space') e.preventDefault(); });
  addEventListener('blur', () => { for (const k in keys) keys[k] = false; });

  function recalibrate() { neutral = null; samples = []; }

  async function loadModels() {
    const vision = await import(VISION + '/vision_bundle.mjs');
    const files = await vision.FilesetResolver.forVisionTasks(VISION + '/wasm');
    const make = (Cls, path, extra) => Cls.createFromOptions(files, Object.assign(
      { baseOptions: { modelAssetPath: MODELS + path, delegate: 'GPU' }, runningMode: 'VIDEO' }, extra));
    faceModel = await make(vision.FaceLandmarker, 'face_landmarker/face_landmarker/float16/1/face_landmarker.task', { numFaces: 1 });
    handModel = await make(vision.HandLandmarker, 'hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task', { numHands: 1 });
  }

  // The camera is asked for ONCE, then stays open for the whole session.
  async function request() {
    video = video || document.getElementById('cam');
    statusEl = statusEl || document.getElementById('camStatus');
    try {
      if (!stream) {
        status('Starting camera…');
        stream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480 }, audio: false });
        video.srcObject = stream;
        await video.play();
      }
      status('Loading motion capture…');
      loading = loading || loadModels();
      await loading;
      status('Look straight ahead…');
      state.fallback = false;
      return true;
    } catch (err) {
      console.warn(err);
      loading = null;
      status('Camera tracking failed');
      return false;
    }
  }
  const useKeyboard = () => { state.fallback = true; };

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

  // One bomb per fist: you must show an open hand (or take it away) before the next one.
  function fistTrigger() {
    let armed = true, fist = 0, open = 0, gone = 0;
    return lm => {                      // lm = hand landmarks, or null if no hand is visible
      if (!lm) { fist = open = 0; if (++gone >= 20) armed = true; return false; }
      gone = 0;
      const d = (a, b) => Math.hypot(lm[a].x - lm[b].x, lm[a].y - lm[b].y);
      const fingers = [[8, 6], [12, 10], [16, 14], [20, 18]];
      const curled = fingers.filter(([tip, pip]) => d(tip, 0) < d(pip, 0) * 1.05).length;
      const straight = fingers.filter(([tip, pip]) => d(tip, 0) > d(pip, 0) * 1.2).length;
      fist = curled === 4 ? fist + 1 : 0;
      open = straight >= 3 ? open + 1 : 0;
      if (open >= 3) armed = true;
      if (fist >= 2 && armed) { armed = false; return true; }
      return false;
    };
  }
  const checkFist = fistTrigger();

  function track(now) {
    if (!stream || !faceModel || !handModel || video.currentTime === lastVideoTime || video.readyState < 2) return;
    lastVideoTime = video.currentTime; frame++;
    const res = faceModel.detectForVideo(video, now);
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
    if (frame % 3 === 0) {
      const h = handModel.detectForVideo(video, now + 1);
      if (checkFist((h.landmarks && h.landmarks[0]) || null)) queue.bomb = true;
    }
  }

  const clamp = v => Math.max(-1, Math.min(1, v));
  // direction from WASD / arrows: x = right, y = up
  const axis = () => ({
    x: (keys.ArrowRight || keys.KeyD ? 1 : 0) - (keys.ArrowLeft || keys.KeyA ? 1 : 0),
    y: (keys.ArrowUp || keys.KeyW ? 1 : 0) - (keys.ArrowDown || keys.KeyS ? 1 : 0)
  });

  function update(dt, now) {
    if (!wanted) return;
    try { track(now); } catch (e) { console.warn(e); }
    state.face = !!(stream && neutral && now - lastSeen < 1000);
    const k = axis();
    let tx = state.x, ty = state.y, speed = G.CONFIG.aimStiffness;
    if (state.fallback && (k.x || k.y)) { tx = clamp(state.x + k.x * dt * 1.8); ty = clamp(state.y + k.y * dt * 1.8); speed = 60; }
    else if (state.face) {       // ignore tiny wobbles so the gun holds steady
      if (Math.abs(raw.x - state.x) > 0.025) tx = clamp(raw.x);
      if (Math.abs(raw.y - state.y) > 0.025) ty = clamp(raw.y);
    }
    const t = Math.min(1, dt * speed);
    state.x += (tx - state.x) * t;
    state.y += (ty - state.y) * t;
  }

  const take = name => { const v = queue[name]; queue[name] = false; return v; };

  return { state, update, take, axis, setTracking, request, useKeyboard, recalibrate, fistTrigger };
})();
