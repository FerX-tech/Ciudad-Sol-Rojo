// SOL ROJO v4: La Comarca, the country west and north of the city, and the long motorway through it (Autovía del Sol, A-9).
// Works like isla.js and borrows its tools: tables -> one lattice of heights -> height(), raster, road graph, mesh and props read the same thing.
//   height(x, z) metres, null = not here    raster(fill)    roads({ addNode, link, node })    build(W, rng, K)
import * as THREE from 'three';
import { Geo, material, LANDP, STONEP, LIGHTS, plants, spline, fbm, hsh, cl, wayLinks } from './isla.js';

const TAU = Math.PI * 2, HP = Math.PI / 2, SEA = -0.6;
const mix = (a, b, t) => a + (b - a) * t, sm = (a, b, x) => { const t = cl((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const PLAIN = 0, LIME = 1, MASON = 3, PLANK = 4, GLASS = 5, GLOW = 6, ROCK = 8, ROAD = 9, PAVE = 10, SHEET = 11, SIGN = 12, CHECK = 14, GRAVEL = 16, AUTO = 17, LUZ = 18, TRACK = 19;
// ---- the lattice: 10 m squares, west strip and north strip in one sheet; the squares inside the city do not exist
const GS = 10, X0 = -1260, Z0 = -1060, NX = 164, NZ = 191, X1 = X0 + NX * GS, Z1 = Z0 + NZ * GS, N1 = NX + 1, CX = -600, CZ = -600;
const inside = (x, z) => x > CX + 0.001 && z > CZ + 0.001; // the city
export const NAME = 'La Comarca', AUTOVIA = 'Autovía del Sol';
export const LAKE = { x: -915, z: -70, rx: 150, rz: 108, name: 'Embalse de las Ánimas' };
export const SERVICE = { r: [58, 178, -846, -789], y: 6, name: 'Área de Servicio Los Almendros' };
export const PROVING = { x: -742, z: -508, name: 'Pista de Pruebas Aldana' };
export const FARM = { r: [-742, -678, 152, 214], y: 9, name: 'Masía Quintana' };
export const PEAJE = { x: -872, z: 470, name: 'Peaje de la Comarca' };
export const TUNNEL = { x0: -470, x1: -350, z: -806, top: 31, name: 'Túnel del Zorro' };
// crossings (arms leave straight along an axis)
const J = { norte: [0, -770, 6], poniente: [-900, -320, 15], comarca: [-872, 320, 11], granja: [-730, 320, 6.5], este: [205, -770, 5.4], sierra: [-250, -792, 10], trigal: [-870, 520, 10.3], sur: [-700, 720, 1.2], huertos: [0, -660, 1.2], plaza1: [0, -870, 10], plaza2: [-730, 450, 8], eras: [-730, 520, 8], era2: [-800, 520, 8.6] };
/** Exits of the motorway from east to west and down: crossing, axis of the motorway there, number, what the boards say. */
export const EXITS = [['este', 'x', 1, 'HUERTOS DE LEVANTE'], ['norte', 'x', 2, 'CIUDAD · PEÑALUZ'], ['sierra', 'x', 3, 'PEÑALUZ'], ['poniente', 'z', 4, 'EMBALSE · PISTA ALDANA'], ['comarca', 'z', 5, 'MASÍA QUINTANA'], ['trigal', 'z', 6, 'TRIGALEJO'], ['sur', 'x', 7, 'TRIGALEJO SUR']];
export const VILLAGES = [{ name: 'Peñaluz', r: [-112, 54, -930, -822], y: 10, at: [22, -866] }, { name: 'Trigalejo', r: [-812, -660, 386, 512], y: 8, at: [-712, 432] }];
export const HWA = 14; // half the motorway: three lanes and a hard shoulder each way
// lim: [metres from the start of the stretch, km/h]; 0 = no limit, as on the long straight pieces out in the country
const ROADS = [
  { name: AUTOVIA, k: 'auto', a: null, b: 'este', lim: [[0, 80], [110, 100]], p: [[320, -600, 0], [320, -650, 0.7], [315, -692, 2], [296, -730, 3.6], [264, -758, 4.8], [229, -770, 5.3]] },
  { name: AUTOVIA, k: 'auto', a: 'este', b: 'norte', lim: [[0, 120]], p: [[181, -770, 5.7], [110, -770, 6], [40, -770, 6], [24, -770, 6]] },
  { name: AUTOVIA, k: 'auto', a: 'norte', b: 'sierra', lim: [[0, 130]], p: [[-24, -770, 6.1], [-70, -771, 6.6], [-130, -778, 7.6], [-184, -788, 8.8], [-226, -792, 9.7]] },
  { name: AUTOVIA, k: 'auto', a: 'sierra', b: 'poniente', lim: [[0, 100], [230, 0], [800, 120]], p: [[-274, -792, 10.6], [-312, -802, 11.6], [-350, -806, 12.4], [-410, -806, 13.4], [-470, -806, 14.2], [-540, -801, 15.2], [-625, -779, 16.6], [-706, -735, 18.4], [-776, -668, 20], [-832, -588, 20.8], [-872, -500, 19.6], [-894, -420, 17], [-900, -360, 15.4]] },
  { name: AUTOVIA, k: 'auto', a: 'poniente', b: 'comarca', lim: [[0, 100], [390, 130]], p: [[-900, -280, 14.8], [-902, -220, 15.4], [-908, -150, 16.6], [-914, -70, 17.2], [-912, 20, 16.6], [-900, 100, 15], [-884, 180, 13], [-874, 245, 11.7], [-872, 282, 11.2]] },
  { name: AUTOVIA, k: 'auto', a: 'comarca', b: 'trigal', lim: [[0, 120], [105, 80]], p: [[-872, 360, 11], [-872, 430, 11], [-871, 470, 10.8], [-870, 496, 10.5]] },
  { name: AUTOVIA, k: 'auto', a: 'trigal', b: 'sur', lim: [[0, 0], [250, 120]], p: [[-870, 544, 10], [-858, 596, 8.4], [-820, 654, 5.6], [-774, 698, 3.2], [-726, 720, 1.7]] },
  { name: AUTOVIA, k: 'auto', a: 'sur', b: null, lim: [[0, 100]], p: [[-676, 720, 0.8], [-650, 720, 0.2], [-600, 720, 0]] },
  { name: 'Carretera del Embalse', k: 'road', a: 'poniente', b: null, lim: [[0, 70]], p: [[-878, -320, 14.3], [-840, -320, 12.4], [-780, -316, 9.6], [-720, -318, 6], [-660, -320, 2], [-630, -320, 0.4], [-600, -320, 0]] },
  { name: 'Carretera de la Masía', k: 'road', a: 'comarca', b: 'granja', lim: [[0, 70]], p: [[-850, 320, 10.5], [-810, 322, 9], [-770, 320, 7.4], [-750, 320, 6.9]] },
  { name: 'Carretera de la Masía', k: 'road', a: 'granja', b: null, lim: [[0, 70]], p: [[-710, 320, 5.8], [-660, 320, 2.4], [-630, 320, 0.5], [-600, 320, 0]] },
  { name: 'Carretera de la Sierra', k: 'road', a: 'norte', b: 'huertos', lim: [[0, 70]], p: [[0, -748, 5.3], [0, -710, 3.4], [0, -680, 1.9]] },
  { name: 'Carretera de la Sierra', k: 'road', a: 'huertos', b: null, lim: [[0, 50]], p: [[0, -640, 0.5], [0, -600, 0]] },
  { name: 'Camino de los Huertos', k: 'road', a: 'este', b: 'huertos', lim: [[0, 60]], p: [[205, -748, 5], [205, -716, 4], [195, -686, 3], [168, -665, 2.4], [120, -660, 2], [60, -660, 1.6], [20, -660, 1.3]] },
  { name: 'Subida de Peñaluz', k: 'road', a: 'norte', b: 'plaza1', lim: [[0, 50]], p: [[0, -792, 6.6], [0, -820, 8.6], [0, -850, 10]] },
  { name: 'Calle Real', k: 'road', a: 'plaza1', b: 'sierra', lim: [[0, 40], [120, 60]], p: [[-20, -870, 10], [-60, -870, 10], [-180, -870, 10], [-214, -869, 10], [-240, -857, 10], [-250, -834, 10], [-250, -814, 10]] },
  { name: 'Ronda de las Eras', k: 'road', a: 'trigal', b: 'era2', lim: [[0, 50]], p: [[-848, 520, 9.8], [-820, 520, 9]] },
  { name: 'Ronda de las Eras', k: 'road', a: 'era2', b: 'eras', lim: [[0, 50]], p: [[-780, 520, 8.4], [-750, 520, 8.1]] },
  { name: 'Calle del Molino', k: 'road', a: 'granja', b: 'plaza2', lim: [[0, 40]], p: [[-730, 340, 6.7], [-730, 380, 7.8], [-730, 400, 8], [-730, 430, 8]] },
  { name: 'Calle del Molino', k: 'road', a: 'plaza2', b: 'eras', lim: [[0, 40]], p: [[-730, 470, 8], [-730, 500, 8]] },
  { name: 'Calle del Trigo', k: 'road', a: 'plaza2', b: 'era2', lim: [[0, 40]], p: [[-750, 450, 8], [-780, 450, 8], [-794, 456, 8], [-800, 470, 8], [-800, 500, 8.3]] },
  { name: 'Carretera de Trigalejo', k: 'road', a: 'eras', b: 'sur', lim: [[0, 60]], p: [[-730, 540, 7.6], [-728, 560, 6.8], [-716, 596, 5.4], [-704, 640, 3.6], [-700, 676, 2.4], [-700, 698, 1.6]] },
];
// dirt tracks and farm lanes: not for the traffic
const LANES = [
  { k: 'track', w: 5, p: [[-730, 300, 6.8], [-722, 262, 8], [-712, 214, 9], [-706, 184, 9], [-668, 150, 7], [-640, 96, 6.4], [-650, 30, 9], [-700, -30, 12], [-722, -96, 13], [-716, -170, 11.4], [-742, -240, 11], [-764, -298, 9.4]] },
  { k: 'track', w: 5, p: [[-918, -320, 15], [-958, -326, 19], [-1000, -350, 26], [-1040, -396, 34], [-1062, -452, 41], [-1050, -512, 46], [-1012, -562, 50], [-1000, -620, 53], [-1022, -684, 56], [-1030, -724, 57]] },
  { k: 'track', w: 5, p: [[-890, 320, 11.6], [-930, 326, 15], [-968, 356, 21], [-990, 408, 27], [-986, 466, 32], [-1010, 520, 37], [-1030, 560, 39]] },
  { k: 'track', w: 4.4, p: [[-540, -782, 14.6], [-524, -742, 16], [-476, -720, 21], [-430, -738, 27], [-412, -775, 31]] },
  { k: 'path', w: 2.4, p: [[-1000, 30, 14], [-1040, -10, 10], [-1052, -60, 5], [-1036, -82, 1]] },
];
// flat places: rect, height, cover (null = the ground)
const SLABS = [
  { id: 'servicio', r: SERVICE.r, y: SERVICE.y, k: 'asph' }, { id: 'masia', r: FARM.r, y: FARM.y, k: null }, { id: 'pruebas', r: [-826, -640, -630, -388], y: 9, k: null }, { id: 'tunel', r: [TUNNEL.x0 - 4, TUNNEL.x1 + 4, TUNNEL.z - 34, TUNNEL.z + 34], y: TUNNEL.top, k: null },
  { id: 'cumbre', r: [-1046, -1014, -742, -716], y: 57, k: null }, { id: 'ermita', r: [-1048, -1012, 548, 580], y: 39, k: null }, ...VILLAGES.map((v) => ({ id: v.name, r: v.r, y: v.y, k: null })),
  // pavements and squares of the two villages
  ...[[-106, -5, -889, -875], [-5, 48, -889, -875], [5, 48, -875, -865], [-106, -5, -865, -853], [5, 48, -865, -851], [-19, -5, -853, -826], [5, 19, -851, -826]].map((r) => ({ id: 'acera', r, y: 10, k: 'pave' })),
  ...[[-749, -735, 392, 445], [-725, -711, 392, 412], [-725, -668, 412, 470], [-794, -749, 431, 445], [-786, -735, 455, 469], [-749, -735, 469, 508], [-725, -711, 470, 508]].map((r) => ({ id: 'acera', r, y: 8, k: 'pave' })), { id: 'merendero', r: [-1016, -990, 18, 44], y: 14, k: null },
];
// what the hills pass through: [x, z, height]
const PINS = [[-1120, -700, 74], [-1130, -480, 66], [-1100, -250, 40], [-1130, -60, 30], [-1110, 180, 44], [-1120, 420, 58], [-1100, 640, 34], [-960, -780, 48], [-860, -860, 40], [-660, -900, 44], [-560, -870, 38], [-420, -900, 46], [-250, -900, 34], [-60, -900, 22], [120, -920, 16], [300, -900, 8],
  [-700, -760, 24], [-930, -640, 40], [-960, -480, 34], [-700, -680, 14], [-690, -360, 7], [-640, -470, 4], [-650, -650, 7], [-500, -700, 13], [-380, -700, 15], [-250, -690, 9], [-120, -690, 5], [100, -690, 4], [220, -690, 3], [-990, -200, 24], [-760, -160, 13], [-780, 60, 14], [-690, 60, 11], [-640, -60, 6], [-640, -200, 5], [-990, 120, 25], [-800, 220, 12], [-650, 230, 5],
  [-960, 260, 20], [-800, 420, 9], [-700, 420, 6], [-640, 480, 3], [-760, 560, 7], [-660, 620, 3], [-940, 560, 20], [-920, 700, 9], [-1000, 780, 6], [-1060, 60, 30]];

let LAND = null;
function land() {
  if (LAND) return LAND; const ways = [];
  for (const r of ROADS) ways.push({ k: r.k, name: r.name, p: [...(r.a ? [J[r.a]] : []), ...r.p, ...(r.b ? [J[r.b]] : [])], lim: r.lim, hw: r.k === 'auto' ? HWA : 5, sh: r.k === 'auto' ? 1.6 : 1.1, drop: 0.35, a: r.a, b: r.b, arm: r.k === 'auto' ? 24 : [r.a, r.b].some((q) => EXITS.some((e) => e[0] === q)) ? 22 : 16 });
  // the proving ground: a stadium of tarmac and, across it, the skid pad
  { const P = [], cx = PROVING.x, cz = PROVING.z, R = 62, H = 42; for (let i = 0; i <= 44; i++) { const t = (i / 44) * TAU, c = Math.cos(t), s = Math.sin(t); P.push([cx + c * R, cz + s * R + (s > 0.001 ? H : s < -0.001 ? -H : 0), 9.05]); } const Q = []; P.forEach((p, i) => { const q = P[i - 1]; if (q && Math.hypot(p[0] - q[0], p[1] - q[1]) > 30) { for (let k = 1; k < 8; k++) Q.push(p.map((v, j) => mix(q[j], v, k / 8))); } Q.push(p); }); ways.push({ k: 'oval', name: PROVING.name, p: Q, hw: 6, sh: 0.6, drop: 0.12 }); }
  ways.push({ k: 'oval', name: 'Acceso a la pista', p: [[-748, -316, 7.8], [-746, -346, 8.4], [-742, -376, 9], [-742, -400, 9.05]], hw: 4, sh: 0.6, drop: 0.12 });
  for (const l of LANES) ways.push({ k: l.k, p: l.p, hw: l.w / 2, sh: 0.5, drop: 0.2 });
  const line = (a, b) => { const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 4)); return Array.from({ length: n }, (_, i) => a.map((v, k) => mix(v, b[k], i / n))); };
  for (const w of ways) {
    const g = w.k === 'auto' || w.k === 'road', q = w.p.slice(g && w.a ? 1 : 0, g && w.b ? -1 : undefined), e = w.p[w.p.length - 1]; w.pts = spline(q, w.k === 'auto' ? 4 : 3, g && w.a ? w.p[0] : null, g && w.b ? e : null);
    if (g && w.a) w.pts.unshift(...line(w.p[0], q[0])); if (g && w.b) w.pts.push(...line(q[q.length - 1], e).slice(1), e.slice());
    let s = 0; w.s = w.pts.map((p, i) => (i ? (s += Math.hypot(p[0] - w.pts[i - 1][0], p[1] - w.pts[i - 1][1])) : 0)); w.len = s;
    w.box = [1e9, -1e9, 1e9, -1e9]; for (const p of w.pts) { w.box[0] = Math.min(w.box[0], p[0]); w.box[1] = Math.max(w.box[1], p[0]); w.box[2] = Math.min(w.box[2], p[1]); w.box[3] = Math.max(w.box[3], p[1]); }
    // where the road leaves the ground: the lake
    w.air = w.k === 'auto' ? w.pts.map((p) => lakeD(p[0], p[1]) < 1.12) : null;
  }
  const near = (w, x, z, o, from = 0, to = w.pts.length - 1) => { let bd = 1e9; const P = w.pts; o.i = -1; for (let i = from; i < to; i++) { const a = P[i], b = P[i + 1], dx = b[0] - a[0], dz = b[1] - a[1], t = cl(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1), 0, 1), d = (a[0] + dx * t - x) ** 2 + (a[1] + dz * t - z) ** 2; if (d < bd) { bd = d; o.y = mix(a[2], b[2], t); o.s = mix(w.s[i], w.s[i + 1], t); o.i = i; } } o.d = Math.sqrt(bd); return o; };
  const box = (w, x, z, m) => x > w.box[0] - m && x < w.box[1] + m && z > w.box[2] - m && z < w.box[3] + m, o = {};
  const pin = PINS.map((p) => [...p, 1]); for (const w of ways) if (w.k !== 'path') for (let i = 0; i < w.pts.length; i += w.k === 'auto' ? 9 : 8) if (!w.air?.[i]) pin.push([...w.pts[i], 0.45]);
  const rim = (x, z) => { const dc = x <= CX && z <= CZ ? Math.hypot(CX - x, CZ - z) : x <= CX ? CX - x : CZ - z; return sm(2, 90, dc) * sm(X0, X0 + 90, x) * sm(Z0, Z0 + 90, z) * sm(Z1, Z1 - 95, z) * sm(X1, X1 - 80, x); };
  const natural = (x, z) => {
    let n = 0, d = 0; for (const p of pin) { const w = p[3] / ((p[0] - x) ** 2 + (p[1] - z) ** 2 + 900) ** 2; n += w * p[2]; d += w; } let h = n / d; const far = sm(30, 260, Math.min(...[CX - x, CZ - z].filter((v) => v > 0), 1e9));
    h += (fbm(x * 0.012, z * 0.012) - 0.48) * (6 + 30 * far) * sm(3, 18, h) + (fbm(x * 0.045 + 5, z * 0.045) - 0.5) * 3.4; h = Math.max(h, 0.4) * rim(x, z); const l = lakeD(x, z) + (fbm(x * 0.02, z * 0.02 + 8) - 0.5) * 0.22; if (l < 1.5) h = mix(l < 1 ? SEA - 7 * (1 - l) : SEA + (l - 1) * 13, h, sm(1.0, 1.5, l)); return h;
  };
  const V = new Float32Array(N1 * (NZ + 1)), top = new Float32Array(V.length), earth = new Float32Array(V.length);
  for (let j = 0; j <= NZ; j++) for (let i = 0; i <= NX; i++) {
    const x = X0 + i * GS, z = Z0 + j * GS, v = j * N1 + i; if (x > CX + GS && z > CZ + GS) continue; let h = natural(x, z);
    for (const s of SLABS) { const [a, b, c, d] = s.r, e = Math.hypot(Math.max(a - x, 0, x - b), Math.max(c - z, 0, z - d)); if (e > 60) continue; const g = 8, f = cl(Math.abs(h - s.y) * 2, 8, 44), k = 1 - sm(g, g + f, e); h = mix(h, s.y - (s.k ? 0.14 : 0), k); }
    top[v] = h; const tun = x > TUNNEL.x0 - 1 && x < TUNNEL.x1 + 1;
    for (const pass of [0, 1, 2]) { /* lanes, roads, and last the test track, which is cut into the bank of the motorway */ let n = 0, dn = 0, m = 0, lo = 0;
      for (const w of ways) { const big = w.k === 'auto' || w.k === 'road'; if ((w.k === 'oval' && w.hw === 6 ? 2 : big ? 1 : 0) !== pass || !box(w, x, z, 60)) continue; near(w, x, z, o); if (w.air && (w.air[o.i] || w.air[o.i + 1])) { if (o.d < 20) h = Math.min(h, o.y - 2.2); continue; }
        const core = w.k === 'auto' && tun ? 17.5 : w.hw + w.sh + (pass === 1 ? 7 : 4.5), f = w.k === 'auto' && tun ? 5 : cl(Math.abs(h - o.y) * 1.8, 5, pass === 2 ? 14 : 34), k = 1 - sm(core, core + f, o.d); if (k <= 0) continue; n += k * k * o.y; dn += k * k; m = Math.max(m, k); if (o.d < w.hw + w.sh + 3) lo = Math.max(lo, w.drop + (w.k === 'auto' ? 0.35 : 0.2)); }
      if (m) { h = mix(h, n / dn - 0.05, m) - lo; if (pass) earth[v] = Math.max(earth[v], m * sm(0.5, 5, Math.abs(top[v] - h))); } }
    V[v] = x >= CX && z >= CZ || i === 0 || j === 0 || i === NX || j === NZ ? 0 : h; if (x === CX && z >= CZ || z === CZ && x >= CX) V[v] = 0;
  }
  // segments of every way by 20 m cell: height() asks only those
  const HC = 20, HX = Math.ceil((X1 - X0) / HC), HZ = Math.ceil((Z1 - Z0) / HC), cells = new Array(HX * HZ);
  ways.forEach((w, wi) => { for (let i = 0; i < w.pts.length - 1; i++) { const a = w.pts[i], b = w.pts[i + 1], m = w.hw + w.sh + 1; for (let q = Math.floor((Math.min(a[1], b[1]) - m - Z0) / HC); q <= (Math.max(a[1], b[1]) + m - Z0) / HC; q++) for (let p = Math.floor((Math.min(a[0], b[0]) - m - X0) / HC); p <= (Math.max(a[0], b[0]) + m - X0) / HC; p++) if (p >= 0 && q >= 0 && p < HX && q < HZ) (cells[q * HX + p] || (cells[q * HX + p] = [])).push([wi, i]); } });
  // the way under a point: { w, d, y, s } with the height of its surface, or null
  const under = (x, z, m = 0) => { const c = cells[Math.floor((z - Z0) / HC) * HX + Math.floor((x - X0) / HC)]; if (!c) return null; let best = null, by = -1e9; for (const [wi, i] of c) { const w = ways[wi], a = w.pts[i], b = w.pts[i + 1], dx = b[0] - a[0], dz = b[1] - a[1], t = cl(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1), 0, 1), d = Math.hypot(a[0] + dx * t - x, a[1] + dz * t - z), r = w.hw + w.sh + m; if (d > r) continue; const y = mix(a[2], b[2], t) - w.drop * Math.max(0, d - w.hw) / w.sh - (d > w.hw ? 0.001 : 0), pr = (w.k === 'auto' ? 200 : w.k === 'road' ? 100 : 0) - d; if (pr > by) { by = pr; best = U; U.w = w; U.d = d; U.y = y; U.s = mix(w.s[i], w.s[i + 1], t); U.air = !!w.air?.[i]; } } return best; }, U = {};
  const at = (x, z) => { const u = cl((x - X0) / GS, 0, NX - 1e-4), w = cl((z - Z0) / GS, 0, NZ - 1e-4), i = u | 0, j = w | 0, a = u - i, b = w - j, p = j * N1 + i, r = p + N1; return a + b <= 1 ? V[p] + (V[p + 1] - V[p]) * a + (V[r] - V[p]) * b : V[r + 1] + (V[r] - V[r + 1]) * (1 - a) + (V[p + 1] - V[r + 1]) * (1 - b); };
  return (LAND = { ways, V, top, earth, at, near, under, box, o: {} });
}
function lakeD(x, z) { return Math.hypot((x - LAKE.x) / LAKE.rx, (z - LAKE.z) / LAKE.rz); }
export const has = (x, z) => x > X0 && z > Z0 && x < X1 && z < Z1 && !inside(x, z);
/** Ground height of the country, null = not here. Under the lake: the surface of the water. */
export function height(x, z) {
  if (!has(x, z)) return null; const L = land(), g = L.at(x, z), u = L.under(x, z); let h = g; if (u && (u.y > g || u.air)) h = u.y;
  for (const s of SLABS) if (s.k && x > s.r[0] && x < s.r[1] && z > s.r[2] && z < s.r[3]) h = Math.max(h, s.y); return h < SEA ? SEA : h;
}
export const water = (x, z) => has(x, z) && lakeD(x, z) < 1.4 && land().at(x, z) < SEA - 0.05 && !land().under(x, z);
/** Bare earth, tarmac or grass for the tyres: 1 road, 0 dirt, 5 green, 4 water. */
const kind = (x, z) => { const L = land(), u = L.under(x, z, -0.6); if (u && u.d <= u.w.hw + 0.4) return u.w.k === 'auto' || u.w.k === 'road' ? 1 : u.w.k === 'oval' ? 8 : 0; if (L.at(x, z) < SEA) return 4; for (const s of SLABS) if (s.k && x > s.r[0] && x < s.r[1] && z > s.r[2] && z < s.r[3]) return s.k === 'pave' ? 2 : 8; return 5; };
export function raster(fill, B) {
  for (let z = B.z0; z < Math.min(B.z1, Z1 - 5); z++) { const e = z >= CZ ? CX : Math.min(X1, 376); for (let x = B.x0, k; x < e; x = k) { const v = kind(x + 0.5, z + 0.5); k = x + 1; while (k < e && kind(k + 0.5, z + 0.5) === v) k++; fill(x, z, k, z + 1, v); } }
}
// ---- limits: km/h, 0 = free
const limAt = (w, s) => { let v = null; for (const [d, k] of w.lim || []) if (s >= d) v = k; return v; };
/** Limit of the country road under a point: { kmh (0 = free), auto }, or null. */
export const limitAt = (x, z) => { if (!has(x, z)) return null; const u = land().under(x, z); return u && u.w.lim ? { kmh: limAt(u.w, u.s), auto: u.w.k === 'auto' } : null; };
export const district = (x, z) => { for (const v of VILLAGES) if (x > v.r[0] && x < v.r[1] && z > v.r[2] && z < v.r[3]) return v.name; return NAME; };
// ---- the road graph
export function roads({ addNode, link, node }) {
  const N = {}, nd = (x, z, w = 1) => { const n = addNode(x, z, w, w); n.campo = true; return n; }; for (const k in J) { const e = EXITS.find((q) => q[0] === k), n = N[k] = nd(J[k][0], J[k][1], 10); if (e) { n.auto = e[1]; n[e[1] === 'x' ? 'wz' : 'wx'] = HWA * 2; } }
  const L2 = (w) => (a, b, name) => { const ax = Math.abs(b.x - a.x) >= Math.abs(b.z - a.z) ? 'x' : 'z', W = w.hw * 2, mid = L.near(w, (a.x + b.x) / 2, (a.z + b.z) / 2, {}).s; link({ a, b, lim: limAt(w, mid), axis: ax, width: W, name, line: ax === 'z' ? (a.x + b.x) / 2 : (a.z + b.z) / 2, campo: true }); };
  const L = land(), G = { [AUTOVIA]: [[320, -560], [-560, 720]], 'Carretera del Embalse': [0, [-560, -320]], 'Carretera de la Masía': [0, [-560, 320]], 'Carretera de la Sierra': [0, [0, -560]] }, ws = L.ways.filter((w) => w.k === 'auto' || w.k === 'road');
  ws.forEach((w) => { const big = w.k === 'auto', first = w.a ? null : nd(w.pts[0][0], w.pts[0][1]); if (first) L2(w)(node(...G[w.name][0]), first, w.name); const last = wayLinks(w, N, first, nd, L2(w), big ? 46 : 30, big ? 0.22 : 0.3, w.arm); if (!w.b) L2(w)(last, node(...G[w.name][1]), w.name); });
}
export const ways = () => land().ways;

// ---------------------------------------------------------------------------------------------
// Boards
// ---------------------------------------------------------------------------------------------
const BOARDS = [['bienvenida', 'BIENVENIDOS A LA COMARCA', '#7a5a2c', '#fff3d6'], ['area', 'ÁREA LOS ALMENDROS', '#1b5e8c', '#ffffff'], ['cafe', 'CAFÉ DE CAMIONEROS', '#c8402a', '#fff3d6'], ['gasoil', 'GASOLINA · GASÓLEO · CARGA', '#f2c230', '#1c1c1c'], ['aldana', 'ALDANA MOTOR · PRUEBAS', '#17181c', '#e8e4d8'], ['meta', 'SALIDA', '#17181c', '#ffffff'], ['masia', 'MASÍA QUINTANA', '#efe2c4', '#5a2414'], ['queso', 'QUESO · ACEITE · MIEL', '#2f6b4a', '#fff3d6'], ['peaje', 'PEAJE AUTOMÁTICO · 3 €', '#1b5e8c', '#ffffff'], ['tunel', 'TÚNEL DEL ZORRO', '#1b5e8c', '#ffffff'], ['embalse', 'EMBALSE DE LAS ÁNIMAS', '#1f6f73', '#ffffff'], ['viento', 'PARQUE EÓLICO LA CIMERA', '#e8efe9', '#2f6b4a'], ['ermita', 'ERMITA DE SAN TELMO', '#efe2c4', '#5a2414'], ['viaducto', 'VIENTO LATERAL · MODERE', '#f2c230', '#1c1c1c'], ['bosque', 'MERENDERO DEL PINAR', '#7a5a38', '#fff3d6'], ['obras', 'PRIVADO · PISTA', '#c8402a', '#ffffff'], ...EXITS.map((e) => ['salida' + e[2], `SALIDA ${e[2]} · ${e[3]}`, '#1b5e8c', '#ffffff']), ['libre', 'SIN LÍMITE · ACONSEJADO 130', '#f2efe6', '#17191c'], ['finlibre', 'FIN DEL TRAMO SIN LÍMITE', '#f2c230', '#1c1c1c'], ['penaluz', 'PEÑALUZ · 214 VECINOS', '#efe2c4', '#5a2414'], ['trigalejo', 'TRIGALEJO · PAN Y MOLINO', '#efe2c4', '#5a2414'], ['bar1', 'BAR LA CUMBRE', '#1f6f73', '#fff3d6'], ['horno2', 'HORNO DE LA ERA', '#b5482f', '#fff3d6'], ['mercado', 'MERCADO LOS JUEVES', '#2f6b4a', '#fff3d6']];
const uv = (id) => { const i = BOARDS.findIndex((b) => b[0] === id), x = (i % 2) * 0.5, y = Math.floor(i / 2) * 0.0625; return [x + 0.003, 1 - y - 0.061, x + 0.497, 1 - y - 0.0015]; };
function boards() {
  const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = 1024; c.height = 2048;
  BOARDS.forEach(([, text, bg, fg], i) => { const x = (i % 2) * 512, y = Math.floor(i / 2) * 128; g.fillStyle = bg; g.fillRect(x, y, 512, 128); g.strokeStyle = fg; g.lineWidth = 4; g.strokeRect(x + 9, y + 9, 494, 110); let px = 74; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = fg; do g.font = `700 ${px}px "Barlow Condensed","Arial Narrow",sans-serif`; while (g.measureText(text).width > 456 && (px -= 2) > 14); g.fillText(text, x + 256, y + 68); });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
const board = (g, name, x, y, z, rot, len, posts = 2, two = false) => { const [u0, v0, u1, v1] = uv(name), h = len / 4; g.at(x, y, z, rot).col('#ffffff', SIGN).quad([-len / 2, 0, 0.07], [len / 2, 0, 0.07], [len / 2, h, 0.07], [-len / 2, h, 0.07], u0, v0, u1, v1); if (two) g.quad([len / 2, 0, -0.07], [-len / 2, 0, -0.07], [-len / 2, h, -0.07], [len / 2, h, -0.07], u0, v0, u1, v1); g.col('#6a6f75', PLAIN).box(-len / 2 - 0.05, -0.05, -0.06, len / 2 + 0.05, h + 0.05, 0.06); if (posts) for (const s of [-1, 1]) g.box(s * (len / 2 - 0.4) - 0.09, -posts - 0.5, -0.14, s * (len / 2 - 0.4) + 0.09, h, -0.02); };

// ---------------------------------------------------------------------------------------------
// What stands on it
// ---------------------------------------------------------------------------------------------
export function build(W, rng, K) {
  const L = land(), low = W.G.settings.quality === 'low', y = (x, z) => height(x, z) ?? 0, zones = {}, taken = [];
  const zone = (id, far = 1500, near = 170) => (zones[id] ??= { a: new Geo(), d: new Geo(), far, near }), keep = (...r) => taken.push(r);
  const lamp = (x, z, rot) => { const g = y(x, z), rec = W._propBegin('lamp', x, z); W.tpl(W.T.lamp, x, g, z, rot); const hx = x + Math.sin(rot) * 2.1, hz = z + Math.cos(rot) * 2.1; W.sbox(hx - 0.18, g + 7.22, hz - 0.18, hx + 0.18, g + 7.32, hz + 0.18, 'lamp', '#ffcf8a'); rec.lamp = W.lamps.length; W.lamps.push({ x: hx, y: g + 7.1, z: hz, pool: 24 }); W._propEnd(rec, 0.2, g + 7.5); };
  const S = { W, K, rng, L, low, y, zone, zones, keep, taken, lamp, T: plants(K) };
  for (const f of [ribbons, barriers, viaduct, tunnel, service, farm, villages, exits, proving, wind, extras, green]) try { f(S); } catch (e) { console.error('[campo]', f.name, e); }
  const make = W._makeWater; W._makeWater = function () { delete W._makeWater; make.call(W); attach(S); };
  const P = W.places; P.areaServicio = { x: 118, z: -806, y: SERVICE.y, name: SERVICE.name }; P.masia = { x: -712, z: 196, y: FARM.y, name: FARM.name }; P.pista = { x: PROVING.x, z: -404, y: 9, name: PROVING.name }; P.embalse = { x: -1002, z: 30, y: 14, name: LAKE.name }; P.eolico = { x: -1030, z: -728, y: 57, name: 'Mirador de la Cimera' }; P.ermita = { x: -1030, z: 562, y: 39, name: 'Ermita de San Telmo' }; P.tunel = { x: -412, z: -782, y: TUNNEL.top, name: 'Mirador del Zorro' }; P.peaje = { ...PEAJE, y: 11 }; for (const v of VILLAGES) P[v.name === 'Peñaluz' ? 'penaluz' : 'trigalejo'] = { x: v.at[0], z: v.at[1], y: v.y, name: v.name };
}
const side = (P, i) => { const p = P[Math.max(0, i - 1)], q = P[Math.min(P.length - 1, i + 1)], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; return [(q[1] - p[1]) / l, -(q[0] - p[0]) / l]; };
function ribbons({ zone, L, low, W, K }) {
  // each road in stretches, so that far ones are not drawn
  L.ways.forEach((w, wi) => {
    const P = w.pts, n = P.length, big = w.k === 'auto', st = low ? 2 : 1, xs = big ? [-15.6, -14, -7, 0, 7, 14, 15.6] : w.k === 'road' || w.k === 'oval' ? [-w.hw - w.sh, -w.hw, 0, w.hw, w.hw + w.sh] : [-w.hw - w.sh, -w.hw, w.hw, w.hw + w.sh], arm = w.arm || 0; let prev = null, a = null, key = '';
    const mark = (s) => Math.min(w.a ? sm(arm * 0.62, arm * 0.8, s) : 1, w.b ? sm(arm * 0.62, arm * 0.8, w.len - s) : 1);
    for (let i = 0; i < n; i = i === n - 1 ? n : Math.min(n - 1, i + st)) {
      const k = 'via' + wi + '_' + Math.floor(w.s[i] / 260); if (k !== key) { key = k; a = zone(k, 1600).a; a.at(0, 0, 0); if (prev) { i = Math.max(0, i - st); prev = null; } }
      a.col(w.k === 'path' ? '#d8c9a8' : '#ffffff', big ? AUTO : w.k === 'road' || w.k === 'oval' ? ROAD : w.k === 'track' ? TRACK : GRAVEL); const [sx, sz] = side(P, i), p = P[i], lift = big ? 0 : w.k === 'road' ? -0.015 : 0.03;
      const ids = xs.map((o) => { a.w = big || w.k === 'road' || w.k === 'oval' ? mark(w.s[i]) : 0; return a.v(p[0] + sx * o, p[2] + lift - (Math.abs(o) > w.hw ? w.drop : 0), p[1] + sz * o, 0, 1, 0, o * (w.k === 'oval' ? 5 / w.hw : 1), w.s[i]); });
      if (prev) for (let q = 0; q < xs.length - 1; q++) { a.tri(prev[q], ids[q], prev[q + 1]); a.tri(prev[q + 1], ids[q], ids[q + 1]); } prev = ids;
    }
    a.w = 0;
  });
}
// a chain of small boxes along a way: what the median, the rails and the parapets collide with
const chain = (W, pts, off, h, th, opt = {}) => { for (let i = 0; i < pts.length - 1; i++) { const a = pts[i], b = pts[i + 1], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1, sx = dz / l * off, sz = -dx / l * off, diag = Math.min(Math.abs(dx), Math.abs(dz)) / l > 0.12, n = diag ? Math.ceil(l / (off ? 1.6 : 0.9)) : 1; for (let k = 0; k < n; k++) { const x0 = a[0] + sx + dx * k / n, z0 = a[1] + sz + dz * k / n, x1 = a[0] + sx + dx * (k + 1) / n, z1 = a[1] + sz + dz * (k + 1) / n, y = mix(a[2], b[2], (k + 0.5) / n); W.collider(Math.min(x0, x1) - th, Math.min(z0, z1) - th, Math.max(x0, x1) + th, Math.max(z0, z1) + th, y + h, { walk: false, y0: y - 1.5, ...opt }); } } };
function barriers(S) {
  const { W, zone, L, low } = S, open = (x, z, m) => Object.values(J).some((j) => Math.hypot(j[0] - x, j[1] - z) < m), area = (x, z) => x > SERVICE.r[0] + 4 && x < SERVICE.r[1] - 4 && z < -776 && z > -790;
  L.ways.forEach((w, wi) => {
    if (w.k !== 'auto') return; const P = w.pts, n = P.length;
    for (const o of [0, -14.9, 14.9]) {
      let run = [], pr = null, post = 0; const flush = () => { if (run.length > 1) chain(W, run, o, 0.85, 0.16); run = []; pr = null; };
      for (let i = 0; i < n; i++) {
        const p = P[i], [sx, sz] = side(P, i), x = p[0] + sx * o, z = p[1] + sz * o, tun = x > TUNNEL.x0 && x < TUNNEL.x1 && z < -780 && z > -830, drop = p[2] - L.at(p[0] + sx * (o * 1.9), p[1] + sz * (o * 1.9)), g = zone('via' + wi + '_' + Math.floor(w.s[i] / 260)); // the rail only where it is needed
        if (o ? open(x, z, 30) || area(x, z) || tun || w.air[i] || drop < 1.4 : open(x, z, 26) || w.s[i] < 8 && !w.a || w.len - w.s[i] < 8 && !w.b) { flush(); continue; }
        run.push(p); const m = g.a.at(0, 0, 0), y = p[2], c = o ? [[0.05, 0.42], [0.09, 0.56], [0.05, 0.7], [-0.05, 0.7], [-0.05, 0.42]] : [[0.3, 0], [0.12, 0.35], [0.09, 0.85], [-0.09, 0.85], [-0.12, 0.35], [-0.3, 0]]; m.col(o ? '#b9bfc4' : '#cfcabf', o ? PLAIN : LIME);
        const q = c.map(([e, h]) => [x + sx * e, y + h, z + sz * e]); if (pr && pr.g === g) for (let k = 0; k < q.length - 1; k++) m.quad(pr.q[k + 1], q[k + 1], q[k], pr.q[k]); pr = { q, g }; if (o && ++post % 2 === 0) g.d.at(x, y, z, Math.atan2(sx, sz)).col('#8d949a', PLAIN).box(-0.05, -0.9, -0.05, 0.05, 0.6, 0.05);
      } flush();
    }
    for (let i = 6, s = 0; i < n - 4; i++) { if (w.s[i] < s) continue; const p = P[i], [sx, sz] = side(P, i); if (open(p[0], p[1], 20) || p[0] > TUNNEL.x0 - 14 && p[0] < TUNNEL.x1 + 14 || w.air[i]) continue; const lit = open(p[0], p[1], 150) || area(p[0], -780); s = w.s[i] + (lit ? 34 : 70); for (const q of lit ? [-1, 1] : [((s / 70) | 0) % 2 ? 1 : -1]) { const x = p[0] + sx * 16.3 * q, z = p[1] + sz * 16.3 * q; if (S.y(x, z) > p[2] - 2.6 && !area(x, z)) S.lamp(x, z, Math.atan2(-sx * q, -sz * q)); } }
  });
}
// piers, box girder, parapets and a windsock over the lake
function viaduct(S) {
  const { W, L, zone, low } = S, w = L.ways[4], P = w.pts, i0 = w.air.indexOf(true), i1 = w.air.lastIndexOf(true), A = Math.max(0, i0 - 3), B = Math.min(P.length - 1, i1 + 3), { a, d } = zone('viaducto', 1700); let pr = null;
  a.at(0, 0, 0); const cut = [[-15.7, 0], [-15.7, 0.95], [-15.35, 0.95], [-15.35, 0.02], null, [15.35, 0.02], [15.35, 0.95], [15.7, 0.95], [15.7, 0], [15.7, -0.5], [7.4, -1.1], [6.4, -3], [-6.4, -3], [-7.4, -1.1], [-15.7, -0.5], [-15.7, 0]];
  for (let i = A; i <= B; i++) { const p = P[i], [sx, sz] = side(P, i), q = cut.map((c) => c && [p[0] + sx * c[0], p[2] + c[1], p[1] + sz * c[0]]); if (pr) { a.col('#d8d1c2', LIME); for (let k = 0; k < cut.length - 1; k++) if (cut[k] && cut[k + 1]) a.quad(pr[k], q[k], q[k + 1], pr[k + 1]); } pr = q; }
  for (const o of [-15.5, 15.5]) chain(W, P.slice(A, B + 1), o, 1, 0.2);
  for (let i = i0, s = w.s[i0] + 12; i < i1; i++) { if (w.s[i] < s) continue; s = w.s[i] + 40; const p = P[i], [sx, sz] = side(P, i), rot = Math.atan2(sz, -sx) + HP, bed = Math.min(L.at(p[0], p[1]), 4) - 2, h = p[2] - 3 - bed; a.at(p[0], bed, p[1], Math.atan2(-sz, sx)); a.col('#cfc7b6', LIME); // twin blades, a cross-head, a footing in the water
    for (const k of [-5, 5]) { a.quad([k - 1.1, 0, 1.5], [k + 1.1, 0, 1.5], [k + 0.8, h, 1], [k - 0.8, h, 1]).quad([k + 1.1, 0, -1.5], [k - 1.1, 0, -1.5], [k - 0.8, h, -1], [k + 0.8, h, -1]).quad([k + 1.1, 0, 1.5], [k + 1.1, 0, -1.5], [k + 0.8, h, -1], [k + 0.8, h, 1]).quad([k - 1.1, 0, -1.5], [k - 1.1, 0, 1.5], [k - 0.8, h, 1], [k - 0.8, h, -1]); } a.box(-6.8, h - 1, -1.2, 6.8, h + 0.3, 1.2, 'D'); a.col('#a99f8c', MASON).box(-7.6, -1, -2.6, 7.6, 2.1 - bed - 2, 2.6);
    for (const k of [-1, 1]) { d.at(p[0] + sx * 15.5 * k, p[2] + 0.95, p[1] + sz * 15.5 * k).col('#ffd9a0', GLOW).box(-0.12, 0, -0.12, 0.12, 0.16, 0.12); W.lamps.push({ x: p[0] + sx * 12.6 * k, y: p[2] + 2, z: p[1] + sz * 12.6 * k, small: true, pool: 11, size: 0.6 }); } void rot; }
  for (const [i, r] of [[Math.max(0, i0 - 12), -1], [i1 + 10, 1]]) { const p = P[Math.min(P.length - 1, i)], x = p[0] + 17.6 * r, z = p[1]; board(d, 'viaducto', x, S.y(x, z) + 2.4, z, r > 0 ? 0 : Math.PI, 4.4); }
  { const p = P[i0], x = p[0] + 17.8, z = p[1] - 6; board(d, 'embalse', x, S.y(x, z) + 2.2, z - 22, Math.PI, 5); }
}
// a hill with a flat top over the road: portals of stone, a lined vault with lights
function tunnel(S) {
  const { W, L, zone, y } = S, T = TUNNEL, { a, d } = zone('tunel', 1500, 220), { x0, x1, z, top } = T, N = 12, R = 16.6, w = L.ways[3], road = (x) => L.near(w, x, z, L.o).y, arch = (k) => { const t = k / N * Math.PI; return [Math.cos(t) * R, Math.max(0, Math.sin(t)) * 7.6]; };
  a.at(0, 0, 0); const M = 12; for (let i = 0; i < M; i++) { const xa = mix(x0, x1, i / M), xb = mix(x0, x1, (i + 1) / M), ya = road(xa), yb = road(xb); for (let k = 0; k < N; k++) { const p = arch(k), q = arch(k + 1); a.col(k < 2 || k > N - 3 ? '#e9e2cf' : '#8f8a80', LIME); a.quad([xa, ya + p[1], z + p[0]], [xb, yb + p[1], z + p[0]], [xb, yb + q[1], z + q[0]], [xa, ya + q[1], z + q[0]]); a.quad([xa, ya + q[1], z + q[0]], [xb, yb + q[1], z + q[0]], [xb, yb + p[1], z + p[0]], [xa, ya + p[1], z + p[0]]); }
    for (const k of [-1, 1]) { a.col('#ffc98a', LUZ).box(xa + 2, (ya + yb) / 2 + 5.9, z + k * 9 - 0.25, xb - 2, (ya + yb) / 2 + 6.05, z + k * 9 + 0.25, 'D'); W.lamps.push({ x: (xa + xb) / 2, y: ya + 5.6, z: z + k * 6, small: true, pool: 13, size: 0.4 }); } }
  // the ground over it and the two faces
  const half = 30; a.col('#9aa05c', GRAVEL); for (let i = 0; i < 12; i++) for (let j = 0; j < 6; j++) { const xa = mix(x0, x1, i / 12), xb = mix(x0, x1, (i + 1) / 12), za = z - half + j * 10, zb = za + 10; a.quad([xa, top + 0.02, zb], [xb, top + 0.02, zb], [xb, top + 0.02, za], [xa, top + 0.02, za]); }
  for (const [x, s] of [[x0, -1], [x1, 1]]) { const g = road(x), F = (p, q, r, t) => (s > 0 ? a.quad(p, q, r, t) : a.quad(q, p, t, r)); a.col('#c9b591', MASON); const X = x + s * 0.05; for (let k = 0; k < N; k++) { const p = arch(k), q = arch(k + 1); F([X, g + p[1], z + p[0]], [X, g + q[1], z + q[0]], [X, top + 0.6, z + q[0]], [X, top + 0.6, z + p[0]]); } for (const e of [-1, 1]) { const za = z + e * R, zb = z + e * (half + 6); if (e > 0) F([X, g - 3, zb], [X, g - 3, za], [X, top + 0.6, za], [X, top + 0.6, zb]); else F([X, g - 3, za], [X, g - 3, zb], [X, top + 0.6, zb], [X, top + 0.6, za]); W.collider(x - 0.7, Math.min(za, zb), x + 0.7, Math.max(za, zb), top + 1, { walk: false }); }
    a.col('#e8dcc0', LIME); for (let k = 0; k < N; k++) { const t0 = k / N * Math.PI, t1 = (k + 1) / N * Math.PI, P = (t, r, o) => [X + s * o, g + Math.max(0, Math.sin(t)) * (7.6 + r), z + Math.cos(t) * (R + r)]; F(P(t0, 0, 0.35), P(t1, 0, 0.35), P(t1, 1.1, 0.35), P(t0, 1.1, 0.35)); F(P(t0, 1.1, 0.35), P(t1, 1.1, 0.35), P(t1, 1.1, 0), P(t0, 1.1, 0)); }
    a.box(x - 0.6, top + 0.4, z - half - 6, x + 0.6, top + 1.05, z + half + 6); board(d, 'tunel', X + s * 0.4, g + 10.2, z, s > 0 ? HP : -HP, 9, 0); }
  for (const e of [-1, 1]) for (let i = 0; i < 6; i++) { const xa = mix(x0, x1, i / 6), xb = mix(x0, x1, (i + 1) / 6); W.collider(xa, z + e * (R - 0.4), xb, z + e * (R + 1.2), road(xa) + 5, { walk: false }); }
  W.collider(x0, z - half, x1, z + half, top + 0.02, { y0: Math.max(road(x0), road(x1)) + 7.4 }); S.keep(x0 - 8, z - half - 6, x1 + 8, z + half + 6);
  for (const x of [-396, -412, -428]) W.tpl(W.T.bench, x, top, z + 25, 0); for (let x = x0 + 3; x < x1; x += 3) d.at(x, top, z + 28.5).col('#7d5a38', PLANK).box(-0.07, 0, -0.07, 0.07, 1.05, 0.07).box(0, 0.82, -0.03, 3, 0.96, 0.03).box(0, 0.42, -0.03, 3, 0.54, 0.03); W.collider(x0, z + 28.4, x1, z + 28.6, top + 1.1, { walk: false, y0: top - 0.5 });
}
// box building in stone or lime with windows: { x, z = middle, rot, w, dp, h, wall, roof }
function house(S, id, o) {
  const { a, d } = S.zone(id, 1200), { x, z, rot = 0, w, dp, h, g = S.y(x, z) } = o, hw = w / 2, q = dp / 2, c = Math.round(Math.cos(rot)), swap = !c; a.at(x, g, z, rot).col(o.wall || '#d9c7a2', o.kind ?? MASON).box(-hw, -1.5, -q, hw, h, q, 't'); if (o.roof === 'flat') { a.col('#8d8a84', PAVE).box(-hw - 0.3, h, -q - 0.3, hw + 0.3, h + 0.35, q + 0.3); } else a.gable(-hw, -q, hw, q, h, dp * 0.24, 0.5, o.tile || '#b8653f', o.wall || '#d9c7a2');
  S.W.collider(x - (swap ? q : hw), z - (swap ? hw : q), x + (swap ? q : hw), z + (swap ? hw : q), g + h); S.keep(x - Math.max(hw, q) - 2, z - Math.max(hw, q) - 2, x + Math.max(hw, q) + 2, z + Math.max(hw, q) + 2);
  for (let f = 0; f < Math.floor(h / 2.9); f++) for (const s of [-1, 1]) for (let i = 0, n = Math.floor(w / 3.4); i < n; i++) { const u = (i - (n - 1) / 2) * 3.4, v = f * 2.9 + 1.1; if (s > 0 && f === 0 && Math.abs(u - (o.door ?? 0)) < 1.6) continue; const k = i * 7 + f * 3 + s; s > 0 ? a.col('#ffffff', GLASS).quad([u - 0.55, v, q + 0.03], [u + 0.55, v, q + 0.03], [u + 0.55, v + 1.2, q + 0.03], [u - 0.55, v + 1.2, q + 0.03], k, 3, k, 3) : a.col('#ffffff', GLASS).quad([u + 0.55, v, -q - 0.03], [u - 0.55, v, -q - 0.03], [u - 0.55, v + 1.2, -q - 0.03], [u + 0.55, v + 1.2, -q - 0.03], k, 5, k, 5); d.at(x, g, z, rot).col(o.tint || '#2f6b4a', PLANK).box(u - 1.15, v - 0.05, s * q - (s < 0 ? 0.08 : 0), u - 0.58, v + 1.25, s * q + (s > 0 ? 0.08 : 0)).box(u + 0.58, v - 0.05, s * q - (s < 0 ? 0.08 : 0), u + 1.15, v + 1.25, s * q + (s > 0 ? 0.08 : 0)); }
  const u = o.door ?? 0; a.at(x, g, z, rot).col(o.tint || '#5a3a22', PLANK).quad([u - 0.6, 0, q + 0.04], [u + 0.6, 0, q + 0.04], [u + 0.6, 2.2, q + 0.04], [u - 0.6, 2.2, q + 0.04]); d.at(x, g, z, rot).col('#e8dcc0', LIME).box(u - 0.9, 0, q, u - 0.6, 2.4, q + 0.12).box(u + 0.6, 0, q, u + 0.9, 2.4, q + 0.12).box(u - 0.9, 2.2, q, u + 0.9, 2.5, q + 0.12);
  const D = { x: x + Math.cos(rot) * u + Math.sin(rot) * q, z: z - Math.sin(rot) * u + Math.cos(rot) * q, heading: rot, y: g }; if (o.enter) S.W.addDoor({ hours: null, w: 1, ...D, ...o.enter }); S.W.lamps.push({ x: D.x + Math.sin(rot), y: g + 2.6, z: D.z + Math.cos(rot), small: true, pool: 9, size: 0.7 }); return D;
}
function service(S) {
  const { W, zone, y } = S, [x0, x1, z0, z1] = SERVICE.r, g = SERVICE.y, { a, d } = zone('servicio', 1400, 200); S.keep(x0 - 3, z0 - 3, x1 + 3, z1 + 12);
  a.at(0, g, 0).col('#ffffff', ROAD); for (let x = x0; x < x1; x += 10) a.quad([x, 0.01, z1 + 5], [x + 10, 0.01, z1 + 5], [x + 10, 0.01, z1 - 1], [x, 0.01, z1 - 1], 2.6, x, 2.6, x + 10); a.col('#4b4d52', GRAVEL).box(x0, -0.8, z0, x1, 0.005, z1);
  // canopy on four columns over two islands
  const cx = 92, cz = -812; a.at(cx, g, cz).col('#f3ead6', LIME).box(-13, 5.1, -8, 13, 5.9, 8, 'D'); a.col('#c8402a', PLAIN).box(-13.1, 5.35, -8.1, 13.1, 5.6, 8.1); a.col('#fff1d2', GLOW); for (const u of [-8, 0, 8]) for (const v of [-4, 4]) a.box(u - 1.2, 5.02, v - 0.5, u + 1.2, 5.12, v + 0.5, 'tD');
  for (const u of [-11, 11]) for (const v of [-5, 5]) { a.col('#d9d3c6', PLAIN).box(u - 0.25, 0, v - 0.25, u + 0.25, 5.1, v + 0.25); W.collider(cx + u - 0.3, cz + v - 0.3, cx + u + 0.3, cz + v + 0.3, g + 5.1); }
  for (const u of [-6, 6]) { a.at(cx, g, cz).col('#cfcabf', LIME).box(u - 0.7, 0, -5, u + 0.7, 0.14, 5); for (const v of [-2.6, 2.6]) { W.tpl(W.T.pump, cx + u, g + 0.12, cz + v, HP); W.pumps.push({ x: cx + u, z: cz + v, rot: HP }); W.collider(cx + u - 0.45, cz + v - 0.45, cx + u + 0.45, cz + v + 0.45, g + 2.1); } }
  for (const v of [-4, 4]) W.lamps.push({ x: cx, y: g + 5, z: cz + v, pool: 24 });
  house(S, 'servicio', { x: 140, z: -830, rot: 0, w: 30, dp: 12, h: 4.2, wall: '#f3ead6', kind: LIME, roof: 'flat', tint: '#c8402a', g, enter: { id: 'campo_cafe', kind: 'shop_bar', theme: 'bar', name: 'Café de Camioneros' } }); board(d, 'cafe', 140, g + 4.5, -823.7, 0, 9, 0); board(a, 'area', x0 - 6, g + 5.4, z1 + 1.4, -HP, 5, 5.4, true); board(d, 'gasoil', cx, g + 6, cz + 8.3, 0, 8, 0);
  a.at(0, g, 0).col('#e8e4da', PLAIN); for (let i = 0; i < 9; i++) { a.box(118 + i * 3.4, 0.006, -814, 118.12 + i * 3.4, 0.02, -808.6); if (i < 8 && i % 2 === 0) W.parkingSpots.push({ x: 119.7 + i * 3.4, z: -811, heading: 0, fill: 0.7 }); }
  for (const [x, z] of [[156, -818], [161, -818], [166, -818]]) { d.at(x, g, z).col('#a98257', PLANK).box(-0.9, 0.7, -0.4, 0.9, 0.78, 0.4).box(-0.9, 0.42, -0.95, 0.9, 0.48, -0.65).box(-0.9, 0.42, 0.65, 0.9, 0.48, 0.95).box(-0.08, 0, -0.35, 0.08, 0.7, 0.35); W.collider(x - 0.9, z - 0.9, x + 0.9, z + 0.9, g + 0.8); }
  for (const [x, z, r] of [[64, -842, 0], [104, -842, 0], [170, -806, -HP], [64, -800, HP]]) S.lamp(x, z, r); W.walkStrips?.push({ ax: 124, az: -821, bx: 172, bz: -821, len: 48 });
}
function farm(S) {
  const { W, zone, y } = S, { a, d } = zone('masia', 1200, 190), g = FARM.y;
  house(S, 'masia', { x: -718, z: 172, rot: 0, w: 17, dp: 9, h: 6.4, enter: { id: 'campo_masia', kind: 'house', name: 'Masía Quintana' } }); house(S, 'masia', { x: -694, z: 164, rot: 0, w: 14, dp: 8, h: 4.6, tint: '#7a2f22', wall: '#c9b48a' }); house(S, 'masia', { x: -732, z: 194, rot: HP, w: 12, dp: 7, h: 3.6, wall: '#cdb98f' });
  board(d, 'masia', -701, y(-701, 222) + 2, 222, 0, 4.6); board(d, 'queso', -700.6, y(-700.6, 226) + 1.1, 226, 0, 3.4); a.at(-684, g, 188).col('#8f8a80', MASON).cyl(0, -1, 0, 1.5, 1.5, 1.9, 12).col('#5a3a22', PLANK).box(-1.5, 0.9, -0.08, -1.3, 2.7, 0.08).box(1.3, 0.9, -0.08, 1.5, 2.7, 0.08).box(-1.6, 2.6, -0.1, 1.6, 2.8, 0.1); W.collider(-685.5, 186.5, -682.5, 189.5, g + 0.9);
  for (const [x, z] of [[-690, 204], [-687.6, 204], [-688.8, 206], [-726, 206], [-640, 420], [-668, 520], [-690, 580], [-640, 560]]) { a.at(x, y(x, z), z, x).col('#d9b95c', TRACK).cyl(0, 0, -0.65, 0.9, 0.9, 1.3, 12, 1); W.collider(x - 0.8, z - 1.4, x + 0.8, z + 0.2, y(x, z) + 1.3); }
  // tractor shed and dry stone walls along the lane
  for (const [x, z, rot, w, dp, h] of [[-652, 380, 0, 9, 6, 3.4], [-812, 540, HP, 10, 7, 3.6], [-660, -130, 0, 8, 6, 3.2], [-640, 250, HP, 9, 6, 3.4], [-250, -684, 0, 9, 7, 3.4], [120, -676, 0, 10, 7, 3.6]]) house(S, 'casas' + (z < -300 ? 'n' : 'o'), { x, z, rot, w, dp, h, wall: '#cbb98f', enter: { id: 'campo_casa' + Math.round(-x), kind: 'house', name: 'Casa de campo' } });
}
// boards before every exit, and where a stretch without limit begins and ends
function exits(S) {
  const { L, zone, y } = S, put = (w, s, back, name, len = 6.4, off = 18.2) => { const P = w.pts; let i = 0; while (i < P.length - 2 && w.s[i + 1] < s) i++; const p = P[i], q = P[i + 1], h = Math.atan2(q[0] - p[0], q[1] - p[1]) + (back ? Math.PI : 0), x = p[0] - Math.cos(h) * off, z = p[1] + Math.sin(h) * off; if (w.air?.[i] || x > TUNNEL.x0 - 20 && x < TUNNEL.x1 + 20 && z < -770) return; const g = Math.max(p[2], y(x, z)), k = g - y(x, z) + 2.6; board(zone('via_c' + name, 900).a, name, x, g + 2.6, z, h + Math.PI, len, k); };
  for (const w of L.ways) { if (w.k !== 'auto') continue;
    for (const [id, , n] of EXITS) { if (w.b === id) for (const d of [250, 70]) if (w.len > d + 26) put(w, w.len - d, false, 'salida' + n); if (w.a === id) for (const d of [250, 70]) if (w.len > d + 26) put(w, d, true, 'salida' + n); }
    w.lim.forEach(([s, k], i) => { const e = w.lim[i + 1]?.[0] ?? w.len; if (k) return; put(w, s + (i ? 6 : 34), false, 'libre'); put(w, e - (w.lim[i + 1] ? 6 : 34), true, 'libre'); put(w, e + 4, false, 'finlibre'); put(w, s + (i ? -4 : 20), true, 'finlibre'); }); }
}
// two villages: whitewash and slate up on the hill, ochre and tiles among the wheat
function villages(S) {
  const { W, zone, y, lamp, K, T } = S; let n = 0;
  const pave = (id, g, tone) => { const { a } = zone(id, 1200); for (const s of SLABS) if (s.k === 'pave' && s.y === g) a.at(0, g, 0).col(tone, PAVE).box(s.r[0], -0.9, s.r[2], s.r[1], K.CURB, s.r[3]); };
  const home = (id, x, z, rot, w, dp, h, o = {}) => house(S, id, { x, z, rot, w, dp, h, g: y(x, z) + K.CURB, kind: LIME, ...o, enter: o.shop ? { id: 'campo_cafe' + (90 + n++), kind: 'shop_bar', theme: 'bar', name: o.shop } : { id: 'campo_casa' + (9000 + n++), kind: 'house', name: 'Casa de ' + o.v } });
  const bunting = (d, p, q) => { const k = 16, f = (t) => [mix(p[0], q[0], t), mix(p[1], q[1], t) - Math.sin(t * Math.PI) * 0.8, mix(p[2], q[2], t)]; d.at(0, 0, 0); for (let i = 0; i < k; i++) { const A = f(i / k), B = f((i + 1) / k), C = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2 - 0.45, (A[2] + B[2]) / 2]; d.col(['#c8402a', '#f2c230', '#1f6f73', '#efe2c4'][i % 4], PLAIN).face(A, C, B); d.face(B, C, A); } };
  const church = (id, x, z, wall, roof) => { const g = y(x, z) + K.CURB, { a, d } = zone(id, 1200); a.at(x, g, z).col(wall, LIME).box(-4.6, -1.5, -8, 4.6, 6.6, 8, 't').gable(-4.6, -8, 4.6, 8, 6.6, 2.4, 0.4, roof, wall); a.col('#5a3a22', PLANK).box(-1.1, 0, 7.96, 1.1, 3.2, 8.06); a.col('#ffcf87', GLASS).quad([-0.7, 4.3, 8.05], [0.7, 4.3, 8.05], [0.7, 5.7, 8.05], [-0.7, 5.7, 8.05], 3, 5, 3, 5); a.col(wall, LIME).box(4.6, -1.5, 3.4, 8.6, 11, 7.4); for (const u of [4.8, 8]) for (const v of [3.6, 6.8]) a.box(u, 11, v, u + 0.4, 13.4, v + 0.4); a.col(roof, PLAIN).box(4.3, 13.4, 3.1, 8.9, 13.8, 7.7, 'D').box(5.2, 13.8, 4, 8, 15, 6.8).box(6.1, 15, 4.9, 7.1, 16.6, 5.9); a.col('#b98a3a', PLAIN).cyl(6.6, 11.8, 5.4, 0.6, 0.3, 1, 10, 1); d.at(x, g, z).col('#23272b', PLAIN).box(6.55, 9.2, 7.4, 6.65, 10, 7.46).box(6.6, 9.15, 7.4, 7.1, 9.25, 7.46);
    W.collider(x - 4.6, z - 8, x + 4.6, z + 8, g + 7); W.collider(x + 4.6, z + 3.4, x + 8.6, z + 7.4, g + 13.6); W.lamps.push({ x, y: g + 3.8, z: z + 9.2, small: true, pool: 12 }); S.keep(x - 7, z - 10, x + 11, z + 12); };
  const fountain = (id, x, z) => { const g = y(x, z) + K.CURB, { a } = zone(id, 1200); a.at(x, g, z).col('#d9c7a2', MASON).cyl(0, 0, 0, 2.3, 2.3, 0.6, 12).col('#6fb9bd', PLAIN).disc(0, 0.61, 0, 2, 12).col('#d9c7a2', MASON).cyl(0, 0, 0, 0.35, 0.24, 1.7, 8).cyl(0, 1.7, 0, 0.3, 0.9, 0.28, 10); W.collider(x - 2, z - 2, x + 2, z + 2, g + 0.6); };
  const tree = (t, x, z) => { W.tpl(t, x, y(x, z) + 0.05, z, x, 1, S.K.M_FOL); W.collider(x - 0.25, z - 0.25, x + 0.25, z + 0.25, y(x, z) + 3, { walk: false }); };
  const strip = (ax, az, bx, bz) => W.walkStrips?.push({ ax, az, bx, bz, len: Math.hypot(bx - ax, bz - az) }), park = (x, z, heading) => W.parkingSpots.push({ x, z, heading, fill: 0.75 });
  { // Peñaluz
    const id = 'penaluz', N = Math.PI, SL = '#5d6670', d = zone(id).d; pave(id, 10, '#c9c2b2');
    [['Remigia', -98, 10, 6, 'gable'], ['los Oliva', -84, 11, 3.6], ['Fermín', -70, 10, 6], ['Casilda', -55, 12, 6], ['el Relojero', -40, 10, 3.6], ['Amparo', -26, 11, 6]].forEach(([v, x, w, h], i) => home(id, x, -883.4, 0, w, 8, h, { v, wall: i % 3 === 1 ? '#efe0c0' : '#f7f2e8', tile: SL, tint: ['#2f6b4a', '#1f5f8a', '#7a2f22'][i % 3] }));
    [['Nicasio', -98, 11, 3.6], ['las Hermanas Pardo', -83, 10, 6], ['Eladio', -68, 11, 3.6], ['la Maestra', -53, 10, 6], ['Tomasa', -38, 11, 3.6]].forEach(([v, x, w, h], i) => home(id, x, -857.4, N, w, 8, h, { v, wall: i % 2 ? '#f7f2e8' : '#e9ddc6', tile: SL, tint: ['#7a2f22', '#2f6b4a'][i % 2] }));
    home(id, -14.2, -836, HP, 11, 7.6, 6, { v: 'Virtudes', wall: '#f7f2e8', tile: SL }); home(id, 14.2, -836, -HP, 11, 7.6, 3.6, { v: 'Saturnino', wall: '#efe0c0', tile: SL, tint: '#1f5f8a' });
    church(id, 6, -899.5, '#f7f2e8', SL); home(id, 32, -884, 0, 14, 8, 6, { shop: 'Bar La Cumbre', wall: '#efe0c0', tile: SL, tint: '#1f6f73' }); board(d, 'bar1', 32, 13.1 + K.CURB, -879.85, 0, 5, 0); fountain(id, 24, -868); home(id, 41, -858, -HP, 11, 8, 6, { v: 'el Alcalde', wall: '#f7f2e8', tile: SL });
    for (const [x, z] of [[14, -874], [34, -874], [14, -860], [30, -860]]) tree(T.orange, x, z); for (const [x, z, r] of [[20, -873, N], [28, -873, N], [19.6, -863, 0]]) W.tpl(W.T.bench, x, 10 + K.CURB, z, r); for (const [x, z, r] of [[-90, -876, N], [-62, -864, 0], [-33, -876, N], [-6.4, -846, HP], [17, -867, 0], [36, -867, 0]]) lamp(x, z, r + N);
    bunting(d, [-62, 15.4, -879.6], [-62, 15.4, -861.2]); bunting(d, [-33, 15.4, -879.6], [-33, 15.4, -861.2]); board(d, 'penaluz', -118, y(-118, -877.6) + 1.7, -877.6, -HP, 4.4, 2); board(d, 'penaluz', 8.6, y(8.6, -816) + 1.6, -816, 0, 4, 2); strip(-100, -878, -8, -878); strip(-100, -862.2, -24, -862.2); strip(8, -870, 44, -870); for (const x of [-76, -47]) { park(x, -863.7, HP); park(x + 10, -876.3, -HP); }
  }
  { // Trigalejo, with its old windmill
    const id = 'trigalejo', N = Math.PI, d = zone(id).d, a = zone(id).a, OC = ['#e3c48c', '#efe0c0', '#d9a878', '#f3ead6']; pave(id, 8, '#d3c3a0');
    [['Jacinta', 398, 6], ['Basilio', 412, 3.6], ['la Partera', 426, 6]].forEach(([v, z, h], i) => home(id, -743.4, z, HP, 11, 8, h, { v, wall: OC[i], tint: ['#2f6b4a', '#7a2f22', '#1f5f8a'][i] })); home(id, -716.6, 402, -HP, 11, 8, 3.6, { v: 'Onofre', wall: OC[3] });
    [['Gregoria', -757, 6], ['los Medina', -771, 3.6], ['Severino', -786, 6]].forEach(([v, x, h], i) => home(id, x, 436.6, 0, 11, 8, h, { v, wall: OC[(i + 1) % 4], tint: ['#7a2f22', '#2f6b4a', '#5a3a22'][i] })); [['Paulina', -757, 3.6], ['el Herrero', -773, 6]].forEach(([v, x, h], i) => home(id, x, 463.4, N, 11, 8, h, { v, wall: OC[i * 2] }));
    home(id, -743.4, 484, HP, 11, 8, 6, { v: 'Leoncio', wall: OC[2] }); home(id, -716.6, 484, -HP, 11, 8, 3.6, { v: 'Eulalia', wall: OC[1], tint: '#1f5f8a' }); home(id, -743.4, 499.5, HP, 10, 8, 3.6, { v: 'Prudencio', wall: OC[3] });
    home(id, -696, 462.6, N, 14, 8, 6, { shop: 'Horno de la Era', wall: OC[1], tint: '#b5482f' }); board(d, 'horno2', -696, 11.1 + K.CURB, 458.45, N, 5, 0); church(id, -684, 424, '#efe0c0', '#a8553a'); fountain(id, -706, 440); board(d, 'mercado', -720.6, 9.5, 416, 0, 3.4, 1.4);
    [[-712, 430, '#c8402a'], [-700, 430, '#2f6b4a'], [-712, 450, '#f2c230'], [-684, 446, '#1f6f73']].forEach(([x, z, c]) => { const g = 8 + K.CURB; d.at(x, g, z).col('#a98257', PLANK).box(-1.6, 0, -0.8, 1.6, 0.9, 0.8); for (const u of [-1.5, 1.5]) d.box(u - 0.05, 0, -0.75, u + 0.05, 2.3, -0.65).box(u - 0.05, 0, 0.65, u + 0.05, 2.3, 0.75); d.col(c, PLAIN).quad([-1.8, 2.3, 1.1], [1.8, 2.3, 1.1], [1.8, 2.7, -1], [-1.8, 2.7, -1]).quad([1.8, 2.29, 1.1], [-1.8, 2.29, 1.1], [-1.8, 2.69, -1], [1.8, 2.69, -1]); for (let k = 0; k < 6; k++) d.at(x - 1.2 + k * 0.48, g + 1, z + (k % 2 ? 0.25 : -0.2), k).col(['#d94f2a', '#e8b23a', '#5f8f3a'][k % 3], PLAIN).ball(0, 0, 0, 0.2, 0.8, 6, 3); W.collider(x - 1.6, z - 0.8, x + 1.6, z + 0.8, g + 0.95); });
    for (const [x, z] of [[-720, 424], [-720, 446], [-692, 446], [-672, 446]]) tree(T.orange, x, z); for (const [x, z, r] of [[-706, 435.6, N], [-706, 444.4, 0]]) W.tpl(W.T.bench, x, 8 + K.CURB, z, r); for (const [x, z, r] of [[-736, 419, HP], [-724, 455, -HP], [-764, 444, N], [-778, 456, 0], [-736, 476, HP], [-698, 446, 0], [-724, 494, -HP]]) lamp(x, z, r + N);
    { const x = -676, z = 492, g = y(x, z); a.at(x, g, z).col('#f7f2e8', LIME).cyl(0, -1.5, 0, 3.6, 2.7, 9.5, 14).col('#5a3a22', PLANK).cyl(0, 8, 0, 3.1, 0.1, 2.6, 14).quad([-0.7, 0, 3.62], [0.7, 0, 3.62], [0.7, 2.1, 3.45], [-0.7, 2.1, 3.45]); a.box(-0.15, 7.4, 2.4, 0.15, 7.7, 4); for (let k = 0; k < 4; k++) { const t = 0.4 + k * HP, c = Math.cos(t), s = Math.sin(t), q = (u, v) => [c * u - s * v, 7.55 + s * u + c * v, 3.9]; a.col('#5a3a22', PLANK).quad(q(0.4, -0.12), q(6.6, -0.12), q(6.6, 0.12), q(0.4, 0.12)).quad(q(6.6, -0.12), q(0.4, -0.12), q(0.4, 0.12), q(6.6, 0.12)); a.col('#efe6cf', PLAIN).quad(q(1.4, 0.12), q(6.4, 0.12), q(6.4, 1.3), q(1.4, 1.3)).quad(q(6.4, 0.12), q(1.4, 0.12), q(1.4, 1.3), q(6.4, 1.3)); } W.collider(x - 2.9, z - 2.9, x + 2.9, z + 2.9, g + 8); W.places.molino = { x, z: z + 6, y: g, name: 'Molino de Trigalejo' }; }
    bunting(d, [-739.2, 12.6, 419], [-720.4, 12.6, 419]); bunting(d, [-764, 12.6, 440.8], [-764, 12.6, 459.2]); board(d, 'trigalejo', -724, y(-724, 380) + 1.7, 380, N, 4.4, 2); board(d, 'trigalejo', -806, y(-806, 513) + 1.7, 513.5, -HP, 4.4, 2); strip(-738, 394, -738, 443); strip(-722.2, 416, -722.2, 506); strip(-790, 442, -752, 442); strip(-718, 436, -674, 436); for (const z of [402, 411]) park(-736.3, z, 0); park(-723.7, 478, N); park(-764, 456.3, -HP); park(-778, 443.7, HP);
  }
}
function proving(S) {
  const { W, zone, y } = S, { a, d } = zone('pruebas', 1300, 200), g = 9, { x, z } = PROVING;
  a.at(x, g, z).col('#3c3e44', GRAVEL).disc(0, 0.03, 0, 30, 28); a.col('#e8e4da', PLAIN); for (let k = 0; k < 40; k++) { const t = k / 40 * TAU, u = (k + 0.5) / 40 * TAU, P = (t, r) => [Math.cos(t) * r, 0.05, Math.sin(t) * r]; a.quad(P(u, 22), P(u, 22.25), P(t, 22.25), P(t, 22)); }
  const sx = x + 62, sz = z + 20; a.at(sx, g + 0.09, sz).col('#ffffff', CHECK).quad([-6, 0, 1.5], [6, 0, 1.5], [6, 0, -1.5], [-6, 0, -1.5]); for (const k of [-7, 7]) { a.at(sx, g, sz).col('#2b2e33', PLAIN).box(k - 0.25, 0, -0.25, k + 0.25, 5.6, 0.25); W.collider(sx + k - 0.3, sz - 0.3, sx + k + 0.3, sz + 0.3, g + 5.6); } a.box(-7.2, 5.6, -0.3, 7.2, 7.3, 0.3); board(d, 'aldana', sx, g + 5.65, sz + 0.35, 0, 6.6, 0); board(d, 'aldana', sx, g + 5.65, sz - 0.35, Math.PI, 6.6, 0);
  for (let i = 0; i < 26; i++) { const t = -0.42 + (i % 13) * 0.07, s = i < 13 ? 1 : -1, r = 71.5, px = x + Math.cos(t * 2 + HP * s) * r, pz = z + s * 42 + Math.sin(t * 2 + HP * s) * r; d.at(px, y(px, pz), pz, -t * 2 - HP * s + HP).col('#1b1c1f', PLAIN); for (let q = 0; q < 3; q++) d.cyl(0, q * 0.27, 0, 0.36, 0.36, 0.25, 8, q === 2 ? 1 : 0); W.collider(px - 0.35, pz - 0.35, px + 0.35, pz + 0.35, y(px, pz) + 0.8, { walk: false }); }
  house(S, 'pruebas', { x: -668, z: -418, rot: Math.PI, w: 20, dp: 11, h: 5.8, wall: '#e6e8ea', kind: SHEET, roof: 'flat', tint: '#1b2a3a', enter: { id: 'campo_nave', kind: 'warehouse', name: 'Nave de pruebas Aldana' } }); board(d, 'aldana', -668, g + 4.2, -423.7, Math.PI, 7, 0); board(d, 'obras', -736, y(-736, -350) + 1.6, -350, 0, 3.4);
  for (const [px, pz, r] of [[-670, -500, -HP], [-670, -560, -HP], [-814, -500, HP], [-814, -560, HP], [-742, -404, Math.PI]]) S.lamp(px, pz, r);
  W.places.pistaMeta = { x: sx, z: sz, y: g, r: 62, h: 42, cx: x, cz: z, name: PROVING.name };
}
// nine turbines on the crest; the blades turn with the wind of the weather
const TURB = [[-1112, -760], [-1096, -664], [-1120, -580], [-1104, -300], [-1118, -120], [-1112, 250], [-1108, 400], [-1090, 480], [-820, -892]];
function wind(S) {
  const { a } = S.zone('molinos', 2600), W = S.W; S.mill = []; TURB.forEach(([x, z], i) => { const g = S.y(x, z), rot = HP - 0.35 + i * 0.05; a.at(x, g - 1, z, rot).col('#eef0ee', PLAIN).cyl(0, 0, 0, 2.1, 1.05, 58, 12).col('#d9dcda', PLAIN).box(-1.4, 57.4, -4.4, 1.4, 60.2, 2.4, 'D'); a.col('#ff3b2f', GLOW).box(-0.2, 60.2, -2.2, 0.2, 60.6, -1.8); W.collider(x - 1.9, z - 1.9, x + 1.9, z + 1.9, g + 56, { walk: false }); S.keep(x - 7, z - 7, x + 7, z + 7); S.mill.push([x, g + 57.8, z, rot, i]); });
  board(S.zone('extras').d, 'viento', -1008, S.y(-1008, -566) + 1.8, -566, 0.6, 4);
}
function extras(S) {
  const { W, zone, y } = S, { a, d } = zone('extras', 1200, 200), g = 39;
  house(S, 'extras', { x: -1032, z: 566, rot: 0, w: 8, dp: 13, h: 6, wall: '#f7f2e8', kind: LIME, tint: '#5a3a22' }); a.at(-1032, g, 573).col('#f7f2e8', LIME).box(-1.6, 6, -1.4, 1.6, 9.4, 0).col('#5a3a22', PLAIN).box(-0.6, 7.2, 0, 0.6, 8.6, 0.05).col('#b8653f', PLAIN).box(-1.8, 9.4, -1.6, 1.8, 9.7, 0.2); board(d, 'ermita', -1020, y(-1020, 583) + 1.4, 583, 0, 3.6);
  for (const [x, z] of [[-1004, 26], [-1000, 34], [-1010, 36]]) { const h = y(x, z); d.at(x, h, z, x).col('#a98257', PLANK).box(-0.9, 0.7, -0.4, 0.9, 0.78, 0.4).box(-0.9, 0.42, -0.95, 0.9, 0.48, -0.65).box(-0.9, 0.42, 0.65, 0.9, 0.48, 0.95).box(-0.08, 0, -0.35, 0.08, 0.7, 0.35); W.collider(x - 0.8, z - 0.8, x + 0.8, z + 0.8, h + 0.8); } board(d, 'bosque', -992, y(-992, 46) + 1.6, 46, 0, 3.6);
  { const x = -1030, z = -728, h = 57; for (const [u, v] of [[-10, 0], [10, 0], [0, -9]]) W.tpl(W.T.bench, x + u, h, z + v, u ? Math.sign(-u) * HP : 0); a.at(x, h, z).col('#d9c7a2', MASON).cyl(0, -0.5, 0, 1.2, 1, 1.6, 10, 1); W.collider(x - 1, z - 1, x + 1, z + 1, h + 1.1); }
  // toll: a frame over both carriageways
  { const { x, z } = PEAJE, h = y(x, z); a.at(x, h, z).col('#8d949a', PLAIN); for (const u of [-16.4, 0, 16.4]) { a.box(u - 0.28, -1, -0.28, u + 0.28, 6.9, 0.28); if (u) W.collider(x + u - 0.3, z - 0.3, x + u + 0.3, z + 0.3, h + 6.9); } a.box(-16.7, 6.9, -0.5, 16.7, 7.5, 0.5); a.col('#7dff9a', LUZ); for (const u of [-9.8, -6.4, -3, 3, 6.4, 9.8]) a.box(u - 0.5, 6.6, -0.3, u + 0.5, 6.85, 0.3, 'D'); for (const s of [-1, 1]) board(d, 'peaje', x, h + 7.55, z + s * 0.45, s > 0 ? 0 : Math.PI, 8.6, 0); }
  for (const [x, z, r] of [[-614, 332, HP], [-614, -308, HP], [12, -616, Math.PI], [341, -614, Math.PI]]) board(d, 'bienvenida', x, y(x, z) + 1.8, z, r, 6, 2, true);
  // power line across the plain
  const L2 = [[-640, 560], [-650, 460], [-690, 366], [-800, 260], [-790, 130], [-760, 10], [-740, -110], [-690, -220], [-660, -300]]; let pr = null; for (const [x, z] of L2) { const h = y(x, z); a.at(x, h, z, 0.5).col('#6a5546', PLANK).cyl(0, -1, 0, 0.2, 0.13, 10.5, 6).box(-1.6, 8.6, -0.08, 1.6, 8.78, 0.08); W.collider(x - 0.2, z - 0.2, x + 0.2, z + 0.2, h + 9, { walk: false }); const Q = [-1.5, 0, 1.5].map((u) => [x + u * Math.cos(0.5), h + (u ? 8.85 : 9.6), z - u * Math.sin(0.5)]); if (pr && !S.low) { d.at(0, 0, 0).col('#22262a', PLAIN); Q.forEach((q, i) => { const p = pr[i]; for (let k = 0; k < 6; k++) { const F = (t) => [mix(p[0], q[0], t), mix(p[1], q[1], t) - Math.sin(t * Math.PI) * 2.4, mix(p[2], q[2], t)]; d.rod(F(k / 6), F((k + 1) / 6), 0.025, 3); } }); } pr = Q; S.keep(x - 1, z - 1, x + 1, z + 1); }
}
function green(S) {
  const { W, y, L, low, rng, taken, T } = S, F = S.K.M_FOL, dens = low ? 1.35 : 1;
  const free = (x, z, r) => { if (!has(x, z) || x < -1235 || z < -1035 || x > 366) return false; for (const t of taken) if (x > t[0] - r && x < t[2] + r && z > t[1] - r && z < t[3] + r) return false; for (const s of SLABS) if ((s.k || s.id === 'pruebas' && Math.hypot((x - PROVING.x) / 88, (z - PROVING.z) / 114) < 1) && x > s.r[0] - r && x < s.r[1] + r && z > s.r[2] - r && z < s.r[3] + r) return false; for (const v of VILLAGES) if (x > v.r[0] && x < v.r[1] && z > v.r[2] && z < v.r[3]) return false; if (L.under(x, z, r + 1.2)) return false; const h = L.at(x, z); return h > 0.05 && (lakeD(x, z) > 1.5 || h > 0.5); };
  const steep = (x, z) => Math.hypot(y(x + 3, z) - y(x - 3, z), y(x, z + 3) - y(x, z - 3)) / 6, tone = () => { const v = 0.85 + rng() * 0.3; return [v * (0.95 + rng() * 0.1), v, v * 0.95]; };
  const put = (N, R, i, x, z, sc, half) => { const g = L.at(x, z) - 0.25, r = rng() * TAU, t = tone(); W._tierForce = 1; W.tpl(N[i], x, g, z, r, sc, F, t); W._tierForce = 2; W.tpl(R[i], x, g, z, r, sc, F, t); W._tierForce = null; if (half) W.collider(x - half, z - half, x + half, z + half, g + 4, { walk: false }); };
  const grid = (x0, z0, x1, z1, st, r, fn) => { for (let z = z0; z < z1; z += st) for (let x = x0; x < x1; x += st) { const X = x + (rng() - 0.5) * st * 0.8, Z = z + (rng() - 0.5) * st * 0.8; if (free(X, Z, r)) fn(X, Z); } };
  // orchards: olives by the farm, almonds up north, vines on the slope
  const field = (x0, z0, x1, z1, st, fn) => { for (let z = z0; z < z1; z += st) for (let x = x0; x < x1; x += st) if (free(x, z, 1.4) && steep(x, z) < 0.3) fn(x + rng() * 0.6, z + rng() * 0.6); taken.push([x0, z0, x1, z1]); };
  const ol = (x, z) => put([T.olive], [T.oliveFar], 0, x, z, 0.9 + rng() * 0.4, 0.3), S8 = 8.4 * dens;
  field(-846, 356, -770, 470, S8, ol); field(-690, 350, -612, 470, S8, ol); field(-660, 110, -612, 240, S8, ol); field(-330, -745, -210, -650, S8, ol); field(-700, -300, -612, -210, S8, ol); field(30, -742, 130, -690, S8, ol);
  for (let z = 500; z < 640; z += low ? 7 : 4.2) for (let x = -790 + (z - 500) * 0.4; x < -620; x += low ? 9 : 4.6) if (free(x, z, 0.8) && steep(x, z) < 0.3) { W._tierForce = 1; W.tpl(T.row, x, L.at(x, z) - 0.05, z, 0, 1.6, F, tone()); W._tierForce = 2; W.tpl(T.rowFar, x, L.at(x, z) - 0.05, z, 0, 0.6, F); W._tierForce = null; } taken.push([-790, 498, -618, 642]);
  // woods: thick where the noise says so, thin on the plain
  grid(-1230, -1030, 360, 830, 15 * dens, 2, (x, z) => { const n = fbm(x * 0.011 + 3, z * 0.011), s = steep(x, z); if (s > 0.6 || rng() > sm(0.42, 0.66, n) * 0.95 + 0.05) return; if (hsh(x | 0, z | 0) < 0.12) put([T.cypress], [T.cypressFar], 0, x, z, 0.8 + rng() * 0.5, 0.3); else if (hsh(z | 0, x | 0) < 0.3) put([T.olive], [T.oliveFar], 0, x, z, 1.1 + rng() * 0.8, 0.35); else { const i = (rng() * 3) | 0; put(T.pines, T.pinesFar, i, x, z, 0.75 + rng() * 0.6, 0.3); } });
  grid(-1160, -960, 360, 820, 13 * dens, 1, (x, z) => { const q = rng(), s = steep(x, z); if (s > 0.85) return; if (q < 0.42) W.tpl(T.mastic, x, L.at(x, z) - 0.15, z, q * 40, 0.8 + rng(), F, tone()); else if (q < 0.5) W.tpl(T.lavender, x, L.at(x, z) - 0.05, z, q, 1 + rng(), F); });
  if (!low) for (const w of L.ways) if (w.k !== 'path') for (let i = 1; i < w.pts.length - 1; i++) for (const k of [-1, 1]) for (let q = 0; q < 2; q++) { const p = w.pts[i], [sx, sz] = side(w.pts, i), o = (w.hw + w.sh + 0.9 + rng() * 5) * k, x = p[0] + sx * o + rng() * 2, z = p[1] + sz * o + rng() * 2; if (free(x, z, -0.7)) W.tpl(T.grass, x, L.at(x, z) - 0.03, z, rng() * TAU, 1 + rng(), F, tone()); }
  const { a } = S.zone('rocas', 700, 150); grid(-1150, -950, 340, 810, 42, 2, (x, z) => { const s = steep(x, z); if (s < 0.16 || rng() < 0.4) return; const r = 0.8 + rng() * 1.8; a.at(x, L.at(x, z) + r * 0.15, z, rng() * 6).col('#ffffff', ROCK).ball(0, 0, 0, r, 0.7, 6, 3); if (r > 1.2) W.collider(x - r * 0.7, z - r * 0.7, x + r * 0.7, z + r * 0.7, L.at(x, z) + r * 0.8, { walk: false }); });
}
// ---------------------------------------------------------------------------------------------
// Into the scene
// ---------------------------------------------------------------------------------------------
function attach(S) {
  const { W, L, low, zones } = S, none = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); none.needsUpdate = true;
  const U = { uIslaH: { value: none }, uBoards: { value: boards() }, uNight: W.U.uNight, uTime: W.U.uTime, uSkyHorizon: W.U.uSkyHorizon };
  const landM = material(W, U, 'campo', low, 'aS', '', LANDP(low), '', '0.0'), stoneM = material(W, U, 'campoP', low, 'aK', '', STONEP(low), LIGHTS, '0.0');
  const add = (g, m, name, r, cast) => { const q = new THREE.Mesh(g, m); q.name = name; q.matrixAutoUpdate = false; q.updateMatrix(); q.receiveShadow = true; q.castShadow = cast; W.group.add(q); if (r) W.lod.push({ mesh: q, c: g.boundingSphere.center.clone(), r: g.boundingSphere.radius, d: r }); W.staticCalls++; return q; };
  const V = L.V, C = 21, n = new THREE.Vector3(), tun = (x, z) => x >= TUNNEL.x0 && x < TUNNEL.x1 && z >= TUNNEL.z - 34 && z < TUNNEL.z + 34;
  for (let cj = 0; cj < NZ; cj += C) for (let ci = 0; ci < NX; ci += C) {
    const map = new Map(), idx = [], P = [], N = [], A = [], at = (v) => { let k = map.get(v); if (k !== undefined) return k; map.set(v, k = P.length / 3); const i = v % N1, j = (v / N1) | 0, x = X0 + i * GS, z = Z0 + j * GS, h = V[v], hx = (a, b) => { const X = cl(i + a, 0, NX), Z = cl(j + b, 0, NZ); return X0 + X * GS > CX && Z0 + Z * GS > CZ ? 0 : V[Z * N1 + X]; }; n.set((hx(-1, 0) - hx(1, 0)) / (2 * GS), 1, (hx(0, -1) - hx(0, 1)) / (2 * GS)).normalize(); P.push(x, h, z); N.push(n.x, n.y, n.z);
      const l = lakeD(x, z), f = fbm(x * 0.02 + 40, z * 0.02), fld = x > -850 && x < -610 && z > 345 && z < 645 ? 0.62 : 0; A.push(255 * (l < 1.35 ? sm(1.35, 1.1, l) : 0), 255 * cl(Math.max(L.earth[v] * 0.85, fld, sm(0.6, 0.75, f) * 0.5), 0, 1), 255 * cl(0.42 + h / 120 + (f - 0.5) * 0.5, 0, 1), 255 * sm(30, 70, h) * 0.4); return k; };
    for (let j = cj; j < Math.min(NZ, cj + C); j++) for (let i = ci; i < Math.min(NX, ci + C); i++) { const x = X0 + i * GS, z = Z0 + j * GS; if (x >= CX && z >= CZ) continue; const p = j * N1 + i, r = p + N1; idx.push(at(p), at(r), at(p + 1), at(p + 1), at(r), at(r + 1)); } if (!idx.length) continue; void tun;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('aS', new THREE.BufferAttribute(new Uint8Array(A), 4, true)); g.setIndex(idx); g.computeBoundingSphere(); g.computeBoundingBox(); add(g, landM, 'campo_tierra', 0, false);
  }
  for (const [id, q] of Object.entries(zones)) { if (q.a.i.length) add(q.a.build(), stoneM, 'campo_' + id, low ? q.far * 0.6 : q.far, !id.startsWith('via') || id === 'viaducto'); if (q.d.i.length) add(q.d.build(), stoneM, 'campo_' + id + '_d', low ? q.near * 0.85 : q.near, !id.startsWith('via')); }
  // the lake: a mirror of the sky with small waves
  { const g = new THREE.PlaneGeometry(LAKE.rx * 3, LAKE.rz * 3, 1, 1).rotateX(-HP); g.computeBoundingSphere(); g.computeBoundingBox(); const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, fog: false, uniforms: { uTime: U.uTime, uNight: U.uNight, uSkyHorizon: U.uSkyHorizon, uZen: W.U.uSkyZenith || { value: new THREE.Color('#3f86c4') }, uSun: { value: W.sunDir } },
    vertexShader: 'varying vec3 vP; void main() { vec4 p = modelMatrix * vec4(position, 1.0); vP = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }',
    fragmentShader: `uniform float uTime, uNight; uniform vec3 uSkyHorizon, uZen, uSun; varying vec3 vP; float h(vec2 p) { p = fract(p * vec2(0.1031, 0.1137)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 7.31 + p.y); } float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
      float w(vec2 p) { return n(p * 0.35 + uTime * vec2(0.22, 0.1)) * 0.6 + n(p * 1.3 - uTime * vec2(0.3, 0.42)) * 0.28 + n(p * 3.7 + uTime * 0.7) * 0.12; }
      void main() { vec3 V = normalize(cameraPosition - vP); float d = length(cameraPosition - vP), e = 0.12, k = 0.85 / (1.0 + d * 0.012), a = w(vP.xz); vec3 N = normalize(vec3((a - w(vP.xz + vec2(e, 0.0))) * k, e * 1.6, (a - w(vP.xz + vec2(0.0, e))) * k)); float f = 0.03 + 0.97 * pow(1.0 - max(dot(N, V), 0.0), 5.0); vec3 R = reflect(-V, N); vec3 sky = mix(uSkyHorizon, uZen, smoothstep(0.0, 0.7, abs(R.y))); vec3 deep = mix(vec3(0.035, 0.15, 0.17), vec3(0.006, 0.014, 0.022), uNight); vec3 c = mix(deep, sky, clamp(f * 1.25, 0.0, 1.0)); c += vec3(1.0, 0.85, 0.6) * pow(max(dot(R, normalize(uSun)), 0.0), 260.0) * 6.0 * (1.0 - uNight * 0.85); gl_FragColor = vec4(c, mix(0.86, 0.99, f)); }` }); const q = new THREE.Mesh(g, m); q.position.set(LAKE.x, SEA, LAKE.z); q.name = 'campo_agua'; q.updateMatrix(); q.matrixAutoUpdate = false; q.renderOrder = 1; W.group.add(q); W.lod.push({ mesh: q, c: new THREE.Vector3(LAKE.x, 0, LAKE.z), r: 260, d: 1600 }); }
  // blades
  { const G = new Geo(); G.col('#f3f4f2', PLAIN); for (let k = 0; k < 3; k++) { const t = k / 3 * TAU, c = Math.cos(t), s = Math.sin(t), P = (r, w, z) => [c * w - s * r, s * w + c * r, z]; const pt = [[1, 0.55, 0.25], [6, 1.15, 0.16], [27, 0.2, 0.05]]; for (let i = 0; i < 2; i++) { const [r0, w0, z0] = pt[i], [r1, w1, z1] = pt[i + 1]; G.quad(P(r0, w0, z0), P(r1, w1, z1), P(r1, -w1 * 0.4, z1), P(r0, -w0 * 0.5, z0)); G.quad(P(r0, -w0 * 0.5, -z0), P(r1, -w1 * 0.4, -z1), P(r1, w1, -z1), P(r0, w0, -z0)); } } G.ball(0, 0, 0, 1.1, 1, 8, 4); const geo = G.build(), qx = new THREE.Quaternion(), qz = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1), one = new THREE.Vector3(1, 1, 1);
    for (const [x, y, z, rot, i] of S.mill) { const m = new THREE.Mesh(geo, stoneM), p = new THREE.Vector3(x + Math.sin(rot) * 3.4, y, z + Math.cos(rot) * 3.4); m.name = 'campo_palas'; m.matrixAutoUpdate = m.matrixWorldAutoUpdate = false; const set = () => m.matrixWorld.copy(m.matrix.compose(p, qx.setFromAxisAngle(Y, rot).multiply(qz.setFromAxisAngle(Z, -(U.uTime.value * (0.95 + (i % 3) * 0.12) + i))), one)); set(); m.onBeforeRender = set; m.frustumCulled = true; W.group.add(m); W.lod.push({ mesh: m, c: p.clone(), r: 30, d: 2400 }); } }
}
