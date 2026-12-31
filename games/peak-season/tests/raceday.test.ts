import { expect, test } from 'vitest';
import { closest } from '../src/sim/network';
import { courseOn } from '../src/sim/race';
import { fansFor, netsFor } from '../src/sim/raceday';
import { Resort } from '../src/sim/resort';
import { along } from '../src/sim/slope';
import { distance } from '../src/sim/terrain';
import { ramp } from './helpers';

/** Two slopes that meet, one of them with a hairpin. */
const resort = new Resort(ramp(0.25), { x: 2000, z: 3900 }, 3);
resort.business.money = 1e8;
resort.addSlope([{ x: 2000, z: 2100 }, { x: 2300, z: 2500 }, { x: 2330, z: 2560 }, { x: 2290, z: 2600 }, { x: 1900, z: 2900 }, { x: 2030, z: 3800 }]);
resort.addSlope([{ x: 1500, z: 2200 }, { x: 1700, z: 2700 }, { x: 1960, z: 3300 }]);
const { slopes } = resort;
const [raced, other] = slopes;
const course = courseOn(raced, 'downhill');
const nets = netsFor(raced, slopes, course);
const posts = nets.flatMap(n => n.posts);

test('nets run along both sides, most of the way and in several rows', () => {
  for (const side of [-1, 1]) {
    const first = nets.filter(n => n.side === side && n.row === 0);
    const long = first.reduce((sum, n) => sum + n.posts.slice(1).reduce((s, p, i) => s + distance(p, n.posts[i]), 0), 0);
    expect(long).toBeGreaterThan((course.finish - course.start) * 0.7);
  }
  expect(new Set(nets.map(n => n.row)).size).toBeGreaterThan(1);
});

test('the whole width of the slope stays free, and no other slope is closed off', () => {
  expect(posts.filter(p => closest(raced.path, p).away < raced.width / 2 + 0.9)).toEqual([]);
  expect(posts.filter(p => closest(other.path, p).away < other.width / 2 + 1.4)).toEqual([]);
});

test('posts of a net stand evenly, also in a hairpin', () => {
  for (const { posts } of nets) {
    expect(posts.length).toBeGreaterThan(2);
    posts.slice(1).forEach((p, i) => {
      expect(distance(p, posts[i])).toBeGreaterThan(1.4);
      expect(distance(p, posts[i])).toBeLessThan(6);
    });
  }
});

test('nets leave room for the towers of a lift', () => {
  const tower = nets[0].posts[10];
  const free = netsFor(raced, slopes, course, [{ ...tower, r: 5 }]);
  expect(free.flatMap(n => n.posts).filter(p => distance(p, tower) < 5)).toEqual([]);
});

test('people stand behind the nets, look at the course, and most are at the finish', () => {
  const fans = fansFor(raced, slopes, course);
  expect(fans.length).toBeGreaterThan(60);
  for (const fan of fans) {
    const near = closest(raced.path, fan);
    expect(near.away).toBeGreaterThan(raced.width / 2 + 5);
    const on = along(raced.path, near.at);
    const [dx, dz] = [on.x - fan.x, on.z - fan.z];
    expect((Math.sin(fan.face) * dx + Math.cos(fan.face) * dz) / Math.hypot(dx, dz)).toBeGreaterThan(0.5);
    for (const post of posts) expect(distance(post, fan)).toBeGreaterThan(0.5);
  }
  const home = fans.filter(f => Math.abs(closest(raced.path, f).at - course.finish) < 70).length;
  expect(home).toBeGreaterThan(fans.length * 0.25);
  // Always the same ones, so nobody jumps when a race begins anew.
  expect(fansFor(raced, slopes, course)).toEqual(fans);
});
