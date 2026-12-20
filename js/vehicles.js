// SOL ROJO — Puerto Palmera · vehicles module
// Procedural car models (instanced per model), arcade-sim driving physics, collisions,
// damage / fire / explosions, traffic AI on the road graph, parked cars, police helpers.
// Only depends on three + util.js. Talks to other modules through G / G.events.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp, lerp, damp, wrapAngle, smoothstep, canvasTexture, TAU } from './util.js';

// ----------------------------------------------------------------------------- constants
const GRAV = 9.81 * 1.2;
const TYPE_CAP = 56;          // instances per model
// traffic lives in a tight ring around the player (spawned out of sight: behind the camera or round a corner)
const SPAWN_MIN = 45, SPAWN_MAX = 140, DESPAWN = 180, DESPAWN_HARD = 300;
const PARK_IN = 165, PARK_OUT = 205;
const DISTRICT_DENSITY = { downtown: 1.2, deco: 1.15, mixed: 1.0, suburb: 0.72, villas: 0.6, industrial: 0.75, port: 0.7, park: 0.8, edge: 0.6 };
const DRAW_DIST = 380;

// physics / gameplay spec per type (metres, m/s, m/s²)
const SPECS = {
  compact: { top: 45, accel: 7.0, brake: 12, grip: 9.0, latAcc: 15, steer: 0.62, mass: 1050, revTop: 9, oversteer: 0.25, names: ['Gato Compacto', 'Pulga Urbana'] },
  sedan:   { top: 51, accel: 7.4, brake: 13, grip: 9.0, latAcc: 15, steer: 0.58, mass: 1400, revTop: 9, oversteer: 0.3, names: ['Corsario Sedán', 'Albatros LX'] },
  sports:  { top: 66, accel: 9.6, brake: 16, grip: 11, latAcc: 19, steer: 0.55, mass: 1300, revTop: 10, oversteer: 0.45, names: ['Relámpago GT', 'Mantarraya R'] },
  muscle:  { top: 60, accel: 9.2, brake: 13, grip: 8.0, latAcc: 16, steer: 0.55, mass: 1600, revTop: 10, oversteer: 0.9, names: ['Toro Bravo V8', 'Huracán 77'] },
  taxi:    { top: 49, accel: 7.0, brake: 13, grip: 9.0, latAcc: 15, steer: 0.58, mass: 1450, revTop: 9, oversteer: 0.3, names: ['Taxi Palmera'] },
  van:     { top: 39, accel: 5.2, brake: 10, grip: 7.5, latAcc: 11, steer: 0.55, mass: 2300, revTop: 8, oversteer: 0.15, names: ['Furgón Mulo'] },
  police:  { top: 61, accel: 9.0, brake: 15, grip: 10.5, latAcc: 17.5, steer: 0.57, mass: 1750, revTop: 10, oversteer: 0.45, names: ['Patrulla Interceptor'] },
  truck:   { top: 31, accel: 3.8, brake: 8, grip: 7.0, latAcc: 8.5, steer: 0.5, mass: 6500, revTop: 6, oversteer: 0.05, names: ['Camión Atlas'] },
  suv:     { top: 52, accel: 7.6, brake: 13, grip: 8.5, latAcc: 13.5, steer: 0.56, mass: 2200, revTop: 9, oversteer: 0.2, names: ['Jaguar SUV'] },
  bike:    { top: 58, accel: 9.5, brake: 13, grip: 9.5, latAcc: 16, steer: 0.7, mass: 260, revTop: 4, oversteer: 0.4, names: ['Moto Colibrí'] },
};
const TYPES = Object.keys(SPECS);

// pleasant paint palette (sRGB hex)
const PAINT = ['#c0392b', '#e9e5da', '#1c1e21', '#8c959a', '#c3c9cd', '#24364d', '#2e86de', '#139c8a', '#f08a24',
  '#f3df8a', '#ff7eb6', '#5fa84a', '#7d3c98', '#d35400', '#9cc7ef', '#e06c55', '#2bd1a5', '#e8c27a', '#5a2a27', '#3a4f3a'];
const PAINT_BY_TYPE = {
  sports: ['#e01e37', '#f5d000', '#ff6b1a', '#1b9cfc', '#111316', '#ffffff', '#ff4fa3', '#2de2e6', '#8be04e'],
  muscle: ['#b3122e', '#141518', '#f08a24', '#1f4e8c', '#e9e5da', '#2f6b3a', '#6d1f6b', '#f2c12e'],
  van: ['#f2f2ee', '#e9e5da', '#c3c9cd', '#24364d', '#8c959a', '#6c7a3a', '#c0392b'],
  truck: ['#f4f4f0', '#e9e5da', '#c0392b', '#2e86de', '#f2c12e'],
  suv: ['#1c1e21', '#e9e5da', '#24364d', '#8c959a', '#5a2a27', '#3a4f3a', '#c3c9cd'],
};
const SKIN = ['#f1c9a5', '#e0ac69', '#c68642', '#8d5524', '#5c3a1e', '#f5d5c0'];
const SHIRT = ['#e74c3c', '#ecf0f1', '#2980b9', '#27ae60', '#f39c12', '#8e44ad', '#2c3e50', '#16a085', '#ff7eb6', '#34495e', '#d35400', '#f1c40f'];

const TRAFFIC_WEIGHTS = [['sedan', 25], ['compact', 21], ['taxi', 10], ['van', 9], ['suv', 10], ['muscle', 7], ['sports', 6], ['truck', 6], ['bike', 4]];
const PARKED_WEIGHTS = [['sedan', 26], ['compact', 24], ['suv', 12], ['van', 8], ['muscle', 9], ['sports', 7], ['taxi', 4], ['bike', 6]];

// ----------------------------------------------------------------------------- scratch objects
const _c = new THREE.Color();
const _m = new THREE.Matrix4(), _m2 = new THREE.Matrix4(), _m3 = new THREE.Matrix4();
const _q = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YXZ');
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3(), _s = new THREE.Vector3();
const _hidden = new THREE.Matrix4().compose(new THREE.Vector3(0, -9999, 0), new THREE.Quaternion(), new THREE.Vector3(1e-4, 1e-4, 1e-4));
const _sphere = new THREE.Sphere();
const _up = new THREE.Vector3(0, 1, 0), _zAxis = new THREE.Vector3(0, 0, 1);

function hash01(n) { // deterministic 0..1 from an integer
  let t = (n * 2654435761 + 0x9e3779b9) >>> 0;
  t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
function pickWeighted(list, r) {
  let tot = 0; for (const [, w] of list) tot += w;
  let x = r * tot;
  for (const [k, w] of list) { x -= w; if (x <= 0) return k; }
  return list[0][0];
}

// ----------------------------------------------------------------------------- geometry helpers
// every part geometry: non-indexed, attributes position/normal/color (+uv for textured parts)
function prepColor(g, hex) {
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
function merged(list) {
  if (!list.length) return null;
  const g = mergeGeometries(list, false);
  g.computeBoundingSphere();
  return g;
}
const rotM = (rx, ry, rz) => _m.makeRotationFromEuler(_e.set(rx, ry, rz, 'YXZ'));
function addBox(arr, cx, cy, cz, sx, sy, sz, hex, rx = 0, ry = 0, rz = 0) {
  const g = new THREE.BoxGeometry(sx, sy, sz);
  if (rx || ry || rz) g.applyMatrix4(rotM(rx, ry, rz));
  g.translate(cx, cy, cz);
  arr.push(prepColor(g, hex));
}
function addCyl(arr, cx, cy, cz, r0, r1, len, seg, hex, rx = 0, ry = 0, rz = 0) {
  const g = new THREE.CylinderGeometry(r0, r1, len, seg);
  if (rx || ry || rz) g.applyMatrix4(rotM(rx, ry, rz));
  g.translate(cx, cy, cz);
  arr.push(prepColor(g, hex));
}
function addSphere(arr, cx, cy, cz, r, hex, sx = 1, sy = 1, sz = 1, detail = 1) {
  const g = new THREE.IcosahedronGeometry(r, detail);
  g.scale(sx, sy, sz); g.translate(cx, cy, cz);
  arr.push(prepColor(g, hex));
}
// thin box from p0 to p1 (th = thickness across, tw = width across)
function addBeam(arr, x0, y0, z0, x1, y1, z1, tw, th, hex) {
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
function addDecal(arr, cx, cy, cz, w, h, side, rect) {
  const g = new THREE.PlaneGeometry(w, h);
  if (side === 'L') g.rotateY(Math.PI / 2);
  else if (side === 'R') g.rotateY(-Math.PI / 2);
  else if (side === 'B') g.rotateY(Math.PI);
  else if (side === 'U') g.rotateX(-Math.PI / 2);
  g.translate(cx, cy, cz);
  arr.push(prepUV(g, rect));
}
// extrude a side profile (shape x = car z, shape y = car y) across the car width
function extrudeSide(shape, width, bevel, curveSegments = 8) {
  const depth = Math.max(0.02, width - 2 * bevel);
  const g = new THREE.ExtrudeGeometry(shape, {
    depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel * 0.8, bevelOffset: 0, bevelSegments: 2, curveSegments,
  });
  g.translate(0, 0, -depth / 2);
  g.rotateY(-Math.PI / 2);
  return g;
}
function remapX(g, fn) { // fn(x, y, z) -> scale for x
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) * fn(p.getX(i), p.getY(i), p.getZ(i)));
  p.needsUpdate = true;
  g.deleteAttribute('normal');
  g.computeVertexNormals();
  return g;
}
// z of the body surface at height y on the front (front=true) or rear outline
function faceZ(top, y, front) {
  let best = front ? -Infinity : Infinity;
  for (let i = 0; i < top.length - 1; i++) {
    const a = top[i], b = top[i + 1];
    if (front ? (a[0] < 0 && b[0] < 0) : (a[0] > 0 && b[0] > 0)) continue;
    const y0 = Math.min(a[1], b[1]), y1 = Math.max(a[1], b[1]);
    if (y < y0 || y > y1 || y1 - y0 < 1e-5) continue;
    const t = (y - a[1]) / (b[1] - a[1]);
    const z = a[0] + (b[0] - a[0]) * t;
    best = front ? Math.max(best, z) : Math.min(best, z);
  }
  if (!isFinite(best)) best = front ? top[0][0] : top[top.length - 1][0];
  return best;
}
// y of the top outline at z (highest)
function topY(top, z) {
  let best = 0;
  for (let i = 0; i < top.length - 1; i++) {
    const a = top[i], b = top[i + 1];
    const z0 = Math.min(a[0], b[0]), z1 = Math.max(a[0], b[0]);
    if (z < z0 || z > z1 || z1 - z0 < 1e-5) continue;
    const t = (z - a[0]) / (b[0] - a[0]);
    best = Math.max(best, a[1] + (b[1] - a[1]) * t);
  }
  return best;
}

// ----------------------------------------------------------------------------- canvas textures
function makeDecalAtlas() {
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
    c.fillStyle = '#f4f1e6'; c.fillRect(520, 344, 496, 80);
    c.strokeStyle = '#1d3b6e'; c.lineWidth = 6; c.strokeRect(524, 348, 488, 72);
    c.fillStyle = '#1d3b6e'; c.fillRect(524, 348, 50, 72);
    c.fillStyle = '#1b1b1b'; c.font = font(50); c.fillText('PP·305·SR', 790, 386);
    // POLLO LOCO LOCO van side (432..640)
    c.fillStyle = '#ffffff'; c.fillRect(0, 432, 1024, 208);
    c.fillStyle = '#e63946'; c.beginPath(); c.moveTo(0, 600); c.bezierCurveTo(300, 540, 700, 660, 1024, 580); c.lineTo(1024, 640); c.lineTo(0, 640); c.fill();
    c.fillStyle = '#f4a261'; c.beginPath(); c.arc(130, 520, 70, 0, TAU); c.fill();
    c.fillStyle = '#e63946'; c.beginPath(); c.moveTo(105, 455); c.lineTo(120, 430 + 12); c.lineTo(135, 455); c.lineTo(150, 440); c.lineTo(160, 465); c.fill();
    c.fillStyle = '#1b1b1b'; c.beginPath(); c.arc(150, 505, 9, 0, TAU); c.fill();
    c.fillStyle = '#ffb703'; c.beginPath(); c.moveTo(195, 515); c.lineTo(230, 528); c.lineTo(195, 540); c.fill();
    c.fillStyle = '#e63946'; c.font = font(84); c.textAlign = 'left'; c.fillText('POLLO LOCO LOCO', 230, 505);
    c.fillStyle = '#264653'; c.font = font(34, 700); c.fillText('¡Te lo llevamos volando! · 555-0147', 240, 570);
    // MANGO COLA truck band (640..832)
    g = c.createLinearGradient(0, 640, 1024, 832); g.addColorStop(0, '#ff9f1c'); g.addColorStop(1, '#ff4d6d');
    c.fillStyle = g; c.fillRect(0, 640, 1024, 192);
    c.fillStyle = 'rgba(255,255,255,0.18)'; for (let i = 0; i < 9; i++) { c.beginPath(); c.arc(80 + i * 120, 760 - (i % 3) * 30, 40 + (i % 4) * 12, 0, TAU); c.fill(); }
    c.fillStyle = '#2b9348'; c.beginPath(); c.ellipse(120, 720, 26, 52, 0.6, 0, TAU); c.fill();
    c.fillStyle = '#ffd166'; c.beginPath(); c.arc(105, 760, 46, 0, TAU); c.fill();
    c.fillStyle = '#ffffff'; c.font = font(104); c.fillText('MANGO COLA', 190, 735);
    c.font = font(34, 700); c.fillStyle = '#fff3d6'; c.fillText('Refresca la calle · Sabor tropical', 196, 800);
    // CERVEZA FARO truck band (832..1024)
    c.fillStyle = '#0d3b66'; c.fillRect(0, 832, 1024, 192);
    c.fillStyle = '#f4d35e'; c.fillRect(0, 840, 1024, 8); c.fillRect(0, 1008, 1024, 8);
    c.fillStyle = '#f4d35e'; c.beginPath(); c.moveTo(70, 990); c.lineTo(100, 880); c.lineTo(130, 990); c.fill();
    c.fillStyle = '#ee964b'; c.fillRect(88, 868, 24, 18);
    c.fillStyle = 'rgba(244,211,94,0.25)'; c.beginPath(); c.moveTo(100, 877); c.lineTo(260, 850); c.lineTo(260, 905); c.fill();
    c.fillStyle = '#faf0ca'; c.font = font(100); c.fillText('CERVEZA FARO', 180, 925);
    c.font = font(32, 700); c.fillStyle = '#f4d35e'; c.fillText('La luz de Puerto Palmera desde 1952', 186, 985);
  }, { mipmaps: true });
}
const R_POLICE = [0, 8 / 1024, 1, 120 / 1024];
const R_SPECIAL = [0, 136 / 1024, 1, 248 / 1024];
const R_TAXI = [0, 258 / 1024, 1, 334 / 1024];
const R_SIGN = [0, 336 / 1024, 0.5, 432 / 1024];
const R_PLATE = [520 / 1024, 344 / 1024, 1016 / 1024, 424 / 1024];
const R_POLLO = [0, 432 / 1024, 1, 640 / 1024];
const R_MANGO = [0, 640 / 1024, 1, 832 / 1024];
const R_FARO = [0, 832 / 1024, 1, 1024 / 1024];

function makeEnvTexture() {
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
function makePuffTexture(soft) {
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
function makeRadialTexture(inner, outer, sx = 1) {
  return canvasTexture(128, 128, (c, W, H) => {
    c.save(); c.translate(64, 64); c.scale(sx, 1);
    const g = c.createRadialGradient(0, 0, 0, 0, 0, 64);
    g.addColorStop(0, inner); g.addColorStop(0.5, inner.replace(/[\d.]+\)$/, (m) => (parseFloat(m) * 0.45).toFixed(3) + ')')); g.addColorStop(1, outer);
    c.fillStyle = g; c.fillRect(-64 / sx, -64, 128 / sx, 128);
    c.restore();
  }, { mipmaps: true });
}

// ----------------------------------------------------------------------------- model building
// A model = merged geometries per part + metadata (wheels, seats, lights, dims).
// parts: body (paint), glass, trim (vertex coloured), head, tail, rev (unlit lights), decal, sign, sirenR, sirenB
const TRIM = '#141518', CHROME = '#cfd4d8', GREY = '#3b3e43', PLASTIC = '#202226', INTERIOR = '#2a2622', SEATC = '#3a332d';
const PLATEC = '#e9e4d2';

function newParts() { return { body: [], glass: [], trim: [], head: [], tail: [], rev: [], decal: [], sign: [], sirenR: [], sirenB: [] }; }

// Generic road car (compact, sedan, sports, muscle, taxi, police, suv)
function buildCar(cfg) {
  const P = newParts();
  const { L, W, clr, wr, ww, wb } = cfg;
  const ax = cfg.ax || 0;
  const bevel = cfg.bevel ?? 0.06;
  const top = cfg.top;
  const cab = cfg.cabin;
  const belt = cab.A[1];
  const zF = ax + wb / 2, zR = ax - wb / 2;
  const archR = wr + (cfg.arch || 0.07) + bevel * 0.8;

  // --- lower body: side profile with wheel arches
  const sh = new THREE.Shape();
  const last = top[top.length - 1];
  sh.moveTo(last[0], clr);
  for (const c of [zR, zF]) {
    sh.lineTo(c - archR, clr);
    sh.absarc(c, wr + 0.02, archR, Math.PI, 0, true);
    sh.lineTo(c + archR, clr);
  }
  sh.lineTo(top[0][0], clr);
  for (const p of top) sh.lineTo(p[0], p[1]);
  const tap = cfg.taper || {};
  const nose = tap.nose ?? 0.08, noseLen = tap.noseLen ?? 0.9, tail = tap.tail ?? 0.05, tailLen = tap.tailLen ?? 0.6, topR = tap.top ?? 0.07;
  const bodyScale = (x, y, z) => {
    let f = 1 - nose * smoothstep(L / 2 - noseLen, L / 2, z) - tail * smoothstep(-L / 2 + tailLen, -L / 2, z);
    f *= 1 - topR * smoothstep(belt - 0.3, belt + 0.02, y);
    return f;
  };
  const halfW = (z, y) => (W / 2) * bodyScale(0, y, z);
  P.body.push(prepColor(remapX(extrudeSide(sh, W, bevel), bodyScale), '#ffffff'));

  // --- greenhouse (glass) with tumblehome
  const A = cab.A, B = cab.B, C = cab.C, D = cab.D;
  const cw0 = cab.w0 * W, cw1 = cab.w1 * W;
  const gs = new THREE.Shape();
  gs.moveTo(D[0], D[1] - 0.06); gs.lineTo(A[0], A[1] - 0.06); gs.lineTo(B[0], B[1]); gs.lineTo(C[0], C[1]); gs.closePath();
  const yRoof = Math.max(B[1], C[1]);
  const cabScale = (x, y) => lerp(1, cw1 / cw0, smoothstep(belt - 0.06, yRoof, y));
  P.glass.push(prepColor(remapX(extrudeSide(gs, cw0, 0.025), cabScale), '#ffffff'));
  const cabHalf = (y) => (cw0 / 2) * cabScale(0, y);
  // roof skin (paint) slightly above the glass roof
  const rs = new THREE.Shape();
  const rB = [lerp(B[0], C[0], 0.04), B[1]], rC = [lerp(C[0], B[0], 0.04), C[1]];
  rs.moveTo(rC[0], rC[1] - 0.04); rs.lineTo(rB[0], rB[1] - 0.04); rs.lineTo(rB[0] - 0.02, rB[1] + 0.035); rs.lineTo(rC[0] + 0.02, rC[1] + 0.035); rs.closePath();
  P.body.push(prepColor(extrudeSide(rs, cw1 + 0.05, 0.02, 2), '#ffffff'));
  // pillars (A, B, C) in paint
  const pillar = (z0, y0, z1, y1, t = 0.075) => {
    for (const s of [1, -1]) addBeam(P.body, s * (cabHalf(y0) + 0.008), y0, z0, s * (cabHalf(y1) + 0.008), y1, z1, 0.05, t, '#ffffff');
  };
  pillar(A[0], A[1] - 0.04, B[0], B[1] - 0.01, 0.09);
  pillar(D[0], D[1] - 0.04, C[0], C[1] - 0.01, cfg.cPillar || 0.16);
  if (!cfg.noBPillar) {
    const bz = lerp(B[0], C[0], cfg.bPos ?? 0.45);
    pillar(bz + (A[0] - B[0]) * 0.08, belt - 0.03, bz, yRoof - 0.01, 0.08);
  }
  // window frame strip along the belt line (chrome/black)
  for (const s of [1, -1]) addBeam(P.trim, s * (cabHalf(belt) + 0.012), belt - 0.035, A[0] - 0.05, s * (cabHalf(belt) + 0.012), D[1] - 0.035, D[0] + 0.05, 0.02, 0.025, cfg.chromeBelt ? CHROME : TRIM);

  // --- interior: dashboard, seats, wheel
  const ih = belt;
  addBox(P.trim, 0, ih - 0.08, A[0] - 0.22, cw0 * 0.9, 0.16, 0.42, INTERIOR);
  const seatZ = cfg.seat[2], seatY = cfg.seat[1], seatX = cfg.seat[0];
  for (const s of [1, -1]) {
    addBox(P.trim, s * seatX, seatY - 0.06, seatZ - 0.02, 0.46, 0.13, 0.5, SEATC);
    addBox(P.trim, s * seatX, seatY + 0.28, seatZ - 0.3, 0.46, 0.62, 0.12, SEATC, -0.18, 0, 0);
  }
  if (cfg.rearSeat) addBox(P.trim, 0, cfg.rearSeat[1], cfg.rearSeat[0], cw0 * 0.86, 0.5, 0.14, SEATC, -0.15, 0, 0);
  { // steering wheel
    const g = new THREE.TorusGeometry(0.17, 0.025, 6, 14);
    g.rotateX(-0.35); g.translate(seatX, ih + 0.02, A[0] - 0.5);
    P.trim.push(prepColor(g, '#111111'));
  }

  // --- front & rear details
  const fz = (y) => faceZ(top, y, true) + bevel * 0.8;
  const rz = (y) => faceZ(top, y, false) - bevel * 0.8;
  const H = cfg.head;
  {
    const z = fz(H.y), x = halfW(z - 0.1, H.y) - H.inset - H.w / 2;
    for (const s of [1, -1]) {
      addBox(P.head, s * x, H.y, z - 0.03, H.w, H.h, 0.1, '#fff4d6', H.rx || 0, 0, 0);
      addBox(P.trim, s * x, H.y, z - 0.05, H.w + 0.04, H.h + 0.04, 0.1, '#0d0e10', H.rx || 0, 0, 0);
      if (H.twin) addBox(P.head, s * (x - H.w * 1.05), H.y, z - 0.035, H.w * 0.8, H.h * 0.9, 0.1, '#fff4d6');
      // amber indicator
      addBox(P.trim, s * (x + H.w / 2 + 0.05), H.y - H.h * 0.1, z - 0.05, 0.07, H.h * 0.7, 0.08, '#ffab2e');
    }
    // grille
    const gy = cfg.grille?.y ?? H.y - 0.02, gh = cfg.grille?.h ?? 0.14, gw = cfg.grille?.w ?? (x * 2 - H.w - 0.1);
    if (gw > 0.1) addBox(P.trim, 0, gy, fz(gy) - 0.04, gw, gh, 0.08, cfg.grille?.col || '#0b0c0e');
    if (cfg.grille?.chrome) addBox(P.trim, 0, gy + gh / 2 + 0.015, fz(gy + gh / 2) - 0.03, gw + 0.04, 0.025, 0.08, CHROME);
  }
  const T = cfg.tail;
  {
    const z = rz(T.y), x = halfW(z + 0.1, T.y) - T.inset - T.w / 2;
    for (const s of [1, -1]) {
      addBox(P.tail, s * x, T.y, z + 0.03, T.w, T.h, 0.1, '#ff2a1a');
      addBox(P.rev, s * (x - T.w / 2 + 0.07), T.y - T.h * 0.05, z + 0.035, 0.1, T.h * 0.6, 0.1, '#ffffff');
    }
    if (T.bar) addBox(P.tail, 0, T.y, z + 0.025, x * 2 - T.w, T.h * 0.35, 0.08, '#ff2a1a');
  }
  // bumpers
  const by = clr + 0.16;
  { const z = fz(by), hw = halfW(z - 0.1, by); addBox(P.trim, 0, by, z - 0.02, hw * 2 - 0.02, 0.24, 0.2, cfg.bumperCol || PLASTIC); }
  { const z = rz(by), hw = halfW(z + 0.1, by); addBox(P.trim, 0, by, z + 0.02, hw * 2 - 0.02, 0.24, 0.2, cfg.bumperCol || PLASTIC); }
  // plates
  addDecal(P.decal, 0, by + 0.02, fz(by) + 0.085, 0.42, 0.11, 'F', R_PLATE);
  addDecal(P.decal, 0, T.y - 0.17, rz(T.y - 0.17) - 0.02, 0.42, 0.11, 'B', R_PLATE);
  // mirrors
  for (const s of [1, -1]) {
    const mz = A[0] - 0.18, my = belt + 0.08;
    addBox(P.body, s * (cabHalf(belt) + 0.13), my, mz, 0.16, 0.1, 0.07, '#ffffff', 0, s * 0.15, 0);
    addBox(P.trim, s * (cabHalf(belt) + 0.06), my - 0.03, mz + 0.02, 0.1, 0.04, 0.04, TRIM);
  }
  // door seams + handles on both sides
  const sideX = W / 2 + 0.004;
  const doorsZ = cfg.doors || [lerp(A[0], B[0], 0.4), lerp(B[0], C[0], cfg.bPos ?? 0.45), cfg.fourDoor ? lerp(C[0], D[0], 0.5) : null];
  for (const s of [1, -1]) {
    for (const dz of doorsZ) if (dz !== null && dz !== undefined) addBox(P.trim, s * sideX, (clr + 0.12 + belt - 0.06) / 2, dz, 0.01, belt - 0.06 - clr - 0.12, 0.012, '#0a0a0a');
    const hz = lerp(doorsZ[1], doorsZ[0], 0.18);
    addBox(P.trim, s * (sideX + 0.008), belt - 0.16, hz, 0.02, 0.035, 0.14, CHROME);
    if (cfg.fourDoor && doorsZ[2] !== null) addBox(P.trim, s * (sideX + 0.008), belt - 0.16, lerp(doorsZ[2], doorsZ[1], 0.18), 0.02, 0.035, 0.12, CHROME);
    // side skirt
    addBox(P.trim, s * (W / 2 - 0.03), clr + 0.04, ax, 0.06, 0.08, wb - archR * 2 - 0.05, PLASTIC);
  }
  // exhaust
  for (const s of cfg.dualExhaust ? [1, -1] : [-1]) addCyl(P.trim, s * W * 0.28, clr + 0.07, rz(clr + 0.1) + 0.06, 0.045, 0.045, 0.22, 8, CHROME, Math.PI / 2, 0, 0);
  // underbody (dark plate so the car never looks hollow from low angles)
  addBox(P.trim, 0, clr + 0.02, ax, W * 0.9, 0.04, L * 0.8, '#0c0c0c');

  // --- extras
  if (cfg.spoiler) {
    const s = cfg.spoiler;
    addBox(P.body, 0, s.y, s.z, W * 0.92, 0.05, 0.34, '#ffffff', 0.06, 0, 0);
    for (const k of [1, -1]) {
      addBox(P.trim, k * W * 0.32, (s.y + topY(top, s.z)) / 2, s.z + 0.04, 0.05, s.y - topY(top, s.z), 0.12, TRIM);
      addBox(P.body, k * W * 0.46, s.y + 0.06, s.z, 0.03, 0.16, 0.36, '#ffffff');
    }
  }
  if (cfg.duck) addBeam(P.body, -W * 0.42, cfg.duck.y, cfg.duck.z, W * 0.42, cfg.duck.y, cfg.duck.z, 0.12, 0.07, '#ffffff');
  if (cfg.scoop) {
    const sy = topY(top, cfg.scoop.z);
    addBox(P.body, 0, sy + 0.06, cfg.scoop.z, 0.62, 0.12, 0.7, '#ffffff', -0.06, 0, 0);
    addBox(P.trim, 0, sy + 0.08, cfg.scoop.z + 0.36, 0.5, 0.07, 0.03, '#050505');
  }
  if (cfg.stripes) {
    // twin racing stripes: hood, roof and rear deck
    const hoodA = top[2], deckE = top[top.length - 3];
    for (const k of [1, -1]) {
      addBeam(P.trim, k * 0.17, hoodA[1] + 0.012, hoodA[0] - 0.05, k * 0.17, A[1] + 0.012, A[0], 0.16, 0.012, cfg.stripes);
      addBeam(P.trim, k * 0.17, C[1] + 0.05, C[0] + 0.02, k * 0.17, B[1] + 0.05, B[0] - 0.02, 0.16, 0.012, cfg.stripes);
      addBeam(P.trim, k * 0.17, D[1] + 0.012, D[0], k * 0.17, deckE[1] + 0.012, deckE[0] + 0.05, 0.16, 0.012, cfg.stripes);
    }
  }
  if (cfg.intakes) for (const s of [1, -1]) addBox(P.trim, s * (W / 2 - 0.01), 0.55, zR + archR + 0.35, 0.05, 0.22, 0.6, '#08090a', 0, s * 0.12, 0);
  if (cfg.roofRails) for (const s of [1, -1]) addBeam(P.trim, s * (cw1 / 2 - 0.08), yRoof + 0.07, B[0] - 0.05, s * (cw1 / 2 - 0.08), yRoof + 0.07, C[0] + 0.08, 0.04, 0.05, '#2b2d31');
  if (cfg.pushbar) {
    const z = fz(by) + 0.12;
    for (const s of [1, -1]) addBox(P.trim, s * 0.3, by + 0.18, z, 0.07, 0.5, 0.07, '#0b0b0b');
    addBox(P.trim, 0, by + 0.38, z + 0.02, 0.75, 0.06, 0.06, '#0b0b0b'); addBox(P.trim, 0, by + 0.05, z + 0.02, 0.85, 0.08, 0.07, '#0b0b0b');
  }
  if (cfg.lightbar) {
    const ly = yRoof + 0.05, lz = lerp(B[0], C[0], 0.4);
    addBox(P.trim, 0, ly + 0.03, lz, cw1 * 0.95, 0.06, 0.3, '#151515');
    addBox(P.sirenR, cw1 * 0.24, ly + 0.11, lz, cw1 * 0.44, 0.1, 0.24, '#ff2020');
    addBox(P.sirenB, -cw1 * 0.24, ly + 0.11, lz, cw1 * 0.44, 0.1, 0.24, '#2060ff');
    addBox(P.trim, 0, ly + 0.11, lz, 0.08, 0.11, 0.25, '#dddddd');
    // grille flashers
    const z = fz(H.y - 0.04) - 0.01;
    addBox(P.sirenR, 0.12, H.y - 0.06, z, 0.12, 0.05, 0.06, '#ff2020');
    addBox(P.sirenB, -0.12, H.y - 0.06, z, 0.12, 0.05, 0.06, '#2060ff');
    // spotlight on the A pillar
    addCyl(P.trim, cabHalf(belt) + 0.1, belt + 0.12, A[0] - 0.12, 0.06, 0.06, 0.12, 8, CHROME, Math.PI / 2, 0, 0);
  }
  if (cfg.antenna) addBeam(P.trim, -W * 0.3, topY(top, -L / 2 + 0.6), -L / 2 + 0.6, -W * 0.3, topY(top, -L / 2 + 0.6) + 0.7, -L / 2 + 0.68, 0.012, 0.012, '#111111');

  // livery decals on the doors
  if (cfg.livery) {
    const ly = clr + 0.13 + (belt - 0.1 - clr - 0.13) * 0.5, lh = (belt - 0.12) - (clr + 0.16);
    const lzc = lerp(A[0], D[0], 0.5), lw = Math.min(L * 0.62, (A[0] - D[0]) + 0.5);
    addDecal(P.decal, W / 2 + 0.012, ly, lzc, lw, lh * 0.62, 'L', cfg.livery);
    addDecal(P.decal, -W / 2 - 0.012, ly, lzc, lw, lh * 0.62, 'R', cfg.livery);
  }
  if (cfg.taxiSign) {
    const ly = yRoof + 0.04, lz = lerp(B[0], C[0], 0.45);
    addBox(P.trim, 0, ly + 0.02, lz, 0.62, 0.04, 0.3, '#151515');
    addBox(P.trim, 0, ly + 0.14, lz, 0.6, 0.2, 0.16, '#f2b705');
    addDecal(P.sign, 0, ly + 0.14, lz + 0.081, 0.58, 0.19, 'F', R_SIGN);
    addDecal(P.sign, 0, ly + 0.14, lz - 0.081, 0.58, 0.19, 'B', R_SIGN);
  }

  // --- metadata
  const wx = W / 2 - ww / 2 - (cfg.track || 0.03);
  return {
    parts: P, L, W, H: yRoof + (cfg.lightbar ? 0.2 : 0),
    wheels: [
      { x: wx, z: zF, r: wr, w: ww, steer: true, rear: false },
      { x: -wx, z: zF, r: wr, w: ww, steer: true, rear: false },
      { x: wx, z: zR, r: wr, w: ww * (cfg.rearWide || 1), steer: false, rear: true },
      { x: -wx, z: zR, r: wr, w: ww * (cfg.rearWide || 1), steer: false, rear: true },
    ],
    seat: { x: seatX, y: seatY, z: seatZ },
    pass: cfg.pass || { x: -seatX, y: seatY, z: seatZ },
    rearPass: cfg.rearSeat ? { x: -seatX, y: cfg.rearSeat[1] - 0.2, z: cfg.rearSeat[0] + 0.25 } : null,
    headPos: { y: H.y, z: fz(H.y), x: halfW(fz(H.y) - 0.1, H.y) - H.inset - H.w / 2 },
    tailPos: { y: T.y, z: rz(T.y), x: halfW(rz(T.y) + 0.1, T.y) - T.inset - T.w / 2 },
    engine: { z: lerp(A[0], fz(0.6), 0.5), y: topY(top, lerp(A[0], fz(0.6), 0.5)) },
    indF: { x: halfW(fz(H.y) - 0.1, H.y) - H.inset + 0.05, y: H.y - H.h * 0.1, z: fz(H.y) - 0.02 },
    indR: { x: Math.max(0.2, halfW(rz(T.y) + 0.1, T.y) - T.inset - T.w - 0.07), y: T.y, z: rz(T.y) + 0.035 },
    wb, rimColor: cfg.rimColor || '#c8cdd2', occScale: cfg.occScale || 1,
  };
}

const CAR_CFG = {
  compact: {
    L: 3.85, W: 1.74, clr: 0.22, wr: 0.31, ww: 0.2, wb: 2.42, ax: 0.03,
    top: [[1.9, 0.3], [1.95, 0.55], [1.85, 0.74], [1.05, 0.86], [-1.72, 0.94], [-1.9, 0.92], [-1.94, 0.6], [-1.9, 0.3]],
    cabin: { A: [1.02, 0.86], B: [0.26, 1.45], C: [-1.5, 1.47], D: [-1.86, 0.95], w0: 0.9, w1: 0.76 },
    taper: { nose: 0.1, noseLen: 0.8, tail: 0.04 },
    head: { y: 0.66, h: 0.13, w: 0.34, inset: 0.1 }, tail: { y: 0.82, h: 0.22, w: 0.16, inset: 0.05 },
    seat: [0.36, 0.42, -0.25], rearSeat: [-1.15, 0.62], cPillar: 0.2, rimColor: '#b9bfc5',
  },
  sedan: {
    L: 4.7, W: 1.86, clr: 0.24, wr: 0.34, ww: 0.23, wb: 2.78, ax: 0.05,
    top: [[2.33, 0.3], [2.38, 0.55], [2.3, 0.74], [1.25, 0.9], [-1.45, 0.94], [-2.25, 0.92], [-2.36, 0.72], [-2.32, 0.3]],
    cabin: { A: [1.22, 0.9], B: [0.32, 1.42], C: [-0.8, 1.44], D: [-1.5, 0.95], w0: 0.9, w1: 0.74 },
    head: { y: 0.64, h: 0.12, w: 0.42, inset: 0.12 }, tail: { y: 0.77, h: 0.14, w: 0.44, inset: 0.07 },
    seat: [0.4, 0.42, -0.15], rearSeat: [-0.95, 0.62], fourDoor: true, chromeBelt: true, antenna: true,
    grille: { chrome: true },
  },
  taxi: {
    L: 4.75, W: 1.88, clr: 0.24, wr: 0.34, ww: 0.23, wb: 2.8, ax: 0.05,
    top: [[2.35, 0.3], [2.4, 0.55], [2.32, 0.74], [1.25, 0.9], [-1.45, 0.94], [-2.27, 0.92], [-2.38, 0.72], [-2.34, 0.3]],
    cabin: { A: [1.22, 0.9], B: [0.32, 1.42], C: [-0.8, 1.44], D: [-1.5, 0.95], w0: 0.9, w1: 0.74 },
    head: { y: 0.64, h: 0.12, w: 0.42, inset: 0.12 }, tail: { y: 0.77, h: 0.14, w: 0.44, inset: 0.07 },
    seat: [0.4, 0.42, -0.15], rearSeat: [-0.95, 0.62], fourDoor: true, taxiSign: true, livery: R_TAXI, grille: { chrome: true },
  },
  sports: {
    L: 4.5, W: 2.0, clr: 0.15, wr: 0.35, ww: 0.28, wb: 2.66, ax: -0.05, bevel: 0.07, arch: 0.05,
    top: [[2.25, 0.24], [2.3, 0.38], [2.17, 0.5], [1.2, 0.72], [-1.3, 0.86], [-2.05, 0.9], [-2.25, 0.8], [-2.26, 0.3]],
    cabin: { A: [1.08, 0.74], B: [0.05, 1.14], C: [-0.72, 1.15], D: [-1.72, 0.88], w0: 0.82, w1: 0.62 },
    taper: { nose: 0.14, noseLen: 1.2, tail: 0.04, top: 0.09 },
    head: { y: 0.47, h: 0.06, w: 0.5, inset: 0.12, rx: -0.3 }, tail: { y: 0.8, h: 0.06, w: 0.5, inset: 0.06, bar: true },
    seat: [0.4, 0.2, -0.38], noBPillar: true, spoiler: { y: 1.08, z: -1.95 }, intakes: true, dualExhaust: true,
    grille: { y: 0.3, h: 0.1, w: 1.1 }, rimColor: '#2a2c30', rearWide: 1.15, occScale: 0.92,
  },
  muscle: {
    L: 4.9, W: 1.96, clr: 0.22, wr: 0.36, ww: 0.29, wb: 2.86, ax: 0.1,
    top: [[2.43, 0.3], [2.47, 0.58], [2.41, 0.8], [0.95, 0.92], [-1.55, 0.95], [-2.3, 0.95], [-2.46, 0.78], [-2.43, 0.3]],
    cabin: { A: [0.92, 0.92], B: [0.05, 1.31], C: [-0.62, 1.32], D: [-1.95, 0.96], w0: 0.86, w1: 0.7 },
    taper: { nose: 0.05, noseLen: 0.6, tail: 0.03, top: 0.05 },
    head: { y: 0.66, h: 0.15, w: 0.2, inset: 0.14, twin: true }, tail: { y: 0.8, h: 0.12, w: 0.56, inset: 0.08 },
    seat: [0.4, 0.38, -0.3], noBPillar: true, scoop: { z: 1.6 }, stripes: '#f4f4f0', duck: { y: 1.0, z: -2.28 }, dualExhaust: true,
    grille: { h: 0.18, chrome: true }, rimColor: '#d9dde1', cPillar: 0.22,
  },
  police: {
    L: 4.95, W: 1.95, clr: 0.24, wr: 0.35, ww: 0.25, wb: 2.9, ax: 0.08,
    top: [[2.45, 0.3], [2.5, 0.56], [2.42, 0.76], [1.32, 0.92], [-1.5, 0.96], [-2.35, 0.94], [-2.47, 0.74], [-2.44, 0.3]],
    cabin: { A: [1.28, 0.92], B: [0.36, 1.44], C: [-0.86, 1.46], D: [-1.55, 0.97], w0: 0.9, w1: 0.74 },
    head: { y: 0.65, h: 0.11, w: 0.42, inset: 0.12 }, tail: { y: 0.79, h: 0.13, w: 0.46, inset: 0.07 },
    seat: [0.4, 0.42, -0.15], rearSeat: [-1.0, 0.62], fourDoor: true, livery: R_POLICE, lightbar: true, pushbar: true, antenna: true,
    rimColor: '#9aa1a8',
  },
  suv: {
    L: 4.85, W: 2.0, clr: 0.32, wr: 0.4, ww: 0.27, wb: 2.86, ax: 0.05, arch: 0.09,
    top: [[2.4, 0.4], [2.45, 0.72], [2.32, 1.0], [1.35, 1.12], [-2.25, 1.18], [-2.42, 1.12], [-2.46, 0.4]],
    cabin: { A: [1.32, 1.12], B: [0.55, 1.8], C: [-2.12, 1.82], D: [-2.38, 1.2], w0: 0.92, w1: 0.84 },
    taper: { nose: 0.06, noseLen: 0.7, tail: 0.02, top: 0.05 },
    head: { y: 0.92, h: 0.13, w: 0.4, inset: 0.12 }, tail: { y: 1.05, h: 0.22, w: 0.2, inset: 0.05 },
    seat: [0.42, 0.72, 0.0], rearSeat: [-0.9, 0.95], fourDoor: true, roofRails: true, cPillar: 0.18, bPos: 0.33,
    grille: { h: 0.22, chrome: true }, bumperCol: '#2a2c30', rimColor: '#7d8389',
  },
};
CAR_CFG.suv_police = Object.assign({}, CAR_CFG.suv, { lightbar: true, pushbar: true, livery: R_SPECIAL, rimColor: '#1d1f22', roofRails: false, antenna: true });

// Box van (tall body, glass as panels)
function buildVan(decal) {
  const P = newParts();
  const L = 5.2, W = 2.02, clr = 0.28, wr = 0.36, ww = 0.25, wb = 3.25, ax = 0.15, bevel = 0.07;
  const zF = ax + wb / 2, zR = ax - wb / 2, archR = wr + 0.07 + bevel * 0.8;
  const top = [[2.55, 0.32], [2.6, 0.7], [2.5, 1.02], [1.95, 1.18], [1.3, 2.14], [1.1, 2.24], [-2.5, 2.26], [-2.6, 2.16], [-2.62, 0.32]];
  const sh = new THREE.Shape();
  sh.moveTo(top[top.length - 1][0], clr);
  for (const c of [zR, zF]) { sh.lineTo(c - archR, clr); sh.absarc(c, wr + 0.02, archR, Math.PI, 0, true); sh.lineTo(c + archR, clr); }
  sh.lineTo(top[0][0], clr);
  for (const p of top) sh.lineTo(p[0], p[1]);
  const sc = (x, y, z) => (1 - 0.06 * smoothstep(1.6, 2.6, z)) * (1 - 0.06 * smoothstep(1.7, 2.3, y));
  P.body.push(prepColor(remapX(extrudeSide(sh, W, bevel), sc), '#ffffff'));
  const hw = (z, y) => W / 2 * sc(0, y, z);
  // windscreen panel along the slope
  {
    const a = [1.93, 1.24], b = [1.33, 2.08];
    const len = Math.hypot(a[0] - b[0], a[1] - b[1]);
    const g = new THREE.BoxGeometry(W * 0.84, len, 0.04);
    g.rotateX(-Math.atan2(a[0] - b[0], b[1] - a[1]));
    g.translate(0, (a[1] + b[1]) / 2, (a[0] + b[0]) / 2 + 0.045);
    P.glass.push(prepColor(g, '#ffffff'));
  }
  for (const s of [1, -1]) {
    // cab side windows
    addBox(P.glass, s * (hw(1.2, 1.6) + 0.004), 1.62, 1.25, 0.04, 0.6, 0.85, '#ffffff');
    addBox(P.trim, s * (hw(0, 1) + 0.004), 1.2, 0.68, 0.012, 1.6, 0.015, '#0a0a0a'); // cab door seam
    addBox(P.trim, s * (hw(0, 1) + 0.004), 1.2, -0.1, 0.012, 1.6, 0.015, '#0a0a0a'); // sliding door
    addBox(P.trim, s * (hw(0, 1) + 0.004), 1.2, -1.5, 0.012, 1.6, 0.015, '#0a0a0a');
    addBox(P.trim, s * (hw(0, 1) + 0.006), 1.4, -1.25, 0.012, 0.03, 0.9, '#0a0a0a'); // slide rail
    addBox(P.trim, s * (hw(0, 1) + 0.01), 1.12, 0.5, 0.02, 0.04, 0.14, CHROME);
    addBox(P.body, s * (hw(1.3, 1.4) + 0.16), 1.55, 1.5, 0.08, 0.26, 0.16, '#ffffff');
    addBox(P.trim, s * (W / 2 - 0.03), clr + 0.05, ax, 0.06, 0.1, wb - archR * 2 - 0.05, PLASTIC);
  }
  // interior cab
  addBox(P.trim, 0, 1.12, 1.55, W * 0.85, 0.18, 0.45, INTERIOR);
  for (const s of [1, -1]) { addBox(P.trim, s * 0.45, 0.82, 1.05, 0.46, 0.14, 0.5, SEATC); addBox(P.trim, s * 0.45, 1.15, 0.78, 0.46, 0.62, 0.12, SEATC); }
  addBox(P.trim, 0, 1.4, 0.62, W * 0.9, 1.5, 0.04, '#1a1a1a'); // bulkhead
  // lights
  const fz = (y) => faceZ(top, y, true) + bevel * 0.8, rz = (y) => faceZ(top, y, false) - bevel * 0.8;
  for (const s of [1, -1]) {
    addBox(P.head, s * (hw(2.4, 0.85) - 0.32), 0.86, fz(0.86) - 0.04, 0.36, 0.16, 0.1, '#fff4d6');
    addBox(P.trim, s * (hw(2.4, 0.85) - 0.08), 0.86, fz(0.86) - 0.05, 0.09, 0.14, 0.08, '#ffab2e');
    addBox(P.tail, s * (W / 2 - 0.12), 0.95, rz(0.95) + 0.04, 0.16, 0.4, 0.1, '#ff2a1a');
    addBox(P.rev, s * (W / 2 - 0.12), 0.68, rz(0.68) + 0.04, 0.14, 0.12, 0.1, '#ffffff');
  }
  addBox(P.trim, 0, 0.82, fz(0.82) - 0.04, 0.85, 0.2, 0.08, '#0b0c0e');
  addBox(P.trim, 0, clr + 0.15, fz(clr + 0.15), W - 0.06, 0.26, 0.22, PLASTIC);
  addBox(P.trim, 0, clr + 0.15, rz(clr + 0.15), W - 0.06, 0.26, 0.22, PLASTIC);
  addBox(P.trim, 0, 1.25, rz(1.25) - 0.004, 0.012, 1.8, 0.01, '#0a0a0a'); // rear door split
  addBox(P.trim, 0.12, 1.2, rz(1.2) - 0.012, 0.04, 0.16, 0.03, CHROME);
  addDecal(P.decal, 0, clr + 0.2, fz(clr + 0.2) + 0.12, 0.42, 0.11, 'F', R_PLATE);
  addDecal(P.decal, 0, 0.62, rz(0.62) - 0.01, 0.42, 0.11, 'B', R_PLATE);
  addBox(P.trim, 0, clr + 0.02, ax, W * 0.9, 0.04, L * 0.8, '#0c0c0c');
  // roof rack
  for (const z of [-1.8, -0.6, 0.6]) addBox(P.trim, 0, 2.33, z, W * 0.86, 0.04, 0.05, '#2b2d31');
  for (const s of [1, -1]) addBox(P.trim, s * W * 0.42, 2.31, -0.6, 0.04, 0.06, 2.6, '#2b2d31');
  if (decal) for (const s of [1, -1]) addDecal(P.decal, s * (W / 2 + 0.012), 1.35, -0.9, 2.9, 0.9, s > 0 ? 'L' : 'R', decal);
  const wx = W / 2 - ww / 2 - 0.04;
  return {
    parts: P, L, W, H: 2.35,
    wheels: [{ x: wx, z: zF, r: wr, w: ww, steer: true }, { x: -wx, z: zF, r: wr, w: ww, steer: true }, { x: wx, z: zR, r: wr, w: ww, rear: true }, { x: -wx, z: zR, r: wr, w: ww, rear: true }],
    seat: { x: 0.45, y: 0.86, z: 1.05 }, pass: { x: -0.45, y: 0.86, z: 1.05 }, rearPass: null,
    headPos: { y: 0.86, z: fz(0.86), x: hw(2.4, 0.85) - 0.32 }, tailPos: { y: 0.95, z: rz(0.95), x: W / 2 - 0.12 },
    engine: { z: 2.2, y: 1.12 }, wb, rimColor: '#e8eaec', occScale: 1,
    indF: { x: hw(2.4, 0.85) - 0.08, y: 0.86, z: fz(0.86) - 0.02 }, indR: { x: W / 2 - 0.12, y: 1.22, z: rz(1.2) + 0.045 },
  };
}

// Box truck: cab + cargo box, three axles
function buildTruck(decal) {
  const P = newParts();
  const W = 2.46, L = 7.7, clr = 0.48, wr = 0.5, ww = 0.32, bevel = 0.08;
  const zF = 2.75, zR1 = -1.85, zR2 = -3.0;
  // cab profile (front wheel arch only)
  const top = [[3.8, 0.55], [3.86, 1.05], [3.8, 1.6], [3.62, 1.78], [3.28, 2.78], [3.1, 2.86], [2.15, 2.88], [2.15, 0.55]];
  const sh = new THREE.Shape();
  const archR = wr + 0.1 + bevel * 0.8;
  sh.moveTo(2.15, clr);
  sh.lineTo(zF - archR, clr); sh.absarc(zF, wr + 0.03, archR, Math.PI, 0, true); sh.lineTo(zF + archR, clr);
  sh.lineTo(3.8, clr);
  for (const p of top) sh.lineTo(p[0], p[1]);
  const sc = (x, y, z) => (1 - 0.05 * smoothstep(3.3, 3.86, z)) * (1 - 0.05 * smoothstep(2.4, 2.88, y));
  P.body.push(prepColor(remapX(extrudeSide(sh, W, bevel), sc), '#ffffff'));
  // windscreen
  { const a = [3.6, 1.84], b = [3.3, 2.7]; const len = Math.hypot(a[0] - b[0], a[1] - b[1]);
    const g = new THREE.BoxGeometry(W * 0.86, len, 0.04); g.rotateX(-Math.atan2(a[0] - b[0], b[1] - a[1])); g.translate(0, (a[1] + b[1]) / 2, (a[0] + b[0]) / 2 + 0.05); P.glass.push(prepColor(g, '#ffffff')); }
  for (const s of [1, -1]) {
    addBox(P.glass, s * (W / 2 * 0.985 + 0.004), 2.25, 2.85, 0.04, 0.7, 0.8, '#ffffff');
    addBox(P.trim, s * (W / 2 + 0.004), 1.5, 2.35, 0.012, 2.0, 0.015, '#0a0a0a');
    addBox(P.trim, s * (W / 2 + 0.02), 1.35, 2.45, 0.03, 0.04, 0.16, CHROME);
    // big mirrors
    addBeam(P.trim, s * (W / 2), 2.2, 3.3, s * (W / 2 + 0.32), 2.2, 3.3, 0.04, 0.04, '#1a1a1a');
    addBox(P.trim, s * (W / 2 + 0.34), 2.05, 3.3, 0.06, 0.5, 0.2, '#1a1a1a');
    // steps & fuel tank
    addBox(P.trim, s * (W / 2 - 0.05), 0.62, 2.2, 0.18, 0.06, 0.4, '#555a60');
    addCyl(P.trim, s * (W / 2 - 0.3), 0.75, 1.2, 0.32, 0.32, 1.1, 12, CHROME, Math.PI / 2, 0, 0);
    // rear fenders / mudflaps
    addBox(P.trim, s * (W / 2 - 0.2), 1.08, (zR1 + zR2) / 2, 0.42, 0.06, 2.4, '#202226');
    addBox(P.trim, s * (W / 2 - 0.2), 0.62, zR2 - 0.75, 0.4, 0.6, 0.03, '#111111');
  }
  // cab interior
  addBox(P.trim, 0, 1.78, 3.3, W * 0.85, 0.2, 0.45, INTERIOR);
  for (const s of [1, -1]) { addBox(P.trim, s * 0.55, 1.4, 2.8, 0.5, 0.14, 0.5, SEATC); addBox(P.trim, s * 0.55, 1.75, 2.52, 0.5, 0.65, 0.12, SEATC); }
  // grille, bumper, lights
  addBox(P.trim, 0, 1.25, 3.86, 1.3, 0.75, 0.08, '#16181b');
  for (let i = 0; i < 5; i++) addBox(P.trim, 0, 0.95 + i * 0.15, 3.9, 1.26, 0.03, 0.04, CHROME);
  addBox(P.trim, 0, 0.65, 3.92, W - 0.05, 0.3, 0.24, '#3b3e43');
  for (const s of [1, -1]) {
    addBox(P.head, s * 0.92, 0.95, 3.88, 0.36, 0.2, 0.08, '#fff4d6');
    addBox(P.trim, s * 1.15, 0.95, 3.88, 0.08, 0.18, 0.08, '#ffab2e');
    addBox(P.head, s * 0.5, 2.92, 3.0, 0.1, 0.06, 0.08, '#ffab2e');
  }
  // chassis rails + cargo box
  for (const s of [1, -1]) addBox(P.trim, s * 0.5, 0.75, -0.6, 0.16, 0.24, 6.3, '#1a1b1d');
  const bz0 = -3.82, bz1 = 2.02, by0 = 1.0, by1 = 3.35;
  addBox(P.body, 0, (by0 + by1) / 2, (bz0 + bz1) / 2, W + 0.02, by1 - by0, bz1 - bz0, '#ffffff');
  addBox(P.trim, 0, by0 + 0.03, (bz0 + bz1) / 2, W + 0.06, 0.08, bz1 - bz0 + 0.04, '#2b2d31');
  addBox(P.trim, 0, by1 - 0.02, (bz0 + bz1) / 2, W + 0.05, 0.06, bz1 - bz0 + 0.03, '#a8adb2');
  for (const z of [bz0 + 0.02, bz1 - 0.02]) for (const s of [1, -1]) addBox(P.trim, s * (W / 2 + 0.01), (by0 + by1) / 2, z, 0.05, by1 - by0, 0.06, '#a8adb2');
  // rear doors
  addBox(P.trim, 0, (by0 + by1) / 2, bz0 - 0.01, 0.03, by1 - by0 - 0.1, 0.02, '#555');
  for (const s of [1, -1]) addBox(P.trim, s * 0.35, (by0 + by1) / 2, bz0 - 0.02, 0.04, by1 - by0 - 0.3, 0.03, CHROME);
  addBox(P.trim, 0, 0.62, bz0 + 0.1, W - 0.1, 0.12, 0.14, '#f2c12e');
  for (const s of [1, -1]) {
    addBox(P.tail, s * 1.0, 0.82, bz0 + 0.02, 0.3, 0.14, 0.08, '#ff2a1a');
    addBox(P.rev, s * 0.7, 0.82, bz0 + 0.02, 0.12, 0.12, 0.08, '#ffffff');
    addBox(P.tail, s * (W / 2 - 0.08), by1 - 0.12, bz0 - 0.01, 0.12, 0.08, 0.04, '#ff2a1a');
  }
  addDecal(P.decal, 0, 0.66, 3.99, 0.42, 0.11, 'F', R_PLATE);
  addDecal(P.decal, 0, 0.9, bz0 - 0.03, 0.42, 0.11, 'B', R_PLATE);
  if (decal) for (const s of [1, -1]) addDecal(P.decal, s * (W / 2 + 0.025), 2.2, (bz0 + bz1) / 2, 5.4, 1.02, s > 0 ? 'L' : 'R', decal);
  const wx = W / 2 - ww / 2 - 0.05;
  const wheels = [{ x: wx, z: zF, r: wr, w: ww, steer: true }, { x: -wx, z: zF, r: wr, w: ww, steer: true }];
  for (const z of [zR1, zR2]) wheels.push({ x: wx - 0.02, z, r: wr, w: ww * 1.5, rear: true }, { x: -wx + 0.02, z, r: wr, w: ww * 1.5, rear: true });
  return {
    parts: P, L, W, H: 3.35, wheels,
    seat: { x: 0.55, y: 1.45, z: 2.85 }, pass: { x: -0.55, y: 1.45, z: 2.85 }, rearPass: null,
    headPos: { y: 0.95, z: 3.88, x: 0.92 }, tailPos: { y: 0.82, z: bz0, x: 1.0 },
    engine: { z: 3.3, y: 1.9 }, wb: zF - (zR1 + zR2) / 2, rimColor: '#eef0f2', occScale: 1,
    indF: { x: 1.15, y: 0.95, z: 3.9 }, indR: { x: 1.22, y: 0.82, z: bz0 - 0.01 },
  };
}

// Motorbike
function buildBike() {
  const P = newParts();
  const wr = 0.31, ww = 0.15;
  const zF = 0.72, zR = -0.7;
  // fuel tank + fairing (paint)
  addBox(P.body, 0, 0.86, 0.12, 0.34, 0.22, 0.55, '#ffffff', 0.12, 0, 0);
  addSphere(P.body, 0, 0.9, 0.18, 0.2, '#ffffff', 0.85, 0.6, 1.5);
  addBox(P.body, 0, 0.92, 0.58, 0.36, 0.3, 0.3, '#ffffff', -0.55, 0, 0);
  addBox(P.body, 0, 0.84, -0.66, 0.26, 0.12, 0.45, '#ffffff', -0.2, 0, 0);
  for (const s of [1, -1]) addBox(P.body, s * 0.17, 0.62, 0.32, 0.04, 0.3, 0.5, '#ffffff', 0.2, 0, 0);
  // seat
  addBox(P.trim, 0, 0.82, -0.28, 0.28, 0.08, 0.6, '#151515', -0.06, 0, 0);
  // frame, engine, exhaust
  addBox(P.trim, 0, 0.5, 0.0, 0.3, 0.32, 0.5, '#4a4f55');
  addCyl(P.trim, 0, 0.42, 0.05, 0.13, 0.13, 0.32, 10, CHROME, 0, 0, Math.PI / 2);
  addBeam(P.trim, 0, 0.72, 0.42, 0, 0.45, -0.45, 0.06, 0.06, '#222');
  addBeam(P.trim, 0.12, 0.35, -0.1, 0.16, 0.55, -0.8, 0.08, 0.08, CHROME);
  addBeam(P.trim, 0, wr, zR, 0.07, 0.62, -0.3, 0.05, 0.05, '#222');
  addBeam(P.trim, 0, wr, zR, -0.07, 0.62, -0.3, 0.05, 0.05, '#222');
  // forks + bars
  for (const s of [1, -1]) addBeam(P.trim, s * 0.09, wr, zF, s * 0.09, 1.0, 0.5, 0.04, 0.04, CHROME);
  addBeam(P.trim, -0.36, 1.02, 0.44, 0.36, 1.02, 0.44, 0.03, 0.03, '#111');
  addBox(P.trim, 0, 0.42, zF, 0.06, 0.04, 0.5, '#222');
  addBox(P.trim, 0, wr + 0.32, zF, 0.18, 0.04, 0.55, '#222'); // mudguard
  addBox(P.glass, 0, 1.15, 0.56, 0.3, 0.2, 0.03, '#ffffff', -0.5, 0, 0);
  // lights
  addBox(P.head, 0, 0.95, 0.74, 0.16, 0.1, 0.06, '#fff4d6');
  addBox(P.tail, 0, 0.88, -0.9, 0.14, 0.06, 0.05, '#ff2a1a');
  addBox(P.rev, 0, 0.8, -0.9, 0.06, 0.03, 0.04, '#ffffff');
  addDecal(P.decal, 0, 0.72, -0.86, 0.16, 0.06, 'B', R_PLATE);
  return {
    parts: P, L: 2.1, W: 0.8, H: 1.2,
    wheels: [{ x: 0, z: zF, r: wr, w: ww, steer: true }, { x: 0, z: zR, r: wr, w: ww * 1.2, rear: true }],
    seat: { x: 0, y: 0.84, z: -0.25 }, pass: null, rearPass: null,
    headPos: { y: 0.95, z: 0.76, x: 0 }, tailPos: { y: 0.88, z: -0.9, x: 0 },
    engine: { z: 0, y: 0.6 }, wb: zF - zR, rimColor: '#d8dde2', occScale: 1, bike: true,
    indF: { x: 0.16, y: 0.93, z: 0.7 }, indR: { x: 0.13, y: 0.86, z: -0.88 },
  };
}

// model key per type/variant
function modelKeyFor(type, opts, r) {
  if (type === 'van') return r < 0.4 ? 'van_pollo' : 'van';
  if (type === 'truck') return r < 0.5 ? 'truck_mango' : 'truck_faro';
  if (type === 'suv') return opts.isPolice ? 'suv_police' : 'suv';
  return type;
}
function buildModel(key) {
  if (key === 'van') return buildVan(null);
  if (key === 'van_pollo') return buildVan(R_POLLO);
  if (key === 'truck_mango') return buildTruck(R_MANGO);
  if (key === 'truck_faro') return buildTruck(R_FARO);
  if (key === 'bike') return buildBike();
  return buildCar(CAR_CFG[key]);
}
const MODEL_KEYS = ['compact', 'sedan', 'taxi', 'sports', 'muscle', 'police', 'suv', 'suv_police', 'van', 'van_pollo', 'truck_mango', 'truck_faro', 'bike'];

// shared wheel geometry: tyre (lathe) + rim (spokes) around the X axis, unit radius / unit width
function buildWheelGeos() {
  const pts = [[0.6, -0.5], [0.86, -0.5], [0.96, -0.44], [1.0, -0.25], [1.0, 0.25], [0.96, 0.44], [0.86, 0.5], [0.6, 0.5]].map(([r, y]) => new THREE.Vector2(r, y));
  const tyre = new THREE.LatheGeometry(pts, 18);
  tyre.rotateZ(Math.PI / 2);
  const tyreG = prepColor(tyre, '#ffffff');
  // tread blocks
  const treads = [tyreG];
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * TAU;
    const g = new THREE.BoxGeometry(0.86, 0.06, 0.16);
    g.translate(0, 1.0, 0); g.rotateX(a);
    treads.push(prepColor(g, '#ffffff'));
  }
  const rimParts = [];
  // barrel and lip
  const barrel = new THREE.CylinderGeometry(0.62, 0.62, 0.9, 16, 1, true); barrel.rotateZ(Math.PI / 2);
  rimParts.push(prepColor(barrel, '#555555'));
  const lip = new THREE.TorusGeometry(0.62, 0.04, 4, 18); lip.rotateY(Math.PI / 2); lip.translate(0.42, 0, 0);
  rimParts.push(prepColor(lip, '#ffffff'));
  // recessed dark face + 5 spokes + hub (outer face points +X)
  const face = new THREE.CircleGeometry(0.6, 16); face.rotateY(Math.PI / 2); face.translate(0.3, 0, 0);
  rimParts.push(prepColor(face, '#1a1a1a'));
  for (let i = 0; i < 5; i++) {
    const g = new THREE.BoxGeometry(0.08, 0.5, 0.13);
    g.translate(0.36, 0.32, 0); g.rotateX((i / 5) * TAU);
    rimParts.push(prepColor(g, '#ffffff'));
  }
  const hub = new THREE.CylinderGeometry(0.15, 0.17, 0.14, 10); hub.rotateZ(Math.PI / 2); hub.translate(0.38, 0, 0);
  rimParts.push(prepColor(hub, '#ffffff'));
  for (let i = 0; i < 5; i++) { addCyl(rimParts, 0.46, Math.cos(i / 5 * TAU) * 0.09, Math.sin(i / 5 * TAU) * 0.09, 0.02, 0.02, 0.04, 6, '#888888', 0, 0, Math.PI / 2); }
  return { tyre: merged(treads), rim: merged(rimParts) };
}
// occupant: torso (+arms) and head; origin at the seat (butt)
function buildOccupantGeos() {
  const torso = [];
  addBox(torso, 0, 0.32, 0.02, 0.42, 0.5, 0.24, '#ffffff', -0.08, 0, 0);
  addBox(torso, 0, 0.05, 0.2, 0.38, 0.14, 0.4, '#2c2f36');
  for (const s of [1, -1]) addBeam(torso, s * 0.24, 0.52, 0.0, s * 0.18, 0.38, 0.34, 0.1, 0.1, '#ffffff');
  const head = [];
  addSphere(head, 0, 0.7, 0.02, 0.12, '#ffffff', 0.9, 1.1, 1.0);
  addBox(head, 0, 0.6, 0.02, 0.09, 0.08, 0.09, '#ffffff');
  return { torso: merged(torso), head: merged(head) };
}

// crash deformation, injected after <begin_vertex> (object space). aZone = (z, x) normalised to the
// footprint (+z front, +x left), aDmg = per-instance damage (front, rear, left, right) 0..1
const DEFORM_GLSL = `#include <begin_vertex>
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
}`;

// ----------------------------------------------------------------------------- particles (pooled GPU points)
// mode: 'add' (sparks / embers, glow), 'flame' (premultiplied: glows without washing to white),
// 'smoke' (normal blending, lit by the scene's sun / sky so it is dark at night)
// Live particles are kept compact at the front of the arrays (swap-remove) and drawn with a draw range.
class Particles {
  constructor(scene, cap, mode, tex) {
    this.cap = cap; this.mode = mode;
    this.pos = new Float32Array(cap * 3); this.col = new Float32Array(cap * 4); this.size = new Float32Array(cap);
    this.vel = new Float32Array(cap * 3); this.life = new Float32Array(cap); this.max = new Float32Array(cap);
    this.s0 = new Float32Array(cap); this.s1 = new Float32Array(cap); this.c0 = new Float32Array(cap * 4); this.c1 = new Float32Array(cap * 3);
    this.grav = new Float32Array(cap); this.drag = new Float32Array(cap);
    this.next = 0; this.alive = 0; this._lastAlive = 0;
    const g = new THREE.BufferGeometry();
    this.aPos = new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage);
    this.aCol = new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage);
    this.aSize = new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.aPos); g.setAttribute('aColor', this.aCol); g.setAttribute('aSize', this.aSize);
    g.setDrawRange(0, 0);
    this.geo = g;
    const lit = mode === 'smoke';
    const blend = mode === 'add' ? { blending: THREE.AdditiveBlending }
      : mode === 'flame' ? { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation }
        : { blending: THREE.NormalBlending };
    this.mat = new THREE.ShaderMaterial(Object.assign({
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uScale: { value: 400 }, uMaxPx: { value: 200 }, map: { value: null }, uLight: { value: new THREE.Color(1, 1, 1) } }]),
      vertexShader: `attribute float aSize; attribute vec4 aColor; uniform float uScale; uniform float uMaxPx; varying vec4 vC; varying float vDepth;
        void main(){ vC = aColor; vec4 mv = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * mv;
        float d = max(0.1, -mv.z); vDepth = d;
        float px = aSize * uScale / d;
        // never let a puff fill the lens: clamp the size and fade out what is right in front of the camera
        vC.a *= smoothstep(1.5, 5.0, d) * (1.0 - smoothstep(uMaxPx * 0.7, uMaxPx * 1.6, px));
        gl_PointSize = min(px, uMaxPx); if (aSize <= 0.0) gl_Position = vec4(2.0,2.0,2.0,1.0); }`,
      fragmentShader: `uniform sampler2D map; uniform vec3 uLight; uniform vec3 fogColor; uniform float fogNear; uniform float fogFar; varying vec4 vC; varying float vDepth;
        void main(){ vec4 t = texture2D(map, gl_PointCoord); float a = vC.a * t.a; if (a < 0.004) discard;
          float fogF = smoothstep(fogNear, fogFar, vDepth);
          vec3 c = vC.rgb * t.rgb;
          ${lit ? 'c *= uLight; c = mix(c, fogColor, fogF); gl_FragColor = vec4(c, a);'
    : mode === 'flame' ? 'c *= (1.0 - fogF); gl_FragColor = vec4(c * a, a * 0.82);'
      : 'c *= (1.0 - fogF); gl_FragColor = vec4(c, a);'}
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        }`,
      transparent: true, depthWrite: false, fog: true,
    }, blend));
    this.mat.uniforms.map.value = tex;
    this.points = new THREE.Points(g, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = mode === 'smoke' ? 5 : mode === 'flame' ? 6 : 7;
    scene.add(this.points);
  }
  // colours in linear 0..1
  spawn(x, y, z, vx, vy, vz, life, s0, s1, r, g, b, a, r1 = r, g1 = g, b1 = b, grav = 0, drag = 0.5) {
    let i;
    if (this.alive < this.cap) i = this.alive++;
    else { i = this.next; this.next = (this.next + 1) % this.cap; } // pool full: recycle
    const i3 = i * 3, i4 = i * 4;
    this.pos[i3] = x; this.pos[i3 + 1] = y; this.pos[i3 + 2] = z;
    this.vel[i3] = vx; this.vel[i3 + 1] = vy; this.vel[i3 + 2] = vz;
    this.life[i] = life; this.max[i] = life; this.s0[i] = s0; this.s1[i] = s1;
    this.c0[i4] = r; this.c0[i4 + 1] = g; this.c0[i4 + 2] = b; this.c0[i4 + 3] = a;
    this.c1[i3] = r1; this.c1[i3 + 1] = g1; this.c1[i3 + 2] = b1;
    this.grav[i] = grav; this.drag[i] = drag;
    this.size[i] = 0; this.col[i4 + 3] = 0;
  }
  _move(from, to) { // copy slot `from` into slot `to`
    const f3 = from * 3, t3 = to * 3, f4 = from * 4, t4 = to * 4;
    for (let k = 0; k < 3; k++) { this.pos[t3 + k] = this.pos[f3 + k]; this.vel[t3 + k] = this.vel[f3 + k]; this.c1[t3 + k] = this.c1[f3 + k]; }
    for (let k = 0; k < 4; k++) { this.c0[t4 + k] = this.c0[f4 + k]; this.col[t4 + k] = this.col[f4 + k]; }
    this.life[to] = this.life[from]; this.max[to] = this.max[from]; this.s0[to] = this.s0[from]; this.s1[to] = this.s1[from];
    this.size[to] = this.size[from]; this.grav[to] = this.grav[from]; this.drag[to] = this.drag[from];
  }
  update(dt, camera, renderer, G) {
    // size in pixels of the target actually rendered into (the post chain runs at a capped pixel ratio)
    const pr = G?.post ? Math.min(renderer.getPixelRatio(), 1.25) : renderer.getPixelRatio();
    const h = (typeof innerHeight === 'number' ? innerHeight : 720) * pr;
    this.mat.uniforms.uScale.value = h * 0.5 * camera.projectionMatrix.elements[5];
    this.mat.uniforms.uMaxPx.value = h * 0.25;
    if (this.mode === 'smoke') {
      const W = G?.world, U = this.mat.uniforms.uLight.value;
      if (W?.hemi && W?.sun) {
        U.copy(W.hemi.color).multiplyScalar(W.hemi.intensity * 0.42);
        _c.copy(W.sun.color).multiplyScalar(W.sun.intensity * 0.17); U.add(_c);
        const m = Math.max(U.r, U.g, U.b);
        if (m > 1.05) U.multiplyScalar(1.05 / m);
        U.r = Math.max(U.r, 0.07); U.g = Math.max(U.g, 0.07); U.b = Math.max(U.b, 0.08);
      }
    }
    let n = this.alive;
    for (let i = 0; i < n; i++) {
      this.life[i] -= dt;
      if (this.life[i] <= 0) { // swap-remove
        n--;
        if (i !== n) { this._move(n, i); i--; }
        continue;
      }
      const i3 = i * 3, i4 = i * 4;
      const k = 1 - this.life[i] / this.max[i];
      const dr = Math.exp(-this.drag[i] * dt);
      this.vel[i3] *= dr; this.vel[i3 + 2] *= dr; this.vel[i3 + 1] = this.vel[i3 + 1] * dr - this.grav[i] * dt;
      this.pos[i3] += this.vel[i3] * dt; this.pos[i3 + 1] += this.vel[i3 + 1] * dt; this.pos[i3 + 2] += this.vel[i3 + 2] * dt;
      if (this.pos[i3 + 1] < 0.03 && this.grav[i] > 0) { this.pos[i3 + 1] = 0.03; this.vel[i3 + 1] *= -0.3; this.vel[i3] *= 0.6; this.vel[i3 + 2] *= 0.6; }
      this.size[i] = this.s0[i] + (this.s1[i] - this.s0[i]) * k;
      this.col[i4] = this.c0[i4] + (this.c1[i3] - this.c0[i4]) * k;
      this.col[i4 + 1] = this.c0[i4 + 1] + (this.c1[i3 + 1] - this.c0[i4 + 1]) * k;
      this.col[i4 + 2] = this.c0[i4 + 2] + (this.c1[i3 + 2] - this.c0[i4 + 2]) * k;
      const fadeIn = Math.min(1, k * 8);
      this.col[i4 + 3] = this.c0[i4 + 3] * fadeIn * (1 - k) * (1 - k * 0.3);
    }
    this.alive = n;
    if (this.next >= n) this.next = 0;
    this.geo.setDrawRange(0, n);
    if (n > 0 || this._lastAlive > 0) {
      for (const [a, w] of [[this.aPos, 3], [this.aCol, 4], [this.aSize, 1]]) {
        a.clearUpdateRanges(); a.addUpdateRange(0, Math.max(1, n) * w); a.needsUpdate = true;
      }
    }
    this._lastAlive = n;
  }
}

// ----------------------------------------------------------------------------- skid marks (ring buffer of quads)
class Skids {
  constructor(scene, cap = 900) {
    this.cap = cap; this.n = 0;
    this.pos = new Float32Array(cap * 4 * 3).fill(0);
    for (let i = 1; i < this.pos.length; i += 3) this.pos[i] = -50;
    this.col = new Float32Array(cap * 4 * 4);
    const idx = new Uint32Array(cap * 6);
    for (let i = 0; i < cap; i++) { const b = i * 4; idx.set([b, b + 1, b + 2, b + 2, b + 1, b + 3], i * 6); }
    const g = new THREE.BufferGeometry();
    this.aPos = new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage);
    this.aCol = new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.aPos); g.setAttribute('color', this.aCol); g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
    this.mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 2;
    scene.add(this.mesh);
    this.dirty = false;
  }
  add(ax, az, bx, bz, w, alpha, y = 0.045) {
    const dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz);
    if (L < 1e-3) return;
    const px = -dz / L * w * 0.5, pz = dx / L * w * 0.5;
    const i = this.n % this.cap, b = i * 12;
    const P = this.pos;
    P[b] = ax + px; P[b + 1] = y; P[b + 2] = az + pz;
    P[b + 3] = ax - px; P[b + 4] = y; P[b + 5] = az - pz;
    P[b + 6] = bx + px; P[b + 7] = y; P[b + 8] = bz + pz;
    P[b + 9] = bx - px; P[b + 10] = y; P[b + 11] = bz - pz;
    const c = i * 16;
    for (let k = 0; k < 4; k++) { this.col[c + k * 4] = 0.02; this.col[c + k * 4 + 1] = 0.02; this.col[c + k * 4 + 2] = 0.02; this.col[c + k * 4 + 3] = alpha; }
    this.n++; this.dirty = true;
  }
  update() { if (this.dirty) { this.aPos.needsUpdate = true; this.aCol.needsUpdate = true; this.dirty = false; } }
}

// ----------------------------------------------------------------------------- Vehicles
export class Vehicles {
  constructor(G) {
    this.G = G;
    this.list = [];
    this.nextId = 1;
    this.t = 0;
    this.models = {};      // key -> model meta
    this.groups = {};      // key -> { parts: [{key, mesh}], count }
    this.night = 0;
    this._frustum = new THREE.Frustum();
    this._projView = new THREE.Matrix4();
    this._streamT = 0; this._parkT = 0;
    this._lastCrimeT = -10;
    this._pedHitT = new WeakMap();
    this.trafficTarget = 32;
    this.debug = { spawned: 0, despawned: 0 };
  }

  // =========================================================================== init
  async init() {
    const G = this.G, scene = G.scene;
    const low = G.settings?.quality === 'low';
    this.trafficTarget = low ? 22 : 40;
    this.trafficBase = this.trafficTarget;
    this.root = new THREE.Group(); this.root.name = 'vehicles'; scene.add(this.root);

    // textures & materials
    this.atlas = makeDecalAtlas();
    let env = null;
    try {
      this._pm = new THREE.PMREMGenerator(G.renderer);
      this._envRT = this._pm.fromEquirectangular(makeEnvTexture());
      env = this._envRT.texture;
    } catch (e) { env = null; this._pm = null; }
    this.env = env;
    this._envKey = null; this._envT = 0;
    const Std = THREE.MeshStandardMaterial;
    const Phys = low ? THREE.MeshStandardMaterial : THREE.MeshPhysicalMaterial;
    this.mats = {
      body: new Phys(Object.assign({ color: 0xffffff, vertexColors: true, metalness: 0.45, roughness: 0.32, envMap: env, envMapIntensity: 1.0 }, low ? {} : { clearcoat: 0.8, clearcoatRoughness: 0.12 })),
      glass: new Std({ color: 0x0d151d, metalness: 0.9, roughness: 0.06, envMap: env, envMapIntensity: 1.3, transparent: true, opacity: 0.74, depthWrite: false }),
      trim: new Std({ color: 0xffffff, vertexColors: true, metalness: 0.35, roughness: 0.55, envMap: env, envMapIntensity: 0.6 }),
      light: new THREE.MeshBasicMaterial({ color: 0xffffff, vertexColors: true }),
      decal: new Std({ map: this.atlas, metalness: 0.2, roughness: 0.4, transparent: true, alphaTest: 0.35, envMap: env, envMapIntensity: 0.6, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
      sign: new THREE.MeshBasicMaterial({ map: this.atlas, color: 0xffffff }),
      tyre: new Std({ color: 0x18181a, vertexColors: true, roughness: 0.92, metalness: 0.0 }),
      rim: new Std({ color: 0xffffff, vertexColors: true, metalness: 0.85, roughness: 0.28, envMap: env, envMapIntensity: 1.1 }),
      occ: new Std({ color: 0xffffff, vertexColors: true, roughness: 0.8 }),
      pool: new THREE.MeshBasicMaterial({ map: makeRadialTexture('rgba(255,236,190,0.55)', 'rgba(255,236,190,0)', 1.6), color: 0xffffff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }),
      blob: new THREE.MeshBasicMaterial({ map: makeRadialTexture('rgba(0,0,0,0.6)', 'rgba(0,0,0,0)', 1), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }),
    };
    this.mats.sign.toneMapped = true;
    // burnt wrecks: a negative instance colour flags "matte, no clearcoat, no metal"
    this.mats.body.onBeforeCompile = (sh) => {
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <color_fragment>', `float wreckK = 0.0;
#if defined( USE_COLOR )
  wreckK = vColor.r < 0.0 ? 1.0 : 0.0;
  diffuseColor.rgb *= abs( vColor );
#endif`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = mix( roughnessFactor, 0.95, wreckK );')
        .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n metalnessFactor = mix( metalnessFactor, 0.0, wreckK );')
        .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
#ifdef USE_CLEARCOAT
  material.clearcoat *= ( 1.0 - wreckK );
#endif`);
    };
    this.mats.body.customProgramCacheKey = () => 'sr_body_wreck';
    // per-instance crash deformation (crumpled nose / tail, caved-in flanks) for every body part material
    this.mats.lightCar = this.mats.light.clone();
    const addDeform = (mat, key, prev) => {
      mat.onBeforeCompile = (sh, r) => {
        prev?.(sh, r);
        sh.vertexShader = sh.vertexShader
          .replace('#include <common>', '#include <common>\nattribute vec2 aZone;\nattribute vec4 aDmg;')
          .replace('#include <begin_vertex>', DEFORM_GLSL);
      };
      mat.customProgramCacheKey = () => 'sr_dmg_' + key;
    };
    for (const k of ['body', 'glass', 'trim', 'lightCar', 'decal', 'sign']) addDeform(this.mats[k], k, this.mats[k].onBeforeCompile && k === 'body' ? this.mats.body.onBeforeCompile : null);

    // build models + instanced groups
    const lightParts = { head: 1, tail: 1, rev: 1, sirenR: 1, sirenB: 1 };
    for (const key of MODEL_KEYS) {
      const meta = buildModel(key);
      const parts = [];
      for (const pk of Object.keys(meta.parts)) {
        const arr = meta.parts[pk];
        if (!arr.length) continue;
        const geo = merged(arr);
        const mat = pk === 'body' ? this.mats.body : pk === 'glass' ? this.mats.glass : pk === 'trim' ? this.mats.trim
          : pk === 'decal' ? this.mats.decal : pk === 'sign' ? this.mats.sign : this.mats.lightCar;
        const mesh = this._inst(geo, mat, TYPE_CAP, true);
        mesh.userData.dmg = new THREE.InstancedBufferAttribute(new Float32Array(TYPE_CAP * 4), 4).setUsage(THREE.DynamicDrawUsage);
        geo.setAttribute('aDmg', mesh.userData.dmg);
        mesh.castShadow = pk === 'body' || pk === 'trim';
        mesh.receiveShadow = pk === 'body';
        mesh.name = 'veh_' + key + '_' + pk;
        if (pk === 'glass') mesh.renderOrder = 3;
        parts.push({ key: pk, mesh, light: !!lightParts[pk] });
      }
      // normalised position inside the model's footprint (zone weights for the deformation shader)
      const bb = new THREE.Box3();
      for (const p of parts) { p.mesh.geometry.computeBoundingBox(); bb.union(p.mesh.geometry.boundingBox); }
      const cx = (bb.min.x + bb.max.x) / 2, cz = (bb.min.z + bb.max.z) / 2, hx = Math.max(0.3, (bb.max.x - bb.min.x) / 2), hz = Math.max(0.5, (bb.max.z - bb.min.z) / 2);
      for (const p of parts) {
        const pos = p.mesh.geometry.attributes.position, zn = new Float32Array(pos.count * 2);
        for (let i = 0; i < pos.count; i++) { zn[i * 2] = (pos.getZ(i) - cz) / hz; zn[i * 2 + 1] = (pos.getX(i) - cx) / hx; }
        p.mesh.geometry.setAttribute('aZone', new THREE.BufferAttribute(zn, 2));
      }
      meta.parts = null;
      this.models[key] = meta;
      this.groups[key] = { parts, count: 0 };
    }
    const wg = buildWheelGeos();
    this.tyres = this._inst(wg.tyre, this.mats.tyre, 520, true); this.tyres.castShadow = true;
    this.rims = this._inst(wg.rim, this.mats.rim, 520, true);
    const tLo = new THREE.CylinderGeometry(1, 1, 1, 10, 1, false); tLo.rotateZ(Math.PI / 2);
    this.tyresLo = this._inst(merged([prepColor(tLo, '#ffffff')]), this.mats.tyre, 520, true);
    const rLo = new THREE.CircleGeometry(0.62, 8); rLo.rotateY(Math.PI / 2); rLo.translate(0.505, 0, 0);
    this.rimsLo = this._inst(merged([prepColor(rLo, '#ffffff')]), this.mats.rim, 520, true);
    const ib = []; addBox(ib, 0, 0, 0, 1, 1, 1, '#ffab2e');
    this.indic = this._inst(merged(ib), this.mats.light, 360, true);
    const og = buildOccupantGeos();
    this.torsos = this._inst(og.torso, this.mats.occ, 200, true);
    this.heads = this._inst(og.head, this.mats.occ, 200, true);
    const quad = new THREE.PlaneGeometry(1, 1); quad.rotateX(-Math.PI / 2);
    this.pools = this._inst(quad, this.mats.pool, 160, true); this.pools.renderOrder = 4;
    this.blobs = this._inst(quad, this.mats.blob, 160, false); this.blobs.renderOrder = 1;

    // effects
    this.smoke = new Particles(scene, low ? 260 : 520, 'smoke', makePuffTexture(false));
    this.flame = new Particles(scene, low ? 200 : 380, 'flame', makePuffTexture(true));
    this.fire = new Particles(scene, low ? 160 : 300, 'add', makePuffTexture(true)); // sparks, embers, glints
    this.skids = new Skids(scene, low ? 400 : 900);
    // player headlights + explosion flash (always in the scene so the light count never changes)
    this.headSpot = null;
    if (!low) {
      this.headSpot = new THREE.SpotLight(0xfff1d0, 0, 45, 0.5, 0.7, 2);
      this.headSpot.castShadow = false;
      scene.add(this.headSpot); scene.add(this.headSpot.target);
    }
    this.flash = new THREE.PointLight(0xffa040, 0, 40, 1.6);
    scene.add(this.flash);
    this.flashT = 0;

    // road graph helpers
    this._buildGraph();
    this.spots = (G.world?.parkingSpots || []).map((s, i) => ({ x: s.x, z: s.z, heading: s.heading, i, r: hash01(i + 77), v: null, gone: false }));

    // events
    const ev = G.events;
    ev?.on?.('shot', (p) => this._panicAt(p?.position, 55, p?.shooter));
    ev?.on?.('explosion', (p) => { this._panicAt(p?.position, 80); this._blast(p?.position, p?.radius || 8, p?.source, false); });
    ev?.on?.('player:enteredVehicle', (e) => this._onPlayerEnter(e?.v));
    ev?.on?.('player:exitedVehicle', (e) => { const v = e?.v; if (v) { v.lastPlayerT = this.t; v.sleep = false; } });
    // a knocked-over hydrant sprays a water jet for a few seconds
    // blasts knock nearby street props over (thrown away from the centre)
    ev?.on?.('explosion', (p) => {
      const W = G.world, pos = p?.position; if (!pos || !W?.breakProp || !W._cellsAround) return;
      const R = Math.min(12, (p.radius || 8) * 0.8), hit = [];
      W._cellsAround(pos.x, pos.z, R, (c) => { if (c.brk && Math.hypot((c.minX + c.maxX) / 2 - pos.x, (c.minZ + c.maxZ) / 2 - pos.z) < R) hit.push(c); }, true);
      for (const c of hit) {
        const dx = (c.minX + c.maxX) / 2 - pos.x, dz = (c.minZ + c.maxZ) / 2 - pos.z, d = Math.hypot(dx, dz) || 1, k = 14 * (1 - d / R) + 5;
        W.breakProp(c, { x: dx / d * k, z: dz / d * k }, { byPlayer: p.source === 'player' });
      }
    });
    ev?.on?.('prop:broken', (e) => { if (e?.kind === 'hydrant' && (this._jets || (this._jets = [])).length < 4) this._jets.push({ x: e.x, z: e.z, t: 0 }); });

    // the player's own ride outside the safehouse + initial traffic
    this._spawnHomeCar();
    const c = this._center();
    for (let i = 0; i < this.trafficTarget; i++) this._spawnTraffic(c, true);
    this._streamParked(c, true);
    this._render(0);
  }

  _inst(geo, mat, cap, withColor) {
    const m = new THREE.InstancedMesh(geo, mat, cap);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    if (withColor) {
      m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3).fill(1), 3);
      m.instanceColor.setUsage(THREE.DynamicDrawUsage);
    }
    m.count = 0; m.frustumCulled = false;
    this.root.add(m);
    return m;
  }

  _buildGraph() {
    const W = this.G.world;
    this.edgeMap = new Map();
    if (!W?.roads) return;
    for (const r of W.roads) {
      if (r.a === undefined || r.b === undefined) continue;
      this.edgeMap.set(r.a * 4096 + r.b, r); this.edgeMap.set(r.b * 4096 + r.a, r);
    }
  }
  _edge(a, b) { return this.edgeMap.get(a * 4096 + b) || null; }
  _center() { const p = this.G.player?.position; return p ? { x: p.x, z: p.z } : (this.G.world?.spawn || { x: 0, z: 0 }); }

  // =========================================================================== public API
  spawn(type, x, z, heading = 0, opts = {}) {
    if (!SPECS[type]) type = 'sedan';
    const r = opts.variant ?? Math.random();
    const isPolice = !!opts.isPolice || type === 'police';
    const key = opts.modelKey && this.models[opts.modelKey] ? opts.modelKey : modelKeyFor(type, { isPolice }, r);
    const M = this.models[key];
    const S = SPECS[type];
    const object = new THREE.Group();
    object.name = 'vehicle';
    object.rotation.order = 'YXZ';
    object.position.set(x, 0, z);
    object.rotation.y = heading;
    this.root.add(object);
    let color;
    if (opts.color) color = new THREE.Color(opts.color);
    else if (key === 'taxi') color = new THREE.Color('#f4c21b');
    else if (key === 'police') color = new THREE.Color('#f4f6f8');
    else if (key === 'suv_police') color = new THREE.Color('#15171a');
    else { const pal = PAINT_BY_TYPE[type] || PAINT; color = new THREE.Color(pal[Math.floor(Math.random() * pal.length)]); }
    const names = S.names;
    const name = isPolice && type === 'suv' ? 'Unidad Especial' : names[Math.floor(Math.random() * names.length)];
    const nC = type === 'bike' ? 2 : type === 'truck' ? 4 : M.L < 4.2 ? 2 : 3;
    const v = {
      id: this.nextId++, type, modelKey: key, object, position: object.position, heading,
      speed: 0, velocity: new THREE.Vector3(), yawRate: 0,
      radius: Math.max(M.L, M.W) / 2, length: M.L, width: M.W, height: M.H,
      mass: S.mass, inertia: S.mass * (M.L * M.L + M.W * M.W) / 12,
      health: 1000, driver: opts.driver ?? null, isPolice, sirenOn: false, lightsOn: false, wrecked: false, exploded: false,
      color, model: name, name, spec: S, meta: M,
      seat: { x: M.seat.x, y: M.seat.y, z: M.seat.z },
      ai: { mode: opts.aiMode || (opts.parked ? 'park' : 'traffic'), target: null },
      ctrl: { accel: 0, brake: 0, reverse: 0, steer: 0, handbrake: false },
      parked: !!opts.parked, locked: opts.locked ?? false, persistent: !!opts.persistent,
      nC, colR: type === 'bike' ? 0.42 : M.W / 2 * 0.98,
      y: 0, vy: 0, airborne: false, steer: 0, spin: 0,
      pitch: 0, pitchV: 0, roll: 0, rollV: 0, bounce: 0, bounceV: 0, airPitch: 0, airRoll: 0, tiltX: 0, tiltZ: 0, tiltVX: 0, tiltVZ: 0, lean: 0,
      braking: false, reversing: false, drifting: false, driftT: 0, throttle: 0,
      smokeAcc: 0, fireAcc: 0, fuse: -1, wreckT: 0, sinking: false, sinkT: 0,
      sleep: !!opts.parked, visible: true, lastPlayerT: -100, playerUsed: false,
      occSkin: new THREE.Color(SKIN[Math.floor(Math.random() * SKIN.length)]),
      occShirt: new THREE.Color(isPolice ? '#1f2d4d' : SHIRT[Math.floor(Math.random() * SHIRT.length)]),
      passenger: !opts.parked && M.pass && (key === 'taxi' ? Math.random() < 0.55 : Math.random() < 0.18),
      passSkin: new THREE.Color(SKIN[Math.floor(Math.random() * SKIN.length)]),
      passShirt: new THREE.Color(SHIRT[Math.floor(Math.random() * SHIRT.length)]),
      skidPrev: [null, null], stuckT: 0, honkT: 0, hitT: -10, _extT: -10,
      bornT: this.t,
    };
    v.ai.cruise = 12;
    v.ai.lane = Math.random() < 0.5 ? 0 : 1;
    v.ai.aggr = 0.85 + Math.random() * 0.3;
    if (opts.speed) { v.velocity.set(Math.sin(heading) * opts.speed, 0, Math.cos(heading) * opts.speed); v.speed = opts.speed; }
    if (v.driver === 'player') v.playerUsed = true;
    this.list.push(v);
    this.G.events?.emit?.('vehicle:spawned', { v });
    return v;
  }

  remove(v) {
    const i = this.list.indexOf(v);
    if (i < 0) return;
    if (this.G.player?.vehicle === v) return; // never yank the car from under the player
    this.list.splice(i, 1);
    // keep any child the player module parented to us
    v.object.parent?.remove(v.object);
    if (v.spot) { v.spot.v = null; v.spot = null; }
    v.removed = true;
    this.debug.despawned++;
    this.G.events?.emit?.('vehicle:removed', { v });
  }
  despawn(v) { this.remove(v); }

  nearest(pos, maxDist = Infinity, filter) {
    if (!pos) return null;
    let best = null, bd = maxDist * maxDist;
    for (const v of this.list) {
      if (v.removed) continue;
      const dx = v.position.x - pos.x, dz = v.position.z - pos.z;
      const d = dx * dx + dz * dz;
      if (d < bd && (!filter || filter(v))) { bd = d; best = v; }
    }
    return best;
  }

  damage(v, amount, source) {
    if (!v || v.exploded || !(amount > 0)) return;
    const G = this.G;
    v.health = Math.max(0, v.health - amount);
    v.sleep = false;
    const fromPlayer = source === 'player' || source === G.player || source?.shooter === G.player || source?.shooter === 'player' || source?.player;
    if (fromPlayer || source?.byPlayerCar) { v.lastAttacker = 'player'; v.lastAttackT = this.t; }
    if (fromPlayer && v.driver === 'ai') v.ai.panic = Math.max(v.ai.panic || 0, 10);
    if (v.health <= 0 && v.fuse < 0) {
      v.fuse = 3.2 + Math.random() * 1.5;
      if (v.driver === 'player') G.hud?.notify?.('¡El coche está ardiendo! Sal ya (F)', 2600);
    }
    if (v.health < 150 && (v.driver === 'ai' || v.driver === 'police') && !v.bailed && v.driver !== 'player') {
      v.bailed = true;
      const w = this._doorWorld(v);
      const d = v.driver; v.driver = null;
      try { G.npcs?.eject?.(w.x, w.z, v, d); } catch (e) { /* npcs optional */ }
    }
  }

  explode(v) {
    if (!v || v.exploded) return;
    const G = this.G;
    v.exploded = true; v.wrecked = true; v.health = 0; v.fuse = -1; v.wreckT = 0; v.sirenOn = false;
    v.sleep = false; v.airborne = true; v.vy = 5.5 + Math.random() * 2.5;
    v.tiltVX = (Math.random() - 0.5) * 3; v.tiltVZ = (Math.random() - 0.5) * 5;
    v.yawRate += (Math.random() - 0.5) * 2.5;
    const pos = _v.set(v.position.x, v.position.y + 1, v.position.z).clone();
    const hasCombat = typeof G.combat?.explosion === 'function';
    // the player gets the blame (crime, kill credit) for a car they shot / rammed to pieces
    const byPlayer = v.lastAttacker === 'player' && this.t - (v.lastAttackT ?? -99) < 15;
    const src = byPlayer ? 'player' : v;
    if (hasCombat) {
      try { G.combat.explosion(pos, 8, 120, src, { ignore: v }); } catch (e) { console.error('[vehicles explosion]', e); }
    } else {
      this._fireball(pos, 1.0);
      G.audio?.play?.('explosion', { position: pos, volume: 1 });
      G.cameraRig?.shake?.(clamp(1.6 - pos.distanceTo(G.camera.position) / 60, 0.15, 1.2), 0.8);
      this._blast(pos, 8, v, true);
      // own area damage when no combat module
      const P = G.player;
      if (P && P.alive !== false && !P.vehicle) {
        const d = Math.hypot(P.position.x - pos.x, P.position.z - pos.z);
        if (d < 8) P.damage?.(120 * (1 - d / 8), { type: 'explosion', position: pos });
      }
      const peds = G.npcs?.list;
      if (peds) for (const p of peds) {
        if (!p || p.alive === false || !p.position) continue;
        const d = Math.hypot(p.position.x - pos.x, p.position.z - pos.z);
        if (d < 8) { try { G.npcs.damage?.(p, 150 * (1 - d / 8), src, p.position, null); } catch (e) { /* optional */ } }
      }
      for (const o of this.list) {
        if (o === v || o.exploded) continue;
        const d = Math.hypot(o.position.x - pos.x, o.position.z - pos.z);
        if (d < 8) this.damage(o, 400 * (1 - d / 8), { type: 'explosion', position: pos, player: byPlayer || undefined });
      }
    }
    // always a bit of our own flame burst on the chassis
    this._fireball(pos, hasCombat ? 0.45 : 0);
    if (v.driver === 'ai' || v.driver === 'police') v.driver = null;
    G.events?.emit?.('vehicle:exploded', { v, position: pos });
  }

  repair(v) {
    if (!v || v.exploded) return;
    v.health = 1000; v.fuse = -1; v.wrecked = false; v.bailed = false;
    v.dmgZ = null; v.headBroken = false; v.tailBroken = false; v.glassBroken = false;
    if (v.flipped && !v.airborne) { v.flipped = false; v.tiltZ = 0; v.tiltX = 0; }
  }
  respray(v, color) { if (v && !v.exploded) v.color.set(color || PAINT[Math.floor(Math.random() * PAINT.length)]); }
  setSiren(v, on) { if (v) v.sirenOn = !!on; }

  // Steering / throttle toward a world point (used by police chase & ram, also by our own chase mode)
  driveToward(v, x, z, dt = this.G.time?.dt || 0.016, opts = {}) {
    if (!v || v.wrecked) return Infinity;
    const ai = v.ai || (v.ai = { mode: 'chase', target: null });
    v._extT = this.t; v.sleep = false;
    const W = this.G.world, S = v.spec;
    const px = v.position.x, pz = v.position.z;
    const dist = Math.hypot(x - px, z - pz);
    const aggressive = !!opts.aggressive;
    // line of sight check (throttled) and graph route when blocked
    ai.losT = (ai.losT || 0) - dt;
    if (ai.losT <= 0) {
      ai.losT = 0.4 + Math.random() * 0.2;
      let blocked = false;
      if (W?.raycast && dist > 6) {
        _v2.set(px, 1.0, pz); _v3.set(x - px, 0, z - pz).normalize();
        const hit = W.raycast(_v2, _v3, Math.min(dist, 160));
        blocked = !!hit && hit.dist < dist - 3;
      }
      ai.blocked = blocked;
      if (blocked && (!ai.route || (ai.routeT || 0) < this.t || ai.routeGoal !== Math.round(x / 20) * 1000 + Math.round(z / 20))) {
        ai.route = this._route(px, pz, x, z); ai.routeI = 0; ai.routeT = this.t + 2.5;
        ai.routeGoal = Math.round(x / 20) * 1000 + Math.round(z / 20);
      }
    }
    let tx = x, tz = z;
    if (ai.blocked && ai.route && ai.route.length) {
      const nodes = W.nodes;
      while (ai.routeI < ai.route.length - 1) {
        const n = nodes[ai.route[ai.routeI]], n2 = nodes[ai.route[ai.routeI + 1]];
        // reached the node, or already past it along the next leg
        const past = (px - n.x) * (n2.x - n.x) + (pz - n.z) * (n2.z - n.z) > 0;
        if (past || Math.hypot(n.x - px, n.z - pz) < 9 + Math.abs(v.speed) * 0.25) ai.routeI++;
        else break;
      }
      const n = nodes[ai.route[Math.min(ai.routeI, ai.route.length - 1)]];
      if (n) { tx = n.x; tz = n.z; }
    }
    const h = v.heading, sh = Math.sin(h), ch = Math.cos(h);
    const dx = tx - px, dz = tz - pz;
    let ang = wrapAngle(Math.atan2(dx, dz) - h);
    // feeler probes for obstacles (buildings) ahead
    ai.probeT = (ai.probeT || 0) - dt;
    if (ai.probeT <= 0 && W?.raycast && Math.abs(v.speed) > 3) {
      ai.probeT = 0.2;
      const look = 6 + Math.abs(v.speed) * 0.55;
      _v2.set(px, 0.8, pz);
      let avoid = 0;
      for (const off of [0.4, -0.4]) {
        const a = h + off;
        _v3.set(Math.sin(a), 0, Math.cos(a));
        const hit = W.raycast(_v2, _v3, look);
        if (hit && hit.dist < look) avoid -= Math.sign(off) * (1 - hit.dist / look);
      }
      ai.avoid = avoid;
    }
    ang += (ai.avoid || 0) * 0.9;
    const reversing = (ai.revT || 0) > 0;
    const c = v.ctrl;
    if (reversing) {
      ai.revT -= dt;
      c.accel = 0; c.brake = 0; c.reverse = 1; c.handbrake = false;
      c.steer = clamp(-ang * 2, -S.steer, S.steer);
    } else {
      c.reverse = 0;
      c.steer = clamp(ang * 1.6, -S.steer, S.steer);
      const sharp = Math.abs(ang);
      const vF = v.speed;
      let want = aggressive ? S.top * 0.95 : S.top * 0.6;
      if (sharp > 0.6) want = Math.min(want, lerp(28, 9, clamp((sharp - 0.6) / 1.2, 0, 1)));
      if (!aggressive && dist < 25) want = Math.min(want, dist * 0.6);
      if (opts.maxSpeed) want = Math.min(want, opts.maxSpeed);
      if (vF < want) { c.accel = 1; c.brake = 0; } else { c.accel = 0; c.brake = clamp((vF - want) * 0.2, 0, 1); }
      c.handbrake = aggressive && sharp > 1.1 && vF > 14;
      // turned around completely: reverse-turn
      if (sharp > 2.4 && vF < 4 && dist > 8) ai.revT = 1.2;
      // stuck detection
      if (c.accel > 0 && Math.abs(vF) < 1.0) { ai.stuck = (ai.stuck || 0) + dt; if (ai.stuck > 1.3) { ai.revT = 1.2; ai.stuck = 0; } }
      else ai.stuck = 0;
    }
    return dist;
  }

  // Dijkstra over the road graph (≈200 nodes)
  _route(ax, az, bx, bz) {
    const W = this.G.world; if (!W?.nodes?.length) return null;
    const nodes = W.nodes, n = nodes.length;
    const nearestId = (x, z) => { let b = 0, bd = Infinity; for (let i = 0; i < n; i++) { const d = (nodes[i].x - x) ** 2 + (nodes[i].z - z) ** 2; if (d < bd) { bd = d; b = i; } } return b; };
    const s = nearestId(ax, az), g = nearestId(bx, bz);
    if (!this._dist || this._dist.length !== n) { this._dist = new Float64Array(n); this._prev = new Int32Array(n); this._done = new Uint8Array(n); }
    const D = this._dist, Pv = this._prev, done = this._done;
    D.fill(Infinity); Pv.fill(-1); done.fill(0); D[s] = 0;
    for (let it = 0; it < n; it++) {
      let u = -1, bd = Infinity;
      for (let i = 0; i < n; i++) if (!done[i] && D[i] < bd) { bd = D[i]; u = i; }
      if (u < 0 || u === g) break;
      done[u] = 1;
      for (const l of nodes[u].links) {
        const d = bd + Math.hypot(nodes[l].x - nodes[u].x, nodes[l].z - nodes[u].z);
        if (d < D[l]) { D[l] = d; Pv[l] = u; }
      }
    }
    const path = [];
    for (let u = g; u >= 0; u = Pv[u]) { path.push(u); if (u === s) break; }
    path.reverse();
    return path;
  }

  // =========================================================================== update
  update(dt) {
    if (!(dt > 0)) return;
    const G = this.G;
    this.t += dt;
    const nf = G.world?.nightFactor;
    this.night = typeof nf === 'number' ? nf : (G.world?.isNight?.() ? 1 : 0);
    const lightsOn = this.night > 0.3;
    const c = this._center();

    // camera frustum (from last frame's camera; good enough for spawn tests and culling)
    const cam = G.camera;
    cam.updateMatrixWorld();
    this._projView.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    this._frustum.setFromProjectionMatrix(this._projView);

    // streaming
    this._streamT -= dt;
    if (this._streamT <= 0) { this._streamT = 0.35; this._streamTraffic(c); }
    this._parkT -= dt;
    if (this._parkT <= 0) { this._parkT = 0.8; this._streamParked(c, false); }

    // controls
    const list = this.list;
    for (let i = 0; i < list.length; i++) {
      const v = list[i];
      v.lightsOn = lightsOn && !v.wrecked && (v.driver !== null || v.lastPlayerT > this.t - 8);
      v.distP = Math.hypot(v.position.x - c.x, v.position.z - c.z);
      if (v.wrecked) { this._ctrlIdle(v, 1); continue; }
      if (v.driver === 'player') this._ctrlPlayer(v, dt);
      else if (v.driver === 'ai' || v.driver === 'police') this._ctrlAI(v, dt);
      else this._ctrlIdle(v, v.lastPlayerT > this.t - 3 ? 0.12 : 0.9);
    }
    // physics
    for (let i = 0; i < list.length; i++) {
      const v = list[i];
      if (v.sleep) { v.speed = 0; continue; }
      const sub = v.driver === 'player' && Math.abs(v.speed) > 22 ? 2 : 1;
      for (let s = 0; s < sub; s++) this._physics(v, dt / sub);
    }
    this._carCollisions();
    this._pedHits(dt);
    // damage fx, wreck lifetime
    for (let i = list.length - 1; i >= 0; i--) this._fx(list[i], dt);
    if (this._jets?.length) this._hydrantJets(dt);
    this._render(dt);
    this.smoke.update(dt, cam, G.renderer, G);
    this.flame.update(dt, cam, G.renderer, G);
    this.fire.update(dt, cam, G.renderer, G);
    this.skids.update();
    this._lights(dt);
  }

  // --------------------------------------------------------------------------- controllers
  _ctrlIdle(v, brake) {
    const c = v.ctrl;
    v.indicator = 0; v.hazard = !v.wrecked && !v.parked && v.driver !== 'player' && v.health < 500 && v.lastPlayerT < this.t - 3;
    c.accel = 0; c.reverse = 0; c.brake = brake; c.handbrake = brake > 0.5; c.steer *= 0.9;
  }
  _ctrlPlayer(v, dt) {
    const G = this.G, c = v.ctrl;
    const P = G.player;
    if (G.state.phase !== 'playing' || !P || P.vehicle !== v) { v.assistYaw = 0; this._ctrlIdle(v, 0.5); return; }
    const inp = G.input?.drive?.() || { throttle: 0, steer: 0 };
    const hb = !!G.input?.held?.('handbrake');
    const vF = v.speed, S = v.spec;
    c.accel = 0; c.brake = 0; c.reverse = 0;
    const t = inp.throttle || 0;
    if (t > 0.05) { if (vF < -0.6) c.brake = t; else c.accel = t; }
    else if (t < -0.05) { if (vF > 0.6) c.brake = -t; else c.reverse = -t; }
    c.handbrake = hb;
    const sp = Math.abs(vF);
    let f = lerp(1, 0.3, smoothstep(4, 48, sp));
    if (v.drifting) f = Math.max(f, 0.65);
    c.steer = -(inp.steer || 0) * S.steer * f;
    // driving aid (hands off the wheel on a road): hold a straight line along the (axis-aligned) street, and
    // nudge the nose back parallel when it is drifting towards the kerb. Never fights a deliberate input.
    v.assistYaw = 0;
    const W = G.world;
    if (Math.abs(inp.steer || 0) < 0.05 && !hb && !v.drifting && sp > 5 && !v.airborne && W?.isRoad && W.isRoad(v.position.x, v.position.z)) {
      const q = Math.round(v.heading / (Math.PI / 2)) * (Math.PI / 2);
      const err = wrapAngle(q - v.heading);
      if (Math.abs(err) < 0.27) {
        const fx = Math.sin(v.heading), fz = Math.cos(v.heading), nose = v.length / 2 + 1.5 + sp * 0.3;
        const kerb = !W.isRoad(v.position.x + fx * nose, v.position.z + fz * nose);
        if (kerb || Math.abs(err) < 0.07) v.assistYaw = clamp(err * (kerb ? 2.4 : 1.5), -0.4, 0.4);
      }
    }
    // exhaust pops when lifting off at high revs
    const lift = (v._prevAccel || 0) > 0.8 && c.accel < 0.2 && vF > 16;
    v._prevAccel = c.accel;
    if (lift && (v.type === 'sports' || v.type === 'muscle' || v.type === 'police' || v.type === 'bike') && Math.random() < 0.85) this._backfire(v);
    v.hornOn = !!G.input?.held?.('horn');
    if (v.hornOn) this._honkNear(v);
  }

  _ctrlAI(v, dt) {
    const ai = v.ai, c = v.ctrl;
    if (v.stopRequested) { this._ctrlIdle(v, 1); return; }
    const mode = ai.mode || 'traffic';
    if (mode === 'none') { if (this.t - v._extT > 0.25) this._ctrlIdle(v, 0.4); return; }
    if (mode === 'park') { this._ctrlIdle(v, 1); return; }
    if (mode === 'chase' || mode === 'flee' || (mode !== 'traffic' && ai.target)) {
      if (this.t - v._extT < 0.15) return; // driven externally this frame
      const tg = ai.target;
      const tp = tg?.position || tg;
      if (tp && typeof tp.x === 'number') {
        if (mode === 'flee') {
          const dx = v.position.x - tp.x, dz = v.position.z - tp.z, d = Math.hypot(dx, dz) || 1;
          this.driveToward(v, v.position.x + dx / d * 60, v.position.z + dz / d * 60, dt, { aggressive: true });
        } else {
          // lead the target a little for ramming
          const tv = tg.velocity || tg.vehicle?.velocity;
          const lead = tv ? clamp(Math.hypot(tp.x - v.position.x, tp.z - v.position.z) / 30, 0, 1.2) : 0;
          this.driveToward(v, tp.x + (tv ? tv.x * lead : 0), tp.z + (tv ? tv.z * lead : 0), dt, { aggressive: true });
        }
        v._extT = -10;
        return;
      }
      if (mode !== 'traffic') { this._ctrlIdle(v, 0.6); return; }
    }
    this._ctrlTraffic(v, dt);
  }

  // lane polyline for the current road + the turn into the next one
  // narrow 12 m streets: hug the centre line a little so wide cars clear the kerb-parked ones
  _laneOff(v, road) { const lo = this.G.world?.laneOffset ?? 3; return road && road.width >= 20 ? lo + (v.ai.lane ? 3.4 : 0) : road && road.width < 14 ? lo - 0.35 : lo; }
  _nodeHalf(n, axis) { return axis === 'z' ? (n.wz || 12) / 2 : (n.wx || 12) / 2; }
  _chooseNext(from, to) {
    const nodes = this.G.world.nodes, T = nodes[to];
    const opts = T.links.filter((l) => l !== from);
    if (!opts.length) return from;
    const F = nodes[from];
    const dx = Math.sign(T.x - F.x), dz = Math.sign(T.z - F.z);
    let straight = null;
    for (const l of opts) { const N = nodes[l]; if (Math.sign(N.x - T.x) === dx && Math.sign(N.z - T.z) === dz) straight = l; }
    if (straight !== null && Math.random() < 0.55) return straight;
    return opts[Math.floor(Math.random() * opts.length)];
  }
  _buildPath(v) {
    const ai = v.ai, W = this.G.world, nodes = W.nodes;
    const A = nodes[ai.from], B = nodes[ai.to];
    if (ai.next === undefined || ai.next === null) ai.next = this._chooseNext(ai.from, ai.to);
    const C = nodes[ai.next];
    const r1 = this._edge(ai.from, ai.to), r2 = this._edge(ai.to, ai.next);
    const ax1 = r1?.axis || (Math.abs(B.x - A.x) > Math.abs(B.z - A.z) ? 'x' : 'z');
    const ax2 = r2?.axis || (Math.abs(C.x - B.x) > Math.abs(C.z - B.z) ? 'x' : 'z');
    const d1x = Math.sign(B.x - A.x), d1z = Math.sign(B.z - A.z);
    const d2x = Math.sign(C.x - B.x), d2z = Math.sign(C.z - B.z);
    const o1 = this._laneOff(v, r1), o2 = this._laneOff(v, r2);
    const R1x = -d1z, R1z = d1x, R2x = -d2z, R2z = d2x; // right vectors
    const hA = this._nodeHalf(A, ax1), hB1 = this._nodeHalf(B, ax1), hB2 = this._nodeHalf(B, ax2), hC = this._nodeHalf(C, ax2);
    const zebB = B.links.length >= 3 ? 4.6 : 0.6, zebC = C.links.length >= 3 ? 4.6 : 0.6;
    const pts = ai.path || (ai.path = []);
    pts.length = 0;
    const P = (x, z) => pts.push({ x, z });
    P(A.x + d1x * hA + R1x * o1, A.z + d1z * hA + R1z * o1);                    // S
    P(B.x - d1x * (hB1 + zebB) + R1x * o1, B.z - d1z * (hB1 + zebB) + R1z * o1); // E (stop line)
    const E = pts[1];
    const S2x = B.x + d2x * (hB2 + 0.5) + R2x * o2, S2z = B.z + d2z * (hB2 + 0.5) + R2z * o2;
    const dot = d1x * d2x + d1z * d2z;
    ai.turn = dot > 0.5 ? 0 : dot < -0.5 ? 2 : ((d1x * d2z - d1z * d2x) > 0 ? -1 : 1); // 1 = left, -1 = right (heading convention)
    if (dot < -0.5) { // U-turn
      P(B.x + R1x * o1 * 0.4, B.z + R1z * o1 * 0.4);
      P(B.x - R1x * o1 * 0.4, B.z - R1z * o1 * 0.4);
    } else if (dot < 0.5) { // corner
      const Kx = ax1 === 'z' ? E.x : S2x, Kz = ax1 === 'z' ? S2z : E.z;
      const mx = (E.x + Kx) / 2, mz = (E.z + Kz) / 2, nx = (Kx + S2x) / 2, nz = (Kz + S2z) / 2;
      const wb = v.meta.wb || 2.6;
      if (wb > 3.0) {
        // long wheelbase: swing wide (apex pushed out past the lane corner) so the rear axle stays off the kerb
        const ix = E.x + S2x - Kx, iz = E.z + S2z - Kz; // inner corner of the turn
        const ol = Math.hypot(Kx - ix, Kz - iz) || 1;
        const push = (wb - 2.6) * 0.8 * (ai.turn === -1 ? 1 : 0.4);
        const ox = (Kx - ix) / ol * push, oz = (Kz - iz) / ol * push;
        P(lerp(E.x, Kx, 0.7) + ox * 0.5, lerp(E.z, Kz, 0.7) + oz * 0.5);
        P(Kx + ox, Kz + oz);
        P(lerp(Kx, S2x, 0.3) + ox * 0.5, lerp(Kz, S2z, 0.3) + oz * 0.5);
      } else {
        P(lerp(mx, Kx, 0.5), lerp(mz, Kz, 0.5));
        P(lerp(Kx, nx, 0.5), lerp(Kz, nz, 0.5));
      }
    }
    ai.adv = pts.length;                                                       // index of S2
    P(S2x, S2z);
    P(C.x - d2x * (hC + zebC) + R2x * o2, C.z - d2z * (hC + zebC) + R2z * o2);   // E2
    ai.seg = 0;
    ai.axis = ax1;
    ai.road = r1;
    ai.yellowGo = false;
    const w = Math.max(r1?.width || 12, 12);
    ai.cruise = (w >= 20 ? 21 : w >= 18 ? 15 : 12.5) * ai.aggr;
  }
  _advancePath(v) {
    const ai = v.ai;
    ai.from = ai.to; ai.to = ai.next; ai.next = null;
    this._buildPath(v);
  }
  _attach(v) {
    const W = this.G.world;
    if (!W?.roads?.length || !W.nodes?.length) return false;
    const px = v.position.x, pz = v.position.z, fx = Math.sin(v.heading), fz = Math.cos(v.heading);
    let best = null, bd = Infinity;
    for (const r of W.roads) {
      const vx = r.bx - r.ax, vz = r.bz - r.az, L2 = vx * vx + vz * vz || 1;
      const t = clamp(((px - r.ax) * vx + (pz - r.az) * vz) / L2, 0, 1);
      const d = Math.hypot(r.ax + vx * t - px, r.az + vz * t - pz);
      if (d < bd) { bd = d; best = r; }
    }
    if (!best || bd > 40) return false;
    const fwd = (best.bx - best.ax) * fx + (best.bz - best.az) * fz >= 0;
    v.ai.from = fwd ? best.a : best.b; v.ai.to = fwd ? best.b : best.a; v.ai.next = null;
    this._buildPath(v);
    return true;
  }

  _ctrlTraffic(v, dt) {
    const G = this.G, ai = v.ai, c = v.ctrl, S = v.spec, W = G.world;
    if (!W?.nodes?.length) { this._ctrlIdle(v, 1); return; }
    if (!ai.path || ai.from === undefined) { if (!this._attach(v)) { this._ctrlIdle(v, 1); return; } }
    const px = v.position.x, pz = v.position.z, pts = ai.path;
    // progress along the polyline
    let projX = px, projZ = pz, projD = Infinity;
    for (let guard = 0; guard < 6; guard++) {
      const i = ai.seg, a = pts[i], b = pts[i + 1];
      if (!b) break;
      const vx = b.x - a.x, vz = b.z - a.z, L2 = vx * vx + vz * vz || 1;
      const t = ((px - a.x) * vx + (pz - a.z) * vz) / L2;
      const tc = clamp(t, 0, 1);
      projX = a.x + vx * tc; projZ = a.z + vz * tc; projD = Math.hypot(projX - px, projZ - pz);
      if (t >= 1 && i + 1 < pts.length - 1) {
        ai.seg++;
        if (ai.seg >= ai.adv) { this._advancePath(v); }
        continue;
      }
      break;
    }
    if (projD > 22) { this._attach(v); }
    // lookahead target
    const sp = Math.max(0, v.speed);
    let la = clamp(4.5 + sp * 0.5, 5, 17);
    let tx = projX, tz = projZ;
    {
      let i = ai.seg, cx = projX, cz = projZ;
      while (la > 0 && i < pts.length - 1) {
        const b = pts[i + 1];
        const d = Math.hypot(b.x - cx, b.z - cz);
        if (d >= la) { tx = cx + (b.x - cx) / d * la; tz = cz + (b.z - cz) / d * la; la = 0; break; }
        la -= d; cx = b.x; cz = b.z; tx = cx; tz = cz; i++;
      }
    }
    // panic swerve
    const panic = (ai.panic || 0) > 0;
    if (panic) { ai.panic -= dt; const sw = Math.sin(this.t * 2.3 + v.id) * 1.2; tx += Math.cos(v.heading) * sw; tz -= Math.sin(v.heading) * sw; }
    if (ai.overtake > 0) {
      // swing out into the opposite lane until the blocker is behind us
      ai.overtake -= dt;
      const off = ai.overOff || 6, blk = ai.overBlk;
      const a0 = pts[ai.seg], b0 = pts[ai.seg + 1] || a0;
      const sl = Math.hypot(b0.x - a0.x, b0.z - a0.z);
      const lfx = sl > 0.5 ? (b0.z - a0.z) / sl : Math.cos(v.heading), lfz = sl > 0.5 ? -(b0.x - a0.x) / sl : -Math.sin(v.heading); // left of the lane
      tx += lfx * off; tz += lfz * off;
      if (blk && !blk.removed) {
        const ahead = (blk.position.x - px) * Math.sin(v.heading) + (blk.position.z - pz) * Math.cos(v.heading);
        const passed = ahead < -(v.length + blk.length) / 2 - 2.5;
        if (passed) ai.overtake = Math.min(ai.overtake, 0.4); // clear of it: tuck back in
        else if (ai.overtake < 1 && (ai.overTotal || 0) < 12) ai.overtake = 1;
      }
      ai.overTotal = (ai.overTotal || 0) + dt;
      if (ai.overtake <= 0) { ai.overBlk = null; ai.overTotal = 0; }
    }
    // pure pursuit steering
    const h = v.heading, sh = Math.sin(h), ch = Math.cos(h);
    const dx = tx - px, dz = tz - pz;
    const lz = dx * sh + dz * ch, lx = dx * ch - dz * sh;
    const ld2 = Math.max(4, lx * lx + lz * lz);
    let steer = Math.atan(2 * lx * v.meta.wb / ld2);
    if (lz < 0) steer = Math.sign(lx || 1) * S.steer; // target behind: full lock
    // kerb feelers: a front corner about to leave the tarmac (long vehicles cutting a corner, a swerve) steers
    // back towards the road
    if (W.isRoad && v.speed > 1.5 && v.distP < 160) {
      const nose = v.length / 2 + 0.6 + v.speed * 0.12, side = v.width / 2 + 0.15;
      const cxN = px + sh * nose, czN = pz + ch * nose;
      const offL = !W.isRoad(cxN + ch * side, czN - sh * side), offR = !W.isRoad(cxN - ch * side, czN + sh * side);
      if (offL !== offR) steer += (offR ? 1 : -1) * S.steer * 0.45;
    }
    c.steer = clamp(steer, -S.steer, S.steer);

    // target speed
    let vt = ai.cruise * (panic ? 1.65 : 1);
    const inStop = ai.seg === 0;
    const E = pts[1];
    const distStop = inStop ? Math.hypot(E.x - projX, E.z - projZ) : Infinity;
    const long = (v.meta.wb || 2.6) > 3.0;
    if (ai.turn !== 0) {
      if (inStop && distStop < 30) vt = Math.min(vt, (long ? 5 : 6.5) + distStop * 0.35);
      if (!inStop && ai.seg < ai.adv) vt = Math.min(vt, ai.turn === 2 ? 4 : long ? 5.5 : 7.5);
    }
    if (ai.overtake > 0) vt = Math.min(vt, 10);
    // traffic light: stop on red; on yellow only go if we can no longer stop comfortably (and stick to it)
    let redStop = false;
    if (inStop && !panic && distStop < 45 && W.trafficLightState) {
      const st = W.trafficLightState(ai.to, ai.axis);
      let stop = st === 'red';
      if (st === 'yellow') {
        if (!ai.yellowGo) {
          const vF0 = Math.max(0, v.speed);
          if (distStop < vF0 * vF0 / (2 * 5.5) + 0.5 && distStop < 14) ai.yellowGo = true; else stop = true;
        }
      } else if (st === 'green') ai.yellowGo = false;
      if (stop) {
        redStop = true;
        vt = Math.min(vt, Math.sqrt(2 * 3.5 * Math.max(0, distStop - 0.8)));
        if (distStop < 1.2) vt = 0;
      }
    } else if (ai.seg === 1 && !panic && !ai.yellowGo && W.trafficLightState && v.speed < 3) {
      // crept just past the stop line while braking: still hold for the red
      const past = Math.hypot(projX - E.x, projZ - E.z);
      const st = past < 2.5 ? W.trafficLightState(ai.to, ai.axis) : 'green';
      if (st !== 'green') { redStop = true; vt = 0; }
    }
    // junction clearance at every junction: crossing traffic still in the box, oncoming traffic for a
    // left turn, and right of way at unsignalled junctions
    if (inStop && !panic && !redStop && distStop < 14) {
      const B = W.nodes[ai.to];
      if (B && B.links.length >= 3 && this._mustYield(v, B, distStop)) {
        vt = Math.min(vt, Math.sqrt(2 * 4 * Math.max(0, distStop - 0.6)));
        if (distStop < 1.2) vt = 0;
        redStop = true;
      }
    }
    // obstacles ahead (cars, player, peds) along the steering direction (follows the turn arc in junctions)
    // (while swinging out around a blocker the blocker itself is checked separately, with a tight margin,
    // otherwise the wide corridor would pin us behind it and we could never turn out)
    const dirL = Math.hypot(dx, dz) || 1;
    const ign = ai.overtake > 0 && ai.overBlk && !ai.overBlk.removed ? ai.overBlk : null;
    const ob = this._ahead(v, dx / dirL, dz / dirL, panic ? 18 : 34, 0, false, ign);
    let blockedBy = null;
    const obj = ob.obj, obGap = ob.gap, obSpeed = ob.speed, obWhat = ob.what;
    if (obGap < Infinity) {
      // leave a car length behind something that is not going anywhere: room to pull out around it
      const parkedUp = obSpeed < 0.5 && (obWhat === 'static' || (obWhat === 'player' && !(obj && this._playerQueued(obj))));
      const minGap = panic ? 1.2 : parkedUp ? 4.6 : 2.6;
      const vo = Math.max(0, obSpeed);
      const lim = Math.max(0, (obGap - minGap) * 0.9 + vo * 0.85);
      if (lim < vt) { vt = lim; blockedBy = obWhat; }
      if (obGap < minGap) vt = 0;
    }
    if (ign) {
      const bx = ign.position.x - px, bz = ign.position.z - pz;
      const al = bx * sh + bz * ch, la = bx * ch - bz * sh;
      const ofx = Math.sin(ign.heading), ofz = Math.cos(ign.heading);
      const alongExt = Math.abs(ofx * sh + ofz * ch) * ign.length / 2 + Math.abs(-ofz * sh + ofx * ch) * ign.width / 2;
      const latExt = Math.abs(ofx * ch - ofz * sh) * ign.length / 2 + Math.abs(ofz * ch + ofx * sh) * ign.width / 2;
      if (al > 0 && Math.abs(la) < v.width / 2 + latExt + 0.1 && al - v.length / 2 - alongExt < 0.8) {
        vt = 0;
        ai.squeezeT = (ai.squeezeT || 0) + dt;
        if (ai.squeezeT > 1.2 && !(ai.revT > 0)) { ai.revT = 1.3; ai.revSteer = -0.25 * Math.sign(ai.overOff || 1); ai.squeezeT = 0; ai.overtake = Math.max(ai.overtake, 3); }
      } else ai.squeezeT = 0;
    }
    // queued = waiting for a light / junction, or behind someone who is (so nobody overtakes a red-light queue).
    // When the obstacle sits before the stop line it is the obstacle, not the light, that holds us.
    const blkQueued = blockedBy === 'car' ? !!obj?.ai?.queued : blockedBy === 'player' && obj ? this._playerQueued(obj) : false;
    const obFirst = !!blockedBy && obGap < distStop - 1;
    const waitLight = redStop && !obFirst;
    ai.queued = waitLight || blkQueued;
    ai.blockedBy = blockedBy; ai.holding = redStop;
    if ((ai.stunT || 0) > 0) { ai.stunT -= dt; vt = 0; }
    // throttle / brake
    const vF = v.speed;
    const err = vt - vF;
    c.handbrake = false; c.reverse = 0;
    if ((ai.revT || 0) > 0) {
      ai.revT -= dt; c.accel = 0; c.brake = 0; c.reverse = 0.7;
      c.steer = ai.revSteer !== undefined && ai.revSteer !== null ? ai.revSteer * S.steer : -c.steer;
      if (ai.revT <= 0) ai.revSteer = null;
    }
    else if (vF < -0.4) { c.accel = 0; c.brake = 1; } // rolling backwards after a reverse: stop first
    else if (vt < 0.3 && vF < 1.2) { c.accel = 0; c.brake = 1; }
    else if (err > 0) { c.accel = clamp(err * 0.35 + 0.12, 0, panic ? 1 : 0.85); c.brake = 0; }
    else { c.accel = 0; c.brake = clamp(-err * 0.22, 0, 1); }
    // indicators: signal the turn while approaching / crossing the junction, the overtake, hazards after a knock
    v.indicator = ai.overtake > 0 ? 1 : (ai.turn === 1 || ai.turn === -1) && ((inStop && distStop < 38) || (!inStop && ai.seg < ai.adv)) ? ai.turn : 0;
    v.hazard = (ai.stunT || 0) > 0 || v.health < 350;
    // stuck handling / honking
    const wantsGo = vt > 2.5 || (blockedBy && !waitLight);
    if (wantsGo && Math.abs(vF) < 0.6) ai.stuckT = (ai.stuckT || 0) + dt; else ai.stuckT = Math.max(0, (ai.stuckT || 0) - dt * 2);
    if (blockedBy && !blkQueued && !waitLight && ai.stuckT > 1.8 && this.t > v.honkT && v.distP < 90) {
      v.honkT = this.t + 3 + Math.random() * 4;
      this.G.audio?.play?.('horn', { position: v.position, volume: 0.55, pitch: 0.85 + (v.id % 5) * 0.06 });
    }
    // drive around something that is not going anywhere: a parked / abandoned car, the player's stopped
    // car (or the player on foot), a car that has not moved for a while (and is not queueing)
    // overtaking and something comes the other way: abort, tuck back in behind
    if (ai.overtake > 0 && (blockedBy === 'car' || blockedBy === 'player') && obSpeed < -1 && obGap < 25) { ai.overtake = 0; ai.overBlk = null; ai.overTotal = 0; }
    // nose to nose with another car (e.g. one that was overtaking): the higher id backs off
    if (blockedBy === 'car' && obj && ai.stuckT > 3 && !(ai.revT > 0) && obj.id < v.id
      && Math.cos(obj.heading - v.heading) < -0.5 && obGap < 6) { ai.revT = 1.6; ai.overtake = 0; ai.stuckT = 0; }
    if (blockedBy === 'car' && Math.abs(obSpeed) < 0.5 && !blkQueued && !(obj?.ai?.overtake > 0)) ai.slowBlockT = (ai.slowBlockT || 0) + dt; else ai.slowBlockT = 0;
    const deadBlock = blockedBy === 'static' || (blockedBy === 'player' && !blkQueued) || (blockedBy === 'car' && ai.slowBlockT > 4) || (blockedBy === 'ped' && ai.stuckT > 7);
    // with a red light just past the obstacle, wait for green (no overtaking into a junction that is about to stop us)
    const roomBeforeLight = !redStop || obGap + v.length + 12 < distStop;
    const wait = blockedBy === 'ped' ? 7 : blockedBy === 'player' ? 3 : 2.5;
    if (deadBlock && !waitLight && roomBeforeLight && ai.stuckT > wait && !(ai.overtake > 0) && !(ai.revT > 0)) {
      // wide avenue: hop into the other lane of our own direction; narrow street: borrow the oncoming lane
      const wide = (ai.road?.width || 12) >= 20;
      const off = wide ? (ai.lane ? 3.4 : -3.4) : this._laneOff(v, ai.road) * 2;
      const probe = this._ahead(v, sh, ch, 34, off, true); // the other lane must be clear of (oncoming) traffic
      const clear = probe.gap === Infinity || (probe.what === 'ped' && probe.gap > 6) || (wide && probe.speed > 3 && probe.gap > 8);
      if (clear) {
        ai.overtake = 6; ai.overOff = off; ai.overBlk = obj || null; ai.overTotal = 0; ai.stuckT = 0;
        if (obGap < 4) { ai.revT = 1.1; ai.revSteer = -0.25 * Math.sign(off); } // back up a little, nose towards the gap
      } else if (ai.stuckT > wait + 6 && obGap < 4) { ai.revT = 1.2; ai.stuckT = wait - 1; } // shuffle and look again
    }
    if (!blockedBy && ai.stuckT > 3.5 && vt > 2) { ai.revT = 1.4; ai.stuckT = 0; }
    if (!v.visible && !v.persistent && (ai.stuckT > 25 || (ai.stuckT > 12 && v.distP > 8))) v.despawnMe = true;
  }

  // must a car waiting at the stop line of junction B hold back?
  _mustYield(v, B, distStop) {
    const ai = v.ai, nodes = this.G.world.nodes, A = nodes[ai.from];
    if (!A) return false;
    const d1x = Math.sign(B.x - A.x), d1z = Math.sign(B.z - A.z);
    const hx = (B.wx || 12) / 2 + 0.8, hz = (B.wz || 12) / 2 + 0.8;
    const halfOwn = d1x !== 0 ? hx : hz, halfCross = d1x !== 0 ? hz : hx;
    const left = ai.turn === 1;
    const myTTA = distStop / Math.max(1, v.speed);
    for (const o of this.list) {
      if (o === v || o.sleep || o.wrecked) continue;
      const ox = o.position.x - B.x, oz = o.position.z - B.z;
      if (Math.abs(ox) > 50 || Math.abs(oz) > 50) continue;
      const sp = Math.hypot(o.velocity.x, o.velocity.z);
      if (sp < 1) continue;
      const ux = o.velocity.x / sp, uz = o.velocity.z / sp;
      const along = ux * d1x + uz * d1z; // +1 same way, -1 oncoming, ~0 crossing
      const ext = o.length * 0.4;
      if (Math.abs(ox) < hx + ext && Math.abs(oz) < hz + ext) { // inside the box
        if (Math.abs(along) < 0.7) return true;
        if (left && along < -0.7) return true;
        continue;
      }
      // where is it relative to the node: f = past the node along our direction, l = across
      const f = ox * d1x + oz * d1z, l = ox * -d1z + oz * d1x;
      if (left && along < -0.7 && f > 0 && f < halfOwn + 26 && Math.abs(l) < 9) return true; // oncoming
      if (Math.abs(along) < 0.5) {
        const toBox = -(ox * ux + oz * uz) - halfCross, lat = Math.abs(ox * -uz + oz * ux);
        if (toBox > 0 && toBox < 16 && lat < 9) {
          // a crossing car that can no longer stop (running the light): let it through
          if (sp > 3.5 && toBox < Math.max(5, sp * sp / 9)) return true;
          // unsignalled: first come, first served (ties: lower id goes)
          const tta = toBox / sp;
          if (!B.hasLight && (tta < myTTA - 0.25 || (Math.abs(tta - myTTA) <= 0.25 && o.id < v.id))) return true;
        }
      }
    }
    return false;
  }

  // the player's car is waiting in traffic (red light ahead or a car right in front): do not overtake it
  _playerQueued(P) {
    if (!P || !P.position) return false;
    if (this._pqT === this.t) return this._pqV;
    this._pqT = this.t;
    let q = false;
    if (P.velocity && P.heading !== undefined) {
      const fx = Math.sin(P.heading), fz = Math.cos(P.heading);
      const save = this._aheadOut; this._aheadOut = null;
      const r = this._ahead(P, fx, fz, 10);
      this._aheadOut = save;
      if (r.gap < 7 && r.what === 'car') q = true;
      const W = this.G.world, n = W?.nearestNode?.(P.position.x, P.position.z);
      if (!q && n && n.hasLight) {
        const dx = n.x - P.position.x, dz = n.z - P.position.z, f = dx * fx + dz * fz;
        const axis = Math.abs(fx) > Math.abs(fz) ? 'x' : 'z';
        if (f > 0 && f < 34 && W.trafficLightState(n, axis) !== 'green') q = true;
      }
    }
    this._pqV = q;
    return q;
  }

  // nearest obstacle in a corridor along (dx,dz); lat shifts the corridor to the left (overtake probe).
  // Uses each obstacle's oriented footprint, so a long truck crossing in front is caught by its body.
  _ahead(v, dx, dz, range, lat = 0, movingOnly = false, ignore = null) {
    const out = this._aheadOut || (this._aheadOut = { gap: Infinity, speed: 0, what: null, obj: null });
    out.gap = Infinity; out.speed = 0; out.what = null; out.obj = null;
    const rx = -dz, rz = dx; // corridor "right" (unit, perpendicular)
    const px = v.position.x + dz * lat, pz = v.position.z - dx * lat; // left of (dx,dz) is (dz,-dx)
    const hw = v.width / 2, hl = v.length / 2;
    for (const o of this.list) {
      if (o === v || o === ignore || (movingOnly && (o.sleep || Math.abs(o.speed) < 0.5))) continue;
      const ox = o.position.x - px, oz = o.position.z - pz;
      if (Math.abs(ox) > range + 8 || Math.abs(oz) > range + 8) continue;
      const ofx = Math.sin(o.heading), ofz = Math.cos(o.heading);
      const ohl = o.length / 2, ohw = o.width / 2;
      const alongExt = Math.abs(ofx * dx + ofz * dz) * ohl + Math.abs(-ofz * dx + ofx * dz) * ohw;
      const latExt = Math.abs(ofx * rx + ofz * rz) * ohl + Math.abs(-ofz * rx + ofx * rz) * ohw;
      const along = ox * dx + oz * dz;
      if (along + alongExt < 0 || along - alongExt > range) continue;
      const stat = o.sleep || o.wrecked || o.driver === null;
      if (Math.abs(ox * rx + oz * rz) > hw + latExt + (stat ? 0.02 : 0.35)) continue; // kerb-parked cars sit just clear of the lane
      const gap = along - hl - alongExt;
      if (gap < out.gap && along > 0) {
        out.gap = gap; out.obj = o;
        out.speed = o.velocity.x * dx + o.velocity.z * dz;
        out.what = stat ? 'static' : o.driver === 'player' ? 'player' : 'car';
      }
    }
    const P = this.G.player;
    if (P && !P.vehicle && P.alive !== false && P.position) {
      const ox = P.position.x - px, oz = P.position.z - pz;
      const along = ox * dx + oz * dz, la = Math.abs(ox * rx + oz * rz);
      if (along > 0 && along < range && la < hw + 0.9) { const gap = along - hl - 0.5; if (gap < out.gap) { out.gap = gap; out.speed = 0; out.what = 'player'; out.obj = null; } }
    }
    const peds = this.G.npcs?.list;
    if (peds && v.distP < 140) {
      for (const p of peds) {
        if (!p || p.alive === false || !p.position) continue;
        const ox = p.position.x - px, oz = p.position.z - pz;
        if (Math.abs(ox) > 16 || Math.abs(oz) > 16) continue;
        const along = ox * dx + oz * dz, la = Math.abs(ox * rx + oz * rz);
        if (along > 0 && along < 14 && la < hw + 0.8) { const gap = along - hl - 0.4; if (gap < out.gap) { out.gap = gap; out.speed = 0; out.what = 'ped'; out.obj = null; } }
      }
    }
    return out;
  }

  _honkNear(v) {
    // player honking makes nearby peds/cars react a little (cars ahead speed up / move)
    if (this.t - (v._honkReact || 0) < 0.5) return;
    v._honkReact = this.t;
    const fx = Math.sin(v.heading), fz = Math.cos(v.heading);
    for (const o of this.list) {
      if (o === v || o.driver !== 'ai') continue;
      const dx = o.position.x - v.position.x, dz = o.position.z - v.position.z;
      const along = dx * fx + dz * fz;
      if (along > 0 && along < 14 && Math.abs(dx * fz - dz * fx) < 2.5 && o.ai.stuckT > 0) o.ai.overtake = 2.5;
    }
  }

  _panicAt(pos, radius, shooter) {
    if (!pos) return;
    for (const v of this.list) {
      if (v.driver !== 'ai') continue;
      const d = Math.hypot(v.position.x - pos.x, v.position.z - pos.z);
      if (d < radius) {
        v.ai.panic = 8 + Math.random() * 6;
        if (d < radius * 0.5 && this.t > v.honkT) { v.honkT = this.t + 2 + Math.random() * 3; this.G.audio?.play?.('horn', { position: v.position, volume: 0.6, pitch: 1 + Math.random() * 0.2 }); }
      }
    }
  }
  // horizontal = also push sideways (only when combat.explosion did not already push the cars)
  _blast(pos, radius, src, horizontal) {
    if (!pos) return;
    for (const v of this.list) {
      if (v === src) continue;
      const dx = v.position.x - pos.x, dz = v.position.z - pos.z, d = Math.hypot(dx, dz);
      if (d > radius * 1.6 || d < 0.01) continue;
      const k = (1 - d / (radius * 1.6)) * 9 * Math.min(2, 1800 / v.mass);
      v.sleep = false;
      if (horizontal) { v.velocity.x += dx / d * k; v.velocity.z += dz / d * k; }
      v.yawRate += (Math.random() - 0.5) * k * 0.4;
      if (!v.airborne && k > 3) { v.airborne = true; v.vy = Math.max(v.vy, k * 0.45); }
      v.bounceV += k * 0.3;
    }
  }

  _onPlayerEnter(v) {
    if (!v) return;
    const G = this.G;
    v.playerUsed = true; v.sleep = false; v.stopRequested = false;
    if (v.ai) v.ai.mode = v.ai.mode === 'park' ? 'traffic' : v.ai.mode;
    if (v.parked) {
      v.parked = false;
      if (v.spot) { v.spot.v = null; v.spot.gone = true; v.spot = null; }
      if (v.locked) {
        G.audio?.play?.('glass', { position: v.position });
        G.hud?.notify?.('Ventanilla rota: has forzado el coche', 1800);
        G.events?.emit?.('crime', { type: 'carTheft', position: v.position.clone(), severity: 1, vehicle: v });
        v.locked = false;
      }
    }
  }

  _doorWorld(v) {
    const h = v.heading, ch = Math.cos(h), sh = Math.sin(h);
    const lx = v.width / 2 + 0.7, lz = v.seat.z;
    return { x: v.position.x + lx * ch + lz * sh, z: v.position.z - lx * sh + lz * ch };
  }

  // --------------------------------------------------------------------------- physics
  _groundAt(x, z) {
    const ramps = this.G.world?.ramps;
    let gy = 0, slope = 0, rh = 0;
    if (ramps) for (const r of ramps) {
      const dx = x - r.x, dz = z - r.z;
      if (Math.abs(dx) > r.length + 3 || Math.abs(dz) > r.length + 3) continue;
      const s = Math.sin(r.heading), c = Math.cos(r.heading);
      const along = dx * s + dz * c, across = dx * c - dz * s;
      const hl = r.length / 2;
      if (Math.abs(across) > r.width / 2 + 0.4 || along < -hl || along > hl) continue;
      const y = (along + hl) / r.length * r.height;
      if (y > gy) { gy = y; slope = r.height / r.length; rh = r.heading; }
    }
    this._gSlope = slope; this._gHead = rh;
    return gy;
  }

  _physics(v, dt) {
    const G = this.G, W = G.world, S = v.spec, c = v.ctrl;
    const h0 = v.heading, sh = Math.sin(h0), ch = Math.cos(h0);
    let vx = v.velocity.x, vz = v.velocity.z;
    let vF = vx * sh + vz * ch, vL = vx * ch - vz * sh;
    const absF = Math.abs(vF);
    v.steer = damp(v.steer, c.steer, v.driver === 'player' ? 9 : 6, dt);
    let longAcc = 0;
    const prevF = vF;
    if (v.sinking) {
      vF *= Math.exp(-2.2 * dt); vL *= Math.exp(-2.2 * dt); v.yawRate *= Math.exp(-2 * dt);
    } else if (v.flipped && !v.airborne) {
      // on its roof: scrapes to a halt, no drive
      const k = Math.exp(-2.6 * dt);
      vF *= k; vL *= k; v.yawRate *= Math.exp(-3 * dt);
      if (Math.abs(vF) < 0.3) vF = 0;
      v.drifting = false; v.braking = false; v.reversing = false;
      if (Math.hypot(vF, vL) > 3 && Math.random() < 0.4 && v.distP < 60) this._sparks(v.position.x, 0.2, v.position.z, 1);
    } else if (!v.airborne) {
      let a = 0;
      const healthK = v.health < 150 ? 0.45 : v.health < 350 ? 0.8 : 1;
      if (c.accel > 0 && vF > -0.6) {
        const x = Math.max(0, vF) / S.top;
        a += S.accel * c.accel * Math.max(0, 1 - Math.pow(x, 1.6)) * healthK * (1 + 0.25 * (1 - Math.min(1, absF / 8)));
      }
      if (c.reverse > 0 && vF > -S.revTop) a -= S.accel * 0.55 * c.reverse;
      // in a slide much of the drive turns into wheelspin (handbrake locks the rear: almost none)
      if (a > 0) a *= lerp(1, c.handbrake ? 0.2 : 0.5, v.driftK || 0);
      vF += a * dt;
      // drift state (with hysteresis): handbrake, power oversteer or a big slip angle
      const spd0 = Math.hypot(vF, vL);
      const slip0 = Math.abs(Math.atan2(vL, Math.max(Math.abs(vF), 2.5)));
      if (c.handbrake && spd0 > 7) v.driftT = 0.45;
      // power oversteer: rear-heavy cars break loose with full throttle at full lock from low speed
      if (v.driver === 'player' && S.oversteer >= 0.4 && c.accel > 0.9 && vF > 5 && vF < 21 && Math.abs(c.steer) > S.steer * 0.72) {
        if (!v.drifting) v.yawRate += Math.sign(c.steer) * S.oversteer * 0.45;
        v.driftT = Math.max(v.driftT, 0.25);
      }
      v.driftT -= dt;
      const drifting = spd0 > 6 && (v.driftT > 0 || slip0 > (v.drifting ? 0.12 : 0.22));
      v.drifting = drifting;
      v.driftK = damp(v.driftK || 0, drifting ? 1 : 0, drifting ? 10 : 4, dt);
      const dk = v.driftK;
      // rolling + aero losses, slide scrub, engine braking when lifting off
      let dec = 0.32 + 0.018 * absF + Math.abs(vL) * 0.04 * dk;
      if (c.accel < 0.05 && c.brake === 0 && c.reverse === 0 && !c.handbrake) dec += (1.1 + 0.03 * absF) * (S.mass > 4000 ? 1.3 : v.meta.bike ? 0.8 : 1);
      let bd = 0;
      if (c.brake > 0) bd += S.brake * c.brake;
      if (c.handbrake) bd += 2.0 + 3.0 * (1 - smoothstep(0.1, 0.35, slip0)); // locked rear: stops well in a straight line, slides freely when sideways
      // being shoved by another car (the player pushing a stopped car): locked tyres skid, it gets pushed along
      const shoved = this.t - (v.shoveT ?? -9) < 0.3;
      if (shoved) bd = Math.min(bd, 6);
      dec += bd;
      if (W?.isRoad && v.distP < 200 && !W.isRoad(v.position.x, v.position.z) && !W.isSidewalk?.(v.position.x, v.position.z)) dec += 0.9 + absF * 0.02; // grass / sand
      const dv = dec * dt;
      if (Math.abs(vF) <= dv) vF = 0; else vF -= Math.sign(vF) * dv;
      // lateral grip: blends from full grip to a looser slide; part of the scrubbed lateral speed is
      // redirected along the heading (tyres push the car along its path) so slides keep their momentum
      const ovK = Math.min(1, S.oversteer * 1.6);
      const driftLat = S.grip * (c.handbrake ? 0.22 : lerp(0.5, 0.3, c.accel * ovK));
      let latK = lerp(S.grip, driftLat, dk);
      if (spd0 < 4) latK = Math.max(latK, 10);
      if (shoved) latK = Math.min(latK, 2.5);
      const sBefore = Math.hypot(vF, vL);
      vL *= Math.exp(-latK * dt);
      if (vF > 0.5) {
        const keep = lerp(0.45, 0.55 + 0.25 * c.accel, dk) * (c.handbrake ? 0.92 : 1);
        const sAfter = Math.hypot(vF, vL), sNew = lerp(sAfter, sBefore, keep);
        vF = Math.sqrt(Math.max(0, sNew * sNew - vL * vL));
      }
      const spd = Math.hypot(vF, vL);
      const slip = Math.atan2(vL, Math.max(Math.abs(vF), 2.5));
      const aSlip = Math.abs(slip);
      // yaw. Pinned against a wall the wheels still turn: steering pivots the car off it instead of the
      // contact zeroing the speed (and with it all yaw) every step
      let vYaw = vF;
      if (this.t - (v.wallT ?? -9) < 0.3 && Math.abs(vF) < 3) {
        const intent = c.accel > 0.1 ? c.accel : c.reverse > 0.1 ? -c.reverse : 0;
        if (intent) vYaw = Math.sign(intent) * Math.max(Math.abs(vF), 3 * Math.abs(intent));
      }
      let rT = vYaw * Math.tan(v.steer) / v.meta.wb;
      const latMax = S.latAcc * (1 + 0.7 * dk);
      const rMax = latMax / Math.max(spd, 1.5);
      rT = clamp(rT, -rMax, rMax);
      if (v.assistYaw && v.driver === 'player') rT += v.assistYaw * (1 - dk);
      if (dk > 0.01) {
        const sg = Math.sign(slip);
        rT *= 1 + dk * (c.handbrake ? 0.5 : 0.25);
        // throttle holds the slide (fades out as the angle gets deep)
        rT -= sg * c.accel * S.oversteer * 0.6 * smoothstep(0.08, 0.35, aSlip) * (1 - smoothstep(0.5, 0.85, aSlip)) * dk;
        // self-aligning past ~32°: the slide settles at 30-45° and countersteer catches it (weaker at low speed for handbrake turns)
        rT += sg * 3.2 * Math.max(0, aSlip - 0.55) * dk * (c.handbrake ? 0.4 : 1) * smoothstep(7, 15, spd);
      }
      const yawK = drifting ? 4.0 : spd < 3 ? 14 : 7.5;
      v.yawRate = damp(v.yawRate, rT, yawK, dt);
      longAcc = (vF - prevF) / dt;
      v.braking = c.brake > 0.05 || (c.handbrake && absF > 1) || (v.driver !== null && absF < 0.3 && c.brake > 0);
      v.reversing = vF < -0.3 && c.reverse > 0;
    } else {
      vF *= Math.exp(-0.05 * dt);
      v.yawRate *= Math.exp(-0.4 * dt);
      v.drifting = false;
      v.braking = c.brake > 0.05;
    }
    v.throttle = c.accel - c.brake;
    v.heading = h0 + v.yawRate * dt;
    // velocity recomposed in the OLD frame (the new heading creates slip next step)
    vx = vF * sh + vL * ch; vz = vF * ch - vL * sh;
    let nx = v.position.x + vx * dt, nz = v.position.z + vz * dt;

    // vertical: ramps, air, landing
    const gy = this._groundAt(nx, nz);
    if (!v.airborne) {
      if (gy > v.y + 0.75) { // ramp side / back = wall
        nx = v.position.x; nz = v.position.z; vx *= -0.3; vz *= -0.3;
        this._impact(v, Math.hypot(vF, vL) * 0.8, nx, nz);
      } else if (gy < v.y - 0.12) {
        v.airborne = true; // launched off the lip; keep vy
      } else {
        const ny = gy;
        v.vy = (ny - v.y) / dt;
        v.y = ny;
        if (this._gSlope > 0) {
          const along = Math.cos(v.heading - this._gHead);
          v.airPitch = damp(v.airPitch, -Math.atan(this._gSlope) * along, 12, dt);
        } else v.airPitch = damp(v.airPitch, 0, 10, dt);
      }
    }
    if (v.airborne) {
      v.vy -= GRAV * dt;
      v.y += v.vy * dt;
      const hs = Math.hypot(vx, vz);
      if (!v.exploded) v.airPitch = damp(v.airPitch, clamp(-Math.atan2(v.vy, Math.max(hs, 4)) * 0.7, -0.6, 0.6), 2.5, dt);
      if (v.exploded || v.rolling) { v.tiltX += v.tiltVX * dt; v.tiltZ += v.tiltVZ * dt; }
      const floor = v.sinking ? -9 : gy;
      if (v.y <= floor) {
        const imp = -v.vy;
        v.y = floor; v.airborne = false; v.vy = 0;
        v.bounceV -= Math.min(imp, 14) * 0.06;
        v.pitchV += v.airPitch * 3;
        if (v.exploded || v.rolling) {
          const up = Math.abs(wrapAngle(v.tiltZ)) > 1.6;
          v.tiltVX = 0; v.tiltVZ = 0; v.tiltX = clamp(wrapAngle(v.tiltX), -0.3, 0.3) * 0.5;
          v.tiltZ = up ? Math.PI : clamp(wrapAngle(v.tiltZ), -0.25, 0.25) * (v.exploded ? 1 : 0);
          if (v.rolling) {
            v.rolling = false;
            if (up && !v.exploded) { v.flipped = true; v.flipT = 0; v.rockT = 0; }
            else if (!up) v.flipped = false;
            G.audio?.play?.('crash', { position: v.position, volume: 0.8, pitch: 0.8 });
            if (v.distP < 80) { this._sparks(v.position.x, 0.3, v.position.z, 10); this._debris(v.position.x, 0.5, v.position.z, v); }
            this.damage(v, 60 + Math.random() * 60, { type: 'crash' });
          }
        }
        if (imp > 4 && v.driver === 'player') G.cameraRig?.shake?.(clamp(imp / 20, 0.15, 0.9), 0.35);
        if (imp > 6) {
          G.audio?.play?.('crash', { position: v.position, volume: clamp(imp / 16, 0.25, 0.9) });
          this._sparks(v.position.x, 0.2, v.position.z, Math.floor(imp));
        }
        if (imp > 10) this.damage(v, (imp - 10) * 22, { type: 'fall' });
      }
    }

    // world collisions (2-4 circles along the length)
    const doWorld = W?.collideCircle && (v.distP < 140 || v.driver === 'player' || v.driver === 'police');
    if (doWorld) {
      // circles along the length vs. the world boxes. Proper rigid-body contact: normal impulse with a little
      // restitution, Coulomb scrape friction bounded by the normal impulse (no sticky walls: the car slides along),
      // two passes so a corner pinned between two boxes settles without jitter.
      const n = v.nC, r = v.colR, hl = Math.max(0, v.length / 2 - r * 0.9);
      const h1 = v.heading, s1 = Math.sin(h1), c1 = Math.cos(h1);
      const maxH = v.airborne ? v.y + 0.2 : Infinity;
      const iM = 1 / v.mass, iI = 1 / v.inertia;
      let wv = v.yawRate, bestImp = 0, bx = 0, bz = 0, bThin = false, scrape = 0;
      for (let pass = 0; pass < 2; pass++) {
        let any = false;
        for (let i = 0; i < n; i++) {
          const off = n === 1 ? 0 : -hl + (2 * hl * i) / (n - 1);
          const cx = nx + s1 * off, cz = nz + c1 * off;
          const res = this._worldCircle(W, cx, cz, r, maxH, vx, vz, v);
          if (res.broke.length) {
            // knocked a street prop over: lose a little speed, small damage, a jolt
            for (const spec of res.broke) {
              const k = 1 - spec.speedLoss; vx *= k; vz *= k; wv *= 0.85;
              this.damage(v, spec.damage * (0.7 + Math.random() * 0.6), v.driver === 'player' ? { type: 'crash', byPlayerCar: true } : { type: 'crash' });
              v.bounceV += 0.25; v.rollV += (Math.random() - 0.5) * 0.5;
              if (v.distP < 80) this._sparks(cx, 0.6, cz, spec.tall ? 6 : 3);
              if (v.driver === 'player') G.cameraRig?.shake?.(spec.tall ? 0.35 : 0.18, 0.25);
            }
          }
          if (!res.hit) continue;
          any = true;
          nx += res.dx; nz += res.dz;
          const nxn = res.nx, nzn = res.nz;
          v.wallT = this.t; v.wallNX = nxn; v.wallNZ = nzn;
          // contact point (on the circle rim, after the push-out) relative to the car centre
          const px = cx + res.dx - nxn * r, pz = cz + res.dz - nzn * r;
          const rx = px - nx, rz = pz - nz;
          const vpx = vx + wv * rz, vpz = vz - wv * rx;
          const vn = vpx * nxn + vpz * nzn;
          if (vn >= 0) continue;
          const rn = rz * nxn - rx * nzn;
          const e = -vn > 3 ? (res.thin ? 0.12 : 0.2) : 0; // no bounce for slow pushes: kills contact jitter
          const j = -(1 + e) * vn / (iM + rn * rn * iI);
          vx += j * nxn * iM; vz += j * nzn * iM;
          wv += j * rn * iI * 0.6;
          // scrape friction (Coulomb, mu ≈ 0.3): bounded by the normal impulse, so a car pushed against a wall
          // keeps sliding along it instead of gluing to it
          const tx = -nzn, tz = nxn;
          const rt = rz * tx - rx * tz;
          const vt = (vx + wv * rz) * tx + (vz - wv * rx) * tz;
          let jt = -vt / (iM + rt * rt * iI);
          const jmax = 0.3 * j;
          jt = clamp(jt, -jmax, jmax);
          vx += jt * tx * iM; vz += jt * tz * iM;
          wv += jt * rt * iI * 0.5;
          if (-vn > bestImp) { bestImp = -vn; bx = px; bz = pz; bThin = res.thin; }
          scrape = Math.max(scrape, Math.abs(vt));
        }
        if (!any) break;
      }
      // a single crash = one impact (several circles / passes / sub-steps touching the same wall)
      if (bestImp > 2.5) this._impact(v, bestImp, bx, bz, null, false, bThin);
      if (scrape > 6 && Math.random() < 0.5 && v.distP < 60) this._sparks(bx || nx, 0.4, bz || nz, 2);
      v.yawRate = wv;
    }
    // water: the surf zone is forgiving (drag, spray, the car settles and bobs for a moment and can still
    // reverse out); deeper in, or after ~1.6 s, it goes under
    if (!v.sinking && !v.airborne && W?.isWater && W.isWater(nx, nz)) {
      if (!(v.waterT > 0)) {
        v.waterDist = 0;
        G.audio?.play?.('splash', { position: v.position, volume: clamp(Math.hypot(vx, vz) / 14, 0.35, 1) });
        this._splash(nx, nz, Math.hypot(vx, vz));
      }
      v.waterT = (v.waterT || 0) + dt;
      v.waterDist += Math.hypot(vx, vz) * dt;
      const k = Math.exp(-1.5 * dt); vx *= k; vz *= k; v.yawRate *= k;
      v.y = -Math.min(0.42, v.waterT * 0.3) + Math.sin(this.t * 3.1 + v.id) * 0.04;
      if (Math.hypot(vx, vz) > 2 && Math.random() < 0.5 && v.distP < 90) {
        const a = Math.random() * TAU;
        this.smoke.spawn(nx + Math.cos(a) * v.width * 0.6, 0.1, nz + Math.sin(a) * v.width * 0.6, vx * 0.3 + Math.cos(a), 1.5 + Math.random() * 2, vz * 0.3 + Math.sin(a), 0.8, 0.5, 1.4, 0.85, 0.9, 0.95, 0.6, 0.8, 0.88, 0.95, 6, 0.8);
      }
      if (v.waterT > 1.6 || v.waterDist > 7) this._startSink(v);
    } else if (!v.sinking && v.waterT > 0) { v.waterT = 0; v.waterDist = 0; }
    if (v.sinking) {
      v.sinkT += dt; v.y = Math.max(-2.7, v.y - dt * (v.y > -0.5 ? 1.6 : 0.3 + v.sinkT * 0.12));
      if (v.y < -1.3 && !v.wrecked) { v.wrecked = true; G.events?.emit?.('vehicle:sunk', { v }); }
    }

    v.position.set(nx, v.y, nz);
    v.velocity.set(vx, v.vy, vz);
    const h2 = v.heading;
    v.speed = vx * Math.sin(h2) + vz * Math.cos(h2);

    // body motion: weight transfer & suspension (spring-dampers)
    const latAcc = v.speed * v.yawRate;
    const pitchT = clamp(-longAcc * 0.0065, -0.07, 0.07), rollT = clamp(latAcc * 0.0042, -0.075, 0.075) * (v.meta.bike ? 0 : 1);
    v.pitchV += ((pitchT - v.pitch) * 90 - v.pitchV * 11) * dt; v.pitch += v.pitchV * dt;
    v.rollV += ((rollT - v.roll) * 80 - v.rollV * 10) * dt; v.roll += v.rollV * dt;
    v.bounceV += (-v.bounce * 160 - v.bounceV * 12) * dt; v.bounce += v.bounceV * dt;
    if (v.meta.bike) v.lean = damp(v.lean, clamp(latAcc * 0.055, -0.75, 0.75), 6, dt);
    // curbs: small bump when crossing road/sidewalk boundaries
    if (v.driver === 'player' && W?.isSidewalk && Math.abs(v.speed) > 4 && !v.airborne) {
      const sw = W.isSidewalk(nx, nz);
      if (v._onSw !== undefined && sw !== v._onSw) { v.bounceV += 0.25 + Math.abs(v.speed) * 0.012; v.rollV += (Math.random() - 0.5) * 0.4; }
      v._onSw = sw;
    }
    v.spin += v.speed / Math.max(0.2, v.meta.wheels[0].r) * dt * (v.airborne ? 1 : 1);
    // skid marks + tyre smoke
    const skidding = !v.airborne && !v.sinking && (v.drifting || (v.braking && c.brake > 0.7 && Math.abs(v.speed) > 12) || (c.accel > 0.9 && Math.abs(v.speed) < 6 && S.accel > 8.5 && v.driver === 'player'));
    this._skid(v, skidding, dt);
    // sleep when idle
    if (v.driver === null && !v.airborne && Math.abs(v.speed) < 0.04 && Math.abs(vL) < 0.04 && Math.abs(v.yawRate) < 0.01 && !v.sinking && v.fuse < 0) {
      v.idleT = (v.idleT || 0) + dt;
      if (v.idleT > 0.6) { v.sleep = true; v.velocity.set(0, 0, 0); v.yawRate = 0; v.idleT = 0; }
    } else v.idleT = 0;
  }

  // circle vs. world boxes: push-out + averaged normal, and whether the deepest box is a thin prop
  // (lamp post, tree trunk, bollard, sign pole). Uses the world's spatial grid when it is there.
  // vx/vz/v (optional): the hitting vehicle's velocity — breakable street props (W.propSpec) hit with a closing speed
  // above their threshold are knocked over (W.breakProp) instead of stopping the car; out.broke lists their specs
  _worldCircle(W, x, z, r, maxH, vx = 0, vz = 0, v = null) {
    const out = this._wc || (this._wc = { hit: false, dx: 0, dz: 0, nx: 0, nz: 0, thin: false, broke: [] });
    out.hit = false; out.dx = 0; out.dz = 0; out.nx = 0; out.nz = 0; out.thin = false; out.broke.length = 0;
    const canBreak = !!(v && W.breakProp && W.propSpec);
    let pend = null;
    if (typeof W._cellsAround !== 'function' || !W.colliders) {
      const res = W.collideCircle(x, z, r, maxH);
      if (res.hit) { out.hit = true; out.dx = res.x - x; out.dz = res.z - z; out.nx = res.nx; out.nz = res.nz; }
      return out;
    }
    let ox = x, oz = z, deep = 0, snx = 0, snz = 0;
    for (let iter = 0; iter < 3; iter++) {
      let moved = false;
      W._cellsAround(ox, oz, r, (c) => {
        if (maxH !== Infinity && c.h <= maxH) return;
        if (c._brkPend) return;
        const qx = clamp(ox, c.minX, c.maxX), qz = clamp(oz, c.minZ, c.maxZ);
        const dx = ox - qx, dz = oz - qz, d2 = dx * dx + dz * dz;
        if (d2 >= r * r) return;
        let nx, nz, pen;
        if (d2 > 1e-8) { const d = Math.sqrt(d2); nx = dx / d; nz = dz / d; pen = r - d; }
        else {
          const l = ox - c.minX, rr = c.maxX - ox, t = oz - c.minZ, bb = c.maxZ - oz;
          const m = Math.min(l, rr, t, bb);
          if (m === l) { nx = -1; nz = 0; pen = l + r; } else if (m === rr) { nx = 1; nz = 0; pen = rr + r; } else if (m === t) { nx = 0; nz = -1; pen = t + r; } else { nx = 0; nz = 1; pen = bb + r; }
        }
        if (canBreak && c.brk) {
          const spec = W.propSpec(c);
          // closing speed along the contact normal (prop -> car), with a floor of 60 % of the full speed so a
          // corner-on hit (the normal swings sideways as the post slides along the bumper) still counts
          const vc = -(vx * nx + vz * nz), vn = vc > 0 ? Math.max(vc, 0.6 * Math.hypot(vx, vz)) : 0;
          if (spec && vn >= spec.minSpeed) { c._brkPend = true; (pend || (pend = [])).push(c); return; }
        }
        ox += nx * pen; oz += nz * pen; snx += nx * pen; snz += nz * pen; moved = true;
        if (pen > deep) { deep = pen; out.thin = Math.max(c.maxX - c.minX, c.maxZ - c.minZ) < 1.6 && c.h > 1.5; }
      }, true);
      if (!moved) break;
    }
    if (pend) {
      // knocked over after the grid walk (breakProp emits events; listeners may query the grid themselves)
      const by = { vehicle: v, byPlayer: v.driver === 'player' };
      for (const c of pend) { c._brkPend = false; const spec = W.propSpec(c); if (spec && W.breakProp(c, { x: vx, z: vz }, by)) out.broke.push(spec); }
    }
    if (!(deep > 0)) return out;
    const l = Math.hypot(snx, snz);
    out.hit = true; out.dx = ox - x; out.dz = oz - z;
    if (l > 1e-6) { out.nx = snx / l; out.nz = snz / l; } else { out.nx = 1; out.nz = 0; }
    return out;
  }

  _impact(v, imp, px, pz, other = null, byPlayer = false, thin = false) {
    const G = this.G;
    v.bounceV += Math.min(imp, 20) * 0.02;
    v.rollV += (Math.random() - 0.5) * imp * 0.05;
    // contact point in the car's frame -> damage zone (0 front, 1 rear, 2 left (+x), 3 right)
    const h = v.heading, sh = Math.sin(h), ch = Math.cos(h);
    const dx = px - v.position.x, dz = pz - v.position.z;
    const lz = (dx * sh + dz * ch) / Math.max(0.5, v.length / 2), lx = (dx * ch - dz * sh) / Math.max(0.4, v.width / 2);
    const side = Math.abs(lx) > Math.abs(lz) * 1.15;
    const zone = side ? (lx > 0 ? 2 : 3) : (lz > 0 ? 0 : 1);
    if (imp > 5) {
      // damage scales with the normal (closing) speed, capped per crash: a lamp post / tree at full speed
      // costs at most ~22 %, a wall ~30 %, another car ~35 %
      let d = Math.min(Math.pow(imp - 5, 1.3) * 5.2, thin ? 220 : other ? 350 : 300);
      // one crash = one hit: contacts in the next 0.35 s only add what exceeds the biggest hit so far
      if (this.t - (v._crashT ?? -9) < 0.35) { const add = Math.max(0, d - v._crashD); v._crashD = Math.max(v._crashD, d); d = add; }
      else { v._crashT = this.t; v._crashD = d; }
      if (d > 0) this.damage(v, d, byPlayer ? { type: 'crash', byPlayerCar: true } : { type: 'crash' });
      // visible deformation (crumpled bumper / caved-in doors), lights break on hard hits
      const Z = v.dmgZ || (v.dmgZ = [0, 0, 0, 0]);
      Z[zone] = Math.min(1, Z[zone] + d / 420);
      if (imp > 9 && Z[zone] > 0.45 && !v.exploded) {
        if (zone === 0 && !v.headBroken && Math.random() < 0.6) { v.headBroken = true; G.audio?.play?.('glass', { position: v.position, volume: 0.45, pitch: 1.3 }); }
        if (zone === 1 && !v.tailBroken && Math.random() < 0.6) v.tailBroken = true;
      }
      const fresh = d > 2;
      if (fresh && v.distP < 120) G.audio?.play?.('crash', { position: v.position, volume: clamp(imp / 22, 0.25, 1) });
      if (v.distP < 80) this._sparks(px, 0.5, pz, Math.min(14, Math.floor(imp * 0.6)));
      if (imp > 14 && v.distP < 80) this._debris(px, 0.6, pz, v);
      if (imp > 13 && v.distP < 60 && !v.glassBroken) {
        v.glassBroken = true;
        G.audio?.play?.('glass', { position: v.position, volume: 0.8 });
        for (let i = 0; i < 18; i++) {
          const a = Math.random() * TAU, s = 1.5 + Math.random() * 3.5;
          this.fire.spawn(v.position.x + (Math.random() - 0.5) * v.width, v.position.y + 1.1, v.position.z + (Math.random() - 0.5) * v.length * 0.5, Math.cos(a) * s, 1.5 + Math.random() * 3, Math.sin(a) * s, 0.7 + Math.random() * 0.5, 0.09, 0.07, 0.55, 0.75, 0.9, 0.9, 0.3, 0.4, 0.5, 11, 0.4);
        }
      }
      // the driver feels big hits
      if (fresh && v.driver === 'player' && imp > 20 && G.player?.vehicle === v && !v.exploded) {
        G.player.damage?.(Math.min(30, (imp - 20) * 1.4), { type: 'crash', position: { x: px, y: 0.8, z: pz } });
      }
      // roll-over: a hard hit in the flank of a car that is not heavy / a bike
      if (side && fresh && !thin && imp > 16 && !v.airborne && !v.exploded && !v.flipped && !v.meta.bike && v.type !== 'truck' && v.distP < 150
        && (!other || other.mass > v.mass * 0.7) && Math.random() < 0.55) {
        const dir = lx > 0 ? 1 : -1; // roof tips away from the hit side
        v.airborne = true; v.rolling = true;
        v.vy = Math.max(v.vy, 3.2 + Math.random() * 2.2);
        v.tiltVZ = dir * (4.2 + Math.random() * 3.2) * (v.type === 'van' || v.type === 'suv' ? 1.1 : 1);
        v.tiltVX = (Math.random() - 0.5) * 0.8;
      }
    }
    if (v.driver === 'player') G.cameraRig?.shake?.(clamp(imp / 26, 0.08, 1), 0.3 + Math.min(0.3, imp / 60));
  }

  _startSink(v) {
    const G = this.G;
    // written off once it is fully under (see _physics); until then it is just going down
    v.sinking = true; v.sinkT = 0; v.fuse = -1; v.sirenOn = false; v.health = Math.min(v.health, 100);
    G.audio?.play?.('splash', { position: v.position, volume: 0.7, pitch: 0.8 });
    this._splash(v.position.x, v.position.z, 4);
    if (v.driver === 'player' && G.player?.vehicle === v) {
      try { G.player.exitVehicle?.(true); } catch (e) { console.error('[vehicles sink exit]', e); }
      G.hud?.notify?.('El coche se hunde…', 2200);
    }
    if (v.driver === 'ai' || v.driver === 'police') { const d = this._doorWorld(v); v.driver = null; try { G.npcs?.eject?.(d.x, d.z, v); } catch (e) { /* optional */ } }
    v.driver = null;
  }

  // water jets of knocked-over hydrants (cheap: a few smoke-pool particles per frame, ~7 s, fading)
  _hydrantJets(dt) {
    const p = this.G.player?.position;
    for (let i = this._jets.length - 1; i >= 0; i--) {
      const J = this._jets[i];
      J.t += dt;
      if (J.t > 7) { this._jets.splice(i, 1); continue; }
      if (p && Math.abs(p.x - J.x) + Math.abs(p.z - J.z) > 160) continue;
      const k = J.t < 5 ? 1 : (7 - J.t) / 2;
      J.acc = (J.acc || 0) + dt * 40 * k;
      for (; J.acc >= 1; J.acc--) {
        const a = Math.random() * TAU, s = Math.random() * 0.9;
        this.smoke.spawn(J.x, 0.4, J.z, Math.cos(a) * s, (6.5 + Math.random() * 2.5) * (0.6 + 0.4 * k), Math.sin(a) * s, 1.1 + Math.random() * 0.4, 0.22, 0.9, 0.82, 0.9, 0.97, 0.7, 0.85, 0.92, 0.98, 9, 0.3);
      }
    }
  }

  _splash(x, z, sp) {
    const n = Math.round(clamp(10 + sp * 1.5, 10, 30));
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, s = 1 + Math.random() * (2 + sp * 0.25);
      this.smoke.spawn(x + Math.cos(a) * 1.2, -0.2, z + Math.sin(a) * 1.2, Math.cos(a) * s, 2.5 + Math.random() * (3 + sp * 0.2), Math.sin(a) * s, 1.0 + Math.random() * 0.6, 0.5, 1.5, 0.85, 0.92, 0.95, 0.75, 0.8, 0.9, 0.95, 6, 0.8);
    }
  }

  _skid(v, on, dt) {
    const M = v.meta;
    const rearIdx = [];
    for (let i = 0; i < M.wheels.length && rearIdx.length < 2; i++) if (M.wheels[i].rear) rearIdx.push(i);
    const h = v.heading, s = Math.sin(h), c = Math.cos(h);
    for (let k = 0; k < rearIdx.length; k++) {
      const w = M.wheels[rearIdx[k]];
      const x = v.position.x + w.x * c + w.z * s, z = v.position.z - w.x * s + w.z * c;
      const prev = v.skidPrev[k];
      if (!on || v.distP > 120) { v.skidPrev[k] = null; continue; }
      if (!prev) { v.skidPrev[k] = { x, z }; continue; }
      const d = Math.hypot(x - prev.x, z - prev.z);
      if (d > 0.45) {
        if (d < 4) this.skids.add(prev.x, prev.z, x, z, w.w * 0.9, v.drifting ? 0.55 : 0.4);
        prev.x = x; prev.z = z;
        if (Math.random() < 0.7) this.smoke.spawn(x, 0.25, z, (Math.random() - 0.5) * 1.2 + v.velocity.x * 0.1, 0.6 + Math.random() * 0.6, (Math.random() - 0.5) * 1.2 + v.velocity.z * 0.1, 1.4 + Math.random(), 0.6, 2.6, 0.82, 0.82, 0.84, 0.3, 0.9, 0.9, 0.92, -0.25, 1.4);
      }
    }
  }

  // --------------------------------------------------------------------------- car vs car
  _carCollisions() {
    const L = this.list, n = L.length, G = this.G;
    for (let i = 0; i < n; i++) {
      const A = L[i];
      for (let j = i + 1; j < n; j++) {
        const B = L[j];
        if (A.sleep && B.sleep) continue;
        const dx = A.position.x - B.position.x, dz = A.position.z - B.position.z;
        const lim = (A.length + B.length) / 2 + 0.3;
        if (dx * dx + dz * dz > lim * lim) continue;
        if (Math.abs(A.y - B.y) > 1.6) continue;
        // deepest overlapping circle pair
        let best = 0, bnx = 0, bnz = 0, bcx = 0, bcz = 0;
        const hA = A.heading, sA = Math.sin(hA), cA = Math.cos(hA), hlA = Math.max(0, A.length / 2 - A.colR * 0.9);
        const hB = B.heading, sB = Math.sin(hB), cB = Math.cos(hB), hlB = Math.max(0, B.length / 2 - B.colR * 0.9);
        for (let a = 0; a < A.nC; a++) {
          const oa = A.nC === 1 ? 0 : -hlA + 2 * hlA * a / (A.nC - 1);
          const ax = A.position.x + sA * oa, az = A.position.z + cA * oa;
          for (let b = 0; b < B.nC; b++) {
            const ob = B.nC === 1 ? 0 : -hlB + 2 * hlB * b / (B.nC - 1);
            const bx = B.position.x + sB * ob, bz = B.position.z + cB * ob;
            const ddx = ax - bx, ddz = az - bz, d = Math.hypot(ddx, ddz), rr = A.colR + B.colR;
            if (d < rr && rr - d > best) {
              best = rr - d;
              if (d > 1e-4) { bnx = ddx / d; bnz = ddz / d; } else { bnx = 1; bnz = 0; }
              bcx = bx + bnx * B.colR; bcz = bz + bnz * B.colR;
            }
          }
        }
        if (best <= 0) continue;
        const wasSleepA = A.sleep, wasSleepB = B.sleep;
        A.sleep = false; B.sleep = false;
        let iA = 1 / A.mass, iB = 1 / B.mass;
        // the player's car shoves whatever it leans on (arcade mass bias; the other car's locked tyres skid)
        if (A.driver === 'player' && B.driver !== 'player') { iA *= 0.7; B.shoveT = this.t; }
        else if (B.driver === 'player' && A.driver !== 'player') { iB *= 0.7; A.shoveT = this.t; }
        const kA = iA / (iA + iB), kB = iB / (iA + iB);
        A.position.x += bnx * best * kA; A.position.z += bnz * best * kA;
        B.position.x -= bnx * best * kB; B.position.z -= bnz * best * kB;
        // impulse
        const rAx = bcx - A.position.x, rAz = bcz - A.position.z, rBx = bcx - B.position.x, rBz = bcz - B.position.z;
        const vAx = A.velocity.x + A.yawRate * rAz, vAz = A.velocity.z - A.yawRate * rAx;
        const vBx = B.velocity.x + B.yawRate * rBz, vBz = B.velocity.z - B.yawRate * rBx;
        const vn = (vAx - vBx) * bnx + (vAz - vBz) * bnz;
        if (vn >= 0) continue;
        // each car's own share of the closing speed (n points from B to A): who rammed whom
        const closeA = -(A.velocity.x * bnx + A.velocity.z * bnz), closeB = B.velocity.x * bnx + B.velocity.z * bnz;
        const rnA = rAz * bnx - rAx * bnz, rnB = rBz * bnx - rBx * bnz;
        const e = -vn > 3 ? 0.25 : 0; // slow pushes: no bounce (no "pumping" a car along, no contact jitter)
        const jj = -(1 + e) * vn / (iA + iB + rnA * rnA / A.inertia + rnB * rnB / B.inertia);
        A.velocity.x += bnx * jj * iA; A.velocity.z += bnz * jj * iA; A.yawRate += jj * rnA / A.inertia * 0.7;
        B.velocity.x -= bnx * jj * iB; B.velocity.z -= bnz * jj * iB; B.yawRate -= jj * rnB / B.inertia * 0.7;
        const imp = -vn;
        if (imp > 2) {
          const share = 2 * B.mass / (A.mass + B.mass), shareB = 2 * A.mass / (A.mass + B.mass);
          const P = A.driver === 'player' ? A : B.driver === 'player' ? B : null;
          const O = P === A ? B : P === B ? A : null;
          const pClose = P === A ? closeA : closeB, oClose = P === A ? closeB : closeA;
          // the player's car rammed the other one (not merely got hit while parked / slow)
          const playerRammed = !!P && pClose > 3 && pClose > oClose;
          this._impact(A, imp * Math.min(1.4, share * 0.75), bcx, bcz, B, playerRammed && O === A);
          this._impact(B, imp * Math.min(1.4, shareB * 0.75), bcx, bcz, A, playerRammed && O === B);
          if (P && O) {
            if (O.driver === 'ai' && O.ai) { O.ai.stunT = 1.0 + Math.random(); O.honkT = Math.min(O.honkT, this.t + 0.8); }
            const copChasing = O.ai?.mode === 'chase' && Math.abs(P.speed) < 4;
            if (O.isPolice && imp > 4 && playerRammed && !copChasing && this.t - this._lastCrimeT > 3) {
              this._lastCrimeT = this.t;
              G.events?.emit?.('crime', { type: 'ramPolice', position: O.position.clone(), severity: 1, vehicle: O, aggressor: 'player' });
            }
          }
        }
        if (wasSleepA && Math.hypot(A.velocity.x, A.velocity.z) < 0.05) A.sleep = true;
        if (wasSleepB && Math.hypot(B.velocity.x, B.velocity.z) < 0.05) B.sleep = true;
      }
    }
  }

  // --------------------------------------------------------------------------- peds
  _pedHits(dt) {
    const G = this.G, peds = G.npcs?.list;
    if (!peds || !peds.length) return;
    for (const v of this.list) {
      const sp = Math.abs(v.speed);
      if (sp < 3 || v.distP > 160 || v.airborne && v.y > 1.5) continue;
      const h = v.heading, s = Math.sin(h), c = Math.cos(h);
      const hl = v.length / 2, hw = v.width / 2;
      for (const p of peds) {
        if (!p || p.alive === false || !p.position || p.state === 'dead') continue;
        const dx = p.position.x - v.position.x, dz = p.position.z - v.position.z;
        if (Math.abs(dx) > hl + 1.2 || Math.abs(dz) > hl + 1.2) continue;
        const lz = dx * s + dz * c, lx = dx * c - dz * s, pr = p.radius || 0.35;
        if (Math.abs(lz) > hl + pr || Math.abs(lx) > hw + pr) continue;
        const last = this._pedHitT.get(p) || -10;
        if (this.t - last < 0.8) continue;
        this._pedHitT.set(p, this.t);
        try { G.npcs.hitByVehicle?.(p, v); } catch (e) { console.error('[vehicles hitByVehicle]', e); }
        v.velocity.x *= 0.93; v.velocity.z *= 0.93; v.bounceV += 0.15;
        if (v.driver === 'player') {
          G.cameraRig?.shake?.(clamp(sp / 40, 0.1, 0.5), 0.2);
          // a kill is already reported as 'murder' by npcs: only report the hit when the victim survived
          if (p.alive !== false && p.state !== 'dead') G.events?.emit?.('crime', { type: 'hitPed', position: p.position.clone(), severity: sp > 12 ? 2 : 1, ped: p, vehicle: v });
        }
      }
    }
  }

  // --------------------------------------------------------------------------- damage fx / wreck lifetime / despawn
  _fx(v, dt) {
    const G = this.G;
    const hx = Math.sin(v.heading), hz = Math.cos(v.heading);
    const eng = v.meta.engine;
    const ex = v.position.x + hx * eng.z, ez = v.position.z + hz * eng.z, ey = v.position.y + eng.y + 0.1;
    const near = v.distP < 170;
    if (v.flipped && !v.airborne && !v.exploded && !v.sinking) this._flipped(v, dt);
    if (!v.exploded && !v.sinking) {
      if (v.health < 350 && near) {
        const k = 1 - v.health / 350;
        v.smokeAcc += dt * (5 + k * 22);
        while (v.smokeAcc > 1) {
          v.smokeAcc -= 1;
          const g = lerp(0.75, 0.12, k);
          this.smoke.spawn(ex + (Math.random() - 0.5) * 0.5, ey, ez + (Math.random() - 0.5) * 0.5, v.velocity.x * 0.3 + (Math.random() - 0.5), 1.6 + Math.random() * 1.2, v.velocity.z * 0.3 + (Math.random() - 0.5), 1.6 + k * 1.4, 0.6, 2.6 + k * 2.5, g, g, g, 0.55 + k * 0.3, g * 0.8, g * 0.8, g * 0.8, -0.9, 0.7);
        }
      }
      if (v.health < 150 && near) {
        v.fireAcc += dt * 26;
        while (v.fireAcc > 1) {
          v.fireAcc -= 1;
          const ox = ex + (Math.random() - 0.5) * 0.7, oz = ez + (Math.random() - 0.5) * 0.7;
          this._flameP(ox, ey - 0.05, oz, (Math.random() - 0.5) * 0.6 + v.velocity.x * 0.2, 1.6 + Math.random() * 1.5, (Math.random() - 0.5) * 0.6 + v.velocity.z * 0.2, 0.45 + Math.random() * 0.35, 0.75, 0.3);
          // dark, oily smoke rolling off the flame tips
          if (Math.random() < 0.45) this.smoke.spawn(ox, ey + 0.7, oz, v.velocity.x * 0.25 + (Math.random() - 0.5) * 0.6, 2.2 + Math.random(), v.velocity.z * 0.25 + (Math.random() - 0.5) * 0.6, 1.8 + Math.random(), 0.7, 3.2, 0.05, 0.045, 0.04, 0.7, 0.16, 0.15, 0.15, -0.8, 0.6);
          if (Math.random() < 0.12) this._ember(ox, ey + 0.3, oz);
        }
      }
      if (v.fuse >= 0) {
        v.fuse -= dt;
        if (v.fuse <= 0) this.explode(v);
      }
    } else if (v.exploded) {
      v.wreckT += dt;
      if (near && v.wreckT < 14) {
        v.fireAcc += dt * lerp(40, 6, v.wreckT / 14);
        while (v.fireAcc > 1) {
          v.fireAcc -= 1;
          const ox = (Math.random() - 0.5) * v.width, oz = (Math.random() - 0.5) * v.length * 0.8;
          const wx = v.position.x + ox * hz + oz * hx, wz = v.position.z - ox * hx + oz * hz;
          this._flameP(wx, v.position.y + 0.9, wz, (Math.random() - 0.5) * 0.5, 1.8 + Math.random() * 2, (Math.random() - 0.5) * 0.5, 0.5 + Math.random() * 0.5, 1.0, 0.35);
          if (Math.random() < 0.08) this._ember(wx, v.position.y + 1.2, wz);
        }
      }
      if (near && v.wreckT < 40) {
        v.smokeAcc += dt * lerp(14, 3, v.wreckT / 40);
        while (v.smokeAcc > 1) {
          v.smokeAcc -= 1;
          this.smoke.spawn(v.position.x + (Math.random() - 0.5) * 1.5, v.position.y + 1.4, v.position.z + (Math.random() - 0.5) * 1.5, (Math.random() - 0.5) * 0.8, 2 + Math.random() * 1.5, (Math.random() - 0.5) * 0.8, 3 + Math.random() * 2, 1.2, 5.5, 0.08, 0.08, 0.08, 0.75, 0.25, 0.25, 0.25, -0.6, 0.35);
        }
      }
    }
    // despawn rules
    if (this.G.player?.vehicle === v) return;
    const d = v.distP;
    let kill = !!v.despawnMe;
    if (v.persistent) kill = kill && false;
    else if (v.sinking) kill = v.sinkT > 9;
    else if (v.exploded) kill = (v.wreckT > 50 && (!v.visible || d > 120)) || d > DESPAWN;
    else if (v.parked && v.sleep) kill = d > PARK_OUT;
    else if (v.playerUsed && this.t - v.lastPlayerT < 120) kill = d > DESPAWN_HARD + 60;
    else if (v.isPolice && v.ai?.mode === 'chase') kill = d > 420;
    else kill = kill || (d > DESPAWN && !v.visible) || d > DESPAWN_HARD;
    if (kill) this.remove(v);
  }

  // upside-down car: the player rocks it back onto its wheels with the steering, AI drivers climb out
  _flipped(v, dt) {
    const G = this.G;
    v.flipT += dt;
    if (v.driver === 'player') {
      if (!v._flipHint && v.flipT > 0.6) { v._flipHint = true; G.hud?.notify?.('¡Volcado! Gira (A/D) para darle la vuelta o sal del coche', 2600); }
      const rocking = Math.abs(v.ctrl.steer) > 0.1 && Math.abs(v.speed) < 3;
      v.rockT = rocking ? v.rockT + dt : Math.max(0, v.rockT - dt * 2);
      v.tiltZ = Math.PI + Math.sin(this.t * 10) * 0.1 * Math.min(1, v.rockT * 2) * (rocking ? 1 : 0);
      if (v.rockT > 0.9) {
        v.rockT = 0; v.airborne = true; v.rolling = true; v.vy = 4.2;
        v.tiltVZ = (v.ctrl.steer > 0 ? 1 : -1) * Math.PI / (2 * 4.2 / GRAV);
        G.audio?.play?.('crash', { position: v.position, volume: 0.4, pitch: 1.2 });
      }
    } else if ((v.driver === 'ai' || v.driver === 'police') && v.flipT > 1.4) {
      const w = this._doorWorld(v), d = v.driver; v.driver = null; v.bailed = true;
      try { G.npcs?.eject?.(w.x, w.z, v, d); } catch (e) { /* npcs optional */ }
    }
  }

  _backfire(v) {
    const h = v.heading, s = Math.sin(h), c = Math.cos(h), M = v.meta;
    const z = M.tailPos.z - 0.15, y = v.meta.bike ? 0.45 : 0.32;
    for (const side of v.type === 'bike' ? [0.14] : [0.55, -0.55]) {
      const x = side * v.width * 0.5;
      const wx = v.position.x + x * c + z * s, wz = v.position.z - x * s + z * c;
      for (let i = 0; i < 5; i++) this.flame.spawn(wx, v.position.y + y, wz, -s * (3 + Math.random() * 3) + v.velocity.x, 0.4 + Math.random(), -c * (3 + Math.random() * 3) + v.velocity.z, 0.12 + Math.random() * 0.1, 0.45, 0.15, 1.0, 0.72, 0.3, 1, 0.9, 0.25, 0.04, 0, 2);
      this.fire.spawn(wx, v.position.y + y, wz, -s * 4 + v.velocity.x, 0.3, -c * 4 + v.velocity.z, 0.06, 0.35, 0.1, 1.4, 0.9, 0.4, 0.9, 1.0, 0.3, 0.05, 0, 3);
    }
    this.G.cameraRig?.shake?.(0.05, 0.08);
  }

  _sparks(x, y, z, n) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, s = 3 + Math.random() * 7;
      this.fire.spawn(x, y, z, Math.cos(a) * s, 2 + Math.random() * 4, Math.sin(a) * s, 0.25 + Math.random() * 0.3, 0.14, 0.04, 1.6, 1.15, 0.5, 1, 1.0, 0.35, 0.06, 14, 1.2);
    }
  }
  _debris(x, y, z, v) {
    for (let i = 0; i < 6; i++) {
      const a = Math.random() * TAU, s = 2 + Math.random() * 4;
      const col = Math.random() < 0.5 ? v.color : _c.set(0x222222);
      this.smoke.spawn(x, y, z, Math.cos(a) * s, 2 + Math.random() * 3, Math.sin(a) * s, 0.9, 0.18, 0.16, col.r, col.g, col.b, 1, col.r, col.g, col.b, 12, 0.6);
    }
  }
  // one flame puff: bright yellow-orange core fading to deep red (premultiplied pool, stays saturated)
  _flameP(x, y, z, vx, vy, vz, life, s0, s1) {
    const w = Math.random();
    this.flame.spawn(x, y, z, vx, vy, vz, life, s0, s1, 1.0, 0.5 + w * 0.2, 0.1 + w * 0.08, 0.95, 0.7, 0.12, 0.02, -1.5, 0.5);
  }
  _ember(x, y, z) {
    const a = Math.random() * TAU;
    this.fire.spawn(x, y, z, Math.cos(a) * 0.8, 2.5 + Math.random() * 2.5, Math.sin(a) * 0.8, 0.9 + Math.random() * 0.8, 0.07, 0.03, 1.3, 0.6, 0.15, 1, 0.8, 0.2, 0.03, -0.6, 0.8);
  }
  _fireball(pos, scale) {
    if (scale <= 0) { this.flash.position.copy(pos); this.flashT = Math.max(this.flashT, 0.25); return; }
    const n = Math.round(46 * scale);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, e = Math.random() * 1.2, s = (3 + Math.random() * 6) * scale;
      this.flame.spawn(pos.x, pos.y, pos.z, Math.cos(a) * Math.cos(e) * s, Math.sin(e) * s + 2.5, Math.sin(a) * Math.cos(e) * s, 0.6 + Math.random() * 0.6, 2.2 * scale, 5.5 * scale, 1.0, 0.78, 0.38, 1, 0.75, 0.14, 0.03, -2, 2.6);
    }
    for (let i = 0; i < Math.round(30 * scale); i++) {
      const a = Math.random() * TAU, s = (1 + Math.random() * 3) * scale;
      this.smoke.spawn(pos.x, pos.y + 0.5, pos.z, Math.cos(a) * s, 2 + Math.random() * 3, Math.sin(a) * s, 3 + Math.random() * 2.5, 2.5 * scale, 8 * scale, 0.12, 0.11, 0.1, 0.85, 0.3, 0.3, 0.3, -0.7, 0.9);
    }
    this._sparks(pos.x, pos.y, pos.z, Math.round(26 * scale));
    this.flash.position.copy(pos); this.flash.position.y += 1.5;
    this.flashT = 0.55;
  }

  // --------------------------------------------------------------------------- streaming
  _isVisible(x, z, r = 4) {
    _sphere.center.set(x, 1, z); _sphere.radius = r;
    return this._frustum.intersectsSphere(_sphere);
  }
  _occupied(x, z, rad) {
    for (const v of this.list) if (Math.abs(v.position.x - x) < rad && Math.abs(v.position.z - z) < rad && Math.hypot(v.position.x - x, v.position.z - z) < rad) return true;
    return false;
  }
  _density(x, z) {
    const W = this.G.world;
    const d = typeof W?._districtOf === 'function' ? W._districtOf(x, z) : null;
    return DISTRICT_DENSITY[d] ?? 0.9;
  }
  // a car at (x,z) cannot be seen from the camera: a building is in the way
  _occluded(x, z) {
    const W = this.G.world, cp = this.G.camera.position;
    if (!W?.raycast) return false;
    _v2.copy(cp); _v3.set(x - cp.x, 1.6 - cp.y, z - cp.z);
    const d = _v3.length(); if (d < 1) return false;
    _v3.multiplyScalar(1 / d);
    const hit = W.raycast(_v2, _v3, d);
    return !!hit && hit.dist < d - 2.5;
  }
  _streamTraffic(c) {
    let n = 0;
    for (const v of this.list) if (v.driver === 'ai' && !v.isPolice && !v.persistent) n++;
    this.trafficCount = n;
    // budget scales with the district (busy downtown / deco, quiet hills and suburbs)
    const want = Math.round(this.trafficTarget * this._density(c.x, c.z));
    this.trafficWant = want;
    for (let k = 0; k < 3 && n < want; k++) if (this._spawnTraffic(c, false)) n++;
  }
  _spawnTraffic(c, initial) {
    const W = this.G.world;
    if (!W?.randomRoadPoint || !W.nodes?.length) return null;
    // anything closer than the fog wall must spawn out of view (outside the frustum or behind a building)
    const hideD = (this.G.scene.fog?.near ?? 200) + 30;
    let rays = 3;
    for (let tries = 0; tries < 8; tries++) {
      const p = W.randomRoadPoint(c, initial ? 150 : SPAWN_MAX);
      if (!p || p.from === undefined) continue;
      const d = Math.hypot(p.laneX - c.x, p.laneZ - c.z);
      if (d < (initial ? 25 : SPAWN_MIN) || d > SPAWN_MAX + 8) continue;
      if (!initial && d < hideD && this._isVisible(p.laneX, p.laneZ, 5)) {
        if (rays-- <= 0 || !this._occluded(p.laneX, p.laneZ)) continue;
      }
      if (Math.random() > this._density(p.laneX, p.laneZ) * 0.85 + 0.15) continue;
      // leave room to stop before the next junction's stop line (never spawn past it)
      const NT = W.nodes[p.to];
      if (NT && NT.links.length >= 3 && Math.hypot(NT.x - p.laneX, NT.z - p.laneZ) < Math.max(NT.wx || 12, NT.wz || 12) / 2 + 26) continue;
      if (W.isWater?.(p.laneX, p.laneZ)) continue;
      if (this._occupied(p.laneX, p.laneZ, 10)) continue;
      const type = pickWeighted(TRAFFIC_WEIGHTS, Math.random());
      const v = this.spawn(type, p.laneX, p.laneZ, p.heading, { driver: 'ai' });
      v.ai.from = p.from; v.ai.to = p.to; v.ai.next = null;
      const road = this._edge(p.from, p.to);
      if (road && road.width >= 20 && v.ai.lane) { // second lane: shift outwards
        const rx = -Math.cos(p.heading), rz = Math.sin(p.heading);
        v.position.x += rx * 3.4; v.position.z += rz * 3.4;
      }
      this._buildPath(v);
      const sp = v.ai.cruise * 0.8;
      v.velocity.set(Math.sin(p.heading) * sp, 0, Math.cos(p.heading) * sp); v.speed = sp;
      this.debug.spawned++;
      return v;
    }
    return null;
  }
  _streamParked(c, initial) {
    const hideD = (this.G.scene.fog?.near ?? 200) + 30;
    let rays = 8;
    for (const s of this.spots) {
      const d = Math.hypot(s.x - c.x, s.z - c.z);
      if (s.v) { if (s.v.removed) s.v = null; continue; }
      if (d > PARK_IN || s.r > 0.58) { if (d > PARK_OUT + 20) s.gone = false; continue; }
      if (s.gone) continue;
      // never pop a parked car into plain view
      if (!initial && d < hideD && this._isVisible(s.x, s.z, 4) && (rays-- <= 0 || !this._occluded(s.x, s.z))) continue;
      if (this._occupied(s.x, s.z, 3.6)) continue;
      const r2 = hash01(s.i * 13 + 5);
      const type = pickWeighted(PARKED_WEIGHTS, r2);
      const pal = PAINT_BY_TYPE[type] || PAINT;
      const color = pal[Math.floor(hash01(s.i * 7 + 3) * pal.length)];
      const v = this.spawn(type, s.x, s.z, s.heading, { parked: true, color, locked: hash01(s.i * 3 + 1) > 0.4, variant: hash01(s.i + 9) });
      v.spot = s; s.v = v;
    }
  }
  _spawnHomeCar() {
    const W = this.G.world, sp = W?.places?.safehouse || W?.spawn;
    if (!sp || !W?.roads?.length) return;
    // nearest road to the safehouse door, park at its curb on our side
    let best = null, bd = Infinity, bt = 0;
    for (const r of W.roads) {
      const vx = r.bx - r.ax, vz = r.bz - r.az, L2 = vx * vx + vz * vz || 1;
      const t = clamp(((sp.x - r.ax) * vx + (sp.z - r.az) * vz) / L2, 0.15, 0.85);
      const d = Math.hypot(r.ax + vx * t - sp.x, r.az + vz * t - sp.z);
      if (d < bd) { bd = d; best = r; bt = t; }
    }
    if (!best || bd > 40) return;
    const L = Math.hypot(best.bx - best.ax, best.bz - best.az);
    const dx = (best.bx - best.ax) / L, dz = (best.bz - best.az) / L;
    let cx = best.ax + (best.bx - best.ax) * bt, cz = best.az + (best.bz - best.az) * bt;
    // side of the road the safehouse is on
    const rx = -dz, rz = dx; // right of a→b
    const side = Math.sign((sp.x - cx) * rx + (sp.z - cz) * rz) || 1;
    const off = best.width / 2 - 1.6;
    cx += rx * side * off; cz += rz * side * off;
    // traffic on the right side of a→b drives a→b
    const heading = side > 0 ? Math.atan2(dx, dz) : Math.atan2(-dx, -dz);
    // shift a few metres along so the car sits beside the door
    cx += dx * 4 * side; cz += dz * 4 * side;
    const v = this.spawn('muscle', cx, cz, heading, { parked: true, color: '#b3122e', locked: false, persistent: false, modelKey: 'muscle' });
    v.model = v.name = 'Toro Bravo V8';
    v.playerUsed = true; v.lastPlayerT = 0; v.homeCar = true;
    this.homeCar = v;
  }

  // --------------------------------------------------------------------------- rendering (instanced)
  _render(dt) {
    const G = this.G, cam = G.camera;
    const cx = cam.position.x, cz = cam.position.z;
    for (const k in this.groups) this.groups[k].count = 0;
    let wi = 0, wl = 0, oi = 0, pi = 0, bi = 0, ii = 0;
    const blink = Math.floor(this.t * 2.8) % 2 === 0;
    const night = this.night;
    const t = this.t;
    const flashA = Math.floor(t * 7) % 2 === 0, flashB = Math.floor(t * 7 + 0.5) % 2 === 0;
    const playerV = G.player?.vehicle || null;
    for (const v of this.list) {
      const o = v.object;
      // transform of the root (air tilt, explosion flip, bike lean)
      // tipped / rolling cars pivot about mid-height so a car on its roof does not sink into the road
      o.position.y = v.y + (v.tiltX || v.tiltZ ? v.height * 0.5 * (1 - Math.cos(v.tiltZ) * Math.cos(v.tiltX)) : 0);
      o.rotation.set(v.airPitch + v.tiltX, v.heading, (v.meta.bike ? -v.lean : 0) + v.tiltZ + v.airRoll, 'YXZ');
      if (v.sinking) { o.rotation.x += Math.min(0.5, v.sinkT * 0.12); }
      o.updateMatrixWorld(true);
      const dcam = Math.hypot(v.position.x - cx, v.position.z - cz);
      v.visible = dcam < DRAW_DIST && this._isVisible(v.position.x, v.position.z, v.radius + 1.5);
      if (!v.visible && v !== playerV) continue;
      const grp = this.groups[v.modelKey];
      if (!grp || grp.count >= TYPE_CAP) continue;
      const idx = grp.count++;
      const M = v.meta;
      // body matrix: suspension pitch / roll / bounce about the axle height
      const pv = 0.55;
      _m2.makeTranslation(0, pv + v.bounce * 0.6, 0);
      _m3.makeRotationFromEuler(_e.set(v.pitch, 0, v.roll, 'YXZ'));
      _m2.multiply(_m3);
      _m3.makeTranslation(0, -pv, 0);
      _m2.multiply(_m3);
      _m.multiplyMatrices(o.matrixWorld, _m2);
      const wreck = v.exploded ? 1 : 0;
      const dmgK = 1 - clamp(v.health / 1000, 0, 1);
      const Z = v.dmgZ, zw = wreck ? 0.35 : 0;
      for (const p of grp.parts) {
        const mesh = p.mesh;
        if (Z || wreck) mesh.userData.dmg.setXYZW(idx, Math.max(zw, Z ? Z[0] : 0), Math.max(zw, Z ? Z[1] : 0), Math.max(zw * 0.6, Z ? Z[2] : 0), Math.max(zw * 0.6, Z ? Z[3] : 0));
        else mesh.userData.dmg.setXYZW(idx, 0, 0, 0, 0);
        if (wreck && (p.key === 'glass' || p.key === 'sign' || p.key === 'decal' && v.wreckT > 0.5)) mesh.setMatrixAt(idx, _hidden);
        else mesh.setMatrixAt(idx, _m);
        if (p.key === 'body') {
          if (wreck) _c.setRGB(-0.03, -0.026, -0.024);
          else { _c.copy(v.color); if (dmgK > 0.25) _c.multiplyScalar(1 - (dmgK - 0.25) * 0.5); }
        } else if (p.key === 'head') {
          const on = v.lightsOn ? 2.6 : 0.75;
          // a smashed headlight cluster flickers on its last wire, then dies
          _c.setScalar(wreck ? 0.02 : v.headBroken ? (v.lightsOn && Math.sin(t * 37 + v.id) > 0.7 ? 0.9 : 0.05) : on);
        } else if (p.key === 'tail') {
          const b = wreck ? 0.02 : v.braking && v.driver !== null ? 3.4 : v.lightsOn ? 1.25 : 0.42;
          _c.setScalar(v.tailBroken && !wreck ? b * 0.12 : b);
        } else if (p.key === 'rev') {
          _c.setScalar(wreck ? 0.02 : v.reversing ? 2.6 : 0.25);
        } else if (p.key === 'sirenR') {
          _c.setScalar(wreck ? 0.02 : v.sirenOn ? (flashA ? 4.5 : 0.25) : 0.35);
        } else if (p.key === 'sirenB') {
          _c.setScalar(wreck ? 0.02 : v.sirenOn ? (flashA ? 0.25 : 4.5) : 0.35);
        } else if (p.key === 'sign') {
          _c.setScalar(v.lightsOn ? 1.6 : 1.0);
        } else {
          _c.setScalar(wreck ? 0.06 : 1);
        }
        mesh.setColorAt(idx, _c);
      }
      // wheels (attached to the root, not the sprung body)
      if (!(v.exploded && v.wreckT > 1.5)) {
        for (let w = 0; w < M.wheels.length && wi < 515 && wl < 515; w++) {
          const wd = M.wheels[w];
          const left = wd.x >= 0;
          const steer = wd.steer ? v.steer : 0;
          _e.set(left ? v.spin : -v.spin, steer + (left ? 0 : Math.PI), 0, 'YXZ');
          _q.setFromEuler(_e);
          _v.set(wd.x, wd.r + (v.exploded ? -0.12 : 0), wd.z);
          _s.set(wd.w, wd.r, wd.r);
          _m2.compose(_v, _q, _s);
          _m3.multiplyMatrices(o.matrixWorld, _m2);
          const lo = dcam > 55;
          const T = lo ? this.tyresLo : this.tyres, R = lo ? this.rimsLo : this.rims, k = lo ? wl++ : wi++;
          T.setMatrixAt(k, _m3); R.setMatrixAt(k, _m3);
          _c.set(wreck ? 0x111111 : 0xffffff); T.setColorAt(k, _c);
          if (wreck) _c.setRGB(0.05, 0.05, 0.05); else _c.set(M.rimColor);
          R.setColorAt(k, _c);
        }
      }
      // turn signals / hazards
      if (blink && !wreck && (v.indicator || v.hazard) && M.indF && ii < 352 && dcam < 160) {
        for (let s = 0; s < 2; s++) {
          const side = s === 0 ? 1 : -1; // +1 = left (+X)
          if (!v.hazard && ((v.indicator === 1) !== (side === 1))) continue;
          for (const P of [M.indF, M.indR]) {
            _v.set(side * P.x, P.y, P.z);
            _m2.compose(_v, _q.identity(), _s.set(0.11, 0.08, 0.07));
            _m3.multiplyMatrices(_m, _m2);
            this.indic.setMatrixAt(ii, _m3); _c.setScalar(3.2); this.indic.setColorAt(ii, _c); ii++;
          }
        }
      }
      // occupants
      const showDriver = (v.driver === 'ai' || v.driver === 'police') && !wreck && dcam < 140;
      if (showDriver && oi < 199) {
        const sc = M.occScale || 1;
        _v.set(M.seat.x, M.seat.y, M.seat.z);
        _m2.compose(_v, _q.setFromEuler(_e.set(M.bike ? 0.45 : 0, 0, 0)), _s.set(sc, sc, sc));
        _m3.multiplyMatrices(_m, _m2);
        this.torsos.setMatrixAt(oi, _m3); this.heads.setMatrixAt(oi, _m3);
        this.torsos.setColorAt(oi, v.occShirt);
        this.heads.setColorAt(oi, M.bike ? v.color : v.occSkin);
        oi++;
        if (v.passenger && M.pass && oi < 199) {
          const P = v.modelKey === 'taxi' && M.rearPass ? M.rearPass : M.pass;
          _v.set(P.x, P.y, P.z);
          _m2.compose(_v, _q.identity(), _s.set(sc, sc, sc));
          _m3.multiplyMatrices(_m, _m2);
          this.torsos.setMatrixAt(oi, _m3); this.heads.setMatrixAt(oi, _m3);
          this.torsos.setColorAt(oi, v.passShirt); this.heads.setColorAt(oi, v.passSkin);
          oi++;
        }
      }
      // ground: blob shadow + headlight pools at night
      if (bi < 159 && v.y < 3 && !v.sinking) {
        _v.set(0, 0.035 - v.y, 0);
        _m2.compose(_v, _q.identity(), _s.set(v.width * 1.35, 1, v.length * 1.12));
        _m3.multiplyMatrices(o.matrixWorld, _m2);
        this.blobs.setMatrixAt(bi++, _m3);
      }
      if (night > 0.2 && v.lightsOn && !v.headBroken && !v.flipped && pi < 159 && dcam < 220 && !v.airborne) {
        const len = M.bike ? 9 : 13;
        _v.set(0, 0.05, M.headPos.z + len * 0.5);
        _m2.compose(_v, _q.identity(), _s.set(M.bike ? 4 : 6.5, 1, len));
        _m3.multiplyMatrices(o.matrixWorld, _m2);
        this.pools.setMatrixAt(pi, _m3);
        _c.setScalar(night * (v === playerV && this.headSpot ? 0.35 : 0.6));
        this.pools.setColorAt(pi, _c);
        pi++;
      }
    }
    for (const k in this.groups) {
      const g = this.groups[k];
      for (const p of g.parts) {
        p.mesh.count = g.count;
        p.mesh.visible = g.count > 0;
        if (g.count) { p.mesh.instanceMatrix.needsUpdate = true; if (p.mesh.instanceColor) p.mesh.instanceColor.needsUpdate = true; p.mesh.userData.dmg.needsUpdate = true; }
      }
    }
    const fin = (m, n) => { m.count = n; m.visible = n > 0; if (n) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; } };
    fin(this.tyres, wi); fin(this.rims, wi); fin(this.tyresLo, wl); fin(this.rimsLo, wl); fin(this.indic, ii); fin(this.torsos, oi); fin(this.heads, oi); fin(this.pools, pi); fin(this.blobs, bi);
  }

  // paint / glass reflections follow the sky: a tiny sky-only scene (palette from the world, sun glint,
  // skyline band with lit windows at night) PMREM'd whenever the light changed noticeably
  _updateEnv(dt) {
    const W = this.G.world, U = W?.skyU;
    if (!this._pm || !U || !W.sunDir) return;
    this._envT -= dt;
    if (this._envT > 0) return;
    this._envT = 1.0;
    const z = U.uZenith.value, h = U.uHorizon.value, sd = W.sunDir;
    const key = [z.r, z.g, z.b, h.r, h.g, h.b, sd.x, sd.y, this.night].map((x) => Math.round(x * 40)).join(',');
    if (key === this._envKey) return;
    this._envKey = key;
    if (!this._envScene) {
      this._envScene = new THREE.Scene();
      this._envU = {
        uZen: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uSunDir: { value: new THREE.Vector3(0, 1, 0) },
        uSunCol: { value: new THREE.Color() }, uNight: { value: 0 },
      };
      const m = new THREE.Mesh(new THREE.SphereGeometry(40, 32, 16), new THREE.ShaderMaterial({
        uniforms: this._envU, side: THREE.BackSide, depthWrite: false,
        vertexShader: 'varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `uniform vec3 uZen, uHor, uSunCol, uSunDir; uniform float uNight; varying vec3 vD;
          float h1(float n){ return fract(sin(n * 12.9898) * 43758.5453); }
          void main(){
            vec3 d = normalize(vD); float y = d.y;
            vec3 sky = mix(uHor, uZen, pow(smoothstep(0.0, 0.8, y), 0.6));
            vec3 street = mix(vec3(0.035, 0.034, 0.036), uHor * 0.22, smoothstep(-0.5, 0.0, y));
            vec3 c = y > 0.0 ? sky : street;
            // skyline band: building silhouettes with lit windows at night
            float ang = atan(d.z, d.x) * 9.5493; // 60 slices per turn
            float id = floor(ang * 2.0);
            float bh = 0.03 + 0.13 * h1(id) * h1(id + 7.0);
            if (y > -0.02 && y < bh) {
              vec3 b = mix(uHor * 0.45, vec3(0.03, 0.035, 0.05), uNight);
              vec2 w = floor(vec2(ang * 22.0, y * 160.0));
              float lit = step(0.72, h1(w.x * 1.7 + w.y * 31.3)) * uNight;
              c = b + lit * vec3(1.0, 0.72, 0.42) * 0.9;
            }
            float s = max(0.0, dot(d, normalize(uSunDir)));
            c += uSunCol * (pow(s, 900.0) * 30.0 + pow(s, 24.0) * 0.35) * step(0.0, uSunDir.y + 0.05);
            gl_FragColor = vec4(c, 1.0);
          }`,
      }));
      this._envScene.add(m);
    }
    const E = this._envU;
    E.uZen.value.copy(z); E.uHor.value.copy(h); E.uSunDir.value.copy(sd); E.uNight.value = this.night;
    E.uSunCol.value.copy(U.uSunCol?.value || _c.set(0xffffff));
    try {
      const rt = this._pm.fromScene(this._envScene, 0, 0.1, 100);
      const tex = rt.texture;
      for (const k of ['body', 'glass', 'trim', 'decal', 'rim']) this.mats[k].envMap = tex;
      this._envRT?.dispose?.();
      this._envRT = rt; this.env = tex;
    } catch (e) { console.warn('[vehicles] env update failed', e); this._pm = null; }
  }

  _lights(dt) {
    const G = this.G;
    this._updateEnv(dt);
    // env reflections dim a little at night (the night sky env is already dark)
    const ei = lerp(1.0, this._envKey ? 0.75 : 0.22, this.night);
    this.mats.body.envMapIntensity = ei; this.mats.glass.envMapIntensity = ei * 1.3; this.mats.rim.envMapIntensity = ei * 1.1; this.mats.trim.envMapIntensity = ei * 0.6;
    // player headlights
    const v = G.player?.vehicle;
    if (this.headSpot) {
      if (v && !v.wrecked && !v.flipped && this.night > 0.2) {
        const h = v.heading, s = Math.sin(h), c = Math.cos(h), M = v.meta;
        // the virtual source sits ~2.5 m behind the lamps (inside the car; the spot casts no shadow) so the
        // inverse-square hot spot never lands on a wall right in front of the bumper
        const back = 2.5, hz = M.headPos.z - back;
        this.headSpot.position.set(v.position.x + s * hz, v.position.y + M.headPos.y + 0.25, v.position.z + c * hz);
        // aimed low (≈18 m ahead, at the road) so it lights the street, not the tree canopy
        this.headSpot.target.position.set(v.position.x + s * 18, v.position.y - 0.9, v.position.z + c * 18);
        this.headSpot.target.updateMatrixWorld();
        const broken = v.headBroken ? (Math.sin(this.t * 37 + v.id) > 0.7 ? 0.35 : 0.02) : 1;
        // nose up against a wall: dim so the wall does not blow out
        let near = 1;
        this._hsT = (this._hsT || 0) - dt;
        if (this._hsT <= 0 && G.world?.raycast) {
          this._hsT = 0.1;
          _v2.set(v.position.x + s * M.headPos.z, v.position.y + 0.8, v.position.z + c * M.headPos.z); _v3.set(s, 0, c);
          const hit = G.world.raycast(_v2, _v3, 8);
          this._hsNear = hit && hit.dist < 8 ? Math.max(0.12, ((hit.dist + back) / (8 + back)) ** 2) : 1;
        }
        near = this._hsNear ?? 1;
        this.headSpot.intensity = damp(this.headSpot.intensity, 48 * this.night * broken * near, v.headBroken ? 30 : 6, dt);
      } else this.headSpot.intensity = damp(this.headSpot.intensity, 0, 8, dt);
    }
    // explosion flash, else a flickering glow from the nearest burning car
    if (this.flashT > 0) { this.flashT -= dt; this.flash.intensity = Math.max(0, this.flashT) * 600; }
    else {
      const cp = G.camera.position;
      let best = null, bd = 70 * 70;
      for (const o of this.list) {
        if (!(o.exploded ? o.wreckT < 14 : o.health < 150 && !o.sinking)) continue;
        const d = (o.position.x - cp.x) ** 2 + (o.position.z - cp.z) ** 2;
        if (d < bd) { bd = d; best = o; }
      }
      if (best) {
        const k = best.exploded ? lerp(1, 0.3, best.wreckT / 14) : 0.6;
        // above the flames (not on the roof, which would blow out to white); mostly a night effect
        this.flash.position.set(best.position.x, best.position.y + 3.4, best.position.z);
        const fl = 0.75 + 0.15 * Math.sin(this.t * 23.0) + 0.1 * Math.sin(this.t * 37.0 + 1.3);
        this.flash.intensity = damp(this.flash.intensity, 26 * k * fl * lerp(0.15, 1, this.night), 12, dt);
      } else this.flash.intensity = damp(this.flash.intensity, 0, 6, dt);
    }
  }
}
