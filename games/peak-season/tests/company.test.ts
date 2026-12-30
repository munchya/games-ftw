import { describe, expect, it } from 'vitest';
import { seeded } from '../../shared/random';
import { NORDIC, TRAIL } from '../src/data/trail';
import { Company, laneOf, type OnTrail, TrailLanes } from '../src/sim/company';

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
  const RIGHT = TRAIL.tracks;
  const me: OnTrail = { id: 1, at: 500, speed: 5, aside: RIGHT, lane: RIGHT };
  const slow = (at: number, more: Partial<OnTrail> = {}): OnTrail => ({ id: at, at, speed: 3, aside: RIGHT, lane: RIGHT, ...more });
  const middle = { aside: 0, lane: 0 };

  it('are the tracks on the right, and the middle to pass someone slower', () => {
    expect(laneOf(me, [me], 1500)).toBe(RIGHT);
    expect(laneOf(me, [slow(530)], 1500)).toBe(RIGHT);
    expect(laneOf(me, [slow(508)], 1500)).toBe(0);
    expect(laneOf({ ...me, ...middle }, [slow(498)], 1500)).toBe(0);
    expect(laneOf({ ...me, ...middle }, [slow(480)], 1500)).toBe(RIGHT);
  });

  it('do not change for someone faster, or in the middle already', () => {
    expect(laneOf(me, [slow(508, { speed: 6 })], 1500)).toBe(RIGHT);
    expect(laneOf(me, [slow(508, middle)], 1500)).toBe(RIGHT);
  });

  it('are the tracks on the left when someone slower is passing in the middle', () => {
    expect(laneOf(me, [slow(508), slow(507, middle)], 1500)).toBe(-RIGHT);
  });

  it('stay the same until a change is over', () => {
    expect(laneOf({ ...me, aside: 1.5, lane: 0 }, [], 1500)).toBe(0);
  });

  it('also work where laps end', () => {
    expect(laneOf({ ...me, at: 1495 }, [slow(3)], 1500)).toBe(0);
  });

  /** Skis for some minutes in a line, the last one first in `speeds`. Counts who turned around between two lanes, and all changes of direction. */
  const line = (speeds: number[], uneven: number, minutes: number) => {
    const [length, seconds] = [6000, 1 / 60];
    const lanes = new TrailLanes();
    const people = speeds.map((speed, i) => ({ speed, at: 100 + i * 9, aside: RIGHT, way: 0, halfway: 0, changes: 0 }));
    for (let t = 0; t < minutes * 60; t += seconds) {
      lanes.begin(null, seconds);
      people.forEach((p, i) => {
        const speed = p.speed * (1 + uneven * Math.sin(t * 2 + i));
        p.at += speed * seconds;
        const { aside } = lanes.step(i, p.at % length, speed, false, length, seconds);
        const way = Math.abs(aside - p.aside) < 0.0005 ? 0 : Math.sign(aside - p.aside);
        if (way && way !== p.way) {
          p.changes++;
          if (Math.min(...[RIGHT, 0, -RIGHT].map(l => Math.abs(l - aside))) > 0.3) p.halfway++;
        }
        [p.aside, p.way] = [aside, way];
      });
    }
    return people;
  };

  it('let a whole line pass each other, and nobody turns around halfway', () => {
    const people = line([5.8, 5.2, 4.7, 4.3, 3.8, 3.2], 0, 4);
    for (const p of people) {
      expect(p.halfway).toBe(0);
      expect(p.aside).toBeCloseTo(RIGHT, 1);
    }
    expect(people.map(p => p.at)).toEqual(people.map(p => p.at).sort((a, b) => b - a));
  });

  it('keep people calm who are almost equally fast, up and down the hills', () => {
    for (const p of line([4.5, 4.45, 4.4, 4.4, 4.35, 4.3], 0.08, 4)) {
      expect(p.halfway).toBe(0);
      expect(p.changes).toBeLessThan(5);
    }
  });

  it('leave someone who fell where they are', () => {
    const lanes = new TrailLanes();
    for (let i = 0; i < 60; i++) {
      lanes.begin(null, 1 / 60);
      lanes.step(1, 100, 4, true, 1500, 1 / 60);
    }
    const { aside } = lanes.step(1, 100, 4, true, 1500, 0);
    expect(aside).toBeLessThan(RIGHT);
    expect(lanes.step(1, 100, 0, false, 1500, 1 / 60).aside).toBe(aside);
  });
});
