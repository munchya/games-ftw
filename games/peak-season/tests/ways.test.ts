import { describe, expect, it } from 'vitest';
import type { MountainId } from '../src/data/mountains';
import { Resort } from '../src/sim/resort';
import { distance } from '../src/sim/terrain';
import { uphill, waysUp } from '../src/sim/ways';
import { ramp, real } from './helpers';

describe('good ways up from the village', () => {
  it.each(['kopaonik', 'stmoritz', 'arosa', 'niseko'] as MountainId[])('finds some in %s that can really be built, with a slope back', id => {
    const place = real(id);
    const resort = new Resort(place.terrain, place.mountain.village, 1, 'bluebird', place);
    const start = performance.now();
    const ways = waysUp(resort, 'chair');
    const took = performance.now() - start;
    if (process.env.SHOW) console.log(id, took.toFixed(0), 'ms', ways.map(w => `${w.rise.toFixed(0)} m up, ${w.length} m, ${w.color}`));
    expect(ways.length).toBeGreaterThan(0);
    for (const { from, to, rise } of ways) {
      expect(resort.area.has(from)).toBe(true);
      expect(rise).toBeGreaterThan(50);
      expect(resort.planLift('chair', from, to).problem).toBeNull();
    }
  });

  it('points up the mountain, and to different sides', () => {
    const resort = new Resort(ramp(0.2), { x: 2500, z: 3500 }, 1);
    const ways = waysUp(resort, 'chair');
    for (const { from, to } of ways) expect(to.z).toBeLessThan(from.z);
    for (const a of ways) for (const b of ways) if (a !== b) expect(distance(a.to, b.to)).toBeGreaterThan(200);
  });

  it('knows on which side of the village the mountain is', () => {
    expect(uphill(ramp(0.2), { x: 2500, z: 3500 }).z).toBeCloseTo(-1);
    for (const id of ['kopaonik', 'stmoritz', 'arosa', 'niseko'] as MountainId[]) {
      const { terrain, mountain: { village } } = real(id);
      const up = uphill(terrain, village);
      expect(terrain.height(village.x + up.x * 1300, village.z + up.z * 1300)).toBeGreaterThan(terrain.height(village.x, village.z) + 80);
    }
  });

  it('has nothing to say where all is flat', () => {
    expect(waysUp(new Resort(ramp(0), { x: 2500, z: 2500 }, 1), 'chair')).toEqual([]);
  });

  it('does not lead along a lift that stands already', () => {
    const place = real('kopaonik');
    const resort = new Resort(place.terrain, place.mountain.village, 1, 'bluebird', place);
    const [first] = waysUp(resort, 'chair');
    expect(resort.addLift('chair', first.from, first.to).problem).toBeNull();
    for (const { from, to } of waysUp(resort, 'chair')) expect(resort.liftBlocked(from, to)).toBeNull();
  });
});
