// The order of everything, the camera, score, health and the main loop.
//   camera → title → menu → (new game: storybook → opening) → drive → base → world map
//   → region: waves → city gate → flight home → landing → next region
G.Game = (() => {
  const T = THREE, C = G.CONFIG, W = G.World, FX = G.FX, UI = G.UI, In = G.Input, Snd = G.Audio, Track = G.Track, Swarm = G.Swarm, Cine = G.Cine, Title = G.Title;
  const { scene, camera, rand } = W;
  const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);

  const read = (k, d) => { try { const v = localStorage.getItem('sb_' + k); return v == null ? d : v; } catch (e) { return d; } };
  const write = (k, v) => { try { localStorage.setItem('sb_' + k, v); } catch (e) {} };
  const wipe = () => { try { Object.keys(localStorage).filter(k => k.startsWith('sb_')).forEach(k => localStorage.removeItem(k)); } catch (e) {} };

  const cleared = () => String(read('cleared', '')).split(',').filter(Boolean);
  const g = {
    mode: 'boot', level: 1, region: 'europe', score: 0, stageScore: 0, player: 100, santa: 100, bombs: 0, stageBombs: 0, charge: 0, kills: 0,
    t: 0, combo: 0, comboT: 0, inv: 0, sinv: 0, paused: false, vig: 0, hitStop: 0
  };
  const region = () => G.REGIONS.find(r => r.id === g.region);
  const diff = () => 1 + (g.level - 1) * C.difficultyStep;
  const bombCap = () => Math.min(C.bombCapMax, C.bombCap + g.level - 1);
  const isTurret = m => m === 'rush' || m === 'chase' || m === 'city' || m === 'fly';
  const playing = m => isTurret(m) || m === 'base';

  // ---------- camera rig: every change of view is a smooth move ----------
  const want = { pos: V(), look: V(), roll: 0, fov: 72 };
  const from = { pos: V(), quat: new T.Quaternion(), fov: 72 };
  const dummy = new T.PerspectiveCamera();
  let blend = 1, blendTime = 1, lift = 0, view = 'menu', swap = null, dead = null;
  function flyTo(seconds, height = 0) {
    from.pos.copy(camera.position); from.quat.copy(camera.quaternion); from.fov = camera.fov;
    blend = 0; blendTime = seconds; lift = height;
  }
  function moveCamera(dt) {
    if (view === 'menu') {
      want.pos.set(Math.sin(g.t * 0.09) * 38, 17, Math.cos(g.t * 0.09) * 38);
      want.look.set(0, 2, 0); want.roll = 0; want.fov = 55;
    } else if (view === 'sky') {
      want.pos.copy(swap.at).y += 40; want.look.copy(want.pos).add(V(0, 100, -55)); want.roll = 0; want.fov = 60;
    } else if (view === 'turret') G.Turret.pose(want);
    else if (view === 'base') G.Base.pose(want);
    dummy.position.copy(want.pos); dummy.lookAt(want.look); dummy.rotateZ(want.roll);
    blend = Math.min(1, blend + dt / blendTime);
    const k = blend * blend * (3 - 2 * blend);
    camera.position.lerpVectors(from.pos, dummy.position, k).y += Math.sin(k * Math.PI) * lift;
    camera.quaternion.slerpQuaternions(from.quat, dummy.quaternion, k);
    const fov = from.fov + (want.fov - from.fov) * k;
    if (Math.abs(camera.fov - fov) > 0.01) { camera.fov = fov; camera.updateProjectionMatrix(); }
    G.Turret.gun.visible = view === 'turret' && blend > 0.75;
    scene.fog.density = view === 'base' ? 0.006 : view === 'menu' ? 0.006 : 0.0095;
  }

  // ---------- worlds ----------
  let worldName = '';
  // 'pole' is home (with your base); any other name is a region on the map
  function newWorld(name) {
    G.Turret.clear(); G.Base.hide(); FX.clear();
    worldName = name;
    W.setTheme(name === 'pole' ? 'snow' : G.REGIONS.find(r => r.id === name).theme);
    Track.build();
    FX.setFloor(Track.height);
    W.ground.visible = false;
    G.Turret.sled.visible = true;
    if (name === 'pole') { G.Base.show(); G.Turret.park(Track.marks.park); }
  }
  // look up at the sky, change the world underneath, look back down
  function travel(name, then) {
    UI.hideScreen(); UI.showHud(false); UI.reticle(false); In.setTracking(false); Snd.stopLoops();
    g.mode = 'travel'; view = 'sky';
    swap = { at: camera.position.clone(), t: 1.6, name, then };
    flyTo(1.4);
  }

  // ---------- score and feedback ----------
  function screenPos(p) {
    const v = p.clone().project(camera);
    return v.z > 1 ? [innerWidth / 2, innerHeight * 0.6] : [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight];
  }
  function addScore(n, pos, label) {
    g.score += n;
    if (pos) { const [x, y] = screenPos(pos); UI.popup((label ? label + ' ' : '+') + n, x, y); }
  }
  const number = (n, pos) => { const [x, y] = screenPos(pos); UI.popup('-' + n, x + rand(-40, 40), y + rand(-20, 10), '#fff'); };

  function chargeBomb(amount) {
    if (g.bombs >= bombCap()) { g.charge = 0; return; }
    g.charge += amount * (region().bombBoost || 1);
    if (g.charge >= 1) { g.charge -= 1; g.bombs++; Snd.play('bomb_ready'); UI.popup('BOMB READY', 140, innerHeight - 110, '#ffe066'); }
  }

  // a swarm dies fast, so only some deaths get a ragdoll and popup
  let dollT = 0, popT = 0, popSum = 0;
  function death(e, at, push) {
    g.kills++; g.combo++; g.comboT = 3;
    const points = e.d.points * Math.min(5, 1 + Math.floor(g.combo / 25));
    g.score += points; popSum += points;
    if (dollT <= 0 || e.type === 'grimdall') { dollT = 0.09; FX.ragdoll(e.type, at, push); }
    FX.burst(at.clone().setY(at.y + 1.2), e.d.body, 4, 6, 0.16);
    FX.puff(at.clone().setY(at.y + 1.2), 0xffb040, e.d.scale * 2, 0.18);
    Snd.play('enemy_die');
    if (e.type === 'grimdall') {
      FX.explosion(at, 2); FX.shake(1); Snd.play('boss_down'); g.hitStop = 0.25;
      UI.banner('GRIMDALL FALLS!', 'He will be back…', 2600);
    }
    if (popT <= 0) { popT = 0.35; const [x, y] = screenPos(at); UI.popup('+' + popSum, x, y - 30); popSum = 0; }
    if (isTurret(g.mode)) chargeBomb(1 / C.killsPerBomb);
    if (g.combo % 50 === 0) UI.banner(['JOLLY GOOD!', 'SLEIGH-ER!', 'UNSTOPPABLE!'][(g.combo / 50 - 1) % 3], g.combo + ' combo', 900);
  }

  // Grimdall turns up every second or third wave
  let bossIn = 2 + Math.floor(Math.random() * 2), bossHere = false, track = '';
  function bossWave() {
    if (--bossIn > 0) return false;
    bossIn = 2 + Math.floor(Math.random() * 2);
    return true;
  }
  function watchBoss(share) {
    UI.boss(share);
    if ((share != null) === bossHere) return;
    bossHere = share != null;
    Snd.music(bossHere ? 'boss' : track);
    if (bossHere) { UI.banner('GRIMDALL', 'The demon lord is here. Bomb him!', 3200); Snd.play('boss_roar'); FX.shake(0.9); g.vig = 0.6; }
  }
  const stageTrack = name => { track = name; bossHere = false; Snd.music(name); };

  function hurt(who, amount) {
    if (!playing(g.mode)) return;
    if (who === 'player') { if (g.inv > 0) return; g.inv = C.hitGap; g.player -= amount; g.vig = Math.max(g.vig, 0.45); }
    else { if (g.sinv > 0) return; g.sinv = C.hitGap; g.santa -= amount; g.vig = Math.max(g.vig, 0.3); }
    Snd.play('hurt');
    FX.shake(0.07);
    if (g.mode === 'rush') { g.player = Math.max(30, g.player); g.santa = Math.max(30, g.santa); }   // learning: no dying
    if (g.player <= 0 || g.santa <= 0) gameOver(g.santa <= 0 ? 'Santa went down.' : 'You went down.');
  }

  // an elf got through the city gate: it leaps at you and you go over backwards
  function breach(e) {
    if (g.mode !== 'city') return;
    const pos = camera.position.clone(), quat = camera.quaternion.clone();
    const dir = V(0, 0, -1).applyQuaternion(quat);
    g.mode = 'death'; g.player = 0;
    UI.showHud(false); UI.reticle(false); In.setTracking(false); G.Turret.stopSounds(); Snd.stopLoops();
    G.Turret.gun.visible = false;
    Snd.play('death'); Snd.music('lose');
    dead = { t: 0, pos, quat, dir, e: { type: e.type, pos: V(), yaw: 0, phase: 0 } };
    view = 'death';
  }
  function updateDeath(dt) {
    const d = dead; d.t += dt;
    const flat = d.dir.clone().setY(0).normalize(), size = G.ENEMIES[d.e.type].scale;
    const leap = Math.min(1, d.t / 0.45);                 // the attack
    const boss = d.e.type === 'grimdall';
    if (boss) d.e.atk = Math.min(0.99, d.t / 0.9);
    d.e.pos.copy(d.pos).addScaledVector(flat, boss ? 9 - leap * 3.5 : 4.5 - leap * 3.4);
    d.e.pos.y = d.pos.y - (boss ? 3 : size * 1.9) + Math.sin(leap * Math.PI) * (boss ? 0.5 : 1.2);
    d.e.yaw = Math.atan2(-flat.x, -flat.z); d.e.phase += dt * 30;
    const fall = Math.max(0, Math.min(1, (d.t - 0.45) / 1.1)), k = fall * fall * (3 - 2 * fall);
    camera.position.copy(d.pos).addScaledVector(flat, -k * 1.6);
    camera.position.y -= k * 2.1;
    camera.quaternion.copy(d.quat);
    camera.rotateX(k * 0.9); camera.rotateZ(k * 2.5);      // the world flips
    if (d.t > 0.4 && d.t - dt <= 0.4) { UI.blood(true); FX.shake(0.8); g.vig = 1; }
    if (d.t > 3.2) { dead = null; gameOver(boss ? 'Grimdall broke through the city gate.' : 'An elf got through the city gate.', 'city'); }
  }

  // ---------- stages ----------
  const INTRO = {
    rush:  ['HOLD ON!', 'Aim with your head'],
    base:  ['DEFEND THE BASE', 'Protect Santa while he loads the presents'],
    chase: ['THE CHASE', 'Raiders are after the presents'],
    city:  ['THE CITY GATE', 'If one elf gets through, you lose'],
    fly:   ['FLY HOME', 'Shoot down the UFOs']
  };

  function next(mode, opts = {}) {
    g.mode = mode; g.combo = 0; g.paused = false; g.hitStop = 0; g.inv = g.sinv = 0;
    g.player = g.santa = C.maxHp; g.stageScore = g.score; g.stageBombs = g.bombs;
    UI.hideScreen(); UI.showHud(true); UI.reticle(false); UI.blood(false); Title.show(false);
    In.take('bomb'); In.take('pause'); In.take('confirm');
    if (mode === 'base') {
      const teach = read('taught', '0') !== '1';
      G.Turret.clear(); G.Turret.park(Track.marks.park);
      G.Base.start(teach); write('taught', '1');
      view = 'base';
      stageTrack('base');
    } else {
      G.Base.board();
      G.Turret.start(mode, opts);
      view = 'turret';
      stageTrack(mode === 'rush' ? 'drive' : mode === 'fly' ? 'fly' : mode + '_' + g.region);
    }
    Snd.loop('wind', true);
    flyTo(mode === 'base' ? 2.4 : 1.6, mode === 'base' ? 8 : 0);
    UI.banner(INTRO[mode][0], INTRO[mode][1], 3000);
  }

  // a film sequence, then `then`
  function cine(start, then) {
    g.mode = 'cine'; view = 'cine'; g.paused = false;
    UI.hideScreen(); UI.showHud(false); UI.reticle(false); In.setTracking(false); Title.show(false); UI.vignette(0); g.vig = 0;
    Snd.stopLoops();
    start(() => { Snd.stopLoops(); then(); });
  }

  const toBase = () => cine(done => { G.Base.show(); Cine.arriveBase(done); flyTo(1.2); }, () => next('base'));

  function newGame() {
    wipe(); g.level = 1; g.region = 'europe'; g.score = 0; g.kills = 0; g.bombs = C.bombStart; g.charge = 0;
    g.mode = 'story'; UI.hideScreen(); Title.show(false); Snd.music('story');
    Title.story(() => {
      newWorld('pole');
      cine(done => { Cine.opening(done); blend = 1; }, () => {
        write('started', '1');
        next('rush', { tutorial: true, from: Track.marks.start });
      });
    });
  }

  function continueGame() {
    g.score = +read('score', 0); g.kills = 0; g.bombs = C.bombStart; g.charge = 0; g.level = cleared().length + 1;
    travel('pole', toBase);
  }

  // Santa asks where to go. Two regions to start, two more for every one delivered.
  function map(then) {
    const done = cleared(), open = 2 + done.length * 2;
    g.mode = 'map'; UI.showHud(false); UI.reticle(false); In.setTracking(false); Snd.stopLoops(); Snd.music('map');
    const playable = G.REGIONS.filter(r => r.theme);
    const all = playable.every(r => done.includes(r.id));
    UI.screen({
      map: true, tag: 'WORLD MAP · ' + done.length + ' / ' + G.REGIONS.length + ' DELIVERED',
      title: all ? 'CHRISTMAS IS DONE!' : 'WHERE TO, COMMANDER?',
      text: all ? 'Every open region has its presents. New regions are coming; replay any map, tougher than before.' : '"Which part of the world shall we deliver to first?" · Santa',
      buttons: G.REGIONS.map((r, i) => {
        const unlocked = i < open, ready = unlocked && !!r.theme;
        const mark = done.includes(r.id) ? '✔ ' : !unlocked ? '🔒 ' : !r.theme ? '… ' : '★ ';
        return [`${mark}${r.name}${unlocked && r.theme ? `<small>${r.blurb}</small>` : unlocked ? '<small>Coming soon</small>' : ''}`,
          () => { g.region = r.id; UI.hideScreen(); then(); },
          { off: !ready, cls: 'place' + (ready ? '' : ' off'), style: `left:${r.at[0]}%;top:${r.at[1]}%` }];
      })
    });
  }

  function afterBase() {
    write('score', Math.floor(g.score));
    G.Base.board();
    map(() => travel(g.region, () => {
      cine(done => { Cine.depart(region().name, done); flyTo(1.4); }, () => next('chase', { from: Track.marks.start + 90 }));
    }));
  }

  function levelComplete() {
    const bonus = Math.round(g.santa + g.player) * 25;
    g.score += bonus;
    const stars = g.santa + g.player >= 150 ? 3 : g.santa + g.player >= 90 ? 2 : 1;
    const done = cleared(), first = !done.includes(g.region);
    if (first) done.push(g.region);
    write('cleared', done.join(',')); write('score', Math.floor(g.score));
    if (g.score > +read('best', 0)) write('best', Math.floor(g.score));
    g.level = done.length + 1;
    g.mode = 'result'; UI.showHud(false); In.setTracking(false); Snd.stopLoops(); Snd.music('win');
    UI.screen({
      tag: region().name.toUpperCase() + ' · DELIVERED', title: 'MERRY CHRISTMAS!',
      text: first ? 'Two more places just opened on the map. The next night will be tougher.' : 'Delivered again.',
      stats: `<div class="stars">${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}</div>Health bonus +${bonus}<br>Elves defeated ${g.kills}<br>Score <b>${Math.floor(g.score)}</b>`,
      buttons: [['BACK TO BASE', () => { g.bombs = C.bombStart; g.charge = 0; next('base'); }], ['MENU', menu]]
    });
  }

  function gameOver(reason, stage) {
    stage = stage || g.mode;
    if (g.mode === 'result') return;
    g.mode = 'result'; UI.showHud(false); UI.reticle(false); In.setTracking(false); g.vig = 0; UI.vignette(0);
    Snd.stopLoops(); Snd.music('lose');
    UI.screen({
      tag: 'MISSION FAILED', title: 'TRY AGAIN', text: reason,
      stats: `Score <b>${Math.floor(g.score)}</b><br>Best ${read('best', 0)}`,
      buttons: [
        ['RETRY STAGE', () => { UI.blood(false); FX.clear(); g.score = g.stageScore; g.bombs = g.stageBombs; next(stage, stage === 'chase' ? { from: Track.marks.start + 90 } : {}); }],
        ['MENU', menu]
      ]
    });
  }

  // ---------- title and menu ----------
  function title() {
    g.mode = 'title'; view = 'menu';
    UI.hideScreen(); UI.showHud(false); Title.show(true, true); Snd.music('title'); In.take('confirm');
  }
  function menu() {
    UI.blood(false); Cine.stop(); Snd.stopLoops();
    if (worldName !== 'pole') newWorld('pole');
    G.Turret.clear(); G.Base.show(); G.Turret.park(Track.marks.park);
    g.mode = 'menu'; g.paused = false; UI.showHud(false); UI.reticle(false); g.vig = 0; UI.vignette(0);
    In.setTracking(false); view = 'menu';
    Title.show(true, false); Snd.music('title');
    const started = read('started', '0') === '1';
    const stats = started ? `Delivered ${cleared().length} / ${G.REGIONS.length} · Best ${read('best', 0)}` : '';
    UI.screen({
      art: true, credits: true, stats,
      buttons: started
        ? [['CONTINUE', continueGame], ['NEW GAME', () => confirmWipe('NEW GAME?', newGame)], ['CLEAR SAVE', () => confirmWipe('ERASE ALL?', () => { wipe(); menu(); })]]
        : [['NEW GAME', newGame]]
    });
  }
  function confirmWipe(titleText, then) {
    UI.screen({ tag: 'YOUR PROGRESS WILL BE DELETED', title: titleText, buttons: [['KEEP IT', menu], ['YES, ERASE', then]] });
  }

  // the game waits here until the camera is allowed
  function cameraGate(failed) {
    g.mode = 'boot';
    UI.screen({
      tag: 'MOTION CAPTURE GAME',
      title: failed ? 'NO CAMERA' : 'ALLOW YOUR CAMERA',
      text: failed ? 'The camera or motion capture could not start. Allow the camera in the address bar and check your internet.'
        : 'Your head aims the gun and your fist throws bombs. Press "Allow" in the browser. Nothing is recorded or sent anywhere.',
      stats: failed ? '' : 'Waiting for camera…',
      buttons: failed ? [['TRY AGAIN', askCamera], ['USE ARROW KEYS', () => { In.useKeyboard(); title(); }]] : [['WAITING…', () => {}, { off: true }]]
    });
  }
  async function askCamera() {
    cameraGate(false);
    const ok = await In.request();
    if (g.mode !== 'boot') return;
    if (ok) title(); else cameraGate(true);
  }

  function togglePause() {
    if (!playing(g.mode)) return;
    g.paused = !g.paused;
    if (g.paused) { Snd.stopLoops(); UI.screen({ tag: 'GAME PAUSED', title: 'PAUSED', buttons: [['RESUME', togglePause], ['QUIT', menu]] }); }
    else { UI.hideScreen(); In.take('bomb'); In.take('confirm'); Snd.loop('wind', true); }
  }

  const STEPS = { rush: 0, base: 1, chase: 2, city: 3, fly: 4 };
  function hud() {
    const turret = isTurret(g.mode), stage = turret ? G.Turret : G.Base;
    watchBoss(stage.boss);
    UI.hud({
      turret, player: g.player / C.maxHp, santa: g.santa / C.maxHp, score: g.score,
      multi: Math.min(5, 1 + Math.floor(g.combo / 25)), kills: g.kills, coins: G.Base.coins,
      bombs: g.bombs, cap: bombCap(), charge: g.charge, timer: stage.timer, hint: stage.hint,
      label: g.mode === 'rush' || g.mode === 'base' ? 'NORTH POLE' : `${region().name.toUpperCase()} · LEVEL ${g.level}`,
      progress: turret ? G.Turret.progress() : G.Base.progress,
      step: STEPS[g.mode]
    });
    // point at Santa when he is off screen
    const s = g.mode === 'base' ? G.Base.santaAt : null;
    if (s) {
      const v = s.clone().setY(2).project(camera);
      if (Math.abs(v.x) > 0.93 || Math.abs(v.y) > 0.88) UI.santaArrow((Math.max(-0.9, Math.min(0.9, v.x)) + 1) / 2 * innerWidth, (1 - Math.max(-0.75, Math.min(0.8, v.y))) / 2 * innerHeight);
      else UI.santaArrow(null);
    } else UI.santaArrow(null);
  }

  let last = performance.now();
  function loop(now) {
    requestAnimationFrame(loop);
    const real = Math.max(0, (now - last) / 1000);
    let dt = Math.min(0.05, real); last = now;
    In.update(dt, now);
    Snd.update(dt);
    Title.draw(dt);
    if (In.take('pause')) togglePause();
    if (g.mode === 'story') { Title.updateStory(dt); return; }
    if (g.mode === 'title' && In.take('confirm')) { Snd.play('ui_select'); menu(); }
    UI.menu();
    if (g.paused) { W.renderer.render(scene, camera); return; }
    if (g.hitStop > 0) { g.hitStop -= dt; dt *= 0.15; }
    g.t += dt; dollT -= dt; popT -= dt;

    const mode = g.mode;
    if (playing(mode)) {
      g.inv -= dt; g.sinv -= dt;
      if ((g.comboT -= dt) <= 0) g.combo = 0;
    }
    if (isTurret(mode)) {
      g.player = Math.min(C.maxHp, g.player + C.regen * dt); g.santa = Math.min(C.maxHp, g.santa + C.regen * dt);
      chargeBomb(dt / C.bombSeconds);
      G.Turret.update(dt);
      if (g.mode === mode && G.Turret.done) {
        Snd.stopLoops(); G.Turret.gun.visible = false;
        if (mode === 'rush') toBase();
        else if (mode === 'chase') { addScore(1000); cine(done => { Cine.arriveCity(W.theme.city, done); flyTo(1.6); }, () => next('city')); }
        else if (mode === 'city') { addScore(2000); cine(done => { G.Turret.clear(); Cine.takeoff(done); flyTo(1.8); }, () => next('fly')); }
        else travel('pole', () => cine(done => { Cine.landing(done); flyTo(1.6); }, levelComplete));
      }
    } else if (mode === 'base') {
      G.Base.update(dt);
      if (g.mode === mode && G.Base.done) afterBase();
    } else if (mode === 'cine') {
      Cine.update(dt, want);
    } else if (mode === 'travel' && (swap.t -= dt) <= 0 && !swap.done) {
      const s = swap; s.done = true;
      newWorld(s.name);
      s.then();
    } else if (mode === 'death') updateDeath(dt);

    if (playing(g.mode)) hud();
    FX.update(dt);
    g.vig = Math.max(0, g.vig - dt * 1.6);
    if (g.mode !== 'cine') UI.vignette(g.vig);
    if (view !== 'death') moveCamera(dt);
    Swarm.begin(); G.Turret.draw(); G.Base.draw(); Cine.draw(); if (dead) Swarm.add(dead.e); Swarm.end();
    W.update(dt, g.t, isTurret(g.mode) ? G.Turret.focus : g.mode === 'base' ? G.Base.focus : null);
    // the title picture hides the 3D world, so skip drawing it
    if (g.mode === 'title' || g.mode === 'boot' || g.mode === 'menu') return;
    W.adapt(real);
    const a = FX.shakeAmt * 0.25, ox = rand(-a, a), oy = rand(-a, a);
    camera.position.x += ox; camera.position.y += oy;
    W.renderer.render(scene, camera);
    camera.position.x -= ox; camera.position.y -= oy;
  }

  addEventListener('contextmenu', e => e.preventDefault());
  document.addEventListener('visibilitychange', () => { if (document.hidden && !g.paused) togglePause(); });
  setTimeout(() => {
    newWorld('pole'); camera.position.set(0, 30, 60); camera.lookAt(0, 0, 0);
    Title.show(true, false); Title.preload();
    requestAnimationFrame(loop);
    askCamera();
  });

  return { state: g, diff, region, bossWave, addScore, number, death, hurt, breach, next, map, levelComplete };
})();
