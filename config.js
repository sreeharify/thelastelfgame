// All tuning lives here.
window.G = {};
G.BUILD = 17;
G.CONFIG = {
  maxHp: 100,            // shown as 10 hearts (yours and Santa's)
  hitDamage: 0.6,        // damage from one small enemy or bullet
  hitGap: 0.1,           // you can only be hurt this often (seconds)
  regen: 1.5,            // hp healed per second...
  regenDelay: 7,         // ...but only after this long without being hit
  santaWeak: 1.3,        // Santa takes this much more from every hit

  rushSpeed: 13,
  chaseSpeed: 16,

  // the swarm (lower these if your computer stutters)
  swarmCity: 380,
  swarmBase: 160,

  // turret machine gun: very fast, each bullet weak, every bullet is a small explosion
  fireRate: 28,
  gunDamage: 3.6,
  damageSpread: 0.2,     // each shot varies by +/- this share
  splashRadius: 2.6,
  splashShare: 0.7,      // part of the damage that neighbours receive
  aimAssist: 0.065,       // how close (share of the screen) your aim must be before the gun locks on

  // your gun in the base
  heroRate: 13,
  heroDamage: 2.6,
  heroSplash: 2.0,

  bombStart: 3,
  bombCap: 6,            // most bombs you can carry
  killsPerBomb: 17,
  bombSeconds: 5.3,      // seconds for one bomb to cook

  playerSpeed: 11,
  startCoins: 20,
  cannonCost: l => 10 + 6 * l,   // price of the next level (never stops)
  mortarCost: l => 40 + 30 * l + 8 * l * l,

  faceSensitivityX: 2.5,
  faceSensitivityY: 3.3,
  aimStiffness: 6,       // higher = the turret follows your head faster
    citySpeed: 0.6         // slows the swarm at the city gate
};

// How hard a level is, as multiples of level 1. Levels 2-9 climb gently: they are meant to be won
// by a busy player. The last one climbs far past them and is meant to be hopeless.
G.scale = level => {
  const k = level > 8 ? 6.2 : Math.max(0, level - 1);      // Mongolia is eased: its saucers are hard enough
  if (level >= 10) return { hp: 11.5, damage: 14, count: 6, speed: 1.9, gap: 0.52, regen: 0 };
  return {                              // the same small step every level
    hp: 1 + 0.06 * k,                // enemy health
    damage: 1.05 + 0.03 * k,        // what each hit takes from you
    count: 1 + 0.028 * k,           // how many come
    speed: 1 + 0.015 * k,
    gap: 1 - 0.012 * k,             // how soon you can be hurt again
    regen: Math.max(0.6, 0.9 - 0.035 * k)
  };
};

// Grimdall's defences. The first two countries have none of the clever ones.
G.bossSkill = level => ({
  stun: Math.max(1.8, 3.8 - level * 0.2),                 // seconds a headshot stops him
  guard: 3 + level * 0.8,                                 // then his head stays shielded this long
  dodge: level < 3 ? 0 : Math.min(0.75, (level - 2) * 0.1),   // chance to leap clear of a bomb
  agile: level < 3 ? 0 : Math.min(1, (level - 2) / 7),    // how wildly he weaves
  swing: level < 3 ? 7 : 12                               // what his axes take from you
});

// Weather that blinds you. `fog` is its thickness: 0.05 hides things past 30 m, 0.24 hides all but the last few metres.
// on / off are seconds; the later the level, the thicker and longer.
// Multiplayer has no last wave: each one is a fixed factor harder than the one before.
G.coopScale = wave => {
  const k = Math.max(0, wave - 1);
  return { hp: Math.pow(1.15, k), damage: Math.pow(1.13, k), count: Math.pow(1.17, k), speed: Math.min(1.9, Math.pow(1.045, k)),
    gap: Math.max(0.18, Math.pow(0.94, k)), regen: Math.pow(0.85, k) };
};
G.STORMS = {
  namerica: { name: 'BLIZZARD!',          color: 0xc4d4ec, fog: 0.058, on: 20, off: 9,  wind: 1 },
  easia:    { name: 'PETAL GALE',         color: 0x8a5a7a, fog: 0.042, on: 12, off: 16, wind: 0.7 },
  samerica: { name: 'JUNGLE MIST',        color: 0x8fb4a0, fog: 0.07,  on: 16, off: 13, wind: 0.2 },
  africa:   { name: 'DUST STORM',         color: 0x9a6a3a, fog: 0.085, on: 18, off: 12, wind: 1 },
  sasia:    { name: 'CLOUDBURST BLACKOUT', color: 0x050912, fog: 0.105, on: 19, off: 10, wind: 0.8 },
  casia:    { name: 'MEGA SANDSTORM',     color: 0xa88a5c, fog: 0.13,  on: 13, off: 14,  wind: 1.4 },
  oceania:  { name: 'THE LAST STORM',     color: 0xdfe6f4, fog: 0.25,  on: 28, off: 6,  wind: 1.8 }
};

// hp, speed (m/s), size, spark colour, points
// elf = evil elf, runner = gingerbread, snowman = evil snowman, brute = golem, grimdall = the demon boss
G.ENEMIES = {
  elf:     { hp:16,  speed:2.4, scale:1.0,  body:0x8ee05a, points:50,   cap:450 },
  runner:  { hp:13,  speed:3.5, scale:0.85, body:0xd8893c, points:75,   cap:220 },
  brute:   { hp:110, speed:1.6, scale:1.7,  body:0xff8a30, points:250,  cap:50 },
  snowman: { hp:34,  speed:2.0, scale:1.15, body:0xf2f7ff, points:120,  cap:140 },
  grimdall:{ hp:900, speed:1.9, scale:2.8,  body:0xc01810, points:3000, cap:2 }
};

// The levels unlock one at a time, in this order.
// Later levels are tougher. Cover pictures: put <cover>.png in the game folder.
G.REGIONS = [
  { id:'europe',   name:'Switzerland',        cover:'switzerland',       theme:'snow',     feature:null,        blurb:'Frozen alps. Snowmen and golems.', bombBoost:1.3, mix:{ brute:1.5, snowman:2.2, runner:0.6 }, coins:1 },
  { id:'mideast',  name:'Saudi Arabia',   cover:'saudiarabia',   theme:'desert',   feature:null,        blurb:'Desert night. Fast raiders, double coins.', mix:{ snowman:0.3, runner:2.4 }, coins:2 },
  { id:'namerica', name:'USA', cover:'usa', theme:'metro',    feature:'blizzard',  blurb:'BLIZZARD: long whiteouts hide the enemy.' },
  { id:'slavic',   name:'Russia',  cover:'russia',  theme:'slavic',   feature:'armor',     blurb:'ICE ARMOUR: golems and snowmen need bombs.', mix:{ brute:2.5, snowman:2 } },
  { id:'easia',    name:'Japan',     cover:'japan',     theme:'blossom',  feature:'lanterns',  blurb:'FIRE LANTERNS: shoot them to blow up crowds.', mix:{ runner:2 } },
  { id:'samerica', name:'Brazil', cover:'brazil', theme:'jungle',   feature:'pinata',    blurb:'PINATAS: burst them for bombs and health.', mix:{ runner:1.6, brute:1.4 } },
  { id:'africa',   name:'Kenya',        cover:'kenya',       theme:'savanna',  feature:'stampede',  blurb:'STAMPEDE: runners charge in packs.', mix:{ runner:2.5, brute:1.3 } },
  { id:'sasia',    name:'India',    cover:'india',    theme:'monsoon',  feature:'lightning', blurb:'MONSOON: lightning strikes your enemies.', mix:{ brute:1.8, snowman:0.5, runner:2 } },
  { id:'casia',    name:'Mongolia',  cover:'mongolia',  theme:'steppe',   feature:'ufos',      blurb:'INVASION: UFOs join every fight.', mix:{ brute:2, runner:1.5 } },
  { id:'oceania',  name:'Australia',       cover:'australia',      theme:'beach',    feature:'twins',     blurb:'SUMMER CHRISTMAS: Grimdall brings his twin.', mix:{ brute:2, snowman:1.5, runner:2 } }
];

G.THEMES = {
  snow: {
    fog:0x16294a, skyTop:0x02040f, skyLow:0x16294c, aurora:1, ground:0xc9d8ee, shade:0x7f9ac4, rock:0x56688c,
    road:0x4d5a75, stripe:0x8fa3c8, edge:0xc4161c, mountain:0x26395c, cap:0xc4d8f5, hemiSky:0x9ec7ff, hemiGround:0x3a4a70,
    day:{ skyTop:0x2f6fc8, skyLow:0xc4e4ff, fog:0x9fbcdf },
    moon:0xcfe0ff, flake:0xffffff, wind:0, trees:'pine', houses:'cabin', city:'Aurora City', snowy:true, landmark:'bigtree'
  },
  desert: {
    fog:0x4a2f3e, skyTop:0x0b0a26, skyLow:0x8a4a3c, aurora:0, ground:0xd9a866, shade:0xa8763f, rock:0x8a5a3c,
    road:0x6e5138, stripe:0xc99a62, edge:0x1f8a8a, mountain:0x5a3428, cap:0xc98a58, hemiSky:0xffcfa0, hemiGround:0x5a3a30,
    day:{ skyTop:0x3f86d0, skyLow:0xffdcae, fog:0xd8ac84 },
    moon:0xffe0b8, flake:0xe8b878, wind:9, trees:'palm', houses:'dome', city:'Oasis City', landmark:'camel', wall:[0xd9b07a, 0xc29462], roof:0x1f8a8a
  },
  metro: {
    fog:0x2a3550, skyTop:0x05081a, skyLow:0x2a3a60, aurora:0.5, ground:0xd5dfee, shade:0x93a6c4, rock:0x606c84,
    road:0x3c414d, stripe:0xf2c230, edge:0x1f4fb0, mountain:0x33415f, cap:0xdfeaff, hemiSky:0xaecbff, hemiGround:0x3a4258,
    day:{ skyTop:0x3a78c8, skyLow:0xcfe4ff, fog:0xa8bcd8 },
    moon:0xd8e4ff, flake:0xffffff, wind:5, trees:'pine', houses:'tower', city:'Liberty City', landmark:'watertower', snowy:true, wall:[0x9a4a3a, 0x7a382c], roof:0x1f4fb0
  },
  slavic: {
    fog:0x2b2350, skyTop:0x0a0620, skyLow:0x40306a, aurora:1, ground:0xdde4f6, shade:0x9aa4d0, rock:0x6a6a98,
    road:0x514a6a, stripe:0xcfc4ee, edge:0xb02a4a, mountain:0x38305c, cap:0xe4dcff, hemiSky:0xc0b4ff, hemiGround:0x3c3460,
    day:{ skyTop:0x5868c0, skyLow:0xe0d4ff, fog:0xb4acd8 },
    moon:0xe0d8ff, flake:0xffffff, wind:2, trees:'birch', houses:'onion', city:'Snow Kremlin', landmark:'matryoshka', snowy:true, wall:[0xc04040, 0x9a3030], roof:0xffc93c
  },
  blossom: {
    fog:0x3a2444, skyTop:0x0e0a28, skyLow:0x70386a, aurora:0, ground:0xc8d8b0, shade:0x8fae80, rock:0x6a6472,
    road:0x4a4652, stripe:0xf0e0e8, edge:0xd22a2a, mountain:0x3a3560, cap:0xf4e8f4, hemiSky:0xffc4e0, hemiGround:0x3a4a3a,
    day:{ skyTop:0x5a90d8, skyLow:0xffd8e8, fog:0xd4b4c8 },
    moon:0xffe4ee, flake:0xffa8cc, wind:3, trees:'sakura', houses:'pagoda', city:'Lantern City', landmark:'torii', wall:[0xc4282a, 0x8a1c1e], roof:0x2a2a34
  },
  jungle: {
    fog:0x143c34, skyTop:0x041418, skyLow:0x1c6a58, aurora:0, ground:0x4f9a4a, shade:0x2f6a34, rock:0x5a6a4a,
    road:0x7a5a3a, stripe:0xd8c48a, edge:0xf0a020, mountain:0x24503c, cap:0x7ac48a, hemiSky:0xa8ffd0, hemiGround:0x2a4a20,
    day:{ skyTop:0x3a9ad8, skyLow:0xd0fff0, fog:0x8cc8b0 },
    moon:0xd4ffe8, flake:0xc8ff90, wind:1, trees:'jungle', houses:'colour', city:'Carnival City', landmark:'stonehead', wall:[0x8a9a72, 0x6a7a58], roof:0x2f8a4a
  },
  savanna: {
    fog:0x5a3428, skyTop:0x140c24, skyLow:0xd0663a, aurora:0, ground:0x8c9a3c, shade:0x6a7628, rock:0x7a6448,
    road:0x9a4a2a, stripe:0xe8c878, edge:0x2f7a50, mountain:0x6a3a30, cap:0xe09a60, hemiSky:0xffc890, hemiGround:0x5a4420,
    day:{ skyTop:0x4a94d8, skyLow:0xffd89a, fog:0xe0b078 },
    moon:0xffd8a8, flake:0xffd080, wind:6, trees:'acacia', tufts:true, houses:'hut', city:'Sunset City', landmark:'giraffe', wall:[0xb4764a, 0x94582e], roof:0xd8b45a
  },
  monsoon: {
    fog:0x1c2c40, skyTop:0x070d1c, skyLow:0x33506a, aurora:0, ground:0x6a9a5a, shade:0x44704a, rock:0x5a6660,
    road:0x54505a, stripe:0xd0d8e0, edge:0xff8a20, mountain:0x2c4050, cap:0x8aa8b8, hemiSky:0x9ac8e8, hemiGround:0x34482c,
    day:{ skyTop:0x50789c, skyLow:0xa8c8d8, fog:0x7c98a8 },
    moon:0xc4dcf4, flake:0x90c0ff, wind:14, trees:'jungle', houses:'temple', city:'Marigold City', landmark:'elephant', rain:true, wall:[0xd87a40, 0xb05a2a], roof:0xffc93c
  },
  steppe: {
    fog:0x35304a, skyTop:0x070820, skyLow:0x5a4a70, aurora:0.7, ground:0xb8a878, shade:0x8a7c56, rock:0x6a605a,
    road:0x6a5c48, stripe:0xd8cca8, edge:0x2a8ac0, mountain:0x443c5c, cap:0xc8c0e0, hemiSky:0xc8c0ff, hemiGround:0x4a4430,
    day:{ skyTop:0x4a88d0, skyLow:0xe0d8f0, fog:0xb0a8c0 },
    moon:0xd8d8ff, flake:0xe8d8b0, wind:8, trees:'birch', houses:'yurt', city:'Eagle City', landmark:'eagle', wall:[0xd8d0bc, 0xb0a490], roof:0xc43a2a
  },
  beach: {
    fog:0x1c4a6a, skyTop:0x041030, skyLow:0x2a86b0, aurora:0.35, ground:0xf0dca0, shade:0xd0b470, rock:0xa89070,
    road:0x6a6a72, stripe:0xffffff, edge:0xff5a7a, mountain:0x2a5a78, cap:0x9ad0e0, hemiSky:0xc0f0ff, hemiGround:0x6a5a30,
    day:{ skyTop:0x2a90e8, skyLow:0xc8f4ff, fog:0x94d0e8 },
    moon:0xf0f8ff, flake:0xfff0c0, wind:2, trees:'palm', houses:'beach', city:'Harbour City', landmark:'lighthouse', wall:[0xfaf4e4, 0x4ab0c8], roof:0xff6a5a
  }
};
