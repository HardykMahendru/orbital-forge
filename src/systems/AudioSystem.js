import { SaveSystem } from './SaveSystem.js';

const PENTATONIC = [293.66, 349.23, 392.0, 440.0, 523.25, 587.33, 698.46, 783.99, 880.0];
const BASS_PROGRESSION = [73.42, 58.27, 65.41, 55.0]; // D2, Bb1, C2, A1

class ProceduralAudio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.sfxGain = null;
    this.bgmGain = null;
    this.noiseBuffer = null;
    this.bgmTimer = null;
    this.bgmStep = 0;
    this.lastPlayed = {};
    this.visibilityBound = false;
    this.unlockBound = false;
    this.bindUnlock();
  }

  bindUnlock() {
    if (this.unlockBound || typeof window === 'undefined') return;
    this.unlockBound = true;
    const unlock = () => {
      this.ensureContext();
      if (this.ctx && this.ctx.state === 'running') {
        window.removeEventListener('pointerdown', unlock, true);
        window.removeEventListener('touchend', unlock, true);
        window.removeEventListener('keydown', unlock, true);
      }
    };
    window.addEventListener('pointerdown', unlock, { capture: true, passive: true });
    window.addEventListener('touchend', unlock, { capture: true, passive: true });
    window.addEventListener('keydown', unlock, { capture: true, passive: true });
  }

  ensureContext() {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();

      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.ratio.value = 6;
      comp.connect(this.ctx.destination);

      this.master = this.ctx.createGain();
      this.master.connect(comp);

      this.sfxGain = this.ctx.createGain();
      this.sfxGain.connect(this.master);

      this.bgmGain = this.ctx.createGain();
      this.bgmGain.connect(this.master);

      this.noiseBuffer = this.buildNoiseBuffer(0.25);
      this.applySettings();
      this.bindVisibility();
    }

    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  bindVisibility() {
    if (this.visibilityBound || typeof document === 'undefined') return;
    this.visibilityBound = true;
    document.addEventListener('visibilitychange', () => {
      if (!this.ctx) return;
      if (document.hidden) {
        this.ctx.suspend().catch(() => {});
      } else if (!SaveSystem.get().settings.muted) {
        this.ctx.resume().catch(() => {});
      }
    });
  }

  buildNoiseBuffer(durationSec) {
    const length = Math.floor(this.ctx.sampleRate * durationSec);
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  applySettings() {
    if (!this.ctx) return;
    const s = SaveSystem.get().settings;
    const now = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(s.muted ? 0 : 0.9, now, 0.02);
    this.sfxGain.gain.setTargetAtTime(s.sfxVolume, now, 0.02);
    this.bgmGain.gain.setTargetAtTime(s.bgmVolume * 0.45, now, 0.05);
  }

  canTrigger(key, minGapMs) {
    const now = performance.now();
    if (this.lastPlayed[key] && now - this.lastPlayed[key] < minGapMs) return false;
    this.lastPlayed[key] = now;
    return true;
  }

  startBGM() {
    const ctx = this.ensureContext();
    if (!ctx || this.bgmTimer) return;

    this.bgmTimer = setInterval(() => {
      if (!this.ctx || this.ctx.state !== 'running') return;
      if (SaveSystem.get().settings.muted || SaveSystem.get().settings.bgmVolume <= 0.01) return;

      const t = this.ctx.currentTime;
      const step = this.bgmStep++;

      // Warm sub-bass pad every 8 steps
      if (step % 8 === 0) {
        const bassFreq = BASS_PROGRESSION[Math.floor(step / 8) % BASS_PROGRESSION.length];
        this.scheduleTone(bassFreq, t, 2.2, 'triangle', 0.24, this.bgmGain, 260);
      }

      // Soft ambient bell pluck
      if (step % 2 === 0 || Math.random() < 0.35) {
        const note = PENTATONIC[(step * 3 + Math.floor(Math.random() * 3)) % 6];
        this.scheduleTone(note, t, 0.55, 'sine', 0.08, this.bgmGain, 1200);
      }
    }, 340);
  }

  scheduleTone(freq, startTime, duration, type, volume, dest, cutoffHz = null) {
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, startTime);

    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(volume, startTime + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    if (cutoffHz) {
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(cutoffHz, startTime);
      osc.connect(filter);
      filter.connect(gain);
    } else {
      osc.connect(gain);
    }

    gain.connect(dest);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.02);
  }

  playClick() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.scheduleTone(620, ctx.currentTime, 0.06, 'sine', 0.14, this.sfxGain);
  }

  playLaunch() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(190, t);
    osc.frequency.exponentialRampToValueAtTime(640, t + 0.14);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1400, t);

    gain.gain.setValueAtTime(0.16, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + 0.17);
  }

  playWallHit(bounceCount = 1) {
    const ctx = this.ensureContext();
    if (!ctx || !this.canTrigger('wall', 22)) return;
    const idx = Math.min(PENTATONIC.length - 1, Math.max(0, bounceCount - 1));
    const freq = PENTATONIC[idx] * 2;
    const vol = Math.min(0.115, 0.06 + idx * 0.008);
    this.scheduleTone(freq, ctx.currentTime, 0.065, 'triangle', vol, this.sfxGain, 2600);
  }

  playBlockHit(comboIndex = 0, isCrit = false) {
    const ctx = this.ensureContext();
    if (!ctx || !this.canTrigger('hit', 28)) return;
    const t = ctx.currentTime;
    const freq = PENTATONIC[comboIndex % PENTATONIC.length];
    this.scheduleTone(freq, t, 0.11, 'triangle', isCrit ? 0.2 : 0.13, this.sfxGain);
    if (isCrit) {
      this.scheduleTone(freq * 1.5, t + 0.01, 0.14, 'sine', 0.12, this.sfxGain);
    }
  }

  playBlockBreak(isBoss = false) {
    const ctx = this.ensureContext();
    if (!ctx || !this.canTrigger('break', isBoss ? 0 : 45)) return;
    const t = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(isBoss ? 140 : 185, t);
    osc.frequency.exponentialRampToValueAtTime(38, t + (isBoss ? 0.42 : 0.18));
    gain.gain.setValueAtTime(isBoss ? 0.38 : 0.24, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + (isBoss ? 0.45 : 0.2));
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + (isBoss ? 0.46 : 0.21));

    // Filtered noise burst
    if (this.noiseBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(isBoss ? 500 : 1100, t);
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(isBoss ? 0.22 : 0.12, t);
      nGain.gain.exponentialRampToValueAtTime(0.0001, t + (isBoss ? 0.24 : 0.11));
      src.connect(filter);
      filter.connect(nGain);
      nGain.connect(this.sfxGain);
      src.start(t);
      src.stop(t + 0.25);
    }
  }

  playZap() {
    const ctx = this.ensureContext();
    if (!ctx || !this.canTrigger('zap', 45)) return;
    this.scheduleTone(1320, ctx.currentTime, 0.06, 'sawtooth', 0.08, this.sfxGain, 2400);
  }

  playXP() {
    const ctx = this.ensureContext();
    if (!ctx || !this.canTrigger('xp', 40)) return;
    this.scheduleTone(1046.5, ctx.currentTime, 0.07, 'sine', 0.08, this.sfxGain);
  }

  playLevelUp() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;
    [440, 523.25, 659.25, 880].forEach((freq, i) => {
      this.scheduleTone(freq, t + i * 0.065, 0.22, 'triangle', 0.16, this.sfxGain);
    });
  }

  playShieldBlast() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;
    this.scheduleTone(110, t, 0.35, 'sawtooth', 0.26, this.sfxGain, 450);
    this.scheduleTone(220, t + 0.04, 0.3, 'sine', 0.2, this.sfxGain);
  }

  playGameOver() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;
    [392, 349.23, 293.66, 220].forEach((freq, i) => {
      this.scheduleTone(freq, t + i * 0.11, 0.28, 'triangle', 0.18, this.sfxGain, 900);
    });
  }
}

export const AudioSystem = new ProceduralAudio();
