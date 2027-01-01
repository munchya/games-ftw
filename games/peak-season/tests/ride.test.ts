import { describe, expect, it } from 'vitest';
import { RIDE, SURFACES } from '../src/data/ride';
import { parkThings } from '../src/sim/park';
import { finished, type Input, rampAt, Ride, type RideWorld, rideWorld, startOf, type Surface } from '../src/sim/ride';
import type { Terrain } from '../src/sim/terrain';
import { Resort } from '../src/sim/resort';
import { made, ramp } from './helpers';

const STILL: Input = { steer: 0, tuck: false, brake: false, jump: false };
const snow = (kind: keyof typeof SURFACES): Surface => ({ ...SURFACES[kind], bumps: 0, soft: 0, onSlope: 1 });
const world = (terrain: Terrain, more: Partial<RideWorld> = {}): RideWorld => ({ terrain, surface: () => snow('groomed'), obstacle: () => null, ramp: () => 0, ...more });
/** Facing down the ramp, which falls toward +z. */
const top = (w: RideWorld) => new Ride(w, { x: 2500, z: 500 }, { x: 2500, z: 600 });
function go(ride: Ride, seconds: number, input: Partial<Input> = {}): Ride {
  for (let i = 0; i < seconds * 60; i++) ride.step({ ...STILL, ...input }, 1 / 60);
  return ride;
}

describe('skiing yourself', () => {
  it('is faster where it is steeper, and fastest in a tuck', () => {
    const [green, red] = [0.12, 0.35].map(grade => go(top(world(ramp(grade))), 25).speed);
    expect(green).toBeGreaterThan(8);
    expect(red).toBeGreaterThan(green * 1.4);
    expect(red).toBeLessThan(46);
    expect(go(top(world(ramp(0.35))), 25, { tuck: true }).speed).toBeGreaterThan(red * 1.15);
  });

  it('is slower in deep snow than on a groomed slope', () => {
    const powder = go(top(world(ramp(0.25), { surface: () => snow('powder') })), 15);
    expect(powder.speed).toBeLessThan(go(top(world(ramp(0.25))), 15).speed * 0.9);
  });

  it('turns to the side the player steers, and slows down across the slope', () => {
    const ride = go(top(world(ramp(0.3))), 6);
    const { speed } = ride;
    // Facing south, right is west.
    go(ride, 1, { steer: 1 });
    expect(ride.vx).toBeLessThan(-5);
    go(ride, 0.4, { steer: 1 });
    go(ride, 4);
    expect(ride.speed).toBeLessThan(speed);
    const left = go(go(top(world(ramp(0.3))), 6), 1, { steer: -1 });
    expect(left.vx).toBeGreaterThan(5);
  });

  it('stops when braking, and can push itself over flat ground', () => {
    const ride = go(top(world(ramp(0.3))), 8);
    go(ride, 5, { brake: true });
    expect(ride.speed).toBeLessThan(0.5);
    const flat = go(top(world(made(() => 1000))), 6, { tuck: true });
    expect(flat.speed).toBeGreaterThan(2);
  });

  /** Facing up the ramp, far from its edges. */
  const uphill = (grade: number, more: Partial<RideWorld> = {}) => new Ride(world(ramp(grade), more), { x: 2500, z: 4000 }, { x: 2500, z: 3900 });
  const pace = (grade: number, tuck: boolean) => go(uphill(grade), 12, { tuck }).speed;

  it.each([false, true])('gets slower the steeper it goes up, also while pushing: %s', tuck => {
    const speeds = [0, 0.04, 0.08, 0.12].map(grade => pace(grade, tuck));
    for (let i = 1; i < speeds.length; i++) expect(speeds[i]).toBeLessThan(speeds[i - 1] * 0.85);
    expect(speeds[3]).toBeLessThan(speeds[0] * 0.3);
  });

  it.each([0.2, 0.3, 0.5])('only swings up a hill that rises %s, then turns around and goes down', grade => {
    for (const tuck of [false, true]) {
      const ride = uphill(grade);
      const from = ride.y;
      let highest = from;
      let back = 0;
      for (let i = 0; i < 20 * 60; i++) {
        ride.step({ ...STILL, tuck }, 1 / 60);
        highest = Math.max(highest, ride.y);
        back = Math.min(back, ride.vx * Math.sin(ride.heading) + ride.vz * Math.cos(ride.heading));
      }
      // All the height comes from the speed they had.
      expect(highest - from).toBeLessThan(RIDE.start ** 2 / (2 * RIDE.gravity) + 1);
      expect(ride.y).toBeLessThan(from);
      expect(back).toBeGreaterThan(-0.5);
      expect(ride.falls).toBe(0);
    }
  });

  it('carries more speed farther up', () => {
    const height = (speed: number) => {
      const ride = uphill(0.3);
      const from = ride.y;
      ride.shove(speed - ride.speed);
      let highest = from;
      for (let i = 0; i < 600; i++) {
        ride.step(STILL, 1 / 60);
        highest = Math.max(highest, ride.y);
      }
      return highest - from;
    };
    expect(height(24)).toBeGreaterThan(height(12) * 2.5);
  });

  it('can not carve its way up', () => {
    const ride = uphill(0.25);
    const from = ride.y;
    let highest = from;
    for (let i = 0; i < 20 * 60; i++) {
      ride.step({ ...STILL, steer: i % 90 < 45 ? 1 : -1 }, 1 / 60);
      highest = Math.max(highest, ride.y);
    }
    expect(highest - from).toBeLessThan(4.5);
  });

  describe('with poles', () => {
    const climber = (grade: number) => new Ride(world(ramp(grade)), { x: 2500, z: 4000 }, { x: 2500, z: 3900 }, { turn: 1, drag: 1, edging: 1, carves: true, relaxed: true, climbs: true });
    const up = (ride: Ride, seconds: number, more = {}) => go(ride, seconds, { tuck: true, climb: true, ...more });

    it.each([0.12, 0.3, 0.5, 0.65])('climbs a hill that rises %s, slowly and steadily', grade => {
      const ride = up(climber(grade), 8);
      const from = ride.y;
      const { count } = ride.climbing!;
      up(ride, 20);
      expect(ride.y - from).toBeGreaterThan(20 * grade);
      expect(ride.speed).toBeLessThan(6);
      expect(ride.climbing!.count - count).toBeGreaterThan(15);
      expect([ride.falls, ride.tucked]).toEqual([0, false]);
    });

    it('is slower the steeper it gets, and far slower than skiing down', () => {
      const pace = (grade: number) => {
        const ride = up(climber(grade), 10);
        const from = ride.z;
        up(ride, 10);
        return (from - ride.z) / 10;
      };
      const speeds = [0.02, 0.06, 0.1, 0.14, 0.2, 0.3, 0.45, 0.6].map(pace);
      for (let i = 1; i < speeds.length; i++) expect(speeds[i]).toBeLessThan(speeds[i - 1]);
      expect(speeds[4]).toBeLessThan(4.5);
    });

    it('goes straight up no wall, but across it', () => {
      const ride = up(climber(0.9), 10);
      const from = ride.y;
      expect(up(ride, 10).y - from).toBeLessThan(0.5);
      ride.from({ x: 2500, z: 4000 }, Math.PI - 1.1, 2);
      const low = ride.y;
      expect(up(ride, 10).y - low).toBeGreaterThan(5);
    });

    it('can stand on the way up for a rest, and climb on or turn around', () => {
      const ride = up(climber(0.3), 8);
      go(ride, 1.5);
      const { y, heading } = ride;
      go(ride, 8);
      expect(Math.abs(ride.y - y)).toBeLessThan(0.3);
      expect(ride.heading).toBeCloseTo(heading, 3);
      expect(ride.climbing).toBeNull();
      expect(up(ride, 5).y).toBeGreaterThan(y + 2);
      go(ride, 1.5, { steer: 1 });
      expect(go(ride, 8).y).toBeLessThan(y - 10);
    });

    it('starts from a stop across the hill, by turning up and pushing', () => {
      const ride = climber(0.3);
      ride.from({ x: 2500, z: 4000 }, Math.PI / 2, 0);
      for (let i = 0; i < 120 && ride.climb < 0.28; i++) ride.step({ ...STILL, steer: -1 }, 1 / 60);
      expect(ride.climb).toBeGreaterThan(0.28);
      const { y } = ride;
      expect(up(ride, 5).y).toBeGreaterThan(y + 2);
    });
  });

  it('jumps and lands again', () => {
    const ride = go(top(world(ramp(0.2))), 5);
    ride.step({ ...STILL, jump: true }, 1 / 60);
    expect(ride.air).toBe(true);
    go(ride, 2);
    expect(ride.air).toBe(false);
    expect(ride.falls).toBe(0);
  });

  describe('carving', () => {
    const fast = (kind: keyof typeof SURFACES = 'groomed') => {
      const ride = go(top(world(ramp(0.3), { surface: () => snow(kind) })), 10);
      return ride;
    };
    const slide = (r: Ride) => Math.abs(Math.atan2(Math.sin(Math.atan2(r.vx, r.vz) - r.heading), Math.cos(Math.atan2(r.vx, r.vz) - r.heading)));

    it('holding a turn lets the edges bite, and keeps the speed', () => {
      const ride = fast();
      const { speed } = ride;
      go(ride, 0.9, { steer: 1 });
      expect(ride.cut).toBeGreaterThan(0.9);
      expect(slide(ride)).toBeLessThan(0.06);
      expect(ride.speed).toBeGreaterThan(speed * 0.95);
      expect(Math.abs(ride.heading)).toBeGreaterThan(0.7);
    });

    it('goes from one side to the other', () => {
      const ride = go(fast(), 0.8, { steer: 1 });
      go(ride, 0.25, { steer: -1 });
      expect(ride.cut).toBeLessThan(0.5);
      go(ride, 0.8, { steer: -1 });
      expect(ride.cut).toBeGreaterThan(0.9);
    });

    it('slides when keys are only tapped, and when braking', () => {
      const ride = fast();
      for (let i = 0; i < 8; i++) {
        go(ride, 0.15, { steer: i % 2 ? 1 : -1 });
        expect(ride.cut).toBeLessThan(0.2);
      }
      const braking = go(fast(), 0.8, { steer: 1 });
      go(braking, 0.4, { steer: 1, brake: true });
      expect(braking.cut).toBeLessThan(0.1);
    });

    /** The usual speed of someone who does the same thing over and over. */
    const pace = (grade: number, seconds: number, input: Partial<Input> = {}) => {
      const ride = go(top(world(ramp(grade))), 8);
      let sum = 0;
      for (let i = 0; i < 20; i++) {
        go(ride, seconds, { steer: i % 2 ? 1 : -1, ...input });
        if (i >= 8) sum += ride.speed / 12;
      }
      expect(ride.falls).toBe(0);
      return sum;
    };
    it('gives speed to whoever links deep turns, but less than a tuck', () => {
      for (const grade of [0.15, 0.3]) {
        const carved = pace(grade, 0.8);
        expect(carved, `${grade}`).toBeGreaterThan(pace(grade, 0.8, { steer: 0 }) * 1.02);
        expect(carved).toBeLessThan(pace(grade, 0.8, { steer: 0, tuck: true }) * 0.95);
      }
    });
    it('throws the skier out of a deep turn, but not out of one that slipped', () => {
      const out = (until: number) => {
        const ride = fast();
        while (ride.strain < until) ride.step({ ...STILL, steer: 1 }, 1 / 120);
        const before = ride.speed;
        go(ride, 0.3);
        return ride.speed - before;
      };
      expect(out(0.5)).toBeGreaterThan(out(0.1) + 0.35);
      expect(out(0.9)).toBeLessThan(out(0.5));
    });

    /** Holds a turn at a steady speed, and says after how many seconds the edges warn and let go. */
    const hold = (speed: number, most = 6) => {
      const ride = fast();
      let warned = Infinity;
      for (let t = 0; t < most; t += 1 / 120) {
        const now = ride.speed;
        [ride.vx, ride.vz] = [(ride.vx / now) * speed, (ride.vz / now) * speed];
        ride.step({ ...STILL, steer: 1 }, 1 / 120);
        if (ride.slip > 0) warned = Math.min(warned, t);
        if (ride.falls) return { warned, fell: t, ride };
      }
      return { warned, fell: Infinity, ride };
    };
    it('ends in a fall when it is overdone, the sooner the faster', () => {
      const [quick, faster] = [hold(28), hold(40)];
      expect(quick.fell).toBeGreaterThan(1.3);
      expect(quick.fell).toBeLessThan(2.6);
      expect(faster.fell).toBeLessThan(quick.fell - 0.3);
      expect(quick.ride.crash.reason).toBe('edge');
      // At an easy pace nobody falls from turning.
      expect(hold(10).fell).toBe(Infinity);
    });
    it('warns early enough to let go', () => {
      for (const speed of [22, 28, 40]) {
        const { warned, fell } = hold(speed);
        expect(fell - warned, `${speed}`).toBeGreaterThan(0.25);
      }
      const ride = go(fast(), 0.1);
      while (ride.slip === 0) ride.step({ ...STILL, steer: 1 }, 1 / 120);
      go(ride, 0.8);
      expect([ride.falls, ride.slip]).toEqual([0, 0]);
      expect(ride.strain).toBeLessThan(0.1);
    });
    it('goes on forever for whoever changes sides in time', () => {
      const ride = fast();
      for (let i = 0; i < 14; i++) go(ride, 0.8, { steer: i % 2 ? 1 : -1 });
      expect(ride.falls).toBe(0);
    });

    describe('without a race', () => {
      const FREE = { turn: 1, drag: 1, edging: 1, relaxed: true };
      const free = (grade: number) => go(new Ride(world(ramp(grade)), { x: 2500, z: 500 }, { x: 2500, z: 600 }, FREE), 8);
      /** Holds a turn at a steady speed. */
      const held = (speed: number, seconds: number) => {
        const ride = free(0.3);
        for (let t = 0; t < seconds; t += 1 / 120) {
          const now = ride.speed;
          [ride.vx, ride.vz] = [(ride.vx / now) * speed, (ride.vz / now) * speed];
          ride.step({ ...STILL, steer: 1 }, 1 / 120);
        }
        return ride;
      };
      it('a whole turn never makes the edges slip, and only very long ones at full speed end in a fall', () => {
        for (const speed of [15, 20, 25, 30]) expect(held(speed, 2.6).slip, `${speed}`).toBe(0);
        expect(held(20, 6).falls).toBe(0);
        expect(held(40, 5).falls).toBe(1);
      });
      it('wide turns can be linked forever, and bring speed without beating a tuck', () => {
        for (const grade of [0.15, 0.3, 0.45]) {
          for (const seconds of [0.8, 1.4, 2]) {
            const mean = (input: (i: number) => Partial<Input>) => {
              const ride = free(grade);
              let sum = 0;
              // From the middle of a turn to the middle of the next.
              go(ride, seconds / 2, input(1));
              for (let i = 0; i < 16; i++) {
                go(ride, seconds, input(i));
                if (i >= 6) sum += ride.speed / 10;
              }
              expect(ride.falls, `${grade} ${seconds}`).toBe(0);
              return sum;
            };
            const [carved, tuck] = [mean(i => ({ steer: i % 2 ? 1 : -1 })), mean(() => ({ tuck: true }))];
            expect(carved, `${grade} ${seconds}`).toBeLessThan(tuck);
          }
        }
      });
    });

    it('needs firm snow, speed, and skis', () => {
      for (const kind of ['worn', 'powder', 'ice'] as const) expect(go(fast(kind), 1, { steer: 1 }).cut, kind).toBeLessThan(0.1);
      expect(go(top(world(made(() => 1000))), 1, { steer: 1, brake: true }).cut).toBe(0);
      const sledge = new Ride(world(ramp(0.3)), { x: 2500, z: 500 }, { x: 2500, z: 600 }, { turn: 1, drag: 1, edging: 1, carves: false });
      go(sledge, 10);
      expect(go(sledge, 1, { steer: 1 }).cut).toBe(0);
    });
  });

  it('stays on the snow over folds in the ground, and only flies off real edges', () => {
    // It gets steeper by this much at z = 1500.
    const over = (more: number) => {
      const terrain = made((_x, z) => 3000 - z * 0.15 - Math.max(0, z - 1500) * more);
      const ride = top(world(terrain));
      let high = 0;
      for (let i = 0; i < 120 * 60; i++) {
        ride.step(STILL, 1 / 120);
        high = Math.max(high, ride.y - terrain.height(ride.x, ride.z));
      }
      return high;
    };
    for (const more of [0.05, 0.1, 0.15, 0.2, 0.25]) expect(over(more), `${more}`).toBeLessThan(0.001);
    expect(over(0.8)).toBeGreaterThan(0.35);
  });

  it('flies further off a park jump', () => {
    const jump = go(top(world(ramp(0.2), { ramp: p => rampAt({ x: 2500, z: 620, dx: 0, dz: 1 }, p) })), 0.1);
    let high = 0;
    for (let i = 0; i < 900; i++) {
      jump.step(STILL, 1 / 60);
      high = Math.max(high, jump.y - (1000 + (5000 - jump.z) * 0.2));
    }
    // Higher than the jump itself, and down again on both feet.
    expect(high).toBeGreaterThan(6.5);
    expect(high).toBeLessThan(14);
    expect(jump.air).toBe(false);
    expect(jump.falls).toBe(0);
  });

  it('falls when it hits a tree, gets up and can go on', () => {
    const tree = { x: 2500, z: 700, r: 1.5 };
    const ride = top(world(ramp(0.25), { obstacle: p => (Math.hypot(p.x - tree.x, p.z - tree.z) < tree.r ? tree : null) }));
    for (let i = 0; i < 1200 && !ride.falls; i++) ride.step(STILL, 1 / 60);
    expect(ride.falls).toBe(1);
    expect(ride.z).toBeLessThan(700);
    // Up again beside the tree, not in it.
    go(ride, 2.2);
    expect(Math.hypot(ride.x - tree.x, ride.z - tree.z)).toBeGreaterThanOrEqual(tree.r);
    go(ride, 10);
    expect(ride.falls).toBe(1);
    expect(ride.z).toBeGreaterThan(720);
  });

  it('knows what it crashed into and how fast, and stands up again', () => {
    const wall = { x: 2500, z: 620, r: 1 };
    const ride = top(world(ramp(0.25), { obstacle: p => (Math.hypot(p.x - wall.x, p.z - wall.z) < wall.r ? wall : null) }));
    for (let i = 0; i < 1800 && !ride.falls; i++) ride.step(STILL, 1 / 60);
    expect(ride.falls).toBe(1);
    expect(ride.crash.reason).toBe('thing');
    expect(ride.crash.speed).toBeGreaterThan(4);
    // The wall is straight down the hill.
    expect(Math.abs(ride.crash.toward!)).toBeLessThan(0.3);
    go(ride, RIDE.fall + 0.1);
    expect(ride.fallen).toBeLessThanOrEqual(0);
  });

  it('falls when it runs into another skier, and says who it was', () => {
    const other = { x: 2500, z: 700, r: 1, person: 42 };
    const ride = top(world(ramp(0.25), { obstacle: p => (Math.hypot(p.x - other.x, p.z - other.z) < other.r ? other : null) }));
    for (let i = 0; i < 1200 && !ride.falls; i++) ride.step(STILL, 1 / 120);
    expect(ride.falls).toBe(1);
    expect(ride.met).toBe(42);
  });

  it('knocks only guests over who are skiing', () => {
    const resort = new Resort(ramp(0.2), { x: 2000, z: 3000 }, 3);
    resort.addLift('chair', { x: 2000, z: 2900 }, { x: 2000, z: 1500 });
    resort.addSlope([{ x: 2000, z: 1500 }, { x: 2000, z: 2900 }]);
    resort.weather.restore({ sky: 'sunny', left: 1e6, snow: 120, luck: 1 });
    for (let i = 0; i < 60 * 120 && !resort.guests.some(g => g.doing === 'skiing'); i++) resort.step();
    const skier = resort.guests.find(g => g.doing === 'skiing' && !g.fallen)!;
    resort.knock(skier.id);
    expect(skier.fallen).toBeGreaterThan(0);
    expect(skier.speed).toBe(0);
    const other = resort.guests.find(g => g.doing !== 'skiing');
    if (other) {
      resort.knock(other.id);
      expect(other.fallen).toBeFalsy();
    }
    resort.knock(-1);
  });

  it('meets the resort as it is: groomed, worn or powder, and reaches the bottom', () => {
    const resort = new Resort(ramp(0.2), { x: 2000, z: 3000 }, 3);
    resort.addLift('chair', { x: 2000, z: 2900 }, { x: 2000, z: 1500 });
    expect(resort.addSlope([{ x: 2000, z: 1500 }, { x: 2000, z: 2900 }]).problem).toBeNull();
    resort.weather.restore({ sky: 'sunny', left: 1e6, snow: 120, luck: 1, fresh: 20 });
    const [slope] = resort.slopes;
    const around = rideWorld(resort, () => null);
    const [on, off] = [around.surface({ x: 2000, z: 2000 }), around.surface({ x: 2200, z: 2000 })];
    expect([on.onSlope, off.onSlope]).toEqual([1, 0]);
    expect(off.soft).toBeGreaterThan(0.8);
    expect(off.friction).toBeGreaterThan(on.friction);
    slope.wear.fill(1);
    expect(around.surface({ x: 2000, z: 2000 }).bumps).toBeGreaterThan(on.bumps + 0.5);
    slope.wear.fill(0);
    const ride = new Ride(around, ...startOf(slope));
    let seconds = 0;
    for (; seconds < 200 && !finished(slope, ride); seconds += 1 / 60) ride.step(STILL, 1 / 60);
    expect(seconds).toBeGreaterThan(40);
    expect(seconds).toBeLessThan(110);
    expect(ride.falls).toBe(0);
  });

  it('never leaves the map or breaks, whatever the player does', () => {
    const terrain = made((x, z) => 1500 + Math.sin(x / 90) * 60 + Math.cos(z / 70) * 60 - z * 0.1);
    const ride = top(world(terrain));
    for (let i = 0; i < 60 * 120; i++) ride.step({ steer: Math.sin(i / 50), tuck: i % 400 > 200, brake: i % 900 > 850, jump: i % 170 === 0 }, 1 / 60);
    for (const v of [ride.x, ride.y, ride.z, ride.speed, ride.heading]) expect(Number.isFinite(v)).toBe(true);
    expect(terrain.inside(ride)).toBe(true);
    expect(ride.speed).toBeLessThan(80);
  });
});

describe('things in the way', () => {
  /** A long wall from west to east with its uphill side at z = 700. */
  const wall = (p: { x: number; z: number }) => (p.z > 700 && p.z < 700.6 ? { ...p, r: 0.3, nx: 0, nz: -1 } : null);

  it('nobody gets through a thin wall, however fast', () => {
    for (const grade of [0.15, 0.5, 0.9]) {
      for (const each of [1 / 30, 1 / 120]) {
        const ride = top(world(ramp(grade), { obstacle: wall }));
        for (let t = 0; t < 40; t += each) {
          const { x, z } = ride;
          ride.step({ ...STILL, tuck: true, steer: Math.sin(t) * 0.3 }, each);
          // Whoever is stuck at it for long is put on open snow, which may be behind it. Nobody skis that far in one step.
          if (Math.hypot(ride.x - x, ride.z - z) > 3.5) {
            expect(t).toBeGreaterThan(RIDE.trapped.seconds);
            break;
          }
          expect(ride.z).toBeLessThanOrEqual(700);
        }
        expect(ride.falls).toBeGreaterThan(0);
      }
    }
  });

  it('a light touch turns the skis along it, without a fall', () => {
    const ride = new Ride(world(made(() => 1000), { obstacle: wall }), { x: 2500, z: 697 }, { x: 2600, z: 712 });
    go(ride, 4);
    expect(ride.falls).toBe(0);
    expect(ride.x).toBeGreaterThan(2525);
    expect(ride.z).toBeLessThanOrEqual(700);
  });

  it('helps out whoever is trapped, onto open snow', () => {
    // A closed ring of walls: there is no way out of it on skis.
    const ring: RideWorld['obstacle'] = p => {
      const away = Math.hypot(p.x - 2500, p.z - 500);
      return away > 5 && away < 6 ? { x: p.x, z: p.z, r: 1, nx: (2500 - p.x) / away, nz: (500 - p.z) / away } : null;
    };
    const ride = go(top(world(ramp(0.3), { obstacle: ring })), 40);
    expect(Math.hypot(ride.x - 2500, ride.z - 500)).toBeGreaterThan(50);
    expect(ride.falls).toBeLessThan(5);
    // One or two falls change nothing.
    const wall: RideWorld['obstacle'] = p => (Math.abs(p.z - 540) < 1 && Math.abs(p.x - 2500) < 3 ? { x: p.x, z: 541, r: 1, nx: 0, nz: -1 } : null);
    const once = top(world(ramp(0.3), { obstacle: wall }));
    while (!once.falls) go(once, 0.1);
    const at = { x: once.x, z: once.z };
    go(once, RIDE.fall);
    expect(Math.hypot(once.x - at.x, once.z - at.z)).toBeLessThan(6);
  });

  it('gets up facing a way that is free, and away from a corner', () => {
    const corner = (p: { x: number; z: number }) => wall(p) ?? (p.x > 2503 && p.x < 2503.6 && p.z > 640 && p.z < 701 ? { ...p, r: 0.3, nx: -1, nz: 0 } : null);
    const ride = top(world(ramp(0.3), { obstacle: corner }));
    go(ride, 45);
    expect(ride.falls).toBeLessThan(4);
    expect(ride.x).toBeLessThan(2450);
  });

  it('the side of a jump and of a rail is a wall, but both can be gone over', () => {
    for (const rail of [false, true]) {
      const flat = world(made(() => 1000), { ramp: p => rampAt({ x: 2500, z: 700, dx: 0, dz: 1, rail }, p) });
      const aside = new Ride(flat, { x: 2540, z: 703 }, { x: 2400, z: 703 });
      for (let i = 0; i < 480 && !aside.falls; i++) aside.step(STILL, 1 / 60);
      expect(aside.falls).toBe(1);
      expect(aside.x).toBeGreaterThan(rail ? 2503.1 : 2508);
      const over = new Ride(flat, { x: rail ? 2502.4 : 2500, z: 660 }, { x: rail ? 2502.4 : 2500, z: 800 });
      let high = 0;
      for (let i = 0; i < 600; i++) {
        over.step(STILL, 1 / 120);
        high = Math.max(high, over.y - 1000);
      }
      expect(over.falls).toBe(0);
      expect(high).toBeGreaterThan(rail ? 0.5 : 5);
      expect(over.z).toBeGreaterThan(720);
    }
  });

  it('a jump on a slope that falls away to one side is evened out at its edge', () => {
    const terrain = made((x, z) => 1000 + (5000 - z) * 0.2 + x * 0.2);
    const path = [0, 100, 200, 300].map(at => ({ x: 2500, z: 1000 + at, at }));
    const [jump] = parkThings(path, terrain);
    const high = (aside: number, z: number) => terrain.height(2500 + aside, z) + rampAt(jump, { x: 2500 + aside, z });
    const edge = jump.z + 6.7;
    expect(high(-7.9, edge)).toBeCloseTo(high(7.9, edge), 0);
    // It starts level with the snow, and its sides reach down to it.
    expect(rampAt(jump, { x: 2493, z: jump.z - 13.5 })).toBeCloseTo(0, 5);
    expect(rampAt(jump, { x: 2491, z: edge })).toBeGreaterThan(3);
    expect(rampAt(jump, { x: 2487, z: edge })).toBe(0);
  });
});
