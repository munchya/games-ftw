import { afterEach, describe, expect, it } from 'vitest';
import { GATHERINGS, LEVEL_NAMES } from '../src/data/race';
import { shooting } from '../src/people/walking';
import { ceremonySite, PAST, PLAZA } from '../src/sim/ceremony';
import { closest } from '../src/sim/network';
import { Resort } from '../src/sim/resort';
import { distance } from '../src/sim/terrain';
import { crowdOf, fencesOf, MIDDLE, pressOf } from '../src/view/ceremony';
import { closedOff, goAround } from '../src/view/closeup';
import { real } from './helpers';

const PLACES = ['kopaonik', 'stmoritz', 'arosa', 'niseko'] as const;
const opened = (id: (typeof PLACES)[number]): Resort => {
  const { mountain, terrain, land } = real(id);
  return new Resort(terrain, mountain.village, 1, 'bluebird', { mountain, land });
};

describe.each(PLACES)('The place for the medals in %s', id => {
  const resort = opened(id);
  const site = ceremonySite(resort, []);

  it('is in the village, off the road, and away from houses', () => {
    expect(distance(site, resort.village)).toBeLessThan(120);
    expect(closest(resort.road, site).away).toBeGreaterThan(PLAZA);
    expect(resort.land?.houseNear(site, PLAZA) ?? false).toBe(false);
  });

  it('is level above all of the ground, without being a tower', () => {
    for (let x = -PLAZA; x <= PLAZA; x++) {
      for (let z = -PLAZA; z <= PLAZA; z++) {
        if (Math.hypot(x, z) > PLAZA) continue;
        const under = site.level - resort.terrain.height(site.x + x, site.z + z);
        expect(under).toBeGreaterThan(0);
        expect(under).toBeLessThan(6);
      }
    }
  });

  it('has the valley in front of the winners and the mountain behind them', () => {
    const at = (meters: number) => resort.terrain.height(site.x + Math.sin(site.turn) * meters, site.z + Math.cos(site.turn) * meters);
    expect(at(60)).toBeLessThan(at(-60));
  });

  it('is larger for the World Cup, if there is room', () => {
    const large = ceremonySite(resort, [], GATHERINGS.world.room);
    expect(large.plaza).toBe(GATHERINGS.world.room);
    expect(distance(large, resort.village)).toBeLessThan(160);
    expect(closest(resort.road, large).away).toBeGreaterThan(large.plaza);
  });

  it('moves when something already stands there', () => {
    const other = ceremonySite(resort, [{ at: site, room: 5 }]);
    expect(distance(other, site)).toBeGreaterThan(PLAZA + 5);
  });
});

describe('Everybody who walks past the ceremony', () => {
  const at = { x: 100, z: 50 };
  afterEach(() => void (closedOff.value = null));

  it('stays outside, and never jumps', () => {
    closedOff.value = { at, reach: PLAZA, past: PAST };
    let last = goAround({ x: 70, z: 53 });
    for (let x = 70; x <= 130; x += 0.1) {
      const now = goAround({ x, z: 53 });
      expect(distance(now, at)).toBeGreaterThanOrEqual(PLAZA);
      expect(distance(now, last)).toBeLessThan(1);
      last = now;
    }
  });

  it('goes straight on when there is none', () => {
    expect(goAround({ x: 100, z: 50 })).toEqual({ x: 100, z: 50 });
  });
});

describe.each([true, false])('A photographer (kneeling: %s)', kneels => {
  it('has both hands at the camera and arms as long as ever', () => {
    for (let beat = 0; beat < 40; beat += 0.5) {
      const { joints, camera } = shooting(beat, 0.4, kneels, 0.1);
      for (const i of [0, 1]) {
        expect(joints.hands[i].distanceTo(camera.at)).toBeLessThan(0.2);
        expect(joints.shoulders[i].distanceTo(joints.elbows[i])).toBeCloseTo(0.3, 2);
        expect(joints.elbows[i].distanceTo(joints.hands[i])).toBeCloseTo(0.29, 2);
      }
    }
  });

  it('mostly aims, and sometimes looks at the pictures', () => {
    const aims = Array.from({ length: 200 }, (_, i) => shooting(i * 0.2, 0.4, kneels, 0.1).aims);
    expect(aims.filter(Boolean).length).toBeGreaterThan(100);
    expect(aims).toContain(false);
  });
});

describe('The crowd at the medals', () => {
  /** People are a bit larger than in real life. */
  const reach = (level: (typeof LEVEL_NAMES)[number]) => GATHERINGS[level].room / 1.18;
  const crowds = LEVEL_NAMES.map(level => crowdOf(GATHERINGS[level], reach(level)));
  const press = LEVEL_NAMES.map(level => pressOf(GATHERINGS[level]));

  it('grows a lot with every level, and so does the press', () => {
    expect(crowds.map(c => c.length)).toEqual([10, 32, 100]);
    expect(press.map(p => p.length)).toEqual([3, 7, 12]);
  });

  it('has room for everybody: on level snow, not in each other, and behind a fence', () => {
    crowds.forEach((crowd, i) => {
      const all = [...crowd, ...press[i].map(p => p.at)];
      all.forEach(([x, z], k) => {
        expect(Math.hypot(x, z - MIDDLE)).toBeLessThan(reach(LEVEL_NAMES[i]));
        for (const [ox, oz] of all.slice(k + 1)) expect(Math.hypot(ox - x, oz - z)).toBeGreaterThan(0.42);
      });
      for (const [x, z] of crowd) expect(Math.abs(x) > 5.3 || z > 5.3).toBe(true);
    });
    expect(LEVEL_NAMES.map(level => fencesOf(GATHERINGS[level]).length)).toEqual([2, 2, 4]);
  });

  it('is smaller where there is less room for it', () => {
    const fewer = crowdOf(GATHERINGS.world, reach('village'));
    expect(fewer.length).toBeGreaterThan(crowds[1].length);
    expect(fewer.length).toBeLessThan(crowds[2].length);
  });
});
