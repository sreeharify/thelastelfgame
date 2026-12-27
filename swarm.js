// Draws hundreds of monsters cheaply, with health bars.
// Off-screen monsters are skipped and far ones use a low-detail model.
G.Swarm = (() => {
  const T = THREE, W = G.World, A = G.Assets, FAR = 34;
  const kinds = {};
  const root = new T.Matrix4(), q = new T.Quaternion(), pos = new T.Vector3(), scale = new T.Vector3(), up = new T.Vector3(0, 1, 0);
  const frustum = new T.Frustum(), pv = new T.Matrix4(), ball = new T.Sphere(), eye = new T.Vector3(), still = new T.Quaternion();

  function instanced(g, material, cap) {
    const m = new T.InstancedMesh(g, material, cap);
    m.frustumCulled = false; m.count = 0; m.instanceMatrix.setUsage(T.DynamicDrawUsage); W.scene.add(m);
    return m;
  }
  for (const [name, d] of Object.entries(G.ENEMIES)) {
    const data = G.DATA.swarm[name];
    kinds[name] = {
      d,
      near: A.frames(name).map(g => instanced(g, A.actorMat, d.cap)),
      atk: data.atk ? data.atk.map(p => instanced(A.shape(p, data.c), A.actorMat, d.cap)) : []
    };
    kinds[name].far = data.lod ? data.lod.frames.map(p => instanced(A.shape(p, data.lod.c), A.actorMat, d.cap)) : kinds[name].near;
  }

  // health bars: one quad per enemy, always facing the camera
  const BARS = 800;
  const barGeo = new T.PlaneGeometry(1, 1);
  const hp = new T.InstancedBufferAttribute(new Float32Array(BARS), 1); hp.setUsage(T.DynamicDrawUsage);
  barGeo.setAttribute('aHp', hp);
  const barMat = new T.ShaderMaterial({
    transparent: true, depthWrite: false,
    vertexShader: `attribute float aHp; varying float h; varying vec2 v;
      void main(){ h=aHp; v=uv; vec4 mv=modelViewMatrix*vec4(instanceMatrix[3].xyz,1.);
        mv.xy+=position.xy*vec2(instanceMatrix[0].x,instanceMatrix[1].y); gl_Position=projectionMatrix*mv; }`,
    fragmentShader: `varying float h; varying vec2 v;
      void main(){ bool edge=v.y<.14||v.y>.86; vec3 c=v.x<h&&!edge ? mix(vec3(1.,.12,.1),vec3(.25,1.,.3),h) : vec3(.02,.03,.06);
        gl_FragColor=vec4(c,.92); }`
  });
  const bars = instanced(barGeo, barMat, BARS);

  function bar(x, y, z, width, share) {
    if (bars.count >= BARS || (seeing < 1e8 && Math.hypot(x - eye.x, y - eye.y, z - eye.z) > seeing)) return;
    root.compose(pos.set(x, y, z), still, scale.set(width, Math.max(0.13, width * 0.11), 1));
    bars.setMatrixAt(bars.count, root);
    hp.array[bars.count++] = Math.max(0, share);
  }

  let seeing = 1e9;                       // health bars must not give enemies away in a storm
  const sight = d => { seeing = d; };
  function begin() {
    for (const k in kinds) for (const m of kinds[k].near.concat(kinds[k].far, kinds[k].atk)) m.count = 0;
    bars.count = 0;
    const c = W.camera; c.updateMatrixWorld();
    frustum.setFromProjectionMatrix(pv.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse.copy(c.matrixWorld).invert()));
    c.getWorldPosition(eye);
  }
  // e needs: type, pos, yaw, phase; hp and max give it a health bar
  const spin = new T.Quaternion(), side = new T.Vector3(1, 0, 0), lift = new T.Vector3();
  function add(e) {
    const k = kinds[e.type], s = k.d.scale * (e.big || 1);
    ball.center.set(e.pos.x, e.pos.y + s, e.pos.z); ball.radius = s * 1.6;
    if (!frustum.intersectsSphere(ball)) return;
    const dist = eye.distanceTo(e.pos), list = dist > (G.LOW ? 14 : FAR) + s * 8 ? k.far : k.near, n = list.length;
    // e.atk runs from 0 to 1 during an attack
    const m = e.atk > 0 && k.atk.length ? k.atk[Math.min(k.atk.length - 1, Math.floor(e.atk * k.atk.length))] : list[((Math.floor(e.phase / (Math.PI * 2) * n) % n) + n) % n];
    if (m.count >= k.d.cap) return;
    q.setFromAxisAngle(up, e.yaw); pos.copy(e.pos);
    if (e.roll) {                                   // curled up and rolling about its middle
      const h = s * 1.1;
      q.multiply(spin.setFromAxisAngle(side, e.roll));
      pos.y += h; pos.add(lift.set(0, -h, 0).applyQuaternion(q));
    }
    root.compose(pos, q, scale.setScalar(s));
    m.setMatrixAt(m.count++, root);
    const big = e.type === 'grimdall' || e.type === 'brute';
    if (e.max && e.type !== 'grimdall' && dist < seeing && (big || dist < 60)) bar(e.pos.x, e.pos.y + s * 2.55, e.pos.z, e.type === 'brute' ? 2.8 : 0.9 * s, e.hp / e.max);
  }
  const send = (m, per) => {
    m.visible = m.count > 0;
    if (!m.count) return;
    m.instanceMatrix.updateRange.count = m.count * per;     // only send what is used
    m.instanceMatrix.needsUpdate = true;
  };
  function end() {
    for (const k in kinds) for (const m of kinds[k].near.concat(kinds[k].far === kinds[k].near ? [] : kinds[k].far, kinds[k].atk)) send(m, 16);
    send(bars, 16);
    hp.updateRange.count = Math.max(1, bars.count); hp.needsUpdate = true;
  }
  return { begin, add, end, bar, sight };
})();
