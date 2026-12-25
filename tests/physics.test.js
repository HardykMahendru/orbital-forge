import test from 'node:test';
import assert from 'node:assert/strict';
import { buildArenaWalls, reflectVelocity, castRayToWalls, stepOrb } from '../src/physics/OrbPhysics.js';
import { ARENA, PHYSICS } from '../src/config/constants.js';

test('buildArenaWalls builds 12 inward-facing polygon walls', () => {
  const { vertices, walls } = buildArenaWalls(ARENA.SIDES, ARENA.OUTER_RADIUS);
  assert.equal(vertices.length, 12);
  assert.equal(walls.length, 12);

  for (const w of walls) {
    const midX = (w.ax + w.bx) * 0.5;
    const midY = (w.ay + w.by) * 0.5;
    const dotInward = w.nx * -midX + w.ny * -midY;
    assert.ok(dotInward > 0, 'Normal must point toward center (0,0)');
    assert.ok(Math.abs(Math.hypot(w.nx, w.ny) - 1) < 1e-6, 'Normal must be unit length');
  }
});

test('reflectVelocity preserves kinetic energy (speed)', () => {
  const r = reflectVelocity(500, -300, -1, 0);
  assert.equal(r.vx, -500);
  assert.equal(r.vy, -300);
  assert.ok(Math.abs(Math.hypot(r.vx, r.vy) - Math.hypot(500, -300)) < 1e-6);
});

test('castRayToWalls predicts angled bank shot inside dodecagon', () => {
  const { walls } = buildArenaWalls(ARENA.SIDES, ARENA.OUTER_RADIUS);
  const hit = castRayToWalls(0, 0, 0.4, -0.9165, walls, PHYSICS.ORB_RADIUS);
  assert.ok(hit !== null);
  assert.ok(hit.distance > 300 && hit.distance < ARENA.OUTER_RADIUS);
  assert.ok(Math.hypot(hit.reflectX, hit.reflectY) > 0.99);
});

test('stepOrb never tunnels outside arena walls even over many frames', () => {
  const { walls } = buildArenaWalls(ARENA.SIDES, ARENA.OUTER_RADIUS);
  const orb = {
    x: 0,
    y: 0,
    vx: 620,
    vy: -480,
    radius: PHYSICS.ORB_RADIUS,
    bounces: 0,
    age: 0,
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
    stepOrb(orb, 1 / 60, walls, cfg);
    const dist = Math.hypot(orb.x, orb.y);
    assert.ok(dist <= ARENA.OUTER_RADIUS, `Orb escaped arena at frame ${frame}: dist=${dist}`);
  }
  assert.ok(orb.bounces >= 1, 'Orb should bounce off wall');
});
