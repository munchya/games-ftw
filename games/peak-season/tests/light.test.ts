import { expect, it } from 'vitest';
import { Pace, SkyLight } from '../src/view/light';

const stepsAt = (milliseconds: number, more: { sharp?: number; may?: boolean } = {}) => {
  const pace = new Pace(more.sharp ?? 1.5, more.may ?? true);
  return Array.from({ length: 1000 }, () => pace.step(milliseconds)).filter(step => step !== 'keep');
};
it('goes to simple only when fewer pixels did not help', () => expect(stepsAt(40)).toEqual(['fewer pixels', 'fewer pixels', 'simple']));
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
