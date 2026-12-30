import { describe, expect, it } from 'vitest';
import { ICE } from '../src/sim/nightlife';
import type { Terrain } from '../src/sim/terrain';
import { bankAround, snowbank } from '../src/view/snowbank';

const hill = { height: (x: number) => x * 0.2 } as unknown as Terrain;
const place = { at: { x: 0, z: 0 }, turn: 0.6 };
const top = 5;

describe('The snow around an ice rink', () => {
  const rows = bankAround(hill, place, top);

  it('starts at the ice and ends in the ground all the way around', () => {
    for (const p of rows[0]) {
      expect(p.y).toBeCloseTo(top, 5);
      expect(Math.hypot(p.x, p.z)).toBeGreaterThan(ICE.z);
    }
    for (const p of rows.at(-1)!) expect(p.y).toBeLessThan(hill.height(p.x, p.z));
  });

  it('goes outwards and never up', () => {
    for (let k = 1; k < rows.length; k++) {
      rows[k].forEach((p, i) => {
        expect(Math.hypot(p.x, p.z)).toBeGreaterThan(Math.hypot(rows[k - 1][i].x, rows[k - 1][i].z));
        expect(p.y).toBeLessThanOrEqual(rows[k - 1][i].y + 1e-6);
      });
    }
  });

  it('faces up, so that it can be seen', () => {
    const normal = snowbank(hill, place, top).getAttribute('normal');
    let up = 0;
    for (let i = 0; i < normal.count; i++) if (normal.getY(i) > 0) up++;
    expect(up / normal.count).toBeGreaterThan(0.95);
  });
});
