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
  const KINDS = { snow: [0xffffff, 0x8fd0ff, 0.34, 2.0], ice: [0x9ff0ff, 0x40c0ff, 0.24, 1.6], fire: [0xffb040, 0xff3010, 0.55, 3.4] };
  const shots = [], idle = [], rings = [];
  const ringGeo = new T.RingGeometry(0.88, 1, 36), discGeo = new T.CircleGeometry(1, 36);
  ringGeo.rotateX(-Math.PI / 2); discGeo.rotateX(-Math.PI / 2);
  // throw from a point to a point, or at something that moves (`to` is then a function)
  function throwAt(kind, from, to, time, dmg, arc = 2, hp = 6) {
    if (shots.length >= 36) return null;
    const k = KINDS[kind];
    let o = idle.pop();
    if (!o) { const m = new T.Group(); m.add(new T.Mesh(geo.sphere, mat(0xffffff))); m.add(glow(0xffffff, 1)); o = { m, pos: new T.Vector3(), from: new T.Vector3(), shot: true }; }
    const ball = o.m.children[0], halo = o.m.children[1];
    ball.material = mat(k[0], { emissive: k[1] }); ball.scale.setScalar(k[2]); halo.material.color.setHex(k[1]); halo.scale.setScalar(k[3]);
    o.from.copy(from); o.pos.copy(from); o.to = to; o.t = 0; o.time = time; o.dmg = dmg; o.arc = arc; o.hp = o.max = hp; o.kind = kind;
    o.m.position.copy(from); scene.add(o.m); shots.push(o);
    return o;
  }
  function drop(i) { const o = shots.splice(i, 1)[0]; o.hp = 0; scene.remove(o.m); idle.push(o); }
  function popShot(o) { const i = shots.indexOf(o); if (i < 0) return; puff(o.pos, KINDS[o.kind][1], 2.2, 0.2); burst(o.pos, KINDS[o.kind][0], 6, 6, 0.12); drop(i); }
  // fly every shot; `land(shot)` is told when one arrives
  function updateShots(dt, land) {
    for (let i = shots.length - 1; i >= 0; i--) {
      const o = shots[i]; if (!o) continue; o.t += dt;
      const k = Math.min(1, o.t / o.time), goal = typeof o.to === 'function' ? o.to() : o.to;
      o.pos.lerpVectors(o.from, goal, k).y += Math.sin(k * Math.PI) * o.arc;
      o.m.position.copy(o.pos);
      if (Math.random() < dt * 14) puff(o.pos, KINDS[o.kind][1], KINDS[o.kind][2] * 2, 0.18);
      if (k < 1) continue;
      drop(i); puff(o.pos, KINDS[o.kind][1], 2.4, 0.18);
      land(o);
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
    for (const r of rings) if (r.on) { r.on = false; scene.remove(r.edge, r.fill); }
  }

  return { shots, throwAt, popShot, updateShots, ring, inRing, updateRings, clearShots, ragdoll, burst, puff, tracer, explosion, shake, update, clear, setFloor: f => floorAt = f || (() => 0), get shakeAmt() { return shakeAmt; } };
})();
