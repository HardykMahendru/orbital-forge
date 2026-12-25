import { COLORS, ARENA } from '../config/constants.js';

export class BootScene extends Phaser.Scene {
  constructor() {
    super('BootScene');
  }

  create() {
    this.cameras.main.setBackgroundColor(COLORS.BG_DEEP);

    const g = this.add.graphics();
    this.statusText = this.add.text(0, 0, 'ORBITAL FORGE // ENGINE READY', {
      fontSize: '20px',
      fontStyle: 'bold',
      color: '#00f0ff',
      letterSpacing: 2
    }).setOrigin(0.5);

    this.hintText = this.add.text(0, 34, 'Phaser ' + Phaser.VERSION + ' • Milestone 0 Boot OK', {
      fontSize: '14px',
      color: '#94a3b8'
    }).setOrigin(0.5);

    this.drawTestRing(g);
    this.applyCameraLayout();

    this.scale.on('resize', () => this.applyCameraLayout());
  }

  drawTestRing(g) {
    g.clear();
    g.lineStyle(3, COLORS.CYAN_GLOW, 0.85);
    g.strokeCircle(0, 0, ARENA.OUTER_RADIUS);
    g.lineStyle(2, COLORS.CORE_GOLD, 0.7);
    g.strokeCircle(0, 0, ARENA.CORE_SHIELD_RADIUS);
    g.fillStyle(COLORS.CORE_GOLD, 0.25);
    g.fillCircle(0, 0, ARENA.CORE_RADIUS);
  }

  applyCameraLayout() {
    const cam = this.cameras.main;
    const { width, height } = this.scale;
    const zoom = Math.min(width, height) / ARENA.LOGICAL_DESIGN_SIZE;
    cam.setZoom(Math.max(0.25, zoom));
    cam.centerOn(0, 0);
  }
}
