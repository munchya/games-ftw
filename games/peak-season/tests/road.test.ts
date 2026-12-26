import { expect, test } from 'vitest';
import { KOPAONIK } from '../src/data/mountains';
import { findRoad } from '../src/sim/road';
import { kopaonik } from './helpers';

test('a road leads from the village to the edge of the map without getting steep', () => {
  const terrain = kopaonik();
  const road = findRoad(terrain, KOPAONIK.village);
  expect(road[0]).toMatchObject(KOPAONIK.village);
  const { x, z } = road[road.length - 1];
  expect(Math.min(x, z, terrain.size - x, terrain.size - z)).toBeLessThan(60);
  const grades = road.slice(5).map((p, i) => Math.abs(terrain.height(p.x, p.z) - terrain.height(road[i].x, road[i].z)) / (p.at - road[i].at));
  expect(Math.max(...grades)).toBeLessThan(0.2);
});
