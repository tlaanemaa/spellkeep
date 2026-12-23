import type { VisualEvent } from './types.ts';

type AudioContextCtor = typeof AudioContext;

function getAudioContextCtor(): AudioContextCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    AudioContext?: AudioContextCtor;
    webkitAudioContext?: AudioContextCtor;
  };
  return w.AudioContext ?? w.webkitAudioContext ?? null;
}

function nowMs(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted: boolean;
  private lastPlayed = new Map<string, number>();

  constructor(initiallyMuted = false) {
    this.muted = Boolean(initiallyMuted);
  }

  unlock(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {
        // Ignore autoplay rejection until next user gesture
      });
    }
  }

  setMuted(muted: boolean): void {
    this.muted = Boolean(muted);
    if (this.masterGain && this.ctx) {
      const t = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(t);
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : 0.42, t, 0.015);
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  playEvents(events: VisualEvent[]): void {
    if (this.muted || events.length === 0) return;
    const ctx = this.ensureContext();
    if (!ctx || ctx.state !== 'running') return;

    try {
      for (const ev of events) {
        switch (ev.type) {
        case 'hit':
          if (this.canPlay('hit', 65)) this.synthHit();
          break;
        case 'crit':
          if (this.canPlay('crit', 75)) this.synthCrit();
          break;
        case 'shatter':
          if (this.canPlay('shatter', 85)) this.synthShatter();
          break;
        case 'superconduct':
          if (this.canPlay('superconduct', 85)) this.synthSuperconduct();
          break;
        case 'symbiosis_trigger':
          if (this.canPlay('symbiosis_trigger', 170)) this.synthSymbiosis();
          break;
        case 'lightning':
          if (this.canPlay('lightning', 80)) this.synthLightning();
          break;
        case 'explosion':
          if (this.canPlay('explosion', 85)) this.synthExplosion(0.75);
          break;
        case 'freeze':
          if (this.canPlay('freeze', 95)) this.synthFreeze();
          break;
        case 'nova':
          if (this.canPlay('nova', 160)) this.synthNova();
          break;
        case 'meteor_cast':
          if (this.canPlay('meteor_cast', 160)) this.synthMeteorCast();
          break;
        case 'meteor_impact':
          if (this.canPlay('meteor_impact', 160)) this.synthExplosion(1.15);
          break;
        case 'kill':
          if (this.canPlay('kill', 65)) this.synthKill((ev.value ?? 0) >= 12);
          break;
        case 'gold':
          if (this.canPlay('gold', 90)) this.synthCoin(1);
          break;
        case 'heal':
          if (this.canPlay('heal', 140)) this.synthHeal();
          break;
        case 'knight_clash':
          if (this.canPlay('knight_clash', 90)) this.synthSwordClash();
          break;
        case 'warp':
          if (this.canPlay('warp', 110)) this.synthWarp();
          break;
        case 'scorch':
          if (this.canPlay('scorch', 180)) this.synthScorch();
          break;
        case 'boss_roar':
          if (this.canPlay('boss_roar', 260)) this.synthBossRoar();
          break;
        case 'tower_build':
          if (this.canPlay('tower_build', 60)) this.synthTowerBuild();
          break;
        case 'tower_upgrade':
          if (this.canPlay('tower_upgrade', 60)) this.synthTowerUpgrade();
          break;
        case 'tower_sell':
          if (this.canPlay('tower_sell', 60)) this.synthCoin(3);
          break;
        case 'spell_vanguard':
          if (this.canPlay('spell_vanguard', 150)) this.synthVanguard();
          break;
        case 'wave_start':
          if (this.canPlay('wave_start', 200)) this.synthWarhorn();
          break;
        case 'wave_clear':
          if (this.canPlay('wave_clear', 220)) this.synthHarpArpeggio([293.66, 369.99, 440, 587.33], 0.065);
          break;
        case 'decree_pick':
          if (this.canPlay('decree_pick', 160)) this.synthHarpArpeggio([392.0, 493.88, 587.33, 783.99], 0.055);
          break;
        case 'life_lost':
          if (this.canPlay('life_lost', 120)) this.synthLifeLost();
          break;
        case 'victory':
          if (this.canPlay('victory', 300)) this.synthVictory();
          break;
          case 'defeat':
            if (this.canPlay('defeat', 300)) this.synthDefeat();
            break;
        }
      }
    } catch {
      // Never let a WebAudio platform quirk interrupt gameplay
    }
  }

  playUiClick(): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    if (ctx.state !== 'running') return;
    if (!this.canPlay('ui_click', 35)) return;

    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(520, t);
    osc.frequency.exponentialRampToValueAtTime(240, t + 0.036);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.18, t + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.042);

    osc.connect(gain);
    gain.connect(this.masterGain!);
    osc.start(t);
    osc.stop(t + 0.046);
  }

  playUiError(): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    if (ctx.state !== 'running') return;
    if (!this.canPlay('ui_error', 80)) return;

    const t = ctx.currentTime;
    for (let i = 0; i < 2; i++) {
      const start = t + i * 0.07;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(i === 0 ? 195 : 145, start);
      osc.frequency.exponentialRampToValueAtTime(i === 0 ? 160 : 112, start + 0.06);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.16, start + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.068);
      osc.connect(gain);
      gain.connect(this.masterGain!);
      osc.start(start);
      osc.stop(start + 0.072);
    }
  }

  // ---------------------------------------------------------------------------
  // Internal Audio Graph Setup & Rate Limiting
  // ---------------------------------------------------------------------------

  private ensureContext(): AudioContext | null {
    if (this.ctx) return this.ctx;
    const Ctor = getAudioContextCtor();
    if (!Ctor) return null;

    try {
      const ctx = new Ctor();
      const master = ctx.createGain();
      master.gain.value = this.muted ? 0 : 0.42;

      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.knee.value = 18;
      comp.ratio.value = 6;
      comp.attack.value = 0.004;
      comp.release.value = 0.14;

      master.connect(comp);
      comp.connect(ctx.destination);

      // Pre-bake 1s white noise buffer
      const length = Math.floor(ctx.sampleRate * 1.0);
      const buf = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < length; i++) {
        data[i] = Math.random() * 2 - 1;
      }

      this.ctx = ctx;
      this.masterGain = master;
      this.noiseBuffer = buf;
      return ctx;
    } catch {
      return null;
    }
  }

  private canPlay(key: string, minIntervalMs: number): boolean {
    const t = nowMs();
    const prev = this.lastPlayed.get(key) ?? -Infinity;
    if (t - prev < minIntervalMs) return false;
    this.lastPlayed.set(key, t);
    return true;
  }

  private jitter(base: number, pct = 0.06): number {
    return base * (1 + (Math.random() * 2 - 1) * pct);
  }

  private playNoise(
    startTime: number,
    duration: number,
    filterType: BiquadFilterType,
    freqStart: number,
    freqEnd: number,
    peakGain: number,
    q = 1.2,
  ): void {
    const ctx = this.ctx;
    if (!ctx || !this.noiseBuffer || !this.masterGain) return;

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.Q.value = q;
    filter.frequency.setValueAtTime(Math.max(40, freqStart), startTime);
    if (freqEnd !== freqStart) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), startTime + duration);
    }

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(peakGain, startTime + Math.min(0.012, duration * 0.25));
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);

    src.start(startTime);
    src.stop(startTime + duration + 0.01);
  }

  // ---------------------------------------------------------------------------
  // Procedural Medieval-Magic Sound Recipes
  // ---------------------------------------------------------------------------

  private synthHit(): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(this.jitter(270, 0.14), t);
    osc.frequency.exponentialRampToValueAtTime(105, t + 0.045);

    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.11, t + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.052);

    osc.connect(gain);
    gain.connect(this.masterGain!);
    osc.start(t);
    osc.stop(t + 0.056);

    this.playNoise(t, 0.025, 'bandpass', 1800, 900, 0.05, 1.5);
  }

  private synthCrit(): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;

    const freqs = [this.jitter(587.3, 0.06), this.jitter(1174.6, 0.05)];
    for (let i = 0; i < freqs.length; i++) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = i === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freqs[i], t);
      osc.frequency.exponentialRampToValueAtTime(freqs[i] * 1.18, t + 0.08);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(i === 0 ? 0.16 : 0.1, t + 0.005);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.095);
      osc.connect(gain);
      gain.connect(this.masterGain!);
      osc.start(t);
      osc.stop(t + 0.1);
    }
  }

  private synthShatter(): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;

    const partials = [1568, 2093, 2794];
    for (let i = 0; i < partials.length; i++) {
      const start = t + i * 0.014;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(this.jitter(partials[i], 0.08), start);
      osc.frequency.exponentialRampToValueAtTime(partials[i] * 0.85, start + 0.14);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.14 - i * 0.02, start + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.16);
      osc.connect(gain);
      gain.connect(this.masterGain!);
      osc.start(start);
      osc.stop(start + 0.17);
    }
    this.playNoise(t, 0.12, 'highpass', 3200, 1800, 0.14, 1.0);
  }

  private synthSuperconduct(): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(980, t);
    osc.frequency.exponentialRampToValueAtTime(340, t + 0.09);

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1400, t);
    filter.Q.value = 2.0;

    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.16, t + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.11);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain!);
    osc.start(t);
    osc.stop(t + 0.12);

    this.playNoise(t, 0.09, 'bandpass', 2800, 1200, 0.12, 1.6);
  }

  private synthSymbiosis(): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const notes = [523.25, 659.25, 987.77];
    for (let i = 0; i < notes.length; i++) {
      const start = t + i * 0.028;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = i === 2 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(this.jitter(notes[i], 0.03), start);
      osc.frequency.exponentialRampToValueAtTime(notes[i] * 1.06, start + 0.14);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.1 - i * 0.015, start + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.17);
      osc.connect(gain);
      gain.connect(this.masterGain!);
      osc.start(start);
      osc.stop(start + 0.18);
    }
  }

  private synthLightning(): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(this.jitter(760, 0.12), t);
    osc.frequency.setValueAtTime(this.jitter(1120, 0.12), t + 0.025);
    osc.frequency.exponentialRampToValueAtTime(260, t + 0.11);

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 2600;

    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.14, t + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);

    osc.connect(lp);
    lp.connect(gain);
    gain.connect(this.masterGain!);
    osc.start(t);
    osc.stop(t + 0.125);

    this.playNoise(t, 0.085, 'highpass', 2400, 1400, 0.11, 1.1);
  }

  private synthExplosion(scale: number): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const dur = 0.24 * scale;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(this.jitter(128, 0.08), t);
    osc.frequency.exponentialRampToValueAtTime(32, t + dur);

    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(Math.min(0.32, 0.24 * scale), t + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.04);

    osc.connect(gain);
    gain.connect(this.masterGain!);
    osc.start(t);
    osc.stop(t + dur + 0.05);

    this.playNoise(t, dur * 1.15, 'lowpass', 950, 190, Math.min(0.28, 0.2 * scale), 0.9);
  }

  private synthFreeze(): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(this.jitter(1396, 0.06), t);
    osc.frequency.exponentialRampToValueAtTime(1760, t + 0.09);

    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.11, t + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.13);

    osc.connect(gain);
    gain.connect(this.masterGain!);
    osc.start(t);
    osc.stop(t + 0.14);
  }

  private synthNova(): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;

    const chord = [880, 1174.66, 1567.98, 2093];
    for (let i = 0; i < chord.length; i++) {
      const start = t + i * 0.025;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = i % 2 === 0 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(chord[i], start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.11, start + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.34);
      osc.connect(gain);
      gain.connect(this.masterGain!);
      osc.start(start);
      osc.stop(start + 0.36);
    }
    this.playNoise(t, 0.3, 'bandpass', 2400, 750, 0.14, 1.5);
  }

  private synthMeteorCast(): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;

    this.playNoise(t, 0.4, 'bandpass', 1700, 320, 0.2, 2.2);

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(520, t);
    osc.frequency.exponentialRampToValueAtTime(110, t + 0.4);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.12, t + 0.05);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.41);
    osc.connect(gain);
    gain.connect(this.masterGain!);
    osc.start(t);
    osc.stop(t + 0.42);
  }

  private synthKill(isBig: boolean): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(this.jitter(isBig ? 440 : 340, 0.1), t);
    osc.frequency.exponentialRampToValueAtTime(isBig ? 660 : 520, t + 0.06);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(isBig ? 0.13 : 0.08, t + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.075);
    osc.connect(gain);
    gain.connect(this.masterGain!);
    osc.start(t);
    osc.stop(t + 0.08);

    if (isBig) this.synthCoin(1);
  }

  private synthCoin(count: number): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;

    for (let i = 0; i < count; i++) {
      const start = t + i * 0.045;
      const base = i % 2 === 0 ? 2093 : 2637;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(this.jitter(base, 0.03), start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.11, start + 0.003);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.12);
      osc.connect(gain);
      gain.connect(this.masterGain!);
      osc.start(start);
      osc.stop(start + 0.13);
    }
  }

  private synthSwordClash(): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;

    for (const f of [1180, 1690]) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(this.jitter(f, 0.08), t);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.075, t + 0.003);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.068);
      osc.connect(gain);
      gain.connect(this.masterGain!);
      osc.start(t);
      osc.stop(t + 0.072);
    }
    this.playNoise(t, 0.04, 'highpass', 2600, 1900, 0.06, 1.5);
  }

  private synthHeal(): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const notes = [440, 554.37, 659.25];
    for (let i = 0; i < notes.length; i++) {
      const start = t + i * 0.03;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(notes[i], start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.08, start + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.22);
      osc.connect(gain);
      gain.connect(this.masterGain!);
      osc.start(start);
      osc.stop(start + 0.24);
    }
  }

  private synthWarp(): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(660, t);
    osc.frequency.exponentialRampToValueAtTime(290, t + 0.075);
    osc.frequency.exponentialRampToValueAtTime(920, t + 0.16);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.13, t + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
    osc.connect(gain);
    gain.connect(this.masterGain!);
    osc.start(t);
    osc.stop(t + 0.19);
  }

  private synthScorch(): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    this.playNoise(t, 0.34, 'bandpass', 1050, 260, 0.22, 1.4);

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(145, t);
    osc.frequency.exponentialRampToValueAtTime(78, t + 0.3);

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 420;

    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.15, t + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.32);

    osc.connect(lp);
    lp.connect(gain);
    gain.connect(this.masterGain!);
    osc.start(t);
    osc.stop(t + 0.34);
  }

  private synthBossRoar(): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;

    for (const freq of [110, 164.81, 112.5]) {
      const osc = ctx.createOscillator();
      const lp = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq * 0.96, t);
      osc.frequency.linearRampToValueAtTime(freq, t + 0.12);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.88, t + 0.52);

      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(320, t);
      lp.frequency.linearRampToValueAtTime(760, t + 0.14);
      lp.frequency.exponentialRampToValueAtTime(240, t + 0.54);

      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.11, t + 0.08);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.56);

      osc.connect(lp);
      lp.connect(gain);
      gain.connect(this.masterGain!);
      osc.start(t);
      osc.stop(t + 0.58);
    }
  }

  private synthWarhorn(): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const notes = [
      { f: 146.83, start: 0, dur: 0.24 },
      { f: 220.0, start: 0.16, dur: 0.38 },
    ];
    for (const n of notes) {
      const s = t + n.start;
      const osc = ctx.createOscillator();
      const lp = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(n.f, s);

      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(480, s);
      lp.frequency.linearRampToValueAtTime(920, s + 0.09);
      lp.frequency.exponentialRampToValueAtTime(420, s + n.dur);

      gain.gain.setValueAtTime(0.0001, s);
      gain.gain.linearRampToValueAtTime(0.14, s + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0001, s + n.dur);

      osc.connect(lp);
      lp.connect(gain);
      gain.connect(this.masterGain!);
      osc.start(s);
      osc.stop(s + n.dur + 0.02);
    }
  }

  private synthTowerBuild(): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;

    // Warm masonry thump
    const thump = ctx.createOscillator();
    const tg = ctx.createGain();
    thump.type = 'sine';
    thump.frequency.setValueAtTime(160, t);
    thump.frequency.exponentialRampToValueAtTime(64, t + 0.09);
    tg.gain.setValueAtTime(0.0001, t);
    tg.gain.linearRampToValueAtTime(0.22, t + 0.006);
    tg.gain.exponentialRampToValueAtTime(0.0001, t + 0.11);
    thump.connect(tg);
    tg.connect(this.masterGain!);
    thump.start(t);
    thump.stop(t + 0.12);

    // Bright wooden/gold chime
    const chime = ctx.createOscillator();
    const cg = ctx.createGain();
    chime.type = 'triangle';
    chime.frequency.setValueAtTime(523.25, t + 0.025);
    cg.gain.setValueAtTime(0.0001, t + 0.025);
    cg.gain.linearRampToValueAtTime(0.14, t + 0.032);
    cg.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    chime.connect(cg);
    cg.connect(this.masterGain!);
    chime.start(t + 0.025);
    chime.stop(t + 0.17);
  }

  private synthTowerUpgrade(): void {
    this.synthHarpArpeggio([440, 554.37, 659.25, 880], 0.042);
  }

  private synthVanguard(): void {
    this.synthHarpArpeggio([261.63, 392.0, 523.25], 0.05);
    this.synthSwordClash();
  }

  private synthHarpArpeggio(notes: number[], spacing: number): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    for (let i = 0; i < notes.length; i++) {
      const s = t + i * spacing;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(notes[i], s);
      gain.gain.setValueAtTime(0.0001, s);
      gain.gain.linearRampToValueAtTime(0.14, s + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, s + 0.32);
      osc.connect(gain);
      gain.connect(this.masterGain!);
      osc.start(s);
      osc.stop(s + 0.34);
    }
  }

  private synthLifeLost(): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const freqs = [130.81, 196.0, 261.63];
    for (let i = 0; i < freqs.length; i++) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = i === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freqs[i], t);
      osc.frequency.exponentialRampToValueAtTime(freqs[i] * 0.94, t + 0.42);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(i === 0 ? 0.2 : 0.1, t + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.45);
      osc.connect(gain);
      gain.connect(this.masterGain!);
      osc.start(t);
      osc.stop(t + 0.48);
    }
  }

  private synthVictory(): void {
    this.synthHarpArpeggio([293.66, 369.99, 440, 587.33, 739.99, 880], 0.075);
  }

  private synthDefeat(): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const notes = [293.66, 261.63, 233.08, 220.0, 146.83];
    for (let i = 0; i < notes.length; i++) {
      const s = t + i * 0.13;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(notes[i], s);
      gain.gain.setValueAtTime(0.0001, s);
      gain.gain.linearRampToValueAtTime(0.14, s + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, s + 0.4);
      osc.connect(gain);
      gain.connect(this.masterGain!);
      osc.start(s);
      osc.stop(s + 0.42);
    }
  }
}
