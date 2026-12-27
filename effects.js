// Ragdolls (verlet physics), snow/sparks particles, tracers, explosions, screen shake.
G.FX = (() => {
  const T = THREE, { scene, mesh, glow, mat, geo, rand } = G.World;
  const ragdolls = [], parts = [], tracers = [], blasts = [];
  const tmp = new T.Vector3();
  let shakeAmt = 0, floorAt = () => 0;
  // one permanent light for explosions (adding lights mid-game would cause stutter)
  const boomLight = new T.PointLight(0xff8a30, 0, 30); scene.add(boomLight);

  // points: 0 head, 1 chest, 2 hips, 3/4 hands, 5/6 feet
  const BONES = [[0, 1], [1, 2], [1, 3], [1, 4], [2, 5], [2, 6]];
  const BRACES = [[0, 2], [3, 4], [5, 6], [3, 2], [4, 2]];

  function ragdoll(type, pos, vel) {
    if (ragdolls.length >= 14) remove(0);
    const s = G.ENEMIES[type].scale, doll = G.Assets.doll(type), group = new T.Group();
    const spin = new T.Vector3(rand(-4, 4), rand(0, 4), rand(-4, 4));
    const pts = doll.pts.map((b, i) => {
      const p = new T.Vector3(pos.x + b[0] * s, pos.y + b[1] * s + 0.1, pos.z + b[2] * s);
      const v = vel.clone().add(tmp.set(rand(-3, 3), rand(-1, 4), rand(-3, 3)));
      if (i === 0) v.add(spin); if (i > 4) v.sub(spin);
      return { p, o: p.clone().addScaledVector(v, -1 / 60) };
    });
    const links = BONES.concat(BRACES).map(([a, b]) => ({ a, b, len: Math.max(0.05, pts[a].p.distanceTo(pts[b].p)) }));
    const bones = doll.parts.map(part => {
      const m = new T.Mesh(part.g, G.Assets.actorMat);
      m.scale.setScalar(s); m.position.copy(pts[part.a].p); group.add(m);
      return { m, part };
    });
    scene.add(group);
    ragdolls.push({ group, pts, links, bones, life: 3.5, s });
  }

  function remove(i) { scene.remove(ragdolls[i].group); ragdolls.splice(i, 1); }

  function stepRagdolls(dt) {
    const h = Math.min(dt, 1 / 40);
    for (let i = ragdolls.length - 1; i >= 0; i--) {
      const r = ragdolls[i];
      r.life -= dt;
      if (r.life <= 0) { remove(i); continue; }
      const ground = floorAt(r.pts[2].p.x, r.pts[2].p.z);   // slopes
      for (const q of r.pts) {
        const vx = q.p.x - q.o.x, vy = q.p.y - q.o.y, vz = q.p.z - q.o.z;
        q.o.copy(q.p);
        q.p.x += vx * 0.992; q.p.y += vy * 0.992 - 22 * h * h; q.p.z += vz * 0.992;
        const floor = ground + 0.12 * r.s;
        if (q.p.y < floor) {                 // bounce and skid on the snow
          q.p.y = floor;
          q.o.y = q.p.y + vy * 0.45;
          q.o.x += (q.p.x - q.o.x) * 0.25; q.o.z += (q.p.z - q.o.z) * 0.25;
        }
      }
      for (let it = 0; it < 4; it++) for (const l of r.links) {
        const a = r.pts[l.a].p, b = r.pts[l.b].p;
        tmp.subVectors(b, a);
        const dist = tmp.length() || 0.001;
        tmp.multiplyScalar((dist - l.len) / dist * 0.5);
        a.add(tmp); b.sub(tmp);
      }
      for (const { m, part } of r.bones) {
        const A = r.pts[part.a].p;
        tmp.subVectors(r.pts[part.b].p, A).normalize();
        m.position.copy(A);
        m.quaternion.setFromUnitVectors(part.rest, tmp);
      }
      if (r.life < 0.6) r.group.position.y = -(0.6 - r.life) * 2;
    }
  }

  // ---------- particles: each kind is drawn in one go ----------
  const q = new T.Quaternion(), m4 = new T.Matrix4(), sc = new T.Vector3(), col = new T.Color(), eul = new T.Euler();
  function pool(geometry, material, cap) {
    const m = new T.InstancedMesh(geometry, material, cap);
    m.frustumCulled = false; m.count = 0; m.instanceMatrix.setUsage(T.DynamicDrawUsage);
    m.setColorAt(0, col.set(0xffffff));
    scene.add(m);
    return m;
  }
  const bits = pool(geo.box, new T.MeshBasicMaterial(), 420);
  const beams = pool(geo.box, new T.MeshBasicMaterial({ transparent: true, blending: T.AdditiveBlending, depthWrite: false }), 120);
  const puffs = pool(new T.PlaneGeometry(1, 1), new T.ShaderMaterial({
    transparent: true, depthWrite: false, blending: T.AdditiveBlending,
    vertexShader: `varying vec2 v; varying vec3 c; void main(){ v=uv-.5; c=instanceColor;
      vec4 mv=modelViewMatrix*vec4(instanceMatrix[3].xyz,1.); mv.xy+=position.xy*instanceMatrix[0].x; gl_Position=projectionMatrix*mv; }`,
    fragmentShader: `varying vec2 v; varying vec3 c; void main(){ float d=length(v)*2.; if(d>1.) discard;
      gl_FragColor=vec4(c*(1.-d*d)+vec3(1.,.95,.8)*max(0.,.45-d),1.); }`
  }), 160);

  function burst(pos, color, n = 14, speed = 7, size = 0.14) {
    for (let i = 0; i < n && parts.length < 420; i++) {
      parts.push({ p: pos.clone(), color, s: rand(0.5, 1.4) * size, floor: pos.y - 1.2, spin: rand(0, 6),
        v: new T.Vector3(rand(-1, 1), rand(0, 1.4), rand(-1, 1)).multiplyScalar(speed), life: rand(0.35, 0.9) });
    }
  }
  // a little ball of fire
  function puff(pos, color = 0xff8a20, size = 1.4, life = 0.16) {
    if (blasts.length >= 160) blasts.shift();
    blasts.push({ p: pos.clone(), color, size, life, max: life });
  }
  function tracer(from, to, color = 0xffd36b, width = 0.04, life = 0.06) {
    if (tracers.length >= 120) tracers.shift();
    const dir = to.clone().sub(from), len = dir.length();
    q.setFromUnitVectors(sc.set(0, 0, 1), dir.normalize());
    const m = new T.Matrix4().compose(from.clone().lerp(to, 0.5), q, new T.Vector3(width, width, len));
    tracers.push({ m, color, life });
  }

  function explosion(pos, big = 1) {
    const at = pos.clone(); at.y += 1;
    puff(at, 0xff7a18, 9 * big, 0.45);
    for (let i = 0; i < 6; i++) puff(at.clone().add(tmp.set(rand(-2, 2), rand(-0.5, 2), rand(-2, 2)).multiplyScalar(big)), 0xffb040, rand(2.5, 5) * big, rand(0.25, 0.5));
    boomLight.position.copy(at); boomLight.intensity = 8;
    burst(pos, 0xff9a2a, 24, 12, 0.3 * big); burst(pos, 0xffffff, 16, 9, 0.3 * big);
    shake(0.5 * big);
  }

  const shake = a => shakeAmt = Math.min(0.8, shakeAmt + a);
  const sent = m => { m.visible = m.count > 0; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; };

  function update(dt) {
    stepRagdolls(dt);
    updateStones(dt);
    bits.count = 0;
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i];
      p.life -= dt; p.v.y -= 18 * dt; p.spin += dt * 8;
      p.p.addScaledVector(p.v, dt);
      if (p.p.y < p.floor) { p.p.y = p.floor; p.v.multiplyScalar(0.5); }
      if (p.life <= 0) { parts.splice(i, 1); continue; }
      m4.compose(p.p, q.setFromEuler(eul.set(p.spin, p.spin, 0)), sc.setScalar(p.s));
      bits.setMatrixAt(bits.count, m4); bits.setColorAt(bits.count++, col.set(p.color));
    }
    beams.count = 0;
    for (let i = tracers.length - 1; i >= 0; i--) {
      const t = tracers[i];
      if ((t.life -= dt) <= 0) { tracers.splice(i, 1); continue; }
      beams.setMatrixAt(beams.count, t.m); beams.setColorAt(beams.count++, col.set(t.color));
    }
    puffs.count = 0;
    for (let i = blasts.length - 1; i >= 0; i--) {
      const b = blasts[i];
      if ((b.life -= dt) <= 0) { blasts.splice(i, 1); continue; }
      const k = b.life / b.max;
      m4.compose(b.p, q.identity(), sc.setScalar(b.size * (1.35 - k * 0.6)));
      puffs.setMatrixAt(puffs.count, m4); puffs.setColorAt(puffs.count++, col.set(b.color).multiplyScalar(k));
    }
    sent(bits); sent(beams); sent(puffs);
    boomLight.intensity = Math.max(0, boomLight.intensity - dt * 20);
    shakeAmt = Math.max(0, shakeAmt - dt * 1.8);
  }

  function clear() {
    while (ragdolls.length) remove(0);
    clearShots();
    parts.length = tracers.length = blasts.length = 0;
    boomLight.intensity = 0;
    shakeAmt = 0;
  }

  // Things thrown at you, and warning rings on the ground. A fixed pool is reused, so nothing is created mid-fight.
  // [trail colour, halo colour, halo size]
  const KINDS = { rock: [0x9a8874, 0xff8a30, 2.0], snow: [0xffffff, 0x5ab4ff, 1.7], ice: [0xbff4ff, 0x20a8ff, 1.3], fire: [0xffc050, 0xff3808, 3.0] };
  // each is one small model, built once: a lumpy snowball, a crystal shard, a smouldering rock
  const shapes = {};
  function shape(kind) {
    if (shapes[kind]) return shapes[kind];
    const g = new T.Group(), ball = (color, r, x, y, z, stretch = 1, opts) => { const b = mesh('sphere', color, r, r, r * stretch, x, y, z, g, opts); return b; };
    if (kind === 'rock') { ball(0x6d6258, 0.7, 0, 0, 0); ball(0x84766a, 0.45, 0.5, 0.2, -0.2); ball(0x55493f, 0.42, -0.45, -0.1, 0.2); ball(0x9a8874, 0.35, -0.1, 0.5, -0.1); }
    else if (kind === 'snow') { ball(0xf4f9ff, 0.34, 0, 0, 0); ball(0xd6e8ff, 0.2, 0.2, 0.14, -0.08); ball(0xffffff, 0.19, -0.18, -0.1, 0.12); ball(0xc4dcff, 0.16, -0.06, 0.22, -0.14); }
    else if (kind === 'ice') { ball(0x9fe4ff, 0.13, 0, 0, 0, 4); ball(0xe8fbff, 0.08, 0.12, 0.06, -0.1, 3.5); ball(0x6cc8ff, 0.08, -0.11, -0.07, -0.16, 3.5); }
    else { ball(0x3a1408, 0.34, 0, 0, 0); ball(0xff7a18, 0.2, 0.2, 0.1, 0.12); ball(0xffc040, 0.16, -0.18, -0.14, 0.1); ball(0xff4a10, 0.18, -0.08, 0.2, -0.16); ball(0x22100a, 0.2, 0.1, -0.2, -0.14); }
    return shapes[kind] = G.World.merge(g);
  }
  const shotMat = new T.MeshBasicMaterial({ vertexColors: true });
  const shadeGeo = new T.CircleGeometry(0.5, 14); shadeGeo.rotateX(-Math.PI / 2);
  const shadeMat = new T.MeshBasicMaterial({ color: 0x101828, transparent: true, opacity: 0.35, depthWrite: false });
  const ahead = new T.Vector3();
  const shots = [], idle = [], rings = [];
  const ringGeo = new T.RingGeometry(0.88, 1, 36), discGeo = new T.CircleGeometry(1, 36);
  ringGeo.rotateX(-Math.PI / 2); discGeo.rotateX(-Math.PI / 2);
  // throw from a point to a point, or at something that moves (`to` is then a function)
  function throwAt(kind, from, to, time, dmg, arc = 2, hp = 6) {
    if (shots.length >= 36) return null;
    const k = KINDS[kind];
    let o = idle.pop();
    if (!o) {
      const m = new T.Group(); m.add(new T.Mesh(shape(kind), shotMat)); for (let i = 0; i < 3; i++) m.add(glow(0xffffff, 1));
      o = { m, pos: new T.Vector3(), from: new T.Vector3(), shot: true, shade: new T.Mesh(shadeGeo, shadeMat) };
    }
    o.m.children[0].geometry = shape(kind);
    // a halo round it and two fading ones behind, so you can see which way it is flying
    [[0, 1], [-0.75, 0.62], [-1.4, 0.4]].forEach(([z, size], i) => { const q = o.m.children[i + 1]; q.material.color.setHex(k[1]); q.scale.setScalar(k[2] * size); q.position.z = z; });
    scene.add(o.shade);
    o.from.copy(from); o.pos.copy(from); o.to = to; o.t = 0; o.time = time; o.dmg = dmg; o.arc = arc; o.hp = o.max = hp; o.kind = kind; o.who = null; o.boss = false; o.trail = false; o.next = 0; o.m.scale.setScalar(1);
    o.m.position.copy(from); scene.add(o.m); shots.push(o);
    return o;
  }
  function drop(i) { const o = shots.splice(i, 1)[0]; o.hp = 0; scene.remove(o.m, o.shade); idle.push(o); }
  function popShot(o) { const i = shots.indexOf(o); if (i < 0) return; puff(o.pos, KINDS[o.kind][1], 2.2, 0.2); burst(o.pos, KINDS[o.kind][0], 10, 7, 0.14); drop(i); }
  // fly every shot; `land(shot)` is told when one arrives
  function updateShots(dt, land) {
    for (let i = shots.length - 1; i >= 0; i--) {
      const o = shots[i]; if (!o) continue; o.t += dt;
      const k = Math.min(1, o.t / o.time), goal = typeof o.to === 'function' ? o.to() : o.to;
      ahead.copy(o.pos);
      o.pos.lerpVectors(o.from, goal, k).y += Math.sin(k * Math.PI) * o.arc;
      o.m.position.copy(o.pos);
      if (o.pos.distanceToSquared(ahead) > 1e-5) o.m.lookAt(ahead.subVectors(o.pos, ahead).add(o.pos));      // nose first
      const core = o.m.children[0];
      if (o.kind === 'ice') core.rotation.z += dt * 9; else core.rotation.x += dt * 8;
      if (o.kind === 'fire') o.m.children[1].scale.setScalar(KINDS.fire[2] * (0.85 + Math.random() * 0.3));
      const floor = floorAt(o.pos.x, o.pos.z), high = o.pos.y - floor;
      o.shade.visible = high < 7; o.shade.position.set(o.pos.x, floor + 0.12, o.pos.z);
      // a stone wave: rocks burst out of the ground along the way it came
      if (o.trail) { o.pos.y = floor + 0.7; o.m.position.copy(o.pos); if ((o.next -= dt) <= 0) { o.next = 0.07; stone(o.pos, 1); } }
      if (!G.LOW && Math.random() < dt * 18) puff(o.pos, KINDS[o.kind][0], rand(0.35, 0.8), 0.25);
      if (k < 1) continue;
      drop(i); puff(o.pos, KINDS[o.kind][1], 2.4, 0.18);
      land(o);
    }
  }
  // jagged stones that shoot up out of the ground and sink back; a fixed set, reused
  const stones = [], stoneGeo = new T.ConeGeometry(0.55, 1.7, 5), stoneMats = [0x6d6258, 0x84766a, 0x55493f].map(c => new T.MeshLambertMaterial({ color: c }));
  let stoneNext = 0;
  function stone(at, size = 1) {
    let r = stones[stoneNext];
    if (!r) { r = stones[stoneNext] = { m: new T.Mesh(stoneGeo, stoneMats[stoneNext % 3]) }; }
    stoneNext = (stoneNext + 1) % 70;
    r.t = 0; r.size = size * (0.7 + Math.random() * 0.8);
    r.x = at.x + Math.random() - 0.5; r.z = at.z + Math.random() - 0.5; r.y = floorAt(r.x, r.z);
    r.m.rotation.set(Math.random() * 0.6 - 0.3, Math.random() * 6, Math.random() * 0.6 - 0.3);
    r.m.scale.setScalar(r.size); r.m.position.set(r.x, r.y - 2, r.z); scene.add(r.m);
  }
  function updateStones(dt) {
    for (const r of stones) {
      if (!r || !r.m.parent) continue;
      r.t += dt;
      if (r.t > 0.8) { scene.remove(r.m); continue; }
      r.m.position.y = r.y + r.size * (Math.min(1, r.t * 9) * (1 - Math.max(0, r.t - 0.45) / 0.35) * 1.5 - 0.8);
    }
  }
  // a red circle that fills up: get out before it is full
  function ring(at, radius, delay, done) {
    let r = rings.find(x => !x.on);
    if (!r) {
      if (rings.length >= 10) return;
      const paint = a => new T.MeshBasicMaterial({ color: 0xff2030, transparent: true, opacity: a, depthWrite: false });
      r = { edge: new T.Mesh(ringGeo, paint(0.9)), fill: new T.Mesh(discGeo, paint(0.28)) };
      rings.push(r);
    }
    r.on = true; r.t = 0; r.delay = delay; r.radius = radius; r.done = done; r.at = at.clone().setY(floorAt(at.x, at.z) + 0.14);
    r.edge.position.copy(r.at); r.fill.position.copy(r.at); r.edge.scale.setScalar(radius); r.fill.scale.setScalar(0.01);
    scene.add(r.edge, r.fill);
  }
  // the centre of a warning ring this spot is inside, if any
  const inRing = p => { const r = rings.find(x => x.on && Math.hypot(p.x - x.at.x, p.z - x.at.z) < x.radius + 0.4); return r ? r.at : null; };
  function updateRings(dt) {
    for (const r of rings) {
      if (!r.on) continue;
      r.t += dt; r.fill.scale.setScalar(Math.max(0.01, r.radius * Math.min(1, r.t / r.delay)));
      if (r.t < r.delay) continue;
      r.on = false; scene.remove(r.edge, r.fill);
      burst(r.at, 0xff7030, 14, 9, 0.2); puff(r.at, 0xff4020, r.radius * 1.8, 0.2);
      r.done(r.at, r.radius);
    }
  }
  function clearShots() {
    while (shots.length) drop(0);
    for (const r of stones) if (r) scene.remove(r.m);
    for (const r of rings) if (r.on) { r.on = false; scene.remove(r.edge, r.fill); }
  }

  return { stone, shots, throwAt, popShot, updateShots, ring, inRing, updateRings, clearShots, ragdoll, burst, puff, tracer, explosion, shake, update, clear, setFloor: f => floorAt = f || (() => 0), get shakeAmt() { return shakeAmt; } };
})();
