import { COLORS, ARENA, PHYSICS } from '../config/constants.js';
import {
  buildArenaWalls,
  castRayToArena,
  stepOrb
} from '../physics/OrbPhysics.js';
import { generateWave, createBlock, resetBlockIdCounter } from '../systems/WaveSystem.js';
import { rollUpgradeChoices } from '../config/upgrades.js';
import { PlatformAdapter } from '../platform/PlatformAdapter.js';

const BLOCK_STYLES = {
  STANDARD: { fill: COLORS.BLOCK_STD_FILL, stroke: COLORS.BLOCK_STD_LINE },
  ARMORED: { fill: 0x3b1f14, stroke: COLORS.AMBER_HOT },
  SPLITTER: { fill: 0x3a102b, stroke: COLORS.MAGENTA_HAZARD },
  REPAIR: { fill: 0x261542, stroke: COLORS.VIOLET_EPIC },
  BOSS: { fill: 0x3d2606, stroke: COLORS.CORE_GOLD }
};

export class GameScene extends Phaser.Scene {
  constructor() {
    super('GameScene');
  }

  create() {
    this.cameras.main.setBackgroundColor(COLORS.BG_DEEP);
    const { vertices, walls } = buildArenaWalls(ARENA.SIDES, ARENA.OUTER_RADIUS);
    this.arenaVertices = vertices;
    this.arenaWalls = walls;

    this.drawArenaBackdrop();
    this.createCoreVisuals();

    this.blockGraphics = this.add.graphics().setDepth(9);
    this.fxGraphics = this.add.graphics().setDepth(18);
    this.trailGraphics = this.add.graphics().setDepth(12);
    this.aimGraphics = this.add.graphics().setDepth(22);

    this.sparkEmitter = this.add.particles(0, 0, 'spark-dot', {
      speed: { min: 70, max: 250 },
      scale: { start: 0.8, end: 0 },
      alpha: { start: 0.95, end: 0 },
      lifespan: 280,
      blendMode: 'ADD',
      emitting: false
    }).setDepth(26);

    this.createHUD();
    this.createModalOverlay();
    this.setupInput();
    this.applyCameraLayout();
    this.scale.on('resize', () => this.applyCameraLayout());

    this.startNewRun();
  }

  startNewRun() {
    resetBlockIdCounter();
    this.clearDynamicVisuals();

    this.phase = 'AIMING'; // AIMING | FIRING | DRAFT | PAUSED | GAME_OVER
    this.pausedFromPhase = null;
    this.wave = 0;
    this.score = 0;
    this.kills = 0;
    this.starShards = 0;
    this.shields = 2;
    this.reviveUsed = false;

    this.level = 1;
    this.xp = 0;
    this.xpNext = 45;
    this.pendingDrafts = 0;

    this.mods = {
      orbCount: PHYSICS.INITIAL_ORB_COUNT,
      damageMult: 1,
      lightningChains: 0,
      splitTrigger: 0,
      pierceLevel: 0,
      cryoPower: 0,
      critChance: 0.05,
      bounceBonus: 0,
      xpMult: 1,
      stacks: {}
    };

    this.blocks = [];
    this.orbs = [];
    this.xpOrbs = [];
    this.lightningArcs = [];
    this.floatingTexts = [];
    this.pendingShots = 0;
    this.shotTimerMs = 0;
    this.speedMultiplier = 1;
    this.aimDir = { x: 0, y: -1 };
    this.dragState = { active: false, pointerId: null, startX: 0, startY: 0, currX: 0, currY: 0, valid: false };

    this.hideModal();
    this.advanceWave();
    this.refreshHUD();
    PlatformAdapter.gameplayStart();
  }

  clearDynamicVisuals() {
    if (this.blocks) this.blocks.forEach((b) => b.label?.destroy());
    if (this.orbs) this.orbs.forEach((o) => o.sprite?.destroy());
    if (this.xpOrbs) this.xpOrbs.forEach((x) => x.sprite?.destroy());
    if (this.floatingTexts) this.floatingTexts.forEach((ft) => ft.text?.destroy());
  }

  drawArenaBackdrop() {
    const bg = this.add.graphics().setDepth(1);
    bg.fillStyle(COLORS.BG_ARENA, 0.92);
    bg.beginPath();
    this.arenaVertices.forEach((v, idx) => (idx === 0 ? bg.moveTo(v.x, v.y) : bg.lineTo(v.x, v.y)));
    bg.closePath();
    bg.fillPath();

    bg.lineStyle(1, COLORS.SLATE_LINE, 0.45);
    [150, 220, 290, 350].forEach((r) => bg.strokeCircle(0, 0, r));
    for (let i = 0; i < ARENA.SIDES; i++) {
      const angle = (i / ARENA.SIDES) * Math.PI * 2;
      bg.lineBetween(0, 0, Math.cos(angle) * ARENA.OUTER_RADIUS * 0.96, Math.sin(angle) * ARENA.OUTER_RADIUS * 0.96);
    }

    bg.lineStyle(8, COLORS.CYAN_GLOW, 0.14);
    bg.strokePoints(this.arenaVertices, true, true);
    bg.lineStyle(2.5, COLORS.CYAN_GLOW, 0.9);
    bg.strokePoints(this.arenaVertices, true, true);

    bg.lineStyle(2, COLORS.CORE_GOLD, 0.5);
    bg.strokeCircle(0, 0, ARENA.CORE_SHIELD_RADIUS);
  }

  createCoreVisuals() {
    this.coreGlow = this.add.circle(0, 0, ARENA.CORE_RADIUS + 14, COLORS.CORE_GOLD, 0.18).setDepth(5);
    this.coreBody = this.add.circle(0, 0, ARENA.CORE_RADIUS, COLORS.CORE_GOLD, 0.85).setDepth(6);
    this.coreInner = this.add.circle(0, 0, ARENA.CORE_RADIUS * 0.46, COLORS.WHITE, 0.9).setDepth(7);
    this.coreLevelText = this.add.text(0, 0, 'LV 1', {
      fontSize: '13px',
      fontStyle: 'bold',
      color: '#070b14'
    }).setOrigin(0.5).setDepth(8);

    this.tweens.add({
      targets: this.coreGlow,
      scale: { from: 0.94, to: 1.15 },
      alpha: { from: 0.14, to: 0.28 },
      duration: 1300,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut'
    });
  }

  createHUD() {
    this.hudTopLeft = this.add.text(-ARENA.OUTER_RADIUS + 8, -ARENA.OUTER_RADIUS - 44, '', {
      fontSize: '18px',
      fontStyle: 'bold',
      color: '#ffffff'
    }).setOrigin(0, 0.5).setDepth(35);

    this.hudTopCenter = this.add.text(0, -ARENA.OUTER_RADIUS - 44, '', {
      fontSize: '17px',
      fontStyle: 'bold',
      color: '#00f0ff'
    }).setOrigin(0.5).setDepth(35);

    this.pauseBtn = this.add.text(ARENA.OUTER_RADIUS - 8, -ARENA.OUTER_RADIUS - 44, 'II PAUSE', {
      fontSize: '14px',
      fontStyle: 'bold',
      color: '#e2e8f0',
      backgroundColor: '#132038',
      padding: { x: 12, y: 6 }
    }).setOrigin(1, 0.5).setDepth(35).setInteractive({ useHandCursor: true });

    this.pauseBtn.on('pointerdown', (p, lx, ly, e) => {
      e.stopPropagation();
      this.togglePause();
    });

    this.xpBarBg = this.add.rectangle(0, ARENA.OUTER_RADIUS + 26, 420, 10, 0x132038).setDepth(35);
    this.xpBarFill = this.add.rectangle(-210, ARENA.OUTER_RADIUS + 26, 0, 10, COLORS.MINT_SHARD)
      .setOrigin(0, 0.5)
      .setDepth(36);

    this.actionBtn = this.add.text(0, ARENA.OUTER_RADIUS + 56, '', {
      fontSize: '15px',
      fontStyle: 'bold',
      color: '#00f0ff',
      backgroundColor: '#0f1b33',
      padding: { x: 16, y: 8 }
    }).setOrigin(0.5).setDepth(35).setInteractive({ useHandCursor: true });

    this.actionBtn.on('pointerdown', (p, lx, ly, e) => {
      e.stopPropagation();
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

  createModalOverlay() {
    this.modalContainer = this.add.container(0, 0).setDepth(80).setVisible(false);
    this.modalBackdrop = this.add.rectangle(0, 0, 1600, 1600, 0x04070e, 0.82).setInteractive();
    this.modalContainer.add(this.modalBackdrop);
    this.modalDynamic = this.add.container(0, 0);
    this.modalContainer.add(this.modalDynamic);
  }

  hideModal() {
    this.modalDynamic.removeAll(true);
    this.modalContainer.setVisible(false);
  }

  refreshHUD() {
    const shieldStr = '♦'.repeat(Math.max(0, this.shields));
    this.hudTopLeft.setText(`SCORE ${this.score}   SHIELD ${shieldStr || 'NONE'}`);
    this.hudTopCenter.setText(`WAVE ${this.wave}`);
    this.coreLevelText.setText(`LV ${this.level}`);

    const xpRatio = Math.min(1, this.xp / this.xpNext);
    this.xpBarFill.width = 420 * xpRatio;

    if (this.phase === 'AIMING') {
      this.actionBtn.setText(`ORBS: ${this.mods.orbCount} • DMG: ${Math.round(PHYSICS.BASE_ORB_DAMAGE * this.mods.damageMult)} • DRAG TO FIRE`);
    } else if (this.phase === 'FIRING') {
      this.actionBtn.setText(this.speedMultiplier > 1.5 ? '2.5x SPEED • TAP TO RECALL' : 'FAST FORWARD (2.5x)');
    }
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
      this.dragState = {
        active: true,
        pointerId: pointer.id,
        startX: wp.x,
        startY: wp.y,
        currX: wp.x,
        currY: wp.y,
        valid: false
      };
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
      if (canFire) this.launchVolley(fireDir.x, fireDir.y);
    };

    this.input.on('pointerup', handleRelease);
    this.input.on('pointerupoutside', handleRelease);

    this.input.keyboard?.on('keydown-ESC', () => {
      if (this.dragState.active) this.cancelAim();
      else if (this.phase === 'AIMING' || this.phase === 'FIRING' || this.phase === 'PAUSED') this.togglePause();
    });
    this.input.keyboard?.on('keydown-P', () => this.togglePause());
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

    this.aimGraphics.lineStyle(2, valid ? COLORS.CORE_GOLD : COLORS.SLATE_LINE, 0.7);
    this.aimGraphics.strokeCircle(startX, startY, PHYSICS.MIN_AIM_PULL);
    this.aimGraphics.lineBetween(startX, startY, currX, currY);
    this.aimGraphics.fillStyle(valid ? COLORS.CORE_GOLD : COLORS.SLATE_LINE, 0.9);
    this.aimGraphics.fillCircle(currX, currY, 6);

    if (!valid) return;

    const hit1 = castRayToArena(0, 0, this.aimDir.x, this.aimDir.y, this.arenaWalls, this.blocks, PHYSICS.ORB_RADIUS);
    if (!hit1) return;

    this.drawDottedLine(0, 0, hit1.x, hit1.y, COLORS.CYAN_GLOW, 0.85, 16);
    this.aimGraphics.lineStyle(2, hit1.type === 'BLOCK' ? COLORS.AMBER_HOT : COLORS.CYAN_GLOW, 0.95);
    this.aimGraphics.strokeCircle(hit1.x, hit1.y, PHYSICS.ORB_RADIUS + 3);

    const hit2 = castRayToArena(hit1.x, hit1.y, hit1.reflectX, hit1.reflectY, this.arenaWalls, this.blocks, PHYSICS.ORB_RADIUS);
    const bounceLen = hit2 ? Math.min(hit2.distance, 210) : 180;
    this.drawDottedLine(
      hit1.x,
      hit1.y,
      hit1.x + hit1.reflectX * bounceLen,
      hit1.y + hit1.reflectY * bounceLen,
      COLORS.CORE_GOLD,
      0.55,
      14
    );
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
      this.aimGraphics.fillCircle(x1 + dx * t, y1 + dy * t, 2.5);
    }
  }

  launchVolley(dirX, dirY) {
    this.phase = 'FIRING';
    this.speedMultiplier = 1;
    this.aimDir = { x: dirX, y: dirY };
    this.pendingShots = this.mods.orbCount;
    this.shotTimerMs = 0;
    this.shotCounter = 0;
    this.refreshHUD();
    this.spawnSingleOrb();
  }

  spawnSingleOrb() {
    if (this.pendingShots <= 0) return;
    this.pendingShots -= 1;
    this.shotCounter += 1;

    // Determine if this orb is a Piercing Lance based on pierceLevel
    const pierceModulo = this.mods.pierceLevel > 0 ? Math.max(1, 5 - this.mods.pierceLevel) : 0;
    const isPierce = pierceModulo > 0 && this.shotCounter % pierceModulo === 0;

    const sprite = this.add.image(0, 0, 'orb-core')
      .setDepth(15)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setTint(isPierce ? COLORS.MINT_SHARD : COLORS.CYAN_GLOW)
      .setScale(0.72);

    this.orbs.push({
      x: this.aimDir.x * (ARENA.CORE_RADIUS * 0.5),
      y: this.aimDir.y * (ARENA.CORE_RADIUS * 0.5),
      vx: this.aimDir.x * PHYSICS.ORB_SPEED,
      vy: this.aimDir.y * PHYSICS.ORB_SPEED,
      radius: PHYSICS.ORB_RADIUS,
      bounces: 0,
      hits: 0,
      age: 0,
      pierce: isPierce,
      isMini: false,
      lastPiercedId: null,
      state: 'FLYING',
      trail: [],
      sprite
    });
  }

  spawnMiniOrb(x, y, vx, vy) {
    const sprite = this.add.image(x, y, 'orb-core')
      .setDepth(14)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setTint(COLORS.MAGENTA_HAZARD)
      .setScale(0.48);

    this.orbs.push({
      x,
      y,
      vx,
      vy,
      radius: 5,
      bounces: 0,
      hits: 0,
      age: 0,
      maxLife: 1.7,
      pierce: false,
      isMini: true,
      state: 'FLYING',
      trail: [],
      sprite
    });
  }

  recallAllOrbs() {
    this.pendingShots = 0;
    this.speedMultiplier = 2;
    this.orbs.forEach((orb) => {
      if (orb.isMini) orb.state = 'RETURNED';
      else if (orb.state !== 'RETURNED') orb.state = 'RETURNING';
    });
  }

  advanceWave() {
    this.wave += 1;

    // Repair drones heal adjacent monoliths slightly before advancing
    for (const b of this.blocks) {
      if (b.hp > 0 && b.type === 'REPAIR') {
        const healAmt = Math.max(4, Math.round(b.maxHp * 0.08));
        for (const other of this.blocks) {
          if (other.hp <= 0) continue;
          const laneDiff = Math.abs(other.lane - b.lane);
          if (laneDiff <= 1 || laneDiff === ARENA.SIDES - 1) {
            other.hp = Math.min(other.maxHp, other.hp + healAmt);
          }
        }
      }
    }

    // Move existing blocks radially inward
    let breachedBlock = null;
    for (const b of this.blocks) {
      if (b.hp <= 0) continue;
      const step = b.chilled ? ARENA.ADVANCE_STEP * 0.5 : ARENA.ADVANCE_STEP;
      b.chilled = false;
      b.dist -= step;
      b.x = Math.cos(b.angle) * b.dist;
      b.y = Math.sin(b.angle) * b.dist;
      b.label?.setPosition(b.x, b.y);

      if (b.dist - b.halfW <= ARENA.CORE_SHIELD_RADIUS) {
        breachedBlock = b;
      }
    }

    if (breachedBlock) {
      if (this.shields > 0) {
        this.shields -= 1;
        this.triggerShieldShockwave(breachedBlock);
      } else {
        this.triggerGameOver();
        return;
      }
    }

    // Spawn new wave monoliths
    const newBlocks = generateWave(this.wave, this.blocks);
    for (const nb of newBlocks) {
      this.attachBlockLabel(nb);
      this.blocks.push(nb);
    }

    this.redrawBlocks();
    this.refreshHUD();
  }

  attachBlockLabel(b) {
    b.label = this.add.text(b.x, b.y, String(b.hp), {
      fontSize: b.type === 'BOSS' ? '16px' : '13px',
      fontStyle: 'bold',
      color: '#ffffff'
    }).setOrigin(0.5).setDepth(11);
  }

  triggerShieldShockwave(breached) {
    this.cameras.main.shake(220, 0.01);
    this.damageBlock(breached, breached.hp + 999, false);

    // Knock remaining blocks outward slightly
    for (const b of this.blocks) {
      if (b.hp <= 0) continue;
      b.dist = Math.min(ARENA.SPAWN_RADIUS, b.dist + 44);
      b.x = Math.cos(b.angle) * b.dist;
      b.y = Math.sin(b.angle) * b.dist;
      b.label?.setPosition(b.x, b.y);
    }
    this.spawnFloatingText(0, -ARENA.CORE_SHIELD_RADIUS - 20, 'SHIELD SHOCKWAVE!', '#ffb703');
  }

  addShield(amount) {
    this.shields = Math.min(5, this.shields + amount);
  }

  handleBlockHit(orb, block, hitX, hitY) {
    const baseDmg = PHYSICS.BASE_ORB_DAMAGE * this.mods.damageMult * (orb.isMini ? 0.55 : 1);
    const bounceMult = 1 + Math.min(1, orb.bounces * this.mods.bounceBonus);
    const isCrit = Math.random() < this.mods.critChance;
    let dmg = Math.round(baseDmg * bounceMult * (isCrit ? 2 : 1));

    if (block.type === 'ARMORED' && !isCrit) {
      dmg = Math.max(2, Math.round(dmg * 0.65));
    }

    if (this.mods.cryoPower > 0) block.chilled = true;
    this.damageBlock(block, dmg, isCrit, hitX, hitY);

    // Arc Lightning upgrade
    if (this.mods.lightningChains > 0 && !orb.isMini) {
      const zapDmg = Math.max(3, Math.round(dmg * 0.55));
      const targets = this.blocks
        .filter((o) => o.hp > 0 && o.id !== block.id)
        .sort((a, c) => Math.hypot(a.x - block.x, a.y - block.y) - Math.hypot(c.x - block.x, c.y - block.y))
        .slice(0, this.mods.lightningChains);

      let prev = block;
      for (const t of targets) {
        this.lightningArcs.push({ x1: prev.x, y1: prev.y, x2: t.x, y2: t.y, life: 0.14 });
        this.damageBlock(t, zapDmg, false, t.x, t.y);
        prev = t;
      }
    }

    // Plasma Splitter upgrade
    if (this.mods.splitTrigger > 0 && !orb.isMini && orb.hits % this.mods.splitTrigger === 0 && this.orbs.length < 75) {
      const angle = Math.atan2(orb.vy, orb.vx) + (Math.random() > 0.5 ? 0.45 : -0.45);
      this.spawnMiniOrb(hitX, hitY, Math.cos(angle) * PHYSICS.ORB_SPEED * 1.05, Math.sin(angle) * PHYSICS.ORB_SPEED * 1.05);
    }
  }

  damageBlock(block, dmg, isCrit, fxX = block.x, fxY = block.y) {
    if (block.hp <= 0) return;
    block.hp -= dmg;
    block.flashTimer = 0.08;
    this.score += dmg;

    this.sparkEmitter.setParticleTint(isCrit ? COLORS.CORE_GOLD : COLORS.CYAN_GLOW);
    this.sparkEmitter.emitParticleAt(fxX, fxY, isCrit ? 8 : 4);
    this.spawnFloatingText(fxX, fxY - 8, isCrit ? `${dmg}!` : `${dmg}`, isCrit ? '#ffb703' : '#e2e8f0');

    if (block.hp <= 0) {
      this.onBlockDestroyed(block);
    } else {
      block.label?.setText(String(block.hp));
    }
  }

  onBlockDestroyed(block) {
    block.label?.destroy();
    block.label = null;
    this.kills += 1;
    this.score += block.type === 'BOSS' ? 250 : 25;
    this.starShards += block.type === 'BOSS' ? 15 : 1;

    this.sparkEmitter.setParticleTint(BLOCK_STYLES[block.type].stroke);
    this.sparkEmitter.emitParticleAt(block.x, block.y, block.type === 'BOSS' ? 26 : 12);

    if (block.type === 'BOSS') {
      this.cameras.main.shake(180, 0.008);
      PlatformAdapter.happyTime();
    }

    // Splitter spawns 2 mini blocks on adjacent lanes
    if (block.type === 'SPLITTER') {
      const miniHp = Math.max(8, Math.round(block.maxHp * 0.35));
      [-1, 1].forEach((offset) => {
        const lane = (block.lane + offset + ARENA.SIDES) % ARENA.SIDES;
        const mini = createBlock(lane, Math.min(ARENA.SPAWN_RADIUS, block.dist + 10), 'STANDARD', miniHp);
        mini.halfW = 14;
        mini.halfH = 18;
        this.attachBlockLabel(mini);
        this.blocks.push(mini);
      });
    }

    // Spawn magnetized XP shards
    const shardCount = block.type === 'BOSS' ? 6 : 2;
    const xpPerShard = Math.round(((block.type === 'BOSS' ? 12 : 6) * this.mods.xpMult));
    for (let i = 0; i < shardCount; i++) {
      const sprite = this.add.circle(
        block.x + Phaser.Math.Between(-12, 12),
        block.y + Phaser.Math.Between(-12, 12),
        4.5,
        COLORS.MINT_SHARD
      ).setDepth(14);
      this.xpOrbs.push({ sprite, value: xpPerShard, age: 0 });
    }
  }

  gainXP(amount) {
    this.xp += amount;
    while (this.xp >= this.xpNext) {
      this.xp -= this.xpNext;
      this.level += 1;
      this.xpNext = Math.round(this.xpNext * 1.28 + 18);
      this.pendingDrafts += 1;
    }
  }

  openUpgradeDraft() {
    if (this.pendingDrafts <= 0) return;
    this.pendingDrafts -= 1;
    this.phase = 'DRAFT';
    this.cancelAim();

    const choices = rollUpgradeChoices(this.mods, 3);
    if (choices.length === 0) {
      this.score += 150;
      this.phase = 'AIMING';
      return;
    }

    this.modalDynamic.removeAll(true);
    const title = this.add.text(0, -200, `CORE UPGRADE • LEVEL ${this.level}`, {
      fontSize: '26px',
      fontStyle: 'bold',
      color: '#00f0ff'
    }).setOrigin(0.5);
    this.modalDynamic.add(title);

    choices.forEach((upg, idx) => {
      const cy = -75 + idx * 125;
      const card = this.add.rectangle(0, cy, 460, 102, 0x0f1b33, 0.96)
        .setStrokeStyle(2, Phaser.Display.Color.HexStringToColor(upg.color).color)
        .setInteractive({ useHandCursor: true });

      const tag = this.add.text(-206, cy - 26, `[${upg.tag}]`, {
        fontSize: '12px',
        fontStyle: 'bold',
        color: upg.color
      }).setOrigin(0, 0.5);

      const name = this.add.text(-206, cy - 2, upg.name, {
        fontSize: '20px',
        fontStyle: 'bold',
        color: '#ffffff'
      }).setOrigin(0, 0.5);

      const desc = this.add.text(-206, cy + 26, upg.desc, {
        fontSize: '14px',
        color: '#cbd5e1'
      }).setOrigin(0, 0.5);

      card.on('pointerover', () => card.setFillStyle(0x182b4f, 1));
      card.on('pointerout', () => card.setFillStyle(0x0f1b33, 0.96));
      card.on('pointerdown', (p, lx, ly, e) => {
        e.stopPropagation();
        this.mods.stacks[upg.id] = (this.mods.stacks[upg.id] || 0) + 1;
        upg.apply(this.mods, this);
        this.hideModal();
        if (this.pendingDrafts > 0) {
          this.openUpgradeDraft();
        } else {
          this.phase = 'AIMING';
          this.refreshHUD();
        }
      });

      this.modalDynamic.add([card, tag, name, desc]);
    });

    this.modalContainer.setVisible(true);
  }

  togglePause() {
    if (this.phase === 'DRAFT' || this.phase === 'GAME_OVER') return;
    if (this.phase === 'PAUSED') {
      this.hideModal();
      this.phase = this.pausedFromPhase || 'AIMING';
      this.pausedFromPhase = null;
      return;
    }

    this.cancelAim();
    this.pausedFromPhase = this.phase;
    this.phase = 'PAUSED';
    this.modalDynamic.removeAll(true);

    const title = this.add.text(0, -110, 'FORGE PAUSED', {
      fontSize: '28px',
      fontStyle: 'bold',
      color: '#00f0ff'
    }).setOrigin(0.5);

    const resumeBtn = this.makeModalButton(0, -20, 'RESUME', '#00f0ff', () => this.togglePause());
    const restartBtn = this.makeModalButton(0, 56, 'RESTART RUN', '#ffb703', () => this.startNewRun());

    this.modalDynamic.add([title, resumeBtn, restartBtn]);
    this.modalContainer.setVisible(true);
  }

  triggerGameOver() {
    this.phase = 'GAME_OVER';
    this.cancelAim();
    PlatformAdapter.gameplayStop();

    this.modalDynamic.removeAll(true);
    const title = this.add.text(0, -140, 'CORE BREACHED', {
      fontSize: '32px',
      fontStyle: 'bold',
      color: '#ff2a85'
    }).setOrigin(0.5);

    const stats = this.add.text(
      0,
      -55,
      `WAVE REACHED: ${this.wave}\nFINAL SCORE: ${this.score}\nSHATTERED: ${this.kills}   •   STAR SHARDS: +${this.starShards}`,
      { fontSize: '18px', color: '#e2e8f0', align: 'center', lineSpacing: 8 }
    ).setOrigin(0.5);

    const items = [title, stats];

    if (!this.reviveUsed) {
      const reviveBtn = this.makeModalButton(0, 48, 'CORE OVERLOAD REVIVE (1x TEST)', '#00f5a0', () => {
        this.reviveUsed = true;
        this.shields = 1;
        // Clear inner ring threat on revive
        for (const b of this.blocks) {
          if (b.hp > 0 && b.dist < 190) {
            this.damageBlock(b, b.hp + 999, false);
          }
        }
        this.blocks = this.blocks.filter((b) => b.hp > 0);
        this.redrawBlocks();
        this.hideModal();
        this.phase = 'AIMING';
        this.refreshHUD();
        PlatformAdapter.gameplayStart();
      });
      items.push(reviveBtn);
    }

    const restartBtn = this.makeModalButton(0, 124, 'PLAY AGAIN', '#00f0ff', () => this.startNewRun());
    items.push(restartBtn);

    this.modalDynamic.add(items);
    this.modalContainer.setVisible(true);
  }

  makeModalButton(x, y, label, hexColor, onClick) {
    const btn = this.add.text(x, y, label, {
      fontSize: '18px',
      fontStyle: 'bold',
      color: hexColor,
      backgroundColor: '#132038',
      padding: { x: 24, y: 12 }
    }).setOrigin(0.5).setInteractive({ useHandCursor: true });

    btn.on('pointerdown', (p, lx, ly, e) => {
      e.stopPropagation();
      onClick();
    });
    return btn;
  }

  spawnFloatingText(x, y, msg, color) {
    if (this.floatingTexts.length > 28) return;
    const text = this.add.text(x, y, msg, {
      fontSize: '13px',
      fontStyle: 'bold',
      color
    }).setOrigin(0.5).setDepth(28);
    this.floatingTexts.push({ text, life: 0.42 });
  }

  redrawBlocks() {
    this.blockGraphics.clear();
    for (const b of this.blocks) {
      if (b.hp <= 0) continue;
      const style = BLOCK_STYLES[b.type];
      const cos = Math.cos(b.angle);
      const sin = Math.sin(b.angle);

      const corners = [
        { lx: -b.halfW, ly: -b.halfH },
        { lx: b.halfW, ly: -b.halfH },
        { lx: b.halfW, ly: b.halfH },
        { lx: -b.halfW, ly: b.halfH }
      ].map((c) => ({
        x: b.x + c.lx * cos - c.ly * sin,
        y: b.y + c.lx * sin + c.ly * cos
      }));

      this.blockGraphics.fillStyle(b.flashTimer > 0 ? COLORS.WHITE : style.fill, 0.94);
      this.blockGraphics.fillPoints(corners, true);
      this.blockGraphics.lineStyle(b.type === 'BOSS' ? 3 : 2, b.chilled ? COLORS.ICE_CRYO : style.stroke, 1);
      this.blockGraphics.strokePoints(corners, true, true);
    }
  }

  update(time, delta) {
    const dt = Math.min(delta, 33.33) / 1000;

    // Animate floating combat text
    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const ft = this.floatingTexts[i];
      ft.life -= dt;
      ft.text.y -= 28 * dt;
      ft.text.setAlpha(Math.max(0, ft.life / 0.42));
      if (ft.life <= 0) {
        ft.text.destroy();
        this.floatingTexts.splice(i, 1);
      }
    }

    // Magnetize XP shards into Core
    for (let i = this.xpOrbs.length - 1; i >= 0; i--) {
      const xo = this.xpOrbs[i];
      xo.age += dt;
      const s = xo.sprite;
      const dist = Math.hypot(s.x, s.y);
      const pullSpeed = 240 + xo.age * 720;
      if (dist <= pullSpeed * dt + ARENA.CORE_RADIUS * 0.5) {
        this.gainXP(xo.value);
        s.destroy();
        this.xpOrbs.splice(i, 1);
        this.refreshHUD();
      } else {
        s.x -= (s.x / dist) * pullSpeed * dt;
        s.y -= (s.y / dist) * pullSpeed * dt;
      }
    }

    // Lightning arc decay & block flash decay
    this.fxGraphics.clear();
    for (let i = this.lightningArcs.length - 1; i >= 0; i--) {
      const arc = this.lightningArcs[i];
      arc.life -= dt;
      if (arc.life <= 0) {
        this.lightningArcs.splice(i, 1);
      } else {
        this.fxGraphics.lineStyle(2.5, COLORS.CYAN_GLOW, arc.life / 0.14);
        this.fxGraphics.lineBetween(arc.x1, arc.y1, arc.x2, arc.y2);
      }
    }

    let needsRedraw = false;
    for (const b of this.blocks) {
      if (b.flashTimer > 0) {
        b.flashTimer -= dt;
        needsRedraw = true;
      }
    }

    if (this.phase === 'PAUSED' || this.phase === 'DRAFT' || this.phase === 'GAME_OVER') {
      if (needsRedraw) this.redrawBlocks();
      return;
    }

    if (this.phase === 'AIMING') {
      if (this.pendingDrafts > 0 && this.xpOrbs.length === 0) {
        this.openUpgradeDraft();
        return;
      }
      this.drawAimPreview();
      if (needsRedraw) this.redrawBlocks();
      return;
    }

    // FIRING phase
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
      const events = stepOrb(orb, scaledDt, this.arenaWalls, physicsCfg, this.blocks);

      for (const ev of events) {
        if (ev.type === 'WALL') {
          this.sparkEmitter.setParticleTint(COLORS.CYAN_GLOW);
          this.sparkEmitter.emitParticleAt(ev.x, ev.y, 3);
        } else if (ev.type === 'BLOCK') {
          this.handleBlockHit(orb, ev.block, ev.x, ev.y);
          needsRedraw = true;
        }
      }

      if (orb.state === 'RETURNED') {
        orb.sprite.destroy();
        this.orbs.splice(i, 1);
        continue;
      }

      orb.sprite.setPosition(orb.x, orb.y);
      orb.trail.push({ x: orb.x, y: orb.y });
      if (orb.trail.length > 7) orb.trail.shift();

      if (orb.trail.length > 1) {
        const trailColor = orb.isMini ? COLORS.MAGENTA_HAZARD : (orb.pierce ? COLORS.MINT_SHARD : COLORS.CYAN_GLOW);
        for (let t = 1; t < orb.trail.length; t++) {
          this.trailGraphics.lineStyle(3 * (t / orb.trail.length), trailColor, (t / orb.trail.length) * 0.45);
          this.trailGraphics.lineBetween(orb.trail[t - 1].x, orb.trail[t - 1].y, orb.trail[t].x, orb.trail[t].y);
        }
      }
    }

    // Prune dead blocks cleanly
    const aliveCountBefore = this.blocks.length;
    this.blocks = this.blocks.filter((b) => b.hp > 0);
    if (this.blocks.length !== aliveCountBefore || needsRedraw) {
      this.redrawBlocks();
      this.refreshHUD();
    }

    if (this.pendingShots === 0 && this.orbs.length === 0) {
      this.trailGraphics.clear();
      this.speedMultiplier = 1;

      if (this.pendingDrafts > 0) {
        this.openUpgradeDraft();
        this.advanceWave();
      } else {
        this.phase = 'AIMING';
        this.advanceWave();
      }
    }
  }

  applyCameraLayout() {
    const cam = this.cameras.main;
    const { width, height } = this.scale;
    const zoom = Math.min(width / ARENA.LOGICAL_DESIGN_SIZE, height / (ARENA.LOGICAL_DESIGN_SIZE + 80));
    cam.setZoom(Math.max(0.25, zoom));
    cam.centerOn(0, 0);
  }
}
