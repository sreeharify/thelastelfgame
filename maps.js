// Custom-built scenery for every map, and the drawn level covers.
G.Maps = (() => {
  const T = THREE, W = G.World, { mesh, rand } = W;
  const pick = list => list[Math.floor(rand(0, list.length))];
  const box = (c, sx, sy, sz, x, y, z, p, o) => mesh('box', c, sx, sy, sz, x, y, z, p, o);
  const ball = (c, sx, sy, sz, x, y, z, p, o) => mesh('sphere', c, sx, sy, sz, x, y, z, p, o);
  const cyl = (c, r, h, x, y, z, p, o) => mesh('cyl', c, r, h, r, x, y, z, p, o);
  const cone = (c, r, h, x, y, z, p, o) => mesh('cone', c, r, h, r, x, y, z, p, o);
  const pane = (sx, sy, x, y, z, g) => { const m = new T.Mesh(W.geo.box, W.paneMat); m.scale.set(sx, sy, 0.1); m.position.set(x, y, z); g.add(m); };

  // ---------- trees ----------
  function tree(kind, s = 1, v = 0) {
    const g = new T.Group();
    if (kind === 'birch') {
      cyl(0xeef0f4, 0.22, 4.6, 0, 2.3, 0, g);
      for (let y = 0.8; y < 4; y += 0.9) box(0x2a2a30, 0.46, 0.1, 0.46, 0, y + v * 0.1, 0, g);
      const leaf = [0xdfe8f4, 0xe8c860, 0xcfd8ea, 0xb8c8e0][v];
      for (const [x, y, z, r] of [[0, 5, 0, 1.3], [0.8, 4.2, 0.2, 0.8], [-0.7, 4.4, -0.3, 0.9]]) ball(leaf, r, r * 0.85, r, x, y, z, g);
    } else if (kind === 'sakura') {
      cyl(0x5a3a30, 0.28, 2.8, 0, 1.4, 0, g);
      cyl(0x5a3a30, 0.14, 1.6, 0.6, 3, 0, g).rotation.z = -0.8;
      const a = [0xff9ac4, 0xffb4d4, 0xf484b0, 0xffd0e4][v];
      for (const [x, y, z, r] of [[0, 4, 0, 1.6], [1.4, 3.5, 0.3, 1.0], [-1.2, 3.4, -0.2, 1.1], [0.2, 4.9, 0.4, 0.9]]) ball(a, r, r * 0.7, r, x, y, z, g);
    } else if (kind === 'jungle') {
      cyl(0x5a4028, 0.34, 5.2, 0, 2.6, 0, g);
      const a = [0x2f9a48, 0x237a38, 0x48b450, 0x1d6a30][v];
      for (const [x, y, z, r] of [[0, 6, 0, 1.9], [1.5, 5, 0.5, 1.2], [-1.5, 5.2, -0.4, 1.3], [0, 4.6, 1.3, 1.0]]) ball(a, r, r * 0.75, r, x, y, z, g);
      for (const x of [-1.6, 1.4]) box(0x2f7a30, 0.08, 2.2, 0.08, x, 3.8, 0.4, g);
    } else {                                                             // acacia
      cyl(0x6a4a2a, 0.24, 3.6, 0, 1.8, 0, g).rotation.z = 0.12;
      cyl(0x6a4a2a, 0.13, 2, -0.8, 3.5, 0, g).rotation.z = 0.8;
      const a = [0x5a7a2a, 0x6a8a30, 0x4a6a24, 0x7a8a34][v];
      ball(a, 2.6, 0.55, 2.6, -0.2, 4.5, 0, g); ball(a, 1.5, 0.4, 1.5, -1.5, 3.9, 0.4, g);
    }
    g.scale.setScalar(s);
    return g;
  }

  // ---------- houses, front facing +Z ----------
  function house(kind, w, h, d) {
    if (kind === 'colour' && Math.random() < 0.12) kind = 'pyramid';
    const g = new T.Group(), th = W.theme, wall = pick(th.wall), roof = th.roof, door = () => box(0x3a2418, w * 0.2, 2.2, 0.2, 0, 1.1, d / 2, g);
    const windows = (from, step, cols) => { for (let y = from; y < h - 0.5; y += step) for (let i = 0; i < cols; i++) pane(w * 0.55 / cols, 0.9, (i - (cols - 1) / 2) * w * 0.8 / cols, y, d / 2 + 0.05, g); };
    if (kind === 'tower') {
      const tall = h * 1.5;
      box(wall, w, tall, d, 0, tall / 2, 0, g); box(0xe8e0d0, w + 0.3, 0.3, d + 0.3, 0, tall, 0, g); door();
      for (let y = 3; y < tall - 0.8; y += 1.9) for (let i = -1; i <= 1; i++) pane(w * 0.18, 1, i * w * 0.3, y, d / 2 + 0.05, g);
      cyl(0x8a6a4a, 1.3, 1.8, w * 0.2, tall + 2, 0, g); cone(0x4a3a2a, 1.5, 1, w * 0.2, tall + 3.4, 0, g);
      for (const x of [-0.8, 0.8]) box(0x222226, 0.14, 1.2, 0.14, w * 0.2 + x, tall + 0.6, 0, g);
    } else if (kind === 'onion') {
      box(wall, w, h, d, 0, h / 2, 0, g); box(0xf4f0ff, w + 0.4, 0.3, d + 0.4, 0, h, 0, g); door(); windows(2.8, 2.2, 3);
      for (const [x, r] of [[0, 1.6], [-w * 0.34, 0.9], [w * 0.34, 0.9]]) {
        const c = pick([0xffc93c, 0x2a8ac0, 0x2aa06a, 0xd8384a]);
        cyl(0xf4f0ff, r * 0.65, r * 1.2, x, h + r * 0.6, 0, g);
        ball(c, r, r, r, x, h + r * 1.8, 0, g); cone(c, r * 0.5, r * 1.3, x, h + r * 2.9, 0, g);
        box(0xffd24a, 0.1, 0.8, 0.1, x, h + r * 3.7, 0, g);
      }
    } else if (kind === 'pagoda') {
      const floors = 2 + Math.floor(rand(0, 2));
      for (let f = 0; f < floors; f++) {
        const k = 1 - f * 0.2, y = f * 3;
        box(wall, w * k, 2.4, d * k, 0, y + 1.2, 0, g);
        box(roof, w * k + 2, 0.3, d * k + 2, 0, y + 2.6, 0, g); box(0xffc93c, w * k + 2.1, 0.1, 0.2, 0, y + 2.6, (d * k + 2) / 2, g);
        box(roof, w * k * 0.7, 0.4, d * k * 0.7, 0, y + 2.9, 0, g);
        pane(w * k * 0.2, 1, -w * k * 0.22, y + 1.3, d * k / 2 + 0.05, g); pane(w * k * 0.2, 1, w * k * 0.22, y + 1.3, d * k / 2 + 0.05, g);
      }
      for (const x of [-w / 2, w / 2]) ball(0xff3a2a, 0.4, 0.5, 0.4, x, 2.1, d / 2 + 0.8, g, { emissive: 0xff2a10 });
    } else if (kind === 'colour') {                                      // bright hillside homes
      const c = pick([0xff6a4a, 0xffc830, 0x30b8c8, 0xf078a8, 0x6ac850, 0x5a7ae0]), tall = h * 0.85;
      box(c, w, tall, d, 0, tall / 2, 0, g); box(pick([0xfaf4e4, 0xd8583a]), w + 0.5, 0.3, d + 0.5, 0, tall, 0, g); door(); windows(2.9, 2.1, 3);
      box(pick([0xff6a4a, 0xffc830, 0x30b8c8, 0xf078a8]), w * 0.6, 1.8, d * 0.6, w * 0.15, tall + 1, -d * 0.1, g);
      box(0xfaf4e4, w * 0.7, 0.15, d * 0.7, w * 0.15, tall + 2, -d * 0.1, g);
    } else if (kind === 'pyramid') {
      const steps = 4, sh = Math.max(1.2, h / steps);
      for (let i = 0; i < steps; i++) { const k = 1.25 - i * 0.22; box(i % 2 ? th.wall[0] : th.wall[1], w * k, sh, d * k, 0, sh * i + sh / 2, 0, g); }
      box(roof, w * 0.34, 1.6, d * 0.34, 0, sh * steps + 0.8, 0, g); door();
      for (let i = 1; i < steps; i++) pane(0.8, 0.5, 0, sh * i + sh / 2, d * (1.25 - i * 0.22) / 2 + 0.05, g);
    } else if (kind === 'hut') {
      const r = w * 0.42, hh = Math.min(h, 4);
      cyl(wall, r, hh, 0, hh / 2, 0, g); cone(roof, r * 1.45, hh * 0.9, 0, hh * 1.45, 0, g);
      box(0x3a2418, 1.2, 2.1, 0.4, 0, 1.05, r, g);
      for (const x of [-r * 0.6, r * 0.6]) pane(0.7, 0.7, x, hh * 0.6, r * 0.82, g);
      for (let i = 0; i < 5; i++) box(i % 2 ? 0xc4461c : 0x2a6a4a, r * 0.3, 0.3, 0.1, (i - 2) * r * 0.32, hh - 0.3, r * 0.98, g);
    } else if (kind === 'temple') {
      box(wall, w, h * 0.55, d, 0, h * 0.275, 0, g); door(); windows(1.8, 3, 3);
      let y = h * 0.55;
      for (let i = 0; i < 6; i++) { const k = 0.8 - i * 0.11; box(i % 2 ? wall : 0xf0dcae, w * k, 0.9, d * k, 0, y + 0.45, 0, g); y += 0.9; }
      ball(roof, 0.7, 0.55, 0.7, 0, y + 0.35, 0, g); cone(roof, 0.2, 1.4, 0, y + 1.4, 0, g);
      for (let i = -5; i <= 5; i++) ball(i % 2 ? 0xffa020 : 0xffd830, 0.22, 0.22, 0.22, i * w / 11, h * 0.55 - Math.cos(i / 5 * 1.4) * 0.5, d / 2 + 0.1, g);
    } else if (kind === 'yurt') {
      const r = w * 0.5;
      cyl(0xece6d6, r, 2.8, 0, 1.4, 0, g); cone(0xd8d0bc, r * 1.12, 1.8, 0, 3.7, 0, g);
      cyl(roof, r * 1.03, 0.35, 0, 2.5, 0, g); cyl(0x2a6ab0, r * 1.02, 0.2, 0, 0.5, 0, g); cyl(roof, 0.5, 0.5, 0, 4.6, 0, g);
      box(0x8a3a20, 1.3, 2, 0.3, 0, 1, r, g); pane(0.7, 0.5, -r * 0.55, 1.6, r * 0.86, g); pane(0.7, 0.5, r * 0.55, 1.6, r * 0.86, g);
    } else {                                                             // beach house on stilts
      const c = pick([0xfaf4e4, 0x4ab0c8, 0xffc45a, 0xff8a8a, 0x8ad0a0]);
      for (const x of [-w * 0.4, w * 0.4]) for (const z of [-d * 0.4, d * 0.4]) cyl(0x8a6a4a, 0.2, 1.6, x, 0.8, z, g);
      box(c, w, 3.2, d, 0, 3.2, 0, g); box(0xffffff, w + 0.8, 0.25, d + 1.4, 0, 1.7, 0.4, g);
      box(roof, w + 1, 0.3, d * 0.75, 0, 5.3, -d * 0.2, g).rotation.x = -0.4; box(roof, w + 1, 0.3, d * 0.75, 0, 5.3, d * 0.22, g).rotation.x = 0.4;
      pane(w * 0.24, 1.2, -w * 0.22, 3.4, d / 2 + 0.05, g); pane(w * 0.24, 1.2, w * 0.22, 3.4, d / 2 + 0.05, g);
      box(pick([0xff5a7a, 0x20b0e0, 0xffd830]), 0.7, 2.8, 0.15, w * 0.56, 1.6, d / 2, g).rotation.z = -0.2;   // surfboard
    }
    return g;
  }

  // ---------- one special landmark per map, repeated along the road ----------
  function landmark(kind) {
    const g = new T.Group();
    const legs = (c, x, z, h, r) => { for (const a of [-x, x]) for (const b of [-z, z]) cyl(c, r, h, a, h / 2, b, g); };
    if (kind === 'bigtree') {
      cyl(0x5a3a20, 0.5, 1.6, 0, 0.8, 0, g);
      for (let i = 0; i < 4; i++) cone(0x1f7a48, 3.2 - i * 0.6, 2.6, 0, 2.6 + i * 1.5, 0, g);
      for (let i = 0; i < 26; i++) { const a = i * 2.4, y = 1.8 + i * 0.22, r = 2.8 - i * 0.095; ball([0xff3050, 0xffd030, 0x40a0ff][i % 3], 0.22, 0.22, 0.22, Math.cos(a) * r, y, Math.sin(a) * r, g, { emissive: 0x333300 }); }
      ball(0xffe060, 0.5, 0.5, 0.5, 0, 8.8, 0, g, { emissive: 0xaa8800 });
    } else if (kind === 'camel') {
      const c = 0xb98a54;
      legs(c, 0.5, 1.1, 2.2, 0.18); ball(c, 0.9, 0.9, 1.8, 0, 2.7, 0, g); ball(c, 0.6, 0.8, 0.7, 0, 3.5, -0.2, g);
      cyl(c, 0.24, 1.9, 0, 3.6, 1.7, g).rotation.x = 0.6; ball(c, 0.34, 0.34, 0.6, 0, 4.4, 2.4, g);
      box(0xc4262c, 1.6, 0.2, 1.2, 0, 3.55, 0.3, g);
    } else if (kind === 'watertower') {
      legs(0x3a3a44, 1.6, 1.6, 6, 0.18); cyl(0x8a6a4a, 2.4, 3.2, 0, 7.6, 0, g); cone(0x4a3a2a, 2.7, 1.8, 0, 10.1, 0, g);
      for (const y of [6.6, 8.6]) cyl(0x2a2a30, 2.45, 0.2, 0, y, 0, g);
      box(0x1f4fb0, 3, 1.2, 0.2, 0, 7.6, 2.45, g); box(0xffffff, 2.4, 0.25, 0.1, 0, 7.6, 2.6, g);
    } else if (kind === 'matryoshka') {
      for (const [x, k] of [[0, 1], [2.8, 0.65], [4.8, 0.42]]) {
        ball(0xd8384a, 1.5 * k, 2.1 * k, 1.5 * k, x, 2 * k, 0, g); ball(0xffd8b4, 0.85 * k, 0.9 * k, 0.6 * k, x, 4.1 * k, 0.55 * k, g);
        ball(0xffc93c, 1.15 * k, 1.15 * k, 1.05 * k, x, 4.2 * k, -0.15 * k, g); ball(0x2aa06a, 0.8 * k, 1 * k, 0.3 * k, x, 2 * k, 1.35 * k, g);
        for (const s of [-0.3, 0.3]) ball(0x1a1a22, 0.1 * k, 0.12 * k, 0.1 * k, x + s * k, 4.25 * k, 1.12 * k, g);
      }
    } else if (kind === 'torii') {                                        // spans the whole road
      for (const x of [-8.6, 8.6]) { cyl(0xd22a2a, 0.55, 9.4, x, 4.7, 0, g); box(0x1e1e26, 1.5, 0.8, 1.5, x, 0.4, 0, g); ball(0xff5a30, 0.6, 0.75, 0.6, x * 0.8, 6.4, 0, g, { emissive: 0xff3a10 }); }
      box(0xd22a2a, 19, 0.6, 0.6, 0, 7.7, 0, g); box(0xd22a2a, 21, 0.7, 0.9, 0, 9.3, 0, g); box(0x1e1e26, 22, 0.4, 1.1, 0, 9.85, 0, g); box(0xffc93c, 1.4, 1.4, 0.3, 0, 8.5, 0, g);
    } else if (kind === 'stonehead') {
      const c = 0x8a9a80;
      box(c, 3, 4.6, 2.4, 0, 2.3, 0, g); box(c, 3.4, 0.7, 2.6, 0, 4.9, 0, g); box(0x6a7a62, 0.8, 1.8, 0.9, 0, 2.6, 1.4, g);
      for (const x of [-0.75, 0.75]) box(0x2a3426, 0.8, 0.4, 0.2, x, 3.6, 1.25, g);
      box(0x5a6a52, 1.8, 0.35, 0.2, 0, 1.2, 1.25, g);
      for (const x of [-1, 0.6, 1.2]) ball(0x2f8a3a, 0.7, 0.3, 0.7, x, 5.3, 0, g);
    } else if (kind === 'giraffe') {
      const c = 0xe8b848, dot = 0x8a5424;
      legs(c, 0.45, 0.9, 2.8, 0.17); ball(c, 0.8, 0.9, 1.5, 0, 3.3, 0, g);
      cyl(c, 0.3, 3.6, 0, 5.3, 1.6, g).rotation.x = 0.35; ball(c, 0.42, 0.42, 0.75, 0, 7.1, 2.5, g);
      for (const x of [-0.2, 0.2]) { cyl(dot, 0.06, 0.5, x, 7.65, 2.3, g); ball(0x1a1a22, 0.08, 0.08, 0.08, x * 1.8, 7.2, 2.9, g); }
      for (const [x, y, z] of [[0.78, 3.4, 0.4], [-0.78, 3.1, -0.3], [0.3, 4.9, 1.75], [-0.3, 5.9, 2.05], [0.6, 3.8, -0.6], [0, 4.2, 0]]) ball(dot, 0.24, 0.3, 0.3, x, y, z, g);
    } else if (kind === 'elephant') {
      const c = 0x8a90a0;
      legs(c, 0.9, 1.1, 2, 0.45); ball(c, 1.6, 1.5, 2.1, 0, 3, 0, g); ball(c, 1.1, 1.1, 1.1, 0, 3.7, 2.1, g);
      for (const x of [-1.2, 1.2]) ball(0xa0a6b4, 0.7, 1, 0.2, x, 3.8, 1.9, g);
      cyl(c, 0.3, 2.4, 0, 2.3, 3.1, g).rotation.x = -0.2;
      for (const x of [-0.45, 0.45]) cone(0xfff4dc, 0.14, 1.1, x, 2.7, 3.1, g).rotation.x = 2;
      box(0xc4262c, 2.4, 0.3, 2.2, 0, 4.45, -0.2, g); box(0xffc93c, 2.5, 0.12, 0.3, 0, 4.62, 0.8, g);
    } else if (kind === 'eagle') {
      cyl(0x8a7a5a, 0.3, 7, 0, 3.5, 0, g); box(0xc43a2a, 2, 1.1, 0.12, 1.1, 5.8, 0, g);
      ball(0x6a4020, 0.7, 0.8, 1, 0, 7.7, 0, g); ball(0xf4f0e8, 0.4, 0.4, 0.4, 0, 8.4, 0.6, g); cone(0xffb020, 0.14, 0.5, 0, 8.3, 1.1, g).rotation.x = 1.8;
      for (const s of [-1, 1]) box(0x5a3418, 2.6, 0.16, 1, s * 1.8, 8.1, 0, g).rotation.z = s * 0.35;
      for (const [x, z] of [[-1.4, 1], [1.2, -1.1], [0.3, 1.5]]) ball(0x8a8278, 0.8, 0.5, 0.7, x, 0.3, z, g);
    } else {                                                              // lighthouse
      for (let i = 0; i < 6; i++) cyl(i % 2 ? 0xd8384a : 0xfaf4ec, 1.9 - i * 0.18, 1.8, 0, 0.9 + i * 1.8, 0, g);
      cyl(0x2a2a34, 1.3, 0.3, 0, 11, 0, g); cyl(0xffe890, 0.8, 1.3, 0, 11.8, 0, g, { emissive: 0xffd040 }); cone(0xd8384a, 1.2, 1.1, 0, 13, 0, g);
    }
    return g;
  }

  // ---------- level covers, drawn when there is no picture ----------
  const covers = {};
  const css = n => '#' + n.toString(16).padStart(6, '0');
  function cover(region) {
    if (covers[region.id]) return covers[region.id];
    const th = G.THEMES[region.theme], c = document.createElement('canvas'), S = c.width = c.height = 300, x = c.getContext('2d');
    const poly = (color, ...p) => { x.fillStyle = css(color); x.beginPath(); p.forEach(([a, b], i) => i ? x.lineTo(a, b) : x.moveTo(a, b)); x.closePath(); x.fill(); };
    const rect = (color, a, b, w, h) => { x.fillStyle = css(color); x.fillRect(a, b, w, h); };
    const dot = (color, a, b, r, ry = r) => { x.fillStyle = css(color); x.beginPath(); x.ellipse(a, b, r, ry, 0, 0, 7); x.fill(); };
    const sky = x.createLinearGradient(0, 0, 0, 220); sky.addColorStop(0, css(th.day.skyTop)); sky.addColorStop(1, css(th.skyLow));
    x.fillStyle = sky; x.fillRect(0, 0, S, S);
    dot(th.moon, 236, 52, 24);
    for (const [a, h, w] of [[40, 110, 90], [150, 140, 110], [265, 100, 90]]) {
      poly(th.mountain, [a - w, 220], [a, 220 - h], [a + w, 220]);
      poly(th.cap, [a - w * 0.28, 220 - h * 0.72], [a, 220 - h], [a + w * 0.28, 220 - h * 0.72]);
    }
    rect(th.ground, 0, 210, S, 90);
    poly(th.road, [130, 210], [170, 210], [260, 300], [40, 300]);
    poly(th.stripe, [149, 214], [151, 214], [160, 300], [140, 300]);
    const spot = { snow: 'tree', desert: 'palm', metro: 'tower', slavic: 'onion', blossom: 'torii', jungle: 'pyramid', savanna: 'giraffe', monsoon: 'temple', steppe: 'yurt', beach: 'light' }[region.theme];
    if (spot === 'tree') { rect(0x5a3a20, 68, 200, 14, 30); for (let i = 0; i < 4; i++) poly(0x1f7a48, [25 + i * 10, 205 - i * 28], [75, 130 - i * 28], [125 - i * 10, 205 - i * 28]); dot(0xffd830, 75, 45, 9); }
    if (spot === 'palm') { rect(0x8a5a34, 70, 120, 12, 110); for (let i = 0; i < 6; i++) dot(0x2f9a58, 76 + Math.cos(i) * 34, 118 + Math.sin(i) * 14, 34, 9); poly(0xc29462, [185, 225], [235, 130], [285, 225]); }
    if (spot === 'tower') { for (const [a, t, w] of [[20, 90, 50], [76, 130, 44], [216, 70, 56]]) { rect(th.wall[0], a, t, w, 140); for (let y = t + 10; y < 220; y += 20) for (let k = 8; k < w - 10; k += 16) rect(0xffd870, a + k, y, 8, 10); } }
    if (spot === 'onion') { rect(th.wall[0], 30, 160, 110, 70); for (const [a, r, t] of [[85, 30, 100], [45, 19, 132], [125, 19, 132]]) { rect(0xf4f0ff, a - r / 2, t, r, 60); dot(0xffc93c, a, t, r); poly(0xffc93c, [a - r * 0.6, t - r * 0.7], [a, t - r * 2], [a + r * 0.6, t - r * 0.7]); } }
    if (spot === 'torii') { rect(0xd22a2a, 45, 90, 18, 160); rect(0xd22a2a, 237, 90, 18, 160); rect(0x1e1e26, 20, 74, 260, 14); rect(0xd22a2a, 26, 88, 248, 14); rect(0xd22a2a, 45, 122, 210, 10); for (let i = 0; i < 14; i++) dot(0xffa8cc, (i * 53) % 300, 30 + (i * 37) % 60, 7); }
    if (spot === 'pyramid') { for (let i = 0; i < 5; i++) rect(i % 2 ? th.wall[0] : th.wall[1], 20 + i * 14, 210 - i * 24, 150 - i * 28, 26); for (const [a, b] of [[230, 150], [268, 170]]) { rect(0x5a4028, a, b, 10, 80); dot(0x2f9a48, a + 5, b, 34, 26); } }
    if (spot === 'giraffe') { for (const k of [50, 66, 92, 108]) rect(0xe8b848, k, 180, 7, 55); dot(0xe8b848, 82, 180, 40, 22); poly(0xe8b848, [95, 170], [125, 80], [140, 86], [118, 185]); dot(0xe8b848, 141, 80, 22, 12); for (const [a, b] of [[70, 178], [96, 186], [114, 140], [124, 110]]) dot(0x8a5424, a, b, 6); rect(0x6a4a2a, 230, 160, 8, 70); dot(0x5a7a2a, 234, 158, 52, 14); }
    if (spot === 'temple') { rect(th.wall[0], 30, 175, 100, 55); for (let i = 0; i < 6; i++) rect(i % 2 ? th.wall[0] : 0xf0dcae, 38 + i * 7, 161 - i * 15, 84 - i * 14, 15); dot(0xffc93c, 80, 74, 10); x.strokeStyle = 'rgba(200,225,255,.55)'; x.lineWidth = 2; for (let i = 0; i < 60; i++) { x.beginPath(); x.moveTo((i * 71) % 300, (i * 43) % 280); x.lineTo((i * 71) % 300 - 6, (i * 43) % 280 + 16); x.stroke(); } }
    if (spot === 'yurt') { rect(0xece6d6, 30, 180, 115, 50); poly(0xd8d0bc, [20, 182], [88, 135], [155, 182]); rect(0xc43a2a, 30, 184, 115, 9); rect(0x8a3a20, 74, 196, 28, 34); dot(0x60ff90, 222, 100, 42, 11); dot(0xc0e8ff, 222, 90, 18, 13); poly(0x60ff90, [205, 105], [240, 105], [262, 190], [185, 190]); x.clearRect(0, 0, 0, 0); }
    if (spot === 'light') { rect(0x2a86b0, 0, 196, 110, 30); for (let i = 0; i < 6; i++) rect(i % 2 ? 0xd8384a : 0xfaf4ec, 40 + i * 3, 195 - i * 24, 44 - i * 6, 24); dot(0xffe890, 62, 62, 13); rect(0x8a5a34, 240, 140, 9, 90); for (let i = 0; i < 6; i++) dot(0x2f9a58, 244 + Math.cos(i) * 26, 138 + Math.sin(i) * 11, 26, 7); }
    for (let i = 0; i < (th.snowy || region.theme === 'snow' ? 70 : 0); i++) dot(0xffffff, (i * 97) % 300, (i * 61) % 290, 1 + i % 3);
    return covers[region.id] = c.toDataURL();
  }

  return { tree, house, landmark, cover };
})();
