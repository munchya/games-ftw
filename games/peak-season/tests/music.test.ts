import { describe, expect, it } from 'vitest';
import { barOf, nextTune, TUNES, type TuneId } from '../src/ui/music';

const all = Object.keys(TUNES) as TuneId[];
const bars = (id: TuneId) => TUNES[id].bars.map((_, i) => barOf(id, i));

describe('The music', () => {
  it('fills every bar of the melody exactly', () => {
    for (const id of all) for (const { tune } of TUNES[id].bars) expect(tune.reduce((sum, n) => sum + n.beats, 0)).toBe(TUNES[id].beats);
  });

  it('starts every bar with a note that belongs to its chord', () => {
    for (const id of all) for (const { tune, chord } of TUNES[id].bars) expect(chord.map(n => n % 12)).toContain(tune[0].midi % 12);
  });

  it('is slow, in minor, and comes home at the end', () => {
    for (const id of all) {
      const { tempo, bars: list } = TUNES[id];
      expect(tempo).toBeLessThan(90);
      const [first, last] = [list[0].chord, list.at(-1)!.chord];
      expect(last).toEqual(first);
      const root = first[0];
      expect(first.map(n => (n - root) % 12)).toContain(3);
      expect(list.at(-1)!.tune.at(-1)!.midi % 12).toBe(root % 12);
    }
  });

  it('keeps the melody above what goes with it, and louder', () => {
    for (const id of all) for (const notes of bars(id)) {
      const melody = notes.filter(n => n.part === 'melody');
      const rest = notes.filter(n => n.part !== 'melody');
      expect(Math.min(...melody.map(n => n.gain))).toBeGreaterThan(Math.max(...rest.map(n => n.gain)));
      for (const n of notes) expect(n.at).toBeGreaterThanOrEqual(0);
      for (const n of notes) expect(n.at).toBeLessThan(TUNES[id].beats);
    }
  });

  it('plays another tune each time by day, and the quiet one at night', () => {
    const first = nextTune(null, false);
    const second = nextTune(first, false);
    expect(second).not.toBe(first);
    expect(nextTune(second, false)).toBe(first);
    expect(nextTune(first, true)).toBe('night');
    expect(nextTune('night', false)).not.toBe('night');
  });
});
