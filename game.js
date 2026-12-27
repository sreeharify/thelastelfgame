// The order of everything, the camera, score, health and the main loop.
//   camera → title → menu → (new game: storybook → opening) → drive → base → world map
//   → region: waves → city gate → flight home → landing → next region
G.Game = (() => {
  const T = THREE, C = G.CONFIG, W = G.World, FX = G.FX, UI = G.UI, In = G.Input, Snd = G.Audio, Track = G.Track, Swarm = G.Swarm, Cine = G.Cine, Title = G.Title;
  const { scene, camera, rand } = W;
  const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);

  const read = (k, d) => { try { const v = localStorage.getItem('sb_' + k); return v == null ? d : v; } catch (e) { return d; } };
  const write = (k, v) => { try { localStorage.setItem('sb_' + k, v); } catch (e) {} };
  // some browsers refuse storage inside another site's frame: say so instead of losing progress silently
  const canSave = (() => { try { localStorage.setItem('sb_probe', '1'); localStorage.removeItem('sb_probe'); return true; } catch (e) { return false; } })();
  const wipe = () => { try { Object.keys(localStorage).filter(k => k.startsWith('sb_') && k !== 'sb_safe' && !k.startsWith('sb_coop')).forEach(k => localStorage.removeItem(k)); } catch (e) {} };

  const cleared = () => String(read('cleared', '')).split(',').filter(Boolean);
  const g = {
    mode: 'boot', level: 1, region: 'europe', score: 0, stageScore: 0, player: 100, santa: 100, bombs: 0, stageBombs: 0, charge: 0, kills: 0,
    t: 0, combo: 0, comboT: 0, inv: 0, sinv: 0, paused: false, vig: 0, hitStop: 0, rush: 0, calm: 0
  };
  const region = () => G.REGIONS.find(r => r.id === g.region);
  const tier = n => n >= 10 ? n : Math.min(n, 4);      // difficulty stops rising after Russia, until the last level
  const hard = () => g.coop ? G.Base.scale : G.scale(g.level);
  const diff = () => hard().speed;
  const quick = () => !cleared().length;                // the first delivery is a short tour of everything
  const bossHp = () => quick() ? 520 : Math.round(590 * (g.level >= 10 ? hard().hp * 1.9 : Math.min(3.6, hard().hp) * (g.level >= 2 ? 1.6 : 1)));
  const bombCap = () => C.bombCap;
  const isTurret = m => m === 'rush' || m === 'chase' || m === 'city' || m === 'fly';
  const playing = m => isTurret(m) || m === 'base';

  // ---------- camera rig: every change of view is a smooth move ----------
  const want = { pos: V(), look: V(), roll: 0, fov: 72 };
  const from = { pos: V(), quat: new T.Quaternion(), fov: 72 };
  const dummy = new T.PerspectiveCamera();
  const eFrom = new T.Euler(0, 0, 0, 'YXZ'), eTo = new T.Euler(0, 0, 0, 'YXZ');
  const ahead = V(), aim = { pos: V(), quat: new T.Quaternion(), set: false, unseen: true }, blackout = document.getElementById('black');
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
    } else if (view === 'turret') G.Turret.pose(want, dt);
    else if (view === 'base') G.Base.pose(want, dt);
    const fine = v => Number.isFinite(v.x + v.y + v.z);
    if (!fine(want.pos) || !fine(want.look) || !Number.isFinite(want.roll + want.fov)) return;       // keep the last good picture
    if (!fine(camera.position) || !fine(from.pos) || !Number.isFinite(from.fov + blend + camera.fov + camera.quaternion.x + camera.quaternion.w)) {
      blend = 1; from.pos.copy(want.pos); from.quat.identity(); from.fov = want.fov; camera.position.copy(want.pos); camera.fov = want.fov; camera.updateProjectionMatrix(); aim.set = false;
    }
    if (!Number.isFinite(camera.aspect)) { camera.aspect = (innerWidth || 16) / (innerHeight || 9); camera.updateProjectionMatrix(); }
    dummy.position.copy(want.pos); dummy.lookAt(want.look); dummy.rotateZ(want.roll);
    // if the shot changes suddenly, glide there instead of snapping
    const far = dummy.position.distanceTo(aim.pos), swing = dummy.quaternion.angleTo(aim.quat);
    // nobody saw the last frame (menu or black card), so there is nothing to glide from
    const hidden = aim.unseen || (view === 'cine' && blackout.classList.contains('show'));
    aim.unseen = g.mode === 'title' || g.mode === 'boot' || g.mode === 'menu';
    if (hidden) blend = 1;
    // only films and changes of mode: your own aiming is never slowed down
    else if (aim.set && (view === 'cine' || view !== aim.view) && (far > Math.max(3.2, dt * 70) || swing > Math.max(0.45, dt * 9))) {
      // while you are looking up at the sky you can't tell where you are, so cross the distance unseen
      if (camera.getWorldDirection(ahead).y > 0.75) { camera.position.set(dummy.position.x, dummy.position.y + 40, dummy.position.z); from.pos.copy(camera.position); }
      const gap = dummy.position.distanceTo(camera.position), time = Math.min(1.5, 0.65 + gap / 110);
      if (blend < 0.08) blendTime = Math.max(blendTime, time);
      else flyTo(time, Math.min(22, Math.max(0, gap - 12) * 0.22));
    }
    aim.pos.copy(dummy.position); aim.quat.copy(dummy.quaternion); aim.set = true; aim.view = view;
    blend = Math.min(1, blend + dt / blendTime);
    const k = blend * blend * (3 - 2 * blend);
    camera.position.lerpVectors(from.pos, dummy.position, k).y += Math.sin(k * Math.PI) * lift;
    if (k >= 1) camera.quaternion.copy(dummy.quaternion);
    else {                                   // turn left-right and up-down separately, so the horizon never rolls over
      eFrom.setFromQuaternion(from.quat); eTo.setFromQuaternion(dummy.quaternion);
      const mix = (a, b) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k;
      camera.rotation.set(mix(eFrom.x, eTo.x), mix(eFrom.y, eTo.y), mix(eFrom.z, eTo.z), 'YXZ');
    }
    const fov = from.fov + (want.fov - from.fov) * k;
    if (Math.abs(camera.fov - fov) > 0.01) { camera.fov = fov; camera.updateProjectionMatrix(); }
    G.Turret.gun.visible = view === 'turret' && blend >= 1 && isTurret(g.mode);
    // your own body goes as the camera arrives inside it, so there is never a second you standing elsewhere
    const jeep = G.Turret.car.userData;
    if (view === 'turret' && jeep.wasOut) {
      jeep.driver.visible = camera.position.distanceTo(G.Turret.car.localToWorld(V(0, 2.7, 0.1))) > 3.6;
      if (!jeep.driver.visible || blend >= 1) jeep.wasOut = jeep.driver.visible = false;
    }
  }

  // blinding weather: it rolls in while you fight, stays a while, clears, and comes back
  let stormT = 0, stormOn = false, murk = 0;
  function weather(dt) {
    const w = G.STORMS[g.region], fighting = isTurret(g.mode) && g.mode !== 'rush' || g.mode === 'base';
    if (!w || !fighting) { stormOn = false; stormT = 6; }
    else if ((stormT -= dt) <= 0) {
      stormOn = !stormOn; stormT = stormOn ? w.on : w.off;
      if (stormOn) { UI.banner(w.name, '', 2200); Snd.play('wave_start'); }
    }
    murk = Math.max(0, Math.min(1, murk + (stormOn ? dt / 2.5 : -dt / 1.5)));
    const clear = view === 'base' ? 0.0048 : view === 'menu' ? 0.006 : 0.0095;
    // the top-down camera sits far away, so the same weather has to be thinner there
    // faint but never invisible, except on the very last map
    const thick = !w || view === 'menu' ? clear : view === 'base' ? Math.min(0.05, w.fog * 0.34) : g.level >= 10 ? w.fog : Math.min(0.052, w.fog);
    scene.fog.density = clear + (thick - clear) * murk;
    W.setMurk(w && view !== 'menu' ? murk : 0, w ? w.color : 0, w ? w.wind : 0);
    Swarm.sight(murk > 0.1 ? 1.5 / scene.fog.density : 1e9);
  }

  // ---------- worlds ----------
  let worldName = '';
  // 'pole' is home (with your base); any other name is a region on the map
  function newWorld(name) {
    G.Turret.clear(); G.Base.hide(); FX.clear();
    worldName = name;
    murk = 0; stormOn = false; stormT = 6;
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
    // a long streak on the gun gives a short burst of much faster fire
    if (isTurret(g.mode) && g.combo % 40 === 0) { g.rush = 6; UI.banner('CANDY RUSH!', 'your gun fires faster', 1400); Snd.play('bomb_ready'); }
    G.Quests.add('kills'); if (e.type === 'grimdall') G.Quests.add('boss');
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
    reward(0.3);
    if (g.combo % 50 === 0) UI.banner(['JOLLY GOOD!', 'SLEIGH-ER!', 'UNSTOPPABLE!'][(g.combo / 50 - 1) % 3], g.combo + ' combo', 900);
  }

  // keeping busy keeps you alive: every hit you score on them gives a little health back
  let healShown = 0, busyAt = 0;
  const lastAim = { x: 0, y: 0, p: V() };
  // busy = you are moving: your aim in the jeep, your elf on the ground
  function watchBusy() {
    const s = In.state, p = G.Base.hero.position;
    if (Math.hypot(s.x - lastAim.x, s.y - lastAim.y) > 0.07) { busyAt = g.t; lastAim.x = s.x; lastAim.y = s.y; }
    if (g.mode === 'base' && p.distanceTo(lastAim.p) > 0.6) { busyAt = g.t; lastAim.p.copy(p); }
  }
  function reward(n, pos) {
    if (g.level >= 10 || !playing(g.mode) || g.t - busyAt > 3) return;      // only for someone actually playing
    g.player = Math.min(C.maxHp, g.player + n * 0.45); g.santa = Math.min(C.maxHp, g.santa + n * 0.45);      // a little back for good play
    if (pos && g.t - healShown > 0.5) { healShown = g.t; const [x, y] = screenPos(pos); UI.popup('+HP', x, y, '#7dff9a'); }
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
    if (bossHere) { UI.banner('GRIMDALL', 'The demon lord is here', 2600); Snd.play('boss_roar'); FX.shake(0.9); g.vig = 0.6; }
  }
  const stageTrack = name => { track = name; bossHere = false; Snd.music(name); };

  function hurt(who, amount) {
    if (!playing(g.mode)) return;
    amount *= hard().damage * (who === 'santa' ? C.santaWeak : 1);
    g.calm = 0;
    if (who === 'player') { if (g.inv > 0) return; g.inv = C.hitGap * hard().gap; g.player -= amount; g.vig = Math.max(g.vig, 0.45); }
    else { if (g.sinv > 0) return; g.sinv = C.hitGap * hard().gap; g.santa -= amount; g.vig = Math.max(g.vig, 0.3); }
    Snd.play('hurt');
    FX.shake(Math.min(0.32, 0.08 + amount * 0.012));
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
    rush:  ['HOLD ON!', ''],
    base:  ['DEFEND THE BASE', ''],
    chase: ['THE CHASE', ''],
    city:  ['THE CITY GATE', 'If one elf gets through, you lose'],
    fly:   ['FLY HOME', '']
  };

  function next(mode, opts = {}) {
    g.mode = mode; g.combo = 0; g.rush = 0; g.calm = 0; g.paused = false; g.hitStop = 0; g.inv = g.sinv = 0;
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
    flyTo(mode === 'base' ? 2.4 : 1.6, mode === 'base' ? 8 : 0);
    UI.banner(INTRO[mode][0], INTRO[mode][1], 3000);
  }

  // a film sequence, then `then`
  function cine(start, then) {
    g.mode = 'cine'; view = 'cine'; g.paused = false;
    UI.hideScreen(); UI.showHud(false); UI.reticle(false); In.setTracking(false); Title.show(false); UI.vignette(0); g.vig = 0;
    Snd.stopLoops();
    start(result => { Snd.stopLoops(); then(result); });
  }

  const toBase = () => cine(done => { G.Base.show(); Cine.arriveBase(done); flyTo(1.2); }, () => next('base'));

  function newGame() {
    wipe(); G.Quests.reload(); g.pick = null; g.level = 1; g.region = 'europe'; g.score = 0; g.kills = 0; g.bombs = C.bombStart; g.charge = 0;
    g.mode = 'story'; UI.hideScreen(); Snd.music('story');
    const black = document.getElementById('black');
    black.classList.add('show');
    document.getElementById('blackText').innerHTML = "<b>December 24, 1993</b><i>Santa's main base · North Pole</i>";
    setTimeout(() => { Title.show(false); black.classList.remove('show'); tell(); }, 3800);
    const tell = () => Title.story(() => {
      newWorld('pole');
      cine(done => { Cine.opening(done); blend = 1; }, end => {
        write('started', '1');
        next('rush', { tutorial: true, from: end.from, speed: end.speed });
      });
    });
  }

  function continueGame() {
    g.score = +read('score', 0); g.kills = 0; g.bombs = C.bombStart; g.charge = 0; g.level = tier(Math.min(G.REGIONS.length, cleared().length + 1));
    travel('pole', toBase);
  }

  // Santa asks where to go. Countries open one at a time, in order.
  const nextUp = () => G.REGIONS.find(r => !cleared().includes(r.id));
  const starCount = () => G.REGIONS.reduce((n, r) => n + +read('stars_' + r.id, 0), 0);
  function progressBar() {
    const n = cleared().length, all = G.REGIONS.length, up = nextUp();
    return `<div class="journey"><div class="prog"><i style="width:${n / all * 100}%"></i></div>` +
      `<span>${n}/${all} countries · ★ ${starCount()}/${all * 3} · 🏆 ${G.Quests.count()}/${G.Quests.total}</span>` + `</div>`;
  }
  function quests(back) {
    g.mode = 'map';
    UI.screen({ tag: G.Quests.count() + ' / ' + G.Quests.total + ' COMPLETE', title: 'QUESTS', stats: G.Quests.html(), buttons: [['BACK', back]] });
    document.querySelector('.card').classList.add('wide');
  }
  const coverOf = r => {
    const own = window.Files && (window.Files.local ? r.cover + '.png' : window.Files.url(r.cover + '.png'));
    return `${own ? `url('${own}'),` : ''}url('${G.Maps.cover(r)}')`;
  };
  const HOW_HARD = ['PIECE OF CAKE', 'EASY PEASY', 'CHILLY', 'FROSTY', 'FROSTY', 'FROSTY', 'FROSTY', 'FROSTY', 'FROSTY', 'IMPOSSIBLE'];
  // a fat gold star with a thick side and a shine, like a toy
  const STAR = 'M50 3 L63 32 L95 35 L71 57 L78 90 L50 73 L22 90 L29 57 L5 35 L37 32 Z';
  const bigStar = () => `<span><svg viewBox="-6 -4 112 108"><path class="side" d="${STAR}" transform="translate(0 8)"/><path class="face" d="${STAR}"/>` +
    `<path class="in" d="${STAR}" transform="translate(50 50) scale(.62) translate(-50 -50)"/><path class="shine" d="M50 12 L59 34 L50 40 L40 35 Z M17 40 L36 37 L33 47 Z"/></svg></span>`;
  let reopenMap = null;
  function map(then) {
    reopenMap = () => map(then);
    const done = cleared(), up = nextUp();
    g.mode = 'map'; UI.showHud(false); UI.reticle(false); In.setTracking(false); Snd.stopLoops(); Snd.music('map');
    UI.screen({
      levels: true, tag: done.length + ' / ' + G.REGIONS.length + ' DELIVERED',
      title: up ? 'WHERE TO, COMMANDER?' : 'CHRISTMAS IS DONE!',
      stats: progressBar(),
      buttons: G.REGIONS.map((r, i) => {
        const unlocked = In.state.dev || done.includes(r.id) || r === up, stars = +read('stars_' + r.id, 0);
        const html = `<div class="cover" style="background-image:${coverOf(r)}"></div>` +
          `<span class="num">${i + 1}</span><span class="tag t${i}">${HOW_HARD[i]}</span>${unlocked ? '' : '<span class="lock">🔒</span>'}${r === up ? '<span class="new">NEXT</span>' : ''}` +
          `<span class="label"><span class="stars">${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}</span>${r.name}</span>`;
        return [html, () => { pickRegion(r); UI.hideScreen(); then(); }, { off: !unlocked, focus: up ? r === up : i === G.REGIONS.length - 1, cls: 'level' + (unlocked ? '' : ' off') + (r === up ? ' up' : '') }];
      }).concat([['🏆 QUESTS', () => quests(() => map(then)), { cls: 'mapbtn' }]])
    });
  }
  function pickRegion(r) { g.region = r.id; g.level = tier(G.REGIONS.indexOf(r) + 1); }

  // how much road lies between you and the city
  const chaseFrom = () => Math.max(Track.marks.park + 160, Track.marks.city - 1700);      // plenty of road, so the jeep keeps rolling through every wave

  function afterBase() {
    write('score', Math.floor(g.score));
    G.Base.board();
    const go = () => travel(g.region, () => {
      cine(done => { Cine.depart(region().name, chaseFrom(), done); flyTo(1.4); }, () => next('chase', { from: chaseFrom() }));
    });
    if (g.pick) { pickRegion(G.REGIONS.find(r => r.id === g.pick)); g.pick = null; go(); }   // "next level" was pressed
    else map(go);
  }

  function levelComplete() {
    G.Base.commit();
    const bonus = Math.round(g.santa + g.player) * 25;
    g.score += bonus;
    const health = (g.santa + g.player) / C.maxHp;
    const stars = health >= 1.5 ? 3 : health >= 0.9 ? 2 : 1;
    const done = cleared(), first = !done.includes(g.region);
    if (first) done.push(g.region);
    write('cleared', done.join(',')); write('score', Math.floor(g.score));
    write('stars_' + g.region, Math.max(stars, +read('stars_' + g.region, 0)));
    if (g.score > +read('best', 0)) write('best', Math.floor(g.score));
    G.Quests.best('levels', done.length); G.Quests.best('stars', starCount());
    G.Quests.best('perfect', G.REGIONS.filter(r => +read('stars_' + r.id, 0) === 3).length);
    g.mode = 'result'; UI.showHud(false); In.setTracking(false); Snd.stopLoops(); Snd.music('win');
    showResult(stars, bonus, first, G.Quests.news(), true);
  }
  function showResult(stars, bonus, first, news, fresh = false) {
    g.mode = 'result';
    const up = nextUp(), finished = !up && first;
    const reward = () => { g.bombs = C.bombStart; g.charge = 0; };
    const buttons = [up
      ? ['CONTINUE ▶', () => { reward(); map(() => { g.pick = g.region; next('base'); }); }]
      : ['KEEP PLAYING ▶', () => { reward(); map(() => { g.pick = g.region; next('base'); }); }]];
    buttons.push(['🏆 QUESTS', () => quests(() => showResult(stars, bonus, first, news))], ['MENU', menu]);
    UI.screen({
      tag: finished ? 'ALL 10 COUNTRIES DELIVERED' : region().name.toUpperCase() + ' · DELIVERED',
      title: finished ? '🎄 YOU SAVED CHRISTMAS 🎄' : 'MERRY CHRISTMAS!',
      text: '',
      stats: `<div class="bigstars">${bigStar()}${bigStar()}${bigStar()}</div>Health bonus +${bonus} · Elves ${g.kills} · Score <b>${Math.floor(g.score)}</b>` +
        news.map(q => `<div class="reward">🏆 ${q.name}: ${q.gift}</div>`).join('') + progressBar(),
      buttons
    });
    document.querySelector('.card').classList.add('wide');
    if (fresh) UI.award(stars, first && up ? { name: up.name, blurb: up.blurb, image: coverOf(up) } : null);
    else UI.award(stars, null, true);
  }

  function gameOver(reason, stage) {
    stage = stage || g.mode;
    if (g.mode === 'result') return;
    if (g.coop) return coopOver(reason);
    g.mode = 'result'; UI.showHud(false); UI.reticle(false); In.setTracking(false); g.vig = 0; UI.vignette(0);
    G.Quests.save(); if (stage === 'base') G.Base.discard();      // retrying a later stage keeps what you built
    Snd.stopLoops(); Snd.music('lose');
    UI.screen({
      tag: 'MISSION FAILED', title: 'TRY AGAIN', text: reason,
      stats: `Score <b>${Math.floor(g.score)}</b><br>Best ${read('best', 0)}`,
      buttons: [
        ['RETRY STAGE', () => { UI.blood(false); FX.clear(); g.score = g.stageScore; g.bombs = g.stageBombs; next(stage, stage === 'chase' ? { from: chaseFrom() } : {}); }],
        ['MENU', menu]
      ]
    });
  }

  // ---------- full screen ----------
  let wantFull = false;
  function goFull() {
    const el = document.documentElement;
    if (!wantFull || document.fullscreenElement || !el.requestFullscreen) return;
    el.requestFullscreen().then(() => { if (G.Touch.on && screen.orientation && screen.orientation.lock) screen.orientation.lock('landscape').catch(() => {}); }).catch(() => {});
  }
  addEventListener('keydown', e => { if (e.code !== 'Escape') goFull(); });
  addEventListener('pointerdown', goFull);
  for (const type of ['pointerup', 'touchend', 'click']) addEventListener(type, goFull);

  // ---------- multiplayer ----------
  const hudCoop = on => {
    document.getElementById('hud').classList.toggle('coop', on);
    document.querySelector('#healthBox label').textContent = on ? 'ELVES' : 'YOU';
  };
  function coopBegin() {
    g.coop = true; g.region = 'europe'; g.level = 1; g.score = 0; g.kills = 0; g.pick = null;
    cine(done => { Cine.reinforce(done); flyTo(1.2); }, () => coopPlay(true));
  }
  function coopPlay(tutorial) {
    g.coop = true; g.score = 0; g.kills = 0; g.combo = 0; g.paused = false; g.hitStop = 0; g.inv = g.sinv = 0;
    g.player = g.santa = C.maxHp;
    UI.hideScreen(); UI.blood(false); UI.reticle(false); Title.show(false); FX.clear();
    In.take('pause'); In.take('confirm');
    G.Turret.clear(); G.Turret.park(Track.marks.park);
    g.mode = 'base'; view = 'base';
    G.Base.startCoop(tutorial);
    hudCoop(true); UI.showHud(true);
    stageTrack('base');
    flyTo(2, 6);
  }
  function heal(n) { g.player = Math.min(C.maxHp, g.player + n); g.santa = Math.min(C.maxHp, g.santa + n); }
  function coopOver(reason) {
    const s = G.Base.coopStats, best = Math.max(s.wave, +read('coopwave', 0)), top = Math.max(Math.floor(g.score), +read('coopscore', 0));
    write('coopwave', best); write('coopscore', top);
    const time = Math.floor(s.time / 60) + ':' + String(Math.floor(s.time % 60)).padStart(2, '0');
    const cell = (value, label) => `<div><b>${value}</b><span>${label}</span></div>`;
    g.mode = 'result'; UI.showHud(false); g.vig = 0; UI.vignette(0);
    Snd.stopLoops(); Snd.music('lose');
    UI.screen({
      tag: 'MULTIPLAYER · ' + reason.toUpperCase().replace(/\.$/, ''), title: 'WAVE ' + Math.max(1, s.wave),
      stats: '<div class="final">' + cell(Math.floor(g.score), 'SCORE') + cell(time, 'TIME SURVIVED') + cell(g.kills, 'ELVES DEFEATED') +
        cell(s.kills[0], 'PLAYER 1 TAKEDOWNS') + cell(s.kills[1], 'PLAYER 2 TAKEDOWNS') + cell(s.presents, 'PRESENTS LOADED') +
        cell(s.builds, 'UPGRADES BUILT') + cell(best, 'BEST WAVE') + cell(top, 'BEST SCORE') + '</div>',
      buttons: [['PLAY AGAIN', () => coopPlay(false)], ['MENU', menu]]
    });
    document.querySelector('.card').classList.add('wide');
  }

  // ---------- asset permissions and credits, read from credits.json ----------
  const safeText = v => String(v == null ? '' : v).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  function creditList(data) {
    return (data.sections || []).map(sec => `<h4>${safeText(sec.heading)}</h4>` + (sec.items || []).map(it => {
      const line = [it.by && 'by ' + it.by, it.license].filter(Boolean).map(safeText).join(' · ');
      const link = /^https?:\/\//i.test(it.link || '') ? `<a href="${safeText(it.link)}" target="_blank" rel="noopener">source ↗</a>` : '';
      return `<div class="credit"><b>${safeText(it.name)}</b><span>${line} ${link}</span>${it.permission ? `<em>${safeText(it.permission)}</em>` : ''}</div>`;
    }).join('')).join('');
  }
  async function credits() {
    g.mode = 'map';
    const open = (title, body) => {
      UI.screen({ tag: '', title, stats: `<div class="credits">${body}</div>`, buttons: [['BACK', menu]] });
      document.querySelector('.card').classList.add('wide');
    };
    open('CREDITS', 'Loading…');
    try {
      const res = await fetch('credits.json', { cache: 'no-cache' });
      if (!res.ok) throw new Error(res.status);
      const data = await res.json();
      if (g.mode === 'map') open(safeText(data.title || 'ASSET PERMISSIONS & CREDITS'), creditList(data));
    } catch (e) {
      console.warn('credits.json', e);
      if (g.mode === 'map') open('CREDITS', location.protocol === 'file:' ? 'This page shows once the game is online: a browser cannot read <b>credits.json</b> from a file on disk.' : 'Could not read <b>credits.json</b>. Check that it is uploaded with the game and has no typing mistakes.');
    }
  }

  // ---------- title and menu ----------
  function title() {
    g.mode = 'title'; view = 'menu';
    UI.hideScreen(); document.body.classList.remove('whiteout'); UI.showHud(false); Title.show(true, true); Title.reveal(); Snd.music('title'); In.take('confirm');
  }
  function menu() {
    G.Base.discard();
    UI.blood(false); Cine.stop(); Snd.stopLoops();
    g.coop = false; hudCoop(false);
    if (worldName !== 'pole') newWorld('pole');
    G.Turret.clear(); G.Base.show(); G.Turret.park(Track.marks.park);
    g.mode = 'menu'; g.paused = false; UI.showHud(false); UI.reticle(false); g.vig = 0; UI.vignette(0);
    In.setTracking(false); view = 'menu';
    Title.show(true, false); Snd.music('title');
    const started = read('started', '0') === '1' || cleared().length > 0;
    const stats = !canSave ? '⚠ Saving is blocked here. Open the game in its own tab.' : '';
    const open = In.state.dev || cleared().includes('europe');
    const two = G.Touch.on ? [] : [['MULTIPLAYER', open ? coopBegin : () => UI.modal('MULTIPLAYER', 'Finish <b>Level 1 · Switzerland</b> to get it.')]];
    const about = ['ASSET PERMISSIONS & CREDITS', credits, { cls: 'minor' }];
    UI.screen({
      art: true, credits: true, stats,
      buttons: started
        ? [['CONTINUE', continueGame], ['NEW GAME', () => confirmWipe('NEW GAME?', newGame)], ...two,
          ['CLEAR SAVE', () => confirmWipe('ERASE ALL?', () => { wipe(); menu(); }), { cls: 'minor' }], about]
        : [['NEW GAME', newGame], ...two, about]
    });
  }
  function confirmWipe(titleText, then) {
    UI.screen({ tag: 'YOUR PROGRESS WILL BE DELETED', title: titleText, buttons: [['KEEP IT', menu], ['YES, ERASE', then]] });
  }

  function headphones() {
    g.mode = 'boot';
    Snd.music('title'); Snd.unlock();          // plays straight away where the browser allows it
    document.body.classList.add('whiteout');
    UI.screen({
      tag: 'FOR THE BEST EXPERIENCE', title: '🎧<br>WEAR HEADPHONES',
      stats: G.Touch.on ? '⚠ Please play on a <b>laptop or computer</b> for the best experience.<br>This game is not built for phones and may have bugs.' : '',
      buttons: [["I'M READY", () => { wantFull = true; goFull(); title(); }]]        // full screen only once the camera is allowed
    });
  }
  // ---------- VR (only if you have a headset) ----------
  function askVR() {
    g.mode = 'boot';
    document.body.classList.add('whiteout');
    UI.screen({
      tag: 'BEFORE WE START', title: '🥽<br>THIS GAME IS MADE FOR VR',
      buttons: [['PLAY WITHOUT VR', askCamera, { cls: 'hero' }], ['PLAY WITH VR', setUpVR]]
    });
  }
  const noVR = why => UI.screen({ tag: 'VR NOT AVAILABLE', title: '🥽', text: why + ' Carrying on without VR.', buttons: [['CONTINUE', askCamera]] });
  async function setUpVR() {
    let found = false;
    try { found = !!navigator.xr && await navigator.xr.isSessionSupported('immersive-vr'); } catch (e) { console.warn(e); }
    if (!found) return noVR('No headset was detected.');
    UI.screen({ tag: 'VR', title: 'LOADING…', buttons: [['PLEASE WAIT', () => {}, { off: true }]] });
    try {
      if (!G.VR) await new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'vr.js?v=17'; s.onload = ok; s.onerror = no; document.body.appendChild(s); });
    } catch (e) { return noVR('The VR files could not be downloaded.'); }
    UI.screen({
      tag: 'HEADSET FOUND', title: '🥽<br>PUT ON YOUR HEADSET',
      text: 'Look to aim · Trigger to choose and bomb · Stick to move',
      buttons: [['ENTER VR', async () => {
        try { await G.VR.enter(loop, () => { last = performance.now(); In.state.fallback = G.Touch.on || In.state.dev; requestAnimationFrame(loop); }); title(); }
        catch (e) { console.warn(e); noVR('VR could not start.'); }
      }], ['SKIP VR', askCamera]]
    });
  }

  // the game waits here until the camera works. A computer cannot play without it.
  const PROBLEMS = {
    nocamera: 'No camera found. Connect one, then try again. (On a phone, just open the game there.)',
    black: 'The camera picture is black. Remove the cover, switch on a light, then try again.',
    denied: 'Camera is blocked. Allow it from the icon in the address bar, close other apps using it, then try again.',
    failed: 'Motion capture could not load. Check your internet and try again.'
  };
  let atGate = false;
  const framed = () => window.self !== window.top;
  const address = () => /^https?:/.test(location.protocol) ? location.href.replace(/^http:/, 'https:') : 'https://thelastelf.yoq.workers.dev/';
  function cameraGate(problem) {
    g.mode = 'boot'; atGate = true;
    UI.screen({
      tag: 'YOUR CAMERA IS THE CONTROLLER',
      title: '📷<br>TURN ON CAMERA',
      text: '💡 Sit in a well-lit room.\n🙂 Head aims  ·  ✊ Fist throws bombs\nNothing is recorded.',
      stats: (problem || 'Press <b>ALLOW</b> in your browser') + (problem && framed() ? `<div class="corner">Still no camera? Press the <b>“open in new tab”</b> button at the <b>bottom right corner</b> of the game window ↘</div><small>or copy this into a new tab:</small><br><input class="addr" readonly value="${address()}" onpointerdown="event.stopPropagation()" onfocus="this.select()">` : ''),
      buttons: !problem ? [['WAITING…', () => {}, { off: true }]]
        : [['TRY AGAIN', askCamera]].concat(framed() ? [['OPEN IN NEW TAB', () => {}, { href: address() }]] : [])
    });
  }
  const passGate = () => { if (!atGate) return; atGate = false; headphones(); };
  let tries = 0;
  async function askCamera() {
    const again = tries++ > 0, inFrame = framed();
    if (!G.Touch.on) cameraGate();
    atGate = true; g.mode = 'boot';
    // inside a frame the request can simply hang with no prompt at all
    const slow = inFrame && again && setTimeout(() => { if (atGate) cameraGate('Still waiting for the camera. Open the game in its own tab.'); }, 8000);
    const result = await In.request();
    clearTimeout(slow);
    if (!atGate) return;                       // developer mode already went past
    if (result === 'ok') return passGate();
    cameraGate(PROBLEMS[result]);
  }
  In.onDev = dev => {
    UI.toast(dev ? '🛠 DEVELOPER MODE: arrows aim, SPACE bombs, K auto-kill, F fast' : 'Developer mode off', 3200);
    if (dev) passGate();
    devPanel(dev);
    if (g.mode === 'map' && reopenMap) reopenMap(); else if (g.mode === 'menu') menu();
  };

  // ---------- developer mode: auto-kill, double speed, jump to any level ----------
  const cheats = { kill: false, fast: false, t: 0, stage: 'base' };
  let panel = null;
  function devPanel(on) {
    if (!panel) {
      panel = document.createElement('div'); panel.id = 'devPanel';
      const row = items => { const d = document.createElement('div'); items.forEach(([text, id, run]) => {
        const b = document.createElement('button'); b.textContent = text; b.dataset.id = id; b.tabIndex = -1;
        b.onpointerdown = e => { e.preventDefault(); e.stopPropagation(); run(); paintPanel(); };
        d.appendChild(b); }); panel.appendChild(d); };
      row([['AUTO-KILL (K)', 'kill', () => cheats.kill = !cheats.kill], ['2X SPEED (F)', 'fast', () => cheats.fast = !cheats.fast]]);
      row([['BASE', 'base'], ['CHASE', 'chase'], ['CITY', 'city'], ['FLY', 'fly']].map(([text, id]) => [text, id, () => cheats.stage = id]));
      row(G.REGIONS.map((r, i) => [String(i + 1), 'L' + i, () => devJump(r)]));
      document.body.appendChild(panel);
    }
    panel.style.display = on ? 'flex' : 'none';
    paintPanel();
  }
  function paintPanel() {
    panel.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.id === cheats.stage || (b.dataset.id === 'kill' && cheats.kill) || (b.dataset.id === 'fast' && cheats.fast)));
  }
  // straight into any stage of any level
  function devJump(r) {
    if (g.mode === 'story' || !worldName) return UI.toast('Let loading and the story finish first');
    G.Audio.init(); UI.hideScreen(); atGate = false;
    const stage = cheats.stage;
    Cine.stop(); Snd.stopLoops(); UI.blood(false); FX.clear(); g.coop = false; hudCoop(false); g.pick = null; dead = null;
    document.getElementById('black').classList.remove('show'); document.body.classList.remove('whiteout');
    write('taught', '1'); pickRegion(r);
    newWorld(stage === 'base' ? 'pole' : r.id);
    next(stage, stage === 'chase' ? { from: chaseFrom() } : {});
  }
  addEventListener('keydown', e => {
    if (!In.state.dev || e.repeat) return;
    if (e.code === 'KeyK') cheats.kill = !cheats.kill;
    else if (e.code === 'KeyF') cheats.fast = !cheats.fast;
    else return;
    if (panel) paintPanel();
    UI.toast('Auto-kill ' + (cheats.kill ? 'ON' : 'off') + ' · 2x speed ' + (cheats.fast ? 'ON' : 'off'), 1400);
  });

  function togglePause() {
    if (!playing(g.mode)) return;
    g.paused = !g.paused;
    if (g.paused) { Snd.stopLoops(); UI.screen({ tag: 'GAME PAUSED', title: 'PAUSED', buttons: [['RESUME', togglePause], ['QUIT', menu]].concat(G.Touch.on ? [['PROBLEM REPORT', () => W.note('Report'), { cls: 'minor' }]] : []) }); }
    else { UI.hideScreen(); In.take('bomb'); In.take('confirm'); }
  }

  const STEPS = { rush: 0, base: 1, chase: 2, city: 3, fly: 4 };
  function hud() {
    const turret = isTurret(g.mode), stage = turret ? G.Turret : G.Base;
    watchBoss(stage.boss);
    UI.hud({
      turret, player: g.player / C.maxHp, santa: g.santa / C.maxHp, score: g.score,
      multi: Math.min(5, 1 + Math.floor(g.combo / 25)), kills: g.kills, coins: G.Base.coins,
      bombs: g.bombs, cap: bombCap(), charge: g.charge, timer: stage.timer, hint: stage.hint,
      label: g.coop ? 'MULTIPLAYER' : g.mode === 'rush' || g.mode === 'base' ? 'NORTH POLE' : `${region().name.toUpperCase()} · LEVEL ${G.REGIONS.indexOf(region()) + 1}`,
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
    if (!(G.VR && G.VR.active)) requestAnimationFrame(loop);
    const real = Math.max(0, (now - last) / 1000);
    let dt = Math.min(0.05, real); last = now;
    In.update(dt, now);
    G.Touch.update(g.paused ? '' : g.mode, !g.paused && isTurret(g.mode));
    Snd.update(dt);
    Title.draw(dt);
    if (In.take('pause')) togglePause();
    if (g.mode === 'story') { Title.updateStory(dt); return; }
    if (g.mode === 'title' && In.take('confirm') && Title.ready) { Snd.play('ui_select'); menu(); }
    UI.menu();
    if (g.paused) { W.renderer.render(scene, camera); return; }
    if (g.hitStop > 0) { g.hitStop -= dt; dt *= 0.15; }
    if (In.state.dev && cheats.fast) dt *= 2;
    g.t += dt; dollT -= dt; popT -= dt;
    if (In.state.dev && cheats.kill && playing(g.mode) && (cheats.t -= dt) <= 0) { cheats.t = 0.25; if (isTurret(g.mode)) G.Turret.zap(); else G.Base.zap(); }

    const mode = g.mode;
    if (playing(mode)) {
      g.inv -= dt; g.sinv -= dt;
      if ((g.comboT -= dt) <= 0) g.combo = 0;
      g.rush -= dt;
      watchBusy();
    }
    if (isTurret(mode)) {
      if ((g.calm += dt) > C.regenDelay) { g.player = Math.min(C.maxHp, g.player + C.regen * hard().regen * dt); g.santa = Math.min(C.maxHp, g.santa + C.regen * hard().regen * dt); }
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

    if (playing(g.mode)) hud(); else UI.calm();
    weather(dt);
    FX.update(dt);
    g.vig = Math.max(0, g.vig - dt * 1.6);
    if (g.mode !== 'cine') UI.vignette(g.vig);
    if (view !== 'death') moveCamera(dt);
    Swarm.begin(); G.Turret.draw(); G.Base.draw(); Cine.draw(); if (dead) Swarm.add(dead.e); Swarm.end();
    W.update(dt, g.t, isTurret(g.mode) ? G.Turret.focus : g.mode === 'base' ? G.Base.focus : null);
    // the title picture hides the 3D world, so skip drawing it
    if (g.mode === 'title' || g.mode === 'boot' || g.mode === 'menu') return;
    W.adapt(real);
    G.Assets.rim.value = G.LOW || W.lite ? 0 : 1;
    if (G.VR && G.VR.active) { G.VR.render(); return; }
    const a = FX.shakeAmt * 0.25 || 0, ox = rand(-a, a), oy = rand(-a, a);
    camera.position.x += ox; camera.position.y += oy;
    W.renderer.render(scene, camera);
    camera.position.x -= ox; camera.position.y -= oy;
    W.check(real);
  }

  addEventListener('contextmenu', e => e.preventDefault());
  addEventListener('resize', () => { if (G.Touch.on && innerHeight > innerWidth && !g.paused) togglePause(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden && !g.paused) togglePause(); });
  // called by the loading screen once everything is in
  function start() {
    G.Quests.apply();
    newWorld('pole'); camera.position.set(0, 30, 60); camera.lookAt(0, 0, 0);
    Title.show(true, false); Title.preload();
    last = performance.now();
    requestAnimationFrame(loop);
    askVR();
  }

  return { start, heal, state: g, diff, hard, region, quick, reward, chargeBomb, screenPos, get blind() { return murk > 0.35 && isTurret(g.mode) && g.mode !== 'rush'; }, get sight() { return murk > 0.1 ? Math.max(30, 1.6 / scene.fog.density) : 1e9; }, bossHp, bossWave, addScore, number, death, hurt, breach, next, map, levelComplete };
})();
