// Characters, your jeep, the sledge, the gun, defences and barricades.
G.Models = (() => {
  const T = THREE, { mesh, glow, merge, mergedMat } = G.World;

  const A = G.Assets;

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
    const steel = { metalness: 0.8, roughness: 0.35 }, gun = new T.Group();
    gun.position.set(0, 1.33, 0.5); g.add(gun);
    mesh('box', 0x39414f, 0.2, 0.19, 0.55, 0, 0, 0, gun, steel);             // receiver
    mesh('box', 0x6a4028, 0.13, 0.15, 0.26, 0, -0.03, -0.38, gun);           // stock
    mesh('box', 0x2f4a33, 0.17, 0.13, 0.3, 0, -0.02, 0.4, gun);              // handguard
    mesh('cyl', 0x161a22, 0.045, 0.45, 0.045, 0, 0.02, 0.72, gun, steel).rotation.x = Math.PI / 2;
    for (let i = 0; i < 3; i++) mesh('cyl', i % 2 ? 0xffffff : 0xc4161c, 0.062, 0.07, 0.062, 0, 0.02, 0.56 + i * 0.07, gun).rotation.x = Math.PI / 2;
    mesh('box', 0x8a6a22, 0.1, 0.26, 0.14, 0, -0.2, 0.1, gun, steel).rotation.x = 0.25;   // magazine
    mesh('box', 0x161a22, 0.08, 0.16, 0.09, 0, -0.14, -0.16, gun).rotation.x = -0.3;      // grip
    mesh('cyl', 0x161a22, 0.05, 0.26, 0.05, 0, 0.15, 0.02, gun, steel).rotation.x = Math.PI / 2;   // scope
    mesh('sphere', 0x55e0ff, 0.035, 0.035, 0.02, 0, 0.15, 0.16, gun, { emissive: 0x2090c0 });
    for (const s of [-1, 1]) mesh('sphere', 0x1f8a43, 0.09, 0.09, 0.09, s * 0.08, -0.1, s > 0 ? 0.34 : -0.14, gun);  // hands
    const flash = glow(0xffc24a, 0.7, gun, 0, 0.02, 1.02); flash.visible = false;
    g.scale.setScalar(1.3);
    g.userData = { limbs, gun, flash };
    holdGun(g, 0);
    return g;
  }
  // arms forward on the gun; kick (0..1) is the recoil
  function holdGun(g, kick) {
    const u = g.userData, [armL, , armR] = u.limbs;
    armL.rotation.set(-1.25 + kick * 0.12, 0, 0.34); armR.rotation.set(-1.2 + kick * 0.12, 0, -0.34);
    u.gun.position.z = 0.5 - kick * 0.11;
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
    mesh('box', 0x0a2030, 0.45, 0.22, 0.05, 0.35, 1.5, -0.83, g, { emissive: 0x0f4a63 });
    // steering wheel with your elf hands
    const wheel = new T.Group(); wheel.position.set(-0.45, 1.52, -0.62); wheel.rotation.x = -0.45; g.add(wheel);
    const spin = new T.Group(); wheel.add(spin);
    spin.add(new T.Mesh(new T.TorusGeometry(0.33, 0.042, 10, 30), G.World.mat(dark)));
    mesh('box', dark, 0.62, 0.05, 0.04, 0, 0, 0, spin);
    for (const s of [-1, 1]) {
      mesh('sphere', 0x1f8a43, 0.085, 0.085, 0.085, s * 0.31, 0.08, 0.04, spin);
      const arm = mesh('cyl', 0x1f8a43, 0.065, 0.6, 0.065, s * 0.36, -0.12, 0.29, spin); arm.rotation.set(1.0, 0, s * 0.2);
      mesh('cyl', 0xffffff, 0.08, 0.07, 0.08, s * 0.32, 0.02, 0.09, spin).rotation.x = 1.0;
    }
    g.userData.wheel = spin;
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

  // First person machine gun, attached to the camera.
  function gun() {
    const g = new T.Group(), steel = { metalness: 0.85, roughness: 0.32 };
    const barrel = new T.Group(); g.add(barrel);
    for (let i = 0; i < 4; i++) {
      const a = i / 4 * Math.PI * 2;
      const b = mesh('cyl', 0x454c58, 0.035, 1.1, 0.035, Math.cos(a) * 0.07, Math.sin(a) * 0.07, -0.75, barrel, steel); b.rotation.x = Math.PI / 2;
    }
    const ring = mesh('cyl', 0x2a2f38, 0.13, 0.08, 0.13, 0, 0, -1.2, barrel, steel); ring.rotation.x = Math.PI / 2;
    mesh('box', 0x2f4a33, 0.32, 0.24, 0.6, 0, -0.02, 0, g, steel);
    mesh('box', 0x8a6a22, 0.18, 0.2, 0.3, -0.27, -0.08, 0, g, steel);
    for (const s of [-1, 1]) {
      mesh('box', 0x16181d, 0.06, 0.26, 0.08, s * 0.18, -0.08, 0.36, g);
      mesh('sphere', 0x1f8a43, 0.085, 0.085, 0.085, s * 0.19, -0.1, 0.4, g);
      const arm = mesh('cyl', 0x1f8a43, 0.07, 0.6, 0.07, s * 0.3, -0.24, 0.62, g); arm.rotation.set(1.2, 0, s * 0.45);
    }
    for (let i = 0; i < 3; i++) mesh('cyl', i % 2 ? 0xffffff : 0xc4161c, 0.118, 0.06, 0.118, 0, 0, -0.42 - i * 0.065, g).rotation.x = Math.PI / 2;   // candy sleeve
    const sight = new T.Mesh(new T.TorusGeometry(0.05, 0.008, 8, 20), G.World.mat(0x161a22)); sight.position.set(0, 0.2, -0.2); g.add(sight);
    mesh('box', 0x161a22, 0.016, 0.08, 0.016, 0, 0.13, -0.2, g);
    mesh('sphere', 0xff3020, 0.01, 0.01, 0.01, 0, 0.2, -0.2, g, { emissive: 0xff2010, emissiveIntensity: 2 });
    for (let i = 0; i < 9; i++) mesh('box', 0xd8a830, 0.035, 0.075, 0.035, -0.19 - i * 0.012, -0.12 - i * 0.028, 0.02 + i * 0.006, g, steel).rotation.z = 0.5;   // ammo belt
    for (const s of [-1, 1]) {
      for (let i = 0; i < 4; i++) mesh('box', 0x10130f, 0.008, 0.11, 0.03, s * 0.163, 0, -0.2 + i * 0.09, g);      // vents
      for (let i = 0; i < 4; i++) mesh('sphere', 0x2aa552, 0.028, 0.028, 0.04, s * (0.14 + i * 0.001), -0.045 - i * 0.033, 0.35, g);   // fingers
      mesh('cyl', 0xffffff, 0.084, 0.07, 0.084, s * 0.23, -0.16, 0.48, g).rotation.set(1.2, 0, s * 0.45);          // cuffs
    }
    mesh('box', 0x39414f, 0.2, 0.05, 0.46, 0, 0.125, 0.03, g, steel);
    const gold = new T.Group(); gold.visible = false; g.add(gold);
    const shine = { metalness: 1, roughness: 0.25, emissive: 0x4a3000 };
    mesh('box', 0xffc93c, 0.33, 0.07, 0.62, 0, 0.085, 0, gold, shine);
    for (const s of [-1, 1]) mesh('box', 0xffc93c, 0.012, 0.05, 0.6, s * 0.168, -0.09, 0, gold, shine);
    const flash = glow(0xffc24a, 0.45, g, 0, 0, -1.4); flash.visible = false;
    // lit a little from within, so its details show at night
    g.traverse(o => {
      o.castShadow = false;
      if (!o.isMesh || !o.material.isMeshStandardMaterial) return;
      const m = o.material = o.material.clone();
      m.metalness = Math.min(m.metalness, 0.45);
      if (m.emissive.getHex() === 0) m.emissive.copy(m.color).multiplyScalar(0.28);
    });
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
