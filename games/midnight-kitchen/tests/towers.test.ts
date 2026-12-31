import { Box3, type Mesh, Vector3 } from 'three';
import { expect, test } from 'vitest';
import { SHOOTERS, TOWER_KINDS } from '../src/data/towers';
import { muzzle, towerRig } from '../src/view/towers';

const all = TOWER_KINDS.flatMap(kind => ([0, 1, 2] as const).map(level => ({ kind, level })));

/** Size of everything solid; the soft shade on the ground does not count. */
function sizeOf(kind: (typeof all)[number]['kind'], level: 0 | 1 | 2): Vector3 {
  const { model } = towerRig(kind, level);
  model.getObjectByName('shade')!.removeFromParent();
  model.updateMatrixWorld(true);
  return new Box3().setFromObject(model, true).getSize(new Vector3());
}

test.each(all)('$kind at level $level is tall enough to see and leaves room for its neighbours', ({ kind, level }) => {
  const size = sizeOf(kind, level);
  expect(size.y).toBeGreaterThan(1.15);
  expect(size.y).toBeLessThan(1.95);
  expect(size.x).toBeLessThan(1.4);
});

test.each(SHOOTERS.flatMap(kind => ([0, 1, 2] as const).map(level => ({ kind, level }))))('$kind at level $level fires from its head, not from beside or above it', ({ kind, level }) => {
  const { height } = muzzle(kind, level);
  expect(height).toBeGreaterThan(0.5);
  expect(height).toBeLessThan(sizeOf(kind, level).y);
});

test('every solid part of a tower has an outline that shares its shape', () => {
  const { model } = towerRig('arrow', 2);
  const lines: Mesh[] = [];
  model.traverse(o => o.name === 'outline' && lines.push(o as Mesh));
  expect(lines.length).toBeGreaterThanOrEqual(5);
  for (const line of lines) expect(line.geometry).toBe((line.parent as Mesh).geometry);
});
