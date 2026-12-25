/**
 * Pure deterministic 2D physics helpers for Orbital Forge.
 * Zero Phaser dependencies so automated Node unit tests can run directly.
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
    // Inward normal pointing toward (0, 0)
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
 * Raycast against inward-offset convex polygon walls for trajectory preview.
 */
export function castRayToWalls(ox, oy, dx, dy, walls, orbRadius = 0) {
  const len = Math.hypot(dx, dy);
  if (len < 1e-6) return null;
  const rx = dx / len;
  const ry = dy / len;

  let bestT = Infinity;
  let hitWall = null;

  for (let i = 0; i < walls.length; i++) {
    const w = walls[i];
    const denom = rx * w.nx + ry * w.ny;
    if (denom >= -1e-6) continue; // Parallel or pointing away from wall

    const axOff = w.ax + w.nx * orbRadius;
    const ayOff = w.ay + w.ny * orbRadius;
    const distToPlane = (ox - axOff) * w.nx + (oy - ayOff) * w.ny;
    const t = -distToPlane / denom;

    if (t > 1e-3 && t < bestT) {
      bestT = t;
      hitWall = w;
    }
  }

  if (!hitWall) return null;

  const hx = ox + rx * bestT;
  const hy = oy + ry * bestT;
  const refl = reflectVelocity(rx, ry, hitWall.nx, hitWall.ny);

  return {
    x: hx,
    y: hy,
    distance: bestT,
    nx: hitWall.nx,
    ny: hitWall.ny,
    reflectX: refl.vx,
    reflectY: refl.vy
  };
}

export function stepOrb(orb, dt, walls, config) {
  const hits = [];

  if (orb.state === 'RETURNING') {
    const dist = Math.hypot(orb.x, orb.y);
    const stepDist = config.RETURN_SPEED * dt;
    if (dist <= stepDist + config.CORE_RADIUS * 0.6) {
      orb.x = 0;
      orb.y = 0;
      orb.state = 'RETURNED';
      return hits;
    }
    orb.x -= (orb.x / dist) * stepDist;
    orb.y -= (orb.y / dist) * stepDist;
    return hits;
  }

  orb.age += dt;
  const subDt = dt / config.SUBSTEPS;

  for (let s = 0; s < config.SUBSTEPS; s++) {
    orb.x += orb.vx * subDt;
    orb.y += orb.vy * subDt;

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

          hits.push({
            x: orb.x - w.nx * orb.radius,
            y: orb.y - w.ny * orb.radius,
            nx: w.nx,
            ny: w.ny
          });
        }
      }
    }

    // Catch orb if it returns directly through the core after bouncing
    if (orb.bounces >= 1 && orb.age > 0.22) {
      const distFromCore = Math.hypot(orb.x, orb.y);
      if (distFromCore <= config.CORE_RADIUS + orb.radius) {
        orb.state = 'RETURNING';
        return hits;
      }
    }
  }

  if (orb.age >= config.MAX_FLIGHT_TIME || orb.bounces >= config.MAX_BOUNCES) {
    orb.state = 'RETURNING';
  }

  return hits;
}
