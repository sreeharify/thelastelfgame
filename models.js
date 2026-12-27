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

  // one smooth, shiny material for everything built from many rounded parts
  const gloss = new T.MeshStandardMaterial({ vertexColors: true, metalness: 0.35, roughness: 0.42, emissive: 0x141418 });
  // a fake lacquer coat: edges seen at a slant catch a soft cool light (switched off on slow PCs)
  const sheen = { value: 1 };
  gloss.onBeforeCompile = shader => {
    shader.uniforms.sheen = sheen;
    shader.fragmentShader = 'uniform float sheen;\n' + shader.fragmentShader.replace('#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vec3(0.13, 0.17, 0.26) * sheen * pow(1.0 - abs(dot(normal, normalize(vViewPosition))), 3.0);');
  };
  // soft contact shadow (a cheap stand-in for ambient occlusion): one dark fuzzy patch under a thing
  const shadeGeo = new T.PlaneGeometry(1, 1); shadeGeo.rotateX(-Math.PI / 2);
  const shadeMat = new T.MeshBasicMaterial({ map: G.World.glowTex, color: 0x000000, transparent: true, opacity: 0.55, depthWrite: false });
  function shade(parent, w, d, y = 0.05) {
    const m = new T.Mesh(shadeGeo, shadeMat); m.scale.set(w, 1, d); m.position.y = y; m.renderOrder = 1; parent.add(m);
    return m;
  }
  // squash a finished group into one mesh so it costs a single draw
  function fuse(group, parent) {
    const m = new T.Mesh(merge(group), gloss); m.castShadow = true; if (parent) parent.add(m);
    return m;
  }
  // the minigun you hold, made once and shared by you in the base and you in the jeep
  let handParts = null;
  function handGun() {
    if (!handParts) {
      const full = gun(false), barrel = full.userData.barrel;
      full.remove(barrel, full.userData.gold, full.userData.flash);
      handParts = [merge(full), merge(barrel)];
    }
    const group = new T.Group(), turned = new T.Group();
    turned.rotation.y = Math.PI; turned.scale.setScalar(0.74); group.add(turned);       // it faces the way you do
    const body = new T.Mesh(handParts[0], gloss), spin = new T.Mesh(handParts[1], gloss);
    body.castShadow = spin.castShadow = true; turned.add(body, spin);
    const flash = glow(0xffc24a, 0.7, turned, 0, 0, -1.3); flash.visible = false;
    return { group, spin, flash };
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
    const { group: gun, spin, flash } = handGun(); g.add(gun);
    g.scale.setScalar(1.3);
    g.userData = { limbs, gun, spin, flash, act: null, actT: 0 };
    shade(g, 1.5, 1.5, 0.04);
    holdGun(g, 0);
    return g;
  }
  // arms forward on the gun; kick (0..1) is the recoil
  function holdGun(g, kick) {
    const u = g.userData, [armL, , armR] = u.limbs;
    armL.rotation.set(-1.25 + kick * 0.12, 0, 0.3); armR.rotation.set(-1.2 + kick * 0.12, 0, -0.3);
    u.gun.position.set(0, 1.2, 0.7 - kick * 0.11);
    u.gun.rotation.set(-kick * 0.09, 0, 0);
    if (kick > 0) u.spin.rotation.z += kick * 0.5;
    u.flash.visible = kick > 0.65;
    if (u.flash.visible) u.flash.material.rotation = Math.random() * 6;
  }
  // little things you do when nothing is going on, picked at random
  const ACTS = { cheer: 1.8, salute: 1.6, look: 2.6, spin: 1.8, hop: 1.4, flex: 1.8, check: 2.2, dance: 2.4, rest: 1.2 };
  function emote(g, dt) {
    const u = g.userData, [armL, legL, armR, legR] = u.limbs;
    if (!u.act || (u.actT += dt) >= ACTS[u.act]) {
      const names = Object.keys(ACTS).filter(n => n !== u.act);
      u.act = names[Math.floor(Math.random() * names.length)]; u.actT = 0;
    }
    const t = u.actT, k = Math.min(1, t * 4, (ACTS[u.act] - t) * 4);          // ease in and out
    holdGun(g, 0);
    g.userData.twist = 0; u.bounce = 0; u.gun.rotation.z = 0;
    const arm = (a, x, z) => { a.rotation.x += (x - a.rotation.x) * k; a.rotation.z += (z - a.rotation.z) * k; };
    const rest = () => { u.gun.position.y -= 0.36 * k; u.gun.rotation.x = 0.4 * k; };      // let the gun sag on its mount
    legL.rotation.x = legR.rotation.x = 0;
    if (u.act === 'cheer') { rest(); arm(armR, -2.3 - Math.abs(Math.sin(t * 7)) * 0.7, -0.12); u.bounce = Math.abs(Math.sin(t * 7)) * 0.22 * k; }       // one fist pumps, the other keeps the gun
    else if (u.act === 'salute') { rest(); arm(armR, -2.5, -0.55); }
    else if (u.act === 'look') { u.twist = Math.sin(t / ACTS.look * Math.PI * 2) * 0.9; }
    else if (u.act === 'spin') { u.gun.rotation.x = -0.7 * k; u.gun.position.y += 0.2 * k; u.spin.rotation.z += dt * 26; arm(armL, -1.9, 0.3); arm(armR, -1.85, -0.3); }
    else if (u.act === 'hop') { u.bounce = Math.abs(Math.sin(t * 6.8)) * 0.3 * k; legL.rotation.x = -u.bounce * 1.6; legR.rotation.x = u.bounce * 1.6; u.twist = Math.sin(t * 4.5) * 0.3 * k; }
    else if (u.act === 'flex') { u.gun.position.y += 0.85 * k; u.gun.position.z -= 0.45 * k; arm(armL, -2.85, 0.2); arm(armR, -2.85, -0.2); u.bounce = Math.abs(Math.sin(t * 3.5)) * 0.06 * k; }   // gun held high
    else if (u.act === 'check') { u.gun.rotation.x = -0.35 * k; u.gun.position.y += 0.16 * k; u.gun.rotation.z = Math.sin(t * 2.8) * 0.7 * k; u.spin.rotation.z += dt * 7; }   // looking the gun over
    else if (u.act === 'dance') { const b = Math.sin(t * 7); u.twist = b * 0.35 * k; u.bounce = Math.abs(b) * 0.12 * k; legL.rotation.x = Math.max(0, b) * -0.7 * k; legR.rotation.x = Math.max(0, -b) * -0.7 * k; u.gun.rotation.z = b * 0.25 * k; }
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
    // gold runners, a heap of sacks and parcels, two lanterns
    const deco = new T.Group(), R = 0xc4141f, GD = 0xffc23a, SACK = 0x7a4a24;
    for (const s of [-1, 1]) {
      bar(deco, [s * 1.25, 0.12, 1.9], [s * 1.25, 0.12, -1.5], 0.07, GD);
      bar(deco, [s * 1.25, 0.12, -1.5], [s * 1.25, 0.6, -2.15], 0.065, GD);
      for (const z of [-1.0, 1.3]) bar(deco, [s * 1.25, 0.12, z], [s * 1.0, 0.72, z], 0.04, DARK);
      soft(deco, 0.2, 0.28, 0.2, DARK, s * 1.2, 1.72, -1.15, 0.05);
      bar(deco, [s * 1.2, 1.0, -1.15], [s * 1.2, 1.6, -1.15], 0.03, GD);
    }
    for (const [x, y, z, r] of [[-0.35, 1.55, 1.45, 0.55], [0.45, 1.45, 1.7, 0.45], [0.1, 1.95, 1.65, 0.36]]) {
      add(deco, new T.SphereGeometry(r, 14, 10), SACK, x, y, z);
      add(deco, new T.TorusGeometry(r * 0.3, 0.045, 6, 12), GD, x, y + r * 0.92, z).rotation.x = Math.PI / 2;
    }
    for (const [x, y, z, w, c, rib] of [[0.55, 1.95, 1.2, 0.42, R, GD], [-0.6, 2.0, 1.15, 0.36, 0x1a7a46, R], [0.0, 1.75, 0.95, 0.4, 0x2a5ad0, 0xf4f6fb]]) {
      soft(deco, w, w, w, c, x, y, z, 0.04);
      soft(deco, w * 1.04, w * 1.04, w * 0.18, rib, x, y, z, 0.02); soft(deco, w * 0.18, w * 1.04, w * 1.04, rib, x, y, z, 0.02);
    }
    fuse(deco, g);
    for (const s of [-1, 1]) glow(0xffc870, 0.9, g, s * 1.2, 1.72, -1.15);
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
    const unit = new T.Group(); unit.position.set(0.14, 1.69, -0.85); unit.rotation.set(-0.28, 0, 0); unit.scale.setScalar(0.55); parent.add(unit);
    soft(unit, 0.82, 0.54, 0.07, DARK, 0, 0, -0.04, 0.025);
    soft(unit, 0.1, 0.14, 0.05, BLACK, 0, -0.3, -0.06, 0.015);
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
    return { unit, draw, canvas };
  }

  // Open-top jeep facing -Z.
  const RED = 0xc4141f, DEEPRED = 0x8c0d16, WHITE = 0xf4f6fb, GOLD = 0xffc23a, GREEN = 0x0f5a36, TYRE = 0x121216;
  // an arch over a wheel: a thick half ring with rounded edges, lying along the side of the car
  function arch(parent, color, x, y, z, outer, inner, width) {
    const s = new T.Shape();
    s.absarc(0, 0, outer, 0.12, Math.PI - 0.12, false);
    s.absarc(0, 0, inner, Math.PI - 0.12, 0.12, true);
    const b = 0.05, geo = new T.ExtrudeGeometry(s, { depth: width - 2 * b, bevelEnabled: true, bevelSize: b, bevelThickness: b, bevelSegments: 3, curveSegments: 18 });
    geo.translate(0, 0, -(width - 2 * b) / 2); geo.rotateY(Math.PI / 2);
    return add(parent, geo, color, x, y, z);
  }
  // a round bar from one point to another, with ball ends so joints never open up
  function bar(parent, a, b, r, color) {
    const g = new T.Group(), A3 = new T.Vector3(...a), B = new T.Vector3(...b), d = B.clone().sub(A3);
    const geo = new T.CylinderGeometry(r, r, d.length(), 12, 1, true);
    geo.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), d.normalize()));
    add(g, geo, color, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
    for (const p of [a, b]) add(g, new T.SphereGeometry(r * 1.25, 12, 8), GOLD, ...p);
    parent.add(g);
    return g;
  }
  function car() {
    const g = new T.Group(), dark = 0x15171b, metal = { metalness: 0.6, roughness: 0.4 };
    const rollbar = g.userData.rollbar = [], wheels = g.userData.wheels = [];
    const body = new T.Group();                                 // everything that never moves: one mesh
    soft(body, 2.3, 0.3, 4.5, GREEN, 0, 0.74, -0.15, 0.12);      // floor pan
    soft(body, 2.26, 0.62, 1.78, RED, 0, 1.14, -1.93, 0.27);     // hood
    soft(body, 0.46, 0.05, 1.6, WHITE, 0, 1.452, -1.93, 0.02);   // racing stripe, gold edged
    for (const s of [-1, 1]) soft(body, 0.07, 0.05, 1.6, GOLD, s * 0.3, 1.452, -1.93, 0.02);
    soft(body, 1.46, 0.44, 0.16, DARK, 0, 1.08, -2.8, 0.07);     // grille
    for (let i = -3; i <= 3; i++) soft(body, 0.07, 0.34, 0.06, GOLD, i * 0.19, 1.08, -2.88, 0.028);
    for (const z of [-2.93, 2.02]) {                            // fat rounded bumpers with candy bands
      soft(body, 2.66, 0.26, 0.26, WHITE, 0, 0.76, z, 0.12);
      for (let i = -2; i <= 2; i++) soft(body, 0.2, 0.275, 0.275, RED, i * 0.52, 0.76, z, 0.12);
    }
    for (const s of [-1, 1]) {
      soft(body, 0.24, 0.72, 2.95, RED, s * 1.11, 1.17, 0.42, 0.11);      // door and rear quarter, one piece
      soft(body, 0.3, 0.11, 3.0, WHITE, s * 1.11, 1.55, 0.42, 0.05);      // padded rail on top
      soft(body, 0.05, 0.09, 2.5, GOLD, s * 1.245, 1.16, 0.45, 0.022);    // gold pinstripe
      soft(body, 0.34, 0.14, 1.25, GREEN, s * 1.2, 0.68, -0.1, 0.06);     // running board
      for (const z of [-1.7, 1.45]) {
        arch(body, DEEPRED, s * 1.22, 0.56, z, 0.77, 0.61, 0.52);
        arch(body, WHITE, s * 1.47, 0.56, z, 0.79, 0.73, 0.1);            // snowy lip
      }
      add(body, new T.SphereGeometry(0.19, 18, 12), GOLD, s * 0.78, 1.16, -2.77);    // lamp bezels
    }
    soft(body, 2.46, 0.72, 0.24, RED, 0, 1.17, 1.88, 0.11);       // tailgate
    soft(body, 2.5, 0.11, 0.3, WHITE, 0, 1.55, 1.88, 0.05);
    soft(body, 1.2, 0.36, 0.04, GREEN, 0, 1.16, 2.01, 0.015);
    soft(body, 2.14, 0.4, 0.44, GREEN, 0, 1.34, -1.04, 0.16);     // dashboard
    soft(body, 2.0, 0.05, 0.3, GOLD, 0, 1.55, -1.08, 0.02);
    // two front seats with head rests and candy piping
    const LEATHER = 0x3a2418;
    for (const s of [-1, 1]) {
      soft(body, 0.34, 0.2, 0.42, DARK, s * 0.56, 0.97, -0.2, 0.05);
      soft(body, 0.72, 0.17, 0.6, LEATHER, s * 0.56, 1.14, -0.2, 0.08);
      soft(body, 0.72, 0.78, 0.17, LEATHER, s * 0.56, 1.56, 0.13, 0.08);
      soft(body, 0.42, 0.22, 0.15, LEATHER, s * 0.56, 2.05, 0.15, 0.07);
      for (const x of [-0.31, 0.31]) soft(body, 0.07, 0.7, 0.19, RED, s * 0.56 + x, 1.55, 0.13, 0.03);
      soft(body, 0.5, 0.06, 0.19, WHITE, s * 0.56, 1.8, 0.13, 0.02);
    }
    // the gunner's deck: a raised steel plate with grip bars, a mount for the gun and a hip rail
    const STEEL = 0x59606c;
    soft(body, 1.96, 0.14, 1.42, STEEL, 0, 0.93, 1.07, 0.04);
    for (let i = -2; i <= 2; i++) soft(body, 1.7, 0.035, 0.09, DARK, 0, 1.005, 1.07 + i * 0.25, 0.012);
    for (const x of [-0.99, 0.99]) soft(body, 0.06, 0.16, 1.42, GOLD, x, 0.94, 1.07, 0.025);
    soft(body, 0.16, 0.94, 0.16, DARK, 0, 1.42, 1.66, 0.05);      // gun post
    soft(body, 0.46, 0.08, 0.3, STEEL, 0, 1.9, 1.66, 0.03);
    soft(body, 0.4, 0.1, 0.36, GOLD, 0, 1.03, 1.66, 0.04);
    for (const s of [-1, 1]) {
      bar(body, [s * 0.9, 0.95, 0.55], [s * 0.9, 1.82, 0.55], 0.04, STEEL);
      bar(body, [s * 0.9, 1.82, 0.55], [s * 0.9, 1.82, 1.7], 0.045, WHITE);
      bar(body, [s * 0.9, 1.82, 1.7], [s * 0.9, 0.95, 1.7], 0.04, STEEL);
      soft(body, 0.3, 0.36, 0.5, GREEN, s * 0.78, 1.18, 1.45, 0.06);      // ammo boxes
      soft(body, 0.31, 0.05, 0.51, GOLD, s * 0.78, 1.38, 1.45, 0.02);
    }
    // spare wheel on the tailgate, side mirrors, whip aerial
    add(body, new T.TorusGeometry(0.34, 0.14, 12, 24), TYRE, 0, 1.2, 2.2);
    add(body, new T.SphereGeometry(0.16, 14, 10), GOLD, 0, 1.2, 2.2).scale.z = 0.6;
    for (const s of [-1, 1]) {
      bar(body, [s * 1.14, 1.55, -0.95], [s * 1.42, 1.82, -0.95], 0.025, DARK);
      soft(body, 0.1, 0.24, 0.3, RED, s * 1.46, 1.86, -0.95, 0.04);
    }
    bar(body, [-1.12, 1.55, 1.75], [-1.18, 2.2, 1.9], 0.012, DARK);
    fuse(body, g);
    // roll bars: candy white with red bands
    const cage = (a, b) => {
      const piece = new T.Group(); bar(piece, a, b, 0.062, WHITE);
      for (let i = 1; i < 5; i++) {
        const k = i / 5, d = new T.Vector3(...b).sub(new T.Vector3(...a)).normalize();
        const ring = add(piece, new T.TorusGeometry(0.064, 0.017, 6, 14), RED, a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k);
        ring.quaternion.setFromUnitVectors(new T.Vector3(0, 0, 1), d);
      }
      const m = fuse(piece, g); rollbar.push(m);
    };
    for (const s of [-1, 1]) {
      cage([s * 1.08, 1.55, -0.92], [s * 1.04, 2.74, -0.6]);
      cage([s * 1.08, 1.55, 1.5], [s * 1.04, 2.62, 1.3]);
      cage([s * 1.04, 2.74, -0.6], [s * 1.04, 2.62, 1.3]);
    }
    cage([-1.04, 2.74, -0.6], [1.04, 2.74, -0.6]);
    cage([-1.04, 2.62, 1.3], [1.04, 2.62, 1.3]);
    // wheels: round tyres, white walls, gold hubs
    const rim = new T.Group();
    add(rim, new T.TorusGeometry(0.39, 0.165, 14, 28), TYRE).rotation.y = Math.PI / 2;
    add(rim, new T.CylinderGeometry(0.34, 0.34, 0.3, 24), WHITE).rotation.z = Math.PI / 2;
    add(rim, new T.CylinderGeometry(0.25, 0.25, 0.34, 24), RED).rotation.z = Math.PI / 2;
    for (let i = 0; i < 3; i++) soft(rim, 0.37, 0.07, 0.47, GOLD, 0, 0, 0, 0.03).rotation.x = i * Math.PI / 3;
    add(rim, new T.SphereGeometry(0.11, 16, 10), GOLD).scale.x = 2;
    for (const x of [-0.19, 0.19]) soft(rim, 0.04, 0.2, 0.13, WHITE, x, 0.4, 0, 0.012);     // white tyre flash
    for (let i = 0; i < 16; i++) { const a = i * Math.PI / 8; soft(rim, 0.3, 0.07, 0.1, DARK, 0, Math.cos(a) * 0.54, Math.sin(a) * 0.54, 0.02).rotation.x = a; }   // tread
    const tyre = merge(rim);
    for (const s of [-1, 1]) for (const z of [-1.7, 1.45]) {
      const wheel = new T.Group(); wheel.position.set(s * 1.25, 0.56, z); g.add(wheel);
      const m = new T.Mesh(tyre, gloss); m.castShadow = true; wheel.add(m);
      // rocket under each wheel, only lit while flying
      const flame = new T.Group(); wheel.add(flame); flame.visible = false;
      mesh('cyl', 0x9aa4b5, 0.3, 0.5, 0.3, -s * 0.1, 0, 0, flame, metal).rotation.z = Math.PI / 2;
      mesh('cyl', 0x2a2f38, 0.36, 0.14, 0.36, s * 0.2, 0, 0, flame, metal).rotation.z = Math.PI / 2;      // nozzle
      const jets = [[0xfff2c0, 1.1, 0.35], [0xffa830, 1.7, 0.7], [0xff5a18, 1.35, 1.2], [0x5a8cff, 0.8, 0.22]].map(([color, size, at]) => {
        const q = glow(color, size, flame, s * at, 0, 0); q.userData.size = size; return q;
      });
      wheels.push({ wheel, flame, s, tyre: m, jets });
    }
    for (const s of [-1, 1]) {
      mesh('sphere', 0xfff3c4, 0.14, 0.14, 0.08, s * 0.78, 1.16, -2.92, g, { emissive: 0xfff0b0, emissiveIntensity: 2 });
      glow(0xfff0b0, 0.55, g, s * 0.78, 1.16, -3.02);
    }
    const beams = g.userData.beams = [];
    const beamMat = new T.MeshBasicMaterial({ color: 0xffe9a8, transparent: true, opacity: 0.055, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide });
    const cone = new T.CylinderGeometry(0.13, 1.25, 7, 14, 1, true); cone.rotateX(Math.PI / 2); cone.translate(0, 0, -3.5);
    for (const s of [-1, 1]) { const b = new T.Mesh(cone, beamMat); b.position.set(s * 0.78, 1.12, -2.98); b.rotation.x = -0.05; g.add(b); beams.push(b); }
    for (let i = 0; i < 3; i++) {
      const c = mesh('cyl', 0x071018, 0.11, 0.03, 0.11, -0.72 + i * 0.27, 1.53, -0.82, g, { emissive: 0x1a6f8f }); c.rotation.x = 1.2;
    }
    // steering wheel with your elf hands
    const wheel = new T.Group(); wheel.position.set(-0.45, 1.52, -0.62); wheel.rotation.x = -0.45; g.add(wheel);
    const spin = new T.Group(); wheel.add(spin);
    spin.add(new T.Mesh(new T.TorusGeometry(0.33, 0.042, 10, 30), G.World.mat(dark)));
    mesh('box', dark, 0.62, 0.05, 0.04, 0, 0, 0, spin);
    g.userData.wheel = spin;
    g.userData.screen = autodrive(g);
    g.userData.sheen = sheen;
    g.userData.shade = shade(g, 4.6, 7.2, 0.06); g.userData.shadeMat = shadeMat;
    // holiday decorations
    A.mesh('nutcracker', g, 0.82, 1.52, -1.08, 0.38);
    A.mesh('wreath', g, 0, 0.78, -2.86, 0.95).rotation.y = Math.PI;
    for (const x of [-0.6, 0.6]) A.mesh('lights', g, x, 1.3, 1.97, 1.1);
    for (const s of [-1, 1]) A.mesh('cane', g, s * 1.15, 1.28, -2.15, 1.3).rotation.y = s > 0 ? Math.PI : 0;
    // you, manning the back of the jeep: only shown when the camera looks from outside
    const driver = commander();
    driver.position.set(0, 0.85, 0.1);       // the very spot your eyes are in first person
    driver.scale.setScalar(1.25); driver.visible = false; g.add(driver);
    g.userData.driver = driver;
    return g;
  }

  // First person minigun, attached to the camera.
  function gun(hands = true) {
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
    for (const s of hands ? [-1, 1] : []) {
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
    if (!hands) for (const s of [-1, 1]) { tube(g, 0.024, 0.17, DARK, s * 0.17, -0.1, 0.33).rotation.x = Math.PI / 2; soft(g, 0.06, 0.03, 0.13, BLACK, s * 0.14, -0.03, 0.27, 0.012); }
    const gold = new T.Group(); gold.visible = false; g.add(gold);
    for (const z of [-0.41, -0.22]) add(gold, new T.TorusGeometry(0.146, 0.014, 10, 32), 0xffc93c, 0, 0, z);
    soft(gold, 0.18, 0.025, 0.4, 0xffc93c, 0, 0.098, 0.02, 0.01);
    const flash = glow(0xffc24a, 0.45, g, 0, 0, -1.28); flash.visible = false;
    g.traverse(o => { o.castShadow = false; });
    g.userData = { barrel, flash, gold };
    return g;
  }

  // a turned shape standing upright: profile is a list of [radius, height]
  const turned = (parent, profile, color, x = 0, y = 0, z = 0, n = 28) =>
    add(parent, new T.LatheGeometry(profile.map(p => new T.Vector2(p[0], p[1])), n), color, x, y, z);
  function plinth(parent, color) {
    turned(parent, [[0.001, 0], [1.6, 0], [1.66, 0.14], [1.52, 0.34], [1.3, 0.42], [1.24, 0.66], [1.02, 0.8], [0.001, 0.82]], color);
    add(parent, new T.TorusGeometry(1.53, 0.07, 10, 40), GOLD, 0, 0.34, 0).rotation.x = Math.PI / 2;
    add(parent, new T.TorusGeometry(1.14, 0.085, 10, 40), WHITE, 0, 0.74, 0).rotation.x = Math.PI / 2;
    for (let i = 0; i < 10; i++) add(parent, new T.SphereGeometry(0.075, 10, 8), GOLD, Math.cos(i * 0.628) * 1.38, 0.5, Math.sin(i * 0.628) * 1.38);
  }
  // Each level adds one more barrel, forever (60 are drawn at most).
  function cannon(level) {
    const g = new T.Group(), head = new T.Group(), n = Math.min(60, level), cols = Math.min(6, n);
    const base = new T.Group(); plinth(base, RED);
    turned(base, [[0.001, 0], [0.55, 0], [0.42, 0.34], [0.3, 0.46], [0.001, 0.48]], GREEN, 0, 0.8);
    fuse(base, g);
    const top = new T.Group(), w = 0.34 + cols * 0.36, rows = Math.ceil(n / 6);
    soft(top, w, 0.56, 0.9, GREEN, 0, 0, -0.05, 0.2);
    soft(top, w + 0.06, 0.1, 0.34, GOLD, 0, 0, -0.2, 0.045);
    for (const s of [-1, 1]) add(top, new T.SphereGeometry(0.2, 18, 12), GOLD, s * w / 2, 0, -0.05).scale.x = 0.55;
    for (let i = 0; i < n; i++) {
      const x = (i % 6 - (cols - 1) / 2) * 0.36, y = 0.1 + Math.floor(i / 6) * 0.36;
      tube(top, 0.13, 1.3, BLACK, x, y, 0.78, 16);
      tube(top, 0.165, 0.16, GOLD, x, y, 1.42, 16);
      tube(top, 0.152, 0.12, RED, x, y, 0.3, 16);
      add(top, new T.CircleGeometry(0.085, 14), 0x000000, x, y, 1.502);
    }
    if (rows > 1) soft(top, w - 0.1, rows * 0.36, 0.3, GREEN, 0, rows * 0.18, -0.2, 0.1);
    head.position.y = 1.5; g.add(head); fuse(top, head);
    g.userData.head = head;
    return g;
  }
  function mortar(level) {
    const g = new T.Group(), head = new T.Group(), n = Math.min(60, level);
    const base = new T.Group(); plinth(base, GREEN); fuse(base, g);
    const top = new T.Group();
    for (let i = 0; i < n; i++) {
      const ring = i ? 0.6 + Math.floor((i - 1) / 8) * 0.45 : 0, a = i * Math.PI / 4;
      const one = new T.Group(); one.position.set(Math.cos(a) * ring, 0.35, Math.sin(a) * ring); one.rotation.x = 0.4; top.add(one);
      turned(one, [[0.001, -0.1], [0.26, -0.06], [0.33, 0.14], [0.26, 0.34], [0.235, 1.2], [0.31, 1.3], [0.31, 1.44], [0.2, 1.46], [0.19, 1.3]], BLACK, 0, 0, 0, 20);
      for (const [y, r] of [[0.42, 0.275], [1.28, 0.3]]) add(one, new T.TorusGeometry(r, 0.04, 8, 22), GOLD, 0, y, 0).rotation.x = Math.PI / 2;
      add(one, new T.TorusGeometry(0.255, 0.05, 8, 22), RED, 0, 0.8, 0).rotation.x = Math.PI / 2;
      add(one, new T.CircleGeometry(0.19, 16), 0x000000, 0, 1.31, 0).rotation.x = -Math.PI / 2;
    }
    head.position.y = 0.62; g.add(head); fuse(top, head);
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
      // hubs, mudguards, spiked bumper, horned skull, headlamps, exhausts, patched armour, flag
      for (const s of [-1, 1]) {
        for (const z of [-1.2, 1.2]) {
          mesh('cyl', 0x8c94a6, 0.22, 0.5, 0.22, s * 1.31, 0.55, z, g).rotation.z = Math.PI / 2;
          mesh('box', 0x2a1540, 0.55, 0.12, 1.3, s * 1.3, 1.18, z, g);
        }
        mesh('sphere', 0xffe27a, 0.14, 0.14, 0.08, s * 0.75, 1.42, 1.83, g);
        mesh('cyl', 0x5c636f, 0.11, 1.1, 0.11, s * 0.95, 1.55, -1.75, g);
        mesh('box', 0x6a3a8c, 0.08, 0.34, 1.6, s * 1.22, 1.22, 0, g);
        for (let i = -1; i <= 1; i++) mesh('sphere', 0x8c94a6, 0.05, 0.05, 0.05, s * 1.28, 1.22, i * 0.6, g);
        mesh('cone', 0xe8dcc0, 0.11, 0.5, 0.11, s * 0.36, 1.62, 2.02, g).rotation.z = -s * 0.8;
        mesh('sphere', 0xff2a18, 0.05, 0.05, 0.04, s * 0.1, 1.38, 2.2, g);
      }
      mesh('sphere', 0xe8dcc0, 0.26, 0.24, 0.18, 0, 1.35, 2.04, g);
      for (let i = -2; i <= 2; i++) mesh('cone', 0x8c94a6, 0.08, 0.3, 0.08, i * 0.42, 0.72, 2.2, g).rotation.x = Math.PI / 2;
      mesh('box', 0x16181d, 0.06, 1.5, 0.06, -0.9, 2.9, -1.4, g);
      mesh('box', 0xb01830, 0.04, 0.46, 0.7, -0.9, 3.35, -1.05, g);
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
      mesh('cyl', 0x9aa4c4, 2.2, 0.1, 2.2, 0, 0.14, 0, g);
      mesh('cyl', 0x22263a, 2.42, 0.08, 2.42, 0, -0.04, 0, g);
      mesh('cyl', 0x3a4058, 1.06, 0.18, 1.06, 0, 0.52, 0, g);
      // an open cockpit with a gingerbread pilot at the wheel
      const bun = 0xc57a38, icing = 0xfff4e4;
      mesh('sphere', bun, 0.44, 0.46, 0.34, 0, 0.78, 0, g);
      mesh('sphere', bun, 0.47, 0.45, 0.36, 0, 1.42, 0, g);
      for (const s of [-1, 1]) {
        mesh('sphere', bun, 0.36, 0.15, 0.15, s * 0.52, 0.88, 0.04, g).rotation.z = s * 0.45;
        mesh('sphere', icing, 0.08, 0.13, 0.17, s * 0.72, 0.98, 0.04, g);
        mesh('sphere', 0x1a1008, 0.075, 0.095, 0.05, s * 0.17, 1.5, 0.32, g);
        mesh('sphere', 0xe8304a, 0.14, 0.09, 0.07, s * 0.13, 1.05, 0.3, g);
      }
      mesh('sphere', icing, 0.19, 0.045, 0.05, 0, 1.27, 0.33, g);
      mesh('sphere', icing, 0.33, 0.07, 0.3, 0, 1.8, 0, g);
      mesh('sphere', 0x3aa85a, 0.08, 0.08, 0.06, 0, 0.82, 0.33, g);
      mesh('sphere', 0x3aa85a, 0.08, 0.08, 0.06, 0, 0.64, 0.33, g);
      for (let i = 0; i < 8; i++) { const a = i * 0.785; mesh('sphere', 0xffe27a, 0.13, 0.11, 0.13, Math.cos(a) * 1.55, 0.42, Math.sin(a) * 1.55, g); }
      for (let i = 0; i < 3; i++) { const a = i * 2.094; mesh('cyl', 0x22263a, 0.14, 0.6, 0.14, Math.cos(a) * 1.1, -0.72, Math.sin(a) * 1.1, g); mesh('sphere', 0x9ae8ff, 0.2, 0.14, 0.2, Math.cos(a) * 1.1, -1.02, Math.sin(a) * 1.1, g); }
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
    // sandbags, sharpened stakes and a warning board
    for (let i = -3; i <= 3; i++) mesh('sphere', i % 2 ? 0x9a7a4a : 0x86683c, 0.27, 0.17, 0.22, i * 0.42, 0.16, 0.66, g);
    for (let i = -2; i <= 2; i++) mesh('sphere', 0x92723f, 0.26, 0.16, 0.21, i * 0.42 + 0.02, 0.42, 0.64, g);
    for (const x of [-1.25, -0.5, 0.45, 1.25]) { const q = mesh('cone', 0x5a3a20, 0.11, 1.0, 0.11, x, 0.8, 0.72, g); q.rotation.x = 0.9; }
    mesh('box', 0xffc23a, 1.1, 0.34, 0.07, 0.1, 1.3, 0.2, g);
    for (let i = -2; i <= 2; i++) mesh('box', 0x17151a, 0.09, 0.36, 0.09, 0.1 + i * 0.23, 1.3, 0.21, g).rotation.z = 0.6;
    const out = new T.Mesh(merge(g), mergedMat); out.castShadow = true;
    return out;
  }

  return { commander, holdGun, emote, santa, animSanta, giftPile, coinPile, coinGeo, coinMat, sledge, car, gun, gift3d, cannon, mortar, barricade, raider, ufo };
})();
