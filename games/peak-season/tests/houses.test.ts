import type { BufferGeometry } from 'three';
import { Color } from 'three';
import { describe, expect, it } from 'vitest';
import type { BuildingType } from '../src/data/buildings';
import { FOOTPRINTS } from '../src/data/footprints';
import { church, cottage, HOUSES, nearby, pagoda, PROPS } from '../src/view/houses';
import { kindOf } from '../src/view/surfaces';
import sizes from './houses.json';

const box = (g: BufferGeometry): number[] => {
  g.computeBoundingBox();
  const { min, max } = g.boundingBox!;
  return [...min.toArray(), ...max.toArray()].map(v => Math.round(v * 1000) / 1000 + 0);
};
const all = (): Record<string, number[]> => {
  const found: Record<string, number[]> = {};
  for (const [type, looks] of Object.entries(HOUSES)) looks.forEach((look, i) => Object.assign(found, { [`${type} ${i}`]: box(look()), [`${type} ${i} close`]: box(nearby(look)) }));
  for (let i = 0; i < 7; i++) found[`cottage ${i}`] = box(cottage(i));
  found.church = box(church());
  found.pagoda = box(pagoda());
  for (const [name, prop] of Object.entries(PROPS)) found[name] = box((prop as (style: number) => BufferGeometry)(0));
  return found;
};

it('keeps every building the size it was', () => {
  const now = all();
  expect(Object.keys(now).sort()).toEqual(Object.keys(sizes).sort());
  for (const [name, was] of Object.entries(sizes)) now[name].forEach((v, i) => expect(Math.abs(v - (was as number[])[i]), name).toBeLessThan(0.0025));
});
it('knows how much ground every building covers', () => {
  for (const [type, looks] of Object.entries(HOUSES)) {
    expect(FOOTPRINTS[type as BuildingType]).toHaveLength(looks.length);
    looks.forEach((look, i) => {
      const [left, , back, right, , front] = box(look()).map(v => v * 100);
      [-left, right, -back, front].forEach((v, k) => expect(Math.abs(v - FOOTPRINTS[type as BuildingType][i][k]), `${type} ${i}`).toBeLessThan(1));
    });
  }
});
describe('surfaces', () => {
  it('knows by its color what something is made of', () => {
    expect(kindOf(0x8a5733)).toBe('wood');
    expect(kindOf(0x8f8b86)).toBe('stone');
    expect(kindOf(0x3d4856)).toBe('shingles');
    expect(kindOf(0xffd68a)).toBe('glass');
    expect(kindOf(0x5d7898)).toBe('glass');
    expect(kindOf(0x123456)).toBeNull();
  });
  it('never takes one thing for another', () => {
    // Colors closer than this look the same to the shader.
    for (const a of [0x8a5733, 0x8f8b86, 0x3d4856, 0xffd68a]) for (const b of [0x8a5733, 0x8f8b86, 0x3d4856, 0xffd68a]) if (a !== b) expect(new Color(a).getHex()).not.toBe(new Color(b).getHex());
  });
});
