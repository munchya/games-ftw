import * as THREE from 'three';
import { expect, it } from 'vitest';
import type { Heaven } from '../src/view/heaven';
import { Pace, SkyLight } from '../src/view/light';
import { glow } from '../src/view/weather';

const stepsAt = (milliseconds: number, more: { sharp?: number; may?: boolean } = {}) => {
  const pace = new Pace(more.sharp ?? 1.5, more.may ?? true);
  return Array.from({ length: 1000 }, () => pace.step(milliseconds)).filter(step => step !== 'keep');
};
it('goes to simple only when fewer pixels did not help, and then to even fewer', () => expect(stepsAt(40)).toEqual(['fewer pixels', 'fewer pixels', 'simple', 'fewer pixels']));
it('keeps everything while pictures come in time, or one takes longer', () => {
  expect(stepsAt(16.7)).toEqual([]);
  expect(stepsAt(1500)).toEqual([]);
});
it('never goes to simple for someone who wants the high setting', () => expect(stepsAt(40, { may: false })).toEqual(['fewer pixels', 'fewer pixels']));

it('takes a new picture of the sky only when it looks different', () => {
  const noon = { x: 0, y: 0.8, z: 0.6, dawn: 0, dusk: 0, gray: 0, dark: 0 };
  expect(SkyLight.differs(null, noon)).toBe(true);
  expect(SkyLight.differs(noon, { ...noon, y: 0.795 })).toBe(false);
  expect(SkyLight.differs(noon, { ...noon, y: 0.7 })).toBe(true);
  expect(SkyLight.differs(noon, { ...noon, gray: 0.2 })).toBe(true);
  expect(SkyLight.differs(noon, { ...noon, dark: 0.1 })).toBe(true);
});

it('takes a new picture of the sky after the graphics card forgot the old one', () => {
  const light = new SkyLight({} as THREE.WebGLRenderer);
  let taken = 0;
  Object.assign(light, { pmrem: { fromScene: () => (taken++, new THREE.WebGLRenderTarget(1, 1)) } });
  const heaven = { mesh: new THREE.Mesh() } as unknown as Heaven;
  const noon = { x: 0, y: 0.8, z: 0.6, dawn: 0, dusk: 0, gray: 0, dark: 0 };
  const look = () => light.now(heaven, noon, new THREE.Color());
  look();
  look();
  expect(taken).toBe(1);
  light.forget();
  look();
  expect(taken).toBe(2);
});

it('does not let snow that blows off the peaks shine at night', () => {
  expect(glow(0, true)).toBe(1);
  expect(glow(1, true)).toBeLessThan(0.15);
  expect(glow(1, false)).toBeCloseTo(0.4);
});

it('on the map a slow computer gets fewer pixels, but never a coarse picture', () => {
  const pace = new Pace(2, false, 1.5);
  const said = Array.from({ length: 200 }, () => pace.step(33));
  expect(said.filter(s => s === 'fewer pixels')).toHaveLength(2);
  expect(said).not.toContain('simple');
  expect(pace.sharp).toBe(1.5);
});
