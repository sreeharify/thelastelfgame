// The elves, built from rounded pieces that overlap at every joint, so nothing splits apart.
// Writes them into G.DATA in the same form as the other models.
(() => {
  const T = THREE, V = (x, y, z) => new T.Vector3(x, y, z), UP = V(0, 1, 0);

  // a shape in one colour, moved into place
  function piece(list, geo, color, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    g.applyMatrix4(new T.Matrix4().compose(V(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz)), V(sx, sy, sz)));
    list.push({ g, color });
  }
  const ball = (r, n) => new T.SphereGeometry(r, n, Math.max(3, Math.round(n * 0.6)));
  // a limb: tapered tube with a ball at each end
  function limb(list, a, b, r1, r2, color, n) {
    const d = b.clone().sub(a), len = d.length();
    const g = new T.CylinderGeometry(r2, r1, len, n, 1, true);
    g.applyQuaternion(new T.Quaternion().setFromUnitVectors(UP, d.normalize()));
    const mid = a.clone().add(b).multiplyScalar(0.5);
    piece(list, g, color, mid.x, mid.y, mid.z);
    const m = n > 6 ? n : Math.max(4, n - 1);
    if (n <= 3) return;                    // far away, the joints cannot be seen
    piece(list, ball(r1, m), color, a.x, a.y, a.z);
    piece(list, ball(r2, m), color, b.x, b.y, b.z);
  }
  // flatten to the game's format: millimetres and colour bytes
  function pack(list) {
    const pos = [], col = [];
    for (const { g, color } of list) {
      const p = g.attributes.position.array;
      for (let i = 0; i < p.length; i += 3) {
        pos.push(Math.round(p[i] * 1000), Math.round(p[i + 1] * 1000), Math.round(p[i + 2] * 1000));
        col.push(color >> 16 & 255, color >> 8 & 255, color & 255);
      }
    }
    const b64 = bytes => { let s = ''; for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192)); return btoa(s); };
    return { p: b64(new Uint8Array(new Int16Array(pos).buffer)), c: b64(new Uint8Array(col)) };
  }

  const FRIEND = { skin: 0xf3c9a4, coat: 0x23964a, dark: 0x156032, trim: 0xf4f7ff, belt: 0x3a2416, gold: 0xffcf3c, legs: 0x1c6b39, boot: 0x6e3b20, hat: 0xd7202a, pom: 0xffffff, eye: 0x1c1410, hair: 0x7a4a22 };
  const FOE = { skin: 0x9fd65a, coat: 0x7a35b8, dark: 0x4a1c78, trim: 0xc8323c, belt: 0x17121f, gold: 0xd9a520, legs: 0x241a36, boot: 0x17121f, hat: 0x3a1c5e, pom: 0xe0282e, eye: 0xff2a18, hair: 0x15101c };

  function head(list, c, n) {
    limb(list, V(0, 1.36, 0), V(0, 1.5, 0), 0.085, 0.085, c.skin, n);                  // neck
    piece(list, ball(0.25, n + 4), c.skin, 0, 1.67, 0, 1, 1.02, 0.96);
    for (const s of [-1, 1]) {
      piece(list, new T.ConeGeometry(0.085, 0.34, Math.max(4, n - 2)), c.skin, s * 0.34, 1.69, -0.02, 1, 1, 0.5, 0, 0, -s * 1.3);   // pointed ears, rooted in the head
      piece(list, ball(0.034, n > 4 ? 6 : 4), c.eye, s * 0.09, 1.69, 0.228, 1, 1.25, 0.6);
      if (n > 4) piece(list, ball(0.05, 5), c.hair, s * 0.09, 1.755, 0.205, 1.2, 0.35, 0.6, 0, 0, s * (c === FOE ? 0.45 : -0.1));   // brows
    }
    if (n > 4) piece(list, ball(0.042, 5), c.skin, 0, 1.63, 0.245);                     // nose
    if (n > 4) piece(list, ball(0.055, 5), c === FOE ? 0x2a0e0e : 0x9a4a3a, 0, 1.565, 0.22, 1.2, c === FOE ? 0.4 : 0.22, 0.5);
    piece(list, ball(0.255, n + 4), c.hair, 0, 1.69, -0.035, 1.02, 0.98, 0.95);          // hair at the back
    // hat: a cap that hugs the head, a fur brim, and a tail that droops behind to its bobble
    const tilt = -0.2;
    piece(list, new T.SphereGeometry(0.272, n + 4, n > 6 ? 5 : 3, 0, Math.PI * 2, 0, Math.PI * 0.42), c.hat, 0, 1.72, -0.02, 1, 1.1, 1, tilt);
    piece(list, new T.TorusGeometry(0.262, 0.045, n > 6 ? 6 : 4, n + 5), c.trim, 0, 1.797, -0.036, 1, 1, 1, Math.PI / 2 + tilt);
    const path = [V(0, 1.93, -0.07), V(0.02, 2.09, -0.12), V(0.07, 2.13, -0.27), V(0.13, 2.02, -0.39), V(0.17, 1.86, -0.43)];
    const radius = [0.17, 0.115, 0.078, 0.052, 0.035];
    for (let i = 0; i < path.length - 1; i++) limb(list, path[i], path[i + 1], radius[i], radius[i + 1], c.hat, n);
    piece(list, ball(0.085, n), c.pom, 0.175, 1.83, -0.435);
  }

  function torso(list, c, n) {
    const profile = [[0.001, 0.64], [0.27, 0.66], [0.25, 0.8], [0.215, 0.96], [0.235, 1.14], [0.27, 1.3], [0.2, 1.4], [0.08, 1.46], [0.001, 1.47]]
      .map(([x, y]) => new T.Vector2(x, y));
    piece(list, new T.LatheGeometry(profile, n + 4), c.coat, 0, 0, 0, 1, 1, 0.78);
    piece(list, new T.TorusGeometry(0.225, 0.038, n > 6 ? 6 : 3, n + 4), c.belt, 0, 0.93, 0, 1, 0.8, 1, Math.PI / 2);
    piece(list, new T.BoxGeometry(0.1, 0.085, 0.04), c.gold, 0, 0.93, 0.205);
    for (let i = 0; n > 4 && i < 9; i++) {                                             // jagged hem and collar
      const a = i / 9 * Math.PI * 2;
      piece(list, new T.ConeGeometry(0.075, 0.14, 4), c.dark, Math.sin(a) * 0.235, 0.63, Math.cos(a) * 0.185, 1, 1, 0.5, Math.PI, a);
      piece(list, new T.ConeGeometry(0.06, 0.12, 4), c.trim, Math.sin(a) * 0.14, 1.375, Math.cos(a) * 0.125 + 0.01, 1, 1, 0.45, Math.PI, a);
    }
    if (n > 4) for (const y of [1.04, 1.17]) piece(list, ball(0.026, 5), c.gold, 0, y, y > 1.1 ? 0.195 : 0.175);
  }
  // an arm from the shoulder, swung by `a` (forward is negative)
  function arm(list, c, s, a, n, origin) {
    const from = V(s * 0.27, 1.32, 0).sub(origin);
    const elbow = from.clone().add(V(s * 0.13, -0.27, 0).applyAxisAngle(V(1, 0, 0), a));
    const hand = from.clone().add(V(s * 0.2, -0.54, 0.02).applyAxisAngle(V(1, 0, 0), a));
    limb(list, from, elbow, 0.1, 0.078, c.coat, n);
    limb(list, elbow, hand, 0.075, 0.06, c.coat, n);
    if (n > 4) piece(list, ball(0.072, n), c.trim, ...elbow.clone().lerp(hand, 0.82).toArray(), 1, 0.8, 1);
    piece(list, ball(0.082, n), c.skin, hand.x, hand.y - 0.035, hand.z);
    return hand;
  }
  function leg(list, c, s, a, n, origin) {
    const from = V(s * 0.13, 0.74, 0).sub(origin);
    const at = (y, z) => from.clone().add(V(0, y, z).applyAxisAngle(V(1, 0, 0), a));
    const knee = at(-0.32, 0.015), ankle = at(-0.61, 0);
    limb(list, from, knee, 0.115, 0.082, c.legs, n);
    limb(list, knee, ankle, 0.082, 0.066, c.legs, n);
    limb(list, at(-0.52, 0), ankle, 0.098, 0.092, c.boot, n);
    limb(list, ankle, at(-0.66, 0.13), 0.092, 0.07, c.boot, n);                         // foot
    limb(list, at(-0.66, 0.13), at(-0.6, 0.23), 0.06, 0.022, c.boot, n);                // curled toe
    if (n > 4) piece(list, ball(0.03, 4), c.gold, ...at(-0.59, 0.24).toArray());
  }

  const NONE = V(0, 0, 0);
  function walk(k, n) {
    const phase = k / 8 * Math.PI * 2, swing = Math.sin(phase) * 0.6, bob = Math.abs(Math.cos(phase)) * 0.045, list = [];
    head(list, FOE, n); torso(list, FOE, n);
    for (const s of [-1, 1]) { arm(list, FOE, s, swing * s * 0.8 - 0.1, n, NONE); }
    list.forEach(o => o.g.translate(0, bob, 0));
    for (const s of [-1, 1]) leg(list, FOE, s, -swing * s, n, NONE);
    return pack(list);
  }
  const part = build => { const list = []; build(list); return pack(list); };
  const frames = n => Array.from({ length: 8 }, (_, k) => walk(k, n));

  // enemy elf: walk cycle, far-away version, and the pieces it falls into
  const near = frames(6), far = frames(3);
  const joined = parts => ({ frames: parts.map(f => f.p), c: parts[0].c });
  const piecesOf = [
    [1, 0, l => head(l, FOE, 6)], [1, 2, l => torso(l, FOE, 6)],
    [1, 3, l => arm(l, FOE, -1, 0, 6, NONE)], [1, 4, l => arm(l, FOE, 1, 0, 6, NONE)],
    [2, 5, l => leg(l, FOE, -1, 0, 6, NONE)], [2, 6, l => leg(l, FOE, 1, 0, 6, NONE)]
  ];
  const elf = joined(near);
  elf.lod = joined(far);
  elf.doll = {
    pts: [[0, 1.68, 0], [0, 1.4, 0], [0, 0.72, 0], [-0.47, 0.8, 0], [0.47, 0.8, 0], [-0.13, 0, 0], [0.13, 0, 0]],
    parts: piecesOf.map(([a, b, build]) => Object.assign({ a, b }, part(build)))
  };
  G.DATA.swarm.elf = elf;

  // you: separate limbs, each turning about its own joint
  const limbAt = (o, build) => Object.assign({ o: o.toArray() }, part(l => build(l, o)));
  G.DATA.hero = {
    parts: {
      torso: Object.assign({ o: [0, 0, 0] }, part(l => { head(l, FRIEND, 10); torso(l, FRIEND, 10); })),
      armL: limbAt(V(-0.27, 1.32, 0), (l, o) => arm(l, FRIEND, -1, 0, 8, o)),
      armR: limbAt(V(0.27, 1.32, 0), (l, o) => arm(l, FRIEND, 1, 0, 8, o)),
      legL: limbAt(V(-0.13, 0.74, 0), (l, o) => leg(l, FRIEND, -1, 0, 8, o)),
      legR: limbAt(V(0.13, 0.74, 0), (l, o) => leg(l, FRIEND, 1, 0, 8, o))
    }
  };
})();
