const STORAGE_KEY = 'orbital_forge_save_v1';
const MIN_MIDGAME_GAP_MS = 185000;

export const PlatformAdapter = {
  name: 'standalone',
  sdkReady: false,
  adsEnabled: false,
  lastMidgameAt: 0,
  onPauseForAd: null,
  onResumeAfterAd: null,

  async init() {
    if (typeof window === 'undefined') return;
    if (window.CrazyGames && window.CrazyGames.SDK) {
      try {
        await window.CrazyGames.SDK.init();
        const env = window.CrazyGames.SDK.environment;
        this.name = 'crazygames';
        this.sdkReady = true;
        this.adsEnabled = env === 'crazygames' || env === 'local';
      } catch {
        this.name = 'standalone';
        this.sdkReady = false;
        this.adsEnabled = false;
      }
    }
  },

  setAdAudioHooks(onPause, onResume) {
    this.onPauseForAd = onPause;
    this.onResumeAfterAd = onResume;
  },

  gameplayStart() {
    try {
      if (this.sdkReady) window.CrazyGames.SDK.game.gameplayStart();
    } catch {}
  },

  gameplayStop() {
    try {
      if (this.sdkReady) window.CrazyGames.SDK.game.gameplayStop();
    } catch {}
  },

  happyTime() {
    try {
      if (this.sdkReady) window.CrazyGames.SDK.game.happytime();
    } catch {}
  },

  canShowMidgameAd(now = Date.now()) {
    if (!this.adsEnabled) return false;
    return now - this.lastMidgameAt >= MIN_MIDGAME_GAP_MS;
  },

  async showMidgameAd() {
    const now = Date.now();
    if (!this.canShowMidgameAd(now)) return { shown: false };
    try {
      this.onPauseForAd?.();
      await window.CrazyGames.SDK.ad.requestAd('midgame');
      this.lastMidgameAt = Date.now();
      return { shown: true };
    } catch {
      return { shown: false };
    } finally {
      this.onResumeAfterAd?.();
    }
  },

  async showRewardedAd() {
    if (!this.adsEnabled) return { rewarded: false, unavailable: true };
    try {
      this.onPauseForAd?.();
      await window.CrazyGames.SDK.ad.requestAd('rewarded');
      return { rewarded: true };
    } catch {
      return { rewarded: false };
    } finally {
      this.onResumeAfterAd?.();
    }
  },

  loadSave() {
    try {
      if (typeof window === 'undefined' || !window.localStorage) return null;
      const raw = window.localStorage.getItem(STORAGE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  },

  writeSave(data) {
    try {
      if (typeof window === 'undefined' || !window.localStorage) return false;
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
      return true;
    } catch {
      return false;
    }
  }
};
