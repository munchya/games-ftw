import { describe, expect, it } from 'vitest';
import type { MountainId } from '../src/data/mountains';
import { TRAIL } from '../src/data/trail';
import { closest } from '../src/sim/network';
import { along } from '../src/sim/slope';
import { planTrail } from '../src/sim/trail';
import { Clearing } from '../src/view/clearing';
import { postsOf } from '../src/view/trails';
import { real } from './helpers';
import { LOOPS } from './trails';

describe('ground without trees', () => {
  it.each(Object.keys(LOOPS) as MountainId[])('is all of a trail on %s, but not the forest beside it', id => {
    const { terrain } = real(id);
    const { path, length, width } = planTrail(terrain, LOOPS[id].map(([x, z]) => ({ x, z })), () => true);
    const clearing = new Clearing([{ points: path, width: width / 2 + TRAIL.trees, narrow: true }]);
    let [open, beside, all] = [0, 0, 0];
    for (let at = 1; at < length - 1; at++) {
      const [a, b] = [along(path, at - 1), along(path, at + 1)];
      const run = Math.hypot(b.x - a.x, b.z - a.z);
      const spot = (aside: number) => ({ x: (a.x + b.x) / 2 - ((b.z - a.z) / run) * aside, z: (a.z + b.z) / 2 + ((b.x - a.x) / run) * aside });
      // A trunk is more than a meter thick.
      for (let aside = -width / 2 - 1.4; aside <= width / 2 + 1.4; aside += 0.6) if (!clearing.has(spot(aside))) open++;
      for (const aside of [-26, 26]) {
        all++;
        if (clearing.has(spot(aside))) beside++;
      }
    }
    expect(open).toBe(0);
    expect(beside / all).toBeLessThan(0.3);
  });

  it('reaches as far as before around everything else', () => {
    const clearing = new Clearing([{ points: [{ x: 1000, z: 1000 }], width: 30 }]);
    expect(clearing.has({ x: 1020, z: 1020 })).toBe(true);
    expect(clearing.has({ x: 1040, z: 1000 })).toBe(false);
  });
});

describe('posts beside a trail', () => {
  it.each(Object.keys(LOOPS) as MountainId[])('never stand on it on %s, not even in a hairpin', id => {
    const plan = planTrail(real(id).terrain, LOOPS[id].map(([x, z]) => ({ x, z })), () => true);
    const trail = { ...plan, id: 1 };
    const posts = postsOf(trail, [trail]);
    expect(posts.length).toBeGreaterThan(trail.length / 60 / 2);
    for (const p of posts) expect(closest(trail.path, p).away).toBeGreaterThan(trail.width / 2 + 0.6);
  });
});
