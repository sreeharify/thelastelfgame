// Phone and tablet controls. Does nothing on a computer.
G.Touch = (() => {
  const on = document.body.classList.contains('mobile');
  const $ = id => document.getElementById(id);
  const In = G.Input;
  let stickId = null, aimId = null, last = null;
  if (on) {
    const stick = $('stick'), knob = stick.firstElementChild;
    const move = e => {
      const r = stick.getBoundingClientRect(), R = r.width / 2;
      let x = (e.clientX - r.left - R) / R, y = (e.clientY - r.top - R) / R;
      const d = Math.hypot(x, y); if (d > 1) { x /= d; y /= d; }
      knob.style.transform = `translate(${x * R * 0.55}px, ${y * R * 0.55}px)`;
      In.touch.x = x; In.touch.y = -y;
    };
    const end = () => { stickId = null; In.touch.x = In.touch.y = 0; knob.style.transform = ''; };
    stick.addEventListener('pointerdown', e => { stickId = e.pointerId; stick.setPointerCapture(e.pointerId); move(e); e.stopPropagation(); });
    stick.addEventListener('pointermove', e => { if (e.pointerId === stickId) move(e); });
    stick.addEventListener('pointerup', end); stick.addEventListener('pointercancel', end);
    $('bombBtn').addEventListener('pointerdown', e => { In.press('bomb'); e.preventDefault(); e.stopPropagation(); });
    $('pauseBtn').addEventListener('pointerdown', e => { In.press('pause'); e.preventDefault(); e.stopPropagation(); });
    $('title').addEventListener('pointerdown', () => In.press('confirm'));
    // drag to aim (only used on a phone without a camera)
    addEventListener('pointerdown', e => { if (e.target.tagName !== 'BUTTON') { aimId = e.pointerId; last = [e.clientX, e.clientY]; } });
    addEventListener('pointermove', e => {
      if (e.pointerId !== aimId) return;
      In.drag((e.clientX - last[0]) / innerWidth * 2.6, -(e.clientY - last[1]) / innerHeight * 2.6);
      last = [e.clientX, e.clientY];
    });
    addEventListener('pointerup', e => { if (e.pointerId === aimId) aimId = null; });
    $('pressEnter').textContent = 'TAP TO START';
    $('turnHow').textContent = 'TAP';
  }
  // show only the controls that make sense right now
  let shown = '';
  function update(mode, turret) {
    const help = !In.state.fallback ? 'CLOSE FIST to throw · open to re-arm' : on ? 'Tap 💣 to throw' : 'Press SPACE to throw';
    if ($('bombHelp').textContent !== help) $('bombHelp').textContent = help;
    if (!on) return;
    const want = (mode === 'base' ? 'stick ' : '') + (turret && In.state.fallback ? 'bomb ' : '') + (mode === 'base' || turret ? 'pause' : '');
    if (want === shown) return;
    shown = want;
    $('stick').classList.toggle('hidden', !want.includes('stick'));
    $('bombBtn').classList.toggle('hidden', !want.includes('bomb'));
    $('pauseBtn').classList.toggle('hidden', !want.includes('pause'));
    if (!want.includes('stick')) In.touch.x = In.touch.y = 0;
  }
  return { on, update };
})();
