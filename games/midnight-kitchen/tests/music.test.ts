import { expect, test } from 'vitest';
import { MAP_IDS } from '../src/data/maps';
import { barOf } from '../src/ui/music';

test.each(MAP_IDS)('every bar on %s has sane notes that fit', map => {
  for (let bar = 0; bar < 32; bar++) {
    for (const lively of [false, true]) {
      const notes = barOf(map, bar, lively);
      expect(notes.length).toBeGreaterThan(4);
      for (const { at, beats, midi, gain } of notes) {
        expect(at).toBeGreaterThanOrEqual(0);
        expect(at).toBeLessThan(4);
        expect(beats).toBeGreaterThan(0);
        expect(midi).toBeGreaterThanOrEqual(28);
        expect(midi).toBeLessThanOrEqual(96);
        expect(gain).toBeGreaterThan(0);
        expect(gain).toBeLessThanOrEqual(0.4);
      }
    }
  }
});

test('the drums only play during a wave, and each map has its own tune', () => {
  const voices = (lively: boolean) => new Set(barOf('kitchen', 0, lively).map(n => n.voice));
  expect(voices(true)).toContain('thump');
  expect(voices(false)).not.toContain('thump');
  const tunes = MAP_IDS.map(map => JSON.stringify(barOf(map, 0, false)));
  expect(new Set(tunes).size).toBe(3);
});

test('the music is the same every time', () => {
  expect(barOf('picnic', 5, true)).toEqual(barOf('picnic', 5, true));
});
