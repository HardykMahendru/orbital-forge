import { COLORS, ARENA, PHYSICS } from '../config/constants.js';
import { createSeededRng, getTodayKey } from '../config/meta.js';
import {
  buildArenaWalls,
  castRayToArena,
  stepOrb
} from '../physics/OrbPhysics.js';
import { generateWave, createBlock, resetBlockIdCounter } from '../systems/WaveSystem.js';
import { rollUpgradeChoices } from '../config/upgrades.js';
import { PlatformAdapter } from '../platform/PlatformAdapter.js';
import { SaveSystem } from '../systems/SaveSystem.js';
import { AudioSystem } from '../systems/AudioSystem.js';
import { ObjectPool } from '../systems/ObjectPool.js';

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

  create(data) {
    this.runMode = data?.mode === 'daily' ? 'daily' : 'standard';
    this.cameras.main.setBackgroundColor(COLORS.BG_DEEP);
    this.cameras.main.fadeIn(240, 7, 11, 20);
    AudioSystem.ensureContext();
    AudioSystem.startBGM();
    PlatformAdapter.setAdAudioHooks(
      () => AudioSystem.ctx?.suspend().catch(() => {}),
      () => { if (!SaveSystem.get().settings.muted) AudioSystem.ctx?.resume().catch(() => {}); }
    );

    const { vertices, walls } = buildArenaWalls(ARENA.SIDES, ARENA.OUTER_RADIUS);
    this.arenaVertices = vertices;
    this.arenaWalls = walls;

    this.initPools();
    this.drawStarfield();
    this.drawArenaBackdrop();
    this.createCoreVisuals();

    this.shieldGraphics = this.add.graphics().setDepth(8);
    this.blockGraphics = this.add.graphics().setDepth(9);
    this.fxGraphics = this.add.graphics().setDepth(18);
    this.trailGraphics = this.add.graphics().setDepth(12);
    this.aimGraphics = this.add.graphics().setDepth(22);

    this.sparkEmitter = this.add.particles(0, 0, 'spark-dot', {
      speed: { min: 80, max: 260 },
      scale: { start: 0.85, end: 0 },
      alpha: { start: 0.95, end: 0 },
      lifespan: 300,
      blendMode: 'ADD',
      emitting: false
    }).setDepth(26);

    this.createHUD();
    this.createModalOverlay();
    this.setupInput();
    this.applyCameraLayout();
    this.initOnboardingOverlay();

    this.scale.on('resize', this.applyCameraLayout, this);
    this.events.once('shutdown', () => {
      this.scale.off('resize', this.applyCameraLayout, this);
      this.orbPool.clear();
      this.xpPool.clear();
      this.ringPool.clear();
      this.textPool.clear();
    });

    this.startNewRun();
  }

  initPools() {
    this.orbPool = new ObjectPool(
      () => this.add.image(0, 0, 'orb-core').setBlendMode(Phaser.BlendModes.ADD),
      (s) => s.setActive(false).setVisible(false),
      90
    );

    this.xpPool = new ObjectPool(
      () => this.add.circle(0, 0, 4.5, COLORS.MINT_SHARD).setDepth(14),
      (s) => s.setActive(false).setVisible(false),
      80
    );

    this.ringPool = new ObjectPool(
      () => this.add.image(0, 0, 'shock-ring').setBlendMode(Phaser.BlendModes.ADD).setDepth(24),
      (s) => s.setActive(false).setVisible(false),
      32
    );

    this.textPool = new ObjectPool(
      () => this.add.text(0, 0, '', { fontSize: '18px', fontStyle: 'bold', color: '#ffffff' }).setOrigin(0.5).setDepth(28),
      (t) => t.setActive(false).setVisible(false),
      32
    );
  }

  drawStarfield() {
    const g = this.add.graphics().setDepth(0);
    for (let i = 0; i < 110; i++) {
      const x = Phaser.Math.Between(-950, 950);
      const y = Phaser.Math.Between(-950, 950);
      if (Math.hypot(x, y) < ARENA.OUTER_RADIUS + 18) continue;
      g.fillStyle(i % 6 === 0 ? COLORS.CYAN_GLOW : COLORS.WHITE, Phaser.Math.FloatBetween(0.15, 0.5));
      g.fillCircle(x, y, Math.random() < 0.2 ? 1.8 : 1.0);
    }
  }

  startNewRun() {
    resetBlockIdCounter();
    this.clearDynamicVisuals();

    this.rng = this.runMode === 'daily' ? createSeededRng(`orbital-forge-${getTodayKey()}`) : Math.random;
    this.equippedSkin = SaveSystem.getEquippedSkin();

    const bpDamageRank = SaveSystem.getBlueprintRank('reactor_dmg');
    const bpCapRank = SaveSystem.getBlueprintRank('extra_cap');
    const bpShieldRank = SaveSystem.getBlueprintRank('aegis_plate');
    const bpHarvestRank = SaveSystem.getBlueprintRank('shard_harvest');
    const bpCritRank = SaveSystem.getBlueprintRank('crit_matrix');

    this.phase = 'AIMING';
    this.pausedFromPhase = null;
    this.wave = 0;
    this.score = 0;
    this.kills = 0;
    this.starShards = 0;
    this.shields = 2 + bpShieldRank;
    this.reviveUsed = false;
    this.runRecorded = false;
    this.hitstopTimer = 0;
    this.comboCount = 0;

    this.level = 1;
    this.xp = 0;
    this.xpNext = 45;
    this.pendingDrafts = 0;

    this.mods = {
      orbCount: PHYSICS.INITIAL_ORB_COUNT + bpCapRank,
      damageMult: 1 + bpDamageRank * 0.12,
      lightningChains: 0,
      splitTrigger: 0,
      pierceLevel: 0,
      cryoPower: 0,
      critChance: 0.05 + bpCritRank * 0.05,
      bounceBonus: 0,
      xpMult: 1 + bpHarvestRank * 0.15,
      shardMult: (1 + bpHarvestRank * 0.15) * (this.runMode === 'daily' ? 1.5 : 1),
      stacks: {}
    };

    this.blocks = [];
    this.orbs = [];
    this.xpOrbs = [];
    this.lightningArcs = [];
    this.activeRings = [];
    this.floatingTexts = [];
    this.pendingShots = 0;
    this.shotTimerMs = 0;
    this.speedMultiplier = 1;
    this.aimDir = { x: 0, y: -1 };
    this.dragState = { active: false, pointerId: null, startX: 0, startY: 0, currX: 0, currY: 0, valid: false };

    this.hideModal();
    this.advanceWave();
    this.drawShieldArcs();
    this.refreshHUD();
    PlatformAdapter.gameplayStart();
  }

  clearDynamicVisuals() {
    if (this.activeRings) {
      this.activeRings.forEach((r) => {
        this.tweens.killTweensOf(r);
        this.ringPool.release(r);
      });
      this.activeRings = [];
    }
    if (this.blocks) this.blocks.forEach((b) => b.label?.destroy());
    if (this.orbs) this.orbs.forEach((o) => this.orbPool.release(o.sprite));
    if (this.xpOrbs) this.xpOrbs.forEach((x) => this.xpPool.release(x.sprite));
    if (this.floatingTexts) this.floatingTexts.forEach((ft) => this.textPool.release(ft.text));
    this.trailGraphics?.clear();
    this.fxGraphics?.clear();
    this.aimGraphics?.clear();
    this.lightningArcs = [];
  }

  drawArenaBackdrop() {
    const bg = this.add.graphics().setDepth(1);
    bg.fillStyle(COLORS.BG_ARENA, 0.94);
    bg.beginPath();
    this.arenaVertices.forEach((v, idx) => (idx === 0 ? bg.moveTo(v.x, v.y) : bg.lineTo(v.x, v.y)));
    bg.closePath();
    bg.fillPath();

    bg.lineStyle(1, COLORS.SLATE_LINE, 0.42);
    [150, 220, 290, 350].forEach((r) => bg.strokeCircle(0, 0, r));
    for (let i = 0; i < ARENA.SIDES; i++) {
      const angle = (i / ARENA.SIDES) * Math.PI * 2;
      bg.lineBetween(0, 0, Math.cos(angle) * ARENA.OUTER_RADIUS * 0.96, Math.sin(angle) * ARENA.OUTER_RADIUS * 0.96);
    }

    bg.lineStyle(12, COLORS.CYAN_GLOW, 0.08);
    bg.strokePoints(this.arenaVertices, true, true);
    bg.lineStyle(5, COLORS.CYAN_GLOW, 0.2);
    bg.strokePoints(this.arenaVertices, true, true);
    bg.lineStyle(2, COLORS.CYAN_GLOW, 0.92);
    bg.strokePoints(this.arenaVertices, true, true);

    bg.lineStyle(1.5, COLORS.CORE_GOLD, 0.22);
    bg.strokeCircle(0, 0, ARENA.CORE_SHIELD_RADIUS);
  }

  createCoreVisuals() {
    this.coreGlow = this.add.circle(0, 0, ARENA.CORE_RADIUS + 16, COLORS.CORE_GOLD, 0.18).setDepth(5);
    this.coreBody = this.add.circle(0, 0, ARENA.CORE_RADIUS, COLORS.CORE_GOLD, 0.88).setDepth(6);
    this.coreInner = this.add.circle(0, 0, ARENA.CORE_RADIUS * 0.48, COLORS.WHITE, 0.92).setDepth(7);
    this.coreLevelText = this.add.text(0, 0, 'LV 1', {
      fontSize: '18px',
      fontStyle: 'bold',
      color: '#070b14'
    }).setOrigin(0.5).setDepth(8);

    this.tweens.add({
      targets: this.coreGlow,
      scale: { from: 0.94, to: 1.16 },
      alpha: { from: 0.14, to: 0.3 },
      duration: 1300,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut'
    });
  }

  drawShieldArcs() {
    this.shieldGraphics.clear();
    if (this.shields <= 0) return;

    const r = ARENA.CORE_SHIELD_RADIUS;
    const count = this.shields;
    const gap = 0.22;
    const span = (Math.PI * 2) / count - gap;

    for (let i = 0; i < count; i++) {
      const start = i * ((Math.PI * 2) / count) - Math.PI / 2 + gap * 0.5;
      const end = start + span;
      this.shieldGraphics.lineStyle(8, COLORS.CORE_GOLD, 0.18);
      this.shieldGraphics.beginPath();
      this.shieldGraphics.arc(0, 0, r, start, end);
      this.shieldGraphics.strokePath();

      this.shieldGraphics.lineStyle(3, COLORS.CORE_GOLD, 0.9);
      this.shieldGraphics.beginPath();
      this.shieldGraphics.arc(0, 0, r, start, end);
      this.shieldGraphics.strokePath();
    }
  }

  createHUD() {
    this.add.rectangle(-ARENA.OUTER_RADIUS + 118, -ARENA.OUTER_RADIUS - 42, 236, 38, 0x0f1b33, 0.92)
      .setStrokeStyle(1, COLORS.SLATE_LINE)
      .setDepth(34);
    this.hudTopLeft = this.add.text(-ARENA.OUTER_RADIUS + 14, -ARENA.OUTER_RADIUS - 42, '', {
      fontSize: '18px',
      fontStyle: 'bold',
      color: '#ffffff'
    }).setOrigin(0, 0.5).setDepth(35);

    this.add.rectangle(0, -ARENA.OUTER_RADIUS - 42, 168, 38, 0x0f1b33, 0.92)
      .setStrokeStyle(1.5, this.runMode === 'daily' ? COLORS.MINT_SHARD : COLORS.CYAN_GLOW, 0.65)
      .setDepth(34);
    this.hudTopCenter = this.add.text(0, -ARENA.OUTER_RADIUS - 42, '', {
      fontSize: '18px',
      fontStyle: 'bold',
      color: this.runMode === 'daily' ? '#00f5a0' : '#00f0ff',
      letterSpacing: 1
    }).setOrigin(0.5).setDepth(35);

    this.muteHudBtn = this.add.text(ARENA.OUTER_RADIUS - 108, -ARENA.OUTER_RADIUS - 42, '', {
      fontSize: '18px',
      fontStyle: 'bold',
      color: '#00f5a0',
      backgroundColor: '#0f1b33',
      padding: { x: 12, y: 10 }
    }).setOrigin(1, 0.5).setDepth(35).setInteractive({ useHandCursor: true });

    this.muteHudBtn.on('pointerdown', (p, lx, ly, e) => {
      e.stopPropagation();
      const d = SaveSystem.get();
      d.settings.muted = !d.settings.muted;
      SaveSystem.save();
      AudioSystem.applySettings();
      if (!d.settings.muted) AudioSystem.playClick();
      this.refreshHUD();
    });

    this.pauseBtn = this.add.text(ARENA.OUTER_RADIUS - 4, -ARENA.OUTER_RADIUS - 42, 'II PAUSE', {
      fontSize: '17px',
      fontStyle: 'bold',
      color: '#e2e8f0',
      backgroundColor: '#0f1b33',
      padding: { x: 14, y: 10 }
    }).setOrigin(1, 0.5).setDepth(35).setInteractive({ useHandCursor: true });

    this.pauseBtn.on('pointerdown', (p, lx, ly, e) => {
      e.stopPropagation();
      AudioSystem.playClick();
      this.togglePause();
    });

    this.xpBarBg = this.add.rectangle(0, ARENA.OUTER_RADIUS + 26, 460, 12, 0x0f1b33)
      .setStrokeStyle(1, COLORS.SLATE_LINE)
      .setDepth(35);
    this.xpBarFill = this.add.rectangle(-230, ARENA.OUTER_RADIUS + 26, 460, 10, COLORS.MINT_SHARD)
      .setOrigin(0, 0.5)
      .setDepth(36);

    this.actionBtn = this.add.text(0, ARENA.OUTER_RADIUS + 62, '', {
      fontSize: '17px',
      fontStyle: 'bold',
      color: '#00f0ff',
      backgroundColor: '#0f1b33',
      padding: { x: 22, y: 10 }
    }).setOrigin(0.5).setDepth(35).setInteractive({ useHandCursor: true });

    this.actionBtn.on('pointerdown', (p, lx, ly, e) => {
      e.stopPropagation();
      if (this.phase === 'FIRING') {
        AudioSystem.playClick();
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
    this.modalBackdrop = this.add.rectangle(0, 0, 2200, 2200, 0x04070e, 0.84).setInteractive();
    this.modalContainer.add(this.modalBackdrop);
    this.modalDynamic = this.add.container(0, 0);
    this.modalContainer.add(this.modalDynamic);
  }

  hideModal() {
    this.modalDynamic.removeAll(true);
    this.modalContainer.setVisible(false);
  }

  refreshHUD() {
    const save = SaveSystem.get();
    const best = Math.max(this.score, save.highScore);
    this.hudTopLeft.setText(`SCORE ${this.score}  |  BEST ${best}`);
    this.hudTopCenter.setText(this.runMode === 'daily' ? `DAILY W${this.wave}` : `WAVE ${this.wave}`);
    this.coreLevelText.setText(`LV ${this.level}`);

    this.muteHudBtn.setText(save.settings.muted ? 'SFX OFF' : 'SFX ON');
    this.muteHudBtn.setColor(save.settings.muted ? '#ff2a85' : '#00f5a0');

    const xpRatio = Math.min(1, this.xp / this.xpNext);
    this.xpBarFill.setScale(Math.max(0, Math.min(1, xpRatio)), 1);

    if (this.phase === 'AIMING') {
      this.actionBtn.setText(`ORBS: ${this.mods.orbCount}  •  DMG: ${Math.round(PHYSICS.BASE_ORB_DAMAGE * this.mods.damageMult)}  •  DRAG TO FIRE`);
      this.actionBtn.setColor('#00f0ff');
    } else if (this.phase === 'FIRING') {
      this.actionBtn.setText(this.speedMultiplier > 1.5 ? '2.5x SPEED • TAP TO RECALL' : 'FAST FORWARD (2.5x)');
      this.actionBtn.setColor('#ffb703');
    }
  }

  checkAchievements() {
    const totalKillsNow = SaveSystem.get().totalKills + this.kills;
    if (totalKillsNow >= 10) this.tryUnlockAch('first_blood');
    if (this.wave >= 10) this.tryUnlockAch('wave_10');
    if (this.wave >= 15) this.tryUnlockAch('wave_15');
    if (this.mods.orbCount >= 14) this.tryUnlockAch('volley_14');
    if (this.score >= 5000) this.tryUnlockAch('score_5k');
  }

  tryUnlockAch(id) {
    const unlocked = SaveSystem.unlockAchievement(id);
    if (!unlocked) return;
    AudioSystem.playLevelUp();

    const banner = this.add.text(0, -ARENA.OUTER_RADIUS + 18, `ACHIEVEMENT: ${unlocked.name} (+${unlocked.reward} ♦)`, {
      fontSize: '17px',
      fontStyle: 'bold',
      color: '#070b14',
      backgroundColor: '#00f5a0',
      padding: { x: 16, y: 7 }
    }).setOrigin(0.5).setDepth(75).setAlpha(0);

    this.tweens.add({
      targets: banner,
      alpha: 1,
      y: -ARENA.OUTER_RADIUS + 38,
      duration: 240,
      hold: 1800,
      yoyo: true,
      onComplete: () => banner.destroy()
    });
  }

  setupInput() {
    this.input.mouse?.disableContextMenu();

    this.input.on('pointerdown', (pointer) => {
      AudioSystem.ensureContext();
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

    this.drawDottedLine(0, 0, hit1.x, hit1.y, this.equippedSkin.color, 0.85, 16);
    this.aimGraphics.lineStyle(2, hit1.type === 'BLOCK' ? COLORS.AMBER_HOT : this.equippedSkin.color, 0.95);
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
    this.comboCount = 0;
    this.aimDir = { x: dirX, y: dirY };
    this.pendingShots = this.mods.orbCount;
    this.shotTimerMs = 0;
    this.shotCounter = 0;

    AudioSystem.playLaunch();
    this.tweens.add({
      targets: [this.coreBody, this.coreInner],
      scale: { from: 1.16, to: 1 },
      duration: 160,
      ease: 'Back.easeOut'
    });

    this.refreshHUD();
    this.spawnSingleOrb();
  }

  spawnSingleOrb() {
    if (this.pendingShots <= 0) return;
    this.pendingShots -= 1;
    this.shotCounter += 1;

    const pierceModulo = this.mods.pierceLevel > 0 ? Math.max(1, 5 - this.mods.pierceLevel) : 0;
    const isPierce = pierceModulo > 0 && this.shotCounter % pierceModulo === 0;
    const orbColor = isPierce ? COLORS.MINT_SHARD : this.equippedSkin.color;

    const sprite = this.orbPool.acquire()
      .setPosition(0, 0)
      .setDepth(15)
      .setTint(orbColor)
      .setScale(0.72)
      .setActive(true)
      .setVisible(true);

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
    const sprite = this.orbPool.acquire()
      .setPosition(x, y)
      .setDepth(14)
      .setTint(COLORS.MAGENTA_HAZARD)
      .setScale(0.48)
      .setActive(true)
      .setVisible(true);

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

    for (const b of this.blocks) {
      if (b.hp > 0 && b.type === 'REPAIR') {
        const healAmt = Math.max(4, Math.round(b.maxHp * 0.08));
        for (const other of this.blocks) {
          if (other.hp <= 0) continue;
          const laneDiff = Math.abs(other.lane - b.lane);
          if (laneDiff <= 1 || laneDiff === ARENA.SIDES - 1) {
            other.hp = Math.min(other.maxHp, other.hp + healAmt);
            other.label?.setText(String(other.hp));
          }
        }
      }
    }

    const breachingBlocks = [];
    for (const b of this.blocks) {
      if (b.hp <= 0) continue;
      const step = b.chilled ? ARENA.ADVANCE_STEP * 0.5 : ARENA.ADVANCE_STEP;
      b.chilled = false;
      b.dist -= step;
      b.x = Math.cos(b.angle) * b.dist;
      b.y = Math.sin(b.angle) * b.dist;
      b.label?.setPosition(b.x, b.y);

      if (b.dist - b.halfW <= ARENA.CORE_SHIELD_RADIUS) {
        breachingBlocks.push(b);
      }
    }

    if (breachingBlocks.length > 0) {
      if (this.shields > 0) {
        this.shields -= 1;
        this.drawShieldArcs();
        this.triggerShieldShockwave(breachingBlocks);
      } else {
        this.triggerGameOver();
        return;
      }
    }

    const newBlocks = generateWave(this.wave, this.blocks, this.rng);
    for (const nb of newBlocks) {
      this.attachBlockLabel(nb);
      this.blocks.push(nb);
    }

    if (this.wave % 5 === 0) {
      this.spawnFloatingText(0, -ARENA.OUTER_RADIUS + 36, `WARNING: TITAN BOSS WAVE ${this.wave}`, '#ffb703');
    }

    this.checkAchievements();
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

  spawnShockwave(x, y, color, maxScale = 2.2) {
    const ring = this.ringPool.acquire()
      .setPosition(x, y)
      .setTint(color)
      .setScale(0.25)
      .setAlpha(0.85)
      .setActive(true)
      .setVisible(true);

    this.activeRings.push(ring);
    this.tweens.add({
      targets: ring,
      scale: maxScale,
      alpha: 0,
      duration: 320,
      ease: 'Cubic.easeOut',
      onComplete: () => {
        const idx = this.activeRings.indexOf(ring);
        if (idx !== -1) this.activeRings.splice(idx, 1);
        this.ringPool.release(ring);
      }
    });
  }

  doShake(duration, intensity) {
    if (SaveSystem.get().settings.shake) {
      this.cameras.main.shake(duration, intensity);
    }
  }

  triggerShieldShockwave(breachedList) {
    AudioSystem.playShieldBlast();
    this.doShake(240, 0.011);
    this.spawnShockwave(0, 0, COLORS.CORE_GOLD, 4.8);
    for (const b of breachedList) {
      this.damageBlock(b, b.hp + 999, false);
    }

    for (const b of this.blocks) {
      if (b.hp <= 0) continue;
      b.dist = Math.min(ARENA.SPAWN_RADIUS, b.dist + 44);
      b.x = Math.cos(b.angle) * b.dist;
      b.y = Math.sin(b.angle) * b.dist;
      b.label?.setPosition(b.x, b.y);
    }
    this.spawnFloatingText(0, -ARENA.CORE_SHIELD_RADIUS - 22, 'AEGIS SHOCKWAVE!', '#ffb703');
  }

  addShield(amount) {
    this.shields = Math.min(6, this.shields + amount);
    this.drawShieldArcs();
  }

  handleBlockHit(orb, block, hitX, hitY) {
    const baseDmg = PHYSICS.BASE_ORB_DAMAGE * this.mods.damageMult * (orb.isMini ? 0.55 : 1);
    const bounceMult = 1 + Math.min(1, orb.bounces * this.mods.bounceBonus);
    const isCrit = this.rng() < this.mods.critChance;
    let dmg = Math.round(baseDmg * bounceMult * (isCrit ? 2 : 1));

    if (block.type === 'ARMORED' && !isCrit) {
      dmg = Math.max(2, Math.round(dmg * 0.65));
    }

    if (this.mods.cryoPower > 0) block.chilled = true;
    AudioSystem.playBlockHit(this.comboCount++, isCrit);
    this.damageBlock(block, dmg, isCrit, hitX, hitY);

    if (this.mods.lightningChains > 0 && !orb.isMini) {
      const zapDmg = Math.max(3, Math.round(dmg * 0.55));
      const targets = this.blocks
        .filter((o) => o.hp > 0 && o.id !== block.id)
        .sort((a, c) => Math.hypot(a.x - block.x, a.y - block.y) - Math.hypot(c.x - block.x, c.y - block.y))
        .slice(0, this.mods.lightningChains);

      let prev = block;
      if (targets.length > 0) AudioSystem.playZap();
      for (const t of targets) {
        this.lightningArcs.push({ x1: prev.x, y1: prev.y, x2: t.x, y2: t.y, life: 0.14 });
        this.damageBlock(t, zapDmg, false, t.x, t.y);
        prev = t;
      }
    }

    if (this.mods.splitTrigger > 0 && !orb.isMini && orb.hits % this.mods.splitTrigger === 0 && this.orbs.length < 75) {
      const angle = Math.atan2(orb.vy, orb.vx) + (this.rng() > 0.5 ? 0.45 : -0.45);
      this.spawnMiniOrb(hitX, hitY, Math.cos(angle) * PHYSICS.ORB_SPEED * 1.05, Math.sin(angle) * PHYSICS.ORB_SPEED * 1.05);
    }
  }

  damageBlock(block, dmg, isCrit, fxX = block.x, fxY = block.y) {
    if (block.hp <= 0) return;
    block.hp -= dmg;
    block.flashTimer = 0.08;
    this.score += dmg;

    this.sparkEmitter.setParticleTint(isCrit ? COLORS.CORE_GOLD : this.equippedSkin.color);
    this.sparkEmitter.emitParticleAt(fxX, fxY, isCrit ? 9 : 4);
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
    const isBoss = block.type === 'BOSS';
    this.score += isBoss ? 250 : 25;
    this.starShards += Math.max(1, Math.round((isBoss ? 15 : 1) * this.mods.shardMult));

    AudioSystem.playBlockBreak(isBoss);
    const strokeColor = BLOCK_STYLES[block.type].stroke;
    this.sparkEmitter.setParticleTint(strokeColor);
    this.sparkEmitter.emitParticleAt(block.x, block.y, isBoss ? 28 : 12);
    this.spawnShockwave(block.x, block.y, strokeColor, isBoss ? 3.2 : 1.5);

    if (isBoss) {
      this.hitstopTimer = 0.032;
      this.doShake(200, 0.009);
      this.tryUnlockAch('boss_slayer');
      PlatformAdapter.happyTime();
    }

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

    const shardCount = isBoss ? 6 : 2;
    const xpPerShard = Math.round((isBoss ? 12 : 6) * this.mods.xpMult);
    for (let i = 0; i < shardCount; i++) {
      const sprite = this.xpPool.acquire()
        .setPosition(block.x + Phaser.Math.Between(-12, 12), block.y + Phaser.Math.Between(-12, 12))
        .setActive(true)
        .setVisible(true);
      this.xpOrbs.push({ sprite, value: xpPerShard, age: 0 });
    }
    this.checkAchievements();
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
    AudioSystem.playLevelUp();

    const choices = rollUpgradeChoices(this.mods, 3, this.rng);
    if (choices.length === 0) {
      this.score += 150;
      this.phase = 'AIMING';
      this.refreshHUD();
      return;
    }

    this.modalDynamic.removeAll(true);
    const title = this.add.text(0, -210, `CHOOSE 1 POWER-UP • LEVEL ${this.level}`, {
      fontSize: '26px',
      fontStyle: 'bold',
      color: '#00f0ff',
      letterSpacing: 1
    }).setOrigin(0.5);
    this.modalDynamic.add(title);

    choices.forEach((upg, idx) => {
      const cy = -80 + idx * 124;
      const cardContainer = this.add.container(0, cy).setScale(0.88).setAlpha(0);
      const stackNow = this.mods.stacks[upg.id] || 0;

      const card = this.add.rectangle(0, 0, 480, 102, 0x0f1b33, 0.98)
        .setStrokeStyle(2, Phaser.Display.Color.HexStringToColor(upg.color).color)
        .setInteractive({ useHandCursor: true });

      const tag = this.add.text(-216, -27, `[${upg.tag}]`, {
        fontSize: '17px',
        fontStyle: 'bold',
        color: upg.color
      }).setOrigin(0, 0.5);

      const rank = this.add.text(216, -27, `RANK ${stackNow + 1}/${upg.maxStacks}`, {
        fontSize: '17px',
        fontStyle: 'bold',
        color: '#94a3b8'
      }).setOrigin(1, 0.5);

      const name = this.add.text(-216, -1, upg.name, {
        fontSize: '20px',
        fontStyle: 'bold',
        color: '#ffffff'
      }).setOrigin(0, 0.5);

      const desc = this.add.text(-216, 27, upg.desc, {
        fontSize: '18px',
        color: '#cbd5e1'
      }).setOrigin(0, 0.5);

      card.on('pointerover', () => {
        card.setFillStyle(0x182b4f, 1);
        cardContainer.setScale(1.02);
      });
      card.on('pointerout', () => {
        card.setFillStyle(0x0f1b33, 0.98);
        cardContainer.setScale(1);
      });
      card.on('pointerdown', (p, lx, ly, e) => {
        e.stopPropagation();
        AudioSystem.playClick();
        this.mods.stacks[upg.id] = stackNow + 1;
        upg.apply(this.mods, this);
        this.checkAchievements();
        this.hideModal();
        if (this.pendingDrafts > 0) {
          this.openUpgradeDraft();
        } else {
          this.phase = 'AIMING';
          this.refreshHUD();
        }
      });

      cardContainer.add([card, tag, rank, name, desc]);
      this.modalDynamic.add(cardContainer);

      this.tweens.add({
        targets: cardContainer,
        scale: 1,
        alpha: 1,
        duration: 180,
        delay: idx * 55,
        ease: 'Back.easeOut'
      });
    });

    this.modalContainer.setVisible(true);
  }

  togglePause() {
    if (this.phase === 'DRAFT' || this.phase === 'GAME_OVER') return;
    if (this.phase === 'PAUSED') {
      this.hideModal();
      this.phase = this.pausedFromPhase || 'AIMING';
      this.pausedFromPhase = null;
      this.refreshHUD();
      return;
    }

    this.cancelAim();
    this.pausedFromPhase = this.phase;
    this.phase = 'PAUSED';
    this.modalDynamic.removeAll(true);

    const title = this.add.text(0, -175, 'FORGE PAUSED', {
      fontSize: '28px',
      fontStyle: 'bold',
      color: '#00f0ff',
      letterSpacing: 2
    }).setOrigin(0.5);

    const resumeBtn = this.makeModalButton(0, -90, 'RESUME', '#00f0ff', () => {
      AudioSystem.playClick();
      this.togglePause();
    });

    const s = SaveSystem.get().settings;
    const sfxBtn = this.makeModalButton(-115, -16, `SFX: ${Math.round(s.sfxVolume * 100)}%`, '#00f5a0', () => {
      const levels = [0, 0.35, 0.7, 1.0];
      const idx = levels.findIndex((v) => Math.abs(v - s.sfxVolume) < 0.12);
      s.sfxVolume = levels[(idx + 1) % levels.length];
      SaveSystem.save();
      AudioSystem.applySettings();
      AudioSystem.playClick();
      sfxBtn.setText(`SFX: ${Math.round(s.sfxVolume * 100)}%`);
    });

    const bgmBtn = this.makeModalButton(115, -16, `BGM: ${Math.round(s.bgmVolume * 100)}%`, '#00f5a0', () => {
      const levels = [0, 0.3, 0.6, 1.0];
      const idx = levels.findIndex((v) => Math.abs(v - s.bgmVolume) < 0.12);
      s.bgmVolume = levels[(idx + 1) % levels.length];
      SaveSystem.save();
      AudioSystem.applySettings();
      AudioSystem.playClick();
      bgmBtn.setText(`BGM: ${Math.round(s.bgmVolume * 100)}%`);
    });

    const restartBtn = this.makeModalButton(0, 62, 'RESTART RUN', '#ffb703', () => {
      AudioSystem.playClick();
      this.startNewRun();
    });
    const menuBtn = this.makeModalButton(0, 136, 'MAIN MENU', '#94a3b8', () => {
      AudioSystem.playClick();
      this.exitToMenu();
    });

    this.modalDynamic.add([title, resumeBtn, sfxBtn, bgmBtn, restartBtn, menuBtn]);
    this.modalContainer.setVisible(true);
  }

  exitToMenu() {
    this.cameras.main.fadeOut(200, 7, 11, 20);
    this.cameras.main.once('camerafadeoutcomplete', () => {
      this.scene.start('MenuScene');
    });
  }

  triggerGameOver() {
    this.phase = 'GAME_OVER';
    this.cancelAim();
    AudioSystem.playGameOver();
    PlatformAdapter.gameplayStop();

    if (!this.runRecorded) {
      this.runRecorded = true;
      SaveSystem.recordRun({
        score: this.score,
        wave: this.wave,
        kills: this.kills,
        shardsEarned: this.starShards,
        mode: this.runMode
      });
    }

    this.modalDynamic.removeAll(true);
    const title = this.add.text(0, -165, 'CORE BREACHED', {
      fontSize: '34px',
      fontStyle: 'bold',
      color: '#ff2a85',
      letterSpacing: 2
    }).setOrigin(0.5);

    const save = SaveSystem.get();
    const stats = this.add.text(
      0,
      -70,
      `WAVE REACHED: ${this.wave}  (BEST ${save.bestWave})\nFINAL SCORE: ${this.score}  (BEST ${save.highScore})\nSHATTERED: ${this.kills}   •   STAR SHARDS: +${this.starShards}`,
      { fontSize: '17px', color: '#e2e8f0', align: 'center', lineSpacing: 9 }
    ).setOrigin(0.5);

    const items = [title, stats];

    if (!this.reviveUsed) {
      const reviveBtn = this.makeModalButton(0, 34, 'CORE OVERLOAD REVIVE (1x)', '#00f5a0', () => {
        AudioSystem.playShieldBlast();
        this.reviveUsed = true;
        this.shields = 1;
        this.drawShieldArcs();
        this.spawnShockwave(0, 0, COLORS.MINT_SHARD, 5.2);
        for (const b of this.blocks) {
          if (b.hp > 0 && b.dist < 195) {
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

    items.push(this.makeModalButton(0, 108, 'PLAY AGAIN', '#00f0ff', () => {
      AudioSystem.playClick();
      this.startNewRun();
    }));
    items.push(this.makeModalButton(0, 180, 'MAIN MENU', '#94a3b8', () => {
      AudioSystem.playClick();
      this.exitToMenu();
    }));

    this.modalDynamic.add(items);
    this.modalContainer.setVisible(true);
  }

  makeModalButton(x, y, label, hexColor, onClick) {
    const btn = this.add.text(x, y, label, {
      fontSize: '17px',
      fontStyle: 'bold',
      color: hexColor,
      backgroundColor: '#132038',
      padding: { x: 20, y: 12 }
    }).setOrigin(0.5).setInteractive({ useHandCursor: true });

    btn.on('pointerover', () => btn.setScale(1.04));
    btn.on('pointerout', () => btn.setScale(1));
    btn.on('pointerdown', (p, lx, ly, e) => {
      e.stopPropagation();
      onClick();
    });
    return btn;
  }

  spawnFloatingText(x, y, msg, color) {
    if (this.floatingTexts.length > 22) return;
    const text = this.textPool.acquire()
      .setPosition(x, y)
      .setText(msg)
      .setColor(color)
      .setAlpha(1)
      .setActive(true)
      .setVisible(true);
    this.floatingTexts.push({ text, life: 0.42 });
  }

  redrawBlocks() {
    const g = this.blockGraphics;
    g.clear();

    for (const b of this.blocks) {
      if (b.hp <= 0) continue;
      const style = BLOCK_STYLES[b.type];
      const dist = Math.hypot(b.x, b.y) || 1;
      const fx = -b.x / dist;
      const fy = -b.y / dist;
      const rx = -fy;
      const ry = fx;

      // Balanced radius prevents squashed/clanky wide-box proportions
      const R = (b.halfW + b.halfH) * 0.62;
      const pt = (s, f) => ({
        x: b.x + s * R * rx + f * R * fx,
        y: b.y + s * R * ry + f * R * fy
      });

      const stroke = b.chilled ? COLORS.ICE_CRYO : style.stroke;
      const coreFill = b.flashTimer > 0 ? COLORS.WHITE : 0x09111f;
      const wingFill = b.flashTimer > 0 ? COLORS.WHITE : style.fill;
      const drawPoly = (pts, fill, alpha = 0.95, lineW = 2) => {
        g.fillStyle(fill, alpha);
        g.fillPoints(pts, true);
        g.lineStyle(lineW + 3.5, stroke, 0.14);
        g.strokePoints(pts, true, true);
        g.lineStyle(lineW, stroke, 0.95);
        g.strokePoints(pts, true, true);
      };

      const drawAngryEyes = (eyeColor, size = 1) => {
        const lEye = [
          pt(-0.56, 0.56),
          pt(-0.22, 0.44),
          pt(-0.48, 0.68)
        ];
        const rEye = [
          pt(0.56, 0.56),
          pt(0.22, 0.44),
          pt(0.48, 0.68)
        ];
        g.fillStyle(eyeColor, 1);
        g.fillPoints(lEye, true);
        g.fillPoints(rEye, true);
        if (size > 1) {
          const gL = pt(-0.38, 0.56), gR = pt(0.38, 0.56);
          g.fillStyle(COLORS.WHITE, 0.7);
          g.fillCircle(gL.x, gL.y, 1.6 * size);
          g.fillCircle(gR.x, gR.y, 1.6 * size);
        }
      };

      if (b.type === "ARMORED") {
        // Heavy Oni Mech: thick side pauldrons + curved bull horns + glowing amber visor
        const leftWing = [pt(-0.75, 0.35), pt(-1.26, -0.15), pt(-1.05, -0.82), pt(-0.55, -0.58)];
        const rightWing = [pt(0.75, 0.35), pt(1.26, -0.15), pt(1.05, -0.82), pt(0.55, -0.58)];
        const leftHorn = [pt(-0.52, 0.62), pt(-0.92, 0.92), pt(-0.58, 1.24), pt(-0.28, 0.78)];
        const rightHorn = [pt(0.52, 0.62), pt(0.92, 0.92), pt(0.58, 1.24), pt(0.28, 0.78)];
        drawPoly(leftWing, wingFill, 0.95, 2);
        drawPoly(rightWing, wingFill, 0.95, 2);
        drawPoly(leftHorn, COLORS.AMBER_HOT, 0.9, 1.8);
        drawPoly(rightHorn, COLORS.AMBER_HOT, 0.9, 1.8);

        g.fillStyle(coreFill, 0.98);
        g.fillCircle(b.x, b.y, R * 0.84);
        g.lineStyle(6, stroke, 0.16);
        g.strokeCircle(b.x, b.y, R * 0.84);
        g.lineStyle(2.6, stroke, 1);
        g.strokeCircle(b.x, b.y, R * 0.84);

        // Glowing armored brow visor
        const visor = [pt(-0.58, 0.62), pt(0, 0.45), pt(0.58, 0.62), pt(0.45, 0.74), pt(0, 0.58), pt(-0.45, 0.74)];
        g.fillStyle(COLORS.AMBER_HOT, 1);
        g.fillPoints(visor, true);
      } else if (b.type === "SPLITTER") {
        // Venom Arachnid: sleek dark orb + 4 sharp scythe legs + magenta compound eyes
        const legs = [
          [pt(-0.55, 0.25), pt(-1.22, 0.58), pt(-0.95, 0.98), pt(-0.42, 0.52)],
          [pt(0.55, 0.25), pt(1.22, 0.58), pt(0.95, 0.98), pt(0.42, 0.52)],
          [pt(-0.58, -0.22), pt(-1.24, -0.45), pt(-0.92, -0.92), pt(-0.38, -0.52)],
          [pt(0.58, -0.22), pt(1.24, -0.45), pt(0.92, -0.92), pt(0.38, -0.52)]
        ];
        legs.forEach((leg) => drawPoly(leg, wingFill, 0.92, 1.8));

        g.fillStyle(coreFill, 0.98);
        g.fillCircle(b.x, b.y, R * 0.74);
        g.lineStyle(6, stroke, 0.18);
        g.strokeCircle(b.x, b.y, R * 0.74);
        g.lineStyle(2.2, stroke, 1);
        g.strokeCircle(b.x, b.y, R * 0.74);

        drawAngryEyes(COLORS.MAGENTA_HAZARD, 1.1);
        const sL = pt(-0.98, 0.04), sR = pt(0.98, 0.04);
        g.fillStyle(COLORS.MAGENTA_HAZARD, 0.9);
        g.fillCircle(sL.x, sL.y, 2.8);
        g.fillCircle(sR.x, sR.y, 2.8);
      } else if (b.type === "REPAIR") {
        // Phantom Wraith: dark sphere + detached crescent blades + glowing mint cyclops eye
        const lBlade = [pt(-0.92, 0.65), pt(-1.26, 0.0), pt(-0.92, -0.78), pt(-0.78, -0.1)];
        const rBlade = [pt(0.92, 0.65), pt(1.26, 0.0), pt(0.92, -0.78), pt(0.78, -0.1)];
        drawPoly(lBlade, wingFill, 0.92, 1.8);
        drawPoly(rBlade, wingFill, 0.92, 1.8);

        g.fillStyle(coreFill, 0.98);
        g.fillCircle(b.x, b.y, R * 0.76);
        g.lineStyle(5, COLORS.MINT_SHARD, 0.18);
        g.strokeCircle(b.x, b.y, R * 0.76);
        g.lineStyle(2, stroke, 1);
        g.strokeCircle(b.x, b.y, R * 0.76);

        const eye = pt(0, 0.54);
        g.fillStyle(COLORS.MINT_SHARD, 1);
        g.fillCircle(eye.x, eye.y, 4);
        g.fillStyle(COLORS.WHITE, 0.9);
        g.fillCircle(eye.x, eye.y, 1.6);
      } else if (b.type === "BOSS") {
        // Overlord Leviathan: sweeping demon wings + massive mandibles + dragon eyes
        const lWing = [pt(-0.65, 0.45), pt(-1.42, 0.05), pt(-1.25, -0.88), pt(-0.55, -0.45)];
        const rWing = [pt(0.65, 0.45), pt(1.42, 0.05), pt(1.25, -0.88), pt(0.55, -0.45)];
        const lHorn = [pt(-0.48, 0.68), pt(-0.85, 1.12), pt(-0.42, 1.38), pt(-0.22, 0.85)];
        const rHorn = [pt(0.48, 0.68), pt(0.85, 1.12), pt(0.42, 1.38), pt(0.22, 0.85)];
        drawPoly(lWing, wingFill, 0.95, 2.5);
        drawPoly(rWing, wingFill, 0.95, 2.5);
        drawPoly(lHorn, COLORS.MAGENTA_HAZARD, 0.92, 2);
        drawPoly(rHorn, COLORS.MAGENTA_HAZARD, 0.92, 2);

        g.fillStyle(coreFill, 0.98);
        g.fillCircle(b.x, b.y, R * 0.88);
        g.lineStyle(8, stroke, 0.2);
        g.strokeCircle(b.x, b.y, R * 0.88);
        g.lineStyle(3.2, stroke, 1);
        g.strokeCircle(b.x, b.y, R * 0.88);
        g.lineStyle(1.5, COLORS.CORE_GOLD, 0.55);
        g.strokeCircle(b.x, b.y, R * 1.05);

        drawAngryEyes(COLORS.CORE_GOLD, 1.45);
      } else {
        // STANDARD: Void Viper — sleek dark fighter orb + swept wings + forward horns + crimson eyes
        const lWing = [pt(-0.58, 0.25), pt(-1.24, -0.32), pt(-0.98, -0.85), pt(-0.45, -0.48)];
        const rWing = [pt(0.58, 0.25), pt(1.24, -0.32), pt(0.98, -0.85), pt(0.45, -0.48)];
        const lHorn = [pt(-0.42, 0.66), pt(-0.62, 1.16), pt(-0.18, 0.78)];
        const rHorn = [pt(0.42, 0.66), pt(0.62, 1.16), pt(0.18, 0.78)];
        drawPoly(lWing, wingFill, 0.94, 1.8);
        drawPoly(rWing, wingFill, 0.94, 1.8);
        drawPoly(lHorn, wingFill, 0.95, 1.8);
        drawPoly(rHorn, wingFill, 0.95, 1.8);

        g.fillStyle(coreFill, 0.98);
        g.fillCircle(b.x, b.y, R * 0.76);
        g.lineStyle(5.5, stroke, 0.16);
        g.strokeCircle(b.x, b.y, R * 0.76);
        g.lineStyle(2.1, stroke, 1);
        g.strokeCircle(b.x, b.y, R * 0.76);

        drawAngryEyes(COLORS.MAGENTA_HAZARD, 1);
      }
    }
  }

  update(time, delta) {
    const clampedDeltaMs = Math.min(delta, 33.33);
    const dt = clampedDeltaMs / 1000;

    if (this.hitstopTimer > 0) {
      this.hitstopTimer -= dt;
      return;
    }

    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const ft = this.floatingTexts[i];
      ft.life -= dt;
      ft.text.y -= 28 * dt;
      ft.text.setAlpha(Math.max(0, ft.life / 0.42));
      if (ft.life <= 0) {
        this.textPool.release(ft.text);
        this.floatingTexts.splice(i, 1);
      }
    }

    for (let i = this.xpOrbs.length - 1; i >= 0; i--) {
      const xo = this.xpOrbs[i];
      xo.age += dt;
      const s = xo.sprite;
      const dist = Math.hypot(s.x, s.y);
      const pullSpeed = 240 + xo.age * 720;
      if (dist <= pullSpeed * dt + ARENA.CORE_RADIUS * 0.5) {
        AudioSystem.playXP();
        this.gainXP(xo.value);
        this.xpPool.release(s);
        this.xpOrbs.splice(i, 1);
        this.refreshHUD();
      } else {
        s.x -= (s.x / dist) * pullSpeed * dt;
        s.y -= (s.y / dist) * pullSpeed * dt;
      }
    }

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

    const scaledDt = dt * this.speedMultiplier;

    if (this.pendingShots > 0) {
      this.shotTimerMs += clampedDeltaMs * this.speedMultiplier;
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
          AudioSystem.playWallHit();
          this.sparkEmitter.setParticleTint(this.equippedSkin.color);
          this.sparkEmitter.emitParticleAt(ev.x, ev.y, 3);
        } else if (ev.type === 'BLOCK') {
          this.handleBlockHit(orb, ev.block, ev.x, ev.y);
          needsRedraw = true;
        }
      }

      if (orb.state === 'RETURNED') {
        this.orbPool.release(orb.sprite);
        this.orbs.splice(i, 1);
        continue;
      }

      orb.sprite.setPosition(orb.x, orb.y);
      orb.trail.push({ x: orb.x, y: orb.y });
      if (orb.trail.length > 6) orb.trail.shift();

      if (orb.trail.length > 1) {
        const trailColor = orb.isMini ? COLORS.MAGENTA_HAZARD : (orb.pierce ? COLORS.MINT_SHARD : this.equippedSkin.color);
        for (let t = 1; t < orb.trail.length; t++) {
          this.trailGraphics.lineStyle(3 * (t / orb.trail.length), trailColor, (t / orb.trail.length) * 0.45);
          this.trailGraphics.lineBetween(orb.trail[t - 1].x, orb.trail[t - 1].y, orb.trail[t].x, orb.trail[t].y);
        }
      }
    }

    const aliveCountBefore = this.blocks.length;
    this.blocks = this.blocks.filter((b) => b.hp > 0);
    if (this.blocks.length !== aliveCountBefore || needsRedraw) {
      this.redrawBlocks();
      this.refreshHUD();
    }

    if (this.pendingShots === 0 && this.orbs.length === 0) {
      this.trailGraphics.clear();
      this.speedMultiplier = 1;
      this.advanceWave();
      if (this.phase !== 'GAME_OVER') {
        if (this.pendingDrafts > 0) {
          this.openUpgradeDraft();
        } else {
          this.phase = 'AIMING';
          this.refreshHUD();
        }
      }
    }
  }

  applyCameraLayout() {
    const cam = this.cameras.main;
    const { width, height } = this.scale;
    const zoom = Math.min(width / ARENA.LOGICAL_DESIGN_SIZE, height / (ARENA.LOGICAL_DESIGN_SIZE + 120));
    cam.setZoom(Math.max(0.25, zoom));
    cam.centerOn(0, 0);
  }

  initOnboardingOverlay() {
    const cam = this.cameras.main;
    const container = this.add.container(0, 0).setDepth(45);
    let dismissed = false;
    let sawAiming = this.phase === "AIMING";
    let startWx = 0;
    let startWy = 0;
    let tracking = false;

    const coreBadge = this.add.text(0, -58, "PROTECT CORE", {
      fontSize: "15px", fontStyle: "bold", color: "#ffb703",
      backgroundColor: "#070b14cc", padding: { x: 8, y: 4 }
    }).setOrigin(0.5);

    const blockBadge = this.add.text(0, -245, "▼ BREAK BLOCKS BEFORE THEY REACH CENTER ▼", {
      fontSize: "14px", fontStyle: "bold", color: "#38bdf8",
      backgroundColor: "#070b14cc", padding: { x: 8, y: 4 }
    }).setOrigin(0.5);

    const dragLabel = this.add.text(0, 232, "DRAG BACK & RELEASE TO SHOOT", {
      fontSize: "16px", fontStyle: "bold", color: "#00f0ff",
      backgroundColor: "#070b14dd", padding: { x: 10, y: 5 }
    }).setOrigin(0.5);

    const handDot = this.add.circle(0, 125, 13, 0x00f0ff, 0.9);
    const arrowG = this.add.graphics();
    arrowG.lineStyle(3, 0x00f0ff, 0.75);
    arrowG.lineBetween(0, 110, 0, 45);
    arrowG.lineBetween(-10, 60, 0, 45);
    arrowG.lineBetween(10, 60, 0, 45);

    container.add([arrowG, handDot, coreBadge, blockBadge, dragLabel]);

    const handTween = this.tweens.add({
      targets: handDot,
      y: 198,
      alpha: 0.35,
      duration: 950,
      repeat: -1,
      ease: "Cubic.easeOut"
    });

    const tapToast = this.add.text(0, 0, "Pull back like a slingshot!", {
      fontSize: "16px", fontStyle: "bold", color: "#ffffff",
      backgroundColor: "#ff2a85ee", padding: { x: 10, y: 6 }
    }).setOrigin(0.5).setDepth(46).setAlpha(0);

    let toastTween = null;

    const cleanupListeners = () => {
      this.events.off("update", onUpdate);
      this.input.off("pointerdown", onDown);
      this.input.off("pointermove", onMove);
      this.input.off("pointerup", onUp);
    };

    const dismiss = () => {
      if (dismissed) return;
      dismissed = true;
      handTween.stop();
      cleanupListeners();
      this.tweens.add({
        targets: container,
        alpha: 0,
        duration: 220,
        onComplete: () => container.destroy()
      });
    };

    const onUpdate = () => {
      if (dismissed) return;
      if (this.phase === "AIMING") sawAiming = true;
      if (
        (sawAiming && this.phase !== "AIMING") ||
        (this.orbs && this.orbs.length > 0) ||
        (this.pendingShots && this.pendingShots > 0) ||
        (typeof this.wave === "number" && this.wave > 1)
      ) {
        dismiss();
      }
    };

    const onDown = (p) => {
      if (dismissed || this.phase !== "AIMING") return;
      const w = cam.getWorldPoint(p.x, p.y);
      startWx = w.x;
      startWy = w.y;
      tracking = true;
    };

    const onMove = (p) => {
      if (!tracking || dismissed) return;
      const w = cam.getWorldPoint(p.x, p.y);
      if (Math.hypot(w.x - startWx, w.y - startWy) >= 24) {
        dismiss();
      }
    };

    const onUp = (p) => {
      if (!tracking) return;
      tracking = false;
      if (dismissed) return;
      const w = cam.getWorldPoint(p.x, p.y);
      if (Math.hypot(w.x - startWx, w.y - startWy) >= 24 || this.phase !== "AIMING") {
        dismiss();
      } else if (Math.hypot(w.x, w.y) < 350) {
        tapToast.setPosition(
          Math.max(-230, Math.min(230, w.x)),
          Math.max(-280, Math.min(280, w.y - 45))
        );
        tapToast.setAlpha(1);
        if (toastTween) toastTween.stop();
        toastTween = this.tweens.add({
          targets: tapToast,
          alpha: 0,
          y: tapToast.y - 18,
          duration: 1300,
          delay: 350
        });
      }
    };

    this.events.on("update", onUpdate);
    this.input.on("pointerdown", onDown);
    this.input.on("pointermove", onMove);
    this.input.on("pointerup", onUp);
    this.events.once("shutdown", () => {
      handTween.stop();
      if (toastTween) toastTween.stop();
      cleanupListeners();
    });
  }
}
