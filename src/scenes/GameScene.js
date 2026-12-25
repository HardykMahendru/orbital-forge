import { COLORS, ARENA, PHYSICS } from '../config/constants.js';
import { buildArenaWalls, castRayToWalls, stepOrb } from '../physics/OrbPhysics.js';

export class GameScene extends Phaser.Scene {
  constructor() {
    super('GameScene');
  }

  create() {
    this.cameras.main.setBackgroundColor(COLORS.BG_DEEP);
    const { vertices, walls } = buildArenaWalls(ARENA.SIDES, ARENA.OUTER_RADIUS);
    this.arenaVertices = vertices;
    this.arenaWalls = walls;

    this.phase = 'AIMING'; // AIMING | FIRING
    this.volleyCount = PHYSICS.INITIAL_ORB_COUNT;
    this.speedMultiplier = 1;
    this.orbs = [];
    this.pendingShots = 0;
    this.shotTimerMs = 0;
    this.aimDir = { x: 0, y: -1 };

    this.dragState = {
      active: false,
      pointerId: null,
      startX: 0,
      startY: 0,
      currX: 0,
      currY: 0,
      valid: false
    };

    this.drawArenaBackdrop();
    this.createCoreVisuals();

    this.aimGraphics = this.add.graphics().setDepth(20);
    this.trailGraphics = this.add.graphics().setDepth(12);

    this.sparkEmitter = this.add.particles(0, 0, 'spark-dot', {
      speed: { min: 70, max: 220 },
      scale: { start: 0.75, end: 0 },
      alpha: { start: 0.9, end: 0 },
      lifespan: 260,
      blendMode: 'ADD',
      tint: [COLORS.CYAN_GLOW, COLORS.WHITE],
      emitting: false
    }).setDepth(25);

    this.createPhaseATestHUD();
    this.setupInput();
    this.applyCameraLayout();

    this.scale.on('resize', () => this.applyCameraLayout());
  }

  drawArenaBackdrop() {
    const bg = this.add.graphics().setDepth(1);

    // Subtle deep field polygon fill
    bg.fillStyle(COLORS.BG_ARENA, 0.9);
    bg.beginPath();
    this.arenaVertices.forEach((v, idx) => {
      if (idx === 0) bg.moveTo(v.x, v.y);
      else bg.lineTo(v.x, v.y);
    });
    bg.closePath();
    bg.fillPath();

    // Concentric range rings & radial lane lines
    bg.lineStyle(1, COLORS.SLATE_LINE, 0.5);
    [150, 230, 310].forEach((r) => bg.strokeCircle(0, 0, r));

    this.arenaVertices.forEach((v) => {
      bg.lineBetween(0, 0, v.x, v.y);
    });

    // Outer forged containment barrier (soft glow + crisp rim)
    bg.lineStyle(8, COLORS.CYAN_GLOW, 0.14);
    bg.strokePoints(this.arenaVertices, true, true);
    bg.lineStyle(2.5, COLORS.CYAN_GLOW, 0.9);
    bg.strokePoints(this.arenaVertices, true, true);

    // Shield boundary ring
    bg.lineStyle(2, COLORS.CORE_GOLD, 0.45);
    bg.strokeCircle(0, 0, ARENA.CORE_SHIELD_RADIUS);
  }

  createCoreVisuals() {
    this.coreGlow = this.add.circle(0, 0, ARENA.CORE_RADIUS + 14, COLORS.CORE_GOLD, 0.18).setDepth(5);
    this.coreBody = this.add.circle(0, 0, ARENA.CORE_RADIUS, COLORS.CORE_GOLD, 0.85).setDepth(6);
    this.coreInner = this.add.circle(0, 0, ARENA.CORE_RADIUS * 0.48, COLORS.WHITE, 0.9).setDepth(7);

    this.tweens.add({
      targets: this.coreGlow,
      scale: { from: 0.95, to: 1.15 },
      alpha: { from: 0.14, to: 0.28 },
      duration: 1300,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut'
    });
  }

  createPhaseATestHUD() {
    this.statusLabel = this.add.text(0, -ARENA.OUTER_RADIUS - 36, 'DRAG ANYWHERE TO SLINGSHOT • BANK OFF WALLS', {
      fontSize: '15px',
      fontStyle: 'bold',
      color: '#94a3b8',
      letterSpacing: 1.2
    }).setOrigin(0.5).setDepth(30);

    this.actionBtn = this.add.text(0, ARENA.OUTER_RADIUS + 38, 'ORBS READY: ' + this.volleyCount, {
      fontSize: '16px',
      fontStyle: 'bold',
      color: '#00f0ff',
      backgroundColor: '#0f1b33',
      padding: { x: 16, y: 8 }
    }).setOrigin(0.5).setDepth(30).setInteractive({ useHandCursor: true });

    this.actionBtn.on('pointerdown', (pointer, lx, ly, event) => {
      event.stopPropagation();
      if (this.phase === 'FIRING') {
        if (this.speedMultiplier < 2) {
          this.speedMultiplier = 2.5;
          this.actionBtn.setText('2.5x SPEED • TAP TO RECALL');
        } else {
          this.recallAllOrbs();
        }
      }
    });
  }

  setupInput() {
    this.input.mouse?.disableContextMenu();

    this.input.on('pointerdown', (pointer) => {
      if (pointer.rightButtonDown()) {
        this.cancelAim();
        return;
      }
      if (this.phase !== 'AIMING') return;

      const wp = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
      this.dragState.active = true;
      this.dragState.pointerId = pointer.id;
      this.dragState.startX = wp.x;
      this.dragState.startY = wp.y;
      this.dragState.currX = wp.x;
      this.dragState.currY = wp.y;
      this.dragState.valid = false;
    });

    this.input.on('pointermove', (pointer) => {
      if (!this.dragState.active || pointer.id !== this.dragState.pointerId) return;
      const wp = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
      this.dragState.currX = wp.x;
      this.dragState.currY = wp.y;
    });

    const handleRelease = (pointer) => {
      if (!this.dragState.active || pointer.id !== this.dragState.pointerId) return;
      this.updateAimFromDrag();
      const canFire = this.dragState.valid && this.phase === 'AIMING';
      const fireDir = { ...this.aimDir };
      this.cancelAim();
      if (canFire) {
        this.launchVolley(fireDir.x, fireDir.y);
      }
    };

    this.input.on('pointerup', handleRelease);
    this.input.on('pointerupoutside', handleRelease);

    this.input.keyboard?.on('keydown-ESC', () => this.cancelAim());
    this.input.keyboard?.on('keydown-SPACE', () => {
      if (this.phase === 'FIRING') this.recallAllOrbs();
    });
  }

  cancelAim() {
    this.dragState.active = false;
    this.dragState.pointerId = null;
    this.dragState.valid = false;
    this.aimGraphics.clear();
  }

  updateAimFromDrag() {
    const pullX = this.dragState.startX - this.dragState.currX;
    const pullY = this.dragState.startY - this.dragState.currY;
    const pullDist = Math.hypot(pullX, pullY);

    if (pullDist < PHYSICS.MIN_AIM_PULL) {
      this.dragState.valid = false;
      return;
    }

    this.dragState.valid = true;
    this.aimDir.x = pullX / pullDist;
    this.aimDir.y = pullY / pullDist;
  }

  drawAimPreview() {
    this.aimGraphics.clear();
    if (!this.dragState.active || this.phase !== 'AIMING') return;

    this.updateAimFromDrag();

    const { startX, startY, currX, currY, valid } = this.dragState;
    const pullDist = Math.min(Math.hypot(startX - currX, startY - currY), PHYSICS.MAX_AIM_PULL);

    // Draw subtle drag tether at finger/cursor origin
    this.aimGraphics.lineStyle(2, valid ? COLORS.CORE_GOLD : COLORS.SLATE_LINE, 0.7);
    this.aimGraphics.strokeCircle(startX, startY, PHYSICS.MIN_AIM_PULL);
    this.aimGraphics.lineBetween(startX, startY, currX, currY);
    this.aimGraphics.fillStyle(valid ? COLORS.CORE_GOLD : COLORS.SLATE_LINE, 0.9);
    this.aimGraphics.fillCircle(currX, currY, 6);

    if (!valid) return;

    // Cast primary ray + 1st bank-shot reflection from Core
    const hit1 = castRayToWalls(0, 0, this.aimDir.x, this.aimDir.y, this.arenaWalls, PHYSICS.ORB_RADIUS);
    if (!hit1) return;

    this.drawDottedLine(0, 0, hit1.x, hit1.y, COLORS.CYAN_GLOW, 0.85, 16);
    this.aimGraphics.lineStyle(2, COLORS.CYAN_GLOW, 0.9);
    this.aimGraphics.strokeCircle(hit1.x, hit1.y, PHYSICS.ORB_RADIUS + 3);

    // Reflected bounce preview segment
    const hit2 = castRayToWalls(hit1.x, hit1.y, hit1.reflectX, hit1.reflectY, this.arenaWalls, PHYSICS.ORB_RADIUS);
    const bounceLen = hit2 ? Math.min(hit2.distance, 240) : 220;
    const bx = hit1.x + hit1.reflectX * bounceLen;
    const by = hit1.y + hit1.reflectY * bounceLen;
    this.drawDottedLine(hit1.x, hit1.y, bx, by, COLORS.CORE_GOLD, 0.55, 14);

    // Pull strength indicator around core
    const ratio = pullDist / PHYSICS.MAX_AIM_PULL;
    this.aimGraphics.lineStyle(3, COLORS.CORE_GOLD, 0.35 + ratio * 0.45);
    this.aimGraphics.strokeCircle(0, 0, ARENA.CORE_RADIUS + 10);
  }

  drawDottedLine(x1, y1, x2, y2, color, alpha, spacing) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const dist = Math.hypot(dx, dy);
    if (dist < 4) return;
    const steps = Math.floor(dist / spacing);
    this.aimGraphics.fillStyle(color, alpha);
    for (let i = 1; i <= steps; i++) {
      const t = i / (steps + 0.5);
      const px = x1 + dx * t;
      const py = y1 + dy * t;
      this.aimGraphics.fillCircle(px, py, 2.5);
    }
  }

  launchVolley(dirX, dirY) {
    this.phase = 'FIRING';
    this.speedMultiplier = 1;
    this.aimDir = { x: dirX, y: dirY };
    this.pendingShots = this.volleyCount;
    this.shotTimerMs = 0;

    this.statusLabel.setText('VOLLEY ACTIVE • SPACE OR BUTTON TO RECALL');
    this.actionBtn.setText('FAST FORWARD (2.5x)');
    this.spawnSingleOrb();
  }

  spawnSingleOrb() {
    if (this.pendingShots <= 0) return;
    this.pendingShots -= 1;

    const sprite = this.add.image(0, 0, 'orb-core')
      .setDepth(15)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setScale(0.72);

    this.orbs.push({
      x: this.aimDir.x * (ARENA.CORE_RADIUS * 0.5),
      y: this.aimDir.y * (ARENA.CORE_RADIUS * 0.5),
      vx: this.aimDir.x * PHYSICS.ORB_SPEED,
      vy: this.aimDir.y * PHYSICS.ORB_SPEED,
      radius: PHYSICS.ORB_RADIUS,
      bounces: 0,
      age: 0,
      state: 'FLYING',
      trail: [],
      sprite
    });
  }

  recallAllOrbs() {
    this.pendingShots = 0;
    this.speedMultiplier = 2;
    this.orbs.forEach((orb) => {
      if (orb.state !== 'RETURNED') orb.state = 'RETURNING';
    });
  }

  update(time, delta) {
    const dt = Math.min(delta, 33.33) / 1000;

    if (this.phase === 'AIMING') {
      this.drawAimPreview();
      return;
    }

    const scaledDt = dt * this.speedMultiplier;

    if (this.pendingShots > 0) {
      this.shotTimerMs += delta * this.speedMultiplier;
      while (this.pendingShots > 0 && this.shotTimerMs >= PHYSICS.VOLLEY_INTERVAL_MS) {
        this.shotTimerMs -= PHYSICS.VOLLEY_INTERVAL_MS;
        this.spawnSingleOrb();
      }
    }

    this.trailGraphics.clear();
    const physicsCfg = {
      SUBSTEPS: PHYSICS.SUBSTEPS,
      RETURN_SPEED: PHYSICS.RETURN_SPEED,
      CORE_RADIUS: ARENA.CORE_RADIUS,
      MAX_FLIGHT_TIME: PHYSICS.MAX_FLIGHT_TIME,
      MAX_BOUNCES: PHYSICS.MAX_BOUNCES
    };

    for (let i = this.orbs.length - 1; i >= 0; i--) {
      const orb = this.orbs[i];
      const wallHits = stepOrb(orb, scaledDt, this.arenaWalls, physicsCfg);

      if (wallHits.length > 0) {
        for (const h of wallHits) {
          this.sparkEmitter.emitParticleAt(h.x, h.y, 4);
        }
      }

      if (orb.state === 'RETURNED') {
        orb.sprite.destroy();
        this.orbs.splice(i, 1);
        continue;
      }

      orb.sprite.setPosition(orb.x, orb.y);
      orb.trail.push({ x: orb.x, y: orb.y });
      if (orb.trail.length > 8) orb.trail.shift();

      if (orb.trail.length > 1) {
        for (let t = 1; t < orb.trail.length; t++) {
          const alpha = (t / orb.trail.length) * 0.45;
          this.trailGraphics.lineStyle(3.5 * (t / orb.trail.length), COLORS.CYAN_GLOW, alpha);
          this.trailGraphics.lineBetween(
            orb.trail[t - 1].x,
            orb.trail[t - 1].y,
            orb.trail[t].x,
            orb.trail[t].y
          );
        }
      }
    }

    if (this.pendingShots === 0 && this.orbs.length === 0) {
      this.phase = 'AIMING';
      this.speedMultiplier = 1;
      this.trailGraphics.clear();
      this.statusLabel.setText('DRAG ANYWHERE TO SLINGSHOT • BANK OFF WALLS');
      this.actionBtn.setText('ORBS READY: ' + this.volleyCount);
    }
  }

  applyCameraLayout() {
    const cam = this.cameras.main;
    const { width, height } = this.scale;
    const zoom = Math.min(width, height) / ARENA.LOGICAL_DESIGN_SIZE;
    cam.setZoom(Math.max(0.25, zoom));
    cam.centerOn(0, 0);
  }
}
