import { expect, test } from 'vitest';
import { type MountainId, MOUNTAINS } from '../src/data/mountains';
import { NIGHT } from '../src/data/weather';
import { awayFromBox } from '../src/sim/footprint';
import { Night } from '../src/sim/night';
import { ICE, iceHeight, meetings, planNight, poseAt } from '../src/sim/nightlife';
import { STEP } from '../src/sim/resort';
import { distance } from '../src/sim/terrain';
import { play, sensible } from './bot';

test.each(Object.keys(MOUNTAINS) as MountainId[])('people meet in the village of %s at night and are home before morning', mountain => {
  const resort = play({ mountain, mode: 'bluebird', orders: sensible(mountain), reserve: 0, pass: 1 }, 7);
  const night = new Night(resort);
  while (!night.active) if (!night.step(STEP)) resort.step();
  const places = meetings(resort, [...resort.standing].map(o => ({ at: o.at, room: 'room' in o ? (o.room as number) : 19 })));
  const { houses } = resort.land!;
  // A market, a hut with drinks and ice, none of them on a road, a house or each other.
  expect(places.map(p => p.what)).toEqual(expect.arrayContaining(['market', 'stand', 'rink', 'chat']));
  for (const p of places.filter(p => p.what !== 'dinner')) {
    expect(resort.land!.houseNear(p.at, 8)).toBeUndefined();
    for (const q of places) if (q !== p && q.what !== 'dinner') expect(distance(p.at, q.at)).toBeGreaterThan(p.what === 'chat' || q.what === 'chat' ? 5 : 20);
  }

  // The ice is as long as for ice hockey, with nothing standing on it and no ground coming through.
  const rink = places.find(p => p.what === 'rink')!;
  const [sin, cos] = [Math.sin(rink.turn), Math.cos(rink.turn)];
  for (let x = -ICE.x; x <= ICE.x; x += 5) {
    for (let z = -ICE.z; z <= ICE.z; z += 4) {
      const p = { x: rink.at.x + x * cos + z * sin, z: rink.at.z - x * sin + z * cos };
      expect(resort.land!.houseNear(p, 1)).toBeUndefined();
      expect(resort.land!.roadNear(p, 5)).toBe(false);
      for (const box of resort.walks.boxes) expect(awayFromBox(box, p)).toBeGreaterThan(0);
      expect(resort.terrain.height(p.x, p.z)).toBeLessThan(iceHeight(resort.terrain, rink));
    }
  }

  const before = JSON.stringify(resort.save());
  const outings = planNight(resort, places, resort.sleepers, houses);
  const at = (list: typeof outings, t: number) => JSON.stringify(list.map(o => ({ ...poseAt(o, t), meeting: null })));
  const again = planNight(resort, places, resort.sleepers, houses);
  for (const t of [3, 10, 20]) expect(at(again, t)).toBe(at(outings, t));
  // It is only for looking at: nothing in the resort changes.
  expect(JSON.stringify(resort.save())).toBe(before);

  expect(resort.sleepers.length).toBeGreaterThan(0);
  expect(outings.length).toBeGreaterThan(12);
  expect(outings.some(o => o.kind !== null)).toBe(true);
  for (const o of outings) {
    expect(poseAt(o, 0)).toBeNull();
    expect(poseAt(o, NIGHT.seconds - 0.1)).toBeNull();
    let last = poseAt(o, o.walks[0].from + 0.001)!;
    for (let t = o.walks[0].from + 0.02; t < o.walks.at(-1)!.until; t += 0.02) {
      const now = poseAt(o, t)!;
      // Nobody jumps from one place to another.
      expect(distance(now, last)).toBeLessThan(3);
      last = now;
    }
  }
  // Nobody walks through a house: only out of their own door, and in at one.
  const through: string[] = [];
  for (const { walks } of outings) {
    for (const { path } of walks) {
      const [a, b] = [path[0], path[path.length - 1]];
      const others = resort.walks.boxes.filter(o => awayFromBox(o, a) > 0 && awayFromBox(o, b) > 0);
      for (let i = 1; i < path.length; i++) for (let f = 0; f < 1; f += 0.1) if (others.some(o => awayFromBox(o, { x: path[i - 1].x + (path[i].x - path[i - 1].x) * f, z: path[i - 1].z + (path[i].z - path[i - 1].z) * f }) === 0)) through.push([a, b, path[i]].map(p => `${p.x.toFixed(1)} ${p.z.toFixed(1)}`).join(' > '));
    }
  }
  expect([...new Set(through)]).toEqual([]);
  const doing = new Set<string>();
  for (let t = 0; t < NIGHT.seconds; t += 0.5) {
    const poses = outings.flatMap(o => poseAt(o, t) ?? []);
    for (const p of poses) doing.add(p.doing);
    const still = poses.filter(p => p.meeting && !p.inside);
    // Everyone has a place of their own.
    for (const [i, a] of still.entries()) for (const b of still.slice(i + 1)) expect(distance(a, b)).toBeGreaterThan(1.5);
  }
  expect([...doing]).toEqual(expect.arrayContaining(['walking', 'standing', 'skating']));
});
