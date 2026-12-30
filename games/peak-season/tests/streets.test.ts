import { expect, test } from 'vitest';
import { type MountainId, MOUNTAINS } from '../src/data/mountains';
import { NIGHT } from '../src/data/weather';
import { Night } from '../src/sim/night';
import { Resort, STEP } from '../src/sim/resort';
import { Streets } from '../src/sim/streets';
import { distance } from '../src/sim/terrain';
import { carryOut } from './bot';
import { along } from '../src/sim/slope';
import { pointsOf } from '../src/sim/land';
import { real, welcomeAll } from './helpers';
import { TRAILS } from './trails';

test.each(Object.keys(MOUNTAINS) as MountainId[])('streets of %s lead from most houses to the square, without jumps', id => {
  const { mountain, terrain, land } = real(id);
  const { area } = new Resort(terrain, mountain.village, 1, 'boss', { mountain, land });
  const streets = new Streets(land);
  const homes = land.houses.filter((h, i) => i % 12 === 0 && area.has(h) && distance(h, mountain.village) > 350);
  const routes = homes.map(h => streets.route(h, mountain.village)).filter(r => r !== null);
  expect(routes.length / homes.length).toBeGreaterThan(0.6);
  for (const r of routes) for (let i = 1; i < r.length; i++) expect(distance(r[i], r[i - 1])).toBeLessThan(30);
  // Buses stay on the streets all the way, and end where the street ends.
  const lines = [land.map.road, ...land.map.main, ...land.map.small].map(pointsOf);
  const off = (p: { x: number; z: number }) => Math.min(...lines.flatMap(l => l.slice(1).map((b, i) => {
    const a = l[i];
    const [dx, dz] = [b.x - a.x, b.z - a.z];
    const f = Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz || 1)));
    return distance(p, { x: a.x + dx * f, z: a.z + dz * f });
  })));
  for (const r of routes.slice(0, 8)) for (let at = 0; at <= r[r.length - 1].at; at += 40) expect(off(along(r, at))).toBeLessThan(15);
});

test('hotel guests ride along a street to a lift across town, and come back', () => {
  const { mountain, terrain, land } = real('arosa');
  const resort = new Resort(terrain, mountain.village, 1, 'bluebird', { mountain, land });
  resort.business.money = 1e9;
  for (const order of TRAILS.arosa.slice(0, 2)) expect(carryOut(resort, order)).toBe(true);
  resort.addBuilding('housing', mountain.village);
  // The hotel stands in the lower town.
  const far = land.houses.filter(h => resort.area.has(h) && distance(h, mountain.village) > 900);
  let built = false;
  for (const h of far) for (const dx of [-60, 0, 60]) for (const dz of [-60, 0, 60]) built ||= !resort.addBuilding('budgetHotel', { x: h.x + dx, z: h.z + dz }).problem;
  expect(built).toBe(true);
  const rode = new Set<number>();
  const skied = new Set<number>();
  let most = 0;
  for (let i = 0; i < 165 / STEP; i++) {
    resort.step();
    const buses = resort.skiBuses;
    most = Math.max(most, buses.length);
    for (const g of resort.guests) {
      if (g.bus) rode.add(g.id);
      if (g.doing === 'skiing' && rode.has(g.id)) skied.add(g.id);
      if (g.bus) expect(buses.some(b => distance(b.path[0], b.path[b.path.length - 1]) > 100)).toBe(true);
    }
  }
  expect(skied.size).toBeGreaterThan(5);
  // They share buses.
  expect(most).toBeLessThan(rode.size / 2);
});

test('buses bring everyone home in the evening, also to hotels 2 km away', () => {
  const { mountain, terrain, land } = real('arosa');
  const { village } = mountain;
  const resort = new Resort(terrain, village, 1, 'bluebird', { mountain, land });
  resort.business.money = 1e9;
  welcomeAll(resort);
  for (const order of TRAILS.arosa) expect(carryOut(resort, order)).toBe(true);
  const put = (type: 'housing' | 'power' | 'rental' | 'restaurant' | 'familyHotel', near: { x: number; z: number }, room: number): boolean => {
    for (let away = 0; away < room; away += 25)
      for (let k = 0; k < 24; k++) if (!resort.addBuilding(type, { x: near.x + Math.cos(k / 3.82) * away, z: near.z + Math.sin(k / 3.82) * away }).problem) return true;
    return false;
  };
  for (const type of ['housing', 'power', 'housing', 'rental', 'restaurant', 'rental'] as const) expect(put(type, village, 700)).toBe(true);
  const far = land.houses.filter(h => resort.area.has(h) && distance(h, village) < 2000).sort((a, b) => distance(b, village) - distance(a, village));
  let hotels = 0;
  for (const h of far) if (hotels < 3 && put('familyHotel', h, 100)) hotels++;
  expect(hotels).toBe(3);
  const night = new Night(resort);
  let [waited, last] = [0, Infinity];
  while (!night.active) {
    last = resort.guests.length;
    if (night.step(STEP)) waited += STEP;
    else resort.step();
  }
  expect(last).toBeLessThanOrEqual(2);
  expect(waited).toBeLessThan(NIGHT.closing);
});
