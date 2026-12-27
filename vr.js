// VR support (WebXR). Downloaded only when you say you have a headset.
// Your neck aims, the trigger chooses and bombs, the stick moves. A small panel shows menus and health.
G.VR = (() => {
  const T = THREE, W = G.World, In = G.Input;
  const { renderer, scene, camera } = W;
  const rig = new T.Group();
  const canvas = document.createElement('canvas'); canvas.width = 512; canvas.height = 320;
  const ctx = canvas.getContext('2d'), tex = new T.CanvasTexture(canvas);
  tex.encoding = T.sRGBEncoding;
  const panel = new T.Mesh(new T.PlaneGeometry(1.1, 0.69), new T.MeshBasicMaterial({ map: tex, transparent: true, depthTest: false, fog: false }));
  panel.renderOrder = 999; rig.add(panel);
  const keepPos = new T.Vector3(), keepQuat = new T.Quaternion(), look = new T.Vector3(), flat = new T.Euler(0, 0, 0, 'YXZ');
  let session = null, shown = '', held = [], stickWas = 0;
  const api = { active: false };

  api.enter = async (loop, ended) => {
    session = await navigator.xr.requestSession('immersive-vr', { optionalFeatures: ['local-floor'] });
    renderer.xr.enabled = true;
    renderer.xr.setReferenceSpaceType('local');
    await renderer.xr.setSession(session);
    api.active = true; In.state.fallback = true;
    session.addEventListener('end', () => {
      api.active = false; renderer.xr.enabled = false; renderer.setAnimationLoop(null);
      ended();
    });
    renderer.setAnimationLoop(loop);
  };

  function draw() {
    const screen = document.getElementById('screen'), menu = !screen.classList.contains('hidden');
    let lines;
    if (menu) {
      const title = document.getElementById('screenTitle').innerText.replace(/\n/g, ' ');
      lines = [title].concat([...document.getElementById('buttons').children].map(b => (b.classList.contains('sel') ? '▶ ' : '   ') + b.innerText.replace(/\n+/g, ' ').slice(0, 30)));
    } else {
      const g = G.Game.state, on = !document.getElementById('hud').classList.contains('hidden');
      lines = on ? ['YOU ' + Math.max(0, Math.ceil(g.player)) + '    SANTA ' + Math.max(0, Math.ceil(g.santa)) + '    💣 ' + g.bombs] : g.mode === 'title' ? ['THE LAST ELF', 'Pull the trigger'] : [];
    }
    panel.position.set(0, menu || lines.length > 1 ? -0.1 : -0.62, -1.7);
    const key = lines.join('|');
    panel.visible = lines.length > 0;
    if (key === shown) return;
    shown = key;
    ctx.clearRect(0, 0, 512, 320);
    const tall = Math.min(320, 30 + lines.length * 46);
    ctx.fillStyle = 'rgba(8,16,36,.78)'; ctx.fillRect(0, (320 - tall) / 2, 512, tall);
    ctx.textAlign = 'center'; ctx.fillStyle = '#fff'; ctx.font = 'bold 28px Arial';
    lines.slice(0, 6).forEach((t, i) => { ctx.fillStyle = t.startsWith('▶') ? '#ffd24a' : '#fff'; ctx.fillText(t, 256, (320 - tall) / 2 + 45 + i * 46, 490); });
    tex.needsUpdate = true;
  }

  function controls() {
    let x = 0, y = 0;
    (session.inputSources || []).forEach((src, i) => {
      const pad = src.gamepad; if (!pad) return;
      pad.buttons.slice(0, 2).forEach((b, j) => {
        const k = i * 2 + j;
        if (b.pressed && !held[k]) { In.press('bomb'); if (j === 0) In.press('confirm'); }
        held[k] = b.pressed;
      });
      if (pad.axes.length >= 4) { x += pad.axes[2]; y += pad.axes[3]; }
    });
    In.touch.x = Math.abs(x) > 0.2 ? Math.max(-1, Math.min(1, x)) : 0;
    In.touch.y = Math.abs(y) > 0.2 ? Math.max(-1, Math.min(1, -y)) : 0;
    const side = x > 0.6 || y > 0.6 ? 1 : x < -0.6 || y < -0.6 ? -1 : 0;
    if (side && side !== stickWas) In.press(side > 0 ? 'right' : 'left');
    stickWas = side;
  }

  // draw one frame for the headset: the game's camera becomes the seat your head sits in
  api.render = () => {
    controls(); draw();
    keepPos.copy(camera.position); keepQuat.copy(camera.quaternion);
    flat.setFromQuaternion(keepQuat); flat.x = flat.z = 0;
    rig.position.copy(keepPos); rig.quaternion.setFromEuler(flat);
    scene.add(rig); rig.add(camera);
    camera.position.set(0, 0, 0); camera.quaternion.identity();
    renderer.render(scene, camera);
    // where your head points is where you aim
    renderer.xr.getCamera().getWorldDirection(look).applyQuaternion(rig.quaternion.clone().invert());
    if (Number.isFinite(look.x + look.y + look.z)) {
      In.state.x = Math.max(-1, Math.min(1, Math.atan2(look.x, -look.z) / 0.5));
      In.state.y = Math.max(-1, Math.min(1, Math.asin(Math.max(-1, Math.min(1, look.y))) / 0.38));
    }
    rig.remove(camera); scene.remove(rig);
    camera.position.copy(keepPos); camera.quaternion.copy(keepQuat);
  };
  return api;
})();
