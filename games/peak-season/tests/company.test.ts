import { describe, expect, it } from 'vitest';
import { seeded } from '../../shared/random';
import { Company } from '../src/sim/company';

describe('others on the slope while the player skis', () => {
  it('spreads people over the whole slope, more of them on a busy one', () => {
    const [quiet, busy] = [new Company(2000, 1, 30, seeded(1)), new Company(2000, 25, 30, seeded(1))];
    expect(quiet.people.length).toBeGreaterThan(3);
    expect(busy.people.length).toBeGreaterThan(quiet.people.length * 2);
    // Nowhere a long stretch without anyone.
    const spots = busy.people.map(p => p.done).sort((a, b) => a - b);
    expect(Math.max(...spots.slice(1).map((s, i) => s - spots[i]))).toBeLessThan(150);
  });

  it('is empty when nobody skis at all', () => {
    expect(new Company(2000, 0, 0).people).toEqual([]);
  });

  it('starts again at the top while the slope is open, and goes home after that', () => {
    const company = new Company(500, 10, 10, seeded(2));
    const { length } = company.people;
    for (let i = 0; i < 60 * 200; i++) company.step(1 / 60, true);
    expect(company.people.length).toBe(length);
    expect(company.people.every(p => p.done >= 0 && p.done <= 500)).toBe(true);
    for (let i = 0; i < 60 * 200; i++) company.step(1 / 60, false);
    expect(company.people.length).toBe(0);
  });

  it('lets people get up again after somebody ran into them', () => {
    const company = new Company(900, 4, 10, seeded(3));
    const [one] = company.people;
    const { done } = one;
    company.knock(one.id);
    company.step(1, true);
    expect(one.fallen).toBeGreaterThan(0);
    expect(one.done).toBe(done);
    for (let i = 0; i < 300; i++) company.step(1 / 60, true);
    expect(one.fallen).toBe(0);
    expect(one.done).not.toBe(done);
    company.knock(-1);
  });
});
