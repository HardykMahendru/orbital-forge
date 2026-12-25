const STORAGE_KEY = 'orbital_forge_save_v1';

export const PlatformAdapter = {
  name: 'standalone',

  init() {
    return Promise.resolve();
  },

  gameplayStart() {},
  gameplayStop() {},
  happyTime() {},

  loadSave() {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  },

  writeSave(data) {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
      return true;
    } catch {
      return false;
    }
  },

  showMidgameAd() {
    return Promise.resolve({ shown: false });
  },

  showRewardedAd() {
    return Promise.resolve({ rewarded: false });
  }
};
