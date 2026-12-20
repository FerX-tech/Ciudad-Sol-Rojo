// SOL ROJO — Puerto Palmera · World module
// City generation (roads graph, districts, buildings, street furniture), colliders + spatial grid,
// sky dome, day/night cycle, fog, sun with player-following shadows, ocean shader, night lights,
// traffic lights and optional bloom post-processing.
import * as THREE from 'three';
import { makeRng, clamp, lerp, smoothstep, canvasTexture, TAU } from './util.js';

// post-processing modules are requested while the page boots (before the service worker takes control of the page)
// and stay optional: if they fail the game runs without bloom
const POST_MODULES = Promise.all([
  import('three/addons/postprocessing/EffectComposer.js'), import('three/addons/postprocessing/RenderPass.js'),
  import('three/addons/postprocessing/UnrealBloomPass.js'), import('three/addons/postprocessing/OutputPass.js'),
]);
POST_MODULES.catch(() => { /* reported by _makePost */ });

// ---------------------------------------------------------------------------------------------
// Constants & layout
// ---------------------------------------------------------------------------------------------
const HALF = 600;
const SIDEWALK = 4;
const CURB_H = 0.15;
// buildings / signs / big props merge into 400 m chunks (few, cheap draw calls: the whole city is ~35k building
// triangles); ground is one mesh; small props + foliage share one material in 100 m cells with distance tiers
const CHUNK = 400, NCH = 3;
const M_GROUND = 0, M_BUILD = 1, M_PROP = 2, M_FOL = 3, M_SIGN = 4, M_PROPBIG = 5, NMAT = 6;
// small props and foliage (most of the triangles) live in a finer grid so frustum / shadow culling and
// distance LOD work per 100 m cell instead of per 200 m chunk
const FCH = 100, NF = 12;
// fine-cell tiers (concatenated per cell, selected per frame with drawRange): 0 = tiny props / roof clutter (near),
// 1 = detail props + foliage (mid), 2 = low-poly far proxies of palms / trees (far)
const LOD_HI = [140, 235, 560], LOD_LO = [55, 140, 320];
const SHORE_X = 470;
const BOULEVARD_X = 385;
const PROM_X0 = 394, PROM_X1 = 402;
const QUAY_Z = -400; // north of this (z < QUAY_Z, top of the map) the coast is a concrete quay (port)
const WATER_Y = -0.6;
// breakable street furniture: a vehicle closing faster than minSpeed (m/s, normal to the contact) knocks the prop over
// and keeps (1 - speedLoss) of its speed; slower it is solid. half / h = collider half size / height (when not given by
// the placement). veh = collider only seen by vehicles (these props had no collider before: walkers pass as always).
// tall = tips over around its base; otherwise it is thrown and tumbles (rest = resting height of its centre).
const PROP_KINDS = {
  lamp: { minSpeed: 6.0, speedLoss: 0.2, damage: 30, tall: true, half: 0.2, h: 7.5 },
  lampPark: { minSpeed: 4.5, speedLoss: 0.12, damage: 14, tall: true, half: 0.15, h: 3.9, veh: true },
  tree: { minSpeed: 6.0, speedLoss: 0.22, damage: 35, tall: true },
  palm: { minSpeed: 6.5, speedLoss: 0.22, damage: 40, tall: true },
  bench: { minSpeed: 4.0, speedLoss: 0.14, damage: 12, rest: 0.32, h: 0.9, veh: true },
  bin: { minSpeed: 3.5, speedLoss: 0.08, damage: 5, rest: 0.3, half: 0.32, h: 1.0, veh: true },
  hydrant: { minSpeed: 4.5, speedLoss: 0.15, damage: 15, rest: 0.17, half: 0.2, h: 0.8, veh: true, spray: true },
  bollard: { minSpeed: 5.0, speedLoss: 0.2, damage: 20, rest: 0.22, half: 0.24, h: 0.8, veh: true },
  mailbox: { minSpeed: 3.5, speedLoss: 0.06, damage: 4, rest: 0.15, half: 0.22, h: 1.3, veh: true },
};
for (const k in PROP_KINDS) PROP_KINDS[k].kind = k;
const PROP_PIECES_MAX = 6, PROP_LIFE = 22, PROP_FADE = 2.5, PROP_RESPAWN_AFTER = 30, PROP_RESPAWN_DIST = 150;
const _pq = new THREE.Quaternion(), _pq2 = new THREE.Quaternion(), _pAxis = new THREE.Vector3(), _pUp = new THREE.Vector3(0, 1, 0);
const _pSphere = new THREE.Sphere(), _pFrustum = new THREE.Frustum(), _pMat = new THREE.Matrix4();

const XL = [-600, -560, -480, -400, -320, -240, -160, -80, 0, 80, 160, 240, 320, 385];
const ZL = [-600, -560, -480, -400, -320, -240, -160, -80, 0, 80, 160, 240, 320, 400, 480, 560, 600];
const X_W = { '-600': 0, '-560': 20, '-320': 18, '0': 18, '385': 18 };
const Z_W = { '-600': 0, '600': 0, '-560': 20, '560': 20, '-320': 18, '0': 18, '320': 18 };
const widthX = (x) => (X_W[x] !== undefined ? X_W[x] : 12);
const widthZ = (z) => (Z_W[z] !== undefined ? Z_W[z] : 12);
const X_NAMES = {
  '-560': 'Autopista del Oeste', '-480': 'Calle Hibisco', '-400': 'Calle Gaviota', '-320': 'Avenida de los Pinos',
  '-240': 'Calle Caracola', '-160': 'Calle Velero', '-80': 'Calle Ancla', '0': 'Avenida Central', '80': 'Calle Mango',
  '160': 'Calle Sirena', '240': 'Calle Flamenco', '320': 'Calle Coral', '385': 'Bulevar del Mar',
};
const Z_NAMES = {
  '-560': 'Autopista Norte', '-480': 'Calle Grúa', '-400': 'Calle Ostra', '-320': 'Avenida del Puerto', '-240': 'Calle Brisa',
  '-160': 'Calle Delfín', '-80': 'Calle Faro', '0': 'Avenida Libertad', '80': 'Calle Marea', '160': 'Calle Arena',
  '240': 'Calle Tortuga', '320': 'Avenida Altamira', '400': 'Calle Jazmín', '480': 'Calle Mirador', '560': 'Autopista Sur',
};
const MAIN_X = new Set([-560, -320, 0, 385]);
const MAIN_Z = new Set([-560, -320, 0, 320, 560]);

// zones that merge several grid cells (edges inside them are removed from the road graph)
const ZONES = [
  { name: 'port', district: 'port', lx0: -80, lx1: 385, lz0: -560, lz1: -400, rect: [-74, 376, -550, -406], walk: { nx: 1, px: 1, nz: 1, pz: 1 } },
  { name: 'park', district: 'park', lx0: -160, lx1: 0, lz0: 240, lz1: 400, rect: [-154, -9, 246, 394], walk: { nx: 1, px: 1, nz: 1, pz: 1 } },
  { name: 'edgeW', district: 'edge', rect: [-600, -570, -600, 600], walk: { px: 1 } },
  { name: 'edgeN', district: 'edge', rect: [-570, 376, 570, 600], walk: { nz: 1 } },
  { name: 'edgeS', district: 'edge', rect: [-570, 376, -600, -570], walk: { pz: 1 } },
];

// special buildings by grid cell (lower-left line coordinates)
const SPECIALS = [
  { kind: 'safehouse', lx: 240, lz: 80, front: 'nx' },
  { kind: 'hospital', lx: 80, lz: 240, front: 'nz' },
  { kind: 'police', lx: -160, lz: -160, front: 'pz' },
  { kind: 'garage', lx: -240, lz: -400, front: 'pz' },
  { kind: 'spray', lx: 80, lz: -400, front: 'pz' },
  { kind: 'gunshop', lx: -80, lz: -320, front: 'pz' },
  { kind: 'cinema', lx: 240, lz: 240, front: 'px' },
  { kind: 'gas', lx: -320, lz: 160, front: 'px' },
  { kind: 'gas', lx: 160, lz: 400, front: 'nz' },
  { kind: 'rampLot', lx: 80, lz: 400, front: 'nz' },
  { kind: 'rampLot', lx: -400, lz: -480, front: 'pz' },
  { kind: 'motel', lx: -480, lz: 480, front: 'nx' },
  { kind: 'plaza', lx: -80, lz: -80, front: 'pz' },
];

const FACING = { pz: 0, nz: Math.PI, px: Math.PI / 2, nx: -Math.PI / 2 };

// facade styles: atlas tile index, tile size in metres (width, height), bay & floor size
const FS = {
  glassBlue: { tile: 0, tw: 12, th: 14.4, bay: 3, floor: 3.6 },
  glassTeal: { tile: 1, tw: 12, th: 14.4, bay: 3, floor: 3.6 },
  glassBronze: { tile: 2, tw: 12, th: 14.4, bay: 3, floor: 3.6 },
  office: { tile: 3, tw: 12, th: 14.4, bay: 3, floor: 3.6 },
  decoA: { tile: 4, tw: 14, th: 14, bay: 3.5, floor: 3.5 },
  decoB: { tile: 5, tw: 14, th: 14, bay: 3.5, floor: 3.5 },
  apt: { tile: 6, tw: 12.8, th: 12.8, bay: 3.2, floor: 3.2 },
  house: { tile: 7, tw: 12, th: 12, bay: 3, floor: 3 },
  villa: { tile: 8, tw: 16, th: 14, bay: 4, floor: 3.5 },
  brick: { tile: 9, tw: 16, th: 12, bay: 4, floor: 3 },
  shop: { tile: 10, tw: 16, th: 4.5, bay: 4, floor: 4.5 },
  container: { tile: 14, tw: 6, th: 2.6, bay: 6, floor: 2.6 },
  concrete: { tile: 15, tw: 8, th: 8, bay: 2, floor: 3 },
};
const T_ROOF_GRAVEL = 11, T_ROOF_CONC = 12, T_ROOF_TERRA = 13;
// ground atlas tiles
const G_ASPH = 0, G_ROAD = 1, G_MAIN = 2, G_ZEBRA = 3, G_PAVER = 4, G_CURB = 5, G_GRASS = 6, G_SAND = 7,
  G_PLAZA = 8, G_PARK = 9, G_PORT = 10, G_PATH = 11, G_DIRT = 12, G_PROM = 13, G_COURT = 14, G_POOL = 15;

const PAL = {
  deco: ['#f9b4c8', '#a7e8d0', '#fff0a5', '#a9d6f5', '#ffc9a3', '#d9bdf5', '#f7f3ea', '#b5f0e8', '#ffd1dc', '#fde2c0'],
  decoAccent: ['#20a9a3', '#ff5f8f', '#ffb347', '#4d7cff', '#ffffff', '#e84a5f', '#7a4dff'],
  apt: ['#efe2cf', '#e8c9a8', '#f3d9b1', '#dcb8a0', '#cfd8dc', '#f0e6d8', '#e6d0c0', '#c9b79c', '#f2d4c4', '#d9e4d2'],
  house: ['#f2efe6', '#b9d7e8', '#f3e2a9', '#c8e3c1', '#f4c7b8', '#e0d4f0', '#ffffff', '#ffe0c2'],
  roof: ['#c8643c', '#a8553a', '#7d6a5a', '#5f6670', '#b0703f', '#8c4a3a'],
  container: ['#c0392b', '#2e86de', '#e67e22', '#27ae60', '#ecf0f1', '#8e44ad', '#d35400', '#16a085', '#7f8c8d', '#f1c40f', '#1e3799'],
  car: ['#d63031', '#0984e3', '#fdcb6e', '#dfe6e9', '#2d3436', '#00b894', '#e17055', '#6c5ce7'],
  umbrella: [['#ff3d8b', '#ffffff'], ['#2de2e6', '#ffffff'], ['#ffb347', '#ffffff'], ['#ff5f6d', '#ffe66d'], ['#4d7cff', '#ffffff'], ['#00b894', '#ffeaa7']],
  neon: ['#ff3d8b', '#2de2e6', '#ffb347', '#b46bff', '#57ff8a', '#ff5f3a'],
};

const _c = new THREE.Color();
function hexRGB(hex, out) { _c.set(hex); out[0] = _c.r; out[1] = _c.g; out[2] = _c.b; return out; }

// ---------------------------------------------------------------------------------------------
// Geometry accumulator (growable typed arrays). One per (chunk, material).
// ---------------------------------------------------------------------------------------------
class Bucket {
  constructor(spec) {
    this.spec = spec; this.nv = 0; this.ni = 0;
    this.pos = new Float32Array(3 * 2048); this.nor = new Float32Array(3 * 2048); this.col = new Uint8Array(3 * 2048);
    if (spec.uv) this.uv = new Float32Array(2 * 2048);
    if (spec.tile) this.tile = new Float32Array(2048);
    if (spec.sway) this.sway = new Float32Array(2048);
    this.idx = new Uint32Array(4096);
    this.r = 255; this.g = 255; this.b = 255; this.t = 0; this.s = 0;
  }
  color(hex) { _c.set(hex); this.r = Math.round(_c.r * 255); this.g = Math.round(_c.g * 255); this.b = Math.round(_c.b * 255); return this; }
  rgb(r, g, b) { this.r = Math.round(clamp(r, 0, 1) * 255); this.g = Math.round(clamp(g, 0, 1) * 255); this.b = Math.round(clamp(b, 0, 1) * 255); return this; }
  _growV() {
    const n = this.pos.length / 3 * 2;
    const g = (a, k) => { const b = new a.constructor(n * k); b.set(a); return b; };
    this.pos = g(this.pos, 3); this.nor = g(this.nor, 3); this.col = g(this.col, 3);
    if (this.uv) this.uv = g(this.uv, 2);
    if (this.tile) this.tile = g(this.tile, 1);
    if (this.sway) this.sway = g(this.sway, 1);
  }
  _growI() { const b = new Uint32Array(this.idx.length * 2); b.set(this.idx); this.idx = b; }
  v(x, y, z, nx, ny, nz, u = 0, w = 0) {
    if (this.nv * 3 + 3 > this.pos.length) this._growV();
    const i = this.nv, i3 = i * 3;
    this.pos[i3] = x; this.pos[i3 + 1] = y; this.pos[i3 + 2] = z;
    this.nor[i3] = nx; this.nor[i3 + 1] = ny; this.nor[i3 + 2] = nz;
    this.col[i3] = this.r; this.col[i3 + 1] = this.g; this.col[i3 + 2] = this.b;
    if (this.uv) { this.uv[i * 2] = u; this.uv[i * 2 + 1] = w; }
    if (this.tile) this.tile[i] = this.t;
    if (this.sway) this.sway[i] = this.s;
    this.nv++;
    return i;
  }
  tri(a, b, c) {
    if (this.ni + 3 > this.idx.length) this._growI();
    this.idx[this.ni++] = a; this.idx[this.ni++] = b; this.idx[this.ni++] = c;
  }
  // quad a(bl) b(br) c(tr) d(tl), counter-clockwise seen from the front. uv per corner
  quad(ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz, u0 = 0, v0 = 0, u1 = 1, v1 = 1) {
    const ex = bx - ax, ey = by - ay, ez = bz - az, fx = dx - ax, fy = dy - ay, fz = dz - az;
    let nx = ey * fz - ez * fy, ny = ez * fx - ex * fz, nz = ex * fy - ey * fx;
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    const i = this.v(ax, ay, az, nx, ny, nz, u0, v0);
    this.v(bx, by, bz, nx, ny, nz, u1, v0);
    this.v(cx, cy, cz, nx, ny, nz, u1, v1);
    this.v(dx, dy, dz, nx, ny, nz, u0, v1);
    this.tri(i, i + 1, i + 2); this.tri(i, i + 2, i + 3);
  }
  // horizontal quad facing up (or down) covering x0..x1, z0..z1 at height y, uv = world / scale
  hquad(x0, z0, x1, z1, y, scale = 1, down = false, uo = 0, vo = 0) {
    const u0 = x0 / scale + uo, u1 = x1 / scale + uo, w0 = -z1 / scale + vo, w1 = -z0 / scale + vo;
    if (!down) this.quad(x0, y, z1, x1, y, z1, x1, y, z0, x0, y, z0, u0, w0, u1, w1);
    else this.quad(x0, y, z0, x1, y, z0, x1, y, z1, x0, y, z1, u0, w1, u1, w0);
  }
  // axis aligned box with flat shading (no uv semantics) — for props
  box(x0, y0, z0, x1, y1, z1, bottom = false) {
    this.quad(x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1);
    this.quad(x1, y0, z0, x0, y0, z0, x0, y1, z0, x1, y1, z0);
    this.quad(x1, y0, z1, x1, y0, z0, x1, y1, z0, x1, y1, z1);
    this.quad(x0, y0, z0, x0, y0, z1, x0, y1, z1, x0, y1, z0);
    this.quad(x0, y1, z1, x1, y1, z1, x1, y1, z0, x0, y1, z0);
    if (bottom) this.quad(x0, y0, z0, x1, y0, z0, x1, y0, z1, x0, y0, z1);
  }
  // rotated box: centre (cx, cy=bottom, cz), half sizes, rotation about Y
  rbox(cx, y0, cz, hx, h, hz, rot) {
    const c = Math.cos(rot), s = Math.sin(rot);
    // local (lx, lz) -> world: x = cx + lx*c + lz*s ; z = cz - lx*s + lz*c   (heading convention rotation)
    const P = (lx, lz) => [cx + lx * c + lz * s, cz - lx * s + lz * c];
    const a = P(-hx, hz), b = P(hx, hz), d = P(hx, -hz), e = P(-hx, -hz);
    const y1 = y0 + h;
    this.quad(a[0], y0, a[1], b[0], y0, b[1], b[0], y1, b[1], a[0], y1, a[1]);
    this.quad(d[0], y0, d[1], e[0], y0, e[1], e[0], y1, e[1], d[0], y1, d[1]);
    this.quad(b[0], y0, b[1], d[0], y0, d[1], d[0], y1, d[1], b[0], y1, b[1]);
    this.quad(e[0], y0, e[1], a[0], y0, a[1], a[0], y1, a[1], e[0], y1, e[1]);
    this.quad(a[0], y1, a[1], b[0], y1, b[1], d[0], y1, d[1], e[0], y1, e[1]);
  }
  build() {
    if (!this.nv) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos.slice(0, this.nv * 3), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(this.nor.slice(0, this.nv * 3), 3));
    g.setAttribute('color', new THREE.BufferAttribute(this.col.slice(0, this.nv * 3), 3, true));
    if (this.uv) g.setAttribute('uv', new THREE.BufferAttribute(this.uv.slice(0, this.nv * 2), 2));
    if (this.tile) g.setAttribute('aTile', new THREE.BufferAttribute(this.tile.slice(0, this.nv), 1));
    if (this.sway) g.setAttribute('aSway', new THREE.BufferAttribute(this.sway.slice(0, this.nv), 1));
    g.setIndex(new THREE.BufferAttribute(this.idx.slice(0, this.ni), 1));
    g.computeBoundingSphere(); g.computeBoundingBox();
    return g;
  }
}

// Template = small reusable mesh (vertex colours, optional sway) appended many times with a transform
class Template {
  constructor() { this.p = []; this.n = []; this.c = []; this.s = []; this.i = []; }
  add(geom, matrix, hex, sway = 0, swayFn = null) {
    const g = geom.index ? geom : geom;
    const m = matrix || new THREE.Matrix4();
    const nm = new THREE.Matrix3().getNormalMatrix(m);
    const pa = g.attributes.position, na = g.attributes.normal;
    const base = this.p.length / 3;
    const v = new THREE.Vector3(), nv = new THREE.Vector3();
    const col = typeof hex === 'function' ? null : new THREE.Color(hex);
    for (let k = 0; k < pa.count; k++) {
      v.fromBufferAttribute(pa, k).applyMatrix4(m);
      nv.fromBufferAttribute(na, k).applyMatrix3(nm).normalize();
      this.p.push(v.x, v.y, v.z); this.n.push(nv.x, nv.y, nv.z);
      const cc = col || new THREE.Color(hex(k, v));
      this.c.push(cc.r, cc.g, cc.b);
      this.s.push(swayFn ? swayFn(v) : sway);
    }
    if (g.index) for (let k = 0; k < g.index.count; k++) this.i.push(base + g.index.getX(k));
    else for (let k = 0; k < pa.count; k++) this.i.push(base + k);
    geom.dispose?.();
    return this;
  }
  // raw triangle-strip leaf etc: verts [[x,y,z],...], tris [[a,b,c]...]
  raw(verts, tris, hexFn, swayFn) {
    const base = this.p.length / 3;
    const nrm = verts.map(() => [0, 0, 0]);
    for (const [a, b, c] of tris) {
      const A = verts[a], B = verts[b], C = verts[c];
      const ex = B[0] - A[0], ey = B[1] - A[1], ez = B[2] - A[2], fx = C[0] - A[0], fy = C[1] - A[1], fz = C[2] - A[2];
      const nx = ey * fz - ez * fy, ny = ez * fx - ex * fz, nz = ex * fy - ey * fx;
      for (const k of [a, b, c]) { nrm[k][0] += nx; nrm[k][1] += ny; nrm[k][2] += nz; }
    }
    verts.forEach((P, k) => {
      const N = nrm[k]; const l = Math.hypot(N[0], N[1], N[2]) || 1;
      this.p.push(P[0], P[1], P[2]); this.n.push(N[0] / l, N[1] / l, N[2] / l);
      const cc = new THREE.Color(hexFn(k, P)); this.c.push(cc.r, cc.g, cc.b);
      this.s.push(swayFn ? swayFn(P) : 0);
    });
    for (const [a, b, c] of tris) this.i.push(base + a, base + b, base + c);
    return this;
  }
}
const M4 = (x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) =>
  new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));

function appendTemplate(B, T, x, y, z, rot = 0, sc = 1, tint = null) {
  const c = Math.cos(rot), s = Math.sin(rot);
  const n = T.p.length / 3;
  const base = B.nv;
  const tr = tint ? tint[0] : 1, tg = tint ? tint[1] : 1, tb = tint ? tint[2] : 1;
  for (let k = 0; k < n; k++) {
    const px = T.p[k * 3] * sc, py = T.p[k * 3 + 1] * sc, pz = T.p[k * 3 + 2] * sc;
    const nx = T.n[k * 3], ny = T.n[k * 3 + 1], nz = T.n[k * 3 + 2];
    // rotation by heading 'rot' (local +z -> (sin rot, cos rot))
    B.r = Math.round(T.c[k * 3] * tr * 255); B.g = Math.round(T.c[k * 3 + 1] * tg * 255); B.b = Math.round(T.c[k * 3 + 2] * tb * 255);
    if (B.sway) B.s = T.s[k];
    B.v(x + px * c + pz * s, y + py, z - px * s + pz * c, nx * c + nz * s, ny, -nx * s + nz * c);
  }
  for (let k = 0; k < T.i.length; k += 3) B.tri(base + T.i[k], base + T.i[k + 1], base + T.i[k + 2]);
}

// concatenate buckets with the fine-cell layout (position, normal, colour, sway) into a single geometry, e.g. the tiers
// of one cell; userData.ranges = index end of each input bucket (tiers [0, 1, 2] -> setDrawRange)
function concatBuckets(tiers) {
  let nv = 0, ni = 0;
  for (const b of tiers) if (b) { nv += b.nv; ni += b.ni; }
  if (!ni) return null;
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), col = new Uint8Array(nv * 3), sw = new Float32Array(nv);
  const idx = new Uint32Array(ni), ranges = tiers.map(() => 0);
  let ov = 0, oi = 0;
  tiers.forEach((b, t) => {
    if (b && b.ni) {
      pos.set(b.pos.subarray(0, b.nv * 3), ov * 3); nor.set(b.nor.subarray(0, b.nv * 3), ov * 3); col.set(b.col.subarray(0, b.nv * 3), ov * 3);
      sw.set(b.sway.subarray(0, b.nv), ov);
      for (let k = 0; k < b.ni; k++) idx[oi + k] = b.idx[k] + ov;
      if (b._brk) (b._geo || (b._geo = [])).push([null, ov]); // geometry filled in below (breakable props)
      ov += b.nv; oi += b.ni;
    }
    ranges[t] = oi;
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3, true));
  g.setAttribute('aSway', new THREE.BufferAttribute(sw, 1));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.computeBoundingSphere(); g.computeBoundingBox();
  g.userData.ranges = ranges;
  for (const b of tiers) if (b && b._geo) for (const e of b._geo) if (!e[0]) e[0] = g;
  return g;
}

// ---------------------------------------------------------------------------------------------
// Procedural textures
// ---------------------------------------------------------------------------------------------
function mkCanvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
let LOWQ = false; // low quality: half-size atlases
function toTex(c, srgb = true, mip = true, aniso = 4) {
  if (LOWQ && c.width >= 2048) { const h = mkCanvas(c.width / 2, c.height / 2); h.getContext('2d').drawImage(c, 0, 0, h.width, h.height); c = h; aniso = Math.min(aniso, 2); }
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = aniso; t.generateMipmaps = mip;
  t.minFilter = mip ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
  return t;
}
function noise(ctx, x, y, w, h, n, colors, rng, smin = 1, smax = 3) {
  for (let i = 0; i < n; i++) {
    ctx.fillStyle = colors[(rng() * colors.length) | 0];
    const s = smin + rng() * (smax - smin);
    ctx.fillRect(x + rng() * w, y + rng() * h, s, s);
  }
}
const FONT = (px, w = '') => `${w} ${px}px Anton, Impact, "Arial Black", "Helvetica Neue", Arial, sans-serif`;
const FONT2 = (px, w = '700') => `${w} ${px}px "Barlow Condensed", "Arial Narrow", Arial, sans-serif`;

// Facade atlas: map (2048), emissive (1024), rm (1024: R=light threshold, G=roughness, B=glass mask)
function makeFacadeAtlas() {
  const S = 512;
  const mc = mkCanvas(2048, 2048), ec = mkCanvas(1024, 1024), rc = mkCanvas(1024, 1024);
  const m = mc.getContext('2d'), e = ec.getContext('2d'), r = rc.getContext('2d');
  e.scale(0.5, 0.5); r.scale(0.5, 0.5);
  e.fillStyle = '#000'; e.fillRect(0, 0, 2048, 2048);
  r.fillStyle = 'rgb(255,217,0)'; r.fillRect(0, 0, 2048, 2048);
  const rm = (th, rough, glass) => `rgb(${th | 0},${(rough * 255) | 0},${(glass * 255) | 0})`;
  const R = (x, y, w, h, cm, ce, cr) => {
    if (cm) { m.fillStyle = cm; m.fillRect(x, y, w, h); }
    if (ce) { e.fillStyle = ce; e.fillRect(x, y, w, h); }
    if (cr) { r.fillStyle = cr; r.fillRect(x, y, w, h); }
  };
  const lit = ['#ffd08a', '#ffe4b5', '#fff1d6', '#cfe6ff', '#ffc070', '#bfe0ff', '#ffdca0'];
  const tiles = [];
  for (let t = 0; t < 16; t++) tiles.push([(t % 4) * S, Math.floor(t / 4) * S]);
  const clip = (ox, oy) => { for (const c of [m, e, r]) { c.save(); c.beginPath(); c.rect(ox, oy, S, S); c.clip(); } };
  const unclip = () => { m.restore(); e.restore(); r.restore(); };
  const winLight = (rng, x, y, w, h, darkP = 0.2, warm = true) => {
    const dark = rng() < darkP;
    const th = dark ? 255 : 10 + rng() * 235;
    const col = warm ? lit[(rng() * lit.length) | 0] : lit[3 + ((rng() * 3) | 0)];
    if (!dark) {
      e.fillStyle = col; e.fillRect(x, y, w, h);
      // interior variation: darker lower part / blinds
      const blind = rng();
      if (blind < 0.4) { e.fillStyle = 'rgba(0,0,0,0.45)'; e.fillRect(x, y, w, h * (0.2 + rng() * 0.5)); }
      else if (blind < 0.6) { e.fillStyle = 'rgba(0,0,0,0.3)'; for (let k = 0; k < h; k += 6) e.fillRect(x, y + k, w, 2); }
    } else rng(), rng();
    return th;
  };

  // glass curtain walls 0,1,2
  const glassDefs = [
    { top: '#9cc8ea', bot: '#24527c', frame: '#a9b8c6', span: '#3d5a75' },
    { top: '#a8efe2', bot: '#14605c', frame: '#e8f0ee', span: '#2b6e68' },
    { top: '#f0d2a0', bot: '#4a3420', frame: '#3b3633', span: '#5a4532' },
  ];
  glassDefs.forEach((gd, t) => {
    const [ox, oy] = tiles[t]; const rng = makeRng(100 + t);
    clip(ox, oy);
    R(ox, oy, S, S, gd.frame, '#000', rm(255, 0.35, 0.3));
    for (let fy = 0; fy < 4; fy++) for (let bx = 0; bx < 4; bx++) {
      const x = ox + bx * 128 + 3, y = oy + fy * 128 + 3, w = 122, h = 100;
      const g = m.createLinearGradient(x, y, x + 40, y + h);
      g.addColorStop(0, gd.top); g.addColorStop(1, gd.bot);
      m.fillStyle = g; m.fillRect(x, y, w, h);
      m.fillStyle = 'rgba(255,255,255,0.10)';
      m.beginPath(); m.moveTo(x + 20 + rng() * 30, y); m.lineTo(x + 60 + rng() * 30, y); m.lineTo(x + 10, y + h); m.lineTo(x - 20, y + h); m.fill();
      m.fillStyle = gd.span; m.fillRect(x - 3, y + h, w + 6, 22);
      m.fillStyle = 'rgba(0,0,0,0.25)'; m.fillRect(x - 3, y + h, w + 6, 3);
      m.fillStyle = gd.frame; m.fillRect(x + 60, y, 3, h);
      const th = winLight(rng, x, y, w, h, 0.18, t !== 0);
      r.fillStyle = rm(th, 0.08, 1); r.fillRect(x, y, w, h);
      r.fillStyle = rm(255, 0.3, 0.55); r.fillRect(x - 3, y + h, w + 6, 22);
    }
    unclip();
  });

  // 3: office ribbon windows
  {
    const [ox, oy] = tiles[3]; const rng = makeRng(203); clip(ox, oy);
    R(ox, oy, S, S, '#e4e1da', '#000', rm(255, 0.8, 0));
    noise(m, ox, oy, S, S, 1500, ['#d6d2ca', '#ecebe6', '#cfcac0'], rng);
    for (let fy = 0; fy < 4; fy++) {
      const y = oy + fy * 128 + 34;
      for (let k = 0; k < 8; k++) {
        const x = ox + k * 64;
        const g = m.createLinearGradient(0, y, 0, y + 60); g.addColorStop(0, '#7f9fb6'); g.addColorStop(1, '#2a3e52');
        m.fillStyle = g; m.fillRect(x, y, 64, 60);
        const th = winLight(rng, x + 2, y, 60, 60, 0.25, false);
        r.fillStyle = rm(th, 0.1, 0.9); r.fillRect(x, y, 64, 60);
        m.fillStyle = '#555c63'; m.fillRect(x, y, 3, 60);
      }
      m.fillStyle = 'rgba(0,0,0,0.2)'; m.fillRect(ox, y + 60, S, 4);
    }
    unclip();
  }

  // 4: art-deco A (tinted by vertex colour)
  {
    const [ox, oy] = tiles[4]; const rng = makeRng(204); clip(ox, oy);
    R(ox, oy, S, S, '#f3efe8', '#000', rm(255, 0.9, 0));
    noise(m, ox, oy, S, S, 900, ['#ebe6dd', '#f8f5f0'], rng);
    for (let bx = 0; bx < 4; bx++) {
      m.fillStyle = '#fbf9f6'; m.fillRect(ox + bx * 128, oy, 14, S);
      m.fillStyle = 'rgba(0,0,0,0.10)'; m.fillRect(ox + bx * 128 + 14, oy, 4, S);
    }
    for (let fy = 0; fy < 4; fy++) {
      m.fillStyle = 'rgba(0,0,0,0.12)'; m.fillRect(ox, oy + fy * 128 + 124, S, 4);
      for (let bx = 0; bx < 4; bx++) {
        const x = ox + bx * 128 + 30, y = oy + fy * 128 + 30, w = 72, h = 78;
        m.fillStyle = '#ffffff'; m.fillRect(x - 6, y - 6, w + 12, h + 12);
        const g = m.createLinearGradient(x, y, x, y + h); g.addColorStop(0, '#5b9aa6'); g.addColorStop(1, '#1d3d47');
        m.fillStyle = g; m.fillRect(x, y, w, h);
        m.fillStyle = '#ffffff'; m.fillRect(x + w / 2 - 2, y, 4, h); m.fillRect(x, y + 30, w, 3);
        m.fillStyle = '#fdfcfa'; m.fillRect(x - 12, y - 18, w + 24, 9);
        m.fillStyle = 'rgba(0,0,0,0.22)'; m.fillRect(x - 10, y - 9, w + 20, 6);
        const th = winLight(rng, x, y, w, h, 0.3);
        r.fillStyle = rm(th, 0.15, 0.8); r.fillRect(x, y, w, h);
      }
    }
    unclip();
  }

  // 5: streamline deco B (portholes + speed lines)
  {
    const [ox, oy] = tiles[5]; const rng = makeRng(205); clip(ox, oy);
    R(ox, oy, S, S, '#f5f1ea', '#000', rm(255, 0.9, 0));
    noise(m, ox, oy, S, S, 900, ['#ede8de', '#faf8f3'], rng);
    for (let fy = 0; fy < 4; fy++) {
      const y0 = oy + fy * 128;
      m.fillStyle = 'rgba(0,0,0,0.13)';
      for (let k = 0; k < 3; k++) m.fillRect(ox, y0 + 104 + k * 7, S, 3);
      for (let bx = 0; bx < 4; bx++) {
        const cx = ox + bx * 128 + 64, cy = y0 + 54;
        if ((bx + fy) % 3 === 1) {
          m.fillStyle = '#ffffff'; m.beginPath(); m.arc(cx, cy, 34, 0, TAU); m.fill();
          const g = m.createRadialGradient(cx - 8, cy - 8, 4, cx, cy, 30); g.addColorStop(0, '#7fc2cc'); g.addColorStop(1, '#1b3a44');
          m.fillStyle = g; m.beginPath(); m.arc(cx, cy, 28, 0, TAU); m.fill();
          const th = winLight(rng, cx - 20, cy - 20, 40, 40, 0.35);
          r.fillStyle = rm(th, 0.15, 0.8); r.beginPath(); r.arc(cx, cy, 28, 0, TAU); r.fill();
          if (e.fillStyle !== '#000000') { /* circle already rect-lit, fine */ }
        } else {
          const x = cx - 48, y = cy - 34, w = 96, h = 62;
          m.fillStyle = '#ffffff'; m.fillRect(x - 5, y - 5, w + 10, h + 10);
          const g = m.createLinearGradient(x, y, x, y + h); g.addColorStop(0, '#6aa9b4'); g.addColorStop(1, '#1d3d47');
          m.fillStyle = g; m.fillRect(x, y, w, h);
          m.fillStyle = '#fff'; for (let k = 1; k < 3; k++) m.fillRect(x + (w * k) / 3 - 1, y, 3, h);
          const th = winLight(rng, x, y, w, h, 0.3);
          r.fillStyle = rm(th, 0.15, 0.8); r.fillRect(x, y, w, h);
        }
      }
    }
    unclip();
  }

  // 6: stucco apartments with shutters and balconies
  {
    const [ox, oy] = tiles[6]; const rng = makeRng(206); clip(ox, oy);
    R(ox, oy, S, S, '#f1ebe2', '#000', rm(255, 0.95, 0));
    noise(m, ox, oy, S, S, 2500, ['#e7dfd3', '#f8f3ec', '#e2d9cc'], rng);
    const shut = ['#3f7d5a', '#6b4a2f', '#3e6a8e', '#a3443a', '#d9d3c4'];
    for (let fy = 0; fy < 4; fy++) for (let bx = 0; bx < 4; bx++) {
      const x = ox + bx * 128 + 36, y = oy + fy * 128 + 22, w = 56, h = 76;
      m.fillStyle = '#d8cfc2'; m.fillRect(x - 4, y - 4, w + 8, h + 8);
      const g = m.createLinearGradient(x, y, x, y + h); g.addColorStop(0, '#4e6f80'); g.addColorStop(1, '#1f2c35');
      m.fillStyle = g; m.fillRect(x, y, w, h);
      const sc = shut[(rng() * shut.length) | 0]; const open = rng() < 0.6;
      m.fillStyle = sc;
      if (open) { m.fillRect(x - 22, y, 18, h); m.fillRect(x + w + 4, y, 18, h); }
      else { m.fillRect(x, y, w, h); }
      m.fillStyle = 'rgba(0,0,0,0.25)';
      for (let k = 0; k < h; k += 7) { if (open) { m.fillRect(x - 22, y + k, 18, 2); m.fillRect(x + w + 4, y + k, 18, 2); } else m.fillRect(x, y + k, w, 2); }
      const th = open ? winLight(rng, x, y, w, h, 0.3) : (rng(), rng(), rng(), rng(), 255);
      r.fillStyle = rm(th, 0.2, open ? 0.6 : 0); r.fillRect(x, y, w, h);
      if ((fy + bx) % 2 === 0) { // balcony
        m.fillStyle = '#cfc6b8'; m.fillRect(x - 26, y + h + 2, w + 52, 8);
        m.fillStyle = 'rgba(0,0,0,0.3)'; m.fillRect(x - 26, y + h + 10, w + 52, 5);
        m.fillStyle = '#2b2b2b'; m.fillRect(x - 26, y + h - 28, w + 52, 3);
        for (let k = 0; k <= w + 52; k += 8) m.fillRect(x - 26 + k, y + h - 28, 2, 30);
      } else if (rng() < 0.4) { m.fillStyle = '#dcdcdc'; m.fillRect(x + 8, y + h + 6, 34, 18); m.fillStyle = '#9a9a9a'; m.fillRect(x + 12, y + h + 10, 14, 10); }
    }
    unclip();
  }

  // 7: house siding
  {
    const [ox, oy] = tiles[7]; const rng = makeRng(207); clip(ox, oy);
    R(ox, oy, S, S, '#f4f1ea', '#000', rm(255, 0.85, 0));
    for (let y = 0; y < S; y += 9) { m.fillStyle = 'rgba(0,0,0,0.09)'; m.fillRect(ox, oy + y + 7, S, 2); m.fillStyle = 'rgba(255,255,255,0.5)'; m.fillRect(ox, oy + y, S, 1); }
    for (let fy = 0; fy < 4; fy++) for (let bx = 0; bx < 4; bx++) {
      if (rng() < 0.3) { rng(); rng(); rng(); continue; }
      const x = ox + bx * 128 + 38, y = oy + fy * 128 + 28, w = 52, h = 64;
      m.fillStyle = '#ffffff'; m.fillRect(x - 7, y - 7, w + 14, h + 16);
      const g = m.createLinearGradient(x, y, x, y + h); g.addColorStop(0, '#89aabb'); g.addColorStop(1, '#2b3c48');
      m.fillStyle = g; m.fillRect(x, y, w, h);
      m.fillStyle = '#fff'; m.fillRect(x + w / 2 - 2, y, 4, h); m.fillRect(x, y + h / 2 - 2, w, 4);
      const th = winLight(rng, x, y, w, h, 0.35);
      r.fillStyle = rm(th, 0.15, 0.7); r.fillRect(x, y, w, h);
      if (fy % 4 === 3 && bx === 1) { // front door on ground floor
        m.fillStyle = '#7a4b2a'; m.fillRect(ox + bx * 128 + 40, oy + fy * 128 + 30, 46, 98);
      }
    }
    unclip();
  }

  // 8: modern villa
  {
    const [ox, oy] = tiles[8]; const rng = makeRng(208); clip(ox, oy);
    R(ox, oy, S, S, '#f8f6f1', '#000', rm(255, 0.8, 0));
    for (let fy = 0; fy < 4; fy++) {
      m.fillStyle = 'rgba(0,0,0,0.12)'; m.fillRect(ox, oy + fy * 128 + 120, S, 8);
      for (let bx = 0; bx < 4; bx++) {
        const x = ox + bx * 128, y = oy + fy * 128;
        const kind = (bx + fy * 3) % 4;
        if (kind === 0 || kind === 2) {
          const g = m.createLinearGradient(x, y, x + 60, y + 118); g.addColorStop(0, '#a9cbe0'); g.addColorStop(1, '#22343f');
          m.fillStyle = g; m.fillRect(x + 6, y + 6, 116, 110);
          m.fillStyle = '#2a2a2a'; m.fillRect(x + 62, y + 6, 3, 110);
          const th = winLight(rng, x + 6, y + 6, 116, 110, 0.4);
          r.fillStyle = rm(th, 0.06, 1); r.fillRect(x + 6, y + 6, 116, 110);
        } else if (kind === 1) {
          m.fillStyle = '#a77445'; m.fillRect(x + 6, y + 6, 116, 110);
          m.fillStyle = 'rgba(0,0,0,0.25)'; for (let k = 0; k < 116; k += 9) m.fillRect(x + 6 + k, y + 6, 3, 110);
          rng(); rng(); rng();
        } else { rng(); rng(); rng(); }
      }
    }
    unclip();
  }

  // 9: brick warehouse (one repetition = whole wall)
  {
    const [ox, oy] = tiles[9]; const rng = makeRng(209); clip(ox, oy);
    R(ox, oy, S, S, '#8e4b36', '#000', rm(255, 0.95, 0));
    for (let y = 0; y < S; y += 12) for (let x = ((y / 12) % 2) * 14 - 14; x < S; x += 28) {
      const v = rng(); m.fillStyle = v < 0.3 ? '#9c5640' : v < 0.6 ? '#7f4230' : '#8a4a35';
      m.fillRect(ox + x + 1, oy + y + 1, 26, 10);
    }
    m.fillStyle = '#d8d2c6'; m.fillRect(ox, oy + 20, S, 10);
    for (let k = 0; k < 8; k++) {
      const x = ox + 12 + k * 63, y = oy + 50;
      m.fillStyle = '#e3ded3'; m.fillRect(x - 3, y - 3, 46, 56);
      m.fillStyle = '#2f3b44'; m.fillRect(x, y, 40, 50);
      m.fillStyle = '#e3ded3'; m.fillRect(x + 19, y, 2, 50); m.fillRect(x, y + 24, 40, 2);
      const th = winLight(rng, x, y, 40, 50, 0.5);
      r.fillStyle = rm(th, 0.2, 0.6); r.fillRect(x, y, 40, 50);
    }
    for (const dx of [40, 290]) {
      m.fillStyle = '#6e7378'; m.fillRect(ox + dx, oy + 300, 170, 212);
      for (let k = 0; k < 212; k += 8) { m.fillStyle = k % 16 ? '#80858a' : '#5d6267'; m.fillRect(ox + dx, oy + 300 + k, 170, 4); }
      m.fillStyle = '#f1c40f'; m.fillRect(ox + dx - 6, oy + 294, 182, 6);
    }
    m.fillStyle = '#3d4a55'; m.fillRect(ox + 230, oy + 400, 40, 112);
    e.fillStyle = '#ffcf80'; e.fillRect(ox + 236, oy + 380, 28, 10);
    r.fillStyle = rm(0, 0.5, 0); r.fillRect(ox + 236, oy + 380, 28, 10);
    unclip();
  }

  // 10: shop fronts — legacy tile: the facade shader now draws every shop from the shop atlas (makeShopAtlas)
  {
    const [ox, oy] = tiles[10]; const rng = makeRng(210); clip(ox, oy);
    R(ox, oy, S, S, '#d9d4cc', '#000', rm(255, 0.8, 0));
    const signs = ['#ff3d8b', '#2de2e6', '#ffb347', '#20a9a3', '#e84a5f', '#4d7cff', '#ffe066', '#57c46b'];
    for (let k = 0; k < 4; k++) {
      const x = ox + k * 128;
      const sc = signs[(rng() * signs.length) | 0];
      m.fillStyle = sc; m.fillRect(x + 4, oy + 20, 120, 80);
      m.fillStyle = 'rgba(255,255,255,0.85)';
      for (let j = 0; j < 4 + rng() * 3; j++) m.fillRect(x + 16 + j * 16, oy + 48, 10, 24);
      m.fillStyle = '#2b2b2b'; m.fillRect(x, oy + 104, 128, 10);
      const g = m.createLinearGradient(x, oy + 120, x, oy + 470); g.addColorStop(0, '#5d7f8f'); g.addColorStop(1, '#25343c');
      m.fillStyle = g; m.fillRect(x + 6, oy + 120, 116, 350);
      // interior silhouettes
      m.fillStyle = 'rgba(0,0,0,0.35)';
      for (let j = 0; j < 3; j++) m.fillRect(x + 12, oy + 220 + j * 80, 104, 8);
      const door = rng() < 0.6;
      if (door) { m.fillStyle = '#1c262c'; m.fillRect(x + 76, oy + 230, 40, 240); m.fillStyle = '#c0c0c0'; m.fillRect(x + 80, oy + 340, 4, 30); }
      m.fillStyle = '#3a3a3a'; m.fillRect(x, oy + 470, 128, 42);
      m.fillStyle = '#d9d4cc'; m.fillRect(x, oy + 114, 6, 360); m.fillRect(x + 122, oy + 114, 6, 360);
      // night interior (emissive): dim warm room, brighter pools under ceiling lights, dark shelves /
      // mannequin silhouettes, counter; the saturated sign strip is the only part bright enough to bloom
      const kind = k % 4;
      const roomA = ['#7a5434', '#6e5a3e', '#5a4a52', '#486068'][kind], roomB = ['#3a2616', '#30281c', '#2a2230', '#1c2a30'][kind];
      const rg = e.createLinearGradient(0, oy + 120, 0, oy + 470); rg.addColorStop(0, roomA); rg.addColorStop(1, roomB);
      e.fillStyle = rg; e.fillRect(x + 6, oy + 120, 116, 350);
      for (let j = 0; j < 2; j++) {
        const px = x + 34 + j * 58, py = oy + 132;
        const pg = e.createRadialGradient(px, py, 2, px, py + 30, 70);
        pg.addColorStop(0, kind === 3 ? 'rgba(230,248,255,0.6)' : 'rgba(255,214,150,0.6)'); pg.addColorStop(1, 'rgba(255,200,130,0)');
        e.fillStyle = pg; e.fillRect(x + 6, oy + 120, 116, 160);
        e.fillStyle = kind === 3 ? '#e8f6ff' : '#ffe2b0'; e.fillRect(px - 12, oy + 122, 24, 3);
      }
      e.fillStyle = 'rgba(8,5,3,0.75)';
      if (kind === 1) { for (let j = 0; j < 3; j++) { const mx = x + 22 + j * 30; e.beginPath(); e.arc(mx, oy + 250, 7, 0, TAU); e.fill(); e.fillRect(mx - 9, oy + 260, 18, 70); e.fillRect(mx - 3, oy + 330, 6, 60); } }
      else for (let j = 0; j < 3; j++) { e.fillRect(x + 12, oy + 220 + j * 80, 104, 8); for (let q = 0; q < 6; q++) e.fillRect(x + 16 + q * 17, oy + 196 + j * 80, 9, 24); }
      e.fillStyle = 'rgba(10,6,4,0.85)'; e.fillRect(x + 6, oy + 420, 116, 50);
      if (door) { e.fillStyle = 'rgba(0,0,0,0.55)'; e.fillRect(x + 76, oy + 230, 40, 240); }
      e.fillStyle = sc; e.fillRect(x + 4, oy + 20, 120, 80);
      e.fillStyle = 'rgba(0,0,0,0.55)'; e.fillRect(x + 8, oy + 24, 112, 72);
      e.fillStyle = '#fff'; for (let j = 0; j < 5; j++) e.fillRect(x + 16 + j * 16, oy + 48, 10, 24);
      e.fillStyle = sc; e.fillRect(x + 4, oy + 92, 120, 6);
      r.fillStyle = rm(20 + rng() * 200, 0.1, 0.9); r.fillRect(x + 6, oy + 120, 116, 350);
      r.fillStyle = rm(rng() * 60, 0.5, 0); r.fillRect(x + 4, oy + 20, 120, 80);
    }
    unclip();
  }

  // 11: gravel roof, 12: concrete roof, 13: roof tiles (tinted), 14: container ribs, 15: concrete
  {
    let [ox, oy] = tiles[11]; let rng = makeRng(211); clip(ox, oy);
    R(ox, oy, S, S, '#8d8b86', '#000', rm(255, 1, 0));
    noise(m, ox, oy, S, S, 9000, ['#7a7874', '#a19e98', '#6c6a66', '#96938e'], rng, 1, 3);
    m.fillStyle = 'rgba(30,30,30,0.35)'; m.fillRect(ox, oy + 250, S, 5); m.fillRect(ox + 250, oy, 5, S);
    unclip();
    [ox, oy] = tiles[12]; rng = makeRng(212); clip(ox, oy);
    R(ox, oy, S, S, '#b3aea5', '#000', rm(255, 0.95, 0));
    noise(m, ox, oy, S, S, 4000, ['#a7a299', '#bdb8b0', '#9d988f'], rng);
    m.fillStyle = 'rgba(0,0,0,0.18)'; for (let k = 0; k < S; k += 128) { m.fillRect(ox + k, oy, 3, S); m.fillRect(ox, oy + k, S, 3); }
    for (let k = 0; k < 10; k++) { m.fillStyle = 'rgba(40,40,40,0.25)'; m.beginPath(); m.arc(ox + rng() * S, oy + rng() * S, 6 + rng() * 26, 0, TAU); m.fill(); }
    unclip();
    [ox, oy] = tiles[13]; rng = makeRng(213); clip(ox, oy);
    R(ox, oy, S, S, '#efe7df', '#000', rm(255, 0.75, 0));
    for (let y = 0; y < S; y += 32) for (let x = 0; x < S; x += 32) {
      const g = m.createLinearGradient(ox + x, 0, ox + x + 32, 0);
      const v = 0.9 + rng() * 0.15;
      g.addColorStop(0, `rgba(${180 * v | 0},${170 * v | 0},${160 * v | 0},1)`); g.addColorStop(0.5, `rgba(${255 * v | 0},${248 * v | 0},${240 * v | 0},1)`); g.addColorStop(1, `rgba(${150 * v | 0},${140 * v | 0},${130 * v | 0},1)`);
      m.fillStyle = g; m.fillRect(ox + x, oy + y, 32, 30);
      m.fillStyle = 'rgba(0,0,0,0.3)'; m.fillRect(ox + x, oy + y + 28, 32, 4);
    }
    unclip();
    [ox, oy] = tiles[14]; rng = makeRng(214); clip(ox, oy);
    R(ox, oy, S, S, '#e9e9e9', '#000', rm(255, 0.6, 0.05));
    for (let x = 0; x < S; x += 16) { m.fillStyle = (x / 16) % 2 ? '#f6f6f6' : '#cfcfcf'; m.fillRect(ox + x, oy, 10, S); }
    m.fillStyle = '#8f8f8f'; m.fillRect(ox, oy, S, 18); m.fillRect(ox, oy + S - 18, S, 18);
    noise(m, ox, oy, S, S, 600, ['rgba(120,80,50,0.35)', 'rgba(0,0,0,0.15)'], rng, 1, 5);
    unclip();
    [ox, oy] = tiles[15]; rng = makeRng(215); clip(ox, oy);
    R(ox, oy, S, S, '#c4bfb5', '#000', rm(255, 0.95, 0));
    noise(m, ox, oy, S, S, 3000, ['#bab5ab', '#cdc8bf', '#b2ada3'], rng);
    m.fillStyle = 'rgba(0,0,0,0.15)'; for (let k = 0; k < S; k += 128) { m.fillRect(ox + k, oy, 2, S); m.fillRect(ox, oy + k, S, 2); }
    for (let k = 0; k < 14; k++) { const x = ox + rng() * S; const g = m.createLinearGradient(0, oy, 0, oy + S); g.addColorStop(0, 'rgba(60,50,40,0.18)'); g.addColorStop(1, 'rgba(60,50,40,0)'); m.fillStyle = g; m.fillRect(x, oy + rng() * 200, 6 + rng() * 14, 200 + rng() * 300); }
    unclip();
  }
  const map = toTex(mc, true), emi = toTex(ec, true, true, 1), rmt = toTex(rc, false, true, 1);
  return { map, emi, rm: rmt };
}

// Ground atlas (2048): roads, sidewalks, grass, sand...
function makeGroundAtlas() {
  const S = 512; const c = mkCanvas(2048, 2048); const m = c.getContext('2d');
  const T = (t) => [(t % 4) * S, Math.floor(t / 4) * S];
  const clip = (ox, oy) => { m.save(); m.beginPath(); m.rect(ox, oy, S, S); m.clip(); };
  const asphalt = (ox, oy, rng, base = '#3b3e43') => {
    m.fillStyle = base; m.fillRect(ox, oy, S, S);
    noise(m, ox, oy, S, S, 9000, ['#34373b', '#45484d', '#2f3236', '#4c4f53'], rng, 1, 2.5);
    for (let k = 0; k < 6; k++) { m.fillStyle = `rgba(${rng() < 0.5 ? '20,20,22' : '70,72,76'},0.18)`; m.fillRect(ox + rng() * S, oy + rng() * S, 30 + rng() * 120, 20 + rng() * 90); }
    m.strokeStyle = 'rgba(15,15,15,0.35)'; m.lineWidth = 1.5;
    for (let k = 0; k < 5; k++) { m.beginPath(); let x = ox + rng() * S, y = oy + rng() * S; m.moveTo(x, y); for (let j = 0; j < 6; j++) { x += (rng() - 0.5) * 40; y += (rng() - 0.5) * 40; m.lineTo(x, y); } m.stroke(); }
  };
  const wear = (ox, oy, cx, w) => { const g = m.createLinearGradient(cx - w, 0, cx + w, 0); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.5, 'rgba(10,10,12,0.22)'); g.addColorStop(1, 'rgba(0,0,0,0)'); m.fillStyle = g; m.fillRect(cx - w, oy, 2 * w, S); };
  let rng, ox, oy;
  // 0 plain asphalt
  [ox, oy] = T(G_ASPH); rng = makeRng(300); clip(ox, oy); asphalt(ox, oy, rng); m.restore();
  // 1 road 12m: px per m = 42.67
  [ox, oy] = T(G_ROAD); rng = makeRng(301); clip(ox, oy); asphalt(ox, oy, rng);
  { const pm = S / 12; wear(ox, oy, ox + 3 * pm, 30); wear(ox, oy, ox + 9 * pm, 30);
    m.fillStyle = '#e8e6df'; m.fillRect(ox + 0.55 * pm, oy, 6, S); m.fillRect(ox + S - 0.55 * pm - 6, oy, 6, S);
    m.fillStyle = '#ece9e0'; for (let y = 0; y < S; y += 256) m.fillRect(ox + S / 2 - 3, oy + y + 40, 6, 128); }
  m.restore();
  // 2 main avenue 18m: double yellow, parking lanes
  [ox, oy] = T(G_MAIN); rng = makeRng(302); clip(ox, oy); asphalt(ox, oy, rng, '#383b40');
  { const pm = S / 18, cx = ox + S / 2;
    wear(ox, oy, cx - 3 * pm, 34); wear(ox, oy, cx + 3 * pm, 34);
    m.fillStyle = '#f2c230'; m.fillRect(cx - 8, oy, 5, S); m.fillRect(cx + 3, oy, 5, S);
    m.fillStyle = '#e8e6df'; m.fillRect(cx - 6 * pm - 3, oy, 5, S); m.fillRect(cx + 6 * pm - 2, oy, 5, S);
    m.fillRect(cx - 8.6 * pm - 2, oy, 4, S); m.fillRect(cx + 8.6 * pm - 2, oy, 4, S);
    for (let y = 0; y < S; y += S / 2) { m.fillRect(cx - 8.6 * pm, oy + y, 2.6 * pm, 4); m.fillRect(cx + 6 * pm, oy + y, 2.6 * pm, 4); } }
  m.restore();
  // 3 zebra crossing (4m)
  [ox, oy] = T(G_ZEBRA); rng = makeRng(303); clip(ox, oy); asphalt(ox, oy, rng);
  m.fillStyle = '#efede6'; for (let x = 0; x < S; x += 128) m.fillRect(ox + x + 32, oy + 30, 64, S - 60);
  noise(m, ox, oy, S, S, 1500, ['rgba(60,60,60,0.5)'], rng, 1, 4);
  m.restore();
  // 4 pavers (4m, 1m squares)
  [ox, oy] = T(G_PAVER); rng = makeRng(304); clip(ox, oy);
  m.fillStyle = '#86817a'; m.fillRect(ox, oy, S, S);
  for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { const v = 168 + rng() * 22 | 0; m.fillStyle = `rgb(${v},${v - 5},${v - 13})`; m.fillRect(ox + x * 128 + 3, oy + y * 128 + 3, 122, 122); }
  noise(m, ox, oy, S, S, 3000, ['rgba(0,0,0,0.08)', 'rgba(255,255,255,0.12)'], rng, 1, 3);
  for (let k = 0; k < 5; k++) { m.fillStyle = 'rgba(40,30,20,0.12)'; m.beginPath(); m.arc(ox + rng() * S, oy + rng() * S, 5 + rng() * 20, 0, TAU); m.fill(); }
  m.restore();
  // 5 curb concrete
  [ox, oy] = T(G_CURB); rng = makeRng(305); clip(ox, oy);
  m.fillStyle = '#bcb7ad'; m.fillRect(ox, oy, S, S); noise(m, ox, oy, S, S, 4000, ['#afaaa0', '#c8c4bb', '#a5a096'], rng);
  m.fillStyle = 'rgba(0,0,0,0.12)'; for (let x = 0; x < S; x += 128) m.fillRect(ox + x, oy, 2, S);
  m.restore();
  // 6 grass
  [ox, oy] = T(G_GRASS); rng = makeRng(306); clip(ox, oy);
  m.fillStyle = '#5c8f3a'; m.fillRect(ox, oy, S, S);
  noise(m, ox, oy, S, S, 14000, ['#4f8231', '#6aa046', '#578a35', '#75a94f', '#4a7a2e'], rng, 1, 3);
  for (let k = 0; k < 20; k++) { m.fillStyle = `rgba(${rng() < 0.5 ? '120,110,50' : '40,80,30'},0.15)`; m.beginPath(); m.arc(ox + rng() * S, oy + rng() * S, 15 + rng() * 50, 0, TAU); m.fill(); }
  m.restore();
  // 7 sand
  [ox, oy] = T(G_SAND); rng = makeRng(307); clip(ox, oy);
  m.fillStyle = '#d9c49a'; m.fillRect(ox, oy, S, S);
  noise(m, ox, oy, S, S, 12000, ['#d0ba8c', '#e2d0a8', '#cab284', '#e8d9b8', '#c4ab7c'], rng, 1, 2.5);
  m.strokeStyle = 'rgba(160,130,80,0.12)'; m.lineWidth = 3;
  for (let y = 0; y < S; y += 22) { m.beginPath(); for (let x = 0; x <= S; x += 16) m.lineTo(ox + x, oy + y + Math.sin(x * 0.03 + y) * 5); m.stroke(); }
  m.restore();
  // 8 plaza slabs (8m: 2m slabs)
  [ox, oy] = T(G_PLAZA); rng = makeRng(308); clip(ox, oy);
  for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { const alt = (x + y) % 2; const v = alt ? 188 : 162; const j = rng() * 12 | 0; m.fillStyle = alt ? `rgb(${v + j},${v - 6 + j},${v - 16 + j})` : `rgb(${v + j},${v + j},${v + 2 + j})`; m.fillRect(ox + x * 128, oy + y * 128, 128, 128); }
  m.fillStyle = 'rgba(0,0,0,0.18)'; for (let k = 0; k <= S; k += 128) { m.fillRect(ox + k - 1, oy, 2, S); m.fillRect(ox, oy + k - 1, S, 2); }
  noise(m, ox, oy, S, S, 3000, ['rgba(0,0,0,0.07)', 'rgba(255,255,255,0.1)'], rng);
  m.restore();
  // 9 mowed park lawn
  [ox, oy] = T(G_PARK); rng = makeRng(309); clip(ox, oy);
  for (let k = 0; k < 4; k++) { m.fillStyle = k % 2 ? '#5f9a3c' : '#6daa46'; m.fillRect(ox + k * 128, oy, 128, S); }
  noise(m, ox, oy, S, S, 12000, ['#558f35', '#78b552', '#5f9a3c', '#4d8530'], rng, 1, 2.5);
  for (let k = 0; k < 30; k++) { m.fillStyle = rng() < 0.5 ? '#fff6' : '#ffe06688'; m.fillRect(ox + rng() * S, oy + rng() * S, 3, 3); }
  m.restore();
  // 10 port concrete
  [ox, oy] = T(G_PORT); rng = makeRng(310); clip(ox, oy);
  m.fillStyle = '#9e9990'; m.fillRect(ox, oy, S, S); noise(m, ox, oy, S, S, 8000, ['#948f86', '#a8a39a', '#8a857c'], rng);
  m.fillStyle = 'rgba(0,0,0,0.2)'; for (let k = 0; k < S; k += 128) { m.fillRect(ox + k, oy, 2, S); m.fillRect(ox, oy + k, S, 2); }
  for (let k = 0; k < 12; k++) { m.fillStyle = 'rgba(30,25,20,0.2)'; m.beginPath(); m.ellipse(ox + rng() * S, oy + rng() * S, 10 + rng() * 40, 6 + rng() * 20, rng() * 3, 0, TAU); m.fill(); }
  m.fillStyle = '#e6b92e'; m.fillRect(ox + 60, oy, 8, S); m.fillRect(ox + 444, oy, 8, S);
  m.restore();
  // 11 gravel path
  [ox, oy] = T(G_PATH); rng = makeRng(311); clip(ox, oy);
  m.fillStyle = '#cbb48b'; m.fillRect(ox, oy, S, S); noise(m, ox, oy, S, S, 10000, ['#bda57a', '#d8c39d', '#b39b70', '#e0cfad'], rng, 1, 3);
  m.restore();
  // 12 garden soil with plants
  [ox, oy] = T(G_DIRT); rng = makeRng(312); clip(ox, oy);
  m.fillStyle = '#6b5036'; m.fillRect(ox, oy, S, S); noise(m, ox, oy, S, S, 6000, ['#5c442d', '#7a5d40', '#634a32'], rng);
  for (let k = 0; k < 90; k++) { const x = ox + rng() * S, y = oy + rng() * S, s = 8 + rng() * 18; m.fillStyle = rng() < 0.3 ? (rng() < 0.5 ? '#ff5f8f' : '#ffd166') : (rng() < 0.5 ? '#3f7d2f' : '#5a9a3a'); m.beginPath(); m.arc(x, y, s / 2, 0, TAU); m.fill(); }
  m.restore();
  // 13 promenade wave pavers
  [ox, oy] = T(G_PROM); rng = makeRng(313); clip(ox, oy);
  m.fillStyle = '#e0d4bd'; m.fillRect(ox, oy, S, S);
  m.fillStyle = '#c45a40';
  for (let k = -1; k < 5; k++) { m.beginPath(); const y0 = oy + k * 128; m.moveTo(ox, y0); for (let x = 0; x <= S; x += 8) m.lineTo(ox + x, y0 + Math.sin(x / S * TAU) * 34); for (let x = S; x >= 0; x -= 8) m.lineTo(ox + x, y0 + 50 + Math.sin(x / S * TAU) * 34); m.closePath(); m.fill(); }
  noise(m, ox, oy, S, S, 4000, ['rgba(0,0,0,0.07)', 'rgba(255,255,255,0.15)'], rng);
  m.restore();
  // 14 sports court
  [ox, oy] = T(G_COURT); rng = makeRng(314); clip(ox, oy);
  m.fillStyle = '#2f8f86'; m.fillRect(ox, oy, S, S); m.fillStyle = '#d0703c'; m.fillRect(ox + 40, oy + 40, S - 80, S - 80);
  m.strokeStyle = '#fff'; m.lineWidth = 5; m.strokeRect(ox + 40, oy + 40, S - 80, S - 80);
  m.beginPath(); m.moveTo(ox + 40, oy + S / 2); m.lineTo(ox + S - 40, oy + S / 2); m.stroke();
  m.beginPath(); m.arc(ox + S / 2, oy + S / 2, 50, 0, TAU); m.stroke();
  m.beginPath(); m.arc(ox + S / 2, oy + 40, 120, 0, Math.PI); m.stroke(); m.beginPath(); m.arc(ox + S / 2, oy + S - 40, 120, Math.PI, TAU); m.stroke();
  noise(m, ox, oy, S, S, 2000, ['rgba(0,0,0,0.06)'], rng);
  m.restore();
  // 15 pool water
  [ox, oy] = T(G_POOL); rng = makeRng(315); clip(ox, oy);
  m.fillStyle = '#2fb8de'; m.fillRect(ox, oy, S, S);
  m.strokeStyle = 'rgba(255,255,255,0.35)'; m.lineWidth = 3;
  for (let k = 0; k < 40; k++) { m.beginPath(); let x = ox + rng() * S, y = oy + rng() * S; m.moveTo(x, y); for (let j = 0; j < 4; j++) { x += (rng() - 0.5) * 70; y += (rng() - 0.5) * 70; m.lineTo(x, y); } m.stroke(); }
  m.fillStyle = '#e9f6fa'; m.fillRect(ox, oy, S, 18); m.fillRect(ox, oy + S - 18, S, 18); m.fillRect(ox, oy, 18, S); m.fillRect(ox + S - 18, oy, 18, S);
  m.restore();
  return toTex(c, true);
}

// Sign atlas: billboards, neon signs, special signs, awnings, lamp/emissive swatches.
// map 2048 + emissive 1024. Returns { map, emi, rects: name -> [u0, v0, u1, v1] }
function makeSignAtlas() {
  const W = 2048, H = 3072;
  const mc = mkCanvas(W, H), ec = mkCanvas(W / 2, H / 2);
  const m = mc.getContext('2d'), e = ec.getContext('2d');
  e.scale(0.5, 0.5); e.fillStyle = '#000'; e.fillRect(0, 0, W, H);
  m.fillStyle = '#222'; m.fillRect(0, 0, W, H);
  const rects = {};
  let cx = 0, cy = 0, rowH = 0;
  const alloc = (name, w, h) => {
    if (cx + w > W) { cx = 0; cy += rowH + 4; rowH = 0; }
    const r = [cx, cy, w, h]; cx += w + 4; rowH = Math.max(rowH, h);
    if (cy + h > H) console.warn('[world] sign atlas overflow', name);
    rects[name] = [r[0] / W, 1 - (r[1] + h) / H, (r[0] + w) / W, 1 - r[1] / H];
    return r;
  };
  const glowText = (ctx, text, x, y, color, px, font = FONT, core = '#fff', blur = 18) => {
    ctx.save(); ctx.font = font(px); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.shadowColor = color; ctx.shadowBlur = blur; ctx.fillStyle = color;
    ctx.fillText(text, x, y); ctx.fillText(text, x, y);
    ctx.shadowBlur = 0; ctx.fillStyle = core; ctx.globalAlpha = 0.85; ctx.fillText(text, x, y);
    ctx.restore();
  };
  const fitPx = (ctx, text, maxW, px, font = FONT) => { ctx.font = font(px); const w = ctx.measureText(text).width; return w > maxW ? Math.floor(px * maxW / w) : px; };
  const pale = (hex, k = 0.55) => { const c = new THREE.Color(hex); c.lerp(new THREE.Color('#ffffff'), k); return '#' + c.getHexString(); };

  // --- solid swatches (lamp lens, white light, red light, hazard) ---
  { const [x, y] = alloc('white', 32, 32); m.fillStyle = '#f4f1ea'; m.fillRect(x, y, 32, 32); e.fillStyle = '#fff'; e.fillRect(x, y, 32, 32); }
  { const [x, y] = alloc('lamp', 32, 32); m.fillStyle = '#fff6e0'; m.fillRect(x, y, 32, 32); e.fillStyle = '#fff'; e.fillRect(x, y, 32, 32); }
  { const [x, y] = alloc('dark', 32, 32); m.fillStyle = '#26282c'; m.fillRect(x, y, 32, 32); }
  { const [x, y] = alloc('hazard', 128, 128); m.fillStyle = '#f1c40f'; m.fillRect(x, y, 128, 128); m.fillStyle = '#1b1b1b';
    m.save(); m.beginPath(); m.rect(x, y, 128, 128); m.clip(); for (let k = -128; k < 256; k += 32) { m.beginPath(); m.moveTo(x + k, y); m.lineTo(x + k + 16, y); m.lineTo(x + k + 16 + 128, y + 128); m.lineTo(x + k + 128, y + 128); m.fill(); } m.restore();
    e.fillStyle = 'rgba(255,200,60,0.15)'; e.fillRect(x, y, 128, 128); }
  { const [x, y] = alloc('helipad', 256, 256); m.fillStyle = '#3d4046'; m.fillRect(x, y, 256, 256); m.strokeStyle = '#f1c40f'; m.lineWidth = 10; m.beginPath(); m.arc(x + 128, y + 128, 110, 0, TAU); m.stroke();
    m.fillStyle = '#fff'; m.font = FONT(150); m.textAlign = 'center'; m.textBaseline = 'middle'; m.fillText('H', x + 128, y + 136);
    e.strokeStyle = '#7fff9a'; e.lineWidth = 8; e.beginPath(); e.arc(x + 128, y + 128, 110, 0, TAU); e.stroke(); }

  // --- awnings ---
  const awn = [['#ff3d8b', '#fff'], ['#20a9a3', '#fff'], ['#ffb347', '#fff'], ['#e84a5f', '#fff'], ['#4d7cff', '#fff'], ['#2e8b57', '#f4ecd8'], ['#7a4dff', '#fff'], ['#ffd23f', '#e84a5f']];
  awn.forEach(([a, b], i) => {
    const [x, y] = alloc('awning' + i, 128, 64);
    for (let k = 0; k < 8; k++) { m.fillStyle = k % 2 ? b : a; m.fillRect(x + k * 16, y, 16, 64); }
    m.fillStyle = 'rgba(0,0,0,0.15)'; m.fillRect(x, y + 54, 128, 10);
  });

  // --- brand billboards 512x256 ---
  const bb = (name, draw) => { const [x, y, w, h] = alloc(name, 512, 256); m.save(); m.beginPath(); m.rect(x, y, w, h); m.clip(); m.translate(x, y); draw(m, w, h); m.restore();
    e.save(); e.globalAlpha = 0.55; e.drawImage(mc, x, y, w, h, x, y, w, h); e.restore(); };
  const T = (ctx, text, x, y, px, color, font = FONT, align = 'center', stroke = null) => { ctx.font = font(px); ctx.textAlign = align; ctx.textBaseline = 'middle'; if (stroke) { ctx.lineWidth = px / 8; ctx.strokeStyle = stroke; ctx.strokeText(text, x, y); } ctx.fillStyle = color; ctx.fillText(text, x, y); };
  bb('bb_faro', (c, w, h) => {
    const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#0b2a5b'); g.addColorStop(1, '#1d5fa8'); c.fillStyle = g; c.fillRect(0, 0, w, h);
    c.fillStyle = 'rgba(255,230,140,0.25)'; c.beginPath(); c.moveTo(110, 70); c.lineTo(512, 0); c.lineTo(512, 120); c.fill();
    c.fillStyle = '#fff'; c.fillRect(85, 70, 40, 150); c.fillStyle = '#e63946'; c.fillRect(85, 110, 40, 22); c.fillRect(85, 160, 40, 22);
    c.fillStyle = '#ffe28a'; c.fillRect(80, 50, 50, 24); c.fillStyle = '#e63946'; c.beginPath(); c.moveTo(75, 52); c.lineTo(105, 25); c.lineTo(135, 52); c.fill();
    c.fillStyle = '#d9b26a'; c.fillRect(0, 220, w, 36);
    T(c, 'CERVEZA FARO', 330, 100, 64, '#ffe28a', FONT, 'center', '#081d40'); T(c, 'La luz de la costa', 330, 165, 34, '#fff', FONT2);
  });
  bb('bb_pollo', (c, w, h) => {
    c.fillStyle = '#ffd23f'; c.fillRect(0, 0, w, h); c.fillStyle = '#e63946'; for (let k = 0; k < 12; k++) { c.beginPath(); c.moveTo(110, 128); c.arc(110, 128, 300, k * TAU / 12, (k + 0.5) * TAU / 12); c.fill(); }
    c.fillStyle = '#fff'; c.beginPath(); c.arc(110, 135, 62, 0, TAU); c.fill(); c.fillStyle = '#e63946'; c.beginPath(); c.moveTo(95, 72); c.lineTo(110, 50); c.lineTo(125, 72); c.fill();
    c.fillStyle = '#f39c12'; c.beginPath(); c.moveTo(165, 130); c.lineTo(195, 140); c.lineTo(165, 150); c.fill(); c.fillStyle = '#111'; c.beginPath(); c.arc(130, 118, 9, 0, TAU); c.arc(100, 118, 9, 0, TAU); c.fill();
    c.fillStyle = 'rgba(255,255,255,0.9)'; c.fillRect(215, 40, 285, 175);
    T(c, 'POLLO', 357, 85, 60, '#e63946', FONT); T(c, 'LOCO LOCO', 357, 145, 54, '#e63946', FONT); T(c, '¡Pica que te pica!', 357, 193, 28, '#333', FONT2);
  });
  bb('bb_banco', (c, w, h) => {
    c.fillStyle = '#f5f7f2'; c.fillRect(0, 0, w, h); c.fillStyle = '#0f6b4f'; c.fillRect(0, 0, 170, h);
    c.strokeStyle = '#e9f5e1'; c.lineWidth = 9; c.beginPath(); c.moveTo(85, 220); c.quadraticCurveTo(80, 140, 95, 90); c.stroke();
    c.fillStyle = '#e9f5e1'; for (let k = 0; k < 6; k++) { c.save(); c.translate(95, 90); c.rotate(-2.6 + k * 0.85); c.beginPath(); c.ellipse(38, 0, 40, 10, 0, 0, TAU); c.fill(); c.restore(); }
    T(c, 'BANCO', 340, 80, 62, '#0f6b4f'); T(c, 'PALMERA', 340, 145, 62, '#0f6b4f'); T(c, 'Tu dinero, a la sombra', 340, 205, 28, '#555', FONT2);
  });
  bb('bb_mango', (c, w, h) => {
    const g = c.createLinearGradient(0, 0, w, h); g.addColorStop(0, '#ff7e2d'); g.addColorStop(1, '#ffcd3c'); c.fillStyle = g; c.fillRect(0, 0, w, h);
    c.fillStyle = '#6b2b06'; c.beginPath(); c.moveTo(70, 230); c.lineTo(70, 110); c.quadraticCurveTo(70, 80, 88, 70); c.lineTo(88, 40); c.lineTo(112, 40); c.lineTo(112, 70); c.quadraticCurveTo(130, 80, 130, 110); c.lineTo(130, 230); c.fill();
    c.fillStyle = '#fff'; c.fillRect(70, 130, 60, 50); c.fillStyle = '#ff7e2d'; c.beginPath(); c.arc(100, 155, 16, 0, TAU); c.fill();
    c.fillStyle = 'rgba(255,255,255,0.5)'; for (let k = 0; k < 10; k++) { c.beginPath(); c.arc(150 + Math.sin(k * 7) * 30 + k * 30, 40 + (k * 37) % 180, 5 + (k % 3) * 4, 0, TAU); c.fill(); }
    T(c, 'MANGO COLA', 330, 105, 66, '#fff', FONT, 'center', '#a63a00'); T(c, 'Refresca tu verano', 330, 172, 34, '#5a1f00', FONT2);
  });
  bb('bb_flamenco', (c, w, h) => {
    const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#2b0f3a'); g.addColorStop(1, '#7b1e57'); c.fillStyle = g; c.fillRect(0, 0, w, h);
    c.strokeStyle = '#ff6fae'; c.lineWidth = 8; c.lineCap = 'round';
    c.beginPath(); c.moveTo(95, 230); c.lineTo(100, 160); c.stroke(); c.beginPath(); c.moveTo(100, 160); c.lineTo(115, 200); c.lineTo(105, 215); c.stroke();
    c.fillStyle = '#ff6fae'; c.beginPath(); c.ellipse(105, 140, 38, 24, -0.3, 0, TAU); c.fill();
    c.beginPath(); c.moveTo(125, 128); c.quadraticCurveTo(160, 60, 130, 50); c.stroke(); c.beginPath(); c.arc(128, 48, 9, 0, TAU); c.fill();
    T(c, 'MOTEL', 335, 70, 56, '#ff6fae'); T(c, 'FLAMENCO', 335, 130, 64, '#ffd3e6'); T(c, 'Piscina · Aire acondicionado · TV', 335, 195, 24, '#ffd3e6', FONT2);
  });
  bb('bb_radio', (c, w, h) => {
    c.fillStyle = '#3a1c71'; c.fillRect(0, 0, w, h);
    for (let k = 0; k < 6; k++) { c.strokeStyle = `hsla(${280 + k * 15},90%,65%,0.8)`; c.lineWidth = 6; c.beginPath(); for (let x = 0; x <= w; x += 8) c.lineTo(x, 190 + k * 10 + Math.sin(x * 0.03 + k) * 14); c.stroke(); }
    T(c, 'RADIO OLA', 256, 80, 72, '#2de2e6', FONT, 'center', '#1a0b38'); T(c, '98.3 FM · La música del puerto', 256, 140, 30, '#fff', FONT2);
  });
  bb('bb_tortuga', (c, w, h) => {
    c.fillStyle = '#0e7c7b'; c.fillRect(0, 0, w, h); c.fillStyle = '#17bebb'; c.fillRect(0, 200, w, 56);
    c.fillStyle = '#7dd87d'; c.beginPath(); c.ellipse(105, 140, 70, 48, 0, Math.PI, TAU); c.fill(); c.fillRect(35, 138, 140, 12);
    c.fillStyle = '#4e9d4e'; for (let k = 0; k < 4; k++) { c.beginPath(); c.arc(70 + k * 24, 118, 10, 0, TAU); c.fill(); }
    c.fillStyle = '#7dd87d'; c.beginPath(); c.arc(185, 128, 18, 0, TAU); c.fill();
    T(c, 'SEGUROS', 345, 70, 52, '#fff'); T(c, 'TORTUGA', 345, 128, 62, '#ffe66d'); T(c, 'Protección con caparazón', 345, 182, 28, '#e0fffd', FONT2);
  });
  bb('bb_cine', (c, w, h) => {
    c.fillStyle = '#7a0f1c'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#ffd166'; for (let x = 10; x < w; x += 24) { c.beginPath(); c.arc(x, 14, 6, 0, TAU); c.arc(x, h - 14, 6, 0, TAU); c.fill(); }
    T(c, 'CINE CORAL', 256, 95, 72, '#ffd166', FONT, 'center', '#3d050c'); T(c, 'Estrenos cada viernes · Butacas reclinables', 256, 165, 26, '#fff', FONT2);
  });
  bb('bb_welcome', (c, w, h) => {
    const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#ff9a3c'); g.addColorStop(0.6, '#ff3d8b'); g.addColorStop(1, '#5b1f7a'); c.fillStyle = g; c.fillRect(0, 0, w, h);
    c.fillStyle = '#ffe66d'; c.beginPath(); c.arc(256, 190, 70, Math.PI, TAU); c.fill();
    c.fillStyle = '#1b0b2e'; for (let k = 0; k < 5; k++) c.fillRect(0, 175 + k * 12, w, 5);
    T(c, 'BIENVENIDOS A', 256, 50, 34, '#fff', FONT2); T(c, 'PUERTO PALMERA', 256, 105, 60, '#fff', FONT, 'center', '#5b1f7a');
  });

  // --- neon signs (dark backing panel; glow in emissive) ---
  const neon = (name, text, color, w = 320, h = 96, px = 58, font = FONT) => {
    const [x, y] = alloc(name, w, h);
    m.fillStyle = '#16121c'; m.fillRect(x, y, w, h);
    m.strokeStyle = pale(color, 0.3); m.lineWidth = 4; m.strokeRect(x + 6, y + 6, w - 12, h - 12);
    const p = fitPx(m, text, w - 30, px, font);
    m.font = font(p); m.textAlign = 'center'; m.textBaseline = 'middle'; m.fillStyle = pale(color, 0.35); m.fillText(text, x + w / 2, y + h / 2 + 2);
    e.strokeStyle = color; e.lineWidth = 4; e.shadowColor = color; e.shadowBlur = 12; e.strokeRect(x + 6, y + 6, w - 12, h - 12); e.shadowBlur = 0;
    glowText(e, text, x + w / 2, y + h / 2 + 2, color, p, font);
  };
  const neonList = [
    ['n_hotel', 'HOTEL', '#ff3d8b'], ['n_bar', 'BAR LA OLA', '#2de2e6'], ['n_tacos', 'TACOS DOÑA LUPE', '#ffb347'], ['n_cafe', 'CAFÉ BRISA', '#57ff8a'],
    ['n_club', 'CLUB MEDUSA', '#b46bff'], ['n_farmacia', 'FARMACIA', '#3dff6e'], ['n_bodega', 'BODEGA 24H', '#ff5f3a'], ['n_helados', 'HELADOS COCO', '#2de2e6'],
    ['n_disco', 'DISCO', '#ff3d8b'], ['n_salon', 'SALÓN ROSA', '#ff6fae'], ['n_pizza', 'PIZZA', '#ffb347'], ['n_cocteles', 'CÓCTELES', '#2de2e6'],
    ['n_lavanderia', 'LAVANDERÍA', '#8fd3ff'], ['n_open', 'ABIERTO', '#ff3d3d'], ['n_mariscos', 'MARISCOS', '#2de2e6'], ['n_tattoo', 'TATUAJES', '#b46bff'],
    ['n_gym', 'GIMNASIO', '#57ff8a'], ['n_cerveza', 'CERVEZA FARO', '#ffd23f'], ['n_mango', 'MANGO COLA', '#ff8c2d'], ['n_casino', 'CASINO PERLA', '#ffd23f'],
  ];
  neonList.forEach(([n, t, c]) => neon(n, t, c));
  // vertical blade signs
  const blade = (name, text, color) => {
    const w = 96, h = 360; const [x, y] = alloc(name, w, h);
    m.fillStyle = '#f6f1e6'; m.fillRect(x, y, w, h); m.fillStyle = color; m.fillRect(x + 6, y + 6, w - 12, h - 12);
    const step = (h - 30) / text.length;
    for (let i = 0; i < text.length; i++) { T(m, text[i], x + w / 2, y + 22 + step * (i + 0.5), Math.min(64, step * 0.9), '#fff'); glowText(e, text[i], x + w / 2, y + 22 + step * (i + 0.5), color, Math.min(64, step * 0.9)); }
  };
  blade('b_hotel', 'HOTEL', '#ff3d8b'); blade('b_cine', 'CINE', '#e63946'); blade('b_bar', 'BAR', '#20a9a3'); blade('b_club', 'CLUB', '#7a4dff');
  // hotel rooftop names
  const roofName = (name, text, color) => {
    const w = 640, h = 110; const [x, y] = alloc(name, w, h);
    m.fillStyle = 'rgba(0,0,0,0)'; m.clearRect(x, y, w, h); m.fillStyle = '#1a1620'; m.fillRect(x, y, w, h);
    const p = fitPx(m, text, w - 20, 86);
    T(m, text, x + w / 2, y + h / 2 + 4, p, pale(color, 0.2)); glowText(e, text, x + w / 2, y + h / 2 + 4, color, p, FONT, '#fff', 22);
  };
  roofName('r_marea', 'HOTEL MAREA', '#2de2e6'); roofName('r_sirena', 'GRAN HOTEL SIRENA', '#ff3d8b'); roofName('r_palmera', 'HOTEL PALMERA AZUL', '#4dc3ff');
  roofName('r_flamenco', 'MOTEL FLAMENCO', '#ff6fae'); roofName('r_banco', 'BANCO PALMERA', '#7dffb0'); roofName('r_tortuga', 'SEGUROS TORTUGA', '#2de2e6');
  roofName('r_ola', 'RADIO OLA', '#b46bff'); roofName('r_coral', 'TORRE CORAL', '#ff8c5a'); roofName('r_faro', 'CERVEZA FARO', '#ffd23f');

  // --- special building signs ---
  const panel = (name, w, h, bg, fg, text, sub, glowCol, icon) => {
    const [x, y] = alloc(name, w, h);
    m.fillStyle = bg; m.fillRect(x, y, w, h); m.strokeStyle = fg; m.lineWidth = 6; m.strokeRect(x + 6, y + 6, w - 12, h - 12);
    let tx = x + w / 2, tw = w - 40;
    if (icon) { icon(m, x + h / 2 + 6, y + h / 2, h * 0.36, false); icon(e, x + h / 2 + 6, y + h / 2, h * 0.36, true); tx = x + h + (w - h) / 2; tw = w - h - 30; }
    const p = fitPx(m, text, tw, sub ? h * 0.48 : h * 0.62);
    T(m, text, tx, y + (sub ? h * 0.38 : h * 0.54), p, fg);
    glowText(e, text, tx, y + (sub ? h * 0.38 : h * 0.54), glowCol, p, FONT, '#fff', 10);
    if (sub) { const p2 = fitPx(m, sub, tw, h * 0.22, FONT2); T(m, sub, tx, y + h * 0.75, p2, fg, FONT2); e.globalAlpha = 0.7; T(e, sub, tx, y + h * 0.75, p2, glowCol, FONT2); e.globalAlpha = 1; }
  };
  const cross = (col) => (ctx, x, y, s, isE) => { ctx.fillStyle = isE ? col : col; ctx.fillRect(x - s * 0.3, y - s, s * 0.6, s * 2); ctx.fillRect(x - s, y - s * 0.3, s * 2, s * 0.6); };
  const star = (ctx, x, y, s, isE) => { ctx.fillStyle = isE ? '#9fd0ff' : '#ffd23f'; ctx.beginPath(); for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + k * Math.PI / 5, rr = k % 2 ? s * 0.45 : s; ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); } ctx.fill(); };
  panel('s_policia', 640, 140, '#0d3b8c', '#ffffff', 'POLICÍA', 'Comisaría Central · Puerto Palmera', '#6fb6ff', star);
  panel('s_hospital', 760, 140, '#ffffff', '#c8102e', 'HOSPITAL SAN RAFAEL', 'Urgencias 24 horas', '#ff4d5e', cross('#e3002b'));
  { const [x, y] = alloc('s_cross', 160, 160); m.fillStyle = '#fff'; m.fillRect(x, y, 160, 160); cross('#e3002b')(m, x + 80, y + 80, 62); e.fillStyle = '#ff2040'; cross('#ff2040')(e, x + 80, y + 80, 62, true); }
  { const [x, y] = alloc('s_greencross', 160, 160); m.fillStyle = '#103'; m.fillRect(x, y, 160, 160); cross('#3dff6e')(m, x + 80, y + 80, 62); cross('#3dff6e')(e, x + 80, y + 80, 62, true); }
  panel('s_armeria', 640, 140, '#2a0d0d', '#e8c26a', 'ARMERÍA PLOMO', 'Armas · Munición · Chalecos', '#ff9a3c', (c, x, y, s, isE) => { c.fillStyle = isE ? '#ff9a3c' : '#e8c26a'; c.beginPath(); c.arc(x, y, s, 0, TAU); c.fill(); c.fillStyle = isE ? '#000' : '#2a0d0d'; c.beginPath(); c.arc(x, y, s * 0.6, 0, TAU); c.fill(); c.fillStyle = isE ? '#ff9a3c' : '#e8c26a'; c.fillRect(x - s * 1.2, y - 3, s * 2.4, 6); c.fillRect(x - 3, y - s * 1.2, 6, s * 2.4); });
  { const [x, y] = alloc('s_pintura', 640, 140);
    const g = m.createLinearGradient(x, 0, x + 640, 0); ['#ff3d8b', '#ffb347', '#ffe66d', '#57ff8a', '#2de2e6', '#7a4dff'].forEach((c, i) => g.addColorStop(i / 5, c)); m.fillStyle = g; m.fillRect(x, y, 640, 140);
    m.fillStyle = 'rgba(0,0,0,0.55)'; m.fillRect(x + 10, y + 10, 620, 120);
    T(m, 'PINTURA EXPRÉS', x + 320, y + 60, 70, '#fff'); T(m, 'Coche nuevo en 2 minutos', x + 320, y + 112, 28, '#ffe66d', FONT2);
    glowText(e, 'PINTURA EXPRÉS', x + 320, y + 60, '#ff3d8b', 70); glowText(e, 'Coche nuevo en 2 minutos', x + 320, y + 112, '#ffe66d', 28, FONT2); }
  panel('s_taller', 640, 140, '#1c1c1c', '#ff8c1a', 'TALLER BRAVA', 'Mecánica · Chapa · Tuning', '#ff8c1a', (c, x, y, s, isE) => { c.strokeStyle = '#ff8c1a'; c.lineWidth = s * 0.3; c.beginPath(); c.arc(x, y, s * 0.7, 0, TAU); c.stroke(); for (let k = 0; k < 8; k++) { const a = k * TAU / 8; c.fillStyle = '#ff8c1a'; c.fillRect(x + Math.cos(a) * s * 0.85 - 5, y + Math.sin(a) * s * 0.85 - 5, 10, 10); } });
  panel('s_miramar', 640, 120, '#f6efe1', '#1a7f8e', 'APARTAMENTOS MIRAMAR', null, '#2de2e6');
  panel('s_gas', 512, 128, '#ffffff', '#e63946', 'GASOLINERA SOL', '24h · Tienda · Lavado', '#ffb347', (c, x, y, s) => { c.fillStyle = '#ffb347'; c.beginPath(); c.arc(x, y, s * 0.6, 0, TAU); c.fill(); for (let k = 0; k < 8; k++) { c.save(); c.translate(x, y); c.rotate(k * TAU / 8); c.fillRect(s * 0.7, -4, s * 0.35, 8); c.restore(); } });
  panel('s_puerto', 640, 128, '#0b3d5c', '#ffffff', 'PUERTO DE CARGA', 'Terminal de contenedores', '#4dc3ff');
  panel('s_socorrista', 256, 80, '#e63946', '#ffffff', 'SOCORRISTA', null, '#ff8c8c');
  panel('s_parada', 128, 128, '#1d5fa8', '#ffffff', 'BUS', null, '#9fd0ff');
  panel('s_cinema', 760, 150, '#7a0f1c', '#ffd166', 'CINE CORAL', 'Hoy: "Marea Roja" · "Brisa de Verano"', '#ffd166');
  panel('s_chiringuito', 384, 100, '#2b7a78', '#ffe66d', 'CHIRINGUITO', 'Bebidas frías', '#ffe66d');
  panel('s_parking', 160, 160, '#1d5fa8', '#ffffff', 'P', null, '#9fd0ff');
  panel('s_stunt', 384, 110, '#111111', '#f1c40f', 'SALTO', 'Pista de acrobacias', '#f1c40f');
  // --- chalk A-frame boards outside shops (no emissive)
  const aframe = (name, lines, accent) => {
    const [x, y] = alloc(name, 128, 176);
    m.fillStyle = '#9a6a3a'; m.fillRect(x, y, 128, 176); m.fillStyle = '#7a5028'; m.fillRect(x, y + 168, 128, 8);
    m.fillStyle = '#1f2b27'; m.fillRect(x + 8, y + 8, 112, 156);
    m.fillStyle = 'rgba(255,255,255,0.06)'; for (let k = 0; k < 40; k++) m.fillRect(x + 10 + ((k * 37) % 100), y + 12 + ((k * 53) % 140), 8, 2);
    m.textAlign = 'center'; m.textBaseline = 'middle';
    lines.forEach((l, i) => {
      const big = i < 2;
      m.font = big ? FONT(fitPx(m, l, 100, 26)) : FONT2(fitPx(m, l, 104, 18, FONT2));
      m.fillStyle = big ? (i === 0 ? accent : '#f4f1e0') : '#e8e4d4';
      m.fillText(l, x + 64, y + 30 + i * 32);
    });
    m.strokeStyle = accent; m.lineWidth = 2; m.beginPath(); m.moveTo(x + 24, y + 152); m.lineTo(x + 104, y + 152); m.stroke();
  };
  aframe('af_cafe', ['CAFÉ', 'BRISA', 'café con leche', 'tostada + zumo $3'], '#7fe0e6');
  aframe('af_pan', ['PAN', 'RECIÉN HECHO', 'pan de coco', 'empanadas $1'], '#ffd27a');
  aframe('af_helado', ['HELADOS', 'COCO', 'mango · maracuyá', '2 bolas $2,5'], '#ff9ec4');
  aframe('af_menu', ['HOY', 'MANGO COLA', 'bien fría $1', 'prensa · revistas'], '#ffb347');
  aframe('af_bar', ['2x1', 'CERVEZA FARO', 'de 18 a 21 h', 'tapas caseras'], '#ffb347');
  aframe('af_pizza', ['PIZZA', 'AL CORTE', 'porción $2', 'horno de leña'], '#ff7a5a');
  aframe('af_pollo', ['MENÚ', 'LOCO LOCO', 'pollo + papas', '+ Mango Cola $6'], '#ffe066');
  aframe('af_taco', ['TACOS', 'AL PASTOR', '3 tacos $4', 'salsa de la casa'], '#57ff8a');
  aframe('af_coctel', ['HORA', 'FELIZ', 'mojito $4', 'de 20 a 22 h'], '#ff6ad5');
  const map = toTex(mc, true, true, 2), emi = toTex(ec, true, true, 1);
  return { map, emi, rects };
}

// Shop-front atlas for every ground-floor shop (facade tile 10): 8 x 5 cells of 256 x 256 px, one cell = one 4 m wide
// shop, 4.5 m tall. Rows 0-1: day shops (open ~8:00-21:00), row 2: roll-down shutters with graffiti (closed shops and
// empty premises), row 3: bars / late-night venues / 24 h stores, row 4: special fronts (lobby, minimarket, gun shop,
// kiosks, cinema) + 2 more day shops. The atlas shader (patchAtlasMaterial) picks a cell per shop from a per-face seed
// stored in aTile and the hour (see shopInfo) — same draw calls as before. Emissive = interior light + sign band.
// Cell layout (px from the top): 0-8 cornice, 8-54 sign band, 54-62 lintel, 62-226 glass, 226-246 riser, 246-256 plinth.
const SHOP_SIGN_V = 1 - 54 / 256; // v (from the bottom of the cell) where the sign band starts
const SHOP_DAY = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 38, 39]; // day-shop cells
const SHOP_PROP_CELLS = new Set([0, 2, 8, 10]); // day shops with day-only street props: fixed 8:00-21:00 hours
const SHOP_24H = new Set([25, 29]);
const SHOP_FORCE = 4000; // aTile seed >= SHOP_FORCE: always-open forced cell (seed - SHOP_FORCE)
// A-frame boards (sign atlas 'af_*') and matching upper-floor neon signs per shop cell
const SHOP_AFRAME = { 1: 'af_pan', 2: 'af_cafe', 10: 'af_helado', 13: 'af_menu', 24: 'af_bar', 27: 'af_pizza', 28: 'af_pollo', 30: 'af_taco', 26: 'af_coctel' };
const SHOP_NEON = { 2: 'n_cafe', 3: 'n_farmacia', 7: 'n_salon', 10: 'n_helados', 13: 'n_mango', 24: 'n_cerveza', 25: 'n_bodega', 26: 'n_cocteles', 27: 'n_pizza', 29: 'n_farmacia', 30: 'n_tacos', 38: 'n_lavanderia' };
// integer hash shared with the shader (uint maths): seed = face seed, i = shop index along the face (floor(u * 4))
function shopHash(seed, i) {
  let h = (Math.imul(seed, 747796405) + Math.imul(i, 2891336453 | 0) + 12345) >>> 0;
  h ^= h >>> 16; h = Math.imul(h, 2246822519 | 0) >>> 0; h ^= h >>> 13; h = Math.imul(h, 3266489917 | 0) >>> 0; h ^= h >>> 16;
  return h >>> 0;
}
// what a shop is (mirrors the GLSL in patchAtlasMaterial): cell, category, opening hours
function shopInfo(seed, i) {
  if (seed >= SHOP_FORCE) return { cell: seed - SHOP_FORCE, cat: 'force', open: [0, 24], shutter: 16 };
  const h = shopHash(seed, i), c = (h & 1023) / 1024, j = ((h >>> 20) & 255) / 255, shutter = 16 + ((h >>> 14) & 7);
  if (c < 0.15) return { cell: shutter, cat: 'empty', open: null, shutter };
  if (c < 0.42) {
    const cell = 24 + ((h >>> 10) & 7);
    return { cell, cat: 'night', open: SHOP_24H.has(cell) ? [0, 24] : [11 + j * 2, 2.5 + j * 2], shutter };
  }
  const cell = SHOP_DAY[((h >>> 10) >>> 0) % 18];
  const fixed = SHOP_PROP_CELLS.has(cell);
  return { cell, cat: 'day', open: fixed ? [8, 21] : [7.5 + j * 1.5, 20.5 + ((j * 7.31) % 1) * 1.5], shutter };
}

const SHOP_CELLS = [
  // ---- row 0: day shops
  { name: 'FRUTERÍA LA HUERTA', band: '#2e8b57', ink: '#fff6d8', int: 'fruit', wall: '#f3ead2', door: 'l', hours: '8:00 - 21:00' },
  { name: 'PANADERÍA EL TRIGAL', band: '#8a5a2b', ink: '#ffe9b8', int: 'bread', wall: '#f6dfb8', door: 'r', hours: '7:30 - 20:30' },
  { name: 'CAFÉ BRISA', band: '#1f6f78', ink: '#ffffff', int: 'cafe', wall: '#e9d6bc', door: 'l', hours: '8:00 - 21:00', tag: 'café · zumos · tostadas' },
  { name: 'FARMACIA', band: '#178a4a', ink: '#ffffff', int: 'pharmacy', wall: '#f2f6f4', door: 'r', hours: '9:00 - 21:00', cross: true },
  { name: 'MODA CORAL', band: '#ff6f7d', ink: '#ffffff', int: 'fashion', wall: '#fbeee8', door: 'l', hours: '10:00 - 21:00' },
  { name: 'ZAPATOS PASITO', band: '#3b3f8f', ink: '#ffd66b', int: 'shoes', wall: '#efe8f4', door: 'r', hours: '10:00 - 21:00' },
  { name: 'ELECTRO OLA', band: '#0d4f9e', ink: '#7ff3ff', int: 'electro', wall: '#dfe6ee', door: 'l', hours: '10:00 - 21:00' },
  { name: 'PELUQUERÍA ROSI', band: '#c2408f', ink: '#ffffff', int: 'salon', wall: '#fbe4ef', door: 'r', hours: '9:30 - 20:00' },
  // ---- row 1: day shops
  { name: 'FLORISTERÍA JAZMÍN', band: '#6a3f8f', ink: '#ffe0f4', int: 'flowers', wall: '#eef4e4', door: 'l', hours: '8:00 - 21:00' },
  { name: 'LIBROS LA GAVIOTA', band: '#5a3b2a', ink: '#f6e2b8', int: 'books', wall: '#efe2cc', door: 'r', hours: '10:00 - 20:30' },
  { name: 'HELADERÍA COCO', band: '#ff9ec4', ink: '#5a2340', int: 'icecream', wall: '#fff4f8', door: 'l', hours: '8:00 - 21:00', tag: 'mango · coco · maracuyá' },
  { name: 'BANCO PALMERA', band: '#0b3d5c', ink: '#ffd166', int: 'bank', wall: '#e8eef2', door: 'r', hours: '8:30 - 14:30', tag: 'cajero 24 h' },
  { name: 'SURF OLA ALTA', band: '#00a6a6', ink: '#fff36b', int: 'surf', wall: '#e6f6f4', door: 'l', hours: '10:00 - 20:00' },
  { name: 'KIOSCO MANGO', band: '#ff8a1f', ink: '#ffffff', int: 'kiosk', wall: '#fff0dc', door: 'r', hours: '7:00 - 21:00', tag: 'prensa · Mango Cola' },
  { name: 'SEGUROS TORTUGA', band: '#2f6b3a', ink: '#e8ffd8', int: 'office', wall: '#eef0ea', door: 'l', hours: '9:00 - 18:00' },
  { name: 'ÓPTICA LINCE', band: '#22252b', ink: '#9fe7ff', int: 'optics', wall: '#f4f6f8', door: 'r', hours: '10:00 - 20:30' },
  // ---- row 2: roll-down shutters (graffiti); the band shows only on empty premises
  { kind: 'shutter', metal: '#8d9399', band: '#c9c2b5', ink: '#b03a2e', name: 'SE ALQUILA', tags: ['OLA', '#ff3d8b', '#2de2e6'] },
  { kind: 'shutter', metal: '#6f8f7a', band: '#b9b3a8', ink: '#555', name: '', tags: ['KRAK', '#ffd23f', '#e84a5f'] },
  { kind: 'shutter', metal: '#7d8ea8', band: '#d8d0c0', ink: '#1d5fa8', name: 'SE TRASPASA', tags: ['ZUMO', '#57ff8a', '#7a4dff'] },
  { kind: 'shutter', metal: '#a8735f', band: '#bfb6a6', ink: '#666', name: '', tags: ['RUIDO', '#ffffff', '#ff5f3a'] },
  { kind: 'shutter', metal: '#9a9a8a', band: '#cfc8bb', ink: '#b03a2e', name: 'SE VENDE', tags: ['MAREA', '#2de2e6', '#1a1a2e'] },
  { kind: 'shutter', metal: '#5f6b78', band: '#a9a397', ink: '#444', name: '', tags: ['NEÓN', '#ff3d8b', '#ffd23f'] },
  { kind: 'shutter', metal: '#b0a48a', band: '#d6cdbd', ink: '#2e6b4e', name: 'SE ALQUILA', tags: ['BRISA', '#4d7cff', '#ffffff'] },
  { kind: 'shutter', metal: '#7a6f8f', band: '#c4bcb0', ink: '#555', name: '', tags: ['SOL', '#ffb347', '#20a9a3'] },
  // ---- row 3: bars, late-night venues, 24 h stores (stay open at night)
  { name: 'BAR EL ANCLA', band: '#3a1d12', ink: '#ffb347', int: 'bar', wall: '#4a2a1a', door: 'r', hours: '11:00 - 3:00', tag: 'Cerveza Faro bien fría', night: true },
  { name: 'BODEGA 24H', band: '#c0392b', ink: '#ffffff', int: 'bodega', wall: '#f4f6f6', door: 'l', hours: 'ABIERTO 24 H', night: true },
  { name: 'CÓCTELES MEDUSA', band: '#2a0f3a', ink: '#ff6ad5', int: 'cocktail', wall: '#3a1a4a', door: 'r', hours: '18:00 - 4:00', night: true },
  { name: 'PIZZERÍA VOLCÁN', band: '#b8321f', ink: '#ffe9a8', int: 'pizza', wall: '#f1d6b0', door: 'l', hours: '12:00 - 2:00', tag: 'horno de leña', night: true },
  { name: 'POLLO LOCO LOCO', band: '#ffcf1f', ink: '#c0161b', int: 'chicken', wall: '#fff1cc', door: 'r', hours: '11:00 - 2:00', tag: '¡el más loco del puerto!', night: true },
  { name: 'FARMACIA 24H', band: '#0f7a3e', ink: '#ffffff', int: 'pharmacy', wall: '#eef8f2', door: 'l', hours: 'DE GUARDIA 24 H', cross: true, night: true },
  { name: 'TAQUERÍA LA CEIBA', band: '#1f8a70', ink: '#ffe066', int: 'tacos', wall: '#ffe2c2', door: 'r', hours: '12:00 - 3:00', night: true },
  { name: 'RECREATIVOS NEÓN', band: '#14082a', ink: '#2de2e6', int: 'arcade', wall: '#1c1030', door: 'l', hours: '11:00 - 3:00', night: true },
  // ---- row 4: special fronts (forced cells) + two more day shops
  { name: '', band: '#d9d4cc', ink: '#333', int: 'lobby', wall: '#e9edf0', door: 'c', hours: '' },
  { name: 'MINIMARKET 24H', band: '#e63946', ink: '#ffffff', int: 'bodega', wall: '#f4f6f6', door: 'r', hours: 'ABIERTO 24 H', night: true },
  { name: 'ARMAS · CAZA · TIRO', band: '#3b2a22', ink: '#e8c07a', int: 'guns', wall: '#5a4a3e', door: 'l', hours: '10:00 - 22:00' },
  { name: 'PRENSA · REFRESCOS', band: '#1d5fa8', ink: '#ffffff', int: 'kiosk', wall: '#fff0dc', door: 'c', hours: '' },
  { name: 'HELADOS', band: '#2de2e6', ink: '#14304a', int: 'icecream', wall: '#fff4f8', door: 'c', hours: '' },
  { name: 'TAQUILLA', band: '#7a0f1c', ink: '#ffd166', int: 'cinema', wall: '#3a0d14', door: 'c', hours: 'sesiones 17 · 19:30 · 22', night: true },
  { name: 'LAVANDERÍA BURBUJAS', band: '#4db8ff', ink: '#ffffff', int: 'laundry', wall: '#eaf6ff', door: 'l', hours: '8:00 - 22:00' },
  { name: 'FERRETERÍA EL TORNILLO', band: '#d35400', ink: '#ffffff', int: 'hardware', wall: '#eee6da', door: 'r', hours: '8:30 - 20:00' },
];
const SHOP_CELL_FORCE = { lobby: 32, minimarket: 33, guns: 34, kiosk: 35, icecream: 36, cinema: 37 };

function makeShopAtlas() {
  const C = 256, W = 2048, H = 1280;
  const mc = mkCanvas(W, H), ec = mkCanvas(W / 2, H / 2);
  const m = mc.getContext('2d'), e = ec.getContext('2d');
  e.scale(0.5, 0.5); e.fillStyle = '#000'; e.fillRect(0, 0, W, H);
  SHOP_CELLS.forEach((d, i) => {
    const ox = (i % 8) * C, oy = Math.floor(i / 8) * C;
    for (const c of [m, e]) { c.save(); c.beginPath(); c.rect(ox, oy, C, C); c.clip(); c.translate(ox, oy); }
    try { drawShopCell(m, e, mc, ox, oy, d, makeRng(500 + i)); } catch (err) { console.warn('[world] shop cell', i, err); }
    m.restore(); e.restore();
  });
  return { map: toTex(mc, true, true, 4), emi: toTex(ec, true, true, 2) };
}

function drawShopCell(m, e, mc, ox, oy, d, rng) {
  const X0 = 8, X1 = 248, GY0 = 62, GY1 = 226;
  const fitText = (ctx, text, x, y, maxW, px, font, col, align = 'center') => {
    ctx.font = font(px); const w = ctx.measureText(text).width; if (w > maxW) ctx.font = font(Math.max(8, Math.floor(px * maxW / w)));
    ctx.fillStyle = col; ctx.textAlign = align; ctx.textBaseline = 'middle'; ctx.fillText(text, x, y);
  };
  const box = (x, y, w, h, c) => { m.fillStyle = c; m.fillRect(x, y, w, h); };
  // stone frame
  box(0, 0, 256, 256, '#d9d4cc');
  noise(m, 0, 0, 256, 256, 260, ['#cfc9bf', '#e3ded6', '#d2ccc2'], rng);
  box(0, 6, 256, 2, 'rgba(0,0,0,0.18)');
  // sign band
  const band = () => {
    box(X0, 8, X1 - X0, 46, d.band);
    box(X0, 8, X1 - X0, 3, 'rgba(255,255,255,0.18)'); box(X0, 51, X1 - X0, 3, 'rgba(0,0,0,0.25)');
    if (d.name) {
      if (d.cross) {
        m.fillStyle = '#57ff8a'; m.fillRect(X0 + 10, 21, 20, 6); m.fillRect(X0 + 17, 14, 6, 20);
        fitText(m, d.name, 138, d.tag ? 26 : 31, 186, 30, FONT, d.ink);
      } else fitText(m, d.name, 128, d.tag ? 26 : 31, 224, 30, FONT, d.ink);
      if (d.tag) fitText(m, d.tag, 128, 44, 210, 12, FONT2, d.ink);
    }
  };
  if (d.kind === 'shutter') { drawShutter(m, d, rng, band, box, fitText); return; }
  band();
  // ---- interior (lit room): back wall, ceiling lights, floor
  const wall = new THREE.Color(d.wall);
  const g = m.createLinearGradient(0, GY0, 0, GY1);
  g.addColorStop(0, '#' + wall.clone().lerp(new THREE.Color('#ffffff'), 0.35).getHexString()); g.addColorStop(0.75, d.wall);
  g.addColorStop(1, '#' + wall.clone().multiplyScalar(0.72).getHexString());
  m.fillStyle = g; m.fillRect(X0, GY0, X1 - X0, 246 - GY0);
  const dark = wall.getHSL({}).l < 0.35;
  box(X0, 206, X1 - X0, 40, dark ? '#2a1c16' : '#c9b9a2');
  box(X0, 206, X1 - X0, 2, 'rgba(0,0,0,0.25)');
  for (let k = 0; k < 3; k++) { box(X0 + 30 + k * 78, GY0 + 2, 34, 4, dark ? '#ffcf8a' : '#fffbe8'); }
  drawInterior(m, d, rng, box, fitText);
  // ---- emissive: the lit interior + sign band (warm light), then cut out the frame
  e.drawImage(mc, ox + X0, oy + 8, X1 - X0, 46, X0, 8, X1 - X0, 46);
  e.drawImage(mc, ox + X0, oy + GY0, X1 - X0, 246 - GY0, X0, GY0, X1 - X0, 246 - GY0);
  e.save(); e.globalCompositeOperation = 'multiply';
  e.fillStyle = d.night ? '#e8c8ff' : '#ffe2b8'; e.fillRect(X0, GY0, X1 - X0, 246 - GY0);
  e.fillStyle = 'rgba(70,60,50,1)'; e.fillRect(X0, 206, X1 - X0, 40);
  e.restore();
  // ---- door (open, glass leaf swung inside) + glass + mullions
  const dw = 58, dx = d.door === 'l' ? X0 + 6 : d.door === 'r' ? X1 - 6 - dw : 128 - dw / 2;
  const frame = d.night ? '#2a2a30' : '#5c6268';
  // deeper interior through the open door
  box(dx, 72, dw, 174, 'rgba(0,0,0,0.22)'); e.fillStyle = 'rgba(0,0,0,0.3)'; e.fillRect(dx, 72, dw, 174);
  const hingeL = d.door !== 'r';
  m.fillStyle = 'rgba(170,205,220,0.35)'; m.strokeStyle = frame; m.lineWidth = 3;
  m.beginPath();
  if (hingeL) { m.moveTo(dx + 2, 74); m.lineTo(dx + 20, 84); m.lineTo(dx + 20, 236); m.lineTo(dx + 2, 244); }
  else { m.moveTo(dx + dw - 2, 74); m.lineTo(dx + dw - 20, 84); m.lineTo(dx + dw - 20, 236); m.lineTo(dx + dw - 2, 244); }
  m.closePath(); m.fill(); m.stroke();
  box(dx - 3, 69, dw + 6, 4, frame); box(dx - 3, 69, 4, 177, frame); box(dx + dw - 1, 69, 4, 177, frame);
  box(dx, 244, dw, 2, '#8a8478');
  // window riser below the glass (not under the door)
  const wins = d.door === 'c' ? [[X0, dx - 3], [dx + dw + 3, X1]] : d.door === 'l' ? [[dx + dw + 3, X1]] : [[X0, dx - 3]];
  for (const [a, b] of wins) {
    box(a, GY1, b - a, 20, '#bdb5a8'); box(a, GY1, b - a, 3, '#e9e4dc');
    e.fillStyle = '#000'; e.fillRect(a, GY1, b - a, 20);
    // glass sheen + reflections (diffuse only)
    m.fillStyle = 'rgba(190,225,240,0.10)'; m.fillRect(a, GY0, b - a, GY1 - GY0);
    m.fillStyle = 'rgba(255,255,255,0.16)';
    for (let k = 0; k < 2; k++) { const sx = a + 10 + rng() * (b - a - 40); m.beginPath(); m.moveTo(sx, GY0); m.lineTo(sx + 22, GY0); m.lineTo(sx - 18, GY1); m.lineTo(sx - 40, GY1); m.fill(); }
    // mullions
    box(a, GY0, b - a, 3, frame); box(a, GY1 - 3, b - a, 3, frame);
    if (b - a > 120) box((a + b) / 2 - 1.5, GY0, 3, GY1 - GY0, frame);
  }
  box(0, 246, 256, 10, '#8a8478'); box(0, 54, 256, 8, '#cfc8bd'); box(0, 60, 256, 2, 'rgba(0,0,0,0.2)');
  box(0, 0, X0, 256, '#d2ccc2'); box(X1, 0, 256 - X1, 256, '#d2ccc2');
  e.fillStyle = '#000'; e.fillRect(0, 246, 256, 10); e.fillRect(0, 54, 256, 8); e.fillRect(0, 0, X0, 256); e.fillRect(X1, 0, 256 - X1, 256);
  // glass decals: opening hours + "ABIERTO" plate next to the door
  if (d.hours) {
    const hx = d.door === 'l' ? dx + dw + 34 : d.door === 'r' ? dx - 34 : 60;
    m.fillStyle = 'rgba(255,255,255,0.85)'; m.fillRect(hx - 26, 150, 52, 22);
    fitText(m, 'HORARIO', hx, 156, 48, 8, FONT2, '#333'); fitText(m, d.hours, hx, 166, 48, 8, FONT2, '#111');
    e.fillStyle = '#5a5a5a'; e.fillRect(hx - 26, 150, 52, 22);
  }
  if (d.door !== 'c') {
    const px = d.door === 'l' ? dx + dw + 26 : dx - 26;
    m.fillStyle = '#ffffff'; m.fillRect(px - 20, 118, 40, 14); fitText(m, 'ABIERTO', px, 125, 36, 10, FONT2, '#d6202a');
    e.fillStyle = '#ff5050'; e.fillRect(px - 20, 118, 40, 14);
  }
}

function drawShutter(m, d, rng, band, box, fitText) {
  // empty premises keep a faded band ("SE ALQUILA"...); closed shops show their own band (shader)
  box(8, 8, 240, 46, d.band); noise(m, 8, 8, 240, 46, 160, ['rgba(0,0,0,0.08)', 'rgba(255,255,255,0.1)'], rng);
  if (d.name) { m.save(); m.translate(128, 31); m.rotate(-0.03); fitText(m, d.name, 0, 0, 200, 26, FONT, d.ink); m.restore(); }
  else { m.fillStyle = 'rgba(0,0,0,0.12)'; for (let k = 0; k < 5; k++) m.fillRect(20 + k * 44, 20, 30, 22); }
  box(0, 54, 256, 8, '#cfc8bd');
  // shutter housing + slats
  box(6, 60, 244, 10, '#5d6066');
  const metal = new THREE.Color(d.metal);
  for (let y = 70; y < 246; y += 6) {
    const k = 0.9 + 0.1 * Math.sin(y * 0.7);
    m.fillStyle = '#' + metal.clone().multiplyScalar(k).getHexString(); m.fillRect(8, y, 240, 6);
    m.fillStyle = 'rgba(0,0,0,0.22)'; m.fillRect(8, y + 4, 240, 2);
    m.fillStyle = 'rgba(255,255,255,0.18)'; m.fillRect(8, y, 240, 1);
  }
  noise(m, 8, 70, 240, 176, 500, ['rgba(80,50,30,0.25)', 'rgba(0,0,0,0.12)', 'rgba(255,255,255,0.12)'], rng);
  box(8, 238, 240, 8, '#4d5056'); box(118, 232, 20, 12, '#2b2d31');
  // graffiti: bubble tag with outline + drips + small throw-ups
  const [word, fill, line] = d.tags;
  m.save(); m.translate(128, 150); m.rotate((rng() - 0.5) * 0.2);
  m.font = FONT(64); m.textAlign = 'center'; m.textBaseline = 'middle';
  const w = m.measureText(word).width, s = Math.min(1, 200 / w); m.scale(s, s * 1.1);
  m.lineJoin = 'round'; m.lineWidth = 14; m.strokeStyle = '#111'; m.strokeText(word, 4, 5);
  m.lineWidth = 9; m.strokeStyle = line; m.strokeText(word, 0, 0);
  m.fillStyle = fill; m.fillText(word, 0, 0);
  m.fillStyle = 'rgba(255,255,255,0.55)'; m.fillRect(-w / 2, -6, w, 4);
  m.restore();
  m.fillStyle = fill;
  for (let k = 0; k < 7; k++) { const x = 40 + rng() * 176, y = 168 + rng() * 14; m.fillRect(x, y, 3, 8 + rng() * 26); }
  m.strokeStyle = line; m.lineWidth = 3;
  for (let k = 0; k < 2; k++) { const x = 30 + rng() * 190, y = 90 + rng() * 30; m.beginPath(); m.moveTo(x, y); for (let q = 0; q < 5; q++) m.lineTo(x + q * 8 + rng() * 6, y + (q % 2 ? 10 : -4)); m.stroke(); }
  // stuck-on poster
  if (rng() < 0.7) { const px = 26 + rng() * 150; m.fillStyle = '#f4efe2'; m.fillRect(px, 196, 46, 34); m.fillStyle = '#e84a5f'; m.fillRect(px + 4, 200, 38, 10); m.fillStyle = '#333'; for (let q = 0; q < 3; q++) m.fillRect(px + 5, 214 + q * 5, 30 - q * 6, 2); }
  box(0, 0, 8, 256, '#d2ccc2'); box(248, 0, 8, 256, '#d2ccc2'); box(0, 246, 256, 10, '#8a8478');
}

function drawInterior(m, d, rng, box, fitText) {
  const X0 = 8, X1 = 248, FY = 206; // floor line
  const pick = (a) => a[(rng() * a.length) | 0];
  const shelves = (x0, x1, ys, cols, itemW = [6, 12], hMin = 8) => {
    for (const y of ys) {
      box(x0, y, x1 - x0, 4, '#6b5a48');
      for (let x = x0 + 2; x < x1 - 4;) { const w = itemW[0] + rng() * (itemW[1] - itemW[0]), h = hMin + rng() * 10; box(x, y - h, Math.min(w, x1 - 2 - x), h, pick(cols)); x += w + 1 + rng() * 2; }
    }
  };
  const counter = (x0, x1, y0, c, top = '#f2efe8') => { box(x0, y0, x1 - x0, FY - y0 + 6, c); box(x0 - 2, y0 - 4, x1 - x0 + 4, 5, top); box(x0, y0 + 6, x1 - x0, 2, 'rgba(0,0,0,0.18)'); };
  const board = (x, y, w, h, title, lines, bg = '#22282a', ink = '#f4f1e0') => {
    box(x, y, w, h, '#6b4a2e'); box(x + 2, y + 2, w - 4, h - 4, bg);
    if (title) fitText(m, title, x + w / 2, y + 9, w - 8, 10, FONT, ink);
    m.fillStyle = ink; lines.forEach((l, i) => { fitText(m, l, x + w / 2, y + 21 + i * 9, w - 8, 8, FONT2, ink); });
  };
  const person = (x, y, shirt) => { // back-of-shop silhouette (clerk / customer)
    m.fillStyle = '#6b4a3a'; m.beginPath(); m.arc(x, y, 7, 0, TAU); m.fill();
    box(x - 9, y + 7, 18, 30, shirt); box(x - 8, y + 37, 16, FY - y - 37, '#2f3a4a');
  };
  const pendant = (x, c = '#ffd27a') => { box(x - 1, 62, 2, 18, '#333'); m.fillStyle = c; m.beginPath(); m.moveTo(x - 9, 88); m.lineTo(x + 9, 88); m.lineTo(x + 5, 80); m.lineTo(x - 5, 80); m.fill(); };
  const FR = ['#ff8a1f', '#e8322b', '#ffd23f', '#5fbf3f', '#9b3fbf', '#ff5f6d'];
  const PROD = ['#e84a5f', '#4d7cff', '#ffd23f', '#20a9a3', '#ff8a1f', '#f4f1ea', '#57c46b', '#b46bff'];
  switch (d.int) {
    case 'fruit': {
      for (let r = 0; r < 3; r++) for (let k = 0; k < 4; k++) {
        const x = X0 + 12 + k * 56, y = 112 + r * 32; box(x, y + 12, 50, 14, '#a8743f');
        const c = pick(FR); m.fillStyle = c; for (let q = 0; q < 9; q++) { m.beginPath(); m.arc(x + 6 + (q % 5) * 10, y + 10 - ((q / 5) | 0) * 6, 5, 0, TAU); m.fill(); }
      }
      board(X0 + 160, 74, 64, 34, 'HOY', ['mango $1', 'papaya $2']); person(X0 + 108, 140, '#2e8b57');
      break;
    }
    case 'bread': {
      shelves(X0 + 10, X1 - 70, [110, 140, 170], ['#c8843f', '#e0a85a', '#9a5a2a', '#f0c27a'], [10, 18], 8);
      counter(X0 + 6, X1 - 10, 176, '#b07a4a'); for (let k = 0; k < 6; k++) { m.fillStyle = pick(['#e0a85a', '#c8843f', '#ffe0a0']); m.beginPath(); m.ellipse(X0 + 30 + k * 32, 172, 12, 5, 0, 0, TAU); m.fill(); }
      person(X1 - 40, 120, '#ffffff');
      break;
    }
    case 'cafe': {
      board(X0 + 30, 74, 80, 46, 'CARTA', ['café 1,5', 'cortado 1,8', 'zumo 3']);
      shelves(X0 + 130, X1 - 20, [100], ['#8a5a2b', '#f4f1ea', '#20a9a3'], [6, 10]);
      counter(X0 + 20, X1 - 20, 160, '#1f6f78');
      box(X0 + 150, 132, 40, 26, '#c9ccce'); box(X0 + 156, 138, 8, 10, '#333'); box(X0 + 176, 138, 8, 10, '#333');
      for (const x of [X0 + 60, X0 + 120, X0 + 180]) pendant(x);
      person(X0 + 100, 118, '#f4f1ea');
      break;
    }
    case 'pharmacy': {
      shelves(X0 + 6, X1 - 6, [100, 128, 156, 184], ['#ffffff', '#57c46b', '#4d7cff', '#ffd23f', '#e8f0ff'], [6, 10], 9);
      m.fillStyle = '#18a050'; m.fillRect(120, 70, 16, 40); m.fillRect(108, 82, 40, 16);
      counter(X0 + 40, X1 - 40, 180, '#e9f2ee'); person(X0 + 130, 126, '#ffffff');
      break;
    }
    case 'fashion': {
      for (let k = 0; k < 3; k++) {
        const x = X0 + 50 + k * 70, c = pick(['#ff6f7d', '#20a9a3', '#ffd23f', '#7a4dff', '#f4f1ea']);
        m.fillStyle = '#e8d8c8'; m.beginPath(); m.arc(x, 104, 8, 0, TAU); m.fill();
        m.fillStyle = c; m.beginPath(); m.moveTo(x - 14, 114); m.lineTo(x + 14, 114); m.lineTo(x + 22, 172); m.lineTo(x - 22, 172); m.fill();
        box(x - 2, 172, 4, 34, '#555'); box(x - 12, 202, 24, 4, '#555');
      }
      box(X0 + 6, 84, X1 - X0 - 12, 3, '#999');
      for (let x = X0 + 12; x < X1 - 12; x += 9) box(x, 87, 6, 18 + rng() * 10, pick(PROD));
      break;
    }
    case 'shoes': {
      for (let r = 0; r < 4; r++) { const y = 98 + r * 26; box(X0 + 10, y, X1 - X0 - 20, 3, '#ddd'); for (let k = 0; k < 7; k++) { m.fillStyle = pick(PROD); const x = X0 + 18 + k * 31; m.beginPath(); m.moveTo(x, y); m.lineTo(x + 18, y); m.lineTo(x + 18, y - 6); m.lineTo(x + 6, y - 9); m.lineTo(x, y - 9); m.fill(); } }
      box(X0 + 70, 186, 100, 20, '#3b3f8f');
      break;
    }
    case 'electro': {
      for (let r = 0; r < 2; r++) for (let k = 0; k < 4; k++) {
        const x = X0 + 16 + k * 56, y = 80 + r * 50; box(x, y, 48, 34, '#111');
        const gg = m.createLinearGradient(x, y, x + 48, y + 34); gg.addColorStop(0, pick(['#2de2e6', '#ff3d8b', '#ffd23f', '#57ff8a'])); gg.addColorStop(1, pick(['#4d7cff', '#7a4dff', '#ff8a1f']));
        m.fillStyle = gg; m.fillRect(x + 3, y + 3, 42, 28);
      }
      counter(X0 + 30, X1 - 30, 186, '#0d4f9e');
      break;
    }
    case 'salon': {
      for (let k = 0; k < 3; k++) {
        const x = X0 + 40 + k * 72; box(x - 20, 84, 40, 56, '#c9e8f5'); box(x - 22, 82, 44, 3, '#c2408f');
        box(x - 14, 150, 28, 30, '#2b2b2b'); box(x - 16, 140, 32, 12, '#2b2b2b'); box(x - 2, 180, 4, 26, '#888');
      }
      person(X0 + 112, 118, '#c2408f');
      break;
    }
    case 'flowers': {
      for (let r = 0; r < 2; r++) for (let k = 0; k < 6; k++) {
        const x = X0 + 22 + k * 38, y = 150 + r * 34; box(x - 9, y, 18, 20, '#6a7a8a');
        m.fillStyle = '#3f8f2f'; m.fillRect(x - 6, y - 14, 12, 14);
        m.fillStyle = pick(['#ff5f8f', '#ffd23f', '#ffffff', '#ff8a1f', '#b46bff', '#e8322b']);
        for (let q = 0; q < 5; q++) { m.beginPath(); m.arc(x - 8 + rng() * 16, y - 14 - rng() * 12, 5, 0, TAU); m.fill(); }
      }
      for (let k = 0; k < 5; k++) { m.fillStyle = '#4a8a36'; m.beginPath(); m.arc(X0 + 30 + k * 46, 78, 12, 0, TAU); m.fill(); box(X0 + 29 + k * 46, 62, 2, 8, '#666'); }
      break;
    }
    case 'books': {
      shelves(X0 + 6, X1 - 6, [96, 124, 152, 180], ['#c0392b', '#2e86de', '#27ae60', '#f1c40f', '#8e44ad', '#ecf0f1', '#d35400', '#34495e'], [3, 6], 14);
      box(X0 + 70, 188, 100, 18, '#5a3b2a');
      break;
    }
    case 'icecream': {
      counter(X0 + 14, X1 - 14, 150, '#ffffff', '#cfe8f0');
      box(X0 + 20, 132, X1 - X0 - 40, 18, 'rgba(200,235,245,0.7)');
      for (let k = 0; k < 8; k++) { box(X0 + 24 + k * 25, 138, 22, 10, pick(['#ffe066', '#ff9ec4', '#f4e1c1', '#8a5a2b', '#b5f0a8', '#ff8a1f', '#ffffff'])); }
      board(X0 + 70, 74, 100, 44, 'HELADOS', ['1 bola $1,5', '2 bolas $2,5']);
      person(X0 + 40, 104, '#ff9ec4');
      break;
    }
    case 'bank': {
      box(X0 + 6, 80, X1 - X0 - 12, 30, '#0b3d5c'); fitText(m, 'BANCO PALMERA', 128, 95, 180, 16, FONT, '#ffd166');
      counter(X0 + 20, X1 - 60, 160, '#cfd8dc'); for (let k = 0; k < 3; k++) box(X0 + 50 + k * 50, 126, 3, 34, 'rgba(255,255,255,0.6)');
      box(X1 - 50, 120, 34, 86, '#5a6670'); box(X1 - 44, 128, 22, 16, '#7ff3ff'); box(X1 - 44, 150, 22, 10, '#333');
      person(X0 + 75, 118, '#0b3d5c');
      break;
    }
    case 'surf': {
      for (let k = 0; k < 6; k++) {
        const x = X0 + 24 + k * 36, c = pick(['#ff3d8b', '#2de2e6', '#ffd23f', '#ffffff', '#ff8a1f', '#57c46b']);
        m.fillStyle = c; m.beginPath(); m.ellipse(x, 140, 12, 64, 0, 0, TAU); m.fill();
        m.fillStyle = 'rgba(0,0,0,0.25)'; m.fillRect(x - 1, 80, 2, 120);
      }
      break;
    }
    case 'kiosk': {
      for (let r = 0; r < 4; r++) for (let k = 0; k < 6; k++) box(X0 + 10 + k * 24, 82 + r * 28, 20, 24, pick(PROD));
      box(X1 - 70, 76, 58, 130, '#ff8a1f'); box(X1 - 64, 84, 46, 110, 'rgba(255,255,255,0.35)');
      fitText(m, 'MANGO', X1 - 41, 80, 50, 9, FONT, '#fff'); for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) box(X1 - 62 + k * 11, 92 + r * 26, 8, 18, pick(['#ff8a1f', '#ffd23f', '#e84a5f']));
      break;
    }
    case 'office': {
      for (let k = 0; k < 2; k++) {
        const x = X0 + 40 + k * 110; box(x - 30, 160, 60, 6, '#8a6a4a'); box(x - 26, 166, 4, 40, '#555'); box(x + 22, 166, 4, 40, '#555');
        box(x - 12, 136, 24, 18, '#222'); box(x - 10, 138, 20, 14, '#9fd0ff'); person(x + 4, 120, '#2f6b3a');
      }
      m.fillStyle = '#3f8f2f'; m.beginPath(); m.arc(X1 - 24, 160, 14, 0, TAU); m.fill(); box(X1 - 30, 172, 12, 34, '#8a6a4a');
      box(X0 + 60, 74, 110, 20, '#2f6b3a'); fitText(m, 'SEGUROS TORTUGA', X0 + 115, 84, 104, 10, FONT, '#e8ffd8');
      break;
    }
    case 'optics': {
      for (let r = 0; r < 4; r++) for (let k = 0; k < 6; k++) {
        const x = X0 + 26 + k * 36, y = 88 + r * 26; m.strokeStyle = pick(['#222', '#8a5a2b', '#c0392b', '#2e86de']); m.lineWidth = 2.5;
        m.beginPath(); m.arc(x - 6, y, 5, 0, TAU); m.stroke(); m.beginPath(); m.arc(x + 6, y, 5, 0, TAU); m.stroke();
      }
      box(X0 + 60, 190, 120, 16, '#22252b');
      break;
    }
    case 'laundry': {
      for (let k = 0; k < 4; k++) { const x = X0 + 34 + k * 56; box(x - 24, 140, 48, 66, '#ffffff'); m.fillStyle = '#9fd8ff'; m.beginPath(); m.arc(x, 172, 16, 0, TAU); m.fill(); m.strokeStyle = '#777'; m.lineWidth = 3; m.stroke(); }
      for (let k = 0; k < 4; k++) box(X0 + 10 + k * 60, 96, 50, 30, '#ffffff');
      break;
    }
    case 'hardware': {
      box(X0 + 6, 76, X1 - X0 - 12, 70, '#b08a5a'); m.fillStyle = 'rgba(0,0,0,0.25)'; for (let y = 82; y < 146; y += 8) for (let x = X0 + 10; x < X1 - 10; x += 8) m.fillRect(x, y, 2, 2);
      for (let k = 0; k < 9; k++) { const x = X0 + 20 + k * 25; box(x, 86 + rng() * 10, 4, 34, pick(['#d35400', '#333', '#c0392b', '#f1c40f'])); box(x - 5, 84, 14, 6, '#666'); }
      shelves(X0 + 10, X1 - 10, [176, 200], ['#d35400', '#7f8c8d', '#f1c40f', '#2e86de'], [10, 18]);
      break;
    }
    case 'bar': {
      box(X0 + 6, 76, X1 - X0 - 12, 70, '#2a160c');
      for (let r = 0; r < 2; r++) { box(X0 + 10, 108 + r * 32, X1 - X0 - 20, 3, '#ffb347'); for (let x = X0 + 14; x < X1 - 14; x += 10) { box(x, 92 + r * 32, 6, 16, pick(['#ffb347', '#7fd36f', '#ffd27a', '#e84a5f', '#d9f0ff'])); } }
      box(X0 + 80, 78, 80, 12, '#ffb347'); fitText(m, 'CERVEZA FARO', X0 + 120, 84, 76, 9, FONT, '#3a1d12');
      counter(X0 + 6, X1 - 6, 166, '#5a2e18', '#a8703f');
      for (const x of [X0 + 50, X0 + 120, X0 + 190]) { pendant(x, '#ffb347'); box(x - 6, 190, 12, 4, '#222'); box(x - 1, 194, 2, 12, '#222'); }
      person(X0 + 150, 122, '#f4f1ea');
      break;
    }
    case 'bodega': {
      for (let k = 0; k < 2; k++) { const x = X0 + 10 + k * 56; box(x, 74, 50, 132, '#cfd8dc'); for (let r = 0; r < 5; r++) for (let q = 0; q < 5; q++) box(x + 4 + q * 9, 80 + r * 25, 7, 18, pick(['#ff8a1f', '#e84a5f', '#4d7cff', '#57c46b', '#ffd23f', '#2de2e6'])); box(x, 74, 50, 132, 'rgba(220,245,255,0.25)'); }
      shelves(X0 + 124, X1 - 10, [110, 140, 170], PROD, [6, 12]);
      box(X0 + 124, 182, X1 - X0 - 134, 24, '#c0392b');
      break;
    }
    case 'cocktail': {
      const gg = m.createLinearGradient(X0, 62, X1, 206); gg.addColorStop(0, '#5a1a6a'); gg.addColorStop(1, '#1a2a6a'); m.fillStyle = gg; m.fillRect(X0, 62, X1 - X0, 144);
      m.strokeStyle = '#ff6ad5'; m.lineWidth = 4; m.beginPath(); m.moveTo(X0 + 90, 80); m.lineTo(X0 + 130, 80); m.lineTo(X0 + 110, 104); m.closePath(); m.stroke(); box(X0 + 108, 104, 4, 20, '#ff6ad5'); box(X0 + 98, 124, 24, 3, '#ff6ad5');
      for (let x = X0 + 14; x < X1 - 14; x += 11) box(x, 140, 6, 14, pick(['#2de2e6', '#ff6ad5', '#ffd27a', '#b46bff']));
      box(X0 + 10, 154, X1 - X0 - 20, 3, '#2de2e6');
      for (const x of [X0 + 50, X0 + 180]) { m.fillStyle = '#111'; m.beginPath(); m.ellipse(x, 182, 20, 5, 0, 0, TAU); m.fill(); box(x - 2, 182, 4, 24, '#111'); }
      person(X0 + 118, 150, '#ff6ad5');
      break;
    }
    case 'pizza': {
      m.fillStyle = '#b8a090'; m.beginPath(); m.arc(X0 + 70, 150, 46, Math.PI, 0); m.lineTo(X0 + 116, 196); m.lineTo(X0 + 24, 196); m.fill();
      const fg = m.createRadialGradient(X0 + 70, 168, 4, X0 + 70, 168, 30); fg.addColorStop(0, '#fff2a0'); fg.addColorStop(0.5, '#ff8a1f'); fg.addColorStop(1, '#5a1a0a');
      m.fillStyle = fg; m.beginPath(); m.arc(X0 + 70, 176, 26, Math.PI, 0); m.fill();
      board(X0 + 140, 74, 90, 50, 'PIZZAS', ['margarita $6', 'tropical $8', 'del volcán $9']);
      counter(X0 + 130, X1 - 10, 168, '#b8321f'); person(X0 + 186, 132, '#ffffff');
      break;
    }
    case 'chicken': {
      for (let k = 0; k < 3; k++) board(X0 + 12 + k * 76, 72, 70, 40, ['POLLO', 'COMBOS', 'BEBIDAS'][k], [['1/2 pollo $5', 'entero $9'], ['loco $7', 'muy loco $10'], ['Mango Cola', 'agua']][k], '#c0161b', '#ffe066');
      box(X0 + 20, 122, 80, 40, '#3a1a0a'); const rg = m.createLinearGradient(0, 122, 0, 162); rg.addColorStop(0, '#ffcf6a'); rg.addColorStop(1, '#ff6a1f'); m.fillStyle = rg; m.fillRect(X0 + 24, 126, 72, 32);
      for (let k = 0; k < 4; k++) { m.fillStyle = '#a8501f'; m.beginPath(); m.ellipse(X0 + 34 + k * 17, 142, 7, 5, 0, 0, TAU); m.fill(); }
      counter(X0 + 10, X1 - 10, 172, '#ffcf1f', '#c0161b'); person(X0 + 160, 128, '#c0161b');
      break;
    }
    case 'tacos': {
      for (let k = 0; k < 9; k++) { m.fillStyle = pick(['#ff3d8b', '#ffd23f', '#2de2e6', '#57c46b', '#ff8a1f']); const x = X0 + 10 + k * 26; m.beginPath(); m.moveTo(x, 66); m.lineTo(x + 22, 66); m.lineTo(x + 18, 82); m.lineTo(x + 4, 82); m.fill(); }
      board(X0 + 40, 92, 90, 46, 'TACOS', ['al pastor $1,5', 'de pescado $2']);
      counter(X0 + 10, X1 - 10, 170, '#1f8a70', '#ffe066'); person(X0 + 180, 128, '#ffe066');
      break;
    }
    case 'arcade': {
      for (let k = 0; k < 4; k++) {
        const x = X0 + 14 + k * 58; box(x, 96, 46, 110, pick(['#2a1a4a', '#3a0a2a', '#0a2a3a']));
        const gg = m.createLinearGradient(x, 104, x, 140); gg.addColorStop(0, pick(['#2de2e6', '#ff3d8b', '#ffd23f'])); gg.addColorStop(1, pick(['#7a4dff', '#57ff8a']));
        m.fillStyle = gg; m.fillRect(x + 6, 106, 34, 30); box(x + 4, 96, 38, 8, pick(['#ff3d8b', '#2de2e6', '#ffd23f'])); box(x + 10, 146, 26, 6, '#888');
      }
      break;
    }
    case 'lobby': {
      box(X0 + 60, 160, 120, 46, '#cfd8dc'); box(X0 + 58, 156, 124, 5, '#ffffff');
      for (const x of [X0 + 20, X1 - 20]) { m.fillStyle = '#3f8f2f'; m.beginPath(); m.arc(x, 150, 14, 0, TAU); m.fill(); box(x - 7, 162, 14, 44, '#8a8a8a'); }
      box(X0 + 90, 80, 60, 36, '#9aa6ae'); person(X0 + 120, 130, '#2f3a4a');
      break;
    }
    case 'guns': {
      box(X0 + 6, 76, X1 - X0 - 12, 86, '#3a2a20');
      for (let k = 0; k < 6; k++) { const y = 86 + k * 13; box(X0 + 20, y, 140, 4, '#1a1a1a'); box(X0 + 120, y + 3, 30, 6, '#5a3a22'); }
      counter(X0 + 10, X1 - 10, 172, '#5a3a22', '#8a6a4a'); person(X0 + 190, 128, '#3a3a3a');
      break;
    }
    case 'cinema': {
      for (let k = 0; k < 3; k++) { const x = X0 + 14 + k * 76; box(x, 72, 60, 84, '#111'); box(x + 4, 76, 52, 76, pick(['#ff3d8b', '#2de2e6', '#ffb347', '#7a4dff'])); box(x + 8, 126, 44, 18, 'rgba(0,0,0,0.45)'); }
      counter(X0 + 40, X1 - 40, 176, '#7a0f1c', '#ffd166');
      break;
    }
    default: break;
  }
}

function makeGlowTexture() {
  return canvasTexture(128, 128, (ctx, w, h) => {
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.35, 'rgba(255,255,255,0.45)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  });
}

// ---------------------------------------------------------------------------------------------
// Materials
// ---------------------------------------------------------------------------------------------
// Shared world lighting injected into every static world material (Lambert):
//  - far "city shadow": a sun-space depth map of all buildings covering the whole city, used beyond the
//    dynamic shadow box that follows the player (aerial / long views get building shadows too)
//  - street-lamp light: a baked 2D light grid (1 texel ≈ 1.5 m) lights ground, facades, props and foliage
//    at night with a soft falloff (replaces the flat additive decals)
const WL_VERT_PARS = `
uniform mat4 uFarShMat; uniform mat4 uDynShMat;
varying vec3 vFarSP; varying vec3 vWPos; varying vec3 vDynSP;`;
const WL_VERT = `
{
  vec4 wlW = modelMatrix * vec4(transformed, 1.0);
  vWPos = wlW.xyz;
  vec3 wlN = normalize(mat3(modelMatrix) * objectNormal);
  vec4 wlS = uFarShMat * vec4(wlW.xyz + wlN * 0.9, 1.0);
  vFarSP = wlS.xyz * 0.5 + 0.5;
  vDynSP = (uDynShMat * wlW).xyz;
}`;
const WL_FRAG_PARS = `
uniform sampler2D uFarShMap; uniform float uFarShOn; uniform vec2 uFarShTexel;
uniform sampler2D uLampGrid; uniform float uLampOn; uniform vec3 uLampCol;
varying vec3 vFarSP; varying vec3 vWPos; varying vec3 vDynSP;`;
const WL_FRAG = `
{
  if (uFarShOn > 0.001) {
    // blend in only where the fragment falls outside (or near the border of) the dynamic shadow map
    vec2 wlD = abs(vDynSP.xy - 0.5) * 2.0;
    float wlB = max(smoothstep(0.78, 0.97, max(wlD.x, wlD.y)), step(1.0, vDynSP.z)) * uFarShOn;
    if (wlB > 0.001 && vFarSP.x > 0.0 && vFarSP.x < 1.0 && vFarSP.y > 0.0 && vFarSP.y < 1.0) {
      float wlZ = vFarSP.z - 0.0004;
      float wlS = step(wlZ, texture2D(uFarShMap, vFarSP.xy + vec2(-0.6, -0.6) * uFarShTexel).r)
                + step(wlZ, texture2D(uFarShMap, vFarSP.xy + vec2(0.6, -0.6) * uFarShTexel).r)
                + step(wlZ, texture2D(uFarShMap, vFarSP.xy + vec2(-0.6, 0.6) * uFarShTexel).r)
                + step(wlZ, texture2D(uFarShMap, vFarSP.xy + vec2(0.6, 0.6) * uFarShTexel).r);
      reflectedLight.directDiffuse *= mix(1.0, wlS * 0.25, wlB);
    }
  }
  if (uLampOn > 0.001) {
    float wlL = texture2D(uLampGrid, (vWPos.xz + 600.0) / 1200.0).r;
    if (wlL > 0.002) {
      vec3 wlN = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
      float wlH = 1.0 - smoothstep(0.5, 9.0, vWPos.y);
      float wlF = 0.45 + 0.55 * max(wlN.y, 0.0);
      reflectedLight.directDiffuse += (diffuseColor.rgb + 0.05) * uLampCol * (wlL * wlL * 1.5 + wlL * 0.12) * wlH * wlF * uLampOn;
    }
  }
}`;
function injectWorldLight(sh, U) {
  Object.assign(sh.uniforms, {
    uFarShMat: U.uFarShMat, uDynShMat: U.uDynShMat, uFarShMap: U.uFarShMap, uFarShOn: U.uFarShOn, uFarShTexel: U.uFarShTexel,
    uLampGrid: U.uLampGrid, uLampOn: U.uLampOn, uLampCol: U.uLampCol,
  });
  sh.vertexShader = sh.vertexShader
    .replace('#include <common>', '#include <common>' + WL_VERT_PARS)
    .replace('#include <project_vertex>', '#include <project_vertex>' + WL_VERT);
  sh.fragmentShader = sh.fragmentShader
    .replace('#include <common>', '#include <common>' + WL_FRAG_PARS)
    .replace('#include <aomap_fragment>', WL_FRAG + '\n#include <aomap_fragment>');
}

// Shop fronts (facade tile 10): the cell of the shop atlas (makeShopAtlas) is chosen per shop from the face seed
// (aTile / 16) and the shop index along the face (floor(u * 4)), with the same integer hash as shopInfo() in JS.
// Closed shops (outside their hours / empty premises) show a roll-down shutter below their own sign band.
const SHOP_GLSL_FN = `
uint shHash(uint s, uint i) {
  uint h = s * 747796405u + i * 2891336453u + 12345u;
  h ^= h >> 16u; h *= 2246822519u; h ^= h >> 13u; h *= 3266489917u; h ^= h >> 16u;
  return h;
}`;
const SHOP_GLSL_MAP = `
bool shOn = atI > 9.5 && atI < 10.5;
float shOpen = 0.0, shSignF = 0.0; vec2 shUv = vec2(0.0);
vec2 shDx = dFdx(vAtUv) * vec2(4.0 * 0.98 / 8.0, 0.992 / 5.0), shDy = dFdy(vAtUv) * vec2(4.0 * 0.98 / 8.0, 0.992 / 5.0);
if (shOn) {
  uint shSeed = uint(floor(atRaw / 16.0 + 0.001));
  float shU = vAtUv.x * 4.0;
  uint shIdx = uint(max(floor(shU + 0.0005), 0.0));
  float shV = clamp(vAtUv.y, 0.0, 1.0);
  uint h = shHash(shSeed, shIdx);
  float cat = float(h & 1023u) / 1024.0, j = float((h >> 20u) & 255u) / 255.0;
  float shut = 16.0 + float((h >> 14u) & 7u), cell;
  if (shSeed >= ${SHOP_FORCE}u) { cell = float(shSeed - ${SHOP_FORCE}u); shOpen = 1.0; }
  else if (cat < 0.15) { cell = shut; shOpen = 0.0; }
  else if (cat < 0.42) {
    cell = 24.0 + float((h >> 10u) & 7u);
    shOpen = (cell == 25.0 || cell == 29.0 || uHour >= 11.0 + j * 2.0 || uHour < 2.5 + j * 2.0) ? 1.0 : 0.0;
  } else {
    uint dv = (h >> 10u) % 18u;
    cell = dv < 16u ? float(dv) : float(dv + 22u);
    bool fixedH = dv == 0u || dv == 2u || dv == 8u || dv == 10u;
    float o0 = fixedH ? 8.0 : 7.5 + j * 1.5, o1 = fixedH ? 21.0 : 20.5 + fract(j * 7.31) * 1.5;
    shOpen = (uHour >= o0 && uHour < o1) ? 1.0 : 0.0;
  }
  shSignF = step(${SHOP_SIGN_V.toFixed(5)}, shV);
  if (shOpen < 0.5 && shSignF < 0.5) cell = shut;
  vec2 shC = vec2(mod(cell, 8.0), floor(cell / 8.0 + 0.001));
  shUv = vec2((shC.x + 0.01 + fract(shU) * 0.98) / 8.0, (4.0 - shC.y + 0.004 + shV * 0.992) / 5.0);
  sampledDiffuseColor = textureGrad(uShopMap, shUv, shDx, shDy);
}`;

// Atlas material: per-vertex 'aTile' selects a 4x4 atlas cell, uv repeats inside it (fract + textureGrad).
function patchAtlasMaterial(mat, U, { rm = false, emi = false, reflect = false, key = 'atlas' } = {}) {
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uNight: U.uNight, uSkyZenith: U.uSkyZenith, uSkyHorizon: U.uSkyHorizon, uSunDirW: U.uSunDirW, uSunCol: U.uSunCol, uLitFrac: U.uLitFrac, uLitEpoch: U.uLitEpoch });
    if (rm) sh.uniforms.uRM = { value: rm };
    if (emi) Object.assign(sh.uniforms, { uShopMap: U.uShopMap, uShopEmi: U.uShopEmi, uHour: U.uHour });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aTile;\nvarying vec2 vAtUv;\nvarying float vAtTile;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvAtUv = uv; vAtTile = aTile;');
    let f = sh.fragmentShader
      .replace('#include <common>', `#include <common>
uniform float uNight; uniform vec3 uSkyZenith; uniform vec3 uSkyHorizon; uniform vec3 uSunDirW; uniform vec3 uSunCol;
uniform float uLitFrac; uniform float uLitEpoch;
${rm ? 'uniform sampler2D uRM;' : ''}
${emi ? 'uniform sampler2D uShopMap; uniform sampler2D uShopEmi; uniform float uHour;' : ''}
varying vec2 vAtUv; varying float vAtTile;
float atHash(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
${emi ? SHOP_GLSL_FN : ''}`)
      .replace('#include <map_fragment>', `
// aTile = atlas tile (0-15) + 16 * shop-face seed (shop fronts only)
float atRaw = floor(vAtTile + 0.5);
float atI = mod(atRaw, 16.0);
vec2 atOff = vec2(mod(atI, 4.0), 3.0 - floor(atI / 4.0)) * 0.25;
vec2 atUv = atOff + 0.004 + fract(vAtUv) * 0.242;
vec2 atDx = dFdx(vAtUv) * 0.242; vec2 atDy = dFdy(vAtUv) * 0.242;
vec4 sampledDiffuseColor = textureGrad(map, atUv, atDx, atDy);
${emi ? SHOP_GLSL_MAP : ''}
diffuseColor *= sampledDiffuseColor;
${rm ? 'vec4 atRM = textureGrad(uRM, atUv, atDx, atDy);' : ''}
`);
    if (emi) f = f.replace('#include <emissivemap_fragment>', `
// night windows: each pane has a threshold (atRM.r, 1 = never lit). The threshold is re-scrambled per facade
// repetition so whole floors never switch together; the lit fraction follows the hour (busy evening, few
// late-night windows) and a few panes toggle every ~10 game minutes.
float atLit = 0.0;
vec3 atTint = vec3(1.0);
{
  // per-window id (facade repetition + 4x4 cell); thresholds stay monotone in atRM.r so filtered pane
  // borders fade out cleanly instead of sparkling
  vec2 atRep = floor(vAtUv + 0.001);
  vec2 atCell = floor(fract(vAtUv) * 4.0);
  vec3 atWin = vec3(atRep * 4.0 + atCell, atI);
  float atH = atHash(atWin);
  float atR = atRM.r;
  float atThr = atR + (atH - 0.5) * 0.6 * (1.0 - smoothstep(0.9, 0.985, atR));
  atLit = step(atThr, uLitFrac);
  if (atHash(atWin + vec3(17.0, 3.0, uLitEpoch)) < 0.04 && atR < 0.9) atLit = 1.0 - atLit;
  atLit *= step(0.02, uNight);
  float atC = fract(atH * 13.7);
  atTint = atC < 0.62 ? vec3(1.0, 0.56, 0.24) : atC < 0.78 ? vec3(1.0, 0.74, 0.46) : atC < 0.88 ? vec3(0.42, 0.62, 1.0)
         : atC < 0.95 ? vec3(0.62, 1.0, 0.72) : vec3(1.0, 0.45, 0.85);
  atTint *= 0.5 + 0.25 * fract(atH * 41.3);
}
if (shOn) {
  // shop fronts: lit interior while open (dimmer by day), sign band lit only while open; shutters stay dark
  vec3 shE = textureGrad(uShopEmi, shUv, shDx, shDy).rgb;
  float shWin = smoothstep(0.02, 0.1, dot(shE, vec3(0.333))) * (1.0 - shSignF);
  totalEmissiveRadiance = shE * shOpen * mix(mix(0.3, 1.05, uNight), mix(0.12, 2.0, uNight), shSignF);
  atRM.b = shOpen * shWin * mix(0.32, 0.12, uNight);
  atLit = 0.0;
} else {
  vec3 atE = textureGrad(emissiveMap, atUv, atDx, atDy).rgb;
  float atLum = dot(atE, vec3(0.299, 0.587, 0.114));
  totalEmissiveRadiance = vec3(atLum) * atTint * atLit * 1.15;
}`);
    if (reflect) f = f.replace('#include <opaque_fragment>', `
{
  vec3 vN = normalize(normal);
  vec3 vV = normalize(vViewPosition);
  vec3 rV = reflect(-vV, vN);
  vec3 rW = (vec4(rV, 0.0) * viewMatrix).xyz;
  float fres = 0.06 + 0.94 * pow(1.0 - max(dot(vN, vV), 0.0), 4.0);
  vec3 sky = mix(uSkyHorizon * 0.8, uSkyZenith, smoothstep(0.0, 0.6, rW.y));
  sky = mix(sky, uSkyHorizon * 0.35 + vec3(0.03), 1.0 - smoothstep(-0.25, 0.0, rW.y));
  float sunS = pow(max(dot(rW, uSunDirW), 0.0), 350.0);
  float glass = atRM.b * (1.0 - atLit * 0.7);
  outgoingLight = mix(outgoingLight, sky * 0.85, glass * fres * 0.55) + glass * (sky * 0.1 + uSunCol * sunS * 6.0);
}
#include <opaque_fragment>`);
    sh.fragmentShader = f;
    injectWorldLight(sh, U);
  };
  mat.customProgramCacheKey = () => key;
  return mat;
}

function patchProp(mat, U) {
  mat.onBeforeCompile = (sh) => { injectWorldLight(sh, U); };
  mat.customProgramCacheKey = () => 'prop';
  return mat;
}

function patchFoliage(mat, U) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = U.uTime; sh.uniforms.uDayOpen = U.uDayOpen;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aSway;\nuniform float uTime; uniform float uDayOpen;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
float swA = max(aSway, 0.0);
float swP = uTime * 1.3 + position.x * 0.07 + position.z * 0.05;
transformed.x += sin(swP) * swA * 0.22 + sin(swP * 2.7) * max(swA - 1.0, 0.0) * 0.12;
transformed.z += cos(swP * 0.8) * swA * 0.16;
transformed.y += sin(swP * 3.1) * max(swA - 1.0, 0.0) * 0.1;
// aSway = -1: day-only street props (café tables, fruit / flower stands) are folded away outside 8:00-21:00
if (aSway < -0.5 && uDayOpen < 0.5) transformed = vec3(0.0, -60.0, 0.0);`);
    injectWorldLight(sh, U);
  };
  mat.customProgramCacheKey = () => 'foliage';
  return mat;
}

function patchSign(mat, U) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uDayOpen = U.uDayOpen;
    // quads emitted with u + 10 are day-only (A-frame boards of day shops): folded away outside 8:00-21:00
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uDayOpen;')
      .replace('#include <uv_vertex>', `#include <uv_vertex>
#ifdef USE_MAP
if (uv.x > 5.0) vMapUv.x -= 10.0;
#endif
#ifdef USE_EMISSIVEMAP
if (uv.x > 5.0) vEmissiveMapUv.x -= 10.0;
#endif`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
if (uv.x > 5.0 && uDayOpen < 0.5) transformed = vec3(0.0, -60.0, 0.0);`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', `
#ifdef USE_EMISSIVEMAP
  totalEmissiveRadiance *= texture2D(emissiveMap, vEmissiveMapUv).rgb * vColor.rgb;
#endif`);
  };
  mat.customProgramCacheKey = () => 'sign';
  return mat;
}

// ---------------------------------------------------------------------------------------------
// Templates (procedural props merged into chunk geometry)
// ---------------------------------------------------------------------------------------------
function makeTemplates() {
  const T = {};
  const cyl = (rt, rb, h, seg = 6) => new THREE.CylinderGeometry(rt, rb, Math.max(h, 0.01), Math.min(seg, 8), 1, h > 1.5);
  const boxG = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  // palms (foliage bucket, with sway)
  const palm = (h, bend, seed) => {
    const rng = makeRng(seed); const t = new Template();
    const verts = [], tris = [], cols = [];
    const LV = 5, RS = 5;
    for (let i = 0; i <= LV; i++) {
      const s = i / LV, y = s * h, ox = bend * s * s * h * 0.12, rad = lerp(0.3, 0.17, s);
      for (let k = 0; k < RS; k++) { const a = k / RS * TAU; verts.push([ox + Math.cos(a) * rad, y, Math.sin(a) * rad]); cols.push(i % 2 ? '#8a6a48' : '#6f533a'); }
    }
    for (let i = 0; i < LV; i++) for (let k = 0; k < RS; k++) {
      const a = i * RS + k, b = i * RS + (k + 1) % RS, c = a + RS, d = b + RS;
      tris.push([a, c, b], [b, c, d]);
    }
    t.raw(verts, tris, (k) => cols[k], (P) => (P[1] / h) * 0.9 * (h / 10));
    const top = [bend * h * 0.12, h, 0];
    const fronds = 7 + ((rng() * 2) | 0);
    for (let f = 0; f < fronds; f++) {
      const a = f / fronds * TAU + rng() * 0.3, L = 3.2 + rng() * 1.4, lift = 0.5 + rng() * 0.7;
      const dx = Math.cos(a), dz = Math.sin(a), px = -dz, pz = dx;
      const fv = [], ft = [], fc = [];
      const N = 4;
      for (let i = 0; i <= N; i++) {
        const s = i / N;
        const cx = top[0] + dx * s * L, cz = top[2] + dz * s * L, cy = top[1] + Math.sin(s * Math.PI * 0.55) * lift - s * s * (1.6 + rng() * 0.6);
        const w = 0.62 * Math.sin(Math.PI * (s * 0.88 + 0.08));
        fv.push([cx + px * w, cy - w * 0.35, cz + pz * w], [cx, cy + 0.08, cz], [cx - px * w, cy - w * 0.35, cz - pz * w]);
        const g1 = new THREE.Color('#3f8f2f').lerp(new THREE.Color('#9ccf4a'), s * 0.6 + rng() * 0.15);
        const g0 = g1.clone().multiplyScalar(0.7);
        fc.push('#' + g1.getHexString(), '#' + g0.getHexString(), '#' + g1.getHexString());
      }
      for (let i = 0; i < N; i++) { const b = i * 3; ft.push([b, b + 3, b + 1], [b + 1, b + 3, b + 4], [b + 1, b + 4, b + 2], [b + 2, b + 4, b + 5]); }
      t.raw(fv, ft, (k) => fc[k], (P) => 0.9 * (h / 10) + 0.6 * Math.hypot(P[0] - top[0], P[2] - top[2]) / L + 1.0 * 0);
    }
    for (let k = 0; k < 2; k++) t.add(new THREE.OctahedronGeometry(0.22, 0), M4(top[0] + Math.cos(k * 2.7) * 0.25, h - 0.35, Math.sin(k * 2.7) * 0.25), '#5a3d1e', 0.9 * h / 10);
    return t;
  };
  T.palms = [palm(8, 1.2, 1), palm(10.5, -0.8, 2), palm(12.5, 1.6, 3), palm(7, 0.3, 4)];
  // far palm proxy (~18 tris instead of ~190): straight 3-sided trunk + 6 single-quad drooping fronds
  const palmFar = (h, bend, seed) => {
    const rng = makeRng(seed + 50); const t = new Template();
    const tx = bend * h * 0.12, verts = [], tris = [], cols = [];
    for (let k = 0; k < 3; k++) { const a = k / 3 * TAU; verts.push([Math.cos(a) * 0.3, 0, Math.sin(a) * 0.3], [tx + Math.cos(a) * 0.18, h, Math.sin(a) * 0.18]); cols.push('#6f533a', '#8a6a48'); }
    for (let k = 0; k < 3; k++) { const a = k * 2, b = ((k + 1) % 3) * 2; tris.push([a, a + 1, b], [b, a + 1, b + 1]); }
    t.raw(verts, tris, (k) => cols[k], (P) => (P[1] / h) * 0.9 * (h / 10));
    for (let f = 0; f < 6; f++) {
      const a = f / 6 * TAU + rng() * 0.4, L = 3.6 + rng() * 0.8, dx = Math.cos(a), dz = Math.sin(a), px = -dz, pz = dx;
      const fv = [[tx, h + 0.1, 0], [tx + dx * L * 0.5 + px * 0.7, h + 0.25, dz * L * 0.5 + pz * 0.7], [tx + dx * L, h - 1.6, dz * L], [tx + dx * L * 0.5 - px * 0.7, h + 0.25, dz * L * 0.5 - pz * 0.7]];
      t.raw(fv, [[0, 1, 2], [0, 2, 3]], (k) => (k === 2 ? '#7fb544' : k === 0 ? '#3a7a2a' : '#4f9a36'), (P) => 0.9 * (h / 10) + 0.6 * Math.hypot(P[0] - tx, P[2]) / L);
    }
    return t;
  };
  T.palmsFar = [palmFar(8, 1.2, 1), palmFar(10.5, -0.8, 2), palmFar(12.5, 1.6, 3), palmFar(7, 0.3, 4)];
  // broadleaf tree
  const tree = (seed, h) => {
    const rng = makeRng(seed); const t = new Template();
    t.add(new THREE.CylinderGeometry(0.16, 0.26, h, 5, 1, true), M4(0, h / 2, 0), '#6b4e35', 0);
    const greens = ['#3f7d2f', '#4c8f36', '#5a9a3a', '#3a6e2a', '#6aa846'];
    for (let k = 0; k < 4; k++) {
      const r = 1.5 + rng() * 0.9; const a = rng() * TAU, d = k ? 0.9 + rng() * 0.6 : 0;
      t.add(new THREE.IcosahedronGeometry(r, 0), M4(Math.cos(a) * d, h + 0.6 + rng() * 1.4, Math.sin(a) * d, 0, 0, 0, 1, 0.85, 1), greens[(rng() * greens.length) | 0], 0.35);
    }
    return t;
  };
  T.trees = [tree(11, 3.2), tree(12, 4), tree(13, 2.8)];
  const treeFar = (h) => new Template().add(new THREE.CylinderGeometry(0.16, 0.26, h, 3, 1, true), M4(0, h / 2, 0), '#6b4e35', 0)
    .add(new THREE.IcosahedronGeometry(2.2, 0), M4(0, h + 1.3, 0, 0.3, 0.5, 0, 1.25, 0.95, 1.25), '#4a8a34', 0.35);
  T.treesFar = [treeFar(3.2), treeFar(4), treeFar(2.8)];
  T.farTree = new Template().add(new THREE.ConeGeometry(2.2, 6, 5), M4(0, 5, 0), '#3f6e30', 0.1).add(new THREE.CylinderGeometry(0.2, 0.3, 2.2, 4, 1, true), M4(0, 1.1, 0), '#5a4330', 0);
  T.farPalm = new Template().add(new THREE.CylinderGeometry(0.2, 0.3, 9, 4, 1, true), M4(0, 4.5, 0), '#6f533a', 0.5).add(new THREE.ConeGeometry(3, 1.6, 6), M4(0, 9, 0), '#4f8f35', 1.0);
  T.bush = new Template().add(new THREE.IcosahedronGeometry(0.9, 0), M4(0, 0.6, 0, 0, 0, 0, 1.3, 0.8, 1), '#4a8a36', 0.15).add(new THREE.IcosahedronGeometry(0.6, 0), M4(0.7, 0.5, 0.2), '#5b9e3f', 0.15);
  T.flowerBush = new Template().add(new THREE.IcosahedronGeometry(0.8, 0), M4(0, 0.6, 0, 0, 0, 0, 1.2, 0.8, 1), (k) => (k % 5 === 0 ? '#ff5f8f' : '#4a8a36'), 0.15);
  // street lamp (prop): arm along +z
  T.lamp = new Template()
    .add(boxG(0.5, 0.7, 0.5), M4(0, 0.35, 0), '#3a3f44')
    .add(cyl(0.09, 0.14, 7.6, 5), M4(0, 3.8, 0), '#4a5056')
    .add(boxG(0.1, 0.1, 2.2), M4(0, 7.45, 1.05), '#4a5056')
    .add(boxG(0.42, 0.18, 0.8), M4(0, 7.42, 2.1), '#2f3337');
  T.lampPark = new Template()
    .add(cyl(0.07, 0.1, 3.6, 8), M4(0, 1.8, 0), '#24302c')
    .add(cyl(0.28, 0.12, 0.25, 8), M4(0, 3.9, 0), '#24302c');
  T.lampTower = new Template()
    .add(cyl(0.3, 0.5, 22, 8), M4(0, 11, 0), '#8a9096')
    .add(boxG(3, 0.3, 0.3), M4(0, 22, 0), '#5a6066');
  // traffic light poles (head faces +z, mast arm along -x)
  T.tlPole = new Template()
    .add(cyl(0.1, 0.12, 4.4, 8), M4(0, 2.2, 0), '#3b4045')
    .add(boxG(0.38, 1.05, 0.3), M4(0, 3.85, 0.15), '#1e2124')
    .add(boxG(0.5, 1.2, 0.04), M4(0, 3.85, -0.02), '#f1c40f');
  T.tlMast = new Template()
    .add(cyl(0.13, 0.17, 6.6, 8), M4(0, 3.3, 0), '#3b4045')
    .add(boxG(6.6, 0.16, 0.16), M4(-3.3, 6.3, 0), '#3b4045')
    .add(boxG(0.38, 1.05, 0.3), M4(-5.8, 5.6, 0.15), '#1e2124')
    .add(boxG(0.5, 1.2, 0.04), M4(-5.8, 5.6, -0.02), '#f1c40f')
    .add(boxG(0.38, 1.05, 0.3), M4(0, 3.6, 0.15), '#1e2124');
  T.bench = new Template()
    .add(boxG(1.9, 0.07, 0.5), M4(0, 0.48, 0), '#a8703f').add(boxG(1.9, 0.4, 0.06), M4(0, 0.78, -0.24, -0.15), '#a8703f')
    .add(boxG(0.08, 0.5, 0.5), M4(-0.8, 0.25, 0), '#2d4a4a').add(boxG(0.08, 0.5, 0.5), M4(0.8, 0.25, 0), '#2d4a4a');
  T.bin = new Template().add(cyl(0.3, 0.27, 0.95, 6), M4(0, 0.475, 0), '#2e6b4e').add(boxG(0.62, 0.08, 0.62), M4(0, 0.98, 0), '#24543d');
  T.hydrant = new Template().add(cyl(0.15, 0.17, 0.62, 5), M4(0, 0.31, 0), '#d63031').add(new THREE.ConeGeometry(0.16, 0.18, 5), M4(0, 0.71, 0), '#f1c40f')
    .add(boxG(0.44, 0.1, 0.1), M4(0, 0.42, 0), '#d63031');
  T.mailbox = new Template().add(boxG(0.08, 1.1, 0.08), M4(0, 0.55, 0), '#555').add(boxG(0.25, 0.25, 0.5), M4(0, 1.2, 0), '#2d5aa0');
  T.waterTank = new Template().add(cyl(1.3, 1.3, 2.4, 8), M4(0, 2.6, 0), '#8a6b4e').add(new THREE.ConeGeometry(1.35, 0.6, 8), M4(0, 4.1, 0), '#6b5038')
    .add(boxG(0.12, 1.5, 0.12), M4(0.9, 0.75, 0.9), '#444').add(boxG(0.12, 1.5, 0.12), M4(-0.9, 0.75, 0.9), '#444').add(boxG(0.12, 1.5, 0.12), M4(0.9, 0.75, -0.9), '#444').add(boxG(0.12, 1.5, 0.12), M4(-0.9, 0.75, -0.9), '#444');
  T.ac = new Template().add(boxG(1.4, 0.9, 1.0), M4(0, 0.45, 0), '#c9ccce').add(boxG(0.7, 0.04, 0.7), M4(0, 0.92, 0), '#55595c');
  T.antenna = new Template().add(cyl(0.05, 0.08, 6, 5), M4(0, 3, 0), '#777').add(boxG(1.4, 0.05, 0.05), M4(0, 4.5, 0), '#777').add(boxG(1.0, 0.05, 0.05), M4(0, 5.3, 0), '#777');
  T.dish = new Template().add(new THREE.ConeGeometry(0.6, 0.3, 7, 1, true), M4(0, 0.9, 0, Math.PI - 1.0), '#e8e8e8').add(boxG(0.08, 0.9, 0.08), M4(0, 0.45, 0), '#888');
  T.rocks = [0, 1, 2].map((k) => new Template().add(new THREE.IcosahedronGeometry(1, 0), M4(0, 0.2, 0, k, k * 2, 0, 1.4 + k * 0.3, 0.8 + k * 0.2, 1.1), '#7d7a72'));
  T.bollard = new Template().add(cyl(0.18, 0.22, 0.7, 8), M4(0, 0.35, 0), '#222').add(cyl(0.26, 0.26, 0.1, 8), M4(0, 0.72, 0), '#222');
  T.tank = new Template().add(cyl(6, 6, 9, 20), M4(0, 4.5, 0), '#dfe3e6').add(new THREE.SphereGeometry(6, 20, 4, 0, TAU, 0, 0.5), M4(0, 9, -0.0, 0, 0, 0, 1, 0.5, 1), '#cfd4d8').add(cyl(6.05, 6.05, 0.6, 20), M4(0, 6, 0), '#e8a33a');
  T.chimney = new Template().add(cyl(1.1, 1.6, 26, 12), M4(0, 13, 0), '#a8553a').add(cyl(1.15, 1.15, 1.2, 12), M4(0, 24, 0), '#eeeeee').add(cyl(1.15, 1.15, 1.2, 12), M4(0, 21, 0), '#d63031');
  T.pump = new Template().add(boxG(0.8, 1.7, 0.5), M4(0, 0.85, 0), '#e63946').add(boxG(0.82, 0.4, 0.52), M4(0, 1.5, 0), '#ffffff').add(boxG(1.4, 0.2, 0.9), M4(0, 0.1, 0), '#bbbbbb');
  T.statue = new Template().add(boxG(2.2, 2, 2.2), M4(0, 1, 0), '#d8d2c4').add(cyl(0.35, 0.45, 2.6, 8), M4(0, 3.3, 0), '#5f8f86').add(new THREE.SphereGeometry(0.38, 8, 6), M4(0, 4.9, 0), '#5f8f86').add(boxG(1.8, 0.15, 0.2), M4(0.5, 4.3, 0, 0, 0, 0.6), '#5f8f86');
  T.fountain = new Template().add(cyl(4.2, 4.4, 0.6, 20), M4(0, 0.3, 0), '#d8d2c4').add(cyl(3.8, 3.8, 0.05, 20), M4(0, 0.58, 0), '#3fb6d8').add(cyl(0.5, 0.8, 1.8, 10), M4(0, 1.2, 0), '#d8d2c4').add(cyl(1.6, 1.2, 0.3, 14), M4(0, 2.1, 0), '#d8d2c4').add(cyl(1.4, 1.4, 0.04, 14), M4(0, 2.26, 0), '#6fd0ea').add(cyl(0.12, 0.25, 1.4, 8), M4(0, 2.9, 0), '#cfefff');
  T.gazebo = new Template().add(cyl(4.5, 4.5, 0.5, 8), M4(0, 0.25, 0), '#e8e2d4').add(new THREE.ConeGeometry(5.4, 2.4, 8), M4(0, 5.4, 0), '#b04a3a');
  for (let k = 0; k < 8; k++) T.gazebo.add(cyl(0.15, 0.15, 3.8, 6), M4(Math.cos(k * TAU / 8 + 0.39) * 4, 2.4, Math.sin(k * TAU / 8 + 0.39) * 4), '#f4f1ea');
  // umbrellas (two-tone cone)
  T.umbrellas = PAL.umbrella.map(([a, b]) => {
    const t = new Template(); const N = 10, R = 1.8, H = 2.3;
    const verts = [[0, H + 0.45, 0]]; for (let k = 0; k <= N; k++) { const an = k / N * TAU; verts.push([Math.cos(an) * R, H, Math.sin(an) * R]); }
    const tris = []; for (let k = 0; k < N; k++) tris.push([0, k + 2, k + 1]);
    const fv = [], ft = [], fc = [];
    tris.forEach(([p, q, r], i) => { const base = fv.length; fv.push(verts[p], verts[q], verts[r]); ft.push([base, base + 1, base + 2]); const cc = i % 2 ? a : b; fc.push(cc, cc, cc); });
    t.raw(fv, ft, (k) => fc[k], () => 0.05);
    t.add(cyl(0.035, 0.035, H + 0.4, 5), M4(0, (H + 0.4) / 2, 0), '#eeeeee', 0);
    return t;
  });
  T.sailboat = new Template().add(boxG(2.4, 1.0, 7.5), M4(0, 0.2, 0), '#f4f4f4').add(boxG(2.0, 0.6, 3.0), M4(0, 0.9, -0.5), '#e8e1d0')
    .add(cyl(0.07, 0.07, 9, 5), M4(0, 5, 0.8), '#cccccc').add(boxG(2.6, 0.15, 7.7), M4(0, -0.25, 0), '#1d5fa8');
  // two-sided sail: separate vertices per side (shared verts would average opposite normals to zero = black)
  T.sailboat.raw([[-0.02, 1.6, 0.9], [-0.02, 9.2, 0.85], [-0.02, 1.6, -2.8], [0.02, 1.6, 0.9], [0.02, 9.2, 0.85], [0.02, 1.6, -2.8]], [[0, 1, 2], [3, 5, 4]], () => '#fdfbf5');
  T.sailboat.raw([[-0.05, 1.5, 0.95], [-0.05, 6.2, 0.9], [-0.05, 1.5, 3.4], [0.05, 1.5, 0.95], [0.05, 6.2, 0.9], [0.05, 1.5, 3.4]], [[0, 2, 1], [3, 4, 5]], () => '#f2efe6');
  T.yacht = new Template().add(boxG(4, 1.6, 14), M4(0, 0.3, 0), '#fafafa').add(boxG(3.2, 1.4, 6), M4(0, 1.8, -1), '#f0f0f0').add(boxG(3.3, 0.5, 6.1), M4(0, 2.1, -1), '#20323f').add(boxG(2.4, 0.9, 3), M4(0, 3.0, -1.5), '#fafafa').add(boxG(4.1, 0.2, 14.1), M4(0, -0.4, 0), '#c0392b');
  // street life outside shops (sway -1 = day-only: hidden by the foliage shader while uDayOpen = 0)
  const cafeSet = (sw) => {
    const t = new Template()
      .add(cyl(0.36, 0.36, 0.04, 8), M4(0, 0.74, 0), '#f4f1ea', sw).add(cyl(0.03, 0.03, 0.72, 4), M4(0, 0.37, 0), '#6a6a6a', sw)
      .add(cyl(0.2, 0.22, 0.03, 6), M4(0, 0.015, 0), '#555555', sw);
    for (const sx of [-1, 1]) {
      t.add(boxG(0.4, 0.05, 0.4), M4(sx * 0.62, 0.45, 0), '#ffffff', sw).add(boxG(0.05, 0.42, 0.4), M4(sx * 0.84, 0.68, 0), '#ffffff', sw)
        .add(boxG(0.36, 0.43, 0.04), M4(sx * 0.62, 0.215, 0.17), '#d0d0d0', sw).add(boxG(0.36, 0.43, 0.04), M4(sx * 0.62, 0.215, -0.17), '#d0d0d0', sw);
    }
    return t;
  };
  T.cafeSet = cafeSet(0); T.cafeSetDay = cafeSet(-1);
  // fruit stand: trestle table with three tilted crates (local +z = towards the street)
  T.fruitStand = new Template().add(boxG(1.7, 0.06, 0.75), M4(0, 0.7, 0), '#a8743f', -1)
    .add(boxG(0.06, 0.7, 0.7), M4(-0.8, 0.35, 0), '#7a5430', -1).add(boxG(0.06, 0.7, 0.7), M4(0.8, 0.35, 0), '#7a5430', -1);
  [['#ff8a1f', -0.55], ['#e8322b', 0], ['#7fcf3f', 0.55]].forEach(([c, x]) => {
    T.fruitStand.add(boxG(0.5, 0.16, 0.62), M4(x, 0.86, -0.02, 0.32), '#b98550', -1).add(boxG(0.44, 0.07, 0.56), M4(x, 0.96, 0.0, 0.32), c, -1);
  });
  T.fruitStand.add(boxG(0.5, 0.14, 0.5), M4(0.5, 0.07, 0.55), '#b98550', -1).add(boxG(0.44, 0.06, 0.44), M4(0.5, 0.15, 0.55), '#ffd23f', -1);
  // flower stand: stepped shelf with buckets of colour
  T.flowerStand = new Template().add(boxG(1.6, 0.35, 0.8), M4(0, 0.175, 0), '#8a8a8a', -1).add(boxG(1.6, 0.35, 0.4), M4(0, 0.525, -0.2), '#8a8a8a', -1);
  ['#ff5f8f', '#ffd23f', '#ffffff', '#b46bff', '#ff8a1f', '#e8322b'].forEach((c, i) => {
    const x = -0.55 + (i % 3) * 0.55, y = i < 3 ? 0.7 : 0.35, z = i < 3 ? -0.2 : 0.2;
    T.flowerStand.add(cyl(0.13, 0.11, 0.24, 6), M4(x, y + 0.12, z), '#5f7080', -1).add(new THREE.IcosahedronGeometry(0.2, 0), M4(x, y + 0.36, z, 0, i, 0, 1, 0.7, 1), c, -1);
  });
  for (const k in T) { if (Array.isArray(T[k])) T[k].forEach((t, i) => { t._n = k + i; }); else T[k]._n = k; }
  return T;
}

// ---------------------------------------------------------------------------------------------
// World
// ---------------------------------------------------------------------------------------------
export class World {
  constructor(G) {
    this.G = G;
    this.size = 1200;
    this.roads = []; this.nodes = []; this.colliders = []; this.laneOffset = 3;
    this.ramps = []; this.parkingSpots = []; this.busStops = []; this.lamps = [];
    this.spawn = { x: 0, z: 0, heading: 0 };
    this.places = {};
    this.sunDir = new THREE.Vector3(0.5, 0.8, -0.3).normalize();
    this.moonDir = new THREE.Vector3(-0.5, 0.6, 0.3).normalize();
    this.nightFactor = 0;
    this.blocks = []; this.walkStrips = []; this.edges = [];
    this._buckets = new Map();
    this._tl = []; this._tlTimer = 0; this._plTimer = 0;
    // breakable props: records (one per prop), falling copies, sim clock
    this.props = []; this._pieces = []; this._propT = 0; this._propTimer = 0; this._rec = null; this._pieceGeo = new Map(); this.brokenCount = 0;
    this.U = {
      uNight: { value: 0 }, uSkyZenith: { value: new THREE.Color('#3c7fd0') }, uSkyHorizon: { value: new THREE.Color('#bfe0f0') },
      uSunDirW: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: new THREE.Color('#ffffff') }, uTime: { value: 0 },
      uLitFrac: { value: 0 }, uLitEpoch: { value: 0 },
      // shop fronts: atlas textures, game hour (opening hours) and 1 while day-only street props are out (8:00-21:00)
      uShopMap: { value: null }, uShopEmi: { value: null }, uHour: { value: 12 }, uDayOpen: { value: 1 },
      uFarShMat: { value: new THREE.Matrix4() }, uFarShMap: { value: null }, uFarShOn: { value: 0 }, uDynShMat: { value: new THREE.Matrix4() },
      uFarShTexel: { value: new THREE.Vector2(1 / 2048, 1 / 2048) },
      uLampGrid: { value: null }, uLampOn: { value: 0 }, uLampCol: { value: new THREE.Color('#ffb066') },
    };
    this.minimap = null;
  }

  async init() {
    const G = this.G;
    this.rng = makeRng(0x50a1 ^ 20261219);
    LOWQ = G.settings.quality === 'low';
    if (LOWQ) { G.camera.far = 820; G.camera.updateProjectionMatrix(); } // fog is opaque by ~720 m in low quality
    this._layout();
    try { await Promise.race([document.fonts?.load?.('64px Anton'), new Promise((r) => setTimeout(r, 1200))]); } catch (e) { /* ignore */ }
    this.tex = { facade: makeFacadeAtlas(), ground: makeGroundAtlas(), sign: makeSignAtlas(), glow: makeGlowTexture(), shop: makeShopAtlas() };
    this.U.uShopMap.value = this.tex.shop.map; this.U.uShopEmi.value = this.tex.shop.emi;
    this._makeMaterials();
    this.T = makeTemplates();
    this._generate();
    this._buildMeshes();
    this._makeSky();
    this._makeWater();
    this._makeLights();
    this._makeTrafficLights();
    this._makeLampGlow();
    this._buildColliderGrid();
    this.minimap = { roads: this.roads, buildings: this.colliders, places: this.places };
    await this._makePost();
    this.update(0);
  }

  // ------------------------------------------------------------------------- layout & graph
  _layout() {
    const realX = XL.filter((x) => x !== -600), realZ = ZL.filter((z) => z !== -600 && z !== 600);
    const key = (x, z) => x + ',' + z;
    const nodeMap = new Map();
    for (const x of realX) for (const z of realZ) {
      const n = { id: 0, x, z, links: [], hasLight: false, wx: widthX(x), wz: widthZ(z), mainX: MAIN_X.has(x), mainZ: MAIN_Z.has(z) };
      nodeMap.set(key(x, z), n);
    }
    const inZone = (mx, mz) => ZONES.some((zn) => zn.lx0 !== undefined && mx > zn.lx0 && mx < zn.lx1 && mz > zn.lz0 && mz < zn.lz1);
    const edges = [];
    // roads running along z (constant x)
    for (const x of realX) for (let j = 0; j < realZ.length - 1; j++) {
      const z0 = realZ[j], z1 = realZ[j + 1];
      if (inZone(x, (z0 + z1) / 2)) continue;
      edges.push({ a: nodeMap.get(key(x, z0)), b: nodeMap.get(key(x, z1)), axis: 'z', width: widthX(x), name: X_NAMES[x] || 'Calle', line: x });
    }
    for (const z of realZ) for (let i = 0; i < realX.length - 1; i++) {
      const x0 = realX[i], x1 = realX[i + 1];
      if (inZone((x0 + x1) / 2, z)) continue;
      edges.push({ a: nodeMap.get(key(x0, z)), b: nodeMap.get(key(x1, z)), axis: 'x', width: widthZ(z), name: Z_NAMES[z] || 'Calle', line: z });
    }
    for (const e of edges) { e.a.links.push(e.b); e.b.links.push(e.a); }
    const nodes = [...nodeMap.values()].filter((n) => n.links.length > 0);
    nodes.forEach((n, i) => { n.id = i; });
    for (const n of nodes) {
      n.links = n.links.map((l) => l.id);
      const deg = n.links.length;
      n.hasLight = deg >= 3 && (n.mainX || n.mainZ) && !(n.x === -560 && (n.z === -560 || n.z === 560));
      n.phase = ((n.id * 7919) % 97) / 97 * 20;
    }
    this.nodes = nodes;
    this.edges = edges;
    this.roads = edges.map((e) => ({ ax: e.a.x, az: e.a.z, bx: e.b.x, bz: e.b.z, width: e.width, name: e.name, axis: e.axis, a: e.a.id, b: e.b.id }));

    // blocks (grid cells not in zones) + zones
    const blocks = [];
    const cellInZone = (cx, cz) => ZONES.find((zn) => zn.lx0 !== undefined && cx > zn.lx0 && cx < zn.lx1 && cz > zn.lz0 && cz < zn.lz1);
    for (let i = 0; i < XL.length - 1; i++) for (let j = 0; j < ZL.length - 1; j++) {
      const lx0 = XL[i], lx1 = XL[i + 1], lz0 = ZL[j], lz1 = ZL[j + 1];
      const cx = (lx0 + lx1) / 2, cz = (lz0 + lz1) / 2;
      if (cellInZone(cx, cz)) continue;
      // edge strips are zones too
      if (lx0 === -600 || lz0 === -600 || lz1 === 600) continue;
      const b = {
        lx0, lx1, lz0, lz1,
        x0: lx0 + widthX(lx0) / 2, x1: lx1 - widthX(lx1) / 2, z0: lz0 + widthZ(lz0) / 2, z1: lz1 - widthZ(lz1) / 2,
        walk: { nx: 1, px: 1, nz: 1, pz: 1 },
        main: { nx: MAIN_X.has(lx0), px: MAIN_X.has(lx1), nz: MAIN_Z.has(lz0), pz: MAIN_Z.has(lz1) },
      };
      b.district = this._districtOf((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2);
      const sp = SPECIALS.find((s) => s.lx === lx0 && s.lz === lz0);
      if (sp) { b.special = sp.kind; b.front = sp.front; }
      blocks.push(b);
    }
    for (const zn of ZONES) {
      const [x0, x1, z0, z1] = zn.rect;
      blocks.push({ x0, x1, z0, z1, walk: zn.walk, main: { nx: false, px: false, nz: false, pz: false }, district: zn.district, zone: zn.name });
    }
    for (const b of blocks) {
      b.ix0 = b.x0 + (b.walk.nx ? SIDEWALK : 0); b.ix1 = b.x1 - (b.walk.px ? SIDEWALK : 0);
      b.iz0 = b.z0 + (b.walk.nz ? SIDEWALK : 0); b.iz1 = b.z1 - (b.walk.pz ? SIDEWALK : 0);
      b.cx = (b.x0 + b.x1) / 2; b.cz = (b.z0 + b.z1) / 2;
    }
    this.blocks = blocks;

    // raster for isRoad / isSidewalk (1 m cells over [-600,600))
    const R = new Uint8Array(1200 * 1200); this.raster = R;
    const fill = (x0, z0, x1, z1, v) => {
      const a = clamp(Math.floor(x0 + 600), 0, 1200), b = clamp(Math.ceil(x1 + 600), 0, 1200);
      const c = clamp(Math.floor(z0 + 600), 0, 1200), d = clamp(Math.ceil(z1 + 600), 0, 1200);
      for (let z = c; z < d; z++) R.fill(v, z * 1200 + a, z * 1200 + b);
    };
    this._fill = fill;
    // ground default: 0 = lot/ground
    fill(SHORE_X, -600, 600, 600, 4);      // water
    fill(PROM_X1, QUAY_Z + 20, SHORE_X, 600, 3); // sand
    for (const b of blocks) {
      const w = b.walk;
      if (w.nz) fill(b.x0, b.z0, b.x1, b.z0 + SIDEWALK, 2);
      if (w.pz) fill(b.x0, b.z1 - SIDEWALK, b.x1, b.z1, 2);
      if (w.nx) fill(b.x0, b.z0, b.x0 + SIDEWALK, b.z1, 2);
      if (w.px) fill(b.x1 - SIDEWALK, b.z0, b.x1, b.z1, 2);
      if (b.district === 'park') fill(b.ix0, b.iz0, b.ix1, b.iz1, 5);
    }
    fill(PROM_X0, QUAY_Z + 20, PROM_X1, 560 + 10, 2); // promenade
    for (const e of edges) {
      const hw = e.width / 2;
      if (e.axis === 'z') fill(e.a.x - hw, Math.min(e.a.z, e.b.z) - e.a.wz / 2, e.a.x + hw, Math.max(e.a.z, e.b.z) + e.b.wz / 2, 1);
      else fill(Math.min(e.a.x, e.b.x) - e.a.wx / 2, e.a.z - hw, Math.max(e.a.x, e.b.x) + e.b.wx / 2, e.a.z + hw, 1);
    }
    this.pier = { x0: 455, x1: 585, z0: 90, z1: 102 };
    fill(this.pier.x0, this.pier.z0, this.pier.x1, this.pier.z1, 7);

    // pedestrian walking lines (2.6 m from the curb)
    const strips = [];
    for (const b of blocks) {
      const o = 2.6, w = b.walk;
      if (w.nz) strips.push({ ax: b.x0 + 1.5, az: b.z0 + o, bx: b.x1 - 1.5, bz: b.z0 + o });
      if (w.pz) strips.push({ ax: b.x0 + 1.5, az: b.z1 - o, bx: b.x1 - 1.5, bz: b.z1 - o });
      if (w.nx) strips.push({ ax: b.x0 + o, az: b.z0 + 1.5, bx: b.x0 + o, bz: b.z1 - 1.5 });
      if (w.px) strips.push({ ax: b.x1 - o, az: b.z0 + 1.5, bx: b.x1 - o, bz: b.z1 - 1.5 });
    }
    strips.push({ ax: 397.5, az: QUAY_Z + 25, bx: 397.5, bz: 565 });
    strips.push({ ax: 470, az: 96, bx: 575, bz: 96 });
    for (const s of strips) s.len = Math.hypot(s.bx - s.ax, s.bz - s.az);
    this.walkStrips = strips;
  }

  _districtOf(cx, cz) {
    if (cz < -400) return 'industrial';
    if (cx > 160) return 'deco';
    if (cx > -240 && cx < 160 && Math.abs(cz) < 240) return 'downtown';
    if (cx < -160 && cz > 240) return 'villas';
    if (cx < -240) return 'suburb';
    return 'mixed';
  }

  // ------------------------------------------------------------------------- materials
  _makeMaterials() {
    const U = this.U, t = this.tex;
    this.mats = [];
    // Lambert everywhere (cheap per-pixel); glass reflections / sun glints are added in the atlas patch
    this.mats[M_GROUND] = patchAtlasMaterial(new THREE.MeshLambertMaterial({ map: t.ground.map || t.ground, vertexColors: true }), U, { key: 'ground' });
    this.mats[M_BUILD] = patchAtlasMaterial(new THREE.MeshLambertMaterial({
      map: t.facade.map, emissiveMap: t.facade.emi, emissive: new THREE.Color(1, 1, 1), vertexColors: true,
    }), U, { rm: t.facade.rm, emi: true, reflect: true, key: 'build' });
    this.mats[M_PROPBIG] = patchProp(new THREE.MeshLambertMaterial({ vertexColors: true }), U);
    this.mats[M_FOL] = patchFoliage(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), U);
    this.mats[M_PROP] = this.mats[M_FOL]; // small props live in the foliage cells (sway 0)
    this.mats[M_SIGN] = patchSign(new THREE.MeshLambertMaterial({ map: t.sign.map, emissiveMap: t.sign.emi, emissive: 0xffffff, emissiveIntensity: 1, vertexColors: true }), this.U);
    this.signRects = t.sign.rects;
  }

  // bucket for a material at world position
  B(mat, x, z) {
    let k, cell = -1, tier = 0;
    const fine = mat === M_PROP || mat === M_FOL;
    if (fine) {
      // small props and foliage share one (double-sided, swaying) material: one draw call per 100 m cell
      const fx = clamp(Math.floor((x + HALF) / FCH), 0, NF - 1), fz = clamp(Math.floor((z + HALF) / FCH), 0, NF - 1);
      cell = fz * NF + fx; tier = this._tierForce ?? this._tierHint ?? 1;
      k = 100000 + cell * 4 + tier;
    } else if (mat === M_GROUND) {
      k = -1;
    } else {
      const cx = clamp(Math.floor((x + HALF) / CHUNK), 0, NCH - 1), cz = clamp(Math.floor((z + HALF) / CHUNK), 0, NCH - 1);
      k = (cz * NCH + cx) * NMAT + mat;
    }
    let b = this._buckets.get(k);
    if (!b) {
      b = new Bucket({ uv: mat === M_GROUND || mat === M_BUILD || mat === M_SIGN, tile: mat === M_GROUND || mat === M_BUILD, sway: fine });
      b.mat = fine ? M_FOL : mat; b.cell = cell; b.tier = tier; this._buckets.set(k, b);
    }
    if (mat === M_PROP) b.s = 0; // props never sway (the bucket's current sway may be left over from foliage)
    return b;
  }
  collider(x0, z0, x1, z1, h = 10) {
    if (x1 < x0) [x0, x1] = [x1, x0];
    if (z1 < z0) [z0, z1] = [z1, z0];
    const c = { minX: x0, maxX: x1, minZ: z0, maxZ: z1, h };
    this.colliders.push(c);
    return c;
  }

  // ------------------------------------------------------------------------- emit helpers
  // facade prism (axis aligned). st = facade style, uo/vo = atlas offsets (bays/floors)
  prism(x0, z0, x1, z1, y0, y1, st, tint = '#ffffff', o = {}) {
    const B = this.B(M_BUILD, (x0 + x1) / 2, (z0 + z1) / 2);
    B.color(tint); B.t = st.tile;
    const uo = o.uo || 0, vo = o.vo || 0, tw = o.tw || st.tw, th = o.th || st.th;
    const v0 = vo, v1 = vo + (y1 - y0) / th, wx = (x1 - x0) / tw, wz = (z1 - z0) / tw;
    // shop fronts: every face gets its own seed (aTile = 10 + 16 * seed) so the shader can pick each shop's front
    // and hours; o.shopCell forces one always-open cell (special buildings)
    let seeds = null;
    if (st === FS.shop) {
      if (o.shopCell !== undefined) seeds = [0, 1, 2, 3].map(() => SHOP_FORCE + o.shopCell);
      else { const n = (this._shopSeq = (this._shopSeq || 0) + 1); seeds = [0, 1, 2, 3].map((f) => 1 + ((n * 4 + f) % 3999)); }
    }
    const S = (f) => { if (seeds) B.t = st.tile + 16 * seeds[f]; };
    S(0); B.quad(x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1, uo, v0, uo + wx, v1);
    S(1); B.quad(x1, y0, z0, x0, y0, z0, x0, y1, z0, x1, y1, z0, uo + 0.5, v0, uo + 0.5 + wx, v1);
    S(2); B.quad(x1, y0, z1, x1, y0, z0, x1, y1, z0, x1, y1, z1, uo + 0.25, v0, uo + 0.25 + wz, v1);
    S(3); B.quad(x0, y0, z0, x0, y0, z1, x0, y1, z1, x0, y1, z0, uo + 0.75, v0, uo + 0.75 + wz, v1);
    if (o.roof !== false) { B.t = o.roof ?? T_ROOF_GRAVEL; B.color(o.roofTint || '#ffffff'); B.hquad(x0, z0, x1, z1, y1, 16); }
    return seeds ? { seeds, uo, tw } : null;
  }
  // convex polygon prism (pts: [[x,z],...])
  polyPrism(pts, y0, y1, st, tint = '#ffffff', o = {}) {
    let cx = 0, cz = 0; for (const p of pts) { cx += p[0]; cz += p[1]; } cx /= pts.length; cz /= pts.length;
    const B = this.B(M_BUILD, cx, cz); B.color(tint); B.t = st.tile;
    const th = o.th || st.th, tw = o.tw || st.tw; let u = o.uo || 0; const v0 = o.vo || 0, v1 = v0 + (y1 - y0) / th;
    // orientation
    const p0 = pts[0], p1 = pts[1];
    const nx0 = -(p1[1] - p0[1]), nz0 = p1[0] - p0[0];
    const mx = (p0[0] + p1[0]) / 2 - cx, mz = (p0[1] + p1[1]) / 2 - cz;
    const P = nx0 * mx + nz0 * mz >= 0 ? pts : pts.slice().reverse();
    for (let i = 0; i < P.length; i++) {
      const a = P[i], b = P[(i + 1) % P.length]; const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      B.quad(a[0], y0, a[1], b[0], y0, b[1], b[0], y1, b[1], a[0], y1, a[1], u, v0, u + L / tw, v1);
      u += Math.round(L / tw * 4) / 4;
    }
    if (o.roof !== false) {
      B.t = o.roof ?? T_ROOF_GRAVEL; B.color('#ffffff');
      const c = B.v(cx, y1, cz, 0, 1, 0, cx / 16, -cz / 16);
      const idx = P.map((p) => B.v(p[0], y1, p[1], 0, 1, 0, p[0] / 16, -p[1] / 16));
      for (let i = 0; i < idx.length; i++) {
        const a = P[i], b = P[(i + 1) % P.length];
        const ny = (a[1] - cz) * (b[0] - cx) - (a[0] - cx) * (b[1] - cz);
        if (ny > 0) B.tri(c, idx[i], idx[(i + 1) % idx.length]); else B.tri(c, idx[(i + 1) % idx.length], idx[i]);
      }
    }
  }
  // gable roof over x0..x1,z0..z1 starting at y, ridge along 'x' or 'z'
  gable(x0, z0, x1, z1, y, rh, along, tint, wallTint, st = FS.house, over = 0.4) {
    const B = this.B(M_BUILD, (x0 + x1) / 2, (z0 + z1) / 2);
    const yt = y + rh;
    if (along === 'x') {
      const zc = (z0 + z1) / 2, X0 = x0 - over, X1 = x1 + over, Z0 = z0 - over, Z1 = z1 + over;
      const sl = Math.hypot(zc - Z0, rh) / 4;
      B.color(tint); B.t = T_ROOF_TERRA;
      B.quad(X1, y - over * 0.3, Z0, X0, y - over * 0.3, Z0, X0, yt, zc, X1, yt, zc, 0, 0, (X1 - X0) / 4, sl);
      B.quad(X0, y - over * 0.3, Z1, X1, y - over * 0.3, Z1, X1, yt, zc, X0, yt, zc, 0, 0, (X1 - X0) / 4, sl);
      B.color(wallTint); B.t = st.tile;
      const vb = 0.5, vt = 0.5 + rh / st.th;
      for (const [xx, s] of [[x1, 1], [x0, -1]]) {
        const za = s > 0 ? z1 : z0, zb = s > 0 ? z0 : z1;
        const i = B.v(xx, y, za, s, 0, 0, 0, vb); B.v(xx, y, zb, s, 0, 0, (z1 - z0) / st.tw, vb); B.v(xx, yt, zc, s, 0, 0, (z1 - z0) / st.tw / 2, vt);
        B.tri(i, i + 1, i + 2);
      }
    } else {
      const xc = (x0 + x1) / 2, X0 = x0 - over, X1 = x1 + over, Z0 = z0 - over, Z1 = z1 + over;
      const sl = Math.hypot(xc - X0, rh) / 4;
      B.color(tint); B.t = T_ROOF_TERRA;
      B.quad(X1, y - over * 0.3, Z1, X1, y - over * 0.3, Z0, xc, yt, Z0, xc, yt, Z1, 0, 0, (Z1 - Z0) / 4, sl);
      B.quad(X0, y - over * 0.3, Z0, X0, y - over * 0.3, Z1, xc, yt, Z1, xc, yt, Z0, 0, 0, (Z1 - Z0) / 4, sl);
      B.color(wallTint); B.t = st.tile;
      const vb = 0.5, vt = 0.5 + rh / st.th;
      for (const [zz, s] of [[z1, 1], [z0, -1]]) {
        const xa = s > 0 ? x0 : x1, xb = s > 0 ? x1 : x0;
        const i = B.v(xa, y, zz, 0, 0, s, 0, vb); B.v(xb, y, zz, 0, 0, s, (x1 - x0) / st.tw, vb); B.v(xc, yt, zz, 0, 0, s, (x1 - x0) / st.tw / 2, vt);
        B.tri(i, i + 1, i + 2);
      }
    }
  }
  // flat coloured box in the prop material
  pbox(x0, y0, z0, x1, y1, z1, hex, mat = M_PROP) {
    // big structures stay visible far away (and in the far city shadow)
    const ext = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0));
    if (mat === M_PROP && Math.abs(y1 - y0) > 4 && ext > 6) mat = M_PROPBIG;
    this._tierHint = ext < 2.5 ? 0 : 1;
    const B = this.B(mat, (x0 + x1) / 2, (z0 + z1) / 2); this._tierHint = null;
    B.color(hex); B.box(x0, y0, z0, x1, y1, z1); const st = this._tplStats || (this._tplStats = {}); st.pbox = (st.pbox || 0) + 10; }
  prbox(cx, y0, cz, hx, h, hz, rot, hex, mat = M_PROP) {
    this._tierHint = Math.max(hx * 2, hz * 2, h) < 2.5 ? 0 : 1;
    const B = this.B(mat, cx, cz); this._tierHint = null; B.color(hex); B.rbox(cx, y0, cz, hx, h, hz, rot);
  }
  tpl(T, x, y, z, rot = 0, sc = 1, mat = M_PROP, tint = null) {
    if (T._r === undefined) { let r = 0; for (let k = 0; k < T.p.length; k += 3) r = Math.max(r, Math.hypot(T.p[k], T.p[k + 1], T.p[k + 2])); T._r = r; }
    if (mat === M_PROP && T._r * sc > 10) mat = M_PROPBIG;
    this._tierHint = T._r * sc < 2.2 ? 0 : 1; // benches, bins, hydrants, bushes, pumps... only drawn up close
    const B = this.B(mat, x, z); this._tierHint = null;
    const v0 = B.nv;
    appendTemplate(B, T, x, y, z, rot, sc, tint);
    if (this._rec) this._recSeg(B, v0, T, x, y, z, rot, sc);
    const st = this._tplStats || (this._tplStats = {}); st[T._n || '?'] = (st[T._n || '?'] || 0) + T.i.length / 3;
  }
  // ground quad with atlas tile
  gq(tile, x0, z0, x1, z1, y = 0, scale = 8, tint = '#ffffff') {
    if (x1 - x0 < 0.01 || z1 - z0 < 0.01) return;
    const B = this.B(M_GROUND, (x0 + x1) / 2, (z0 + z1) / 2); B.t = tile; B.color(tint); B.hquad(x0, z0, x1, z1, y, scale);
  }
  // vertical ground-atlas face (curbs, walls) along x (normal ±z) or along z (normal ±x)
  gface(tile, x0, z0, x1, z1, y0, y1, nrm, scale = 4) {
    const B = this.B(M_GROUND, (x0 + x1) / 2, (z0 + z1) / 2); B.t = tile; B.color('#ffffff');
    const L = Math.hypot(x1 - x0, z1 - z0) / scale, H = (y1 - y0) / scale;
    if (nrm === 'pz') B.quad(x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1, 0, 0, L, H);
    else if (nrm === 'nz') B.quad(x1, y0, z0, x0, y0, z0, x0, y1, z0, x1, y1, z0, 0, 0, L, H);
    else if (nrm === 'px') B.quad(x1, y0, z1, x1, y0, z0, x1, y1, z0, x1, y1, z1, 0, 0, L, H);
    else B.quad(x0, y0, z0, x0, y0, z1, x0, y1, z1, x0, y1, z0, 0, 0, L, H);
  }
  // sign quad facing 'rot' (heading of the normal)
  sign(name, cx, cy, cz, rot, w, h, tint = '#ffffff', twoSided = false) {
    const r = this.signRects[name]; if (!r) return;
    const B = this.B(M_SIGN, cx, cz); B.color(tint);
    const nx = Math.sin(rot), nz = Math.cos(rot), rx = nz, rz = -nx, hw = w / 2;
    const ax = cx - rx * hw, az = cz - rz * hw, bx = cx + rx * hw, bz = cz + rz * hw;
    B.quad(ax, cy - h / 2, az, bx, cy - h / 2, bz, bx, cy + h / 2, bz, ax, cy + h / 2, az, r[0], r[1], r[2], r[3]);
    if (twoSided) {
      const ox = -nx * 0.02, oz = -nz * 0.02;
      B.quad(bx + ox, cy - h / 2, bz + oz, ax + ox, cy - h / 2, az + oz, ax + ox, cy + h / 2, az + oz, bx + ox, cy + h / 2, bz + oz, r[0], r[1], r[2], r[3]);
    }
  }
  flatSign(name, cx, y, cz, w, d) {
    const r = this.signRects[name]; if (!r) return;
    const B = this.B(M_SIGN, cx, cz); B.color('#ffffff');
    B.quad(cx - w / 2, y, cz + d / 2, cx + w / 2, y, cz + d / 2, cx + w / 2, y, cz - d / 2, cx - w / 2, y, cz - d / 2, r[0], r[1], r[2], r[3]);
  }
  // glowing box (lamp lenses, neon strips) using a sign swatch
  sbox(x0, y0, z0, x1, y1, z1, name = 'lamp', hex = '#ffd9a0') {
    const r = this.signRects[name]; const B = this.B(M_SIGN, (x0 + x1) / 2, (z0 + z1) / 2); B.color(hex);
    if (this._rec) this._recSeg(B, B.nv);
    const u0 = r[0] + 0.0005, v0 = r[1] + 0.0005, u1 = r[2] - 0.0005, v1 = r[3] - 0.0005;
    B.quad(x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1, u0, v0, u1, v1);
    B.quad(x1, y0, z0, x0, y0, z0, x0, y1, z0, x1, y1, z0, u0, v0, u1, v1);
    B.quad(x1, y0, z1, x1, y0, z0, x1, y1, z0, x1, y1, z1, u0, v0, u1, v1);
    B.quad(x0, y0, z0, x0, y0, z1, x0, y1, z1, x0, y1, z0, u0, v0, u1, v1);
    B.quad(x0, y1, z1, x1, y1, z1, x1, y1, z0, x0, y1, z0, u0, v0, u1, v1);
    B.quad(x0, y0, z0, x1, y0, z0, x1, y0, z1, x0, y0, z1, u0, v0, u1, v1);
    if (this._rec) this._recSegEnd(B);
  }
  // awning: sloped striped canopy over a facade, centred at (cx,cz), facing rot, width w, top at y
  awning(cx, y, cz, rot, w, depth = 1.6, idx = 0) {
    const r = this.signRects['awning' + (idx % 8)]; const B = this.B(M_SIGN, cx, cz); B.color('#ffffff');
    const nx = Math.sin(rot), nz = Math.cos(rot), rx = nz, rz = -nx, hw = w / 2;
    const ax = cx - rx * hw, az = cz - rz * hw, bx = cx + rx * hw, bz = cz + rz * hw;
    const fx = nx * depth, fz = nz * depth, yb = y - 0.9;
    const reps = Math.max(1, Math.round(w / 2));
    const U0 = r[0], U1 = r[0] + (r[2] - r[0]), V0 = r[1], V1 = r[3];
    // top slope (outer edge low)
    B.quad(ax + fx, yb, az + fz, bx + fx, yb, bz + fz, bx, y, bz, ax, y, az, U0, V0, U1, V1);
    // underside
    B.quad(bx + fx, yb, bz + fz, ax + fx, yb, az + fz, ax, y, az, bx, y, bz, U0, V0, U1, V1);
    // valance
    B.quad(ax + fx, yb - 0.35, az + fz, bx + fx, yb - 0.35, bz + fz, bx + fx, yb, bz + fz, ax + fx, yb, az + fz, U0, V0, U1, V0 + (V1 - V0) * 0.3);
    void reps;
  }
  // world position of a local offset relative to (x,z) rotated by rot (heading convention)
  _loc(x, z, rot, lx, lz) { const c = Math.cos(rot), s = Math.sin(rot); return [x + lx * c + lz * s, z - lx * s + lz * c]; }
  addLamp(x, z, rot, kind = 'street') {
    if (kind === 'street') {
      const rec = this._propBegin('lamp', x, z);
      this.tpl(this.T.lamp, x, 0, z, rot);
      const [hx, hz] = this._loc(x, z, rot, 0, 2.1);
      this.sbox(hx - 0.18, 7.22, hz - 0.18, hx + 0.18, 7.32, hz + 0.18, 'lamp', '#ffcf8a');
      rec.lamp = this.lamps.length; this.lamps.push({ x: hx, y: 7.1, z: hz });
      this._propEnd(rec);
    } else if (kind === 'park') {
      const rec = this._propBegin('lampPark', x, z);
      this.tpl(this.T.lampPark, x, 0, z, rot);
      this.sbox(x - 0.22, 3.55, z - 0.22, x + 0.22, 3.85, z + 0.22, 'lamp', '#ffe2b0');
      rec.lamp = this.lamps.length; this.lamps.push({ x, y: 3.7, z, small: true });
      this._propEnd(rec);
    } else if (kind === 'tower') {
      this.tpl(this.T.lampTower, x, 0, z, rot);
      for (const lx of [-1.1, -0.35, 0.35, 1.1]) { const [hx, hz] = this._loc(x, z, rot, lx, 0.25); this.sbox(hx - 0.25, 21.4, hz - 0.2, hx + 0.25, 21.9, hz + 0.2, 'lamp', '#fff1d6'); }
      this.lamps.push({ x, y: 21, z, big: true });
      this.collider(x - 0.5, z - 0.5, x + 0.5, z + 0.5, 22);
    }
  }
  // ------------------------------------------------------------------------- breakable props (generation side)
  // every tpl()/sbox() emitted between _propBegin and _propEnd is recorded as vertex ranges of its bucket, so the prop
  // can later be hidden inside the merged cell geometry (collapsed to a point) and restored, at no draw-call cost
  _propBegin(kind, x, z) {
    const rec = { k: PROP_KINDS[kind], x, z, y: 0, rot: 0, sc: 1, T: null, segs: [], c: null, lamp: -1, broken: false, bt: 0, piece: null };
    this._rec = rec;
    return rec;
  }
  _recSeg(B, v0, T = null, x = 0, y = 0, z = 0, rot = 0, sc = 1) {
    const rec = this._rec;
    B._brk = true;
    rec.segs.push({ b: B, v0, v1: T ? B.nv : -1 });
    if (T && !rec.T) { rec.T = T; rec.y = y; rec.rot = rot; rec.sc = sc; }
  }
  _recSegEnd(B) { const sg = this._rec.segs[this._rec.segs.length - 1]; if (sg && sg.b === B && sg.v1 < 0) sg.v1 = B.nv; }
  _propEnd(rec, half, h) {
    this._rec = null;
    const K = rec.k, x = rec.x, z = rec.z;
    let hx = half ?? K.half ?? 0.3, hz = hx;
    if (K.kind === 'bench') { const c = Math.abs(Math.cos(rec.rot)), s = Math.abs(Math.sin(rec.rot)); hx = c * 0.95 + s * 0.27; hz = s * 0.95 + c * 0.27; }
    const col = this.collider(x - hx, z - hz, x + hx, z + hz, h ?? K.h ?? 4);
    col.brk = rec; if (K.veh) col.veh = true;
    rec.c = col;
    this.props.push(rec);
    return rec;
  }
  _propCancel() { this._rec = null; }
  brkTpl(kind, T, x, y, z, rot = 0, sc = 1) {
    const rec = this._propBegin(kind, x, z);
    this.tpl(T, x, y, z, rot, sc);
    return this._propEnd(rec);
  }
  // detailed version (tier 1) + low-poly proxy for the far tier (2), same transform
  addPalm(x, z, rng, sc = 1) {
    const i = (rng() * 4) | 0, r = rng() * TAU, s = sc * (0.85 + rng() * 0.3);
    this.tpl(this.T.palms[i], x, 0, z, r, s, M_FOL);
    this._tierForce = 2; this.tpl(this.T.palmsFar[i], x, 0, z, r, s, M_FOL); this._tierForce = null;
    return [8, 10.5, 12.5, 7][i] * s; // height
  }
  addTree(x, z, rng, sc = 1) {
    const i = (rng() * 3) | 0, r = rng() * TAU, s = sc * (0.8 + rng() * 0.4);
    this.tpl(this.T.trees[i], x, 0, z, r, s, M_FOL);
    this._tierForce = 2; this.tpl(this.T.treesFar[i], x, 0, z, r, s, M_FOL); this._tierForce = null;
  }
  addRamp(x, z, heading, length = 12, height = 2.6, width = 5) {
    // wedge: low end at -length/2 (along heading), high end at +length/2
    const c = Math.cos(heading), s = Math.sin(heading);
    const P = (lx, lz) => [x + lx * c + lz * s, z - lx * s + lz * c];
    const hw = width / 2, hl = length / 2;
    const a = P(-hw, -hl), b = P(hw, -hl), cc = P(hw, hl), d = P(-hw, hl);
    const r = this.signRects.hazard;
    const S = this.B(M_SIGN, x, z); S.color('#ffffff');
    S.quad(a[0], 0.03, a[1], d[0], height, d[1], cc[0], height, cc[1], b[0], 0.03, b[1], r[0], r[1], r[2], r[3]);
    const B = this.B(M_PROP, x, z); B.color('#6d6f73');
    // sides
    let i = B.v(b[0], 0, b[1], c, 0, -s); B.v(cc[0], 0, cc[1], c, 0, -s); B.v(cc[0], height, cc[1], c, 0, -s); B.tri(i, i + 2, i + 1);
    i = B.v(d[0], 0, d[1], -c, 0, s); B.v(a[0], 0, a[1], -c, 0, s); B.v(d[0], height, d[1], -c, 0, s); B.tri(i, i + 2, i + 1);
    B.quad(d[0], 0, d[1], cc[0], 0, cc[1], cc[0], height, cc[1], d[0], height, d[1]);
    // edge stripe on top lip
    B.color('#f1c40f');
    const lip = 0.12;
    B.quad(d[0], height, d[1], cc[0], height, cc[1], cc[0], height + lip, cc[1], d[0], height + lip, d[1]);
    // supports
    this.ramps.push({ x, z, heading, length, height, width });
  }

  // ------------------------------------------------------------------------- generation
  _generate() {
    const rng = this.rng;
    this._genRoads();
    for (const b of this.blocks) {
      this._genSidewalk(b);
      const r = makeRng(Math.floor((b.cx + 1000) * 31 + (b.cz + 1000) * 977));
      try {
        if (b.special) this._genSpecial(b, r);
        else if (b.district === 'downtown') this._genDowntown(b, r);
        else if (b.district === 'deco') this._genDeco(b, r);
        else if (b.district === 'mixed') this._genMixed(b, r);
        else if (b.district === 'suburb') this._genSuburb(b, r);
        else if (b.district === 'villas') this._genVillas(b, r);
        else if (b.district === 'industrial') this._genIndustrial(b, r);
        else if (b.district === 'port') this._genPort(b, r);
        else if (b.district === 'park') this._genPark(b, r);
        else if (b.district === 'edge') this._genEdge(b, r);
      } catch (e) { console.error('[world gen block]', b.district, e); }
      this._genFurniture(b, r);
    }
    this._genTrafficPoles();
    try { this._genStringLights(makeRng(0x5f1e57a)); } catch (e) { console.warn('[world] string lights', e); }
    this._genCoast(rng);
    this._genOutskirts(rng);
    // places fallbacks
    const P = this.places;
    P.beach = P.beach || { x: 432, z: 150, name: 'Playa Coral' };
    P.port = P.port || { x: 120, z: -404, name: 'Puerto de Carga' };
    P.downtown = P.downtown || { x: 12, z: 12, name: 'Centro Financiero' };
    P.villas = P.villas || { x: -400, z: 404, name: 'Colinas de Altamira' };
    P.park = P.park || { x: -80, z: 244, name: 'Parque de la Laguna' };
    P.pier = { x: 520, z: 96, name: 'Muelle del Sol' };
    for (const k of ['safehouse', 'hospital', 'policeStation', 'garage', 'sprayShop', 'gunShop']) if (!P[k]) P[k] = { x: 0, z: 0, name: k };
    const sh = P.safehouse;
    this.spawn = { x: sh.x, z: sh.z, heading: sh.heading ?? 0 };
  }

  _genRoads() {
    const Y = 0.02;
    for (const e of this.edges) {
      const W = e.width, hw = W / 2, tile = W > 13 ? G_MAIN : G_ROAD;
      let s0, s1;
      if (e.axis === 'z') { s0 = e.a.z + e.a.wz / 2; s1 = e.b.z - e.b.wz / 2; }
      else { s0 = e.a.x + e.a.wx / 2; s1 = e.b.x - e.b.wx / 2; }
      const zebA = e.a.links.length >= 3, zebB = e.b.links.length >= 3;
      const r0 = s0 + (zebA ? 4 : 0), r1 = s1 - (zebB ? 4 : 0);
      this._roadQuad(e.axis, e.line, hw, r0, r1, tile, Y, W);
      if (zebA) this._roadQuad(e.axis, e.line, hw, s0, s0 + 4, G_ZEBRA, Y, 4, true);
      if (zebB) this._roadQuad(e.axis, e.line, hw, s1 - 4, s1, G_ZEBRA, Y, 4, true);
      // highway median barrier on the ring roads
      if (W >= 20) {
        const m0 = s0 + 10, m1 = s1 - 10;
        if (m1 > m0) {
          if (e.axis === 'z') { this.pbox(e.line - 0.3, 0, m0, e.line + 0.3, 0.85, m1, '#c9c5bc'); this.collider(e.line - 0.3, m0, e.line + 0.3, m1, 0.85); }
          else { this.pbox(m0, 0, e.line - 0.3, m1, 0.85, e.line + 0.3, '#c9c5bc'); this.collider(m0, e.line - 0.3, m1, e.line + 0.3, 0.85); }
        }
      }
    }
    for (const n of this.nodes) this.gq(G_ASPH, n.x - n.wx / 2, n.z - n.wz / 2, n.x + n.wx / 2, n.z + n.wz / 2, Y, 8);
  }
  _roadQuad(axis, line, hw, s0, s1, tile, y, tileLen, zebra = false) {
    if (s1 - s0 < 0.05) return;
    const B = this.B(M_GROUND, axis === 'z' ? line : (s0 + s1) / 2, axis === 'z' ? (s0 + s1) / 2 : line);
    B.t = tile; B.color('#ffffff');
    const across = zebra ? (2 * hw) / 4 : 1;
    if (axis === 'z') {
      const x0 = line - hw, x1 = line + hw;
      const a = B.v(x0, y, s1, 0, 1, 0, 0, s1 / tileLen), b = B.v(x1, y, s1, 0, 1, 0, across, s1 / tileLen);
      const c = B.v(x1, y, s0, 0, 1, 0, across, s0 / tileLen), d = B.v(x0, y, s0, 0, 1, 0, 0, s0 / tileLen);
      B.tri(a, b, c); B.tri(a, c, d);
    } else {
      const z0 = line - hw, z1 = line + hw;
      const a = B.v(s0, y, z1, 0, 1, 0, across, s0 / tileLen), b = B.v(s1, y, z1, 0, 1, 0, across, s1 / tileLen);
      const c = B.v(s1, y, z0, 0, 1, 0, 0, s1 / tileLen), d = B.v(s0, y, z0, 0, 1, 0, 0, s0 / tileLen);
      B.tri(a, b, c); B.tri(a, c, d);
    }
  }

  _genSidewalk(b) {
    const w = b.walk, H = CURB_H, C = 0.32;
    const strips = [];
    if (w.nz) strips.push(['nz', b.x0, b.z0, b.x1, b.z0 + SIDEWALK]);
    if (w.pz) strips.push(['pz', b.x0, b.z1 - SIDEWALK, b.x1, b.z1]);
    if (w.nx) strips.push(['nx', b.x0, b.z0 + (w.nz ? SIDEWALK : 0), b.x0 + SIDEWALK, b.z1 - (w.pz ? SIDEWALK : 0)]);
    if (w.px) strips.push(['px', b.x1 - SIDEWALK, b.z0 + (w.nz ? SIDEWALK : 0), b.x1, b.z1 - (w.pz ? SIDEWALK : 0)]);
    for (const [side, x0, z0, x1, z1] of strips) {
      if (side === 'nz') { this.gq(G_CURB, x0, z0, x1, z0 + C, H, 4); this.gq(G_PAVER, x0, z0 + C, x1, z1, H, 4); this.gface(G_CURB, x0, z0, x1, z0, 0, H, 'nz'); this.gface(G_CURB, b.ix0, z1, b.ix1, z1, 0, H, 'pz'); }
      if (side === 'pz') { this.gq(G_CURB, x0, z1 - C, x1, z1, H, 4); this.gq(G_PAVER, x0, z0, x1, z1 - C, H, 4); this.gface(G_CURB, x0, z1, x1, z1, 0, H, 'pz'); this.gface(G_CURB, b.ix0, z0, b.ix1, z0, 0, H, 'nz'); }
      if (side === 'nx') { this.gq(G_CURB, x0, z0, x0 + C, z1, H, 4); this.gq(G_PAVER, x0 + C, z0, x1, z1, H, 4); this.gface(G_CURB, x0, b.z0, x0, b.z1, 0, H, 'nx'); this.gface(G_CURB, x1, b.iz0, x1, b.iz1, 0, H, 'px'); }
      if (side === 'px') { this.gq(G_CURB, x1 - C, z0, x1, z1, H, 4); this.gq(G_PAVER, x0, z0, x1 - C, z1, H, 4); this.gface(G_CURB, x1, b.z0, x1, b.z1, 0, H, 'px'); this.gface(G_CURB, x0, b.iz0, x0, b.iz1, 0, H, 'nx'); }
    }
  }

  // street furniture along the sidewalks of a block
  _genFurniture(b, rng) {
    const w = b.walk;
    const d = b.district;
    const sides = [];
    if (w.nz) sides.push({ s: 'nz', ax: b.x0, az: b.z0, bx: b.x1, bz: b.z0, rot: Math.PI, main: b.main.nz, line: b.lz0 });
    if (w.pz) sides.push({ s: 'pz', ax: b.x0, az: b.z1, bx: b.x1, bz: b.z1, rot: 0, main: b.main.pz, line: b.lz1 });
    if (w.nx) sides.push({ s: 'nx', ax: b.x0, az: b.z0, bx: b.x0, bz: b.z1, rot: -Math.PI / 2, main: b.main.nx, line: b.lx0 });
    if (w.px) sides.push({ s: 'px', ax: b.x1, az: b.z0, bx: b.x1, bz: b.z1, rot: Math.PI / 2, main: b.main.px, line: b.lx1 });
    for (const sd of sides) {
      const L = Math.hypot(sd.bx - sd.ax, sd.bz - sd.az);
      const dx = (sd.bx - sd.ax) / L, dz = (sd.bz - sd.az) / L;
      const nx = Math.sin(sd.rot), nz = Math.cos(sd.rot); // towards road
      const at = (t, off) => [sd.ax + dx * t - nx * off, sd.az + dz * t - nz * off];
      const used = [];
      const free = (t, r) => used.every((u) => Math.abs(u - t) > r);
      // lamps
      const nL = Math.max(1, Math.round((L - 16) / 34));
      for (let k = 0; k < nL; k++) {
        const t = nL === 1 ? L / 2 : 9 + k * ((L - 18) / (nL - 1));
        const [x, z] = at(t, 0.7); this.addLamp(x, z, sd.rot); used.push(t);
      }
      const bigRoad = sd.main;
      // bus stop on main avenues
      if (bigRoad && L > 40 && rng() < 0.45 && d !== 'edge' && d !== 'port') {
        const t = L * (0.3 + rng() * 0.4);
        if (free(t, 5)) { this._busStop(...at(t, 1.0), sd.rot + Math.PI, rng); used.push(t); this.busStops.push({ x: at(t, 1)[0], z: at(t, 1)[1], heading: sd.rot }); }
      }
      // trees / palms
      const treeKind = d === 'deco' || d === 'villas' || (bigRoad && d !== 'industrial') ? 'palm' : d === 'downtown' ? 'planter' : (d === 'mixed' || d === 'suburb' || d === 'park') ? 'tree' : null;
      if (treeKind) {
        const step = treeKind === 'palm' ? 14 : 16;
        for (let t = 12; t < L - 10; t += step + rng() * 4) {
          if (!free(t, 3)) continue;
          const [x, z] = at(t, 1.0);
          // street trees and small palms (<= 9.6 m) break; big palms and concrete planters stay solid
          if (treeKind === 'palm') {
            const rec = this._propBegin('palm', x, z);
            const ph = this.addPalm(x, z, rng);
            if (ph <= 9.6) this._propEnd(rec, 0.35, 4); else { this._propCancel(rec); this.collider(x - 0.35, z - 0.35, x + 0.35, z + 0.35, 4); }
          } else if (treeKind === 'planter') { this.pbox(x - 0.8, 0, z - 0.8, x + 0.8, 0.55, z + 0.8, '#8c8a84'); this.addTree(x, z, rng, 0.6); this.collider(x - 0.35, z - 0.35, x + 0.35, z + 0.35, 4); }
          else { const rec = this._propBegin('tree', x, z); this.addTree(x, z, rng, 0.85); this._propEnd(rec, 0.35, 4); }
          used.push(t);
        }
      }
      // small props
      const props = [['hydrant', 0.5], ['bin', 0.7], ['bench', d === 'downtown' || d === 'deco' ? 0.6 : 0.3], ['bin', 0.3]];
      for (const [kind, p] of props) {
        if (rng() > p) continue;
        for (let tries = 0; tries < 4; tries++) {
          const t = 8 + rng() * (L - 16);
          if (!free(t, 2.2)) continue;
          if (kind === 'hydrant') { const [x, z] = at(t, 0.6); this.brkTpl('hydrant', this.T.hydrant, x, CURB_H, z, sd.rot); }
          else if (kind === 'bin') { const [x, z] = at(t, 0.65); this.brkTpl('bin', this.T.bin, x, CURB_H, z, sd.rot); }
          else { const [x, z] = at(t, 1.0); this.brkTpl('bench', this.T.bench, x, CURB_H, z, sd.rot + Math.PI); }
          used.push(t); break;
        }
      }
      // parking spots on 18 m avenues (parking lane 1.5 m into the road)
      if (bigRoad && d !== 'edge') {
        const W = sd.s === 'nz' || sd.s === 'pz' ? widthZ(sd.line) : widthX(sd.line);
        if (W === 18) {
          // traffic on this side of the road drives along +d or -d ?
          const travel = Math.atan2(dx, dz); // heading along the side
          const rightX = -Math.cos(travel), rightZ = Math.sin(travel);
          // the block is on the right of travel if right points away from road (−n)
          const h = (rightX * -nx + rightZ * -nz) > 0 ? travel : travel + Math.PI;
          for (let t = 14; t < L - 14; t += 6.5) {
            if (!free(t, 3)) continue;
            const [x, z] = at(t, -1.5);
            this.parkingSpots.push({ x, z, heading: h, fill: d === 'downtown' || d === 'deco' ? 0.68 : 0.55 });
          }
        }
      }
      // kerb-side parking on one side (the block's -x / -z face) of the 12 m streets in the city districts
      if (!bigRoad && (sd.s === 'nz' || sd.s === 'nx') && (d === 'downtown' || d === 'deco' || d === 'mixed')) {
        const W = sd.s === 'nz' ? widthZ(sd.line) : widthX(sd.line);
        if (W === 12) {
          const travel = Math.atan2(dx, dz);
          const rightX = -Math.cos(travel), rightZ = Math.sin(travel);
          const h = (rightX * -nx + rightZ * -nz) > 0 ? travel : travel + Math.PI;
          for (let t = 15; t < L - 15; t += 6.4) {
            if (!free(t, 2.6)) continue;
            const [x, z] = at(t, -1.0);
            if (this._rast(x, z) !== 1 || this._rast(...at(t, -3)) !== 1) continue; // a real road lane next to the kerb
            this.parkingSpots.push({ x, z, heading: h, fill: d === 'mixed' ? 0.55 : 0.65, narrow: true });
          }
        }
      }
    }
  }

  _busStop(x, z, rot, rng) {
    // rot faces the building side; shelter opens toward the road
    const B = this.B(M_PROP, x, z);
    const P = (lx, lz) => this._loc(x, z, rot, lx, lz);
    B.color('#2b3a42');
    for (const lx of [-1.9, 1.9]) { const [px, pz] = P(lx, 0.7); B.box(px - 0.06, CURB_H, pz - 0.06, px + 0.06, CURB_H + 2.6, pz + 0.06); }
    this.prbox(x, CURB_H + 2.6, z, 2.1, 0.1, 1.0, rot, '#2b3a42');
    const [bx, bz] = P(0, 0.75);
    this.prbox(bx, CURB_H + 0.25, bz, 1.8, 2.2, 0.04, rot, '#9fc3cf');
    const ads = ['bb_mango', 'bb_faro', 'bb_pollo', 'bb_radio', 'bb_tortuga', 'bb_cine', 'bb_banco'];
    const [ax, az] = P(1.9, 0.0);
    this.sign(ads[(rng() * ads.length) | 0], ax, CURB_H + 1.4, az, rot + Math.PI / 2, 1.4, 0.7 * 1.4 / 1.4 * 1.0, '#ffffff', true);
    this.tpl(this.T.bench, ...P(0, 0.35), CURB_H, rot + Math.PI);
    const [sx, sz] = P(-2.4, -0.2);
    this.pbox(sx - 0.04, CURB_H, sz - 0.04, sx + 0.04, CURB_H + 2.8, sz + 0.04, '#666');
    this.sign('s_parada', sx, CURB_H + 2.6, sz, rot + Math.PI, 0.5, 0.5, '#ffffff', true);
    void B;
  }

  _genTrafficPoles() {
    for (const n of this.nodes) {
      if (!n.hasLight) continue;
      const linked = n.links.map((id) => this.nodes[id]);
      const dirs = [[0, 1], [0, -1], [1, 0], [-1, 0]];
      for (const [dx, dz] of dirs) {
        // approach from the node on the -d side, travelling +d
        const from = linked.find((m) => Math.sign(m.x - n.x) === -dx && Math.sign(m.z - n.z) === -dz && (dx === 0 ? m.x === n.x : m.z === n.z));
        if (!from) continue;
        const h = Math.atan2(dx, dz);
        const rx = -Math.cos(h), rz = Math.sin(h);
        const halfAlong = dz !== 0 ? n.wz / 2 : n.wx / 2;
        const halfAcross = dz !== 0 ? n.wx / 2 : n.wz / 2;
        const px = n.x - dx * (halfAlong + 0.9) + rx * (halfAcross + 0.8);
        const pz = n.z - dz * (halfAlong + 0.9) + rz * (halfAcross + 0.8);
        const rot = h + Math.PI;
        const mast = halfAcross >= 8.5;
        this.tpl(mast ? this.T.tlMast : this.T.tlPole, px, CURB_H, pz, rot);
        this.collider(px - 0.22, pz - 0.22, px + 0.22, pz + 0.22, 5);
        const axis = dz !== 0 ? 'z' : 'x';
        const heads = mast ? [[-5.8, 5.6], [0, 3.6]] : [[0, 3.85]];
        for (const [lx, ly] of heads) {
          for (let k = 0; k < 3; k++) {
            const [wx, wz] = this._loc(px, pz, rot, lx, 0.32);
            this._tl.push({ node: n.id, axis, k, x: wx, y: CURB_H + ly + (1 - k) * 0.32, z: wz });
          }
        }
      }
    }
  }

  // ------------------------------------------------------------------------- lots & buildings
  // split the interior into lots along its perimeter. returns lots with front side + leftover court
  _perimeterLots(b, depth, minW, maxW, rng) {
    const x0 = b.ix0, x1 = b.ix1, z0 = b.iz0, z1 = b.iz1;
    const W = x1 - x0, D = z1 - z0;
    const lots = [];
    const split = (a0, a1) => {
      const out = []; let a = a0;
      while (a1 - a > maxW + minW) { const w = minW + rng() * (maxW - minW); out.push([a, a + w]); a += w; }
      if (a1 - a > maxW) { const m = (a + a1) / 2; out.push([a, m], [m, a1]); } else out.push([a, a1]);
      return out;
    };
    if (D < depth * 2 + 6) {
      const m = (z0 + z1) / 2;
      for (const [a, c] of split(x0, x1)) { lots.push({ x0: a, x1: c, z0, z1: m, front: 'nz' }, { x0: a, x1: c, z0: m, z1, front: 'pz' }); }
      return { lots, court: null };
    }
    for (const [a, c] of split(x0, x1)) { lots.push({ x0: a, x1: c, z0, z1: z0 + depth, front: 'nz' }); lots.push({ x0: a, x1: c, z0: z1 - depth, z1, front: 'pz' }); }
    if (W >= depth * 2 + 6) {
      for (const [a, c] of split(z0 + depth, z1 - depth)) { lots.push({ x0, x1: x0 + depth, z0: a, z1: c, front: 'nx' }); lots.push({ x0: x1 - depth, x1, z0: a, z1: c, front: 'px' }); }
      return { lots, court: { x0: x0 + depth, x1: x1 - depth, z0: z0 + depth, z1: z1 - depth } };
    }
    return { lots, court: { x0, x1, z0: z0 + depth, z1: z1 - depth } };
  }
  // dims of a lot along its front & depth
  _lotFrame(l) {
    const along = l.front === 'nz' || l.front === 'pz' ? 'x' : 'z';
    return { along, w: along === 'x' ? l.x1 - l.x0 : l.z1 - l.z0, d: along === 'x' ? l.z1 - l.z0 : l.x1 - l.x0, rot: FACING[l.front] };
  }
  // rect of a building of width w (along front) and depth d inside lot, set back 'sb' from the front edge
  _placeInLot(l, w, d, sb = 0) {
    const cxl = (l.x0 + l.x1) / 2, czl = (l.z0 + l.z1) / 2;
    switch (l.front) {
      case 'nz': return [cxl - w / 2, l.z0 + sb, cxl + w / 2, l.z0 + sb + d];
      case 'pz': return [cxl - w / 2, l.z1 - sb - d, cxl + w / 2, l.z1 - sb];
      case 'nx': return [l.x0 + sb, czl - w / 2, l.x0 + sb + d, czl + w / 2];
      default: return [l.x1 - sb - d, czl - w / 2, l.x1 - sb, czl + w / 2];
    }
  }
  // point on the front face centre of rect r facing f, pushed out by 'off'
  _frontPoint(r, f, off = 0) {
    const [x0, z0, x1, z1] = r;
    switch (f) {
      case 'nz': return [(x0 + x1) / 2, z0 - off];
      case 'pz': return [(x0 + x1) / 2, z1 + off];
      case 'nx': return [x0 - off, (z0 + z1) / 2];
      default: return [x1 + off, (z0 + z1) / 2];
    }
  }
  _faceWidth(r, f) { return f === 'nz' || f === 'pz' ? r[2] - r[0] : r[3] - r[1]; }
  // sidewalk point in front of a block side (for places)
  _sidewalkPoint(b, f, t = 0.5) {
    switch (f) {
      case 'nz': return { x: lerp(b.x0 + 6, b.x1 - 6, t), z: b.z0 + 2.2, heading: Math.PI };
      case 'pz': return { x: lerp(b.x0 + 6, b.x1 - 6, t), z: b.z1 - 2.2, heading: 0 };
      case 'nx': return { x: b.x0 + 2.2, z: lerp(b.z0 + 6, b.z1 - 6, t), heading: -Math.PI / 2 };
      default: return { x: b.x1 - 2.2, z: lerp(b.z0 + 6, b.z1 - 6, t), heading: Math.PI / 2 };
    }
  }
  _roofClutter(x0, z0, x1, z1, y, rng, n = 3, tanks = false) {
    const w = x1 - x0, d = z1 - z0;
    if (w < 4 || d < 4) return;
    // AC units, dishes and vents fall in the near tier by size; antennas / water tanks stay in the mid tier (skyline)
    for (let k = 0; k < n; k++) {
      const x = x0 + 1.5 + rng() * (w - 3), z = z0 + 1.5 + rng() * (d - 3), q = rng();
      if (tanks && q < 0.3) this.tpl(this.T.waterTank, x, y, z, rng() * TAU, 0.8);
      else if (q < 0.65) this.tpl(this.T.ac, x, y, z, ((rng() * 4) | 0) * Math.PI / 2);
      else if (q < 0.8) this.tpl(this.T.dish, x, y, z, rng() * TAU);
      else if (q < 0.9) this.tpl(this.T.antenna, x, y, z, rng() * TAU);
      else this.pbox(x - 1.2, y, z - 1, x + 1.2, y + 2.2, z + 1, '#bdb8ae');
    }
  }
  _parapet(x0, z0, x1, z1, y, hex = '#e6e1d8', h = 0.9, t = 0.3) {
    this.pbox(x0, y, z0, x1, y + h, z0 + t, hex); this.pbox(x0, y, z1 - t, x1, y + h, z1, hex);
    this.pbox(x0, y, z0 + t, x0 + t, y + h, z1 - t, hex); this.pbox(x1 - t, y, z0 + t, x1, y + h, z1 - t, hex);
  }

  // glass tower with podium
  _tower(x0, z0, x1, z1, h, rng, opts = {}) {
    const styles = [FS.glassBlue, FS.glassTeal, FS.glassBronze, FS.office, FS.glassBlue, FS.glassTeal];
    const st = opts.style || styles[(rng() * styles.length) | 0];
    const snap = (v) => Math.max(9, Math.floor(v / 3) * 3);
    let w = snap(x1 - x0), d = snap(z1 - z0);
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    const X0 = cx - w / 2, X1 = cx + w / 2, Z0 = cz - d / 2, Z1 = cz + d / 2;
    const uo = ((rng() * 4) | 0) * 0.25, vo = ((rng() * 4) | 0) * 0.25;
    // podium: shops + 0-2 office floors
    this.prism(X0, Z0, X1, Z1, 0, 4.5, FS.shop, '#ffffff', { roof: false, uo: ((rng() * 4) | 0) * 0.25 });
    const podFl = (rng() * 3) | 0;
    const podTop = 4.5 + podFl * 3.6;
    if (podFl) this.prism(X0, Z0, X1, Z1, 4.5, podTop, FS.office, '#ffffff', { roof: false, uo, vo });
    this.B(M_BUILD, cx, cz).t = T_ROOF_CONC;
    { const B = this.B(M_BUILD, cx, cz); B.t = T_ROOF_CONC; B.color('#ffffff'); B.hquad(X0, Z0, X1, Z1, podTop, 16); }
    this.collider(X0, Z0, X1, Z1, h);
    const tint = st === FS.office ? '#ffffff' : ['#ffffff', '#f2f8ff', '#fff8ee'][(rng() * 3) | 0];
    const type = opts.type || (rng() < 0.35 ? 'setback' : rng() < 0.5 ? 'octa' : 'box');
    let topRect;
    const ins = w > 24 && d > 24 ? 3 : 0;
    if (type === 'box' || Math.min(w, d) < 18) {
      const a = [X0 + ins, Z0 + ins, X1 - ins, Z1 - ins];
      this.prism(a[0], a[1], a[2], a[3], podTop, h, st, tint, { uo, vo });
      topRect = a;
    } else if (type === 'setback') {
      let a = [X0 + ins, Z0 + ins, X1 - ins, Z1 - ins], y = podTop;
      const tiers = 2 + ((rng() * 2) | 0);
      for (let k = 0; k < tiers; k++) {
        const yt = k === tiers - 1 ? h : y + (h - y) * (0.45 + rng() * 0.2);
        this.prism(a[0], a[1], a[2], a[3], y, yt, st, tint, { uo, vo: vo + (y - podTop) / st.th });
        if (k < tiers - 1) {
          this._parapet(a[0], a[1], a[2], a[3], yt, '#d9d6cf', 1.0, 0.4);
          const s = 3 * (1 + ((rng() * 2) | 0));
          if (a[2] - a[0] - 2 * s < 9 || a[3] - a[1] - 2 * s < 9) { topRect = a; h = yt; break; }
          a = [a[0] + s, a[1] + s, a[2] - s, a[3] - s];
        }
        y = yt; topRect = a;
      }
    } else {
      const a = [X0 + ins, Z0 + ins, X1 - ins, Z1 - ins], c = Math.min(6, Math.floor((Math.min(a[2] - a[0], a[3] - a[1]) / 4) / 3) * 3 || 3);
      const pts = [[a[0] + c, a[1]], [a[2] - c, a[1]], [a[2], a[1] + c], [a[2], a[3] - c], [a[2] - c, a[3]], [a[0] + c, a[3]], [a[0], a[3] - c], [a[0], a[1] + c]];
      this.polyPrism(pts, podTop, h, st, tint, { uo, vo });
      topRect = [a[0] + c, a[1] + c, a[2] - c, a[3] - c];
      // crown ring
      const col = PAL.neon[(rng() * PAL.neon.length) | 0];
      for (let i = 0; i < 8; i++) {
        const p = pts[i], q = pts[(i + 1) % 8];
        const mx = (p[0] + q[0]) / 2, mz = (p[1] + q[1]) / 2, L = Math.hypot(q[0] - p[0], q[1] - p[1]);
        const rot = Math.atan2(mx - cx, mz - cz);
        const nrot = Math.round(rot / (Math.PI / 4)) * (Math.PI / 4);
        this.sign('white', mx + Math.sin(nrot) * 0.06, h - 0.6, mz + Math.cos(nrot) * 0.06, nrot, L, 0.35, col);
      }
    }
    const [t0, t1, t2, t3] = topRect;
    // crown neon strips on box/setback tops
    if (type !== 'octa' && rng() < 0.6) {
      const col = PAL.neon[(rng() * PAL.neon.length) | 0];
      const yy = h - 0.5;
      this.sign('white', (t0 + t2) / 2, yy, t3 + 0.06, 0, t2 - t0, 0.3, col);
      this.sign('white', (t0 + t2) / 2, yy, t1 - 0.06, Math.PI, t2 - t0, 0.3, col);
      this.sign('white', t2 + 0.06, yy, (t1 + t3) / 2, Math.PI / 2, t3 - t1, 0.3, col);
      this.sign('white', t0 - 0.06, yy, (t1 + t3) / 2, -Math.PI / 2, t3 - t1, 0.3, col);
    }
    this._parapet(t0, t1, t2, t3, h, '#cfccc4', 1.1, 0.35);
    const tw = t2 - t0, td = t3 - t1, tcx = (t0 + t2) / 2, tcz = (t1 + t3) / 2;
    if (tw >= 20 && td >= 20 && rng() < 0.5) {
      this.flatSign('helipad', tcx, h + 0.06, tcz, 14, 14);
    } else if (tw > 12 && td > 12) {
      const pw = tw * 0.45, pd = td * 0.45;
      this.prism(tcx - pw / 2, tcz - pd / 2, tcx + pw / 2, tcz + pd / 2, h, h + 4.5, FS.concrete, '#ffffff', { roof: T_ROOF_CONC });
      this._roofClutter(t0 + 1, t1 + 1, t2 - 1, t3 - 1, h, rng, 3);
    }
    if (h > 110 && rng() < 0.7) {
      const sh = 12 + rng() * 20;
      this.pbox(tcx - 0.25, h, tcz - 0.25, tcx + 0.25, h + sh, tcz + 0.25, '#b8bcc0');
      this.sbox(tcx - 0.35, h + sh, tcz - 0.35, tcx + 0.35, h + sh + 0.6, tcz + 0.35, 'white', '#ff2a2a');
    }
    if (opts.roofSign) {
      const sw = Math.min(tw * 0.9, 26), sh2 = sw * 110 / 640;
      this.sign(opts.roofSign, tcx, h + 2.2 + sh2 / 2, t3 - 1.5, 0, sw, sh2, '#ffffff', true);
      this.pbox(tcx - sw / 2, h, t3 - 1.7, tcx - sw / 2 + 0.3, h + 2.4, t3 - 1.4, '#555'); this.pbox(tcx + sw / 2 - 0.3, h, t3 - 1.7, tcx + sw / 2, h + 2.4, t3 - 1.4, '#555');
    }
    return { rect: [X0, Z0, X1, Z1], h };
  }

  // art-deco low rise on a lot (with shop, awning, neon)
  _decoBuilding(l, rng, opts = {}) {
    const f = this._lotFrame(l);
    const bay = 3.5;
    const w = Math.max(7, Math.floor((f.w - 0.6) / bay) * bay), d = Math.max(8, Math.min(f.d - 1, 18));
    const r = this._placeInLot(l, w, d, 0);
    const floors = opts.floors || (2 + ((rng() * 3) | 0));
    const H = 4.5 + (floors - 1) * 3.5;
    const tint = opts.tint || PAL.deco[(rng() * PAL.deco.length) | 0];
    const accent = PAL.decoAccent[(rng() * PAL.decoAccent.length) | 0];
    const st = rng() < 0.55 ? FS.decoA : FS.decoB;
    const shopFace = this.prism(r[0], r[1], r[2], r[3], 0, 4.5, FS.shop, '#ffffff', { roof: false, uo: ((rng() * 4) | 0) * 0.25 });
    this.prism(r[0], r[1], r[2], r[3], 4.5, H, st, tint, { uo: ((rng() * 4) | 0) * 0.25, vo: ((rng() * 4) | 0) * 0.25, roofTint: '#ffffff' });
    this.collider(r[0], r[1], r[2], r[3], H + 1);
    // accent band & parapet
    this._parapet(r[0] - 0.15, r[1] - 0.15, r[2] + 0.15, r[3] + 0.15, H - 0.2, accent, 0.45, 0.35);
    this._parapet(r[0], r[1], r[2], r[3], H + 0.25, tint, 0.8, 0.3);
    this.pbox(r[0] - 0.12, 4.4, r[1] - 0.12, r[2] + 0.12, 4.65, r[3] + 0.12, accent);
    // stepped deco crown on the front
    const [fx, fz] = this._frontPoint(r, l.front, 0);
    const along = f.along;
    const cw = Math.min(w * 0.4, 7);
    if (along === 'x') {
      const zz0 = l.front === 'nz' ? r[1] : r[3] - 1.2, zz1 = zz0 + 1.2;
      this.pbox(fx - cw / 2, H, zz0, fx + cw / 2, H + 2.4, zz1, tint); this.pbox(fx - cw / 4, H + 2.4, zz0, fx + cw / 4, H + 3.6, zz1, tint);
      this.pbox(fx - cw / 2 - 0.05, H + 1.0, zz0 - 0.05, fx + cw / 2 + 0.05, H + 1.25, zz1 + 0.05, accent);
    } else {
      const xx0 = l.front === 'nx' ? r[0] : r[2] - 1.2, xx1 = xx0 + 1.2;
      this.pbox(xx0, H, fz - cw / 2, xx1, H + 2.4, fz + cw / 2, tint); this.pbox(xx0, H + 2.4, fz - cw / 4, xx1, H + 3.6, fz + cw / 4, tint);
      this.pbox(xx0 - 0.05, H + 1.0, fz - cw / 2 - 0.05, xx1 + 0.05, H + 1.25, fz + cw / 2 + 0.05, accent);
    }
    // awning + neon sign
    const [ax, az] = this._frontPoint(r, l.front, 0.02);
    const fw = this._faceWidth(r, l.front);
    if (rng() < 0.8) this.awning(ax, 3.5, az, f.rot, Math.min(fw - 1, 9), 1.5, (rng() * 8) | 0);
    const shops = this._shopFront(r, l.front, shopFace, rng);
    const neonNames = Object.keys(this.signRects).filter((k) => k.startsWith('n_'));
    const nn = opts.neon || this._shopNeon(shops, fw) || neonNames[(rng() * neonNames.length) | 0];
    const [sx, sz] = this._frontPoint(r, l.front, 0.08);
    this.sign(nn, sx, 5.6, sz, f.rot, Math.min(fw - 1.5, 5.4), Math.min(fw - 1.5, 5.4) * 96 / 320);
    if (floors >= 3 && rng() < 0.35) {
      const blades = ['b_hotel', 'b_bar', 'b_club', 'b_cine'];
      const off = fw / 2 - 0.6;
      const rx = Math.cos(f.rot), rz = -Math.sin(f.rot);
      const [bx, bz] = this._frontPoint(r, l.front, 0.8);
      this.sign(blades[(rng() * 4) | 0], bx + rx * off, 8.5, bz + rz * off, f.rot + Math.PI / 2, 1.4, 5.2, '#ffffff', true);
    }
    this._roofClutter(r[0] + 0.5, r[1] + 0.5, r[2] - 0.5, r[3] - 0.5, H, rng, 2);
    return { rect: r, H };
  }

  // apartment / mixed mid-rise
  _aptBuilding(l, rng, opts = {}) {
    const f = this._lotFrame(l);
    const bay = 3.2;
    const w = Math.max(9.6, Math.floor((f.w - 0.8) / bay) * bay), d = Math.max(9.6, Math.min(f.d - 1.5, 16));
    const r = this._placeInLot(l, w, d, 0);
    const floors = opts.floors || (3 + ((rng() * 5) | 0));
    const shop = opts.shop ?? rng() < 0.5;
    const base = shop ? 4.5 : 0;
    const H = base + (floors - (shop ? 1 : 0)) * 3.2;
    const tint = PAL.apt[(rng() * PAL.apt.length) | 0];
    const shopFace = shop ? this.prism(r[0], r[1], r[2], r[3], 0, 4.5, FS.shop, '#ffffff', { roof: false, uo: ((rng() * 4) | 0) * 0.25 }) : null;
    const st = rng() < 0.15 ? FS.office : FS.apt;
    this.prism(r[0], r[1], r[2], r[3], base, H, st, tint, { uo: ((rng() * 4) | 0) * 0.25, vo: ((rng() * 4) | 0) * 0.25 });
    this.collider(r[0], r[1], r[2], r[3], H + 1);
    this._parapet(r[0], r[1], r[2], r[3], H, tint, 0.7, 0.25);
    if (shop) {
      this.pbox(r[0] - 0.1, 4.4, r[1] - 0.1, r[2] + 0.1, 4.6, r[3] + 0.1, '#7a6a5a');
      const [ax, az] = this._frontPoint(r, l.front, 0.02);
      if (rng() < 0.6) this.awning(ax, 3.5, az, f.rot, Math.min(this._faceWidth(r, l.front) - 1, 8), 1.4, (rng() * 8) | 0);
      const shops = this._shopFront(r, l.front, shopFace, rng);
      if (rng() < 0.5) {
        const neonNames = Object.keys(this.signRects).filter((k) => k.startsWith('n_'));
        const [sx, sz] = this._frontPoint(r, l.front, 0.08);
        this.sign(this._shopNeon(shops, this._faceWidth(r, l.front)) || neonNames[(rng() * neonNames.length) | 0], sx, 5.4, sz, f.rot, 4.4, 4.4 * 96 / 320);
      }
    }
    this._roofClutter(r[0] + 0.4, r[1] + 0.4, r[2] - 0.4, r[3] - 0.4, H, rng, 3, true);
    return { rect: r, H };
  }

  // street life in front of the shops of one facade (the lot's front face): café tables, fruit / flower stands and chalk
  // A-frame boards, chosen from the same per-shop data the facade shader uses (shopInfo). Props of day shops are
  // day-only (folded away 21:00-8:00 as their fronts close); bars / late venues keep theirs out. Returns the shops.
  _shopFront(r, front, face, rng) {
    if (!face) return null;
    const fi = { pz: 0, nz: 1, px: 2, nx: 3 }[front], seed = face.seeds[fi], tw = face.tw;
    const L = this._faceWidth(r, front), u0 = face.uo + [0, 0.5, 0.25, 0.75][fi], rot = FACING[front];
    // t = distance along the face in the direction u grows (left -> right seen from the street)
    const P = (t, off) => {
      switch (front) {
        case 'pz': return [r[0] + t, r[3] + off];
        case 'nz': return [r[2] - t, r[1] - off];
        case 'px': return [r[2] + off, r[3] - t];
        default: return [r[0] - off, r[1] + t];
      }
    };
    const shops = [];
    for (let k = Math.floor(u0 * 4 + 1e-4); k < 4096; k++) {
      const ta = (k / 4 - u0) * tw; if (ta >= L - 0.05) break;
      const a = Math.max(0, ta), b = Math.min(L, ta + tw / 4);
      shops.push({ k, a, b, ...shopInfo(seed, k) });
    }
    const st = this.shopStats || (this.shopStats = { faces: 0, shops: 0, empty: 0, night: 0, day: 0, tables: 0, stands: 0, boards: 0, list: [] });
    st.faces++;
    const TABLE_TINT = { 2: [0.55, 0.85, 0.9], 10: [1, 0.72, 0.85], 24: [0.62, 0.45, 0.32], 26: [0.75, 0.5, 0.95], 27: [1, 0.55, 0.45], 30: [0.6, 1, 0.8] };
    for (const s of shops) {
      if (s.b - s.a >= 3.9) { st.shops++; st[s.cat] = (st[s.cat] || 0) + 1; }
      if (s.b - s.a < 3.9 || s.cat === 'empty' || s.cat === 'force') continue;
      const def = SHOP_CELLS[s.cell]; if (!def) continue;
      const day = s.cat === 'day';
      const tProp = s.a + (def.door === 'l' ? 2.6 : 1.4), tBoard = s.a + (def.door === 'l' ? 1.45 : 2.55);
      if (TABLE_TINT[s.cell] && rng() < 0.85) {
        const [x, z] = P(tProp, 0.85);
        this.tpl(day ? this.T.cafeSetDay : this.T.cafeSet, x, CURB_H, z, rot, 1, M_PROP, TABLE_TINT[s.cell]);
        st.tables++; if (st.list.length < 400) st.list.push({ x, z, rot, cell: s.cell, what: 'mesas' });
      } else if (s.cell === 0 || s.cell === 8) {
        const [x, z] = P(tProp, 0.55); this.tpl(s.cell === 0 ? this.T.fruitStand : this.T.flowerStand, x, CURB_H, z, rot);
        st.stands++; if (st.list.length < 400) st.list.push({ x, z, rot, cell: s.cell, what: 'puesto' });
      }
      const af = SHOP_AFRAME[s.cell];
      if (af && rng() < 0.75) { const [x, z] = P(tBoard, 0.6); this._aframe(af, x, z, rot, day); st.boards++; }
    }
    return shops;
  }
  // upper-floor neon matching the shop in the middle of the facade (if it has one)
  _shopNeon(shops, L) {
    if (!shops) return null;
    const s = shops.find((q) => q.a <= L / 2 && q.b > L / 2);
    return s && s.cat !== 'empty' && SHOP_NEON[s.cell] && this.signRects[SHOP_NEON[s.cell]] ? SHOP_NEON[s.cell] : null;
  }
  // chalk A-frame board (two leaning boards) on the sidewalk, facing rot; day-only boards use u + 10 (sign shader)
  _aframe(name, x, z, rot, dayOnly) {
    const r = this.signRects[name]; if (!r) return;
    const B = this.B(M_SIGN, x, z); B.color('#ffffff');
    const du = dayOnly ? 10 : 0, nx = Math.sin(rot), nz = Math.cos(rot), rx = nz, rz = -nx, hw = 0.3, sp = 0.24, y0 = CURB_H, y1 = CURB_H + 0.95;
    B.quad(x - rx * hw + nx * sp, y0, z - rz * hw + nz * sp, x + rx * hw + nx * sp, y0, z + rz * hw + nz * sp, x + rx * hw, y1, z + rz * hw, x - rx * hw, y1, z - rz * hw, r[0] + du, r[1], r[2] + du, r[3]);
    B.quad(x + rx * hw - nx * sp, y0, z + rz * hw - nz * sp, x - rx * hw - nx * sp, y0, z - rz * hw - nz * sp, x - rx * hw, y1, z - rz * hw, x + rx * hw, y1, z + rz * hw, r[0] + du, r[1], r[2] + du, r[3]);
  }
  // festoon string lights zig-zagging across some narrow streets (deco / La Ribera), hung between facing facades;
  // warm or multicolour bulbs on the sign material (they glow at night with its emissive intensity)
  _genStringLights(rng) {
    const cols = this.colliders.filter((c) => c.h >= 8 && !c.brk);
    const solid = (x, z) => cols.some((c) => x > c.minX && x < c.maxX && z > c.minZ && z < c.maxZ);
    const lampR = this.signRects.lamp, darkR = this.signRects.dark;
    if (!lampR || !darkR) return;
    const lu = (lampR[0] + lampR[2]) / 2, lv = (lampR[1] + lampR[3]) / 2, du = (darkR[0] + darkR[2]) / 2, dv = (darkR[1] + darkR[3]) / 2;
    let strands = 0;
    for (const e of this.edges) {
      if (e.width !== 12) continue;
      const mx = (e.a.x + e.b.x) / 2, mz = (e.a.z + e.b.z) / 2, d = this._districtOf(mx, mz);
      if (rng() >= (d === 'deco' ? 0.6 : d === 'mixed' ? 0.3 : d === 'downtown' ? 0.12 : 0)) continue;
      const alongZ = e.axis === 'z';
      const s0 = (alongZ ? Math.min(e.a.z, e.b.z) : Math.min(e.a.x, e.b.x)) + 14, s1 = (alongZ ? Math.max(e.a.z, e.b.z) : Math.max(e.a.x, e.b.x)) - 14;
      const pal = rng() < 0.55 ? ['#ffd9a0', '#ffc878'] : ['#ff3d8b', '#2de2e6', '#ffd23f', '#57ff8a', '#ffb347'];
      const pt = (s, o) => (alongZ ? [e.line + o, s] : [s, e.line + o]);
      const STEP = 6, Y = 7.0, SAG = 1.1, N = 8;
      for (let s = s0, side = -1; s + STEP <= s1; s += STEP, side = -side) {
        const a = pt(s, side * 9.98), b = pt(s + STEP, -side * 9.98);
        const ai = pt(s, side * 10.3), bi = pt(s + STEP, -side * 10.3);
        if (!solid(ai[0], ai[1]) || !solid(bi[0], bi[1])) continue;
        const B = this.B(M_SIGN, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
        const P = (k) => { const t = k / N; return [a[0] + (b[0] - a[0]) * t, Y - SAG * 4 * t * (1 - t), a[1] + (b[1] - a[1]) * t]; };
        // wire: a thin ribbon facing down (seen from the street)
        B.color('#ffffff');
        for (let k = 0; k < N; k++) {
          const p = P(k), q = P(k + 1), dx = q[0] - p[0], dz = q[2] - p[2], l = Math.hypot(dx, dz) || 1, wx = -dz / l * 0.015, wz = dx / l * 0.015;
          B.quad(p[0] - wx, p[1], p[2] - wz, q[0] - wx, q[1], q[2] - wz, q[0] + wx, q[1], q[2] + wz, p[0] + wx, p[1], p[2] + wz, du, dv, du, dv);
        }
        // bulbs: small octahedra hanging under the wire
        for (let k = 1; k < N; k++) {
          const p = P(k), c = p[1] - 0.1, R = 0.085;
          B.color(pal[(k + strands) % pal.length]);
          const V = [[0, 1, 0], [0, -1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]].map(([x, y, z]) => B.v(p[0] + x * R, c + y * R * 1.3, p[2] + z * R, x, y, z, lu, lv));
          const [T0, B0, X1, X0, Z1, Z0] = V;
          B.tri(T0, Z1, X1); B.tri(T0, X1, Z0); B.tri(T0, Z0, X0); B.tri(T0, X0, Z1);
          B.tri(B0, X1, Z1); B.tri(B0, Z0, X1); B.tri(B0, X0, Z0); B.tri(B0, Z1, X0);
        }
        strands++;
      }
    }
    this.stringLightStrands = strands;
  }

  // suburban house
  _house(l, rng) {
    const f = this._lotFrame(l);
    const w = clamp(Math.floor((f.w - 4) / 3) * 3, 6, 12), d = 9;
    const r = this._placeInLot(l, w, d, 5);
    const floors = rng() < 0.45 ? 2 : 1, H = floors * 3;
    const tint = PAL.house[(rng() * PAL.house.length) | 0];
    this.prism(r[0], r[1], r[2], r[3], 0, H, FS.house, tint, { roof: false, vo: 0.75 - (floors - 1) * 0.25, uo: ((rng() * 4) | 0) * 0.25 });
    const along = f.along;
    this.gable(r[0], r[1], r[2], r[3], H, 2.2, along, PAL.roof[(rng() * PAL.roof.length) | 0], tint);
    this.collider(r[0], r[1], r[2], r[3], H + 2);
    // driveway + garage annex
    const side = rng() < 0.5 ? -1 : 1;
    const rx = Math.cos(f.rot), rz = -Math.sin(f.rot), fnx = Math.sin(f.rot), fnz = Math.cos(f.rot);
    const [fx, fz] = this._frontPoint(r, l.front, 0);
    const gx = fx + rx * side * (w / 2 + 1.8), gz = fz + rz * side * (w / 2 + 1.8);
    // driveway from garage to sidewalk
    const ex = gx + fnx * 5.2, ez = gz + fnz * 5.2;
    this.gq(G_CURB, Math.min(gx, ex) - (along === 'x' ? 1.6 : 0) - (along === 'z' ? 0 : 0), Math.min(gz, ez) - (along === 'z' ? 1.6 : 0), Math.max(gx, ex) + (along === 'x' ? 1.6 : 0), Math.max(gz, ez) + (along === 'z' ? 1.6 : 0), 0.03, 4);
    if (rng() < 0.6 && f.w - w > 7) {
      const gr = along === 'x' ? [gx - 1.7, Math.min(gz, gz - fnz * 6), gx + 1.7, Math.max(gz, gz - fnz * 6)] : [Math.min(gx, gx - fnx * 6), gz - 1.7, Math.max(gx, gx - fnx * 6), gz + 1.7];
      this.prism(gr[0], gr[1], gr[2], gr[3], 0, 2.8, FS.concrete, tint, { roof: T_ROOF_CONC });
      this.collider(gr[0], gr[1], gr[2], gr[3], 2.8);
    }
    // mailbox & yard trees & pool
    const [mx, mz] = this._frontPoint(r, l.front, 4.4);
    this.brkTpl('mailbox', this.T.mailbox, mx - rx * side * 2, 0, mz - rz * side * 2, f.rot);
    if (rng() < 0.7) { const [tx, tz] = this._frontPoint(r, l.front, 2.6); if (rng() < 0.5) this.addPalm(tx - rx * side * (w / 2 - 1), tz - rz * side * (w / 2 - 1), rng, 0.8); else this.addTree(tx - rx * side * (w / 2 - 1), tz - rz * side * (w / 2 - 1), rng, 0.8); }
    for (let k = 0; k < 3; k++) { const [bx, bz] = this._frontPoint(r, l.front, 0.8); this.tpl(rng() < 0.4 ? this.T.flowerBush : this.T.bush, bx + rx * (k - 1) * w * 0.3, 0, bz + rz * (k - 1) * w * 0.3, rng() * TAU, 0.7, M_FOL); }
    // back yard
    const backDepth = f.d - 5 - d;
    if (backDepth > 6 && rng() < 0.45) {
      const [px, pz] = this._frontPoint(r, l.front, -d - backDepth / 2);
      const pw = along === 'x' ? Math.min(w - 2, 7) : 3.4, pd = along === 'x' ? 3.4 : Math.min(w - 2, 7);
      this.gq(G_CURB, px - pw / 2 - 0.8, pz - pd / 2 - 0.8, px + pw / 2 + 0.8, pz + pd / 2 + 0.8, 0.02, 4);
      this.gq(G_POOL, px - pw / 2, pz - pd / 2, px + pw / 2, pz + pd / 2, 0.04, Math.max(pw, pd));
    } else if (backDepth > 4) { const [px, pz] = this._frontPoint(r, l.front, -d - backDepth / 2); this.addTree(px, pz, rng, 0.9); }
    // low fence on the lot sides (visual)
    const fence = '#f4f1ea';
    if (along === 'x') { this.pbox(l.x0, 0, l.z0 + 0.5, l.x0 + 0.08, 0.9, l.z1 - 0.5, fence); }
    else { this.pbox(l.x0 + 0.5, 0, l.z0, l.x1 - 0.5, 0.9, l.z0 + 0.08, fence); }
    return { rect: r };
  }

  // ------------------------------------------------------------------------- districts
  _genDowntown(b, rng) {
    this.gq(G_PLAZA, b.ix0, b.iz0, b.ix1, b.iz1, 0, 8);
    const dist = Math.hypot(b.cx, b.cz);
    const base = 30 + 175 * Math.exp(-Math.pow(dist / 190, 2));
    const W = b.ix1 - b.ix0, D = b.iz1 - b.iz0, m = 3;
    const q = rng();
    let lots;
    if (q < 0.3) lots = [[b.ix0 + m, b.iz0 + m, b.ix1 - m, b.iz1 - m]];
    else if (q < 0.75) {
      if (W > D) { const xm = b.ix0 + W * (0.4 + rng() * 0.2); lots = [[b.ix0 + m, b.iz0 + m, xm - 2, b.iz1 - m], [xm + 2, b.iz0 + m, b.ix1 - m, b.iz1 - m]]; }
      else { const zm = b.iz0 + D * (0.4 + rng() * 0.2); lots = [[b.ix0 + m, b.iz0 + m, b.ix1 - m, zm - 2], [b.ix0 + m, zm + 2, b.ix1 - m, b.iz1 - m]]; }
    } else {
      const xm = (b.ix0 + b.ix1) / 2, zm = (b.iz0 + b.iz1) / 2;
      lots = [[b.ix0 + m, b.iz0 + m, xm - 2, zm - 2], [xm + 2, b.iz0 + m, b.ix1 - m, zm - 2], [b.ix0 + m, zm + 2, xm - 2, b.iz1 - m], [xm + 2, zm + 2, b.ix1 - m, b.iz1 - m]];
    }
    const roofSigns = ['r_banco', 'r_tortuga', 'r_ola', 'r_coral', 'r_faro'];
    for (const L of lots) {
      const area = (L[2] - L[0]) * (L[3] - L[1]);
      let h = base * (0.55 + rng() * 0.75) * (area < 700 ? 0.7 : 1);
      h = Math.max(24, Math.round(h / 3.6) * 3.6 + 4.5);
      const opts = {};
      if (h > 120 && rng() < 0.45) opts.roofSign = roofSigns[(rng() * roofSigns.length) | 0];
      this._tower(L[0], L[1], L[2], L[3], h, rng, opts);
    }
    // planters & trees in the plaza margins
    for (let k = 0; k < 4; k++) {
      const x = lerp(b.ix0 + 1.5, b.ix1 - 1.5, rng()), z = rng() < 0.5 ? b.iz0 + 1.4 : b.iz1 - 1.4;
      this.brkTpl('bench', this.T.bench, x, 0, z, z < b.cz ? Math.PI : 0);
    }
  }

  _genDeco(b, rng) {
    this.gq(G_PAVER, b.ix0, b.iz0, b.ix1, b.iz1, 0, 4);
    const { lots, court } = this._perimeterLots(b, 17, 8, 15, rng);
    const nearBeach = b.lx1 === BOULEVARD_X;
    const hotels = ['r_marea', 'r_sirena', 'r_palmera'];
    for (const l of lots) {
      if (nearBeach && l.front === 'px' && rng() < 0.7) {
        const floors = 5 + ((rng() * 5) | 0);
        const res = this._decoBuilding(l, rng, { floors, neon: rng() < 0.5 ? 'n_hotel' : 'n_cocteles' });
        const r = res.rect, H = res.H;
        const sw = Math.min(r[3] - r[1] - 1, 14), sh = sw * 110 / 640;
        this.sign(hotels[(rng() * 3) | 0], r[2] - 1.2, H + 1.6 + sh / 2, (r[1] + r[3]) / 2, Math.PI / 2, sw, sh, '#ffffff', true);
        this.pbox(r[2] - 1.4, H, (r[1] + r[3]) / 2 - sw / 2, r[2] - 1.0, H + 1.7, (r[1] + r[3]) / 2 - sw / 2 + 0.4, '#555');
        this.pbox(r[2] - 1.4, H, (r[1] + r[3]) / 2 + sw / 2 - 0.4, r[2] - 1.0, H + 1.7, (r[1] + r[3]) / 2 + sw / 2, '#555');
      } else this._decoBuilding(l, rng);
    }
    if (court) this._court(court, rng, 'deco');
  }

  _court(c, rng, kind) {
    const w = c.x1 - c.x0, d = c.z1 - c.z0;
    if (w < 4 || d < 4) return;
    if (kind === 'parking' || (kind !== 'garden' && rng() < 0.45)) {
      this.gq(G_ASPH, c.x0, c.z0, c.x1, c.z1, 0.01, 8);
      for (let x = c.x0 + 2; x < c.x1 - 2; x += 2.7) this.pbox(x, 0.011, c.z0 + 0.5, x + 0.12, 0.02, c.z0 + 5, '#e8e6df', M_PROP);
    } else {
      this.gq(G_GRASS, c.x0, c.z0, c.x1, c.z1, 0.01, 8);
      const n = Math.floor(w * d / 120);
      for (let k = 0; k < n; k++) {
        const x = lerp(c.x0 + 2, c.x1 - 2, rng()), z = lerp(c.z0 + 2, c.z1 - 2, rng());
        if (kind === 'deco' && rng() < 0.6) this.addPalm(x, z, rng, 0.8); else this.addTree(x, z, rng, 0.8);
      }
      if (w > 10 && d > 10 && rng() < 0.4) { this.gq(G_POOL, (c.x0 + c.x1) / 2 - 4, (c.z0 + c.z1) / 2 - 2.5, (c.x0 + c.x1) / 2 + 4, (c.z0 + c.z1) / 2 + 2.5, 0.03, 8); }
    }
  }

  _genMixed(b, rng) {
    this.gq(G_PAVER, b.ix0, b.iz0, b.ix1, b.iz1, 0, 4);
    const { lots, court } = this._perimeterLots(b, 19, 10, 18, rng);
    for (const l of lots) {
      const mainFront = b.main[l.front];
      if (!mainFront && rng() < 0.08) { this._court(l, rng, 'parking'); continue; }
      this._aptBuilding(l, rng, { shop: mainFront || rng() < 0.3 });
    }
    if (court) this._court(court, rng);
  }

  _genSuburb(b, rng) {
    this.gq(G_GRASS, b.ix0, b.iz0, b.ix1, b.iz1, 0, 8);
    const { lots, court } = this._perimeterLots(b, 24, 13, 18, rng);
    for (const l of lots) this._house(l, rng);
    if (court) {
      this.gq(G_PARK, court.x0, court.z0, court.x1, court.z1, 0.01, 8);
      for (let k = 0; k < 3; k++) this.addTree(lerp(court.x0 + 2, court.x1 - 2, rng()), lerp(court.z0 + 2, court.z1 - 2, rng()), rng);
    }
  }

  _genVillas(b, rng) {
    this.gq(G_GRASS, b.ix0, b.iz0, b.ix1, b.iz1, 0, 8);
    const W = b.ix1 - b.ix0, D = b.iz1 - b.iz0;
    const lots = W > D
      ? [{ x0: b.ix0, x1: b.cx, z0: b.iz0, z1: b.iz1, front: rng() < 0.5 ? 'nz' : 'pz' }, { x0: b.cx, x1: b.ix1, z0: b.iz0, z1: b.iz1, front: rng() < 0.5 ? 'nz' : 'pz' }]
      : [{ x0: b.ix0, x1: b.ix1, z0: b.iz0, z1: b.cz, front: 'nz' }, { x0: b.ix0, x1: b.ix1, z0: b.cz, z1: b.iz1, front: 'pz' }];
    for (const l of lots) this._villa(l, rng);
  }
  _villa(l, rng) {
    const stone = '#d8c7a6', wallT = 0.6, wallH = 2.6, gate = 7;
    const f = this._lotFrame(l);
    // perimeter wall with a gate on the front side
    const segs = [];
    const { x0, x1, z0, z1 } = l;
    const cxl = (x0 + x1) / 2, czl = (z0 + z1) / 2;
    const addSeg = (a, b2, c, d) => { segs.push([a, b2, c, d]); };
    if (l.front === 'nz') { addSeg(x0, z0, cxl - gate / 2, z0 + wallT); addSeg(cxl + gate / 2, z0, x1, z0 + wallT); } else addSeg(x0, z0, x1, z0 + wallT);
    if (l.front === 'pz') { addSeg(x0, z1 - wallT, cxl - gate / 2, z1); addSeg(cxl + gate / 2, z1 - wallT, x1, z1); } else addSeg(x0, z1 - wallT, x1, z1);
    if (l.front === 'nx') { addSeg(x0, z0, x0 + wallT, czl - gate / 2); addSeg(x0, czl + gate / 2, x0 + wallT, z1); } else addSeg(x0, z0, x0 + wallT, z1);
    if (l.front === 'px') { addSeg(x1 - wallT, z0, x1, czl - gate / 2); addSeg(x1 - wallT, czl + gate / 2, x1, z1); } else addSeg(x1 - wallT, z0, x1, z1);
    for (const s of segs) {
      this.pbox(s[0], 0, s[1], s[2], wallH, s[3], stone); this.pbox(s[0] - 0.1, wallH, s[1] - 0.1, s[2] + 0.1, wallH + 0.2, s[3] + 0.1, '#efe6d2');
      this.collider(s[0], s[1], s[2], s[3], wallH);
    }
    // hedge tops
    // terrace platform at the back half
    const back = this._placeInLot(l, f.w - 3, f.d * 0.55, f.d * 0.45 - 1.5);
    this.pbox(back[0], 0, back[1], back[2], 1.4, back[3], stone);
    this.pbox(back[0] - 0.1, 1.4, back[1] - 0.1, back[2] + 0.1, 1.55, back[3] + 0.1, '#efe6d2');
    this.gq(G_GRASS, back[0], back[1], back[2], back[3], 1.56, 8);
    this.collider(back[0], back[1], back[2], back[3], 1.4);
    // villa on the terrace: stacked white volumes
    const vw = Math.min(f.w - 10, 22), vd = Math.min(f.d * 0.55 - 5, 12);
    const vr = this._placeInLot(l, vw, vd, f.d - vd - 3);
    this.prism(vr[0], vr[1], vr[2], vr[3], 1.4, 1.4 + 3.5, FS.villa, '#ffffff', { roof: T_ROOF_CONC, uo: ((rng() * 4) | 0) * 0.25 });
    const shift = (rng() - 0.5) * 6;
    const rx = Math.cos(f.rot), rz = -Math.sin(f.rot);
    const ur = [vr[0] + 2 + rx * shift, vr[1] + 1 + rz * shift, vr[2] - 2 + rx * shift, vr[3] - 1 + rz * shift];
    const [fnx, fnz] = [Math.sin(f.rot), Math.cos(f.rot)];
    ur[0] += Math.min(0, fnx * 2.5); ur[2] += Math.max(0, fnx * 2.5); ur[1] += Math.min(0, fnz * 2.5); ur[3] += Math.max(0, fnz * 2.5);
    this.prism(ur[0], ur[1], ur[2], ur[3], 4.9, 8.4, FS.villa, '#fbf8f2', { roof: T_ROOF_CONC, vo: 0.25 });
    this._parapet(ur[0], ur[1], ur[2], ur[3], 8.4, '#ffffff', 0.5, 0.2);
    this.pbox(vr[0], 4.85, vr[1], vr[2], 5.0, vr[3], '#ffffff');
    this.collider(Math.min(vr[0], ur[0]), Math.min(vr[1], ur[1]), Math.max(vr[2], ur[2]), Math.max(vr[3], ur[3]), 8.5);
    // pool & palms in the front garden
    const [px, pz] = this._frontPoint(this._placeInLot(l, 10, 4, 0), l.front, -(f.d * 0.25));
    const pw = f.along === 'x' ? 10 : 4.5, pd = f.along === 'x' ? 4.5 : 10;
    this.gq(G_PLAZA, px - pw / 2 - 1.2, pz - pd / 2 - 1.2, px + pw / 2 + 1.2, pz + pd / 2 + 1.2, 0.02, 8);
    this.gq(G_POOL, px - pw / 2, pz - pd / 2, px + pw / 2, pz + pd / 2, 0.05, 10);
    for (let k = 0; k < 4; k++) {
      const t = rng();
      const x = lerp(x0 + 3, x1 - 3, t), z = lerp(z0 + 3, z1 - 3, rng());
      if (Math.abs(x - px) < pw / 2 + 2 && Math.abs(z - pz) < pd / 2 + 2) continue;
      if (x > back[0] - 1 && x < back[2] + 1 && z > back[1] - 1 && z < back[3] + 1) continue;
      this.addPalm(x, z, rng, 1.1);
    }
    // hedges inside walls
    for (const s of segs) {
      const hx0 = s[0], hx1 = s[2], hz0 = s[1], hz1 = s[3];
      const B = this.B(M_FOL, (hx0 + hx1) / 2, (hz0 + hz1) / 2); B.color('#3f7a33'); B.s = 0;
      const isX = hx1 - hx0 > hz1 - hz0;
      if (isX) B.box(hx0, wallH + 0.2, hz0 + 0.05, hx1, wallH + 0.9, hz1 - 0.05); else B.box(hx0 + 0.05, wallH + 0.2, hz0, hx1 - 0.05, wallH + 0.9, hz1);
    }
  }

  _genIndustrial(b, rng) {
    this.gq(G_PORT, b.ix0, b.iz0, b.ix1, b.iz1, 0, 16);
    const W = b.ix1 - b.ix0, D = b.iz1 - b.iz0;
    const n = W > 50 ? 2 : 1;
    for (let k = 0; k < n; k++) {
      const x0 = b.ix0 + 3 + k * (W / n), x1 = x0 + W / n - 6;
      const d = D * (0.5 + rng() * 0.2), z0 = rng() < 0.5 ? b.iz0 + 3 : b.iz1 - 3 - d, z1 = z0 + d;
      const h = 8 + rng() * 6;
      const st = rng() < 0.6 ? FS.brick : FS.container;
      const tint = st === FS.brick ? '#ffffff' : ['#9fb3c8', '#c8c2b0', '#a9b8a0'][(rng() * 3) | 0];
      this.prism(x0, z0, x1, z1, 0, h, st, tint, { th: st === FS.brick ? h : 12, tw: st === FS.brick ? 16 : 8, roof: T_ROOF_CONC });
      this.gable(x0, z0, x1, z1, h, 1.6, (x1 - x0) > (z1 - z0) ? 'x' : 'z', '#8f979e', tint, st, 0.3);
      this.collider(x0, z0, x1, z1, h + 1.6);
    }
    const q = rng();
    if (q < 0.5) {
      const tx = rng() < 0.5 ? b.ix0 + 9 : b.ix1 - 9, tz = b.cz;
      this.tpl(this.T.tank, tx, 0, tz, 0, 0.9); this.collider(tx - 5.4, tz - 5.4, tx + 5.4, tz + 5.4, 9);
    } else if (q < 0.8) {
      const tx = b.cx + (rng() - 0.5) * 20, tz = b.cz + (rng() - 0.5) * 10;
      this.tpl(this.T.chimney, tx, 0, tz); this.collider(tx - 1.6, tz - 1.6, tx + 1.6, tz + 1.6, 26);
    }
    // chain-link fence along the block (visual)
    this.pbox(b.ix0, 0, b.iz0, b.ix1, 2.2, b.iz0 + 0.05, '#8d9399');
  }

  _containerStack(x, z, rot, levels, rng) {
    const L = 12.2, Wc = 2.44, Hc = 2.6;
    for (let k = 0; k < levels; k++) {
      const col = PAL.container[(rng() * PAL.container.length) | 0];
      const B = this.B(M_BUILD, x, z); B.color(col); B.t = FS.container.tile;
      const alongX = Math.abs(Math.sin(rot)) > 0.5;
      const hx = alongX ? L / 2 : Wc / 2, hz = alongX ? Wc / 2 : L / 2;
      this.prism(x - hx, z - hz, x + hx, z + hz, k * Hc, (k + 1) * Hc - 0.02, FS.container, col, { roof: FS.container.tile, roofTint: col, tw: 6, th: 2.6 });
    }
  }

  _genPort(b, rng) {
    this.gq(G_PORT, b.ix0, b.iz0, b.ix1, b.iz1, 0, 16);
    // warehouses on the west side
    for (let k = 0; k < 2; k++) {
      const z0 = b.iz0 + 8 + k * 70, z1 = z0 + 52;
      if (z1 > b.iz1 - 6) break;
      this.prism(b.ix0 + 4, z0, b.ix0 + 44, z1, 0, 12, FS.brick, '#ffffff', { th: 12, tw: 16, roof: T_ROOF_CONC });
      this.gable(b.ix0 + 4, z0, b.ix0 + 44, z1, 12, 2, 'z', '#7b848c', '#ffffff', FS.brick, 0.4);
      this.collider(b.ix0 + 4, z0, b.ix0 + 44, z1, 14);
    }
    this.sign('s_puerto', b.ix0 + 24, 15.5, b.iz1 - 2.5, 0, 16, 3.2, '#ffffff', true);
    this.pbox(b.ix0 + 15.5, 0, b.iz1 - 2.7, b.ix0 + 16, 14, b.iz1 - 2.3, '#555'); this.pbox(b.ix0 + 32, 0, b.iz1 - 2.7, b.ix0 + 32.5, 14, b.iz1 - 2.3, '#555');
    // container yard rows (leave a clear stunt lane along z = -470)
    const yardX0 = b.ix0 + 56, yardX1 = b.ix1 - 8;
    for (let z = b.iz0 + 8; z < b.iz1 - 10; z += 9) {
      if (Math.abs(z - -470) < 10) continue;
      for (let x = yardX0; x < yardX1 - 12; x += 14) {
        if (rng() < 0.15) continue;
        const lv = 1 + ((rng() * 4) | 0);
        for (let j = 0; j < 2; j++) this._containerStack(x + 6.1, z + j * 2.6, Math.PI / 2, Math.max(1, lv - ((rng() * 2) | 0)), rng);
        this.collider(x, z - 1.3, x + 12.2, z + 3.9, lv * 2.6);
      }
    }
    this.addRamp(yardX0 + 30, -470, Math.PI / 2, 14, 3);
    this.sign('s_stunt', yardX0 + 18, 2.4, -476, Math.PI / 2, 4, 1.15, '#ffffff', true);
    // light towers
    for (let x = yardX0; x < yardX1; x += 70) for (const z of [b.iz0 + 4, b.iz1 - 4]) this.addLamp(x, z, z < b.cz ? 0 : Math.PI, 'tower');
    this.places.port = { x: (b.ix0 + b.ix1) / 2, z: b.z1 - 2.2, name: 'Puerto de Carga', heading: 0 };
  }

  _genPark(b, rng) {
    const x0 = b.ix0, x1 = b.ix1, z0 = b.iz0, z1 = b.iz1, cx = b.cx, cz = b.cz;
    this.gq(G_PARK, x0, z0, x1, z1, 0, 8);
    const pw = 4;
    // pond
    this.pond = { x: cx - 18, z: cz + 14, rx: 26, rz: 18 };
    const P = this.pond;
    // paths (avoid the pond): cross + ring
    this.gq(G_PATH, x0, cz - 40 - pw / 2, x1, cz - 40 + pw / 2, 0.03, 4);
    this.gq(G_PATH, cx + 30 - pw / 2, z0, cx + 30 + pw / 2, z1, 0.03, 4);
    this.gq(G_PATH, x0 + 6, z0 + 6, x0 + 6 + pw, z1 - 6, 0.03, 4);
    this.gq(G_PATH, x1 - 6 - pw, z0 + 6, x1 - 6, z1 - 6, 0.03, 4);
    this.gq(G_PATH, x0 + 6, z1 - 6 - pw, x1 - 6, z1 - 6, 0.03, 4);
    this.gq(G_PATH, x0 + 6, z0 + 6, x1 - 6, z0 + 6 + pw, 0.03, 4);
    // rocks around the pond
    for (let k = 0; k < 26; k++) { const a = k / 26 * TAU; this.tpl(this.T.rocks[k % 3], P.x + Math.cos(a) * (P.rx + 0.6), -0.2, P.z + Math.sin(a) * (P.rz + 0.6), a, 0.6 + rng() * 0.4); }
    // gazebo, statue, court, fountain
    this.tpl(this.T.gazebo, cx + 48, 0, cz - 2); this.collider(cx + 43.5, cz - 6.5, cx + 52.5, cz + 2.5, 1);
    this.tpl(this.T.statue, cx + 30, 0, cz - 40); this.collider(cx + 28.9, cz - 41.1, cx + 31.1, cz - 38.9, 5);
    this.gq(G_COURT, cx - 55, cz - 70, cx - 39, cz - 54, 0.03, 16);
    this.pbox(cx - 47.1, 0, cz - 69.5, cx - 46.9, 3.4, cz - 69.3, '#ddd'); this.pbox(cx - 47.1, 0, cz - 54.7, cx - 46.9, 3.4, cz - 54.5, '#ddd');
    // trees
    for (let k = 0; k < 70; k++) {
      const x = lerp(x0 + 3, x1 - 3, rng()), z = lerp(z0 + 3, z1 - 3, rng());
      if (((x - P.x) / (P.rx + 5)) ** 2 + ((z - P.z) / (P.rz + 5)) ** 2 < 1) continue;
      if (Math.abs(z - (cz - 40)) < 4 || Math.abs(x - (cx + 30)) < 4) continue;
      if (Math.abs(x - (cx + 48)) < 9 && Math.abs(z - (cz - 2)) < 9) continue;
      if (x > cx - 58 && x < cx - 36 && z > cz - 73 && z < cz - 51) continue;
      if (rng() < 0.3) this.addPalm(x, z, rng); else this.addTree(x, z, rng, 1.2);
      this.collider(x - 0.4, z - 0.4, x + 0.4, z + 0.4, 4);
    }
    // benches & lamps along paths
    for (let x = x0 + 14; x < x1 - 10; x += 18) { this.brkTpl('bench', this.T.bench, x, 0, cz - 40 - 3, 0); this.addLamp(x + 8, cz - 40 + 2.8, 0, 'park'); }
    for (let z = z0 + 14; z < z1 - 10; z += 20) { this.brkTpl('bench', this.T.bench, cx + 30 + 3, 0, z, -Math.PI / 2); this.addLamp(cx + 30 - 2.8, z + 9, 0, 'park'); }
    this.places.park = { x: cx + 30, z: b.z0 + 2.2, name: 'Parque de la Laguna' };
  }

  _genEdge(b, rng) {
    this.gq(G_GRASS, b.ix0, b.iz0, b.ix1, b.iz1, 0, 8);
    const zn = b.zone;
    // boundary wall
    const wall = (x0, z0, x1, z1) => { this.prism(x0, z0, x1, z1, 0, 5, FS.concrete, '#e8e2d6', { roof: T_ROOF_CONC }); this.collider(x0, z0, x1, z1, 5); };
    const treesAlong = (ax, az, bx, bz, step) => {
      const L = Math.hypot(bx - ax, bz - az);
      for (let t = 4; t < L - 4; t += step + rng() * 3) {
        const x = ax + (bx - ax) * t / L, z = az + (bz - az) * t / L;
        if (rng() < 0.45) this.addPalm(x, z, rng, 1.1); else this.addTree(x, z, rng, 1.3);
      }
    };
    const billboards = ['bb_faro', 'bb_pollo', 'bb_banco', 'bb_mango', 'bb_flamenco', 'bb_radio', 'bb_tortuga', 'bb_cine'];
    let bi = (rng() * 8) | 0;
    const billboard = (x, z, rot, name) => {
      this.sign(name, x, 9, z, rot, 16, 8, '#ffffff', true);
      const rx = Math.cos(rot), rz = -Math.sin(rot);
      for (const s of [-5, 5]) { const px = x + rx * s, pz = z + rz * s; this.pbox(px - 0.25, 0, pz - 0.25, px + 0.25, 5, pz + 0.25, '#6a6f75'); this.collider(px - 0.3, pz - 0.3, px + 0.3, pz + 0.3, 5); }
      this.prbox(x, 4.9, z, 8.3, 0.25, 0.6, rot, '#4a4f55');
      for (const s of [-5, 0, 5]) { const [lx, lz] = this._loc(x, z, rot, s, 1.2); this.sbox(lx - 0.3, 13.2, lz - 0.15, lx + 0.3, 13.4, lz + 0.15, 'lamp', '#fff1d6'); }
    };
    if (zn === 'edgeW') {
      wall(-600, -600, -598.5, 600);
      treesAlong(-590, -590, -590, 590, 10);
      for (let z = -460; z < 500; z += 190) billboard(-580, z, Math.PI / 2, z > 300 ? 'bb_welcome' : billboards[bi++ % 8]);
    } else if (zn === 'edgeN') {
      wall(-598.5, 598.5, 400, 600);
      treesAlong(-560, 590, 370, 590, 10);
      for (let x = -470; x < 360; x += 200) billboard(x, 582, Math.PI, billboards[bi++ % 8]);
    } else if (zn === 'edgeS') {
      wall(-598.5, -600, 400, -598.5);
      treesAlong(-560, -590, 370, -590, 10);
      for (let x = -420; x < 360; x += 210) billboard(x, -582, 0, billboards[bi++ % 8]);
    }
  }

  // ------------------------------------------------------------------------- special places
  _genSpecial(b, rng) {
    const kind = b.special, f = b.front;
    const rot = FACING[f];
    const fnx = Math.sin(rot), fnz = Math.cos(rot), rx = Math.cos(rot), rz = -Math.sin(rot);
    const lotFront = { x0: b.ix0, x1: b.ix1, z0: b.iz0, z1: b.iz1, front: f };
    const fr = this._lotFrame(lotFront);
    const P = this.places;
    if (kind === 'safehouse' || kind === 'gunshop' || kind === 'cinema') {
      // perimeter lots, the front-centre one becomes the special building
      this.gq(G_PAVER, b.ix0, b.iz0, b.ix1, b.iz1, 0, 4);
      const { lots, court } = this._perimeterLots(b, kind === 'cinema' ? 22 : 18, 10, 16, rng);
      let best = null, bd = 1e9;
      for (const l of lots) { if (l.front !== f) continue; const d = Math.hypot((l.x0 + l.x1) / 2 - b.cx, (l.z0 + l.z1) / 2 - b.cz); if (d < bd) { bd = d; best = l; } }
      for (const l of lots) {
        if (l === best) continue;
        if (kind === 'gunshop') this._aptBuilding(l, rng, { shop: b.main[l.front] }); else this._decoBuilding(l, rng);
      }
      if (court) this._court(court, rng, kind === 'cinema' ? 'parking' : 'garden');
      const l = best;
      if (kind === 'safehouse') {
        const res = this._decoBuilding(l, rng, { floors: 4, tint: '#a7e8d0', neon: 'n_cafe' });
        const [sx, sz] = this._frontPoint(res.rect, f, 0.1);
        this.sign('s_miramar', sx, 10.5, sz, rot, 9, 9 * 120 / 640);
        const sp = this._sidewalkPoint(b, f, ((l.x0 + l.x1) / 2 - b.x0 - 6) / Math.max(1, b.x1 - b.x0 - 12));
        const [px, pz] = this._frontPoint(res.rect, f, 0);
        sp.x = f === 'nx' || f === 'px' ? sp.x : px; sp.z = f === 'nz' || f === 'pz' ? sp.z : pz;
        P.safehouse = { x: sp.x, z: sp.z, name: 'Apartamentos Miramar (piso franco)', heading: sp.heading };
      } else if (kind === 'gunshop') {
        const lf = this._lotFrame(l);
        const w = Math.min(lf.w - 1, 16), d = Math.min(lf.d - 2, 12);
        const r = this._placeInLot(l, w, d, 0);
        this.prism(r[0], r[1], r[2], r[3], 0, 4.5, FS.shop, '#c9b8b0', { roof: false, shopCell: SHOP_CELL_FORCE.guns });
        this.prism(r[0], r[1], r[2], r[3], 4.5, 7.2, FS.brick, '#ffffff', { th: 12, roof: T_ROOF_CONC, vo: 0.6 });
        this.collider(r[0], r[1], r[2], r[3], 7.5);
        const [sx, sz] = this._frontPoint(r, f, 0.1);
        this.sign('s_armeria', sx, 5.9, sz, rot, Math.min(w - 1, 10), Math.min(w - 1, 10) * 140 / 640);
        // window bars
        for (let k = -3; k <= 3; k++) { const bx = sx + rx * k * 1.6 + fnx * 0.05, bz = sz + rz * k * 1.6 + fnz * 0.05; this.pbox(bx - 0.04, 0.6, bz - 0.04, bx + 0.04, 3.8, bz + 0.04, '#222'); }
        const [px, pz] = this._frontPoint(r, f, 0);
        const sp = this._sidewalkPoint(b, f, 0.5); if (f === 'nz' || f === 'pz') sp.x = px; else sp.z = pz;
        P.gunShop = { x: sp.x, z: sp.z, name: 'Armería Plomo', heading: sp.heading };
      } else {
        const lf = this._lotFrame(l);
        const w = Math.floor((lf.w - 1) / 3.5) * 3.5, d = Math.min(lf.d - 1, 20);
        const r = this._placeInLot(l, w, d, 0);
        this.prism(r[0], r[1], r[2], r[3], 0, 5, FS.shop, '#ffffff', { roof: false, th: 5, shopCell: SHOP_CELL_FORCE.cinema });
        this.prism(r[0], r[1], r[2], r[3], 5, 16, FS.decoB, '#ffd1dc', { roof: T_ROOF_GRAVEL });
        this.collider(r[0], r[1], r[2], r[3], 17);
        this._parapet(r[0], r[1], r[2], r[3], 16, '#e84a5f', 0.8, 0.4);
        const [mx, mz] = this._frontPoint(r, f, 1.6);
        this.prbox(mx, 5.2, mz, Math.min(w, 16) / 2, 0.4, 1.7, rot, '#7a0f1c');
        this.sign('s_cinema', mx + fnx * 1.72, 6.2, mz + fnz * 1.72, rot, Math.min(w - 1, 15), Math.min(w - 1, 15) * 150 / 760);
        const [bx, bz] = this._frontPoint(r, f, 0.9);
        this.sign('b_cine', bx, 11, bz, rot + Math.PI / 2, 2.2, 8.2, '#ffffff', true);
        this.sign('bb_cine', bx + rx * 5, 13, bz + rz * 5, rot, 7, 3.5);
        for (let k = -6; k <= 6; k += 2) this.sbox(mx + rx * k - 0.1 + fnx * 1.7, 5.0, mz + rz * k - 0.1 + fnz * 1.7, mx + rx * k + 0.1 + fnx * 1.7, 5.15, mz + rz * k + 0.1 + fnz * 1.7, 'lamp', '#ffd166');
        P.cinema = { ...this._sidewalkPoint(b, f, 0.5), name: 'Cine Coral' };
      }
      return;
    }
    if (kind === 'hospital') {
      this.gq(G_ASPH, b.ix0, b.iz0, b.ix1, b.iz1, 0.0, 8);
      const r = this._placeInLot(lotFront, Math.floor((fr.w - 8) / 3) * 3, 24, 12);
      this.prism(r[0], r[1], r[2], r[3], 0, 4.5, FS.shop, '#e8f1f4', { roof: false, shopCell: SHOP_CELL_FORCE.lobby });
      this.prism(r[0], r[1], r[2], r[3], 4.5, 26.1, FS.office, '#f4f8fa', { roof: T_ROOF_CONC });
      this._parapet(r[0], r[1], r[2], r[3], 26.1, '#ffffff', 1, 0.4);
      this.collider(r[0], r[1], r[2], r[3], 27);
      // wing toward the back
      const wr = this._placeInLot(lotFront, 18, fr.d - 36 - 2, 36 + 1);
      if (wr[2] > wr[0] && wr[3] > wr[1]) { this.prism(wr[0], wr[1], wr[2], wr[3], 0, 15.3, FS.office, '#eef4f6', { roof: T_ROOF_CONC }); this.collider(wr[0], wr[1], wr[2], wr[3], 16); }
      const [sx, sz] = this._frontPoint(r, f, 0.12);
      this.sign('s_hospital', sx, 8.2, sz, rot, 16, 16 * 140 / 760);
      for (const fc of ['nz', 'pz', 'nx', 'px']) { const [cx, cz] = this._frontPoint(r, fc, 0.12); this.sign('s_cross', cx, 22, cz, FACING[fc], 4, 4); }
      const tcx = (r[0] + r[2]) / 2, tcz = (r[1] + r[3]) / 2;
      this.flatSign('helipad', tcx, 26.2, tcz, 14, 14);
      // entrance canopy
      const [ex, ez] = this._frontPoint(r, f, 3);
      this.prbox(ex, 3.6, ez, 6, 0.35, 3, rot, '#ffffff');
      this.sbox(ex - 0.1 + fnx * 2.9, 3.5, ez - 0.1 + fnz * 2.9, ex + 0.1 + fnx * 2.9, 3.6, ez + 0.1 + fnz * 2.9, 'lamp', '#ffffff');
      for (const s of [-5.6, 5.6]) { const px = ex + rx * s + fnx * 2.6, pz = ez + rz * s + fnz * 2.6; this.pbox(px - 0.15, 0, pz - 0.15, px + 0.15, 3.6, pz + 0.15, '#ddd'); this.collider(px - 0.2, pz - 0.2, px + 0.2, pz + 0.2, 3.6); }
      const sp = this._sidewalkPoint(b, f, 0.5);
      P.hospital = { x: sp.x, z: sp.z, name: 'Hospital San Rafael', heading: sp.heading };
      for (let k = 0; k < 6; k++) this.addPalm(...this._frontPoint(r, f, 7 + (k % 2) * 3).map((v, i) => v + (i === 0 ? rx : rz) * (k - 2.5) * 6), rng);
      return;
    }
    if (kind === 'police') {
      this.gq(G_ASPH, b.ix0, b.iz0, b.ix1, b.iz1, 0, 8);
      const r = this._placeInLot(lotFront, 42, 22, 4);
      this.prism(r[0], r[1], r[2], r[3], 0, 4.5, FS.shop, '#cfe0f5', { roof: false, shopCell: SHOP_CELL_FORCE.lobby });
      this.prism(r[0], r[1], r[2], r[3], 4.5, 15.3, FS.office, '#dfe8f2', { roof: T_ROOF_CONC });
      this.pbox(r[0] - 0.15, 4.3, r[1] - 0.15, r[2] + 0.15, 4.8, r[3] + 0.15, '#0d3b8c');
      this._parapet(r[0], r[1], r[2], r[3], 15.3, '#0d3b8c', 0.9, 0.35);
      this.collider(r[0], r[1], r[2], r[3], 16);
      const [sx, sz] = this._frontPoint(r, f, 0.12);
      this.sign('s_policia', sx, 7.2, sz, rot, 13, 13 * 140 / 640);
      this.sbox(sx - 0.3 + rx * 8, 3.2, sz - 0.3 + rz * 8, sx + 0.3 + rx * 8, 3.8, sz + 0.3 + rz * 8, 'white', '#3d7bff');
      this.sbox(sx - 0.3 - rx * 8, 3.2, sz - 0.3 - rz * 8, sx + 0.3 - rx * 8, 3.8, sz + 0.3 - rz * 8, 'white', '#3d7bff');
      // flag pole
      const [fx, fz] = this._frontPoint(r, f, 3);
      this.pbox(fx + rx * 14 - 0.08, 0, fz + rz * 14 - 0.08, fx + rx * 14 + 0.08, 10, fz + rz * 14 + 0.08, '#ccc');
      this.prbox(fx + rx * 14 + rx * 1.2, 8.4, fz + rz * 14 + rz * 1.2, 1.1, 1.4, 0.03, rot, '#ff9a3c');
      // parking stripes
      const back = this._placeInLot(lotFront, fr.w - 6, fr.d - 34, 30);
      for (let k = 0; k < 10; k++) { const t = lerp(back[0] + 2, back[2] - 2, k / 9); this.pbox(t - 0.06, 0.01, back[1] + 1, t + 0.06, 0.02, back[1] + 6, '#ffffff'); }
      this.addLamp(...this._frontPoint(back, f, -8).map((v, i) => v + (i === 0 ? rx : rz) * 10), rot);
      const sp = this._sidewalkPoint(b, f, 0.5);
      P.policeStation = { x: sp.x, z: sp.z, name: 'Comisaría Central', heading: sp.heading };
      return;
    }
    if (kind === 'garage' || kind === 'spray') {
      this.gq(G_PORT, b.ix0, b.iz0, b.ix1, b.iz1, 0, 16);
      const r = this._placeInLot(lotFront, 30, 18, 14);
      const H = 7;
      if (kind === 'garage') {
        this.prism(r[0], r[1], r[2], r[3], 0, H, FS.brick, '#ffffff', { th: 12, tw: 16, roof: T_ROOF_CONC });
        this.collider(r[0], r[1], r[2], r[3], H);
        const [sx, sz] = this._frontPoint(r, f, 0.12);
        this.sign('s_taller', sx, H + 1.6, sz, rot, 12, 12 * 140 / 640, '#ffffff', true);
        // tyre stacks & barrels
        for (let k = 0; k < 6; k++) { const [tx, tz] = this._frontPoint(r, f, 2 + rng() * 6); const s = (rng() - 0.5) * 26; const x = tx + rx * s, z = tz + rz * s; for (let j = 0; j < 1 + ((rng() * 4) | 0); j++) { const B = this.B(M_PROP, x, z); B.color('#1d1d1d'); B.box(x - 0.4, j * 0.3, z - 0.4, x + 0.4, j * 0.3 + 0.28, z + 0.4); } }
        const sp = this._sidewalkPoint(b, f, 0.5);
        P.garage = { x: sp.x, z: sp.z, name: 'Taller de Tito Brava', heading: sp.heading };
      } else {
        // drive-in bay: back + side walls + roof, open front
        const t = 0.5;
        const walls = [];
        if (f === 'pz') walls.push([r[0], r[1], r[2], r[1] + t], [r[0], r[1], r[0] + t, r[3]], [r[2] - t, r[1], r[2], r[3]]);
        else if (f === 'nz') walls.push([r[0], r[3] - t, r[2], r[3]], [r[0], r[1], r[0] + t, r[3]], [r[2] - t, r[1], r[2], r[3]]);
        else if (f === 'px') walls.push([r[0], r[1], r[0] + t, r[3]], [r[0], r[1], r[2], r[1] + t], [r[0], r[3] - t, r[2], r[3]]);
        else walls.push([r[2] - t, r[1], r[2], r[3]], [r[0], r[1], r[2], r[1] + t], [r[0], r[3] - t, r[2], r[3]]);
        for (const w of walls) { this.prism(w[0], w[1], w[2], w[3], 0, H, FS.concrete, '#f0f0f0', { roof: T_ROOF_CONC }); this.collider(w[0], w[1], w[2], w[3], H); }
        this.pbox(r[0], H, r[1], r[2], H + 0.5, r[3], '#e9e9e9');
        // stripes inside & neon
        const [sx, sz] = this._frontPoint(r, f, 0.15);
        this.sign('s_pintura', sx, H + 2, sz, rot, 14, 14 * 140 / 640, '#ffffff', true);
        this.pbox(sx - 0.1, H + 0.5, sz - 0.1, sx + 0.1, H + 0.6, sz + 0.1, '#333');
        const cx = (r[0] + r[2]) / 2, cz = (r[1] + r[3]) / 2;
        for (const s of [-4, 0, 4]) { const [lx, lz] = [cx + rx * s, cz + rz * s]; this.sbox(lx - 0.6, H - 0.15, lz - 0.6, lx + 0.6, H - 0.05, lz + 0.6, 'white', '#ffffff'); }
        this.gq(G_ZEBRA, cx - 4, cz - 4, cx + 4, cz + 4, 0.03, 4);
        P.sprayShop = { x: cx, z: cz, name: 'Pintura Exprés', heading: rot + Math.PI };
      }
      return;
    }
    if (kind === 'gas') {
      this.gq(G_ASPH, b.ix0, b.iz0, b.ix1, b.iz1, 0.0, 8);
      const cr = this._placeInLot(lotFront, 26, 16, 6);
      const cx = (cr[0] + cr[2]) / 2, cz = (cr[1] + cr[3]) / 2;
      this.pbox(cr[0], 5.2, cr[1], cr[2], 6.2, cr[3], '#f4f4f4');
      this.pbox(cr[0] - 0.05, 5.6, cr[1] - 0.05, cr[2] + 0.05, 6.0, cr[3] + 0.05, '#e63946');
      this.sbox(cr[0] + 1, 5.1, cr[1] + 1, cr[2] - 1, 5.2, cr[3] - 1, 'white', '#fff8e8');
      for (const [px, pz] of [[cr[0] + 3, cr[1] + 3], [cr[2] - 3, cr[1] + 3], [cr[0] + 3, cr[3] - 3], [cr[2] - 3, cr[3] - 3]]) { this.pbox(px - 0.3, 0, pz - 0.3, px + 0.3, 5.2, pz + 0.3, '#dddddd'); this.collider(px - 0.3, pz - 0.3, px + 0.3, pz + 0.3, 5.2); }
      for (const s of [-6, 0, 6]) { const px = cx + rx * s, pz = cz + rz * s; this.tpl(this.T.pump, px, 0, pz, rot); this.collider(px - 0.5, pz - 0.5, px + 0.5, pz + 0.5, 1.8); }
      const [sx, sz] = this._frontPoint(cr, f, 0.08);
      this.sign('s_gas', sx, 5.7, sz, rot, 6, 1.5);
      const shop = this._placeInLot(lotFront, 18, 10, fr.d - 12);
      this.prism(shop[0], shop[1], shop[2], shop[3], 0, 4.5, FS.shop, '#ffffff', { roof: T_ROOF_CONC, shopCell: SHOP_CELL_FORCE.minimarket });
      this.collider(shop[0], shop[1], shop[2], shop[3], 4.5);
      // tall price sign
      const [tx, tz] = this._frontPoint(cr, f, 5);
      const px = tx + rx * 16, pz = tz + rz * 16;
      this.pbox(px - 0.25, 0, pz - 0.25, px + 0.25, 9, pz + 0.25, '#888'); this.collider(px - 0.3, pz - 0.3, px + 0.3, pz + 0.3, 9);
      this.sign('s_gas', px, 9.5, pz, rot, 5, 1.25, '#ffffff', true);
      return;
    }
    if (kind === 'rampLot') {
      this.gq(G_ASPH, b.ix0, b.iz0, b.ix1, b.iz1, 0.0, 8);
      const cx = b.cx, cz = b.cz;
      const h = f === 'nz' || f === 'pz' ? 0 : Math.PI / 2;
      this.addRamp(cx, cz - 10, h, 12, 2.4);
      this.addRamp(cx, cz + 12, h + Math.PI, 10, 1.6);
      const [sx, sz] = this._frontPoint([b.ix0, b.iz0, b.ix1, b.iz1], f, -2);
      this.sign('s_stunt', sx, 2.4, sz, rot, 4.5, 1.3, '#ffffff', true);
      for (let k = 0; k < 14; k++) { const a = k / 14 * TAU; const x = cx + Math.cos(a) * 22, z = cz + Math.sin(a) * 22; this.pbox(x - 0.3, 0, z - 0.3, x + 0.3, 0.9, z + 0.3, k % 2 ? '#f1c40f' : '#e63946'); }
      for (const c of [[b.ix0 + 2, b.iz0 + 2], [b.ix1 - 2, b.iz1 - 2]]) this.addLamp(c[0], c[1], 0, 'tower');
      return;
    }
    if (kind === 'motel') {
      this.gq(G_ASPH, b.ix0, b.iz0, b.ix1, b.iz1, 0, 8);
      // L-shaped two storey motel
      const r1 = [b.ix0 + 4, b.iz1 - 18, b.ix1 - 6, b.iz1 - 4];
      const r2 = [b.ix1 - 18, b.iz0 + 6, b.ix1 - 4, b.iz1 - 18];
      for (const r of [r1, r2]) { this.prism(r[0], r[1], r[2], r[3], 0, 6.4, FS.apt, '#ffb8d2', { roof: T_ROOF_GRAVEL }); this._parapet(r[0], r[1], r[2], r[3], 6.4, '#ff6fae', 0.5, 0.3); this.collider(r[0], r[1], r[2], r[3], 7); }
      this.pbox(r1[0], 3.1, r1[1] - 1.6, r1[2], 3.3, r1[1], '#ffffff');
      this.gq(G_PLAZA, b.ix0 + 6, b.iz0 + 8, b.ix0 + 26, b.iz0 + 24, 0.02, 8);
      this.gq(G_POOL, b.ix0 + 9, b.iz0 + 11, b.ix0 + 23, b.iz0 + 21, 0.05, 14);
      const px = b.ix0 + 4, pz = b.cz + 4;
      this.pbox(px - 0.35, 0, pz - 0.35, px + 0.35, 11, pz + 0.35, '#777'); this.collider(px - 0.4, pz - 0.4, px + 0.4, pz + 0.4, 11);
      this.sign('bb_flamenco', px, 13, pz, -Math.PI / 2, 9, 4.5, '#ffffff', true);
      this.sign('n_open', px - 0.1, 9.8, pz, -Math.PI / 2, 3, 0.9, '#ffffff', true);
      this.sign('r_flamenco', (r1[0] + r1[2]) / 2, 8.2, r1[1] - 0.05, Math.PI, 14, 14 * 110 / 640);
      for (let k = 0; k < 4; k++) this.addPalm(b.ix0 + 6 + k * 6, b.iz0 + 4, rng);
      return;
    }
    if (kind === 'plaza') {
      this.gq(G_PLAZA, b.ix0, b.iz0, b.ix1, b.iz1, 0, 8);
      const cx = b.cx, cz = b.cz;
      this.tpl(this.T.fountain, cx, 0, cz, 0, 1.4); this.collider(cx - 6, cz - 6, cx + 6, cz + 6, 1);
      for (let k = 0; k < 12; k++) { const a = k / 12 * TAU; this.addPalm(cx + Math.cos(a) * 20, cz + Math.sin(a) * 20, rng); this.collider(cx + Math.cos(a) * 20 - 0.4, cz + Math.sin(a) * 20 - 0.4, cx + Math.cos(a) * 20 + 0.4, cz + Math.sin(a) * 20 + 0.4, 4); }
      for (let k = 0; k < 8; k++) { const a = (k + 0.5) / 8 * TAU; this.brkTpl('bench', this.T.bench, cx + Math.cos(a) * 12, 0, cz + Math.sin(a) * 12, Math.atan2(Math.cos(a), Math.sin(a))); }
      this.tpl(this.T.statue, b.ix0 + 6, 0, b.iz1 - 6); this.collider(b.ix0 + 4.9, b.iz1 - 7.1, b.ix0 + 7.1, b.iz1 - 4.9, 5);
      for (const c of [[b.ix0 + 3, b.iz0 + 3], [b.ix1 - 3, b.iz0 + 3], [b.ix0 + 3, b.iz1 - 3], [b.ix1 - 3, b.iz1 - 3]]) this.addLamp(c[0], c[1], 0, 'park');
      // kiosk
      this.prism(b.ix1 - 10, b.iz0 + 6, b.ix1 - 5, b.iz0 + 10, 0, 3, FS.shop, '#ffffff', { roof: T_ROOF_CONC, th: 3, shopCell: SHOP_CELL_FORCE.kiosk });
      this.collider(b.ix1 - 10, b.iz0 + 6, b.ix1 - 5, b.iz0 + 10, 3);
      this.awning(b.ix1 - 7.5, 3, b.iz0 + 5.98, Math.PI, 5, 1.2, 1);
      this.places.downtown = { x: cx, z: b.z1 - 2.2, name: 'Plaza de la Libertad · Centro', heading: 0 };
      return;
    }
    this._genMixed(b, rng);
  }

  // ------------------------------------------------------------------------- coast
  _genCoast(rng) {
    const Z0 = QUAY_Z + 20, Z1 = 598;
    // promenade
    this.gq(G_PROM, PROM_X0 + 0.32, Z0, PROM_X1, Z1, CURB_H, 4);
    this.gq(G_CURB, PROM_X0, Z0, PROM_X0 + 0.32, 570, CURB_H, 4);
    this.gface(G_CURB, PROM_X0, Z0, PROM_X0, 570, 0, CURB_H, 'nx');
    this.gface(G_CURB, PROM_X1, Z0, PROM_X1, Z1, -0.2, CURB_H, 'px');
    // south lookout plaza (end of the promenade, z = 570)
    this.gq(G_PROM, 376, 570, PROM_X0 + 0.32, Z1, CURB_H, 4);
    this.gface(G_CURB, 376, 570, PROM_X0, 570, 0, CURB_H, 'nz');
    this._fill(376, 570, PROM_X1, 600, 2);
    for (let z = Z0 + 8; z < 566; z += 32) this.addLamp(PROM_X0 + 0.8, z, -Math.PI / 2);
    for (let z = Z0 + 16; z < Z1 - 4; z += 14) { if (Math.abs(z - 96) < 8) continue; this.addPalm(PROM_X1 - 1.6, z, rng, 1.1); this.collider(PROM_X1 - 2, z - 0.4, PROM_X1 - 1.2, z + 0.4, 4); }
    for (let z = Z0 + 23; z < Z1 - 4; z += 28) this.brkTpl('bench', this.T.bench, PROM_X1 - 3.2, CURB_H, z, -Math.PI / 2);
    // beach props
    const umbrellas = this.T.umbrellas;
    for (let z = Z0 + 10; z < 590; z += 6 + rng() * 9) {
      if (Math.abs(z - 96) < 14) continue;
      const x = 412 + rng() * 48;
      if (rng() < 0.55) {
        this.tpl(umbrellas[(rng() * umbrellas.length) | 0], x, 0, z, rng() * TAU, 1);
        const tc = PAL.umbrella[(rng() * PAL.umbrella.length) | 0][0];
        const a = rng() * TAU;
        this.prbox(x + Math.cos(a) * 1.2, 0.01, z + Math.sin(a) * 1.2, 0.8, 0.02, 1.0, a, tc);
        if (rng() < 0.5) this.prbox(x - Math.cos(a) * 1.3, 0.25, z - Math.sin(a) * 1.3, 0.35, 0.1, 0.95, a, '#f4f4f4');
      }
    }
    // lifeguard towers
    for (const z of [-300, -140, 30, 190, 350, 510]) {
      const x = 452;
      for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) this.pbox(x + dx * 1.1 - 0.08, 0, z + dz * 1.1 - 0.08, x + dx * 1.1 + 0.08, 2.4, z + dz * 1.1 + 0.08, '#f4f1ea');
      const col = PAL.deco[(rng() * PAL.deco.length) | 0];
      this.pbox(x - 1.5, 2.4, z - 1.5, x + 1.5, 2.6, z + 1.5, '#e8e2d4');
      this.pbox(x - 1.3, 2.6, z - 1.3, x + 1.3, 4.6, z + 1.3, col);
      this.pbox(x - 1.6, 4.6, z - 1.6, x + 1.6, 4.85, z + 1.6, '#e63946');
      this.prbox(x - 2.6, 0, z, 0.6, 0.1, 1.5, Math.PI / 2, '#e8e2d4');
      this.sign('s_socorrista', x + 1.32, 3.9, z, Math.PI / 2, 2.4, 0.75);
      this.collider(x - 1.3, z - 1.3, x + 1.3, z + 1.3, 4.8);
      this.pbox(x + 1.6, 0, z + 1.6, x + 1.7, 6, z + 1.7, '#ccc'); this.prbox(x + 1.65, 5.2, z + 2.2, 0.03, 0.6, 0.5, 0, '#e63946');
    }
    // beach bars
    for (const [z, nm] of [[-220, 's_chiringuito'], [60, 's_chiringuito'], [300, 's_chiringuito'], [520, 's_chiringuito']]) {
      const x = 414;
      this.prism(x - 4, z - 5, x + 4, z + 5, 0, 3, FS.villa, '#e8d2a8', { roof: false, th: 3 });
      const B = this.B(M_FOL, x, z); B.color('#b08a55'); B.s = 0.05;
      appendTemplate(B, new Template().add(new THREE.ConeGeometry(7.2, 2.2, 6), M4(0, 0, 0), '#b08a55', 0.05), x, 4.0, z, 0.3, 1);
      this.sign(nm, x + 4.05, 2.4, z, Math.PI / 2, 5, 1.3);
      this.pbox(x + 4, 0, z - 4, x + 5.2, 1.1, z + 4, '#8a5a30');
      this.collider(x - 4, z - 5, x + 5.2, z + 5, 3);
      for (let k = 0; k < 3; k++) { const tx = x + 9, tz = z - 4 + k * 4; this.pbox(tx - 0.6, 0.7, tz - 0.6, tx + 0.6, 0.78, tz + 0.6, '#f4f4f4'); this.pbox(tx - 0.05, 0, tz - 0.05, tx + 0.05, 0.7, tz + 0.05, '#ddd'); this.tpl(umbrellas[k % umbrellas.length], tx, 0, tz, 0, 0.8); }
      this.lamps.push({ x: x + 4.5, y: 2.8, z, small: true });
    }
    // volleyball nets
    for (const z of [-60, 240, 440]) {
      const x = 432;
      this.pbox(x - 0.06, 0, z - 4.5, x + 0.06, 2.5, z - 4.4, '#ddd'); this.pbox(x - 0.06, 0, z + 4.4, x + 0.06, 2.5, z + 4.5, '#ddd');
      this.pbox(x - 0.02, 1.5, z - 4.4, x + 0.02, 2.4, z + 4.4, '#f4f4f4');
    }
    // stunt ramps on the sand
    this.addRamp(426, -110, 0, 12, 2.4);
    this.addRamp(428, 470, Math.PI, 12, 2.8);
    // pier
    const pr = this.pier;
    this.pbox(pr.x0, -0.25, pr.z0, pr.x1, 0.05, pr.z1, '#a77b52');
    { const B = this.B(M_PROP, (pr.x0 + pr.x1) / 2, pr.z0); B.color('#8a6340'); for (let x = pr.x0; x < pr.x1; x += 0.9) B.box(x, 0.05, pr.z0, x + 0.06, 0.055, pr.z1); }
    for (let x = pr.x0 + 4; x <= pr.x1; x += 6) for (const z of [pr.z0 + 0.4, pr.z1 - 0.4]) this.pbox(x - 0.2, -4, z - 0.2, x + 0.2, 0, z + 0.2, '#6b4e35');
    this.pbox(pr.x0 + 10, 0.05, pr.z0, pr.x1, 1.1, pr.z0 + 0.12, '#f4f1ea'); this.pbox(pr.x0 + 10, 0.05, pr.z1 - 0.12, pr.x1, 1.1, pr.z1, '#f4f1ea');
    this.pbox(pr.x1 - 0.12, 0.05, pr.z0, pr.x1, 1.1, pr.z1, '#f4f1ea');
    this.collider(pr.x0 + 10, pr.z0 - 0.3, pr.x1, pr.z0 + 0.12, 1.1); this.collider(pr.x0 + 10, pr.z1 - 0.12, pr.x1, pr.z1 + 0.3, 1.1); this.collider(pr.x1 - 0.12, pr.z0, pr.x1 + 0.3, pr.z1, 1.1);
    for (let x = pr.x0 + 14; x < pr.x1; x += 20) { this.addLamp(x, pr.z0 + 0.5, 0, 'park'); }
    this.prism(pr.x1 - 14, pr.z0 + 2, pr.x1 - 6, pr.z1 - 2, 0.05, 3.2, FS.shop, '#ffffff', { roof: false, th: 3.2, shopCell: SHOP_CELL_FORCE.icecream });
    this.pbox(pr.x1 - 14.6, 3.2, pr.z0 + 1.4, pr.x1 - 5.4, 3.6, pr.z1 - 1.4, '#2de2e6');
    this.sign('n_helados', pr.x1 - 14.06, 2.6, (pr.z0 + pr.z1) / 2, -Math.PI / 2, 4, 1.2);
    this.collider(pr.x1 - 14, pr.z0 + 2, pr.x1 - 6, pr.z1 - 2, 3.6);
    // boats
    const boats = [[505, 75, 0.2, 'sail'], [528, 118, 2.9, 'sail'], [548, 70, 1.4, 'yacht'], [600, 140, -0.6, 'yacht'], [640, 40, 0.8, 'sail'], [700, 220, 2.1, 'sail'], [560, 300, 0.4, 'yacht']];
    for (const [x, z, r, k] of boats) this.tpl(k === 'sail' ? this.T.sailboat : this.T.yacht, x, WATER_Y - 0.1, z, r);
    // groynes / breakwaters
    for (let x = 402; x < 560; x += 3.2) { this.tpl(this.T.rocks[(x | 0) % 3], x, -0.4 - Math.max(0, x - 460) * 0.02, 600 + (rng() - 0.5) * 2, rng() * TAU, 1.4 + rng() * 0.6); }
    for (let x = 402; x < 520; x += 3.2) { this.tpl(this.T.rocks[(x | 0) % 3], x, -0.4 - Math.max(0, x - 460) * 0.02, Z0 - 2 + (rng() - 0.5) * 2, rng() * TAU, 1.3 + rng() * 0.5); }
    this.collider(402, 597, 560, 603, 3); this.collider(402, Z0 - 4, 520, Z0, 3);
    // quay (port coast)
    this.gq(G_PORT, PROM_X0, -600, SHORE_X, Z0, 0.0, 16);
    this.gq(G_PORT, 376, -600, PROM_X0, -570, 0.0, 16);
    this.gface(G_CURB, SHORE_X, -600, SHORE_X, Z0, -6, 0, 'px', 4);
    this.gface(G_CURB, PROM_X0, Z0, SHORE_X, Z0, -1.5, 0, 'pz', 4);
    this._fill(PROM_X0, -600, SHORE_X, Z0, 0);
    for (let z = -596; z < Z0; z += 12) this.brkTpl('bollard', this.T.bollard, SHORE_X - 0.8, 0, z);
    // gantry cranes
    for (const cz of [-540, -478, -416]) this._crane(452, cz);
    // cargo ship
    this._ship(512, -500);
  }

  _crane(x, z) {
    const red = '#d63031', white = '#f1f2f6';
    const legs = [[-12, -6], [-12, 6], [12, -6], [12, 6]];
    for (const [dx, dz] of legs) { this.pbox(x + dx - 0.6, 0, z + dz - 0.6, x + dx + 0.6, 28, z + dz + 0.6, dx < 0 ? red : white); this.collider(x + dx - 0.7, z + dz - 0.7, x + dx + 0.7, z + dz + 0.7, 28); }
    this.pbox(x - 13, 0.4, z - 6.8, x + 13, 1.6, z - 5.2, '#555'); this.pbox(x - 13, 0.4, z + 5.2, x + 13, 1.6, z + 6.8, '#555');
    this.pbox(x - 12.8, 26, z - 6.8, x + 12.8, 28.5, z - 5.2, red); this.pbox(x - 12.8, 26, z + 5.2, x + 12.8, 28.5, z + 6.8, red);
    this.pbox(x - 30, 30, z - 2, x + 62, 32.5, z + 2, red);
    this.pbox(x - 13, 28.5, z - 6.5, x - 11, 38, z + 6.5, white); this.pbox(x + 11, 28.5, z - 6.5, x + 13, 38, z + 6.5, white);
    this.pbox(x - 14, 38, z - 3, x + 14, 39.5, z + 3, red);
    this.pbox(x - 30, 32.5, z - 2.5, x - 20, 36, z + 2.5, '#636e72');
    this.pbox(x + 20, 27, z - 2.2, x + 25, 30, z + 2.2, '#f1c40f');
    this.pbox(x + 22.4, 12, z - 0.05, x + 22.6, 27, z + 0.05, '#333');
    this.pbox(x + 20.5, 10.5, z - 1.3, x + 24.5, 12, z + 1.3, '#f1c40f');
    for (let k = 0; k < 6; k++) { const t = -28 + k * 18; this.pbox(x + t, 32.5, z - 0.15, x + t + 0.3, 38.5, z + 0.15, white); }
    this.sbox(x + 61.4, 32.5, z - 0.3, x + 62, 33.1, z + 0.3, 'white', '#ff2a2a');
    this.sbox(x - 0.3, 39.5, z - 0.3, x + 0.3, 40.1, z + 0.3, 'white', '#ff2a2a');
    this.lamps.push({ x: x, y: 26, z, big: true });
  }

  _ship(x, z) {
    const L = 150, W = 26;
    const z0 = z - L / 2, z1 = z + L / 2, x0 = x - W / 2, x1 = x + W / 2;
    this.pbox(x0, -6, z0 + 8, x1, 6, z1 - 10, '#1e3799');
    this.pbox(x0 + 0.05, -6, z0 + 8, x1 - 0.05, -0.2, z1 - 10, '#b33939');
    // bow (taper) & stern
    { const B = this.B(M_PROPBIG, x, z0); B.color('#1e3799');
      const tip = [x, z0 - 6];
      B.quad(x0, -6, z0 + 8, tip[0], -6, tip[1], tip[0], 7, tip[1], x0, 6, z0 + 8);
      B.quad(tip[0], -6, tip[1], x1, -6, z0 + 8, x1, 6, z0 + 8, tip[0], 7, tip[1]);
      B.color('#5d6d7e'); const i = B.v(x0, 6, z0 + 8, 0, 1, 0); B.v(x1, 6, z0 + 8, 0, 1, 0); B.v(tip[0], 7, tip[1], 0, 1, 0); B.tri(i, i + 2, i + 1); }
    this.pbox(x0, -6, z1 - 10, x1, 6, z1, '#1e3799');
    this.pbox(x0 + 0.3, 6, z0 + 8, x1 - 0.3, 6.2, z1 - 0.3, '#5d6d7e');
    // bridge superstructure near stern
    this.prism(x0 + 3, z1 - 22, x1 - 3, z1 - 6, 6.2, 22, FS.office, '#ffffff', { roof: T_ROOF_CONC });
    this.prism(x0 + 1, z1 - 18, x1 - 1, z1 - 12, 22, 25, FS.office, '#ffffff', { roof: T_ROOF_CONC });
    this.pbox(x - 2, 25, z1 - 14, x + 2, 32, z1 - 10, '#e67e22');
    this.pbox(x - 2.05, 29, z1 - 14.05, x + 2.05, 30, z1 - 9.95, '#2d3436');
    // deck containers
    const rng = makeRng(77);
    for (let zz = z0 + 12; zz < z1 - 26; zz += 13) for (let xx = x0 + 1.5; xx < x1 - 2; xx += 2.5) {
      const lv = 1 + ((rng() * 4) | 0);
      for (let k = 0; k < lv; k++) { const col = PAL.container[(rng() * PAL.container.length) | 0]; this.prism(xx, zz, xx + 2.44, zz + 12.2, 6.2 + k * 2.6, 6.2 + (k + 1) * 2.6 - 0.02, FS.container, col, { roof: FS.container.tile, roofTint: col, tw: 6, th: 2.6 }); }
    }
    this.collider(x0, z0 - 6, x1, z1, 12);
    this.sbox(x - 0.4, 32, z1 - 12.4, x + 0.4, 32.6, z1 - 11.6, 'white', '#ff2a2a');
    this.lamps.push({ x, y: 20, z: z1 - 12, big: true });
  }

  // ------------------------------------------------------------------------- outskirts (ground beyond the city, hills, sea floor)
  _genOutskirts() {
    const extra = [];
    // base land plane (under everything)
    { const b = this.B(M_GROUND, 0, 0); b.t = G_GRASS; b.color('#8f9a70'); b.hquad(-2600, -2600, PROM_X1, 2600, -0.08, 40); }
    // sand beach + sea floor profile
    {
      const b = this.B(M_GROUND, 0, 0); b.t = G_SAND;
      const xs = [PROM_X1, 455, 466, 476, 495, 540, 700, 1400, 3000], ys = [0, 0, -0.45, -0.85, -1.5, -2.8, -6, -12, -20];
      const cols = ['#ffffff', '#fbf6ea', '#d9c9a0', '#b9a983', '#a49674', '#8f8466', '#7b7258', '#6a634d', '#5a5442'];
      const zs = []; for (let z = QUAY_Z + 18; z <= 2600; z += 100) zs.push(Math.min(z, 2600));
      for (let j = 0; j < zs.length - 1; j++) for (let i = 0; i < xs.length - 1; i++) {
        const za = zs[j], zb = zs[j + 1];
        const idx = [];
        for (const [x, y, c, z] of [[xs[i], ys[i], cols[i], zb], [xs[i + 1], ys[i + 1], cols[i + 1], zb], [xs[i + 1], ys[i + 1], cols[i + 1], za], [xs[i], ys[i], cols[i], za]]) {
          b.color(c); idx.push(b.v(x, y, z, 0, 1, 0, x / 8, -z / 8));
        }
        b.tri(idx[0], idx[1], idx[2]); b.tri(idx[0], idx[2], idx[3]);
      }
      // quay continues north (-z) outside the city
      b.t = G_PORT; b.color('#ffffff'); b.hquad(PROM_X0, -2600, SHORE_X, -600, 0.0, 16);
      b.t = G_CURB; b.quad(SHORE_X, -8, -600, SHORE_X, -8, -2600, SHORE_X, 0, -2600, SHORE_X, 0, -600, 0, 0, 500, 2);
      b.quad(SHORE_X, -8, QUAY_Z + 18, SHORE_X, -8, -600, SHORE_X, 0, -600, SHORE_X, 0, QUAY_Z + 18, 0, 0, 60, 2);
    }
    // hills ring (north, west, south)
    {
      // hills: single-sided (the open ends of the ring must stay culled from the back)
      const b = new Bucket({}); const rng = makeRng(4242);
      const A0 = 0.42 * Math.PI, A1 = 1.58 * Math.PI, NA = 90, R = [760, 980, 1250, 1600, 2100];
      const H = (a, k) => {
        const n = Math.sin(a * 7.3) * 0.5 + Math.sin(a * 13.1 + 1.3) * 0.3 + Math.sin(a * 29.7 + 0.4) * 0.2;
        const base = [0, 40, 110, 190, 120][k];
        return k === 0 ? -0.5 : base * (0.75 + 0.45 * n);
      };
      const grid = [];
      for (let i = 0; i <= NA; i++) {
        const a = A0 + (A1 - A0) * i / NA; const row = [];
        for (let k = 0; k < R.length; k++) row.push([Math.cos(a) * R[k], H(a, k), Math.sin(a) * R[k]]);
        grid.push(row);
      }
      const col = (y) => { const t = clamp(y / 200, 0, 1); return new THREE.Color('#4f7434').lerp(new THREE.Color('#857b55'), t); };
      for (let i = 0; i < NA; i++) for (let k = 0; k < R.length - 1; k++) {
        const p = [grid[i][k], grid[i + 1][k], grid[i + 1][k + 1], grid[i][k + 1]];
        const avgY = (p[0][1] + p[1][1] + p[2][1] + p[3][1]) / 4;
        const c = col(avgY); b.rgb(c.r, c.g, c.b);
        // orientation: want normals up -> check
        b.quad(p[0][0], p[0][1], p[0][2], p[1][0], p[1][1], p[1][2], p[2][0], p[2][1], p[2][2], p[3][0], p[3][1], p[3][2]);
      }
      extra.push([b, M_PROPBIG, false]);
      // scattered distant trees on the hills (always outside the dynamic shadow box: no casting)
      const fb = new Bucket({ sway: true });
      for (let k = 0; k < 500; k++) {
        const a = A0 + (A1 - A0) * rng(), rr = 700 + rng() * 700;
        const x = Math.cos(a) * rr, z = Math.sin(a) * rr;
        if (Math.abs(x) < 640 && Math.abs(z) < 640) continue;
        let kk = 0; while (kk < R.length - 2 && rr > R[kk + 1]) kk++;
        const t = (rr - R[kk]) / (R[kk + 1] - R[kk]);
        const y = lerp(H(a, kk), H(a, kk + 1), t) - 1.5;
        appendTemplate(fb, rng() < 0.4 ? this.T.farPalm : this.T.farTree, x, Math.max(-0.5, y), z, rng() * TAU, 1.6 + rng());
      }
      extra.push([fb, M_FOL, false]);
    }
    this._extra = extra;
  }

  // ------------------------------------------------------------------------- meshes
  _buildMeshes() {
    const G = this.G;
    this.group = new THREE.Group(); this.group.name = 'world';
    G.scene.add(this.group);
    let calls = 0;
    this.lod = [];
    // pond island goes into the prop cells (no extra draw call / material)
    if (this.pond) {
      const P = this.pond;
      this.tpl(new Template().add(new THREE.CylinderGeometry(4, 5, 0.6, 12), M4(0, 0, 0), '#5a8f3a'), P.x + 6, 0.1, P.z - 3, 0, 1, M_PROP);
    }
    const cells = new Map();
    for (const [, b] of this._buckets) {
      if (b.cell >= 0) { let c = cells.get(b.cell); if (!c) cells.set(b.cell, c = [null, null, null]); c[b.tier] = b; continue; }
      const g = b.build(); if (!g) continue;
      if (b._brk) b._geo = [[g, 0]];
      const mesh = new THREE.Mesh(g, this.mats[b.mat]);
      mesh.matrixAutoUpdate = false; mesh.updateMatrix();
      mesh.receiveShadow = b.mat === M_GROUND || b.mat === M_BUILD;
      // buildings + big props are cheap casters (~35k tris for the whole city); small props / foliage are
      // the bulk of the triangles, so they only cast while their 100 m cell is near the shadow box (see update)
      mesh.castShadow = b.mat === M_BUILD || b.mat === M_PROPBIG;
      const lodD = { [M_SIGN]: 650, [M_PROPBIG]: 1100 }[b.mat];
      if (lodD) this.lod.push({ mesh, c: g.boundingSphere.center.clone(), r: g.boundingSphere.radius, d: lodD });
      if (b.mat === M_BUILD || b.mat === M_PROPBIG) mesh.layers.enable(1); // far city shadow casters
      mesh.name = 'w_' + ['ground', 'build', 'prop', 'fol', 'sign', 'propbig'][b.mat];
      this.group.add(mesh); calls++;
    }
    // fine cells: tiers concatenated into one geometry; update() picks the tier range with setDrawRange
    // far proxies are also merged per 2x2 cells ("super cells"): when all four cells are in the far band one draw
    // call replaces up to four
    this.superCells = [];
    const supers = new Map();
    for (const [cell, tiers] of cells) {
      const g = concatBuckets(tiers); if (!g) continue;
      const mesh = new THREE.Mesh(g, this.mats[M_FOL]);
      mesh.matrixAutoUpdate = false; mesh.updateMatrix(); mesh.name = 'w_cell' + cell;
      mesh.castShadow = true; mesh.receiveShadow = false;
      const l = { mesh, bb: g.boundingBox, ranges: g.userData.ranges, d: 0, s: 0, e: 0, shS: 0 };
      // shadow pass may skip the tiny-prop tier (see update)
      mesh.onBeforeShadow = (r, o, c, sc, geo) => { geo.drawRange.start = l.shS; geo.drawRange.count = l.e - l.shS; };
      mesh.onAfterShadow = (r, o, c, sc, geo) => { geo.drawRange.start = l.s; geo.drawRange.count = l.e - l.s; };
      this.lod.push(l);
      this.group.add(mesh); calls++;
      if (tiers[2] && tiers[2].ni) {
        const sk = (Math.floor(cell / NF) >> 1) * 100 + ((cell % NF) >> 1);
        let S = supers.get(sk); if (!S) supers.set(sk, S = { cells: [], buckets: [] });
        S.cells.push(l); S.buckets.push(tiers[2]);
      }
    }
    for (const [sk, S] of supers) {
      const g = concatBuckets(S.buckets); if (!g) continue;
      const mesh = new THREE.Mesh(g, this.mats[M_FOL]);
      mesh.matrixAutoUpdate = false; mesh.updateMatrix(); mesh.name = 'w_farcell' + sk;
      mesh.castShadow = false; mesh.receiveShadow = false; mesh.visible = false;
      this.superCells.push({ mesh, cells: S.cells });
      this.group.add(mesh);
    }
    for (const [b, mat, cast] of this._extra || []) {
      const g = b.build(); if (!g) continue;
      const mesh = new THREE.Mesh(g, this.mats[mat]);
      mesh.matrixAutoUpdate = false; mesh.updateMatrix();
      mesh.receiveShadow = mat === M_GROUND; mesh.castShadow = cast; mesh.name = 'w_far';
      this.group.add(mesh); calls++;
    }
    // breakable props: bucket vertex ranges -> ranges of the final geometries' position attributes
    for (const rec of this.props) {
      const segs = [];
      for (const sg of rec.segs) {
        const n = sg.v1 - sg.v0; if (!(n > 0)) continue;
        for (const [g, vo] of sg.b._geo || []) if (g) segs.push({ a: g.attributes.position, s: vo + sg.v0, n, save: null });
      }
      rec.segs = segs;
    }
    this._buckets.clear(); this._extra = null;
    // pond
    if (this.pond) {
      const P = this.pond;
      const geo = new THREE.CircleGeometry(1, 40); geo.rotateX(-Math.PI / 2);
      const pm = new THREE.MeshStandardMaterial({ color: '#2f7f86', roughness: 0.08, metalness: 0.2, transparent: true, opacity: 0.92 });
      this.pondMat = pm;
      const mesh = new THREE.Mesh(geo, pm); mesh.scale.set(P.rx, 1, P.rz); mesh.position.set(P.x, 0.05, P.z); mesh.receiveShadow = true;
      this.group.add(mesh);
      calls += 1;
    }
    this.staticCalls = calls;
  }

  // ------------------------------------------------------------------------- sky
  _makeSky() {
    const U = this.U;
    this.skyU = {
      uZenith: { value: new THREE.Color() }, uHorizon: { value: new THREE.Color() }, uGround: { value: new THREE.Color() },
      uSunDir: { value: new THREE.Vector3() }, uSunCol: { value: new THREE.Color() }, uMoonDir: { value: new THREE.Vector3() },
      uNight: U.uNight, uTime: U.uTime, uSunset: { value: 0 },
    };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.skyU, side: THREE.BackSide, depthWrite: false, fog: false,
      vertexShader: /* glsl */`
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          gl_Position = p.xyww;
        }`,
      fragmentShader: /* glsl */`
        uniform vec3 uZenith, uHorizon, uGround, uSunCol, uSunDir, uMoonDir;
        uniform float uNight, uTime, uSunset;
        varying vec3 vDir;
        float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
        float hash2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash2(i), hash2(i + vec2(1, 0)), f.x), mix(hash2(i + vec2(0, 1)), hash2(i + vec2(1, 1)), f.x), f.y); }
        float fbm(vec2 p) { float v = 0.0, a = 0.5; for (int i = 0; i < 3; i++) { v += a * noise(p); p *= 2.03; a *= 0.5; } return v + 0.0625; }
        void main() {
          vec3 d = normalize(vDir);
          float h = d.y;
          vec3 col = mix(uHorizon, uZenith, pow(smoothstep(0.0, 0.85, h), 0.55));
          // sunset glow band toward the sun
          float sd = max(dot(d, uSunDir), 0.0);
          float band = exp(-abs(h) * 6.0);
          col += uSunCol * band * pow(sd, 3.0) * (0.35 + 0.9 * uSunset);
          col = mix(col, vec3(1.0, 0.45, 0.55) * 0.9, band * uSunset * 0.25 * (1.0 - sd));
          if (h < 0.0) col = mix(col, uGround, 1.0 - smoothstep(-0.12, 0.0, h));
          // sun disc + halo
          float sunVis = smoothstep(-0.06, 0.02, uSunDir.y);
          // small HDR disc (bloom gives it a soft glow), tinted with the sun colour; wide soft halo
          col += uSunCol * (smoothstep(0.99994, 0.99998, sd) * 24.0 + pow(sd, 2400.0) * 2.5 + pow(sd, 260.0) * 0.45 + pow(sd, 30.0) * 0.16) * sunVis;
          // clouds (projected plane)
          if (h > 0.0) {
            vec2 cp = d.xz / (h + 0.12) * 1.6 + vec2(uTime * 0.004, uTime * 0.0015);
            float c = fbm(cp * 1.3);
            c = smoothstep(0.52, 0.85, c) * smoothstep(0.0, 0.18, h);
            vec3 cDay = mix(vec3(1.0), uHorizon * 1.15, 0.25);
            vec3 cLit = mix(cDay, uSunCol * 1.3 + vec3(0.25, 0.08, 0.15), uSunset * 0.8);
            vec3 cNight = uZenith * 1.8 + vec3(0.03, 0.03, 0.05);
            vec3 cc = mix(cLit, cNight, uNight);
            cc *= 0.82 + 0.25 * pow(sd, 4.0);
            col = mix(col, cc, c * 0.85);
          }
          // stars
          if (uNight > 0.01 && h > 0.0) {
            vec3 sp = floor(d * 260.0);
            float s = hash(sp);
            float star = step(0.9965, s) * (0.5 + 0.5 * sin(uTime * (2.0 + s * 6.0) + s * 40.0));
            vec3 f = fract(d * 260.0) - 0.5;
            star *= 1.0 - smoothstep(0.1, 0.5, length(f));
            col += vec3(0.9, 0.95, 1.0) * star * uNight * smoothstep(0.0, 0.3, h) * 1.6;
            // milky band
            // milky band: tilted, patchy and faded toward the horizon so it never reads as a searchlight beam
            float mw = exp(-pow(dot(d, normalize(vec3(0.72, 0.42, -0.55))), 2.0) * 9.0);
            mw *= smoothstep(0.45, 0.85, fbm(d.xz * 5.0 + d.y * 3.0)) * (0.5 + 0.5 * fbm(d.zx * 13.0)) * smoothstep(0.2, 0.6, h);
            col += vec3(0.24, 0.22, 0.34) * mw * uNight * 0.45;
          }
          // moon
          float md = dot(d, normalize(uMoonDir));
          float moon = smoothstep(0.99955, 0.9997, md);
          float crater = noise(d.xy * 900.0) * 0.25;
          col = mix(col, vec3(0.95, 0.95, 0.88) * (1.0 - crater), moon * uNight);
          col += vec3(0.5, 0.55, 0.7) * pow(max(md, 0.0), 300.0) * uNight * 0.4;
          col = clamp(col, 0.0, 60.0);
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    const geo = new THREE.SphereGeometry(2000, 32, 16);
    this.sky = new THREE.Mesh(geo, mat);
    this.sky.frustumCulled = false; this.sky.renderOrder = 900; // drawn after opaque geometry so covered pixels are skipped by the depth test
    this.G.scene.add(this.sky);
    this.G.scene.background = null;
    this.G.scene.fog = new THREE.Fog('#c4dcea', 200, 1400);
  }

  // ------------------------------------------------------------------------- ocean
  _makeWater() {
    const U = this.U;
    this.waterU = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
      uTime: { value: 0 }, uSunDir: { value: new THREE.Vector3() }, uSunCol: { value: new THREE.Color() }, uMoonDir: { value: new THREE.Vector3() },
      uZenith: { value: new THREE.Color() }, uHorizon: { value: new THREE.Color() }, uNight: { value: 0 }, uAmb: { value: new THREE.Color() },
    }]);
    const mat = new THREE.ShaderMaterial({
      uniforms: this.waterU, fog: true, transparent: true, depthWrite: true,
      vertexShader: /* glsl */`
        #include <fog_pars_vertex>
        uniform float uTime;
        varying vec3 vW;
        void main() {
          vec3 p = position;
          vec4 w = modelMatrix * vec4(p, 1.0);
          float fade = smoothstep(470.0, 520.0, w.x);
          w.y += (sin(w.x * 0.05 + uTime * 0.9) * 0.18 + sin(w.z * 0.07 + w.x * 0.02 + uTime * 1.3) * 0.12) * fade;
          vW = w.xyz;
          vec4 mvPosition = viewMatrix * w;
          gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: /* glsl */`
        #include <common>
        #include <fog_pars_fragment>
        uniform float uTime, uNight;
        uniform vec3 uSunDir, uSunCol, uMoonDir, uZenith, uHorizon, uAmb;
        varying vec3 vW;
        float hash2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash2(i), hash2(i + vec2(1, 0)), f.x), mix(hash2(i + vec2(0, 1)), hash2(i + vec2(1, 1)), f.x), f.y); }
        float sandY(float x) {
          if (x < 455.0) return 0.0;
          if (x < 466.0) return mix(0.0, -0.45, (x - 455.0) / 11.0);
          if (x < 476.0) return mix(-0.45, -0.85, (x - 466.0) / 10.0);
          if (x < 495.0) return mix(-0.85, -1.5, (x - 476.0) / 19.0);
          if (x < 540.0) return mix(-1.5, -2.8, (x - 495.0) / 45.0);
          if (x < 700.0) return mix(-2.8, -6.0, (x - 540.0) / 160.0);
          return mix(-6.0, -12.0, clamp((x - 700.0) / 700.0, 0.0, 1.0));
        }
        void main() {
          vec2 p = vW.xz;
          float dist = length(cameraPosition - vW);
          float detail = 1.0 / (1.0 + dist * 0.004);
          // analytic wave normal (sum of directional sines)
          vec2 g = vec2(0.0);
          vec4 dirs[4];
          dirs[0] = vec4(normalize(vec2(-1.0, 0.25)), 0.11, 1.1);
          dirs[1] = vec4(normalize(vec2(-0.7, -0.6)), 0.23, 1.7);
          dirs[2] = vec4(normalize(vec2(-0.2, 1.0)), 0.47, 2.3);
          dirs[3] = vec4(normalize(vec2(0.8, 0.4)), 0.9, 3.1);
          float amps[4]; amps[0] = 0.5; amps[1] = 0.3; amps[2] = 0.18; amps[3] = 0.1;
          for (int i = 0; i < 4; i++) {
            float ph = dot(dirs[i].xy, p) * dirs[i].z + uTime * dirs[i].w;
            g += dirs[i].xy * cos(ph) * amps[i] * dirs[i].z * (i > 1 ? detail : 1.0);
          }
          float n1 = noise(p * 0.6 + uTime * 0.4), n2 = noise(p * 1.7 - uTime * 0.6);
          g += vec2(n1 - 0.5, n2 - 0.5) * 0.35 * detail;
          vec3 N = normalize(vec3(-g.x, 1.0, -g.y));
          vec3 V = normalize(cameraPosition - vW);
          vec3 R = reflect(-V, N);
          float fres = 0.02 + 0.98 * pow(1.0 - max(dot(N, V), 0.0), 5.0);
          vec3 sky = mix(uHorizon, uZenith, smoothstep(0.0, 0.7, R.y));
          float port = step(vW.z, -380.0);
          float depth = mix(-0.6 - sandY(vW.x), 9.0, port);
          vec3 shallow = vec3(0.30, 0.86, 0.78), mid = vec3(0.05, 0.55, 0.62), deep = vec3(0.02, 0.22, 0.33);
          vec3 base = mix(shallow, mid, smoothstep(0.0, 2.0, depth));
          base = mix(base, deep, smoothstep(2.0, 9.0, depth));
          vec3 amb = uAmb;
          vec3 col = base * (amb * 0.9 + uSunCol * max(uSunDir.y, 0.0) * 0.45);
          col = mix(col, sky, fres * 0.85);
          float sunS = pow(max(dot(R, uSunDir), 0.0), 220.0) * 3.5 + pow(max(dot(R, uSunDir), 0.0), 18.0) * 0.12;
          col += uSunCol * sunS * smoothstep(-0.05, 0.05, uSunDir.y);
          float moonS = pow(max(dot(R, normalize(uMoonDir)), 0.0), 120.0);
          col += vec3(0.6, 0.65, 0.8) * moonS * uNight * 1.2;
          // night reflections of the lit seafront: trace the reflected ray to the shoreline plane and pick up
          // promenade lamps / window light there; wave normals stretch them into vertical streaks
          if (uNight > 0.01 && R.x < -0.02 && vW.x > 456.0) {
            float tt = (455.0 - vW.x) / R.x;
            vec3 hp = vW + R * tt;
            float hy = smoothstep(-1.0, 3.0, hp.y) * (1.0 - smoothstep(14.0, 45.0, hp.y));
            float lmp = pow(0.5 + 0.5 * cos(hp.z * 0.37), 12.0) * (1.0 - smoothstep(5.0, 12.0, hp.y));
            float win = smoothstep(0.6, 0.92, noise(vec2(hp.z * 0.11, floor(hp.y * 0.3) * 7.3)));
            float sh = (lmp * 1.6 + win * 0.3) * hy * step(-380.0, hp.z);
            col += vec3(1.0, 0.62, 0.3) * sh * uNight * (0.35 + 0.65 * fres) * (1.0 - smoothstep(480.0, 900.0, vW.x));
          }
          // shore foam
          float lap = sin(uTime * 0.7 + vW.z * 0.025) * 0.18 + sin(uTime * 1.13 + vW.z * 0.061) * 0.08;
          float dd = depth + lap;
          float foam = (1.0 - smoothstep(0.0, 0.32, dd)) * (0.55 + 0.45 * noise(p * 2.5 + uTime));
          float bands = smoothstep(0.75, 1.0, sin(dd * 9.0 - uTime * 2.2)) * (1.0 - smoothstep(0.2, 1.2, dd)) * 0.6 * noise(p * 1.3 + vec2(0.0, uTime * 0.3));
          float quay = port * (1.0 - smoothstep(0.0, 2.0, vW.x - 470.0)) * (0.5 + 0.5 * noise(p * 3.0 + uTime * 1.5));
          float wc = smoothstep(0.78, 0.95, noise(p * 0.35 + uTime * 0.25) * noise(p * 0.9 - uTime * 0.3) * 1.8) * 0.35 * detail * (1.0 - port * 0.5);
          float fo = clamp(foam + bands + quay + wc, 0.0, 1.0);
          vec3 foamCol = vec3(0.95, 0.97, 0.98) * (amb * 1.1 + uSunCol * max(uSunDir.y, 0.0) * 0.6 + 0.05);
          col = mix(col, foamCol, fo);
          float alpha = mix(0.55, 0.97, smoothstep(0.0, 2.2, depth));
          alpha = max(alpha, fo * 0.95);
          alpha = mix(alpha, 1.0, fres * 0.5);
          col = clamp(col, 0.0, 60.0);
          gl_FragColor = vec4(col, clamp(alpha, 0.0, 1.0));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
        }`,
    });
    const geo = new THREE.PlaneGeometry(2700, 6000, 90, 60); geo.rotateX(-Math.PI / 2);
    geo.translate(455 + 1350, 0, 0);
    this.water = new THREE.Mesh(geo, mat);
    this.water.position.y = WATER_Y; this.water.renderOrder = 1;
    this.water.receiveShadow = false;
    this.G.scene.add(this.water);
    void U;
  }

  // ------------------------------------------------------------------------- lights
  _makeLights() {
    const G = this.G;
    const low = G.settings.quality === 'low';
    this.hemi = new THREE.HemisphereLight('#cfe8ff', '#8a7a5a', 1.0);
    G.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight('#ffffff', 3);
    this.sun.castShadow = true;
    const S = this.sun.shadow;
    // dynamic shadow box following the player: 160 m at 2048 (≈8 cm texels). Small props / foliage only cast
    // from nearby 60 m cells and buildings are cheap, so the bigger box costs little; beyond it the far city
    // shadow map takes over (see _makeFarShadow)
    this.shExt = low ? 62 : 80;
    const ms = low ? 1024 : 2048;
    S.mapSize.set(ms, ms);
    S.camera.left = -this.shExt; S.camera.right = this.shExt; S.camera.top = this.shExt; S.camera.bottom = -this.shExt;
    S.camera.near = 1; S.camera.far = 900;
    S.bias = -0.0003; S.normalBias = 0.035;
    G.scene.add(this.sun); G.scene.add(this.sun.target);
    // street lamps light the world through a baked light grid (no forward point lights: they would multiply the
    // per-fragment cost of every material)
    this.pointLights = [];
    this._makeFarShadow();
    this._makeLampGrid();
  }

  // whole-city sun-space depth map of the buildings, re-rendered every few game minutes as the sun moves
  _makeFarShadow() {
    const G = this.G;
    this._farOK = !!G.renderer.shadowMap.enabled;
    if (!this._farOK) return;
    const N = 2048;
    const rt = new THREE.WebGLRenderTarget(N, N, { depthBuffer: true, generateMipmaps: false });
    rt.depthTexture = new THREE.DepthTexture(N, N, THREE.UnsignedIntType);
    rt.depthTexture.minFilter = rt.depthTexture.magFilter = THREE.NearestFilter;
    this._farRT = rt;
    this._farCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 4000);
    this._farCam.layers.set(1);
    this._farMat = new THREE.MeshBasicMaterial({ colorWrite: false });
    this._farTimer = 0; this._farDir = new THREE.Vector3(0, -1, 0);
    this.U.uFarShMap.value = rt.depthTexture;
    this.U.uFarShTexel.value.set(1 / N, 1 / N);
  }
  _renderFarShadow() {
    const G = this.G, r = G.renderer, cam = this._farCam, d = this.sunDir;
    const C = _v1.set(60, 0, 0);
    cam.position.copy(C).addScaledVector(d, 1800);
    cam.up.set(0, 1, 0); if (Math.abs(d.y) > 0.98) cam.up.set(0, 0, 1);
    cam.lookAt(C); cam.updateMatrixWorld(true);
    const inv = cam.matrixWorldInverse;
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const X of [-625, 625]) for (const Y of [-8, 240]) for (const Z of [-625, 625]) {
      _v2.set(X, Y, Z).applyMatrix4(inv);
      x0 = Math.min(x0, _v2.x); x1 = Math.max(x1, _v2.x); y0 = Math.min(y0, _v2.y); y1 = Math.max(y1, _v2.y); z0 = Math.min(z0, _v2.z); z1 = Math.max(z1, _v2.z);
    }
    cam.left = x0; cam.right = x1; cam.bottom = y0; cam.top = y1; cam.near = Math.max(0.5, -z1 - 10); cam.far = -z0 + 10;
    cam.updateProjectionMatrix();
    this.U.uFarShMat.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    const prevRT = r.getRenderTarget(), prevAuto = r.shadowMap.autoUpdate, prevOv = G.scene.overrideMaterial, prevAC = r.autoClear;
    r.shadowMap.autoUpdate = false; G.scene.overrideMaterial = this._farMat; r.autoClear = true;
    try { r.setRenderTarget(this._farRT); r.render(G.scene, cam); }
    finally { r.setRenderTarget(prevRT); r.shadowMap.autoUpdate = prevAuto; G.scene.overrideMaterial = prevOv; r.autoClear = prevAC; }
    this._farDir.copy(d);
  }

  // street-lamp light grid: soft radial pools summed (and capped) in a 1024² canvas covering the city
  _makeLampGrid() {
    const N = 1024, s = N / 1200;
    const c = mkCanvas(N, N), g = c.getContext('2d');
    g.fillStyle = '#000'; g.fillRect(0, 0, N, N);
    g.globalCompositeOperation = 'lighter';
    for (const l of this.lamps) {
      const R = (l.big ? 34 : l.small ? 8 : 13.5) * s, a = l.big ? 0.8 : l.small ? 0.5 : 0.62;
      const x = (l.x + 600) * s, y = (l.z + 600) * s;
      const gr = g.createRadialGradient(x, y, 0, x, y, R);
      gr.addColorStop(0, `rgba(255,255,255,${a})`); gr.addColorStop(0.22, `rgba(255,255,255,${a * 0.5})`);
      gr.addColorStop(0.55, `rgba(255,255,255,${a * 0.14})`); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.fillRect(x - R, y - R, 2 * R, 2 * R);
    }
    const t = new THREE.CanvasTexture(c);
    t.flipY = false; t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    this.lampGridTex = t; this.U.uLampGrid.value = t;
  }
  // lamp light (0..1) at a world position — other systems can use it to light characters/cars at night
  lampLightAt(x, z) {
    const c = this.lampGridTex?.image; if (!c) return 0;
    if (!this._lampData) this._lampData = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    const N = c.width, i = clamp(Math.floor((x + 600) / 1200 * N), 0, N - 1), j = clamp(Math.floor((z + 600) / 1200 * N), 0, N - 1);
    return this._lampData[(j * N + i) * 4] / 255 * this.nightFactor;
  }

  _makeTrafficLights() {
    const n = this._tl.length;
    if (!n) return;
    const geo = new THREE.IcosahedronGeometry(0.14, 0);
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const im = new THREE.InstancedMesh(geo, mat, n);
    const m = new THREE.Matrix4();
    this._tl.forEach((t, i) => { m.makeTranslation(t.x, t.y, t.z); im.setMatrixAt(i, m); im.setColorAt(i, new THREE.Color(0.1, 0.1, 0.1)); });
    im.instanceMatrix.needsUpdate = true;
    im.frustumCulled = false;
    // only the lenses near the camera are packed into the first instance slots (see _packTrafficLights)
    im.count = 0; this._tlSlots = []; this._tlPackAt = null;
    this.tlMesh = im;
    this.group.add(im);
    this._tlCol = { red: [new THREE.Color(6, 0.25, 0.15), new THREE.Color(0.25, 0.03, 0.02)], yellow: [new THREE.Color(6, 3.2, 0.2), new THREE.Color(0.25, 0.16, 0.02)], green: [new THREE.Color(0.2, 5, 1.4), new THREE.Color(0.02, 0.2, 0.06)] };
    this._tlState = new Array(n).fill('');
  }

  // pack the traffic-light lenses within R of the camera into the first instance slots (the rest are not drawn)
  _packTrafficLights(cp, R) {
    const im = this.tlMesh, m = _m4 || (_m4 = new THREE.Matrix4()), R2 = R * R, slots = this._tlSlots;
    slots.length = 0;
    for (let i = 0; i < this._tl.length; i++) {
      const t = this._tl[i], dx = t.x - cp.x, dy = (t.y - cp.y) * 0.5, dz = t.z - cp.z;
      if (dx * dx + dy * dy + dz * dz > R2) continue;
      m.makeTranslation(t.x, t.y, t.z); im.setMatrixAt(slots.length, m);
      slots.push(i); this._tlState[i] = ''; // force a colour write into the new slot
    }
    im.count = slots.length;
    im.instanceMatrix.needsUpdate = true;
    this._tlPackAt = (this._tlPackAt || new THREE.Vector3()).copy(cp);
  }

  _makeLampGlow() {
    // lamp halo flares: screen-space points whose size is physically based but clamped (no giant discs near
    // the camera), faded out up close and with fog distance, depth-tested against buildings
    const n = this.lamps.length;
    const pos = new Float32Array(n * 3), sz = new Float32Array(n);
    this.lamps.forEach((l, i) => { pos[i * 3] = l.x; pos[i * 3 + 1] = l.y; pos[i * 3 + 2] = l.z; sz[i] = l.big ? 3.0 : l.small ? 0.9 : 1.6; });
    const pg = new THREE.BufferGeometry();
    pg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); pg.setAttribute('aSize', new THREE.BufferAttribute(sz, 1));
    this._flareGeo = pg; // breakProp hides the halo of a knocked-down lamp
    this.flareMat = new THREE.ShaderMaterial({
      uniforms: { map: { value: this.tex.glow }, uColor: { value: new THREE.Color('#ffc27a').multiplyScalar(1.4) }, uOpacity: { value: 0 },
        uScale: { value: 400 }, uMaxPx: { value: 48 }, uFogNear: { value: 200 }, uFogFar: { value: 1400 } },
      vertexShader: /* glsl */`
        attribute float aSize; uniform float uScale, uMaxPx, uFogNear, uFogFar; varying float vA;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          float d = max(-mv.z, 0.1);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = clamp(aSize * uScale / d, 2.0, uMaxPx);
          vA = smoothstep(3.0, 10.0, d) * (1.0 - smoothstep(uFogNear, uFogFar, d)) * (0.55 + 0.45 * smoothstep(2.0, 6.0, aSize * uScale / d));
        }`,
      fragmentShader: /* glsl */`
        uniform sampler2D map; uniform vec3 uColor; uniform float uOpacity; varying float vA;
        void main() {
          float a = texture2D(map, gl_PointCoord).a * vA * uOpacity;
          if (a < 0.004) discard;
          gl_FragColor = vec4(uColor, a);
        }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    });
    const pts = new THREE.Points(pg, this.flareMat); pts.frustumCulled = false; pts.renderOrder = 3; this.flarePts = pts;
    this.group.add(pts);
  }

  async _makePost() {
    const G = this.G;
    this._bloom = null;
    if (G.settings.quality === 'low') { G.post = null; return; }
    try {
      const [{ EffectComposer }, { RenderPass }, { UnrealBloomPass }, { OutputPass }] = await POST_MODULES;
      const r = G.renderer;
      const size = r.getSize(new THREE.Vector2());
      // one render path day and night (no shader-variant doubling / hitch at dusk), MSAA target, pixel ratio
      // capped for the post chain on high-DPR screens
      const prC = () => Math.min(r.getPixelRatio(), 1.25);
      const rt = new THREE.WebGLRenderTarget(Math.round(size.x * prC()), Math.round(size.y * prC()), { type: THREE.HalfFloatType, samples: 4 });
      rt.texture.name = 'SolRojo.rt1';
      const composer = new EffectComposer(r, rt);
      composer.setPixelRatio(prC()); composer.setSize(size.x, size.y);
      composer.addPass(new RenderPass(G.scene, G.camera));
      const bloom = new UnrealBloomPass(new THREE.Vector2(size.x * prC(), size.y * prC()), 0.12, 0.4, 1.3);
      // NaN/Inf guard inside the bloom high-pass (instead of a separate full-res pass): bad pixels would smear
      // into black blocks through the blur chain
      bloom.materialHighPassFilter.fragmentShader = bloom.materialHighPassFilter.fragmentShader.replace('vec4 texel = texture2D( tDiffuse, vUv );',
        'vec4 texel = texture2D( tDiffuse, vUv ); if ( any( isnan( texel ) ) || any( isinf( texel ) ) ) texel = vec4( 0.0 ); texel = clamp( texel, 0.0, 50.0 );');
      composer.addPass(bloom);
      const out = new OutputPass();
      out.uniforms.uSat = { value: 1.08 }; out.uniforms.uVig = { value: 0.28 };
      out.material.fragmentShader = out.material.fragmentShader
        .replace('uniform sampler2D tDiffuse;', 'uniform sampler2D tDiffuse; uniform float uSat; uniform float uVig;')
        .replace('gl_FragColor = texture2D( tDiffuse, vUv );', 'gl_FragColor = texture2D( tDiffuse, vUv ); if ( any( notEqual( gl_FragColor, gl_FragColor ) ) ) gl_FragColor = vec4( 0.0, 0.0, 0.0, 1.0 ); gl_FragColor.rgb = clamp( gl_FragColor.rgb, 0.0, 60.0 );')
        .replace('// color space', `{ float l = dot( gl_FragColor.rgb, vec3( 0.2126, 0.7152, 0.0722 ) ); gl_FragColor.rgb = max( mix( vec3( l ), gl_FragColor.rgb, uSat ), 0.0 );
          vec2 q = vUv - 0.5; gl_FragColor.rgb *= 1.0 - uVig * dot( q, q ) * 2.0; }
			// color space`);
      composer.addPass(out);
      this._bloom = bloom; this._composer = composer; this._out = out;
      G.post = {
        render() {
          // keep renderer.info meaningful (scene + post passes of this frame) instead of only the last pass
          const inf = r.info, ar = inf.autoReset;
          if (ar) { inf.reset(); inf.autoReset = false; }
          try { composer.render(); } finally { inf.autoReset = ar; }
        },
        setSize(w, h) { composer.setPixelRatio(prC()); composer.setSize(w, h); },
        // pre-warm shader programs for the variant actually used (scene rendered into the composer target)
        compile() { const prev = r.getRenderTarget(); r.setRenderTarget(composer.readBuffer); try { r.compile(G.scene, G.camera); } finally { r.setRenderTarget(prev); } },
      };
    } catch (e) { console.warn('[world] post-processing unavailable', e); G.post = null; }
  }

  // ------------------------------------------------------------------------- colliders: uniform grid
  _buildColliderGrid() {
    // boundary (ocean side and outer limits)
    this.collider(-640, -640, -600, 640, 30); this.collider(-640, 600, 760, 640, 30); this.collider(-640, -640, 760, -600, 30); this.collider(720, -640, 760, 640, 30);
    const CS = 16, X0 = -656, Z0 = -656, NX = 90, NZ = 82;
    this._g = { CS, X0, Z0, NX, NZ, cells: new Array(NX * NZ) };
    const cells = this._g.cells;
    this.colliders.forEach((c, i) => {
      const a = clamp(Math.floor((c.minX - X0) / CS), 0, NX - 1), b = clamp(Math.floor((c.maxX - X0) / CS), 0, NX - 1);
      const d = clamp(Math.floor((c.minZ - Z0) / CS), 0, NZ - 1), e = clamp(Math.floor((c.maxZ - Z0) / CS), 0, NZ - 1);
      for (let z = d; z <= e; z++) for (let x = a; x <= b; x++) { const k = z * NX + x; (cells[k] || (cells[k] = [])).push(i); }
    });
    this._stamp = new Uint32Array(this.colliders.length); this._stampN = 1;
  }
  // veh = also visit colliders only vehicles collide with (small street furniture); knocked-down props are skipped
  _cellsAround(x, z, r, fn, veh = false) {
    const g = this._g; if (!g) return;
    const a = clamp(Math.floor((x - r - g.X0) / g.CS), 0, g.NX - 1), b = clamp(Math.floor((x + r - g.X0) / g.CS), 0, g.NX - 1);
    const d = clamp(Math.floor((z - r - g.Z0) / g.CS), 0, g.NZ - 1), e = clamp(Math.floor((z + r - g.Z0) / g.CS), 0, g.NZ - 1);
    const st = ++this._stampN;
    for (let cz = d; cz <= e; cz++) for (let cx = a; cx <= b; cx++) {
      const list = g.cells[cz * g.NX + cx]; if (!list) continue;
      for (let i = 0; i < list.length; i++) {
        const id = list[i]; if (this._stamp[id] === st) continue; this._stamp[id] = st;
        const c = this.colliders[id]; if (c.off || (c.veh && !veh)) continue;
        fn(c);
      }
    }
  }
  // circle vs boxes (2D). returns corrected position + push normal
  collideCircle(x, z, r, maxH = Infinity) {
    const out = this._cc || (this._cc = { x: 0, z: 0, hit: false, nx: 0, nz: 0 });
    out.x = x; out.z = z; out.hit = false; out.nx = 0; out.nz = 0;
    if (!this._g) return out;
    for (let iter = 0; iter < 3; iter++) {
      let moved = false;
      this._cellsAround(out.x, out.z, r, (c) => {
        if (c.h < 0.5 && maxH === Infinity) { /* still solid */ }
        if (c.h > maxH) { /* taller than filter: solid */ } else if (maxH !== Infinity) return;
        const px = clamp(out.x, c.minX, c.maxX), pz = clamp(out.z, c.minZ, c.maxZ);
        let dx = out.x - px, dz = out.z - pz;
        const d2 = dx * dx + dz * dz;
        if (d2 >= r * r) return;
        let nx, nz, pen;
        if (d2 > 1e-8) { const d = Math.sqrt(d2); nx = dx / d; nz = dz / d; pen = r - d; }
        else {
          // centre inside the box: push out through the nearest face
          const l = out.x - c.minX, rr = c.maxX - out.x, t = out.z - c.minZ, bb = c.maxZ - out.z;
          const m = Math.min(l, rr, t, bb);
          if (m === l) { nx = -1; nz = 0; pen = l + r; } else if (m === rr) { nx = 1; nz = 0; pen = rr + r; } else if (m === t) { nx = 0; nz = -1; pen = t + r; } else { nx = 0; nz = 1; pen = bb + r; }
        }
        out.x += nx * pen; out.z += nz * pen; out.nx += nx; out.nz += nz; out.hit = true; moved = true;
      });
      if (!moved) break;
    }
    if (out.hit) { const l = Math.hypot(out.nx, out.nz) || 1; out.nx /= l; out.nz /= l; }
    return { x: out.x, z: out.z, hit: out.hit, nx: out.nx, nz: out.nz };
  }
  // ray vs colliders (3D boxes from y=0 to h) and ground / water plane
  raycast(origin, dir, maxDist = 500) {
    if (!origin || !dir) return null;
    let best = maxDist, bn = null;
    const ox = origin.x, oy = origin.y, oz = origin.z, dx = dir.x, dy = dir.y, dz = dir.z;
    // ground
    if (dy < -1e-6) {
      const t = (0 - oy) / dy;
      if (t >= 0 && t < best) {
        const gx = ox + dx * t, gz = oz + dz * t;
        const gy = this.groundHeight(gx, gz);
        const t2 = (gy - oy) / dy;
        if (t2 >= 0 && t2 < best) { best = t2; bn = [0, 1, 0]; }
      }
    }
    const g = this._g;
    if (g) {
      // DDA over grid cells
      const CS = g.CS;
      let cx = Math.floor((ox - g.X0) / CS), cz = Math.floor((oz - g.Z0) / CS);
      const stepX = dx > 0 ? 1 : -1, stepZ = dz > 0 ? 1 : -1;
      const tDX = Math.abs(dx) > 1e-9 ? CS / Math.abs(dx) : Infinity, tDZ = Math.abs(dz) > 1e-9 ? CS / Math.abs(dz) : Infinity;
      let tMX = Math.abs(dx) > 1e-9 ? ((dx > 0 ? (cx + 1) * CS + g.X0 - ox : ox - (cx * CS + g.X0)) / Math.abs(dx)) : Infinity;
      let tMZ = Math.abs(dz) > 1e-9 ? ((dz > 0 ? (cz + 1) * CS + g.Z0 - oz : oz - (cz * CS + g.Z0)) / Math.abs(dz)) : Infinity;
      const st = ++this._stampN;
      let t = 0, guard = 0;
      while (t <= best && guard++ < 400) {
        if (cx >= 0 && cz >= 0 && cx < g.NX && cz < g.NZ) {
          const list = g.cells[cz * g.NX + cx];
          if (list) for (let i = 0; i < list.length; i++) {
            const id = list[i]; if (this._stamp[id] === st) continue; this._stamp[id] = st;
            const c = this.colliders[id];
            if (c.off || c.veh) continue;
            // slab test
            let t0 = 0, t1 = best, n0 = null;
            const slab = (o, d, mn, mx, axis) => {
              if (Math.abs(d) < 1e-9) return o >= mn && o <= mx;
              let a = (mn - o) / d, b = (mx - o) / d;
              if (a > b) { const tmp = a; a = b; b = tmp; }
              if (a > t0) { t0 = a; n0 = [0, 0, 0]; n0[axis] = d > 0 ? -1 : 1; }
              if (b < t1) t1 = b;
              return t0 <= t1;
            };
            if (!slab(ox, dx, c.minX, c.maxX, 0)) continue;
            if (!slab(oy, dy, 0, c.h, 1)) continue;
            if (!slab(oz, dz, c.minZ, c.maxZ, 2)) continue;
            if (t0 < best && t0 >= 0) { best = t0; bn = n0 || [-dx, -dy, -dz]; }
          }
        } else if ((cx < 0 && stepX < 0) || (cz < 0 && stepZ < 0) || (cx >= g.NX && stepX > 0) || (cz >= g.NZ && stepZ > 0)) break;
        if (tMX < tMZ) { t = tMX; tMX += tDX; cx += stepX; } else { t = tMZ; tMZ += tDZ; cz += stepZ; }
      }
    }
    if (!bn) return null;
    return { dist: best, point: new THREE.Vector3(ox + dx * best, oy + dy * best, oz + dz * best), normal: new THREE.Vector3(bn[0], bn[1], bn[2]).normalize() };
  }

  // ------------------------------------------------------------------------- breakable props (runtime)
  isBreakable(c) { return !!(c && c.brk && !c.off); }
  // { kind, minSpeed, speedLoss, damage, ... } of a breakable collider, or null
  propSpec(c) { return c && c.brk && !c.off ? c.brk.k : null; }
  // knock a prop over: collider off, static copy hidden inside its merged cell, a short-lived falling copy thrown along
  // impulse ({x, z} velocity of the hitter, m/s). by = { vehicle?, byPlayer? }. Returns false if not breakable.
  breakProp(c, impulse = null, by = null) {
    const rec = c && c.brk;
    if (!rec || c.off) return false;
    const G = this.G, K = rec.k;
    c.off = true; rec.broken = true; rec.bt = this._propT; this.brokenCount++;
    (this._broken || (this._broken = [])).push(rec);
    this._propShow(rec, false);
    let dx = impulse?.x || 0, dz = impulse?.z || 0;
    const sp = Math.hypot(dx, dz);
    if (sp > 1e-3) { dx /= sp; dz /= sp; } else { const a = Math.random() * TAU; dx = Math.cos(a); dz = Math.sin(a); }
    try { this._spawnPiece(rec, dx, dz, Math.max(sp, 4)); } catch (e) { console.warn('[world] prop piece', e); }
    const pos = new THREE.Vector3(rec.x, 0.6, rec.z);
    const pitch = K.kind === 'lamp' || K.kind === 'lampPark' || K.kind === 'bollard' || K.kind === 'hydrant' ? 1.4 : K.tall ? 0.7 : 1.15;
    G.audio?.play?.('crash', { position: pos, volume: K.tall ? 0.5 : 0.3, pitch });
    G.events?.emit?.('prop:broken', { kind: K.kind, x: rec.x, z: rec.z, position: pos, speed: sp, byPlayer: !!by?.byPlayer, vehicle: by?.vehicle || null });
    return true;
  }
  _propShow(rec, on) {
    for (const sg of rec.segs) {
      const a = sg.a, arr = a.array, o = sg.s * 3, n3 = sg.n * 3;
      if (on) { if (!sg.save) continue; arr.set(sg.save, o); }
      else {
        if (!sg.save) sg.save = arr.slice(o, o + n3);
        const x = arr[o], y = arr[o + 1], z = arr[o + 2];
        for (let k = o; k < o + n3; k += 3) { arr[k] = x; arr[k + 1] = y; arr[k + 2] = z; } // degenerate: draws nothing
      }
      a.addUpdateRange(o, n3); a.needsUpdate = true;
    }
    if (rec.lamp >= 0 && this._flareGeo) {
      const fa = this._flareGeo.attributes.position;
      fa.setY(rec.lamp, on ? this.lamps[rec.lamp].y : -5000);
      fa.addUpdateRange(rec.lamp * 3, 3); fa.needsUpdate = true;
    }
  }
  _pieceGeometry(T, center) {
    const key = (T._n || '?') + (center ? ':c' : ':b');
    let e = this._pieceGeo.get(key);
    if (e) return e;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(T.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(T.n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(T.c, 3));
    g.setIndex(T.i);
    g.computeBoundingBox();
    const bb = g.boundingBox, cy = center ? (bb.min.y + bb.max.y) / 2 : 0;
    if (cy) { g.translate(0, -cy, 0); g.computeBoundingBox(); }
    g.computeBoundingSphere();
    e = { g, cy, h: bb.max.y - bb.min.y };
    this._pieceGeo.set(key, e);
    return e;
  }
  _spawnPiece(rec, dx, dz, sp) {
    if (!rec.T) return;
    const K = rec.k, tall = !!K.tall;
    while (this._pieces.length >= PROP_PIECES_MAX) this._dropPiece(this._pieces[0]);
    const pg = this._pieceGeometry(rec.T, !tall);
    if (!this._pieceMat) this._pieceMat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, transparent: true, opacity: 1 });
    const mesh = new THREE.Mesh(pg.g, this._pieceMat.clone());
    mesh.scale.setScalar(rec.sc); mesh.castShadow = true; mesh.receiveShadow = false; mesh.name = 'w_prop_' + K.kind;
    const P = { mesh, rec, tall, t: 0, rest: false, x: rec.x, y: rec.y, z: rec.z, dx, dz, sp, th: 0, w: 0, vx: 0, vy: 0, vz: 0, L: pg.h * rec.sc, ax: new THREE.Vector3(dz, 0, -dx), q: new THREE.Quaternion() };
    P.q.setFromAxisAngle(_pUp, rec.rot);
    if (tall) {
      // tips over around its base, the base skids a little along the hit
      P.w = clamp(sp * 0.45 / Math.max(1, P.L * 0.5), 0.6, 3.2);
      P.thMax = K.kind === 'tree' ? 1.32 : K.kind === 'palm' ? 1.45 : 1.54;
      P.vx = dx * sp * 0.25; P.vz = dz * sp * 0.25;
    } else {
      // thrown ahead of the car, tumbling
      const side = (Math.random() - 0.5) * 0.5;
      P.y = rec.y + pg.cy * rec.sc;
      P.vx = (dx - dz * side) * sp * 0.8; P.vz = (dz + dx * side) * sp * 0.8; P.vy = 1.6 + sp * 0.16;
      P.ax.set(dz + (Math.random() - 0.5) * 0.6, (Math.random() - 0.5) * 0.4, -dx + (Math.random() - 0.5) * 0.6).normalize();
      P.w = sp * (0.7 + Math.random() * 0.5);
      P.restH = K.rest ?? 0.25;
    }
    rec.piece = P;
    this._pieces.push(P);
    this.group.add(mesh);
    this._placePiece(P);
  }
  _placePiece(P) {
    const m = P.mesh;
    m.position.set(P.x, P.y, P.z);
    if (P.tall) { _pq2.setFromAxisAngle(P.ax, P.th); m.quaternion.multiplyQuaternions(_pq2, P.q); }
    else m.quaternion.copy(P.q);
  }
  _dropPiece(P) {
    const i = this._pieces.indexOf(P); if (i >= 0) this._pieces.splice(i, 1);
    this.group.remove(P.mesh); P.mesh.material.dispose();
    if (P.rec.piece === P) P.rec.piece = null;
  }
  _updateProps(dt) {
    this._propT += dt;
    const G = this.G;
    for (let i = this._pieces.length - 1; i >= 0; i--) {
      const P = this._pieces[i];
      P.t += dt;
      if (!P.rest) {
        const gy = this.groundHeight(P.x, P.z);
        if (P.tall) {
          P.w += (14.7 / Math.max(1, P.L)) * Math.sin(Math.max(P.th, 0.04)) * dt;
          P.th += P.w * dt;
          const k = Math.exp(-3.5 * dt); P.vx *= k; P.vz *= k;
          P.x += P.vx * dt; P.z += P.vz * dt;
          if (P.th >= P.thMax) {
            P.th = P.thMax;
            if (P.w > 1.2) {
              P.w = -P.w * 0.2;
              if (!P.thud) { P.thud = true; G.audio?.play?.('crash', { position: P.mesh.position, volume: 0.35, pitch: 0.6 }); }
            } else { P.w = 0; P.rest = true; }
          }
          if (gy < -0.1) P.y = Math.max(P.y - dt * 0.4, gy - 1.5); // into the sea: sinks
        } else {
          P.vy -= 9.81 * dt;
          P.x += P.vx * dt; P.y += P.vy * dt; P.z += P.vz * dt;
          _pq2.setFromAxisAngle(P.ax, P.w * dt); P.q.premultiply(_pq2);
          const floor = gy + P.restH;
          if (P.y <= floor) {
            P.y = floor;
            if (P.vy < -1.5) { P.vy = -P.vy * 0.3; P.vx *= 0.7; P.vz *= 0.7; P.w *= 0.6; }
            else {
              P.vy = 0;
              const k = Math.exp(-4 * dt); P.vx *= k; P.vz *= k; P.w *= Math.exp(-5 * dt);
              if (Math.hypot(P.vx, P.vz) < 0.25 && P.w < 0.3) P.rest = true;
            }
          }
        }
        this._placePiece(P);
      }
      if (P.t > PROP_LIFE) {
        const o = 1 - (P.t - PROP_LIFE) / PROP_FADE;
        if (o <= 0) { this._dropPiece(P); continue; }
        P.mesh.material.opacity = o;
        if (P.mesh.castShadow && o < 0.6) P.mesh.castShadow = false;
      }
    }
    // respawn knocked props once nobody is around to see it (player > 150 m and the spot out of view)
    this._propTimer -= dt;
    if (this._propTimer > 0 || !this._broken || !this._broken.length) return;
    this._propTimer = 1;
    const cam = G.camera, pp = G.player?.position || cam.position;
    _pMat.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); _pFrustum.setFromProjectionMatrix(_pMat);
    for (let i = this._broken.length - 1; i >= 0; i--) {
      const rec = this._broken[i];
      if (rec.piece || this._propT - rec.bt < PROP_RESPAWN_AFTER) continue;
      if (Math.hypot(pp.x - rec.x, pp.z - rec.z) < PROP_RESPAWN_DIST || Math.hypot(cam.position.x - rec.x, cam.position.z - rec.z) < PROP_RESPAWN_DIST) continue;
      _pSphere.center.set(rec.x, 3, rec.z); _pSphere.radius = 8;
      // in view: wait, unless it is so far that a street prop is a pixel or two (fog / distance)
      if (_pFrustum.intersectsSphere(_pSphere) && Math.hypot(cam.position.x - rec.x, cam.position.z - rec.z) < 320) continue;
      const vl = G.vehicles?.list;
      if (vl && vl.some((v) => v.position && Math.abs(v.position.x - rec.x) < 3.5 && Math.abs(v.position.z - rec.z) < 3.5)) continue;
      this.respawnProp(rec.c);
    }
  }
  // put a knocked prop back (normally automatic, see _updateProps)
  respawnProp(c) {
    const rec = c && c.brk;
    if (!rec || !c.off) return false;
    if (rec.piece) this._dropPiece(rec.piece);
    this._propShow(rec, true);
    c.off = false; rec.broken = false; this.brokenCount = Math.max(0, this.brokenCount - 1);
    const i = this._broken ? this._broken.indexOf(rec) : -1; if (i >= 0) this._broken.splice(i, 1);
    return true;
  }

  // ------------------------------------------------------------------------- queries
  groundHeight(x, z) { return this.isWater(x, z) ? WATER_Y : 0; }
  isWater(x, z) {
    if (x > SHORE_X) {
      const p = this.pier; if (p && x >= p.x0 && x <= p.x1 && z >= p.z0 && z <= p.z1) return false;
      return true;
    }
    const P = this.pond;
    if (P && ((x - P.x) / P.rx) ** 2 + ((z - P.z) / P.rz) ** 2 < 0.92) return true;
    return false;
  }
  _rast(x, z) {
    const ix = Math.floor(x + 600), iz = Math.floor(z + 600);
    if (ix < 0 || iz < 0 || ix >= 1200 || iz >= 1200) return 255;
    return this.raster[iz * 1200 + ix];
  }
  isRoad(x, z) { return this._rast(x, z) === 1; }
  isSidewalk(x, z) { const v = this._rast(x, z); return v === 2 || v === 7; }
  isBeach(x, z) { return this._rast(x, z) === 3; }
  // which road (index) contains the point, or -1
  roadAt(x, z) {
    for (let i = 0; i < this.roads.length; i++) {
      const r = this.roads[i], hw = r.width / 2;
      if (r.axis === 'z') { if (Math.abs(x - r.ax) <= hw && z >= Math.min(r.az, r.bz) && z <= Math.max(r.az, r.bz)) return i; }
      else if (Math.abs(z - r.az) <= hw && x >= Math.min(r.ax, r.bx) && x <= Math.max(r.ax, r.bx)) return i;
    }
    return -1;
  }
  streetName(x, z) { const i = this.roadAt(x, z); return i >= 0 ? this.roads[i].name : null; }
  districtName(x, z) {
    if (x > PROM_X1 && z > QUAY_Z) return 'Playa Coral';
    if (x > PROM_X0 && z <= QUAY_Z) return 'Puerto de Carga';
    const d = z < -400 && x > -80 ? 'port' : this._districtOf(x, z);
    if (x > -160 && x < 0 && z > 240 && z < 400) return 'Parque de la Laguna';
    return { downtown: 'Centro Financiero', deco: 'Barrio Art Déco', mixed: 'La Ribera', suburb: 'Villa Hibisco', villas: 'Colinas de Altamira', industrial: 'Zona Industrial', port: 'Puerto de Carga' }[d] || 'Puerto Palmera';
  }
  _pickStrip(list, near, radius, rng) {
    if (!near) return list[(rng() * list.length) | 0];
    const cands = [];
    for (const s of list) {
      // distance from near to segment
      const vx = s.bx - s.ax, vz = s.bz - s.az, L2 = vx * vx + vz * vz || 1;
      const t = clamp(((near.x - s.ax) * vx + (near.z - s.az) * vz) / L2, 0, 1);
      const d = Math.hypot(s.ax + vx * t - near.x, s.az + vz * t - near.z);
      if (d < radius) cands.push(s);
    }
    if (!cands.length) return null;
    return cands[(rng() * cands.length) | 0];
  }
  randomSidewalkPoint(near, radius = 120) {
    const rng = Math.random;
    for (let tries = 0; tries < 12; tries++) {
      const s = this._pickStrip(this.walkStrips, near, radius, rng) || this.walkStrips[(rng() * this.walkStrips.length) | 0];
      const t = rng();
      const x = s.ax + (s.bx - s.ax) * t, z = s.az + (s.bz - s.az) * t;
      if (near && Math.hypot(x - near.x, z - near.z) > radius && tries < 8) continue;
      const c = this.collideCircle(x, z, 0.5);
      if (c.hit && tries < 10) continue;
      let h = Math.atan2(s.bx - s.ax, s.bz - s.az); if (rng() < 0.5) h += Math.PI;
      return { x, z, heading: h };
    }
    const s = this.walkStrips[0];
    return { x: s.ax, z: s.az, heading: 0 };
  }
  randomRoadPoint(near, radius = 200) {
    const rng = Math.random;
    for (let tries = 0; tries < 12; tries++) {
      const r = this._pickStrip(this.roads, near, radius, rng) || this.roads[(rng() * this.roads.length) | 0];
      const a = this.nodes[r.a], b = this.nodes[r.b];
      // stay away from intersections
      const L = Math.hypot(r.bx - r.ax, r.bz - r.az);
      const m0 = (r.axis === 'z' ? a.wz : a.wx) / 2 + 3, m1 = (r.axis === 'z' ? b.wz : b.wx) / 2 + 3;
      if (L - m0 - m1 < 2) continue;
      const t = (m0 + rng() * (L - m0 - m1)) / L;
      const x = r.ax + (r.bx - r.ax) * t, z = r.az + (r.bz - r.az) * t;
      if (near && Math.hypot(x - near.x, z - near.z) > radius && tries < 8) continue;
      const fwd = rng() < 0.5;
      const heading = Math.atan2((r.bx - r.ax) * (fwd ? 1 : -1), (r.bz - r.az) * (fwd ? 1 : -1));
      const rx = -Math.cos(heading), rz = Math.sin(heading);
      return { x, z, heading, laneX: x + rx * this.laneOffset, laneZ: z + rz * this.laneOffset, road: this.roads.indexOf(r), from: fwd ? r.a : r.b, to: fwd ? r.b : r.a };
    }
    const r = this.roads[0];
    return { x: r.ax, z: r.az, heading: 0, laneX: r.ax, laneZ: r.az, road: 0, from: r.a, to: r.b };
  }
  nearestNode(x, z) {
    let best = null, bd = Infinity;
    for (const n of this.nodes) { const d = (n.x - x) ** 2 + (n.z - z) ** 2; if (d < bd) { bd = d; best = n; } }
    return best;
  }
  // axis 'x' = traffic travelling along the x axis, 'z' along z.
  // 24 s cycle with 1.5 s all-red clearance at both changes:
  //   z: green 0-8, yellow 8-10.5, red 10.5-24      x: red 0-12, green 12-20, yellow 20-22.5, red 22.5-24
  trafficLightState(nodeId, axis) {
    const n = typeof nodeId === 'object' ? nodeId : this.nodes[nodeId];
    if (!n || !n.hasLight) return 'green';
    const t = ((this.G.time.t + n.phase) % 24 + 24) % 24;
    if (axis === 'z') return t < 8 ? 'green' : t < 10.5 ? 'yellow' : 'red';
    return t < 12 ? 'red' : t < 20 ? 'green' : t < 22.5 ? 'yellow' : 'red';
  }
  isNight() { return this.nightFactor > 0.5; }

  // fraction of windows lit (before the night fade): busy early evening, few late-night owls, early risers at dawn
  _litFraction(hour) {
    const x = hour < 12 ? hour + 24 : hour; // 18 .. 30
    const K = [[17, 0.5], [19.5, 0.48], [21, 0.36], [23, 0.24], [25, 0.12], [27, 0.04], [29, 0.1], [31, 0.2]];
    for (let i = 0; i < K.length - 1; i++) if (x <= K[i + 1][0]) return lerp(K[i][1], K[i + 1][1], smoothstep(K[i][0], K[i + 1][0], x));
    return 0.25;
  }

  // ------------------------------------------------------------------------- day / night
  update(dt) {
    const G = this.G;
    const hour = G.time.hour;
    const low = G.settings.quality === 'low';
    this.U.uTime.value += dt;
    if (dt > 0 && (this._pieces.length || this._broken?.length)) this._updateProps(dt);
    // sun path: rises east (+x, over the ocean) at 6:30, sets west (behind the hills) at 19:30
    const a = (hour - 6.5) / 13 * Math.PI;
    this.sunDir.set(Math.cos(a), Math.sin(a), -0.32).normalize();
    this.moonDir.set(-Math.cos(a) * 0.8, -Math.sin(a) * 0.9 + 0.25, 0.35).normalize();
    if (this.moonDir.y < 0.15) { this.moonDir.y = 0.15; this.moonDir.normalize(); }
    const e = this.sunDir.y;
    const night = 1 - smoothstep(-0.14, 0.03, e);
    this.nightFactor = night;
    const P = this._palette(e);
    const sunset = clamp(1 - Math.abs(e - 0.02) / 0.22, 0, 1);
    // sky & fog
    if (this.skyU) {
      this.skyU.uZenith.value.copy(P.zen); this.skyU.uHorizon.value.copy(P.hor); this.skyU.uGround.value.copy(P.fog).multiplyScalar(0.8);
      this.skyU.uSunDir.value.copy(this.sunDir); this.skyU.uSunCol.value.copy(P.sun); this.skyU.uMoonDir.value.copy(this.moonDir);
      this.skyU.uSunset.value = sunset;
      this.sky.position.copy(G.camera.position);
    }
    if (G.scene.fog) {
      G.scene.fog.color.copy(P.fog);
      if (low) { G.scene.fog.near = lerp(140, 80, night); G.scene.fog.far = lerp(720, 560, night); }
      else { G.scene.fog.near = lerp(300, 90, night); G.scene.fog.far = lerp(1800, 950, night); }
    }
    G.renderer.setClearColor(P.fog);
    // lights
    if (this.sun) {
      const useMoon = e < -0.04;
      const ld = useMoon ? this.moonDir : this.sunDir;
      this.sun.color.copy(useMoon ? _tmpC.set('#8fa6ff') : P.sun);
      this.sun.intensity = useMoon ? 0.35 * night : P.sunI;
      this.hemi.color.copy(P.hemiS); this.hemi.groundColor.copy(P.hemiG); this.hemi.intensity = P.hemiI;
      const target = G.player?.position || G.camera.position;
      const tx = target.x, tz = target.z;
      // snap to shadow texels to avoid shimmering
      const texel = (2 * this.shExt) / this.sun.shadow.mapSize.x;
      const sx = Math.round(tx / texel) * texel, sz = Math.round(tz / texel) * texel;
      this.sun.target.position.set(sx, 0, sz);
      this.sun.position.set(sx + ld.x * 400, ld.y * 400, sz + ld.z * 400);
      this.sun.target.updateMatrixWorld(); this.sun.updateMatrixWorld();
      this._shCenter = this._shCenter || new THREE.Vector2(); this._shCenter.set(sx, sz);
      if (this._farOK) {
        this.sun.shadow.updateMatrices(this.sun);
        this.U.uDynShMat.value.copy(this.sun.shadow.matrix);
        // far city shadows: refresh when the sun has moved ~0.6° (a couple of game minutes)
        const farOn = useMoon ? 0 : smoothstep(-0.01, 0.06, e);
        this.U.uFarShOn.value = farOn;
        this._farTimer -= dt;
        if (farOn > 0 && (this._farDir.dot(this.sunDir) < 0.99995 || this._farTimer < -30) && this._farTimer <= 0) {
          this._farTimer = 1.0;
          try { this._renderFarShadow(); } catch (err) { this._farOK = false; this.U.uFarShOn.value = 0; console.warn('[world] far shadow disabled', err); }
        }
      }
    }
    // shared material uniforms
    this.U.uNight.value = night * 0.97;
    this.U.uLitFrac.value = this._litFraction(hour) * clamp(night * 1.6 - 0.1, 0, 1);
    this.U.uLitEpoch.value = Math.floor(hour * 6); // a few windows toggle every 10 game minutes
    this.U.uHour.value = hour;
    this.U.uDayOpen.value = hour >= 8 && hour < 21 ? 1 : 0;
    this.U.uLampOn.value = smoothstep(0.25, 0.75, night);
    this.U.uSkyZenith.value.copy(P.zen); this.U.uSkyHorizon.value.copy(P.hor);
    this.U.uSunDirW.value.copy(this.sunDir); this.U.uSunCol.value.copy(P.sun).multiplyScalar(e > -0.05 ? 1 : 0);
    if (this.mats) this.mats[M_SIGN].emissiveIntensity = lerp(0.15, 2.4, night);
    if (this.flareMat) {
      const F = this.flareMat.uniforms;
      F.uOpacity.value = smoothstep(0.3, 0.8, night) * 0.6; this.flarePts.visible = night > 0.3;
      const pr = G.post ? Math.min(G.renderer.getPixelRatio(), 1.25) : G.renderer.getPixelRatio();
      const H = innerHeight * pr;
      F.uScale.value = H / (2 * Math.tan(THREE.MathUtils.degToRad(G.camera.fov) / 2));
      F.uMaxPx.value = 40 * pr;
      if (G.scene.fog) { F.uFogNear.value = G.scene.fog.near * 0.5; F.uFogFar.value = G.scene.fog.far * 0.85; }
    }
    G.renderer.toneMappingExposure = lerp(lerp(1.0, 0.93, smoothstep(0.05, 0.3, e)), 1.1, night);
    if (this.waterU) {
      const W = this.waterU;
      W.uTime.value = this.U.uTime.value; W.uSunDir.value.copy(this.sunDir); W.uSunCol.value.copy(P.sun).multiplyScalar(e > -0.05 ? 1 : 0);
      W.uMoonDir.value.copy(this.moonDir); W.uZenith.value.copy(P.zen); W.uHorizon.value.copy(P.hor); W.uNight.value = night;
      W.uAmb.value.copy(P.hemiS).multiplyScalar(Math.max(P.hemiI, 0.55) * 0.75);
      W.fogColor.value.copy(P.fog); W.fogNear.value = G.scene.fog.near; W.fogFar.value = G.scene.fog.far;
    }
    if (this._bloom) {
      // subtle highlight bloom all day (sun disc, glass glints), ramping up for neon / lamps at night
      this._bloom.strength = lerp(0.14, 0.5, night) + sunset * 0.08;
      this._bloom.threshold = lerp(1.25, 0.95, night);
      this._bloom.radius = lerp(0.4, 0.45, night);
    }
    // grading: punchy daylight, extra warmth / saturation through golden hour, slightly richer neon nights
    if (this._out) { this._out.uniforms.uSat.value = lerp(1.16 + sunset * 0.06, 1.1, night); this._out.uniforms.uVig.value = lerp(0.26, 0.4, night); }
    // distance culling of small static detail (+ shadow casting only for small-detail cells near the shadow box)
    if (this.lod) {
      const cp = G.camera.position;
      const far = low ? 0.45 : 1;
      const T = low ? LOD_LO : LOD_HI;
      // fine cells cast only when their box overlaps the dynamic shadow box (+ margin for shadows falling into it)
      const sc = this._shCenter, castH = this.shExt + 22;
      // ... and are not entirely behind the camera (their shadows could not reach anything visible)
      const fw = G.camera.getWorldDirection(_v3); let fl = Math.hypot(fw.x, fw.z); const fx = fl > 1e-3 ? fw.x / fl : 0, fz = fl > 1e-3 ? fw.z / fl : 0;
      for (const l of this.lod) {
        if (l.ranges) {
          const b = l.bb;
          const dx = Math.max(b.min.x - cp.x, 0, cp.x - b.max.x), dy = Math.max(b.min.y - cp.y, 0, cp.y - b.max.y), dz = Math.max(b.min.z - cp.z, 0, cp.z - b.max.z);
          const d = Math.sqrt(dx * dx + dy * dy + dz * dz), R = l.ranges;
          let s = 0, e = 0;
          if (d < T[0]) e = R[1]; else if (d < T[1]) { s = R[0]; e = R[1]; } else if (d < T[2]) { s = R[1]; e = R[2]; }
          const vis = e > s;
          l.mesh.visible = vis; l.d = d; l.s = s; l.e = e;
          if (vis) l.mesh.geometry.setDrawRange(s, e - s);
          const ahead = Math.max(b.min.x * fx, b.max.x * fx) + Math.max(b.min.z * fz, b.max.z * fz) - (cp.x * fx + cp.z * fz) > -25;
          l.mesh.castShadow = vis && ahead && !low && !!sc && b.max.x > sc.x - castH && b.min.x < sc.x + castH && b.max.z > sc.y - castH && b.min.z < sc.y + castH;
          // tiny props (benches, bins, AC units...) only cast within ~30 m of the player
          l.shS = s;
          if (l.mesh.castShadow && s < R[0] && Math.max(b.min.x - sc.x, 0, sc.x - b.max.x, b.min.z - sc.y, sc.y - b.max.z) > 30) l.shS = R[0];
        } else l.mesh.visible = l.c.distanceTo(cp) - l.r < l.d * far;
      }
      for (const S of this.superCells) {
        let all = true, any = false;
        for (const c of S.cells) { if (c.d < T[1]) { all = false; break; } if (c.d < T[2]) any = true; }
        const on = all && any;
        S.mesh.visible = on;
        if (on) for (const c of S.cells) c.mesh.visible = false;
      }
    }
    // traffic lights
    this._tlTimer -= dt;
    if (this.tlMesh && this._tlTimer <= 0) {
      this._tlTimer = 0.2;
      const cp = G.camera.position, pk = this._tlPackAt;
      if (!pk || Math.hypot(cp.x - pk.x, cp.z - pk.z) > 20 || Math.abs(cp.y - pk.y) > 40) this._packTrafficLights(cp, low ? 200 : 330);
      const names = ['red', 'yellow', 'green'];
      let dirty = false;
      const slots = this._tlSlots;
      for (let j = 0; j < slots.length; j++) {
        const i = slots[j], t = this._tl[i];
        const st = this.trafficLightState(t.node, t.axis);
        if (this._tlState[i] === st) continue;
        this._tlState[i] = st;
        const nm = names[t.k];
        this.tlMesh.setColorAt(j, this._tlCol[nm][st === nm ? 0 : 1]);
        dirty = true;
      }
      if (dirty) this.tlMesh.instanceColor.needsUpdate = true;
    }
  }

  _palette(e) {
    // keys by sun elevation (sunDir.y): long warm late afternoon, saturated golden hour with cool violet shade,
    // lavender dusk haze (distant buildings stay separated), deep blue night
    const K = this._keys || (this._keys = [
      { e: -1.0, zen: '#02040e', hor: '#0c1232', fog: '#0f1532', sun: '#000000', sunI: 0, hemiS: '#4e62a4', hemiG: '#1a1824', hemiI: 0.5 },
      { e: -0.2, zen: '#050a1f', hor: '#18214c', fog: '#161e42', sun: '#000000', sunI: 0, hemiS: '#5266a6', hemiG: '#1c1a26', hemiI: 0.5 },
      { e: -0.07, zen: '#1c235a', hor: '#6e3f7c', fog: '#4e4072', sun: '#ff5a3a', sunI: 0, hemiS: '#7466b0', hemiG: '#2a2036', hemiI: 0.7 },
      { e: 0.0, zen: '#34428a', hor: '#ff8550', fog: '#c08e8a', sun: '#ff7a34', sunI: 1.6, hemiS: '#a68cc0', hemiG: '#6a4840', hemiI: 1.3 },
      { e: 0.08, zen: '#3a5fae', hor: '#ffa862', fog: '#d4aa98', sun: '#ff9845', sunI: 2.75, hemiS: '#b0aad6', hemiG: '#7a5a44', hemiI: 1.1 },
      { e: 0.2, zen: '#3474c9', hor: '#ffd096', fog: '#d6c6b8', sun: '#ffc27a', sunI: 3.3, hemiS: '#a4c0ee', hemiG: '#86704e', hemiI: 0.95 },
      { e: 0.35, zen: '#2c72cf', hor: '#cfe3ee', fog: '#c0d6e6', sun: '#ffe2ae', sunI: 3.55, hemiS: '#9cc0f6', hemiG: '#8e7856', hemiI: 0.76 },
      { e: 0.5, zen: '#236bcc', hor: '#afd5f2', fog: '#b1d1ec', sun: '#fff0d4', sunI: 3.7, hemiS: '#98c0fc', hemiG: '#907c5a', hemiI: 0.64 },
      { e: 1.0, zen: '#1a5ec6', hor: '#9dccf2', fog: '#a9cdec', sun: '#fff6e6', sunI: 3.8, hemiS: '#98c0fc', hemiG: '#907c5a', hemiI: 0.62 },
    ].map((k) => ({ ...k, zen: new THREE.Color(k.zen), hor: new THREE.Color(k.hor), fog: new THREE.Color(k.fog), sun: new THREE.Color(k.sun), hemiS: new THREE.Color(k.hemiS), hemiG: new THREE.Color(k.hemiG) })));
    const out = this._pal || (this._pal = { zen: new THREE.Color(), hor: new THREE.Color(), fog: new THREE.Color(), sun: new THREE.Color(), hemiS: new THREE.Color(), hemiG: new THREE.Color(), sunI: 0, hemiI: 0 });
    let i = 0; while (i < K.length - 2 && e > K[i + 1].e) i++;
    const A = K[i], B = K[i + 1];
    const t = smoothstep(A.e, B.e, e);
    for (const k of ['zen', 'hor', 'fog', 'sun', 'hemiS', 'hemiG']) out[k].copy(A[k]).lerp(B[k], t);
    out.sunI = lerp(A.sunI, B.sunI, t); out.hemiI = lerp(A.hemiI, B.hemiI, t);
    return out;
  }
}
const _tmpC = new THREE.Color();
const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3();
let _m4 = null;
