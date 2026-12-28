export function getTodayKey() {
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, '0');
  const d = String(now.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function hashDateSeed(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function createSeededRng(seedStr) {
  let a = hashDateSeed(seedStr) || 1;
  return function rng() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const BLUEPRINTS = [
  {
    id: 'reactor_dmg',
    name: 'REACTOR OUTPUT',
    desc: '+12% Base Orb Damage per rank',
    maxRank: 5,
    baseCost: 15,
    costStep: 15
  },
  {
    id: 'extra_cap',
    name: 'AUXILIARY CAPACITOR',
    desc: '+1 Starting Orb per volley per rank',
    maxRank: 3,
    baseCost: 25,
    costStep: 30
  },
  {
    id: 'aegis_plate',
    name: 'AEGIS PLATING',
    desc: '+1 Starting Core Shield per rank',
    maxRank: 2,
    baseCost: 40,
    costStep: 50
  },
  {
    id: 'shard_harvest',
    name: 'SHARD HARVESTER',
    desc: '+15% Star Shards & XP gained per rank',
    maxRank: 4,
    baseCost: 20,
    costStep: 20
  },
  {
    id: 'crit_matrix',
    name: 'CRIT MATRIX',
    desc: '+5% Starting Critical Hit chance per rank',
    maxRank: 4,
    baseCost: 20,
    costStep: 20
  }
];

export function getBlueprintCost(bp, currentRank) {
  return bp.baseCost + currentRank * bp.costStep;
}

export const ORB_SKINS = [
  { id: 'cyan', name: 'CYAN CORE', color: 0x00f0ff, hex: '#00f0ff', cost: 0, unlockText: 'Starter' },
  { id: 'solar', name: 'SOLAR FLARE', color: 0xffb703, hex: '#ffb703', cost: 30, unlockText: '30 ♦' },
  { id: 'void', name: 'VOID NOVA', color: 0x9b5de5, hex: '#9b5de5', cost: 60, unlockText: '60 ♦' },
  { id: 'crimson', name: 'CRIMSON PULSE', color: 0xff2a85, hex: '#ff2a85', cost: 90, unlockText: '90 ♦' },
  { id: 'emerald', name: 'EMERALD PRISM', color: 0x00f5a0, hex: '#00f5a0', cost: -1, unlockText: 'Reach Wave 15' }
];

export const ACHIEVEMENTS = [
  { id: 'first_blood', name: 'FIRST SHATTER', desc: 'Destroy 10 monoliths total.', reward: 10 },
  { id: 'boss_slayer', name: 'TITAN BREAKER', desc: 'Defeat a Wave-5 Boss Titan.', reward: 20 },
  { id: 'wave_10', name: 'ORBITAL VETERAN', desc: 'Reach Wave 10 in any run.', reward: 25 },
  { id: 'wave_15', name: 'PRISM ASCENDANT', desc: 'Reach Wave 15 (Unlocks Emerald Skin).', reward: 35 },
  { id: 'volley_14', name: 'BULLET STORM', desc: 'Reach 14+ Orbs in a single volley.', reward: 25 },
  { id: 'score_5k', name: 'FORGE MASTER', desc: 'Score 5,000+ points in one run.', reward: 30 }
];
