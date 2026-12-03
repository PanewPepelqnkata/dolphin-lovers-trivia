import { renderOriginalCue } from './originalScore.js';

type Cue = Parameters<typeof renderOriginalCue>[0];
type Scene = Exclude<Cue, 'ambience'>;
type Effect = 'click' | 'select' | 'correct' | 'wrong' | 'conquest' | 'siege' | 'march' | 'intro' | 'castle';
type Note = [frequency: number, duration: number, peak: number, delay?: number, type?: OscillatorType];
type Deck = { source: AudioBufferSourceNode; gain: GainNode; started: number; fade: number };

const STORAGE_KEY = 'bulgarium.audio.v1';
const defaults = { master: .75, music: .4, sfx: .8, muted: false };
type Settings = typeof defaults;
type Volume = Exclude<keyof Settings, 'muted'>;

const recordings = import.meta.glob<string>('./licensed/{music,sfx}/*.{m4a,mp3,ogg,wav}', {
  eager: true, import: 'default', query: '?url&no-inline',
});

function recordingUrl(folder: 'music' | 'sfx', cue: string) {
  for (const ext of ['m4a', 'ogg', 'mp3', 'wav']) {
    const url = recordings[`./licensed/${folder}/${cue}.${ext}`];
    if (url) return url;
  }
}

function readSettings(): Settings {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as Partial<Settings> | null;
    if (!stored) return { ...defaults };
    const volume = (key: Volume) => {
      const v = stored[key];
      return typeof v === 'number' && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : defaults[key];
    };
    return { master: volume('master'), music: volume('music'), sfx: volume('sfx'), muted: stored.muted === true };
  } catch {
    return { ...defaults };
  }
}

const effects: Record<Effect, { notes: Note[]; noise?: [number, number, number]; cinematic?: boolean }> = {
  // A dry impact with inharmonic, rapidly decaying resonances rather than a pitched UI note.
  click: {
    notes: [[911, .13, .14, 0, 'sine'], [1493, .17, .18, 0, 'sine'], [2387, .105, .12, .014, 'sine'], [3617, .07, .068, .014, 'sine']],
    noise: [3100, .055, .23],
  },
  select: { notes: [[294, .13, .22], [440, .2, .15, .043]], noise: [1200, .075, .14] },
  correct: { notes: [[294, .28, .26], [440, .31, .23, .075], [587, .42, .20, .15]] },
  wrong: { notes: [[220, .24, .24], [147, .38, .20, .11, 'sine']] },
  conquest: { notes: [[147, .28, .20], [220, .34, .27, .075], [440, .43, .23, .18]], noise: [850, .19, .23], cinematic: true },
  siege: { notes: [[74, .44, .36, 0, 'sine'], [222, .23, .15, .03]], noise: [620, .38, .35], cinematic: true },
  march: { notes: [[83, .20, .30, 0, 'sine'], [78, .23, .26, .19, 'sine'], [196, .36, .12, .25]], noise: [380, .19, .20], cinematic: true },
  intro: { notes: [[147, .6, .20], [220, .62, .18, .16], [294, .76, .23, .31]], noise: [410, .28, .15], cinematic: true },
  castle: { notes: [[98, .5, .28], [196, .52, .23, .09], [294, .48, .24, .22], [587, .65, .21, .34]], noise: [550, .38, .32], cinematic: true },
};

class BulgariumAudioEngine {
  private ctx?: AudioContext;
  private master!: GainNode;
  private music!: GainNode;
  private sfx!: GainNode;
  private settings = readSettings();
  private reducedMotion = false;
  private scene: Scene | null = null;
  private resultId?: string;
  private epoch = 0;
  private playingKey?: string;
  private score?: Deck;
  private retiring?: Deck;
  private ambience?: Deck;
  private buffers = new Map<string, Promise<AudioBuffer>>();
  private licensedScore = new Set<Cue>();
  private samples = new Map<Effect, AudioBuffer | null>();
  private noise?: AudioBuffer;

  listenForActivation(): () => void {
    const activate = (event: Event) => {
      if (!event.isTrusted) return;
      if (!this.ctx) {
        const Audio = window.AudioContext ?? (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!Audio) return;
        const ctx = this.ctx = new Audio();
        this.master = ctx.createGain();
        this.music = ctx.createGain();
        this.sfx = ctx.createGain();
        const limiter = ctx.createDynamicsCompressor();
        limiter.threshold.value = -9;
        limiter.ratio.value = 6;
        this.music.connect(this.master);
        this.sfx.connect(this.master);
        this.master.connect(limiter).connect(ctx.destination);
        this.updateMix();
        this.loadEffect('click');
        void this.syncScene();
      }
      if (this.ctx.state !== 'running') void this.ctx.resume().catch(() => {});
    };
    const click = (event: MouseEvent) => {
      if (!event.isTrusted || !(event.target instanceof Element)) return;
      const button = event.target.closest('button, [role="button"]');
      if (!button || button.matches(':disabled') || button.closest('[aria-disabled="true"]')) return;
      activate(event);
      this.playClick();
    };
    const visibility = () => this.updateMix();
    window.addEventListener('pointerup', activate, true);
    window.addEventListener('keydown', activate, true);
    document.addEventListener('click', click, true);
    document.addEventListener('visibilitychange', visibility);
    return () => {
      window.removeEventListener('pointerup', activate, true);
      window.removeEventListener('keydown', activate, true);
      document.removeEventListener('click', click, true);
      document.removeEventListener('visibilitychange', visibility);
    };
  }

  getSettings(): Settings { return { ...this.settings }; }
  setMaster(v: number): void { this.setVolume('master', v); }
  setMusic(v: number): void { this.setVolume('music', v); }
  setSfx(v: number): void { this.setVolume('sfx', v); }
  setMuted(muted: boolean): void { this.settings.muted = muted; this.persist(); }
  setReduceMotion(reduced: boolean): void { this.reducedMotion = reduced; }

  private setVolume(key: Volume, v: number): void {
    this.settings[key] = Math.max(0, Math.min(1, v));
    this.persist();
  }

  private persist(): void {
    this.updateMix();
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(this.settings)); } catch { /* Storage is optional. */ }
  }

  private updateMix(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const { master, music, sfx, muted } = this.settings;
    this.master.gain.setTargetAtTime(muted || document.hidden ? 0 : master ** 2, now, .025);
    this.music.gain.setTargetAtTime(music ** 2, now, .035);
    this.sfx.gain.setTargetAtTime(sfx ** 2 * .7, now, .025);
  }

  setScene(scene: Scene | null, resultId?: string): void {
    if (scene === this.scene && resultId === this.resultId) return;
    this.scene = scene;
    this.resultId = resultId;
    this.epoch++;
    if (this.ctx) void this.syncScene();
  }

  private getBuffer(key: string, load: () => Promise<AudioBuffer>): Promise<AudioBuffer> {
    let pending = this.buffers.get(key);
    if (!pending) {
      pending = load().catch((error: unknown) => {
        if (this.buffers.get(key) === pending) this.buffers.delete(key);
        throw error;
      });
      this.buffers.set(key, pending);
    }
    return pending;
  }

  private async decode(url: string): Promise<AudioBuffer> {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Audio fetch failed (${response.status}): ${url}`);
    return this.ctx!.decodeAudioData(await response.arrayBuffer());
  }

  private loadCue(cue: Cue): Promise<AudioBuffer> {
    const url = recordingUrl(cue === 'ambience' ? 'sfx' : 'music', cue);
    if (url && cue !== 'ambience') {
      // Active nodes retain their own buffers after eviction.
      this.licensedScore.delete(cue);
      this.licensedScore.add(cue);
      if (this.licensedScore.size > 3) {
        const oldest = this.licensedScore.values().next().value!;
        this.licensedScore.delete(oldest);
        this.buffers.delete(oldest);
      }
    }
    return this.getBuffer(cue, async () => {
      if (url) {
        try { return await this.decode(url); }
        catch (error) { console.warn(`Using original BULGARIUM cue: ${cue}`, error); }
      }
      return renderOriginalCue(cue);
    });
  }

  private startDeck(buffer: AudioBuffer, bus: GainNode, loop: boolean, fade: number, level = 1): Deck {
    const ctx = this.ctx!;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = loop;
    const gain = ctx.createGain();
    const started = ctx.currentTime;
    gain.gain.setValueAtTime(0, started);
    gain.gain.linearRampToValueAtTime(level, started + fade);
    source.connect(gain).connect(bus);
    const deck = { source, gain, started, fade };
    source.onended = () => {
      source.disconnect();
      gain.disconnect();
      if (this.score === deck) this.score = undefined;
      if (this.retiring === deck) this.retiring = undefined;
    };
    source.start(started);
    return deck;
  }

  private fadeOut(deck: Deck, duration: number, level = 1): void {
    const now = this.ctx!.currentTime;
    const param = deck.gain.gain;
    param.cancelScheduledValues(now);
    param.setValueAtTime(level * Math.min(1, (now - deck.started) / deck.fade), now);
    param.linearRampToValueAtTime(0, now + duration);
    deck.source.stop(now + duration);
  }

  private replaceScore(next?: AudioBuffer, loop = true): void {
    const ctx = this.ctx!;
    this.retiring?.source.stop(ctx.currentTime);
    this.retiring = this.score;
    const duration = loop ? .8 : .3;
    if (this.retiring) this.fadeOut(this.retiring, duration);
    this.score = next ? this.startDeck(next, this.music, loop, loop ? duration : .045) : undefined;
  }

  private async syncScene(): Promise<void> {
    const { scene, epoch } = this;
    const ambience = scene === 'exploration' || scene === 'warfare' || scene === 'siege';
    if (scene === 'exploration') {
      this.loadEffect('select');
      this.loadEffect('conquest');
      this.loadEffect('intro');
    } else if (scene === 'warfare' || scene === 'siege') {
      this.loadEffect('march');
      this.loadEffect('siege');
      this.loadEffect('castle');
    }
    if (!ambience && this.ambience) {
      this.fadeOut(this.ambience, .5, .30);
      this.ambience = undefined;
    } else if (ambience && !this.ambience) {
      void this.loadCue('ambience').then((buffer) => {
        if (epoch === this.epoch && !this.ambience) this.ambience = this.startDeck(buffer, this.sfx, true, .65, .30);
      }).catch((error) => console.warn('BULGARIUM ambience unavailable', error));
    }
    if (!scene) {
      this.playingKey = undefined;
      this.replaceScore();
      return;
    }
    const key = `${scene}:${this.resultId ?? ''}`;
    if (this.playingKey === key) return;
    try {
      const buffer = await this.loadCue(scene);
      if (epoch === this.epoch) {
        this.playingKey = key;
        this.replaceScore(buffer, scene !== 'victory' && scene !== 'defeat');
      }
    } catch (error) {
      if (epoch === this.epoch) {
        this.playingKey = undefined;
        this.replaceScore();
      }
      console.warn(`BULGARIUM audio cue unavailable: ${scene}`, error);
    }
  }

  private play(effect: Effect): void {
    const ctx = this.ctx;
    if (!ctx || this.settings.muted || !this.settings.master || !this.settings.sfx || document.hidden) return;
    const cue = effects[effect];
    const intensity = cue.cinematic && this.reducedMotion ? .48 : 1;
    const buffer = this.samples.get(effect);
    if (buffer) {
      const deck = this.startDeck(buffer, this.sfx, false, .007, intensity * .75);
      deck.source.playbackRate.value = .98 + Math.random() * .04;
      return;
    }
    this.synthesizeEffect(cue, intensity);
    this.loadEffect(effect);
  }

  private loadEffect(effect: Effect): void {
    if (this.samples.has(effect)) return;
    const url = recordingUrl('sfx', effect);
    if (url) {
      this.samples.set(effect, null);
      void this.decode(url).then((sample) => {
        this.samples.set(effect, sample);
      }).catch((error) => console.warn(`Using original BULGARIUM effect: ${effect}`, error));
    }
  }

  private synthesizeEffect(cue: typeof effects[Effect], intensity: number): void {
    const ctx = this.ctx!;
    for (const [frequency, duration, peak, delay = 0, type = 'triangle'] of cue.notes) {
      const osc = ctx.createOscillator();
      const at = ctx.currentTime + delay;
      osc.type = type;
      osc.frequency.value = frequency * (.993 + Math.random() * .014);
      this.playVoice(osc, osc, at, duration, peak * intensity);
    }
    if (!cue.noise) return;
    const [frequency, duration, peak] = cue.noise;
    if (!this.noise) {
      this.noise = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * .5), ctx.sampleRate);
      const samples = this.noise.getChannelData(0);
      for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    }
    const source = ctx.createBufferSource();
    source.buffer = this.noise;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = frequency;
    source.connect(filter);
    this.playVoice(source, filter, ctx.currentTime, duration, peak * intensity);
  }

  private playVoice(source: AudioScheduledSourceNode, output: AudioNode, at: number, duration: number, peak: number): void {
    const envelope = this.ctx!.createGain();
    envelope.gain.setValueAtTime(.0001, at);
    envelope.gain.linearRampToValueAtTime(peak, at + .009);
    envelope.gain.exponentialRampToValueAtTime(.0001, at + duration);
    output.connect(envelope).connect(this.sfx);
    source.onended = () => { source.disconnect(); if (source !== output) output.disconnect(); envelope.disconnect(); };
    source.start(at);
    source.stop(at + duration);
  }

  playClick(): void { this.play('click'); }
  playTerritorySelect(): void { this.play('select'); }
  playCorrect(): void { this.play('correct'); }
  playWrong(): void { this.play('wrong'); }
  playConquest(): void { this.play('conquest'); }
  playSiege(): void { this.play('siege'); }
  playMarch(): void { this.play('march'); }
  playMatchIntro(): void { this.play('intro'); }
  playCastleConquered(): void { this.play('castle'); }
}

export const audioEngine = new BulgariumAudioEngine();
