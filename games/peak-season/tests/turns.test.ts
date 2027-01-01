import { expect, test } from 'vitest';
import { courseOn } from '../src/sim/race';
import { smoothPath } from '../src/sim/slope';
import { nextTurns, turnsOf } from '../src/sim/turns';
import type { Point } from '../src/sim/terrain';

const middle = (points: Point[]) => {
  const path = smoothPath(points);
  return { path, line: () => 0, start: 0, finish: path[path.length - 1].at };
};

test('a straight slope has no turns', () => {
  expect(turnsOf(middle([{ x: 1000, z: 1000 }, { x: 1000, z: 2000 }]), 10)).toEqual([]);
});
test('knows left from right, as the skier sees it', () => {
  // South, then east: that is to the left of someone looking south.
  const [left, ...none] = turnsOf(middle([{ x: 1000, z: 1000 }, { x: 1000, z: 1500 }, { x: 1500, z: 1500 }]), 10);
  expect(none).toEqual([]);
  expect(left.angle).toBeLessThan(-1);
  const [right] = turnsOf(middle([{ x: 1000, z: 1000 }, { x: 1000, z: 1500 }, { x: 500, z: 1500 }]), 10);
  expect(right.angle).toBeCloseTo(-left.angle, 1);
  expect(right.from).toBeGreaterThan(200);
  expect(right.to).toBeGreaterThan(right.from);
});
test('a slalom turns around every pole, to one side after the other', () => {
  const path = smoothPath([{ x: 1000, z: 1000 }, { x: 1000, z: 1600 }]);
  const course = courseOn({ id: 1, path, length: 600, width: 40 }, 'slalom');
  const turns = turnsOf(course, 2);
  const poles = course.gates.filter(g => g.side);
  // To the right of a pole one turns left around it.
  for (const gate of poles.slice(1, -1)) {
    const turn = turns.find(t => t.from <= gate.at + 3 && t.to >= gate.at - 3);
    expect(turn && Math.sign(turn.angle), `${gate.at}`).toBe(-gate.side);
  }
  expect(Math.abs(turns.length - poles.length)).toBeLessThanOrEqual(2);
});
test('shows the turn someone is in until it is over, then the one after', () => {
  const turns = [{ from: 100, to: 150, angle: 1 }, { from: 300, to: 340, angle: -1 }, { from: 500, to: 540, angle: 1 }];
  expect(nextTurns(turns, 120, 2)).toEqual(turns.slice(0, 2));
  expect(nextTurns(turns, 151, 3)).toEqual(turns.slice(1));
  expect(nextTurns(turns, 600, 3)).toEqual([]);
});
