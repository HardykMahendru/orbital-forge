import { ARENA } from '../config/constants.js';
import { BALANCE } from '../config/balance.js';

let nextBlockId = 1;

export function resetBlockIdCounter() {
  nextBlockId = 1;
}

export function createBlock(laneIndex, radialDist, type, baseHp) {
  const angle = (laneIndex / ARENA.SIDES) * Math.PI * 2;
  const isBoss = type === 'BOSS';

  return {
    id: nextBlockId++,
    lane: laneIndex,
    angle,
    dist: radialDist,
    x: Math.cos(angle) * radialDist,
    y: Math.sin(angle) * radialDist,
    halfW: isBoss ? 26 : 19,
    halfH: isBoss ? 44 : 27,
    type,
    hp: baseHp,
    maxHp: baseHp,
    chilled: false,
    flashTimer: 0
  };
}

export function generateWave(waveNum, existingBlocks, rng = Math.random) {
  const spawned = [];
  const baseHp = waveNum === 1
    ? BALANCE.WAVE1_HP
    : Math.round(BALANCE.HP_BASE + waveNum * BALANCE.HP_LINEAR + Math.pow(waveNum, BALANCE.HP_POWER_EXP) * BALANCE.HP_POWER_COEFF);
  const isBossWave = waveNum % 5 === 0;

  const freeLanes = [];
  for (let i = 0; i < ARENA.SIDES; i++) {
    const occupied = existingBlocks.some(
      (b) => b.hp > 0 && b.lane === i && b.dist > ARENA.SPAWN_RADIUS - (b.type === 'BOSS' ? 76 : 36)
    );
    if (!occupied) freeLanes.push(i);
  }

  for (let i = freeLanes.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [freeLanes[i], freeLanes[j]] = [freeLanes[j], freeLanes[i]];
  }

  if (isBossWave && freeLanes.length > 0) {
    let bestIdx = 0;
    let bestMaxDist = Infinity;
    for (let idx = 0; idx < freeLanes.length; idx++) {
      const lane = freeLanes[idx];
      let maxDistInLane = 0;
      for (const b of existingBlocks) {
        if (b.hp > 0 && b.lane === lane && b.dist > maxDistInLane) {
          maxDistInLane = b.dist;
        }
      }
      if (maxDistInLane < bestMaxDist) {
        bestMaxDist = maxDistInLane;
        bestIdx = idx;
      }
    }
    const bossLane = freeLanes.splice(bestIdx, 1)[0];
    const bossHp = Math.max(BALANCE.BOSS_MIN_HP || 340, Math.round(baseHp * BALANCE.BOSS_HP_MULT));
    spawned.push(createBlock(bossLane, ARENA.SPAWN_RADIUS - 10, 'BOSS', bossHp));
  }

  const spawnCount = Math.min(
    freeLanes.length,
    isBossWave ? BALANCE.BOSS_WAVE_ADD_COUNT : Math.min(BALANCE.MAX_REGULAR_SPAWN, 3 + Math.floor(waveNum / 3))
  );

  for (let i = 0; i < spawnCount; i++) {
    const lane = freeLanes[i];
    const roll = rng();
    let type = 'STANDARD';
    let hpMult = 1;

    if (waveNum >= BALANCE.REPAIR_UNLOCK_WAVE && roll < 0.16) {
      type = 'REPAIR';
      hpMult = BALANCE.REPAIR_HP_MULT;
    } else if (waveNum >= BALANCE.SPLITTER_UNLOCK_WAVE && roll < 0.34) {
      type = 'SPLITTER';
      hpMult = BALANCE.SPLITTER_HP_MULT;
    } else if (waveNum >= BALANCE.ARMORED_UNLOCK_WAVE && roll < 0.56) {
      type = 'ARMORED';
      hpMult = BALANCE.ARMORED_HP_MULT;
    }

    const hp = Math.max(10, Math.round(baseHp * hpMult));
    spawned.push(createBlock(lane, ARENA.SPAWN_RADIUS, type, hp));
  }

  return spawned;
}
