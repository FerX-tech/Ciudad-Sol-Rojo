// SOL ROJO — Puerto Palmera · npcs.js
// Pedestrians, the cast (castLook), Los Cromados, sunbathers and (body/AI shell for) cops on foot. Faces blink, look at whoever is
// talking and move the mouth with the subtitle on screen (npcs.speech; player.js uses it for Daniel).
// Rendering: a 16-joint procedural rig is evaluated on the CPU per ped and written to a float texture; the GPU skins one
// smooth instanced body for everybody (1 draw + 1 shadow draw), plus one draw per kind of hair, hat, skirt or prop in use.
// Rooms: people above y = 500 live in an interior: they path around its furniture, hide or run for the door, go back to
// their post, and are removed with the room. The street crowd is frozen and hidden meanwhile.
import * as THREE from 'three';
import { thinned } from './world.js';
import { sameLevel, clamp, lerp, damp, dampAngle, wrapAngle, canvasTexture, makeRng, TAU } from './util.js';

const MAX = 112;                 // ped slots (instances per part)
const NJ = 16;
const PELVIS = 0, SPINE = 1, CHEST = 2, HEAD = 3, SHL = 4, ELL = 5, HANDL = 6, SHR = 7, ELR = 8, HANDR = 9,
  HIPL = 10, KNEEL = 11, ANKL = 12, HIPR = 13, KNEER = 14, ANKR = 15;
const PARENT = [-1, 0, 1, 2, 2, 4, 5, 2, 7, 8, 0, 10, 11, 0, 13, 14];
// left side of the body is +X (the figure faces +Z)
const OFF = [
  [0, 0, 0], [0, 0.06, 0], [0, 0.43, 0], [0, 0.052, 0],
  [0.195, -0.015, 0], [0, -0.275, 0], [0, -0.255, 0],
  [-0.195, -0.015, 0], [0, -0.275, 0], [0, -0.255, 0],
  [0.092, -0.045, 0], [0, -0.43, 0], [0, -0.42, 0],
  [-0.092, -0.045, 0], [0, -0.43, 0], [0, -0.42, 0],
];
const HIP_H = 0.045 + 0.43 + 0.42 + 0.08;   // pelvis height when standing (scale 1)
const LIE_H = 0.13;                           // pelvis height when lying
const CURB_H = 0.15;
const GRAV = 19;
// joint offsets (index of the x angle) handed to registered poses, see NPCs.registerPose
const POSE_J = Object.fromEntries(Object.entries({ PELVIS, SPINE, CHEST, HEAD, SHL, ELL, HANDL, SHR, ELR, HANDR, HIPL, KNEEL, ANKL, HIPR, KNEER, ANKR }).map(([k, j]) => [k, j * 3]));

const rand = Math.random;
const rr = (a, b) => a + (b - a) * rand();
const pick = (a) => a[(rand() * a.length) | 0];
const chance = (p) => rand() < p;
const ease = (t) => t * t * (3 - 2 * t);

// ------------------------------------------------------------------ palettes (original)
const SKIN = ['#efc8ab', '#e8bb9b', '#e0ad8a', '#d29a74', '#c08660', '#a86e4b', '#915a3a', '#77452b', '#5c3320', '#f0cdb3', '#b97d58', '#e8b996'];
const HAIR = ['#16110d', '#16110d', '#2e1c12', '#4a2c19', '#6b4429', '#8c5a32', '#c49a58', '#dcc591', '#7a2f17'];
const HAIR_FUN = ['#e0558f', '#2aa8b8', '#8b5cf6', '#f2f2f2'];
const HAIR_OLD = ['#bdb8b0', '#d9d5cf', '#8f8a84', '#eeeae4'];
const SHIRT = ['#ff6f61', '#ffd166', '#06d6a0', '#118ab2', '#ef476f', '#f8f4e3', '#ffffff', '#2b2d42', '#8ecae6', '#ffb4a2', '#b5838d', '#e9c46a',
  '#2a9d8f', '#f4a261', '#e76f51', '#9b5de5', '#00bbf9', '#fee440', '#f15bb5', '#3a86ff', '#cdb4db', '#a7c957', '#5c677d', '#d62828'];
const HAWAII = ['#ff7b54', '#ffb26b', '#2ec4b6', '#ff5d8f', '#4cc9f0', '#f9c74f', '#90be6d', '#f94144'];
const PANTS = ['#2f4a7a', '#2f4a7a', '#3e5f99', '#1f2f4f', '#c2a878', '#25262b', '#e8e4da', '#6b6b6b', '#5b6b3a', '#7d5a44'];
const SHORTS = ['#2f4a7a', '#c2a878', '#e8e4da', '#25262b', '#ef476f', '#118ab2', '#06d6a0', '#ffd166', '#6b6b6b', '#ff8fab'];
const DRESS = ['#ff7aa2', '#ffd23f', '#3bceac', '#ee4266', '#540d6e', '#f7f7f7', '#ff9f1c', '#2ec4b6', '#e84a5f', '#8ecae6', '#ffafcc', '#06d6a0'];
const SHOES = ['#f2f2f2', '#f2f2f2', '#1c1c1c', '#5a3a22', '#c0392b', '#b08d63', '#2b59c3'];
const HATS = ['#f2f2f2', '#1d3557', '#e63946', '#f4a261', '#2a9d8f', '#111111', '#ffd166'];
const STRAW = ['#d9c08c', '#e6d3a3', '#cdb27a', '#f2e6c4'];
const BAGS = ['#c8a165', '#c8a165', '#ffffff', '#ff3d8b', '#2de2e6', '#232323', '#ffd166'];
const TOWELS = ['#ff3d8b', '#2de2e6', '#ffd166', '#06d6a0', '#ef476f', '#118ab2', '#ff9f1c', '#9b5de5'];
const BUSINESS_SHIRT = ['#f4f4f4', '#dfe8f5', '#c9d6e8', '#2b2d42', '#e9e2d0', '#f7e1d7'];
const BUSINESS_PANTS = ['#22252c', '#2f3440', '#3d3a35', '#1b2233', '#4a4e57'];
const NEON = ['#ff3d8b', '#2de2e6', '#ffd23f', '#b14aed', '#ffffff', '#111111', '#ff6b35'];
const GANG_BAND = '#15161b';     // Los Cromados: chrome jackets, dark scarves
const COP_SHIRT = '#1c2b4d', COP_PANTS = '#141c33';

function T(geo, { s, r, t } = {}) {
  if (s) geo.scale(s[0], s[1], s[2]);
  if (r) { if (r[0]) geo.rotateX(r[0]); if (r[1]) geo.rotateY(r[1]); if (r[2]) geo.rotateZ(r[2]); }
  if (t) geo.translate(t[0], t[1], t[2]);
  return geo;
}
// ------------------------------------------------------------------ bodies
// One smooth body (torso, limbs, hands, shoes, head) is modelled once in the bind pose, pelvis at the origin, as lofted
// rings with two bone weights each. Every person is an instance: a row of a small float texture holds the 16 bone matrices
// and the palette / clothing cut, so the whole crowd's bodies are ONE draw call (plus one for the shadow) and sleeves,
// hems, necklines, prints and faces are decided per pixel. Hair, hats, skirts and props are further instanced parts on the
// same bones: a part nobody wears costs nothing.
const BIND = []; // joint positions in the bind pose
for (let j = 0; j < NJ; j++) { const o = OFF[j], p = PARENT[j] < 0 ? [0, 0, 0] : BIND[PARENT[j]]; BIND.push([o[0] + p[0], o[1] + p[1], o[2] + p[2]]); }
const HY = BIND[HEAD][1];
const Z_TORSO = 0, Z_ARM = 1, Z_HAND = 2, Z_LEG = 3, Z_FOOT = 4, Z_HEAD = 5, Z_SKIRT = 6, Z_ACC = 7, Z_HAIR = 8, Z_APRON = 9;
const RIG_W = 59;               // texels per person: 16 bones x 3 + 11 of looks

class Loft {
  constructor() { this.p = []; this.f = []; this.uv = []; this.b = []; this.c = []; this.idx = []; this.g = []; this.part = 0; this.crease = 0.3; }
  // ring: { c: centre, u: half width, f / k: half depth front / back, b: [boneA, boneB, weightA], F: female overrides, ao,
  //   U, V: axes (default x and z), e: roundness exponent }. Consecutive rings are joined; closed: pole at both ends.
  add(rings, seg, zone, { capA = true, capB = true, col = null, mirror = false, uvr = null } = {}) {
    const base = this.p.length / 3, part = this.part++, R = [];
    const pole = (r) => { const q = { ...r, u: 1e-4, f: 1e-4, k: 1e-4, F: r.F ? { ...r.F, u: 1e-4, f: 1e-4, k: 1e-4 } : null }; return q; };
    if (capA) R.push(pole(rings[0])); R.push(...rings); if (capB) R.push(pole(rings[rings.length - 1]));
    const sx = mirror ? -1 : 1, mb = (j) => (mirror && j >= SHL ? (j <= HANDL || (j >= HIPL && j <= ANKL) ? j + 3 : j) : j);
    const pt = (r, F, a) => {
      const q = F && r.F ? { ...r, ...r.F } : r, U = q.U || [1, 0, 0], V = q.V || [0, 0, 1], e = q.e || 1;
      let s = Math.sin(a), c = -Math.cos(a);
      if (e !== 1) { s = Math.sign(s) * Math.pow(Math.abs(s), e); c = Math.sign(c) * Math.pow(Math.abs(c), e); }
      const du = s * q.u, dv = c * (c > 0 ? q.f : q.k ?? q.f);
      return [0, 1, 2].map((i) => q.c[i] + U[i] * du + V[i] * dv);
    };
    const start = this.idx.length;
    R.forEach((r, ri) => {
      for (let s = 0; s <= seg; s++) {
        const a = s / seg * TAU, A = pt(r, false, a), B = pt(r, true, a);
        this.p.push(A[0] * sx, A[1], A[2]); this.f.push(B[0] * sx, B[1], B[2]);
        this.uv.push(mirror ? 1 - s / seg : s / seg, uvr ? uvr(r, ri / (R.length - 1)) : ri / (R.length - 1));
        const b = r.b || [0, 0, 1]; this.b.push(mb(b[0]), mb(b[1]), b[2], zone);
        const k = r.col || col; if (k) this.c.push(k[0], k[1], k[2], 1); else this.c.push(r.ao ?? 1, 1, 1, 0);
        this.g.push(part);
      }
    });
    const n = seg + 1; let vol = 0;
    const tri = (a, b, c) => { this.idx.push(a, b, c); };
    for (let r = 0; r < R.length - 1; r++) for (let s = 0; s < seg; s++) {
      const a = base + r * n + s, b = a + 1, c = a + n, d = c + 1;
      if (!(capA && r === 0)) tri(a, b, c);
      if (!(capB && r === R.length - 2)) tri(b, d, c);
    }
    this._orient(start, base);
    return this;
  }
  _orient(start, base) {
    const P = this.p, I = this.idx; let vol = 0, cx = 0, cy = 0, cz = 0; const n = P.length / 3 - base;
    for (let i = base; i < P.length / 3; i++) { cx += P[i * 3] / n; cy += P[i * 3 + 1] / n; cz += P[i * 3 + 2] / n; }
    for (let i = start; i < I.length; i += 3) {
      const [a, b, c] = [I[i] * 3, I[i + 1] * 3, I[i + 2] * 3];
      const ax = P[a] - cx, ay = P[a + 1] - cy, az = P[a + 2] - cz, bx = P[b] - cx, by = P[b + 1] - cy, bz = P[b + 2] - cz, dx = P[c] - cx, dy = P[c + 1] - cy, dz = P[c + 2] - cz;
      vol += ax * (by * dz - bz * dy) + ay * (bz * dx - bx * dz) + az * (bx * dy - by * dx);
    }
    if (vol < 0) for (let i = start; i < I.length; i += 3) { const t = I[i + 1]; I[i + 1] = I[i + 2]; I[i + 2] = t; }
  }
  // any three.js geometry, rigid on one bone; coordinates relative to that joint
  geo(g, joint, zone, col = null) {
    const G0 = g.index ? g.toNonIndexed() : g, a = G0.attributes, o = BIND[joint], base = this.p.length / 3, part = this.part++, start = this.idx.length;
    for (let i = 0; i < a.position.count; i++) {
      const x = a.position.getX(i) + o[0], y = a.position.getY(i) + o[1], z = a.position.getZ(i) + o[2];
      this.p.push(x, y, z); this.f.push(x, y, z); this.uv.push(a.uv ? a.uv.getX(i) : 0, a.uv ? a.uv.getY(i) : 0); this.b.push(joint, joint, 1, zone);
      if (col) this.c.push(col[0], col[1], col[2], col[3] ?? 1); else this.c.push(1, 1, 1, 0);
      this.g.push(part + (G0.userData.flat ? i / 3 | 0 : 0) * 1e4); this.idx.push(base + i);
    }
    void start; g.dispose?.();
    return this;
  }
  // smooth normals per part, seams welded by position; creases above ~70 degrees stay
  _normals(P) {
    const n = P.length / 3, N = new Float32Array(P.length), I = this.idx, F = [], at = new Map();
    const q5 = (v) => Math.round(Math.round(v * 1e6 + 0.237) / 200 + 0.317), key = (i) => this.g[i] + '|' + q5(P[i * 3]) + '|' + q5(P[i * 3 + 1]) + '|' + q5(P[i * 3 + 2]); // (off centre: round sizes fall in the middle of a cell, or the two edges of a seam part; first to a micron, because the two copies differ in the last bit)
    const keys = new Array(n); for (let i = 0; i < n; i++) keys[i] = key(i);
    for (let i = 0; i < I.length; i += 3) {
      const a = I[i] * 3, b = I[i + 1] * 3, c = I[i + 2] * 3;
      const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
      const f = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx], l = Math.hypot(...f) || 1; F.push([f[0], f[1], f[2], l]);
      for (let k = 0; k < 3; k++) { const q = keys[I[i + k]]; let L = at.get(q); if (!L) at.set(q, L = []); L.push(F.length - 1); }
    }
    for (let i = 0; i < I.length; i++) {
      const v = I[i], me = F[i / 3 | 0]; let x = 0, y = 0, z = 0;
      for (const k of at.get(keys[v])) { const f = F[k]; if ((f[0] * me[0] + f[1] * me[1] + f[2] * me[2]) / (f[3] * me[3]) > this.crease) { x += f[0]; y += f[1]; z += f[2]; } }
      const l = Math.hypot(x, y, z) || 1; N[v * 3] = x / l; N[v * 3 + 1] = y / l; N[v * 3 + 2] = z / l;
    }
    return N;
  }
  build(head = false) {
    if (head) headScale(this, 0);
    const g = { index: this.p.length / 3 > 65535 ? new Uint32Array(this.idx) : new Uint16Array(this.idx) };
    g.position = [new Float32Array(this.p), 3]; g.normal = [this._normals(this.p), 3]; g.uv = [new Float32Array(this.uv), 2];
    g.aPF = [new Float32Array(this.f), 3]; g.aNF = [this._normals(this.f), 3]; g.aB = [new Float32Array(this.b), 4]; g.aC = [new Float32Array(this.c), 4];
    g.tris = this.idx.length / 3;
    return g;
  }
}

// everything on the head is modelled at natural size and drawn a touch larger
const HS = 1.075;
function headScale(L, from) { for (const P of [L.p, L.f]) for (let i = from; i < P.length; i += 3) { P[i] *= HS; P[i + 1] = HY + (P[i + 1] - HY) * HS; P[i + 2] *= HS; } }
// skull half sizes at height y above the head joint: [y, width, front, back]
const SKULL = [[0.052, 0.028, 0.066, 0.02], [0.064, 0.043, 0.08, 0.042], [0.088, 0.058, 0.087, 0.062], [0.118, 0.069, 0.089, 0.08], [0.15, 0.0755, 0.0885, 0.092],
  [0.183, 0.0785, 0.0855, 0.099], [0.212, 0.0795, 0.0885, 0.102], [0.243, 0.0765, 0.0845, 0.098], [0.272, 0.064, 0.07, 0.083], [0.292, 0.043, 0.047, 0.057], [0.303, 0.015, 0.016, 0.02]];
// a part that hangs from the head and reaches the chest: only what belongs to the head is drawn larger
function headPart(g) { for (const A of [g.position[0], g.aPF[0]]) for (let i = 0; i < A.length / 3; i++) if (g.aB[0][i * 4] === HEAD) { A[i * 3] *= HS; A[i * 3 + 1] = HY + (A[i * 3 + 1] - HY) * HS; A[i * 3 + 2] *= HS; } }
function skull(y) {
  const S = SKULL; if (y <= S[0][0]) return S[0]; for (let i = 1; i < S.length; i++) if (y <= S[i][0]) { const k = (y - S[i - 1][0]) / (S[i][0] - S[i - 1][0]); return S[i].map((v, q) => lerp(S[i - 1][q], v, k)); }
  return S[S.length - 1];
}
// hair as a shell over the skull. edge(a): lower rim height, thick(a, t, y): volume; a = 0 at the back, PI in front
function hairShell(L, { edge, thick, seg = 16, n = 6, soft = false, neckR = 0.1 }) {
  const rows = [];
  for (let r = 0; r <= n; r++) {
    const row = [];
    for (let s = 0; s <= seg; s++) {
      const a = s / seg * TAU, t = r / n, e = edge(a), y = lerp(e, 0.3035, 1 - Math.pow(1 - t, 1.7)), S = skull(Math.max(y, 0.13));
      const c = -Math.cos(a), sn = Math.sin(a), d = c > 0 ? S[2] : Math.max(S[3], y < 0.13 ? neckR : 0);
      let x = sn * S[1], z = c * d; const nx = x, ny = (y - 0.17) * (y > 0.17 ? 0.95 : 0), nz = z, l = Math.hypot(nx, ny, nz) || 1, k = thick(a, t, y);
      row.push([x + nx / l * k, y + ny / l * k, z + nz / l * k, y]);
    }
    rows.push(row);
  }
  const base = L.p.length / 3, part = L.part++, start = L.idx.length;
  { const T = rows[n]; let x = 0, y = 0, z = 0, hi = 0; for (let s = 0; s < seg; s++) { x += T[s][0] / seg; y += T[s][1] / seg * 0.4; hi = Math.max(hi, T[s][1] * 0.6); z += T[s][2] / seg; } rows.push(T.map((q) => [x + (q[0] - x) * 0.02, y + hi + 0.002, z + (q[2] - z) * 0.02, q[3]])); n++; } // the crown is closed
  for (const row of rows) for (let s = 0; s <= seg; s++) {
    const [x, y, z, y0] = row[s], w = soft ? clamp((y0 + 0.02) / 0.14, 0, 1) : 1;
    L.p.push(x, y + HY, z); L.f.push(x, y + HY, z); L.uv.push(s / seg, y0); L.b.push(HEAD, CHEST, 0.25 + 0.75 * w, Z_HAIR); L.c.push(0.82 + 0.18 * clamp((y0 - 0.1) * 6, 0, 1), 1, 1, 0); L.g.push(part);
  }
  for (let r = 0; r < n; r++) for (let s = 0; s < seg; s++) { const a = base + r * (seg + 1) + s, c = a + seg + 1; L.idx.push(a, a + 1, c, a + 1, c + 1, c); }
  L._orient(start, base);
  return L;
}

// Trunk and legs are separate lofts that cross at the hips. Both take their normals there from one smooth union of the
// two shapes, so trousers and shirt hems shade as a single piece of cloth.
function hipNormals(g, TR, LG) {
  const at = (R, F, y) => { // ring at height y, rings run up or down
    const up = R[1].c[1] > R[0].c[1], n = R.length; let i = 1; while (i < n - 1 && (up ? R[i].c[1] < y : R[i].c[1] > y)) i++;
    const A = R[i - 1], B = R[i], k = clamp((y - A.c[1]) / (B.c[1] - A.c[1]), 0, 1), v = (r, q) => (F && r.F && r.F[q] !== undefined ? r.F[q] : r[q] ?? r.f), m = (q) => lerp(v(A, q), v(B, q), k);
    const cA = v(A, 'c'), cB = v(B, 'c'); return { u: m('u'), f: m('f'), k: m('k'), e: lerp(A.e || 1, B.e || 1, k), x: lerp(cA[0], cB[0], k), z: lerp(cA[2], cB[2], k) };
  };
  const dist = (R, F, x, y, z, y0, y1) => {
    const q = at(R, F, clamp(y, y0, y1)), dx = Math.abs(x - q.x) / q.u, dz = Math.abs(z - q.z) / (z > q.z ? q.f : q.k), p = 2 / q.e;
    return (Math.pow(Math.pow(dx, p) + Math.pow(dz, p), 1 / p) - 1) * Math.min(q.u, q.f) + Math.max(0, y0 - y, y - y1) * 0.9;
  };
  const field = (F, x, y, z) => { const K = 26; return -Math.log(Math.exp(-K * dist(TR, F, x, y, z, -0.07, 0.4)) + Math.exp(-K * dist(LG, F, x, y, z, -0.8, 0)) + Math.exp(-K * dist(LG, F, -x, y, z, -0.8, 0))) / K; };
  const sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }, aB = g.aB[0], h = 0.004;
  for (const [P, N, F] of [[g.position[0], g.normal[0], false], [g.aPF[0], g.aNF[0], true]]) for (let i = 0; i < P.length / 3; i++) {
    const z = aB[i * 4 + 3]; if (z !== Z_TORSO && z !== Z_LEG) continue;
    const j = i * 3, x = P[j], y = P[j + 1], zz = P[j + 2], w = z === Z_TORSO ? 1 - sm(0.05, 0.12, y) : sm(-0.3, -0.16, y); if (w <= 0) continue;
    const n = [field(F, x + h, y, zz) - field(F, x - h, y, zz), field(F, x, y + h, zz) - field(F, x, y - h, zz), field(F, x, y, zz + h) - field(F, x, y, zz - h)], l = Math.hypot(...n) || 1;
    let s = 0; for (let a = 0; a < 3; a++) { n[a] = lerp(N[j + a], n[a] / l, w); s += n[a] * n[a]; } s = Math.sqrt(s) || 1; for (let a = 0; a < 3; a++) N[j + a] = n[a] / s;
  }
}

// lo: the same people for background crowds, about a third of the triangles
function buildGeos(lo = false) {
  const PI = Math.PI, g = {}, S = lo ? { t: 8, a: 5, l: 6, h: 8 } : { t: 16, a: 9, l: 10, h: 16 };
  const thin = (r) => (lo ? r.filter((q, i) => i === 0 || i === r.length - 1 || q.key || i % 2 === 0) : r);
  // ---- body
  const B = new Loft(), P = PELVIS, SP = SPINE, C = CHEST;
  if (lo) B.crease = 0; // legs of five or six sides: round all the way, or the seam at the back opens where the cloth stands off
  const tr = (y, u, f, k, fu, ff, fk, b, x = {}) => ({ c: [0, y, x.z || 0], u, f, k, b, ao: x.ao, key: x.key, e: x.e || 0.86, F: { u: fu, f: ff, k: fk, c: [0, y, x.fz ?? (x.z || 0)] } });
  const TR = thin([
    tr(-0.118, 0.045, 0.045, 0.05, 0.045, 0.045, 0.05, [P, P, 1], { ao: 0.8 }), tr(-0.092, 0.1, 0.064, 0.08, 0.105, 0.062, 0.088, [P, P, 1], { ao: 0.92 }),
    tr(-0.045, 0.148, 0.082, 0.102, 0.155, 0.078, 0.113, [P, P, 1], { key: 1 }), tr(0.02, 0.16, 0.097, 0.112, 0.165, 0.088, 0.118, [P, P, 1]),
    tr(0.08, 0.15, 0.096, 0.094, 0.138, 0.081, 0.09, [P, SP, 0.65], { key: 1, ao: 0.93 }), tr(0.145, 0.146, 0.094, 0.086, 0.12, 0.077, 0.076, [P, SP, 0.25], { ao: 0.95 }),
    tr(0.215, 0.156, 0.1, 0.092, 0.127, 0.084, 0.082, [SP, SP, 1], { key: 1 }), tr(0.28, 0.17, 0.111, 0.102, 0.14, 0.108, 0.091, [SP, SP, 1]),
    tr(0.34, 0.181, 0.119, 0.111, 0.146, 0.129, 0.099, [SP, SP, 1], { key: 1 }), tr(0.395, 0.186, 0.112, 0.114, 0.149, 0.117, 0.102, [SP, C, 0.8]),
    tr(0.44, 0.196, 0.097, 0.107, 0.16, 0.093, 0.096, [SP, C, 0.5], { key: 1 }), tr(0.467, 0.191, 0.08, 0.093, 0.155, 0.074, 0.084, [SP, C, 0.25]),
    tr(0.487, 0.163, 0.066, 0.081, 0.131, 0.06, 0.073, [C, C, 1], { key: 1, e: 0.92 }), tr(0.503, 0.107, 0.058, 0.071, 0.087, 0.051, 0.062, [C, C, 1], { e: 0.96 }), tr(0.519, 0.077, 0.052, 0.063, 0.062, 0.045, 0.055, [C, C, 1], { e: 1 }), tr(0.536, 0.06, 0.049, 0.057, 0.048, 0.041, 0.049, [C, HEAD, 0.8], { e: 1 }),
  ]);
  B.add(TR, S.t, Z_TORSO, { capB: false });
  const nk = (y, r, fr, w, z) => ({ c: [0, y, z], u: r, f: r * 1.02, k: r * 1.05, b: [C, HEAD, w], ao: 0.88, F: { u: fr, f: fr, k: fr * 1.04 } });
  B.add([nk(0.5, 0.062, 0.049, 0.8, -0.004), nk(0.55, 0.054, 0.0425, 0.4, 0.002), nk(0.59, 0.053, 0.042, 0.1, 0.007), nk(0.625, 0.054, 0.042, 0, 0.009)], lo ? 6 : 12, Z_HEAD, { capA: false, capB: false });
  const h0 = B.p.length;
  B.add(thin(SKULL.map(([y, u, f, k], i) => ({ c: [0, HY + y, 0], u, f, k, b: [HEAD, HEAD, 1], e: i < 5 ? 0.92 : 1, ao: i < 2 ? 0.75 : 1, key: i === 3 || i === 6 || i === 9, F: { u: u * [0.8, 0.8, 0.84, 0.89, 0.94, 0.97, 0.97, 0.97, 0.97, 0.97, 0.97][i], f: f * (i < 3 ? 0.95 : 0.98), k: k * 0.97 } }))), S.h, Z_HEAD);
  if (!lo) {
    // nose, ears
    B.add([[0.2, 0.007, 0.003, 0.083], [0.17, 0.0085, 0.008, 0.086], [0.15, 0.0125, 0.0155, 0.086], [0.141, 0.0135, 0.013, 0.085], [0.136, 0.009, 0.003, 0.084]].map(([y, u, f, z]) => ({ c: [0, HY + y, z], u, f, k: 0.006, b: [HEAD, HEAD, 1], F: { u: u * 0.86, f: f * 0.88 } })), 7, Z_HEAD);
  }
  headScale(B, h0);
  const arm = (y, r, fr, b, x = {}) => ({ c: [0.193 + (x.x || 0), y, x.z || 0], u: r * (x.k || 1), f: r, b, key: x.key, ao: x.ao, F: { u: fr * (x.k || 1), f: fr, c: [0.176 + (x.x || 0) + (0.193 - 0.176) * clamp((0.3 - y) * 4, 0, 1), y, x.z || 0] } });
  let LG = null;
  for (const mirror of [false, true]) {
    B.add(thin([
      arm(0.502, 0.018, 0.014, [SHL, C, 0.85], { x: -0.034 }), arm(0.494, 0.04, 0.032, [SHL, C, 0.85], { x: -0.024 }), arm(0.475, 0.0565, 0.045, [SHL, C, 0.95], { x: -0.011, key: 1 }), arm(0.44, 0.0605, 0.0475, [SHL, SHL, 1], { x: -0.004 }),
      arm(0.395, 0.0575, 0.0445, [SHL, SHL, 1], { key: 1 }), arm(0.32, 0.05, 0.0385, [SHL, SHL, 1]), arm(0.245, 0.0435, 0.035, [SHL, ELL, 0.85], { key: 1 }), arm(0.2, 0.041, 0.0335, [SHL, ELL, 0.5], { z: -0.003 }),
      arm(0.155, 0.042, 0.034, [SHL, ELL, 0.12], { key: 1 }), arm(0.095, 0.041, 0.0325, [ELL, ELL, 1]), arm(0.02, 0.034, 0.0265, [ELL, ELL, 1], { key: 1 }), arm(-0.03, 0.028, 0.022, [ELL, HANDL, 0.9], { k: 0.86 }), arm(-0.06, 0.0265, 0.0215, [ELL, HANDL, 0.4], { k: 0.8 }), arm(-0.074, 0.019, 0.015, [ELL, HANDL, 0.2], { k: 0.8 }),
    ]), S.a, Z_ARM, { mirror });
    // hand: palm towards the thigh, relaxed fingers curling in, thumb in front
    const hd = (y, w, t, x, z = 0, ao) => ({ c: [0.193 + x, y, z], u: t, f: w, k: w, b: [HANDL, HANDL, 1], ao, e: 0.8, F: { u: t * 0.86, f: w * 0.84, k: w * 0.84 } });
    B.add([hd(-0.045, 0.012, 0.01, 0), hd(-0.062, 0.027, 0.0195, 0), hd(-0.083, 0.037, 0.021, 0), hd(-0.118, 0.0405, 0.0205, 0, 0.001), hd(-0.146, 0.039, 0.0175, -0.004, 0.001), hd(-0.182, 0.034, 0.0145, -0.015, 0, 0.92), hd(-0.21, 0.025, 0.0115, -0.029, -0.002, 0.88), hd(-0.222, 0.014, 0.008, -0.036, -0.003, 0.85)].filter((q, i) => !lo || i % 2 === 0), lo ? 5 : 8, Z_HAND, { mirror });
    if (!lo) B.add([[-0.078, 0.022, 0.0125, 0], [-0.105, 0.043, 0.0125, -0.004], [-0.133, 0.053, 0.0105, -0.012], [-0.153, 0.055, 0.007, -0.018]].map(([y, z, r, x]) => ({ c: [0.193 + x, y, z], u: r, f: r, b: [HANDL, HANDL, 1], V: [0, 0.45, 0.9] })), 5, Z_HAND, { mirror });
    const lg = (y, u, f, k, b, x = {}) => ({ c: [0.09 + (x.x || 0), y, x.z || 0], u, f, k, b, key: x.key, ao: x.ao, F: { u: u * (x.fu || 0.94), f: f * (x.ff || 0.93), k: k * (x.fk || 0.95) } });
    LG = thin([
      lg(0.018, 0.071, 0.078, 0.092, [P, HIPL, 0.8], { x: -0.006 }), lg(-0.045, 0.082, 0.089, 0.108, [P, HIPL, 0.5], { fu: 1.03, fk: 1.08, key: 1 }), lg(-0.1, 0.0855, 0.09, 0.102, [P, HIPL, 0.22], { fu: 1.04, fk: 1.06, ao: 0.96 }), lg(-0.17, 0.0835, 0.088, 0.093, [HIPL, HIPL, 1], { fu: 1.02, fk: 1.02, key: 1 }),
      lg(-0.27, 0.0735, 0.079, 0.079, [HIPL, HIPL, 1]), lg(-0.37, 0.0625, 0.068, 0.064, [HIPL, HIPL, 1], { key: 1 }), lg(-0.435, 0.057, 0.063, 0.054, [HIPL, KNEEL, 0.82]), lg(-0.475, 0.055, 0.062, 0.049, [HIPL, KNEEL, 0.5], { key: 1 }),
      lg(-0.515, 0.053, 0.055, 0.053, [HIPL, KNEEL, 0.18]), lg(-0.58, 0.0545, 0.049, 0.066, [KNEEL, KNEEL, 1], { key: 1 }), lg(-0.66, 0.05, 0.043, 0.064, [KNEEL, KNEEL, 1]), lg(-0.76, 0.04, 0.037, 0.047, [KNEEL, KNEEL, 1], { key: 1 }), lg(-0.85, 0.034, 0.035, 0.038, [KNEEL, ANKL, 0.9]), lg(-0.91, 0.034, 0.036, 0.039, [KNEEL, ANKL, 0.4]),
    ]);
    B.add(LG, S.l, Z_LEG, { mirror });
    // shoe: rings along the foot, flat sole at -0.975
    const sole = -0.975, fr = (z, w, h, x = 0, l = 0) => ({ c: [0.09 + x, sole + l + h * 0.42, z], u: w, f: h * 0.58, k: h * 0.42, U: [1, 0, 0], V: [0, 1, 0], e: 0.62, b: [ANKL, ANKL, 1], key: 1, F: { u: w * 0.86, f: h * 0.54, k: h * 0.42 } });
    B.add([fr(-0.078, 0.024, 0.06, 0, 0.012), fr(-0.066, 0.037, 0.088), fr(-0.02, 0.041, 0.105), fr(0.03, 0.043, 0.092), fr(0.085, 0.048, 0.07, 0.003), fr(0.135, 0.046, 0.056, 0.004), fr(0.172, 0.036, 0.046, 0.002, 0.003), fr(0.19, 0.018, 0.028, 0, 0.009)].filter((q, i) => !lo || i % 2 === 0 || i === 7), lo ? 6 : 9, Z_FOOT, { mirror });
  }
  g.body = B.build(); hipNormals(g.body, TR, LG);

  // ---- hair (rim heights above the head joint; a = 0 back, PI front)
  const front = (a) => 0.5 - 0.5 * Math.cos(a), mk = (o) => hairShell(new Loft(), { ...o, seg: lo ? 9 : o.seg || 18, n: lo ? 5 : o.n || 6 });
  const line = (back, side, hair, k = 1) => (a) => { const f = front(a), s = Math.abs(Math.sin(a)); let y = lerp(back, side, clamp(f * 2, 0, 1)); if (f > 0.5) y = lerp(side, hair, smooth(0.56, 0.8, f)); return y + (f > 0.93 ? 0.004 : 0) * k + 0 * s; };
  const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const rim = (t) => smooth(0, 0.22, t); // hair starts thin at the hairline
  g.hairS = mk({ edge: line(0.075, 0.15, 0.247), thick: (a, t) => (0.006 + 0.014 * rim(t)) * (front(a) > 0.6 ? 0.8 : 1) + 0.01 * smooth(0.6, 1, front(a)) * smooth(0.1, 0.5, t) }).build(true);
  g.hairQ = mk({ edge: line(0.085, 0.165, 0.25), n: 7, thick: (a, t) => 0.004 + 0.007 * rim(t) + smooth(0.45, 1, front(a)) * smooth(0.05, 0.35, t) * (0.034 - 0.018 * t) + 0.022 * smooth(0.5, 1, t) + Math.sin(a * 9 + 1) * 0.0022 * t }).build(true);
  g.hairL = mk({ edge: (a) => { const f = front(a); return f > 0.72 ? lerp(0.0, 0.247, smooth(0.72, 0.8, f)) : lerp(-0.155, 0.0, smooth(0.2, 0.72, f)) + Math.sin(a * 7) * 0.008; }, n: 9, seg: 22, soft: true, neckR: 0.093,
    thick: (a, t, y) => 0.012 + 0.012 * rim(t) + Math.sin(a * 11) * 0.0035 * (1 - t) + 0.012 * smooth(0.25, -0.05, y) * (front(a) < 0.7 ? 1 : 0.4) }).build(true);
  g.hairW = mk({ edge: (a) => { const f = front(a); return f > 0.7 ? lerp(0.055, 0.243, smooth(0.7, 0.8, f)) : lerp(0.03, 0.055, f); }, n: 8, seg: 22, neckR: 0.093, thick: (a, t, y) => 0.014 + 0.014 * rim(t) + 0.016 * smooth(0.2, 0.05, y) + Math.sin(a * 8 + y * 40) * 0.003 }).build(true);
  const slick = (L) => hairShell(L, { edge: line(0.085, 0.155, 0.25), seg: lo ? 9 : 18, n: lo ? 4 : 5, thick: (a, t) => 0.005 + 0.007 * rim(t) + Math.sin(a * 13) * 0.0012 });
  const ball = (r, x, y, z, s = [1, 1, 1]) => T(new THREE.SphereGeometry(r, lo ? 6 : 11, lo ? 4 : 8), { s, t: [x, y, z] });
  g.hairB = slick(new Loft()).geo(ball(0.046, 0, 0.275, -0.085, [1.05, 0.95, 1]), HEAD, Z_HAIR).geo(T(new THREE.TorusGeometry(0.03, 0.007, 5, 10), { r: [0.8, 0, 0], t: [0, 0.255, -0.068] }), HEAD, Z_HAIR).build(true);
  { const L = slick(new Loft()), q = (y, z, r, w) => ({ c: [0, HY + y, z], u: r, f: r * 0.8, b: [HEAD, CHEST, w] });
    L.add([q(0.245, -0.09, 0.016, 1), q(0.25, -0.125, 0.028, 1), q(0.2, -0.155, 0.036, 0.95), q(0.12, -0.152, 0.035, 0.75), q(0.04, -0.138, 0.029, 0.5), q(-0.04, -0.13, 0.02, 0.35), q(-0.085, -0.13, 0.006, 0.3)], lo ? 5 : 9, Z_HAIR); g.hairP = L.build(true); }
  g.hairC = mk({ edge: line(0.07, 0.14, 0.243), seg: 20, n: 7, thick: (a, t, y) => (0.014 + 0.036 * rim(t)) * (1 + 0.16 * Math.sin(a * 7 + y * 60) * Math.cos(y * 85 + a * 3)) }).build(true);
  // variety-star set: high front roll and side waves
  { const L = new Loft(); hairShell(L, { edge: (a) => { const f = front(a); return f > 0.72 ? lerp(0.07, 0.25, smooth(0.72, 0.82, f)) : lerp(0.045, 0.07, f); }, seg: lo ? 9 : 22, n: lo ? 3 : 8, neckR: 0.092, thick: (a, t, y) => 0.016 + 0.012 * rim(t) + 0.02 * smooth(0.2, 0.08, y) + 0.018 * smooth(0.3, 0.9, t) + Math.sin(a * 5 + y * 45) * 0.004 });
    L.geo(T(new THREE.TorusGeometry(0.05, 0.027, lo ? 5 : 8, lo ? 8 : 14, PI * 1.15), { s: [1.15, 0.72, 1], r: [0.35, 0, -0.24], t: [0, 0.268, 0.052] }), HEAD, Z_HAIR); g.hairM = L.build(true); }
  // beard
  { const L = new Loft(), part = L.part++, seg = lo ? 8 : 16, n = 4, base = 0;
    for (let r = 0; r <= n; r++) for (let s = 0; s <= seg; s++) {
      const a = lerp(PI * 0.42, PI * 1.58, s / seg), f = front(a), t = r / n, top = f > 0.93 ? 0.094 : lerp(0.165, 0.112, smooth(0.45, 0.9, f)), y = lerp(0.052, top, t), S0 = skull(y), k = 0.011 * Math.sin(Math.min(1, t * 1.15) * PI * 0.94) + 0.002 + (r === 0 ? 0.002 : 0);
      const x = Math.sin(a) * (S0[1] + k), z = -Math.cos(a) * ((f > 0.5 ? S0[2] : S0[3]) + k); L.p.push(x, HY + y - (1 - t) * 0.008, z); L.f.push(x, HY + y, z); L.uv.push(s / seg, t); L.b.push(HEAD, HEAD, 1, Z_HAIR); L.c.push(0.9, 1, 1, 0); L.g.push(part);
    }
    for (let r = 0; r < n; r++) for (let s = 0; s < seg; s++) { const a = base + r * (seg + 1) + s, c = a + seg + 1; L.idx.push(a, a + 1, c, a + 1, c + 1, c); }
    L._orient(0, 0); g.beard = L.build(true); }

  // ---- hats and head gear
  const box = (w, h, d, x, y, z, r) => T(new THREE.BoxGeometry(w, h, d), { r, t: [x, y, z] });
  const cyl = (a, b, h, n, x, y, z, r, s) => T(new THREE.CylinderGeometry(a, b, h, lo ? Math.min(n, 8) : n), { s, r, t: [x, y, z] });
  const dome = (L, inf, low, brow, col) => { hairShell(L, { edge: (a) => lerp(low, brow, smooth(0.3, 0.75, front(a))), seg: lo ? 9 : 18, n: lo ? 4 : 5, thick: (a, t) => inf + 0.004 * smooth(0.3, 0.8, t) }); const n = L.b.length; for (let i = 3; i < n; i += 4) if (L.b[i] === Z_HAIR) L.b[i] = Z_ACC; if (col) void col; return L; };
  g.cap = dome(new Loft(), 0.027, 0.165, 0.226)
    .add([[0.075, 0.093, 0.226], [0.082, 0.125, 0.224], [0.075, 0.16, 0.216], [0.05, 0.182, 0.208]].map(([w, z, y]) => ({ c: [0, HY + y, z], u: w, f: 0.005, k: 0.003, U: [1, 0, 0], V: [0, 1, 0], b: [HEAD, HEAD, 1], e: 0.6 })), 8, Z_ACC).geo(ball(0.011, 0, 0.338, 0), HEAD, Z_ACC).build(true);
  { const L = dome(new Loft(), 0.037, 0.19, 0.212); L.add([[0.105, 0.206], [0.16, 0.2], [0.215, 0.186]].map(([r, y]) => ({ c: [0, HY + y, 0], u: r, f: r * 1.08, b: [HEAD, HEAD, 1] })), lo ? 10 : 20, Z_ACC, { capA: false, capB: false });
    L.add([[0.119, 0.205], [0.115, 0.238]].map(([r, y]) => ({ c: [0, HY + y, -0.006], u: r, f: r * 1.1, k: r * 1.24, b: [HEAD, HEAD, 1] })), lo ? 9 : 18, Z_ACC, { capA: false, capB: false, col: [0.2, 0.1, 0.12] }); g.sunhat = L.build(true); }
  // peaked cap (police, pilots, doormen)
  g.copcap = new Loft().add([[0.2, 0.096, 0.104, 0.118], [0.235, 0.098, 0.106, 0.12], [0.27, 0.124, 0.134, 0.13], [0.3, 0.128, 0.14, 0.132], [0.318, 0.1, 0.108, 0.1]].map(([y, u, f, k], i) => ({ c: [0, HY + y + (i > 1 ? 0.006 : 0), 0], u, f, k, b: [HEAD, HEAD, 1], ao: i < 1 ? 0.7 : 1 })), lo ? 9 : 18, Z_ACC)
    .add([[0.2, 0.0975, 0.106, 0.12], [0.226, 0.0995, 0.108, 0.122]].map(([y, u, f, k]) => ({ c: [0, HY + y, 0], u: u + 0.002, f: f + 0.002, k: k + 0.002, b: [HEAD, HEAD, 1] })), lo ? 9 : 18, Z_ACC, { capA: false, capB: false, col: [0.03, 0.03, 0.04] })
    .add([[0.074, 0.09, 0.208], [0.074, 0.12, 0.2], [0.055, 0.146, 0.19]].map(([w, z, y]) => ({ c: [0, HY + y, z], u: w, f: 0.004, k: 0.003, U: [1, 0, 0], V: [0, 1, 0], b: [HEAD, HEAD, 1], e: 0.6 })), 8, Z_ACC, { col: [0.02, 0.02, 0.025] })
    .geo(T(new THREE.OctahedronGeometry(0.017, 0), { s: [1, 1.2, 0.5], t: [0, 0.257, 0.131] }), HEAD, Z_ACC, [0.95, 0.72, 0.25]).build(true);
  { const L = dome(new Loft(), 0.04, 0.195, 0.222); L.add([[0.088, 0.206], [0.112, 0.202], [0.127, 0.196], [0.127, 0.19], [0.1, 0.194]].map(([r, y]) => ({ c: [0, HY + y, 0.008], u: r, f: r * 1.2, k: r * 1.08, b: [HEAD, HEAD, 1] })), lo ? 9 : 16, Z_ACC, { capA: false, capB: false }); L.geo(box(0.02, 0.012, 0.17, 0, 0.336, 0), HEAD, Z_ACC); g.hardhat = L.build(true); }
  g.toque = new Loft().add([[0.2, 0.088, 1], [0.27, 0.09, 1], [0.3, 0.125, 0.9], [0.36, 0.13, 1], [0.395, 0.095, 1], [0.4, 0.03, 0.9]].map(([y, r, ao]) => ({ c: [0, HY + y, -0.006], u: r, f: r * 1.08, k: r * 1.14, b: [HEAD, HEAD, 1], ao })), lo ? 8 : 16, Z_ACC).build(true);
  { // rounded wrap-round lenses, bridge, temples that follow the head to the ears
    const L = new Loft(), yaw = 0.3, c = Math.cos(yaw), sn = Math.sin(yaw);
    for (const m of [1, -1]) {
      L.add([[-0.0025, 0.024, 0.0165, 0.0185], [0.001, 0.0275, 0.0185, 0.021], [0.0035, 0.025, 0.017, 0.019]].map(([d, u, up, dn]) => ({ c: [m * (0.0345 + d * sn), HY + 0.183, 0.0955 + d * c], u, f: up, k: dn, U: [c, 0, -m * sn], V: [0, 1, 0], e: 0.74, b: [HEAD, HEAD, 1] })), lo ? 8 : 14, Z_ACC);
      L.geo(box(0.004, 0.007, 0.1, m * 0.0735, 0.1885, 0.037, [0, -m * 0.2, 0]), HEAD, Z_ACC);
    }
    g.glasses = L.geo(box(0.018, 0.005, 0.006, 0, 0.19, 0.099), HEAD, Z_ACC).build(true);
  }
  g.bandana = dome(new Loft(), 0.024, 0.17, 0.222).geo(box(0.03, 0.12, 0.007, 0.022, 0.125, -0.122, [0.2, 0, 0.3]), HEAD, Z_ACC).geo(box(0.03, 0.105, 0.007, -0.018, 0.13, -0.122, [0.2, 0, -0.25]), HEAD, Z_ACC).geo(ball(0.018, 0, 0.183, -0.12), HEAD, Z_ACC).build(true);
  // headphones / headset (iCol = colour of the cups)
  g.phones = new Loft().geo(T(new THREE.TorusGeometry(0.105, 0.0085, 5, lo ? 8 : 16, PI), { s: [0.93, 1.14, 1.4], t: [0, 0.192, -0.008] }), HEAD, Z_ACC, [0.04, 0.04, 0.05])
    .geo(cyl(0.036, 0.036, 0.03, 12, 0.094, 0.172, -0.004, [0, 0, PI / 2]), HEAD, Z_ACC).geo(cyl(0.036, 0.036, 0.03, 12, -0.094, 0.172, -0.004, [0, 0, PI / 2]), HEAD, Z_ACC).build(true);
  // ---- the cast: hair, clothes and things nobody else wears
  g.hairK = mk({ edge: (a) => { const f = front(a), x = Math.sin(a); return f > 0.6 ? lerp(0.135, 0.226 + 0.02 * x, smooth(0.6, 0.82, f)) : lerp(0.045, 0.135, smooth(0.15, 0.6, f)); }, n: 8, seg: 24, neckR: 0.09, thick: (a, t, y) => 0.007 + 0.015 * rim(t) + smooth(0.55, 1, front(a)) * smooth(0, 0.5, t) * (0.012 + 0.012 * Math.sin(a)) + Math.sin(a * 13 + y * 50) * 0.0024 }).build(true);
  { const L = hairShell(new Loft(), { edge: (a) => { const x = Math.sin(a), f = front(a); return x > -0.35 || f > 0.8 ? (f > 0.74 ? lerp(0.02, 0.245, smooth(0.74, 0.84, f)) : lerp(-0.075, 0.02, smooth(0.1, 0.74, f))) : 0.225; }, seg: lo ? 10 : 26, n: lo ? 3 : 9, soft: true, neckR: 0.092, thick: (a, t, y) => (Math.sin(a) > -0.35 || t > 0.4 ? 0.01 : 0.002) + 0.013 * rim(t) + 0.014 * smooth(0.35, 0.9, t) * smooth(-0.6, 0.7, Math.sin(a)) + Math.sin(a * 12 + y * 20) * 0.003 }); g.hairU = L.build(true); }
  { const L = slick(new Loft()), Q = [[0.0, 0.17, -0.105, 0.036], [0.028, 0.115, -0.108, 0.033], [0.055, 0.062, -0.098, 0.031], [0.078, 0.02, -0.074, 0.03], [0.096, -0.006, -0.04, 0.029], [0.106, -0.022, 0.0, 0.028], [0.104, -0.042, 0.042, 0.028], [0.1, -0.075, 0.08, 0.027], [0.095, -0.115, 0.107, 0.026], [0.09, -0.155, 0.122, 0.024], [0.087, -0.192, 0.129, 0.021], [0.085, -0.24, 0.13, 0.015]];
    Q.forEach(([x, y, z, k], i) => { const o = (i % 2 ? 1 : -1) * 0.007, j = i < 4 ? HEAD : CHEST, up = j === CHEST ? HY - BIND[CHEST][1] : 0; L.geo(T(new THREE.SphereGeometry(k, lo ? 5 : 8, lo ? 4 : 6), { s: [0.95, 1.12, 0.85], r: [0, 0, (i % 2 ? 1 : -1) * 0.45], t: [x + o, y + up, z] }), j, Z_HAIR); });
    L.geo(T(new THREE.TorusGeometry(0.018, 0.007, 5, 8), { r: [PI / 2, 0, 0], t: [0.086, -0.216 + HY - BIND[CHEST][1], 0.13] }), CHEST, Z_ACC, [0.16, 0.33, 0.7]); g.hairT = L.build(); headPart(g.hairT); }
  { const L = slick(new Loft()), rol = (x, y, z, rx, rz) => L.geo(T(new THREE.CylinderGeometry(0.0235, 0.0235, 0.062, lo ? 6 : 10), { r: [rx, 0, PI / 2 + rz], t: [x, y, z] }), HEAD, Z_ACC, [0.93, 0.42, 0.58]).geo(T(new THREE.CylinderGeometry(0.0262, 0.0262, 0.036, lo ? 6 : 10), { r: [rx, 0, PI / 2 + rz], t: [x, y, z] }), HEAD, Z_HAIR);
    for (const [y, z] of [[0.285, 0.062], [0.316, 0.012], [0.305, -0.045], [0.262, -0.09], [0.21, -0.112]]) rol(0, y, z, 0, 0); for (const m of [1, -1]) for (const [y, z] of [[0.262, 0.045], [0.272, -0.012], [0.235, -0.062], [0.18, -0.078]]) rol(m * 0.066, y, z, 0, -m * 0.95); g.hairR = L.build(true); }
  // a long white beard over the short one
  { const L = new Loft(), q = (y, z, u, f, w, dx = 0) => ({ c: [dx, HY + y, z], u, f, k: f * 0.8, b: [HEAD, CHEST, w], ao: 0.92 + 0.08 * w, e: 0.9 }); L.add([q(0.093, 0.066, 0.03, 0.02, 1), q(0.08, 0.064, 0.052, 0.035, 1), q(0.05, 0.062, 0.062, 0.042, 1), q(0.01, 0.068, 0.058, 0.042, 0.92), q(-0.03, 0.077, 0.048, 0.036, 0.82, 0.003), q(-0.065, 0.086, 0.034, 0.026, 0.7, 0.006), q(-0.09, 0.091, 0.018, 0.015, 0.62, 0.008), q(-0.103, 0.093, 0.005, 0.005, 0.6, 0.009)], lo ? 7 : 14, Z_HAIR); g.beardL = L.build(true); }
  g.patch = new Loft().geo(T(new THREE.SphereGeometry(0.0235, lo ? 6 : 10, lo ? 4 : 6), { s: [1, 0.92, 0.32], r: [0, -0.32, 0], t: [-0.0345, 0.185, 0.0885] }), HEAD, Z_ACC, [0.035, 0.03, 0.03]).geo(T(new THREE.TorusGeometry(0.0985, 0.0032, 4, lo ? 12 : 26), { s: [0.86, 1, 1], r: [PI / 2 - 0.12, 0, 0.3], t: [0, 0.212, -0.006] }), HEAD, Z_ACC, [0.035, 0.03, 0.03]).build(true);
  g.cord = new Loft().geo(T(new THREE.TorusGeometry(0.084, 0.0022, 4, lo ? 10 : 24), { r: [-0.86, 0, 0], t: [0, -0.038, 0.06] }), CHEST, Z_ACC, [0.85, 0.66, 0.25]).geo(T(new THREE.TorusGeometry(0.021, 0.0032, 4, lo ? 8 : 14), { s: [1, 0.8, 1], r: [-0.25, 0.12, 0.1], t: [0.025, -0.118, 0.134] }), CHEST, Z_ACC, [0.1, 0.1, 0.12]).geo(T(new THREE.TorusGeometry(0.021, 0.0032, 4, lo ? 8 : 14), { s: [1, 0.8, 1], r: [-0.25, -0.12, 0.1], t: [-0.025, -0.121, 0.134] }), CHEST, Z_ACC, [0.1, 0.1, 0.12]).build();
  g.cans = new Loft().geo(T(new THREE.TorusGeometry(0.113, 0.0125, 6, lo ? 9 : 20, PI), { s: [0.98, 1.2, 1.7], t: [0, 0.19, -0.004] }), HEAD, Z_ACC, [0.05, 0.05, 0.06]); for (const m of [1, -1]) g.cans.geo(cyl(0.05, 0.052, 0.03, 16, m * 0.104, 0.172, -0.002, [0, 0, PI / 2], null), HEAD, Z_ACC).geo(cyl(0.046, 0.046, 0.022, 14, m * 0.084, 0.172, -0.002, [0, 0, PI / 2], null), HEAD, Z_ACC, [0.05, 0.05, 0.06]).geo(cyl(0.024, 0.024, 0.036, 12, m * 0.105, 0.172, -0.002, [0, 0, PI / 2], null), HEAD, Z_ACC, [0.95, 0.96, 0.98]); g.cans = g.cans.build(true);
  g.hood = new Loft().geo(T(new THREE.TorusGeometry(0.096, 0.027, lo ? 5 : 8, lo ? 10 : 18), { s: [1.14, 1, 1.5], r: [PI / 2 + 0.56, 0, 0], t: [0, 0.03, -0.036] }), CHEST, Z_ACC).geo(T(new THREE.SphereGeometry(0.098, lo ? 7 : 12, lo ? 5 : 8), { s: [1.1, 0.95, 0.5], r: [0.25, 0, 0], t: [0, -0.045, -0.128] }), CHEST, Z_ACC).build();
  g.fur = new Loft().geo(T(new THREE.TorusGeometry(0.092, 0.03, lo ? 5 : 8, lo ? 10 : 18, PI * 1.62), { s: [1.12, 1, 1.05], r: [PI / 2 + 0.16, 0, 0], t: [0, 0, 0] }).rotateY(-PI * 0.69).translate(0, 0.022, -0.006), CHEST, Z_ACC); for (const a of [0, PI * 1.62]) g.fur.geo(T(new THREE.SphereGeometry(0.03, lo ? 5 : 8, lo ? 4 : 6).translate(Math.cos(a) * 0.092, Math.sin(a) * 0.092, 0), { s: [1.12, 1, 1.05], r: [PI / 2 + 0.16, 0, 0], t: [0, 0, 0] }).rotateY(-PI * 0.69).translate(0, 0.022, -0.006), CHEST, Z_ACC); g.fur = g.fur.build();
  g.scarf = new Loft().geo(T(new THREE.TorusGeometry(0.083, 0.031, lo ? 5 : 8, lo ? 10 : 18), { s: [1.08, 1, 1.15], r: [PI / 2 + 0.2, 0, 0], t: [0, 0.03, 0.004] }), CHEST, Z_ACC); for (let i = 0; i < 9; i++) g.scarf.geo(box(0.068, 0.047, 0.02, 0.05 + 0.005 * Math.sin(i * 1.3), 0.01 - i * 0.046, 0.128 + 0.026 * Math.sin(Math.min(1, i / 4) * 1.5), [0, 0, 0.03]), CHEST, Z_ACC, i % 2 ? [0.93, 0.89, 0.8] : null); g.scarf = g.scarf.build();
  // sleeves of an overall tied round the waist
  { const L = new Loft(); L.geo(T(new THREE.TorusGeometry(0.152, 0.03, lo ? 5 : 8, lo ? 12 : 24), { s: [1, 0.7, 1.15], r: [PI / 2 - 0.05, 0, 0], t: [0, 0.052, 0.002] }), PELVIS, Z_ACC).geo(ball(0.036, 0.004, 0.05, 0.128, [1.15, 0.9, 0.8]), PELVIS, Z_ACC);
    for (const m of [1, -1]) L.add([[0.045, 0.012, 0.132, 0.02], [0.0, 0.04, 0.14, 0.029], [-0.08, 0.062, 0.138, 0.032], [-0.17, 0.076, 0.132, 0.034], [-0.235, 0.084, 0.126, 0.036], [-0.242, 0.084, 0.126, 0.03]].map(([y, x, z, w], i) => ({ c: [m * x, y - (m < 0 ? 0.03 * (i > 2 ? 1 : 0) : 0), z], u: w, f: w * 0.42, b: [m > 0 ? HIPL : HIPR, PELVIS, clamp(i * 0.12, 0, 0.6)] })), lo ? 6 : 10, Z_ACC); g.tied = L.build(); }
  // a coat over the shoulders, sleeves empty
  { const L = new Loft(), R = [[0.556, 0.074, 0.066, 0.079, 1.9], [0.544, 0.118, 0.084, 0.094, 2.25], [0.524, 0.192, 0.102, 0.112, 2.35], [0.494, 0.25, 0.116, 0.126, 2.38], [0.43, 0.284, 0.132, 0.14, 2.4], [0.3, 0.3, 0.146, 0.154, 2.38], [0.14, 0.306, 0.154, 0.166, 2.34], [-0.05, 0.306, 0.158, 0.182, 2.28], [-0.24, 0.291, 0.155, 0.196, 2.22], [-0.42, 0.298, 0.163, 0.213, 2.18]], seg = lo ? 12 : 26, part = L.part++;
    R.forEach(([y, u, f, k, open], q) => { for (let i = 0; i <= seg; i++) { const e = (i / seg * 2 - 1), a = e * open, x = Math.sin(a), c = Math.cos(a), fold = q > 4 ? Math.cos(a * 7) * 0.007 * (q - 4) * 0.45 : 0; L.p.push(x * (u + fold), y, -c * ((c > 0 ? k : f) + fold)); L.f.push(x * (u * 0.9 + fold), y, -c * ((c > 0 ? k : f) + fold)); L.uv.push(i / seg, q / 9); if (y > 0.2) L.b.push(CHEST, SPINE, clamp((y - 0.2) * 5, 0, 1), Z_ACC); else L.b.push(SPINE, PELVIS, clamp((y + 0.1) * 3, 0, 1), Z_ACC); L.c.push(0.86 + 0.14 * Math.cos(a * 7), 1, 1, 0); L.g.push(part); } });
    for (let q = 0; q < R.length - 1; q++) for (let i = 0; i < seg; i++) { const a = q * (seg + 1) + i, c = a + seg + 1; L.idx.push(a, c, a + 1, a + 1, c, c + 1); } L._orient(0, 0);
    for (const m of [1, -1]) L.add([[0.538, 0.062, 0.058, 0.012], [0.5, 0.075, 0.098, 0.03], [0.44, 0.088, 0.125, 0.036], [0.36, 0.088, 0.137, 0.022], [0.33, 0.086, 0.136, 0.006]].map(([y, x, z, w]) => ({ c: [m * x, y, z], u: w, f: 0.006, U: [0.96, 0, -m * 0.28], V: [0, 0, 1], b: [CHEST, CHEST, 1], ao: 0.9 })), 6, Z_ACC); g.mantle = L.build(); }
  { const L = dome(new Loft(), 0.031, 0.15, 0.222); L.add([[0.158, 0.2], [0.17, 0.212], [0.196, 0.226], [0.208, 0.238]].map(([yb, yf], i) => ({ c: [0, HY + (yb + yf) / 2, 0], u: [0.099, 0.108, 0.108, 0.098][i], f: [0.106, 0.116, 0.116, 0.106][i], k: [0.121, 0.13, 0.13, 0.12][i], U: [1, 0, 0], V: [0, (yf - yb) * 4.2, 1], b: [HEAD, HEAD, 1], ao: i % 3 ? 0.94 : 0.8 })), lo ? 9 : 20, Z_ACC, { capA: false, capB: false }); g.beanie = L.build(true); }
  g.beret = dome(new Loft(), 0.02, 0.19, 0.232).geo(T(new THREE.SphereGeometry(0.128, lo ? 8 : 16, lo ? 5 : 8), { s: [1, 0.38, 1.04], r: [0.06, 0, -0.2], t: [0.024, 0.284, -0.012] }), HEAD, Z_ACC).geo(cyl(0.003, 0.004, 0.022, 5, 0.034, 0.338, -0.014, [0, 0, -0.2], null), HEAD, Z_ACC).build(true);
  { const L = new Loft(); for (const m of [1, -1]) L.geo(ball(0.0085, m * 0.082, 0.137, 0.004), HEAD, Z_ACC, [1.0, 0.78, 0.3]).geo(T(new THREE.OctahedronGeometry(0.014, 0), { s: [0.7, 1.7, 0.7], t: [m * 0.084, 0.106, 0.005] }), HEAD, Z_ACC, [0.1, 0.72, 0.46]); g.earrings = L.build(true); }
  // ---- skirt: v = 0 waist .. 1 hem; length and flare are applied in the shader
  { const L = new Loft(), n = lo ? 3 : 7, rings = []; for (let i = 0; i <= n; i++) { const t = i / n; rings.push({ c: [0, 0.09, -0.004 * t], u: 1, f: 1, b: [PELVIS, PELVIS, 1], t }); }
    const seg = lo ? 14 : 28, part = L.part++;
    for (const r of rings) for (let s = 0; s <= seg; s++) {
      const a = s / seg * TAU, x = Math.sin(a), z = -Math.cos(a); L.p.push(x, 0.09 - r.t, z); L.f.push(x, 0.09 - r.t, z); L.uv.push(s / seg, r.t);
      L.b.push(PELVIS, x >= 0 ? HIPL : HIPR, 1 - smooth(0.02, 0.6, r.t) * lerp(0.5, 0.86, Math.min(1, Math.abs(x) * 1.5)), Z_SKIRT); L.c.push(1, 1, 1, 0); L.g.push(part);
    }
    for (let r = 0; r < n; r++) for (let s = 0; s < seg; s++) { const a = r * (seg + 1) + s, c = a + seg + 1; L.idx.push(a, c, a + 1, a + 1, c, c + 1); }
    L._orient(0, 0); g.skirt = L.build(); }
  // ---- apron: a front panel over chest and thighs
  { const L = new Loft(), n = 7, seg = lo ? 4 : 8, part = L.part++;
    for (let r = 0; r <= n; r++) for (let s = 0; s <= seg; s++) {
      const t = r / n, y = lerp(0.36, -0.34, t), w = y > 0.1 ? lerp(0.5, 0.85, clamp((0.36 - y) * 5, 0, 1)) : 1.15, a = PI + (s / seg - 0.5) * 2 * w;
      const bust = Math.max(0, 1 - Math.abs(y - 0.33) * 9), R0 = y > 0.02 ? [0.176, 0.122 + bust * 0.014] : [0.214, 0.126 + (0.02 - y) * 0.08], x = Math.sin(a) * R0[0], z = -Math.cos(a) * R0[1];
      L.p.push(x, y, z); L.f.push(x * 0.93, y, z * (y > 0.22 ? 1.1 : 0.98)); L.uv.push(s / seg, t);
      const low = clamp((0.02 - y) / 0.3, 0, 1); if (y > 0.13) L.b.push(SPINE, PELVIS, clamp((y - 0.08) * 6, 0, 1), Z_APRON); else L.b.push(PELVIS, x >= 0 ? HIPL : HIPR, 1 - low * 0.62, Z_APRON);
      L.c.push(1, 1, 1, 0); L.g.push(part);
    }
    for (let r = 0; r < n; r++) for (let s = 0; s < seg; s++) { const a = r * (seg + 1) + s, c = a + seg + 1; L.idx.push(a, c, a + 1, a + 1, c, c + 1); }
    L._orient(0, 0); g.apron = L.build(); }
  // ---- carried things (relative to the hand joint: -Y fingers, +Z thumb side)
  g.bag = new Loft().geo(box(0.085, 0.25, 0.22, 0, -0.27, 0), HANDL, Z_ACC).geo(box(0.01, 0.1, 0.01, 0, -0.11, 0.05), HANDL, Z_ACC).geo(box(0.01, 0.1, 0.01, 0, -0.11, -0.05), HANDL, Z_ACC).geo(box(0.087, 0.03, 0.222, 0, -0.158, 0), HANDL, Z_ACC, [0.12, 0.08, 0.06]).build();
  g.gun = new Loft().geo(box(0.03, 0.17, 0.042, 0, -0.16, 0.012), HANDR, Z_ACC).geo(box(0.026, 0.04, 0.09, 0, -0.105, -0.038, [0.25, 0, 0]), HANDR, Z_ACC).build();
  g.towel = new Loft().geo(box(0.13, 0.36, 0.02, 0.105, -0.15, 0.115), CHEST, Z_ACC).geo(box(0.13, 0.36, 0.02, 0.105, -0.15, -0.125), CHEST, Z_ACC).geo(box(0.13, 0.024, 0.255, 0.105, 0.035, -0.005), CHEST, Z_ACC).build();
  g.badge = new Loft().geo(box(0.05, 0.034, 0.012, 0.075, 0.3, 0.117, [-0.1, 0.25, 0]), SPINE, Z_ACC).build();
  // props: one geometry with every object; uv.x of each vertex block = its id, the instance shows one of them
  g.prop = buildProps(lo);
  return g;
}
const PROPS = ['phone', 'glass', 'bottle', 'shaker', 'mic', 'tray', 'cloth', 'clipboard', 'cup', 'wrench', 'broom', 'baton', 'fork', 'radio', 'lamp', 'box', 'knit', 'helmet', 'mug'];
function buildProps(lo) {
  const PI = Math.PI, L = new Loft();
  const box = (w, h, d, x, y, z, r) => T(new THREE.BoxGeometry(w, h, d), { r, t: [x, y, z] });
  const cyl = (a, b, h, x, y, z, r, n = 8) => T(new THREE.CylinderGeometry(a, b, h, lo ? 6 : n), { r, t: [x, y, z] });
  const put = (id, geo, col) => { const a = geo.attributes.uv; for (let i = 0; i < a.count; i++) a.setXY(i, PROPS.indexOf(id), 0); L.geo(geo, HANDR, Z_ACC, col); };
  // hand frame: fingers point to -Y, thumb to +Z, palm to +X for the right hand. Things held upright use +Z as "up".
  put('phone', box(0.012, 0.13, 0.064, 0.026, -0.125, 0.012), [0.03, 0.035, 0.045]); put('phone', box(0.002, 0.115, 0.056, 0.033, -0.125, 0.012), [0.35, 0.6, 0.85]);
  put('glass', cyl(0.034, 0.028, 0.1, 0.045, -0.12, 0.012, [PI / 2, 0, 0]), [0.95, 0.42, 0.3]); put('glass', cyl(0.036, 0.0345, 0.035, 0.045, -0.12, 0.078, [PI / 2, 0, 0]), [0.8, 0.9, 0.95]); put('glass', box(0.004, 0.004, 0.09, 0.06, -0.125, 0.085, [0.3, 0.2, 0]), [1, 0.85, 0.2]);
  put('bottle', cyl(0.034, 0.034, 0.16, 0.045, -0.12, 0.0, [PI / 2, 0, 0]), [0.06, 0.3, 0.16]); put('bottle', cyl(0.012, 0.03, 0.06, 0.045, -0.12, 0.11, [PI / 2, 0, 0]), [0.06, 0.3, 0.16]); put('bottle', cyl(0.013, 0.013, 0.06, 0.045, -0.12, 0.165, [PI / 2, 0, 0]), [0.85, 0.65, 0.25]); put('bottle', cyl(0.0348, 0.0348, 0.07, 0.045, -0.12, -0.005, [PI / 2, 0, 0]), [0.95, 0.9, 0.75]);
  put('shaker', cyl(0.043, 0.034, 0.13, 0.045, -0.12, -0.01, [PI / 2, 0, 0], 12), [0.75, 0.78, 0.82]); put('shaker', cyl(0.024, 0.043, 0.05, 0.045, -0.12, 0.08, [PI / 2, 0, 0], 12), [0.85, 0.88, 0.92]); put('shaker', cyl(0.02, 0.022, 0.025, 0.045, -0.12, 0.115, [PI / 2, 0, 0], 12), [0.6, 0.63, 0.68]);
  put('mic', cyl(0.014, 0.018, 0.16, 0.035, -0.12, 0.02, [PI / 2, 0, 0]), [0.04, 0.04, 0.05]); put('mic', T(new THREE.SphereGeometry(0.03, lo ? 6 : 10, lo ? 4 : 8), { t: [0.035, -0.12, 0.12] }), [0.75, 0.76, 0.8]); put('mic', cyl(0.024, 0.024, 0.01, 0.035, -0.12, 0.1, [PI / 2, 0, 0]), [0.95, 0.72, 0.3]);
  // tray on the flat palm: palm normal +X is up
  put('tray', cyl(0.185, 0.175, 0.012, 0.036, -0.1, 0, [0, 0, PI / 2], 20), [0.2, 0.2, 0.24]); put('tray', cyl(0.026, 0.02, 0.09, 0.085, -0.03, 0.07, [0, 0, PI / 2]), [0.95, 0.45, 0.35]); put('tray', cyl(0.026, 0.02, 0.09, 0.085, -0.16, 0.05, [0, 0, PI / 2]), [0.35, 0.85, 0.8]); put('tray', cyl(0.03, 0.012, 0.1, 0.09, -0.11, -0.08, [0, 0, -PI / 2]), [0.95, 0.85, 0.35]);
  put('cloth', box(0.018, 0.13, 0.12, 0.026, -0.13, 0.01, [0, 0.1, 0.1]), [0.88, 0.9, 0.92]);
  put('clipboard', box(0.008, 0.29, 0.21, 0.028, -0.16, 0.05), [0.36, 0.22, 0.12]); put('clipboard', box(0.003, 0.25, 0.18, 0.034, -0.17, 0.05), [0.93, 0.93, 0.9]); put('clipboard', box(0.012, 0.03, 0.08, 0.034, -0.03, 0.05), [0.7, 0.72, 0.75]);
  put('cup', cyl(0.036, 0.027, 0.085, 0.045, -0.12, 0.01, [PI / 2, 0, 0]), [0.95, 0.95, 0.93]); put('cup', cyl(0.037, 0.037, 0.012, 0.045, -0.12, 0.056, [PI / 2, 0, 0]), [0.35, 0.2, 0.12]);
  put('wrench', box(0.01, 0.03, 0.24, 0.028, -0.12, 0.05), [0.62, 0.65, 0.7]); put('wrench', box(0.014, 0.065, 0.05, 0.028, -0.12, 0.18), [0.62, 0.65, 0.7]);
  put('broom', cyl(0.012, 0.012, 1.35, 0.035, -0.12, -0.18, [PI / 2, 0, 0], 6), [0.62, 0.42, 0.22]); put('broom', box(0.07, 0.36, 0.13, 0.035, -0.12, -0.9), [0.85, 0.68, 0.3]);
  put('baton', cyl(0.016, 0.014, 0.52, 0.03, -0.12, 0.16, [PI / 2, 0, 0]), [0.03, 0.03, 0.035]);
  put('fork', box(0.004, 0.012, 0.19, 0.025, -0.13, 0.06), [0.8, 0.82, 0.85]);
  put('radio', box(0.03, 0.06, 0.12, 0.035, -0.12, 0.02), [0.05, 0.05, 0.06]); put('radio', cyl(0.004, 0.004, 0.12, 0.035, -0.14, 0.13, [PI / 2, 0, 0], 5), [0.05, 0.05, 0.06]);
  put('lamp', cyl(0.018, 0.018, 0.12, 0.035, -0.12, 0.02, [PI / 2, 0, 0]), [0.05, 0.05, 0.06]); put('lamp', cyl(0.028, 0.02, 0.04, 0.035, -0.12, 0.1, [PI / 2, 0, 0]), [1.6, 1.5, 1.2]);
  // a carton between both hands, knitting on two needles, a racing helmet by its strap, an enamel mug
  put('box', box(0.36, 0.3, 0.27, 0.218, -0.17, 0.02), [0.62, 0.43, 0.24]); put('box', box(0.362, 0.062, 0.272, 0.218, -0.17, 0.02), [0.86, 0.74, 0.5]); put('box', box(0.12, 0.302, 0.05, 0.218, -0.17, 0.06), [0.2, 0.3, 0.42]);
  for (const m of [1, -1]) { put('knit', cyl(0.0035, 0.0035, 0.3, 0.075, -0.13, 0.03, [0.9, 0, m * 0.75], 5), [0.85, 0.72, 0.5]); } for (let i = 0; i < 7; i++) put('knit', box(0.13, 0.012, 0.044, 0.08, -0.13 - 0.004 * i, -0.01 - i * 0.043, [0.08 * (i % 2 ? 1 : -1), 0, 0]), i % 2 ? [0.93, 0.89, 0.8] : [0.72, 0.13, 0.17]);
  put('helmet', T(new THREE.SphereGeometry(0.135, lo ? 8 : 16, lo ? 6 : 11, 0, PI * 2, 0, PI * 0.72), { r: [-PI / 2, 0, 0], t: [-0.03, -0.25, 0.0] }), [0.95, 0.95, 0.93]); put('helmet', T(new THREE.SphereGeometry(0.1375, lo ? 8 : 14, 5, PI * 0.02, PI * 0.96, PI * 0.36, PI * 0.2), { r: [-PI / 2, 0, 0], t: [-0.03, -0.25, 0.0] }), [0.08, 0.1, 0.14]); put('helmet', T(new THREE.TorusGeometry(0.136, 0.006, 4, lo ? 10 : 20), { r: [0, PI / 2, 0], t: [-0.03, -0.25, 0.0] }), [0.12, 0.39, 0.79]); put('helmet', box(0.012, 0.09, 0.02, 0.0, -0.1, 0), [0.1, 0.1, 0.12]);
  put('mug', cyl(0.039, 0.037, 0.085, 0.05, -0.12, 0.01, [PI / 2, 0, 0], 12), [0.18, 0.37, 0.66]); put('mug', cyl(0.0405, 0.0405, 0.008, 0.05, -0.12, 0.053, [PI / 2, 0, 0], 12), [0.95, 0.95, 0.93]); put('mug', cyl(0.034, 0.034, 0.003, 0.05, -0.12, 0.0572, [PI / 2, 0, 0], 10), [0.12, 0.06, 0.03]);
  return L.build();
}

// ------------------------------------------------------------------ painted atlases
// faces: 4 x 6 cells (the last eight for the cast; the irises are drawn by the shader, which moves them), x -0.085..0.085 and y 0.045..0.265 above the head joint. Alpha over the skin colour.
const FACES = ['m0', 'm1', 'mSmile', 'mStern', 'mOld', 'mStache', 'mTired', 'mWink', 'f0', 'f1', 'fSmile', 'fStern', 'fOld', 'fMake', 'fStage', 'fShy', 'mPatch', 'mSlick', 'mYoung', 'fTired', 'fScar', 'fBold', 'fWise', 'fGrand'];
const IRIS = ['#3b2415', '#4a2f1a', '#2f4d33', '#2b3f57', '#3b2415', '#51361d'];
function faceAtlas() {
  const N = 256;
  return canvasTexture(N * 4, N * 6, (c) => {
    FACES.forEach((name, i) => {
      const fem = name[0] === 'f', X = (x) => (x + 0.085) / 0.17 * N, Y = (y) => N - (y - 0.045) / 0.22 * N, K = N / 0.17;
      c.save(); c.translate((i % 4) * N, (i / 4 | 0) * N); c.beginPath(); c.rect(1, 1, N - 2, N - 2); c.clip(); c.lineCap = 'round'; c.lineJoin = 'round';
      const blob = (x, y, rx, ry, col) => { const g = c.createRadialGradient(0, 0, 0, 0, 0, 1); g.addColorStop(0, col); g.addColorStop(1, col.replace(/[\d.]+\)$/, '0)')); c.save(); c.translate(X(x), Y(y)); c.scale(rx * K, ry * N / 0.22); c.fillStyle = g; c.beginPath(); c.arc(0, 0, 1, 0, 7); c.fill(); c.restore(); };
      const smile = /Smile|Wink|Stage|Shy|Young/.test(name) ? 1 : /Slick|Wise|Grand|Bold/.test(name) ? 0.48 : /Stern|Scar/.test(name) ? -0.7 : name === 'fTired' ? -0.3 : 0.15, make = /Make|Stage|Scar|Grand/.test(name), old = /Old|Tired|Patch|Wise|Grand/.test(name);
      // soft modelling: sockets, cheeks, nose, chin
      for (const s of [-1, 1]) { blob(s * 0.033, 0.192, 0.026, 0.02, 'rgba(60,22,14,0.32)'); blob(s * 0.05, 0.135, 0.028, 0.024, fem ? 'rgba(214,70,70,0.17)' : 'rgba(170,60,45,0.13)'); blob(s * 0.013, 0.143, 0.012, 0.012, 'rgba(50,18,12,0.3)'); }
      blob(0, 0.131, 0.024, 0.009, 'rgba(50,18,12,0.32)'); blob(0, 0.088, 0.026, 0.008, 'rgba(50,18,12,0.26)'); blob(0, 0.056, 0.05, 0.012, 'rgba(40,14,10,0.25)');
      if (/Stache|mTired|m1|Slick/.test(name)) { blob(0, 0.085, 0.07, 0.045, 'rgba(30,22,22,0.3)'); blob(0.045, 0.1, 0.03, 0.05, 'rgba(30,22,22,0.22)'); blob(-0.045, 0.1, 0.03, 0.05, 'rgba(30,22,22,0.22)'); }
      for (const s of [-1, 1]) {
        const ex = s * 0.0325, ey = 0.1835, w = fem ? 0.0192 : 0.0168, h = (fem ? 0.0108 : 0.0084) * (/Stern|Tired/.test(name) || i > 15 ? 0.8 : 1), closed = name === 'mWink' && s > 0; if (name === 'mPatch' && s < 0) continue;
        if (make) { blob(ex, ey + 0.009, 0.026, 0.016, name === 'fStage' ? 'rgba(30,150,190,0.75)' : name === 'fScar' ? 'rgba(20,20,28,0.7)' : name === 'fGrand' ? 'rgba(20,110,80,0.45)' : 'rgba(150,60,120,0.5)'); }
        const eye = () => { c.beginPath(); c.moveTo(X(ex - w), Y(ey - 0.001)); c.quadraticCurveTo(X(ex - s * 0.002), Y(ey + h * 2.05), X(ex + w), Y(ey + (s > 0 ? 0.0025 : -0.001))); c.quadraticCurveTo(X(ex), Y(ey - h * 1.45), X(ex - w), Y(ey - 0.001)); };
        if (!closed) {
          eye(); c.fillStyle = '#efe9e2'; c.fill(); c.save(); eye(); c.clip(); c.fillStyle = 'rgba(30,12,8,0.35)'; c.fillRect(X(ex - w), Y(ey + h * 1.6), 2 * w * K, h * 0.55 * N / 0.22); c.restore();
        }
        c.strokeStyle = fem ? '#140a0a' : 'rgba(35,18,12,0.9)'; c.lineWidth = fem ? 4.4 : 3.2; c.beginPath(); c.moveTo(X(ex - w - (fem && s < 0 ? 0.004 : 0)), Y(ey + (s < 0 && fem ? 0.0028 : -0.0008)));
        c.quadraticCurveTo(X(ex - s * 0.002), Y(ey + (closed ? -h : h) * 2.1), X(ex + w + (fem && s > 0 ? 0.004 : 0)), Y(ey + (s > 0 && fem ? 0.0028 : 0))); c.stroke();
        c.strokeStyle = 'rgba(50,20,14,0.4)'; c.lineWidth = 1.6; c.beginPath(); c.moveTo(X(ex - w * 0.8), Y(ey + h * 1.55)); c.quadraticCurveTo(X(ex), Y(ey + h * 2.6), X(ex + w * 0.8), Y(ey + h * 1.6)); c.stroke();
        // brows: inner end low when stern
        const inn = /Stern|Scar|Bold/.test(name) ? -0.004 : /Shy|Tired/.test(name) ? 0.004 : 0, by = 0.2075 + (fem ? 0.0035 : 0); c.strokeStyle = old && !/Tired/.test(name) ? 'rgba(150,140,132,0.9)' : 'rgba(26,15,10,0.86)'; c.lineWidth = /Bold/.test(name) ? 6.4 : name === 'mYoung' ? 9 : fem ? 4.2 : 7.4;
        c.beginPath(); c.moveTo(X(s * 0.014), Y(by + inn)); c.quadraticCurveTo(X(s * 0.034), Y(by + 0.0085 + (name === 'mSlick' && s > 0 ? 0.005 : 0)), X(s * 0.053), Y(by - 0.001)); c.stroke(); if (name === 'fScar' && s > 0) { c.strokeStyle = 'rgba(214,150,130,0.95)'; c.lineWidth = 3.6; c.beginPath(); c.moveTo(X(0.047), Y(0.228)); c.lineTo(X(0.039), Y(0.2)); c.moveTo(X(0.036), Y(0.168)); c.lineTo(X(0.031), Y(0.146)); c.stroke(); } if (name === 'fTired') { c.strokeStyle = 'rgba(60,20,30,0.42)'; c.lineWidth = 4; c.beginPath(); c.moveTo(X(s * 0.021), Y(0.1725)); c.quadraticCurveTo(X(s * 0.034), Y(0.1635), X(s * 0.049), Y(0.1735)); c.stroke(); }
        if (old) { c.strokeStyle = 'rgba(70,30,22,0.35)'; c.lineWidth = 2; c.beginPath(); c.moveTo(X(s * 0.02), Y(0.168)); c.quadraticCurveTo(X(s * 0.034), Y(0.162), X(s * 0.05), Y(0.17)); c.moveTo(X(s * 0.024), Y(0.142)); c.quadraticCurveTo(X(s * 0.037), Y(0.125), X(s * 0.034), Y(0.105)); c.stroke(); }
        if (smile > 0.5) { c.strokeStyle = 'rgba(70,28,20,0.3)'; c.lineWidth = 2; c.beginPath(); c.moveTo(X(s * 0.024), Y(0.136)); c.quadraticCurveTo(X(s * 0.036), Y(0.122), X(s * 0.035), Y(0.108)); c.stroke(); }
      }
      // nostrils and mouth
      c.fillStyle = 'rgba(35,12,8,0.55)'; for (const s of [-1, 1]) { c.beginPath(); c.ellipse(X(s * 0.0062), Y(0.1385), 3.4, 2, 0, 0, 7); c.fill(); }
      const my = 0.1095, mw = (fem ? 0.0205 : 0.0225) * (smile > 0.5 ? 1.16 : 1), cu = smile * 0.0052, lip = make ? (name === 'fScar' ? 'rgba(70,20,34,0.95)' : /Stage|Grand/.test(name) ? 'rgba(200,16,60,0.95)' : 'rgba(178,24,52,0.9)') : fem ? 'rgba(186,62,70,0.66)' : 'rgba(140,58,50,0.42)';
      c.fillStyle = lip; c.beginPath(); c.moveTo(X(-mw), Y(my + cu)); c.quadraticCurveTo(X(-0.008), Y(my + (fem ? 0.0095 : 0.0068)), X(0), Y(my + (fem ? 0.0062 : 0.0045))); c.quadraticCurveTo(X(0.008), Y(my + (fem ? 0.0095 : 0.0068)), X(mw), Y(my + cu)); c.quadraticCurveTo(X(0), Y(my - (fem ? 0.0165 : 0.0125)), X(-mw), Y(my + cu)); c.fill();
      if (/Smile|Stage|Young/.test(name)) { c.fillStyle = '#f4efe8'; c.beginPath(); c.moveTo(X(-mw * 0.8), Y(my + cu * 0.7)); c.quadraticCurveTo(X(0), Y(my + 0.001), X(mw * 0.8), Y(my + cu * 0.7)); c.quadraticCurveTo(X(0), Y(my - 0.0105), X(-mw * 0.8), Y(my + cu * 0.7)); c.fill(); }
      c.strokeStyle = 'rgba(50,14,12,0.85)'; c.lineWidth = 2.6; c.beginPath(); c.moveTo(X(-mw), Y(my + cu)); c.quadraticCurveTo(X(0), Y(my - cu * 0.9 + 0.0005), X(mw), Y(my + cu)); c.stroke();
      if (name === 'mSlick') { c.strokeStyle = 'rgba(40,16,12,0.35)'; c.lineWidth = 2.2; c.beginPath(); c.moveTo(X(-0.034), Y(0.128)); c.quadraticCurveTo(X(-0.041), Y(0.114), X(-0.035), Y(0.1)); c.stroke(); }
      if (/Stache|Patch/.test(name)) { c.fillStyle = name === 'mPatch' ? 'rgba(236,232,224,0.97)' : 'rgba(28,17,11,0.95)'; c.beginPath(); c.moveTo(X(0), Y(0.1265)); c.quadraticCurveTo(X(0.02), Y(0.131), X(0.031), Y(0.108)); c.quadraticCurveTo(X(0.015), Y(0.115), X(0), Y(0.1145)); c.quadraticCurveTo(X(-0.015), Y(0.115), X(-0.031), Y(0.108)); c.quadraticCurveTo(X(-0.02), Y(0.131), X(0), Y(0.1265)); c.fill(); }
      if (name === 'fStage') { c.fillStyle = '#fff6c8'; for (const s of [-1, 1]) for (let k = 0; k < 3; k++) { c.beginPath(); c.arc(X(s * (0.052 + k * 0.006)), Y(0.178 - k * 0.009), 2.6, 0, 7); c.fill(); } }
      c.restore();
    });
  });
}
// prints: 4 x 5 cells wrapped round the torso (front at the centre), y -0.15..0.51. R = accent colour, G = white, B = dark.
const PRINTS = ['plain', 'stripes', 'hawaii', 'shirt', 'suit', 'vest', 'hivis', 'police', 'security', 'sunset', 'open', 'led', 'tux', 'dots', 'overall', 'scrub', 'race', 'biker', 'jersey', 'boiler'];
function printAtlas() {
  const N = 256, RND = makeRng(77);
  return canvasTexture(N * 8, N * 10, (c, W, H) => {
    c.fillStyle = '#000'; c.fillRect(0, 0, W, H); c.globalCompositeOperation = 'source-over';
    PRINTS.forEach((name, i) => {
      c.save(); c.scale(2, 2); c.translate((i % 4) * N, (i / 4 | 0) * N); c.beginPath(); c.rect(0, 0, N, N); c.clip();
      const Y = (y) => N - (y + 0.15) / 0.66 * N, A = '#f00', Wh = '#0f0', D = '#00f', M = N / 2; // x: 1 px = 1.4 degrees
      const poly = (col, pts) => { c.fillStyle = col; c.beginPath(); pts.forEach(([x, y], k) => (k ? c.lineTo(M + x, Y(y)) : c.moveTo(M + x, Y(y)))); c.fill(); };
      const line = (col, w, pts) => { c.strokeStyle = col; c.lineWidth = w; c.beginPath(); pts.forEach(([x, y], k) => (k ? c.lineTo(M + x, Y(y)) : c.moveTo(M + x, Y(y)))); c.stroke(); };
      const dot = (col, x, y, r) => { c.fillStyle = col; c.beginPath(); c.arc(M + x, Y(y), r, 0, 7); c.fill(); };
      const text = (t, x, y, px, col = Wh) => { c.fillStyle = col; c.font = `bold ${px}px Arial, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; for (const o of [0, -N, N]) c.fillText(t, M + x + o, Y(y)); };
      const vee = (col, w, top, bot) => poly(col, [[-w, top], [w, top], [0, bot]]), D3 = 'rgba(0,0,90,1)', faint = 'rgb(0,0,60)';
      if (name === 'stripes') for (let y = -0.13; y < 0.5; y += 0.058) { c.fillStyle = A; c.fillRect(0, Y(y + 0.026), N, 10); }
      if (name === 'hawaii') for (let k = 0; k < 46; k++) { const x = RND() * N, y = RND() * N, r = 7 + RND() * 6; c.fillStyle = k % 3 ? 'rgb(235,0,0)' : 'rgb(0,220,0)'; for (let q = 0; q < 5; q++) { const a = q / 5 * TAU + k; c.beginPath(); c.ellipse(x + Math.cos(a) * r * 0.62, y + Math.sin(a) * r * 0.62, r * 0.5, r * 0.32, a, 0, 7); c.fill(); } c.fillStyle = faint; c.beginPath(); c.arc(x, y, 1.8, 0, 7); c.fill(); }
      if (name === 'dots') for (let y = 0, r = 0; y < N; y += 17, r++) for (let x = (r % 2) * 9; x < N; x += 18) { c.fillStyle = 'rgb(0,230,0)'; c.beginPath(); c.arc(x, y, 3.4, 0, 7); c.fill(); }
      const placket = () => { line(faint, 2, [[0, 0.46], [0, -0.15]]); for (let y = 0.4; y > -0.1; y -= 0.075) dot('rgb(0,0,120)', 0, y, 1.8); };
      const tie = (col) => poly(col, [[-5, 0.485], [5, 0.485], [3, 0.455], [8, 0.17], [0, 0.135], [-8, 0.17], [-3, 0.455]]);
      const collar = (col = 'rgb(0,0,46)') => { line(col, 2.5, [[-22, 0.5], [-14, 0.435], [0, 0.48], [14, 0.435], [22, 0.5]]); };
      if (name === 'shirt') { placket(); tie(A); collar(); line(faint, 1.5, [[20, 0.36], [38, 0.36], [38, 0.29], [29, 0.275], [20, 0.29], [20, 0.36]]); }
      const jacket = (lap, tieCol, bow) => {
        poly(Wh, [[-26, 0.52], [26, 0.52], [0, 0.18]]); if (bow) poly(tieCol, [[-13, 0.482], [0, 0.467], [13, 0.482], [13, 0.446], [0, 0.46], [-13, 0.446]]); else tie(tieCol);
        for (const s of [-1, 1]) { poly(lap, [[s * 24, 0.52], [s * 37, 0.5], [s * 38, 0.38], [s * 31, 0.375], [s * 31, 0.35], [0, 0.17], [s * 1, 0.2]]); line('rgb(0,0,110)', 1.6, [[s * 37, 0.5], [s * 38, 0.38], [s * 31, 0.375], [s * 31, 0.35], [0, 0.17]]); line(faint, 2, [[s * 30, 0.02], [s * 50, 0.02]]); }
        line('rgb(0,0,110)', 2, [[0, 0.17], [2, -0.15]]); dot('rgb(0,0,200)', 4, 0.14, 2.4); dot('rgb(0,0,200)', 4, 0.07, 2.4);
      };
      if (name === 'suit') { jacket('rgb(0,0,24)', A); poly('rgb(0,170,0)', [[30, 0.36], [40, 0.365], [40, 0.345], [30, 0.345]]); }
      if (name === 'tux') jacket('rgb(150,0,60)', 'rgb(0,0,255)', true);
      if (name === 'vest') { c.fillStyle = Wh; c.fillRect(0, 0, N, Y(0.36)); poly(Wh, [[-34, 0.52], [34, 0.52], [0, 0.23]]); poly('#000', [[-37, 0.52], [-64, 0.52], [-64, 0.3], [0, 0.2], [64, 0.3], [64, 0.52], [37, 0.52], [0, 0.235]]); poly('#000', [[-128, 0.5], [-90, 0.5], [-64, 0.3], [64, 0.3], [90, 0.5], [128, 0.5], [128, 0.3], [-128, 0.3]].slice(0)); poly(Wh, [[-33, 0.52], [33, 0.52], [0, 0.24]]); poly(A, [[-13, 0.485], [0, 0.468], [13, 0.485], [13, 0.445], [0, 0.46], [-13, 0.445]]); line('rgb(0,0,110)', 1.6, [[0, 0.235], [0, -0.15]]); for (let y = 0.2; y > -0.02; y -= 0.06) dot('rgb(200,0,0)', 3, y, 2.2); line(faint, 2, [[-34, 0.1], [-18, 0.095]]); line(faint, 2, [[18, 0.095], [34, 0.1]]); }
      if (name === 'hivis') { for (const y of [0.3, 0.1]) { c.fillStyle = 'rgb(0,200,0)'; c.fillRect(0, Y(y), N, 15); } for (const x of [-46, 46]) { c.fillStyle = 'rgb(0,200,0)'; c.fillRect(M + x - 7, 0, 14, Y(0.3)); } for (const x of [18, 238]) { c.fillStyle = 'rgb(0,200,0)'; c.fillRect(x - 7, 0, 14, Y(0.3)); } line('rgb(0,0,150)', 2.5, [[0, 0.5], [0, -0.15]]); }
      if (name === 'police') { placket(); collar('rgb(0,0,110)'); for (const s of [-1, 1]) { line('rgb(0,0,110)', 2, [[s * 20, 0.35], [s * 42, 0.35], [s * 42, 0.26], [s * 20, 0.26], [s * 20, 0.35]]); line('rgb(0,0,110)', 2, [[s * 20, 0.33], [s * 42, 0.33]]); } poly(A, [[26, 0.42], [36, 0.42], [37, 0.39], [31, 0.365], [25, 0.39]]); poly('rgb(0,200,0)', [[-42, 0.375], [-20, 0.375], [-20, 0.36], [-42, 0.36]]); text('POLICÍA', 128, 0.36, 21); c.fillStyle = 'rgb(0,0,255)'; c.fillRect(0, Y(0.085), N, 15); poly('rgb(210,60,0)', [[-7, 0.083], [7, 0.083], [7, 0.05], [-7, 0.05]]); for (const x of [-52, 48, 70, -78]) { c.fillStyle = 'rgb(0,0,230)'; c.fillRect(M + x, Y(0.08), 15, 28); } }
      if (name === 'security') { text('SEGURIDAD', 128, 0.37, 19); text('SEGURIDAD', 31, 0.36, 7); }
      if (name === 'sunset') { c.save(); c.beginPath(); c.arc(M, Y(0.29), 27, 0, 7); c.clip(); c.fillStyle = A; c.fillRect(0, 0, N, N); c.fillStyle = '#000'; for (let k = 0; k < 5; k++) c.fillRect(0, Y(0.265) + k * 7, N, 1.5 + k * 0.8); c.restore(); line('rgb(0,230,0)', 3, [[-32, 0.2], [-16, 0.213], [0, 0.2], [16, 0.213], [32, 0.2]]); }
      if (name === 'open') { poly(Wh, [[-24, 0.52], [24, 0.52], [15, 0.2], [19, -0.15], [-19, -0.15], [-15, 0.2]]); for (const s of [-1, 1]) { line('rgb(0,0,120)', 3, [[s * 24, 0.52], [s * 15, 0.2], [s * 19, -0.15]]); line(faint, 2, [[s * 26, 0.33], [s * 46, 0.33], [s * 46, 0.24], [s * 26, 0.24], [s * 26, 0.33]]); } }
      if (name === 'led') { for (const s of [-1, 1]) { line(A, 7, [[s * 8, 0.5], [s * 40, 0.34], [s * 22, 0.12], [s * 40, -0.02], [s * 40, -0.15]]); line(A, 5, [[s * 128, 0.45], [s * 96, 0.3], [s * 112, 0.05], [s * 100, -0.15]]); } line(A, 5, [[-22, 0.12], [0, 0.2], [22, 0.12]]); }
      if (name === 'overall') { c.fillStyle = A; c.fillRect(0, Y(0.13), N, N); poly(A, [[-32, 0.33], [32, 0.33], [48, 0.12], [-48, 0.12]]); for (const s of [-1, 1]) { line(A, 11, [[s * 26, 0.32], [s * 36, 0.52]]); line(A, 11, [[s * 128, 0.2], [s * 92, 0.52]]); dot('rgb(0,220,0)', s * 26, 0.31, 4); } line('rgb(150,0,110)', 2, [[-17, 0.27], [17, 0.27], [15, 0.17], [-15, 0.17], [-17, 0.27]]); }
      if (name === 'race') { for (const s of [-1, 1]) { poly(A, [[s * 40, 0.52], [s * 62, 0.52], [s * 58, 0.095], [s * 44, 0.095], [s * 38, 0.2]]); poly(A, [[s * 128, 0.52], [s * 104, 0.52], [s * 114, 0.095], [s * 128, 0.095]]); } line('rgb(0,0,120)', 2.5, [[0, 0.5], [0, -0.15]]); collar('rgb(0,0,140)'); poly(A, [[-22, 0.5], [-10, 0.47], [-10, 0.445], [-26, 0.47]]); dot(Wh, -20, 0.33, 14); line('rgb(0,0,255)', 2, [[-27, 0.33], [-13, 0.33]]); text('21', -20, 0.33, 17, D); text('21', 128, 0.32, 44, D); text('PISTA NORTE', 22, 0.37, 7, D); c.fillStyle = 'rgb(0,0,90)'; c.fillRect(0, Y(0.085), N, 11); }
      if (name === 'biker') { const E = 'rgb(0,0,150)'; line(E, 3.4, [[-20, 0.5], [-4, 0.34], [6, 0.1], [6, -0.15]]); line('rgb(0,190,0)', 1.4, [[-20, 0.5], [-4, 0.34], [6, 0.1], [6, -0.15]]); poly('rgb(0,0,60)', [[-22, 0.52], [-6, 0.36], [-32, 0.4]]); poly('rgb(0,0,60)', [[14, 0.52], [2, 0.36], [30, 0.4]]); for (const s of [-1, 1]) { for (let y = 0.44; y > 0.36; y -= 0.026) line('rgb(0,0,110)', 2, [[s * 40, y], [s * 90, y + 0.008]]); line(E, 2.4, [[s * 22, 0.14], [s * 44, 0.18]]); line(E, 2, [[s * 58, 0.36], [s * 50, 0.0], [s * 54, -0.15]]); } line(E, 2, [[-128, 0.37], [-92, 0.35]]); line(E, 2, [[128, 0.37], [92, 0.35]]); text('CROMADOS', 128, 0.31, 15, A); line(A, 3.4, [[96, 0.215], [116, 0.255], [128, 0.2]]); line(A, 3.4, [[-128, 0.2], [-116, 0.255], [-96, 0.215]]); c.fillStyle = 'rgb(0,0,130)'; c.fillRect(0, Y(0.055), N, 9); }
      if (name === 'jersey') { for (let x = -126; x < 128; x += 7) line('rgb(0,0,46)', 1.6, [[x, 0.42], [x, -0.1]]); for (const x of [-34, 0, 34]) for (const q of [0, Math.PI]) line('rgb(0,0,105)', 3, Array.from({ length: 34 }, (_, k) => [x + Math.sin(k * 0.62 + q) * 4.6, 0.42 - k * 0.0155])); for (const y of [0.485, 0.47, -0.105, -0.12, -0.135]) line('rgb(0,0,90)', 1.8, [[-128, y], [128, y]]); }
      if (name === 'boiler') { line('rgb(0,0,150)', 3.4, [[0, 0.5], [0, -0.15]]); line('rgb(0,150,0)', 1.2, [[0, 0.5], [0, -0.15]]); collar('rgb(0,0,120)'); for (const s of [-1, 1]) { line('rgb(0,0,95)', 2, [[s * 18, 0.36], [s * 42, 0.36], [s * 42, 0.25], [s * 30, 0.235], [s * 18, 0.25], [s * 18, 0.36]]); line('rgb(0,0,95)', 2.4, [[s * 18, 0.335], [s * 42, 0.335]]); line('rgb(0,0,70)', 1.8, [[s * 62, 0.45], [s * 60, -0.15]]); line('rgb(0,0,80)', 2, [[s * 26, 0.02], [s * 40, -0.09]]); } poly(A, [[20, 0.4], [40, 0.4], [40, 0.375], [20, 0.375]]); line('rgb(0,0,80)', 2, [[-128, 0.09], [128, 0.09]]); line('rgb(0,0,70)', 1.8, [[128, 0.4], [90, 0.4]]); line('rgb(0,0,70)', 1.8, [[-128, 0.4], [-90, 0.4]]); }
      if (name === 'scrub') { line('rgb(0,0,90)', 3, [[-22, 0.52], [0, 0.36], [22, 0.52]]); line(faint, 2, [[22, 0.33], [42, 0.33], [42, 0.24], [22, 0.24], [22, 0.33]]); poly(Wh, [[26, 0.345], [30, 0.345], [30, 0.3], [26, 0.3]]); line('rgb(0,0,150)', 4, [[-20, 0.5], [-26, 0.3], [-12, 0.2]]); line('rgb(0,0,150)', 4, [[20, 0.5], [15, 0.36], [4, 0.24]]); }
      c.restore();
    });
  }, { srgb: false });
}

// ------------------------------------------------------------------ shaders
const PED_VERT = `
attribute vec4 aB; attribute vec3 aPF; attribute vec3 aNF; attribute vec4 aC; attribute float iRow; attribute vec4 iCol;
uniform highp sampler2D uRig;
flat varying int vRow; flat varying vec4 vICol; varying vec4 vPC; varying vec3 vBind; varying vec2 vPu; varying float vZone;
vec4 pTex( int i ) { return texelFetch( uRig, ivec2( i, int( iRow + 0.5 ) ), 0 ); }
void pedSkin( inout vec3 P, inout vec3 N ) {
  vec4 p3 = pTex( 51 ), p4 = pTex( 52 ), p5 = pTex( 53 );
  float z = aB.w, fem = p3.w;
  P = mix( position, aPF, fem ); N = normalize( mix( normal, aNF, fem ) );
  vRow = int( iRow + 0.5 ); vICol = iCol; vPC = aC; vPu = uv; vZone = z;
  if ( z == 6.0 ) { // skirt: unit tube -> waist .. hem
    vec4 p8 = pTex( 56 ); float t = uv.y, w = smoothstep( 0.0, 0.3, t );
    float a = atan( P.x, -P.z ), fold = cos( a * 9.0 ) * 0.016 * t * p8.y * 6.0;
    float ru = mix( mix( 0.16, 0.146, fem ), 0.19, w ) + p8.y * t + fold, rf = mix( 0.094, 0.12, w ) + p8.y * t + fold, rb = mix( 0.102, 0.146, w ) + p8.y * t + fold;
    vec3 n0 = normalize( vec3( P.x / ru, 0.0, P.z / ( P.z > 0.0 ? rf : rb ) ) + vec3( 0.0, p8.y * 0.8, 0.0 ) + vec3( -sin( a * 9.0 ) * cos( a ), 0.0, -sin( a * 9.0 ) * sin( a ) ) * -0.35 * t * step( 0.03, p8.y ) );
    P = vec3( P.x * ru, 0.105 - t * p8.x, P.z * ( P.z > 0.0 ? rf : rb ) ); N = n0;
  }
  vBind = P;
  float hip = 1.0 - smoothstep( 0.0, 0.26, P.y );
  if ( z == 0.0 || z == 6.0 || z == 9.0 ) P.xz *= mix( p4.w, p5.w, hip );
  if ( z == 3.0 ) { P.xz += ( p5.w - 1.0 ) * vec2( P.x - sign( P.x ) * 0.02, P.z ) * smoothstep( -0.5, -0.1, P.y ); }
  if ( z == 1.0 ) P.x += sign( P.x ) * ( p4.w - 1.0 ) * 0.13;
  if ( z == 2.0 ) { // fingers close round what they hold: iCol.x left hand, iCol.y right hand, 0 flat .. 1 fist
    float g = P.x > 0.0 ? iCol.x : iCol.y, d = -0.108 - P.y;
    if ( g > 0.02 && d > 0.0 ) {
      float s = sign( P.x ), R = 0.036 / g, th = d / R, o = R + ( abs( P.x ) - 0.193 ) + 2.6 * d * d, ct = cos( th ), st = sin( th );
      P.y = -0.108 - o * st; P.x = s * ( 0.193 + o * ct - R );
      vec2 q = vec2( N.x * s, N.y ); N.x = s * ( q.x * ct + q.y * st ); N.y = q.y * ct - q.x * st;
    }
  }
  // cloth stands off the skin
  vec4 p0 = pTex( 48 ), p1 = pTex( 49 ), p2 = pTex( 50 ), p7 = pTex( 55 );
  float o = 0.0;
  if ( z == 0.0 ) { o = P.y > p1.w ? 0.005 + 0.009 * ( 1.0 - smoothstep( p1.w, p1.w + 0.14, P.y ) ) : P.y < 0.08 ? 0.003 : 0.0; if ( P.y > 0.47 ) o *= 0.3; }
  else if ( z == 1.0 ) { if ( P.y > p0.w ) o = 0.002 + 0.003 * smoothstep( 0.47, 0.4, P.y ) + 0.008 * ( 1.0 - smoothstep( p0.w, p0.w + 0.1, P.y ) ); }
  else if ( z == 3.0 ) { if ( P.y > p1.w && p1.w < 0.03 ) o = 0.006 + 0.007 * ( 1.0 - smoothstep( p1.w, p1.w + 0.1, P.y ) ); else if ( P.y > p2.w ) o = 0.004 + p7.w * smoothstep( -0.2, -0.85, P.y ) + 0.006 * ( 1.0 - smoothstep( p2.w, p2.w + 0.08, P.y ) ); }
  P += N * o;
  int a = int( aB.x + 0.5 ) * 3, b = int( aB.y + 0.5 ) * 3;
  if ( z == 7.0 && iCol.w >= 0.0 && iCol.x > 0.5 ) { P.x = -P.x; N = vec3( N.x, -N.y, -N.z ); a = b = 18; } // the other hand: mirrored (winding flips, so does the normal)
  vec4 r0 = mix( pTex( b ), pTex( a ), aB.z ), r1 = mix( pTex( b + 1 ), pTex( a + 1 ), aB.z ), r2 = mix( pTex( b + 2 ), pTex( a + 2 ), aB.z );
  vec4 q = vec4( P, 1.0 );
  if ( z == 7.0 && iCol.w >= 0.0 && abs( uv.x - iCol.w ) > 0.4 ) q = vec4( 0.0 ), r0 = r1 = r2 = vec4( 0.0 );
  P = vec3( dot( r0, q ), dot( r1, q ), dot( r2, q ) );
  N = normalize( vec3( dot( r0.xyz, N ), dot( r1.xyz, N ), dot( r2.xyz, N ) ) + vec3( 0.0, 1e-6, 0.0 ) );
}
`;
const PED_FRAG = `
uniform highp sampler2D uRig; uniform sampler2D uFace, uPrint; uniform float uNightLift, uPedT;
flat varying int vRow; flat varying vec4 vICol; varying vec4 vPC; varying vec3 vBind; varying vec2 vPu; varying float vZone;
vec3 pedGlow = vec3( 0.0 ); float pedRough = 0.8, pedMetal = 0.0;
vec4 pTexF( int i ) { return texelFetch( uRig, ivec2( i, vRow ), 0 ); }
vec4 cell( sampler2D t, float id, vec2 u, float den, float rows ) { u = clamp( u, 0.004, 0.996 ); vec2 c = vec2( mod( id, 4.0 ), rows - 1.0 - floor( id / 4.0 ) ); return textureLod( t, ( c + u ) / vec2( 4.0, rows ), clamp( log2( max( length( dFdx( vBind.xy ) ), length( dFdy( vBind.xy ) ) ) * den ), 0.0, 4.0 ) ); }
vec3 pedColor() {
  float z = floor( vZone + 0.5 ), y = vBind.y, ax = abs( vBind.x ); vec4 p0 = pTexF( 48 ); vec3 skin = p0.rgb, c = skin; float ao = vPC.r;
  if ( z == 7.0 || z == 9.0 ) { pedRough = vPC.a > 0.5 ? 0.45 : 0.62; c = vPC.a > 0.5 ? vPC.rgb : vICol.rgb * vPC.r; if ( vPC.a > 0.5 && vPC.r > 1.3 ) pedGlow = vPC.rgb; return c; }
  if ( z == 8.0 ) { c = pTexF( 52 ).rgb; pedRough = 0.55; c *= vPC.r * ( 0.86 + 0.14 * sin( vPu.x * 210.0 ) * sin( vPu.x * 77.0 + vBind.y * 9.0 ) ); return c; }
  vec4 p1 = pTexF( 49 ), p2 = pTexF( 50 ), p3 = pTexF( 51 ), p5 = pTexF( 53 ), p6 = pTexF( 54 ), p7 = pTexF( 55 ), p8 = pTexF( 56 ), p9 = pTexF( 57 ), p10 = pTexF( 58 );
  pedRough = 0.62; bool cloth = false; float led = 0.0, coat = step( 1.5, p10.w ), metal = p10.w - 2.0 * coat, mt = 0.0;
  float fr = step( 0.0, vBind.z );
  if ( z == 0.0 ) {
    float nk = p7.y, sk = 0.0;
    float cr = step( 0.46, y ) * step( length( vec2( ax, vBind.z * 1.2 ) ), 0.082 ); // round the neck, not by height: the shoulders are nearly flat
    if ( nk < 0.5 ) sk = cr;
    else if ( nk < 1.5 ) sk = max( cr, fr * step( 0.405 + ax * 1.35, y ) * step( ax, 0.1 ) );
    else if ( nk < 2.5 ) sk = max( step( 0.4 + smoothstep( 0.15, 0.118, ax ) * 0.2, y ), step( ax, 0.078 ) * step( mix( 0.462, 0.415, fr ) + ax * ax * 10.0, y ) );
    else if ( nk < 3.5 ) sk = 0.0;
    else sk = step( 0.415 + 0.01 * cos( ax * 40.0 ), y );
    if ( y < p1.w ) { sk = y > 0.085 ? 1.0 : 0.0; if ( sk < 0.5 ) { c = p2.rgb; cloth = true; if ( y > 0.045 && p1.w > 0.03 && p1.w < 0.1 ) { c = p9.rgb; pedRough = 0.4; } } }
    else if ( sk < 0.5 ) {
      c = p1.rgb; cloth = true; mt = metal; vec4 t = cell( uPrint, p6.w, vec2( 1.0 - vPu.x, ( y + 0.15 ) / 0.66 ), 700.0, 5.0 );
      if ( p7.z > 0.0 ) led = t.r; else c = mix( c, p5.rgb, t.r );
      c = mix( c, vec3( 0.86, 0.87, 0.88 ), t.g ); c = mix( c, c * 0.12, t.b ); c *= 1.0 - 0.18 * ( 1.0 - smoothstep( p1.w, p1.w + 0.012, y ) );
    }
    if ( sk > 0.5 ) c = skin;
  } else if ( z == 1.0 ) {
    if ( y > p0.w ) { c = p6.rgb; cloth = true; mt = metal; c *= 1.0 - 0.25 * ( 1.0 - smoothstep( p0.w, p0.w + 0.01, y ) ); if ( p6.w == 6.0 && y < 0.36 && y > 0.32 ) c = vec3( 0.8 ); if ( p7.z > 0.0 ) led = max( smoothstep( 0.035, 0.015, abs( vPu.x - 0.5 ) ), smoothstep( 0.012, 0.006, abs( mod( y + 0.05, 0.17 ) - 0.085 ) ) ); }
  } else if ( z == 2.0 ) { c = skin * mix( 1.0, 0.74, smoothstep( -0.128, -0.15, y ) * smoothstep( 0.0035, 0.001, abs( mod( vBind.z + 0.009, 0.019 ) - 0.0095 ) ) ); if ( p9.a < -0.5 ) { c = vec3( 0.86 ); cloth = true; } }
  else if ( z == 3.0 ) {
    if ( y > p1.w && p1.w < 0.03 ) { c = p1.rgb * ( 1.0 - 0.18 * ( 1.0 - smoothstep( p1.w, p1.w + 0.012, y ) ) ); if ( p6.w == 14.0 ) c = p5.rgb; if ( p6.w == 1.0 ) c = mix( c, p5.rgb, cell( uPrint, 1.0, vec2( 0.5, ( y + 0.15 ) / 0.66 ), 700.0, 5.0 ).r ); cloth = true; }
    else if ( y > p2.w ) { c = p2.rgb; cloth = true; c *= 1.0 - 0.2 * ( 1.0 - smoothstep( p2.w, p2.w + 0.01, y ) ); if ( p7.z > 0.0 ) led = max( smoothstep( 0.035, 0.015, abs( vPu.x - 0.5 ) ), smoothstep( 0.012, 0.006, abs( mod( y, 0.21 ) - 0.1 ) ) ); }
    else if ( y < p9.a - 1.0 ) { c = vec3( 0.88 ); cloth = true; }
  } else if ( z == 4.0 ) { c = p3.rgb; pedRough = 0.42; if ( y < -0.957 && distance( c, skin ) > 0.02 ) c = mix( c * 0.35, vec3( 0.85 ), step( 0.32, dot( c, vec3( 0.33 ) ) ) ); else c *= 0.82 + 0.18 * smoothstep( -0.88, -0.93, y ); }
  else if ( z == 5.0 ) {
    float h = ( y - ${HY.toFixed(4)} ) / ${HS}, buzz = p8.w; vec3 hb = vBind / ${HS};
    if ( y < 0.552 && p7.y > 2.5 && p7.y < 3.5 ) { c = p1.rgb; if ( p6.w == 3.0 || p6.w == 4.0 || p6.w == 5.0 || p6.w == 12.0 ) c = p6.w == 3.0 ? p1.rgb * 0.94 : vec3( 0.84 ); cloth = true; }
    else {
      if ( hb.z > 0.012 && h > 0.045 ) {
        // speech: vICol.z = how far the jaw drops (+ 2: rounded lips); chin and lower lip slide down over the painted face
        float rnd = step( 1.5, vICol.z ), op = clamp( vICol.z - 2.0 * rnd, 0.0, 1.0 ), dn = 0.109 - h, h1 = h + op * 0.0115 * smoothstep( 0.0, 0.007, dn ) * ( 1.0 - smoothstep( 0.024, 0.052, dn ) );
        vec4 f = cell( uFace, p7.x, vec2( ( hb.x + 0.085 ) / 0.17, ( h1 - 0.045 ) / 0.22 ), 1100.0, 6.0 );
        if ( op > 0.03 ) { vec2 e = vec2( hb.x / mix( 0.0195, 0.0115, rnd ), ( h - 0.1088 + op * 0.0062 ) / ( 0.0012 + op * 0.0075 ) ); float el = dot( e, e ), aw = 0.12 + fwidth( el ); vec3 mc = mix( vec3( 0.1, 0.014, 0.012 ), vec3( 0.72, 0.68, 0.62 ), ( 1.0 - rnd ) * smoothstep( 0.18, 0.42, e.y ) ); mc = mix( mc, vec3( 0.42, 0.09, 0.08 ), smoothstep( -0.35, -0.75, e.y ) ); f = mix( f, vec4( mc, 1.0 ), ( 1.0 - smoothstep( 1.0 - aw, 1.0 + aw, el ) ) * smoothstep( 0.03, 0.12, op ) ); }
        // irises: they look where the person looks (vICol.w, -1 right .. 1 left)
        { float sd = sign( hb.x ), ex = hb.x - sd * 0.0325, ey = h - 0.1835, w = mix( 0.0168, 0.0192, p3.w ), hh = mix( 0.0084, 0.0108, p3.w ) * ( p7.x > 15.5 ? 0.8 : 1.0 ), k = 1.0 - ex * ex / ( w * w );
          if ( k > 0.0 && !( p7.x == 7.0 && sd > 0.0 ) && !( p7.x == 16.0 && sd < 0.0 ) ) { float aw = 0.0004 + fwidth( h ), m = smoothstep( -aw, aw, hh * 1.0 * k - ey ) * smoothstep( -aw, aw, hh * 0.72 * k + ey ), rr = mix( 0.008, 0.0092, p3.w ), d = length( vec2( ex - vICol.w * 0.0068, ey - 0.001 ) );
            vec3 ic = p10.rgb * ( 0.65 + 0.9 * smoothstep( 0.35, 0.85, d / rr ) ) * ( 1.0 - 0.6 * smoothstep( 0.8, 1.0, d / rr ) ); ic = mix( vec3( 0.012, 0.008, 0.007 ), ic, smoothstep( 0.0042 - aw, 0.0042 + aw, d ) ); ic *= 1.0 - 0.45 * smoothstep( 0.002, 0.009, ey );
            ic = mix( ic, vec3( 0.95 ), 1.0 - smoothstep( 0.0016 - aw, 0.0016 + aw, length( vec2( ex - vICol.w * 0.006 - 0.0025, ey - 0.0038 ) ) ) ); f = mix( f, vec4( ic, 1.0 ), m * ( 1.0 - smoothstep( rr - aw, rr + aw, d ) ) ); } }
        float bl = fract( uPedT * 0.21 + float( vRow ) * 0.377 ), lid = step( bl, 0.028 );
        if ( lid > 0.5 && h > 0.17 && h < 0.2 && ax > 0.012 && ax < 0.058 ) f = vec4( 0.16, 0.06, 0.04, smoothstep( 0.004, 0.001, abs( h - 0.178 ) ) * 0.8 + 0.16 );
        c = mix( c, f.rgb, f.a * smoothstep( 0.012, 0.035, hb.z ) );
      }
      if ( buzz > 0.0 ) c = mix( c, pTexF( 52 ).rgb, buzz * smoothstep( 0.0, 0.02, h - mix( 0.1 + 0.05 * smoothstep( -0.08, 0.03, hb.z ), 0.246, smoothstep( 0.03, 0.05, hb.z ) ) ) );
    }
  } else if ( z == 6.0 ) { c = mix( p2.rgb, p1.rgb, coat ); if ( coat > 0.5 && abs( vPu.x - 0.5 ) < 0.008 + 0.045 * vPu.y ) discard; if ( p6.w == 13.0 ) c = mix( c, vec3( 0.86 ), cell( uPrint, 13.0, vec2( fract( vPu.x * 1.6 ), fract( vPu.y * p8.x * 1.5 ) ), 700.0, 5.0 ).g ); cloth = true; c *= mix( 0.82, 0.93, coat ) + 0.18 * cos( ( vPu.x - 0.5 ) * 56.55 ) * min( 1.0, p8.y * 8.0 ) * vPu.y * ( 1.0 - 0.6 * coat ); c *= 1.0 - 0.18 * step( 0.975, vPu.y ); if ( !gl_FrontFacing ) c *= 0.5; }
  if ( cloth ) {
    pedRough = 0.86;
    if ( mt > 0.0 ) { // chrome foil: folds that mirror sky and ground
      float q = sin( y * 23.0 + 2.1 * sin( vPu.x * 9.0 + 0.6 ) + 1.2 * sin( vPu.x * 37.0 + y * 21.0 ) ), sk2 = smoothstep( -1.0, 0.9, q ); vec3 cr = c * mix( vec3( 0.52, 0.56, 0.64 ), vec3( 1.02, 1.06, 1.12 ), sk2 ); cr += c * 0.42 * smoothstep( 0.9, 1.0, q ) * smoothstep( -0.2, 0.6, sin( vPu.x * 19.0 + y * 31.0 ) ); c = mix( c, cr, mt ); pedRough = mix( pedRough, 0.26, mt ); pedMetal = 0.3 * mt;
    }
    if ( p8.z > 0.0 ) { // sequins
      vec2 q = z == 0.0 || z == 6.0 ? vec2( vPu.x * ( z == 6.0 ? 74.0 + 90.0 * vPu.y : 74.0 ), vBind.y * 95.0 ) : vec2( vPu.x * 30.0, vBind.y * 95.0 ); q.x += 0.5 * mod( floor( q.y ), 2.0 ); vec2 id = floor( q ); float h = fract( sin( dot( id, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 );
      float fw = clamp( 1.6 - 1.7 * max( fwidth( vBind.y ) * 95.0, 0.0 ), 0.0, 1.0 ), d = smoothstep( 0.52, 0.4, length( fract( q ) - 0.5 ) ); pedRough = mix( 0.6, 0.18 + h * 0.3, p8.z ); pedMetal = 0.55 * p8.z; c = mix( c, c * mix( 0.95, ( 0.6 + 0.8 * h ) * ( 0.65 + 0.35 * d ), fw ), p8.z );
      float tw = pow( max( 0.0, sin( h * 40.0 + uPedT * ( 1.5 + h * 3.0 ) + vBind.x * 30.0 ) ), 40.0 ); pedGlow += ( c * 1.6 + 0.12 ) * tw * mix( 0.12, d, fw ) * p8.z;
    }
    if ( led > 0.0 && p7.z > 0.0 ) { pedGlow += p5.rgb * led * p7.z; c = mix( c, p5.rgb, led ); }
  }
  return c * ao;
}
`;
function pedMaterial(U, side) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, metalness: 0, side });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = PED_VERT + sh.vertexShader.replace('#include <beginnormal_vertex>', 'vec3 pedP, objectNormal; pedSkin( pedP, objectNormal );').replace('#include <begin_vertex>', 'vec3 transformed = pedP;');
    sh.fragmentShader = PED_FRAG + sh.fragmentShader.replace('#include <color_fragment>', 'diffuseColor.rgb = pedColor();')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = pedRough;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = pedMetal;')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * uNightLift * ( 1.0 + 1.1 * pow( 1.0 - abs( dot( normalize( vViewPosition ), normal ) ), 2.0 ) ) + pedGlow;');
  };
  m.customProgramCacheKey = () => 'ped2';
  return m;
}
function pedDepth(U) {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  m.onBeforeCompile = (sh) => { sh.uniforms.uRig = U.uRig; sh.vertexShader = PED_VERT + sh.vertexShader.replace('#include <begin_vertex>', 'vec3 transformed, pedN; pedSkin( transformed, pedN );'); };
  m.customProgramCacheKey = () => 'ped2d';
  return m;
}
// ------------------------------------------------------------------ one crowd renderer (street + rooms, or a background crowd)
const PART_DEF = { // parts beside the body: colour key, casts shadow
  hairK: ['hair', 0], hairU: ['hair', 0], hairT: ['hair', 0], hairR: ['hair', 0], beardL: ['hair', 0], patch: [null, 0], cord: [null, 0], cans: ['phonesCol', 0], hood: ['shirt', 0], fur: ['furCol', 0], scarf: ['scarfCol', 0], tied: ['pants', 0], mantle: ['mantleCol', 1], beanie: ['hatCol', 0], beret: ['hatCol', 0], earrings: [null, 0],
  hairS: ['hair', 0], hairQ: ['hair', 0], hairL: ['hair', 0], hairW: ['hair', 0], hairB: ['hair', 0], hairP: ['hair', 0], hairC: ['hair', 0], hairM: ['hair', 0], beard: ['hair', 0],
  cap: ['hatCol', 0], sunhat: ['hatCol', 1], copcap: ['hatCol', 0], hardhat: ['hatCol', 0], toque: ['hatCol', 1], glasses: ['glassCol', 0], bandana: ['bandCol', 0], phones: ['phonesCol', 0],
  skirt: ['pants', 1], apron: ['apronCol', 0], bag: ['bagCol', 0], gun: ['gunCol', 0], towel: ['towelCol', 0], badge: ['badgeCol', 0], propR: [null, 0], propL: [null, 0],
};
const PART_NAMES = Object.keys(PART_DEF);
const _colors = new Map();
const colorOf = (hex) => { let c = _colors.get(hex); if (!c) { c = new THREE.Color(hex); _colors.set(hex, c); } return c; };
const Shared = {}; // geometry data and atlases, built once

const BODY = ['bodyFar', 'bodyLo', 'body'];
class PeopleMesh {
  constructor(parent, cap, { lo = false, shadows = false, lift = { value: 0 }, clock = { value: 0 } } = {}) {
    const k = lo ? 'lo' : 'hi';
    this.data = Shared[k] || (Shared[k] = buildGeos(lo));
    Shared.face = Shared.face || faceAtlas(); Shared.print = Shared.print || printAtlas();
    this.cap = cap; this.group = new THREE.Group(); this.group.name = 'people'; parent.add(this.group);
    this.rig = new Float32Array(RIG_W * cap * 4);
    this.tex = new THREE.DataTexture(this.rig, RIG_W, cap, THREE.RGBAFormat, THREE.FloatType);
    this.tex.minFilter = this.tex.magFilter = THREE.NearestFilter; this.tex.generateMipmaps = false; this.tex.needsUpdate = true;
    const U = { uRig: { value: this.tex }, uFace: { value: Shared.face }, uPrint: { value: Shared.print }, uNightLift: lift, uPedT: clock };
    this.mats = [pedMaterial(U, THREE.FrontSide), pedMaterial(U, THREE.DoubleSide), pedDepth(U)];
    this.parts = {}; this.shadows = []; this.seen = new Uint8Array(cap).fill(2); // 2 in the picture, 1 only its shadow, 0 nowhere near it (see NPCs.cull)
    this._part('body', this.data.body, shadows, this.mats[0]);
    if (!lo) { Shared.lo = Shared.lo || buildGeos(true); this._part('bodyLo', Shared.lo.body, shadows, this.mats[0]); this._part('bodyFar', Shared.lo.body, false, this.mats[0]); } // see NPCs._lod
    for (const n of PART_NAMES) this._part(n, this.data[n.startsWith('prop') ? 'prop' : n], shadows && PART_DEF[n][1], this.mats[1]);
  }
  _part(name, d, shadow, mat) {
    const g = new THREE.InstancedBufferGeometry(), cap = this.cap;
    g.setIndex(new THREE.BufferAttribute(d.index, 1));
    for (const a of ['position', 'normal', 'uv', 'aPF', 'aNF', 'aB', 'aC']) g.setAttribute(a, new THREE.BufferAttribute(d[a][0], d[a][1]));
    const row = new THREE.InstancedBufferAttribute(new Float32Array(cap), 1), col = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4);
    g.setAttribute('iRow', row); g.setAttribute('iCol', col); g.instanceCount = 0;
    const m = new THREE.Mesh(g, mat); m.name = 'ped_' + name; m.frustumCulled = false; m.castShadow = !!shadow; m.receiveShadow = true; m.visible = false;
    this.group.add(m);
    // the shadow has its own light shape over the same lists: a third of the triangles, never drawn in the picture (world.shadowOnly)
    let sh = null; if (shadow) { sh = new THREE.Mesh(thinned(g, name === 'skirt' ? 0.34 : name.startsWith('body') ? 0.05 : 0.04), name === 'skirt' ? this.mats[0] : m.material); sh.customDepthMaterial = this.mats[2]; sh.name = 'ped_' + name + '_sh'; sh.frustumCulled = false; sh.castShadow = true; sh.visible = false; sh.geometry.instanceCount = 0; m.castShadow = false; this.group.add(sh); }
    this.parts[name] = { m, g, row, col, at: new Int16Array(cap).fill(-1), slots: [], nv: 0, ns: 0, sh: sh && { mesh: sh, on: false } };
    if (sh) this.shadows.push(this.parts[name].sh);
  }
  // compact instance lists: first the people in the picture, then those of whom only the shadow may show, then the rest.
  // the instance count of a part is the number of the first (nv), that of its shadow the first two (ns)
  show(slot, name, on, r = 1, g = 1, b = 1, w = -1) {
    const p = this.parts[name], i = p.at[slot];
    if (on) {
      let k = i; if (i < 0) { k = p.slots.length; p.slots.push(slot); p.at[slot] = k; p.row.array[k] = slot; p.row.needsUpdate = true; k = this._rank(p, slot, this.seen[slot]); }
      const A = p.col.array, o = k * 4; A[o] = r; A[o + 1] = g; A[o + 2] = b; A[o + 3] = w; p.col.needsUpdate = true;
    } else if (i >= 0) { const k = this._rank(p, slot, 0), last = p.slots.length - 1; if (k !== last) this._swap(p, k, last); p.slots.pop(); p.at[slot] = -1; }
    this._count(p);
  }
  _swap(p, i, j) {
    if (i === j) return; const a = p.slots[i], b = p.slots[j], R = p.row.array, C = p.col.array; p.slots[i] = b; p.slots[j] = a; p.at[b] = i; p.at[a] = j; R[i] = b; R[j] = a;
    for (let k = 0; k < 4; k++) { const t = C[i * 4 + k]; C[i * 4 + k] = C[j * 4 + k]; C[j * 4 + k] = t; } p.row.needsUpdate = p.col.needsUpdate = true;
  }
  _rank(p, slot, to) { // moves an entry to the stretch of its class; returns its place
    let i = p.at[slot], c = i < p.nv ? 2 : i < p.ns ? 1 : 0;
    while (c < to) { const j = c ? p.nv++ : p.ns++; this._swap(p, i, j); i = j; c++; }
    while (c > to) { const j = c > 1 ? --p.nv : --p.ns; this._swap(p, i, j); i = j; c--; }
    return i;
  }
  _count(p) { p.g.instanceCount = p.nv; p.m.visible = p.nv > 0; if (p.sh) { p.sh.mesh.geometry.instanceCount = p.ns; p.sh.on = p.ns > 0; } }
  see(slot, k) { if (this.seen[slot] === k) return; this.seen[slot] = k; for (const n in this.parts) { const p = this.parts[n]; if (p.at[slot] >= 0) { this._rank(p, slot, k); this._count(p); } } }
  clear(slot) { for (const n in this.parts) if (this.parts[n].at[slot] >= 0) this.show(slot, n, false); }
  // palette and cut of a look (see wear())
  setLook(slot, L) {
    const R = this.rig, base = (slot * RIG_W + 48) * 4, put = (i, c, w) => { R[base + i * 4] = c.r; R[base + i * 4 + 1] = c.g; R[base + i * 4 + 2] = c.b; R[base + i * 4 + 3] = w; };
    const raw = (i, a, b, c, d) => { R[base + i * 4] = a; R[base + i * 4 + 1] = b; R[base + i * 4 + 2] = c; R[base + i * 4 + 3] = d; };
    const top = colorOf(L.dress ? L.dressCol : L.shirt), pants = colorOf(L.dress ? L.dressCol : L.pants);
    put(0, colorOf(L.skin), L.sleeveEnd); put(1, top, L.hem); put(2, pants, L.legEnd); put(3, colorOf(L.shoe), L.female ? 1 : 0);
    put(4, colorOf(L.hair), L.female ? L.gT / 0.9 : L.gT); put(5, colorOf(L.acc), L.female ? L.gH * 0.985 : L.gH); put(6, colorOf(L.sleeveCol || (L.dress ? L.dressCol : L.shirt)), PRINTS.indexOf(L.print));
    raw(7, FACES.indexOf(L.faceId), L.neck, L.glow || 0, L.pantW); raw(8, L.skirtLen || 0, L.flare || 0, L.sequin || 0, L.buzz || 0); put(9, colorOf(L.belt), L.gloves ? -1 : L.sock || 0); put(10, colorOf(L.iris), (L.metal || 0) + (L.coat ? 2 : 0));
    this.tex.needsUpdate = true;
  }
  // J: world matrices of the 16 joints
  setBones(slot, J) {
    const R = this.rig; let o = slot * RIG_W * 4;
    for (let j = 0; j < NJ; j++) {
      const e = J[j].elements, b = BIND[j];
      R[o] = e[0]; R[o + 1] = e[4]; R[o + 2] = e[8]; R[o + 3] = e[12] - e[0] * b[0] - e[4] * b[1] - e[8] * b[2];
      R[o + 4] = e[1]; R[o + 5] = e[5]; R[o + 6] = e[9]; R[o + 7] = e[13] - e[1] * b[0] - e[5] * b[1] - e[9] * b[2];
      R[o + 8] = e[2]; R[o + 9] = e[6]; R[o + 10] = e[10]; R[o + 11] = e[14] - e[2] * b[0] - e[6] * b[1] - e[10] * b[2];
      o += 12;
    }
    this.tex.needsUpdate = true;
  }
  // world position of a point of a joint's frame (offsets in metres from the joint, bind orientation)
  point(slot, j, x, y, z, out) {
    const R = this.rig, o = (slot * RIG_W + j * 3) * 4, b = BIND[j]; x += b[0]; y += b[1]; z += b[2];
    return out.set(R[o] * x + R[o + 1] * y + R[o + 2] * z + R[o + 3], R[o + 4] * x + R[o + 5] * y + R[o + 6] * z + R[o + 7], R[o + 8] * x + R[o + 9] * y + R[o + 10] * z + R[o + 11]);
  }
  dispose() { this.group.parent?.remove(this.group); for (const n in this.parts) this.parts[n].g.dispose(); for (const m of this.mats) m.dispose(); this.tex.dispose(); }
}
// which parts a look wears permanently
function partsOf(L) {
  const s = { body: 1 }, h = L.hairStyle, hat = L.hat;
  if (L.dress || L.skirt) s.skirt = 1;
  if (h && h !== 'N') {
    let k = h; if (L.bandana && !L.female) k = null; else if (hat || L.bandana) { if (k === 'C' || k === 'Q' || k === 'M' || k === 'P' && hat === 'toque') k = 'S'; if (hat === 'copcap' && k === 'L') k = 'B'; if (hat && k === 'B') k = hat === 'copcap' ? 'P' : 'S'; }
    if (k) s['hair' + k] = 1;
  }
  if (hat && PART_DEF[hat]) s[hat] = 1;
  for (const [a, b] of [['glasses', 'glasses'], ['bandana', 'bandana'], ['bag', 'bag'], ['towel', 'towel'], ['apron', 'apron'], ['beard', 'beard'], ['phones', 'phones'], ['badge', 'badge'], ['beardL', 'beardL'], ['patch', 'patch'], ['cord', 'cord'], ['cans', 'cans'], ['hood', 'hood'], ['fur', 'fur'], ['scarf', 'scarf'], ['tied', 'tied'], ['mantle', 'mantle'], ['earrings', 'earrings']]) if (L[a]) s[b] = 1;
  return s;
}
// skeleton of a person from root matrix + 48 joint angles
const _joints = []; for (let i = 0; i < NJ; i++) _joints.push(new THREE.Matrix4());
function solveJoints(root, A) {
  const J = _joints;
  _eu.set(A[0], A[1], A[2], 'XYZ'); _ml.makeRotationFromEuler(_eu); J[0].multiplyMatrices(root, _ml);
  for (let j = 1; j < NJ; j++) {
    _eu.set(A[j * 3], A[j * 3 + 1], A[j * 3 + 2], 'XYZ'); _ml.makeRotationFromEuler(_eu);
    const o = OFF[j], e = _ml.elements; e[12] = o[0]; e[13] = o[1]; e[14] = o[2];
    J[j].multiplyMatrices(J[PARENT[j]], _ml);
  }
  return J;
}
// ------------------------------------------------------------------ the cast
// One look per person of the story, each with an outline of its own. Keys: the giver ids of the missions and clear names (CAST_ALIAS).
const CAST = {
  marisol: () => ({ female: true, scale: 0.965, gT: 0.92, gH: 0.99, skin: '#c98f68', hair: '#120f10', hairStyle: 'K', faceId: 'fBold', iris: '#3a5a34', shirt: '#f1efe8', sleeve: false, neck: 2, hem: 0.06, pants: '#c4212b', belt: '#c4212b', tied: true, pantW: 0.02, shoe: '#2a1d14', gloves: false, walk: 1.5 }),
  tito: () => ({ female: true, scale: 0.95, gT: 1.05, gH: 1.14, skin: '#dba985', hair: '#b4b2b0', hairStyle: 'T', faceId: 'fWise', iris: '#4c6f8c', shirt: '#28509a', pants: '#28509a', belt: '#28509a', print: 'boiler', acc: '#f2c230', longSleeve: true, sleeveEnd: 0.11, neck: 3, hem: -0.12, cord: true, pantW: 0.02, shoe: '#2a1d14', walk: 1.15 }),
  chispa: () => ({ female: false, scale: 0.98, gT: 0.93, gH: 0.94, skin: '#a9734c', hair: '#130e0c', hairStyle: 'C', faceId: 'mYoung', iris: '#3b2415', shirt: '#f7c916', print: 'boiler', acc: '#17a8b4', longSleeve: true, neck: 3, hem: -0.12, coat: true, skirt: true, skirtLen: 0.45, flare: 0.05, hood: true, legEnd: -0.9, pants: '#2b3550', cans: true, phonesCol: '#1fc7cf', shoe: '#f2f2f2', walk: 1.6 }),
  perla: () => ({ female: true, scale: 1.0, gT: 0.95, gH: 1.04, skin: '#dca37e', hair: '#dadce4', hairStyle: 'W', faceId: 'fGrand', iris: '#2f6b52', shirt: '#0a6f4b', pants: '#0a6f4b', belt: '#0a6f4b', print: 'suit', acc: '#efe6d2', longSleeve: true, neck: 3, hem: -0.13, pantW: 0.034, earrings: true, badge: true, badgeCol: '#f0c04a', sequin: 0.22, shoe: '#d9b45a', walk: 1.05 }),
  baldo: () => ({ female: false, scale: 1.0, gT: 1.08, gH: 1.08, skin: '#c98f6c', hair: '#ece8e0', hairStyle: 'S', faceId: 'mPatch', iris: '#4c7fa8', patch: true, hat: 'copcap', hatCol: '#2a3a58', shirt: '#6a3f24', print: 'open', acc: '#efe6d2', longSleeve: true, neck: 3, hem: -0.05, fur: true, furCol: '#e9dcc2', pants: '#b79f72', shoe: '#3b2416', walk: 1.1 }),
  ruiz: () => ({ female: false, scale: 0.94, gT: 1.24, gH: 1.24, skin: '#d99a76', hair: '#2f211a', hairStyle: 'S', faceId: 'mStache', iris: '#3b2415', hat: 'beret', hatCol: '#1d3250', shirt: '#f1f0ea', print: 'stripes', acc: '#2a5d92', longSleeve: true, sleeveEnd: 0.1, neck: 0, hem: 0.03, apron: true, apronCol: '#dfe9ec', pants: '#33404c', pantW: 0.02, shoe: '#27483a', walk: 1.05 }),
  norma: () => ({ female: true, scale: 1.0, gT: 0.92, gH: 0.96, skin: '#e2ae8d', hair: '#b8431c', hairStyle: 'P', faceId: 'f1', iris: '#3f7a5a', shirt: '#f3f3ef', pants: '#f3f3ef', belt: '#1f5fc4', print: 'race', acc: '#1f5fc4', longSleeve: true, neck: 3, hem: -0.13, pantW: 0.012, shoe: '#1f5fc4', walk: 1.45 }),
  remedios: () => ({ female: true, scale: 0.89, gT: 1.08, gH: 1.18, skin: '#e0b08f', hair: '#8b5f3f', hairStyle: 'R', faceId: 'fWise', iris: '#4a2f1a', dress: true, dressCol: '#6f97c2', print: 'dots', sleeve: true, neck: 1, skirtLen: 0.56, flare: 0.012, apron: true, apronCol: '#e2718a', shoe: '#c9587a', walk: 0.95 }),
  plomo: () => ({ female: false, scale: 1.1, gT: 1.2, gH: 1.12, skin: '#b67c59', hair: '#241812', hairStyle: 'N', buzz: 0.12, beard: true, faceId: 'mSmile', iris: '#51361d', glasses: true, glassCol: '#8a5a2c', shirt: '#4d4560', print: 'open', acc: '#efe6d2', longSleeve: true, neck: 0, hem: -0.09, scarf: true, scarfCol: '#b4232c', pants: '#3b4038', shoe: '#2a1d14', walk: 1.05 }),
  quiroga: () => ({ female: true, scale: 1.01, gT: 0.93, gH: 0.98, skin: '#a86e4b', hair: '#2b2624', hairStyle: 'B', faceId: 'fTired', iris: '#3b2415', shirt: '#b8a585', print: 'suit', acc: '#23406f', longSleeve: true, neck: 3, hem: -0.12, coat: true, skirt: true, skirtLen: 0.66, flare: 0.08, legEnd: -0.9, pants: '#20253a', shoe: '#19191c', badge: true, badgeCol: '#e9c46a', walk: 1.3 }),
  ramos: () => ({ female: false, scale: 1.02, gT: 1.16, gH: 1.22, skin: '#d8a67c', hair: '#6a5d50', hairStyle: 'N', buzz: 0.4, faceId: 'mStache', iris: '#51361d', shirt: '#7a6847', pants: '#65563b', print: 'suit', acc: '#a5382a', longSleeve: true, neck: 3, hem: -0.11, glasses: true, glassCol: '#2a2a2e', badge: true, badgeCol: '#b9bcc2', shoe: '#3b2416', walk: 1.1 }),
  valcarcel: () => ({ female: false, scale: 1.05, gT: 0.99, gH: 0.95, skin: '#e3b693', hair: '#8c8c92', hairStyle: 'Q', faceId: 'mSlick', iris: '#5b7f96', shirt: '#22262f', print: 'plain', longSleeve: true, neck: 3, hem: 0.06, belt: '#8a5a34', mantle: true, mantleCol: '#cdb083', pants: '#2a2e38', shoe: '#5b3620', walk: 1.25 }),
  elena: () => ({ female: true, scale: 1.01, gT: 0.89, gH: 0.96, skin: '#e3b693', hair: '#5a3219', hairStyle: 'L', faceId: 'fSmile', iris: '#5b7f96', shirt: '#d8332b', pants: '#d8332b', belt: '#f3f3ef', print: 'race', acc: '#f3f3ef', longSleeve: true, neck: 3, hem: -0.13, scarf: true, scarfCol: '#1fa7a0', shoe: '#f3f3ef', walk: 1.4 }),
  dalia: () => ({ female: true, scale: 1.02, gT: 0.95, gH: 0.97, skin: '#b9805b', hair: '#e8ecf2', hairStyle: 'U', buzz: 0.5, faceId: 'fScar', iris: '#8fa3b4', shirt: '#d3dae1', metal: 1, print: 'biker', acc: '#ea3324', longSleeve: true, neck: 3, hem: 0.03, belt: '#14161b', pants: '#14161b', pantW: 0.002, earrings: true, shoe: '#c4ccd4', walk: 1.4 }),
  celso: () => ({ female: false, scale: 1.0, gT: 1.1, gH: 1.03, skin: '#b8805b', hair: '#f0ede6', hairStyle: 'S', beard: true, beardL: true, faceId: 'mOld', iris: '#4f86a8', hat: 'beanie', hatCol: '#a63f2b', shirt: '#1d3152', print: 'jersey', longSleeve: true, neck: 3, hem: -0.06, pants: '#565c66', pantW: 0.018, shoe: '#2a1d14', walk: 1.0 }),
// the people of the campaign (campaign.js). Daniel's own body is in player.js: this one is for the others to see him in company
  daniel: () => ({ female: false, scale: 1.0, gT: 1.02, gH: 0.98, skin: '#c99672', hair: '#1d1512', hairStyle: 'C', beard: true, faceId: 'm1', iris: '#4a3520', shirt: '#23282c', print: 'open', acc: '#8d9196', longSleeve: true, neck: 3, hem: -0.05, pants: '#2c3644', pantW: 0.01, shoe: '#4a3324', walk: 1.35 }),
  elenav: () => ({ female: true, scale: 0.95, gT: 1.0, gH: 1.05, skin: '#d3a17e', hair: '#6d5c52', hairStyle: 'B', faceId: 'fTired', iris: '#54683f', shirt: '#4f6066', print: 'open', acc: '#e8e0d2', longSleeve: true, neck: 3, hem: -0.08, pants: '#3a3633', pantW: 0.016, earrings: true, shoe: '#3a2a20', walk: 1.05 }),
  alex: () => ({ female: false, scale: 1.02, gT: 0.97, gH: 0.95, skin: '#b98360', hair: '#3a2415', hairStyle: 'S', faceId: 'mYoung', iris: '#3b2415', shirt: '#5b6b3e', print: 'plain', longSleeve: true, hood: true, neck: 3, hem: -0.05, pants: '#2f3540', pantW: 0.008, shoe: '#d9d6cf', walk: 1.45 }),
  lucia: () => ({ female: true, scale: 0.98, gT: 0.91, gH: 0.96, skin: '#dcae8c', hair: '#33190f', hairStyle: 'P', faceId: 'f1', iris: '#4b6a78', shirt: '#b7623a', print: 'open', acc: '#efe9dc', longSleeve: true, neck: 3, hem: -0.09, pants: '#27303b', bag: true, bagCol: '#4b3322', glasses: false, shoe: '#5b3b26', walk: 1.5 }),
  roberto: () => ({ female: false, scale: 1.05, gT: 1.06, gH: 1.02, skin: '#dcab87', hair: '#c9c6c1', hairStyle: 'Q', faceId: 'mStern', iris: '#5b7f96', shirt: '#1d2530', print: 'suit', acc: '#7a1f24', longSleeve: true, neck: 3, hem: -0.12, pants: '#1d2530', shoe: '#120f0d', walk: 1.05 }),
  marcos: () => ({ female: false, scale: 1.0, gT: 1.03, gH: 1.0, skin: '#cf9d7a', hair: '#5d5148', hairStyle: 'S', faceId: 'mTired', iris: '#4c4a3a', glasses: true, glassCol: '#2a2a2e', shirt: '#6b6257', print: 'suit', acc: '#3b4a5a', longSleeve: true, neck: 3, hem: -0.11, coat: true, skirt: true, skirtLen: 0.56, flare: 0.05, legEnd: -0.9, pants: '#3a3a3c', shoe: '#2a1d14', walk: 1.15 }),
  javier: () => ({ female: false, scale: 1.02, gT: 1.05, gH: 1.0, skin: '#c99672', hair: '#8c857d', hairStyle: 'C', beard: true, faceId: 'mSmile', iris: '#4a3520', shirt: '#2f4b66', print: 'jersey', longSleeve: true, neck: 2, hem: 0.02, pants: '#5b5346', shoe: '#3b2416', walk: 1.2 }),
  ferran: () => ({ female: false, scale: 0.98, gT: 1.12, gH: 1.08, skin: '#d8a884', hair: '#8f7a5f', hairStyle: 'N', buzz: 0.3, beard: true, faceId: 'mStache', iris: '#5b7f96', shirt: '#8a7a5c', print: 'open', acc: '#f0ead8', longSleeve: true, neck: 3, hem: -0.05, pants: '#4a4438', shoe: '#3b2416', walk: 1.1 }),
  balta: () => ({ female: false, scale: 0.98, gT: 1.14, gH: 1.06, skin: '#a8714e', hair: '#e6e2da', hairStyle: 'S', beard: true, beardL: true, faceId: 'mOld', iris: '#4f86a8', hat: 'beanie', hatCol: '#2b3f4a', shirt: '#c98a2b', print: 'plain', longSleeve: true, neck: 3, hem: -0.08, pants: '#3a4450', pantW: 0.022, shoe: '#27483a', walk: 0.95 }),
  consuelo: () => ({ female: true, scale: 0.9, gT: 1.06, gH: 1.14, skin: '#cf9a78', hair: '#dedad3', hairStyle: 'R', faceId: 'fOld', iris: '#4a3520', dress: true, dressCol: '#2f2b30', print: 'plain', sleeve: true, longSleeve: true, neck: 1, skirtLen: 0.6, flare: 0.01, apron: true, apronCol: '#8c9a86', shoe: '#2a2320', walk: 0.85 }),
};
const CAST_ALIAS = { gael: 'daniel', vidal: 'marcos', salvatierra: 'roberto', nadia: 'marisol', marisol_safe: 'marisol', berta: 'tito', sami: 'chispa', olvido: 'perla', ulises: 'baldo', prat: 'baldo', amadeo: 'ruiz', irene: 'norma', paquita: 'remedios', tornillo: 'plomo', arce: 'quiroga', lidia: 'quiroga', cobos: 'ramos', victor: 'valcarcel', aldana: 'valcarcel', cromo: 'dalia', julian: 'celso' };
// how the subtitles call them: that is how a face knows that the line on screen is its own
const CAST_NAME = { elenav: /^elena/i, alex: /[áa]lex/i, lucia: /luc[ií]a/i, roberto: /roberto|salvatierra/i, marcos: /marcos|vidal/i, javier: /javier/i, balta: /balta/i, consuelo: /consuelo/i, marisol: /nadia/i, tito: /berta/i, chispa: /sami/i, perla: /olvido/i, baldo: /prat|ulises/i, ruiz: /amadeo/i, norma: /irene/i, remedios: /paquita/i, plomo: /tornillo/i, quiroga: /arce|lidia/i, ramos: /cobos/i, valcarcel: /v[ií]ctor|^aldana/i, elena: /elena/i, dalia: /dalia|cromo/i, celso: /juli[aá]n|celso/i };
function castLook(key, over = null) {
  const id = CAST_ALIAS[key] || key, f = CAST[id]; if (!f) return null;
  const o = f(), L = { arch: id === 'perla' ? 'perla' : 'cast', cast: id, sleeve: true, longSleeve: false, shorts: false, dress: false, hat: null, hatCol: '#222222', dressCol: '#ffffff', glasses: false, bandana: false, beard: false, bag: false, bagCol: '#c8a165', towel: false, towelCol: '#ffffff', print: 'plain', face: '#24160f', glassCol: '#101114', walk: 1.3, ...o };
  return over ? Object.assign(L, over) : L;
}
// ------------------------------------------------------------------ looks
// Archetypes. Street: business tourist beach jogger elder worker party gang cop swimmer casual. Rooms: bartender waiter dj
// bouncer guard dancer performer perla receptionist clerk shopkeeper cook nurse doctor mechanic pilot groundcrew lift clubber.
export const ARCHETYPES = ['casual', 'business', 'tourist', 'beach', 'jogger', 'elder', 'worker', 'party', 'gang', 'cop', 'swimmer', 'bartender', 'waiter', 'dj', 'bouncer', 'guard', 'dancer',
  'performer', 'perla', 'receptionist', 'clerk', 'shopkeeper', 'cook', 'nurse', 'doctor', 'mechanic', 'pilot', 'groundcrew', 'clubber'];
// people who work in a room: under threat they duck behind their counter instead of running for the door
const STAFF = new Set(['bartender', 'waiter', 'dj', 'bouncer', 'guard', 'performer', 'dancer', 'perla', 'receptionist', 'clerk', 'shopkeeper', 'cook', 'nurse', 'doctor', 'mechanic', 'pilot', 'groundcrew']);
const SECURITY = new Set(['bouncer', 'guard']);
export function makeLook(arch) {
  const L = {
    arch, female: chance(0.5), scale: rr(0.93, 1.06), gT: 1, gH: 1,
    skin: pick(SKIN), hair: pick(HAIR), hairStyle: 'S', shirt: pick(SHIRT), sleeve: true, longSleeve: false,
    pants: pick(PANTS), shorts: false, dress: false, dressCol: '#ff7aa2', shoe: pick(SHOES), hat: null, hatCol: pick(HATS),
    glasses: chance(0.15), bandana: false, bag: false, bagCol: pick(BAGS), towel: false, towelCol: pick(TOWELS),
    walk: rr(1.1, 1.5), face: '#24160f', glassCol: '#101114',
  };
  if (chance(0.06)) L.hair = pick(HAIR_FUN);
  if (L.female) { L.scale *= 0.955; L.gT = rr(0.86, 0.94); L.gH = rr(1.0, 1.07); L.hairStyle = pick(['L', 'L', 'B', 'W', 'C', 'P', 'P', 'W', 'S']); L.walk *= 1.02; }
  else { L.gT = rr(0.98, 1.12); L.gH = rr(0.97, 1.06); L.hairStyle = pick(['S', 'S', 'Q', 'Q', 'C', 'N', 'S']); if (chance(0.15)) L.beard = true; }
  if (chance(0.16)) { L.gT *= 1.15; L.gH *= 1.13; L.walk *= 0.9; }
  const casualBottom = () => { if (L.female && chance(0.32)) { L.dress = true; L.dressCol = pick(DRESS); if (chance(0.4)) L.print = 'dots'; } else if (chance(0.35)) { L.shorts = true; L.pants = pick(SHORTS); } };
  const uniform = (o) => { L.hat = null; L.bag = L.towel = L.dress = L.shorts = false; L.glasses = L.glasses && chance(0.5); if (HAIR_FUN.includes(L.hair)) L.hair = pick(HAIR); Object.assign(L, o); };
  switch (arch) {
    case 'business':
      L.longSleeve = true; L.shirt = pick(BUSINESS_SHIRT); L.pants = pick(BUSINESS_PANTS); L.shoe = pick(['#1c1c1c', '#3b2416', '#1c1c1c']);
      if (L.female && chance(0.3)) { L.dress = true; L.dressCol = pick(['#2b2d42', '#540d6e', '#8d0801', '#1b2233', '#f7f7f7']); L.longSleeve = false; L.sleeve = false; }
      else if (chance(0.55)) { L.shirt = L.pants; L.print = 'suit'; }
      if (chance(0.3)) { L.bag = true; L.bagCol = pick(['#2a1e16', '#1c1c1c', '#5a3a22']); }
      L.glasses = chance(0.1); L.walk = rr(1.3, 1.6);
      break;
    case 'tourist':
      L.shirt = pick(HAWAII); L.print = 'hawaii'; L.shorts = chance(0.75); L.pants = L.shorts ? pick(SHORTS) : pick(PANTS);
      if (chance(0.6)) { L.hat = chance(0.5) ? 'sunhat' : 'cap'; L.hatCol = L.hat === 'sunhat' ? pick(STRAW) : pick(HATS); }
      L.glasses = chance(0.55); L.bag = chance(0.35); L.shoe = pick(['#b08d63', '#f2f2f2', '#c9b79c']); L.walk = rr(0.95, 1.25);
      break;
    case 'beach':
      L.sleeve = !chance(0.6); L.shorts = true; L.pants = pick(SHORTS); if (chance(0.3)) L.print = pick(['stripes', 'hawaii', 'sunset']);
      if (L.female && chance(0.35)) { L.dress = true; L.dressCol = pick(DRESS); L.sleeve = false; }
      if (chance(0.35)) { L.hat = chance(0.6) ? 'sunhat' : 'cap'; L.hatCol = L.hat === 'sunhat' ? pick(STRAW) : pick(HATS); }
      L.glasses = chance(0.6); L.towel = chance(0.5); L.shoe = chance(0.5) ? L.skin : pick(['#b08d63', '#ff3d8b', '#2de2e6']);
      L.walk = rr(0.95, 1.3);
      break;
    case 'jogger':
      L.sleeve = !chance(0.6); L.shorts = true; L.dress = false; L.pants = pick(['#111111', '#25262b', '#118ab2', '#ef476f', '#6b6b6b']);
      L.shirt = pick(['#fee440', '#00bbf9', '#f15bb5', '#ffffff', '#06d6a0', '#ff6f61', '#111111']); L.sock = 0.17;
      L.shoe = pick(['#f2f2f2', '#ff3d8b', '#2de2e6', '#fee440']); if (chance(0.3)) { L.hat = 'cap'; L.hatCol = pick(HATS); }
      L.glasses = chance(0.25); L.walk = rr(3.0, 3.7); L.jog = true; if (L.female && (L.hairStyle === 'L' || L.hairStyle === 'W')) L.hairStyle = 'P';
      break;
    case 'elder':
      L.hair = pick(HAIR_OLD); L.scale *= 0.97; L.walk = rr(0.8, 1.05); L.shirt = pick(['#e9e2d0', '#a8b5a2', '#c9d6e8', '#d8b4a0', '#8ecae6', '#f8f4e3']);
      L.pants = pick(['#c2a878', '#8a8478', '#5b6b3a', '#3d3a35']); if (L.female && chance(0.4)) { L.dress = true; L.dressCol = pick(['#8ecae6', '#cdb4db', '#a8b5a2', '#f7f7f7']); }
      if (chance(0.45)) { L.hat = chance(0.5) ? 'sunhat' : 'cap'; L.hatCol = L.hat === 'sunhat' ? pick(STRAW) : '#f2f2f2'; }
      L.glasses = chance(0.3); L.bag = chance(0.25); if (!L.female) L.hairStyle = chance(0.4) ? 'N' : 'S'; else L.hairStyle = pick(['W', 'B', 'C', 'S']);
      break;
    case 'worker':
      L.female = L.female && chance(0.4); L.shirt = pick(['#ff8c1a', '#f2c230', '#ff8c1a', '#5c677d']); L.print = L.shirt === '#5c677d' ? 'overall' : 'hivis'; L.pants = pick(['#2f4a7a', '#3d3a35', '#1f2f4f']);
      L.shoe = pick(['#5a3a22', '#3b2416']); if (chance(0.6)) { L.hat = chance(0.6) ? 'hardhat' : 'cap'; L.hatCol = pick(['#f2c230', '#ffffff', '#ff8c1a']); }
      L.walk = rr(1.1, 1.35); L.gT *= 1.05; if (!L.female) L.hairStyle = pick(['S', 'Q', 'N']);
      break;
    case 'clubber':
    case 'party':
      L.shirt = pick(NEON); if (L.female && chance(0.55)) { L.dress = true; L.dressCol = pick(NEON); L.sleeve = false; L.skirtLen = rr(0.42, 0.6); L.flare = rr(0.015, 0.07); if (chance(0.4)) L.sequin = 0.8; } else casualBottom();
      if (!L.dress) { if (L.female) { L.sleeve = chance(0.35); if (chance(0.55)) L.hem = 0.17; L.pants = pick(['#17171d', '#2b2d42', '#f2f2f2', '#6d1f4a']); L.shorts = false; } else { L.print = pick(['open', 'stripes', 'hawaii', 'sunset', 'plain']); L.shorts = false; L.pants = pick(['#17171d', '#25262b', '#2f4a7a', '#e8e4da']); } }
      if (L.female) L.faceId = pick(['fMake', 'fSmile', 'fMake']);
      L.glasses = chance(0.12); L.walk = rr(1.0, 1.3);
      break;
    case 'gang':
      L.female = chance(0.35); L.sleeve = L.longSleeve = true; L.shirt = pick(['#ccd4dc', '#b9c2cc', '#d8dde2']); L.metal = 0.95; L.print = 'biker'; L.acc = pick(['#e8372c', '#14161b', '#e8372c']); L.hem = 0.05; L.neck = 3; L.belt = '#14161b';
      L.pants = pick(['#15161b', '#1d2026', '#23262e']); L.shorts = false; L.shoe = pick(['#15161b', '#c4ccd4', '#15161b']); L.pantW = 0.008; L.bag = false; L.hat = null;
      L.bandana = !L.female && chance(0.45); L.glasses = chance(0.35); L.gT = L.female ? 0.92 : rr(1.06, 1.16); L.hairStyle = L.female ? pick(['U', 'K', 'U']) : pick(['S', 'N', 'Q']); if (chance(0.3)) L.hair = '#e6eaf0'; L.faceId = L.female ? pick(['fStern', 'fScar']) : pick(['mStern', 'mTired']);
      L.walk = rr(1.1, 1.3); L.dress = false;
      break;
    case 'cop':
      L.female = chance(0.25); L.shirt = COP_SHIRT; L.pants = COP_PANTS; L.shoe = '#101010'; L.hat = 'copcap'; L.hatCol = COP_PANTS; L.print = 'police'; L.acc = '#e7b83c'; L.belt = '#0c0c0e';
      L.dress = false; L.shorts = false; L.sleeve = true; L.longSleeve = false; L.glasses = chance(0.2); L.gT = L.female ? 0.95 : rr(1.04, 1.14); L.faceId = L.female ? 'fStern' : pick(['mStern', 'mStern', 'mStache', 'm0']);
      if (L.hairStyle !== 'N') L.hairStyle = L.female ? 'P' : 'S'; L.beard = false; L.walk = rr(1.2, 1.4); L.bag = false; if (HAIR_FUN.includes(L.hair)) L.hair = '#2e1c12';
      break;
    case 'swimmer':
      L.sleeve = false; L.shorts = true; L.dress = false; L.shirt = pick(TOWELS); L.pants = chance(0.5) ? L.shirt : pick(SHORTS);
      L.shoe = L.skin; L.glasses = chance(0.45); if (chance(0.25)) { L.hat = 'sunhat'; L.hatCol = pick(STRAW); }
      break;
    // ---- staff
    case 'bartender': case 'waiter':
      uniform({ print: 'vest', shirt: '#17151d', sleeveCol: '#e9e6e2', longSleeve: true, pants: '#17171c', shoe: '#111114', acc: pick(['#ff3d8b', '#2de2e6', '#c81e4a']), faceId: L.female ? 'fSmile' : 'mSmile' });
      if (arch === 'bartender') L.sleeveEnd = 0.14; else L.carry = 'tray'; L.hairStyle = L.female ? pick(['B', 'P', 'W']) : pick(['Q', 'S', 'Q']);
      if (chance(0.4)) { L.apron = true; L.apronCol = '#26222c'; L.apronWaist = true; L.apron = false; }
      break;
    case 'dj':
      uniform({ shirt: '#14121a', print: 'sunset', acc: '#ff3d8b', pants: '#20202a', shoe: '#f2f2f2', phones: true, phonesCol: '#2de2e6', glasses: chance(0.5), glassCol: '#2a1030', hem: -0.09, pantW: 0.02 }); L.hairStyle = L.female ? pick(['P', 'W']) : pick(['Q', 'C', 'S']);
      break;
    case 'bouncer':
      L.female = chance(0.2); uniform({ shirt: '#101014', print: chance(0.5) ? 'suit' : 'security', acc: '#1a1a20', longSleeve: true, pants: '#101014', shoe: '#0c0c0e', gT: L.female ? 1.02 : rr(1.16, 1.26), gH: rr(1.04, 1.1), scale: rr(1.05, 1.11), faceId: L.female ? 'fStern' : 'mStern', hairStyle: L.female ? 'B' : pick(['N', 'N', 'S']), glasses: false, walk: 1.2, badge: true, badgeCol: '#e9c46a' }); L.sleeve = true; if (L.print === 'security') L.longSleeve = false;
      break;
    case 'guard':
      L.female = chance(0.3); uniform({ shirt: '#4d6078', print: 'security', pants: '#23304a', shoe: '#101010', hat: 'copcap', hatCol: '#23304a', belt: '#0c0c0e', hem: 0.07, neck: 3, faceId: L.female ? 'fStern' : pick(['mStache', 'mTired', 'mStern']), hairStyle: L.female ? 'P' : 'S', badge: true, badgeCol: '#e9c46a', walk: 1.1 });
      break;
    case 'dancer':
      uniform({ faceId: L.female ? 'fMake' : 'mSmile', scale: rr(0.97, 1.03), gT: L.female ? 0.89 : 1.03, gH: 1, sequin: 1, shoe: '#e9e2ea', pants: '#1b1630', shirt: '#1fb6c9', acc: '#ff3d8b', longSleeve: true, neck: 1, hem: 0.08, belt: '#ffcf5a', hairStyle: L.female ? 'P' : 'Q', beard: false, pantW: 0.004 });
      if (L.female) { L.skirt = true; L.pants = '#ff3d8b'; L.skirtLen = 0.36; L.flare = 0.09; }
      break;
    case 'performer': // LED suit: dark cloth, glowing lines (glow > 0; colour = acc)
      uniform({ faceId: L.female ? 'fMake' : 'mStern', scale: rr(0.98, 1.03), gT: L.female ? 0.9 : 1.04, gH: 1, shirt: '#0c0b12', pants: '#0c0b12', shoe: '#0c0b12', print: 'led', longSleeve: true, gloves: true, glow: 0.75, acc: pick(['#2de2e6', '#ff3d8b', '#ffb13d']), neck: 3, hem: -0.13, hairStyle: L.female ? 'B' : 'S', beard: false });
      break;
    case 'perla': // Doña Olvido Santacruz
      uniform({ ...CAST.perla(), cast: 'perla' });
      break;
    case 'receptionist':
      uniform({ shirt: pick(['#8d1f3c', '#1f3d5a', '#1d6b63']), print: 'suit', acc: '#ffd23f', longSleeve: true, pants: '#23232b', shoe: '#141416', badge: true, badgeCol: '#e9c46a', faceId: L.female ? 'fSmile' : 'mSmile', hairStyle: L.female ? pick(['B', 'W', 'P']) : 'Q' });
      break;
    case 'clerk':
      uniform({ shirt: pick(['#f4f4f4', '#dfe8f5', '#f7e1d7']), print: 'shirt', acc: pick(['#8d1f3c', '#1f3d5a', '#2a7d5f']), longSleeve: true, pants: pick(BUSINESS_PANTS), shoe: '#1c1c1c', glasses: chance(0.4), hem: 0.07 }); L.glassCol = '#5a4632';
      break;
    case 'shopkeeper':
      uniform({ apron: true, apronCol: pick(['#2a7d5f', '#b8432f', '#33415c', '#c98a1b']), print: pick(['plain', 'stripes', 'shirt']), acc: '#ffffff', shoe: pick(['#5a3a22', '#1c1c1c']), pants: pick(['#2f4a7a', '#25262b', '#6b6b6b']) }); if (L.print === 'shirt') L.print = 'plain';
      break;
    case 'cook':
      uniform({ shirt: '#f2f1ee', print: 'tux', acc: '#c81e4a', longSleeve: true, pants: '#3a3d45', hat: 'toque', hatCol: '#f6f5f2', shoe: '#1c1c1c', apron: true, apronCol: '#f0efea' }); L.print = 'plain'; L.neck = 3;
      break;
    case 'nurse': case 'doctor':
      uniform({ shirt: arch === 'nurse' ? pick(['#4fb3bf', '#7aa6d8', '#7fc4a4']) : '#f3f5f7', pants: arch === 'nurse' ? '#4fb3bf' : pick(['#3a4a63', '#4a4e57']), print: arch === 'nurse' ? 'scrub' : 'open', neck: 1, longSleeve: arch === 'doctor', shoe: '#f2f2f2', hem: arch === 'doctor' ? -0.14 : -0.06, hairStyle: L.female ? pick(['B', 'P', 'W']) : L.hairStyle, badge: true, badgeCol: '#f4f4f4' }); if (arch === 'nurse') L.pants = L.shirt;
      break;
    case 'mechanic':
      L.female = L.female && chance(0.5); uniform({ shirt: pick(['#8b9099', '#c9b79c', '#5c677d']), print: 'overall', acc: pick(['#2f4a7a', '#8a3324', '#3f5b3a']), shoe: '#3b2416', hat: chance(0.5) ? 'cap' : null, hatCol: pick(['#8a3324', '#25262b']) }); L.pants = L.acc;
      break;
    case 'pilot':
      uniform({ shirt: '#f4f4f4', print: 'shirt', acc: '#1b2233', sleeveCol: '#f4f4f4', pants: '#1b2233', shoe: '#101010', hat: 'copcap', hatCol: '#1b2233', hem: 0.07, badge: true, badgeCol: '#e9c46a', faceId: L.female ? 'fSmile' : pick(['mStache', 'mSmile']) }); if (L.female) L.hairStyle = 'P';
      break;
    case 'groundcrew':
      uniform({ shirt: pick(['#ff8c1a', '#d7f23c']), print: 'hivis', pants: '#2b3550', shoe: '#3b2416', phones: true, phonesCol: '#f2c230', hat: null, longSleeve: chance(0.4) });
      break;
    default: // casual
      if (chance(0.3)) L.sleeve = false; else L.print = pick(['plain', 'plain', 'stripes', 'sunset', 'open', 'dots']);
      casualBottom(); if (chance(0.15)) { L.hat = 'cap'; L.hatCol = pick(HATS); } L.bag = chance(0.14);
      break;
  }
  if (L.dress) L.shorts = false;
  return L;
}
// Fills in what a look leaves open (also the plain look objects of missions.js). Fields, all optional:
// print (PRINTS) acc neck 0 crew 1 V 2 tank 3 collar 4 bare shoulders · hem (height where the top ends, 0.07 tucked, 0.17 cropped)
// sleeveEnd legEnd (bind-pose heights) · sleeveCol belt sock gloves pantW · skirt skirtLen flare · sequin glow · faceId (FACES)
// hairStyle S short Q quiff L long W bob B bun P ponytail C curly M stage set N shaved · beard phones badge apron
// K short with a fringe U one side shaved T plait R curlers · beardL patch cord cans hood fur scarf tied mantle earrings (parts of the cast) · metal 0..1 coat (the skirt part is
// the open lower half of a long coat) iris · hat cap sunhat copcap hardhat toque beanie beret · carry (prop held while walking: 'tray', 'clipboard', 'cup')
function wear(L) {
  const a = L.arch, d = (k, v) => { if (L[k] === undefined) L[k] = v; };
  const formal = ['business', 'cop', 'clerk', 'pilot', 'guard', 'receptionist'].includes(a);
  d('print', L.dress ? 'plain' : a === 'business' ? (colorOf(L.shirt).equals(colorOf(L.pants)) || a === 'business' && L.hat === 'sunhat' ? 'suit' : 'shirt') : a === 'worker' ? 'overall' : 'plain');
  if (L.dress && L.print !== 'dots') L.print = 'plain';
  const jacket = L.print === 'suit' || L.print === 'tux';
  d('acc', L.female && L.print === 'suit' && a !== 'bouncer' ? '#e9e6e2' : L.print === 'stripes' || L.print === 'hawaii' ? pick(['#ffffff', '#ffd166', '#1d3557', '#ef476f', '#2a9d8f']) : L.print === 'overall' ? L.pants : L.print === 'sunset' ? '#ff9f5a' : pick(['#8d1f3c', '#1f3d5a', '#5a2a6b', '#25262b']));
  if (L.print === 'open') { if (L.hem === undefined) L.hem = -0.07; }
  d('neck', L.dress ? (L.sleeve ? 1 : chance(0.3) ? 4 : 2) : !L.sleeve ? 2 : formal || jacket || L.longSleeve || L.print === 'vest' || L.print === 'police' || L.print === 'open' ? 3 : chance(0.25) ? 1 : 0);
  d('hem', L.dress ? -0.2 : jacket ? -0.12 : formal || L.print === 'vest' ? 0.07 : a === 'worker' ? 0.0 : a === 'swimmer' && L.female ? 0.2 : -0.045);
  d('sleeveEnd', L.longSleeve ? -0.045 : L.sleeve ? 0.345 : 1);
  if (L.dress || L.skirt) { d('skirtLen', L.dress ? pick([0.42, 0.5, 0.58, 0.8]) : 0.45); d('flare', rr(0.03, 0.14)); d('legEnd', -0.16); }
  d('legEnd', L.shorts ? (L.female ? -0.26 : -0.41) : -0.9);
  d('pantW', L.female ? 0.004 : 0.012); d('belt', jacket || L.dress ? L.pants : pick(['#2b1b12', '#111111', '#5a3a22'])); d('sock', L.shorts && !L.dress && L.shoe !== L.skin && !L.female ? 0.12 : 0);
  if (L.female) L.beard = false; if (L.beardL) L.beard = true;
  const old = a === 'elder';
  d('faceId', L.female ? (old ? 'fOld' : pick(['f0', 'f1', 'fSmile', 'f0', 'fShy', 'fMake'])) : old ? 'mOld' : pick(['m0', 'm1', 'mSmile', 'm0', 'mStern', 'mTired']));
  if (L.hairStyle === 'N') d('buzz', L.hair === L.skin ? 0 : 0.55); d('buzz', 0.35);
  d('phonesCol', '#2de2e6'); d('iris', IRIS[Math.max(0, FACES.indexOf(L.faceId)) % 6]); d('furCol', '#e6d8bd'); d('scarfCol', '#b9252f'); d('mantleCol', '#d9c7a2'); d('apronCol', '#33415c'); d('badgeCol', '#e9c46a'); d('bandCol', GANG_BAND); d('gunCol', '#1d1f24');
  return L;
}
// ------------------------------------------------------------------ pose kit
// rig(ped, Tg, S) turns a readable body description into joint angles: the feet stay where they are put (two-bone IK), the
// hands reach points, the pelvis moves over the feet. That is what makes dancing, serving and sitting look planted.
// S = { root: [x, y, z] pelvis offset from standing (metres, scale 1), yaw: turn of the whole body,
//   pel / spi / che: [pitch, yaw, roll] of pelvis, waist and shoulders, look: [pitch, yaw, roll] of the head in body space,
//   fL / fR: { x, z, y: lift, yaw: toe out +, pitch: heel up + / toe up -, knee: extra knee-out },
//   hL / hR: { x, y, z: palm centre, s: 'b' body space (floor = 0) or 'c' from the base of the neck (default), tw: + palm down,
//              pole: elbow direction, w: [x, y, z] wrist } }. +X = the person's left, +Z = forward. Returns { exact: true, ... }.
const _k1 = new THREE.Matrix4(), _k2 = new THREE.Matrix4(), _k3 = new THREE.Matrix4(), _k4 = new THREE.Matrix4(), _k5 = new THREE.Matrix4(), _ke = new THREE.Euler();
const _a1 = new THREE.Vector3(), _a2 = new THREE.Vector3(), _a3 = new THREE.Vector3(), _a4 = new THREE.Vector3(), _a5 = new THREE.Vector3(), _a6 = new THREE.Vector3(), _a7 = new THREE.Vector3();
const eul = (m, a, b, c) => m.makeRotationFromEuler(_ke.set(a, b, c, 'XYZ'));
// limb whose bones hang along -Y: rotation that brings the end to d (parent frame) with the joint bending towards f.
// sign +1 knee (shin folds back), -1 elbow (forearm folds forward). Writes euler to Tg[j], flexion to Tg[j + 3].
function limb(Tg, j, d, f, l1, l2, sign) {
  const D = clamp(d.length(), 0.12, l1 + l2 - 0.0015), c = clamp((l1 * l1 + l2 * l2 - D * D) / (2 * l1 * l2), -1, 1), K = Math.PI - Math.acos(c);
  // rest-frame direction of the end, flexed
  const u = _a4.set(0, -l1 - l2 * Math.cos(K), -sign * l2 * Math.sin(K)).normalize(), dn = _a5.copy(d).normalize();
  const X = _a6.crossVectors(f, dn); if (X.lengthSq() < 1e-6) X.set(1, 0, 0); X.normalize();
  const F = _a7.crossVectors(dn, X);
  _k2.makeBasis(X, dn, F);                                        // target frame (columns)
  const Fs = _a3.set(1, 0, 0).crossVectors(u, _a3.set(1, 0, 0));  // rest frame
  _k3.makeBasis(_a2.set(1, 0, 0), u, Fs).transpose();
  _k2.multiply(_k3); _ke.setFromRotationMatrix(_k2, 'XYZ');
  Tg[j] = _ke.x; Tg[j + 1] = _ke.y; Tg[j + 2] = _ke.z; Tg[j + 3] = sign * K; Tg[j + 4] = 0; Tg[j + 5] = 0;
  return _k2;
}
const O3 = [0, 0, 0];
function rig(p, Tg, S) {
  const r = S.root || O3, pe = S.pel || O3, sp = S.spi || O3, ch = S.che || O3;
  const seat = !!p.seat; // in vehicles there is no floor under the feet frame: heights are relative to the seat
  const P0x = r[0], P0y = HIP_H + r[1], P0z = r[2];
  const Rp = eul(_k1, pe[0], pe[1], pe[2]); void seat;
  for (let i = 0; i < 3; i++) { Tg[PELVIS * 3 + i] = pe[i]; Tg[SPINE * 3 + i] = sp[i]; Tg[CHEST * 3 + i] = ch[i]; }
  const Ri = _k5.copy(Rp).transpose();
  for (const s of [1, -1]) {
    const f = (s > 0 ? S.fL : S.fR) || { x: s * 0.1, z: 0 }, hip = s > 0 ? HIPL : HIPR, yaw = s * (f.yaw ?? 0.16), pt = f.pitch || 0;
    const cp = Math.cos(pt), sn = Math.sin(pt), zz = pt >= 0 ? 0.115 - 0.115 * cp + 0.08 * sn : -0.06 + 0.06 * cp + 0.08 * sn, ay = pt >= 0 ? 0.08 * cp + 0.115 * sn : 0.08 * cp - 0.06 * sn;
    const h = _a1.set(s * 0.092, -0.045, 0).applyMatrix4(Rp);
    const d = _a1.set((f.x ?? s * 0.1) + Math.sin(yaw) * zz - P0x - h.x, (f.y || 0) + ay - P0y - h.y, (f.z || 0) + Math.cos(yaw) * zz - P0z - h.z).applyMatrix4(Ri);
    const ky = yaw + s * (f.knee ?? 0.06), fw = new THREE.Vector3(Math.sin(ky), 0.0, Math.cos(ky)).applyMatrix4(Ri);
    const Rh = limb(Tg, hip * 3, d, fw, 0.43, 0.42, 1);
    // ankle: keep the sole as asked
    _k3.copy(Rp).multiply(Rh).multiply(eul(_k4, Tg[hip * 3 + 3], 0, 0)).transpose();
    eul(_k4, 0, yaw, 0); _k3.multiply(_k4).multiply(eul(_k4, pt, 0, f.roll || 0));
    _ke.setFromRotationMatrix(_k3, 'XYZ'); Tg[hip * 3 + 6] = clamp(_ke.x, -1, 1.1); Tg[hip * 3 + 7] = clamp(_ke.y, -0.6, 0.6); Tg[hip * 3 + 8] = clamp(_ke.z, -0.5, 0.5);
  }
  // chest frame in body space
  const C = new THREE.Matrix4().makeTranslation(P0x, P0y, P0z).multiply(Rp).multiply(_k4.makeTranslation(0, 0.06, 0)).multiply(eul(_k3, sp[0], sp[1], sp[2])).multiply(_k4.makeTranslation(0, 0.43, 0)).multiply(eul(_k3, ch[0], ch[1], ch[2]));
  const Ci = C.clone().invert();
  for (const s of [1, -1]) {
    const h = s > 0 ? S.hL : S.hR, sh = s > 0 ? SHL : SHR; if (!h) continue;
    const d = _a1.set(h.x, h.y, h.z); if (h.s === 'b') d.applyMatrix4(Ci); d.x -= s * 0.195; d.y += 0.015;
    const pole = h.pole || [s * 0.55, -1, -0.45], f = new THREE.Vector3(-pole[0], -pole[1], -pole[2]).normalize();
    limb(Tg, sh * 3, d, f, 0.275, 0.335, -1);
    Tg[sh * 3 + 4] = -s * (h.tw || 0); const w = h.w || O3; Tg[sh * 3 + 6] = w[0]; Tg[sh * 3 + 7] = s * w[1]; Tg[sh * 3 + 8] = s * w[2];
  }
  const L = S.look || O3, H = HEAD * 3;
  Tg[H] = clamp(L[0] - (pe[0] + sp[0] + ch[0]) * 0.8, -0.7, 0.7); Tg[H + 1] = clamp(L[1] - pe[1] - sp[1] - ch[1], -1.25, 1.25); Tg[H + 2] = clamp(L[2] - (pe[2] + sp[2] + ch[2]) * 0.7, -0.5, 0.5);
  return { exact: true, rootX: P0x, rootY: r[1], rootZ: P0z, rootYaw: S.yaw || 0, prop: S.prop, propL: S.propL, look: S.follow, gripL: S.hL?.g ?? (S.propL ? PROP_GRIP[S.propL] ?? 0.95 : S.hL?.tw > 1 ? 0.06 : 0.28), gripR: S.hR?.g ?? (S.prop ? PROP_GRIP[S.prop] ?? 0.95 : S.hR?.tw > 1 ? 0.06 : 0.28) };
}
const PROP_GRIP = { tray: 0.05, clipboard: 0.45, cloth: 0.35, phone: 0.8, box: 0.08, mug: 0.8, knit: 0.8 }; // how far the fingers close (default 0.95)
const hand = (x, y, z, tw = 0, o) => ({ x, y, z, tw, ...o });
const bodyHand = (x, y, z, tw = 0, o) => ({ x, y, z, tw, s: 'b', ...o });

// keyframes [beat, ...values]: every key is REACHED on its beat after a move of `w` beats, then held. Loops over `len`.
function track(keys, len, b, w = 0.6, out = []) {
  b = ((b % len) + len) % len; let i = keys.length - 1; while (i >= 0 && keys[i][0] > b) i--;
  const a = keys[i < 0 ? keys.length - 1 : i], n = keys[(i + 1) % keys.length], tn = n[0] <= b ? n[0] + len : n[0], k0 = clamp(1 - (tn - b) / Math.min(w, Math.max(0.05, tn - (a[0] > b ? a[0] - len : a[0]))), 0, 1), k = k0 * k0 * (3 - 2 * k0);
  for (let q = 1; q < a.length; q++) out[q - 1] = lerp(a[q], n[q] ?? a[q], k);
  out.k = k0; return out;
}
const flip = (rows, idx) => rows.map((r) => r.map((v, i) => (idx.includes(i) ? -v : v)));
/*
 * Dance moves. All positions in metres, beats on the clock of the club. L and R feet: [beat, x, z, yaw, pitch] (steps get a small arc),
 * hands [beat, x, y, z, twist] from the base of the neck, root [beat, x, y, z], pel / spi / che [beat, pitch, yaw, roll].
 * dip = how much the knees give on every beat.
 */
const MOVES = {
  step: { len: 4, dip: 0.045, L: [[0, 0.25, 0.02, 0.25, 0], [3, -0.03, 0.05, 0.1, 0.35]], R: [[1, 0.03, 0.05, 0.1, 0.35], [2, -0.25, 0.02, 0.25, 0]],
    root: [[0, 0.13, 0, 0], [1, 0.16, 0, 0.01], [2, -0.13, 0, 0], [3, -0.16, 0, 0.01]], pel: [[0, 0, 0.12, 0.05], [1, 0, 0.16, -0.09], [2, 0, -0.12, -0.05], [3, 0, -0.16, 0.09]], che: [[0, 0.04, -0.2, -0.05], [1, 0.02, -0.1, 0.08], [2, 0.04, 0.2, 0.05], [3, 0.02, 0.1, -0.08]],
    hL: [[0, 0.33, -0.36, 0.06, 0.4], [1, 0.12, -0.17, 0.32, 0.4], [2, 0.3, -0.3, 0.16, 0.3], [3, 0.2, -0.34, 0.2, 0.4]], hR: [[0, -0.3, -0.3, 0.16, 0.3], [1, -0.2, -0.34, 0.2, 0.4], [2, -0.33, -0.36, 0.06, 0.4], [3, -0.12, -0.17, 0.32, 0.4]] },
  up: { len: 4, dip: 0.07, L: [[0, 0.17, 0.03, 0.3, 0.12]], R: [[0, -0.17, -0.02, 0.3, 0.12]], root: [[0, 0.05, 0, 0], [2, -0.05, 0, 0]], pel: [[0, 0.03, 0.05, 0.06], [2, 0.03, -0.05, -0.06]], che: [[0, -0.06, 0.1, -0.06], [2, -0.06, -0.1, 0.06]], look: [-0.16, 0, 0],
    hL: [[0, 0.25, 0.4, 0.12, 0.2], [0.5, 0.3, 0.25, 0.16, 0.2], [1, 0.22, 0.42, 0.13, 0.2], [1.5, 0.3, 0.26, 0.16, 0.2], [2, 0.26, 0.4, 0.13, 0.2], [2.5, 0.3, 0.25, 0.16, 0.2], [3, 0.24, 0.42, 0.12, 0.2], [3.5, 0.3, 0.25, 0.16, 0.2]],
    hR: [[0, -0.16, -0.22, 0.27, 0.6], [1, -0.18, -0.16, 0.27, 0.6], [2, -0.16, -0.22, 0.27, 0.6], [3, -0.18, -0.16, 0.27, 0.6]] },
  hips: { len: 4, dip: 0.025, L: [[0, 0.13, 0.04, 0.35, 0], [1, 0.13, 0.04, 0.35, 0.42]], R: [[0, -0.13, -0.02, 0.35, 0.42], [1, -0.13, -0.02, 0.35, 0]].map((r) => r), loop: 2,
    root: [[0, 0.075, -0.015, 0], [1, -0.075, -0.015, 0.01]], pel: [[0, 0.03, 0.2, 0.15], [1, 0.03, -0.2, -0.15]], spi: [[0, 0, -0.14, -0.1], [1, 0, 0.14, 0.1]], che: [[0, -0.02, -0.12, -0.09], [1, -0.02, 0.12, 0.09]],
    hL: [[0, 0.2, 0.3, 0.12, 0.2], [2, 0.06, 0.38, 0.06, 0.6]], hR: [[0, -0.27, -0.42, 0.1, 0.9], [2, -0.22, -0.3, 0.24, 1.2]], ease: 1.6 },
  twist: { len: 2, dip: 0.03, low: -0.09, L: [[0, 0.13, 0.05, 0.75, 0.28], [1, 0.13, 0.05, -0.45, 0.28]], R: [[0, -0.13, -0.03, -0.45, 0.28], [1, -0.13, -0.03, 0.75, 0.28]], slide: true, pel: [[0, 0.06, 0.38, 0], [1, 0.06, -0.38, 0]], spi: [[0, 0.06, -0.42, 0.04], [1, 0.06, 0.42, -0.04]], che: [[0, 0, -0.2, 0], [1, 0, 0.2, 0]],
    hL: [[0, 0.36, -0.28, 0.02, 0.5], [1, 0.2, -0.24, 0.32, 0.5]], hR: [[0, -0.2, -0.24, 0.32, 0.5], [1, -0.36, -0.28, 0.02, 0.5]] },
  house: { len: 4, dip: 0.055, low: -0.03, L: [[0, 0.16, 0.06, 0.25, 0], [1, 0.16, 0.0, 0.25, 0.3], [2, 0.26, 0.02, 0.4, 0], [3, 0.14, 0.02, 0.25, 0]], R: [[0, -0.16, 0.0, 0.25, 0.3], [1, -0.26, 0.02, 0.4, 0], [2, -0.14, 0.02, 0.25, 0], [3, -0.16, 0.06, 0.25, 0]],
    root: [[0, 0.04, 0, 0.03], [0.5, 0.02, 0, -0.03], [1, -0.06, 0, 0.03], [1.5, 0, 0, -0.03], [2, 0.06, 0, 0.03], [2.5, 0.03, 0, -0.03], [3, -0.02, 0, 0.03], [3.5, 0.02, 0, -0.03]], spi: [[0, 0.2, 0, 0], [0.5, -0.08, 0, 0], [1, 0.2, 0, 0], [1.5, -0.08, 0, 0], [2, 0.2, 0, 0], [2.5, -0.08, 0, 0], [3, 0.2, 0, 0], [3.5, -0.08, 0, 0]], che: [[0, -0.1, 0.1, 0], [0.5, 0.1, 0, 0], [1, -0.1, -0.1, 0], [1.5, 0.1, 0, 0], [2, -0.1, 0.1, 0], [2.5, 0.1, 0, 0], [3, -0.1, -0.1, 0], [3.5, 0.1, 0, 0]],
    hL: [[0, 0.3, -0.2, 0.22, 0.9], [1, 0.33, -0.1, 0.14, 0.9], [2, 0.26, -0.24, 0.27, 0.9], [3, 0.33, -0.12, 0.12, 0.9]], hR: [[0, -0.33, -0.1, 0.14, 0.9], [1, -0.26, -0.24, 0.27, 0.9], [2, -0.33, -0.12, 0.12, 0.9], [3, -0.3, -0.2, 0.22, 0.9]] },
  run: { len: 2, dip: 0.03, lift: 0.17, L: [[0, 0.1, 0.17, 0.1, 0], [1, 0.1, -0.17, 0.1, 0.45]], R: [[0, -0.1, -0.17, 0.1, 0.45], [1, -0.1, 0.17, 0.1, 0]], root: [[0, 0.02, 0, 0], [1, -0.02, 0, 0]], pel: [[0, 0.08, -0.12, 0], [1, 0.08, 0.12, 0]], che: [[0, 0.02, 0.24, 0], [1, 0.02, -0.24, 0]], spi: [[0, 0.06, 0, 0]],
    hL: [[0, 0.25, -0.34, -0.06, 0.1], [1, 0.16, -0.14, 0.32, 0.1]], hR: [[0, -0.16, -0.14, 0.32, 0.1], [1, -0.25, -0.34, -0.06, 0.1]] },
  salsa: { len: 8, dip: 0.02, L: [[0, 0.1, 0.22, 0.15, 0], [2, 0.11, 0.0, 0.2, 0], [4, 0.11, 0.0, 0.2, 0.0], [5, 0.12, 0.02, 0.25, 0.1]], R: [[1, -0.12, 0.0, 0.25, 0], [4, -0.1, -0.22, 0.2, 0.3], [6, -0.11, 0.0, 0.2, 0]], root: [[0, 0.05, 0, 0.12], [1, -0.05, 0, 0.02], [2, 0.05, 0, 0], [4, -0.05, 0, -0.1], [5, 0.05, 0, -0.01], [6, -0.05, 0, 0]],
    pel: [[0, 0, -0.18, 0.11], [1, 0, 0.12, -0.12], [2, 0, 0, 0.13], [4, 0, 0.18, -0.12], [5, 0, -0.1, 0.12], [6, 0, 0, -0.13]], che: [[0, 0, 0.16, -0.07], [1, 0, -0.1, 0.07], [2, 0, 0, -0.08], [4, 0, -0.16, 0.07], [5, 0, 0.1, -0.07], [6, 0, 0, 0.08]],
    hL: [[0, 0.24, -0.2, 0.2, 0.3], [1, 0.22, -0.22, 0.26, 0.3], [4, 0.2, -0.2, 0.33, 0.3], [5, 0.24, -0.22, 0.24, 0.3]], hR: [[0, -0.2, -0.2, 0.33, 0.3], [1, -0.24, -0.22, 0.24, 0.3], [4, -0.24, -0.2, 0.2, 0.3], [5, -0.22, -0.22, 0.26, 0.3]] },
  disco: { len: 4, dip: 0.03, L: [[0, 0.2, 0.0, 0.4, 0]], R: [[0, -0.2, 0.04, 0.5, 0.0], [1, -0.18, 0.04, 0.1, 0.4], [2, -0.2, 0.04, 0.5, 0], [3, -0.18, 0.04, 0.1, 0.4]], root: [[0, -0.08, 0, 0], [1, 0.1, 0, 0], [2, -0.08, 0, 0], [3, 0.1, 0, 0]], pel: [[0, 0, -0.1, -0.13], [1, 0, 0.18, 0.12], [2, 0, -0.1, -0.13], [3, 0, 0.18, 0.12]], che: [[0, -0.06, -0.25, 0.16], [1, 0.1, 0.35, -0.1], [2, -0.06, -0.25, 0.16], [3, 0.1, 0.35, -0.1]],
    look: null, hR: [[0, -0.42, 0.34, 0.12, 0.3], [1, 0.2, -0.42, 0.2, 0.6], [2, -0.42, 0.34, 0.12, 0.3], [3, 0.2, -0.42, 0.2, 0.6]], hL: [[0, 0.27, -0.45, 0.06, 0.9]], hw: 0.75 },
  clap: { len: 2, dip: 0.05, L: [[0, 0.17, 0, 0.3, 0.05]], R: [[0, -0.17, 0, 0.3, 0.05]], root: [[0, 0.06, 0, 0], [1, -0.06, 0, 0]], pel: [[0, 0, 0.06, 0.06], [1, 0, -0.06, -0.06]], che: [[0, -0.04, 0, -0.05], [1, -0.04, 0, 0.05]], hL: [[0.55, 0.22, 0.36, 0.14, 0.0], [1, 0.03, 0.4, 0.16, 0], [1.55, 0.22, 0.36, 0.14, 0], [2, 0.03, 0.4, 0.16, 0]], hR: [[0.55, -0.22, 0.36, 0.14, 0], [1, -0.03, 0.4, 0.16, 0], [1.55, -0.22, 0.36, 0.14, 0], [2, -0.03, 0.4, 0.16, 0]] },
  spin: { len: 4, dip: 0.02, L: [[0, 0.1, 0.03, 0.2, 0], [1, 0.03, 0.02, 0.1, 0.4], [3, 0.16, 0, 0.3, 0]], R: [[0, -0.14, 0, 0.3, 0], [1, -0.04, -0.01, 0.1, 0.45], [3, -0.16, 0, 0.3, 0]], yaw: [[0, 0], [2.6, TAU], [4, TAU]], pel: [[0, 0, -0.2, 0], [1, 0, 0.1, 0], [3, 0, 0, 0.06]], che: [[0, 0, -0.3, 0], [1, 0, 0.2, 0], [3, 0, 0, -0.05]],
    hL: [[0, 0.3, -0.1, 0.25, 0.4], [1, 0.08, -0.12, 0.22, 0.4], [3, 0.42, 0.12, 0.15, 0.6]], hR: [[0, -0.3, -0.2, -0.1, 0.4], [1, -0.08, -0.17, 0.22, 0.4], [3, -0.42, 0.12, 0.15, 0.6]] },
  // ---- stage: Marea alta (long waves of the arms, lunges, a turn)
  tide: { len: 8, dip: 0.0, ease: 1.7, fw: 1.2, L: [[0, 0.3, 0.05, 0.5, 0], [4, 0.17, -0.02, 0.3, 0.3]], R: [[0, -0.17, -0.02, 0.3, 0.3], [4, -0.3, 0.05, 0.5, 0]], root: [[0, 0.16, -0.09, 0], [2, 0, 0.0, 0], [4, -0.16, -0.09, 0], [6, 0, 0.0, 0]], pel: [[0, 0, 0.15, 0.06], [4, 0, -0.15, -0.06]], spi: [[0, 0.02, 0.1, -0.2], [2, -0.12, 0, 0], [4, 0.02, -0.1, 0.2], [6, -0.12, 0, 0]], che: [[0, 0, 0.06, -0.14], [2, -0.08, 0, 0], [4, 0, -0.06, 0.14], [6, -0.08, 0, 0]],
    hL: [[0, 0.52, 0.1, 0.12, 0.8], [2, 0.2, 0.52, 0.06, 0.3], [4, 0.02, 0.4, 0.22, 0.4], [6, 0.38, -0.28, 0.22, 1.2]], hR: [[0, -0.02, 0.4, 0.22, 0.4], [2, -0.38, -0.28, 0.22, 1.2], [4, -0.52, 0.1, 0.12, 0.8], [6, -0.2, 0.52, 0.06, 0.3]], look: null },
  foam: { len: 4, dip: 0.02, ease: 1.0, L: [[0, 0.14, 0.12, 0.3, 0], [2, 0.12, -0.08, 0.3, 0.35]], R: [[0, -0.12, -0.08, 0.3, 0.35], [2, -0.14, 0.12, 0.3, 0]], root: [[0, 0.05, -0.02, 0.06], [2, -0.05, -0.02, 0.06]], pel: [[0, 0, -0.22, 0.09], [2, 0, 0.22, -0.09]], che: [[0, -0.05, 0.25, -0.08], [2, -0.05, -0.25, 0.08]],
    hL: [[0, 0.44, 0.02, 0.2, 0.9], [1, 0.48, 0.16, 0.05, 0.6], [2, 0.12, -0.2, 0.36, 1.0], [3, 0.3, -0.12, 0.34, 1]], hR: [[0, -0.12, -0.2, 0.36, 1.0], [1, -0.3, -0.12, 0.34, 1], [2, -0.44, 0.02, 0.2, 0.9], [3, -0.48, 0.16, 0.05, 0.6]] },
  // ---- stage: Los Farolillos (sharp isolations: short moves, long holds)
  lantern: { len: 8, dip: 0.0, ease: 0.2, fw: 0.3, L: [[0, 0.18, 0, 0.35, 0], [4, 0.28, 0, 0.5, 0]], R: [[0, -0.18, 0, 0.35, 0], [4, -0.28, 0, 0.5, 0]], root: [[0, 0, -0.01, 0], [2, 0.08, -0.03, 0], [3, -0.08, -0.03, 0], [4, 0, -0.12, 0], [6, 0, -0.12, 0], [7, 0, -0.01, 0]],
    che: [[0, 0, 0, 0], [1, 0, 0.35, 0], [2, 0, -0.35, 0], [3, 0, 0, 0.14], [4, 0.05, 0, 0], [6, 0.05, 0.3, 0], [7, -0.05, 0, 0]], spi: [[0, 0, 0, 0], [3, 0, 0, -0.1], [4, 0.1, 0, 0], [7, 0, 0, 0]],
    hL: [[0, 0.27, -0.16, 0.3, 0], [1, 0.44, 0.0, 0.12, 0.8], [2, 0.3, 0.32, 0.14, 0], [3, 0.44, -0.02, 0.1, 0.8], [4, 0.1, -0.12, 0.34, 1.4], [5, 0.3, 0.3, 0.14, 0], [6, 0.52, -0.02, 0.1, 1.4], [7, 0.27, -0.5, 0.08, 0]], hR: [[0, -0.27, -0.16, 0.3, 0], [1, -0.3, 0.32, 0.14, 0], [2, -0.44, 0.0, 0.12, 0.8], [3, -0.3, 0.3, 0.14, 0], [4, -0.1, -0.12, 0.34, 1.4], [5, -0.52, -0.02, 0.1, 1.4], [6, -0.3, 0.3, 0.14, 0], [7, -0.27, -0.5, 0.08, 0]],
    look: [[0, 0, 0, 0], [1, 0, 0.6, 0], [2, 0, -0.6, 0], [3, 0, 0, 0.2], [4, 0.3, 0, 0], [5, 0, 0, 0], [6, 0, -0.5, 0], [7, -0.15, 0, 0]] },
  circuit: { len: 4, dip: 0.02, ease: 0.22, fw: 0.3, L: [[0, 0.2, 0.02, 0.4, 0], [2, 0.12, 0.02, 0.2, 0]], R: [[0, -0.2, 0.02, 0.4, 0], [2, -0.12, 0.02, 0.2, 0]], root: [[0, 0.06, -0.05, 0], [1, -0.06, -0.05, 0], [2, 0.03, -0.01, 0], [3, -0.03, -0.01, 0]], che: [[0, 0, 0, 0.12], [1, 0, 0, -0.12], [2, 0.1, 0, 0], [3, -0.1, 0, 0]],
    hL: [[0, 0.5, 0.0, 0.05, 0.9], [0.5, 0.42, 0.12, 0.05, 0.9], [1, 0.42, -0.14, 0.1, 0.9], [1.5, 0.5, 0.02, 0.05, 0.9], [2, 0.08, 0.1, 0.33, 1.4], [3, 0.26, 0.4, 0.12, 0]], hR: [[0, -0.42, -0.14, 0.1, 0.9], [0.5, -0.5, 0.02, 0.05, 0.9], [1, -0.5, 0.0, 0.05, 0.9], [1.5, -0.42, 0.12, 0.05, 0.9], [2, -0.08, -0.06, 0.33, 1.4], [3, -0.26, -0.45, 0.12, 0]] },
};
MOVES.hips.len = 2; MOVES.hips.L[1] = [1, 0.13, 0.04, 0.35, 0.42]; MOVES.hips.hL = [[0, 0.24, 0.24, 0.16, 0.2], [1, 0.12, 0.33, 0.12, 0.5]]; MOVES.hips.hR = [[0, -0.28, -0.42, 0.08, 0.9], [1, -0.22, -0.32, 0.22, 1.1]];
for (const k in MOVES) { const m = MOVES[k]; for (const f of ['L', 'R', 'root', 'pel', 'spi', 'che', 'hL', 'hR', 'yaw']) if (m[f]) m[f].sort((a, b) => a[0] - b[0]); }
// performs move `name` at beat b. o: { amp, mirror, late (arms lag in beats), hold: { hL, hR } fixed hands, prop, propL }
function dance(p, Tg, name, b, o = {}) {
  const m = MOVES[name] || MOVES.step, A = o.amp ?? 1, mir = o.mirror ? -1 : 1, W = m.ease || 0.62, late = o.late ?? 0.07;
  const v = (k, bb, w) => (Array.isArray(m[k]?.[0]) ? track(m[k], m.len, bb, w) : null);
  const down = m.dip * A * Math.pow(0.5 + 0.5 * Math.cos(b * TAU), 1.4), rt = v('root', b, W * 1.1) || O3;
  const foot = (k) => { const f = track(m[k], m.len, b, m.fw || 0.5), arc = Math.sin(clamp(f.k, 0, 1) * Math.PI); const moved = m.slide ? 0 : arc; return { x: f[0] * lerp(1, A, 0.4), z: f[1], y: moved * (m.lift || 0.035) * (m[k].length > 1 ? 1 : 0), yaw: f[2], pitch: f[3] + moved * 0.12 }; };
  const an = (k, bb) => { const q = v(k, bb, W * 1.1); return q ? [q[0] * A, q[1] * A * mir, q[2] * A * mir] : [0, 0, 0]; };
  const bb0 = b, hd = (k) => { const q = v(k, b - late, m.hw || W); return { x: q[0] * mir, y: q[1], z: q[2], tw: q[3], w: [0, 0, m.fw < 1 ? 0 : -0.28 + 0.24 * Math.sin((bb0 - late) * Math.PI + (k === 'hL' ? 0 : 2))], pole: [(mir * (k === 'hL' ? 1 : -1)) * 0.8, q[1] > 0.1 ? -0.55 : -1, -0.35] }; };
  let fL = foot('L'), fR = foot('R'), hL = hd('hL'), hR = hd('hR'); if (mir < 0) { [fL, fR] = [fR, fL]; fL.x = -fL.x; fR.x = -fR.x; [hL, hR] = [hR, hL]; }
  const spi = an('spi', b - 0.04), che = an('che', b - 0.06), y = v('yaw', b, 2.6);
  let lk; if (Array.isArray(m.look?.[0])) { const q = track(m.look, m.len, b, W); lk = [q[0], q[1] * mir, q[2] * mir]; } else { const n = Math.pow(0.5 + 0.5 * Math.cos((b - 0.1) * TAU), 2) * 0.1 * A, h = m.look || O3; lk = [h[0] + n - 0.03, che[1] * 0.35 + Math.sin(b * 0.39 + p.rnd[1] * 9) * 0.22, -rt[0] * mir * 0.7]; if (m.look === null) lk[1] = clamp(-(name === 'disco' ? hR.x : hL.x + hR.x) * -0.9, -0.7, 0.7) * (name === 'disco' ? 1 : 1); if (name === 'disco') lk[0] = hR.y > 0 || hL.y > 0 ? -0.2 : 0.1; }
  return rig(p, Tg, { root: [rt[0] * A * mir, rt[1] * A + (m.low || 0) - down - 0.012, rt[2] * A], pel: an('pel', b), spi, che, look: lk, fL, fR, hL: o.hL || hL, hR: o.hR || hR, yaw: y ? y[0] * mir : 0, prop: o.prop, propL: o.propL });
}
const DANCES = ['step', 'hips', 'house', 'up', 'disco', 'twist', 'salsa', 'run', 'clap'];
const FEM_FAV = ['hips', 'step', 'salsa', 'up', 'disco', 'clap'], MAS_FAV = ['step', 'house', 'up', 'run', 'twist', 'clap'];

// everyday and staff poses. fn(ped, t, Tg, kit) -> result of rig()
const breathe = (t) => Math.sin(t * 1.7) * 0.012;
const shift = (p, t, k = 1) => { const w = Math.sin(t * 0.31 + p.rnd[1] * 6); return { w, root: [w * 0.035 * k, -0.012 - 0.01 * Math.abs(w), 0], pel: [0, 0, w * 0.05 * k], che: [0, 0, -w * 0.045 * k], fL: { x: 0.12, z: 0.02, yaw: 0.25, knee: 0.05 }, fR: { x: -0.12, z: -0.01, yaw: 0.25, knee: 0.05 } }; };
const cyc = (t, len, off = 0) => (((t + off) % len) + len) % len;
const seg = (x, a, b) => ease(clamp((x - a) / (b - a), 0, 1));
const win = (x, a, b, f = 0.35) => seg(x, a, a + f) * (1 - seg(x, b - f, b));
const mixH = (a, b, k) => ({ ...(k < 0.5 ? a : b), x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, k), z: lerp(a.z, b.z, k), tw: lerp(a.tw || 0, b.tw || 0, k), pole: (a.pole || b.pole) ? [0, 1, 2].map((i) => lerp((a.pole || [Math.sign(a.x) * 0.55, -1, -0.45])[i], (b.pole || [Math.sign(b.x) * 0.55, -1, -0.45])[i], k)) : undefined, w: a.w || b.w ? [0, 1, 2].map((i) => lerp((a.w || O3)[i], (b.w || O3)[i], k)) : undefined });
const scan = (t, p, k = 0.6) => Math.sin(t * 0.43 + p.rnd[2] * 8) * k + Math.sin(t * 1.07 + p.rnd[3] * 5) * k * 0.25;
const HANG_L = hand(0.265, -0.56, 0.05, 0.1), HANG_R = hand(-0.265, -0.56, 0.05, 0.1);
// seat: height of the seat above the floor (ped.ai.seatH), feet at z
const sitBase = (p, h0, o = {}) => { const h = (p.ai.seatH ?? h0) / p.scale; return { root: [0, h + 0.115 - HIP_H, o.back ? -0.02 : 0], pel: [o.pel ?? -0.12, 0, 0], fL: { x: 0.14, z: o.z ?? 0.4, y: o.fy || 0, yaw: 0.14, pitch: o.toe || 0, knee: 0.05 }, fR: { x: -0.14, z: (o.z ?? 0.4) - 0.03, y: o.fy || 0, yaw: 0.14, pitch: o.toe || 0, knee: 0.05 } }; };
const beatOf = (N, t) => N.G.club?.beat ?? t * 2.03;
const POSES = {
  // ---------------------------------------------------------------- dance floor
  dance(p, t, Tg, N) { // everybody has a taste, an energy and a small personal delay; the move changes every 16 beats
    const b = beatOf(N, t) - 0.03 - p.rnd[4] * 0.07, s = Math.floor(b / 16 + p.rnd[2]), fav = p.look.female ? FEM_FAV : MAS_FAV, h = Math.abs(Math.sin(s * 12.9898 + p.rnd[0] * 78.2) * 43758.5) % 1;
    const nm = p.look.arch === 'elder' ? (h < 0.5 ? 'step' : 'twist') : fav[(h * fav.length) | 0], drink = p.look.drink ?? (p.rnd[5] < 0.18);
    return dance(p, Tg, nm, b, { amp: 0.72 + p.rnd[3] * 0.42, mirror: (s & 1) === 1, late: 0.05 + p.rnd[1] * 0.08, ...(drink ? { hR: hand(-0.24, -0.2, 0.3, 0), prop: 'glass' } : {}) });
  },
  // ---------------------------------------------------------------- stage. ped.ai.cue (beats) delays a performer: canons and waves
  showTide(p, t, Tg, N) { const b = beatOf(N, t) - (p.ai.cue || 0), k = Math.floor(b / 8) % 4; return dance(p, Tg, k === 3 ? (((b % 8) + 8) % 8 < 4 ? 'spin' : 'foam') : k === 2 ? 'foam' : 'tide', b, { mirror: !!p.ai.mirror, late: 0 }); },
  showLantern(p, t, Tg, N) { const b = beatOf(N, t) - (p.ai.cue || 0), k = Math.floor(b / 8) % 4; return dance(p, Tg, k === 1 ? 'circuit' : k === 3 ? 'circuit' : 'lantern', b, { mirror: p.ai.mirror ? k !== 3 : k === 3, late: 0 }); },
  showBow(p, t, Tg) { const c = cyc(p.ai.t, 5), k = win(c, 0.3, 2.6, 0.7); return rig(p, Tg, { root: [0, -0.02 - 0.03 * k, -0.06 * k], pel: [0.35 * k, 0, 0], spi: [0.5 * k, 0, 0], che: [0.15 * k, 0, 0], look: [0.8 * k, 0, 0], fL: { x: 0.07, z: 0.08, yaw: 0.2 }, fR: { x: -0.08, z: -0.05, yaw: 0.35 }, hL: mixH(hand(0.42, 0.25, 0.1, -0.4), hand(0.4, -0.35, 0.0, -0.6), k), hR: mixH(hand(-0.42, 0.25, 0.1, -0.4), hand(-0.02, -0.28, 0.24, 0), k) }); },
  // singer: microphone close to the mouth, the free hand tells the story, weight rolls with the song (4-beat phrases)
  sing(p, t, Tg, N) {
    const b = beatOf(N, t) - (p.ai.cue || 0), w = Math.sin(b * Math.PI / 2), ph = Math.floor(b / 8) % 4, f = seg(((b % 8) + 8) % 8, 0, 1.6) * (1 - seg(((b % 8) + 8) % 8, 6.6, 8));
    const G1 = [hand(0.46, 0.02, 0.26, -1.1, { pole: [0.6, -1, 0] }), hand(0.2, 0.5, 0.1, 0.1, { pole: [1, -0.2, 0] }), hand(0.06, -0.14, 0.24, 0.2), hand(0.42, 0.3, 0.22, -0.7, { pole: [1, -0.6, 0] })][ph], big = ph === 1 || ph === 3 ? f : 0;
    return rig(p, Tg, { root: [w * 0.06, -0.02 - 0.012 * Math.cos(b * TAU), 0], pel: [0, w * 0.12, w * 0.09], spi: [-0.05 - 0.1 * big, -w * 0.08, -w * 0.05], che: [-0.04 - 0.08 * big, 0.1 * w, -w * 0.05], look: [-0.06 - 0.2 * big, w * 0.25, w * 0.08], fL: { x: 0.14, z: 0.07, yaw: 0.35, pitch: Math.max(0, -w) * 0.3 }, fR: { x: -0.12, z: -0.04, yaw: 0.35, pitch: Math.max(0, w) * 0.3 }, hL: mixH(hand(0.3, -0.42, 0.14, 0.4), G1, f), hR: hand(-0.05, -0.01 + 0.02 * big, 0.185, -0.2, { pole: [-1, -0.75, 0.1], w: [0.5, 0, 0] }), prop: 'mic' });
  },
  // ---------------------------------------------------------------- DJ: decks 0.95-1.05 m high and about 0.45 m in front
  dj(p, t, Tg, N) {
    const b = beatOf(N, t), s = ((b % 32) + 32) % 32, y0 = (p.ai.deskH ?? 1.02) / p.scale + 0.05, down = Math.pow(0.5 + 0.5 * Math.cos(b * TAU), 1.4), sw = Math.sin(b * Math.PI);
    const cue = win(s, 8, 15.5, 0.9), hype = win(s, 26, 31.6, 0.8), jog = Math.sin(b * TAU * 2) * 0.035 * win(s, 17, 24, 0.5), kn = Math.sin(b * 0.8) * 0.05;
    const deckL = bodyHand(0.3, y0, 0.44 + jog, 1.25, { w: [0, 0, 0.35] }), deckR = bodyHand(-0.08 - 0.12 * seg(s, 16, 17) + kn, y0 + 0.02, 0.42, 1.25, { w: [0, 0, 0.35] });
    return rig(p, Tg, { root: [sw * 0.03, -0.035 - down * 0.035, 0.0], pel: [0.06, 0, sw * 0.035], spi: [0.1 - 0.16 * hype, sw * 0.04, 0], che: [0.06, cue * 0.25, -sw * 0.04], look: [0.32 * (1 - hype) - 0.15 * hype + down * 0.12 - 0.12 * cue, -0.45 * cue + Math.sin(b * 0.2) * 0.25 * (1 - cue), 0.25 * cue], fL: { x: 0.17, z: 0.04, yaw: 0.25 }, fR: { x: -0.17, z: -0.02, yaw: 0.25, pitch: 0.18 * (1 - down) },
      hL: mixH(deckL, hand(0.13, 0.13, 0.03, 0, { pole: [1, -0.7, 0.35] }), cue), hR: mixH(deckR, hand(-0.27, 0.42 - down * 0.1, 0.18, 0.1, { pole: [-1, -0.3, 0] }), hype) });
  },
  // ---------------------------------------------------------------- bar: wipe, shake, pour, serve (24 s loop). ai.deskH = counter height
  bartend(p, t, Tg, N) {
    const c = cyc(t, 24), y0 = (p.ai.deskH ?? 1.08) / p.scale + 0.03, S = shift(p, t, 0.8);
    const wipe = win(c, 0, 5.4, 0.5), shake = win(c, 7, 12.4, 0.4), pour = win(c, 13.2, 17.2, 0.5), serve = win(c, 18, 21, 0.6), a = t * 5.2, q = t * 26;
    let hL = bodyHand(0.26, y0, 0.32, 1.35, { w: [0, 0, 0.4] }), hR = bodyHand(-0.26, y0, 0.32, 1.35, { w: [0, 0, 0.4] }), look = [0.1, 0.1, 0], prop = null, propL = null, spi = [0.08, 0, 0], che = [0, 0, 0];
    if (wipe > 0) { hR = mixH(hR, bodyHand(-0.12 + Math.cos(a) * 0.12, y0 + 0.01, 0.38 + Math.sin(a) * 0.06, 1.45, { w: [0, 0, 0.35] }), wipe); look = [0.35 * wipe, -0.15, 0]; spi = [0.08 + 0.1 * wipe, 0, 0]; che = [0, Math.cos(a) * 0.05 * wipe, 0]; prop = c < 5.4 ? 'cloth' : null; }
    if (shake > 0) { const j = Math.sin(q) * 0.055 * shake, k = 0.03 * Math.cos(q * 0.5); hR = mixH(hR, hand(-0.2 + j * 0.4, 0.1 + k, 0.21 + j, -0.1, { pole: [-1, -0.45, -0.1] }), shake); hL = mixH(hL, hand(-0.09 + j * 0.4, 0.06 + k, 0.27 + j, 0.3, { pole: [0.7, -0.8, 0.3] }), shake); look = [-0.03, -0.3 * shake, 0.1 * shake]; che = [-0.04, -0.22 * shake, 0.03]; prop = 'shaker'; }
    if (pour > 0) { hR = mixH(hR, bodyHand(-0.03, y0 + 0.3, 0.36, 1.35 * seg(c, 13.8, 14.4) * (1 - seg(c, 16.3, 16.9)), { pole: [-1, -0.2, -0.3] }), pour); hL = mixH(hL, bodyHand(0.14, y0 + 0.05, 0.4, 0, { pole: [0.8, -0.8, -0.3] }), pour); look = [0.4 * pour, 0.05, 0]; prop = 'shaker'; propL = 'glass'; }
    if (serve > 0) { hL = mixH(hL, bodyHand(0.12, y0 + 0.06, 0.32 + 0.26 * seg(c, 18.4, 19.4), 0), serve); look = [0.0, 0.1, 0]; spi = [0.08 + 0.12 * serve, 0, 0]; propL = c < 20 ? 'glass' : null; }
    return rig(p, Tg, { ...S, spi, che, look, hL, hR, prop, propL, follow: c > 5.4 && !pour && !shake });
  },
  barShake(p, t, Tg, N) { return POSES.bartend(p, 9 + (t % 2), Tg, N); },
  // standing behind a counter, hands resting on it, greets whoever is near
  counter(p, t, Tg) { const S = shift(p, t, 0.7), y0 = (p.ai.deskH ?? 1.05) / p.scale + 0.03, n = win(cyc(t, 13), 4, 6.4, 0.5); return rig(p, Tg, { ...S, spi: [0.07 + breathe(t), 0, 0], look: [0.02, scan(t, p, 0.35), 0], hL: bodyHand(0.27, y0, 0.33, 1.4, { w: [0, 0, 0.45] }), hR: mixH(bodyHand(-0.27, y0, 0.33, 1.4, { w: [0, 0, 0.45] }), hand(-0.3, -0.14, 0.33, -0.9), n), follow: true }); },
  reception(p, t, Tg) { const c = cyc(t, 17), k = 1 - win(c, 9, 14, 0.6), y0 = (p.ai.deskH ?? 1.02) / p.scale + 0.05, S = shift(p, t, 0.6), f = (o) => Math.max(0, Math.sin(t * 11 + o)) * 0.018 * k; return rig(p, Tg, { ...S, spi: [0.06 + breathe(t), 0, 0], look: [0.34 * k, 0.05 * Math.sin(t * 0.8), 0], hL: bodyHand(0.13, y0 + f(0), 0.36, 1.45, { w: [0, 0, 0.2] }), hR: mixH(hand(-0.28, -0.16, 0.32, -0.8), bodyHand(-0.13, y0 + f(2.1), 0.36, 1.45, { w: [0, 0, 0.2] }), k), follow: k < 0.5 }); },
  till(p, t, Tg) { const c = cyc(t, 9), y0 = (p.ai.deskH ?? 1.0) / p.scale + 0.08, k = win(c, 1, 5, 0.4), tap = Math.max(0, Math.sin(t * 9)) * 0.03 * k; return rig(p, Tg, { ...shift(p, t, 0.7), spi: [0.08, -0.12 * k, 0], look: [0.3 * k, -0.25 * k, 0], hL: bodyHand(0.25, y0 - 0.05, 0.32, 1.4, { w: [0, 0, 0.4] }), hR: mixH(bodyHand(-0.25, y0 - 0.05, 0.32, 1.4, { w: [0, 0, 0.4] }), bodyHand(-0.26, y0 + 0.08 - tap, 0.42, 1.2), k), follow: k < 0.3 }); },
  // door staff: hands clasped low, wide stance, slow scan; sometimes a finger to the earpiece
  bouncer(p, t, Tg) { const e = win(cyc(t, 19, p.rnd[1] * 19), 5, 9, 0.5), S = shift(p, t, 0.5); return rig(p, Tg, { ...S, root: [S.root[0], -0.02, 0], fL: { x: 0.19, z: 0, yaw: 0.35 }, fR: { x: -0.19, z: 0, yaw: 0.35 }, spi: [-0.04 + breathe(t), 0, 0], che: [-0.03, 0, 0], look: [0.05 * e, scan(t, p, 0.75) * (1 - 0.7 * e), -0.12 * e], hL: hand(0.02, -0.55, 0.2, 0.7, { pole: [1, -0.3, -0.25] }), hR: mixH(hand(-0.045, -0.515, 0.225, 0.8, { pole: [-1, -0.3, -0.25] }), hand(-0.115, 0.1, 0.05, 0.1, { pole: [-1, -0.6, 0.4] }), e), follow: e < 0.1 }); },
  armsCrossed(p, t, Tg) { const S = shift(p, t); return rig(p, Tg, { ...S, spi: [-0.03 + breathe(t), 0, 0], look: [0, scan(t, p), 0], hL: hand(-0.1, -0.225, 0.165, 0.9, { pole: [0.85, -1, 0.1], w: [0, 0, -0.35] }), hR: hand(0.115, -0.18, 0.2, 0.9, { pole: [-0.85, -1, 0.1], w: [0, 0, -0.5] }), follow: true }); },
  guard(p, t, Tg) { const S = shift(p, t, 0.4); return rig(p, Tg, { ...S, fL: { x: 0.16, z: 0, yaw: 0.3 }, fR: { x: -0.16, z: 0, yaw: 0.3 }, spi: [-0.05 + breathe(t), 0, 0], look: [0, scan(t, p, 0.7), 0], hL: hand(0.03, -0.44, -0.17, 0.2, { pole: [1, -0.4, -0.5] }), hR: hand(-0.04, -0.42, -0.19, 0.2, { pole: [-1, -0.4, -0.5] }), follow: true }); },
  // waiter at rest: tray on the raised palm. Walking, look.carry = 'tray' (or 'clipboard', 'box', 'helmet') does the same with the legs free
  serve(p, t, Tg) { const S = shift(p, t, 0.8); return rig(p, Tg, { ...S, spi: [-0.03, 0, 0], look: [0, scan(t, p, 0.5), 0], hR: hand(-0.3, -0.03, 0.2, -1.45, { pole: [-0.35, -1, -0.1], w: [0, 0, 1.3] }), hL: hand(0.02, -0.4, -0.15, 0.2, { pole: [1, -0.4, -0.5] }), prop: 'tray', follow: true }); },
  inspect(p, t, Tg) { const c = cyc(t, 11, p.rnd[2] * 11), w = win(c, 2, 7, 0.5), S = shift(p, t); return rig(p, Tg, { ...S, spi: [0.05, 0, 0], look: [0.4 * w, 0.1 + scan(t, p, 0.4) * (1 - w), 0.05], hL: hand(0.14, -0.24, 0.28, -0.9, { w: [0, 0, 0.3] }), hR: mixH(hand(-0.25, -0.45, 0.14, 0.3), hand(0.06 + Math.sin(t * 7) * 0.02, -0.16 + Math.sin(t * 2.3) * 0.03, 0.3, 0.6), w), propL: 'clipboard', follow: w < 0.2 }); },
  sweep(p, t, Tg) { const a = Math.sin(t * 2.1), S = shift(p, t, 0.3); return rig(p, Tg, { ...S, root: [a * 0.03, -0.03, 0], fL: { x: 0.14, z: 0.12, yaw: 0.2 }, fR: { x: -0.14, z: -0.1, yaw: 0.35 }, pel: [0.08, a * 0.12, 0], spi: [0.2, a * 0.22, 0], look: [0.5, a * 0.1, 0], hR: hand(-0.12 + a * 0.1, -0.12, 0.3, 0.0, { pole: [-1, -0.5, -0.2], w: [0.9, 0, 0] }), hL: hand(-0.02 + a * 0.2, -0.42, 0.36, 0.2, { pole: [0.8, -0.6, -0.4] }), prop: 'broom' }); },
  cook(p, t, Tg) { const y0 = (p.ai.deskH ?? 0.92) / p.scale + 0.08, a = t * 4.2, c = win(cyc(t, 12), 7, 10, 0.4); return rig(p, Tg, { ...shift(p, t, 0.6), spi: [0.14, 0, 0], look: [0.42, 0, 0], hL: bodyHand(0.2, y0, 0.36, 0.4), hR: mixH(bodyHand(-0.08 + Math.cos(a) * 0.05, y0 + 0.07, 0.38 + Math.sin(a) * 0.05, 0.6), hand(-0.08, 0.03, 0.24, 0.3), c), prop: 'fork' }); },
  mechanic(p, t, Tg) { const y0 = (p.ai.deskH ?? 0.8) / p.scale, a = Math.sin(t * 3.2); return rig(p, Tg, { root: [0.02, -0.07, -0.12], pel: [0.42, 0, 0], spi: [0.42, a * 0.04, 0], che: [0.1, 0, 0], look: [0.95, scan(t, p, 0.2), 0], fL: { x: 0.18, z: 0.14, yaw: 0.25 }, fR: { x: -0.17, z: -0.16, yaw: 0.35, pitch: 0.15 }, hL: bodyHand(0.24, y0 + 0.1, 0.5, 1.2, { w: [0, 0, 0.4] }), hR: bodyHand(-0.1 + a * 0.05, y0 + 0.08 + a * 0.05, 0.56, 0.9), prop: 'wrench' }); },
  crouch(p, t, Tg) { return rig(p, Tg, { root: [0, -0.5, -0.04], pel: [0.15, 0, 0], spi: [0.3, 0, 0], look: [0.35, scan(t, p, 0.3), 0], fL: { x: 0.13, z: 0.16, yaw: 0.2, knee: 0.25 }, fR: { x: -0.13, z: -0.14, yaw: 0.2, pitch: 0.75, knee: 0.3 }, hL: hand(0.18, -0.34, 0.34, 0.6), hR: hand(-0.1 + Math.sin(t * 3) * 0.03, -0.4, 0.36, 0.8) }); },
  // over an open bonnet: one hand on the wing, the other among the pipes; every now and then a look at who is beside
  leanEngine(p, t, Tg) { const y0 = (p.ai.deskH ?? 0.92) / p.scale, a = Math.sin(t * 1.1), b = Math.sin(t * 2.3), up = win(cyc(t, 15, p.rnd[1] * 15), 10, 13.4, 0.8); return rig(p, Tg, { root: [0.015, -0.05, -0.16], pel: [0.4 - 0.16 * up, 0.05 * a, 0], spi: [0.34 - 0.16 * up, a * 0.06, 0], che: [0.12, 0, 0], look: [0.85 - 0.75 * up, 0.12 * a, 0], fL: { x: 0.16, z: 0.12, yaw: 0.2 }, fR: { x: -0.15, z: -0.16, yaw: 0.3, pitch: 0.12 }, hL: bodyHand(0.3, y0 + 0.04, 0.42, 1.25, { w: [-0.5, 0, 0] }), hR: bodyHand(-0.08 + a * 0.05, y0 + 0.02 + b * 0.02, 0.52 + 0.03 * b, 0.7), follow: up > 0.5 }); },
  spanner(p, t, Tg) { const y0 = (p.ai.deskH ?? 0.92) / p.scale, c = (t * 0.42) % 1, a = c < 0.62 ? lerp(-0.7, 0.75, ease(c / 0.62)) : lerp(0.75, -0.7, ease(clamp((c - 0.66) / 0.3, 0, 1))), k = Math.sin(t * 2.64); return rig(p, Tg, { root: [0.015, -0.055, -0.16], pel: [0.4, 0.05 * k, 0], spi: [0.34, 0.06 * k, 0.02 * k], che: [0.12, 0, 0], look: [0.9, -0.05, 0], fL: { x: 0.17, z: 0.13, yaw: 0.2 }, fR: { x: -0.16, z: -0.17, yaw: 0.3, pitch: 0.15 }, hL: bodyHand(0.26, y0 + 0.03, 0.44, 1.2), hR: bodyHand(-0.04 - Math.cos(a) * 0.15, y0 + 0.05 + (c > 0.62 ? 0.03 * Math.sin((c - 0.62) / 0.38 * Math.PI) : 0), 0.46 + Math.sin(a) * 0.15, 1.2), prop: 'wrench' }); },
  // on a log by the fire: hands to the warmth, a stick now and then
  sitFire(p, t, Tg) { const k = 0.5 + 0.5 * Math.sin(t * 0.35 + p.rnd[1] * 6), rub = win(cyc(t, 11, p.rnd[2] * 11), 6, 9, 0.5) * 0.02 * Math.sin(t * 12); return rig(p, Tg, { ...sitBase(p, 0.4, { z: 0.36, pel: 0.1 }), spi: [0.3 + breathe(t), 0.04 * Math.sin(t * 0.4), 0], look: [0.16, scan(t, p, 0.4), 0], hL: hand(lerp(0.17, 0.06, k), -0.24 + rub, lerp(0.34, 0.42, k), 0.4 + 0.5 * k), hR: hand(lerp(-0.17, -0.06, k), -0.24 - rub, lerp(0.34, 0.42, k), 0.4 + 0.5 * k), follow: true }); },
  holdCup(p, t, Tg) { const c = cyc(t, 10, p.rnd[1] * 10), k = win(c, 3, 5.6, 0.7), base = p.ai.seatH ? sitBase(p, 0.44) : shift(p, t); return rig(p, Tg, { ...base, spi: [(p.ai.seatH ? 0.16 : 0) - 0.05 * k + breathe(t), 0, 0], look: [-0.16 * k, scan(t, p, 0.45) * (1 - k), 0], hR: mixH(hand(-0.09, -0.2, 0.27, 0.05), hand(-0.05, 0.075, 0.175, 0.35, { pole: [-1, -0.7, 0.1] }), k), hL: mixH(hand(0.03, -0.215, 0.28, 0.3, { pole: [1, -0.8, 0] }), hand(0.1, -0.3, 0.22, 0.4), k), prop: 'mug', follow: k < 0.1 }); },
  carryBox(p, t, Tg) { return rig(p, Tg, { ...shift(p, t, 0.5), spi: [-0.1 + breathe(t), 0, 0], look: [0.05, scan(t, p, 0.4), 0], hR: hand(-0.215, -0.3, 0.27, 0.05, { pole: [-0.6, -1, -0.5], w: [-0.3, 0, 0], g: 0.05 }), hL: hand(0.215, -0.3, 0.27, 0.05, { pole: [0.6, -1, -0.5], w: [-0.3, 0, 0], g: 0.05 }), prop: 'box', follow: true }); },
  // Tornillo: two needles, one scarf, no hurry
  knit(p, t, Tg) { const a = Math.sin(t * 7), b = Math.cos(t * 7), up = win(cyc(t, 13, p.rnd[1] * 13), 8, 11.5, 0.6); return rig(p, Tg, { ...(p.ai.seatH ? sitBase(p, 0.44) : shift(p, t, 0.6)), spi: [0.06 + breathe(t), 0, 0], look: [0.45 * (1 - up), scan(t, p, 0.5) * up, 0], hR: hand(-0.1 + a * 0.012, -0.19 + b * 0.014, 0.27, -0.2, { g: 0.8 }), hL: hand(0.085 - a * 0.012, -0.19 - b * 0.014, 0.28, 0.2, { g: 0.8 }), prop: 'knit', follow: up > 0.5 }); },
  helmet(p, t, Tg) { return rig(p, Tg, { ...shift(p, t, 1.2), spi: [breathe(t), 0, 0], look: [0, scan(t, p, 0.5), 0], hR: hand(-0.27, -0.45, 0.05, 0.1, { g: 0.9 }), hL: hand(0.235, -0.36, -0.02, 0.9, { pole: [1, -0.1, -0.5] }), prop: 'helmet', follow: true }); },
  // ---------------------------------------------------------------- guests
  drink(p, t, Tg) { const c = cyc(t, 9, p.rnd[1] * 9), k = win(c, 3, 5.6, 0.7), S = shift(p, t); return rig(p, Tg, { ...S, spi: [-0.02 - 0.05 * k, 0, 0], look: [-0.2 * k, scan(t, p, 0.45) * (1 - k), 0], hR: mixH(hand(-0.19, -0.2, 0.27, 0), hand(-0.055, 0.075, 0.175, 0.35, { pole: [-1, -0.7, 0.1] }), k), hL: p.rnd[3] > 0.5 ? hand(0.27, -0.45, 0.08, 0.6) : hand(0.0, -0.32, 0.17, 0.6, { pole: [1, -0.6, -0.1] }), prop: 'glass', follow: k < 0.1 }); },
  coffee(p, t, Tg, N) { const r = POSES.drink(p, t, Tg, N); r.prop = 'cup'; return r; },
  cheer(p, t, Tg, N) { const b = beatOf(N, t), d = Math.pow(0.5 + 0.5 * Math.cos(b * TAU), 1.4), k = win(cyc(b, 16, p.rnd[1] * 16), 2, 11, 1), y = 0.42 - d * 0.1; return rig(p, Tg, { root: [Math.sin(b * Math.PI) * 0.03, -0.02 - d * 0.045, 0], spi: [-0.06, 0, 0], look: [-0.12 + d * 0.08, scan(t, p, 0.3), 0], fL: { x: 0.14, z: 0.03, yaw: 0.25, pitch: 0.2 * (1 - d) }, fR: { x: -0.14, z: 0, yaw: 0.25, pitch: 0.2 * (1 - d) }, hL: mixH(hand(0.3, -0.35, 0.2, 0.5), hand(0.27, y, 0.13, 0.1, { pole: [1, -0.4, 0] }), k), hR: mixH(hand(-0.2, -0.2, 0.28, 0.4), hand(-0.25, y + 0.04, 0.14, 0.1, { pole: [-1, -0.4, 0] }), k) }); },
  look(p, t, Tg, N) { return p.rnd[3] > 0.55 ? POSES.guard(p, t, Tg, N) : rig(p, Tg, { ...shift(p, t, 1.3), spi: [0.03 + breathe(t), 0, 0], look: [0.05, scan(t, p, 0.55), 0.04], hL: HANG_L, hR: HANG_R, follow: true }); },
  // gang corners, story contacts: arms crossed, talking with the hands or a hand on the hip
  hang(p, t, Tg, N) { const v = p.rnd[2]; return v < 0.45 ? POSES.armsCrossed(p, t, Tg, N) : v < 0.72 ? POSES.chat(p, t, Tg, N) : rig(p, Tg, { ...shift(p, t, 1.4), spi: [breathe(t), 0, 0], look: [0, scan(t, p, 0.6), 0.04], hL: hand(0.235, -0.43, 0.07, 0.8, { pole: [1, -0.15, -0.35], w: [0, 0, 0.5], g: 0.3 }), hR: HANG_R, follow: true }); },
  chat(p, t, Tg) { const a = Math.sin(t * 1.9 + p.rnd[2] * 9), b = Math.sin(t * 1.3 + p.rnd[3] * 9), k = clamp((a - 0.05) * 2, 0, 1), q = clamp((b - 0.3) * 2, 0, 1), m = Math.sin(t * 6.1) * 0.03; return rig(p, Tg, { ...shift(p, t, 1.2), spi: [0.02 + breathe(t), 0, 0], che: [0, a * 0.06, 0], look: [Math.sin(t * 3.1) * 0.05, Math.sin(t * 0.7) * 0.15, 0.03], hL: mixH(HANG_L, hand(0.27, -0.2 + m, 0.3, -0.7), k), hR: mixH(p.rnd[4] > 0.5 ? hand(-0.235, -0.43, 0.07, 0.8, { pole: [-1, -0.15, -0.35], w: [0, 0, 0.5] }) : HANG_R, hand(-0.24, -0.16 - m, 0.32, -0.5), q), follow: true }); },
  phone(p, t, Tg) { const k = clamp(Math.sin(t * 0.9) * 2, 0, 1); return rig(p, Tg, { ...shift(p, t, 1.3), spi: [0.02 + breathe(t), 0, 0], look: [0.05 + Math.sin(t * 2.3) * 0.04, scan(t, p, 0.4), -0.1], hR: hand(-0.135, 0.17, 0.05, 0.15, { pole: [-1, -0.9, 0.35] }), hL: mixH(HANG_L, hand(0.25, -0.24, 0.26, -0.6), k), prop: 'phone' }); },
  applaud(p, t, Tg) { const q = Math.abs(Math.sin(t * 9 + p.rnd[1] * 5)), S = shift(p, t); return rig(p, Tg, { ...S, spi: [0.02, 0, 0], look: [-0.05, 0, 0], hL: hand(0.02 + q * 0.08, -0.08, 0.3, 0.4), hR: hand(-0.02 - q * 0.08, -0.07, 0.3, 0.4) }); },
  // back against a wall (the wall is 0.18 m behind), one sole on it
  lean(p, t, Tg) { return rig(p, Tg, { root: [0, -0.05, -0.02], pel: [-0.1, 0, 0.03], spi: [-0.08 + breathe(t), 0, 0], look: [0.05, scan(t, p, 0.6), 0], fL: { x: 0.12, z: 0.16, yaw: 0.25 }, fR: { x: -0.1, z: -0.05, y: 0.3, yaw: 0.05, pitch: 0.75, knee: 0.1 }, hL: hand(-0.1, -0.225, 0.165, 0.9, { pole: [0.85, -1, 0.1], w: [0, 0, -0.35] }), hR: hand(0.115, -0.18, 0.2, 0.9, { pole: [-0.85, -1, 0.1], w: [0, 0, -0.5] }), follow: true }); },
  // elbow on a bar at the side of the left hand
  leanBar(p, t, Tg) { const y0 = (p.ai.deskH ?? 1.08) / p.scale + 0.04, c = win(cyc(t, 11, p.rnd[1] * 11), 3, 5.4, 0.7); return rig(p, Tg, { root: [0.05, -0.035, 0], pel: [0, 0, 0.09], spi: [0.02, 0, 0.1], look: [-0.12 * c, scan(t, p, 0.6) * (1 - c), 0], fL: { x: 0.14, z: 0.02, yaw: 0.3 }, fR: { x: 0.02, z: 0.1, yaw: 0.05, pitch: 0.5 }, hL: bodyHand(0.3, y0, 0.24, 1.3, { pole: [0.6, -0.6, -1] }), hR: mixH(hand(-0.2, -0.22, 0.27, 0), hand(-0.055, 0.075, 0.175, 0.35, { pole: [-1, -0.7, 0.1] }), c), prop: 'glass', follow: c < 0.1 }); },
  browse(p, t, Tg) { const c = cyc(t, 8, p.rnd[2] * 8), k = win(c, 2, 5, 0.6), y = 0.05 - p.rnd[3] * 0.35; return rig(p, Tg, { ...shift(p, t), spi: [0.04 + 0.08 * k, 0, 0], look: [0.12 - y * 0.5, Math.sin(t * 0.6) * 0.35, 0.06], hR: mixH(hand(-0.25, -0.48, 0.12, 0.3), hand(-0.12, y, 0.48, 0.4), k), hL: hand(0.05, -0.36, 0.16, 0.6, { pole: [1, -0.6, -0.1] }) }); },
  queue(p, t, Tg, N) { if (cyc(t, 23, p.rnd[1] * 23) < 9) return POSES.text(p, t, Tg, N); const v = p.rnd[2]; return v < 0.35 ? POSES.armsCrossed(p, t, Tg, N) : rig(p, Tg, { ...shift(p, t, 1.3), spi: [breathe(t), 0, 0], look: [0, scan(t, p, 0.8), 0.05], hL: v < 0.7 ? hand(0.225, -0.44, 0.1, 0.5) : HANG_L, hR: v < 0.7 ? hand(-0.225, -0.44, 0.1, 0.5) : HANG_R, follow: true }); },
  text(p, t, Tg) { const S = shift(p, t); return rig(p, Tg, { ...S, spi: [0.06, 0, 0], che: [0.05, 0, 0], look: [0.5, -0.05, 0], hR: hand(-0.1, -0.13, 0.3, -0.7, { w: [0, 0, 0] }), hL: hand(0.02 + Math.max(0, Math.sin(t * 6)) * 0.012, -0.15, 0.31, 0.2), prop: 'phone' }); },
  argue(p, t, Tg) { const a = Math.sin(t * 5.3), q = Math.sin(t * 1.9); return rig(p, Tg, { ...shift(p, t, 1.4), spi: [0.1, q * 0.15, 0], look: [0.02 + a * 0.06, 0, 0], hR: hand(-0.18, -0.05 + a * 0.06, 0.38, q > 0 ? -0.8 : 0.4), hL: q > 0 ? hand(0.3, -0.1 - a * 0.05, 0.3, -0.9) : hand(0.24, -0.4, 0.06, 0.8, { pole: [1, -0.2, -0.4] }) }); },
  wave(p, t, Tg) { return rig(p, Tg, { ...shift(p, t), look: [-0.05, 0, 0.05], hR: hand(-0.32 + Math.sin(t * 8) * 0.07, 0.3, 0.15, 0.2, { pole: [-1, -0.7, 0] }), hL: HANG_L, follow: true }); },
  handsUp(p, t, Tg) { const j = Math.sin(t * 21) * 0.003; return rig(p, Tg, { root: [0, -0.03 + j, 0], spi: [-0.04, 0, 0], look: [0.05, 0, 0], hL: hand(0.38, 0.24, 0.12, 0.9, { pole: [1, -0.8, 0] }), hR: hand(-0.38, 0.24, 0.12, 0.9, { pole: [-1, -0.8, 0] }) }); },
  hide(p, t, Tg) { return rig(p, Tg, { root: [0, -0.52 + Math.sin(t * 24) * 0.003, -0.05], pel: [0.2, 0, 0], spi: [0.5, 0, 0], che: [0.15, 0, 0], look: [0.75, 0, 0], fL: { x: 0.12, z: 0.1, yaw: 0.15, pitch: 0.2 }, fR: { x: -0.12, z: -0.02, yaw: 0.15, pitch: 0.45 }, hL: hand(0.09, 0.17, 0.02, 0.6, { pole: [0.9, 0.1, 1] }), hR: hand(-0.09, 0.17, 0.02, 0.6, { pole: [-0.9, 0.1, 1] }) }); },
  coverEyes(p, t, Tg) { const pk = win(cyc(t, 7), 4, 5.4, 0.4), base = p.seat || p.ai.seatH ? sitBase(p, 0.46) : shift(p, t, 0.5); return rig(p, Tg, { ...base, spi: [0.12, 0, 0], look: [0.2, 0.25 * pk, 0], hL: hand(0.035 + 0.05 * pk, 0.16, 0.13, 0.9, { pole: [0.9, -0.8, 0.4] }), hR: hand(-0.035, 0.17, 0.135, 0.9, { pole: [-0.9, -0.8, 0.4] }) }); },
  // ---------------------------------------------------------------- seated (ai.seatH = seat height above the floor)
  sitChair(p, t, Tg) { return rig(p, Tg, { ...sitBase(p, 0.46), spi: [0.1 + breathe(t), 0, 0], look: [0.05, scan(t, p, 0.5), 0], hL: hand(0.15, -0.38, 0.3, 1.3), hR: hand(-0.15, -0.38, 0.3, 1.3), follow: true }); },
  sit(p, t, Tg, N) { return p.rnd[2] > 0.6 ? rig(p, Tg, { ...sitBase(p, 0.44, { z: 0.34 }), spi: [0.32, 0, 0], look: [0.55, 0, 0], hR: hand(-0.08, -0.2, 0.3, -0.7), hL: hand(0.02, -0.22, 0.3, 0.2), prop: 'phone' }) : POSES[p.rnd[2] > 0.3 ? 'sitChair' : 'sitSofa'](p, t, Tg, N); }, // street benches
  sitDine(p, t, Tg) { const y0 = (p.ai.deskH ?? 0.76) / p.scale + 0.05, c = win(cyc(t, 6, p.rnd[1] * 6), 2, 3.8, 0.6); return rig(p, Tg, { ...sitBase(p, 0.46), spi: [0.2 + 0.05 * c, 0, 0], look: [0.3 - 0.2 * c, scan(t, p, 0.35), 0], hL: bodyHand(0.2, y0, 0.34, 1.2), hR: mixH(bodyHand(-0.16, y0 + 0.04, 0.38, 0.8), hand(-0.05, 0.05, 0.2, 0.7, { pole: [-1, -0.8, 0] }), c), prop: 'fork' }); },
  sitBar(p, t, Tg) { const y0 = (p.ai.deskH ?? 1.08) / p.scale + 0.03, c = win(cyc(t, 10, p.rnd[1] * 10), 3, 5.6, 0.7); return rig(p, Tg, { ...sitBase(p, 0.76, { z: 0.3, fy: 0.24, toe: 0.12 }), spi: [0.2 - 0.12 * c, 0, 0], look: [0.05 - 0.2 * c, scan(t, p, 0.6) * (1 - c), 0], hL: bodyHand(0.12, y0, 0.36, 1.1, { pole: [1, -0.6, -0.3] }), hR: mixH(bodyHand(-0.16, y0 + 0.07, 0.36, 0, { pole: [-1, -0.6, -0.3] }), hand(-0.055, 0.075, 0.175, 0.35, { pole: [-1, -0.7, 0.1] }), c), prop: 'glass', follow: c < 0.1 }); },
  sitSofa(p, t, Tg) { const B = sitBase(p, 0.4, { z: 0.5, pel: -0.4, back: true }), cross = p.rnd[2] > 0.45; if (cross) B.fR = { x: 0.03, z: 0.5, y: 0.3, yaw: -0.1, pitch: 0.35, knee: 0.2 }; return rig(p, Tg, { ...B, spi: [0.16 + breathe(t), 0, 0], look: [0.0, scan(t, p, 0.6), 0], hL: p.rnd[3] > 0.5 ? hand(0.5, -0.06, -0.06, 0.8, { pole: [0.4, -1, -0.3] }) : hand(0.2, -0.36, 0.28, 1.2), hR: hand(-0.16, -0.32, 0.3, cross ? 0.8 : 0.1), prop: p.rnd[4] > 0.55 ? 'glass' : null, follow: true }); },
  sitDesk(p, t, Tg) { const y0 = (p.ai.deskH ?? 0.74) / p.scale + 0.05, k = 1 - win(cyc(t, 21, p.rnd[1] * 21), 14, 18, 0.7), f = (o) => Math.max(0, Math.sin(t * 12 + o)) * 0.016; return rig(p, Tg, { ...sitBase(p, 0.46), spi: [0.16 - 0.16 * (1 - k), 0, 0], look: [0.18 * k, scan(t, p, 0.4) * (1 - k), 0], hL: bodyHand(0.11, y0 + f(0), 0.42, 1.45, { w: [0, 0, 0.15] }), hR: mixH(hand(-0.08, 0.0, 0.17, 0.4, { pole: [-1, -0.9, 0.2] }), bodyHand(-0.11, y0 + f(2.2), 0.42, 1.45, { w: [0, 0, 0.15] }), k), follow: k < 0.4 }); },
  cinema(p, t, Tg) { const c = win(cyc(t, 7, p.rnd[1] * 7), 2, 3.4, 0.5), sc = p.rnd[2] > 0.6; return rig(p, Tg, { ...sitBase(p, 0.44, { pel: -0.28, z: 0.46 }), spi: [0.1, 0, 0], look: [-0.08, Math.sin(t * 0.2 + p.rnd[1] * 9) * 0.12, 0.04], hL: hand(0.26, -0.33, 0.22, 1.3), hR: sc ? mixH(hand(-0.05, -0.32, 0.26, 0.6), hand(-0.04, 0.06, 0.18, 0.6, { pole: [-1, -0.8, 0.1] }), c) : hand(-0.26, -0.33, 0.22, 1.3) }); },
  drive(p, t, Tg) { return rig(p, Tg, { ...sitBase(p, 0.46, { z: 0.55, pel: -0.2 }), spi: [0.06, 0, 0], look: [0.03, scan(t, p, 0.2), 0], hL: hand(0.16, -0.19, 0.42, 0.5, { g: 0.95 }), hR: hand(-0.16, -0.19, 0.42, 0.5, { g: 0.95 }) }); },
  passenger(p, t, Tg) { return rig(p, Tg, { ...sitBase(p, 0.46, { z: 0.5, pel: -0.2 }), spi: [0.06 + breathe(t), 0, 0], look: [0.04, scan(t, p, 0.8), 0], hL: hand(0.14, -0.4, 0.28, 1.3), hR: hand(-0.14, -0.4, 0.28, 1.3), follow: true }); },
};
const LYING = new Set(['lounge', 'sleep', 'underCar']);
// poses that lie or sit on something: the body is not pushed about by the crowd
const SEATED = new Set(['underCar', 'sitFire', 'sit', 'sitChair', 'sitDine', 'sitBar', 'sitSofa', 'sitDesk', 'cinema', 'drive', 'passenger', 'sleep']);
// arm of somebody who walks with a thing in the hand
const LEGS = [[HIPL, 0, 1], [HIPR, 0.5, -1]];
const _carry = {}, _dummy = { ai: {}, scale: 1, rnd: [0, 0, 0, 0, 0, 0] };
function carryArm(Tg, id) {
  let c = _carry[id];
  if (!c) { const A = new Float32Array(NJ * 3); rig(_dummy, A, id === 'tray' ? { hR: hand(-0.29, -0.02, 0.2, -1.45, { pole: [-0.35, -1, -0.1], w: [0, 0, 1.3] }) } : id === 'clipboard' ? { hL: hand(0.2, -0.32, 0.18, 0.1) } : id === 'box' ? { spi: [-0.08, 0, 0], hR: hand(-0.215, -0.3, 0.27, 0.05, { pole: [-0.6, -1, -0.5], w: [-0.3, 0, 0] }), hL: hand(0.215, -0.3, 0.27, 0.05, { pole: [0.6, -1, -0.5], w: [-0.3, 0, 0] }) } : id === 'helmet' ? { hR: hand(-0.27, -0.45, 0.05, 0.1) } : { hR: hand(-0.2, -0.24, 0.27, 0) }); c = _carry[id] = A; }
  const j = (id === 'clipboard' ? SHL : SHR) * 3; for (let i = 0; i < 9; i++) Tg[j + i] = c[j + i]; if (id === 'box') for (let i = 0; i < 9; i++) Tg[SHL * 3 + i] = c[SHL * 3 + i];
}
// ------------------------------------------------------------------ scratch objects
const _eu = new THREE.Euler();
const _q = new THREE.Quaternion();
const _pv = new THREE.Vector3();
const _sc = new THREE.Vector3();
const _ml = new THREE.Matrix4();
const _mg = new THREE.Matrix4();
const _mb = new THREE.Matrix4();
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
const WHITE = new THREE.Color(1, 1, 1);

export class NPCs {
  constructor(G) {
    this.G = G;
    this.list = [];
    this.groups = [];
    this.gangHostile = false;
    this.ready = false;
    this._free = [];
    for (let i = MAX - 1; i >= 0; i--) this._free.push(i);
    this._slotUsed = new Uint8Array(MAX);
    this._hi = 0;
    this._frame = 0;
    this._popT = 0;
    this._scanT = 0;
    this._lastScream = -9;
    this._screams = 0;
    this._colorCache = new Map();
    this._T = new Float32Array(NJ * 3);
    this.speech = { on: false, who: '', text: '', hero: false, ped: null, last: null, pos: new THREE.Vector3(), to: null, open: 0, round: 0, mood: 0, t: 0, rate: 14 }; this._sTo = new THREE.Vector3(); this._subNow = null; this._gait = [0, 0, 0]; this._listener = null;
    this.riders = [];                // people sitting in vehicles (not in `list`: nobody else has to know about them)
    this._nextId = 1;
    this._initialFill = false;
    this._errs = new Map();
    this.stats = { spawned: 0, killed: 0 };
  }

  async init() {
    const G = this.G;
    this._lift = { value: 0 }; this._clock = { value: 0 }; // night lift: a touch of self-illumination; clock: blinks and sequins
    this.people = new PeopleMesh(G.scene, MAX, { shadows: G.settings?.quality !== 'low', lift: this._lift, clock: this._clock });
    this.crowds = []; G.world?.shadowOnly?.push(...this.people.shadows); G.world?.onCull?.push((cam, main) => this.cull(cam, main));
    // decals: sunbathers' towels and pools
    const mkFlat = (geo, rough) => {
      const m = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: rough, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), MAX);
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; m.receiveShadow = true; m.renderOrder = 1;
      for (let i = 0; i < MAX; i++) { m.setMatrixAt(i, ZERO); m.setColorAt(i, WHITE); }
      m.count = 0; m.visible = false; m.userData.used = new Set(); G.scene.add(m); return m;
    };
    this.matMesh = mkFlat(T(new THREE.PlaneGeometry(0.85, 1.9), { r: [-Math.PI / 2, 0, 0] }), 0.95);
    this.poolMesh = mkFlat(T(new THREE.CircleGeometry(0.5, 14), { r: [-Math.PI / 2, 0, 0] }), 0.25);
    this.poolMesh.material.transparent = true; this.poolMesh.material.opacity = 0.85; this.poolMesh.material.depthWrite = false;
    this._poses = {};
    for (const k in POSES) this._poses[k] = POSES[k];

    this._buildNav();

    G.events.on('shot', (e) => this._onShot(e));
    G.events.on('explosion', (e) => this._onExplosion(e));
    G.events.on('player:respawned', () => this._calmAll());
    G.events.on('player:died', () => this._calmAll(true));
    G.events.on('space', () => { this._roomDirty = true; });
    G.events.on('gang:hostile', (e) => this.setGangHostile(e?.value ?? e ?? true));
    this.ready = true;
  }

  // ================================================================== navigation (sidewalk strips)
  _buildNav() {
    const W = this.G.world;
    const strips = (W && W.walkStrips) || [];
    this.strips = strips.map((s, i) => {
      const dx = s.bx - s.ax, dz = s.bz - s.az, len = Math.hypot(dx, dz) || 1;
      const ux = dx / len, uz = dz / len;
      const px = uz, pz = -ux; // perpendicular
      const mx = (s.ax + s.bx) / 2, mz = (s.az + s.bz) / 2;
      let curb = 0;
      try {
        if (W.isRoad?.(mx + px * 3.2, mz + pz * 3.2)) curb = 1;
        else if (W.isRoad?.(mx - px * 3.2, mz - pz * 3.2)) curb = -1;
      } catch (e) { /* ignore */ }
      return { i, ax: s.ax, az: s.az, bx: s.bx, bz: s.bz, ux, uz, px, pz, len, curb, turn: [[], []], cross: [[], []] };
    });
    // spatial grid
    this._cell = 50;
    this._grid = new Map();
    for (const s of this.strips) {
      const x0 = Math.floor((Math.min(s.ax, s.bx) - 3) / this._cell), x1 = Math.floor((Math.max(s.ax, s.bx) + 3) / this._cell);
      const z0 = Math.floor((Math.min(s.az, s.bz) - 3) / this._cell), z1 = Math.floor((Math.max(s.az, s.bz) + 3) / this._cell);
      for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) {
        const k = x * 4096 + z; let a = this._grid.get(k); if (!a) { a = []; this._grid.set(k, a); } a.push(s.i);
      }
    }
    // endpoint links
    const E = [];
    for (const s of this.strips) { E.push({ s, k: 0, x: s.ax, z: s.az }); E.push({ s, k: 1, x: s.bx, z: s.bz }); }
    const rast = (x, z) => (W?.surfaceAt ? W.surfaceAt(x, z) : W && W._rast ? W._rast(x, z) : (W?.isRoad?.(x, z) ? 1 : W?.isSidewalk?.(x, z) ? 2 : 0));
    const pathOk = (ax, az, bx, bz) => {
      const L = Math.hypot(bx - ax, bz - az), n = Math.max(2, Math.ceil(L / 1.5));
      let road = 0;
      for (let i = 1; i < n; i++) {
        const x = ax + (bx - ax) * i / n, z = az + (bz - az) * i / n;
        const v = rast(x, z);
        if (v === 1) road++; else if (v !== 2 && v !== 7) return false;
        const c = W.collideCircle?.(x, z, 0.25); if (c && c.hit) return false;
      }
      return road > 0;
    };
    for (let a = 0; a < E.length; a++) {
      const ea = E[a], s = ea.s;
      const ox = ea.k === 1 ? s.ux : -s.ux, oz = ea.k === 1 ? s.uz : -s.uz;      // outward
      const nx = s.px * s.curb, nz = s.pz * s.curb;                              // towards curb
      for (let b = 0; b < E.length; b++) {
        if (a === b) continue;
        const eb = E[b]; if (eb.s === s) continue;
        const dx = eb.x - ea.x, dz = eb.z - ea.z;
        if (Math.abs(dx) > 36 || Math.abs(dz) > 36) continue;
        const d = Math.hypot(dx, dz);
        if (d < 4.6) { s.turn[ea.k].push(b); continue; }
        const along = dx * ox + dz * oz, lat = Math.abs(dx * oz - dz * ox);
        let ok = along > 4.5 && along < 34 && lat < 2.4;
        if (!ok && s.curb) { const an = dx * nx + dz * nz, la = Math.abs(dx * ox + dz * oz); ok = an > 4.5 && an < 34 && la < 2.4; }
        if (!ok) continue;
        if (!pathOk(ea.x, ea.z, eb.x, eb.z)) continue;
        const mx = (ea.x + eb.x) / 2, mz = (ea.z + eb.z) / 2;
        let node = null; try { node = W.nearestNode?.(mx, mz) || null; } catch (e) { node = null; }
        if (node && Math.hypot(node.x - mx, node.z - mz) > 30) node = null;
        s.cross[ea.k].push({ e: b, axis: Math.abs(dx) > Math.abs(dz) ? 'z' : 'x', node, mx, mz });
      }
    }
    this._E = E;
  }
  _nearestStrip(x, z, maxD = 40) {
    let best = null, bd = maxD, bt = 0;
    const cx = Math.floor(x / this._cell), cz = Math.floor(z / this._cell);
    for (let ix = cx - 1; ix <= cx + 1; ix++) for (let iz = cz - 1; iz <= cz + 1; iz++) {
      const a = this._grid?.get(ix * 4096 + iz); if (!a) continue;
      for (const i of a) {
        const s = this.strips[i];
        const t = clamp(((x - s.ax) * s.ux + (z - s.az) * s.uz), 0, s.len);
        const d = Math.hypot(s.ax + s.ux * t - x, s.az + s.uz * t - z);
        if (d < bd) { bd = d; best = s; bt = t; }
      }
    }
    return best ? { s: best, t: bt, d: bd } : null;
  }

  // ================================================================== public API
  // look for an archetype with fields overridden (staff uniforms, performers...)
  // the look of somebody of the story: a giver id ('marisol', 'tito'...) or the name ('nadia', 'berta'...); null for a key nobody has. Fresh object, over = fields to change
  castLook(key, over = null) { return castLook(key, over); }
  get castKeys() { return [...Object.keys(CAST), ...Object.keys(CAST_ALIAS)]; }
  makeLook(arch, over = null) { const L = makeLook(arch); return over ? Object.assign(L, over) : L; }
  /**
   * Idle poses: spawnPed(..., { idle: name }) or setIdle(ped, name). Built in (POSES above):
   *  floor  dance (own taste, on the beat) · stage  showTide showLantern showBow sing (ai.cue = delay in beats, ai.mirror) · dj
   *  staff  bartend barShake counter reception till bouncer armsCrossed guard serve inspect sweep cook mechanic crouch
   *  guests drink coffee cheer applaud lean leanBar browse queue text argue wave handsUp hide coverEyes stand chat phone look hang
   *  workshop and camp: leanEngine spanner (deskH = the edge of the wing) underCar sitFire (seatH) holdCup carryBox knit helmet
   *  seated sitChair sitDine sitBar sitSofa sitDesk cinema (opts.seatH = seat height, opts.deskH = counter / table height, metres)
   * New ones: registerPose(name, fn). fn(ped, t, Tg, J, dt) writes joint targets (radians) at Tg[J.<JOINT> + axis] and may return
   * { rootX, rootY, rootZ, rootYaw, lam, exact, prop, propL }; easiest is to return npcs.kit.rig(ped, Tg, S) or
   * npcs.kit.dance(ped, Tg, move, beat, o), which plant the feet and hands (see "pose kit"). prop ids: npcs.kit.PROPS.
   */
  registerPose(name, fn) { this._poses[name] = fn; }
  get kit() { return { rig, dance, hand, bodyHand, track, MOVES, PROPS, PRINTS, FACES, pose: (name, ped, t, Tg) => this._poses[name](ped, t, Tg, this) }; }
  setIdle(ped, name, dur = Infinity) { this._setIdle(ped, name, dur); if (ped.home) ped.home.idle = name; ped.ai.route = null; }
  // rounds of a guard, waiter, clerk: stops = [{ x, z, heading?, idle?, dur? }] (world), walked in a loop around the furniture
  setRoute(ped, stops, opts = {}) { ped.ai.route = { stops, i: 0, speed: opts.speed || 1.1, loop: opts.loop !== false }; if (ped.alive && !ped.bodyOn) { ped.state = 'route'; ped.ai.t = 0; } }
  // world position of a joint ('HANDL', 'HEAD'...) plus an offset in its own axes: ribbons, lights, held things
  jointPos(ped, joint, out = new THREE.Vector3(), x = 0, y = 0, z = 0) { const j = POSE_J[joint] / 3; return ped.slot < 0 ? out.copy(ped.position) : this.people.point(ped.slot, j, x, y, z, out); }
  // opts.y: feet height. Above 1.2 m the ped stands on whatever supports it there (roof, stage, interior floor) and only
  // collides with boxes at its own height. Rooms (y above 500): call it from onEnter or later. The ped remembers its place and
  // idle pose as its post. Staff archetypes, or opts.keep: true, hide in the room when there is trouble; the others run for the
  // nearest door and are gone. opts.cue, mirror, seatH, deskH go to the pose.
  spawnPed(x, z, opts = {}) {
    const kind = opts.kind || 'ped';
    const arch = opts.arch || (kind === 'gang' ? 'gang' : kind === 'cop' ? 'cop' : this._archFor(x, z));
    const look = opts.look || makeLook(arch);
    const ped = this._create(x, z, kind, look, opts);
    if (!ped) return null;
    ped.persistent = opts.persistent !== undefined ? !!opts.persistent : !opts.ambient;
    for (const k of ['seatH', 'deskH', 'cue', 'mirror']) if (opts[k] !== undefined) ped.ai[k] = opts[k];
    if (opts.name) ped.name = opts.name; if (opts.carry) look.carry = opts.carry;
    ped.keep = opts.keep ?? STAFF.has(look.arch);
    if (ped.indoor) ped.home = { x: ped.position.x, z: ped.position.z, heading: ped.heading, idle: opts.idle || 'queue' };
    if (opts.hostile) this._makeHostile(ped);
    else if (opts.state === 'idle' || opts.idle) this._setIdle(ped, opts.idle || 'stand', opts.idleTime ?? Infinity);
    else if (kind === 'gang') { ped.ai.home = { x: ped.position.x, z: ped.position.z }; this._setIdle(ped, 'hang', Infinity); }
    else this._resumeWalk(ped);
    return ped;
  }
  remove(ped) {
    const L = ped.seat ? this.riders : this.list, i = L.indexOf(ped);
    if (i < 0) return;
    L.splice(i, 1); ped.seat = null; ped.inVehicle = null;
    this._releaseSlot(ped);
    if (ped.group) { const m = ped.group.members; const k = m.indexOf(ped); if (k >= 0) m.splice(k, 1); }
    ped.removed = true;
  }
  // 2D distance; with a finite radius only people on the same level as pos count
  nearest(pos, maxDist = Infinity, filter) {
    let best = null, bd = maxDist * maxDist;
    for (const p of this.list) {
      if (maxDist !== Infinity && pos.y !== undefined && Math.abs(p.position.y - pos.y) > 4) continue;
      if (filter && !filter(p)) continue;
      const dx = p.position.x - pos.x, dz = p.position.z - pos.z, d = dx * dx + dz * dz;
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  }
  // public: turn a ped against the player (gangs draw guns / fight, cops attack) or calm them down
  makeHostile(ped) { if (ped && !ped.removed) this._makeHostile(ped); }
  calm(ped) { if (ped && !ped.removed) this._calm(ped); }
  setGangHostile(on = true) {
    this.gangHostile = !!on;
    for (const p of this.list) if (p.kind === 'gang' && p.alive) { if (on) this._makeHostile(p); else this._calm(p); }
    for (const g of this.groups) g.hostile = !!on;
  }

  damage(ped, amount, source, hitPoint, dir) {
    if (ped?.net) { this.G.net.hitPed(ped, amount, source, dir); return; } // another player: his own game decides
    if (!ped || !ped.alive || amount <= 0 || ped.removed || ped.seat) return;
    const G = this.G;
    const fromPlayer = this._isPlayer(source);
    const melee = fromPlayer && (G.combat?.current === 'fist' || source === 'player' && !dir?.lengthSq?.()) && G.player && Math.hypot(G.player.position.x - ped.position.x, G.player.position.z - ped.position.z) < 2.6;
    const explosive = !!(dir && dir.y > 0.45 && amount > 25 && !melee);
    ped.health -= amount;
    ped.lastHit = { source, fromPlayer, t: G.time.t };
    G.events.emit('npc:damaged', { ped, amount, source, fromPlayer });
    if (ped.health <= 0) { this._kill(ped, source, dir, amount, explosive); return; }
    ped.ai.flinch = 0.28;
    // knockback / knock-down
    if (dir && (explosive || amount >= 45)) {
      const k = explosive ? clamp(3 + amount * 0.06, 3, 11) : 2.2;
      this._launch(ped, dir.x * k, explosive ? 3 + amount * 0.03 : 1.6, dir.z * k, (chance(0.5) ? 1 : -1) * rr(4, 7), rr(-3, 3), rr(-2, 2));
    } else if (melee && amount >= 18 && chance(0.35)) {
      const hx = dir ? dir.x : Math.sin(G.player.heading), hz = dir ? dir.z : Math.cos(G.player.heading);
      this.faceTo(ped, ped.position.x - hx, ped.position.z - hz);
      this._launch(ped, hx * 2.6, 2.2, hz * 2.6, -rr(4.5, 6.5), rr(-1, 1), rr(-1, 1));
    }
    // behaviour reaction
    if (ped.kind === 'gang') { if (fromPlayer) this._makeGroupHostile(ped); return; }
    if (ped.kind === 'cop') { if (fromPlayer && !ped.controller) this._makeHostile(ped); G.events.emit('npc:copAssaulted', { ped, source }); return; }
    if (fromPlayer && ped.indoor) this._security(ped);
    if (ped.controller || ped.hostile) return;
    if (melee && fromPlayer) {
      if (ped.state !== 'fight' && ped.health > ped.maxHealth * 0.4 && chance(0.5) && !ped.look.jog && ped.look.arch !== 'elder') {
        this._startFight(ped);
      } else if (ped.state !== 'fight' || ped.health < ped.maxHealth * 0.4) this._flee(ped, G.player.position.x, G.player.position.z, rr(8, 14), true);
    } else if (!ped.bodyOn) {
      const sx = hitPoint?.x ?? G.player?.position.x ?? ped.position.x, sz = hitPoint?.z ?? G.player?.position.z ?? ped.position.z;
      const src = fromPlayer && G.player ? G.player.position : { x: sx - (dir?.x || 0) * 5, z: sz - (dir?.z || 0) * 5 };
      this._flee(ped, src.x, src.z, rr(10, 16), true);
    } else ped.ai.afterGetup = 'flee';
  }

  hitByVehicle(ped, v) {
    if (!ped || ped.removed || ped.net || !v || ped.seat || (!ped.indoor && this.G.world?.space)) return;
    const G = this.G;
    const vel = v.velocity;
    let vx = vel ? vel.x : Math.sin(v.heading || 0) * (v.speed || 0);
    let vz = vel ? vel.z : Math.cos(v.heading || 0) * (v.speed || 0);
    let sp = Math.hypot(vx, vz);
    if (!(sp > 0)) sp = Math.abs(v.speed || 0);
    if (!ped.alive) {
      if (ped.bodyOn && sp > 3) { const b = ped.body; b.vx += vx * 0.5; b.vz += vz * 0.5; b.vy = Math.max(b.vy, 1 + sp * 0.12); b.air = true; b.rest = 0; }
      return;
    }
    const h = v.heading || 0, s = Math.sin(h), c = Math.cos(h);
    const dx = ped.position.x - v.position.x, dz = ped.position.z - v.position.z;
    const lx = dx * c - dz * s;
    const side = lx >= 0 ? 1 : -1;
    const rx = c * side, rz = -s * side;
    if (sp < 2.2) { // nudge
      ped.position.x += rx * 0.35; ped.position.z += rz * 0.35; ped.ai.flinch = 0.3;
      if (ped.kind === 'ped' && !ped.hostile && !ped.controller && chance(0.5)) this._flee(ped, v.position.x, v.position.z, rr(3, 6), false);
      return;
    }
    const src = v.driver === 'player' || v === G.player?.vehicle ? 'player' : v;
    const dmg = sp * sp * 0.55 + 4;
    this.faceTo(ped, v.position.x, v.position.z);
    const up = 1.6 + sp * 0.33;
    this._launch(ped, vx * 0.9 + rx * sp * 0.22, up, vz * 0.9 + rz * sp * 0.22, -(4 + sp * 0.45), rr(-4, 4), rr(-3, 3) * side);
    G.audio?.play?.('punch', { position: ped.position, pitch: 0.55, volume: 1 });
    if (sp > 9) G.audio?.play?.('crash', { position: ped.position, volume: 0.25, pitch: 1.4 });
    this._scream(ped, 1);
    ped.health -= dmg;
    ped.lastHit = { source: src, fromPlayer: src === 'player', t: G.time.t };
    G.events.emit('npc:damaged', { ped, amount: dmg, source: src, fromPlayer: src === 'player' });
    if (ped.health <= 0) this._kill(ped, src, null, dmg, true);
    else {
      if (ped.kind === 'gang' && src === 'player') this._makeGroupHostile(ped);
      else if (ped.kind === 'ped' && !ped.controller) ped.ai.afterGetup = 'flee';
    }
    this._panicAround(ped.position.x, ped.position.z, 16, v.position.x, v.position.z, ped.position.y);
  }

  eject(x, z, fromVehicle, driverKind) {
    const G = this.G;
    const isCop = driverKind === 'police' || !!fromVehicle?.isPolice;
    let px = x, pz = z;
    let ax = 1, az = 0;
    const FV = fromVehicle?.position ? fromVehicle : null;
    if (FV) {
      // put the body clear of the bodywork: a full metre outside the door, on the side it came from
      const h = FV.heading || 0, s = Math.sin(h), c = Math.cos(h);
      const dx = x - FV.position.x, dz = z - FV.position.z;
      const lx = dx * c - dz * s, lz = clamp(dx * s + dz * c, -(FV.length || 4.4) * 0.3, (FV.length || 4.4) * 0.3);
      const side = lx >= 0 ? 1 : -1, off = (FV.width || 1.9) / 2 + 1.0;
      px = FV.position.x + c * side * off + s * lz; pz = FV.position.z - s * side * off + c * lz;
      ax = c * side; az = -s * side;
    }
    const c = G.world?.collideCircle?.(px, pz, 0.35); if (c) { px = c.x; pz = c.z; }
    const ped = this.spawnPed(px, pz, { kind: isCop ? 'cop' : 'ped', ambient: true, arch: isCop ? 'cop' : pick(['casual', 'business', 'casual', 'tourist', 'worker', 'party']) });
    if (!ped) return null;
    ped.persistent = false;
    if (!FV && fromVehicle?.position) { ax = px - fromVehicle.position.x; az = pz - fromVehicle.position.z; const l = Math.hypot(ax, az) || 1; ax /= l; az /= l; }
    // facing away from the car and stumbling forward onto the tarmac
    this.faceTo(ped, ped.position.x + ax, ped.position.z + az);
    const carjack = !!fromVehicle && !fromVehicle.bailed && fromVehicle.driver !== null || driverKind === undefined;
    if (carjack) {
      const out = rr(2.5, 3.5);
      this._launch(ped, ax * out, rr(1.2, 1.8), az * out, rr(3, 4), rr(-1, 1), rr(-0.6, 0.6));
      ped.body.getupDelay = rr(0.5, 1.1);
      ped.ai.ejectV = fromVehicle || null; ped.ai.ejectT = 2.5;
    } else ped.ai.flinch = 0.3; // bailing out on their own: they jump out and run
    this._scream(ped, 0.8);
    const P = G.player;
    if (isCop) {
      if ((G.police?.wanted || 0) > 0) ped.ai.afterGetup = 'hostile';
      else ped.ai.afterGetup = 'walk';
    } else if (P && !P.vehicle && chance(0.33) && ped.look.arch !== 'elder') ped.ai.afterGetup = 'fight';
    else if (P && chance(0.33) && ped.look.arch !== 'elder') ped.ai.afterGetup = 'fight';
    else ped.ai.afterGetup = 'flee';
    if (ped.ai.afterGetup === 'fight' && P?.vehicle) ped.ai.afterGetup = 'flee';
    ped.ai.carjack = carjack;
    if (!carjack) {
      const nxt = ped.ai.afterGetup; ped.ai.afterGetup = null;
      if (nxt === 'hostile') this._makeHostile(ped);
      else if (nxt === 'fight') this._startFight(ped);
      else if (nxt === 'walk') this._resumeWalk(ped);
      else this._flee(ped, FV ? FV.position.x : px - ax, FV ? FV.position.z : pz - az, rr(8, 14), true);
    }
    G.events.emit('npcs:ejected', { ped, vehicle: fromVehicle, kind: ped.kind });
    return ped;
  }

  /**
   * Background people (club rails, cinema rows, queues): any number of figures for one draw call for the bodies plus one per
   * kind of hair or prop, about 500 triangles each. They cannot be hit or talked to. list = [{ x, y, z, heading, arch | look, pose, seatH, deskH, cue }] in the
   * frame of `parent` (a room group works); pose = any registered pose. opts.rate: figures re-posed per frame (default all /4).
   * Returns { group, peds, update(dt), dispose() }: call dispose() in the room's onExit. Updates run by themselves.
   */
  makeCrowd(parent, list, opts = {}) {
    const N = this, P = new PeopleMesh(parent, Math.max(1, list.length), { lo: opts.lo !== false, lift: this._lift, clock: this._clock });
    const peds = list.map((o, slot) => {
      const look = wear(o.look || makeLook(o.arch || 'party'));
      const p = { slot, look, scale: look.scale, heading: o.heading || 0, x: o.x, y: o.y || 0, z: o.z, idle: o.pose || 'dance', pose: new Float32Array(NJ * 3), rnd: Array.from({ length: 6 }, rand), ai: { idle: o.pose || 'dance', t: rand() * 9, seatH: o.seatH, deskH: o.deskH, cue: o.cue, mirror: o.mirror }, prop: null, propL: null };
      P.setLook(slot, look);
      for (const k in partsOf(look)) { if (k === 'bag') continue; const key = PART_DEF[k]?.[0], c = colorOf(key ? (key === 'pants' && look.dress ? look.dressCol : look[key]) || '#ffffff' : '#ffffff'); if (k === 'body') P.show(slot, k, true, 0.3, 0.3, 0, 0); else P.show(slot, k, true, c.r, c.g, c.b); }
      return p;
    });
    const rate = opts.rate || Math.max(4, Math.ceil(peds.length / 4)); let at = 0;
    const one = (p) => {
      const Tg = N._T; Tg.fill(0); const f = N._poses[p.idle] || N._poses.queue, t = N.G.time.t + p.rnd[0] * 50, o = f(p, t, Tg, N) || {};
      p.pose.set(Tg);
      const h = p.heading, sh = Math.sin(h), ch = Math.cos(h), ox = (o.rootX || 0) * p.scale, oz = (o.rootZ || 0) * p.scale;
      _q.setFromEuler(_eu.set(0, h + (o.rootYaw || 0), 0, 'YXZ')); _pv.set(p.x + ox * ch + oz * sh, p.y + (HIP_H + (o.rootY || 0)) * p.scale, p.z - ox * sh + oz * ch);
      P.setBones(p.slot, solveJoints(_mg.compose(_pv, _q, _sc.setScalar(p.scale)), p.pose));
      for (const [k, part, left] of [['prop', 'propR', 0], ['propL', 'propL', 1]]) { const id = o[k] || null; if (id !== p[k]) { p[k] = id; P.show(p.slot, part, !!id, left, 1, 1, PROPS.indexOf(id)); P.show(p.slot, 'body', true, p.propL ? PROP_GRIP[p.propL] ?? 0.95 : 0.25, p.prop ? PROP_GRIP[p.prop] ?? 0.95 : 0.25, 0, 0); } }
    };
    for (const p of peds) one(p);
    const c = { group: P.group, peds, update(dt) { for (const p of peds) p.ai.t += dt; for (let i = 0; i < Math.min(rate, peds.length); i++) { one(peds[at]); at = (at + 1) % peds.length; } }, dispose() { const i = N.crowds.indexOf(c); if (i >= 0) { N.crowds.splice(i, 1); P.dispose(); } } };
    this.crowds.push(c);
    return c;
  }

  // ================================================================== people in vehicles
  /**
   * Puts a ped in a seat of any vehicle (the player's included); it follows its body and leaves `npcs.list` until unseatPed.
   * seat: index in meta.seats; in cars 0 = passenger, 1 = back seat; 'driver' = at the wheel (then v.driver becomes 'script' if it
   * had none). opts.pose: 'passenger' (default), 'drive', 'coverEyes' or any seated pose. False if there is no free seat.
   */
  seatPed(ped, v, seat = 0, opts = {}) {
    if (!ped || ped.removed || !ped.alive || !v || v.removed || v.exploded) return false;
    const M = v.meta || {}, driver = seat === 'driver' || seat === -1, id = driver ? 'driver' : seat;
    let at = driver ? v.seat || M.seat : M.seats ? M.seats[seat] : seat === 1 ? M.rearPass : M.pass;
    if (!at || this.riders.some((q) => q !== ped && q.seat.v === v && q.seat.id === id)) return false;
    if (Array.isArray(at)) at = { x: at[0], y: at[1], z: at[2] };
    if (ped.seat) this._unlinkSeat(ped); else { const i = this.list.indexOf(ped); if (i >= 0) this.list.splice(i, 1); this.riders.push(ped); }
    if (ped.lounge) { ped.lounge = false; this._flat(this.matMesh, ped.slot, null); }
    ped.seat = { v, at, id, script: driver && v.driver == null }; ped.inVehicle = v;
    if (ped.seat.script) v.driver = 'script';
    if (!driver && !M.seats && v.passenger !== undefined) v.passenger = false; // the painted passenger makes room
    ped.bodyOn = false; ped.weaponOut = false; ped.vx = ped.vz = ped.speed = 0; ped.rx = ped.rz = 0; ped.hostile = false; ped.ai.react = null; ped.ai.leader = null;
    this._setIdle(ped, opts.pose || (driver ? 'drive' : 'passenger'), Infinity); ped.ai.seatH = opts.seatH ?? (v.air ? 0.29 : 0.34); ped.extName = null;
    this._updateRider(ped, 0.05);
    return true;
  }
  _unlinkSeat(ped) { const S = ped.seat; if (S?.script && S.v.driver === 'script') S.v.driver = null; }
  /** Takes a ped out of its seat to (x, y, z), default beside the door. High in the air it falls. Returns the ped. */
  unseatPed(ped, x, y, z) {
    const S = ped?.seat; if (!S) return ped;
    const W = this.G.world, v = S.v, i = this.riders.indexOf(ped);
    if (x === undefined) { const h = v.heading || 0, sd = (S.at.x >= 0 ? 1 : -1) * ((v.width || 2) / 2 + 0.6); x = v.position.x + Math.cos(h) * sd + Math.sin(h) * S.at.z; z = v.position.z - Math.sin(h) * sd + Math.cos(h) * S.at.z; }
    y = y ?? v.position.y ?? 0;
    this._unlinkSeat(ped);
    if (i >= 0) this.riders.splice(i, 1);
    ped.seat = null; ped.inVehicle = null; ped.ai.seatH = undefined; this.list.push(ped);
    const c = W?.collideAt?.(x, z, 0.36, y); if (c) { x = c.x; z = c.z; }
    ped.groundY = this._groundY(x, z, y); ped.position.set(x, ped.groundY, z); ped.heading = v.heading || 0; ped.ai.wantH = ped.heading; ped.rootX = ped.rootZ = ped.rootYaw = ped.rootY = 0;
    this._setIdle(ped, 'stand', Infinity); this._place(ped); this._show(ped, !this._isHidden(ped));
    if (y - ped.groundY > 2.5) { ped.py = y + HIP_H; this._launch(ped, v.velocity?.x || 0, 0, v.velocity?.z || 0, rr(-2, 2), 0, 0); }
    return ped;
  }
  _updateRiders(dt) {
    for (let i = this.riders.length - 1; i >= 0; i--) {
      const p = this.riders[i], v = p.seat.v;
      if (v.removed) { if (p.persistent) this.unseatPed(p); else this.remove(p); continue; }
      if (v.exploded) { this.unseatPed(p); this.damage(p, 999, v, null, _v1.set(rr(-0.4, 0.4), 0.9, rr(-0.4, 0.4)).clone()); continue; }
      try { this._updateRider(p, dt); } catch (e) { this._err('rider', e); }
    }
  }
  _updateRider(p, dt) {
    const { v, at } = p.seat, o = v.object, cam = this.G.camera.position;
    p.ai.t += dt;
    o.updateMatrixWorld();
    const M = v.bodyMatrix && v === this.G.player?.vehicle && !v.air ? v.bodyMatrix : o.matrixWorld;
    _v1.set(at.x, at.y, at.z).applyMatrix4(M); p.position.copy(_v1); p.heading = v.heading || 0; p.velocity.copy(v.velocity || _v2.set(0, 0, 0));
    p.px = _v1.x; p.py = _v1.y; p.pz = _v1.z; p.groundY = _v1.y;
    const near = Math.hypot(_v1.x - cam.x, _v1.y - cam.y, _v1.z - cam.z) < 220;
    this._show(p, near && o.visible !== false && !this.G.world?.space);
    if (!p.shown) { p.seat.posed = false; return; }
    this._pose(p, p.seat.posed ? dt : 2); p.seat.posed = true; p.position.y = p.groundY = _v1.y; // the first pose is taken at once
    _mg.copy(M).multiply(_ml.makeTranslation(at.x, at.y + 0.115 * p.scale, at.z)).multiply(_mb.makeScale(p.scale, p.scale, p.scale));
    this.people.setBones(p.slot, solveJoints(_mg, p.pose));
  }

  // ---- helpers for other modules (police, missions) driving a ped through ped.controller
  moveTo(ped, x, z, speed = 1.4) { ped.ai.move = { x, z, speed }; }
  stop(ped) { ped.ai.move = null; }
  faceTo(ped, x, z) { const dx = x - ped.position.x, dz = z - ped.position.z; if (dx * dx + dz * dz > 1e-6) { ped.heading = Math.atan2(dx, dz); ped.ai.wantH = ped.heading; } }
  aimAt(ped, target) { ped.ai.aim = target || null; ped.weaponOut = !!target && !!ped.weapon; }
  fire(ped, target, damage = 8, opts = {}) { return this._fireAt(ped, target, damage, opts); }
  handPosition(ped, out = new THREE.Vector3()) {
    const h = ped.heading, s = Math.sin(h), c = Math.cos(h), sc = ped.scale;
    return out.set(ped.position.x + s * 0.5 * sc - c * 0.18 * sc, ped.groundY + 1.36 * sc, ped.position.z + c * 0.5 * sc + s * 0.18 * sc);
  }

  // ================================================================== creation / slots
  _archFor(x, z) {
    const G = this.G, W = G.world;
    const night = this._isNightHour();
    let d = '';
    try { d = W?.districtName?.(x, z) || ''; } catch (e) { d = ''; }
    if (z > 729 && x < 392) return pick(['tourist', 'tourist', 'tourist', 'business', 'business', 'casual', 'casual', 'elder', 'pilot', 'worker']); // travellers and crews
    if (x > 350 && z > -380) return night && chance(0.35) ? 'party' : pick(['beach', 'beach', 'beach', 'tourist', 'tourist', 'jogger', 'casual', 'beach']);
    if (night && chance(0.3)) return 'party';
    switch (d) {
      case 'Centro Financiero': return pick(['business', 'business', 'business', 'casual', 'casual', 'casual', 'tourist', 'jogger', 'elder']);
      case 'Barrio Art Déco': return pick(['casual', 'casual', 'tourist', 'tourist', 'party', 'beach', 'jogger', 'elder', 'casual']);
      case 'Zona Industrial': case 'Puerto de Carga': return pick(['worker', 'worker', 'worker', 'casual', 'casual']);
      case 'Las Salinas': return pick(night ? ['party', 'party', 'party', 'casual', 'tourist'] : ['casual', 'casual', 'casual', 'worker', 'tourist', 'elder', 'jogger', 'business']);
      case 'Colinas de Altamira': return pick(['elder', 'elder', 'jogger', 'jogger', 'casual', 'casual', 'business']);
      case 'Parque de la Laguna': return pick(['jogger', 'jogger', 'casual', 'elder', 'tourist']);
      default: return pick(['casual', 'casual', 'casual', 'casual', 'tourist', 'elder', 'jogger', 'business', 'business']);
    }
  }
  _isNightHour() { const h = this.G.time.hour; return h >= 20.5 || h < 5.5; }
  _color(hex) {
    let c = this._colorCache.get(hex);
    if (!c) { c = new THREE.Color(hex); this._colorCache.set(hex, c); }
    return c;
  }
  _create(x, z, kind, look, opts = {}) {
    if (!this._free.length) {
      // recycle the farthest ambient ped
      const P = this._anchor(); let far = null, fd = 0;
      for (const p of this.list) { if (p.persistent) continue; const d = Math.hypot(p.position.x - P.x, p.position.z - P.z); if (d > fd) { fd = d; far = p; } }
      if (!far) return null;
      this.remove(far);
    }
    const slot = this._free.pop();
    this._slotUsed[slot] = 1;
    if (slot + 1 > this._hi) this._hi = slot + 1;
    const obj = new THREE.Object3D();
    obj.name = 'npc';
    const ped = {
      id: this._nextId++, slot, kind, look, object: obj, position: obj.position, heading: opts.heading ?? rr(-Math.PI, Math.PI),
      velocity: new THREE.Vector3(), vx: 0, vz: 0, speed: 0,
      health: opts.health ?? (kind === 'cop' ? 120 : kind === 'gang' ? 110 : 70), maxHealth: 0, alive: true, state: 'idle',
      radius: 0.35, height: 1.8 * look.scale, scale: look.scale,
      hostile: false, weapon: opts.weapon !== undefined ? opts.weapon : (kind === 'cop' ? 'pistol' : null), weaponOut: false,
      persistent: true, controller: null, group: null,
      pose: new Float32Array(NJ * 3), phase: rand() * TAU, rootY: 0,
      px: x, py: 0, pz: z, rx: 0, ry: 0, rz: 0, groundY: 0,
      rootX: 0, rootZ: 0, rootYaw: 0, seat: null, indoor: null, shown: false, gripL: 0.28, gripR: 0.28, propOn: null, propLOn: null, gunOn: false, bagOn: false,
      rnd: [rand(), rand(), rand(), rand(), rand(), rand()],
      bodyOn: false, body: null, lod: 0, hitWall: false, wnx: 0, wnz: 0,
      ai: { t: 0, dur: 0, idle: 'stand', strip: null, dir: 1, lat: rr(-0.75, 0.75), tx: x, tz: z, wantH: 0,
        react: null, flinch: 0, punch: -1, punchT: 0, punchSide: 1, fireCd: rr(0.5, 1.2), burst: 0, burstT: 0, recoil: 0,
        dodgeCd: 0, losT: 0, los: true, strafe: chance(0.5) ? 1 : -1, strafeT: 0, lookYaw: 0, nextIdle: rr(15, 45),
        move: null, aim: null, afterGetup: null, deadT: 0, pool: 0, dropT: -1, home: null, leader: null },
    };
    ped.maxHealth = ped.health;
    ped.ai.wantH = ped.heading;
    obj.userData.ped = ped;
    obj.rotation.y = ped.heading;
    const W = this.G.world;
    const y0 = opts.y || 0;
    const c = SEATED.has(opts.idle) || (y0 > 500 && !W?.space) ? null : W?.collideAt?.(x, z, y0 > 500 ? 0.3 : 0.36, y0); // chairs are solid: whoever sits stays where he is put
    ped.position.set(c ? c.x : x, y0, c ? c.z : z);
    if (y0 > 500) ped.indoor = W?.space?.id || 'next'; // 'next': made while the room is being built
    ped.groundY = this._groundY(ped.position.x, ped.position.z, y0);
    ped.position.y = ped.groundY;
    wear(look);
    ped.worn = partsOf(look);
    this.people.setLook(slot, look);
    if (!this._isHidden(ped)) this._show(ped, true);
    this.poolMesh.setColorAt(slot, this._color('#4a0b0e'));
    this.poolMesh.instanceColor.needsUpdate = true;
    this.list.push(ped);
    this.stats.spawned++;
    this._place(ped);
    return ped;
  }
  // puts all the parts of a ped in the instance lists or takes them out (street people while Daniel is indoors)
  _show(ped, on) {
    if (ped.slot < 0 || ped.shown === on) return;
    ped.shown = on; ped.dirty = true;
    if (!on) { this.people.clear(ped.slot); ped.propOn = ped.propLOn = null; ped.gunOn = ped.bagOn = false; this._flat(this.matMesh, ped.slot, null); this._flat(this.poolMesh, ped.slot, null); return; }
    ped.tier = 1; this._grip(ped);
    for (const k in ped.worn) { if (k === 'bag' || k === 'body') continue; this._part(ped, k, true); }
    ped.bagOn = false;
  }
  // body detail: 2 the few people nearest to the camera, 1 a third of the triangles, 0 (beyond 45 m) the same without shadow
  _lod(dt) {
    this._lodT = (this._lodT || 0) - dt; if (this._lodT > 0) return; this._lodT = 0.2;
    const c = this.G.camera.position, low = this.G.settings?.quality === 'low', L = this._near || (this._near = []), R = low ? 7 : 20, max = low ? 4 : this.G.world?.space ? 8 : 10; L.length = 0;
    for (const A of [this.list, this.riders]) for (const p of A) { if (!p.shown) continue; p.camD = Math.hypot(p.px - c.x, p.py - c.y, p.pz - c.z) * (p.tier === 2 ? 0.88 : 1); if (p.camD < R) L.push(p); else this._tier(p, p.camD < 45 ? 1 : 0); }
    L.sort((a, b) => a.camD - b.camD);
    L.forEach((p, i) => this._tier(p, i < max ? 2 : 1));
  }
  // who is in this picture: called when it is about to be drawn, with the lens it will be drawn from
  cull(cam, main) {
    const W = this.G.world, all = !main || !!W.space || !this.ready, e = cam.matrixWorld.elements, cx = e[12], cz = e[14], P = this.people;
    for (let k = 0; k < 2; k++) { const L = k ? this.riders : this.list; for (let i = 0; i < L.length; i++) {
      const p = L[i]; if (!p.shown || p.slot < 0) continue; let s = 2;
      if (!all) { const dx = p.px - cx, dz = p.pz - cz, d = dx * dx + dz * dz; if (!W._inView(p.px, p.py, p.pz, 1.7) || d > 100 && W.hidden(p.px, p.pz, 0.8, p.py + 1.15)) s = d < 2300 ? 1 : 0; }
      if (P.seen[p.slot] !== s) P.see(p.slot, s);
    } }
  }
  _tier(p, t) { if (p.tier === t) return; this.people.show(p.slot, BODY[p.tier], false); p.tier = t; this._grip(p); }
  _grip(p) { if (p.shown && p.slot >= 0) this.people.show(p.slot, BODY[p.tier], true, p.gripL, p.gripR, p.mouth || 0, p.gaze || 0); }
  _part(ped, k, on) {
    const key = PART_DEF[k]?.[0], c = on && key ? colorOf(key === 'pants' ? (ped.look.dress ? ped.look.dressCol : ped.look.pants) : ped.look[key] || '#ffffff') : WHITE;
    this.people.show(ped.slot, k, on, c.r, c.g, c.b);
  }
  // hand-held object: id from PROPS or null, right (default) or left hand
  _prop(ped, id, left = false) {
    const f = left ? 'propLOn' : 'propOn'; id = id || null;
    if (ped[f] === id || ped.slot < 0 || !ped.shown) return;
    ped[f] = id;
    const i = id ? PROPS.indexOf(id) : -1;
    this.people.show(ped.slot, left ? 'propL' : 'propR', i >= 0, left ? 1 : 0, 1, 1, i);
  }
  _flat(mesh, slot, m) {
    const U = mesh.userData.used; if (!m && !U.has(slot)) return;
    mesh.setMatrixAt(slot, m || ZERO); if (m) U.add(slot); else U.delete(slot);
    mesh.instanceMatrix.needsUpdate = true; mesh.visible = U.size > 0;
  }
  _releaseSlot(ped) {
    const slot = ped.slot;
    if (slot < 0 || !this._slotUsed[slot]) return;
    this.people.clear(slot);
    this._flat(this.matMesh, slot, null); this._flat(this.poolMesh, slot, null);
    this._slotUsed[slot] = 0;
    this._free.push(slot);
    this._free.sort((a, b) => b - a); // keep low slots first (compact instance count)
    while (this._hi > 0 && !this._slotUsed[this._hi - 1]) this._hi--;
    ped.slot = -1;
  }
  // y = current feet height: above the street the support API decides (roofs, stages, interior floors)
  _groundY(x, z, y = 0) {
    const W = this.G.world;
    if (!W || (y > 500 && !W.space)) return W ? y : 0;
    const t = W.space && y > 500 ? 0 : W.terrainHeight?.(x, z) || 0, seen = t > 0.2 ? W.groundHeightAt?.(x, z) ?? t : 0; // hills, with the kerbs and paths of the villages
    if (y > 1.2 || t > 0.2) { const f = W.floorAt(x, z, y); return t > 0.2 && f < t + 0.05 ? Math.max(f, seen) : f; }
    let v = 0;
    try { v = W.surfaceAt ? W.surfaceAt(x, z) : W._rast ? W._rast(x, z) : (W.isSidewalk?.(x, z) ? 2 : 0); } catch (e) { v = 0; }
    if (v === 2) return CURB_H;
    if (v === 7) return 0.06;
    if (v === 4 || W.isWater?.(x, z)) return W.groundHeight?.(x, z) ?? -0.6;
    return t;
  }
  _anchor() {
    const P = this.G.player;
    if (P?.vehicle?.position) return P.vehicle.position;
    if (P?.position) return P.position;
    return this.G.camera.position;
  }
  _isPlayer(src) {
    const G = this.G;
    if (!src) return false;
    if (src === 'player' || src === G.player) return true;
    if (typeof src === 'object') {
      if (src.driver === 'player' || (G.player?.vehicle && src === G.player.vehicle)) return true;
      if (src.shooter === 'player' || src.source === 'player' || src.player === true) return true;
    }
    return false;
  }

  // ================================================================== population
  _population() {
    const G = this.G, W = G.world;
    if (!W || !W.randomSidewalkPoint) return;
    const PV = G.player?.vehicle;
    // indoors, high up or flying fast nobody sees the street refill: keep the crowd as it is and spend no slots
    const hold = !!W.space || (PV?.air && (PV.y > 45 || Math.abs(PV.speed) > 45));
    const A = this._anchor();
    const cam = G.camera;
    cam.getWorldDirection(_v1);
    const low = G.settings?.quality === 'low';
    const night = this._isNightHour();
    let target = Math.min(78, Math.round((low ? 34 : 54) * (G.q?.crowd ?? 1)));
    if (night) target = Math.round(target * 0.62);
    let dname = '';
    try { dname = W.districtName?.(A.x, A.z) || ''; } catch (e) { dname = ''; }
    if (dname === 'Zona Industrial') target = Math.round(target * 0.6);
    if (dname === 'Centro Financiero') target = Math.round(target * 1.15);
    // despawn
    let ambient = 0, close = 0;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const p = this.list[i];
      const d = Math.hypot(p.position.x - A.x, p.position.z - A.z);
      if (!p.persistent && d > 165) { this.remove(p); continue; }
      if (!p.persistent && p.kind !== 'gang' && !p.lounge && p.alive) { ambient++; if (d < 55) close++; }
    }
    const wantClose = Math.round(target * 0.3);
    // groups cleanup
    for (let i = this.groups.length - 1; i >= 0; i--) if (!this.groups[i].members.length) this.groups.splice(i, 1);
    const initial = !this._initialFill;
    const tries = initial ? 200 : 8;
    let spawned = 0;
    for (let k = 0; k < tries && !hold && ambient < target && this._free.length > 6; k++) {
      const needClose = close < wantClose;
      const pt = W.randomSidewalkPoint({ x: A.x, z: A.z }, initial ? (k % 2 ? 60 : 110) : needClose ? 60 : 130);
      if (!pt) continue;
      const dx = pt.x - A.x, dz = pt.z - A.z, d = Math.hypot(dx, dz);
      if (d > 145) continue;
      // the lane of the camp site is one of few strips near it: four strangers are a crowd there
      if (pt.x > 850 && Math.abs(pt.z - 485.5) < 6 && this.list.reduce((k, p) => k + (p.position.x > 850 && Math.abs(p.position.z - 485.5) < 6 ? 1 : 0), 0) > 3) continue;
      if (initial) { if (d < 8) continue; }
      else {
        const inView = (dx * _v1.x + dz * _v1.z) / (d || 1) > 0.35;
        if (inView ? d < 80 : d < (needClose ? 22 : 40)) continue;
      }
      if (d < 55) close++;
      const n = this._spawnAmbient(pt);
      ambient += n; spawned += n;
      if (!initial && spawned >= 2) break;
    }
    if (initial) this._initialFill = true;
    if (!hold) { this._spawnGangs(A, initial); this._spawnBeach(A, initial); }
  }
  _spawnAmbient(pt) {
    const arch = this._archFor(pt.x, pt.z);
    const ped = this.spawnPed(pt.x, pt.z, { arch, ambient: true, heading: pt.heading });
    if (!ped) return 0;
    ped.persistent = false;
    let n = 1;
    const r = rand();
    if (r < 0.16 && arch !== 'jogger') {
      // couple walking together
      const L2 = makeLook(arch === 'business' ? 'business' : arch === 'elder' ? 'elder' : pick([arch, 'casual']));
      if (ped.look.female === L2.female && chance(0.6)) { L2.female = !L2.female; }
      const s = ped.ai.strip;
      const off = 0.75;
      const px = ped.position.x + (s ? s.px : 0) * off, pz = ped.position.z + (s ? s.pz : 0) * off;
      const p2 = this.spawnPed(px, pz, { look: L2, ambient: true, heading: ped.heading });
      if (p2) { p2.persistent = false; p2.ai.leader = ped; p2.state = 'follow'; p2.look.walk = ped.look.walk; n++; }
    } else if (r < 0.3 && arch !== 'jogger') {
      // two people chatting
      const h = pt.heading + Math.PI / 2;
      const ox = Math.sin(h) * 0.55, oz = Math.cos(h) * 0.55;
      ped.position.x += ox; ped.position.z += oz;
      const p2 = this.spawnPed(pt.x - ox, pt.z - oz, { arch: chance(0.6) ? arch : 'casual', ambient: true });
      const dur = rr(12, 40);
      this.faceTo(ped, pt.x - ox, pt.z - oz); this._setIdle(ped, 'chat', dur);
      if (p2) { p2.persistent = false; this.faceTo(p2, ped.position.x, ped.position.z); this._setIdle(p2, 'chat', dur + rr(-4, 4)); n++; }
    } else if (r < 0.42 && arch !== 'jogger') {
      this._setIdle(ped, pick(['phone', 'look', 'phone', 'stand']), rr(5, 18));
    } else if (r < 0.52 && arch !== 'jogger') {
      this._trySit(ped);
    }
    return n;
  }
  // optional: world.benches = [{x, z, heading, y?}] (heading = direction a seated person faces)
  _trySit(ped) {
    const B = this.G.world?.benches;
    if (!Array.isArray(B) || !B.length) return false;
    let best = null, bd = 60;
    for (const b of B) {
      if (!b || b._npc && !b._npc.removed && b._npc.alive && b._npc.state === 'idle' && b._npc.ai.idle === 'sit') continue;
      const d = Math.hypot(b.x - ped.position.x, b.z - ped.position.z);
      if (d < bd) { bd = d; best = b; }
    }
    if (!best) return false;
    best._npc = ped;
    ped.position.x = best.x; ped.position.z = best.z; ped.heading = best.heading || 0;
    ped.ai.seatY = best.y ?? null;
    this._setIdle(ped, 'sit', rr(20, 70)); ped.ai.seatH = 0.44;
    return true;
  }
  _spawnGangs(A, initial) {
    const G = this.G, W = G.world;
    const port = W.places?.port;
    const nearPort = A.z < -300 || (port && Math.hypot(A.x - port.x, A.z - port.z) < 260);
    if (!nearPort) return;
    const maxGroups = 3;
    let near = 0;
    for (const g of this.groups) if (Math.hypot(g.x - A.x, g.z - A.z) < 170) near++;
    if (near >= maxGroups || this._free.length < 12) return;
    if (!initial && chance(0.7)) return;
    for (let k = 0; k < 6; k++) {
      const pt = W.randomSidewalkPoint({ x: A.x, z: A.z }, 140);
      if (!pt) continue;
      if (pt.z > -330) continue;
      const d = Math.hypot(pt.x - A.x, pt.z - A.z);
      if (d < (initial ? 25 : 55) || d > 140) continue;
      if (this.groups.some((g) => Math.hypot(g.x - pt.x, g.z - pt.z) < 50)) continue;
      this._spawnGangGroup(pt.x, pt.z, 3 + ((rand() * 3) | 0));
      break;
    }
  }
  _spawnGangGroup(x, z, n) {
    const grp = { x, z, members: [], hostile: this.gangHostile };
    for (let i = 0; i < n; i++) {
      const a = i / n * TAU + rr(-0.3, 0.3), r = rr(1.2, 1.7);
      const ped = this.spawnPed(x + Math.cos(a) * r, z + Math.sin(a) * r, { kind: 'gang', ambient: true, weapon: chance(0.65) ? 'pistol' : null });
      if (!ped) continue;
      ped.persistent = false; ped.group = grp;
      ped.ai.home = { x: ped.position.x, z: ped.position.z };
      this.faceTo(ped, x, z);
      this._setIdle(ped, 'hang', Infinity);
      grp.members.push(ped);
      if (grp.hostile) this._makeHostile(ped);
    }
    this.groups.push(grp);
    return grp;
  }
  _spawnBeach(A, initial) {
    const W = this.G.world;
    if (A.x < 260 || A.z < -380) return;
    let n = 0;
    for (const p of this.list) if (p.lounge) n++;
    if (n >= 10 || this._free.length < 10) return;
    for (let k = 0; k < (initial ? 30 : 2); k++) {
      const x = rr(410, 462), z = A.z + rr(-130, 130);
      const d = Math.hypot(x - A.x, z - A.z);
      if (d > 140 || d < (initial ? 12 : 50)) continue;
      const v = W.surfaceAt ? W.surfaceAt(x, z) : W._rast ? W._rast(x, z) : (W.isBeach?.(x, z) ? 3 : 0);
      if (v !== 3 || W.isWater?.(x, z)) continue;
      const c = W.collideCircle?.(x, z, 1.2); if (c && c.hit) continue;
      if (this.list.some((p) => p.lounge && Math.hypot(p.position.x - x, p.position.z - z) < 3)) continue;
      const lying = chance(0.72);
      const ped = this.spawnPed(x, z, { arch: 'swimmer', ambient: true, heading: rr(-Math.PI, Math.PI) });
      if (!ped) break;
      ped.persistent = false; ped.lounge = true;
      if (lying) { this._setIdle(ped, 'lounge', Infinity); ped.heading = rr(0.9, 2.2) * (chance(0.5) ? 1 : -1); this.matMesh.setColorAt(ped.slot, this._color(pick(TOWELS))); this.matMesh.instanceColor.needsUpdate = true; }
      else this._setIdle(ped, pick(['look', 'chat', 'stand', 'phone']), Infinity);
      if (++n >= 10) break;
    }
  }

  // ================================================================== state changes
  _place(ped) { ped.px = ped.position.x; ped.pz = ped.position.z; ped.py = ped.groundY + HIP_H * ped.scale; ped.ry = ped.heading; }
  _setIdle(ped, idle, dur) {
    ped.state = 'idle'; ped.ai.idle = idle; ped.ai.t = 0; ped.ai.dur = dur; ped.ai.move = null; ped.ai.face = null;
  }
  _resumeWalk(ped) {
    if (ped.indoor) { ped.state = ped.ai.route ? 'route' : 'post'; ped.ai.t = 0; return; }
    const ns = this._nearestStrip(ped.position.x, ped.position.z, 60);
    if (!ns) { this._setIdle(ped, 'stand', rr(4, 10)); return; }
    const s = ns.s;
    ped.ai.strip = s;
    ped.ai.dir = Math.cos(ped.heading - Math.atan2(s.ux, s.uz)) >= 0 ? 1 : -1;
    if (ns.d > 1.6) {
      ped.state = 'return';
      ped.ai.tx = s.ax + s.ux * ns.t + s.px * ped.ai.lat; ped.ai.tz = s.az + s.uz * ns.t + s.pz * ped.ai.lat;
    } else ped.state = 'walk';
    ped.ai.t = 0;
  }
  _flee(ped, tx, tz, dur, scream) {
    if (!ped.alive || ped.controller) return;
    if (ped.kind === 'gang' && ped.hostile) return;
    if (ped.indoor && !ped.bodyOn && ped.state !== 'getup' && ped.state !== 'dying') { this._fleeRoom(ped, tx, tz, scream); return; }
    if (ped.lounge && ped.state === 'idle' && ped.ai.idle === 'lounge') { ped.lounge = false; this._flat(this.matMesh, ped.slot, null); this._getupFromLounge(ped); ped.ai.afterGetup = 'flee'; ped.ai.tx = tx; ped.ai.tz = tz; return; }
    if (ped.bodyOn || ped.state === 'getup' || ped.state === 'dying') { ped.ai.afterGetup = 'flee'; ped.ai.tx = tx; ped.ai.tz = tz; return; }
    const was = ped.state === 'flee';
    ped.state = 'flee'; ped.ai.t = 0; ped.ai.dur = Math.max(dur, was ? ped.ai.dur - ped.ai.t : 0);
    ped.ai.tx = tx; ped.ai.tz = tz;
    if (!was) { ped.ai.bias = rr(-0.6, 0.6); ped.ai.panic = chance(0.3); ped.ai.fleeSpeed = ped.look.arch === 'elder' ? rr(2.6, 3.4) : rr(5.0, 6.4); }
    if (scream && !was) this._scream(ped, 1);
    if (ped.ai.leader === null) for (const o of this.list) if (o.ai.leader === ped && o.alive) this._flee(o, tx, tz, dur, false);
  }
  // ---- rooms
  _isHidden(p) { const sp = this.G.world?.space; return sp ? !p.indoor || (p.indoor !== sp.id && p.indoor !== 'next') : !!p.indoor; }
  // called every frame: who belongs to the room Daniel is in, who is left over from the last one
  _roomSync() {
    const sp = this.G.world?.space || null;
    if (sp && this._roomNew !== sp) { for (const p of this.list) if (p.indoor === 'next') p.indoor = sp.id; }
    if (this._roomNew === sp && !this._roomDirty) return;
    this._roomNew = sp; this._roomDirty = false; this._navC = null;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const p = this.list[i];
      if (p.indoor && p.indoor !== sp?.id && !p._police) this.remove(p); else this._show(p, !this._isHidden(p));
    }
  }
  // walking grid of the current room, from its collision boxes: H floor height (steps, stages), B blocked
  _nav() {
    const G = this.G, W = G.world, sp = W?.space; if (!sp?.bounds) return null;
    const old = this._navC; if (old && old.sp === sp && G.time.t - old.t < 5) return old;
    const [x0, x1, z0, z1] = sp.bounds, A = (x1 - x0) * (z1 - z0), c = A > 3000 ? 0.8 : A > 900 ? 0.5 : 0.35, w = Math.max(1, Math.ceil((x1 - x0) / c)), h = Math.max(1, Math.ceil((z1 - z0) / c));
    const H = new Float32Array(w * h), B = new Uint8Array(w * h), N = { sp, t: G.time.t, x0, z0, c, w, h, H, B, fields: new Map() }, L = [];
    for (const k of W.colliders) if (k && !k.off && k.h > sp.y + 0.03 && (k.y0 || 0) < sp.y + 3 && k.maxX > x0 && k.minX < x1 && k.maxZ > z0 && k.minZ < z1) L.push(k);
    const cells = (k, m, fn) => { const a = clamp(Math.ceil((k.minX - m - x0) / c - 0.5), 0, w), b = clamp(Math.floor((k.maxX + m - x0) / c - 0.5), -1, w - 1), d = clamp(Math.ceil((k.minZ - m - z0) / c - 0.5), 0, h), e = clamp(Math.floor((k.maxZ + m - z0) / c - 0.5), -1, h - 1); for (let j = d; j <= e; j++) for (let i = a; i <= b; i++) fn(j * w + i); };
    for (const k of L) if (k.walk !== false && k.h - sp.y < 1.4 && (k.y0 || 0) - sp.y < 1) cells(k, 0, (i) => { H[i] = Math.max(H[i], k.h - sp.y); });
    for (const k of L) { const top = k.h - sp.y, bot = (k.y0 || 0) - sp.y; cells(k, 0.3, (i) => { if (top - H[i] > 0.45 && bot < H[i] + 1.75) B[i] = 1; }); }
    return (this._navC = N);
  }
  _cellOf(N, x, z) {
    const cx = clamp(Math.floor((x - N.x0) / N.c), 0, N.w - 1), cz = clamp(Math.floor((z - N.z0) / N.c), 0, N.h - 1), i0 = cz * N.w + cx; if (!N.B[i0]) return i0;
    let best = i0, bd = 1e9; for (let j = -4; j <= 4; j++) for (let i = -4; i <= 4; i++) { const a = cx + i, b = cz + j; if (a < 0 || b < 0 || a >= N.w || b >= N.h || N.B[b * N.w + a]) continue; const d = i * i + j * j; if (d < bd) { bd = d; best = b * N.w + a; } }
    return best;
  }
  // distance field to a target cell (Dial's algorithm, steps cost 5 / 7), kept for a while: many people share an exit
  _field(N, goal) {
    let f = N.fields.get(goal); if (f) return f;
    if (N.fields.size > 14) N.fields.clear();
    const { w, h, H, B } = N, D = new Int32Array(w * h).fill(1 << 29), Q = Array.from({ length: 8 }, () => []); D[goal] = 0; Q[0].push(goal); let left = 1;
    for (let d = 0; left > 0; d++) {
      const q = Q[d & 7]; for (let n = 0; n < q.length; n++) {
        const i = q[n]; left--; if (D[i] !== d) continue; const x = i % w, z = (i / w) | 0;
        for (let k = 0; k < 8; k++) {
          const dx = k < 4 ? [1, -1, 0, 0][k] : [1, 1, -1, -1][k - 4], dz = k < 4 ? [0, 0, 1, -1][k] : [1, -1, 1, -1][k - 4], a = x + dx, b = z + dz; if (a < 0 || b < 0 || a >= w || b >= h) continue;
          const j = b * w + a; if (B[j] || Math.abs(H[j] - H[i]) > 0.47 || (k > 3 && (B[z * w + a] || B[b * w + x]))) continue;
          const nd = d + (k < 4 ? 5 : 7); if (nd < D[j]) { D[j] = nd; Q[nd & 7].push(j); left++; }
        }
      }
      q.length = 0;
    }
    N.fields.set(goal, D); return D;
  }
  /** Next point to walk to in the current room on the way to (x, z): { x, z, d: metres left, ok: false if there is no way }. */
  roomStep(px, pz, x, z, out = {}) {
    out.x = x; out.z = z; out.ok = true; out.d = Math.hypot(x - px, z - pz);
    const N = this._nav(); if (!N || out.d < 0.7) return out;
    const { w, H, B, c } = N, goal = this._cellOf(N, x, z), D = this._field(N, goal), from = this._cellOf(N, px, pz);
    if (D[from] >= 1 << 29) { out.ok = false; return out; }
    out.d = Math.max(out.d, D[from] / 5 * c);
    const clear = (a, b) => { // straight and level enough
      const ax = a % w, az = (a / w) | 0, bx = b % w, bz = (b / w) | 0, n = Math.max(Math.abs(bx - ax), Math.abs(bz - az)) * 2; let prev = a;
      for (let k = 1; k <= n; k++) { const i = Math.round(az + (bz - az) * k / n) * w + Math.round(ax + (bx - ax) * k / n); if (B[i] || Math.abs(H[i] - H[prev]) > 0.47) return false; prev = i; }
      return true;
    };
    let at = from, far = from;
    for (let s = 0; s < 26 && at !== goal; s++) {
      const ax = at % w, az = (at / w) | 0; let nb = -1, nd = D[at];
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const a = ax + i, b = az + j; if (a < 0 || b < 0 || a >= w || b >= N.h) continue; const k = b * w + a; if (D[k] < nd && Math.abs(H[k] - H[at]) <= 0.47 && !(i && j && (B[az * w + a] || B[b * w + ax]))) { nd = D[k]; nb = k; } }
      if (nb < 0) break; at = nb; if (clear(from, at)) far = at; else if (s > 6) break;
    }
    if (far === goal) return out;
    if (far === from) far = at;
    out.x = N.x0 + (far % w + 0.5) * c; out.z = N.z0 + (((far / w) | 0) + 0.5) * c;
    return out;
  }
  // walk to a point of the room around the furniture (street people: straight)
  _go(p, x, z, speed, dt, turn = 8) {
    if (!p.indoor) return this._steer(p, x, z, speed, dt, turn);
    const q = this.roomStep(p.position.x, p.position.z, x, z, p.nav || (p.nav = {}));
    this._steer(p, q.x, q.z, q.x === x && q.z === z ? speed : Math.max(speed, 0.6), dt, turn);
    return q.ok ? Math.hypot(x - p.position.x, z - p.position.z) : (p.ai.t > 2 ? 0 : 99);
  }
  // inner side of every door of the room
  _exits() {
    const G = this.G, I = G.interiors, r = I?.room, sp = G.world.space, L = r?.doors?.length ? r.doors : sp?.door ? [sp.door] : [];
    return L.map((d) => { if (d.at && I?.toWorld) { const q = I.toWorld(I.anchor(d), d.at[0], 0, d.at[1]); return { x: q.x, z: q.z }; } return { x: d.x - Math.sin(d.heading) * 0.6, z: d.z - Math.cos(d.heading) * 0.6 }; });
  }
  _fleeRoom(ped, tx, tz, scream) {
    const ai = ped.ai, was = ped.state === 'bolt'; if (ped.state === 'cower' && ai.t < 1.5) return;
    if (was && ai.t < 1) return;
    ai.route = ai.route || null; ped.state = 'bolt'; ai.t = 0; ai.tx = tx; ai.tz = tz; ai.goal = null; ai.fleeSpeed = ped.look.arch === 'elder' ? rr(2.4, 3) : rr(4.2, 5.4); ai.panic = chance(0.35);
    if (scream && !was) this._scream(ped, 1);
    if (!ped.keep) {
      let best = null, bc = 34;
      for (const e of this._exits()) { const d = Math.hypot(e.x - ped.position.x, e.z - ped.position.z), t = Math.hypot(e.x - tx, e.z - tz), c = d + Math.max(0, 9 - t) * 3.2; if (c < bc) { bc = c; best = e; } }
      if (best) ai.goal = { x: best.x, z: best.z, out: true };
    }
    if (!ai.goal) ai.goal = this._hideSpot(ped, tx, tz);
  }
  _hideSpot(ped, tx, tz) {
    const N = this._nav(), px = ped.position.x, pz = ped.position.z; let best = { x: px, z: pz }, bs = -1e9; if (!N) return best;
    const y = ped.position.y + 0.9, W = this.G.world, D = this._field(N, this._cellOf(N, px, pz));
    for (let k = 0; k < 26; k++) {
      const a = rand() * TAU, r = k === 0 ? 0 : rr(1, ped.keep ? 5 : 11), i = this._cellOf(N, px + Math.cos(a) * r, pz + Math.sin(a) * r); if (N.B[i] || D[i] >= 1 << 29) continue;
      const x = N.x0 + (i % N.w + 0.5) * N.c, z = N.z0 + (((i / N.w) | 0) + 0.5) * N.c, dt0 = Math.hypot(x - tx, z - tz);
      _v1.set(tx, y + 0.5, tz); _v2.set(x - tx, -0.75, z - tz); const L = _v2.length() || 1; _v2.divideScalar(L);
      const hid = !!W.raycast?.(_v1, _v2, Math.max(0.1, L - 0.4)), sc = Math.min(dt0, 9) + (hid ? 7 : 0) - D[i] / 5 * N.c * 0.7 - (this.list.some((o) => o !== ped && o.indoor && Math.hypot(o.position.x - x, o.position.z - z) < 0.8) ? 4 : 0);
      if (sc > bs) { bs = sc; best = { x, z }; }
    }
    return best;
  }
  // bouncers and guards step in when somebody in their room is hit
  _security(victim) {
    for (const p of this.list) {
      if (!p.indoor || !p.alive || p === victim || !SECURITY.has(p.look.arch) || p.controller || p.bodyOn || p.state === 'fight' || Math.hypot(p.position.x - victim.position.x, p.position.z - victim.position.z) > 22) continue;
      this._startFight(p); this._bark(p, ['¡Eh! ¡Aquí no se pega nadie!', '¡Se acabó la fiesta, amigo!', '¡A la calle!'], 'Seguridad');
    }
  }
  _cower(ped, dur, handsUp) {
    if (!ped.alive || ped.controller || ped.bodyOn) return;
    ped.state = 'cower'; ped.ai.t = 0; ped.ai.dur = dur; ped.ai.handsUp = !!handsUp;
  }
  _startFight(ped) {
    const P = this.G.player;
    if (!P || ped.controller) return;
    ped.state = 'fight'; ped.ai.t = 0; ped.ai.dur = rr(12, 20); ped.ai.punchT = rr(0.4, 0.9); ped.ai.punch = -1;
    ped.ai.ang = Math.atan2(ped.position.x - P.position.x, ped.position.z - P.position.z);
    if (ped.kind === 'ped') this._scream(ped, 0.5, true);
  }
  _makeHostile(ped) {
    if (!ped.alive) return;
    ped.hostile = true;
    if (ped.controller) return;
    if (ped.lounge) { ped.lounge = false; this._flat(this.matMesh, ped.slot, null); }
    if (ped.bodyOn || ped.state === 'getup') { ped.ai.afterGetup = 'hostile'; return; }
    if (ped.weapon) { ped.state = 'attack'; ped.ai.t = 0; ped.ai.fireCd = rr(0.4, 1.1); }
    else this._startFight(ped);
  }
  _makeGroupHostile(ped) {
    const grp = ped.group;
    if (grp) { grp.hostile = true; for (const m of grp.members) this._makeHostile(m); }
    else this._makeHostile(ped);
    // nearby gang members join in
    for (const o of this.list) {
      if (o.kind !== 'gang' || !o.alive || o.hostile) continue;
      if (Math.abs(o.position.y - ped.position.y) < 12 && Math.hypot(o.position.x - ped.position.x, o.position.z - ped.position.z) < 45) { if (o.group) { o.group.hostile = true; for (const m of o.group.members) this._makeHostile(m); } else this._makeHostile(o); }
    }
  }
  _calm(ped) {
    if (!ped.alive) return;
    ped.hostile = false; ped.weaponOut = false;
    if (ped.controller || ped.bodyOn) return;
    if (ped.kind === 'gang' && ped.ai.home) { ped.state = 'return'; ped.ai.tx = ped.ai.home.x; ped.ai.tz = ped.ai.home.z; ped.ai.homeReturn = true; ped.ai.t = 0; return; }
    this._resumeWalk(ped);
  }
  _calmAll(onlyHostile) {
    for (const p of this.list) {
      if (!p.alive) continue;
      if (p.hostile || p.state === 'fight' || p.state === 'attack') { if (p.kind === 'gang' && this.gangHostile) continue; this._calm(p); }
    }
    for (const g of this.groups) if (!this.gangHostile) g.hostile = false;
  }
  _panicAround(x, z, R, tx, tz, y = 0) {
    for (const o of this.list) {
      if (!o.alive || o.kind !== 'ped' || o.controller || o.hostile || Math.abs(o.position.y - y) > 8) continue;
      const d = Math.hypot(o.position.x - x, o.position.z - z);
      if (d < R && d > 0.5 && o.state !== 'flee') o.ai.react = { t: rr(0.15, 0.6), x: tx, z: tz, d, kind: 'panic' };
    }
  }
  _launch(ped, vx, vy, vz, pv, yv, rv) {
    if (ped.lounge) { ped.lounge = false; this._flat(this.matMesh, ped.slot, null); }
    let b = ped.body;
    if (!b) b = ped.body = {};
    if (!ped.bodyOn) {
      b.x = ped.position.x; b.z = ped.position.z; b.y = ped.py || (ped.groundY + HIP_H * ped.scale);
      b.pitch = ped.rx || 0; b.roll = ped.rz || 0; b.yaw = ped.heading;
    }
    b.vx = vx; b.vy = vy; b.vz = vz; b.pv = pv; b.yv = yv; b.rv = rv; b.rest = 0; b.air = true; b.bounces = 0;
    b.getupDelay = rr(1.2, 2.6);
    ped.bodyOn = true;
    if (ped.alive) ped.state = 'knocked';
    ped.weaponOut = false;
    ped.ai.punch = -1;
  }
  _kill(ped, source, dir, amount, launched) {
    const G = this.G;
    if (!ped.alive) return;
    ped.alive = false; ped.health = 0; ped.hostile = false; ped.weaponOut = false;
    ped.ai.deadT = 0; ped.ai.pool = 0;
    const fromPlayer = this._isPlayer(source);
    this.stats.killed++;
    if (ped.lounge) { ped.lounge = false; this._flat(this.matMesh, ped.slot, null); }
    if (ped.bodyOn) ped.state = 'dead';
    else if (launched || amount > 70) {
      const dx = dir ? dir.x : 0, dz = dir ? dir.z : 0;
      this._launch(ped, dx * 3.2, 1.6, dz * 3.2, -rr(5, 7), rr(-2, 2), rr(-1.5, 1.5));
      ped.state = 'dead';
    } else {
      const fx = Math.sin(ped.heading), fz = Math.cos(ped.heading);
      const dot = dir ? dir.x * fx + dir.z * fz : -1;
      ped.state = 'dying'; ped.ai.t = 0; ped.ai.fallDir = dot < 0 ? -1 : 1;
      ped.ai.sx = ped.position.x; ped.ai.sz = ped.position.z;
    }
    if (fromPlayer) {
      G.events.emit('crime', { type: 'murder', position: ped.position.clone(), severity: ped.kind === 'cop' ? 2 : 1, victim: ped, victimKind: ped.kind, ped });
    }
    G.events.emit('npc:killed', { ped, source, fromPlayer, kind: ped.kind });
    // loot
    const p = ped.kind === 'gang' ? 0.8 : ped.kind === 'cop' ? 0.35 : 0.5;
    if (chance(p)) { ped.ai.dropT = 0.7; ped.ai.dropCash = ped.kind === 'gang' ? (30 + ((rand() * 90) | 0)) : (10 + ((rand() * 71) | 0)); }
    if (ped.weapon && chance(ped.kind === 'cop' ? 0.6 : 0.45)) { ped.ai.dropT = 0.7; ped.ai.dropGun = ped.weapon; }
    // witnesses
    if (ped.group) this._makeGroupHostile(ped);
    for (const o of this.list) if (o.ai.leader === ped) o.ai.leader = null;
    this._panicAround(ped.position.x, ped.position.z, 28, G.player?.position.x ?? ped.position.x, G.player?.position.z ?? ped.position.z, ped.position.y);
  }
  _getupFromLounge(ped) {
    // sunbather sits up
    ped.state = 'getup'; ped.ai.t = 0; ped.ai.gp = ped.rx || -Math.PI / 2; ped.ai.gy0 = ped.py;
    ped.bodyOn = false;
  }

  // ================================================================== events
  _onShot(e) {
    if (!e || !e.position || !this.ready) return;
    const pos = e.position;
    const R = e.explosion ? 75 : e.shooter === 'player' ? 50 : 40;
    const pl = this.G.player;
    for (const p of this.list) {
      if (!p.alive || p.controller || Math.abs(p.position.y - (pos.y || 0)) > 40) continue;
      const dx = p.position.x - pos.x, dz = p.position.z - pos.z;
      if (Math.abs(dx) > R || Math.abs(dz) > R) continue;
      const d = Math.hypot(dx, dz);
      if (d > R) continue;
      if (p.kind === 'gang') {
        if (!p.hostile && (e.shooter === 'player' || e.explosion) && d < 28 && pl) this._makeGroupHostile(p);
        continue;
      }
      if (p.kind === 'cop') { if (!p.controller && e.shooter === 'player' && d < 40 && (this.G.police?.wanted || 0) >= 1) this._makeHostile(p); continue; }
      if (p.hostile || p.state === 'fight' && d > 8) continue;
      if (p.indoor && (!this.G.world.space || p.indoor !== this.G.world.space.id)) continue;
      if (p.indoor && SECURITY.has(p.look.arch) && e.shooter === 'player' && d < 9 && chance(0.5)) { this._startFight(p); continue; }
      if (p.state === 'flee') { p.ai.tx = pos.x; p.ai.tz = pos.z; p.ai.dur = Math.max(p.ai.dur, p.ai.t + rr(6, 10)); continue; }
      if (!p.ai.react) p.ai.react = { t: rr(0.05, 0.4) + d * 0.004, x: pos.x, z: pos.z, d, kind: e.explosion ? 'boom' : 'shot' };
    }
  }
  _onExplosion(e) {
    if (!e || !e.position) return;
    const pos = e.position, R = (e.radius || 6) * 1.8;
    for (const p of this.list) {
      if (!p.alive || p.bodyOn) continue;
      const dx = p.position.x - pos.x, dz = p.position.z - pos.z, d = Math.hypot(dx, dz, Math.max(0, Math.abs((pos.y || 0) - p.position.y) - 2));
      if (d > R || d < (e.radius || 6) * 0.95) continue; // inner radius handled by combat damage
      const k = 1 - d / R;
      this._launch(p, dx / (d || 1) * (2 + k * 5), 1.5 + k * 3, dz / (d || 1) * (2 + k * 5), (chance(0.5) ? 1 : -1) * rr(3, 6), rr(-2, 2), rr(-2, 2));
      p.ai.afterGetup = p.hostile ? 'hostile' : 'flee'; p.ai.tx = pos.x; p.ai.tz = pos.z;
    }
  }

  // ================================================================== update
  update(dt) {
    if (!this.ready || !(dt > 0)) return;
    const G = this.G;
    this._frame++;
    this._popT -= dt;
    if (this._popT <= 0) { this._popT = this._initialFill ? 0.25 : 0; try { this._population(); } catch (e) { this._err('population', e); } }
    this._scanT -= dt;
    if (this._scanT <= 0) { this._scanT = 0.12; try { this._threatScan(); } catch (e) { this._err('scan', e); } }
    this._roomSync();
    // indoors the street stands still (officers outside keep thinking: they gather at the door)
    const inside = !!G.world?.space, list = this.list;
    for (let i = 0; i < list.length; i++) {
      const p = list[i];
      if (inside && !p.indoor && !p._police) continue;
      try { this._updatePed(p, dt); } catch (e) { this._err('ped', e); }
    }
    this._separate(dt);
    // gentle night lift so crowds don't turn into pure silhouettes
    const nf = clamp(G.world?.nightFactor ?? (this._isNightHour() ? 1 : 0), 0, 1);
    if (Math.abs(nf - (this._nf ?? -1)) > 0.01) {
      this._nf = nf;
    }
    this._speechUpdate(dt);
    this._lift.value = G.world?.space ? 0.035 : nf * 0.07;
    this._clock.value = (this._clock.value + dt) % 1000;
    // render
    const cam = G.camera.position;
    for (let i = 0; i < list.length; i++) {
      const p = list[i];
      if (p.removed || !p.shown) continue;
      const dc = Math.hypot(p.px - cam.x, p.pz - cam.z);
      const every = this.people.seen[p.slot] < 2 && dc > 8 ? 5 : dc < 40 ? 1 : dc < 80 ? 2 : 3;
      p.lod += dt;
      if ((this._frame + p.slot) % every !== 0 && !p.dirty) continue;
      const adt = Math.min(p.lod, 0.15); p.lod = 0; p.dirty = false;
      try { this._pose(p, adt); this._writeMatrices(p); } catch (e) { this._err('pose', e); }
    }
    this.matMesh.count = this.poolMesh.count = this._hi;
    this._updateRiders(dt);
    this._lod(dt);
    for (const c of this.crowds) c.update(dt);
    // remove finished corpses
    for (let i = list.length - 1; i >= 0; i--) if (list[i].fadeDone) this.remove(list[i]);
  }
  // who is talking: the subtitle on screen, the person it belongs to and how open the mouth is at this letter.
  // speech = { on, who, hero (it is Daniel), ped, pos (head of the speaker), to (head of who Daniel talks to), open 0..1, round 0..1, mood -1..1 }
  _speechUpdate(dt) {
    const S = this.speech, q = this.G.hud?._sub || null, P = this.G.player;
    if (q !== this._subNow) {
      this._subNow = q; S.on = false; S.ped = null; S.hero = false;
      if (q && q.speaker && q.text) {
        S.who = String(q.speaker); S.text = String(q.text).replace(/[{}«»"]/g, ''); S.t = 0; S.hero = /^(daniel|gael)/i.test(S.who); S.ped = S.hero ? null : this._speaker(S.who); S.on = S.hero || !!S.ped; S.rate = clamp(S.text.length / Math.max(0.6, (q.ms || 3000) / 1000 * 0.86), 11, 19);
        S.mood = /\.\.\.|…|nunca|muert|miedo/i.test(S.text) ? -0.6 : /[¡!]|jaj/i.test(S.text) ? 0.8 : 0.1; if (S.ped) S.last = S.ped;
      }
    }
    if (S.ped && (S.ped.removed || !S.ped.alive)) { S.ped = null; S.on = S.hero; }
    let o = 0, u = 0;
    if (S.on) {
      S.t += dt; const i = S.t * S.rate | 0, c = S.text[i]; if (c) { o = /[aá]/i.test(c) ? 1 : /[eé]/i.test(c) ? 0.62 : /[oó]/i.test(c) ? 0.78 : /[uú]/i.test(c) ? 0.42 : /[ií]/i.test(c) ? 0.36 : /[bmpvf .,;:]/i.test(c) ? 0 : 0.2; u = /[oóuú]/i.test(c) ? 1 : 0; }
      const L = S.last && !S.last.removed && S.last.alive ? S.last : null;
      if (S.ped) { this.jointPos(S.ped, 'HEAD', S.pos, 0, 0.16, 0.06); }
      else if (P) { S.pos.copy(P.position); S.pos.y += 1.66; const T = L && L.position.distanceToSquared(P.position) < 150 ? L : this._listener; if (!T || T.removed || S.t < dt * 1.5) this._listener = this.nearest(P.position, 7, (p) => p.alive && (p.name || p.look.cast || p.contact)); const W = L && T === L ? L : this._listener; S.to = W ? this.jointPos(W, 'HEAD', this._sTo, 0, 0.16, 0) : null; }
    }
    S.open = damp(S.open, o, 26, dt); S.round = damp(S.round, u, 20, dt);
  }
  _speaker(who) {
    const w = who.toLowerCase(), A = this._anchor(); let best = null, bd = 60;
    for (const L of [this.list, this.riders]) for (const p of L) {
      if (!p.alive) continue; const n = (p.name || p.room?.name || '').toLowerCase(), c = CAST_NAME[p.look.cast];
      if (!(c && c.test(who)) && !(n && (n === w || n.startsWith(w) || w.startsWith(n)))) continue;
      const d = Math.hypot(p.position.x - A.x, p.position.z - A.z); if (d < bd) { bd = d; best = p; }
    }
    return best;
  }
  // eyes and mouth of the few people close enough to see them
  _faceOf(p, dt, rel, look) {
    const S = this.speech, t = this.G.time.t; let m = 0, g = 0;
    if (S.ped === p) m = S.open * 0.95 + 0.001; else if (/^(chat|argue|sing|phone|dj)$/.test(p.ai.idle) && p.state === 'idle' || p.ai.chat) { const k = t * 7.3 + p.rnd[1] * 40; m = Math.max(0, Math.sin(k) * Math.sin(k * 0.37 + 1)) * (Math.sin(t * 0.8 + p.rnd[2] * 20) > -0.1 ? 0.7 : 0); }
    p.mo = damp(p.mo || 0, m, 24, dt); const q = Math.sin(Math.floor(t * (0.7 + p.rnd[3] * 0.5) + p.rnd[0] * 9) * 91.7 + p.slot) * (look ? 0.16 : 0.5); g = clamp((look ? clamp((rel - p.pose[HEAD * 3 + 1] - p.pose[SPINE * 3 + 1] - p.pose[CHEST * 3 + 1] - p.pose[PELVIS * 3 + 1]) * 1.5, -0.9, 0.9) : 0) + q, -1, 1);
    const mz = p.mo < 0.03 ? 0 : Math.min(0.99, p.mo) + (S.ped === p && S.round > 0.5 ? 2 : 0); if (Math.abs(mz - (p.mouth || 0)) > 0.035 || Math.abs(g - (p.gaze || 0)) > 0.06) { p.mouth = mz; p.gaze = g; this._grip(p); }
  }
  _err(k, e) {
    const key = k + ':' + (e && e.message);
    const n = (this._errs.get(key) || 0) + 1; this._errs.set(key, n);
    if (n === 1) console.error('[npcs ' + k + ']', e);
  }

  _updatePed(p, dt) {
    const ai = p.ai;
    ai.t += dt;
    if (ai.flinch > 0) ai.flinch -= dt;
    if (ai.dodgeCd > 0) ai.dodgeCd -= dt;
    if (ai.recoil > 0) ai.recoil = Math.max(0, ai.recoil - dt * 6);
    if (ai.dropT > 0) { ai.dropT -= dt; if (ai.dropT <= 0) this._drop(p); }
    // delayed reaction to gunfire etc.
    if (ai.react && p.alive) {
      ai.react.t -= dt;
      if (ai.react.t <= 0) {
        const r = ai.react; ai.react = null;
        if (!p.bodyOn && !p.hostile && !p.controller && p.state !== 'flee' && p.state !== 'dying') {
          if (p.lounge && r.kind !== 'boom' && chance(0.4)) { /* keep sunbathing, just look */ }
          else if (r.d < 11 && r.kind !== 'panic' && chance(0.35)) { this._cower(p, rr(2.5, 5), false); this._scream(p, 1); }
          else this._flee(p, r.x, r.z, rr(8, 15), r.kind !== 'panic' || chance(0.3));
        }
      }
    }
    if (p.bodyOn) { this._bodyStep(p, dt); return; }
    if (!p.alive) { if (p.state === 'dying') this._dying(p, dt); return; }
    if (p.controller) {
      // a controlled ped (police officer, mission NPC) knocked down by a car or a blast still has to
      // get back up through the npcs state machine: the controller is paused until it has finished
      // (without this the officer stayed in 'getup' forever and its controller kept bailing out)
      if (p.state === 'getup') {
        this._sGetupControlled(p, dt);
        return;
      }
      if (p.state === 'knocked') p.state = 'idle';
      let ok = true;
      try { p.controller(p, dt); } catch (e) { ok = false; this._err('controller', e); }
      if (ok && !p.bodyOn && p.alive) { this._controlled(p, dt); this._integrate(p, dt); }
      this._place2(p);
      return;
    }
    switch (p.state) {
      case 'walk': if (p.indoor) { this._resumeWalk(p); break; } this._sWalk(p, dt); break;
      case 'post': { // back to the post
        const h = p.home || p.position;
        if (this._go(p, h.x, h.z, p.look.walk ? Math.min(p.look.walk, 1.5) : 1.2, dt) < 0.25 || p.ai.t > 40) { p.position.x = h.x; p.position.z = h.z; p.vx = p.vz = 0; this._setIdle(p, h.idle || 'queue', Infinity); p.ai.face = h.heading ?? null; }
        break;
      }
      case 'route': {
        const r = p.ai.route, q = r?.stops[r.i]; if (!q) { p.ai.route = null; this._resumeWalk(p); break; }
        if (this._go(p, q.x, q.z, r.speed, dt) < 0.3 || p.ai.t > 45) { r.i++; if (r.i >= r.stops.length) { r.i = 0; if (!r.loop) { p.ai.route = null; p.home = { x: q.x, z: q.z, heading: q.heading, idle: q.idle || 'queue' }; } } this._setIdle(p, q.idle || 'queue', p.ai.route ? q.dur ?? rr(3, 7) : Infinity); p.ai.face = q.heading ?? null; }
        break;
      }
      case 'bolt': {
        const g = p.ai.goal || (p.ai.goal = { x: p.position.x, z: p.position.z }), P = this.G.player;
        if (g.out && P && Math.hypot(P.position.x - g.x, P.position.z - g.z) < 2.2 && Math.hypot(p.position.x - g.x, p.position.z - g.z) > 2.5) p.ai.goal = this._hideSpot(p, P.position.x, P.position.z);
        else if (this._go(p, g.x, g.z, p.ai.fleeSpeed || 4.5, dt, 10) < (g.out ? 0.7 : 0.35) || p.ai.t > 14) {
          if (g.out) { this.G.audio?.play?.('door', { position: p.position, volume: 0.5 }); this.G.events.emit('npc:left', { ped: p }); p.fadeDone = true; } else this._cower(p, rr(7, 13), false);
        }
        break;
      }
      case 'follow': this._sFollow(p, dt); break;
      case 'return': this._sReturn(p, dt); break;
      case 'wait': this._sWait(p, dt); break;
      case 'cross': this._sCross(p, dt); break;
      case 'idle': this._sIdle(p, dt); break;
      case 'flee': this._sFlee(p, dt); break;
      case 'cower': this._sCower(p, dt); break;
      case 'dodge': this._sDodge(p, dt); break;
      case 'fight': this._sFight(p, dt); break;
      case 'attack': this._sAttack(p, dt); break;
      case 'warn': this._sWarn(p, dt); break;
      case 'getup': this._sGetup(p, dt); return;
      case 'knocked': break;
      default: this._resumeWalk(p);
    }
    this._integrate(p, dt);
    this._place2(p);
  }
  _place2(p) {
    p.px = p.position.x; p.pz = p.position.z;
    if (p.state === 'idle' && LYING.has(p.ai.idle)) {
      p.py = p.groundY + (p.ai.seatH || 0) + LIE_H; p.rx = -Math.PI / 2; p.rz = 0; p.ry = p.heading;
    } else {
      p.py = p.groundY + (HIP_H + p.rootY) * p.scale;
      p.rx = p.leanX || 0; p.rz = p.leanZ || 0; p.ry = p.heading;
    }
    p.position.y = p.groundY;
    p.velocity.set(p.vx, 0, p.vz);
    p.object.rotation.y = p.heading;
  }

  // ---- steering primitives
  _steer(p, tx, tz, speed, dt, turn = 7) {
    const dx = tx - p.position.x, dz = tz - p.position.z, d = Math.hypot(dx, dz);
    if (d > 0.05) {
      let want = Math.atan2(dx, dz);
      if (p.hitWall && p.ai.wallT > 0) {
        // slide along the wall
        const tx1 = -p.wnz, tz1 = p.wnx;
        const s = tx1 * dx + tz1 * dz >= 0 ? 1 : -1;
        want = Math.atan2(tx1 * s + p.wnx * 0.3, tz1 * s + p.wnz * 0.3);
      }
      p.ai.wantH = want;
      p.heading = dampAngle(p.heading, want, turn, dt);
      const align = Math.max(0, Math.cos(wrapAngle(want - p.heading)));
      const sp = speed * (0.35 + 0.65 * align) * (d < 0.6 ? d / 0.6 : 1);
      p.vx = damp(p.vx, Math.sin(p.heading) * sp, 8, dt);
      p.vz = damp(p.vz, Math.cos(p.heading) * sp, 8, dt);
    } else this._brake(p, dt);
    return d;
  }
  _brake(p, dt, k = 10) { p.vx = damp(p.vx, 0, k, dt); p.vz = damp(p.vz, 0, k, dt); }
  _moveDir(p, dx, dz, speed, dt) { // move along (dx,dz) without changing facing
    const l = Math.hypot(dx, dz) || 1;
    p.vx = damp(p.vx, dx / l * speed, 8, dt); p.vz = damp(p.vz, dz / l * speed, 8, dt);
  }
  _integrate(p, dt) {
    const W = this.G.world;
    let nx = p.position.x + p.vx * dt, nz = p.position.z + p.vz * dt;
    p.speed = Math.hypot(p.vx, p.vz);
    if (p.ai.wallT > 0) p.ai.wallT -= dt;
    if (p.speed > 0.02 && W) {
      const fy = p.position.y;
      if (fy < 1.2 && W.isWater?.(nx, nz)) {
        p.hitWall = true; p.wnx = -p.vx / (p.speed || 1); p.wnz = -p.vz / (p.speed || 1); p.ai.wallT = 0.8;
        nx = p.position.x; nz = p.position.z;
      } else {
        const c = W.collideAt?.(nx, nz, 0.32, fy);
        if (c) {
          if (c.hit) { p.hitWall = true; p.wnx = c.nx; p.wnz = c.nz; p.ai.wallT = 0.6; } else if (p.ai.wallT <= 0) p.hitWall = false;
          nx = c.x; nz = c.z;
        }
      }
    }
    if (W) { nx = W.clampX(nx); nz = W.clampZ(nz); }
    p.position.x = nx; p.position.z = nz;
    const gy = this._groundY(p.position.x, p.position.z, p.position.y);
    p.groundY = p.airY ?? (Math.abs(gy - p.groundY) > 0.5 ? gy : damp(p.groundY, gy, 16, dt)); // airY: held up by a stage machine
    // walk phase
    if (p.speed > 0.05) {
      const run = p.speed > 2.6;
      const stride = run ? 1.0 + p.speed * 0.27 : 0.9 + p.speed * 0.38;
      p.phase += dt * p.speed / stride * TAU;
    }
  }

  // ---- states
  _sWalk(p, dt) {
    const ai = p.ai, s = ai.strip;
    if (!s) { this._resumeWalk(p); return; }
    const endK = ai.dir > 0 ? 1 : 0;
    const ex = endK ? s.bx : s.ax, ez = endK ? s.bz : s.az;
    const tx = ex + s.px * ai.lat, tz = ez + s.pz * ai.lat;
    const sp = p.look.walk;
    const d = this._steer(p, tx, tz, sp, dt, p.look.jog ? 6 : 7);
    // stray too far from the line (pushed) -> drift back
    if (d < 0.8) { this._atEnd(p, s, endK); return; }
    ai.nextIdle -= dt;
    if (ai.nextIdle <= 0 && !p.look.jog) {
      ai.nextIdle = rr(25, 60);
      if (chance(0.5)) {
        // stop for a moment: phone / look at a shop window
        const kind = pick(['phone', 'look', 'look', 'stand']);
        if (kind === 'look' && s.curb) p.ai.wantH = Math.atan2(-s.px * s.curb, -s.pz * s.curb);
        this._setIdle(p, kind, rr(3, 9)); p.ai.resume = true;
      }
    }
  }
  _atEnd(p, s, endK) {
    const ai = p.ai;
    const turns = s.turn[endK], cross = s.cross[endK];
    const r = rand();
    if (cross.length && r < (p.look.jog ? 0.4 : 0.3)) {
      const c = pick(cross);
      const e = this._E[c.e];
      const ex = endK ? s.bx : s.ax, ez = endK ? s.bz : s.az;
      const dx = e.x - ex, dz = e.z - ez, l = Math.hypot(dx, dz) || 1;
      ai.cross = { e, c, wx: ex + dx / l * 1.3, wz: ez + dz / l * 1.3 };
      p.state = 'wait'; ai.t = 0;
      return;
    }
    if (turns.length && r < 0.86) {
      const e = this._E[pick(turns)];
      ai.strip = e.s; ai.dir = e.k === 0 ? 1 : -1;
      return;
    }
    if (r < 0.93 && !p.look.jog) { this._setIdle(p, pick(['look', 'phone', 'stand']), rr(2, 6)); p.ai.resume = true; ai.dir = -ai.dir; return; }
    ai.dir = -ai.dir;
  }
  _sFollow(p, dt) {
    const L = p.ai.leader;
    if (!L || !L.alive || L.removed || L.state === 'flee') { p.ai.leader = null; if (L && L.state === 'flee') this._flee(p, L.ai.tx, L.ai.tz, rr(8, 12), false); else this._resumeWalk(p); return; }
    const h = L.heading, rx = -Math.cos(h), rz = Math.sin(h);
    const tx = L.position.x + rx * 0.72 + Math.sin(h) * 0.1, tz = L.position.z + rz * 0.72 + Math.cos(h) * 0.1;
    const d = Math.hypot(tx - p.position.x, tz - p.position.z);
    if (L.speed < 0.2 && d < 0.6) { this._brake(p, dt); p.heading = dampAngle(p.heading, L.state === 'idle' ? Math.atan2(L.position.x - p.position.x, L.position.z - p.position.z) : L.heading, 4, dt); p.ai.chat = L.state === 'idle'; return; }
    p.ai.chat = false;
    this._steer(p, tx, tz, clamp(L.speed + (d - 0.2) * 1.2, 0, 3.2), dt, 8);
  }
  _sReturn(p, dt) {
    const ai = p.ai;
    const d = this._steer(p, ai.tx, ai.tz, ai.homeReturn ? 1.3 : p.look.walk, dt);
    if (d < 0.6 || ai.t > 30) {
      if (ai.homeReturn) { ai.homeReturn = false; if (p.group) this.faceTo(p, p.group.x, p.group.z); this._setIdle(p, 'hang', Infinity); return; }
      p.state = ai.strip ? 'walk' : 'idle'; ai.t = 0;
      if (!ai.strip) this._resumeWalk(p);
    }
  }
  _sWait(p, dt) {
    const ai = p.ai, cr = ai.cross;
    if (!cr) { p.state = 'walk'; return; }
    const d = Math.hypot(cr.wx - p.position.x, cr.wz - p.position.z);
    if (d > 0.35 && ai.t < 6) { this._steer(p, cr.wx, cr.wz, p.look.walk * 0.8, dt); return; }
    this._brake(p, dt);
    p.heading = dampAngle(p.heading, Math.atan2(cr.e.x - p.position.x, cr.e.z - p.position.z), 5, dt);
    if (((ai.t * 4) | 0) === ((ai.t - dt) * 4 | 0)) return; // check 4x per second
    const W = this.G.world;
    let go = false;
    const n = cr.c.node;
    if (n && n.hasLight && W.trafficLightState) {
      let st = 'green'; try { st = W.trafficLightState(n, cr.c.axis); } catch (e) { st = 'green'; }
      go = st === 'red' && !this._carNear(cr.c.mx, cr.c.mz, 7);
    } else go = !this._carNear(cr.c.mx, cr.c.mz, 16);
    if (!go && ai.t > 11 && !this._carNear(cr.c.mx, cr.c.mz, 9)) go = true; // jaywalk
    if (go || p.look.jog && !this._carNear(cr.c.mx, cr.c.mz, 12)) { p.state = 'cross'; ai.t = 0; }
  }
  _carNear(x, z, R) {
    const vs = this.G.vehicles?.list;
    if (!vs) return false;
    for (const v of vs) {
      if (!v || !v.position || v.wrecked) continue;
      const dx = v.position.x - x, dz = v.position.z - z;
      if (Math.abs(dx) > R + 12 || Math.abs(dz) > R + 12) continue;
      const sp = Math.abs(v.speed || 0), d = Math.hypot(dx, dz);
      if (d < R * 0.5 + 2) return true;
      if (sp > 1.5 && d < R + sp * 1.2) {
        // approaching?
        const hx = Math.sin(v.heading || 0) * Math.sign(v.speed || 1), hz = Math.cos(v.heading || 0) * Math.sign(v.speed || 1);
        if (-(dx * hx + dz * hz) > -2) return true;
      }
    }
    return false;
  }
  _sCross(p, dt) {
    const ai = p.ai, cr = ai.cross;
    if (!cr) { p.state = 'walk'; return; }
    const e = cr.e;
    const d = this._steer(p, e.x, e.z, p.look.jog ? p.look.walk : p.look.walk * 1.35, dt, 8);
    if (d < 0.8 || ai.t > 25) {
      ai.strip = e.s; ai.dir = e.k === 0 ? 1 : -1; ai.cross = null; p.state = 'walk'; ai.t = 0;
    }
  }
  _sIdle(p, dt) {
    const ai = p.ai;
    this._brake(p, dt, 8);
    if (ai.face != null) p.heading = dampAngle(p.heading, ai.face, 5, dt);
    if (ai.idle === 'hang' && ai.home) {
      const d = Math.hypot(ai.home.x - p.position.x, ai.home.z - p.position.z);
      if (d > 0.5) { this._steer(p, ai.home.x, ai.home.z, 1.1, dt); return; }
      const P = this.G.player;
      if (P && P.alive && !P.vehicle && Math.hypot(P.position.x - p.position.x, P.position.z - p.position.z) < 7) {
        p.heading = dampAngle(p.heading, Math.atan2(P.position.x - p.position.x, P.position.z - p.position.z), 2.5, dt);
      } else if (p.group) p.heading = dampAngle(p.heading, Math.atan2(p.group.x - p.position.x, p.group.z - p.position.z), 2, dt);
      return;
    }
    if (ai.idle !== 'lounge' && ai.wantH !== undefined && ai.idle === 'look') p.heading = dampAngle(p.heading, ai.wantH, 3, dt);
    if (ai.t > ai.dur) {
      if (ai.idle === 'chat' && chance(0.5)) p.heading += Math.PI * rr(0.6, 1.4);
      this._resumeWalk(p);
    }
  }
  _sFlee(p, dt) {
    const ai = p.ai;
    let dx = p.position.x - ai.tx, dz = p.position.z - ai.tz;
    let l = Math.hypot(dx, dz);
    if (l < 0.01) { dx = Math.sin(p.heading); dz = Math.cos(p.heading); l = 1; }
    const b = ai.bias, cb = Math.cos(b), sb = Math.sin(b);
    const fx = (dx * cb - dz * sb) / l, fz = (dx * sb + dz * cb) / l;
    this._steer(p, p.position.x + fx * 5, p.position.z + fz * 5, ai.fleeSpeed || 5.5, dt, 9);
    if (ai.t > ai.dur || l > 70) {
      if (chance(0.5) && l > 25) this._setIdle(p, 'phone', rr(4, 10)); // calls the police
      else this._resumeWalk(p);
    }
  }
  _sCower(p, dt) {
    this._brake(p, dt, 14);
    const P = this.G.player;
    if (P) p.heading = dampAngle(p.heading, Math.atan2(P.position.x - p.position.x, P.position.z - p.position.z), 3, dt);
    if (p.indoor) { // hands up while the gun points at him; hidden people come out when it is calm
      if (p.ai.t > p.ai.dur) { if (p.ai.handsUp) this._fleeRoom(p, P?.position.x ?? p.position.x, P?.position.z ?? p.position.z, false); else this._resumeWalk(p); }
      return;
    }
    if (p.ai.t > p.ai.dur) this._flee(p, P ? P.position.x : p.position.x, P ? P.position.z : p.position.z, rr(8, 14), chance(0.5));
  }
  _sDodge(p, dt) {
    const ai = p.ai;
    p.vx = ai.dvx; p.vz = ai.dvz;
    const k = clamp(ai.t / 0.5, 0, 1);
    p.rootY = Math.sin(k * Math.PI) * 0.22 - k * 0.1;
    if (ai.t > 0.5) { p.rootY = 0; this._flee(p, ai.tx, ai.tz, rr(4, 7), false); }
  }
  _sFight(p, dt) {
    const ai = p.ai, G = this.G, P = G.player;
    if (P && P.alive && G.state.phase === 'cutscene') { this._holdOff(p, dt); return; }
    if (!P || !P.alive || G.state.phase !== 'playing') { this._calm(p); return; }
    const dx = P.position.x - p.position.x, dz = P.position.z - p.position.z, d = Math.hypot(dx, dz);
    if (P.vehicle) {
      if (p.weapon) { p.state = 'attack'; return; }
      if (ai.t > 3 || d > 10) { this._calm(p); return; }
    }
    if (p.kind === 'ped' && P.isAiming && G.combat?.current && G.combat.current !== 'fist') { this._flee(p, P.position.x, P.position.z, rr(10, 15), true); return; }
    if ((!p.hostile && ai.t > ai.dur) || d > (p.hostile ? 60 : 18)) { this._calm(p); return; }
    if (p.kind === 'ped' && p.health < p.maxHealth * 0.35) { this._flee(p, P.position.x, P.position.z, rr(10, 15), true); return; }
    const want = Math.atan2(dx, dz);
    // keep a personal angle around the player so groups surround instead of stacking
    ai.ang = dampAngle(ai.ang ?? (want + Math.PI), want + Math.PI, 0.6, dt);
    const ox = P.position.x + Math.sin(ai.ang) * 1.0, oz = P.position.z + Math.cos(ai.ang) * 1.0;
    const od = Math.hypot(ox - p.position.x, oz - p.position.z);
    if (d > 1.6 || od > 0.45) { (p.indoor && d > 2.5 ? this._go : this._steer).call(this, p, ox, oz, d > 4 ? (p.kind === 'gang' ? 5.2 : 3.8) : 1.8, dt, 10); if (d < 3) p.heading = dampAngle(p.heading, want, 12, dt); }
    else { this._brake(p, dt, 14); p.heading = dampAngle(p.heading, want, 10, dt); }
    ai.punchT -= dt;
    if (ai.punch < 0 && ai.punchT <= 0 && d < 1.5 && !P.vehicle) { ai.punch = 0; ai.punchSide = -ai.punchSide; ai.punchT = rr(0.75, 1.4); ai.hitDone = false; }
    if (ai.punch >= 0) {
      ai.punch += dt * 3.2;
      if (!ai.hitDone && ai.punch > 0.45) {
        ai.hitDone = true;
        const dd = Math.hypot(P.position.x - p.position.x, P.position.z - p.position.z);
        const facing = Math.cos(wrapAngle(Math.atan2(P.position.x - p.position.x, P.position.z - p.position.z) - p.heading)) > 0.5;
        if (dd < 1.6 && facing && !P.vehicle && sameLevel(P.position, p.position, 1.5)) {
          const dmg = p.kind === 'gang' ? rr(4, 7) : rr(2, 5);
          try { P.damage?.(dmg, { type: 'melee', source: p, ped: p, position: p.position.clone() }); } catch (e) { this._err('pdamage', e); }
          P.playAnim?.('hit');
          G.audio?.play?.('punch', { position: P.position, pitch: rr(0.85, 1.1) });
          G.cameraRig?.shake?.(0.16, 0.14);
        } else G.audio?.play?.('step', { position: p.position, volume: 0.3, pitch: 1.6 });
      }
      if (ai.punch >= 1) ai.punch = -1;
    }
  }
  // cutscene in progress: the player has no control, so hostiles keep their distance and hold fire
  _holdOff(p, dt) {
    const P = this.G.player, ai = p.ai;
    const tp = P.vehicle?.position || P.position;
    const dx = tp.x - p.position.x, dz = tp.z - p.position.z, d = Math.hypot(dx, dz) || 1;
    if (d < 6) this._moveDir(p, -dx, -dz, 1.6, dt); else this._brake(p, dt);
    p.heading = dampAngle(p.heading, Math.atan2(dx, dz), 6, dt);
    ai.burst = 0; ai.punch = -1;
    ai.fireCd = Math.max(ai.fireCd || 0, rr(1.2, 2.2));   // a beat before anyone shoots once play resumes
    ai.punchT = Math.max(ai.punchT || 0, 0.8);
  }
  _sAttack(p, dt) {
    const ai = p.ai, G = this.G, P = G.player;
    if (P && P.alive && G.state.phase === 'cutscene') { this._holdOff(p, dt); return; }
    if (!P || !P.alive || G.state.phase !== 'playing') { this._calm(p); return; }
    if (!p.weapon) { this._startFight(p); return; }
    const tp = P.vehicle?.position || P.position;
    if (p.kind === 'cop') {
      const wl = G.police?.wanted ?? 3;
      if (wl <= 0) { this._calm(p); return; }
      if (wl < 3) { // chase on foot (police module handles the arrest), gun stays holstered
        p.weaponOut = false;
        const d0 = Math.hypot(tp.x - p.position.x, tp.z - p.position.z);
        if (d0 > 1.8) this._steer(p, tp.x, tp.z, d0 > 6 ? 5.4 : 2.2, dt, 9);
        else { this._brake(p, dt); p.heading = dampAngle(p.heading, Math.atan2(tp.x - p.position.x, tp.z - p.position.z), 8, dt); }
        return;
      }
    }
    const dx = tp.x - p.position.x, dz = tp.z - p.position.z, d = Math.hypot(dx, dz);
    if (d > 110 && !p.persistent) { this._calm(p); return; }
    p.weaponOut = true;
    // line of sight (cached)
    ai.losT -= dt;
    if (ai.losT <= 0) {
      ai.losT = 0.35 + rand() * 0.2;
      ai.los = this._hasLOS(p, tp, P.vehicle ? 1.0 : 1.3);
    }
    const want = Math.atan2(dx, dz);
    const cop = p.kind === 'cop';
    if (!ai.los || d > 22) this._go(p, tp.x, tp.z, 4.6, dt, 9);
    else {
      p.heading = dampAngle(p.heading, want, 9, dt);
      ai.strafeT -= dt;
      if (ai.strafeT <= 0) { ai.strafeT = rr(1.2, 3); ai.strafe = chance(0.5) ? 1 : -1; ai.stand = chance(0.35); }
      const rx = -dz / (d || 1), rz = dx / (d || 1);
      if (d < 5) this._moveDir(p, -dx, -dz, 2.2, dt);
      else if (ai.stand) this._brake(p, dt);
      else this._moveDir(p, rx * ai.strafe + dx / d * (d > 14 ? 0.6 : 0), rz * ai.strafe + dz / d * (d > 14 ? 0.6 : 0), 1.5, dt);
    }
    // shooting
    ai.fireCd -= dt;
    const aligned = Math.cos(wrapAngle(want - p.heading)) > 0.9;
    if (ai.burst > 0) {
      ai.burstT -= dt;
      if (ai.burstT <= 0 && aligned && ai.los) { ai.burst--; ai.burstT = rr(0.16, 0.26); this._fireAt(p, tp, cop ? 8 : 6, { inVehicle: !!P.vehicle }); }
    } else if (ai.fireCd <= 0 && ai.los && aligned && d < 65) {
      ai.burst = 1 + ((rand() * (cop ? 3 : 2)) | 0); ai.burstT = 0; ai.fireCd = rr(1.0, 2.2) + d * 0.012;
    }
  }
  // an officer with a gun pointed at them: weapon drawn, warns the player, then calls it in
  _sWarn(p, dt) {
    const ai = p.ai, G = this.G, P = G.player;
    if (!P || !P.alive) { p.weaponOut = false; ai.aim = null; this._resumeWalk(p); return; }
    this._brake(p, dt, 12);
    p.heading = dampAngle(p.heading, Math.atan2(P.position.x - p.position.x, P.position.z - p.position.z), 8, dt);
    ai.aim = P; p.weaponOut = !!p.weapon;
    ai.aimedT = Math.max(0, (ai.aimedT || 0) - dt * 0.5);
    if (ai.t > ai.dur && ai.aimedT <= 0) { p.weaponOut = false; ai.aim = null; this._resumeWalk(p); }
  }
  _bark(p, lines, speaker) {
    const G = this.G, now = G.time.t;
    if (G.state.phase !== 'playing' || now - (this._barkT ?? -99) < 7) return;
    const cam = G.camera.position;
    if (Math.hypot(p.position.x - cam.x, p.position.z - cam.z) > 30) return;
    this._barkT = now;
    G.hud?.subtitle?.(speaker || (p.kind === 'cop' ? 'Agente' : p.look.female ? 'Vecina' : 'Vecino'), pick(lines), 1700);
  }
  _hasLOS(p, tp, h) {
    const W = this.G.world;
    if (!W?.raycast) return true;
    _v1.set(p.position.x, p.groundY + 1.5 * p.scale, p.position.z);
    _v2.set(tp.x - _v1.x, (tp.y || 0) + h - _v1.y, tp.z - _v1.z);
    const L = _v2.length(); if (L < 0.5) return true;
    _v2.multiplyScalar(1 / L);
    let r = null; try { r = W.raycast(_v1, _v2, L); } catch (e) { r = null; }
    return !r || r.dist > L - 1.2;
  }
  _fireAt(p, target, damage, opts = {}) {
    const G = this.G;
    if (!p.alive || !target) return null;
    const origin = this.handPosition(p, new THREE.Vector3());
    const P = G.player;
    // officers shooting at the player go through the police gunfire balance (hit chance + DPS cap)
    if (p.kind === 'cop' && P && (target === P.position || target === P.vehicle?.position) && typeof G.police?.fireAtPlayer === 'function') {
      p.ai.recoil = 1; p.weaponOut = true;
      try { return G.police.fireAtPlayer(origin, { weapon: p.weapon === 'smg' ? 'smg' : 'pistol', ignore: p, range: opts.range || 90 }); } catch (e) { this._err('copfire', e); return null; }
    }
    const inV = opts.inVehicle ?? !!(P?.vehicle && target === P.vehicle.position);
    const ty = (target.y || 0) + (opts.height ?? (inV ? 0.9 : 1.25));
    const dir = new THREE.Vector3(target.x - origin.x, ty - origin.y, target.z - origin.z);
    const d = dir.length(); if (d < 0.1) return null;
    dir.multiplyScalar(1 / d);
    const moving = P && (P.velocity ? Math.hypot(P.velocity.x, P.velocity.z) : 0) > 4;
    const spread = (opts.spread ?? (0.045 + d * 0.0018 + (moving ? 0.035 : 0))) * (p.kind === 'cop' ? 0.85 : 1);
    p.ai.recoil = 1; p.weaponOut = true;
    const shooter = opts.shooter || (p.kind === 'cop' ? 'police' : 'gang');
    let res = null;
    if (G.combat?.hitscan) {
      try { res = G.combat.hitscan(origin, dir, opts.range || 90, damage, shooter, { spread, ignore: p, weapon: p.weapon || 'pistol', sound: 'pistol' }); } catch (e) { this._err('hitscan', e); }
    } else {
      G.audio?.play?.('pistol', { position: origin });
      G.events.emit('shot', { position: origin, shooter });
      if (P && P.alive && rand() < clamp(0.5 - d * 0.006, 0.08, 0.5)) P.damage?.(damage, { type: 'gun', source: p });
    }
    return res;
  }
  // getup for a ped driven by a controller: same animation, then hand the ped back to its controller
  _sGetupControlled(p, dt) {
    const ai = p.ai;
    const k = clamp(ai.t / 1.1, 0, 1), e = ease(k);
    p.rx = (ai.gp || 0) * (1 - e); p.rz = (ai.gr || 0) * (1 - e);
    p.py = lerp(ai.gy0 ?? p.groundY + LIE_H, p.groundY + HIP_H * p.scale, e);
    p.px = p.position.x; p.pz = p.position.z; p.ry = p.heading;
    p.rootY = 0; p.vx = 0; p.vz = 0; p.speed = 0; p.velocity?.set?.(0, 0, 0);
    if (k >= 1 || ai.t > 3) { p.rx = 0; p.rz = 0; ai.afterGetup = null; p.state = 'idle'; ai.t = 0; }
  }
  _sGetup(p, dt) {
    const ai = p.ai;
    const k = clamp(ai.t / 1.1, 0, 1), e = ease(k);
    p.rx = (ai.gp || 0) * (1 - e); p.rz = (ai.gr || 0) * (1 - e);
    p.py = lerp(ai.gy0 ?? p.groundY + LIE_H, p.groundY + HIP_H * p.scale, e);
    p.px = p.position.x; p.pz = p.position.z; p.ry = p.heading;
    p.rootY = 0; p.vx = 0; p.vz = 0; p.speed = 0;
    if (k >= 1) {
      p.rx = 0; p.rz = 0;
      const nxt = ai.afterGetup; ai.afterGetup = null;
      const P = this.G.player;
      if (nxt === 'hostile' || p.hostile) { p.hostile = false; this._makeHostile(p); }
      else if (nxt === 'fight' && P && !P.vehicle) this._startFight(p);
      else if (nxt === 'flee' || p.kind === 'ped') this._flee(p, ai.tx ?? P?.position.x ?? p.position.x, ai.tz ?? P?.position.z ?? p.position.z, rr(8, 14), chance(0.4));
      else this._resumeWalk(p);
      if (nxt === 'walk' && p.kind === 'cop') this._resumeWalk(p);
    }
  }
  _dying(p, dt) {
    const ai = p.ai;
    const t = ai.t;
    const k1 = clamp(t / 0.35, 0, 1), k2 = clamp((t - 0.22) / 0.55, 0, 1);
    const f = k2 * k2;
    p.rx = ai.fallDir * (Math.PI / 2) * f;
    const hip = HIP_H * p.scale;
    p.py = p.groundY + lerp(hip - 0.32 * k1 * p.scale, LIE_H, f);
    // the pelvis travels a bit in the fall direction (backwards when falling face-up)
    const fwd = ai.fallDir * 0.45 * f;
    p.px = ai.sx + Math.sin(p.heading) * fwd; p.pz = ai.sz + Math.cos(p.heading) * fwd;
    p.ry = p.heading; p.rz = 0;
    p.dying = k1 * (1 - f);
    if (t >= 0.8) {
      p.position.x = p.px; p.position.z = p.pz;
      this.G.audio?.play?.('step', { position: p.position, volume: 0.7, pitch: 0.55 });
      const b = p.body || (p.body = {});
      b.x = p.px; b.z = p.pz; b.y = p.py; b.vx = 0; b.vy = 0; b.vz = 0; b.pitch = p.rx; b.roll = 0; b.yaw = p.heading;
      b.pv = 0; b.yv = 0; b.rv = 0; b.rest = 0; b.air = false; b.bounces = 3;
      p.bodyOn = true; p.state = 'dead'; p.dying = 0;
    }
  }
  _bodyStep(p, dt) {
    const b = p.body, W = this.G.world;
    b.vy -= GRAV * dt;
    let nx = b.x + b.vx * dt, nz = b.z + b.vz * dt;
    // freshly ejected from a car: keep the ragdoll out of that car's bodywork
    const EV = p.ai.ejectV;
    if (EV && p.ai.ejectT > 0) {
      p.ai.ejectT -= dt;
      if (EV.position && !EV.removed) {
        const h = EV.heading || 0, s = Math.sin(h), c = Math.cos(h);
        const hl = (EV.length || 4.4) / 2 + 0.45, hw = (EV.width || 1.9) / 2 + 0.5;
        const dx = nx - EV.position.x, dz = nz - EV.position.z;
        let lz = dx * s + dz * c, lx = dx * c - dz * s;
        if (Math.abs(lz) < hl && Math.abs(lx) < hw) {
          if (hw - Math.abs(lx) < hl - Math.abs(lz)) lx = Math.sign(lx || 1) * hw; else lz = Math.sign(lz || 1) * hl;
          nx = EV.position.x + lx * c + lz * s; nz = EV.position.z - lx * s + lz * c;
        }
      }
      if (p.ai.ejectT <= 0) p.ai.ejectV = null;
    }
    if (W && (Math.abs(b.vx) + Math.abs(b.vz)) > 0.01) {
      const c = W.collideAt?.(nx, nz, 0.3, p.groundY);
      if (c && c.hit) {
        const vn = b.vx * c.nx + b.vz * c.nz;
        if (vn < 0) {
          b.vx -= 1.4 * vn * c.nx; b.vz -= 1.4 * vn * c.nz; b.vx *= 0.5; b.vz *= 0.5; b.yv *= -0.5;
          if (vn < -3) this.G.audio?.play?.('punch', { position: p.position, pitch: 0.5, volume: 0.6 });
        }
        nx = c.x; nz = c.z;
      }
    }
    b.x = W ? W.clampX(nx) : nx; b.z = W ? W.clampZ(nz) : nz;
    b.y += b.vy * dt;
    b.pitch += b.pv * dt; b.yaw += b.yv * dt; b.roll += b.rv * dt;
    const gyT = this._groundY(b.x, b.z, p.groundY);
    const water = p.groundY < 1.2 && W?.isWater?.(b.x, b.z);
    p.groundY = water ? -0.75 : (Math.abs(gyT - p.groundY) > 0.5 ? gyT : damp(p.groundY, gyT, 12, dt));
    const up = Math.max(0, Math.cos(b.pitch)) * Math.max(0, Math.cos(b.roll));
    const restH = LIE_H + (HIP_H * p.scale - LIE_H) * up * 0.85;
    const lieT = Math.cos(b.pitch) > 0 ? (wrapAngle(b.pitch) >= 0 ? Math.PI / 2 : -Math.PI / 2) : (wrapAngle(b.pitch) >= 0 ? Math.PI / 2 : -Math.PI / 2);
    if (b.y <= p.groundY + restH) {
      b.y = p.groundY + restH;
      if (b.vy < -2.5 && b.bounces < 3) {
        b.bounces++;
        const imp = -b.vy;
        b.vy = imp * 0.26; b.vx *= 0.62; b.vz *= 0.62; b.pv *= 0.5; b.yv *= 0.5; b.rv *= 0.4;
        this.G.audio?.play?.('step', { position: p.position, volume: clamp(imp / 8, 0.3, 1), pitch: 0.5 });
        if (imp > 6 && p.alive) { p.health -= (imp - 6) * 3; if (p.health <= 0) { this._kill(p, p.lastHit?.source, null, 0, true); } }
      } else {
        b.vy = 0; b.air = false;
        const f = Math.exp(-(water ? 3 : 6) * dt);
        b.vx *= f; b.vz *= f; b.yv *= Math.exp(-7 * dt); b.rv *= Math.exp(-7 * dt);
        b.pv *= Math.exp(-9 * dt);
        b.pitch = dampAngle(b.pitch, lieT, 6, dt);
        b.roll = dampAngle(b.roll, 0, 6, dt);
      }
    } else b.air = true;
    const sp = Math.hypot(b.vx, b.vz);
    if (!b.air && sp < 0.3 && Math.abs(wrapAngle(b.pitch - lieT)) < 0.12) b.rest += dt;
    p.position.set(b.x, p.groundY, b.z);
    p.heading = b.yaw;
    p.px = b.x; p.py = b.y; p.pz = b.z; p.rx = b.pitch; p.rz = b.roll; p.ry = b.yaw;
    p.vx = b.vx; p.vz = b.vz; p.speed = 0;
    p.velocity.set(b.vx, b.vy, b.vz);
    p.flail = b.air ? 1 : Math.max(0, (p.flail || 0) - dt * 3);
    if (p.alive) {
      if (b.rest > (b.getupDelay ?? 1.6)) {
        // get up
        p.bodyOn = false;
        p.state = 'getup'; p.ai.t = 0; p.ai.gp = wrapAngle(b.pitch); p.ai.gr = wrapAngle(b.roll); p.ai.gy0 = b.y;
        p.heading = b.yaw;
        if (water) { p.position.x -= 2; }
      }
    } else {
      p.ai.deadT += dt;
      if (b.rest > 0.4) p.ai.pool = Math.min(1, p.ai.pool + dt * 0.22);
      if (p.ai.deadT > 20) {
        const k = clamp((p.ai.deadT - 20) / 2.5, 0, 1);
        p.py = b.y - k * 0.45; p.sink = k;
        if (k >= 1) p.fadeDone = true;
      }
    }
  }
  _drop(p) {
    const C = this.G.combat;
    const pos = new THREE.Vector3(p.position.x + rr(-0.3, 0.3), p.groundY > 1.2 ? p.groundY + 0.05 : 0, p.position.z + rr(-0.3, 0.3));
    try {
      if (p.ai.dropCash) C?.spawnPickup?.('cash', pos, p.ai.dropCash);
      if (p.ai.dropGun) C?.spawnPickup?.(p.ai.dropGun, new THREE.Vector3(pos.x + 0.6, pos.y, pos.z + 0.3), p.ai.dropGun === 'pistol' ? 12 : 30);
    } catch (e) { this._err('drop', e); }
    p.ai.dropCash = 0; p.ai.dropGun = null;
  }
  _controlled(p, dt) {
    const ai = p.ai;
    if (ai.drive) {
      // the controller already wrote p.vx / p.vz this frame (police): integrate as is
      ai.drive = false;
    } else if (ai.move) {
      const d = this._go(p, ai.move.x, ai.move.z, ai.move.speed ?? 1.4, dt, 9);
      if (d < 0.4) this._brake(p, dt);
    } else this._brake(p, dt);
    if (ai.aim) {
      const a = ai.aim, x = a.x ?? a.position?.x, z = a.z ?? a.position?.z;
      if (x !== undefined) p.heading = dampAngle(p.heading, Math.atan2(x - p.position.x, z - p.position.z), 9, dt);
    }
  }

  // ---- crowd separation & pushes
  _separate(dt) {
    const G = this.G, L = G.world?.space ? this.list.filter((p) => p.indoor) : this.list, n = L.length;
    const P = G.player;
    const pOn = P && P.alive !== false && !P.vehicle && P.position;
    for (let i = 0; i < n; i++) {
      const a = L[i];
      if (a.bodyOn || !a.alive || a.state === 'getup' || a.lounge || a.state === 'idle' && (SEATED.has(a.ai.idle) || a.ai.still)) continue;
      const ax = a.position.x, az = a.position.z;
      for (let j = i + 1; j < n; j++) {
        const b = L[j];
        if (b.bodyOn || !b.alive || b.state === 'getup' || b.lounge || b.state === 'idle' && (SEATED.has(b.ai.idle) || b.ai.still)) continue;
        const dx = b.position.x - ax, dz = b.position.z - az;
        if (dx > 0.72 || dx < -0.72 || dz > 0.72 || dz < -0.72 || Math.abs(a.position.y - b.position.y) > 1.5) continue;
        const d2 = dx * dx + dz * dz;
        if (d2 >= 0.5184 || d2 < 1e-8) continue;
        const d = Math.sqrt(d2), push = (0.72 - d) * 0.5, nx = dx / d, nz = dz / d;
        a.position.x -= nx * push; a.position.z -= nz * push;
        b.position.x += nx * push; b.position.z += nz * push;
        // walkers on the same line side-step
        if (a.state === 'walk' && b.state === 'walk' && a.ai.strip === b.ai.strip && a.ai.dir !== b.ai.dir) {
          a.ai.lat = clamp(a.ai.lat + dt * 2, -0.85, 0.85); b.ai.lat = clamp(b.ai.lat - dt * 2, -0.85, 0.85);
        }
      }
      if (pOn) {
        const dx = ax - P.position.x, dz = az - P.position.z;
        const d2 = dx * dx + dz * dz;
        if (d2 < 0.6 && d2 > 1e-8 && Math.abs(a.position.y - P.position.y) < 1.5) {
          const d = Math.sqrt(d2), push = (0.775 - d);
          a.position.x += dx / d * push; a.position.z += dz / d * push;
          const sp = P.velocity ? Math.hypot(P.velocity.x, P.velocity.z) : 0;
          if (sp > 4.2 && (a.kind === 'ped' || a.kind === 'cop' && !a.controller) && a.ai.flinch <= 0 && !a.hostile && a.state !== 'flee') {
            a.ai.flinch = 0.45;
            const macho = a.kind === 'ped' && !a.look.female && a.look.gT > 1.08 && a.look.arch !== 'elder';
            if (a.kind === 'cop') {
              a.position.x += dx / d * 0.35; a.position.z += dz / d * 0.35;
              this.faceTo(a, P.position.x, P.position.z);
              this._bark(a, ['¡Cuidado, chaval!', '¡Eh! ¡Más despacio!', 'Sigue corriendo y te detengo.'], 'Agente');
            } else if (sp > 5.5 && chance(0.25)) {
              this._launch(a, dx / d * 2.6, 1.8, dz / d * 2.6, (chance(0.5) ? 1 : -1) * 5, 0, 0);
              a.ai.afterGetup = macho && chance(0.6) ? 'fight' : chance(0.3) ? 'fight' : 'walk'; this._scream(a, 0.6, true);
              this._bark(a, ['¡Animal!', '¡¿Pero tú estás loco?!', '¡Que me has tirado, idiota!']);
            } else {
              // stumble: shoved aside, staggers a step, turns to complain
              a.position.x += dx / d * 0.45; a.position.z += dz / d * 0.45;
              a.vx = dx / d * 2.2; a.vz = dz / d * 2.2;
              this.faceTo(a, P.position.x, P.position.z);
              this._scream(a, 0.4, true);
              if (macho && chance(0.25) && a.state !== 'fight') { this._startFight(a); this._bark(a, ['¿Me empujas? ¡Ven aquí!', '¿Tienes algún problema, eh?']); }
              else this._bark(a, ['¡Oye, mira por dónde vas!', '¡Eh! ¡Sin empujar!', '¡Qué prisas, hombre!', '¡Bruto!', 'Perdona, ¿eh? Tranquilo...']);
            }
          }
        }
      }
    }
    // vehicles: push peds out of car bodies (parked/slow)
    if ((this._frame & 1) === 0) {
      const vs = G.vehicles?.list;
      if (vs && vs.length && !G.world?.space) for (const v of vs) {
        if (!v || !v.position) continue;
        const vy = v.position.y || 0, vt = vy + (v.height || 1.5);
        const h = v.heading || 0, s = Math.sin(h), c = Math.cos(h);
        const hl = (v.length || 4.4) / 2 + 0.3, hw = (v.width || 2) / 2 + 0.3;
        for (let i = 0; i < n; i++) {
          const a = L[i];
          if (a.bodyOn || !a.alive || a.lounge || a.position.y > vt || a.position.y + 1.8 < vy) continue;
          const dx = a.position.x - v.position.x, dz = a.position.z - v.position.z;
          if (dx > hl + 0.5 || dx < -hl - 0.5 || dz > hl + 0.5 || dz < -hl - 0.5) continue;
          let lz = dx * s + dz * c, lx = dx * c - dz * s;
          if (Math.abs(lz) >= hl || Math.abs(lx) >= hw) continue;
          if (hw - Math.abs(lx) < hl - Math.abs(lz)) lx = Math.sign(lx || 1) * hw; else lz = Math.sign(lz || 1) * hl;
          a.position.x = v.position.x + lx * c + lz * s; a.position.z = v.position.z - lx * s + lz * c;
        }
      }
    }
  }

  // ---- player-centric threat scan (speeding car, aimed gun, nearby fights)
  _threatScan() {
    const G = this.G, P = G.player;
    if (!P || P.alive === false) return;
    const v = P.vehicle;
    if (v && v.position) {
      const sp = Math.abs(v.speed || 0);
      if (sp > 6 && !(v.air && (v.position.y || 0) > 8)) {
        const h = v.heading || 0, s = Math.sin(h), c = Math.cos(h), sg = (v.speed || 0) >= 0 ? 1 : -1;
        const hw = (v.width || 2) / 2;
        for (const p of this.list) {
          if (!p.alive || p.bodyOn || p.controller || (p.hostile && p.weapon) || p.state === 'dodge') continue;
          const dx = p.position.x - v.position.x, dz = p.position.z - v.position.z;
          if (Math.abs(dx) > 34 || Math.abs(dz) > 34) continue;
          const lz = (dx * s + dz * c) * sg, lx = dx * c - dz * s;
          if (lz > 0 && lz < sp * 1.15 + 4 && Math.abs(lx) < hw + 1.5) {
            if (p.ai.dodgeCd > 0) continue;
            p.ai.dodgeCd = 2.5;
            if (p.lounge) continue;
            const pDodge = clamp(1.05 - sp / 32, 0.3, 0.9) * (p.look.arch === 'elder' ? 0.6 : 1);
            if (chance(pDodge) && lz > 2.5) {
              const side = Math.abs(lx) < 0.25 ? (chance(0.5) ? 1 : -1) : Math.sign(lx);
              const rx = c * side, rz = -s * side;
              p.state = 'dodge'; p.ai.t = 0; p.ai.dvx = rx * 5.8; p.ai.dvz = rz * 5.8;
              p.heading = Math.atan2(rx, rz);
              p.ai.tx = v.position.x; p.ai.tz = v.position.z;
              this._scream(p, 1);
            } else if (p.state !== 'cower') { this._cower(p, rr(1, 2), true); this._scream(p, 1); }
          } else if (sp > 13 && Math.hypot(dx, dz) < 13 && p.kind === 'ped' && !p.hostile && p.state !== 'flee' && !p.lounge) {
            if (!p.ai.react) p.ai.react = { t: rr(0.1, 0.4), x: v.position.x, z: v.position.z, d: 20, kind: 'panic' };
          }
        }
      }
      return;
    }
    // gun aimed at people
    if (P.isAiming && G.combat?.current && G.combat.current !== 'fist') {
      let ray = null; try { ray = G.cameraRig?.getAimRay?.(); } catch (e) { ray = null; }
      if (!ray) return;
      const o = ray.origin, d = ray.dir;
      for (const p of this.list) {
        if (!p.alive || p.bodyOn || p.controller || !p.shown) continue;
        const dx = p.position.x - o.x, dy = p.groundY + 1.2 - o.y, dz = p.position.z - o.z;
        const t = dx * d.x + dy * d.y + dz * d.z;
        if (t < 0 || t > 32) continue;
        const px = dx - d.x * t, py = dy - d.y * t, pz = dz - d.z * t;
        if (px * px + py * py + pz * pz > (1.1 + t * 0.03) ** 2) continue;
        if (p.kind === 'gang') { if (!p.hostile && t < 22) this._makeGroupHostile(p); continue; }
        if (p.kind === 'cop') { if (t < 20 && !p.hostile) this._copAimedAt(p); continue; }
        if (p.kind !== 'ped' || p.hostile || p.state === 'flee' || p.state === 'cower') continue;
        if (p.state === 'fight') { this._flee(p, P.position.x, P.position.z, rr(10, 15), true); continue; }
        if (chance(0.55)) { this._cower(p, rr(1.5, 3.5), true); if (chance(0.5)) this._scream(p, 0.8); }
        else this._flee(p, P.position.x, P.position.z, rr(8, 14), true);
      }
    }
  }

  _copAimedAt(p) {
    const G = this.G, ai = p.ai;
    if (p.state === 'attack' || p.state === 'getup' || p.state === 'knocked') return;
    if (p.state !== 'warn') {
      p.state = 'warn'; ai.t = 0; ai.dur = rr(4, 6); ai.aimedT = 0; ai.move = null;
      this._bark(p, ['¡Suelta el arma!', '¡Baja eso ahora mismo!', '¡Policía! ¡El arma al suelo!', '¡Ni se te ocurra!'], 'Agente');
      this._barkT = G.time.t - 5; // let a follow-up line come sooner
    }
    ai.t = Math.min(ai.t, 1);
    ai.aimedT = (ai.aimedT || 0) + 0.12 * 1.5; // scan period, decays at half speed in _sWarn
    if (ai.aimedT > 1.5 && (G.police?.wanted || 0) < 1) {
      ai.aimedT = 0;
      this._bark(p, ['¡Agente amenazado! ¡Necesito apoyo!', '¡Tú lo has querido!'], 'Agente');
      try { if (G.police?.addHeat) G.police.addHeat(1.05); else G.police?.setWanted?.(1); } catch (e) { this._err('copwarn', e); }
    }
  }

  // ================================================================== poses
  _pose(p, dt) {
    const Tg = this._T; Tg.fill(0);
    const t = this.G.time.t + p.rnd[0] * 50;
    const ai = p.ai, A = p.pose;
    let lam = 12;
    let rootY = 0;
    const I = (j, ax) => j * 3 + ax;
    // relaxed arms
    Tg[I(SHL, 2)] = 0.08; Tg[I(SHR, 2)] = -0.08; Tg[I(ELL, 0)] = -0.14; Tg[I(ELR, 0)] = -0.14;
    let extPose = false, propR = null, propL = null, gL = 0.3, gR = 0.3, rX = 0, rZ = 0, rYaw = 0, follow = false, extKey = null;
    const st = p.state;
    const lying = p.bodyOn || st === 'dead' || (st === 'idle' && LYING.has(ai.idle));
    if (p.bodyOn) {
      const fl = p.flail || 0;
      const r = p.rnd;
      // resting splayed pose
      Tg[I(SHL, 2)] = 0.9 + r[1] * 0.7; Tg[I(SHR, 2)] = -(0.9 + r[2] * 0.7);
      Tg[I(SHL, 0)] = (r[3] - 0.5) * 0.9; Tg[I(SHR, 0)] = (r[4] - 0.5) * 0.9;
      Tg[I(ELL, 0)] = -0.25 - r[2] * 0.6; Tg[I(ELR, 0)] = -0.25 - r[3] * 0.6;
      Tg[I(HIPL, 2)] = 0.1 + r[4] * 0.2; Tg[I(HIPR, 2)] = -(0.1 + r[5] * 0.2);
      Tg[I(HIPL, 0)] = (r[1] - 0.5) * 0.4; Tg[I(HIPR, 0)] = (r[5] - 0.5) * 0.4;
      Tg[I(KNEEL, 0)] = 0.1 + r[0] * 0.35; Tg[I(KNEER, 0)] = 0.1 + r[3] * 0.35;
      Tg[I(ANKL, 0)] = 0.35; Tg[I(ANKR, 0)] = 0.35;
      Tg[I(HEAD, 1)] = (r[5] - 0.5) * 1.3; Tg[I(HEAD, 0)] = (p.rx > 0 ? 0.2 : -0.1);
      const L = p.limp || (p.limp = new Float32Array(16)), B = p.body || {}, h = Math.min(dt, 0.04), aP = clamp(((B.pv || 0) - (L[14] || 0)) / Math.max(h, 0.005), -60, 60), aV = clamp(((B.vy || 0) - (L[15] || 0)) / Math.max(h, 0.005), -40, 40); L[14] = B.pv || 0; L[15] = B.vy || 0;
      if (B.rest < 0.5 || B.air) { // gravity, the tumble and the knocks swing each joint; its anatomy stops it
        const LIMB = [[SHL, 1, -2.6, 1.2], [SHR, 1, -2.6, 1.2], [ELL, 0.7, -2.2, -0.05], [ELR, 0.7, -2.2, -0.05], [HIPL, 0.9, -1.7, 0.6], [HIPR, 0.9, -1.7, 0.6], [KNEEL, 0.6, 0.05, 2.2]];
        for (let i = 0; i < 7; i++) { const [j, len, lo, hi] = LIMB[i], q = Tg[I(j, 0)]; let a = L[i] || q, w = L[i + 7] || 0; w += ((-11 * Math.sin(a + (p.rx || 0) * (i < 2 || i === 4 || i === 5 ? 1 : 0.4)) - aP * 0.22 * (1 + r[i % 6] * 0.5) - aV * 0.05 * (i & 1 ? 1 : 0.7)) / len + (q - a) * 5 * (1 - (B.air ? 1 : 0)) - w * (B.air ? 1.1 : 4.5)) * h; a += w * h; if (a < lo) { a = lo; w *= -0.25; } else if (a > hi) { a = hi; w *= -0.25; } L[i] = a; L[i + 7] = clamp(w, -16, 16); Tg[I(j, 0)] = a; }
        Tg[I(KNEER, 0)] = clamp(L[6] * 0.8 + 0.2, 0.05, 2.2); lam = 30;
      }
      if (fl > 9) {
        const tt = t * 1.0;
        Tg[I(SHL, 0)] = lerp(Tg[I(SHL, 0)], Math.sin(tt * 11) * 1.4, fl); Tg[I(SHR, 0)] = lerp(Tg[I(SHR, 0)], Math.sin(tt * 11 + 2) * 1.4, fl);
        Tg[I(SHL, 2)] = lerp(Tg[I(SHL, 2)], 1.5 + Math.sin(tt * 9) * 0.6, fl); Tg[I(SHR, 2)] = lerp(Tg[I(SHR, 2)], -1.5 - Math.sin(tt * 9 + 1) * 0.6, fl);
        Tg[I(ELL, 0)] = lerp(Tg[I(ELL, 0)], -0.9 + Math.sin(tt * 13) * 0.6, fl); Tg[I(ELR, 0)] = lerp(Tg[I(ELR, 0)], -0.9 + Math.sin(tt * 12) * 0.6, fl);
        Tg[I(HIPL, 0)] = lerp(Tg[I(HIPL, 0)], Math.sin(tt * 8) * 0.9, fl); Tg[I(HIPR, 0)] = lerp(Tg[I(HIPR, 0)], Math.sin(tt * 8 + 2.5) * 0.9, fl);
        Tg[I(KNEEL, 0)] = lerp(Tg[I(KNEEL, 0)], 0.7 + Math.sin(tt * 10) * 0.5, fl); Tg[I(KNEER, 0)] = lerp(Tg[I(KNEER, 0)], 0.7 + Math.sin(tt * 10 + 1) * 0.5, fl);
        Tg[I(SPINE, 0)] = Math.sin(tt * 6) * 0.3 * fl;
        lam = 20;
      } else if (lam !== 30) lam = 5;
    } else if (st === 'dying') {
      const k = p.dying || 0;
      Tg[I(KNEEL, 0)] = 1.3 * k; Tg[I(KNEER, 0)] = 1.2 * k; Tg[I(HIPL, 0)] = -0.7 * k; Tg[I(HIPR, 0)] = -0.6 * k;
      Tg[I(ANKL, 0)] = -0.5 * k; Tg[I(ANKR, 0)] = -0.5 * k;
      Tg[I(SPINE, 0)] = 0.35 * k * (ai.fallDir > 0 ? 1 : -0.6); Tg[I(HEAD, 0)] = -0.4 * k * (ai.fallDir < 0 ? 1 : -0.5);
      Tg[I(SHL, 2)] = 0.5 + 0.6 * (1 - k); Tg[I(SHR, 2)] = -0.5 - 0.6 * (1 - k); Tg[I(SHL, 0)] = -0.6; Tg[I(SHR, 0)] = -0.4;
      Tg[I(ELL, 0)] = -0.8; Tg[I(ELR, 0)] = -0.9;
      lam = 14;
    } else if (st === 'idle' && ai.idle === 'underCar') { // on the back, feet towards the heading: knees up, both arms at the sump
      const a = Math.sin(t * 2.1), b = Math.sin(t * 0.7);
      Tg[I(HIPL, 0)] = -0.95; Tg[I(KNEEL, 0)] = 1.6; Tg[I(ANKL, 0)] = -0.6; Tg[I(HIPR, 0)] = -0.5 - 0.06 * b; Tg[I(KNEER, 0)] = 0.95 + 0.1 * b; Tg[I(ANKR, 0)] = -0.4; Tg[I(HIPL, 2)] = 0.12; Tg[I(HIPR, 2)] = -0.12;
      Tg[I(SHL, 0)] = -1.35; Tg[I(ELL, 0)] = -0.75; Tg[I(SHL, 1)] = -0.35; Tg[I(SHR, 0)] = -1.3 + 0.1 * a; Tg[I(ELR, 0)] = -0.85 - 0.15 * a; Tg[I(SHR, 1)] = 0.4; Tg[I(HEAD, 0)] = 0.35; Tg[I(HEAD, 1)] = b * 0.2; propR = 'wrench'; gR = 1; lam = 9;
    } else if (st === 'idle' && LYING.has(ai.idle)) {
      const r = p.rnd;
      if (r[2] > 0.5) { Tg[I(SHL, 2)] = 2.5; Tg[I(SHR, 2)] = -2.5; Tg[I(SHL, 0)] = -0.25; Tg[I(SHR, 0)] = -0.25; Tg[I(ELL, 0)] = -2.2; Tg[I(ELR, 0)] = -2.2; Tg[I(SHL, 1)] = 0.6; Tg[I(SHR, 1)] = -0.6; }
      else { Tg[I(SHL, 2)] = 0.22; Tg[I(SHR, 2)] = -0.22; Tg[I(ELL, 0)] = -0.1; Tg[I(ELR, 0)] = -0.1; }
      if (r[3] > 0.45) { Tg[I(HIPR, 0)] = -0.75; Tg[I(KNEER, 0)] = 1.45; Tg[I(ANKR, 0)] = -0.6; }
      Tg[I(HIPL, 2)] = 0.08; Tg[I(HIPR, 2)] = -0.08; Tg[I(ANKL, 0)] = 0.5;
      Tg[I(HEAD, 0)] = -0.25; Tg[I(HEAD, 1)] = Math.sin(t * 0.2) * 0.4;
      lam = 4;
    } else if (st === 'getup') {
      const k = clamp(ai.t / 1.1, 0, 1), s = Math.sin(k * Math.PI);
      Tg[I(HIPL, 0)] = -1.4 * (1 - k) * (ai.gp < 0 ? 1 : 0.3) - 0.5 * s; Tg[I(HIPR, 0)] = -1.2 * (1 - k) - 0.4 * s;
      Tg[I(KNEEL, 0)] = 1.9 * s + 0.4 * (1 - k); Tg[I(KNEER, 0)] = 1.6 * s + 0.4 * (1 - k);
      Tg[I(ANKL, 0)] = -0.6 * s; Tg[I(ANKR, 0)] = -0.6 * s;
      Tg[I(SPINE, 0)] = 0.5 * s; Tg[I(SHL, 0)] = -0.7 * s; Tg[I(SHR, 0)] = -0.7 * s; Tg[I(ELL, 0)] = -0.4; Tg[I(ELR, 0)] = -0.4;
      Tg[I(SHL, 2)] = 0.3; Tg[I(SHR, 2)] = -0.3;
      lam = 12;
    } else if (st === 'dodge') {
      Tg[I(SHL, 0)] = -2.3; Tg[I(SHR, 0)] = -2.3; Tg[I(ELL, 0)] = -0.3; Tg[I(ELR, 0)] = -0.3;
      Tg[I(HIPL, 0)] = -0.5; Tg[I(HIPR, 0)] = 0.3; Tg[I(KNEEL, 0)] = 0.9; Tg[I(KNEER, 0)] = 0.6; Tg[I(SPINE, 0)] = 0.45;
      rootY = p.rootY; lam = 18;
    } else {
      // locomotion or standing
      const sp = p.speed;
      const moving = sp > 0.12 && !(p.seat || st === 'cower' || st === 'idle' && SEATED.has(ai.idle));
      const fight = st === 'fight';
      if (moving) this._walkPose(p, Tg, sp, st === 'flee' && ai.panic);
      if (moving) { lam = 18; const cr = p.look.carry; if (cr && sp < 2.6 && !fight && !p.weaponOut) { carryArm(Tg, cr); if (cr === 'clipboard') propL = cr; else propR = cr; } }
      const run = sp > 2.6;
      if (!moving) {
        // idle body
        const b = Math.sin(t * 1.7);
        const w = Math.sin(t * 0.33 + p.rnd[1] * 6);
        Tg[I(SPINE, 0)] = 0.02 + b * 0.012;
        Tg[I(PELVIS, 2)] = w * 0.035; Tg[I(HIPL, 2)] = -w * 0.035; Tg[I(HIPR, 2)] = -w * 0.035;
        Tg[I(KNEEL, 0)] = Math.max(0, w) * 0.16; Tg[I(KNEER, 0)] = Math.max(0, -w) * 0.16;
        Tg[I(ANKL, 0)] = -Tg[I(KNEEL, 0)] * 0.5; Tg[I(ANKR, 0)] = -Tg[I(KNEER, 0)] * 0.5;
        rootY = -0.008 * Math.abs(w);
        const idle = st === 'idle' ? ai.idle : st === 'cower' ? (ai.handsUp ? 'handsUp' : 'hide') : (st === 'wait' ? (p.rnd[4] > 0.6 ? 'armsCrossed' : 'wait') : (ai.chat ? 'chat' : 'stand'));
        extKey = idle;
        Tg[I(HEAD, 1)] = Math.sin(t * 0.37) * 0.35;
        lam = 7;
        const ext = this._poses?.[idle];
        if (ext) {
          Tg.fill(0);
          const o = ext(p, t, Tg, POSES[idle] === ext ? this : POSE_J, dt) || {};
          if (p.extName !== idle) { p.extName = idle; p.extT = 0; }
          p.extT = (p.extT || 0) + dt;
          // planted poses are followed exactly after a short blend: smoothing them would make the feet slide
          rootY = o.rootY ?? 0; lam = o.lam ?? (o.exact ? 7 + 260 * clamp(p.extT / 0.6, 0, 1) ** 3 : 14);
          rX = o.rootX || 0; rZ = o.rootZ || 0; rYaw = o.rootYaw || 0; propR = o.prop || null; propL = o.propL || null; gL = o.gripL ?? gL; gR = o.gripR ?? gR; follow = !!o.look;
          extPose = true;
        }
      }
      if (fight) {
        const b = Math.sin(t * 7) * 0.02;
        Tg[I(SHL, 0)] = -1.05; Tg[I(SHR, 0)] = -0.95; Tg[I(SHL, 2)] = -0.18; Tg[I(SHR, 2)] = 0.18;
        Tg[I(SHL, 1)] = -0.3; Tg[I(SHR, 1)] = 0.3; Tg[I(ELL, 0)] = -2.05; Tg[I(ELR, 0)] = -2.15;
        Tg[I(SPINE, 0)] = 0.14; Tg[I(HEAD, 0)] = -0.05;
        if (!moving) { Tg[I(HIPL, 0)] = -0.25; Tg[I(HIPR, 0)] = 0.1; Tg[I(KNEEL, 0)] = 0.35; Tg[I(KNEER, 0)] = 0.25; rootY = -0.04 + b; }
        if (ai.punch >= 0) {
          const e = Math.sin(clamp(ai.punch, 0, 1) * Math.PI);
          if (ai.punchSide > 0) { Tg[I(SHR, 0)] = lerp(-0.95, -1.6, e); Tg[I(ELR, 0)] = lerp(-2.15, -0.1, e); Tg[I(SHR, 1)] = lerp(0.3, 0, e); Tg[I(SPINE, 1)] = 0.4 * e; }
          else { Tg[I(SHL, 0)] = lerp(-1.05, -1.6, e); Tg[I(ELL, 0)] = lerp(-2.05, -0.1, e); Tg[I(SHL, 1)] = lerp(-0.3, 0, e); Tg[I(SPINE, 1)] = -0.4 * e; }
          lam = 26;
        }
      }
      // aiming a pistol
      if (p.weaponOut && (st === 'attack' || ai.aim && (p.controller || st === 'warn'))) {
        let pitch = 0;
        const P = this.G.player;
        const tp = st === 'attack' ? (P?.vehicle?.position || P?.position) : (ai.aim?.position || ai.aim);
        if (tp) { const d = Math.hypot(tp.x - p.position.x, tp.z - p.position.z) || 1; pitch = Math.atan2(((tp.y || 0) + 1.1) - (p.groundY + 1.4), d); }
        const rec = ai.recoil * 0.3;
        Tg[I(SHR, 0)] = -1.55 - pitch - rec; Tg[I(SHR, 1)] = 0; Tg[I(SHR, 2)] = 0.12; Tg[I(ELR, 0)] = -0.05 - rec * 0.5;
        Tg[I(SHL, 0)] = -1.35 - pitch; Tg[I(SHL, 2)] = -0.55; Tg[I(SHL, 1)] = -0.2; Tg[I(ELL, 0)] = -0.55;
        Tg[I(SPINE, 1)] = 0.22; Tg[I(HEAD, 1)] = -0.22;
        if (run) { Tg[I(SPINE, 0)] = 0.12; }
        lam = 22;
      }
      // the eyes go to whoever is talking, or to the player when he is close; who talks looks at Daniel and nods with the words
      const P = this.G.player, S = this.speech, mine = S.ped === p, near = p.tier === 2; let rel = 0, seen = false;
      if (P && P.position && !run && !fight && st !== 'attack') {
        const talk = S.on && !mine && !S.hero && S.pos, Q = talk && (p.name || p.look.cast || p.contact || S.pos.distanceToSquared(p.position) < 30) ? S.pos : P.position, dx = Q.x - p.position.x, dz = Q.z - p.position.z, d2 = dx * dx + dz * dz;
        if ((!extPose || follow || mine) && d2 > 0.1 && d2 < (S.on ? 110 : 50) && Math.abs(P.position.y - p.position.y) < 3) {
          rel = wrapAngle(Math.atan2(dx, dz) - p.heading); seen = Math.abs(rel) < 1.9;
          if (seen) { const w = extPose ? 1 - clamp((Math.abs(rel) - 1.2) / 0.7, 0, 1) : 1, k = w * (p.lookW = damp(p.lookW ?? 0, 1, 3, dt)); Tg[I(HEAD, 1)] = lerp(Tg[I(HEAD, 1)], clamp(rel, -1.1, 1.1) * 0.9 - Tg[I(SPINE, 1)] - (extPose ? Tg[I(PELVIS, 1)] + Tg[I(CHEST, 1)] : 0), k); if (d2 < 30) Tg[I(HEAD, 0)] += clamp((p.position.y + 1.62 * p.scale - (Q === S.pos ? Q.y : Q.y + 1.64)) / Math.max(0.8, Math.sqrt(d2)), -0.4, 0.4) * 0.7 * k; }
        } else p.lookW = damp(p.lookW ?? 0, 0, 3, dt);
      }
      if (mine) { Tg[I(HEAD, 0)] += 0.06 * S.open - 0.02; Tg[I(HEAD, 2)] += 0.05 * Math.sin(S.t * 2.1); if (!extPose && !moving) { const g = Math.sin(S.t * 2.6) * 0.5 + 0.5; Tg[I(SHR, 0)] = -0.35 - 0.3 * g; Tg[I(ELR, 0)] = -1.15 - 0.35 * g; Tg[I(SHR, 1)] = 0.25; if (S.mood > 0.4) { Tg[I(SHL, 0)] = -0.3 - 0.25 * (1 - g); Tg[I(ELL, 0)] = -1.1; } } }
      if (near) this._faceOf(p, dt, rel, seen);
      if (ai.flinch > 0) { const f = ai.flinch / 0.3; Tg[I(SPINE, 0)] -= 0.4 * f; Tg[I(HEAD, 0)] -= 0.35 * f; Tg[I(SHL, 2)] += 0.4 * f; Tg[I(SHR, 2)] -= 0.4 * f; lam = 25; }
      if (st !== 'idle' || ai.idle !== 'lounge') { if (!moving || st === 'attack' || fight) rootY += 0; else rootY = p.rootY; }
    }
    if (!extPose || extKey !== p.extName) p.extName = extPose ? p.extName : null;
    // smooth towards target
    const k = 1 - Math.exp(-lam * dt);
    for (let i = 0; i < NJ * 3; i++) A[i] += (Tg[i] - A[i]) * k;
    if (!lying && st !== 'getup' && st !== 'dying') {
      p.rootY = st === 'dodge' ? p.rootY : extPose ? lerp(p.rootY, rootY, k) : damp(p.rootY, rootY, 14, dt);
      const kr = extPose ? k : 1 - Math.exp(-9 * dt);
      p.rootX = lerp(p.rootX, rX, kr); p.rootZ = lerp(p.rootZ, rZ, kr); p.rootYaw = p.rootYaw + wrapAngle(rYaw - p.rootYaw) * kr;
      if (p.speed > 0.12 && !extPose && st !== 'dodge' && st !== 'cower') p.rootY = this._bob;
      // place again with the fresh bob
      p.py = p.groundY + (HIP_H + p.rootY) * p.scale;
    }
    // things in the hands
    const gn = !!(p.weaponOut && p.weapon && p.alive);
    if (p.gunOn !== gn && p.shown) { p.gunOn = gn; this._part(p, 'gun', gn); }
    const bg = !!(p.look.bag && st !== 'fight' && !gn && !p.bodyOn && p.alive && !extPose && !p.seat);
    if (p.bagOn !== bg && p.shown) { p.bagOn = bg; this._part(p, 'bag', bg); }
    const live = p.alive && !p.bodyOn;
    if (st === 'fight') gL = gR = 1; else if (gn) { gR = 1; gL = 0.9; } else if (!extPose) { if (propR) gR = PROP_GRIP[propR] ?? 0.95; if (bg || propL) gL = 0.95; if (p.speed > 2.6) gL = gR = 0.75; }
    if (Math.abs(gL - p.gripL) > 0.04 || Math.abs(gR - p.gripR) > 0.04) { p.gripL = gL; p.gripR = gR; this._grip(p); }
    this._prop(p, live && !gn ? propR : null); this._prop(p, live ? propL : null, true);
  }
  _walkPose(p, Tg, sp, panic) { // the gait tables of the player module: heel, roll over the foot, toes, bent knee
    const PL = this.G.player, run = sp > 2.6, R = clamp((sp - 2.1) / 0.9, 0, 1), fem = p.look.female, k = clamp(sp / 1.4, 0, 1), cad = lerp(lerp(0.55, 1, clamp((sp - 0.3) / 1.1, 0, 1)), 1, R) * (p.look.gH > 1.1 ? 0.9 : 1), pl = p.phase / TAU - 0.25, s = Math.sin(p.phase); let top = -1;
    for (const [H, ph, m] of LEGS) { const g = PL.gait(this._gait, pl + ph, R), th = -(g[0] - 0.06) * cad, kn = Math.max(0.03, g[1]) * lerp(cad, 1, 0.35), an = g[2] * cad - th - kn, f = th + kn + an; Tg[H * 3] = th; Tg[H * 3 + 3] = kn; Tg[H * 3 + 6] = an; Tg[H * 3 + 2] = m * (fem ? -0.005 : 0.025); top = Math.max(top, 0.43 * Math.cos(th) + 0.42 * Math.cos(th + kn) + 0.08 * Math.cos(f) + Math.max(Math.sin(f) * 0.15, -Math.sin(f) * 0.065) - 0.93); }
    const amp = lerp(0.36 * k, 0.62 + clamp((sp - 3) / 4, 0, 1) * 0.28, R), armA = amp * lerp(p.look.jog ? 1 : 0.95, 0.95, R) * (0.8 + p.rnd[1] * 0.4), sa = Math.sin(p.phase - 0.22);
    Tg[SHL * 3] = sa * armA; Tg[SHR * 3] = -sa * armA;
    if (run) { Tg[ELL * 3] = -1.45 - Math.max(0, -sa) * 0.3; Tg[ELR * 3] = -1.45 - Math.max(0, sa) * 0.3; Tg[SHL * 3 + 2] = 0.12; Tg[SHR * 3 + 2] = -0.12; }
    else { Tg[ELL * 3] = -0.22 - k * 0.12 - Math.max(0, -sa) * 0.35 * k; Tg[ELR * 3] = -0.22 - k * 0.12 - Math.max(0, sa) * 0.35 * k; Tg[SHL * 3 + 2] = 0.07; Tg[SHR * 3 + 2] = -0.07; }
    if (p.look.bag && !run) { Tg[SHL * 3] *= 0.3; Tg[ELL * 3] = -0.08; Tg[SHL * 3 + 2] = 0.13; }
    if (panic && run) { // hands over the head while running away
      Tg[SHL * 3] = -0.3 + s * 0.2; Tg[SHR * 3] = -0.3 - s * 0.2; Tg[SHL * 3 + 2] = 2.3; Tg[SHR * 3 + 2] = -2.3; Tg[ELL * 3] = -1.4; Tg[ELR * 3] = -1.4;
    }
    Tg[SPINE * 3] = run ? 0.2 : 0.035;
    Tg[SPINE * 3 + 1] = s * amp * 0.3;
    Tg[PELVIS * 3 + 1] = -s * amp * 0.2; const sway = Math.cos((pl - 0.3) * TAU) * k * (fem ? 0.06 : 0.035); Tg[PELVIS * 3 + 2] = sway; Tg[HIPL * 3 + 2] -= sway; Tg[HIPR * 3 + 2] -= sway; Tg[SPINE * 3 + 2] = -sway * 0.8;
    Tg[HEAD * 3 + 1] = -Tg[SPINE * 3 + 1] * 0.9 - Tg[PELVIS * 3 + 1];
    Tg[HEAD * 3] = run ? -0.12 : 0.0;
    // vertical bob (applied directly, not smoothed)
    this._bob = lerp(top, Math.max(top, -0.05 + 0.038 * Math.cos((pl - 0.425) * 2 * TAU)), R);
  }

  _writeMatrices(p) {
    if (p.slot < 0 || !p.shown) return;
    _eu.set(p.rx, p.ry + p.rootYaw, p.rz, 'YXZ');
    _q.setFromEuler(_eu);
    _sc.set(p.scale, p.scale, p.scale);
    const sh = Math.sin(p.ry), ch = Math.cos(p.ry), ox = p.rootX * p.scale, oz = p.rootZ * p.scale;
    _pv.set(p.px + ox * ch + oz * sh, p.py, p.pz - ox * sh + oz * ch);
    _mg.compose(_pv, _q, _sc);
    const slot = p.slot, J = solveJoints(_mg, p.pose);
    this.people.setBones(slot, J);
    // decals: sunbather towel and pool under corpses
    if (p.lounge && p.state === 'idle' && p.ai.idle === 'lounge') {
      _eu.set(0, p.heading, 0, 'YXZ'); _q.setFromEuler(_eu);
      const h = p.heading, off = -0.12;
      _pv.set(p.px + Math.sin(h) * off, p.groundY + 0.02, p.pz + Math.cos(h) * off);
      _sc.set(1, 1, 1);
      _mg.compose(_pv, _q, _sc); this._flat(this.matMesh, slot, _mg);
    }
    if (!p.alive && p.ai.pool > 0) {
      const e = J[CHEST].elements;
      const r = (0.25 + 0.55 * Math.sqrt(p.ai.pool)) * (1 - (p.sink || 0));
      _pv.set((e[12] + p.px) / 2, p.groundY + 0.012, (e[14] + p.pz) / 2);
      _q.identity(); _sc.set(r * (0.9 + p.rnd[1] * 0.3), 1, r);
      _mg.compose(_pv, _q, _sc); this._flat(this.poolMesh, slot, _mg);
    }
  }

  // ================================================================== audio
  _scream(p, vol = 1, shout = false) {
    const G = this.G, A = G.audio;
    if (!A || !p) return;
    const now = G.time.t;
    if (now - this._lastScream < (shout ? 0.6 : 0.35) || this._screams > 3) return;
    const cam = G.camera.position;
    const dx = p.position.x - cam.x, dz = p.position.z - cam.z, d = Math.hypot(dx, dz);
    if (d > 55) return;
    this._lastScream = now;
    const fem = p.look.female;
    try { if (A.play?.(shout ? 'shout' : 'scream', { position: p.position, volume: vol, pitch: fem ? 1.35 : 1 })) return; } catch (e) { /* fall through */ }
    const ctx = A.ctx;
    if (!ctx || ctx.state !== 'running') return;
    try {
      const dest = A.sfxBus || A.master || ctx.destination;
      const t = ctx.currentTime + 0.01;
      const dur = shout ? rr(0.25, 0.4) : rr(0.55, 1.0);
      const f0 = (fem ? rr(560, 780) : rr(300, 440)) * (shout ? 0.7 : 1);
      const osc = ctx.createOscillator(); osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f0 * 0.82, t);
      osc.frequency.linearRampToValueAtTime(f0 * 1.12, t + 0.1);
      osc.frequency.linearRampToValueAtTime(f0 * (shout ? 0.75 : 0.86), t + dur);
      const lfo = ctx.createOscillator(); lfo.frequency.value = rr(5.5, 8.5);
      const lg = ctx.createGain(); lg.gain.value = f0 * 0.035; lfo.connect(lg); lg.connect(osc.frequency);
      const f1 = ctx.createBiquadFilter(); f1.type = 'bandpass'; f1.frequency.value = fem ? 1050 : 760; f1.Q.value = 4;
      const f2 = ctx.createBiquadFilter(); f2.type = 'bandpass'; f2.frequency.value = fem ? 2700 : 2250; f2.Q.value = 6;
      const g2 = ctx.createGain(); g2.gain.value = 0.55;
      const g = ctx.createGain();
      const peak = Math.max(0.0002, 0.55 * vol * Math.pow(clamp(1 - d / 55, 0, 1), 1.6));
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(peak, t + 0.035);
      g.gain.setValueAtTime(peak, t + dur * 0.55);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
      const e = G.camera.matrixWorld.elements;
      if (pan) pan.pan.value = clamp((dx * e[0] + dz * e[2]) / (d || 1), -1, 1) * 0.8;
      osc.connect(f1); osc.connect(f2); f2.connect(g2); f1.connect(g); g2.connect(g);
      if (pan) { g.connect(pan); pan.connect(dest); } else g.connect(dest);
      osc.start(t); lfo.start(t); osc.stop(t + dur + 0.05); lfo.stop(t + dur + 0.05);
      this._screams++;
      osc.onended = () => {
        this._screams = Math.max(0, this._screams - 1);
        try { osc.disconnect(); lfo.disconnect(); lg.disconnect(); f1.disconnect(); f2.disconnect(); g2.disconnect(); g.disconnect(); pan?.disconnect(); } catch (err) { /* ignore */ }
      };
    } catch (e) { /* audio optional */ }
  }
}
