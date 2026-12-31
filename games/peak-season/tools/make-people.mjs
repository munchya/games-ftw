// Turns MakeHuman's free (CC0) body into dressed people for the game.
// node tools/make-people.mjs <folder with MakeHuman's files>, which needs from github.com/makehumancommunity/makehuman, data/:
// 3dobjs/base.obj, rigs/default.mhskel, rigs/default_weights.mhw, and from targets/macrodetails the young african, asian and
// caucasian faces, universal-*-young-(average|max)muscle-averageweight and proportions/*-young-averagemuscle-averageweight-idealproportions.
import { readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

const [dir] = process.argv.slice(2);
const read = f => readFileSync(`${dir}/${f}`, 'utf8');
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const sub = (a, b) => add(a, b, -1);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = a => Math.hypot(a[0], a[1], a[2]);
const unit = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const mix = (a, b, f) => a + (b - a) * f;
const mean = l => l.reduce((s, p) => add(s, p, 1 / l.length), [0, 0, 0]);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smooth = (a, b, v) => { const f = clamp((v - a) / (b - a), 0, 1); return f * f * (3 - 2 * f); };
const turn = (p, at, axis, angle) => {
  const v = sub(p, at), c = Math.cos(angle), s = Math.sin(angle);
  return add(add(add(at, v, c), cross(axis, v), s), axis, dot(axis, v) * (1 - c));
};
const hash = (x, y, z) => { let n = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1440670441); n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 2 ** 32; };
/** Smooth noise from -1 to 1. */
const noise = (x, y, z) => {
  const [i, j, k] = [x, y, z].map(Math.floor), [a, b, c] = [x - i, y - j, z - k].map(v => v * v * (3 - 2 * v));
  let s = 0;
  for (let q = 0; q < 8; q++) s += hash(i + (q & 1), j + ((q >> 1) & 1), k + (q >> 2)) * (q & 1 ? a : 1 - a) * (q & 2 ? b : 1 - b) * (q & 4 ? c : 1 - c);
  return s * 2 - 1;
};
const crease = v => 1 - Math.abs(v) * 2;

const BONES = ['hips', 'spine', 'chest', 'neck', 'head', ...['L', 'R'].flatMap(s => ['arm', 'fore', 'hand', 'thigh', 'shin'].map(b => b + s))];
const B = Object.fromEntries(BONES.map((b, i) => [b, i]));
/** Which of our few bones each of MakeHuman's belongs to; the others follow the one they hang on. */
const own = { root: 'hips', 'pelvis.L': 'hips', 'pelvis.R': 'hips', spine05: 'hips', spine04: 'spine', spine03: 'spine', spine02: 'chest', spine01: 'chest', neck01: 'neck', neck02: 'neck', neck03: 'neck', head: 'head' };
for (const s of ['L', 'R']) Object.assign(own, { [`upperarm01.${s}`]: `arm${s}`, [`lowerarm01.${s}`]: `fore${s}`, [`wrist.${s}`]: `hand${s}`, [`upperleg01.${s}`]: `thigh${s}`, [`lowerleg01.${s}`]: `shin${s}` });
const skel = JSON.parse(read('default.mhskel'));
const theirs = JSON.parse(read('default_weights.mhw')).weights;
const boneOf = b => own[b] ?? boneOf(skel.bones[b].parent);
const BASE = [], FACES = [];
{
  let group = '';
  for (const line of read('base.obj').split('\n')) {
    const t = line.trim().split(/\s+/);
    if (t[0] === 'v') BASE.push(t.slice(1, 4).map(Number));
    else if (t[0] === 'g') group = t[1];
    else if (t[0] === 'f' && group === 'body') FACES.push(t.slice(1).map(x => parseInt(x) - 1));
  }
}
const WEIGHTS = BASE.map(() => new Float64Array(BONES.length));
for (const [b, list] of Object.entries(theirs)) for (const [i, w] of list) WEIGHTS[i][B[boneOf(b)]] += w;
for (const w of WEIGHTS) { const s = w.reduce((a, b) => a + b, 0) || 1; w.forEach((v, i) => (w[i] = v / s)); }

// --- meshes: corners `p`, their weights `w`, a `tag` that tells the paint what they are, and faces `f`
/** Neighbors of every corner, and which edges lie at the rim. */
function net(m) {
  const edges = new Map();
  m.f.forEach((f, n) => f.forEach((a, i) => { const b = f[(i + 1) % f.length], k = a < b ? `${a},${b}` : `${b},${a}`; (edges.get(k) ?? edges.set(k, []).get(k)).push(n); }));
  const around = m.p.map(() => []), rim = m.p.map(() => []);
  for (const [k, l] of edges) { const [a, b] = k.split(',').map(Number); around[a].push(b); around[b].push(a); if (l.length === 1) { rim[a].push(b); rim[b].push(a); } }
  return { edges, around, rim };
}
function relax(m, times, much = 0.5) {
  const { around, rim } = net(m);
  for (let t = 0; t < times; t++) m.p = m.p.map((p, i) => add(p, sub(mean((rim[i].length ? rim[i] : around[i]).map(j => m.p[j])), p), much));
}
function normals(m) {
  const n = m.p.map(() => [0, 0, 0]);
  for (const f of m.f) {
    const c = f.length === 4 ? cross(sub(m.p[f[2]], m.p[f[0]]), sub(m.p[f[3]], m.p[f[1]])) : cross(sub(m.p[f[1]], m.p[f[0]]), sub(m.p[f[2]], m.p[f[0]]));
    for (const i of f) n[i] = add(n[i], c);
  }
  return n.map(unit);
}
function push(m, by) { const n = normals(m); m.p = m.p.map((p, i) => add(p, n[i], by(p, m.w[i], n[i]))); }
const blend = (m, l) => { const w = new Float64Array(BONES.length); for (const i of l) m.w[i].forEach((v, k) => (w[k] += v / l.length)); return w; };
/** Catmull and Clark's way to make a mesh finer and rounder. */
function finer(m) {
  const { edges } = net(m), N = m.p.length;
  const mids = m.f.map(f => mean(f.map(i => m.p[i])));
  const fs = m.p.map(() => []), es = m.p.map(() => []), rs = m.p.map(() => []);
  m.f.forEach((f, n) => f.forEach(i => fs[i].push(mids[n])));
  const at = new Map(), ep = [], ew = [];
  for (const [k, l] of edges) {
    const [a, b] = k.split(',').map(Number), mid = mean([m.p[a], m.p[b]]);
    es[a].push(mid); es[b].push(mid);
    if (l.length === 1) { rs[a].push(mid); rs[b].push(mid); }
    at.set(k, ep.length);
    ep.push(l.length === 2 ? mean([m.p[a], m.p[b], mids[l[0]], mids[l[1]]]) : mid);
    ew.push(blend(m, [a, b]));
  }
  const p = m.p.map((q, i) => { if (rs[i].length) return add(q.map(v => v * 0.5), mean(rs[i]), 0.5); const n = fs[i].length, e = mean(es[i]); return mean(fs[i]).map((v, k) => (v + 2 * e[k] + (n - 3) * q[k]) / n); });
  const e = (x, y) => N + at.get(x < y ? `${x},${y}` : `${y},${x}`);
  const f = m.f.flatMap((g, n) => g.map((a, i) => [a, e(a, g[(i + 1) % g.length]), N + ep.length + n, e(g[(i + g.length - 1) % g.length], a)]));
  const w = [...m.w, ...ew, ...m.f.map(g => blend(m, g))];
  Object.assign(m, { p: [...p, ...ep, ...mids], w, f });
}
/** Makes the rim even: `to` says where each of its points belongs. */
function trim(m, to) {
  const { rim } = net(m);
  for (let t = 0; t < 25; t++) m.p = m.p.map((p, i) => (rim[i].length ? add(p, sub(mean(rim[i].map(j => m.p[j])), p), 0.5) : p));
  m.p = m.p.map((p, i) => (rim[i].length ? to(p, m.w[i]) : p));
}
const only = bone => { const w = new Float64Array(BONES.length); w[B[bone]] = 1; return w; };
/** A sheet given by a function of two numbers from 0 to 1; closed ones meet themselves again. */
function sheet(across, down, at, closed, weight, tag = 0) {
  const wide = closed ? across : across + 1, m = { p: [], w: [], f: [], tag: [] };
  for (let j = 0; j <= down; j++) for (let i = 0; i < wide; i++) { const p = at(i / across, j / down); m.p.push(p); m.w.push(weight(p)); m.tag.push(tag); }
  const id = (i, j) => j * wide + (i % wide);
  for (let j = 0; j < down; j++) for (let i = 0; i < across; i++) m.f.push([id(i, j), id(i, j + 1), id(i + 1, j + 1), id(i + 1, j)]);
  return m;
}
const join = (...all) => all.reduce((s, m) => ({ p: [...s.p, ...m.p], w: [...s.w, ...m.w], tag: [...s.tag, ...(m.tag ?? m.p.map(() => 0))], f: [...s.f, ...m.f.map(f => f.map(i => i + s.p.length))] }), { p: [], w: [], tag: [], f: [] });

/** Garland and Heckbert's way to make a mesh coarser: always the edge that matters least goes. */
function coarser(m, most) {
  const P = m.p.map(p => [...p]), N = m.n, W = m.w, tag = m.tag;
  let tris = m.f.flatMap(f => (f.length === 4 ? [[f[0], f[1], f[2]], [f[0], f[2], f[3]]] : [[...f]]));
  const area = t => len(cross(sub(P[t[1]], P[t[0]]), sub(P[t[2]], P[t[0]])));
  tris = tris.filter(t => area(t) > 1e-12);
  if (tris.length <= most) return { ...m, f: tris };
  const Q = P.map(() => new Float64Array(10)), touch = P.map(() => new Set()), alive = tris.map(() => true);
  const plane = (q, n, p, k) => { const d = -dot(n, p), v = [n[0], n[1], n[2], d]; let c = 0; for (let i = 0; i < 4; i++) for (let j = i; j < 4; j++) q[c++] += v[i] * v[j] * k; };
  const edges = new Map();
  tris.forEach((t, k) => {
    const c = cross(sub(P[t[1]], P[t[0]]), sub(P[t[2]], P[t[0]])), n = unit(c);
    t.forEach((a, i) => { plane(Q[a], n, P[a], len(c)); touch[a].add(k); const b = t[(i + 1) % 3], key = Math.min(a, b) * 1e6 + Math.max(a, b); (edges.get(key) ?? edges.set(key, []).get(key)).push(k); });
  });
  // Rims keep their line.
  for (const [key, l] of edges) if (l.length === 1) {
    const a = Math.floor(key / 1e6), b = key % 1e6, t = tris[l[0]], way = sub(P[b], P[a]), n = unit(cross(way, cross(sub(P[t[1]], P[t[0]]), sub(P[t[2]], P[t[0]]))));
    for (const i of [a, b]) plane(Q[i], n, P[i], dot(way, way) * 12);
  }
  const cost = (q, [x, y, z]) => q[0] * x * x + 2 * q[1] * x * y + 2 * q[2] * x * z + 2 * q[3] * x + q[4] * y * y + 2 * q[5] * y * z + 2 * q[6] * y + q[7] * z * z + 2 * q[8] * z + q[9];
  const stamp = new Int32Array(P.length), heap = [];
  const up = e => { let i = heap.push(e) - 1; while (i) { const o = (i - 1) >> 1; if (heap[o].c <= heap[i].c) break; [heap[o], heap[i]] = [heap[i], heap[o]]; i = o; } };
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { let s = i; for (const k of [2 * i + 1, 2 * i + 2]) if (k < heap.length && heap[k].c < heap[s].c) s = k; if (s === i) break; [heap[s], heap[i]] = [heap[i], heap[s]]; i = s; } } return top; };
  const offer = (a, b) => {
    if (tag[a] !== tag[b]) return;
    const q = Q[a].map((v, i) => v + Q[b][i]);
    let best = null;
    for (const f of [0, 0.5, 1]) { const p = P[a].map((v, i) => mix(v, P[b][i], f)), c = cost(q, p) + len(sub(P[a], P[b])) * 1e-9; if (!best || c < best.c) best = { c, p, f }; }
    up({ ...best, a, b, sa: stamp[a], sb: stamp[b] });
  };
  for (const key of edges.keys()) offer(Math.floor(key / 1e6), key % 1e6);
  let left = tris.length;
  while (left > most && heap.length) {
    const { a, b, p, f, sa, sb } = pop();
    if (sa !== stamp[a] || sb !== stamp[b]) continue;
    // Nothing may turn over.
    const turns = (i, o) => [...touch[i]].some(k => { const t = tris[k]; if (t.includes(o)) return false; const was = cross(sub(P[t[1]], P[t[0]]), sub(P[t[2]], P[t[0]])), q = t.map(v => (v === i ? p : P[v])), now = cross(sub(q[1], q[0]), sub(q[2], q[0])); return dot(unit(was), unit(now)) < 0.25; });
    if (turns(a, b) || turns(b, a)) continue;
    P[a] = p; N[a] = unit(add(N[a].map(v => v * (1 - f)), N[b], f)); W[a] = W[a].map((v, i) => mix(v, W[b][i], f));
    Q[b].forEach((v, i) => (Q[a][i] += v));
    for (const k of touch[b]) { const t = tris[k]; if (t.includes(a)) { alive[k] = false; left--; for (const v of t) if (v !== b) touch[v].delete(k); } else { t[t.indexOf(b)] = a; touch[a].add(k); } }
    touch[b].clear(); stamp[a]++; stamp[b] = -1;
    const near = new Set(); for (const k of touch[a]) for (const v of tris[k]) if (v !== a) near.add(v);
    for (const v of near) offer(a, v);
  }
  const names = new Map(), r = { p: [], n: [], w: [], tag: [], f: [] };
  tris.forEach((t, k) => { if (alive[k]) r.f.push(t.map(i => { if (!names.has(i)) { names.set(i, r.p.length); r.p.push(P[i]); r.n.push(N[i]); r.w.push(W[i]); r.tag.push(tag[i]); } return names.get(i); })); });
  return r;
}

/** Everything one body can wear, in meters, upright, with the middle of the hips at 0. */
function dress(sex) {
  let P = BASE.map(p => [...p]);
  const files = [...['caucasian', 'african', 'asian'].map(f => [`${f}-${sex}-young`, 1 / 3]), [`universal-${sex}-young-averagemuscle-averageweight`, 1], [`${sex}-young-averagemuscle-averageweight-idealproportions`, 0.6]];
  for (const [file, k] of files) for (const line of read(`${file}.target`).split('\n')) if (/^\d/.test(line)) { const [i, ...d] = line.trim().split(/\s+/).map(Number); P[i] = add(P[i], d, k); }
  /** What training adds, for those who race. */
  const TRAINED = BASE.map(() => [0, 0, 0]);
  for (const line of read(`universal-${sex}-young-maxmuscle-averageweight.target`).split('\n')) if (/^\d/.test(line)) { const [i, ...d] = line.trim().split(/\s+/).map(Number); TRAINED[i] = d.map(v => v * (sex === 'male' ? 0.5 : 0.38)); }
  const joint = name => mean(skel.joints[name].map(i => P[i]));
  const head = b => joint(skel.bones[b].head), tail = b => joint(skel.bones[b].tail);
  const hips = mean([head('upperleg01.L'), head('upperleg01.R')]);
  // As large as the game's own skeleton.
  const K = 0.45 / len(sub(head('upperleg01.L'), head('lowerleg01.L')));
  const ours = p => [p[0] * K, (p[1] - hips[1]) * K - 0.075, (p[2] - hips[2]) * K];
  const J = { neck: head('neck01'), head: head('head'), crown: tail('head') };
  for (const s of ['L', 'R']) {
    Object.assign(J, { [`socket${s}`]: head(`upperleg01.${s}`), [`knee${s}`]: head(`lowerleg01.${s}`), [`ankle${s}`]: tail(`lowerleg02.${s}`), [`shoulder${s}`]: head(`upperarm01.${s}`), [`elbow${s}`]: head(`lowerarm01.${s}`), [`wrist${s}`]: head(`wrist.${s}`), [`index${s}`]: head(`finger2-1.${s}`), [`pinky${s}`]: head(`finger5-1.${s}`) });
    // A fist: every finger bends toward the palm.
    const base = head(`finger3-1.${s}`), way = unit(sub(head(`finger3-2.${s}`), base)), tip = sub(tail(`finger3-3.${s}`), base);
    const palm = unit(sub(tip, way.map(v => v * dot(tip, way)))), line = unit(sub(J[`pinky${s}`], J[`index${s}`]));
    const axis = dot(sub(turn(tip, [0, 0, 0], line, 0.5), tip), palm) < 0 ? line.map(v => -v) : line;
    const bend = (finger, from, at, about, angle) => {
      const moved = new Map();
      for (let q = from; q <= 3; q++) for (const [i, w] of theirs[`finger${finger}-${q}.${s}`] ?? []) moved.set(i, (moved.get(i) ?? 0) + w);
      for (const [i, w] of moved) P[i] = turn(P[i], at, about, angle * Math.min(1, w));
    };
    // From the tip back to the knuckle, so every joint is still where it was.
    for (const [f, bends] of [[2, [1.05, 1.35, 0.75]], [3, [1.15, 1.4, 0.8]], [4, [1.2, 1.4, 0.8]], [5, [1.25, 1.35, 0.8]]]) for (const k of [3, 2, 1]) bend(f, k, head(`finger${f}-${k}.${s}`), axis, bends[k - 1]);
    // The thumb closes around the pole and lies over the fingers.
    const t = [2, 3].map(k => head(`finger1-${k}.${s}`));
    let ways = [unit(sub(t[1], t[0])), unit(sub(tail(`finger1-3.${s}`), t[1]))];
    [unit(add(add(way.map(v => v * 0.75), palm, 0.75), line, 0.15)), unit(add(add(way.map(v => v * 0.25), palm, 0.45), line, 0.85))].forEach((goal, n) => {
      const about = unit(cross(ways[n], goal)), angle = Math.acos(clamp(dot(ways[n], goal), -1, 1)) * 0.9;
      bend(1, n + 2, head(`finger1-${n + 2}.${s}`), about, angle);
      ways = ways.map(d => turn(d, [0, 0, 0], about, angle));
    });
    J[`palm${s}`] = add(mean([base, J[`index${s}`], J[`pinky${s}`]]), palm, 0.26);
  }
  P = P.map(ours);
  for (const k in J) J[k] = ours(J[k]);
  // Everyone has thighs as long as in the game, which must not make the rest of them taller than the game thinks.
  const tall = Math.min(1, 0.625 / J.head[1]);
  const fitted = (p, head, hand, s) => (p[1] <= 0 && !hand ? p : [p[0] * mix(1, tall, head), hand ? mix(p[1] * tall, p[1] + (tall - 1) * wrists[s], hand) : p[1] * tall, p[2] * mix(1, tall, head)]);
  const wrists = { L: J.wristL[1], R: J.wristR[1] };
  P = P.map((p, i) => fitted(p, WEIGHTS[i][B.head] + WEIGHTS[i][B.neck], Math.min(1, WEIGHTS[i][B.handL] + WEIGHTS[i][B.handR]), p[0] > 0 ? 'L' : 'R'));
  for (const k in J) J[k] = fitted(J[k], ['neck', 'head', 'crown'].includes(k) ? 1 : 0, /^(wrist|index|pinky|palm)/.test(k) ? 1 : 0, k.endsWith('R') ? 'R' : 'L');
  /** The middle of the skull, and how large it is next to a usual one. */
  const big = (J.crown[1] - J.head[1]) / 0.16;
  const skull = (J.skull = add(J.head, [0, 0.078 * big, -0.008 * big]));
  const broad = J.shoulderL[0] / 0.217;

  const sum = (w, ...l) => l.reduce((s, b) => s + w[B[b]], 0);
  const sideOf = p => (p[0] > 0 ? 'L' : 'R');
  const along = (p, a, b) => { const v = sub(b, a); return dot(sub(p, a), v) / dot(v, v); };
  const slide = (p, a, b, t) => add(p, sub(b, a), t - along(p, a, b));
  const onArm = (_, w) => sum(w, 'armL', 'armR', 'foreL', 'foreR');
  const lower = p => { const s = sideOf(p); return along(p, J[`elbow${s}`], J[`wrist${s}`]); };
  const upper = p => { const s = sideOf(p); return along(p, J[`shoulder${s}`], J[`elbow${s}`]); };
  const give = (m, from, to) => { m.w = m.w.map(v => { const w = v.slice(); for (const s of ['L', 'R']) { w[B[to + s]] += w[B[from + s]]; w[B[from + s]] = 0; } return w; }); };
  /** The trained body: hands and head stay, and so do the wrists where the gloves begin. */
  const STRONG = P.map((p, i) => {
    const w = WEIGHTS[i], arm = sum(w, 'armL', 'armR', 'foreL', 'foreR') > 0.5;
    const much = K * (1 - Math.min(1, sum(w, 'handL', 'handR', 'head'))) * (arm ? smooth(1, 0.6, lower(p)) : 1) * smooth(J.neck[1] + 0.07, J.neck[1], arm ? 0 : p[1]);
    return add(p, TRAINED[i], much);
  });
  const piece = (keep, P_ = P) => { const used = new Map(), m = { p: [], w: [], f: [] }; for (const f of FACES) if (f.every(i => keep(P[i], WEIGHTS[i]))) m.f.push(f.map(i => { if (!used.has(i)) { used.set(i, m.p.length); m.p.push(P_[i]); m.w.push(WEIGHTS[i]); } return used.get(i); })); return m; };

  const HEM = -0.15;
  /** `loose` is how much air there is under it. */
  const top = loose => {
    const m = piece((p, w) => (sum(w, 'armL', 'armR', 'foreL', 'foreR', 'handL', 'handR') > 0.5 ? lower(p) < 0.93 : p[1] > HEM - 0.01 && p[1] < J.neck[1] + 0.085 && sum(w, 'head') < 0.35));
    give(m, 'hand', 'fore');
    relax(m, 12);
    trim(m, (p, w) => { const s = sideOf(p); return onArm(p, w) > 0.5 ? slide(p, J[`elbow${s}`], J[`wrist${s}`], 0.99) : p[1] < 0.1 ? [p[0], HEM, p[2]] : p; });
    push(m, (p, w) => mix(0.027 + 0.02 * smooth(0.12, HEM, p[1]) + 0.006 * smooth(0.1, 0.3, p[1]), 0.03 + 0.004 * smooth(0.3, 1, lower(p)), onArm(p, w)) * loose - 0.008 * smooth(J.neck[1] - 0.01, J.neck[1] + 0.05, p[1]) * (1 - onArm(p, w)));
    // Cloth hangs straight down from the chest instead of following the waist.
    m.p = m.p.map((p, i) => {
      const a = onArm(p, m.w[i]);
      if (a > 0.6 || p[1] > 0.36) return p;
      const z = p[2] - 0.012, d = Math.hypot(p[0], z) || 1, low = smooth(0.1, HEM, p[1]), [wide, deep] = [(0.196 + 0.008 * low) * broad, (0.142 + 0.018 * low) * mix(1, broad, 0.5)];
      const least = 1 / ((Math.abs(p[0] / d) / wide) ** 2.4 + (Math.abs(z / d) / deep) ** 2.4) ** (1 / 2.4), f = Math.max(1, mix(1, least / d, smooth(0.36, 0.2, p[1]) * (1 - a)));
      return [p[0] * f, p[1], 0.012 + z * f];
    });
    relax(m, 3);
    return m;
  };
  const folds = (m, much) => {
    finer(m);
    push(m, (p, w) => {
      const a = onArm(p, w), t = lower(p), u = upper(p), wob = noise(p[0] * 9, p[1] * 9, p[2] * 9) * 1.3, ring = t > 0 ? t * 0.26 : (u - 1) * 0.29;
      const arm = crease(noise(ring * 26 + wob, wob * 0.6, p[0] > 0 ? 3 : 8)) * 0.0095 * (Math.exp(-((ring / 0.075) ** 2)) + 0.55 * smooth(0.55, 0.95, t) + 0.35);
      const torso = crease(noise(p[1] * 21 + wob, p[0] * 4 + 5, p[2] * 4)) * (0.0045 + 0.009 * smooth(0.16, -0.06, p[1]) * smooth(-0.5, -0.1, p[1])) + noise(p[0] * 7, p[1] * 6, p[2] * 7) * 0.011;
      const cuff = a > 0.5 ? -0.012 * smooth(0.9, 0.97, t) : 0;
      return mix(torso, arm, a) * much * smooth(J.neck[1] + 0.09, J.neck[1] - 0.05, a > 0.4 ? 0 : p[1]) + cuff;
    });
    return m;
  };
  const jacket = folds(top(1), 1);
  push(jacket, (p, w) => (onArm(p, w) > 0.5 ? 0 : -0.014 * smooth(HEM + 0.035, HEM, p[1])));
  // A coat is a jacket whose hem goes on down to the knees, and swings with the legs a little.
  const coat = top(0.85);
  {
    const { rim } = net(coat), first = coat.p.findIndex((p, i) => rim[i].length && p[1] < 0);
    const loop = [first];
    for (let next = rim[first][0]; next !== first;) { const last = loop[loop.length - 1]; loop.push(next); next = rim[next].find(i => i !== last); }
    const faceAt = coat.f.find(f => f.includes(loop[0]) && f.includes(loop[1])), forward = faceAt[(faceAt.indexOf(loop[0]) + 1) % faceAt.length] === loop[1];
    let before = loop;
    const RINGS = 7;
    for (let r = 1; r <= RINGS; r++) {
      const t = r / RINGS, ring = loop.map(i => {
        const [x, , z] = coat.p[i], leg = smooth(-0.07, 0.07, x), w = new Float64Array(BONES.length), follow = 0.35 + 0.6 * smooth(0, 0.6, t); w[B.hips] = 1 - follow; w[B.thighL] = follow * leg; w[B.thighR] = follow * (1 - leg);
        coat.w.push(w);
        return coat.p.push([x * (1 + 0.1 * t), HEM - 0.3 * t, z * (1 + 0.14 * t)]) - 1;
      });
      loop.forEach((_, i) => { const n = (i + 1) % loop.length; coat.f.push(forward ? [before[n], before[i], ring[i], ring[n]] : [before[i], before[n], ring[n], ring[i]]); });
      before = ring;
    }
  }
  folds(coat, 0.7);

  // The game's ankle is where the boot ends, so the shin is shorter than a real one, and the cloth goes on over the boot.
  const legs = loose => {
    const m = piece((p, w) => sum(w, 'armL', 'armR', 'foreL', 'foreR', 'handL', 'handR') < 0.1 && p[1] < -0.02 && p[1] > J.ankleL[1] + 0.035);
    relax(m, 10);
    trim(m, p => [p[0], p[1] < -0.5 ? J.ankleL[1] + 0.03 : -0.03, p[2]]);
    push(m, p => { const s = sideOf(p), t = along(p, J[`knee${s}`], J[`ankle${s}`]); return 0.012 + (0.012 * smooth(-0.95, -0.6, t) + 0.01 * smooth(-0.4, 0.4, t)) * loose + 0.024 * smooth(0.45, 0.85, t); });
    relax(m, 2);
    finer(m);
    push(m, p => {
      const s = sideOf(p), t = p[1] - J[`knee${s}`][1], wob = noise(p[0] * 9 + 20, p[1] * 9, p[2] * 9) * 1.3;
      return crease(noise(t * 21 + wob, wob * 0.5, s === 'L' ? 13 : 28)) * 0.0105 * loose * (Math.exp(-((t / 0.09) ** 2)) + 0.9 * smooth(-0.18, -0.32, t) + 0.55 * smooth(0.26, 0.4, t) + 0.3) * smooth(-0.04, -0.14, p[1]);
    });
    return m;
  };
  const trousers = legs(1), winterTrousers = legs(0.6);
  // Nothing sticks out through the coat.
  push(winterTrousers, p => -0.018 * smooth(HEM - 0.33, HEM - 0.27, p[1]));

  /** Stretched cloth spans what lies between the legs instead of following it, and is smooth over the chest. */
  const span = m => {
    const { around, rim } = net(m);
    for (let t = 0; t < 60; t++) m.p = m.p.map((p, i) => {
      if (rim[i].length || onArm(p, m.w[i]) > 0.3) return p;
      const much = Math.max(smooth(0.1, 0.05, Math.abs(p[0])) * smooth(0.12, 0.04, p[1]), 0.6 * smooth(0.13, 0.2, p[1]) * smooth(0.42, 0.36, p[1]) * (p[2] > 0 ? 1 : 0), 0.012);
      return add(p, sub(mean(around[i].map(j => m.p[j])), p), 0.5 * much);
    });
    // And it never goes in between: behind and in front it is as far out as a little to the side.
    m.p = m.p.map((p, i) => {
      const near = smooth(0.075, 0.03, Math.abs(p[0])) * smooth(0.1, 0.04, p[1]);
      if (near <= 0 || rim[i].length) return p;
      const back = p[2] < 0 ? -1 : 1;
      const out = Math.max(...m.p.filter(q => Math.abs(q[1] - p[1]) < 0.018 && Math.abs(q[0]) < 0.1 && q[2] * back > 0).map(q => q[2] * back));
      return [p[0], p[1], mix(p[2], back * Math.max(p[2] * back, out - 0.004), near)];
    });
    relax(m, 2, 0.3);
  };
  // A racing suit, 4 mm off the skin. The legs go under the top.
  const suitTop = piece((p, w) => (sum(w, 'armL', 'armR', 'foreL', 'foreR', 'handL', 'handR') > 0.5 ? lower(p) < 0.93 : p[1] > HEM - 0.01 && p[1] < J.neck[1] + 0.085 && sum(w, 'head') < 0.35), STRONG);
  give(suitTop, 'hand', 'fore');
  relax(suitTop, 1);
  trim(suitTop, (p, w) => { const s = sideOf(p); return onArm(p, w) > 0.5 ? slide(p, J[`elbow${s}`], J[`wrist${s}`], 0.99) : p[1] < 0.1 ? [p[0], HEM, p[2]] : p; });
  span(suitTop);
  push(suitTop, p => 0.006 + 0.0035 * smooth(0.02, -0.06, p[1]));
  finer(suitTop);
  finer(suitTop);
  // A protector for the back under it, in plates, and creases where the cloth is pulled together.
  push(suitTop, (p, w, n) => {
    const a = onArm(p, w), u = upper(p), wob = noise(p[0] * 11, p[1] * 11, p[2] * 11);
    const plate = smooth(-0.25, -0.6, n[2]) * (1 - a) * smooth(0.098, 0.07, Math.abs(p[0]) + 0.05 * smooth(0.3, 0.0, p[1])) * smooth(0.0, 0.03, p[1]) * smooth(0.435, 0.4, p[1]);
    const gaps = Math.exp(-((((p[1] - 0.02) / 0.066) % 1 - 0.5) ** 2) / 0.006);
    const waist = crease(noise(p[1] * 34 + wob, p[0] * 5, p[2] * 5)) * 0.0028 * Math.exp(-(((p[1] - 0.06) / 0.07) ** 2)) * (1 - plate);
    const pit = crease(noise((p[0] > 0 ? p[1] - p[0] : p[1] + p[0]) * 30 + wob, 4, p[2] * 6)) * 0.0032 * smooth(0.11, 0.15, Math.abs(p[0])) * smooth(0.42, 0.34, p[1]) * smooth(0.18, 0.28, p[1]);
    const elbow = crease(noise(u * 9 + wob, 7, p[2] * 9)) * 0.0034 * Math.exp(-(((u - 1) / 0.2) ** 2));
    return (1 - a) * (plate * (0.0095 - 0.0035 * gaps) + waist + pit) + a * elbow;
  });
  const suitLegs = piece((p, w) => sum(w, 'armL', 'armR', 'foreL', 'foreR', 'handL', 'handR') < 0.1 && p[1] < -0.02 && p[1] > J.ankleL[1] + 0.035, STRONG);
  relax(suitLegs, 1);
  trim(suitLegs, p => [p[0], p[1] < -0.5 ? J.ankleL[1] + 0.03 : -0.03, p[2]]);
  span(suitLegs);
  push(suitLegs, p => 0.004 - 0.002 * smooth(HEM - 0.02, HEM + 0.04, p[1]));
  finer(suitLegs);
  finer(suitLegs);
  push(suitLegs, p => {
    const t = p[1] - J[`knee${sideOf(p)}`][1], wob = noise(p[0] * 11 + 9, p[1] * 11, p[2] * 11);
    const behind = smooth(0.02, -0.03, p[2] - J[`knee${sideOf(p)}`][2]);
    return crease(noise(t * 34 + wob, p[0] * 6, 3)) * (0.0036 * behind * Math.exp(-((t / 0.06) ** 2)) + 0.0022 * Math.exp(-(((t + 0.33) / 0.05) ** 2)) + 0.002 * smooth(0.24, 0.36, t));
  });
  // Nothing sticks out through the top.
  suitLegs.p = suitLegs.p.map(([x, y, z]) => { const k = 1 - 0.13 * smooth(HEM - 0.02, HEM + 0.035, y); return [x * k, y, 0.005 + (z - 0.005) * k]; });

  const gloves = piece((p, w) => sum(w, 'handL', 'handR', 'foreL', 'foreR') > 0.6 && lower(p) > 0.8);
  give(gloves, 'fore', 'hand');
  relax(gloves, 1, 0.4);
  trim(gloves, p => { const s = sideOf(p); return slide(p, J[`elbow${s}`], J[`wrist${s}`], 0.84); });
  push(gloves, p => 0.0065 + 0.011 * smooth(1.12, 0.95, lower(p)));
  finer(gloves);
  relax(gloves, 1, 0.5);

  const S = (x, y, z) => add(skull, [x * big, y * big, z * big]);
  const headOnly = () => only('head');
  let face = piece((_, w) => sum(w, 'head', 'neck') > 0.5);
  finer(face);
  // Long hair, tied together under the helmet.
  if (sex === 'female') {
    const spine = t => [0.012 * Math.sin(t * 5), -0.045 - 0.21 * t, -0.112 - 0.035 * Math.sin(t * 2.6)];
    face = join(face, sheet(12, 16, (u, t) => { const [x, y, z] = spine(t), a = u * Math.PI * 2, r = 0.027 * Math.sin(Math.min(1, t * 3 + 0.25) * Math.PI / 2) * (1 - t ** 3 * 0.85); return S(x - Math.sin(a) * r * 1.15, y, z + Math.cos(a) * r * 0.8); }, true, headOnly, 1));
  }
  /** The surface of a helmet: `a` goes around from the front to the left, `e` up from the middle. */
  const shell = (a, e, out = 0, ridge = 0.0035) => {
    const [sin, cos] = [Math.sin(a), Math.cos(a)], r = 1 + (out + ridge * Math.exp(-(((Math.abs(sin) - 0.36) / 0.09) ** 2)) * Math.max(0, Math.sin(e))) / 0.12;
    return S(sin * Math.cos(e) * 0.107 * r, Math.sin(e) * 0.118 * r + 0.012, cos * Math.cos(e) * (cos < 0 ? 0.137 : 0.122) * r);
  };
  const rimAt = a => { const w = Math.abs(Math.atan2(Math.sin(a), Math.cos(a))); return 0.27 - 0.92 * smooth(0.95, 1.35, w) + 0.2 * smooth(1.85, 2.6, w); };
  const helmet = sheet(72, 34, (u, w) => {
    const a = u * Math.PI * 2, roll = Math.max(0, (w - 0.9) / 0.1);
    return shell(a, mix(Math.PI / 2 - 0.002, rimAt(a), Math.min(1, w / 0.9)) - Math.sin(roll * Math.PI) * 0.03, -0.018 * roll);
  }, true, headOnly);
  /** A lens that is round both ways. */
  const lensAt = (x, y, out) => { const a = x * 0.92; return S(Math.sin(a) * (0.099 + out), -0.012 + y * 0.044 * (1 - 0.32 * Math.abs(x) ** 3.2) + Math.exp(-((x / 0.2) ** 2)) * 0.016 * Math.max(0, -y), 0.006 + Math.cos(a) * (0.112 + out) - y * y * 0.006 - y * 0.003); };
  const oval = t => { const [c, s] = [Math.cos(t), Math.sin(t)]; return [Math.sign(c) * Math.abs(c) ** 0.55, Math.sign(s) * Math.abs(s) ** 0.62]; };
  const goggles = join(
    sheet(56, 9, (u, w) => { const [x, y] = oval(-u * Math.PI * 2), wide = 0.9 + 0.17 * Math.sin(w * Math.PI / 2) ** 2; return lensAt(x * wide, y * (wide + 0.04), 0.01 + 0.005 * Math.sin(w * Math.PI) - 0.03 * w ** 3); }, true, headOnly, 0),
    sheet(48, 9, (u, w) => { const [x, y] = oval(-u * Math.PI * 2), r = Math.max(0.01, w); return lensAt(x * r * 0.93, y * r * 0.88, 0.012 - r ** 6 * 0.003); }, true, headOnly, 1),
    sheet(48, 3, (u, w) => { const a = 0.98 + u * (Math.PI * 2 - 1.96), y = 0.001 + (0.5 - w) * 0.036; return shell(a, Math.asin(clamp((y - 0.012) / 0.118, -0.9, 0.9)), 0.0022 + 0.0012 * Math.sin(w * Math.PI)); }, false, headOnly, 2),
  );
  // A knitted hat with a thick brim and a pompom.
  const hat = join(
    sheet(48, 24, (u, w) => {
      const a = u * Math.PI * 2, c = Math.cos(a), low = 0.2 - 0.5 * (0.5 - c * 0.5), e = mix(Math.PI / 2 - 0.002, low, Math.min(1, w / 0.92)), brim = smooth(0.62, 0.66, w);
      return shell(a, e, -0.012 + 0.006 * brim + 0.012 * smooth(0.6, 0, w) - Math.max(0, w - 0.92) * 0.2, 0);
    }, true, headOnly, 0),
    sheet(14, 9, (u, w) => { const a = u * Math.PI * 2, e = Math.PI * (0.5 - clamp(w, 0.01, 0.99)), r = 0.03 * (1 + 0.12 * noise(u * 9, w * 9, 2)); return S(-Math.sin(a) * Math.cos(e) * -r, 0.158 + Math.sin(e) * r, -0.012 + Math.cos(a) * Math.cos(e) * r); }, true, headOnly, 1),
  );
  // The jacket's collar, and a warm tube around the neck that reaches up to the chin.
  const ring = (topAt, bottom, wide, deep, flare, z, bone, tag) => sheet(48, 10, (u, w) => {
    const a = u * Math.PI * 2, f = Math.cos(a) * 0.5 + 0.5, t = Math.max(0, (w - 0.15) / 0.85), lip = Math.max(0, 1 - w / 0.15), r = 1 + flare * t * t - lip * 0.09;
    return add([0, skull[1] - 0.69, skull[2] - 0.045], [Math.sin(a) * wide * r, mix(topAt(f), bottom, t) - lip * lip * 0.012, z - 0.03 * t * f + Math.cos(a) * deep * r]);
  }, true, () => only(bone), tag);
  const collar = join(ring(f => 0.585 - f * 0.012, 0.455, 0.083, 0.088, 0.38, 0.038, 'neck', 0), ring(f => 0.628 - f * 0.02, 0.5, 0.068, 0.076, 0.12, 0.05, 'head', 1));

  for (const m of [jacket, coat, trousers, winterTrousers, gloves, face, suitTop, suitLegs]) m.tag ??= m.p.map(() => 0);
  return { rest: J, garments: { jacket, trousers, gloves, face, helmet, goggles, collar, coat, winterTrousers, hat, suitTop, suitLegs } };
}

/** The most triangles of each garment, from close by to on the map. */
const MOST = {
  jacket: [17000, 1700, 640, 230], trousers: [9500, 1000, 380, 150], gloves: [6000, 760, 200, 70], face: [5500, 680, 210, 60], helmet: [4000, 520, 200, 80], goggles: [2200, 350, 130, 40], collar: [800, 240, 90, 36],
  coat: [9000, 1900, 760, 270], winterTrousers: [5000, 1000, 380, 150], hat: [3500, 520, 200, 80],
  suitTop: [15000, 1450, 540, 200], suitLegs: [10000, 850, 330, 130],
};
const DETAILS = ['you', 'near', 'middle', 'map'];
const chunks = [];
let offset = 0;
const store = array => { const b = Buffer.from(array.buffer, array.byteOffset, array.byteLength), at = offset; chunks.push(b); offset += b.length; if (offset % 4) { const pad = 4 - (offset % 4); chunks.push(Buffer.alloc(pad)); offset += pad; } return at; };
const info = { bones: BONES, bodies: {} };
for (const [name, sex] of [['woman', 'female'], ['man', 'male']]) {
  const { rest, garments } = dress(sex);
  const parts = {};
  for (const [garment, full] of Object.entries(garments)) {
    let m = { ...full, n: normals(full) };
    parts[garment] = {};
    DETAILS.forEach((detail, d) => {
      m = coarser(m, MOST[garment][d]);
      const count = m.p.length, low = [0, 1, 2].map(k => Math.min(...m.p.map(p => p[k]))), size = [0, 1, 2].map(k => Math.max(1e-6, Math.max(...m.p.map(p => p[k])) - low[k]));
      const position = new Uint16Array(count * 3), normal = new Int8Array(count * 4), bones = new Uint8Array(count * 4), weights = new Uint8Array(count * 4);
      for (let i = 0; i < count; i++) {
        for (let k = 0; k < 3; k++) { position[i * 3 + k] = Math.round(((m.p[i][k] - low[k]) / size[k]) * 65535); normal[i * 4 + k] = Math.round(m.n[i][k] * 127); }
        // What it is goes where there is room.
        normal[i * 4 + 3] = m.tag[i];
        const four = [...m.w[i]].map((v, k) => [v, k]).sort((a, b) => b[0] - a[0]).slice(0, 4), all = four.reduce((s, t) => s + t[0], 0) || 1;
        let left = 255;
        four.forEach(([v, k], q) => { bones[i * 4 + q] = k; if (q) left -= weights[i * 4 + q] = Math.floor((v / all) * 255); });
        weights[i * 4] = left;
      }
      const index = new Uint16Array(m.f.flatMap(f => (f.length === 4 ? [f[0], f[1], f[2], f[0], f[2], f[3]] : f)));
      parts[garment][detail] = { count, indices: index.length, low: low.map(v => +v.toFixed(6)), size: size.map(v => +v.toFixed(6)), position: store(position), normal: store(normal), bones: store(bones), weights: store(weights), index: store(index) };
    });
  }
  info.bodies[name] = { rest: Object.fromEntries(Object.entries(rest).map(([k, v]) => [k, v.map(x => +x.toFixed(5))])), parts };
  for (const [d, detail] of DETAILS.entries()) console.log(name, detail, Object.entries(parts).map(([g, p]) => `${g} ${p[detail].indices / 3}`).join(', '));

}
const packed = gzipSync(Buffer.concat(chunks), { level: 9 });
const out = new URL('../src/people/', import.meta.url);
writeFileSync(new URL('people.bin', out), packed);
writeFileSync(new URL('people.json', out), JSON.stringify(info));
console.log((offset / 1e6).toFixed(2), 'MB, packed', (packed.length / 1e6).toFixed(2), 'MB');
