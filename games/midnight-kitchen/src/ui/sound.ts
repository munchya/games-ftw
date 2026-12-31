import type { GameEvent } from '../sim/game';
import { BOSSES } from '../data/enemies';
import type { MapId, PowerKind, ShooterKind } from '../sim/types';
import type { Store } from './best';
import { Music } from './music';

const MAX_PER_FRAME = 6;
/** Two sounds of one kind closer than this just get louder, so the second is dropped. */
const MIN_GAP_SECONDS = 0.045;
const VOLUME = 0.32;
/** Share of the music left while the game is paused. */
const HUSHED = 0.45;
const KEY = 'games-ftw.midnight-kitchen.sound';

/** Most important first. */
const PRIORITY: GameEvent['type'][] = [
  'won', 'lost', 'power', 'unlocked', 'leaked', 'waveStarted', 'waveCleared', 'picked', 'built', 'upgraded', 'sold', 'webbed', 'healed', 'killed', 'shot', 'ground',
];

/** The events worth hearing in one frame. */
export function audible(events: GameEvent[]): GameEvent[] {
  return events
    .filter(e => PRIORITY.includes(e.type))
    .sort((a, b) => PRIORITY.indexOf(a.type) - PRIORITY.indexOf(b.type))
    .slice(0, MAX_PER_FRAME);
}

interface Tone {
  from: number;
  to: number;
  seconds: number;
  gain: number;
  wave?: OscillatorType;
  delay?: number;
}

/** All sounds are made on the spot; there are no audio files. */
export class Sound {
  private silent = false;
  private musicWanted = true;
  private music: Music | null = null;
  private ctx: AudioContext | null = null;
  private out: AudioNode | null = null;
  private noise: AudioBuffer | null = null;
  private readonly lastPlayed = new Map<string, number>();

  constructor(private readonly store: () => Store) {
    try {
      const saved = JSON.parse(store().getItem(KEY) ?? 'null');
      this.silent = saved?.muted === true;
      this.musicWanted = saved?.music !== false;
    } catch {
      // Blocked or garbled: everything on, as for a new player.
    }
  }

  /** No sound at all, music included. */
  get muted(): boolean {
    return this.silent;
  }

  set muted(value: boolean) {
    this.silent = value;
    this.remember();
  }

  get musicOn(): boolean {
    return this.musicWanted;
  }

  set musicOn(value: boolean) {
    this.musicWanted = value;
    this.remember();
  }

  private remember(): void {
    try {
      this.store().setItem(KEY, JSON.stringify({ muted: this.silent, music: this.musicWanted }));
    } catch {
      // Then it is forgotten next time.
    }
  }

  /** Keeps the music going; call once per frame. */
  accompany(map: MapId, lively: boolean, paused: boolean): void {
    if (this.ctx?.state !== 'running') return;
    this.music?.update({ map, lively: lively && !paused, volume: this.silent || !this.musicWanted ? 0 : paused ? HUSHED : 1 });
  }

  /** Browsers only allow sound after a click or key press. */
  unlock(): void {
    if (!this.ctx) {
      if (typeof AudioContext === 'undefined') return;
      this.ctx = new AudioContext();
      const volume = this.ctx.createGain();
      volume.gain.value = VOLUME;
      const limiter = this.ctx.createDynamicsCompressor();
      volume.connect(limiter).connect(this.ctx.destination);
      this.out = volume;
      this.noise = this.ctx.createBuffer(1, this.ctx.sampleRate / 2, this.ctx.sampleRate);
      const data = this.noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      this.music = new Music(this.ctx, limiter, this.noise);
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  play(events: GameEvent[]): void {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    for (const event of audible(events)) {
      const key = event.type === 'shot' ? `shot ${event.shot.kind}` : event.type;
      const now = this.ctx.currentTime;
      if (now - (this.lastPlayed.get(key) ?? -1) < MIN_GAP_SECONDS) continue;
      this.lastPlayed.set(key, now);
      this.playOne(event);
    }
  }

  private playOne(event: GameEvent): void {
    switch (event.type) {
      case 'shot':
        return this.shot(event.shot.kind);
      case 'killed':
        if (BOSSES.has(event.enemy)) return this.tune([392, 523, 659, 784], 0.09);
        this.tone({ from: 520, to: 190, seconds: 0.09, gain: 0.22, wave: 'square' });
        return this.hiss(0.05, 0.16, 2400);
      case 'leaked':
        return this.tone({ from: 260, to: 90, seconds: 0.32, gain: 0.5, wave: 'sawtooth' });
      case 'waveStarted':
        return this.tune([330, 440], 0.12);
      case 'waveCleared':
        return this.tune([523, 659, 784], 0.1);
      case 'won':
        return this.tune([523, 659, 784, 1047, 784, 1047], 0.15);
      case 'lost':
        return this.tune([392, 330, 262, 196], 0.22);
      case 'power':
        return this.power(event.power);
      case 'unlocked':
        return this.tune([659, 784, 988, 1319], 0.09);
      case 'webbed':
        this.tone({ from: 700, to: 240, seconds: 0.16, gain: 0.16, wave: 'triangle' });
        return this.hiss(0.14, 0.14, 3200);
      case 'healed':
        return this.tone({ from: 520, to: 780, seconds: 0.22, gain: 0.07 });
      case 'built':
        this.tone({ from: 170, to: 80, seconds: 0.1, gain: 0.35 });
        return this.hiss(0.05, 0.12, 700);
      case 'upgraded':
        return this.tune([587, 880, 1175], 0.06);
      case 'sold':
        return this.tune([880, 660], 0.06);
      case 'picked':
        return this.tune([523, 784, 1047], 0.08);
      case 'ground':
        this.hiss(0.16, 0.13, 3800);
        return this.tone({ from: 240, to: 170, seconds: 0.1, gain: 0.08, wave: 'triangle' });
      case 'hit':
      case 'offered':
      case 'patch':
      case 'split':
      case 'landed':
        return;
    }
  }

  private power(kind: PowerKind): void {
    if (kind === 'rush') return this.tune([523, 659, 784, 1047, 1319, 1568], 0.05);
    if (kind === 'freeze') {
      this.hiss(0.45, 0.4, 5200);
      return [2093, 1568, 2637].forEach((f, i) => this.tone({ from: f, to: f * 0.7, seconds: 0.5, gain: 0.12, delay: i * 0.05 }));
    }
    this.tone({ from: 120, to: 34, seconds: 0.5, gain: 0.8 });
    this.hiss(0.48, 0.6, 1100);
    return this.tone({ from: 1900, to: 2500, seconds: 0.4, gain: 0.07 });
  }

  private shot(kind: ShooterKind): void {
    switch (kind) {
      case 'arrow':
        return this.tone({ from: 900, to: 420, seconds: 0.05, gain: 0.13, wave: 'triangle' });
      case 'cannon':
        this.tone({ from: 190, to: 55, seconds: 0.14, gain: 0.5 });
        return this.hiss(0.07, 0.22, 1500);
      case 'frost':
        this.tone({ from: 1500, to: 2100, seconds: 0.1, gain: 0.09 });
        return this.tone({ from: 2100, to: 2600, seconds: 0.09, gain: 0.05, delay: 0.04 });
      case 'sniper':
        this.hiss(0.12, 0.28, 900);
        return this.tone({ from: 620, to: 130, seconds: 0.12, gain: 0.2, wave: 'triangle' });
    }
  }

  private tune(notes: number[], gap: number): void {
    notes.forEach((f, i) => this.tone({ from: f, to: f, seconds: gap * 1.8, gain: 0.3, wave: 'triangle', delay: i * gap }));
  }

  private tone({ from, to, seconds, gain, wave = 'sine', delay = 0 }: Tone): void {
    const ctx = this.ctx!;
    const start = ctx.currentTime + delay;
    const oscillator = ctx.createOscillator();
    oscillator.type = wave;
    oscillator.frequency.setValueAtTime(from, start);
    oscillator.frequency.exponentialRampToValueAtTime(to, start + seconds);
    oscillator.connect(this.fade(start, seconds, gain));
    oscillator.start(start);
    oscillator.stop(start + seconds);
  }

  private hiss(seconds: number, gain: number, frequency: number): void {
    const ctx = this.ctx!;
    const source = ctx.createBufferSource();
    source.buffer = this.noise;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = frequency;
    source.connect(filter).connect(this.fade(ctx.currentTime, seconds, gain));
    source.start();
    source.stop(ctx.currentTime + seconds);
  }

  private fade(start: number, seconds: number, gain: number): AudioNode {
    const node = this.ctx!.createGain();
    node.gain.setValueAtTime(gain, start);
    node.gain.exponentialRampToValueAtTime(0.001, start + seconds);
    node.connect(this.out!);
    return node;
  }
}
