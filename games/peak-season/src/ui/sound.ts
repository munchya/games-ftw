import { Music } from './music';

/** How loud each background sound should be, from 0 to 1. */
export interface Surroundings {
  wind: number;
  skis: number;
  lifts: number;
  village: number;
  groomers: number;
  /** The player's own skis, and the air rushing past. */
  edges?: number;
  rush?: number;
}

export type Cue = 'built' | 'removed' | 'goal' | 'storm' | 'night' | 'week' | 'news' | 'jump' | 'land' | 'fall' | 'beep' | 'go' | 'gate' | 'miss' | 'pole' | 'kick' | 'trick' | 'glide' | 'scrape';

const VOLUME = 0.5;
const KEY = 'peak-season.muted';
const NO_MUSIC = 'peak-season.no-music';

/** All sounds are made on the spot; there are no audio files. */
export class Sound {
  private ctx: AudioContext | null = null;
  private out: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private readonly beds = new Map<keyof Surroundings, GainNode>();
  private quiet: boolean;
  private tunes: Music | null = null;
  private noMusic = false;
  private nextBell = 0;
  private nextBird = 0;

  constructor(private readonly store: () => Storage) {
    this.quiet = false;
    try {
      this.quiet = store().getItem(KEY) === '1';
      this.noMusic = store().getItem(NO_MUSIC) === '1';
    } catch {
      // Without storage it simply starts with sound.
    }
  }

  get muted(): boolean {
    return this.quiet;
  }

  set muted(muted: boolean) {
    this.quiet = muted;
    if (this.ctx && this.out) this.out.gain.setTargetAtTime(muted ? 0 : VOLUME, this.ctx.currentTime, 0.1);
    try {
      this.store().setItem(KEY, muted ? '1' : '0');
    } catch {
      // It just won't be remembered.
    }
  }

  /** Whether there is music, apart from all other sounds. */
  get music(): boolean {
    return !this.noMusic;
  }

  set music(music: boolean) {
    this.noMusic = !music;
    // Someone who asks for music wants to hear it.
    if (music && this.quiet) this.muted = false;
    try {
      this.store().setItem(NO_MUSIC, music ? '0' : '1');
    } catch {
      // It just won't be remembered.
    }
  }

  /** Call every frame. `level` is how loud the music is, from 0 to 1. */
  play(level: number, night: boolean): void {
    if (this.ctx?.state === 'running') this.tunes?.update(this.quiet || this.noMusic ? 0 : level, night);
  }

  /** Browsers only allow sound after a click or key press. */
  unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    if (typeof AudioContext === 'undefined') return;
    const ctx = (this.ctx = new AudioContext());
    this.out = ctx.createGain();
    this.out.gain.value = this.quiet ? 0 : VOLUME;
    this.out.connect(ctx.createDynamicsCompressor()).connect(ctx.destination);
    this.tunes = new Music(ctx, this.out);
    this.noise = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

    const bed = (name: keyof Surroundings, ...sources: AudioNode[]) => {
      const gain = ctx.createGain();
      gain.gain.value = 0;
      for (const source of sources) source.connect(gain);
      gain.connect(this.out!);
      this.beds.set(name, gain);
    };
    const wind = this.filtered('lowpass', 420, 0.8);
    // Gusts: the pitch of the wind slowly goes up and down.
    this.wobble(0.13, 190, wind.frequency);
    bed('wind', wind);
    const skis = this.filtered('bandpass', 2600, 0.7);
    this.wobble(0.7, 900, skis.frequency);
    bed('skis', skis);
    bed('edges', this.filtered('bandpass', 1500, 0.55));
    bed('rush', this.filtered('bandpass', 750, 0.5));
    bed('lifts', this.hum(62, 'triangle', 0.6), this.hum(124.5, 'sine', 0.35), this.hum(187, 'sine', 0.12));
    const talk = this.filtered('bandpass', 520, 2.2);
    this.wobble(2.3, 170, talk.frequency);
    bed('village', talk);
    bed('groomers', this.hum(46, 'sawtooth', 0.5), this.hum(69.4, 'triangle', 0.5));
  }

  private filtered(type: BiquadFilterType, frequency: number, q: number): BiquadFilterNode {
    const source = this.ctx!.createBufferSource();
    source.buffer = this.noise;
    source.loop = true;
    const filter = this.ctx!.createBiquadFilter();
    Object.assign(filter, { type });
    filter.frequency.value = frequency;
    filter.Q.value = q;
    source.connect(filter);
    source.start(0, Math.random() * 2);
    return filter;
  }

  private wobble(speed: number, depth: number, target: AudioParam): void {
    const slow = this.ctx!.createOscillator();
    slow.frequency.value = speed;
    const gain = this.ctx!.createGain();
    gain.gain.value = depth;
    slow.connect(gain).connect(target);
    slow.start();
  }

  private hum(frequency: number, wave: OscillatorType, level: number): AudioNode {
    const tone = this.ctx!.createOscillator();
    tone.type = wave;
    tone.frequency.value = frequency;
    const soft = this.ctx!.createBiquadFilter();
    soft.type = 'lowpass';
    soft.frequency.value = 260;
    const gain = this.ctx!.createGain();
    gain.gain.value = level;
    tone.connect(soft).connect(gain);
    tone.start();
    return gain;
  }

  /** Call every frame. */
  surround(levels: Surroundings, bright: boolean): void {
    const { ctx } = this;
    if (!ctx || ctx.state !== 'running') return;
    const most: Required<Surroundings> = { wind: 0.35, skis: 0.07, lifts: 0.12, village: 0.2, groomers: 0.16, edges: 0.24, rush: 0.3 };
    for (const [name, gain] of this.beds) gain.gain.setTargetAtTime(Math.min(1, Math.max(0, levels[name] ?? 0)) * most[name], ctx.currentTime, name === 'edges' ? 0.06 : 0.35);
    const now = ctx.currentTime;
    if (levels.village > 0.45 && now > this.nextBell) {
      if (this.nextBell > 0) for (const [i, f] of [523, 415, 523].entries()) this.bell(f, i * 1.1, 0.08 * levels.village);
      this.nextBell = now + 45 + Math.random() * 40;
    }
    if (bright && levels.wind < 0.4 && now > this.nextBird) {
      if (this.nextBird > 0) for (let i = 0; i < 3; i++) this.tone(2900 + Math.random() * 500, 3500, 0.07, 0.02, 'sine', i * 0.13);
      this.nextBird = now + 9 + Math.random() * 16;
    }
  }

  cue(cue: Cue): void {
    if (!this.ctx || this.ctx.state !== 'running' || this.quiet) return;
    switch (cue) {
      case 'built':
        this.tone(190, 85, 0.13, 0.4);
        this.hiss(0.12, 0.16, 1100);
        return this.tone(880, 880, 0.12, 0.07, 'triangle', 0.1);
      case 'removed':
        this.tone(170, 60, 0.25, 0.3);
        return this.hiss(0.3, 0.2, 700);
      case 'goal':
        return [523, 659, 784, 1047, 1319].forEach((f, i) => this.bell(f, i * 0.11, 0.17));
      case 'storm':
        return this.hiss(2.4, 0.4, 500);
      case 'night':
        return [440, 330, 262].forEach((f, i) => this.bell(f, i * 0.35, 0.09));
      case 'week':
        this.tone(1250, 1250, 0.05, 0.05, 'square');
        return this.tone(1870, 1870, 0.16, 0.05, 'square', 0.06);
      case 'beep':
        return this.tone(620, 620, 0.12, 0.14, 'square');
      case 'go':
        return this.tone(1180, 1180, 0.45, 0.14, 'square');
      case 'kick':
        // The bar flies open.
        this.tone(150, 55, 0.2, 0.4);
        this.tone(1500, 900, 0.05, 0.1, 'square');
        return this.hiss(0.3, 0.32, 1200);
      case 'pole':
        this.tone(210, 90, 0.08, 0.2);
        return this.hiss(0.2, 0.28, 1700);
      case 'glide':
        // A ski that runs on, and the pole on the other side.
        this.tone(190, 95, 0.05, 0.09);
        return this.hiss(0.32, 0.11, 2500);
      case 'scrape':
        // The wax slips.
        return this.hiss(0.1, 0.2, 1000);
      case 'gate':
        this.tone(520, 170, 0.07, 0.3, 'triangle');
        return this.hiss(0.06, 0.24, 2400);
      case 'miss':
        this.tone(230, 210, 0.22, 0.14, 'square');
        return this.tone(170, 150, 0.4, 0.14, 'square', 0.2);
      case 'jump':
        return this.hiss(0.16, 0.14, 1900);
      case 'land':
        this.tone(120, 55, 0.16, 0.3);
        return this.hiss(0.22, 0.22, 900);
      case 'fall':
        this.tone(150, 45, 0.4, 0.4);
        return this.hiss(0.9, 0.35, 1000);
      case 'trick':
        this.bell(784, 0, 0.1);
        return this.bell(1175, 0.08, 0.12);
      case 'news':
        return this.tone(660, 700, 0.12, 0.08);
    }
  }

  private shape(seconds: number, gain: number, delay: number): GainNode {
    const node = this.ctx!.createGain();
    const start = this.ctx!.currentTime + delay;
    node.gain.setValueAtTime(0.0001, start);
    node.gain.exponentialRampToValueAtTime(gain, start + Math.min(0.02, seconds / 4));
    node.gain.exponentialRampToValueAtTime(0.0001, start + seconds);
    node.connect(this.out!);
    return node;
  }

  private tone(from: number, to: number, seconds: number, gain: number, wave: OscillatorType = 'sine', delay = 0): void {
    const start = this.ctx!.currentTime + delay;
    const tone = this.ctx!.createOscillator();
    tone.type = wave;
    tone.frequency.setValueAtTime(from, start);
    tone.frequency.exponentialRampToValueAtTime(to, start + seconds);
    tone.connect(this.shape(seconds, gain, delay));
    tone.start(start);
    tone.stop(start + seconds + 0.05);
  }

  private bell(frequency: number, delay: number, gain: number): void {
    this.tone(frequency, frequency, 1.6, gain, 'sine', delay);
    this.tone(frequency * 2.76, frequency * 2.76, 0.6, gain * 0.35, 'sine', delay);
  }

  private hiss(seconds: number, gain: number, frequency: number): void {
    const source = this.ctx!.createBufferSource();
    source.buffer = this.noise;
    const filter = this.ctx!.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = frequency;
    source.connect(filter).connect(this.shape(seconds, gain, 0));
    source.start(0, Math.random());
    source.stop(this.ctx!.currentTime + seconds + 0.05);
  }
}
