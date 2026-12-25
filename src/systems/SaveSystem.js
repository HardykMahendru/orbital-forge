import { PlatformAdapter } from '../platform/PlatformAdapter.js';

const DEFAULT_SAVE = {
  highScore: 0,
  bestWave: 0,
  starShards: 0,
  totalKills: 0,
  runsPlayed: 0,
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

  recordRun({ score, wave, kills, shardsEarned }) {
    const d = this.get();
    d.runsPlayed += 1;
    d.totalKills += kills;
    d.starShards += shardsEarned;
    if (score > d.highScore) d.highScore = score;
    if (wave > d.bestWave) d.bestWave = wave;
    this.save();
  }
};
