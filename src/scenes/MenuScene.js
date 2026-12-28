import { COLORS, ARENA, GAME_VERSION } from '../config/constants.js';
import { getTodayKey } from '../config/meta.js';
import { buildArenaWalls } from '../physics/OrbPhysics.js';
import { SaveSystem } from '../systems/SaveSystem.js';
import { AudioSystem } from '../systems/AudioSystem.js';

export class MenuScene extends Phaser.Scene {
  constructor() {
    super('MenuScene');
  }

  create() {
    this.cameras.main.setBackgroundColor(COLORS.BG_DEEP);
    this.cameras.main.fadeIn(280, 7, 11, 20);

    this.input.once('pointerdown', () => {
      AudioSystem.ensureContext();
      AudioSystem.startBGM();
    });

    this.createStarfield();
    this.createAnimatedReactor();
    this.createMenuUI();

    this.input.keyboard?.once('keydown-ENTER', () => this.launchMode('standard'));
    this.add.text(385, 405, GAME_VERSION, {
      fontSize: '14px',
      fontStyle: 'bold',
      color: '#64748b'
    }).setOrigin(1, 0.5).setDepth(20);

    this.applyCameraLayout();
    this.scale.on('resize', this.applyCameraLayout, this);
    this.events.once('shutdown', () => this.scale.off('resize', this.applyCameraLayout, this));
  }

  createStarfield() {
    const g = this.add.graphics().setDepth(0);
    for (let i = 0; i < 110; i++) {
      const x = Phaser.Math.Between(-900, 900);
      const y = Phaser.Math.Between(-900, 900);
      const r = Math.random() < 0.2 ? 1.8 : 1.0;
      const alpha = Phaser.Math.FloatBetween(0.15, 0.55);
      g.fillStyle(i % 5 === 0 ? COLORS.CYAN_GLOW : COLORS.WHITE, alpha);
      g.fillCircle(x, y, r);
    }
  }

  createAnimatedReactor() {
    const { vertices } = buildArenaWalls(ARENA.SIDES, 290);
    this.reactorContainer = this.add.container(0, -10).setDepth(2);

    const g = this.add.graphics();
    g.lineStyle(6, COLORS.CYAN_GLOW, 0.08);
    g.strokePoints(vertices, true, true);
    g.lineStyle(1.5, COLORS.CYAN_GLOW, 0.35);
    g.strokePoints(vertices, true, true);
    g.lineStyle(1, COLORS.SLATE_LINE, 0.5);
    g.strokeCircle(0, 0, 210);
    g.strokeCircle(0, 0, 140);
    this.reactorContainer.add(g);

    const skinColor = SaveSystem.getEquippedSkin().color;
    for (let i = 0; i < 3; i++) {
      const ang = (i / 3) * Math.PI * 2;
      const orb = this.add.image(Math.cos(ang) * 210, Math.sin(ang) * 210, 'orb-core')
        .setBlendMode(Phaser.BlendModes.ADD)
        .setTint(skinColor)
        .setScale(0.75)
        .setAlpha(0.8);
      this.reactorContainer.add(orb);
    }
  }

  createMenuUI() {
    const save = SaveSystem.get();
    const today = getTodayKey();
    const dailyScore = save.dailyBest.date === today ? save.dailyBest.score : 0;

    this.add.text(0, -280, 'PROTOCOL // 12-SECTOR DEFENSE', {
      fontSize: '15px',
      fontStyle: 'bold',
      color: '#00f0ff',
      letterSpacing: 3
    }).setOrigin(0.5).setDepth(10);

    const title = this.add.text(0, -218, 'ORBITAL\nFORGE', {
      fontSize: '60px',
      fontStyle: 'bold',
      color: '#ffffff',
      align: 'center',
      lineSpacing: -6
    }).setOrigin(0.5).setDepth(10);
    title.setShadow(0, 0, '#00f0ff', 14, false, true);

    this.add.rectangle(0, -118, 420, 42, 0x0f1b33, 0.9)
      .setStrokeStyle(1.5, COLORS.SLATE_LINE)
      .setDepth(10);

    this.add.text(
      0,
      -118,
      `BEST WAVE: ${save.bestWave}   •   HIGH SCORE: ${save.highScore}   •   ♦ ${save.starShards}`,
      { fontSize: '15px', fontStyle: 'bold', color: '#ffb703' }
    ).setOrigin(0.5).setDepth(11);

    // Primary CTA
    const playBg = this.add.rectangle(0, -40, 320, 58, 0x00f0ff, 0.16)
      .setStrokeStyle(2.5, COLORS.CYAN_GLOW)
      .setDepth(10)
      .setInteractive({ useHandCursor: true });

    const playLabel = this.add.text(0, -40, 'PLAY', {
      fontSize: '23px',
      fontStyle: 'bold',
      color: '#00f0ff',
      letterSpacing: 2
    }).setOrigin(0.5).setDepth(11);

    playBg.on('pointerover', () => {
      playBg.setFillStyle(0x00f0ff, 0.3);
      this.tweens.add({ targets: [playBg, playLabel], scale: 1.04, duration: 100 });
    });
    playBg.on('pointerout', () => {
      playBg.setFillStyle(0x00f0ff, 0.16);
      this.tweens.add({ targets: [playBg, playLabel], scale: 1, duration: 100 });
    });
    playBg.on('pointerdown', () => this.launchMode('standard'));

    // Secondary action row: Daily Protocol + Forge Hangar
    const dailyBg = this.add.rectangle(-108, 36, 198, 48, 0x00f5a0, 0.12)
      .setStrokeStyle(1.5, COLORS.MINT_SHARD)
      .setDepth(10)
      .setInteractive({ useHandCursor: true });
    this.add.text(-108, 28, 'DAILY CHALLENGE', {
      fontSize: '16px',
      fontStyle: 'bold',
      color: '#00f5a0'
    }).setOrigin(0.5).setDepth(11);
    this.add.text(-108, 46, `1.5x ♦  •  BEST ${dailyScore}`, {
      fontSize: '15px',
      color: '#cbd5e1'
    }).setOrigin(0.5).setDepth(11);

    dailyBg.on('pointerdown', () => this.launchMode('daily'));

    const hangarBg = this.add.rectangle(108, 36, 198, 48, 0xffb703, 0.12)
      .setStrokeStyle(1.5, COLORS.CORE_GOLD)
      .setDepth(10)
      .setInteractive({ useHandCursor: true });
    this.add.text(108, 28, 'UPGRADES', {
      fontSize: '16px',
      fontStyle: 'bold',
      color: '#ffb703'
    }).setOrigin(0.5).setDepth(11);
    this.add.text(108, 46, `POWER-UPS & SKINS`, {
      fontSize: '15px',
      color: '#cbd5e1'
    }).setOrigin(0.5).setDepth(11);

    hangarBg.on('pointerdown', () => {
      AudioSystem.ensureContext();
      AudioSystem.startBGM();
      AudioSystem.playClick();
      this.cameras.main.fadeOut(180, 7, 11, 20);
      this.cameras.main.once('camerafadeoutcomplete', () => {
        this.scene.start('HangarScene');
      });
    });

    // Settings row
    this.shakeBtn = this.makeToggleBtn(-165, 108, () => {
      const d = SaveSystem.get();
      d.settings.shake = !d.settings.shake;
      SaveSystem.save();
      AudioSystem.playClick();
      this.refreshSettingsButtons();
    });

    this.muteBtn = this.makeToggleBtn(0, 108, () => {
      const d = SaveSystem.get();
      d.settings.muted = !d.settings.muted;
      SaveSystem.save();
      AudioSystem.applySettings();
      if (!d.settings.muted) AudioSystem.playClick();
      this.refreshSettingsButtons();
    });

    this.bgmBtn = this.makeToggleBtn(165, 108, () => {
      const d = SaveSystem.get();
      const levels = [0, 0.3, 0.6, 1.0];
      const idx = levels.findIndex((v) => Math.abs(v - d.settings.bgmVolume) < 0.12);
      d.settings.bgmVolume = levels[(idx + 1) % levels.length];
      SaveSystem.save();
      AudioSystem.applySettings();
      AudioSystem.playClick();
      this.refreshSettingsButtons();
    });

    this.refreshSettingsButtons();

    this.add.rectangle(0, 224, 520, 92, 0x0b1221, 0.88)
      .setStrokeStyle(1, COLORS.SLATE_LINE)
      .setDepth(10);

    const steps = [
      { x: -170, num: '01  DRAG', desc: 'Pull back anywhere\nto aim bank shots' },
      { x: 0, num: '02  SHATTER', desc: 'Break monoliths &\ncollect XP shards' },
      { x: 170, num: '03  FORGE', desc: 'Spend Star Shards in\nHangar for upgrades' }
    ];

    steps.forEach((s) => {
      this.add.text(s.x, 203, s.num, {
        fontSize: '15px',
        fontStyle: 'bold',
        color: '#00f5a0'
      }).setOrigin(0.5).setDepth(11);

      this.add.text(s.x, 234, s.desc, {
        fontSize: '16px',
        color: '#94a3b8',
        align: 'center'
      }).setOrigin(0.5).setDepth(11);
    });
  }

  launchMode(mode) {
    AudioSystem.ensureContext();
    AudioSystem.startBGM();
    AudioSystem.playClick();
    this.cameras.main.fadeOut(220, 7, 11, 20);
    this.cameras.main.once('camerafadeoutcomplete', () => {
      this.scene.start('GameScene', { mode });
    });
  }

  makeToggleBtn(x, y, onClick) {
    const btn = this.add.text(x, y, '', {
      fontSize: '15px',
      fontStyle: 'bold',
      color: '#cbd5e1',
      backgroundColor: '#0f1b33',
      padding: { x: 12, y: 8 }
    }).setOrigin(0.5).setDepth(10).setInteractive({ useHandCursor: true });
    btn.on('pointerdown', onClick);
    return btn;
  }

  refreshSettingsButtons() {
    const s = SaveSystem.get().settings;
    this.shakeBtn.setText(`SHAKE: ${s.shake ? 'ON' : 'OFF'}`);
    this.shakeBtn.setColor(s.shake ? '#00f5a0' : '#94a3b8');

    this.muteBtn.setText(`AUDIO: ${s.muted ? 'MUTED' : 'ON'}`);
    this.muteBtn.setColor(s.muted ? '#ff2a85' : '#00f5a0');

    this.bgmBtn.setText(`MUSIC: ${Math.round(s.bgmVolume * 100)}%`);
    this.bgmBtn.setColor(s.bgmVolume > 0 ? '#00f0ff' : '#94a3b8');
  }

  update(time, delta) {
    if (this.reactorContainer) {
      this.reactorContainer.rotation += (delta / 1000) * 0.16;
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
