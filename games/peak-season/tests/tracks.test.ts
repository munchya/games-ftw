import { describe, expect, it } from 'vitest';
import { type MountainId, MOUNTAINS } from '../src/data/mountains';
import { STRIDE, TRAIL } from '../src/data/trail';
import { LIFE } from '../src/view/skiers';
import { SCALE } from '../src/view/world';
import { pressedAt } from '../src/view/trails';
import { solve } from '../src/people/pose';
import { Ride, type RideWorld, type Surface } from '../src/sim/ride';
import { SURFACES } from '../src/data/ride';
import { along } from '../src/sim/slope';
import { beside, pace, setOff, Strider, tight } from '../src/sim/stride';
import { planTrail } from '../src/sim/trail';
import { real } from './helpers';
import { LOOPS } from './trails';

describe('the tracks of a trail', () => {
  it.each(Object.keys(MOUNTAINS) as MountainId[])('hold the player all the way around in %s', id => {
    const { terrain } = real(id);
    const { path } = planTrail(terrain, LOOPS[id].map(([x, z]) => ({ x, z })), () => true);
    const length = path[path.length - 1].at;
    const surface = (): Surface => ({ ...SURFACES.groomed, bumps: 0, soft: 0, onSlope: 1 });
    const world: RideWorld = { terrain, surface, obstacle: () => null, ramp: () => 0 };
    const [from, to, at] = setOff(path);
    const strider = new Strider(new Ride(world, from, to, STRIDE.skis), path, at);
    const { ride } = strider;
    const off: number[] = [];
    const turned: number[] = [];
    let away = 0;
    for (let i = 0; i < 60 * 500 && strider.at < length; i++) {
      strider.step(pace(strider), 1 / 60);
      const ahead = (from: number) => (d: number) => along(path, (((from + d) % length) + length) % length);
      if (tight(ahead(strider.at)) || Math.abs(strider.aside - TRAIL.tracks) > 0.01) {
        away++;
        continue;
      }
      const [a, b] = [-1, 1].map(d => beside(ahead(strider.at + d), TRAIL.tracks));
      const way = Math.atan2(b.x - a.x, b.z - a.z);
      off.push(Math.abs((ride.x - a.x) * Math.cos(way) - (ride.z - a.z) * Math.sin(way)));
      turned.push(Math.abs(Math.atan2(Math.sin(way - ride.heading), Math.cos(way - ride.heading))));
    }
    expect(strider.at).toBeGreaterThanOrEqual(length);
    const most = (list: number[]) => list.sort((x, y) => x - y)[Math.floor(list.length * 0.9)];
    // Only hairpins are skied in the middle.
    expect(away / (away + off.length)).toBeLessThan(0.12);
    // A groove is about 9 cm wide at the top.
    expect(most(off)).toBeLessThan(0.045);
    expect(most(turned)).toBeLessThan(0.06);
  });

  it('are as far apart as skis', () => {
    const { feet } = solve({ gear: 'nordic', low: 0, lean: 0 });
    for (const { at } of feet) expect((Math.abs(at.x) * LIFE) / SCALE).toBeCloseTo(TRAIL.ski, 2);
    expect(pressedAt(TRAIL.ski)).toBeLessThan(-0.04);
    expect(pressedAt(-TRAIL.ski)).toBeLessThan(-0.04);
    expect(pressedAt(0)).toBeCloseTo(0, 3);
  });

  it('lie where people ski and pass each other', () => {
    expect(TRAIL.tracks / TRAIL.pairs).toBeCloseTo(2, 5);
    expect(TRAIL.tracks + TRAIL.ski).toBeLessThan(TRAIL.width / 2);
  });
});
