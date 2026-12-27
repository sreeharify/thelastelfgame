// Turns the model data in assets.js into Three.js shapes.
G.Assets = (() => {
  const T = THREE, W = G.World, D = G.DATA, cache = {};

  const bytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const linear = new Float32Array(256).map((_, i) => { const v = i / 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });

  function smoothNormals(g) {
    const p = g.attributes.position.array, n = g.attributes.normal.array, sum = new Map();
    const key = i => p[i] + ',' + p[i + 1] + ',' + p[i + 2];
    for (let i = 0; i < p.length; i += 3) {
      const k = key(i), v = sum.get(k) || [0, 0, 0];
      v[0] += n[i]; v[1] += n[i + 1]; v[2] += n[i + 2]; sum.set(k, v);
    }
    for (let i = 0; i < p.length; i += 3) {
      const v = sum.get(key(i)), l = Math.hypot(...v) || 1;
      n[i] = v[0] / l; n[i + 1] = v[1] / l; n[i + 2] = v[2] / l;
    }
  }
  // p = positions in millimetres, c = colours
  function shape(p, c, smooth) {
    const raw = new Int16Array(bytes(p).buffer), col = bytes(c);
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(Float32Array.from(raw, v => v / 1000), 3));
    g.setAttribute('color', new T.BufferAttribute(Float32Array.from(col, v => linear[v]), 3));
    g.computeVertexNormals();
    if (smooth) smoothNormals(g);
    return g;
  }

  // characters glow a little so they read clearly in the night
  const actorMat = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 });
  const rim = { value: 1 };                       // soft light along the outline (0 on slow devices)
  actorMat.onBeforeCompile = s => {
    s.uniforms.rim = rim;
    s.fragmentShader = 'uniform float rim;\n' + s.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += vColor.rgb * 0.16;\n totalEmissiveRadiance += vec3(0.10, 0.15, 0.26) * rim * pow(1.0 - abs(dot(normal, normalize(vViewPosition))), 3.0);');
  };

  // a scenery model; centred = sits on the ground with its middle at 0,0
  function geo(name, centred = true) {
    const key = name + centred;
    if (!cache[key]) {
      const d = D.still[name], g = shape(d.p, d.c, d.s);
      if (centred) {
        g.computeBoundingBox();
        const b = g.boundingBox;
        g.translate(-(b.min.x + b.max.x) / 2, -b.min.y, -(b.min.z + b.max.z) / 2);
      }
      cache[key] = g;
    }
    return cache[key];
  }
  function mesh(name, parent, x = 0, y = 0, z = 0, s = 1, centred = true, material) {
    const m = new T.Mesh(geo(name, centred), material || W.mergedMat);
    m.position.set(x, y, z); m.scale.setScalar(s);
    m.castShadow = true; m.receiveShadow = true;
    if (parent) parent.add(m);
    return m;
  }

  const frames = type => D.swarm[type].frames.map(p => shape(p, D.swarm[type].c));

  // body parts for rag dolls, each moved so that its joint is at 0,0,0
  function doll(type) {
    const key = 'doll' + type;
    if (!cache[key]) {
      const d = D.swarm[type].doll;
      cache[key] = {
        pts: d.pts,
        parts: d.parts.map(q => {
          const g = shape(q.p, q.c), a = d.pts[q.a];
          g.translate(-a[0], -a[1], -a[2]);
          return { a: q.a, b: q.b, g, rest: new T.Vector3(...d.pts[q.b]).sub(new T.Vector3(...a)).normalize() };
        })
      };
    }
    return cache[key];
  }

  return { shape, geo, mesh, frames, doll, actorMat, rim };
})();
