import { GUEST_KINDS, type GuestKind, likesOf } from '../data/guests';
import { LIFTS } from '../data/lifts';
import { JOIN, type SlopeUse, VILLAGE_JOIN } from '../data/slopes';
import type { LiftPlan } from './lift';
import { along, type PathPoint, type SlopePlan } from './slope';
import { distance, type Point } from './terrain';

export interface Lift extends LiftPlan {
  id: number;
}

export interface Slope extends SlopePlan {
  id: number;
  /** A normal ski slope if missing. */
  use?: SlopeUse;
}

/** Points within walking distance of each other. */
export interface Place {
  points: Point[];
}

export type Edge = { from: number; to: number } & (
  | { kind: 'ride' | 'down'; lift: Lift }
  | { kind: 'ski'; slope: Slope; start: number; end: number }
);

export interface Routes {
  /** Ways on from each place that this guest can take without getting stuck. */
  from: Edge[][];
  /** The quickest way back to the village from each place, by next step. */
  home: (Edge | null)[];
}

export interface Network {
  places: Place[];
  /** The place the village belongs to. */
  village: number;
  /** Every lift and slope part, whoever may use it. */
  edges: Edge[];
  /** With everything open. */
  routes: Record<GuestKind, Routes>;
  /** Why guests are not using a lift or slope, by its id. */
  problems: Map<number, string>;
}

/** Where a path passes closest to a point. */
export function closest(path: PathPoint[], p: Point): { at: number; away: number } {
  let best = { at: 0, away: Infinity };
  const spacing = path.length > 1 ? path[1].at - path[0].at : Infinity;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1];
    const b = path[i];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const f = Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz || 1)));
    const away = Math.hypot(a.x + dx * f - p.x, a.z + dz * f - p.z);
    if (away < best.away) best = { at: a.at + (b.at - a.at) * f, away };
    // Nothing on the next meters can be closer than the best so far, however straight the path came here.
    const spare = Math.hypot(b.x - p.x, b.z - p.z) - best.away;
    if (spare > spacing) i += Math.floor(spare / spacing + 1e-6);
  }
  return best;
}

/** The slope someone standing here is on: anywhere between its two sides. */
export function slopeAt<T extends Slope>(slopes: readonly T[], p: Point): T | null {
  let best: T | null = null;
  let least = 1;
  for (const slope of slopes) {
    const part = closest(slope.path, p).away / (slope.width / 2);
    if (part <= least) [best, least] = [slope, part];
  }
  return best;
}

/** Where two paths cross, as distances along each. */
function crossings(a: PathPoint[], b: PathPoint[]): [number, number][] {
  const found: [number, number][] = [];
  for (let i = 1; i < a.length; i++) {
    for (let k = 1; k < b.length; k++) {
      const [p, q, r, s] = [a[i - 1], a[i], b[k - 1], b[k]];
      const cross = (q.x - p.x) * (s.z - r.z) - (q.z - p.z) * (s.x - r.x);
      if (cross === 0) continue;
      const t = ((r.x - p.x) * (s.z - r.z) - (r.z - p.z) * (s.x - r.x)) / cross;
      const u = ((r.x - p.x) * (q.z - p.z) - (r.z - p.z) * (q.x - p.x)) / cross;
      if (t >= 0 && t < 1 && u >= 0 && u < 1) found.push([p.at + (q.at - p.at) * t, r.at + (s.at - r.at) * u]);
    }
  }
  return found;
}

const edgeSeconds = (edge: Edge): number =>
  edge.kind === 'ski' ? (edge.end - edge.start) / 8 : edge.lift.length / LIFTS[edge.lift.type].speed;

function findRoutes(count: number, village: number, edges: Edge[]): Routes {
  const reached = new Set([village]);
  for (let grew = true; grew; ) {
    grew = false;
    for (const e of edges) {
      if (reached.has(e.from) && !reached.has(e.to)) {
        reached.add(e.to);
        grew = true;
      }
    }
  }
  const seconds = Array<number>(count).fill(Infinity);
  const home = Array<Edge | null>(count).fill(null);
  seconds[village] = 0;
  for (let better = true; better; ) {
    better = false;
    for (const e of edges) {
      const total = seconds[e.to] + edgeSeconds(e);
      if (total < seconds[e.from]) {
        seconds[e.from] = total;
        home[e.from] = e;
        better = true;
      }
    }
  }
  const from = Array.from({ length: count }, (): Edge[] => []);
  for (const e of edges) if (reached.has(e.from) && seconds[e.to] < Infinity) from[e.from].push(e);
  return { from, home };
}

/** The ways each kind of guest can take while some slopes are closed. */
export function routesWithout({ places, village, edges }: Pick<Network, 'places' | 'village' | 'edges'>, closed: ReadonlySet<number>): Record<GuestKind, Routes> {
  return Object.fromEntries(
    GUEST_KINDS.map(kind => {
      const allowed = edges.filter(e => e.kind !== 'ski' || (likesOf(kind, e.slope) !== undefined && !closed.has(e.slope.id)));
      return [kind, findRoutes(places.length, village, allowed)];
    }),
  ) as Record<GuestKind, Routes>;
}

/** `inVillage` tells whether a spot belongs to the village. Without it only the square counts. */
export function buildNetwork(village: Point, lifts: Lift[], slopes: Slope[], inVillage: (p: Point) => boolean = () => false): Network {
  const points: Point[] = [village];
  const parent = [0];
  const add = (p: Point): number => {
    points.push(p);
    parent.push(parent.length);
    return parent.length - 1;
  };
  const root = (i: number): number => (parent[i] === i ? i : (parent[i] = root(parent[i])));
  const join = (a: number, b: number) => {
    parent[Math.max(root(a), root(b))] = Math.min(root(a), root(b));
  };

  const stations = lifts.map(lift => ({ lift, bottom: add(lift.bottom), top: add(lift.top) }));
  const runs = slopes.map(slope => {
    const last = slope.path[slope.path.length - 1];
    return { slope, cuts: [{ at: 0, node: add(slope.path[0]) }, { at: slope.length, node: add(last) }] };
  });

  // Ends that are close together become one place.
  const ends = points.length;
  for (let a = 0; a < ends; a++) {
    for (let b = a + 1; b < ends; b++) {
      if (distance(points[a], points[b]) <= (a === 0 ? VILLAGE_JOIN : JOIN)) join(a, b);
    }
  }
  // Lifts that start in the village and slopes that end there belong to it, wherever that is. But not next to the top of
  // a lift or slope: that would make the top part of the village too.
  const high = [...stations.map(s => s.top), ...runs.map(r => r.cuts[0].node)];
  for (const node of [...stations.map(s => s.bottom), ...runs.map(r => r.cuts[1].node)]) {
    if (inVillage(points[node]) && !high.some(h => distance(points[h], points[node]) <= JOIN)) join(0, node);
  }
  // An end beside the middle of a slope splits that slope in two.
  const cut = (run: (typeof runs)[number], at: number): number => {
    const node = add(along(run.slope.path, at));
    run.cuts.push({ at, node });
    return node;
  };
  for (const run of runs) {
    const own = [run.cuts[0].node, run.cuts[1].node];
    for (let end = 0; end < ends; end++) {
      if (own.includes(end)) continue;
      const { at, away } = closest(run.slope.path, points[end]);
      if (away <= (end === 0 ? VILLAGE_JOIN : JOIN) && at > JOIN && at < run.slope.length - JOIN) join(end, cut(run, at));
    }
  }
  for (let i = 0; i < runs.length; i++) {
    for (let k = i + 1; k < runs.length; k++) {
      for (const [a, b] of crossings(runs[i].slope.path, runs[k].slope.path)) join(cut(runs[i], a), cut(runs[k], b));
    }
  }

  const places: Place[] = [];
  const index = new Map<number, number>();
  const placeOf = points.map((p, i) => {
    const r = root(i);
    if (!index.has(r)) index.set(r, places.push({ points: [] }) - 1);
    const place = index.get(r)!;
    places[place].points.push(p);
    return place;
  });

  const edges: Edge[] = [];
  for (const { lift, bottom, top } of stations) {
    const from = placeOf[bottom];
    const to = placeOf[top];
    if (from === to) continue;
    edges.push({ kind: 'ride', lift, from, to });
    if (LIFTS[lift.type].ridesDown) edges.push({ kind: 'down', lift, from: to, to: from });
  }
  for (const { slope, cuts } of runs) {
    cuts.sort((a, b) => a.at - b.at);
    // Neighboring cuts in the same place would make a loop to nowhere, so they are skipped.
    let start = cuts[0];
    for (const next of cuts.slice(1)) {
      if (placeOf[next.node] !== placeOf[start.node]) {
        edges.push({ kind: 'ski', slope, start: start.at, end: next.at, from: placeOf[start.node], to: placeOf[next.node] });
      }
      start = next;
    }
  }

  const routes = routesWithout({ places, village: placeOf[0], edges }, new Set());

  // Experts can ski everything, so what they can't use is badly connected.
  const all = findRoutes(places.length, placeOf[0], edges);
  const used = new Set(all.from.flat());
  const reachable = new Set([placeOf[0], ...all.from.flat().map(e => e.to)]);
  const problems = new Map<number, string>();
  for (const { lift, bottom, top } of stations) {
    if (edges.some(e => used.has(e) && e.kind !== 'ski' && e.lift === lift)) continue;
    const text =
      placeOf[bottom] === placeOf[top]
        ? 'Both ends are at the same place'
        : !reachable.has(placeOf[bottom])
          ? 'Guests can’t get to the bottom. Start it inside the orange line around the village, or where a slope ends.'
          : 'No way down from the top. Draw a slope from it.';
    problems.set(lift.id, text);
  }
  for (const { slope, cuts } of runs) {
    if (edges.some(e => used.has(e) && e.kind === 'ski' && e.slope === slope)) continue;
    const last = placeOf[cuts[cuts.length - 1].node];
    const text = all.home[last] || last === placeOf[0]
      ? 'Guests can’t get to the top. Start it where a lift ends.'
      : stations.some(s => placeOf[s.bottom] === last)
        ? 'It ends at a lift that guests can’t get to. Start that lift inside the orange line around the village.'
        : 'It leads nowhere. End it at a lift, another slope or the village.';
    problems.set(slope.id, text);
  }
  return { places, village: placeOf[0], edges, routes, problems };
}
