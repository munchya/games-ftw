import { Light, type Object3D, PointLight } from 'three';
import { beforeAll, expect, test, vi } from 'vitest';
import { MAP_IDS } from '../src/data/maps';
import { trackOf } from '../src/sim/path';
import { PLACES } from '../src/view/places';
import { zoneModels } from '../src/view/zones';

beforeAll(() => {
  // Just enough of a page to print labels on.
  const ctx = new Proxy({}, { get: (_, name) => (name === 'measureText' ? () => ({ width: 1 }) : () => {}), set: () => true });
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => ctx }) });
});

test('every map has the same lamps, so changing maps rebuilds no shaders', () => {
  const lamps = MAP_IDS.map(id => {
    const found: Record<string, number> = {};
    const all: Object3D[] = [...PLACES[id].build(), ...zoneModels(trackOf(id))];
    for (const top of all) top.traverse(o => {
      if (o instanceof Light) found[o.type] = (found[o.type] ?? 0) + 1;
    });
    return found;
  });
  expect(lamps[1]).toEqual(lamps[0]);
  expect(lamps[2]).toEqual(lamps[0]);
  expect(lamps[0][new PointLight().type]).toBe(3);
});
