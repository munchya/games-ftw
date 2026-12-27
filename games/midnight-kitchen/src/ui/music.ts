import { seeded } from '../../../shared/random';
import type { MapId } from '../sim/types';

type Voice = 'bass' | 'pluck' | 'pad' | 'bell' | 'shaker' | 'thump';

/** Times are in beats from the start of the bar; `midi` is the pitch, 60 being middle C. */
export interface Note {
  voice: Voice;
  at: number;
  beats: number;
  midi: number;
  gain: number;
}

interface Song {
  /** Beats per minute. */
  tempo: number;
  /** One per bar, lowest note first. */
  chords: number[][];
  /** Notes the tune may use. */
  scale: number[];
  lead: 'pluck' | 'bell';
  /** How late every second half beat comes, in beats. */
  swing: number;
  seed: number;
}

const SONGS: Record<MapId, Song> = {
  // Tiptoeing through a dark kitchen.
  kitchen: {
    tempo: 96, lead: 'pluck', swing: 0.14, seed: 11,
    chords: [[45, 60, 64, 67], [50, 60, 65, 69], [45, 60, 64, 67], [52, 62, 68, 71], [53, 60, 64, 69], [50, 60, 65, 69], [52, 62, 68, 71], [45, 60, 64, 69]],
    scale: [69, 72, 74, 76, 79, 81],
  },
  // A lazy evening outside.
  picnic: {
    tempo: 108, lead: 'pluck', swing: 0.08, seed: 23,
    chords: [[43, 59, 62, 67], [40, 59, 64, 67], [48, 60, 64, 67], [50, 57, 62, 66], [43, 59, 62, 67], [47, 59, 62, 66], [48, 60, 64, 67], [50, 60, 62, 66]],
    scale: [67, 69, 71, 74, 76, 79],
  },
  // Cold, still and glassy.
  fridge: {
    tempo: 84, lead: 'bell', swing: 0, seed: 37,
    chords: [[50, 60, 65, 69], [46, 62, 65, 69], [41, 60, 64, 69], [48, 60, 64, 67], [50, 60, 65, 69], [43, 62, 65, 70], [46, 62, 65, 69], [48, 62, 64, 67]],
    scale: [74, 77, 79, 81, 84, 86],
  },
};

/** The tune of a two-bar phrase; the same number always gives the same one. */
function phrase({ scale, seed }: Song, number: number): { at: number; step: number; beats: number }[] {
  const random = seeded(seed * 97 + number);
  const notes: { at: number; step: number; beats: number }[] = [];
  let step = Math.floor(random() * scale.length);
  for (let at = 0; at < 7; ) {
    const beats = [0.5, 0.5, 1, 1, 1.5][Math.floor(random() * 5)];
    if (random() < 0.78) notes.push({ at, step, beats });
    // Mostly small steps, so it can be hummed.
    step = Math.min(scale.length - 1, Math.max(0, step + [-2, -1, -1, 1, 1, 2][Math.floor(random() * 6)]));
    at += beats;
  }
  return notes;
}

/** Which phrase plays in each two bars, so that parts of the tune come back. */
const FORM = [0, 1, 0, 2, 3, 1, 3, 2];

/** Everything that sounds in one bar of four beats. `lively` adds the drums and a busier backing. */
export function barOf(map: MapId, bar: number, lively: boolean): Note[] {
  const song = SONGS[map];
  const [root, ...chord] = song.chords[bar % song.chords.length];
  const late = (at: number) => at + (at % 1 === 0.5 ? song.swing : 0);
  const notes: Note[] = chord.map(midi => ({ voice: 'pad', at: 0, beats: 4, midi, gain: 0.05 }));

  for (const at of lively ? [0, 1.5, 2, 3] : [0, 2]) {
    notes.push({ voice: 'bass', at: late(at), beats: 0.9, midi: at === 3 || at === 1.5 ? root + 7 : root, gain: 0.34 });
  }
  const offBeats = lively ? [0.5, 1.5, 2.5, 3.5] : [1, 3];
  offBeats.forEach((at, i) => {
    notes.push({ voice: song.lead, at: late(at), beats: 0.4, midi: chord[i % chord.length], gain: 0.1 });
    notes.push({ voice: song.lead, at: late(at), beats: 0.4, midi: chord[(i + 1) % chord.length], gain: 0.08 });
  });

  const half = (bar % 2) * 4;
  for (const { at, step, beats } of phrase(song, FORM[Math.floor(bar / 2) % FORM.length])) {
    if (at < half || at >= half + 4) continue;
    notes.push({ voice: song.lead, at: late(at - half), beats, midi: song.scale[step], gain: 0.2 });
  }

  if (lively) {
    for (const at of [0, 2]) notes.push({ voice: 'thump', at, beats: 0.3, midi: 36, gain: 0.4 });
    for (let at = 0; at < 4; at += 0.5) notes.push({ voice: 'shaker', at: late(at), beats: 0.1, midi: 90, gain: at % 1 ? 0.07 : 0.035 });
  }
  return notes;
}

export interface Mood {
  map: MapId;
  /** A wave is under way. */
  lively: boolean;
  /** 0 is silent, 1 is full. */
  volume: number;
}

const LOOK_AHEAD = 0.25;
const LOUDNESS = 0.42;
const hertz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

/** Plays the songs, made on the spot like every other sound. */
export class Music {
  private readonly out: GainNode;
  private volume = 0;
  private map: MapId | null = null;
  private bar = 0;
  /** When the next bar starts, on the audio clock. */
  private next = 0;

  constructor(
    private readonly ctx: AudioContext,
    to: AudioNode,
    private readonly noise: AudioBuffer,
  ) {
    this.out = ctx.createGain();
    this.out.gain.value = 0;
    this.out.connect(to);
  }

  /** Call once per frame; when frames stop, so does the music. */
  update({ map, lively, volume }: Mood): void {
    const now = this.ctx.currentTime;
    if (volume !== this.volume) {
      this.volume = volume;
      this.out.gain.setTargetAtTime(volume * LOUDNESS, now, 0.25);
    }
    if (map !== this.map) {
      this.map = map;
      this.bar = 0;
      this.next = Math.max(this.next, now + 0.1);
    }
    if (volume === 0) return;
    // After a break, pick up from here instead of catching up.
    if (this.next < now) this.next = now + 0.05;
    if (this.next > now + LOOK_AHEAD) return;
    const beat = 60 / SONGS[map].tempo;
    for (const note of barOf(map, this.bar, lively)) this.play(note, this.next + note.at * beat, note.beats * beat);
    this.next += 4 * beat;
    this.bar++;
  }

  private play({ voice, midi, gain }: Note, start: number, seconds: number): void {
    const f = hertz(midi);
    switch (voice) {
      case 'bass':
        return this.tone('triangle', f, start, seconds, gain, 0.01);
      case 'pluck':
        this.tone('triangle', f, start, Math.min(0.5, seconds + 0.15), gain, 0.004);
        return this.tone('sine', f * 2, start, 0.12, gain * 0.35, 0.003);
      case 'bell':
        this.tone('sine', f, start, seconds + 1.1, gain, 0.004);
        return this.tone('sine', f * 3.01, start, 0.5, gain * 0.18, 0.003);
      case 'pad':
        return this.tone('sine', f, start, seconds, gain, seconds * 0.35);
      case 'thump':
        return this.tone('sine', 95, start, 0.2, gain, 0.004, 42);
      case 'shaker':
        return this.shake(start, gain);
    }
  }

  private tone(wave: OscillatorType, from: number, start: number, seconds: number, gain: number, attack: number, to = from): void {
    const oscillator = this.ctx.createOscillator();
    oscillator.type = wave;
    oscillator.frequency.setValueAtTime(from, start);
    if (to !== from) oscillator.frequency.exponentialRampToValueAtTime(to, start + seconds);
    oscillator.connect(this.envelope(start, seconds, gain, attack));
    oscillator.start(start);
    oscillator.stop(start + seconds);
  }

  private shake(start: number, gain: number): void {
    const source = this.ctx.createBufferSource();
    source.buffer = this.noise;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 6500;
    source.connect(filter).connect(this.envelope(start, 0.06, gain, 0.003));
    source.start(start);
    source.stop(start + 0.06);
  }

  private envelope(start: number, seconds: number, gain: number, attack: number): AudioNode {
    const node = this.ctx.createGain();
    node.gain.setValueAtTime(0.0001, start);
    node.gain.linearRampToValueAtTime(gain, start + attack);
    node.gain.exponentialRampToValueAtTime(0.0008, start + seconds);
    node.connect(this.out);
    return node;
  }
}
