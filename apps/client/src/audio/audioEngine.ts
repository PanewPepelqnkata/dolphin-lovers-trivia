/**
 * Original Web Audio API Medieval Sound & Adaptive Music Engine.
 * Bus layout (per audio-design skill):
 *   MasterGain <- MusicGain (medieval modal drone + harp/lute arpeggio)
 *              <- SfxGain   (chimes, drums, swords, fanfare, keypad clicks)
 * Slider values 0..1 are squared for perceptual loudness.
 */
const COURT_MELODY = [62, 69, 72, 71, 69, 64, 65, 64, 62, 65, 67, 69, 67, 64, 60, 62];
const ATLAS_MELODY = [62, 0, 65, 64, 69, 0, 67, 65, 60, 0, 64, 65, 69, 0, 67, 64];
const DRONE_ROOTS = [50, 48, 46, 48];

class BulgariumAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;

  private masterVol = 0.75;
  private musicVol = 0.4;
  private sfxVol = 0.8;
  private muted = false;

  private musicTimer: ReturnType<typeof setInterval> | null = null;
  private musicStep = 0;
  private musicScene: 'court' | 'atlas' = 'court';

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.musicGain = this.ctx.createGain();
      this.sfxGain = this.ctx.createGain();

      this.musicGain.connect(this.masterGain);
      this.sfxGain.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);
      this.applyGains();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  private applyGains(): void {
    if (!this.ctx || !this.masterGain || !this.musicGain || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const m = this.muted ? 0 : this.masterVol * this.masterVol;
    this.masterGain.gain.setTargetAtTime(m, now, 0.03);
    this.musicGain.gain.setTargetAtTime(this.musicVol * this.musicVol * 0.25, now, 0.05);
    this.sfxGain.gain.setTargetAtTime(this.sfxVol * this.sfxVol * 0.45, now, 0.03);
  }

  getSettings() {
    return {
      master: this.masterVol,
      music: this.musicVol,
      sfx: this.sfxVol,
      muted: this.muted,
    };
  }

  setMaster(v: number): void {
    this.masterVol = Math.max(0, Math.min(1, v));
    this.applyGains();
  }

  setMusic(v: number): void {
    this.musicVol = Math.max(0, Math.min(1, v));
    this.applyGains();
  }

  setSfx(v: number): void {
    this.sfxVol = Math.max(0, Math.min(1, v));
    this.applyGains();
  }

  setMuted(m: boolean): void {
    this.muted = m;
    this.applyGains();
  }

  startMedievalMusic(): void {
    if (this.musicTimer) return;
    this.musicTimer = setInterval(() => {
      const ctx = this.ctx;
      const bus = this.musicGain;
      if (!ctx || ctx.state !== 'running' || !bus || this.muted || this.musicVol <= 0 || document.hidden) return;
      const melody = this.musicScene === 'court' ? COURT_MELODY : ATLAS_MELODY;
      const beat = this.musicStep++ % melody.length;
      const start = ctx.currentTime;
      const note = melody[beat];
      if (note) {
        this.musicVoice(ctx, bus, note, start, .7, 'triangle', .24, .024);
        this.musicVoice(ctx, bus, note + 12, start, .22, 'sine', .073, .011);
      }
      if (beat % 4 === 0) {
        const root = DRONE_ROOTS[beat / 4];
        this.musicVoice(ctx, bus, root, start, 2.95, 'triangle', .15, .4);
        this.musicVoice(ctx, bus, root + 7, start + .075, 2.75, 'sine', .12, .38);
      }
      if (this.musicScene === 'atlas' && beat % 4 === 2) {
        this.musicVoice(ctx, bus, 38, start, .28, 'sine', .23, .015);
      }
    }, 820);
  }

  private musicVoice(ctx: AudioContext, bus: GainNode, note: number, start: number, release: number, waveform: OscillatorType, volume: number, attack: number): void {
    const osc = ctx.createOscillator();
    const envelope = ctx.createGain();
    osc.frequency.value = 440 * 2 ** ((note - 69) / 12);
    osc.type = waveform;
    envelope.gain.setValueAtTime(.001, start);
    envelope.gain.linearRampToValueAtTime(volume, start + attack);
    envelope.gain.exponentialRampToValueAtTime(.001, start + release);
    osc.connect(envelope).connect(bus);
    osc.start(start);
    osc.stop(start + release);
  }

  enterAtlas(): void {
    this.musicScene = 'atlas';
    this.startMedievalMusic();
  }

  stopMusic(): void {
    if (this.musicTimer) {
      clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }

  private playTone(
    freq: number,
    duration: number,
    type: OscillatorType = 'triangle',
    delay = 0,
    gainPeak = 0.5
  ): void {
    if (this.muted || this.sfxVol <= 0) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;
    const start = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = type;
    // Slight pitch jitter (+/- 1.5%) to avoid robotic repetition
    const jitter = 1 + (Math.random() - 0.5) * 0.03;
    osc.frequency.setValueAtTime(freq * jitter, start);
    env.gain.setValueAtTime(0.001, start);
    env.gain.linearRampToValueAtTime(gainPeak, start + 0.015);
    env.gain.exponentialRampToValueAtTime(0.001, start + duration);
    osc.connect(env);
    env.connect(this.sfxGain);
    osc.start(start);
    osc.stop(start + duration + 0.02);
  }

  playClick(): void {
    this.playTone(520, 0.07, 'triangle', 0, 0.3);
  }

  playKeypad(): void {
    this.playTone(660, 0.055, 'sine', 0, 0.28);
  }

  playMenuTransition(): void {
    this.musicScene = 'court';
    this.startMedievalMusic();
    this.playTone(392, 0.14, 'triangle', 0, 0.22);
    this.playTone(523.25, 0.2, 'triangle', 0.06, 0.18);
  }

  playTerritorySelect(): void {
    this.playTone(330, 0.08, 'triangle', 0, 0.25);
    this.playTone(440, 0.12, 'sine', 0.03, 0.2);
  }

  playCorrect(): void {
    this.playTone(523.25, 0.18, 'triangle', 0, 0.5);
    this.playTone(659.25, 0.22, 'triangle', 0.09, 0.55);
    this.playTone(783.99, 0.35, 'triangle', 0.18, 0.6);
  }

  playWrong(): void {
    this.playTone(233.08, 0.22, 'sawtooth', 0, 0.32);
    this.playTone(196.0, 0.32, 'sawtooth', 0.12, 0.35);
  }

  playConquest(): void {
    this.playTone(293.66, 0.15, 'sawtooth', 0, 0.35);
    this.playTone(440.0, 0.2, 'triangle', 0.1, 0.5);
    this.playTone(587.33, 0.42, 'triangle', 0.2, 0.6);
  }

  playSiege(): void {
    this.playTone(110, 0.28, 'sawtooth', 0, 0.65);
    this.playTone(82.41, 0.35, 'square', 0.08, 0.45);
  }
  playMarch(): void {
    this.playTone(98, 0.14, 'triangle', 0, 0.45);
    this.playTone(98, 0.14, 'triangle', 0.18, 0.42);
    this.playTone(196, 0.28, 'sawtooth', 0.12, 0.28);
    this.playTone(293.66, 0.36, 'sawtooth', 0.24, 0.34);
  }


  playMatchIntro(): void {
    this.playTone(146.83, 0.7, 'triangle', 0, 0.45);
    this.playTone(220.0, 0.6, 'triangle', 0.25, 0.48);
    this.playTone(293.66, 0.85, 'triangle', 0.5, 0.55);
  }

  playCastleConquered(): void {
    this.playTone(196.0, 0.25, 'sawtooth', 0, 0.5);
    this.playTone(293.66, 0.28, 'triangle', 0.14, 0.55);
    this.playTone(392.0, 0.32, 'triangle', 0.28, 0.6);
    this.playTone(587.33, 0.6, 'triangle', 0.44, 0.65);
  }
  playVictory(): void {
    const fanfare = [392.0, 493.88, 587.33, 783.99];
    fanfare.forEach((f, i) => this.playTone(f, 0.4, 'triangle', i * 0.14, 0.55));
  }

  playDefeat(): void {
    const notes = [329.63, 293.66, 261.63, 220.0];
    notes.forEach((f, i) => this.playTone(f, 0.42, 'sine', i * 0.18, 0.45));
  }
}

export const audioEngine = new BulgariumAudioEngine();
