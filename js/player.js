// SOL ROJO — Puerto Palmera. Player: Gael Montero.
// Procedural low-poly character with a joint hierarchy, procedural animation
// (idle / walk / run / sprint / jump / swim / punch combo / aim / hit / death / seated),
// camera-relative movement, collisions, water, vehicle enter/exit, health & armor.
import * as THREE from 'three';
import { thinned } from './world.js';
import { clamp, lerp, damp, dampAngle, wrapAngle, smoothstep, canvasTexture, TAU } from './util.js';

const WALK = 2, RUN = 6, SPRINT = 8, AIM_RUN = 3.4, SWIM = 2.3;
const GRAVITY = 22, JUMP_V = 6.6;
const WATER_Y = -0.6;
const HIP_H = 0.97;          // hip joint height above the soles
const SEAT_BUTT = 0.88;      // butt height above the soles in the seated pose
const LONG_GUNS = { smg: 1, shotgun: 1, rifle: 1 };

const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _q1 = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _e1 = new THREE.Euler(0, 0, 0, 'YXZ');
const _v3 = new THREE.Vector3();
const _v4 = new THREE.Vector3();
const _v5 = new THREE.Vector3();
const _ikA = new THREE.Vector3();
const _ikB = new THREE.Vector3();
const _ikC = new THREE.Vector3();
const _ikD = new THREE.Vector3();
const _ikE = new THREE.Vector3();
const _ikT = new THREE.Vector3();
const _ikF = new THREE.Vector3();
const _ikG = new THREE.Vector3();
const _m1 = new THREE.Matrix4();

const easeOut = (t) => 1 - (1 - t) * (1 - t);
const easeInOut = (t) => t * t * (3 - 2 * t);

// ------------------------------------------------------------------ textures
// ---------------------------------------------------------------- arms and hands
// tube through points [[x, y, z, r], ...] with rounded ends; pushes triangles into out { p, n }
function limb(out, pts, seg = 7) {
  const P = [], v = (a) => new THREE.Vector3(a[0], a[1], a[2]);
  const first = pts[0], last = pts[pts.length - 1], n = pts.length;
  const d0 = v(pts[1]).sub(v(first)).normalize(), d1 = v(last).sub(v(pts[n - 2])).normalize();
  const at = (a, d, k, r) => [a[0] + d.x * k, a[1] + d.y * k, a[2] + d.z * k, r];
  P.push(at(first, d0, -first[3], 0.0005), at(first, d0, -first[3] * 0.7, first[3] * 0.71), ...pts, at(last, d1, last[3] * 0.7, last[3] * 0.71), at(last, d1, last[3], 0.0005));
  const rings = []; let up = Math.abs(d0.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
  for (let i = 0; i < P.length; i++) {
    const t = v(P[Math.min(P.length - 1, i + 1)]).sub(v(P[Math.max(0, i - 1)])).normalize();
    const sx = new THREE.Vector3().crossVectors(up, t).normalize(), sy = new THREE.Vector3().crossVectors(t, sx); up = sy.clone();
    const c = v(P[i]), r = P[i][3], ring = [];
    for (let k = 0; k <= seg; k++) { const a = k / seg * TAU, nn = sx.clone().multiplyScalar(Math.cos(a)).addScaledVector(sy, Math.sin(a)); ring.push([c.clone().addScaledVector(nn, r), i === 0 ? t.clone().negate() : i === P.length - 1 ? t.clone() : i === 1 ? nn.clone().addScaledVector(t, -0.8).normalize() : i === P.length - 2 ? nn.clone().addScaledVector(t, 0.8).normalize() : nn]); }
    rings.push(ring);
  }
  const put = ([q, m]) => { out.p.push(q.x, q.y, q.z); out.n.push(m.x, m.y, m.z); };
  for (let i = 0; i < rings.length - 1; i++) for (let k = 0; k < seg; k++) { const a = rings[i][k], b = rings[i][k + 1], c = rings[i + 1][k + 1], d = rings[i + 1][k]; put(a); put(b); put(c); put(a); put(c); put(d); }
}
function limbGeo(list, seg = 7) {
  const o = { p: [], n: [] }; for (const l of list) limb(o, l, l.seg || seg);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(o.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(o.n, 3));
  const n = o.p.length / 3; g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(n * 2), 2)); g.setIndex([...Array(n).keys()]); return g; // same layout as the built-in shapes, so they merge
}
const mirrorX = (list) => list.map((l) => l.map(([x, y, z, r]) => [-x, y, z, r]));
// Left hand closed round a bar. Origin = centre of the bar; +Y = along the bar on the thumb side, +X = outwards (the heel of
// the hand), +Z = away from the driver, where the fingers go over. The wrist joint is at GRIP_WRIST.
const GRIP_WRIST = [0.052, -0.05, -0.058];
function gripHand() {
  const W = GRIP_WRIST, L = [];
  for (let i = 0; i < 4; i++) { // index first (top)
    const y = 0.031 - i * 0.0205, r = [0.0098, 0.0102, 0.0097, 0.0086][i], k = [1, 1.04, 0.98, 0.86][i], dx = [0, 0.002, 0.001, -0.003][i];
    const kn = [0.034 + dx, y, 0.016 - i * 0.002];
    // back of the hand to the knuckle, then three finger bones around the bar
    L.push([[W[0] - 0.004, W[1] + 0.016 - i * 0.008, W[2] + 0.006, 0.0165], [lerp(W[0], kn[0], 0.55) + 0.006, lerp(W[1], y, 0.6), lerp(W[2], kn[2], 0.55), 0.0155], [kn[0], kn[1], kn[2], r * 1.24]]);
    L.push([[kn[0], y, kn[2], r * 1.18], [0.017 * k, y - 0.001, 0.0315 * k + 0.002, r * 1.04], [-0.007, y - 0.0015, 0.0275 * k, r], [-0.0215, y - 0.002, 0.0085, r * 0.92], [-0.019, y - 0.002, -0.004, r * 0.84]]);
  }
  // heel of the hand, then the thumb lying along the bar on the driver's side
  L.push([[W[0] - 0.002, W[1] + 0.006, W[2] + 0.004, 0.0215], [0.036, -0.026, -0.024, 0.0195], [0.03, 0.002, -0.014, 0.0165]]);
  L.push([[0.04, -0.03, -0.034, 0.0165], [0.025, -0.006, -0.0335, 0.014], [0.0045, 0.014, -0.0295, 0.0118], [-0.0145, 0.0265, -0.0205, 0.01]]);
  return L;
}
const GRIP_NAIL = [[[-0.0115, 0.0255, -0.0285, 0.0052], [-0.0165, 0.0295, -0.0255, 0.0046]]];
const GRIP_RING = [[[0.0265, -0.0105, 0.0245, 0.0122], [0.0225, -0.0105, 0.028, 0.0122]]];
// Relaxed fist hanging from the wrist (origin), fingers down -Y and curled to +Z; the weapon socket is in its middle
function fistHand(side) {
  const L = []; L.push([[0, 0, 0, 0.0265], [0, -0.03, 0.006, 0.027], [0, -0.055, 0.004, 0.026]]);
  for (let i = 0; i < 4; i++) { const z = 0.036 - i * 0.021, r = 0.0108 - i * 0.0004; L.push([[side * 0.016, -0.03, z * 0.8, 0.015], [side * 0.019, -0.079, z, r * 1.25], [side * 0.006, -0.104, z + 0.002, r], [-side * 0.016, -0.094, z + 0.003, r * 0.95], [-side * 0.019, -0.072, z + 0.002, r * 0.88]]); }
  L.push([[-side * 0.004, -0.022, 0.024, 0.0155], [-side * 0.014, -0.048, 0.042, 0.0125], [-side * 0.022, -0.074, 0.043, 0.0105]]);
  return L;
}
const _mB = new THREE.Matrix4(), _mW = new THREE.Matrix4(), _mI = new THREE.Matrix4();

// ================================================================ the hero's body
// Gael is one figure of smooth lofted surfaces skinned to the joint groups in J (any Object3D is a bone): cloth, skin and
// leather bend at the joints instead of being built from separate pieces. Bind pose: standing, arms hanging, soles at y = 0.
const BONES = ['hips', 'spine', 'chest', 'neck', 'head', 'lSh', 'lEl', 'lWr', 'rSh', 'rEl', 'rWr', 'lTh', 'lKn', 'lAn', 'rTh', 'rKn', 'rAn'];
const [B_HIPS, B_SPINE, B_CHEST, B_NECK, B_HEAD, B_SH, B_EL, B_WR, , , , B_TH, B_KN, B_AN] = BONES.map((_, i) => i);
const mirrorBone = (b) => (b >= 5 && b <= 7 || b >= 11 && b <= 13 ? b + 3 : b);
const gauss = (d, s) => Math.exp(-(d / s) * (d / s));
// rows [[y, a, b, ...], ...] sorted by the first column -> smooth interpolation of the other columns into `out`
function table(rows, y, out) {
  let i = 0; while (i < rows.length - 2 && y > rows[i + 1][0]) i++;
  const A = rows[i], B = rows[i + 1], P = rows[Math.max(0, i - 1)], N = rows[Math.min(rows.length - 1, i + 2)], h = B[0] - A[0] || 1, t = clamp((y - A[0]) / h, 0, 1), t2 = t * t, t3 = t2 * t;
  for (let k = 1; k < A.length; k++) {
    const m0 = i > 0 ? (B[k] - P[k]) / (B[0] - P[0]) * h : B[k] - A[k], m1 = i < rows.length - 2 ? (N[k] - A[k]) / (N[0] - A[0]) * h : B[k] - A[k];
    out[k - 1] = (2 * t3 - 3 * t2 + 1) * A[k] + (t3 - 2 * t2 + t) * m0 + (3 * t2 - 2 * t3) * B[k] + (t3 - t2) * m1;
  }
  return out;
}
const up = (rows) => rows.slice().sort((a, b) => a[0] - b[0]);
// radius of a super-ellipse with half axes a, b in the direction (sin, cos)
const superR = (s, c, a, b, n) => Math.pow(Math.pow(Math.abs(s / a), n) + Math.pow(Math.abs(c / b), n), -1 / n);
const _t = [0, 0, 0, 0, 0, 0, 0], _rgb = new THREE.Color();
const rgb = (hex) => { _rgb.set(hex); return [_rgb.r, _rgb.g, _rgb.b]; };

/** Collects grids of vertices with skin weights, colours and optional morph targets, and turns them into one geometry. */
class Skin {
  constructor(morphs = 0) { this.p = []; this.n = []; this.uv = []; this.c = []; this.si = []; this.sw = []; this.ix = []; this.m = Array.from({ length: morphs }, () => []); }
  get count() { return this.p.length / 3; }
  // f(i, j, V) fills V = { x, y, z, u, v, c: [r, g, b], w: [bone, weight, ...], m: [[dx, dy, dz], ...] } for row i, column j. closed: the last column meets the first
  grid(R, C, f, { closed = false, flip = false, mirror = false } = {}) {
    const base = this.count, P = [], V = { x: 0, y: 0, z: 0, u: 0, v: 0, c: null, w: null, m: null };
    for (let i = 0; i <= R; i++) for (let j = 0; j <= C; j++) {
      V.c = null; V.w = null; V.m = null; f(i, j, V); const s = mirror ? -1 : 1; P.push(V.x * s, V.y, V.z); this.uv.push(V.u, V.v); const c = V.c || WHITE; this.c.push(c[0], c[1], c[2]);
      const w = V.w || [0, 1]; let sum = 0; for (let k = 1; k < 8; k += 2) sum += w[k] || 0; for (let k = 0; k < 8; k += 2) { const b = w[k] || 0; this.si.push(w[k + 1] ? mirror ? mirrorBone(b) : b : 0); this.sw.push((w[k + 1] || 0) / sum); }
      for (let q = 0; q < this.m.length; q++) { const d = V.m?.[q]; this.m[q].push(d ? d[0] * s : 0, d ? d[1] : 0, d ? d[2] : 0); }
    }
    const N = new Float32Array(P.length), W = C + 1, turn = flip !== mirror;
    for (let i = 0; i < R; i++) for (let j = 0; j < C; j++) {
      const a = i * W + j, b = a + 1, c = a + W, d = c + 1;
      for (const T of turn ? [[a, b, c], [b, d, c]] : [[a, c, b], [b, c, d]]) {
        const [q, r, s] = T, ax = P[q * 3], ay = P[q * 3 + 1], az = P[q * 3 + 2], ux = P[r * 3] - ax, uy = P[r * 3 + 1] - ay, uz = P[r * 3 + 2] - az, vx = P[s * 3] - ax, vy = P[s * 3 + 1] - ay, vz = P[s * 3 + 2] - az;
        const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; if (nx * nx + ny * ny + nz * nz < 1e-18) continue;
        for (const k of T) { N[k * 3] += nx; N[k * 3 + 1] += ny; N[k * 3 + 2] += nz; } this.ix.push(q + base, r + base, s + base);
      }
    }
    const weld = (a, b) => { for (let k = 0; k < 3; k++) N[a * 3 + k] = N[b * 3 + k] = N[a * 3 + k] + N[b * 3 + k]; };
    if (closed) for (let i = 0; i <= R; i++) weld(i * W, i * W + C);
    for (const i of [0, R]) { let same = true; for (let j = 1; j <= C && same; j++) for (let k = 0; k < 3; k++) if (Math.abs(P[(i * W + j) * 3 + k] - P[i * W * 3 + k]) > 1e-6) same = false; if (same) { const s = [0, 0, 0]; for (let j = 0; j <= C; j++) for (let k = 0; k < 3; k++) s[k] += N[(i * W + j) * 3 + k]; for (let j = 0; j <= C; j++) for (let k = 0; k < 3; k++) N[(i * W + j) * 3 + k] = s[k]; } }
    for (let k = 0; k < N.length; k += 3) { const l = Math.hypot(N[k], N[k + 1], N[k + 2]) || 1; N[k] /= l; N[k + 1] /= l; N[k + 2] /= l; }
    for (const q of P) this.p.push(q); for (const q of N) this.n.push(q); return this;
  }
  // a tube of limb() rigid to one bone, in one colour
  tubes(list, seg, bone, col) {
    const g = limbGeo(list, seg), b = this.count, P = g.attributes.position.array, N = g.attributes.normal.array, c = rgb(col);
    for (let i = 0; i < P.length; i += 3) { this.p.push(P[i], P[i + 1], P[i + 2]); this.n.push(N[i], N[i + 1], N[i + 2]); this.uv.push(0.5, 0.5); this.c.push(c[0], c[1], c[2]); this.si.push(bone, 0, 0, 0); this.sw.push(1, 0, 0, 0); for (const m of this.m) m.push(0, 0, 0); this.ix.push(b + i / 3); }
    return this;
  }
  build() {
    const g = new THREE.BufferGeometry(), f = (a, n) => new THREE.Float32BufferAttribute(a, n);
    g.setAttribute('position', f(this.p, 3)); g.setAttribute('normal', f(this.n, 3)); g.setAttribute('uv', f(this.uv, 2)); g.setAttribute('color', f(this.c, 3));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.si, 4)); g.setAttribute('skinWeight', f(this.sw, 4)); g.setIndex(this.ix);
    if (this.m.length) { g.morphAttributes.position = this.m.map((a) => f(a, 3)); g.morphTargetsRelative = true; }
    return g;
  }
}
const WHITE = [1, 1, 1];
const mul = (c, k) => [c[0] * k, c[1] * k, c[2] * k], mixC = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
// weight pair across a joint: `lo` below y0 - r, `hi` above y0 + r
const joint = (y, y0, r, lo, hi) => { const k = smoothstep(y0 - r, y0 + r, y); return [lo, 1 - k, hi, k]; };
const trunkW = (y) => (y < 1.14 ? joint(y, 1.05, 0.06, B_HIPS, B_SPINE) : y < 1.42 ? joint(y, 1.255, 0.075, B_SPINE, B_CHEST) : joint(y, 1.545, 0.03, B_CHEST, B_NECK));

// ---------------------------------------------------------------- cloth
// half width, depth in front, depth behind
const JACKET = up([[0.952, 0.186, 0.13, 0.135], [1.0, 0.183, 0.131, 0.13], [1.05, 0.179, 0.13, 0.123], [1.12, 0.174, 0.127, 0.114], [1.2, 0.175, 0.13, 0.115], [1.3, 0.183, 0.139, 0.123], [1.38, 0.187, 0.142, 0.128], [1.435, 0.181, 0.133, 0.123], [1.475, 0.158, 0.114, 0.112], [1.502, 0.126, 0.092, 0.097], [1.525, 0.094, 0.073, 0.082], [1.542, 0.076, 0.061, 0.072]]);
const JACKET_Y0 = 0.952, JACKET_Y1 = 1.542;
const jacketGap = (y) => (y < 1.05 ? 0.064 - (y - 0.97) * 0.1 : y < 1.3 ? 0.056 : 0.056 + (y - 1.3) * 0.055);
// soft folds of heavy cotton: long pulls from the armpits, a slack waist
const jacketFold = (a, y) => smoothstep(0.9, 1.15, y) * (0.0042 * Math.sin(a * 5 + y * 26 + Math.sin(a * 2.3) * 2) * gauss(y - 1.09, 0.075) + 0.003 * Math.sin(a * 11 - y * 34) * gauss(y - 1.05, 0.06) + 0.003 * Math.sin(y * 62 - Math.abs(Math.sin(a)) * 9) * gauss(Math.abs(Math.sin(a)) - 0.92, 0.22) * gauss(y - 1.33, 0.09));
function jacketGeo(q) {
  const S = new Skin(), C = Math.round(50 * q), ys = [JACKET_Y0 + 0.012, JACKET_Y0, JACKET_Y0 + 0.004, 0.97, 0.982, 0.986, 1.005], R0 = Math.round(22 * q); for (let i = 1; i <= R0; i++) ys.push(lerp(1.005, JACKET_Y1, i / R0));
  S.grid(ys.length - 1, C + 2, (i, j, V) => {
    const y = ys[i], [a, zf, zb] = table(JACKET, y, _t), in0 = i === 0 ? 0.014 : 0, j1 = clamp(j - 1, 0, C), edge = j !== j1, open = jacketGap(y) / a, th = lerp(open, TAU - open, j1 / C) + (edge ? (j ? -0.16 : 0.16) : 0);
    const s = Math.sin(th), c = Math.cos(th), front = c > 0;
    let r = superR(s, c, a, front ? zf : zb, 2.35) + jacketFold(th, y) - in0 - (edge ? 0.013 : 0);
    if (y < 0.984) r += 0.0024; // hem band
    const near = Math.min(j1, C - j1) / C; if (near < 0.03) r += 0.0025; // stitched front edge
    const px = Math.abs(s * r); // chest pockets with a flap, a seam over the shoulder blades
    if (front) { const w = smoothstep(0.052, 0.058, px) * (1 - smoothstep(0.128, 0.136, px)); r += 0.0042 * w * smoothstep(1.262, 1.268, y) * (1 - smoothstep(1.375, 1.38, y)) + 0.004 * w * smoothstep(1.345 - (0.03 - Math.abs(px - 0.093)) * 0.4, 1.35, y) * (1 - smoothstep(1.382, 1.387, y)); }
    else r += 0.002 * smoothstep(1.4, 1.405, y);
    V.x = s * r; V.y = y - 0.006 * gauss(Math.abs(s) - 1, 0.5) * (y < 1 ? 1 : 0); V.z = c * r - 0.002; V.u = th / TAU; V.v = (y - JACKET_Y0) / (JACKET_Y1 - JACKET_Y0);
    V.c = mul(WHITE, (edge || i === 0 ? 0.62 : 1) * (1 - 0.3 * gauss(Math.abs(s) - 1, 0.12) * gauss(y - 1.38, 0.09)) * (1 - 0.16 * smoothstep(1.5, 1.54, y))); V.w = trunkW(y);
  }, { flip: true });
  return S;
}
// tee, belt, buckle, soles, laces, zip, watch, rag: everything small, in one mesh with painted vertices
const TEE = up([[1.03, 0.15, 0.1, 0.1], [1.05, 0.15, 0.102, 0.1], [1.12, 0.148, 0.105, 0.1], [1.2, 0.152, 0.111, 0.1], [1.3, 0.163, 0.122, 0.11], [1.38, 0.166, 0.125, 0.112], [1.435, 0.156, 0.114, 0.11], [1.475, 0.134, 0.095, 0.1], [1.505, 0.1, 0.077, 0.085], [1.53, 0.072, 0.063, 0.07]]);
// the collar is wide at the back and has two points in front
function collarGeo(S, q) {
  const C = Math.round(34 * q);
  S.grid(6, C, (i, j, V) => {
    const k = j / C, th = lerp(0.62, TAU - 0.62, k), s = Math.sin(th), c = Math.cos(th), f = Math.max(0, c), tip = gauss(Math.min(k, 1 - k), 0.07), F = [[0, 1.522, 1], [0.004, 1.55, 1], [0.006, 1.574, 1], [0.011, 1.58, 0], [0.018, 1.573, 0], [0.028, 1.553, 0], [0.036, 1.532, 0]][i];
    const a = 0.071 + F[0] + tip * F[0] * 0.5, b = (c > 0 ? 0.071 : 0.068) + F[0] + tip * F[0] * 0.9; V.x = s * a; V.z = c * b - 0.008 + f * 0.012; V.y = F[1] - f * 0.03 - (F[2] ? 0 : tip * F[0] * 0.75) + 0.006 * Math.max(0, -c);
    V.u = 0.1 + k * 0.8; V.v = 0.4 + i * 0.03; V.c = mul(WHITE, F[2] ? 0.62 : 0.97); V.w = [B_CHEST, 0.85, B_NECK, 0.15];
  });
}
function sleeveGeo(q) {
  const S = new Skin(), C = Math.round(16 * q) + 2;
  // centre x, y · direction angle (0 = outwards, 1 = down) · radius across · radius front to back
  const P = [[0.08, 1.454, 0.12, 0.051, 0.0576], [0.118, 1.447, 0.16, 0.055, 0.0666], [0.15, 1.437, 0.3, 0.0575, 0.0711], [0.176, 1.417, 0.5, 0.0545, 0.0693], [0.192, 1.396, 0.74, 0.054, 0.0683], [0.201, 1.383, 0.95, 0.0525, 0.0658], [0.205, 1.35, 1, 0.0505, 0.0628], [0.205, 1.315, 1, 0.049, 0.0603], [0.205, 1.28, 1, 0.0475, 0.0578], [0.205, 1.245, 1, 0.0465, 0.0558], [0.205, 1.215, 1, 0.046, 0.0548], [0.205, 1.19, 1, 0.0455, 0.0548], [0.205, 1.167, 1, 0.045, 0.0548], [0.205, 1.145, 1, 0.0445, 0.0538], [0.205, 1.128, 1, 0.045, 0.0528], [0.205, 1.126, 1, 0.0495, 0.0573], [0.205, 1.112, 1, 0.051, 0.0588], [0.205, 1.098, 1, 0.0495, 0.0573], [0.205, 1.094, 1, 0.0455, 0.0538], [0.205, 1.108, 1, 0.0395, 0.0468]];
  const n = P.length - 1;
  for (const mirror of [false, true]) S.grid(n, C, (i, j, V) => {
    const [cx, cy, d, rx, rz] = P[i], a = j / C * TAU, da = d * Math.PI / 2, nx = Math.sin(da), ny = Math.cos(da), ca = Math.cos(a), sa = Math.sin(a);
    // folds gather in the crook of the elbow and under the shoulder
    const f = i > 5 && i < 14 ? 0.0032 * Math.sin(i * 2.2 + ca * 2.5) * (0.35 + 0.65 * Math.max(0, sa)) + 0.002 * Math.sin(a * 3 + i) : i < 6 ? 0.0022 * Math.sin(a * 4 + i * 1.3) * i / 5 : 0;
    V.x = cx + nx * ca * (rx + f); V.y = cy + ny * ca * (rx + f); V.z = -0.005 + sa * (rz + f); V.u = j / C; V.v = 1 - i / n * 0.95;
    V.c = mul(WHITE, i === n ? 0.45 : 0.94 * (1 - 0.24 * Math.max(0, -ca) * (i > 3 && i < 9 ? 1 : 0.3)) * (i === 14 ? 0.8 : 1)); const y = V.y;
    V.w = i < 6 ? (() => { const k = [0, 0.12, 0.42, 0.75, 0.94, 1][i]; return [B_CHEST, 1 - k, B_SH, k]; })() : joint(y, 1.175, 0.045, B_EL, B_SH);
  }, { closed: true, flip: true, mirror });
  collarGeo(S, q); return S;
}
const PELVIS = up([[1.058, 0.157, 0.108, 0.101], [1.03, 0.16, 0.11, 0.105], [1.0, 0.165, 0.112, 0.113], [0.97, 0.17, 0.105, 0.12], [0.93, 0.164, 0.09, 0.112], [0.9, 0.15, 0.072, 0.098], [0.878, 0.13, 0.066, 0.08], [0.862, 0.08, 0.036, 0.045], [0.856, 0.03, 0.012, 0.015]]);
// centre x, z · half width · depth in front, behind
const LEG = up([[0.965, 0.082, -0.002, 0.083, 0.102, 0.114], [0.9, 0.088, 0, 0.088, 0.1, 0.111], [0.82, 0.093, 0.002, 0.086, 0.094, 0.1], [0.7, 0.096, 0.003, 0.077, 0.084, 0.087], [0.58, 0.096, 0.004, 0.071, 0.077, 0.077], [0.49, 0.095, 0.005, 0.068, 0.076, 0.071], [0.4, 0.095, 0, 0.068, 0.071, 0.079], [0.3, 0.095, -0.003, 0.067, 0.069, 0.08], [0.2, 0.095, -0.001, 0.068, 0.071, 0.077], [0.15, 0.095, 0.002, 0.071, 0.077, 0.079], [0.112, 0.095, 0.004, 0.074, 0.083, 0.081]]);
function trousersGeo(q) {
  const S = new Skin(), C = Math.round(30 * q), yv = (y) => (y - 0.11) / 0.95;
  const hipsW = (x, y) => { const k = smoothstep(0.965, 0.87, y) * smoothstep(0.015, 0.09, Math.abs(x)) * 0.62; return [B_HIPS, 1 - k, x > 0 ? B_TH : B_TH + 3, k]; };
  S.grid(Math.round(12 * q), C, (i, j, V) => {
    const y = lerp(1.058, 0.856, i / Math.round(12 * q)), [a, zf, zb] = table(PELVIS, y, _t), th = j / C * TAU, s = Math.sin(th), c = Math.cos(th);
    let r = superR(s, c, a, c > 0 ? zf : zb, 2.3); if (c < 0) r -= 0.007 * gauss(s, 0.16) * smoothstep(1.0, 0.92, y); // seat seam
    V.x = s * r; V.y = y; V.z = c * r; V.u = th / TAU; V.v = yv(y); V.c = mul(WHITE, 1 - 0.35 * smoothstep(0.9, 0.86, y)); V.w = hipsW(V.x, y);
  }, { closed: true });
  // both upper legs first, then both lower legs: _legs() leaves the lower ones out of the draw in closed cars
  const D = Math.round(22 * q), part = (ys, mirror) => S.grid(ys.length - 1, D, (i, j, V) => {
    const [y, inn] = ys[i], T = table(LEG, y, _t), th = j / D * TAU, s = Math.sin(th), c = Math.cos(th); let r = superR(s, c, T[2], c > 0 ? T[3] : T[4], 2.15);
    r += 0.0036 * Math.sin(y * 92 + s * 2.2 + Math.sin(th * 2) * 1.3) * gauss(y - 0.175, 0.05) + 0.0032 * Math.sin(y * 74 + s * 3) * gauss(y - 0.47, 0.05) * (c < 0 ? 1 : 0.35) + 0.0022 * Math.sin(th * 5 + y * 19) * gauss(y - 0.8, 0.12);
    const side = smoothstep(0.62, 0.7, s) * smoothstep(0.6, 0.605, y) * (1 - smoothstep(0.765, 0.77, y)); r += side * (0.0085 + 0.003 * smoothstep(0.725, 0.73, y)); // cargo pocket and its flap
    if (c > 0.35 && y > 0.4 && y < 0.6) r += 0.0016 * smoothstep(0.35, 0.42, c); r += y < 0.13 ? 0.0015 : 0;
    r -= inn; V.x = T[0] + s * r; V.y = y; V.z = T[1] + c * r; V.u = th / TAU; V.v = yv(y);
    V.c = mul(WHITE, (inn ? 0.4 : 1) * (1 - 0.3 * Math.max(0, -s) * smoothstep(0.7, 0.88, y))); V.w = y > 0.7 ? joint(y, 0.925, 0.055, B_TH, B_HIPS) : joint(y, 0.49, 0.06, B_KN, B_TH);
  }, { closed: true, mirror });
  const A = [], B = [], KN = 0.42; for (let i = 0, n = Math.round(17 * q); i <= n; i++) A.push([lerp(0.965, KN, i / n), 0]); for (let i = 0, n = Math.round(15 * q); i <= n; i++) B.push([lerp(KN, 0.112, i / n), 0]); B.push([0.112, 0.006], [0.13, 0.016]);
  part(A, false); part(A, true); const upper = S.ix.length; part(B, false); part(B, true); S.upper = upper; return S;
}
// ---------------------------------------------------------------- boots
// along the foot: half width, height of the leather over the ground
const BOOT = up([[-0.088, 0.006, 0.034], [-0.085, 0.017, 0.072], [-0.077, 0.029, 0.1], [-0.056, 0.037, 0.12], [-0.02, 0.0405, 0.13], [0.02, 0.0415, 0.12], [0.055, 0.0435, 0.1], [0.095, 0.0475, 0.082], [0.135, 0.0485, 0.0715], [0.165, 0.0425, 0.064], [0.186, 0.03, 0.053], [0.193, 0.016, 0.043], [0.1965, 0.004, 0.031]]);
const bootTop = (z) => table(BOOT, z, _t)[1];
function bootGeo(q) {
  const S = new Skin(), L = Math.round(26 * q), C = Math.round(16 * q), toe = (V) => { V.x += 0.095 + V.z * 0.07; };
  for (const mirror of [false, true]) {
    S.grid(L, C, (i, j, V) => {
      const k = i / L, z = lerp(-0.088, 0.1965, k < 0.5 ? 2 * k * k * 0.9 + 0.1 * k : 1 - (2 * (1 - k) * (1 - k) * 0.9 + 0.1 * (1 - k))), [w, h] = table(BOOT, z, _t), a = j / C * Math.PI, ca = Math.cos(a), sa = Math.sin(a), cap = smoothstep(0.128, 0.132, z);
      const cr = 0.0022 * Math.sin(z * 190) * gauss(z - 0.105, 0.022) * sa; // creases where the toes bend
      V.x = Math.sign(ca) * Math.pow(Math.abs(ca), 0.72) * (w + cap * 0.0018); V.y = 0.026 + (h - 0.026 + cap * 0.0018 + cr) * Math.pow(sa, 0.78); V.z = z; toe(V); V.u = k; V.v = sa; V.w = [B_AN, 1];
      V.c = mul(WHITE, (cap ? 0.72 : 1) * lerp(0.66, 1, smoothstep(0, 0.35, sa)) * (z < -0.05 ? 0.82 : 1));
    }, { mirror, flip: true });
    S.grid(Math.round(7 * q), C + 4, (i, j, V) => {
      const n = Math.round(7 * q), y = lerp(0.075, 0.205, i / n), th = j / (C + 4) * TAU, s = Math.sin(th), c = Math.cos(th), r = superR(s, c, lerp(0.039, 0.046, i / n), c > 0 ? lerp(0.066, 0.052, i / n) : lerp(0.058, 0.054, i / n), 2.1) + (i === n ? 0.004 : 0) + (i === n - 1 ? 0.003 : 0);
      V.x = s * r; V.y = y; V.z = -0.018 + c * r; toe(V); V.x -= V.z * 0.04; V.u = th / TAU; V.v = 0.3 + i / n * 0.6; V.w = joint(y, 0.105, 0.035, B_AN, B_KN); V.c = mul(WHITE, i >= n - 1 ? 0.6 : 0.92);
    }, { closed: true, mirror, flip: true });
  }
  return S;
}
function trimGeo(q) {
  const S = new Skin(), tee = rgb('#efece4'), belt = rgb('#3a2417'), C = Math.round(26 * q);
  S.grid(Math.round(18 * q), C, (i, j, V) => {
    const n = Math.round(18 * q), k = j / C * 2 - 1, th = k * 1.45, top = 1.488 + 0.042 * k * k, y = lerp(1.035, top, i / n), [a, zf] = table(TEE, y, _t), rib = i >= n - 1 ? 0.0035 : 0, r = superR(Math.sin(th), Math.cos(th), a, zf, 2.3) + rib + 0.0022 * Math.sin(th * 14 + y * 17) * gauss(y - 1.09, 0.07) + 0.0016 * Math.sin(y * 40 + th * 5) * gauss(y - 1.24, 0.08);
    V.x = Math.sin(th) * r; V.y = y; V.z = Math.cos(th) * r - 0.002; V.w = trunkW(y); V.c = mul(tee, (rib ? 0.86 : 1) * lerp(1, 0.55, smoothstep(0.5, 0.95, Math.abs(k) * 1.45 - 0.05 > 0.42 ? Math.abs(k) * 1.6 : 0)));
  }, { flip: true });
  S.grid(4, Math.round(12 * q), (i, j, V) => {
    const th = (j / Math.round(12 * q) * 2 - 1) * 0.62, s = Math.sin(th), c = Math.cos(th), y = [1.03, 1.03, 1.049, 1.068, 1.068][i], d = [0, 0.006, 0.0068, 0.006, 0][i], r = superR(s, c, 0.16 + d, (c > 0 ? 0.111 : 0.106) + d, 2.3); V.x = s * r; V.y = y; V.z = c * r; V.c = mul(belt, i === 2 ? 1.15 : 0.8); V.w = [B_HIPS, 1];
  }, { flip: true });
  const steel = '#b9b3a4', z0 = 0.1165; S.tubes([[[-0.022, 1.032, z0, 0.0034], [-0.022, 1.066, z0, 0.0034]], [[0.022, 1.032, z0, 0.0034], [0.022, 1.066, z0, 0.0034]], [[-0.022, 1.032, z0, 0.0034], [0.022, 1.032, z0, 0.0034]], [[-0.022, 1.066, z0, 0.0034], [0.022, 1.066, z0, 0.0034]], [[-0.02, 1.049, z0 + 0.002, 0.0028], [0.018, 1.049, z0 + 0.003, 0.0028]]], 6, B_HIPS, steel);
  // fly, two steel buttons on the jacket's edge, a carpenter's pencil in the pocket
  for (const [y, bone] of [[1.12, B_SPINE], [1.22, B_SPINE], [1.33, B_CHEST], [1.43, B_CHEST]]) { const [a, zf] = table(JACKET, y, _t), th = (jacketGap(y) + 0.011) / a, r = superR(Math.sin(th), Math.cos(th), a, zf, 2.35); S.tubes([[[Math.sin(th) * r, y, Math.cos(th) * r - 0.001, 0.0056], [Math.sin(th) * (r + 0.004), y, Math.cos(th) * (r + 0.004) - 0.001, 0.0052]]], 8, bone, steel); }
  S.tubes([[[-0.112, 1.36, 0.128, 0.0036], [-0.113, 1.415, 0.124, 0.0036]]], 5, B_CHEST, '#c8392b'); S.tubes([[[-0.099, 1.36, 0.132, 0.0042], [-0.1, 1.405, 0.129, 0.0042]]], 6, B_CHEST, '#2b2f36');
  // a red rag hangs out of the back pocket
  const rag = rgb('#b23a2c');
  S.grid(7, 6, (i, j, V) => { const k = i / 7, m = j / 6 * 2 - 1, y = 0.995 - k * 0.19; V.x = -0.092 + m * lerp(0.018, 0.041, k) + 0.006 * Math.sin(k * 5); V.y = y - 0.02 * Math.abs(m) * k; V.z = -0.121 - 0.007 * Math.sin(k * 3) - 0.007 * Math.cos(m * 6 + k * 2) * (0.4 + k) + 0.05 * smoothstep(0.55, 1, k) * 0.45; V.c = mul(rag, 0.72 + 0.34 * Math.cos(m * 6 + k * 2)); V.w = [B_HIPS, 1 - k * 0.6, B_TH + 3, k * 0.6]; }, { flip: true });
  S.grid(7, 6, (i, j, V) => { const k = i / 7, m = j / 6 * 2 - 1, y = 0.995 - k * 0.19; V.x = -0.092 + m * lerp(0.018, 0.041, k) + 0.006 * Math.sin(k * 5); V.y = y - 0.02 * Math.abs(m) * k; V.z = -0.1195 - 0.007 * Math.sin(k * 3) - 0.007 * Math.cos(m * 6 + k * 2) * (0.4 + k) + 0.05 * smoothstep(0.55, 1, k) * 0.45; V.c = mul(rag, 0.5); V.w = [B_HIPS, 1 - k * 0.6, B_TH + 3, k * 0.6]; });
  // watch: a steel case on a leather strap, on the scarred arm
  S.grid(3, 18, (i, j, V) => { const th = j / 18 * TAU; V.x = 0.205 + Math.sin(th) * ([0.026, 0.0285, 0.0285, 0.026][i]); V.z = -0.004 + Math.cos(th) * ([0.032, 0.0345, 0.0345, 0.032][i]); V.y = [0.931, 0.932, 0.949, 0.95][i]; V.c = belt; V.w = [B_EL, 0.8, B_WR, 0.2]; }, { closed: true, flip: true });
  S.tubes([[[0.2325, 0.9405, -0.004, 0.0165], [0.2375, 0.9405, -0.004, 0.016]]], 14, B_EL, '#c3c7cc'); S.tubes([[[0.239, 0.9405, -0.004, 0.0132], [0.2415, 0.9405, -0.004, 0.0128]]], 12, B_EL, '#1d2a33'); S.tubes([[[0.2553, 0.9405, -0.004, 0.0009], [0.2553, 0.9475, -0.001, 0.0009]]], 4, B_EL, '#f4efe4');
  S.upper = S.ix.length;
  // soles with a heel, a cream welt, laces
  const rub = rgb('#26221f'), welt = rgb('#c9a978'), D = Math.round(26 * q);
  for (const mirror of [false, true]) S.grid(6, D, (i, j, V) => {
    const th = j / D * TAU, ca = Math.cos(th), sa = Math.sin(th), z = 0.055 + ca * 0.1455, w = table(BOOT, clamp(z, -0.082, 0.193), _t)[0] + 0.0065, wx = Math.max(0.004, w) * (Math.abs(sa) < 0.35 ? Math.abs(sa) / 0.35 : 1), arch = smoothstep(-0.03, -0.022, z) * (1 - smoothstep(0.035, 0.05, z)), y = [0, 0, 0.004, 0.022, 0.0225, 0.032, 0.033][i], k = [0, 0.93, 1, 1, 1.01, 1.01, 0.8][i];
    V.x = Math.sign(sa) * wx * k; V.z = 0.055 + (z - 0.055) * (i ? 0.985 + 0.015 * k : 0); V.y = i < 3 ? y + arch * 0.013 + 0.012 * smoothstep(0.13, 0.2, z) : y; V.x += 0.095 + V.z * 0.07; V.w = [B_AN, 1]; V.c = i >= 4 ? welt : mul(rub, i < 3 ? 0.8 : j % 2 ? 1.25 : 0.95);
  }, { closed: true, mirror, flip: true });
  for (const sd of [1, -1]) for (let i = 0; i < 5; i++) { const z = 0.026 + i * 0.0165, y = bootTop(z) + 0.0015, x0 = sd * (0.095 + z * 0.07), hw = 0.021 - i * 0.0012; S.tubes([[[x0 - hw, y - 0.0065, z, 0.0023], [x0 - hw * 0.4, y + 0.0008, z + 0.002, 0.0025], [x0 + hw * 0.4, y + 0.0008, z + 0.004, 0.0025], [x0 + hw, y - 0.0065, z + 0.006, 0.0023]]], 5, sd > 0 ? B_AN : B_AN + 3, '#e2b44a'); }
  return S;
}
// ---------------------------------------------------------------- skin: forearms (the burn is on the left one) and neck
const SKIN = '#bd8763';
// the burn: a long tongue from the elbow to the wrist on the outer side, ragged at the edges
const burn = (a, y) => { const n = Math.sin(a * 7 + y * 90) * 0.12 + Math.sin(a * 13 - y * 150) * 0.08 + Math.sin(y * 260 + a * 3) * 0.06; return smoothstep(0.42, 0.62, 1 - Math.abs(wrapAngle(a - 0.75 + (y - 1.04) * 4)) / 1.75 + n) * smoothstep(0.945, 0.965, y) * (1 - smoothstep(1.1, 1.13, y)); };
const ARM = up([[0.898, 0.0205, 0.0285], [0.915, 0.0212, 0.0292], [0.94, 0.0238, 0.0318], [0.985, 0.031, 0.036], [1.04, 0.0385, 0.0415], [1.09, 0.043, 0.0455], [1.135, 0.041, 0.0445], [1.175, 0.038, 0.042], [1.205, 0.036, 0.04]]);
function forearmGeo(q) {
  const S = new Skin(), base = rgb(SKIN), R = Math.round(22 * q), C = Math.round(20 * q);
  for (const mirror of [false, true]) S.grid(R, C, (i, j, V) => {
    const y = lerp(1.205, 0.898, i / R), th = j / C * TAU, s = Math.sin(th), c = Math.cos(th), [a, b] = table(ARM, y, _t), bn = mirror ? 0 : burn(Math.atan2(s, c), y), sc = Math.sin(th * 9 + y * 210) * Math.sin(y * 330 - th * 5);
    const r = superR(s, c, a, b, 2) + bn * (0.0009 + 0.0011 * sc) + 0.002 * gauss(Math.abs(wrapAngle(th - 0.5)), 0.6) * gauss(y - 1.09, 0.05); V.x = 0.205 + s * r; V.y = y; V.z = -0.005 + c * r + 0.003 * gauss(y - 1.08, 0.06);
    const col = mixC(base, [0.62, 0.27, 0.2], bn * (0.62 + 0.3 * sc)); V.c = mul(mixC(col, [0.86, 0.55, 0.45], bn * Math.max(0, sc) * 0.8), (0.93 + 0.07 * Math.sin(th * 3 + y * 40)) * (0.86 + 0.14 * smoothstep(1.11, 1.08, y))); V.u = 0.5; V.v = 0.5;
    V.w = y > 1.0 ? joint(y, 1.175, 0.035, B_EL, B_SH) : joint(y, 0.912, 0.022, B_WR, B_EL);
  }, { closed: true, mirror });
  return S;
}
const NECK = up([[1.455, 0.088, 0.062, 0.07], [1.49, 0.074, 0.058, 0.066], [1.525, 0.0605, 0.0545, 0.061], [1.56, 0.0545, 0.0545, 0.057], [1.6, 0.0535, 0.0545, 0.0565], [1.64, 0.0565, 0.051, 0.061], [1.68, 0.055, 0.04, 0.062]]);
function neckGeo(q) {
  const S = new Skin(), base = rgb(SKIN), C = Math.round(26 * q), R = Math.round(14 * q);
  S.grid(R, C, (i, j, V) => {
    const y = lerp(1.455, 1.68, i / R), th = j / C * TAU, s = Math.sin(th), c = Math.cos(th), [a, zf, zb] = table(NECK, y, _t), t = clamp((y - 1.5) / 0.13, 0, 1);
    const r = superR(s, c, a, c > 0 ? zf : zb, 2.05) + 0.004 * gauss(Math.abs(th > Math.PI ? TAU - th : th) - lerp(0.35, 1.5, t), 0.24) + 0.0042 * gauss(s, 0.16) * (c > 0 ? 1 : 0) * gauss(y - 1.575, 0.013); // the two long muscles, the Adam's apple
    V.x = s * r; V.y = y; V.z = c * r + lerp(-0.002, 0.004, t); V.c = mul(base, lerp(0.72, 0.95, smoothstep(1.5, 1.56, y)) * (1 - 0.32 * smoothstep(1.605, 1.65, y) * Math.max(0, c))); V.u = 0.5; V.v = 0.5;
    V.w = y < 1.57 ? joint(y, 1.525, 0.035, B_CHEST, B_NECK) : joint(y, 1.625, 0.03, B_NECK, B_HEAD);
  }, { closed: true, flip: true });
  return S;
}
// ---------------------------------------------------------------- hands
// Open hand at rest, hanging from the wrist: fingers down, half curled forwards into the palm, the thumb in front. side: +1 left
function openHand(side) {
  const L = [], f = (x, y, z, r) => [side * x, y, z, r];
  L.push([f(0, 0.004, -0.004, 0.0225), f(0.001, -0.022, -0.012, 0.019), f(0.002, -0.05, -0.021, 0.0165), f(0.001, -0.074, -0.026, 0.0125)], [f(0, 0.002, 0.004, 0.022), f(0.002, -0.024, 0.006, 0.0195), f(0.003, -0.055, 0.004, 0.0172), f(0.002, -0.079, 0.002, 0.0135)], [f(0, 0, 0.006, 0.021), f(0.001, -0.024, 0.015, 0.0185), f(0.003, -0.052, 0.024, 0.016), f(0.002, -0.077, 0.027, 0.0125)]);
  for (let i = 0; i < 4; i++) { // index in front
    const z = 0.0275 - i * 0.0182, r = [0.0098, 0.01, 0.0096, 0.0084][i], l = [0.97, 1.06, 1, 0.8][i], c = [0.75, 0.9, 1.05, 1.2][i], y0 = [-0.077, -0.081, -0.078, -0.072][i], fan = (1.5 - i) * 0.0022;
    let x = 0.003, y = y0, a = 0.12 * c; const P = [f(x, y + 0.012, z, r * 1.2)]; for (const [len, turn] of [[0.034, 0.2], [0.026, 0.42], [0.02, 0.36]]) { a += turn * c; x -= Math.sin(a) * len * l; y -= Math.cos(a) * len * l; P.push(f(x, y, z + fan * P.length, r * (1.05 - P.length * 0.075))); } L.push(P);
  }
  L.push([f(-0.004, -0.014, 0.018, 0.0165), f(-0.012, -0.036, 0.034, 0.014), f(-0.018, -0.062, 0.043, 0.0108), f(-0.02, -0.084, 0.045, 0.0088)]);
  return L;
}

// ---------------------------------------------------------------- head
// Horizontal sections from under the jaw to the crown: half width, depth in front, depth behind (origin: the head joint)
const HEAD = up([[-0.032, 0.03, 0.05, -0.02], [-0.022, 0.043, 0.074, 0.036], [-0.012, 0.0505, 0.0875, 0.052], [0, 0.0555, 0.0925, 0.064], [0.018, 0.0625, 0.0925, 0.075], [0.035, 0.0675, 0.0935, 0.084], [0.055, 0.0715, 0.0945, 0.092], [0.075, 0.0745, 0.0945, 0.098], [0.095, 0.0768, 0.0925, 0.103], [0.115, 0.0778, 0.0905, 0.1055], [0.135, 0.0785, 0.0945, 0.1055], [0.155, 0.0782, 0.092, 0.103], [0.175, 0.0735, 0.0815, 0.096], [0.195, 0.0605, 0.061, 0.079], [0.208, 0.041, 0.0375, 0.054], [0.2155, 0.012, 0.01, 0.016]]);
const NOSE = up([[0.055, 0, 0.012], [0.0615, 0.002, 0.012], [0.0655, 0.0135, 0.0122], [0.0705, 0.0245, 0.0118], [0.075, 0.027, 0.0105], [0.081, 0.0245, 0.0088], [0.092, 0.0185, 0.0072], [0.105, 0.0125, 0.0068], [0.116, 0.007, 0.0075], [0.126, 0.002, 0.009], [0.134, 0, 0.01]]);
const LIP_Y = 0.0405, EYE = [0.0322, 0.1145, 0.0683], EYE_R = 0.0127;
const _hs = [0, 0, 0], _ns = [0, 0];
// where the beard grows: chin and jaw up to the sideburns, moustache, a bare lower lip
function beardMask(ax, y, th) {
  const cheek = lerp(0.05, 0.079, smoothstep(0.03, 0.07, ax)) + 0.03 * smoothstep(1.05, 1.32, th), low = (1 - smoothstep(cheek - 0.007, cheek + 0.005, y)) * (1 - smoothstep(1.55, 1.75, th));
  const mo = (1 - smoothstep(0.026, 0.034, ax)) * smoothstep(0.0475, 0.0505, y) * (1 - smoothstep(0.0585, 0.0625, y)), mouth = (1 - smoothstep(0.022, 0.028, ax)) * smoothstep(0.0265, 0.0305, y) * (1 - smoothstep(0.052, 0.054, y));
  return Math.max(low * (1 - mouth) * (1 - (1 - smoothstep(0.012, 0.024, ax)) * smoothstep(0.052, 0.06, y)), mo * (1 - 0.45 * gauss(ax, 0.0035)));
}
// surface of the face at angle th (0 = front) and height y -> _hs = [x, z, beard]
function facePoint(th, y) {
  const T = table(HEAD, y, _t), W = T[0], F = T[1], Bk = T[2], s = Math.sin(th), c = Math.cos(th), at = Math.abs(th), r = superR(s, c, W, c > 0 ? F : Math.max(0.01, Bk), c > 0 ? lerp(2.05, 2.45, smoothstep(0.03, 0.11, y)) : 2.15);
  let x = s * r, z = c * r; const ax = Math.abs(x), f = smoothstep(-0.05, 0.45, c); let d = 0;
  if (f > 0) {
    table(NOSE, y, _ns); const nose = y > 0.055 && y < 0.134 ? _ns[0] * Math.exp(-Math.pow(ax / _ns[1], 2.4)) : 0;
    d = nose + 0.0078 * gauss(ax - 0.0125, 0.0052) * gauss(y - 0.0695, 0.0052) - 0.004 * gauss(ax - 0.0065, 0.0035) * gauss(y - 0.0635, 0.0022);
    d += -0.0118 * gauss(ax - 0.0322, 0.0165) * gauss(y - 0.1145, 0.0118) + 0.0052 * gauss(ax - 0.029, 0.021) * gauss(y - 0.1335, 0.0065) - 0.0035 * gauss(ax, 0.008) * gauss(y - 0.1225, 0.008);
    d += 0.0042 * gauss(ax - 0.05, 0.017) * gauss(y - 0.088, 0.012) - 0.0036 * gauss(ax - 0.047, 0.015) * gauss(y - 0.052, 0.018) - 0.0022 * gauss(ax - 0.027 - (0.07 - y) * 0.25, 0.005) * smoothstep(0.042, 0.05, y) * (1 - smoothstep(0.066, 0.074, y));
    const m = 1 - smoothstep(0.013, 0.026, ax); d += 0.0035 * gauss(ax, 0.034) * gauss(y - 0.045, 0.022) + m * (0.0052 * gauss(y - 0.0462, 0.0046) * (1 - 0.25 * gauss(ax, 0.003)) + 0.0062 * gauss(y - 0.0345, 0.005) - 0.0032 * gauss(y - LIP_Y, 0.0022)) - 0.0034 * gauss(ax, 0.018) * gauss(y - 0.0245, 0.005) + 0.0072 * gauss(ax, 0.021) * gauss(y - 0.005, 0.0125);
    d *= f;
  }
  const b = beardMask(ax, y, at); d += b * (0.0026 + 0.0011 * Math.sin(th * 61 + y * 700) * Math.sin(y * 420 - th * 37));
  _hs[0] = x + s * d * 0.35; _hs[1] = z + d * (c > 0 ? 1 : c); _hs[2] = b; return _hs;
}
const faceWarp = (s) => Math.PI * (0.36 * s + 0.64 * s * s * s);
const FACE_Y = [-0.032, -0.026, -0.019, -0.012, -0.004, 0.004, 0.011, 0.018, 0.0235, 0.028, 0.0315, 0.035, 0.038, LIP_Y, LIP_Y, LIP_Y, 0.043, 0.046, 0.049, 0.0525, 0.057, 0.0605, 0.0635, 0.0665, 0.0705, 0.075, 0.0805, 0.087, 0.0935, 0.0995, 0.1045, 0.109, 0.1135, 0.118, 0.1225, 0.127, 0.1315, 0.1365, 0.143, 0.151, 0.161, 0.172, 0.183, 0.194, 0.204, 0.211, 0.2155];
const HEAD_AT = [0, 1.613, 0.01];
// morph targets: 0 blink · 1 jaw open · 2 smile · 3 frown · 4 lips pursed (o, u)
function headGeo(q) {
  const S = new Skin(5), C = Math.round(52 * q / 2) * 2, W = [B_HEAD, 1], iLow = 13, cav = 14, dark = [0.1, 0.02, 0.02];
  S.grid(FACE_Y.length - 1, C, (i, j, V) => {
    const s = j / C * 2 - 1, th = faceWarp(s), y = FACE_Y[i], P = facePoint(th, y), x = P[0], ax = Math.abs(x), z = P[1], m = z > 0 ? 1 - smoothstep(0.02, 0.0255, ax) : 0, inside = i === cav;
    V.x = x; V.y = y + (z > 0 ? 0.0022 * (1 - m) * gauss(ax - 0.026, 0.006) * gauss(y - LIP_Y, 0.004) : 0); V.z = z - (inside ? 0.022 * m : 0); V.y += HEAD_AT[1]; V.z += HEAD_AT[2]; V.u = j / C; V.v = (y + 0.034) / 0.252; V.w = W;
    V.c = inside && m > 0.05 ? dark : WHITE;
    // jaw: everything under the line between the lips turns down, less and less towards the ear
    const jw = smoothstep(-0.03, 0.055, z) * (i <= iLow ? lerp(smoothstep(0.066, 0.03, y), 1, m) : inside ? 0.5 * m : smoothstep(0.066, 0.03, y) * (1 - m)), ck = z > 0 ? gauss(ax - 0.026, 0.012) * gauss(y - LIP_Y, 0.014) : 0, cheek = z > 0 ? gauss(ax - 0.046, 0.016) * gauss(y - 0.078, 0.016) : 0, br = z > 0 ? gauss(ax - 0.022, 0.02) * gauss(y - 0.133, 0.009) : 0, lp = z > 0 ? gauss(ax, 0.028) * gauss(y - LIP_Y, 0.013) : 0;
    V.m = [null, [0, -0.0165 * jw, -0.004 * jw], [Math.sign(x) * 0.0055 * ck, 0.005 * ck + 0.0015 * cheek, -0.001 * ck + 0.0025 * cheek], [-Math.sign(x) * 0.002 * br, -0.0035 * br - 0.002 * ck, 0.001 * br], [-Math.sign(x) * 0.0065 * smoothstep(0, 0.02, ax) * lp, 0, 0.0055 * lp]];
  }, { closed: true, flip: true });
  // teeth behind the upper lip
  S.grid(2, 8, (i, j, V) => { const k = j / 8 * 2 - 1, x = k * 0.0195, P = facePoint(k * 0.23, LIP_Y); V.x = x + HEAD_AT[0]; V.y = HEAD_AT[1] + LIP_Y + [0.005, 0.001, -0.0042][i]; V.z = P[1] + HEAD_AT[2] - 0.0048 - 0.006 * k * k; V.u = V.v = 0; V.c = [0.8, 0.77, 0.7]; V.w = W; });
  // eyelids: two shells over each eye that meet at the corners; the upper one comes down to blink
  const lid = [0.93, 0.86, 0.82], lash = rgb('#20130d');
  for (const mirror of [false, true]) for (const top of [1, 0]) S.grid(5, 12, (i, j, V) => {
    const k = j / 12 * 2 - 1, a = k * 1.32, e = Math.pow(Math.max(0, Math.cos(k * Math.PI / 2)), 0.75), at = (line) => { const b = i === 5 ? line : lerp(top ? 1.35 : -1.3, line, Math.min(1, i / 4)), r = i === 5 ? EYE_R - 0.0004 : EYE_R + 0.0012 + (i === 4 ? 0.0002 : 0); return [Math.sin(a) * Math.cos(b) * r, Math.sin(b) * r, Math.cos(a) * Math.cos(b) * r]; };
    const op = at(top ? 0.3 * e - 0.02 * k : -0.36 * e), sh = at(-0.17 * e), sq = at(top ? 0.19 * e : -0.24 * e); V.x = EYE[0] + op[0] + HEAD_AT[0]; V.y = EYE[1] + op[1] + HEAD_AT[1]; V.z = EYE[2] + op[2] + HEAD_AT[2]; V.u = 0.5; V.v = 0.62; V.c = i >= 4 && top ? lash : i >= 4 ? mul(lid, 0.62) : mul(lid, 1.05 + 0.1 * (i / 4)); V.w = W;
    V.m = [[sh[0] - op[0], sh[1] - op[1], sh[2] - op[2]], null, top ? null : [0, 0.0012 * e, 0], [(sq[0] - op[0]) * 0.8, (sq[1] - op[1]) * 0.8, (sq[2] - op[2]) * 0.8], null];
  }, { mirror, flip: !top });
  // eyebrows: thick, a little lower towards the nose
  const brow = rgb('#1b120d');
  for (const mirror of [false, true]) S.grid(3, 9, (i, j, V) => { const k = j / 9, x = lerp(0.0125, 0.0515, k), y = 0.1325 + 0.0075 * Math.sin(k * 2.2) - 0.004 * k, h = 0.0052 * Math.pow(Math.sin(Math.PI * lerp(0.2, 0.97, k)), 0.6), th = Math.asin(clamp(x / 0.088, -1, 1)) * 0.97, P = facePoint(th, y + (i / 3 - 0.5) * 2 * h); V.x = P[0]; V.y = HEAD_AT[1] + y + (i / 3 - 0.5) * 2 * h; V.z = P[1] + HEAD_AT[2] + (i === 0 || i === 3 ? -0.0006 : 0.0034); V.u = V.v = 0.5; V.c = mul(brow, 0.8 + (j % 2) * 0.5); V.w = W; const inn = 1 - k; V.m = [null, null, [0, 0.0012, 0], [-0.002 * inn, -0.0052 * inn - 0.0008, 0.001], [0, 0.0025, 0]]; }, { mirror, flip: true });
  // ears
  for (const mirror of [false, true]) S.grid(5, 16, (i, j, V) => {
    const r = i / 5, a = j / 16 * TAU, sa = Math.sin(a), ca = Math.cos(a), lobe = ca < 0 ? 0.86 : 1, yy = ca * 0.0305 * r * lobe, zz = sa * 0.0185 * r, d = [0.006, 0.0045, 0.0055, 0.0125, 0.0105, 0][i] * (i === 5 ? 1 : 0.85 + 0.3 * Math.max(0, -sa));
    V.x = 0.0735 + d + (i === 5 ? 0 : 0.005 * Math.max(0, -sa) * r); V.y = HEAD_AT[1] + 0.095 + yy - zz * 0.2; V.z = HEAD_AT[2] - 0.008 + zz - 0.004 * r + yy * 0.16; V.u = 0.5; V.v = 0.62; V.c = mul([1, 0.9, 0.86], [0.55, 0.62, 0.8, 1.05, 1.0, 0.8][i]); V.w = W;
  }, { closed: true, mirror });
  return S;
}
// Skin of the head, painted point by point on the same surface: freckled tan, warm cheeks and nose, lips, the grain of the beard
function makeHeadTexture(size) {
  const w = size, h = size >> 1;
  return canvasTexture(w, h, (ctx) => {
    const im = ctx.createImageData(w, h), D = im.data, rnd = lehmer(11), noise = new Float32Array(64 * 64); for (let i = 0; i < noise.length; i++) noise[i] = rnd();
    const nz = (x, y) => { const X = Math.floor(x), Y = Math.floor(y), fx = x - X, fy = y - Y, g = (a, b) => noise[(a & 63) + (b & 63) * 64]; return lerp(lerp(g(X, Y), g(X + 1, Y), fx), lerp(g(X, Y + 1), g(X + 1, Y + 1), fx), fy); };
    for (let py = 0; py < h; py++) {
      const y = (1 - (py + 0.5) / h) * 0.252 - 0.034, T = table(HEAD, y, _t), W = T[0], F = T[1];
      for (let px = 0; px < w; px++) {
        const th = faceWarp((px + 0.5) / w * 2 - 1), at = Math.abs(th), ax = Math.abs(Math.sin(th) * superR(Math.sin(th), Math.cos(th), W, F, 2.3)), n = nz(th * 26 + 40, y * 340), n2 = nz(th * 9 + 7, y * 90 + 5);
        let r = 197, g = 141, b = 106; const v = (n - 0.5) * 11 + (n2 - 0.5) * 16; r += v; g += v; b += v;
        const tint = (k, R, G, B) => { r += (R - r) * k; g += (G - g) * k; b += (B - b) * k; };
        if (at < 1.5) {
          tint(0.3 * gauss(ax - 0.048, 0.02) * gauss(y - 0.079, 0.016) + 0.32 * gauss(ax, 0.014) * gauss(y - 0.072, 0.01), 196, 104, 82); // cheeks and nose
          tint(0.42 * gauss(ax - 0.031, 0.017) * gauss(y - 0.1035, 0.0075) + 0.3 * gauss(ax - 0.018, 0.006) * gauss(y - 0.114, 0.012), 128, 78, 62); // under the eyes
          tint(0.8 * gauss(ax - 0.0068, 0.0032) * gauss(y - 0.0632, 0.0021), 58, 26, 20); // nostrils
          tint(0.22 * gauss(ax - 0.0265 - (0.07 - y) * 0.25, 0.0035) * smoothstep(0.046, 0.052, y) * (1 - smoothstep(0.066, 0.074, y)), 120, 70, 54);
          const lip = (1 - smoothstep(0.019, 0.0255, ax)) * Math.max(smoothstep(0.0295, 0.0322, y) * (1 - smoothstep(0.0395, 0.0405, y)), smoothstep(0.0405, 0.0412, y) * (1 - smoothstep(0.0478 - ax * 0.12, 0.0496 - ax * 0.12, y))); tint(lip * 0.72, 164, 88, 76); tint(0.75 * gauss(y - LIP_Y, 0.0011) * (1 - smoothstep(0.02, 0.026, ax)), 70, 30, 26);
        }
        const bd = beardMask(ax, y, at); if (bd > 0.01) { const gr = nz(th * 150, y * 520 + th * 40); tint(clamp(bd * (0.62 + 0.75 * (gr - 0.35)), 0, 0.95), 36 + gr * 26, 25 + gr * 17, 18 + gr * 12); }
        tint(smoothstep(1.35, 1.8, at) * (1 - smoothstep(0.03, 0.05, 0.05 - y)) * 0.8, 34, 24, 18); tint(smoothstep(0.158, 0.172, y), 30, 21, 16); // scalp under the hair
        const k = (py * w + px) * 4; D[k] = r; D[k + 1] = g; D[k + 2] = b; D[k + 3] = 255;
      }
    }
    ctx.putImageData(im, 0, 0);
  });
}
// ---------------------------------------------------------------- hair: a cropped cap and a crown of loose curls
const hairline = (at) => (at < 0.62 ? 0.176 - 0.012 * gauss(at - 0.55, 0.18) : at < 1.12 ? lerp(0.168, 0.106, smoothstep(0.72, 1.1, at)) : at < 1.36 ? lerp(0.106, 0.13, smoothstep(1.18, 1.34, at)) : at < 1.85 ? 0.13 : lerp(0.13, 0.028, smoothstep(1.85, 2.35, at)));
function hairGeo(q) {
  const S = new Skin(), C = Math.round(44 * q), R = 10, base = rgb('#291b15'), W = [B_HEAD, 1], rnd = lehmer(23);
  const shell = (th, k) => { const at = Math.abs(th), y0 = hairline(at), y = lerp(y0, 0.2155, Math.pow(k, 0.85)), P = facePoint(th, y), t = (0.0035 + 0.0205 * smoothstep(0.13, 0.19, y)) * smoothstep(-0.02, 0.2, k) + 0.0016 * Math.sin(th * 23 + y * 260) * Math.sin(y * 310 - th * 9), l = Math.hypot(P[0], P[1]) || 1, h = smoothstep(0.17, 0.215, y); return [P[0] * (1 + t / l * (1 - h * 0.4)), y + t * h * 1.1, P[1] * (1 + t / l * (1 - h * 0.4)), y]; };
  S.grid(R, C, (i, j, V) => { const th = (j / C * 2 - 1) * Math.PI, P = shell(th, i / R); V.x = P[0]; V.y = P[1] + HEAD_AT[1]; V.z = P[2] + HEAD_AT[2]; V.u = j / C * 6; V.v = i / R * 2; V.c = mul(base, i === 0 ? 0.8 : 0.9 + 0.2 * Math.sin(th * 23)); V.w = W; }, { closed: true, flip: true });
  // curls: short spirals that stand off the cap, bigger over the forehead, small and flat at the sides
  const N = Math.round(120 * q), seg = 3;
  for (let i = 0; i < N; i++) {
    const g = i * 2.39996, f = Math.pow((i + 0.5) / N, 0.56), th = wrapAngle(g), at = Math.abs(th), k = clamp(1.02 - f * (at < 0.9 ? 1 : at < 1.9 ? 0.78 : 0.86), 0, 1), P = shell(th, k), top = smoothstep(0.15, 0.2, P[3]), front = top * smoothstep(1.3, 0.3, at) * f, R0 = lerp(0.0068, 0.0132, top) * (0.85 + rnd() * 0.4) + front * 0.002, r = R0 * 0.56;
    _v1.set(P[0], Math.max(0.02, (P[3] - 0.1) * 1.5), P[2]).normalize(); _v2.set(rnd() - 0.5, rnd() * 0.4 - 0.4, rnd() - 0.5 + front * 0.6).cross(_v1).normalize(); _v3.crossVectors(_v1, _v2);
    const pts = [], n = 5, tw = 3.6 + rnd() * 1.6, a0 = rnd() * TAU; for (let m = 0; m <= n; m++) { const t = m / n, a = a0 + t * tw, o = R0 * (0.1 + t * (0.75 + top * 0.65)); pts.push([P[0] + _v1.x * o + (_v2.x * Math.cos(a) + _v3.x * Math.sin(a)) * R0 * 0.8, P[1] + HEAD_AT[1] + _v1.y * o + (_v2.y * Math.cos(a) + _v3.y * Math.sin(a)) * R0 * 0.8, P[2] + HEAD_AT[2] + _v1.z * o + (_v2.z * Math.cos(a) + _v3.z * Math.sin(a)) * R0 * 0.8, r * (1 - 0.45 * t)]); }
    S.tubes([pts], seg, B_HEAD, ['#2b1d16', '#33231a', '#251913', '#3b291f'][(rnd() * 4) | 0]);
  }
  return S;
}
// both eyes in one mesh: planar picture of an iris, moved by the texture offset (gaze)
function eyeGeo() {
  const S = new Skin(); for (const s of [1, -1]) S.grid(8, 12, (i, j, V) => { const b = i / 8 * 1.35, a = j / 12 * TAU, x = Math.sin(b) * Math.cos(a), y = Math.sin(b) * Math.sin(a); V.x = s * EYE[0] + x * EYE_R; V.y = HEAD_AT[1] + EYE[1] + y * EYE_R; V.z = HEAD_AT[2] + EYE[2] + Math.cos(b) * EYE_R; V.u = 0.5 + x * 0.5 - s * 0.02; V.v = 0.5 + y * 0.5; V.c = mul(WHITE, 1 - 0.35 * smoothstep(0.1, 0.8, y)); V.w = [B_HEAD, 1]; }, { closed: true }); return S;
}
const makeEyeTexture = () => canvasTexture(128, 128, (x, w) => {
  x.fillStyle = '#e9e2d8'; x.fillRect(0, 0, w, w); const c = w / 2, g = x.createRadialGradient(c, c, 4, c, c, 27); g.addColorStop(0, '#6b4a2a'); g.addColorStop(0.55, '#7a5630'); g.addColorStop(0.86, '#4a3019'); g.addColorStop(1, '#2a1a10'); x.fillStyle = g; x.beginPath(); x.arc(c, c, 27, 0, TAU); x.fill();
  for (let i = 0; i < 40; i++) { const a = i / 40 * TAU; x.strokeStyle = i % 2 ? 'rgba(170,125,70,.35)' : 'rgba(30,18,8,.35)'; x.lineWidth = 1; x.beginPath(); x.moveTo(c + Math.cos(a) * 11, c + Math.sin(a) * 11); x.lineTo(c + Math.cos(a) * 24, c + Math.sin(a) * 24); x.stroke(); }
  x.fillStyle = '#080504'; x.beginPath(); x.arc(c, c, 11.5, 0, TAU); x.fill(); x.fillStyle = 'rgba(255,255,255,.92)'; x.beginPath(); x.arc(c - 9, c - 11, 5, 0, TAU); x.fill();
});

// ---------------------------------------------------------------- cloth pictures. u = 0/1 is his front, 0.5 his back; bottom = hem
const lehmer = (s) => () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
function weave(ctx, w, h, rnd, n = 1500) { for (let i = 0; i < n; i++) { const x = rnd() * w, y = rnd() * h, L = 6 + rnd() * 26; ctx.fillStyle = rnd() < 0.5 ? 'rgba(255,244,214,0.06)' : 'rgba(60,30,0,0.07)'; if (rnd() < 0.5) ctx.fillRect(x, y, L, 1); else ctx.fillRect(x, y, 1, L); } }
const stitch = (ctx, pts, col, lw = 1.4) => { ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.setLineDash([4, 2.6]); ctx.beginPath(); pts.forEach(([x, y], i) => ctx[i ? 'lineTo' : 'moveTo'](x, y)); ctx.stroke(); ctx.setLineDash([]); };
// The work jacket: mustard drill worn pale at the seams, ink-blue print on the back: the piston with a flame, mark of the Montero workshop
function makeJacketTexture(body) {
  return canvasTexture(body ? 1024 : 256, body ? 512 : 256, (ctx, w, h) => {
    const rnd = lehmer(7), g = ctx.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#d99a26'); g.addColorStop(0.55, '#cf8f1f'); g.addColorStop(1, '#b97a18'); ctx.fillStyle = g; ctx.fillRect(0, 0, w, h); weave(ctx, w, h, rnd, body ? 3200 : 900);
    const thread = '#f2d089', shade = 'rgba(82,44,4,.38)';
    for (let i = 0; i < (body ? 46 : 16); i++) { const x = rnd() * w, y = rnd() * h, r = 8 + rnd() * 34, k = ctx.createRadialGradient(x, y, 0, x, y, r); k.addColorStop(0, rnd() < 0.5 ? 'rgba(255,222,150,.13)' : 'rgba(84,46,6,.12)'); k.addColorStop(1, 'rgba(120,70,10,0)'); ctx.fillStyle = k; ctx.fillRect(x - r, y - r, r * 2, r * 2); }
    if (!body) { for (const y of [0.8]) { ctx.fillStyle = shade; ctx.fillRect(0, h * y, w, 1.5); stitch(ctx, [[0, h * y + 4], [w, h * y + 4]], thread); } ctx.fillStyle = 'rgba(30,20,12,.16)'; for (let i = 0; i < 12; i++) ctx.fillRect(rnd() * w, h * (0.6 + rnd() * 0.25), 5 + rnd() * 16, 2 + rnd() * 5); return; }
    const Y = (y) => h * (1 - (y - 0.952) / 0.59), U = (a) => a / TAU * w, line = (y) => { ctx.fillStyle = shade; ctx.fillRect(0, Y(y), w, 2); stitch(ctx, [[0, Y(y) - 4], [w, Y(y) - 4]], thread); };
    line(0.984); ctx.fillStyle = shade; ctx.fillRect(U(2.0), Y(1.402), U(2.28), 2); stitch(ctx, [[U(2.0), Y(1.402) + 6], [U(4.28), Y(1.402) + 6]], thread);
    for (const s of [0, 1]) { const x = (a) => (s ? w - U(a) : U(a)); ctx.fillStyle = shade; ctx.fillRect(x(1.62) - 1, 0, 2, h); stitch(ctx, [[x(0.44), 0], [x(0.44), h]], thread); // side seam, front edge, chest pocket, slanted hand pocket
      stitch(ctx, [[x(0.46), Y(1.375)], [x(0.46), Y(1.27)], [x(1.0), Y(1.27)], [x(1.0), Y(1.375)]], thread); ctx.fillStyle = shade; ctx.fillRect(Math.min(x(0.45), x(1.02)), Y(1.346), U(0.57), 2.5); stitch(ctx, [[x(0.46), Y(1.352)], [x(1.0), Y(1.352)]], thread);
      ctx.strokeStyle = shade; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x(0.78), Y(1.17)); ctx.lineTo(x(1.12), Y(1.05)); ctx.stroke(); stitch(ctx, [[x(0.74), Y(1.17)], [x(1.08), Y(1.05)]], thread); }
    ctx.fillStyle = 'rgba(28,20,14,.2)'; for (let i = 0; i < 26; i++) { ctx.beginPath(); ctx.ellipse(U(0.5 + rnd() * 0.9) * (rnd() < 0.5 ? 1 : -1) + (rnd() < 0.5 ? 0 : w), Y(1.0 + rnd() * 0.16), 2 + rnd() * 9, 1 + rnd() * 5, rnd() * 3, 0, TAU); ctx.fill(); } // oil
    // the mark (1 px is about 1 mm)
    const ink = '#24344d'; ctx.save(); ctx.translate(w / 2, Y(1.265)); ctx.scale(1.02, 0.9); ctx.fillStyle = ctx.strokeStyle = ink; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.roundRect(-44, -8, 88, 70, 10); ctx.fill(); ctx.fillStyle = '#d2931f'; for (const y of [4, 15, 26]) ctx.fillRect(-44, y, 88, 4.5); ctx.beginPath(); ctx.arc(0, 44, 10, 0, TAU); ctx.fill(); ctx.fillStyle = ink; ctx.beginPath(); ctx.arc(0, 44, 4.5, 0, TAU); ctx.fill();
    ctx.fillStyle = '#b8321f'; ctx.beginPath(); ctx.moveTo(0, -78); ctx.bezierCurveTo(10, -54, 32, -44, 24, -24); ctx.bezierCurveTo(18, -10, -18, -10, -24, -24); ctx.bezierCurveTo(-30, -42, -8, -48, 0, -78); ctx.fill(); ctx.fillStyle = '#f0b63c'; ctx.beginPath(); ctx.moveTo(1, -46); ctx.bezierCurveTo(6, -34, 14, -30, 9, -20); ctx.bezierCurveTo(5, -13, -8, -13, -10, -21); ctx.bezierCurveTo(-11, -30, -2, -32, 1, -46); ctx.fill();
    ctx.fillStyle = ink; ctx.textAlign = 'center'; ctx.font = '900 38px "Arial Black", Impact, sans-serif'; ctx.fillText('MONTERO', 0, -96); ctx.font = '700 19px Arial, sans-serif'; ctx.fillText('T A L L E R', 0, 92); ctx.restore();
    ctx.fillStyle = 'rgba(207,143,31,.55)'; for (let i = 0; i < 620; i++) ctx.fillRect(w / 2 - 100 + rnd() * 200, Y(1.42) + rnd() * 250, 1 + rnd() * 3, 1); // worn ink
  });
}
// Trousers and boots are painted without colour: it comes from the material, because outfits change it
function makeTrousersTexture() {
  return canvasTexture(512, 512, (ctx, w, h) => {
    const rnd = lehmer(3); ctx.fillStyle = '#e6e3dd'; ctx.fillRect(0, 0, w, h); for (let i = 0; i < 5200; i++) { ctx.fillStyle = rnd() < 0.5 ? 'rgba(255,255,255,.11)' : 'rgba(30,26,22,.08)'; const x = rnd() * w, y = rnd() * h; if (rnd() < 0.5) ctx.fillRect(x, y, 4, 1); else ctx.fillRect(x, y, 1, 4); }
    const Y = (y) => h * (1 - (y - 0.11) / 0.95), sh = 'rgba(24,20,18,.42)', th = 'rgba(255,250,235,.55)';
    ctx.fillStyle = sh; ctx.fillRect(w * 0.25, 0, 2, h); ctx.fillRect(w * 0.75, 0, 2, h); stitch(ctx, [[w * 0.25 + 6, 0], [w * 0.25 + 6, h]], th);
    ctx.strokeStyle = sh; ctx.lineWidth = 2; ctx.strokeRect(w * 0.115, Y(0.767), w * 0.27, Y(0.603) - Y(0.767)); ctx.fillRect(w * 0.115, Y(0.73), w * 0.27, 3); stitch(ctx, [[w * 0.12, Y(0.735)], [w * 0.38, Y(0.735)]], th); // cargo pocket
    for (const s of [0, 1]) { const x = (a) => (s ? w - a * w : a * w); stitch(ctx, [[x(0.13), Y(0.61)], [x(0.13), Y(0.39)]], th); ctx.fillStyle = 'rgba(255,255,255,.12)'; ctx.fillRect(s ? x(0.13) : 0, Y(0.59), w * 0.13, Y(0.4) - Y(0.59)); } // knee patch
    stitch(ctx, [[0, Y(0.59)], [w * 0.13, Y(0.59)]], th); stitch(ctx, [[w * 0.87, Y(0.59)], [w, Y(0.59)]], th); stitch(ctx, [[0, Y(0.13)], [w, Y(0.13)]], th);
    for (let i = 0; i < 40; i++) { const x = rnd() * w, y = Y(rnd() * 0.62 + 0.12), r = 6 + rnd() * 24, k = ctx.createRadialGradient(x, y, 0, x, y, r); k.addColorStop(0, 'rgba(26,20,16,.2)'); k.addColorStop(1, 'rgba(26,20,16,0)'); ctx.fillStyle = k; ctx.fillRect(x - r, y - r, r * 2, r * 2); }
  });
}
const makeLeatherTexture = () => canvasTexture(128, 128, (ctx, w, h) => { const rnd = lehmer(5); ctx.fillStyle = '#e9e6e1'; ctx.fillRect(0, 0, w, h); for (let i = 0; i < 1500; i++) { ctx.fillStyle = rnd() < 0.5 ? 'rgba(255,255,255,.14)' : 'rgba(20,12,6,.12)'; ctx.beginPath(); ctx.arc(rnd() * w, rnd() * h, 0.5 + rnd() * 1.6, 0, TAU); ctx.fill(); } for (let i = 0; i < 14; i++) { ctx.strokeStyle = 'rgba(20,12,6,.22)'; ctx.lineWidth = 0.8; const x = rnd() * w, y = rnd() * h; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + rnd() * 16 - 8, y + rnd() * 10 - 5); ctx.stroke(); } });

// ---------------------------------------------------------------- gait tables
// One cycle of a leg from the moment its foot lands: [phase, value]. Thigh (forwards +), knee (bend +), pitch of the foot (toes down +)
const GAIT = (() => {
  const K = [
    [[0, 0.4], [0.12, 0.32], [0.3, 0.05], [0.5, -0.29], [0.6, -0.24], [0.72, 0.13], [0.86, 0.44]], [[0, 0.05], [0.12, 0.24], [0.32, 0.1], [0.48, 0.14], [0.6, 0.55], [0.72, 0.98], [0.86, 0.45], [0.95, 0.09]], [[0, -0.28], [0.08, -0.02], [0.35, 0], [0.48, 0.24], [0.6, 0.72], [0.72, 0.5], [0.86, -0.06], [0.94, -0.26]],
    [[0, 0.52], [0.15, 0.3], [0.35, -0.38], [0.45, -0.42], [0.6, 0.12], [0.8, 0.9], [0.9, 0.78]], [[0, 0.34], [0.12, 0.6], [0.33, 0.28], [0.45, 0.8], [0.6, 1.62], [0.75, 1.55], [0.9, 0.62]], [[0, -0.06], [0.1, 0], [0.24, 0.12], [0.38, 0.72], [0.5, 1.0], [0.65, 0.68], [0.85, 0.1], [0.95, -0.08]]];
  return K.map((k) => { const n = k.length, T = new Float32Array(65), at = (i) => [k[((i % n) + n) % n][0] + Math.floor(i / n), k[((i % n) + n) % n][1]]; for (let q = 0; q < 64; q++) { const p = q / 64; let i = n - 1; while (i > 0 && k[i][0] > p) i--; const A = at(i), B = at(i + 1), P = at(i - 1), N = at(i + 2), h = B[0] - A[0], t = (p - A[0]) / h, t2 = t * t, t3 = t2 * t, m0 = (B[1] - P[1]) / (B[0] - P[0]) * h, m1 = (N[1] - A[1]) / (N[0] - A[0]) * h; T[q] = (2 * t3 - 3 * t2 + 1) * A[1] + (t3 - 2 * t2 + t) * m0 + (3 * t2 - 2 * t3) * B[1] + (t3 - t2) * m1; } T[64] = T[0]; return T; });
})();
const _gl = [0, 0, 0], _gr = [0, 0, 0], _ga = [0, 0, 0], _gb = [0, 0, 0];
function gait(out, p, run) { const x = (p - Math.floor(p)) * 64, i = x | 0, f = x - i; for (let k = 0; k < 3; k++) { const A = GAIT[k], B = GAIT[k + 3], a = A[i] + (A[i + 1] - A[i]) * f, b = B[i] + (B[i + 1] - B[i]) * f; out[k] = a + (b - a) * run; } return out; }
// how far the hip sits under its standing height when this leg carries it (heel, sole or toes on the ground)
const legDrop = (t, k, a) => { const f = t + k + a; return 0.45 * Math.cos(t) + 0.43 * Math.cos(t + k) + 0.06 * Math.cos(f) + Math.max(Math.sin(f) * 0.16, -Math.sin(f) * 0.065) - 0.94; };
const HABITS = [
  { dur: 2.6, p: { lsx: -0.75, lsy: -0.55, lsz: 0.2, lex: -1.55, lwz: 0, hdx: 0.42, hdy: 0.22 } },                      // the watch
  { dur: 3.2, rub: 1, p: { rsx: -2.35, rsy: 0.55, rsz: -0.75, rex: -2.25, hdx: 0.3, hdy: -0.12, sx: 0.05 } },          // back of the neck
  { dur: 3.4, p: { lsx: -0.72, rsx: -0.72, lsy: -0.5, rsy: 0.5, lsz: 0.2, rsz: -0.2, lex: -1.35, rex: -1.35, hdx: 0.5, hdy: 0 } }, // his hands
  { dur: 2.4, p: { lsz: 0.42, rsz: -0.42, lsx: 0.3, rsx: 0.3, lex: -0.3, rex: -0.3, cx: -0.16, hdx: -0.2 } },          // shoulders back
];
// ---------------------------------------------------------------- poses: joint angles, then what moves, then where the hands go
// (targets in the space of the figure; with c = 1 in the space of the chest)
const _ph = { l: { x: 0, y: 0, z: 0, w: 0 }, r: { x: 0, y: 0, z: 0, w: 0 } };
const hnd = (H, x, y, z, w = 1, s = 0.4, rx = 0, rz = 0) => { H.x = x; H.y = y; H.z = z; H.w = w; H.s = s; H.rx = rx; H.rz = rz; H.c = 0; };
const sip = (t, every = 9) => { const c = t % every; return smoothstep(every - 3, every - 2.2, c) * (1 - smoothstep(every - 0.9, every - 0.1, c)); };
const POSES = {
  engine: { p: { hx: 0.42, hy: -0.045, px: 0.02, pz: -0.12, sx: 0.36, cx: 0.2, hdx: 0.06, hdy: 0, ltx: -0.72, lkx: 0.42, lax: -0.12, rtx: -0.28, rkx: 0.08, rax: -0.22, ltz: 0.08, rtz: -0.08 }, move: (P, t, w) => { P.cy += 0.09 * Math.sin(t * 0.7) * w; P.hdy += 0.22 * Math.sin(t * 0.43) * w; P.hz += 0.03 * Math.sin(t * 0.5) * w; },
    hands: (t, H) => { hnd(H.l, 0.3, 1.0, 0.56, 1, 0.55, 0.9); const a = Math.sin(t * 1.3), b = Math.sin(t * 2.9); hnd(H.r, -0.1 + 0.05 * a, 0.96 + 0.02 * b, 0.64 + 0.03 * Math.cos(t * 1.7), 1, 0.45, 0.3); } },
  spanner: { prop: 'spanner', fist: 3, p: { hx: 0.4, hy: -0.05, pz: -0.12, sx: 0.34, cx: 0.2, hdx: 0.1, ltx: -0.74, lkx: 0.46, lax: -0.14, rtx: -0.26, rkx: 0.08, rax: -0.22, ltz: 0.08, rtz: -0.08 }, move: (P, t, w) => { const k = Math.sin(t * 2.6); P.cy += (-0.1 + 0.1 * k) * w; P.sz += 0.03 * k * w; },
    hands: (t, H) => { const c = (t * 0.42) % 1, a = c < 0.62 ? lerp(-0.7, 0.75, smoothstep(0, 0.62, c)) : lerp(0.75, -0.7, smoothstep(0.66, 0.96, c)); hnd(H.l, 0.24, 0.99, 0.56, 1, 0.55, 0.9); hnd(H.r, -0.06 - Math.cos(a) * 0.16, 0.97 + (c > 0.62 ? 0.035 * Math.sin((c - 0.62) / 0.38 * Math.PI) : 0), 0.55 + Math.sin(a) * 0.17, 1, 0.5, 0.1, a * 0.6); } },
  under: { prop: 'spanner', fist: 1, ground: 1, p: { hx: 0, hy: 0, mx: -Math.PI / 2, my: 0.135, sx: 0.02, cx: 0.05, hdx: 0.32, ltx: -0.95, lkx: 1.55, lax: -0.6, rtx: -0.55, rkx: 0.95, rax: -0.4, ltz: 0.12, rtz: -0.12 }, move: (P, t, w) => { P.cy += 0.06 * Math.sin(t * 1.1) * w; P.hdy += 0.18 * Math.sin(t * 0.6) * w; },
    hands: (t, H) => { const a = Math.sin(t * 2.2); hnd(H.l, 0.12, 1.42, 0.42, 1, 0.5); hnd(H.r, -0.1 + 0.06 * a, 1.4 + 0.08 * Math.cos(t * 2.2), 0.44, 1, 0.5); } },
  crouch: { fist: 0, p: { hy: -0.45, hx: 0.1, ltx: -1.6, lkx: 1.6, lax: -0.1, rtx: -0.08, rkx: 1.66, rax: 0.62, ltz: 0.12, sx: 0.2, cx: 0.1, hdx: 0.08 }, hands: (t, H) => { const a = Math.sin(t * 1.9); hnd(H.l, 0.15, 0.62, 0.5, 1, 0.45); hnd(H.r, -0.12 + 0.03 * a, 0.6 + 0.04 * a, 0.5, 1, 0.45); } },
  fire: { seat: 0.4, p: { hy: -0.48, ltx: -1.57, lkx: 1.6, lax: -0.03, rtx: -1.52, rkx: 1.24, rax: 0.28, ltz: 0.2, rtz: -0.2, sx: 0.36, cx: 0.14, hdx: -0.12 }, move: (P, t, w) => { P.sx += 0.02 * Math.sin(t * 0.9) * w; P.hdy += 0.25 * Math.sin(t * 0.21) * w; P.hdx += 0.1 * Math.sin(t * 0.17) * w; },
    hands: (t, H) => { const k = 0.5 + 0.5 * Math.sin(t * 0.35), r = 0.012 * Math.sin(t * 9) * (k > 0.8 ? 1 : 0); hnd(H.l, lerp(0.17, 0.12, k), lerp(0.62, 0.74, k) + r, lerp(0.42, 0.52, k), 1, 0.45, -0.35 * k); hnd(H.r, lerp(-0.17, -0.12, k), lerp(0.62, 0.73, k) - r, lerp(0.42, 0.51, k), 1, 0.45, -0.35 * k); } },
  sit: { seat: 0.46, p: { hy: -0.44, ltx: -1.5, lkx: 1.48, lax: 0, rtx: -1.48, rkx: 1.42, rax: 0.05, ltz: 0.12, rtz: -0.12, sx: -0.06, cx: 0.05, hdx: 0.02 }, hands: (t, H) => { hnd(H.l, 0.15, 0.66, 0.38, 1, 0.4); hnd(H.r, -0.15, 0.66, 0.36, 1, 0.4); } },
  cup: { upper: 1, prop: 'cup', fist: 1, p: {}, move: (P, t, w) => { P.hdx += -0.14 * sip(t) * w; }, hands: (t, H) => { const s = sip(t); H.l.w = 0; hnd(H.r, lerp(-0.1, -0.02, s), lerp(-0.02, 0.38, s), lerp(0.31, 0.2, s), 1, lerp(0.3, 0.75, s), lerp(-0.02, -0.75, s)); H.r.c = 1; } },
  box: { upper: 1, fist: 0, p: { sx: -0.09, cx: 0.02 }, hands: (t, H) => { hnd(H.l, 0.23, 1.02, 0.36, 1, 0.35, -0.5); hnd(H.r, -0.23, 1.02, 0.36, 1, 0.35, -0.5); } },
};
// the same seats with a mug in the hand
const mug = (D, x, y, z) => ({ ...D, prop: 'cup', fist: 1, hands: (t, H) => { D.hands(t, H); const s = sip(t, 11); hnd(H.r, lerp(x, -0.02, s), lerp(y, 0.37, s), lerp(z, 0.2, s), 1, lerp(0.35, 0.75, s), lerp(-0.05, -0.7, s)); H.r.c = 1; } });
POSES.fireCup = mug(POSES.fire, -0.1, -0.1, 0.34); POSES.sitCup = mug(POSES.sit, -0.12, -0.08, 0.32);
// what the right hand can hold (origin: the wrist, the grip at y -0.075)
const PROP_GEO = {
  spanner: () => { const S = new Skin(), st = '#b4bac0'; S.tubes([[[0, -0.078, -0.07, 0.0075], [0, -0.078, 0.1, 0.0068]]], 6, 0, st).tubes([[[0.014, -0.078, 0.108, 0.0082], [0.02, -0.078, 0.128, 0.0072], [0.0125, -0.078, 0.146, 0.006]], [[-0.014, -0.078, 0.108, 0.0082], [-0.02, -0.078, 0.128, 0.0072], [-0.0125, -0.078, 0.146, 0.006]], [[-0.012, -0.078, 0.107, 0.008], [0.012, -0.078, 0.107, 0.008]]], 6, 0, st); S.grid(3, 14, (i, j, V) => { const a = j / 14 * TAU, r = [0.0095, 0.018, 0.018, 0.0095][i]; V.x = Math.cos(a) * r; V.y = -0.078 + [0.007, 0.007, -0.007, -0.007][i]; V.z = -0.084 + Math.sin(a) * r; V.c = rgb(st); }, { closed: true }); return S; },
  cup: () => { const S = new Skin(), W = rgb('#eef0ec'), B = rgb('#2f5fa8'), R = [[0, 0.03], [0.001, 0.034], [0.074, 0.036], [0.08, 0.0372], [0.082, 0.0362], [0.079, 0.0335], [0.06, 0.0325], [0.06, 0]]; S.grid(R.length - 1, 18, (i, j, V) => { const a = j / 18 * TAU; V.x = 0.012 + Math.cos(a) * R[i][1]; V.y = -0.115 + R[i][0]; V.z = 0.05 + Math.sin(a) * R[i][1]; V.c = i > 5 ? rgb('#3a2012') : i > 2 && i < 5 ? B : W; }, { closed: true }); S.tubes([[[0.012, -0.05, 0.016, 0.0042], [0.012, -0.055, -0.006, 0.0045], [0.012, -0.085, -0.006, 0.0045], [0.012, -0.096, 0.015, 0.0042]]], 5, 0, '#eef0ec'); return S; },
};

// ------------------------------------------------------------------ dust / splash particles
class Puffs {
  constructor(scene, n = 64) {
    this.n = n; this.i = 0;
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(n * 3);
    this.vel = new Float32Array(n * 3);
    this.life = new Float32Array(n);
    this.max = new Float32Array(n).fill(1);
    this.size = new Float32Array(n);
    this.col = new Float32Array(n * 3);
    for (let k = 0; k < n; k++) this.pos[k * 3 + 1] = -999;
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute('aLife', new THREE.BufferAttribute(this.life, 1));
    g.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1));
    g.setAttribute('aColor', new THREE.BufferAttribute(this.col, 3));
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { uScale: { value: 400 } },
      vertexShader: `attribute float aLife; attribute float aSize; attribute vec3 aColor; varying float vL; varying vec3 vC; uniform float uScale;
        void main(){ vL=aLife; vC=aColor; vec4 mv=modelViewMatrix*vec4(position,1.0); gl_Position=projectionMatrix*mv;
          gl_PointSize = aLife<=0.0 ? 0.0 : aSize*(1.6-aLife*0.6)*uScale/max(0.5,-mv.z); }`,
      fragmentShader: `varying float vL; varying vec3 vC; void main(){ vec2 c=gl_PointCoord-0.5; float d=length(c); if(d>0.5) discard;
          float a=smoothstep(0.5,0.1,d)*clamp(vL,0.0,1.0)*0.55; gl_FragColor=vec4(vC,a); }`,
    });
    this.points = new THREE.Points(g, m);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
    this.geo = g;
    scene.add(this.points);
  }
  emit(x, y, z, count, spread, up, r, gcol, b, size = 0.35, life = 0.8) {
    for (let k = 0; k < count; k++) {
      const i = this.i; this.i = (this.i + 1) % this.n;
      const a = Math.random() * TAU, s = spread * (0.4 + Math.random() * 0.6);
      this.pos[i * 3] = x + Math.cos(a) * 0.15; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z + Math.sin(a) * 0.15;
      this.vel[i * 3] = Math.cos(a) * s; this.vel[i * 3 + 1] = up * (0.5 + Math.random() * 0.8); this.vel[i * 3 + 2] = Math.sin(a) * s;
      this.life[i] = 1; this.max[i] = life * (0.7 + Math.random() * 0.6);
      this.size[i] = size * (0.7 + Math.random() * 0.6);
      this.col[i * 3] = r; this.col[i * 3 + 1] = gcol; this.col[i * 3 + 2] = b;
    }
    this.active = true;
  }
  update(dt) {
    if (!this.active) return;
    let any = false;
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) continue;
      any = true;
      this.life[i] -= dt / this.max[i];
      const k = i * 3;
      this.pos[k] += this.vel[k] * dt; this.pos[k + 1] += this.vel[k + 1] * dt; this.pos[k + 2] += this.vel[k + 2] * dt;
      const dr = Math.exp(-3 * dt);
      this.vel[k] *= dr; this.vel[k + 2] *= dr; this.vel[k + 1] = this.vel[k + 1] * dr - 1.5 * dt;
      if (this.life[i] <= 0) { this.life[i] = 0; this.pos[k + 1] = -999; }
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.aLife.needsUpdate = true;
    this.geo.attributes.aSize.needsUpdate = true;
    this.geo.attributes.aColor.needsUpdate = true;
    this.active = any;
  }
}

// ------------------------------------------------------------------ Player
export class Player {
  constructor(G) {
    this.G = G;
    this.object = new THREE.Group();
    this.object.name = 'player';
    this.position = this.object.position;
    this.heading = 0;
    this.velocity = new THREE.Vector3();
    this.radius = 0.4;
    this.height = 1.8;
    this.health = 100;
    this.armor = 0;
    this.alive = true;
    this.vehicle = null;
    this.isAiming = false;
    this.state = 'foot';          // 'foot' | 'entering' | 'car' | 'exiting' | 'dead'
    this.swimming = false;
    this.grounded = true;
    this.nearVehicle = null;
    this.speed = 0;               // horizontal speed m/s
    this.isSprinting = false;
    this.walkMode = false;
    this.invuln = 0;
    this.name = 'Gael Montero';

    // animation state
    this.phase = 0;
    this.animSpeed = 0;
    this.turnRate = 0;
    this.lean = 0;
    this.accLean = 0;
    this.land = 0;
    this.airT = 0;
    this.aimW = 0;
    this.guardW = 0;
    this.seatW = 0;
    this.swimW = 0;
    this.swimMoveW = 0;
    this.punch = { t: 1, idx: 0, hand: 1, queued: false, hit: false, combo: 0, lastEnd: -9 };
    this.shootT = 1;
    this.hitT = 1; this.hitDir = 0;
    this.reloadT = 1; this.reloadDur = 1.2;
    this.throwT = 1;
    this.cheerT = 1;
    this.carryW = 0;
    this.ikW = 0;
    this.skidT = 0; this.skidDir = 0;
    this.climb = null;
    this.onVehicle = null;
    this.cameraFade = 1;
    this._exitPending = 0;
    this._exitQueued = false;
    this.deathT = 0; this.deathDir = 1; this.deathSide = 0;
    this.lookYaw = 0; this.lookTarget = 0; this.lookTimer = 2; this.lookAtPoint = null; // lookAtPoint: a Vector3 his eyes stay on (scenes)
    this._idle = { k: 1, to: 1, t: 4, wait: 9, act: null, at: 0 }; this._foot = { l: 0, r: 0, lo: 0, g: 0 }; this._grade = 0;
    this.pose = null; this.poseW = 0;
    this.stepSide = 0;
    this._lastStepPhase = 0;
    this._aimCtl = false;
    this._prevHeading = 0;
    this._prevSpeed = 0;
    this._enter = null;
    this._exit = null;
    this.passenger = null;        // { v, pos, canLeave } while riding as a passenger, see rideAs
    this._stray = 0;              // > 0 while he is being brought back from outside the map
    this._helpCooldown = 0;
    this._helpVeh = null;
    this._deathEmitted = false;
    this._tmpOffset = new THREE.Vector3();
    this.P = {};
    this._resetPose(this.P);

    this._buildModel();
    G.scene.add(this.object);
    this.puffs = new Puffs(G.scene);
  }

  async init() {
    const sp = this.G.world?.spawn || { x: 0, z: 0, heading: 0 };
    this.position.set(sp.x, 0, sp.z);
    this.heading = sp.heading || 0;
    this.object.rotation.y = this.heading; this._shadowShape(this.skeleton);
    this.G.events?.on?.('vehicle:exploded', (e) => {
      const v = e?.v || e;
      if (v && this.vehicle === v) {
        this.exitVehicle(true);
        this.damage(200, { type: 'explosion', position: v.position });
      } else if (v && this._enter?.v === v) { this._cancelEnter(); }
    });
    this.G.events?.on?.('phase', (e) => {
      if (e?.phase === 'title') this.setAiming(false);
    });
  }

  // ================================================================ model
  _buildModel() {
    const M = (opts) => new THREE.MeshStandardMaterial(Object.assign({ roughness: 0.8, metalness: 0, vertexColors: true }, opts));
    const low = this.G.settings?.quality === 'low', q = low ? 0.6 : 1;
    // shirt, sleeve, jeans and shoe are what the wardrobe changes (map or colour): an outfit puts a printed shirt in the place of the jacket
    const mats = this.mats = {
      skin: M({ roughness: 0.6 }),
      face: M({ map: makeHeadTexture(low ? 256 : 768), roughness: 0.6 }),
      hair: M({ roughness: 0.78 }),
      eye: M({ map: makeEyeTexture(), roughness: 0.16 }),
      shirt: M({ map: makeJacketTexture(true), roughness: 0.86 }),
      sleeve: M({ map: makeJacketTexture(false), roughness: 0.86 }),
      jeans: M({ map: makeTrousersTexture(), color: 0x6c7078, roughness: 0.93 }),
      shoe: M({ map: makeLeatherTexture(), color: 0x8a5228, roughness: 0.52 }),
      trim: M({ roughness: 0.62 }),
    };
    const grp = (parent, x = 0, y = 0, z = 0, order = 'XYZ') => { const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.order = order; parent.add(g); return g; };
    const J = this.J = {}, model = J.model = this.model = new THREE.Group(); model.name = 'hero'; this.object.add(model);
    J.hips = grp(model, 0, HIP_H, 0, 'YXZ'); J.spine = grp(J.hips, 0, 0.08, 0, 'YXZ'); J.chest = grp(J.spine, 0, 0.2, 0, 'YXZ'); J.neck = grp(J.chest, 0, 0.285, 0, 'YXZ'); J.head = grp(J.neck, 0, 0.078, 0.01, 'YXZ');
    for (const [k, s] of [['l', 1], ['r', -1]]) {
      J[k + 'Sh'] = grp(J.chest, s * 0.205, 0.215, -0.005, 'YXZ'); J[k + 'El'] = grp(J[k + 'Sh'], 0, -0.29, 0, 'YXZ'); J[k + 'Wr'] = grp(J[k + 'El'], 0, -0.265, 0, 'YXZ');
      J[k + 'Th'] = grp(J.hips, s * 0.095, -0.03, 0); J[k + 'Kn'] = grp(J[k + 'Th'], 0, -0.45, 0); J[k + 'An'] = grp(J[k + 'Kn'], 0, -0.43, 0);
    }
    // the skin. Each mesh hangs from the joint that hides it (first-person views switch off what hangs from head, neck, chest);
    // where it hangs does not move it: the skeleton does
    this.object.updateMatrixWorld(true);
    const sk = this.skeleton = new THREE.Skeleton(BONES.map((k) => J[k])); this._inv = sk.boneInverses.map((m) => m.clone()); let casters = 0;
    const put = (name, S, mat, parent, cast) => { const m = new THREE.SkinnedMesh(S.build(), mat); m.name = name; m.frustumCulled = false; m.castShadow = !!cast; casters += cast ? 1 : 0; parent.add(m); m.bind(sk, _m1.identity()); return m; };
    put('jacket', jacketGeo(q), mats.shirt, J.chest, 1); put('sleeves', sleeveGeo(q), mats.sleeve, model, 1);
    const legs = trousersGeo(q); this._trousers = put('trousers', legs, mats.jeans, model, 1); this._legSplit = legs.upper;
    this._boots = put('boots', bootGeo(q), mats.shoe, model, 1); const small = trimGeo(q); this._trim = put('trim', small, mats.trim, model); this._trimSplit = small.upper; put('arms', forearmGeo(q), mats.skin, model); put('neck', neckGeo(q), mats.skin, J.neck);
    this._head = put('head', headGeo(q), mats.face, J.head, 1); put('hair', hairGeo(q), mats.hair, J.head, 1); put('eyes', eyeGeo(), mats.eye, J.head);
    J.head.scale.setScalar(1.05);
    this._face = { blink: 0, next: 2, open: 0, round: 0, smile: 0, frown: 0, gx: 0, gy: 0, tx: 0, ty: 0, sac: 0, yaw: 0, pitch: 0 };
    // hands: open at rest, closed round whatever he holds or when he fights; the driving grips are children of the model, put on the wheel every step
    const rigid = (S, parent) => { const m = new THREE.Mesh(S.build(), mats.skin); m.castShadow = false; parent.add(m); return m; }, seg = low ? 4 : 6;
    for (const [k, side] of [['l', 1], ['r', -1]]) {
      const hand = grp(J[k + 'Wr']); hand.name = 'hand'; const open = rigid(new Skin().tubes(openHand(side), seg, 0, SKIN), hand), fist = rigid(new Skin().tubes(fistHand(side), seg, 0, SKIN), hand); fist.visible = false;
      const f = side > 0 ? (x) => x : mirrorX, S = new Skin().tubes(f(gripHand()), seg, 0, SKIN).tubes(f(GRIP_NAIL), 6, 0, '#e3b196'), g = new THREE.Group(); rigid(S, g); g.visible = false; g.matrixAutoUpdate = false; model.add(g);
      this['_' + k + 'Hand'] = { rest: hand, open, fist, g, side, ang: null, t: 1, pos: new THREE.Vector3(), q: new THREE.Quaternion(), p0: new THREE.Vector3(), q0: new THREE.Quaternion(), mode: '' };
    }
    // weapon socket: +Z = barrel direction when the arm points forward, +Y = up
    const wh = this.weaponHand = new THREE.Object3D(); wh.name = 'weaponHand'; wh.position.set(0, -0.055, 0.01); wh.rotation.set(Math.PI / 2, 0, 0); J.rWr.add(wh); this._whRest = wh.quaternion.clone();
    const lh = this.leftHand = new THREE.Object3D(); lh.position.set(0, -0.055, 0.01); lh.rotation.set(Math.PI / 2, 0, 0); J.lWr.add(lh);
    this._patchMaterials(); this.shadowCasters = casters;
  }

  // his shadow: one light shape bound to the same bones in the place of the six meshes he wears. It hangs from `object`, not from the
  // model, so nobody who walks through the model (the mirrors of the club) finds it
  _shadowShape(sk) {
    const pos = [], si = [], sw = [], idx = [], W = this.G.world; if (!W?.shadowOnly || this.G.settings?.quality === 'low') return;
    const L = []; this.model.traverse((o) => { if (o.isSkinnedMesh && o.castShadow) L.push(o); }); const low = (o) => +(o === this._trousers || o === this._boots); let upper = 0; if (!L.length) return;
    L.sort((a, b) => low(a) - low(b)).forEach((o) => { // legs last: seated in a car they do not count
      o.castShadow = false; const g = thinned(o.geometry, /hair|head/.test(o.name) ? 0.045 : 0.05), P = g.attributes.position, I = g.index, A = g.attributes.skinIndex, B = g.attributes.skinWeight, at = new Map();
      for (let i = 0; i < I.count; i++) { const v = I.getX(i); let k = at.get(v); if (k === undefined) { at.set(v, k = pos.length / 3); pos.push(P.getX(v), P.getY(v), P.getZ(v)); si.push(A.getX(v), A.getY(v), A.getZ(v), A.getW(v)); sw.push(B.getX(v), B.getY(v), B.getZ(v), B.getW(v)); } idx.push(k); } if (!low(o)) upper = idx.length;
    });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4)); g.setIndex(idx);
    const m = new THREE.SkinnedMesh(g, new THREE.MeshBasicMaterial()), P = this; m.name = 'hero_sh'; m.castShadow = true; m.frustumCulled = false; m.visible = false; this.object.add(m); m.bind(sk, new THREE.Matrix4());
    W.shadowOnly.push({ mesh: m, get on() { g.setDrawRange(0, P._legsOn === false ? upper : Infinity); return P.model.visible; } });
  }

  // Night lift + view-space rim light (so Gael reads against dark streets) and a dithered
  // camera-proximity fade, shared by every material of the hero.
  _patchMaterials() {
    const U = this._shU = { uNightLift: { value: 0 }, uRim: { value: new THREE.Color(0, 0, 0) }, uFade: { value: 1 } };
    for (const m of Object.values(this.mats)) {
      m.onBeforeCompile = (sh) => {
        sh.uniforms.uNightLift = U.uNightLift; sh.uniforms.uRim = U.uRim; sh.uniforms.uFade = U.uFade;
        sh.fragmentShader = 'uniform float uNightLift;\nuniform vec3 uRim;\nuniform float uFade;\n' + sh.fragmentShader
          .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n\tif (uFade < 0.995) { float dz = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))); if (dz > uFade) discard; }')
          .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n\ttotalEmissiveRadiance += diffuseColor.rgb * uNightLift;\n\t{ float rimF = 1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0); totalEmissiveRadiance += uRim * (rimF * rimF * rimF); }');
      };
      m.customProgramCacheKey = () => 'sol-hero-3';
    }
  }

  setCameraFade(f) {
    this.cameraFade = f;
    if (this._shU) this._shU.uFade.value = f;
  }
  setModelVisible(b) { if (this.model) this.model.visible = !!b; }
  // closed cars, seen from outside: his shins would hang through the floor pan, and nobody can see them behind the doors
  _legs(on) { if (this._legsOn === on) return; this._legsOn = on; this._boots.visible = on; this._trousers.geometry.setDrawRange(0, on ? Infinity : this._legSplit); this._trim.geometry.setDrawRange(0, on ? Infinity : this._trimSplit); }
  _fist(k, on) { const H = this['_' + k + 'Hand']; if (H.fist.visible === on) return; H.fist.visible = on; H.open.visible = !on; }

  // Driver's seat: only his head is hidden (cameraRig calls this every frame) and the jacket moves back out of the way of the road
  setFirstPerson(on) {
    if (!!on === !!this._fpOff) return;
    const J = this.J, inv = this.skeleton.boneInverses, back = (k) => { for (const b of [B_SPINE, B_CHEST, B_NECK]) inv[b].copy(this._inv[b]).premultiply(_m1.makeTranslation(0, -0.05 * k, -0.13 * k)); };
    if (!on) { for (const o of this._fpOff) o.visible = true; this._fpOff = null; back(0); return; }
    back(1);
    const L = this._fpOff = [], off = (o) => { if (o.visible) { o.visible = false; L.push(o); } };
    off(J.head); for (const o of J.neck.children) if (o.isMesh) off(o);
  }

  // ================================================================ public API
  setAiming(b) { this._aimCtl = true; this.isAiming = !!b && this.alive && !this.vehicle; }

  playAnim(name, duration) {
    switch (name) {
      case 'punch':
        // combat reuses 'punch' for the grenade throw: play a proper overhand throw instead
        if (this.G.combat?.current === 'grenade') this.throwT = 0; else this._startPunch();
        break;
      case 'throw': this.throwT = 0; break;
      case 'shoot': this.shootT = 0; break;
      case 'hit': this.hitT = 0; this.hitDir = (Math.random() - 0.5) * 2; break;
      case 'reload': {
        const d = Number.isFinite(duration) ? duration : this.G.combat?._reloadDur;
        this.reloadDur = clamp(Number.isFinite(d) ? d : 1.2, 0.4, 4);
        this.reloadT = 0;
        break;
      }
      case 'cheer': case 'celebrate': this.cheerT = 0; break;
      default: break;
    }
  }
  get isPunching() { return this.punch.t < 1; }

  _startPunch() {
    const p = this.punch;
    if (p.t < 0.55) { p.queued = true; return; }
    const t = this.G.time.t;
    // chaining inside the current punch (or within 0.45 s of the last one) advances the combo
    const chaining = p.t < 1 || (t - p.lastEnd < 0.45);
    p.combo = chaining ? (p.combo + 1) % 3 : 0;
    if (p.t < 1) p.lastEnd = t;
    p.idx = p.combo;
    p.hand = p.idx === 1 ? 1 : -1;   // right, left, right hook
    p.t = 0; p.hit = false; p.queued = false;
    p.dur = p.idx === 2 ? 0.46 : 0.34;
  }

  damage(amount, source) {
    if (!this.alive || amount <= 0) return;
    if (this.invuln > 0 && !(source && source.type === 'explosion')) return;
    let a = amount;
    if (this.armor > 0) {
      const absorbed = Math.min(this.armor, a * 0.85);
      this.armor -= absorbed; a -= absorbed;
    }
    this.health = Math.max(0, this.health - a);
    this.G.hud?.flash?.(this.armor > 0 && a < amount * 0.5 ? 'rgba(60,140,255,0.35)' : 'rgba(255,30,30,0.4)');
    this.G.cameraRig?.shake?.(Math.min(1, 0.25 + amount / 60), 0.3);
    const sp = source?.position;
    if (sp && sp.x !== undefined) {
      const dx = sp.x - this.position.x, dz = sp.z - this.position.z;
      const rel = wrapAngle(Math.atan2(dx, dz) - this.heading);
      this.hitDir = Math.abs(rel) < Math.PI / 2 ? -1 : 1;   // -1 hit from the front -> bend back
      this._hitFromFront = Math.abs(rel) < Math.PI / 2;
    } else { this.hitDir = (Math.random() - 0.5) * 2; this._hitFromFront = true; }
    if (this.state !== 'car') this.hitT = 0;
    if (this.health <= 0) this._die(source);
  }

  heal(n) { this.health = clamp(this.health + n, 0, 100); }
  addArmor(n) { this.armor = clamp(this.armor + n, 0, 100); }

  _die(source) {
    if (!this.alive) return;
    this.alive = false;
    this.isAiming = false;
    if (this.vehicle) this.exitVehicle(true);
    if (this._enter) this._cancelEnter();
    if (this.climb) { this.climb = null; this.grounded = false; }
    this.state = 'dead';
    this.deathT = 0;
    this.deathDir = this._hitFromFront === false ? 1 : -1;     // fall away from the hit
    this.deathSide = (Math.random() - 0.5) * 0.6;
    this.velocity.set(0, Math.min(this.velocity.y, 0), 0);
    this._stray = 0;
    if (!this._deathEmitted) {
      this._deathEmitted = true;
      this.G.events.emit('player:died', { source, position: this.position.clone() });
    }
  }

  respawn(x, z) {
    this.G.interiors?.forceExit?.();
    this.motion = null; this.airPose = null; this._stray = 0; this._adrift = 0;
    if (this.vehicle) this.exitVehicle(true);
    this._enter = null; this._exit = null;
    this._attachModelToSelf();
    this.position.set(x, this._landY(x, z), z); this._safe = null;
    this.velocity.set(0, 0, 0);
    this.health = 100;
    this.armor = 0;
    this.alive = true;
    this._deathEmitted = false;
    this.state = 'foot';
    this.swimming = false; this.swimW = 0;
    this.deathT = 0; this.hitT = 1; this.punch.t = 1; this.shootT = 1; this.reloadT = 1; this.throwT = 1;
    this.climb = null; this.skidT = 0; this.onVehicle = null; this._exitPending = 0; this._exitQueued = false;
    this.isAiming = false; this.aimW = 0; this.seatW = 0;
    this.invuln = 2;
    this.grounded = true;
    this.G.state.mode = 'foot';
    // face away from the nearest building wall if possible
    const place = Object.values(this.G.world?.places || {}).find((p) => p && Math.abs(p.x - x) < 0.5 && Math.abs(p.z - z) < 0.5);
    if (place && typeof place.heading === 'number') this.heading = place.heading;
    this.object.rotation.set(0, this.heading, 0);
    this.model.rotation.set(0, 0, 0);
    this.model.position.set(0, 0, 0);
    this.model.visible = true;
    this.G.cameraRig?.snapBehind?.();
  }

  // ================================================================ vehicles
  _seatLocal(v, out) {
    const s = (v === this.vehicle && this.passenger?.pos) || v.seat || v.seatOffset || v.driverSeat;
    if (s) return out.set(s.x, s.y ?? 0.45, s.z ?? 0);
    const w = v.width || 1.9, l = v.length || 4.4;
    if (v.type === 'bike') return out.set(0, 0.75, -0.15);
    const big = v.type === 'truck' || v.type === 'van';
    return out.set(w * 0.21, big ? 0.85 : 0.42, big ? l * 0.22 : -l * 0.04);
  }
  _doorLocal(v, out) {
    this._seatLocal(v, out);
    const w = v.width || 1.9, D = v.meta?.door; // meta.door [x, y, z] (local): aircraft, whose width is the wingspan
    if (D) return out.set(D[0], D[1], D[2]);
    out.x = w / 2 + 0.5; out.y = 0;
    return out;
  }

  /**
   * Puts Gael in a passenger seat at once (call it under a cut or a fade). Whoever drives keeps driving: an AI, an
   * aircraft.autopilot, or v.driver = 'script' + v.autopilot. All of his controls are off except the camera.
   * opts: { seat: index in meta.seats (default 0; without meta.seats: meta.pass), canLeave: false = F does nothing,
   * 'jump' = F leaves in the air (parachute missions), true = F always leaves }. Leave by script with exitVehicle().
   */
  rideAs(v, opts = {}) {
    if (!v || !this.alive || v.wrecked || v.driver === 'player' || this.G.world?.space || this.G.interiors?.busy) return false;
    if (this._enter) this._cancelEnter();
    if (this.vehicle) this.exitVehicle(true);
    const M = v.meta || {}, pos = M.seats?.[opts.seat || 0] || (opts.seat === 1 && M.rearPass) || M.pass;
    if (!pos) return false;
    this.setAiming(false);
    this.motion = null; this.climb = null; this.swimming = false; this.onVehicle = null; this._exit = null;
    this.passenger = { v, pos, canLeave: opts.canLeave || false };
    if (v.driver == null) v.driver = 'script';
    this.vehicle = v; this.state = 'car'; this.seatW = 1; this._exitPending = 0; this._exitQueued = false;
    this.velocity.set(0, 0, 0);
    this.G.state.mode = 'car';
    this.syncToVehicle();
    this.G.events.emit('player:enteredVehicle', { v, passenger: true });
    return true;
  }

  enterVehicle(v, opts = {}) {
    if (v?.net) return !!v.driver && this.alive && !this.vehicle && this.G.net.ride(v); // a friend's car: as a passenger
    if (!v || this.vehicle || this._enter || !this.alive || v.wrecked || v.driver === 'script' || this.G.interiors?.busy) return false;
    if (v.driver === 'player') return false;
    const hadDriver = v.driver === 'ai' || v.driver === 'police';
    const door = this._doorLocal(v, new THREE.Vector3());
    if (v.boat) { v.object.updateMatrixWorld(); v.object.worldToLocal(door.copy(this.position)); this.swimming = false; } // boarded from wherever he is: quay, beach or water
    // the AI brakes and waits; the driver is pulled out when Gael opens the door
    if (hadDriver) v.stopRequested = true;
    this.setAiming(false);
    this._exitQueued = false;
    const shut = !!this.G.vehicles?.shut?.(v);
    this._enter = { shut, pick: !!opts.pick || shut && !!v.meta?.bike, v, t: 0, stage: 'walk', door, sitFrom: new THREE.Vector3(), sitT: 0, hadDriver, ejected: false };
    this.state = 'entering';
    return true;
  }

  _carjackDriver(E) {
    const v = E.v;
    if (!E.hadDriver || E.ejected) return;
    E.ejected = true;
    if (v.driver !== 'ai' && v.driver !== 'police') return;      // driver already gone
    v.object.updateMatrixWorld();
    const dw = v.object.localToWorld(_v1.copy(E.door));
    // raise the crime first so a cop pulled out of his own car gets up hostile
    this.G.events.emit('crime', { type: 'carjack', position: this.position.clone(), severity: 1, vehicle: v, police: !!v.isPolice });
    v.driver = null;
    v.stopRequested = true;
    try { this.G.npcs?.eject?.(dw.x, dw.z, v); } catch (e) { console.error('[player eject]', e); }
    this.G.hud?.notify?.(v.isPolice ? '¡Has robado un coche patrulla!' : 'Robo de vehículo', 1800);
    this.G.cameraRig?.shake?.(0.15, 0.15);
  }

  _cancelEnter() {
    const E = this._enter;
    if (!E) return; this.G.vehicles?.swingDoor?.(null, 0);
    if (E.stage === 'sit') this._attachModelToSelf();
    if (E.hadDriver && !E.ejected && E.v && (E.v.driver === 'ai' || E.v.driver === 'police')) E.v.stopRequested = false;
    this._enter = null;
    this._exitQueued = false;
    if (this.state === 'entering') this.state = this.alive ? 'foot' : 'dead';
  }

  _attachModelToSelf() {
    this._legs(true);
    if (this.model.parent !== this.object) {
      this.model.parent?.remove(this.model);
      this.object.add(this.model);
    }
    this.model.position.set(0, 0, 0);
    this.model.rotation.set(0, 0, 0);
    this.model.scale.setScalar(1);
    for (const H of [this._lHand, this._rHand]) this._grip(H, false);
    this.model.visible = true;
  }

  _updateEnter(dt, canControl) {
    const E = this._enter, v = E.v;
    if (!v || v.wrecked || !v.object || (this.G.vehicles?.list && !this.G.vehicles.list.includes(v))) { this._cancelEnter(); return; }
    E.t += dt;
    v.object.updateMatrixWorld();
    // F pressed again while getting in: get straight back out once seated
    if (canControl && this.G.input?.action?.('enter') && E.t > 0.05) this._exitQueued = true;
    if (E.stage === 'walk') {
      const dw = v.object.localToWorld(_v1.copy(E.door));
      const dx = dw.x - this.position.x, dz = dw.z - this.position.z;
      const d = Math.hypot(dx, dz);
      // moving away from the door with the stick/keys cancels the attempt
      if (canControl && E.t > 0.12 && this.G.input?.axis) {
        const a = this.G.input.axis();
        const yaw = this.G.cameraRig?.yaw ?? this.heading;
        const mx = Math.sin(yaw) * a.y - Math.cos(yaw) * a.x, mz = Math.cos(yaw) * a.y + Math.sin(yaw) * a.x;
        if (Math.hypot(a.x, a.y) > 0.6 && d > 0.05 && (mx * dx + mz * dz) / (Math.hypot(mx, mz) * d) < -0.2) { this._cancelEnter(); return; }
      }
      if (d < 0.3 || E.t > 1.3) {
        E.stage = E.shut ? 'break' : 'open'; E.t = 0;
        if (!E.shut) this.G.audio?.play?.('door', { position: this.position });
        this._carjackDriver(E);
      } else {
        const sp = Math.min(RUN * 0.8, d / dt);
        this.velocity.x = dx / d * sp; this.velocity.z = dz / d * sp;
        this.position.x += this.velocity.x * dt; this.position.z += this.velocity.z * dt;
        this.heading = wrapAngle(dampAngle(this.heading, Math.atan2(dx, dz), 14, dt));
        this.speed = Math.min(RUN * 0.8, d / Math.max(dt, 1e-3));
      }
    }
    if (E.stage === 'break') { // F: elbow through the glass · G: down on one knee with a piece of wire, slower and silent
      const G = this.G; this.velocity.set(0, 0, 0); this.speed = 0; const s = v.object.localToWorld(_v1.copy(E.door)); this.position.x = damp(this.position.x, s.x, 12, dt); this.position.z = damp(this.position.z, s.z, 12, dt);
      const cx = v.position.x - this.position.x, cz = v.position.z - this.position.z, fw = Math.cos(v.heading || 0) * cx - Math.sin(v.heading || 0) * cz; this.heading = wrapAngle(dampAngle(this.heading, (v.heading || 0) + (fw > 0 ? Math.PI / 2 : -Math.PI / 2), 14, dt));
      if (canControl && E.t > 0.25 && G.input?.axis) { const a = G.input.axis(); if (Math.hypot(a.x, a.y) > 0.6 && E.pick) { G.hud?.help?.('', 1); this._cancelEnter(); return; } }
      if (E.pick) {
        const T = v.meta?.bike ? 1.8 : 3.4, k = clamp(E.t / T, 0, 1), n = Math.floor(k * 8); if (n !== E.n) { E.n = n; G.hud?.help?.(`Forzando la cerradura {${'●'.repeat(n)}${'○'.repeat(8 - n)}}`, 900); G.audio?.play?.('ui', { pitch: 0.5 + Math.random() * 0.4, volume: 0.35 }); }
        if (k >= 1) { G.audio?.play?.('door', { position: this.position }); G.hud?.help?.('', 1); v.hot = G.vehicles.t + 150; G.events.emit('crime', { type: 'carTheft', position: this.position.clone(), severity: 0.5, vehicle: v, quiet: true }); E.stage = 'open'; E.t = 0; }
      } else {
        if (E.t > 0.12 && !E.swing) { E.swing = 1; this.playAnim('punch'); } if (E.t > 0.36 && !E.hit) { E.hit = 1; const h = this.heading; G.vehicles.smashWindow(v, this.position.x + Math.sin(h) * 0.55, this.position.z + Math.cos(h) * 0.55); }
        if (E.t > 0.95) { G.audio?.play?.('door', { position: this.position }); E.stage = 'open'; E.t = 0; }
      }
    }
    if (E.stage === 'open') {
      this.G.vehicles?.swingDoor?.(v, easeInOut(clamp(E.t / 0.22, 0, 1)), E.side ?? (E.side = E.door.x >= 0 ? 1 : -1));
      this.velocity.set(0, 0, 0); this.speed = 0;
      const dw = v.object.localToWorld(_v1.copy(E.door));
      this.position.x = damp(this.position.x, dw.x, 12, dt);
      this.position.z = damp(this.position.z, dw.z, 12, dt);
      // face the car's rear-left (turning to slide in)
      this.heading = wrapAngle(dampAngle(this.heading, (v.heading || 0) + Math.PI, 12, dt));
      if (!E.ejected) this._carjackDriver(E);
      if (E.t > 0.22) {
        // re-parent the model into the car, starting from where it stands
        E.stage = 'sit'; E.t = 0;
        this.object.updateMatrixWorld();
        this.model.updateMatrixWorld();
        const local = v.object.worldToLocal(this.model.getWorldPosition(_v1));
        this.object.remove(this.model);
        v.object.add(this.model);
        this.model.position.copy(local);
        E.sitFrom.copy(local);
        E.sitYaw = wrapAngle(this.heading - (v.heading || 0));
        this.model.rotation.set(0, E.sitYaw, 0);
      }
    }
    if (E.stage === 'sit') {
      const k = easeInOut(clamp(E.t / 0.38, 0, 1)); this.G.vehicles?.swingDoor?.(v, 1 - easeInOut(clamp((E.t - 0.16) / 0.2, 0, 1)), E.side ?? 1);
      const seat = _v2; let sc = 1;
      if (v.meta?.eye) sc = this._carSeat(v, seat); else { this._seatLocal(v, seat); seat.y -= SEAT_BUTT; }
      this.model.scale.setScalar(lerp(1, sc, k));
      this.model.position.set(
        lerp(E.sitFrom.x, seat.x, k),
        lerp(E.sitFrom.y, seat.y, k) + Math.sin(k * Math.PI) * 0.1,
        lerp(E.sitFrom.z, seat.z, k));
      this.model.rotation.set(0, lerp(E.sitYaw, 0, k), 0);
      this.seatW = Math.max(this.seatW, k);
      this.position.copy(v.position);
      if (E.t >= 0.38) this._finishEnter(v);
    }
  }

  _finishEnter(v) {
    this._enter = null; this.G.vehicles?.swingDoor?.(null, 0);
    this.vehicle = v;
    this.state = 'car';
    v.driver = 'player';
    v.stopRequested = false;
    this._exitPending = 0;
    this.G.state.mode = 'car';
    this.velocity.set(0, 0, 0);
    this.seatW = 1;
    this.G.events.emit('player:enteredVehicle', { v });
  }

  // Exits land on whatever supports the exit point (street, roof, helipad). In the air (more than 3 m above the support)
  // Gael leaves with the vehicle's velocity and 'player:bailed' {v, height} is emitted (aircraft.js: parachute), except
  // when force is set (death, loading, mission reset).
  exitVehicle(force = false, bail = false) {
    const v = this.vehicle;
    if (!v) return false;
    const W = this.G.world, vy = v.position?.y || 0;
    this._exitPending = 0; this._exitQueued = false;
    if (v.stopRequested && v.driver === 'player') v.stopRequested = false;
    const spd = Math.abs(v.speed || 0);
    v.object?.updateMatrixWorld?.();
    // seat world position (for the slide-out transition)
    const seatW = v.object ? v.object.localToWorld(this._seatLocal(v, new THREE.Vector3())) : v.position.clone();
    // candidate exit points: left door, right door, behind, front, roof-level fallback
    const w = v.width || 1.9, l = v.length || 4.4;
    const D = v.meta?.door;
    const cands = [...(D ? [[D[0], D[2]], [-D[0], D[2]]] : []), [w / 2 + 0.75, 0], [-(w / 2 + 0.75), 0], [0, -(l / 2 + 0.9)], [0, l / 2 + 0.9], [w / 2 + 1.6, 0], [-(w / 2 + 1.6), 0]];
    let best = null;
    const h = v.heading || 0, ch = Math.cos(h), sh = Math.sin(h);
    for (const [lx, lz] of cands) {
      const x = v.position.x + lx * ch + lz * sh;
      const z = v.position.z - lx * sh + lz * ch;
      const c = W?.collideAt?.(x, z, this.radius, vy, !!v.air);
      const moved = c ? Math.hypot(c.x - x, c.z - z) : 0;
      const water = W?.supportAt?.(x, z, vy + 0.5).water;
      if (moved < 0.05 && !water && !this._insideOtherVehicle(x, z, v)) { best = { x, z }; break; }
      if (!best && c) best = { x: c.x, z: c.z, bad: true };
    }
    if (!best || best.bad) {
      const x = v.position.x + (w / 2 + 0.75) * ch, z = v.position.z - (w / 2 + 0.75) * sh;
      const c = W?.collideAt?.(x, z, this.radius, vy, !!v.air);
      best = c ? { x: c.x, z: c.z } : { x, z };
    }
    if (v.boat) { // ashore if there is anything to step on nearby, else into the water beside it
      let dry = null;
      for (let r = w / 2 + 0.8; r < w / 2 + 3.4 && !dry; r += 0.8) for (let k = 0; k < 12 && !dry; k++) {
        const a = h + Math.PI / 2 + k * Math.PI / 6, x = v.position.x + Math.sin(a) * r, z = v.position.z + Math.cos(a) * r;
        if (!W.supportAt(x, z, 0.6, 0.2).water && !W.collideAt(x, z, this.radius, 0).hit) dry = { x, z };
      }
      if (dry) best = dry;
    }
    if (v.driver === 'player') v.driver = null;
    this.G.input?.consume?.('enter');          // the press that takes him out must not put him back in
    this.vehicle = null; this.passenger = null;
    this.G.state.mode = 'foot';
    this._attachModelToSelf();
    const supY = Math.max(0, W?.supportAt?.(best.x, best.z, vy + 0.5).y ?? 0), drop = vy - supY, inAir = drop > 3;
    const py = inAir ? vy : supY;
    this.position.set(best.x, py, best.z);
    this.heading = h;
    this.object.rotation.set(0, h, 0);
    this.velocity.set(0, 0, 0);
    // slide-out offset (world delta from the standing spot to the seat)
    this._exit = { t: 0, from: new THREE.Vector3(seatW.x - best.x, (seatW.y - SEAT_BUTT) - py, seatW.z - best.z) };
    this.seatW = 1;
    this.state = this.alive ? 'exiting' : 'dead';
    this.G.audio?.play?.('door', { position: this.position });
    if (inAir) {
      this._exit = null; this.seatW = 0; this.grounded = false; this.airT = 0;
      if (this.alive) this.state = 'foot';
      if (v.velocity) this.velocity.copy(v.velocity);
      this.velocity.y = v.vy || 0;
      this.onVehicle = null;
      this._bailV = v; this._bailT = 1;       // no collision with the aircraft just left
      if (!force) this.G.events.emit('player:bailed', { v, height: drop });
    } else if (!force && (spd > 9 || (bail && spd > 3)) && this.alive) {
      // bail out of a moving car
      const fx = Math.sin(h), fz = Math.cos(h);
      this.velocity.set(fx * spd * 0.45 + ch * 3, 2.5, fz * spd * 0.45 - sh * 3);
      this._exit = null; this.seatW = 0; this.state = 'foot';
      this.grounded = false;
      this.hitT = 0;
      if (!v.boat) this.damage(Math.min(30, Math.max(0, spd - 3) * 0.9), { type: 'fall' });
      this.G.cameraRig?.shake?.(0.6, 0.4);
    }
    this.G.events.emit('player:exitedVehicle', { v });
    return true;
  }

  _insideOtherVehicle(x, z, except) {
    const list = this.G.vehicles?.list;
    if (!list) return false;
    for (const o of list) {
      if (!o || o === except || !o.position) continue;
      if (Math.hypot(o.position.x - x, o.position.z - z) < (o.radius || 2.2) * 0.8) return true;
    }
    return false;
  }

  // ================================================================ update
  update(dt) {
    const G = this.G;
    const phase = G.state.phase;
    const uiOpen = !!(G.state.uiOpen || G.hud?.shopOpen);
    const canControl = phase === 'playing' && this.alive && !uiOpen && !G.interiors?.busy && !this.pose?.hold;
    if (uiOpen && this.state === 'foot') { this.velocity.x = 0; this.velocity.z = 0; }
    this.invuln = Math.max(0, this.invuln - dt);
    if (!this._aimCtl && canControl) this.isAiming = !!G.input?.held?.('aim') && !this.vehicle && this.state === 'foot';
    if (!this.alive || this.vehicle || this.state !== 'foot') { if (this.isAiming && !this.alive) this.isAiming = false; }

    if (this.state === 'car' && this.vehicle) {
      this._updateInCar(dt, canControl);
    } else if (this.state === 'entering' && this._enter) {
      this._updateEnter(dt, canControl);
    } else {
      this._updateOnFoot(dt, canControl);
    }

    if (this.state !== 'car' && !(this._enter && this._enter.stage === 'sit')) {
      this.object.rotation.y = this.heading;
    }
    this._animate(dt);
    if (this._enter?.stage === 'break' && this._enter.pick && this.model.parent === this.object) { // on one knee at the lock
      const J = this.J, k = clamp(this._enter.t * 4, 0, 1), w = Math.sin(this._enter.t * 9) * 0.03; this.model.position.y -= 0.46 * k; J.lTh.rotation.x = -1.55 * k; J.lKn.rotation.x = 1.6 * k; J.rTh.rotation.x = 0.12 * k; J.rKn.rotation.x = 1.75 * k; J.rAn.rotation.x = 0.7 * k; this.object.updateMatrixWorld(true);
      for (const q of [1, -1]) { _v1.set(q * 0.07 + w * q, 0.86 + w, 0.44); this.object.localToWorld(_v1); this._solveArm(q > 0 ? J.lSh : J.rSh, q > 0 ? J.lEl : J.rEl, 0.29, 0.265, _v1, q * 0.4, k, q > 0 ? 'l' : 'r'); }
    }
    if (this.holding && this.model.parent === this.object) { // both hands under what he carries
      const h = G.physics?.held, J = this.J, w = h ? Math.min(0.26, h.h[0] + 0.02) : 0.2; this.object.updateMatrixWorld(true);
      for (const q of [1, -1]) { _v1.set(q * w, 1.02, 0.34); this.object.localToWorld(_v1); this._solveArm(q > 0 ? J.lSh : J.rSh, q > 0 ? J.lEl : J.rEl, 0.29, 0.265, _v1, q * 0.35, 1, q > 0 ? 'l' : 'r'); }
    }
    // pavements are drawn 15 cm above the physics floor: the figure goes up with them, not the body
    if (this.model.parent === this.object) {
      const up = this.grounded && !this.swimming && G.world ? this._kerbAt(this.position.x, this.position.z, this.position.y) : 0; this._legs(true);
      this._kerb = damp(this._kerb || 0, up, 14, dt); this.model.position.y += this._kerb;
    }
    this.puffs.update(dt);
    this._updateShading();
  }

  _updateShading() {
    const U = this._shU;
    if (!U) return;
    const nf = clamp(this.G.world?.nightFactor ?? (this.G.world?.isNight?.() ? 1 : 0), 0, 1);
    U.uNightLift.value = 0.1 * nf;
    // cool moonlight rim, warmer toward dusk so the silhouette pops against dark streets
    const dusk = nf * (1 - nf) * 4;
    U.uRim.value.setRGB(0.32 + 0.25 * dusk, 0.42, 0.78 - 0.2 * dusk).multiplyScalar((0.075 * nf + 0.022) * (this._fpOff ? 0.25 : 1)); // from the driver's seat the rim light would glare
  }

  // Keeps the root following the car; called again by the camera after vehicles moved.
  syncToVehicle() {
    const v = this.vehicle;
    if (!v || !v.position) return;
    this.position.set(v.position.x, v.position.y || 0, v.position.z);
    this.heading = wrapAngle(v.heading || 0);
    this.object.rotation.y = this.heading;
  }

  // ================================================================ behind the wheel
  // Gael in a car seat, in the space of the sprung body. Seen from outside he sinks into the cushion like the other drivers;
  // from the driver's seat his head joint goes to the eye, so his arms start where they should.
  _carSeat(v, out) {
    const M = v.meta, pas = this.passenger?.pos, bike = v.type === 'bike', fp = !!this._fpOff;
    const e = pas ? _v3.set(pas.x, pas.y + (pas === M.pass ? 0.68 : 0.74), pas.z + (pas === M.pass ? 0.06 : -0.13)) : _v3.set(M.eye[0], M.eye[1], M.eye[2]);
    const sc = bike ? 0.98 : fp ? 0.97 : M.H < 1.3 ? 0.88 : 0.93;
    // height of the eyes over the soles in the seated pose is about 1.70 (upright) to 1.68 (leaning back)
    const y = fp ? e.y - 1.7 * sc : Math.max(e.y + 0.035 - 1.69 * sc, (pas?.y ?? v.seat.y) - 0.9 * sc - 0.06), z = fp ? e.z + 0.05 : bike ? v.seat.z : e.z + 0.05;
    out.set(e.x, y, z); return sc;
  }
  _sitCar(v) {
    this._legs(v.type === 'bike' || !!v.air || !!this._fpOff);
    const m = this.model, B = v.bodyMatrix; m.scale.setScalar(this._carSeat(v, _v4));
    if (B && v.object) { // sprung body relative to the vehicle group the model hangs from
      _m1.copy(v.object.matrixWorld).invert().multiply(B); m.position.copy(_v4).applyMatrix4(_m1); m.quaternion.setFromRotationMatrix(_m1);
    } else { m.position.copy(_v4); m.rotation.set(0, 0, 0); }
  }
  _grip(H, on) { if (H.on === on) return; H.on = on; H.g.visible = on; H.rest.visible = !on; if (!on) { H.ang = null; H.mode = ''; } }

  // Called by vehicles.js after the car has moved and v.bodyMatrix is new. Hands on the wheel: each one holds its spot on the rim
  // while it turns, lets go when the arm would cross and takes a new grip further round, one hand at a time. The right hand also
  // works the gear lever of manual cars, the radio and the horn, and holds the gun out when he shoots.
  poseInVehicle(v, dt) {
    if (v !== this.vehicle || this.model.parent !== v.object || !v.meta?.eye) return;
    this._sitCar(v);
    const L = this._lHand, R = this._rHand, driving = !this.passenger && this.alive && this.model.visible, wp = v.meta.wheelPos;
    if (!driving || !wp || !v.bodyMatrix) { this._grip(L, false); this._grip(R, false); return; }
    const bike = v.type === 'bike', A = v.wheelA || 0, G = this.G;
    // --- what the right hand is busy with
    const D = this._drv || (this._drv = { v: null, shifts: 0, lever: 0, radio: 0, station: null, horn: 0, gun: 0 });
    if (D.v !== v) { D.v = v; D.shifts = v.shifts || 0; D.lever = D.radio = D.horn = D.gun = 0; D.station = G.audio?.stationName; L.ang = R.ang = null; }
    const lever = v.meta.lever || null;
    if ((v.shifts || 0) !== D.shifts) { D.shifts = v.shifts || 0; if (lever && !lever[3] && Math.abs(A) < 0.9 && D.lever <= 0) D.lever = 0.62; }
    if (lever && (v.gear === -1) !== D.rev) { D.rev = v.gear === -1; D.lever = 0.62; }
    const st = G.audio?.stationName; if (st !== D.station) { D.station = st; D.radio = bike ? 0 : 0.75; }
    D.lever -= dt; D.radio -= dt; D.horn = v.hornOn && !bike ? 0.16 : D.horn - dt; D.gun = this.shootT < 1 ? 0.55 : D.gun - dt;
    // --- frames of the body and of the wheel (wheel: +x his left, +y up, +z away)
    _mB.copy(v.bodyMatrix);
    _mW.makeTranslation(wp.x, wp.y, wp.z);
    if (bike) _mW.multiply(_m1.makeRotationX(1.226)).multiply(_m1.makeRotationZ(-A)).multiply(_m1.makeRotationX(-1.226)); else _mW.multiply(_m1.makeRotationX(wp.tilt));
    for (const H of [L, R]) {
      const s = H.side; let task = '';
      if (!bike && s < 0 && Math.abs(A) < 1.3) task = D.gun > 0 ? 'gun' : D.horn > 0 ? 'horn' : D.radio > 0 && v.meta.radioPos ? 'radio' : D.lever > 0 && lever ? 'lever' : '';
      if (bike && s < 0 && D.gun > 0) task = 'gun';
      // target of the hand in body space: _v1 position, _q1 orientation of the grip frame
      if (task === 'gun') {
        const cam = G.camera; cam.getWorldDirection(_v2); _q2.setFromRotationMatrix(_mB).invert(); _v2.applyQuaternion(_q2);
        if (!this._fpOff) _v2.y = clamp(_v2.y, -0.4, 0.4);
        const f = Math.atan2(_v2.x, _v2.z); _v1.set(v.meta.eye[0], v.meta.eye[1], v.meta.eye[2]).addScaledVector(_v2, 0.5); _v1.x -= Math.cos(f) * 0.13; _v1.z += Math.sin(f) * 0.13; _v1.y -= 0.075;
        _e1.set(-Math.asin(clamp(_v2.y, -1, 1)), f, 0, 'YXZ'); _q1.setFromEuler(_e1); // bar upright, fingers forwards
      } else if (task === 'horn') { _v1.set(0.02, 0.035, -0.075); _q1.setFromEuler(_e1.set(0.35, 0, 0.9)); _v1.applyMatrix4(_mW); _q2.setFromRotationMatrix(_mW); _q1.premultiply(_q2); }
      else if (task === 'radio') { const p = v.meta.radioPos; _v1.set(p.x + 0.055, p.y - 0.012, p.z - 0.05); _q1.setFromEuler(_e1.set(0.5, 0.35, 1.15)); }
      else if (task === 'lever') { const k = Math.sin(clamp(1 - D.lever / 0.62, 0, 1) * Math.PI); _v1.set(lever[0], lever[1] + 0.012, lever[2] + 0.035 * k * (v.gear % 2 ? 1 : -1)); _q1.setFromEuler(_e1.set(0.25, 0.25, 1.35)); }
      else if (bike) {
        _v1.set(s * (wp.r - 0.05), 0, 0).applyMatrix4(_mW);
        // bar runs sideways: thumb inwards, palm behind it
        _m1.set(0, -s, 0, 0, s * 0.35, 0, 0.94, 0, -s * 0.94, 0, 0.35, 0, 0, 0, 0, 1); _q1.setFromRotationMatrix(_m1); _q2.setFromRotationMatrix(_mW); _q1.premultiply(_q2);
      } else {
        // angle on the rim, 0 = his left, growing upwards; a hand keeps `ang` (angle on the wheel) while it holds
        const home = 0.28, lo = -0.85, hi = 1.2, sp = (a) => (s > 0 ? a : Math.PI - a); // same numbers for both hands, mirrored
        const rot = -A, own = (H.ang ?? home) + s * rot, other = s > 0 ? R : L; let a = own;
        if (H.ang === null) { H.ang = home - s * rot; a = home; }
        else if (H.t >= 1 && other.t >= 1) {
          const cross = own > hi || own < lo, idle = Math.abs(own - home) > 0.12 && Math.abs(A) < 0.12 && (H.idle = (H.idle || 0) + dt) > 0.35;
          if (cross || idle) { const to = idle && !cross ? home : own > hi ? lo + 0.35 : hi - 0.35; H.ang = to - s * rot; a = to; this._regrip(H, 0.2); H.idle = 0; }
        }
        if (Math.abs(A) >= 0.12) H.idle = 0;
        a = (H.ang + s * rot);
        if (a > hi + 0.12 || a < lo - 0.12) { a = clamp(a, lo - 0.12, hi + 0.12); H.ang = a - s * rot; } // the rim slides through his fingers
        a = sp(a);
        _v1.set(Math.cos(a) * wp.r, Math.sin(a) * wp.r, 0).applyMatrix4(_mW);
        _q1.setFromAxisAngle(_v2.set(0, 0, 1), s > 0 ? a : a - Math.PI); _q2.setFromRotationMatrix(_mW); _q1.premultiply(_q2);
      }
      if (H.mode !== task) { if (H.on) this._regrip(H, task === 'horn' ? 0.09 : 0.17); H.mode = task; }
      // blend from the last place, lifting the hand off a little on the way
      if (H.t < 1 && H.on) {
        H.t = Math.min(1, H.t + dt / H.dur); const k = easeInOut(H.t);
        _v2.copy(_v1); _v1.lerpVectors(H.p0, _v2, k); const d = H.p0.distanceTo(_v2), up = Math.sin(k * Math.PI) * Math.min(0.055, d * 0.4); _v1.z -= up; _v1.y += up * 0.3;
        _q1.slerp(_q2.copy(H.q0), 1 - k);
      } else H.t = 1;
      H.pos.copy(_v1); H.q.copy(_q1); this._grip(H, true); if (H.mode === '' && task) H.mode = task;
    }
    // --- arms: the wrists go where the grips need them
    this.model.updateWorldMatrix(true, true);
    _mI.copy(this.model.matrixWorld).invert();
    for (const H of [L, R]) {
      _m1.compose(H.pos, H.q, _v2.set(1, 1, 1)).premultiply(_mB);          // grip frame in the world
      const w = _v1.set(GRIP_WRIST[0] * H.side, GRIP_WRIST[1], GRIP_WRIST[2]).applyMatrix4(_m1), k = H.side > 0 ? 'l' : 'r';
      this._solveArm(this.J[k + 'Sh'], this.J[k + 'El'], 0.29, 0.265, w, H.side * (bike ? 0.55 : 0.34), 1, k);
      // out of reach (wide wheels, long levers): bring the grip back to where the wrist got to
      this.J[k + 'Sh'].updateWorldMatrix(true, true); _v2.setFromMatrixPosition(this.J[k + 'Wr'].matrixWorld).sub(w);
      if (_v2.lengthSq() < 0.09) { _m1.elements[12] += _v2.x; _m1.elements[13] += _v2.y; _m1.elements[14] += _v2.z; }
      H.gap = _v2.length(); H.g.matrix.multiplyMatrices(_mI, _m1); H.g.matrixWorldNeedsUpdate = true;
    }
    // the gun in his hand, drawn only while he fires from the seat
    if (R.mode === 'gun') { this.J.rWr.updateWorldMatrix(true, false); this.G.camera.getWorldDirection(_v2); this._orientWeaponHand(_v2, 1); } else if (D.gunOn) this.weaponHand.quaternion.copy(this._whRest);
    D.gunOn = R.mode === 'gun';
  }
  _regrip(H, dur) { H.p0.copy(H.pos); H.q0.copy(H.q); H.t = 0; H.dur = dur; }

  _updateInCar(dt, canControl) {
    const v = this.vehicle;
    if (!v || !v.object || v.wrecked && v.exploded) { this.exitVehicle(true); return; }
    this.syncToVehicle();
    this.speed = Math.abs(v.speed || 0);
    this.velocity.copy(v.velocity || _v1.set(0, 0, 0));
    this.seatW = 1;
    if (this.model.parent !== v.object) { v.object.add(this.model); }
    if (v.meta?.eye) this._sitCar(v);
    else { const seat = this._seatLocal(v, _v2); this.model.position.set(seat.x, seat.y - SEAT_BUTT, seat.z); this.model.rotation.set(0, 0, 0); this.model.scale.setScalar(1); }
    const input = this.G.input;
    if (this.passenger) {
      const L = this.passenger.canLeave;
      if (L && canControl && input?.action?.('enter')) {
        const high = v.position.y - (this.G.world?.supportAt?.(v.position.x, v.position.z, v.position.y).y ?? 0) > 6;
        if (L === true || high) this.exitVehicle(false, true);
      }
      return;
    }
    if (this._exitQueued) { this._exitQueued = false; if (canControl) { this.exitVehicle(); return; } }
    const spd = Math.abs(v.speed || 0);
    if (canControl && input?.action?.('enter')) {
      if (this._exitPending > 0) { this.exitVehicle(false, true); return; }      // second tap: jump out
      if (v.air) { this.exitVehicle(false, true); return; }                     // aircraft: step out / jump
      if (spd < 0.6 || spd > 9) { this.exitVehicle(); return; }                 // stopped, or bail at speed
      this._exitPending = 3;                                                     // brake to a stop first
      v.stopRequested = true;
      this.G.hud?.help?.('Frenando para bajar… (pulsa F otra vez para saltar)', 1600);
    }
    if (this._exitPending > 0) {
      this._exitPending -= dt;
      if (canControl && input?.action?.('accelerate')) { this._exitPending = 0; v.stopRequested = false; return; }
      // brake the car ourselves too (works whether or not the vehicle module honours stopRequested)
      const k = Math.exp(-3.2 * dt);
      if (v.velocity) { v.velocity.x *= k; v.velocity.z *= k; }
      if (Number.isFinite(v.speed)) v.speed *= k;
      if (spd < 0.6 || this._exitPending <= 0) this.exitVehicle();
    }
  }

  _updateOnFoot(dt, canControl) {
    const G = this.G, input = G.input, world = G.world;
    const alive = this.alive;
    // ---------- exit transition
    if (this._exit) {
      this._exit.t += dt;
      const k = clamp(this._exit.t / 0.32, 0, 1);
      this.seatW = 1 - easeInOut(k);
      if (k >= 1) { this._exit = null; if (this.state === 'exiting') this.state = alive ? 'foot' : 'dead'; }
    } else if (this.state === 'exiting') this.state = alive ? 'foot' : 'dead';

    // ---------- desired velocity
    let ax = 0, ay = 0;
    if (canControl && this.state === 'foot') { const a = input.axis(); ax = a.x; ay = a.y; }
    const mag = Math.min(1, Math.hypot(ax, ay));
    const yaw = G.cameraRig?.yaw ?? this.heading;
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    const rx = -Math.cos(yaw), rz = Math.sin(yaw);
    let mx = fx * ay + rx * ax, mz = fz * ay + rz * ax;
    const ml = Math.hypot(mx, mz);
    if (ml > 1e-4) { mx /= ml; mz /= ml; }

    if (canControl && (input.pressed?.('CapsLock') || input.pressed?.('AltLeft'))) this.walkMode = !this.walkMode;
    const sprintHeld = canControl && !this.tired && !this.holding && input.held?.('sprint');
    let maxSpeed = RUN;
    if (this.walkMode || (mag > 0 && mag < 0.45)) maxSpeed = WALK;
    if (sprintHeld && !this.isAiming) maxSpeed = SPRINT;
    if (this.isAiming) maxSpeed = sprintHeld ? AIM_RUN + 1 : AIM_RUN;
    if (this.punch.t < 1) maxSpeed = Math.min(maxSpeed, 1.2);
    if (this.throwT < 1) maxSpeed = Math.min(maxSpeed, AIM_RUN);
    if (this.climb) maxSpeed = 0;
    if (this.swimming) maxSpeed = sprintHeld ? SWIM * 1.5 : SWIM;
    if (!alive || this.state !== 'foot' || this.reloadT < 1 && this.isAiming) maxSpeed = this.reloadT < 1 ? Math.min(maxSpeed, AIM_RUN) : 0;
    if (!alive) maxSpeed = 0;
    this.isSprinting = maxSpeed === SPRINT && mag > 0.5;

    const tvx = mx * maxSpeed * (mag > 0 ? Math.max(mag, maxSpeed === WALK ? 1 : 0) : 0);
    const tvz = mz * maxSpeed * (mag > 0 ? Math.max(mag, maxSpeed === WALK ? 1 : 0) : 0);
    // 180° plant / skid turn when reversing direction at run speed
    this.skidT = Math.max(0, this.skidT - dt);
    const curSp = Math.hypot(this.velocity.x, this.velocity.z);
    if (alive && this.state === 'foot' && this.grounded && !this.swimming && !this.isAiming && this.skidT <= 0 && curSp > 4.6 && mag > 0.5) {
      const dot = (this.velocity.x * mx + this.velocity.z * mz) / curSp;
      if (dot < -0.7) {
        this.skidT = 0.34;
        this.skidDir = Math.atan2(mx, mz);
        this.puffs.emit(this.position.x, this.position.y + 0.05, this.position.z, 6, 1.4, 0.35, 0.78, 0.72, 0.64, 0.38, 0.6);
        this.G.audio?.play?.('step', { position: this.position, volume: 0.5, pitch: 0.7 });
      }
    }
    let accel = this.grounded || this.swimming ? (mag > 0 ? 11 : 13) : 1.8;
    if (this.skidT > 0.12) accel = 16;
    // jumped out of an aircraft: he keeps its speed, the air brakes him slowly and he can steer a little
    const sky = this.airPose === 'fall' && !this.grounded && !this.swimming && !this.motion;
    if (sky) { accel = 0.2; this.velocity.x += mx * mag * 7 * dt; this.velocity.z += mz * mag * 7 * dt; }
    const skidHold = this.skidT > 0.16 ? 0.15 : 1;          // plant first, then push off
    this.velocity.x = damp(this.velocity.x, tvx * skidHold, accel, dt);
    this.velocity.z = damp(this.velocity.z, tvz * skidHold, accel, dt);

    // punch lunge
    if (this.punch.t < 0.5 && alive) {
      const k = Math.sin(this.punch.t / 0.5 * Math.PI) * 1.6;
      this.velocity.x += Math.sin(this.heading) * k * dt * 10;
      this.velocity.z += Math.cos(this.heading) * k * dt * 10;
    }

    // ---------- facing
    const prevHeading = this.heading;
    if (alive && this.state === 'foot') {
      if (this.climb) { /* scripted */ }
      else if (this.isAiming) this.heading = dampAngle(this.heading, yaw, 18, dt);
      else if (this.skidT > 0) this.heading = dampAngle(this.heading, this.skidDir, this.skidT > 0.16 ? 4 : 16, dt);
      else if (ml > 1e-4 && mag > 0.05) {
        const sp = Math.hypot(this.velocity.x, this.velocity.z);
        const target = Math.atan2(mx, mz);
        this.heading = dampAngle(this.heading, target, sp > 6.5 ? 7 : 11, dt);
      }
      this.heading = wrapAngle(this.heading);
    }
    this.turnRate = damp(this.turnRate, wrapAngle(this.heading - prevHeading) / Math.max(dt, 1e-4), 8, dt);

    // ---------- jump / gravity
    if (this.climb) this._updateClimb(dt);
    else if (canControl && this.state === 'foot' && this.grounded && !this.swimming && input.action('jump') && this.punch.t >= 1 && !this._tryClimb(mag)) {
      this.velocity.y = JUMP_V;
      this.grounded = false;
      this.airT = 0;
      this._jumped = true;
      this.puffs.emit(this.position.x, this.position.y + 0.05, this.position.z, 5, 1.2, 0.4, 0.78, 0.72, 0.62, 0.35, 0.6);
    }
    // ---------- punch input fallback (when the combat module doesn't drive melee)
    if (canControl && this.state === 'foot' && !this.swimming && (!G.combat?.current || G.combat.current === 'fist') && !this._combatOwnsMelee()) {
      if (input.action('fire')) this._startPunch();
    }
    if (this.punch.queued && this.punch.t >= 0.55) this._startPunch();

    // ---------- external motion (parachute, ladders...): this.motion = { update(dt, player, canControl), onLand?(impact) }.
    // update() sets velocity (y included) and heading; return false to end it. Collisions and landing stay here.
    let ext = false;
    if (this.motion) {
      try { ext = this.motion.update(dt, this, canControl) !== false; } catch (e) { console.error('[player motion]', e); }
      if (!ext) this.motion = null;
    }
    if (this._bailT > 0) this._bailT -= dt; else this._bailV = null;

    // ---------- integrate
    if (this.climb) { this.speed = 0; this._finishOnFoot(dt, canControl); return; }
    // standing on a (moving) car roof: ride along
    const ride = this.onVehicle;
    if (ride && ride.velocity && this.grounded) { this.position.x += ride.velocity.x * dt; this.position.z += ride.velocity.z * dt; }
    const nx = this.position.x + this.velocity.x * dt;
    const nz = this.position.z + this.velocity.z * dt;
    let px = nx, pz = nz;
    // world colliders (low ones can be stepped/jumped over)
    const feet = this.position.y;
    // in the air (parachute, bail-out): the invisible map limits do not apply; landing outside is handled below
    const aloft = !this.grounded && !this.swimming && !world?.space && (!!this.motion || feet - (this.supportY || 0) > 3);
    const c = world?.collideCircle?.(px, pz, this.radius, feet + 0.45, feet + 1.8, aloft || !!world?.inBounds && !world.inBounds(this.position.x, this.position.z, 2));
    if (c) {
      if (c.hit) {
        // remove velocity into the wall
        const vn = this.velocity.x * c.nx + this.velocity.z * c.nz;
        if (vn < 0) { this.velocity.x -= c.nx * vn; this.velocity.z -= c.nz * vn; }
      }
      px = c.x; pz = c.z;
    }
    // vehicles
    const vp = this._collideVehicles(px, pz, dt);
    px = vp.x; pz = vp.z;
    // pedestrians (soft)
    const peds = G.npcs?.list;
    if (peds && peds.length) {
      for (let i = 0; i < peds.length; i++) {
        const n = peds[i];
        if (!n || !n.alive || !n.position || Math.abs(n.position.y - feet) > 1.8) continue;
        const dx = px - n.position.x, dz = pz - n.position.z;
        const rr = this.radius + (n.radius || 0.35);
        const d2 = dx * dx + dz * dz;
        if (d2 < rr * rr && d2 > 1e-6) { const d = Math.sqrt(d2), push = (rr - d) * 0.5; px += dx / d * push; pz += dz / d * push; }
      }
    }
    const outside = !!world?.inBounds && !world.inBounds(px, pz, 2);
    if (outside && !aloft && !this._stray && !this.swimming && !world.supportAt(px, pz, feet).water) {   // (at sea the current takes care of him, below)
      // a step over the edge is just clamped; far outside (landed on the hills) he is brought back
      const qx = world.clampX(px), qz = world.clampZ(pz);
      // (next to the aircraft that brought him he may stretch his legs)
      const near = G.aircraft?.list?.some?.((v) => !v.exploded && !v.sinking && Math.hypot(v.position.x - px, v.position.z - pz) < 26);
      if (near) { if (this._outV !== 1) { this._outV = 1; G.hud?.help?.('Fuera de la ciudad: no te alejes de tu aparato', 4200); } }
      else if (Math.hypot(qx - px, qz - pz) < 3) { px = qx; pz = qz; } else this._stray = 1e-3;
    }
    if (!outside) this._outV = 0;
    if (this._stray && this._strayStep(dt)) return;
    this.position.x = px; this.position.z = pz;

    // ---------- ground / water
    // support is searched from the previous feet height, so a fast fall cannot tunnel through a thin floor
    const sup = world?.supportAt?.(px, pz, feet, this.radius * 0.7);
    const water = !!sup?.water;
    let groundY = sup ? sup.y : 0;
    const roof = this._vehicleTop(px, pz, feet);
    this.onVehicle = roof.v && roof.y >= groundY - 0.01 ? roof.v : null;
    if (roof.v) groundY = Math.max(groundY, roof.y);
    const swimY = WATER_Y - 1.32;
    if (water) {
      if (!this.swimming && this.position.y <= 0.3) {
        this.swimming = true; this.grounded = false;
        this.G.audio?.play?.('splash', { position: this.position, volume: 0.8 });
        this.puffs.emit(px, WATER_Y + 0.05, pz, 12, 2.2, 2.6, 0.9, 0.97, 1.0, 0.28, 0.8);
      }
    }
    if (this.swimming) {
      if (!water) {
        // climb out
        this.swimming = false; this._adrift = 0;
        this.position.y = Math.max(this.position.y, groundY - 0.4);
        this.velocity.y = 3.5;
        this.grounded = false;
      } else {
        this.velocity.y = 0;
        this.position.y = damp(this.position.y, swimY + Math.sin(G.time.t * 2.2) * 0.04 + this.swimMoveW * 0.32, 4, dt);
        this.grounded = false;
        // ripples
        if (this.speed > 0.6 && Math.random() < dt * 6) this.puffs.emit(px - Math.sin(this.heading) * 0.5, WATER_Y + 0.03, pz - Math.cos(this.heading) * 0.5, 1, 0.5, 0.25, 0.9, 0.97, 1, 0.22, 0.6);
        // too far out: the current returns you to the beach
        if (world && (px > world.bounds.x1 - 15 || !world.inBounds(px, pz, 10))) this._adrift = Math.max(this._adrift || 0, 1e-3);
        // first the splash and a few strokes, then a fade to the nearest shore
        if (this._adrift) {
          const t0 = this._adrift; this._adrift += dt;
          if (t0 < 2 && this._adrift >= 2 && alive) { this.G.hud?.notify?.('La corriente te arrastra de vuelta a la orilla', 2800); }
          if (t0 < 2.6 && this._adrift >= 2.6 && alive) this.G.fade?.(1, 0.6);
          if (this._adrift >= 3.3) { this._adrift = 0; if (alive) { const b = this._shoreAt(pz); this.respawnKeep(b.x, b.z); this.G.fade?.(0, 0.8); return; } }
        }
      }
    }
    if (!this.swimming) {
      if (!ext) this.velocity.y = Math.max(-55, this.velocity.y - GRAVITY * dt);
      this.position.y += this.velocity.y * dt;
      // coming down out of the air he lands as soon as he enters the step band below: waiting for the exact ground level would let the
      // snap branch swallow the impact (no fall damage, a parachute that never ends), depending on where the frames fall
      const lands = !this.grounded && this.velocity.y <= 0 && this.position.y <= groundY + 0.25 && (this.velocity.y < -3 || !!this.motion);
      if (this.position.y <= groundY || lands) {
        if (!this.grounded) {
          const impact = -this.velocity.y;
          if (impact > 3) {
            this.land = clamp(impact / 12, 0.25, 1);
            this.G.audio?.play?.('step', { position: this.position, volume: 0.6 });
            this.puffs.emit(px, groundY + 0.05, pz, 6, 1.6, 0.5, 0.78, 0.72, 0.62, 0.4, 0.7);
          }
          if (impact > 16 && alive) this.damage((impact - 16) * 6, { type: 'fall' });
          if (this.motion) { const m = this.motion; this.motion = null; try { m.onLand?.(impact); } catch (e) { console.error('[player motion]', e); } }
        }
        this.position.y = groundY;
        this.velocity.y = 0;
        this.grounded = true;
        this.airT = 0;
      } else if (this.position.y > groundY + 0.25 + (this.grounded ? this.speed * dt * 0.7 : 0) || this.velocity.y > 0) {
        this.grounded = false;
        this.airT += dt;
      } else {
        // small step down (e.g. off a curb-height collider) — snap
        this.position.y = this.position.y - groundY < 0.02 + this.speed * dt * 0.7 ? groundY : damp(this.position.y, groundY, 20, dt); this.velocity.y = 0; // down a slope he keeps to the ground
        this.grounded = true;
      }
    }

    this.speed = Math.hypot(this.velocity.x, this.velocity.z);
    // height above the support (HUD, camera, parachute offer)
    this.supportY = groundY;
    if (this.grounded && alive && !world?.space && this.position.y - this._landY(px, pz) < 1.7 && !outside) {
      const S = this._safe || (this._safe = { x: 0, z: 0, heading: 0 }); S.x = px; S.z = pz; S.heading = this.heading;
    }
    this._finishOnFoot(dt, canControl);
  }

  _finishOnFoot(dt, canControl) {
    const G = this.G, input = G.input;
    // ---------- vehicle enter
    if (canControl && this.state === 'foot' && !this.climb && !this.motion && !G.world?.space && (this.grounded || this.swimming || this.airPose !== 'fall' && !(G.aircraft?.pack > 0) && this.position.y - this.supportY < 2)) {
      const near = G.vehicles?.nearest?.(this.position, this.swimming ? 4.5 : 3.5, (v) => (!this.swimming || v.boat) && !v.wrecked && v.driver !== 'player' && v.driver !== 'script' && (!v.net || v.driver)) || null;
      this.nearVehicle = near;
      this._helpCooldown -= dt;
      if (near && near !== this._helpVeh && this._helpCooldown <= 0) {
        this._helpVeh = near; this._helpCooldown = 6;
        G.hud?.help?.(near.net ? `Pulsa F para subir con ${near.net.name}` : near.boat ? 'Pulsa F para subir a la embarcación' : near.driver === 'ai' || near.driver === 'police' ? 'Pulsa F para sacar al conductor y robar el vehículo' : G.vehicles.shut?.(near) ? (near.meta?.bike ? 'Pulsa [G] para hacerle el puente a la moto' : 'Cerrado. {[F]} romper el cristal · {[G]} forzar la cerradura sin ruido') : 'Pulsa F para entrar al vehículo', 3600);
      }
      if (!near) this._helpVeh = null;
      if (near && input.action('enter')) this.enterVehicle(near);
      else if (near && !this.holding && G.vehicles.shut?.(near) && input.action('interact')) { input.consume('interact'); this.enterVehicle(near, { pick: true }); }
    } else this.nearVehicle = null;
  }

  _combatOwnsMelee() {
    // The combat module is expected to call playAnim('punch'); if it's a stub
    // (no hitscan/melee implementation) the player punches on its own.
    const c = this.G.combat;
    return !!(c && (c.hitscan || c.melee || c.fire));
  }

  // He is standing far outside the map: short fade and back to the nearest street. Returns true once he has been moved.
  _strayStep(dt) {
    const G = this.G, W = G.world, first = this._stray < 0.01;
    this._stray += dt;
    if (first && this.alive) { G.fade?.(1, 0.5); G.hud?.notify?.('Una furgoneta de forestales te acerca a la ciudad', 3200); }
    if (this._stray < 0.7) return false;
    this._stray = 0;
    if (!this.alive) return false;                 // the death flow owns the fade and the respawn
    const n = W.nearestNode?.(W.clampX(this.position.x, 20), W.clampZ(this.position.z, 20)) || W.spawn, s = W.randomSidewalkPoint?.(n, 60) || n;
    this.teleport(s.x, 0, s.z, s.heading ?? 0);
    G.fade?.(0, 0.6);
    return true;
  }
  // dry, free ground on the coast at the same latitude (or the closest one that has any)
  _shoreAt(z) {
    const W = this.G.world, B = W.bounds, z0 = clamp(z, B.z0 + 40, Math.min(B.z1 - 40, 930));
    for (let k = 0; k < 24; k++) {
      const q = clamp(z0 + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 12, B.z0 + 40, B.z1 - 40);
      for (let x = B.x1 - 20; x > 360; x -= 2) {
        const s = W.supportAt(x, q, 1.5, 0.3); if (s.water) continue;
        if (s.y < 0.6 && !W.supportAt(x - 3, q, 1.5, 0.3).water && !W.collideAt(x - 3, q, 0.5, 0).hit) return { x: x - 3, z: q };
        break; // a quay or a wall: try another latitude
      }
    }
    return W.places?.beach || { x: 432, z: 150 };
  }
  respawnKeep(x, z) { this.teleport(x, 0, z); }
  // Instant move on foot (interiors, lifts, missions). Always call it under a fade.
  teleport(x, y, z, heading = this.heading) {
    if (this._enter) this._cancelEnter();
    if (this.vehicle) this.exitVehicle(true);
    this._exit = null; this._stray = 0; this._adrift = 0; if (this.state === 'exiting') { this.state = 'foot'; this.seatW = 0; }
    this.position.set(x, y, z); this.velocity.set(0, 0, 0);
    this.heading = wrapAngle(heading); this.object.rotation.y = this.heading;
    this.swimming = false; this.grounded = true; this.climb = null; this.motion = null; this.onVehicle = null; this.supportY = y;
    this.G.cameraRig?.snapBehind?.();
  }

  _vehH(v) { return v.height || (v.type === 'truck' || v.type === 'van' ? 2.5 : v.type === 'bike' ? 1.1 : 1.45); }

  // roof height of a vehicle under (x,z) when the feet are near/above it
  _vehicleTop(x, z, feet) {
    const out = this._vt || (this._vt = { y: 0, v: null });
    out.y = 0; out.v = null;
    const list = this.G.vehicles?.list;
    if (!list) return out;
    for (let i = 0; i < list.length; i++) {
      const v = list[i];
      if (!v || !v.position || v === this.vehicle || v === this._bailV || v.type === 'bike' || v.sinking) continue;
      const dx = x - v.position.x, dz = z - v.position.z;
      if (dx * dx + dz * dz > 16) continue;
      const top = (v.position.y || 0) + this._vehH(v);
      if (feet < top - 0.45) continue;
      const h = v.heading || 0, ch = Math.cos(h), sh = Math.sin(h);
      const lx = dx * ch - dz * sh, lz = dx * sh + dz * ch;
      if (Math.abs(lx) < (v.width || 1.9) / 2 - 0.08 && Math.abs(lz) < (v.length || 4.4) / 2 - 0.15 && top > out.y) { out.y = top; out.v = v; }
    }
    return out;
  }

  // Jump pressed in front of a waist/chest-high obstacle: vault over it or climb on top (cars too).
  _tryClimb(mag) {
    const W = this.G.world;
    const h = this.heading, fx = Math.sin(h), fz = Math.cos(h);
    const px = this.position.x, pz = this.position.z, feet = this.position.y;
    if (mag < 0.2 && this.speed < 0.5) return false;
    let best = null;
    const reach = 0.75 + this.radius;
    // static low colliders
    if (W?._cellsAround) {
      try {
        W._cellsAround(px + fx * 0.8, pz + fz * 0.8, 1.2, (c) => {
          const rel = c.h - feet;
          if (rel < 0.5 || rel > 1.75 || c.walk === false || (c.h > 1.6 && feet < 1.2 && !c.walk)) return; // from the street only low tops
          // 2D slab along the facing ray
          let t0 = 0, t1 = 6;
          const sl = (o, d, mn, mx) => { if (Math.abs(d) < 1e-6) return o >= mn && o <= mx; let a = (mn - o) / d, b = (mx - o) / d; if (a > b) { const tt = a; a = b; b = tt; } t0 = Math.max(t0, a); t1 = Math.min(t1, b); return t0 <= t1; };
          if (!sl(px, fx, c.minX, c.maxX) || !sl(pz, fz, c.minZ, c.maxZ)) return;
          if (t0 > reach) return;
          if (!best || t0 < best.t0) best = { t0, t1, top: c.h, rel };
        });
      } catch (e) { return false; }
    }
    // vehicles (climb onto the roof / hood)
    const list = this.G.vehicles?.list;
    if (list) for (const v of list) {
      if (!v || !v.position || v === this.vehicle || v.wrecked && v.exploded || v.type === 'bike') continue;
      const dx = px - v.position.x, dz = pz - v.position.z;
      if (dx * dx + dz * dz > 25) continue;
      const top = (v.position.y || 0) + this._vehH(v), rel = top - feet;
      if (rel < 0.5 || rel > 1.75 || Math.abs(v.speed || 0) > 3) continue;
      const vh = v.heading || 0, ch = Math.cos(vh), sh = Math.sin(vh);
      const lox = dx * ch - dz * sh, loz = dx * sh + dz * ch, ldx = fx * ch - fz * sh, ldz = fx * sh + fz * ch;
      let t0 = 0, t1 = 6;
      const sl = (o, d, mn, mx) => { if (Math.abs(d) < 1e-6) return o >= mn && o <= mx; let a = (mn - o) / d, b = (mx - o) / d; if (a > b) { const tt = a; a = b; b = tt; } t0 = Math.max(t0, a); t1 = Math.min(t1, b); return t0 <= t1; };
      const hw = (v.width || 1.9) / 2, hl = (v.length || 4.4) / 2;
      if (!sl(lox, ldx, -hw, hw) || !sl(loz, ldz, -hl, hl)) continue;
      if (t0 > reach) continue;
      if (!best || t0 < best.t0) best = { t0, t1: t0 + 0.5, top, rel, v, onTop: true };
    }
    if (!best) return false;
    const depth = best.t1 - best.t0;
    let tx, tz, ty, vault = false;
    if (!best.onTop && best.rel < 1.3 && depth < 1.1) {
      // vault: land on the far side if it's free
      const d = best.t1 + this.radius + 0.25;
      tx = px + fx * d; tz = pz + fz * d; const s2 = W?.supportAt?.(tx, tz, feet); ty = s2?.y ?? 0;
      const c = W?.collideCircle?.(tx, tz, this.radius, ty + 0.45);
      if (c && (Math.hypot(c.x - tx, c.z - tz) > 0.05 || s2.water)) vault = false; else vault = true;
    }
    if (!vault) {
      const d = best.t0 + Math.min(0.5, Math.max(0.25, depth * 0.5));
      tx = px + fx * d; tz = pz + fz * d; ty = best.top;
    }
    const dur = vault ? 0.55 : 0.42 + best.rel * 0.2;
    this.climb = { t: 0, dur, vault, fx: px, fz: pz, fy: feet, tx, tz, ty, peak: Math.max(feet, best.top) + (vault ? 0.25 : 0.05), v: best.v || null, top: best.top };
    this.velocity.set(0, 0, 0);
    this.grounded = false;
    this.G.audio?.play?.('step', { position: this.position, volume: 0.5, pitch: 0.8 });
    return true;
  }

  _updateClimb(dt) {
    const C = this.climb;
    C.t += dt;
    const k = clamp(C.t / C.dur, 0, 1);
    // horizontal: slow start (hands plant), quick finish; vertical: up to the top early
    const kh = C.vault ? easeInOut(k) : smoothstep(0.35, 1, k);
    const up = C.vault ? Math.sin(Math.min(1, k * 1.15) * Math.PI) : easeOut(clamp(k / 0.7, 0, 1));
    let x = lerp(C.fx, C.tx, kh), z = lerp(C.fz, C.tz, kh);
    if (C.v && C.v.velocity) { C.fx += C.v.velocity.x * dt; C.fz += C.v.velocity.z * dt; C.tx += C.v.velocity.x * dt; C.tz += C.v.velocity.z * dt; }
    let y;
    if (C.vault) { const base = lerp(C.fy, C.ty, k); y = base + (C.peak - base) * up; }
    else y = lerp(C.fy, C.ty, up);
    this.position.set(x, y, z);
    this.climbK = k;
    if (k >= 1) {
      this.position.set(C.tx, C.ty, C.tz);
      this.climb = null; this.climbK = 0;
      this.grounded = true; this.velocity.set(0, 0, 0);
      this.land = 0.35;
      this.G.audio?.play?.('step', { position: this.position, volume: 0.55 });
    }
  }

  _collideVehicles(px, pz, dt) {
    const out = this._cv || (this._cv = { x: 0, z: 0 });
    out.x = px; out.z = pz;
    const list = this.G.vehicles?.list;
    if (!list || !list.length) return out;
    const r = this.radius;
    for (let i = 0; i < list.length; i++) {
      const v = list[i];
      if (!v || !v.position || v === this.vehicle || (this._enter && this._enter.v === v)) continue;
      const dx = out.x - v.position.x, dz = out.z - v.position.z;
      const br = (v.radius || 2.2) + r + 0.5;
      if (dx * dx + dz * dz > br * br) continue;
      const top = (v.position.y || 0) + this._vehH(v);
      if (this.position.y > top - 0.4 || (v.position.y || 0) > this.position.y + 1.8 || v === this._bailV) continue; // on / above the roof, or passing overhead
      const h = v.heading || 0, ch = Math.cos(h), sh = Math.sin(h);
      // local: x lateral, z forward
      const lx = dx * ch - dz * sh;
      const lz = dx * sh + dz * ch;
      const hw = (v.width || 1.9) / 2 + r, hl = (v.length || 4.4) / 2 + r;
      if (Math.abs(lx) >= hw || Math.abs(lz) >= hl) continue;
      const penX = hw - Math.abs(lx), penZ = hl - Math.abs(lz);
      let nlx = 0, nlz = 0, pen;
      if (penX < penZ) { nlx = Math.sign(lx) || 1; pen = penX; } else { nlz = Math.sign(lz) || 1; pen = penZ; }
      // back to world
      const nwx = nlx * ch + nlz * sh, nwz = -nlx * sh + nlz * ch;
      out.x += nwx * pen; out.z += nwz * pen;
      // getting hit by a moving car
      const vv = v.velocity, vs = vv ? (vv.x * nwx + vv.z * nwz) : (v.speed || 0) * (Math.sin(h) * nwx + Math.cos(h) * nwz);
      const vmag = vv ? Math.hypot(vv.x, vv.z) : Math.abs(v.speed || 0);
      if (vs > 5 && vmag > 5 && this.alive && !this.swimming && (this._carHitCd || 0) <= 0) {
        this._carHitCd = 0.8;
        const dmg = Math.min(120, (vmag - 4) * 4.5);
        this.velocity.x = nwx * vmag * 0.8; this.velocity.z = nwz * vmag * 0.8; this.velocity.y = Math.min(7, 2 + vmag * 0.2);
        this.grounded = false;
        this.G.audio?.play?.('crash', { position: this.position, volume: 0.6 });
        this.damage(dmg, { type: 'vehicle', position: v.position, vehicle: v });
        if (v.driver === 'player') { /* no-op: the player can't hit themselves */ }
      } else {
        const vn = this.velocity.x * nwx + this.velocity.z * nwz;
        if (vn < 0) { this.velocity.x -= nwx * vn; this.velocity.z -= nwz * vn; }
      }
    }
    this._carHitCd = Math.max(0, (this._carHitCd || 0) - dt);
    return out;
  }

  // ================================================================ animation
  _resetPose(P) {
    P.hy = 0; P.hx = 0; P.hyaw = 0; P.hz = 0;
    P.sx = 0; P.sy = 0; P.sz = 0;
    P.cx = 0; P.cy = 0; P.cz = 0;
    P.nx = 0; P.ny = 0;
    P.hdx = 0; P.hdy = 0; P.hdz = 0;
    P.lsx = 0; P.lsy = 0; P.lsz = 0.08; P.lex = -0.15; P.lwx = 0; P.lwz = 0;
    P.rsx = 0; P.rsy = 0; P.rsz = -0.08; P.rex = -0.15; P.rwx = 0; P.rwz = 0;
    P.ltx = 0; P.lty = 0; P.ltz = 0.02; P.lkx = 0; P.lax = 0;
    P.rtx = 0; P.rty = 0; P.rtz = -0.02; P.rkx = 0; P.rax = 0;
    P.mx = 0; P.mz = 0; P.my = 0; P.px = 0; P.pz = 0;
  }

  _animate(dt) {
    const G = this.G, P = this.P, t = G.time.t;
    this._resetPose(P);
    const alive = this.alive;

    // smoothed values
    this.animSpeed = damp(this.animSpeed, this.speed, 10, dt);
    const s = this.animSpeed;
    const accel = (this.speed - this._prevSpeed) / Math.max(dt, 1e-4);
    this._prevSpeed = this.speed;
    this.accLean = damp(this.accLean, clamp(accel * 0.02, -0.15, 0.2), 6, dt);
    this.land = Math.max(0, this.land - dt * 3.2);
    const inSeat = this.state === 'car' || (this._enter && this._enter.stage === 'sit');
    const aimTarget = (this.isAiming && alive && this.state === 'foot' && !this.swimming) ? 1 : 0;
    const cur = G.combat?.current;
    const fist = !cur || cur === 'fist';
    const nade = cur === 'grenade';
    this.aimW = damp(this.aimW, aimTarget && !fist && !nade ? 1 : 0, 14, dt);
    this.guardW = damp(this.guardW, aimTarget && fist ? 1 : 0, 12, dt);
    this.nadeW = damp(this.nadeW || 0, aimTarget && nade && this.throwT >= 1 ? 1 : 0, 10, dt);
    if (!inSeat && !this._exit) this.seatW = damp(this.seatW, 0, 10, dt);
    this.swimW = damp(this.swimW, this.swimming ? 1 : 0, 5, dt);
    this.swimMoveW = damp(this.swimMoveW, this.swimming && s > 0.5 ? 1 : 0, 3, dt);

    // ---------- locomotion
    const wIdle = 1 - smoothstep(0.08, 1.4, s);
    const moveW = 1 - wIdle;
    const wRun = smoothstep(2.4, 5.4, s);
    const wSprint = smoothstep(6.3, 7.9, s);
    const wWalk = 1 - wRun;
    const cycleLen = lerp(1.38, 2.9, smoothstep(2, 6, s)) + wSprint * 0.55;
    if (s > 0.05) this.phase += dt * TAU * Math.max(s, 0.6) / cycleLen;
    const ph = this.phase;
    const sn = Math.sin(ph);

    // moving direction relative to facing (strafe support)
    let fwdK = 1, latK = 0;
    if (this.speed > 0.2 && (this.aimW > 0.05 || this.guardW > 0.05)) {
      const vx = this.velocity.x / this.speed, vz = this.velocity.z / this.speed;
      fwdK = vx * Math.sin(this.heading) + vz * Math.cos(this.heading);
      latK = vx * Math.cos(this.heading) - vz * Math.sin(this.heading);
    }
    // legs from the gait tables: stance with the heel first, roll over the toes, swing with a bent knee
    const pl = ph / TAU - 0.25, amp = moveW * lerp(1, 1.1, wSprint), L = _gl, R = _gr;
    gait(L, pl, wRun); gait(R, pl + 0.5, wRun);
    const cadence = lerp(lerp(0.55, 1, smoothstep(0.4, 1.7, s)), 1, wRun), th = (G0) => -(G0[0] - 0.06) * amp * cadence * fwdK;
    P.ltx = th(L); P.rtx = th(R); P.lkx = Math.max(0.03, L[1] * lerp(1, 1.08, wSprint)) * moveW * lerp(cadence, 1, 0.35); P.rkx = Math.max(0.03, R[1] * lerp(1, 1.08, wSprint)) * moveW * lerp(cadence, 1, 0.35);
    P.lax = (fwdK < -0.3 ? 0 : L[2] * moveW * cadence) - P.ltx - P.lkx; P.rax = (fwdK < -0.3 ? 0 : R[2] * moveW * cadence) - P.rtx - P.rkx;
    P.ltz += 0.35 * moveW * sn * latK * 0.6; P.rtz -= 0.35 * moveW * sn * latK * 0.6;
    // pelvis: over the standing leg, drops on the free side, turns with the step; its height comes from the foot on the ground
    const st = Math.cos((pl - 0.3) * TAU) * moveW;
    P.px = 0.02 * st * wWalk; P.hz = 0.05 * st * wWalk + 0.02 * st * wRun; P.ltz -= P.hz; P.rtz -= P.hz;
    P.hyaw = -0.13 * sn * moveW * lerp(1, 0.8, wRun) * Math.abs(fwdK);
    const on = Math.max(legDrop(P.ltx, P.lkx, P.lax), legDrop(P.rtx, P.rkx, P.rax));
    P.hy = lerp(on, Math.max(on, -0.052 + (0.038 + 0.012 * wSprint) * Math.cos((pl - 0.425) * 2 * TAU)), wRun * moveW);
    // trunk: leans into the pace, turns against the pelvis, gives a little at every landing
    P.sx = (0.035 * wWalk + 0.2 * wRun + 0.1 * wSprint) * moveW + this.accLean; P.sz = -P.hz * 0.8;
    P.sy = -P.hyaw * 0.7; P.cy = 0.17 * sn * moveW * Math.abs(fwdK); P.cx = 0.025 * Math.cos((pl - 0.1) * 2 * TAU) * moveW;
    // arms: each goes with the leg of the other side, a moment later; the elbow closes on the way forward
    gait(_ga, pl - 0.035, wRun); const legR = _gb; gait(legR, pl + 0.465, wRun); const aw = lerp(0.95, 0.92, wRun) * moveW * cadence, fL = legR[0] - lerp(0.1, 0.22, wRun), fR = _ga[0] - lerp(0.1, 0.22, wRun);
    P.lsx = -fL * aw + 0.04; P.rsx = -fR * aw + 0.04; P.lsz = 0.13 + 0.07 * wRun * moveW; P.rsz = -0.13 - 0.07 * wRun * moveW;
    P.lsy = (-0.12 - 0.22 * Math.max(0, fL)) * wRun * moveW; P.rsy = (0.12 + 0.22 * Math.max(0, fR)) * wRun * moveW;
    const eb = lerp(0.24, 1.45, wRun); P.lex = -(eb + 0.42 * fL) * moveW - 0.17 * wIdle; P.rex = -(eb + 0.42 * fR) * moveW - 0.17 * wIdle;
    // head stays level
    P.hdx = -P.sx * 0.7 - P.cx;
    P.hdy = -(P.cy + P.sy + P.hyaw) * 0.9;

    // idle: breath, the weight on one leg and then on the other, a look around, small habits
    if (wIdle > 0.001) {
      const br = Math.sin(t * 1.6), I = this._idle; I.t -= dt; if (I.t <= 0) { I.t = 5 + Math.random() * 6; I.to = I.to > 0 ? -1 : 1; }
      I.k = damp(I.k, I.to, 1.5, dt); const k = I.k * wIdle * (1 - this.aimW), fl = Math.max(0, -k), fr = Math.max(0, k);
      P.cx += -0.022 * br * wIdle; P.sx += 0.012 * br * wIdle; P.lsz += 0.014 * br * wIdle; P.rsz -= 0.014 * br * wIdle; P.lsx += 0.025 * Math.sin(t * 0.8) * wIdle; P.rsx += 0.025 * Math.sin(t * 0.8 + 1) * wIdle;
      P.px += 0.036 * k; P.hz += 0.06 * k; P.sz -= 0.075 * k; P.cz += 0.03 * k; P.ltz += -0.06 * k - 0.045 * k + 0.05 * fl; P.rtz += -0.06 * k - 0.045 * k - 0.05 * fr;
      P.ltx -= 0.16 * fl; P.lkx += 0.32 * fl; P.lax -= 0.15 * fl; P.lty += 0.22 * fl + 0.06 * wIdle; P.rtx -= 0.16 * fr; P.rkx += 0.32 * fr; P.rax -= 0.15 * fr; P.rty -= 0.22 * fr + 0.06 * wIdle; P.hy -= 0.012 * Math.abs(k);
      this.lookTimer -= dt;
      if (this.lookTimer <= 0) { this.lookTimer = 2.5 + Math.random() * 3.5; this.lookTarget = Math.random() < 0.4 ? 0 : (Math.random() - 0.5) * 1.3; }
      this.lookYaw = damp(this.lookYaw, this.lookTarget, 3, dt);
      P.hdy += this.lookYaw * wIdle * (1 - this.aimW); P.hdx += 0.03 * Math.sin(t * 0.7) * wIdle;
      this._habit(dt, wIdle, aimTarget);
    } else this._idle.wait = 9;
    // turning on the spot: short steps, not a skating figure
    const tr = Math.abs(this.turnRate || 0) * wIdle * (alive ? 1 : 0); this._turnW = damp(this._turnW || 0, smoothstep(0.7, 2.6, tr), 9, dt);
    if (this._turnW > 0.01) { this._turnPh = (this._turnPh || 0) + dt * (7 + tr); const w = this._turnW, a = Math.max(0, Math.sin(this._turnPh)), b = Math.max(0, -Math.sin(this._turnPh)); P.ltx -= 0.34 * a * w; P.lkx += 0.62 * a * w; P.lax -= 0.2 * a * w; P.rtx -= 0.34 * b * w; P.rkx += 0.62 * b * w; P.rax -= 0.2 * b * w; P.hy -= 0.012 * w; P.cy += clamp(this.turnRate * 0.04, -0.2, 0.2) * w; }
    // uphill he leans in, downhill he sits back
    P.sx += this._grade * 0.3 * lerp(0.4, 1, moveW); P.hdx -= this._grade * 0.18;
    // turn lean (whole body like a bike)
    this.lean = damp(this.lean, clamp(-this.turnRate * s * 0.012, -0.22, 0.22), 8, dt);
    P.mz = this.lean * (1 - this.swimW);

    // ---------- air
    const airW = (!this.grounded && !this.swimming && alive && !inSeat) ? smoothstep(0.02, 0.15, this.airT + (this._jumped ? 0.2 : 0)) : 0;
    this.airW = damp(this.airW || 0, airW, 14, dt);
    if (this.grounded) this._jumped = false;
    if (this.airW > 0.001) {
      const up = clamp(this.velocity.y / JUMP_V, -1, 1);
      const w = this.airW;
      const mix = (k, v) => { P[k] += (v - P[k]) * w; };
      mix('ltx', -0.75 + 0.2 * up); mix('lkx', 1.2); mix('lax', 0.2);
      mix('rtx', 0.15 - 0.25 * up); mix('rkx', 0.55 + 0.3 * up); mix('rax', 0.3);
      mix('lsx', 0.4); mix('rsx', -0.7); mix('lsz', 0.5 - up * 0.2); mix('rsz', -0.5 + up * 0.2);
      mix('lex', -0.6); mix('rex', -0.9); mix('sx', 0.12 - up * 0.06);
    }
    // ---------- long falls and parachute (airPose is set by aircraft.js: 'fall' | 'chute')
    const pose = !this.grounded && !this.swimming && alive && !inSeat ? this.airPose : null;
    this.fallW = damp(this.fallW || 0, pose === 'fall' ? 1 : 0, pose === 'fall' ? 3.2 : 7, dt);
    this.chuteW = damp(this.chuteW || 0, pose === 'chute' ? 1 : 0, 5, dt);
    if (this.fallW > 0.002) { // belly to the wind, back arched, arms out and up, shins up; the limbs flutter with speed
      const w = this.fallW, fl = 0.05 * clamp(-this.velocity.y / 30, 0, 1.4), a = t * 21, bank = clamp(this.turnRate * 0.25, -0.35, 0.35);
      const mix = (k, v) => { P[k] += (v - P[k]) * w; };
      mix('hx', 1.36); mix('hy', 0); mix('hz', bank); mix('sx', -0.2); mix('cx', -0.24); mix('cy', 0); mix('sy', 0); mix('hdx', -0.75); mix('hdy', 0);
      mix('lsx', -0.5 + Math.sin(a) * fl); mix('rsx', -0.5 + Math.sin(a + 1.3) * fl); mix('lsy', 0); mix('rsy', 0); mix('lsz', 1.5 + Math.sin(a * 1.1) * fl); mix('rsz', -1.5 - Math.sin(a * 1.1 + 2) * fl);
      mix('lex', -1.05 + Math.sin(a + 0.6) * fl); mix('rex', -1.05 + Math.sin(a + 2.1) * fl);
      mix('ltx', 0.12 + Math.sin(a * 0.9) * fl); mix('rtx', 0.12 + Math.sin(a * 0.9 + 1.7) * fl); mix('ltz', 0.34); mix('rtz', -0.34); mix('lkx', 0.95 + Math.sin(a + 3) * fl); mix('rkx', 0.95 + Math.sin(a + 4.2) * fl); mix('lax', 0.55); mix('rax', 0.55);
    }
    if (this.chuteW > 0.002) { // sitting in the harness, legs swinging with the turn and braced before touching down
      const w = this.chuteW, M = this.motion || {}, turn = M.turn || 0, fl = Math.max(0, M.flare || 0), sw = Math.sin(t * 1.7) * 0.07;
      const mix = (k, v) => { P[k] += (v - P[k]) * w; };
      mix('hx', -0.1 + (M.flare || 0) * -0.16 + sw * 0.4); mix('hz', turn * 0.32 + sw * 0.35); mix('sx', 0.06); mix('cx', -0.02); mix('cy', turn * -0.12);
      mix('hdx', 0.22); mix('hdy', -turn * 0.45);
      mix('ltx', lerp(-0.42 + sw, -0.85, fl)); mix('rtx', lerp(-0.24 - sw, -0.72, fl)); mix('lkx', lerp(0.62 + sw, 0.75, fl)); mix('rkx', lerp(0.44 - sw, 0.68, fl)); mix('ltz', 0.1 - turn * 0.12); mix('rtz', -0.1 - turn * 0.12); mix('lax', 0.35); mix('rax', 0.35);
      mix('lsx', -2.75); mix('rsx', -2.75); mix('lsz', 0.3); mix('rsz', -0.3); mix('lex', -0.35); mix('rex', -0.35); // hands on the toggles (refined by aircraft.js)
    }
    // landing squash
    if (this.land > 0) {
      const k = Math.sin(clamp(this.land, 0, 1) * Math.PI * 0.5) * this.land;
      P.hy -= 0.16 * k; P.lkx += 0.5 * k; P.rkx += 0.5 * k; P.ltx -= 0.3 * k; P.rtx -= 0.3 * k;
      P.lax -= 0.2 * k; P.rax -= 0.2 * k; P.sx += 0.25 * k;
    }

    // ---------- swim
    if (this.swimW > 0.001) {
      const w = this.swimW, mw = this.swimMoveW;
      const st = t * (mw > 0.5 ? 4.2 : 2.6);
      const mix = (k, v) => { P[k] += (v - P[k]) * w; };
      // treading water
      const tread = {
        lsx: -0.3 + 0.25 * Math.sin(st), rsx: -0.3 + 0.25 * Math.sin(st + 1),
        lsz: 0.9 + 0.25 * Math.sin(st * 1.3), rsz: -0.9 - 0.25 * Math.sin(st * 1.3),
        lex: -0.6, rex: -0.6,
        ltx: -0.4 + 0.35 * Math.sin(st), rtx: -0.4 - 0.35 * Math.sin(st), lkx: 0.8 + 0.3 * Math.cos(st), rkx: 0.8 - 0.3 * Math.cos(st),
      };
      // front crawl (shoulders spin)
      const cr = t * 4.4;
      const crawl = {
        lsx: -((cr % TAU)) + 0.0, rsx: -(((cr + Math.PI) % TAU)),
        lsz: 0.25, rsz: -0.25, lex: -0.25, rex: -0.25,
        ltx: 0.22 * Math.sin(cr * 3), rtx: -0.22 * Math.sin(cr * 3), lkx: 0.25, rkx: 0.25,
      };
      for (const k in tread) mix(k, lerp(tread[k], crawl[k], mw));
      P.hx = lerp(P.hx, 1.38, w * mw);       // body pitched forward
      P.hdx = lerp(P.hdx, -1.05, w * mw);    // head up out of the water
      P.sx = lerp(P.sx, 0, w);
      P.hy = lerp(P.hy, 0, w);
      P.cy = lerp(P.cy, 0.35 * Math.sin(cr), w * mw);
    }

    // ---------- seated (car)
    if (this.seatW > 0.001) {
      const w = this.seatW;
      const v = this.vehicle || this._enter?.v;
      const bike = v?.type === 'bike';
      const steer = clamp(v?.steer ?? v?.steering ?? v?.steerAngle ?? 0, -1, 1);
      const mix = (k, val) => { P[k] += (val - P[k]) * w; };
      mix('hy', 0); mix('hyaw', 0); mix('hz', 0); mix('px', 0); mix('pz', 0); mix('sz', 0); mix('cz', 0); mix('lty', 0); mix('rty', 0);
      mix('ltx', bike ? -0.9 : -1.42); mix('rtx', bike ? -0.9 : -1.38);
      mix('ltz', bike ? 0.35 : 0.08); mix('rtz', bike ? -0.35 : -0.1);
      mix('lkx', bike ? 1.3 : 1.35); mix('rkx', bike ? 1.3 : 1.25);
      mix('lax', -0.05); mix('rax', 0.1);
      const pass = !!this.passenger;
      mix('sx', bike ? 0.3 : this._fpOff ? 0.02 : -0.2); mix('sy', 0); mix('cx', 0.04); mix('cy', -steer * 0.08);
      mix('lsx', bike ? -1.1 : -0.95 + steer * 0.25); mix('rsx', bike ? -1.1 : -0.95 - steer * 0.25);
      mix('lsy', -0.3); mix('rsy', 0.3);
      mix('lsz', 0.22); mix('rsz', -0.22);
      mix('lex', bike ? -0.4 : -0.85); mix('rex', bike ? -0.4 : -0.85);
      mix('hdx', bike ? -0.12 : 0.16); mix('hdy', (v?.meta?.eye ? steer * 0.45 : -steer * 0.35) + (this._lookBackHead || 0));
      if (pass && !v?.air) { mix('lsx', -0.62); mix('rsx', -0.6); mix('lsy', 0); mix('rsy', 0); mix('lsz', 0.1); mix('rsz', -0.12); mix('lex', -0.62); mix('rex', -0.66); } // hands on his knees
    }

    // ---------- guard stance (aim with fists)
    if (this.guardW > 0.001) {
      const w = this.guardW;
      const bob = Math.sin(t * 6) * 0.03;
      const mix = (k, v) => { P[k] += (v - P[k]) * w; };
      mix('lsx', -1.05); mix('lsy', -0.35); mix('lsz', 0.15); mix('lex', -2.05);
      mix('rsx', -0.85); mix('rsy', 0.35); mix('rsz', -0.2); mix('rex', -2.2);
      P.sx += 0.12 * w; P.cy += 0.18 * w; P.hdy -= 0.15 * w;
      P.hy -= (0.05 + bob) * w; P.lkx += 0.2 * w; P.rkx += 0.2 * w; P.ltx -= 0.12 * w; P.rtx -= 0.12 * w;
    }

    // ---------- aim with a gun
    const pitch = clamp(G.cameraRig?.pitch ?? 0, -0.9, 1.0) - 0.06;
    if (this.aimW > 0.001) {
      const w = this.aimW;
      const long = !!LONG_GUNS[G.combat?.current];
      const mix = (k, v) => { P[k] += (v - P[k]) * w; };
      // bladed stance for long guns (left shoulder forward), square stance for the pistol;
      // the arms themselves are placed by the IK pass in _armIK (stock in the right shoulder pocket)
      if (long) {
        mix('rsx', -0.9 + pitch); mix('rsy', 0.2); mix('rsz', -0.5); mix('rex', -1.6);
        mix('lsx', -1.2 + pitch); mix('lsy', -0.4); mix('lsz', 0.1); mix('lex', -1.0);
        mix('cy', -0.22); mix('hyaw', -0.12);
      } else {
        mix('rsx', -Math.PI / 2 + pitch); mix('rsy', 0.0); mix('rsz', 0); mix('rex', -0.1);
        mix('lsx', -Math.PI / 2 + pitch + 0.1); mix('lsy', -0.5); mix('lsz', 0); mix('lex', -0.4);
        mix('cy', -0.06);
      }
      mix('hdy', -(P.cy + P.hyaw) * 0.9);
      mix('sx', 0.06 + pitch * 0.25); mix('hdx', pitch * 0.55);
      if (this.shootT < 1) {
        const k = Math.exp(-this.shootT * 9) * (1 - this.shootT);
        P.cx -= 0.05 * k * w; P.sx -= 0.03 * k * w;
      }
    } else if (this.shootT < 1) {
      // hip-fire / drive-by recoil
      const k = Math.exp(-this.shootT * 9) * (1 - this.shootT);
      P.rsx -= 0.3 * k; P.rex -= 0.3 * k;
    }

    // ---------- grenade: cocked, ready to throw (aim held)
    if (this.nadeW > 0.001) {
      const w = this.nadeW;
      const mix = (k, v) => { P[k] += (v - P[k]) * w; };
      mix('rsx', -2.2 + pitch * 0.5); mix('rsy', 0.25); mix('rsz', -0.35); mix('rex', -1.75);
      mix('lsx', -1.25 + pitch); mix('lsy', -0.2); mix('lsz', 0.12); mix('lex', -0.25);
      mix('cy', -0.35); mix('hdy', 0.3); mix('sx', -0.04);
    }
    // ---------- overhand throw (release ≈ 0.2 s, matching combat's grenade release)
    if (this.throwT < 1) {
      this.throwT = Math.min(1, this.throwT + dt / 0.6);
      const T = this.throwT;
      const env = T < 0.08 ? T / 0.08 : T > 0.75 ? (1 - T) / 0.25 : 1;
      const wind = T < 0.22 ? easeOut(T / 0.22) : 1;                 // 0 -> 0.13 s: arm back over the shoulder
      const fling = T < 0.22 ? 0 : easeOut(clamp((T - 0.22) / 0.16, 0, 1));   // 0.13 -> 0.23 s: whip forward
      const mix = (k, v) => { P[k] += (v - P[k]) * env; };
      mix('rsx', lerp(lerp(-0.6, -2.75, wind), -0.75, fling)); mix('rsy', lerp(0.35, 0.05, fling)); mix('rsz', lerp(-0.45, -0.15, fling));
      mix('rex', lerp(lerp(-0.6, -1.9, wind), -0.25, fling));
      mix('lsx', lerp(-1.35, -0.4, fling)); mix('lsy', -0.25); mix('lsz', lerp(0.15, 0.35, fling)); mix('lex', lerp(-0.2, -0.9, fling));
      P.cy += (lerp(-0.55 * wind, 0.5, fling)) * env;
      P.sx += (lerp(-0.12 * wind, 0.28, fling)) * env;
      P.hdy -= P.cy * 0.6 * env;
      P.ltx -= 0.25 * env * wind; P.lkx += 0.2 * env; P.rtx += 0.25 * env * fling; P.rkx += 0.25 * env;
    }
    // ---------- skid / 180° plant
    if (this.skidT > 0) {
      const k = Math.sin(clamp(this.skidT / 0.34, 0, 1) * Math.PI);
      P.sx -= 0.45 * k; P.hy -= 0.12 * k; P.lkx += 0.55 * k; P.rkx += 0.35 * k; P.ltx -= 0.55 * k; P.rtx += 0.1 * k;
      P.lsx -= 0.5 * k; P.rsx -= 0.3 * k; P.lsz += 0.4 * k; P.rsz -= 0.4 * k; P.mz += 0.18 * k * Math.sign(this.turnRate || 1);
    }
    // ---------- vault / climb: hands planted, knees tucked
    if (this.climb) {
      const k = this.climbK || 0;
      const w = Math.sin(clamp(k, 0, 1) * Math.PI) * 0.6 + 0.4 * (k < 0.85 ? 1 : (1 - k) / 0.15);
      const mix = (key, v) => { P[key] += (v - P[key]) * w; };
      const plant = this.climb.vault ? 1 - smoothstep(0.55, 0.85, k) : 1 - smoothstep(0.6, 0.95, k);
      mix('lsx', lerp(-0.6, -1.3, plant)); mix('rsx', lerp(-0.6, -1.3, plant)); mix('lsz', 0.25); mix('rsz', -0.25);
      mix('lex', -0.3); mix('rex', -0.3);
      mix('ltx', this.climb.vault ? -1.35 : -1.6); mix('rtx', this.climb.vault ? -0.9 : -0.6);
      mix('lkx', 1.9); mix('rkx', this.climb.vault ? 1.2 : 1.7);
      mix('sx', 0.45); mix('hdx', -0.35);
      if (this.climb.vault) { P.mz += 0.25 * w; mix('ltz', 0.4); }
    }

    // ---------- reload
    if (this.reloadT < 1) {
      const k = Math.sin(clamp(this.reloadT, 0, 1) * Math.PI);
      const mix = (key, v) => { P[key] += (v - P[key]) * k; };
      mix('lsx', -0.9); mix('lsy', -0.7); mix('lex', -1.6);
      mix('rsx', -0.8); mix('rex', -1.2); mix('rsy', 0.2);
      P.hdx += 0.25 * k;
    }

    // ---------- punch combo
    const pu = this.punch;
    if (pu.t < 1) {
      pu.t = Math.min(1, pu.t + dt / (pu.dur || 0.34));
      if (!pu.hit && pu.t >= 0.42) {
        pu.hit = true;
        const hx = this.position.x + Math.sin(this.heading) * 0.75, hz = this.position.z + Math.cos(this.heading) * 0.75;
        G.events.emit('player:punch', { position: new THREE.Vector3(hx, this.position.y + 1.35, hz), heading: this.heading, combo: pu.idx, hand: pu.hand > 0 ? 'right' : 'left' });
      }
      if (pu.t >= 1) pu.lastEnd = t;
      const T = pu.t;
      // envelope: wind-up 0-0.25, strike 0.25-0.45, hold, recover 0.6-1
      const strike = T < 0.25 ? -0.35 * easeOut(T / 0.25) : T < 0.45 ? lerp(-0.35, 1, easeOut((T - 0.25) / 0.2)) : T < 0.6 ? 1 : lerp(1, 0, easeInOut((T - 0.6) / 0.4));
      const env = T < 0.12 ? T / 0.12 : T > 0.8 ? (1 - T) / 0.2 : 1;
      const w = Math.max(this.guardW, env);
      const mix = (k, v) => { P[k] += (v - P[k]) * w; };
      // both arms to guard first
      mix('lsx', -1.0); mix('lsy', -0.35); mix('lsz', 0.12); mix('lex', -2.0);
      mix('rsx', -0.9); mix('rsy', 0.35); mix('rsz', -0.15); mix('rex', -2.1);
      const sPos = Math.max(0, strike), sNeg = Math.min(0, strike);
      const R = pu.hand < 0;   // right hand strikes
      if (pu.idx === 2) {
        // right hook: wide arc + strong body twist
        P.rsx += (-0.15 - P.rsx) * sPos * w; P.rsz += (-1.35 - P.rsz) * sPos * w; P.rsy += (1.15 - P.rsy) * sPos * w; P.rex += (-1.6 - P.rex) * sPos * w;
        P.rsy += -0.5 * -sNeg * w;
        P.cy += (-0.75 * sPos + 0.35 * -sNeg) * w; P.sy += -0.25 * sPos * w;
      } else if (R) {
        P.rsx += (-1.55 - P.rsx) * sPos * w; P.rsy += (0.3 - P.rsy) * sPos * w; P.rex += (-0.12 - P.rex) * sPos * w; P.rsx += 0.3 * -sNeg * w;
        P.cy += (-0.55 * sPos + 0.25 * -sNeg) * w;
      } else {
        P.lsx += (-1.55 - P.lsx) * sPos * w; P.lsy += (-0.3 - P.lsy) * sPos * w; P.lex += (-0.12 - P.lex) * sPos * w; P.lsx += 0.3 * -sNeg * w;
        P.cy += (0.55 * sPos - 0.25 * -sNeg) * w;
      }
      P.sx += 0.15 * w + 0.08 * sPos; P.hy -= 0.05 * w;
      P.ltx -= 0.25 * w; P.lkx += 0.25 * w; P.rtx += 0.2 * w; P.rkx += 0.2 * w;
      P.hdy -= P.cy * 0.5;
    }

    // ---------- cheer
    if (this.cheerT < 1) {
      this.cheerT = Math.min(1, this.cheerT + dt / 1.6);
      const k = Math.sin(this.cheerT * Math.PI);
      const pump = Math.sin(this.cheerT * 18) * 0.25;
      const mix = (key, v) => { P[key] += (v - P[key]) * k; };
      mix('lsx', -2.6 + pump); mix('rsx', -2.7 - pump); mix('lsz', 0.35); mix('rsz', -0.35); mix('lex', -0.3); mix('rex', -0.3);
      P.hdx -= 0.25 * k;
    }

    // ---------- hit reaction (additive)
    if (this.hitT < 1) {
      this.hitT = Math.min(1, this.hitT + dt / 0.42);
      const k = Math.sin(Math.min(1, this.hitT * 2.2) * Math.PI * 0.5) * (1 - this.hitT);
      const back = this.hitDir < 0 ? -1 : 1;
      P.sx += 0.35 * k * -back * 0.8; P.cx += 0.25 * k * -back; P.hdx += 0.4 * k * -back;
      P.sz += 0.15 * k * this.hitDir; P.lsz += 0.4 * k; P.rsz -= 0.4 * k; P.lsx -= 0.3 * k; P.rsx -= 0.2 * k;
      P.hy -= 0.06 * k; P.lkx += 0.25 * k; P.rkx += 0.25 * k;
    }

    // ---------- death
    if (!alive) {
      this.deathT += dt;
      const dT = this.deathT;
      const buckle = smoothstep(0, 0.3, dT);
      const fall = clamp((dT - 0.15) / 0.55, 0, 1);
      const fk = fall * fall;
      const bounce = dT > 0.7 ? Math.exp(-(dT - 0.7) * 10) * Math.sin((dT - 0.7) * 25) * 0.06 : 0;
      const dir = this.deathDir;   // -1 falls backward, 1 forward
      const inWater = this.swimming;
      if (!inWater) {
        P.mx = dir * (Math.PI / 2 - 0.08) * fk + bounce * dir;
        P.mz = this.deathSide * fk;
        P.my = 0.1 * fk;
      }
      const mix = (k, v, w) => { P[k] += (v - P[k]) * w; };
      mix('hy', -0.2, buckle * (1 - fk)); mix('lkx', 0.9, buckle * (1 - fk)); mix('rkx', 1.1, buckle * (1 - fk));
      mix('ltx', -0.3, fk); mix('rtx', 0.15, fk); mix('lkx', 0.35, fk); mix('rkx', 0.1, fk);
      mix('ltz', 0.25, fk); mix('rtz', -0.15, fk);
      mix('lsx', dir < 0 ? -2.2 : 0.4, fk); mix('rsx', dir < 0 ? -1.6 : -0.3, fk);
      mix('lsz', 0.9, fk); mix('rsz', -1.2, fk); mix('lex', -0.6, fk); mix('rex', -0.2, fk);
      mix('sx', 0, fk); mix('cx', dir * 0.15, fk); mix('hdy', 0.6, fk); mix('hdx', -dir * 0.3, fk);
      if (inWater) { P.hx = lerp(P.hx, 1.4, smoothstep(0, 1.5, dT)); }
    }

    // ---------- shoot timer
    if (this.shootT < 1) this.shootT = Math.min(1, this.shootT + dt / 0.18);
    if (this.reloadT < 1) this.reloadT = Math.min(1, this.reloadT + dt / (this.reloadDur || 1.2));

    this._workPose(dt);
    this._applyPose(P);
    this._feet(dt);
    this._armIK(dt, pitch);
    this._poseHands();
    const grip = this._ikPose && this.poseW > 0.5 ? this._ikPose.fist || 0 : 0, fight = this.guardW > 0.4 || pu.t < 1, gun = !!cur && !fist && alive && !this._propId;
    this._fist('r', fight || gun || !!this.holding || this.animSpeed > 4.6 || !!(grip & 1) || !!this.climb); this._fist('l', fight || !!this.holding || this.animSpeed > 4.6 || !!(grip & 2) || !!this.climb || gun && (this.aimW > 0.4 || !!LONG_GUNS[cur]));
    this._faceUpdate(dt);
    this._footsteps(dt, moveW, ph);
  }

  // one leg of the walk at phase p (0 = its heel lands), run 0..1 -> [thigh, knee, pitch of the foot]. The people of npcs.js walk with the same tables
  gait(out, p, run) { return gait(out, p, run); }
  // small things he does when nothing happens: the watch, the back of the neck, a look at his hands
  _habit(dt, w, busy) {
    const I = this._idle, P = this.P, free = !busy && !this.pose && !this.holding && this.G.state.phase === 'playing' && (!this.G.combat?.current || this.G.combat.current === 'fist') && !this.G.npcs?.speech?.on;
    if (!I.act) { if (!free) { I.wait = 9; return; } I.wait -= dt; if (I.wait > 0) return; I.act = HABITS[(Math.random() * HABITS.length) | 0]; I.at = 0; }
    I.at += dt / I.act.dur; const e = smoothstep(0, 0.2, I.at) * (1 - smoothstep(0.78, 1, I.at)) * w * (free ? 1 : 0); if (I.at >= 1 || !free) { I.act = null; I.wait = 10 + Math.random() * 14; if (!free) return; }
    const A = I.act?.p; if (A) for (const k in A) P[k] += (A[k] - P[k]) * e; if (I.act?.rub) { P.rsx += 0.1 * Math.sin(I.at * 22) * e; }
  }

  // ================================================================ poses for scenes and for the workshop
  // setPose(id, opts): 'engine' (leaning over an open bonnet), 'spanner' (working a tight bolt), 'under' (on his back under a car), 'crouch', 'fire' (on a
  // log, hands to the warmth), 'sit' (a chair), 'cup' (standing with a mug), 'box' (carrying). Whole-body poses end when he walks off, unless
  // opts.hold (then his controls are off until setPose(null)). opts.prop: null | 'spanner' | 'cup' overrides what he holds; opts.seat: height of the seat in metres.
  setPose(id, opts = {}) {
    if (id && !POSES[id]) return false; const D = POSES[id];
    if (!id || this.pose?.id !== id) { this._poseT = 0; } if (id) this._poseLast = id; this.pose = id ? { id, hold: !!opts.hold, seat: opts.seat, auto: !!opts.auto } : null; this._prop(id ? (opts.prop !== undefined ? opts.prop : D.prop) : null); return true;
  }
  _prop(id) {
    if (this._propId === (id || null)) return; this._propId = id || null; const L = this._props || (this._props = {});
    if (id && !L[id] && PROP_GEO[id]) { const m = L[id] = new THREE.Mesh(PROP_GEO[id]().build(), this.mats.trim); m.castShadow = false; this.J.rWr.add(m); }
    for (const k in L) L[k].visible = k === id;
  }
  // an open bonnet in front of him and nothing else to do: he leans on the wing and has a look, or squats under a flap that opens over his head (camera.js: bay)
  _autoLean(dt) {
    const B = this.G.cameraRig?.bay, free = B && B.hood > 0.7 && !this.pose && !this.holding && this.state === 'foot' && this.alive && this.grounded && this.speed < 0.15 && this.aimW < 0.05 && this.guardW < 0.05 && !this.G.interiors?.menuOpen;
    if (!B || !free && !this.pose?.auto) { this._leanT = 0; if (this.pose?.auto) this.setPose(null); return; }
    const h = B.heading + (B.meta?.bay?.rear ? Math.PI : 0), c = Math.cos(h), s = Math.sin(h), dx = this.position.x - B.position.x, dz = this.position.z - B.position.z, lx = dx * c - dz * s, lz = dx * s + dz * c, out = lz - (B.length || 4.4) / 2;
    const far = out < 0.1 || out > 1.05 || Math.abs(lx) > (B.width || 1.8) * 0.5; const flap = !!B.meta?.hood?.flap, id = flap ? 'crouch' : 'engine'; if (this.pose?.auto) { if (far || this.isAiming || this.holding || this.pose.id !== id) this.setPose(null); return; }
    if (far) { this._leanT = 0; return; }
    const w = wrapAngle(h + Math.PI - this.heading); if (Math.abs(w) > 1.2) return; this._leanT = (this._leanT || 0) + dt; if (this._leanT > 0.5) this.heading = wrapAngle(this.heading + w * (1 - Math.exp(-6 * dt)));
    if (this._leanT > (flap ? 0.25 : 1)) this.setPose(id, { auto: true });
  }
  _workPose(dt) {
    this._autoLean(dt);
    const W = this.pose, P = this.P; if (W && !W.hold && !POSES[W.id].upper && (this.speed > 0.5 || !this.grounded) || W && (!this.alive || this.vehicle || this.swimming || this.climb)) this.setPose(null);
    this.poseW = damp(this.poseW || 0, this.pose ? 1 : 0, 7, dt); const id = this.pose?.id || this._poseLast, w = this.poseW; if (w < 0.003 || !id) { this._ikPose = null; return; }
    const D = POSES[id], t = this._poseT = (this._poseT || 0) + dt, A = D.p; for (const k in A) P[k] += (A[k] - P[k]) * w;
    if (D.seat) { const h = clamp((this.pose?.seat ?? D.seat) - D.seat, -0.3, 0.3); P.hy += h * w; P.ltx += h / 0.45 * w; P.rtx += h / 0.45 * w; P.lkx -= h / 0.45 * w; P.rkx -= h / 0.45 * w; }
    D.move?.(P, t, w, this); this._ikPose = D;
  }
  // hands of a pose: targets in the space of the figure
  _poseHands() {
    const D = this._ikPose, w = this.poseW; if (!D?.hands || w < 0.02 || this.model.parent !== this.object) return; const J = this.J; D.hands(this._poseT, _ph); this.object.updateMatrixWorld(true);
    for (const q of [1, -1]) { const H = q > 0 ? _ph.l : _ph.r; if (!H.w) continue; _v1.set(H.x, H.y, H.z); if (H.c) J.chest.localToWorld(_v1); else this.model.localToWorld(_v1); this._solveArm(q > 0 ? J.lSh : J.rSh, q > 0 ? J.lEl : J.rEl, 0.29, 0.32, _v1, q * (H.s ?? 0.4), w * H.w, q > 0 ? 'l' : 'r'); (q > 0 ? J.lWr : J.rWr).rotation.set(H.rx || 0, H.ry || 0, H.rz || 0); }
  }

  // Feet on kerbs, stairs and slopes: the pelvis comes down to the lower foot, the knee of the other one gives.
  _feet(dt) {
    const W = this.G.world, J = this.J, T = this._foot; let l = 0, r = 0, on = this.grounded && this.alive && this.state === 'foot' && !this.climb && !this.onVehicle && !this.swimming && this.model.parent === this.object && this.poseW < 0.5 && W?.supportAt;
    if (on) {
      const c = Math.cos(this.heading), s = Math.sin(this.heading), base = this.position.y + (this._kerb || 0);
      for (const q of [1, -1]) { const tx = q > 0 ? this.P.ltx : this.P.rtx, kx = q > 0 ? this.P.lkx : this.P.rkx, fz = -Math.sin(tx) * 0.45 - Math.sin(tx + kx) * 0.43, x = this.position.x + c * 0.1 * q + s * fz, z = this.position.z - s * 0.1 * q + c * fz, g = W.supportAt(x, z, this.position.y + 0.05, 0.04); const h = g.water ? 0 : clamp(g.y + this._kerbAt(x, z, g.y) - base, -0.32, 0.32); if (q > 0) l = h; else r = h; }
      if (!W.space && this.position.y > 0.05) { const a = W.supportAt(this.position.x + s * 0.4, this.position.z + c * 0.4, this.position.y + 0.2, 0.05).y, b = W.supportAt(this.position.x - s * 0.4, this.position.z - c * 0.4, this.position.y + 0.2, 0.05).y; on = Math.abs(a - b) < 0.75 ? 2 : 1; T.g = (a - b) / 0.8; }
    }
    this._grade = damp(this._grade, on === 2 ? clamp(T.g, -0.8, 0.8) : 0, 7, dt);
    const lo = Math.min(l, r, 0), fast = smoothstep(3, 6, this.animSpeed); T.lo = damp(T.lo, lo * (1 - fast * 0.7), 12, dt); T.l = damp(T.l, l, 16, dt); T.r = damp(T.r, r, 16, dt);
    if (Math.abs(T.lo) + Math.abs(T.l) + Math.abs(T.r) + Math.abs(this._grade) < 0.004) return;
    J.hips.position.y += T.lo;
    for (const q of [1, -1]) {
      const th = q > 0 ? J.lTh : J.rTh, kn = q > 0 ? J.lKn : J.rKn, an = q > 0 ? J.lAn : J.rAn, up = Math.max(0, (q > 0 ? T.l : T.r) - T.lo), k = Math.max(0.02, kn.rotation.x), D = Math.sqrt(0.3874 + 0.387 * Math.cos(k)), D2 = clamp(D - up, 0.35, 0.878), k2 = Math.acos(clamp((D2 * D2 - 0.3874) / 0.387, -1, 1));
      const al = Math.atan2(0.43 * Math.sin(k), 0.45 + 0.43 * Math.cos(k)), al2 = Math.atan2(0.43 * Math.sin(k2), 0.45 + 0.43 * Math.cos(k2)), d = al2 - al; th.rotation.x -= d; kn.rotation.x = k2; an.rotation.x -= k2 - k - d + Math.atan(this._grade) * 0.85;
    }
  }
  // pavements are drawn 15 cm above the physics floor: the figure goes up with them, not the body
  _kerbAt(x, z, y) { const W = this.G.world; if (W.space || !W._rast || y - (W.terrainHeight?.(x, z) || 0) > 0.1) return 0; const r = W._rast(x, z); return r === 2 || r === 7 && x < 402 ? 0.15 : 0; }

  // Eyes, lids, brows and mouth. Whoever is talking (npcs.speech) gets his eyes and his head; when it is him, the mouth follows the text.
  _faceUpdate(dt) {
    const F = this._face, m = this._head.morphTargetInfluences, S = this.G.npcs?.speech, G = this.G, J = this.J; if (!m) return;
    F.next -= dt; if (F.next < 0) { F.next = Math.random() < 0.16 ? 0.24 : 1.8 + Math.random() * 3.6; F.b = 0; } F.b = (F.b ?? 1) + dt / 0.17; F.blink = F.b < 1 ? Math.sin(Math.min(1, F.b) * Math.PI) : 0;
    const me = !!(S?.on && S.hero), hurt = this.hitT < 0.8 || this.guardW > 0.4; F.open = damp(F.open, me ? S.open : this.isSprinting && this.speed > 6 ? 0.28 : this.cheerT < 1 ? 0.6 : 0, 22, dt); F.round = damp(F.round, me ? S.round : 0, 18, dt);
    F.smile = damp(F.smile, this.cheerT < 1 ? 0.9 : me ? S.mood * 0.6 : this._smile ? 0.7 : 0.05, 5, dt); F.frown = damp(F.frown, hurt ? 1 : this.aimW > 0.4 ? 0.6 : me && S.mood < 0 ? 0.7 : 0.12, 7, dt);
    m[0] = this.alive ? F.blink : 1; m[1] = F.open; m[2] = F.smile; m[3] = F.frown; m[4] = F.round;
    // gaze: small jumps of the eyes; the head follows a speaker
    F.sac -= dt; if (F.sac < 0) { F.sac = 0.5 + Math.random() * 1.8; F.tx = (Math.random() - 0.5) * 0.3; F.ty = (Math.random() - 0.5) * 0.12; }
    let yaw = 0, pit = 0, k = 0; const other = S?.on && !S.hero && S.pos, look = this.lookAtPoint || (other ? S.pos : me ? S.to : null);
    if (look && this.alive && !this.vehicle && this.aimW < 0.1 && this.guardW < 0.1 && !this.swimming) { const dx = look.x - this.position.x, dz = look.z - this.position.z, d = Math.hypot(dx, dz); if (d > 0.4 && d < 14) { const a = wrapAngle(Math.atan2(dx, dz) - this.heading - (this.P.hyaw + this.P.sy + this.P.cy)); if (Math.abs(a) < 2.2) { yaw = clamp(a, -1.15, 1.15); pit = clamp(-Math.atan2(look.y - (this.position.y + 1.72 + this.P.hy), d), -0.6, 0.7); k = 1; } } }
    F.k = damp(F.k || 0, k * (1 - smoothstep(2, 5, this.speed)), 5, dt); if (k) { F.yaw = damp(F.yaw, yaw, 7, dt); F.pitch = damp(F.pitch, pit, 7, dt); }
    if (F.k > 0.01) { const nod = me ? S.open * 0.05 : 0, y0 = J.neck.rotation.y + J.head.rotation.y, x0 = J.neck.rotation.x + J.head.rotation.x, y = lerp(y0, F.yaw, F.k), x = lerp(x0, F.pitch - (this.P.sx + this.P.cx) + nod, F.k); J.neck.rotation.y = y * 0.4; J.head.rotation.y = y * 0.6; J.neck.rotation.x = x * 0.4; J.head.rotation.x = x * 0.6; }
    F.gx = damp(F.gx, clamp((k ? (yaw - F.yaw) * 0.9 : 0) + F.tx * (k ? 0.35 : 1), -0.5, 0.5), 26, dt); F.gy = damp(F.gy, clamp(F.ty, -0.3, 0.3), 26, dt); this.mats.eye.map.offset.set(-F.gx * 0.5, -F.gy * 0.5);
  }

  _applyPose(P) {
    const J = this.J;
    J.hips.position.set(P.px, HIP_H + P.hy, P.pz);
    J.hips.rotation.set(P.hx, P.hyaw, P.hz);
    J.spine.rotation.set(P.sx, P.sy, P.sz);
    J.chest.rotation.set(P.cx, P.cy, P.cz);
    J.neck.rotation.set(P.nx + P.hdx * 0.35, P.ny + P.hdy * 0.35, 0);
    J.head.rotation.set(P.hdx * 0.65, P.hdy * 0.65, P.hdz);
    J.lSh.rotation.set(P.lsx, P.lsy, P.lsz);
    J.rSh.rotation.set(P.rsx, P.rsy, P.rsz);
    J.lEl.rotation.set(P.lex, 0, 0);
    J.rEl.rotation.set(P.rex, 0, 0);
    J.lWr.rotation.set(P.lwx, 0, P.lwz);
    J.rWr.rotation.set(P.rwx, 0, P.rwz);
    J.lTh.rotation.set(P.ltx, P.lty, P.ltz);
    J.rTh.rotation.set(P.rtx, P.rty, P.rtz);
    J.lKn.rotation.set(P.lkx, 0, 0);
    J.rKn.rotation.set(P.rkx, 0, 0);
    J.lAn.rotation.set(P.lax, 0, 0);
    J.rAn.rotation.set(P.rax, 0, 0);
    // model root (only when standing in the world; seated transforms are set by vehicle code)
    const seated = this.state === 'car' || (this._enter && this._enter.stage === 'sit');
    if (!seated) {
      const m = this.model;
      m.rotation.set(P.mx, 0, P.mz);
      let ox = 0, oy = P.my, oz = 0;
      if (this._exit) {
        const k = 1 - easeInOut(clamp(this._exit.t / 0.32, 0, 1));
        // world offset -> object local
        const f = this._exit.from, h = this.heading, ch = Math.cos(h), sh = Math.sin(h);
        ox = (f.x * ch - f.z * sh) * k; oz = (f.x * sh + f.z * ch) * k; oy += f.y * k;
      }
      m.position.set(ox, oy, oz);
    }
  }

  // ================================================================ arm IK (guns)
  // Two-bone analytic IK for both arms: places the weapon socket (right hand) and the support hand
  // for aiming (stock in the right shoulder pocket / two-handed pistol), long-gun low-ready carry
  // and the reload (mag out to the belt pouch and back in, shells for the shotgun).
  _armIK(dt, pitch) {
    const G = this.G, J = this.J, wh = this.weaponHand;
    const cur = G.combat?.current;
    const gun = !!cur && cur !== 'fist' && cur !== 'grenade';
    const ok = gun && this.alive && this.state === 'foot' && !this.swimming && this.seatW < 0.3 && !this.climb && this.model.parent === this.object;
    const long = !!LONG_GUNS[cur];
    this.carryW = damp(this.carryW, ok && long ? 1 : 0, 8, dt);
    const rT = this.reloadT;
    const wRel = ok && rT < 1 ? smoothstep(0, 0.1, rT) * (1 - smoothstep(0.9, 1, rT)) : 0;
    const wAim = ok ? this.aimW : 0;
    const wCarry = ok ? this.carryW * (1 - this.aimW) : 0;
    const cheer = this.cheerT < 1 ? Math.sin(this.cheerT * Math.PI) : 0;
    const wR = Math.max(wAim, wRel, wCarry) * (1 - cheer) * clamp(1 - this.skidT * 2.5, 0, 1);
    this.ikW = wR;
    if (wR < 0.01) { wh.quaternion.copy(this._whRest); return; }

    this.object.updateMatrixWorld(true);
    const yawA = G.cameraRig?.yaw ?? this.heading, pA = pitch + 0.06;
    const h = this.heading;
    const S = _v1.set(0, 0, 0), D = _v2.set(0, 0, 0);
    const sh = J.rSh.getWorldPosition(_ikA);
    const rightH = _ikB.set(-Math.cos(h), 0, Math.sin(h)), fwdH = _ikC.set(Math.sin(h), 0, Math.cos(h));
    const recoil = this.shootT < 1 ? Math.exp(-this.shootT * 9) * (1 - this.shootT) : 0;
    let acc = 0;
    const addT = (w, sx, sy, sz, dx, dy, dz) => { if (w <= 0) return; S.x += sx * w; S.y += sy * w; S.z += sz * w; D.x += dx * w; D.y += dy * w; D.z += dz * w; acc += w; };
    // carry (long guns): muzzle down-forward, gun across the body at the right hip
    if (wCarry > 0) {
      const dh = h + 0.35, pc = 0.75;
      const dx = Math.sin(dh) * Math.cos(pc), dy = -Math.sin(pc), dz = Math.cos(dh) * Math.cos(pc);
      addT(wCarry, sh.x - rightH.x * 0.02 + fwdH.x * 0.2, sh.y - 0.36, sh.z - rightH.z * 0.02 + fwdH.z * 0.2, dx, dy, dz);
    }
    // aim
    if (wAim > 0) {
      const cp = Math.cos(pA), spp = Math.sin(pA);
      const dx = Math.sin(yawA) * cp, dy = -spp, dz = Math.cos(yawA) * cp;
      const ux = Math.sin(yawA) * spp, uy = cp, uz = Math.cos(yawA) * spp;
      const rx = -Math.cos(yawA), rz = Math.sin(yawA);
      const fw = (long ? 0.36 : 0.5) - recoil * 0.06, side = long ? -0.01 : 0.0, upo = (long ? 0.05 : 0.1) + recoil * 0.03;
      addT(wAim, sh.x + rx * side + ux * upo + dx * fw, sh.y + uy * upo + dy * fw, sh.z + rz * side + uz * upo + dz * fw, dx, dy, dz);
    }
    // reload: gun held up in front of the chest, tilted toward the support hand
    if (wRel > 0) {
      const dh = h + 0.45, pr = 0.35;
      const dx = Math.sin(dh) * Math.cos(pr), dy = -Math.sin(pr), dz = Math.cos(dh) * Math.cos(pr);
      addT(wRel * 2, sh.x - rightH.x * 0.1 + fwdH.x * 0.3, sh.y - 0.14, sh.z - rightH.z * 0.1 + fwdH.z * 0.3, dx, dy, dz);
    }
    if (acc <= 0) return;
    S.multiplyScalar(1 / acc); D.multiplyScalar(1 / acc).normalize();

    // right arm -> socket
    const swR = long ? -0.55 * wAim - 0.25 * (1 - wAim) : -0.2;
    this._solveArm(J.rSh, J.rEl, 0.29, 0.32, S, swR, wR, 'r');
    J.rSh.updateMatrixWorld(true);
    this._orientWeaponHand(D, wR);
    wh.updateMatrixWorld(true);
    const sock = wh.getWorldPosition(_ikA);

    // support hand
    const wL = long ? wR : Math.max(wAim, wRel) * (1 - cheer);
    if (wL > 0.01) {
      // gun frame from the socket orientation
      const q = wh.getWorldQuaternion(_q1);
      const gF = _ikF.set(0, 0, 1).applyQuaternion(q), gU = _ikG.set(0, 1, 0).applyQuaternion(q);
      const L = _ikD;
      if (long) { const gf = cur === 'shotgun' ? 0.28 : cur === 'smg' ? 0.12 : 0.15; L.copy(sock).addScaledVector(gF, gf).addScaledVector(gU, cur === 'shotgun' ? 0.0 : -0.06); }
      else { const gR = _ikE.crossVectors(gF, gU); L.copy(sock).addScaledVector(gR, -0.045).addScaledVector(gU, -0.03).addScaledVector(gF, -0.015); }
      if (wRel > 0.01) {
        // magazine beats: out to the pouch on the left hip, back into the magwell, rack/slap
        const mag = _ikE.copy(sock).addScaledVector(gU, -0.13).addScaledVector(gF, cur === 'pistol' ? -0.02 : 0.08);
        J.hips.getWorldPosition(_v3);
        const pouch = _v4.set(_v3.x - rightH.x * 0.17 + fwdH.x * 0.06, _v3.y + 0.05, _v3.z - rightH.z * 0.17 + fwdH.z * 0.06);
        let a, b, f;
        if (cur === 'shotgun') {
          // shell by shell: pouch <-> loading port
          const c = (clamp((rT - 0.08) / 0.8, 0, 1) * 4) % 1;
          if (c < 0.5) { a = mag; b = pouch; f = easeInOut(c / 0.5); } else { a = pouch; b = mag; f = easeInOut((c - 0.5) / 0.5); }
          _v5.copy(a).lerp(b, f);
        } else if (rT < 0.18) { _v5.copy(L).lerp(mag, easeInOut(rT / 0.18)); }
        else if (rT < 0.42) { _v5.copy(mag).lerp(pouch, easeInOut((rT - 0.18) / 0.24)); }
        else if (rT < 0.68) { _v5.copy(pouch).lerp(mag, easeInOut((rT - 0.42) / 0.26)); }
        else if (rT < 0.82) { _v5.copy(mag).lerp(_v3.copy(sock).addScaledVector(gU, 0.07).addScaledVector(gF, -0.03), easeInOut((rT - 0.68) / 0.14)); }
        else { _v3.copy(sock).addScaledVector(gU, 0.07).addScaledVector(gF, -0.03); _v5.copy(_v3).lerp(L, easeInOut((rT - 0.82) / 0.18)); }
        L.lerp(_v5, clamp(wRel * 1.2, 0, 1));
      }
      this._solveArm(J.lSh, J.lEl, 0.29, 0.32, L, long ? 0.35 : 0.25, wL, 'l');
    }
  }

  // Solve shoulder (YXZ euler) + elbow (x) so the hand point reaches `target` (world), blended by w.
  _solveArm(shJ, elJ, a, b, target, swivel, w, side) {
    const chest = shJ.parent;
    const T = _ikT.copy(target);
    chest.worldToLocal(T);
    T.sub(shJ.position);
    let Dd = T.length();
    if (Dd < 1e-4) return;
    const Dc = clamp(Dd, 0.12, a + b - 0.004);
    T.multiplyScalar(Dc / Dd);
    const cosI = clamp((a * a + b * b - Dc * Dc) / (2 * a * b), -1, 1);
    const e = -(Math.PI - Math.acos(cosI));
    const hy0 = -a - b * Math.cos(e), hz0 = -b * Math.sin(e);
    const sz = Math.sin(swivel), cz = Math.cos(swivel);
    const x1 = -hy0 * sz, y1 = hy0 * cz, z1 = hz0;
    const R = Math.hypot(y1, z1);
    const phi = Math.atan2(z1, y1);
    const ac = Math.acos(clamp(T.y / Math.max(R, 1e-6), -1, 1));
    let best = null;
    for (const sgn of [1, -1]) {
      const x = sgn * ac - phi;
      const X = x1, Z = y1 * Math.sin(x) + z1 * Math.cos(x);
      const y = Math.atan2(T.x, T.z) - Math.atan2(X, Z);
      // elbow position in chest space: prefer low, outward elbows, not flipped up/behind
      const ex0 = a * sz, ey = -a * cz * Math.cos(x), ez0 = -a * cz * Math.sin(x);
      const ex = ex0 * Math.cos(y) + ez0 * Math.sin(y);
      const score = -ey + 0.6 * (side === 'r' ? -ex : ex) - 0.4 * Math.abs(wrapAngle(y));
      if (!best || score > best.score) best = { x, y, score };
    }
    const cx = shJ.rotation.x, cy = shJ.rotation.y, czr = shJ.rotation.z;
    shJ.rotation.set(cx + wrapAngle(best.x - cx) * w, cy + wrapAngle(best.y - cy) * w, czr + wrapAngle(swivel - czr) * w);
    elJ.rotation.x = elJ.rotation.x + (e - elJ.rotation.x) * w;
    if (side === 'r') this._ikDebugR = Dd - Dc; else this._ikDebugL = Dd - Dc;
  }

  // point the weapon socket along direction d (world), blended by w
  _orientWeaponHand(d, w) {
    const wh = this.weaponHand;
    if (w < 0.01 || !d) { wh.quaternion.copy(this._whRest); return; }
    wh.parent.updateWorldMatrix(true, false);
    _e1.set(-Math.asin(clamp(d.y, -1, 1)), Math.atan2(d.x, d.z), 0, 'YXZ');
    _q1.setFromEuler(_e1);                               // desired world orientation
    wh.parent.getWorldQuaternion(_q2);
    _q2.invert().multiply(_q1);                          // to parent-local
    wh.quaternion.copy(this._whRest).slerp(_q2, w);
  }

  _footsteps(dt, moveW, ph) {
    if (!this.grounded || this.swimming || this.state !== 'foot' || moveW < 0.3) return;
    // feet plant at sin(ph) = +-1  -> phase crossing multiples of PI offset by PI/2
    const k = Math.floor((ph - Math.PI / 2) / Math.PI);
    if (k !== this._lastStepPhase) {
      this._lastStepPhase = k;
      const vol = 0.18 + 0.25 * smoothstep(2, 8, this.speed);
      this.G.audio?.play?.('step', { position: this.position, volume: vol, pitch: 0.9 + Math.random() * 0.2 });
      if (this.speed > 6.5 && this.G.world?.isBeach?.(this.position.x, this.position.z)) {
        this.puffs.emit(this.position.x, 0.05, this.position.z, 2, 0.6, 0.3, 0.85, 0.78, 0.6, 0.3, 0.6);
      } else if (this.speed > 7.3) {
        this.puffs.emit(this.position.x, 0.05, this.position.z, 1, 0.4, 0.25, 0.72, 0.7, 0.66, 0.25, 0.5);
      }
    }
  }

  // height of the bare ground (hills of the island), 0 over water and wherever the world has no relief
  _landY(x, z) { const W = this.G.world; if (!W || W.space || W.isWater?.(x, z)) return 0; const y = W.groundHeightAt?.(x, z) ?? W.terrainHeight?.(x, z); return Number.isFinite(y) ? Math.max(0, y) : 0; }

  // ================================================================ save
  // Saves always hold a street-level point: the door while indoors, the last safe spot on a roof or in the air.
  _savePoint() {
    const W = this.G.world, p = this.position;
    if (W?.space) { const o = W.outdoorPos(p); return { x: o.x, z: o.z, heading: W.space.door?.heading ?? this.heading }; }
    if (p.y - this._landY(p.x, p.z) < 1.7 && !this.vehicle?.air) return { x: p.x, z: p.z, heading: this.heading };
    return this._safe || W?.spawn || { x: p.x, z: p.z, heading: this.heading };
  }
  serialize() {
    const p = this._savePoint();
    return { x: +p.x.toFixed(2), z: +p.z.toFixed(2), heading: +(p.heading || 0).toFixed(3), health: Math.round(this.health), armor: Math.round(this.armor) };
  }
  deserialize(o) {
    if (!o || typeof o !== 'object') return;
    const W = this.G.world;
    this.G.interiors?.forceExit?.();
    if (this._enter) this._cancelEnter();
    if (this.vehicle) this.exitVehicle(true);
    this.motion = null; this.airPose = null; this._safe = null; this._exit = null; this._stray = 0; this.seatW = 0;
    this.velocity.set(0, 0, 0); this.grounded = true; this.swimming = false; this.climb = null; this.onVehicle = null; this.supportY = 0;
    if (Number.isFinite(o.x) && Number.isFinite(o.z)) {
      this.position.set(W ? W.clampX(o.x) : o.x, 0, W ? W.clampZ(o.z) : o.z);
      const c = W?.collideCircle?.(this.position.x, this.position.z, this.radius);
      if (c) { this.position.x = c.x; this.position.z = c.z; }
      this.position.y = this.supportY = this._landY(this.position.x, this.position.z);
    }
    if (Number.isFinite(o.heading)) this.heading = wrapAngle(o.heading);
    if (Number.isFinite(o.health)) this.health = clamp(o.health, 1, 100);
    if (Number.isFinite(o.armor)) this.armor = clamp(o.armor, 0, 100);
    this.alive = true; this.state = 'foot'; this._deathEmitted = false;
  }
}
