/**
 * Pure deterministic 2D physics helpers for Orbital Forge.
 * Zero Phaser dependencies so automated Node unit tests run directly.
 */

export function buildArenaWalls(sides, radius) {
  const vertices = [];
  const walls = [];
  const angleOffset = Math.PI / sides;

  for (let i = 0; i < sides; i++) {
    const angle = (i / sides) * Math.PI * 2 + angleOffset;
    vertices.push({
      x: Math.cos(angle) * radius,
      y: Math.sin(angle) * radius
    });
  }

  for (let i = 0; i < sides; i++) {
    const a = vertices[i];
    const b = vertices[(i + 1) % sides];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy);
    let nx = -dy / len;
    let ny = dx / len;
    const midX = (a.x + b.x) * 0.5;
    const midY = (a.y + b.y) * 0.5;
    if (nx * -midX + ny * -midY < 0) {
      nx = -nx;
      ny = -ny;
    }

    walls.push({ ax: a.x, ay: a.y, bx: b.x, by: b.y, nx, ny, len });
  }

  return { vertices, walls };
}

export function reflectVelocity(vx, vy, nx, ny) {
  const dot = vx * nx + vy * ny;
  return {
    vx: vx - 2 * dot * nx,
    vy: vy - 2 * dot * ny
  };
}

/**
 * Raycast against an oriented bounding box (OBB) expanded by orbRadius.
 */
export function castRayToOBB(ox, oy, rx, ry, block, orbRadius = 0) {
  const cos = Math.cos(block.angle);
  const sin = Math.sin(block.angle);

  // Transform origin and direction into block local frame
  const dx = ox - block.x;
  const dy = oy - block.y;
  const lox = dx * cos + dy * sin;
  const loy = -dx * sin + dy * cos;
  const ldx = rx * cos + ry * sin;
  const ldy = -rx * sin + ry * cos;

  const hw = block.halfW + orbRadius;
  const hh = block.halfH + orbRadius;

  let tMin = -Infinity;
  let tMax = Infinity;
  let hitLocalNx = 0;
  let hitLocalNy = 0;

  // X slab
  if (Math.abs(ldx) < 1e-8) {
    if (lox < -hw || lox > hw) return null;
  } else {
    let t1 = (-hw - lox) / ldx;
    let t2 = (hw - lox) / ldx;
    let nx = -1;
    if (t1 > t2) {
      [t1, t2] = [t2, t1];
      nx = 1;
    }
    if (t1 > tMin) {
      tMin = t1;
      hitLocalNx = nx;
      hitLocalNy = 0;
    }
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return null;
  }

  // Y slab
  if (Math.abs(ldy) < 1e-8) {
    if (loy < -hh || loy > hh) return null;
  } else {
    let t1 = (-hh - loy) / ldy;
    let t2 = (hh - loy) / ldy;
    let ny = -1;
    if (t1 > t2) {
      [t1, t2] = [t2, t1];
      ny = 1;
    }
    if (t1 > tMin) {
      tMin = t1;
      hitLocalNx = 0;
      hitLocalNy = ny;
    }
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return null;
  }

  if (tMin <= 1e-3) return null;

  // Rotate local normal back to world space
  const nx = hitLocalNx * cos - hitLocalNy * sin;
  const ny = hitLocalNx * sin + hitLocalNy * cos;
  const refl = reflectVelocity(rx, ry, nx, ny);

  return {
    x: ox + rx * tMin,
    y: oy + ry * tMin,
    distance: tMin,
    nx,
    ny,
    reflectX: refl.vx,
    reflectY: refl.vy
  };
}

/**
 * Raycast against arena walls AND active monoliths for accurate aim preview.
 */
export function castRayToArena(ox, oy, dx, dy, walls, blocks = [], orbRadius = 0) {
  const len = Math.hypot(dx, dy);
  if (len < 1e-6) return null;
  const rx = dx / len;
  const ry = dy / len;

  let best = null;

  for (let i = 0; i < walls.length; i++) {
    const w = walls[i];
    const denom = rx * w.nx + ry * w.ny;
    if (denom >= -1e-6) continue;

    const axOff = w.ax + w.nx * orbRadius;
    const ayOff = w.ay + w.ny * orbRadius;
    const distToPlane = (ox - axOff) * w.nx + (oy - ayOff) * w.ny;
    const t = -distToPlane / denom;

    if (t > 1e-3 && (!best || t < best.distance)) {
      const refl = reflectVelocity(rx, ry, w.nx, w.ny);
      best = {
        type: 'WALL',
        x: ox + rx * t,
        y: oy + ry * t,
        distance: t,
        nx: w.nx,
        ny: w.ny,
        reflectX: refl.vx,
        reflectY: refl.vy
      };
    }
  }

  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    if (b.hp <= 0) continue;
    const hit = castRayToOBB(ox, oy, rx, ry, b, orbRadius);
    if (hit && (!best || hit.distance < best.distance)) {
      best = { type: 'BLOCK', block: b, ...hit };
    }
  }

  return best;
}

/**
 * Backward-compatible alias used in Phase A tests.
 */
export function castRayToWalls(ox, oy, dx, dy, walls, orbRadius = 0) {
  return castRayToArena(ox, oy, dx, dy, walls, [], orbRadius);
}

/**
 * Circle vs Oriented Bounding Box collision check & resolution.
 */
export function collideCircleOBB(orb, block) {
  const cos = Math.cos(block.angle);
  const sin = Math.sin(block.angle);

  const dx = orb.x - block.x;
  const dy = orb.y - block.y;
  const lx = dx * cos + dy * sin;
  const ly = -dx * sin + dy * cos;

  const clampedX = Math.max(-block.halfW, Math.min(block.halfW, lx));
  const clampedY = Math.max(-block.halfH, Math.min(block.halfH, ly));

  const dlx = lx - clampedX;
  const dly = ly - clampedY;
  const distSq = dlx * dlx + dly * dly;

  if (distSq >= orb.radius * orb.radius) return null;

  let lnx = 0;
  let lny = 0;
  let pen = 0;

  if (distSq > 1e-8) {
    const dist = Math.sqrt(distSq);
    lnx = dlx / dist;
    lny = dly / dist;
    pen = orb.radius - dist;
  } else {
    // Center is inside box: push out along nearest face
    const oxOverlap = block.halfW - Math.abs(lx);
    const oyOverlap = block.halfH - Math.abs(ly);
    if (oxOverlap < oyOverlap) {
      lnx = lx >= 0 ? 1 : -1;
      pen = oxOverlap + orb.radius;
    } else {
      lny = ly >= 0 ? 1 : -1;
      pen = oyOverlap + orb.radius;
    }
  }

  const nx = lnx * cos - lny * sin;
  const ny = lnx * sin + lny * cos;

  return { nx, ny, pen };
}

export function stepOrb(orb, dt, walls, config, blocks = []) {
  const events = [];

  if (orb.state === 'RETURNING') {
    const dist = Math.hypot(orb.x, orb.y);
    const stepDist = config.RETURN_SPEED * dt;
    if (dist < 1e-6 || dist <= stepDist + config.CORE_RADIUS * 0.6) {
      orb.x = 0;
      orb.y = 0;
      orb.state = 'RETURNED';
      return events;
    }
    orb.x -= (orb.x / dist) * stepDist;
    orb.y -= (orb.y / dist) * stepDist;
    return events;
  }

  orb.age += dt;
  if (orb.maxLife && orb.age >= orb.maxLife) {
    orb.state = 'RETURNED';
    return events;
  }

  const subDt = dt / config.SUBSTEPS;

  for (let s = 0; s < config.SUBSTEPS; s++) {
    orb.x += orb.vx * subDt;
    orb.y += orb.vy * subDt;

    // 1. Arena boundary walls
    for (let i = 0; i < walls.length; i++) {
      const w = walls[i];
      const signedDist = (orb.x - w.ax) * w.nx + (orb.y - w.ay) * w.ny;

      if (signedDist < orb.radius) {
        const pen = orb.radius - signedDist;
        orb.x += w.nx * pen;
        orb.y += w.ny * pen;

        const vn = orb.vx * w.nx + orb.vy * w.ny;
        if (vn < 0) {
          const refl = reflectVelocity(orb.vx, orb.vy, w.nx, w.ny);
          orb.vx = refl.vx;
          orb.vy = refl.vy;
          orb.bounces += 1;

          events.push({
            type: 'WALL',
            x: orb.x - w.nx * orb.radius,
            y: orb.y - w.ny * orb.radius,
            nx: w.nx,
            ny: w.ny
          });
        }
      }
    }

    // 2. Monolith blocks (snapshot length so split mini-blocks are not hit on spawn substep)
    const blockCount = blocks.length;
    for (let i = 0; i < blockCount; i++) {
      const b = blocks[i];
      if (b.hp <= 0) continue;

      const hit = collideCircleOBB(orb, b);
      if (!hit) {
        if (orb.lastPiercedId === b.id) orb.lastPiercedId = null;
        continue;
      }

      if (orb.pierce) {
        if (orb.lastPiercedId !== b.id) {
          orb.lastPiercedId = b.id;
          orb.hits += 1;
          events.push({
            type: 'BLOCK',
            block: b,
            x: orb.x,
            y: orb.y,
            nx: hit.nx,
            ny: hit.ny
          });
        }
        continue;
      }

      // Standard solid bounce
      orb.x += hit.nx * hit.pen;
      orb.y += hit.ny * hit.pen;
      const vn = orb.vx * hit.nx + orb.vy * hit.ny;
      if (vn < 0) {
        const refl = reflectVelocity(orb.vx, orb.vy, hit.nx, hit.ny);
        orb.vx = refl.vx;
        orb.vy = refl.vy;
      }
      orb.hits += 1;
      events.push({
        type: 'BLOCK',
        block: b,
        x: orb.x - hit.nx * orb.radius,
        y: orb.y - hit.ny * orb.radius,
        nx: hit.nx,
        ny: hit.ny
      });
    }

    // 3. Return to core if it hits center after bouncing
    if (!orb.isMini && orb.bounces >= 1 && orb.age > 0.22) {
      const distFromCore = Math.hypot(orb.x, orb.y);
      if (distFromCore <= config.CORE_RADIUS + orb.radius) {
        orb.state = 'RETURNING';
        return events;
      }
    }
  }

  if (!orb.isMini && (orb.age >= config.MAX_FLIGHT_TIME || orb.bounces >= config.MAX_BOUNCES)) {
    orb.state = 'RETURNING';
  }

  return events;
}
