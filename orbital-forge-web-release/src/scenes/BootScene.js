import { COLORS } from '../config/constants.js';
import { PlatformAdapter } from '../platform/PlatformAdapter.js';
import { SaveSystem } from '../systems/SaveSystem.js';

export class BootScene extends Phaser.Scene {
  constructor() {
    super('BootScene');
  }

  async create() {
    this.cameras.main.setBackgroundColor(COLORS.BG_DEEP);
    this.createProceduralTextures();
    await PlatformAdapter.init();
    SaveSystem.load();
    this.scene.start('MenuScene');
  }

  createProceduralTextures() {
    if (!this.textures.exists('orb-core')) {
      const g = this.make.graphics({ x: 0, y: 0, add: false });
      g.fillStyle(COLORS.CYAN_GLOW, 0.22);
      g.fillCircle(16, 16, 16);
      g.fillStyle(COLORS.CYAN_GLOW, 0.65);
      g.fillCircle(16, 16, 10);
      g.fillStyle(COLORS.WHITE, 1);
      g.fillCircle(16, 16, 5);
      g.generateTexture('orb-core', 32, 32);
      g.destroy();
    }

    if (!this.textures.exists('spark-dot')) {
      const g = this.make.graphics({ x: 0, y: 0, add: false });
      g.fillStyle(COLORS.WHITE, 1);
      g.fillCircle(6, 6, 6);
      g.generateTexture('spark-dot', 12, 12);
      g.destroy();
    }

    if (!this.textures.exists('shock-ring')) {
      const g = this.make.graphics({ x: 0, y: 0, add: false });
      g.lineStyle(4, COLORS.WHITE, 1);
      g.strokeCircle(32, 32, 28);
      g.generateTexture('shock-ring', 64, 64);
      g.destroy();
    }
  }
}
