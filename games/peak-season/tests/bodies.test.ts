import { readFileSync } from 'node:fs';
import type { BufferGeometry } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { type BodyName, type Detail, type Garment, loadBodies, SKI_WEAR, WINTER_WEAR } from '../src/people/bodies';
import { everyone as bodies } from './people';

const file = readFileSync(new URL('../src/people/people.bin', import.meta.url));
const NAMES: BodyName[] = ['woman', 'man'];
const DETAILS: [Detail, number][] = [['you', 60_000], ['near', 7_000], ['middle', 2_500], ['map', 900]];
const triangles = (g: BufferGeometry) => g.index!.count / 3;
const heights = (body: BodyName, garment: Garment, detail: Detail) => {
  const { position } = bodies.shape(body, garment, detail).attributes;
  return Array.from({ length: position.count }, (_, i) => position.getY(i));
};

describe('The bodies of everyone', () => {
  it('are small enough to download', () => expect(file.length).toBeLessThan(1_600_000));

  it.each(DETAILS)('leave room for equipment when looked at as %s', (detail, most) => {
    for (const body of NAMES) {
      for (const wear of [SKI_WEAR, WINTER_WEAR]) {
        const all = wear.reduce((sum, garment) => sum + triangles(bodies.shape(body, garment, detail)), 0);
        expect(all).toBeLessThanOrEqual(most * 0.75);
        expect(all).toBeGreaterThan(most * 0.4);
      }
    }
  });

  it('tie every corner to bones', () => {
    for (const body of NAMES) {
      for (const garment of new Set([...SKI_WEAR, ...WINTER_WEAR])) {
        for (const [detail] of DETAILS) {
          const { skinWeight, position } = bodies.shape(body, garment, detail).attributes;
          for (let i = 0; i < position.count; i++) {
            expect(Math.round((skinWeight.getX(i) + skinWeight.getY(i) + skinWeight.getZ(i) + skinWeight.getW(i)) * 255)).toBe(255);
            if (Math.abs(position.getY(i)) > 1.2 || Number.isNaN(position.getY(i))) throw new Error(`${garment} has a corner far away`);
          }
        }
      }
    }
  });

  it('have no gap between jacket and trousers, or sleeve and glove', () => {
    for (const body of NAMES) {
      const rest = bodies.rest(body);
      for (const [detail] of DETAILS) {
        const overlap = Math.max(...heights(body, 'trousers', detail)) - Math.min(...heights(body, 'jacket', detail).filter(y => y > -0.4));
        expect(overlap).toBeGreaterThan(0.02);
        const along = (garment: Garment) => {
          const { position } = bodies.shape(body, garment, detail).attributes;
          const way = rest.wristL.clone().sub(rest.elbowL);
          return Array.from({ length: position.count }, (_, i) => rest.elbowL.clone().set(position.getX(i), position.getY(i), position.getZ(i)))
            .filter(p => p.x > 0.33).map(p => p.sub(rest.elbowL).dot(way) / way.length());
        };
        expect(Math.max(...along('jacket')) - Math.min(...along('gloves'))).toBeGreaterThan(0.02);
      }
    }
  });

  describe('after a failed download', () => {
    afterEach(() => vi.unstubAllGlobals());
    it('can be asked for again', async () => {
      vi.stubGlobal('fetch', async () => new Response('gone', { status: 404 }));
      await expect(loadBodies()).rejects.toThrow();
      vi.stubGlobal('fetch', async () => new Response(new Uint8Array(file)));
      expect(triangles((await loadBodies()).shape('man', 'jacket', 'map'))).toBeGreaterThan(50);
    });
  });

  it('has heads and shoulders where the game puts them', () => {
    for (const body of ['woman', 'man'] as const) {
      const { skull, shoulderL, neck } = bodies.rest(body);
      expect(Math.abs(skull.y - 0.69)).toBeLessThan(0.03);
      expect(Math.abs(shoulderL.y - 0.41)).toBeLessThan(0.03);
      expect(neck.y).toBeLessThan(0.54);
    }
  });
});
