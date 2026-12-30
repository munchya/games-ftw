/** Times are in beats from the start of the bar; `midi` is the pitch, 60 being middle C. */
export interface Note {
  part: 'melody' | 'chord' | 'bass' | 'strings';
  at: number;
  beats: number;
  midi: number;
  gain: number;
}

interface Bar {
  /** Lowest note first. */
  chord: number[];
  tune: { midi: number; beats: number }[];
}

interface Tune {
  /** Beats per minute. */
  tempo: number;
  /** Beats in a bar. */
  beats: number;
  bars: Bar[];
}

const STEPS: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
/** "F#5" and the like. */
function pitch(name: string): number {
  const [, letter, sign, octave] = /^([A-G])([#b]?)(\d)$/.exec(name)!;
  return STEPS[letter] + (sign === '#' ? 1 : sign === 'b' ? -1 : 0) + 12 * (Number(octave) + 1);
}

/** Root in the left hand, then three notes around middle C. */
const CHORDS: Record<string, string> = {
  Am: 'A2 E3 A3 C4', F: 'F2 F3 A3 C4', C: 'C3 E3 G3 C4', G: 'G2 D3 G3 B3', Dm: 'D3 F3 A3 D4', E: 'E2 E3 G#3 B3',
  Em: 'E2 E3 G3 B3', D: 'D3 F#3 A3 D4', B7: 'B2 D#3 F#3 A3', Bb: 'Bb2 F3 Bb3 D4', Gm: 'G2 D3 G3 Bb3', A: 'A2 E3 A3 C#4',
};

/** Bars are written as "chord note:beats note:beats", with a line between them. */
function write(tempo: number, beats: number, text: string): Tune {
  const bars = text.split('|').map(bar => {
    const [chord, ...notes] = bar.trim().split(/\s+/);
    return {
      chord: CHORDS[chord].split(' ').map(pitch),
      tune: notes.map(note => {
        const [name, length] = note.split(':');
        return { midi: pitch(name), beats: Number(length) };
      }),
    };
  });
  return { tempo, beats, bars };
}

export const TUNES = {
  // A slow waltz over a snowy square.
  waltz: write(80, 3, `
    Am E5:2 C5:1 | F A4:2 C5:1 | C G5:2 E5:1 | G D5:3 | Am E5:2 C5:1 | Dm F5:1.5 E5:0.5 D5:1 | E B4:2 G#4:1 | Am A4:3 |
    Am E5:2 C5:1 | F A5:2 G5:1 | C G5:1.5 F5:0.5 E5:1 | G D5:2 B4:1 | F C5:2 A4:1 | Dm D5:1 E5:1 F5:1 | E E5:1 D5:1 B4:1 | Am A4:3 |
    F A4:1 C5:1 F5:1 | C E5:2 G5:1 | G D5:2 B4:1 | Am C5:3 | F A5:2 F5:1 | C G5:1 E5:1 C5:1 | Dm F5:2 D5:1 | E E5:3 |
    Am E5:2 C5:1 | F A4:2 C5:1 | C G5:2 E5:1 | G D5:3 | F C5:1 D5:1 C5:1 | Dm A4:2 F4:1 | E G#4:2 B4:1 | Am A4:3`),
  // The last lift down.
  lift: write(68, 4, `
    Em B4:1 E5:1 G5:2 | C E5:3 D5:1 | G D5:2 B4:2 | D A4:4 | Em B4:1 E5:1 G5:2 | C G5:1 F#5:1 E5:2 | Am C5:2 A4:2 | B7 B4:4 |
    G D5:2 G5:2 | D F#5:3 D5:1 | C E5:2 G5:2 | G D5:4 | Am C5:2 E5:2 | Em B4:2 G4:2 | B7 A4:2 F#4:2 | Em G4:1 F#4:1 E4:2`),
  // Windows go dark one by one.
  night: write(58, 4, `
    Dm A5:3 F5:1 | Bb D5:4 | F C5:2 F5:2 | C E5:4 | Gm D5:2 Bb4:2 | Dm A4:4 | Gm Bb4:1 D5:1 G5:2 | A E5:3 C#5:1 |
    Dm A5:2 F5:1 D5:1 | Bb F5:3 D5:1 | F C5:4 | C E5:2 G5:2 | Gm D5:3 Bb4:1 | Dm F5:2 D5:2 | A E5:2 C#5:2 | Dm D5:4`),
};
export type TuneId = keyof typeof TUNES;

/** By day the two tunes take turns. */
export function nextTune(last: TuneId | null, night: boolean): TuneId {
  return night ? 'night' : last === 'waltz' ? 'lift' : 'waltz';
}

/** Everything that sounds in one bar. */
export function barOf(id: TuneId, number: number): Note[] {
  const { beats, bars } = TUNES[id];
  const { chord: [root, ...chord], tune } = bars[number];
  const notes: Note[] = [{ part: 'bass', at: 0, beats, midi: root, gain: 0.15 }];
  for (const midi of chord) notes.push({ part: 'strings', at: 0, beats, midi, gain: 0.026 });
  // The left hand goes up through the chord and back, and at night only up.
  const order = beats === 3 ? [0, 1, 2, 1, 0] : [0, 1, 2, 1, 2, 1, 0];
  const step = id === 'night' ? 1 : 0.5;
  for (let i = 0; (i + 1) * step < beats; i++) notes.push({ part: 'chord', at: (i + 1) * step, beats: 1, midi: chord[order[i]], gain: 0.05 });
  let at = 0;
  for (const { midi, beats: length } of tune) {
    notes.push({ part: 'melody', at, beats: length, midi, gain: at === 0 ? 0.27 : 0.23 });
    at += length;
  }
  return notes;
}

const LOOK_AHEAD = 0.25;
const LOUDNESS = 0.6;
/** Seconds of only wind between two tunes. */
const BREAK = [9, 18];
const hertz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

/** Plays the tunes on a soft piano with strings behind it, made on the spot like every other sound. */
export class Music {
  private readonly out: GainNode;
  private readonly piano: AudioNode;
  private readonly strings: AudioNode;
  private volume = 0;
  private tune: TuneId | null = null;
  private bar = 0;
  /** When the next bar starts, on the audio clock. */
  private next = 0;

  constructor(
    private readonly ctx: AudioContext,
    to: AudioNode,
  ) {
    this.out = ctx.createGain();
    this.out.gain.value = 0;
    this.out.connect(to);
    // An echo like in a wide valley.
    const echo = ctx.createConvolver();
    const seconds = 3.2;
    const room = ctx.createBuffer(2, Math.ceil(ctx.sampleRate * seconds), ctx.sampleRate);
    for (const side of [0, 1]) {
      const data = room.getChannelData(side);
      for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 3;
    }
    echo.buffer = room;
    const wet = ctx.createGain();
    wet.gain.value = 0.4;
    echo.connect(wet).connect(this.out);
    const soft = (frequency: number) => {
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = frequency;
      filter.connect(this.out);
      filter.connect(echo);
      return filter;
    };
    this.piano = soft(2600);
    this.strings = soft(900);
  }

  /** Call once per frame, `volume` from 0 to 1. When frames stop, so does the music. */
  update(volume: number, night: boolean): void {
    const now = this.ctx.currentTime;
    if (Math.abs(volume - this.volume) > 0.01 || (volume === 0 && this.volume > 0)) {
      this.volume = volume;
      this.out.gain.setTargetAtTime(volume * LOUDNESS, now, 0.5);
    }
    if (volume === 0) return;
    // After a pause, pick up from here instead of catching up.
    if (this.next < now) this.next = now + 0.05;
    if (this.next > now + LOOK_AHEAD) return;
    if (this.bar === 0 || !this.tune) this.tune = nextTune(this.tune, night);
    const { tempo, beats, bars } = TUNES[this.tune];
    // It slows down a little to end.
    const beat = (60 / tempo) * (this.bar >= bars.length - 2 ? 1.12 : 1);
    for (const note of barOf(this.tune, this.bar)) this.play(note, this.next + note.at * beat + Math.random() * 0.018, note.beats * beat);
    this.next += beats * beat;
    this.bar++;
    if (this.bar === bars.length) {
      this.bar = 0;
      this.next += BREAK[0] + Math.random() * (BREAK[1] - BREAK[0]);
    }
  }

  private play({ part, midi, gain }: Note, start: number, seconds: number): void {
    const f = hertz(midi);
    if (part === 'strings') {
      // Two that are not quite in tune sound like many.
      for (const off of [-4, 4]) this.tone('sawtooth', f, start, seconds * 1.35, gain, seconds * 0.45, this.strings, off);
      return;
    }
    const ring = part === 'melody' ? seconds + 1.6 : seconds + 1;
    this.tone('sine', f, start, ring, gain, 0.012, this.piano);
    this.tone('sine', f * 2, start, ring * 0.55, gain * 0.28, 0.008, this.piano);
    this.tone('sine', f * 3, start, ring * 0.3, gain * 0.1, 0.006, this.piano);
  }

  private tone(wave: OscillatorType, frequency: number, start: number, seconds: number, gain: number, attack: number, to: AudioNode, detune = 0): void {
    const oscillator = this.ctx.createOscillator();
    oscillator.type = wave;
    oscillator.frequency.value = frequency;
    oscillator.detune.value = detune;
    const loud = this.ctx.createGain();
    loud.gain.setValueAtTime(0, start);
    loud.gain.linearRampToValueAtTime(gain, start + attack);
    loud.gain.exponentialRampToValueAtTime(gain * 0.004, start + seconds);
    loud.gain.linearRampToValueAtTime(0, start + seconds + 0.03);
    oscillator.connect(loud).connect(to);
    oscillator.start(start);
    oscillator.stop(start + seconds + 0.04);
  }
}
