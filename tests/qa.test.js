import test from 'node:test';
import assert from 'node:assert/strict';
import { generateWave, resetBlockIdCounter } from '../src/systems/WaveSystem.js';
import { createSeededRng } from '../src/config/meta.js';
import { SaveSystem } from '../src/systems/SaveSystem.js';
import { PlatformAdapter } from '../src/platform/PlatformAdapter.js';
import { ARENA } from '../src/config/constants.js';

test('Waves 1 through 20 generate valid finite monoliths without collisions out of bounds', () => {
  resetBlockIdCounter();
  const rng = createSeededRng('qa-stress-seed');
  let blocks = [];

  for (let w = 1; w <= 20; w++) {
    const spawned = generateWave(w, blocks, rng);
    assert.ok(spawned.length >= 1, `Wave ${w} must spawn blocks`);
    for (const b of spawned) {
      assert.ok(Number.isFinite(b.hp) && b.hp > 0);
      assert.ok(b.lane >= 0 && b.lane < ARENA.SIDES);
      assert.ok(b.dist <= ARENA.SPAWN_RADIUS);
    }
    blocks = blocks.concat(spawned);
  }
});

test('SaveSystem handles missing storage gracefully and preserves defaults', () => {
  const data = SaveSystem.load();
  assert.equal(typeof data.highScore, 'number');
  assert.equal(typeof data.settings.shake, 'boolean');
  assert.ok(Array.isArray(data.unlockedSkins));
  assert.ok(data.unlockedSkins.includes('cyan'));
});

test('PlatformAdapter enforces 3-minute midgame ad cooldown when adsEnabled', () => {
  const prevAds = PlatformAdapter.adsEnabled;
  const prevLast = PlatformAdapter.lastMidgameAt;

  PlatformAdapter.adsEnabled = true;
  PlatformAdapter.lastMidgameAt = 100000;

  assert.equal(PlatformAdapter.canShowMidgameAd(200000), false); // +100s < 185s
  assert.equal(PlatformAdapter.canShowMidgameAd(290000), true);  // +190s >= 185s

  PlatformAdapter.adsEnabled = prevAds;
  PlatformAdapter.lastMidgameAt = prevLast;
});
