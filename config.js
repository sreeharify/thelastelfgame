// All tuning lives here.
window.G = {};
G.CONFIG = {
  maxHp: 100,            // shown as 10 hearts (yours and Santa's)
  hitDamage: 1.2,        // damage from one small enemy or bullet
  hitGap: 0.35,          // you can only be hurt this often (seconds)
  regen: 0.8,            // hp healed per second

  rushSpeed: 16,
  chaseSpeed: 19,

  // the swarm (lower these if your computer stutters)
  swarmCity: 380,
  swarmBase: 160,

  // turret machine gun: very fast, each bullet weak, every bullet is a small explosion
  fireRate: 28,
  gunDamage: 3.6,
  damageSpread: 0.2,     // each shot varies by +/- this share
  splashRadius: 2.6,
  splashShare: 0.7,      // part of the damage that neighbours receive
  aimAssist: 0.15,

  // your gun in the base
  heroRate: 13,
  heroDamage: 2.6,
  heroSplash: 2.0,

  bombStart: 1,
  bombCap: 3,            // +1 for every region you finish
  bombCapMax: 8,
  killsPerBomb: 60,
  bombSeconds: 25,

  playerSpeed: 11,
  startCoins: 20,
  cannonCost: l => 10 + 6 * l,   // price of the next level (never stops)
  mortarCost: l => 18 + 10 * l,

  faceSensitivityX: 2.5,
  faceSensitivityY: 3.3,
  aimStiffness: 6,       // higher = the turret follows your head faster
  difficultyStep: 0.3    // added for every region you finish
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

// The world, in the order it unlocks: two regions first, then two more for each one you finish.
// Only regions with a theme have a map so far.
G.REGIONS = [
  { id:'europe',   name:'Europe',        at:[46,22], theme:'snow',   blurb:'Frozen alps. Snowmen and golems. Bombs refill faster.', bombBoost:1.4, mix:{ brute:2, snowman:2.2, runner:0.6 }, coins:1 },
  { id:'mideast',  name:'Middle East',   at:[60,45], theme:'desert', blurb:'Desert night. Fast gingerbread raiders. Double coins.',  bombBoost:1,   mix:{ brute:1, snowman:0.3, runner:2.4 }, coins:2 },
  { id:'namerica', name:'North America', at:[17,30] },
  { id:'slavic',   name:'Slavic Lands',  at:[64,14] },
  { id:'easia',    name:'East Asia',     at:[86,40] },
  { id:'samerica', name:'South America', at:[29,69] },
  { id:'africa',   name:'Africa',        at:[50,60] },
  { id:'sasia',    name:'South Asia',    at:[73,59] },
  { id:'casia',    name:'Central Asia',  at:[76,23] },
  { id:'oceania',  name:'Oceania',       at:[85,74] }
];

G.THEMES = {
  snow: {
    fog:0x16294a, skyTop:0x02040f, skyLow:0x16294c, aurora:1, ground:0xc9d8ee, shade:0x7f9ac4, rock:0x56688c,
    road:0x4d5a75, stripe:0x8fa3c8, edge:0xc4161c, mountain:0x26395c, cap:0xc4d8f5, hemiSky:0x9ec7ff, hemiGround:0x3a4a70,
    day:{ skyTop:0x2f6fc8, skyLow:0xc4e4ff, fog:0x9fbcdf },
    moon:0xcfe0ff, flake:0xffffff, wind:0, trees:'pine', houses:'cabin', city:'Aurora City'
  },
  desert: {
    fog:0x4a2f3e, skyTop:0x0b0a26, skyLow:0x8a4a3c, aurora:0, ground:0xd9a866, shade:0xa8763f, rock:0x8a5a3c,
    road:0x6e5138, stripe:0xc99a62, edge:0x1f8a8a, mountain:0x5a3428, cap:0xc98a58, hemiSky:0xffcfa0, hemiGround:0x5a3a30,
    day:{ skyTop:0x3f86d0, skyLow:0xffdcae, fog:0xd8ac84 },
    moon:0xffe0b8, flake:0xe8b878, wind:9, trees:'palm', houses:'dome', city:'Oasis City'
  }
};
