import { PlatformAdapter } from '../platform/PlatformAdapter.js';
import { BLUEPRINTS, ORB_SKINS, ACHIEVEMENTS, getBlueprintCost, getTodayKey } from '../config/meta.js';
import { GAME_VERSION } from '../config/constants.js';

const DEFAULT_SAVE = {
  highScore: 0,
  bestWave: 0,
  starShards: 0,
  totalKills: 0,
  runsPlayed: 0,
  blueprints: {},
  unlockedSkins: ['cyan'],
  equippedSkin: 'cyan',
  achievements: [],
  runHistory: [],
  dailyBest: {
    date: '',
    score: 0,
    wave: 0
  },
  settings: {
    shake: true,
    sfxVolume: 0.7,
    bgmVolume: 0.4,
    muted: false
  }
};

export const SaveSystem = {
  data: null,

  load() {
    const raw = PlatformAdapter.loadSave();
    this.data = {
      ...DEFAULT_SAVE,
      ...(raw || {}),
      blueprints: { ...(raw?.blueprints || {}) },
      unlockedSkins: Array.isArray(raw?.unlockedSkins) ? [...new Set(['cyan', ...raw.unlockedSkins])] : ['cyan'],
      achievements: Array.isArray(raw?.achievements) ? [...raw.achievements] : [],
      runHistory: Array.isArray(raw?.runHistory) ? [...raw.runHistory] : [],
      dailyBest: {
        ...DEFAULT_SAVE.dailyBest,
        ...(raw?.dailyBest || {})
      },
      settings: {
        ...DEFAULT_SAVE.settings,
        ...(raw?.settings || {})
      }
    };
    return this.data;
  },

  get() {
    if (!this.data) this.load();
    return this.data;
  },

  save() {
    if (!this.data) return;
    PlatformAdapter.writeSave(this.data);
  },

  getBlueprintRank(id) {
    return this.get().blueprints[id] || 0;
  },

  buyBlueprint(id) {
    const d = this.get();
    const bp = BLUEPRINTS.find((b) => b.id === id);
    if (!bp) return false;
    const rank = d.blueprints[id] || 0;
    if (rank >= bp.maxRank) return false;
    const cost = getBlueprintCost(bp, rank);
    if (d.starShards < cost) return false;

    d.starShards -= cost;
    d.blueprints[id] = rank + 1;
    this.save();
    return true;
  },

  selectOrBuySkin(id) {
    const d = this.get();
    const skin = ORB_SKINS.find((s) => s.id === id);
    if (!skin) return false;

    if (d.unlockedSkins.includes(id)) {
      d.equippedSkin = id;
      this.save();
      return true;
    }

    if (skin.cost < 0 || d.starShards < skin.cost) return false;
    d.starShards -= skin.cost;
    d.unlockedSkins.push(id);
    d.equippedSkin = id;
    this.save();
    return true;
  },

  getEquippedSkin() {
    const id = this.get().equippedSkin;
    return ORB_SKINS.find((s) => s.id === id) || ORB_SKINS[0];
  },

  unlockAchievement(id) {
    const d = this.get();
    if (d.achievements.includes(id)) return null;
    const ach = ACHIEVEMENTS.find((a) => a.id === id);
    if (!ach) return null;

    d.achievements.push(id);
    d.starShards += ach.reward;
    if (id === 'wave_15' && !d.unlockedSkins.includes('emerald')) {
      d.unlockedSkins.push('emerald');
    }
    this.save();
    return ach;
  },

  syncLiveProgress({ score, wave, mode = 'standard' }) {
    const d = this.get();
    let changed = false;
    if (score > d.highScore) { d.highScore = score; changed = true; }
    if (wave > d.bestWave) { d.bestWave = wave; changed = true; }
    if (mode === 'daily') {
      const today = getTodayKey();
      if (d.dailyBest.date !== today) {
        d.dailyBest = { date: today, score, wave };
        changed = true;
      } else {
        if (score > d.dailyBest.score) { d.dailyBest.score = score; changed = true; }
        if (wave > d.dailyBest.wave) { d.dailyBest.wave = wave; changed = true; }
      }
    }
    if (changed) this.save();
  },

  recordRun({ score, wave, kills, shardsEarned, mode = 'standard', cards = [], prismSplitWave = null }) {
    const d = this.get();
    d.runsPlayed += 1;
    d.totalKills += kills;
    d.starShards += shardsEarned;
    if (score > d.highScore) d.highScore = score;
    if (wave > d.bestWave) d.bestWave = wave;

    d.runHistory.push({
      wave,
      score,
      cards,
      prismSplitWave,
      mode,
      version: GAME_VERSION,
      ts: Date.now()
    });
    if (d.runHistory.length > 30) {
      d.runHistory.shift();
    }

    if (mode === 'daily') {
      const today = getTodayKey();
      if (d.dailyBest.date !== today) {
        d.dailyBest = { date: today, score, wave };
      } else {
        d.dailyBest.score = Math.max(d.dailyBest.score, score);
        d.dailyBest.wave = Math.max(d.dailyBest.wave, wave);
      }
    }

    this.save();
  }
};
