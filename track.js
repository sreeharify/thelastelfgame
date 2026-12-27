// One continuous world per level:  drive in  ->  your base  ->  mountain road  ->  city gate.
G.Track = (() => {
  const T = THREE, W = G.World, { rand, scene } = W;
  const STEP = 1.5, HALF = 6.5, CELL = 30, BASE_R = 62, LANE = -16;
  let pts = [], hash = new Map(), group = null, marks = {};

  const smooth = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
  const noise = (x, z) => Math.sin(x * 0.047 + z * 0.031) * Math.cos(z * 0.053 - x * 0.019) + 0.5 * Math.sin(x * 0.11) * Math.sin(z * 0.093);

  function generate() {
    pts = [];
    let x = 0, y = 0, z = 0, h = 0, grade = 0, goal = 0, side = Math.random() < 0.5 ? 1 : -1;
    const length = () => pts.length * STEP;
    function run(dist, turn = 0, flat = false) {
      const n = Math.max(1, Math.ceil(dist / STEP));
      for (let i = 0; i < n; i++) {
        h += turn / n;
        grade += ((flat ? 0 : goal) - grade) * (flat ? 0.2 : 0.05);
        x += Math.sin(h) * STEP; z -= Math.cos(h) * STEP; y += grade * STEP;
        pts.push({ x, y, z, h, grade, curve: turn / n / STEP, wide: false });
      }
    }
    const bend = (angle, radius, flat) => run(Math.abs(angle) * radius, angle, flat);
    function wild(until) {
      let count = 0;
      while (length() < until) {
        side = -side;
        goal = rand(-0.12, 0.12);
        const kind = count++ % 4 === 1 ? 'hairpin' : ['sharp', 'sweep', 's', 'sharp'][Math.floor(rand(0, 4))];
        if (Math.abs(h) > 0.9) bend(-h, 30);
        else if (kind === 'hairpin') { bend(side * Math.PI, 26); run(rand(20, 28)); bend(-side * Math.PI, 26); }
        else if (kind === 'sharp') bend(side * rand(1.0, 1.5), 28);
        else if (kind === 's') { bend(side * 0.8, 32); bend(-side * 1.6, 32); bend(side * 0.8, 32); }
        else bend(side * rand(0.4, 0.9), 45);
        run(rand(16, 40));
      }
    }
    run(60);
    wild(430);
    bend(-h, 30, true); run(105, 0, true);
    const centre = pts.length;                 // your base sits here
    run(125, 0, true);
    wild(length() + 2000);
    bend(-h, 40); goal = -0.02; run(70);
    const gate = pts.length;                   // you park here
    goal = 0; run(100, 0, true);

    const o = pts[centre], dx = LANE - o.x, dy = -o.y, dz = -o.z;
    pts.forEach((p, i) => {
      p.x += dx; p.y += dy; p.z += dz;
      if (Math.hypot(p.x, p.z) < BASE_R + 16) p.y = 0;
      p.wide = i > gate - 60;
    });
    marks = { start: 30, park: centre * STEP - 12, city: gate * STEP, length: pts.length * STEP };
    hash = new Map();
    for (let i = 0; i < pts.length; i += 2) {
      const k = Math.floor(pts[i].x / CELL) + ',' + Math.floor(pts[i].z / CELL);
      if (!hash.has(k)) hash.set(k, []);
      hash.get(k).push(pts[i]);
    }
  }

  // position and direction s metres along the road, `lat` metres to the right
  function at(s, lat = 0, out = { pos: new T.Vector3(), dir: new T.Vector3() }) {
    const f = Math.max(0, Math.min(pts.length - 1.001, s / STEP)), i = Math.floor(f), k = f - i;
    const a = pts[i], b = pts[i + 1];
    const h = a.h + (b.h - a.h) * k, grade = a.grade + (b.grade - a.grade) * k;
    out.pos.set(a.x + (b.x - a.x) * k + Math.cos(h) * lat, a.y + (b.y - a.y) * k, a.z + (b.z - a.z) * k + Math.sin(h) * lat);
    out.dir.set(Math.sin(h), grade, -Math.cos(h)).normalize();
    out.curve = a.curve; out.h = h;
    return out;
  }

  function height(x, z) {
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
    let sum = 0, weight = 0, near = 1e9, wide = false;
    for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) {
      const list = hash.get((cx + i) + ',' + (cz + j));
      if (!list) continue;
      for (const p of list) {
        const d2 = (p.x - x) * (p.x - x) + (p.z - z) * (p.z - z);
        if (d2 < near) { near = d2; wide = p.wide; }
        const w = 1 / (d2 * d2 + 8);
        sum += p.y * w; weight += w;
      }
    }
    const d = Math.sqrt(near);
    const hills = smooth(wide ? 24 : 10, wide ? 55 : 42, d) * (7 + 8 * noise(x, z));
    const h = (weight ? sum / weight : 0) + hills + smooth(8, 16, d) * noise(x * 2.3, z * 2.3) * 0.7;
    return h * smooth(BASE_R + 8, BASE_R + 40, Math.hypot(x, z));      // the base stays flat
  }
  const clearance = (x, z) => {
    let near = 1e9;
    for (let i = 0; i < pts.length; i += 3) near = Math.min(near, (pts[i].x - x) ** 2 + (pts[i].z - z) ** 2);
    return Math.sqrt(near);
  };

  function terrain() {
    const SIZE = 48, DIV = 12, done = new Set();
    const th = W.theme;
    const snow = new T.Color(th.ground), shade = new T.Color(th.shade), rocky = new T.Color(th.rock), c = new T.Color();
    const material = new T.MeshLambertMaterial({ vertexColors: true });
    for (let i = 0; i < pts.length; i += 8) {
      const cx = Math.round(pts[i].x / SIZE), cz = Math.round(pts[i].z / SIZE);
      for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) {
        const key = (cx + a) + ',' + (cz + b);
        if (done.has(key)) continue;
        done.add(key);
        const g = new T.PlaneGeometry(SIZE, SIZE, DIV, DIV); g.rotateX(-Math.PI / 2);
        g.translate((cx + a) * SIZE, 0, (cz + b) * SIZE);
        const p = g.attributes.position;
        for (let v = 0; v < p.count; v++) {
          const x = p.getX(v), z = p.getZ(v);
          p.setY(v, height(x, z) - 0.03 - 0.42 * smooth(BASE_R + 6, BASE_R + 20, Math.hypot(x, z)));
        }
        g.computeVertexNormals();
        const n = g.attributes.normal, colors = [];
        for (let v = 0; v < p.count; v++) {
          c.copy(snow).lerp(shade, Math.max(0, noise(p.getX(v) * 3, p.getZ(v) * 3)) * 0.45);
          c.lerp(rocky, smooth(0.12, 0.4, 1 - n.getY(v)));
          colors.push(c.r, c.g, c.b);
        }
        g.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
        const m = new T.Mesh(g, material); m.receiveShadow = true; group.add(m);
      }
    }
  }

  function ribbon(left, right, lift, color, keep) {
    const v = [], idx = [];
    pts.forEach((p, i) => {
      const rx = Math.cos(p.h), rz = Math.sin(p.h), w = p.wide && Math.abs(left) > 5 && Math.abs(right) > 5 ? 2 : 1;
      v.push(p.x + rx * left * w, p.y + lift, p.z + rz * left * w, p.x + rx * right * w, p.y + lift, p.z + rz * right * w);
      if (i && (!keep || keep(p))) { const b = i * 2; idx.push(b - 2, b - 1, b, b, b - 1, b + 1); }
    });
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(v, 3));
    g.setIndex(idx); g.computeVertexNormals();
    const m = new T.Mesh(g, new T.MeshLambertMaterial({ color, side: T.DoubleSide }));
    m.receiveShadow = true; group.add(m);
  }

  function instances(model, places) {
    if (!places.length) return;
    const source = W.merge(model), stretches = new Map(), o = new T.Object3D();
    for (const p of places) {
      const k = Math.floor((p.at || 0) / 90);
      if (!stretches.has(k)) stretches.set(k, []);
      stretches.get(k).push(p);
    }
    for (const [k, list] of stretches) {
      const geometry = new T.BufferGeometry();
      for (const name in source.attributes) geometry.setAttribute(name, source.attributes[name]);
      geometry.setIndex(source.index);
      const box = new T.Box3(); list.forEach(p => box.expandByPoint(p.pos));
      geometry.boundingSphere = box.getBoundingSphere(new T.Sphere()); geometry.boundingSphere.radius += 18;
      const mesh = new T.InstancedMesh(geometry, W.mergedMat, list.length);
      list.forEach((p, i) => {
        o.position.copy(p.pos); o.scale.setScalar(p.s || 1); o.rotation.set(0, p.r || 0, 0); o.updateMatrix();
        mesh.setMatrixAt(i, o.matrix);
      });
      mesh.userData.upto = (k + 1) * 90; group.add(mesh);
    }
  }

  const outsideBase = p => Math.hypot(p.x, p.z) > BASE_R + 4;

  const snowy = () => !!W.theme.snowy;
  // Each house gets a circle of its own. It must be clear of every stretch of road, the base, the porch,
  // the city and every other house, and stand on ground that is nearly level.
  let taken = [];
  const free = (x, z, r) => taken.every(t => (t.x - x) ** 2 + (t.z - z) ** 2 > (t.r + r) ** 2);
  function neighbourhood() {
    taken = [];
    const porch = at(marks.start + 4, 15).pos;
    taken.push({ x: porch.x, z: porch.z, r: 20 });
    if (W.lite) return;          // bare graphics level: no houses
    const town = [];
    for (let s = 46; s < marks.city - 120; s += 7) {
      for (const side of [-1, 1]) {
        if (Math.random() > 0.3) continue;
        const w = rand(5, 7.5), d = rand(4.5, 6), h = rand(3.6, 7), r = Math.hypot(w, d) / 2 + 1.6;
        const p = at(s, side * rand(15, 24)).pos;
        if (Math.hypot(p.x, p.z) < BASE_R + r + 14 || clearance(p.x, p.z) < HALF + r + 2 || !free(p.x, p.z, r)) continue;
        let low = 1e9, high = -1e9;
        for (const [dx, dz] of [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]]) { const y = height(p.x + dx, p.z + dz); low = Math.min(low, y); high = Math.max(high, y); }
        if (high - low > 2.6) continue;
        const house = W.house(w, h, d), c = at(s).pos;
        house.position.set(p.x, low - 0.15, p.z);
        house.lookAt(c.x, low - 0.15, c.z);                      // front door to the road
        taken.push({ x: p.x, z: p.z, r });
        town.push({ house, at: Math.floor(s / 140) });
      }
    }
    // joined a street at a time, so streets out of sight cost nothing
    for (const block of new Set(town.map(t => t.at))) { const list = town.filter(t => t.at === block).map(t => t.house); list.upto = (block + 1) * 140; bake(list); }
  }
  function bake(houses) {
    const town = new T.Group(); houses.forEach(h => town.add(h));
    town.updateMatrixWorld(true);
    const panes = [], solid = [];
    town.traverse(o => { if (o.isMesh) (o.material === W.paneMat ? panes : solid).push(o); });
    for (const [list, material] of [[solid, W.mergedMat], [panes, W.paneMat]]) {
      if (!list.length) continue;
      const bag = new T.Group();
      for (const o of list) { const m = new T.Mesh(o.geometry, o.material); m.matrixAutoUpdate = false; m.matrix.copy(o.matrixWorld); bag.add(m); }
      const mesh = new T.Mesh(W.merge(bag), material); mesh.userData.upto = houses.upto; group.add(mesh);
    }
  }
  function scenery() {
    neighbourhood();
    const trees = [[], [], [], []], rocks = [], canes = [];
    for (let s = 0; s < marks.length - 3; s += 3) {
      const inCity = s > marks.city - 90;
      for (const side of [-1, 1]) {
        const e = at(s, side * (HALF + 0.6)).pos;
        if (snowy() && !inCity && outsideBase(e) && Math.floor(s / 3) % 2) canes.push({ at: s, pos: e, s: 3, r: -at(s).h + (side > 0 ? Math.PI : 0) });
        if (s < marks.city && Math.random() < ({ palm: 0.3, acacia: 0.25, birch: 0.45, sakura: 0.45 }[W.theme.trees] || 0.65)) {
          const p = at(s, side * rand(11, 46)).pos;
          if (Math.hypot(p.x, p.z) > BASE_R + 8 && !(Math.abs(p.x) < 62 && Math.abs(p.z) < 50) && clearance(p.x, p.z) > (inCity ? 24 : 10) && free(p.x, p.z, 2)) { p.y = height(p.x, p.z) - 0.5; trees[Math.random() < 0.08 ? 3 : Math.floor(rand(0, 3))].push({ at: s, pos: p, s: rand(0.7, 1.7), r: rand(0, 6) }); }
        }
        if (!inCity && Math.random() < 0.13) {
          const p = at(s, side * rand(8.6, 10)).pos;
          if (outsideBase(p) && !(Math.abs(p.x) < 62 && Math.abs(p.z) < 50) && clearance(p.x, p.z) > 8 && free(p.x, p.z, 1.5)) { p.y = height(p.x, p.z) - 0.2; rocks.push({ at: s, pos: p, s: rand(0.6, 1.5), r: rand(0, 6) }); }
        }
      }
    }
    // the landmark of this map, every so often
    const kind = W.theme.landmark, marks_ = [], span = kind === 'torii';
    for (let s = 90, n = 0; s < marks.city - 100; s += span ? 150 : 75, n++) {
      const side = n % 2 ? 1 : -1, a = at(s), p = at(s, span ? 0 : side * rand(10.5, 13)).pos;
      if (!outsideBase(p) || Math.hypot(p.x, p.z) < BASE_R + 14 || (!span && (clearance(p.x, p.z) < 9.5 || !free(p.x, p.z, 4)))) continue;
      p.y = span ? a.pos.y : height(p.x, p.z) - 0.3;
      marks_.push({ at: s, pos: p, s: 1, r: span ? -a.h : -a.h - side * Math.PI / 2 });
    }
    instances(G.Maps.landmark(kind), marks_);
    if (W.theme.tufts && !W.lite) {                       // clumps of dry grass
      const tuft = new T.Group();
      for (let i = 0; i < 6; i++) { const a = i * 1.05; W.mesh('cone', i % 2 ? 0xc8b050 : 0x9aa040, 0.09, 0.9, 0.09, Math.cos(a) * 0.25, 0.4, Math.sin(a) * 0.25, tuft).rotation.set(Math.sin(a) * 0.3, 0, -Math.cos(a) * 0.3); }
      const clumps = [];
      for (let s = 20; s < marks.city - 90; s += 2.5) {
        const p = at(s, (Math.random() < 0.5 ? -1 : 1) * rand(7.5, 30)).pos;
        if (!outsideBase(p) || clearance(p.x, p.z) < 7.5) continue;
        p.y = height(p.x, p.z) - 0.1; clumps.push({ at: s, pos: p, s: rand(0.6, 1.5), r: rand(0, 6) });
      }
      instances(tuft, clumps);
    }
    const cane = new T.Group(); G.Assets.mesh('cane', cane);
    instances(cane, canes);
    trees.forEach((list, kind) => instances(W.pine(1, kind), list));
    instances(W.rock(1), rocks);
  }

  const single3 = (name, size) => { const g = new T.Group(); G.Assets.mesh(name, g, 0, 0, 0, size); return g; };

  function city() {
    const gateS = marks.city + 10, th = W.theme, warm = !th.snowy;
    cityGroup = new T.Group(); group.add(cityGroup);
    const stone = th.wall ? th.wall[0] : 0x8892ab, stone2 = th.wall ? th.wall[1] : 0x6d7894;
    const town = new T.Group();                 // every building is joined into one shape
    const place = (model, s, lat) => {
      const p = at(s, lat).pos;
      model.position.copy(p); model.position.y = height(p.x, p.z) - 0.3;
      const c = at(s).pos; model.lookAt(c.x, model.position.y, c.z);       // fronts face the road
      town.add(model);
      return model;
    };
    // the gate and its wall
    const gate = new T.Group(), p = at(gateS);
    for (const side of [-1, 1]) {
      W.mesh('box', stone, 4, 11, 4, side * 10, 5.5, 0, gate);
      if (warm) W.mesh('sphere', th.roof, 2.6, 3, 2.6, side * 10, 11, 0, gate);
      else W.mesh('cone', th.roof || 0xc4161c, 3.4, 3, 3.4, side * 10, 12.5, 0, gate);
      W.mesh('box', stone2, 26, 6, 1.6, side * 25, 3, 0, gate);
      W.glow(0xffa030, 5, gate, side * 8, 8, -2);
      for (const z of [-2.1, 2.1]) G.Assets.mesh('wreath', gate, side * 10, 6, z, 4);
      for (let x = 14; x < 38; x += 5) G.Assets.mesh('lights', gate, side * x, 4.2, 0.9, 5);
    }
    W.mesh('box', stone, 16, 1.6, 2, 0, 9, 0, gate);
    for (let i = 0; i < 17; i++) W.glow([0xff4466, 0xffd24a, 0x55ff88][i % 3], 1.1, gate, -8 + i, 8, -1.2);
    gate.position.copy(p.pos); gate.rotation.y = -p.h; cityGroup.add(gate);
    const end = Math.min(marks.length, gateS + 100);
    for (let s = gateS + 12; s < end - 4; s += 11) for (const side of [-1, 1]) place(W.house(7, rand(4, 9), 6), s, side * rand(14, 18));
    for (const lat of [-18, -6, 6, 18]) place(W.house(9, rand(8, 14), 7), end - 2, lat);
    // festive guards at the gate
    for (const side of [-1, 1]) {
      place(single3('nutcracker', 5), gateS - 3, side * 8.2);
      place(warm ? W.pine(1.3, 2) : single3('treeX', 3.4), gateS - 9, side * 13);
      place(warm ? G.Maps.landmark(th.landmark) : single3('snowman', 2.4), gateS - 16, side * 11);
    }
    town.updateMatrixWorld(true);
    const panes = [], solid = [];
    town.traverse(o => { if (o.isMesh) (o.material === W.paneMat ? panes : solid).push(o); });
    for (const [list, material] of [[solid, W.mergedMat], [panes, W.paneMat]]) {
      const bag = new T.Group();
      for (const o of list) { const m = new T.Mesh(o.geometry, o.material); m.matrixAutoUpdate = false; m.matrix.copy(o.matrixWorld); bag.add(m); }
      const mesh = new T.Mesh(W.merge(bag), material); mesh.userData.own = true; cityGroup.add(mesh);
    }
  }

  let cityGroup = null, roads = [];
  function road() {
    roads.forEach(m => { group.remove(m); m.geometry.dispose(); });
    const before = group.children.length;
    ribbon(-HALF, HALF, 0.02, W.theme.road);
    ribbon(-2.7, -1.7, 0.035, W.theme.stripe); ribbon(1.7, 2.7, 0.035, W.theme.stripe);
    ribbon(-HALF - 0.65, -HALF - 0.5, 0.8, W.theme.edge, p => outsideBase(p) && !p.wide);
    ribbon(HALF + 0.5, HALF + 0.65, 0.8, W.theme.edge, p => outsideBase(p) && !p.wide);
    roads = group.children.slice(before);
  }
  const widen = () => { const gate = marks.city / STEP; pts.forEach((p, i) => p.wide = i > gate - 60 && i < gate + 70); };
  // put the city gate `s` metres along the road (used when the last wave is beaten early)
  function moveCity(s) {
    if (!cityGroup || s >= marks.city) return;
    group.remove(cityGroup);
    cityGroup.traverse(o => o.isMesh && o.geometry.dispose());
    marks.city = Math.round(s / STEP) * STEP;
    widen(); road();
    group.children.forEach(o => { if (o.userData.upto > marks.city - 90) o.visible = false; });     // nothing grows where the houses now stand
    city();
  }

  function build() {
    if (group) {
      scene.remove(group);
      group.traverse(o => { if (o.isInstancedMesh) o.dispose(); if (o.isMesh) o.geometry.dispose(); });
    }
    generate();
    group = new T.Group(); scene.add(group);
    terrain();
    roads = [];
    road();
    scenery();
    city();
    return marks;
  }

  return { build, moveCity, at, height, HALF, BASE_R, LANE, get marks() { return marks; } };
})();
