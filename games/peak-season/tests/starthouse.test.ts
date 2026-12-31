import { expect, it } from 'vitest';
import type { Terrain } from '../src/sim/terrain';
import { mound } from '../src/view/starthouse';

it('piles up the snow of the start with its upper side up, or it would lie in its own shadow', () => {
  const flat = { height: () => 0 } as unknown as Terrain;
  const normal = mound(flat, () => 1, (ahead, left) => ({ x: left, z: ahead })).getAttribute('normal');
  for (let i = 0; i < normal.count; i++) expect(normal.getY(i)).toBeGreaterThan(0.9);
});
