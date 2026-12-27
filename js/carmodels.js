// SOL ROJO — Puerto Palmera. Car model builders (pure builder module: no G, no game state, no side effects).
// Imported by vehicles.js (allowed: see DESIGN-V2.md "Imports"). Everything here returns geometry / textures / metadata.
//
// buildModel(key) -> meta {
//   parts: { body, glass, trim, head, tail, rev, decal, sign, sirenR, sirenB }  BufferGeometry[]: the FAR shapes with one part per
//     lamp, what vehicles.js has always read (every key exists, unused ones are empty arrays);
//   lod: { near: { body, glass, trim, inner, lights, decal, sign }, far: { body, glass, trim, lights, decal, sign } };
//     near 7-9k triangles (bike 3.5k), far 1.0-1.3k (bike 0.5k). Same silhouette, same curves.
//     `inner` = simple seats, dash, headliner (draw it with the trim material). HIDE `inner` AND `glass` of the player's own car while
//     the detailed cabin is shown. Bodies are hollow: there is a hole under the windows and the roof is a single skin.
//     `lights` = all lamps in one geometry; attribute aLight (float) is LIGHT_IDS[name]. patchLights(material) switches them per
//     instance through two instanced attributes: aLitA vec4 (head, tail, rev, indL) and aLitB vec3 (indR, sirenR, sirenB).
//   L, W, H, wheels [{ x, z, r, w, steer, rear }], seat, pass, rearPass?, headPos, tailPos, engine, indF, indR, wb, rimColor,
//   occScale, bike?,
//   wheelStyle: key of buildWheelGeos().styles; eye: [x, y, z] driver's eye (body space, metres);
//   wheelPos: { x, y, z, r, tilt } steering wheel rim centre, hands at angle a: x + cos(a) r, y + sin(a) r cos(tilt), z + sin(a) r sin(tilt)
//     (bike: the grips are at x +-r, a = 0 and PI) }
// buildCabin(key, opts { env, color }) -> { group, wheel, needles { speed, rpm }, setGauges(v01, r01), setSteer(angle), setRadio(text),
//   setNight(k), setEnv(texture, k), maxKmh, maxRpm, materials, eye, dispose() }: 6 draws, 5-6k triangles (bike 1.7k), to be placed with
//   group.matrix = v.bodyMatrix. The wheel turns about its own z (+z rotation = to the right); needles likewise, from
//   needle.userData.zero over needle.userData.span.
// buildWheelGeos() -> { tyre, rim, tyreLo, rimLo, caliper, styles }: unit radius and width, outer face +X.
import * as THREE from 'three';
import { ENGINES, engineGeometry } from './engines.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { canvasTexture, clamp, lerp, smoothstep, TAU } from './util.js';

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YXZ');
const _v = new THREE.Vector3();
const _c = new THREE.Color();
const _zAxis = new THREE.Vector3(0, 0, 1);

// ----------------------------------------------------------------------------- geometry helpers
// every part geometry: non-indexed, attributes position/normal/color (+uv for textured parts)
export function prepColor(g, hex) {
  if (g.index) g = g.toNonIndexed();
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
  if (!g.attributes.normal) g.computeVertexNormals();
  const n = g.attributes.position.count, arr = new Float32Array(n * 3);
  _c.set(hex);
  for (let i = 0; i < n; i++) { arr[i * 3] = _c.r; arr[i * 3 + 1] = _c.g; arr[i * 3 + 2] = _c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return g;
}
function prepUV(g, rect) { // rect [u0, v0, u1, v1] in atlas (v measured from the top of the canvas)
  if (g.index) g = g.toNonIndexed();
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) {
    const u = uv.getX(i), v = uv.getY(i);
    uv.setXY(i, rect[0] + u * (rect[2] - rect[0]), 1 - (rect[1] + (1 - v) * (rect[3] - rect[1])));
  }
  return g;
}
export function merged(list) {
  if (!list.length) return null;
  const g = mergeGeometries(list, false);
  g.computeBoundingSphere();
  return g;
}
const rotM = (rx, ry, rz) => _m.makeRotationFromEuler(_e.set(rx, ry, rz, 'YXZ'));
export function addBox(arr, cx, cy, cz, sx, sy, sz, hex, rx = 0, ry = 0, rz = 0) {
  const g = new THREE.BoxGeometry(sx, sy, sz);
  if (rx || ry || rz) g.applyMatrix4(rotM(rx, ry, rz));
  g.translate(cx, cy, cz);
  arr.push(prepColor(g, hex));
}
export function addCyl(arr, cx, cy, cz, r0, r1, len, seg, hex, rx = 0, ry = 0, rz = 0) {
  const g = new THREE.CylinderGeometry(r0, r1, len, seg);
  if (rx || ry || rz) g.applyMatrix4(rotM(rx, ry, rz));
  g.translate(cx, cy, cz);
  arr.push(prepColor(g, hex));
}
export function addSphere(arr, cx, cy, cz, r, hex, sx = 1, sy = 1, sz = 1, detail = 1) {
  const g = new THREE.IcosahedronGeometry(r, detail);
  g.scale(sx, sy, sz); g.translate(cx, cy, cz);
  arr.push(prepColor(g, hex));
}
// thin box from p0 to p1 (th = thickness across, tw = width across)
export function addBeam(arr, x0, y0, z0, x1, y1, z1, tw, th, hex) {
  _v.set(x1 - x0, y1 - y0, z1 - z0);
  const len = _v.length(); if (len < 1e-4) return;
  _v.divideScalar(len);
  const g = new THREE.BoxGeometry(tw, th, len);
  _q.setFromUnitVectors(_zAxis, _v);
  g.applyQuaternion(_q);
  g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  arr.push(prepColor(g, hex));
}
// textured quad. side: 'L' (+X normal), 'R' (−X), 'F' (+Z), 'B' (−Z), 'U' (+Y)
export function addDecal(arr, cx, cy, cz, w, h, side, rect) {
  const g = new THREE.PlaneGeometry(w, h);
  if (side === 'L') g.rotateY(Math.PI / 2);
  else if (side === 'R') g.rotateY(-Math.PI / 2);
  else if (side === 'B') g.rotateY(Math.PI);
  else if (side === 'U') g.rotateX(-Math.PI / 2);
  g.translate(cx, cy, cz);
  arr.push(prepUV(g, rect));
}
// ----------------------------------------------------------------------------- canvas textures
export function makeDecalAtlas() {
  return canvasTexture(1024, 1024, (c, W, H) => {
    c.clearRect(0, 0, W, H);
    const font = (px, w = 900) => `${w} ${px}px "Anton", "Arial Black", Impact, sans-serif`;
    const star = (x, y, r, col) => {
      c.fillStyle = col; c.beginPath();
      for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * 0.45 : r; c.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
      c.closePath(); c.fill();
    };
    // POLICE door band (0..128)
    let g = c.createLinearGradient(0, 0, 0, 128); g.addColorStop(0, '#16305e'); g.addColorStop(1, '#0c1d3d');
    c.fillStyle = g; c.fillRect(0, 8, 1024, 112);
    c.fillStyle = '#f5c542'; c.fillRect(0, 8, 1024, 7); c.fillRect(0, 113, 1024, 7);
    star(92, 64, 40, '#f5c542'); star(92, 64, 22, '#16305e');
    c.fillStyle = '#ffffff'; c.font = font(70); c.textBaseline = 'middle'; c.textAlign = 'left';
    c.fillText('POLICÍA', 160, 58);
    c.font = font(26, 700); c.fillStyle = '#cfe0ff'; c.fillText('PUERTO PALMERA · 091', 640, 60);
    // SPECIAL UNIT band (128..256)
    c.fillStyle = '#1b1d21'; c.fillRect(0, 136, 1024, 112);
    c.fillStyle = '#d7263d'; c.fillRect(0, 136, 1024, 6); c.fillRect(0, 242, 1024, 6);
    star(80, 192, 36, '#c9ced6');
    c.fillStyle = '#e9edf2'; c.font = font(58); c.fillText('UNIDAD ESPECIAL', 140, 190);
    c.font = font(24, 700); c.fillStyle = '#9aa3ad'; c.fillText('POLICÍA PUERTO PALMERA', 700, 192);
    // TAXI side stripe (256..336)
    c.fillStyle = '#111'; c.fillRect(0, 262, 1024, 68);
    for (let x = 0; x < 1024; x += 17) for (let r = 0; r < 4; r++) if (((x / 17) + r) % 2 === 0) { c.fillStyle = '#f7f7f2'; c.fillRect(x, 262 + r * 17, 17, 17); }
    c.fillStyle = '#111'; c.fillRect(300, 258, 424, 76);
    c.fillStyle = '#f4c430'; c.font = font(46); c.textAlign = 'center'; c.fillText('TAXI PALMERA', 512, 297);
    // TAXI roof sign (336..432, left half)
    g = c.createLinearGradient(0, 336, 0, 432); g.addColorStop(0, '#ffe46b'); g.addColorStop(1, '#f2b705');
    c.fillStyle = g; c.fillRect(0, 336, 512, 96);
    c.fillStyle = '#121212'; c.font = font(52); c.fillText('TAXI', 256, 372);
    c.font = font(24, 700); c.fillText('PALMERA', 256, 412);
    // licence plate (336..432, right half)
    // six different ones, 3 x 2; every model takes its own (see plateRect)
    PLATES.forEach((t, i) => {
      const x = 516 + (i % 3) * 168, y = 340 + (i / 3 | 0) * 44; c.fillStyle = '#f4f1e6'; c.fillRect(x, y, 164, 40); c.strokeStyle = '#1f6f73'; c.lineWidth = 3; c.strokeRect(x + 2, y + 2, 160, 36);
      c.fillStyle = '#1f6f73'; c.fillRect(x + 2, y + 2, 20, 36); c.fillStyle = '#f0a040'; c.beginPath(); c.arc(x + 12, y + 24, 6, Math.PI, TAU); c.fill(); c.fillStyle = '#1b1b1b'; c.font = font(27); c.fillText(t, x + 92, y + 21, 130);
    });
    // POLLO SIN FRENOS van side (432..640)
    c.fillStyle = '#ffffff'; c.fillRect(0, 432, 1024, 208);
    c.fillStyle = '#e63946'; c.beginPath(); c.moveTo(0, 600); c.bezierCurveTo(300, 540, 700, 660, 1024, 580); c.lineTo(1024, 640); c.lineTo(0, 640); c.fill();
    c.fillStyle = '#f4a261'; c.beginPath(); c.arc(130, 520, 70, 0, TAU); c.fill();
    c.fillStyle = '#e63946'; c.beginPath(); c.moveTo(105, 455); c.lineTo(120, 430 + 12); c.lineTo(135, 455); c.lineTo(150, 440); c.lineTo(160, 465); c.fill();
    c.fillStyle = '#1b1b1b'; c.beginPath(); c.arc(150, 505, 9, 0, TAU); c.fill();
    c.fillStyle = '#ffb703'; c.beginPath(); c.moveTo(195, 515); c.lineTo(230, 528); c.lineTo(195, 540); c.fill();
    c.fillStyle = '#e63946'; c.font = font(84); c.textAlign = 'left'; c.fillText('POLLO SIN FRENOS', 230, 505, 770);
    c.fillStyle = '#264653'; c.font = font(34, 700); c.fillText('¡Te lo llevamos volando! · 555-0147', 240, 570);
    // MANGO COLA truck band (640..832)
    g = c.createLinearGradient(0, 640, 1024, 832); g.addColorStop(0, '#ff9f1c'); g.addColorStop(1, '#ff4d6d');
    c.fillStyle = g; c.fillRect(0, 640, 1024, 192);
    c.fillStyle = 'rgba(255,255,255,0.18)'; for (let i = 0; i < 9; i++) { c.beginPath(); c.arc(80 + i * 120, 760 - (i % 3) * 30, 40 + (i % 4) * 12, 0, TAU); c.fill(); }
    c.fillStyle = '#2b9348'; c.beginPath(); c.ellipse(120, 720, 26, 52, 0.6, 0, TAU); c.fill();
    c.fillStyle = '#ffd166'; c.beginPath(); c.arc(105, 760, 46, 0, TAU); c.fill();
    c.fillStyle = '#ffffff'; c.font = font(104); c.fillText('MANGO COLA', 190, 735, 800);
    c.font = font(34, 700); c.fillStyle = '#fff3d6'; c.fillText('Refresca la calle · Sabor tropical', 196, 800);
    // CERVEZA FARO truck band (832..1024)
    c.fillStyle = '#0d3b66'; c.fillRect(0, 832, 1024, 192);
    c.fillStyle = '#f4d35e'; c.fillRect(0, 840, 1024, 8); c.fillRect(0, 1008, 1024, 8);
    c.fillStyle = '#f4d35e'; c.beginPath(); c.moveTo(70, 990); c.lineTo(100, 880); c.lineTo(130, 990); c.fill();
    c.fillStyle = '#ee964b'; c.fillRect(88, 868, 24, 18);
    c.fillStyle = 'rgba(244,211,94,0.25)'; c.beginPath(); c.moveTo(100, 877); c.lineTo(260, 850); c.lineTo(260, 905); c.fill();
    c.fillStyle = '#faf0ca'; c.font = font(100); c.fillText('CERVEZA FARO', 180, 925, 810);
    c.font = font(32, 700); c.fillStyle = '#f4d35e'; c.fillText('La luz de Puerto Palmera desde 1952', 186, 985);
  }, { mipmaps: true });
}
const R_POLICE = [0, 8 / 1024, 1, 120 / 1024];
const R_SPECIAL = [0, 136 / 1024, 1, 248 / 1024];
const R_TAXI = [0, 258 / 1024, 1, 334 / 1024];
const R_SIGN = [0, 336 / 1024, 0.5, 432 / 1024];
const PLATES = ['PP 4172 K', 'PP 0968 M', 'PP 2751 B', 'PP 6340 T', 'PP 8815 L', 'PP 1296 V'];
let R_PLATE = null; // plate of the model being built
const plateRect = (key) => { const i = MODEL_KEYS.indexOf(key) * 5 % PLATES.length, x = 516 + (i % 3) * 168, y = 340 + (i / 3 | 0) * 44; return [(x + 1) / 1024, (y + 1) / 1024, (x + 163) / 1024, (y + 39) / 1024]; };
const R_POLLO = [0, 432 / 1024, 1, 640 / 1024];
const R_MANGO = [0, 640 / 1024, 1, 832 / 1024];
const R_FARO = [0, 832 / 1024, 1, 1024 / 1024];

export function makeEnvTexture() {
  return canvasTexture(512, 256, (c, W, H) => {
    const g = c.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#3f78c9'); g.addColorStop(0.36, '#9cc6ea'); g.addColorStop(0.49, '#f3efe6');
    g.addColorStop(0.52, '#9a948a'); g.addColorStop(0.7, '#57534d'); g.addColorStop(1, '#2a2826');
    c.fillStyle = g; c.fillRect(0, 0, W, H);
    // skyline silhouettes near the horizon for some reflection detail
    let x = 0, s = 7;
    while (x < W) {
      const r = (Math.sin(s * 12.9898) * 43758.5453) % 1, w = 10 + Math.abs(r) * 26, h = 8 + Math.abs((r * 7.3) % 1) * 34;
      c.fillStyle = `rgba(${60 + (s * 13) % 40},${70 + (s * 7) % 40},${86 + (s * 5) % 30},0.85)`;
      c.fillRect(x, H * 0.5 - h, w, h);
      x += w + 2; s++;
    }
    // sun glint
    const sg = c.createRadialGradient(W * 0.3, H * 0.22, 2, W * 0.3, H * 0.22, 40);
    sg.addColorStop(0, 'rgba(255,255,240,1)'); sg.addColorStop(1, 'rgba(255,255,240,0)');
    c.fillStyle = sg; c.fillRect(0, 0, W, H);
    // a few soft clouds
    c.fillStyle = 'rgba(255,255,255,0.35)';
    for (let i = 0; i < 14; i++) { c.beginPath(); c.ellipse((i * 97) % W, 30 + (i * 37) % 70, 30 + (i % 4) * 10, 8, 0, 0, TAU); c.fill(); }
  }, { mipmaps: false });
}
export function makePuffTexture(soft) {
  return canvasTexture(64, 64, (c, W, H) => {
    const g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
    if (soft) { g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.35, 'rgba(255,240,200,0.8)'); g.addColorStop(1, 'rgba(255,255,255,0)'); }
    else { g.addColorStop(0, 'rgba(255,255,255,0.95)'); g.addColorStop(0.55, 'rgba(255,255,255,0.55)'); g.addColorStop(1, 'rgba(255,255,255,0)'); }
    c.fillStyle = g; c.fillRect(0, 0, W, H);
    if (!soft) { // lumpy smoke
      for (let i = 0; i < 12; i++) {
        const a = i * 2.39, r = 8 + (i % 3) * 5, x = 32 + Math.cos(a) * r, y = 32 + Math.sin(a) * r;
        const g2 = c.createRadialGradient(x, y, 0, x, y, 12);
        g2.addColorStop(0, 'rgba(255,255,255,0.35)'); g2.addColorStop(1, 'rgba(255,255,255,0)');
        c.fillStyle = g2; c.fillRect(0, 0, W, H);
      }
    }
  }, { mipmaps: false, srgb: false });
}
export function makeRadialTexture(inner, outer, sx = 1) {
  return canvasTexture(128, 128, (c, W, H) => {
    c.save(); c.translate(64, 64); c.scale(sx, 1);
    const g = c.createRadialGradient(0, 0, 0, 0, 0, 64);
    g.addColorStop(0, inner); g.addColorStop(0.5, inner.replace(/[\d.]+\)$/, (m) => (parseFloat(m) * 0.45).toFixed(3) + ')')); g.addColorStop(1, outer);
    c.fillStyle = g; c.fillRect(-64 / sx, -64, 128 / sx, 128);
    c.restore();
  }, { mipmaps: true });
}

// ----------------------------------------------------------------------------- parametric bodywork
// One set of curves per car (CAR_SPECS) defines the surfaces; the near model, the far model and the cabin all sample
// the same functions, so silhouettes never pop and the windows line up from inside.
const TRIM = '#141518', CHROME = '#d5dade', PLASTIC = '#1d1f22', GAP = '#050506', WELL = '#08080a', INK = '#0b0c0e', AMBER = '#ff9a1f';

// monotone cubic through [[x, y], ...] (x ascending): smooth, never overshoots, clamps outside
function pchip(p) {
  const n = p.length, h = [], d = [], m = new Array(n).fill(0);
  for (let i = 0; i < n - 1; i++) { h[i] = p[i + 1][0] - p[i][0]; d[i] = (p[i + 1][1] - p[i][1]) / h[i]; }
  for (let i = 1; i < n - 1; i++) if (d[i - 1] * d[i] > 0) { const a = 2 * h[i] + h[i - 1], b = h[i] + 2 * h[i - 1]; m[i] = (a + b) / (a / d[i - 1] + b / d[i]); }
  if (n > 1) { m[0] = d[0]; m[n - 1] = d[n - 2]; }
  return (x) => {
    if (x <= p[0][0]) return p[0][1];
    if (x >= p[n - 1][0]) return p[n - 1][1];
    let i = 0; while (x > p[i + 1][0]) i++;
    const t = (x - p[i][0]) / h[i], t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * p[i][1] + (t3 - 2 * t2 + t) * h[i] * m[i] + (3 * t2 - 2 * t3) * p[i + 1][1] + (t3 - t2) * h[i] * m[i + 1];
  };
}
const rgb = (hex) => { _c.set(hex); return [_c.r, _c.g, _c.b]; };
const cross = (a, b, c) => [(b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]), (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]), (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])];
const norm = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };

// triangle soup with colours; everything built on the left half can be mirrored
class Soup {
  constructor() { this.p = []; this.n = []; this.c = []; }
  tri(a, b, c, na, nb, nc, ca, cb, cc) { this.p.push(...a, ...b, ...c); this.n.push(...na, ...nb, ...nc); this.c.push(...ca, ...(cb || ca), ...(cc || ca)); }
  flat(a, b, c, d, col) { // quad a b c d counter-clockwise seen from outside
    const n = norm(cross(a, b, c)); this.tri(a, b, c, n, n, n, col); if (d) this.tri(a, c, d, n, n, n, col);
  }
  mirror(from = 0) {
    const e = this.p.length;
    for (let i = from; i < e; i += 9) for (const k of [0, 6, 3]) {
      this.p.push(-this.p[i + k], this.p[i + k + 1], this.p[i + k + 2]);
      this.n.push(-this.n[i + k], this.n[i + k + 1], this.n[i + k + 2]);
      this.c.push(this.c[i + k], this.c[i + k + 1], this.c[i + k + 2]);
    }
  }
  get mark() { return this.p.length; }
  // smooth grid: pts[i][j], quads (i,j) (i+1,j) (i+1,j+1) (i,j+1); opt.col(i, j) -> rgb or null (hole), opt.ao(p) -> multiplier
  grid(pts, opt = {}) {
    const ni = pts.length, nj = pts[0].length, N = pts.map((r) => r.map(() => [0, 0, 0])), s = opt.flip ? -1 : 1, weld = new Map();
    const area2 = 1e-9;
    for (let i = 0; i < ni - 1; i++) for (let j = 0; j < nj - 1; j++) {
      const q = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]];
      for (const t of [[0, 1, 2], [0, 2, 3]]) {
        const [a, b, c] = t.map((k) => pts[q[k][0]][q[k][1]]), n = cross(a, b, c);
        if (n[0] * n[0] + n[1] * n[1] + n[2] * n[2] < area2 * 1e-2) continue;
        for (const k of t) { const v = N[q[k][0]][q[k][1]]; v[0] += n[0] * s; v[1] += n[1] * s; v[2] += n[2] * s; }
      }
    }
    // weld normals of coincident points (arch columns, pinched rows)
    const key = (p) => Math.round(p[0] * 2e3) + ',' + Math.round(p[1] * 2e3) + ',' + Math.round(p[2] * 2e3);
    for (let i = 0; i < ni; i++) for (let j = 0; j < nj; j++) { const k = key(pts[i][j]), n = N[i][j]; let w = weld.get(k); if (!w) weld.set(k, w = []); w.push(n); }
    for (const w of weld.values()) if (w.length > 1) {
      const src = w.map((n) => norm(n)), raw = w.map((n) => n.slice());
      w.forEach((n, a) => { n[0] = n[1] = n[2] = 0; raw.forEach((r, b) => { if (src[a][0] * src[b][0] + src[a][1] * src[b][1] + src[a][2] * src[b][2] > 0.5 || !Math.hypot(...raw[a])) { n[0] += r[0]; n[1] += r[1]; n[2] += r[2]; } }); });
    }
    for (let i = 0; i < ni; i++) for (let j = 0; j < nj; j++) { if (opt.sym && Math.abs(pts[i][j][0]) < 1e-4) N[i][j][0] = 0; N[i][j] = norm(N[i][j]); }
    const white = opt.hex ? rgb(opt.hex) : [1, 1, 1];
    for (let i = 0; i < ni - 1; i++) for (let j = 0; j < nj - 1; j++) {
      const c = opt.col ? opt.col(i, j) : white; if (!c) continue;
      const q = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]];
      for (const t of s > 0 ? [[0, 1, 2], [0, 2, 3]] : [[0, 2, 1], [0, 3, 2]]) {
        const P3 = t.map((k) => pts[q[k][0]][q[k][1]]), n = cross(P3[0], P3[1], P3[2]);
        if (n[0] * n[0] + n[1] * n[1] + n[2] * n[2] < area2) continue;
        const cc = opt.ao ? P3.map((p) => { const a = opt.ao(p); return [c[0] * a, c[1] * a, c[2] * a]; }) : [c, c, c];
        this.tri(...P3, ...t.map((k) => N[q[k][0]][q[k][1]]), ...cc);
      }
    }
  }
  add(geo) { // a prepColor geometry
    const g = geo.attributes; for (const [k, a] of [['p', 'position'], ['n', 'normal'], ['c', 'color']]) for (const x of g[a].array) this[k].push(x);
  }
  addAll(list) { for (const g of list) this.add(g); }
  geo() {
    const g = new THREE.BufferGeometry();
    for (const [k, a] of [['p', 'position'], ['n', 'normal'], ['c', 'color']]) g.setAttribute(a, new THREE.Float32BufferAttribute(this[k], 3));
    return g;
  }
}
const _box = [];
const viaList = (fn) => (soup, ...a) => { _box.length = 0; fn(_box, ...a); soup.addAll(_box); };
const sBox = viaList(addBox), sCyl = viaList(addCyl), sBall = viaList(addSphere), sBeam = viaList(addBeam);
// both sides at once
const sBox2 = (s, x, ...a) => { const m = s.mark; sBox(s, x, ...a); s.mirror(m); };
// round tube along a list of points
function sTube(soup, pts, r, seg, hex, closed = false) {
  const n = pts.length, rings = [], col = hex;
  let up = [0, 1, 0];
  for (let i = 0; i < n; i++) {
    const a = pts[closed ? (i - 1 + n) % n : Math.max(0, i - 1)], b = pts[closed ? (i + 1) % n : Math.min(n - 1, i + 1)];
    const t = norm([b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
    if (i === 0) up = Math.abs(t[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    const s1 = norm(cross([0, 0, 0], t, up)), u1 = norm(cross([0, 0, 0], s1, t)); up = u1;
    const rr = typeof r === 'function' ? r(i / (n - 1)) : r, ring = [];
    for (let k = 0; k <= seg; k++) { const w = (k / seg) * TAU, c = Math.cos(w) * rr, s = Math.sin(w) * rr; ring.push([pts[i][0] + s1[0] * c + u1[0] * s, pts[i][1] + s1[1] * c + u1[1] * s, pts[i][2] + s1[2] * c + u1[2] * s]); }
    rings.push(ring);
  }
  if (closed) rings.push(rings[0].map((p) => p.slice()));
  soup.grid(rings, { hex: col, flip: true });
}
// box with rounded edges in the x-y section, extruded along z (cheap: 8-sided section)
function sPill(soup, cx, cy, cz, sx, sy, sz, r, hex, rx = 0, ry = 0, rz = 0) {
  if (Math.max(sx, sy, sz) < 0.075 || Math.min(sx, sy) < 0.013) { sBox(soup, cx, cy, cz, sx, sy, sz, hex, rx, ry, rz); return; } // too small to read as rounded
  const sh = new THREE.Shape(), a = sx / 2, b = sy / 2; r = Math.min(r, a * 0.98, b * 0.98);
  sh.moveTo(-a + r, -b); sh.lineTo(a - r, -b); sh.lineTo(a, -b + r); sh.lineTo(a, b - r); sh.lineTo(a - r, b); sh.lineTo(-a + r, b); sh.lineTo(-a, b - r); sh.lineTo(-a, -b + r); sh.closePath();
  const bv = Math.min(r * 0.6, sz * 0.3), flat = bv < 0.006, g = new THREE.ExtrudeGeometry(sh, flat ? { depth: sz, bevelEnabled: false, curveSegments: 1 } : { depth: sz - 2 * bv, bevelEnabled: true, bevelThickness: bv, bevelSize: bv, bevelOffset: -bv, bevelSegments: 1, curveSegments: 1 });
  g.translate(0, 0, -(flat ? sz : sz - 2 * bv) / 2);
  if (rx || ry || rz) g.applyMatrix4(rotM(rx, ry, rz));
  g.translate(cx, cy, cz); soup.add(prepColor(g, hex));
}

// ---- lower body: plan outline (superellipse nose and tail), section curve, shoulder line, arches
class Shell {
  constructor(s) {
    this.s = s;
    const { W, wb, ax, wr } = s;
    this.zF = ax + wb / 2; this.zR = ax - wb / 2;
    this.arches = (s.arches || [this.zR, this.zF]).map((z) => ({ z, y: wr + 0.025, r: wr + (s.gap ?? 0.065) }));
    this.cF = s.cF; this.cR = s.cR;                       // where the corners begin
    this.nose = pchip(s.nose); this.tail = pchip(s.tail); // y -> z at the centre line
    this.plan = pchip(s.plan); this.sec = pchip(s.sec);
    this.edge = pchip(s.edge); this.crown = pchip(s.crown); this.low = pchip(s.low || [[-9, s.clr], [9, s.clr]]);
    this.r = s.r ?? 0.05; this.nF = s.nF || 4; this.nR = s.nR || 5; this.hw = W / 2;
    this.yF = this.edge(this.cF); this.yR = this.edge(this.cR);
    this.flare = s.flare ?? 0.02; this.flareW = s.flareW ?? 0.16;
    { const c = this.crown, a = this.P(0, this.top(0), this.r)[2], b = this.P(3, this.top(3), this.r)[2]; this.crown = (z) => c(z) * smoothstep(-0.004, 0.13, a - z) * smoothstep(-0.004, 0.13, z - b); } // flat where the top runs out, or the nose creases
  }
  sideX(z, y, d = 0) {
    const lo = this.low(z), hi = this.edge(z) - this.r, v = clamp01((y - lo) / Math.max(0.05, hi - lo));
    let x = this.hw * this.plan(z) * this.sec(v);
    if (this.flare) for (const a of this.arches) {
      const k = 1 - smoothstep(0, this.flareW, Math.hypot(z - a.z, y - a.y) - a.r);
      if (k > 0) x += this.flare * k * (1 - smoothstep(this.cF - 0.12, this.cF, z)) * smoothstep(this.cR, this.cR + 0.12, z) * (1 - smoothstep(hi - 0.12, hi + 0.02, y));
    }
    return x - d;
  }
  // u: 0 front centre .. 1 front corner end .. 2 rear corner start .. 3 rear centre (left half, +X)
  P(u, y, d = 0) {
    if (u >= 1 && u <= 2) { const z = this.cF + (this.cR - this.cF) * (u - 1); return [this.sideX(z, y, d), y, z]; }
    const f = u < 1, a = (f ? 1 - u : u - 2) * Math.PI / 2, n = f ? this.nF : this.nR, c = Math.cos(a), s = Math.sin(a);
    const k = Math.pow(Math.pow(Math.max(c, 0), n) + Math.pow(Math.max(s, 0), n), -1 / n), z0 = f ? this.cF : this.cR;
    const zE = f ? this.nose(y) - d : this.tail(y) + d;
    return [Math.max(0, (this.sideX(z0, y, 0) - d) * c * k), y, z0 + (zE - z0) * s * k];
  }
  uz(z) { return 1 + (this.cF - z) / (this.cF - this.cR); }
  top(u) { // height of the shoulder edge in this column
    if (u >= 1 && u <= 2) return this.edge(this.cF + (this.cR - this.cF) * (u - 1));
    let y = u < 1 ? this.yF : this.yR;
    for (let i = 0; i < 14; i++) y += (this.edge(this.P(u, y, this.r)[2]) - y) * 0.45; // damped: a steep nose would make it swing
    return y;
  }
  ux(x, y, front = true) { // u whose surface point has this x (front or rear face)
    let a = front ? 0 : 3, b = front ? 1 : 2;
    for (let i = 0; i < 22; i++) { const m = (a + b) / 2; if (this.P(m, y)[0] < x) a = m; else b = m; }
    return (a + b) / 2;
  }
  uzAny(z, y) { // u for a z anywhere, corners included
    if (z <= this.cF && z >= this.cR) return this.uz(z);
    let a = z > this.cF ? 0 : 3, b = z > this.cF ? 1 : 2;
    for (let i = 0; i < 22; i++) { const m = (a + b) / 2, q = this.P(m, y)[2]; if (z > this.cF ? q > z : q < z) a = m; else b = m; }
    return (a + b) / 2;
  }
  nrm(u, y) { // outward surface normal
    const e = 0.004, a = this.P(Math.max(0, u - e), y), b = this.P(Math.min(3, u + e), y), c = this.P(u, y - 0.01), d = this.P(u, y + 0.01);
    return norm(cross([0, 0, 0], [b[0] - a[0], b[1] - a[1], b[2] - a[2]], [d[0] - c[0], d[1] - c[1], d[2] - c[2]]));
  }
  // bonnet / boot surface height
  topY(z, x) {
    const zz = Math.max(this.cR, Math.min(this.cF, z)), xe = this.sideX(zz, this.edge(zz) - this.r) - this.r;
    return this.edge(z) + this.crown(z) * (1 - Math.pow(Math.min(1, Math.abs(x) / xe), 2.6));
  }
  inArch(z) { return this.arches.find((a) => Math.abs(z - a.z) < a.r - 1e-5) || null; }
  archY(a, z) { return a.y + Math.sqrt(Math.max(0, a.r * a.r - (z - a.z) ** 2)); }
}
const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);

// strip that follows the body: pts [[u, y], ...], width w, lifted by off
function seam(soup, sh, pts, w, hex, off = 0.0022, mirror = true) {
  { const o = [pts[0]]; for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i], n = Math.min(12, Math.ceil(Math.abs(b[0] - a[0]) / (b[0] > 1 && b[0] < 2 && a[0] > 1 && a[0] < 2 ? 0.3 : 0.07))) || 1; for (let k = 1; k <= n; k++) o.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]); } pts = o; }
  const m = soup.mark, col = rgb(hex), P = pts.map(([u, y]) => sh.P(u, y, -off)), N = pts.map(([u, y]) => sh.nrm(u, y));
  const L = [], R = [];
  for (let i = 0; i < P.length; i++) {
    const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)], t = norm([b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
    const s = norm(cross([0, 0, 0], N[i], t));
    L.push([P[i][0] + s[0] * w / 2, P[i][1] + s[1] * w / 2, P[i][2] + s[2] * w / 2]); R.push([P[i][0] - s[0] * w / 2, P[i][1] - s[1] * w / 2, P[i][2] - s[2] * w / 2]);
  }
  for (let i = 0; i < P.length - 1; i++) { soup.tri(R[i], R[i + 1], L[i + 1], N[i], N[i + 1], N[i + 1], col); soup.tri(R[i], L[i + 1], L[i], N[i], N[i + 1], N[i], col); }
  if (mirror) soup.mirror(m);
}
const seamZ = (soup, sh, pts, w, hex, off, mirror) => seam(soup, sh, pts.map(([z, y]) => [sh.uzAny(z, y), y]), w, hex, off, mirror);
// patch that follows the body between two heights (functions of u or numbers)
function patch(soup, sh, u0, u1, yA, yB, d, nu, nv, hex, mirror = true, ao) {
  const m = soup.mark, f = (y, u) => (typeof y === 'function' ? y(u) : y), pts = [];
  for (let i = 0; i <= nu; i++) { const u = u0 + (u1 - u0) * i / nu, a = f(yA, u), b = f(yB, u), c = []; for (let j = 0; j <= nv; j++) c.push(sh.P(u, a + (b - a) * j / nv, d)); pts.push(c); }
  soup.grid(pts, { hex, ao });
  if (mirror) soup.mirror(m);
}
// half width of the car at any height (flank or greenhouse)
const bodyX = (sh, cab, z, y) => (cab && y > cab.yb(z) ? cab.hw(z, y) : sh.sideX(z, y));
// textured patch on the flank (whole length), for liveries. side +1 left, -1 right
function flankDecal(arr, sh, z0, z1, y0, y1, rect, side, nz = 14, cab = null) {
  const g = new THREE.PlaneGeometry(1, 1, nz, 4), p = g.attributes.position; if (z0 < z1) [z0, z1] = [z1, z0];
  for (let i = 0; i < p.count; i++) { // reads left to right from outside: front to rear on the left flank
    const s = p.getX(i) + 0.5, t = p.getY(i) + 0.5, z = side > 0 ? z0 + (z1 - z0) * s : z1 + (z0 - z1) * s, y = y0 + (y1 - y0) * t;
    p.setXYZ(i, side * (bodyX(sh, cab, z, y) + (nz > 8 ? 0.011 : 0.026)), y, z);
  }
  g.computeVertexNormals(); arr.push(prepUV(g, rect));
}

// ---- greenhouse: side contour A (windscreen base) B (roof front) C (roof rear) D (rear glass base)
class Cabin {
  constructor(sh, c) {
    this.sh = sh; this.c = c;
    this.A = [c.A[0], sh.edge(c.A[0]) - 0.012]; this.D = [c.D[0], sh.edge(c.D[0]) - 0.012]; this.B = c.B; this.C = c.C;
    this.yR = Math.max(c.B[1], c.C[1]) + (c.arch ?? 0.03);
    this.ins = c.ins ?? 0.015;
    const zs = Math.max(sh.cR, this.D[0]);
    this.xD = sh.sideX(zs, sh.edge(zs) - sh.r) - sh.r - this.ins;
    this.bowF = c.bowF ?? 0.16; this.bowR = c.bowR ?? 0.12; this.cr = c.crown ?? 0.035;
  }
  yb(z) { return this.sh.edge(z) - 0.012; }
  xb(z) { const { sh } = this; return z < sh.cR ? this.xD : sh.sideX(Math.min(z, sh.cF), sh.edge(z) - sh.r) - sh.r - this.ins; }
  xr(z) { const c = this.c, k = (z - this.C[0]) / (this.B[0] - this.C[0]); return c.w1 * this.sh.hw * (1 - 0.05 * Math.max(0, k - 0.6) - (c.roofTaper ?? 0.05) * Math.max(0, 0.6 - k)); }
  hw(z, y) { const b = this.yb(z), h = clamp01((y - b) / (this.yR - b)); return this.xb(z) + (this.xr(z) - this.xb(z)) * Math.pow(h, this.c.tum ?? 1.25); }
  // [{z, y, s: 0 screen | 1 roof | 2 rear, f}] from A to D
  contour(hi) {
    const c = this.c, line = (a, b, bulge, n) => { const o = [], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy); for (let i = 0; i <= n; i++) { const t = i / n, k = 4 * bulge * t * (1 - t); o.push([a[0] + dx * t + dy / l * k, a[1] + dy * t - dx / l * k]); } return o; };
    const segs = [line(this.A, this.B, c.bAB ?? 0.02, 24), line(this.B, this.C, c.arch ?? 0.03, 32), line(this.C, this.D, c.bCD ?? 0.02, 24)];
    const cut = (s, d, fromEnd) => { let L = 0; const a = fromEnd ? s.slice().reverse() : s; for (let i = 1; i < a.length; i++) { const l = Math.hypot(a[i][0] - a[i - 1][0], a[i][1] - a[i - 1][1]); if (L + l >= d) { const t = (d - L) / l, p = [a[i - 1][0] + (a[i][0] - a[i - 1][0]) * t, a[i - 1][1] + (a[i][1] - a[i - 1][1]) * t], r = [p, ...a.slice(i)]; return fromEnd ? r.reverse() : r; } L += l; } return s; };
    const rB = c.rB ?? 0.12, rC = c.rC ?? 0.14;
    const s0 = cut(segs[0], rB, true), s1 = cut(cut(segs[1], rB), rC, true), s2 = cut(segs[2], rC);
    const fr = (n) => (Array.isArray(n) ? n : Array.from({ length: n + 1 }, (_, i) => i / n)), res = (s, n) => { const L = [0]; for (let i = 1; i < s.length; i++) L.push(L[i - 1] + Math.hypot(s[i][0] - s[i - 1][0], s[i][1] - s[i - 1][1])); const T = L[L.length - 1], o = []; for (const q of fr(n)) { const d = T * q; let i = 1; while (i < s.length - 1 && L[i] < d) i++; const t = clamp01((d - L[i - 1]) / Math.max(1e-6, L[i] - L[i - 1])); o.push([s[i - 1][0] + (s[i][0] - s[i - 1][0]) * t, s[i - 1][1] + (s[i][1] - s[i - 1][1]) * t]); } return o; };
    const bez = (a, m, b, n) => { const o = []; for (let i = 1; i < n; i++) { const t = i / n, u = 1 - t; o.push([u * u * a[0] + 2 * u * t * m[0] + t * t * b[0], u * u * a[1] + 2 * u * t * m[1] + t * t * b[1]]); } return o; };
    const a = res(s0, hi ? 5 : 1), b = res(s1, hi ? 7 : 2), nR = hi ? 5 : !c.noRear && c.rg0 > 0 && c.rg0 < 1 ? [0, c.rg0, c.rg1 ?? 1, 1] : 1, d = res(s2, nR), nb = hi ? 4 : 2;
    const out = [], put = (l, s) => l.forEach(([z, y], i) => out.push({ z, y, s, f: l.length > 1 ? i / (l.length - 1) : 0.5 }));
    put(a, 0); put(bez(a[a.length - 1], this.B, b[0], nb), 1); put(b, 1); put(bez(b[b.length - 1], this.C, d[0], nb), 1); d.forEach(([z, y], i) => out.push({ z, y, s: 2, f: fr(nR)[i] }));
    return out;
  }
  // point of the screen / roof / rear strip at contour sample k, lateral q in -1..1
  T(k, q, off = 0) {
    const w = 1 - q * q, crownW = clamp01((k.y - this.yb(k.z)) / Math.max(0.05, this.yR - this.yb(k.z)));
    let z = k.z, y = k.y - off; const x = q * (this.hw(k.z, k.y) - off);
    const zm = (this.B[0] + this.C[0]) / 2;
    if (z > zm) z += this.bowF * w * lerp(0.35, 1, 1 - crownW) * smoothstep(zm, this.B[0], z); else z -= this.bowR * w * lerp(0.4, 1, 1 - crownW) * smoothstep(zm, this.C[0], z);
    y += this.cr * (1 - Math.pow(Math.abs(q), 2.6)) * crownW;
    if (crownW < 0.35) y += (this.sh.topY(z, x) - 0.012 - this.yb(k.z)) * (1 - crownW / 0.35);
    return [x, y, z];
  }
}

// polygon helpers in the side view (z, y)
function inset(poly, w) { // open polyline contour from A to D, moved inwards (down / towards the cabin) by w(k)
  return poly.map((k, i) => { const a = poly[Math.max(0, i - 1)], b = poly[Math.min(poly.length - 1, i + 1)], dz = b.z - a.z, dy = b.y - a.y, l = Math.hypot(dz, dy) || 1, d = w(k); return { z: k.z - (dy / l) * d, y: k.y + (dz / l) * d, s: k.s }; });
}
function roundPoly(p, r, n = 3) {
  const o = [];
  for (let i = 0; i < p.length; i++) {
    const a = p[(i - 1 + p.length) % p.length], b = p[i], c = p[(i + 1) % p.length];
    const u = [a[0] - b[0], a[1] - b[1]], v = [c[0] - b[0], c[1] - b[1]], lu = Math.hypot(...u), lv = Math.hypot(...v), cs = (u[0] * v[0] + u[1] * v[1]) / (lu * lv || 1);
    if (cs < -0.85) { o.push(b); continue; }
    const d = Math.min(r, lu * 0.45, lv * 0.45), A = [b[0] + u[0] / lu * d, b[1] + u[1] / lu * d], C = [b[0] + v[0] / lv * d, b[1] + v[1] / lv * d];
    for (let k = 0; k <= n; k++) { const t = k / n, s = 1 - t; o.push([s * s * A[0] + 2 * s * t * b[0] + t * t * C[0], s * s * A[1] + 2 * s * t * b[1] + t * t * C[1]]); }
  }
  return o;
}
function offsetPoly(p, d) { // closed polygon grown by d
  let A = 0; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; A += a[0] * b[1] - b[0] * a[1]; }
  const s = A > 0 ? 1 : -1;
  return p.map((b, i) => { const a = p[(i - 1 + p.length) % p.length], c = p[(i + 1) % p.length], t = [c[0] - a[0], c[1] - a[1]], l = Math.hypot(...t) || 1; return [b[0] + t[1] / l * d * s, b[1] - t[0] / l * d * s]; });
}
// flat polygon (side view) with holes laid on the greenhouse side; dir +1 faces out, -1 faces in
function sidePanel(soup, cab, poly, holes, off, hex, dir = 1, ao) {
  const V = (l) => l.map(([z, y]) => new THREE.Vector2(z, y)), c = rgb(hex);
  let P = V(poly); if (THREE.ShapeUtils.isClockWise(P)) P = P.reverse();
  const H = holes.map((h) => { const v = V(h); return THREE.ShapeUtils.isClockWise(v) ? v : v.reverse(); });
  const all = P.concat(...H), tri = THREE.ShapeUtils.triangulateShape(P, H);
  const X = all.map((v) => [cab.hw(v.x, v.y) + off, v.y, v.x]);
  const N = all.map((v) => { const e = 0.01; return norm([dir, -dir * (cab.hw(v.x, v.y + e) - cab.hw(v.x, v.y - e)) / (2 * e), -dir * (cab.hw(v.x + e, v.y) - cab.hw(v.x - e, v.y)) / (2 * e)]); });
  const C = all.map((v) => { const a = ao ? ao(v.x, v.y) : 1; return [c[0] * a, c[1] * a, c[2] * a]; });
  for (const [a, b, d] of tri) { const o = dir > 0 ? [a, d, b] : [a, b, d]; soup.tri(X[o[0]], X[o[1]], X[o[2]], N[o[0]], N[o[1]], N[o[2]], C[o[0]], C[o[1]], C[o[2]]); }
}
function ring(soup, cab, inner, outer, off, hex) { // band between two polygons with equal point count
  const c = rgb(hex), n = inner.length;
  const X = ([z, y]) => [cab.hw(z, y) + off, y, z];
  for (let i = 0; i < n; i++) { const j = (i + 1) % n, a = X(inner[i]), b = X(inner[j]), d = X(outer[j]), e = X(outer[i]); const nn = cross(a, b, d); if (nn[0] > 0) soup.flat(a, b, d, e, c); else soup.flat(a, e, d, b, c); }
}
function reveal(soup, cab, poly, off0, off1, hex) { // depth of a window opening
  const c = rgb(hex), n = poly.length; let A = 0; for (let i = 0; i < n; i++) { const a = poly[i], b = poly[(i + 1) % n]; A += a[0] * b[1] - b[0] * a[1]; }
  for (let i = 0; i < n; i++) { const a = poly[i], b = poly[(i + 1) % n], X = ([z, y], o) => [cab.hw(z, y) + o, y, z]; const q = [X(a, off0), X(b, off0), X(b, off1), X(a, off1)]; if (A < 0) q.reverse(); soup.flat(...q, c); }
}
const LIGHT_KEYS = ['head', 'tail', 'rev', 'indL', 'indR', 'sirenR', 'sirenB', 'home'];
// order of the lamps inside the merged `lights` part (attribute aLight)
export const LIGHT_IDS = { head: 0, tail: 1, rev: 2, indL: 3, indR: 4, sirenR: 5, sirenB: 6, home: 7 }; // home: windows of the motorhomes, see homeLights
const LENS = '#fff6e0', RED = '#ff2413', REDDK = '#4a0a08';

function newSoups() { const P = { decal: [], sign: [] }; for (const k of ['body', 'bodyF', 'hood', 'hoodF', 'glass', 'trim', 'inner', ...LIGHT_KEYS]) P[k] = new Soup(); return P; }
// lamp on the left half + its mirror; indicators split into indL (+X) and indR
function both(P, key, fn) {
  if (key === 'ind') { const a = new Soup(); fn(a); push(P.indL, a); a.mirror(0); const b = new Soup(); const h = a.p.length / 2; b.p = a.p.slice(h); b.n = a.n.slice(h); b.c = a.c.slice(h); push(P.indR, b); return; }
  const m = P[key].mark; fn(P[key]); P[key].mirror(m);
}
const push = (to, from) => { for (const k of ['p', 'n', 'c']) for (const x of from[k]) to[k].push(x); };
// cylinder / dome whose axis is the direction n
const _z = new THREE.Vector3(0, 1, 0);
function sDisc(soup, p, n, r0, r1, len, seg, hex) {
  // open tube plus its outer cap: the inner cap is never seen
  _q.setFromUnitVectors(_z, _v.set(...n).normalize());
  const g = new THREE.CylinderGeometry(r1, r0, len, seg, 1, true); g.applyQuaternion(_q); g.translate(...p); soup.add(prepColor(g, hex));
  if (r1 > 0) { const c = new THREE.CircleGeometry(r1, seg); c.rotateX(-Math.PI / 2); c.translate(0, len / 2, 0); c.applyQuaternion(_q); c.translate(...p); soup.add(prepColor(c, hex)); }
}
function sRing(soup, p, n, r, t, seg, hex, tseg = 5) {
  const g = new THREE.TorusGeometry(r, t, tseg, seg); g.applyQuaternion(_q.setFromUnitVectors(_zAxis, _v.set(...n).normalize())); g.translate(...p); soup.add(prepColor(g, hex));
}
function sDome(soup, p, n, r, h, seg, hex) {
  const g = new THREE.SphereGeometry(r, seg, 4, 0, TAU, 0, Math.PI / 2); g.scale(1, h / r, 1);
  const c = prepColor(g, hex), a = c.attributes.color, q = c.attributes.position; // lamps are unlit: darker rim = depth
  for (let i = 0; i < a.count; i++) { const k = 0.5 + 0.5 * smoothstep(0, 0.8, q.getY(i) / h); a.setXYZ(i, a.getX(i) * k, a.getY(i) * k, a.getZ(i) * k); }
  c.applyQuaternion(_q.setFromUnitVectors(_z, _v.set(...n).normalize())); c.translate(...p); soup.add(c);
}
const along = (p, n, d) => [p[0] + n[0] * d, p[1] + n[1] * d, p[2] + n[2] * d];

// side windows as polygons in (z, y): rail under the roof line, rear edge parallel to the rear pillar
function windowPolys(cab, con, c, n) {
  const pA = c.pA ?? 0.06, rail = c.rail ?? 0.055, pC = c.pC ?? 0.16;
  const wAt = (k) => (k.s === 0 ? pA : rail);
  // the rear edge of the last window is parallel to the rear pillar and meets the rail in a corner
  const rq = con.filter((k) => k.s === 2), r0 = rq[0], r1 = rq[rq.length - 1], rl = Math.hypot(r1.z - r0.z, r1.y - r0.y), rz = r0.z - (r1.y - r0.y) / rl * pC, ry = r0.y + (r1.z - r0.z) / rl * pC, rs = (r1.y - r0.y) / Math.min(-1e-3, r1.z - r0.z);
  const rearY = (z) => (z > rz + 0.6 ? 9 : ry + (z - rz) * rs);
  const ins = inset(con, wAt), railY = (z) => { let b = -1; for (let i = 0; i < ins.length - 1; i++) { const p = ins[i], q = ins[i + 1]; if ((z - p.z) * (z - q.z) > 0 || Math.abs(p.z - q.z) < 1e-6) continue; b = Math.max(b, p.y + (q.y - p.y) * (z - p.z) / (q.z - p.z)); } return b; };
  const topAt = (z) => Math.min(railY(z), rearY(z));
  const sill = (z) => cab.yb(z) + (c.sill ?? 0.022);
  const win = (z0, z1) => {
    const ok = (z) => topAt(z) > sill(z) + 0.035;
    const N = 60, zs = []; for (let i = 0; i <= N; i++) { const z = z0 + (z1 - z0) * i / N; if (ok(z)) zs.push(z); } if (zs.length < 3) return null;
    const a = zs[0], b = zs[zs.length - 1], keep = [a, ...ins.map((k) => k.z).filter((z) => z > a + 0.03 && z < b - 0.03).sort((x, y) => x - y), b];
    let zi = null; for (let i = 0; i < N; i++) { const z = a + (b - a) * i / N, w = a + (b - a) * (i + 1) / N; if (railY(z) > rearY(z) && railY(w) <= rearY(w)) zi = (z + w) / 2; }
    if (zi !== null && zi > a + 0.03 && zi < b - 0.03) { for (let i = keep.length - 2; i > 0; i--) if (Math.abs(keep[i] - zi) < 0.06) keep.splice(i, 1); keep.push(zi); keep.sort((x, y) => x - y); }
    const poly = keep.map((z) => [z, topAt(z)]); for (let i = 0; i <= 3; i++) { const z = b + (a - b) * i / 3; poly.push([z, sill(z)]); }
    return n ? roundPoly(poly, c.wr ?? 0.035, n) : poly;
  };
  const wins = c.windows.map(([a, b]) => win(a, b)).filter(Boolean); wins.topAt = topAt; wins.sill = sill; return wins;
}

// ---- bonnet, engine bay and hinge
// s.power = { id, at: 'front' | 'cover' | 'lid' | 'flap', k: scale, rot: turn of the engine, x, y, z: where its crank sits (worked out when missing), zb, zf: bulkhead and radiator, max, fits }
// front bonnet: the top skin is drawn forward so that its cut follows the foot of the windscreen, then opened between z0 and z1 inside q
function bonnetCut(s, sh, cab) {
  const [z1, qA, qF = qA] = s.det.hood, zA = cab.A[0], z0 = zA + 0.05, b0 = cab.bowF, b1 = s.det.hoodBow ?? 0.05, zN = sh.P(0, sh.top(0), sh.r)[2];
  const c = { z0, z1, b0, b1, X: (z) => sh.sideX(Math.min(z, sh.cF), sh.edge(z) - sh.r) - sh.r };
  c.bow = (z) => (z <= zA ? 0 : z <= c.z0 ? b0 * (z - zA) / (c.z0 - zA) : z <= c.z1 ? lerp(b0, b1, (z - c.z0) / (c.z1 - c.z0)) : b1 * clamp01((zN - z) / Math.max(1e-3, zN - c.z1)));
  c.warp = (z, q) => z + c.bow(z) * (1 - q * q); c.q = (z) => lerp(qA, qF, clamp01((z - c.z0) / (c.z1 - c.z0)));
  return c;
}
// G[i][j]: points of an opening, i = 0 at the free edge .. n at the hinge, j edge -> centre (left half). dn: into the car. rim(): its outline, hinge centre -> side -> free centre
const into = (G, i, j, g) => { // a point of the outline, moved g inside it
  const n = G.length - 1, p = G[i][j], o = p.slice(), to = (q) => { const l = Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]) || 1; for (let k = 0; k < 3; k++) o[k] += (q[k] - p[k]) / l * g; };
  if (i === 0) to(G[1][j]); if (i === n) to(G[n - 1][j]); if (j === 0) to(G[i][1]); o[0] = Math.max(0, o[0]); return o;
};
const outline = (G, f) => { const n = G.length - 1, m = G[0].length - 1, o = []; for (let j = m; j > 0; j--) o.push(f(n, j)); for (let i = n; i >= 0; i--) o.push(f(i, 0)); for (let j = 1; j <= m; j++) o.push(f(0, j)); return o; };
/** The panel over an engine: outer skin, turned-down edge, inner face with pressed ribs, felt, striker and hinge arms. o: { dn, flip, hex, ribs } */
function lidPanel(P, G, o) {
  const H = P.hood, F = P.hoodF, hm = H.mark, hf = F.mark, n = G.length - 1, m = G[0].length - 1, [, dy, dz] = o.dn, fl = !!o.flip, edge = (i, j) => i === 0 || i === n || j === 0;
  const low = (d, g) => G.map((r, i) => r.map((p, j) => { const q = edge(i, j) ? into(G, i, j, g) : p; return [q[0], q[1] + dy * d, q[2] + dz * d]; })), top = low(0, 0.004), a = low(0.017, 0.005), b = low(0.0165, 0.023), inn = low(0.0125, 0.02);
  H.grid(top, { sym: true, flip: fl, hex: o.hex }); H.grid(outline(top, (i, j) => [top[i][j], a[i][j], b[i][j]]), { sym: true, flip: !fl, hex: o.hex || '#a8a8a8' }); H.grid(inn, { sym: true, flip: !fl, hex: o.hex || '#6c6c6c' });
  // ribs and felt are laid out in (t: 0 free edge .. 1 hinge, q: share of the half width) on the inner face
  const at = (t, q, d) => { const f = clamp(t, 0, 1) * n, i = Math.min(n - 1, Math.floor(f)), w = f - i, u = (1 - clamp(q, 0, 1)) * m, j = Math.min(m - 1, Math.floor(u)), v = u - j, p = [0, 1, 2].map((e) => lerp(lerp(inn[i][j][e], inn[i + 1][j][e], w), lerp(inn[i][j + 1][e], inn[i + 1][j + 1][e], w), v)); return [p[0], p[1] + dy * d, p[2] + dz * d]; };
  const rib = (l, w) => H.grid(l.map(([t, q], i) => { const A = l[Math.max(0, i - 1)], B = l[Math.min(l.length - 1, i + 1)], dt = B[0] - A[0], dq = B[1] - A[1], e = Math.hypot(dt, dq) || 1, P1 = (h, d) => at(t - dq / e * h, q + dt / e * h, d); return [P1(-w, 0.001), P1(-w * 0.55, 0.011), P1(w * 0.55, 0.011), P1(w, 0.001)]; }), { hex: o.hex || '#7e7e7e', flip: !fl });
  for (const [l, w] of [[[[0.07, 0.02], [0.07, 0.5], [0.07, 0.92]], 0.028], [[[0.07, 0.93], [0.5, 0.93], [0.94, 0.93]], 0.03], [[[0.94, 0.92], [0.94, 0.5], [0.94, 0.02]], 0.028], [[[0.1, 0.06], [0.5, 0.45], [0.9, 0.86]], 0.026], [[[0.1, 0.86], [0.42, 0.52]], 0.024], [[[0.58, 0.36], [0.9, 0.06]], 0.024]]) rib(l, w);
  F.grid([0, 0.34, 0.67, 1].map((t) => [1, 0.5, 0].map((q) => at(lerp(0.15, 0.86, t), q * 0.84, 0.0125))), { hex: '#1b1c1e', flip: !fl });
  for (const [t, q] of [[0.2, 0.2], [0.2, 0.7], [0.5, 0.14], [0.5, 0.76], [0.81, 0.2], [0.81, 0.7]]) sDisc(F, at(t, q, 0.0138), o.dn, 0.012, 0.009, 0.003, 8, '#0b0b0c');
  const k = at(0.04, 0, 0.024), h = at(0.96, 0.88, 0.026); sBox(F, 0, k[1], k[2], 0.03, dy ? 0.026 : 0.012, dy ? 0.012 : 0.026, '#b9bec3'); sBox(F, 0, k[1] + dy * 0.014, k[2] + dz * 0.014, 0.034, dy ? 0.004 : 0.022, dy ? 0.022 : 0.004, '#b9bec3'); sBox(F, h[0], h[1], h[2], 0.02, dy ? 0.03 : 0.09, dy ? 0.09 : 0.03, '#8d9297');
  H.mirror(hm); F.mirror(hf);
}
/** What is under it, without a hole into the car: gutter, inner wings with their shelf over the wheels, bulkhead, floor. o: { dn, flip, xw, yF, yT, z0 (hinge end), z1 (free end), shelf(z, yGutter) } */
function bayWalls(P, G, o) {
  const B = P.body, mk = B.mark, n = G.length - 1, up = !o.dn[1], [, dy, dz] = o.dn;
  const zm = o.zm ?? lerp(o.z1, o.z0, 0.5), wall = outline(G, (i, j) => {
    const p = G[i][j], q = into(G, i, j, 0.024), a = [p[0], p[1] + dy * 0.03, p[2] + dz * 0.03], b = [q[0], q[1] + dy * 0.029, q[2] + dz * 0.029], x = Math.min(q[0], o.xw);
    if (up) { const y = i === n ? o.yT : i === 0 ? o.yF : clamp(q[1], o.yF, o.yT), X = j === 0 ? o.xw : x, z = q[2] + dz * 0.05; return [p, a, b, [X, y, z], [X, y, zm], [X * (o.nar || 1), Math.min(y, o.yE ?? 9), zm], [X * (o.nar || 1), Math.min(y, o.yE ?? 9), o.z0]]; }
    const yl = o.shelf(p[2], b[1]), z = i === n ? o.z0 : i === 0 ? o.z1 : clamp(q[2], Math.min(o.z0, o.z1), Math.max(o.z0, o.z1)); return [p, a, b, [b[0], yl, b[2]], [x, yl - 0.004, z], [x, o.yF, z]];
  });
  const yT = G[n >> 1][G[0].length - 1][1], far = Math.abs(o.z1 - o.z0) || 1, ao = up ? (p) => 0.14 + 0.6 * (1 - clamp01(Math.abs(p[2] - o.z1) / far)) : (p) => 0.16 + 0.62 * smoothstep(o.yF + 0.05, yT - 0.05, p[1]);
  B.grid(wall, { sym: true, flip: !o.flip, col: (i, j) => (j === 0 ? [0.42, 0.42, 0.42] : [1, 1, 1]), ao }); B.mirror(mk);
  const T = P.trim, mt = T.mark, f = wall.map((w) => w[w.length - 1]), c = rgb('#060607'); for (let i = 0; i < f.length - 1; i++) { const q = up ? [[0, f[i + 1][1], o.z0], f[i + 1], f[i], [0, f[i][1], o.z0]] : [[0, o.yF, f[i + 1][2]], f[i + 1], f[i], [0, o.yF, f[i][2]]]; if (o.flip) q.reverse(); T.flat(...q, c); }
  if (up) { T.grid(wall.map((w) => w.slice(3)), { sym: true, flip: !!o.flip, hex: o.cover || '#1c1c1f' }); const q = f.map((p, i) => [p, [0, p[1], o.z0]]); T.grid(q, { flip: !!o.flip, hex: o.cover || '#1c1c1f' }); } // seen from the seats: engine cover, bed
  T.mirror(mt);
}
function bonnet(P, s, sh, cab, cut, G) { // the usual one, in front of the windscreen
  const pw = s.power, k = pw.k || 1, n = G.length - 1, xw = Math.min(s.W / 2 - s.ww - 0.142, G[n][0][0]), yF = sh.low(0) + 0.045, zA = cab.A[0], zb = pw.zb ?? zA + 0.01, zf = pw.zf ?? cut.z1 + cut.b1 - 0.04, ar = sh.arches[sh.arches.length - 1], ys = Math.max(ar.y + ar.r + 0.02, pw.shelf ?? 0), dn = [0, -1, 0];
  bayWalls(P, G, { dn, xw, yF, z0: zb, z1: zf, shelf: (z, yg) => Math.min(yg - 0.012, Math.max(Math.abs(z - ar.z) < ar.r ? sh.archY(ar, z) + 0.012 : 0, Math.min(ys, yg - 0.03))) });
  { // cowl: black grille between the bonnet and the glass
    const mt = P.trim.mark, g = []; for (let i = 0; i <= 8; i++) { const q = 0.9 * (1 - i / 8), e = cut.X(cut.z0); g.push([0.009, 0.044].map((d) => { const z = cut.z0 - d + cut.b0 * (1 - q * q); return [e * q, sh.edge(z) + sh.crown(z) * (1 - Math.pow(q, 2.6)) + 0.0035, z]; })); } P.trim.grid(g, { sym: true, hex: '#101113' }); P.trim.mirror(mt);
  }
  lidPanel(P, G, { dn });
  // --- what vehicles.js and engines.js need to know
  const at = (z, q) => sh.topY(z, cut.X(z) * q) - 0.028, D = ENGINES[pw.id], turned = !!pw.rot, zi = pw.z ?? (turned ? lerp(zb, zf - 0.06, 0.5) : zf - 0.12 - D.len * 0.42 * k), y = pw.y ?? at(zi, 0.45) - (D.high - 0.05) * k - 0.02, x = pw.x ?? (turned ? Math.sign(pw.rot) * -0.12 * k : 0), hy = G[n][0], E = (v, o) => +((v - o) / k).toFixed(4), wt = G[Math.floor(n * 0.55)][0][0] - 0.03, look = [0, at(cut.z1 - 0.25, 0.3), lerp(cut.z0, cut.z1, 0.55)];
  cut.meta = {
    hood: { mesh: null, axis: 'front', pivot: [0, hy[1] - 0.012, hy[2]], max: pw.max ?? 0.95, stand: [0, 0, s.L / 2 + 0.55], view: { from: [s.W * 0.4, look[1] + 0.95, look[2] + 1.15], at: look } },
    bay: { pos: [0, y, zi], ex: +(x / k).toFixed(4), scale: k, engine: pw.id, rear: false, kind: 'front', rotY: pw.rot || 0, fits: pw.fits, box: { w: +(wt / k).toFixed(4), wl: +(xw / k).toFixed(4), ys: E(ys, y), zf: E(zf, zi), zb: E(zb, zi), y0: E(yF + 0.02, y), hr: E(at(cut.z0 + 0.08, 0.7), y), hf: E(at(cut.z1 - 0.06, 0.6), y), z0: E(cut.z0 + 0.03, zi), radY: E(Math.min(at(cut.z1 - 0.06, 0.6), at(zf, 0.85)) - 0.03, y), sz: E(clamp(ar.z, cut.z0 + 0.12, cut.z1 - 0.1), zi) } },
  };
}
// engine behind the seats: the tail of the greenhouse is the lid, hinged at its front edge
function engineCover(P, s, sh, cab, con, T) {
  const pw = s.power, k = pw.k || 1, i0 = con.findIndex((c) => c.s === 2 && c.f >= pw.f0 - 1e-6), G = T.slice(i0).map((r) => r.slice(1)).reverse(), n = G.length - 1, m = G[0].length - 1, ar = sh.arches[0], yF = sh.low(0) + 0.045, zF = G[n][0][2] + 0.03, zR = pw.zb, xw = s.W / 2 - s.ww * (s.rearWide || 1) - 0.15, dn = [0, -1, 0], ys = ar.y + ar.r + 0.03;
  bayWalls(P, G, { dn, flip: true, xw, yF, z0: zF, z1: zR, shelf: (z, yg) => Math.min(yg - 0.012, ys) }); lidPanel(P, G, { dn, flip: true, hex: s.cab.hex });
  { const c = rgb('#141416'), y = cab.yb(s.zBack), z = zF + 0.012, w = cab.xb(z) - 0.02, t = G[n], S = P.trim, mt = S.mark; S.flat([0, y, s.zBack], [w, y, s.zBack], [w, y, z], [0, y, z], c); for (let j = 0; j < m; j++) S.flat([0, y, z], [t[j][0], y, z], [t[j][0], t[j][1] - 0.02, z], [t[j + 1][0], t[j + 1][1] - 0.02, z], c), S.flat([0, y, z], [t[j + 1][0], t[j + 1][1] - 0.02, z], [t[j + 1][0], y, z], null, c); S.mirror(mt); } // shelf and wall behind the seats, under the glass
  const h = G[n][0], f = G[0][0], y = pw.y, E = (v, o) => +((v - o) / k).toFixed(4), look = [0, y + 0.22 * k, pw.z];
  return { hood: { mesh: null, axis: 'rear', pivot: [0, h[1] - 0.012, h[2]], max: pw.max ?? 1.05, stand: [0, 0, -s.L / 2 - 0.55], view: { from: [s.W * 0.34, look[1] + 1.05, look[2] - 1.2], at: look } },
    bay: { pos: [0, y, pw.z], ex: 0, scale: k, engine: pw.id, rear: true, kind: 'mid', rotY: 0, fits: pw.fits, box: { w: E(Math.min(xw, h[0]) - 0.02, 0), zf: E(zF - 0.02, pw.z), zb: E(zR + 0.02, pw.z), y0: E(yF + 0.02, y), hr: E(f[1] - 0.04, y), hf: E(h[1] - 0.05, y) } } };
}

// moves what lies on the bonnet (stripes, vents, scoops) from soup S onto the lid, cut along the gap
function ontoLid(cut, sh, S, from, to) {
  const V = (i) => ({ p: S.p.slice(i, i + 3), n: S.n.slice(i, i + 3), c: S.c.slice(i, i + 3) }), mix = (a, b, t) => { const o = {}; for (const k of ['p', 'n', 'c']) o[k] = a[k].map((v, i) => lerp(v, b[k][i], t)); return o; };
  const Q = (p) => { let z = p[2]; const x = Math.abs(p[0]); for (let i = 0; i < 6; i++) { const q = Math.min(1, x / cut.X(z)); z = p[2] - cut.bow(z) * (1 - q * q); } return z; }; // z of the column this point belongs to
  const F = [(p) => Q(p) - cut.z0 - 0.003, (p) => cut.z1 - 0.003 - Q(p), (p) => { const z = clamp(Q(p), cut.z0, cut.z1); return cut.X(z) * cut.q(z) - 0.003 - Math.abs(p[0]); }];
  const keep = { p: S.p.slice(0, from), n: S.n.slice(0, from), c: S.c.slice(0, from) }, add = (T, P3) => { for (let i = 1; i < P3.length - 1; i++) for (const v of [P3[0], P3[i], P3[i + 1]]) for (const k of ['p', 'n', 'c']) for (const e of v[k]) T[k].push(e); };
  for (let i = from; i < S.p.length; i += 9) {
    let t = [V(i), V(i + 3), V(i + 6)]; const lies = t.every(({ p }) => { const h = p[1] - sh.topY(p[2], p[0]); return h > -0.014 && h < 0.24 && p[2] < cut.z1 + cut.b1 + 0.4; });
    if (!lies || !t.some(({ p }) => F.every((f) => f(p) > 0))) { add(keep, t); continue; }
    for (const f of F) { const a = [], b = []; t.forEach((v, j) => { const w = t[(j + 1) % t.length], fv = f(v.p), fw = f(w.p); (fv >= 0 ? a : b).push(v); if (fv * fw < 0) { const x = mix(v, w, fv / (fv - fw)); a.push(x); b.push(x); } }); if (b.length > 2) add(keep, b); t = a; if (t.length < 3) break; }
    if (t.length > 2) add(to, t);
  }
  S.p = keep.p; S.n = keep.n; S.c = keep.c;
}

// Generic road vehicle from a spec. hi = near model, else the far one.
function buildCar(s, hi) {
  const P = newSoups(), sh = new Shell(s), cab = new Cabin(sh, s.cab);
  const { L, W, wr, ww } = s, hw = W / 2, zA = cab.A[0], zD = cab.D[0];
  const nL = s.fy.length, val = (l, k) => (Array.isArray(l) ? l[0] + (l[1] - l[0]) * k : l);
  const kC = (u) => Math.pow(clamp01(u < 1 ? u : 3 - u), 2.2); // 0 at the centre, 1 at the corner
  const level = (u, j) => { // height of row j (0 = bottom edge, nL + 1 = shoulder)
    const sideZ = sh.cF + (sh.cR - sh.cF) * clamp01(u - 1), top = sh.top(u) - sh.r;
    if (j === 0) return sh.low(u < 1 ? sh.P(u, sh.low(sh.cF))[2] : u > 2 ? sh.P(u, sh.low(sh.cR))[2] : sideZ);
    if (j === nL + 1) return top;
    const lo = sh.low(sideZ), yS = lo + s.sv[j - 1] * (sh.edge(sideZ) - sh.r - lo);
    if (u >= 1 && u <= 2) return yS;
    const k = u < 1 ? u : 3 - u, l = (u < 1 ? s.fy : s.ry)[j - 1], w = smoothstep(s.blend ?? 0.66, 0.98, k);
    return Math.min(top - 0.004 * (nL + 1 - j), lerp(val(l, kC(u)), yS, w));
  };
  // openings may give x0 / x1 in metres instead of u
  const res = (l, front) => (l || []).map((h) => { h = { ...h }; const y = level(front ? 0.6 : 2.4, h.j0) * 0.5 + level(front ? 0.6 : 2.4, h.j1) * 0.5, U = (x) => { const u = sh.ux(x, y, front); return front ? u : 3 - u; }; if (h.x1) { h.u0 = h.x0 ? U(h.x0) : 0; h.u1 = U(h.x1); } if (h.cx) h.c = h.cx.map(([x, t, r]) => [U(x), t, r]); if (h.mark && h.markX) h.mark = [U(h.mark[0]), h.mark[1]]; return h; });
  const holesF = res(s.front, true), holesR = res(s.rear, false);
  const rows = []; for (let j = 0; j <= nL + 1; j++) if (hi || j === 0 || j === nL + 1 || (s.lo || [2, 4]).includes(j)) rows.push(j);
  // columns
  const cut = hi && s.power?.at === 'front' ? bonnetCut(s, sh, cab) : null;
  const cols = [], addU = (list) => { for (const u of list) cols.push({ u, a: null }); };
  {
    const f = new Set(hi ? [0, 0.12, 0.25, 0.38, 0.5, 0.6, 0.7, 0.8, 0.9] : [0, 0.45, 0.75]);
    for (const h of holesF) if (!h.flush && (hi || h.kind !== 'grille')) { for (const e of [h.u0, h.u1]) { for (const x of [...f]) if (x > 0 && Math.abs(x - e) < (hi ? 0.055 : 0.16) && !holesF.some((q) => q.u0 === x || q.u1 === x)) f.delete(x); f.add(e); } }
    const mid = (l, set) => { if (!hi) for (const h of l) if (h.u1 && !h.c && h.kind !== 'grille') { set.add((h.u0 + h.u1) / 2); if (h.flush) set.add(h.u1); } }; // the coarse body needs a corner under the middle of each lamp, or the lamp floats
    mid(holesF, f); addU([...f].sort((a, b) => a - b));
    const zs = [];
    const brk = [sh.cF, sh.cR, zA, zD, ...(s.bed || [])]; if (s.zExtra) brk.push(...s.zExtra);
    for (const z of brk) if (z <= sh.cF && z >= sh.cR && !sh.inArch(z)) zs.push({ z });
    for (const a of sh.arches) {
      const n = hi ? 12 : 6; zs.push({ z: a.z + a.r, k: 1 }); zs.push({ z: a.z - a.r, k: -1 });
      for (let i = 0; i <= n; i++) zs.push({ z: a.z + a.r * Math.cos(Math.PI * i / n), a, k: i === 0 ? 0.5 : i === n ? -0.5 : 0 });
    }
    zs.sort((p, q) => q.z - p.z || (q.k || 0) - (p.k || 0));
    const out = [];
    for (const c of zs) {
      const last = out[out.length - 1];
      if (last && !c.a && !last.a && Math.abs(last.z - c.z) < 0.002) continue;
      if (last && !(c.a && last.a)) { const gapZ = last.z - c.z, step = hi ? 0.26 : 1.2, n = Math.ceil(gapZ / step); for (let i = 1; i < n; i++) out.push({ z: last.z - gapZ * i / n }); }
      out.push(c);
    }
    if (cut) for (const z of [cut.z0, cut.z1]) if (z <= sh.cF) { const a = sh.inArch(z), near = out.find((c) => Math.abs(c.z - z) < 0.012); if (near) { cut[z === cut.z0 ? 'z0' : 'z1'] = near.z; continue; } const i = out.findIndex((c) => c.z < z); out.splice(i, 0, a ? { z, a, k: 0 } : { z }); }
    for (const c of out) cols.push({ u: sh.uz(c.z), a: c.a || null });
    const r = new Set(hi ? [0, 0.12, 0.25, 0.38, 0.5, 0.6, 0.7, 0.8, 0.9] : [0, 0.45, 0.75]);
    for (const h of holesR) if (!h.flush && (hi || h.kind !== 'grille')) for (const e of [h.u0, h.u1]) { for (const x of [...r]) if (x > 0 && Math.abs(x - e) < (hi ? 0.055 : 0.16) && !holesR.some((q) => q.u0 === x || q.u1 === x)) r.delete(x); r.add(e); }
    mid(holesR, r); addU([...r].sort((a, b) => b - a).map((x) => 3 - x));
    if (cut && cut.z1 > sh.cF) { // the front edge of the bonnet lies in the rounded nose: a column of its own, or the nearest one
      const zt = (u) => sh.P(u, sh.top(u), sh.r)[2]; let a = 0, b = 1; for (let i = 0; i < 24; i++) { const m = (a + b) / 2; if (zt(m) > cut.z1) a = m; else b = m; }
      const near = cols.find((c) => c.u < 1 && Math.abs(c.u - a) < 0.035); if (near) cut.z1 = zt(near.u); else { cols.splice(cols.findIndex((c) => c.u > a), 0, { u: a, a: null }); cut.z1 = zt(a); }
    }
  }
  // --- skin: flank rows, shoulder fillet, bonnet / boot
  const fil = hi ? [0.35, 0.7, 1] : [1], qs = cut ? [0, 0, 0.62, 0.3, 0] : hi ? [0.86, 0.6, 0.3, 0] : [0.5, 0];
  const yLow = sh.low(0), ao = (p) => (0.5 + 0.5 * smoothstep(yLow - 0.05, yLow + 0.3, p[1]));
  const Y = (c, j) => { const y = level(c.u, j); if (!c.a) return y; const z = sh.cF + (sh.cR - sh.cF) * (c.u - 1); return Math.max(y, Math.min(sh.archY(c.a, z), sh.top(c.u) - sh.r)); };
  const pts = cols.map((c) => {
    const col = rows.map((j) => sh.P(c.u, Y(c, j))), T = sh.top(c.u);
    for (const f of fil) { const a = f * Math.PI / 2; col.push(sh.P(c.u, T - sh.r + sh.r * Math.sin(a), sh.r * (1 - Math.cos(a)))); }
    const e = col[col.length - 1];
    // the centre height is shared by every column that ends at the same z, so the nose never wrinkles
    const qh = cut ? cut.q(e[2]) : 0;
    qs.forEach((q, i) => { if (cut) q = i === 0 ? (1 + qh) / 2 : i === 1 ? qh : q * qh; const z = cut ? cut.warp(e[2], q) : e[2]; col.push([e[0] * q, sh.edge(z) + sh.crown(z) * (1 - Math.pow(q, 2.6)), z]); });
    return col;
  });
  const nw = rows.length - 1, topStart = nw + fil.length, lidAt = topStart + 2, inLid = (i) => pts[i][topStart][2] <= cut.z1 + 1e-4 && pts[i + 1][topStart][2] >= cut.z0 - 1e-4;
  const inHole = (uA, uB, y0j) => {
    const f = uA < 1, a = f ? uA : 3 - uB, b = f ? uB : 3 - uA; if (uA >= 1 && uB <= 2) return false;
    return (f ? holesF : holesR).some((h) => !h.flush && a >= h.u0 - 1e-6 && b <= h.u1 + 1e-6 && y0j >= h.j0 && y0j < h.j1);
  };
  const paint = rgb('#ffffff'), COWL = rgb('#0b0c0d'), openCab = (i) => { const a = pts[i][topStart][2], b = pts[i + 1][topStart][2]; return a <= zA + 1e-4 && b >= zD - 1e-4 || !!s.bed && a <= s.bed[0] + 1e-4 && b >= s.bed[1] - 1e-4; };
  P.body.grid(pts, { sym: true, ao: hi ? ao : (p) => (0.62 + 0.38 * smoothstep(yLow - 0.05, yLow + 0.25, p[1])), col: (i, j) => {
    if (j < nw) return hi && inHole(cols[i].u, cols[i + 1].u, rows[j]) ? null : s.two && rows[j] < s.two.j ? rgb(s.two.hex) : paint;
    if (j >= topStart && openCab(i) || cut && j >= lidAt && inLid(i)) return null;
    if (cut && j >= topStart + 1 && pts[i][topStart][2] <= cut.z0 + 1e-4 && pts[i + 1][topStart][2] >= zA - 0.3) return COWL;
    return s.topCol ? rgb(s.topCol(pts[i][j][2], pts[i][j][0]) || '#ffffff') : paint;
  } });
  P.body.mirror(0);
  if (cut) bonnet(P, s, sh, cab, cut, pts.filter((p) => p[topStart][2] <= cut.z1 + 1e-4 && p[topStart][2] >= cut.z0 - 1e-4).map((p) => p.slice(lidAt)));

  // --- wheel arches and underside
  const xIn = hw - ww - 0.13;
  for (const a of sh.arches) {
    const m = P.trim.mark, mb = P.body.mark, n = hi ? 12 : 6, loop = [[a.z + a.r, sh.low(a.z + a.r)]];
    for (let i = 0; i <= n; i++) { const t = Math.PI * i / n; loop.push([a.z + a.r * Math.cos(t), a.y + a.r * Math.sin(t)]); }
    loop.push([a.z - a.r, sh.low(a.z - a.r)]);
    const lip = loop.map(([z, y]) => { const x = sh.sideX(z, Math.min(y, sh.edge(z) - sh.r)); return [[x, y, z], [x - 0.035, y, z], [xIn, y, z]]; });
    if (hi) P.body.grid(lip.map((r) => [r[0], r[1]]), { hex: '#8a8a8a', flip: true });
    P.trim.grid(lip.map((r) => (hi ? [r[1], r[2]] : [r[0], r[2]])), { hex: WELL, flip: true });
    const c = rgb(WELL); for (let i = 0; i < loop.length - 1; i++) P.trim.flat([xIn, a.y, a.z], [xIn, loop[i + 1][1], loop[i + 1][0]], [xIn, loop[i][1], loop[i][0]], null, c);
    P.trim.mirror(m); P.body.mirror(mb);
    if (hi && s.archTrim) { // plastic cladding round the arch
      const pt = []; for (let i = 0; i <= n; i++) { const t = Math.PI * i / n, r = []; for (const [k, d] of [[a.r - 0.004, 0.014], [a.r + 0.02, 0.02], [a.r + s.archTrim, 0.012], [a.r + s.archTrim + 0.006, -0.004]]) { const z = a.z + k * Math.cos(t), y = a.y + k * Math.sin(t); r.push([sh.sideX(z, Math.min(y, sh.edge(z) - sh.r)) + d, y, z]); } pt.push(r); }
      const m2 = P.trim.mark; P.trim.grid(pt, { hex: PLASTIC }); P.trim.mirror(m2);
    }
  }
  {
    const c = rgb('#0a0a0b'), yb = sh.low(0) + 0.025, m = P.trim.mark, use = cols.filter((x, i) => i === 0 || Math.abs(x.u - cols[i - 1].u) > 1e-5 || x.a !== cols[i - 1].a);
    let prev = null;
    for (const k of use) { const p = sh.P(k.u, Math.max(yb, sh.low(clamp(sh.P(k.u, yb)[2], sh.cR, sh.cF)) + 0.01)); const q = [k.a ? xIn : p[0] - 0.01, yb + (p[1] - yb) * 0.6, p[2]]; if (prev && prev[2] - q[2] > 1e-4) P.trim.flat([0, prev[1], prev[2]], [0, q[1], q[2]], q, prev, c); prev = q; }
    P.trim.mirror(m);
  }

  // --- recessed openings: walls + floor, then the lamp / grille builder
  const ctx = { P, s, sh, cab, hi, level, hw, both, xIn };
  const openings = (list, front) => {
    for (const h of list) {
      const U = (x) => (front ? x : 3 - x), n = Math.max(2, Math.ceil((h.u1 - h.u0) / 0.09)), us = [];
      const colU = [...new Set(cols.map((c) => +(front ? c.u : 3 - c.u).toFixed(7)))].filter((x) => x >= h.u0 - 1e-6 && x <= h.u1 + 1e-6).sort((a, b) => a - b);
      for (const x of (hi ? colU : [h.u0, (h.u0 + h.u1) / 2, h.u1])) us.push(U(x));
      if (!front) us.reverse(); // always front -> rear order (u ascending)
      const lo = (u) => level(u, h.j0), up = (u) => level(u, h.j1), d = h.d ?? 0.05;
      const o = Object.assign({ front, U, lo, up, d, us, n, at: (x, t, dd = 0) => { const u = U(x); return sh.P(u, lerp(lo(u), up(u), t), dd); }, nrm: (x, t) => { const u = U(x), v = sh.nrm(u, lerp(lo(u), up(u), t)); return front ? norm([v[0] * 0.5, 0, Math.max(0.3, v[2])]) : norm([v[0] * 0.5, 0, Math.min(-0.3, v[2])]); } }, h);
      if (h.kind !== 'grille' && h.kind !== 'none' && h.kind !== 'lid' && !(front ? marks.head : marks.tail)) {
        const w = h.u1 - h.u0, q = h.c ? o.at(h.c[0][0], h.c[0][1]) : o.at(h.u0 + w * 0.45, 0.5), e = h.mark ? o.at(...h.mark) : h.c && h.indLast ? o.at(h.c[h.c.length - 1][0], h.c[h.c.length - 1][1]) : o.at(h.u0 + w * (front ? 0.88 : 0.82), 0.5), g = ([x, y, z]) => ({ x, y, z });
        if (front) { marks.head = g(q); marks.indF = g(e); } else { marks.tail = g(q); marks.indR = g(e); }
      }
      if (hi && !h.flush && h.kind !== 'lid') {
        const wall = rgb(h.wall || '#0c0d0f'), back = rgb(h.back || '#070708'), S = P.trim, m = S.mark;
        const js = rows.filter((j) => j >= h.j0 && j <= h.j1);
        const F = (u, y, dd) => sh.P(u, y, dd);
        for (let i = 0; i < us.length - 1; i++) {
          const a = us[i], b = us[i + 1];
          S.flat(F(a, lo(a), 0), F(b, lo(b), 0), F(b, lo(b), d), F(a, lo(a), d), wall);   // floor of the opening
          S.flat(F(a, up(a), d), F(b, up(b), d), F(b, up(b), 0), F(a, up(a), 0), wall);
          if (h.back !== null) S.flat(F(a, lo(a), d), F(b, lo(b), d), F(b, up(b), d), F(a, up(a), d), back);
        }
        for (const [u, dir] of [[us[0], 1], [us[us.length - 1], -1]]) { if (u < 1e-4 || u > 3 - 1e-4) continue; for (let k = 0; k < js.length - 1; k++) { const y0 = level(u, js[k]), y1 = level(u, js[k + 1]), q = [F(u, y0, d), F(u, y0, 0), F(u, y1, 0), F(u, y1, d)]; if (dir > 0) q.reverse(); S.flat(...q, wall); } }
        S.mirror(m);
      }
      if (h.make) h.make(ctx, o); else MAKE[h.kind](ctx, o);
    }
  };
  const marks = {}; ctx.marks = marks;
  openings(holesF, true); openings(holesR, false);

  // --- greenhouse
  const con = cab.contour(hi), Q = hi ? [1, 0.955, 0.9, 0.6, 0.3, 0] : [1, 0.9, 0.45, 0], qE = 0.9;
  {
    const c = s.cab, T = con.map((k) => Q.map((q) => cab.T(k, q)));
    // pts order: k runs front -> rear, q runs edge -> centre: same winding as the flank grid
    const kind = (i, j) => {
      const a = con[i], b = con[i + 1], q = Q[j];
      if (c.roof) { const r = c.roof(a, b, q, Q[j + 1]); if (r) return r; }
      const seg = a.s === b.s ? a.s : 1, open = q <= qE + 1e-6; if (s.open && seg !== 0) return 'none';
      if (seg === 0) return !open ? (q > 0.98 ? 'body' : hi ? 'ink' : 'body') : 'glass';
      if (seg === 2) { if (c.noRear) return 'body'; const f0 = c.rg0 ?? 0, f1 = c.rg1 ?? 1; if (a.f >= f0 - 1e-6 && b.f <= f1 + 1e-6) return !open ? (q > 0.98 ? 'body' : hi ? 'ink' : 'body') : 'glass'; }
      return 'body';
    };
    const roofHex = rgb(c.hex || '#ffffff'), inkC = rgb(INK), GB = c.fixed ? P.bodyF : P.body, m0 = GB.mark, m1 = P.glass.mark, m2 = P.trim.mark; // c.fixed: the upper half keeps its own colour whatever the paint
    const over = hi && s.power?.at === 'cover' ? (i, j) => con[i].s === 2 && con[i].f >= s.power.f0 - 1e-6 && j >= 1 : null; if (over) ctx.lid = engineCover(P, s, sh, cab, con, T);
    GB.grid(T, { sym: true, col: (i, j) => (kind(i, j) === 'body' && !over?.(i, j) ? roofHex : null) });
    P.glass.grid(T, { sym: true, col: (i, j) => (kind(i, j) === 'glass' ? paint : null) });
    P.trim.grid(T, { sym: true, col: (i, j) => (kind(i, j) === 'ink' ? inkC : null) });
    GB.mirror(m0); P.glass.mirror(m1); P.trim.mirror(m2);
    // side frame with its windows
    const wins = windowPolys(cab, con, c, hi ? 2 : 0);
    const { topAt, sill } = wins; ctx.wins = wins; ctx.con = con;
    const frame = con.map((k) => [k.z, k.y]); const nb = hi ? 6 : 2; for (let i = 1; i < nb; i++) { const z = zD + (zA - zD) * i / nb; frame.push([z, cab.yb(z) - 0.004]); }
    const mb = GB.mark, mg = P.glass.mark, mt = P.trim.mark;
    if (!s.open) sidePanel(GB, cab, frame, wins, 0, c.sideHex || c.hex || '#ffffff');
    if (!s.open) for (const w of wins) {
      sidePanel(P.glass, cab, w, [], hi ? -0.012 : -0.004, '#ffffff');
      if (hi) { ring(P.trim, cab, w, offsetPoly(w, c.frameW ?? 0.013), 0.0025, c.frameHex || TRIM); reveal(P.trim, cab, w, 0.0025, -0.03, '#0a0a0b'); }
    }
    if (hi && !s.open) for (const [a, b] of c.pillars || []) { // gloss black B pillar between two windows
      const poly = [[a, sill(a)], [a, topAt(a)], [b, topAt(b)], [b, sill(b)]]; sidePanel(P.trim, cab, poly, [], 0.0035, INK);
    }
    GB.mirror(mb); P.glass.mirror(mg); P.trim.mirror(mt);
    if (hi && c.beltHex) seamZ(P.trim, sh, [zA - 0.02, lerp(zA, zD, 0.3), lerp(zA, zD, 0.6), zD + 0.05].map((z) => [z, sh.edge(z) - sh.r * 0.35]), 0.016, c.beltHex, 0.003);
  }

  // headliner: the roof is a single skin, so its inside needs a surface of its own
  {
    const S = hi ? P.inner : P.trim, m = S.mark, q = hi ? [0.93, 0.5, 0] : [0.93, 0], seg = con.filter((k, i) => k.s === 1 && (hi || i % 2 === 0)), glassRoof = !!s.cab.roof && !s.cab.hex || s.open;
    if (!glassRoof) S.grid(seg.map((k) => q.map((x) => cab.T(k, x, 0.035))), { hex: s.headHex || '#4a4744', flip: true });
    S.mirror(m);
  }
  // --- simple cabin (hidden by vehicles.js while the detailed one is shown)
  {
    const I = hi ? P.inner : P.trim, yB = cab.yb(0), fl = yLow + 0.07, st = s.seat, inn = s.innerHex || '#211d1b', sc = s.seatHex || '#2e2724', xw = cab.xb(st[2]) - 0.05;
    const c = rgb(inn), cf = rgb('#0f0e0e'), za = zA - 0.02, zd = Math.max(zD + 0.02, s.zBack ?? -9);
    I.flat([xw, fl, za], [-xw, fl, za], [-xw, fl, zd], [xw, fl, zd], cf);
    { // side walls: they step in over the wheels, or the cabin would show through the arches
      const m = I.mark, zs = [za, zd]; for (const w of sh.arches) for (const z of [w.z + w.r + 0.03, w.z - w.r - 0.03]) if (z < za - 0.02 && z > zd + 0.02) zs.push(z, z);
      zs.sort((p, q) => q - p); const G = zs.map((z, i) => { const o = zs[i === zs.length - 1 || i % 2 ? i - 1 : i + 1], mid = (z + o) / 2, w = sh.arches.find((A) => Math.abs(mid - A.z) < A.r), yt = cab.yb(z) + 0.01, x0 = w ? Math.min(xw, xIn - 0.015) : xw, ys = w ? Math.min(yt - 0.02, w.y + w.r + 0.03) : fl + 0.1; return [[x0, fl, z], [x0, ys, z], [xw, ys, z], [xw, yt, z], [cab.xb(z) + 0.02, yt + 0.002, z]]; });
      { const [a, b, q, d] = G[G.length - 1]; I.flat([0, a[1], zd], a, b, [0, b[1], zd], c); I.flat([0, b[1], zd], q, d, [0, d[1], zd], c); }
      I.grid(G, { hex: inn, flip: true }); I.mirror(m);
    }
    const dz = Math.min(za - 0.1, st[2] + 0.98);
    { const z = (dz + za) / 2 - 0.08, d = za - dz + 0.2; sBox(I, 0, yB - 0.1, z, sh.arches.some((A) => z + d / 2 > A.z - A.r && z < A.z && yB - 0.19 < A.y + A.r) ? 2 * xIn - 0.04 : xw * 2, 0.17, d, inn); }
    if (hi) sPill(I, st[0], yB + 0.0, dz - 0.08, 0.36, 0.12, 0.2, 0.04, inn);
    const seat = (x, y, z, w) => {
      if (!hi) { sBox(I, x, y - 0.08, z, w, 0.16, 0.5, sc); sBox(I, x, y + 0.26, z - 0.28, w, 0.62, 0.12, sc, -0.18); return; }
      sPill(I, x, y - 0.07, z + 0.02, w, 0.17, 0.52, 0.05, sc, -0.08); sPill(I, x, y + 0.24, z - 0.27, w, 0.6, 0.15, 0.05, sc, -0.2);
      if (!s.lowSeat) sPill(I, x, y + 0.62, z - 0.37, w * 0.55, 0.17, 0.1, 0.04, sc, -0.15);
    };
    for (const k of [1, -1]) seat(k * st[0], st[1], st[2], 0.48);
    if (s.rearSeat) { const [rz, ry] = s.rearSeat, w0 = sh.arches.some((A) => Math.abs(rz - A.z) < A.r + 0.3 && ry - 0.3 < A.y + A.r) ? Math.min(xw * 1.8, 2 * xIn - 0.05) : xw * 1.8; if (hi) { sPill(I, 0, ry - 0.2, rz + 0.25, w0, 0.2, 0.5, 0.05, sc); sPill(I, 0, ry + 0.02, rz, w0, 0.52, 0.16, 0.05, sc, -0.2); } else sBox(I, 0, ry, rz, w0, 0.5, 0.14, sc, -0.15); }
    if (hi) { const g = new THREE.TorusGeometry(0.17, 0.016, 5, 16); g.rotateX(-0.4); g.translate(st[0], yB + 0.0, dz - 0.16); I.add(prepColor(g, '#0c0c0d')); sBox(I, st[0], yB, dz - 0.15, 0.3, 0.035, 0.03, '#141416', -0.4); }
  }
  // number plates
  const pl = s.plates || { f: 0.4, r: 0.6 };
  if (pl.f !== null) addDecal(P.decal, 0, pl.f, sh.nose(pl.f) + (pl.fo ?? 0.012), 0.42, 0.11, 'F', R_PLATE);
  addDecal(P.decal, 0, pl.r, sh.tail(pl.r) - (pl.ro ?? 0.012), 0.42, 0.11, 'B', R_PLATE);
  ctx.cut = cut; const mT = P.trim.mark, mB = P.body.mark;
  details(ctx);
  s.extra?.(ctx);
  if (cut) { ontoLid(cut, sh, P.trim, mT, P.hoodF); ontoLid(cut, sh, P.body, mB, P.hood); }

  // --- metadata (same fields as v1)
  const wx = hw - ww / 2 - (s.track || 0.03), st = s.seat, F = Object.assign(marks, s.marks);
  const wheel = (x, z, steer) => ({ x, z, r: wr, w: ww * (steer ? 1 : s.rearWide || 1), steer, rear: !steer });
  return { P, sh, cab, ctx, meta: {
    L, W: s.bodyW || W, H: s.H, wheels: s.wheels || [wheel(wx, sh.zF, true), wheel(-wx, sh.zF, true), wheel(wx, sh.zR, false), wheel(-wx, sh.zR, false)],
    seat: { x: st[0], y: st[1], z: st[2] }, pass: { x: -st[0], y: st[1], z: st[2] },
    rearPass: s.rearSeat ? { x: -st[0], y: s.rearSeat[1] - 0.2, z: s.rearSeat[0] + 0.25 } : null,
    headPos: F.head, tailPos: F.tail, engine: F.engine, indF: F.indF, indR: F.indR,
    wb: s.wbMeta || s.wb, rimColor: s.rimColor || '#c8cdd2', occScale: s.occScale || 1, open: !!s.open, wheelStyle: s.wheelStyle || 'multi', towbar: s.towbar || null, awning: s.awning || null, ...(cut?.meta || ctx.lid || {}),
  } };
}

// ---- lamp and grille builders: o.at(x, t, d) = point of the opening (x 0 centre..1 corner, t 0..1 height, d depth)
const quadIn = (S, o, x0, x1, t0, t1, d, hex, n = 3) => { // band inside an opening
  const pts = []; for (let i = 0; i <= n; i++) { const x = x0 + (x1 - x0) * i / n; pts.push([o.at(x, t0, d), o.at(x, t1, d)]); }
  if (!o.front) pts.reverse(); S.grid(pts, { hex });
};
const MAKE = {
  // projector headlight: chrome bowl, two lenses, running-light blade, amber corner
  led({ P, hi }, o) {
    const w = o.u1 - o.u0;
    if (!hi) { both(P, 'head', (S) => quadIn(S, o, o.u0, o.u1 - w * 0.2, 0.1, 0.9, -0.012, LENS, 2)); both(P, 'ind', (S) => quadIn(S, o, o.u1 - w * 0.2, o.u1, 0.1, 0.9, -0.012, AMBER, 1)); return; }
    both(P, 'trim', (S) => {
      quadIn(S, o, o.u0, o.u1, 0.0, 0.22, o.d * 0.5, '#9aa1a8', 4);
      for (const k of o.lens || [0.25, 0.55]) { const x = o.u0 + w * k, n = o.nrm(x, 0.5), p = o.at(x, 0.55, o.d * 0.72), r = o.r || 0.045; sDisc(S, p, n, r * 1.1, r * 1.32, o.d * 0.5, 14, '#c9ced3'); sRing(S, along(p, n, o.d * 0.25), n, r * 1.3, 0.004, 14, '#e8ecef', 4); }
    });
    both(P, 'head', (S) => {
      for (const k of o.lens || [0.25, 0.55]) { const x = o.u0 + w * k, n = o.nrm(x, 0.5), r = o.r || 0.045; sDome(S, along(o.at(x, 0.55, o.d * 0.72), n, o.d * 0.2), n, r, r * 0.55, 12, LENS); }
      quadIn(S, o, o.u0 + w * 0.03, o.u1 - w * 0.04, 0.82, 0.96, o.d * 0.25, '#ffffff', 5);
      if (o.hook) quadIn(S, o, o.u0 + w * 0.03, o.u0 + w * 0.09, 0.15, 0.85, o.d * 0.25, '#ffffff', 1);
    });
    both(P, 'ind', (S) => quadIn(S, o, o.u1 - w * 0.2, o.u1 - w * 0.03, 0.16, 0.72, o.d * 0.35, AMBER, 2));
  },
  // round lamps with a chrome ring; o.c = [[x, t, r], ...], the last one may be the indicator (o.indLast)
  round({ P, hi }, o) {
    o.c.forEach(([x, t, r], i) => {
      const n = o.nrm(x, t), p = o.at(x, t, 0), ind = o.indLast && i === o.c.length - 1;
      if (hi) both(P, 'trim', (S) => { const b = along(p, n, -0.035); sDisc(S, b, n, r * 0.8, r * 0.98, 0.05, 18, '#c4cad0'); sRing(S, along(p, n, -0.004), n, r, r * 0.1, 20, o.ringHex || CHROME, 5); });
      both(P, ind ? 'ind' : 'head', (S) => { if (hi) sDome(S, along(p, n, -0.012), n, r * 0.88, r * 0.26, 16, ind ? AMBER : LENS); else sDisc(S, along(p, n, -0.02), n, r, r, 0.05, 8, ind ? AMBER : LENS); });
      if (hi && !ind) both(P, 'trim', (S) => sBall(S, ...along(p, n, r * 0.2), r * 0.16, '#8b9299', 1, 1, 1, 0));
    });
  },
  // horizontal bars, optional frame
  grille({ P, hi, sh }, o) {
    if (!hi) { both(P, 'trim', (S) => quadIn(S, o, o.u0, o.u1, 0, 1, -0.014, o.back2 || '#0a0b0c', 2)); return; }
    both(P, 'trim', (S) => {
      const nb = o.bars ?? 4, hex = o.barHex || '#26292d';
      for (let i = 0; i < nb; i++) { const t = (i + 0.5) / nb, h = (o.barT ?? 0.22) / nb; quadIn(S, o, o.u0, o.u1, t - h, t + h, o.d * 0.35, hex, 4); quadIn(S, o, o.u0, o.u1, t + h, t + h + 0.02, o.d * 0.35, '#000000', 1); }
      if (o.vert) for (let i = 0; i < o.vert; i++) { const x = o.u0 + (o.u1 - o.u0) * (i + 0.5) / o.vert, w = (o.u1 - o.u0) / o.vert * 0.18; quadIn(S, o, Math.max(o.u0, x - w), x + w, 0, 1, o.d * 0.3, hex, 1); }
      if (o.frame) { const u = o.U, ed = []; const N = 7; for (let i = 0; i <= N; i++) ed.push([u(o.u0 + (o.u1 - o.u0) * i / N), 1]); const T = ed.map(([a]) => [a, o.up(a)]), B = ed.map(([a]) => [a, o.lo(a)]); seam(S, sh, T, o.frameW || 0.018, o.frame, 0.006, false); seam(S, sh, B, o.frameW || 0.018, o.frame, 0.006, false); const e = u(o.u1); seam(S, sh, [[e, o.lo(e)], [e, o.up(e)]], o.frameW || 0.018, o.frame, 0.006, false); if (o.u0 > 0.01) { const f = u(o.u0); seam(S, sh, [[f, o.lo(f)], [f, o.up(f)]], o.frameW || 0.018, o.frame, 0.006, false); } }
    });
  },
  none() {},
  // lid cut in the nose or the tail (rear engines, the lorry's service panel): hinged at its upper edge
  lid(ctx, o) {
    const { P, s, sh, hi } = ctx, pw = s.power; if (!hi) return;
    const xw = pw.nar ? pw.xw : Math.min(pw.xw, ctx.xIn - 0.015), js = []; for (let j = o.j1; j >= o.j0; j--) js.push(j); const us = o.front ? o.us.slice().reverse() : o.us, G = js.reverse().map((j) => us.map((u) => sh.P(u, ctx.level(u, j)))), n = G.length - 1, k = pw.k || 1, dn = [0, 0, o.front ? -1 : 1], h = G[n][0], f = G[0][0], y = pw.y, zo = f[2];
    bayWalls(P, G, { dn, flip: !o.front, xw, yF: pw.yF, yT: pw.yT, yE: pw.yE, nar: pw.nar, zm: pw.zm, cover: pw.cover, z0: pw.zb, z1: zo }); lidPanel(P, G, { dn, flip: !o.front });
    const E = (v, q) => +((v - q) / k).toFixed(4), a = E(pw.zb, pw.z), b = E(zo - dn[2] * -0.06, pw.z), look = [0, lerp(f[1], h[1], 0.45), lerp(pw.z, zo, 0.7)];
    ctx.lid = { hood: { mesh: null, axis: o.front ? 'front' : 'rear', pivot: [0, h[1] - 0.01, G[n][G[0].length - 1][2] + dn[2] * 0.03], max: pw.max ?? 1.8, stand: [0, 0, -dn[2] * (s.L / 2 + 0.6)], view: { from: [s.W * 0.2, Math.max(1.35, h[1] + 0.12), zo - dn[2] * 1.45], at: look } },
      bay: { pos: [0, y, pw.z], ex: 0, scale: k, engine: pw.id, rear: !o.front, kind: o.front ? 'truck' : 'rear', rotY: o.front ? 0 : Math.PI, fits: pw.fits, box: { w: E(xw * (pw.nar || 1) - 0.02, 0), zf: Math.max(a, b) - 0.03, zb: Math.min(a, b) + 0.03, y0: E(pw.yF + 0.02, y), hr: E(o.front ? pw.yE ?? pw.yT : h[1], y), hf: E(o.front ? h[1] : pw.yT, y) } } };
  },
  // tail lamp: dark red glass with a lit signature, reverse and indicator cells
  tail({ P, hi }, o) {
    const w = o.u1 - o.u0;
    if (!hi) { both(P, 'tail', (S) => quadIn(S, o, o.u0, o.u1, 0.05, 0.95, -0.012, RED, 2)); return; }
    const X = (k) => o.u0 + w * k;
    both(P, 'trim', (S) => quadIn(S, o, o.u0, o.u1, 0, 1, o.d * 0.8, REDDK, 5));
    const sig = o.sig || 'bars';
    both(P, 'tail', (S) => {
      if (sig === 'bars') for (const [a, b] of [[0.08, 0.3], [0.7, 0.92]]) quadIn(S, o, X(0.03), X(0.97), a, b, o.d * 0.3, RED, 5);
      else if (sig === 'loop') { quadIn(S, o, X(0.04), X(0.96), 0.06, 0.2, o.d * 0.3, RED, 5); quadIn(S, o, X(0.04), X(0.96), 0.8, 0.94, o.d * 0.3, RED, 5); quadIn(S, o, X(0.04), X(0.12), 0.2, 0.8, o.d * 0.3, RED, 1); quadIn(S, o, X(0.88), X(0.96), 0.2, 0.8, o.d * 0.3, RED, 1); }
      else if (sig === 'cells') for (let i = 0; i < (o.cells || 3); i++) { const n = o.cells || 3; quadIn(S, o, X((i + 0.08) / n), X((i + 0.92) / n), 0.12, 0.88, o.d * 0.3, RED, 2); }
      else if (sig === 'blade') quadIn(S, o, X(0.0), X(1), 0.32, 0.68, o.d * 0.2, RED, 6);
      else if (sig === 'stack') { quadIn(S, o, X(0.1), X(0.9), 0.62, 0.95, o.d * 0.3, RED, 2); }
    });
    if (sig === 'blade') return;
    const rv = o.rev || [0.06, 0.3, 0.38, 0.62], iv = o.ind || [0.7, 0.94, 0.38, 0.62];
    both(P, 'rev', (S) => quadIn(S, o, X(rv[0]), X(rv[1]), rv[2], rv[3], o.d * 0.35, '#ffffff', 2));
    both(P, 'ind', (S) => quadIn(S, o, X(iv[0]), X(iv[1]), iv[2], iv[3], o.d * 0.35, AMBER, 2));
  },
};
// ---- shared near details: shut lines, handles, mirrors, wipers, sills, exhausts, badges
function topStrip(soup, sh, pts, w, hex, off = 0.005, mirror = true) { // pts [[z, x], ...] on the bonnet / boot
  const m = soup.mark, c = rgb(hex), P = pts.map(([z, x]) => [x, sh.topY(z, x) + off, z]), L = [], R = [];
  P.forEach((p, i) => { const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)], t = norm([b[0] - a[0], 0, b[2] - a[2]]), s = [t[2] * w / 2, -t[0] * w / 2]; for (const [arr, k] of [[L, 1], [R, -1]]) { const x = p[0] + s[0] * k, z = p[2] + s[1] * k; arr.push([x, sh.topY(z, x) + off, z]); } });
  for (let i = 0; i < P.length - 1; i++) { const q = [R[i], L[i], L[i + 1], R[i + 1]]; if (cross(q[0], q[1], q[2])[1] < 0) q.reverse(); soup.flat(...q, c); }
  if (mirror) soup.mirror(m);
}
function lineTo(a, b, n) { const o = []; for (let i = 0; i <= n; i++) o.push(a.map((v, k) => v + (b[k] - v) * i / n)); return o; }
function doorLine(ctx, z0, z1, yb, opt = {}) { // U-shaped shut line from belt to belt, pushed out of the wheel arches
  const { P, sh } = ctx, top = (z) => sh.edge(z) - sh.r * 0.2, r = 0.07, o = [];
  const f = opt.lean ?? 0.05, g = opt.leanR ?? 0.02;
  const raw = [...lineTo([z0, top(z0)], [z0 - f, yb + r], 5), [z0 - f - r * 0.3, yb + r * 0.3], [z0 - f - r, yb], ...lineTo([z0 - f - r - 0.05, yb], [z1 + g + r + 0.05, yb], 5), [z1 + g + r, yb], [z1 + g + r * 0.3, yb + r * 0.3], ...lineTo([z1 + g, yb + r], [z1, top(z1)], 5)];
  for (let [z, y] of raw) { for (const a of sh.arches) { const d = Math.hypot(z - a.z, y - a.y), R = a.r + 0.05; if (d < R && y > a.y - 0.4) { if (y < a.y) { z = a.z + Math.sign(z - a.z) * R; } else { z = a.z + (z - a.z) * R / d; y = a.y + (y - a.y) * R / d; } } } o.push([z, y]); }
  seamZ(P.trim, sh, o, 0.009, GAP);
}
function handle(ctx, z, y, hex, w = 0.17) {
  const { P, sh } = ctx, m = P.trim.mark, x = sh.sideX(z, y);
  patch(P.trim, sh, sh.uz(z + w * 0.36), sh.uz(z - w * 0.36), y - 0.022, y + 0.018, -0.0025, 2, 1, '#0a0a0b', false);
  sPill(P.trim, x + 0.017, y + 0.004, z, 0.018, 0.026, w, 0.008, hex);
  P.trim.mirror(m);
}
function mirrorPod(ctx, z, o = {}) {
  const { P, sh, cab } = ctx, y = cab.yb(z) + (o.dy ?? 0.09), x0 = cab.hw(z, y), x = x0 + (o.dx ?? 0.14), w = o.w ?? 0.17, h = o.h ?? 0.11, m = P.body.mark, t = P.trim.mark;
  const S = o.black ? P.trim : P.body, hex = o.black ? PLASTIC : '#ffffff';
  // pod: rounded box pinched towards the front
  const ring = [], n = 8; for (let i = 0; i <= n; i++) { const a = (i / n) * TAU, c = Math.cos(a), s = Math.sin(a), k = Math.pow(Math.pow(Math.abs(c), 3) + Math.pow(Math.abs(s), 3), -1 / 3); ring.push([c * k * w / 2, s * k * h / 2]); }
  const pts = [[0.0, 1], [0.05, 0.98], [0.085, 0.72], [0.1, 0.05]].map(([dz, k]) => ring.map(([a, b]) => [x + a * k, y + b * k, z + dz * (o.deep || 1)]));
  S.grid(pts, { hex, flip: true });
  const c = rgb('#dfe6ec'), k = rgb('#0b0b0c');
  for (let i = 0; i < n; i++) { P.trim.flat([x, y, z], [x + ring[i + 1][0], y + ring[i + 1][1], z], [x + ring[i][0], y + ring[i][1], z], null, k); P.trim.flat([x, y, z - 0.004], [x + ring[i + 1][0] * 0.86, y + ring[i + 1][1] * 0.84, z - 0.004], [x + ring[i][0] * 0.86, y + ring[i][1] * 0.84, z - 0.004], null, c); }
  sBeam(P.trim, x0 - 0.02, y - h * 0.45, z + 0.04, x, y - h * 0.4, z + 0.045, 0.05, 0.022, '#141518');
  if (!o.black) P.body.mirror(m); P.trim.mirror(t);
}
function wipers(ctx, o = {}) {
  const { P, cab, con } = ctx; const a = con[0], b = con[Math.min(con.length - 1, 5)];
  const pt = (f, q) => { const p = cab.T(a, q), r = cab.T(b, q); return [p[0] + (r[0] - p[0]) * f, p[1] + (r[1] - p[1]) * f + 0.012, p[2] + (r[2] - p[2]) * f + 0.012]; };
  for (const [q0, q1] of o.single ? [[0, -0.55]] : [[0.12, 0.72], [-0.62, -0.05]]) { const p = pt(0.02, q0), e = pt(o.f || 0.13, q1); sBeam(P.trim, ...p, ...e, 0.012, 0.012, '#0b0b0c'); sBeam(P.trim, ...pt(0.1, lerp(q0, q1, 0.35)), ...pt(0.15, q1 + (q1 - q0) * 0.28), 0.02, 0.01, '#050506'); }
}
// round badge with an abstract emblem (a sun over a wave: the game's own invented marque)
function badge(S, p, n, r) {
  sDisc(S, p, n, r, r, 0.012, 16, CHROME); sDisc(S, along(p, n, 0.005), n, r * 0.82, r * 0.82, 0.008, 16, '#7d1420'); sDisc(S, along(p, n, 0.009), n, r * 0.4, r * 0.4, 0.008, 10, '#f3c14b');
}
function exhaust(S, x, y, z, r, hex = '#aab0b5') { sDisc(S, [x, y, z], [0, 0, -1], r, r, 0.12, 12, hex); sDisc(S, [x, y, z - 0.055], [0, 0, -1], r * 0.8, r * 0.8, 0.014, 12, '#050505'); }

function details(ctx) {
  const { P, s, sh, cab, hi } = ctx, D = s.det || {};
  const zA = cab.A[0], zD = cab.D[0], T = P.trim;
  if (!hi) {
    // far model: only what still reads at 60 m
    if (D.mirror !== null) sBox2(T, cab.hw(zA - 0.2, cab.yb(zA - 0.2)) + 0.13, cab.yb(zA - 0.2) + 0.09, zA - (D.mz ?? 0.22), 0.16, 0.11, 0.07, D.mirror?.black ? PLASTIC : '#6d7074');
    if (D.sill !== null) patch(T, sh, sh.uz(sh.zF - sh.arches[sh.arches.length - 1].r), sh.uz(sh.zR + sh.arches[0].r), sh.low(0) - 0.002, sh.low(0) + (D.sillH ?? 0.06), -0.004, 2, 1, PLASTIC);
    for (const d of D.doors || []) { const y0 = sh.low(d[1]) + 0.16; if (!sh.inArch(d[1]) || y0 > 0) seamZ(T, sh, [[d[1], Math.max(y0, sh.inArch(d[1]) ? sh.archY(sh.inArch(d[1]), d[1]) + 0.04 : 0)], [d[1], sh.edge(d[1]) - 0.03]], 0.012, GAP, 0.004); }
    return;
  }
  for (const d of D.doors || []) doorLine(ctx, d[0], d[1], sh.low(d[1]) + (d[2]?.y ?? 0.13), d[2]);
  for (const h of D.handles || []) handle(ctx, h[0], h[1], D.handleHex || CHROME, h[2]);
  if (D.mirror !== null) mirrorPod(ctx, zA - (D.mz ?? 0.22), D.mirror || {});
  if (D.wiper !== null) wipers(ctx, D.wiper);
  if (D.sill !== null) patch(T, sh, sh.uz(sh.zF - sh.arches[sh.arches.length - 1].r - 0.005), sh.uz(sh.zR + sh.arches[0].r + 0.005), sh.low(0) - 0.004, sh.low(0) + (D.sillH ?? 0.06), -0.006, 6, 1, PLASTIC);
  // bonnet and boot shut lines
  if (D.hood && !ctx.cut) { const [z1, q, qf] = D.hood, X = (z, k) => k * sh.sideX(Math.min(z, sh.cF), sh.edge(z) - sh.r); topStrip(T, sh, lineTo([zA + 0.02, X(zA, q)], [z1, X(z1, qf ?? q)], 14), 0.008, GAP); const n = 5, e = []; for (let i = 0; i <= n; i++) { const k = (qf ?? q) * (1 - i / n), b = D.hoodBow ?? 0.05; e.push([z1 + b * (1 - (1 - i / n) ** 2), X(z1, k)]); } topStrip(T, sh, e, 0.008, GAP); }
  if (D.trunk) { const [z1, q] = D.trunk, X = (z, k) => k * sh.sideX(Math.max(z, sh.cR), sh.edge(z) - sh.r); topStrip(T, sh, lineTo([zD - 0.02, X(zD, q)], [z1, X(z1, q)], 5), 0.008, GAP); }
  if (D.trunkCut) for (const [x, y0, y1] of D.trunkCut) seam(T, sh, lineTo([0, y0], [0, y1], 4).map(([, y]) => [sh.ux(x, y, false), y]), 0.008, GAP);
  if (D.fuel) { const [z, y, r] = D.fuel, sd = D.fuelSide ?? -1, S = new Soup(), pts = []; for (let i = 0; i <= 12; i++) { const a = i / 12 * TAU, k = Math.pow(Math.pow(Math.abs(Math.cos(a)), 4) + Math.pow(Math.abs(Math.sin(a)), 4), -0.25); pts.push([z + Math.cos(a) * r * k, y + Math.sin(a) * r * k]); } seamZ(S, sh, pts, 0.006, GAP, undefined, false); if (sd < 0) { S.mirror(0); const h = S.p.length / 2; for (const k of ['p', 'n', 'c']) S[k] = S[k].slice(h); } push(T, S); }
  // front wing cut above the bumper and bumper shut lines
  for (const l of D.lines || []) seam(T, sh, l.pts.map(([u, y]) => [u, typeof y === 'string' ? ctx.level(u, +y) : y]), l.w || 0.007, l.hex || GAP, l.off ?? 0.0022);
  for (const l of D.linesZ || []) seamZ(T, sh, l.pts, l.w || 0.007, l.hex || GAP, l.off ?? 0.0022);
  if (D.badgeF) { const y = D.badgeF; badge(T, [0, y, sh.nose(y) + (D.badgeOff ?? 0.004)], [0, 0, 1], 0.045); }
  if (D.badgeR) { const y = D.badgeR; badge(T, [0, y, sh.tail(y) - 0.004], [0, 0, -1], 0.04); }
  if (D.exhaust) for (const [x, y, r] of D.exhaust) exhaust(T, x, y, sh.P(sh.ux(Math.abs(x), y, false), y)[2] + (D.exIn ?? 0.03), r);
  if (D.antenna) { const [x, z] = D.antenna, y = sh.topY(z, x); sBeam(T, x, y, z, x, y + 0.75, z - 0.12, 0.007, 0.007, '#0d0d0e'); sCyl(T, x, y + 0.01, z, 0.014, 0.018, 0.03, 8, '#0d0d0e'); }
  if (D.fin) { const k = ctx.con.filter((c) => c.s === 1).pop(), p = cab.T(k, 0); sPill(P.body, 0, p[1] + 0.03, p[2] + 0.1, 0.03, 0.06, 0.16, 0.012, '#ffffff', 0.25); }
}
// black lower bumper, front lip and rear diffuser with exhausts
function valance({ P, sh, hi, level }, ex, hF = 0.06, hR = 0.11, xs = [0.52]) {
  patch(P.trim, sh, 0, 0.97, (u) => level(u, 0) - 0.006, (u) => level(u, 0) + hF * (1 - 0.6 * u), -0.012, hi ? 12 : 3, 1, PLASTIC);
  patch(P.trim, sh, 2.03, 3, (u) => level(u, 0) - 0.006, (u) => level(u, 0) + hR * smoothstep(2.0, 2.45, u), -0.012, hi ? 14 : 3, 1, PLASTIC);
  if (!hi) return;
  if (ex) for (const x of xs) { const m = P.trim.mark, y = sh.low(0) + 0.055, z = sh.P(sh.ux(x, y, false), y)[2]; sPill(P.trim, x, y, z - 0.01, 0.17, 0.065, 0.05, 0.03, CHROME); sPill(P.trim, x, y, z - 0.032, 0.145, 0.045, 0.02, 0.02, '#040404'); P.trim.mirror(m); }
}
function lightbar(c, z, w) {
  const { P, cab, hi, con } = c, k = con.filter((q) => q.s === 1).reduce((a, b) => (Math.abs(b.z - z) < Math.abs(a.z - z) ? b : a)), y = cab.T(k, 0)[1];
  if (hi) {
    sPill(P.trim, 0, y + 0.035, z, w, 0.045, 0.3, 0.02, '#17181b'); sBox2(P.trim, w * 0.42, y + 0.005, z, 0.06, 0.05, 0.2, '#0c0c0d');
    for (const [key, s] of [['sirenR', 1], ['sirenB', -1]]) { for (const x of [0.17, 0.3, 0.43]) sPill(P[key], s * w * x, y + 0.1, z, w * 0.115, 0.085, 0.25, 0.03, key === 'sirenR' ? '#ff2020' : '#2060ff'); }
    sPill(P.trim, 0, y + 0.1, z, w * 0.2, 0.08, 0.24, 0.025, '#e9edf0'); for (const s of [1, -1]) sPill(P.trim, s * w * 0.49, y + 0.1, z, 0.03, 0.085, 0.25, 0.01, '#17181b');
  } else { sBox(P.trim, 0, y + 0.035, z, w, 0.06, 0.28, '#17181b'); sBox(P.sirenR, w * 0.26, y + 0.1, z, w * 0.46, 0.09, 0.24, '#ff2020'); sBox(P.sirenB, -w * 0.26, y + 0.1, z, w * 0.46, 0.09, 0.24, '#2060ff'); }
}
function pushbar({ P, sh, hi }, y0, y1, x = 0.34) {
  const z = sh.nose((y0 + y1) / 2) + 0.1, h = '#101113';
  if (!hi) { for (const k of [1, -1]) sBox(P.trim, k * x, (y0 + y1) / 2, z, 0.07, y1 - y0, 0.05, '#2c2e31'); for (const t of [0.1, 0.5, 0.92]) sBox(P.trim, 0, lerp(y0, y1, t), z, x * 2, 0.06, 0.05, '#2c2e31'); return; }
  const m = P.trim.mark; sTube(P.trim, [[x, y0 - 0.06, z - 0.12], [x, y0, z], [x, y1 - 0.05, z + 0.01], [x * 0.9, y1, z - 0.01], [0, y1, z + 0.01]], 0.028, 6, h); sBeam(P.trim, x, y1 - 0.08, z, x + 0.02, y1 - 0.12, z - 0.16, 0.04, 0.04, h); P.trim.mirror(m);
  for (const t of [0.5, 0.72]) sBox(P.trim, 0, lerp(y0, y1, t), z, x * 2, 0.045, 0.03, h); sBox2(P.trim, x, lerp(y0, y1, 0.4), z + 0.03, 0.05, y1 - y0 - 0.12, 0.02, '#2c2e31');
  sPill(P.sirenR, 0.1, lerp(y0, y1, 0.86), z + 0.02, 0.13, 0.04, 0.04, 0.012, '#ff2020'); sPill(P.sirenB, -0.1, lerp(y0, y1, 0.86), z + 0.02, 0.13, 0.04, 0.04, 0.012, '#2060ff');
}
const livery = (c, rect, z0, z1, y0, y1, cab) => { for (const k of [1, -1]) flankDecal(c.P.decal, c.sh, z0, z1, y0, y1, rect, k, c.hi ? 14 : 8, cab ? c.cab : null); };
// box bumper of the older cars
function barBumper({ P, sh, hi }, front, y, h, hex, over = 0.05, rubber) {
  const a = front ? 0 : 2.06, b = front ? 0.94 : 3; const m = P.trim.mark, n = hi ? 9 : 6, pts = [];
  for (let i = 0; i <= n; i++) { const u = a + (b - a) * i / n; pts.push((hi ? [[-h / 2, 0.02], [-h * 0.46, -over * 0.8], [-h * 0.2, -over], [h * 0.2, -over], [h * 0.46, -over * 0.8], [h / 2, 0.02]] : [[-h / 2, 0], [-h * 0.35, -over], [h * 0.35, -over], [h / 2, 0]]).map(([dy, d]) => { const p = sh.P(u, y, d); return [p[0], y + dy, p[2]]; })); }
  P.trim.grid(pts, { hex });
  { const e = front ? n : 0, c = rgb(hex), l = pts[e]; for (let j = 1; j < l.length - 1; j++) { const q = [l[0], l[j], l[j + 1]]; P.trim.flat(...(front ? q : q.reverse()), null, c); } }
  if (rubber && hi) patch(P.trim, sh, a, b, y - h * 0.13, y + h * 0.13, -over - 0.006, 7, 1, rubber, false);
  P.trim.mirror(m);
}
// ----------------------------------------------------------------------------- the cars
// Heights in metres, z forward. `front` / `rear` openings use u 0 (centre line) .. 1 (corner), rows j of fy / ry.
const CAR_SPECS = {};
// Corsario: long roof line that runs into the boot, slim chrome grille, loop tail lamps
CAR_SPECS.sedan = {
  L: 4.7, W: 1.86, H: 1.46, clr: 0.22, wr: 0.34, ww: 0.23, wb: 2.78, ax: 0.05, cF: 1.88, cR: -1.79, nF: 3.0, nR: 3.6, r: 0.045,
  nose: [[0.2, 2.27], [0.3, 2.34], [0.45, 2.355], [0.58, 2.34], [0.68, 2.29], [0.76, 2.2]],
  tail: [[0.22, -2.24], [0.34, -2.33], [0.55, -2.35], [0.62, -2.31], [0.85, -2.32], [0.95, -2.27]],
  plan: [[-2.35, 0.95], [-1.4, 0.985], [0, 1], [1.4, 0.985], [1.88, 0.965], [2.4, 0.965]],
  sec: [[0, 0.93], [0.2, 0.96], [0.5, 0.982], [0.7, 1], [0.75, 0.985], [1, 0.94]],
  edge: [[-2.35, 0.95], [-1.5, 0.98], [0, 0.945], [1.22, 0.905], [1.9, 0.81], [2.35, 0.71]],
  crown: [[-2.3, 0], [-1.9, 0.03], [0, 0.03], [1.2, 0.07], [1.6, 0.055], [2.0, 0.02], [2.28, 0]],
  sv: [0.1, 0.22, 0.36, 0.52, 0.7, 0.75, 0.88],
  fy: [0.25, 0.345, 0.46, [0.485, 0.53], [0.54, 0.555], [0.6, 0.67], 0.655], ry: [0.32, 0.45, 0.55, 0.62, [0.73, 0.7], [0.86, 0.88], 0.895], lo: [2, 4, 6],
  front: [
    { kind: 'led', u0: 0.4, u1: 0.84, j0: 4, j1: 6, d: 0.075, lens: [0.2, 0.44], r: 0.044, wall: '#15171a', back: '#22252a' },
    { kind: 'grille', u0: 0, u1: 0.36, j0: 4, j1: 6, d: 0.05, bars: 4, barHex: '#4a4f55', frame: CHROME, frameW: 0.014 },
    { kind: 'grille', u0: 0, u1: 0.62, j0: 1, j1: 2, d: 0.07, bars: 2 },
  ],
  rear: [{ kind: 'tail', u0: 0.36, u1: 0.86, j0: 5, j1: 6, d: 0.035, sig: 'loop' }],
  cab: { A: [1.24], B: [0.34, 1.41], C: [-0.72, 1.42], D: [-1.62], w1: 0.7, pA: 0.055, pC: 0.15, windows: [[-0.17, 1.1], [-1.3, -0.24]], pillars: [[-0.24, -0.17]], frameHex: CHROME, arch: 0.035, bowF: 0.2, bowR: 0.14, rB: 0.16, rC: 0.22 },
  power: { id: 'i4t', at: 'front', rot: -Math.PI / 2, k: 0.94, fits: ['i4', 'i4t', 'v6', 'd4t', 'ev', 'candela'] }, towbar: [0, 0.4, -2.46],
  det: { doors: [[0.98, -0.2], [-0.24, -1.12, { lean: 0 }]], handles: [[-0.06, 0.8], [-0.98, 0.82]], hood: [2.1, 0.86, 0.86], trunk: [-2.24, 0.84], trunkCut: [[0.44, 0.62, 0.92]], fuel: [-1.42, 0.8, 0.07], badgeR: 0.79, badgeF: 0.655, fin: true,
    lines: [{ pts: [[2.16, 0.6], [2.4, 0.6], [2.7, 0.6], [3, 0.6]] }, { pts: [[0.84, 0.53], [0.93, 0.52], [1, 0.5], [1.02, 0.46]] }] },
  seat: [0.4, 0.42, -0.15], rearSeat: [-0.95, 0.62], plates: { f: 0.42, r: 0.67, fo: 0.012 },
  marks: { engine: { z: 1.75, y: 0.9 } },
  extra: (c) => { valance(c, 1); },
};
// Gato: tall city hatch, round eyes, glass roof
CAR_SPECS.compact = {
  L: 3.85, W: 1.74, H: 1.5, clr: 0.21, wr: 0.31, ww: 0.2, wb: 2.42, ax: 0.03, cF: 1.63, cR: -1.57, nF: 2.7, nR: 3.4, r: 0.05, flare: 0.028,
  nose: [[0.2, 1.85], [0.32, 1.92], [0.5, 1.93], [0.64, 1.87], [0.76, 1.76]],
  tail: [[0.22, -1.86], [0.36, -1.93], [0.52, -1.935], [0.58, -1.9], [0.8, -1.9], [0.95, -1.86]],
  plan: [[-1.95, 0.96], [-1.2, 0.99], [0, 1], [1.2, 0.985], [1.95, 0.96]],
  sec: [[0, 0.93], [0.3, 0.965], [0.55, 0.985], [0.66, 1], [0.72, 0.985], [1, 0.93]],
  edge: [[-1.95, 0.955], [-1.2, 0.965], [0.1, 0.925], [1.0, 0.89], [1.55, 0.8], [1.93, 0.68]],
  crown: [[-1.86, 0], [-1.4, 0.02], [0, 0.02], [1.0, 0.065], [1.35, 0.052], [1.65, 0.02], [1.86, 0]],
  sv: [0.1, 0.24, 0.4, 0.55, 0.66, 0.72, 0.86],
  fy: [0.25, 0.36, 0.43, 0.49, 0.55, 0.6, 0.63], ry: [0.3, 0.42, 0.5, 0.57, 0.68, 0.8, 0.87], lo: [2, 4, 6],
  front: [
    { kind: 'led', make: petalLamp, u0: 0.42, u1: 0.84, j0: 3, j1: 6, d: 0.045, back: '#1d2023' },
    { kind: 'grille', u0: 0, u1: 0.42, j0: 1, j1: 2, d: 0.06, bars: 3, frame: CHROME, frameW: 0.011 },
  ],
  rear: [{ kind: 'round', flush: true, u0: 0.5, u1: 0.95, j0: 5, j1: 7, cx: [[0.69, 0.4, 0.075]], make: roundTail }],
  cab: { A: [1.1], B: [0.42, 1.43], C: [-1.22, 1.45], D: [-1.66], w1: 0.72, pA: 0.055, pC: 0.17, windows: [[-0.28, 1.0], [-1.45, -0.36]], pillars: [[-0.36, -0.28]], arch: 0.04, bowF: 0.17, bowR: 0.17, rB: 0.16, rC: 0.16, rg0: 0.2, rg1: 0.8, cBlend: 0.3, tum: 1.4, wr: 0.06, hex: '#efe8d8', sideHex: '#efe8d8', fixed: true,
    roof: (a, b, q) => (a.s === 1 && b.s === 1 && a.f > 0.1 && b.f < 0.62 && a.z < 0.3 && a.z > -0.75 && q <= 0.6 ? 'glass' : null) },
  power: { id: 'i4', at: 'front', rot: -Math.PI / 2, k: 0.86, zf: 1.72, zb: 1.04, fits: ['i3', 'i4', 'i4t', 'ev', 'candela'] },
  det: { doors: [[0.9, -0.32, { lean: 0.04 }]], handles: [[-0.18, 0.79]], hood: [1.7, 0.88, 0.9], fuel: [-1.3, 0.79, 0.065], badgeF: 0.62, badgeR: 0.74, mirror: { w: 0.16, h: 0.12 }, wiper: { single: true },
    linesZ: [{ pts: [[1.02, 0.86], [0.92, 0.82]] }], lines: [{ pts: [[2.2, 0.575], [2.45, 0.575], [3, 0.575]] }] },
  seat: [0.36, 0.42, -0.25], rearSeat: [-1.15, 0.62], plates: { f: 0.41, r: 0.63 }, marks: { engine: { z: 1.5, y: 0.85 } }, rimColor: '#d3d8dc', wheelStyle: 'steel', innerHex: '#3a3230', seatHex: '#7a4a38',
  extra: (c) => { valance(c, 0, 0.05, 0.1); if (c.hi) { pulga(c); exhaust(c.P.trim, -0.45, 0.25, -1.87, 0.032); // small roof spoiler
    const k = c.con.filter((q) => q.s === 1).pop(), p = c.cab.T(k, 0); sPill(c.P.bodyF, 0, p[1] + 0.004, p[2] - 0.01, 1.0, 0.03, 0.18, 0.012, '#efe8d8', -0.12); sBox(c.P.tail, 0, p[1] - 0.014, p[2] - 0.105, 0.3, 0.016, 0.01, RED); sBeam(c.P.trim, 0, 0.99, -1.86, -0.34, 1.12, -1.79, 0.014, 0.014, '#0b0b0c'); } },
};
function pulga({ P, sh }) { // rubber strips with a bright insert, fog lamps low in the corners, a cooling slot over the badge
  const T = P.trim, U = (x, y) => sh.ux(x, y);
  for (const [z0, z1] of [[0.86, -0.3], [-0.36, -0.86]]) { seamZ(T, sh, lineTo([z0, 0.5], [z1, 0.5], 5), 0.055, PLASTIC, 0.009); seamZ(T, sh, lineTo([z0 - 0.02, 0.503], [z1 + 0.02, 0.503], 5), 0.011, CHROME, 0.0115); }
  for (const f of [true, false]) { const y = f ? 0.36 : 0.43, m = T.mark; for (const [d, h, c] of [[-0.012, 0.032, PLASTIC], [-0.015, 0.006, CHROME]]) if (!f) patch(T, sh, sh.uz(-1.72), sh.ux(0.36, 0.5, false), 0.5 - h, 0.5 + h, d, 5, 1, c, false); T.mirror(m);
    if (f) for (const s of [1, -1]) { const u = U(0.66, y), p = sh.P(u, y), n = norm([s * 0.3, 0, 1]), q = [p[0] * s, y, p[2] + 0.004]; sRing(T, q, n, 0.044, 0.007, 16, CHROME); sDisc(T, along(q, n, -0.012), n, 0.043, 0.043, 0.014, 14, '#0b0c0d'); sDome(P.head, q, n, 0.036, 0.012, 12, '#ffe9a8'); } }
  patch(T, sh, 0, U(0.26, 0.69), 0.684, 0.7, -0.003, 4, 1, GAP);
}
function petalLamp({ P, hi }, o) { // three upright petals that grow outwards, amber foot: the face of the Pulga
  const X = (k) => o.u0 + (o.u1 - o.u0) * k;
  if (!hi) { both(P, 'head', (S) => quadIn(S, o, X(0.05), X(0.95), 0.25, 0.92, -0.012, LENS, 2)); both(P, 'ind', (S) => quadIn(S, o, X(0.05), X(0.95), 0.05, 0.2, -0.012, AMBER, 1)); return; }
  both(P, 'head', (S) => { for (const [a, b, t] of [[0.05, 0.31, 0.5], [0.37, 0.63, 0.36], [0.69, 0.95, 0.24]]) quadIn(S, o, X(a), X(b), t, 0.92, o.d * 0.2, LENS, 2); });
  both(P, 'trim', (S) => { for (const k of [0.34, 0.66]) quadIn(S, o, X(k - 0.02), X(k + 0.02), 0.1, 0.95, o.d * 0.1, CHROME, 1); });
  both(P, 'ind', (S) => quadIn(S, o, X(0.05), X(0.95), 0.04, 0.13, o.d * 0.2, AMBER, 3));
}
function roundTail({ P, hi }, o) {
  const [x, t, r] = o.c[0];
  if (!hi) { both(P, 'tail', (S) => sDisc(S, along(o.at(x, t), o.nrm(x, t), -0.02), o.nrm(x, t), r * 1.1, r * 1.1, 0.05, 8, RED)); return; }
  const n = o.nrm(x, t), p = o.at(x, t), e = o.at(x, t + 0.95), f = o.at(x, t - 0.85);
  both(P, 'trim', (S) => { sRing(S, p, n, r * 1.05, 0.011, 20, CHROME); sDisc(S, along(p, n, -0.03), n, r, r, 0.05, 18, REDDK); });
  both(P, 'tail', (S) => { sRing(S, along(p, n, 0.004), n, r * 0.8, r * 0.13, 20, RED); sDome(S, along(p, n, 0), n, r * 0.4, 0.012, 12, RED); });
  both(P, 'ind', (S) => sDome(S, along(e, n, -0.004), n, r * 0.45, 0.014, 12, AMBER)); both(P, 'rev', (S) => sDome(S, along(f, n, -0.004), n, r * 0.4, 0.012, 12, '#ffffff'));
}

// Palmera: upright old-school cab, square lamps, bar bumpers
CAR_SPECS.taxi = {
  L: 4.75, W: 1.88, H: 1.52, clr: 0.24, wr: 0.34, ww: 0.23, wb: 2.8, ax: 0.05, cF: 1.88, cR: -1.8, nF: 6, nR: 7, r: 0.032, flare: 0.012,
  nose: [[0.24, 2.27], [0.45, 2.31], [0.7, 2.3], [0.82, 2.26]], tail: [[0.26, -2.27], [0.5, -2.32], [0.9, -2.31], [0.97, -2.28]],
  plan: [[-2.35, 0.955], [-1.4, 0.99], [0, 1], [1.4, 0.99], [2.4, 0.955]],
  sec: [[0, 0.945], [0.3, 0.98], [0.6, 1], [0.66, 0.99], [1, 0.95]],
  edge: [[-2.35, 0.955], [-1.5, 0.97], [0, 0.95], [1.15, 0.925], [1.9, 0.87], [2.32, 0.815]],
  crown: [[-2.28, 0], [-2.0, 0.02], [0, 0.02], [1.2, 0.045], [1.9, 0.04], [2.26, 0]],
  sv: [0.12, 0.26, 0.42, 0.6, 0.66, 0.78, 0.9],
  fy: [0.3, 0.42, 0.5, 0.56, 0.62, 0.745, 0.765], ry: [0.32, 0.44, 0.54, 0.62, 0.72, 0.86, 0.9], lo: [2, 4, 6],
  front: [
    { kind: 'led', make: squareLamp, u0: 0.42, u1: 0.72, j0: 4, j1: 6, d: 0.05 },
    { kind: 'grille', u0: 0, u1: 0.4, j0: 4, j1: 6, d: 0.05, bars: 2, barHex: '#30343a', vert: 9, frame: CHROME, frameW: 0.022 },
  ],
  rear: [{ kind: 'tail', u0: 0.42, u1: 0.72, j0: 4, j1: 6, d: 0.03, sig: 'cells', cells: 3, rev: [0.0, 0.31, 0.02, 0.1], ind: [0.69, 1, 0.12, 0.88] }],
  cab: { A: [1.18], B: [0.5, 1.46], C: [-0.92, 1.47], D: [-1.5], w1: 0.78, pA: 0.055, pC: 0.2, windows: [[-0.14, 1.06], [-1.2, -0.21]], pillars: [[-0.21, -0.14]], frameHex: CHROME, arch: 0.02, bowF: 0.12, bowR: 0.08, rB: 0.09, rC: 0.1, cBlend: 0.3, tum: 1.1, crown: 0.03 },
  power: { id: 'd4t', at: 'front', k: 0.94, fits: ['i4', 'i4t', 'i6', 'v6', 'd4t', 'ev', 'candela'] }, towbar: [0, 0.4, -2.46],
  det: { doors: [[0.98, -0.175], [-0.215, -1.12, { lean: 0 }]], handles: [[-0.05, 0.82], [-0.97, 0.83]], hood: [2.2, 0.9], trunk: [-2.25, 0.9], trunkCut: [[0.72, 0.56, 0.95]], fuel: [-1.42, 0.82, 0.07], badgeR: null, antenna: [0.55, -1.75], mirror: { w: 0.15, h: 0.12, black: true, deep: 0.7 },
    linesZ: [{ pts: [[0.98, 0.56], [0.0, 0.56], [-0.9, 0.56]], w: 0.035, hex: '#141517', off: 0.007 }] },
  seat: [0.4, 0.42, -0.15], rearSeat: [-0.95, 0.62], plates: { f: 0.47, r: 0.66, fo: 0.075 }, marks: { engine: { z: 1.8, y: 0.9 } }, rimColor: '#e4e7ea', wheelStyle: 'steel', seatHex: '#4a4038',
  extra: (c) => {
    const { P, hi } = c; barBumper(c, true, 0.43, 0.17, hi ? '#c9ced3' : '#a9aeb3', 0.055, '#141517'); barBumper(c, false, 0.43, 0.17, hi ? '#c9ced3' : '#a9aeb3', 0.055, '#141517');
    livery(c, R_TAXI, 0.95, -0.88, 0.6, 0.79);
    const y = 1.505, z = 0.02; // roof sign
    sPill(P.trim, 0, y + 0.015, z, 0.7, 0.03, 0.26, 0.01, '#131416'); sPill(P.trim, 0, y + 0.13, z, 0.64, 0.2, 0.15, 0.03, '#f2b705');
    addDecal(P.sign, 0, y + 0.13, z + 0.079, 0.58, 0.165, 'F', R_SIGN); addDecal(P.sign, 0, y + 0.13, z - 0.079, 0.58, 0.165, 'B', R_SIGN);
    if (hi) { exhaust(P.trim, -0.5, 0.27, -2.27, 0.03); }
  },
};
function squareLamp({ P, hi }, o) {
  const X = (k) => o.u0 + (o.u1 - o.u0) * k;
  if (!hi) { both(P, 'head', (S) => quadIn(S, o, X(0), X(0.76), 0.08, 0.92, -0.012, LENS, 2)); both(P, 'ind', (S) => quadIn(S, o, X(0.78), X(1), 0.08, 0.92, -0.012, AMBER, 1)); return; }
  both(P, 'head', (S) => { for (const [a, b] of [[0.04, 0.37], [0.41, 0.74]]) quadIn(S, o, X(a), X(b), 0.12, 0.88, o.d * 0.35, LENS, 2); });
  both(P, 'trim', (S) => { for (const [a, b] of [[0, 0.04], [0.37, 0.41], [0.74, 0.79]]) quadIn(S, o, X(a), X(b), 0, 1, o.d * 0.15, CHROME, 1); quadIn(S, o, X(0), X(1), 0, 0.09, o.d * 0.12, CHROME, 3); quadIn(S, o, X(0), X(1), 0.91, 1, o.d * 0.12, CHROME, 3); for (const x of [0.2, 0.575]) { const p = o.at(X(x), 0.5, o.d * 0.3), n = o.nrm(X(x), 0.5); sRing(S, p, n, 0.045, 0.004, 14, '#8f969c', 4); } });
  both(P, 'ind', (S) => quadIn(S, o, X(0.8), X(0.99), 0.1, 0.9, o.d * 0.2, AMBER, 2));
}

// Mantarraya: mid-engined wedge, wings higher than the bonnet, side intakes
CAR_SPECS.sports = {
  L: 4.5, W: 2.0, H: 1.16, clr: 0.13, wr: 0.35, ww: 0.28, wb: 2.66, ax: -0.05, gap: 0.04, cF: 1.71, cR: -1.8, nF: 2.5, nR: 4, r: 0.055, flare: 0.045, flareW: 0.3, blend: 0.72,
  nose: [[0.12, 2.12], [0.18, 2.22], [0.3, 2.25], [0.4, 2.22], [0.5, 2.1], [0.6, 1.95]], tail: [[0.16, -2.06], [0.3, -2.2], [0.6, -2.25], [0.8, -2.24], [0.93, -2.14]],
  plan: [[-2.26, 0.96], [-1.4, 1], [-0.7, 0.985], [0.2, 0.935], [0.8, 0.945], [1.3, 0.975], [2.3, 0.96]],
  sec: [[0, 0.93], [0.3, 0.945], [0.55, 0.955], [0.75, 0.98], [0.82, 1], [0.9, 0.99], [1, 0.95]],
  edge: [[-2.25, 0.9], [-1.7, 0.945], [-1.2, 0.93], [-0.5, 0.83], [0.2, 0.765], [0.8, 0.775], [1.28, 0.805], [1.72, 0.69], [2.0, 0.56], [2.25, 0.44]],
  crown: [[-2.2, 0], [-1.9, -0.02], [-1.2, 0.0], [0.6, 0], [1.05, -0.04], [1.4, -0.09], [1.75, -0.06], [2.15, 0]],
  sv: [0.12, 0.3, 0.5, 0.66, 0.78, 0.84, 0.92],
  fy: [0.165, 0.235, 0.28, [0.31, 0.35], [0.325, 0.44], [0.345, 0.5], [0.36, 0.54]], ry: [0.3, 0.42, 0.55, 0.68, 0.76, 0.81, 0.86], lo: [2, 5],
  front: [
    { kind: 'led', make: slashLamp, u0: 0.56, u1: 0.84, j0: 4, j1: 7, d: 0.06, wall: '#0c0d0f', back: '#17191c' },
    { kind: 'grille', u0: 0, u1: 0.3, j0: 1, j1: 3, d: 0.12, bars: 2, barHex: '#1c1e21' },
    { kind: 'grille', u0: 0.38, u1: 0.78, j0: 1, j1: 3, d: 0.12, bars: 3, barHex: '#1c1e21' },
  ],
  rear: [{ kind: 'tail', u0: 0.5, u1: 0.9, j0: 4, j1: 6, d: 0.045, sig: 'cells', cells: 4, rev: [0.02, 0.23, 0.0, 0.1], ind: [0.77, 0.98, 0.12, 0.88] }, { kind: 'grille', u0: 0, u1: 0.8, j0: 2, j1: 3, d: 0.08, bars: 3 }],
  cab: { A: [1.12], B: [0.08, 1.1], C: [-0.62, 1.11], D: [-1.72], w1: 0.58, pA: 0.05, pC: 0.2, windows: [[-0.5, 1.0]], arch: 0.025, bowF: 0.3, bowR: 0.0, rB: 0.2, rC: 0.3, cBlend: 0.5, hex: '#0b0c0e', sideHex: '#ffffff', frameHex: '#0b0c0e', rg0: 0.02, rg1: 0.3, ins: 0.05, tum: 1.1, crown: 0.045, roofTaper: 0.12,
    roof: (a, b, q) => (a.s === 2 && a.f > 0.15 ? 'body' : null) },
  power: { id: 'v10', at: 'cover', f0: 0.2, k: 0.92, y: 0.56, z: -1.42, zb: -2.06, fits: ['v6', 'v8', 'v10', 'v12', 'i4t', 'candela'] }, zBack: -0.84,
  det: { doors: [[0.72, -0.5, { lean: -0.1, leanR: -0.12, y: 0.16 }]], handles: [], hood: [1.86, 0.8, 0.45], hoodBow: 0.12, badgeR: null, badgeF: null, mirror: { dx: 0.22, dy: 0.08, w: 0.2, h: 0.09, black: true }, sillH: 0.09, wiper: { single: true }, fuel: [-1.15, 0.86, 0.06] },
  seat: [0.4, 0.2, -0.38], lowSeat: true, plates: { f: 0.255, r: 0.62, fo: 0.02 }, marks: { engine: { z: -1.4, y: 0.85 } }, rimColor: '#6b7076', wheelStyle: 'sport', rearWide: 1.15, occScale: 0.92, innerHex: '#17171a', seatHex: '#2a2a2e',
  extra(c) {
    const { P, sh, cab, hi } = c, T = P.trim;
    valance(c, 0, 0.045, 0.14);
    // side intake: dark scoop behind the door with two body-colour blades
    const z0 = -0.56, z1 = -0.93, m = P.body.mark, yi = (u) => lerp(0.3, 0.36, clamp01((u - sh.uz(z0)) / (sh.uz(z1) - sh.uz(z0)))), ya = (u) => lerp(0.5, 0.72, clamp01((u - sh.uz(z0)) / (sh.uz(z1) - sh.uz(z0))));
    patch(T, sh, sh.uz(z0), sh.uz(z1), yi, ya, -0.004, hi ? 4 : 1, 1, '#050506');
    if (hi) for (const t of [0.35, 0.68]) { const pt = []; for (let i = 0; i <= 3; i++) { const z = lerp(z0, z1, i / 3), u = sh.uz(z), y = lerp(yi(u), ya(u), t), x = sh.sideX(z, y); pt.push([[x - 0.005, y - 0.012, z], [x + 0.03 * (i / 3) + 0.006, y, z], [x - 0.005, y + 0.012, z]]); } P.body.grid(pt, {}); }
    P.body.mirror(m);
    // bonnet vents
    if (hi) for (const s of [0.6]) topStrip(T, sh, [[1.55, s * 0.85], [1.28, s]], 0.05, '#08090a', 0.005);
    // engine cover: five ribs that fan out backwards like the wings of a ray, over a dark well
    if (hi) { const at = (z) => { const k = c.con.reduce((a, b) => (Math.abs(b.z - z) < Math.abs(a.z - z) ? b : a)); return cab.T(k, 0)[1] + (z - k.z) * 0.22; }, za = -0.92, zb = -1.78, ya = at(za), yb = at(zb); for (const q of [-2, -1, 0, 1, 2]) sBeam(q ? P.hoodF : P.hood, q * 0.13, ya + 0.02, za, q * 0.215, yb + 0.035, zb, q ? 0.03 : 0.07, q ? 0.045 : 0.06, q ? '#0a0b0c' : '#ffffff'); }
    // wing on two swan supports
    const wy = 1.05, wz = -2.02; const wing = (S, hex) => { const pt = []; const n = hi ? 8 : 2; for (let i = 0; i <= n; i++) { const x = lerp(0.92, -0.92, i / n), b = 0.03 * (1 - (x / 0.92) ** 2); pt.push([[x, wy + 0.012 + b, wz + 0.17], [x, wy + 0.03 + b, wz + 0.08], [x, wy + 0.035 + b, wz - 0.08], [x, wy + 0.055 + b, wz - 0.18], [x, wy + 0.035 + b, wz - 0.175], [x, wy + 0.0 + b, wz - 0.02], [x, wy + 0.012 + b, wz + 0.17]]); } S.grid(pt, { hex, flip: true }); };
    wing(P.body, '#ffffff');
    const mt = T.mark; sBeam(T, 0.55, 0.9, wz + 0.1, 0.55, wy + 0.02, wz - 0.03, 0.025, 0.12, '#0c0d0e'); sPill(P.body, 0.92, wy + 0.0, wz, 0.02, 0.13, 0.34, 0.008, '#ffffff'); sPill(P.body, -0.92, wy + 0.0, wz, 0.02, 0.13, 0.34, 0.008, '#ffffff'); T.mirror(mt);
    if (hi) { for (const x of [0.13, -0.13]) exhaust(T, x, 0.34, -2.2, 0.06, '#8d857c'); for (const x of [0.2, 0.42, 0.62]) sBox2(T, x, 0.2, -2.12, 0.012, 0.12, 0.2, '#0c0d0e');  }
  },
};
function slashLamp({ P, hi }, o) {
  const X = (k) => o.u0 + (o.u1 - o.u0) * k;
  if (!hi) { both(P, 'head', (S) => quadIn(S, o, X(0), X(1), 0.25, 0.9, -0.012, LENS, 2)); return; }
  both(P, 'head', (S) => { quadIn(S, o, X(0.02), X(0.98), 0.72, 0.92, o.d * 0.15, '#ffffff', 5); quadIn(S, o, X(0.88), X(0.98), 0.1, 0.72, o.d * 0.15, '#ffffff', 1); for (const k of [0.25, 0.5, 0.72]) { const n = o.nrm(X(k), 0.4); sDome(S, o.at(X(k), 0.38, o.d * 0.7), n, 0.027, 0.016, 10, LENS); } });
  both(P, 'trim', (S) => { for (const k of [0.25, 0.5, 0.72]) sRing(S, o.at(X(k), 0.38, o.d * 0.68), o.nrm(X(k), 0.4), 0.032, 0.005, 12, '#a9afb5', 4); });
  both(P, 'ind', (S) => quadIn(S, o, X(0.02), X(0.8), 0.04, 0.14, o.d * 0.15, AMBER, 4));
}

// Tronador: long bonnet, fastback, hips over the rear wheels, chrome bumpers, four round eyes in a black mask
CAR_SPECS.muscle = {
  L: 4.9, W: 1.96, H: 1.34, clr: 0.21, wr: 0.36, ww: 0.29, wb: 2.86, ax: 0.1, gap: 0.05, cF: 1.96, cR: -1.78, nF: 7, nR: 7, r: 0.045, flare: 0.012,
  nose: [[0.2, 2.3], [0.4, 2.36], [0.6, 2.4], [0.8, 2.445], [0.86, 2.43]], tail: [[0.24, -2.3], [0.45, -2.38], [0.7, -2.42], [0.92, -2.45], [0.98, -2.43]],
  plan: [[-2.46, 0.965], [-1.3, 1.005], [-0.3, 0.965], [0.4, 0.965], [1.5, 0.995], [2.45, 0.965]],
  sec: [[0, 0.93], [0.25, 0.955], [0.5, 0.975], [0.64, 1], [0.7, 0.988], [1, 0.945]],
  edge: [[-2.45, 0.985], [-1.9, 0.975], [-1.2, 0.985], [-0.4, 0.9], [0.4, 0.885], [0.92, 0.895], [1.6, 0.88], [2.45, 0.85]],
  crown: [[-2.4, 0], [-2.0, 0.015], [0, 0.02], [0.9, 0.05], [1.8, 0.05], [2.42, 0]],
  sv: [0.12, 0.28, 0.46, 0.64, 0.7, 0.8, 0.9],
  fy: [0.26, 0.34, 0.46, 0.55, 0.57, 0.765, 0.785], ry: [0.32, 0.44, 0.52, 0.58, 0.68, 0.84, 0.88], lo: [2, 4, 6],
  front: [{ kind: 'grille', x0: 0, x1: 0.9, j0: 5, j1: 6, d: 0.09, bars: 6, barHex: '#1d2023', barT: 0.16, frame: '#0b0b0c', frameW: 0.012 },
    { kind: 'round', flush: true, x0: 0.5, x1: 0.9, j0: 5, j1: 6, cx: [[0.79, 0.5, 0.084], [0.6, 0.5, 0.084]], markX: 1, mark: [0.62, -1.0], ringHex: CHROME }],
  rear: [{ kind: 'tail', x0: 0.26, x1: 0.9, j0: 5, j1: 6, d: 0.05, sig: 'cells', cells: 3, rev: [0, 0.32, 0.0, 0.1], ind: [0.7, 0.96, 0.14, 0.86], back: '#050506' }],
  cab: { A: [0.96], B: [0.14, 1.28], C: [-0.55, 1.29], D: [-2.05], w1: 0.68, pA: 0.05, pC: 0.2, windows: [[-0.42, 0.86], [-0.98, -0.5]], arch: 0.02, bowF: 0.16, bowR: 0.02, rB: 0.12, rC: 0.3, frameHex: CHROME, tum: 1.15, crown: 0.03, rg0: 0.06, rg1: 0.8, cBlend: 0.4 },
  power: { id: 'v8', at: 'front', k: 1.04, fits: ['i6', 'v6', 'v8', 'v12', 'i4t', 'candela'] },
  det: { doors: [[0.8, -0.46, { lean: 0.02 }]], handles: [[-0.3, 0.77]], hood: [2.36, 0.88], trunk: null, trunkCut: [[0.8, 0.86, 0.97]], fuel: null, badgeF: null, badgeR: null, mirror: { w: 0.15, h: 0.11 }, exhaust: null },
  seat: [0.4, 0.38, -0.3], lowSeat: true, plates: { f: 0.33, r: 0.76, fo: 0.01, ro: 0.014 }, marks: { engine: { z: 1.6, y: 0.95 } }, rimColor: '#dfe3e6', wheelStyle: 'muscle', rearWide: 1.12, innerHex: '#231a16', seatHex: '#1b1816',
  extra(c) {
    const { P, sh, cab, con, hi } = c, T = P.trim, cr = hi ? '#e6eaed' : '#b9bec3';
    barBumper(c, true, 0.47, 0.13, cr, 0.075); barBumper(c, false, 0.49, 0.13, cr, 0.075);
    if (hi) { both(P, 'ind', (S) => sPill(S, 0.62, 0.36, 2.33, 0.17, 0.05, 0.04, 0.02, AMBER)); sBox2(T, 0.3, 0.47, 2.46, 0.05, 0.16, 0.04, cr); for (const x of [0.5, -0.5]) { exhaust(T, x, 0.26, -2.28, 0.04); exhaust(T, x * 1.2, 0.26, -2.28, 0.04); } }
    // bonnet scoop
    const y = sh.topY(1.55, 0); if (hi) { const pt = [], n = 8; for (const [z, w, h] of [[1.12, 0.2, 0.004], [1.3, 0.26, 0.05], [1.75, 0.3, 0.09], [1.92, 0.3, 0.085]]) { const r = []; for (let i = 0; i <= n; i++) { const a = Math.PI * i / n, k = Math.pow(Math.pow(Math.abs(Math.cos(a)), 4) + Math.pow(Math.abs(Math.sin(a)), 4), -0.25); r.push([Math.cos(a) * k * w, sh.topY(z, Math.cos(a) * k * w) - 0.004 + Math.sin(a) * k * h, z]); } pt.push(r); } P.body.grid(pt, { flip: true }); sPill(T, 0, sh.topY(1.92, 0) + 0.04, 1.915, 0.5, 0.06, 0.02, 0.02, '#050506'); } else sBox(P.body, 0, y + 0.04, 1.55, 0.58, 0.08, 0.7, '#ffffff');
    // twin stripes over bonnet, roof and tail
    const w = 0.15, x = 0.17, ST = '#f1efe6';
    const st = (z0, z1) => topStrip(T, sh, lineTo([z0, x], [z1, x], hi ? 7 : 3), w, ST, hi ? 0.004 : 0.012);
    st(2.42, hi ? 1.95 : 1.1); if (hi) { st(1.12, 1.0); } st(-2.12, -2.42);
    { const pts = con.filter((k) => k.s === 1), m = T.mark, g = pts.map((k) => { const h = cab.hw(k.z, k.y); return [x + w / 2, x - w / 2].map((q) => { const p = cab.T(k, q / h); return [p[0], p[1] + 0.005, p[2]]; }); }); T.grid(g, { hex: ST }); T.mirror(m); }
    if (hi) { const m = T.mark; const g = []; for (const [z, h] of [[1.92, 0.085], [1.75, 0.09], [1.3, 0.05], [1.12, 0.006]]) g.push([x + w / 2, x - w / 2].map((q) => [q, sh.topY(z, q) + h * 0.985 + 0.004, z])); T.grid(g, { hex: ST }); T.mirror(m); }
    // boot lip
    { const g = [], n = hi ? 6 : 2; for (let i = 0; i <= n; i++) { const X = 0.9 * (1 - i / n), y0 = sh.topY(-2.36, X); g.push([[X, y0 - 0.01, -2.26], [X, y0 + 0.045, -2.42], [X, y0 + 0.04, -2.455], [X, y0 - 0.03, -2.44]]); } const m = P.body.mark; P.body.grid(g, { sym: true, flip: true }); P.body.mirror(m); }
    if (hi) for (const s of [0.74, 0.62]) seamZ(T, sh, [[-0.72 - (s - 0.6) * 0.3, s], [-0.92 - (s - 0.6) * 0.3, s + 0.005]], 0.05, '#0a0a0b', 0.004); // vents ahead of the rear wheel
  },
};

// Patrulla: big saloon with raised hips, push bar and light bar
CAR_SPECS.police = {
  L: 4.95, W: 1.95, H: 1.66, clr: 0.22, wr: 0.35, ww: 0.25, wb: 2.9, ax: 0.08, cF: 1.96, cR: -1.82, nF: 4.2, nR: 4.4, r: 0.04, flare: 0.034, flareW: 0.2,
  nose: [[0.2, 2.36], [0.32, 2.44], [0.5, 2.46], [0.68, 2.43], [0.8, 2.34]], tail: [[0.22, -2.34], [0.36, -2.43], [0.6, -2.46], [0.64, -2.42], [0.88, -2.43], [0.99, -2.38]],
  plan: [[-2.46, 0.95], [-1.4, 0.99], [0, 0.985], [1.5, 0.99], [2.46, 0.955]],
  sec: [[0, 0.93], [0.22, 0.955], [0.46, 0.965], [0.6, 0.99], [0.66, 1], [0.72, 0.985], [1, 0.935]],
  edge: [[-2.46, 1.0], [-1.6, 1.0], [-0.6, 0.955], [0.6, 0.935], [1.3, 0.925], [1.95, 0.865], [2.46, 0.79]],
  crown: [[-2.4, 0], [-2.0, 0.02], [0, 0.03], [1.2, 0.065], [1.9, 0.06], [2.38, 0]],
  sv: [0.1, 0.24, 0.42, 0.58, 0.66, 0.72, 0.88],
  fy: [0.26, 0.36, 0.45, 0.53, [0.58, 0.6], [0.7, 0.72], 0.735], ry: [0.34, 0.48, 0.58, 0.66, 0.72, [0.86, 0.88], 0.92], lo: [2, 4, 6],
  front: [
    { kind: 'led', u0: 0.44, u1: 0.8, j0: 5, j1: 6, d: 0.07, lens: [0.25, 0.55], r: 0.043, wall: '#101214', back: '#17191c' },
    { kind: 'grille', u0: 0, u1: 0.4, j0: 3, j1: 6, d: 0.07, bars: 5, barHex: '#1b1d20', frame: '#0c0d0f' },
    { kind: 'grille', u0: 0, u1: 0.6, j0: 1, j1: 2, d: 0.07, bars: 2 },
  ],
  rear: [{ kind: 'tail', u0: 0.42, u1: 0.84, j0: 5, j1: 6, d: 0.035, sig: 'bars' }],
  cab: { A: [1.3], B: [0.42, 1.43], C: [-0.8, 1.45], D: [-1.62], w1: 0.72, pA: 0.055, pC: 0.17, windows: [[-0.17, 1.16], [-1.3, -0.24]], pillars: [[-0.24, -0.17]], arch: 0.03, bowF: 0.18, bowR: 0.12, rB: 0.13, rC: 0.18 },
  power: { id: 'v6', at: 'front', k: 0.96, zb: 1.24, fits: ['i4t', 'v6', 'v8', 'candela'] },
  det: { doors: [[1.02, -0.2], [-0.24, -1.16, { lean: 0 }]], handles: [[-0.05, 0.82, 0.18], [-0.99, 0.84, 0.18]], handleHex: '#17181a', hood: [2.24, 0.86, 0.86], trunk: [-2.36, 0.84], trunkCut: [[0.62, 0.64, 0.97]], fuel: [-1.44, 0.85, 0.07], antenna: [0.4, -1.95], mirror: { black: true },
    lines: [{ pts: [[2.16, 0.62], [2.45, 0.62], [3, 0.62]] }] },
  seat: [0.4, 0.42, -0.15], rearSeat: [-1.0, 0.62], plates: { f: 0.4, r: 0.72, fo: 0.02 }, marks: { engine: { z: 1.85, y: 0.95 } }, rimColor: '#5b6067', wheelStyle: 'steel',
  extra(c) {
    const { P, hi, cab } = c; valance(c, 1, 0.07, 0.12); lightbar(c, -0.02, 1.24); pushbar(c, 0.3, 0.78);
    livery(c, R_POLICE, 1.04, -0.88, 0.5, 0.76);
    if (hi) { const z = 1.02, y = cab.yb(z) + 0.13, x = cab.hw(z, y); sBeam(P.trim, x, y - 0.03, z - 0.06, x + 0.08, y + 0.03, z, 0.02, 0.02, '#141518'); sCyl(P.trim, x + 0.1, y + 0.04, z + 0.02, 0.062, 0.05, 0.12, 14, CHROME, -Math.PI / 2); sCyl(P.trim, x + 0.1, y + 0.04, z + 0.082, 0.055, 0.055, 0.006, 14, '#eef3f6', Math.PI / 2); }
  },
};

// Terral: boxy off-roader, three side windows, spare wheel on the tailgate, roof rack
CAR_SPECS.suv = {
  L: 4.85, W: 2.0, H: 1.88, clr: 0.32, wr: 0.4, ww: 0.27, wb: 2.86, ax: 0.05, gap: 0.075, cF: 1.97, cR: -1.88, nF: 6, nR: 8, r: 0.035, flare: 0.03, flareW: 0.12, archTrim: 0.055,
  nose: [[0.32, 2.2], [0.42, 2.28], [0.62, 2.31], [1.0, 2.3], [1.08, 2.27]], tail: [[0.34, -2.28], [0.5, -2.32], [1.1, -2.32], [1.2, -2.3]],
  plan: [[-2.35, 0.97], [-1.4, 1], [1.4, 1], [2.4, 0.965]],
  sec: [[0, 0.93], [0.25, 0.965], [0.6, 0.985], [0.72, 1], [0.78, 0.99], [1, 0.965]],
  edge: [[-2.35, 1.16], [0, 1.15], [1.3, 1.135], [1.95, 1.11], [2.31, 1.07]],
  crown: [[-2.3, 0], [0, 0.01], [1.3, 0.035], [1.95, 0.035], [2.25, 0]],
  sv: [0.1, 0.22, 0.38, 0.56, 0.72, 0.78, 0.9],
  fy: [0.4, 0.52, 0.62, 0.72, 0.78, 0.98, 1.01], ry: [0.42, 0.52, 0.64, 0.78, 0.86, 1.06, 1.1], lo: [2, 4, 6],
  front: [
    { kind: 'round', make: ringLamp, x0: 0.62, x1: 0.92, j0: 5, j1: 6, d: 0.05, back: '#0e0f11' },
    { kind: 'grille', x0: 0, x1: 0.58, j0: 5, j1: 6, d: 0.07, bars: 3, barHex: '#6f757b', barT: 0.2 },
    { kind: 'grille', u0: 0, u1: 0.5, j0: 2, j1: 3, d: 0.06, bars: 2 },
  ],
  rear: [{ kind: 'tail', x0: 0.8, x1: 0.93, j0: 4, j1: 6, d: 0.03, sig: 'stack', rev: [0.1, 0.9, 0.06, 0.3], ind: [0.1, 0.9, 0.35, 0.58] }],
  cab: { A: [1.36], B: [0.84, 1.8], C: [-2.06, 1.8], D: [-2.24], w1: 0.86, pA: 0.055, rail: 0.07, pC: 0.07, windows: [[0.0, 1.28], [-1.02, -0.08], [-1.98, -1.12]], pillars: [[-0.08, 0.0], [-1.12, -1.02]], arch: 0.02, bowF: 0.1, bowR: 0.05, rB: 0.1, rC: 0.09, cBlend: 0.1, tum: 1.3, rg0: 0.05, rg1: 0.8, crown: 0.025, wr: 0.045 },
  power: { id: 'v6', at: 'front', k: 1, zb: 1.27, fits: ['i4t', 'i6', 'v6', 'v8', 'd4t', 'candela'] }, towbar: [0, 0.44, -2.62],
  det: { doors: [[1.12, -0.04, { y: 0.14 }], [-0.08, -1.08, { lean: 0, y: 0.14 }]], handles: [[0.1, 1.0, 0.19], [-0.94, 1.0, 0.19]], handleHex: '#17181a', hood: [2.2, 0.86], fuel: [-1.5, 1.0, 0.075], mirror: { black: true, w: 0.18, h: 0.17 }, sillH: 0.1, badgeF: null,
    trunkCut: [[0.62, 0.5, 1.15]] },
  seat: [0.42, 0.72, 0.0], rearSeat: [-0.9, 0.95], zBack: -2.0, plates: { f: 0.46, r: 0.62, fo: 0.086, ro: 0.02 }, marks: { engine: { z: 1.8, y: 1.15 } }, rimColor: '#a9afb5', wheelStyle: 'offroad', innerHex: '#2b2824', seatHex: '#4a4238',
  extra(c) {
    const { P, hi, cab, sh } = c, T = P.trim;
    barBumper(c, true, 0.46, 0.2, PLASTIC, 0.075); barBumper(c, false, 0.46, 0.18, PLASTIC, 0.075);
    if (hi) { sPill(T, 0, 0.36, 2.27, 1.1, 0.1, 0.12, 0.03, '#a7adb2', -0.35); sBox2(T, 0.42, 0.4, 2.37, 0.05, 0.09, 0.05, '#b3261e'); }
    // side steps
    const m = T.mark; if (hi) sTube(T, [[0.93, 0.36, 0.9], [1.0, 0.31, 0.78], [1.0, 0.31, -0.72], [0.93, 0.36, -0.84]], 0.032, 6, '#1a1b1e'); T.mirror(m);
    // spare wheel
    if (hi) { sDisc(T, [-0.18, 1.0, -2.41], [0, 0, -1], 0.36, 0.33, 0.17, 22, '#17181a'); sRing(T, [-0.18, 1.0, -2.495], [0, 0, -1], 0.3, 0.012, 22, '#33363a', 4); badge(T, [-0.18, 1.0, -2.497], [0, 0, -1], 0.09); sBox(T, 0.35, 1.02, -2.345, 0.05, 0.03, 0.03, '#17181a'); sPill(T, 0.48, 1.06, -2.34, 0.05, 0.16, 0.03, 0.01, '#17181a'); } else sDisc(T, [-0.18, 1.0, -2.41], [0, 0, -1], 0.36, 0.34, 0.17, 10, '#17181a');
    if (c.s.police) { lightbar(c, 0.35, 1.34); pushbar(c, 0.44, 1.08, 0.36); livery(c, R_SPECIAL, 0.9, -0.8, 0.62, 0.88); if (hi) for (const x of [0.6, -0.6]) sBeam(T, x, 1.82, -1.9, x, 2.5, -2.05, 0.008, 0.008, '#0b0b0c'); return; }
    // rack
    const y = 1.9; const q = T.mark;
    if (hi) { sTube(T, [[0.7, y - 0.07, 0.55], [0.7, y, 0.45], [0.72, y, -1.85], [0.72, y - 0.07, -1.95]], 0.018, 6, '#141518'); T.mirror(q); for (const z of [0.3, -0.25, -0.8, -1.35, -1.8]) sBox(T, 0, y, z, 1.42, 0.022, 0.05, '#141518'); for (const x of [0.48, 0.16, -0.16, -0.48]) { sPill(T, x, y + 0.03, 0.56, 0.2, 0.09, 0.07, 0.02, '#111214'); sPill(P.head, x, y + 0.03, 0.597, 0.17, 0.06, 0.015, 0.015, '#8d8878'); } }
    else { for (const x of [0.71, -0.71]) sBeam(T, x, y, 0.5, x, y, -1.9, 0.04, 0.04, '#141518'); sBox(T, 0, y + 0.03, 0.56, 1.2, 0.09, 0.07, '#111214'); }
  },
};
// Dromedario: working pickup. Square shoulders, three slots under a flat bonnet, an open bed you can load
CAR_SPECS.pickup = {
  L: 5.34, W: 1.98, H: 1.84, clr: 0.36, wr: 0.41, ww: 0.28, wb: 3.24, ax: 0.12, gap: 0.08, cF: 2.2, cR: -2.24, nF: 5, nR: 9, r: 0.04, flare: 0.04, flareW: 0.14, archTrim: 0.06,
  nose: [[0.36, 2.46], [0.46, 2.55], [0.7, 2.58], [0.98, 2.56], [1.08, 2.51]], tail: [[0.38, -2.6], [0.55, -2.63], [1.0, -2.63], [1.1, -2.61]],
  plan: [[-2.66, 0.985], [-1.5, 1], [1.5, 1], [2.6, 0.955]], sec: [[0, 0.93], [0.25, 0.965], [0.55, 0.99], [0.74, 1], [0.8, 0.985], [1, 0.965]],
  edge: [[-2.66, 1.13], [-0.7, 1.13], [-0.6, 1.12], [1.4, 1.12], [2.2, 1.1], [2.58, 1.04]], crown: [[-2.6, 0], [0, 0.01], [1.5, 0.045], [2.2, 0.03], [2.5, 0]], sv: [0.1, 0.22, 0.38, 0.56, 0.73, 0.79, 0.9],
  fy: [0.44, 0.55, 0.66, 0.74, 0.79, 0.95, 0.985], ry: [0.44, 0.54, 0.66, 0.78, 0.86, 1.04, 1.08], lo: [2, 4, 6],
  front: [{ kind: 'led', x0: 0.66, x1: 0.93, j0: 4, j1: 6, d: 0.05, lens: [0.25, 0.7], r: 0.05, wall: '#0e0f11', back: '#16181b' }, { kind: 'grille', x0: 0, x1: 0.6, j0: 4, j1: 6, d: 0.08, bars: 2, barHex: '#2b2e32', barT: 0.3 }, { kind: 'grille', u0: 0, u1: 0.55, j0: 2, j1: 3, d: 0.06, bars: 3 }],
  rear: [{ kind: 'tail', x0: 0.84, x1: 0.95, j0: 3, j1: 7, d: 0.03, sig: 'stack', rev: [0.1, 0.9, 0.05, 0.24], ind: [0.1, 0.9, 0.28, 0.48] }],
  cab: { A: [1.5], B: [0.94, 1.78], C: [-0.5, 1.78], D: [-0.66], w1: 0.85, pA: 0.06, pC: 0.1, windows: [[0.06, 1.42], [-0.44, -0.04]], pillars: [[-0.04, 0.06]], arch: 0.02, bowF: 0.1, bowR: 0.02, rB: 0.1, rC: 0.08, cBlend: 0.1, tum: 1.3, rg0: 0.12, rg1: 0.7, crown: 0.03 },
  bed: [-0.8, -2.52],
  power: { id: 'd4t', at: 'front', k: 1.04, zb: 1.4, fits: ['i4t', 'i6', 'v6', 'v8', 'd4t', 'candela'] }, towbar: [0, 0.46, -2.86],
  det: { doors: [[1.24, 0.0, { y: 0.14 }], [-0.03, -0.56, { lean: 0, y: 0.14 }]], handles: [[0.14, 0.98, 0.2]], handleHex: '#17181a', hood: [2.42, 0.86], fuel: [-1.0, 0.98, 0.08], mirror: { black: true, w: 0.2, h: 0.22 }, sillH: 0.12, badgeF: null },
  seat: [0.42, 0.74, 0.12], zBack: -0.6, plates: { f: 0.5, r: 0.55, fo: 0.09, ro: 0.09 }, marks: { engine: { z: 2.0, y: 1.14 } }, rimColor: '#8d8478', wheelStyle: 'offroad', innerHex: '#2b2824', seatHex: '#5a4630',
  extra(c) {
    const { P, hi } = c, T = P.trim, B = P.body; barBumper(c, true, 0.52, 0.22, PLASTIC, 0.085); barBumper(c, false, 0.52, 0.18, '#a7adb2', 0.085);
    // load bed: ribbed floor, inner walls, cab wall, tailgate, black rail round the edge
    const z0 = -0.8, z1 = -2.52, zc = (z0 + z1) / 2, d = z0 - z1, w = 0.85, y = 0.74, t = 1.13; sBox(T, 0, y - 0.03, zc, w * 2, 0.06, d, '#33363a'); if (hi) for (let i = -4; i <= 4; i++) sBox(T, i * 0.18, y + 0.012, zc, 0.06, 0.025, d - 0.06, '#26282b');
    for (const s of [1, -1]) { sBox(B, s * (w + 0.02), (y + t) / 2, zc, 0.05, t - y, d, '#d8d8d8'); sBox(T, s * (w + 0.045), t + 0.012, zc, 0.13, 0.035, d + 0.06, '#141518'); if (hi) sPill(B, s * (w - 0.1), y + 0.13, -1.5, 0.24, 0.26, 0.96, 0.06, '#c9c9c9'); }
    sBox(B, 0, (y + t) / 2, z0 + 0.02, w * 2, t - y, 0.05, '#d8d8d8'); sBox(B, 0, (y + t) / 2, z1 - 0.02, w * 2, t - y, 0.05, '#d8d8d8'); sBox(T, 0, t + 0.012, z1 - 0.03, w * 2 + 0.2, 0.035, 0.1, '#141518');
    // roll hoop with two work lamps
    if (hi) { sTube(T, [[0.82, t, -0.9], [0.78, 1.7, -0.92], [0.66, 1.86, -0.92], [-0.66, 1.86, -0.92], [-0.78, 1.7, -0.92], [-0.82, t, -0.9]], 0.035, 8, '#16171a'); for (const s of [1, -1]) { sTube(T, [[s * 0.8, 1.6, -0.92], [s * 0.84, t, -1.7]], 0.026, 6, '#16171a'); sPill(T, s * 0.34, 1.94, -0.9, 0.22, 0.12, 0.08, 0.02, '#111214'); sPill(P.head, s * 0.34, 1.94, -0.855, 0.18, 0.08, 0.012, 0.012, '#8d8878'); } }
    else { sBeam(T, 0.8, t, -0.9, 0.7, 1.86, -0.92, 0.06, 0.06, '#16171a'); sBeam(T, -0.8, t, -0.9, -0.7, 1.86, -0.92, 0.06, 0.06, '#16171a'); sBox(T, 0, 1.86, -0.92, 1.45, 0.07, 0.07, '#16171a'); }
    const m = T.mark; if (hi) sTube(T, [[0.92, 0.4, 1.0], [1.0, 0.36, 0.88], [1.0, 0.36, -0.5], [0.92, 0.4, -0.62]], 0.034, 6, '#1a1b1e'); T.mirror(m);
  },
};
// Levante: small open two-seater. One wave runs from the round lamps over the doors and rises behind the seats
CAR_SPECS.spider = {
  L: 4.12, W: 1.8, H: 1.2, clr: 0.16, wr: 0.33, ww: 0.24, wb: 2.46, ax: 0.08, gap: 0.05, cF: 1.6, cR: -1.6, nF: 2.4, nR: 3, r: 0.06, flare: 0.05, flareW: 0.3, blend: 0.7, open: true,
  nose: [[0.17, 1.95], [0.26, 2.03], [0.4, 2.06], [0.52, 2.02], [0.62, 1.92]], tail: [[0.2, -1.95], [0.36, -2.04], [0.58, -2.06], [0.74, -2.02], [0.82, -1.95]],
  plan: [[-2.07, 0.93], [-1.3, 1], [-0.4, 0.955], [0.4, 0.94], [1.2, 0.985], [2.07, 0.92]], sec: [[0, 0.92], [0.25, 0.95], [0.5, 0.97], [0.72, 1], [0.82, 0.99], [1, 0.93]],
  edge: [[-2.07, 0.76], [-1.6, 0.85], [-1.15, 0.885], [-0.7, 0.83], [0.1, 0.765], [0.8, 0.79], [1.25, 0.815], [1.65, 0.72], [2.07, 0.55]], crown: [[-2, 0], [-1.5, 0.02], [0.9, 0.05], [1.3, 0.03], [1.7, 0.03], [2.0, 0]], sv: [0.12, 0.28, 0.46, 0.62, 0.76, 0.83, 0.92],
  fy: [0.2, 0.265, 0.33, [0.37, 0.41], [0.39, 0.46], [0.43, 0.53], [0.45, 0.56]], ry: [0.27, 0.36, 0.45, 0.54, 0.6, 0.675, 0.71], lo: [2, 5],
  front: [{ kind: 'round', make: ringLamp, x0: 0.52, x1: 0.8, j0: 4, j1: 6, d: 0.05, back: '#0e0f11' }, { kind: 'grille', u0: 0, u1: 0.42, j0: 1, j1: 3, d: 0.09, bars: 1, barHex: '#c4cad0', frame: CHROME, frameW: 0.012 }],
  rear: [{ kind: 'tail', u0: 0.5, u1: 0.84, j0: 4, j1: 6, d: 0.03, sig: 'loop' }],
  cab: { A: [0.82], B: [0.3, 1.18], C: [-0.62, 1.18], D: [-0.98], w1: 0.62, pA: 0.045, pC: 0.12, windows: [[-0.55, 0.72]], arch: 0.02, bowF: 0.22, bowR: 0.05, rB: 0.16, rC: 0.2, tum: 1.1, crown: 0.03, ins: 0.04 },
  power: { id: 'i4t', at: 'front', k: 0.88, fits: ['i4', 'i4t', 'v6', 'candela'] },
  det: { doors: [[0.66, -0.52, { lean: 0, y: 0.14 }]], handles: [[-0.36, 0.7]], hood: [1.84, 0.84, 0.84], badgeR: 0.66, badgeF: null, mirror: { dx: 0.16, dy: 0.04, w: 0.17, h: 0.1 }, sillH: 0.08, fuel: [-1.25, 0.76, 0.06], trunk: [-1.9, 0.76] },
  seat: [0.36, 0.3, -0.3], lowSeat: true, plates: { f: 0.24, r: 0.42, fo: 0.02 }, marks: { engine: { z: 1.4, y: 0.8 } }, rimColor: '#d5dade', wheelStyle: 'multi', occScale: 0.92, innerHex: '#7a3f28', seatHex: '#a85a36',
  extra(c) {
    const { P, hi } = c, T = P.trim, B = P.body; valance(c, 1, 0.045, 0.1);
    // twin humps behind the seats, each with its hoop, and the rolled hood between them
    for (const s of [1, -1]) { sPill(B, s * 0.36, 0.89, -1.06, 0.42, 0.2, 0.62, 0.09, '#ffffff', 0.1); if (hi) sTube(T, [[s * 0.36 + 0.16, 0.9, -0.84], [s * 0.36 + 0.13, 1.09, -0.86], [s * 0.36, 1.14, -0.865], [s * 0.36 - 0.13, 1.09, -0.86], [s * 0.36 - 0.16, 0.9, -0.84]], 0.022, 8, '#c4cad0'); else sBox(T, s * 0.36, 1.1, -0.86, 0.3, 0.05, 0.05, '#c4cad0'); }
    sPill(T, 0, 0.86, -1.02, 0.26, 0.12, 0.36, 0.05, '#3a2a24');
    // windscreen pillars: without a roof they stand alone
    if (hi) { const q = c.con.filter((k) => k.s === 0), m = T.mark, a = c.cab.T(q[0], 1), b = c.cab.T(q[q.length - 1], 1); sTube(T, [[a[0], a[1], a[2]], [b[0], b[1], b[2]]], 0.02, 6, '#c4cad0'); T.mirror(m); sTube(T, [[b[0], b[1], b[2]], [0, c.cab.T(q[q.length - 1], 0)[1] + 0.012, c.cab.T(q[q.length - 1], 0)[2]], [-b[0], b[1], b[2]]], 0.018, 6, '#c4cad0'); exhaust(T, 0.42, 0.26, -2.0, 0.045); exhaust(T, -0.42, 0.26, -2.0, 0.045); }
  },
};
// Nomada: long family estate of the eighties. Straight shoulders, square lamps, a panel of timber along the side and a loaded roof rack
CAR_SPECS.nomada = {
  L: 4.86, W: 1.86, H: 1.5, clr: 0.23, wr: 0.34, ww: 0.22, wb: 2.84, ax: 0.08, gap: 0.055, cF: 1.92, cR: -1.86, nF: 5, nR: 7, r: 0.035, flare: 0.012,
  nose: [[0.24, 2.3], [0.4, 2.37], [0.6, 2.39], [0.76, 2.38], [0.84, 2.35]], tail: [[0.26, -2.34], [0.45, -2.4], [0.75, -2.41], [0.95, -2.38], [1.0, -2.36]],
  plan: [[-2.42, 0.97], [-1.4, 1], [1.4, 1], [2.4, 0.965]], sec: [[0, 0.93], [0.25, 0.965], [0.5, 0.985], [0.68, 1], [0.74, 0.988], [1, 0.955]],
  edge: [[-2.42, 0.985], [-1.5, 0.98], [0, 0.955], [1.24, 0.925], [1.9, 0.87], [2.39, 0.83]], crown: [[-2.4, 0], [0, 0.015], [1.24, 0.04], [1.9, 0.035], [2.34, 0]], sv: [0.1, 0.22, 0.38, 0.56, 0.7, 0.76, 0.9],
  fy: [0.3, 0.4, 0.5, 0.58, 0.63, 0.77, 0.79], ry: [0.32, 0.44, 0.54, 0.6, 0.68, 0.86, 0.9], lo: [2, 4, 6],
  front: [{ kind: 'grille', x0: 0, x1: 0.5, j0: 4, j1: 6, d: 0.06, bars: 5, barHex: '#8d949a', frame: CHROME, frameW: 0.012 }, { kind: 'led', x0: 0.55, x1: 0.88, j0: 4, j1: 6, d: 0.05, lens: [0.2, 0.62], r: 0.05, wall: '#15171a', back: '#2a2e33' }, { kind: 'grille', u0: 0, u1: 0.5, j0: 1, j1: 2, d: 0.05, bars: 1 }],
  rear: [{ kind: 'tail', x0: 0.74, x1: 0.92, j0: 3, j1: 6, d: 0.03, sig: 'stack', rev: [0.1, 0.9, 0.06, 0.26], ind: [0.1, 0.9, 0.32, 0.54] }],
  cab: { A: [1.22], B: [0.5, 1.45], C: [-2.0, 1.45], D: [-2.32], w1: 0.72, pA: 0.05, pC: 0.09, windows: [[-0.12, 1.08], [-1.06, -0.2], [-1.92, -1.14]], pillars: [[-0.2, -0.12], [-1.14, -1.06]], frameHex: CHROME, arch: 0.02, bowF: 0.14, bowR: 0.05, rB: 0.12, rC: 0.12, cBlend: 0.12, tum: 1.25, rg0: 0.06, rg1: 0.78, crown: 0.025 },
  power: { id: 'd4t', at: 'front', k: 0.95, fits: ['i4', 'i4t', 'v6', 'd4t', 'candela'] }, towbar: [0, 0.4, -2.52],
  det: { doors: [[1.0, -0.16, { lean: 0.01 }], [-0.2, -1.1, { lean: 0 }]], handles: [[-0.02, 0.83], [-0.96, 0.84]], hood: [2.28, 0.86], fuel: [-1.6, 0.84, 0.07], badgeR: 0.64, badgeF: null, mirror: { w: 0.16, h: 0.12 }, sillH: 0.09, trunkCut: [[0.6, 0.5, 0.98]] },
  seat: [0.4, 0.44, -0.12], rearSeat: [-0.96, 0.64], zBack: -2.06, plates: { f: 0.42, r: 0.5, fo: 0.08, ro: 0.02 }, marks: { engine: { z: 1.75, y: 0.95 } }, rimColor: '#c3c8cc', wheelStyle: 'steel', innerHex: '#3a2f26', seatHex: '#7a5636',
  extra(c) {
    const { P, hi, sh } = c, T = P.trim; barBumper(c, true, 0.47, 0.14, hi ? '#d7dbde' : '#b9bec3', 0.075); barBumper(c, false, 0.49, 0.14, hi ? '#d7dbde' : '#b9bec3', 0.075);
    // timber: one long panel per side between two pale mouldings, cut by the doors like the metal under it
    for (const [z0, z1] of [[1.22, 0.99], [0.97, -0.17], [-0.19, -1.09], [-1.11, -1.22]]) { const n = hi ? 4 : 1; seamZ(T, sh, lineTo([z0, 0.69], [z1, 0.69], n), 0.15, '#8a5a32', 0.008); if (hi) { seamZ(T, sh, lineTo([z0, 0.72], [z1, 0.72], n), 0.012, '#6d4424', 0.01); seamZ(T, sh, lineTo([z0, 0.665], [z1, 0.665], n), 0.01, '#6d4424', 0.01); for (const y of [0.772, 0.608]) seamZ(T, sh, lineTo([z0, y], [z1, y], n), 0.02, '#e3cfa4', 0.012); } }
    // roof rack: rails on feet, bars, a suitcase, a rolled blanket and a box tied down
    const y = 1.6; for (const s of [1, -1]) { sBox(T, s * 0.56, y, -0.85, 0.035, 0.035, 1.9, '#d0d5d8'); if (hi) for (const z of [0, -0.85, -1.7]) sBox(T, s * 0.56, y - 0.06, z, 0.03, 0.1, 0.05, '#2b2e31'); } for (const z of hi ? [0, -0.42, -0.85, -1.28, -1.7] : [0, -0.85, -1.7]) sBox(T, 0, y, z, 1.1, 0.028, 0.045, '#d0d5d8');
    sPill(T, 0.24, y + 0.13, -1.28, 0.5, 0.22, 0.72, 0.05, '#7c3f2a'); if (hi) { for (const z of [-1.08, -1.48]) sBox(T, 0.24, y + 0.13, z, 0.51, 0.226, 0.035, '#c9a066'); sBox(T, 0.24, y + 0.14, -0.905, 0.14, 0.03, 0.03, '#2b1a12'); } sPill(T, -0.27, y + 0.1, -1.3, 0.38, 0.17, 0.6, 0.02, '#c8a878'); sTube(T, [[-0.46, y + 0.1, -0.52], [0.46, y + 0.1, -0.52]], 0.095, hi ? 12 : 6, '#2f6f73'); if (hi) for (const x of [-0.28, 0.28]) sTube(T, [[x - 0.02, y + 0.1, -0.52], [x + 0.02, y + 0.1, -0.52]], 0.101, 12, '#e3cfa4');
    if (hi) { exhaust(T, 0.5, 0.27, -2.34, 0.032); sBeam(T, 0.66, 0.94, 1.32, 0.68, 1.62, 1.2, 0.006, 0.006, '#1a1b1d'); sPill(T, 0, 1.47, -2.3, 0.9, 0.03, 0.12, 0.012, '#1a1b1d'); }
  },
};
// Lince: small rally coupe. Boxed arches, vents, four lamps on a bar ahead of the grille and a tall wing on the tail
CAR_SPECS.lince = {
  L: 4.12, W: 1.88, H: 1.38, clr: 0.2, wr: 0.35, ww: 0.27, wb: 2.5, ax: 0.05, gap: 0.05, cF: 1.66, cR: -1.62, nF: 5, nR: 6, r: 0.035, flare: 0.075, flareW: 0.2, blend: 0.3,
  nose: [[0.17, 1.94], [0.3, 2.02], [0.48, 2.04], [0.64, 2.02], [0.74, 1.96]], tail: [[0.24, -1.94], [0.42, -2.03], [0.68, -2.06], [0.88, -2.03], [0.95, -1.99]],
  plan: [[-2.07, 0.94], [-1.25, 1], [-0.3, 0.945], [0.4, 0.94], [1.25, 1], [2.05, 0.93]], sec: [[0, 0.92], [0.25, 0.955], [0.5, 0.98], [0.7, 1], [0.77, 0.985], [1, 0.935]],
  edge: [[-2.07, 0.945], [-1.4, 0.955], [-0.5, 0.91], [0.5, 0.88], [1.0, 0.86], [1.6, 0.8], [2.05, 0.72]], crown: [[-2.02, 0], [-1.6, 0.015], [0, 0.02], [0.9, 0.05], [1.5, 0.04], [2.0, 0]], sv: [0.12, 0.26, 0.42, 0.58, 0.72, 0.79, 0.9],
  fy: [0.23, 0.31, 0.41, 0.49, 0.53, 0.65, 0.68], ry: [0.32, 0.44, 0.54, 0.62, 0.7, 0.84, 0.88], lo: [2, 4, 6],
  front: [{ kind: 'led', u0: 0.5, u1: 0.88, j0: 4, j1: 6, d: 0.045, lens: [0.22, 0.6], r: 0.045, wall: '#111214', back: '#1d2023' }, { kind: 'grille', u0: 0, u1: 0.44, j0: 4, j1: 6, d: 0.06, bars: 2, barHex: '#1d2023', frame: '#0b0b0c', frameW: 0.012 }, { kind: 'grille', u0: 0, u1: 0.72, j0: 1, j1: 3, d: 0.08, bars: 3, barHex: '#1c1e21' }],
  rear: [{ kind: 'tail', u0: 0.44, u1: 0.88, j0: 5, j1: 6, d: 0.03, sig: 'cells', cells: 2, rev: [0, 0.3, 0.1, 0.9], ind: [0.72, 0.97, 0.14, 0.86] }, { kind: 'grille', u0: 0, u1: 0.6, j0: 1, j1: 2, d: 0.06, bars: 2 }],
  cab: { A: [0.92], B: [0.22, 1.33], C: [-0.86, 1.33], D: [-1.62], w1: 0.68, pA: 0.05, pC: 0.17, windows: [[-0.5, 0.8], [-1.0, -0.58]], arch: 0.025, bowF: 0.18, bowR: 0.05, rB: 0.14, rC: 0.18, tum: 1.2, crown: 0.03, rg0: 0.07, rg1: 0.78, cBlend: 0.3, frameHex: '#0e0f11' },
  power: { id: 'i4t', at: 'front', rot: -Math.PI / 2, k: 0.94, fits: ['i4', 'i4t', 'v6', 'candela'] },
  det: { doors: [[0.76, -0.54, { lean: 0.02 }]], handles: [[-0.4, 0.79]], hood: [1.86, 0.85, 0.88], fuel: [-1.2, 0.84, 0.06], badgeR: null, badgeF: null, mirror: { black: true, w: 0.15, h: 0.1 }, sillH: 0.1, trunkCut: [[0.56, 0.6, 0.94]] },
  seat: [0.38, 0.38, -0.26], lowSeat: true, plates: { f: 0.3, r: 0.6, fo: 0.02, ro: 0.014 }, marks: { engine: { z: 1.4, y: 0.88 } }, rimColor: '#f2f2ee', wheelStyle: 'multi', rearWide: 1.04, innerHex: '#1b1c1f', seatHex: '#c8322b',
  extra(c) {
    const { P, hi, sh } = c, T = P.trim, B = P.body, K1 = '#0e0f11'; valance(c, 2, 0.06, 0.12);
    // lamp bar with four spots
    if (hi) sTube(T, [[-0.62, 0.5, 2.0], [-0.6, 0.56, 2.12], [0.6, 0.56, 2.12], [0.62, 0.5, 2.0]], 0.018, 6, K1); for (const x of [-0.45, -0.16, 0.16, 0.45]) { sDisc(T, [x, 0.62, 2.13], [0, 0, 1], 0.115, 0.1, 0.09, hi ? 18 : 8, K1); sDisc(P.head, [x, 0.62, 2.183], [0, 0, 1], 0.1, 0.1, 0.012, hi ? 18 : 8, '#ffe9a8'); if (hi) sRing(T, [x, 0.62, 2.186], [0, 0, 1], 0.104, 0.009, 18, '#c4cad0', 4); }
    // roof scoop, bonnet vents, mud flaps
    sPill(B, 0, 1.4, -0.12, 0.42, 0.1, 0.4, 0.03, '#ffffff'); sBox(T, 0, 1.4, 0.082, 0.34, 0.055, 0.012, '#050506'); if (hi) { for (const x of [0.24, 0.32, 0.4]) topStrip(T, sh, lineTo([1.52, x], [1.18, x + 0.02], 4), 0.034, '#08090a', 0.005); for (const z of [0.98, -1.62]) for (const s of [1, -1]) sBox(T, s * 0.86, 0.26, z - 0.02, 0.24, 0.26, 0.014, '#c8322b'); }
    // the wing: two plates, a deep blade with a lip
    for (const s of [1, -1]) { sBeam(T, s * 0.56, 0.93, -1.82, s * 0.56, 1.2, -1.92, 0.035, 0.16, K1); sBox(B, s * 0.78, 1.21, -1.94, 0.026, 0.17, 0.36, '#ffffff'); } sPill(B, 0, 1.23, -1.95, 1.56, 0.045, 0.3, 0.018, '#ffffff', 0.12); if (hi) sBox(T, 0, 1.262, -2.09, 1.52, 0.03, 0.02, K1);
    // livery: a slash of three colours along the side, a number in a white circle on the doors
    [['#e4572e', 0.62, 0.075], ['#f2b632', 0.545, 0.05], ['#1b8f9c', 0.49, 0.035]].forEach(([h, y, w]) => { for (const [z0, z1] of [[0.74, -0.52], [-0.56, -0.86]]) seamZ(T, sh, lineTo([z0, y - 0.05 + (0.74 - z0) * 0.07], [z1, y - 0.05 + (0.74 - z1) * 0.07], hi ? 5 : 1), w, h, 0.006); });
    if (hi) { exhaust(T, -0.5, 0.28, -2.02, 0.05); exhaust(T, -0.38, 0.28, -2.02, 0.05); sBox2(T, 0.4, 0.3, 2.07, 0.05, 0.08, 0.05, '#b3261e'); sBeam(T, 0, 1.36, -0.72, 0, 1.72, -0.84, 0.006, 0.006, K1); const p = seamZ; void p; }
  },
};
// Centella: electric wedge. One line from the nose to a cut tail, a light bar across each end and a glass canopy
CAR_SPECS.centella = {
  L: 4.62, W: 2.04, H: 1.1, clr: 0.12, wr: 0.36, ww: 0.29, wb: 2.74, ax: 0.02, gap: 0.035, cF: 1.78, cR: -1.82, nF: 3.4, nR: 5, r: 0.03, flare: 0.05, flareW: 0.26, blend: 0.6,
  nose: [[0.11, 2.2], [0.18, 2.3], [0.28, 2.32], [0.36, 2.28], [0.44, 2.16]], tail: [[0.18, -2.1], [0.34, -2.24], [0.62, -2.3], [0.86, -2.3], [0.96, -2.24]],
  plan: [[-2.31, 0.97], [-1.4, 1], [-0.6, 0.95], [0.3, 0.915], [1.0, 0.95], [1.6, 0.98], [2.32, 0.9]], sec: [[0, 0.9], [0.28, 0.94], [0.5, 0.93], [0.74, 0.985], [0.82, 1], [0.9, 0.985], [1, 0.92]],
  edge: [[-2.31, 0.94], [-1.7, 0.95], [-1.0, 0.9], [-0.3, 0.8], [0.4, 0.755], [0.95, 0.775], [1.4, 0.8], [1.8, 0.695], [2.1, 0.53], [2.32, 0.38]], crown: [[-2.2, 0], [-1.4, 0], [0.8, 0], [1.2, -0.05], [1.45, -0.08], [1.75, -0.09], [2.12, 0]], sv: [0.12, 0.3, 0.5, 0.66, 0.78, 0.84, 0.92],
  fy: [0.15, 0.21, 0.25, [0.27, 0.29], [0.285, 0.345], [0.31, 0.41], [0.34, 0.475]], ry: [0.28, 0.4, 0.55, 0.7, 0.78, 0.84, 0.89], lo: [2, 5],
  front: [{ kind: 'led', make: edgeLamp, u0: 0, u1: 0.88, j0: 4, j1: 6, d: 0.03, wall: '#0c0d0f', back: '#17191c' }, { kind: 'grille', u0: 0.5, u1: 0.84, j0: 1, j1: 3, d: 0.1, bars: 1, barHex: '#1c1e21' }],
  two: { j: 2, hex: '#17191d' },
  rear: [{ kind: 'tail', u0: 0, u1: 0.92, j0: 5, j1: 6, d: 0.03, sig: 'bars' }, { kind: 'grille', u0: 0, u1: 0.8, j0: 1, j1: 3, d: 0.1, bars: 5 }],
  cab: { A: [1.46], B: [0.16, 1.07], C: [-0.5, 1.08], D: [-1.9], w1: 0.56, pA: 0.04, pC: 0.16, windows: [[-0.55, 1.2]], arch: 0.03, bowF: 0.34, bowR: 0.05, rB: 0.24, rC: 0.34, cBlend: 0.4, hex: '#0b0c0e', sideHex: '#0b0c0e', frameHex: '#0b0c0e', rg0: 0.05, rg1: 0.45, ins: 0.06, tum: 1.05, crown: 0.05, roofTaper: 0.16, roof: (a, b) => (a.s === 1 && b.s === 1 ? 'glass' : null) },
  power: { id: 'evs', at: 'cover', f0: 0.4, k: 0.94, y: 0.66, z: -1.5, zb: -2.05, fits: ['evs', 'ev'] }, zBack: -0.98,
  det: { doors: [[0.86, -0.52, { lean: -0.14, leanR: -0.16, y: 0.16 }]], handles: [], hood: [1.95, 0.78, 0.6], badgeR: null, badgeF: null, mirror: { dx: 0.2, dy: 0.08, w: 0.16, h: 0.06, black: true }, sillH: 0.1, wiper: { single: true } },
  seat: [0.4, 0.19, -0.3], lowSeat: true, plates: { f: 0.23, r: 0.5, fo: 0.02 }, marks: { engine: { z: -1.3, y: 0.85 } }, rimColor: '#22252a', wheelStyle: 'sport', rearWide: 1.12, occScale: 0.92, innerHex: '#e4e2dc', seatHex: '#f2efe8',
  extra(c) {
    const { P, hi, sh } = c, T = P.trim, B = P.body; valance(c, 0, 0.05, 0.16);
    if (hi) { // cooling slot of the drive unit
      seamZ(T, sh, lineTo([-0.62, 0.62], [-0.98, 0.72], 5), 0.07, '#0b0c0e', 0.012); seamZ(T, sh, lineTo([-0.6, 0.662], [-0.96, 0.762], 5), 0.008, '#8fd6d0', 0.014);
    }
    // blades along the sills, a fin down the spine and a low lip across the tail
    for (const s of [1, -1]) { sBox(T, s * 0.97, 0.2, 0, 0.05, 0.05, 1.9, '#0c0d0f'); }
    sPill(B, 0, 0.985, -2.14, 1.62, 0.035, 0.2, 0.014, '#ffffff', -0.2); if (hi) { sPill(P.hoodF, 0, 1.0, -1.5, 0.035, 0.12, 0.72, 0.012, '#0b0c0e', 0.13); for (const x of [-0.55, -0.3, 0.3, 0.55]) sBox(T, x, 0.2, -2.16, 0.014, 0.13, 0.2, '#0c0d0e'); }
  },
};
function edgeLamp({ P, hi }, o) { // one blade of light from side to side; it opens at the corners into three stacked lenses
  const X = (k) => o.u0 + (o.u1 - o.u0) * k;
  if (!hi) { both(P, 'head', (S) => quadIn(S, o, X(0), X(0.94), 0.55, 0.95, -0.012, LENS, 3)); both(P, 'ind', (S) => quadIn(S, o, X(0.6), X(0.94), 0.08, 0.3, -0.012, AMBER, 1)); return; }
  both(P, 'trim', (S) => { for (const k of [0.62, 0.74, 0.86]) sDisc(S, o.at(X(k), 0.42, o.d * 0.5), o.nrm(X(k), 0.4), 0.03, 0.034, 0.02, 12, '#c4cad0'); });
  both(P, 'head', (S) => { quadIn(S, o, X(0), X(0.97), 0.74, 0.93, o.d * 0.1, '#ffffff', 10); quadIn(S, o, X(0.945), X(0.97), 0.1, 0.74, o.d * 0.1, '#ffffff', 1); for (const k of [0.62, 0.74, 0.86]) { const n = o.nrm(X(k), 0.4); sDome(S, along(o.at(X(k), 0.42, o.d * 0.5), n, 0.009), n, 0.024, 0.014, 12, LENS); } });
  both(P, 'ind', (S) => quadIn(S, o, X(0.3), X(0.54), 0.2, 0.36, o.d * 0.15, AMBER, 4));
}
// Guisante: electric town car for two, round as a pea, wheels at the corners
CAR_SPECS.guisante = {
  L: 2.86, W: 1.58, H: 1.56, clr: 0.2, wr: 0.28, ww: 0.17, wb: 1.96, ax: 0.0, cF: 1.24, cR: -1.24, nF: 2.4, nR: 2.6, r: 0.05, flare: 0.04, flareW: 0.16,
  nose: [[0.2, 1.34], [0.32, 1.42], [0.5, 1.43], [0.66, 1.38], [0.8, 1.26]], tail: [[0.22, -1.34], [0.36, -1.42], [0.6, -1.43], [0.8, -1.4], [0.95, -1.32]],
  plan: [[-1.44, 0.93], [-0.8, 0.99], [0, 1], [0.8, 0.985], [1.44, 0.92]], sec: [[0, 0.92], [0.3, 0.965], [0.55, 0.99], [0.66, 1], [0.74, 0.985], [1, 0.92]],
  edge: [[-1.44, 0.94], [-0.8, 0.97], [0.1, 0.955], [0.7, 0.92], [1.1, 0.84], [1.43, 0.72]], crown: [[-1.36, 0], [-0.9, 0.02], [0, 0.02], [0.8, 0.05], [1.1, 0.04], [1.38, 0]], sv: [0.1, 0.24, 0.4, 0.55, 0.66, 0.74, 0.88],
  fy: [0.26, 0.37, 0.45, 0.52, 0.58, 0.65, 0.68], ry: [0.3, 0.42, 0.5, 0.58, 0.68, 0.8, 0.86], lo: [2, 4, 6],
  front: [{ kind: 'round', make: ringLamp, x0: 0.36, x1: 0.62, j0: 4, j1: 6, d: 0.04, back: '#0e0f11' }, { kind: 'grille', u0: 0, u1: 0.42, j0: 1, j1: 2, d: 0.05, bars: 1 }],
  rear: [{ kind: 'tail', u0: 0.55, u1: 0.9, j0: 4, j1: 6, d: 0.03, sig: 'loop' }],
  cab: { A: [0.9], B: [0.42, 1.48], C: [-0.86, 1.52], D: [-1.2], w1: 0.66, pA: 0.05, pC: 0.12, windows: [[-0.5, 0.82], [-1.0, -0.58]], pillars: [[-0.58, -0.5]], arch: 0.05, bowF: 0.12, bowR: 0.14, rB: 0.2, rC: 0.2, rg0: 0.2, rg1: 0.8, cBlend: 0.3, tum: 1.5, roof: (a, b, q) => (a.s === 1 && b.s === 1 && q <= 0.6 ? 'glass' : null) },
  power: { id: 'ev', at: 'front', rot: -Math.PI / 2, k: 0.74, zf: 1.3, zb: 0.8, fits: ['ev', 'i3'] },
  det: { doors: [[0.78, -0.54, { lean: 0.02 }]], handles: [[-0.4, 0.84]], hood: [1.33, 0.86, 0.94], hoodBow: 0.03, badgeF: 0.6, badgeR: 0.72, mirror: { w: 0.14, h: 0.12 }, wiper: { single: true }, fuel: [-0.95, 0.82, 0.06] },
  seat: [0.34, 0.44, -0.16], plates: { f: 0.4, r: 0.5 }, marks: { engine: { z: 1.0, y: 0.85 } }, rimColor: '#f2f2ee', wheelStyle: 'steel', innerHex: '#e9e2d2', seatHex: '#3f7d78',
  extra: (c) => { const T = c.P.trim; valance(c, 0, 0.05, 0.09); if (c.hi) { for (const s of [1, -1]) sBox(T, s * 0.4, 1.545, -0.2, 0.03, 0.03, 0.9, '#2b2d30'); sPill(T, 0, 1.6, -0.24, 0.62, 0.1, 0.56, 0.04, '#2f8f86'); } },
};
// Caracola: surf camper. Tall cream upper half over a coloured belly, long windows, boards on the roof
CAR_SPECS.caracola = {
  L: 4.68, W: 1.94, H: 2.28, clr: 0.27, wr: 0.35, ww: 0.23, wb: 2.84, ax: 0.08, gap: 0.05, cF: 2.0, cR: -2.0, nF: 3.4, nR: 5, r: 0.05, flare: 0.025, flareW: 0.14,
  nose: [[0.28, 2.2], [0.42, 2.31], [0.66, 2.34], [0.92, 2.31], [1.1, 2.22]], tail: [[0.3, -2.26], [0.46, -2.33], [0.9, -2.34], [1.12, -2.3]],
  plan: [[-2.35, 0.95], [-1.5, 1], [1.4, 1], [2.34, 0.92]], sec: [[0, 0.94], [0.25, 0.975], [0.6, 0.995], [0.74, 1], [0.8, 0.985], [1, 0.955]],
  edge: [[-2.35, 1.17], [0.6, 1.17], [1.5, 1.16], [2.0, 1.12], [2.34, 1.02]], crown: [[-2.3, 0], [1.5, 0.01], [2.0, 0.03], [2.3, 0]], sv: [0.1, 0.22, 0.38, 0.56, 0.73, 0.79, 0.9],
  fy: [0.36, 0.48, 0.58, 0.68, 0.76, 0.94, 0.98], ry: [0.4, 0.5, 0.56, 0.72, 0.84, 1.0, 1.1], lo: [2, 4, 6],
  front: [{ kind: 'round', make: ringLamp, x0: 0.56, x1: 0.86, j0: 4, j1: 6, d: 0.05, back: '#0e0f11' }, { kind: 'grille', x0: 0, x1: 0.42, j0: 2, j1: 3, d: 0.05, bars: 3, barHex: '#c4cad0' }],
  rear: [{ kind: 'tail', x0: 0.78, x1: 0.92, j0: 3, j1: 6, d: 0.03, sig: 'stack', rev: [0.1, 0.9, 0.05, 0.28], ind: [0.1, 0.9, 0.34, 0.56] }, { kind: 'lid', x0: 0, x1: 0.66, j0: 3, j1: 7 }],
  cab: { A: [2.02], B: [1.5, 1.98], C: [-2.02, 2.02], D: [-2.26], w1: 0.8, pA: 0.06, rail: 0.08, pC: 0.08, windows: [[0.72, 1.94], [-0.52, 0.62], [-1.9, -0.62]], pillars: [[0.62, 0.72], [-0.62, -0.52]], arch: 0.05, bowF: 0.2, bowR: 0.08, rB: 0.16, rC: 0.14, tum: 1.6, crown: 0.05, hex: '#f3ecd9', sideHex: '#f3ecd9', fixed: true, beltHex: '#e9b44c' },
  power: { id: 'b4', at: 'lid', k: 0.98, y: 0.66, z: -1.86, zb: -1.42, xw: 0.68, yF: 0.36, yT: 1.13, cover: '#3f8f8a', fits: ['b4', 'ev', 'i3', 'i4'] }, towbar: [0, 0.4, -2.52],
  det: { doors: [[1.78, 0.68, { lean: 0, y: 0.13 }]], handles: [[0.8, 1.03, 0.18]], hood: null, mirror: { black: true, w: 0.16, h: 0.2 }, sillH: 0.08, badgeF: 0.88, fuel: [-1.5, 0.98, 0.07] },
  seat: [0.42, 0.78, 0.86], rearSeat: [-0.9, 0.92], zBack: -1.4, plates: { f: 0.46, r: 0.4, fo: 0.09, ro: 0.09 }, marks: { engine: { z: -2.0, y: 1.0 } }, rimColor: '#f3ecd9', wheelStyle: 'steel', innerHex: '#c9b48c', seatHex: '#3f8f8a',
  extra(c) {
    const { P, hi, sh } = c, T = P.trim; barBumper(c, true, 0.4, 0.16, '#dfe3e6', 0.075); barBumper(c, false, 0.4, 0.16, '#dfe3e6', 0.075);
    // roof rack with two boards and a rolled awning down one side
    for (const z of [0.7, -0.4, -1.5]) sBox(T, 0, 2.11, z, 1.36, 0.035, 0.05, '#2a2c30'); for (const [x, L, a, b] of [[0.3, 2.6, '#f26b4e', '#f7e6b8'], [-0.24, 2.3, '#2ec4b6', '#ffffff']]) { sPill(T, x, 2.17, -0.35, 0.46, 0.06, L, 0.028, a, -0.01); if (hi) { sBox(T, x, 2.206, -0.35, 0.06, 0.006, L * 0.8, b); sPill(T, x, 2.27, -0.35 - L * 0.42, 0.02, 0.14, 0.16, 0.008, '#22252a', 0.3); } }
    if (hi) { sTube(T, [[0.86, 1.97, 0.5], [0.86, 1.97, -1.9]], 0.05, 8, '#e9b44c'); { const F = P.hoodF; badge(F, [0, 0.98, sh.P(3, 0.98)[2] - 0.004], [0, 0, -1], 0.06); sBox2(F, 0.42, 0.62, -2.345, 0.1, 0.03, 0.02, '#c9ced3'); for (const y of [0.9, 0.95, 1.0]) patch(F, sh, sh.ux(0.58, y, false), sh.ux(0.34, y, false), y - 0.012, y + 0.012, -0.004, 3, 1, '#17181a'); } }
  },
};
CAR_SPECS.suv_police = Object.assign({}, CAR_SPECS.suv, { H: 2.02, police: true, rimColor: '#3a3d42', wheelStyle: 'offroad' });
function ringLamp({ P, hi }, o) {
  const mid = (o.u0 + o.u1) / 2 - 0.02, n = o.nrm(mid, 0.5), q = along(o.at(mid, 0.5), n, 0.006);
  if (!hi) { both(P, 'head', (S) => quadIn(S, o, o.u0 + 0.04, o.u1 - 0.05, 0.05, 0.95, -0.012, LENS, 1)); both(P, 'ind', (S) => quadIn(S, o, o.u1 - 0.04, o.u1, 0.1, 0.9, -0.012, AMBER, 1)); return; }
  both(P, 'trim', (S) => { sDisc(S, along(q, n, -0.03), n, 0.07, 0.09, 0.05, 18, '#c4cad0'); });
  both(P, 'head', (S) => { sRing(S, along(q, n, 0.0), n, 0.086, 0.009, 22, '#ffffff'); sDome(S, along(q, n, -0.012), n, 0.06, 0.03, 14, LENS); });
  both(P, 'ind', (S) => { quadIn(S, o, o.u1 - 0.035, o.u1 - 0.004, 0.12, 0.88, o.d * 0.2, AMBER, 1); });
}
// Mulo: panel van with a stub nose, waist rail and barn doors
CAR_SPECS.van = {
  L: 5.2, W: 2.02, H: 2.35, clr: 0.28, wr: 0.36, ww: 0.25, wb: 3.25, ax: 0.15, gap: 0.055, cF: 2.2, cR: -2.3, nF: 4, nR: 9, r: 0.03, flare: 0.022, flareW: 0.12,
  nose: [[0.28, 2.5], [0.4, 2.58], [0.6, 2.6], [0.85, 2.56], [1.0, 2.48], [1.1, 2.38]], tail: [[0.3, -2.57], [0.45, -2.6], [1.3, -2.6]],
  plan: [[-2.62, 0.985], [-1.5, 1], [1.2, 1], [2.2, 0.975], [2.6, 0.965]],
  sec: [[0, 0.95], [0.2, 0.98], [0.6, 1], [1, 0.992]],
  edge: [[-2.6, 1.3], [0.6, 1.3], [1.5, 1.27], [2.0, 1.2], [2.35, 1.09], [2.55, 0.98]],
  crown: [[-2.5, 0], [0, 0], [1.6, 0.02], [2.1, 0.03], [2.5, 0]],
  sv: [0.08, 0.2, 0.32, 0.45, 0.6, 0.75, 0.9],
  fy: [0.36, 0.5, 0.56, 0.62, [0.7, 0.72], [0.86, 0.93], 0.92], ry: [0.42, 0.52, 0.62, 0.75, 0.9, 1.05, 1.18], lo: [2, 5],
  front: [
    { kind: 'led', x0: 0.52, x1: 0.93, j0: 5, j1: 6, d: 0.06, lens: [0.3], r: 0.06, wall: '#15171a', back: '#33373c' },
    { kind: 'grille', x0: 0, x1: 0.47, j0: 4, j1: 6, d: 0.05, bars: 4, barHex: '#2a2d31', frame: '#17181a' },
    { kind: 'grille', x0: 0, x1: 0.6, j0: 1, j1: 2, d: 0.05, bars: 2 },
  ],
  rear: [{ kind: 'tail', x0: 0.87, x1: 0.995, j0: 4, j1: 7, d: 0.025, sig: 'stack', rev: [0.1, 0.9, 0.05, 0.28], ind: [0.1, 0.9, 0.34, 0.56] }],
  cab: { A: [2.0], B: [1.3, 2.12], C: [-2.42, 2.17], D: [-2.585], w1: 0.88, ins: -0.022, pA: 0.075, rail: 0.13, pC: 0.1, windows: [[0.72, 1.84]], arch: 0.05, bowF: 0.09, bowR: 0.01, rB: 0.16, rC: 0.1, tum: 2.2, crown: 0.04, bCD: 0.01, bAB: 0.03, wr: 0.05, sill: 0.03,
    roof: (a, b, q, q1) => (a.s === 2 ? (a.f > 0.15 && b.f < 0.72 && q < 0.7 && q1 > 0.2 ? 'glass' : 'body') : null), rg0: 2 },
  power: { id: 'd4t', at: 'front', rot: -Math.PI / 2, k: 0.92, z: 2.2, zf: 2.5, zb: 1.84, max: 1.1, fits: ['i4', 'i4t', 'd4t', 'ev', 'candela'] }, towbar: [0, 0.4, -2.78],
  det: { doors: [[1.74, 0.64, { lean: 0.0, y: 0.12 }]], handles: [[0.76, 1.08, 0.19]], handleHex: '#17181a', hood: [2.46, 0.84, 0.9], hoodBow: 0.03, mirror: null, wiper: { f: 0.12 }, trunkCut: [[0.002, 0.46, 1.3]], sillH: 0.07, mz: 0.35 },
  seat: [0.45, 0.86, 1.05], rearSeat: null, zBack: 0.62, plates: { f: 0.43, r: 0.5, fo: 0.02, ro: 0.05 }, marks: { engine: { z: 2.2, y: 1.12 } }, rimColor: '#e8eaec', wheelStyle: 'steel', innerHex: '#26282b', seatHex: '#33383f',
  extra(c) {
    const { P, sh, cab, hi, con } = c, T = P.trim, dk = '#0b0b0c';
    // black lower band and bumpers
    patch(T, sh, 0, 0.98, (u) => c.level(u, 0) - 0.004, (u) => c.level(u, 0) + 0.075, -0.012, hi ? 12 : 3, 1, PLASTIC);
    barBumper(c, false, 0.42, 0.16, PLASTIC, 0.05);
    const X = (z, y) => bodyX(sh, cab, z, y);
    // waist rail and slide rail
    seamZ(T, sh, [[2.1, 0.98], [1.6, 1.02], [-2.3, 1.02]], hi ? 0.055 : 0.06, '#1b1d20', hi ? 0.008 : 0.014);
    if (hi) {
      const vline = (z, y0, y1, w = 0.009, hex = GAP) => { for (let i = 0; i < 8; i++) { const a = lerp(y0, y1, i / 8), b = lerp(y0, y1, (i + 1) / 8); const m = T.mark, n = [1, 0, 0]; T.flat([X(z, a) + 0.003, a, z + w / 2], [X(z, a) + 0.003, a, z - w / 2], [X(z, b) + 0.003, b, z - w / 2], [X(z, b) + 0.003, b, z + w / 2], rgb(hex)); T.mirror(m); } };
      const hline = (y, z0, z1, h, hex, off = 0.003) => { const m = T.mark, n = 6; for (let i = 0; i < n; i++) { const a = lerp(z0, z1, i / n), b = lerp(z0, z1, (i + 1) / n); T.flat([X(a, y - h / 2) + off, y - h / 2, a], [X(b, y - h / 2) + off, y - h / 2, b], [X(b, y + h / 2) + off, y + h / 2, b], [X(a, y + h / 2) + off, y + h / 2, a], rgb(hex)); } T.mirror(m); };
      vline(0.64, 1.28, 2.06); vline(0.6, 0.5, 2.06); vline(-0.56, 0.5, 2.06); hline(2.06, 0.6, -0.56, 0.009, GAP); hline(0.5, 0.6, -0.56, 0.009, GAP); hline(1.36, -0.56, -1.9, 0.03, '#0d0e0f', 0.004);
      const m = P.body.mark; if (!c.s.decal) for (const z of [-0.95, -1.35, -1.75, -2.15]) { const g = []; for (const [dz, o] of [[0.045, -0.002], [0.025, 0.012], [-0.025, 0.012], [-0.045, -0.002]]) { const r = []; for (let i = 0; i <= 5; i++) { const y = lerp(1.5, 2.0, i / 5); r.push([X(z, y) + o, y, z + dz]); } g.push(r); } P.body.grid(g, {}); } P.body.mirror(m); // pressed ribs
      handle(c, 0.44, 1.12, '#17181a', 0.16); sBox2(T, 0.1, 1.14, -2.63, 0.035, 0.18, 0.03, '#17181a');
      sBox(T, 0, 1.78, -2.605, 0.012, 0.86, 0.012, GAP); sBox(P.tail, 0, 2.13, -2.52, 0.34, 0.03, 0.03, RED);
      for (const y of [0.55, 1.22]) sBox2(T, 0.965, y, -2.59, 0.03, 0.09, 0.03, '#2a2c2f');
    }
    // truck style mirrors
    const zm = 1.72, x0 = cab.hw(zm, 1.5); if (hi) { const m = T.mark; sBeam(T, x0 - 0.01, 1.42, zm, x0 + 0.13, 1.42, zm + 0.02, 0.03, 0.03, dk); sBeam(T, x0 - 0.02, 1.68, zm - 0.06, x0 + 0.13, 1.68, zm + 0.02, 0.03, 0.03, dk); sPill(T, x0 + 0.16, 1.55, zm + 0.02, 0.17, 0.34, 0.09, 0.04, '#17181a'); sBox(T, x0 + 0.16, 1.55, zm - 0.028, 0.135, 0.29, 0.006, '#dfe6ec'); T.mirror(m); } else sBox2(T, x0 + 0.15, 1.55, zm, 0.17, 0.34, 0.09, '#17181a');
    // roof rack
    const yr = 2.31; for (const z of [0.6, -0.5, -1.6]) { sBox(T, 0, yr, z, 1.62, 0.03, 0.05, '#26282b'); if (hi) sBox2(T, 0.8, yr - 0.05, z, 0.04, 0.11, 0.07, '#26282b'); }
    for (const x of [0.78, -0.78]) sBeam(T, x, yr + 0.03, 0.7, x, yr + 0.03, -1.7, 0.035, 0.035, '#26282b');
    if (hi) for (const x of [0.15, 0.42]) sBeam(T, x, yr + 0.05, 0.75, x, yr + 0.05, -1.95, 0.03, 0.05, '#b9862f');
    if (hi) for (let i = 0; i < 8; i++) sBox(T, 0.285, yr + 0.05, 0.6 - i * 0.33, 0.25, 0.025, 0.03, '#b9862f'); // ladder
    if (c.s.decal) livery(c, c.s.decal, -0.62, -2.28, 1.42, 1.98, true);
  },
};
CAR_SPECS.van_pollo = Object.assign({}, CAR_SPECS.van, { decal: R_POLLO });

// Atlas: rounded cab-over with a visor, box body on a ladder chassis
CAR_SPECS.truck = {
  L: 7.7, W: 2.46, H: 3.35, clr: 0.5, wr: 0.5, ww: 0.32, wb: 5.175, wbMeta: 5.175, ax: 0.1625, arches: [2.75], gap: 0.08, cF: 3.37, cR: 2.16, nF: 4.6, nR: 12, r: 0.03, flare: 0.03, flareW: 0.14,
  nose: [[0.45, 3.78], [0.6, 3.85], [1.1, 3.86], [1.6, 3.82], [1.75, 3.79]], tail: [[0.4, 2.08], [1.9, 2.08]],
  plan: [[2, 0.985], [2.7, 1], [3.3, 0.99], [3.9, 0.98]], sec: [[0, 0.95], [0.3, 0.99], [0.7, 1], [1, 0.985]],
  edge: [[2, 1.76], [2.9, 1.76], [3.5, 1.74], [3.9, 1.7]], crown: [[2, 0], [3.4, 0.0], [3.9, 0]],
  sv: [0.1, 0.2, 0.32, 0.5, 0.68, 0.8, 0.9],
  fy: [0.62, 0.8, 0.88, 1.06, 1.13, 1.36, 1.63], ry: [0.7, 0.9, 1.0, 1.15, 1.3, 1.45, 1.6], lo: [3, 6],
  front: [
    { kind: 'none', make: squareLamp, x0: 0.72, x1: 1.12, j0: 2, j1: 4, d: 0.05, lampMark: 1 },
    { kind: 'grille', x0: 0, x1: 0.62, j0: 2, j1: 5, d: 0.08, bars: 6, barHex: '#c3c8cd', barT: 0.28, frame: CHROME, frameW: 0.03 },
    { kind: 'lid', x0: 0, x1: 0.98, j0: 5, j1: 7 },
  ],
  rear: [],
  cab: { A: [3.58], B: [3.36, 2.8], C: [2.3, 2.84], D: [2.115], w1: 0.95, ins: -0.022, pA: 0.09, rail: 0.13, pC: 0.17, windows: [[2.34, 3.5]], arch: 0.03, bowF: 0.15, bowR: 0.0, rB: 0.16, rC: 0.12, tum: 2.4, crown: 0.04, noRear: true, wr: 0.06, sill: 0.03 },
  power: { id: 'd6t', at: 'lid', k: 0.76, y: 0.8, z: 3.08, zb: 2.26, zm: 3.5, xw: 0.8, nar: 0.47, yF: 0.62, yT: 1.55, yE: 1.4, max: 1.85, fits: ['d6t'] },
  det: { doors: [[3.4, 2.22, { lean: 0.0, y: 0.32 }]], handles: [[2.36, 1.5, 0.2]], sill: null, mirror: null, wiper: { f: 0.2 } },
  seat: [0.55, 1.45, 2.85], rearSeat: null, zBack: 2.16, plates: { f: 0.7, r: 0.86, fo: 0.02, ro: 5.93 }, innerHex: '#2a2723', seatHex: '#5a3b2c',
  marks: { head: { y: 0.98, z: 3.84, x: 0.86 }, tail: { y: 0.82, z: -3.82, x: 1.0 }, engine: { z: 3.3, y: 1.9 }, indF: { x: 1.08, y: 0.98, z: 3.78 }, indR: { x: 1.13, y: 0.82, z: -3.83 } },
  rimColor: '#eef0f2', wheelStyle: 'truck',
  extra(c) {
    const { P, hi, sh, cab, con } = c, T = P.trim, W = 2.46, dk = '#17181a', gm = '#26282b';
    // bumper, steps
    barBumper(c, true, 0.66, 0.26, hi ? '#33363a' : '#33363a', 0.07);
    if (hi) { sBox2(T, 0.95, 0.66, 3.9, 0.2, 0.07, 0.05, '#0b0c0d'); both(P, 'head', (S) => sDome(S, [0.95, 0.66, 3.92], [0, 0, 1], 0.035, 0.012, 10, '#fff0c0')); }
    sBox2(T, 1.12, 0.46, 2.3, 0.2, 0.05, 0.42, '#7b8086'); if (hi) sBox2(T, 1.1, 0.74, 2.2, 0.16, 0.05, 0.22, '#7b8086');
    if (hi) { const F = P.hoodF, U = (x, y) => sh.ux(x, y), m = F.mark; for (const y of [1.3, 1.36, 1.42]) patch(F, sh, 0, U(0.72, y), y - 0.017, y + 0.017, -0.006, 5, 1, '#17181a', false); patch(F, sh, 0, U(0.72, 1.5), 1.492, 1.506, -0.007, 5, 1, CHROME, false); F.mirror(m); badge(F, [0, 1.56, sh.P(0, 1.56)[2] + 0.004], [0, 0, 1], 0.05); } // the service panel in front of the engine
    // visor + marker lamps + horns
    const k0 = con.filter((k) => k.s === 0).pop(), n = hi ? 8 : 2, g = []; for (let i = 0; i <= n; i++) { const q = lerp(0.9, -0.9, i / n), p = cab.T(k0, q); g.push([[p[0], p[1] + 0.03, p[2] + 0.0], [p[0], p[1] - 0.05, p[2] + 0.2], [p[0], p[1] - 0.075, p[2] + 0.19], [p[0], p[1] - 0.02, p[2] - 0.01]]); } P.body.grid(g, { flip: false });
    for (const x of hi ? [0.9, 0.45, 0, -0.45, -0.9] : [0.9, -0.9]) { const p = cab.T(con.filter((k) => k.s === 1)[2], x / 1.1); sPill(P.tail, p[0], p[1] + 0.03, p[2], 0.11, 0.05, 0.07, 0.015, '#ff8a1f'); }
    if (hi) for (const x of [0.28, -0.28]) { sCyl(T, x, 2.98, 2.75, 0.02, 0.055, 0.5, 10, CHROME, Math.PI / 2); sBox(T, x, 2.93, 2.7, 0.03, 0.08, 0.05, CHROME); }
    // mirrors
    { const m = T.mark, x = cab.hw(3.3, 2.2); if (hi) { sTube(T, [[x - 0.02, 1.85, 3.3], [x + 0.2, 1.85, 3.38], [x + 0.22, 2.5, 3.38], [x - 0.04, 2.55, 3.3]], 0.014, 5, dk); sPill(T, x + 0.22, 2.25, 3.4, 0.22, 0.42, 0.09, 0.03, dk); sBox(T, x + 0.22, 2.25, 3.352, 0.18, 0.36, 0.006, '#dfe6ec'); sPill(T, x + 0.22, 1.93, 3.4, 0.2, 0.16, 0.08, 0.03, dk); } else sBox(T, x + 0.2, 2.2, 3.4, 0.2, 0.6, 0.08, dk); T.mirror(m); }
    // chassis: rails, tanks, mudguards
    for (const x of [0.45, -0.45]) sBox(T, x, 0.78, -0.75, 0.12, 0.24, 6.1, '#141517');
    const zR1 = -1.85, zR2 = -3.0;
    if (hi) {
      sCyl(T, 0.93, 0.74, 1.1, 0.3, 0.3, 1.15, 16, '#b9bec3', Math.PI / 2); for (const z of [0.7, 1.5]) sCyl(T, 0.93, 0.74, z, 0.306, 0.306, 0.05, 16, '#33363a', Math.PI / 2);
      sBox(T, -0.93, 0.72, 1.3, 0.5, 0.45, 0.62, '#2a2c2f'); sBox(T, -0.93, 0.72, 0.75, 0.46, 0.36, 0.3, '#17181a'); for (const y of [0.62, 0.82]) sCyl(T, -0.75, y, 0.15, 0.1, 0.1, 0.7, 10, '#5a5f64', Math.PI / 2);
      for (const z of [zR1, zR2]) sCyl(T, 0, 0.5, z, 0.09, 0.09, 1.8, 8, '#101113', 0, 0, Math.PI / 2);
      sCyl(T, -1.08, 2.3, 2.0, 0.055, 0.055, 1.9, 10, CHROME); sCyl(T, -1.08, 1.9, 2.0, 0.085, 0.085, 0.8, 12, '#8f969c'); // stack
      for (const z of [zR1, zR2]) { const a = []; for (let i = 0; i <= 8; i++) { const t = Math.PI * (0.05 + 0.9 * i / 8), Z = z + Math.cos(t) * 0.57, Y = 0.5 + Math.sin(t) * 0.57; a.push([[1.23, Y, Z], [0.72, Y, Z]]); } const m = T.mark; T.grid(a, { hex: dk, flip: false }); T.grid(a, { hex: dk, flip: true }); T.mirror(m); }
      sBox2(T, 0.97, 0.52, -3.72, 0.46, 0.5, 0.02, '#0f1011');
    } else { sCyl(T, 0.93, 0.74, 1.1, 0.3, 0.3, 1.15, 8, '#b9bec3', Math.PI / 2); sBox(T, -0.93, 0.72, 1.1, 0.5, 0.45, 0.9, '#2a2c2f'); }
    // box body
    const z0 = -3.82, z1 = 1.96, y0 = 1.06, y1 = 3.32, H = W / 2, al = '#a9aeb3';
    if (hi) sPill(P.body, 0, (y0 + y1) / 2, (z0 + z1) / 2, W, y1 - y0, z1 - z0, 0.05, '#ffffff'); else sBox(P.body, 0, (y0 + y1) / 2, (z0 + z1) / 2, W, y1 - y0, z1 - z0, '#ffffff');
    for (const x of [1, -1]) { sBox(T, x * H, y0 + 0.05, (z0 + z1) / 2, 0.05, 0.13, z1 - z0 + 0.02, gm); sBox(T, x * H, y1 - 0.04, (z0 + z1) / 2, 0.045, 0.07, z1 - z0 + 0.02, al); }
    if (hi) {
      for (const z of [z0 + 0.03, z1 - 0.03]) sBox2(T, H, (y0 + y1) / 2, z, 0.045, y1 - y0, 0.07, al);
      for (let i = 1; i < 8; i++) { const z = lerp(z0, z1, i / 8); sBox2(T, H + 0.004, 2.86, z, 0.006, 0.7, 0.012, '#c5cacf'); sBox2(T, H + 0.004, 1.36, z, 0.006, 0.42, 0.012, '#c5cacf'); }
      for (const z of [-3.6, -1.9, -0.2, 1.7]) both(P, 'tail', (S) => sBox(S, H + 0.03, y0 + 0.05, z, 0.02, 0.035, 0.08, z > 1 ? '#ff8a1f' : RED));
      // reefer unit over the cab
      sPill(T, 0, 2.95, 2.06, 1.5, 0.6, 0.2, 0.05, '#e6e9ec'); sBox(T, 0, 2.95, 2.165, 1.2, 0.4, 0.01, '#33363a');
      // roll-up door
      for (let i = 0; i < 9; i++) sBox(P.body, 0, lerp(1.2, 3.1, (i + 0.5) / 9), z0 - 0.012, W - 0.22, 0.195, 0.02, '#e2e2e2');
      sBox2(T, H - 0.05, (y0 + y1) / 2, z0 - 0.01, 0.1, y1 - y0, 0.04, al); sBox(T, 0, y1 - 0.06, z0 - 0.01, W, 0.12, 0.04, al); sBox(T, 0, 1.3, z0 - 0.035, 0.3, 0.05, 0.03, dk);
    } else sBox(T, 0, (y0 + y1) / 2, z0 - 0.01, 0.06, y1 - y0 - 0.2, 0.02, '#8d9297');
    // rear: underrun bar and lamps
    sBox(T, 0, 0.55, z0 + 0.12, W - 0.2, 0.12, 0.08, '#d9a62b'); sBox(T, 0, 0.86, z0 + 0.03, W - 0.06, 0.2, 0.1, gm);
    if (hi) { for (let i = 0; i < 6; i++) sBox(T, -1.0 + i * 0.4, 0.55, z0 + 0.078, 0.18, 0.122, 0.006, '#b3261e'); }
    both(P, 'tail', (S) => { if (hi) { sDome(S, [0.92, 0.86, z0 - 0.022], [0, 0, -1], 0.06, 0.02, 14, RED); sDome(S, [0.77, 0.86, z0 - 0.022], [0, 0, -1], 0.06, 0.02, 14, RED); } else sBox(S, 0.86, 0.86, z0 - 0.03, 0.3, 0.12, 0.03, RED); sBox(S, H - 0.1, y1 - 0.06, z0 - 0.035, 0.12, 0.05, 0.02, RED); });
    both(P, 'ind', (S) => { if (hi) sDome(S, [1.07, 0.86, z0 - 0.022], [0, 0, -1], 0.06, 0.02, 14, AMBER); else sBox(S, 1.08, 0.86, z0 - 0.03, 0.1, 0.12, 0.03, AMBER); });
    both(P, 'rev', (S) => (hi ? sDome(S, [0.62, 0.86, z0 - 0.022], [0, 0, -1], 0.05, 0.016, 12, '#ffffff') : sBox(S, 0.6, 0.86, z0 - 0.03, 0.1, 0.1, 0.03, '#ffffff')));
    for (const s of [1, -1]) addDecal(P.decal, s * (H + 0.012), 2.12, (z0 + z1) / 2, 5.5, 1.03, s > 0 ? 'L' : 'R', c.s.decal);
  },
};
{ const w = [], W = 2.46, ww = 0.32, wx = W / 2 - ww / 2 - 0.05; for (const s of [1, -1]) w.push({ x: s * wx, z: 2.75, r: 0.5, w: ww, steer: true }); for (const z of [-1.85, -3.0]) for (const s of [1, -1]) w.push({ x: s * (wx - 0.02), z, r: 0.5, w: ww * 1.5, rear: true }); CAR_SPECS.truck.wheels = w; }
CAR_SPECS.truck_mango = Object.assign({}, CAR_SPECS.truck, { decal: R_MANGO });
CAR_SPECS.truck_faro = Object.assign({}, CAR_SPECS.truck, { decal: R_FARO });
// ----------------------------------------------------------------------------- houses on wheels: two motorhomes and a caravan
// closed outline in the side view from corners [z, y, radius, k]; k scales the rounding of the edge there (hull)
function outlineOf(l, seg = 4) {
  const n = l.length, o = [];
  l.forEach(([z, y, r = 0, k = 1], i) => {
    if (!r) { o.push([z, y, k]); return; }
    const a = l[(i - 1 + n) % n], b = l[(i + 1) % n], la = Math.hypot(a[0] - z, a[1] - y), lb = Math.hypot(b[0] - z, b[1] - y), d = Math.min(r, la * 0.48, lb * 0.48);
    for (let q = 0; q <= seg; q++) { const t = q / seg, s = 1 - t, m = 2 * s * t, A = s * s, B = t * t; o.push([A * (z + (a[0] - z) / la * d) + m * z + B * (z + (b[0] - z) / lb * d), A * (y + (a[1] - y) / la * d) + m * y + B * (y + (b[1] - y) / lb * d), k]); }
  });
  let s = 0; for (let i = 0; i < o.length; i++) { const p = o[i], q = o[(i + 1) % o.length]; s += p[0] * q[1] - q[0] * p[1]; } return s < 0 ? o.reverse() : o; // counter-clockwise with z to the right
}
const archPts = (z, y, r, yb, n) => { const o = [[z - r, yb, 0, 0.2]]; for (let i = 0; i <= n; i++) { const a = Math.PI * (1 - i / n); o.push([z + Math.cos(a) * r, y + Math.sin(a) * r, 0, 0.2]); } o.push([z + r, yb, 0, 0.2]); return o; };
const boxOut = (z0, z1, y0, y1, r, seg) => outlineOf([[z0, y0, r], [z1, y0, r], [z1, y1, r], [z0, y1, r]], seg);
function sheet(S, out, X, hex) { // flat filled outline on the left flank; X = x of the plane, or (z, y) => x
  const c = typeof hex === 'string' ? rgb(hex) : hex, x = typeof X === 'function' ? X : () => X, n = [1, 0, 0];
  for (const t of THREE.ShapeUtils.triangulateShape(out.map((p) => new THREE.Vector2(p[0], p[1])), [])) { const q = t.map((i) => [x(out[i][0], out[i][1]), out[i][1], out[i][0]]); if (cross(...q)[0] < 0) q.reverse(); S.tri(...q, n, n, n, c); }
}
// moulded shell: the outline is the middle section; towards the sides it curls in with radius r (points marked 'z': only lengthwise, where two shells meet). col(z, y) -> hex
function hull(S, out, hw, r, col, hi) {
  const n = out.length, mid = (Math.min(...out.map((p) => p[0])) + Math.max(...out.map((p) => p[0]))) / 2, inn = (k) => out.map((p, i) => { if (p[2] === 'z') return [p[0] - Math.sign(p[0] - mid) * r * k, p[1]]; const a = out[(i - 1 + n) % n], b = out[(i + 1) % n], dz = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dz, dy) || 1; return [p[0] - dy / l * r * p[2] * k, p[1] + dz / l * r * p[2] * k]; });
  const st = (hi ? [0, 0.12, 0.35, 0.65, 1] : [0, 1]).map((t) => { const a = t * Math.PI / 2; return [hw - r + r * Math.cos(a), inn(1 - Math.sin(a))]; }), row = (i) => { i %= n; const o = st.map(([x, l]) => [x, l[i][1], l[i][0]]); o.push([0, out[i][1], out[i][0]]); return o; }, pts = []; for (let i = 0; i <= n; i++) pts.push(row(i));
  const m = S.mark; S.grid(pts, { sym: true, col: (i) => { const a = out[i], b = out[(i + 1) % n]; return rgb(col((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, a[2] < 0.5 && b[2] < 0.5)); } }); sheet(S, st[0][1], hw, col(0, 9)); S.mirror(m);
}
// things that stick to one flank or to both: fn draws them on the left (+X) into Q
function flank(P, sides, fn) {
  const K = ['trim', 'glass', 'home', 'body', 'bodyF', 'inner'], Q = {}; for (const k of K) Q[k] = new Soup(); fn(Q);
  for (const k of K) { if (!Q[k].p.length) continue; if (sides >= 0) push(P[k], Q[k]); if (sides <= 0) { const t = new Soup(); push(t, Q[k]); t.mirror(0); const h = t.p.length / 2; push(P[k], { p: t.p.slice(h), n: t.n.slice(h), c: t.c.slice(h) }); } }
}
/** Caravan window: acrylic pane in a dark frame, pleated curtains, and a lamp behind it at night. sides: 1 left, -1 right, 0 both. X = x of the wall */
function pane({ P, hi }, X, z0, z1, y0, y1, o = {}) {
  const x = typeof X === 'function' ? X : () => X, off = (d) => (z, y) => x(z, y) + d, r = o.r ?? 0.07;
  flank(P, o.side ?? 0, (Q) => {
    if (!hi) { sheet(Q.home, boxOut(z0, z1, y0, y1, 0), off(0.012), '#c08a4c'); return; }
    const a = boxOut(z0 - 0.03, z1 + 0.03, y0 - 0.03, y1 + 0.03, r + 0.02, 3), b = boxOut(z0, z1, y0, y1, r, 3), ring = []; for (let i = 0; i <= a.length; i++) { const p = a[i % a.length], q = b[i % b.length]; ring.push([[x(q[0], q[1]) + 0.004, q[1], q[0]], [x(q[0], q[1]) + 0.02, q[1], q[0]], [x(p[0], p[1]) + 0.016, p[1], p[0]], [x(p[0], p[1]) - 0.01, p[1], p[0]]]); }
    Q.trim.grid(ring, { hex: o.frame || '#17191c' }); sheet(Q.trim, b, off(0.004), '#0a0a0b'); sheet(Q.home, b, off(0.006), '#f0bf7c'); sheet(Q.glass, b, off(0.021), '#ffffff');
    const w = (z1 - z0) * (o.curtain ?? 0.2), n = 8; if (w > 0) for (const [c0, c1] of [[z0 + 0.01, z0 + w], [z1 - w, z1 - 0.01]]) { const g = []; for (let i = 0; i <= n; i++) { const z = lerp(c0, c1, i / n); g.push([y0 + 0.012, lerp(y0, y1, 0.45), y1 - 0.012].map((y, j) => [x(z, y) + 0.0125 + (i % 2 ? 0.0045 : -0.003), y, j === 1 ? lerp(z, z < (z0 + z1) / 2 ? z0 : z1, 0.12) : z])); } Q.trim.grid(g, { flip: true, hex: o.cloth || '#e9dcc0' }); }
    if (o.blind) sheet(Q.trim, boxOut(z0 + 0.005, z1 - 0.005, lerp(y1, y0, o.blind), y1 - 0.005, 0), off(0.0165), '#d8d2c4');
    for (const z of [z0 + 0.12, z1 - 0.12]) sBox(Q.trim, x(z, y0) + 0.024, y0 + 0.03, z, 0.008, 0.02, 0.05, '#c9ced3'); // catches
  });
}
// way in: door with its window, handle and folding step; service hatches; vents of the fridge
function homeDoor({ P, hi }, X, z0, z1, y0, y1, side, hex) {
  flank(P, side, (Q) => {
    if (!hi) { sheet(Q.trim, boxOut(z0, z1, y0, y1, 0), X + 0.006, '#c9c6bd'); return; }
    sheet(Q.trim, boxOut(z0 - 0.022, z1 + 0.022, y0 - 0.02, y1 + 0.022, 0.08, 3), X + 0.003, '#2a2c2f'); sheet(Q.bodyF, boxOut(z0, z1, y0, y1, 0.07, 3), X + 0.007, hex); sheet(Q.trim, boxOut(z0 + 0.05, z1 - 0.05, y0 + 0.1, lerp(y0, y1, 0.45), 0.04, 2), X + 0.0095, '#d5d0c3');
    sPill(Q.trim, X + 0.018, lerp(y0, y1, 0.52), z0 + 0.07, 0.03, 0.05, 0.13, 0.012, '#17181a'); sBox(Q.trim, X + 0.02, y1 + 0.05, (z0 + z1) / 2, 0.05, 0.02, z1 - z0 + 0.1, '#c9ced3');
  });
  pane({ P, hi }, X + 0.006, z0 + 0.12, z1 - 0.12, lerp(y0, y1, 0.58), y1 - 0.12, { side, r: 0.05, curtain: 0, blind: 0.4 });
  sBox(P.trim, side * (X + 0.02), y0 - 0.2, (z0 + z1) / 2, 0.34, 0.03, z1 - z0, '#6d7276'); if (hi) for (const z of [z0 + 0.04, z1 - 0.04]) sBeam(P.trim, side * (X - 0.12), y0 - 0.02, z, side * (X + 0.02), y0 - 0.2, z, 0.02, 0.03, '#3a3d40');
}
const hatch = ({ P }, X, z0, z1, y0, y1, side, kind) => flank(P, side, (Q) => {
  sheet(Q.trim, boxOut(z0 - 0.008, z1 + 0.008, y0 - 0.008, y1 + 0.008, 0.035, 2), X + 0.002, '#2b2d30'); sheet(Q.trim, boxOut(z0, z1, y0, y1, 0.03, 2), X + 0.005, kind === 'vent' ? '#d9dad6' : '#e6e3da');
  if (kind === 'vent') { const n = Math.round((y1 - y0) / 0.035); for (let i = 0; i < n; i++) sBox(Q.trim, X + 0.01, lerp(y0 + 0.025, y1 - 0.025, i / (n - 1)), (z0 + z1) / 2, 0.012, 0.012, z1 - z0 - 0.05, '#8f938f'); } else { sBox(Q.trim, X + 0.008, y0 + 0.03, (z0 + z1) / 2, 0.01, 0.025, 0.06, '#5a5e62'); if (kind === 'gas') sBox(Q.trim, X + 0.007, y1 - 0.06, (z0 + z1) / 2, 0.006, 0.05, 0.05, '#e0a12c', 0.785); }
});
function roofHatch({ P, hi }, x, y, z, w = 0.46, l = 0.46) { // a skylight that glows too
  if (!hi) { sBox(P.trim, x, y + 0.04, z, w, 0.08, l, '#d6d8d6'); return; } sPill(P.trim, x, y + 0.02, z, w + 0.06, 0.05, l + 0.06, 0.02, '#e9e9e4'); sPill(P.trim, x, y + 0.065, z, w, 0.06, l, 0.025, '#8f9ba0'); sBox(P.home, x, y + 0.0965, z, w * 0.8, 0.002, l * 0.8, '#d9b27a'); sPill(P.glass, x, y + 0.085, z, w * 0.94, 0.05, l * 0.94, 0.02, '#ffffff');
}
function sunPanel(S, x, y, z, w, l) { sBox(S, x, y + 0.045, z, w, 0.03, l, '#c4c9cd'); sBox(S, x, y + 0.062, z, w - 0.05, 0.006, l - 0.05, '#101c33'); for (let i = 1; i < 6; i++) sBox(S, x, y + 0.0655, z - l / 2 + l * i / 6, w - 0.06, 0.001, 0.008, '#5a6f94'); sBox(S, x, y + 0.0655, z, 0.008, 0.001, l - 0.06, '#5a6f94'); }
function ladder(S, x, z, y0, y1, w = 0.32) { for (const s of [-1, 1]) sTube(S, [[x + s * w / 2, y0, z], [x + s * w / 2, y1 - 0.06, z], [x + s * w / 2, y1 + 0.08, z + 0.1], [x + s * w / 2, y1 + 0.06, z + 0.32]], 0.013, 6, '#c9ced3'); const n = Math.round((y1 - y0) / 0.27); for (let i = 0; i < n; i++) sBeam(S, x - w / 2, y0 + 0.1 + i * 0.27, z, x + w / 2, y0 + 0.1 + i * 0.27, z, 0.022, 0.022, '#b4babf'); }
function bicycle(S, x, y, z, hex) { // across the rack, front wheel to the right of the road
  const n = [0, 0, 1], T = (a, b, r = 0.013, c = hex) => sTube(S, [[x + a[0], y + a[1], z], [x + b[0], y + b[1], z]], r, 6, c), rear = [-0.5, 0], fr = [0.5, 0], bb = [-0.07, -0.02], st = [-0.17, 0.4], hd = [0.34, 0.44];
  for (const [a, b] of [rear, fr]) { sRing(S, [x + a, y + b, z], n, 0.315, 0.019, 26, '#141416', 5); sRing(S, [x + a, y + b, z], n, 0.295, 0.007, 26, '#b9bec3', 4); sDisc(S, [x + a, y + b, z], n, 0.025, 0.025, 0.07, 10, '#8d9297'); for (let i = 0; i < 9; i++) { const t = i / 9 * TAU; sBeam(S, x + a, y + b, z, x + a + Math.cos(t) * 0.29, y + b + Math.sin(t) * 0.29, z, 0.0025, 0.0025, '#c9ced3'); } }
  T(bb, st); T(bb, [0.36, 0.36]); T([-0.15, 0.36], hd); T(rear, bb, 0.009); T(rear, [-0.15, 0.35], 0.008); T([0.34, 0.46], fr, 0.012); T(st, [-0.2, 0.5], 0.01, '#c9ced3'); T([0.34, 0.46], [0.32, 0.55], 0.01, '#c9ced3'); sPill(S, x - 0.21, y + 0.52, z, 0.24, 0.05, 0.13, 0.02, '#1b1b1d'); sBeam(S, x + 0.32, y + 0.55, z - 0.24, x + 0.32, y + 0.55, z + 0.24, 0.02, 0.02, '#2b2d30'); sDisc(S, [x + bb[0], y + bb[1], z - 0.05], n, 0.085, 0.085, 0.008, 18, '#5a5e62'); sBeam(S, x + bb[0], y + bb[1], z - 0.06, x + 0.05, y - 0.13, z - 0.06, 0.018, 0.012, '#8d9297');
}
function bikeRack(S, z, y, hexes) { for (const x of [-0.45, 0.45]) { sTube(S, [[x, y + 0.75, z + 0.06], [x, y + 0.1, z + 0.02], [x, y - 0.34, z + 0.03]], 0.014, 6, '#b9bec3'); sTube(S, [[x, y - 0.34, z + 0.03], [x, y - 0.33, z - 0.16 - hexes.length * 0.16]], 0.014, 6, '#b9bec3'); } hexes.forEach((h, i) => { const Z = z - 0.12 - i * 0.17; sBeam(S, -0.75, y - 0.325, Z, 0.75, y - 0.325, Z, 0.05, 0.015, '#8d9297'); bicycle(S, i ? -0.04 : 0.04, y + 0.005, Z, h); }); }
function crossWin({ P, hi }, prof, w, blind = true) { // window in the front or the rear of a hull: prof = [z, y] points of the wall under it, bottom to top
  const f = prof[0][0] > 0 ? 1 : -1, m = prof.length, N = prof.map((p, i) => { const a = prof[Math.max(0, i - 1)], b = prof[Math.min(m - 1, i + 1)], dz = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dz, dy) || 1; return [-dz / l * f, Math.abs(dy) / l * f, dz / l, dy / l]; });
  const sheetOf = (S, x, g, d, hex, list = prof) => S.grid(list.map((p) => { const i = prof.indexOf(p), n = N[i], e = i === 0 ? -g : i === m - 1 ? g : 0; return [x, 0, -x].map((q) => [q, p[1] + n[0] * d + n[3] * e, p[0] + n[1] * d + n[2] * e]); }), { hex, flip: f < 0 });
  if (!hi) { sheetOf(P.home, w, 0, 0.014, '#c08a4c'); return; } // no glass over it to darken it
  sheetOf(P.trim, w + 0.035, 0.035, 0.006, '#17191c'); sheetOf(P.home, w, 0, 0.011, '#f0bf7c'); sheetOf(P.glass, w, 0, 0.025, '#ffffff'); if (blind) sheetOf(P.trim, w - 0.01, -0.01, 0.017, '#d8d2c4', prof.slice(-2));
}
function emblem(S, X, z, y, k, hex) { // a gull that glides: two long wings and a body
  for (const l of [[[-1, 0.3], [-0.45, 0.16], [0.02, 0.0], [0.12, 0.1], [-0.42, 0.27]], [[0.02, 0.0], [0.4, 0.26], [1.05, 0.34], [0.42, 0.4], [0.02, 0.17]], [[-0.22, -0.05], [0.05, -0.02], [0.34, 0.03], [0.26, 0.09], [0.0, 0.12], [-0.16, 0.05]]]) sheet(S, outlineOf(l.map(([a, b]) => [z + a * k, y + b * k])), X, hex);
}
const lampStack = (P, x, y, z, hi, w = 0.13) => { // upright rear cluster
  if (hi) both(P, 'trim', (S) => { sPill(S, x, y, z + 0.012, w + 0.03, 0.58, 0.04, 0.03, '#1c1d20'); }); const L = (key, dy, h, hex) => both(P, key, (S) => (hi ? sPill(S, x, y + dy, z - 0.008, w, h, 0.03, 0.02, hex) : sBox(S, x, y + dy, z - 0.008, w, h, 0.03, hex))); L('tail', 0.17, 0.2, RED); L('ind', 0.0, 0.11, AMBER); L('rev', -0.11, 0.08, '#ffffff'); L('tail', -0.21, 0.09, RED);
};
const cassette = (P, a, hi) => { const [x, y, z] = a.pos; if (hi) { sPill(P.trim, x, y, z, 0.12, 0.13, a.len + 0.08, 0.045, '#e9ebe9'); for (const s of [1, -1]) sPill(P.trim, x, y, z + s * (a.len / 2 + 0.05), 0.13, 0.14, 0.03, 0.045, '#9ba1a5'); sBox(P.trim, x + a.side * 0.055, y - 0.045, z, 0.02, 0.02, a.len, '#8d9297'); } else sBox(P.trim, x, y, z, 0.12, 0.13, a.len + 0.08, '#e9ebe9'); };

// Albatros 640: a van's face, a bed over the cab and a flat behind
CAR_SPECS.albatros = Object.assign({}, CAR_SPECS.van, {
  L: 6.4, W: 2.06, bodyW: 2.24, H: 3.02, clr: 0.28, wb: 3.7, ax: 0.45, arches: [2.3], cF: 2.725, cR: 1.04,
  nose: [[0.28, 3.025], [0.4, 3.105], [0.6, 3.125], [0.85, 3.085], [1.0, 3.005], [1.1, 2.905]], tail: [[0.3, 0.98], [1.3, 0.98]], plan: [[0.9, 1], [1.7, 1], [2.725, 0.975], [3.125, 0.965]],
  edge: [[0.9, 1.3], [1.12, 1.3], [2.025, 1.27], [2.525, 1.2], [2.875, 1.09], [3.075, 0.98]], crown: [[0.9, 0], [2.12, 0.02], [2.62, 0.03], [3.02, 0]], rear: [],
  cab: { A: [2.525], B: [1.83, 2.1], C: [1.14, 2.14], D: [1.0], w1: 0.88, ins: -0.022, pA: 0.075, rail: 0.13, pC: 0.1, windows: [[1.26, 2.365]], arch: 0.02, bowF: 0.09, bowR: 0, rB: 0.14, rC: 0.08, tum: 2.2, crown: 0.02, wr: 0.05, sill: 0.03, noRear: true },
  power: { id: 'd4t', at: 'front', rot: -Math.PI / 2, k: 0.92, z: 2.725, zf: 3.025, zb: 2.365, max: 1.0, fits: ['i4', 'i4t', 'd4t', 'ev', 'candela'] }, towbar: [0, 0.42, -3.42], awning: { pos: [-1.17, 2.68, -0.75], side: -1, len: 3.5, out: 2.4, drop: 0.42, hex: ['#1f6f78', '#f3ead2'] },
  det: { doors: [[2.265, 1.16, { lean: 0.0, y: 0.12 }]], handles: [[1.28, 1.08, 0.19]], handleHex: '#17181a', hood: [2.985, 0.84, 0.9], hoodBow: 0.03, mirror: null, wiper: { f: 0.12 }, sill: null, mz: 0.35 },
  seat: [0.47, 0.86, 1.56], zBack: 1.06, plates: { f: 0.43, r: 0.62, fo: 0.02, ro: 4.21 }, innerHex: '#3a3733', seatHex: '#5f7f7c',
  marks: { tail: { x: 0.98, y: 0.95, z: -3.2 }, engine: { z: 2.72, y: 1.12 }, indR: { x: 0.98, y: 0.8, z: -3.2 } },
  extra(c) {
    const { P, sh, cab, hi } = c, T = P.trim, X = 1.12, tl = '#1f6f78', co = '#f2784b';
    patch(T, sh, 0, 0.98, (u) => c.level(u, 0) - 0.004, (u) => c.level(u, 0) + 0.075, -0.012, hi ? 12 : 3, 1, PLASTIC);
    // the house: straight back, nose over the cab
    const arch = archPts(-1.4, 0.385, 0.43, 0.36, hi ? 12 : 6), out = outlineOf([[-3.19, 0.36, 0.1], ...arch, [1.02, 0.36, 0.02], [1.02, 2.08, 0.04], [2.42, 2.13, 0.16], [2.66, 2.42, 0.22], [2.16, 2.94, 0.34], [-3.19, 2.94, 0.16]], hi ? 5 : 2);
    hull(P.body, out, X, 0.075, (z, y, a) => (a ? '#0b0b0c' : y < 0.37 ? '#1c1d1f' : '#ffffff'), hi);
    if (hi) flank(P, 0, (Q) => { // livery: a wave that lifts towards the cab, with a coral crest
      const wave = (y0, y1, z0, z1, h) => { const l = [], n = 14; for (let i = 0; i <= n; i++) { const t = i / n; l.push([lerp(z0, z1, t), y0 + h * t * t + Math.sin(t * 5) * 0.05]); } for (let i = n; i >= 0; i--) { const t = i / n; l.push([lerp(z0, z1, t), y0 + h * t * t + Math.sin(t * 5) * 0.05 + (y1 - y0) * (1 - t * 0.75)]); } return outlineOf(l); };
      sheet(Q.bodyF, wave(0.86, 1.08, -3.08, 0.98, 0.52), X + 0.0015, tl); sheet(Q.bodyF, wave(1.115, 1.165, -3.08, 0.98, 0.42), X + 0.0015, co); emblem(Q.bodyF, X + 0.002, -0.35, 2.42, 0.5, tl);
      sheet(Q.trim, outlineOf([[-3.1, 0.38], [-1.86, 0.38], [-1.86, 0.52], [-3.1, 0.52]]), X + 0.004, '#c6c8c6'); sheet(Q.trim, outlineOf([[-0.94, 0.38], [0.99, 0.38], [0.99, 0.52], [-0.94, 0.52]]), X + 0.004, '#c6c8c6');
      const g = []; for (let i = 0; i <= 12; i++) { const t = Math.PI * i / 12; g.push([0.425, 0.485].map((r) => [X + (r < 0.45 ? 0.012 : 0.006), 0.385 + Math.sin(t) * r, -1.4 + Math.cos(t) * r])); } Q.trim.grid(g, { hex: PLASTIC }); for (const [z, y] of [[2.42, 2.3], [-3.05, 2.78]]) sPill(Q.trim, X + 0.005, y, z, 0.02, 0.04, 0.1, 0.01, '#ff9a3a');
    }); else flank(P, 0, (Q) => sheet(Q.bodyF, boxOut(-3.08, 0.98, 0.95, 1.2, 0), X + 0.004, tl));
    const cl = '#e9dcc0'; pane(c, X, -2.95, -1.95, 1.45, 2.05, { side: 1, cloth: cl }); pane(c, X, -0.6, 0.62, 1.42, 2.05, { side: 1, cloth: cl }); pane(c, X, -2.9, -1.75, 1.45, 2.05, { side: -1, cloth: cl }); pane(c, X, -0.95, -0.12, 1.5, 2.0, { side: -1, cloth: cl }); pane(c, X, 1.2, 1.72, 2.36, 2.66, { side: 0, cloth: cl, r: 0.06 });
    homeDoor(c, X, 0.2, 0.86, 0.56, 2.28, -1, '#f3f0e6');
    if (hi) { hatch(c, X, -1.75, -1.25, 1.02, 1.3, 1, 'vent'); hatch(c, X, -1.75, -1.25, 1.55, 1.83, 1, 'vent'); hatch(c, X, -0.82, -0.36, 0.6, 1.02, 1, 'gas'); hatch(c, X, 0.3, 0.46, 0.7, 0.86, 1); hatch(c, X, -2.85, -2.1, 0.62, 0.92, -1); }
    // roof: skylights, solar panel, television dome, extractor; behind: ladder, bicycles, lamps
    roofHatch(c, 0, 2.94, 1.2); roofHatch(c, 0.15, 2.94, -2.35, 0.6, 0.6); if (hi) { roofHatch(c, -0.45, 2.94, -0.4, 0.3, 0.3); sunPanel(T, 0.42, 2.94, -0.55, 0.72, 1.5); sPill(T, -0.5, 3.02, -1.5, 0.62, 0.16, 0.8, 0.06, '#e8e8e2'); sDisc(T, [-0.5, 2.99, 0.55], [0, 1, 0], 0.2, 0.15, 0.14, 18, '#eceae4'); for (const s of [1, -1]) sTube(T, [[s * 0.95, 2.93, 1.0], [s * 0.95, 3.01, 0.9], [s * 0.95, 3.01, -2.9], [s * 0.95, 2.93, -3.0]], 0.014, 6, '#c9ced3'); }
    crossWin(c, [[-3.19, 1.62], [-3.19, 1.97], [-3.19, 2.12]], 0.52); crossWin(c, [[2.56, 2.51], [2.29, 2.8]], 0.42, false); lampStack(P, 0.98, 0.95, -3.2, hi); const z = -3.19; sPill(T, 0, 0.42, z - 0.03, 2.16, 0.17, 0.12, 0.05, hi ? '#33363a' : '#33363a');
    for (const x of [0.5, 0, -0.5]) sBox(P.tail, x, 2.84, z - 0.012, 0.16, 0.03, 0.02, RED);
    if (hi) { ladder(T, 0.82, z - 0.09, 1.3, 2.92, 0.28); bikeRack(T, z - 0.02, 1.12, ['#d8402f', '#2f7fa8']); cassette(P, this.awning, hi); const zm = 2.245, x0 = cab.hw(zm, 1.5), m = T.mark; for (const y of [1.42, 1.68]) sBeam(T, x0 - 0.02, y, zm - (y > 1.5 ? 0.06 : 0), x0 + 0.17, y, zm + 0.02, 0.03, 0.03, '#0b0b0c'); sPill(T, x0 + 0.2, 1.55, zm + 0.02, 0.19, 0.36, 0.09, 0.04, '#17181a'); sBox(T, x0 + 0.2, 1.55, zm - 0.028, 0.15, 0.31, 0.006, '#dfe6ec'); T.mirror(m); sTube(T, [[-0.35, 0.27, -2.4], [-0.35, 0.27, -3.22]], 0.03, 8, '#8d9297'); sBox(T, 0, 0.42, -3.3, 0.07, 0.05, 0.22, '#17181a'); sBall(T, 0, 0.47, -3.4, 0.027, '#c9ced3'); }
    else { sBox2(T, 1.2, 1.55, 2.265, 0.18, 0.36, 0.09, '#17181a'); cassette(P, this.awning, hi); sBox(T, 0, 1.2, z - 0.2, 1.3, 0.5, 0.05, '#3a3d40'); }
    for (const k of hi ? [0.55, -0.55] : []) sBox(T, k, 0.44, -1.05, 0.1, 0.14, 4.2, '#141517');
  },
});
{ const w = [], wx = 1.03 - 0.25 / 2 - 0.03; for (const s of [1, -1]) w.push({ x: s * wx, z: 2.3, r: 0.36, w: 0.25, steer: true }); for (const s of [1, -1]) w.push({ x: s * 0.97, z: -1.4, r: 0.36, w: 0.25, rear: true }); CAR_SPECS.albatros.wheels = w; }

// Gran Tortuga: nine metres in one piece, engine at the back, a screen like a shop window
CAR_SPECS.tortuga = {
  L: 8.9, W: 2.5, H: 3.45, clr: 0.36, wr: 0.48, ww: 0.3, wb: 5.0, ax: 0.35, gap: 0.07, cF: 4.1, cR: -4.1, nF: 4, nR: 6, r: 0.05, flare: 0.012, flareW: 0.12,
  nose: [[0.36, 4.28], [0.5, 4.38], [0.8, 4.43], [1.2, 4.42], [1.45, 4.36]], tail: [[0.4, -4.36], [0.6, -4.42], [1.3, -4.43], [1.5, -4.41]],
  plan: [[-4.45, 0.975], [-3.6, 1], [3.6, 1], [4.45, 0.965]], sec: [[0, 0.96], [0.2, 0.985], [0.6, 1], [1, 0.995]], edge: [[-4.45, 1.52], [2.6, 1.52], [3.6, 1.48], [4.45, 1.36]], crown: [[-4.4, 0], [3.6, 0.01], [4.4, 0]], sv: [0.08, 0.2, 0.34, 0.5, 0.66, 0.8, 0.92],
  fy: [0.46, 0.6, 0.7, 0.84, 0.98, 1.14, 1.28], ry: [0.5, 0.62, 0.72, 0.9, 1.1, 1.3, 1.42], lo: [2, 5],
  front: [{ kind: 'led', make: petalLamp, x0: 0.72, x1: 1.12, j0: 3, j1: 5, d: 0.06, back: '#1d2023' }, { kind: 'grille', x0: 0, x1: 0.58, j0: 1, j1: 3, d: 0.06, bars: 3, barHex: '#c3c8cd', barT: 0.25, frame: CHROME, frameW: 0.02 }],
  rear: [{ kind: 'lid', x0: 0, x1: 0.78, j0: 3, j1: 7 }],
  cab: { A: [4.3], B: [4.06, 3.12], C: [-4.24, 3.16], D: [-4.38], w1: 0.965, ins: -0.022, pA: 0.09, rail: 0.13, pC: 0.1, windows: [[3.0, 4.12]], arch: 0.03, bowF: 0.17, bowR: 0.01, rB: 0.26, rC: 0.2, tum: 3, crown: 0.04, bCD: 0.0, bAB: 0.03, wr: 0.09, sill: 0.03, noRear: true, roofTaper: 0 },
  power: { id: 'd6t', at: 'lid', k: 0.74, y: 0.8, z: -3.86, zb: -3.02, xw: 0.8, yF: 0.52, yT: 1.44, max: 1.75, cover: '#2a2724', fits: ['d6t'] }, awning: { pos: [-1.27, 2.98, -0.55], side: -1, len: 4.6, out: 2.8, drop: 0.5, hex: ['#7a5230', '#efe2c4'] }, towbar: [0, 0.42, -4.66],
  det: { doors: [[3.84, 3.02, { lean: 0, y: 0.3 }]], handles: [[3.1, 1.3, 0.2]], sill: null, hood: null, mirror: null, wiper: { f: 0.14 }, badgeF: 1.12 },
  seat: [0.62, 1.3, 3.18], rearSeat: null, zBack: 2.5, plates: { f: 0.42, r: 0.56, fo: 0.03, ro: 0.03 }, innerHex: '#6b5a44', seatHex: '#a07a4a', headHex: '#d9d0bd', rimColor: '#eef0f2', wheelStyle: 'truck',
  marks: { tail: { x: 1.1, y: 1.1, z: -4.44 }, indR: { x: 1.1, y: 0.95, z: -4.44 }, engine: { z: -4.0, y: 1.3 } },
  extra(c) {
    const { P, sh, cab, hi } = c, T = P.trim, X = (z, y) => bodyX(sh, cab, z, y), br = '#7a5230', gr = '#3c5a46', cl = '#d9c08f';
    patch(T, sh, 0, 0.98, (u) => c.level(u, 0) - 0.004, (u) => c.level(u, 0) + 0.09, -0.014, hi ? 12 : 3, 1, PLASTIC); barBumper(c, false, 0.5, 0.2, '#33363a', 0.05);
    const band = (y0, y1, z0, z1, hex, d = 0.003) => flank(P, 0, (Q) => { const n = hi ? 10 : 2; for (let i = 0; i < n; i++) sheet(Q.bodyF, boxOut(lerp(z0, z1, i / n), lerp(z0, z1, (i + 1) / n), y0, y1, 0), (z, y) => X(z, y) + d, hex); });
    if (hi) { // livery: earth bands and the plates of a shell that thin out towards the front
      band(1.5, 1.56, -4.05, 2.85, br, 0.005); band(1.4, 1.45, -4.05, 3.6, gr);
      flank(P, 0, (Q) => { for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { const k = i / 9, s = 0.19 * (1 - k * 0.55), z = -3.75 + i * 0.36, y = 2.62 - j * 0.335 + (i % 2) * 0.165; if (j > 3 - k * 2.2 || hash3(i, j) < k * 0.6 || y - s < 1.62 || z > -2.78 && z < -1.5 && y < 2.65 && y > 1.6) continue; const h = []; for (let q = 0; q < 6; q++) { const a = q / 6 * TAU; h.push([z + Math.cos(a) * s, y + Math.sin(a) * s * 0.92]); } sheet(Q.bodyF, outlineOf(h), (a, b) => X(a, b) + 0.004, (i + j) % 3 ? br : '#b98a4e'); } });
      const g = []; for (const z0 of [sh.zF, sh.zR]) { const l = []; for (let i = 0; i <= 12; i++) { const t = Math.PI * i / 12; l.push([0.548, 0.61].map((r, j) => { const y = 0.505 + Math.sin(t) * r, z = z0 + Math.cos(t) * r; return [sh.sideX(z, y) + (j ? 0.004 : 0.014), y, z]; })); } g.push(l); } const m = T.mark; for (const l of g) T.grid(l, { hex: '#4a3a2a' }); T.mirror(m);
    } else band(1.38, 1.58, -4.05, 2.85, br, 0.008);
    const at = (d) => (z, y) => X(z, y) + d; for (const [a, b, s] of [[-2.7, -1.6, 0], [-1.2, -0.2, 1], [0.2, 1.6, 1], [1.95, 2.75, 0], [0.9, 1.6, -1], [-1.2, -0.75, -1]]) pane(c, at(0), a, b, 1.78, 2.5, { side: s, cloth: cl }); homeDoor(c, X(0.35, 1.5), 0.0, 0.7, 0.72, 2.66, -1, '#efe7d6');
    if (hi) { for (const [z0, z1, s] of [[-1.5, -0.6, 1], [-0.45, 0.45, 1], [0.6, 1.5, 1], [-1.5, -0.6, -1], [0.95, 1.75, -1]]) hatch(c, X(z0, 0.9) + 0.002, z0, z1, 0.56, 1.24, s); hatch(c, X(-3.4, 1.2), -3.9, -3.2, 0.95, 1.3, 0, 'vent'); }
    for (const z of [2.9, 0.4, -2.2]) roofHatch(c, 0, 3.2, z, 0.62, 0.62); if (hi) { sunPanel(T, 0.55, 3.2, 1.65, 0.9, 1.6); sunPanel(T, -0.55, 3.2, 1.65, 0.9, 1.6); sPill(T, 0, 3.3, -1.05, 0.9, 0.2, 1.1, 0.08, '#e8e2d2'); sDisc(T, [0.5, 3.27, -3.3], [0, 1, 0], 0.3, 0.22, 0.2, 20, '#efe9da'); for (const s of [1, -1]) sTube(T, [[s * 1.05, 3.16, 2.6], [s * 1.05, 3.27, 2.5], [s * 1.05, 3.27, -3.9], [s * 1.05, 3.16, -4.0]], 0.016, 6, '#c9ced3'); }
    crossWin(c, [[-4.365, 1.95], [-4.33, 2.37], [-4.315, 2.55]], 0.7); lampStack(P, 1.1, 1.05, -4.42, hi, 0.12); for (const x of [0.6, 0, -0.6]) { sBox(P.tail, x, 3.03, -4.3, 0.18, 0.035, 0.03, RED); } both(P, 'trim', (S) => sBox(S, 0.9, 3.22, 3.75, 0.1, 0.03, 0.04, '#ff9a3a')); cassette(P, this.awning, hi);
    if (hi) { const F = P.hoodF, U = (x, y) => sh.ux(x, y, false); for (let i = 0; i < 6; i++) { const m = F.mark, y = 0.88 + i * 0.075; patch(F, sh, U(0.58, y), U(0.08, y), y - 0.021, y + 0.021, -0.005, 4, 1, '#17181a', false); F.mirror(m); } badge(F, [0, 1.36, sh.tail(1.36) - 0.006], [0, 0, -1], 0.055); ladder(T, 0.86, -4.5, 1.6, 3.18, 0.3);
      const m = T.mark, zm = 4.2, x0 = 1.13; sTube(T, [[x0, 2.95, 4.0], [x0 + 0.12, 2.94, zm + 0.16], [x0 + 0.16, 2.6, zm + 0.2]], 0.022, 7, '#17181a'); sPill(T, x0 + 0.16, 2.36, zm + 0.2, 0.22, 0.46, 0.1, 0.045, '#17181a'); sBox(T, x0 + 0.16, 2.36, zm + 0.147, 0.18, 0.4, 0.006, '#dfe6ec'); T.mirror(m); sBox(T, 0, 0.42, -4.54, 0.08, 0.05, 0.24, '#17181a'); sBall(T, 0, 0.47, -4.65, 0.027, '#c9ced3'); }
    else sBox2(T, 1.3, 2.36, 4.4, 0.22, 0.5, 0.1, '#17181a');
  },
};
const hash3 = (a, b) => { const x = Math.sin(a * 91.7 + b * 47.3 + 3.1) * 9731.7; return x - Math.floor(x); };

// Grillo: a caravan like a boiled sweet. No engine and no seats: it is towed (meta.hitch)
function buildGrillo(hi) {
  const P = newSoups(), T = P.trim, X = 0.96, c = { P, hi }, cream = '#f4ecd8', zA = -0.22, wr = 0.3, aw = { pos: [-1.0, 2.02, -0.3], side: -1, len: 2.0, out: 1.9, drop: 0.35, hex: ['#e4574a', '#f7ecd2'] };
  const shape = (y0) => { const o = [], n = hi ? 30 : 12; for (let i = 0; i <= n; i++) { const a = Math.PI * i / n, C = Math.cos(a), S = Math.sin(a), k = Math.pow(Math.pow(Math.abs(C), 2.9) + Math.pow(S, 2.9), -1 / 2.9); o.push([-0.2 + C * k * 1.78, y0 + S * k * 1.2, 0, i === 0 || i === n ? 'z' : 1]); } return o; }, yM = 1.12, zOf = (y, f) => -0.2 + f * 1.78 * Math.pow(1 - Math.pow((y - yM) / 1.2, 2.9), 1 / 2.9), prof = (f) => [1.4, 1.52, 1.64, 1.76, 1.88, 1.97].map((y) => [zOf(y, f), y]);
  // painted belly and cream upper, each its own hull; the chrome strip covers the joint
  const belly = outlineOf([[-1.98, yM, 0, 'z'], [-1.95, 0.6, 0.35], [-1.6, 0.36, 0.14, 0.3], ...archPts(zA, 0.325, 0.365, 0.36, hi ? 12 : 6), [1.25, 0.36, 0.14, 0.3], [1.55, 0.62, 0.35], [1.58, yM, 0, 'z']], hi ? 5 : 2), top = outlineOf(shape(yM));
  hull(P.body, belly, X, 0.17, (z, y, a) => (a ? '#0b0b0c' : y < 0.37 ? '#1c1d1f' : '#ffffff'), hi); hull(P.bodyF, top, X, 0.17, () => cream, hi);
  const around = (y, h, hex, d) => { // moulding along the joint of the two shells
    const r = 0.17, pts = [[0, 1.78 + d]]; for (const [f, a0] of [[1, 0], [-1, 1]]) for (let i = 0; i <= (hi ? 5 : 2); i++) { const a = (a0 + i / (hi ? 5 : 2)) * Math.PI / 2; pts.push([X - r + Math.sin(a) * (r + d), f * (1.78 - r) + Math.cos(a) * (r + d)]); } pts.push([0, -1.78 - d]);
    const m = T.mark; T.grid(pts.map(([x, z]) => [[x, y - h, z - 0.2], [x, y + h, z - 0.2]]), { hex, sym: true }); T.mirror(m);
  };
  around(yM, 0.03, '#d5dade', 0.012); if (hi) around(yM, 0.009, '#8f979d', 0.016);
  pane(c, X, 0.42, 1.12, 1.32, 1.84, { side: 1, r: 0.16, cloth: '#f0a59a' }); pane(c, X, -1.55, -0.85, 1.32, 1.84, { side: 0, r: 0.16, cloth: '#f0a59a' }); homeDoor(c, X, 0.36, 0.92, 0.5, 2.0, -1, cream); if (hi) { pane(c, X, -0.5, 0.05, 1.42, 1.78, { side: 0, r: 0.12, cloth: '#f0a59a' }); hatch(c, X, -1.45, -1.0, 0.62, 0.9, 1, 'vent'); hatch(c, X, 0.55, 1.05, 0.6, 0.92, 1); }
  crossWin(c, prof(1), 0.56); crossWin(c, prof(-1), 0.56); roofHatch(c, 0, 2.31, -0.2, 0.5, 0.5);
  // chassis: drawbar, coupling, gas box, jockey wheel, legs
  for (const s of [1, -1]) sBeam(T, s * 0.62, 0.42, 1.2, s * 0.03, 0.42, 2.3, 0.05, 0.09, '#3a3d40'); sBox(T, 0, 0.44, 2.34, 0.09, 0.09, 0.26, '#b9bec3');
  if (hi) {
    sDisc(T, [0, 0.42, 2.46], [0, -1, 0], 0.045, 0.045, 0.09, 12, '#8d9297'); sTube(T, [[0, 0.5, 2.26], [0, 0.6, 2.2], [0, 0.62, 2.08]], 0.014, 6, '#17181a'); sBox(T, 0, 0.44, 1.75, 0.5, 0.03, 0.62, '#26282b');
    sPill(P.bodyF, 0, 0.64, 1.75, 0.62, 0.36, 0.4, 0.07, cream); sBox(T, 0, 0.72, 1.75, 0.63, 0.012, 0.41, '#8f979d'); sBox(T, 0, 0.66, 1.936, 0.08, 0.03, 0.012, '#8d9297'); sCyl(T, 0.17, 0.5, 2.06, 0.022, 0.022, 0.6, 8, '#b9bec3'); sDisc(T, [0.17, 0.12, 2.06], [1, 0, 0], 0.09, 0.09, 0.05, 14, '#17181a'); sBox(T, 0.17, 0.22, 2.06, 0.07, 0.12, 0.05, '#8d9297'); sBeam(T, 0.17, 0.82, 2.06, 0.17, 0.82, 2.16, 0.015, 0.015, '#17181a');
    for (const [x, z] of [[0.78, 1.25], [0.78, -1.7]]) sBox2(T, x, 0.33, z, 0.05, 0.05, 0.36, '#8d9297');
    for (const [x, y] of [[0.24, 2.34], [-0.24, 2.34]]) sTube(T, [[x, y - 0.06, 0.6], [x * 1.15, y + 0.12, 0.72], [x * 1.7, y + 0.17, 0.95]], 0.007, 5, '#2b2d30'); for (const s of [1, -1]) sBall(T, s * 0.408, 2.51, 0.95, 0.022, '#e4574a'); // the antennae that give it its name
    { const g = []; for (let i = 0; i <= 12; i++) { const t = Math.PI * i / 12; g.push([0.36, 0.41].map((r, j) => [X + (j ? 0.006 : 0.022), 0.325 + Math.sin(t) * r, zA + Math.cos(t) * r])); } const m = T.mark; T.grid(g, { hex: '#d5dade' }); T.mirror(m); }
  } else { sBox(T, 0, 0.62, 1.72, 0.56, 0.36, 0.42, cream); }
  cassette(P, aw, hi); sPill(T, 0, 0.5, -1.9, 1.6, 0.12, 0.09, 0.04, '#d5dade');
  for (const [k, x, r, hex] of [['tail', 0.72, 0.062, RED], ['ind', 0.56, 0.045, AMBER], ['rev', 0.43, 0.036, '#ffffff']]) { if (hi) both(P, 'trim', (S) => sRing(S, [x, 0.82, -1.978], [0, 0, -1], r * 1.08, 0.009, 18, CHROME)); both(P, k, (S) => (hi ? sDome(S, [x, 0.82, -1.972], [0, 0, -1], r, 0.022, 14, hex) : sBox(S, x, 0.82, -1.98, r * 1.8, r * 1.8, 0.03, hex))); }
  sBox(P.tail, 0, 2.17, -1.62, 0.3, 0.03, 0.03, RED); addDecal(P.decal, 0, 0.66, -1.968, 0.42, 0.11, 'B', R_PLATE); badge(T, [0, 1.12, 1.6], [0, 0, 1], 0.05);
  return { P, meta: { L: 3.9, W: 1.98, H: 2.4, wheels: [1, -1].map((s) => ({ x: s * 0.83, z: zA, r: wr, w: 0.19, rear: true })), seat: { x: 0, y: 0.9, z: -0.2 }, pass: null, rearPass: null, headPos: { x: 0.6, y: 0.7, z: 1.5 }, tailPos: { x: 0.72, y: 0.82, z: -1.94 }, engine: { z: 1.6, y: 0.8 }, indF: { x: 0.8, y: 0.8, z: 1.4 }, indR: { x: 0.56, y: 0.82, z: -1.94 },
    wb: 1, rimColor: '#f4ecd8', occScale: 1, open: false, wheelStyle: 'steel', towbar: null, hitch: [0, 0.44, 2.46], awning: aw } };
}

// bakes an engine of engines.js into a soup: the parts that turn stay still
function addEngine(S, id, at, rotY, k) {
  const R = engineGeometry(id, { bare: true, detail: 'bajo' }), M = new THREE.Matrix4().makeRotationY(rotY).scale(_v.set(k, k, k)).setPosition(...at);
  for (const [l, moved] of [[R.moving, 0], [R.spin, 1]]) for (const m of l) { const g = m.geo.clone(); if (moved) g.translate(...m.at); g.applyMatrix4(M); S.add(g); g.dispose(); }
}
// Colibri: naked roadster. Loft helper: stations along z with (half width, y centre, half height, exponent)
function loft(S, st, seg, hex, o = {}) {
  const pts = st.map(([z, w, y, h, n = 2, x = 0]) => { const r = []; for (let i = 0; i <= seg; i++) { const a = -Math.PI / 2 + i / seg * TAU, c = Math.cos(a), s = Math.sin(a), k = Math.pow(Math.pow(Math.abs(c), n) + Math.pow(Math.abs(s), n), -1 / n); r.push([x + c * k * w, y + s * k * h, z]); } return r; });
  S.grid(pts, Object.assign({ hex }, o));
}
function buildBike(hi) {
  const P = newSoups(), T = P.trim, B = P.body, wr = 0.31, ww = 0.15, zF = 0.72, zR = -0.7, sg = hi ? 16 : 6, dk = '#141518', al = '#8d9297';
  // stations go from the rear to the front (z ascending) so the loft faces outwards
  const L = (S, st, hex, seg = sg) => loft(S, st, seg, hex);
  // tank with knee recesses, tail unit, belly pan
  L(B, [[-0.165, 0.002, 0.86, 0.002], [-0.13, 0.085, 0.86, 0.055, 2.4], [0.0, 0.125, 0.88, 0.09, 2.6], [0.12, 0.175, 0.89, 0.115, 2.6], [0.27, 0.185, 0.89, 0.12, 2.5], [0.38, 0.14, 0.875, 0.1, 2.2], [0.44, 0.03, 0.86, 0.04]], '#ffffff');
  L(B, [[-0.98, 0.012, 0.955, 0.012], [-0.93, 0.05, 0.935, 0.03, 2.4], [-0.75, 0.095, 0.885, 0.055, 2.6], [-0.55, 0.12, 0.835, 0.05, 2.6], [-0.42, 0.09, 0.8, 0.03]], '#ffffff');
  for (const s of [1, -1]) { // radiator shrouds
    const m = [], xs = s; for (const [y, z0, z1, x] of [[0.86, 0.22, 0.46, 0.17], [0.77, 0.25, 0.5, 0.195], [0.665, 0.34, 0.46, 0.17]]) m.push([[xs * x, y, z1], [xs * (x + 0.02), y, (z0 + z1) / 2], [xs * (x - 0.02), y, z0]]); B.grid(m, { flip: s < 0 }); B.grid(m, { flip: s > 0, hex: '#555555' });
  }
  L(B, [[-0.1, 0.05, 0.3, 0.03], [0.05, 0.13, 0.3, 0.06, 3], [0.3, 0.12, 0.33, 0.08, 3], [0.42, 0.03, 0.38, 0.05]], '#ffffff', hi ? 12 : 6);
  // seat
  L(T, [[-0.72, 0.07, 0.9, 0.03, 3], [-0.6, 0.12, 0.885, 0.05, 3], [-0.46, 0.13, 0.85, 0.045, 3], [-0.3, 0.14, 0.815, 0.04, 3], [-0.15, 0.1, 0.815, 0.05, 3], [-0.06, 0.05, 0.835, 0.04]], '#1b1715', hi ? 12 : 6);
  // engine: crankcase, two finned cylinders, covers
  if (hi) {
    addEngine(T, 'v2', [0.015, 0.45, 0.0], -Math.PI / 2, 0.98); // the real one, crank across the frame: on a motorbike it is always in sight
    sPill(T, 0.03, 0.44, -0.26, 0.17, 0.2, 0.2, 0.05, '#55595d'); sDisc(T, [0.125, 0.43, -0.27], [1, 0, 0], 0.055, 0.045, 0.02, 14, '#8d9297'); // gearbox
    sBox(T, 0, 0.67, 0.36, 0.26, 0.24, 0.035, '#0e0f10', -0.12); for (let i = 0; i < 6; i++) sBox(T, 0, 0.58 + i * 0.036, 0.381 - i * 0.0043, 0.25, 0.006, 0.006, '#4a4e52', -0.12);
    // trellis frame
    for (const s of [1, -1]) { const x = s * 0.13; sTube(T, [[s * 0.045, 0.94, 0.47], [x, 0.76, 0.2], [x, 0.66, -0.2], [s * 0.1, 0.5, -0.3]], 0.016, 6, '#b3261e'); sTube(T, [[s * 0.045, 0.82, 0.5], [x, 0.62, 0.24], [x, 0.76, 0.02], [x, 0.58, -0.12], [x * 0.9, 0.7, -0.3]], 0.012, 5, '#b3261e'); sTube(T, [[x, 0.7, -0.18], [s * 0.09, 0.82, -0.5], [s * 0.05, 0.9, -0.82]], 0.012, 5, dk); sBeam(T, s * 0.13, 0.3, -0.22, s * 0.24, 0.3, -0.22, 0.03, 0.03, al); sBeam(T, s * 0.24, 0.29, -0.26, s * 0.24, 0.29, -0.16, 0.05, 0.02, dk); }
    // headers and silencer
    sTube(T, [[-0.05, 0.6, 0.27], [-0.08, 0.5, 0.36], [-0.1, 0.32, 0.26], [-0.13, 0.27, 0.0], [-0.16, 0.3, -0.25], [-0.19, 0.42, -0.42]], 0.021, 8, '#a08a6a'); sTube(T, [[0.05, 0.6, 0.27], [0.04, 0.48, 0.37], [-0.02, 0.3, 0.26], [-0.12, 0.27, 0.02]], 0.021, 8, '#a08a6a');
    sTube(T, [[-0.19, 0.4, -0.38], [-0.2, 0.47, -0.55], [-0.21, 0.6, -0.86]], (t) => 0.03 + 0.028 * Math.min(1, t * 2.4), 10, '#aab0b5'); sDisc(T, [-0.21, 0.605, -0.872], [0, 0.35, -0.94], 0.045, 0.045, 0.02, 12, '#050505');
    // swing arm, shock, chain
    for (const s of [1, -1]) sTube(T, [[s * 0.08, 0.44, -0.2], [s * 0.115, 0.4, -0.42], [s * 0.115, wr, zR]], 0.026, 6, al); sTube(T, [[0.03, 0.72, -0.24], [0.03, 0.45, -0.34]], 0.032, 8, '#d9a62b');
    sBox(T, 0.1, 0.44, -0.45, 0.012, 0.03, 0.5, '#33363a', -0.05); sBox(T, 0.1, 0.33, -0.45, 0.012, 0.02, 0.5, '#33363a', -0.12); sDisc(T, [0.095, wr, zR], [1, 0, 0], 0.1, 0.1, 0.012, 18, '#8d9297'); sDisc(T, [0, wr, zR], [1, 0, 0], 0.022, 0.022, 0.28, 8, '#c9ced3');
    // fork, clamps, calipers
    for (const s of [1, -1]) { sTube(T, [[s * 0.1, wr, zF], [s * 0.1, 0.62, 0.61]], 0.027, 8, '#2b2d30'); sTube(T, [[s * 0.1, 0.6, 0.617], [s * 0.1, 1.02, 0.465]], 0.021, 8, '#d3a23c'); sBox(T, s * 0.085, 0.42, 0.6, 0.03, 0.1, 0.06, '#c0202c', 0.35); }
    for (const [y, z] of [[1.0, 0.472], [0.82, 0.537]]) sPill(T, 0, y, z, 0.27, 0.03, 0.08, 0.01, dk, 0.35);
    sDisc(T, [0, wr, zF], [1, 0, 0], 0.02, 0.02, 0.25, 8, '#c9ced3');
    { const g = []; for (let i = 0; i <= 8; i++) { const a = 0.35 + 1.9 * i / 8, r = 0.345, z = zF + Math.cos(a) * r, y = wr + Math.sin(a) * r; g.push([[0.078, y - 0.04, z], [0.06, y + 0.005, z], [0, y + 0.014, z], [-0.06, y + 0.005, z], [-0.078, y - 0.04, z]]); } B.grid(g, {}); B.grid(g, { flip: true, hex: '#333333' }); }
    { const g = []; for (let i = 0; i <= 6; i++) { const a = 1.5 + 1.3 * i / 6, r = 0.35, z = zR + Math.cos(a) * r, y = wr + Math.sin(a) * r; g.push([[0.09, y - 0.03, z], [0, y + 0.012, z], [-0.09, y - 0.03, z]]); } T.grid(g, { hex: dk }); T.grid(g, { hex: dk, flip: true }); }
    // round headlamp nacelle, small screen, clocks
    sDisc(T, [0, 0.92, 0.62], [0, 0.05, 1], 0.06, 0.1, 0.1, 18, dk); sRing(T, [0, 0.925, 0.672], [0, 0.05, 1], 0.095, 0.01, 22, CHROME); sDisc(T, [0, 0.925, 0.665], [0, 0.05, 1], 0.092, 0.092, 0.012, 18, '#c4cad0'); sDome(P.head, [0, 0.925, 0.672], [0, 0.05, 1], 0.07, 0.022, 16, LENS); sRing(P.head, [0, 0.925, 0.678], [0, 0.05, 1], 0.083, 0.006, 22, '#ffffff', 4);
    { const g = []; for (let i = 0; i <= 6; i++) { const q = 1 - i / 3, x = q * 0.13; g.push([[x, 1.0, 0.63 - q * q * 0.06], [x * 0.9, 1.1, 0.575 - q * q * 0.05], [x * 0.7, 1.16, 0.52 - q * q * 0.04]]); } P.glass.grid(g, {}); P.glass.grid(g, { flip: true }); }
    // tail
    sPill(P.tail, 0, 0.905, -0.95, 0.12, 0.028, 0.03, 0.01, RED); sTube(T, [[0, 0.86, -0.8], [0, 0.72, -0.98]], 0.014, 5, dk); sBox(P.rev, 0, 0.685, -1.0, 0.05, 0.012, 0.012, '#ffffff'); sPill(T, 0, 0.68, -0.985, 0.2, 0.1, 0.012, 0.01, dk, 0.2);
    for (const [y, z, x] of [[0.9, 0.56, 0.2], [0.8, -0.88, 0.14]]) both(P, 'ind', (S) => sPill(S, x, y, z, 0.06, 0.025, 0.035, 0.01, AMBER)); sBeam(T, -0.2, 0.9, 0.55, 0.2, 0.9, 0.55, 0.012, 0.012, dk); sBeam(T, -0.12, 0.8, -0.87, 0.12, 0.8, -0.87, 0.012, 0.012, dk);
  } else {
    sBox(T, 0, 0.5, 0.0, 0.28, 0.34, 0.46, '#33363a'); sBox(T, 0, 0.67, 0.36, 0.24, 0.22, 0.04, dk); sBeam(T, -0.16, 0.32, 0.2, -0.2, 0.58, -0.82, 0.08, 0.08, '#aab0b5'); sBeam(T, 0, 0.42, -0.2, 0, wr, zR, 0.22, 0.05, al);
    for (const s of [1, -1]) sBeam(T, s * 0.1, wr, zF, s * 0.1, 1.0, 0.47, 0.045, 0.045, '#d3a23c'); sBox(B, 0, 0.665, 0.7, 0.13, 0.03, 0.4, '#ffffff'); sDisc(T, [0, 0.92, 0.62], [0, 0.05, 1], 0.06, 0.1, 0.1, 8, dk); sDisc(P.head, [0, 0.925, 0.675], [0, 0.05, 1], 0.085, 0.085, 0.02, 10, LENS);
    sBox(P.tail, 0, 0.905, -0.95, 0.12, 0.035, 0.04, RED); sBox(P.rev, 0, 0.685, -1.0, 0.05, 0.02, 0.02, '#ffffff'); for (const [y, z, x] of [[0.9, 0.56, 0.2], [0.8, -0.88, 0.14]]) both(P, 'ind', (S) => sBox(S, x, y, z, 0.06, 0.03, 0.04, AMBER));
  }
  // bars, grips, mirrors: in `inner`, because the cockpit view draws its own that turn with the fork
  const I = hi ? P.inner : T; bikeBars(I, hi);
  addDecal(P.decal, 0, 0.68, -1.003, 0.18, 0.075, 'B', R_PLATE);
  return { P, meta: {
    L: 2.1, W: 0.8, H: 1.2, wheels: [{ x: 0, z: zF, r: wr, w: ww, steer: true }, { x: 0, z: zR, r: wr, w: ww * 1.2, rear: true }],
    seat: { x: 0, y: 0.84, z: -0.25 }, pass: null, rearPass: null, headPos: { y: 0.925, z: 0.69, x: 0 }, tailPos: { y: 0.905, z: -0.96, x: 0 },
    engine: { z: 0, y: 0.6 }, bay: { pos: [0.015, 0.45, 0], ex: 0, scale: 0.98, engine: 'v2', rear: false, kind: 'bike', always: true, rotY: -Math.PI / 2, fits: ['v2'] }, wb: zF - zR, rimColor: '#c9a24a', occScale: 1, bike: true, wheelStyle: 'moto', indF: { x: 0.2, y: 0.9, z: 0.56 }, indR: { x: 0.14, y: 0.8, z: -0.88 },
  } };
}
// bars in vehicle coordinates; ox, oy, oz shift them (the cabin builds them round the steering axis)
function bikeBars(S, hi, ox = 0, oy = 0, oz = 0) {
  const p = (x, y, z) => [x - ox, y - oy, z - oz], dk = '#141518';
  if (!hi) { sBeam(S, ...p(-0.36, 1.04, 0.36), ...p(0.36, 1.04, 0.36), 0.03, 0.03, dk); return; }
  sTube(S, [p(-0.37, 1.045, 0.3), p(-0.2, 1.07, 0.4), p(-0.07, 1.03, 0.46), p(0.07, 1.03, 0.46), p(0.2, 1.07, 0.4), p(0.37, 1.045, 0.3)], 0.013, 8, '#26282b');
  for (const s of [1, -1]) {
    sTube(S, [p(s * 0.25, 1.063, 0.371), p(s * 0.37, 1.045, 0.302)], 0.0185, 8, '#0b0b0c'); sBall(S, ...p(s * 0.378, 1.044, 0.297), 0.02, '#8d9297');
    sTube(S, [p(s * 0.21, 1.075, 0.42), p(s * 0.27, 1.065, 0.425), p(s * 0.37, 1.045, 0.375)], 0.006, 5, '#aab0b5'); // levers
    sPill(S, ...p(s * 0.215, 1.075, 0.395), 0.05, 0.04, 0.045, 0.01, dk);
    sTube(S, [p(s * 0.215, 1.09, 0.4), p(s * 0.25, 1.17, 0.42), p(s * 0.3, 1.21, 0.43)], 0.006, 5, dk); sDisc(S, p(s * 0.33, 1.22, 0.425), [0, 0.05, -1], 0.052, 0.045, 0.02, 14, dk); sDisc(S, p(s * 0.33, 1.2205, 0.4145), [0, 0.05, -1], 0.044, 0.044, 0.003, 14, '#dfe6ec');
  }
  sDisc(S, p(-0.215, 1.11, 0.4), [0, 1, 0], 0.022, 0.022, 0.03, 10, '#33363a');
}
// ----------------------------------------------------------------------------- wheels (unit radius, unit width, outer face = +X)
function revolve(S, prof, seg, hex) { // prof [[r, x, hex?], ...] from the inside face outwards
  const pts = []; for (let i = 0; i <= seg; i++) { const a = i / seg * TAU; pts.push(prof.map(([r, x]) => [x, Math.cos(a) * r, Math.sin(a) * r])); }
  const C = prof.map((p) => rgb(p[2] || hex)); S.grid(pts, { col: (i, j) => (typeof prof[j][3] === 'function' ? rgb(prof[j][3](i)) : C[j]) });
}
function spoke(S, a, r0, r1, w0, w1, x0, x1, depth, hex, skew = 0) { // tapered blade from hub to lip, a = angle
  const c = rgb(hex), d = rgb('#6f7378'), P = (r, w, x) => { const y = r, z = w, b = a + skew * (r - r0); return [x, y * Math.cos(b) - z * Math.sin(b), y * Math.sin(b) + z * Math.cos(b)]; };
  const n = 2; for (let i = 0; i < n; i++) {
    const f = (t) => { const r = lerp(r0, r1, t), w = lerp(w0, w1, t), x = lerp(x0, x1, Math.pow(t, 0.8)); return [P(r, -w, x), P(r, w, x), P(r, -w * 1.15, x - depth), P(r, w * 1.15, x - depth)]; };
    const p = f(i / n), q = f((i + 1) / n);
    S.flat(p[0], q[0], q[1], p[1], c); S.flat(p[2], q[2], q[0], p[0], d); S.flat(p[1], q[1], q[3], p[3], d);
  }
}
function rimBase(S, o = {}) {
  const lip = o.lip || '#ffffff';
  revolve(S, [[0.6, -0.42, '#4a4d50'], [0.57, 0.05, '#5c6063'], [0.59, 0.38, lip], [0.635, 0.47, lip], [0.665, 0.45]], o.seg || 22, '#ffffff');
  if (o.brake !== false) { revolve(S, [[0.47, -0.02, '#8d9296'], [0.24, -0.02, '#46494c'], [0.2, 0.08, '#55585b'], [0.0, 0.08]], 18, '#8d9296'); }
}
const nuts = (S, n, r, x, s = 0.022, hex = '#5f6468') => { for (let i = 0; i < n; i++) { const a = (i + 0.5) / n * TAU; sDisc(S, [x, Math.cos(a) * r, Math.sin(a) * r], [1, 0, 0], s, s, 0.05, 5, hex); } };
const RIMS = {
  multi(S) { rimBase(S); for (let i = 0; i < 5; i++) for (const k of [-0.17, 0.17]) spoke(S, i / 5 * TAU + k, 0.13, 0.6, 0.035, 0.03, 0.36, 0.42, 0.16, '#ffffff', -k * 0.35); sDisc(S, [0.33, 0, 0], [1, 0, 0], 0.17, 0.15, 0.1, 14, '#ffffff'); nuts(S, 5, 0.1, 0.38); sDisc(S, [0.39, 0, 0], [1, 0, 0], 0.055, 0.05, 0.03, 8, '#7d1420'); },
  sport(S) { rimBase(S, { lip: '#ffffff' }); for (let i = 0; i < 7; i++) { const a = i / 7 * TAU; spoke(S, a, 0.12, 0.4, 0.045, 0.03, 0.2, 0.32, 0.12, '#ffffff'); spoke(S, a + 0.02, 0.38, 0.6, 0.026, 0.03, 0.315, 0.43, 0.12, '#ffffff', 0.8); spoke(S, a - 0.02, 0.38, 0.6, 0.026, 0.03, 0.315, 0.43, 0.12, '#ffffff', -0.8); } sDisc(S, [0.2, 0, 0], [1, 0, 0], 0.14, 0.11, 0.12, 6, '#d9a62b'); },
  muscle(S) { rimBase(S, { lip: '#ffffff' }); for (let i = 0; i < 5; i++) spoke(S, i / 5 * TAU, 0.12, 0.58, 0.1, 0.075, 0.3, 0.3, 0.14, '#8d9195'); sDisc(S, [0.28, 0, 0], [1, 0, 0], 0.2, 0.17, 0.14, 14, '#9ea2a6'); nuts(S, 5, 0.13, 0.36, 0.024, '#ffffff'); sDisc(S, [0.38, 0, 0], [1, 0, 0], 0.075, 0.06, 0.08, 10, '#ffffff'); },
  steel(S) { rimBase(S, { brake: false }); revolve(S, [[0.58, 0.3, '#ffffff'], [0.46, 0.36, '#ffffff', (i) => (i % 3 === 1 ? '#17181a' : '#e4e6e8')], [0.36, 0.34, '#ffffff'], [0.2, 0.42, '#ffffff'], [0.0, 0.45]], 24, '#ffffff'); },
  offroad(S) { rimBase(S); for (let i = 0; i < 6; i++) spoke(S, i / 6 * TAU, 0.14, 0.59, 0.075, 0.11, 0.3, 0.38, 0.18, '#ffffff'); revolve(S, [[0.6, 0.4, '#3a3d40'], [0.52, 0.43, '#3a3d40'], [0.5, 0.36]], 22, '#3a3d40'); sDisc(S, [0.3, 0, 0], [1, 0, 0], 0.19, 0.17, 0.12, 12, '#ffffff'); nuts(S, 6, 0.12, 0.37); nuts(S, 12, 0.56, 0.42, 0.012, '#c9cdd1'); },
  truck(S) { rimBase(S, { brake: false }); revolve(S, [[0.58, 0.18, '#ffffff'], [0.47, 0.12, '#ffffff', (i) => (i % 3 === 1 ? '#101113' : '#dfe1e3')], [0.37, 0.12, '#ffffff'], [0.3, 0.2, '#ffffff'], [0.18, 0.22, '#c0c4c8'], [0.15, 0.42, '#c0c4c8'], [0, 0.45]], 24, '#ffffff'); nuts(S, 10, 0.245, 0.24, 0.026, '#a9adb1'); },
  moto(S) { // seen from both sides
    for (const k of [1, -1]) {
      const T = new Soup(); revolve(T, [[0.6, 0.0, '#ffffff'], [0.62, 0.3, '#ffffff'], [0.7, 0.36, '#ffffff'], [0.72, 0.3]], 20, '#ffffff');
      for (let i = 0; i < 6; i++) spoke(T, i / 6 * TAU, 0.1, 0.63, 0.035, 0.022, 0.12, 0.16, 0.12, '#ffffff', 0.5 * k);
      revolve(T, [[0.46, 0.34, '#9fa4a8', (i) => (i % 2 ? '#9fa4a8' : '#6d7276')], [0.33, 0.34, '#3b3e41'], [0.12, 0.3]], 18, '#9fa4a8'); sDisc(T, [0.25, 0, 0], [1, 0, 0], 0.1, 0.09, 0.4, 10, '#8b8f93');
      if (k < 0) { const e = T.p.length; T.mirror(0); for (const q of ['p', 'n', 'c']) T[q] = T[q].slice(e); } push(S, T);
    }
  },
};
// { tyre, rim, tyreLo, rimLo, caliper, styles: { name: geometry } }: `rim` = styles.multi; caliper steers but does not spin
export function buildWheelGeos() {
  const t = new Soup(), n = 28, tread = (a, b) => (i) => (i % 2 ? a : b);
  revolve(t, [[0.63, -0.42, '#b9b9b9'], [0.72, -0.5, '#d8d8d8'], [0.88, -0.52, '#cfcfcf'], [0.965, -0.45, '#a0a0a0', tread('#ffffff', '#4a4a4a')], [1.0, -0.33, '#ffffff'], [1.0, -0.13, '#333333'], [1.0, -0.09, '#ffffff'], [1.0, 0.09, '#333333'], [1.0, 0.13, '#ffffff'], [1.0, 0.33, '#ffffff', tread('#ffffff', '#4a4a4a')], [0.965, 0.45, '#cfcfcf'], [0.88, 0.52, '#ffffff'], [0.85, 0.525, '#cfcfcf'], [0.72, 0.5, '#b0b0b0'], [0.63, 0.42]], n, '#ffffff');
  const styles = {}; for (const k in RIMS) { const S = new Soup(); RIMS[k](S); styles[k] = S.geo(); styles[k].computeBoundingSphere(); }
  const tl = new Soup(); revolve(tl, [[0.6, -0.45], [0.94, -0.5], [1, -0.35], [1, 0.35], [0.94, 0.5], [0.62, 0.45]], 14, '#ffffff');
  const rl = new Soup(); revolve(rl, [[0.64, 0.46, '#ffffff'], [0.54, 0.34, '#ffffff', (i) => (i % 2 ? '#2a2c2e' : '#e8eaec')], [0.2, 0.36, '#ffffff'], [0, 0.4]], 14, '#ffffff');
  const cal = new Soup(); { const m = []; for (let i = 0; i <= 4; i++) { const a = -Math.PI / 2 + (i / 4 - 0.5) * 0.95, r = []; for (const [k, x] of [[0.3, 0.1], [0.5, 0.1], [0.53, 0.02], [0.53, -0.12]]) r.push([x, Math.sin(a + Math.PI / 2) * k, Math.cos(a + Math.PI / 2) * -k]); m.push(r); } cal.grid(m, { hex: '#c0202c' }); const b = new Soup(); push(b, cal); b.grid(m, { hex: '#c0202c', flip: true }); cal.p = b.p; cal.n = b.n; cal.c = b.c; }
  const g = { tyre: t.geo(), rim: styles.multi, tyreLo: tl.geo(), rimLo: rl.geo(), caliper: cal.geo(), styles };
  for (const k of ['tyre', 'tyreLo', 'rimLo', 'caliper']) g[k].computeBoundingSphere();
  return g;
}
// ----------------------------------------------------------------------------- cabin furniture
function rotSoup(S, from, piv, rx) { // turn what was added since `from` about the x axis through piv
  const c = Math.cos(rx), s = Math.sin(rx);
  for (let i = from; i < S.p.length; i += 3) { const y = S.p[i + 1] - piv[1], z = S.p[i + 2] - piv[2]; S.p[i + 1] = piv[1] + y * c - z * s; S.p[i + 2] = piv[2] + y * s + z * c; const ny = S.n[i + 1], nz = S.n[i + 2]; S.n[i + 1] = ny * c - nz * s; S.n[i + 2] = ny * s + nz * c; }
}
function steeringWheel(S, C) {
  const r = C.wheel[3], n = 26, pts = [], rimHex = C.wood ? '#7a4320' : '#121214', t = C.style === 'pod' ? 0.0165 : r > 0.22 ? 0.014 : 0.0155;
  for (let i = 0; i < n; i++) { const a = i / n * TAU + Math.PI / 2; let y = Math.sin(a) * r; const x = Math.cos(a) * r; if (C.flat) y = Math.max(y, -r * 0.8); pts.push([x, y, 0]); }
  sTube(S, pts, t, 7, rimHex, true);
  if (C.wood) for (let i = 0; i < 16; i++) { const a = i / 16 * TAU; sBox(S, Math.cos(a) * r, Math.sin(a) * r, -t, 0.006, 0.006, 0.005, '#c9ced3'); }
  if (C.style === 'pod') sBox(S, 0, r, -t * 0.7, 0.022, t * 2.05, 0.02, '#e01e37');
  // spokes: angles by count, dished towards the column
  const A = { 2: [Math.PI, 0], 3: [Math.PI, 0, -Math.PI / 2], 4: [Math.PI - 0.12, 0.12, -Math.PI / 2 - 0.62, -Math.PI / 2 + 0.62] }[C.spokes], sp = C.wood ? '#c9ced3' : C.style === 'pod' ? '#2b2d31' : '#1a1b1e';
  for (const a of A) {
    const c = Math.cos(a), s = Math.sin(a), R = C.flat && s < -0.9 ? r * 0.8 : r, w0 = r * (C.spokes === 2 ? 0.3 : 0.17), w1 = r * 0.1, L = (d, w, z) => [c * d - s * w, s * d + c * w, z], col = rgb(sp), g = [];
    for (const [d, w, z] of [[r * 0.2, w0, 0.03], [r * 0.6, lerp(w0, w1, 0.7), 0.016], [R - 0.004, w1, 0.003]]) g.push([L(d, w, z), L(d, w * 0.6, z - 0.012), L(d, -w * 0.6, z - 0.012), L(d, -w, z)]);
    S.grid(g, { hex: sp, flip: true }); S.grid(g, { hex: '#0c0c0d' });
    if (C.holes) for (const k of [0.38, 0.55, 0.72]) sDisc(S, L(r * k, 0, 0.018 - k * 0.016 - 0.008), [0, 0, -1], 0.009, 0.009, 0.004, 6, '#0a0a0b');
    else if (Math.abs(s) < 0.3 && C.spokes > 2) { sPill(S, ...L(r * 0.62, 0, 0.002), 0.036, 0.022, 0.008, 0.004, '#3a3e43'); sPill(S, ...L(r * 0.62, 0, -0.0035), 0.012, 0.012, 0.004, 0.003, '#cfd4d8'); }
  }
  // hub
  const hr = r * (C.wood ? 0.2 : 0.32);
  if (C.wood || C.style === 'pod') { sDisc(S, [0, 0, 0.016], [0, 0, -1], hr * 1.05, hr, 0.035, 20, sp); sDisc(S, [0, 0, -0.004], [0, 0, -1], hr * 0.8, hr * 0.7, 0.012, 18, '#111113'); }
  else { sPill(S, 0, -0.004, 0.018, hr * 2.1, hr * 1.75, 0.042, hr * 0.5, C.cream ? '#d9cdb6' : '#202226'); }
  badge(S, [0, 0, C.wood || C.style === 'pod' ? -0.012 : -0.005], [0, 0, -1], r * 0.12);
  sCyl(S, 0, 0, 0.1, 0.026, 0.034, 0.16, 12, '#141517', Math.PI / 2);
}
// seat: cushion and back as lofts with bolsters and piping. (x, y) = seat reference point, facing +z
const PAD = [1, 0.96, 0.8, 0.5, 0.18, -0.18, -0.5, -0.8, -0.96, -1];
function cushion(S, [x, y, z], [w, h, d], hex, rx = 0, col) { // stuffed pad: a rounded box with smooth normals, tilted by rx
  const m = S.mark, g = []; for (const v of PAD) { const k = Math.pow(1 - Math.pow(Math.abs(v), 5), 0.34), r = []; for (let i = 0; i <= 16; i++) { const a = i / 16 * TAU, c = Math.cos(a), q = Math.sin(a), f = Math.pow(Math.pow(Math.abs(c), 4) + Math.pow(Math.abs(q), 4), -0.25); r.push([x + v * w / 2, y + q * f * k * h / 2, z + c * f * k * d / 2]); } g.push(r); }
  S.grid(g, { flip: true, hex, col }); rotSoup(S, m, [x, y, z], rx);
}
// seat: side bolsters, pleated middle panel, twin seams, shell, runners, headrest on two rods, buckle and strap
function cabinSeat(S, x, y, z, w, C, o = {}) {
  const hex = C.seat, dk = '#' + new THREE.Color(hex).multiplyScalar(0.72).getHexString(), pl = '#' + new THREE.Color(hex).multiplyScalar(0.88).getHexString(), b = C.bucket ? 0.085 : 0.045, H = o.h ?? 0.6, rk = -0.24;
  const q = o.simple ? [1, 0.93, 0.76, 0.6, 0, -0.6, -0.76, -0.93, -1] : [1, 0.95, 0.84, 0.72, 0.6, 0.3, 0, -0.3, -0.6, -0.72, -0.84, -0.95, -1], seg = q.length - 1, sec = (k) => { const a = Math.abs(k); return a > 0.98 ? -0.03 : a > 0.9 ? 0.55 : a > 0.8 ? 1 : a > 0.65 ? 0.62 : 0; }, col = (i, j) => { const a = Math.abs((q[j] + q[j + 1]) / 2); return rgb(a > 0.6 ? (C.bucket || a > 0.9 ? dk : hex) : i % 2 && !o.simple ? pl : hex); };
  // cushion, from its back edge to the roll under the knees; then the backrest, from the hips to the shoulders
  const cu = [], nC = o.simple ? 3 : 9; for (let i = 0; i <= nC; i++) { const t = i / nC, dip = (i % 2 && !o.simple ? 0.006 : 0); cu.push(q.map((k) => [x + k * w / 2, y - 0.018 + 0.022 * t * t + (Math.abs(k) < 0.65 ? -dip : 0) + sec(k) * b * 0.72 * smoothstep(1.05, 0.75, t), z - 0.24 + t * 0.44])); }
  for (const [dz, dy] of [[0.485, -0.012], [0.5, -0.06], [0.485, -0.15]]) cu.push(q.map((k) => [x + k * w / 2 * 0.985, y + dy, z - 0.24 + dz])); S.grid(cu, { flip: true, col: (i, j) => (i >= nC ? rgb(dk) : col(i, j)) });
  for (const k of [1, -1]) S.grid(cu.map((r) => { const e = r[k > 0 ? 0 : seg]; return [e, [e[0], y - 0.15, e[2]]]; }), { hex: dk, flip: k < 0 });
  const bk = [], nB = o.simple ? 4 : 11, width = (t) => lerp(1.0, 0.84, smoothstep(0.45, 1, t)) + 0.03 * Math.sin(t * Math.PI), at = (k, t, e = 0) => [x + k * w / 2 * width(t), y + 0.02 + t * H, z - 0.24 + 0.035 * Math.sin(Math.min(1, t * 1.25) * Math.PI) + sec(k) * b * (1 - 0.45 * t) + rk * t * H + e];
  for (let i = 0; i <= nB; i++) { const t = i / nB * 0.95; bk.push(q.map((k) => at(k, t, Math.abs(k) < 0.65 && i % 2 && !o.simple ? -0.007 : 0))); } for (const [t, e] of [[0.99, -0.03], [1, -0.075]]) bk.push(q.map((k) => { const p = at(k * 0.97, t, e); return p; }));
  S.grid(bk, { flip: false, col: (i, j) => (i >= nB ? rgb(dk) : col(i, j)) });
  const nR = bk.length - 1; S.grid(bk.map((r, i) => [r[0], [r[0][0] - 0.012, r[0][1], r[0][2] - 0.07 * (i === nR ? 0.2 : 1)], [r[seg][0] + 0.012, r[seg][1], r[seg][2] - 0.07 * (i === nR ? 0.2 : 1)], r[seg]]), { col: (i, j) => rgb(j === 1 ? '#17181a' : dk), flip: true }); // shell behind
  sBox(S, x, y - 0.15, z, w * 0.8, 0.09, 0.42, '#17181a'); const hz = z - 0.24 + rk * (H + 0.1);
  if (!o.simple) {
    for (const k of [0.62, -0.62]) { const l = []; for (let i = 0; i <= 8; i++) { const p = at(k, 0.03 + i / 8 * 0.9, 0.011); l.push(p); } sTube(S, l, 0.0032, 4, C.seam || '#8a8a8a'); const c = []; for (let i = 0; i <= 5; i++) { const t = 0.12 + i / 5 * 0.86; c.push([x + k * w / 2, y - 0.018 + 0.022 * t * t + 0.011, z - 0.24 + t * 0.44]); } sTube(S, c, 0.0032, 4, C.seam || '#8a8a8a'); }
    for (const k of [1, -1]) sBeam(S, x + k * w * 0.3, y - 0.225, z - 0.22, x + k * w * 0.3, y - 0.225, z + 0.27, 0.03, 0.03, '#4a4f55');
  }
  if (C.beads && o.driver) for (let i = 0; i < 5; i++) for (let j = 0; j < 7; j++) { const p = at((i - 2) * 0.24, 0.16 + j * 0.1, 0.012); sBall(S, p[0], p[1], p[2], 0.019, (i + j) % 2 ? '#a8763e' : '#8a5a2b', 1, 0.8, 0.6, 1); }
  if (o.head !== false) { if (C.bucket) cushion(S, [x, y + H + 0.075, hz - 0.01], [w * 0.56, 0.2, 0.09], hex, rk); else { cushion(S, [x, y + H + 0.13, hz - 0.012], [w * 0.56, 0.17, 0.1], hex, rk); for (const k of [0.06, -0.06]) sBeam(S, x + k, y + H - 0.03, hz + 0.03, x + k, y + H + 0.08, hz + 0.005, 0.01, 0.01, '#c9ced3'); } }
}
function vent(K, p, w, h, kind, tilt = 0) {
  const { soft: S, hard: Hd } = K, m = S.mark, m2 = Hd.mark;
  if (kind === 'round') { const r = h / 2; sDisc(S, p, [0, 0, -1], r, r, 0.012, 16, '#0a0a0b'); sRing(Hd, [p[0], p[1], p[2] - 0.007], [0, 0, 1], r, 0.0045, 12, '#c9ced3', 3); for (const k of [-0.45, 0, 0.45]) sBox(S, p[0], p[1] + k * r, p[2] - 0.009, r * 1.7 * Math.sqrt(1 - k * k), 0.004, 0.012, '#26282b', 0.5); }
  else { sPill(S, ...p, w, h, 0.014, 0.012, '#0a0a0b'); const n = 4; for (let i = 0; i < n; i++) sBox(S, p[0], p[1] + ((i + 0.5) / n - 0.5) * h * 0.86, p[2] - 0.009, w * 0.9, 0.004, 0.014, '#2b2d31', 0.5); sPill(S, p[0], p[1], p[2] - 0.016, 0.014, h * 0.3, 0.01, 0.004, '#8d9297'); }
  if (tilt) { rotSoup(S, m, p, tilt); rotSoup(Hd, m2, p, tilt); }
}
const knob = (S, p, r, hex = '#1a1b1e', cap = '#c9ced3') => { sDisc(S, p, [0, 0, -1], r, r * 0.88, 0.02, 9, hex); sDisc(S, [p[0], p[1], p[2] - 0.0105], [0, 0, -1], r * 0.8, r * 0.75, 0.002, 7, cap); sBox(S, p[0], p[1] + r * 0.45, p[2] - 0.0125, 0.0025, r * 0.6, 0.002, '#b3261e'); };

const TOYS = {
  gato({ hard: S }, x, y, z) { const h = '#1a1a1c'; sBall(S, x, y + 0.02, z, 0.02, h, 1, 1.05, 1, 1); sBall(S, x, y + 0.052, z - 0.002, 0.016, h, 1.05, 1, 1, 1); for (const s of [1, -1]) { sCyl(S, x + s * 0.009, y + 0.069, z, 0, 0.006, 0.013, 4, h); sBall(S, x + s * 0.006, y + 0.054, z - 0.016, 0.0032, '#f3c14b', 1, 1, 0.6, 1); } sTube(S, [[x + 0.012, y + 0.008, z + 0.012], [x + 0.034, y + 0.016, z + 0.012], [x + 0.034, y + 0.042, z + 0.012]], 0.0035, 5, h); },
  palmera({ soft: S }, x, y, z) { sBeam(S, x, y, z, x, y - 0.1, z, 0.002, 0.002, '#dddddd'); sBox(S, x, y - 0.17, z, 0.012, 0.07, 0.003, '#8a5a2b'); for (let i = 0; i < 6; i++) { const a = -0.5 + i * 0.83; sBox(S, x + Math.cos(a) * 0.022, y - 0.128 + Math.sin(a) * 0.018, z, 0.046, 0.013, 0.003, i % 2 ? '#2f9e57' : '#37b868', 0, 0, a); } },
  dados({ soft: S }, x, y, z) { for (const [k, d, a] of [[-0.018, 0.12, 0.3], [0.022, 0.155, -0.4]]) { sBeam(S, x, y, z, x + k, y - d + 0.02, z, 0.002, 0.002, '#e8e8e8'); sPill(S, x + k, y - d, z, 0.042, 0.042, 0.042, 0.007, '#e01e37', 0.2, a, 0.1); for (const [p, q] of [[-0.01, -0.01], [0.01, 0.01], [0, 0], [-0.01, 0.01], [0.01, -0.01]]) sBox(S, x + k + p * Math.cos(a), y - d + q, z - 0.0225, 0.006, 0.006, 0.004, '#ffffff', 0.2, a, 0.1); } },
  brujula({ hard: S }, x, y, z) { sDisc(S, [x, y + 0.012, z], [0, 1, 0], 0.03, 0.026, 0.024, 16, '#17181a'); sBall(S, x, y + 0.03, z, 0.022, '#e8dcc0', 1, 0.8, 1, 1); sBox(S, x, y + 0.03, z - 0.021, 0.004, 0.02, 0.003, '#b3261e'); },
};

function carCabin(K) {
  const { C, key, soft: S, hard: H, quad, X } = K, s = CAR_SPECS[key], sh = new Shell(s), cab = new Cabin(sh, s.cab), con = cab.contour(true), con2 = con.filter((k, i) => i === 0 || i === con.length - 1 || k.s !== 1 || i % 2 === 0 || con[i - 1].s !== 1 || con[i + 1].s !== 1), [wx, wy, wz, wr, wt] = C.wheel, E = C.eye;
  const st = s.seat, zA = cab.A[0], zD = Math.max(cab.D[0] + 0.02, s.zBack ?? -9), fl = C.floor ?? sh.low(0) + 0.075, yB = cab.yb(zA), truck = C.style === 'block';
  steeringWheel(K.wheelS, C);
  // ---- instrument position: on the line of sight through the upper half of the steering wheel
  const zc = wz + (truck ? 0.2 : 0.19), pz = wz + 0.5 * wr * Math.sin(wt), py = wy + 0.5 * wr * Math.cos(wt), yc = E[1] + (py - E[1]) * (zc - E[2]) / (pz - E[2]), tilt = Math.atan2(E[1] - yc, zc - E[2]);
  const yT = Math.max(yB + 0.005, yc + 0.02) + (C.style === 'flat' || C.style === 'plank' ? 0.015 : 0), zd = zc - 0.015; // top of the dash, its rear edge
  const wall = (z) => cab.xb(z) - 0.035;
  // ---- dashboard: one section swept across the car
  {
    const xw = wall(Math.min(zd + 0.05, zA)), g = [], bulge = { sweep: 0.05, wrap: -0.07, flat: 0, pod: -0.1, plank: 0.0, block: -0.03 }[C.style];
    // columns across the car; the edge steps back in front of the driver so it never cuts the dials
    const xs = [xw, xw * 0.93, wx + 0.23, wx + 0.18, wx, wx - 0.18, wx - 0.23, 0.1, 0, -0.14, -0.34, -xw * 0.72, -xw * 0.9, -xw].filter((x, i, a) => i === 0 || x < a[i - 1] - 0.012), n = xs.length - 1;
    for (let i = 0; i <= n; i++) {
      const x = xs[i], q = x / xw, near = 1 - smoothstep(0.17, 0.235, Math.abs(x - wx)), z0 = zd + 0.035 * near + bulge * q * q * (1 - near) + (C.style === 'pod' ? 0.05 * (1 - q * q) : 0), a = Math.min(1, Math.abs(q)), zg = Math.max(z0 + 0.14, zA + cab.bowF * (1 - a * a) + 0.02), yg = sh.topY(zA, x) - 0.0;
      const L = C.style === 'pod' ? 0.8 : 1;
      g.push([[x, yg, zg], [x, lerp(yg, yT, 0.6), lerp(zg, z0, 0.35)], [x, yT + 0.004, z0 + 0.07], [x, yT - 0.004, z0 + 0.015], [x, yT - 0.022, z0], [x, yT - 0.075 * L, z0 + 0.012], [x, yT - 0.08 * L, z0 + 0.02], [x, yT - 0.155 * L, z0 + 0.024], [x, yT - 0.165 * L, z0 + 0.008], [x, yT - 0.24 * L, z0 + 0.03], [x, yT - 0.33 * L, z0 + 0.13], [x, yT - 0.35 * L, z0 + 0.3]]);
    }
    const d = rgb(C.dash), lo = rgb(C.lower);
    S.grid(g, { flip: true, col: (i, j) => (j === 6 ? null : j < 6 ? d : lo) });
    // trim band: wood, lacquer or carbon squares
    const band = g.map((r) => [r[6], r[7]]), ac = C.accent === 'paint' ? K.paint : C.accent;
    const FN = C.accent === 'carbon' ? 3 : 1, fine = []; for (let i = 0; i < band.length - 1; i++) for (let k = 0; k < FN; k++) fine.push([0, 1, 2, 3].map((v) => { const t = k / FN, a = band[i], b = band[i + 1], p = [0, 1, 2].map((e) => lerp(a[0][e], b[0][e], t)), q = [0, 1, 2].map((e) => lerp(a[1][e], b[1][e], t)); return p.map((e, m) => lerp(e, q[m], v / 3)); })); fine.push([0, 1, 2, 3].map((v) => band[n][0].map((e, m) => lerp(e, band[n][1][m], v / 3))));
    H.grid(fine, { flip: true, col: (i, j) => { if (C.accent === 'carbon') return rgb((i + j) % 2 ? '#26282c' : '#131416'); const c = new THREE.Color(ac), w = C.accent === '#8a8f94' || C.accent === 'paint' ? 1 : 0.8 + 0.34 * Math.abs(Math.sin(i * 1.7 + j * 2.9 + Math.sin(i * 0.6) * 2)); c.multiplyScalar(w); return [c.r, c.g, c.b]; } });
    // bright strip under the band, glovebox with latch
    for (let i = 0; i < n; i++) { const a = g[i][8], b = g[i + 1][8]; H.flat([a[0], a[1] + 0.003, a[2] - 0.002], [b[0], b[1] + 0.003, b[2] - 0.002], [b[0], b[1] + 0.009, b[2] + 0.001], [a[0], a[1] + 0.009, a[2] + 0.001], rgb('#c9ced3')); }
    const gx = -st[0], gz = zd + bulge * 0.2, gy = yT - (C.style === 'pod' ? 0.17 : 0.205); sPill(S, gx, gy, gz + 0.012, 0.36, C.style === 'pod' ? 0.05 : 0.07, 0.02, 0.012, C.lower, 0.25); sPill(H, gx, gy + 0.012, gz - 0.002, 0.05, 0.012, 0.012, 0.004, '#c9ced3');
    if (C.seam) for (const o of [0, 0.012]) sTube(S, g.map((r) => [r[3][0], lerp(r[2][1], r[3][1], 0.3) + 0.0035, lerp(r[2][2], r[3][2], 0.3) + o]), 0.0016, 3, C.seam); // twin seam along the edge
    // vents at both ends and over the console
    const vy = yT - (truck ? 0.05 : 0.048), vh = 0.052; for (const k of [1, -1]) { const x = k * (xw - 0.1), q = x / xw; vent(K, [x, vy, zd + bulge * q * q - 0.004 + (C.style === 'pod' ? 0.05 * (1 - q * q) : 0)], 0.13, vh, C.vents); }
    if (C.style !== 'pod' && C.radio !== 'screen') for (const k of [1, -1]) vent(K, [k * 0.075, vy, zd - 0.022], 0.125, vh, C.vents);
    if (C.grab) { sTube(H, [[gx + 0.15, yT - 0.05, zd - 0.01], [gx + 0.13, yT - 0.045, zd - 0.06], [gx - 0.13, yT - 0.045, zd - 0.06], [gx - 0.15, yT - 0.05, zd - 0.01]], 0.013, 8, '#1a1b1e'); }
  }
  // ---- binnacle and dials
  {
    const race = C.dial === 'race' || C.dial === 'classic', plank = C.style === 'plank' || C.style === 'flat', rw = plank ? 0.17 : 0.182, hh = plank ? 0.086 : 0.1;
    const m = S.mark, P = [wx, yc, zc];
    const arc = (k, z) => { const r = []; for (let i = 0; i <= 14; i++) { const a = Math.PI * (-0.06 + 1.12 * i / 14), n = plank ? 6 : 2.6, c = Math.cos(a), q = Math.sin(a), f = Math.pow(Math.pow(Math.abs(c), n) + Math.pow(Math.abs(q), n), -1 / n); r.push([wx + c * f * rw * k, yc + (q > 0 ? q : q * 1.4) * f * hh * k - 0.005, z]); } return r; };
    const o = [arc(0.98, zc - 0.075), arc(1.05, zc - 0.07), arc(1.08, zc + 0.02), arc(1.0, zc + 0.12)]; S.grid(o, { hex: C.dash, flip: true }); S.grid([arc(0.98, zc - 0.075), arc(0.96, zc + 0.004)], { hex: '#0b0b0c', flip: false });
    const c = rgb('#0a0a0b'), b = arc(0.98, zc + 0.004); for (let i = 0; i < 14; i++) S.flat([wx, yc, zc + 0.004], b[i], b[i + 1], null, c), S.flat([wx, yc, zc + 0.004], b[i + 1], b[i], null, c);
    S.flat(b[0], b[14], [b[14][0], yc - hh * 1.15, zc + 0.004], [b[0][0], yc - hh * 1.15, zc + 0.004], c); S.flat(b[14], b[0], [b[0][0], yc - hh * 1.15, zc + 0.004], [b[14][0], yc - hh * 1.15, zc + 0.004], c);
    rotSoup(S, m, P, tilt * 0.55);
    const U = [0, Math.cos(tilt), Math.sin(tilt)], at = (dx, dy, dz = 0) => [wx - dx, yc + dy * U[1] - dz* -Math.sin(tilt), zc + dy * U[2] - dz * Math.cos(tilt) - 0.012];
    const big = race && C.style === 'pod' ? { rpm: [0, 0.0, 0.068], speed: [-0.108, -0.012, 0.048] } : { speed: [-0.079, 0, 0.064], rpm: [0.079, 0, 0.064] };
    K.dials = {}; for (const id of ['speed', 'rpm']) { const [dx, dy, r] = big[id]; quad(at(dx, dy), X, U, r * 2, r * 2, SCR[id]); K.dials[id] = { p: at(dx, dy, 0.003), r, tilt }; const nn = [0, Math.sin(tilt), -Math.cos(tilt)]; sRing(H, at(dx, dy, 0.002), nn, r * 0.97, r * 0.045, 20, C.dial === 'race' ? '#3a3d42' : '#c9ced3', 3); }
    if (big.rpm[0] === 0) { quad(at(0.103, 0.022), X, U, 0.048, 0.048, SCR.temp); quad(at(0.103, -0.03), X, U, 0.048, 0.048, SCR.fuel); } else { quad(at(0, 0.034), X, U, 0.042, 0.042, SCR.temp); quad(at(0, -0.012), X, U, 0.042, 0.042, SCR.fuel); }
    quad(at(0, -0.062), X, U, 0.13, 0.0217, SCR.tell);
    // column and stalks
    const cs = S.mark; sPill(S, wx, wy - 0.02, wz + 0.11, 0.085, 0.085, 0.14, 0.03, C.dash); if (C.shift !== 'paddle') for (const k of [1, -1]) { sBeam(S, wx + k * 0.03, wy - 0.03, wz + 0.075, wx + k * 0.15, wy - 0.018, wz + 0.05, 0.011, 0.011, '#141517'); sBox(S, wx + k * 0.165, wy - 0.016, wz + 0.049, 0.045, 0.016, 0.014, '#33363a'); } else for (const k of [1, -1]) sPill(H, wx + k * 0.118, wy + 0.04, wz + 0.045, 0.03, 0.1, 0.006, 0.012, '#8a1420', 0, k * 0.15);
    rotSoup(S, cs, [wx, wy, wz], wt * 0.6);
  }
  // ---- centre stack
  const cy0 = yT - 0.085, sz = zd - (C.style === 'pod' ? 0.0 : 0.02);
  {
    const low = truck ? 0.3 : C.style === 'pod' ? 0.2 : 0.27, w = 0.25; sPill(S, 0, cy0 - low / 2 + 0.05, sz + 0.05, w, low + 0.06, 0.12, 0.02, C.dash);
    let y = cy0 - 0.005; const z = sz - 0.013;
    if (C.radio === 'screen') { // tablet with the map, radio line under it
      const ty = yT + (C.style === 'pod' ? -0.02 : 0.035), tz = sz - 0.035, U = [0, Math.cos(0.12), Math.sin(0.12)]; sPill(H, 0, ty, tz + 0.012, 0.235, 0.15, 0.016, 0.012, '#0b0c0d', 0.12); quad([0, ty + 0.0195, tz + 0.0024], X, U, 0.215, 0.098, SCR.map); quad([0, ty - 0.0515, tz - 0.0062], X, U, 0.12, 0.04, SCR.radio); y -= 0.05;
    } else {
      sPill(H, 0, y - 0.024, z + 0.004, 0.215, 0.062, 0.012, 0.006, C.radio === 'knobs' ? '#b9bec3' : '#17181a'); const kn = C.radio === 'knobs'; quad([0, y - (kn ? 0.024 : 0.02), z - 0.0035], X, [0, 1, 0], kn ? 0.115 : 0.15, kn ? 0.0385 : 0.045, SCR.radio);
      for (const k of [1, -1]) knob(H, [k * (kn ? 0.083 : 0.092), y - 0.024, z - 0.01], kn ? 0.018 : 0.011); y -= 0.085;
    }
    for (const k of [-1, 0, 1]) knob(H, [k * 0.07, y - 0.03, z - 0.008], 0.021, '#17181a'); for (let i = 0; i < 6; i++) sPill(H, (i - 2.5) * 0.034, y - 0.075, z - 0.003, 0.028, 0.014, 0.01, 0.003, i === 2 ? '#8c1d14' : '#2b2e32');
    if (C.style === 'plank') { sBox(H, 0, y - 0.115, z - 0.002, 0.2, 0.05, 0.006, '#b9bec3'); for (let i = 0; i < 4; i++) { sDisc(H, [(i - 1.5) * 0.045, y - 0.115, z - 0.006], [0, 0, -1], 0.009, 0.008, 0.008, 10, '#5a5f64'); sBeam(H, (i - 1.5) * 0.045, y - 0.115, z - 0.01, (i - 1.5) * 0.045, y - 0.098, z - 0.026, 0.006, 0.006, '#e4e7ea'); } }
    if (C.style === 'pod') for (let i = 0; i < 4; i++) { sBox(H, (i - 1.5) * 0.04, y - 0.108, z - 0.004, 0.018, 0.026, 0.01, i === 1 ? '#c0202c' : '#3a3e43', 0.25); }
  }
  // ---- console and gear lever
  {
    const z0 = st[2] - 0.3, z1 = sz + 0.06, y = C.style === 'pod' ? st[1] + 0.16 : truck ? st[1] - 0.12 : st[1] + 0.1, w = C.bench ? 0 : truck ? 0.2 : 0.21;
    if (w) { const g = []; for (const [z, dy] of [[z0, -0.02], [z0 + 0.02, 0.03], [lerp(z0, z1, 0.4), 0.02], [lerp(z0, z1, 0.55), -0.01], [z1 - 0.1, 0.0], [z1, 0.08]]) g.push([[w / 2, fl, z], [w / 2, y + dy - 0.02, z], [w / 2 - 0.02, y + dy, z], [-w / 2 + 0.02, y + dy, z], [-w / 2, y + dy - 0.02, z], [-w / 2, fl, z]]); S.grid(g, { flip: true, col: (i, j) => rgb(j === 2 ? C.dash : C.lower) }); if (!truck) { sPill(S, 0, y + 0.05, z0 + 0.17, w * 0.9, 0.06, 0.28, 0.02, C.seat); for (const k of [0.045, -0.045]) sDisc(S, [k, y + 0.004, lerp(z0, z1, 0.6)], [0, 1, 0], 0.036, 0.036, 0.004, 16, '#050506'); } }
    const gx = 0, gz = truck ? z1 - 0.18 : Math.min(wz - 0.02, z1 - 0.13), gy = y + 0.005;
    const boot = (x, yy, z, r, h) => { for (let i = 0; i < 4; i++) sDisc(S, [x, yy + h * (i + 0.5) / 4, z], [0, 1, 0.1], r * (1 - i * 0.2), r * (0.84 - i * 0.2), h / 4, 12, i % 2 ? '#121213' : '#1b1b1d'); };
    const type = C.shift;
    if (type === 'stick' || type === 'two' || type === 'long') { const h = type === 'long' ? 0.42 : 0.16; boot(gx, gy, gz, 0.05, 0.06); sTube(H, [[gx, gy + 0.03, gz], [gx + (type === 'long' ? 0.05 : 0), gy + h * 0.6, gz - 0.02], [gx + (type === 'long' ? 0.12 : 0.0), gy + h, gz - 0.05]], 0.0075, 8, '#c9ced3'); sBall(H, gx + (type === 'long' ? 0.12 : 0), gy + h + 0.012, gz - 0.052, 0.026, type === 'long' ? '#7a1f16' : '#17181a', 1, 1.1, 1, 1); if (type === 'two') { boot(-0.055, gy, gz + 0.01, 0.03, 0.04); sTube(H, [[-0.055, gy + 0.02, gz + 0.01], [-0.055, gy + 0.11, gz]], 0.006, 6, '#c9ced3'); sBall(H, -0.055, gy + 0.12, gz, 0.018, '#c98a3a', 1, 1, 1, 1); } }
    if (type === 'ball') { boot(gx, gy, gz, 0.055, 0.05); sTube(H, [[gx, gy + 0.03, gz], [gx, gy + 0.12, gz - 0.015], [gx, gy + 0.2, gz - 0.06]], 0.0075, 8, '#e4e7ea'); sBall(H, gx, gy + 0.215, gz - 0.066, 0.028, '#f3efe4', 1, 1, 1, 1); sRing(H, [gx, gy + 0.004, gz], [0, 1, 0], 0.062, 0.006, 16, '#c9ced3', 3); }
    if (type === 'auto') { sPill(H, gx, gy + 0.004, gz + 0.02, 0.1, 0.012, 0.17, 0.005, '#17181a'); sBox(H, gx, gy + 0.03, gz + 0.02, 0.016, 0.06, 0.02, '#c9ced3'); cushion(S, [gx, gy + 0.078, gz + 0.01], [0.046, 0.046, 0.082], C.seat, -0.15); for (let i = 0; i < 4; i++) sBox(H, gx + 0.036, gy + 0.012, gz + 0.075 - i * 0.034, 0.012, 0.003, 0.014, i === 3 ? '#ff7a3c' : '#c9ced3'); }
    if (type === 'column') { sTube(H, [[wx - 0.05, wy - 0.01, wz + 0.09], [wx - 0.2, wy + 0.05, wz + 0.05], [wx - 0.24, wy + 0.08, wz + 0.03]], 0.0075, 8, '#c9ced3'); sBall(H, wx - 0.25, wy + 0.088, wz + 0.026, 0.02, '#17181a', 1, 1, 1, 1); }
    if (type === 'dash') { sPill(S, 0.06, yT - 0.29, sz - 0.03, 0.12, 0.1, 0.12, 0.03, C.dash, 0.4); sTube(H, [[0.06, yT - 0.27, sz - 0.08], [0.07, yT - 0.2, sz - 0.17]], 0.0075, 8, '#c9ced3'); sBall(H, 0.071, yT - 0.19, sz - 0.18, 0.026, '#17181a', 1, 1.1, 1, 1); }
    if (type !== 'column' && !truck && C.style !== 'pod') { sBeam(S, 0.055, y + 0.0, z0 + 0.36, 0.055, y + 0.07, z0 + 0.55, 0.03, 0.028, '#17181a'); }
  }
  // ---- floor, firewall, pedals
  {
    const fa = sh.arches[sh.arches.length - 1], xw = wall(st[2]) + 0.05, z0 = zD, zq = s.power?.at === 'front' ? (s.power.zb ?? zA + 0.01) - 0.012 : 99, pzz = Math.min(zd + 0.18, zA - 0.1, zq - 0.13), z1 = Math.min(zA + 0.05, zq, truck ? 99 : sh.zF - fa.r - 0.012), zf = Math.max(z1, Math.min(zA + 0.05, zq, pzz + 0.15)), xn = Math.min(xw, sh.hw - s.ww - 0.15), f = rgb('#1b1a1d'), yt = yT - 0.1; S.flat([xw, fl, z0], [-xw, fl, z0], [-xw, fl, z1], [xw, fl, z1], f);
    // footwell between the front wheels: floor, sides, bulkhead with the slope for the feet
    if (zf > z1 + 0.01) { const m = S.mark; S.flat([xn, fl, z1], [0, fl, z1], [0, fl, zf], [xn, fl, zf], f); S.flat([xn, fl, zf], [xn, yt, zf], [xn, yt, z1], [xn, fl, z1], f); S.flat([xw, fl, z1], [xn, fl, z1], [xn, yt, z1], [xw, yt, z1], f); S.mirror(m); }
    { const zk = Math.min(zA - 0.02, zd + 0.12) - 0.06; if (zf > zk) { const m = S.mark; S.flat([xw, fl, zf], [xw, yt + 0.08, zf], [xw, yt + 0.08, zk], [xw, fl, zk], f); S.mirror(m); } }
    S.flat([xn, fl, zf - 0.13], [-xn, fl, zf - 0.13], [-xn, fl + 0.12, zf - 0.005], [xn, fl + 0.12, zf - 0.005], rgb('#232226'));
    // wheel housings that reach into the cabin
    for (const a of sh.arches) if (a.y + a.r > fl + 0.03 && a.z - a.r < z1 && a.z + a.r > zD) { const g = [], n = 7, xi = sh.hw - s.ww - 0.145, m = S.mark; for (let i = 0; i <= n; i++) { const t = Math.PI * i / n, y = a.y + (a.r + 0.012) * Math.sin(t), z = a.z + (a.r + 0.012) * Math.cos(t); g.push([[sh.hw, y, z], [xi, y, z]]); S.flat([xi, a.y, a.z], g[i][1], g[Math.max(0, i - 1)][1], null, rgb('#1b1a1d')); S.flat([xi, a.y, a.z], g[Math.max(0, i - 1)][1], g[i][1], null, rgb('#1b1a1d')); } S.grid(g, { hex: '#232226' }); for (const k of [1, -1]) S.flat([xi, fl, a.z + k * a.r], [xi, a.y, a.z + k * a.r], [xi, a.y, a.z - k * a.r], [xi, fl, a.z - k * a.r], rgb('#1b1a1d')); S.mirror(m); } S.flat([-xw, fl, zf], [xw, fl, zf], [xw, yt, zf], [-xw, yt, zf], f); S.flat([xw, fl, zf], [-xw, fl, zf], [-xw, yt, zf], [xw, yt, zf], f);
    const pf = fl; sPill(S, wx + 0.2 > xn - 0.03 ? xn - 0.045 : wx + 0.2, fl + 0.075, zf - 0.075, 0.075, 0.2, 0.016, 0.006, '#26282b', -0.75); for (const [x, w, h] of [[-0.11, 0.055, 0.13], [0.01, 0.07, 0.055], [0.11, 0.06, 0.055]]) { sPill(H, wx + x, pf + 0.13, pzz, w, h, 0.012, 0.006, C.style === 'pod' ? '#c9ced3' : '#2b2e32', -0.45); for (let i = -1; i <= 1; i++) sBox(S, wx + x, pf + 0.13 + i * h * 0.27, pzz - 0.0075 - i * h * 0.13, w * 0.8, 0.006, 0.006, '#101112', -0.45); sBeam(S, wx + x, pf + 0.15, pzz, wx + x, pf + 0.36, pzz + 0.05, 0.012, 0.012, '#26282b'); }
    for (const k of [1, -1]) sBox(S, k * st[0], fl + 0.008, zd - 0.05, 0.42, 0.012, 0.42, '#0e0e10');
  }
  // ---- doors: panel with pocket, armrest, insert, chrome handle, speaker
  {
    const zf = Math.min(zA - 0.02, zd + 0.12), zr = zD, yb = (z) => cab.yb(z), arm = truck ? 0.2 : 0.17, N = 8;
    const prof = (z, inF) => { const Y = yb(z), t = 0.06 * inF, xo = cab.xb(z), xi = xo - 0.035; return [[xo - 0.004, Y + 0.012], [xi + 0.004, Y + 0.018], [xi - 0.012, Y - 0.012], [xi - 0.006, Y - 0.05], [xi + 0.004, Y - arm + 0.045], [xi - t, Y - arm + 0.03], [xi - t - 0.004, Y - arm + 0.0], [xi - t * 0.7, Y - arm - 0.045], [xi + 0.004, Y - arm - 0.07], [xi + 0.004, fl + 0.22], [xi - 0.045 * inF, fl + 0.2], [xi - 0.045 * inF, fl + 0.08], [xi - 0.002, fl]]; };
    const rows = []; for (let i = 0; i <= N; i++) { const z = lerp(zf, zr, i / N), k = smoothstep(zf, zf - 0.2, z) * (1 - 0.6 * smoothstep(st[2] - 0.35, st[2] - 0.5, z)); rows.push(prof(z, k).map(([x, y]) => [x, y, z])); }
    const top = rgb(C.dash), ins = rgb(C.seat), lo = rgb(C.lower), m = S.mark; S.grid(rows, { flip: false, col: (i, j) => (j < 3 ? top : j === 3 || j === 4 ? ins : j < 8 ? top : lo) }); S.mirror(m);
    const hm = H.mark, z = Math.min(wz + 0.05, zf - 0.16), Y = yb(z), xi = cab.xb(z) - 0.035; sPill(H, xi - 0.012, Y - 0.075, z, 0.012, 0.03, 0.12, 0.005, '#c9ced3'); sPill(H, xi - 0.024, Y - 0.072, z + 0.005, 0.01, 0.016, 0.085, 0.004, '#e4e7ea');
    for (let i = 0; i < 3; i++) sPill(H, xi - 0.064, Y - arm + 0.036, z - 0.13 - i * 0.035, 0.02, 0.012, 0.024, 0.004, '#2b2e32'); H.mirror(hm);
    const sm = S.mark; const sx = xi - 0.0; sDisc(S, [sx, Math.min(fl + 0.34, Y - arm - 0.16), zf - 0.2], [-1, 0, 0], 0.075, 0.07, 0.012, 12, '#0e0e10'); sTube(S, [[sx - 0.004, Y - 0.052, zf - 0.02], [sx - 0.004, yb(lerp(zf, zr, 0.5)) - 0.052, lerp(zf, zr, 0.5)]], 0.003, 4, C.seam || '#888888');
    if (truck || C.style === 'plank' || C.style === 'flat') { sBeam(S, sx - 0.0, Y - 0.24, z - 0.12, sx - 0.05, Y - 0.24, z - 0.12, 0.02, 0.02, '#c9ced3'); sBeam(S, sx - 0.05, Y - 0.24, z - 0.12, sx - 0.05, Y - 0.17, z - 0.16, 0.014, 0.012, '#c9ced3'); sBall(S, sx - 0.065, Y - 0.165, z - 0.162, 0.013, '#17181a', 1, 1, 1, 1); } S.mirror(sm);
  }
  // ---- roof lining, pillars, visors, mirror
  {
    const hc = rgb(C.head), Q = [1, 0.9, 0.6, 0], glass = (i, j) => { const a = con2[i], b = con2[i + 1], q = Q[j], r = s.cab.roof?.(a, b, q, Q[j + 1]); if (r === 'glass') return true; if (a.s === 0 && b.s === 0) return q <= 0.9; if (a.s === 2 && b.s === 2 && !s.cab.noRear && r !== 'body') return q <= 0.9 && a.f >= (s.cab.rg0 ?? 0) - 1e-6 && b.f <= (s.cab.rg1 ?? 1) + 1e-6; return false; };
    const m = S.mark; S.grid(con2.map((k) => Q.map((q) => cab.T(k, q, 0.03))), { sym: true, flip: true, col: (i, j) => (glass(i, j) || s.open && con2[i + 1].s !== 0 ? null : con2[i].s === 0 ? rgb(C.dash) : hc) });
    const hi = windowPolys(cab, con, s.cab, 2), frame = con.map((k) => [k.z, k.y]); for (let i = 1; i < 6; i++) { const z = lerp(cab.D[0], zA, i / 6); frame.push([z, cab.yb(z) - 0.004]); } if (!s.open) sidePanel(S, cab, frame, hi, -0.03, C.head, -1); S.mirror(m);
    const w0 = con.filter((k) => k.s === 0), r0 = con.filter((k) => k.s === 1);
    if (!s.open) for (const k of [1, -1]) { const p = cab.T(r0[2], 0.5 * k, 0.055); sPill(S, p[0], p[1] - 0.012, p[2] - 0.05, 0.34, 0.02, 0.15, 0.008, C.head, 0.12); sBox(S, p[0] - k * 0.1, p[1] - 0.024, p[2] - 0.05, 0.05, 0.003, 0.1, '#17181a', 0.12); }
    if (!key.startsWith('van')) { const p = cab.T(w0[w0.length - 1], 0, 0.02), my = Math.min(p[1] - 0.035, E[1] + 0.2), mz = p[2] - 0.06; const M = [0, my, mz], ma = Math.atan2(E[0], mz - E[2]) * 0.55; sBeam(S, 0, my, mz + 0.01, p[0], p[1] + 0.01, p[2] + 0.01, 0.018, 0.018, '#17181a'); sPill(S, ...M, 0.25, 0.066, 0.026, 0.018, '#17181a', 0.05, -ma); const n = new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(0.05, -ma, 0, 'YXZ')); sPill(H, M[0] + n.x * 0.0135, M[1] + n.y * 0.0135, M[2] + n.z * 0.0135, 0.236, 0.054, 0.002, 0.014, '#30353a', 0.05, -ma);
      { const e = new THREE.Euler(0.05, -ma, 0, 'YXZ'), ux = new THREE.Vector3(-1, 0, 0).applyEuler(e).toArray(), uy = new THREE.Vector3(0, 1, 0).applyEuler(e).toArray(); quad([M[0] + n.x * 0.0162, M[1] + n.y * 0.0162, M[2] + n.z * 0.0162], ux, uy, 0.226, 0.0475, SCR.mirror); } // painted by vehicles.js _mirror
      if (C.toy && TOYS[C.toy] && (C.toy === 'dados' || C.toy === 'palmera')) TOYS[C.toy](K, -0.015, my - 0.03, mz - 0.01); }
  }
  if (C.toy === 'gato' || C.toy === 'brujula') TOYS[C.toy](K, -0.2, yT + 0.004, zd + 0.09);
  // ---- seats
  const drv = { driver: true, h: C.style === 'pod' ? 0.5 : 0.6 }, w = C.bench ? 0.62 : 0.5, ys = Math.max(st[1] - 0.02, fl + 0.1);
  for (const k of [1, -1]) cabinSeat(S, k * (C.bench ? 0.325 : st[0]), ys, st[2] - 0.02, w, C, k > 0 ? drv : { h: drv.h });
  if (s.rearSeat) { const [rz, ry] = s.rearSeat, W = wall(rz) * 0.98, y = ry - 0.12; for (const k of [1, -1]) cabinSeat(S, k * W / 2, y, rz + 0.26, W, Object.assign({}, C, { bucket: false, beads: false }), { h: 0.5, simple: true }); const pz = zD, zq = rz - 0.12; if (zq > pz + 0.1) S.flat([W, y + 0.5, zq], [-W, y + 0.5, zq], [-W, y + 0.48, pz], [W, y + 0.48, pz], rgb('#1a1a1c')); }
  { const W = wall(Math.max(zD, sh.cR)), y1 = s.zBack !== undefined && key.startsWith('van') ? 2.05 : cab.yb(zD) + 0.01, c = rgb(C.lower), z = zD + 0.005; if (y1 > fl) { S.flat([-W, fl, z], [W, fl, z], [W, y1, z], [-W, y1, z], c); } if (key.startsWith('van')) { S.flat([-W, fl, z - 0.01], [W, fl, z - 0.01], [W, y1, z - 0.01], [-W, y1, z - 0.01], c); for (let i = -3; i <= 3; i++) sBox(H, i * 0.17, 1.62, z + 0.01, 0.012, 0.5, 0.012, '#5a5f64'); } }
  if (!C.harness) for (const k of [1, -1]) { // belt parked on the pillar: upper anchor, strap with its tongue, reel; buckle by the console
    const zb = Math.max(st[2] - 0.34, zD + 0.06), yA = Math.min(E[1] + 0.03, s.open ? cab.yb(zb) - 0.02 : 9), xa = Math.min(cab.xb(zb), cab.hw(zb, yA)) - 0.05, xl = cab.xb(zb) - 0.055; sPill(S, k * xa, yA, zb, 0.02, 0.05, 0.075, 0.008, '#26282b'); S.flat(...[[k * xa, yA - 0.02, zb + 0.024], [k * xa, yA - 0.02, zb - 0.024], [k * xl, fl + 0.12, zb - 0.024], [k * xl, fl + 0.12, zb + 0.024]][k > 0 ? 'slice' : 'reverse'](), rgb('#3a3d42')); sPill(S, k * xl, fl + 0.09, zb, 0.05, 0.12, 0.09, 0.012, '#1c1d20'); const t = 0.42, x = lerp(xa, xl, t) - 0.01, y = lerp(yA, fl + 0.12, t); sPill(H, k * x, y, zb, 0.008, 0.075, 0.052, 0.003, '#c9ced3'); sPill(S, k * x, y + 0.045, zb, 0.016, 0.04, 0.058, 0.005, '#17181a');
    if (!C.bench) { const bx = k * (st[0] - 0.255), by = ys + 0.04, bz = st[2] - 0.16; sBeam(S, bx, by - 0.14, bz, bx, by, bz, 0.012, 0.03, '#17181a'); sPill(S, bx, by + 0.02, bz, 0.024, 0.07, 0.045, 0.006, '#17181a'); sBox(S, bx, by + 0.056, bz, 0.016, 0.005, 0.034, '#d0202c'); }
  }
  if (!s.open) { // dome light with its switch, a handle over each door
    const r = con.filter((k) => k.s === 1), near = (z) => r.reduce((a, k) => (Math.abs(k.z - z) < Math.abs(a.z - z) ? k : a), r[0]), p = cab.T(near(E[2] + 0.22), 0, 0.035); sPill(S, p[0], p[1] - 0.008, p[2], 0.2, 0.024, 0.1, 0.01, C.head); for (const k of [1, -1]) sPill(S, k * 0.045, p[1] - 0.021, p[2], 0.07, 0.008, 0.06, 0.004, '#fff3d6'); sBox(H, 0, p[1] - 0.022, p[2], 0.012, 0.01, 0.024, '#17181a');
    if (!key.startsWith('van')) { const a = cab.T(near(st[2] + 0.2), 0.86, 0.045), b = cab.T(near(st[2] - 0.04), 0.86, 0.045), d = (q) => [q[0] - 0.035, q[1] - 0.045, q[2]]; if (Math.abs(a[2] - b[2]) > 0.08) for (const k of [-1]) sTube(S, [a, d(a), d(b), b].map((q) => [k * q[0], q[1], q[2]]), 0.0095, 6, '#26282b'); }
  }
  if (C.home) { // the living room starts behind the seats: panelled bulkhead, wooden doorway with its curtain, two pictures of the road
    const z = Math.min(zD + 0.14, st[2] - 0.46), y1 = cab.yR - 0.02, wd = '#8a5a33', W = wall(zD), g = []; for (const k of [1, -1]) S.flat(...[[k * W, fl, z], [k * 0.33, fl, z], [k * 0.33, y1, z], [k * W, y1, z]][k < 0 ? 'slice' : 'reverse'](), rgb(C.head)); for (let i = 0; i <= 24; i++) { const x = 0.33 - i * 0.0275, q = Math.sin(i * 1.32) * 0.02; g.push([fl + 0.03, lerp(fl, y1, 0.5), y1 - 0.04].map((y, j) => [x, y, z - 0.006 + q * (j ? 0.7 : 1)])); } S.grid(g, { col: (i) => rgb(i % 8 < 2 ? C.seam : C.seat), flip: true });
    for (const k of [1, -1]) sBox(S, k * 0.345, (fl + y1) / 2, z + 0.015, 0.045, y1 - fl, 0.05, wd); sBox(S, 0, y1 - 0.03, z + 0.03, 0.78, 0.05, 0.05, wd); for (const k of [1, -1]) { sBox(S, k * lerp(0.36, W, 0.5), fl + (y1 - fl) * 0.68, z + 0.012, 0.24, 0.17, 0.014, wd); sBox(S, k * lerp(0.36, W, 0.5), fl + (y1 - fl) * 0.7, z + 0.02, 0.2, 0.09, 0.004, '#e8955a'); sBox(S, k * lerp(0.36, W, 0.5), fl + (y1 - fl) * 0.7 - 0.043, z + 0.02, 0.2, 0.044, 0.005, k > 0 ? '#2f7f8a' : '#b8703a'); }
  }
  // ---- type character
  if (C.meter) { const p = [0.0, yT + 0.045, zd + 0.02]; sPill(S, ...p, 0.17, 0.08, 0.09, 0.012, '#17181a'); quad([p[0], p[1] + 0.004, p[2] - 0.0465], X, [0, 1, 0], 0.145, 0.0635, SCR.meter); sPill(S, -0.33, yT - 0.12, zd - 0.006, 0.14, 0.09, 0.006, 0.004, '#efe6cf', 0.05); sBox(S, -0.295, yT - 0.115, zd - 0.011, 0.045, 0.055, 0.003, '#c98a5a', 0.05); for (let i = 0; i < 3; i++) sBox(S, -0.36, yT - 0.1 - i * 0.016, zd - 0.011, 0.05, 0.004, 0.002, '#5a5145', 0.05); }
  if (C.police) { // terminal on a swivel arm, radio handset, siren box
    const p = [-0.13, yT - 0.12, sz - 0.17]; sBeam(H, 0, st[1] + 0.1, sz - 0.1, -0.1, yT - 0.2, sz - 0.12, 0.03, 0.03, '#17181a'); sPill(S, p[0], p[1] - 0.085, p[2] - 0.08, 0.27, 0.016, 0.18, 0.006, '#202327'); for (let i = 0; i < 4; i++) sBox(H, p[0], p[1] - 0.075, p[2] - 0.03 - i * 0.03, 0.23, 0.006, 0.021, '#3a3e43'); const a = 0.25; sPill(S, p[0], p[1] + 0.0, p[2] + 0.03, 0.27, 0.17, 0.014, 0.008, '#202327', a); quad([p[0], p[1] + 0.0 + Math.sin(a) * 0.008, p[2] + 0.03 - 0.0085], X, [0, Math.cos(a), Math.sin(a)], 0.24, 0.135, SCR.term);
    sPill(H, 0.0, st[1] + 0.17, sz - 0.03, 0.2, 0.06, 0.09, 0.008, '#17181a', 0.2); for (let i = 0; i < 5; i++) sPill(H, 0.07 - i * 0.035, st[1] + 0.178, sz - 0.079, 0.026, 0.02, 0.008, 0.003, i === 0 ? '#c0202c' : i === 4 ? '#2060ff' : '#4a4f55', 0.2); }
  if (C.cb || C.police) { const x = C.cb ? 0.16 : 0.16, y = C.cb ? yT - 0.06 : yT - 0.16, z = zd - 0.035; sPill(S, x, y, z, 0.045, 0.075, 0.03, 0.012, '#141517'); for (let i = 0; i < 4; i++) sBox(S, x, y + 0.016 - i * 0.008, z - 0.016, 0.026, 0.003, 0.003, '#4a4f55'); const pts = []; for (let i = 0; i <= 16; i++) { const t = i / 16; pts.push([x - 0.02 - t * 0.08 + Math.cos(i * 2.1) * 0.008, y - 0.04 - Math.sin(t * Math.PI) * 0.09, z + 0.01 + Math.sin(i * 2.1) * 0.008]); } sTube(S, pts, 0.0028, 3, '#0c0c0d'); }
  if (C.pennants) { const r = con.filter((k) => k.s === 0).pop(); const cols = ['#e01e37', '#f3c14b', '#2f9e8f', '#f4efe0']; for (let i = 0; i < 13; i++) { const q = 0.84 - i * 0.14, p = cab.T(r, q, 0.045), y = p[1] + 0.02, t = 0.035; S.tri([p[0] + t, y, p[2] - 0.03], [p[0], y - 0.07, p[2] - 0.03], [p[0] - t, y, p[2] - 0.03], [0, 0, -1], [0, 0, -1], [0, 0, -1], rgb(cols[i % 4])); S.tri([p[0] + t, y, p[2] - 0.03], [p[0] - t, y, p[2] - 0.03], [p[0], y - 0.07, p[2] - 0.03], [0, 0, 1], [0, 0, 1], [0, 0, 1], rgb(cols[i % 4])); }
    sDisc(S, [-0.62, yT + 0.09, zd + 0.1], [0.4, 0, -1], 0.075, 0.075, 0.02, 18, '#17181a'); sRing(H, [-0.62, yT + 0.09, zd + 0.085], [0.4, 0, -1], 0.075, 0.003, 18, '#c9ced3', 4); for (let i = 0; i < 4; i++) { const a = i / 4 * TAU; sBox(H, -0.62 + Math.cos(a) * 0.035, yT + 0.09 + Math.sin(a) * 0.035, zd + 0.09, 0.055, 0.035, 0.004, '#6fa7a0', 0, -0.4, a); } sBeam(S, -0.62, yT, zd + 0.11, -0.62, yT + 0.03, zd + 0.11, 0.03, 0.03, '#17181a'); }
  if (C.clip) { const p = [-0.42, yT + 0.02, zd + 0.14]; sPill(S, ...p, 0.2, 0.012, 0.26, 0.005, '#8a5a2b', -0.12); quad([p[0], p[1] + 0.0085, p[2]], X, [0, Math.sin(0.12), Math.cos(0.12)], 0.17, 0.21, SCR.label); sPill(H, p[0], p[1] + 0.022, p[2] + 0.115, 0.07, 0.012, 0.03, 0.004, '#c9ced3'); sCyl(S, -0.02, yT + 0.045, zd + 0.07, 0.036, 0.028, 0.09, 14, '#f4efe0'); sCyl(S, -0.02, yT + 0.045, zd + 0.07, 0.0365, 0.033, 0.035, 14, '#a8552f'); sCyl(S, -0.02, yT + 0.092, zd + 0.07, 0.036, 0.038, 0.008, 14, '#ffffff'); }
  if (C.harness) { const x0 = st[0]; for (const X0 of [x0, -x0]) { for (const k of [0.09, -0.09]) sBeam(S, X0 + k, ys + 0.49, st[2] - 0.345, X0 + k * 0.6, ys + 0.1, st[2] - 0.17, 0.045, 0.006, '#e01e37'); } sTube(S, [[0.62, st[1] + 0.05, zD + 0.35], [0.55, cab.yR - 0.12, zD + 0.55], [-0.55, cab.yR - 0.12, zD + 0.55], [-0.62, st[1] + 0.05, zD + 0.35]], 0.02, 8, '#2b2d31'); sPill(H, 0.0, st[1] + 0.02, st[2] + 0.42, 0.08, 0.08, 0.18, 0.02, '#c0202c'); }
}
function bikeCabin(K) {
  const { C, soft: S, hard: H, quad, X } = K, w = C.wheel, th = 1.226, m = K.wheelS.mark;
  bikeBars(K.wheelS, true, w[0], w[1], w[2]); sPill(K.wheelS, 0, 1.0 - w[1], 0.472 - w[2], 0.2, 0.028, 0.075, 0.01, '#2b2d30', 0.35); sDisc(K.wheelS, [0, 1.02 - w[1], 0.465 - w[2]], [0, 0.94, -0.34], 0.022, 0.02, 0.02, 14, '#c9ced3'); rotSoup(K.wheelS, m, [0, 0, 0], -th); K.pivotTilt = th;
  // clocks on the headlamp bracket
  const yc = 1.125, zc = 0.5, tilt = 0.72, n = [0, Math.sin(tilt), -Math.cos(tilt)], U = [0, Math.cos(tilt), Math.sin(tilt)]; K.dials = {};
  for (const [id, dx, r] of [['speed', -0.062, 0.05], ['rpm', 0.062, 0.05]]) { const p = [-dx, yc, zc]; sDisc(S, along(p, n, -0.03), n, r * 0.8, r * 1.12, 0.06, 20, '#17181a'); sRing(H, along(p, n, 0.002), n, r * 1.06, 0.005, 26, '#c9ced3', 6); quad(along(p, n, 0.002), X, U, r * 2, r * 2, SCR[id]); K.dials[id] = { p: along(p, n, 0.005), r, tilt }; }
  sPill(S, 0, yc - 0.012, zc + 0.012, 0.05, 0.07, 0.03, 0.008, '#17181a', tilt); quad(along([0, yc + 0.045 * U[1], zc + 0.045 * U[2]], n, 0.012), X, U, 0.1, 0.0167, SCR.tell); quad(along([0, yc - 0.062 * U[1], zc - 0.062 * U[2]], n, 0.006), X, U, 0.11, 0.0367, SCR.radio); sPill(S, 0, yc - 0.062 * U[1], zc - 0.062 * U[2], 0.125, 0.045, 0.008, 0.006, '#0c0c0d', tilt);
  for (const s of [1, -1]) sBeam(S, s * 0.06, 1.0, 0.5, s * 0.05, 1.09, 0.51, 0.012, 0.012, '#17181a');
  // tank furniture: filler cap and strap, so the bottom of the view is not bare
  sDisc(H, [0, 1.012, 0.26], [0, 1, 0.05], 0.042, 0.04, 0.014, 20, '#c9ced3'); sDisc(H, [0, 1.02, 0.26], [0, 1, 0.05], 0.018, 0.018, 0.006, 12, '#5a5f64');
}
// ----------------------------------------------------------------------------- detailed cabins
// Everything the driver sees from meta.eye. Six draws: soft (cloth, leather, plastic), hard (chrome, lacquer, mirror), steering wheel,
// screens (one canvas: dials, radio, clock) and the two needles.
const CABINS = {
  compact: { style: 'sweep', eye: [0.36, 1.09, -0.19], wheel: [0.36, 0.86, 0.3, 0.178, 0.42], dash: '#33383c', lower: '#d9cdb6', seat: '#7a4a38', seam: '#d9cdb6', head: '#cfc8ba', accent: 'paint', dial: 'cream', max: 200, spokes: 3, vents: 'round', shift: 'stick', radio: 'slim', toy: 'gato' },
  sedan: { style: 'wrap', eye: [0.4, 1.1, -0.1], wheel: [0.4, 0.88, 0.41, 0.185, 0.42], dash: '#1d1f22', lower: '#3b3029', seat: '#6b4a33', seam: '#c9a27a', head: '#b5aea2', accent: '#7a4e2c', dial: 'white', max: 240, spokes: 3, vents: 'slot', shift: 'auto', radio: 'screen' },
  taxi: { style: 'flat', eye: [0.4, 1.13, -0.1], wheel: [0.4, 0.89, 0.41, 0.195, 0.45], dash: '#2b2622', lower: '#4a3c30', seat: '#3b4450', seam: '#8896a5', beads: true, head: '#c9bfa8', accent: '#5d4128', dial: 'amber', max: 180, spokes: 2, vents: 'slot', shift: 'column', radio: 'slim', meter: true, toy: 'palmera', bench: true },
  sports: { style: 'pod', eye: [0.4, 0.86, -0.32], wheel: [0.4, 0.66, 0.2, 0.17, 0.32], dash: '#17181b', lower: '#101113', seat: '#1b1c1f', seam: '#e01e37', head: '#1c1d20', accent: 'carbon', dial: 'race', max: 320, spokes: 3, flat: true, vents: 'round', shift: 'paddle', radio: 'screen', harness: true, bucket: true },
  muscle: { style: 'plank', eye: [0.4, 1.02, -0.22], wheel: [0.4, 0.84, 0.28, 0.19, 0.4], dash: '#1a1614', lower: '#16110f', seat: '#191513', seam: '#b3122e', head: '#1f1b19', accent: '#6b3d20', dial: 'classic', max: 240, spokes: 3, holes: true, wood: true, vents: 'round', shift: 'ball', radio: 'knobs', toy: 'dados', bucket: true },
  police: { style: 'wrap', eye: [0.4, 1.1, -0.1], wheel: [0.4, 0.88, 0.41, 0.185, 0.42], dash: '#1b1d20', lower: '#26292d', seat: '#23262b', seam: '#3f5f8f', head: '#8d8f90', accent: '#2c3036', dial: 'white', max: 260, spokes: 3, vents: 'slot', shift: 'auto', radio: 'slim', police: true },
  suv: { style: 'block', eye: [0.42, 1.42, 0.05], wheel: [0.42, 1.14, 0.56, 0.19, 0.45], dash: '#2a2b2a', lower: '#4a4238', seat: '#6a5a45', seam: '#c98a3a', head: '#a9a294', accent: '#8a8f94', dial: 'white', max: 220, spokes: 4, vents: 'round', shift: 'two', radio: 'screen', grab: true, toy: 'brujula' },
  van: { style: 'block', eye: [0.45, 1.56, 1.13], wheel: [0.45, 1.24, 1.55, 0.2, 0.72], dash: '#33363a', lower: '#24272a', seat: '#33383f', seam: '#6f7a86', head: '#a5a6a4', accent: '#3f444a', dial: 'white', max: 180, spokes: 2, vents: 'slot', shift: 'dash', radio: 'slim', clip: true, floor: 0.52 },
  truck: { style: 'block', eye: [0.55, 2.2, 2.93], wheel: [0.55, 1.86, 3.28, 0.235, 0.95], dash: '#3a332c', lower: '#262320', seat: '#5a3b2c', seam: '#c9a27a', head: '#8c7d6a', accent: '#6b3d20', dial: 'amber', max: 140, spokes: 2, vents: 'round', shift: 'long', radio: 'knobs', cb: true, pennants: true, floor: 1.12, toy: 'dados' },
  pickup: { style: 'block', eye: [0.42, 1.44, 0.17], wheel: [0.42, 1.16, 0.68, 0.19, 0.45], dash: '#3a2f26', lower: '#4a4238', seat: '#8a5f3c', seam: '#c98a3a', head: '#a9a294', accent: '#8a8f94', dial: 'white', max: 220, spokes: 4, vents: 'round', shift: 'two', radio: 'screen', grab: true, toy: 'brujula' },
  centella: { style: 'pod', eye: [0.4, 0.83, -0.24], wheel: [0.4, 0.63, 0.28, 0.165, 0.32], dash: '#e9e6df', lower: '#23252a', seat: '#f2efe8', seam: '#2de2e6', head: '#d9d6cf', accent: 'paint', dial: 'race', max: 360, spokes: 2, flat: true, vents: 'slot', shift: 'auto', radio: 'screen', bucket: true },
  guisante: { style: 'sweep', eye: [0.34, 1.12, -0.1], wheel: [0.34, 0.88, 0.36, 0.17, 0.44], dash: '#e9e2d2', lower: '#cbbfa6', seat: '#3f7d78', seam: '#f4efe2', head: '#ddd6c6', accent: 'paint', dial: 'cream', max: 140, spokes: 2, vents: 'round', shift: 'auto', radio: 'slim', toy: 'gato' },
  caracola: { style: 'plank', eye: [0.42, 1.48, 0.92], wheel: [0.42, 1.16, 1.36, 0.205, 0.7], dash: '#3f8f8a', lower: '#e2d3ad', seat: '#3f8f8a', seam: '#f3ecd9', head: '#efe6d0', accent: '#c99a5c', dial: 'cream', max: 160, spokes: 2, wood: true, vents: 'round', shift: 'column', radio: 'knobs', toy: 'palmera', beads: true, bench: true, floor: 0.48 },
  nomada: { style: 'plank', eye: [0.4, 1.12, -0.07], wheel: [0.4, 0.9, 0.44, 0.19, 0.44], dash: '#3a2f26', lower: '#5a4632', seat: '#8a6238', seam: '#e3cfa4', head: '#cbbfa6', accent: '#7a4e2c', dial: 'classic', max: 200, spokes: 2, wood: true, vents: 'slot', shift: 'stick', radio: 'knobs', beads: true, bench: true, toy: 'brujula' },
  lince: { style: 'pod', eye: [0.38, 1.02, -0.22], wheel: [0.38, 0.81, 0.29, 0.172, 0.38], dash: '#1a1b1e', lower: '#101113', seat: '#c8322b', seam: '#f2b632', head: '#1f2023', accent: 'carbon', dial: 'race', max: 260, spokes: 3, holes: true, vents: 'round', shift: 'long', radio: 'slim', harness: true, bucket: true },
  spider: { style: 'plank', eye: [0.36, 0.98, -0.24], wheel: [0.36, 0.77, 0.27, 0.178, 0.38], dash: '#1a1614', lower: '#7a3f28', seat: '#a85a36', seam: '#b3122e', head: '#1f1b19', accent: '#6b3d20', dial: 'cream', max: 240, spokes: 3, holes: true, wood: true, vents: 'round', shift: 'ball', radio: 'knobs', toy: 'dados', bucket: true },
  albatros: { home: true, style: 'block', eye: [0.47, 1.56, 1.65], wheel: [0.47, 1.24, 2.075, 0.2, 0.72], dash: '#3c4344', lower: '#d8cdb8', seat: '#5f7f7c', seam: '#f2e6cc', head: '#e4dccb', accent: '#b78a55', dial: 'white', max: 180, spokes: 2, vents: 'slot', shift: 'dash', radio: 'screen', clip: true, floor: 0.52, toy: 'brujula' },
  tortuga: { home: true, style: 'block', eye: [0.62, 2.05, 3.28], wheel: [0.62, 1.68, 3.7, 0.225, 0.85], dash: '#4a3a2a', lower: '#e0d3ba', seat: '#a07a4a', seam: '#f2e6cc', head: '#e9dfca', accent: '#7a4e2c', dial: 'cream', max: 160, spokes: 2, wood: true, vents: 'round', shift: 'auto', radio: 'screen', floor: 0.95, toy: 'palmera', beads: true },
  bike: { style: 'bike', eye: [0, 1.46, -0.2], wheel: [0, 1.045, 0.36, 0.33, 0.35], dial: 'race', max: 240 },
};
const cabinOf = (key) => CABINS[key] || CABINS[{ suv_police: 'suv', van_pollo: 'van', truck_mango: 'truck', truck_faro: 'truck' }[key]] || CABINS.sedan;
function cockpitPose(key) { const c = cabinOf(key), w = c.wheel; return { eye: c.eye.slice(), wheel: { x: w[0], y: w[1], z: w[2], r: w[3], tilt: w[4] } }; }

// --- screens: 1024 x 512 canvas. Regions [x, y, w, h] in pixels
const SCR = { speed: [0, 0, 320, 320], rpm: [320, 0, 320, 320], radio: [640, 0, 384, 128], clock: [640, 128, 192, 96], temp: [832, 128, 96, 96], fuel: [928, 128, 96, 96], map: [640, 224, 256, 192], meter: [0, 320, 256, 112], tell: [256, 320, 384, 64], mirror: [518, 420, 368, 84], term: [256, 384, 256, 128], dark: [900, 420, 60, 60], label: [0, 432, 256, 80] };
const DIALS = {
  white: { bg: '#07080a', ink: '#f2f5f7', red: '#ff3b30', num: '#ffffff', ring: '#3c4146' },
  cream: { bg: '#efe6d0', ink: '#2a2622', red: '#c22f1f', num: '#2a2622', ring: '#b7a98a' },
  amber: { bg: '#0b0906', ink: '#ffb547', red: '#ff5a36', num: '#ffc268', ring: '#4a3a22' },
  race: { bg: '#050607', ink: '#ffffff', red: '#ff2a3d', num: '#ffffff', ring: '#6b0f18' },
  classic: { bg: '#0c0f0d', ink: '#d9f2d0', red: '#ff5a36', num: '#d9f2d0', ring: '#8f969c' },
};
const DIAL0 = -2.2, DIAL1 = 2.2; // needle angle at zero and at full scale: clockwise from 12 o'clock, seen by the driver
const FACE = (px, w = 700) => `${w} ${px}px "Barlow Condensed", "Arial Narrow", Arial, sans-serif`;
// round instrument: ticks [k 0..1, long?, text, red?], coloured zones [k0, k1, colour], what it measures
function drawFace(c, D, [x, y, w], ticks, zones, label) {
  const cx = x + w / 2, cy = y + w / 2, R = w / 2 - 6, at = (k) => DIAL0 + (DIAL1 - DIAL0) * k - Math.PI / 2; c.save();
  c.fillStyle = '#050506'; c.fillRect(x, y, w, w); c.fillStyle = D.bg; c.beginPath(); c.arc(cx, cy, R, 0, TAU); c.fill(); c.lineWidth = 7; c.strokeStyle = D.ring; c.stroke();
  for (const [a, b, col] of zones) { c.strokeStyle = col; c.lineWidth = 12; c.beginPath(); c.arc(cx, cy, R - 14, at(a), at(b)); c.stroke(); }
  c.textAlign = 'center'; c.textBaseline = 'middle';
  for (const [k, big, text, red] of ticks) { const a = at(k), r1 = R - 10, r0 = r1 - (big ? 24 : 12); c.strokeStyle = red ? D.red : D.ink; c.lineWidth = big ? 5 : 2.5; c.beginPath(); c.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0); c.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1); c.stroke(); if (text) { c.fillStyle = red ? D.red : D.num; c.font = FACE(27); c.fillText(text, cx + Math.cos(a) * (r0 - 21), cy + Math.sin(a) * (r0 - 19)); } }
  c.fillStyle = D.num; c.font = FACE(20, 600); c.fillText(label, cx, cy + R * 0.36); c.restore();
}
function drawSpeed(c, C) {
  const st = C.max >= 200 ? 40 : 20, l = []; for (let v = 0; v <= C.max + 1e-6; v += st / 4) { const big = v % st === 0; l.push([v / C.max, big, big ? String(v) : '']); }
  drawFace(c, DIALS[C.dial], SCR.speed, l, [], 'km/h');
}
const REGEN = 0.2; // share of the power meter of an electric car, left of its zero, for what the brakes give back
// rev counter drawn for the engine that is fitted (I.red = its red line, at 95 % of the scale); an electric car gets a power meter
function drawRevs(c, C, I) {
  const D = DIALS[C.dial], l = [], top = I.red / 0.95;
  if (I.ev) { const kw = Math.max(10, I.cv * 0.7355), st = [5, 10, 20, 50, 100, 200].find((q) => kw / q <= 7) || 200; for (let v = 0; v <= kw + 1e-6; v += st / 2) l.push([REGEN + (1 - REGEN) * v / kw, v % st === 0, v % st === 0 ? String(v) : '']); for (let i = 1; i < 5; i++) l.push([REGEN * (1 - i / 4), i === 4, '']); drawFace(c, D, SCR.rpm, l, [[0, REGEN, '#2fbf7a'], [0.93, 1, D.red]], 'kW'); return; }
  const u = top < 3600 ? 100 : 1000, n = top / u, st = u === 100 ? 5 : n > 10.5 ? 2 : 1, sub = u === 100 ? 5 : 4; for (let i = 0; i * st / sub <= n + 1e-6; i++) { const v = i * st / sub, big = i % sub === 0; l.push([v / n, big, big ? String(v) : '', v * u >= I.red]); }
  drawFace(c, D, SCR.rpm, l, [[0.95, 1, D.red]], u === 100 ? 'rpm x100' : 'rpm x1000');
}
// counter in the foot of a dial: kilometres in the speedometer, gear in the rev counter
function drawCounter(c, C, [x, y, w], text, wide) {
  const am = C.dial === 'amber' || C.dial === 'classic' || C.dial === 'cream', cx = x + w / 2, cy = y + w * 0.8; c.fillStyle = '#04090b'; c.strokeStyle = DIALS[C.dial].ring; c.lineWidth = 3; c.beginPath(); c.rect(cx - wide / 2, cy - 21, wide, 42); c.fill(); c.stroke(); c.fillStyle = am ? '#ffb547' : '#7ff3e6'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = FACE(35); c.fillText(text, cx, cy + 2);
}
// small quarter dials: engine temperature and what is left in the tank or the battery
function drawMini(c, C, [x, y, w], fuel, v, ev) {
  const D = DIALS[C.dial], cx = x + w / 2, cy = y + w * 0.62, R = w * 0.4, t = Math.PI * (1.15 + 0.7 * clamp(v, 0, 1)), low = fuel ? v < 0.13 : v > 0.82; c.fillStyle = D.bg; c.beginPath(); c.arc(cx, y + w / 2, w / 2 - 2, 0, TAU); c.fill(); c.strokeStyle = D.ring; c.lineWidth = 3; c.stroke();
  c.strokeStyle = D.ink; c.lineWidth = 4; c.beginPath(); c.arc(cx, cy, R, Math.PI * 1.15, Math.PI * 1.85); c.stroke(); c.strokeStyle = D.red; c.beginPath(); c.arc(cx, cy, R, Math.PI * (fuel ? 1.15 : 1.72), Math.PI * (fuel ? 1.24 : 1.85)); c.stroke();
  c.strokeStyle = low ? D.red : D.ink; c.beginPath(); c.moveTo(cx, cy); c.lineTo(cx + Math.cos(t) * R, cy + Math.sin(t) * R); c.stroke(); c.fillStyle = D.num; c.font = FACE(17); c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(fuel ? '0' : 'F', cx - R * 0.8, cy + 13); c.fillText(fuel ? '1' : 'C', cx + R * 0.8, cy + 13); c.fillStyle = low ? '#ff8a2a' : D.num; c.font = FACE(15, 600); c.fillText(fuel ? (ev ? 'BATERÍA' : 'TANQUE') : 'TEMP', cx, cy + 23);
}
function drawScreens(c, C, I) {
  const F = FACE; c.fillStyle = '#050506'; c.fillRect(0, 0, 1024, 512); drawSpeed(c, C); drawRevs(c, C, I); drawCounter(c, C, SCR.speed, '', 128); drawCounter(c, C, SCR.rpm, '', 72); drawMini(c, C, SCR.temp, false, 0.4, I.ev); drawMini(c, C, SCR.fuel, true, 0.72, I.ev);
  // clock, map tile, taximeter, telltales, police terminal
  c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#061014'; c.fillRect(640, 128, 192, 96); c.fillStyle = '#7ff3e6'; c.font = F(64); c.fillText('SOL', 736, 170); c.font = F(20, 600); c.fillText('PUERTO PALMERA', 736, 208);
  { const [x, y, w, h] = SCR.map; c.fillStyle = '#10202b'; c.fillRect(x, y, w, h); c.strokeStyle = '#2f5b6d'; c.lineWidth = 10; for (let i = 0; i < 5; i++) { c.beginPath(); c.moveTo(x + 20 + i * 56, y); c.lineTo(x + 20 + i * 56, y + h); c.stroke(); } for (let i = 0; i < 4; i++) { c.beginPath(); c.moveTo(x, y + 20 + i * 52); c.lineTo(x + 200, y + 20 + i * 52); c.stroke(); } c.fillStyle = '#0c5a78'; c.fillRect(x + 214, y, 42, h); c.strokeStyle = '#ff7a3c'; c.lineWidth = 7; c.beginPath(); c.moveTo(x + 76, y + h); c.lineTo(x + 76, y + 72); c.lineTo(x + 188, y + 72); c.lineTo(x + 188, y); c.stroke(); c.fillStyle = '#fff'; c.beginPath(); c.moveTo(x + 76, y + 104); c.lineTo(x + 62, y + 136); c.lineTo(x + 76, y + 126); c.lineTo(x + 90, y + 136); c.fill(); }
  { const [x, y, w, h] = SCR.meter; c.fillStyle = '#140302'; c.fillRect(x, y, w, h); c.fillStyle = '#ff3b22'; c.font = '700 66px "Courier New", monospace'; c.textAlign = 'right'; c.fillText('$12.40', x + w - 14, y + 50); c.font = F(20); c.textAlign = 'left'; c.fillText('TARIFA 1 · OCUPADO', x + 16, y + 96); }
  { const [x, y] = SCR.tell; c.fillStyle = '#050506'; c.fillRect(x, y, 384, 64); const q = [['◄', '#1d4a26'], ['!', '#4a1512'], ['P', '#4a1512'], ['≡', '#16324f'], ['►', '#1d4a26']]; c.textAlign = 'center'; q.forEach(([t, k], i) => { c.fillStyle = k; c.font = F(40); c.fillText(t, x + 40 + i * 76, y + 32); }); }
  { const [x, y, w, h] = SCR.term; c.fillStyle = '#04140c'; c.fillRect(x, y, w, h); c.fillStyle = '#6dff9e'; c.font = '700 20px "Courier New", monospace'; c.textAlign = 'left'; ['CENTRAL 091', '> UNIDAD 72', '> SIN AVISOS', '> CAFE: URGENTE'].forEach((t, i) => c.fillText(t, x + 14, y + 24 + i * 27)); }
  { const [x, y, w, h] = SCR.label; c.fillStyle = '#f0e6cc'; c.fillRect(x, y, w, h); c.fillStyle = '#26221d'; c.font = F(24); c.textAlign = 'left'; c.fillText('REPARTO · RUTA 7', x + 14, y + 22); c.lineWidth = 3; c.strokeStyle = '#6a6459'; for (let i = 0; i < 3; i++) { c.beginPath(); c.moveTo(x + 14, y + 42 + i * 13); c.lineTo(x + 200 - i * 34, y + 42 + i * 13); c.stroke(); } }
}
function drawRadio(c, C, text) {
  const [x, y, w, h] = SCR.radio, F = (px) => `700 ${px}px "Barlow Condensed", "Arial Narrow", Arial, sans-serif`, col = C.dial === 'amber' || C.dial === 'classic' || C.dial === 'cream' ? '#ffb547' : '#7ff3e6';
  c.fillStyle = '#04090b'; c.fillRect(x, y, w, h); c.fillStyle = col; c.textAlign = 'left'; c.textBaseline = 'middle';
  c.font = F(20); c.fillText(text ? 'RADIO FM' : 'APAGADA', x + 18, y + 24); for (let i = 0; i < 12; i++) c.fillRect(x + w - 150 + i * 11, y + 32 - (text ? 4 + ((i * 7) % 5) * 5 : 2), 7, text ? 4 + ((i * 7) % 5) * 5 : 2);
  let s = 50; c.font = F(s); const t = text || '--'; while (s > 22 && c.measureText(t).width > w - 36) c.font = F(--s); c.fillText(t, x + 18, y + 78);
}

export function buildCabin(key, opts = {}) {
  const C = cabinOf(key); if (!C) return null;
  const soft = new Soup(), hard = new Soup(), wheelS = new Soup(), scr = [];
  const paint = opts.color ? '#' + new THREE.Color(opts.color).getHexString() : '#b3122e';
  const quad = (o, ux, uy, w, h, rect) => { // textured rectangle: centre, right and up vectors as the driver sees them
    const g = new THREE.BufferGeometry(), a = (i, j) => [o[0] + ux[0] * w * i / 2 + uy[0] * h * j / 2, o[1] + ux[1] * w * i / 2 + uy[1] * h * j / 2, o[2] + ux[2] * w * i / 2 + uy[2] * h * j / 2], P = [a(-1, -1), a(1, -1), a(1, 1), a(-1, -1), a(1, 1), a(-1, 1)], n = norm(cross(P[0], P[1], P[2]));
    const [x, y, W, H] = rect, u = [[0, 1], [1, 1], [1, 0], [0, 1], [1, 0], [0, 0]].map(([p, q]) => [(x + 1 + p * (W - 2)) / 1024, 1 - (y + 1 + q * (H - 2)) / 512]);
    g.setAttribute('position', new THREE.Float32BufferAttribute(P.flat(), 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute([n, n, n, n, n, n].flat(), 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u.flat(), 2)); scr.push(g);
  };
  const X = [-1, 0, 0]; // the driver looks along +Z, so his right is -X
  const K = { C, key, soft, hard, wheelS, quad, X, paint, dials: null };
  if (C.style === 'bike') bikeCabin(K); else carCabin(K);
  // ---- materials
  const env = opts.env || null, mats = {
    soft: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0, envMap: env, envMapIntensity: 0.35 }),
    hard: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.22, metalness: 0.65, envMap: env, envMapIntensity: 1 }),
    screen: null, needle: new THREE.MeshBasicMaterial({ color: C.dial === 'cream' ? 0xc22f1f : 0xff5a2a }),
  };
  const fill = { value: new THREE.Color(0.34, 0.33, 0.32) }; // bounce light: a closed cabin gets no sky light from below
  // fine grain on the soft parts, in object space (no uv needed)
  mats.soft.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vCab;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvCab = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vCab;')
      .replace('#include <color_fragment>', '#include <color_fragment>\n float cabG = cabV(floor(vCab * 420.0)); float cabF = 1.0 - smoothstep(0.35, 1.4, length(vViewPosition)); diffuseColor.rgb *= 1.0 + (cabG - 0.5) * 0.16 * cabF;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * uCabFill;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
 { float cabB = 1.0 - smoothstep(0.25, 0.9, length(vViewPosition)); if (cabB > 0.01) { // leather grain close to the eye
   float hh = cabN(vCab * 230.0) * 0.6 + cabN(vCab * 510.0) * 0.4; vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition), r1 = cross(py, normal), r2 = cross(normal, px); float dt = dot(px, r1), hx = clamp(dFdx(hh), -0.5, 0.5), hy = clamp(dFdy(hh), -0.5, 0.5);
   normal = normalize(abs(dt) * normal - sign(dt) * (hx * r1 + hy * r2) * 0.00055 * cabB); } }`)
      .replace('varying vec3 vCab;', `varying vec3 vCab;
uniform vec3 uCabFill;
float cabV(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float cabN(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); vec2 e = vec2(0.0, 1.0); return mix(mix(mix(cabV(i), cabV(i + e.yxx), f.x), mix(cabV(i + e.xyx), cabV(i + e.yyx), f.x), f.y), mix(mix(cabV(i + e.xxy), cabV(i + e.yxy), f.x), mix(cabV(i + e.xyy), cabV(i + e.yyy), f.x), f.y), f.z); }`);
    s.uniforms.uCabFill = fill;
  };
  mats.soft.customProgramCacheKey = () => 'sr_cabin_soft';
  const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 512; const cx = cv.getContext('2d'), E0 = ENGINES[opts.engine] || ENGINES[CAR_SPECS[key]?.power?.id || (C.style === 'bike' ? 'v2' : 'i4')], I = { ev: E0.fuel === 'electrico', red: E0.redline, cv: E0.cv, km: -1, gear: '', temp: -1, fuel: -1 }; let tick = 0; drawScreens(cx, C, I); drawRadio(cx, C, '');
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  mats.screen = new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.55, roughness: 0.35, metalness: 0 });
  const group = new THREE.Group(); group.name = 'cabina_' + key;
  const mesh = (geo, mat, name, parent = group) => { const m = new THREE.Mesh(geo, mat); m.name = name; m.receiveShadow = true; m.frustumCulled = false; parent.add(m); return m; };
  mesh(soft.geo(), mats.soft, 'blando'); mesh(hard.geo(), mats.hard, 'duro'); mesh(mergeGeometries(scr, false), mats.screen, 'pantallas');
  // steering: pivot carries position and tilt, the wheel itself only turns about its own z
  const pivot = new THREE.Group(), w = C.wheel; pivot.position.set(w[0], w[1], w[2]); pivot.rotation.x = K.pivotTilt ?? w[4]; group.add(pivot);
  const wheel = new THREE.Group(); wheel.name = 'volante'; pivot.add(wheel); mesh(wheelS.geo(), mats.hard, 'aro', wheel).material = mats.wheel = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.15, envMap: env, envMapIntensity: 0.5 });
  const needles = {};
  for (const id of ['speed', 'rpm']) {
    const d = K.dials[id], S = new Soup(), L = d.r * 0.78, t = d.r * 0.035, c = [1, 1, 1];
    S.flat([t, -L * 0.2, 0.004], [-t, -L * 0.2, 0.004], [-t * 0.4, L, 0.004], [t * 0.4, L, 0.004], c); sDisc(S, [0, 0, 0.002], [0, 0, -1], d.r * 0.1, d.r * 0.08, 0.008, 12, '#33120a');
    const m = S.geo(); for (let i = 0, p = m.attributes.position; i < p.count; i++) p.setZ(i, -Math.abs(p.getZ(i)));
    const hold = new THREE.Group(); hold.position.set(...d.p); hold.rotation.x = d.tilt; group.add(hold);
    const n = mesh(m, mats.needle, 'aguja_' + id, hold); n.userData.zero = DIAL0; n.userData.span = DIAL1 - DIAL0; needles[id] = n;
  }
  mats.needle.side = THREE.DoubleSide; // seen from -z: a clockwise turn for the driver is +rotation.z
  const api = {
    group, wheel, needles, materials: mats, eye: C.eye.slice(), maxKmh: C.max, maxRpm: I.red / 0.95, steerRatio: C.style === 'bike' ? 1 : 5.5,
    // v and r are 0..1 of the scale (kmh / maxKmh, rpm / maxRpm)
    setGauges(v, r) { needles.speed.rotation.z = DIAL0 + (DIAL1 - DIAL0) * clamp(v, 0, 1.03); needles.rpm.rotation.z = DIAL0 + (DIAL1 - DIAL0) * clamp(I.ev ? REGEN + (1 - REGEN) * r : r, 0, 1.03); },
    // everything at once from vehicles.dash(v): both needles (power of an electric car, charging included), the scale of the engine that is
    // fitted, temperature, tank, kilometres and gear. The canvas is only painted when one of them changes, ten times a second at most
    setDash(d) {
      if (!d) return; const ev = d.kind === 'electric', red = d.redline || I.red;
      if (ev !== I.ev || Math.abs(red - I.red) > 25 || ev && Math.abs((d.cv || I.cv) - I.cv) > 1) { I.ev = ev; I.red = red; I.cv = d.cv || I.cv; api.maxRpm = red / 0.95; I.gear = ''; I.fuel = -1; drawRevs(cx, C, I); drawCounter(cx, C, SCR.rpm, '', 72); tick = 0; tex.needsUpdate = true; }
      needles.speed.rotation.z = DIAL0 + (DIAL1 - DIAL0) * clamp(d.kmh / C.max, 0, 1.03); needles.rpm.rotation.z = DIAL0 + (DIAL1 - DIAL0) * clamp(ev ? REGEN + (d.power < 0 ? REGEN : 1 - REGEN) * d.power : d.rpm * 0.95 / red, 0, 1.03);
      if (tick++ % 6) return; let dirty = false; const km = Math.floor(d.odo || 0), t = Math.round(clamp((d.temp || 0) * 0.8, 0, 1) * 40) / 40, f = Math.round(clamp(d.fuel ?? 1, 0, 1) * 40) / 40, g = d.auto && !ev && d.gear > 0 ? 'D' + d.gear : String(d.gear ?? '');
      if (km !== I.km) { I.km = km; dirty = true; drawCounter(cx, C, SCR.speed, String(km % 1e6).padStart(6, '0'), 128); }
      if (g !== I.gear) { I.gear = g; dirty = true; drawCounter(cx, C, SCR.rpm, g, 72); }
      if (t !== I.temp) { I.temp = t; dirty = true; drawMini(cx, C, SCR.temp, false, t, ev); }
      if (f !== I.fuel) { I.fuel = f; dirty = true; drawMini(cx, C, SCR.fuel, true, f, ev); }
      if (dirty) tex.needsUpdate = true;
    },
    // front wheel angle v.steer (+ = left)
    setSteer(a) { wheel.rotation.z = -a * api.steerRatio; },
    setRadio(text) { text = text || ''; if (text === api._radio) return; api._radio = text; drawRadio(cx, C, text); tex.needsUpdate = true; },
    // k 0 day .. 1 night: dials glow, everything else follows the scene lights
    setNight(k) { mats.screen.emissiveIntensity = lerp(0.55, 0.95, k); fill.value.setRGB(lerp(0.34, 0.1, k), lerp(0.33, 0.09, k), lerp(0.32, 0.1, k)); mats.needle.color.set(C.dial === 'cream' ? 0xc22f1f : 0xff5a2a).multiplyScalar(lerp(1, 1.5, k)); },
    setEnv(t, k = 1) { for (const m of [mats.soft, mats.hard, mats.wheel]) { if (t && m.envMap !== t) { const had = !!m.envMap; m.envMap = t; if (!had) m.needsUpdate = true; } } mats.soft.envMapIntensity = 0.35 * k; mats.hard.envMapIntensity = k; mats.wheel.envMapIntensity = 0.5 * k; },
    dispose() { group.traverse((o) => o.geometry?.dispose()); tex.dispose(); for (const m of Object.values(mats)) m.dispose(); group.removeFromParent(); },
  };
  api._radio = ''; api.setGauges(0, 0);
  return api;
}
// model key per type/variant
export function modelKeyFor(type, opts, r) {
  if (type === 'van') return r < 0.4 ? 'van_pollo' : 'van';
  if (type === 'truck') return r < 0.5 ? 'truck_mango' : 'truck_faro';
  if (type === 'suv') return opts.isPolice ? 'suv_police' : 'suv';
  return type;
}
const soupGeo = (S) => (S && S.p.length ? [S.geo()] : []);
// painted part with some corners in a colour of their own (stripes, two-tone): uv.x = 2 tells the shader not to paint them, see DEFORM_GLSL
function paintGeo(S, F) {
  if (!F.p.length) return soupGeo(S); const n = S.p.length / 3, A = new Soup(); push(A, S); push(A, F); const g = A.geo(), uv = new Float32Array(g.attributes.position.count * 2); for (let i = n; i < uv.length / 2; i++) uv[i * 2] = 2;
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); return [g];
}
function lightsGeo(P) { // every lamp in one geometry, told apart by aLight
  const S = new Soup(), id = [];
  for (const k of LIGHT_KEYS) { push(S, P[k]); for (let i = P[k].p.length / 3; i > 0; i--) id.push(LIGHT_IDS[k]); }
  if (!id.length) return [];
  const g = S.geo(); g.setAttribute('aLight', new THREE.Float32BufferAttribute(id, 1)); return [g];
}
const BUILDERS = {
  bike: (key, hi) => buildBike(hi), grillo: (key, hi) => buildGrillo(hi),
};
const build1 = (key, hi) => (R_PLATE = plateRect(key), BUILDERS[key] ? BUILDERS[key](key, hi) : buildCar(CAR_SPECS[key], hi));
export function buildModel(key) {
  const N = build1(key, true), F = build1(key, false), join = (...l) => { const s = new Soup(); for (const x of l) push(s, x); return s; };
  const M = N.meta;
  M.lod = {
    near: { body: paintGeo(N.P.body, N.P.bodyF), glass: soupGeo(N.P.glass), trim: soupGeo(N.P.trim), inner: soupGeo(N.P.inner), lights: lightsGeo(N.P), decal: N.P.decal, sign: N.P.sign },
    far: { body: paintGeo(F.P.body, F.P.bodyF), glass: soupGeo(F.P.glass), trim: soupGeo(join(F.P.trim, F.P.inner)), lights: lightsGeo(F.P), decal: F.P.decal, sign: F.P.sign },
  };
  // v1 consumers: the far shapes with one part per lamp
  M.parts = { body: M.lod.far.body, glass: M.lod.far.glass, trim: soupGeo(join(F.P.trim, F.P.inner, F.P.indL, F.P.indR)), decal: F.P.decal, sign: F.P.sign };
  for (const k of ['head', 'tail', 'rev', 'sirenR', 'sirenB']) M.parts[k] = soupGeo(F.P[k]);
  if (M.hood) { M.hood.mesh = paintGeo(N.P.hood, N.P.hoodF)[0]; M.hood.skin = fixedPaint; M.lod.near.hood = [M.hood.mesh]; }
  const pose = cockpitPose(key, N); M.eye = pose.eye; M.wheelPos = pose.wheel;
  return M;
}
export const MODEL_KEYS = ['compact', 'sedan', 'taxi', 'sports', 'muscle', 'police', 'suv', 'suv_police', 'van', 'van_pollo', 'truck_mango', 'truck_faro', 'bike', 'pickup', 'spider', 'centella', 'guisante', 'caracola', 'nomada', 'lince', 'albatros', 'tortuga', 'grillo'];

// One draw for every lamp of a model: `mat` (MeshBasicMaterial, vertexColors) multiplies each lamp by its own per-instance level.
// Levels used by v1: head 2.6 on / 0.75 off; tail 3.4 braking / 1.25 lit / 0.42 off; rev 2.6 / 0.25; indicators 3.2 / 0.45; sirens 4.5 / 0.35.
const uHome = { value: 0 };
/** Windows of motorhomes and caravans, 0 dark .. 1 lit, for all of them (vehicles.js: how dark it is outside). With the headlights on they glow a little anyway. */
export function homeLights(k) { uHome.value = clamp(k || 0, 0, 1); }
/** Awning of a motorhome or caravan, from meta.awning = { pos, side, len, out, drop, hex: [a, b] }: striped canopy with its valance and a string of
 *  bulbs, folding arms and two legs that reach the ground. Put `group` under a node that carries the body matrix of the vehicle.
 *  setOpen(0 rolled up .. 1 out), setNight(0 .. 1) for the bulbs; both without allocation. 5 draw calls, nothing while it is closed. */
const AW = { m: new THREE.Matrix4(), q: new THREE.Quaternion(), p: new THREE.Vector3(), s: new THREE.Vector3(1, 1, 1), y: new THREE.Vector3(0, 1, 0) };
export function buildAwning(a) {
  const L = a.len, W = Math.hypot(a.out, a.drop), sl = Math.atan2(a.drop, a.out), H = a.pos[1], n = Math.round(L / 0.24), hz = L / 2 - 0.12, S = new Soup(), F = new Soup(), B = new Soup(), A = new Soup(), G = new Soup(), arm = W * 0.515;
  for (let i = 0; i < n; i++) { const c = rgb(a.hex[i % 2]), z = [0, 1].map((k) => -L / 2 + 0.05 + (L - 0.1) * (i + k) / n); for (let j = 0; j < 6; j++) { const x = [j / 6, (j + 1) / 6], y = x.map((q) => -0.05 * Math.sin(q * Math.PI)); const p = [[x[0], y[0], z[0]], [x[0], y[0], z[1]], [x[1], y[1], z[1]], [x[1], y[1], z[0]]]; S.flat(...p, c); S.flat(p[3], p[2], p[1], p[0], c.map((q) => q * 0.8)); }
    const m = (z[0] + z[1]) / 2, y = [-0.02, -0.17, -0.215]; const f = [[0.03, y[0], z[0]], [0.03, y[0], z[1]], [0.03, y[1], z[1]], [0.03, y[2], m], [0.03, y[1], z[0]]]; for (const [i0, i1, i2] of [[0, 1, 2], [0, 2, 3], [0, 3, 4]]) { F.tri(f[i0], f[i2], f[i1], [1, 0, 0], [1, 0, 0], [1, 0, 0], c); F.tri(f[i0], f[i1], f[i2], [-1, 0, 0], [-1, 0, 0], [-1, 0, 0], c); }
    if (i % 2) sBall(B, 0.045, -0.06, m, 0.022, '#ffffff', 1, 1, 1, 1); }
  sBeam(F, 0, 0, -L / 2 + 0.03, 0, 0, L / 2 - 0.03, 0.06, 0.05, '#e6e8ea'); sTube(F, Array.from({ length: n + 1 }, (_, i) => [0.045, -0.035 - (i % 2 ? 0.012 : 0), -L / 2 + 0.05 + (L - 0.1) * i / n]), 0.004, 3, '#2b2e32');
  sBeam(A, 0, 0, 0, arm, 0, 0, 0.03, 0.045, '#cfd3d6'); sCyl(A, 0, -0.025, 0, 0.03, 0.03, 0.05, 10, '#5a5f64'); for (const k of [1, -1]) { sBeam(G, 0, 0, k * hz, 0, 1, k * hz, 0.034, 0.034, '#cfd3d6'); } for (const k of [1, -1]) sBeam(G, -0.07, 0.006, k * hz, 0.07, 0.006, k * hz, 0.09, 0.012, '#3a3d40');
  const mats = [new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86 }), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.38, metalness: 0.6 }), new THREE.MeshBasicMaterial({ color: 0xffd9a0 })], group = new THREE.Group(), tilt = new THREE.Group(), end = new THREE.Group();
  group.name = 'toldo'; group.position.set(...a.pos); if (a.side < 0) group.rotation.y = Math.PI; tilt.rotation.z = -sl; group.add(tilt);
  const mk = (s, m, P) => { const o = new THREE.Mesh(s.geo(), m); o.castShadow = m !== mats[2]; o.receiveShadow = true; P.add(o); return o; }, canopy = mk(S, mats[0], tilt), arms = new THREE.InstancedMesh(A.geo(), mats[1], 4), legs = mk(G, mats[1], group); arms.castShadow = true; arms.frustumCulled = false; tilt.add(arms); group.add(end); end.add(mk(F, mats[0], end), mk(B, mats[2], end));
  const api = { group, open: 0,
    setOpen(k) {
      k = api.open = clamp(k, 0, 1); group.visible = k > 0.01; if (!group.visible) return; const d = Math.max(0.16, W * k), t = Math.acos(clamp(d / 2 / arm, 0, 1)); canopy.scale.set(d, k, 1); end.position.set(Math.cos(sl) * d, -Math.sin(sl) * d, 0);
      for (let i = 0; i < 4; i++) { const s = i & 1 ? -1 : 1, two = i > 1; AW.q.setFromAxisAngle(AW.y, two ? -s * t : s * t); AW.p.set(two ? Math.cos(t) * arm : 0, two ? -0.075 : -0.045, s * (hz - 0.02) - (two ? s * Math.sin(t) * arm : 0)); AW.m.compose(AW.p, AW.q, AW.s); arms.setMatrixAt(i, AW.m); } arms.instanceMatrix.needsUpdate = true;
      const y = H + end.position.y, q = smoothstep(0.82, 1, k); legs.visible = q > 0.02; legs.position.set(end.position.x, -H + y * (1 - q), 0); legs.scale.y = Math.max(0.02, y * q);
    },
    setNight(k) { mats[2].color.setRGB(1, 0.8, 0.52).multiplyScalar(0.5 + 1.6 * clamp(k, 0, 1)); },
    dispose() { group.traverse((o) => { o.geometry?.dispose(); }); arms.dispose(); for (const m of mats) m.dispose(); group.removeFromParent(); },
  };
  api.setNight(0); api.setOpen(0); return api;
}
export function patchLights(mat) {
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, r) => {
    prev?.call(mat, sh, r); sh.uniforms.uHome = uHome;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uHome;\nattribute float aLight;\nattribute vec4 aLitA;\nattribute vec3 aLitB;')
      .replace('#include <color_vertex>', '#include <color_vertex>\n{ float k = aLight < 0.5 ? aLitA.x : aLight < 1.5 ? aLitA.y : aLight < 2.5 ? aLitA.z : aLight < 3.5 ? aLitA.w : aLight < 4.5 ? aLitB.x : aLight < 5.5 ? aLitB.y : aLight < 6.5 ? aLitB.z : 0.05 + 1.5 * max(uHome, 0.3 * smoothstep(1.0, 2.5, aLitA.x)); vColor.rgb *= k; }');
  };
  const key = mat.customProgramCacheKey; mat.customProgramCacheKey = () => 'sr_lights_' + (key ? key.call(mat) : '');
  return mat;
}
// occupant: torso with arms and legs, and head with hair; origin at the seat (butt). Tinted per instance (shirt, skin)
export function buildOccupantGeos() {
  const T = new Soup(), H = new Soup();
  const rings = (S, st, seg, hex) => { const pts = []; for (let i = 0; i <= seg; i++) { const a = i / seg * TAU; pts.push(st.map(([y, w, d, z = 0]) => [Math.cos(a) * w, y, z + Math.sin(a) * d])); } S.grid(pts, { hex, flip: true }); };
  // torso leaning back, shoulders, trousers, arms on the wheel
  rings(T, [[0.02, 0.17, 0.12, 0.02], [0.18, 0.165, 0.115, 0.0], [0.38, 0.205, 0.12, -0.03], [0.5, 0.195, 0.1, -0.05], [0.56, 0.075, 0.065, -0.05], [0.58, 0.0, 0.0, -0.05]], 8, '#ffffff');
  for (const s of [1, -1]) {
    sTube(T, [[s * 0.09, 0.03, 0.0], [s * 0.11, 0.09, 0.4], [s * 0.1, -0.12, 0.56]], (t) => 0.078 - t * 0.02, 5, '#2c2f36');
    sTube(T, [[s * 0.2, 0.47, -0.04], [s * 0.245, 0.27, 0.1], [s * 0.175, 0.36, 0.34]], (t) => 0.052 - t * 0.016, 5, '#ffffff');
    sBox(T, s * 0.165, 0.37, 0.37, 0.05, 0.07, 0.06, '#b98a68');
  }
  rings(H, [[0.53, 0.05, 0.05, -0.04], [0.6, 0.05, 0.052, -0.03], [0.62, 0.06, 0.075, 0.0], [0.69, 0.082, 0.1, 0.0], [0.76, 0.08, 0.098, -0.005], [0.81, 0.055, 0.07, -0.01], [0.83, 0.0, 0.0, -0.01]], 8, '#ffffff');
  sBox(H, 0, 0.69, 0.103, 0.022, 0.035, 0.03, '#ffffff');
  // hair cap, open over the face
  rings(H, [[0.66, 0.074, 0.05, -0.062], [0.74, 0.092, 0.085, -0.03], [0.8, 0.075, 0.08, -0.015], [0.845, 0.0, 0.0, -0.015]], 8, '#3a2a22');
  return { torso: T.geo(), head: H.geo() };
}

// crash deformation, injected after <begin_vertex> (object space). aZone = (z, x) normalised to the
// footprint (+z front, +x left), aDmg = per-instance damage (front, rear, left, right) 0..1
// colours that the paint must not tint: for body materials without DEFORM_GLSL (the open bonnet)
export function fixedPaint(mat) {
  const prev = mat.onBeforeCompile; mat.onBeforeCompile = (sh, r) => { prev?.call(mat, sh, r); sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vFix;').replace('vec4 diffuseColor = vec4( diffuse, opacity );', 'vec4 diffuseColor = vec4( mix( diffuse, vec3( 1.0 ), step( 1.5, vFix ) ), opacity );'); sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vFix;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvFix = uv.x;'); };
  mat.customProgramCacheKey = () => 'sr_fixed_paint'; return mat;
}
export const DEFORM_GLSL = `#include <begin_vertex>
#if defined( SR_DENT_BODY ) && defined( USE_COLOR )
  if (uv.x > 1.5) vColor.rgb = color.rgb * (vColor.r < 0.0 ? -0.12 : 1.0);
#endif
{
  float dn = fract(sin(dot(position.xyz, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
  float zf = smoothstep(0.45, 1.0, aZone.x), zr = smoothstep(0.45, 1.0, -aZone.x);
  float zl = smoothstep(0.5, 1.0, aZone.y), zg = smoothstep(0.5, 1.0, -aZone.y);
  float mid = 1.0 - 0.6 * abs(aZone.x);
  float hi = smoothstep(0.35, 1.1, position.y);
  transformed.z -= aDmg.x * zf * (0.2 + 0.18 * dn);
  transformed.y -= aDmg.x * zf * hi * (0.04 + 0.08 * dn);
  transformed.x *= 1.0 + aDmg.x * zf * 0.05 * (dn - 0.3);
  transformed.z += aDmg.y * zr * (0.18 + 0.15 * dn);
  transformed.y -= aDmg.y * zr * hi * 0.06 * dn;
  transformed.x -= aDmg.z * zl * mid * (0.1 + 0.12 * dn);
  transformed.x += aDmg.w * zg * mid * (0.1 + 0.12 * dn);
  transformed.y -= (aDmg.z * zl + aDmg.w * zg) * hi * mid * 0.05 * dn;
  // local dents, one float each (vehicles.js _dent): depth 0-15, height 0-7, x and z 0-63 over the footprint
  float dw = 0.0; vec3 dn3 = vec3(0.0);
  for (int i = 0; i < 8; i++) {
    float e = i < 4 ? aDentA[i] : aDentB[i - 4];
    if (e < 1.0) continue;
    float dep = mod(e, 16.0) / 15.0; e = floor(e / 16.0);
    float hy = mod(e, 8.0) * 0.2 + 0.2; e = floor(e / 8.0);
    vec2 c = vec2(mod(e, 64.0), floor(e / 64.0)) / 31.5 - 1.0; // x, z
    vec3 q = vec3((aZone.y - c.x) * 0.95, (position.y - hy) * 0.8, (aZone.x - c.y) * 2.2);
    float R = 0.34 + 0.3 * dep, f = exp(-dot(q, q) / (R * R)) * dep;
    vec2 c5 = c * c * c * c * c; vec2 dir = -c5 / max(length(c5), 1e-3);
    transformed.xz += dir * f * (0.17 + 0.13 * dn);
    transformed.y -= f * 0.03 * dn;
    dw += f; dn3 += (vec3(-q.x, -q.y, -q.z) + (dn - 0.5) * 0.35) * f / R;
  }
  #ifdef SR_DENT_BODY
  vDent = vec4(position, dw);
  vNormal = normalize(vNormal + normalMatrix * (mat3(instanceMatrix) * dn3) * 1.5);
  #endif
}`;

