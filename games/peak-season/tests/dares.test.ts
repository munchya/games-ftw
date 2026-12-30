import { describe, expect, it } from 'vitest';
import { climbs, Dares } from '../src/sim/dares';
import type { Strider } from '../src/sim/stride';

const LENGTH = 1000;
const skier = (more: { at?: number; climb?: number; drafting?: boolean } = {}) => ({ at: more.at ?? 0, drafting: more.drafting ?? false, ride: { climb: more.climb ?? 0, fallen: 0 } }) as unknown as Strider;
/** Waits until there is something to try. */
function begin(dares: Dares, strider: Strider, others: { id: number; at: number }[] = []): string {
  for (let i = 0; i < 20 && !dares.now; i++) dares.step(strider, others, null, 1);
  return dares.now!.text;
}

describe('challenges on a lap', () => {
  it('count everyone who is passed, once, also over the start', () => {
    const dares = new Dares(LENGTH, () => 0);
    const others = [1, 2, 3, 4, 5].map(id => ({ id, at: (990 + id * 4) % LENGTH }));
    expect(begin(dares, skier({ at: 985 }), others)).toContain('Pass 5');
    const told = Array.from({ length: 60 }, (_, i) => dares.step(skier({ at: 985 + i }), others, 'good', 0.1)).filter(Boolean);
    expect(told).toEqual(['Pass 5 skiers']);
    expect(dares.count).toBe(1);
    // Then comes another one.
    expect(begin(dares, skier({ at: 1045 }), others)).not.toContain('Pass 5');
  });

  it('ask for nobody else on an empty trail', () => {
    expect(begin(new Dares(LENGTH, () => 0), skier())).toContain('good strokes');
  });

  it('start again after a bad stroke', () => {
    const dares = new Dares(LENGTH, () => 0);
    begin(dares, skier());
    for (let i = 0; i < 24; i++) dares.step(skier(), [], 'good', 0.5);
    dares.step(skier(), [], 'early', 0.1);
    expect(dares.now!.done).toBe(0);
    let told = null;
    for (let i = 0; i < 25; i++) told = dares.step(skier(), [], 'good', 0.5);
    expect(told).toContain('good strokes');
  });

  it('end on a hill as soon as someone rests, and are done at its top', () => {
    const rise = (at: number) => Math.max(0, 20 - at / 10);
    for (const rests of [true, false]) {
      const dares = new Dares(LENGTH, rise);
      expect(begin(dares, skier({ climb: 0.1 }))).toContain('Climb');
      let told: string | null = null;
      for (let at = 0; at < 200 && dares.now; at += 2) told = dares.step(skier({ at, climb: 0.1 }), [], rests && at > 50 ? null : 'good', 0.5);
      expect(told !== null).toBe(!rests);
      expect(dares.count).toBe(rests ? 0 : 1);
    }
  });

  it('know how far it is up to the next top', () => {
    expect(climbs([0, 5, 4, 10, 2, 0])).toEqual([10, 5, 6, 0, 0, 10].map((n, i) => (i === 4 ? 0 : n)));
  });
});
