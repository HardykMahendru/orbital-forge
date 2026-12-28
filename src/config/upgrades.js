export const UPGRADES = [
  {
    id: 'extra_orbs',
    name: 'TWIN FORGE',
    tag: 'VOLLEY',
    color: '#00f0ff',
    desc: '+2 balls added to every shot.',
    maxStacks: 8,
    apply: (mods) => { mods.orbCount += 2; }
  },
  {
    id: 'kinetic_core',
    name: 'KINETIC CORE',
    tag: 'POWER',
    color: '#ffb703',
    desc: '+35% base Orb impact damage.',
    maxStacks: 8,
    apply: (mods) => { mods.damageMult += 0.35; }
  },
  {
    id: 'arc_lightning',
    name: 'ARC LIGHTNING',
    tag: 'TECH',
    color: '#38bdf8',
    desc: 'Impacts zap up to 2 nearby blocks (+1 target/stack).',
    maxStacks: 4,
    apply: (mods) => { mods.lightningChains += 1; }
  },
  {
    id: 'plasma_split',
    name: 'PLASMA SPLITTER',
    tag: 'CHAOS',
    color: '#ff2a85',
    desc: 'Every 4th block hit spawns a mini-orb (faster per stack).',
    maxStacks: 3,
    apply: (mods) => { mods.splitTrigger = Math.max(2, (mods.splitTrigger || 5) - 1); }
  },
  {
    id: 'piercing_lance',
    name: 'PIERCING LANCE',
    tag: 'TECH',
    color: '#00f5a0',
    desc: 'More balls per shot pierce straight through blocks.',
    maxStacks: 4,
    apply: (mods) => { mods.pierceLevel += 1; }
  },
  {
    id: 'cryo_nova',
    name: 'CRYO PULSE',
    tag: 'CONTROL',
    color: '#7dd3fc',
    desc: 'Hits chill blocks, slowing their inward advance by 50%.',
    maxStacks: 2,
    apply: (mods) => { mods.cryoPower += 0.5; }
  },
  {
    id: 'overcharge_crit',
    name: 'OVERCHARGE CRIT',
    tag: 'POWER',
    color: '#ff6b35',
    desc: '+22% Critical Hit chance for 2.0x damage.',
    maxStacks: 4,
    apply: (mods) => { mods.critChance = Math.min(0.88, mods.critChance + 0.22); }
  },
  {
    id: 'ricochet_ramp',
    name: 'RICOCHET RAMP',
    tag: 'SKILL',
    color: '#9b5de5',
    desc: '+20% damage per wall bounce (caps at +100%).',
    maxStacks: 3,
    apply: (mods) => { mods.bounceBonus += 0.20; }
  },
  {
    id: 'magnet_harvester',
    name: 'XP HARVESTER',
    tag: 'UTILITY',
    color: '#00f5a0',
    desc: '+30% XP gained from shattered blocks.',
    maxStacks: 4,
    apply: (mods) => { mods.xpMult += 0.30; }
  },
  {
    id: 'core_shield',
    name: 'AEGIS BARRIER',
    tag: 'DEFENSE',
    color: '#ffb703',
    desc: '+1 Core Shield charge & repair shockwave readiness.',
    maxStacks: 5,
    apply: (mods, game) => { game.addShield(1); }
  }
];

  ,{
    id: 'prism_bounce',
    name: 'PRISM SPLIT',
    tag: 'CHAOS',
    color: '#f472b6',
    desc: 'Every 3rd wall bounce splits each ball into a twin charged ball!',
    maxStacks: 2,
    apply: (mods) => { mods.prismSplit = (mods.prismSplit || 0) + 1; }
  }
];

export function rollUpgradeChoices(mods, count = 3, rng = Math.random) {
  const available = UPGRADES.filter((u) => (mods.stacks[u.id] || 0) < u.maxStacks);
  const pool = [...available];
  const picks = [];

  while (picks.length < count && pool.length > 0) {
    const idx = Math.floor(rng() * pool.length);
    picks.push(pool.splice(idx, 1)[0]);
  }
  return picks;
}
