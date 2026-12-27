// The base defence. Santa loads presents while you hold off the elves coming out of the woods.
G.Base = (() => {
  const T = THREE, C = G.CONFIG, W = G.World, M = G.Models, FX = G.FX, UI = G.UI, In = G.Input, Snd = G.Audio, Track = G.Track, Swarm = G.Swarm;
  const { scene, rand } = W;
  const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
  const BOUNDS = { x0: -58, x1: 36, z0: -46, z1: 46 };
  const SHOP = { x: 4, z: -4 };
  const HOME = { bounds: { ...BOUNDS }, load: [-13, 0, 4], sled: [-16, 0, 4] };
  // multiplayer has a village square of its own: the sledge in the middle, woods all round
  const SQUARE = { bounds: { x0: -48, x1: 48, z0: -48, z1: 48 }, load: [3.5, 0, 1], sled: [0, 0, 1], radius: 46 };
  let arena = false, square = null;
  const LOAD = V(-13, 0, 4), SLED = V(-16, 0, 4);     // the sledge stands on the road
  const KINDS = {
    cannon: { name: 'CANNON', make: M.cannon, cost: C.cannonCost },
    mortar: { name: 'MORTAR', make: M.mortar, cost: C.mortarCost }
  };
  // a family tree of defences (at home): building number i uncovers numbers 2i+1 and 2i+2
  const SPOTS = [[-25, 1], [-30, -15], [-30, 17], [-40, -26], [-40, -7], [-40, 9], [-40, 28], [-46, -41], [-50, -28], [-50, -16], [-50, -4], [-50, 8], [-50, 19], [-49, 33], [-44, 42]];
  const LANES = [-38, 14, -14, 40, 0, -27, 27];      // the whole edge of the woods
  let lane = 0;
  const depth = i => Math.floor(Math.log2(i + 1));

  const ring = (n, r, turn) => Array.from({ length: n }, (_, i) => { const a = turn + i / n * Math.PI * 2; return [Math.round(Math.cos(a) * r), Math.round(Math.sin(a) * r)]; });
  const ARENA_SPOTS = [...ring(5, 13, 0.3), ...ring(10, 25, 0)];       // an inner and an outer circle of defences

  const touch = document.body.classList.contains('mobile');
  const padGroup = new T.Group();
  const env = new T.Group(), hero = M.commander(), santa = M.santa();
  const coins = M.coinPile(hero);
  const guard = new T.Mesh(new T.RingGeometry(3.1, 3.4, 36).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ color: 0x55ff88, transparent: true, opacity: 0.55, depthWrite: false }));
  guard.visible = false; scene.add(guard);
  const enemies = [], loose = [], gifts = [], pads = [], shells = [], flying = [], fx = [];
  let built = false;
  // boot prints in the snow: one instanced mesh, the oldest print is reused
  const PRINTS = 90, printAt = new T.Object3D(), walked = new Map();
  const printGeo = new T.CircleGeometry(0.2, 8); printGeo.rotateX(-Math.PI / 2); printGeo.scale(0.75, 1, 1.35);
  const prints = new T.InstancedMesh(printGeo, new T.MeshBasicMaterial({ color: 0x5a76a8, transparent: true, opacity: 0.32, depthWrite: false }), PRINTS);
  prints.frustumCulled = false; prints.count = 0; prints.renderOrder = 1; scene.add(prints);
  let printNext = 0;
  function footprints(walker) {
    prints.visible = !G.LOW && !W.lite;
    if (!prints.visible) return;
    let w = walked.get(walker);
    if (!w) walked.set(walker, w = { x: walker.position.x, z: walker.position.z, side: 1 });
    const dx = walker.position.x - w.x, dz = walker.position.z - w.z, far = Math.hypot(dx, dz);
    if (far < 0.7) return;
    w.x = walker.position.x; w.z = walker.position.z;
    if (far > 4) return;                                  // he was moved, not walking
    w.side = -w.side;
    const yaw = Math.atan2(dx, dz);
    printAt.position.set(w.x + Math.cos(yaw) * 0.22 * w.side, Track.height(w.x, w.z) + 0.07, w.z - Math.sin(yaw) * 0.22 * w.side);
    printAt.rotation.y = yaw; printAt.updateMatrix();
    prints.setMatrixAt(printNext, printAt.matrix);
    printNext = (printNext + 1) % PRINTS;
    prints.count = Math.min(PRINTS, prints.count + 1);
    prints.instanceMatrix.needsUpdate = true;
  }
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

  // the two elves. `keys` is null when one person has every control.
  const one = { h: hero, aiming: false, kick: 0, idle: 0, fireT: 0, keys: null, field: null };
  let two = null, coop = null;
  const team = () => coop ? [one, two] : [one];

  // your assistant: the same elf in blue
  function assistant() {
    const h = M.commander();
    h.traverse(o => {
      if (!o.isMesh || !o.geometry.attributes.color || h.userData.gun === o.parent || h.userData.gun === o.parent.parent) return;
      o.geometry = o.geometry.clone();
      const c = o.geometry.attributes.color;
      for (let i = 0; i < c.count; i++) {
        const r = c.getX(i), g = c.getY(i), b = c.getZ(i);
        if (g > r * 1.25 && g > b) c.setXYZ(i, r, b + (g - b) * 0.25, g);
      }
    });
    return h;
  }
  // name tag and coloured ring, so each player finds their own elf
  function badge(text, color) {
    const canvas = document.createElement('canvas'); canvas.width = 128; canvas.height = 64;
    const x = canvas.getContext('2d');
    x.font = '900 44px Arial'; x.textAlign = 'center'; x.lineWidth = 8; x.strokeStyle = '#081024';
    x.strokeText(text, 64, 48); x.fillStyle = color; x.fillText(text, 64, 48);
    const tex = new T.CanvasTexture(canvas); tex.encoding = T.sRGBEncoding;
    const g = new T.Group();
    const tag = new T.Sprite(new T.SpriteMaterial({ map: tex, depthTest: false })); tag.scale.set(1.8, 0.9, 1); tag.position.y = 3.4; g.add(tag);
    const ring = new T.Mesh(new T.RingGeometry(0.85, 1.1, 24), new T.MeshBasicMaterial({ color, transparent: true, opacity: 0.85 }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.09; g.add(ring);
    return g;
  }
  let badges = null;
  let phase = 'idle', wave = 0, waves = 3, queued = 0, spawnT = 0, restT = 0, payT = 0, save, ai, tut = null, loaded = 0, warned = 0;

  function load() {
    try { save = JSON.parse(localStorage.getItem('sb_base2')) || null; } catch (e) { save = null; }
    if (!save || !save.pads) save = { coins: C.startCoins, pads: {} };
  }
  let pending = false;
  const store = () => { if (!coop) pending = true; };
  function commit() { if (!pending) return; pending = false; try { localStorage.setItem('sb_base2', JSON.stringify(save)); } catch (e) {} }
  const discard = () => { pending = false; };
  const info = p => save.pads[p.id] || (save.pads[p.id] = { level: 0, paid: 0 });
  const known = id => arena || id === 0 || info(pads[(id - 1) >> 1]).level > 0;

  // Santa's backup camp, set up after the main base fell: tents, stores, spare sledges. No walls at all.
  const CAMP = [[13, 11, 2.6], [21, -14, 2.6], [11, -24, 2.6], [18, -1, 2.4], [27, 7, 3], [24, 18, 2], [30, -26, 2], [12, 25, 2.4], [27, -6, 1.2]];
  function buildCamp() {
    const camp = new T.Group(), A = G.Assets;
    const box = (color, sx, sy, sz, x, y, z, parent = camp) => W.mesh('box', color, sx, sy, sz, x, y, z, parent);
    const pole = (x, z, h, color = 0x5a3a20) => W.mesh('cyl', color, 0.12, h, 0.12, x, h / 2, z, camp);
    // canvas tents with a snowy ridge and a lit doorway
    for (const [x, z, color, turn] of [[13, 11, 0xa8262c, -0.5], [21, -14, 0x1f7a44, 0.4], [11, -24, 0x8a6a3a, 0.9]]) {
      const tent = new T.Group(); tent.position.set(x, 0, z); tent.rotation.y = turn; camp.add(tent);
      for (const s of [-1, 1]) {
        box(color, 0.14, 3.6, 4.2, s * 1.15, 1.35, 0, tent).rotation.z = s * 0.72;
        box(0xf2f7ff, 0.2, 1.1, 4.3, s * 0.34, 2.38, 0, tent).rotation.z = s * 0.72;
      }
      box(0x2a1a10, 1.3, 1.7, 0.1, 0, 0.85, -1.9, tent); box(0xffb85a, 0.8, 1.3, 0.1, 0, 0.66, -1.95, tent);
      box(color, 2.2, 1.9, 0.12, 0, 0.95, 2, tent);
      W.glow(0xffa84a, 2.4, tent, 0, 1.3, -2.3);
    }
    // the great tree, taller than anything else here
    A.mesh('treeX', camp, 18, 0, -1, 6.5);
    W.glow(0xffd24a, 6, camp, 18, 11.5, -1);
    for (let i = 0; i < 20; i++) {
      const k = i / 20, a = i * 2.4, r = (1 - k) * 2.5 + 0.35;
      W.glow([0xff4466, 0xffd24a, 0x55ff88, 0x66bbff][i % 4], 0.75, camp, 18 + Math.cos(a) * r, 1.6 + k * 8.6, -1 + Math.sin(a) * r);
    }
    // a second cabin (the workshop) and the spare sledges brought from the old base
    const shed = W.house(8, 4.2, 5); shed.position.set(28, 0, 7); shed.rotation.y = -Math.PI / 2; camp.add(shed);
    for (const [x, z, turn] of [[24, 18, 2.3], [30, -26, 0.7]]) {
      const spare = M.sledge(); spare.position.set(x, 0, z); spare.rotation.y = turn; camp.add(spare);
    }
    // stacks of saved presents
    for (let y = 0; y < 3; y++) for (let i = 0; i < 4 - y; i++) for (let j = 0; j < 3 - y; j++)
      A.mesh(['giftA', 'giftB', 'giftC'][(i + j + y) % 3], camp, 10.6 + i * 1.05 + y * 0.5, y * 0.85, 24 + j * 1.05 + y * 0.5, 2);
    // radio mast: the only line left to the outside
    pole(27, -6, 9, 0x8a94b0);
    for (let y = 2; y < 9; y += 1.6) box(0x8a94b0, 1.5 - y * 0.13, 0.08, 0.08, 27, y, -6);
    W.mesh('sphere', 0xff3040, 0.22, 0.22, 0.22, 27, 9.2, -6, camp, { emissive: 0xff1020 }); W.glow(0xff3040, 3, camp, 27, 9.2, -6);
    // strings of lights from post to post, and pennants
    const posts = [[8, 9], [9, 19], [20, 24], [31, 14], [33, -2], [31, -18], [20, -26], [8, -16]];
    posts.forEach(([x, z], i) => {
      pole(x, z, 3.8);
      box([0xc4161c, 0x1f8a43][i % 2], 0.9, 0.5, 0.05, x + 0.5, 3.5, z);
      const next = posts[i + 1];
      if (next) for (let k = 1; k < 6; k++) {
        const u = k / 6;
        W.glow([0xff4466, 0xffd24a, 0x55ff88][k % 3], 0.55, camp, x + (next[0] - x) * u, 3.7 - Math.sin(u * Math.PI) * 0.8, z + (next[1] - z) * u);
      }
    });
    // the camp sign
    const canvas = document.createElement('canvas'); canvas.width = 512; canvas.height = 160;
    const c = canvas.getContext('2d');
    c.fillStyle = '#6a3f22'; c.fillRect(0, 0, 512, 160); c.strokeStyle = '#ffd24a'; c.lineWidth = 10; c.strokeRect(8, 8, 496, 144);
    c.textAlign = 'center'; c.fillStyle = '#fff4dc'; c.font = 'bold 62px Georgia'; c.fillText("SANTA'S CAMP", 256, 78);
    c.font = 'bold 32px Georgia'; c.fillStyle = '#ffd24a'; c.fillText('BASE No. 2', 256, 128);
    const face = new T.CanvasTexture(canvas); face.encoding = T.sRGBEncoding;
    const sign = new T.Mesh(new T.PlaneGeometry(5.2, 1.62), new T.MeshBasicMaterial({ map: face, side: T.DoubleSide }));
    sign.position.set(2, 3.4, 9.5);
    pole(-0.5, 9.45, 3.4); pole(4.5, 9.45, 3.4);
    for (let i = 0; i < 3; i++) box(0x5a341f, 2.2, 0.35, 0.5, Math.cos(i * 2.1) * 2 - 0.2, 0.3, Math.sin(i * 2.1) * 2).rotation.y = -i * 2.1 + Math.PI / 2;
    // everything solid becomes one mesh, so the camp costs almost nothing to draw
    const baked = new T.Mesh(W.merge(camp), W.mergedMat); baked.castShadow = baked.receiveShadow = true;
    const lights = []; camp.traverse(o => o.isSprite && lights.push(o));
    lights.forEach(o => env.attach(o));
    env.add(baked, sign);
  }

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
      for (let i = 0; i < 95; i++) list.push([rand(-94, -61), rand(-62, 62), rand(0.8, 1.7), rand(0, 6)]);
      const trees = new T.InstancedMesh(geometry, W.mergedMat, list.length); trees.frustumCulled = false;
      list.forEach(([x, z, s, r], i) => { o.position.set(x, Track.height(x, z) - 0.3, z); o.scale.setScalar(s); o.rotation.set(0, r, 0); o.updateMatrix(); trees.setMatrixAt(i, o.matrix); });
      env.add(trees);
    }
    W.setTheme(theme === G.THEMES.desert ? 'desert' : 'snow');
    SPOTS.forEach(([x, z], id) => {
      const kind = id % 3 === 2 ? 'mortar' : 'cannon';
      const canvas = document.createElement('canvas'); canvas.width = 256; canvas.height = 96;
      const tex = new T.CanvasTexture(canvas); tex.encoding = T.sRGBEncoding;
      const label = new T.Sprite(new T.SpriteMaterial({ map: tex, depthTest: false }));
      label.scale.set(3.6, 1.35, 1); label.position.set(x, 0.5, z + 3); padGroup.add(label);
      const disc = new T.Mesh(new T.RingGeometry(1.9, 2.3, 28), new T.MeshBasicMaterial({ color: 0xffd24a, transparent: true, opacity: 0.8 }));
      disc.rotation.x = -Math.PI / 2; disc.position.set(x, 0.07, z); padGroup.add(disc);
      pads.push({ id, kind, x, z, canvas, tex, label, disc, model: null, cool: 0, level: -1 });
    });
    // crates of presents, a camp fire
    for (const [x, z] of [[-9, 15], [-20, -16], [2, 14], [-18, 22]]) {
      W.mesh('box', 0x8a5a2c, 1.3, 1.2, 1.3, x, 0.6, z, env).rotation.y = x * 0.3;
      A.mesh('giftA', env, x, 1.2, z, 1.6);
    }
    // more to walk round, further out
    for (const [x, z, k] of [[-22, -39, 0], [-58, 45, 1], [-4, 34, 2], [22, 22, 0], [24, -26, 1], [-6, -34, 2], [28, 4, 0], [-50, -34, 1]]) {
      const t = W.pine(1.5, k); t.position.set(x, -0.3, z); env.add(t);
    }
    A.mesh('snowman', env, 18, 0, 34, 2.4).rotation.y = 3.6;
    for (let i = 0; i < 4; i++) W.mesh('cyl', 0x4a2c1a, 0.14, 1.3, 0.14, -0.2, 0.15, 0, env).rotation.set(Math.PI / 2, 0, i * 0.8);
    W.glow(0xff7a20, 3.5, env, -0.2, 0.9, 0); W.glow(0xffd060, 1.6, env, -0.2, 0.6, 0);
    buildCamp();
    scene.add(env, padGroup, santa);
    built = true;
  }
  const costOf = (p, level) => Math.round(KINDS[p.kind].cost(level) * (1 + depth(p.id) * 0.5));

  function refresh(p) {
    const shown = known(p.id), d = info(p), cost = costOf(p, d.level), x = p.canvas.getContext('2d');
    p.label.visible = p.disc.visible = shown;
    if (!shown) { if (p.model) { padGroup.remove(p.model); p.model = null; p.level = -1; } return; }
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
      if (p.model) { padGroup.remove(p.model); p.model.traverse(o => o.isMesh && o.geometry.dispose()); }
      p.model = d.level ? KINDS[p.kind].make(d.level) : null;
      if (p.model) { p.model.position.set(p.x, 0, p.z); padGroup.add(p.model); }
    }
  }

  const setVisible = v => { padGroup.visible = v; prints.count = 0; env.visible = v && !arena; if (square) square.visible = v && arena; };
  function buildSquare() {
    square = new T.Group();
    const A = G.Assets;
    A.mesh('treeX', square, -7, 0, -8, 4.2);
    for (const [x, z] of ring(8, 18, 0.4)) { const l = W.lamp(0xffc46b); l.position.set(x, 0, z); square.add(l); }
    [[34, 34], [-34, 34], [34, -34], [-34, -34]].forEach(([x, z]) => { const h = W.house(9, 4.4, 6); h.position.set(x * 1.12, 0, z * 1.12); h.lookAt(0, 0, 0); square.add(h); });
    ring(64, 52, 0).forEach(([x, z], i) => { const t = W.pine(rand(1, 1.8), i % 3); t.position.set(x + rand(-2, 2), Track.height(x, z) - 0.4, z + rand(-2, 2)); square.add(t); });
    ring(24, 47, 0.1).forEach(([x, z], i) => A.mesh(i % 3 ? 'cane' : 'nutcracker', square, x, 0, z, i % 3 ? 4 : 2.4));
    for (const [x, z] of SQUARE_CRATES) { W.mesh('box', 0x8a5a2c, 1.3, 1.2, 1.3, x, 0.6, z, square); A.mesh('giftB', square, x, 1.2, z, 1.6); }
    scene.add(square);
  }
  function layout(wide) {
    arena = wide;
    const L = wide ? SQUARE : HOME;
    Object.assign(BOUNDS, L.bounds); LOAD.set(...L.load); SLED.set(...L.sled);
    GW = BOUNDS.x1 - BOUNDS.x0 + 1; GH = BOUNDS.z1 - BOUNDS.z0 + 1;
    if (wide && !square) buildSquare();
    env.visible = !wide; if (square) square.visible = wide;
    pads.forEach((p, i) => {
      const [x, z] = (wide ? ARENA_SPOTS : SPOTS)[i];
      p.x = x; p.z = z; p.label.position.set(x, 0.5, z + 3); p.disc.position.set(x, 0.07, z);
      if (p.model) { p.model.parent.remove(p.model); p.model = null; }
      p.level = -1;
    });
    dirty = true;
  }
  // show the saved base (also used behind the menu and on the way in)
  function show() {
    if (!built) build();
    if (!pending) load();
    clear();
    layout(false);
    setVisible(true);
    pads.forEach(refresh);
    santa.visible = true; santa.userData.gift.visible = false;
    santa.position.copy(LOAD); santa.rotation.set(0, Math.PI / 2, 0);
    M.animSanta(santa, {}, 0);
  }

  function clear() {
    for (const list of [gifts, shells, flying]) { list.forEach(o => scene.remove(o.m)); list.length = 0; }
    alarm.visible = false; alarmed = -9; FX.clearShots(); enemies.length = 0; loose.length = 0; fx.length = 0; dropped.count = 0; flyCoins.count = 0;
    scene.remove(hero, marker, line);
    if (two) { scene.remove(two.h); badges.forEach(b => scene.remove(b)); }
    coop = null; phase = 'idle'; tut = null; UI.duo(null);
  }
  const hide = () => { clear(); setVisible(false); santa.visible = false; };

  function start(tutorial) {
    show();
    scene.add(hero, line);
    hero.position.set(-12, 0, 11);
    phase = 'defend'; wave = 0; waves = G.Game.state.level >= 6 && !G.Game.quick() ? 3 : 2;
    queued = 0; restT = 3; payT = 0; loaded = 0; warned = 0; dirty = true; toHeroField = null; camAt = null;
    Object.assign(one, { aiming: false, kick: 0, idle: 0, fireT: 0, keys: null, field: null });
    tut = tutorial ? { step: 0, t: 0, moved: 0 } : null;
    if (tutorial && save.coins < 16) save.coins = 16;
    ai = { state: 'wait', t: 0, gift: null, walk: 0, scared: false };
    G.Turret.pile.set(0);
    In.setTracking(false);
    coins.set(save.coins);
    UI.banner('PROTECT SANTA!', '', 2600);
  }

  // ---------- multiplayer ----------
  const DUO = [V(-4, 0, 9), V(1, 0, 9)], DOOR = V(16, 0, 20);
  function gather() {                 // both elves on the field, fresh base, nothing saved
    show();
    if (!two) {
      two = { h: assistant() };
      badges = [badge('P1', '#ffd24a'), badge('P2', '#5fd8ff')];
    }
    coop = { wave: 0, time: 0, kills: [0, 0], builds: 0, giftT: 0, moved: [0, 0], t: 0 };
    save = { coins: C.startCoins + 30, pads: {} };
    layout(true); pads.forEach(refresh);
    G.Turret.sled.position.set(...SQUARE.sled); G.Turret.sled.rotation.set(0, 0, 0);
    G.Turret.car.position.set(10, 0, -5); G.Turret.car.rotation.set(0, 0.6, 0);
    santa.position.copy(LOAD); santa.rotation.set(0, -Math.PI / 2, 0);
    Object.assign(one, { aiming: false, kick: 0, idle: 0, fireT: 0, keys: 'wasd', field: null });
    Object.assign(two, { aiming: false, kick: 0, idle: 0, fireT: 0, keys: 'arrows', field: null });
    scene.add(hero, two.h, ...badges);
    hero.position.copy(DUO[0]); two.h.position.copy(DUO[1]);
    hero.rotation.y = two.h.rotation.y = 0;
    coins.set(save.coins);
    G.Turret.pile.set(0);
    placeBadges();
  }
  const placeBadges = () => team().forEach((p, i) => badges[i].position.set(p.h.position.x, 0, p.h.position.z));
  function walkPose(h, swing, t) {
    const l = h.userData.limbs;
    M.holdGun(h, 0);
    l[1].rotation.x = -swing; l[3].rotation.x = swing;
    h.position.y = Math.abs(swing) * 0.1;
  }
  // the arrival film: the assistant jogs out of the workshop and reports for duty
  function reinforce(t, dt) {
    const h = two.h, k = Math.min(1, t / 3.2);
    h.position.lerpVectors(DOOR, DUO[1], k);
    badges[0].visible = badges[1].visible = false;
    if (k < 1) {
      h.rotation.y = Math.atan2(DUO[1].x - DOOR.x, DUO[1].z - DOOR.z);
      walkPose(h, Math.sin(t * 14) * 0.9, t);
      walkPose(hero, 0, t); hero.rotation.y = turn(hero.rotation.y, Math.atan2(h.position.x - hero.position.x, h.position.z - hero.position.z), dt * 5);
    } else {
      h.position.y = 0;
      const act = t < 4.8 ? 'salute' : t < 6.6 ? 'spin' : 'cheer';
      for (const x of [h, hero]) {
        const u = x.userData, start = act === 'salute' ? 3.2 : act === 'spin' ? 4.8 : 6.6;
        u.act = act; u.actT = Math.min(1.3, t - start);
        M.emote(x, 0.001); x.position.y = u.bounce || 0;
        x.rotation.y = turn(x.rotation.y, 0.55, dt * 4);
      }
    }
  }
  function startCoop(tutorial) {
    gather();
    badges[0].visible = badges[1].visible = true;
    scene.add(line);
    phase = tutorial ? 'duo' : 'defend';
    wave = 0; waves = Infinity; queued = 0; restT = 3; payT = 0; loaded = 0; warned = 0;
    dirty = true; toHeroField = null; camAt = null; tut = null;
    ai = { state: 'wait', t: 0, gift: null, walk: 0, scared: false };
    for (let i = 0; i < 2; i++) addGift();
    In.setTracking(false);
    if (!tutorial) UI.banner('MULTIPLAYER', '', 1800);
  }

  // ---------- solid things, and finding the way round them ----------
  const EXTRA = [
    // pines standing about the field
    ...[[-22, -39], [-58, 45], [-4, 34], [22, 22], [24, -26], [-6, -34], [28, 4], [-50, -34]].map(([x, z]) => [x, z, 1.4]),
    [18, 34, 1.1], [12.4, -5.6, 0.9], [13.4, -5, 0.7], [15.6, -6, 0.8], [10.3, -3.2, 0.6],      // snowman, parcels by the tree
    [-1.46, 0, 0.6], [9.46, 0, 0.6], [-3.2, 0.5, 0.4], [11.2, 0.5, 0.4],                        // nutcrackers and lamps
    ...[[8, 9], [9, 19], [20, 24], [31, 14], [33, -2], [31, -18], [20, -26], [8, -16]].map(([x, z]) => [x, z, 0.35]),    // light posts
    [18, -1, 2.9],                                                                               // the great tree
    // the spare sledges, along their whole length
    ...[[24, 18, 2.3], [30, -26, 0.7]].flatMap(([x, z, a]) => [-7, -4.5, -1.6, 1].map(d => [x + Math.sin(a) * d, z + Math.cos(a) * d, 1.4]))
  ];
  // buildings and the sign are square: [x, z, half width, half depth]
  const BOXES = [[SHOP.x, SHOP.z, 6.85, 3.55], [28, 7, 3.05, 6.1], [2, 9.5, 2.8, 0.4]];       // to the edge of the roofs
  const PROPS = [[14, -8, 2.3], [-4, -9, 1.1], [-0.2, 0, 0.9], [8.2, 0, 0.9], [-3.2, 0.5, 0.45], [11.2, 0.5, 0.45],
    [-9, 15, 1.1], [-20, -16, 1.0], [2, 14, 1.0], [-18, 22, 1.2]];
  const SQUARE_CRATES = [[9, 16], [-17, -6], [18, -12], [-9, 20], [-12, -19]];
  const SQUARE_PROPS = [[-7, -8, 2], ...SQUARE_CRATES.map(([x, z]) => [x, z, 1.1]), ...ring(8, 18, 0.4).map(([x, z]) => [x, z, 0.45]),
    ...[[38, 38], [-38, 38], [38, -38], [-38, -38]].map(([x, z]) => [x, z, 5])];
  let GW = 95, GH = 93;
  const solid = new Uint8Array(101 * 101);
  const inShop = (x, z, pad) => !arena && BOXES.some(([bx, bz, w, d]) => Math.abs(x - bx) < w + pad && Math.abs(z - bz) < d + pad);      // inside any building
  let blockers = [], dirty = true, fieldT = 0, toSantaField = null, toHeroField = null;
  function refreshBlockers() {
    dirty = false;
    blockers = (arena ? SQUARE_PROPS : PROPS.concat(CAMP, EXTRA)).slice();
    const car = G.Turret.car.position, sled = G.Turret.sled.position;
    for (const z of [-1.7, 0, 1.6]) blockers.push([car.x, car.z + z, 1.5]);
    for (const [z, r] of [[-0.4, 1.5], [1.3, 1.5], [-4.5, 1.4], [-7, 1.4]]) blockers.push([sled.x, sled.z + z, r]);
    for (const p of pads) if (p.model) blockers.push([p.x, p.z, 1.25]);
    for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) {
      const x = BOUNDS.x0 + i, z = BOUNDS.z0 + j;
      let hit = inShop(x, z, 0.85);
      for (let k = 0; !hit && k < blockers.length; k++) { const b = blockers[k]; hit = (x - b[0]) ** 2 + (z - b[1]) ** 2 < (b[2] + 0.75) ** 2; }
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
      if (inShop(ax + dx * k / n, az + dz * k / n, r)) return true;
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
    if (arena) return false;
    let hit = false;
    for (const [x, z, w, d] of BOXES) {
      const hx = w + radius - 0.1, hz = d - 0.1 + radius, dx = p.x - x, dz = p.z - z;
      if (Math.abs(dx) >= hx || Math.abs(dz) >= hz) continue;
      if (hx - Math.abs(dx) < hz - Math.abs(dz)) p.x = x + Math.sign(dx || 1) * hx;
      else p.z = z + Math.sign(dz || 1) * hz;
      hit = true;
    }
    return hit;
  }
  function contain(p, radius = 0.6) {
    p.x = Math.max(BOUNDS.x0, Math.min(BOUNDS.x1, p.x));
    p.z = Math.max(BOUNDS.z0, Math.min(BOUNDS.z1, p.z));
    if (arena) { const d = Math.hypot(p.x, p.z); if (d > SQUARE.radius) { p.x *= SQUARE.radius / d; p.z *= SQUARE.radius / d; } }
    pushOut(p, radius);
    dodgeShop(p, radius);
  }

  // ---------- waves ----------
  function startWave() {
    wave++;
    queued = coop ? Math.round((10 + wave * 4) * G.coopScale(wave).count) : tut ? 6 : G.Game.quick() ? 16 + wave * 11 : Math.round((16 + wave * 8) * G.Game.hard().count);
    spawnT = 0;
    if (!coop || gifts.length < 3) for (let i = 0; i < (tut ? 2 : 3); i++) addGift();
    UI.banner(coop ? 'WAVE ' + wave : 'WAVE ' + wave + ' / ' + waves, '', 1800); Snd.play('wave_start');
    if (!tut && (coop ? wave % 5 === 0 : G.Game.bossWave())) { const at = coop ? edge(rand(0, 6.28)) : V(-70, 0, rand(-30, 30)); spawn('grimdall', at.x, at.z); }
  }
  function addGift() {
    const m = M.gift3d(Math.floor(rand(0, 3)), 0.95);
    for (let i = 0; i < 40; i++) {
      if (arena) { const a = rand(0, 6.28), r = rand(9, 36); m.position.set(Math.cos(a) * r, 0.6, Math.sin(a) * r); }
      else m.position.set(rand(-48, 28), 0.6, rand(-38, 38));
      const c = cell(m.position.x, m.position.z), away = Math.hypot(m.position.x - santa.position.x, m.position.z - santa.position.z);
      if (c >= 0 && !solid[c] && away > 10 && away < 38 && gifts.every(g => g.m.position.distanceTo(m.position) > 8)) break;
    }
    W.glow(0xffe27a, 2.6, m); scene.add(m); gifts.push({ m });
  }
  function spawn(type, x, z) {
    const g = G.Game.state, d = G.ENEMIES[type];
    const hp = type === 'grimdall' ? G.Game.bossHp() : d.hp * G.Game.hard().hp;
    const big = !tut && (coop ? wave >= 6 : g.level >= 5) && type !== 'grimdall' && type !== 'snowman' && Math.random() < 0.015 + g.level * 0.004;
    const r = Math.random(), kit = tut || type !== 'elf' ? '' : r < 0.16 ? 'ice' : r < 0.3 ? 'pounce' : r < 0.4 ? 'bomber' : r < 0.46 && g.level >= 3 ? 'volley' : '';
    enemies.push({ type, d: big ? Object.assign({}, d, { scale: d.scale * 1.55, points: d.points * 3 }) : d, big: big ? 1.55 : 0, kit, skill: rand(3, 6), pos: V(x, 0, z), hp: big ? hp * 4 : hp, max: big ? hp * 4 : hp, speed: d.speed * (tut ? 0.65 : 1.22) * G.Game.diff(), phase: rand(0, 6), yaw: 0, side: Math.random() < 0.5 ? 1 : -1, cool: 0, lunge: 0, aim: rand(1.5, 3.5), volley: 3 });
  }

  const edge = a => {                                                   // behind the ring of trees, never through a house
    const q = ((a % 1.5708) + 1.5708) % 1.5708;
    if (Math.abs(q - 0.785) < 0.14) a += 0.29;
    return V(Math.cos(a) * 58, 0, Math.sin(a) * 58);
  };
  const outside = p => arena ? Math.hypot(p.x, p.z) > SQUARE.radius - 1 : p.x < BOUNDS.x0 + 1;
  function damage(e, n, by) {
    if (e.hp <= 0) return;
    e.hp -= n;
    if (e.type === 'grimdall' && G.Game.state.t - (e.bled || 0) > 0.12) {
      e.bled = G.Game.state.t;
      FX.burst(V(e.pos.x, 4, e.pos.z), 0xb00014, 8, 6, 0.26); FX.burst(V(e.pos.x, 3, e.pos.z), 0x5c0008, 4, 4, 0.34);
    }
    if (e.hp > 0) return;
    const i = enemies.indexOf(e);
    if (i < 0) return;
    enemies.splice(i, 1);
    if (coop && by != null) coop.kills[by]++;
    const at = e.pos.clone();
    G.Game.death(e, at, (e.push != null ? V(Math.sin(e.push), 0, Math.cos(e.push)).multiplyScalar(11) : at.clone().sub(hero.position).setY(0).normalize().multiplyScalar(6)).setY(rand(4, 8)));
    const count = e.type === 'grimdall' ? 40 : e.type === 'brute' ? 8 : Math.random() < 0.55 ? 1 : 0;
    const mult = G.Game.region().coins || 1;
    for (let k = 0; k < count * mult; k++) dropCoin(at);
  }
  // thrown the way the shot was travelling, give or take a little
  function knock(e, from) {
    if (e.type === 'grimdall') return;
    const dx = e.pos.x - from.x, dz = e.pos.z - from.z;
    const a = (dx || dz ? Math.atan2(dx, dz) : rand(0, 6.28)) + rand(-0.25, 0.25), heavy = e.type === 'brute' || e.big ? 0.3 : 1;
    e.kx = Math.sin(a) * 9 * heavy; e.kz = Math.cos(a) * 9 * heavy; e.push = a;
    if (e.lunge <= 0 && Math.random() < 0.1 + G.Game.state.level * 0.03) { e.jink = 0.25; e.side = -e.side; }
  }
  const roll = v => v * rand(1 - C.damageSpread, 1 + C.damageSpread);
  function splash(point, radius, amount, by, from) {
    for (let i = enemies.length - 1; i >= 0; i--) {
      const e = enemies[i];
      if (!e || (e.pos.x - point.x) ** 2 + (e.pos.z - point.z) ** 2 >= radius * radius) continue;
      knock(e, from || point);
      damage(e, roll(amount), by);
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
    let got = 0;
    for (let i = loose.length - 1; i >= 0; i--) {
      const c = loose[i]; c.age += dt;
      let goal = null, d = 1e9;
      for (const p of team()) { const g = p.h.position.clone().setY(1.2), away = c.p.distanceTo(g); if (away < d) { d = away; goal = g; } }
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
      const d = info(p), who = team().find(m => Math.hypot(m.h.position.x - p.x, m.h.position.z - p.z) < 2.5), on = !!who;
      p.disc.material.color.setHex(on ? 0x55ff99 : 0xffd24a);
      if (!on || save.coins <= 0 || payT > 0 || (phase !== 'defend' && phase !== 'board')) continue;
      payT = 0.05;
      const cost = costOf(p, d.level), n = Math.min(save.coins, cost - d.paid, Math.ceil(cost / 30));
      for (let k = 0; k < Math.min(n, 3); k++) {
        const from = who === one ? coins.top(save.coins - k).multiplyScalar(hero.scale.x).applyQuaternion(hero.quaternion).add(hero.position) : who.h.position.clone().setY(2);
        if (flying.length < 200) fx.push({ from, to: V(p.x, 0.4, p.z), t: -k * 0.08 });
      }
      save.coins -= n; d.paid += n; coins.set(save.coins); Snd.play('coin');
      if (d.paid >= cost) {
        const first = d.level === 0;
        d.level++; d.paid = 0;
        if (coop) coop.builds++;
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
      p.kick = Math.max(0, (p.kick || 0) - dt * 4);
      const head = p.model.userData.head;
      if (mortar) { head.scale.set(1 + p.kick * 0.12, 1 - p.kick * 0.3, 1 + p.kick * 0.12); }
      else head.position.set(-Math.sin(head.rotation.y) * p.kick * 0.5, 1.5, -Math.cos(head.rotation.y) * p.kick * 0.5);
      const range = mortar ? 28 : 18;
      const near = nearest(at, range);
      if (!near) continue;
      if (!mortar) p.model.userData.head.rotation.y = Math.atan2(near.pos.x - at.x, near.pos.z - at.z);
      if (p.cool > 0) continue;
      p.cool = mortar ? 3.6 : 1.0;
      const list = enemies.filter(e => e.pos.distanceTo(at) < range).sort((a, b) => a.pos.distanceToSquared(at) - b.pos.distanceToSquared(at));
      if (!list.length) continue;                  // e.g. the only one in range is mid-leap
      p.kick = 1; FX.puff(V(at.x + (mortar ? 0 : Math.sin(head.rotation.y) * 1.6), mortar ? 2.4 : 1.7, at.z + (mortar ? 0 : Math.cos(head.rotation.y) * 1.6)), 0xffc060, mortar ? 3 : 2.2, 0.18);
      const shots = Math.min(lv, 24), power = lv / shots;          // one shot per barrel
      for (let i = 0; i < shots; i++) {
        const e = list[(i * 3) % list.length];
        if (mortar) {
          if (shells.length > 60) break;
          const m = new T.Mesh(W.geo.sphere, W.mat(0x181a22)); m.scale.setScalar(0.3); scene.add(m);
          shells.push({ m, from: V(at.x, 2, at.z), to: e.pos.clone().add(V(rand(-1.5, 1.5), 0, rand(-1.5, 1.5))), t: -i * 0.06, power });
        } else {
          if (shells.length > 60) break;
          const m = new T.Mesh(W.geo.sphere, W.mat(0x2a2d36)); m.scale.setScalar(0.38); scene.add(m);
          shells.push({ m, ball: true, from: V(at.x + Math.sin(head.rotation.y) * 1.5, 1.7, at.z + Math.cos(head.rotation.y) * 1.5), to: e.pos.clone().setY(0.8), aim: e, t: -i * 0.09, power });
        }
      }
      Snd.play('hit');
    }
    for (let i = shells.length - 1; i >= 0; i--) {
      const s = shells[i]; s.t += dt / (s.ball ? 0.32 : 0.9);
      const k = Math.max(0, Math.min(1, s.t));
      if (s.ball && s.aim.hp > 0) s.to.set(s.aim.pos.x, 0.8, s.aim.pos.z);
      s.m.position.lerpVectors(s.from, s.to, k).y += Math.sin(k * Math.PI) * (s.ball ? 0.6 : 9);
      s.m.visible = s.t > 0;
      if (s.t < 1) continue;
      scene.remove(s.m); shells.splice(i, 1);
      if (s.ball) { FX.puff(s.to, 0xff8a20, 2.6, 0.18); splash(s.to, 1.6, 14 * s.power, null, s.from); continue; }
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
      if (scary.pos.distanceTo(santa.position) < 4) { santa.position.x -= Math.sin(santa.rotation.y) * 1.3 * dt; santa.position.z -= Math.cos(santa.rotation.y) * 1.3 * dt; pushOut(santa.position, 0.75); dodgeShop(santa.position, 0.9); }
    } else {
      ai.scared = false;
      if (ai.state === 'go' || ai.state === 'carry') {
        const dx = target.x - santa.position.x, dz = target.z - santa.position.z, d = Math.hypot(dx, dz);
        const v = ai.state === 'carry' ? 6.5 : 7.5;
        if (d > 1.3) {
          const key = cell(target.x, target.z);
          if (ai.key !== key || ai.fieldAge !== fieldT) { ai.key = key; ai.field = field(target); ai.fieldAge = fieldT; }
          const w = steer(santa.position, target, ai.field, 0.8);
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
    const hot = ai.state !== 'load' && FX.inRing(santa.position);      // out of the red circle, quickly
    if (hot) {
      const dx = santa.position.x - hot.x, dz = santa.position.z - hot.z, l = Math.hypot(dx, dz);
      const ux = l > 0.3 ? dx / l : 1, uz = l > 0.3 ? dz / l : 0;
      santa.position.x += ux * 6 * dt; santa.position.z += uz * 6 * dt; pushOut(santa.position, 0.75); dodgeShop(santa.position, 0.9);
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

  // whoever is standing inside a blast is hit
  function blast(at, radius, amount) {
    if (Math.hypot(santa.position.x - at.x, santa.position.z - at.z) < radius) G.Game.hurt('santa', amount);
    for (const m of team()) if (Math.hypot(m.h.position.x - at.x, m.h.position.z - at.z) < radius) { G.Game.hurt('player', amount); break; }
  }
  // snowballs, icicles and fire are aimed at where you stand now: keep moving and they miss
  function lob(e, kind, target, spread, time, amount, radius) {
    const from = e.pos.clone().setY(e.d.scale * 1.6), to = target.clone().add(V(rand(-spread, spread), 0, rand(-spread, spread))).setY(0.6);
    const o = FX.throwAt(kind, from, to, time, amount, 1.6);
    if (o) { o.radius = radius; Snd.play(kind === 'fire' ? 'boss_attack' : 'jump'); }
  }

  // a flashing "!" over Santa and a message, whenever an enemy gets near him
  const alarm = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const x = c.getContext('2d'); x.fillStyle = '#ff2b3a'; x.beginPath(); x.arc(32, 32, 30, 0, 7); x.fill();
    x.fillStyle = '#fff'; x.font = '900 46px Arial'; x.textAlign = 'center'; x.fillText('!', 32, 49);
    const tex = new T.CanvasTexture(c); tex.encoding = T.sRGBEncoding;
    const sp = new T.Sprite(new T.SpriteMaterial({ map: tex, depthTest: false })); sp.scale.set(2.2, 2.2, 1); sp.visible = false; scene.add(sp);
    return sp;
  })();
  let alarmed = -9;
  function watchSanta() {
    const t = G.Game.state.t, near = enemies.some(e => Math.hypot(e.pos.x - santa.position.x, e.pos.z - santa.position.z) < 9 + e.d.scale);
    alarm.visible = near && Math.sin(t * 9) > -0.4;
    alarm.position.set(santa.position.x, 5, santa.position.z);
    if (near && t - alarmed > 6) { alarmed = t; UI.toast('⚠️ Enemies are close to SANTA!'); Snd.play('santa_scared'); }
  }

  // Slam: he leaps to where you stand (watch the red circle). Rollout: he curls up and bowls along the line of circles.
  function bigMove(e, dt, goal, d) {
    const p = e.pos, hard = G.Game.state.level >= 2 || coop;
    if (e.special == null) { e.special = 4; e.turns = 0; e.move = null; }
    if (!e.move) {
      if (e.swing || (e.special -= dt) > 0 || d > 40) return false;
      e.move = ['wind', 'quake', 'slam'][e.turns++ % 3]; e.moveT = 0; e.hitAny = false;
      const to = goal.clone().sub(p).setY(0), far = Math.max(1, to.length()); to.normalize();
      e.dir = to; e.yaw = Math.atan2(to.x, to.z);
      UI.banner(e.move === 'slam' ? 'LEAP SLAM!' : e.move === 'quake' ? 'STONE WAVE!' : 'ROLLOUT!', 'Get out of the red circles', 1200); Snd.play('boss_roar');
      if (e.move === 'quake') {
        const base = Math.atan2(to.x, to.z);
        for (const turnBy of hard ? [-0.55, 0, 0.55] : [0]) for (let k = 1; k <= 7; k++) FX.ring(V(p.x + Math.sin(base + turnBy) * k * 3, 0, p.z + Math.cos(base + turnBy) * k * 3), 1.8, 0.75 + k * 0.12, (at, r) => smash(at, r, 12));
      } else
      if (e.move === 'slam') {
        e.from = p.clone(); e.to = p.clone().addScaledVector(to, Math.min(far, 18));
        FX.ring(e.to, 6.5, 1.1, (at, r) => { FX.shake(0.8); FX.explosion(at, 1.3); Snd.play('explosion'); blast(at, r, 16); if (hard) FX.ring(at, 11, 0.7, (a, rr) => { FX.shake(0.4); blast(a, rr, 9); }); });
      } else for (let k = 1; k <= 4; k++) FX.ring(p.clone().addScaledVector(to, k * 5), 2.4, 0.9 + k * 0.14, () => {});
      return true;
    }
    e.moveT += dt;
    if (e.move === 'quake') {
      p.y = Math.sin(Math.min(1, e.moveT / 0.7) * Math.PI) * 3;
      if (e.moveT > 1.1) { p.y = 0; e.move = null; e.special = hard ? 5.5 : 8; }
    } else if (e.move === 'wind') {
      e.roll = (e.roll || 0) + dt * (4 + e.moveT * 14);
      if (e.moveT > 0.95) { e.move = 'roll'; e.moveT = 0; }
    } else if (e.move === 'roll') {
      e.roll += dt * 18;
      p.x += e.dir.x * 17 * dt; p.z += e.dir.z * 17 * dt; contain(p, 1.2);
      FX.puff(p.clone().setY(0.5), W.theme.flake, rand(1.5, 3), 0.4);
      if (!e.hitAny && (Math.hypot(p.x - santa.position.x, p.z - santa.position.z) < 2.8 || team().some(m => Math.hypot(p.x - m.h.position.x, p.z - m.h.position.z) < 2.8))) {
        e.hitAny = true; FX.shake(0.7); Snd.play('explosion', 0.6); blast(p, 3, 18);
      }
      if (e.moveT > 1.4) { e.move = null; e.roll = 0; e.special = hard ? 5.5 : 8; }
    } else {
      const k = Math.min(1, e.moveT / 1.1);
      p.lerpVectors(e.from, e.to, k); p.y = Math.sin(k * Math.PI) * 6;
      if (k >= 1) { p.y = 0; contain(p, 1.2); e.move = null; e.special = hard ? 5.5 : 8; }
    }
    return true;
  }

  function smash(at, r, amount) {
    for (let i = 0; i < 9; i++) { const a = i * 0.7, d = i ? r * (0.3 + (i % 3) * 0.25) : 0; FX.stone(V(at.x + Math.cos(a) * d, 0, at.z + Math.sin(a) * d), 0.9); }
    FX.shake(0.25); Snd.play('explosion', 0.4); blast(at, r, amount);
  }

  // every elf goes for whoever is closer, Santa or you
  function updateEnemies(dt) {
    for (const e of enemies) {
      const p = e.pos;
      if (outside(p)) {                                     // still in the woods: walk out between the trees first
        const gx = arena ? -p.x : 1, gz = arena ? -p.z : 0, l = Math.hypot(gx, gz) || 1, pace = Math.max(3, e.speed * 2);
        p.x += gx / l * pace * dt; p.z += gz / l * pace * dt;
        if (e.kx || e.kz) e.kx = e.kz = 0;
        e.yaw = Math.atan2(gx, gz); e.phase += dt * pace * 2.6; continue;
      }
      const toSanta = Math.hypot(santa.position.x - p.x, santa.position.z - p.z);
      let near = one, toHero = 1e9;
      for (const m of team()) { const away = Math.hypot(m.h.position.x - p.x, m.h.position.z - p.z); if (away < toHero) { toHero = away; near = m; } }
      const goal = toSanta < toHero ? santa.position : near.h.position, d = Math.min(toSanta, toHero) || 0.01;
      const reach = 1.1 + e.d.scale * 0.5, body = 0.3 + e.d.scale * 0.2;
      const w = steer(p, goal, goal === santa.position ? toSantaField : near.field, body);
      let tx = w.x, tz = w.z;
      // they weave as they come, and hop aside when hit
      if (e.type !== 'grimdall' && d > 4) {
        const sway = e.jink > 0 ? 2.6 * e.side : Math.sin(G.Game.state.t * 3 + e.phase * 0.15 + (e.seed || (e.seed = rand(0, 6)))) * (e.type === 'brute' ? 0.25 : 0.7);
        if (e.jink > 0) e.jink -= dt;
        const x = tx - tz * sway, z = tz + tx * sway, l = Math.hypot(x, z) || 1;
        tx = x / l; tz = z / l;
      }
      if (e.kx || e.kz) {
        p.x += e.kx * dt; p.z += e.kz * dt; const k = Math.min(1, dt * 7); e.kx *= 1 - k; e.kz *= 1 - k;
        if (Math.abs(e.kx) + Math.abs(e.kz) < 0.3) e.kx = e.kz = 0;
        pushOut(p, body);
      }
      if (e.dash > 0) {                                    // mid-charge: straight on, very fast
        e.dash -= dt; p.x += e.dx * 17 * dt; p.z += e.dz * 17 * dt; contain(p, body);
        FX.puff(p.clone().setY(0.4), W.theme.flake, 1, 0.25);
        if (!e.bit && d < reach + 0.6) { e.bit = true; G.Game.hurt(toSanta < toHero ? 'santa' : 'player', 6); }
        e.phase += dt * 22; continue;
      }
      if (!tut && e.type !== 'grimdall' && (e.skill -= dt) <= 0 && d < 15) {
        e.skill = rand(4, 7);
        if (e.type === 'runner' && d > 4) {                // a marked charge: step off the line
          const ux = (goal.x - p.x) / d, uz = (goal.z - p.z) / d;
          for (let k = 1; k <= 3; k++) FX.ring(V(p.x + ux * k * 3, 0, p.z + uz * k * 3), 1.3, 0.55 + k * 0.08, () => {});
          e.wind = 0.6; e.dx = ux; e.dz = uz;
        } else if (e.kit === 'pounce' && d > 3 && d < 10) {
          e.leap = { from: p.clone(), to: goal.clone().setY(0), t: 0 };
          FX.ring(e.leap.to, 2.2, 0.75, (at, r) => blast(at, r, 8));
        } else if (e.kit === 'bomber') {
          e.lunge = 0.35;
          FX.ring(goal.clone().add(V(rand(-1, 1), 0, rand(-1, 1))), 3.2, 1.3, (at, r) => { FX.explosion(at, 0.9); Snd.play('explosion', 0.4); blast(at, r, 12); });
          lob(e, 'fire', goal, 0.4, 1.3, 0, 0.1);
        } else if (e.kit === 'volley' || e.type === 'snowman' && G.Game.state.level >= 2) {
          for (let i = -1; i <= 1; i++) lob(e, e.type === 'snowman' ? 'snow' : 'ice', goal.clone().add(V(i * 2.6 * (goal.z - p.z) / d, 0, -i * 2.6 * (goal.x - p.x) / d)), 0.2, d / 12 + 0.35, 4, 1.4);
        }
      }
      if (e.wind > 0) { e.wind -= dt; e.yaw = Math.atan2(e.dx, e.dz); if (e.wind <= 0) { e.dash = 0.5; e.bit = false; Snd.play('jump'); } continue; }
      if (e.leap) {
        const k = Math.min(1, (e.leap.t += dt / 0.75));
        p.lerpVectors(e.leap.from, e.leap.to, k); p.y = Math.sin(k * Math.PI) * 3.5;
        if (k >= 1) { p.y = 0; e.leap = null; contain(p, body); }
        continue;
      }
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
      // some keep their distance and throw
      const ranged = !tut && (e.type === 'snowman' || e.kit === 'ice'), far = e.type === 'snowman' ? 11 : 8;
      if (ranged && d < far + 3 && (e.aim -= dt) <= 0) {
        e.aim = rand(2.4, 3.6); e.lunge = 0.3;
        lob(e, e.type === 'snowman' ? 'snow' : 'ice', goal, 0.5, d / 11 + 0.25, e.type === 'snowman' ? 8 : 5, 1.5);
      }
      if (d > (ranged ? far : reach * 0.8)) {
        p.x += tx * e.speed * dt; p.z += tz * e.speed * dt;
        pushOut(p, body);
        if (dodgeShop(p, 0.5)) { p.x += -tz * e.side * e.speed * dt * 1.5; p.z += tx * e.side * e.speed * dt * 1.5; }
        e.phase += dt * e.speed * (e.type === 'grimdall' ? 3.6 : 2.6);
      }
      e.yaw = turn(e.yaw, Math.atan2(tx, tz), dt * 8);
      if (e.type === 'grimdall') {                           // a slow, heavy chop with both axes
        e.cool -= dt;
        if (bigMove(e, dt, goal, d)) continue;
        const level = G.Game.state.level, rage = e.hp < e.max * 0.5 ? 0.6 : 1;
        if ((e.aim -= dt) <= 0 && d > reach) {                 // fire: one ball at first, a fan of them later
          e.aim = (level >= 2 ? 3.2 : 4.5) * rage;
          const n = level >= 10 ? 6 : level >= 2 ? Math.min(5, 1 + Math.ceil(level / 2)) : 1;
          for (let i = 0; i < n; i++) lob(e, 'fire', (i % 2 ? near.h.position : goal).clone().add(V((i - (n - 1) / 2) * 0.8, 0, (i - (n - 1) / 2) * 2.4)), 0.4, 1.6, 7, 1.8);
        }
        if (level >= 3 && (e.volley -= dt) <= 0 && d < 16) {   // the ground erupts under you both
          e.volley = 7 * rage;
          for (const who of [santa.position, ...team().map(m => m.h.position)]) FX.ring(who, 4.2, 1.15, (at, r) => { FX.shake(0.4); Snd.play('explosion', 0.5); blast(at, r, 11); });
        }
        if (!e.swing && e.cool <= 0 && d < reach + 1) { e.swing = 1e-3; e.struck = false; Snd.play('boss_attack'); }
        if (e.swing) {
          e.swing += dt / 1.1; e.atk = e.swing;
          if (e.swing > 0.62 && !e.struck) {
            e.struck = true;
            FX.explosion(V(goal.x, 0.5, goal.z), 0.6); FX.shake(0.4);
            if (d < reach + 2.5) G.Game.hurt(toSanta < toHero ? 'santa' : 'player', 13);
          }
          if (e.swing >= 1) { e.swing = e.atk = 0; e.cool = 1.4; }
        }
        continue;
      }
      // golems also smash the ground from a distance: a line of stones runs at you
      if (e.type === 'brute' && !tut && d > 5 && d < 16 && (e.quake = (e.quake == null ? 2 : e.quake) - dt) <= 0) {
        e.quake = rand(4.5, 6.5); e.lunge = 0.35;
        const ux = (goal.x - p.x) / d, uz = (goal.z - p.z) / d;
        for (let k = 1; k <= 5; k++) FX.ring(V(p.x + ux * k * 2.8, 0, p.z + uz * k * 2.8), 1.7, 0.55 + k * 0.14, (at, r) => smash(at, r, 10));
      }
      if (e.lunge > 0) { e.lunge -= dt; p.y = Math.sin(Math.max(0, e.lunge) / 0.35 * Math.PI) * 0.8; }
      if ((e.cool -= dt) <= 0 && d < reach) {
        e.cool = e.type === 'brute' ? 2.6 : e.type === 'runner' ? 0.9 : 1.4; e.lunge = 0.35;
        if (e.type === 'brute' && !tut) {                    // golems pound the ground: step out of the ring
          FX.ring(p.clone().lerp(goal, 0.8), 3.8, 0.9, (at, r) => { smash(at, r, 17); });
        } else {
          FX.puff(V(goal.x, 1.6, goal.z), 0xff2030, 1.8, 0.18);
          G.Game.hurt(toSanta < toHero ? 'santa' : 'player', tut ? 1.5 : e.type === 'runner' ? 3 : e.type === 'snowman' ? 6 : 5);
        }
      }
    }
  }

  // bodies are solid too
  function crowd() {
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i], r = 0.3 + e.d.scale * 0.22;
      if (e.move) continue;
      for (let j = i + 1; j < enemies.length; j++) apart(e.pos, enemies[j].pos, r + 0.3 + enemies[j].d.scale * 0.22, 0.5);
      for (const m of team()) apart(e.pos, m.h.position, r + 0.6, 0.85);
      apart(e.pos, santa.position, r + 0.7, 0.9);
    }
    for (const m of team()) apart(m.h.position, santa.position, 1.5, 0.9);
    if (coop) apart(hero.position, two.h.position, 1.4, 0.5);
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

  // walking and facing for one elf. Returns the elf it may shoot, if any.
  function drive(m, dt, index) {
    const g = G.Game.state, h = m.h;
    const k = In.axis(m.keys), move = V(k.x * 0.8 - k.y * 0.6, 0, -k.x * 0.6 - k.y * 0.8);
    const moving = move.lengthSq() > 0.01;
    const l = h.userData.limbs, swing = moving ? Math.sin(g.t * 16 + index) * 0.9 : 0;
    l[1].rotation.x = -swing; l[3].rotation.x = swing;
    h.position.y = moving ? Math.abs(Math.sin(g.t * 16 + index)) * 0.1 : 0;
    if (moving) {
      move.normalize();
      h.position.addScaledVector(move, C.playerSpeed * dt);
      if (tut) tut.moved += C.playerSpeed * dt;
      if (coop) coop.moved[index] += C.playerSpeed * dt;
      if (Math.random() < dt * 9) FX.puff(h.position.clone().setY(0.25), 0xdfeaff, rand(0.5, 0.9), 0.3);
    }
    contain(h.position, 0.7);

    // Which way to face: the nearest elf, unless you are running away from it.
    const foe = phase === 'defend' ? nearest(h.position, 14) : null;
    if (foe) {
      const d = Math.hypot(foe.pos.x - h.position.x, foe.pos.z - h.position.z) || 1;
      const ahead = moving ? (move.x * (foe.pos.x - h.position.x) + move.z * (foe.pos.z - h.position.z)) / d : 1;
      if (ahead > 0.15) m.aiming = true; else if (ahead < -0.15) m.aiming = false;    // no flickering in between
    } else m.aiming = false;
    const faceTo = m.aiming ? Math.atan2(foe.pos.x - h.position.x, foe.pos.z - h.position.z) : moving ? Math.atan2(move.x, move.z) : h.rotation.y;
    h.rotation.y = turn(h.rotation.y, faceTo, dt * 10);
    const onTarget = m.aiming && Math.abs(Math.atan2(Math.sin(faceTo - h.rotation.y), Math.cos(faceTo - h.rotation.y))) < 0.3;
    m.kick = Math.max(0, m.kick - dt * 12);
    m.idle = moving || foe || m.kick ? 0 : m.idle + dt;
    if (m.idle > 3) { M.emote(h, dt); h.position.y = h.userData.bounce || 0; }
    else M.holdGun(h, m.kick);
    m.moving = moving;
    return onTarget ? foe : null;
  }
  function shoot(m, foe, dt, index) {
    m.fireT -= dt;
    const e = foe && enemies.includes(foe) ? foe : null;
    if (e && m.fireT <= 0) {
      m.fireT = 1 / C.heroRate; m.kick = 1;
      const to = e.pos.clone().add(V(rand(-0.5, 0.5), e.d.scale, rand(-0.5, 0.5)));
      FX.tracer(m.h.position.clone().setY(1.3), to); FX.puff(to, 0xff8a20, rand(1.2, 1.9), 0.13);
      splash(to, C.heroSplash, C.heroDamage, index, m.h.position); knock(e, m.h.position); damage(e, C.heroDamage, index);
    }
    return !!e;
  }

  function update(dt) {
    const g = G.Game.state;
    guard.visible = false;
    for (const m of team()) footprints(m.h);
    footprints(santa);
    FX.updateRings(dt);
    FX.updateShots(dt, o => blast(o.pos, o.radius || 1.5, o.dmg));
    if (dirty) refreshBlockers();
    if ((fieldT -= dt) <= 0 || !toHeroField) {
      fieldT = 0.35; toSantaField = field(santa.position);
      for (const m of team()) m.field = field(m.h.position);
      toHeroField = one.field;
    }
    const before = team().map(m => m.h.position.clone());
    const sights = team().map((m, i) => drive(m, dt, i));
    Snd.loop('run', team().some(m => m.moving));
    if (coop) {
      placeBadges();
      if (phase !== 'duo') coop.time += dt;
    }

    if (phase === 'duo') {                        // show both players their keys before anything attacks
      coop.t += dt;
      const ready = coop.moved.map(v => v > 7);
      UI.duo(ready);
      if ((ready[0] && ready[1] && coop.t > 2.5) || (In.take('confirm') && coop.t > 1) || coop.t > 30) {
        phase = 'defend'; restT = 2.5; UI.duo(null);
        UI.banner('PROTECT SANTA!', 'They come from every side', 2600); Snd.play('wave_clear');
      }
    }
    if (phase === 'defend') {
      if (tut) updateTutorial(dt);
      // staying by Santa's side patches you both up (the green circle shows it is working)
      const near = !coop && !tut && Math.hypot(one.h.position.x - santa.position.x, one.h.position.z - santa.position.z) < 7;
      if (near) G.Game.reward(5 * dt);
      guard.visible = near; if (near) guard.position.set(santa.position.x, santa.position.y + 0.12, santa.position.z);
      if (restT > 0) { if ((restT -= dt) <= 0) { startWave(); if (coop) coop.wave = wave; } }
      else {
        if (coop && gifts.length < 3 && (coop.giftT -= dt) <= 0) { coop.giftT = 6; addGift(); }
        if (queued > 0 && (spawnT -= dt) <= 0 && enemies.length < C.swarmBase) {
          const n = Math.min(queued, Math.floor(rand(3, 7))), side = rand(0, 6.28);
          spawnT = tut ? 2.5 : 1.1 / G.Game.hard().count; queued -= n; lane += 3;
          const mix = G.Game.region().mix || {};
          for (let i = 0; i < n; i++) {
            const r = Math.random(), type = tut ? 'elf' : r < 0.02 * (mix.brute || 1) * wave / 2 ? 'brute' : r < 0.14 ? 'runner' : r < 0.2 ? 'snowman' : 'elf';
            if (coop) { const at = edge(side + rand(-0.16, 0.16)); spawn(type, at.x, at.z); }
            else spawn(type, rand(-78, -66), Math.max(-44, Math.min(44, LANES[(lane + i) % LANES.length] + rand(-5, 5))));
          }
        }
        // multiplayer goes on for ever: clear the elves and the next, bigger wave comes
        if (coop) {
          if (!queued && !enemies.length && wave > 0) {
            G.Game.addScore(1000 * wave); G.Game.heal(20);
            restT = 4; save.coins += 8; coins.set(save.coins);
            UI.banner('WAVE ' + wave + ' CLEARED!', '', 1800); Snd.play('wave_clear');
          }
        }
        // a wave is finished when every elf is gone and its presents are on the sledge
        else if (!queued && !enemies.length && !gifts.length && ai.state === 'wait' && !flying.length) {
          G.Game.addScore(1000);
          if (wave >= waves) {
            phase = 'board'; store(); alarm.visible = false;
            line.visible = false; ai.board = { t: 0, field: null };
            refreshBlockers(); ai.board.field = field(V(SLED.x + 2.3, 0, SLED.z + 1));
            marker.position.set(SLED.x, 6, SLED.z); scene.add(marker);
            UI.banner('PRESENTS LOADED!', '', 2600); Snd.play('wave_clear');
          } else { restT = 3; G.Game.heal(10); UI.banner('WAVE CLEARED!', '', 1800); Snd.play('wave_clear'); }
        }
      }
      Snd.loop('gun', team().map((m, i) => shoot(m, sights[i], dt, i)).some(Boolean));
      updateSanta(dt);
      updateEnemies(dt);
      watchSanta();
      crowd();
      updateDefences(dt);
      if ((g.calm += dt) > C.regenDelay) { g.player = Math.min(C.maxHp, g.player + C.regen * G.Game.hard().regen * dt); g.santa = Math.min(C.maxHp, g.santa + C.regen * G.Game.hard().regen * dt); }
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

  let camAt = null, camLead = null, camZoom = 1;
  function pose(out, dt = 0.016) {
    const t = G.Game.state.t;
    const p = coop ? hero.position.clone().add(two.h.position).multiplyScalar(0.5) : hero.position;
    const apartBy = coop ? Math.hypot(hero.position.x - two.h.position.x, hero.position.z - two.h.position.z) : 0;
    if (!camAt) { camAt = p.clone(); camLead = V(); camZoom = 1; }
    const k = In.axis(coop ? 'none' : undefined), busy = Math.min(1, enemies.length / 30);
    camLead.lerp(V((k.x * 0.8 - k.y * 0.6) * 2.4, 0, (-k.x * 0.6 - k.y * 0.8) * 2.4), Math.min(1, dt * 2));   // look a little ahead
    camAt.lerp(p, Math.min(1, dt * 5));
    let fit = 1;
    if (coop) {                     // far enough back for both, however far apart they are
      const dx = two.h.position.x - hero.position.x, dz = two.h.position.z - hero.position.z;
      const across = Math.abs(dx * 0.804 - dz * 0.595), along = Math.abs(dx * 0.595 + dz * 0.804);
      fit = Math.max(1.12, along / 17 + 0.2, across / (14 * Math.max(1, G.World.camera.aspect)) + 0.2);
    }
    camZoom += (fit - camZoom) * Math.min(1, dt * 3);
    const x = camAt.x + camLead.x, z = camAt.z + camLead.z, zoom = camZoom * (1 + busy * 0.08);
    out.pos.set(x + 12 * zoom + Math.sin(t * 0.7) * 0.15, 20.5 * zoom + one.kick * 0.05, z + 16.2 * zoom + Math.cos(t * 0.5) * 0.15);
    out.look.set(x, 0, z);
    out.roll = -camLead.x * 0.002; out.fov = 41 + busy * 2;
  }

  // developer auto-kill
  function zap() { enemies.slice().forEach(e => damage(e, 1e9, 0)); }
  return { commit, discard, zap,
    start, startCoop, gather, reinforce, show, hide, update, clear, pose, santa, hero, enemies,
    addCoins(n) { if (!save) load(); save.coins += n; store(); if (built) coins.set(save.coins); },
    draw() {
      // price tags show through everything, so they only appear while you are defending the base (not in cutscenes or menus)
      const playing = G.Game.state.mode === 'base';
      for (const p of pads) p.label.visible = playing && p.disc.visible;
      enemies.forEach(Swarm.add);
    },
    get coopStats() { return coop && { wave: coop.wave, time: coop.time, kills: coop.kills.slice(), builds: coop.builds, presents: loaded }; },
    get scale() { return G.coopScale(coop ? coop.wave || 1 : 1); },
    board() { guard.visible = false; Snd.loop('run', false); Snd.loop('gun', false); scene.remove(hero, marker, line); enemies.length = 0; },
    get done() { return phase === 'go'; },
    get boss() { const b = enemies.find(e => e.type === 'grimdall'); return b ? b.hp / b.max : null; },
    get hint() { return phase === 'board' ? "GO TO SANTA'S SLEDGE" : tut ? STEPS[tut.step] + '' : ''; },
    get timer() { return coop ? 'WAVE ' + Math.max(1, wave) : phase === 'defend' ? 'WAVE ' + Math.max(1, wave) + ' / ' + waves : 'BOARD'; },
    get progress() { return coop ? 0 : waves ? Math.max(0, wave - (queued || enemies.length || gifts.length ? 1 : 0)) / waves : 0; },
    // where Santa is, so the screen can point at him when he is out of view
    get santaAt() { return phase === 'defend' || phase === 'duo' ? santa.position : null; },
    get coins() { load.n = save ? save.coins : 0; return load.n; },
    get focus() { return coop ? hero.position.clone().add(two.h.position).multiplyScalar(0.5) : hero.position; }
  };
})();
