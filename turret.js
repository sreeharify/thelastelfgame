// Everything on the machine gun: the drive to base, the chase, the city gate and the flight home.
G.Turret = (() => {
  const T = THREE, C = G.CONFIG, W = G.World, M = G.Models, FX = G.FX, UI = G.UI, In = G.Input, Snd = G.Audio, Track = G.Track, Swarm = G.Swarm;
  const { scene, camera, rand } = W;
  const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
  const UP = V(0, 1, 0), FLY_HEIGHT = 34;
  const ray = new T.Raycaster(), ndc = new T.Vector2(), tmp = V(), proj = V();

  const car = M.car(), sled = M.sledge(), gun = M.gun(), pile = M.giftPile(sled);
  const enemies = [], jeeps = [], ufos = [], blocks = [], bombs = [], lanterns = [], pinatas = [];
  const feature = () => G.Game.region().feature;
  camera.add(gun); gun.position.set(0, -0.36, -0.9); gun.visible = false;
  scene.add(car, sled, camera);

  let mode = 'idle', s = 0, speed = 0, alt = 0, turn = 0, phi = 0, phiGoal = 0, fireT = 0, done = false, settle = 0;
  let moved = false, steps = [], index = 0, step = null, stepT = 0, spawnT = 0, barS = 0, lookAtBar = 0, pause = 0, tut = null;
  const rolled = V();
  let bank = 0;
  let extraT = 0, phiV = 0, kick = 0, heading = null, climb = 0, bob = 0;
  let curve = null, curveLen = 1, fp = 0, lastBomb = 0, hitsTaken = 0, clearT = 0, lastToast = 0, sledLift = 0, parked = false;

  const santa = () => G.Base.santa;
  const goal = () => mode === 'rush' ? Track.marks.park - 80 : Track.marks.city - 150;

  // ---------- where the jeep is ----------
  function flightPath() {
    const k = Track.marks, pts = [];
    for (let d = k.city; d > k.start + 200; d -= 190) pts.push(Track.at(d).pos.add(V(0, FLY_HEIGHT + Math.sin(d * 0.02) * 7, 0)));
    pts.push(Track.at(k.start).pos.add(V(0, FLY_HEIGHT, 0)));
    pts[0].y = Track.at(k.city).pos.y + FLY_HEIGHT;
    curve = new T.CatmullRomCurve3(pts);
    curveLen = curve.getLength();
  }
  const frameOut = { pos: V(), dir: V(), curve: 0 };
  function frame() {
    if (mode === 'fly') {
      curve.getPointAt(Math.min(0.999, fp), frameOut.pos); curve.getTangentAt(Math.min(0.999, fp), frameOut.dir);
      frameOut.curve = 0;
      return frameOut;
    }
    const a = Track.at(s);
    frameOut.pos.copy(a.pos); frameOut.pos.y += alt; frameOut.dir.copy(a.dir).applyAxisAngle(UP, turn * Math.PI); frameOut.curve = a.curve;
    return frameOut;
  }

  // the sledge leads by a few metres, then carries on through the gate and parks inside the city
  function sledAt(d) {
    const u = Math.max(0, Math.min(1, (d - (Track.marks.city - 90)) / 90));
    return Math.min(d + 9 + 21 * u * u * (3 - 2 * u), Track.marks.city + 30);      // never out the far side
  }
  function drawVehicles(t) {
    const here = frame(), flying = mode === 'fly' || alt > 0.5;
    car.position.copy(here.pos).y += speed ? Math.sin(t * 24) * 0.02 : flying ? Math.sin(t * 3) * 0.15 : 0;
    car.lookAt(tmp.copy(car.position).sub(here.dir));
    // wheels roll by the distance covered; the step is capped so they never seem to spin backwards
    const roll = (car.position.x - rolled.x) * here.dir.x + (car.position.z - rolled.z) * here.dir.z;
    rolled.copy(car.position);
    if (!flying && Math.abs(roll) < 5 && Math.abs(roll) > 0.0005) for (const w of car.userData.wheels) w.tyre.rotation.x -= Math.max(-0.3, Math.min(0.3, roll / 0.555));
    car.userData.sheen.value = G.LOW ? 0 : 1;
    if (flying) for (const w of car.userData.wheels) w.jets.forEach((q, i) => q.scale.setScalar(q.userData.size * (0.85 + Math.random() * 0.3)));
    for (const b of car.userData.beams) b.visible = !G.LOW && !W.lite && !flying;
    car.userData.shade.visible = !flying;
    car.userData.shadeMat.visible = !G.LOW;
    let sp, sd;
    if (mode === 'rush' || parked) {                       // the sledge waits at the base
      const a = Track.at(Track.marks.park + 8); sp = a.pos; sd = a.dir;
    } else if (flying) {
      sp = here.pos.clone().addScaledVector(here.dir, 12); sp.y += Math.sin(t * 2) * 0.6; sd = here.dir;
      if (mode !== 'fly' && s > Track.marks.city - 90 && alt < 22) {      // lifting out of the city: rise from where it was parked, over the gate
        const u = Math.max(0, (alt - 2) / 20), k = u * u * (3 - 2 * u), a = Track.at(sledAt(s));
        sp = a.pos.clone().lerp(sp, k); sp.y += Math.sin(k * Math.PI) * 12;
        sd = a.dir.clone().applyAxisAngle(UP, k * Math.PI);
      }
    } else {
      const a = Track.at(sledAt(s), speed ? Math.sin(t * 0.9) * 0.3 : 0); sp = a.pos; sd = a.dir;
      sp.y += sledLift + (sledLift > 0.5 ? Math.sin(t * 3) * 0.4 : 0);
    }
    sled.position.copy(sp); sled.lookAt(tmp.copy(sp).sub(sd));
    sled.userData.deer.forEach((d, i) => d.position.y = speed || flying ? Math.abs(Math.sin(t * 9 + i)) * 0.25 : 0);
  }
  // sit Santa in the sledge
  function seatSanta() {
    santa().visible = true;
    santa().position.copy(sled.position).y += 1.15;
    santa().quaternion.copy(sled.quaternion); santa().rotateY(Math.PI);
    santa().translateZ(1.0);
    M.animSanta(santa(), {}, G.Game.state.t);
  }

  function clear() {
    enemies.length = bombs.length && 0;
    FX.clearShots(); lobT = 2; fanT = 3;
    for (const list of [jeeps, ufos, blocks, bombs, lanterns, pinatas]) { list.forEach(o => scene.remove(o.m)); list.length = 0; }
    enemies.length = 0;
    gun.visible = false; tut = null; step = null; UI.reticle(false); UI.gesture(null); UI.boss(null);
    car.userData.rollbar.forEach(m => m.visible = true);
    car.userData.driver.visible = false;
    car.userData.wheels.forEach(w => w.wheel.rotation.z = 0);
    mode = 'idle'; parked = false; speed = 0;
    delivery.gifts.forEach(g => scene.remove(g));
    if (UI.freeze) UI.freeze(); lessonBoss = null;
    rockets(false);
    Snd.loop('gun', false);
    alt = 0; turn = 0;
  }
  function rockets(on) { car.userData.wheels.forEach(w => { w.flame.visible = on; }); }

  // put the jeep at distance d along the road (cinematics use this to drive it)
  function drive(d, moving, t) { parked = false; s = d; speed = moving || 0; drawVehicles(t || 0); }
  function park(d) { s = d; speed = 0; parked = true; drawVehicles(0); }
  function hover(height, spin, t) {                       // take-off and landing
    alt = height; turn = spin; speed = 0; parked = false;
    car.userData.wheels.forEach(w => w.wheel.rotation.z = -w.s * Math.min(1, height / 4) * Math.PI / 2);
    rockets(height > 0.3);
    drawVehicles(t);
  }

  function start(name, opts = {}) {
    clear();
    mode = name; parked = false;
    const k = Track.marks, level = G.Game.state.level;
    s = mode === 'city' ? k.city : opts.from != null ? opts.from : k.start;
    moved = false; fp = 0; speed = 0; fireT = 0; done = false; settle = 0.8; sledLift = 0; pause = 0; lookAtBar = 0; index = 0; hitsTaken = 0; clearT = 0;
    lastBomb = G.Game.state.t;
    car.userData.rollbar.forEach(m => m.visible = false);
    car.userData.wheel.rotation.z = 0;
    car.userData.screen.draw(3);
    if (mode === 'fly') { flightPath(); rockets(true); car.userData.wheels.forEach(w => w.wheel.rotation.z = -w.s * Math.PI / 2); }

    const many = G.Game.hard().count, rear = (n, boss) => ({ type: 'rear', n: Math.round(n * (1 + (many - 1) * 0.5)), boss }), quick = G.Game.quick(), extra = Math.floor(level / 3);
    if (mode === 'rush') steps = [{ type: 'front', tutorial: opts.tutorial }].concat(opts.tutorial ? [{ type: 'lesson' }] : [], [rear(2)]);
    else if (mode === 'chase') {                 // waves first, a barricade only after they are gone
      // the first run is short and shows everything, Grimdall included
      steps = quick ? [rear(2), { type: 'front' }, rear(1, true)]
        : [rear(2 + extra), { type: 'front' }, rear(2 + extra)].concat(level >= 6 ? [{ type: 'front' }, rear(3 + extra)] : []);
    } else if (mode === 'city') {
      // the gate and the sky over the city take turns: you swing round to whichever is under attack
      steps = [];
      (quick ? [28, 36] : [45, 65, 85]).forEach((n, i) => {
        if (i) steps.push({ type: 'invade', n: quick ? 4 : 3 + i + extra });
        steps.push({ type: 'swarm', n: Math.round(n * (level >= 10 ? many : Math.sqrt(many))), boss: quick && i === 1, showAll: quick && i === 0 });
      });
    } else steps = (quick ? [4] : [3, 4, 5]).map(n => ({ type: 'ufo', n: Math.round((n + extra) * (1 + (many - 1) * 0.4)) }));
    if (feature() === 'twins') for (const type of ['rear', 'swarm']) { const last = steps.filter(x => x.type === type).pop(); if (last) last.boss = true; }
    lanterns.forEach(o => scene.remove(o.m)); lanterns.length = 0;
    extraT = 4;

    phi = phiGoal = mode === 'rush' ? 0 : Math.PI; phiV = 0; heading = null;
    if (opts.speed) speed = opts.speed;
    santa().visible = mode !== 'rush';
    if (mode === 'city') { drawVehicles(0); delivery.door = 0; delivery.bend = 0; delivery.walk = 0; hop(1); }
    In.setTracking(true);
    drawVehicles(0);
    beginStep();
  }

  // ---------- waves ----------
  function beginStep() {
    step = steps[index]; stepT = 0; spawnT = 0;
    // too close to the city for another barricade: that wave comes from behind instead
    if (step && mode === 'chase' && step.type === 'front' && s + 46 > Track.marks.city - 95) step = steps[index] = { type: 'rear', n: 3 };
    if (!step) return;
    step.left = step.n || 0;
    if (step.type === 'lesson') { lessonAt = -1; nextLesson(); return; }
    const wave = steps.slice(0, index + 1).filter(x => x.type === step.type).length, total = steps.filter(x => x.type === step.type).length;
    if (step.type === 'rear') { phiGoal = Math.PI; UI.banner('RAIDERS BEHIND!', 'Wave ' + wave + ' of ' + total, 2200); Snd.play('wave_start'); }
    else if (step.type === 'front') {
      phiGoal = 0;
      barS = straightSpot();
      buildBarricade(barS, step.tutorial);
      if (step.tutorial) tut = { step: 0, t: 0, started: false, bombs: 0 };
      else { UI.banner('THE ROAD IS BLOCKED!', 'Clear the path', 2400); }
    } else if (step.type === 'invade') { phiGoal = 0; UI.banner('OVER THE CITY!', 'Santa is delivering. Turn round!', 2200); Snd.play('wave_start'); }
    else if (step.type === 'swarm') { phiGoal = Math.PI; UI.banner(wave === total ? 'FINAL WAVE!' : 'WAVE ' + wave, 'Nobody gets through the gate', 2400); Snd.play('wave_start'); }
    else { phiGoal = Math.PI; UI.banner('UFOs!', 'Wave ' + wave + ' of ' + total, 2200); Snd.play('wave_start'); }
    // every second or third wave Grimdall comes too (never during the lesson drive)
    if (mode !== 'rush' && step.type !== 'front' && step.type !== 'invade') {
      if (step.boss || (!G.Game.quick() && G.Game.bossWave())) summonBoss();
      if (feature() === 'ufos' && step.type !== 'ufo') addUfo();
      if (step.showAll) ['brute', 'snowman', 'runner', 'brute', 'snowman', 'runner'].forEach((type, i) => spawn(type, s - 36 - i * 3, rand(-7, 7), G.ENEMIES[type].speed * C.citySpeed));
    }
  }
  const boss = () => enemies.find(e => e.type === 'grimdall');
  function summonBoss() {
    const d = G.ENEMIES.grimdall, pair = feature() === 'twins';
    for (const side of pair ? [-1, 1] : [0]) {
      const e = spawn('grimdall', s - (mode === 'city' ? 55 : 42), side * 3.5, d.speed * C.citySpeed * 1.3);
      e.gap = 42 + side * 3; e.cool = 2 + side; e.swing = 0; e.atk = 0; e.side = side;
    }
  }
  // His two big moves. Rollout: he curls up and bowls at you; hurt him enough on the way and he is knocked out of it.
  // Slam: he leaps, lands and sends rocks flying at the jeep, which can be shot down.
  function bossMove(e, dt, gap) {
    if (e.special == null) { e.special = 5; e.turns = 0; e.move = null; e.roll = 0; }
    const hard = G.Game.state.level >= 2;
    if (!e.move) {
      if ((e.special -= dt) > 0 || gap > 70 || tut || e.stun > 0) return 0;
      e.move = ['wind', 'quake', 'slam'][e.turns++ % 3]; e.moveT = 0; e.from = e.hp;
      UI.banner(e.move === 'slam' ? 'LEAP SLAM!' : e.move === 'quake' ? 'STONE WAVE!' : 'ROLLOUT!', e.move === 'quake' ? 'Shoot the leading rock' : '', 1100);
      Snd.play('boss_roar');
    }
    e.moveT += dt;
    if (e.move === 'quake') {                        // up, down, and the ground runs at you
      e.hop = Math.sin(Math.min(1, e.moveT / 0.7) * Math.PI) * 3.5;
      if (e.moveT < 0.7) return 0;
      e.hop = 0; e.move = null; e.special = hard ? 6 : 9;
      FX.shake(0.9); Snd.play('explosion'); FX.burst(e.pos, 0x8a7a68, 30, 13, 0.45);
      const lanes = G.Game.state.level < 3 ? [0] : [-4.5, 0, 4.5];
      lanes.forEach((x, i) => {
        const from = e.pos.clone().add(V(x, 0.7, 0)), to = () => tmpCar.copy(car.position).setY(car.position.y + 0.8);
        const o = FX.throwAt('rock', from, to, 2.2 + i * 0.35, hard ? 10 : 7, 0, lanes.length > 1 ? 14 : 20);
        if (o) o.boss = true;
        if (o) o.trail = true;
      });
      return 0;
    }
    if (e.move === 'wind') { e.roll += dt * (4 + e.moveT * 12); if (e.moveT > 0.9) { e.move = 'roll'; e.from = e.hp; } return 0; }
    if (e.move === 'roll') {
      e.roll += dt * 17;
      FX.puff(e.pos.clone().setY(e.pos.y + 0.5), W.theme.flake, rand(1.5, 3), 0.35);
      const stopped = e.from - e.hp > e.max * (hard ? 0.09 : 0.05);
      if (stopped || gap < 8 || e.moveT > 5) {
        if (stopped) { UI.banner('KNOCKED BACK!', '', 1000); FX.explosion(e.pos, 1); }
        else if (gap < 8) { G.Game.state.inv = 0; gotHit(hard ? 20 : 12, 'player'); if (santa().visible) gotHit(8, 'santa'); FX.shake(0.9); FX.explosion(e.pos, 1.2); Snd.play('explosion'); }
        e.move = null; e.roll = 0; e.special = hard ? 6 : 9;
        return 30 - gap;                                   // thrown back
      }
      return -(hard ? 17 : 12) * dt;
    }
    e.hop = Math.sin(Math.min(1, e.moveT / 1.1) * Math.PI) * 7;
    if (e.moveT >= 1.1) {
      e.hop = 0; e.move = null; e.special = hard ? 6 : 9;
      FX.shake(0.8); Snd.play('explosion'); FX.burst(e.pos, W.theme.flake, 30, 14, 0.4);
      for (let i = 0, n = hard ? 5 : 3; i < n; i++) {
        const from = e.pos.clone().add(V((i - (n - 1) / 2) * 3, 1, 0));
        const o = FX.throwAt('snow', from, onJeep, 1.8 + i * 0.25, hard ? 9 : 6, 5, 8); if (o) o.boss = true;
      }
    }
    return 0;
  }
  // in the chase he runs after the jeep; on the way home he floats after it
  function updateBoss(e, dt) {
    const t = G.Game.state.t;
    let gap;
    if (e.stun > 0) return reel(e, dt);
    shield(e, dt);
    const step2 = footwork(e, dt), agile = G.bossSkill(G.Game.state.level).agile;
    if (mode === 'fly') {
      if (e.move !== 'roll') e.gap += (15 - e.gap) * Math.min(1, dt * 0.5);
      e.gap += bossMove(e, dt, e.gap);
      const here = frame(), back = here.dir, right = V(-back.z, 0, back.x).normalize();
      e.pos.copy(here.pos).addScaledVector(back, -e.gap).addScaledVector(right, Math.sin(t * (0.6 + agile * 0.9) + e.side) * (4 + agile * 2.5) + e.side * 6 + step2.side);
      e.pos.y += Math.sin(t * 1.7) * 1.2 - 1 + (e.hop || 0) + step2.up;
      gap = e.gap;
    } else {
      gap = s - e.s;
      e.s += (speed + (e.move ? 0 : Math.max(-4, Math.min(8, (gap - 13) * 0.6)))) * dt;
      e.s -= bossMove(e, dt, gap);
      e.lat = e.move === 'roll' ? e.lat * (1 - Math.min(1, dt * 2)) : Math.max(-9, Math.min(9, Math.sin(t * (0.7 + agile)) * (2 + agile * 2.5) + e.side * 3.5 + step2.side));
      place(e); e.pos.y += (e.hop || 0) + step2.up;
    }
    e.phase += dt * 7;
    e.yaw = Math.atan2(camera.position.x - e.pos.x, camera.position.z - e.pos.z);
    if (!e.swing && !e.move && gap < 19 && (e.cool -= dt) <= 0) { e.swing = 1e-3; e.struck = false; Snd.play('boss_attack'); }
    if (e.swing) swing(e, dt, () => {
      const from = e.pos.clone().setY(e.pos.y + 3.5), to = car.position.clone().setY(car.position.y + 1.5);
      FX.tracer(from, to, 0xff3010, 0.45, 0.2); FX.puff(to, 0xff3010, 3, 0.2); FX.shake(0.35);
      G.Game.state.inv = 0; gotHit(G.bossSkill(G.Game.state.level).swing, 'player');
      if (santa().visible) gotHit(5, 'santa');
    });
  }
  // a shot to the head: he staggers back, sways and can do nothing for a moment
  let deflected = 0, bled = 0;
  const guarded = e => G.Game.state.t < (e.stunAfter || 0);
  // the blue glow that says his head is shielded
  function shield(e, dt) {
    if (!guarded(e) || Math.random() > dt * 14) return;
    const a = Math.random() * 6.28;
    FX.puff(V(e.pos.x + Math.cos(a) * 1.3, e.pos.y + e.d.scale * 2.05 + Math.sin(a) * 0.9, e.pos.z + Math.sin(a) * 1.3), 0x4fc8ff, 0.7, 0.22);
  }
  // demon blood, spurting from where he was hit
  function bleed(at, e) {
    if (G.Game.state.t - bled < 0.09) return;
    bled = G.Game.state.t;
    FX.burst(at, 0xb00014, 7, 7, 0.24); FX.burst(at, 0x5c0008, 4, 4, 0.34); FX.puff(at, 0xd01020, 1.1, 0.1);
  }
  // shoot him in the body for long enough and, in harder countries, he jumps aside
  function sidestep(e, n) {
    const skill = G.bossSkill(G.Game.state.level);
    if (e.type !== 'grimdall' || !skill.agile || e.move || e.stun > 0 || G.Game.state.t < (e.hopAfter || 0)) return;
    e.sore = (e.sore || 0) + n;
    if (e.sore < e.max * (0.22 - skill.agile * 0.1)) return;
    e.sore = 0; e.hopAfter = G.Game.state.t + 4 - skill.agile * 2;
    evade(e, 3 + skill.agile * 3);
  }
  function evade(e, far) {
    e.dir2 = -(e.dir2 || 1); e.offTo = e.dir2 * far; e.leap = 0.55;
  }
  // how far to the side he is standing just now, and how high in his leap
  function footwork(e, dt) {
    const t = G.Game.state.t, agile = G.bossSkill(G.Game.state.level).agile;
    e.off = (e.off || 0) + ((e.offTo || 0) - (e.off || 0)) * Math.min(1, dt * 7);
    e.offTo = (e.offTo || 0) * (1 - Math.min(1, dt * 0.4));
    e.leap = Math.max(0, (e.leap || 0) - dt);
    if (e.leap && Math.random() < dt * 30) FX.puff(e.pos.clone().setY(e.pos.y + 1), 0xff5030, 2.6, 0.25);
    return { side: e.off + Math.sin(t * (1.6 + e.side)) * agile * 3, up: Math.sin(e.leap / 0.55 * Math.PI) * 3.5 };
  }
  function headShot(e, n) {
    const t = G.Game.state.t, skill = G.bossSkill(G.Game.state.level);
    if (e.stun > 0 || t < (e.stunAfter || 0)) return;
    e.headHits = (e.headHits || 0) + n;
    if (e.headHits < e.max * 0.09) return;
    e.headHits = 0; e.stun = skill.stun; e.stunAfter = t + skill.stun + skill.guard;
    e.move = null; e.roll = 0; e.hop = 0; e.swing = e.atk = 0; e.special = Math.max(e.special || 0, 4);
    for (const o of FX.shots.filter(o => o.boss)) FX.popShot(o);
    fanT = Math.max(fanT, skill.stun + 1.5); e.cool = Math.max(e.cool, 1);
    UI.banner('STUNNED!', '', 900); Snd.play('boss_roar'); FX.shake(0.4);
  }
  function reel(e, dt) {
    const t = G.Game.state.t, push = 2 + e.stun * 2.5;
    shield(e, dt); e.leap = 0; e.hop = 0;
    e.stun -= dt;
    if (mode === 'fly') {
      e.gap += push * dt;
      const here = frame(), back = here.dir;
      e.pos.copy(here.pos).addScaledVector(back, -e.gap).addScaledVector(V(-back.z, 0, back.x).normalize(), e.side * 6 + Math.sin(t * 7) * 1.2);
    } else {
      e.s += (speed - push) * dt; e.lat += Math.sin(t * 7) * dt * 4; place(e);
    }
    e.phase += dt * 3;
    e.yaw = Math.atan2(camera.position.x - e.pos.x, camera.position.z - e.pos.z) + Math.sin(t * 9) * 0.6;
    for (let i = 0; i < 3; i++) if (Math.random() < dt * 9) {
      const a = t * 5 + i * 2.1;
      FX.puff(tmp.set(e.pos.x + Math.cos(a) * 1.8, e.pos.y + e.d.scale * 2.55, e.pos.z + Math.sin(a) * 1.8).clone(), 0xffe040, 0.9, 0.3);
    }
  }
  function swing(e, dt, strike) {
    e.swing += dt / 1.1; e.atk = e.swing;
    if (e.swing > 0.62 && !e.struck) { e.struck = true; strike(); }
    if (e.swing >= 1) { e.swing = e.atk = 0; e.cool = rand(1.6, 2.8); }
  }
  // a barricade, a raider jeep or (with Santa along) any elf on the road keeps you where you are
  const roadHeld = () => blocks.length > 0 || (!tut && (jeeps.length > 0 || (mode === 'chase' && enemies.length > 0)));
  function endStep() {
    for (const b of blocks) scene.remove(b.m); blocks.length = 0;
    const was = step.type;
    index++; step = null; pause = 2;
    G.Game.addScore(500);
    UI.banner(index >= steps.length ? 'ALL CLEAR!' : was === 'front' ? 'PATH CLEAR!' : 'WAVE CLEARED!', '', 1500);
    Snd.play('wave_clear');
  }
  // first stretch ahead where the road is straight enough to see and shoot along
  function straightSpot() {
    const h = d => Track.at(d).h;
    let best = s + 46, bestBend = 1e9;
    for (let d = s + 46; d < s + 150; d += 4) {
      let bend = 0;
      for (let x = d - 24; x <= d; x += 4) bend = Math.max(bend, Math.abs(h(x) - h(d - 19)));
      if (bend < bestBend) { bestBend = bend; best = d; }
      if (bend < 0.25) break;
    }
    return Math.max(s + 30, Math.min(best, Track.marks.city - 95));
  }

  function buildBarricade(at, tutorial) {
    const hp = tutorial ? 150 : Math.round(230 * G.Game.hard().hp);
    for (let i = -2; i <= 2; i++) {
      const p = Track.at(at, i * 2.5), m = M.barricade();
      m.position.copy(p.pos); m.rotation.y = -p.h; scene.add(m);
      blocks.push({ m, hp, max: hp, pos: p.pos.clone() });
    }
    if (tutorial) return;
    for (const lat of [-3, 3]) addJeep(at + 7, lat, true);
    for (let i = 0; i < 14; i++) spawn('elf', at + rand(1.6, 4.5), rand(-6, 6), 0);
  }

  // ---------- enemies ----------
  function pickType() {
    const r = Math.random(), L = G.Game.state.level, mix = G.Game.region().mix || {};
    const brute = (0.012 + L * 0.004) * (mix.brute || 1), snow = 0.05 * (mix.snowman || 1), run = 0.14 * (mix.runner || 1);
    return r < brute ? 'brute' : r < brute + snow ? 'snowman' : r < brute + snow + run ? 'runner' : 'elf';
  }
  function place(e) { const p = Track.at(e.s, e.lat); e.pos.copy(p.pos); }
  function spawn(type, at, lat, closing) {
    const d = G.ENEMIES[type], level = G.Game.state.level;
    const hp = type === 'grimdall' ? G.Game.bossHp() : d.hp * G.Game.hard().hp;
    const e = { type, d, s: at, lat, closing, hp, max: hp, phase: rand(0, 6), yaw: 0, pos: V() };
    if (!tut && level >= 5 && (type === 'elf' || type === 'runner' || type === 'brute') && Math.random() < 0.004 + level * 0.0025) {       // a mega one
      e.big = 1.55; e.hp = e.max = hp * 4; e.d = Object.assign({}, d, { scale: d.scale * 1.55, points: d.points * 3 });
    }
    place(e); enemies.push(e);
    return e;
  }
  function addJeep(at, lat, blocker) {
    const m = M.raider(), hp = Math.round(170 * G.Game.hard().hp);
    scene.add(m);
    const j = { m, s: at, lat, blocker, hp, max: hp, pos: V(), gap: rand(12, 28), cool: rand(1.5, 3.5), burst: 0, phase: rand(0, 6), riders: [-0.6, 0.6].map(x => ({ type: 'elf', x, pos: V(), yaw: 0, phase: rand(0, 6) })) };
    jeeps.push(j);
    placeJeep(j);
  }
  function placeJeep(j) {
    const p = Track.at(j.s, j.lat);
    j.pos.copy(p.pos);
    j.m.position.copy(p.pos);
    const to = tmp.copy(car.position).sub(p.pos);
    j.m.rotation.set(0, Math.atan2(to.x, to.z), 0);
    for (const r of j.riders) {
      r.pos.set(r.x, 1.1, -0.9).applyQuaternion(j.m.quaternion).add(j.pos);
      r.yaw = j.m.rotation.y;
    }
  }
  function addUfo() {
    const m = M.ufo(), hp = Math.round(122 * G.Game.hard().hp);
    scene.add(m);
    ufos.push({ m, hp, max: hp, pos: V(), gap: 90, goal: rand(20, 40), lat: rand(-16, 16), up: rand(-3, 9), cool: rand(2, 4), phase: rand(0, 6) });
    return ufos[ufos.length - 1];
  }
  // One saucer in each wave is the gold leader. Bring it down and the whole squad short-circuits with it.
  function makeLeader() {
    const u = addUfo();
    u.leader = true; u.goal = 24; u.lat = rand(-7, 7); u.up = rand(0, 4);
    u.hp = u.max = Math.round(u.max * (G.Game.state.level < 3 ? 1.6 : 2.1));
    u.fan = 3;
    u.m.scale.setScalar(1.6);
    W.glow(0xffd24a, 9, u.m, 0, 0.2, 0);
    W.mesh('sphere', 0xffc93c, 0.5, 0.45, 0.5, 0, 1.2, 0, u.m, { emissive: 0xffa800 });      // its golden beacon
    return u;
  }
  function chain(from) {
    FX.explosion(from.pos, 2); FX.shake(0.8); Snd.play('boss_down');
    UI.banner('CHAIN REACTION!', 'The whole squad is down', 1800);
    FX.shots.slice().forEach(o => FX.popShot(o));
    for (const u of ufos.slice()) { FX.tracer(from.pos.clone(), u.pos.clone(), 0xffe27a, 0.35, 0.3); damage(u, 1e9); }
    for (const e of enemies.slice()) if (e.type === 'grimdall') damage(e, e.max * 0.3, null, true);
  }

  // ---------- hurting things ----------
  function damage(target, amount, push, bomb) {
    if (target.hp <= 0) return;
    if (amount < 1e8 && target.m && shielded(target)) {
      if (G.Game.state.t - deflected > 0.9) { deflected = G.Game.state.t; const [x, y] = G.Game.screenPos(target.pos); UI.popup('TOO CLOSE! SHIELDED', x, y, '#8fe8ff'); }
      return;
    }
    if (!bomb && feature() === 'armor' && (target.type === 'brute' || target.type === 'snowman')) amount *= 0.35;
    target.hp -= amount;
    if (target.hp > 0) return;
    let i = enemies.indexOf(target);
    if (i >= 0) {
      enemies.splice(i, 1);
      const at = target.pos.clone();
      return G.Game.death(target, at, push || target.push || at.clone().sub(camera.position).setY(0).normalize().multiplyScalar(rand(6, 11)).setY(rand(4, 9)));
    }
    const list = jeeps.includes(target) ? jeeps : ufos.includes(target) ? ufos : null;
    if (!list) return;
    list.splice(list.indexOf(target), 1); scene.remove(target.m);
    G.Quests.add(list === jeeps ? 'jeeps' : 'ufos');
    FX.explosion(target.pos, 1.2); Snd.play('explosion'); G.Game.reward(4);
    for (let k = 0; k < 2; k++) FX.ragdoll(list === ufos ? 'runner' : 'elf', target.pos, V(rand(-7, 7), rand(8, 13), rand(-7, 7)));      // gingerbread pilots fall out of saucers
    G.Game.addScore(1000, target.pos.clone().setY(target.pos.y + 3), list === jeeps ? 'WRECKED' : 'DOWN');
    G.Game.state.kills++;
    if (target.leader) chain(target);
  }
  // developer auto-kill (the skill lessons still have to be played)
  function zap() {
    if (tut || (step && step.type === 'lesson')) return;
    [...enemies, ...jeeps, ...ufos].forEach(e => damage(e, 1e9));
    blocks.slice().forEach(b => hitBlock(b, 1e9));
  }
  function hitBlock(b, amount) {
    b.hp -= amount;
    const i = blocks.indexOf(b);
    if (b.hp > 0 || i < 0) return;
    blocks.splice(i, 1); scene.remove(b.m);
    FX.explosion(b.pos, 0.6); FX.burst(tmp.copy(b.pos).setY(b.pos.y + 1), 0x8a5a2c, 22, 11, 0.45); Snd.play('barricade_break');
    G.Game.addScore(300, b.pos.clone().setY(b.pos.y + 2), 'SMASH');
  }
  // most hits land on your jeep; while the sledge is with you, some find Santa
  function gotHit(amount = 2.5, who) {
    if (mode === 'fly') amount *= G.Game.state.level <= 2 ? 1.15 : 0.95;
    G.Game.hurt(who || (santa().visible && Math.random() < 0.3 ? 'santa' : 'player'), amount);
    if (++hitsTaken % 6 === 0) remind();
  }
  function remind() {
    if (step && step.type !== 'invade' && step.type !== 'lesson' && G.Game.state.bombs > 0 && G.Game.state.t - lastToast > 12) { lastToast = G.Game.state.t; UI.toast(!In.state.fallback ? '✊ CLOSE YOUR FIST to throw a bomb!' : G.Touch.on ? 'Tap 💣 to throw a bomb!' : 'Press SPACE to throw a bomb!'); }
  }

  // ---------- thrown attacks: shoot them out of the air ----------
  let lobT = 2, fanT = 3;
  const onJeep = () => tmpCar.copy(car.position).setY(car.position.y + 2.4);
  const tmpSanta = V(), onSanta = () => tmpSanta.copy(santa().position).setY(santa().position.y + 1.4);
  const tmpCar = V(), tmpRock = V();
  function lob(e, kind, dmg, time, hp) {
    const from = e.pos.clone().setY(e.pos.y + (e.d ? e.d.scale * 1.6 : 2.3));
    if (FX.throwAt(kind, from, onJeep, time, dmg, 1.4, hp)) Snd.play(kind === 'fire' ? 'boss_attack' : 'jump');
  }
  function updateAttacks(dt) {
    FX.updateShots(dt, o => { FX.shake(0.25); G.Game.state.inv = G.Game.state.sinv = 0; gotHit(o.dmg, o.who); });
    if (tut || mode === 'rush' || settle > 0 || !step) return;
    const level = G.Game.state.level;
    // one thrower at a time, more often on later maps
    if ((lobT -= dt) <= 0) {
      lobT = level >= 10 ? 0.45 : mode === 'fly' ? Math.max(1.3, 2.4 - level * 0.12) : Math.max(0.95, 1.9 - level * 0.12);
      const able = enemies.filter(e => e.type !== 'grimdall' && e.pos.distanceTo(car.position) > 12 && e.pos.distanceTo(car.position) < 60);
      if (able.length) {
        const e = able[Math.floor(rand(0, able.length))];
        if (e.type === 'brute') {
          const o = FX.throwAt('rock', e.pos.clone().setY(e.pos.y + 0.7), () => tmpRock.copy(car.position).setY(car.position.y + 0.8), 2.4, 8, 0, 12);
          if (o) { o.trail = true; e.atk = 0; FX.shake(0.25); Snd.play('explosion', 0.4); }
        } else if (e.type === 'snowman') lob(e, 'snow', 9, 2.1, 8); else lob(e, 'ice', 5, 1.8, 4);
      }
      for (const j of jeeps) if (j.blocker && Math.random() < 0.35) lob(j, 'fire', 8, 2.2, 8);
      const flyers = ufos.filter(u => !u.invader);
      if (flyers.length && Math.random() < 0.7) lob(flyers[Math.floor(rand(0, flyers.length))], 'fire', 7, 2.3, 8);
    }
    // Grimdall's fire: a single ball on the first map, fans of them afterwards, faster when he is badly hurt
    if ((fanT -= dt) <= 0) {
      const all = enemies.filter(e => e.type === 'grimdall' && !(e.stun > 0));
      if (!all.length) { fanT = 1.5; return; }
      const rage = all[0].hp < all[0].max * 0.5 ? 0.6 : 1;
      fanT = (level < 2 ? 4.5 : 3) * rage * (mode === 'fly' && level <= 3 ? 1.5 : 1);
      for (const e of all) for (let i = 0, n = level >= 10 ? 5 : level < 2 ? 1 : Math.min(3, 2 + Math.floor(level / 5)); i < n; i++) {
        const from = e.pos.clone().add(V((i - (n - 1) / 2) * 2.2, 5 + Math.sin(i * 2) * 0.8, 0));
        const o = FX.throwAt('fire', from, onJeep, 2 + i * 0.22, 8, 2, 8); if (o) o.boss = true;
      }
    }
  }

  // ---------- enemy behaviour ----------
  function updateEnemies(dt) {
    const t = G.Game.state.t;
    for (let i = enemies.length - 1; i >= 0; i--) {
      const e = enemies[i];
      if (e.type === 'grimdall' && mode !== 'city') { updateBoss(e, dt); continue; }
      if (e.stun > 0) { reel(e, dt); continue; }
      if (e.type === 'grimdall') {
        shield(e, dt);
        const f = footwork(e, dt);
        e.lat += (f.side - (e.lastSide || 0)); e.lastSide = f.side; e.lift = f.up;
      }
      if (e.kx || e.kz) {
        const h = Track.at(e.s).h, k = Math.min(1, dt * 7);
        e.s += (e.kx * Math.sin(h) - e.kz * Math.cos(h)) * dt; e.lat += (e.kx * Math.cos(h) + e.kz * Math.sin(h)) * dt;
        e.kx *= 1 - k; e.kz *= 1 - k;
      }
      if (e.jink) { e.lat += e.jink * dt; e.jink *= 1 - Math.min(1, dt * 3); if (Math.abs(e.jink) < 0.3) e.jink = 0; }
      if (!e.closing) {                                   // guards behind the barricade
        if (e.s - s < 4.5 && !blocks.length) { damage(e, 1e9, V(rand(-4, 4), rand(8, 12), rand(-4, 4))); continue; }
      } else {
        e.s += (mode === 'city' ? e.closing : Math.max(e.closing, speed + 4)) * dt;
        e.lat += Math.sin(t * 2.6 + (e.seed || (e.seed = rand(0, 6)))) * dt * (e.type === 'brute' ? 0.8 : 1.3 + G.Game.state.level * 0.14);      // weaving
        const gap = s - e.s;
        if (gap < 20 && Math.abs(e.lat) > 6.5) e.lat -= (e.lat - Math.sign(e.lat) * 6.5) * dt * 0.8;   // the gate is narrower than the road
        e.lat = Math.max(-11, Math.min(11, e.lat));
        e.phase += dt * e.closing * 2.6;
        if (gap < 3.8) {
          place(e); enemies.splice(i, 1);
          if (mode === 'city') { G.Game.breach(e); return; }          // one inside = defeat
          gotHit(e.type === 'brute' ? 14 : e.type === 'runner' ? 4 : 6); FX.puff(e.pos.clone().setY(e.pos.y + 1), 0xff2030, 2, 0.2); continue;
        }
      }
      if (e.type === 'grimdall') e.s -= bossMove(e, dt, s - e.s);      // at the city gate
      place(e); if (e.hop) e.pos.y += e.hop;
      if (e.lift) e.pos.y += e.lift;
      e.yaw = Math.atan2(camera.position.x - e.pos.x, camera.position.z - e.pos.z);
    }
  }
  function updateJeeps(dt) {
    const t = G.Game.state.t;
    for (const j of jeeps) {
      if (!j.blocker) {
        const gap = s - j.s, want = gap > j.gap + 1 ? speed + Math.min(26, (gap - j.gap) * 0.7) : speed + (gap - j.gap) * 1.5;
        j.s += want * dt;
        j.lat += Math.sin(t * 0.8 + j.phase) * dt * 2.2;
        j.lat = Math.max(-4.6, Math.min(4.6, j.lat));
      }
      if (!j.blocker) for (const o of jeeps) if (o !== j && Math.abs(o.s - j.s) < 5.5 && Math.abs(o.lat - j.lat) < 3) {
        const side = Math.sign(j.lat - o.lat) || 1;
        j.lat = Math.max(-4.8, Math.min(4.8, j.lat + side * dt * 4)); j.s -= dt * 2;
      }
      placeJeep(j);
      if (!j.blocker && Math.random() < dt * 14) FX.puff(V(j.pos.x + rand(-1, 1), j.pos.y + 0.3, j.pos.z + rand(-1, 1)), W.theme.flake, rand(1, 2), 0.4);
      for (const r of j.riders) r.phase += dt * 2;
      if (j.pos.distanceTo(car.position) > 55 || settle > 0 || tut) continue;
      if ((j.cool -= dt) <= 0) {
        if (j.burst <= 0) j.burst = 4;
        j.cool = --j.burst > 0 ? 0.11 : rand(1.6, 3.2);
        const from = tmp.set(0, 2.3, 1.9).applyQuaternion(j.m.quaternion).add(j.pos).clone();
        const hit = Math.random() < (G.Game.state.level >= 10 ? 0.75 : 0.4);
        const to = car.position.clone().add(V(rand(-1, 1) * (hit ? 0.4 : 3), rand(1, 2.4), rand(-1, 1) * (hit ? 0.4 : 3)));
        FX.tracer(from, to, 0xff4030, 0.07, 0.09); FX.puff(from, 0xff5020, 0.9, 0.08);
        Snd.play('enemy_gun');
        if (hit) gotHit(1.3);
      }
    }
  }
  const TOO_CLOSE = 15;
  const shielded = u => mode !== 'fly' && u.gap < TOO_CLOSE && ufos.includes(u);
  function updateUfos(dt) {
    const t = G.Game.state.t, here = frame(), back = here.dir, right = V(-back.z, 0, back.x).normalize();
    for (const u of ufos) {
      let goal = u.goal;
      if (mode !== 'fly' && !(step && step.type === 'lesson') && !tut) {
        u.swoop = (u.swoop == null ? rand(4, 8) : u.swoop) - dt;
        if (u.swoop < 0) {                       // dive at the jeep, strafing
          goal = 9; u.lat *= 1 - Math.min(1, dt);
          if ((u.strafe = (u.strafe || 0) - dt) <= 0 && u.gap < TOO_CLOSE) {
            u.strafe = 0.9;
            FX.tracer(u.pos.clone(), car.position.clone().add(V(rand(-1, 1), 2, rand(-1, 1))), 0x50ff90, 0.25, 0.16); Snd.play('laser'); gotHit(G.Game.state.level < 3 ? 1 : 1.3, 'player');
          }
          if (u.swoop < -3.6) u.swoop = rand(6, 10);
        }
      }
      u.gap += (goal - u.gap) * Math.min(1, dt * (goal < u.goal ? 1.5 : 0.9));
      if (u.gap < TOO_CLOSE && mode !== 'fly' && Math.random() < dt * 22) FX.puff(V(u.pos.x + rand(-2.5, 2.5), u.pos.y + rand(-1, 1.5), u.pos.z + rand(-2.5, 2.5)), 0x4fc8ff, 0.8, 0.2);
      const across = u.lat + Math.sin(t * 0.9 + u.phase) * 6;       // over the city they keep to the street, clear of the houses
      u.pos.copy(here.pos).addScaledVector(back, u.invader ? u.gap : -u.gap).addScaledVector(right, u.invader ? Math.max(-6.5, Math.min(6.5, across * 0.6)) : across);
      u.pos.y += Math.max(u.invader ? 4.5 : -99, u.up + Math.sin(t * 2 + u.phase) * 1.6);
      u.m.position.copy(u.pos);
      u.m.rotation.set(0, Math.atan2(camera.position.x - u.pos.x, camera.position.z - u.pos.z) + Math.sin(t * 1.3 + u.phase) * 0.35, Math.sin(t * 2.1 + u.phase) * 0.12, 'YXZ');
      if (u.invader) {                       // over the city: slow fireballs, mostly at Santa, all of them shootable
        if ((u.cool -= dt) <= 0 && u.gap < 45 && !tut) {
          u.cool = rand(3, 5);
          const atSanta = Math.random() < 0.65, o = FX.throwAt('fire', u.pos.clone(), atSanta ? onSanta : onJeep, 2.8, 3, 1.5, 6);
          if (o) { o.who = atSanta ? 'santa' : 'player'; Snd.play('laser'); }
        }
        continue;
      }
      if (step && step.type === 'lesson') continue;
      // the leader also fires a spread of fireballs, which can be shot down
      if (u.leader && (u.fan -= dt) <= 0 && u.gap < 45 && settle <= 0) {
        u.fan = G.Game.state.level < 3 ? 6 : 4.2;
        for (let i = 0, n = G.Game.state.level < 3 ? 2 : 3; i < n; i++) FX.throwAt('fire', u.pos.clone().add(V((i - (n - 1) / 2) * 3, -1, 0)), onJeep, 2.4 + i * 0.3, 5, 2, 7);
        Snd.play('boss_attack');
      }
      if ((u.cool -= dt) <= 0 && u.gap < 60) {
        // left alone for long they lose patience and fire much faster
        u.age = (u.age || 0) + 3; u.cool = rand(2, 4) * (u.age > 45 ? 0.6 : 1);
        const hit = Math.random() < 0.6;
        const to = car.position.clone().add(V(rand(-1, 1) * (hit ? 0.3 : 4), rand(1, 2.6), rand(-1, 1) * (hit ? 0.3 : 4)));
        FX.tracer(u.pos.clone(), to, 0x50ff90, 0.16, 0.14); FX.puff(u.pos, 0x40ff80, 2, 0.12);
        Snd.play('laser');
        if (hit) gotHit(2.5);
      }
    }
  }

  // ---------- what makes each map special ----------
  function popProp(o) {
    const list = o.prop === 'lantern' ? lanterns : pinatas, i = list.indexOf(o);
    if (i < 0) return;
    list.splice(i, 1); scene.remove(o.m);
    const p = o.pos.clone();
    if (o.prop === 'lantern') {
      FX.explosion(p, 1.3); Snd.play('explosion');
      for (const group of [enemies, jeeps, ufos]) for (let j = group.length - 1; j >= 0; j--) {
        const e = group[j];
        if (e && Math.hypot(e.pos.x - p.x, e.pos.z - p.z) < 12) damage(e, 150, null, true);
      }
    } else {
      const g = G.Game.state;
      g.bombs = Math.min(C.bombCap, g.bombs + 2); g.player = Math.min(C.maxHp, g.player + 30); g.santa = Math.min(C.maxHp, g.santa + 30);
      for (const c of [0xff4a80, 0xffd030, 0x40e0ff, 0x60ff70]) FX.burst(p, c, 16, 11, 0.3);
      Snd.play('build'); UI.toast('🎉 PINATA! Bombs and health');
    }
  }
  function addProp(kind) {
    const m = new T.Group();
    if (kind === 'lantern') {
      W.mesh('sphere', 0xff3a20, 0.75, 0.9, 0.75, 0, 0, 0, m, { emissive: 0xff2a08 });
      W.mesh('cyl', 0xffc93c, 0.4, 0.2, 0.4, 0, 0.95, 0, m); W.mesh('cyl', 0xffc93c, 0.4, 0.2, 0.4, 0, -0.95, 0, m);
      W.glow(0xff6a20, 4, m);
    } else {
      const cols = [0xff4a80, 0xffd030, 0x40e0ff, 0x60ff70];
      W.mesh('box', cols[0], 1.5, 0.8, 0.7, 0, 0, 0, m); W.mesh('box', cols[1], 0.5, 1.1, 0.5, 0.8, 0.7, 0, m);
      for (const x of [-0.55, 0.55]) W.mesh('box', cols[2], 0.28, 0.8, 0.28, x, -0.7, 0, m);
      W.mesh('cone', cols[3], 0.18, 0.5, 0.18, 0.8, 1.5, 0, m); W.glow(0xffffff, 3, m);
    }
    scene.add(m);
    const o = { prop: kind, m, pos: V(), hp: 1, s: s - rand(18, 34), lat: rand(-4.5, 4.5), t: 0 };
    (kind === 'lantern' ? lanterns : pinatas).push(o);
  }
  function updateFeature(dt) {
    const f = feature(), t = G.Game.state.t, type = step && step.type;
    const fighting = !tut && settle <= 0 && (type === 'rear' || type === 'swarm' || type === 'ufo');
    extraT -= dt;
    if (f !== 'blizzard' && fighting && extraT <= 0) {
      if (f === 'lanterns' && mode !== 'fly') { extraT = 3.5; addProp('lantern'); }
      else if (f === 'pinata') { extraT = 9; addProp('pinata'); }
      else if (f === 'stampede' && mode !== 'fly') {
        extraT = 10; UI.banner('STAMPEDE!', '', 1200); Snd.play('wave_start');
        const d = G.ENEMIES.runner;
        for (let i = 0; i < 12; i++) spawn('runner', s - rand(42, 52), rand(-5, 5), mode === 'city' ? d.speed * C.citySpeed * 1.4 : speed + 6);
      } else if (f === 'lightning') {
        const targets = enemies.concat(jeeps, ufos);
        extraT = 2.6;
        if (targets.length) {
          const e = targets[Math.floor(rand(0, targets.length))], p = e.pos.clone();
          FX.tracer(p.clone().add(V(rand(-6, 6), 40, rand(-6, 6))), p, 0xbfe0ff, 0.5, 0.18); FX.puff(p.clone().setY(p.y + 1), 0xcfe8ff, 9, 0.2); FX.shake(0.25); Snd.play('explosion', 0.5);
          damage(e, e.type === 'grimdall' ? 90 : 220, null, true);
          for (const n of enemies.slice()) if (n !== e && n.pos.distanceTo(p) < 5) damage(n, 80, null, true);
        }
      }
    }
    for (const list of [lanterns, pinatas]) for (let i = list.length - 1; i >= 0; i--) {
      const o = list[i]; o.t += dt;
      if (mode === 'city') o.pos.copy(Track.at(o.s, o.lat).pos);
      else {
        const here = frame(), back = here.dir;
        const gap = Math.max(14, Math.min(34, s - o.s));
        o.pos.copy(here.pos).addScaledVector(back, -gap);
        o.pos.x += o.lat * -back.z; o.pos.z += o.lat * back.x;
      }
      o.pos.y += (o.prop === 'lantern' ? 2.2 : 3.6) + Math.sin(t * 2 + o.lat) * 0.3;
      o.m.position.copy(o.pos); o.m.rotation.y = t + o.lat;
      if (o.t > 11) { scene.remove(o.m); list.splice(i, 1); }
    }
  }

  // ---------- gun and bombs ----------
  const roll = base => base * rand(1 - C.damageSpread, 1 + C.damageSpread);
  let numberT = 0, numberSum = 0;
  const mid = (o, out) => out.copy(o.pos).setY(o.pos.y + (o.prop || o.shot ? 0 : o.type ? o.d.scale * 1.1 : o.m && jeeps.includes(o) ? 1.5 : ufos.includes(o) ? 0 : 1.1));

  function knock(e) {
    if (!e.d || e.type === 'grimdall') return;
    const a = Math.atan2(e.pos.x - camera.position.x, e.pos.z - camera.position.z) + rand(-0.25, 0.25);
    const heavy = e.type === 'brute' || e.big ? 0.3 : 1;
    e.push = V(Math.sin(a) * 11, rand(4, 7), Math.cos(a) * 11);
    e.kx = Math.sin(a) * 7 * heavy; e.kz = Math.cos(a) * 7 * heavy;
    // the nimble ones jink aside
    if (G.Game.state.t > (e.jinkAfter || 0) && Math.random() < 0.06 + G.Game.state.level * 0.015) { e.jinkAfter = G.Game.state.t + 2.2; e.jink = (Math.random() < 0.5 ? -1 : 1) * (heavy < 1 ? 3 : 6.5); }
  }
  // every bullet is a small explosion: full damage to the target, part of it to whatever is close
  const swat = o => { FX.popShot(o); G.Game.reward(2, o.pos); G.Game.chargeBomb(0.05); };
  function shoot(point, target, head) {
    const main = roll(C.gunDamage), r = C.splashRadius;
    const isBlock = target && blocks.includes(target);
    for (const list of [enemies, jeeps, ufos]) for (let i = list.length - 1; i >= 0; i--) {
      const e = list[i];
      if (!e || e === target) continue;
      const dx = e.pos.x - point.x, dz = e.pos.z - point.z, d2 = dx * dx + dz * dz;
      if (d2 < r * r && Math.abs(e.pos.y - point.y) < 4) damage(e, roll(C.gunDamage) * C.splashShare * (1 - Math.sqrt(d2) / r * 0.4));
    }
    for (const o of FX.shots.slice()) if (o !== target && o.pos.distanceTo(point) < r && (o.hp -= main * 0.5) <= 0) swat(o);
    FX.puff(point, 0xff8a20, rand(1.1, 1.8), 0.13);
    if (Math.random() < 0.5) FX.burst(point, 0xffd36b, 2, 6, 0.09);
    if (!target) return;
    numberSum += main;
    if (numberT <= 0) { numberT = 0.14; G.Game.number(Math.round(numberSum), point); numberSum = 0; }
    Snd.play('hit');
    if (target.shot) { if (target.hp > 0 && (target.hp -= main) <= 0) swat(target); return; }
    if (target.prop) return popProp(target);
    if (isBlock) { if (!(tut)) hitBlock(target, main); }   // while learning, only bombs break it
    else {
      if (head && guarded(target)) {              // bounces off: go for the body until the shield fades
        FX.burst(point, 0x8fe8ff, 4, 6, 0.12);
        if (G.Game.state.t - deflected > 0.9) { deflected = G.Game.state.t; const [x, y] = G.Game.screenPos(point); UI.popup('HEAD GUARDED', x, y - 30, '#8fe8ff'); }
        return;
      }
      if (target.type === 'grimdall') bleed(point, target);
      if (head) { headShot(target, main * 2.2); damage(target, main * 2.2); }
      else { sidestep(target, main); knock(target); damage(target, main); }
    }
  }

  const alive = o => o && (o.shot ? FX.shots.includes(o) && o.hp > 0 : o.prop ? lanterns.includes(o) || pinatas.includes(o) : blocks.includes(o) ? true : o.hp > 0 && (enemies.includes(o) || jeeps.includes(o) || ufos.includes(o)));
  // a bomb thrown at something follows it and cannot miss
  function tossBomb(point, ref) {
    const g = G.Game.state;
    if (g.bombs <= 0) { UI.popup('BOMB NOT READY', innerWidth / 2, innerHeight * 0.7, '#bfe6ff'); return; }
    g.bombs--; lastBomb = g.t; G.Quests.add('bombs');
    const m = new T.Group();
    W.mesh('sphere', 0x181a22, 0.4, 0.4, 0.4, 0, 0, 0, m); W.glow(0xff7722, 2, m);
    m.position.copy(camera.position); scene.add(m);
    const bomb = { m, to: point, ref, off: camera.position.clone().sub(car.position), t: 0 };
    bombs.push(bomb);
    // Grimdall sees it coming (not while stunned, and he needs a breather between leaps)
    const skill = G.bossSkill(g.level);
    for (const e of enemies) {
      if (e.type !== 'grimdall' || e.stun > 0 || e.move || g.t < (e.dodgeAfter || 0) || (ref !== e && e.pos.distanceTo(point) > 8)) continue;
      if (Math.random() >= skill.dodge) continue;
      e.dodgeAfter = g.t + 9 - g.level * 0.6;
      if (bomb.ref === e) { bomb.ref = null; bomb.to = mid(e, V()).clone(); }
      (bomb.missed || (bomb.missed = [])).push(e);
      evade(e, 7);
      const [x, y] = G.Game.screenPos(mid(e, V())); UI.popup('DODGED!', x, y - 40, '#ffb060'); Snd.play('boss_attack');
    }
    Snd.play('bomb_throw');
  }
  function updateBombs(dt) {
    for (let i = bombs.length - 1; i >= 0; i--) {
      const b = bombs[i]; b.t += dt / 0.6;
      if (alive(b.ref)) mid(b.ref, b.to);
      const k = Math.min(1, b.t), from = tmp.copy(car.position).add(b.off);
      b.m.position.lerpVectors(from, b.to, k).y += Math.sin(k * Math.PI) * (mode === 'fly' ? 2 : 4);
      FX.puff(b.m.position, 0xff6a10, 0.6, 0.1);
      if (b.t < 1) continue;
      const p = b.to, hit = alive(b.ref) ? b.ref : null;
      scene.remove(b.m); bombs.splice(i, 1);
      FX.explosion(p, 1.6); Snd.play('explosion'); G.Game.state.hitStop = 0.08;
      FX.shots.slice().forEach(o => { if (o.pos.distanceTo(p) < 6) swat(o); });
      if (hit && hit.shot) swat(hit);
      else if (hit && hit.prop) popProp(hit);
      else if (hit && !blocks.includes(hit)) { if (hit.type === 'grimdall') bleed(mid(hit, V()), hit); damage(hit, roll(260), null, true); }
      for (const list of [enemies, jeeps, ufos]) for (let j = list.length - 1; j >= 0; j--) {
        const e = list[j];
        if (e && e !== hit && mid(e, tmpCar).distanceTo(p) < 7.5 && !(b.missed && b.missed.includes(e))) damage(e, roll(190), e.pos.clone().sub(p).setY(0).normalize().multiplyScalar(11).setY(12), true);
      }
      blocks.slice().forEach(k => { if (k.pos.distanceTo(p) < 8) hitBlock(k, 100); });
      if (tut && tut.step) tut.bombs++;
    }
  }
  // no lock: take whatever is nearest to where you are looking
  function nearSight() {
    let best = null, score = 0.3;
    for (const list of [enemies, jeeps, ufos, blocks, FX.shots]) for (const o of list) {
      const p = mid(o, V()).project(camera);
      if (p.z > 1 || Math.abs(p.x) > 1.05 || Math.abs(p.y) > 1.05 || mid(o, V()).distanceTo(camera.position) > G.Game.sight) continue;
      const d = Math.hypot(p.x - ndc.x, (p.y - ndc.y) / camera.aspect);
      if (d < score) { score = d; best = o; }
    }
    return best;
  }

  function aimAndFire(dt) {
    const st = In.state;
    ndc.set(st.x * 0.45, st.y * 0.55);
    camera.updateMatrixWorld();
    ray.setFromCamera(ndc, camera);
    const ready = Math.abs(phiGoal - phi) < 0.35 && settle <= 0;
    const canFire = ready && !(tut && tut.step > 0);

    // in a storm the gun never stops, and nothing is aimed for you: only what your sights are truly on gets hit
    const blind = G.Game.blind;
    let lock = null, best = blind ? 1e9 : C.aimAssist;
    const consider = (target, radius, at, head) => {
      if (at) proj.copy(at); else mid(target, proj);
      const point = proj.clone();
      const onTarget = ray.ray.distanceSqToPoint(point) < radius * radius * 0.36;
      if (blind && !onTarget) return;
      proj.project(camera);
      if (proj.z > 1) return;
      const d = Math.hypot((proj.x - ndc.x) * camera.aspect, proj.y - ndc.y) / camera.aspect;
      const score = onTarget ? d * 0.5 : d;
      if (score < best) { best = score; lock = { target, point, head }; }
    };
    if (ready) {
      for (const e of enemies) if (Math.abs(e.pos.x - camera.position.x) + Math.abs(e.pos.z - camera.position.z) < 100) {
        consider(e, e.d.scale * 0.9);
        if (e.type === 'grimdall') consider(e, 2.3, V(e.pos.x, e.pos.y + e.d.scale * 2.05, e.pos.z), true);
      }
      for (const j of jeeps) consider(j, 1.8);
      for (const u of ufos) consider(u, u.leader ? 3.6 : 2.4);
      for (const b of blocks) consider(b, 1.4);
      for (const o of lanterns.concat(pinatas)) consider(o, 1.2);
      for (const o of FX.shots) consider(o, 1.3);
    }
    const aim = lock ? lock.point : ray.ray.at(40, V());
    UI.reticle(ready, ndc.x, ndc.y, !!lock);
    const local = camera.worldToLocal(aim.clone()).sub(gun.position).normalize();
    gun.quaternion.slerp(new T.Quaternion().setFromUnitVectors(V(0, 0, -1), local), Math.min(1, dt * 14));
    gun.userData.flash.visible = false;
    kick = Math.max(0, kick - dt * 9);
    // the gun jumps back and up with every burst, and sways with the road
    gun.position.z += (-0.9 + kick * 0.07 - gun.position.z) * Math.min(1, dt * 22);
    gun.position.y = -0.36 + kick * 0.014 + Math.sin(bob) * 0.004 * Math.min(1, speed / 14) + Math.sin(G.Game.state.t * 1.9) * 0.003;
    gun.position.x = Math.sin(bob * 0.5) * 0.004;

    fireT -= dt; numberT -= dt;
    const firing = canFire && (!!lock || blind);
    Snd.loop('gun', firing);
    if (firing) {
      gun.userData.barrel.rotation.z += dt * 30;
      gun.updateMatrixWorld(true);
      for (let n = 0; fireT <= 0 && n < 3; n++) {
        fireT += 1 / (C.fireRate * (G.Game.state.rush > 0 ? 1.6 : 1));
        const j = lock && lock.head ? 0.5 : 1, point = (lock ? lock.point : ray.ray.at(45, V())).clone().add(V(rand(-0.45, 0.45) * j, rand(-0.35, 0.35) * j, rand(-0.45, 0.45) * j));
        FX.tracer(gun.localToWorld(V(0, 0, -1.35)), point, G.Quests.bonus.rainbow ? [0xff4060, 0xffd030, 0x40ff90, 0x50a0ff][Math.floor(rand(0, 4))] : undefined);
        gun.userData.flash.visible = true; gun.userData.flash.material.rotation = rand(0, 6);
        kick = 1;
        FX.shake(0.006);
        shoot(point, lock && lock.target, lock && lock.head);
      }
    } else fireT = Math.max(0, fireT);
    const santaDown = step && step.type === 'invade';
    if (santaDown && In.take('bomb')) UI.toast('🎅 Santa is in the city. You can’t bomb now!', 2200);
    if (ready && !santaDown && In.take('bomb')) {
      let point = lock && ray.ray.distanceSqToPoint(lock.point) < 4 ? lock.point.clone() : null;
      if (!point) {                        // wherever your sights meet the ground
        const floor = Track.at(s).pos.y;
        for (let d = 8; d <= 60; d += 1.5) { point = ray.ray.at(d, V()); if (mode === 'fly' ? d >= 24 : point.y <= Math.max(floor, Track.height(point.x, point.z)) + 0.4) break; }
      }
      if (tut && blocks.length) point = mid(blocks[Math.floor(blocks.length / 2)], V());      // the lesson helps you once
      tossBomb(point, null);
    }
    if (ready && !tut && !santaDown && G.Game.state.bombs > 0 && G.Game.state.t - lastBomb > 18 && (enemies.length + jeeps.length + ufos.length + blocks.length)) { lastBomb = G.Game.state.t; remind(); }
  }

  // ---------- the first lesson ----------
  const CAMERA_LESSON = [
    ['head', 'TURN YOUR HEAD to aim — the gun fires by itself'],
    ['fist', 'Hold your hand up in front of your face, then CLOSE it — bomb the barricade'],
    ['again', 'Loosen your fingers, then CLOSE again']
  ];
  const KEY_LESSON = [['head', 'ARROW KEYS aim — the gun fires by itself'], ['fist', 'Press SPACE to bomb the barricade'], ['again', 'Press SPACE once more']];
  const TOUCH_LESSON = [['head', 'DRAG to aim — the gun fires by itself'], ['fist', 'Tap 💣 to bomb the barricade'], ['again', 'Tap 💣 once more']];
  const lesson = () => !In.state.fallback ? CAMERA_LESSON : G.Touch.on ? TOUCH_LESSON : KEY_LESSON;
  function updateTutorial(dt) {
    const g = G.Game.state, ready = In.state.face || In.state.fallback;
    if (!ready) { UI.gesture('head'); return; }
    if (!tut.started) {
      tut.started = true;
      for (let i = 0; i < 6; i++) spawn('elf', barS - rand(3, 6), (i - 2.5) * 2.2, 0);
    }
    tut.t += dt;
    UI.gesture(lesson()[tut.step][0]);
    const passed = tut.step === 0 ? !enemies.length && tut.t > 1.5 : tut.bombs >= tut.step;
    if (!(In.take('confirm') && tut.t > 0.5) && !passed) return;
    tut.step++; tut.t = 0; Snd.play('wave_clear');
    if (tut.step === 1) { g.bombs = Math.max(g.bombs, 2); enemies.length = 0; }
    else if (tut.step === 2 && blocks.length) { g.bombs = Math.max(g.bombs, 1); }
    else {
      tut = null; UI.gesture(null); blocks.slice().forEach(b => hitBlock(b, 1e6)); enemies.length = 0;
      g.bombs = Math.max(g.bombs, C.bombStart);
    }
  }

  // ---------- frozen lessons: time stops, you try the trick once, time runs again ----------
  const LESSONS = [
    ['SHOOT WHAT THEY THROW', 'Aim at the snowball. Every one you hit heals you.'],
    ['GRIMDALL: AIM FOR HIS HEAD', 'It stuns him. Stunned, he can’t dodge your bombs.'],
    ['GOLD SAUCER = THE LEADER', 'Shoot it and its whole squad falls.']
  ];
  let lessonAt = -1, lessonT = 0, lessonBoss = null, won = 0;
  function nextLesson() {
    lessonAt++; lessonT = 0; won = 0;
    FX.clearShots();
    if (lessonBoss) { const i = enemies.indexOf(lessonBoss); if (i >= 0) enemies.splice(i, 1); FX.puff(lessonBoss.pos.clone().setY(lessonBoss.pos.y + 4), 0xffb040, 7, 0.4); lessonBoss = null; }
    ufos.forEach(u => scene.remove(u.m)); ufos.length = 0;
    if (lessonAt >= LESSONS.length) { UI.freeze(); step = null; index++; pause = 0.3; return; }
    UI.freeze(...LESSONS[lessonAt], `SKILL ${lessonAt + 1} OF ${LESSONS.length}`); Snd.play('bomb_ready');
    phiGoal = Math.PI; speed = 0;
    if (lessonAt === 0) {
      const from = Track.at(s - 15, 1.5).pos.add(V(0, 3.6, 0));
      const o = FX.throwAt('snow', from, onJeep, 6, 0, 1, 12);
      if (o) o.m.scale.setScalar(2.2);
    } else if (lessonAt === 1) {
      lessonBoss = spawn('grimdall', s - 22, 0, 0);
      lessonBoss.hp = lessonBoss.max = 1e5; lessonBoss.side = 0; lessonBoss.gap = 22; lessonBoss.stunAfter = 0; lessonBoss.headHits = 0.09 * 1e5 - 180;
    } else if (lessonAt === 2) {
      for (const [lat, up] of [[0, 4.5], [-8, 7.5], [8, 7.5]]) {
        const u = lat ? addUfo() : makeLeader();
        u.lat = lat; u.up = up; u.goal = u.gap = 24; u.phase = 0; u.cool = 99;
      }
    }
  }
  function updateLesson(dt) {
    lessonT += dt;
    speed = 0;
    if (lessonBoss && lessonBoss.stun > 0) reel(lessonBoss, dt);
    else if (lessonBoss) { lessonBoss.yaw = Math.atan2(camera.position.x - lessonBoss.pos.x, camera.position.z - lessonBoss.pos.z); place(lessonBoss); }
    const passed = lessonT > 0.8 && (lessonAt === 0 ? !FX.shots.length : lessonAt === 1 ? !!lessonBoss && lessonBoss.stunAfter > 0 : !ufos.length);
    if (passed && !won) { won = lessonT; UI.freeze(LESSONS[lessonAt][0], '', '✓ DONE'); Snd.play('wave_clear'); }
    // a moment to enjoy it, and never stuck if you can't manage it
    if ((won && lessonT - won > (lessonAt === 1 ? 1.2 : 0.6)) || lessonT > 11) nextLesson();
  }

  // ---------- Santa on foot in the city ----------
  const delivery = { door: 0, bend: 0, walk: 0, gifts: [], n: 0 };
  const beside = () => Track.at(sledAt(Track.marks.city), 3.2).pos;
  // back to the sledge on foot (k 0..1), ready to climb in
  function walkTo(k, from) {
    const to = beside(), p = santa().position;
    santa().visible = true; p.lerpVectors(from, to, k);
    santa().rotation.set(0, Math.atan2(to.x - from.x, to.z - from.z), 0);
    M.animSanta(santa(), { walk: k * from.distanceTo(to) * 2, carry: true }, G.Game.state.t);
  }
  // out of the sledge (k = 1) or back into it (k = 0), with a hop, from wherever he stands
  function hop(k, from) {
    const seat = tmpSanta.copy(sled.position); seat.y += 1.15;
    seat.x += Math.sin(sled.rotation.y + Math.PI);
    seat.z += Math.cos(sled.rotation.y + Math.PI);
    const ground = from || beside();
    santa().visible = true;
    santa().position.lerpVectors(seat, ground, k).y += Math.sin(k * Math.PI) * 1.7;
    santa().rotation.set(0, Math.atan2(ground.x - seat.x, ground.z - seat.z), 0);
    M.animSanta(santa(), k > 0.02 && k < 0.98 ? { wave: false, carry: true } : {}, G.Game.state.t);
  }
  function deliver(dt) {
    const i = delivery.door, to = Track.at(s + 22 + (i % 5) * 5, i % 2 ? -7 : 7).pos, p = santa().position;
    const dx = to.x - p.x, dz = to.z - p.z, far = Math.hypot(dx, dz);
    santa().visible = true;
    if (far > 0.5) {
      const move = Math.min(far, 5.5 * dt);
      p.x += dx / far * move; p.z += dz / far * move; p.y += (to.y - p.y) * Math.min(1, dt * 5);
      santa().rotation.set(0, Math.atan2(dx, dz), 0);
      delivery.walk += dt * 11;
      M.animSanta(santa(), { walk: delivery.walk, carry: true }, G.Game.state.t);
      return;
    }
    delivery.bend += dt;
    M.animSanta(santa(), { bend: Math.min(1, delivery.bend * 3) }, G.Game.state.t);
    if (delivery.bend < 0.9) return;
    delivery.bend = 0; delivery.door++;
    let g = delivery.gifts[delivery.n];
    if (!g) { g = M.gift3d(delivery.n, 0.55); delivery.gifts[delivery.n] = g; }
    delivery.n = (delivery.n + 1) % 10;
    g.position.copy(p); g.position.x += Math.sin(santa().rotation.y) * 0.9; g.position.z += Math.cos(santa().rotation.y) * 0.9; g.position.y += 0.35;
    scene.add(g);
    FX.burst(g.position, 0xffd36b, 8, 4, 0.12); Snd.play('coin');
  }

  // ---------- main update ----------
  function update(dt) {
    const g = G.Game.state, k = Track.marks, t = g.t;
    settle -= dt;
    const here = Track.at(s);
    const cruise = (mode === 'rush' ? C.rushSpeed : C.chaseSpeed) * (1 - Math.min(0.4, Math.abs(here.curve) * 6));
    let want = 0;
    if (pause > 0 && (pause -= dt) <= 0) beginStep();
    const type = step && step.type;

    if (mode === 'rush' || mode === 'chase') {
      const cap = goal() - 40;                               // the road is long enough for any fight
      want = s < cap ? cruise : Math.max(0, Math.min(cruise, (cap + 30 - s) * 0.4));    // full speed until the wave is cleared
      if (type === 'front') {
        const stop = barS - 20;
        want = roadHeld() ? Math.max(0, Math.min(cruise, (stop - s) * 1.1)) : cruise;      // nobody drives on until the road is empty
        if (tut) updateTutorial(dt);
        if (!tut && !blocks.length && !jeeps.length && !enemies.length && s > barS + 9) endStep();
      } else if (type === 'rear') {
        if (step.left > 0 && settle <= 0 && jeeps.length < (G.Game.state.level >= 10 ? 6 : 3) && (spawnT -= dt) <= 0) { spawnT = 1.4; step.left--; addJeep(s - rand(55, 70), rand(-4, 4)); }
        if (!step.left && !jeeps.length && !ufos.length && !enemies.length) endStep();
      } else if (index >= steps.length) {
        if (mode === 'chase' && !moved) { moved = true; if (k.city - s > 420) Track.moveCity(s + 300); }     // the city comes into sight
        const left = goal() - s;
        want = Math.max(0, Math.min(mode === 'chase' ? 27 : 20, left * 0.6 + 5));   // road is clear: full speed
        if (!enemies.length && !jeeps.length && !ufos.length && (left < 1 || (clearT += dt) > (mode === 'rush' ? 1.2 : 3))) done = true;   // no long empty drive, nobody left alive
      }
    } else if (mode === 'city' && type === 'invade') {
      if (step.left > 0 && settle <= 0 && ufos.length < 4 && (spawnT -= dt) <= 0) {
        spawnT = 1.4; step.left--;
        const u = step.led ? addUfo() : (step.led = true, makeLeader());
        u.invader = true; u.goal = rand(21, 33); u.lat = rand(-9, 9); u.up = rand(3, 7); u.gap = 70; u.cool = rand(2, 4);
        u.hp = u.max = Math.round(u.max * 0.7);
      }
      if (!step.left && !ufos.length) endStep();
    } else if (mode === 'city' && type === 'swarm') {
      if (step.left > 0 && settle <= 0) {
        spawnT += dt * Math.min(22, (5 + index * 2) * G.Game.hard().count);
        while (spawnT >= 1 && step.left > 0) {
          spawnT--; if (enemies.length >= C.swarmCity) break;
          const kind = pickType(), d = G.ENEMIES[kind]; step.left--;
          spawn(kind, s - rand(46, 62), rand(-11, 11), d.speed * rand(0.85, 1.15) * C.citySpeed * G.Game.diff());
        }
      }
      if (!step.left && !enemies.length && !ufos.length) endStep();
    } else if (mode === 'fly' && type === 'ufo') {
      if (step.left > 0 && settle <= 0 && (spawnT -= dt) <= 0) {
        spawnT = 0.9; step.left--;
        if (!step.led) { step.led = true; makeLeader(); } else addUfo();
      }
      if (!step.left && !ufos.length && !boss()) endStep();
    }
    if ((mode === 'city' || mode === 'fly') && index >= steps.length && pause <= 0) {
      if (mode === 'city' && !enemies.length && !ufos.length) done = true;
    }

    speed += (want - speed) * Math.min(1, dt * 2.5);
    if (mode === 'rush' || mode === 'chase') s = Math.min(s + speed * dt, mode === 'chase' ? k.city - 60 : k.length - 4);
    if (mode === 'fly') {
      // fly on; only the finished waves let you get closer to home
      const cap = index >= steps.length ? 1 : (index + 0.92) / steps.length;
      fp = Math.min(cap, fp + dt * (index >= steps.length ? 36 : 22) / curveLen);
      speed = 20;
      if (index >= steps.length && !enemies.length && !ufos.length && (fp >= 0.999 || (clearT += dt) > 3)) done = true;
    }

    const lift = mode === 'chase' && type === 'front' && roadHeld() ? 11 : 0;
    sledLift += (lift - sledLift) * Math.min(1, dt * 2);
    const frozen = type === 'lesson' && step;
    for (const e of enemies) if (e.type === 'grimdall' && e.hp < e.max * 0.5 && Math.random() < dt * (e.hp < e.max * 0.25 ? 9 : 4))
      FX.burst(tmp.set(e.pos.x + rand(-1, 1), e.pos.y + rand(2.5, 5), e.pos.z + rand(-1, 1)), 0x9a0010, 3, 2, 0.26);
    if (frozen) updateLesson(dt); else updateAttacks(dt);
    drawVehicles(t);
    if (mode === 'chase' || mode === 'fly') seatSanta();
    else if (mode === 'city') deliver(dt);
    if (mode !== 'fly' && speed > 3 && !G.LOW) for (const side of [-1.3, 1.3]) if (Math.random() < dt * speed)
      FX.puff(car.localToWorld(V(side + rand(-0.2, 0.2), 0.35, 2.3)), W.theme.flake, rand(0.6, 1.4), 0.45);
    if (mode === 'fly') for (const w of car.userData.wheels) { const p = w.wheel.getWorldPosition(V()); FX.puff(p.setY(p.y - 0.8), 0xff8a20, rand(0.7, 1.4), 0.2); }
    

    // swing between front and back like a turning body: eases in and out
    phiV += ((phiGoal - phi) * 11 - phiV * 6.6) * Math.min(dt, 0.05); phi += phiV * Math.min(dt, 0.05);
    lookAtBar += ((type === 'front' && roadHeld() ? 1 : 0) - lookAtBar) * Math.min(1, dt * 2.5);
    if (!frozen) updateEnemies(dt);
    if (g.mode !== mode) return;                            // the gate was breached
    if (!frozen) { updateFeature(dt); updateJeeps(dt); }
    updateUfos(dt);
    aimAndFire(dt);
    updateBombs(dt);
  }

  // where the camera wants to be (the game blends towards this, so there are no cuts)
  function pose(out, dt = 0.016) {
    const st = In.state, here = frame(), yaw = phi, t = G.Game.state.t;
    // the view follows the road a moment late, so bends turn smoothly instead of snapping
    const road = tmp.set(here.dir.x, 0, here.dir.z).normalize();
    const rise = Math.asin(Math.max(-1, Math.min(1, here.dir.y)));
    if (!heading || !Number.isFinite(heading.x + heading.z + climb + bank + phi)) { heading = road.clone(); climb = rise; bank = 0; if (!Number.isFinite(phi)) { phi = phiGoal; phiV = 0; } }
    const ease = Math.min(1, dt * (mode === 'fly' ? 1.1 : 2.6));
    const oldYaw = Math.atan2(heading.x, heading.z);
    heading.lerp(road, ease).normalize(); climb += (rise - climb) * ease;
    // in the air the view leans gently into each turn
    const turned = Math.atan2(Math.sin(Math.atan2(heading.x, heading.z) - oldYaw), Math.cos(Math.atan2(heading.x, heading.z) - oldYaw));
    bank += ((mode === 'fly' ? Math.max(-0.16, Math.min(0.16, -turned / Math.max(dt, 0.001) * 0.35)) : 0) - bank) * Math.min(1, dt * 1.5);
    const flat = heading.clone();
    let slope = climb * Math.cos(yaw) * 0.8;
    if (lookAtBar > 0.01) {
      const to = Track.at(barS).pos.sub(here.pos), far = Math.hypot(to.x, to.z) || 1;
      flat.lerp(V(to.x / far, 0, to.z / far), lookAtBar).normalize();
      slope += (Math.atan2(to.y, far) - slope) * lookAtBar;
    }
    const vr = G.VR && G.VR.active;         // in a headset your own neck does the turning
    flat.applyAxisAngle(UP, yaw - (vr ? 0 : st.x * 0.72));
    const pitch = slope - (mode === 'fly' ? 0.04 : 0.11) + (vr ? 0 : st.y * (mode === 'fly' ? 0.3 : 0.2)) + kick * 0.008 + Math.sin(t * 1.7) * 0.003;
    out.pos.copy(here.pos).y += 2.95;
    // you stand in a moving jeep: road rumble, a little side sway, breathing
    bob += dt * (4 + speed * 0.55);
    const rumble = mode === 'fly' ? 0 : Math.min(1, speed / 14);
    out.pos.y += Math.sin(bob) * 0.022 * rumble + Math.sin(t * 1.9) * 0.012;
    out.pos.x += Math.sin(t * 0.8) * 0.025; out.pos.z += Math.cos(bob * 0.5) * 0.012 * rumble;
    out.look.set(flat.x * Math.cos(pitch), Math.sin(pitch), flat.z * Math.cos(pitch)).add(out.pos);
    // the engine: a tiny fast tremble on top
    const buzz = rumble * 0.0045;
    out.pos.y += (Math.sin(t * 37) + Math.sin(t * 53)) * buzz;
    out.look.y += Math.sin(t * 29) * buzz * 0.5; out.look.x += Math.sin(t * 43) * buzz * 0.4;
    out.roll = -here.curve * Math.cos(yaw) * speed * 0.05 - phiV * 0.012 - st.x * 0.012 + Math.sin(bob * 0.5) * 0.004 * rumble + (mode === 'fly' ? Math.sin(t * 0.9) * 0.025 + bank * Math.cos(yaw) : 0);
    out.fov = 72 + Math.min(5, speed * 0.16) - kick * 0.35;
  }

  function progress() {
    let part = 0;
    if (step && step.n) part = Math.max(0, (step.n - step.left - (step.type === 'rear' ? jeeps.length : step.type === 'ufo' || step.type === 'invade' ? ufos.length : enemies.length))) / step.n;
    return steps.length ? Math.min(1, (index + Math.min(0.95, part)) / steps.length) : 0;
  }

  return {
    start, update, clear, zap, park, drive, hover, pose, progress, frame, rockets, seatSanta, hop, walkTo,
    get at() { return s; },
    enemies, jeeps, ufos, blocks, gun, car, sled, pile,
    draw() {
      enemies.forEach(Swarm.add);
      for (const j of jeeps) { j.riders.forEach(Swarm.add); Swarm.bar(j.pos.x, j.pos.y + 3.9, j.pos.z, 3, j.hp / j.max); }
      for (const u of ufos) Swarm.bar(u.pos.x, u.pos.y + 2, u.pos.z, 3, u.hp / u.max);
      if (tut || blocks.length) for (const b of blocks) if (b.hp < b.max) Swarm.bar(b.pos.x, b.pos.y + 2.6, b.pos.z, 1.8, b.hp / b.max);
    },
    stopSounds() { Snd.loop('gun', false); },
    get done() { return done; },
    get boss() {
      if (step && step.type === 'lesson') return null;
      const all = enemies.filter(e => e.type === 'grimdall');
      return all.length ? all.reduce((n, e) => n + e.hp, 0) / all.reduce((n, e) => n + e.max, 0) : null;
    },
    get hint() {
      const aimless = !In.state.face && !In.state.fallback;
      if (aimless) return In.state.centering ? 'LOOK STRAIGHT AT THE SCREEN to centre your aim' : 'Show your face to the camera (sit in good light)';
      if (tut) return tut.step && tut.t > 5 && !In.state.fallback ? 'Not detected? Hold your hand IN FRONT OF YOUR FACE, open it a little, then close it' : lesson()[tut.step][1];
      const text = step ? { front: 'CLEAR THE PATH', rear: 'RAIDERS BEHIND YOU', swarm: 'HOLD THE GATE', invade: 'DEFEND SANTA', ufo: 'SHOOT DOWN THE UFOs', lesson: '' }[step.type] : '';
      return In.state.fallback ? text + (text ? '  ·  ' : '') + (G.Touch.on ? 'drag to aim, tap 💣' : 'arrows aim, SPACE bomb') : text;
    },
    get timer() {
      if (mode === 'city' || mode === 'fly') return 'WAVE ' + Math.min(index + 1, steps.length) + ' / ' + steps.length;
      return Math.max(0, Math.round(goal() - s)) + ' m';
    },
    get focus() { return car.position; }
  };
})();
