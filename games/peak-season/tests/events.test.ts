import { describe, expect, test } from 'vitest';
import { EVENTS } from '../src/data/events';
import { SLEDGE } from '../src/data/slopes';
import { WEEK } from '../src/data/money';
import { Resort, type Saved, STEP } from '../src/sim/resort';
import { MEMORIES, nameOf } from '../src/sim/stories';
import { ramp } from './helpers';

const village = { x: 2000, z: 3000 };
const calm = { sky: 'cloudy', left: 1e6, snow: 100, luck: 1 } as const;
const run = (resort: Resort, seconds: number, each?: () => void) => {
  for (let i = 0; i < seconds / STEP; i++) {
    resort.step();
    each?.();
  }
};
function open(grade = 0.2): Resort {
  const resort = new Resort(ramp(grade), village, 3);
  resort.business.money = 1e8;
  resort.weather.restore(calm);
  resort.addLift('chair', { x: 2000, z: 2900 }, { x: 2000, z: 2100 });
  expect(resort.addSlope([{ x: 2000, z: 2100 }, { x: 2250, z: 2500 }, { x: 2030, z: 2900 }]).problem).toBeNull();
  return resort;
}

describe('events', () => {
  /** Plays until the invitation to the concert. */
  const invited = (): Resort => {
    const resort = open();
    run(resort, WEEK + 0.5);
    expect(resort.events.next).toMatchObject({ kind: 'concert', week: 3, accepted: false });
    return resort;
  };

  test('an accepted concert pays what it promised if everything is ready, and makes the resort famous', () => {
    const resort = invited();
    const { events, business } = resort;
    const { money } = business;
    expect(events.accept()).toBeNull();
    expect(business.money).toBe(money - events.cost('concert'));
    expect(events.accept()).not.toBeNull();
    events.wishes = () => [1, 2, 3].map(() => ({ text: '', ok: true }));
    run(resort, WEEK * 2);
    expect(events.now).toBe('concert');
    expect(events.fireworks).toBe(4);
    run(resort, WEEK);
    expect(events.now).toBeNull();
    // Paid as the next week begins.
    expect(business.now.events).toBe(events.reward('concert'));
    expect(events.draw).toBeGreaterThan(1);
    run(resort, WEEK * EVENTS.concert.fame);
    expect(events.draw).toBe(1);
  });

  test('nothing ready pays little and hurts; no answer costs nothing', () => {
    const resort = invited();
    resort.events.accept();
    resort.events.wishes = () => [1, 2, 3].map(() => ({ text: '', ok: false }));
    run(resort, WEEK * 3);
    expect(resort.business.now.events).toBeGreaterThan(0);
    expect(resort.business.now.events).toBeLessThan(resort.events.cost('concert'));
    expect(resort.events.draw).toBe(1);

    const silent = invited();
    run(silent, WEEK * 2);
    expect(silent.events.next).toBeNull();
    expect(silent.business.last!.events + silent.business.now.events).toBe(0);
  });

  test('all three come each winter, and an accepted one survives saving', () => {
    const resort = open();
    const seen: string[] = [];
    run(resort, WEEK * 12.5, () => {
      const { next } = resort.events;
      if (!next) return;
      if (!seen.includes(next.kind)) seen.push(next.kind);
      if (!next.accepted) resort.events.accept();
    });
    expect(seen).toEqual(['concert', 'race', 'tv']);
    const saved = JSON.parse(JSON.stringify(resort.save())) as Saved;
    expect(saved.events!.next?.accepted).toBe(true);
    expect(Resort.load(resort.terrain, village, 5, saved).events.next).toEqual(resort.events.next);
  });

  test('a race wants a long steep slope that is open', () => {
    const resort = open(0.35);
    expect(resort.events.wishes('race').map(w => w.ok)).toEqual([true, true, true]);
    resort.slopes[0].closed = 5;
    expect(resort.events.wishes('race')[1].ok).toBe(false);
    expect(open(0.12).events.wishes('race')[0].ok).toBe(false);
  });
});

describe('snow parks and sledge runs', () => {
  test('sledge runs are narrow and gentle, bring in money, and suit beginners', () => {
    const resort = open();
    const plan = resort.planSlope([{ x: 1990, z: 2100 }, { x: 1700, z: 2500 }, { x: 1960, z: 2900 }], 60, 'sledge');
    expect(plan).toMatchObject({ problem: null, width: SLEDGE.width });
    expect(open(0.5).planSlope([{ x: 1990, z: 2100 }, { x: 1960, z: 2900 }], 36, 'sledge').problem).toContain('Too steep');
    resort.addSlope(plan.points, 60, 'sledge');
    const sledge = resort.slopes[1];
    expect(sledge.use).toBe('sledge');
    expect(resort.setWidth(sledge.id, 36)).not.toBeNull();
    expect(resort.setPark(sledge.id, true)).not.toBeNull();
    const kinds = new Map<string, number>();
    run(resort, 160, () => {
      for (const g of resort.guests) if (g.edge?.kind === 'ski' && g.edge.slope === sledge) kinds.set(g.kind, (kinds.get(g.kind) ?? 0) + 1);
    });
    expect(kinds.get('beginner')!).toBeGreaterThan(kinds.get('expert') ?? 0);
    expect(resort.business.now.rental + (resort.business.last?.rental ?? 0)).toBeGreaterThan(0);
    const saved = JSON.parse(JSON.stringify(resort.save())) as Saved;
    expect(Resort.load(resort.terrain, village, 5, saved).slopes[1]).toMatchObject({ use: 'sledge', width: SLEDGE.width });
  });

  test('a slope becomes a snow park for money, and back for free', () => {
    const resort = open();
    const [slope] = resort.slopes;
    const { money } = resort.business;
    expect(resort.setPark(slope.id, true)).toBeNull();
    expect(slope.use).toBe('park');
    expect(resort.business.money).toBe(money - resort.parkCost(slope));
    expect(resort.setPark(slope.id, true)).not.toBeNull();
    expect(resort.setPark(slope.id, false)).toBeNull();
    expect(slope.use).toBe('ski');
  });
});

describe('stories', () => {
  test('guests remember their day without repeating themselves, and the one being watched says goodbye', () => {
    const resort = open();
    run(resort, 60);
    const guest = resort.guests.find(g => g.runs > 0 && !g.tour)!;
    resort.watched = guest.id;
    run(resort, 520, () => {
      for (const { diary } of resort.guests) {
        expect(diary.length).toBeLessThanOrEqual(MEMORIES);
        expect(new Set(diary.map(m => m.text)).size).toBe(diary.length);
      }
    });
    expect(resort.farewell?.guest.id).toBe(guest.id);
    expect(resort.farewell!.guest.diary.length).toBeGreaterThan(1);
    expect(resort.farewell!.guest.diary[0].text).toContain('Came by');
    expect(resort.farewell!.stars).toBeGreaterThanOrEqual(1);
    expect(nameOf(guest.id)).toBe(nameOf(guest.id));
    expect(new Set(Array.from({ length: 40 }, (_, i) => nameOf(i + 1))).size).toBe(40);
  });
});
