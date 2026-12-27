// SOL ROJO v4: Isla Candela and its bridge. Pure generator: world.js calls these at fixed moments while it builds the map.
//   roads({ addNode, link, node })  graph        blocks() city blocks      raster(fill) ground classes (0 lot, 1 road, 2 sidewalk, 3 sand, 4 water, 5 park, 7 pier)
//   build(W, rng, K)  geometry, colliders, doors, places (W = the world, K = world.js internals)       height(x, z) ground height in metres, null = not here
//   seabed(x, z)  height of the bed under the water, null = not here
// How it holds together: tables (coast, roads, lanes, flat places) -> land() makes one lattice of heights -> height(), the raster, the road graph, the
// mesh and every prop read that lattice, so what is seen, what is walked on and what the maps draw are the same thing.
import * as THREE from 'three';
import { CAYO } from './layout.js';
// ---------------------------------------------------------------------------------------------
// The land: tables, then one lattice of heights that the mesh, height() and every collider share
// ---------------------------------------------------------------------------------------------
const TAU = Math.PI * 2, HP = Math.PI / 2, SEA = -0.6;
const X0 = 640, Z0 = 272, GS = 3, NX = 130, NZ = 106, X1 = X0 + NX * GS, Z1 = Z0 + NZ * GS, FX = NX * GS + 1, FZ = NZ * GS + 1; // lattice of 3 m; heights are kept every metre
const BR = CAYO.bridgeZ, L = CAYO.light, BX = 563, BE = 700; // the bridge climbs from BX and lands at BE
export const cl = (v, a, b) => (v < a ? a : v > b ? b : v), mix = (a, b, t) => a + (b - a) * t, sm = (a, b, x) => { const t = cl((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
// value noise in 0..1, the same in every session
export const hsh = (i, j) => { let h = Math.imul(i, 374761393) + Math.imul(j, 668265263) | 0; h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; };
const vn = (x, z) => { const i = Math.floor(x), j = Math.floor(z); let a = x - i, b = z - j; a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b); return mix(mix(hsh(i, j), hsh(i + 1, j), a), mix(hsh(i, j + 1), hsh(i + 1, j + 1), a), b); };
export const fbm = (x, z) => vn(x, z) * 0.55 + vn(x * 2.1 + 7, z * 2.1) * 0.3 + vn(x * 4.3, z * 4.3 + 3) * 0.15;

// coast, clockwise from the bridge: [x, z, how much of a cliff it is (0 beach, 1 wall)]
const COAST = [[684, 488, 0.5], [692, 497, 0.5], [706, 508, 0.5], [722, 519, 0.45], [737, 521, 0.4], [748, 518, 0.3], [775, 518, 0.3], [806, 518, 0.3], [822, 523, 0.1], [838, 531, 0], [862, 538, 0], [890, 541, 0], [918, 539, 0], [940, 531, 0.1], [956, 518, 0.55], [966, 502, 0.65], [965, 489, 0.3],
  [954, 478, 0], [949, 467, 0], [957, 455, 0.25], [972, 446, 0.8], [982, 430, 1], [987, 408, 1], [983, 384, 1], [975, 362, 1], [963, 342, 1], [948, 328, 1], [928, 320, 1], [906, 325, 1], [890, 315, 1], [866, 313, 1], [852, 322, 0.9], [843, 338, 0.35], [829, 345, 0], [815, 343, 0.05], [804, 331, 0.6], [787, 320, 0.9],
  [764, 319, 1], [744, 325, 1], [728, 339, 0.95], [714, 357, 0.9], [704, 377, 0.85], [698, 398, 0.75], [693, 416, 0.5], [688, 429, 0.1], [688, 440, 0], [687, 451, 0.1], [684, 463, 0.5], [683, 476, 0.5]];
// roads between junctions: [x, z, height]. The first and last stretch of each leg run along an axis (traffic reads the crossings that way)
const J = { puerta: [716, 480, 5.4], puerto: [815, 507, 1.5], pinar: [822, 372, 15.4] };
const ROADS = [
  { name: 'Bajada del Puerto', a: 'puerta', b: 'puerto', p: [[716, 494, 4.4], [721, 502, 3.3], [732, 506.4, 2.1], [746, 507, 1.35], [775, 507, 1.2], [801, 507, 1.3]] },
  { name: 'Camino de las Viñas', a: 'puerto', b: 'pinar', p: [[815, 493, 2.3], [813, 479, 3.8], [817, 463, 5.7], [826, 447, 7.7], [829, 430, 9.7], [826, 413, 11.6], [822, 399, 13.1], [822, 386, 14.4]] },
  { name: 'Paseo de la Cala', a: 'puerto', b: null, p: [[829, 507, 1.6], [850, 510.5, 1.8], [880, 514, 2.1], [904, 512.5, 2.7], [921, 508, 3.4], [934, 498, 4.4], [940.5, 484, 5.7], [940, 468, 7.2], [932.5, 455, 8.6], [918, 447, 10], [901, 443.4, 11.6], [887, 438, 13], [881.5, 427, 14.1], [888, 417, 15.1], [902, 413.4, 16.3], [921, 416, 17.9], [938, 418, 19.4], [951, 413, 20.6], [956, 400, 21.7], [950, 387.5, 22.5], [936, 381.5, 22.9], [918, 380, 22.9]] },
  { name: 'Carretera del Acantilado', a: null, b: 'pinar', from: 2, p: [[902, 378, 22.4], [886, 370, 21.3], [868, 365, 19.8], [851, 370, 18.1], [836, 372, 16.7]] },
  { name: 'Subida del Pinar', a: 'pinar', b: 'puerta', p: [[808, 372, 14.4], [790, 370, 13.3], [771, 372, 12.2], [753, 381, 11.1], [739, 395, 10.2], [729.5, 411, 9.4], [722, 429, 8.6], [717.5, 447, 7.6], [716, 466, 6.3]] },
];
// lanes and paths on foot: kind, width, points
const LANES = [
  { k: 'lane', w: 3.6, p: [[723, 441, 8.0], [734, 440, 9.5], [748, 440, 11], [766, 441, 11.4], [783, 442, 11.1], [801, 447, 9.2], [817, 455, 7.0]] },
  { k: 'lane', w: 3.6, p: [[719, 470, 6.1], [733, 469, 5.9], [748, 469, 5.7], [766, 470, 5.4], [783, 471, 5.1], [809, 474, 4.6]] },
  { k: 'stair', w: 3, p: [[748, 502, 1.45], [748, 487, 3.3], [748, 469, 5.7], [748, 456, 8.3], [748, 441, 11], [751, 432, 13], [757, 427, 14.4]] },
  { k: 'stair', w: 3, p: [[783, 502, 1.4], [783, 487, 3], [783, 471, 5.1], [783, 456, 8.1], [783, 442, 11.1], [779, 433, 13], [772, 427, 14.4]] },
  { k: 'path', w: 2.4, p: [[812, 365, 14.2], [811, 357, 11], [817, 350, 5.5], [821, 343, 0.4]] },
  { k: 'path', w: 2.4, p: [[945, 480, 5.8], [951, 477, 3.4], [951, 471, 0.8]] },
  { k: 'path', w: 2.2, p: [[715, 440, 7.6], [702, 440, 4.6], [690, 441, 1.6], [684, 442, 0.3]] },
  { k: 'path', w: 2.6, p: [[912, 380, 22.9], [914, 366, 23], [925, 360, 23]] },
  { k: 'path', w: 2.2, p: [[764, 402, 14], [768, 390, 13.2], [771, 379, 12.3]] },
];
// flat places: rect [x0, x1, z0, z1], height, what covers it (null = the ground itself), skirt; sea: true stands in the water
const SLABS = [
  { id: 'muelle', r: [742, 813, 514, 522], y: 0.7, k: 'quay', skirt: 5, sea: true }, { id: 'dique', r: [736, 742, 516, 552], y: 1.1, k: 'quay', skirt: 7, sea: true }, { id: 'dique2', r: [742, 772, 547, 552], y: 1.1, k: 'quay', skirt: 7, sea: true }, { id: 'dique3', r: [813, 818, 518, 547], y: 1.1, k: 'quay', skirt: 7, sea: true },
  { id: 'pantalan', r: [787, 789, 522, 540], y: 0.35, k: 'wood', skirt: 0.25, sea: true }, { id: 'embarcadero', r: [661, 683, 441, 443], y: 0.3, k: 'wood', skirt: 0.25, sea: true }, { id: 'tarima', r: [848, 868, 521, 531], y: 1.1, k: 'wood', skirt: 1.4, sea: true },
  { id: 'plaza', r: [752, 778, 413, 428], y: 14.5, k: 'tile', skirt: 0.5 }, { id: 'patio', r: [823, 863, 474, 500], y: 1.75, k: 'quay', skirt: 0.4 }, { id: 'explanada', r: [898, 924, 361, 371], y: 23.02, k: 'quay', skirt: 0.4 },
  { id: 'camping', r: [866, 924, 471, 500], y: 3.1, k: null }, { id: 'fabrica', r: [834, 873, 386, 425], y: 14, k: null }, { id: 'cabo', r: [892, 950, 337, 400], y: 23, k: null }, { id: 'iglesia', r: [752, 778, 402, 413], y: 14.5, k: null },
  { id: 'mirador1', r: [855, 869, 341, 352], y: 19.6, k: null }, { id: 'mirador2', r: [700, 712, 419, 431], y: 8.1, k: null }, { id: 'mirador3', r: [964, 976, 398, 410], y: 21.6, k: null },
];
const BASIN = [742, 813, 522, 546];
const CAVE = { x0: 871, x1: 886, z0: 296, z1: 344, a: 317, b: 335 }; // a channel of sea into the north head; rock bridges it from z a to z b, behind lies an open pool
// heights of the country between roads: [x, z, h]
const HILLS = [[764, 455, 8.4], [800, 484, 3.2], [766, 487, 3], [735, 487, 3.6], [735, 455, 8], [770, 348, 14], [742, 352, 11.5], [798, 345, 13], [850, 338, 17.5], [878, 332, 19.5], [908, 334, 22], [950, 348, 22.5], [968, 378, 21.5], [974, 420, 18.5], [962, 440, 13.5], [850, 452, 8.8], [868, 455, 9.2], [905, 482, 3.8], [850, 484, 2], [906, 430, 14.4],
  [900, 396, 19.5], [880, 398, 17], [792, 400, 14.6], [775, 396, 13.6], [795, 425, 13], [700, 446, 5], [700, 476, 4.6], [703, 398, 8.8], [716, 380, 9.6], [880, 482, 3.2], [842, 470, 5], [768, 330, 14.5], [860, 430, 11.8], [845, 516, 1.5], [890, 526, 1.8], [940, 520, 2.6], [950, 500, 4], [702, 500, 3.4]];

export const spline = (P, step, before = null, after = null) => { // centripetal curve through P, sampled every `step` metres
  const out = [], q = (a, b) => Math.sqrt(Math.hypot(b[0] - a[0], b[1] - a[1])) || 1e-3;
  for (let i = 0; i < P.length - 1; i++) {
    const b = P[i], c = P[i + 1], a = P[i - 1] || before || b.map((v, k) => 2 * v - c[k]), d = P[i + 2] || after || c.map((v, k) => 2 * v - b[k]), t1 = q(a, b), t2 = t1 + q(b, c), t3 = t2 + q(c, d), n = Math.max(1, Math.round(Math.hypot(c[0] - b[0], c[1] - b[1]) / step));
    for (let j = 0; j < n; j++) { const t = mix(t1, t2, j / n), l = (u, v, p, r) => u.map((x, k) => (x * (r - t) + v[k] * (t - p)) / (r - p)), A = l(a, b, 0, t1), B = l(b, c, t1, t2), C = l(c, d, t2, t3), D = l(A, B, 0, t2), E = l(B, C, t1, t3); out.push(l(D, E, t1, t2)); }
  }
  out.push(P[P.length - 1].slice()); return out;
};
// height of the road over the bridge: flat, up to a crown, down to the island
const deckY = (x) => (x <= BX ? 0 : x < 652 ? 8 * sm(BX, 652, x) * 0.62 + 8 * (x - BX) / (652 - BX) * 0.38 : mix(8, J.puerta[2], sm(652, J.puerta[0] - 4, x)));

let LAND = null;
function land() {
  if (LAND) return LAND;
  const ways = [];
  for (const r of ROADS) {
    const p = [...(r.a ? [J[r.a]] : []), ...r.p, ...(r.b ? [J[r.b]] : [])]; if (r.from !== undefined) p.unshift(ways[r.from].p[ways[r.from].p.length - 1]);
    ways.push({ k: 'road', name: r.name, p: p.map((q) => q.slice()), hw: 5, sh: 1.1, drop: 0.35, a: r.a, b: r.b });
  }
  ways.push({ k: 'bridge', name: 'Puente de las Sirenas', p: [[699, BR, deckY(699)], [707, BR, deckY(707)], J.puerta], hw: 5.6, sh: 1, drop: 0.35 });
  for (const l of LANES) ways.push({ k: l.k, p: l.p, hw: l.w / 2, sh: 0.5, drop: 0.3 });
  // the arms of a crossing are dead straight for their first 14 m
  const line = (a, b) => { const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 3)); return Array.from({ length: n }, (_, i) => a.map((v, k) => mix(v, b[k], i / n))); };
  for (const w of ways) {
    const arm = w.k === 'road', q = w.p.slice(arm && w.a ? 1 : 0, arm && w.b ? -1 : undefined); w.pts = spline(q, w.k === 'road' || w.k === 'bridge' ? 3 : 1.6, arm && w.a ? w.p[0] : null, arm && w.b ? w.p[w.p.length - 1] : null);
    if (arm && w.a) w.pts.unshift(...line(w.p[0], q[0])); if (arm && w.b) { const e = w.p[w.p.length - 1]; w.pts.push(...line(q[q.length - 1], e).slice(1), e.slice()); }
    let s = 0; w.s = w.pts.map((p, i) => (i ? (s += Math.hypot(p[0] - w.pts[i - 1][0], p[1] - w.pts[i - 1][1])) : 0)); w.len = s; }
  const C = spline([...COAST, COAST[0]], 6), nC = C.length - 1;
  const coast = (x, z) => { // [metres inland, cliff]
    let bd = 1e9, k = 0, ins = false;
    for (let i = 0; i < nC; i++) { const a = C[i], b = C[i + 1], dx = b[0] - a[0], dz = b[1] - a[1], t = cl(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz), 0, 1), d = (a[0] + dx * t - x) ** 2 + (a[1] + dz * t - z) ** 2; if (d < bd) { bd = d; k = mix(a[2], b[2], t); } if (a[1] > z !== b[1] > z && x < a[0] + (z - a[1]) / dz * dx) ins = !ins; }
    return [Math.sqrt(bd) * (ins ? 1 : -1), cl(k, 0, 1)];
  };
  const pin = HILLS.slice(); for (const w of ways) if (w.k === 'road' || w.k === 'lane' || w.k === 'stair') for (let i = 0; i < w.pts.length; i += w.k === 'road' ? 6 : 8) pin.push(w.pts[i]);
  const hill = (x, z) => { let n = 0, d = 0; for (const p of pin) { const w = 1 / ((p[0] - x) ** 2 + (p[1] - z) ** 2 + 40) ** 2; n += w * p[2]; d += w; } return n / d; };
  const natural = (x, z, out) => {
    const [d0, k] = coast(x, z), r = fbm(x * 0.11, z * 0.11) - 0.5, d = d0 + r * (3 + 7 * k), H = hill(x, z) + (fbm(x * 0.05 + 9, z * 0.05) - 0.5) * 2.2 * sm(4, 30, d0);
    const beach = d > 0 ? Math.min(SEA + d * 0.082, mix(H, SEA + d * 0.082, 0.12)) : SEA + Math.max(d * 0.085, -2.6 + (d + 30) * 0.13, -9), wall = d > 0 ? mix(-0.8, H, Math.pow(sm(-2.5, 6.5, d), 0.75)) : mix(-3.4, -0.8, sm(-5, 0, d)) + Math.min(0, d + 5) * 0.16;
    if (out) { out[0] = d0; out[1] = k; } return Math.max(-9, mix(beach, wall, k));
  };
  // nearest point of a way: distance and height there
  const near = (w, x, z, o) => {
    let bd = 1e9; const P = w.pts;
    for (let i = 0; i < P.length - 1; i++) { const a = P[i], b = P[i + 1], dx = b[0] - a[0], dz = b[1] - a[1], t = cl(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1), 0, 1), d = (a[0] + dx * t - x) ** 2 + (a[1] + dz * t - z) ** 2; if (d < bd) { bd = d; o.y = mix(a[2], b[2], t); o.s = mix(w.s[i], w.s[i + 1], t); o.i = i; } }
    o.d = Math.sqrt(bd); return o;
  };
  for (const w of ways) { let a = 1e9, b = -1e9, c = 1e9, d = -1e9; for (const p of w.pts) { a = Math.min(a, p[0]); b = Math.max(b, p[0]); c = Math.min(c, p[1]); d = Math.max(d, p[1]); } w.box = [a, b, c, d]; }
  const box = (w, x, z, m) => x > w.box[0] - m && x < w.box[1] + m && z > w.box[2] - m && z < w.box[3] + m, o = {}, q = [0, 0];
  const V = new Float32Array((NX + 1) * (NZ + 1)), D = new Float32Array(V.length), K = new Float32Array(V.length), top = new Float32Array(V.length);
  for (let j = 0; j <= NZ; j++) for (let i = 0; i <= NX; i++) {
    const x = X0 + i * GS, z = Z0 + j * GS, v = j * (NX + 1) + i; let h = natural(x, z, q); D[v] = q[0]; K[v] = q[1]; top[v] = h;
    for (const s of SLABS) {
      const [a, b, c, d] = s.r, e = Math.hypot(Math.max(a - x, 0, x - b), Math.max(c - z, 0, z - d)); if (e > 26) continue;
      if (s.sea) { if (e < 1.6) h = Math.min(h, s.y - 0.5); continue; }
      const g = 3.4, f = cl(Math.abs(h - s.y) * 1.7, 4, 17); h = mix(h, s.y - (s.k ? 0.14 : 0), 1 - sm(g, g + f, e));
    }
    for (const pass of [0, 1]) { // lanes first, roads have the last word
      let n = 0, dn = 0, m = 0, lo = 0;
      for (const w of ways) { if ((w.k === 'road' || w.k === 'bridge') !== !!pass || !box(w, x, z, 26)) continue; near(w, x, z, o); const core = w.hw + w.sh + (pass ? 3.4 : 2.4), f = cl(Math.abs(h - o.y) * 1.6, 3, 16), k = 1 - sm(core, core + f, o.d); if (k <= 0) continue; n += k * k * o.y; dn += k * k; m = Math.max(m, k); if (o.d < w.hw + w.sh) lo = Math.max(lo, w.drop + 0.12); }
      if (m) h = mix(h, n / dn - 0.06, m) - lo;
    }
    if (x > BASIN[0] && x < BASIN[1] && z > BASIN[2] && z < BASIN[3]) h = Math.min(h, -3.6); // the harbour is dredged
    if (x > CAVE.x0 && x < CAVE.x1 && z > CAVE.z0 && z <= CAVE.z1) { top[v] = h; h = -3.4 - hsh(i, j) * 0.8; }
    V[v] = h;
  }
  // every metre: triangles of the lattice, with the ways and the flat places on top. `cls` = ground class of the raster
  const H = new Float32Array(FX * FZ), cls = new Uint8Array((FX - 1) * (FZ - 1)), at = (x, z) => { const u = cl((x - X0) / GS, 0, NX - 1e-4), w = cl((z - Z0) / GS, 0, NZ - 1e-4), i = u | 0, j = w | 0, a = u - i, b = w - j, p = j * (NX + 1) + i, r = p + NX + 1; return a + b <= 1 ? V[p] + (V[p + 1] - V[p]) * a + (V[r] - V[p]) * b : V[r + 1] + (V[r] - V[r + 1]) * (1 - a) + (V[p + 1] - V[r + 1]) * (1 - b); };
  for (let j = 0; j < FZ; j++) for (let i = 0; i < FX; i++) H[j * FX + i] = at(X0 + i, Z0 + j);
  const walk = (w, m, fn) => { for (let j = Math.max(0, Math.floor(w.box[2] - m - Z0)); j < Math.min(FZ, w.box[3] + m - Z0 + 1); j++) for (let i = Math.max(0, Math.floor(w.box[0] - m - X0)); i < Math.min(FX, w.box[1] + m - X0 + 1); i++) fn(i, j); };
  for (const w of ways) walk(w, w.hw + w.sh, (i, j) => { near(w, X0 + i, Z0 + j, o); if (o.d > w.hw + w.sh) return; const y = o.y - w.drop * Math.max(0, o.d - w.hw) / w.sh, v = j * FX + i; if (y > H[v]) H[v] = y; });
  for (let j = 0; j < FZ - 1; j++) for (let i = 0; i < FX - 1; i++) { const v = j * FX + i, h = (H[v] + H[v + 1] + H[v + FX] + H[v + FX + 1]) / 4, p = Math.round((j + 0.5) / GS) * (NX + 1) + Math.round((i + 0.5) / GS); cls[j * (FX - 1) + i] = h < SEA ? 4 : D[p] < 24 && K[p] < 0.4 && h < 2.2 ? 3 : 5; }
  for (const pass of [0, 1]) for (const w of ways) if ((w.k === 'road' || w.k === 'bridge') === !!pass) walk(w, w.hw + 1, (i, j) => { if (i >= FX - 1 || j >= FZ - 1) return; near(w, X0 + i + 0.5, Z0 + j + 0.5, o); if (o.d <= w.hw + (pass ? 0.4 : 0.2) && (pass || w.k !== 'path')) cls[j * (FX - 1) + i] = pass ? 1 : 7; });
  for (const s of [...SLABS].sort((a, b) => !!a.k - !!b.k)) for (let j = Math.ceil(s.r[2] - Z0); j <= s.r[3] - Z0; j++) for (let i = Math.ceil(s.r[0] - X0); i <= s.r[1] - X0; i++) { if (s.k) H[j * FX + i] = s.y; if (i < s.r[1] - X0 && j < s.r[3] - Z0 && (s.k || s.id !== 'camping')) { const c = j * (FX - 1) + i; if (cls[c] !== 1 || s.sea) cls[c] = s.k ? 7 : 0; } }
  LAND = { ways, V, D, K, H, cls, top, at, near, coast, hill, box, o: {} };
  return LAND;
}
// ground height of the island (m); under the sea the surface of the water; null = not here
export function height(x, z) {
  if (x < BE && Math.abs(z - BR) <= 7.2) return deckY(x);
  const u = x - X0, w = z - Z0; if (!(u >= 0 && w >= 0 && u < FX - 1 && w < FZ - 1)) return null;
  const H = land().H, i = u | 0, j = w | 0, a = u - i, b = w - j, v = j * FX + i, h = (H[v] * (1 - a) + H[v + 1] * a) * (1 - b) + (H[v + FX] * (1 - a) + H[v + FX + 1] * a) * b;
  return h < SEA || LAND.cls[j * (FX - 1) + i] === 4 ? SEA : h;
}
/** Depth of the sea bed (negative, metres) for the water shader; null outside. */
export function seabed(x, z) { const u = x - X0, w = z - Z0; return u >= 0 && w >= 0 && u <= FX - 1 && w <= FZ - 1 ? land().at(x, z) : null; }

export function roads({ addNode, link, node }) {
  const N = {}, nd = (x, z, w = 1) => addNode(x, z, w, w), L2 = (a, b, name, width = 10) => { const ax = Math.abs(b.x - a.x) >= Math.abs(b.z - a.z) ? 'x' : 'z'; link({ a, b, axis: ax, width, name, line: ax === 'z' ? (a.x + b.x) / 2 : (a.z + b.z) / 2, isla: true }); };
  for (const k in J) N[k] = nd(J[k][0], J[k][1], 10);
  const g = nd(470, BR, 1), m = nd(575, BR, 1), e = nd(692, BR, 1), br = 'Puente de las Sirenas'; L2(node(385, BR), g, br, 12); L2(g, m, br, 12); L2(m, e, br, 12); L2(e, N.puerta, br, 12);
  let last = null;
  for (const w of land().ways) if (w.k === 'road') last = wayLinks(w, N, last, nd, L2);
}
export function wayLinks(w, N, last, nd, L2, step = 22, bend = 0.4, arm = 14) {
  const r2 = (v) => Math.round(v * 2) / 2;
  {
    const P = w.pts, s = w.s, n = P.length, ix = (d) => { let i = 0; while (i < n - 1 && s[i] < d - 0.01) i++; return i; }, from = w.a ? arm : 0, to = w.len - (w.b ? arm : 0), F = new Map();
    // where the road turns past an axis two nodes share a coordinate: the lanes of the traffic depend on the signs of dx and dz
    for (const c of [0, 1]) for (let i = 1, run = 0; i < n; i++) { const d = P[i][c] - P[i - 1][c]; if (Math.abs(d) < 0.02) continue; if (run && Math.sign(d) !== Math.sign(run) && s[i - 1] > from + 4 && s[i - 1] < to - 4) { const p = ix(s[i - 1] - 3.6), q = ix(s[i - 1] + 3.6), v = r2((P[p][c] + P[q][c]) / 2); for (const k of [p, q]) { const e = F.get(k) || [null, null]; e[c] = v; F.set(k, e); } } run = d; }
    const stops = [...F.keys()]; if (w.a) stops.push(ix(arm)); if (w.b) stops.push(ix(w.len - arm)); stops.push(n - 1); stops.sort((a, b) => a - b);
    const all = []; let prev = 0;
    for (const k of stops) {
      for (let i = prev + 1, hd = null; i < k; i++) { const h = Math.atan2(P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1]); hd ??= h; const t = Math.abs(Math.atan2(Math.sin(h - hd), Math.cos(h - hd))); if ((s[i] - s[prev] > step || t > bend && s[i] - s[prev] > 7) && s[k] - s[i] > 7) { all.push(i); prev = i; hd = h; } }
      if (k < n - 1 && k !== all[all.length - 1]) all.push(k); prev = k;
    }
    let a = w.a ? N[w.a] : last || nd(P[0][0], P[0][1]);
    for (const i of all) { const f = F.get(i) || [null, null], x = f[0] ?? r2(P[i][0]), z = f[1] ?? r2(P[i][1]); if (Math.hypot(x - a.x, z - a.z) < 3) continue; const b = nd(x, z); L2(a, b, w.name); a = b; }
    const z = w.b ? N[w.b] : nd(r2(P[n - 1][0]), r2(P[n - 1][1])); L2(a, z, w.name); last = z;
  }
  return last;
}
/** Lines of the roads and lanes of the island: { k, name, pts: [x, z, height], s: metres along, len, hw, sh, a, b }. */
export const ways = () => land().ways;
export const blocks = () => []; // everything on the island is built below
// rows of equal cells, painted with the world's own filler (class 5 = green of the maps)
export function raster(fill) {
  const c = land().cls, n = FX - 1;
  for (let j = 0; j < FZ - 1; j++) for (let i = 0, k = 0; i < n; i = k) { const v = c[j * n + i]; k = i + 1; while (k < n && c[j * n + k] === v) k++; if (v !== 4 || X0 + i > 690) fill(X0 + i, Z0 + j, X0 + k, Z0 + j + 1, v); }
  fill(471, BR - 7, 706, BR + 7, 7); fill(471, BR - 6, 706, BR + 6, 1);
}
// ---------------------------------------------------------------------------------------------
// Drawing: one accumulator, two materials (land and stone) that take the light of the world
// ---------------------------------------------------------------------------------------------
// what a surface is made of; the stone shader paints each kind from (u, v) in metres
const PLAIN = 0, LIME = 1, TILE = 2, MASON = 3, PLANK = 4, GLASS = 5, GLOW = 6, BRICK = 7, ROCK = 8, ROAD = 9, PAVE = 10, SHEET = 11, SIGN = 12, CHECK = 14, PALMA = 15, GRAVEL = 16;
export class Geo {
  constructor() { this.p = []; this.n = []; this.c = []; this.k = []; this.i = []; this.col('#ffffff', PLAIN).at(0, 0, 0, 0); }
  col(hex, kind = this.kd, w = 0) { _c.set(hex); this.r = _c.r * 255; this.g = _c.g * 255; this.b = _c.b * 255; this.kd = kind; this.w = w; return this; }
  at(x, y, z, rot = 0) { this.x = x; this.y = y; this.z = z; this.co = Math.cos(rot); this.si = Math.sin(rot); this.rot = rot; return this; }
  // local axes: x to the right of who looks at the front, z out of the front
  v(x, y, z, nx, ny, nz, u, w) { const c = this.co, s = this.si; this.p.push(this.x + x * c + z * s, this.y + y, this.z - x * s + z * c); this.n.push(nx * c + nz * s, ny, -nx * s + nz * c); this.c.push(this.r, this.g, this.b); this.k.push(this.kd, u, w, this.w); return this.p.length / 3 - 1; }
  tri(a, b, c) { this.i.push(a, b, c); return this; }
  quad(a, b, c, d, u0 = 0, v0 = 0, u1 = null, v1 = null) {
    const e = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], f = [d[0] - a[0], d[1] - a[1], d[2] - a[2]], n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]], l = Math.hypot(...n) || 1; u1 ??= u0 + Math.hypot(...e); v1 ??= v0 + Math.hypot(...f);
    const i = this.v(...a, n[0] / l, n[1] / l, n[2] / l, u0, v0); this.v(...b, n[0] / l, n[1] / l, n[2] / l, u1, v0); this.v(...c, n[0] / l, n[1] / l, n[2] / l, u1, v1); this.v(...d, n[0] / l, n[1] / l, n[2] / l, u0, v1); this.tri(i, i + 1, i + 2); this.tri(i, i + 2, i + 3); return this;
  }
  face(a, b, c, u = 0, v = 0) { const e = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], f = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]], l = Math.hypot(...n) || 1, q = Math.hypot(...e), i = this.v(...a, n[0] / l, n[1] / l, n[2] / l, u, v); this.v(...b, n[0] / l, n[1] / l, n[2] / l, u + q, v); this.v(...c, n[0] / l, n[1] / l, n[2] / l, u + q / 2, v + Math.hypot(...f)); this.tri(i, i + 1, i + 2); return this; }
  // box; `skip` = sides left out: f front, b back, r right, l left, t top, d bottom (the bottom is only drawn on request: D)
  box(x0, y0, z0, x1, y1, z1, skip = '') {
    if (!skip.includes('f')) this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], x0, y0); if (!skip.includes('b')) this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], x0, y0);
    if (!skip.includes('r')) this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], z0, y0); if (!skip.includes('l')) this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], z0, y0);
    if (!skip.includes('t')) this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], x0, z0); if (skip.includes('D')) this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], x0, z0); return this;
  }
  // tapering cylinder with an axis along y (or a cone); cap: 1 = lid
  cyl(x, y0, z, r0, r1, h, seg = 8, cap = 0, turn = 0) {
    const i0 = this.p.length / 3, s = (r0 - r1) / h, q = Math.hypot(1, s); for (let k = 0; k <= seg; k++) { const a = turn + k / seg * TAU, c = Math.cos(a), d = Math.sin(a), u = k / seg * TAU * (r0 + r1) / 2; this.v(x + c * r0, y0, z + d * r0, c / q, s / q, d / q, u, 0); this.v(x + c * r1, y0 + h, z + d * r1, c / q, s / q, d / q, u, h); }
    for (let k = 0; k < seg; k++) { const a = i0 + k * 2; this.tri(a, a + 1, a + 2); if (r1 > 0.001) this.tri(a + 2, a + 1, a + 3); } if (cap) this.disc(x, y0 + h, z, r1, seg, turn); return this;
  }
  disc(x, y, z, r, seg = 8, turn = 0) { const i = this.v(x, y, z, 0, 1, 0, 0, 0); for (let k = 0; k <= seg; k++) { const a = turn + k / seg * TAU; this.v(x + Math.cos(a) * r, y, z + Math.sin(a) * r, 0, 1, 0, Math.cos(a) * r, Math.sin(a) * r); } for (let k = 0; k < seg; k++) this.tri(i, i + k + 2, i + k + 1); return this; }
  ball(x, y, z, r, sy = 1, seg = 10, rings = 5, from = 0) { // from: 0 = whole, 0.5 = upper half
    const i0 = this.p.length / 3; for (let j = 0; j <= rings; j++) for (let k = 0; k <= seg; k++) { const a = k / seg * TAU, b = mix(HP - Math.PI * (1 - from), HP, j / rings), c = Math.cos(b), n = Math.sin(b); this.v(x + Math.cos(a) * c * r, y + n * r * sy, z + Math.sin(a) * c * r, Math.cos(a) * c, n, Math.sin(a) * c, k / seg * TAU * r, b * r); }
    for (let j = 0; j < rings; j++) for (let k = 0; k < seg; k++) { const a = i0 + j * (seg + 1) + k, b = a + seg + 1; this.tri(a, b, a + 1); this.tri(a + 1, b, b + 1); } return this;
  }
  rod(a, b, r = 0.03, seg = 4) { // a stick between two points
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d) || 1, u = Math.abs(d[1]) < l * 0.9 ? [0, 1, 0] : [1, 0, 0], p = [d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]], m = Math.hypot(...p), P = p.map((v) => v / m), Q = [(d[1] * P[2] - d[2] * P[1]) / l, (d[2] * P[0] - d[0] * P[2]) / l, (d[0] * P[1] - d[1] * P[0]) / l], i0 = this.p.length / 3;
    for (let k = 0; k <= seg; k++) { const t = k / seg * TAU, c = Math.cos(t), s = Math.sin(t), n = [P[0] * c + Q[0] * s, P[1] * c + Q[1] * s, P[2] * c + Q[2] * s]; this.v(a[0] + n[0] * r, a[1] + n[1] * r, a[2] + n[2] * r, ...n, k * r, 0); this.v(b[0] + n[0] * r, b[1] + n[1] * r, b[2] + n[2] * r, ...n, k * r, l); }
    for (let k = 0; k < seg; k++) { const j = i0 + k * 2; this.tri(j, j + 2, j + 1); this.tri(j + 1, j + 2, j + 3); } return this;
  }
  // gable roof over a box, ridge along x, with its two end walls
  gable(x0, z0, x1, z1, y, h, over = 0.35, tile = '#c9744a', wall = null) {
    const m = (z0 + z1) / 2, e = over * h / ((z1 - z0) / 2), k = this.kd, a = 0.14; this.col(tile, TILE);
    this.quad([x0 - over, y - e, z1 + over], [x1 + over, y - e, z1 + over], [x1 + over, y + h, m], [x0 - over, y + h, m]); this.quad([x1 + over, y - e, z0 - over], [x0 - over, y - e, z0 - over], [x0 - over, y + h, m], [x1 + over, y + h, m]);
    this.col('#b8623c', PLAIN).box(x0 - over, y + h - 0.06, m - 0.14, x1 + over, y + h + 0.1, m + 0.14); this.col('#f1e8d8', PLAIN).quad([x0 - over, y - e - a, z1 + over], [x1 + over, y - e - a, z1 + over], [x1 + over, y - e, z1 + over], [x0 - over, y - e, z1 + over]); this.quad([x1 + over, y - e - a, z0 - over], [x0 - over, y - e - a, z0 - over], [x0 - over, y - e, z0 - over], [x1 + over, y - e, z0 - over]);
    this.col(wall || '#f7f2e8', wall ? k : LIME); this.face([x1, y - 0.02, z1], [x1, y - 0.02, z0], [x1, y + h - 0.02, m]); this.face([x0, y - 0.02, z0], [x0, y - 0.02, z1], [x0, y + h - 0.02, m]); return this;
  }
  build() {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(this.c), 3, true)); g.setAttribute('aK', new THREE.Float32BufferAttribute(this.k, 4)); g.setIndex(this.i); g.computeBoundingSphere(); g.computeBoundingBox(); return g;
  }
}
const _c = new THREE.Color();

// ---- names painted on boards: one small atlas ----
const BOARDS = [['faro', 'FARO DE LA CANDELA', '#f7f3ea', '#1f4e6b'], ['bar', 'CHIRINGUITO LA MAREA', '#ffb23f', '#7a2718'], ['camping', 'CAMPING LOS PINOS', '#2f6b4a', '#fff3d6'], ['taller', 'TALLER DE LA ISLA', '#c8402a', '#fff3d6'], ['fabrica', 'MOTORES LA CANDELA · 1931', '#8a4a32', '#f1dcb8'], ['subida', 'SUBIDA AL FARO', '#d8322a', '#ffffff'], ['meta', 'META', '#17181c', '#ffffff'], ['lonja', 'LONJA DEL PUERTO', '#1f5f8a', '#fff3d6'], ['tasca', 'TASCA LA SAL', '#1f6f73', '#ffe9b8'], ['tienda', 'ULTRAMARINOS PALOMA', '#e9b44c', '#5a2414'], ['horno', 'HORNO DE LEÑA', '#8a3b1f', '#ffe9c8'], ['isla', 'BIENVENIDOS A ISLA CANDELA', '#1b7f8c', '#fff8e4'], ['pueblo', 'PUEBLO BLANCO ↑   PUERTO →', '#1f4fa0', '#ffffff'], ['mirador', 'MIRADOR', '#7a5a38', '#fff3d6'], ['gasoil', 'GASÓLEO', '#f2c230', '#1c1c1c'], ['recep', 'RECEPCIÓN', '#2f6b4a', '#fff3d6'], ['aseos', 'ASEOS Y DUCHAS', '#2a6f97', '#ffffff'], ['cartas', 'PESCADO DEL DÍA', '#23303a', '#ffe9b8'], ...Array.from({ length: 10 }, (_, i) => ['n' + (i + 1), String(i + 1), '#f4ecd8', '#2f6b4a'])];
const boardUV = (id) => { const i = BOARDS.findIndex((b) => b[0] === id), s = i >= 18, k = s ? i - 18 : i, x = s ? (k % 10) * 0.1 : (k % 2) * 0.5, y = s ? 0.9 : Math.floor(k / 2) * 0.1; return [x + 0.003, 1 - y - 0.097, x + (s ? 0.097 : 0.497), 1 - y - 0.003]; };
function boardTexture() {
  const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = 1024; c.height = 1024;
  BOARDS.forEach(([id, text, bg, fg]) => { const [u0, , u1, v1] = boardUV(id), x = u0 * 1024 - 3, y = (1 - v1) * 1024 - 3, w = (u1 - u0) * 1024 + 6, h = 102; g.fillStyle = bg; g.fillRect(x, y, w, h); if (id === 'meta' || id === 'subida') { g.fillStyle = '#fff'; for (let i = 0; i < 24; i++) for (let j = 0; j < 2; j++) if ((i + j) % 2) g.fillRect(x + i * w / 24, y + (j ? h - 10 : 0), w / 24, 10); } else { g.strokeStyle = fg; g.globalAlpha = 0.7; g.lineWidth = 3; g.strokeRect(x + 7, y + 7, w - 14, h - 14); g.globalAlpha = 1; }
    let px = 62; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = fg; do g.font = `700 ${px}px "Barlow Condensed","Arial Narrow",sans-serif`; while (g.measureText(text).width > w - 40 && (px -= 2) > 14); g.fillText(text, x + w / 2, y + h / 2 + 3); });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

const NOISE = `
float iH(vec2 p) { p = fract(p * vec2(0.1031, 0.1137)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 7.31 + p.y); }
float iN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(iH(i), iH(i + vec2(1, 0)), f.x), mix(iH(i + vec2(0, 1)), iH(i + vec2(1, 1)), f.x), f.y); }`;
const ROCKS = (low) => `
vec3 iRock(vec3 P, vec3 N, float d) {
  vec2 q = vec2(P.x + P.z * 0.6, P.z - P.x * 0.6); float w = iN(q * 0.06) * 2.4 + iN(vec2(q.x * 0.4, P.y * 0.5)) * 0.7, s = P.y * 0.5 + w, b = fract(s), n = iN(vec2(q.x * 0.9 + P.y * 0.3, P.y * 2.1 + q.y * 0.4)), far = smoothstep(90.0, 320.0, d);
  vec3 c = mix(vec3(0.60, 0.42, 0.26), vec3(0.78, 0.64, 0.45), iN(vec2(floor(s) * 7.3, 2.0))); c = mix(c, vec3(0.80, 0.74, 0.63), smoothstep(0.45, 0.85, n) * 0.55);
  c *= mix(0.74 + 0.36 * smoothstep(0.0, 0.25, b) - 0.14 * smoothstep(0.75, 1.0, b), 0.94, far * 0.65); float cr = iN(vec2((q.x + q.y * 0.5) * 0.42 + iN(q * 0.3) * 0.8, P.y * 0.07)); c *= mix(0.66, 1.06, smoothstep(0.18, 0.5, cr)); c = mix(c, vec3(0.42, 0.40, 0.24), smoothstep(0.6, 0.85, iN(q * 0.21 + P.y * 0.15)) * smoothstep(0.05, 0.4, N.y) * 0.7);
  ${low ? '' : 'c *= 1.0 + clamp((cr - iN(vec2((q.x + q.y * 0.5 + 0.5) * 0.42 + iN(q * 0.3) * 0.8, (P.y + 0.6) * 0.07))) * 1.7, -0.28, 0.24) * (1.0 - 0.6 * far); float k = 1.0 - smoothstep(25.0, 110.0, d), m = iN(vec2(q.x * 3.1, P.y * 4.3 + q.y)) * 0.6 + iN(vec2(q.x * 9.0, P.y * 11.0 + q.y * 3.0)) * 0.4; c *= mix(1.0, 0.62 + 0.76 * m, k);'}
  c = mix(c, vec3(0.30, 0.27, 0.20), smoothstep(1.1, -0.2, P.y + n * 0.7) * 0.8); return c * mix(1.0, 0.94, N.y);
}`;
// both materials start from the one of the big props, so shadows, lamps and far shadows are the same as everywhere; lamps count height from the ground
export function material(W, U, key, low, attr, vary, paint, glow = '', ground = null) {
  const base = W.mats[5], m = new THREE.MeshLambertMaterial({ vertexColors: attr === 'aK' });
  m.onBeforeCompile = (sh, r) => {
    base.onBeforeCompile(sh, r); Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\nattribute vec4 ${attr}; varying vec4 vK; varying vec3 vNW; uniform float uTime;`).replace('#include <begin_vertex>', `#include <begin_vertex>\nvK = ${attr}; vNW = objectNormal;\n${vary}`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec4 vK; varying vec3 vNW; uniform float uTime, uNight; uniform vec3 uSkyHorizon; uniform sampler2D uIslaH, uBoards;\nfloat iGlow = 0.0;\n${NOISE}${ROCKS(low)}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${paint}`).replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${glow}`)
      .replace('smoothstep(0.5, 9.0, vWPos.y)', ground ? 'smoothstep(0.5, 9.0, ' + ground + ')' : `smoothstep(0.5, 9.0, vWPos.y - (vWPos.x < ${BE}.0 && abs(vWPos.z - ${BR}.0) < 9.0 ? vWPos.y : max(texture2D(uIslaH, (vWPos.xz - vec2(${X0}.0, ${Z0}.0)) / vec2(${FX}.0, ${FZ}.0)).r, 0.0)))`);
  };
  m.customProgramCacheKey = () => 'isla-' + key + (low ? 'l' : 'h'); return m;
}
// aS: sand, earth, dryness, cliff
export const LANDP = (low) => `{
  vec3 P = vWPos, N = normalize(vNW); float iD = length(cameraPosition - P), a = iN(P.xz * 0.055), b = iN(P.xz * 0.31 + 4.0), near = 1.0 - smoothstep(12.0, 70.0, iD), c = iN(P.xz * 1.7);
  float f = ${low ? 'c' : 'mix(0.5, iN(P.xz * 6.3) * 0.55 + iN(P.xz * 17.0) * 0.45, near)'};
  vec3 g = mix(vec3(0.235, 0.30, 0.10), vec3(0.50, 0.44, 0.19), clamp(vK.z + (a - 0.5) * 0.9 + (b - 0.5) * 0.5, 0.0, 1.0)); g *= 0.72 + 0.32 * c + 0.36 * (f - 0.5) * 2.0 * 0.6; g = mix(g, vec3(0.30, 0.36, 0.14), smoothstep(0.62, 0.8, b) * 0.4);
  vec3 e = mix(vec3(0.47, 0.30, 0.17), vec3(0.62, 0.45, 0.27), a) * (0.74 + 0.5 * f * c + 0.12 * b); vec3 col = mix(g, e, smoothstep(0.35, 0.65, vK.y + (c - 0.5) * 0.5 + (f - 0.5) * 0.25));
  vec3 s = P.y > 3.4 ? vec3(0.74, 0.60, 0.40) * (0.85 + 0.25 * f + 0.1 * b) : vec3(0.88, 0.77, 0.56) * (0.88 + 0.16 * f + 0.08 * sin(P.x * 1.9 + P.z * 3.1 + b * 9.0) * near + 0.06 * a);
  if (P.y < 3.4) { s = mix(s, vec3(0.60, 0.49, 0.33), smoothstep(0.35, -0.35, P.y + (b - 0.5) * 0.3) * 0.75); s = mix(s, mix(vec3(0.80, 0.80, 0.62), vec3(0.10, 0.22, 0.17), smoothstep(0.56, 0.68, iN(P.xz * 0.085) * 0.7 + b * 0.3) * smoothstep(-1.6, -3.0, P.y)), smoothstep(-0.55, -0.9, P.y)); s += vec3(0.16, 0.20, 0.13) * pow(1.0 - abs(iN(P.xz * 0.8 + uTime * 0.35) * 2.0 - 1.0), 6.0) * smoothstep(-0.65, -1.2, P.y) * (1.0 - uNight); }
  col = mix(col, s, smoothstep(0.3, 0.7, vK.x + (c - 0.5) * 0.45));
  float r = smoothstep(0.17, 0.34, 1.0 - N.y + (b - 0.5) * 0.12 + (c - 0.5) * 0.08 + vK.w * 0.05) * (P.y < 3.0 ? smoothstep(0.25, 0.6, vK.w) : 1.0); if (r > 0.01) col = mix(col, iRock(P, N, iD), r);
  diffuseColor.rgb = col;
}`;
export const STONEP = (low) => `{
  int k = int(vK.x + 0.5); vec3 P = vWPos, N = normalize(vNW); float u = vK.y, v = vK.z, iD = length(cameraPosition - P), near = 1.0 - smoothstep(15.0, 60.0, iD); vec3 col = diffuseColor.rgb, sg = texture2D(uBoards, vK.yz).rgb;
  if (k == 1) { vec2 q = abs(N.y) > 0.6 ? P.xz : vec2(P.x + P.z, P.y); float a = iN(q * 0.5), b = iN(q * vec2(2.2, 0.7) + 9.0); col *= 0.93 + 0.07 * a + 0.05 * b; col = mix(col, col * vec3(0.86, 0.79, 0.68), smoothstep(0.55, 0.9, b * 0.6 + a * 0.4) * 0.35); ${low ? '' : 'col *= mix(1.0, 0.95 + 0.1 * iN(q * 13.0), near);'} if (abs(N.y) < 0.6) col = mix(col, vec3(0.62, 0.52, 0.40), smoothstep(0.9, 0.0, v + a * 0.5) * 0.35); }
  else if (k == 2) { float r = fract(u * 4.2), h = sin(r * 3.1416), id = iH(vec2(floor(u * 4.2), floor(v * 2.6))), l = fract(v * 2.6), f = 1.0 - smoothstep(20.0, 90.0, iD); col *= mix(0.86, (0.55 + 0.5 * h) * (0.86 + 0.14 * smoothstep(0.0, 0.18, l)), f) * (0.82 + 0.36 * id) * (0.9 + 0.2 * iN(P.xz * 0.6)); }
  else if (k == 3) { vec2 q = vec2(u + iN(vec2(u, v) * 1.3) * 0.25, v * 1.0 + iN(vec2(u, v) * 0.9 + 5.0) * 0.2) * vec2(1.7, 2.7); float o = floor(q.y); q.x += o * 0.37; vec2 c = fract(q); float id = iH(floor(q)), m = min(min(c.x, 1.0 - c.x) * 0.9, min(c.y, 1.0 - c.y)); col *= (0.72 + 0.5 * id) * mix(1.0, 0.55 + 0.45 * smoothstep(0.02, 0.13, m), near * 0.8 + 0.2) * (0.86 + 0.28 * iN(vec2(u, v) * 7.0)); }
  else if (k == 4) { float q = v * 5.0, c = fract(q), id = iH(vec2(floor(q), 3.0)); col *= (0.74 + 0.42 * id) * mix(1.0, smoothstep(0.0, 0.08, c) * 0.35 + 0.65, near) * (0.88 + 0.24 * iN(vec2(u * 1.5, q * 3.0))); }
  else if (k == 5) { float h = iH(floor(vK.yz + 0.5) + 0.37), on = step(0.42, h); vec3 V = normalize(cameraPosition - P); float fr = pow(1.0 - abs(dot(V, N)), 3.0); col = mix(vec3(0.05, 0.08, 0.10), uSkyHorizon * 0.55, 0.25 + 0.6 * fr); iGlow = uNight * on * (0.55 + 0.6 * iH(vec2(h * 9.0, 2.0))); }
  else if (k == 6) { iGlow = 0.12 + 2.2 * uNight; }
  else if (k == 7) { vec2 q = vec2(u * 3.6, v * 11.0); q.x += mod(floor(q.y), 2.0) * 0.5; vec2 c = fract(q); float id = iH(floor(q)), m = min(c.x * 3.0, c.y); col *= mix(0.92, (0.78 + 0.4 * id) * mix(1.0, 0.74, 1.0 - smoothstep(0.04, 0.16, m)), near); col = mix(col, vec3(0.20, 0.16, 0.13), smoothstep(0.55, 0.85, iN(vec2(u, v) * 0.35)) * 0.45); }
  else if (k == 8) col = iRock(P, N, iD) * diffuseColor.rgb;
  else if (k == 9) { float a = abs(u), n = iN(P.xz * 0.35), f = ${low ? '0.5' : 'mix(0.5, iN(P.xz * 14.0), near)'}; col = vec3(0.135, 0.138, 0.148) * (0.84 + 0.22 * n + 0.3 * (f - 0.5)); col = mix(col, vec3(0.085), smoothstep(0.6, 0.0, abs(a - 1.75)) * 0.25); float aa = fwidth(u) + 0.01, ln = (1.0 - smoothstep(0.06, 0.06 + aa, abs(a - 4.55))) + (1.0 - smoothstep(0.06, 0.06 + aa, a)) * step(fract(v / 9.0), 0.42); col = mix(col, vec3(0.72, 0.71, 0.66) * (0.8 + 0.2 * n), clamp(ln, 0.0, 1.0) * vK.w * (0.72 + 0.28 * n)); col = mix(col, vec3(0.50, 0.40, 0.26) * (0.75 + 0.5 * f), smoothstep(4.85, 5.15, a + (n - 0.5) * 0.5)); }
  else if (k == 17) { float a = abs(u), n = iN(P.xz * 0.21), f = ${low ? '0.5' : 'mix(0.5, iN(P.xz * 11.0) * 0.6 + iN(P.xz * 27.0) * 0.4, near)'}; col = vec3(0.118, 0.121, 0.130) * (0.86 + 0.20 * n + 0.34 * (f - 0.5)); float tr = min(min(abs(abs(a - 3.0) - 0.85), abs(abs(a - 6.4) - 0.85)), abs(abs(a - 9.8) - 0.85)); col *= mix(0.80, 1.0, smoothstep(0.0, 0.5, tr)); float jn = abs(fract(v / 46.0) - 0.5) * 46.0; col *= 1.0 - 0.35 * (1.0 - smoothstep(0.03, 0.09, jn)) * near; col = mix(col, vec3(0.055), (1.0 - smoothstep(0.02, 0.06, abs(iN(vec2(u * 0.7, v * 0.12)) - 0.5))) * 0.16 * near);
    float aa = fwidth(u) + 0.01, ln = (1.0 - smoothstep(0.08, 0.08 + aa, abs(a - 11.65))) + (1.0 - smoothstep(0.08, 0.08 + aa, abs(a - 1.15))) + (1.0 - smoothstep(0.07, 0.07 + aa, min(abs(a - 4.7), abs(a - 8.1)))) * step(fract(v / 13.0), 0.36); col = mix(col, vec3(0.80, 0.79, 0.74) * (0.82 + 0.18 * n), clamp(ln, 0.0, 1.0) * vK.w * (0.78 + 0.22 * f)); col = mix(col, vec3(0.44, 0.36, 0.25) * (0.75 + 0.5 * f), smoothstep(14.0, 14.5, a + (n - 0.5) * 0.4)); }
  else if (k == 18) { iGlow = 1.6; }
  else if (k == 19) { float a = abs(u), n = iN(P.xz * 0.5), f = iN(P.xz * 7.0); col = mix(vec3(0.46, 0.33, 0.20), vec3(0.60, 0.46, 0.30), n) * (0.72 + 0.5 * f); col *= mix(0.78, 1.0, smoothstep(0.1, 0.5, abs(a - 0.85))); col = mix(col, vec3(0.30, 0.34, 0.14) * (0.7 + 0.6 * f), smoothstep(0.42, 0.18, a + (n - 0.5) * 0.4) * 0.75); }
  else if (k == 10) { vec2 q = vec2(u, v) * 3.1 + (iN(vec2(u, v) * 1.1) - 0.5) * 0.3; q.x += mod(floor(q.y), 2.0) * 0.5; vec2 c = fract(q); float id = iH(floor(q)), m = min(min(c.x, 1.0 - c.x), min(c.y, 1.0 - c.y)); col *= (0.82 + 0.26 * id) * mix(1.0, 0.68 + 0.32 * smoothstep(0.02, 0.1, m), near) * (0.9 + 0.2 * iN(P.xz * 0.5)); }
  else if (k == 11) { col *= mix(0.9, 0.72 + 0.4 * abs(sin(u * 12.0)), near); col = mix(col, vec3(0.42, 0.20, 0.10), smoothstep(0.55, 0.8, iN(vec2(u * 0.8, v * 0.35)) * 0.7 + iN(vec2(u, v) * 3.0) * 0.3) * vK.w); }
  else if (k == 12) { col = sg; iGlow = uNight * 0.55; }
  else if (k == 14) col = mix(vec3(0.03), vec3(0.82), mod(floor(u * 1.0) + floor(v * 1.0), 2.0));
  else if (k == 15) { float q = iN(vec2(u * 9.0, v * 0.9)); col *= (0.6 + 0.65 * q) * (0.75 + 0.25 * step(0.12, fract(v * 1.4))); }
  else if (k == 16) { float f = iN(P.xz * 9.0), q = iN(P.xz * 23.0); col *= 0.80 + 0.18 * iN(P.xz * 0.6) + mix(0.1, 0.34 * (f * 0.5 + q * 0.5), near); }
  diffuseColor.rgb = col;
}`;
const FLOATS = 'if (aK.w > 1.5 && aK.x < 8.5) { float q = uTime * 0.9 + aK.w * 1.7; transformed.y += sin(q) * 0.09; transformed.x += sin(q * 0.7) * 0.05 * (transformed.y + 0.6); } else if (aK.w < -0.5) { transformed.x += sin(uTime * 2.3 + position.z * 1.7 + position.y) * 0.12 * (-aK.w - 0.5); transformed.z += cos(uTime * 1.9 + position.x * 1.3) * 0.12 * (-aK.w - 0.5); }';
export const LIGHTS = '{ int q = int(vK.x + 0.5); if (q == 1 || q == 7) totalEmissiveRadiance += diffuseColor.rgb * uSkyHorizon * 0.16; } if (iGlow > 0.001) totalEmissiveRadiance += (int(vK.x + 0.5) == 5 ? vec3(1.0, 0.66, 0.30) : diffuseColor.rgb) * iGlow;';
// ---------------------------------------------------------------------------------------------
// What stands on it
// ---------------------------------------------------------------------------------------------
const WHITE = '#fbf8f1', COLORS = ['#1f6fa8', '#2a8f8a', '#2f7d5b', '#b5482f', '#d08a2c', '#3f5f9a', '#7a4a86'], TILES = ['#c8734a', '#bd6440', '#d08457', '#b45c3a'];
const RUST = '#7c4a30', STONE = '#c9b594';

export function build(W, rng, K) {
  const { Template, M4, M_GROUND, M_PROP, M_FOL } = K, L0 = land(), low = W.G.settings.quality === 'low', y = (x, z) => height(x, z) ?? 0;
  repaint(W); dropFlat(W, M_GROUND);
  // zones: `a` is drawn always, `d` (small things) only from near
  const zones = {}, zone = (id, far = 900, near = 130) => (zones[id] ??= { a: new Geo(), d: new Geo(), far, near }), taken = [];
  const keep = (x0, z0, x1, z1) => taken.push([x0, z0, x1, z1]);
  const lamp = (x, z, rot, kind = 'street') => { // lamp post on the ground of (x, z)
    const g = y(x, z), rec = W._propBegin(kind === 'street' ? 'lamp' : 'lampPark', x, z); if (kind === 'street') { W.tpl(W.T.lamp, x, g, z, rot); const hx = x + Math.sin(rot) * 2.1, hz = z + Math.cos(rot) * 2.1; W.sbox(hx - 0.18, g + 7.22, hz - 0.18, hx + 0.18, g + 7.32, hz + 0.18, 'lamp', '#ffcf8a'); rec.lamp = W.lamps.length; W.lamps.push({ x: hx, y: g + 7.1, z: hz }); W._propEnd(rec, 0.2, g + 7.5); }
    else { W.tpl(W.T.lampPark, x, g, z, rot); W.sbox(x - 0.22, g + 3.55, z - 0.22, x + 0.22, g + 3.85, z + 0.22, 'lamp', '#ffe2b0'); rec.lamp = W.lamps.length; W.lamps.push({ x, y: g + 3.7, z, small: true, pool: 12 }); W._propEnd(rec, 0.15, g + 3.9); }
  };
  // collider of a box given in the local axes of (x, z, rot): right turns only
  const wall = (x, z, rot, u0, d0, u1, d1, h, o = null) => { const c = Math.round(Math.cos(rot)), s = Math.round(Math.sin(rot)); W.collider(x + u0 * c + d0 * s, z - u0 * s + d0 * c, x + u1 * c + d1 * s, z - u1 * s + d1 * c, h, o); };
  const spot = (g, G, x, z, rot, py = y(x, z)) => (G ? (g.at(x, py, z, rot), G.at(x, py, z, rot)) : g.at(x, py, z, rot));
  // a thin floor that follows the ground: cut along the lattice, so it never dips under it
  const next = (v, o, end) => Math.min(end, o + (Math.floor((v - o) / GS + 1e-6) + 1) * GS), drape = (g, x0, z0, x1, z1) => { const p = (i, j) => [i, y(i, j) + 0.03, j]; for (let x = x0, e; x < x1; x = e) { e = next(x, X0, x1); for (let z = z0, q; z < z1; z = q) { q = next(z, Z0, z1); g.quad(p(x, q), p(e, q), p(e, z), p(x, z), x, q, e, z); } } };
  const S = { W, K, rng, L0, low, y, drape, zone, zones, keep, taken, lamp, wall, spot, Template, M4, M_PROP, M_FOL, id: 0, pal: (i) => COLORS[i % COLORS.length] };
  bridge(S); relief(S); village(S); harbour(S); beach(S); camp(S); workshop(S); factory(S); headland(S); climb(S); views(S); green(S); walks(S);
  // the meshes join the world when its group exists; the sea learns the depth around the island at the same moment
  const make = W._makeWater; W._makeWater = function () { delete W._makeWater; make.call(W); attach(S); };
}
// ground classes as they really are: the roads bend, and the graph only knows straight pieces
function repaint(W) {
  const c = land().cls, n = FX - 1; W._fill(706, Z0, X1, Z1, 4); W._fill(X0, Z0, 706, BR - 7, 4); W._fill(X0, BR + 7, 706, Z1, 4);
  raster((a, b, d, e, v) => { if (a >= X0) W._fill(a, b, d, e, v); }); W._fill(471, BR - 7, 690, BR + 7, 7); W._fill(471, BR - 6, 716, BR + 6, 1); for (let j = 0; j < FZ - 1; j++) for (let i = 690 - X0; i < 716 - X0; i++) if (c[j * n + i] === 1) W._fill(X0 + i, Z0 + j, X0 + i + 1, Z0 + j + 1, 1);
}
// the flat quads that the world lays along every edge of the graph: over here the roads have their own mesh
function dropFlat(W, M) {
  for (const b of W._buckets.values()) { if (b.mat !== M) continue; let n = 0; const p = b.pos, q = b.idx; for (let i = 0; i < b.ni; i += 3) if (Math.min(p[q[i] * 3], p[q[i + 1] * 3], p[q[i + 2] * 3]) < 471) { q[n++] = q[i]; q[n++] = q[i + 1]; q[n++] = q[i + 2]; } b.ni = n; }
}

// a bronze siren sitting on a rock, tail to one side: four of them give the bridge its name
function siren(g, x, y, z, rot, s) {
  g.at(x, y, z, rot).col('#8a7a62', ROCK).ball(0, 0.22, 0, 0.58, 0.62, 8, 5); const B = '#3f7a68', q = (hex) => g.col(hex, PLAIN); q(B);
  g.ball(0, 0.72, -0.02, 0.25, 0.8, 8, 5).ball(0, 1.06, 0.02, 0.2, 1.35, 8, 5).ball(0, 1.55, 0.05, 0.14, 1.15, 8, 6).cyl(0, 1.28, 0.03, 0.07, 0.06, 0.2, 6); q('#2f5f52').ball(0, 1.58, -0.02, 0.17, 1.1, 8, 5).ball(-s * 0.08, 1.3, -0.12, 0.14, 1.5, 7, 4).ball(-s * 0.1, 1.04, -0.14, 0.11, 1.5, 7, 4);
  q(B).rod([s * 0.17, 1.24, 0.03], [s * 0.36, 0.98, 0.12], 0.05, 5).rod([s * 0.36, 0.98, 0.12], [s * 0.4, 0.66, 0.02], 0.045, 5).rod([-s * 0.17, 1.24, 0.03], [-s * 0.34, 1.42, 0.24], 0.05, 5).rod([-s * 0.34, 1.42, 0.24], [-s * 0.24, 1.74, 0.3], 0.045, 5);
  g.rod([0, 0.68, 0.06], [-s * 0.12, 0.62, 0.42], 0.2, 7).rod([-s * 0.12, 0.62, 0.42], [-s * 0.34, 0.3, 0.6], 0.15, 7).rod([-s * 0.34, 0.3, 0.6], [-s * 0.6, 0.24, 0.5], 0.09, 6); for (const k of [-1, 1]) { const a = [-s * 0.56, 0.24, 0.5], b = [-s * 0.95, 0.24 + k * 0.24, 0.34], c = [-s * 0.78, 0.24 + k * 0.02, 0.62]; g.face(a, b, c).face(a, c, b); }
  g.at(0, 0, 0);
}
function bridge(S) {
  const { zone, W, lamp, low } = S;
  const { a, d } = zone('puente', 1300, 180), XA = 469, HW = 7, step = 4, xs = []; for (let x = XA; x < BE; x += step) xs.push(x); xs.push(BE); a.at(0, 0, 0); d.at(0, 0, 0);
  for (let i = 0; i < xs.length - 1; i++) {
    const p = xs[i], q = xs[i + 1], ya = deckY(p), yb = deckY(q), lay = (g, z0, z1, h, u0, u1, w) => { const j = g.w; g.w = w; g.quad([p, ya + h, BR + z1], [q, yb + h, BR + z1], [q, yb + h, BR + z0], [p, ya + h, BR + z0]); const o = g.k.length - 16; [[u1, p], [u1, q], [u0, q], [u0, p]].forEach(([u, v], n) => { g.k[o + n * 4 + 1] = u; g.k[o + n * 4 + 2] = v; }); g.w = j; };
    a.col('#ffffff', ROAD); lay(a, -4.8, 4.8, i ? 0.02 : 0.032, -4.8, 4.8, 1); a.col('#cfc4b0', PAVE); for (const s of [-1, 1]) { const u = s > 0 ? 4.8 : -HW, v = s > 0 ? HW : -4.8; lay(a, u, v, i ? 0.03 : 0.04, u, v, 0); }
    a.col('#d9d2c4', PLAIN); for (const s of [-1, 1]) { const z = BR + s * HW, lo = -0.85, f = (za, h0, h1, out) => (s * out > 0 ? a.quad([p, ya + h0, za], [q, yb + h0, za], [q, yb + h1, za], [p, ya + h1, za]) : a.quad([q, yb + h0, za], [p, ya + h0, za], [p, ya + h1, za], [q, yb + h1, za])); a.col('#e9e1d0', LIME); f(z, lo, 0.62, 1); f(z - s * 0.34, 0.03, 0.62, -1); a.quad([p, ya + 0.62, Math.max(z, z - s * 0.34)], [q, yb + 0.62, Math.max(z, z - s * 0.34)], [q, yb + 0.62, Math.min(z, z - s * 0.34)], [p, ya + 0.62, Math.min(z, z - s * 0.34)]);
      d.col('#1b8f9c', PLAIN).rod([p, ya + 1.08, z - s * 0.17], [q, yb + 1.08, z - s * 0.17], 0.05, 4); d.col('#f4f1ea', PLAIN).box(p - 0.05, ya + 0.6, z - s * 0.17 - 0.05, p + 0.05, ya + 1.08, z - s * 0.17 + 0.05, 't'); const c = W.collider(p, z - 0.34, q, z + 0.34, Math.max(ya, yb) + 1.05); if (p > 610 && q < 686) c.over = true; }
    a.col('#a89f8e', PLAIN).quad([p, ya - 0.85, BR - HW], [q, yb - 0.85, BR - HW], [q, yb - 0.85, BR + HW], [p, ya - 0.85, BR + HW]);
  }
  // over the shallows a mole of rock; from there on piers down to the bed, one ship channel between the two gates, and the abutment on the island
  const MO = 558, G1 = 610, G2 = 686, skirt = (p, q) => { for (const s of [-1, 1]) { const u = 7.35, m = 9.6 + hsh(p, s) * 1.1, m2 = 9.6 + hsh(q, s) * 1.1, w = 13.4, A = [p, deckY(p) - 0.3, BR + s * u], B = [q, deckY(q) - 0.3, BR + s * u], C1 = [q, -0.75, BR + s * m2], D = [p, -0.75, BR + s * m], E = [q, -3.4, BR + s * w], H = [p, -3.4, BR + s * w]; a.col('#a99a80', ROCK); if (s > 0) a.quad(D, C1, B, A).quad(H, E, C1, D); else a.quad(C1, D, A, B).quad(E, H, D, C1); } };
  for (let x = 470; x < MO; x += 6) skirt(x, Math.min(MO, x + 6)); a.col('#a99a80', ROCK).box(MO - 1, -4, BR - 8.5, MO + 1.4, deckY(MO) - 0.86, BR + 8.5, 't');
  for (let x = 472, i = 0; x < MO + 4; x += low ? 4.4 : 2.5, i++) for (const s of [-1, 1]) { const q = hsh(i, s + 7); boulder(q > 0.4 ? d : a, x + q, -0.85 + q * 0.25, BR + s * (9.1 + q * 1.6), 0.75 + hsh(i, s + 3) * 0.75, i * 2 + s); }
  for (const s of [-1, 1]) W.collider(471, BR + s * 7.4, MO + 1, BR + s * 10.2, -0.2, { walk: false });
  for (const x of [574, 592]) { const h = deckY(x) - 0.85; a.col('#cbb893', MASON).box(x - 1.1, -8, BR - 5.2, x + 1.1, h - 0.5, BR + 5.2, 't'); a.box(x - 1.5, h - 0.7, BR - 6.4, x + 1.5, h + 0.02, BR + 6.4, 'D'); a.col('#b7a57f', MASON).box(x - 1.8, -8, BR - 6.2, x + 1.8, 0.1, BR + 6.2); }
  for (let x = MO + 6; x < 690; x += low ? 12 : 6) { const h = deckY(x) - 0.85; d.col('#d9cfba', LIME).box(x - 0.2, h - 0.42, BR - 6.6, x + 0.2, h + 0.02, BR + 6.6, 'tD'); } for (const s of [-1, 1]) for (let x = MO; x < 690; x += 12) { const e = Math.min(690, x + 12), k = [[x, deckY(x) - 1.5], [e, deckY(e) - 1.5]], z = BR + s * 4.4; a.col('#d9cfba', LIME); for (const f of [-1, 1]) { const Z = z + f * 0.25, P = [[k[0][0], k[0][1], Z], [k[1][0], k[1][1], Z], [k[1][0], k[1][1] + 0.7, Z], [k[0][0], k[0][1] + 0.7, Z]]; if (f > 0) a.quad(...P); else a.quad(P[1], P[0], P[3], P[2]); } a.quad([k[0][0], k[0][1], z - 0.25], [k[1][0], k[1][1], z - 0.25], [k[1][0], k[1][1], z + 0.25], [k[0][0], k[0][1], z + 0.25]); }
  a.col('#cbb893', MASON).box(690, -5, BR - 7.6, BE, deckY(692) - 0.8, BR + 7.6, 't'); for (const s of [-1, 1]) for (let x = 688; x < 708; x += 4) { const z = BR + s * 7.35, h = deckY(Math.min(x + 4, BE)); a.col('#cbb893', MASON).box(x, -4, z - 0.4, x + 4, Math.max(deckY(x), h) + (x < 700 ? -0.2 : 0.75), z + 0.4); if (x >= 700) W.collider(x, z - 0.4, x + 4, z + 0.4, h + 0.75); }
  // the gates: two legs that lean towards each other, collars, two crossbeams, a fan of stays with their anchors, a red light on top
  const cable = (p, q, r = 0.075) => a.col('#f7f4ec', PLAIN).rod(p, q, r, low ? 3 : 5), TOP = 36, legAt = (b, s, h) => BR + s * mix(8.35, 5.6, cl((h - b - 6) / (TOP - b - 6), 0, 1));
  const slab = (x, w, y0, z0, y1, z1, t) => { const A = (y, z, k) => [[x - w * k, y, z + t * k], [x + w * k, y, z + t * k], [x + w * k, y, z - t * k], [x - w * k, y, z - t * k]], p = A(y0, z0, 1), q = A(y1, z1, 0.9); for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; a.quad(p[i], p[j], q[j], q[i]); } };
  for (const x of [G1, G2]) {
    const b = deckY(x); for (const s of [-1, 1]) {
      const z = BR + s * 8.35; a.at(0, 0, 0).col('#cbb893', MASON).box(x - 2.4, -8, z - 1.9, x + 2.4, 0.9, z + 1.9); a.col('#e4872e', PLAIN).box(x - 2.55, 0.1, z - 2.05, x + 2.55, 0.45, z + 2.05);
      a.col('#f7f3ea', LIME); slab(x, 1.25, 0.8, z, b + 6, z, 0.92); slab(x, 1.12, b + 6, z, TOP, legAt(b, s, TOP), 0.82); a.col('#1b8f9c', PLAIN).box(x - 1.3, b + 5.8, z - 1.0, x + 1.3, b + 6.2, z + 1.0); { const t = legAt(b, s, TOP); a.box(x - 1.2, TOP - 0.1, t - 0.95, x + 1.2, TOP + 0.35, t + 0.95); a.ball(x, TOP + 0.9, t, 0.6, 1, 10, 6); W.sbox(x - 0.22, TOP + 1.5, t - 0.22, x + 0.22, TOP + 1.9, t + 0.22, 'white', '#ff4a3a'); }
      W.collider(x - 1.2, z - 0.95, x + 1.2, z + 0.95, TOP); W.sbox(x - 2.6, 1.0, z + s * 1.4 - 0.15, x - 2.3, 1.3, z + s * 1.4 + 0.15, 'white', s > 0 ? '#3dff7a' : '#ff4a3a');
      for (let k = 1; k <= 8; k++) for (const e of [-1, 1]) { const far = x + e * (4.5 + k * (e * (x === G1 ? 1 : -1) > 0 ? 4.1 : 5)), X = Math.min(707, far); if (far > 712) continue; const h = TOP - 1 - (8 - k) * 1.15, y = deckY(X); cable([x, h, legAt(b, s, h)], [X, y + 0.7, BR + s * 7.18]); d.col('#1b8f9c', PLAIN).box(X - 0.16, y + 0.55, BR + s * 7.18 - 0.16, X + 0.16, y + 0.95, BR + s * 7.18 + 0.16); }
    }
    a.at(0, 0, 0); for (const [h, t] of [[b + 7.4, 1.3], [TOP - 9, 1.1], [TOP - 1.6, 1.2]]) { const l = Math.abs(legAt(b, 1, h) - BR); a.col('#f7f3ea', LIME).box(x - 0.75, h - t / 2, BR - l, x + 0.75, h + t / 2, BR + l, 'D'); a.col('#1b8f9c', PLAIN).box(x - 0.8, h - t / 2 - 0.08, BR - l, x + 0.8, h - t / 2 + 0.02, BR + l, 'D'); }
    W.lamps.push({ x, y: b + 6.6, z: BR, small: true, pool: 13 });
  }
  // steel joints where the deck meets the land, a line of small lights along both edges, coping posts
  for (const [x, w] of [[470.75, 0.28], [BE - 0.4, 0.28]]) { const h = deckY(x); a.col('#4b5257', PLAIN).box(x - w, h - 0.3, BR - 7, x + w, h + 0.05, BR + 7); a.col('#2a2f33', PLAIN); for (let z = -6.8; z < 6.8; z += 0.5) d.col('#262b2f', PLAIN).box(x - 0.16, h + 0.02, BR + z, x + 0.16, h + 0.055, BR + z + 0.24); }
  for (const s of [-1, 1]) { for (let x = 474; x < 700; x += low ? 8 : 4) { const h = deckY(x); (x % 8 ? d : a).col('#ffd9a0', GLOW).box(x - 0.3, h + 0.2, BR + s * 7.02 - 0.03, x + 0.3, h + 0.3, BR + s * 7.02 + 0.03); } for (const x of [471.2, 702]) { const h = deckY(Math.min(x, 706)), z = BR + s * 7.35; a.col('#e9e1d0', LIME).box(x - 0.75, h - 0.6, z - 0.7, x + 0.75, h + 1.7, z + 0.7); a.col('#1b8f9c', PLAIN).box(x - 0.85, h + 1.7, z - 0.8, x + 0.85, h + 1.86, z + 0.8); W.collider(x - 0.75, z - 0.55, x + 0.75, z + 0.7, h + 4.6); siren(a, x, h + 1.86, z, x < 600 ? -HP : HP, s); } }
  S.keep(676, BR - 8.6, 722, BR + 8.6);
  for (let x = XA + 14, i = 0; x < 690; x += 27, i++) lamp(x, BR + (i % 2 ? 6.2 : -6.2), i % 2 ? Math.PI : 0);
}

// the ribbons of road, the lanes with their steps, the flat places with their walls, the arch of rock over the cave
function relief({ zone, L0, W, y, lamp, low }) {
  const cells = zone('caminos', 1200, 160), { a, d } = cells; a.at(0, 0, 0); d.at(0, 0, 0);
  for (const w of L0.ways) {
    if (w.k === 'path') continue; const P = w.pts, road = w.k === 'road' || w.k === 'bridge', hw = w.hw, st = road ? (low ? 2 : 1) : w.k === 'stair' ? 1 : 2, xs = road ? [-hw - w.sh, -hw, 0, hw, hw + w.sh] : [-hw - w.sh, -hw, hw, hw + w.sh], n = P.length; let prev = null;
    const mark = (s) => (w.k === 'bridge' ? 1 - sm(702, 706, P[0][0] + s) : Math.min(w.a ? sm(11, 14, s) : 1, w.b ? sm(11, 14, w.len - s) : 1));
    const side = (i) => { const p = P[Math.max(0, i - 1)], q = P[Math.min(n - 1, i + 1)], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; return [(q[1] - p[1]) / l, -(q[0] - p[0]) / l]; };
    if (w.k === 'stair') { // steps of stone between two low white kerbs
      const T = 0.42, cross = (p, m) => L0.ways.some((v) => v.k === 'lane' && L0.near(v, p[0], p[1], L0.o).d < v.hw + m); let i = 0; for (let s = T / 2; s < w.len; s += T) { while (w.s[i + 1] < s) i++; const t = (s - w.s[i]) / (w.s[i + 1] - w.s[i]), p = P[i].map((v, k) => mix(v, P[i + 1][k], t)), [sx, sz] = side(i); if (cross(p, -0.2)) continue; const rot = Math.atan2(-sz, sx) + Math.PI, slope = Math.abs(P[i + 1][2] - P[i][2]) / (w.s[i + 1] - w.s[i]), rise = slope * T; a.at(p[0], p[2] - 0.02, p[1], rot); a.col('#d9ccb2', PAVE).box(-hw, -0.7, -T / 2 - 0.02, hw, rise / 2, T / 2 + 0.02, 'lr'); }
      a.at(0, 0, 0); prev = null; for (let i = 0; i < n; i++) { const [sx, sz] = side(i), p = P[i]; if (cross(p, 0.3)) { prev = null; continue; } const r = [-1, 1].map((q) => [hw + 0.02, hw + 0.36].map((o) => [p[0] + sx * o * q, p[2], p[1] + sz * o * q])); if (prev) for (const q of [0, 1]) { const f = (e, h) => [e[0], e[1] + h, e[2]], A = prev[q], B = r[q], put = (m, h0, k, h1) => (q ? a.quad(f(A[m], h0), f(B[m], h0), f(B[k], h1), f(A[k], h1)) : a.quad(f(B[m], h0), f(A[m], h0), f(A[k], h1), f(B[k], h1))); a.col(WHITE, LIME); put(1, -0.9, 1, 0.24); put(1, 0.24, 0, 0.24); put(0, 0.24, 0, -0.5); } prev = r; }
      continue;
    }
    a.col(road ? '#ffffff' : '#d8c9a8', road ? ROAD : PAVE);
    for (let i = 0; i < n; i = i === n - 1 ? n : Math.min(n - 1, i + st)) {
      const [sx, sz] = side(i), p = P[i], ids = xs.map((o) => { a.w = road ? mark(w.s[i]) : 0; return a.v(p[0] + sx * o, p[2] - (Math.abs(o) > hw ? w.drop : 0), p[1] + sz * o, 0, 1, 0, o, w.s[i]); });
      if (prev) for (let k = 0; k < xs.length - 1; k++) { a.tri(prev[k], ids[k], prev[k + 1]); a.tri(prev[k + 1], ids[k], ids[k + 1]); } prev = ids;
    }
    a.w = 0;
  }
  // milestones painted white wherever the ground falls away beside the road
  for (const w of L0.ways) { if (w.k !== 'road') continue; const P = w.pts; for (let i = 2; i < P.length - 2; i++) { const p = P[i], q = P[i - 1], l = Math.hypot(p[0] - q[0], p[1] - q[1]), sx = (p[1] - q[1]) / l, sz = -(p[0] - q[0]) / l; for (const s of [-1, 1]) { const o = w.hw + 0.75, X = p[0] + sx * o * s, Z = p[1] + sz * o * s, drop = p[2] - y(p[0] + sx * (o + 6.5) * s, p[1] + sz * (o + 6.5) * s); if (drop < 1.5 || L0.ways.some((v) => v !== w && L0.box(v, X, Z, 3) && L0.near(v, X, Z, L0.o).d < v.hw + 1.6)) continue; const g = y(X, Z); d.at(X, g, Z, Math.atan2(sx, sz)).col(WHITE, LIME).box(-0.22, -0.4, -0.16, 0.22, 0.62, 0.16); d.col('#c8402a', PLAIN).box(-0.23, 0.36, -0.17, 0.23, 0.48, 0.17, 't'); W.collider(X - 0.22, Z - 0.22, X + 0.22, Z + 0.22, g + 0.62, { walk: false }); } } }
  // the flat places
  const kind = { quay: ['#cdbf9f', PAVE, '#b9a67f', MASON], wood: ['#a98257', PLANK, '#7d5a38', PLANK], tile: ['#d99a72', PAVE, '#efe6d4', LIME] };
  for (const s of SLABS) { if (!s.k) continue; const [x0, x1, z0, z1] = s.r, [c0, k0, c1, k1] = kind[s.k], g = a.at(0, s.y, 0); g.col(c0, k0).box(x0, -0.1, z0, x1, 0.012, z1, 'fblr'); g.col(c1, k1).box(x0, -s.skirt, z0, x1, 0, z1, 't' + (s.skirt < 0.3 ? 'D' : ''));
    if (s.sea && s.k === 'quay') { g.col('#e9dfc8', MASON); if (s.id === 'muelle') g.box(x0, 0, z1 - 0.5, x1, 0.05, z1); }
    if (s.sea && s.k === 'wood') for (let u = x0 + 0.4; u <= x1; u += 4.5) for (let v = z0 + 0.2; v <= z1; v += Math.max(1.6, (z1 - z0 - 0.4))) g.col('#6b4c30', PLANK).cyl(u, -5, v, 0.14, 0.14, 4.95 + (s.id === 'tarima' ? 0 : 0.75), 6, 1); }
  // paths of beaten earth get two rows of stones instead of a surface
  let k = 0; for (const w of L0.ways) { if (w.k !== 'path') continue; w.pts.forEach((p, i) => { if (i % 2 || i > w.pts.length - 2) return; const q = w.pts[i + 1], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; for (const s of [-1, 1]) { const X = p[0] + (q[1] - p[1]) / l * w.hw * s, Z = p[1] - (q[0] - p[0]) / l * w.hw * s, r = 0.16 + hsh(k++, 3) * 0.16; if (y(X, Z) > -0.3 && !SLABS.some((e) => e.k && X > e.r[0] && X < e.r[1] && Z > e.r[2] && Z < e.r[3])) d.at(X, y(X, Z), Z, k).col('#ffffff', ROCK).ball(0, 0.02, 0, r, 0.7, 5, 3); } }); if (w.p[0][2] > 1) lamp(w.pts[2][0] + 1.6, w.pts[2][1], 0, 'park'); }
  // the arch: the hill goes on over the channel, rock underneath
  const c = CAVE, nx = (c.x1 - c.x0) / GS, nz = (c.b - c.a) / GS, r = zone('cueva', 900, 260).a.at(0, 0, 0), top = [], V = (x, z) => ((z - Z0) / GS) * (NX + 1) + (x - X0) / GS; r.col('#ffffff', ROCK);
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) { const x = c.x0 + i * GS, z = c.a + j * GS, v = V(x, z); top.push([x, i === 0 || i === nx ? L0.V[v] : L0.top[v] + 0.1, z]); }
  const N1 = nx + 1, M = low ? 2 : 4, bi = (T, u, v) => { const i = Math.min(nx - 1, Math.floor(u)), j = Math.min(nz - 1, Math.floor(v)), e = u - i, f = v - j, q = j * N1 + i; return mix(mix(T[q][1], T[q + 1][1], e), mix(T[q + N1][1], T[q + N1 + 1][1], e), f); }, ceil = (u, v) => { const e = (u / nx) * 2 - 1; return 7.6 - Math.pow(Math.abs(e), 3) * 9.4 + (fbm(u * 1.3 + 3, v * 1.3) - 0.5) * 3 * (1 - e * e); };
  // smooth sheet through P(i, j); lit from the side its normals are on
  const skin = (I, J, P, flip) => { const at = (i, j) => P(cl(i, 0, I), cl(j, 0, J)), i0 = r.p.length / 3; for (let j = 0; j <= J; j++) for (let i = 0; i <= I; i++) { const p = at(i, j), a1 = at(i - 1, j), a2 = at(i + 1, j), b1 = at(i, j - 1), b2 = at(i, j + 1), e = a2.map((v, k) => v - a1[k]), f = b2.map((v, k) => v - b1[k]), n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]], l = (Math.hypot(...n) || 1) * (flip ? -1 : 1); r.v(...p, n[0] / l, n[1] / l, n[2] / l, 0, 0); } for (let j = 0; j < J; j++) for (let i = 0; i < I; i++) { const q = i0 + j * (I + 1) + i, s = q + I + 1; if (flip) r.tri(q, s, q + 1).tri(q + 1, s, s + 1); else r.tri(q, q + 1, s).tri(q + 1, s + 1, s); } };
  const X = (i) => c.x0 + i / M * GS, ZZ = (j) => c.a + j / M * GS; r.col('#d9dfa8', ROCK); skin(nx * M, nz * M, (i, j) => [X(i), bi(top, i / M, j / M), ZZ(j)], true); r.col('#bdb4a4', ROCK); skin(nx * M, nz * M, (i, j) => [X(i), ceil(i / M, j / M), ZZ(j)], false); r.col('#ffffff', ROCK);
  for (const [j, f] of [[0, -1], [nz, 1]]) skin(nx * M, 7, (i, k) => { const y0 = ceil(i / M, j), y1 = bi(top, i / M, j), m = k === 0 || k === 7 ? 0 : (fbm(i * 0.45 + j, k * 0.7) - 0.3) * 2.6 * Math.sin(k / 7 * Math.PI); return [X(i), mix(y0, y1, k / 7), c.a + j * GS + f * m]; }, f < 0);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const q = j * N1 + i, h = (top[q][1] + top[q + 1][1] + top[q + N1][1] + top[q + N1 + 1][1]) / 4; W.collider(top[q][0], top[q][2], top[q + 1][0], top[q + N1][2], h, { y0: Math.min(ceil(i, j + 0.5), ceil(i + 1, j + 0.5), h - 2) }); }
}

// a house of lime: { x, z = middle of the front, rot, w, dp, h, roof: 0 flat, 1 tiles, tone, door, floors }
function house(S, o) {
  const { zone, W, y, wall, keep, rng } = S, { a, d } = zone(o.zone || 'pueblo'), { x, z, rot, w, dp } = o, sr = Math.sin(rot), cr = Math.cos(rot), P = (u, v) => [x + u * cr + v * sr, z - u * sr + v * cr], hw = w / 2, id = ++S.id, tint = o.tone || S.pal(id * 3 + (id >> 2)), fl = o.floors || 1, H = o.h || fl * 2.95 + 0.35, door = o.door ?? (rng() - 0.5) * (w - 3);
  const g = o.y ?? Math.max(y(...P(door, 0.7)), y(...P(door, 0.2))) + 0.12; let lo = g; for (let u = -hw; u <= hw; u += hw / 2) for (const v of [0, -dp / 2, -dp]) lo = Math.min(lo, y(...P(u, v))); lo -= g + 0.5;
  a.at(x, g, z, rot).col(o.wall || WHITE, LIME).box(-hw, lo, -dp, hw, H, 0, 't'); d.at(x, g, z, rot); wall(x, z, rot, -hw, -dp, hw, 0, g + H); const box = [P(-hw - 1, -dp - 1), P(hw + 1, 1)]; keep(Math.min(box[0][0], box[1][0]), Math.min(box[0][1], box[1][1]), Math.max(box[0][0], box[1][0]), Math.max(box[0][1], box[1][1]));
  if (o.roof) { const deep = dp > w; if (deep) { a.at(x - sr * dp / 2, g, z - cr * dp / 2, rot + HP).gable(-dp / 2, -hw, dp / 2, hw, H, hw * 0.52, 0.35, TILES[id % 4]); a.at(x, g, z, rot); } else a.gable(-hw, -dp, hw, 0, H, dp * 0.26, 0.35, TILES[id % 4]); }
  else { a.col('#e9ddc6', PAVE).quad([-hw, H - 0.3, 0], [hw, H - 0.3, 0], [hw, H - 0.3, -dp], [-hw, H - 0.3, -dp]); a.col(o.wall || WHITE, LIME); a.box(-hw, H, -0.22, hw, H + 0.5, 0); a.box(-hw, H, -dp, hw, H + 0.5, -dp + 0.22); a.box(-hw, H, -dp, -hw + 0.22, H + 0.5, 0); a.box(hw - 0.22, H, -dp, hw, H + 0.5, 0); }
  const chim = rng() * 0.6 - 0.3; d.col(WHITE, LIME).box(chim * w - 0.3, H - 0.3, -dp + 0.9, chim * w + 0.3, H + 1.5 + (o.roof ? 0.7 : 0), -dp + 1.5); d.col(TILES[1], PLAIN).box(chim * w - 0.42, H + 1.5 + (o.roof ? 0.7 : 0), -dp + 0.78, chim * w + 0.42, H + 1.62 + (o.roof ? 0.7 : 0), -dp + 1.62);
  // openings: panes (they light up at night), sills, shutters; nothing where the ground covers the wall
  const pane = (u, v, ww, hh, side = 0) => { const q = S.id * 16 + (S.pane = (S.pane || 0) + 1) % 997, F = (e, h, k) => (side === 0 ? [e, h, k] : side === 1 ? [hw + k, h, -e] : side === 3 ? [-hw - k, h, e] : [-e, h, -dp - k]); a.col('#ffffff', GLASS).quad(F(u - ww / 2, v, 0.02), F(u + ww / 2, v, 0.02), F(u + ww / 2, v + hh, 0.02), F(u - ww / 2, v + hh, 0.02), q, id, q, id); const B = (e0, h0, k0, e1, h1, k1, c, kd) => { const A = F(e0, h0, k0), C = F(e1, h1, k1); d.col(c, kd).box(Math.min(A[0], C[0]), h0, Math.min(A[2], C[2]), Math.max(A[0], C[0]), h1, Math.max(A[2], C[2])); }; const leaf = (m, e0, e1, k) => m.quad(F(e0, v, k), F(e1, v, k), F(e1, v + hh, k), F(e0, v + hh, k)); a.col(tint, PLANK); leaf(a, u - ww - 0.02, u - ww / 2 - 0.02, 0.05); leaf(a, u + ww / 2 + 0.02, u + ww + 0.02, 0.05); if (!S.low) { B(u - ww / 2 - 0.12, v - 0.1, 0, u + ww / 2 + 0.12, v, 0.18, '#e8dcc6', LIME); d.col(tint, PLAIN); leaf(d, u - 0.03, u + 0.03, 0.05); } return B; };
  const clear = (e, side) => { const [px, pz] = side === 1 ? P(hw + 0.5, -e) : side === 3 ? P(-hw - 0.5, e) : side === 2 ? P(-e, -dp - 0.5) : P(e, 0.5); return y(px, pz) - g; };
  for (let f = 0; f < fl; f++) { const v = f * 2.95 + 1.05; for (const [side, len, base] of [[0, w, 0], [1, dp, dp / 2], [2, w, 0], [3, dp, -dp / 2]]) { const n = Math.max(1, Math.floor(len / 3.1)); for (let i = 0; i < n; i++) { const e = (side === 1 ? base : base) + (i - (n - 1) / 2) * (len / n); if (side === 0 && f === 0 && Math.abs(e - door) < 1.45) continue; if (clear(e, side) > v - 0.35 || (id * 7 + i * 5 + side * 3 + f) % 6 === 0) continue; const tall = side === 0 && f > 0; const B = pane(e, tall ? v - 0.75 : v, 0.86, tall ? 1.95 : 1.15, side); if (tall && (id + i) % 2) { B(e - 0.85, v - 0.95, 0, e + 0.85, v - 0.8, 0.85, '#efe5d2', LIME); for (let q = 0; q <= 6; q++) B(e - 0.82 + q * 0.273, v - 0.8, 0.78, e - 0.79 + q * 0.273, v + 0.15, 0.81, '#2b3136', PLAIN); B(e - 0.85, v + 0.13, 0.76, e + 0.85, v + 0.19, 0.83, '#2b3136', PLAIN); } } } }
  // the door: stone step, leaves of painted wood, a lantern
  a.col(tint, PLANK).quad([door - 0.52, 0, 0.03], [door + 0.52, 0, 0.03], [door + 0.52, 2.15, 0.03], [door - 0.52, 2.15, 0.03]); d.col('#dccbaa', MASON); for (const s of [-1, 1]) d.box(door + s * 0.62 - 0.12, 0, 0, door + s * 0.62 + 0.12, 2.3, 0.1); d.box(door - 0.74, 2.15, 0, door + 0.74, 2.42, 0.12); d.box(door - 0.8, -0.5, 0, door + 0.8, 0, 0.62);
  d.col('#23272b', PLAIN).box(door + 0.86, 2.1, 0.02, door + 1.06, 2.16, 0.28); d.col('#ffd08a', GLOW).box(door + 0.87, 1.84, 0.1, door + 1.05, 2.1, 0.27); const [lx, lz] = P(door + 0.96, 0.6); W.lamps.push({ x: lx, y: g + 2, z: lz, small: true, pool: 7, size: 0.7 });
  if (id % 3 === 0 && !o.plain) { const s = door > 0 ? -1 : 1; for (const k of [0, 1, 2]) { const [px, pz] = P(s * (hw - 0.55 - k * 0.35), 0.28); W.tpl(S.T.vine, px, g + 0.3 + k * 1.15, pz, rot, 0.95 + k * 0.12, S.M_FOL); } }
  if (id % 2 && !o.plain) for (const s of [-1, 1]) { d.col('#b8623c', PLAIN).cyl(door + s * 1.3, -0.1, 0.45, 0.16, 0.24, 0.42, 7, 1); const [px, pz] = P(door + s * 1.3, 0.45); W.tpl(S.T.pot, px, g + 0.32, pz, id, 0.8, S.M_FOL); }
  return { g, H, P, door: { x: P(door, 0)[0], z: P(door, 0)[1], heading: rot, y: g }, sign: (name, v = 2.75, len = 3.4) => { const [u0, v0, u1, v1] = boardUV(name); d.at(x, g, z, rot).col('#ffffff', SIGN).quad([door - len / 2, v, 0.14], [door + len / 2, v, 0.14], [door + len / 2, v + len / 5.2, 0.14], [door - len / 2, v + len / 5.2, 0.14], u0, v0, u1, v1); d.col('#5b4630', PLAIN).box(door - len / 2 - 0.05, v - 0.05, 0, door + len / 2 + 0.05, v + len / 5.2 + 0.05, 0.13); } };
}
const board = (g, name, x, yy, z, rot, len, posts = true, two = true) => { const [u0, v0, u1, v1] = boardUV(name), h = len / 5; g.at(x, yy, z, rot).col('#ffffff', SIGN); g.quad([-len / 2, 0, 0.06], [len / 2, 0, 0.06], [len / 2, h, 0.06], [-len / 2, h, 0.06], u0, v0, u1, v1); if (two) g.quad([len / 2, 0, -0.06], [-len / 2, 0, -0.06], [-len / 2, h, -0.06], [len / 2, h, -0.06], u0, v0, u1, v1); g.col('#5b4630', PLANK).box(-len / 2 - 0.06, -0.06, -0.055, len / 2 + 0.06, h + 0.06, 0.055); if (posts) for (const s of [-1, 1]) g.box(s * (len / 2 - 0.3) - 0.07, -posts - 0.4, -0.13, s * (len / 2 - 0.3) + 0.07, 0, 0.0); };

function village(S) {
  const { W, zone, y, lamp, keep } = S, N = Math.PI, { a, d } = zone('pueblo');
  S.T = plants(S); const h = (x, z, rot, w, dp, o) => house(S, { x, z, rot, w, dp, ...o });
  // front row on the harbour
  const tasca = h(741, 499.6, 0, 9, 7.6, { floors: 2, roof: 1, tone: '#1f6f73' }); h(755, 499.6, 0, 8, 7.8, { floors: 2 }); const shop = h(763.6, 499.6, 0, 8, 7.4, { floors: 2, roof: 1, wall: '#fbeccb', tone: '#b5482f' }); h(773.4, 499.6, 0, 10, 8, { floors: 1, tone: '#1f6fa8' }); const oven = h(790, 499.6, 0, 8.4, 7.6, { floors: 2, roof: 1, tone: '#b5482f' }); h(800, 499.6, 0, 9.4, 7.8, { floors: 2, wall: '#f6dcc4' });
  tasca.sign('tasca', 2.55, 3.6); shop.sign('tienda', 2.6, 4); oven.sign('horno', 2.55, 3); S.doors = { tasca: tasca.door, tienda: shop.door, horno: oven.door };
  // calle baja, both sides
  h(738, 473.2, N, 9, 7.4, { floors: 1, roof: 1 }); h(755.5, 473.6, N, 9.4, 7.6, { floors: 2, wall: '#f9e7c6' }); h(766, 473.4, N, 8.6, 7.4, { floors: 1 }); h(775.6, 474.2, N, 8, 7.4, { floors: 2, roof: 1 }); h(791.5, 475.4, N, 9, 7.2, { floors: 1 }); h(801.8, 476.4, N, 8.4, 7, { floors: 2, roof: 1, wall: '#f6dcc4' });
  h(737.5, 466.6, 0, 8.6, 7.4, { floors: 2 }); h(755.4, 466.8, 0, 9, 7.6, { floors: 1, roof: 1 }); h(765.4, 467, 0, 9, 7.6, { floors: 2 }); h(775.4, 467.6, 0, 8.4, 7.4, { floors: 1, wall: '#f9e7c6' }); h(791.6, 468.6, 0, 9.4, 7.4, { floors: 2, roof: 1 }); h(801.6, 470, 0, 8, 7, { floors: 1 });
  // calle alta, both sides, and the two houses of the square
  h(738, 443, N, 9, 7.2, { floors: 1 }); h(755.6, 443, N, 9.4, 7.4, { floors: 2, roof: 1 }); h(765.8, 443.6, N, 8.8, 7.4, { floors: 1, wall: '#f6dcc4' }); h(775.6, 444.2, N, 8.4, 7.4, { floors: 2 }); h(791, 446.6, N, 8.6, 7.2, { floors: 1, roof: 1 });
  h(737.6, 437.6, 0, 9, 7.6, { floors: 2, roof: 1 }); h(793, 440.2, 0, 9, 7.6, { floors: 2 }); h(750.6, 419, HP, 9, 8, { floors: 2, roof: 1, wall: '#f9e7c6', y: 14.55 }); h(779.4, 418, -HP, 9.4, 8, { floors: 2, y: 14.55 });
  // the square: church of white lime with a blue dome, fountain, orange trees, belvedere towards the harbour
  { const X = 763, Z = 411.6, g = 14.5; keep(750, 399, 780, 429); a.at(X, g, Z, 0).col(WHITE, LIME).box(-6, -3, -9.4, 6, 6.4, 0, 't'); a.at(X, g, Z - 4.7, HP).gable(-4.7, -6, 4.7, 6, 6.4, 2.6, 0.3, TILES[0]); a.at(X, g, Z, 0).col(WHITE, LIME); a.box(-6.3, 0, -0.1, 6.3, 7.2, 0.5); a.face([-6.3, 7.2, 0.5], [6.3, 7.2, 0.5], [0, 10.6, 0.5]); a.face([6.3, 7.2, -0.1], [-6.3, 7.2, -0.1], [0, 10.6, -0.1]); for (const s of [-1, 1]) { const A = [0, 10.6, 0.5], B = [0, 10.6, -0.1], C = [s * 6.3, 7.2, -0.1], D = [s * 6.3, 7.2, 0.5]; if (s > 0) a.quad(D, C, B, A); else a.quad(C, D, A, B); }
    a.cyl(0, 6.2, -5.6, 2.9, 2.9, 2.3, 16); a.col('#1f6fa8', TILE).ball(0, 8.5, -5.6, 3.05, 1, 16, 5, 0.5); a.col('#f3d27a', PLAIN).box(-0.06, 11.4, -5.66, 0.06, 13, -5.54); a.box(-0.42, 12.2, -5.65, 0.42, 12.32, -5.55); a.col(COLORS[0], PLANK).box(-1.05, 0, 0.5, 1.05, 3, 0.56); d.col('#d9c6a2', MASON).at(X, g, Z); for (const s of [-1, 1]) d.box(s * 1.35 - 0.3, 0, 0.5, s * 1.35 + 0.3, 3.4, 0.78); d.box(-1.8, 3.4, 0.5, 1.8, 3.8, 0.85); d.box(-2.1, 0, 0.5, 2.1, 0.16, 1.7); a.col('#d9c6a2', MASON).box(-6.1, -1, -9.5, 6.1, 0.9, -0.1); for (const s of [-1, 1]) a.box(s * 4.05 - 2.35, -1, 0.4, s * 4.05 + 2.35, 0.9, 0.6); a.col('#e6c07a', LIME).box(-6.45, 7.05, 0.4, 6.45, 7.3, 0.66); a.quad([-1.05, 4.65, 0.52], [1.05, 4.65, 0.52], [1.05, 6.75, 0.52], [-1.05, 6.75, 0.52]); a.col('#ffcf87', GLASS).quad([-0.8, 4.9, 0.53], [0.8, 4.9, 0.53], [0.8, 6.5, 0.53], [-0.8, 6.5, 0.53], 3, 5, 3, 5);
    const T = 773.4; a.at(T, g, Z - 2.2).col(WHITE, LIME).box(-2, -2, -2, 2, 11.5, 2); for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) a.box(dx * 1.6 - 0.4, 11.5, dz * 1.6 - 0.4, dx * 1.6 + 0.4, 14.4, dz * 1.6 + 0.4); a.box(-2.2, 14.4, -2.2, 2.2, 14.9, 2.2, 'D'); a.col('#e6c07a', LIME).box(-2.2, 11.3, -2.2, 2.2, 11.6, 2.2); a.box(-2.08, 7.4, -2.08, 2.08, 7.62, 2.08); a.col('#d9c6a2', MASON).box(-2.1, -2, -2.1, 2.1, 1.1, 2.1); a.col('#1f6fa8', TILE).cyl(0, 14.9, 0, 2, 0.05, 2.6, 8, 0, N / 8); a.col('#b98a3a', PLAIN).cyl(0, 12.2, 0, 0.62, 0.32, 1, 10, 1); d.at(T, g, Z - 0.18).col('#23272b', PLAIN); for (let i = 0; i < 12; i++) { const q = i / 12 * TAU; d.box(Math.sin(q) * 0.9 - 0.05, 9.4 + Math.cos(q) * 0.9 - 0.08, 0, Math.sin(q) * 0.9 + 0.05, 9.4 + Math.cos(q) * 0.9 + 0.08, 0.05); } d.box(-0.04, 9.4, 0, 0.04, 10.1, 0.06).box(0, 9.36, 0, 0.5, 9.44, 0.06);
    W.collider(X - 6.3, Z - 9.4, X + 6.3, Z + 0.5, g + 6.4); W.collider(T - 2, Z - 4.2, T + 2, Z - 0.2, g + 11.5); W.lamps.push({ x: X, y: g + 4.4, z: Z + 2.4, small: true, pool: 14 }); W.lamps.push({ x: T, y: g + 13, z: Z - 2.2, small: true, pool: 0, size: 2.2 }); a.col('#ffdca0', GLOW).at(T, g, Z - 2.2).box(-0.25, 13.6, -0.25, 0.25, 13.9, 0.25);
    const F = [765, 420.5]; a.at(F[0], g, F[1]).col('#dccbaa', MASON).cyl(0, 0, 0, 2.3, 2.3, 0.62, 12); a.col('#e9dfc8', PLAIN).cyl(0, 0.62, 0, 2.3, 1.95, 0.02, 12); a.col('#6fb9bd', PLAIN).disc(0, 0.5, 0, 1.96, 12); a.cyl(0, 0.62, 0, 1.95, 1.96, -0.4, 12); a.col('#dccbaa', MASON).cyl(0, 0, 0, 0.35, 0.22, 1.7, 8); a.cyl(0, 1.7, 0, 0.25, 0.95, 0.3, 10); a.col('#8fd0d2', PLAIN).disc(0, 1.96, 0, 0.88, 10); W.collider(F[0] - 2, F[1] - 2, F[0] + 2, F[1] + 2, g + 0.62);
    a.at(0, g, 0).col(WHITE, LIME); for (const [x0, x1] of [[752.2, 755.2], [759.4, 769.8], [774, 777.8]]) { a.box(x0, 0, 427.6, x1, 0.85, 428); W.collider(x0, 427.6, x1, 428, g + 0.85); } for (const [x, z] of [[755.4, 416.6], [775, 416.6], [756, 425], [774, 424.6]]) { W.tpl(S.T.orange, x, g, z, x, 1, S.M_FOL); a.at(x, g, z).col('#dccbaa', MASON).cyl(0, 0, 0, 0.9, 0.9, 0.3, 8); W.collider(x - 0.25, z - 0.25, x + 0.25, z + 0.25, g + 3, { walk: false }); }
    for (const [x, z, r] of [[760.6, 426.6, 0], [769, 426.6, 0], [760, 415.6, N], [770.6, 415.8, N]]) W.tpl(W.T.bench, x, g, z, r + N); lamp(757.6, 426.8, 0, 'park'); lamp(772.4, 426.8, 0, 'park'); }
  // strings of flags and washing between the houses, arches over the stairs
  for (const [x, z, w] of [[748, 480, 4], [783, 481.4, 4], [748, 459.5, 4], [783, 460.8, 4]]) { const g = y(x, z) + 3.5; a.at(x, g, z).col(WHITE, LIME).box(-w / 2 - 1.4, -4.2, -0.35, -w / 2, 1.5, 0.35); a.box(w / 2, -4.2, -0.35, w / 2 + 1.4, 1.5, 0.35); a.box(-w / 2, 0.35, -0.35, w / 2, 1.5, 0.35, 'D'); for (const s of [-1, 1]) { a.quad([s < 0 ? -w / 2 : w / 2, -0.55, s < 0 ? 0.35 : -0.35], [s < 0 ? -w / 2 : w / 2, -0.55, s < 0 ? -0.35 : 0.35], [s * 0.7, 0.35, s < 0 ? -0.35 : 0.35], [s * 0.7, 0.35, s < 0 ? 0.35 : -0.35]); for (const f of [-1, 1]) { const p = [[s * w / 2, -0.55, f * 0.35], [s * 0.7, 0.35, f * 0.35], [s * w / 2, 0.35, f * 0.35]]; if (s * f > 0) a.face(p[0], p[2], p[1]); else a.face(p[0], p[1], p[2]); } W.collider(x + s * (w / 2 + 0.7) - 0.7, z - 0.35, x + s * (w / 2 + 0.7) + 0.7, z + 0.35, g + 1.5); } a.col(TILES[0], TILE).box(-w / 2 - 1.6, 1.5, -0.5, w / 2 + 1.6, 1.62, 0.5); d.at(x, g, z).col('#ffd08a', GLOW).box(-0.13, 0, -0.13, 0.13, 0.3, 0.13); W.lamps.push({ x, y: g + 0.1, z, small: true, pool: 11 }); }
  for (const [x0, z0, x1, z1] of [[742.5, 470, 751, 470], [760, 466.6, 760, 473.6], [770.6, 443.6, 770.6, 437.4], [787, 471.4, 779, 470.4], [742, 499.6, 742, 512], [776, 499.6, 776, 512]]) { const g0 = y(x0, z0) + 4.6, g1 = y(x1, z1) + 4.6, n = Math.round(Math.hypot(x1 - x0, z1 - z0) / 0.55), at = (t) => [mix(x0, x1, t), mix(g0, g1, t) - Math.sin(t * N) * 0.55, mix(z0, z1, t)]; d.at(0, 0, 0); let p = at(0); for (let i = 1; i <= n; i++) { const q = at(i / n); d.col('#e8e2d2', PLAIN).rod(p, q, 0.012, 3); const m = p.map((v, k) => (v + q[k]) / 2); d.col(['#e4572e', '#ffd166', '#1f8f9c', '#f7f3ea', '#d8487e'][i % 5], PLAIN, -1); const A = [p[0], p[1], p[2]], B = [q[0], q[1], q[2]], C = [m[0], m[1] - 0.42, m[2]]; d.face(A, C, B); d.face(B, C, A); d.w = 0; p = q; } }
  for (const [x, z] of [[727, 471.8], [744.6, 467.8], [769.8, 471.6], [786.6, 470], [798, 475], [730, 438.4], [752.4, 442], [771, 439.2], [786.6, 445.2], [803, 449.4], [750.4, 491], [781, 490.6]]) lamp(x, z, 0, 'park');
  board(d, 'pueblo', 724.6, y(724.6, 473.6) + 2, 474, HP, 4, 2); W.collider(724.4, 472.2, 724.8, 475.8, y(724.6, 474) + 3);
}

function harbour(S) {
  const { W, zone, lamp, rng, keep } = S, { a, d } = zone('puerto'), g = 0.7, N = Math.PI; keep(735, 511, 820, 553);
  // fish market: open arcade on the quay
  { const X = 797, Z = 517.4, w = 14, dp = 5; a.at(X, g, Z).col(WHITE, LIME); for (let i = 0; i <= 4; i++) for (const s of [-1, 1]) { const u = -w / 2 + i * w / 4; a.box(u - 0.28, 0, s * dp / 2 - 0.28, u + 0.28, 3.3, s * dp / 2 + 0.28); W.collider(X + u - 0.28, Z + s * dp / 2 - 0.28, X + u + 0.28, Z + s * dp / 2 + 0.28, g + 3.3); } a.col('#1f5f8a', PLAIN).box(-w / 2 - 0.3, 3.3, -dp / 2 - 0.3, w / 2 + 0.3, 3.9, dp / 2 + 0.3, 'D'); a.gable(-w / 2 - 0.3, -dp / 2 - 0.3, w / 2 + 0.3, dp / 2 + 0.3, 3.9, 1.5, 0.35, TILES[2]); W.collider(X - w / 2, Z - dp / 2, X + w / 2, Z + dp / 2, g + 4.6, { y0: g + 3.3 });
    for (const u of [-4.6, 0, 4.6]) { d.at(X + u, g, Z).col('#dfe6e6', PLAIN).box(-1.4, 0.75, -0.6, 1.4, 0.87, 0.6, 'D'); d.col('#7f8a8c', PLAIN).box(-1.2, 0, -0.45, -1.05, 0.75, 0.45); d.box(1.05, 0, -0.45, 1.2, 0.75, 0.45); d.col('#eaf4f6', PLAIN).box(-1.3, 0.87, -0.5, 1.3, 0.93, 0.5); for (let k = 0; k < 9; k++) { d.at(X + u - 1.05 + k * 0.26, g + 0.96, Z + (k % 3 - 1) * 0.28, k * 0.9).col(['#9fb4bd', '#c47a62', '#b9c4c6'][k % 3], PLAIN).ball(0, 0, 0, 0.17, 0.35, 6, 3); } W.collider(X + u - 1.4, Z - 0.6, X + u + 1.4, Z + 0.6, g + 0.93); d.at(X + u, g, Z).col('#ffd9a0', GLOW).cyl(0, 2.9, 0, 0.2, 0.06, 0.16, 8); W.lamps.push({ x: X + u, y: g + 2.8, z: Z, small: true }); } const [u0, v0, u1, v1] = boardUV('lonja'); a.at(X, g, Z + dp / 2 + 0.32).col('#ffffff', SIGN).quad([-2.4, 3.3, 0], [2.4, 3.3, 0], [2.4, 3.9, 0], [-2.4, 3.9, 0], u0, v0, u1, v1); a.at(X, g, Z - dp / 2 - 0.32, N).quad([-2.4, 3.3, 0], [2.4, 3.3, 0], [2.4, 3.9, 0], [-2.4, 3.9, 0], u0, v0, u1, v1); }
  // crane, nets, pots, bollards
  a.at(815.5, 1.1, 524, -HP).col('#d8a030', PLAIN).box(-0.9, 0, -0.9, 0.9, 0.5, 0.9); a.cyl(0, 0.5, 0, 0.32, 0.26, 4.6, 8, 1); a.rod([0, 4.7, 0], [-1, 6.4, 5.6], 0.13, 5).rod([0, 5.1, 0], [0, 6.6, -1.2], 0.09, 4).rod([0, 6.6, -1.2], [-1, 6.4, 5.6], 0.03, 3); d.at(815.5, 1.1, 524, -HP).col('#23272b', PLAIN).rod([-1, 6.4, 5.6], [-1, 2.6, 5.6], 0.02, 3).ball(-1, 2.5, 5.6, 0.16, 1.2, 6, 4); W.collider(814.6, 523.1, 816.4, 524.9, 6);
  for (let x = 745; x < 812; x += 7.4) { d.at(x, g, 521.4).col('#2b2f33', PLAIN).cyl(0, 0, 0, 0.17, 0.13, 0.42, 7).cyl(0, 0.42, 0, 0.27, 0.24, 0.14, 7, 1); W.collider(x - 0.2, 521.2, x + 0.2, 521.6, g + 0.56); }
  for (const [x, z, n] of [[745, 516, 5], [752.6, 515.4, 4], [769, 515.6, 6], [786, 515.6, 4], [808, 516.6, 5]]) { for (let k = 0; k < n; k++) { const u = x + (k % 3) * 0.72, h = g + (k >= 3 ? 0.42 : 0); d.at(u + hsh(k, x | 0) * 0.1, h, z + hsh(x | 0, k) * 0.2, hsh(k, 4) * 0.4).col(['#3f8f96', '#c9803a', '#3b6a9a', '#b5482f'][(k + (x | 0)) % 4], PLANK).box(-0.33, 0, -0.24, 0.33, 0.38, 0.24); } W.collider(x - 0.35, z - 0.3, x + 1.8, z + 0.45, g + 0.6); d.at(x + 2.6, g, z + 0.2, x).col('#4f8f7a', PALMA).ball(0, 0.08, 0, 0.85, 0.42, 9, 4); d.col('#e4872e', PLAIN); for (let k = 0; k < 5; k++) d.ball(Math.cos(k * 1.3) * 0.5, 0.36, Math.sin(k * 1.3) * 0.5, 0.1, 1, 5, 3); }
  // breakwater: boulders on the sea side, two lights at the mouth
  const rocks = (x0, z0, x1, z1, n) => { for (let i = 0; i < n; i++) { const t = i / (n - 1), q = hsh(i, x0 | 0), x = mix(x0, x1, t) + (q - 0.5) * 1.6, z = mix(z0, z1, t) + (hsh(x0 | 0, i) - 0.5) * 1.6; boulder(a, x, -0.7 + q * 0.7, z, 1.2 + q * 0.9, i + x0); } }; rocks(734.4, 519, 734.4, 553, S.low ? 9 : 16); rocks(736, 553.6, 773.6, 553.6, S.low ? 9 : 17); rocks(819.6, 527, 819.6, 548, S.low ? 5 : 9);
  for (const [x, z, h, c, l] of [[769.6, 549.6, 1.1, '#2f8f52', '#5aff8c'], [815.5, 544.6, 1.1, '#c8402a', '#ff5a4a']]) { a.at(x, h, z).col('#e9dfc8', MASON).cyl(0, 0, 0, 1.1, 1, 0.8, 8, 1); a.col(c, PLAIN).cyl(0, 0.8, 0, 0.62, 0.42, 4, 10); a.col(WHITE, PLAIN).cyl(0, 2.2, 0, 0.56, 0.5, 0.9, 10); a.col('#2b2f33', PLAIN).cyl(0, 4.8, 0, 0.75, 0.75, 0.12, 10, 1); a.col(l, GLOW).cyl(0, 4.92, 0, 0.3, 0.3, 0.6, 8); a.col(c, PLAIN).cyl(0, 5.52, 0, 0.45, 0.02, 0.45, 8); W.collider(x - 0.95, z - 0.95, x + 0.95, z + 0.95, h + 5); W.lamps.push({ x, y: h + 5.2, z, big: true, pool: 12, col: l }); }
  for (const [x0, z0, x1, z1] of [[736, 516, 736.5, 552], [736, 551.5, 772, 552], [817.5, 518, 818, 547]]) { a.at(0, 1.1, 0).col('#cdbd99', MASON).box(x0, 0, z0, x1, 0.95, z1); W.collider(x0, z0, x1, z1, 2.05); }
  // fishing boats: hull with a sheer line, cabin or mast; they rock at their moorings
  const boats = [[752, 545.4, HP, 0, 0], [762.4, 545.6, HP + 0.04, 1, 1], [785, 527, 0.02, 2, 0], [785.1, 535, N, 3, 1], [791.2, 526.6, 0, 4, 1], [791.2, 534.6, N + 0.03, 1, 0], [744.6, 531, 0.03, 2, 1], [809.6, 531, N, 0, 0], [803, 524.6, HP, 3, 0]];
  boats.forEach(([x, z, r, c, m], i) => { boat(a, d, x, z, r, COLORS[c], m, i + 2); const s = Math.abs(Math.sin(r)) > 0.5, hx = s ? 3.1 : 1.1, hz = s ? 1.1 : 3.1; W.collider(x - hx, z - hz, x + hx, z + hz, 0.55); });
  // pontoon posts, benches, lamps, palms along the promenade
  for (let z = 525; z < 540; z += 4.8) { W.lamps.push({ x: 788.8, y: 1.6, z, small: true, pool: 6, size: 0.6 }); d.at(788.75, 0.35, z).col('#f2efe6', PLAIN).box(-0.1, 0, -0.1, 0.1, 1.1, 0.1); d.col('#ffe2b0', GLOW).box(-0.11, 1.1, -0.11, 0.11, 1.26, 0.11); }
  for (let x = 746, i = 0; x < 812; x += 11, i++) lamp(x, 513, N, 'street'); for (const x of [751.5, 762.6, 784.6, 806.6]) W.tpl(W.T.bench, x, g, 514.8, 0); lamp(739, 526, HP, 'park'); lamp(739, 540, HP, 'park'); lamp(756, 549, N, 'park'); lamp(815.5, 532, 0, 'park');
  for (const x of [750.6, 757, 766.5, 781.5, 804.4]) palm(S, x, 511.9, 0.8 + rng() * 0.25);
  board(d, 'cartas', 745.2, 3.2, 512.2, 0, 2.2, 1.6);
}
function boulder(g, x, yy, z, r, seed) { const n = Math.floor(seed * 13) & 1023, i0 = g.p.length / 3; g.at(x, yy, z, seed * 2.4).col('#ffffff', ROCK).ball(0, 0, 0, r, 0.72, 7, 4); for (let i = i0; i < g.p.length / 3; i++) { const k = (i - i0) % 8 === 7 ? i - 7 : i, q = 0.78 + hsh(((k - i0) >> 3) * 3 + n, (k - i0) & 7) * 0.42; const j = Math.floor((k - i0) / 8); if (j === 0 || j === 4) continue; g.p[i * 3] = x + (g.p[i * 3] - x) * q; g.p[i * 3 + 1] = yy + (g.p[i * 3 + 1] - yy) * q; g.p[i * 3 + 2] = z + (g.p[i * 3 + 2] - z) * q; } }
function boat(a, d, x, z, rot, hex, mast, ph) {
  const st = [[-3.1, 0.7, 0.55], [-2, 1.0, 0.42], [0, 1.15, 0.38], [1.7, 0.85, 0.55], [2.7, 0.4, 0.8], [3.3, 0.03, 1.05]], sec = ([q, w, h]) => [[-w, h, q], [-w * 0.86, 0.05, q], [-w * 0.35, -0.42, q], [w * 0.35, -0.42, q], [w * 0.86, 0.05, q], [w, h, q]];
  a.at(x, SEA + 0.12, z, rot); for (let i = 0; i < st.length - 1; i++) { const A = sec(st[i]), B = sec(st[i + 1]); for (let k = 0; k < 5; k++) { a.col(k === 0 || k === 4 ? WHITE : hex, PLAIN, ph); a.quad(B[k], A[k], A[k + 1], B[k + 1]); } a.col(hex, PLAIN, ph); for (const s of [0, 5]) { const p = A[s], q = B[s], u = [p[0], p[1] + 0.1, p[2]], v = [q[0], q[1] + 0.1, q[2]]; if (s) { a.quad(p, q, v, u); a.quad(q, p, u, v); } else { a.quad(q, p, u, v); a.quad(p, q, v, u); } } a.col('#b08a5c', PLANK, ph); a.quad([A[0][0] * 0.95, 0.22, A[0][2]], [A[5][0] * 0.95, 0.22, A[0][2]], [B[5][0] * 0.95, 0.22, B[0][2]], [B[0][0] * 0.95, 0.22, B[0][2]]); a.quad([B[0][0] * 0.95, 0.22, B[0][2]], [B[5][0] * 0.95, 0.22, B[0][2]], [A[5][0] * 0.95, 0.22, A[0][2]], [A[0][0] * 0.95, 0.22, A[0][2]]); }
  { const A = sec(st[0]); a.col(hex, PLAIN, ph); a.quad(A[1], A[4], A[5], A[0]); a.quad(A[2], A[3], A[4], A[1]); }
  d.at(x, SEA + 0.12, z, rot).col(WHITE, PLAIN, ph); if (mast) { d.col('#c79b62', PLAIN, ph).rod([0, 0.2, 0.6], [0, 4.6, 0.4], 0.06, 5).rod([0, 1.5, 0.5], [0, 1.9, -2.6], 0.05, 4); d.col('#f1e6cf', PLAIN, ph).rod([0, 1.72, 0.3], [0, 2.02, -2.5], 0.15, 6); d.col('#e8e2d2', PLAIN, ph).rod([0, 4.6, 0.4], [0, 1.1, 3.2], 0.012, 3).rod([0, 4.6, 0.4], [0, 0.6, -3], 0.012, 3); } else { d.box(-0.62, 0.2, -1.5, 0.62, 1.75, 0.2); d.col(hex, PLAIN, ph).box(-0.75, 1.75, -1.7, 0.75, 1.86, 0.4); d.col('#16323c', PLAIN, ph).box(-0.5, 1.05, 0.2, 0.5, 1.55, 0.22); }
  d.col('#e4872e', PLAIN, ph); for (const s of [-1, 1]) d.ball(s * 1.18, 0.2, -0.6, 0.14, 1.4, 6, 3); d.col('#8a6a44', PLANK, ph).box(-0.9, 0.42, 1.0, 0.9, 0.5, 1.35).box(-1, 0.42, -2.4, 1, 0.5, -2);
}
const palm = (S, x, z, sc) => { const { W, rng } = S, i = (rng() * 4) | 0, r = rng() * TAU, g = S.y(x, z) - 0.1, t = [0.9 + rng() * 0.2, 0.95 + rng() * 0.15, 0.85 + rng() * 0.2]; W.tpl(W.T.palms[i], x, g, z, r, sc, S.M_FOL, t); W._tierForce = 2; W.tpl(W.T.palmsFar[i], x, g, z, r, sc, S.M_FOL, t); W._tierForce = null; W.collider(x - 0.3, z - 0.3, x + 0.3, z + 0.3, g + 6 * sc, { walk: false }); };

function beach(S) {
  const { W, zone, lamp, rng, keep, low } = S, N = Math.PI, { a, d } = zone('playa'), g = 1.1; keep(843, 517, 874, 534);
  // the bar: a round roof of palm on eight posts, counter, tables on the deck, strings of bulbs
  const X = 854.6, Z = 526; a.at(X, g, Z); for (let k = 0; k < 8; k++) { const q = (k + 0.5) / 8 * TAU, px = Math.cos(q) * 4.3, pz = Math.sin(q) * 4.3; a.col('#7d5a38', PLANK).cyl(px, 0, pz, 0.13, 0.11, 3, 6); W.collider(X + px - 0.14, Z + pz - 0.14, X + px + 0.14, Z + pz + 0.14, g + 3); }
  a.col('#cbaa6b', PALMA).cyl(0, 2.75, 0, 5.6, 2.9, 1.5, 18).cyl(0, 4.1, 0, 3.1, 0.15, 1.8, 14); a.col('#8a6a3c', PALMA); { const i0 = a.p.length / 3; a.cyl(0, 2.75, 0, 5.6, 0.2, 2.9, 18); for (let i = a.i.length - 18 * 6; i < a.i.length; i += 3) [a.i[i], a.i[i + 1]] = [a.i[i + 1], a.i[i]]; for (let i = i0; i < a.n.length / 3; i++) a.n[i * 3 + 1] = -0.8; }
  a.col('#a4713f', PLANK); for (const [x0, z0, x1, z1] of [[-2.6, 1.5, 2.6, 2.1], [-2.6, -2.1, -2, 1.5], [2, -2.1, 2.6, 1.5], [-2, -2.1, 2, -1.7]]) { a.box(x0, 0, z0, x1, z0 === -2.1 && x0 === -2 ? 2.2 : 1.08, z1); W.collider(X + x0, Z + z0, X + x1, Z + z1, g + (z0 === -2.1 && x0 === -2 ? 2.2 : 1.08)); } d.at(X, g, Z).col('#e8d6b0', PLANK).box(-2.75, 1.08, 1.4, 2.75, 1.16, 2.25).box(-2.7, 1.08, -2.1, -1.9, 1.16, 1.5).box(1.9, 1.08, -2.1, 2.7, 1.16, 1.5);
  for (let r = 0; r < 2; r++) { d.col('#6b4c30', PLANK).box(-1.9, 1.25 + r * 0.45, -1.7, 1.9, 1.29 + r * 0.45, -1.45); for (let k = 0; k < 13; k++) d.col(['#2f7d4a', '#b5482f', '#d9a441', '#7ab6c0', '#efe6d2'][(k + r * 2) % 5], PLAIN).cyl(-1.75 + k * 0.29, 1.29 + r * 0.45, -1.58, 0.05, 0.03, 0.28, 5); } for (const u of [-2, -0.7, 0.7, 2]) { d.col('#c9803a', PLAIN).cyl(u, 0.72, 2.95, 0.2, 0.2, 0.07, 8, 1); d.col('#4a4f55', PLAIN).cyl(u, 0, 2.95, 0.05, 0.05, 0.72, 5); }
  for (let k = 0; k < 16; k++) { const q = k / 16 * TAU; d.col(['#ffb95e', '#ff7a4a', '#ffe08a', '#6fe0d2'][k % 4], GLOW).ball(Math.cos(q) * 5.4, 2.62, Math.sin(q) * 5.4, 0.1, 1, 5, 3); } W.lamps.push({ x: X, y: g + 2.6, z: Z, big: true, pool: 16, size: 2 }); board(d, 'bar', X, g + 4.1, Z + 4.7, 0, 4.4, 0); board(d, 'bar', X, g + 4.1, Z - 4.7, N, 4.4, 0, false);
  for (const [x, z] of [[863, 523.4], [865.4, 528.4], [861.6, 528.8]]) { W.tpl(W.T.cafeSet, x, g, z, x); W.collider(x - 0.45, z - 0.45, x + 0.45, z + 0.45, g + 0.8); } W.places.bar = { x: X, z: 533, name: 'Chiringuito La Marea' };
  d.at(0, g, 0).col('#7d5a38', PLANK); for (const [x0, z0, x1, z1] of [[848, 521, 848.1, 531], [867.9, 521, 868, 531]]) { d.box(x0, 0.9, z0, x1, 1, z1); for (let z = z0; z <= z1; z += 2) d.box(x0 - 0.02, 0, z - 0.05, x1 + 0.02, 0.95, z + 0.05); W.collider(x0, z0, x1, z1, g + 1); }
  // two steps down to the sand on each open side
  for (const [x0, x1, z, s] of [[850, 859, 531, 1], [850, 866, 521, -1]]) { a.at(0, g, 0).col('#a98257', PLANK).box(x0, -0.95, s > 0 ? z : z - 0.5, x1, -0.35, s > 0 ? z + 0.5 : z); W.collider(x0, s > 0 ? z : z - 0.5, x1, s > 0 ? z + 0.5 : z, g - 0.35, { walk: true }); }
  // sunshades of straw with their loungers, a lifeguard's chair, a stranded boat, small pedal boats
  const shade = (x, z, k) => { const h = S.y(x, z); if (h < 0) return; W.collider(x - 0.1, z - 0.1, x + 0.1, z + 0.1, h + 2.2, { walk: false }); d.at(x, h, z, k).col('#8a6a44', PLANK).cyl(0, -0.3, 0, 0.06, 0.05, 2.6, 5); d.col('#cbaa6b', PALMA).cyl(0, 2.05, 0, 1.55, 0.08, 0.75, 10); for (const s of [-1, 1]) { d.at(x + s * 1.25, S.y(x + s * 1.25, z + 0.3), z + 0.3, N + s * 0.06).col('#f4efe2', PLANK).box(-0.33, 0.22, -0.95, 0.33, 0.3, 0.55, 'D').quad([-0.33, 0.3, 0.55], [-0.33, 0.78, 1.05], [0.33, 0.78, 1.05], [0.33, 0.3, 0.55]); } };
  for (let i = 0; i < 9; i++) for (let j = 0; j < 2; j++) if ((i * 3 + j) % 5) shade(876 + i * 6.4 + j * 2.4, 524.5 + j * 5.6 + Math.sin(i) * 0.6, i); for (const [x, z] of [[812.5, 341.4], [818, 340.2], [828.5, 341.8]]) shade(x, z, 1);
  { const x = 843, z = 533, h = S.y(x, z); a.at(x, h, z).col(WHITE, PLANK); for (const [u, v] of [[-0.8, -0.8], [0.8, -0.8], [-0.8, 0.8], [0.8, 0.8]]) a.rod([u, -0.3, v], [u * 0.7, 2.3, v * 0.7], 0.06, 4); a.box(-0.8, 2.3, -0.8, 0.8, 2.4, 0.8, 'D'); a.col('#c8402a', PLANK).box(-0.8, 2.4, -0.8, 0.8, 3.4, -0.7).box(-0.7, 2.75, -0.7, 0.7, 2.85, 0.1, 'D'); a.col('#ffd166', PLAIN, 0).rod([0.75, 2.4, -0.75], [0.75, 5, -0.75], 0.03, 4); a.col('#2f8f52', PLAIN, -1.6); a.quad([0.75, 4.2, -0.75], [1.9, 4.2, -0.75], [1.9, 4.95, -0.75], [0.75, 4.95, -0.75]); a.quad([1.9, 4.2, -0.76], [0.75, 4.2, -0.76], [0.75, 4.95, -0.76], [1.9, 4.95, -0.76]); a.w = 0; W.collider(x - 0.7, z - 0.7, x + 0.7, z + 0.7, h + 2.4); }
  boat(a, d, 836.4, 534.2, 0.5, '#2a8f8a', 0, 0); for (let i = 0; i < (low ? 4 : 8); i++) { const x = 822 + i * 0.4, z = 523 + i * 0.9; boulder(d, x + rng(), S.y(x, z) - 0.1, z, 0.4 + rng() * 0.4, i + 60); }
  for (const [x, z] of [[846, 516], [872, 520.6], [884, 520.4], [903, 519], [919, 516], [934, 511], [872.6, 533], [806.6, 348], [829.5, 350.4], [694, 447.5], [692.6, 434.5], [696, 452]]) palm(S, x, z, 0.75 + rng() * 0.35); for (const [x, z, r] of [[838, 516.8, N], [872, 519, N], [896, 520.6, N], [922, 516, N + 0.4]]) lamp(x, z, r); lamp(846.4, 532.4, 0, 'park'); lamp(870.6, 526, 0, 'park');
  // jetty of the west cove
  d.at(0, 0, 0); for (let x = 664; x < 683; x += 6) { d.at(x, 0.3, 442.7).col('#f2efe6', PLAIN).box(-0.08, 0, -0.08, 0.08, 1, 0.08); d.col('#ffe2b0', GLOW).box(-0.09, 1, -0.09, 0.09, 1.14, 0.09); W.lamps.push({ x, y: 1.4, z: 442.7, small: true, pool: 6, size: 0.6 }); }
}

function camp(S) {
  const { W, zone, y, lamp, keep, wall } = S, N = Math.PI, { a, d } = zone('camping'), g = 3.1, out = []; keep(866, 471, 924, 501);
  // the gate on the road, the lane of gravel, ten places with their post of light and water between hedges
  a.at(0, 0, 0).col('#d6c49e', GRAVEL); const lane = (x0, z0, x1, z1) => { S.drape(a, x0, z0, x1, z1); W._fill(x0, z0, x1, z1, 7); }; lane(867, 482, 923, 489); lane(890, 489, 898, 508);
  for (let i = 0; i < 10; i++) { const up = i < 5, k = i % 5, x = up ? 872.4 + k * 11.2 : k < 2 ? 870.6 + k * 8 : 902.4 + (k - 2) * 8, z = up ? 477 : 494.4, r = up ? N : 0, w = up ? 4.4 : 3.5;
    out.push({ x, z, y: g, heading: r + N, n: i + 1 }); a.at(0, 0, 0).col('#bfae8a', GRAVEL); lane(x - w, z - 5, x + w, z + 5); const px = w + 0.35; d.at(x, g, z, r).col('#e9e4d6', PLAIN).box(px - 0.15, 0, 2.6, px + 0.15, 1.15, 2.95); d.col('#1f6fa8', PLAIN).box(px - 0.18, 1.15, 2.57, px + 0.18, 1.25, 2.98).cyl(px - 0.2, 0.55, 2.8, 0.05, 0.05, 0.16, 5, 1); d.col('#23272b', PLAIN).box(px - 0.17, 0.75, 2.66, px - 0.14, 0.98, 2.88); d.col('#ffe2b0', GLOW).box(px - 0.1, 1.25, 2.68, px + 0.1, 1.33, 2.88);
    const c = Math.round(Math.cos(r)); W.lamps.push({ x: x + px * c, y: g + 1.3, z: z + 2.8 * c, small: true, pool: 6, size: 0.5 }); W.collider(x + px * c - 0.18, z + 2.8 * c - 0.18, x + px * c + 0.18, z + 2.8 * c + 0.18, g + 1.25); const [u0, v0, u1, v1] = boardUV('n' + (i + 1)); d.col('#ffffff', SIGN).quad([-w - 0.1, 0.5, 4.95], [-w + 0.5, 0.5, 4.95], [-w + 0.5, 1.1, 4.95], [-w - 0.1, 1.1, 4.95], u0, v0, u1, v1); d.col('#7d5a38', PLANK).box(-w + 0.1, 0, 4.85, -w + 0.3, 1.15, 4.93);
    for (let q = 0; q < 4; q++) W.tpl(S.T.hedge, x + (-w - 0.4) * c, g - 0.05, z + (-4 + q * 2.4) * c, HP, 1, S.M_FOL); if (i % 3 === 1) { d.at(x - (w - 0.92) * c, g, z - 1 * c, r).col('#a98257', PLANK).box(-0.45, 0.7, -0.9, 0.45, 0.77, 0.9, 'D').box(-0.95, 0.42, -0.9, -0.65, 0.48, 0.9, 'D').box(0.65, 0.42, -0.9, 0.95, 0.48, 0.9, 'D').box(-0.7, 0, -0.65, 0.7, 0.7, -0.55).box(-0.7, 0, 0.55, 0.7, 0.7, 0.65); W.collider(x - (w - 0.92) * c - 0.9, z - c - 0.9, x - (w - 0.92) * c + 0.9, z - c + 0.9, g + 0.77); } }
  // reception hut and washrooms
  const hut = (x, z, r, w, dp, sign, tone) => { a.at(x, g, z, r).col('#e6cfa4', PLANK).box(-w / 2, -0.6, -dp, w / 2, 2.7, 0, 't'); a.gable(-w / 2, -dp, w / 2, 0, 2.7, 1.1, 0.5, '#7f5b3a', '#e6cfa4'); wall(x, z, r, -w / 2, -dp, w / 2, 0, g + 2.9); a.at(x, g, z, r).col(tone, PLANK).quad([-0.5, 0, 0.02], [0.5, 0, 0.02], [0.5, 2.05, 0.02], [-0.5, 2.05, 0.02]); for (const s of [-1, 1]) if (w > 4) a.col('#ffffff', GLASS).quad([s * (w / 2 - 1.1) - 0.5, 1, 0.02], [s * (w / 2 - 1.1) + 0.5, 1, 0.02], [s * (w / 2 - 1.1) + 0.5, 1.9, 0.02], [s * (w / 2 - 1.1) - 0.5, 1.9, 0.02], 7 + s, x | 0, 7 + s, x | 0); board(d, sign, x + Math.sin(r) * 0.12, g + 2.15, z + Math.cos(r) * 0.12, r, 2.6, 0, false); W.lamps.push({ x: x + Math.sin(r), y: g + 2.6, z: z + Math.cos(r), small: true, pool: 9 }); };
  hut(887.2, 499, HP, 5, 3.8, 'recep', '#2f6b4a'); hut(925.8, 485.6, -HP, 8, 4.2, 'aseos', '#1f6fa8'); keep(925, 480, 932, 491);
  for (const s of [-1, 1]) { const x = 894 + s * 4.4, z = 502.6, h = y(x, z); a.at(x, h, z).col('#8a6844', PLANK).box(-0.22, -0.5, -0.22, 0.22, 4.6, 0.22); W.collider(x - 0.22, z - 0.22, x + 0.22, z + 0.22, h + 4.6); } const gh = y(894, 502.6); a.at(894, gh, 502.6).col('#8a6844', PLANK).box(-4.9, 4.4, -0.15, 4.9, 4.7, 0.15, 'D'); board(a, 'camping', 894, gh + 4.8, 502.6, 0, 6.4, 0);
  // fire ring with logs, two tents, washing line
  { const x = 927, z = 495.4, h = y(x, z); d.at(x, h, z); d.col('#8f8574', ROCK); for (let k = 0; k < 9; k++) d.ball(Math.cos(k * 0.7) * 0.75, 0.05, Math.sin(k * 0.7) * 0.75, 0.22, 0.8, 5, 3); d.col('#ff8a3a', GLOW).cyl(0, 0, 0, 0.34, 0.02, 0.55, 6); W.lamps.push({ x, y: h + 0.6, z, small: true, pool: 8, col: '#ff8a3a' }); W.collider(x - 0.8, z - 0.8, x + 0.8, z + 0.8, h + 0.4); d.col('#8a6844', PLANK); for (const q of [0.4, 2.2, 3.9]) { const u = x + Math.sin(q) * 2, v = z + Math.cos(q) * 2; d.at(u, y(u, v), v, q).rod([-0.8, 0.22, 0], [0.8, 0.22, 0], 0.22, 7); } }
  lamp(868, 485.4, HP, 'park'); lamp(885, 490.2, 0, 'park'); lamp(900.6, 490.4, 0, 'park'); lamp(888.6, 505.4, 0, 'park'); lamp(922, 481.4, 0, 'park');
  W.places.camping = { x: 894, z: 486, y: g, name: 'Camping Los Pinos', heading: N, pitches: out, gate: { x: 894, z: 506 } };
}

function workshop(S) {
  const { W, zone, lamp, keep, y } = S, { a, d } = zone('taller'), g = 1.75, X0 = 827, X1 = 845, Zb = 476, Zf = 487, H = 5; keep(822, 472, 866, 501);
  // open hall of three walls: cars roll straight in from the yard
  a.at(0, g, 0).col('#f3ead6', LIME); const w = (x0, z0, x1, z1, y0 = -0.4, y1 = H) => { a.box(x0, y0, z0, x1, y1, z1, y0 > 0 ? 'D' : ''); W.collider(x0, z0, x1, z1, g + y1, y0 > 0 ? { y0: g + y0 } : null); }; w(X0, Zb, X1, Zb + 0.3); w(X0, Zb, X0 + 0.3, Zf); w(X1 - 0.3, Zb, X1, Zf); w(X0, Zf - 0.35, X0 + 1.2, Zf); w(X1 - 1.2, Zf - 0.35, X1, Zf); w(835.4, Zf - 0.35, 836.6, Zf); w(X0, Zf - 0.35, X1, Zf, 3.7, H);
  a.col('#1f6f73', PLAIN).box(X0 - 0.03, 0, Zf - 0.4, X1 + 0.03, 0.55, Zf + 0.02, 'fblrtD'); a.col('#8d9696', SHEET, 0.5); const m = (X0 + X1) / 2; a.quad([X0 - 0.4, H - 0.1, Zf + 0.5], [m, H + 2, Zf + 0.5], [m, H + 2, Zb - 0.4], [X0 - 0.4, H - 0.1, Zb - 0.4]); a.quad([m, H + 2, Zf + 0.5], [X1 + 0.4, H - 0.1, Zf + 0.5], [X1 + 0.4, H - 0.1, Zb - 0.4], [m, H + 2, Zb - 0.4]); a.quad([m, H + 1.95, Zf + 0.5], [X0 - 0.4, H - 0.15, Zf + 0.5], [X0 - 0.4, H - 0.15, Zb - 0.4], [m, H + 1.95, Zb - 0.4]); a.quad([X1 + 0.4, H - 0.15, Zf + 0.5], [m, H + 1.95, Zf + 0.5], [m, H + 1.95, Zb - 0.4], [X1 + 0.4, H - 0.15, Zb - 0.4]); a.col('#f3ead6', LIME); for (const [z, f] of [[Zf, 1], [Zf - 0.3, -1], [Zb, -1], [Zb + 0.3, 1]]) { const A = [X0, H, z], B = [X1, H, z], C = [m, H + 2, z]; if (f > 0) a.face(A, B, C); else a.face(B, A, C); } W.collider(X0, Zb, X1, Zf, g + H + 1, { y0: g + H });
  a.col('#a9a294', PAVE).quad([X0, 0.03, Zf], [X1, 0.03, Zf], [X1, 0.03, Zb], [X0, 0.03, Zb]); board(a, 'taller', m, g + 4.05, Zf + 0.1, 0, 7, 0, false);
  // inside: hoist, bench and tools, tyres, oil drums, a motor on its stand
  d.at(831.4, g, 481.6).col('#c8402a', PLAIN); for (const s of [-1, 1]) { d.box(s * 1.55 - 0.16, 0, -0.2, s * 1.55 + 0.16, 3.3, 0.2); W.collider(831.4 + s * 1.55 - 0.16, 481.4, 831.4 + s * 1.55 + 0.16, 481.8, g + 3.3); } d.box(-1.55, 3.2, -0.12, 1.55, 3.34, 0.12, 'D'); d.col('#2b2f33', PLAIN).box(-1.4, 0.04, -1.5, -1.05, 0.14, 1.5).box(1.05, 0.04, -1.5, 1.4, 0.14, 1.5);
  d.at(0, g, 0).col('#8a6844', PLANK).box(838, 0.85, 476.4, 843.6, 0.95, 477.2, 'D').box(838.1, 0, 476.4, 838.25, 0.85, 477.1).box(843.35, 0, 476.4, 843.5, 0.85, 477.1); W.collider(838, 476.4, 843.6, 477.2, g + 0.95); d.col('#d9b27a', PLANK).box(838.2, 1.25, 476.3, 843.4, 2.45, 476.36); for (let k = 0; k < 12; k++) d.col(['#c8402a', '#4a5056', '#e9b44c', '#1f6f73'][k % 4], PLAIN).box(838.5 + k * 0.4, 1.5 + (k % 3) * 0.16, 476.36, 838.62 + k * 0.4, 2.2, 476.42); d.col('#a8b0b4', PLAIN).box(839, 0.95, 476.5, 839.7, 1.2, 477).box(841.2, 0.95, 476.55, 841.8, 1.35, 476.95);
  const stack = (x, z, n) => { for (let k = 0; k < n; k++) d.at(x, g + k * 0.23, z).col('#1d1f22', PLAIN).cyl(0, 0, 0, 0.34, 0.34, 0.21, 9, 1); W.collider(x - 0.32, z - 0.32, x + 0.32, z + 0.32, g + n * 0.23); }; stack(844, 479.5, 5); stack(844, 480.4, 4); stack(828, 478, 5); stack(846.6, 486, 3); stack(847.4, 485.4, 2);
  for (const [x, z, c] of [[828, 480.4, '#2f6fb0'], [828, 481.2, '#c8402a'], [847, 482, '#d8a030']]) { d.at(x, g, z).col(c, PLAIN).cyl(0, 0, 0, 0.29, 0.29, 0.88, 9, 1); W.collider(x - 0.28, z - 0.28, x + 0.28, z + 0.28, g + 0.88); }
  d.at(841, g, 482.6, 0.4).col('#c8323a', PLAIN).box(-0.4, 0, -0.5, -0.3, 0.7, -0.4).box(0.3, 0, -0.5, 0.4, 0.7, -0.4).box(-0.45, 0.02, -0.5, 0.45, 0.1, 0.5); d.col('#9aa3a7', PLAIN).box(-0.3, 0.65, -0.42, 0.3, 1.05, 0.42); d.col('#5b6266', PLAIN).box(-0.34, 1.05, -0.4, -0.05, 1.22, 0.4).box(0.05, 1.05, -0.4, 0.34, 1.22, 0.4).cyl(0, 0.6, 0.45, 0.2, 0.2, 0.1, 8, 1); W.collider(840.5, 482.1, 841.5, 483.1, g + 1.2);
  for (const x of [831.4, 840.6]) { d.at(x, g, 481.6).col('#fff2d0', GLOW).box(-0.9, 4.3, -0.1, 0.9, 4.38, 0.1, 'D'); W.lamps.push({ x, y: g + 4.2, z: 481.6, small: true, pool: 11, size: 1.4 }); } W.sbox(833, g + 3.95, Zf + 0.55, 839, g + 4.03, Zf + 0.65, 'white', '#ffe9c0');
  // the fuel pump under its little roof, the low wall of the yard, a lamp
  { const x = 856.6, z = 494; a.at(x, g, z).col('#f3ead6', LIME).box(-0.35, 0, -2.3, 0.35, 3.6, -1.7).box(-0.35, 0, 1.7, 0.35, 3.6, 2.3); a.col('#c8402a', PLAIN).box(-2.6, 3.6, -3.4, 2.6, 4, 3.4, 'D'); W.collider(x - 2.6, z - 3.4, x + 2.6, z + 3.4, g + 4, { y0: g + 3.6 }); for (const s of [-1, 1]) W.collider(x - 0.35, z + s * 2 - 0.3, x + 0.35, z + s * 2 + 0.3, g + 3.6); a.col('#cdbf9f', PAVE).box(-0.8, 0, -2.6, 0.8, 0.14, 2.6); W.collider(x - 0.8, z - 2.6, x + 0.8, z + 2.6, g + 0.14); W.tpl(W.T.pump, x, g + 0.14, z, HP); W.collider(x - 0.35, z - 0.5, x + 0.35, z + 0.5, g + 1.9); (W.pumps ||= []).push({ x, z }); W.sbox(x - 1.8, g + 3.52, z - 0.2, x + 1.8, g + 3.6, z + 0.2, 'white', '#fff8e8'); W.lamps.push({ x, y: g + 3.4, z, pool: 13 }); board(d, 'gasoil', x, g + 4.05, z + 3.4, 0, 2.4, 0, false); }
  a.at(0, g, 0).col('#f3ead6', LIME); for (const [x0, z0, x1, z1] of [[823, 474, 863, 474.35], [862.65, 474, 863, 500], [823, 474, 823.35, 492]]) { const top = Math.max(0.8, y((x0 + x1) / 2, (z0 + z1) / 2) - g + 0.3); a.box(x0, -0.6, z0, x1, top, z1); W.collider(x0, z0, x1, z1, g + top); } lamp(849, 499.4, Math.PI); lamp(825, 499.4, Math.PI);
  W.places.tallerIsla = { x: 831.4, z: 490.5, y: g, name: 'Taller de la Isla', heading: 0, door: { x: 831.4, z: Zf }, bay: { x: 831.4, z: 481.6, w: 7.6, d: 10.6, h: 3.7 }, rect: [X0, X1, Zb, Zf] };
}

function factory(S) {
  const { W, zone, keep, rng, lamp } = S, { a, d } = zone('fabrica'), g = 14, B = '#b96a4c'; keep(833, 385, 874, 426);
  // hall of brick without a roof: walls with tall arched holes, broken along the top; three teeth of the roof still hold
  const run = (x0, z0, x1, z1, top, holes) => { const alongX = Math.abs(x1 - x0) > Math.abs(z1 - z0), L = alongX ? x1 - x0 : z1 - z0, t = 0.28; let u = 0; const box = (u0, u1, y0, y1) => { if (u1 - u0 < 0.05 || y1 - y0 < 0.05) return; const b = alongX ? [x0 + u0, z0 - t, x0 + u1, z0 + t] : [x0 - t, z0 + u0, x0 + t, z0 + u1]; a.at(0, g, 0).col(B, BRICK).box(b[0], y0, b[1], b[2], y1, b[3], y0 > 0 ? 'D' : ''); W.collider(...b, g + y1, y0 > 0.1 ? { y0: g + y0 } : null); }; for (const [c, w, s, h] of [...holes, [L, 0, 0, 0]]) { for (let q = u; q < c - w / 2 - 0.01; q += 2.1) box(q, Math.min(q + 2.1, c - w / 2), -0.6, top(q)); if (w) { box(c - w / 2, c + w / 2, -0.6, s); if (top(c) > h + 0.3) box(c - w / 2, c + w / 2, h, top(c)); if (s > 0) { d.at(0, g, 0).col('#4a3a30', PLAIN); if (alongX) d.box(c + x0 - 0.04, s, z0 - 0.04, c + x0 + 0.04, h, z0 + 0.04); else d.box(x0 - 0.04, s, z0 + c - 0.04, x0 + 0.04, h, z0 + c + 0.04); } } u = c + w / 2; } };
  const jag = (seed, lo, hi) => (q) => lo + (hi - lo) * Math.pow(hsh(Math.floor(q / 2.1), seed), 0.6); const bays = (n, L, s = 1.2, h = 4.4) => Array.from({ length: n }, (_, i) => [(i + 0.5) * L / n, 1.7, s, h]);
  run(849, 388, 871, 388, jag(3, 5.2, 7.2), bays(5, 22)); run(871, 388, 871, 404, jag(5, 5.4, 7.4), bays(4, 16)); run(849, 404, 871, 404, jag(9, 3, 6.8), [[3.5, 1.7, 1.2, 4.4], [9.6, 4.6, 0, 4.6], [18, 1.7, 1.2, 4.4]]); run(849, 388, 849, 404, jag(13, 4.6, 7), [[2.6, 1.7, 1.2, 4.4], [8, 3.4, 0, 4.2], [13.4, 1.7, 1.2, 4.4]]);
  for (const x of [853, 857.4, 861.8]) { a.at(0, g, 0).col(RUST, SHEET, 1); const q = [[x, 6.2, 403.7], [x, 6.2, 388.3], [x + 4.2, 8.4, 388.3], [x + 4.2, 8.4, 403.7]]; if (x < 860) { a.quad(q[1], q[0], q[3], q[2]); a.quad(q[0], q[1], q[2], q[3]); } a.col('#5a4a40', PLAIN); for (const z of [388.3, 396, 403.7]) a.rod([x, 6.2, z], [x + 4.2, 8.4, z], 0.07, 4).rod([x, 6.2, z], [x + 4.4, 6.2, z], 0.07, 4).rod([x + 4.2, 6.2, z], [x + 4.2, 8.4, z], 0.05, 4); } a.rod([849, 6.2, 396], [871, 6.2, 396], 0.12, 4);
  // travelling crane with an unfinished motor of ten cylinders still hanging from it, rows of rusty machines
  a.at(0, g, 0).col('#8a5a2a', SHEET, 0.8).box(849.3, 5.3, 390.6, 870.7, 5.7, 391).box(849.3, 5.3, 401, 870.7, 5.7, 401.4).box(863.6, 5.7, 390.4, 864.4, 6.3, 401.6, 'D'); d.at(864, g, 396).col('#3a3f44', PLAIN).rod([0, 5.7, 0], [0, 2.6, 0], 0.03, 4); engine(d, 864, g + 1.6, 396, 0.5, 5); W.collider(863.2, 395.2, 864.8, 396.8, g + 2.7, { y0: g + 1.4 });
  for (const [x, z, r] of [[853, 391, 0.1], [858, 390.8, 0], [867.8, 391.6, 1.5], [853.4, 401, 0]]) { d.at(x, g, z, r).col('#5d6a5f', SHEET, 0.9).box(-0.9, 0, -0.5, 0.9, 0.95, 0.5).box(-0.8, 0.95, -0.4, -0.1, 1.7, 0.4).box(0.3, 0.95, -0.25, 0.75, 1.35, 0.25); d.col('#4a4f52', SHEET, 0.7).cyl(0.1, 1.1, 0, 0.18, 0.18, 0.5, 7, 1); W.collider(x - 0.85, z - 0.75, x + 0.85, z + 0.75, g + 1.5); } for (let i = 0; i < 4; i++) engine(d, 867.6, g + 0.35, 395.6 + i * 1.7, 0.1 * i, 3 + (i % 3)); W.collider(866.8, 395, 868.4, 401.4, g + 1);
  // chimney with its crown, water tank on legs, heaps of bricks, sign fallen on one side
  a.at(844, g, 393).col(B, BRICK).box(-1.7, -0.6, -1.7, 1.7, 3, 1.7).cyl(0, 3, 0, 1.35, 0.85, 19, 12).cyl(0, 21.2, 0, 0.98, 1.12, 0.8, 12).cyl(0, 22, 0, 1.12, 0.9, 0.4, 12); a.col('#2a1d18', PLAIN).disc(0, 22.2, 0, 0.9, 10); W.collider(842.3, 391.3, 845.7, 394.7, g + 3); W.collider(843, 392, 845, 394, g + 21, { y0: g + 3, walk: false }); W.lamps.push({ x: 844, y: g + 22.8, z: 393, small: true, pool: 0, col: '#ff4a3a', size: 1.2, far: 1.3 }); W.sbox(843.88, g + 22.6, 392.88, 844.12, g + 22.9, 393.12, 'white', '#ff4a3a');
  a.at(866.6, g, 418.6).col('#5a4a40', SHEET, 0.8); for (const [u, v] of [[-1.2, -1.2], [1.2, -1.2], [-1.2, 1.2], [1.2, 1.2]]) { a.rod([u * 1.2, -0.3, v * 1.2], [u, 6, v], 0.1, 4); W.collider(866.6 + u * 1.1 - 0.14, 418.6 + v * 1.1 - 0.14, 866.6 + u * 1.1 + 0.14, 418.6 + v * 1.1 + 0.14, g + 6); } a.rod([-1.4, 1, -1.4], [1.3, 4.5, -1.3], 0.05, 4).rod([1.4, 1, 1.4], [-1.3, 4.5, 1.3], 0.05, 4).box(-1.4, 5.9, -1.4, 1.4, 6.05, 1.4, 'D').cyl(0, 6, 0, 1.7, 1.7, 2.6, 12).cyl(0, 8.6, 0, 1.85, 0.1, 0.8, 12); W.collider(865, 417, 868.2, 420.2, g + 8.6, { y0: g + 5.9 });
  for (const [x, z] of [[850.6, 406.4], [872, 406], [847.6, 403], [861, 402]]) for (let k = 0; k < 7; k++) d.at(x + rng() * 1.8 - 0.9, g + rng() * 0.12 - 0.05, z + rng() * 1.6 - 0.8, k * 1.3).col(['#a4553c', '#8d4530', '#b4694c'][k % 3], PLAIN).box(-0.24, 0, -0.14, 0.24, 0.2 + rng() * 0.2, 0.14);
  board(a, 'fabrica', 858.8, g + 4.9, 404.36, 0, 8, 0, false); a.at(0, 0, 0).col(B, BRICK); for (const [x0, z0, x1, z1, h] of [[834, 386, 834.5, 401.5, 1.8], [834, 411.5, 834.5, 425, 1.5], [834, 424.5, 873, 425, 1.6]]) { const n = Math.ceil(Math.max(x1 - x0, z1 - z0) / 3), ux = (x1 - x0 > 1 ? (x1 - x0) / n : 0), uz = (z1 - z0 > 1 ? (z1 - z0) / n : 0); for (let i = 0; i < n; i++) { const xa = x0 + ux * i, za = z0 + uz * i, xb = ux ? xa + ux : x1, zb = uz ? za + uz : z1, t = g + h - hsh(i, x1 | 0) * 0.9; a.box(xa, g - 1.2, za, xb, t, zb); W.collider(xa, za, xb, zb, t); } } for (const z of [401.9, 411.1]) { a.at(834.25, g, z).col(B, BRICK).box(-0.45, -0.6, -0.45, 0.45, 3, 0.45); a.col('#d9c6a2', MASON).box(-0.55, 3, -0.55, 0.55, 3.25, 0.55); W.collider(833.8, z - 0.45, 834.7, z + 0.45, g + 3.2); }
  lamp(836.6, 400.4, HP); lamp(847.4, 421.6, 0, 'park'); W.places.fabrica = { x: 838, z: 406.5, y: g, name: 'Fábrica de motores La Candela', heading: HP, hall: { x: 858.6, z: 396 } }
}
// a motor in v with n cylinders on each side, as they left it
function engine(g, x, yy, z, rot, n) { g.at(x, yy, z, rot).col('#6a5546', SHEET, 0.8); const l = n * 0.2; g.box(-0.22, 0, -l, 0.22, 0.42, l, 'D'); for (const s of [-1, 1]) { const u = s * 0.34; g.quad([s > 0 ? 0.12 : -0.52, s > 0 ? 0.42 : 0.72, l], [s > 0 ? 0.52 : -0.12, s > 0 ? 0.72 : 0.42, l], [s > 0 ? 0.52 : -0.12, s > 0 ? 0.72 : 0.42, -l], [s > 0 ? 0.12 : -0.52, s > 0 ? 0.42 : 0.72, -l]); g.box(u - 0.17, 0.3, -l, u + 0.17, 0.62, l); g.col('#8f8878', SHEET, 0.5); for (let k = 0; k < n; k++) g.cyl(u, 0.62, -l + 0.2 + k * 0.4, 0.13, 0.13, 0.1, 6, 1); g.col('#6a5546', SHEET, 0.8); } g.col('#55504a', SHEET, 0.6).cyl(0, 0.05, l + 0.02, 0.24, 0.24, 0.12, 8, 1); }
function headland(S) {
  const { W, zone, lamp, keep, y } = S, { a, d } = zone('faro', 1400, 150), N = Math.PI, X = L.x, Z = L.z, g = 23, H = 28, r = (h) => 3.5 - 1.25 * Math.pow(h / H, 0.8); keep(X - 7, Z - 7, X + 7, Z + 7); keep(894, 359, 926, 374);
  // the tower: plinth of stone with eight sides, white shaft with two rings of clay red, gallery on brackets, lantern under a copper cap
  a.at(X, g, Z).col(STONE, MASON).cyl(0, -1.5, 0, 5.6, 5.4, 2.1, 8, 1, N / 8).cyl(0, 0.6, 0, 4.7, 4.4, 3, 8, 1, N / 8); a.col(WHITE, LIME).cyl(0, 3.6, 0, 4.6, 4.6, 0.3, 8, 1, N / 8); const at = [3.9, 9, 12.4, 17.6, 21, H]; for (let i = 0; i < 5; i++) a.col(i % 2 ? '#c4482f' : WHITE, i % 2 ? PLAIN : LIME).cyl(0, at[i], 0, r(at[i]), r(at[i + 1]), at[i + 1] - at[i], 20);
  for (let k = 0; k < 12; k++) { const q = k / 12 * TAU, c = Math.cos(q), s = Math.sin(q); a.col('#e6dcc6', LIME).rod([c * 2.2, H - 1.4, s * 2.2], [c * 3.2, H, s * 3.2], 0.13, 4); } a.col('#2b3136', PLAIN).cyl(0, H, 0, 3.4, 3.5, 0.3, 20, 1); a.col('#8f8574', PLAIN).cyl(0, H - 0.02, 0, 0.3, 3.4, 0.03, 20); d.at(X, g, Z).col('#2b3136', PLAIN); for (let k = 0; k < 20; k++) { const q = k / 20 * TAU, e = (k + 1) / 20 * TAU, c = Math.cos(q) * 3.3, s = Math.sin(q) * 3.3; d.rod([c, H + 0.3, s], [c, H + 1.4, s], 0.035, 3); for (const h of [0.85, 1.4]) d.rod([c, H + h, s], [Math.cos(e) * 3.3, H + h, Math.sin(e) * 3.3], 0.04, 3); }
  a.col(WHITE, LIME).cyl(0, H + 0.3, 0, 2, 2, 0.9, 12); a.col('#fff0c2', GLOW).cyl(0, H + 1.5, 0, 0.75, 0.75, 2, 10, 1); a.col('#2b3136', PLAIN); for (let k = 0; k < 8; k++) { const q = k / 8 * TAU; a.rod([Math.cos(q) * 1.85, H + 1.2, Math.sin(q) * 1.85], [Math.cos(q) * 1.85, H + 3.7, Math.sin(q) * 1.85], 0.06, 4); } a.cyl(0, H + 3.7, 0, 2.15, 2.15, 0.2, 14, 1); a.col('#4f9a86', PLAIN).ball(0, H + 3.9, 0, 2.05, 0.85, 14, 4, 0.5); a.col('#c79a3a', PLAIN).cyl(0, H + 5.5, 0, 0.22, 0.05, 1.5, 6).box(-0.7, H + 6.6, -0.03, 0.7, H + 6.72, 0.03);
  a.col(COLORS[0], PLANK).box(-0.75, 0.6, 4.05, 0.75, 3, 4.28); d.at(X, g, Z).col('#d9c6a2', MASON).box(-1.1, 0.6, 4, -0.75, 3.3, 4.4).box(0.75, 0.6, 4, 1.1, 3.3, 4.4).box(-1.1, 3, 4, 1.1, 3.4, 4.4).box(-1.4, -0.2, 5, 1.4, 0.3, 6.2).box(-1.4, -0.2, 4.3, 1.4, 0.6, 5.4); for (const [h, q] of [[7, 0], [11, 1.2], [15, 2.4], [19.5, 3.6], [24, 0.4]]) { a.at(X, g, Z, q).col('#ffffff', GLASS).quad([-0.35, h, r(h) + 0.05], [0.35, h, r(h) + 0.05], [0.35, h + 1.1, r(h + 1.1) + 0.06], [-0.35, h + 1.1, r(h + 1.1) + 0.06], 3, h | 0, 3, h | 0); } board(d, 'faro', X, g + 3.75, Z + 4.36, 0, 3.6, 0, false);
  W.collider(X - 4.9, Z - 4.9, X + 4.9, Z + 4.9, g + 0.6); W.collider(X - 4.2, Z - 4.2, X + 4.2, Z + 4.2, g + 3.9); W.collider(X - 2.7, Z - 2.7, X + 2.7, Z + 2.7, g + H, { walk: false }); W.collider(X - 1.4, Z + 4.3, X + 1.4, Z + 6.2, g + 0.3); W.lightTop = { x: X, y: g + H + 2.5, z: Z }; W.lamps.push({ x: X, y: g + H + 2.5, z: Z, big: true, size: 6, far: 2.5, pool: 26 }); W.sbox(X - 0.5, g + H + 1.9, Z - 0.5, X + 0.5, g + H + 3.1, Z + 0.5, 'white', '#fff3c4'); W.lamps.push({ x: X, y: g + 3.6, z: Z + 5.4, small: true, pool: 12 });
  // the keeper's cottage with its porch of cane, vegetable garden, well, washing line
  const home = house(S, { x: 914, z: 355.4, rot: 0, w: 13, dp: 8, floors: 1, roof: 1, zone: 'faro', tone: '#1f6fa8', door: 0, y: g + 0.06, plain: true }); a.at(914, g, 355.4).col('#8a6844', PLANK); for (const u of [-5.8, -2, 2, 5.8]) { a.box(u - 0.08, 0, 2.9, u + 0.08, 2.5, 3.06); W.collider(914 + u - 0.08, 358.3, 914 + u + 0.08, 358.46, g + 2.5); } a.box(-6.1, 2.5, 2.9, 6.1, 2.64, 3.06, 'D'); a.col('#c9a869', PALMA).quad([-6.2, 2.62, 3.3], [6.2, 2.62, 3.3], [6.2, 2.9, 0.02], [-6.2, 2.9, 0.02]).quad([6.2, 2.58, 3.3], [-6.2, 2.58, 3.3], [-6.2, 2.86, 0.02], [6.2, 2.86, 0.02]); a.col('#d99a72', PAVE).quad([-6.2, 0.08, 3.2], [6.2, 0.08, 3.2], [6.2, 0.08, 0], [-6.2, 0.08, 0]); W.tpl(W.T.bench, 911, g + 0.08, 356.1, 0); W.tpl(W.T.cafeSet, 917.6, g + 0.08, 357, 0.4);
  d.at(903.4, g, 352).col('#6b4a30', PLAIN); for (let i = 0; i < 4; i++) { d.box(-2.4, -0.1, -3 + i * 1.6, 2.4, 0.16, -2.2 + i * 1.6); for (let k = 0; k < 6; k++) W.tpl(S.T.herb, 901.4 + k * 0.8, g + 0.14, 349.4 + i * 1.6, k + i, 0.7 + (k % 3) * 0.15, S.M_FOL); } d.at(0, g, 0).col('#cdbf9f', MASON); for (const [x0, z0, x1, z1] of [[900, 347.6, 907, 347.95], [900, 347.6, 900.35, 356.4], [900, 356.1, 904.6, 356.4]]) { d.box(x0, -0.3, z0, x1, 0.75, z1); W.collider(x0, z0, x1, z1, g + 0.75); }
  a.at(924.6, g, 358.8).col(STONE, MASON).cyl(0, -0.2, 0, 1, 0.95, 1.05, 10); a.col('#17262b', PLAIN).disc(0, 0.6, 0, 0.8, 10); a.cyl(0, 0.85, 0, 0.8, 0.8, -0.4, 10); d.at(924.6, g, 358.8).col('#8a6844', PLANK).box(-1, 0.6, -0.08, -0.84, 2.3, 0.08).box(0.84, 0.6, -0.08, 1, 2.3, 0.08).rod([-1, 2.2, 0], [1, 2.2, 0], 0.09, 6); d.col('#b98a3a', PLAIN).rod([0, 2.2, 0], [0, 1.1, 0], 0.015, 3).cyl(0, 0.85, 0, 0.14, 0.18, 0.28, 7); W.collider(923.7, 357.9, 925.5, 359.7, g + 0.85);
  d.at(0, g, 0).col('#e8e2d2', PLAIN).rod([907.4, 1.9, 346], [920.6, 1.9, 344.6], 0.015, 3); for (const [x, z] of [[907.4, 346], [920.6, 344.6]]) d.col('#8a6844', PLANK).box(x - 0.06, -0.2, z - 0.06, x + 0.06, 2, z + 0.06); for (let k = 0; k < 6; k++) { const x = 908.4 + k * 1.95, z = 345.9 - k * 0.2; d.col(['#f4efe2', '#e4572e', '#1f8f9c', '#ffd166', '#f4efe2', '#7a9ac0'][k], PLAIN, -1.3); d.quad([x, 0.9 + (k % 2) * 0.25, z + 0.01], [x + 1.2, 0.9 + (k % 2) * 0.25, z - 0.11], [x + 1.2, 1.89, z - 0.11], [x, 1.89, z + 0.01]); d.quad([x + 1.2, 0.9 + (k % 2) * 0.25, z - 0.13], [x, 0.9 + (k % 2) * 0.25, z - 0.01], [x, 1.89, z - 0.01], [x + 1.2, 1.89, z - 0.13]); } d.w = 0;
  // wall of the cape and lamps of the esplanade
  a.at(0, g, 0).col('#cdbf9f', MASON); for (let k = 0; k < 14; k++) { const z = 337.4 + k * 2.6, x = 950.6, h = y(x, z + 1.3); a.box(x, h - g - 0.8, z, x + 0.45, h - g + 0.7, z + 2.6); W.collider(x, z, x + 0.45, z + 2.6, h + 0.7); } for (let k = 0; k < 18; k++) { const x = 904 + k * 2.6, z = 335.6, h = y(x + 1.3, z); a.box(x, h - g - 0.8, z, x + 2.6, h - g + 0.7, z + 0.45); W.collider(x, z, x + 2.6, z + 0.45, h + 0.7); }
  lamp(899.4, 361.8, 0.8, 'park'); lamp(923.2, 361.8, 0, 'park'); lamp(931.4, 362, 0, 'park'); lamp(908, 373.2, N); lamp(944, 372.4, N);
  W.addDoor({ id: 'casaJulian', kind: 'house', name: 'Casa del farero', x: home.door.x, z: home.door.z, heading: 0, y: home.g, hours: null, w: 1 });
  W.places.faro = { x: X - 10, z: Z + 12, y: g, name: 'El Faro', heading: 0 }; W.places.casaJulian = { x: 914, z: 360.4, y: y(914, 360.4), name: 'Casa del farero', heading: 0, door: { x: home.door.x, z: home.door.z }, id: 'casaJulian' };
}

// the hill climb: from the beach to the lighthouse by the road of the bends
function climb(S) {
  const { W, zone, L0, y } = S, { a, d } = zone('subida', 700, 150), w = L0.ways.find((v) => v.name === 'Paseo de la Cala'), P = w.pts, at = (s) => { let i = 0; while (i < P.length - 2 && w.s[i + 1] < s) i++; const t = (s - w.s[i]) / (w.s[i + 1] - w.s[i]), p = P[i], q = P[i + 1]; return { x: mix(p[0], q[0], t), z: mix(p[1], q[1], t), y: mix(p[2], q[2], t), h: Math.atan2(q[0] - p[0], q[1] - p[1]) }; };
  const s0 = 52, s1 = w.len - 6, gate = (s, name, both) => {
    const c = at(s), rot = c.h + Math.PI; a.at(c.x, c.y, c.z, rot).col('#ffffff', CHECK); a.quad([-4.8, 0.035, 0.9], [4.8, 0.035, 0.9], [4.8, 0.035, -0.9], [-4.8, 0.035, -0.9]);
    for (const e of [-1, 1]) { const X = c.x + Math.cos(rot) * 6.4 * e, Z = c.z - Math.sin(rot) * 6.4 * e, h = y(X, Z); a.at(X, h, Z, rot).col('#d8322a', PLAIN).box(-0.22, -0.5, -0.22, 0.22, c.y - h + 5.2, 0.22); a.col('#ffffff', PLAIN).box(-0.23, 1.6, -0.23, 0.23, 2.4, 0.23, 't'); W.collider(X - 0.25, Z - 0.25, X + 0.25, Z + 0.25, c.y + 5.2); } a.at(c.x, c.y, c.z, rot).col('#d8322a', PLAIN).box(-6.6, 5, -0.12, 6.6, 6.55, 0.12, 'D'); const [u0, v0, u1, v1] = boardUV(name); a.col('#ffffff', SIGN).quad([-3.4, 5.1, 0.14], [3.4, 5.1, 0.14], [3.4, 6.45, 0.14], [-3.4, 6.45, 0.14], u0, v0, u1, v1); if (both) a.quad([3.4, 5.1, -0.14], [-3.4, 5.1, -0.14], [-3.4, 6.45, -0.14], [3.4, 6.45, -0.14], u0, v0, u1, v1); return c;
  };
  const A = gate(s0, 'subida', true), B = gate(s1, 'meta', true);
  // painted kerbs inside the bends, stacks of tyres outside, a stand of stone steps at the hairpin of the vines
  for (let i = 2, k = 0; i < P.length - 3; i++) {
    const p = P[i], q = P[i + 1], o = P[i - 2], n = P[i + 3], h0 = Math.atan2(p[0] - o[0], p[1] - o[1]), h1 = Math.atan2(n[0] - q[0], n[1] - q[1]), t = Math.atan2(Math.sin(h1 - h0), Math.cos(h1 - h0)); if (Math.abs(t) < 0.42) continue; const l = Math.hypot(q[0] - p[0], q[1] - p[1]), dx = (q[0] - p[0]) / l, dz = (q[1] - p[1]) / l, s = t > 0 ? 1 : -1; // s: side of the inside
    for (let e = 0; e < 2; e++) { const m = (e / 2) * l, z = ((e + 1) / 2) * l, pt = (o1, u) => [p[0] + dx * u + dz * o1 * s, mix(p[2], q[2], u / l) + 0.035, p[1] + dz * u - dx * o1 * s], c = [pt(4.55, m), pt(4.55, z), pt(5.15, z), pt(5.15, m)]; d.at(0, 0, 0).col(k++ % 2 ? '#d8322a' : '#f4f1ea', PLAIN); if (s > 0) d.quad(c[0], c[3], c[2], c[1]); else d.quad(c[0], c[1], c[2], c[3]); }
    if (Math.abs(t) > 0.62) { const X = p[0] - dz * 7 * s, Z = p[1] + dx * 7 * s; if (L0.cls[Math.floor(Z - Z0) * (FX - 1) + Math.floor(X - X0)] === 1) continue; const h = y(X, Z); for (let v = 0; v < 3; v++) d.at(X, h + v * 0.24, Z).col(i % 2 ? '#1d1f22' : v === 1 ? '#f4f1ea' : '#c8322a', PLAIN).cyl(0, 0, 0, 0.36, 0.36, 0.22, 8, v === 2 ? 1 : 0); W.collider(X - 0.34, Z - 0.34, X + 0.34, Z + 0.34, h + 0.72); } }
  for (let k = 0; k < 4; k++) { const x0 = 868.6 - k * 1.1, h = 14.1 + k * 0.42; a.at(0, 0, 0).col(STONE, MASON).box(x0, 9, 426.6, x0 + 1.1, h, 436, 'r'.slice(k ? 0 : 1)); W.collider(x0, 426.6, x0 + 1.1, 436, h); } S.keep(863, 425, 872, 437);
  W.places.curva = { x: A.x, z: A.z, y: A.y, heading: A.h, name: 'Subida al Faro (salida)' }; W.places.curvaMeta = { x: B.x, z: B.z, y: B.y, heading: B.h, name: 'Subida al Faro (meta)' };
  W.curva = { start: W.places.curva, finish: W.places.curvaMeta, length: s1 - s0, points: Array.from({ length: Math.floor((s1 - s0) / 12) + 1 }, (_, i, n = Math.floor((s1 - s0) / 12)) => { const c = at(mix(s0, s1, i / n)); return { x: c.x, z: c.z, y: c.y, heading: c.h }; }) };
}

function views(S) {
  const { W, zone, lamp, y, keep } = S, { a, d } = zone('miradores'), N = Math.PI, list = [];
  const make = (r, g, rot, name, open) => { const [x0, x1, z0, z1] = r, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2; keep(x0, z0, x1, z1); a.at(0, g, 0); for (const [k, b] of [['n', [x0, z0, x1, z0 + 0.4]], ['s', [x0, z1 - 0.4, x1, z1]], ['w', [x0, z0, x0 + 0.4, z1]], ['e', [x1 - 0.4, z0, x1, z1]]]) { if (open.includes(k)) continue; a.col(WHITE, LIME).box(b[0], -1.4, b[1], b[2], 0.78, b[3]); a.col('#cdbf9f', PAVE).box(b[0] - 0.06, 0.78, b[1] - 0.06, b[2] + 0.06, 0.88, b[3] + 0.06, 'D'); W.collider(b[0], b[1], b[2], b[3], g + 0.88); }
    a.at(0, 0, 0).col('#d8c6a2', PAVE); S.drape(a, x0, z0, x1, z1); const f = [Math.sin(rot), Math.cos(rot)], sx = Math.cos(rot), sz = -Math.sin(rot), hx = (x1 - x0) / 2 - 1.1, hz = (z1 - z0) / 2 - 1.1, tx = cx + f[0] * hx, tz = cz + f[1] * hz; // telescope at the parapet, benches either side, a board behind
    d.at(tx, g, tz, rot).col('#1f6f73', PLAIN).cyl(0, 0, 0, 0.16, 0.08, 1.15, 7).box(-0.16, 1.15, -0.2, 0.16, 1.42, 0.2).cyl(0, 1.42, 0, 0.1, 0.1, 0.05, 6, 1).rod([0, 1.3, -0.35], [0, 1.36, 0.55], 0.1, 7); W.collider(tx - 0.18, tz - 0.18, tx + 0.18, tz + 0.18, g + 1.45); for (const s of [-1, 1]) W.tpl(W.T.bench, tx + sx * 3 * s, y(tx + sx * 3 * s, tz + sz * 3 * s), tz + sz * 3 * s, rot); const bx = cx - f[0] * hx + sx * 3.4, bz = cz - f[1] * hz + sz * 3.4; board(d, 'mirador', bx, g + 1.9, bz, rot + N, 2, 1.9); lamp(cx - f[0] * hx - sx * 3.4, cz - f[1] * hz - sz * 3.4, 0, 'park'); W.tpl(W.T.bin, cx - f[0] * hx - sx * 2.2, y(cx - f[0] * hx - sx * 2.2, cz - f[1] * hz - sz * 2.2), cz - f[1] * hz - sz * 2.2, 0); list.push({ x: cx, z: cz, y: g, heading: rot, name }); };
  const rect = (id) => SLABS.find((s) => s.id === id); for (const [id, rot, name, open] of [['mirador1', HP, 'Mirador del Arco', 's'], ['mirador2', -HP, 'Mirador de Poniente', 'e'], ['mirador3', HP, 'Mirador de Levante', 'w']]) make(rect(id).r, rect(id).y, rot, name, open);
  // two more without walls: the belvedere of the square and the cape
  list.push({ x: 772, z: 426.4, y: 14.5, heading: 0, name: 'Balcón de la Plaza' }, { x: 946, z: 346, y: y(946, 346), heading: HP, name: 'Cabo Candela' });
  W.places.miradores = Object.assign(list, { x: list[0].x, z: list[0].z, name: 'Miradores' }); W.places.cueva = { x: (CAVE.x0 + CAVE.x1) / 2, z: 341, y: SEA, name: 'Cueva del Arco', sea: { x: (CAVE.x0 + CAVE.x1) / 2, z: 300 } };
}

// plants of this island: umbrella pine, cypress, olive, orange, vine, climber in flower, lavender, agave, dry grass
export function plants({ Template, M4 }) {
  let q = 7; const r = () => { q = (q * 16807) % 2147483647; return q / 2147483647; }, trunk = (t, h, r0, r1, hex, lean = 0, seg = 5) => t.add(new THREE.CylinderGeometry(r1, r0, h, seg, 1, true), M4(lean * h * 0.5, h / 2, 0, 0, 0, -lean), hex, 0), T = {};
  T.pines = [7.2, 5.8, 8.4].map((h, i) => { const t = trunk(new Template(), h, 0.3, 0.17, '#7a5540', 0.06 * (i - 1)), x = 0.06 * (i - 1) * h, C = [x, h - 0.6, 0]; t.blob(1, x, h + 0.35, 0, 3.3, 1.05, 3.1, '#4b6d34', C, r, 0.25); for (let k = 0; k < 2; k++) { const a = k * 2.8 + i; t.blob(0, x + Math.cos(a) * 1.8, h + 0.1 + r() * 0.8, Math.sin(a) * 1.8, 1.9, 0.8, 1.8, ['#56793a', '#44652f', '#5f8240'][k], C, r, 0.25); } return t; });
  T.pinesFar = [7.2, 5.8, 8.4].map((h, i) => trunk(new Template(), h, 0.26, 0.2, '#6f4f3c', 0.06 * (i - 1), 3).blob(0, 0.06 * (i - 1) * h, h + 0.4, 0, 3.8, 1.35, 3.6, '#4a6b34', [0, h - 0.6, 0], r, 0.1));
  T.cypress = trunk(new Template(), 1, 0.16, 0.14, '#6b5340').blob(1, 0, 4.2, 0, 0.95, 3.9, 0.95, '#38542f', [0, 3.6, 0], r, 0.2); T.cypressFar = new Template().blob(0, 0, 4.2, 0, 1.05, 4.2, 1.05, '#38542f', [0, 3.6, 0], r, 0.1);
  T.olive = trunk(new Template(), 1.7, 0.34, 0.2, '#7d6b55', 0.12).blob(1, 0.2, 2.7, 0, 1.75, 1.15, 1.7, '#8b9a70', [0, 2.2, 0], r, 0.3).blob(0, -0.8, 2.3, 0.6, 1.1, 0.8, 1, '#7c8c62', [0, 2.2, 0], r, 0.3).blob(0, 0.9, 2.5, -0.7, 1.1, 0.85, 1.05, '#97a67c', [0, 2.2, 0], r, 0.3); T.oliveFar = trunk(new Template(), 1.7, 0.3, 0.2, '#7d6b55', 0, 3).blob(0, 0, 2.6, 0, 2.2, 1.4, 2.1, '#85946a', [0, 2.2, 0], r, 0.1);
  T.orange = trunk(new Template(), 1.9, 0.14, 0.1, '#6b5340').blob(1, 0, 2.7, 0, 1.25, 1.1, 1.25, '#3f6b30', [0, 2.4, 0], r, 0.2); for (let k = 0; k < 11; k++) { const a = k * 2.4, b = -0.6 + k * 0.13; T.orange.add(new THREE.IcosahedronGeometry(0.085, 0), M4(Math.cos(a) * 1.14 * Math.cos(b), 2.7 + Math.sin(b) * 1.0, Math.sin(a) * 1.14 * Math.cos(b)), '#f08a24', 0); }
  T.row = trunk(new Template(), 1.45, 0.045, 0.04, '#7d6a50', 0, 3).blob(0, 0, 0.82, 0, 1.15, 0.5, 0.36, '#6f8f34', [0, 0.5, 0], r, 0.3).blob(0, 0.5, 0.62, 0.05, 0.75, 0.4, 0.32, '#5c7c2c', [0, 0.7, 0], r, 0.3); T.rowFar = new Template().blob(0, 0, 0.85, 0, 4.4, 0.62, 0.5, '#668632', [0, 0.6, 0], r, 0.1);
  T.vine = new Template().blob(0, 0, 0.3, 0.1, 0.62, 0.72, 0.34, '#c8307e', [0, 0.2, -0.2], r, 0.2).blob(0, -0.3, -0.15, 0.06, 0.45, 0.5, 0.26, '#5a7f36', [0, 0.2, -0.2], r, 0.15).blob(0, 0.32, 0.5, 0.1, 0.4, 0.42, 0.28, '#dd4c96', [0, 0.2, -0.2], r, 0.2);
  T.pot = new Template().blob(0, 0, 0.22, 0, 0.36, 0.3, 0.36, '#4f7f35', [0, 0, 0], r, 0.1).blob(0, 0.06, 0.36, 0.03, 0.28, 0.2, 0.28, '#e4483a', [0, 0, 0], r, 0.1); T.herb = new Template().blob(0, 0, 0.2, 0, 0.3, 0.28, 0.3, '#5f8a38', [0, 0, 0], r, 0.1); T.hedge = new Template().blob(1, 0, 0.55, 0, 1.35, 0.72, 0.5, '#4d7336', [0, 0.3, 0], r, 0.12);
  T.lavender = new Template().blob(0, 0, 0.22, 0, 0.5, 0.26, 0.5, '#7f8a5c', [0, 0, 0], r, 0.15).blob(0, 0, 0.42, 0, 0.46, 0.24, 0.46, '#8468b0', [0, 0, 0], r, 0.3); T.mastic = new Template().blob(0, -0.15, 0.55, 0, 1.25, 0.85, 1.15, '#5b7338', [0, 0.2, 0], r, 0.16).blob(0, -0.5, 0.45, -0.5, 0.8, 0.6, 0.75, '#52692f', [0, 0.2, 0], r, 0.14).blob(0, 0.8, 0.4, 0.3, 0.7, 0.55, 0.7, '#6d8443', [0, 0.2, 0], r, 0.12);
  const blades = (n, h, w, lean, hex, sway) => { const t = new Template(); for (let k = 0; k < n; k++) { const a = k / n * TAU + r() * 0.5, c = Math.cos(a), s = Math.sin(a), H = h * (0.75 + r() * 0.5), o = lean * (0.7 + r() * 0.6); t.raw([[-s * w, 0, c * w], [s * w, 0, -c * w], [c * o * 0.55 + s * w * 0.6, H * 0.72, s * o * 0.55 - c * w * 0.6], [c * o * 0.55 - s * w * 0.6, H * 0.72, s * o * 0.55 + c * w * 0.6], [c * o, H, s * o]], [[0, 1, 2], [0, 2, 3], [3, 2, 4]], (i) => hex[i > 3 ? 1 : 0], (p) => sway * p[1]); } return t; };
  T.grass = blades(5, 0.64, 0.045, 0.36, ['#7c7a3a', '#d2bd76'], 0.5); T.agave = blades(9, 0.85, 0.1, 0.75, ['#6f8f7a', '#9fb79a'], 0); T.reed = blades(9, 2.1, 0.045, 0.5, ['#6f8a3f', '#c9b67a'], 0.35); return T;
}
function green(S) {
  const { W, y, L0, low, rng, taken, M_FOL, T } = S, cls = (x, z) => L0.cls[Math.floor(z - Z0) * (FX - 1) + Math.floor(x - X0)], lat = (A, x, z) => A[Math.round((z - Z0) / GS) * (NX + 1) + Math.round((x - X0) / GS)];
  const free = (x, z, r) => { if (taken.some((t) => x > t[0] - r && x < t[2] + r && z > t[1] - r && z < t[3] + r)) return false; for (let k = 0; k < 8; k++) { const c = cls(x + Math.cos(k * TAU / 8) * r, z + Math.sin(k * TAU / 8) * r); if (c !== 5 && c !== 0) return false; } for (const w of L0.ways) if (L0.box(w, x, z, r + 6) && L0.near(w, x, z, L0.o).d < w.hw + r + 0.4) return false; return true; };
  const put = (N, F, i, x, z, sc, half, h, tint = null, sink = 0.15) => { const g = y(x, z) - sink, r = rng() * TAU; W.tpl(N[i], x, g, z, r, sc, M_FOL, tint); if (F) { W._tierForce = 2; W.tpl(F[i], x, g, z, r, sc, M_FOL, tint); W._tierForce = null; } if (half) W.collider(x - half, z - half, x + half, z + half, g + h, { walk: false }); taken.push([x - half - 0.5, z - half - 0.5, x + half + 0.5, z + half + 0.5]); };
  const steep = (x, z) => Math.hypot(y(x + 1.5, z) - y(x - 1.5, z), y(x, z + 1.5) - y(x, z - 1.5)) / 3, tone = () => { const v = 0.85 + rng() * 0.3; return [v * (0.95 + rng() * 0.1), v, v * 0.95]; };
  // cypresses in line beside the church, the cottage, the gate of the factory and the road of the vines
  for (const [x, z] of [[750.5, 408], [750.5, 402.5], [780, 409], [780, 403], [907, 344], [922.4, 345.4], [831.4, 398.6], [831.6, 413.4], [835.5, 429], [838, 446.6], [830.4, 462], [821.8, 470], [728, 482], [728, 490]]) if (free(x, z, 0.5) || z < 412) put([T.cypress], [T.cypressFar], 0, x, z, 0.85 + rng() * 0.35, 0.3, 6, tone());
  // vines in rows that follow the slope
  for (let z = 432; z < 468; z += 3.1) for (let x = 836, k = 0; x < 879; x += 2.1, k++) { if (!free(x, z, 0.7) || steep(x, z) > 0.45) continue; W._tierForce = 1; W.tpl(T.row, x, y(x, z) - 0.05, z, HP * 2 * (k % 2), 0.95 + rng() * 0.15, M_FOL, tone()); W._tierForce = null; if (k % 4 === 2) { W._tierForce = 2; W.tpl(T.rowFar, x, y(x, z) - 0.05, z, Math.atan2(y(x - 2, z) - y(x + 2, z), 40), 0.9, M_FOL); W._tierForce = null; } } taken.push([835, 431, 879, 467]);
  const grid = (x0, z0, x1, z1, st, r, fn) => { for (let z = z0; z < z1; z += st) for (let x = x0; x < x1; x += st) { const X = x + (rng() - 0.5) * st * 0.75, Z = z + (rng() - 0.5) * st * 0.75; if (X > X0 + 4 && X < X1 - 4 && Z > Z0 + 4 && Z < Z1 - 4 && free(X, Z, r)) fn(X, Z); } };
  const pine = (p, m = 1) => (x, z) => { if (lat(L0.D, x, z) < 7 || steep(x, z) > 0.55 || rng() > p) return; put(T.pines, T.pinesFar, (rng() * 3) | 0, x, z, (0.75 + rng() * 0.45) * m, 0.28, 5, tone()); };
  grid(696, 318, 812, 398, low ? 8.6 : 6.6, 1.4, pine(0.88)); grid(790, 378, 818, 432, 8, 1.6, pine(0.7)); grid(697, 398, 714, 418, 7, 1.4, pine(0.8)); grid(836, 334, 892, 362, 9, 1.8, pine(0.6, 0.85)); grid(955, 350, 984, 444, 9, 1.6, pine(0.5, 0.72)); grid(842, 374, 880, 386, 8, 1.6, pine(0.8)); grid(850, 502, 890, 508, 7, 1.4, pine(0.9, 0.8)); grid(926, 494, 966, 520, 9, 1.6, pine(0.6, 0.85));
  grid(884, 422, 946, 441, 7.4, 1.4, (x, z) => { if (steep(x, z) < 0.6) put([T.olive], [T.oliveFar], 0, x, z, 0.85 + rng() * 0.4, 0.3, 3, tone()); }); grid(866, 452, 928, 470, 7.4, 1.4, (x, z) => { if (steep(x, z) < 0.6) put([T.olive], [T.oliveFar], 0, x, z, 0.85 + rng() * 0.4, 0.3, 3, tone()); }); grid(884, 384, 948, 410, 8.5, 1.6, (x, z) => { if (steep(x, z) < 0.6) put([T.olive], [T.oliveFar], 0, x, z, 0.8 + rng() * 0.3, 0.3, 3, tone()); });
  // scrub: mastic, lavender, agave and dry grass everywhere the ground is free
  grid(668, 312, 986, 524, low ? 12 : 7, 0.9, (x, z) => { const s = steep(x, z), dd = lat(L0.D, x, z), q = rng(); if (s > 0.9 || dd < 3 || y(x, z) < 0.9) return; if (q < 0.3) W.tpl(T.mastic, x, y(x, z) - 0.12, z, q * 40, 0.6 + rng() * 0.75, M_FOL, tone()); else if (q < 0.52) { for (let k = 0; k < 2; k++) { const X = x + rng() * 1.6, Z = z + rng() * 1.6; W.tpl(T.lavender, X, y(X, Z) - 0.04, Z, k, 0.8 + rng() * 0.5, M_FOL); } } else if (q < 0.62) W.tpl(T.agave, x, y(x, z) - 0.05, z, q * 40, 0.8 + rng() * 0.9, M_FOL); });
  if (!low) grid(668, 312, 986, 524, 5.5, 0.35, (x, z) => { if (steep(x, z) > 0.8 || y(x, z) < 1 || rng() < 0.12) return; W.tpl(T.grass, x, y(x, z) - 0.03, z, rng() * TAU, 0.8 + rng() * 0.8, M_FOL, tone()); });
  for (let i = 0; i < 14; i++) { const x = 824 + (i % 7) * 0.8, z = 514.8 + rng() * 2.4; W.tpl(T.reed, x, y(x, z) - 0.05, z, i, 0.8 + rng() * 0.4, M_FOL); }
  // the foot of the cliffs: fallen boulders, taller stacks out in the water
  const { a } = S.zone('rocas'), C = spline([...COAST, COAST[0]], low ? 11 : 6.5); for (let i = 0; i < C.length - 1; i++) { const [x, z, k] = C[i], q = hsh(i, 11); if (k < 0.45 || Math.abs(x - 878.5) < 9 && z < 325 || Math.abs(z - BR) < 10 && x < 700) continue; const p = C[i + 1], l = Math.hypot(p[0] - x, p[1] - z) || 1, o = 1.5 + q * 5; const X = x + (p[1] - z) / l * o, Z = z - (p[0] - x) / l * o; boulder(a, X, -1 + q * 0.5, Z, 1 + hsh(i, 5) * 2.2, i + 100); }
  for (const [x, z, r, h] of [[846, 306, 3.4, 9], [852, 298, 2, 4.5], [996, 398, 3, 7], [992, 440, 2.4, 5], [716, 334, 2.6, 6], [690, 372, 2.2, 5], [958, 318, 3, 8]]) { boulder(a, x, h * 0.25, z, r, x); boulder(a, x + 0.6, h * 0.6, z - 0.4, r * 0.72, x + 3); boulder(a, x - 1.6, -0.6, z + 1.8, r * 0.7, x + 5); W.collider(x - r * 0.7, z - r * 0.7, x + r * 0.7, z + r * 0.7, h * 0.75, { walk: false }); }
}

// people walk along the quay, the lanes and the square; cars wait in a few corners; a sign at the end of the bridge
function walks(S) {
  const { W, y, zone, lamp } = S, { d } = zone('caminos'), strip = (ax, az, bx, bz) => W.walkStrips?.push({ ax, az, bx, bz, len: Math.hypot(bx - ax, bz - az) });
  strip(744, 520.7, 811, 520.7); strip(754, 423.4, 776, 423.4); strip(726, 469.8, 746, 469.2); strip(750, 469.2, 781, 470.6); strip(785, 471.4, 806, 473.6); strip(728, 440.8, 747, 440.2); strip(750, 440.2, 781, 441.6); strip(738, 519, 738, 550); strip(850, 529.6, 850, 522.4); strip(869, 485.5, 921, 485.5); strip(900, 370, 922, 370); strip(472, BR - 5.9, 688, BR - 5.9); strip(688, BR + 5.9, 472, BR + 5.9);
  for (const [x, z, h, f] of [[758.4, 517.4, 0, 0.8], [762, 517.4, Math.PI, 0.6], [765.4, 517.4, 0, 0.7], [851.5, 479, 0, 0.8], [855.2, 479, 0, 0.6], [900.6, 366, 0, 0.7], [904, 366, Math.PI, 0.5], [840, 419.6, 0, 0.7], [844, 419.6, 0, 0.5]]) W.parkingSpots.push({ x, z, heading: h, fill: f });
  board(d, 'isla', 708.4, y(708.4, 488.4) + 2.2, 488.4, -HP, 6, 2.2); W.collider(708.2, 485.6, 708.6, 491.2, y(708.4, 488.4) + 3.4);
  for (const [x, z, r] of [[709.6, 470.6, 0.8], [722.8, 487, -HP], [822.4, 500.4, Math.PI], [808, 380, 0], [829, 379, Math.PI], [829.4, 364.6, 0], [733.4, 402.6, -2.2], [763.4, 368, 0.2], [819.6, 440, HP], [834.8, 422.4, -HP], [889, 446.6, Math.PI], [932, 440.6, Math.PI], [886.6, 404.6, 0.5], [948.6, 464, -HP], [959.4, 390.6, -HP], [863.4, 372, Math.PI], [790, 377.4, Math.PI]]) lamp(x, z, r);
  for (const [id, kind, name, theme] of [['tasca', 'shop_bar', 'Tasca La Sal', 'bar'], ['tienda', 'shop_food', 'Ultramarinos Paloma', 'market'], ['horno', 'shop_food', 'Horno de Leña', 'panaderia']]) { const h = S.doors[id]; W.addDoor({ id: 'isla_' + id, kind, theme, name, x: h.x, z: h.z, heading: h.heading, y: h.y, hours: null, w: 1 }); }
  W.places.cayo = { x: 786, z: 511.5, y: y(786, 511.5), name: CAYO.name }; W.places.puertoIsla = { x: 774.4, z: 518.4, y: 0.7, name: 'Puerto de la Candela', heading: 0, berth: { x: 760, z: 524 }, jetty: { x: 672, z: 442 } }; W.places.pueblo = { x: 765, z: 424, y: 14.5, name: 'Pueblo de la Candela' };
}

// ---------------------------------------------------------------------------------------------
// Into the scene: the land in squares, the zones near and far, the sea bed for the water, the beam of the light
// ---------------------------------------------------------------------------------------------
function attach(S) {
  const { W, L0, low, zones } = S, H = L0.H, half = new Uint16Array(FX * FZ), bed = (x, z, h) => { const s = x < 540 ? -2.8 : x < 700 ? mix(-2.8, -6, (x - 540) / 160) : mix(-6, -12, cl((x - 700) / 700, 0, 1)), e = sm(0, 16, Math.min(x - X0, X1 - x, z - Z0, Z1 - z)); return mix(s, Math.max(h, s), e); };
  for (let j = 0; j < FZ; j++) for (let i = 0; i < FX; i++) half[j * FX + i] = THREE.DataUtils.toHalfFloat(bed(X0 + i, Z0 + j, H[j * FX + i])); const tex = new THREE.DataTexture(half, FX, FZ, THREE.RedFormat, THREE.HalfFloatType); tex.minFilter = tex.magFilter = THREE.LinearFilter; tex.needsUpdate = true; W.islaBed = tex;
  const U = { uIslaH: { value: tex }, uBoards: { value: boardTexture() }, uNight: W.U.uNight, uTime: W.U.uTime, uSkyHorizon: W.U.uSkyHorizon };
  const landM = material(W, U, 'land', low, 'aS', '', LANDP(low)), stoneM = material(W, U, 'stone', low, 'aK', FLOATS, STONEP(low), LIGHTS), add = (g, m, name, r, cast) => { const q = new THREE.Mesh(g, m); q.name = name; q.matrixAutoUpdate = false; q.updateMatrix(); q.receiveShadow = true; q.castShadow = cast; W.group.add(q); if (r) W.lod.push({ mesh: q, c: g.boundingSphere.center.clone(), r: g.boundingSphere.radius, d: r }); W.staticCalls++; return q; };
  // land: the same triangles that height() reads; cells far under water are left to the sand floor of the world
  const V = L0.V, N1 = NX + 1, nor = new Float32Array(V.length * 3), aS = new Uint8Array(V.length * 4), nv = _v; for (let j = 0; j <= NZ; j++) for (let i = 0; i <= NX; i++) {
    const v = j * N1 + i, x = X0 + i * GS, z = Z0 + j * GS, h = V[v]; nv.set((V[v - (i > 0)] - V[v + (i < NX)]) / (GS * ((i > 0) + (i < NX))), 1, (V[v - (j > 0 ? N1 : 0)] - V[v + (j < NZ ? N1 : 0)]) / (GS * ((j > 0) + (j < NZ)))).normalize(); nor[v * 3] = nv.x; nor[v * 3 + 1] = nv.y; nor[v * 3 + 2] = nv.z;
    const D = L0.D[v], k = L0.K[v], beach = D < 24 && k < 0.5 && h < 2.6 || h < -0.4 ? 1 : 0, town = x > 726 && x < 809 && z > 427 && z < 513, yard = SLABS.some((s) => !s.k && s.id !== 'camping' && x > s.r[0] - 2 && x < s.r[1] + 2 && z > s.r[2] - 2 && z < s.r[3] + 2) ? 1 : 0, vines = x > 834 && x < 880 && z > 430 && z < 468, wood = x > 696 && x < 814 && z > 316 && z < 398;
    aS[v * 4] = 255 * Math.max(beach, town ? 0.62 : 0, L0.ways.some((w) => w.k === 'path' && L0.box(w, x, z, 3) && L0.near(w, x, z, L0.o).d < w.hw + 0.8) ? 0.8 : 0); aS[v * 4 + 1] = 255 * Math.max(vines ? 1 : 0, yard * 0.62, wood ? 0.5 : 0, x > 866 && x < 924 && z > 471 && z < 500 ? 0.35 : 0); aS[v * 4 + 2] = 255 * cl(0.35 + h / 40 + (k > 0.5 ? 0.15 : 0), 0, 1); aS[v * 4 + 3] = 255 * k;
  }
  const C = 26, hid = (v) => V[v] < (X0 + (v % N1) * GS < 700 ? mix(-2.8, -6, (X0 + (v % N1) * GS - 540) / 160) : -6.1) - 0.3;
  for (let cj = 0; cj < NZ; cj += C) for (let ci = 0; ci < NX; ci += C) {
    const map = new Map(), idx = [], P = [], N = [], A = [], at = (v) => { let k = map.get(v); if (k === undefined) { map.set(v, k = P.length / 3); P.push(X0 + (v % N1) * GS, V[v], Z0 + Math.floor(v / N1) * GS); N.push(nor[v * 3], nor[v * 3 + 1], nor[v * 3 + 2]); A.push(aS[v * 4], aS[v * 4 + 1], aS[v * 4 + 2], aS[v * 4 + 3]); } return k; };
    for (let j = cj; j < Math.min(NZ, cj + C); j++) for (let i = ci; i < Math.min(NX, ci + C); i++) { const p = j * N1 + i, r = p + N1; if (hid(p) && hid(p + 1) && hid(r) && hid(r + 1)) continue; idx.push(at(p), at(r), at(p + 1), at(p + 1), at(r), at(r + 1)); } if (!idx.length) continue;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('aS', new THREE.BufferAttribute(new Uint8Array(A), 4, true)); g.setIndex(idx); g.computeBoundingSphere(); g.computeBoundingBox(); add(g, landM, 'isla_tierra', 1500, true);
  }
  for (const [id, q] of Object.entries(zones)) { if (q.a.i.length) add(q.a.build(), stoneM, 'isla_' + id, q.far, id !== 'caminos'); if (q.d.i.length) add(q.d.build(), stoneM, 'isla_' + id + '_d', low ? q.near * 0.9 : q.near, id !== 'caminos'); }
  sea(W, U); beam(W, U);
}
const _v = new THREE.Vector3();
// the water of the world, told about the coves: depth of the bed around the island, clear over the sand, green, then blue
function sea(W, U) {
  const m = W.water?.material; if (!m || /uIslaH/.test(m.fragmentShader)) return; const f0 = m.fragmentShader; m.uniforms.uIslaH = U.uIslaH;
  let f = f0.replace(/sandY\((\w+)\.x\)(?!\s*\{)/, 'islaBed($1)'); if (f === f0) return;
  f = f.replace('void main() {', `uniform sampler2D uIslaH;\nfloat iIn = 0.0;\nfloat islaBed(vec3 w) { vec2 q = (w.xz - vec2(${X0}.0, ${Z0}.0)) / vec2(${FX}.0, ${FZ}.0); if (q.x < 0.0 || q.y < 0.0 || q.x > 1.0 || q.y > 1.0) return sandY(w.x); vec2 e = smoothstep(vec2(0.0), vec2(0.06), min(q, 1.0 - q)); iIn = min(e.x, e.y); return texture2D(uIslaH, q).r; }\nvoid main() {`)
    .replace('float alpha = mix(0.55, 0.97, smoothstep(0.0, 2.2, depth));', 'float alpha = mix(mix(0.55, 0.97, smoothstep(0.0, 2.2, depth)), mix(0.22, 0.95, smoothstep(0.0, 4.6, depth)), iIn);')
    .replace('base = mix(base, deep, smoothstep(2.0, 9.0, depth));', 'base = mix(base, deep, smoothstep(2.0, 9.0, depth)); base = mix(base, mix(mix(vec3(0.34, 0.93, 0.82), vec3(0.03, 0.62, 0.66), smoothstep(0.2, 2.6, depth)), vec3(0.015, 0.25, 0.40), smoothstep(2.4, 6.2, depth)), iIn);');
  m.fragmentShader = f; m.needsUpdate = true;
}
// two soft blades of light turning over the sea; W.lightBeam.visible = false hides them (a mission may want its own)
function beam(W, U) {
  const g = new THREE.BufferGeometry(), P = [], A = [], I = [], T = W.lightTop, R = 190; for (const s of [-1, 1]) for (const q of [0, 1]) { const b = P.length / 3; for (const [d, w] of [[2, 0.5], [R, 11]]) for (const e of [-1, 1]) { P.push(q ? 0 : e * w, q ? e * w : 0, d * s); A.push(e, d / R); } I.push(b, b + 1, b + 2, b + 2, b + 1, b + 3); }
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aB', new THREE.Float32BufferAttribute(A, 2)); g.setIndex(I);
  const m = new THREE.ShaderMaterial({ uniforms: { uTime: U.uTime, uNight: U.uNight }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    vertexShader: 'uniform float uTime, uNight; attribute vec2 aB; varying vec2 vB; void main() { vB = aB; float a = uTime * 0.42, c = cos(a), s = sin(a); vec3 p = vec3(position.x * c + position.z * s, position.y - abs(position.z) * 0.035, -position.x * s + position.z * c); gl_Position = uNight < 0.02 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * modelViewMatrix * vec4(p, 1.0); }',
    fragmentShader: 'uniform float uNight; varying vec2 vB; void main() { float e = 1.0 - abs(vB.x), k = e * e * pow(1.0 - vB.y, 1.6) * 0.34 * uNight; gl_FragColor = vec4(vec3(1.0, 0.9, 0.66) * k, 1.0); }' });
  const q = W.lightBeam = new THREE.Mesh(g, m); q.name = 'isla_haz'; q.position.set(T.x, T.y, T.z); q.frustumCulled = false; q.renderOrder = 4; q.updateMatrix(); q.matrixAutoUpdate = false; W.group.add(q);
}
