import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildArenaWalls,
  reflectVelocity,
  castRayToWalls,
  castRayToArena,
  collideCircleOBB,
  stepOrb
} from '../src/physics/OrbPhysics.js';
import { generateWave, createBlock, resetBlockIdCounter } from '../src/systems/WaveSystem.js';
import { ARENA, PHYSICS } from '../src/config/constants.js';

test('buildArenaWalls builds 12 inward-facing polygon walls', () => {
  const { vertices, walls } = buildArenaWalls(ARENA.SIDES, ARENA.OUTER_RADIUS);
  assert.equal(vertices.length, 12);
  assert.equal(walls.length, 12);

  for (const w of walls) {
    const midX = (w.ax + w.bx) * 0.5;
    const midY = (w.ay + w.by) * 0.5;
    assert.ok(w.nx * -midX + w.ny * -midY > 0);
    assert.ok(Math.abs(Math.hypot(w.nx, w.ny) - 1) < 1e-6);
  }
});

test('reflectVelocity preserves speed', () => {
  const r = reflectVelocity(500, -300, -1, 0);
  assert.equal(r.vx, -500);
  assert.equal(r.vy, -300);
});

test('castRayToWalls predicts angled bank shot inside dodecagon', () => {
  const { walls } = buildArenaWalls(ARENA.SIDES, ARENA.OUTER_RADIUS);
  const hit = castRayToWalls(0, 0, 0.4, -0.9165, walls, PHYSICS.ORB_RADIUS);
  assert.ok(hit !== null);
  assert.ok(hit.distance > 300 && hit.distance < ARENA.OUTER_RADIUS);
});

test('castRayToArena detects rotated monolith block before wall', () => {
  const { walls } = buildArenaWalls(ARENA.SIDES, ARENA.OUTER_RADIUS);
  const block = createBlock(0, 220, 'STANDARD', 30); // Directly on +X axis
  const hit = castRayToArena(0, 0, 1, 0, walls, [block], PHYSICS.ORB_RADIUS);
  assert.ok(hit !== null);
  assert.equal(hit.type, 'BLOCK');
  assert.ok(hit.distance < 220);
});

test('collideCircleOBB and stepOrb bounce off monolith and emit BLOCK event', () => {
  const { walls } = buildArenaWalls(ARENA.SIDES, ARENA.OUTER_RADIUS);
  const block = createBlock(0, 200, 'STANDARD', 50);
  const orb = {
    x: 165,
    y: 0,
    vx: 780,
    vy: 0,
    radius: PHYSICS.ORB_RADIUS,
    bounces: 0,
    hits: 0,
    age: 0,
    pierce: false,
    isMini: false,
    state: 'FLYING'
  };
  const cfg = {
    SUBSTEPS: 4,
    RETURN_SPEED: 1450,
    CORE_RADIUS: 38,
    MAX_FLIGHT_TIME: 7.5,
    MAX_BOUNCES: 28
  };

  let hitDetected = false;
  for (let i = 0; i < 6; i++) {
    const events = stepOrb(orb, 1 / 60, walls, cfg, [block]);
    if (events.some((e) => e.type === 'BLOCK')) hitDetected = true;
  }
  assert.ok(hitDetected, 'Orb should hit monolith');
  assert.ok(orb.vx < 0, 'Orb should bounce backward off monolith');
});

test('stepOrb never tunnels outside arena walls', () => {
  const { walls } = buildArenaWalls(ARENA.SIDES, ARENA.OUTER_RADIUS);
  const orb = {
    x: 0,
    y: 0,
    vx: 620,
    vy: -480,
    radius: PHYSICS.ORB_RADIUS,
    bounces: 0,
    hits: 0,
    age: 0,
    pierce: false,
    isMini: false,
    state: 'FLYING'
  };
  const cfg = {
    SUBSTEPS: PHYSICS.SUBSTEPS,
    RETURN_SPEED: PHYSICS.RETURN_SPEED,
    CORE_RADIUS: ARENA.CORE_RADIUS,
    MAX_FLIGHT_TIME: PHYSICS.MAX_FLIGHT_TIME,
    MAX_BOUNCES: PHYSICS.MAX_BOUNCES
  };

  for (let frame = 0; frame < 180; frame++) {
    stepOrb(orb, 1 / 60, walls, cfg, []);
    assert.ok(Math.hypot(orb.x, orb.y) <= ARENA.OUTER_RADIUS);
  }
});

test('generateWave spawns Boss on Wave 5 without crashing', () => {
  resetBlockIdCounter();
  const blocks = generateWave(5, []);
  assert.ok(blocks.some((b) => b.type === 'BOSS'));
});

test('stepOrb RETURNING at origin with dt=0 does not produce NaN', () => {
  const { walls } = buildArenaWalls(ARENA.SIDES, ARENA.OUTER_RADIUS);
  const orb = {
    x: 0, y: 0, vx: 0, vy: 0, radius: 8, bounces: 1, hits: 0, age: 1, state: 'RETURNING'
  };
  stepOrb(orb, 0, walls, {
    SUBSTEPS: 4, RETURN_SPEED: 1450, CORE_RADIUS: 38, MAX_FLIGHT_TIME: 7.5, MAX_BOUNCES: 28
  }, []);
  assert.equal(Number.isNaN(orb.x), false);
  assert.equal(Number.isNaN(orb.y), false);
  assert.equal(orb.state, 'RETURNED');
});
