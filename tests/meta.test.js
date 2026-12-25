import test from 'node:test';
import assert from 'node:assert/strict';
import { createSeededRng, getBlueprintCost, BLUEPRINTS } from '../src/config/meta.js';
import { generateWave, resetBlockIdCounter } from '../src/systems/WaveSystem.js';
import { rollUpgradeChoices } from '../src/config/upgrades.js';

test('createSeededRng produces deterministic sequences for the same seed', () => {
  const rngA = createSeededRng('orbital-forge-2026-12-26');
  const rngB = createSeededRng('orbital-forge-2026-12-26');

  for (let i = 0; i < 10; i++) {
    assert.equal(rngA(), rngB());
  }
});

test('Daily wave generation is identical with identical seed', () => {
  resetBlockIdCounter();
  const w1 = generateWave(3, [], createSeededRng('orbital-forge-2026-12-26'));
  resetBlockIdCounter();
  const w2 = generateWave(3, [], createSeededRng('orbital-forge-2026-12-26'));

  assert.equal(w1.length, w2.length);
  for (let i = 0; i < w1.length; i++) {
    assert.equal(w1[i].lane, w2[i].lane);
    assert.equal(w1[i].type, w2[i].type);
    assert.equal(w1[i].hp, w2[i].hp);
  }
});

test('rollUpgradeChoices respects maxStacks and determinism', () => {
  const mods = { stacks: { extra_orbs: 8 } };
  const picksA = rollUpgradeChoices(mods, 3, createSeededRng('seed-1'));
  const picksB = rollUpgradeChoices(mods, 3, createSeededRng('seed-1'));

  assert.equal(picksA.length, 3);
  assert.ok(!picksA.some((p) => p.id === 'extra_orbs'));
  assert.deepEqual(picksA.map((p) => p.id), picksB.map((p) => p.id));
});

test('getBlueprintCost scales cleanly', () => {
  const bp = BLUEPRINTS[0];
  assert.equal(getBlueprintCost(bp, 0), 15);
  assert.equal(getBlueprintCost(bp, 1), 30);
});
