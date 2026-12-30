import { expect, it } from 'vitest';
import type { MountainId } from '../src/data/mountains';
import { ALL, BOTTOM, panorama, ROWS, TOP } from '../src/view/ranges';

const all: MountainId[] = ['kopaonik', 'stmoritz', 'arosa', 'niseko'];
/** How high the land stands in each direction, as height by distance. */
const skyline = (id: MountainId, columns = 512) => {
  const data = panorama(id, columns);
  return Array.from({ length: columns }, (_, x) => {
    let y = ROWS - 1;
    while (y > 0 && data[(y * columns + x) * 4 + 3] < 128) y--;
    return BOTTOM + ((y + 1) / ROWS) * (TOP - BOTTOM);
  });
};
const highest = (id: MountainId) => Math.max(...skyline(id));

it('surrounds every mountain with land that fits into the picture', () => {
  for (const id of all) {
    const line = skyline(id);
    expect(Math.min(...line)).toBeGreaterThan(0);
    expect(Math.max(...line)).toBeLessThan(TOP);
  }
});
it('stands higher around the Alps than around Kopaonik', () => {
  expect(highest('stmoritz')).toBeGreaterThan(highest('kopaonik') * 1.4);
  expect(highest('arosa')).toBeGreaterThan(highest('kopaonik') * 1.3);
});
it('has no jump where the circle closes', () => {
  for (const id of all) {
    const line = skyline(id);
    const steps = line.map((h, i) => Math.abs(h - line[(i + 1) % line.length]));
    expect(steps[line.length - 1]).toBeLessThanOrEqual(Math.max(...steps.slice(0, -1)));
  }
});
it('knows every mountain', () => expect(Object.keys(ALL).sort()).toEqual([...all].sort()));
