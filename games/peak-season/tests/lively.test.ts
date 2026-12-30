import { describe, expect, it } from 'vitest';
import type { BuildingType } from '../src/data/buildings';
import { WEEK } from '../src/data/money';
import { FAR_OUT, LIVELY } from '../src/data/spots';
import { STREET } from '../src/data/street';
import { GOALS } from '../src/sim/goals';
import { closest } from '../src/sim/network';
import { Resort, STEP } from '../src/sim/resort';
import { along } from '../src/sim/slope';
import { distance, type Point } from '../src/sim/terrain';
import { ramp, welcomeAll } from './helpers';

const VILLAGE = { x: 2000, z: 3000 };
const plain = (): Resort => {
  const resort = new Resort(ramp(0.05), VILLAGE, 1, 'bluebird');
  resort.business.money = 1e9;
  welcomeAll(resort);
  return resort;
};
const away = (from: Point, turn: number, far: number): Point => ({ x: from.x + Math.sin(turn) * far, z: from.z + Math.cos(turn) * far });
const turns = Array.from({ length: 48 }, (_, i) => (i / 48) * Math.PI * 2);
/** A resort with a long new street. */
const withStreet = () => {
  const resort = plain();
  const ways = [...resort.layout.streets.map(s => s.path[s.path.length - 1]), VILLAGE].flatMap(from => turns.map(t => [from, away(from, t, 330)]));
  // Straight, so on open ground and not squeezed in between the old ones.
  resort.addStreet(ways.find(w => { const { problem, points } = resort.planStreet(w); return !problem && points.length === 2; })!);
  return { resort, street: resort.streets[0] };
};
const put = (resort: Resort, street: Resort['streets'][number], type: BuildingType, at: number, side = 1) => {
  const [p, q] = [along(street.path, at), along(street.path, at + 4)];
  const run = distance(p, q);
  const plan = resort.addBuilding(type, { x: p.x - ((q.z - p.z) / run) * 24 * side, z: p.z + ((q.x - p.x) / run) * 24 * side });
  expect(plan.problem).toBeNull();
  return resort.buildings[resort.buildings.length - 1];
};
const reason = (resort: Resort, id: number, text: string) => resort.spotOf(id)!.reasons.find(r => r.text === text)?.by ?? 0;

describe('a lively street', () => {
  it('earns more with every different kind of place on it, for all of them', () => {
    const { resort, street } = withStreet();
    const end = street.length;
    const first = put(resort, street, 'restaurant', end - 40);
    expect(reason(resort, first.id, LIVELY.text)).toBe(0);
    const rental = put(resort, street, 'rental', end - 90);
    expect(reason(resort, first.id, LIVELY.text)).toBeCloseTo(LIVELY.each);
    expect(reason(resort, rental.id, LIVELY.text)).toBeCloseTo(LIVELY.each);
    // Another of the same kind adds nothing.
    put(resort, street, 'rental', end - 40, -1);
    expect(reason(resort, first.id, LIVELY.text)).toBeCloseTo(LIVELY.each);
    put(resort, street, 'school', end - 90, -1);
    expect(reason(resort, first.id, LIVELY.text)).toBeCloseTo(2 * LIVELY.each);
    expect(resort.livelyOf(street.id)).toBe(3);
    const goal = GOALS.find(g => g.id === 'lively')!;
    expect(goal.have(resort)).toBe(3);
    put(resort, street, 'bar', end - 140);
    expect(goal.have(resort)).toBe(goal.want);
  });

  it('is not made livelier by a power station or a car park, nor by places on other streets', () => {
    const { resort, street } = withStreet();
    const first = put(resort, street, 'restaurant', street.length - 40);
    put(resort, street, 'power', street.length - 110);
    put(resort, street, 'parking', street.length - 110, -1);
    const old = resort.layout.streets[0].path;
    const other = [130, 160, 190].map(at => along(old, at)).find(p => closest(street.path, p).away > 80);
    if (other) resort.addBuilding('bar', { x: other.x + 20, z: other.z + 20 });
    expect(reason(resort, first.id, LIVELY.text)).toBe(0);
  });

  it('is shown before building there', () => {
    const { resort, street } = withStreet();
    const first = put(resort, street, 'restaurant', street.length - 40);
    const p = along(street.path, street.length - 90);
    const plan = resort.planBuilding('rental', { x: p.x + 16, z: p.z + 16 });
    const { spot, nearby } = resort.spotAt('rental', plan.at);
    expect(spot!.reasons).toContainEqual({ text: LIVELY.text, by: LIVELY.each });
    expect(nearby.find(n => n.id === first.id)?.by).toBeCloseTo(LIVELY.each);
  });
});

describe('small houses along a new street', () => {
  const grown = () => {
    const made = withStreet();
    for (let i = 0; i < (4.1 * WEEK) / STEP; i++) made.resort.step();
    return { ...made, homes: made.street.lots.filter(l => made.resort.standing.has(l)) };
  };

  it('are homes for staff, until something is built there', () => {
    const before = plain().staff.room;
    const { resort, homes } = grown();
    expect(homes.length).toBeGreaterThan(3);
    expect(resort.staff.room).toBe(before + homes.length * STREET.staff);
    expect(resort.addBuilding('restaurant', homes[0].at).problem).toBeNull();
    const left = homes.filter(l => resort.standing.has(l)).length;
    expect(left).toBeLessThan(homes.length);
    expect(resort.staff.room).toBe(before + left * STREET.staff);
  });

  it('stay while the staff need them', () => {
    const { resort, street, homes } = grown();
    // Everywhere else fills up.
    const spots = turns.flatMap(t => [150, 210, 270, 330].map(d => away(VILLAGE, t, d))).filter(p => closest(street.path, p).away > 110);
    for (const p of spots) resort.addBuilding('restaurant', p);
    for (const p of spots) resort.addBuilding('rental', p);
    expect(resort.staff.room - resort.staff.used).toBeLessThan(7);
    expect(resort.keepReason(street.id)).toBe('Your staff still live here');
    expect(resort.planBuilding('rental', homes[0].at).problem).toMatch(/staff/);
    // Homes for staff can always be built.
    expect(resort.planBuilding('housing', homes[0].at).problem).toBeNull();
  });
});

describe('far from the square and from every street', () => {
  const lonely = (resort: Resort): Point => {
    const lines = [resort.road, ...resort.layout.streets.map(s => s.path)];
    return turns.map(t => away(VILLAGE, t, 450)).find(p => lines.every(l => closest(l, p).away > 150) && !resort.planBuilding('restaurant', p).problem)!;
  };

  it('most places earn less, and hotels lose less than restaurants', () => {
    const resort = plain();
    const p = lonely(resort);
    const by = (type: BuildingType, at = p) => resort.spotAt(type, at).spot!.reasons.find(r => r.text === FAR_OUT.text)?.by;
    expect(by('restaurant')).toBeCloseTo(-0.25 * resort.business.mode.harm);
    expect(by('rental')).toBeCloseTo(-0.2 * resort.business.mode.harm);
    expect(by('budgetHotel')).toBeCloseTo(-0.15 * resort.business.mode.harm);
    expect(by('chalets')).toBeUndefined();
    expect(by('mountainRestaurant')).toBeUndefined();
    const turn = Math.atan2(p.x - VILLAGE.x, p.z - VILLAGE.z);
    expect(by('restaurant', away(VILLAGE, turn, 380))).toBeUndefined();
  });

  it('a street to the door makes up for it', () => {
    const resort = plain();
    const p = lonely(resort);
    expect(resort.addBuilding('restaurant', p).problem).toBeNull();
    const [b] = resort.buildings;
    expect(reason(resort, b.id, FAR_OUT.text)).toBeLessThan(0);
    const turn = Math.atan2(p.x - VILLAGE.x, p.z - VILLAGE.z);
    const starts = [resort.road, ...resort.layout.streets.map(s => s.path)].flatMap(l => [0.3, 0.5, 0.7, 1].map(f => along(l, Math.min(500, l[l.length - 1].at) * f)));
    const ends = [-1, 1].flatMap(side => [28, 34].map(d => away(p, turn + (side * Math.PI) / 2, d)));
    for (const s of [VILLAGE, ...starts]) for (const e of ends) if (resort.streets.length === 0) resort.addStreet([s, e, away(e, turn, 40)]);
    expect(resort.streets).toHaveLength(1);
    expect(reason(resort, b.id, FAR_OUT.text)).toBe(0);
  });
});
