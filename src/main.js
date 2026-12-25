import { BootScene } from './scenes/BootScene.js';
import { MenuScene } from './scenes/MenuScene.js';
import { HangarScene } from './scenes/HangarScene.js';
import { GameScene } from './scenes/GameScene.js';
import { COLORS } from './config/constants.js';

const config = {
  type: Phaser.AUTO,
  parent: 'game-root',
  backgroundColor: COLORS.BG_DEEP,
  scale: {
    mode: Phaser.Scale.RESIZE,
    autoCenter: Phaser.Scale.CENTER_BOTH
  },
  render: {
    antialias: true,
    powerPreference: 'high-performance'
  },
  resolution: Math.min(window.devicePixelRatio || 1, 2),
  scene: [BootScene, MenuScene, HangarScene, GameScene]
};

window.__ORBITAL_FORGE__ = new Phaser.Game(config);
