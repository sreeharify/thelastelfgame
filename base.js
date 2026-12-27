// The base defence. Santa loads presents while you hold off the elves coming out of the woods.
G.Base = (() => {
  const T = THREE, C = G.CONFIG, W = G.World, M = G.Models, FX = G.FX, UI = G.UI, In = G.Input, Snd = G.Audio, Track = G.Track, Swarm = G.Swarm;
  const { scene, rand } = W;
  const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
  const BOUNDS = { x0: -52, x1: 22, z0: -30, z1: 30 };
  const SHOP = { x: 4, z: -4 };
  const LOAD = V(-13, 0, 4), SLED = V(-16, 0, 4);     // the sledge stands on the road
  const KINDS = {
    cannon: { name: 'CANNON', make: M.cannon, cost: C.cannonCost },
    mortar: { name: 'MORTAR', make: M.mortar, cost: C.mortarCost }
  };
  // a family tree of defences: building number i uncovers numbers 2i+1 and 2i+2
  const SPOTS = [[-25, 1], [-31, -10], [-31, 12], [-25, -20], [-40, -13], [-40, 15], [-25, 22], [-34, -23], [-47, -21], [-47, -5], [-39, 1], [-47, 8], [-47, 24], [-34, 24], [-6, 17]];
  const depth = i => Math.floor(Math.log2(i + 1));

  const touch = document.body.classList.contains('mobile');
  const env = new T.Group(), hero = M.commander(), santa = M.santa();
  const coins = M.coinPile(hero);
  const enemies = [], loose = [], gifts = [], pads = [], shells = [], flying = [], fx = [];
  let built = false;
  const dropped = new T.InstancedMesh(M.coinGeo, M.coinMat, 1500); dropped.count = 0; dropped.frustumCulled = false; scene.add(dropped);
  const flyCoins = new T.InstancedMesh(M.coinGeo, M.coinMat, 200); flyCoins.count = 0; flyCoins.frustumCulled = false; scene.add(flyCoins);

  // the faint line along the way Santa (or you) should go
  const line = new T.Mesh(new T.PlaneGeometry(0.45, 1), new T.MeshBasicMaterial({ color: 0xffd24a, transparent: true, opacity: 0.35, depthWrite: false }));
  line.geometry.rotateX(-Math.PI / 2);
  // big bouncing arrow over the place to go
  const marker = new T.Group();
  { const m = new T.MeshBasicMaterial({ color: 0x55ffb0 });
    const tip = new T.Mesh(new T.ConeGeometry(1.2, 1.8, 4), m); tip.rotation.x = Math.PI; marker.add(tip);
    const stem = new T.Mesh(new T.BoxGeometry(0.7, 1.6, 0.7), m); stem.position.y = 1.7; marker.add(stem);
    W.glow(0x55ffb0, 6, marker); }

  let aiming = false, heroKick = 0, idle = 0;
  let phase = 'idle', wave = 0, waves = 3, queued = 0, spawnT = 0, restT = 0, fireT = 0, payT = 0, save, ai, tut = null, loaded = 0, warned = 0;

  function load() {
    try { save = JSON.parse(localStorage.getItem('sb_base2')) || null; } catch (e) { save = null; }
    if (!save || !save.pads) save = { coins: C.startCoins, pads: {} };
  }
  const store = () => { try { localStorage.setItem('sb_base2', JSON.stringify(save)); } catch (e) {} };
  const info = p => save.pads[p.id] || (save.pads[p.id] = { level: 0, paid: 0 });
  const known = id => id === 0 || info(pads[(id - 1) >> 1]).level > 0;

  function build() {
    const f = new T.Group(); f.position.set(SHOP.x, 0, SHOP.z); env.add(f);
    const theme = W.theme; W.setTheme('snow');
    f.add(W.house(9, 4.2, 6));
    for (let x = -4.5; x <= 4.5; x += 1) W.glow([0xff4040, 0x40ff70, 0xffd040][Math.abs(Math.round(x + 5)) % 3], 0.8, f, x, 4, 3.5);
    const A = G.Assets;
    A.mesh('treeX', env, 14, 0, -8, 3.6);
    for (const x of [-2.6, 2.6]) A.mesh('nutcracker', env, SHOP.x + x * 2.1, 0, SHOP.z + 4, 2.6);
    for (const x of [-3, 3]) { const l = W.lamp(0xffc46b); l.position.set(SHOP.x + x * 2.4, 0, SHOP.z + 4.5); env.add(l); }
    A.mesh('snowman', env, -4, 0, -9, 2.2).rotation.y = 0.5;
    [['giftA', 12.4, -5.6, 3], ['giftB', 13.4, -5, 2.4], ['giftC', 15.6, -6, 2.6], ['giftB', 10.3, -3.2, 2]].forEach(([n, x, z, s]) => A.mesh(n, env, x, 0, z, s));
    // the woods the elves come from, on the far side of the road
    const woods = [new T.Group(), new T.Group(), new T.Group()], o = new T.Object3D();
    for (let k = 0; k < 3; k++) {
      const geometry = W.merge(W.pine(1, k)), list = [];
      for (let i = 0; i < 75; i++) list.push([rand(-82, -55), rand(-48, 48), rand(0.8, 1.7), rand(0, 6)]);
      const trees = new T.InstancedMesh(geometry, W.mergedMat, list.length); trees.frustumCulled = false;
      list.forEach(([x, z, s, r], i) => { o.position.set(x, -0.3, z); o.scale.setScalar(s); o.rotation.set(0, r, 0); o.updateMatrix(); trees.setMatrixAt(i, o.matrix); });
      env.add(trees);
    }
    W.setTheme(theme === G.THEMES.desert ? 'desert' : 'snow');
    SPOTS.forEach(([x, z], id) => {
      const kind = id % 3 === 2 ? 'mortar' : 'cannon';
      const canvas = document.createElement('canvas'); canvas.width = 256; canvas.height = 96;
      const tex = new T.CanvasTexture(canvas); tex.encoding = T.sRGBEncoding;
      const label = new T.Sprite(new T.SpriteMaterial({ map: tex, depthTest: false }));
      label.scale.set(3.6, 1.35, 1); label.position.set(x, 0.5, z + 3); env.add(label);
      const disc = new T.Mesh(new T.RingGeometry(1.9, 2.3, 28), new T.MeshBasicMaterial({ color: 0xffd24a, transparent: true, opacity: 0.8 }));
      disc.rotation.x = -Math.PI / 2; disc.position.set(x, 0.07, z); env.add(disc);
      pads.push({ id, kind, x, z, canvas, tex, label, disc, model: null, cool: 0, level: -1 });
    });
    // crates of presents, a camp fire
    for (const [x, z] of [[-9, 15], [-20, -16], [2, 14], [-18, 22]]) {
      W.mesh('box', 0x8a5a2c, 1.3, 1.2, 1.3, x, 0.6, z, env).rotation.y = x * 0.3;
      A.mesh('giftA', env, x, 1.2, z, 1.6);
    }
    for (let i = 0; i < 4; i++) W.mesh('cyl', 0x4a2c1a, 0.14, 1.3, 0.14, -0.2, 0.15, 0, env).rotation.set(Math.PI / 2, 0, i * 0.8);
    W.glow(0xff7a20, 3.5, env, -0.2, 0.9, 0); W.glow(0xffd060, 1.6, env, -0.2, 0.6, 0);
    scene.add(env, santa);
    built = true;
  }
  const costOf = (p, level) => Math.round(KINDS[p.kind].cost(level) * (1 + depth(p.id) * 0.5));

  function refresh(p) {
    const shown = known(p.id), d = info(p), cost = costOf(p, d.level), x = p.canvas.getContext('2d');
    p.label.visible = p.disc.visible = shown;
    if (!shown) { if (p.model) { env.remove(p.model); p.model = null; p.level = -1; } return; }
    x.clearRect(0, 0, 256, 96);
    x.fillStyle = 'rgba(8,16,36,.82)'; x.fillRect(0, 0, 256, 96);
    x.textAlign = 'center'; x.fillStyle = '#fff'; x.font = 'bold 28px Arial';
    x.fillText(KINDS[p.kind].name + (d.level ? '  Lv' + d.level : ''), 128, 36);
    x.fillStyle = '#ffd24a'; x.font = 'bold 30px Arial';
    x.fillText((cost - d.paid) + ' coins', 128, 74);
    x.fillStyle = '#55e08a'; x.fillRect(0, 88, 256 * d.paid / cost, 8);
    p.tex.needsUpdate = true;
    if (p.level !== d.level) {
      p.level = d.level;
      if (p.model) { env.remove(p.model); p.model.traverse(o => o.isMesh && o.geometry.dispose()); }
      p.model = d.level ? KINDS[p.kind].make(d.level) : null;
      if (p.model) { p.model.position.set(p.x, 0, p.z); env.add(p.model); }
    }
  }

  const setVisible = v => { env.visible = v; };
  // show the saved base (also used behind the menu and on the way in)
  function show() {
    if (!built) build();
    load(); clear();
    setVisible(true);
    pads.forEach(p => { p.level = -1; });
    pads.forEach(refresh);
    santa.visible = true; santa.userData.gift.visible = false;
    santa.position.copy(LOAD); santa.rotation.set(0, Math.PI / 2, 0);
    M.animSanta(santa, {}, 0);
  }

  function clear() {
    for (const list of [gifts, shells, flying]) { list.forEach(o => scene.remove(o.m)); list.length = 0; }
    enemies.length = 0; loose.length = 0; fx.length = 0; dropped.count = 0; flyCoins.count = 0;
    scene.remove(hero, marker, line);
    phase = 'idle'; tut = null;
  }
  const hide = () => { clear(); setVisible(false); santa.visible = false; };

  function start(tutorial) {
    show();
    scene.add(hero, line);
    hero.position.set(-12, 0, 11);
    phase = 'defend'; wave = 0; waves = G.Game.state.level >= 6 && !G.Game.quick() ? 3 : 2;
    queued = 0; restT = 3; fireT = 0; payT = 0; loaded = 0; warned = 0; dirty = true; toHeroField = null; aiming = false; heroKick = 0; camAt = null;
    tut = tutorial ? { step: 0, t: 0, moved: 0 } : null;
    if (tutorial && save.coins < 16) save.coins = 16;
    ai = { state: 'wait', t: 0, gift: null, walk: 0, scared: false };
    G.Turret.pile.set(0);
    In.setTracking(false);
    coins.set(save.coins);
    UI.banner('PROTECT SANTA!', 'Stay close and guard him while he loads the presents', 3600);
  }

  // ---------- solid things, and finding the way round them ----------
  const PROPS = [[14, -8, 2.3], [-4, -9, 1.1], [-0.2, 0, 0.9], [8.2, 0, 0.9], [-3.2, 0.5, 0.45], [11.2, 0.5, 0.45],
    [-9, 15, 1.1], [-20, -16, 1.0], [2, 14, 1.0], [-18, 22, 1.2]];
  const GW = 75, GH = 61, solid = new Uint8Array(GW * GH);
  let blockers = [], dirty = true, fieldT = 0, toSantaField = null, toHeroField = null;
  function refreshBlockers() {
    dirty = false;
    blockers = PROPS.slice();
    const car = G.Turret.car.position, sled = G.Turret.sled.position;
    for (const z of [-1.7, 0, 1.6]) blockers.push([car.x, car.z + z, 1.5]);
    for (const [z, r] of [[-0.4, 1.5], [1.3, 1.5], [-4.5, 1.4], [-7, 1.4]]) blockers.push([sled.x, sled.z + z, r]);
    for (const p of pads) if (p.model) blockers.push([p.x, p.z, 1.25]);
    for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) {
      const x = BOUNDS.x0 + i, z = BOUNDS.z0 + j;
      let hit = Math.abs(x - SHOP.x) < 5.3 && Math.abs(z - SHOP.z) < 3.8;
      for (let k = 0; !hit && k < blockers.length; k++) { const b = blockers[k]; hit = (x - b[0]) ** 2 + (z - b[1]) ** 2 < (b[2] + 0.55) ** 2; }
      solid[j * GW + i] = hit ? 1 : 0;
    }
  }
  const cell = (x, z) => {
    const i = Math.round(x - BOUNDS.x0), j = Math.round(z - BOUNDS.z0);
    return i < 0 || j < 0 || i >= GW || j >= GH ? -1 : j * GW + i;
  };
  const NEAR = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.4], [1, -1, 1.4], [-1, 1, 1.4], [-1, -1, 1.4]];
  // how far every square of the base is from `goal`, walking round obstacles
  function field(goal) {
    const dist = new Float32Array(GW * GH).fill(1e9), start = cell(goal.x, goal.z);
    if (start < 0) return null;
    const queue = [start]; dist[start] = 0;
    for (let head = 0; head < queue.length; head++) {
      const c = queue[head], i = c % GW, j = (c / GW) | 0;
      for (const [di, dj, cost] of NEAR) {
        const a = i + di, b = j + dj, n = b * GW + a;
        if (a < 0 || b < 0 || a >= GW || b >= GH || (solid[n] && dist[c] > 2.5)) continue;   // may step out of what the goal stands in
        if (di && dj && !solid[c] && (solid[j * GW + a] || solid[b * GW + i])) continue;       // no cutting corners
        if (dist[c] + cost < dist[n] - 0.05) { dist[n] = dist[c] + cost; queue.push(n); }
      }
    }
    return dist;
  }
  // would a body of radius r bump into something on the straight line from a to b?
  function blocked(ax, az, bx, bz, r) {
    const dx = bx - ax, dz = bz - az, len2 = dx * dx + dz * dz || 1;
    for (const [x, z, br] of blockers) {
      const min = br + r;
      if ((bx - x) ** 2 + (bz - z) ** 2 < min * min) continue;             // the goal itself is up against it
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / len2));
      if ((ax + dx * t - x) ** 2 + (az + dz * t - z) ** 2 < min * min) return true;
    }
    for (let k = 1, n = Math.ceil(Math.sqrt(len2)); k < n; k++) {
      if (Math.abs(ax + dx * k / n - SHOP.x) < 4.8 + r && Math.abs(az + dz * k / n - SHOP.z) < 3.3 + r) return true;
    }
    return false;
  }
  // direction to walk: straight if nothing is in the way, else towards the furthest point of the path in sight
  const way = { x: 0, z: 0 };
  function steer(from, goal, dist, r = 0.5) {
    const dx = goal.x - from.x, dz = goal.z - from.z, d = Math.hypot(dx, dz) || 1;
    way.x = dx / d; way.z = dz / d;
    let c = cell(from.x, from.z);
    if (c < 0 || !dist || !blocked(from.x, from.z, goal.x, goal.z, r)) return way;
    let tx = null, tz = null;
    for (let step = 0; step < 7; step++) {
      const i = c % GW, j = (c / GW) | 0;
      let best = dist[c], next = -1;
      for (const [di, dj] of NEAR) {
        const a = i + di, b = j + dj, n = b * GW + a;
        if (a < 0 || b < 0 || a >= GW || b >= GH || dist[n] >= best) continue;
        if (di && dj && (solid[j * GW + a] || solid[b * GW + i])) continue;
        best = dist[n]; next = n;
      }
      if (next < 0) break;
      c = next;
      const x = BOUNDS.x0 + c % GW, z = BOUNDS.z0 + ((c / GW) | 0);
      if (tx !== null && blocked(from.x, from.z, x, z, r)) break;
      tx = x; tz = z;
    }
    if (tx === null) return way;
    const l = Math.hypot(tx - from.x, tz - from.z);
    if (l > 0.01) { way.x = (tx - from.x) / l; way.z = (tz - from.z) / l; }
    return way;
  }
  // nothing walks through anything solid
  function pushOut(p, radius) {
    for (const [x, z, r] of blockers) {
      const dx = p.x - x, dz = p.z - z, min = r + radius, d2 = dx * dx + dz * dz;
      if (d2 >= min * min) continue;
      const d = Math.sqrt(d2) || 0.01;
      p.x = x + dx / d * min; p.z = z + dz / d * min;
    }
  }
  function apart(a, b, min, share) {
    const dx = a.x - b.x, dz = a.z - b.z, d2 = dx * dx + dz * dz;
    if (d2 >= min * min) return;
    const d = Math.sqrt(d2) || 0.01, push = (min - d) / d;
    a.x += dx * push * share; a.z += dz * push * share;
    b.x -= dx * push * (1 - share); b.z -= dz * push * (1 - share);
  }
  const turn = (from, to, rate) => from + Math.atan2(Math.sin(to - from), Math.cos(to - from)) * Math.min(1, rate);

  // stay inside the base and out of the workshop
  function dodgeShop(p, radius) {
    const hx = 4.7 + radius, hz = 3.2 + radius, dx = p.x - SHOP.x, dz = p.z - SHOP.z;
    if (Math.abs(dx) >= hx || Math.abs(dz) >= hz) return false;
    if (hx - Math.abs(dx) < hz - Math.abs(dz)) p.x = SHOP.x + Math.sign(dx || 1) * hx;
    else p.z = SHOP.z + Math.sign(dz || 1) * hz;
    return true;
  }
  function contain(p, radius = 0.6) {
    p.x = Math.max(BOUNDS.x0, Math.min(BOUNDS.x1, p.x));
    p.z = Math.max(BOUNDS.z0, Math.min(BOUNDS.z1, p.z));
    pushOut(p, radius);
    dodgeShop(p, radius);
  }

  // ---------- waves ----------
  function startWave() {
    wave++;
    queued = tut ? 6 : G.Game.quick() ? 8 + wave * 5 : Math.round((12 + wave * 5) * G.Game.hard().count);
    spawnT = 0;
    for (let i = 0; i < 2; i++) addGift();
    UI.banner('WAVE ' + wave + ' / ' + waves, 'They are coming out of the woods', 2200); Snd.play('wave_start');
    if (!tut && G.Game.bossWave()) spawn('grimdall', -56, rand(-12, 12));
  }
  function addGift() {
    const m = M.gift3d(Math.floor(rand(0, 3)), 0.95);
    for (let i = 0; i < 20; i++) { m.position.set(rand(-32, -21), 0.6, rand(-14, 14)); const c = cell(m.position.x, m.position.z); if (c >= 0 && !solid[c]) break; }
    W.glow(0xffe27a, 2.6, m); scene.add(m); gifts.push({ m });
  }
  function spawn(type, x, z) {
    const g = G.Game.state, d = G.ENEMIES[type];
    const hp = type === 'grimdall' ? G.Game.bossHp() : d.hp * G.Game.hard().hp;
    enemies.push({ type, d, pos: V(x, 0, z), hp, max: hp, speed: d.speed * G.Game.diff() * (tut ? 0.65 : 0.85), phase: rand(0, 6), yaw: 0, side: Math.random() < 0.5 ? 1 : -1, cool: 0, lunge: 0 });
  }

  function damage(e, n) {
    if (e.hp <= 0) return;
    e.hp -= n;
    if (e.hp > 0) return;
    const i = enemies.indexOf(e);
    if (i < 0) return;
    enemies.splice(i, 1);
    const at = e.pos.clone();
    G.Game.death(e, at, at.clone().sub(hero.position).setY(0).normalize().multiplyScalar(6).setY(rand(4, 8)));
    const count = e.type === 'grimdall' ? 40 : e.type === 'brute' ? 8 : Math.random() < 0.55 ? 1 : 0;
    const mult = G.Game.region().coins || 1;
    for (let k = 0; k < count * mult; k++) dropCoin(at);
  }
  const roll = v => v * rand(1 - C.damageSpread, 1 + C.damageSpread);
  function splash(point, radius, amount) {
    for (let i = enemies.length - 1; i >= 0; i--) {
      const e = enemies[i];
      if (e && (e.pos.x - point.x) ** 2 + (e.pos.z - point.z) ** 2 < radius * radius) damage(e, roll(amount));
    }
  }

  // ---------- coins ----------
  function dropCoin(at) {
    if (loose.length >= 1500) { save.coins++; return; }
    loose.push({ p: V(at.x, 1, at.z), v: V(rand(-4, 4), rand(5, 9), rand(-4, 4)), age: 0 });
  }
  const o = new T.Object3D();
  function drawCoins(t) {
    dropped.count = loose.length;
    loose.forEach((c, i) => {
      o.position.copy(c.p); o.rotation.set(c.p.y > 0.4 ? c.age * 5 : Math.PI / 2 - 1.2, c.age * 3, 0); o.scale.setScalar(1.5); o.updateMatrix();
      dropped.setMatrixAt(i, o.matrix);
    });
    dropped.instanceMatrix.needsUpdate = true;
  }
  function updateCoins(dt) {
    const goal = hero.position.clone().setY(1.2);
    let got = 0;
    for (let i = loose.length - 1; i >= 0; i--) {
      const c = loose[i]; c.age += dt;
      const d = c.p.distanceTo(goal);
      if (c.age > 0.35 && d < 7) c.p.lerp(goal, Math.min(1, dt * 9));
      else {
        c.v.y -= 20 * dt; c.p.addScaledVector(c.v, dt);
        if (c.p.y < 0.3) { c.p.y = 0.3; c.v.set(0, 0, 0); }
        contain(c.p, 0.3);
      }
      if (d < 1.3 && c.age > 0.35) { loose.splice(i, 1); save.coins++; got++; }
    }
    if (got) { Snd.play('coin'); coins.set(save.coins); }
    drawCoins();
  }

  // stand on a ring: coins leap off your back into it
  function updatePads(dt) {
    payT -= dt;
    for (const p of pads) {
      if (!p.disc.visible) continue;
      const d = info(p), on = Math.hypot(hero.position.x - p.x, hero.position.z - p.z) < 2.5;
      p.disc.material.color.setHex(on ? 0x55ff99 : 0xffd24a);
      if (!on || save.coins <= 0 || payT > 0 || (phase !== 'defend' && phase !== 'board')) continue;
      payT = 0.05;
      const cost = costOf(p, d.level), n = Math.min(save.coins, cost - d.paid, Math.ceil(cost / 30));
      for (let k = 0; k < Math.min(n, 3); k++) {
        const from = coins.top(save.coins - k).multiplyScalar(hero.scale.x).applyQuaternion(hero.quaternion).add(hero.position);
        if (flying.length < 200) fx.push({ from, to: V(p.x, 0.4, p.z), t: -k * 0.08 });
      }
      save.coins -= n; d.paid += n; coins.set(save.coins); Snd.play('coin');
      if (d.paid >= cost) {
        const first = d.level === 0;
        d.level++; d.paid = 0;
        FX.explosion(V(p.x, 0.5, p.z), 0.7); FX.burst(V(p.x, 2, p.z), 0xffd24a, 40, 10, 0.25); Snd.play('build');
        G.Game.addScore(500, V(p.x, 4, p.z), KINDS[p.kind].name + ' Lv' + d.level);
        if (first && pads[p.id * 2 + 1]) { pads.forEach(refresh); UI.toast('🔓 NEW DEFENCE SPOTS FOUND'); }
      }
      refresh(p); store(); dirty = true;
      if (p.level && d.paid === 0) G.Quests.add('builds');
    }
    flyCoins.count = 0;
    for (let i = fx.length - 1; i >= 0; i--) {
      const c = fx[i]; c.t += dt / 0.4;
      if (c.t >= 1) { fx.splice(i, 1); FX.burst(c.to, 0xffd24a, 2, 3, 0.1); continue; }
      const k = Math.max(0, c.t);
      o.position.lerpVectors(c.from, c.to, k).y += Math.sin(k * Math.PI) * 3;
      o.rotation.set(k * 12, 0, 0); o.scale.setScalar(1.7); o.updateMatrix();
      flyCoins.setMatrixAt(flyCoins.count++, o.matrix);
    }
    flyCoins.instanceMatrix.needsUpdate = true;
  }

  const nearest = (from, range) => {
    let best = null, bd = range * range;
    for (const e of enemies) { const d = (e.pos.x - from.x) ** 2 + (e.pos.z - from.z) ** 2; if (d < bd) { bd = d; best = e; } }
    return best;
  };

  function updateDefences(dt) {
    for (const p of pads) {
      if (!p.model) continue;
      const lv = p.level, at = p.model.position, mortar = p.kind === 'mortar';
      p.cool -= dt;
      const range = mortar ? 28 : 18;
      const near = nearest(at, range);
      if (!near) continue;
      if (!mortar) p.model.userData.head.rotation.y = Math.atan2(near.pos.x - at.x, near.pos.z - at.z);
      if (p.cool > 0) continue;
      p.cool = mortar ? 3.6 : 1.0;
      const list = enemies.filter(e => e.pos.distanceTo(at) < range).sort((a, b) => a.pos.distanceToSquared(at) - b.pos.distanceToSquared(at));
      const shots = Math.min(lv, 24), power = lv / shots;          // one shot per barrel
      for (let i = 0; i < shots; i++) {
        const e = list[(i * 3) % list.length];
        if (mortar) {
          if (shells.length > 60) break;
          const m = new T.Mesh(W.geo.sphere, W.mat(0x181a22)); m.scale.setScalar(0.3); scene.add(m);
          shells.push({ m, from: V(at.x, 2, at.z), to: e.pos.clone().add(V(rand(-1.5, 1.5), 0, rand(-1.5, 1.5))), t: -i * 0.06, power });
        } else {
          const hit = e.pos.clone().setY(1);
          if (i < 8) { FX.tracer(V(at.x, 1.6, at.z), hit); FX.puff(hit, 0xff8a20, 2, 0.15); }
          splash(hit, 1.6, 14 * power);
        }
      }
      Snd.play('hit');
    }
    for (let i = shells.length - 1; i >= 0; i--) {
      const s = shells[i]; s.t += dt / 0.9;
      const k = Math.max(0, Math.min(1, s.t));
      s.m.position.lerpVectors(s.from, s.to, k).y += Math.sin(k * Math.PI) * 9;
      if (s.t < 1) continue;
      scene.remove(s.m); shells.splice(i, 1);
      FX.explosion(s.to, 0.45); Snd.play('explosion', 0.4);
      splash(s.to, 2.8, 12 * s.power);
    }
  }

  // ---------- Santa: walk to a present, bend, pick it up, carry it to the sledge ----------
  function threatened(from, to) {
    const dx = to.x - from.x, dz = to.z - from.z, len2 = dx * dx + dz * dz || 1;
    let worst = null, best = 1e9;
    for (const e of enemies) {
      const ex = e.pos.x - from.x, ez = e.pos.z - from.z, d = Math.hypot(ex, ez);
      if (d > 13) continue;
      const k = Math.max(0, Math.min(1, (ex * dx + ez * dz) / len2));
      const off = Math.hypot(ex - dx * k, ez - dz * k);
      if ((d < 3.5 || off < 2.2) && d < best) { best = d; worst = e; }
    }
    return worst;
  }
  function updateBoarding(dt) {
    const t = G.Game.state.t, b = ai.board, spot = V(SLED.x + 2.3, 0, SLED.z + 1);
    b.t += dt;
    if (!b.hop) {
      const d = santa.position.distanceTo(spot);
      if (d > 0.5 && b.t < 9) {
        const w = steer(santa.position, spot, b.field), v = Math.min(5.5, d / dt);
        santa.position.x += w.x * v * dt; santa.position.z += w.z * v * dt;
        santa.rotation.y = turn(santa.rotation.y, Math.atan2(w.x, w.z), dt * 9);
        ai.walk += dt * v * 2;
        M.animSanta(santa, { walk: ai.walk }, t);
        return;
      }
      b.hop = { t: 0, from: santa.position.clone(), quat: santa.quaternion.clone() };
    }
    const h = b.hop; h.t = Math.min(1, h.t + dt / 0.9);
    G.Turret.seatSanta();                              // where and how he ends up
    const k = h.t * h.t * (3 - 2 * h.t), seat = santa.position.clone(), turnTo = santa.quaternion.clone();
    santa.position.lerpVectors(h.from, seat, k).y += Math.sin(k * Math.PI) * 1.6;
    santa.quaternion.slerpQuaternions(h.quat, turnTo, k);
    M.animSanta(santa, { bend: Math.sin(k * Math.PI) * 0.6 }, t);
    if (h.t >= 1) { b.seated = true; Snd.play('santa_hoho'); }
  }
  function updateSanta(dt) {
    const t = G.Game.state.t, u = santa.userData;
    let target = null;
    if (ai.state === 'wait' && gifts.length) {
      ai.gift = gifts.reduce((a, b) => a.m.position.distanceTo(santa.position) < b.m.position.distanceTo(santa.position) ? a : b);
      ai.state = 'go';
    }
    if (ai.state === 'go') target = ai.gift.m.position;
    if (ai.state === 'carry') target = LOAD;
    const how = {};
    const scary = threatened(santa.position, target || santa.position);
    if (scary && ai.state !== 'load') {
      if (!ai.scared && t - warned > 6) { warned = t; Snd.play('santa_scared'); UI.toast('🎅 Santa is scared! Clear his path'); }
      ai.scared = true; how.scared = true; how.carry = ai.state === 'carry';
      santa.rotation.y = Math.atan2(scary.pos.x - santa.position.x, scary.pos.z - santa.position.z);
      if (scary.pos.distanceTo(santa.position) < 4) { santa.position.x -= Math.sin(santa.rotation.y) * 1.3 * dt; santa.position.z -= Math.cos(santa.rotation.y) * 1.3 * dt; }
    } else {
      ai.scared = false;
      if (ai.state === 'go' || ai.state === 'carry') {
        const dx = target.x - santa.position.x, dz = target.z - santa.position.z, d = Math.hypot(dx, dz);
        const v = ai.state === 'carry' ? 6.5 : 7.5;
        if (d > 1.3) {
          const key = cell(target.x, target.z);
          if (ai.key !== key || ai.fieldAge !== fieldT) { ai.key = key; ai.field = field(target); ai.fieldAge = fieldT; }
          const w = steer(santa.position, target, ai.field);
          santa.position.x += w.x * v * dt; santa.position.z += w.z * v * dt;
          santa.rotation.y = turn(santa.rotation.y, Math.atan2(w.x, w.z), dt * 9);
          if (d > 2.2) pushOut(santa.position, 0.75);
          dodgeShop(santa.position, 0.9);
          ai.walk += dt * v * 2; how.walk = ai.walk; how.carry = ai.state === 'carry';
        } else { ai.state = ai.state === 'go' ? 'pick' : 'load'; ai.t = 0; }
      }
      if (ai.state === 'pick') {
        ai.t += dt; how.bend = Math.sin(Math.min(1, ai.t / 1.1) * Math.PI);
        if (ai.t > 0.55 && ai.gift) {
          scene.remove(ai.gift.m); gifts.splice(gifts.indexOf(ai.gift), 1); ai.gift = null;
          u.gift.visible = true; Snd.play('gift_pickup'); FX.burst(santa.position.clone().setY(1.5), 0xffe27a, 10, 4);
        }
        if (ai.t > 1.1) ai.state = 'carry';
        how.carry = ai.t > 0.55;
      }
      if (ai.state === 'load') {
        ai.t += dt; how.carry = ai.t < 0.5;
        santa.rotation.y = -Math.PI / 2;
        if (ai.t >= 0.5 && u.gift.visible) {
          u.gift.visible = false;
          const pile = G.Turret.pile, sled = G.Turret.sled;
          const m = M.gift3d(pile.count % 3, 0.75); m.position.copy(santa.position).setY(2); scene.add(m);
          sled.updateMatrixWorld();
          flying.push({ m, from: m.position.clone(), to: sled.localToWorld(pile.place(pile.count)), t: 0 });
          Snd.play('gift_load');
        }
        if (ai.t > 0.9) ai.state = 'wait';
      }
    }
    M.animSanta(santa, how, t);
    for (let i = flying.length - 1; i >= 0; i--) {
      const f = flying[i]; f.t += dt / 0.6;
      f.m.position.lerpVectors(f.from, f.to, Math.min(1, f.t)).y += Math.sin(Math.min(1, f.t) * Math.PI) * 2.5;
      if (f.t < 1) continue;
      scene.remove(f.m); flying.splice(i, 1);
      G.Turret.pile.set(G.Turret.pile.count + 1); loaded++;
      G.Game.addScore(200, f.to, 'HO HO');
      if (Math.random() < 0.34) Snd.play('santa_hoho');
    }
    gifts.forEach(g => { g.m.rotation.y += dt * 2; });
    pathLine(santa.position, ai.state === 'go' && ai.gift ? ai.gift.m.position : ai.state === 'carry' ? LOAD : null, ai.scared ? 0xff4050 : 0xffd24a);
  }
  function pathLine(a, b, color) {
    line.visible = !!b;
    if (!b) return;
    line.position.set((a.x + b.x) / 2, 0.12, (a.z + b.z) / 2);
    line.scale.z = Math.hypot(b.x - a.x, b.z - a.z);
    line.rotation.y = Math.atan2(b.x - a.x, b.z - a.z);
    line.material.color.setHex(color);
  }

  // every elf goes for whoever is closer, Santa or you
  function updateEnemies(dt) {
    for (const e of enemies) {
      const p = e.pos;
      const toSanta = Math.hypot(santa.position.x - p.x, santa.position.z - p.z), toHero = Math.hypot(hero.position.x - p.x, hero.position.z - p.z);
      const goal = toSanta < toHero ? santa.position : hero.position, d = Math.min(toSanta, toHero) || 0.01;
      const reach = 1.1 + e.d.scale * 0.5, body = 0.3 + e.d.scale * 0.2;
      const w = steer(p, goal, goal === santa.position ? toSantaField : toHeroField, body);
      let tx = w.x, tz = w.z;
      // still caught on a corner? slide sideways for a moment, then try again
      if (!e.was) { e.was = { x: p.x, z: p.z }; e.watch = 0; e.detour = 0; }
      if ((e.watch += dt) > 0.8) {
        if (d > reach * 1.6 && Math.hypot(p.x - e.was.x, p.z - e.was.z) < e.speed * 0.2) { e.detour = 0.8; e.side = -e.side; }
        e.watch = 0; e.was.x = p.x; e.was.z = p.z;
      }
      if (e.detour > 0) {
        e.detour -= dt;
        const x = tx * 0.25 - tz * e.side, z = tz * 0.25 + tx * e.side, l = Math.hypot(x, z) || 1;
        tx = x / l; tz = z / l;
      }
      if (d > reach * 0.8) {
        p.x += tx * e.speed * dt; p.z += tz * e.speed * dt;
        pushOut(p, body);
        if (dodgeShop(p, 0.5)) { p.x += -tz * e.side * e.speed * dt * 1.5; p.z += tx * e.side * e.speed * dt * 1.5; }
        e.phase += dt * e.speed * (e.type === 'grimdall' ? 3.6 : 2.6);
      }
      e.yaw = turn(e.yaw, Math.atan2(tx, tz), dt * 8);
      if (e.type === 'grimdall') {                           // a slow, heavy chop with both axes
        e.cool -= dt;
        if (!e.swing && e.cool <= 0 && d < reach + 1) { e.swing = 1e-3; e.struck = false; Snd.play('boss_attack'); }
        if (e.swing) {
          e.swing += dt / 1.1; e.atk = e.swing;
          if (e.swing > 0.62 && !e.struck) {
            e.struck = true;
            FX.explosion(V(goal.x, 0.5, goal.z), 0.6); FX.shake(0.4);
            if (d < reach + 2.5) G.Game.hurt(toSanta < toHero ? 'santa' : 'player', C.hitDamage * 8);
          }
          if (e.swing >= 1) { e.swing = e.atk = 0; e.cool = 1.4; }
        }
        continue;
      }
      if (e.lunge > 0) { e.lunge -= dt; p.y = Math.sin(Math.max(0, e.lunge) / 0.35 * Math.PI) * 0.8; }
      if ((e.cool -= dt) <= 0 && d < reach) {
        e.cool = 1.6; e.lunge = 0.35;
        FX.puff(V(goal.x, 1.6, goal.z), 0xff2030, 1.8, 0.18);
        G.Game.hurt(toSanta < toHero ? 'santa' : 'player', C.hitDamage * (e.type === 'brute' ? 3 : 1));
      }
    }
  }

  // bodies are solid too
  function crowd() {
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i], r = 0.3 + e.d.scale * 0.22;
      for (let j = i + 1; j < enemies.length; j++) apart(e.pos, enemies[j].pos, r + 0.3 + enemies[j].d.scale * 0.22, 0.5);
      apart(e.pos, hero.position, r + 0.6, 0.85);
      apart(e.pos, santa.position, r + 0.7, 0.9);
    }
    apart(hero.position, santa.position, 1.5, 0.9);
  }

  const STEPS = [(touch ? 'Use the stick' : 'Use the ARROW KEYS') + ' to move · grab the coins', 'Stand on the CANNON ring to build it', 'Stay close to SANTA and guard him'];
  function updateTutorial(dt) {
    tut.t += dt;
    UI.gesture(tut.step === 0 && !touch ? 'move' : null);
    const done = Object.values(save.pads).some(p => p.level > 0);
    const passed = tut.step === 0 ? tut.moved > 12 : tut.step === 1 ? done : loaded >= 1;
    if (tut.step === 1 && !done && save.coins < 4 && !loose.length) { save.coins += 12; coins.set(save.coins); }
    if (passed || (In.take('confirm') && tut.t > 0.5) || tut.t > 14) {
      tut.step++; tut.t = 0; Snd.play('wave_clear');
      if (tut.step >= STEPS.length) { tut = null; UI.gesture(null); }
    }
  }

  function update(dt) {
    const g = G.Game.state;
    if (dirty) refreshBlockers();
    if ((fieldT -= dt) <= 0 || !toHeroField) { fieldT = 0.35; toSantaField = field(santa.position); toHeroField = field(hero.position); }
    const k = In.axis(), move = V(k.x * 0.8 - k.y * 0.6, 0, -k.x * 0.6 - k.y * 0.8);
    const moving = move.lengthSq() > 0.01;
    const l = hero.userData.limbs, swing = moving ? Math.sin(g.t * 16) * 0.9 : 0;
    l[1].rotation.x = -swing; l[3].rotation.x = swing;
    hero.position.y = moving ? Math.abs(Math.sin(g.t * 16)) * 0.1 : 0;
    if (moving) {
      move.normalize();
      hero.position.addScaledVector(move, C.playerSpeed * dt);
      if (tut) tut.moved += C.playerSpeed * dt;
      if (Math.random() < dt * 9) FX.puff(hero.position.clone().setY(0.25), 0xdfeaff, rand(0.5, 0.9), 0.3);
    }
    Snd.loop('run', moving);
    contain(hero.position, 0.7);

    // Which way to face: the nearest elf, unless you are running away from it.
    const foe = phase === 'defend' ? nearest(hero.position, 14) : null;
    if (foe) {
      const d = Math.hypot(foe.pos.x - hero.position.x, foe.pos.z - hero.position.z) || 1;
      const ahead = moving ? (move.x * (foe.pos.x - hero.position.x) + move.z * (foe.pos.z - hero.position.z)) / d : 1;
      if (ahead > 0.15) aiming = true; else if (ahead < -0.15) aiming = false;    // no flickering in between
    } else aiming = false;
    const faceTo = aiming ? Math.atan2(foe.pos.x - hero.position.x, foe.pos.z - hero.position.z) : moving ? Math.atan2(move.x, move.z) : hero.rotation.y;
    hero.rotation.y = turn(hero.rotation.y, faceTo, dt * 10);
    const onTarget = aiming && Math.abs(Math.atan2(Math.sin(faceTo - hero.rotation.y), Math.cos(faceTo - hero.rotation.y))) < 0.3;
    heroKick = Math.max(0, heroKick - dt * 12);
    idle = moving || foe || heroKick ? 0 : idle + dt;
    if (idle > 3) { M.emote(hero, dt); hero.position.y = hero.userData.bounce || 0; }
    else M.holdGun(hero, heroKick);

    if (phase === 'defend') {
      if (tut) updateTutorial(dt);
      if (restT > 0) { if ((restT -= dt) <= 0) startWave(); }
      else {
        if (queued > 0 && (spawnT -= dt) <= 0 && enemies.length < C.swarmBase) {
          const n = Math.min(queued, Math.floor(rand(3, 7))), z = rand(-24, 24);
          spawnT = tut ? 2.5 : 1.1 / G.Game.hard().count; queued -= n;
          const mix = G.Game.region().mix || {};
          for (let i = 0; i < n; i++) {
            const r = Math.random(), type = tut ? 'elf' : r < 0.02 * (mix.brute || 1) * wave / 2 ? 'brute' : r < 0.14 ? 'runner' : r < 0.2 ? 'snowman' : 'elf';
            spawn(type, rand(-60, -55), z + rand(-5, 5));
          }
        }
        // a wave is finished when every elf is gone and its presents are on the sledge
        if (!queued && !enemies.length && !gifts.length && ai.state === 'wait' && !flying.length) {
          G.Game.addScore(1000);
          if (wave >= waves) {
            phase = 'board'; store();
            line.visible = false; ai.board = { t: 0, field: null };
            refreshBlockers(); ai.board.field = field(V(SLED.x + 2.3, 0, SLED.z + 1));
            marker.position.set(SLED.x, 6, SLED.z); scene.add(marker);
            UI.banner('PRESENTS LOADED!', "Go to Santa's sledge", 3600); Snd.play('wave_clear');
          } else { restT = 3; UI.banner('WAVE CLEARED!', 'Spend your coins', 2200); Snd.play('wave_clear'); }
        }
      }
      fireT -= dt;
      const e = onTarget && enemies.includes(foe) ? foe : null;
      Snd.loop('gun', !!e);
      if (e && fireT <= 0) {
        fireT = 1 / C.heroRate; heroKick = 1;
        const to = e.pos.clone().add(V(rand(-0.5, 0.5), e.d.scale, rand(-0.5, 0.5)));
        FX.tracer(hero.position.clone().setY(1.3), to); FX.puff(to, 0xff8a20, rand(1.2, 1.9), 0.13);
        splash(to, C.heroSplash, C.heroDamage); damage(e, C.heroDamage);
      }
      updateSanta(dt);
      updateEnemies(dt);
      crowd();
      updateDefences(dt);
      g.player = Math.min(C.maxHp, g.player + C.regen * G.Game.hard().regen * 0.6 * dt); g.santa = Math.min(C.maxHp, g.santa + C.regen * G.Game.hard().regen * 0.6 * dt);
    } else if (phase === 'board') {
      Snd.loop('gun', false);
      marker.position.y = 6 + Math.sin(g.t * 5) * 0.8; marker.rotation.y += dt * 2;
      pathLine(hero.position, V(SLED.x + 3, 0, SLED.z), 0x55ffb0);
      line.material.opacity = 0.75;
      if (ai.board.seated) G.Turret.seatSanta(); else updateBoarding(dt);
      updateDefences(dt);                       // shells already in the air still land
      if (ai.board.seated && hero.position.distanceTo(V(SLED.x + 3, 0, SLED.z)) < 3.5) { phase = 'go'; Snd.loop('run', false); }
    }
    if (phase !== 'board') line.material.opacity = 0.35;
    updateCoins(dt);
    updatePads(dt);
    if (Math.random() < dt * 5) FX.puff(V(SHOP.x + 2.5 + rand(-0.3, 0.3), 7 + rand(0, 1), SHOP.z), 0x8a93a8, rand(1.2, 2.2), 1.4);   // chimney smoke
    if (Math.random() < dt * 6) FX.puff(V(-0.2 + rand(-0.3, 0.3), 0.8, rand(-0.3, 0.3)), 0xff8a20, rand(0.5, 1), 0.5);
  }

  let camAt = null, camLead = null;
  function pose(out, dt = 0.016) {
    const p = hero.position, t = G.Game.state.t;
    if (!camAt) { camAt = p.clone(); camLead = V(); }
    const k = In.axis(), busy = Math.min(1, enemies.length / 30);
    camLead.lerp(V((k.x * 0.8 - k.y * 0.6) * 2.4, 0, (-k.x * 0.6 - k.y * 0.8) * 2.4), Math.min(1, dt * 2));   // look a little ahead
    camAt.lerp(p, Math.min(1, dt * 5));
    const x = camAt.x + camLead.x, z = camAt.z + camLead.z, zoom = 1 + busy * 0.08;
    out.pos.set(x + 12 * zoom + Math.sin(t * 0.7) * 0.15, 20.5 * zoom + heroKick * 0.05, z + 16.2 * zoom + Math.cos(t * 0.5) * 0.15);
    out.look.set(x, 0, z);
    out.roll = -camLead.x * 0.002; out.fov = 41 + busy * 2;
  }

  return {
    start, show, hide, update, clear, pose, santa, hero, enemies,
    addCoins(n) { if (!save) load(); save.coins += n; store(); if (built) coins.set(save.coins); },
    draw() { enemies.forEach(Swarm.add); },
    board() { Snd.loop('run', false); Snd.loop('gun', false); scene.remove(hero, marker, line); enemies.length = 0; },
    get done() { return phase === 'go'; },
    get boss() { const b = enemies.find(e => e.type === 'grimdall'); return b ? b.hp / b.max : null; },
    get hint() { return phase !== 'defend' ? "GO TO SANTA'S SLEDGE" : tut ? STEPS[tut.step] + '' : 'PROTECT SANTA WHILE HE LOADS THE PRESENTS'; },
    get timer() { return phase === 'defend' ? 'WAVE ' + Math.max(1, wave) + ' / ' + waves : 'BOARD'; },
    get progress() { return waves ? Math.max(0, wave - (queued || enemies.length || gifts.length ? 1 : 0)) / waves : 0; },
    // where Santa is, so the screen can point at him when he is out of view
    get santaAt() { return phase === 'defend' ? santa.position : null; },
    get coins() { load.n = save ? save.coins : 0; return load.n; },
    get focus() { return hero.position; }
  };
})();
