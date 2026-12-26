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
    parts.length = tracers.length = blasts.length = 0;
    boomLight.intensity = 0;
    shakeAmt = 0;
  }

  return { ragdoll, burst, puff, tracer, explosion, shake, update, clear, setFloor: f => floorAt = f || (() => 0), get shakeAmt() { return shakeAmt; } };
})();
