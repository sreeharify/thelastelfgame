// Characters, your jeep, the sledge, the gun, defences and barricades.
G.Models = (() => {
  const T = THREE, { mesh, glow, merge, mergedMat } = G.World;

  const A = G.Assets;

  // ---------- black gunmetal, rounded ----------
  const BLACK = 0x22242a, DARK = 0x101115, EDGE = 0x5c636f, BRASS = 0xc9952c;
  const gunMats = {};
  const gunMat = (color, metal = 0.55, rough = 0.36) => gunMats[color] || (gunMats[color] = new THREE.MeshStandardMaterial({ color, metalness: metal, roughness: rough, emissive: new THREE.Color(color).multiplyScalar(0.22) }));
  function add(parent, geo, color, x = 0, y = 0, z = 0) {
    const m = new T.Mesh(geo, gunMat(color)); m.position.set(x, y, z); parent.add(m); return m;
  }
  // a tube lying along the barrel (z), with softened ends
  function tube(parent, r, len, color, x = 0, y = 0, z = 0, n = 18) {
    const b = Math.min(r * 0.3, len * 0.2);
    const pts = [[0.001, -len / 2], [r - b, -len / 2], [r, -len / 2 + b], [r, len / 2 - b], [r - b, len / 2], [0.001, len / 2]].map(p => new T.Vector2(p[0], p[1]));
    const g = new T.LatheGeometry(pts, n); g.rotateX(Math.PI / 2);
    return add(parent, g, color, x, y, z);
  }
  // a box with every edge rounded off
  function soft(parent, w, h, d, color, x = 0, y = 0, z = 0, r = 0.03) {
    r = Math.min(r, w / 2.2, h / 2.2, d / 2.2);
    const s = new T.Shape(), a = w / 2 - r, c = h / 2 - r;
    s.moveTo(-a, -h / 2 + r); s.absarc(a, -c, 0.0001, -Math.PI / 2, 0); s.absarc(a, c, 0.0001, 0, Math.PI / 2);
    s.absarc(-a, c, 0.0001, Math.PI / 2, Math.PI); s.absarc(-a, -c, 0.0001, Math.PI, Math.PI * 1.5);
    const g = new T.ExtrudeGeometry(s, { depth: d - 2 * r, bevelEnabled: true, bevelSize: r, bevelThickness: r, bevelSegments: 3, curveSegments: 4 });
    g.translate(0, 0, -(d - 2 * r) / 2);
    return add(parent, g, color, x, y, z);
  }

  // You: the elf commander (stage 1).
  function commander() {
    const g = new T.Group(), limbs = [], hero = G.DATA.hero.parts;
    const part = (d, parent) => {
      const m = new T.Mesh(A.shape(d.p, d.c), A.actorMat);
      m.position.set(...d.o); m.castShadow = true; parent.add(m);
      return m;
    };
    part(hero.torso, g);
    for (const n of ['armL', 'legL', 'armR', 'legR']) limbs.push(part(hero[n], g));
    const gun = new T.Group();
    gun.position.set(0, 1.19, 0.47); g.add(gun);
    soft(gun, 0.15, 0.17, 0.46, BLACK, 0, 0, 0, 0.05);                              // receiver
    soft(gun, 0.09, 0.14, 0.26, DARK, 0, -0.02, -0.33, 0.04);                       // stock
    tube(gun, 0.068, 0.3, BLACK, 0, 0.005, 0.37);                                   // handguard
    for (let i = 0; i < 4; i++) add(gun, new T.TorusGeometry(0.068, 0.008, 6, 18), EDGE, 0, 0.005, 0.27 + i * 0.065);
    tube(gun, 0.032, 0.36, EDGE, 0, 0.01, 0.68);                                    // barrel
    tube(gun, 0.046, 0.09, DARK, 0, 0.01, 0.88);                                    // muzzle
    const mag = soft(gun, 0.07, 0.24, 0.11, DARK, 0, -0.18, 0.1, 0.03); mag.rotation.x = 0.28;
    soft(gun, 0.065, 0.15, 0.08, DARK, 0, -0.13, -0.14, 0.03).rotation.x = -0.3;    // grip
    tube(gun, 0.045, 0.24, BLACK, 0, 0.14, 0.02);                                   // scope
    for (const z of [-0.06, 0.1]) soft(gun, 0.035, 0.06, 0.035, EDGE, 0, 0.1, z, 0.01);
    mesh('sphere', 0x55e0ff, 0.034, 0.034, 0.012, 0, 0.14, 0.145, gun, { emissive: 0x2090c0 });
    add(gun, new T.TorusGeometry(0.035, 0.008, 6, 14, Math.PI), EDGE, 0, -0.085, -0.05).rotation.set(Math.PI, Math.PI / 2, 0);   // trigger guard
    const flash = glow(0xffc24a, 0.7, gun, 0, 0.01, 0.98); flash.visible = false;
    g.scale.setScalar(1.3);
    g.userData = { limbs, gun, flash };
    holdGun(g, 0);
    return g;
  }
  // arms forward on the gun; kick (0..1) is the recoil
  function holdGun(g, kick) {
    const u = g.userData, [armL, , armR] = u.limbs;
    armL.rotation.set(-1.25 + kick * 0.12, 0, 0.34); armR.rotation.set(-1.2 + kick * 0.12, 0, -0.34);
    u.gun.position.z = 0.47 - kick * 0.11;
    u.gun.rotation.x = -kick * 0.09;
    u.flash.visible = kick > 0.65;
    if (u.flash.visible) u.flash.material.rotation = Math.random() * 6;
  }

  // Santa is built from separate limbs so he can walk, bend down and carry things.
  function santa() {
    const g = new T.Group(), body = new T.Group(), data = G.DATA.santa.parts, u = g.userData;
    const part = (d, parent) => {
      const m = new T.Mesh(A.shape(d.p, d.c, true), A.actorMat);
      m.position.set(...d.o); m.castShadow = true; parent.add(m);
      return m;
    };
    const waist = data.legL.o[1];
    const top = new T.Group(); top.position.y = waist; body.add(top);      // everything above the hips bends here
    const upper = new T.Group(); upper.position.y = -waist; top.add(upper);
    part(data.torso, upper);
    u.armL = part(data.armL, upper); u.armR = part(data.armR, upper);
    u.legL = part(data.legL, body); u.legR = part(data.legR, body);
    u.body = body; u.top = top; g.add(body);
    g.scale.setScalar(1.1);
    const gift = gift3d(0x2e7dff, 0.75); gift.position.set(0, 1.35, 1.0); g.add(gift);
    gift.visible = false; u.gift = gift;
    return g;
  }
  // how = { walk: step counter or 0, bend: 0..1, carry, scared, wave }
  function animSanta(g, how, t) {
    const u = g.userData, w = how.walk ? Math.sin(how.walk) : 0, bend = how.bend || 0;
    u.legL.rotation.x = w * 0.75; u.legR.rotation.x = -w * 0.75;
    u.body.position.y = how.walk ? Math.abs(Math.cos(how.walk)) * 0.09 : Math.sin(t * 2.4) * 0.012;
    u.body.rotation.z = how.walk ? w * 0.07 : 0;
    u.body.position.x = how.scared ? Math.sin(t * 55) * 0.05 : 0;
    u.top.rotation.x = bend * 1.05 - (how.scared ? 0.18 : 0);
    let l = -w * 0.6, r = w * 0.6, out = 0.05;
    if (how.carry || bend > 0.1) l = r = -1.25 - bend * 0.2;
    if (how.scared) { l = r = -2.3 + Math.sin(t * 22) * 0.2; out = 0.35; }
    u.armL.rotation.set(l, 0, -out); u.armR.rotation.set(r, 0, out);
    if (how.wave) u.armR.rotation.set(0, 0, 2.5 + Math.sin(t * 9) * 0.35);
  }

  // Every present ever loaded stays piled on the sledge.
  function giftPile(parent) {
    const names = ['giftA', 'giftB', 'giftC'];
    const piles = names.map(n => {
      const m = new T.InstancedMesh(A.geo(n), mergedMat, 700);
      m.count = 0; m.frustumCulled = false; parent.add(m);
      return m;
    });
    const o = new T.Object3D(), hash = i => Math.abs(Math.sin(i * 91.7) * 1000) % 1;
    let total = 0;
    return {
      get count() { return total; },
      place(i) {      // where present number i sits, in sledge space
        const col = i % 4, row = Math.floor(i / 4) % 6, layer = Math.floor(i / 24);
        return new T.Vector3((col - 1.5) * 0.52 + (hash(i) - 0.5) * 0.14 + (layer % 2) * 0.08,
          1.3 + layer * 0.45, 0.15 + row * 0.5 + (hash(i + 7) - 0.5) * 0.12);
      },
      set(n) {
        n = Math.min(n, 2100);
        for (let i = total; i < n; i++) {
          const m = piles[i % 3];
          o.position.copy(this.place(i)); o.rotation.set(0, (hash(i + 3) - 0.5) * 1.2, 0); o.scale.setScalar(0.85 + hash(i + 5) * 0.3);
          o.updateMatrix(); m.setMatrixAt(m.count++, o.matrix); m.instanceMatrix.needsUpdate = true;
        }
        if (n < total) piles.forEach((m, k) => m.count = Math.floor((n + 2 - k) / 3));
        total = n;
      }
    };
  }

  // Coins piled on your back, column beside column, as many as you own.
  const coinGeo = new T.CylinderGeometry(0.2, 0.2, 0.075, 8);
  const coinMat = new T.MeshLambertMaterial({ color: 0xffc83d, emissive: 0x8a5a00 });
  function coinPile(parent) {
    const m = new T.InstancedMesh(coinGeo, coinMat, 5000), o = new T.Object3D();
    m.count = 0; m.frustumCulled = false; parent.add(m);
    const place = i => {
      const c = Math.floor(i / 14);
      return o.position.set((c % 5 - 2) * 0.34, 0.45 + (i % 14) * 0.08, -0.45 - Math.floor(c / 5) * 0.36);
    };
    for (let i = 0; i < 5000; i++) { place(i); o.updateMatrix(); m.setMatrixAt(i, o.matrix); }
    return { set(n) { m.count = Math.max(0, Math.min(5000, n)); }, top: n => place(Math.max(0, Math.min(4999, n - 1))).clone() };
  }

  // the colour picks which wrapping you get; origin is the middle of the box
  function gift3d(color, s = 1) {
    const g = new T.Group();
    A.mesh(['giftA', 'giftB', 'giftC'][color % 3], g, 0, -0.5, 0, 1.9);
    g.scale.setScalar(s);
    return g;
  }

  // Sledge faces -Z.
  function sledge() {
    const g = new T.Group();
    const body = A.mesh('sled', g, 0, 0, 0.2);
    body.scale.set(4.8, 3.2, 4.4); body.rotation.y = Math.PI;
    // reindeer
    g.userData.deer = [];
    for (const z of [-4.5, -7]) for (const s of [-0.9, 0.9]) {
      const d = new T.Group(); d.position.set(s, 0, z); g.add(d); g.userData.deer.push(d);
      A.mesh('reindeer', d, 0, 0, 0, 2.1).rotation.y = Math.PI;
      if (z < -5) glow(0xff3030, 0.6, d, 0, 1.35, -1.3);
      mesh('box', 0xc4161c, 0.05, 0.05, 2.6, -s * 0.3, 1.0, 1.7, d);
    }
    return g;
  }

  // the screen in the dashboard where you set the route
  function autodrive(parent) {
    const canvas = document.createElement('canvas'); canvas.width = 640; canvas.height = 400;
    const tex = new T.CanvasTexture(canvas); tex.encoding = T.sRGBEncoding; tex.anisotropy = 4;
    const unit = new T.Group(); unit.position.set(0.2, 1.8, -0.9); unit.rotation.x = -0.22; parent.add(unit);
    soft(unit, 0.82, 0.54, 0.07, DARK, 0, 0, -0.04, 0.025);
    soft(unit, 0.08, 0.2, 0.05, BLACK, 0, -0.33, -0.06, 0.015);
    const face = new T.Mesh(new T.PlaneGeometry(0.76, 0.475), new T.MeshBasicMaterial({ map: tex, toneMapped: false }));
    unit.add(face);
    let drawn = -1;
    function draw(phase) {                         // 0 search · 1 route · 2 autodrive on · 3 go
      if (phase === drawn) return;
      drawn = phase;
      const x = canvas.getContext('2d');
      x.fillStyle = '#081a2c'; x.fillRect(0, 0, 640, 400);
      x.fillStyle = '#6fd6ff'; x.font = 'bold 30px Arial'; x.textAlign = 'left'; x.fillText('❄ ELF-DRIVE', 26, 44);
      x.fillStyle = '#55ff99'; x.beginPath(); x.arc(610, 34, 9, 0, 7); x.fill();
      x.fillStyle = '#10334e'; x.fillRect(20, 62, 600, 150);
      x.strokeStyle = '#1d4a6c'; x.lineWidth = 2;
      for (let i = 1; i < 12; i++) { x.beginPath(); x.moveTo(20 + i * 50, 62); x.lineTo(20 + i * 50, 212); x.stroke(); }
      x.fillStyle = '#55ff99'; x.beginPath(); x.moveTo(60, 122); x.lineTo(90, 140); x.lineTo(60, 158); x.fill();
      if (phase) {
        x.strokeStyle = '#4fd1ff'; x.lineWidth = 8; x.beginPath(); x.moveTo(96, 140); x.bezierCurveTo(240, 80, 380, 200, 556, 130); x.stroke();
        x.fillStyle = '#ff5048'; x.beginPath(); x.arc(562, 126, 17, 0, 7); x.fill();
      }
      const row = (y, label, value, color) => {
        x.fillStyle = '#132a44'; x.fillRect(20, y, 600, 56);
        x.fillStyle = '#8fa8c8'; x.font = '22px Arial'; x.textAlign = 'left'; x.fillText(label, 38, y + 36);
        x.fillStyle = color; x.font = 'bold 28px Arial'; x.textAlign = 'right'; x.fillText(value, 600, y + 38);
      };
      row(224, 'DESTINATION', phase ? 'NORTH POLE BASE' : 'search…', phase ? '#ffd24a' : '#66809c');
      row(286, 'AUTODRIVE', phase >= 2 ? 'ON' : 'OFF', phase >= 2 ? '#55ff99' : '#ff8080');
      if (phase === 3) { x.fillStyle = '#22b35a'; x.fillRect(20, 348, 600, 44); x.fillStyle = '#fff'; x.font = 'bold 30px Arial'; x.textAlign = 'center'; x.fillText('G O !', 320, 381); }
      tex.needsUpdate = true;
    }
    draw(1);
    unit.visible = false;
    return { unit, draw };
  }

  // Open-top jeep facing -Z.
  function car() {
    const g = new T.Group(), paint = 0x2f4a33, dark = 0x15171b, metal = { metalness: 0.6, roughness: 0.4 };
    const rollbar = g.userData.rollbar = [], wheels = g.userData.wheels = [];
    mesh('box', dark, 2.3, 0.2, 4.2, 0, 0.75, 0, g);                       // floor
    mesh('box', paint, 2.2, 0.35, 1.5, 0, 1.2, -1.95, g, metal);           // hood
    mesh('box', paint, 0.5, 0.12, 1.5, 0, 1.4, -1.95, g, metal);
    mesh('box', dark, 1.6, 0.4, 0.12, 0, 1.05, -2.75, g);                  // grille
    for (const s of [-1, 1]) {
      mesh('box', paint, 0.16, 0.65, 2.7, s * 1.13, 1.15, 0.45, g, metal); // low doors
      mesh('box', dark, 0.2, 0.08, 2.7, s * 1.13, 1.5, 0.45, g);
      mesh('box', paint, 0.5, 0.18, 1.1, s * 1.15, 1.2, -1.7, g, metal);   // fenders
      const post = mesh('box', dark, 0.09, 1.38, 0.09, s * 1.08, 2.1, -0.95, g); post.rotation.x = 0.25; rollbar.push(post);
      rollbar.push(mesh('box', dark, 0.1, 1.4, 0.1, s * 1.08, 1.9, 1.35, g));   // roll bar
      for (const z of [-1.7, 1.45]) {
        const wheel = new T.Group(); wheel.position.set(s * 1.22, 0.55, z); g.add(wheel);
        mesh('cyl', 0x0c0c0e, 0.55, 0.42, 0.55, 0, 0, 0, wheel).rotation.z = Math.PI / 2;
        mesh('cyl', 0x9aa4b5, 0.22, 0.45, 0.22, 0, 0, 0, wheel, metal).rotation.z = Math.PI / 2;
        // rocket under each wheel, only lit while flying
        const flame = new T.Group(); wheel.add(flame); flame.visible = false;
        mesh('cyl', 0x9aa4b5, 0.3, 0.5, 0.3, -s * 0.1, 0, 0, flame, metal).rotation.z = Math.PI / 2;
        mesh('cone', 0xffa022, 0.34, 1.5, 0.34, -s * 0.1 + s * 1.0, 0, 0, flame, { emissive: 0xff7a10, emissiveIntensity: 2 }).rotation.z = -s * Math.PI / 2;
        glow(0xff9a30, 2.6, flame, s * 0.9, 0, 0);
        wheels.push({ wheel, flame, s });
      }
      mesh('sphere', 0xfff3c4, 0.14, 0.14, 0.08, s * 0.75, 1.15, -2.74, g, { emissive: 0xfff0b0, emissiveIntensity: 2 });
      glow(0xfff0b0, 0.5, g, s * 0.75, 1.15, -2.85);
    }
    rollbar.push(mesh('box', dark, 2.2, 0.07, 0.07, 0, 2.77, -0.78, g));                 // windshield top
    rollbar.push(mesh('box', dark, 2.26, 0.1, 0.1, 0, 2.6, 1.35, g));
    mesh('box', paint, 2.3, 0.65, 0.16, 0, 1.15, 1.85, g, metal);          // tailgate
    // dashboard
    mesh('box', dark, 2.2, 0.35, 0.4, 0, 1.35, -1.05, g);
    for (let i = 0; i < 3; i++) {
      const c = mesh('cyl', 0x071018, 0.11, 0.03, 0.11, -0.72 + i * 0.27, 1.52, -0.84, g, { emissive: 0x1a6f8f }); c.rotation.x = 1.2;
    }
    // steering wheel with your elf hands
    const wheel = new T.Group(); wheel.position.set(-0.45, 1.52, -0.62); wheel.rotation.x = -0.45; g.add(wheel);
    const spin = new T.Group(); wheel.add(spin);
    spin.add(new T.Mesh(new T.TorusGeometry(0.33, 0.042, 10, 30), G.World.mat(dark)));
    mesh('box', dark, 0.62, 0.05, 0.04, 0, 0, 0, spin);
    g.userData.wheel = spin;
    g.userData.screen = autodrive(g);
    // holiday decorations
    A.mesh('nutcracker', g, 0.82, 1.52, -1.08, 0.38);
    A.mesh('wreath', g, 0, 0.78, -2.86, 0.95).rotation.y = Math.PI;
    for (const x of [-0.6, 0.6]) A.mesh('lights', g, x, 1.3, 1.97, 1.1);
    for (const s of [-1, 1]) A.mesh('cane', g, s * 1.15, 1.28, -2.15, 1.3).rotation.y = s > 0 ? Math.PI : 0;
    // you, manning the back of the jeep: only shown when the camera looks from outside
    const driver = commander(); driver.position.set(0, 0.85, 0.75); driver.scale.setScalar(1.25); driver.visible = false; g.add(driver);
    g.userData.driver = driver;
    return g;
  }

  // First person minigun, attached to the camera.
  function gun() {
    const g = new T.Group(), barrel = new T.Group(); g.add(barrel);
    for (let i = 0; i < 6; i++) {
      const a = i / 6 * Math.PI * 2, x = Math.cos(a) * 0.072, y = Math.sin(a) * 0.072;
      tube(barrel, 0.022, 0.82, BLACK, x, y, -0.79, 12);
      tube(barrel, 0.029, 0.08, DARK, x, y, -1.19, 12);                              // muzzles
      add(barrel, new T.CircleGeometry(0.012, 10), 0x000000, x, y, -1.232).rotation.y = Math.PI;
    }
    tube(barrel, 0.026, 0.9, EDGE, 0, 0, -0.77, 12);                                 // spindle
    for (const [z, len] of [[-1.08, 0.035], [-0.78, 0.028], [-0.45, 0.06]]) {
      tube(barrel, 0.106, len, BLACK, 0, 0, z, 24);
      add(barrel, new T.TorusGeometry(0.106, 0.006, 8, 30), EDGE, 0, 0, z - len / 2);
    }
    // motor housing and receiver
    tube(g, 0.142, 0.2, BLACK, 0, 0, -0.31, 28);
    for (let i = 0; i < 3; i++) add(g, new T.TorusGeometry(0.143, 0.007, 8, 32), EDGE, 0, 0, -0.37 + i * 0.06);
    soft(g, 0.27, 0.22, 0.46, BLACK, 0, -0.015, 0.0, 0.08);
    tube(g, 0.085, 0.3, DARK, 0.1, 0.075, -0.06, 20);                                // drive motor
    for (let i = 0; i < 5; i++) add(g, new T.TorusGeometry(0.086, 0.005, 6, 24), EDGE, 0.1, 0.075, -0.17 + i * 0.055);
    for (const s of [-1, 1]) {
      for (let i = 0; i < 4; i++) soft(g, 0.006, 0.09, 0.022, 0x000000, s * 0.137, -0.02, -0.1 + i * 0.06, 0.002);     // vents
      for (const [y, z] of [[0.06, -0.19], [-0.09, -0.19], [0.06, 0.18], [-0.09, 0.18]]) tube(g, 0.012, 0.012, EDGE, s * 0.138, y, z, 10).rotation.y = Math.PI / 2;   // bolts
    }
    // carry rail and sights
    soft(g, 0.06, 0.035, 0.5, DARK, -0.02, 0.135, -0.05, 0.012);
    for (let i = 0; i < 9; i++) soft(g, 0.07, 0.014, 0.022, EDGE, -0.02, 0.156, -0.26 + i * 0.05, 0.005);
    add(g, new T.TorusGeometry(0.038, 0.009, 8, 22), BLACK, -0.02, 0.215, -0.24);
    soft(g, 0.014, 0.05, 0.018, BLACK, -0.02, 0.17, -0.24, 0.004);
    mesh('sphere', 0xff3020, 0.007, 0.007, 0.007, -0.02, 0.215, -0.24, g, { emissive: 0xff2010, emissiveIntensity: 2 });
    // ammunition drum and belt
    tube(g, 0.115, 0.17, BLACK, -0.27, -0.14, 0.05, 26);
    for (const z of [-0.04, 0.14]) add(g, new T.TorusGeometry(0.1, 0.01, 8, 28), EDGE, -0.27, -0.14, z);
    for (let i = 0; i < 9; i++) {
      const k = i / 8, x = -0.27 + k * 0.14, y = -0.03 + Math.sin(k * Math.PI) * 0.035 - k * 0.01;
      tube(g, 0.013, 0.075, BRASS, x, y, 0.02 + k * 0.01, 8);
      tube(g, 0.007, 0.03, 0x8a4a20, x, y, -0.035 + k * 0.01, 8);
    }
    // grips and your hands: round fingers wrapped round the handles
    for (const s of [-1, 1]) {
      tube(g, 0.024, 0.17, DARK, s * 0.17, -0.1, 0.33).rotation.x = Math.PI / 2;
      soft(g, 0.06, 0.03, 0.13, BLACK, s * 0.14, -0.03, 0.27, 0.012);
      const hand = new T.Group(); hand.position.set(s * 0.17, -0.11, 0.34); g.add(hand);
      const skin = G.World.mat(0x2aa04e);
      const blob = (x, y, z, sx, sy, sz) => { const m = new T.Mesh(new T.SphereGeometry(1, 14, 10), skin); m.position.set(x, y, z); m.scale.set(sx, sy, sz); hand.add(m); };
      blob(s * 0.028, -0.005, 0.02, 0.045, 0.062, 0.058);                             // palm
      for (let i = 0; i < 4; i++) { const t = new T.Mesh(new T.TorusGeometry(0.036, 0.0145, 8, 14, Math.PI * 1.35), skin); t.position.set(0, 0.04 - i * 0.028, -0.004); t.rotation.set(Math.PI / 2, 0, s > 0 ? -2.1 : 1.0); hand.add(t); }
      blob(-s * 0.028, 0.052, 0.018, 0.017, 0.017, 0.035);                            // thumb
      const sleeve = new T.Mesh(new T.CylinderGeometry(0.052, 0.078, 0.5, 16), G.World.mat(0x1d7c3c));
      sleeve.position.set(s * 0.11, -0.13, 0.25); sleeve.rotation.set(1.2, 0, s * 0.45); hand.add(sleeve);
      const cuff = new T.Mesh(new T.TorusGeometry(0.056, 0.022, 10, 20), G.World.mat(0xf2f5ff));
      cuff.position.set(s * 0.045, -0.04, 0.085); cuff.rotation.set(-0.45, s * 0.35, 0); hand.add(cuff);
    }
    const gold = new T.Group(); gold.visible = false; g.add(gold);
    for (const z of [-0.41, -0.22]) add(gold, new T.TorusGeometry(0.146, 0.014, 10, 32), 0xffc93c, 0, 0, z);
    soft(gold, 0.18, 0.025, 0.4, 0xffc93c, 0, 0.098, 0.02, 0.01);
    const flash = glow(0xffc24a, 0.45, g, 0, 0, -1.28); flash.visible = false;
    g.traverse(o => { o.castShadow = false; });
    g.userData = { barrel, flash, gold };
    return g;
  }

  // Each level adds one more barrel, forever (60 are drawn at most).
  function cannon(level) {
    const g = new T.Group(), head = new T.Group(), n = Math.min(60, level), cols = Math.min(6, n);
    mesh('cyl', 0x5d6c86, 1.5, 0.8, 1.5, 0, 0.4, 0, g);
    mesh('cyl', 0xc4161c, 1.15, 0.3, 1.15, 0, 0.95, 0, g);
    head.position.y = 1.5; g.add(head);
    mesh('box', 0xe9f3ff, 0.3 + cols * 0.36, 0.6, 0.9, 0, 0, 0, head);
    for (let i = 0; i < n; i++)
      mesh('cyl', 0x39414f, 0.16, 1.5, 0.16, (i % 6 - (cols - 1) / 2) * 0.36, 0.1 + Math.floor(i / 6) * 0.36, 0.8, head).rotation.x = Math.PI / 2;
    g.userData.head = head;
    return g;
  }
  function mortar(level) {
    const g = new T.Group(), head = new T.Group(), n = Math.min(60, level);
    mesh('cyl', 0x4a5a48, 1.6, 0.5, 1.6, 0, 0.25, 0, g);
    head.position.y = 0.5; g.add(head);
    for (let i = 0; i < n; i++) {
      const ring = i ? 0.55 + Math.floor((i - 1) / 8) * 0.45 : 0, a = i * Math.PI / 4;
      const tube = mesh('cyl', 0x2f3a2c, 0.26, 1.5, 0.26, Math.cos(a) * ring, 0.6, Math.sin(a) * ring, head);
      tube.rotation.x = 0.4;
      mesh('cyl', 0xffc83d, 0.29, 0.1, 0.29, 0, 0.45, 0, tube).scale.set(1.1, 0.08, 1.1);
    }
    g.userData.head = head;
    return g;
  }

  // join a model into one shape so it costs a single draw
  const baked = build => {
    const g = new T.Group(); build(g);
    const m = new T.Mesh(merge(g), mergedMat);
    return m;
  };
  // the elves' war jeep, facing +Z (towards you when it chases)
  let raiderGeo = null;
  function raider() {
    raiderGeo = raiderGeo || baked(g => {
      mesh('box', 0x4a2468, 2.4, 0.6, 3.6, 0, 1.0, 0, g);
      mesh('box', 0x331a4a, 2.2, 0.35, 1.2, 0, 1.45, 1.2, g);
      mesh('box', 0x16181d, 2.6, 0.25, 0.35, 0, 0.85, 1.95, g);
      for (const s of [-1, 1]) {
        for (const z of [-1.2, 1.2]) mesh('cyl', 0x0c0c0e, 0.55, 0.45, 0.55, s * 1.3, 0.55, z, g).rotation.z = Math.PI / 2;
        mesh('box', 0xff2a18, 0.34, 0.22, 0.1, s * 0.75, 1.15, 1.83, g);
        mesh('cone', 0xbfc8d8, 0.14, 0.6, 0.14, s * 0.9, 0.95, 2.25, g).rotation.x = Math.PI / 2;
        mesh('box', 0x16181d, 0.12, 1.2, 0.12, s * 1.1, 1.9, -0.9, g);
      }
      mesh('box', 0x16181d, 2.3, 0.12, 0.12, 0, 2.5, -0.9, g);
      mesh('cyl', 0x2a2f38, 0.18, 0.6, 0.18, 0, 1.9, 0.35, g);
      mesh('box', 0x39414f, 0.35, 0.3, 0.6, 0, 2.3, 0.4, g);
      mesh('cyl', 0x16181d, 0.08, 1.3, 0.08, 0, 2.3, 1.2, g).rotation.x = Math.PI / 2;
    }).geometry;
    const g = new T.Group(); g.add(new T.Mesh(raiderGeo, mergedMat));
    for (const s of [-1, 1]) glow(0xff3020, 1.2, g, s * 0.75, 1.15, 2.0);
    return g;
  }
  // flying saucer
  let saucerGeo = null;
  function ufo() {
    saucerGeo = saucerGeo || baked(g => {
      mesh('sphere', 0x6a7490, 2.4, 0.55, 2.4, 0, 0, 0, g);
      mesh('sphere', 0x3a4058, 1.5, 0.45, 1.5, 0, -0.35, 0, g);
      mesh('sphere', 0x9ae8ff, 1.0, 0.85, 1.0, 0, 0.4, 0, g);
      for (let i = 0; i < 10; i++) mesh('sphere', i % 2 ? 0xff4466 : 0x55ff99, 0.2, 0.2, 0.2, Math.cos(i * 0.628) * 2.2, 0, Math.sin(i * 0.628) * 2.2, g);
    }).geometry;
    const g = new T.Group(); g.add(new T.Mesh(saucerGeo, mergedMat));
    glow(0x55ff99, 2.6, g, 0, -0.8, 0);
    return g;
  }

  // One piece of an elf barricade: packed snow, a fence, candy cane spikes and stolen presents.
  function barricade() {
    const g = new T.Group();
    A.mesh('bunker', g, 0, 0, 0).scale.set(1.3, 2.4, 1.1);
    A.mesh('fence', g, 0, 0.55, 0.15).scale.set(2.25, 2.6, 2);
    for (const x of [-0.8, 0.1, 0.95]) { const c = A.mesh('cane', g, x, 0.6, 0.5, 3.2); c.rotation.set(0.45, 0, -x * 0.3); }
    A.mesh('giftA', g, -0.45, 0.85, -0.25, 1.7).rotation.y = 0.4;
    A.mesh('giftB', g, 0.6, 0.8, -0.3, 1.5);
    const out = new T.Mesh(merge(g), mergedMat); out.castShadow = true;
    return out;
  }

  return { commander, holdGun, santa, animSanta, giftPile, coinPile, coinGeo, coinMat, sledge, car, gun, gift3d, cannon, mortar, barricade, raider, ufo };
})();
