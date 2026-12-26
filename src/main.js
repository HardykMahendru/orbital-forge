import { BootScene } from './scenes/BootScene.js';
import { MenuScene } from './scenes/MenuScene.js';
import { HangarScene } from './scenes/HangarScene.js';
import { GameScene } from './scenes/GameScene.js';
import { COLORS } from './config/constants.js';


const getDpr = () => Math.min(window.devicePixelRatio || 1, 3);
const getViewportSize = () => {
  const root = document.getElementById("game-root");
  const w = root && root.clientWidth ? root.clientWidth : window.innerWidth;
  const h = root && root.clientHeight ? root.clientHeight : window.innerHeight;
  return { w: Math.max(320, w), h: Math.max(320, h) };
};

if (!Phaser.GameObjects.GameObjectFactory.prototype.__hiDpiTextPatched) {
  const origText = Phaser.GameObjects.GameObjectFactory.prototype.text;
  Phaser.GameObjects.GameObjectFactory.prototype.text = function (x, y, text, style) {
    const nextStyle = style ? { ...style } : {};
    if (!nextStyle.fontFamily) {
      nextStyle.fontFamily = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
    }
    if (!nextStyle.resolution) {
      const { w } = getViewportSize();
      const approxZoom = (w * getDpr()) / 820;
      nextStyle.resolution = Math.min(2, Math.max(1.25, approxZoom * 1.15));
    }
    return origText.call(this, x, y, text, nextStyle);
  };
  Phaser.GameObjects.GameObjectFactory.prototype.__hiDpiTextPatched = true;
}

const __initDpr = getDpr();
const __initSize = getViewportSize();

const config = {
  type: Phaser.AUTO,
  parent: 'game-root',
  backgroundColor: COLORS.BG_DEEP,
  scale: {
    mode: Phaser.Scale.NONE,
    width: Math.round(__initSize.w * __initDpr),
    height: Math.round(__initSize.h * __initDpr),
    zoom: 1 / __initDpr
  },
  render: {
    antialias: true,
    powerPreference: 'high-performance'
  },
    scene: [BootScene, MenuScene, HangarScene, GameScene]
};

window.__ORBITAL_FORGE__ = new Phaser.Game(config);

let __resizeTimer = null;
const __syncViewport = () => {
  const game = window.__ORBITAL_FORGE__;
  if (!game || !game.scale) return;
  const nextDpr = getDpr();
  const { w, h } = getViewportSize();
  const pw = Math.round(w * nextDpr);
  const ph = Math.round(h * nextDpr);
  if (game.scale.width !== pw || game.scale.height !== ph || Math.abs(game.scale.zoom - 1 / nextDpr) > 0.001) {
    game.scale.setZoom(1 / nextDpr);
    game.scale.resize(pw, ph);
  }
};
window.addEventListener("resize", () => {
  clearTimeout(__resizeTimer);
  __resizeTimer = setTimeout(__syncViewport, 50);
});
window.addEventListener("orientationchange", () => setTimeout(__syncViewport, 150));
