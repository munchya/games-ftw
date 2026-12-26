/*
 * Downloads what lies on each map from OpenStreetMap once, and writes the small files the game ships with.
 * Run from the repository root: node games/peak-season/tools/fetch-map.mjs [folder that keeps the downloads]
 *
 * Output for each place:
 *   <name>-land.bin   512 x 512 kinds of ground (see KINDS), one byte each, row by row from the north-west corner
 *   <name>-map.json   the way to the village, other roads, railways, streams, houses and summits, in whole meters from the same corner
 *
 * Wildlife areas are the game's own idea: the deepest parts of the real forests.
 *
 * The data is © OpenStreetMap contributors, under the Open Database License.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { latAt, lonAt, PLACES, SIDE } from './places.mjs';

/** Later ones win where two overlap. The same order as `Ground` in src/sim/land.ts. */
const KINDS = ['open', 'scrub', 'forest', 'marsh', 'scree', 'glacier', 'rock', 'water', 'wild'];
const kindOf = tags => {
  switch (tags.natural ?? tags.landuse) {
    case 'scrub': case 'heath': return 'scrub';
    case 'wood': case 'forest': return 'forest';
    case 'wetland': return 'marsh';
    case 'scree': case 'shingle': return 'scree';
    case 'glacier': return 'glacier';
    case 'bare_rock': return 'rock';
    case 'water': case 'reservoir': return 'water';
    default: return null;
  }
};

async function download(name, { left, top }) {
  const kept = process.argv[2] && `${process.argv[2]}/${name}.json`;
  if (kept && existsSync(kept)) return JSON.parse(readFileSync(kept, 'utf8'));
  const box = [latAt(top + SIDE), lonAt(left), latAt(top), lonAt(left + SIDE)].map(v => v.toFixed(5)).join();
  const query = `[out:json][timeout:90][bbox:${box}];(
    wr[natural~"^(wood|water|bare_rock|scree|glacier|wetland|scrub|cliff|heath|shingle)$"];wr[landuse~"^(forest|reservoir)$"];
    way[waterway~"^(river|stream)$"];wr[building];
    way[highway~"^(trunk|primary|secondary|tertiary|unclassified|residential)$"];
    way[railway~"^(rail|narrow_gauge)$"];node[natural=peak];);out geom;`;
  const response = await fetch('https://overpass-api.de/api/interpreter', {
    method: 'POST', body: new URLSearchParams({ data: query }), headers: { 'User-Agent': 'map-data-fetch/1.0' },
  });
  if (!response.ok) throw new Error(`${response.status} for ${name}. The service is often busy; try again in a minute.`);
  const text = await response.text();
  if (kept) writeFileSync(kept, text);
  return JSON.parse(text);
}

/** Every closed or open line of an element, in meters. */
const linesOf = (element, at) =>
  (element.members ? element.members.filter(m => m.geometry) : [element]).filter(m => m.geometry).map(m => m.geometry.filter(Boolean).map(at));

/** Leaves out points a line can do without. */
function simpler(line, slack) {
  if (line.length < 3) return line;
  const [a, b] = [line[0], line[line.length - 1]];
  const run = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  let [far, at] = [0, 0];
  for (let i = 1; i < line.length - 1; i++) {
    const [x, z] = line[i];
    const away = a[0] === b[0] && a[1] === b[1] ? Math.hypot(x - a[0], z - a[1]) : Math.abs((b[0] - a[0]) * (a[1] - z) - (a[0] - x) * (b[1] - a[1])) / run;
    if (away > far) [far, at] = [away, i];
  }
  return far <= slack ? [a, b] : [...simpler(line.slice(0, at + 1), slack).slice(0, -1), ...simpler(line.slice(at), slack)];
}

/** The smallest tilted box around a house: middle, width, depth and turn. */
function boxAround(points) {
  let best = null;
  for (let i = 1; i < points.length; i++) {
    const turn = Math.atan2(points[i][1] - points[i - 1][1], points[i][0] - points[i - 1][0]);
    const [c, s] = [Math.cos(turn), Math.sin(turn)];
    const us = points.map(([x, z]) => x * c + z * s);
    const vs = points.map(([x, z]) => z * c - x * s);
    const [u0, u1, v0, v1] = [Math.min(...us), Math.max(...us), Math.min(...vs), Math.max(...vs)];
    const [w, d] = [u1 - u0, v1 - v0];
    if (best && best.w * best.d <= w * d) continue;
    const [u, v] = [(u0 + u1) / 2, (v0 + v1) / 2];
    best = { x: u * c - v * s, z: u * s + v * c, w, d, turn };
  }
  return best;
}

/** The shortest way over real roads from the village to the edge of the map. */
function wayIn(lines, village, size) {
  const [spots, links] = [[], []];
  const index = new Map();
  const nodeAt = p => {
    const key = p.map(Math.round).join();
    if (!index.has(key)) {
      index.set(key, spots.push(p) - 1);
      links.push([]);
    }
    return index.get(key);
  };
  const link = (a, b, extra = 1) => {
    const d = Math.hypot(spots[a][0] - spots[b][0], spots[a][1] - spots[b][1]) * extra;
    links[a].push([b, d]);
    links[b].push([a, d]);
  };
  const ends = [];
  for (const { line, main } of lines) {
    line.forEach((p, i) => i && link(nodeAt(line[i - 1]), nodeAt(p), main ? 1 : 1.4));
    ends.push(nodeAt(line[0]), nodeAt(line[line.length - 1]));
  }
  // Small gaps in the map, such as squares, are bridged.
  for (const a of ends) spots.forEach((p, b) => a !== b && Math.hypot(p[0] - spots[a][0], p[1] - spots[a][1]) < 45 && link(a, b, 3));
  const start = nodeAt(village);
  spots.map((p, i) => [Math.hypot(p[0] - village[0], p[1] - village[1]), i]).filter(([, i]) => i !== start).sort((a, b) => a[0] - b[0]).slice(0, 12).forEach(([, i]) => link(start, i, 2.5));
  const cost = spots.map(() => Infinity);
  const from = spots.map(() => -1);
  cost[start] = 0;
  const open = new Set([start]);
  while (open.size) {
    let i = -1;
    for (const k of open) if (i < 0 || cost[k] < cost[i]) i = k;
    open.delete(i);
    const [x, z] = spots[i];
    if (x <= 0 || z <= 0 || x >= size || z >= size) {
      const path = [];
      for (let k = i; k >= 0; k = from[k]) path.push(spots[k]);
      return path.reverse();
    }
    for (const [next, d] of links[i]) {
      if (cost[i] + d >= cost[next]) continue;
      cost[next] = cost[i] + d;
      from[next] = i;
      open.add(next);
    }
  }
  return null;
}

/** Marks up to three areas deep in the forest, away from the village and from where it stood in older saved resorts. */
function wildlife(land, cell, village, older) {
  const forest = KINDS.indexOf('forest');
  const depth = new Float32Array(land.length);
  for (let i = 0; i < land.length; i++) depth[i] = land[i] === forest ? 1e6 : 0;
  // Two passes give a good enough distance to the edge of the forest.
  const look = (i, dx, dz, step) => {
    const [x, z] = [(i % SIDE) + dx, Math.floor(i / SIDE) + dz];
    if (x >= 0 && z >= 0 && x < SIDE && z < SIDE) depth[i] = Math.min(depth[i], depth[z * SIDE + x] + step);
  };
  for (let i = 0; i < land.length; i++) for (const [dx, dz, d] of [[-1, 0, 1], [0, -1, 1], [-1, -1, 1.4], [1, -1, 1.4]]) look(i, dx, dz, d);
  for (let i = land.length - 1; i >= 0; i--) for (const [dx, dz, d] of [[1, 0, 1], [0, 1, 1], [1, 1, 1.4], [-1, 1, 1.4]]) look(i, dx, dz, d);
  const away = (i, [x, z]) => Math.hypot(((i % SIDE) + 0.5) * cell - x, (Math.floor(i / SIDE) + 0.5) * cell - z);
  /** Not quite round, as real ones follow the ground. */
  const rim = (i, [x, z]) => {
    const a = Math.atan2((Math.floor(i / SIDE) + 0.5) * cell - z, ((i % SIDE) + 0.5) * cell - x);
    return 340 * (1 + 0.16 * Math.sin(a * 2 + x) + 0.12 * Math.sin(a * 3 + z));
  };
  const found = [];
  while (found.length < 3) {
    let best = -1;
    let most = 0;
    for (let i = 0; i < land.length; i++) {
      const [x, z] = [((i % SIDE) + 0.5) * cell, (Math.floor(i / SIDE) + 0.5) * cell];
      const far = away(i, village);
      // Deep in the forest, but close enough to be in the way.
      const d = depth[i] * cell < 90 ? 0 : 30 + Math.min(depth[i], 22) - far / 90;
      const edge = Math.min(x, z, SIDE * cell - x, SIDE * cell - z);
      if (d <= most || (older && away(i, older) < 1500) || far < 1050 || far > 3000 || edge < 420 || found.some(f => away(i, f) < 1150)) continue;
      [best, most] = [i, d];
    }
    if (best < 0) break;
    found.push([((best % SIDE) + 0.5) * cell, (Math.floor(best / SIDE) + 0.5) * cell]);
  }
  for (let i = 0; i < land.length; i++) if (land[i] === forest && depth[i] > 1.5 && found.some(f => away(i, f) < rim(i, f))) land[i] = KINDS.indexOf('wild');
  return found.map(f => f.map(Math.round));
}

for (const [name, place] of Object.entries(PLACES)) {
  const { elements } = await download(name, place);
  const { size } = place;
  const cell = size / SIDE;
  const at = place.at;
  const land = new Uint8Array(SIDE * SIDE);

  const fill = (lines, kind) => {
    for (let row = 0; row < SIDE; row++) {
      const z = (row + 0.5) * cell;
      const hits = [];
      for (const line of lines) {
        for (let i = 1; i < line.length; i++) {
          const [[x1, z1], [x2, z2]] = [line[i - 1], line[i]];
          if (z1 > z !== z2 > z) hits.push(x1 + ((z - z1) / (z2 - z1)) * (x2 - x1));
        }
      }
      hits.sort((a, b) => a - b);
      for (let k = 0; k + 1 < hits.length; k += 2) {
        for (let col = Math.max(0, Math.ceil(hits[k] / cell - 0.5)); col < SIDE && (col + 0.5) * cell < hits[k + 1]; col++) land[row * SIDE + col] = kind;
      }
    }
  };
  const areas = elements.map(e => ({ e, kind: KINDS.indexOf(kindOf(e.tags ?? {})) })).filter(a => a.kind > 0 && a.e.type !== 'node');
  areas.sort((a, b) => a.kind - b.kind);
  for (const { e, kind } of areas) fill(linesOf(e, at), kind);
  for (const e of elements.filter(e => e.tags?.natural === 'cliff')) {
    for (const line of linesOf(e, at)) {
      for (let i = 1; i < line.length; i++) {
        const run = Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]);
        for (let d = 0; d <= run; d += cell / 2) {
          const [x, z] = [0, 1].map(k => line[i - 1][k] + ((line[i][k] - line[i - 1][k]) * d) / (run || 1));
          const [col, row] = [Math.floor(x / cell), Math.floor(z / cell)];
          if (col >= 0 && row >= 0 && col < SIDE && row < SIDE) land[row * SIDE + col] = KINDS.indexOf('rock');
        }
      }
    }
  }

  const wild = wildlife(land, cell, place.village, place.older);

  const inside = ([x, z], margin = 0) => x >= -margin && z >= -margin && x <= size + margin && z <= size + margin;
  /** The parts of a line on the map, as one flat list of numbers each. */
  const drawn = (line, slack) => {
    const parts = [];
    let part = [];
    line.forEach((p, i) => {
      const near = inside(p) || (line[i - 1] && inside(line[i - 1])) || (line[i + 1] && inside(line[i + 1]));
      if (near) part.push(p);
      if ((!near || i === line.length - 1) && part.length > 1) parts.push(part);
      if (!near) part = [];
    });
    return parts.map(p => simpler(p, slack).flat().map(Math.round));
  };
  const lines = (test, slack = 3) => elements.filter(e => e.type === 'way' && test(e.tags ?? {})).flatMap(e => drawn(e.geometry.map(at), slack));
  const under = t => t.tunnel && t.tunnel !== 'no';

  const houses = elements
    .filter(e => e.tags?.building && e.type !== 'node')
    .flatMap(e => {
      const line = linesOf(e, at).sort((a, b) => b.length - a.length)[0];
      if (!line || line.length < 4) return [];
      const { x, z, w, d, turn } = boxAround(line);
      if (!inside([x, z], -12) || w * d < 45 || Math.min(w, d) < 5) return [];
      const floors = Math.min(9, Number.parseInt(e.tags['building:levels'], 10) || 0);
      return [[Math.round(x), Math.round(z), Math.round(w), Math.round(d), Math.round(turn * 100) / 100, floors, e.tags.building === 'church' || e.tags.amenity === 'place_of_worship' ? 1 : 0]];
    });

  const roads = elements.filter(e => e.type === 'way' && /^(trunk|primary|secondary|tertiary|unclassified|residential)$/.test(e.tags?.highway ?? ''));
  const way = wayIn(roads.map(e => ({ line: e.geometry.map(at), main: /^(trunk|primary|secondary|tertiary)$/.test(e.tags.highway) })), place.village, size);
  if (!way) throw new Error(`No road leads out of ${name}`);

  const map = {
    road: simpler(way, 2.5).flat().map(Math.round),
    wild: wild.flat(),
    main: lines(t => /^(trunk|primary|secondary|tertiary)$/.test(t.highway ?? '') && !under(t)),
    small: lines(t => /^(unclassified|residential)$/.test(t.highway ?? '') && !under(t)),
    rails: lines(t => /^(rail|narrow_gauge)$/.test(t.railway ?? '') && !under(t) && !t.service),
    streams: lines(t => t.waterway && !under(t), 5),
    houses: houses.flat(),
    peaks: elements.filter(e => e.type === 'node' && e.tags?.natural === 'peak' && e.tags.name && inside(at(e), -60))
      .map(e => [e.tags['name:sr-Latn'] ?? e.tags['name:en'] ?? e.tags.name, ...at(e).map(Math.round)]),
    lakes: elements.filter(e => kindOf(e.tags ?? {}) === 'water' && e.tags.name).flatMap(e => {
      const { x, z, w, d } = boxAround(linesOf(e, at).sort((a, b) => b.length - a.length)[0]);
      return w * d > 15_000 && inside([x, z]) ? [[e.tags['name:en'] ?? e.tags.name, Math.round(x), Math.round(z)]] : [];
    }),
  };
  writeFileSync(new URL(`../src/data/terrain/${name}-land.bin`, import.meta.url), land);
  writeFileSync(new URL(`../src/data/terrain/${name}-map.json`, import.meta.url), JSON.stringify(map));
  const share = KINDS.map((kind, k) => `${kind} ${((land.reduce((n, v) => n + (v === k), 0) / land.length) * 100).toFixed(1)}%`);
  console.log(name, share.join(', '), `| road ${(way.reduce((sum, p, i) => sum + (i ? Math.hypot(p[0] - way[i - 1][0], p[1] - way[i - 1][1]) : 0), 0) / 1000).toFixed(1)} km, ${wild.length} wildlife areas, ${houses.length} houses, ${map.main.length} + ${map.small.length} roads, ${map.rails.length} railways, ${map.streams.length} streams`, map.peaks.map(p => p[0]).join('/'), map.lakes.map(l => l[0]).join('/'));
}
