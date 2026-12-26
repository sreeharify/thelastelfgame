// Quests: play, finish them, and keep the reward for good.
G.Quests = (() => {
  const C = G.CONFIG;
  const BASE = { maxHp: C.maxHp, gunDamage: C.gunDamage, heroDamage: C.heroDamage, bombStart: C.bombStart, bombCap: C.bombCap, killsPerBomb: C.killsPerBomb };
  const LIST = [
    { id: 'first',  name: 'First Delivery', text: 'Deliver 1 country',        stat: 'levels',  goal: 1,   gift: '+1 bomb at the start',   give: b => b.start++ },
    { id: 'sweep',  name: 'Snow Sweeper',   text: 'Defeat 300 elves',         stat: 'kills',   goal: 300, gift: 'Gun damage +10%',        give: b => b.damage += 0.1 },
    { id: 'bombs',  name: 'Bomb Squad',     text: 'Throw 20 bombs',           stat: 'bombs',   goal: 20,  gift: 'Carry 1 more bomb',      give: b => b.cap++ },
    { id: 'build',  name: 'Master Builder', text: 'Build or upgrade 8 times', stat: 'builds',  goal: 8,   gift: '80 coins for your base', coins: 80 },
    { id: 'wreck',  name: 'Road Wrecker',   text: 'Wreck 12 raider jeeps',    stat: 'jeeps',   goal: 12,  gift: '+15 health',             give: b => b.hp += 15 },
    { id: 'sky',    name: 'Sky Sweeper',    text: 'Shoot down 15 UFOs',       stat: 'ufos',    goal: 15,  gift: 'Bombs cook 20% faster',  give: b => b.cook += 0.2 },
    { id: 'demon',  name: 'Demon Slayer',   text: 'Defeat Grimdall 3 times',  stat: 'boss',    goal: 3,   gift: 'GOLDEN GUN',             give: b => { b.gold = true; b.damage += 0.1; } },
    { id: 'half',   name: 'Half The World', text: 'Deliver 5 countries',      stat: 'levels',  goal: 5,   gift: 'Gun damage +15%',        give: b => b.damage += 0.15 },
    { id: 'flaw',   name: 'Flawless',       text: 'Get 3 stars on 3 countries', stat: 'perfect', goal: 3, gift: '120 coins for your base', coins: 120 },
    { id: 'stars',  name: 'Star Collector', text: 'Collect 24 stars',         stat: 'stars',   goal: 24,  gift: '+25 health',             give: b => b.hp += 25 },
    { id: 'legend', name: "Santa's Legend", text: 'Deliver all 10 countries', stat: 'levels',  goal: 10,  gift: 'RAINBOW BULLETS',        give: b => b.rainbow = true }
  ];
  let stats = {}, fresh = [], saveT = 0;
  const bonus = {};
  const read = () => { try { stats = JSON.parse(localStorage.getItem('sb_quests')) || {}; } catch (e) { stats = {}; } };
  const write = () => { try { localStorage.setItem('sb_quests', JSON.stringify(stats)); } catch (e) {} };
  const have = q => stats[q.stat] || 0;
  const done = q => have(q) >= q.goal;

  // turn finished quests into real changes
  function apply() {
    const b = { start: 0, cap: 0, hp: 0, damage: 0, cook: 0, gold: false, rainbow: false };
    LIST.filter(done).forEach(q => q.give && q.give(b));
    Object.assign(bonus, b);
    C.maxHp = BASE.maxHp + b.hp;
    C.gunDamage = BASE.gunDamage * (1 + b.damage); C.heroDamage = BASE.heroDamage * (1 + b.damage);
    C.bombStart = BASE.bombStart + b.start; C.bombCap = BASE.bombCap + b.cap;
    C.killsPerBomb = Math.round(BASE.killsPerBomb / (1 + b.cook));
    if (G.Turret) G.Turret.gun.userData.gold.visible = b.gold;
  }
  function check(before) {
    LIST.forEach((q, i) => {
      if (before[i] || !done(q)) return;
      fresh.push(q);
      if (q.coins) G.Base.addCoins(q.coins);
      apply(); write();
      G.UI.toast('🏆 QUEST DONE: ' + q.name + ' · ' + q.gift, 4200);
      G.Audio.play('wave_clear');
    });
  }
  function add(stat, n = 1) {
    const before = LIST.map(done);
    stats[stat] = (stats[stat] || 0) + n;
    check(before);
    if (performance.now() - saveT > 1500) { saveT = performance.now(); write(); }
  }
  function best(stat, value) {
    const before = LIST.map(done);
    stats[stat] = Math.max(stats[stat] || 0, value);
    check(before); write();
  }
  const reload = () => { read(); fresh = []; apply(); };
  // quests finished since the last time this was asked
  const news = () => { const out = fresh; fresh = []; return out; };
  const count = () => LIST.filter(done).length;
  function html() {
    return '<div class="quests">' + LIST.map(q => {
      const n = Math.min(q.goal, have(q));
      return `<div class="quest${done(q) ? ' done' : ''}"><b>${done(q) ? '✓ ' : ''}${q.name}</b><small>${q.text}</small>` +
        `<div class="prog"><i style="width:${n / q.goal * 100}%"></i></div><em>${n}/${q.goal} · 🎁 ${q.gift}</em></div>`;
    }).join('') + '</div>';
  }
  read(); apply();
  return { add, best, apply, reload, news, count, html, bonus, save: write, total: LIST.length };
})();
