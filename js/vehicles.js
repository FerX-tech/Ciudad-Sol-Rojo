// SOL ROJO — Puerto Palmera · vehicles module
// Procedural car models (instanced per model), arcade-sim driving physics, collisions,
// damage / fire / explosions, traffic AI on the road graph, parked cars, police helpers.
// Only depends on three + util.js. Talks to other modules through G / G.events.
import * as THREE from 'three';
import { clamp, lerp, damp, wrapAngle, smoothstep, levelGap, TAU } from './util.js';
import {
  merged, makeDecalAtlas, makeEnvTexture, makePuffTexture, makeRadialTexture,
  modelKeyFor, buildModel, MODEL_KEYS, buildWheelGeos, buildOccupantGeos, buildCabin, patchLights, homeLights, buildAwning, DEFORM_GLSL,
} from './carmodels.js';
import { push, resist, rpmAt, autoGear } from './tuning.js';
import { buildEngine, animateEngine, prepareEngine, tickEngines, engineWarm } from './engines.js';
import { thinned } from './world.js';

// ----------------------------------------------------------------------------- constants
const GRAV = 9.81 * 1.2;
const TYPE_CAP = 56;          // instances per model (far shapes)
let NEAR_CAP = 9;           // near shapes on screen at once: the 8 closest cars + the player's own
const NEAR_DIST = 48;         // metres; a near car keeps its detail up to 15 % further, so the shapes never flicker
const NO_ABS = new Set(['nomada', 'muscle', 'caracola', 'spider', 'truck', 'tortuga', 'bike']), NO_TCS = new Set(['nomada', 'muscle', 'caracola', 'spider', 'truck', 'van', 'pickup', 'bike', 'compact']); // drivers of these have to know how (only in 'sim')
// traffic lives in a tight ring around the player (spawned out of sight: behind the camera or round a corner)
const SPAWN_MIN = 45, SPAWN_MAX = 140, DESPAWN = 180, DESPAWN_HARD = 300;
const PARK_IN = 165, PARK_OUT = 205;
const DISTRICT_DENSITY = { downtown: 1.2, deco: 1.15, mixed: 1.0, suburb: 0.72, villas: 0.6, industrial: 0.75, port: 0.7, park: 0.8, edge: 0.6 };
const DRAW_DIST = 380;

// physics / gameplay spec per type (metres, m/s, m/s²)
const SPECS = {
  compact: { top: 45, accel: 7.0, brake: 12, grip: 9.0, latAcc: 15, steer: 0.62, mass: 1050, revTop: 9, oversteer: 0.25, names: ['Gato Compacto', 'Pulga Urbana'] },
  sedan:   { top: 51, accel: 7.4, brake: 13, grip: 9.0, latAcc: 15, steer: 0.58, mass: 1400, revTop: 9, oversteer: 0.3, names: ['Corsario Sedán', 'Corsario LX'] },
  sports:  { top: 66, accel: 9.6, brake: 16, grip: 11, latAcc: 19, steer: 0.55, mass: 1300, revTop: 10, oversteer: 0.45, names: ['Relámpago GT', 'Mantarraya R'] },
  muscle:  { top: 60, accel: 9.2, brake: 13, grip: 8.0, latAcc: 16, steer: 0.55, mass: 1600, revTop: 10, oversteer: 0.9, names: ['Tronador V8', 'Vendaval 77'] },
  taxi:    { top: 49, accel: 7.0, brake: 13, grip: 9.0, latAcc: 15, steer: 0.58, mass: 1450, revTop: 9, oversteer: 0.3, names: ['Taxi Palmera'] },
  van:     { top: 39, accel: 5.2, brake: 10, grip: 7.5, latAcc: 11, steer: 0.55, mass: 2300, revTop: 8, oversteer: 0.15, names: ['Furgón Mulo'] },
  police:  { top: 61, accel: 9.0, brake: 15, grip: 10.5, latAcc: 17.5, steer: 0.57, mass: 1750, revTop: 10, oversteer: 0.45, names: ['Patrulla Costera'] },
  truck:   { top: 31, accel: 3.8, brake: 8, grip: 7.0, latAcc: 8.5, steer: 0.5, mass: 6500, revTop: 6, oversteer: 0.05, names: ['Camión Buey'] },
  suv:     { top: 52, accel: 7.6, brake: 13, grip: 8.5, latAcc: 13.5, steer: 0.56, mass: 2200, revTop: 9, oversteer: 0.2, names: ['Terral 4x4'] },
  pickup:  { top: 48, accel: 7.0, brake: 12, grip: 8.2, latAcc: 13, steer: 0.56, mass: 2350, revTop: 9, oversteer: 0.28, names: ['Dromedario 4x4'] },
  centella: { top: 74, accel: 12.5, brake: 17, grip: 11.6, latAcc: 20, steer: 0.55, mass: 1620, revTop: 10, oversteer: 0.3, names: ['Centella E'] },
  guisante: { top: 33, accel: 6.2, brake: 13, grip: 9.4, latAcc: 14, steer: 0.68, mass: 720, revTop: 8, oversteer: 0.05, names: ['Guisante'] },
  caracola: { top: 37, accel: 4.2, brake: 11, grip: 8.4, latAcc: 11.5, steer: 0.56, mass: 1750, revTop: 8, oversteer: 0.08, names: ['Caracola Surf'] },
  nomada:  { top: 47, accel: 6.4, brake: 12, grip: 8.8, latAcc: 13.6, steer: 0.57, mass: 1560, revTop: 9, oversteer: 0.25, names: ['Nómada Familiar'] },
  lince:   { top: 60, accel: 10.2, brake: 15.5, grip: 10.8, latAcc: 18.5, steer: 0.62, mass: 1180, revTop: 10, oversteer: 0.55, names: ['Lince Rally'] },
  spider:  { top: 58, accel: 8.8, brake: 15, grip: 10.5, latAcc: 18, steer: 0.58, mass: 1020, revTop: 9, oversteer: 0.5, names: ['Levante Spider'] },
  bike:    { top: 58, accel: 9.5, brake: 13, grip: 9.5, latAcc: 16, steer: 0.7, mass: 260, revTop: 4, oversteer: 0.4, names: ['Moto Colibrí'] },
  albatros: { top: 36, accel: 3.9, brake: 10, grip: 7.4, latAcc: 9.5, steer: 0.54, mass: 3200, revTop: 7, oversteer: 0.03, names: ['Albatros 640'] },
  tortuga: { top: 32, accel: 3.4, brake: 8.6, grip: 7.0, latAcc: 8.2, steer: 0.52, mass: 7200, revTop: 6, oversteer: 0.03, names: ['Gran Tortuga'] },
  grillo:  { top: 30, accel: 0, brake: 9, grip: 8.0, latAcc: 10, steer: 0, mass: 680, revTop: 4, oversteer: 0, names: ['Grillo'] },   // towed: no engine, no seat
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
  pickup: ['#c8763a', '#5f7a5a', '#e9e5da', '#2f5d73', '#8c3a2b', '#d9b45a', '#3a3f45'],
  centella: ['#e9ecef', '#2de2e6', '#ff3d81', '#15171a', '#7a5cff', '#c6f432'],
  guisante: ['#8fc93a', '#ffd166', '#ff8fab', '#7fd8d4', '#f4f1ea', '#f28f3b'],
  caracola: ['#2ea39a', '#f2704e', '#e8b53a', '#6f9fd8', '#d9678d'],
  nomada: ['#7a2f2a', '#2f4a3c', '#d9c9a3', '#24405c', '#b9b3a4', '#6b4a2f'],
  lince: ['#f4f2ec', '#1d3f73', '#f4f2ec', '#c8322b', '#1f2226', '#f2b632'],
  spider: ['#e8443a', '#f4efe2', '#7fc4b8', '#f2b632', '#2f4f7f', '#1f2226'],
  albatros: ['#f3efe4', '#ece4d2', '#e6e9ea'], tortuga: ['#efe7d6', '#d9dde0', '#c9b79a'], grillo: ['#f2efe6', '#8fc7c0', '#f0b8a0', '#e9d27a'],
  suv: ['#1c1e21', '#e9e5da', '#24364d', '#8c959a', '#5a2a27', '#3a4f3a', '#c3c9cd'],
};
const SKIN = ['#f1c9a5', '#e0ac69', '#c68642', '#8d5524', '#5c3a1e', '#f5d5c0'];
const SHIRT = ['#e74c3c', '#ecf0f1', '#2980b9', '#27ae60', '#f39c12', '#8e44ad', '#2c3e50', '#16a085', '#ff7eb6', '#34495e', '#d35400', '#f1c40f'];

const TRAFFIC_WEIGHTS = [['sedan', 25], ['compact', 21], ['taxi', 10], ['van', 9], ['suv', 8], ['pickup', 7], ['spider', 5], ['nomada', 9], ['lince', 4], ['centella', 2], ['guisante', 9], ['caracola', 5], ['muscle', 7], ['sports', 6], ['truck', 6], ['bike', 4], ['albatros', 1.4], ['tortuga', 0.5]];
const PARKED_WEIGHTS = [['sedan', 26], ['compact', 24], ['suv', 9], ['pickup', 9], ['spider', 7], ['nomada', 10], ['lince', 5], ['centella', 3], ['guisante', 11], ['caracola', 7], ['van', 8], ['muscle', 9], ['sports', 7], ['taxi', 4], ['bike', 6]];

// ----------------------------------------------------------------------------- scratch objects
const _c = new THREE.Color(), _c2m = new THREE.Color();
const _m = new THREE.Matrix4(), _m2 = new THREE.Matrix4(), _m3 = new THREE.Matrix4();
const _q = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YXZ');
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3(), _s = new THREE.Vector3();
const _hidden = new THREE.Matrix4().compose(new THREE.Vector3(0, -9999, 0), new THREE.Quaternion(), new THREE.Vector3(1e-4, 1e-4, 1e-4));
const _sphere = new THREE.Sphere();

// light of two lamps on the road: brightest just ahead of the bumper, spreading and dying away with no visible edge
function makePoolTexture() {
  const N = 128, cv = document.createElement('canvas'); cv.width = cv.height = N;
  const c = cv.getContext('2d'), im = c.createImageData(N, N), d = im.data;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const f = (y + 0.5) / N, u = ((x + 0.5) / N - 0.5) * 2;           // f: 0 at the bumper, 1 far end
    const w = 0.3 + 0.62 * Math.sqrt(f);
    let a = 0;
    for (const s of [-1, 1]) { const q = (u - s * (0.26 + 0.05 * f)) / w; a += Math.exp(-q * q * 3.2); }
    const edge = smoothstep(1, 0.4, Math.abs(u)), i = (y * N + x) * 4;
    a = Math.min(1, a * 0.62) * edge * smoothstep(0, 0.09, f) * Math.pow(1 - f, 1.35) * 1.25;
    d[i] = 255; d[i + 1] = 236; d[i + 2] = 200; d[i + 3] = clamp(a * 235 + (hash01(i) - 0.5) * 5 * Math.min(1, a * 8), 0, 255);   // full 8 bits and a little noise: no steps
  }
  c.putImageData(im, 0, 0);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
}
// shade under a car: dark up to the sills and bumpers, gone a hand's width outside (drawn 1.35 x 1.12 of its plan)
function makeContactTexture() {
  const N = 64, cv = document.createElement('canvas'); cv.width = cv.height = N; const c = cv.getContext('2d'), im = c.createImageData(N, N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const u = Math.abs((x + 0.5) / N * 2 - 1), w = Math.abs((y + 0.5) / N * 2 - 1); im.data[(y * N + x) * 4 + 3] = 205 * smoothstep(1, 0.6, u) * smoothstep(1, 0.8, w); }
  c.putImageData(im, 0, 0); const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
}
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

// ----------------------------------------------------------------------------- particles (pooled GPU points)
// mode: 'add' (sparks / embers, glow), 'flame' (premultiplied: glows without washing to white),
// 'smoke' (normal blending, lit by the scene's sun / sky so it is dark at night)
// Live particles are kept compact at the front of the arrays (swap-remove) and drawn with a draw range.
/** A key or a named action pressed on this step (the action only where input.js has it). */
// marks the first n entries of an instance buffer to be sent to the card, not its whole length
const sent = (a, n) => { a.clearUpdateRanges(); a.addUpdateRange(0, n * a.itemSize); a.needsUpdate = true; };
function inpHit(G, code, action) { const I = G.input; return !!(I?.actions?.[action] ? I.action(action) : I?.pressed?.(code)); }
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
// what stands in for a type whose model is missing, and the cars that take a tow bar when the models do not say
const LEFT_AS = ['name', 'model', 'health', 'fuel', 'trip', 'hot', 'dmgZ', 'dents', 'dentList', 'bent', 'flat', 'pull', 'off', 'headBroken', 'tailBroken', 'glassBroken'];
const HEAVY = new Set(['truck', 'tortuga']), TOWERS_SLOW = new Set(['van', 'albatros', 'caracola']), TOWERS = new Set(['sedan', 'nomada', 'suv', 'pickup', 'van', 'caracola', 'albatros', 'taxi']);
// springs per type: k stiffness, c damping, soft = how much the body leans (weight transfer)
const SUSP = {
  sedan: { k: 120, c: 9, soft: 1.3 }, compact: { k: 135, c: 9, soft: 1.35 }, sports: { k: 210, c: 17, soft: 0.8 }, muscle: { k: 105, c: 7.5, soft: 1.6 }, taxi: { k: 100, c: 7.5, soft: 1.5 },
  pickup: { k: 88, c: 6.5, soft: 1.7 }, spider: { k: 170, c: 13, soft: 1.0 }, nomada: { k: 100, c: 7.5, soft: 1.55 }, lince: { k: 165, c: 14, soft: 1.15 }, centella: { k: 230, c: 19, soft: 0.7 }, guisante: { k: 150, c: 10, soft: 1.2 }, caracola: { k: 80, c: 6, soft: 1.8 },
  police: { k: 150, c: 12, soft: 1.1 }, suv: { k: 92, c: 7, soft: 1.8 }, van: { k: 95, c: 7, soft: 1.7 }, truck: { k: 80, c: 7.5, soft: 1.2 }, bike: { k: 130, c: 10, soft: 1.4 },
  albatros: { k: 74, c: 6, soft: 2.0 }, tortuga: { k: 66, c: 6.5, soft: 1.5 }, grillo: { k: 90, c: 6, soft: 1.4 },
};
export class Vehicles {
  constructor(G) {
    this.G = G;
    this.list = [];
    this.nextId = 1;
    this.t = 0;
    this.models = {};      // key -> model meta
    this.groups = {};      // key -> { parts: [{key, mesh}], count }: far shapes
    this.groupsN = {};     // same, near shapes (carmodels lod.near)
    this.cabin = null;     // detailed cabin of the car the player is in: { api, key, v, ... } (see _cabinFor)
    this._cabins = new Map(); // cabins already built, by model (the last few are kept)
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
    const low = this.low = G.settings?.quality === 'low'; if (!low) NEAR_CAP = Math.max(6, G.q?.near || 9);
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
      pool: new THREE.MeshBasicMaterial({ map: makePoolTexture(), color: 0xffffff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }),
      blob: new THREE.MeshBasicMaterial({ map: makeContactTexture(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }),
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
    this.mats.lights = this.mats.light.clone(); // every lamp of a car in one draw, see patchLights
    const addDeform = (mat, key, prev) => {
      mat.onBeforeCompile = (sh, r) => {
        prev?.(sh, r);
        sh.vertexShader = sh.vertexShader
          .replace('#include <common>', (key === 'body' ? '#define SR_DENT_BODY\nvarying vec4 vDent;\n' : '') + '#include <common>\nattribute vec2 aZone;\nattribute vec4 aDmg;\nattribute vec4 aDentA;\nattribute vec4 aDentB;')
          .replace('#include <begin_vertex>', DEFORM_GLSL);
        // scratched paint around the dents: bare metal and primer in short streaks along the panel
        if (key === 'body') sh.fragmentShader = sh.fragmentShader
          .replace('#include <common>', '#include <common>\nvarying vec4 vDent;')
          .replace('#include <roughnessmap_fragment>', `float scrK = 0.0;
  if ( vDent.w > 0.03 ) {
    vec2 sc = vec2( floor( vDent.y * 46.0 ), floor( ( vDent.x + vDent.z ) * 3.2 + sin( vDent.y * 21.0 ) ) );
    float sn = fract( sin( dot( sc, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 );
    scrK = smoothstep( 0.05, 0.6, vDent.w ) * step( 1.0 - 0.75 * min( 1.0, vDent.w + 0.25 ), sn );
    diffuseColor.rgb = mix( diffuseColor.rgb * ( 1.0 - 0.3 * min( 1.0, vDent.w ) ), sn > 0.85 ? vec3( 0.42, 0.42, 0.43 ) : vec3( 0.13, 0.12, 0.12 ), scrK * 0.85 );
  }
  #include <roughnessmap_fragment>
  roughnessFactor = mix( roughnessFactor, 0.8, scrK );`);
      };
      mat.customProgramCacheKey = () => 'sr_dmg_' + key;
    };
    for (const k of ['body', 'glass', 'trim', 'lights', 'decal', 'sign']) addDeform(this.mats[k], k, this.mats[k].onBeforeCompile && k === 'body' ? this.mats.body.onBeforeCompile : null);

    patchLights(this.mats.lights);

    // build models + instanced groups: near shapes for the closest cars, far shapes for the rest
    const makeGroup = (key, meta, P, cap, near) => {
      // what is the same for every part of a car (place, dents, paint) is one buffer for all of them: written and sent once
      const parts = [], buf = (n) => new THREE.InstancedBufferAttribute(new Float32Array(cap * n), n).setUsage(THREE.DynamicDrawUsage), at = buf(16), dmg = buf(4), dentA = buf(4), dentB = buf(4), paint = buf(3), plain = buf(3);
      for (const pk of Object.keys(P)) {
        if (!P[pk].length) continue;
        const geo = merged(P[pk]);
        const mesh = this._inst(geo, this.mats[pk === 'inner' ? 'trim' : pk === 'hood' ? 'body' : pk], cap, true);
        geo.setAttribute('aDmg', dmg); geo.setAttribute('aDentA', dentA); geo.setAttribute('aDentB', dentB);
        const own = pk !== 'body' && pk !== 'trim' && pk !== 'lights'; if (!own) mesh.instanceMatrix = at; // the rest may be hidden one by one
        if (pk === 'body' || pk === 'hood') mesh.instanceColor = paint; else if (pk !== 'lights' && pk !== 'sign') mesh.instanceColor = plain; else mesh.instanceColor.array.fill(1);
        if (pk === 'lights') {
          const A = mesh.userData.litA = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4).setUsage(THREE.DynamicDrawUsage);
          const B = mesh.userData.litB = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3).setUsage(THREE.DynamicDrawUsage);
          geo.setAttribute('aLitA', A); geo.setAttribute('aLitB', B);
        }
        mesh.castShadow = false; // see _shadowShape
        mesh.receiveShadow = pk === 'body' || pk === 'hood' || (near && (pk === 'trim' || pk === 'inner'));
        mesh.visible = false;
        mesh.name = 'veh_' + key + '_' + pk + (near ? '_n' : '');
        if (pk === 'glass') mesh.renderOrder = 3;
        parts.push({ key: pk, mesh, own });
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
      return { parts, count: 0, cap, at, dmg, dentA, dentB, paint, plain };
    };
    for (const key of MODEL_KEYS) {
      const meta = buildModel(key), H = meta.hood;
      if (H?.mesh) this._hoodPart(meta, H);
      this._shadowShape(key, meta);
      this.groups[key] = makeGroup(key, meta, meta.lod.far, TYPE_CAP, false);
      this.groupsN[key] = makeGroup(key, meta, meta.lod.near, NEAR_CAP, true);
      meta.hood = Object.assign(H || {}, this._hoodPose(key, meta)); // x, y, z = eye of the bonnet camera; the rest is the bonnet itself
      // seats for rideAs / seatPed: 0 next to the driver, 1 and 2 on the back seat where there is one
      if (meta.pass) { const r = meta.rearPass; meta.seats = [meta.pass, ...(r ? [r, { x: -r.x, y: r.y, z: r.z }] : [])]; }
      meta.parts = null; meta.lod = null;
      this.models[key] = meta;
    }
    this._groupList = [...Object.values(this.groups), ...Object.values(this.groupsN)];
    const wg = buildWheelGeos();
    const NW = NEAR_CAP * 6;
    this.tyres = this._inst(wg.tyre, this.mats.tyre, NW, true);
    this.mats.caliper = new Std({ color: 0xffffff, vertexColors: true, roughness: 0.5, metalness: 0.2 });
    this.calipers = this._inst(wg.caliper, this.mats.caliper, NW, true);
    this.rims = {}; // near rims, one draw per wheel design in view
    for (const k in wg.styles) this.rims[k] = Object.assign(this._inst(wg.styles[k], this.mats.rim, NW, true), { visible: false });
    this.tyresLo = this._inst(wg.tyreLo, this.mats.tyre, 520, true);
    this.rimsLo = this._inst(wg.rimLo, this.mats.rim, 520, true);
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

    // what only appears later (engine under a bonnet, the open bonnet itself, its steam) is compiled with the rest while the game loads
    { const w = this._warm = engineWarm(this.env), g = w.children[0].geometry, add = (m) => { const o = new THREE.Mesh(g, m); w.add(o); return o; }, H = Object.values(this.models).map((M) => M.hood).filter((h) => h?.geo), sk = H.find((h) => h.skin); let n = 0;
      add(this._leafMat(new THREE.Color('#fff'), true)); if (sk) { const m = this._leafMat(new THREE.Color('#fff'), !!sk.geo.attributes.color); sk.skin(m); add(m); } add(this._rodMat = new THREE.MeshStandardMaterial({ color: '#b9bdc0', metalness: 0.7, roughness: 0.4 }));
      for (const o of w.children) { o.visible = true; o.frustumCulled = false; o.castShadow = o.receiveShadow = !!o.isMesh; } w.children[w.children.length - 1].onAfterRender = () => { if (++n > 40) w.visible = false; }; this.root.add(w); } // triangles without area, in the first pictures (their shadows too), then never again

    // road graph helpers
    this._buildGraph();
    this.spots = (G.world?.parkingSpots || []).map((s, i) => ({ x: s.x, z: s.z, heading: s.heading, i, r: hash01(i + 77), v: null, gone: false }));

    // events
    const ev = G.events;
    ev?.on?.('shot', (p) => this._panicAt(p?.position, 55, p?.shooter));
    ev?.on?.('explosion', (p) => { this._panicAt(p?.position, 80); this._blast(p?.position, p?.radius || 8, p?.source, false); });
    ev?.on?.('player:enteredVehicle', (e) => this._onPlayerEnter(e?.v));
    ev?.on?.('player:exitedVehicle', (e) => { const v = e?.v; if (v) { v.lastPlayerT = this.t; v.sleep = false; v.holdOn = false; if (!v.ext && !v.dry && !v.wrecked && !(v.stallT > 0)) this.startEngine(v, true, 14); } });
    // a knocked-over hydrant sprays a water jet for a few seconds
    // blasts knock nearby street props over (thrown away from the centre)
    ev?.on?.('explosion', (p) => {
      const W = G.world, pos = p?.position; if (!pos || !W?.breakProp || !W._cellsAround) return;
      const R = Math.min(12, (p.radius || 8) * 0.8), hit = [];
      // up = how far the blast is above the prop (a blast in the air or in an interior does not reach the street)
      W._cellsAround(pos.x, pos.z, R, (c) => { if (c.brk && Math.max(0, (pos.y || 0) - Math.max(2, c.h)) < R * 0.6 && Math.hypot((c.minX + c.maxX) / 2 - pos.x, (c.minZ + c.maxZ) / 2 - pos.z) < R) hit.push(c); }, true);
      for (const c of hit) {
        const dx = (c.minX + c.maxX) / 2 - pos.x, dz = (c.minZ + c.maxZ) / 2 - pos.z, d = Math.hypot(dx, dz) || 1, k = 14 * (1 - d / R) + 5;
        W.breakProp(c, { x: dx / d * k, z: dz / d * k }, { byPlayer: p.source === 'player' });
      }
    });
    ev?.on?.('prop:broken', (e) => { if (e?.kind === 'hydrant' && (this._jets || (this._jets = [])).length < 4) this._jets.push({ x: e.x, z: e.z, t: 0 }); });

    // the player's own ride outside the safehouse + initial traffic
    this._spawnHomeCar();
    if (this.homeCar) this._cabinFor(this.homeCar); // first cabin and its shaders are ready before the game starts
    const c = this._center();
    for (let i = 0; i < this.trafficTarget; i++) this._spawnTraffic(c, true);
    this._streamParked(c, true);
    this._render(0);
  }

  // one light closed shape per model for the shadow map, whatever detail the car is drawn with: body, trim and round wheels, points closer than
  // a shadow texel glued together. Also for the cars just outside the picture, whose shadow may reach into it
  _shadowShape(key, M) {
    const W = this.G.world; if (this.low || !W?.shadowOnly || !(this.G.q?.shadows ?? 1)) return; const S = this._shapes || (this._shapes = {}), pos = [], idx = [];
    const take = (g, cell) => { const t = thinned(g, cell), P = t.attributes.position, I = t.index, at = new Map(); for (let i = 0; i < I.count; i++) { const v = I.getX(i); let k = at.get(v); if (k === undefined) { at.set(v, k = pos.length / 3); pos.push(P.getX(v), P.getY(v), P.getZ(v)); } idx.push(k); } };
    for (const pk of ['body', 'hood', 'trim']) if (M.lod.far[pk]?.length) take(merged(M.lod.far[pk]), M.bike ? 0.05 : pk === 'trim' ? 0.12 : 0.1);
    for (const w of M.wheels) take(new THREE.CylinderGeometry(w.r, w.r, w.w, 9).rotateZ(Math.PI / 2).translate(w.x, w.r, w.z), 0.01);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); const m = this._inst(g, this._shMat || (this._shMat = new THREE.MeshBasicMaterial()), TYPE_CAP + NEAR_CAP, false);
    m.name = 'veh_' + key + '_sh'; m.castShadow = true; m.visible = false; S[key] = { mesh: m, on: false, n: 0 }; W.shadowOnly.push(S[key]);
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
  // Vehicle types that live outside this file (aircraft.js). def = {
  //   spec: { mass, names: [..], top },                          // same fields as SPECS; only mass / names / top are read
  //   meta: { L, W, H, seat: Vector3-like, door: [x,y,z], engine: {y,z}, colR, nC, eye?: [x,y,z], drawDist? },
  //   air: () => ({ kind, throttle, pitch, bank, ... }),          // initial v.air; its presence marks the record as aircraft
  //   build(v, opts),                                             // add meshes to v.object (local +Z = nose, y 0 = wheels)
  //   update(v, dt),                                              // controls + physics, once per sim step (writes v.y, v.vy,
  //                                                               //   v.position, v.velocity, v.speed, v.heading, v.airborne)
  //   render?(v, dt, visible) }                                   // transforms; default: pitch / heading / bank from v.air
  // Records stay in vehicles.list, so enter / exit, radar, damage, explosions, bullets and cameras work on them.
  // They never enter the streaming tables: whoever spawns them owns them (persistent: true by default).
  registerType(type, def) {
    const m = def.meta;
    m.wheels = m.wheels || []; m.engine = m.engine || { y: 1, z: 0 }; m.headPos = m.headPos || { x: 0, y: 1, z: m.L / 2 }; m.tailPos = m.tailPos || { x: 0, y: 1, z: -m.L / 2 };
    (this.ext || (this.ext = {}))[type] = def;
  }
  spawn(type, x, z, heading = 0, opts = {}) {
    const ext = this.ext?.[type] || null;
    if (!ext && !SPECS[type]) type = 'sedan';
    const r = opts.variant ?? Math.random();
    const isPolice = !!opts.isPolice || type === 'police';
    const key = ext ? 'ext:' + type : opts.modelKey && this.models[opts.modelKey] ? opts.modelKey : this._keyFor(type, isPolice, r);
    const M = ext ? ext.meta : this.models[key];
    const S = ext ? ext.spec : SPECS[type];
    const y0 = opts.y || (ext ? 0 : this._land(x, z));
    const object = new THREE.Group();
    object.name = 'vehicle';
    object.rotation.order = 'YXZ';
    object.position.set(x, y0, z);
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
    const nC = M.nC ? M.nC : type === 'bike' ? 2 : type === 'truck' ? 4 : M.L < 4.2 ? 2 : 3;
    const v = {
      id: this.nextId++, type, modelKey: key, object, position: object.position, heading,
      speed: 0, velocity: new THREE.Vector3(), yawRate: 0,
      radius: Math.max(M.L, M.W) / 2, length: M.L, width: M.W, height: M.H,
      mass: S.mass, inertia: S.mass * (M.L * M.L + M.W * M.W) / 12,
      health: 1000, driver: opts.driver ?? null, isPolice, sirenOn: false, lightsOn: false, wrecked: false, exploded: false, rpm: 0, gIdx: 0, wheelspin: 0, boost: 0,
      color, model: name, name, spec: S, meta: M,
      seat: { x: M.seat.x, y: M.seat.y, z: M.seat.z },
      ai: { mode: opts.aiMode || (opts.parked ? 'park' : 'traffic'), target: null },
      ctrl: { accel: 0, brake: 0, reverse: 0, steer: 0, handbrake: false },
      parked: !!opts.parked, locked: opts.locked ?? false, persistent: opts.persistent ?? !!ext,
      nC, colR: M.colR ? M.colR : type === 'bike' ? 0.42 : M.W / 2 * 0.98,
      y: y0, vy: 0, airborne: false, onRoof: false, steer: 0, spin: 0,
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
    v.ai.lane = v.ai.home = Math.random() < 0.72 ? 2 : 1; // counted from the median: people keep to the right
    v.ai.aggr = 0.85 + Math.random() * 0.3;
    if (opts.speed) { v.velocity.set(Math.sin(heading) * opts.speed, 0, Math.cos(heading) * opts.speed); v.speed = opts.speed; }
    if (v.driver === 'player') v.playerUsed = true;
    if (M.hitch && !ext) { v.driver = 'script'; v.persistent = opts.persistent ?? true; v.parked = false; v.sleep = false; } // a caravan: nobody gets in to drive it
    if (ext) {
      v.ext = ext; v.air = ext.air ? ext.air(opts) : null; v.sleep = false;
      try { ext.build?.(v, opts); } catch (e) { console.error(`[vehicles build ${type}]`, e); }
    }
    if (!ext && !opts.y && y0) { v.hilly = true; this._lie(v, x, z, 9); v.airPitch = -Math.atan(v.gradF); } // parked on a slope: it lies with the land
    this.list.push(v);
    this.G.events?.emit?.('vehicle:spawned', { v });
    return v;
  }

  _keyFor(type, isPolice, r) { const k = modelKeyFor(type, { isPolice }, r); return this.models[k] ? k : 'compact'; }
  remove(v) {
    const i = this.list.indexOf(v);
    if (i < 0) return;
    if (this.G.player?.vehicle === v) return; // never yank the car from under the player
    if (v.hood > 0) this._shutHood(v);
    if (v.trailer) { const t = v.trailer; this.unhitch(v, true); if (!t.persistent && !v.persistent) this.remove(t); } else if (v.towedBy) this.unhitch(v.towedBy, true);
    if (i >= this.list.length || this.list[i] !== v) return this.remove(v);
    this.list.splice(i, 1);
    // keep any child the player module parented to us
    v.object.parent?.remove(v.object);
    if (v.spot) { v.spot.v = null; v.spot = null; }
    v.removed = true;
    this.debug.despawned++;
    this.G.events?.emit?.('vehicle:removed', { v });
  }
  despawn(v) { this.remove(v); }

  // 2D distance, but only vehicles on the same level as pos (within 4 m, or 2.5 m for a finite radius) are considered
  nearest(pos, maxDist = Infinity, filter) {
    if (!pos) return null;
    let best = null, bd = maxDist * maxDist;
    for (const v of this.list) {
      if (v.removed) continue;
      if (maxDist !== Infinity && pos.y !== undefined && Math.abs(v.position.y - pos.y) > 2.5) continue;
      const dx = v.position.x - pos.x, dz = v.position.z - pos.z;
      const d = dx * dx + dz * dz;
      if (d < bd && (!filter || filter(v))) { bd = d; best = v; }
    }
    return best;
  }

  damage(v, amount, source) {
    if (!v || v.exploded || !(amount > 0)) return;
    const G = this.G; if (v.net) { G.net.hitCar(v, amount, source); return; }
    v.health = Math.max(0, v.health - amount);
    v.sleep = false;
    const fromPlayer = source === 'player' || source === G.player || source?.shooter === G.player || source?.shooter === 'player' || source?.player;
    if (fromPlayer || source?.byPlayerCar) { v.lastAttacker = 'player'; v.lastAttackT = this.t; }
    if (fromPlayer && v.driver === 'ai') v.ai.panic = Math.max(v.ai.panic || 0, 10);
    if (v.health <= 0 && v.fuse < 0) {
      v.fuse = 3.2 + Math.random() * 1.5;
      if (v.driver === 'player') G.hud?.notify?.(v.air ? '¡El aparato está ardiendo! Salta ya (F)' : '¡El coche está ardiendo! Sal ya (F)', 2600);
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
    v.sleep = false; v.airborne = true; if (!v.air) v.vy = 5.5 + Math.random() * 2.5;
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
    v.health = 1000; v.fuse = -1; v.wrecked = false; v.bailed = false; this.G.averia?.heal?.(v);
    if (v.build) { v.build.temp = Math.min(v.build.temp, 0.5); } v.brakeT = 0; v.stallT = 0;
    v.dmgZ = null; v.dents = null; v.dentList = null; v.bent = null; v.flat = null; v.pull = 0; v.off = null; v.headBroken = false; v.tailBroken = false; v.glassBroken = false;
    if (v.flipped && !v.airborne) { v.flipped = false; v.tiltZ = 0; v.tiltX = 0; v.tiltT = undefined; }
  }
  respray(v, color) { if (v && !v.exploded) { v.color.set(color || PAINT[Math.floor(Math.random() * PAINT.length)]); v.hot = 0; v._hotT = 0; } } // a new colour: nobody is looking for this car any more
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
        _v2.set(px, v.y + 1, pz); _v3.set(x - px, 0, z - pz).normalize();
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
      _v2.set(px, v.y + 0.8, pz);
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
    this.t += dt; this._dt = dt;
    const indoors = !!G.world?.space; // interiors: the street keeps simulating, but nothing is drawn or streamed in
    this.root.visible = !indoors;
    const nf = G.world?.nightFactor;
    this.night = typeof nf === 'number' ? nf : (G.world?.isNight?.() ? 1 : 0);
    const lightsOn = this.night > 0.3;
    homeLights(smoothstep(0.2, 0.7, this.night)); // curtains lit in motorhomes and caravans
    const c = this._center();

    // camera frustum (from last frame's camera; good enough for spawn tests and culling)
    const cam = G.camera;
    cam.updateMatrixWorld();
    this._projView.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    this._frustum.setFromProjectionMatrix(this._projView);

    // streaming
    this._streamT -= dt;
    if (this._streamT <= 0 && !indoors) { this._streamT = 0.35; this._streamTraffic(c); }
    this._parkT -= dt;
    if (this._parkT <= 0 && !indoors) { this._parkT = 0.8; this._streamParked(c, false); }

    // controls
    const list = this.list;
    for (let i = 0; i < list.length; i++) {
      const v = list[i];
      v.lightsOn = lightsOn && !v.wrecked && !v.shop && !(v.meta.hitch && !v.towedBy) && (v.driver !== null || v.lastPlayerT > this.t - 8);
      v.distP = Math.hypot(v.position.x - c.x, v.position.z - c.z);
      if (v.net) { v.net.move(v, dt); continue; } // another player's: net.js says where it is
      if (v.ext) continue;
      if (v.wrecked) { this._ctrlIdle(v, 1); continue; }
      // scripted drive (taxi of the opening, convoys): v.autopilot(v, dt) writes v.ctrl; needs v.driver = 'script'
      if (v.driver === 'script' && v.autopilot) { try { v.autopilot(v, dt); } catch (e) { v.autopilot = null; console.error('[vehicles autopilot]', e); } continue; }
      if (v.driver === 'player') this._ctrlPlayer(v, dt);
      else if (v.driver === 'ai' || v.driver === 'police') this._ctrlAI(v, dt);
      else this._ctrlIdle(v, v.lastPlayerT > this.t - 3 ? 0.12 : 0.9);
    }
    // physics
    for (let i = 0; i < list.length; i++) {
      const v = list[i];
      if (v.net) continue;
      if (v.ext) {
        try { v.ext.update?.(v, dt); } catch (e) { if (!v._extErr) { v._extErr = true; console.error(`[vehicles update ${v.type}]`, e); } }
        v.position.y = v.y;
        continue;
      }
      if (v.towedBy) continue;
      if (v.sleep) { v.speed = 0; if (v.trailer) this._towed(v.trailer, v, dt); continue; }
      const sub = v.driver === 'player' && Math.abs(v.speed) > 22 ? 2 : 1;
      for (let s = 0; s < sub; s++) this._physics(v, dt / sub);
      if (v.trailer) this._towed(v.trailer, v, dt);
    }
    this._carCollisions();
    this._pedHits(dt);
    // damage fx, wreck lifetime
    for (let i = list.length - 1; i >= 0; i--) this._fx(list[i], dt);
    for (const v of list) if (v.alarmT > 0) { v.alarmT -= dt; const on = Math.sin(this.t * 7) > 0; v.hazard = true; v.indicator = 0; if (on && !v._alOn && v.distP < 120) G.audio?.play?.('horn', { position: v.position, volume: 0.5, pitch: 1.25 }); v._alOn = on; if (v.alarmT <= 0) v.hazard = false; }
    if (this._jets?.length) this._hydrantJets(dt);
    const own = G.player?.vehicle; if (own && !own.ext) this._gauges(own, dt);
    this._engines(dt); this._enginesAhead(dt); this._handsOn();
    this._awnings(dt); this._render(dt); this._hoods(dt); this._awningsDraw();
    if (own && !own.ext) G.player.poseInVehicle?.(own, dt); // hands on the wheel, after the body has moved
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
    if (v.noBrakes) { c.brake = 0; c.handbrake = false; if (vF > 0.6) c.reverse = 0; } // a cut brake line: only the engine and the road slow it down
    const sp = Math.abs(vF);
    // gearbox: by itself, or X up / Z down. The car holds itself on a slope with nobody on the pedals (not with a manual one in 'sim')
    const man = v.manual = G.settings.gearbox === 'manual' && !(v.meta.wheels.length && this._power(v)?.gears < 2);
    if (man) { if (inpHit(G, 'KeyX', 'gearUp')) this.shift(v, 1); if (inpHit(G, 'KeyZ', 'gearDown')) this.shift(v, -1); }
    v.holdOn = !(man && G.settings.driving !== 'arcade') && Math.abs(t) <= 0.05 && sp < 0.8;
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
  _laneOff(v, road) { const lo = this.G.world?.laneOffset ?? 3; return road && road.width >= 20 ? lo + 3.4 * Math.min(v.ai.lane, this._lanes(road) - 1) : road && road.width < 14 ? lo - 0.35 : lo; }
  _lanes(road) { const w = road?.width || 12; return w >= 28 ? 3 : w >= 20 ? 2 : 1; } // each way
  /** Is there room for v one lane to the left (-1) or to the right (1)? Looks ahead, beside and behind, further back when somebody comes faster. */
  _laneFree(v, dir) {
    const s = Math.sin(v.heading), c = Math.cos(v.heading), sp = Math.max(0, v.speed); const all = this.G.player?.vehicle && !this.list.includes(this.G.player.vehicle) ? [...this.list, this.G.player.vehicle] : this.list;
    for (const o of all) {
      if (o === v || o.towedBy === v) continue; const ox = o.position.x - v.position.x, oz = o.position.z - v.position.z, al = ox * s + oz * c; if (Math.abs(al) > 90) continue;
      const lat = (-ox * c + oz * s) * dir; if (lat < 1.5 || lat > 3.4 + o.width / 2 + 0.9) continue; const vo = (o.velocity.x * s + o.velocity.z * c), gap = Math.abs(al) - (o.length + v.length) / 2;
      if (gap < 3 || al > 0 && gap < 5 + sp * 0.35 + Math.max(0, sp - vo) * 2 || al < 0 && gap < 4 + Math.max(0, vo - sp) * 3) return false;
    }
    return true;
  }
  _setLane(v, lane) { // the path jumps to the new lane, the car slides over: ai.shift = metres to the left of the path still to go
    const ai = v.ai, n = this._lanes(ai.road), a = Math.min(ai.lane, n - 1); ai.lane = lane; const seg = ai.seg; this._buildPath(v); ai.seg = Math.min(seg, 1); ai.shift = (ai.shift || 0) + (lane - a) * 3.4; ai.laneT = this.t;
  }
  /** What is coming on the road beyond the next node: bends, and at the first junction the way the driver means to take. ai.look = [{ d: metres after ai.to, v: speed there }] */
  _scan(v, p, b, d0) {
    const ai = v.ai, nodes = this.G.world.nodes, look = ai.look = []; let d = d0; ai.plan = null;
    for (let k = 0; k < 9 && d < 280; k++) {
      const P = nodes[p], B = nodes[b]; let c; if (B.links.length === 2) c = B.links[0] === p ? B.links[1] : B.links[0]; else if (B.links.length < 2) { look.push({ d, v: 5 }); return; } else { c = this._chooseNext(p, b, HEAVY.has(v.type)); ai.plan = { from: p, at: b, next: c }; }
      const C = nodes[c], x1 = B.x - P.x, z1 = B.z - P.z, x2 = C.x - B.x, z2 = C.z - B.z, l1 = Math.hypot(x1, z1) || 1, l2 = Math.hypot(x2, z2) || 1, dot = (x1 * x2 + z1 * z2) / (l1 * l2), crs = (x1 * z2 - z1 * x2) / (l1 * l2);
      const bv = this._bendV(dot, crs, l1, l2); if (bv < 60) look.push({ d: Math.max(0, d - (dot <= 0.5 ? 12 : 4)), v: bv }); if (ai.plan) { ai.planTurn = dot > 0.5 ? 0 : crs > 0 ? -1 : 1; return; } d += l2; p = b; b = c;
    }
  }
  _bendV(dot, crs, l1, l2) { const a = Math.abs(crs); return dot <= 0.5 ? 7 : a > 0.03 ? Math.max(5, Math.sqrt(4.4 * (Math.min(l1, 46) + Math.min(l2, 46)) / 2 / Math.asin(Math.min(1, a)))) : 99; }
  _nodeHalf(n, axis) { return axis === 'z' ? (n.wz || 12) / 2 : (n.wx || 12) / 2; }
  _chooseNext(from, to, big = false) {
    const nodes = this.G.world.nodes, T = nodes[to];
    let opts = T.links.filter((l) => l !== from); if (big && T.x < 400) { const city = opts.filter((l) => nodes[l].x < 400); if (city.length) opts = city; } // no lorries over the bridge: the bends of the island are too tight
    if (!opts.length) return from;
    const F = nodes[from];
    // on and off the motorway only to the right: nobody waits in the fast lane to cross it
    if (T.auto) { const right = opts.filter((l) => { const N = nodes[l], x1 = T.x - F.x, z1 = T.z - F.z, x2 = N.x - T.x, z2 = N.z - T.z, k = (x1 * x2 + z1 * z2) / ((Math.hypot(x1, z1) || 1) * (Math.hypot(x2, z2) || 1)); return k > 0.5 || x1 * z2 - z1 * x2 > 0; }); if (right.length) opts = right; }
    const dx = T.x - F.x, dz = T.z - F.z, dl = Math.hypot(dx, dz) || 1;
    let straight = null, bs = 0.75;
    for (const l of opts) { const N = nodes[l], x = N.x - T.x, z = N.z - T.z, k = (x * dx + z * dz) / (dl * (Math.hypot(x, z) || 1)); if (k > bs) { bs = k; straight = l; } }
    if (straight !== null && Math.random() < 0.55) return straight;
    return opts[Math.floor(Math.random() * opts.length)];
  }
  _buildPath(v) {
    const ai = v.ai, W = this.G.world, nodes = W.nodes;
    const A = nodes[ai.from], B = nodes[ai.to];
    if (ai.next === undefined || ai.next === null) ai.next = ai.plan && ai.plan.at === ai.to && ai.plan.from === ai.from && nodes[ai.to].links.includes(ai.plan.next) ? ai.plan.next : this._chooseNext(ai.from, ai.to, HEAVY.has(v.type));
    const C = nodes[ai.next];
    const r1 = this._edge(ai.from, ai.to), r2 = this._edge(ai.to, ai.next);
    const ax1 = r1?.axis || (Math.abs(B.x - A.x) > Math.abs(B.z - A.z) ? 'x' : 'z');
    const ax2 = r2?.axis || (Math.abs(C.x - B.x) > Math.abs(C.z - B.z) ? 'x' : 'z');
    // real directions: the roads of the island bend and run at any angle
    const l1 = Math.hypot(B.x - A.x, B.z - A.z) || 1, l2 = Math.hypot(C.x - B.x, C.z - B.z) || 1;
    const d1x = (B.x - A.x) / l1, d1z = (B.z - A.z) / l1, d2x = (C.x - B.x) / l2, d2z = (C.z - B.z) / l2;
    const o1 = this._laneOff(v, r1), o2 = this._laneOff(v, r2);
    const R1x = -d1z, R1z = d1x, R2x = -d2z, R2z = d2x; // right vectors
    const hA = this._nodeHalf(A, ax1), hB1 = this._nodeHalf(B, ax1), hB2 = this._nodeHalf(B, ax2), hC = this._nodeHalf(C, ax2);
    const zebB = B.links.length >= 3 ? 4.6 : 0.6, zebC = C.links.length >= 3 ? 4.6 : 0.6;
    const pts = ai.path || (ai.path = []);
    pts.length = 0;
    const P = (x, z) => pts.push({ x, z });
    P(A.x + d1x * hA + R1x * o1, A.z + d1z * hA + R1z * o1);                    // S
    const dot = d1x * d2x + d1z * d2z, crs = d1x * d2z - d1z * d2x;
    const inner = dot > -0.5 && crs > 0 ? o1 * crs / (1 + dot) + 0.4 : 0;       // on the inside of a bend the two lanes meet before the node
    const bE = Math.min(Math.max(hB1 + zebB, inner), l1 * 0.6), bS = Math.min(Math.max(hB2 + 0.5, inner), l2 * 0.6);
    P(B.x - d1x * bE + R1x * o1, B.z - d1z * bE + R1z * o1);                    // E (stop line)
    const E = pts[1];
    const S2x = B.x + d2x * bS + R2x * o2, S2z = B.z + d2z * bS + R2z * o2;
    ai.turn = dot > 0.5 ? 0 : dot < -0.5 ? 2 : (crs > 0 ? -1 : 1); // 1 = left, -1 = right (heading convention)
    ai.vBend = ai.turn === 0 && Math.abs(crs) > 0.06 ? Math.max(5, Math.sqrt(4.4 * (Math.min(l1, r1?.width >= 28 ? 46 : 24) + Math.min(l2, r2?.width >= 28 ? 46 : 24)) / 2 / Math.asin(Math.min(1, Math.abs(crs))))) : 99; // what a bend between two stretches lets through
    if (dot < -0.5) { // U-turn
      P(B.x + R1x * o1 * 0.4, B.z + R1z * o1 * 0.4);
      P(B.x - R1x * o1 * 0.4, B.z - R1z * o1 * 0.4);
    } else if (dot < 0.5) { // corner
      const kt = ((S2x - E.x) * d2z - (S2z - E.z) * d2x) / crs, Kx = E.x + d1x * kt, Kz = E.z + d1z * kt; // where the two lanes cross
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
    ai.road = r1; ai.winding = Math.max(A.x, B.x) > 690 || r1.width < 14 && Math.min(A.x, B.x, A.z + 40, B.z + 40) < -600; // the lanes of the island and of the country
    ai.yellowGo = false;
    const w = Math.max(r1?.width || 12, 12);
    ai.cruise = (w >= 20 ? 21 : w >= 18 ? 15 : 12.5) * ai.aggr; ai.follow = ai.winding || w >= 28;
    if (r1?.lim !== undefined && r1.lim !== null) { const slow = HEAVY.has(v.type) || TOWERS_SLOW.has(v.type) || v.trailer; ai.cruise = Math.min((r1.lim ? r1.lim / 3.6 : 41) * (0.8 + (ai.aggr - 0.85) * 0.75), slow ? 23.5 : 99, v.spec.top * 0.86); }
    this._scan(v, ai.to, ai.next, l2); if (B.links.length >= 3) { ai.plan = null; ai.planTurn = ai.turn; }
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
    let la = clamp(4.5 + sp * 0.5, 5, 17) + Math.max(0, sp - 20) * 0.5;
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
    if (ai.shift) { // changing lanes: slide over at the pace of the road
      const q = (1.1 + Math.min(1.1, sp * 0.05)) * dt; ai.shift = Math.abs(ai.shift) <= q ? 0 : ai.shift - Math.sign(ai.shift) * q; const a0 = pts[ai.seg], b0 = pts[ai.seg + 1] || a0, sl = Math.hypot(b0.x - a0.x, b0.z - a0.z) || 1; tx += (b0.z - a0.z) / sl * ai.shift; tz -= (b0.x - a0.x) / sl * ai.shift;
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
    let vt = (ai.seg > 0 ? Math.min(ai.cruise, ai.vBend) : ai.cruise) * (panic ? 1.65 : 1);
    const inStop = ai.seg === 0;
    const E = pts[1];
    const distStop = inStop ? Math.hypot(E.x - projX, E.z - projZ) : Infinity;
    const long = (v.meta.wb || 2.6) > 3.0;
    if (ai.turn !== 0) {
      if (inStop && distStop < 30) vt = Math.min(vt, (long ? 5 : 6.5) + distStop * 0.35);
      if (!inStop && ai.seg < ai.adv) vt = Math.min(vt, ai.turn === 2 ? 4 : long ? 5.5 : 7.5);
    }
    { const rest = inStop ? distStop : 0; for (const q of ai.look || []) vt = Math.min(vt, Math.sqrt(q.v * q.v + 2 * 2.6 * (rest + q.d))); if (inStop && ai.vBend < 60) vt = Math.min(vt, Math.sqrt(ai.vBend * ai.vBend + 5.2 * distStop)); } // lifts off in time for the bends and for the exit it means to take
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
    const ob = this._ahead(v, dx / dirL, dz / dirL, panic ? 18 : clamp(16 + sp * 1.4 + sp * sp / 14, 34, 120), 0, false, ign);
    let blockedBy = null;
    const obj = ob.obj, obGap = ob.gap, obSpeed = ob.speed, obWhat = ob.what;
    if (obGap < Infinity) {
      // leave a car length behind something that is not going anywhere: room to pull out around it
      const parkedUp = obSpeed < 0.5 && (obWhat === 'static' || (obWhat === 'player' && !(obj && this._playerQueued(obj))));
      const minGap = panic ? 1.2 : parkedUp ? 4.6 : 2.6;
      const vo = Math.max(0, obSpeed);
      const lim = Math.max(0, vo + (obGap - minGap - vo * 0.75) * 0.6); // more than a second behind the one ahead
      const stopV = Math.sqrt(vo * vo + 2 * 4.5 * Math.max(0, obGap - minGap)), li = Math.min(Math.max(lim, vo * 0.6), stopV);
      if (li < vt) { vt = li; blockedBy = obWhat; }
      ai.heldBy = blockedBy === 'car' ? obj : null;
      if (obGap < minGap) vt = 0;
      if (ai.heldBy && ai.stuckT > 2.2 && obj.ai?.heldBy === v && v.id < obj.id) { vt = 3; blockedBy = null; } // each waiting for the other: one of them goes
    } else ai.heldBy = null;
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
    // several lanes each way: pass the slow ones on the left, come back to the right, get into lane before the junction
    const nl = this._lanes(ai.road); if (nl > 1 && inStop && !panic && !(ai.overtake > 0) && !ai.shift && sp > 5 && this.t - (ai.laneT || 0) > 1.6) {
      const cur = Math.min(ai.lane, nl - 1), near = distStop < 30, turn = ai.planTurn || 0, far = ai.look?.length ? distStop + ai.look[ai.look.length - 1].d : 999, prep = turn && (ai.turn || far < 220); let to = cur;
      if (prep) to = turn === 1 ? cur - 1 : cur + 1; else if (obGap < 14 + sp * 1.5 && obWhat !== 'ped' && obSpeed > 1 && obSpeed < ai.cruise * 0.9 && cur > 0) to = cur - 1; else if (this.t - (ai.laneT || 0) > 4 && obGap > 30 + sp) { const home = Math.min(ai.home ?? 2, nl - 1); if (cur < home) to = cur + 1; }
      if (!near && to !== cur && to >= 0 && to < nl) { if (this._laneFree(v, to - cur)) this._setLane(v, to); else ai.laneT = this.t - 1; }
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
    else { c.accel = 0; const hard = obGap < 6 + vF * 0.4 || redStop || ai.turn !== 0; c.brake = -err < 0.8 && !hard ? 0 : clamp(-err * 0.2, 0, 1); } // a little too fast: it is enough to lift off
    // indicators: signal the turn while approaching / crossing the junction, the overtake, hazards after a knock
    v.indicator = ai.overtake > 0 ? 1 : ai.shift ? (ai.shift > 0 ? -1 : 1) : (ai.turn === 1 || ai.turn === -1) && ((inStop && distStop < 38) || (!inStop && ai.seg < ai.adv)) ? ai.turn : 0;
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
    const mayPass = !ai.winding || ai.vBend > 11 && !(blockedBy === 'car' && obj?.driver === 'ai'); // on the winding roads nobody pulls out round a queue
    const wait = blockedBy === 'ped' ? 7 : blockedBy === 'player' ? 3 : 2.5;
    if (deadBlock && mayPass && !waitLight && roomBeforeLight && ai.stuckT > wait && !(ai.overtake > 0) && !(ai.revT > 0)) {
      // wide avenue: hop into the other lane of our own direction; narrow street: borrow the oncoming lane
      const wide = (ai.road?.width || 12) >= 20;
      const off = wide ? (Math.min(ai.lane, this._lanes(ai.road) - 1) ? 3.4 : -3.4) : this._laneOff(v, ai.road) * 2;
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
    const dl = Math.hypot(B.x - A.x, B.z - A.z) || 1, d1x = (B.x - A.x) / dl, d1z = (B.z - A.z) / dl, alongX = Math.abs(d1x) > Math.abs(d1z);
    const hx = (B.wx || 12) / 2 + 0.8, hz = (B.wz || 12) / 2 + 0.8;
    const halfOwn = alongX ? hx : hz, halfCross = alongX ? hz : hx;
    const left = ai.turn === 1;
    const mainRoad = B.auto && (ai.road?.width || 12) >= 28; // on the motorway: everybody else waits
    const myTTA = distStop / Math.max(1, v.speed);
    for (const o of this.list) {
      if (o === v || o.sleep || o.wrecked) continue;
      const ox = o.position.x - B.x, oz = o.position.z - B.z;
      const far = B.auto && !mainRoad ? 170 : 50; if (Math.abs(ox) > far || Math.abs(oz) > far) continue;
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
        const toBox = -(ox * ux + oz * uz) - halfCross, lat = Math.abs(ox * -uz + oz * ux); if (mainRoad) continue;
        if (B.auto) { const mySide = ox * d1x + oz * d1z < 0; if (toBox > 0 && lat < 14 && !(ai.turn === -1 && (!mySide || lat < 8)) && toBox / sp < (ai.turn === -1 ? 3.6 : 5.5)) return true; continue; } // joining or crossing the motorway: a gap of more than five seconds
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
    const hw = v.width / 2, hl = v.length / 2, bends = !lat && !!v.ai?.follow && v.ai.path?.length > 1;
    for (const o of this.list) {
      if (o === v || o === ignore || o.towedBy === v || (movingOnly && (o.sleep || Math.abs(o.speed) < 0.5))) continue;
      const ox = o.position.x - px, oz = o.position.z - pz;
      if (Math.abs(ox) > range + 8 || Math.abs(oz) > range + 8) continue;
      const ofx = Math.sin(o.heading), ofz = Math.cos(o.heading);
      const ohl = o.length / 2, ohw = o.width / 2;
      const alongExt = Math.abs(ofx * dx + ofz * dz) * ohl + Math.abs(-ofz * dx + ofx * dz) * ohw;
      const latExt = Math.abs(ofx * rx + ofz * rz) * ohl + Math.abs(-ofz * rx + ofx * rz) * ohw;
      if (bends) { // winding road: what counts is my lane, not what lies straight ahead
        const off = this._onPath(v, o.position), sg = this._pathAt;
        if (off < hw + ohw + 0.25) { const g = sg - hl - ohl; if (sg > 0.5 && (ox * dx + oz * dz > 0 || sg > 9) && g < out.gap && g < range) { out.gap = g; out.obj = o; out.speed = o.velocity.x * dx + o.velocity.z * dz; out.what = o.sleep || o.wrecked || o.driver === null ? 'static' : o.driver === 'player' ? 'player' : 'car'; } continue; }
        if (sg < this._pathLen - 0.5 || ofx * dx + ofz * dz < 0.3) continue;
      }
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

  /** How far p lies from the rest of the lane a car is following; this._pathAt = metres along it, this._pathLen = what is left of it. */
  _onPath(v, p) {
    const P = v.ai.path; let ax = v.position.x, az = v.position.z, d = 0, best = 1e9, at = 0;
    for (let i = v.ai.seg + 1; i < P.length; i++) {
      const b = P[i], x = b.x - ax, z = b.z - az, L = Math.hypot(x, z); if (L < 0.05) continue; const t = clamp(((p.x - ax) * x + (p.z - az) * z) / (L * L), 0, 1), q = Math.hypot(ax + x * t - p.x, az + z * t - p.z);
      if (q < best) { best = q; at = d + L * t; } d += L; ax = b.x; az = b.z;
    }
    this._pathAt = at; this._pathLen = d; return best;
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
      const d = Math.hypot(v.position.x - pos.x, v.position.z - pos.z, levelGap(v.position.y, pos.y));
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
      const dx = v.position.x - pos.x, dz = v.position.z - pos.z, d = Math.hypot(dx, dz, levelGap(v.position.y, pos.y));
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
    const cold = !v.ext && !v.meta.hitch && !v.engineOn && (v.parked || this.t - v.lastPlayerT > 5) && !v.dry, flat = cold && G.tuning?.build?.(v).wear.battery > 0.8;
    v.offT = 0; v.engineOn = false; v.brakeT = 0; v.stallT = flat ? 1.5 : 0; v.gIdx = 0; if (cold) G.events?.emit?.(flat ? 'engine:crank' : 'engine:start', { v }); if (flat) G.hud?.notify?.('Le cuesta arrancar: la batería está en las últimas', 2600);
    v.tripT = this.t; v.trip = 0; if (v.hood > 0) this.toggleHood(v, false);
    v.playerUsed = true; v.missionLock = false; v.sleep = false; v.stopRequested = false;
    if (v.ai) v.ai.mode = v.ai.mode === 'park' ? 'traffic' : v.ai.mode;
    if (v.parked) {
      v.parked = false;
      if (v.spot) { v.spot.v = null; v.spot.gone = true; v.spot = null; }
      if (v.locked) {
        v.locked = false;
      }
    }
  }

  // somebody else's parked car, never driven by the player: it has to be opened first
  shut(v) { return !!v && !v.ext && (v.parked && (!v.persistent || v.holiday) || v.missionLock) && !v.playerUsed && !v.homeCar && v.driver === null && !v.wrecked; }
  // the side window goes: glass on the pavement, the alarm on, and somebody picks up the phone
  smashWindow(v, x, z) {
    const G = this.G; v.glassBroken = true; v.alarmT = 16; v.hot = this.t + 300; G.audio?.play?.('glass', { position: { x, y: 1.1, z }, volume: 1 }); G.cameraRig?.shake?.(0.16, 0.18);
    for (let i = 0; i < 34; i++) { const a = Math.random() * TAU, s = 0.5 + Math.random() * 2.2; this.fire.spawn(x + (Math.random() - 0.5) * 0.3, v.y + 0.95 + Math.random() * 0.3, z + (Math.random() - 0.5) * 0.3, Math.cos(a) * s, 0.8 + Math.random() * 2, Math.sin(a) * s, 0.7 + Math.random() * 0.6, 0.07, 0.05, 0.6, 0.85, 0.95, 0.95, 0.4, 0.5, 0.6, 11, 0.4); }
    G.events?.emit?.('crime', { type: 'carTheft', position: v.position.clone(), severity: 1.2, vehicle: v, loud: true });
  }
  // a door that swings: a dark doorway over the flank and a leaf in the colour of the car. k = 0 shut .. 1 open
  _doorMesh() {
    const g = new THREE.Group(), leaf = new THREE.Group(), std = (c, r = 0.4) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: 0.3 }); this._doorPaint = std('#ffffff'); const dark = new THREE.MeshBasicMaterial({ color: '#060607' }), trim = std('#1b1c20', 0.8), B = (w, h, d, m, x, y, z, p) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); p.add(o); return o; };
    B(0.02, 1, 1, dark, 0, 0.5, -0.5, g); B(0.05, 0.62, 1, this._doorPaint, 0.02, 0.31, -0.5, leaf); B(0.03, 0.6, 0.96, trim, -0.012, 0.31, -0.5, leaf); for (const z of [-0.03, -0.97]) B(0.035, 0.4, 0.05, trim, 0.015, 0.8, z, leaf); B(0.035, 0.05, 1, trim, 0.015, 0.99, -0.5, leaf); B(0.05, 0.03, 0.14, std('#c8cdd2', 0.2), 0.055, 0.5, -0.88, leaf); g.add(leaf); g.userData.leaf = leaf; g.visible = false; this.root.add(g); return g;
  }
  swingDoor(v, k, side = 1) {
    const D = this._door || (this._door = this._doorMesh()), M = v?.meta; if (!v || k <= 0.01 || M?.bike || v.ext) { D.visible = false; return; }
    const open = M.open, h = open ? 0.5 : Math.min(1.15, M.H * 0.62), y = Math.max(0.24, M.H * 0.2), len = Math.min(1.12, M.L * 0.235); if (D.parent !== v.object) v.object.add(D); D.visible = true; D.position.set(side * (M.W / 2 - (M.H > 1.7 ? 0.02 : 0.035)), y, M.seat.z + len * 0.72); D.scale.set(side, h, len); D.userData.leaf.rotation.y = -k * 1.05; this._doorPaint.color.copy(v.color);
  }

  _doorWorld(v) {
    const h = v.heading, ch = Math.cos(h), sh = Math.sin(h);
    const lx = v.width / 2 + 0.7, lz = v.seat.z;
    return { x: v.position.x + lx * ch + lz * sh, z: v.position.z - lx * sh + lz * ch };
  }

  // --------------------------------------------------------------------------- physics
  /** Height of the land: 0 on the streets of the city, the hills of the island beyond the bridge. Never below the surf. */
  _land(x, z) { const W = this.G.world; if (x < 560 && x > -600 && z > -600 || !W?.terrainHeight) { this._isl = false; return 0; } const h = W.terrainHeight(x, z); this._isl = h > 0.02 || h < -0.02; return h > -0.5 ? h : -0.5; }
  /** Slope under a car on the hills: v.gradF along it (+ = uphill), and it leans with the land. */
  _lie(v, x, z, dt) {
    const s = Math.sin(v.heading), c = Math.cos(v.heading), a = (v.meta.wb || 2.6) / 2, b = v.width / 2;
    const gF = (this._land(x + s * a, z + c * a) - this._land(x - s * a, z - c * a)) / (2 * a), gL = (this._land(x + c * b, z - s * b) - this._land(x - c * b, z + s * b)) / (2 * b);
    v.gradF = damp(v.gradF || 0, clamp(gF, -1.2, 1.2), 18, dt); if (!v.airborne) v.airRoll = damp(v.airRoll, Math.atan(clamp(gL, -1, 1)) * (v.meta.bike ? 0.15 : 1), 12, dt);
  }
  _power(v) { const T = this.G.tuning; return v.meta?.wheels?.length && !v.meta.hitch && T?.power ? T.power(v) : null; }
  /** Water between tyre and road: worn or slick tyres cut through it worse, and over 90 km/h in heavy rain the car floats (much less on 'arcade'). */
  _film(v, p, sp) { const wet = this.G.world?.U?.uWet?.value || 0; if (wet < 0.05) { v.aqua = 0; return 1; } const k = v.aqua = smoothstep(24, 44, sp) * smoothstep(0.45, 0.9, wet) * (2 - p.wet); return (1 - (1 - p.wet) * wet) * (1 - k * (this.G.settings.driving === 'arcade' ? 0.1 : 0.38)); }
  /** One gear up (+1) or down (-1) on the player's manual gearbox. */
  shift(v, d) {
    const p = this._power(v); if (!p || v.shT > 0 || v.speed < -0.6) return false; const g = clamp((v.gIdx || 0) + d, 0, p.gears - 1); if (g === v.gIdx) return false;
    if (d < 0 && Math.abs(v.speed) * p.ratio[g] > p.redline * 1.12) { this.G.hud?.notify?.('Esa marcha no entra a esta velocidad', 1100); return false; }
    v.gIdx = g; v.shT = v.shiftT = p.shift; v.shifts = (v.shifts || 0) + 1; this.G.events?.emit?.('gear', { v, gear: g + 1 }); return true;
  }
  /** Engine, clutch and gearbox of the player's car: push in m/s² (tuning.js has the formulas; stats() runs the same ones). */
  _drive(v, p, vF, tyre, healthK, sim, dt) {
    const c = v.ctrl, G = this.G, sp = Math.abs(vF), hot = v.hotK ?? 1; let g = Math.min(v.gIdx || 0, p.gears - 1), thr = c.accel; v.wheelspin = 0; v.tcsOn = false;
    if (v.shT > 0) v.shT -= dt;
    else if (!v.manual || c.reverse > 0 || vF < -0.6) {
      const n = c.reverse > 0 || vF < -0.6 ? 0 : autoGear(p, g, sp, Math.max(thr, c.brake * 0.45));
      if (n !== g && !(v.drifting && n > g && thr < 0.95) && (this.t - (v._gT ?? -9) > 0.35 || n < g && thr > 0.9)) { v.shifts = (v.shifts || 0) + 1; v.shT = v.shiftT = p.shift; v._gT = this.t; g = n; G.events?.emit?.('gear', { v, gear: g + 1 }); }
    } else if (!sim && g > 0 && sp * p.ratio[g] < p.idle * 0.8) { g--; v.shT = p.shift; }                                   // arcade never leaves you in the wrong gear
    v.gIdx = g;
    // a real clutch: in 'sim' with a manual box, a high gear at walking pace kills the engine
    if (v.stallT > 0) { v.stallT -= dt; if (v.stallT <= 0) { if (thr > 0.05 || c.reverse > 0.05) { v.gIdx = 0; G.events?.emit?.('engine:start', { v }); } else v.stallT = 0.01; } v.rpm = damp(v.rpm || 0, 0, 8, dt); return 0; }
    const lug = p.electric ? 1 : sp * p.ratio[g] / p.idle;
    if (sim && v.manual && g > 1 && lug < 0.62 && !(v.shT > 0) && vF > -0.3 && !v.dry) { v.lugT = (v.lugT || 0) + dt; if (v.lugT > 0.5) { v.lugT = 0; v.stallT = 0.9; G.audio?.play?.('empty', { volume: 0.6 }); G.events?.emit?.('engine:stall', { v }); G.hud?.notify?.('Se ha calado. Reduce con {Z} y acelera', 2200); return 0; } } else v.lugT = 0;
    const rpm = healthK > 0 ? c.reverse > 0 || vF < -0.6 ? Math.max(p.idle, Math.min(p.redline, p.idle + sp / v.spec.revTop * p.redline * 0.7)) : rpmAt(p, g, sp, thr) : p.electric ? 0 : sp * p.ratio[g] * 0.6;
    let a = 0;
    if (thr > 0 && vF > -0.6) {
      // boost takes a moment to build; the figures of the data sheet are with it built
      v.boost = damp(v.boost || 0, p.bar ? p.bar * thr * smoothstep(p.spool - 0.18, p.spool + 0.14, rpm / p.e.redline) : 0, thr > 0.1 ? 4.5 : 9, dt);
      a = push(p, g, sp) * thr * healthK * hot * (v.shT > 0 ? p.gap : 1) * (sim && lug < 1 && g > 0 ? 0.35 + 0.65 * lug : 1);
      const hold = p.trac * tyre;
      if (a > hold) { const over = Math.min(1, (a - hold) / 5); v.wheelspin = over; if (sim && NO_TCS.has(v.type)) a = hold * 0.96; else { a = hold; v.tcsOn = sp > 2; v.wheelspin *= sim ? 0.5 : 0.8; } }
    } else v.boost = damp(v.boost || 0, 0, 7, dt);
    v.rpm = damp(v.rpm || p.idle, Math.min(p.cut, rpm * (1 + 0.3 * v.wheelspin * (g === 0 ? 1 : 0.4)) + (c.handbrake && thr > 0 ? thr * p.redline * 0.25 : 0)), v.shT > 0 ? 16 : 22, dt);
    return a;
  }
  // ground for a car whose wheels are at height y: street, stunt ramp, or (off the street) the roof under it
  _groundAt(x, z, y = 0) {
    const ramps = this.G.world?.ramps;
    let gy = this._land(x, z), slope = 0, rh = 0; this._gTerr = this._isl;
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
    this._gRoof = false;
    if (y > 1.2 && this.G.world?.supportAt) {
      const s = this.G.world.supportAt(x, z, y, 0.6, 0.3);
      if (s.kind === 'solid' && s.y > gy) { gy = s.y; slope = 0; this._gRoof = true; }
    }
    this._gSlope = slope; this._gHead = rh;
    return gy;
  }

  // streets, pavements and the airfield (raster class 8): anywhere else the tyres sink a little
  _paved(x, z) { const W = this.G.world, k = W._rast ? W._rast(x, z) : -1; return k < 0 ? W.isRoad(x, z) || !!W.isSidewalk?.(x, z) : k === 1 || k === 2 || k === 7 || k === 8; }

  /**
   * Turning over without being hit. Two ways: a car sliding sideways whose wheels catch a kerb or dig into soft ground (tripping), and a
   * tall vehicle cornering harder than its width allows: first the inner wheels lift (v.lift 0..1), and if it goes on, it falls over.
   */
  _topple(v, vF, vL, dt) {
    const G = this.G; if (v.distP > 120 || v.meta.bike || v.ext || v.air || v.exploded || !v.meta.wheels.length) return;
    const W = G.world, w = v.width * 0.45 * (vL > 0 ? 1 : -1), k = W._rast ? W._rast(v.position.x + Math.cos(v.heading) * w, v.position.z - Math.sin(v.heading) * w) : 1, was = v._ras; v._ras = k; // under the wheels that lead
    const easy = v.driver === 'player' && G.settings.driving === 'arcade', side = vL > 0 ? 1 : -1, tall = v.height / v.width;
    const kerb = was === 1 && k === 2, soft = (was === 1 || was === 2) && k !== 1 && k !== 2 && k !== 7 && k !== 8 && k !== 4;
    if (was !== undefined && (kerb || soft)) {
      const a = Math.abs(vL), need = (kerb ? 6.8 : 9.5) * (easy ? 1.5 : 1) * clamp(1.25 - (tall - 0.72) * 0.7, 0.72, 1.25);
      if (kerb && a > 2.5) { v.rollV -= side * Math.min(1.6, a * 0.16); v.bounceV += 0.3; }
      if (a > need) return this._roll(v, side, clamp(3.4 + (a - need) * 0.45, 3.4, 7.5), 2.6 + Math.min(2.4, a * 0.13));
    }
    // sideways acceleration against half the track over the height of the centre of gravity
    const lim = GRAV * 0.5 * v.width * 0.88 / (v.height * 0.46), acc = Math.abs(vF * v.yawRate), over = tall > 0.95 && !easy && v.driver === 'player' ? acc / lim - 0.86 : -1;
    v.lift = clamp((v.lift || 0) + (over > 0 ? over * 2.6 : -1.8) * dt, 0, 1);
    if (v.lift > 0.02 && v.tiltT === undefined) { const s = vF * v.yawRate > 0 ? -1 : 1; v.rollV += -s * v.lift * 5 * dt; if (v.lift >= 1) { v.lift = 0; this._roll(v, s, 3.2, 1.6); } }
  }
  /** Throws a car over to its side (+1 = towards its left, +x). */
  _roll(v, side, spin, up) {
    v.airborne = true; v.rolling = true; v.tumbles = 0; v.vy = Math.max(v.vy, up); v.tiltVZ = -side * spin; v.tiltVX = (Math.random() - 0.5) * 0.5; v.tiltT = undefined;
    this.G.audio?.play?.('crash', { position: v.position, volume: 0.6, pitch: 0.9 }); if (v.driver === 'player') this.G.cameraRig?.shake?.(0.5, 0.5);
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
      const healthK = (v.health < 150 ? 0.45 : v.health < 350 ? 0.8 : 1) * (v.dry ? 0 : 1) * (v.eng === undefined ? 1 : this.G.averia.k(v)), p = v.driver === 'player' ? this._power(v) : null, tow = v.trailer ? v.mass / (v.mass + v.trailer.mass * 0.75) : 1;
      const GRIP = p ? p.grip : S.grip, CORNER = p ? p.corner : S.latAcc;
      // grip of the ground under the car (mu 1 = dry asphalt), of its tyres, and the load that braking and accelerating move
      const sim = v.driver === 'player' && G.settings.driving !== 'arcade', mu = (v.driver === 'player' ? this._muSides(v, sh, ch) : this._mu(v)) * (p ? this._film(v, p, absF) : 1), flat = v.flat ? v.flat.reduce((q, w) => q + w, 0) / v.flat.length : 0, tyre = mu * (1 - flat * 0.55), load = sim ? clamp((v._la || 0) * 0.011, -0.16, 0.14) : 0;
      v.mu = tyre;
      if (p) a = this._drive(v, p, vF, tyre, healthK, sim, dt) * tow;
      else if (c.accel > 0 && vF > -0.6) {
        const x = Math.max(0, vF) / S.top;
        a += S.accel * c.accel * Math.max(0, 1 - Math.pow(x, 1.6)) * healthK * (1 + 0.25 * (1 - Math.min(1, absF / 8)));
        // the driven wheels can only push as hard as they hold: on sand, grass or in the wet they spin first
        const hold = 10.5 * tyre; v.wheelspin = a > hold ? Math.min(1, (a - hold) / 4) : 0; if (a > hold) a = hold * 0.9;
      }
      if (c.reverse > 0 && vF > -S.revTop) a -= S.accel * 0.55 * c.reverse * (p ? healthK * (v.stallT > 0 ? 0 : 1) : 1);
      // in a slide much of the drive turns into wheelspin (handbrake locks the rear: almost none)
      if (a > 0) a *= lerp(1, c.handbrake ? 0.2 : 0.5, v.driftK || 0);
      const hill = v.hilly ? -GRAV * v.gradF / Math.sqrt(1 + v.gradF * v.gradF) : 0;   // gravity along the road, only where there are hills
      vF += (a + hill) * dt;
      // drift state (with hysteresis): handbrake, power oversteer or a big slip angle
      const spd0 = Math.hypot(vF, vL);
      const slip0 = Math.abs(Math.atan2(vL, Math.max(Math.abs(vF), 2.5)));
      if (c.handbrake && spd0 > 7) v.driftT = 0.45;
      // power oversteer: rear-heavy cars break loose with full throttle at full lock from low speed
      if (v.driver === 'player' && (S.oversteer >= 0.4 || sim && p.drive === 'RWD' && v.wheelspin > 0.3) && c.accel > 0.9 && vF > 5 && vF < 21 && Math.abs(c.steer) > S.steer * 0.72) {
        if (!v.drifting) v.yawRate += Math.sign(c.steer) * S.oversteer * 0.45;
        v.driftT = Math.max(v.driftT, 0.25);
      }
      v.driftT -= dt;
      const drifting = spd0 > 6 && (v.driftT > 0 || slip0 > (v.drifting ? 0.12 : 0.22));
      v.drifting = drifting;
      v.driftK = damp(v.driftK || 0, drifting ? 1 : 0, drifting ? 10 : 4, dt);
      const dk = v.driftK;
      // rolling + aero losses, slide scrub, engine braking when lifting off
      let dec = (p ? resist(p, vF) * (v.draft ? 1 - 0.34 * v.draft : 1) : 0.32 + 0.018 * absF) + Math.abs(vL) * 0.04 * dk;
      if (c.accel < 0.05 && c.brake === 0 && c.reverse === 0 && !c.handbrake) dec += (p ? (p.electric ? 2.2 * Math.min(1, absF / 6) : 0.55 + 2.3 * Math.min(1, (v.rpm || 0) / p.redline) * (sim ? 1.2 : 1)) : 1.1 + 0.03 * absF) * (S.mass > 4000 ? 1.3 : v.meta.bike ? 0.8 : 1);
      let bd = 0; v.absOn = false;
      if (c.brake > 0) {
        const hold = 15.5 * tyre * (sim && !v.air ? 1 : 1.05) * (p ? p.tyre : 1); let B = (p ? p.brake : S.brake) * c.brake * (v.trailer ? Math.max(tow, 0.8) : 1);
        // discs get hot: long hard braking bites less and less until they cool down
        if (p) { v.brakeT = Math.min(1.5, (v.brakeT || 0) + c.brake * absF * dt * 0.0095 * Math.sqrt(p.massK)); if (sim) B *= 1 - 0.3 * p.fade * smoothstep(0.75, 1.4, v.brakeT); }
        if (B > hold) { B = hold; if (absF > 6) { if (p && !(sim && NO_ABS.has(v.type))) { v.absOn = true; if (!sim) v.lockT = this.t; } else { v.lockT = this.t; if (sim) B *= 0.88; } } }
        bd += B;
      }
      if (v.brakeT > 0) v.brakeT = Math.max(0, v.brakeT - dt * (0.05 + absF * 0.0022));
      if (v.holdOn && v.driver === 'player') bd = Math.max(bd, 7);
      v.rough = 0;
      if (c.handbrake) bd += 2.0 + 3.0 * (1 - smoothstep(0.1, 0.35, slip0)); // locked rear: stops well in a straight line, slides freely when sideways
      // being shoved by another car (the player pushing a stopped car): locked tyres skid, it gets pushed along
      const shoved = this.t - (v.shoveT ?? -9) < 0.3;
      if (shoved) bd = Math.min(bd, 6);
      dec += bd + flat * (1.2 + absF * 0.05);
      if (W?.isRoad && v.distP < 200 && !this._paved(v.position.x, v.position.z)) { dec += 0.9 + absF * 0.02; v.rough = 1; } // grass / sand
      const dv = dec * dt;
      if (Math.abs(vF) <= dv) vF = 0; else vF -= Math.sign(vF) * dv;
      // lateral grip: blends from full grip to a looser slide; part of the scrubbed lateral speed is
      // redirected along the heading (tyres push the car along its path) so slides keep their momentum
      const ovK = Math.min(1, S.oversteer * 1.6);
      const gripK = tyre * (1 - Math.max(0, load) * 0.5), driftLat = GRIP * gripK * (c.handbrake ? 0.22 : lerp(0.5, 0.3, c.accel * ovK));
      let latK = lerp(GRIP * gripK, driftLat, dk);
      if (spd0 < 4) latK = Math.max(latK, 10);
      if (shoved) latK = Math.min(latK, 2.5);
      const sBefore = Math.hypot(vF, vL);
      const vL0 = vL; vL *= Math.exp(-latK * dt);
      // tyres can only take so much sideways speed away per second: a big slide runs on for metres instead of stopping dead
      if (spd0 > 4 && (sim || v.driver === null)) { const mx = (sim ? 1.75 : 1.1) * CORNER * tyre * dt; if (Math.abs(vL0 - vL) > mx) vL = vL0 - Math.sign(vL0) * mx; }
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
      const lock = sim && this.t - (v.lockT ?? -9) < 0.08 ? 0.45 : 1, latMax = CORNER * tyre * (1 + 0.7 * dk) * (1 - load) * lock * (p?.drive === 'FWD' ? 1 - 0.18 * v.wheelspin : 1); // weight on the nose helps it turn in, full throttle makes it run wide
      const rMax = latMax / Math.max(spd, 1.5);
      rT = clamp(rT, -rMax, rMax);
      if (v.assistYaw && v.driver === 'player') rT += v.assistYaw * (1 - dk);
      if (sim && v.split && absF > 4) rT += v.split * (c.brake * 0.5 + c.accel * 0.12) * Math.min(1, absF / 16) * (NO_ABS.has(v.type) ? 1.6 : 1); // one side on grass or sand: braking swings the car to the side that grips
      if (v.pull) rT += v.pull * clamp(vF / 12, -1, 1); // a bent or flat wheel drags to its side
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
      longAcc = (vF - prevF) / dt; v._la = damp(v._la || 0, clamp(longAcc, -16, 12), 6, dt);
      v.braking = c.brake > 0.05 || (c.handbrake && absF > 1) || (v.driver !== null && absF < 0.3 && c.brake > 0) || !!v.holdOn && v.driver === 'player';
      v.reversing = vF < -0.3 && c.reverse > 0;
    } else {
      vF *= Math.exp(-0.05 * dt);
      v.yawRate *= Math.exp(-0.4 * dt);
      v.drifting = false;
      v.braking = c.brake > 0.05;
    }
    if (!v.airborne && !v.flipped && !v.sinking) this._topple(v, vF, vL, dt);
    v.throttle = c.accel - c.brake;
    v.heading = h0 + v.yawRate * dt;
    // velocity recomposed in the OLD frame (the new heading creates slip next step)
    vx = vF * sh + vL * ch; vz = vF * ch - vL * sh;
    let nx = v.position.x + vx * dt, nz = v.position.z + vz * dt;

    // vertical: ramps, air, landing
    const gy = this._groundAt(nx, nz, v.y);
    v.onRoof = this._gRoof && !v.airborne;
    const hilly = v.hilly = this._gTerr && !v.onRoof && this._gSlope === 0;
    if (hilly) this._lie(v, nx, nz, dt); else { v.gradF = 0; if (v.airRoll && !v.airborne) v.airRoll = Math.abs(v.airRoll) < 1e-3 ? 0 : damp(v.airRoll, 0, 10, dt); }
    if (!v.airborne && !v.sinking) {
      if (v.waterT > 0 && gy < 0) v.vy = 0; // afloat: the block below sets the height
      else if (gy > v.y + 0.75) { // ramp side / back = wall
        nx = v.position.x; nz = v.position.z; vx *= -0.3; vz *= -0.3;
        this._impact(v, Math.hypot(vF, vL) * 0.8, nx, nz);
      } else if (gy < v.y - (hilly ? 0.3 : 0.12) || hilly && Math.hypot(vx, vz) > 14 && (gy - v.y) / dt < v.vy - GRAV * dt - 2.4) {
        v.airborne = true; // launched off the lip or over the brow of a hill; keep vy
      } else {
        const ny = gy;
        v.vy = (ny - v.y) / dt;
        v.y = ny;
        if (hilly) v.airPitch = damp(v.airPitch, -Math.atan(v.gradF), 14, dt);
        else if (this._gSlope > 0) {
          const along = Math.cos(v.heading - this._gHead);
          v.airPitch = damp(v.airPitch, -Math.atan(this._gSlope) * along, 12, dt);
        } else v.airPitch = damp(v.airPitch, 0, 10, dt);
      }
    }
    if (v.tiltT !== undefined) { // rocking to rest after a roll
      v.tiltZ = v.airborne ? v.tiltZ : damp(v.tiltZ, v.tiltT, 7, dt);
      if (v.airborne || Math.abs(v.tiltZ - v.tiltT) < 0.015) { if (!v.airborne) v.tiltZ = v.tiltT; v.tiltT = undefined; }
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
        // still turning over and still travelling: it bounces off the ground and goes round again, losing a third of its spin each time
        const hv = Math.hypot(vx, vz);
        if (v.rolling && !v.exploded && Math.abs(v.tiltVZ) > 2.4 && hv > 5.5 && (v.tumbles || 0) < 5) {
          v.tumbles = (v.tumbles || 0) + 1; v.airborne = true; v.y = floor + 0.02; v.vy = Math.min(3.6, 1.1 + hv * 0.12); v.tiltVZ *= 0.74; v.tiltVX *= 0.6; vx *= 0.8; vz *= 0.8; v.yawRate *= 0.7;
          G.audio?.play?.('crash', { position: v.position, volume: 0.75, pitch: 0.75 + Math.random() * 0.2 });
          if (v.distP < 90) { this._sparks(v.position.x, floor + 0.3, v.position.z, 9); this._debris(v.position.x, floor + 0.5, v.position.z, v); if (G.physics?.panel && Math.random() < 0.45) G.physics.panel(v.position.x, floor + 0.7, v.position.z, v.color, v, (Math.random() * 4) | 0); }
          const sd = v.tiltVZ > 0 ? 1 : -1; this._dent(v, v.position.x + ch * sd * v.width, v.position.z - sh * sd * v.width, 0.5, 1.4);
          this.damage(v, 45 + hv * 2.5, { type: 'crash' });
        } else if (v.exploded || v.rolling) {
          const w = wrapAngle(v.tiltZ), up = Math.abs(w) > 1.45; v.tumbles = 0;
          v.tiltVX = 0; v.tiltVZ = 0; v.tiltX = clamp(wrapAngle(v.tiltX), -0.3, 0.3) * 0.5;
          if (v.exploded) v.tiltZ = up ? Math.PI : clamp(w, -0.25, 0.25); else { v.tiltZ = w; v.tiltT = up ? (w < 0 ? -Math.PI : Math.PI) : 0; } // settles onto its wheels or its roof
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
      const maxH = v.airborne ? v.y + 0.2 : v.onRoof ? v.y + 0.35 : hilly || v.y > 0.6 ? v.y + 0.3 : Infinity;
      const iM = 1 / v.mass, iI = 1 / v.inertia;
      let wv = v.yawRate, bestImp = 0, bx = 0, bz = 0, bThin = false, scrape = 0, sx = 0, sz = 0;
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
              this._dent(v, cx + s1 * Math.sign(off || v.speed) * r, cz + c1 * Math.sign(off || v.speed) * r, 0.1 + spec.damage * 0.008, spec.tall ? 0.7 : 0.4);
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
          if (Math.abs(vt) > scrape) { scrape = Math.abs(vt); sx = px; sz = pz; }
        }
        if (!any) break;
      }
      // a single crash = one impact (several circles / passes / sub-steps touching the same wall)
      if (bestImp > 2.5) this._impact(v, bestImp, bx, bz, null, false, bThin);
      if (scrape > 6 && Math.random() < 0.5 && v.distP < 60) this._sparks(sx || nx, 0.4, sz || nz, 2);
      if (scrape > 3 && this.t - (v._scrT ?? -9) > 0.25) { v._scrT = this.t; this._dent(v, sx, sz, 0.12 + Math.min(0.15, scrape * 0.006), 0.4 + Math.random() * 0.5); }
      v.yawRate = wv;
    }
    // water: the surf zone is forgiving (drag, spray, the car settles and bobs for a moment and can still
    // reverse out); deeper in, or after ~1.6 s, it goes under
    if (!v.sinking && !v.airborne && !v.onRoof && W?.isWater && W.isWater(nx, nz)) {
      if (!(v.waterT > 0)) {
        v.waterDist = 0; v.waterY = clamp(-v.y, 0, 0.5); // off a quay it is already at the level of the sea
        G.audio?.play?.('splash', { position: v.position, volume: clamp(Math.hypot(vx, vz) / 14, 0.35, 1) });
        this._splash(nx, nz, Math.hypot(vx, vz));
      }
      v.waterT = (v.waterT || 0) + dt;
      v.waterDist += Math.hypot(vx, vz) * dt;
      const k = Math.exp(-1.5 * dt); vx *= k; vz *= k; v.yawRate *= k;
      v.y = -Math.max(v.waterY, Math.min(0.42, v.waterT * 0.3)) + Math.sin(this.t * 3.1 + v.id) * 0.04;
      if (Math.hypot(vx, vz) > 2 && Math.random() < 0.5 && v.distP < 90) {
        const a = Math.random() * TAU;
        this.smoke.spawn(nx + Math.cos(a) * v.width * 0.6, 0.1, nz + Math.sin(a) * v.width * 0.6, vx * 0.3 + Math.cos(a), 1.5 + Math.random() * 2, vz * 0.3 + Math.sin(a), 0.8, 0.5, 1.4, 0.85, 0.9, 0.95, 0.6, 0.8, 0.88, 0.95, 6, 0.8);
      }
      if (v.waterT > 1.6 || v.waterDist > 7) this._startSink(v);
    } else if (!v.sinking && v.waterT > 0 && !(W?.isWater && W.isWater(nx, nz))) { v.waterT = 0; v.waterDist = 0; }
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
    const U = SUSP[v.type] || SUSP.sedan, soft = U.soft * (v.driver === 'player' && v._pow ? v._pow.roll : 1), worn = v.health < 400 ? 0.55 : 1; // tired dampers after a lot of abuse: it keeps rocking
    let pitchT = clamp(-longAcc * 0.0065 * soft, -0.09, 0.09), rollT = clamp(latAcc * 0.0042 * soft, -0.1, 0.1) * (v.meta.bike ? 0 : 1), heaveT = 0;
    if (v.distP < 110 && !v.sinking) {
      const sp = this._suspension(v, nx, nz, dt);
      pitchT += sp.pitch; rollT += sp.roll; heaveT = sp.heave;
    }
    v.pitchV += ((pitchT - v.pitch) * U.k * 0.6 - v.pitchV * U.c * 0.85 * worn) * dt; v.pitch += v.pitchV * dt;
    v.rollV += ((rollT - v.roll) * U.k * 0.55 - v.rollV * U.c * 0.8 * worn) * dt; v.roll += v.rollV * dt;
    v.bounceV += ((heaveT - v.bounce) * U.k - v.bounceV * U.c * worn) * dt; v.bounce += v.bounceV * dt;
    if (v.meta.bike) v.lean = damp(v.lean, clamp(latAcc * 0.055, -0.75, 0.75), 6, dt);
    // curbs: small bump when crossing road/sidewalk boundaries
    if (v.driver === 'player' && W?.isSidewalk && Math.abs(v.speed) > 4 && !v.airborne) {
      const sw = W.isSidewalk(nx, nz);
      if (v._onSw !== undefined && sw !== v._onSw && Math.abs(v.speed) > 9) G.cameraRig?.shake?.(clamp(Math.abs(v.speed) / 160, 0.05, 0.2), 0.15);
      v._onSw = sw;
    }
    v.spin += v.speed / Math.max(0.2, v.meta.wheels[0].r) * dt * (v.airborne ? 1 : 1);
    // skid marks + tyre smoke
    if (v.flat && v.distP < 70 && Math.abs(v.speed) > 5 && Math.random() < 0.35) { const i = v.flat.indexOf(1), w = v.meta.wheels[i]; if (w) { const s = Math.sin(v.heading), k = Math.cos(v.heading); this._sparks(nx + w.x * k + w.z * s, 0.06, nz - w.x * s + w.z * k, 1); } }
    const skidding = !v.airborne && !v.sinking && (v.drifting || v.driver === 'player' && v.wheelspin > 0.35 && c.accel > 0.7 || this.t - (v.lockT ?? -9) < 0.1 && G.settings.driving !== 'arcade' || (v.braking && c.brake > 0.7 && Math.abs(v.speed) > 12) || (c.accel > 0.9 && Math.abs(v.speed) < 6 && S.accel > 8.5 && v.driver === 'player'));
    this._skid(v, skidding, dt);
    // sleep when idle
    if (v.driver === null && !v.airborne && Math.abs(v.speed) < 0.04 && Math.abs(vL) < 0.04 && Math.abs(v.yawRate) < 0.01 && !v.sinking && v.fuse < 0) {
      v.idleT = (v.idleT || 0) + dt;
      if (v.idleT > 0.6) { v.sleep = true; v.velocity.set(0, 0, 0); v.yawRate = 0; v.idleT = 0; }
    } else v.idleT = 0;
  }

  // height of the road under each wheel: kerbs, sand and grass are uneven, streets have joints and patches; in the air the
  // wheels hang. Fills v.sus (per wheel) and returns what the springs should settle to.
  _wheelGround(x, z, sp) {
    const W = this.G.world, k = W._rast ? W._rast(x, z) : 1;
    if (k === 2 || k === 7) return 0.15;
    if (k === 1 || k === 8) return Math.sin(x * 0.9 + z * 1.7) * Math.sin(x * 2.3 - z * 0.7) * 0.008;
    return (Math.sin(x * 1.1 + z * 0.6) + Math.sin(z * 1.9 - x * 0.8)) * 0.022 * Math.min(1, 0.4 + sp * 0.06);
  }
  _suspension(v, x, z, dt) {
    const W = v.meta.wheels, n = W.length, s = Math.sin(v.heading), c = Math.cos(v.heading), S = v.sus || (v.sus = new Float32Array(n)), o = this._so || (this._so = { pitch: 0, roll: 0, heave: 0 });
    const flat = v.airborne ? -0.11 : v.onRoof || v.y > 0.02 && !v.hilly || v.flipped ? 0 : null, k = 1 - Math.exp(-(v.airborne ? 9 : 34) * dt), sp = Math.abs(v.speed);
    let f = 0, r = 0, L = 0, R = 0, nf = 0, nr = 0, nl = 0, ng = 0, zf = 0, zr = 0, m = 0;
    for (let i = 0; i < n; i++) {
      const w = W[i], g = flat ?? this._wheelGround(x + w.x * c + w.z * s, z - w.x * s + w.z * c, sp);
      S[i] += (g - S[i]) * k; const h = S[i] - (v.flat?.[i] ? 0.07 : 0); m += h;
      if (w.z >= 0) { f += h; zf += w.z; nf++; } else { r += h; zr += w.z; nr++; }
      if (w.x > 0.05) { L += h; nl++; } else if (w.x < -0.05) { R += h; ng++; }
    }
    if (v.airborne || !n) { o.pitch = o.roll = 0; o.heave = v.airborne ? 0.05 : 0; return o; }
    o.heave = m / n;
    o.pitch = nf && nr ? -(f / nf - r / nr) / Math.max(1, zf / nf - zr / nr) : 0;
    o.roll = nl && ng ? (L / nl - R / ng) / Math.max(1, v.width * 0.8) : 0;
    return o;
  }

  // surface under the car: asphalt 1, wet asphalt less, pavement, grass, sand
  _muSides(v, s, c) {
    const w = v.width * 0.42; if (v.onRoof) { v.split = 0; return this._mu(v); }
    const L = this._mu(v, v.position.x + c * w, v.position.z - s * w), R = this._mu(v, v.position.x - c * w, v.position.z + s * w); v.split = L - R; return (L + R) / 2;
  }
  _mu(v, x = v.position.x, z = v.position.z) {
    const W = this.G.world; if (v.distP > 150) return 1; const k = W._rast ? W._rast(x, z) : 1, wet = W.U?.uWet?.value || 0, soft = v.type === 'suv' || v.type === 'pickup' ? 0.13 : v.type === 'lince' ? 0.16 : 0;
    if (v.onRoof) return 0.95; if (k === 1 || k === 8) return 1 - 0.3 * wet; if (k === 2 || k === 7) return 0.96 - 0.3 * wet; if (k === 3) return 0.6 + soft; return 0.74 + soft - 0.16 * wet;
  }
  _align(v) { const W = v.meta.wheels; let p = 0; for (let i = 0; i < W.length; i++) { const k = (v.bent?.[i] || 0) * 0.5 + (v.flat?.[i] || 0) * 0.09; if (k && (W[i].steer || v.flat?.[i])) p += Math.sign(W[i].x || 0) * k; } v.pull = clamp(p, -0.16, 0.16); }
  /** Lets the air out of a wheel (index, or the nearest to a point). */
  puncture(v, i) {
    if (!v || v.ext || v.net || v.exploded || !v.meta.wheels.length) return false; const W = v.meta.wheels;
    if (typeof i !== 'number') { const s = Math.sin(v.heading), c = Math.cos(v.heading), dx = i.x - v.position.x, dz = i.z - v.position.z, lx = dx * c - dz * s, lz = dx * s + dz * c; let b = 1e9, k = -1; W.forEach((w, q) => { const d = Math.hypot(w.x - lx, w.z - lz, w.r - (i.y - v.y)); if (d < b) { b = d; k = q; } }); if (b > W[k].r + 0.22) return false; i = k; }
    const F = v.flat || (v.flat = new Float32Array(W.length)); if (F[i]) return false; F[i] = 1; this._align(v); this.G.audio?.play?.('punch', { position: v.position, volume: 0.9, pitch: 2 }); if (v.driver === 'player') this.G.hud?.notify?.('¡Pinchazo! El coche se va a un lado', 2400);
    return true;
  }

  // a dent and its scratches where the car was touched. depth 0..1, y = height of the blow. A blow on an old dent deepens it.
  _dent(v, px, pz, depth, y = 0.6) {
    if (v.ext || v.exploded || !(depth > 0.03)) return;
    const s = Math.sin(v.heading), c = Math.cos(v.heading), dx = px - v.position.x, dz = pz - v.position.z;
    let x = (dx * c - dz * s) / (v.width / 2), z = (dx * s + dz * c) / (v.length / 2);
    const m = Math.max(Math.abs(x), Math.abs(z), 0.01); x = clamp(x / m, -1, 1); z = clamp(z / m, -1, 1); // onto the outline of the body
    const D = v.dents || (v.dents = new Float32Array(8)), A = v.dentList || (v.dentList = []);
    let e = A.find((d) => Math.abs(d.x - x) < 0.22 && Math.abs(d.z - z) < 0.16);
    if (e) e.d = Math.min(1, Math.max(e.d, depth) + depth * 0.25);
    else {
      e = { x, z, y, d: Math.min(1, depth) };
      if (A.length < 8) A.push(e);
      else { let k = 0; for (let i = 1; i < 8; i++) if (A[i].d < A[k].d) k = i; if (A[k].d > e.d) return; A[k] = e; }
    }
    for (let i = 0; i < 8; i++) {
      const d = A[i]; if (!d) { D[i] = 0; continue; }
      D[i] = ((Math.round((d.z + 1) * 31.5) * 64 + Math.round((d.x + 1) * 31.5)) * 8 + clamp(Math.round((d.y - 0.2) / 0.2), 0, 7)) * 16 + Math.max(1, Math.round(d.d * 15));
    }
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
        if (c.y0 !== undefined && c.y0 >= (v ? v.y + v.height : 2.2)) return;
        if (c._brkPend || c.over && maxH === 0.25) return; // c.over: the parapets of the bridge, high above a boat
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
    if (this.t - (v._dentT ?? -9) > 0.12) { // even a light knock leaves a mark; a hard one leaves a crater and bends the nearest wheel
      v._dentT = this.t; this._dent(v, px, pz, clamp((imp - 1.5) / 17, 0.08, 1), thin ? 0.7 : 0.55);
      if (imp > 11 && !v.ext && !v.meta.bike && v.distP < 90 && G.physics?.panel) { // bumpers, doors: what has been hit twice comes off
        const off = v.off || (v.off = [0, 0, 0, 0]); if (++off[zone] === 1 && imp > 17 || off[zone] === 2) { off[zone] = 5; G.physics.panel(px, v.y + 0.55, pz, v.color, v, zone); }
      }
      if (imp > 15 && !v.ext && !v.meta.bike) {
        let k = 0, bd = 1e9; v.meta.wheels.forEach((w, i) => { const q = Math.hypot(w.x / v.width - lx / 2, w.z / v.length - lz / 2); if (q < bd) { bd = q; k = i; } });
        const B = v.bent || (v.bent = new Float32Array(v.meta.wheels.length)); B[k] = Math.min(0.24, B[k] + 0.06 + (imp - 15) * 0.006); this._align(v);
        if (imp > 24 && Math.random() < 0.4) this.puncture(v, k);
      }
    }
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
      if (!v.ext && side && fresh && !thin && imp > 16 && !v.airborne && !v.exploded && !v.flipped && !v.meta.bike && v.type !== 'truck' && v.distP < 150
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
        if (d < 4) this.skids.add(prev.x, prev.z, x, z, w.w * 0.9, v.drifting ? 0.55 : 0.4, 0.045 + (v.hilly || v.onRoof ? v.y : 0));
        prev.x = x; prev.z = z;
        if (Math.random() < 0.7) this.smoke.spawn(x, v.y + 0.25, z, (Math.random() - 0.5) * 1.2 + v.velocity.x * 0.1, 0.6 + Math.random() * 0.6, (Math.random() - 0.5) * 1.2 + v.velocity.z * 0.1, 1.4 + Math.random(), 0.6, 2.6, 0.82, 0.82, 0.84, 0.3, 0.9, 0.9, 0.92, -0.25, 1.4);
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
        if (A.sleep && B.sleep || A.towedBy === B || B.towedBy === A) continue;
        const dx = A.position.x - B.position.x, dz = A.position.z - B.position.z;
        const lim = (A.length + B.length) / 2 + 0.3;
        if (dx * dx + dz * dz > lim * lim) continue;
        if (A.air || B.air) { if (A.y > B.y + B.height || B.y > A.y + A.height) continue; }
        else if (Math.abs(A.y - B.y) > 1.6) continue;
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
        // paint against paint: friction along the contact (Coulomb), so a glancing blow drags and turns both cars instead of sliding off like ice
        {
          const tx = -bnz, tz = bnx, wx = A.velocity.x + A.yawRate * rAz - B.velocity.x - B.yawRate * rBz, wz = A.velocity.z - A.yawRate * rAx - B.velocity.z + B.yawRate * rBx;
          const vt = wx * tx + wz * tz, rtA = rAz * tx - rAx * tz, rtB = rBz * tx - rBx * tz, jm = 0.32 * jj, jt = clamp(-vt / (iA + iB + rtA * rtA / A.inertia + rtB * rtB / B.inertia), -jm, jm);
          A.velocity.x += tx * jt * iA; A.velocity.z += tz * jt * iA; A.yawRate += jt * rtA / A.inertia * 0.6;
          B.velocity.x -= tx * jt * iB; B.velocity.z -= tz * jt * iB; B.yawRate -= jt * rtB / B.inertia * 0.6;
          if (Math.abs(vt) > 5 && Math.random() < 0.5 && A.distP < 60) this._sparks(bcx, A.y + 0.5, bcz, 2);
        }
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
      if (sp < 3 || v.distP > 160 || (v.airborne || v.air) && v.y > 1.5) continue;
      const h = v.heading, s = Math.sin(h), c = Math.cos(h);
      const hl = v.length / 2, hw = v.width / 2;
      for (const p of peds) {
        if (!p || p.alive === false || !p.position || p.state === 'dead') continue;
        if (Math.abs((p.position.y || 0) - v.y) > 2.2) continue;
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
    const eng = v.meta.engine, bay = v.hood > 0.25 ? v.meta.bay?.pos : null, ed = bay ? bay[2] : eng.z;   // out of the open bay, or through the gaps
    const ex = v.position.x + hx * ed, ez = v.position.z + hz * ed, ey = v.position.y + (bay ? bay[1] + 0.3 : eng.y + 0.1);
    const near = v.distP < 170;
    if (v.flipped && !v.air && !v.airborne && !v.exploded && !v.sinking) this._flipped(v, dt);
    if (!v.exploded && !v.sinking) {
      if (v.build?.temp > 1.02 && near && v.health >= 350 && (v.driver === 'player' || v.hood > 0)) { // boiling over: white steam
        v.smokeAcc += dt * (4 + (v.build.temp - 1) * 60);
        while (v.smokeAcc > 1) { v.smokeAcc -= 1; this.smoke.spawn(ex + (Math.random() - 0.5) * 0.7, ey, ez + (Math.random() - 0.5) * 0.4, v.velocity.x * 0.3 + (Math.random() - 0.5) * 0.4, 1.3 + Math.random(), v.velocity.z * 0.3 + (Math.random() - 0.5) * 0.4, 1.1 + Math.random() * 0.6, 0.4, 1.9, 0.9, 0.92, 0.94, 0.38, 0.95, 0.96, 0.97, -0.7, 0.9); }
      }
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
    if (this.G.player?.vehicle === v || v.towedBy) return;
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
      if (v.tiltT === undefined) v.tiltZ = Math.PI + Math.sin(this.t * 10) * 0.1 * Math.min(1, v.rockT * 2) * (rocking ? 1 : 0);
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
  _isVisible(x, z, r = 4, y = 0) {
    _sphere.center.set(x, y + 1, z); _sphere.radius = r;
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
    if (this.G.net?.flow.lead >= 0 && this.G.net.flow.fresh) { this.trafficWant = 0; return; }   // with a friend at hand, the streets are the ones he has
    const want = Math.round(this.trafficTarget * this._density(c.x, c.z) * (this.G.q?.traffic ?? 1));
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
      let type = pickWeighted(TRAFFIC_WEIGHTS, Math.random()); if (HEAVY.has(type) && p.laneX > 380) type = 'albatros';
      const v = this.spawn(type, p.laneX, p.laneZ, p.heading, { driver: 'ai' });
      v.ai.from = p.from; v.ai.to = p.to; v.ai.next = null;
      const road = this._edge(p.from, p.to);
      if (road && road.width >= 20 && v.ai.lane) { // second lane: shift outwards
        const rx = -Math.cos(p.heading), rz = Math.sin(p.heading);
        const q = 3.4 * Math.min(v.ai.lane, this._lanes(road) - 1); v.position.x += rx * q; v.position.z += rz * q;
      }
      this._buildPath(v);
      const sp = v.ai.cruise * 0.8;
      v.velocity.set(Math.sin(p.heading) * sp, 0, Math.cos(p.heading) * sp); v.speed = sp;
      this.debug.spawned++;
      // now and then somebody is off on holiday with the caravan
      if (this._ball(v) && v.type !== 'taxi' && !this._vans && Math.random() < 0.09) { const t = this.spawn('grillo', v.position.x, v.position.z, v.heading, { persistent: false }); this._vans = t; this.hitch(v, t); }
      if (this._vans?.removed) this._vans = null;
      return v;
    }
    return null;
  }
  /** Motorhomes and caravans where they belong: the camp site of the island and quiet corners of Las Salinas. places.camping.pitches = [{ x, z, h }] if the map gives them. */
  _campSpots() {
    const W = this.G.world, C = W?.places?.camping, out = [], add = (x, z, h, type, i) => out.push({ x, z, heading: h, type, i: 9000 + i, v: null });
    if (C) { const P = C.pitches || C.spots; if (P?.length) P.forEach((p, i) => { const k = hash01(i * 11 + 5); if (k < 0.72) add(p.x, p.z, p.h ?? p.heading ?? 0, k < 0.26 ? 'albatros' : k < 0.4 ? 'tortuga' : 'grillo', i); }); }
    let n = 0; if (W?.districtName) for (const p of this.spots) {
      if (n > 3) break; if (hash01(p.i * 5 + 2) > 0.12 || W.districtName(p.x, p.z) !== 'Las Salinas' || W.isRoad(p.x + Math.sin(p.heading) * 4.2, p.z + Math.cos(p.heading) * 4.2) !== W.isRoad(p.x - Math.sin(p.heading) * 4.2, p.z - Math.cos(p.heading) * 4.2)) continue;
      for (const q of this.spots) if (Math.hypot(q.x - p.x, q.z - p.z) < 7.6) q.r = 1;                                      // they take two places
      add(p.x, p.z, p.heading, n % 2 ? 'grillo' : 'albatros', 40 + n++);
    }
    return out;
  }
  _streamParked(c, initial) {
    const hideD = (this.G.scene.fog?.near ?? 200) + 30;
    let rays = 8; this._homeBack(c, initial);
    const camp = this._camp || (this._camp = this._campSpots()); for (const s of camp) {
      const d = Math.hypot(s.x - c.x, s.z - c.z); if (s.v?.removed) s.v = null;
      if (s.v) { if (d > PARK_OUT + 25 && !s.v.playerUsed && !s.v.towedBy && Math.hypot(s.v.position.x - s.x, s.v.position.z - s.z) < 2) this.remove(s.v); continue; }
      if (d > PARK_IN || !this.models[s.type] || !initial && d < hideD && this._isVisible(s.x, s.z, 5) && !this._occluded(s.x, s.z) || this._occupied(s.x, s.z, 3.4)) continue;
      const pal = PAINT_BY_TYPE[s.type]; s.v = this.spawn(s.type, s.x, s.z, s.heading, { parked: true, persistent: true, color: pal[Math.floor(hash01(s.i) * pal.length)] }); s.v.holiday = true;
    }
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
    this.homeAt = { x: cx, z: cz };
    const v = this.spawn('muscle', cx, cz, heading, { parked: true, color: '#b3122e', locked: false, persistent: false, modelKey: 'muscle' });
    v.model = v.name = 'Tronador V8';
    v.playerUsed = true; v.lastPlayerT = 0; v.homeCar = true;
    this.homeCar = v;
  }
  /** The player's own car leaves the world when he is far away, and waits for him where he left it, as he left it. */
  _homeBack(c, initial) {
    const o = this.homeCar; if (!o?.removed || o.wrecked || o.exploded || o.sinking) return; const x = o.position.x, z = o.position.z, d = Math.hypot(x - c.x, z - c.z);
    if (d > PARK_IN) { this._hbN = 0; return; }
    // far off it may appear in plain view, and near by after a moment: his own car must be there when he arrives
    if (!initial && d < 100 && (this._hbN = (this._hbN || 0) + 1) < 4 && this._isVisible(x, z, 5, o.y) && !this._occluded(x, z) || this._occupied(x, z, 4)) return;
    const v = this.spawn(o.type, x, z, o.heading, { parked: true, color: o.color, persistent: o.persistent, modelKey: o.modelKey, y: o.onRoof ? o.y : undefined });
    for (const k of LEFT_AS) if (o[k] !== undefined) v[k] = o[k]; v.playerUsed = true; v.homeCar = true; this.homeCar = v;
  }

  /** Puts the player's own car at [x, z, heading, height if it is on a roof] (a saved game), or with null in its place at the door. */
  placeHome(at) {
    const o = this.homeCar, on = o && !o.removed, h = this.homeAt; if (on && this.G.player?.vehicle === o) return o;
    if (!at) { if (on && !o.wrecked && !o.exploded && !o.sinking && h && Math.hypot(o.position.x - h.x, o.position.z - h.z) < 3) return o; if (on) this.remove(o); this._spawnHomeCar(); return this.homeCar; }
    if (on) this.remove(o); for (const q of [...this.list]) if (!q.persistent && !q.playerUsed && !q.ext && !q.vkey && Math.hypot(q.position.x - at[0], q.position.z - at[1]) < 4.6) this.remove(q);
    const v = this.spawn('muscle', at[0], at[1], at[2], { parked: true, color: o?.color || '#b3122e', locked: false, persistent: false, modelKey: 'muscle', y: at[3] || undefined }); if (!v) return null;
    v.model = v.name = 'Tronador V8'; v.playerUsed = true; v.lastPlayerT = 0; v.homeCar = true; return (this.homeCar = v);
  }

  // --------------------------------------------------------------------------- the player's car: detail, cabin, dials
  // which cars get the near shapes: the 8 closest to the lens (high quality); in low only the car whose cabin is on screen
  _pickNear(cam) {
    const own = this.G.player?.vehicle, cp = cam.position, L = this._nearL || (this._nearL = []);
    L.length = 0;
    for (const v of this.list) {
      if (v.ext) continue;
      const was = v.lodN; v.lodN = false;
      if (v.hood > 0) { v.lodN = true; continue; } // the far shape has its bonnet painted on: no bay
      if (this.low) { v.lodN = v === own && !!this.G.cameraRig?.inCabin; continue; }
      if (v === own) { v.lodN = true; continue; }
      if (!v.visible) continue;
      v._dn = Math.hypot(v.position.x - cp.x, v.y - cp.y, v.position.z - cp.z) * (was ? 0.85 : 1);
      if (v._dn > NEAR_DIST) continue;
      let i = L.length; while (i > 0 && L[i - 1]._dn > v._dn) i--;
      if (i < 8) { L.splice(i, 0, v); if (L.length > 8) L.length = 8; }
    }
    for (const v of L) v.lodN = true;
  }
  // where the bonnet camera sits: just ahead of the windscreen, clear of the bodywork (body space)
  _hoodPose(key, M) {
    if (M.bike) return { x: 0, y: 1.3, z: 0.42 };
    const top = new Float32Array(100).fill(0), z0 = -M.L / 2 - 0.2, dz = (M.L + 0.4) / 100;
    for (const pk of ['body', 'glass', 'hood']) for (const g of M.lod.near[pk] || []) {
      const P = g.attributes.position;
      for (let i = 0; i < P.count; i += 3) { // each triangle fills the slots it spans, near the centre line only
        const x = Math.min(Math.abs(P.getX(i)), Math.abs(P.getX(i + 1)), Math.abs(P.getX(i + 2))); if (x > 0.3) continue;
        const a = [0, 1, 2].map((k) => (P.getZ(i + k) - z0) / dz), y = Math.max(P.getY(i), P.getY(i + 1), P.getY(i + 2));
        for (let k = Math.max(0, Math.floor(Math.min(...a))); k <= Math.min(99, Math.floor(Math.max(...a))); k++) top[k] = Math.max(top[k], y);
      }
    }
    if (M.H > 2.2) return { x: 0, y: M.eye[1] + 0.05, z: M.L / 2 + 0.12 }; // cab-over: nothing ahead of the glass
    // the windscreen is the longest climb ahead of the middle of the car; its foot is where the climb eases off
    const n = Math.max(2, Math.round(0.3 / dz)), at = (z) => Math.floor((z - z0) / dz); let k = at(0), best = 0;
    for (let i = at(-0.1); i <= at(M.L * 0.3); i++) { const r = top[i] - top[i + n]; if (r > best + 1e-4) { best = r; k = i; } }
    while (k < at(M.L * 0.26) && top[k] - top[k + n] > best * 0.5) k++;
    let y = 0; for (let i = k; i < Math.min(100, k + Math.round(0.6 / dz)); i++) y = Math.max(y, top[i]);
    return { x: 0, y: y + 0.19, z: z0 + (k + 0.5) * dz };
  }
  // needles, gear and steering wheel of the player's car (the real wheel would be a blur at keyboard speed). Revs come from _drive
  _gauges(v, dt) {
    const p = this._power(v), c = v.ctrl, dead = v.wrecked || v.sinking || v.driver === null || v.dry || v.eng <= 0 || v.stallT > 0; if (!p) return;
    if (v.airborne || v.sinking || v.flipped || v.wrecked) v.rpm = damp(v.rpm || p.idle, dead ? 0 : lerp(p.idle, p.redline, c.accel * 0.95), 6, dt);
    if (v.shiftT > 0) v.shiftT -= dt;
    v.gear = v.speed < -0.5 || c.reverse > 0.1 && v.speed < 0.5 ? -1 : (v.gIdx || 0) + 1;
    v.rpm01 = dead ? damp(v.rpm01 || 0, 0, 8, dt) : clamp(0.95 * (v.rpm || 0) / p.redline + (v.rpm > p.redline * 0.985 && c.accel > 0.5 ? -Math.random() * 0.03 : 0) + (v.health < 300 ? (Math.random() - 0.5) * 0.04 : 0), 0, 1.03);
    v.wheelA = damp(v.wheelA || 0, v.steer * (v.meta.bike ? 1 : 3.3), 13, dt); // radians, + = left
  }
  // =========================================================================== what the display reads
  /** Everything a dashboard can show about a vehicle. The same object every time for the same vehicle: read it, do not keep it. blink: -1 left, 1 right. */
  dash(v) {
    if (!v) return null; const G = this.G, o = v._dash || (v._dash = { kind: 'car', kmh: 0, rpm: 0, idle: 800, redline: 6500, gear: 'N', auto: true, fuel: 1, litres: 0, tank: 50, range: 0, consumption: 0, temp: 0.4, oil: 1, battery: 1, odo: 0, trip: 0, lights: false, high: false, hand: false, belt: true, blink: 0, hazard: false, abs: false, tcs: false, check: false, health: 1, name: '', cv: 0, turbo: 0, boost: 0, power: 0, cc: 0, nm: 0, wear: null, aqua: 0, trailer: false, flat: false, engine: true, alt: 0, climb: 0 });
    o.kmh = Math.abs(v.speed) * 3.6; o.name = v.name || v.model || ''; o.health = clamp(v.health / 1000, 0, 1); o.lights = !!v.lightsOn; o.high = !!v.highBeam; o.hazard = !!v.hazard; o.blink = v.indicator ? (v.indicator === 1 ? -1 : 1) : 0; o.hand = !!v.ctrl?.handbrake; o.trailer = !!v.trailer;
    o.fuel = clamp((G.vida?.fuel && !v.ext ? G.vida.fuel(v) : v.fuel ?? 100) / 100, 0, 1); o.check = o.health < 0.35; o.wear = null; o.boost = 0; o.turbo = 0; o.abs = !!v.absOn; o.tcs = !!v.tcsOn; o.aqua = v.aqua || 0; o.flat = !!v.flat; o.auto = !v.manual;
    if (v.boat) { const D = G.boats?.dash?.(v); if (D) Object.assign(o, D); o.kind = 'boat'; return o; }
    if (v.air || v.ext) {
      const A = v.air || {}, k = clamp(A.throttle ?? Math.abs(v.throttle || 0), 0, 1), spin = A.rotor ?? k; o.kind = 'air'; o.kmh = (A.airspeed ?? Math.abs(v.speed)) * 3.6; o.idle = 700; o.redline = 2700; o.rpm = spin * (700 + 1900 * k); o.gear = A.onGround ? 'N' : ''; o.auto = true; o.power = k; o.alt = A.agl ?? v.y; o.climb = v.vy || 0; o.engine = spin > 0.05; o.tank = 180; o.litres = o.fuel * o.tank; o.consumption = 0; o.range = o.fuel * 600; o.temp = 0.45 + 0.15 * k; o.cv = v.spec?.cv || 0; o.odo = (v.km || 0); if (v.air && G.aircraft?.dash) Object.assign(o, G.aircraft.dash(v)); return o;
    }
    const p = this._power(v); if (!p) { o.gear = 'N'; o.rpm = 0; o.engine = false; o.power = 0; return o; }     // a caravan
    const s = G.tuning.stats(v), b = v.build, W = b.wear, run = this.engineRunning(v);
    o.kind = v.meta.bike ? 'bike' : p.electric ? 'electric' : 'car'; o.rpm = run ? Math.max(p.idle * 0.97, v.rpm || p.idle) : v.rpm || 0; o.idle = p.idle; o.redline = p.redline; o.engine = run;
    o.gear = v.gear === -1 ? 'R' : Math.abs(v.speed) < 0.3 && !(v.ctrl.accel > 0.05) && !v.manual ? 'N' : p.electric ? 'D' : String((v.gIdx || 0) + 1);
    o.tank = p.tank; o.litres = o.fuel * p.tank; o.consumption = s.consumption; o.range = s.consumption > 0 ? o.litres / s.consumption * 100 : 0;
    o.temp = b.temp; o.oil = p.electric ? 1 : 1 - W.oil; o.battery = p.electric ? o.fuel : 1 - W.battery; o.odo = b.km; o.trip = v.trip || 0; o.belt = v.driver !== 'player' || this.t - (v.tripT ?? -9) > 1.6; o.wear = W;
    o.check = o.health < 0.35 || b.temp > 1 || !!v.faulty || v.eng < 78; o.cv = s.cv; o.nm = s.nm; o.cc = s.cc; o.turbo = p.bar; o.boost = v.boost || 0;
    const c = v.ctrl, regen = p.electric && c.accel < 0.05 && Math.abs(v.speed) > 1 ? -Math.min(1, 0.3 + c.brake * 0.7) : 0; o.power = regen || clamp(c.accel * (v.rpm || 0) / p.redline * 1.1, 0, 1); return o;
  }
  /** Share of the tank (in %) that `dt` seconds use. thr and rev default to what the car is doing: vida.js can take it from here. */
  burn(v, dt, thr = Math.max(0, v.throttle || 0), rev = 0) { const s = this.G.tuning?.stats?.(v), p = this._power(v); if (!s || !p) return dt * (0.006 + thr * 0.05); rev = rev || clamp((v.rpm || p.idle) / p.redline, 0, 1); return dt * clamp(s.consumption / p.tank * 7.6, 0.5, 2.2) * (0.006 + thr * (0.026 + 0.036 * rev)); }

  // =========================================================================== engine running, bonnet
  /** Is the engine turning? A car the player has just left idles for a while, and for as long as its bonnet is open. */
  engineRunning(v) { if (!v || v.eng <= 0 || v.wrecked || v.exploded || v.sinking || v.dry || v.stallT > 0 || v.meta?.hitch) return false; return v.driver ? v.driver !== 'script' || !!v.autopilot : !!v.engineOn; }
  /** Starts or stops the engine of a car with nobody in it. v.revIn (0..1) is the foot on the throttle: the power bench writes it. */
  startEngine(v, on = true, secs = Infinity) { if (!v || v.ext || v.meta.hitch) return false; v.engineOn = !!on && !v.dry && v.health > 0 && !(v.eng <= 0); v.offT = secs; if (v.engineOn) { const L = this._idle || (this._idle = []); if (!L.includes(v)) L.push(v); } this.G.events?.emit?.(v.engineOn ? 'engine:start' : 'engine:stop', { v }); return v.engineOn; }
  _engines(dt) {
    const L = this._idle; if (!L?.length) return;
    for (let i = L.length - 1; i >= 0; i--) {
      const v = L[i], p = this._power(v), on = !v.removed && v.driver === null && v.engineOn && !v.wrecked && p;
      if (on && !(v.hood > 0) && (v.offT -= dt) <= 0) { this.startEngine(v, false); continue; }
      if (p && v.driver === null) v.rpm = damp(v.rpm || 0, on ? lerp(p.idle, p.redline, clamp(v.revIn || 0, 0, 1)) : 0, on ? 4.5 : 3, dt);
      if (v.removed || v.driver !== null || !on && v.rpm < 20) { if (v.driver === null) v.rpm = 0; L.splice(i, 1); }
    }
  }
  // the bonnet as COCHES hands it over: one mesh or geometry in car space, shut. Near shapes draw it as its own part so it can leave the body
  _hoodPart(M, H) {
    const g = H.geo = H.mesh.isMesh || H.mesh.isObject3D ? H.mesh.geometry : H.mesh; if (!g?.attributes?.position) { H.mesh = null; return; }
    g.computeBoundingBox(); const b = g.boundingBox; H.box = b; H.end = H.stand ? Math.sign(H.stand[2]) : M.bay?.rear || H.axis === 'rear' && b.max.z < 0 ? -1 : 1; H.flap = b.max.y - b.min.y > b.max.z - b.min.z; H.up = H.flap ? -H.end : (b.min.z + b.max.z) / 2 > H.pivot[2] ? -1 : 1; // a flap hangs from its top edge: it swings out
    const P = g.attributes.position, x = b.max.x * 0.74, e = (H.up < 0 ? b.max.z : b.min.z) - H.pivot[2]; let y = Infinity; for (let i = 0; i < P.count; i++) if (Math.abs(P.getX(i) - x) < 0.12 && Math.abs(P.getZ(i) - H.pivot[2] - e * 0.6) < 0.12) y = Math.min(y, P.getY(i)); H.rodY = (y < 9 ? y : b.min.y) - H.pivot[1]; // underside where the prop rod holds it
   
    if (!M.lod.near.hood) M.lod.near.hood = [g];
  }
  canHood(v) { return !!(v?.meta?.hood?.geo && !v.exploded && !v.sinking && !v.flipped); }
  /** Opens or shuts the bonnet (open = true / false to say which). False when it cannot: no bonnet, locked, or moving. */
  toggleHood(v, open = !v?.hoodUp) {
    if (!this.canHood(v) || open === !!v.hoodUp || open && (Math.abs(v.speed) > 1 || this.shut(v))) return false; const G = this.G, H = v.meta.hood; v.hoodUp = open; v.sleep = false;
    if (open) { v.hood = v.hood || 0.012; const L = this._open || (this._open = []); if (!L.includes(v)) L.push(v); this._bayOpen(v); }
    G.events?.emit?.(open ? 'hood:open' : 'hood:close', { v, rear: H.end < 0 }); return true;
  }
  /** Engine group of a car with its bonnet open, or null. */
  engineOf(v) { return v?._bay?.engine || null; }
  refreshEngine(v) { const B = v?._bay; if (B) { this._engineOut(B); this._engineIn(v, B); } }
  _engineOpts(v, T) { let n = 0; for (const k in T.parts) n += T.parts[k]; return { stage: this.G.tuning.stage?.(v) ?? (n > 20 ? 3 : n > 9 ? 2 : n > 2 ? 1 : 0), dirt: clamp(T.dirt * 0.5 + (T.wear.oil || 0) * 0.5 + (1 - (v.eng ?? 100) / 100) * 0.8, 0, 1), color: '#' + v.color.getHexString(), env: this.env, envK: this._envI ?? 1, bay: v.meta.bay, detail: this.low ? 'bajo' : 'alto' }; }
  // the engine of the car whose bonnet may be next is built beforehand, a few milliseconds per frame: opening it is then immediate
  _enginesAhead(dt) {
    const G = this.G, P = G.player; if ((this._aheadT = (this._aheadT || 0) - dt) <= 0 && P && !G.world?.space) {
      this._aheadT = 0.3; let v = P.vehicle; if (v) { if (v.ext || Math.abs(v.speed) > 12) v = null; }
      else { let bd = 49; for (const o of this.list) { if (!o.meta.hood?.geo || !o.meta.bay || o.exploded || o.driver && o.driver !== 'player' || Math.abs(o.speed) > 0.6) continue; const dx = o.position.x - P.position.x, dz = o.position.z - P.position.z, d = dx * dx + dz * dz; if (d < bd) { bd = d; v = o; } } }
      const T = v?.meta.bay && !v._bay && v.meta.hood?.geo ? G.tuning?.build?.(v) : null; if (T) prepareEngine(T.engine, this._engineOpts(v, T));
    }
    tickEngines(this.low ? 1.5 : 2.5);
  }
  _engineIn(v, B) {
    const b = v.meta.bay, T = this.G.tuning?.build(v); if (!b || !T) return;
    try { const g = buildEngine(T.engine, this._engineOpts(v, T)); g.position.fromArray(b.pos); g.scale.setScalar(b.scale || 1); B.root.add(g); B.engine = g; } catch (e) { console.error('[vehicles engine]', e); }
  }
  _engineOut(B) { const g = B.engine; if (!g) return; B.root.remove(g); B.engine = null; g.userData.dispose?.(); } // its geometry stays in the cache of engines.js
  _leafMat(color, vc) { const src = this.mats.body, mat = new src.constructor({ color, vertexColors: vc, metalness: src.metalness, roughness: src.roughness, envMap: src.envMap, envMapIntensity: src.envMapIntensity, side: THREE.DoubleSide }); if (src.clearcoat) { mat.clearcoat = src.clearcoat; mat.clearcoatRoughness = src.clearcoatRoughness; } return mat; }
  _bayOpen(v) {
    if (v._bay) return; const H = v.meta.hood, root = new THREE.Group(), leaf = new THREE.Group(); root.matrixAutoUpdate = false; leaf.position.fromArray(H.pivot);
    const mat = this._leafMat(v.color, !!H.geo.attributes.color);
    const m = new THREE.Mesh(H.geo, mat); m.position.set(-H.pivot[0], -H.pivot[1], -H.pivot[2]); m.castShadow = true; H.skin?.(mat); leaf.add(m); root.add(leaf);
    const rod = new THREE.Mesh(this._rodGeo || (this._rodGeo = new THREE.CylinderGeometry(0.0055, 0.0055, 1, 6).translate(0, 0.5, 0)), this._rodMat || (this._rodMat = new THREE.MeshStandardMaterial({ color: '#b9bdc0', metalness: 0.7, roughness: 0.4 }))); root.add(rod);
    const B = v._bay = { root, leaf, rod, mat, engine: null, st: { rpm: 0, running: false, load: 0, temp: 0 } }; this.root.add(root); this._engineIn(v, B);
  }
  _shutHood(v) { const B = v._bay, L = this._open, i = L ? L.indexOf(v) : -1; v.hood = 0; v.hoodUp = false; if (i >= 0) L.splice(i, 1); if (!B) return; this._engineOut(B); B.mat.dispose(); this.root.remove(B.root); v._bay = null; }
  _hoods(dt) {
    const L = this._open; if (!L?.length) return; const cam = this.G.camera.position;
    for (let i = L.length - 1; i >= 0; i--) {
      const v = L[i], B = v._bay, H = v.meta.hood; if (!B) { L.splice(i, 1); continue; }
      if (v.hoodUp && (Math.abs(v.speed) > 3 || !this.canHood(v))) this.toggleHood(v, false) || (v.hoodUp = false);           // drive off and it slams
      // gas-strut feel: quick start, soft end; coming down it drops
      v.hood = v.hoodUp ? Math.min(1, v.hood + dt * (0.6 + 2.2 * (1 - v.hood))) : v.hood - dt * (1.4 + 3.2 * (1 - v.hood));
      if (v.hood <= 0) { this._shutHood(v); continue; }
      const d = Math.hypot(v.position.x - cam.x, v.position.z - cam.z), vis = B.root.visible = d < 60 && v.visible; if (!vis) continue;
      if (v._baym) B.root.matrix.copy(v._baym); else { v.object.updateMatrixWorld(true); B.root.matrix.copy(v.object.matrixWorld); } B.root.matrixWorldNeedsUpdate = true; B.mat.color.copy(v.color);
      const a = B.leaf.rotation.x = H.up * smoothstep(0, 1, v.hood) * (H.max || 0.95);
      // the prop rod stands on the rail at the free edge and leans back to hold the underside
      const b = H.box, x = b.max.x * 0.74, edge = (H.up < 0 ? b.max.z : b.min.z) - H.pivot[2], len = edge * 0.6, y0 = b.min.y - 0.015, z0 = H.pivot[2] + edge * 0.95, yb = H.rodY, ty = H.pivot[1] + yb * Math.cos(a) - len * Math.sin(a), tz = H.pivot[2] + yb * Math.sin(a) + len * Math.cos(a);
      B.rod.visible = !H.flap && v.hood > 0.35; const dy = ty - y0, dz = tz - z0; B.rod.position.set(x, y0, z0); B.rod.rotation.x = Math.atan2(dz, dy); B.rod.scale.y = Math.hypot(dy, dz);
      if (B.engine && d < 25) { const s = B.st, t = v.build; s.running = this.engineRunning(v); s.rpm = v.rpm || 0; s.load = v.revIn || 0; s.temp = t.temp; animateEngine(B.engine, s, dt); if (s.running && v.driver === null) t.temp = Math.min(0.62 + 0.5 * (v.revIn || 0), t.temp + dt * 0.004 * (1 + 4 * (v.revIn || 0))); }
    }
  }
  /** Car whose bonnet can be reached from p: standing at the end that opens, still. It may be locked (this.shut): the catch is inside, so the door comes first. */
  nearHood(p) {
    let best = null, bd = 1.35; if (!p) return null;
    for (const v of this.list) {
      const H = v.meta.hood; if (!H?.geo || Math.abs(v.speed) > 0.6 || v.wrecked || v.driver && v.driver !== 'player' || Math.abs(v.y - p.y) > 1.6) continue; const dx = p.x - v.position.x, dz = p.z - v.position.z; if (dx * dx + dz * dz > 30) continue;
      const s = Math.sin(v.heading), c = Math.cos(v.heading), lx = dx * c - dz * s, lz = (dx * s + dz * c) * H.end, d = Math.hypot(Math.max(0, Math.abs(lx) - v.width * 0.35), lz - (H.stand ? Math.abs(H.stand[2]) : v.length / 2 + 0.5)); if (d < bd && lz > v.length / 2 - 0.55 && this.canHood(v)) { bd = d; best = v; }
    }
    return best;
  }
  /** Where a camera would look into the bay from: { position, look } in world metres (the same object each time), or null. */
  hoodCam(v) {
    const H = v?.meta?.hood, b = v?.meta?.bay; if (!H?.geo) return null; const o = this._hc || (this._hc = { position: new THREE.Vector3(), look: new THREE.Vector3() }), z = b ? b.pos[2] : v.length * 0.34 * H.end, V = H.view;
    v.object.updateMatrixWorld(true); if (V) { o.position.fromArray(V.from).applyMatrix4(v.object.matrixWorld); o.look.fromArray(V.at).applyMatrix4(v.object.matrixWorld); return o; } o.look.set(0, b ? b.pos[1] + 0.12 : H.pivot[1], z).applyMatrix4(v.object.matrixWorld); o.position.set(v.width * 0.42, v.height * 0.5 + 1.15, z + H.end * 1.35).applyMatrix4(v.object.matrixWorld); return o;
  }

  // =========================================================================== towing
  /** Tow ball of a car in world metres, or null when it has none. */
  _ball(v, out = this._b3 || (this._b3 = new THREE.Vector3())) { const M = v?.meta; if (!M || v.ext || M.hitch || !M.towbar && !TOWERS.has(v.type) || M.bike) return null; const b = M.towbar, x = b ? b[0] : 0, z = b ? b[2] : -M.L / 2 - 0.12, s = Math.sin(v.heading), c = Math.cos(v.heading); return out.set(v.position.x + x * c + z * s, v.y + (b ? b[1] : 0.42), v.position.z - x * s + z * c); }
  _hitchZ(t) { const h = t.meta.hitch; return Array.isArray(h) ? h[2] : h?.z ?? h?.pos?.[2] ?? t.length / 2 + 0.9; }
  _axleZ(t) { const W = t.meta.wheels; if (!W.length) return 0; let z = 0; for (const w of W) z += w.z; return z / W.length; }
  /** Couples a caravan to a car. False if either cannot or is already taken. */
  hitch(v, t) {
    if (!v || !t || v.trailer || t.towedBy || !t.meta?.hitch || t.removed || t.exploded || !this._ball(v)) return false;
    v.trailer = t; t.towedBy = v; t.sway = 0; t.swayV = 0; t.sleep = false; t.parked = false; t._bx = undefined; this._towed(t, v, 1 / 60); if (v.playerUsed) { t.playerUsed = true; t.holiday = false; } this.G.events?.emit?.('trailer:hitch', { v, trailer: t }); return true;
  }
  unhitch(v, quiet = false) { const t = v?.trailer; if (!t) return false; v.trailer = null; t.towedBy = null; t.velocity.set(0, 0, 0); t.speed = 0; t.yawRate = 0; if (!quiet) this.G.events?.emit?.('trailer:unhitch', { v, trailer: t }); return true; }
  /** The trailer behind its car: it follows the ball with its own axle, wags when it goes too fast and leans on the car when it hits something. */
  _towed(t, v, dt) {
    const B = this._ball(v), hz = this._hitchZ(t), az = this._axleZ(t), L = Math.max(1.2, hz - az), W = this.G.world, sp = v.speed, easy = this.G.settings.driving === 'arcade' || v.driver !== 'player';
    if (!B || t.removed || t.exploded || v.exploded || v.flipped) { this.unhitch(v); return; }
    let h = t.heading - (t.sway || 0); const jump = t._bx === undefined || Math.hypot(B.x - t._bx, B.z - t._bz) > 5; if (jump) { h = v.heading; t.sway = t.swayV = 0; t._bx = B.x; t._bz = B.z; }
    // the axle rolls, it does not slide: only what the ball moves sideways turns the drawbar
    const dx = B.x - t._bx, dz = B.z - t._bz; h += (dx * Math.cos(h) - dz * Math.sin(h)) / L; t._bx = B.x; t._bz = B.z;
    let rel = wrapAngle(h - v.heading); if (sp < -0.3 && easy) rel = damp(rel, -v.steer * 0.9, 1.1, dt);                                    // backing up: lends a hand
    const lim = 1.2; if (Math.abs(rel) > lim) { rel = Math.sign(rel) * lim; if (sp < 0 && v.driver === 'player') { const k = Math.exp(-6 * dt); v.velocity.x *= k; v.velocity.z *= k; } }
    // the wag: past about 100 km/h the damping runs out, and every correction at the wheel feeds it. Lift off and it dies
    const z = clamp(lerp(0.34, -0.06, (Math.abs(sp) - 21) / 11), easy ? 0.05 : -0.06, 0.34) + (v.ctrl.accel < 0.1 ? 0.1 : 0), w0 = 4.1; t.swayV += (-w0 * w0 * t.sway - 2 * z * w0 * t.swayV + (v.yawRate - (t._yr || 0)) / Math.max(dt, 0.004) * (easy ? 0.16 : 0.32) * smoothstep(8, 24, Math.abs(sp))) * dt; t._yr = v.yawRate; t.sway = clamp(t.sway + t.swayV * dt, -0.42, 0.42);
    if (v.driver === 'player' && Math.abs(t.sway) > 0.05) { v.yawRate -= t.sway * smoothstep(12, 26, Math.abs(sp)) * 2.2 * dt * (t.mass / v.mass) * 2; if (Math.abs(t.sway) > 0.2 && this.t - (this._swT ?? -99) > 25) { this._swT = this.t; this.G.hud?.notify?.('La caravana culebrea: levanta el pie y no pelees con el volante', 3600); } }
    t.heading = v.heading + rel + t.sway; let s = Math.sin(t.heading), c = Math.cos(t.heading), nx = B.x - s * hz, nz = B.z - c * hz;
    // against walls and posts: the side swings away, and what is left over stops the car
    if (v.driver === 'player' && W?.collideCircle) {
      const r = t.colR, hl = Math.max(0, t.length / 2 - r * 0.9), top = t.hilly || t.y > 0.6 ? t.y + 0.3 : Infinity; let ox = 0, oz = 0, big = 0;
      for (let i = 0; i < t.nC; i++) { const off = -hl + 2 * hl * i / Math.max(1, t.nC - 1), q = this._worldCircle(W, nx + s * off, nz + c * off, r, top, v.velocity.x, v.velocity.z, t); if (!q.hit) continue; const side = q.dx * c - q.dz * s, arm = hz - off; t.heading -= clamp(side / Math.max(1, arm), -0.12, 0.12); const f = q.dx * s + q.dz * c; ox += f * s; oz += f * c; const vn = -(v.velocity.x * q.nx + v.velocity.z * q.nz); if (vn > 0) { big = Math.max(big, vn); v.velocity.x += q.nx * vn * 0.8; v.velocity.z += q.nz * vn * 0.8; } }
      if (ox || oz) { v.position.x += ox * 0.6; v.position.z += oz * 0.6; } if (big > 3 && this.t - (t.hitT ?? -9) > 0.4) this._impact(t, big * 0.8, nx + s * hl * Math.sign(-sp || 1), nz + c * hl * Math.sign(-sp || 1));
      s = Math.sin(t.heading); c = Math.cos(t.heading); nx = B.x - s * hz; nz = B.z - c * hz;
    }
    const ay = this._groundAt(nx + s * az, nz + c * az, t.y), hilly = t.hilly = this._gTerr; if (jump) t.y = ay; t.y = v.airborne ? damp(t.y, Math.max(ay, v.y), 8, dt) : Math.max(ay, damp(t.y, ay, 14, dt)); t.airborne = false;
    if (hilly) this._lie(t, nx, nz, dt); else { t.gradF = 0; t.airRoll = damp(t.airRoll, 0, 10, dt); } const by = v.y - Math.sin(v.airPitch) * ((B.x - v.position.x) * Math.sin(v.heading) + (B.z - v.position.z) * Math.cos(v.heading)); t.airPitch = damp(t.airPitch, -Math.atan2(by - ay, L), 10, dt); // level with the ball, not with the middle of the car
    t.velocity.set((nx - t.position.x) / dt, 0, (nz - t.position.z) / dt); if (jump) t.velocity.set(0, 0, 0); t.position.set(nx, t.y, nz); t.yawRate = v.yawRate; t.speed = jump ? 0 : t.velocity.x * s + t.velocity.z * c; t.steer = 0; t.spin += t.speed / Math.max(0.2, t.meta.wheels[0]?.r || 0.3) * dt; t.braking = v.braking; t.reversing = v.reversing; t.indicator = v.indicator; t.hazard = v.hazard;
    const U = SUSP.grillo; let ro = 0, he = 0, pi = 0; if (t.distP < 110) { const q = this._suspension(t, nx, nz, dt); ro = q.roll; he = q.heave; pi = q.pitch * 0.3; }
    const lat = clamp((v.speed * v.yawRate + t.swayV * 5) * 0.0058, -0.12, 0.12); t.rollV += ((lat + ro - t.roll) * U.k * 0.55 - t.rollV * U.c * 0.7) * dt; t.roll += t.rollV * dt; t.bounceV += ((he - t.bounce) * U.k - t.bounceV * U.c) * dt; t.bounce += t.bounceV * dt; t.pitch = damp(t.pitch, pi, 8, dt);
  }
  /** What G would do next to a coupling at p: { v, trailer, on } (on: it is coupled now; v null: no car in place), or null. */
  nearHitch(p) {
    if (!p) return null; const o = this._nh || (this._nh = { v: null, trailer: null, on: false });
    for (const t of this.list) {
      if (!t.meta.hitch || t.exploded || Math.abs(t.y - p.y) > 1.6) continue; const hz = this._hitchZ(t), hx = t.position.x + Math.sin(t.heading) * hz, hw = t.position.z + Math.cos(t.heading) * hz; if (Math.hypot(p.x - hx, p.z - hw) > 1.75) continue; o.trailer = t; o.on = !!t.towedBy; o.v = t.towedBy || null;
      if (!o.on) for (const v of this.list) { if (v === t || v.trailer || v.wrecked || v.driver === 'ai' || v.driver === 'police') continue; const b = Math.abs(v.position.x - hx) < 9 && Math.abs(v.position.z - hw) < 9 && this._ball(v); if (b && Math.hypot(b.x - hx, b.z - hw) < 1.5 && Math.abs(wrapAngle(v.heading - t.heading)) < 0.75) { o.v = v; break; } }
      return o;
    }
    return null;
  }
  // G on foot, at a bonnet or at a coupling
  _handsOn() {
    const G = this.G, P = G.player, I = G.input; if (!P || P.vehicle || P.state !== 'foot' || P.holding || P.alive === false || G.state.phase !== 'playing' || G.state.uiOpen || G.world?.space || G.interiors?.near || G.interiors?.nearUse) { this._hint = null; return; }
    const k = this.nearHitch(P.position), v = k ? null : this.nearHood(P.position), id = k ? k.trailer : v; if (!id) { this._hint = null; const a = this.nearAwning(P.position); if (a) this._awningAsk(a); return; }
    if (id !== this._hint) { this._hint = id; if (k && !k.on && !k.v) G.hud?.help?.('Arrima un coche marcha atrás hasta la {lanza} y engancha con [G]', 3200); /* the rest: hud.prompt */ }
    if (!I?.action?.('interact')) return; I.consume?.('interact'); this._hint = null;
    if (!k && !v.hoodUp && this.shut(v)) { G.hud?.help?.('El capó se abre desde dentro. Primero abre el coche: {[F]} romper el cristal · {[G]} en la puerta, forzar la cerradura', 4200); G.events?.emit?.('hood:locked', { v }); return; }
    if (k) { if (k.on) { if (Math.abs(k.v.speed) < 0.6) this.unhitch(k.v); } else if (k.v) this.hitch(k.v, k.trailer); else G.hud?.notify?.('No hay ningún coche con bola delante de la lanza', 2200); } else this.toggleHood(v);
  }
  // --------------------------------------------------------------------------- awnings of motorhomes and caravans
  /** Rolls the awning of a parked motorhome or caravan out or in (no `open`: the other way). False when it has none or it is moving. */
  toggleAwning(v, open = !v?.awnUp) { if (!v?.meta?.awning || v.exploded || open && (Math.abs(v.speed) > 0.3 || v.towedBy && Math.abs(v.towedBy.speed) > 0.3)) return false; v.awnUp = !!open; return true; }
  /** Motorhome or caravan whose awning can be wound from p: the crank hangs from the wall at the back end of the awning, away from the doors. */
  nearAwning(p) {
    if (!p) return null; for (const v of this.list) {
      const a = v.meta.awning; if (!a || v.exploded || v.towedBy || v.driver && v.driver !== 'player' || Math.abs(v.speed) > 0.3 || Math.abs(v.y - p.y) > 1.2) continue;
      const s = Math.sin(v.heading), c = Math.cos(v.heading), dx = p.x - v.position.x, dz = p.z - v.position.z, x = dx * c - dz * s - (a.pos[0] + a.side * 0.55), z = dx * s + dz * c - (a.pos[2] - a.len / 2 + 0.15); if (x * x + z * z < 0.8) return v;
    }
    return null;
  }
  _awningAsk(v) {
    const G = this.G, H = G.hud, I = G.input; if (H?.prompt) { H._ctxT = 0.3; H.prompt('G', v.awnUp ? 'Recoger el toldo' : 'Abrir el toldo'); } // _ctxT: the display does not offer the car's door in the same place meanwhile
    if (!I?.action?.('interact')) return; I.consume?.('interact'); if (this.toggleAwning(v)) G.audio?.play?.('door', { position: v.position, volume: 0.45, pitch: v.awnUp ? 1.5 : 1.2 });
  }
  _awnings(dt) {
    for (const v of this.list) {
      if (!v.meta?.awning) continue; if (v.awnUp === undefined) { v.awnUp = !!v.holiday && hash01(v.id * 7 + 3) < 0.75; v.awn = v.awnUp ? 1 : 0; }
      if (v.awnUp && (v.exploded || v.sinking || Math.abs(v.speed) > 0.6 || v.towedBy)) v.awnUp = false; const to = v.awnUp ? 1 : 0; if (v.awn !== to) v.awn = clamp(v.awn + Math.sign(to - v.awn) * dt / (Math.abs(v.speed) > 0.6 ? 0.8 : 2.6), 0, 1);
    }
  }
  // the few awnings near the lens, five draw calls each
  _awningsDraw() {
    const A = this._awnSet || (this._awnSet = new Map()), cp = this.G.camera.position, R = this.low ? 40 : 75, L = [];
    for (const v of this.list) if (v.awn > 0 && v.visible && v._awnm) { const d = Math.hypot(v.position.x - cp.x, v.position.z - cp.z); if (d < R) L.push([d, v]); }
    L.sort((a, b) => a[0] - b[0]); L.length = Math.min(L.length, this.low ? 1 : 3);
    for (const [v, a] of A) if (!L.some((q) => q[1] === v)) { if (v.removed || A.size > 4) { a.dispose(); A.delete(v); } else a.node.visible = false; }
    for (const [, v] of L) {
      let a = A.get(v); if (!a) { a = buildAwning(v.meta.awning); const n = new THREE.Group(); n.matrixAutoUpdate = false; n.add(a.group); this.root.add(n); a.node = n; const d = a.dispose; a.dispose = () => { d(); n.removeFromParent(); }; A.set(v, a); }
      a.node.visible = true; a.node.matrix.copy(v._awnm); a.node.matrixWorldNeedsUpdate = true; if (a.open !== v.awn) a.setOpen(v.awn); if (Math.abs((a.night ?? -1) - this.night) > 0.02) a.setNight(a.night = this.night);
    }
  }
  // builds (or takes from the shelf) the detailed cabin of a car. null when the model has none
  _cabinFor(v) {
    const key = v.modelKey, col = v.color.getHex();
    let c = this._cabins.get(key);
    if (c && c.col !== col && c.paint) { c.api.dispose(); this._cabins.delete(key); c = null; } // dash painted like the body
    if (!c) {
      let api = null;
      try { api = buildCabin(key, { env: this.env, color: v.color }); } catch (e) { console.error('[vehicles cabin]', e); }
      if (!api) return null;
      c = { api, key, col, paint: key === 'compact', next: 0, seen: '' };
      const g = api.group; g.matrixAutoUpdate = false; g.visible = false; this.root.add(g);
      api.steerRatio = 1; // v.wheelA is already the angle of the wheel
      api.setEnv(this.env, this._envI ?? 1);
      c.ctx = api.materials.screen?.map?.image?.getContext?.('2d') || null;
      this._reach(api, key, this.models[key]);
    }
    this._cabins.delete(key); this._cabins.set(key, c); // most recent last
    for (const [k, o] of this._cabins) { if (this._cabins.size <= 4) break; if (o !== this.cabin) { o.api.dispose(); this._cabins.delete(k); } }
    return c;
  }
  // what the right hand can reach (body space): the radio display, found through the texture coordinates of the screens, and
  // the knob of the gear lever, the highest metal between the seats. meta.lever = [x, y, z, only for reverse]
  _reach(api, key, M) {
    const S = api.materials.screen, sm = api.group.children.find((o) => o.material === S), hm = api.group.children.find((o) => o.material === api.materials.hard);
    if (sm && !M.bike) {
      const P = sm.geometry.attributes.position, U = sm.geometry.attributes.uv, s = new THREE.Vector3(); let n = 0;
      for (let i = 0; i < P.count; i++) if (U.getX(i) * 1024 > 640 && (1 - U.getY(i)) * 512 < 128) { s.x += P.getX(i); s.y += P.getY(i); s.z += P.getZ(i); n++; }
      if (n) M.radioPos = s.multiplyScalar(1 / n);
    }
    const kind = /^(compact|muscle|suv|van|truck|nomada)/.test(key) ? 1 : key === 'sedan' || key === 'police' ? 2 : 0; // manual, automatic, neither (column, paddles)
    if (hm && kind) {
      const P = hm.geometry.attributes.position, w = M.wheelPos; let y = -1, x = 0, z = 0;
      for (let i = 0; i < P.count; i++) if (Math.abs(P.getX(i)) < 0.16 && P.getZ(i) > w.z - 0.27 && P.getZ(i) < w.z + 0.03 && P.getY(i) < w.y + 0.02 && P.getY(i) > y) { y = P.getY(i); x = P.getX(i); z = P.getZ(i); }
      if (y > 0) M.lever = [x, y - (kind === 1 ? 0.024 : -0.012), z, kind === 2];
    }
  }
  // called while the player's car is drawn. True = the detailed cabin is on screen (the simple interior must hide)
  _cabinDraw(v, M, cockpit) {
    const rig = this.G.cameraRig;
    const want = v && !v.exploded && (cockpit || !this.low && rig?.carKind === 'chase');
    let c = this.cabin;
    if (c && (!want || c.key !== v.modelKey || c.v !== v)) { c.api.group.visible = false; c.v = null; c = this.cabin = null; }
    if (!want) return false;
    if (!c) { c = this._cabinFor(v); if (!c) return false; c.v = v; c.seen = ''; c.next = 0; c.odo = 0; this.cabin = c; }
    const g = c.api.group; g.visible = true; g.matrix.copy(M); g.matrixWorldNeedsUpdate = true;
    if (this._dt > 0) {
      const D = this.dash(v); if (D && c.api.setDash) c.api.setDash(D); else c.api.setGauges(Math.abs(v.speed) * 3.6 / c.api.maxKmh, v.rpm01 || 0);
      c.api.setSteer(v.wheelA || 0);
      if (c.night === undefined || Math.abs(c.night - this.night) > 0.02) { c.night = this.night; c.api.setNight(lerp(-0.75, 0.5, this.night)); c.api.materials.screen.emissiveIntensity = lerp(0.6, 0.95, this.night); for (const m of [c.api.materials.wheel, c.api.materials.hard]) m.emissive.setRGB(0.016, 0.013, 0.012).multiplyScalar(this.night); } // below 0 = more bounced daylight than the default
      c.odo += Math.abs(v.speed) * this._dt;
      this._screens(c, v, cockpit);
    }
    return true;
  }
  // What the cabin's screens show, redrawn only when something changes: lamps of the panel, radio with the time,
  // satnav, taximeter and patrol terminal. One canvas (carmodels.js SCR has the regions), so one upload.
  _screens(c, v, cockpit) {
    const G = this.G, x = c.ctx, A = G.audio; if (!x) return;
    const blink = Math.floor(this.t * 2.8) % 2 === 0, bits = (blink && (v.hazard || v.indicator === 1) ? 1 : 0) | (v.health < 500 ? 2 : 0) | (v.ctrl.handbrake ? 4 : 0) | (v.lightsOn ? 8 : 0) | (blink && (v.hazard || v.indicator && v.indicator !== 1) ? 16 : 0);
    if (this.t < c.next && bits === c.bits) return;
    c.next = this.t + (cockpit ? (this.low ? 0.5 : 0.2) : 1);
    const tex = c.api.materials.screen.map, F = (px, w = 700) => `${w} ${px}px "Barlow Condensed", "Arial Narrow", Arial, sans-serif`;
    let dirty = false;
    if (bits !== c.bits) {
      c.bits = bits; dirty = true; x.fillStyle = '#050506'; x.fillRect(256, 320, 384, 64); x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = F(40);
      [['◄', '#1d4a26', '#4dff7a'], ['!', '#4a1512', '#ff5a3c'], ['P', '#4a1512', '#ff5a3c'], ['≡', '#16324f', '#58b4ff'], ['►', '#1d4a26', '#4dff7a']].forEach(([s, off, on], i) => { x.fillStyle = bits >> i & 1 ? on : off; x.fillText(s, 296 + i * 76, 352); });
    }
    // radio: station, clock and a level meter that dances while something is playing
    const st = A?.stationName, name = !st || st === 'Radio apagada' ? '' : st, h = G.time.hour, mm = Math.floor(h * 6 % 6) * 10, clock = `${Math.floor(h)}:${String(mm).padStart(2, '0')}`;
    if (name !== c.api._radio) { c.api.setRadio(name); c.clock = ''; }
    const amber = c.key === 'taxi' || c.key === 'muscle' || c.key === 'compact' || c.key.startsWith('truck'), ink = amber ? '#ffb547' : '#7ff3e6';
    if (clock !== c.clock) { c.clock = clock; dirty = true; x.fillStyle = '#04090b'; x.fillRect(760, 4, 108, 40); x.fillStyle = ink; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = F(34); x.fillText(clock, 812, 25); }
    if (name && cockpit) { dirty = true; x.fillStyle = '#04090b'; x.fillRect(872, 4, 144, 32); x.fillStyle = ink; for (let i = 0; i < 12; i++) { const k = 3 + 25 * Math.abs(Math.sin(this.t * (5 + i * 0.7) + i * 1.9)) * (0.45 + 0.55 * Math.abs(Math.sin(this.t * 6.4))); x.fillRect(874 + i * 11, 34 - k, 7, k); } }
    if (/^(sedan|sports|suv|pickup|centella|albatros|tortuga)/.test(c.key)) { this._satnav(x, v); dirty = true; }
    else if (c.key === 'taxi') {
      const f = '$' + (2.5 + c.odo * 0.0065).toFixed(2);
      if (f !== c.fare) { c.fare = f; dirty = true; x.fillStyle = '#140302'; x.fillRect(0, 320, 256, 112); x.fillStyle = '#ff3b22'; x.textBaseline = 'middle'; x.font = '700 66px "Courier New", monospace'; x.textAlign = 'right'; x.fillText(f, 242, 370); x.font = F(20); x.textAlign = 'left'; x.fillText('TARIFA 1 · A CUENTA DE NADIE', 12, 416); }
    } else if (c.key === 'police') {
      const w = G.police?.wanted || 0;
      if (w !== c.wanted) { c.wanted = w; dirty = true; x.fillStyle = '#04140c'; x.fillRect(256, 384, 256, 128); x.fillStyle = w ? '#ff8a5c' : '#6dff9e'; x.font = '700 20px "Courier New", monospace'; x.textAlign = 'left'; x.textBaseline = 'middle'; ['CENTRAL 091', '> UNIDAD 72', ...(w ? ['> COCHE ROBADO', '> ES EL TUYO ' + '*'.repeat(w)] : ['> SIN AVISOS', '> CAFE: URGENTE'])].forEach((t, i) => x.fillText(t, 270, 408 + i * 27)); }
    }
    if (cockpit && c.key !== 'bike' && !c.key.startsWith('van')) { this._mirror(x, v); dirty = true; }
    if (dirty) tex.needsUpdate = true;
  }
  // moving map in the tablet: the streets around the car, its nose always up, and the current objective
  _satnav(x, v) {
    const W = this.G.world, T = this.G.missions?.target; if (!W?.raster) return;
    if (!this._navMap) { // the whole city once, 2 m per pixel
      const w = W.rasterW >> 1, h = W.rasterH >> 1, cv = document.createElement('canvas'); cv.width = w; cv.height = h;
      const cx = cv.getContext('2d'), im = cx.createImageData(w, h), pal = { 1: [92, 150, 176], 2: [30, 56, 70], 3: [120, 104, 66], 4: [12, 74, 104], 5: [28, 78, 56], 7: [98, 84, 60], 8: [84, 92, 104] };
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const c = pal[W.raster[j * 2 * W.rasterW + i * 2]] || [18, 34, 44], k = (j * w + i) * 4; im.data[k] = c[0]; im.data[k + 1] = c[1]; im.data[k + 2] = c[2]; im.data[k + 3] = 255; }
      cx.putImageData(im, 0, 0); this._navMap = cv;
    }
    const X = 640, Y = 224, w = 256, h = 192, cx = X + w / 2, cy = Y + h * 0.66, sc = 0.95, a = v.heading + Math.PI; // px per metre; heading up
    x.save(); x.beginPath(); x.rect(X, Y, w, h); x.clip(); x.fillStyle = '#12222c'; x.fillRect(X, Y, w, h);
    x.translate(cx, cy); x.rotate(a); x.scale(sc * 2, sc * 2); x.imageSmoothingEnabled = true;
    x.drawImage(this._navMap, -(v.position.x + W.rasterOX) / 2, -(v.position.z + W.rasterOZ) / 2); x.restore();
    if (T && Number.isFinite(T.x)) {
      const dx = (T.x - v.position.x) * sc, dz = (T.z - v.position.z) * sc; let px = dx * Math.cos(a) - dz * Math.sin(a), py = dx * Math.sin(a) + dz * Math.cos(a);
      const k = Math.min(1, (w / 2 - 14) / Math.max(1, Math.abs(px)), (py < 0 ? h * 0.66 - 14 : h * 0.34 - 12) / Math.max(1, Math.abs(py))); px *= k; py *= k;
      x.fillStyle = '#ff7a3c'; x.beginPath(); x.arc(cx + px, cy + py, 9, 0, TAU); x.fill(); x.strokeStyle = '#fff'; x.lineWidth = 3; x.stroke();
    }
    x.fillStyle = '#ffffff'; x.strokeStyle = '#0a1a22'; x.lineWidth = 3; x.beginPath(); x.moveTo(cx, cy - 17); x.lineTo(cx - 13, cy + 13); x.lineTo(cx, cy + 5); x.lineTo(cx + 13, cy + 13); x.closePath(); x.stroke(); x.fill();
  }

  // --------------------------------------------------------------------------- rendering (instanced)
  _render(dt) {
    const G = this.G, cam = G.camera;
    const cx = cam.position.x, cz = cam.position.z;
    for (const g of this._groupList) g.count = 0;
    const W = G.world, SH = this._shapes, shC = SH && W._shCenter, shR = (W.shExt || 80) + 6; for (const k in SH) SH[k].n = 0;
    for (const k in this.rims) this.rims[k].count = 0;
    W?.lookFrom?.(cam); this._pickNear(cam);
    let wi = 0, wl = 0, oi = 0, pi = 0, bi = 0;
    const blink = Math.floor(this.t * 2.8) % 2 === 0;
    const night = this.night, NW = NEAR_CAP * 6;
    const t = this.t;
    const SK = this.low ? 1.7 : 4.5, flashA = Math.floor(t * 7) % 2 === 0, flashB = Math.floor(t * 7 + 0.5) % 2 === 0;
    const playerV = G.player?.vehicle || null;
    const rig = G.cameraRig, cockpit = !!rig?.inCabin; // drawn from the driver's seat this frame
    for (const v of this.list) {
      const o = v.object;
      if (v.ext) {
        const vis = Math.hypot(v.position.x - cx, v.y - cam.position.y, v.position.z - cz) < (v.meta.drawDist || 900) && this._isVisible(v.position.x, v.position.z, v.radius + 2, v.y);
        v.visible = vis; o.visible = vis || v === playerV; // the player's model is a child of the player's vehicle
        o.position.y = v.y;
        if (v.ext.render) { try { v.ext.render(v, dt, o.visible); } catch (e) { if (!v._extErr) { v._extErr = true; console.error(`[vehicles render ${v.type}]`, e); } } }
        else if (v.air) o.rotation.set(-(v.air.pitch || 0), v.heading, v.air.bank || 0, 'YXZ'); // pitch + = nose up, bank + = right wing down
        o.updateMatrixWorld(true);
        continue;
      }
      // transform of the root (air tilt, explosion flip, bike lean)
      // tipped / rolling cars pivot about mid-height so a car on its roof does not sink into the road
      o.position.y = v.y + (v.tiltX || v.tiltZ ? v.height * 0.5 * (1 - Math.cos(v.tiltZ) * Math.cos(v.tiltX)) : 0);
      o.rotation.set(v.airPitch + v.tiltX, v.heading, (v.meta.bike ? -v.lean : 0) + v.tiltZ + v.airRoll, 'YXZ');
      if (v.sinking) { o.rotation.x += Math.min(0.5, v.sinkT * 0.12); }
      o.updateMatrixWorld(true);
      const dcam = Math.hypot(v.position.x - cx, v.y - cam.position.y, v.position.z - cz);
      v.visible = dcam < DRAW_DIST && this._isVisible(v.position.x, v.position.z, v.radius + 1.5, v.y) && !(dcam > 22 && W?.hidden?.(v.position.x, v.position.z, v.radius + 1.5, v.y + v.height + 1));
      const S = shC && Math.abs(v.position.x - shC.x) < shR && Math.abs(v.position.z - shC.y) < shR ? SH[v.modelKey] : null;
      if (!v.visible && v !== playerV) { if (S && dcam < 45 && S.n < TYPE_CAP) S.mesh.setMatrixAt(S.n++, o.matrixWorld); continue; }
      let grp = (v.lodN ? this.groupsN : this.groups)[v.modelKey];
      if (grp && grp.count >= grp.cap) grp = this.groups[v.modelKey];
      if (!grp || grp.count >= grp.cap) continue;
      const idx = grp.count++;
      const M = v.meta;
      // body matrix: suspension pitch / roll / bounce about the axle height
      const pv = 0.55;
      _m2.makeTranslation(0, pv + clamp(v.bounce, -0.13, 0.3), 0);
      _m3.makeRotationFromEuler(_e.set(v.pitch, 0, v.roll, 'YXZ'));
      _m2.multiply(_m3);
      _m3.makeTranslation(0, -pv, 0);
      _m2.multiply(_m3);
      _m.multiplyMatrices(o.matrixWorld, _m2);
      if (S && S.n < TYPE_CAP) S.mesh.setMatrixAt(S.n++, _m);
      if (v.hood > 0) (v._baym || (v._baym = new THREE.Matrix4())).copy(_m);
      if (M.awning && v.awn > 0) (v._awnm || (v._awnm = new THREE.Matrix4())).copy(_m);
      if (v === playerV) (v.bodyMatrix || (v.bodyMatrix = new THREE.Matrix4())).copy(_m); // sprung body (cockpit camera, cabin)
      const wreck = v.exploded ? 1 : 0;
      const dmgK = 1 - clamp(v.health / 1000, 0, 1);
      const Z = v.dmgZ, zw = wreck ? 0.35 : 0;
      const cab = v === playerV ? this._cabinDraw(v, _m, cockpit && !wreck) : false; // the detailed cabin replaces the simple one
      if (Z || wreck) grp.dmg.setXYZW(idx, Math.max(zw, Z ? Z[0] : 0), Math.max(zw, Z ? Z[1] : 0), Math.max(zw * 0.6, Z ? Z[2] : 0), Math.max(zw * 0.6, Z ? Z[3] : 0)); else grp.dmg.setXYZW(idx, 0, 0, 0, 0);
      const D = v.dents; if (D) { grp.dentA.setXYZW(idx, D[0], D[1], D[2], D[3]); grp.dentB.setXYZW(idx, D[4], D[5], D[6], D[7]); } else { grp.dentA.setXYZW(idx, 0, 0, 0, 0); grp.dentB.setXYZW(idx, 0, 0, 0, 0); }
      _m.toArray(grp.at.array, idx * 16); { const k = wreck ? 0.06 : 1; grp.plain.setXYZ(idx, k, k, k); }
      if (wreck) grp.paint.setXYZ(idx, -0.03, -0.026, -0.024); else { const k = dmgK > 0.25 ? 1 - (dmgK - 0.25) * 0.5 : 1; grp.paint.setXYZ(idx, v.color.r * k, v.color.g * k, v.color.b * k); }
      for (const p of grp.parts) {
        const mesh = p.mesh;
        if (p.own) mesh.setMatrixAt(idx, wreck && (p.key === 'glass' || p.key === 'sign' || p.key === 'decal' && v.wreckT > 0.5) || cab && (p.key === 'inner' || p.key === 'glass' && cockpit) || p.key === 'hood' && v.hood > 0.01 ? _hidden : _m); // an open bonnet is drawn by _hoods
        if (p.key === 'lights') {
          // a smashed headlight cluster flickers on its last wire, then dies
          const w = wreck ? 0.02 : 1, turn = blink && (v.hazard || v.indicator) ? 1 : 0, tail = v.braking && v.driver !== null ? 3.4 : v.lightsOn ? 1.25 : 0.42;
          const head = v.headBroken ? (v.lightsOn && Math.sin(t * 37 + v.id) > 0.7 ? 0.9 : 0.05) : v.lightsOn ? 2.6 : 0.75;
          mesh.userData.litA.setXYZW(idx, w * head, w * tail * (v.tailBroken ? 0.12 : 1), w * (v.reversing ? 2.6 : 0.25), w * (turn && (v.hazard || v.indicator === 1) ? 3.2 : 0.45));
          mesh.userData.litB.setXYZ(idx, w * (turn && (v.hazard || v.indicator !== 1) ? 3.2 : 0.45), w * (v.sirenOn ? (flashA ? SK : 0.25) : 0.35), w * (v.sirenOn ? (flashA ? 0.25 : SK) : 0.35));
        } else if (p.key === 'sign') { const k = v.lightsOn ? 1.6 : 1; mesh.instanceColor.setXYZ(idx, k, k, k); }
      }
      // wheels (attached to the root, not the sprung body)
      if (!(v.exploded && v.wreckT > 1.5)) {
        const hi = v.lodN && wi + M.wheels.length <= NW, rimM = this.rims[M.wheelStyle] || this.rims.multi;
        for (let w = 0; w < M.wheels.length && wl < 515; w++) {
          const wd = M.wheels[w];
          const left = wd.x >= 0;
          const steer = wd.steer ? v.steer : 0;
          // each wheel follows the ground under it (v.sus); a bent one leans in and scrapes the arch
          const bent = v.bent ? v.bent[w] : 0;
          _e.set(left ? v.spin : -v.spin, steer + (left ? 0 : Math.PI), bent, 'YZX');
          _q.setFromEuler(_e);
          _v.set(wd.x, wd.r * (v.flat?.[w] ? 0.84 : 1) + (v.exploded ? -0.12 : v.sus ? v.sus[w] : 0), wd.z);
          _s.set(wd.w * (v.flat?.[w] ? 1.12 : 1), wd.r, wd.r);
          _m2.compose(_v, _q, _s);
          _m3.multiplyMatrices(o.matrixWorld, _m2);
          _c.set(wreck ? 0x111111 : 0xffffff);
          if (hi) {
            this.tyres.setMatrixAt(wi, _m3); this.tyres.setColorAt(wi, _c);
            rimM.setMatrixAt(rimM.count, _m3);
            // the caliper turns with the steering but does not spin
            _q.setFromEuler(_e.set(0, steer + (left ? 0 : Math.PI), 0, 'YXZ')); _m2.compose(_v, _q, _s); _m3.multiplyMatrices(o.matrixWorld, _m2);
            this.calipers.setMatrixAt(wi, _m3); this.calipers.setColorAt(wi, _c); wi++;
          } else { this.tyresLo.setMatrixAt(wl, _m3); this.rimsLo.setMatrixAt(wl, _m3); this.tyresLo.setColorAt(wl, _c); }
          if (wreck) _c.setRGB(0.05, 0.05, 0.05); else _c.set(M.rimColor);
          if (hi) rimM.setColorAt(rimM.count++, _c); else this.rimsLo.setColorAt(wl++, _c);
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
      if (bi < 159 && (v.y < 3 || v.onRoof || v.hilly) && !v.sinking) {
        _v.set(0, v.onRoof || v.hilly ? 0.035 : 0.035 - v.y, 0);
        _m2.compose(_v, _q.identity(), _s.set(v.width * 1.35, 1, v.length * 1.12));
        _m3.multiplyMatrices(o.matrixWorld, _m2);
        this.blobs.setMatrixAt(bi++, _m3);
      }
      if (night > 0.2 && v.lightsOn && !v.headBroken && !v.flipped && pi < 159 && dcam < 220 && !v.airborne) {
        const len = (M.bike ? 9 : 13) * (cockpit && v === playerV ? 2.4 : 1);
        _v.set(0, 0.05, M.headPos.z + len * 0.5);
        _m2.compose(_v, _q.identity(), _s.set(M.bike ? 4 : 6.5, 1, len));
        _m3.multiplyMatrices(o.matrixWorld, _m2);
        this.pools.setMatrixAt(pi, _m3);
        _c.setScalar(night * (v === playerV && this.headSpot && !cockpit ? 0.13 : v === playerV ? 0.27 : 0.15));
        this.pools.setColorAt(pi, _c);
        pi++;
      }
    }
    for (const g of this._groupList) {
      const n = g.count; for (const p of g.parts) { const m = p.mesh, U = m.userData; m.count = n; m.visible = n > 0; if (!n) continue; if (p.own) sent(m.instanceMatrix, n); if (p.key === 'sign') sent(m.instanceColor, n); if (U.litA) { sent(U.litA, n); sent(U.litB, n); } }
      if (n) { sent(g.at, n); sent(g.dmg, n); sent(g.dentA, n); sent(g.dentB, n); sent(g.paint, n); sent(g.plain, n); }
    }
    for (const k in SH) { const S = SH[k]; S.on = S.n > 0; S.mesh.count = S.n; if (S.on) sent(S.mesh.instanceMatrix, S.n); }
    if (!playerV || playerV.ext) this._cabinDraw(null);
    const fin = (m, n) => { m.count = n; m.visible = n > 0; if (n) { sent(m.instanceMatrix, n); if (m.instanceColor) sent(m.instanceColor, n); } };
    fin(this.tyres, wi); fin(this.calipers, this.low ? 0 : wi); for (const k in this.rims) fin(this.rims[k], this.rims[k].count); fin(this.tyresLo, wl); fin(this.rimsLo, wl); fin(this.torsos, oi); fin(this.heads, oi); fin(this.pools, pi); fin(this.blobs, bi);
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
      for (const c of this._cabins.values()) c.api.setEnv(tex, this._envI ?? 1);
      if (this._warm?.visible) for (const o of this._warm.children) if (o.material.envMap) o.material.envMap = tex;
      this.G.gfx?.setEnv?.(tex, this._envI ?? 1);
      this._envRT?.dispose?.();
      this._envRT = rt; this.env = tex;
    } catch (e) { console.warn('[vehicles] env update failed', e); this._pm = null; }
  }

  // The interior mirror: horizon, street and the vehicles behind, painted in the cabin's screen canvas a few times a second
  _mirror(x, v) {
    const [X, Y, w, h] = [518, 420, 368, 84], n = this.night, hz = Y + h * 0.5, mix = (a, b) => '#' + _c.set(a).lerp(_c2m.set(b), n).getHexString(), G = this.G, s = Math.sin(v.heading), c = Math.cos(v.heading);
    x.save(); x.beginPath(); x.rect(X, Y, w, h); x.clip();
    const g = x.createLinearGradient(0, Y, 0, hz); g.addColorStop(0, mix('#6f9cc4', '#0c1230')); g.addColorStop(1, mix('#c9d8de', '#3a2c55')); x.fillStyle = g; x.fillRect(X, Y, w, h * 0.5 + 1);
    // street walls: real distance to the buildings on both sides, probed behind the car
    const P = this._mirP || (this._mirP = { t: 0, l: [], r: [] }); P.t = (P.t + 1) % 3;
    if (!P.t || !P.l.length) for (const [k, sd] of [['l', 1], ['r', -1]]) for (let i = 0; i < 4; i++) { const z = 10 + i * 16; _v2.set(v.position.x - s * z, v.position.y + 5, v.position.z - c * z); _v3.set(sd * c, 0, -sd * s); const q = G.world?.raycast?.(_v2, _v3, 45); P[k][i] = q ? q.dist : 60; }
    const F = w * 0.62; for (const [k, sd] of [['l', -1], ['r', 1]]) for (let i = 3; i >= 0; i--) { if (P[k][i] > 50) continue; const z0 = 2 + i * 16, z1 = z0 + 16, a = X + w / 2 + sd * P[k][i] / Math.max(2, z0) * F, b = X + w / 2 + sd * P[k][i] / z1 * F, H0 = 9 / Math.max(2, z0) * F, H1 = 9 / z1 * F; x.fillStyle = mix(['#b9a895', '#a89a90', '#c2b09c', '#ada59c'][(i + (sd > 0 ? 1 : 0)) % 4], ['#2c2540', '#241f38'][i & 1]); x.beginPath(); x.moveTo(a, hz + 40); x.lineTo(a, hz - H0); x.lineTo(b, hz - H1); x.lineTo(b, hz + 3); x.fill(); if (n > 0.3) { x.fillStyle = '#ffcf8a'; for (let q = 1; q < 4; q++) x.fillRect(lerp(a, b, q / 4), hz - lerp(H0, H1, q / 4) * 0.45, 2.5, 2.5); } }
    const r = x.createLinearGradient(0, hz, 0, Y + h); r.addColorStop(0, mix('#8f9192', '#2a2538')); r.addColorStop(1, mix('#5a5c60', '#17151f')); x.fillStyle = r; x.fillRect(X, hz, w, h / 2);
    x.strokeStyle = mix('#e6dfc8', '#8a8296'); for (const off of [-3.4, 3.4]) { x.lineWidth = 1.6; x.beginPath(); x.moveTo(X + w / 2, hz + 1); x.lineTo(X + w / 2 + off / 2.4 * F, hz + 1.25 / 2.4 * F); x.stroke(); }
    const L = this._mirL || (this._mirL = []); L.length = 0;
    for (const o of this.list) { if (o === v || o.removed || o.air || o.sinking) continue; const dx = o.position.x - v.position.x, dz = o.position.z - v.position.z, f = -(dx * s + dz * c) - v.length * 0.5; if (f < 1.5 || f > 75 || Math.abs(o.y - v.y) > 3) continue; const l = dx * c - dz * s; if (Math.abs(l) < f * 0.95 + 3) L.push([f, l, o]); }
    L.sort((a, b) => b[0] - a[0]);
    for (const [f, l, o] of L) {
      const k = F / f, cx = X + w / 2 - l * k, facing = Math.abs(Math.cos(o.heading - v.heading)), W = lerp(o.length || 4.4, o.width || 1.9, facing) * k, H = (o.height || 1.45) * k, y = hz + 1.25 * k, top = y - H;
      x.fillStyle = 'rgba(0,0,0,.35)'; x.fillRect(cx - W / 2, y - 2, W, 3); x.fillStyle = o.color?.getStyle ? '#' + _c.copy(o.color).lerp(_c2m.set('#0c0c18'), n * 0.7).getHexString() : mix('#8a8f94', '#22222e');
      x.beginPath(); x.moveTo(cx - W / 2, y - H * 0.12); x.lineTo(cx - W / 2, top + H * 0.42); x.lineTo(cx - W * 0.38, top); x.lineTo(cx + W * 0.38, top); x.lineTo(cx + W / 2, top + H * 0.42); x.lineTo(cx + W / 2, y - H * 0.12); x.fill();
      x.fillStyle = mix('#33424c', '#0a0d18'); x.beginPath(); x.moveTo(cx - W * 0.42, top + H * 0.42); x.lineTo(cx - W * 0.34, top + H * 0.08); x.lineTo(cx + W * 0.34, top + H * 0.08); x.lineTo(cx + W * 0.42, top + H * 0.42); x.fill(); x.fillStyle = '#15161a'; x.fillRect(cx - W * 0.3, y - H * 0.38, W * 0.6, H * 0.14);
      const on = o.lightsOn && n > 0.15; x.fillStyle = on ? '#fff3cf' : '#e8ecee'; const q = Math.max(1.4, H * 0.1) * (on ? 1.5 : 1); if (Math.cos(o.heading - v.heading) > 0) for (const e of [-0.37, 0.37]) { x.beginPath(); x.arc(cx + e * W, y - H * 0.42, q, 0, 7); x.fill(); }
      if (o.sirenOn) { const A = Math.floor(this.t * 6) % 2; x.fillStyle = A ? '#ff3a3a' : '#5a1010'; x.fillRect(cx - W * 0.24, top - H * 0.13, W * 0.22, H * 0.13); x.fillStyle = A ? '#10205a' : '#4a8aff'; x.fillRect(cx + W * 0.02, top - H * 0.13, W * 0.22, H * 0.13); }
    }
    // rear window frame and headrests
    x.fillStyle = 'rgba(16,16,20,.92)'; x.fillRect(X, Y, w, 5); x.fillRect(X, Y + h - 11, w, 11); x.beginPath(); x.moveTo(X, Y); x.lineTo(X + 34, Y); x.lineTo(X + 12, Y + h); x.lineTo(X, Y + h); x.fill(); x.beginPath(); x.moveTo(X + w, Y); x.lineTo(X + w - 34, Y); x.lineTo(X + w - 12, Y + h); x.lineTo(X + w, Y + h); x.fill();
    x.restore();
  }
  _lights(dt) {
    const G = this.G;
    this._updateEnv(dt);
    // env reflections dim a little at night (the night sky env is already dark)
    const ei = lerp(1.0, this._envKey ? 0.75 : 0.22, this.night);
    this.mats.body.envMapIntensity = ei; this.mats.glass.envMapIntensity = ei * 1.3; this.mats.rim.envMapIntensity = ei * 1.1; this.mats.trim.envMapIntensity = ei * 0.6;
    if (this._envI !== ei) { this._envI = ei; this.G.gfx?.setEnv?.(null, ei); for (const c of this._cabins.values()) c.api.setEnv(null, ei); }
    // player headlights
    const v = G.player?.vehicle;
    if (this.headSpot) {
      if (v && !v.wrecked && !v.flipped && this.night > 0.2) {
        const h = v.heading, s = Math.sin(h), c = Math.cos(h), M = v.meta;
        // the virtual source sits ~2.5 m behind the lamps (inside the car; the spot casts no shadow) so the
        // inverse-square hot spot never lands on a wall right in front of the bumper
        // (from the driver's seat it starts at the lamps instead: it must not light the dashboard)
        const inside = !!G.cameraRig?.inCabin || !!M.bike || !!M.open, back = inside ? -0.15 : 2.5, hz = M.headPos.z - back;
        this.headSpot.position.set(v.position.x + s * hz, v.position.y + (inside ? 1.6 : M.headPos.y + 0.25), v.position.z + c * hz);
        // aimed low (≈18 m ahead, at the road) so it lights the street, not the tree canopy
        const reach = inside ? 34 : 18; this.headSpot.target.position.set(v.position.x + s * reach, v.position.y - 0.9, v.position.z + c * reach);
        this.headSpot.target.updateMatrixWorld();
        const broken = v.headBroken ? (Math.sin(this.t * 37 + v.id) > 0.7 ? 0.35 : 0.02) : 1;
        // nose up against a wall: dim so the wall does not blow out
        let near = 1;
        this._hsT = (this._hsT || 0) - dt;
        if (this._hsT <= 0 && G.world?.raycast) {
          this._hsT = 0.1;
          _v2.set(v.position.x + s * M.headPos.z, v.position.y + 0.8, v.position.z + c * M.headPos.z); _v3.set(s, 0, c);
          const hit = G.world.raycast(_v2, _v3, 8);
          this._hsNear = hit && hit.dist < 8 ? Math.max(inside ? 0.015 : 0.12, ((hit.dist + back) / (8 + back)) ** 2) : 1;
        }
        near = this._hsNear ?? 1;
        this.headSpot.intensity = damp(this.headSpot.intensity, (G.cameraRig?.inCabin ? 420 : inside ? 190 : 48) * this.night * broken * near, v.headBroken ? 30 : 6, dt);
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
