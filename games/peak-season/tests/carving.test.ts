import { describe, expect, it } from 'vitest';
import { type Carve, carveAt, Carver } from '../src/people/carving';
import { solve } from '../src/people/pose';

const at = { edge: 0, speed: 30, drift: 0, air: false, tucked: false, gate: Infinity, cut: 0 };
type Now = typeof at;
/** Skis for some seconds with whatever `now` says, and keeps every picture. */
function run(carver: Carver, seconds: number, now: (t: number) => Partial<Now>, rate = 60): Carve[] {
  return Array.from({ length: Math.round(seconds * rate) }, (_, i) => ({ ...carver.step({ ...at, ...now(i / rate) }, 1 / rate) }));
}
/** Straight, full right for 0.8 s, and full left for 0.8 s. */
function swap(rate = 60): Carve[] {
  const carver = new Carver();
  run(carver, 5, () => ({}), rate);
  return run(carver, 1.6, t => ({ edge: t < 0.8 ? 1 : -1, drift: t < 0.8 ? 0.25 : -0.25 }), rate);
}
const span = (list: number[]) => Math.max(...list) - Math.min(...list);

describe('Carving', () => {
  /** How far the whole body tips, from the feet to the head, as an angle. Positive is to the right. */
  const tipped = (carve: Carve) => {
    const j = solve({ gear: 'skis', low: 0.2, lean: carve.lean, carve });
    return Math.atan2((j.feet[0].at.x + j.feet[1].at.x) / 2 - j.head.x, j.head.y);
  };
  it('tips the whole body into the turn, which shows from behind', () => {
    const deep = run(new Carver(), 1.2, () => ({ edge: 1, drift: 0.2 })).at(-1)!;
    expect(tipped(deep)).toBeGreaterThan(0.55);
    // The chest tips as well, but less than the legs.
    expect(deep.lean - deep.upright).toBeGreaterThan(deep.lean * 0.4);
    expect(deep.lean - deep.upright).toBeLessThan(deep.lean * 0.7);
  });

  it('leans far deeper on the edges, with the inside hand close to the snow', () => {
    const [slid, cut] = [0, 1].map(much => run(new Carver(), 1.5, () => ({ edge: 1, drift: 0.02, cut: much })).at(-1)!);
    expect(tipped(cut)).toBeGreaterThan(tipped(slid) + 0.2);
    expect(cut.lean).toBeLessThanOrEqual(1.1);
    const [a, b] = [slid, cut].map(carve => solve({ gear: 'skis', low: 0.3, lean: carve.lean, carve }));
    expect(b.hands[0].y).toBeLessThan(0.35);
    expect(b.hands[0].y).toBeLessThan(a.hands[0].y - 0.2);
    for (const foot of b.feet) expect(foot.at.y).toBeLessThan(0.08);
    expect(b.hip.y).toBeGreaterThan(0.4);
  });

  it('answers the keys at once', () => {
    const all = run(new Carver(), 1, () => ({ edge: 1, speed: 18 }));
    const most = tipped(all.at(-1)!);
    expect(tipped(all[14])).toBeGreaterThan(most * 0.45);
    expect(tipped(all[23])).toBeGreaterThan(most * 0.75);
  });

  it('moves the hips into the turn more than the feet out of it', () => {
    const all = swap();
    expect(span(all.map(c => c.hips))).toBeGreaterThan(span(all.map(c => c.feet)));
    expect(Math.max(...all.map(c => Math.abs(c.feet)))).toBeLessThanOrEqual(0.35);
  });

  it('keeps the chest facing the way they go', () => {
    const carver = new Carver();
    const last = run(carver, 1.5, () => ({ edge: 1, drift: 0.25 })).at(-1)!;
    expect(Math.abs(0.25 - last.counter)).toBeLessThan(0.25 * 0.5);
    const braking = run(new Carver(), 1.5, () => ({ drift: 1.05 })).at(-1)!;
    expect(Math.abs(1.05 - braking.counter)).toBeLessThan(1.05 * 0.5);
  });

  it('does not pump up and down', () => {
    // Quick taps, and holding a turn.
    for (const now of [(t: number) => ({ edge: Math.floor(t / 0.2) % 2 ? 1 : -1 }), () => ({ edge: 1 })]) {
      const all = run(new Carver(), 4, now).slice(120).map((carve, i) => solve({ gear: 'skis', low: 0.2, lean: carve.lean, carve, time: i / 60 }).hip.y);
      expect(span(all)).toBeLessThan(0.05);
    }
  });

  it('touches the snow with the inside pole once for each new turn', () => {
    const plants: number[] = [];
    let before = false;
    for (const { plant } of swap()) {
      if (plant && !before) plants.push(plant.side);
      before = plant !== null;
    }
    expect(plants).toEqual([1, -1]);
    expect(run(new Carver(), 1, () => ({ edge: 1, tucked: true })).every(c => c.plant === null)).toBe(true);
  });

  it('stays smooth when keys are tapped', () => {
    const all = run(new Carver(), 3, t => ({ edge: Math.floor(t / 0.08) % 2 ? 1 : -1 }));
    for (let i = 1; i < all.length; i++) expect(Math.abs(all[i].lean - all[i - 1].lean)).toBeLessThan(0.09);
  });

  it('moves arms and poles smoothly, whatever keys are pressed', () => {
    const goes: Record<string, (t: number) => Partial<Now>> = {
      'a clean turn': t => ({ edge: t < 1 ? 1 : -1 }),
      'quick taps': t => ({ edge: Math.floor(t / 0.15) % 2 ? 1 : -1 }),
      'slower taps': t => ({ edge: Math.floor(t / 0.25) % 2 ? 1 : -1 }),
      'right for a moment, then left': t => ({ edge: t < 0.2 ? 1 : -1 }),
      'both keys at once': t => ({ edge: t < 0.2 ? 1 : 0 }),
      'a jump': t => ({ edge: 1, air: t > 0.2 }),
      'into a carve and out of it': t => ({ edge: t < 1.5 ? 1 : Math.max(-1, 1 - (t - 1.5) * 10), cut: t > 0.3 && t < 1.5 ? Math.min(1, (t - 0.3) * 4) : 0 }),
      'a tuck': t => ({ edge: 1, tucked: t > 0.2 }),
    };
    for (const [name, now] of Object.entries(goes)) {
      const all = run(new Carver(), 3, t => ({ speed: 22, ...now(t) })).map(carve => solve({ gear: 'skis', low: 0.2, lean: carve.lean, carve }));
      expect(all.some((j, i) => i && j.hands[0].distanceTo(all[i - 1].hands[0]) > 0.001)).toBe(true);
      for (let i = 1; i < all.length; i++) for (const k of [0, 1]) {
        expect(all[i].hands[k].distanceTo(all[i - 1].hands[k]), `hand in ${name} at ${i}`).toBeLessThan(0.1);
        expect(all[i].grips[k]!.angleTo(all[i - 1].grips[k]!), `pole in ${name} at ${i}`).toBeLessThan(0.27);
      }
    }
  });

  it('never twists the chest around when sliding backwards', () => {
    for (const drift of [Math.PI, -Math.PI, 2.8, -2.8, Math.PI / 2]) {
      expect(Math.abs(run(new Carver(), 2, () => ({ drift, speed: 5 })).at(-1)!.counter)).toBeLessThanOrEqual(0.9);
    }
    // Straight back, where the angle jumps from one side to the other.
    const all = run(new Carver(), 2, t => ({ drift: Math.floor(t * 60) % 20 < 10 ? 3.1 : -3.1, speed: 5 }));
    for (const c of all) expect(Math.abs(c.counter)).toBeLessThan(0.1);
  });

  it('looks the same at 30 and 120 pictures a second, and survives a pause', () => {
    const [slow, fast] = [swap(30), swap(120)];
    slow.forEach((c, i) => {
      for (const k of ['lean', 'hips', 'feet', 'flex', 'counter'] as const) expect(Math.abs(c[k] - fast[i * 4 + 3][k])).toBeLessThan(0.03);
    });
    const carver = new Carver();
    run(carver, 1, () => ({ edge: 1 }));
    const after = carver.step({ ...at, edge: -1 }, 2);
    expect([after.lean, after.hips, after.feet, after.flex, after.counter, after.upright].every(Number.isFinite)).toBe(true);
    expect(Math.abs(after.lean)).toBeLessThanOrEqual(0.8);
  });

  it('keeps the feet close to the line near a gate', () => {
    const near = (gate: number) => Math.max(...run(new Carver(), 1.5, () => ({ edge: 1, gate })).map(c => Math.abs(c.feet)));
    expect(near(5)).toBeLessThanOrEqual(0.12);
    expect(near(30)).toBeGreaterThan(0.12);
    // Also for someone who comes from far away with their feet out.
    const carver = new Carver();
    run(carver, 1, () => ({ edge: 1, gate: 40 }));
    const coming = run(carver, 1.2, t => ({ edge: 1, gate: 36 - t * 30 }));
    coming.forEach((c, i) => {
      if (36 - (i / 60) * 30 < 6) expect(Math.abs(c.feet)).toBeLessThanOrEqual(0.12);
      if (i) expect(Math.abs(c.feet - coming[i - 1].feet)).toBeLessThan(0.04);
    });
  });

  it('barely leans at walking pace, and not at all in the air', () => {
    const lean = (more: Partial<Now>) => Math.abs(run(new Carver(), 1.5, () => ({ edge: 1, ...more })).at(-1)!.lean);
    expect(lean({ speed: 3 })).toBeLessThan(0.12);
    expect(lean({ air: true })).toBeLessThan(0.01);
  });
});

describe('Turns of others', () => {
  const most = (skill: 'beginner' | 'regular' | 'expert', part: 'lean' | 'feet') => Math.max(...Array.from({ length: 60 }, (_, i) => Math.abs(carveAt((i / 60) * Math.PI * 2, 1, skill)[part])));

  it('repeat after one left and one right turn', () => {
    const [a, b] = [carveAt(0.3 + Math.PI * 2, 0.5, 'expert'), carveAt(0.3, 0.5, 'expert')];
    for (const k of ['lean', 'hips', 'feet', 'upright', 'counter', 'flex'] as const) expect(a[k]).toBeCloseTo(b[k], 9);
  });

  it('show how well someone skis', () => {
    expect(most('expert', 'lean')).toBeGreaterThan(most('regular', 'lean'));
    expect(most('beginner', 'lean')).toBeLessThan(0.15);
    for (let i = 0; i < 60; i++) expect(carveAt((i / 60) * Math.PI * 2, 1, 'beginner').plant).toBeNull();
    expect(most('expert', 'feet')).toBeLessThanOrEqual(0.35);
  });

  it('touch the snow with the inside pole as a turn begins', () => {
    const plants = Array.from({ length: 120 }, (_, i) => carveAt((i / 120) * Math.PI * 2, 1, 'expert')).filter(c => c.plant && c.plant.part > 0.6);
    expect(new Set(plants.map(c => c.plant!.side)).size).toBe(2);
    for (const c of plants) expect(Math.sign(c.lean)).toBe(c.plant!.side);
  });

  it('are gone when someone goes straight', () => {
    const c = carveAt(1.2, 0, 'expert');
    expect([c.lean, c.hips, c.feet, c.counter].every(v => Math.abs(v) < 1e-9)).toBe(true);
    expect(c.plant).toBeNull();
  });
});

describe('Poses in a turn', () => {
  const right = run(new Carver(), 1, () => ({ edge: 1, drift: 0.2 })).at(-1)!;
  const j = solve({ gear: 'skis', low: 0.3, lean: right.lean, carve: right });
  const bend = (i: number) => j.sockets[i].distanceTo(j.ankles[i]);

  it('has a long outer and a bent inner leg, with the inner ski ahead', () => {
    // 0 is the right leg, which is the inner one.
    expect(bend(1)).toBeGreaterThan(bend(0) + 0.06);
    expect(bend(1)).toBeGreaterThan(0.64);
    expect(j.feet[0].at.z - j.feet[1].at.z).toBeGreaterThan(0.05);
    expect(j.feet[0].at.z - j.feet[1].at.z).toBeLessThanOrEqual(0.24);
  });

  it('has the hips inside and the feet outside', () => {
    expect(j.hip.x).toBeLessThan(-0.05);
    expect((j.feet[0].at.x + j.feet[1].at.x) / 2).toBeGreaterThan(0.1);
  });

  it('keeps hands, poles and skis above the snow, also across a steep hill', () => {
    for (const bank of [-0.6, -0.3, 0, 0.3, 0.6]) for (const edge of [-1, -0.5, 0, 0.5, 1]) for (const cut of [0, 1]) {
      const carver = new Carver();
      for (const [i, carve] of run(carver, 1.2, () => ({ edge, cut })).entries()) {
        const p = solve({ gear: 'skis', low: 0.3, lean: carve.lean, carve, bank });
        const says = `bank ${bank}, edge ${edge}, cut ${cut}, picture ${i}`;
        p.hands.forEach((hand, k) => {
          const tip = hand.clone().addScaledVector(p.grips[k]!, -1.13);
          expect(tip.y - bank * tip.x, `pole, ${says}`).toBeGreaterThan(-0.02);
          expect(hand.y - bank * hand.x, `hand, ${says}`).toBeGreaterThan(0.04);
        });
        for (const foot of p.feet) expect(foot.at.y - bank * foot.at.x, `ski, ${says}`).toBeGreaterThan(-0.01);
      }
    }
  });

  it('keeps the shoulders more level than the legs', () => {
    const across = j.shoulders[1].clone().sub(j.shoulders[0]);
    expect(Math.abs(Math.atan2(across.y, Math.hypot(across.x, across.z)))).toBeLessThan(right.lean * 0.7);
  });
});
