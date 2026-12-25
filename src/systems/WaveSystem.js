import { ARENA } from '../config/constants.js';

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

export function generateWave(waveNum, existingBlocks) {
  const spawned = [];
  const baseHp = Math.round(18 + waveNum * 11 + Math.pow(waveNum, 1.35) * 3.5);
  const isBossWave = waveNum % 5 === 0;

  // Find outer lanes that aren't currently blocked right at the spawn rim
  const freeLanes = [];
  for (let i = 0; i < ARENA.SIDES; i++) {
    const occupied = existingBlocks.some(
      (b) => b.hp > 0 && b.lane === i && b.dist > ARENA.SPAWN_RADIUS - 36
    );
    if (!occupied) freeLanes.push(i);
  }

  // Shuffle free lanes
  for (let i = freeLanes.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [freeLanes[i], freeLanes[j]] = [freeLanes[j], freeLanes[i]];
  }

  if (isBossWave && freeLanes.length > 0) {
    const bossLane = freeLanes.shift();
    const bossHp = Math.round(baseHp * 4.2);
    spawned.push(createBlock(bossLane, ARENA.SPAWN_RADIUS - 10, 'BOSS', bossHp));
  }

  const spawnCount = Math.min(
    freeLanes.length,
    isBossWave ? 3 : Math.min(7, 3 + Math.floor(waveNum / 3))
  );

  for (let i = 0; i < spawnCount; i++) {
    const lane = freeLanes[i];
    const roll = Math.random();
    let type = 'STANDARD';
    let hpMult = 1;

    if (waveNum >= 6 && roll < 0.16) {
      type = 'REPAIR';
      hpMult = 0.9;
    } else if (waveNum >= 4 && roll < 0.34) {
      type = 'SPLITTER';
      hpMult = 0.85;
    } else if (waveNum >= 3 && roll < 0.56) {
      type = 'ARMORED';
      hpMult = 1.25;
    }

    const hp = Math.max(10, Math.round(baseHp * hpMult));
    spawned.push(createBlock(lane, ARENA.SPAWN_RADIUS, type, hp));
  }

  return spawned;
}
