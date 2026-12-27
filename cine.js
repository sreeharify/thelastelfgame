// Film-style sequences: the opening, and a ten second arrival before each stage.
G.Cine = (() => {
  const T = THREE, W = G.World, M = G.Models, FX = G.FX, UI = G.UI, In = G.Input, Snd = G.Audio, Track = G.Track, Swarm = G.Swarm;
  const { scene, camera, rand } = W;
  const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
  const smooth = k => { k = Math.max(0, Math.min(1, k)); return k * k * (3 - 2 * k); };
  const $ = id => document.getElementById(id);

  let shots = [], index = 0, t = 0, total = 0, after = null, active = false;
  const extras = [];                    // enemies and props owned by the current sequence

  function play(list, done) {
    shots = list; index = 0; t = 0; total = 0; after = done; active = true;
    In.take('confirm');
    enter();
  }
  // outside views show the jeep's roof bars and you standing in it; your own eyes hide both
  function dress(outside, seen) {
    const u = G.Turret.car.userData;
    u.rollbar.forEach(m => m.visible = outside || !!seen);
    u.driver.visible = outside;
  }
  function enter() {
    const s = shots[index];
    dress(!!s.outside, s.jeep);
    UI.cinema(true, s.title || '', s.sub || '');
    if (s.music) Snd.music(s.music);
    if (s.enter) s.enter();
  }
  function finish() {
    active = false;
    G.Turret.car.userData.wasOut = G.Turret.car.userData.driver.visible;    // hide him only once the camera arrives
    dress(true); G.Turret.car.userData.driver.visible = false;
    UI.cinema(false); phone(false); black(false); Snd.stopLoops(); Snd.hush('siren');
    const d = after; after = null;
    if (d) d();
  }
  // returns false when the sequence is over
  function update(dt, want) {
    if (!active) return;
    const s = shots[index];
    t += dt; total += dt;
    In.take('confirm');                          // every film plays to the end
    s.frame(t, Math.min(1, t / s.time), dt, want);
    const rider = G.Turret.car.userData.driver;
    if (rider.visible) {
      M.emote(rider, dt);
      rider.position.y = 0.85 + (rider.userData.bounce || 0);
      rider.rotation.y = rider.userData.twist || 0;
    }
    if (t < s.time) return;
    if (s.exit) s.exit();
    t = 0;
    if (++index >= shots.length) finish(); else enter();
  }
  function stop() {
    if (!active) return;
    active = false; after = null;
    UI.cinema(false); phone(false); black(false); clear();
  }
  function clear() { extras.forEach(e => e.m && scene.remove(e.m)); extras.length = 0; }
  const draw = () => { for (const e of extras) if (e.type) Swarm.add(e); };

  // a hand-held, breathing camera; `step` adds running footfalls
  function handheld(want, amount, step = 0) {
    const n = total;
    const bobY = step ? Math.abs(Math.sin(n * step)) * 0.16 : Math.sin(n * 1.6) * 0.012;
    const bobX = step ? Math.sin(n * step) * 0.09 : Math.sin(n * 1.1) * 0.008;
    want.pos.y += bobY; want.pos.x += bobX;
    want.look.x += (Math.sin(n * 2.3) + Math.sin(n * 5.7) * 0.5) * amount;
    want.look.y += (Math.sin(n * 1.9) + Math.sin(n * 4.3) * 0.5) * amount * 0.7 + bobY * 0.6;
    want.roll = step ? Math.sin(n * step) * 0.025 : Math.sin(n * 0.9) * 0.006;
  }

  const phone = v => $('phone').classList.toggle('show', v);
  const black = (v, text = '') => { $('black').classList.toggle('show', v); if (v) $('blackText').innerHTML = text; };

  // ---------- the porch you start on ----------
  const PORCH = V(), porch = new T.Group(), mug = new T.Group();
  let porchSide = 1, jeepS = 0;
  function buildPorch() {
    porch.clear();
    jeepS = Track.marks.start;
    const spot = Track.at(jeepS + 4, 15);
    PORCH.copy(spot.pos); PORCH.y = Track.height(spot.pos.x, spot.pos.z) + 0.5;
    porch.position.copy(PORCH);
    porch.rotation.y = -spot.h - Math.PI / 2;           // +z of the porch looks at the road
    W.mesh('box', 0x6a4028, 9, 0.3, 4.4, 0, -0.15, 0, porch);
    for (let i = -4; i <= 4; i++) W.mesh('box', 0x7c4d30, 0.94, 0.05, 4.4, i, 0.02, 0, porch);
    for (const s of [-4.3, 4.3]) W.mesh('box', 0x5a341f, 0.22, 3.4, 0.22, s, 1.7, 2.05, porch);
    for (const s of [-2.9, 2.9]) { W.mesh('box', 0x7c4d30, 2.8, 0.1, 0.14, s, 0.95, 2.05, porch); for (let i = -1; i <= 1; i++) W.mesh('box', 0x6a4028, 0.12, 0.95, 0.12, s + i * 1.1, 0.48, 2.05, porch); }
    W.mesh('box', 0x8a2a26, 10, 0.25, 3, 0, 3.55, 1, porch).rotation.x = 0.16;
    W.mesh('box', 0xf2f7ff, 10.1, 0.14, 3, 0, 3.72, 0.98, porch).rotation.x = 0.16;
    const house = W.house(9, 4.4, 5); house.position.set(0, 0, -4.6); porch.add(house);
    for (let i = -4; i <= 4; i++) W.glow([0xff4466, 0xffd24a, 0x55ff88][(i + 9) % 3], 0.5, porch, i, 3.15, 2.3);
    W.glow(0xffa84a, 3, porch, -4.2, 2.6, 1.9);
    for (const [x, z, s, k] of [[-9, -1, 1.2, 0], [9, -2, 1.5, 1], [-12, 4, 0.9, 2], [11, 3, 1, 0], [-7, -8, 1.6, 1]]) { const tree = W.pine(s, k); tree.position.set(x, -0.6, z); porch.add(tree); }
    scene.add(porch);
    porch.updateMatrixWorld(true);
  }
  const onPorch = (x, y, z) => porch.localToWorld(V(x, y, z));
  // your coffee mug, held in view
  { const m = W.mesh('cyl', 0xc4161c, 0.09, 0.2, 0.09, 0, 0, 0, mug);
    W.mesh('cyl', 0x3a1f12, 0.078, 0.01, 0.078, 0, 0.1, 0, mug);
    const h = new T.Mesh(new T.TorusGeometry(0.06, 0.017, 8, 16), W.mat(0xc4161c)); h.position.x = 0.11; mug.add(h);
    W.mesh('sphere', 0x1f8a43, 0.075, 0.09, 0.075, 0.13, -0.02, 0.03, mug);
    W.mesh('cyl', 0x1f8a43, 0.06, 0.5, 0.06, 0.24, -0.22, 0.16, mug).rotation.set(0.6, 0, 0.7);
    mug.traverse(o => o.castShadow = false); mug.scale.setScalar(0.72); }

  const jeepSeat = () => { const a = Track.at(jeepS); return a.pos.add(V(0, 2.2, 0)); };

  // ---------- the opening ----------
  function opening(done) {
    W.setHour(0.01);                                   // it begins at night
    buildPorch();
    G.Turret.clear(); G.Turret.drive(jeepS, 0, 0); G.Turret.sled.visible = false;
    let siren = 0, spawnT = 0, sip = 0, running = false;
    const CHARGE = 46;                                 // how far the jeep ploughs through them
    let crashed = 0, packed = false;
    const runFrom = onPorch(0, 1.7, 2.6), jeep = jeepSeat();
    const runMid = runFrom.clone().lerp(jeep, 0.45); runMid.y = Math.max(Track.height(runMid.x, runMid.z) + 1.9, jeep.y);
    const path = new T.CatmullRomCurve3([onPorch(0, 1.4, 0.4), runFrom, runMid, jeep]);
    const view = out => onPorch(Math.sin(total * 0.13) * 5, 1.1, 14, out);
    const sit = () => onPorch(0, 1.45, 0.3);
    const lookOut = () => onPorch(0, 1.2, 12);

    const circle = dt => {                             // elves closing in from every side
      if ((spawnT -= dt) <= 0 && extras.length < 90) {
        spawnT = 0.05;
        const a = rand(0, 6.28), r = rand(17, 34), c = jeepSeat();
        const x = c.x + Math.cos(a) * r, z = c.z + Math.sin(a) * r;
        extras.push({ type: Math.random() < 0.1 ? 'runner' : Math.random() < 0.05 ? 'brute' : 'elf', pos: V(x, Track.height(x, z), z), yaw: 0, phase: rand(0, 6), hp: 1 });
      }
      const c = jeepSeat();
      for (const e of extras) {
        const dx = c.x - e.pos.x, dz = c.z - e.pos.z, d = Math.hypot(dx, dz) || 1;
        if (d > 7) { e.pos.x += dx / d * 3 * dt; e.pos.z += dz / d * 3 * dt; e.pos.y = Track.height(e.pos.x, e.pos.z); e.phase += dt * 8; }
        e.yaw = Math.atan2(dx, dz);
      }
    };

    play([
      { time: 4.5, jeep: true, music: 'porch',
        enter() { black(true, '<b>24 December 2026</b><i>Somewhere in the North Pole</i>'); },
        frame(tm, k, dt, want) { want.pos.copy(sit()); want.look.copy(lookOut()); want.roll = 0; want.fov = 68; } },
      { time: 9, jeep: true,
        enter() { black(false); camera.add(mug); mug.visible = true; },
        frame(tm, k, dt, want) {
          want.pos.copy(sit()); want.look.copy(onPorch(Math.sin(tm * 0.42) * 7, 1.5 + Math.sin(tm * 0.3) * 0.8, 14)); want.fov = 68;
          handheld(want, 0.05);
          const lift = smooth((tm - 3.6) / 1) * (1 - smooth((tm - 6) / 1));      // take a sip
          mug.position.set(0.3 - lift * 0.27, -0.34 + lift * 0.1 + Math.sin(tm * 1.6) * 0.006, -0.75 + lift * 0.1);
          mug.rotation.set(lift * 0.55, -0.5, 0);
          if (tm > 4.2 && !sip) { sip = 1; Snd.play('sip'); }        // as the mug reaches your lips
          if (Math.random() < dt * 9 && lift < 0.3) FX.puff(camera.localToWorld(mug.position.clone().add(V(rand(-0.03, 0.03), 0.16, 0))), 0x2a3040, 0.13, 0.7);
        } },
      { time: 7, jeep: true,
        enter() { phone(true); siren = 0; Snd.music(null); },       // the music stops for the alarm
        frame(tm, k, dt, want) {
          want.pos.copy(sit()); want.look.copy(onPorch(0, 0.2, 5)); want.fov = 62;
          handheld(want, 0.12);
          if ((siren -= dt) <= 0) { siren = 2.6; Snd.play('siren'); Snd.play('phone_buzz'); }
          mug.position.set(0.3 + smooth(tm) * 0.4, -0.34 - smooth(tm) * 0.5, -0.75);
          UI.vignette(0.25 + 0.25 * Math.sin(tm * 7));
        },
        exit() { phone(false); camera.remove(mug); UI.vignette(0); Snd.hush('siren'); Snd.music('danger'); } },
      { time: 5.5, jeep: true,
        enter() { running = true; Snd.loop('run', true); },
        frame(tm, k, dt, want) {
          const u = smooth(k);
          want.pos.copy(path.getPoint(u)); want.look.copy(path.getPoint(Math.min(1, u + 0.18))).add(V(0, -0.25, 0));
          if (u > 0.8) want.look.lerp(G.Turret.car.position.clone().add(V(0, 1.6, 0)), (u - 0.8) * 5);
          want.fov = 74;
          handheld(want, 0.08, 11);
          circle(dt);
        },
        exit() { Snd.loop('run', false); Snd.play('jump'); } },
      { time: 5.5, sub: 'SURROUNDED!',
        frame(tm, k, dt, want) {
          circle(dt);
          const c = jeepSeat(), a = Track.at(jeepS).h;
          const turn = smooth(k) * Math.PI * 2;                       // one look all the way round
          want.pos.copy(c); want.look.set(c.x + Math.sin(a + turn) * 10, c.y - 1.3, c.z - Math.cos(a + turn) * 10);
          want.fov = 74;
          handheld(want, 0.04);
        } },
      { time: 6,
        enter() { this.phase = 0; G.Turret.car.userData.screen.draw(0); Snd.play('screen_beep'); },
        frame(tm, k, dt, want) {
          circle(dt);
          // sit in the driver's seat and look down at the screen in the dashboard
          const car = G.Turret.car; car.updateMatrixWorld();
          car.localToWorld(want.pos.set(-0.42, 2.34, -0.1));
          car.localToWorld(want.look.set(-0.62, 2.0, -1.3)); want.roll = 0; want.fov = 56;
          handheld(want, 0.006);
          const phase = tm > 3.8 ? 3 : tm > 2.4 ? 2 : tm > 1.1 ? 1 : 0;
          if (phase !== this.phase) { this.phase = phase; car.userData.screen.draw(phase); if (phase) Snd.play('screen_beep'); }
        },
        exit() { Snd.play('jump'); } },
      { time: 2.6, sub: 'TO THE GUN!',
        frame(tm, k, dt, want) {
          circle(dt);
          const a = jeepSeat(), ahead = Track.at(jeepS + 30).pos.add(V(0, 1.5, 0));
          want.pos.copy(a); want.pos.y += smooth(k) * 0.75 + Math.sin(k * Math.PI) * 1.3;
          const back = Track.at(jeepS - 20).pos.add(V(0, 1, 0));
          want.look.copy(back).lerp(ahead, smooth(k)); want.fov = 72;
          handheld(want, 0.06);
        },
        exit() { running = false; } },
      { time: 5.2, sub: 'HOLD ON!',
        frame(tm, k, dt, want) {
          if (!packed) {                               // the crowd across the road ahead
            packed = true;
            for (let i = 0; i < 46; i++) {
              const at = jeepS + 7 + Math.random() * (CHARGE - 10), p = Track.at(at, rand(-4.2, 4.2)).pos;
              extras.push({ type: Math.random() < 0.08 ? 'brute' : Math.random() < 0.15 ? 'runner' : 'elf', pos: V(p.x, p.y, p.z), yaw: 0, phase: rand(0, 6), hp: 1 });
            }
          }
          const u = k * k * (1.6 - 0.6 * k), d = jeepS + CHARGE * u;          // pulls away, gathering speed
          G.Turret.drive(d, 14, total);
          const car = G.Turret.car.position, here = Track.at(d), ahead = Track.at(d + 14).dir;
          for (let i = extras.length - 1; i >= 0; i--) {
            const e = extras[i];
            if (Math.hypot(e.pos.x - car.x, e.pos.z - car.z) > 4.6) { e.phase += dt * 8; e.yaw = Math.atan2(car.x - e.pos.x, car.z - e.pos.z); continue; }
            const side = Math.sign((e.pos.x - car.x) * Math.cos(here.h) + (e.pos.z - car.z) * Math.sin(here.h)) || 1;
            FX.ragdoll(e.type, e.pos.clone(), V(here.dir.x * 11 + Math.cos(here.h) * side * 8, rand(8, 14), here.dir.z * 11 + Math.sin(here.h) * side * 8));
            FX.puff(e.pos.clone().setY(e.pos.y + 1), 0xffb040, 2.4, 0.2);
            extras.splice(i, 1);
            if (total - crashed > 0.12) { crashed = total; FX.shake(0.3); Snd.play('explosion', 0.5); Snd.play('enemy_die'); }
          }
          // eyes of the gunner: forward, the same view the lesson starts with
          want.pos.copy(here.pos).y += 2.95;
          const flat = V(ahead.x, 0, ahead.z).normalize();
          want.look.set(flat.x, -0.11 + here.dir.y, flat.z).add(want.pos);
          want.fov = 72 + Math.sin(k * Math.PI) * 8;
          handheld(want, 0.01);
          want.roll += Math.sin(total * 23) * 0.006;
          if (Math.random() < dt * 30) FX.puff(Track.at(d + rand(2, 6), rand(-2, 2)).pos.add(V(0, 0.4, 0)), W.theme.flake, rand(1, 2.4), 0.4);
        },
        exit() { clear(); scene.remove(porch); G.Turret.sled.visible = true; } }
    ], () => done({ from: jeepS + CHARGE, speed: 12 }));
  }

  // ---------- arrivals: a short reward before each stage ----------
  const driveShot = (from, to, extra) => ({
    time: 10, smooth: null,
    frame(tm, k, dt, want) {
      const u = k * 0.85 + smooth(k) * 0.15, d = from + (to - from) * u;
      if (extra && extra.atBase) { G.Turret.park(k < 1 ? d : to); } else G.Turret.drive(d, k < 0.95 ? 14 : 0, total);
      const here = Track.at(d), ahead = Track.at(d + 24).pos;
      want.pos.copy(here.pos).y += 2.7;
      if (!this.smooth || tm < 0.05) this.smooth = ahead.clone();
      this.smooth.lerp(ahead, Math.min(1, dt * 2.4));
      want.look.copy(this.smooth).add(V(0, 2.4 + smooth(k) * 0.6, 0));
      want.look.x += Math.sin(tm * 0.55) * 4;
      want.fov = 70;
      handheld(want, 0.04);
      if (extra) extra(tm, k, dt, d);
    }
  });

  function arriveBase(done) {
    const k = Track.marks, santa = G.Base.santa;
    const wave = () => {
      santa.visible = true; M.animSanta(santa, { wave: true }, total);
      santa.lookAt(G.Turret.car.position.x, santa.position.y, G.Turret.car.position.z);
    };
    wave.atBase = true;
    const shot = driveShot(k.park - 80, k.park, wave);
    Object.assign(shot, { music: 'arrival', title: 'NORTH POLE BASE', sub: '' });
    play([shot], done);
  }

  function arriveCity(name, done) {
    const k = Track.marks;
    let boom = 0;
    const shot = driveShot(k.city - 95, k.city, (tm, p, dt) => {
      if ((boom -= dt) <= 0 && p > 0.25) {
        boom = rand(0.25, 0.6);
        const at = Track.at(k.city + rand(15, 80), rand(-30, 30)).pos.add(V(0, rand(16, 30), 0));
        const color = [0xff3060, 0xffd030, 0x40ff90, 0x50a0ff, 0xd060ff][Math.floor(rand(0, 5))];
        FX.puff(at, color, 9, 0.6); FX.burst(at, color, 28, 11, 0.3); Snd.play('fireworks');
      }
      G.Turret.seatSanta();
    });
    Object.assign(shot, { music: 'arrival', title: name.toUpperCase(), sub: '' });
    play([shot], done);
  }

  // rockets fire, the wheels tilt and the jeep leaves the ground: watched from outside
  function takeoff(done) {
    const k = Track.marks;
    let roar = false;
    play([{ time: 10, outside: true, music: 'arrival', title: 'PRESENTS DELIVERED', sub: '',
      enter() { roar = false; },
      frame(tm, p, dt, want) {
        const up = smooth((tm - 2.5) / 7) * 34, spin = smooth((tm - 3.5) / 4);
        G.Turret.hover(tm < 1.6 ? 0.02 : Math.max(0.35, up), spin, total);
        G.Turret.seatSanta();
        const car = G.Turret.car.position;
        const a = 2.2 + tm * 0.2, r = 8.5 + smooth(p) * 3;
        want.pos.set(car.x + Math.cos(a) * r, car.y + 1.2 + p * 3, car.z + Math.sin(a) * r);
        want.look.set(car.x, car.y + 0.9, car.z); want.roll = 0; want.fov = 60;
        handheld(want, 0.03);
        if (tm > 1.6) {
          if (!roar) { roar = true; Snd.play('explosion', 0.5); FX.shake(0.5); }
          for (const w of G.Turret.car.userData.wheels) { const q = w.wheel.getWorldPosition(V()); q.y -= 0.9; FX.puff(q, 0xff8a20, rand(1, 2.2), 0.25); if (Math.random() < 0.5) FX.puff(q.setY(q.y - 1.2), 0x505868, 2.5, 0.6); }
          if (up < 8) FX.burst(V(car.x + rand(-3, 3), Track.at(k.city).pos.y + 0.3, car.z + rand(-3, 3)), 0xdfeaff, 3, 8, 0.2);
        }
      } }], done);
  }

  // coming down out of the sky onto your own base
  function landing(done) {
    const k = Track.marks;
    play([{ time: 10, outside: true, music: 'arrival', title: 'HOME', sub: '',
      frame(tm, p, dt, want) {
        const down = (1 - smooth(tm / 8)) * 34;
        const d = k.park - (1 - smooth(tm / 8)) * 60;
        G.Turret.drive(d, 0, total);
        G.Turret.hover(down < 0.05 ? 0 : down, 0, total);
        G.Turret.seatSanta();
        const car = G.Turret.car.position, a = 0.9 + tm * 0.12, r = 17 - smooth(p) * 6;
        want.pos.set(car.x + Math.cos(a) * r, car.y + 7 - smooth(p) * 3.5, car.z + Math.sin(a) * r);
        want.look.set(car.x, car.y + 1.5, car.z); want.roll = 0; want.fov = 58;
        handheld(want, 0.03);
        if (down > 0.3) for (const w of G.Turret.car.userData.wheels) { const q = w.wheel.getWorldPosition(V()); q.y -= 0.9; FX.puff(q, 0xff8a20, rand(1, 2), 0.2); }
        if (tm > 8.2 && Math.random() < 0.3) { const at = car.clone().add(V(rand(-14, 14), rand(8, 16), rand(-14, 14))); const c = [0xff3060, 0xffd030, 0x40ff90][Math.floor(rand(0, 3))]; FX.puff(at, c, 7, 0.5); FX.burst(at, c, 20, 9, 0.25); Snd.play('fireworks'); }
      } }], done);
  }

  // pulling out with the sledge loaded
  function depart(name, from, done) {
    const k = Track.marks;
    play([{ time: 10, outside: true, music: 'arrival', title: 'NEXT STOP: ' + name.toUpperCase(), sub: '',
      frame(tm, p, dt, want) {
        const d = from - 90 + smooth(p * 0.9) * 90;
        G.Turret.drive(d, 14, total); G.Turret.seatSanta();
        const car = G.Turret.car.position, h = Track.at(d).h;
        const a = h + 0.6 + p * 2.4, r = 10;
        want.pos.set(car.x + Math.sin(a) * r, car.y + 3.2 + p * 2, car.z + Math.cos(a) * r);
        want.look.set(car.x, car.y + 1.4, car.z); want.roll = 0; want.fov = 62;
        handheld(want, 0.04);
      } }], done);
  }

  // multiplayer: your assistant reports for duty
  function reinforce(done) {
    G.Base.gather();
    const look = V(-7.5, 1.6, 9.5);
    play([{ time: 8.5, outside: false, jeep: true, music: 'arrival', title: 'REINFORCEMENTS', sub: '',
      frame(tm, p, dt, want) {
        G.Base.reinforce(tm, dt);
        const close = smooth((tm - 2.2) / 2);
        want.pos.set(-1.5 - close * 4.5 + Math.sin(tm * 0.25), 6.5 - close * 3.4, 24 - close * 4.5);
        want.look.copy(look).add(V(-close * 1.3, close * 0.2, close * 1.2));
        want.roll = 0; want.fov = 50;
        handheld(want, 0.03);
      } }], done);
  }

  return { play, update, draw, stop, reinforce, opening, arriveBase, arriveCity, takeoff, landing, depart, get active() { return active; } };
})();
