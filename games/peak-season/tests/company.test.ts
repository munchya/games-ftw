import { describe, expect, it } from 'vitest';
import { seeded } from '../../shared/random';
import { NORDIC, TRAIL } from '../src/data/trail';
import { Company, laneOf } from '../src/sim/company';

describe('others on the slope while the player skis', () => {
  it('spreads people over the whole slope, more of them on a busy one', () => {
    const [quiet, busy] = [new Company(2000, 1, 30, seeded(1)), new Company(2000, 25, 30, seeded(1))];
    expect(quiet.people.length).toBeGreaterThan(3);
    expect(busy.people.length).toBeGreaterThan(quiet.people.length * 2);
    // Nowhere a long stretch without anyone.
    const spots = busy.people.map(p => p.done).sort((a, b) => a - b);
    expect(Math.max(...spots.slice(1).map((s, i) => s - spots[i]))).toBeLessThan(150);
  });

  it('is empty when nobody skis at all', () => {
    expect(new Company(2000, 0, 0).people).toEqual([]);
  });

  it('starts again at the top while the slope is open, and goes home after that', () => {
    const company = new Company(500, 10, 10, seeded(2));
    const { length } = company.people;
    for (let i = 0; i < 60 * 200; i++) company.step(1 / 60, true);
    expect(company.people.length).toBe(length);
    expect(company.people.every(p => p.done >= 0 && p.done <= 500)).toBe(true);
    for (let i = 0; i < 60 * 200; i++) company.step(1 / 60, false);
    expect(company.people.length).toBe(0);
  });

  it('lets people get up again after somebody ran into them', () => {
    const company = new Company(900, 4, 10, seeded(3));
    const [one] = company.people;
    const { done } = one;
    company.knock(one.id);
    company.step(1, true);
    expect(one.fallen).toBeGreaterThan(0);
    expect(one.done).toBe(done);
    for (let i = 0; i < 300; i++) company.step(1 / 60, true);
    expect(one.fallen).toBe(0);
    expect(one.done).not.toBe(done);
    company.knock(-1);
  });

  it('goes around and around on a trail, at the speed of cross-country skiers', () => {
    const company = new Company(1500, 6, 6, seeded(4), true);
    const { length } = company.people;
    expect(length).toBeGreaterThan(3);
    for (const { kind, speed } of company.people) expect(speed / NORDIC.speed[kind]).toBeCloseTo(1, 0);
    const [one] = company.people;
    let last = one.done;
    let laps = 0;
    for (let i = 0; i < 60 * 900; i++) {
      company.step(1 / 60, true);
      // Nobody disappears where laps end.
      const ahead = (one.done - last + 1500) % 1500;
      expect(ahead).toBeLessThan(0.2);
      if (one.done < last) laps++;
      last = one.done;
    }
    expect(laps).toBeGreaterThan(0);
    expect(company.people.length).toBe(length);
  });
});

describe('lanes of a trail', () => {
  const me = { at: 500, speed: 5 };
  const slow = (at: number, more = {}) => ({ at, speed: 3, aside: TRAIL.tracks, ...more });

  it('are the tracks on the right, and the middle to pass someone slower', () => {
    expect(laneOf(me, [], 1500)).toBe(TRAIL.tracks);
    expect(laneOf(me, [slow(530)], 1500)).toBe(TRAIL.tracks);
    expect(laneOf(me, [slow(503)], 1500)).toBe(0);
    expect(laneOf(me, [slow(498)], 1500)).toBe(0);
    expect(laneOf(me, [slow(480)], 1500)).toBe(TRAIL.tracks);
  });

  it('do not change for someone faster, or in the middle already', () => {
    expect(laneOf(me, [slow(503, { speed: 6 })], 1500)).toBe(TRAIL.tracks);
    expect(laneOf(me, [slow(503, { aside: 0 })], 1500)).toBe(TRAIL.tracks);
  });

  it('also work where laps end', () => {
    expect(laneOf({ at: 1498, speed: 5 }, [slow(1)], 1500)).toBe(0);
  });
});
