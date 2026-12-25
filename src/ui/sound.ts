import type { GameEvent } from '../sim/game';
import type { TowerKind } from '../sim/types';

const MAX_PER_FRAME = 6;
/** Two sounds of one kind closer than this just get louder, so the second is dropped. */
const MIN_GAP_SECONDS = 0.045;
const VOLUME = 0.32;

/** Most important first. */
const PRIORITY: GameEvent['type'][] = ['won', 'lost', 'leaked', 'waveStarted', 'waveCleared', 'killed', 'shot'];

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
  muted = false;
  private ctx: AudioContext | null = null;
  private out: AudioNode | null = null;
  private noise: AudioBuffer | null = null;
  private readonly lastPlayed = new Map<string, number>();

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
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  play(events: GameEvent[]): void {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    for (const event of audible(events)) {
      const key = event.type === 'shot' ? `shot ${event.kind}` : event.type;
      const now = this.ctx.currentTime;
      if (now - (this.lastPlayed.get(key) ?? -1) < MIN_GAP_SECONDS) continue;
      this.lastPlayed.set(key, now);
      this.playOne(event);
    }
  }

  private playOne(event: GameEvent): void {
    switch (event.type) {
      case 'shot':
        return this.shot(event.kind);
      case 'killed':
        if (event.enemy === 'boss') return this.tune([392, 523, 659, 784], 0.09);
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
      case 'hit':
        return;
    }
  }

  private shot(kind: TowerKind): void {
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
