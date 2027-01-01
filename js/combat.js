// SOL ROJO — Puerto Palmera · combat module
// Weapons (data + procedural meshes), firing (hitscan), melee, drive-by,
// grenades, explosions, pooled visual effects and pickups.
// Talks to other systems only through G / G.events (see DESIGN.md).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp, lerp, damp, makeRng, canvasTexture, formatMoney, TAU, wrapAngle, dampAngle } from './util.js';

// ============================================================== weapon data
const ORDER = ['fist', 'pistol', 'smg', 'shotgun', 'rifle', 'grenade'];
const WEAPONS = {
  fist: { id: 'fist', name: 'Puños', melee: true, damage: [10, 11, 24], range: 1.9 },
  pistol: {
    id: 'pistol', name: 'Palmera 9', mag: 12, max: 250, damage: 28, rate: 0.19, auto: false, reload: 1.25,
    spread: 0.010, maxSpread: 0.075, bloom: 0.020, recover: 0.13, moveSpread: 0.022, range: 140, pellets: 1,
    recoil: 0.014, shake: 0.10, sound: 'pistol', headMul: 2.6, flash: 0.8, casing: true, vehicleMul: 1.2,
  },
  smg: {
    id: 'smg', name: 'Avispa', mag: 30, max: 450, damage: 17, rate: 0.072, auto: true, reload: 1.6,
    spread: 0.020, maxSpread: 0.105, bloom: 0.0095, recover: 0.17, moveSpread: 0.026, range: 95, pellets: 1, falloff: [30, 90, 0.65],
    recoil: 0.007, shake: 0.07, sound: 'smg', headMul: 2.2, flash: 0.75, casing: true, vehicleMul: 1.1,
  },
  shotgun: {
    id: 'shotgun', name: 'Escopeta Marea', mag: 6, max: 120, damage: 16, rate: 0.82, auto: false, reload: 2.3,
    spread: 0.010, maxSpread: 0.05, bloom: 0.025, recover: 0.10, moveSpread: 0.012, range: 48, pellets: 8,
    pelletSpread: 0.038, falloff: [6, 25, 0.4], recoil: 0.045, shake: 0.38, sound: 'shotgun', headMul: 1.6, flash: 1.35, casing: true, vehicleMul: 1.0,
  },
  rifle: {
    id: 'rifle', name: 'Tormenta', mag: 30, max: 400, damage: 36, rate: 0.105, auto: true, reload: 2.0,
    spread: 0.004, maxSpread: 0.07, bloom: 0.0085, recover: 0.15, moveSpread: 0.03, range: 240, pellets: 1,
    recoil: 0.010, shake: 0.13, sound: 'rifle', headMul: 2.5, flash: 1.1, casing: true, vehicleMul: 1.3,
  },
  grenade: { id: 'grenade', name: 'Granada', throwable: true, max: 15, rate: 0.95, radius: 7, damage: 125 },
};
const DRIVE_BY = { pistol: 1, smg: 1 };

const PICKUP_KINDS = {
  cash: { color: 0x47ff8a, label: 'Dinero' },
  health: { color: 0xff4f62, label: 'Botiquín', amount: 40 },
  armor: { color: 0x4a93ff, label: 'Chaleco', amount: 50 },
  pistol: { color: 0xffc640, weapon: 'pistol', amount: 24 },
  smg: { color: 0xffc640, weapon: 'smg', amount: 60 },
  shotgun: { color: 0xffc640, weapon: 'shotgun', amount: 12 },
  rifle: { color: 0xffc640, weapon: 'rifle', amount: 60 },
  grenade: { color: 0xff8a3a, weapon: 'grenade', amount: 3 },
};
const PICKUP_RESPAWN = 120;        // health / armour
const PICKUP_RESPAWN_WEAPON = 300; // weapon & ammo pickups (fixed cash never respawns)
const SLOT_KEYS = ['1', '2', '3', '4', '5', '6']; // fixed slots: ORDER[i] lives on digit i+1
// light priorities for the shared FX light
const LIGHT_PRI = { muzzle: 1, vehicle: 2, explosion: 3 };

// scratch objects (no per-frame allocations)
const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3(), _v4 = new THREE.Vector3();
const _v5 = new THREE.Vector3(), _v6 = new THREE.Vector3();
const _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion();
const _m1 = new THREE.Matrix4();
const _s1 = new THREE.Vector3();
const _e1 = new THREE.Euler();
const _c1 = new THREE.Color();
const _Z = new THREE.Vector3(0, 0, 1);
const _UP = new THREE.Vector3(0, 1, 0);
const easeOut = (t) => 1 - (1 - t) * (1 - t) * (1 - t);

// ============================================================== textures
function puffTexture() {
  const rng = makeRng(4242);
  return canvasTexture(128, 128, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const blob = (x, y, r, a) => {
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, `rgba(255,255,255,${a})`);
      g.addColorStop(0.6, `rgba(255,255,255,${a * 0.45})`);
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
    };
    blob(64, 64, 52, 0.55);
    for (let i = 0; i < 14; i++) {
      const a = rng() * TAU, d = rng() * 26;
      blob(64 + Math.cos(a) * d, 64 + Math.sin(a) * d, 14 + rng() * 20, 0.35 + rng() * 0.3);
    }
    // fade the outer edge so rotated corners never show
    ctx.globalCompositeOperation = 'destination-in';
    const g = ctx.createRadialGradient(64, 64, 30, 64, 64, 63);
    g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  }, { srgb: false });
}
function softTexture() {
  return canvasTexture(64, 64, (ctx, w, h) => {
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.25, 'rgba(255,255,255,0.75)');
    g.addColorStop(0.6, 'rgba(255,255,255,0.18)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  }, { srgb: false });
}
function flashAtlas() {
  // left half: side flame (origin at left edge, pointing +u); right half: front star
  const rng = makeRng(99);
  return canvasTexture(256, 128, (ctx) => {
    ctx.clearRect(0, 0, 256, 128);
    ctx.globalCompositeOperation = 'lighter';
    // side flame
    for (let i = 0; i < 3; i++) {
      ctx.save(); ctx.translate(4, 64); ctx.scale(1, 0.32 - i * 0.07);
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 120 - i * 25);
      g.addColorStop(0, 'rgba(255,255,235,1)'); g.addColorStop(0.25, 'rgba(255,210,120,0.9)');
      g.addColorStop(0.6, 'rgba(255,120,30,0.45)'); g.addColorStop(1, 'rgba(255,60,0,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, 124 - i * 25, -Math.PI / 2, Math.PI / 2); ctx.fill();
      ctx.restore();
    }
    for (let i = 0; i < 5; i++) {
      const y = 64 + (rng() - 0.5) * 30, len = 50 + rng() * 60;
      const g = ctx.createLinearGradient(0, 0, len, 0);
      g.addColorStop(0, 'rgba(255,230,160,0.8)'); g.addColorStop(1, 'rgba(255,120,20,0)');
      ctx.strokeStyle = g; ctx.lineWidth = 2 + rng() * 3; ctx.beginPath(); ctx.moveTo(6, 64); ctx.lineTo(len, y); ctx.stroke();
    }
    // star
    ctx.save(); ctx.translate(192, 64);
    const n = 7;
    ctx.beginPath();
    for (let i = 0; i <= n * 2; i++) {
      const a = (i / (n * 2)) * TAU, r = i % 2 ? 14 + rng() * 6 : 46 + rng() * 16;
      ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 60);
    g.addColorStop(0, 'rgba(255,255,240,1)'); g.addColorStop(0.3, 'rgba(255,200,100,0.9)'); g.addColorStop(1, 'rgba(255,90,10,0)');
    ctx.fillStyle = g; ctx.fill();
    ctx.restore();
  }, { srgb: true, mipmaps: false });
}
function holeTexture() {
  const rng = makeRng(7);
  return canvasTexture(64, 64, (ctx) => {
    ctx.clearRect(0, 0, 64, 64);
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 30);
    g.addColorStop(0, 'rgba(10,8,6,1)'); g.addColorStop(0.22, 'rgba(20,16,12,0.95)');
    g.addColorStop(0.4, 'rgba(60,55,50,0.55)'); g.addColorStop(1, 'rgba(60,55,50,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 64);
    ctx.strokeStyle = 'rgba(25,20,15,0.7)'; ctx.lineWidth = 1.2;
    for (let i = 0; i < 6; i++) {
      const a = rng() * TAU; let x = 32 + Math.cos(a) * 6, y = 32 + Math.sin(a) * 6;
      ctx.beginPath(); ctx.moveTo(x, y);
      for (let k = 0; k < 3; k++) { x += Math.cos(a + (rng() - 0.5)) * 6; y += Math.sin(a + (rng() - 0.5)) * 6; ctx.lineTo(x, y); }
      ctx.stroke();
    }
  }, { srgb: true });
}
function scorchTexture() {
  const rng = makeRng(31);
  return canvasTexture(128, 128, (ctx) => {
    ctx.clearRect(0, 0, 128, 128);
    for (let i = 0; i < 26; i++) {
      const a = rng() * TAU, d = rng() * 34, x = 64 + Math.cos(a) * d, y = 64 + Math.sin(a) * d, r = 14 + rng() * 26;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(8,6,5,0.5)'); g.addColorStop(1, 'rgba(8,6,5,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
    }
  }, { srgb: true });
}
function beamTexture() {
  return canvasTexture(4, 128, (ctx) => {
    const g = ctx.createLinearGradient(0, 0, 0, 128);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(0.5, 'rgba(255,255,255,0.05)');
    g.addColorStop(0.9, 'rgba(255,255,255,0.25)');
    g.addColorStop(1, 'rgba(255,255,255,0.45)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 4, 128);
  }, { srgb: true, mipmaps: false });
}
function ringTexture() {
  return canvasTexture(128, 128, (ctx) => {
    ctx.clearRect(0, 0, 128, 128);
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,255,255,0.55)');
    g.addColorStop(0.45, 'rgba(255,255,255,0.18)');
    g.addColorStop(0.78, 'rgba(255,255,255,0.75)');
    g.addColorStop(0.86, 'rgba(255,255,255,0.25)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128);
  }, { srgb: true });
}

// ============================================================== particle system (GPU points, CPU sim)
const P_VERT = /* glsl */`
attribute vec4 pcolor;
attribute float psize;
attribute float prot;
uniform float uScale;
varying vec4 vColor;
varying vec2 vRot;
#include <fog_pars_vertex>
void main() {
  vColor = pcolor;
  vRot = vec2(cos(prot), sin(prot));
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = psize * uScale / max(0.05, -mvPosition.z);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;
const P_FRAG = /* glsl */`
uniform sampler2D uMap;
varying vec4 vColor;
varying vec2 vRot;
#include <fog_pars_fragment>
void main() {
  vec2 p = gl_PointCoord - 0.5;
  p = vec2(vRot.x * p.x - vRot.y * p.y, vRot.y * p.x + vRot.x * p.y) + 0.5;
  vec4 t = texture2D(uMap, p);
  float a = t.a * vColor.a;
  if (a < 0.004) discard;
  gl_FragColor = vec4(vColor.rgb * t.rgb, a);
  #ifdef USE_FOG
    #ifdef FOG_EXP2
      float fogF = 1.0 - exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
    #else
      float fogF = smoothstep(fogNear, fogFar, vFogDepth);
    #endif
    #ifdef ADDITIVE
      gl_FragColor.rgb *= (1.0 - fogF);
    #else
      gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, fogF);
    #endif
  #endif
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const ST = 21; // floats per particle
class Particles {
  constructor(scene, cap, tex, additive, renderOrder) {
    this.cap = cap;
    this.d = new Float32Array(cap * ST);
    this.pos = new Float32Array(cap * 3);
    this.col = new Float32Array(cap * 4);
    this.size = new Float32Array(cap);
    this.rot = new Float32Array(cap);
    this.next = 0; this.hi = 0; this.live = 0; this._wasLive = false;
    const g = new THREE.BufferGeometry();
    const mk = (arr, n) => { const a = new THREE.BufferAttribute(arr, n); a.setUsage(THREE.DynamicDrawUsage); return a; };
    g.setAttribute('position', mk(this.pos, 3));
    g.setAttribute('pcolor', mk(this.col, 4));
    g.setAttribute('psize', mk(this.size, 1));
    g.setAttribute('prot', mk(this.rot, 1));
    g.setDrawRange(0, 0);
    this.geo = g;
    const uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uScale: { value: 400 }, uMap: { value: null } }]);
    uniforms.uMap.value = tex;
    this.mat = new THREE.ShaderMaterial({
      uniforms, vertexShader: P_VERT, fragmentShader: P_FRAG, transparent: true, depthWrite: false, fog: true,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      defines: additive ? { ADDITIVE: 1 } : {},
    });
    this.points = new THREE.Points(g, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = renderOrder;
    scene.add(this.points);
  }
  // r,g,b -> r2,g2,b2 over life; alpha fades in quickly and out to 0
  spawn(x, y, z, vx, vy, vz, life, s0, s1, r, g, b, a, r2, g2, b2, grav, drag, spin) {
    const i = this.next; this.next = (this.next + 1) % this.cap;
    const o = i * ST, d = this.d;
    d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = vx; d[o + 4] = vy; d[o + 5] = vz;
    d[o + 6] = 0; d[o + 7] = life; d[o + 8] = s0; d[o + 9] = s1;
    d[o + 10] = r; d[o + 11] = g; d[o + 12] = b; d[o + 13] = a;
    d[o + 14] = grav; d[o + 15] = drag; d[o + 16] = Math.random() * TAU; d[o + 17] = spin;
    d[o + 18] = r2; d[o + 19] = g2; d[o + 20] = b2;
    if (i + 1 > this.hi) this.hi = i + 1;
  }
  update(dt, uScale) {
    this.mat.uniforms.uScale.value = uScale;
    const d = this.d, pos = this.pos, col = this.col, size = this.size, rot = this.rot;
    let live = 0, hi = 0;
    for (let i = 0; i < this.hi; i++) {
      const o = i * ST;
      if (d[o + 6] >= d[o + 7]) { if (size[i] !== 0) size[i] = 0; continue; }
      d[o + 6] += dt;
      const t = d[o + 6] / d[o + 7];
      if (t >= 1) { size[i] = 0; continue; }
      live++; hi = i + 1;
      const dr = Math.max(0, 1 - d[o + 15] * dt);
      d[o + 3] *= dr; d[o + 5] *= dr; d[o + 4] = d[o + 4] * dr - d[o + 14] * dt;
      d[o] += d[o + 3] * dt; d[o + 1] += d[o + 4] * dt; d[o + 2] += d[o + 5] * dt;
      if (d[o + 1] < 0.02 && d[o + 14] > 0) { d[o + 1] = 0.02; d[o + 4] *= -0.3; d[o + 3] *= 0.6; d[o + 5] *= 0.6; }
      d[o + 16] += d[o + 17] * dt;
      const p3 = i * 3; pos[p3] = d[o]; pos[p3 + 1] = d[o + 1]; pos[p3 + 2] = d[o + 2];
      const c4 = i * 4;
      col[c4] = d[o + 10] + (d[o + 18] - d[o + 10]) * t;
      col[c4 + 1] = d[o + 11] + (d[o + 19] - d[o + 11]) * t;
      col[c4 + 2] = d[o + 12] + (d[o + 20] - d[o + 12]) * t;
      const fin = t < 0.08 ? t / 0.08 : 1;
      col[c4 + 3] = d[o + 13] * fin * (1 - t) * (1 - t * 0.35);
      size[i] = d[o + 8] + (d[o + 9] - d[o + 8]) * Math.sqrt(t);
      rot[i] = d[o + 16];
    }
    this.live = live;
    if (live > 0 || this._wasLive) {
      this.hi = hi;
      if (hi === 0) this.next = 0;
      const g = this.geo;
      g.attributes.position.needsUpdate = true; g.attributes.pcolor.needsUpdate = true;
      g.attributes.psize.needsUpdate = true; g.attributes.prot.needsUpdate = true;
      g.setDrawRange(0, hi);
    }
    this._wasLive = live > 0;
  }
}

// ============================================================== geometry helpers
const BASE = {
  box: new THREE.BoxGeometry(1, 1, 1),
  cyl: new THREE.CylinderGeometry(1, 1, 1, 12),
  cyl6: new THREE.CylinderGeometry(1, 1, 1, 6),
  sph: new THREE.SphereGeometry(1, 12, 8),
  sphLo: new THREE.SphereGeometry(1, 8, 6),
  torus: new THREE.TorusGeometry(1, 0.22, 6, 12),
};
class PartList {
  constructor() { this.list = []; }
  add(geo, color, x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
    _e1.set(rx, ry, rz, 'XYZ'); _q1.setFromEuler(_e1);
    _m1.compose(_v1.set(x, y, z), _q1, _s1.set(sx, sy, sz));
    const g = geo.clone();
    g.applyMatrix4(_m1);
    const n = g.attributes.position.count, cols = new Float32Array(n * 3);
    _c1.set(color);
    for (let i = 0; i < n; i++) { cols[i * 3] = _c1.r; cols[i * 3 + 1] = _c1.g; cols[i * 3 + 2] = _c1.b; }
    g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    this.list.push(g);
    return this;
  }
  // cylinder along +Z
  cylZ(geo, color, x, y, z, r, len) { return this.add(geo, color, x, y, z, Math.PI / 2, 0, 0, r, len, r); }
  build(scale = 1) {
    const g = mergeGeometries(this.list, false);
    if (scale !== 1) g.scale(scale, scale, scale);
    g.computeBoundingSphere();
    for (const p of this.list) p.dispose();
    this.list.length = 0;
    return g;
  }
}

// procedural weapon models — socket convention: +Z barrel, +Y up, origin in the grip
function buildGunParts(id) {
  const P = new PartList(), B = BASE.box, C = BASE.cyl;
  let muzzle = [0, 0.06, 0.2], eject = [0.02, 0.07, 0.03];
  if (id === 'pistol') {
    const steel = 0x9ea4ad, black = 0x1b1c20, wood = 0x5b3520, dark = 0x101114;
    P.add(B, steel, 0, 0.062, 0.045, 0, 0, 0, 0.032, 0.034, 0.19);
    for (let i = 0; i < 4; i++) P.add(B, dark, 0, 0.063, -0.036 + i * 0.009, 0, 0, 0, 0.0335, 0.028, 0.003);
    P.add(B, dark, 0.0165, 0.066, 0.06, 0, 0, 0, 0.002, 0.014, 0.04); // ejection port
    P.cylZ(C, dark, 0, 0.066, 0.142, 0.0085, 0.02);
    P.add(B, black, 0, 0.036, 0.042, 0, 0, 0, 0.03, 0.022, 0.16);
    P.add(B, black, 0, 0.011, 0.047, 0, 0, 0, 0.008, 0.006, 0.05);
    P.add(B, black, 0, 0.018, 0.071, 0, 0, 0, 0.008, 0.022, 0.006);
    P.add(B, dark, 0, 0.02, 0.04, 0.35, 0, 0, 0.006, 0.02, 0.006);
    P.add(B, black, 0, -0.02, -0.012, 0.28, 0, 0, 0.031, 0.108, 0.046);
    P.add(B, wood, 0, -0.016, -0.012, 0.28, 0, 0, 0.034, 0.072, 0.034);
    P.add(B, black, 0, -0.074, -0.028, 0.28, 0, 0, 0.034, 0.012, 0.05);
    P.add(B, dark, 0, 0.082, -0.04, 0, 0, 0, 0.02, 0.008, 0.008);
    P.add(B, 0xffd23a, 0, 0.082, 0.128, 0, 0, 0, 0.004, 0.009, 0.006);
    P.add(B, dark, 0, 0.07, -0.054, 0, 0, 0, 0.01, 0.014, 0.01);
    muzzle = [0, 0.066, 0.156]; eject = [0.02, 0.07, 0.06];
  } else if (id === 'smg') {
    const black = 0x1c1d21, metal = 0x2c2e33, yellow = 0xffc21a, dark = 0x111214;
    P.add(B, black, 0, 0.06, 0.07, 0, 0, 0, 0.042, 0.06, 0.25);
    P.add(B, metal, 0, 0.094, 0.07, 0, 0, 0, 0.022, 0.008, 0.2);
    for (let i = 0; i < 6; i++) P.add(B, dark, 0, 0.099, -0.02 + i * 0.035, 0, 0, 0, 0.024, 0.004, 0.006);
    P.add(B, yellow, 0, 0.06, 0.135, 0, 0, 0, 0.044, 0.062, 0.014);
    P.add(B, yellow, 0, 0.06, 0.172, 0, 0, 0, 0.044, 0.062, 0.014);
    P.cylZ(C, metal, 0, 0.062, 0.22, 0.017, 0.06);
    P.cylZ(C, dark, 0, 0.062, 0.268, 0.009, 0.05);
    P.add(B, black, 0, -0.052, 0.112, 0.08, 0, 0, 0.026, 0.15, 0.036);
    P.add(B, yellow, 0, -0.122, 0.118, 0.08, 0, 0, 0.028, 0.014, 0.038);
    P.add(B, black, 0, -0.008, -0.005, 0.2, 0, 0, 0.032, 0.095, 0.042);
    P.add(B, black, 0, 0.018, 0.045, 0, 0, 0, 0.008, 0.006, 0.05);
    P.add(B, metal, 0.016, 0.06, -0.13, 0, 0, 0, 0.006, 0.012, 0.17);
    P.add(B, metal, -0.016, 0.06, -0.13, 0, 0, 0, 0.006, 0.012, 0.17);
    P.add(B, black, 0, 0.045, -0.218, 0, 0, 0, 0.04, 0.075, 0.014);
    P.add(B, dark, 0, 0.106, 0.172, 0, 0, 0, 0.006, 0.018, 0.006);
    P.add(B, dark, 0, 0.106, -0.03, 0, 0, 0, 0.02, 0.014, 0.008);
    P.add(B, metal, 0.027, 0.075, 0.11, 0, 0, 0, 0.012, 0.01, 0.02);
    muzzle = [0, 0.062, 0.296]; eject = [0.024, 0.07, 0.08];
  } else if (id === 'shotgun') {
    const steel = 0x262a31, wood = 0x7d4b26, woodD = 0x55331a, brass = 0xd8b24a, teal = 0x2de2e6;
    P.cylZ(C, steel, 0, 0.078, 0.34, 0.016, 0.62);
    P.cylZ(C, steel, 0, 0.048, 0.27, 0.0135, 0.44);
    P.add(B, steel, 0, 0.064, 0.0, 0, 0, 0, 0.045, 0.07, 0.2);
    P.add(B, teal, 0.0232, 0.07, 0.0, 0, 0, 0, 0.002, 0.008, 0.17);
    P.add(B, teal, -0.0232, 0.07, 0.0, 0, 0, 0, 0.002, 0.008, 0.17);
    P.add(B, wood, 0, 0.045, 0.3, 0, 0, 0, 0.052, 0.044, 0.17);
    for (let i = 0; i < 4; i++) P.add(B, woodD, 0, 0.045, 0.235 + i * 0.04, 0, 0, 0, 0.054, 0.046, 0.008);
    P.add(B, wood, 0, 0.03, -0.24, 0.12, 0, 0, 0.04, 0.088, 0.3);
    P.add(B, woodD, 0, 0.012, -0.392, 0.12, 0, 0, 0.044, 0.1, 0.02);
    P.add(B, wood, 0, 0.004, -0.06, 0.5, 0, 0, 0.036, 0.075, 0.06);
    P.add(B, steel, 0, 0.022, 0.01, 0, 0, 0, 0.008, 0.006, 0.05);
    P.add(BASE.sphLo, brass, 0, 0.097, 0.63, 0, 0, 0, 0.006, 0.006, 0.006);
    muzzle = [0, 0.078, 0.655]; eject = [0.026, 0.072, 0.01];
  } else if (id === 'rifle') {
    const black = 0x1f2024, tan = 0xb59a6d, metal = 0x34373d, lens = 0x37d6ff, red = 0xff3d3d;
    P.add(B, black, 0, 0.07, 0.06, 0, 0, 0, 0.044, 0.05, 0.26);
    P.add(B, tan, 0, 0.035, 0.03, 0, 0, 0, 0.04, 0.04, 0.17);
    P.add(B, tan, 0, 0.068, 0.3, 0, 0, 0, 0.05, 0.056, 0.22);
    for (let i = 0; i < 4; i++) P.add(B, black, 0.0255, 0.068, 0.23 + i * 0.045, 0, 0, 0, 0.002, 0.03, 0.02);
    P.add(B, black, 0, 0.1, 0.25, 0, 0, 0, 0.022, 0.008, 0.42);
    P.cylZ(C, metal, 0, 0.07, 0.47, 0.0105, 0.14);
    P.cylZ(BASE.cyl6, black, 0, 0.07, 0.556, 0.015, 0.048);
    P.add(B, black, 0, -0.03, 0.11, -0.25, 0, 0, 0.03, 0.13, 0.05);
    P.add(B, black, 0, -0.1, 0.137, -0.45, 0, 0, 0.03, 0.06, 0.05);
    P.add(B, black, 0, -0.012, -0.02, 0.3, 0, 0, 0.032, 0.09, 0.04);
    P.add(B, black, 0, 0.02, 0.03, 0, 0, 0, 0.008, 0.006, 0.05);
    P.cylZ(C, black, 0, 0.072, -0.12, 0.014, 0.12);
    P.add(B, tan, 0, 0.056, -0.2, 0, 0, 0, 0.042, 0.075, 0.2);
    P.add(B, black, 0, 0.048, -0.305, 0, 0, 0, 0.046, 0.1, 0.02);
    P.add(B, black, 0, 0.126, 0.07, 0, 0, 0, 0.03, 0.036, 0.085);
    P.cylZ(C, lens, 0, 0.128, 0.114, 0.012, 0.004);
    P.add(B, red, 0, 0.146, 0.07, 0, 0, 0, 0.008, 0.006, 0.02);
    muzzle = [0, 0.07, 0.585]; eject = [0.026, 0.075, 0.06];
  } else if (id === 'grenade') {
    const olive = 0x4d5a2e, oliveD = 0x39431f, metal = 0x9a9ea6;
    P.add(BASE.sphLo, olive, 0, 0.0, 0, 0, 0, 0, 0.036, 0.046, 0.036);
    P.add(B, oliveD, 0, 0.0, 0, 0, 0, 0, 0.074, 0.006, 0.074);
    P.add(B, oliveD, 0, 0.0, 0, 0, Math.PI / 4, 0, 0.006, 0.09, 0.074);
    P.add(B, metal, 0, 0.052, 0, 0, 0, 0, 0.022, 0.024, 0.022);
    P.add(B, metal, 0.02, 0.03, 0, 0, 0, -0.35, 0.008, 0.06, 0.016);
    P.add(BASE.torus, metal, -0.022, 0.066, 0, 0, Math.PI / 2, 0, 0.012, 0.012, 0.012);
    muzzle = [0, 0, 0]; eject = [0, 0, 0];
  }
  return { parts: P, muzzle, eject };
}

function buildPickupGeo(kind) {
  const B = BASE.box;
  if (kind === 'cash') {
    const P = new PartList();
    const green = 0x2f9e4f, light = 0x8fe0a2, band = 0xf1e6bf;
    for (let i = 0; i < 3; i++) {
      const y = -0.08 + i * 0.075, ry = (i - 1) * 0.18;
      P.add(B, green, 0, y, 0, 0, ry, 0, 0.36, 0.06, 0.17);
      P.add(B, light, 0, y + 0.031, 0, 0, ry, 0, 0.3, 0.004, 0.12);
      P.add(B, band, 0, y, 0, 0, ry, 0, 0.07, 0.066, 0.176);
    }
    return P.build();
  }
  if (kind === 'health') {
    const P = new PartList();
    P.add(B, 0xf7f7f7, 0, 0, 0, 0, 0, 0, 0.38, 0.38, 0.11);
    P.add(B, 0xff2638, 0, 0, 0, 0, 0, 0, 0.27, 0.08, 0.13);
    P.add(B, 0xff2638, 0, 0, 0, 0, 0, 0, 0.08, 0.27, 0.13);
    P.add(B, 0xcfd3d8, 0, 0.21, 0, 0, 0, 0, 0.14, 0.04, 0.06);
    return P.build();
  }
  if (kind === 'armor') {
    const P = new PartList();
    const blue = 0x2a4f9e, dark = 0x1a2f63, trim = 0xc8d4ea;
    P.add(B, blue, 0, -0.02, 0, 0, 0, 0, 0.34, 0.36, 0.1);
    P.add(B, blue, 0.115, 0.2, 0, 0, 0, 0, 0.09, 0.1, 0.1);
    P.add(B, blue, -0.115, 0.2, 0, 0, 0, 0, 0.09, 0.1, 0.1);
    P.add(B, dark, 0, 0.13, 0.052, 0, 0, 0, 0.12, 0.04, 0.01);
    for (let i = 0; i < 3; i++) P.add(B, dark, -0.1 + i * 0.1, -0.12, 0.058, 0, 0, 0, 0.08, 0.09, 0.02);
    P.add(B, trim, 0, 0.06, 0.052, 0, 0, 0, 0.2, 0.025, 0.006);
    P.add(B, trim, 0, -0.2, 0, 0, 0, 0, 0.35, 0.02, 0.105);
    return P.build();
  }
  if (kind === 'grenade') {
    const g1 = buildGunParts('grenade').parts.build(2.6);
    const g2 = g1.clone().translate(0.12, -0.02, 0.05), g3 = g1.clone().translate(-0.11, -0.03, -0.04);
    const g = mergeGeometries([g1, g2, g3], false); g.computeBoundingSphere();
    return g;
  }
  // weapon silhouettes: gun lying sideways, barrel along +X
  const s = kind === 'pistol' ? 2.6 : kind === 'smg' ? 2.0 : 1.5;
  const g = buildGunParts(kind).parts.build(s);
  g.rotateY(Math.PI / 2);
  g.computeBoundingBox();
  const c = g.boundingBox.getCenter(_v1);
  g.translate(-c.x, -c.y, -c.z);
  g.computeBoundingSphere();
  return g;
}

function fireballGeo() {
  const g = new THREE.IcosahedronGeometry(1, 3);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const n = 1 + 0.16 * Math.sin(x * 5.1 + y * 2.3) * Math.sin(y * 4.7 - z * 3.1) + 0.1 * Math.sin(z * 7.3 + x * 3.7);
    p.setXYZ(i, x * n, y * n * 0.9, z * n);
  }
  g.computeVertexNormals();
  return g;
}

function flashGeo() {
  // two crossed planes along +Z (side flame) + one plane facing +Z (star)
  const L = 1, W = 0.42, S = 0.5;
  const pos = [], uv = [], idx = [];
  const quad = (a, b, c, d, ua, ub, uc, ud) => {
    const o = pos.length / 3;
    pos.push(...a, ...b, ...c, ...d); uv.push(...ua, ...ub, ...uc, ...ud);
    idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
  };
  quad([-W / 2, 0, 0], [W / 2, 0, 0], [W / 2, 0, L], [-W / 2, 0, L], [0, 0], [0, 1], [0.5, 1], [0.5, 0]);
  quad([0, -W / 2, 0], [0, W / 2, 0], [0, W / 2, L], [0, -W / 2, L], [0, 0], [0, 1], [0.5, 1], [0.5, 0]);
  quad([-S / 2, -S / 2, 0.02], [S / 2, -S / 2, 0.02], [S / 2, S / 2, 0.02], [-S / 2, S / 2, 0.02], [0.5, 0], [1, 0], [1, 1], [0.5, 1]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeBoundingSphere();
  return g;
}

function tracerGeo() {
  // thin box from z=0 (tail, dim) to z=1 (head, bright) with vertex colours
  const g = new THREE.BoxGeometry(1, 1, 1, 1, 1, 1);
  g.translate(0, 0, 0.5);
  const p = g.attributes.position, cols = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const k = p.getZ(i); // 0..1
    cols[i * 3] = 0.25 + 0.75 * k; cols[i * 3 + 1] = 0.15 + 0.7 * k; cols[i * 3 + 2] = 0.05 + 0.45 * k;
  }
  g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  return g;
}

// ============================================================== Combat
export class Combat {
  constructor(G) {
    this.G = G;
    this.WEAPONS = WEAPONS;
    this.order = ORDER;
    this.weapons = { fist: { ammo: 0, clip: 0 }, pistol: { ammo: 12, clip: 12 } };
    this.current = 'fist';
    this.spread = 0;          // 0..1 normalised (HUD crosshair)
    this.spreadAngle = 0;     // radians
    this.aimTarget = null;    // ped under the crosshair
    this.aimingAtEnemy = false;
    this.reloading = false;
    this.pickups = [];
    this._bloom = 0; this._cool = 0; this._drawT = 0; this._buf = 0; this._heldT = 0; this._hipT = 0;
    this._reloadT = 0; this._reloadDur = 1; this._reloadId = null; this._autoReloadT = -1;
    this._kick = 0; this._emptyT = 0; this._crimeT = -9; this._assaultT = -9; this._punchWait = 0;
    this._throwT = -1; this._aimFrame = 0; this._lastSlotNote = 0;
    this._deferred = []; this._emitters = [];
    this.wheelOpen = false; this.lockTarget = null;
    this._hit = { type: null, target: null, dist: 0, point: new THREE.Vector3(), normal: new THREE.Vector3(), headshot: false };
    this._dir = new THREE.Vector3(); this._org = new THREE.Vector3(); this._aimPt = new THREE.Vector3();
    this._ready = false;
  }

  // ------------------------------------------------------------ init
  async init() {
    const G = this.G, scene = G.scene;
    this.low = G.settings?.quality === 'low';
    this.root = new THREE.Group(); this.root.name = 'combat-fx'; scene.add(this.root);

    // textures
    this.tex = { puff: puffTexture(), soft: softTexture(), flash: flashAtlas(), hole: holeTexture(), scorch: scorchTexture(), beam: beamTexture(), ring: ringTexture() };

    // particles: smoke/dust/puffs (normal), fire (additive puff), sparks/glows (additive soft)
    const k = this.low ? 0.6 : 1;
    this.pSmoke = new Particles(this.root, Math.round(1400 * k), this.tex.puff, false, 20);
    this.pFire = new Particles(this.root, Math.round(900 * k), this.tex.puff, true, 21);
    this.pSpark = new Particles(this.root, Math.round(1100 * k), this.tex.soft, true, 22);
    this._psize = new THREE.Vector2();

    this._buildInstanced();
    this._buildExplosionPool();
    this._buildLights();
    this._buildGuns();
    this._buildPickupVisuals();
    this._buildPreview();
    this._grenades = [];

    // events
    const ev = G.events;
    ev.on('player:punch', (e) => this._onPunchEvent(e));
    ev.on('player:respawned', (e) => {
      this._cancelReload(); this._hipT = 0; this._bloom = 0; this._throwT = -1;
      this._recoilPend = 0; this.lockTarget = null; this._meleeTarget = null;
      if (this._wheel?.open) this._closeWheel(false);
      if (e?.reason === 'busted') {
        const had = ORDER.some((id) => id !== 'fist' && this.weapons[id]);
        this.weapons = { fist: { ammo: 0, clip: 0 } };
        this.current = 'fist';
        if (had) setTimeout(() => G.hud?.notify?.('La policía te ha confiscado las armas', 3500), 600);
      }
    });

    this._placeFixedPickups();
    try { this._buildUI(); } catch (e) { console.warn('[combat ui]', e); }
    this._warmup();
    this._ready = true;
  }

  // compile every effect material once at load so the first shot/explosion doesn't hitch
  _warmup() {
    const G = this.G;
    if (!G.renderer?.compile || G.post?.compile) return; // with a post chain main.js compiles the scene for its render target
    const hidden = [];
    this.root.traverse((o) => { if ((o.isMesh || o.isPoints) && !o.visible) { o.visible = true; hidden.push(o); } });
    const insts = [];
    this.root.traverse((o) => { if (o.isInstancedMesh && o.count === 0) { o.count = 1; insts.push(o); } });
    for (const id in this.guns) { const m = this.guns[id].mesh; if (!m.visible) { m.visible = true; hidden.push(m); } }
    try { G.renderer.compile(G.scene, G.camera); } catch (e) { /* optional */ }
    for (const o of insts) o.count = 0;
    for (const o of hidden) o.visible = false;
  }

  _buildInstanced() {
    const root = this.root;
    // muzzle flashes
    this.flashMat = new THREE.MeshBasicMaterial({ map: this.tex.flash, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false, toneMapped: false });
    this.flashMesh = new THREE.InstancedMesh(flashGeo(), this.flashMat, 24);
    this._initInst(this.flashMesh, 30);
    this.flashMesh.setColorAt(0, _c1.set(0xffffff));
    this.flashes = [];
    // tracers
    this.tracerMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false });
    this.tracerMesh = new THREE.InstancedMesh(tracerGeo(), this.tracerMat, 96);
    this._initInst(this.tracerMesh, 29);
    this.tracerMesh.setColorAt(0, _c1.set(0xffffff));
    this.tracers = [];
    // bullet holes (ring buffer, persistent)
    this.holeMat = new THREE.MeshBasicMaterial({ map: this.tex.hole, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
    this.holeMesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), this.holeMat, this.low ? 60 : 140);
    this._initInst(this.holeMesh, 5);
    this.holeN = 0; this.holeCount = 0;
    // scorch decals
    this.scorchMat = new THREE.MeshBasicMaterial({ map: this.tex.scorch, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
    const sg = new THREE.PlaneGeometry(1, 1); sg.rotateX(-Math.PI / 2);
    this.scorchMesh = new THREE.InstancedMesh(sg, this.scorchMat, 16);
    this._initInst(this.scorchMesh, 4);
    this.scorchN = 0; this.scorchCount = 0;
    // debris
    this.debrisMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, metalness: 0.2, flatShading: true });
    this.debrisMesh = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(0.16, 0), this.debrisMat, 120);
    this._initInst(this.debrisMesh, 0);
    this.debrisMesh.castShadow = false;
    this.debrisMesh.setColorAt(0, _c1.set(0xffffff));
    this.debris = [];
    // shell casings
    this.casingMat = new THREE.MeshStandardMaterial({ color: 0xd9a93a, roughness: 0.3, metalness: 0.8, emissive: 0x3a2808 });
    const cg = new THREE.CylinderGeometry(0.0065, 0.0065, 0.024, 6); cg.rotateX(Math.PI / 2);
    this.casingMesh = new THREE.InstancedMesh(cg, this.casingMat, 48);
    this._initInst(this.casingMesh, 0);
    this.casings = [];
    // grenade projectiles
    this.grenadeGeo = buildGunParts('grenade').parts.build(1.25);
    this.grenadeMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.25 });
    this.grenadeMesh = new THREE.InstancedMesh(this.grenadeGeo, this.grenadeMat, 16);
    this._initInst(this.grenadeMesh, 0);
    this.grenadeMesh.castShadow = true;
  }
  _initInst(mesh, order) {
    mesh.count = 0; mesh.visible = false; mesh.frustumCulled = false; mesh.renderOrder = order;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.root.add(mesh);
  }

  _buildExplosionPool() {
    const geo = fireballGeo();
    this.booms = [];
    for (let i = 0; i < 5; i++) {
      const outerMat = new THREE.MeshBasicMaterial({ color: 0xffa040, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
      const innerMat = new THREE.MeshBasicMaterial({ color: 0xffe2a0, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
      const ringMat = new THREE.MeshBasicMaterial({ map: this.tex.ring, color: 0xffb070, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, side: THREE.DoubleSide });
      const outer = new THREE.Mesh(geo, outerMat), inner = new THREE.Mesh(geo, innerMat);
      const ring = new THREE.Mesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), ringMat);
      for (const m of [outer, inner, ring]) { m.visible = false; m.frustumCulled = false; m.renderOrder = 23; this.root.add(m); }
      this.booms.push({ outer, inner, ring, t: 0, active: false, r: 6, x: 0, y: 0, z: 0, rot: 0 });
    }
  }

  // ONE shared point light for every transient effect in the game (muzzle flashes, explosions,
  // burning cars...). It always stays in the scene (intensity 0 when idle) so the light count
  // never changes (no shader recompiles) and every lit fragment only pays for a single FX light.
  _buildLights() {
    this.fxLight = new THREE.PointLight(0xffb45a, 0, 14, 2);
    this.fxLight.position.set(0, -500, 0);
    this.fxLight.name = 'combat-fx-light';
    this.G.scene.add(this.fxLight);
    // active flash: {pri, t, dur, max, dist, color, flicker}
    this._fl = { pri: 0, t: 0, dur: 0, max: 0, dist: 14, color: new THREE.Color(), flicker: 0, x: 0, y: -500, z: 0 };
    this._glow = null; // sustained low-priority glow requested this frame (burning cars...)
    this._glowPrev = 0;
  }

  // Public: one-shot light flash from the shared FX light. Higher priority wins while active
  // (explosion 3 > vehicle 2 > muzzle 1). Returns true if the request took the light.
  // flashLight(pos, color = 0xffb45a, intensity = 10, dur = 0.08, priority = 1, distance = 14)
  flashLight(pos, color = 0xffb45a, intensity = 10, dur = 0.08, priority = 1, distance = 14) {
    const L = this._fl;
    if (!L || !pos) return false;
    const remain = L.dur > 0 ? Math.max(0, 1 - L.t / L.dur) : 0;
    // a lower-priority request may not steal the light from a still-bright stronger flash
    if (priority < L.pri && remain > 0.15) return false;
    L.pri = priority; L.t = 0; L.dur = Math.max(0.02, dur); L.max = intensity; L.dist = distance;
    L.color.set(color); L.flicker = priority >= LIGHT_PRI.explosion ? 1 : 0;
    L.x = pos.x; L.y = pos.y; L.z = pos.z;
    return true;
  }
  // Public: sustained glow (call every frame while it should be lit, e.g. the nearest burning car).
  // Only shows when no flash is active. glowLight(pos, color, intensity, distance)
  glowLight(pos, color = 0xff8a3a, intensity = 40, distance = 30) {
    if (!pos) return;
    if (!this._glow || intensity > this._glow.i) this._glow = { x: pos.x, y: pos.y, z: pos.z, c: color, i: intensity, d: distance };
  }
  _updateLight(dt) {
    const light = this.fxLight, L = this._fl;
    if (!light) return;
    if (L.dur > 0 && L.t < L.dur) {
      let f = Math.max(0, 1 - L.t / L.dur);
      L.t += dt;
      if (L.flicker) f = f * f * (0.85 + Math.random() * 0.3);
      light.position.set(L.x, L.y, L.z);
      light.color.copy(L.color);
      light.distance = L.dist;
      light.intensity = L.max * f;
      this._glowPrev = 0;
      if (L.t >= L.dur) { L.pri = 0; L.dur = 0; }
    } else if (this._glow) {
      const g = this._glow;
      light.position.set(g.x, g.y, g.z);
      light.color.set(g.c);
      light.distance = g.d;
      this._glowPrev = damp(this._glowPrev, g.i, 12, dt);
      light.intensity = this._glowPrev;
    } else if (light.intensity !== 0) {
      this._glowPrev = damp(this._glowPrev, 0, 6, dt);
      light.intensity = this._glowPrev < 0.05 ? 0 : this._glowPrev;
    }
    this._glow = null;
  }

  _buildGuns() {
    const G = this.G, P = G.player;
    this.gunMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.35 });
    this.guns = {};
    const hand = P?.weaponHand || null;
    this._gunParent = hand;
    if (!hand && P?.object) {
      this._fallbackSocket = new THREE.Object3D();
      this._fallbackSocket.position.set(-0.28, 1.15, 0.32);
      P.object.add(this._fallbackSocket);
    }
    const parent = hand || this._fallbackSocket;
    for (const id of ['pistol', 'smg', 'shotgun', 'rifle', 'grenade']) {
      const { parts, muzzle, eject } = buildGunParts(id);
      const mesh = new THREE.Mesh(parts.build(), this.gunMat);
      mesh.castShadow = true; mesh.visible = false; mesh.name = 'gun-' + id;
      const mz = new THREE.Object3D(); mz.position.set(muzzle[0], muzzle[1], muzzle[2]); mesh.add(mz);
      const ej = new THREE.Object3D(); ej.position.set(eject[0], eject[1], eject[2]); mesh.add(ej);
      parent?.add(mesh);
      this.guns[id] = { mesh, muzzle: mz, eject: ej };
    }
  }

  _buildPickupVisuals() {
    this.pickupMeshes = {};
    for (const kind of Object.keys(PICKUP_KINDS)) {
      const def = PICKUP_KINDS[kind];
      const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.3, emissive: def.color, emissiveIntensity: 0.22 });
      const mesh = new THREE.InstancedMesh(buildPickupGeo(kind), mat, 40);
      mesh.castShadow = true;
      this._initInst(mesh, 0);
      this.pickupMeshes[kind] = mesh;
    }
    const bg = new THREE.CylinderGeometry(0.1, 0.2, 6, 10, 1, true); bg.translate(0, 3, 0);
    this.beamMat = new THREE.MeshBasicMaterial({ map: this.tex.beam, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
    this.beamMesh = new THREE.InstancedMesh(bg, this.beamMat, 160);
    this._initInst(this.beamMesh, 25);
    const gg = new THREE.PlaneGeometry(1.3, 1.3); gg.rotateX(-Math.PI / 2);
    this.glowMat = new THREE.MeshBasicMaterial({ map: this.tex.ring, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
    this.glowMesh = new THREE.InstancedMesh(gg, this.glowMat, 160);
    this._initInst(this.glowMesh, 24);
    for (const m of [this.beamMesh, this.glowMesh]) m.setColorAt(0, _c1.set(0xffffff));
  }

  // ------------------------------------------------------------ combat UI overlay (DOM, owned by combat)
  // weapon wheel, soft-lock marker and directional damage arcs
  _buildUI() {
    if (typeof document === 'undefined' || !document.body) return;
    const css = `
#cb-ui{position:fixed;inset:0;pointer-events:none;z-index:6;font-family:'Barlow Condensed',Barlow,sans-serif}
#cb-lock{position:absolute;left:0;top:0;width:34px;height:34px;margin:-17px 0 0 -17px;opacity:0;transition:opacity .12s}
#cb-lock.on{opacity:1}
#cb-lock i{position:absolute;width:9px;height:9px;border:2px solid #ff3b4e;filter:drop-shadow(0 0 2px #000)}
#cb-lock i:nth-child(1){left:0;top:0;border-right:0;border-bottom:0}#cb-lock i:nth-child(2){right:0;top:0;border-left:0;border-bottom:0}
#cb-lock i:nth-child(3){left:0;bottom:0;border-right:0;border-top:0}#cb-lock i:nth-child(4){right:0;bottom:0;border-left:0;border-top:0}
#cb-lock.soft i{border-color:#fff}
#cb-dmg{position:absolute;left:50%;top:50%;width:0;height:0}
#cb-dmg svg{position:absolute;left:-150px;top:-150px;width:300px;height:300px;opacity:0;overflow:visible}
#cb-wheel{position:absolute;left:50%;top:50%;width:420px;height:420px;margin:-210px 0 0 -210px;opacity:0;transform:scale(.86);transition:opacity .12s,transform .12s}
#cb-wheel.on{opacity:1;transform:none}
#cb-wheel .bg{position:absolute;inset:0;border-radius:50%;background:radial-gradient(circle,#0000 0 27%,#120a1ecc 28% 66%,#120a1e00 67%);box-shadow:0 0 0 2px #ffffff14 inset}
#cb-wheel .it{position:absolute;left:50%;top:50%;width:116px;height:76px;margin:-38px 0 0 -58px;text-align:center;color:#fff;opacity:.88;transition:transform .1s,opacity .1s;text-shadow:0 2px 0 #000a}
#cb-wheel .it .n{font:700 13px 'Barlow Condensed',sans-serif;color:#ffffff99;letter-spacing:.08em}
#cb-wheel .it .g{height:30px;display:flex;align-items:center;justify-content:center}
#cb-wheel .it .g svg{height:28px;width:84px;fill:#fff}
#cb-wheel .it .a{font:600 14px 'Barlow Condensed',sans-serif;color:#ffffffcc}
#cb-wheel .it.off{opacity:.25}
#cb-wheel .it.cur .a{color:var(--cyan,#2de2e6)}
#cb-wheel .it.sel{opacity:1}
#cb-wheel .it.sel .g svg{fill:var(--pink,#ff3d8b);filter:drop-shadow(0 0 6px #ff3d8b88)}
#cb-wheel .hl{position:absolute;left:50%;top:50%;width:0;height:0}
#cb-wheel .hl b{position:absolute;left:-60px;top:-208px;width:120px;height:120px;border-radius:50% 50% 0 0;background:radial-gradient(ellipse at 50% 100%,#ff3d8b00 0 40%,#ff3d8b40 75%,#ff3d8b00 76%);opacity:0;transition:opacity .1s}
#cb-wheel .hl.on b{opacity:1}
#cb-wheel .c{position:absolute;left:50%;top:50%;width:170px;margin-left:-85px;transform:translateY(-50%);text-align:center;color:#fff}
#cb-wheel .c .t{font:400 24px Anton,Impact,sans-serif;letter-spacing:.03em;text-shadow:0 3px 0 #7a1240}
#cb-wheel .c .s{font:600 15px 'Barlow Condensed',sans-serif;color:#ffffffaa}
`;
    const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
    const root = document.createElement('div'); root.id = 'cb-ui';
    root.innerHTML = `<div id="cb-lock"><i></i><i></i><i></i><i></i></div><div id="cb-dmg"></div><div id="cb-wheel"><div class="bg"></div><div class="hl"><b></b></div><div class="c"><div class="t"></div><div class="s"></div></div></div>`;
    document.body.appendChild(root);
    this.ui = { root, lock: root.querySelector('#cb-lock'), dmg: root.querySelector('#cb-dmg'), wheel: root.querySelector('#cb-wheel') };
    // damage arcs pool
    this._dmgArcs = [];
    const NS = 'http://www.w3.org/2000/svg';
    for (let i = 0; i < 6; i++) {
      const svg = document.createElementNS(NS, 'svg');
      svg.setAttribute('viewBox', '-150 -150 300 300');
      const gid = 'cbg' + i;
      svg.innerHTML = `<defs><linearGradient id="${gid}" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#ff1e2e" stop-opacity="0"/><stop offset="1" stop-color="#ff2a3a" stop-opacity="0.95"/></linearGradient></defs>` +
        `<path d="M -52 -116 A 127 127 0 0 1 52 -116 L 40 -92 A 100 100 0 0 0 -40 -92 Z" fill="url(#${gid})"/>` +
        `<path d="M -50 -118 A 129 129 0 0 1 50 -118" fill="none" stroke="#ff5a5a" stroke-width="3" stroke-linecap="round"/>`;
      this.ui.dmg.appendChild(svg);
      this._dmgArcs.push({ el: svg, t: 9, life: 1.3, x: 0, z: 0, k: 1 });
    }
    // weapon wheel items (fixed slots)
    const glyph = {
      fist: '<path d="M28 10h24c4 0 6 3 6 6v4h4c3 0 5 2 5 5v6c0 5-4 9-9 9H34c-5 0-8-4-8-8V14c0-2 1-4 2-4z"/>',
      pistol: '<path d="M8 8h56v8H40l-4 4h-6l-4 16H14l4-16h-6z"/>',
      smg: '<path d="M4 8h66v8H52v4h-8l-2 14h-8l2-14h-6l-6 8h-8l4-10H4z"/>',
      shotgun: '<path d="M2 9h74v6H36l-8 4H18l-6 10H4l6-12H2z"/>',
      rifle: '<path d="M0 9h20l4-3h30v3h22v5H54v4h-8l-2 12h-7l2-12h-6l-8 6H12l6-6H0z"/>',
      grenade: '<path d="M33 6h10v5h4l3-4 4 3-4 5c3 3 5 7 5 11 0 9-7 14-15 14s-15-5-15-14c0-6 4-11 8-14z"/>',
    };
    this._wheelItems = ORDER.map((id, i) => {
      const el = document.createElement('div');
      el.className = 'it';
      const a = (i / ORDER.length) * TAU, R = 142;
      el.style.transform = `translate(${Math.sin(a) * R}px, ${-Math.cos(a) * R}px)`;
      el.innerHTML = `<div class="n">${SLOT_KEYS[i]}</div><div class="g"><svg viewBox="0 0 80 40">${glyph[id] || ''}</svg></div><div class="a"></div>`;
      this.ui.wheel.appendChild(el);
      return { id, el, a: el.querySelector('.a'), base: el.style.transform };
    });
    this._wheel = { open: false, holdQ: -1, holdPad: -1, cx: 0, cy: 0, sel: -1 };
    this.G.events.on('player:hit', (e) => this._onPlayerHit(e));
    this.G.events.on('phase', () => { if (this._wheel?.open) this._closeWheel(false); });
  }

  _onPlayerHit(e) {
    if (!this._dmgArcs || !e || !Number.isFinite(e.fromX)) return;
    if (typeof this.G.hud?.damageIndicator === 'function') { this.G.hud.damageIndicator(e.fromX, e.fromZ, e.amount); return; }
    const P = this.G.player;
    if (P && Math.hypot(e.fromX - P.position.x, e.fromZ - P.position.z) < 0.6) return; // own position: no direction
    // reuse an arc already pointing roughly the same way, else the oldest
    let best = null;
    for (const a of this._dmgArcs) {
      if (a.t < a.life && Math.hypot(a.x - e.fromX, a.z - e.fromZ) < 3) { best = a; break; }
    }
    if (!best) best = this._dmgArcs.reduce((m, a) => (a.t > m.t ? a : m));
    best.t = 0; best.x = e.fromX; best.z = e.fromZ;
    best.k = clamp(0.55 + (e.amount || 10) / 40, 0.55, 1);
    best.life = e.type === 'explosion' ? 1.8 : 1.3;
  }

  _updateUI(dt) {
    if (!this.ui) return;
    const G = this.G, P = G.player;
    // damage arcs: point toward the source relative to the camera, follow camera turns
    if (this._dmgArcs) {
      let camH = null;
      for (const a of this._dmgArcs) {
        if (a.t >= a.life) { if (a.shown) { a.el.style.opacity = '0'; a.shown = false; } continue; }
        a.t += dt;
        if (camH === null) { G.camera.getWorldDirection(_v5); camH = Math.atan2(_v5.x, _v5.z); }
        const src = Math.atan2(a.x - (P?.position.x || 0), a.z - (P?.position.z || 0));
        const rel = wrapAngle(src - camH); // + = to the left
        const f = a.t < 0.08 ? a.t / 0.08 : Math.max(0, 1 - (a.t - 0.08) / (a.life - 0.08));
        a.el.style.opacity = (f * a.k).toFixed(3);
        a.el.style.transform = `rotate(${(-rel * 180 / Math.PI).toFixed(1)}deg) scale(${(1 + 0.08 * (1 - f)).toFixed(3)})`;
        a.shown = true;
      }
    }
    // lock marker
    const lk = this.ui.lock;
    const t = this.lockTarget;
    if (t && t.alive !== false && t.position && G.state.phase === 'playing') {
      _v5.set(t.position.x, (t.position.y || 0) + (t.height || 1.8) * 0.62, t.position.z).project(G.camera);
      if (_v5.z < 1 && Math.abs(_v5.x) < 1.1 && Math.abs(_v5.y) < 1.1) {
        const w = innerWidth, h = innerHeight;
        lk.style.transform = `translate(${((_v5.x + 1) * 0.5 * w).toFixed(1)}px, ${((1 - _v5.y) * 0.5 * h).toFixed(1)}px) rotate(${this._lockSnapT > 0 ? (this._lockSnapT * 400).toFixed(0) : 0}deg)`;
        if (!this._lockShown) { lk.classList.add('on'); this._lockShown = true; }
        lk.classList.toggle('soft', !this._lockHostile);
      } else if (this._lockShown) { lk.classList.remove('on'); this._lockShown = false; }
    } else if (this._lockShown) { lk.classList.remove('on'); this._lockShown = false; }
  }

  // ------------------------------------------------------------ weapon wheel + fixed slots
  slotOf(id) { const i = ORDER.indexOf(id); return i >= 0 ? i + 1 : 0; }
  _selectSlot(slot) {
    const id = ORDER[slot - 1];
    if (!id) return;
    if (this.weapons[id]) { if (id !== this.current) this.select(id); else this.G.events.emit('weapon:changed', { id }); }
    else if (this.G.time.t - (this._slotDenyT || 0) > 0.6) {
      this._slotDenyT = this.G.time.t;
      this.G.audio?.play?.('empty', { volume: 0.5 });
      this.G.hud?.notify?.(`No tienes: ${WEAPONS[id]?.name || id}`, 1400);
    }
  }
  _updateWeaponInput(dt) {
    const G = this.G, inp = G.input, W = this._wheel;
    // fixed slots: 1 fist, 2 pistol, 3 smg, 4 shotgun, 5 rifle, 6 grenade
    const slot = inp.weaponSlot?.() || 0;
    if (slot && !W?.open) this._selectSlot(slot);
    if (!W) { if (inp.action('weaponNext')) this.cycle(1); if (inp.action('weaponPrev')) this.cycle(-1); return; }
    const qDown = inp.down?.('KeyQ'), padDown = !!inp._padBtn?.(4);
    // tap Q / LB = previous weapon, hold = wheel; Tab hold = wheel; wheel/brackets/RB = instant cycle
    if (inp.action('weaponNext')) this.cycle(1);
    if (inp.action('weaponPrev') && !inp.pressed?.('KeyQ') && !inp.padPressed?.has?.(4)) this.cycle(-1);
    // hold times are measured in real time (independent of sim sub-steps / slow motion); a hold also
    // needs a few rendered frames so a quick tap on a slow machine never opens the wheel
    const now = (typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000;
    const rf = G.renderer?.info?.render?.frame ?? 0;   // changes once per rendered frame (may jump by >1)
    if (rf !== this._rfSeen) { this._rfSeen = rf; this._rfCount = (this._rfCount || 0) + 1; }
    const frame = this._rfCount || 0;
    if (inp.pressed?.('KeyQ')) { W.holdQ = now; W.holdQf = frame; }
    if (inp.padPressed?.has?.(4)) { W.holdPad = now; W.holdPadf = frame; }
    const isHold = (t0, f0) => now - t0 >= 0.25 && frame - f0 >= 3;
    let qHeld = false, padHeld = false;
    if (W.holdQ >= 0) {
      if (qDown) qHeld = isHold(W.holdQ, W.holdQf);
      else { if (!W.open) this.cycle(-1); W.holdQ = -1; }
    }
    if (W.holdPad >= 0) {
      if (padDown) padHeld = isHold(W.holdPad, W.holdPadf);
      else { if (!W.open) this.cycle(-1); W.holdPad = -1; }
    }
    const want = !!inp.down?.('Tab') || qHeld || padHeld;
    if (want && !W.open && this.ownedList().length > 1) this._openWheel();
    else if (!want && W.open) this._closeWheel(true);
    if (W.open) this._updateWheel(dt);
  }
  _openWheel() {
    const W = this._wheel;
    W.open = true; W.cx = 0; W.cy = 0; W.sel = ORDER.indexOf(this.current);
    this.wheelOpen = true;
    this.G.time.scale = 0.3;           // main loop may honour this for slow motion
    this.ui?.wheel.classList.add('on');
    this.G.audio?.play?.('tick', { volume: 0.5, pitch: 0.8 });
    this.G.events.emit('weapon:wheel', { open: true });
    this._refreshWheel();
  }
  _closeWheel(apply) {
    const W = this._wheel;
    W.open = false; this.wheelOpen = false;
    if (this.G.time.scale !== undefined) this.G.time.scale = 1;
    this.ui?.wheel.classList.remove('on');
    if (apply && W.sel >= 0) { const id = ORDER[W.sel]; if (this.weapons[id] && id !== this.current) this.select(id); }
    this.G.events.emit('weapon:wheel', { open: false });
  }
  _updateWheel(dt) {
    const G = this.G, inp = G.input, W = this._wheel;
    const m = inp.mouse;
    if (m) { W.cx += m.dx || 0; W.cy += m.dy || 0; m.dx = 0; m.dy = 0; }   // swallow look while the wheel is open
    if (inp.pad) {
      const ax = inp.pad.axes || [];
      const rx = ax[2] || 0, ry = ax[3] || 0, lx = ax[0] || 0, ly = ax[1] || 0;
      if (Math.hypot(rx, ry) > 0.5) { W.cx = rx * 100; W.cy = ry * 100; }
      else if (Math.hypot(lx, ly) > 0.5) { W.cx = lx * 100; W.cy = ly * 100; }
    }
    // keyboard: WASD/arrow direction also points
    const L = Math.hypot(W.cx, W.cy);
    if (L > 120) { W.cx *= 120 / L; W.cy *= 120 / L; }
    if (L > 28) {
      let a = Math.atan2(W.cx, -W.cy); if (a < 0) a += TAU;
      const n = ORDER.length, i = Math.round(a / (TAU / n)) % n;
      if (i !== W.sel) { W.sel = i; G.audio?.play?.('tick', { volume: 0.35, pitch: 1.3 }); }
    }
    this._refreshWheel();
  }
  _refreshWheel() {
    if (!this._wheelItems) return;
    const W = this._wheel;
    for (let i = 0; i < this._wheelItems.length; i++) {
      const it = this._wheelItems[i], w = this.weapons[it.id], def = WEAPONS[it.id];
      const own = !!w;
      it.el.classList.toggle('off', !own);
      it.el.classList.toggle('cur', it.id === this.current);
      it.el.classList.toggle('sel', i === W.sel);
      it.el.style.transform = it.base + (i === W.sel ? ' scale(1.16)' : '');
      it.a.textContent = !own ? '' : it.id === 'fist' ? '∞' : it.id === 'grenade' ? `x${w.clip}` : `${w.clip} / ${w.ammo}`;
    }
    const hl = this.ui.wheel.querySelector('.hl');
    if (W.sel >= 0) { hl.classList.add('on'); hl.style.transform = `rotate(${(W.sel * 360 / ORDER.length).toFixed(0)}deg)`; }
    const id = ORDER[W.sel] || this.current;
    this.ui.wheel.querySelector('.t').textContent = (WEAPONS[id]?.name || '').toUpperCase();
    this.ui.wheel.querySelector('.s').textContent = this.weapons[id] ? (id === 'fist' ? 'Cuerpo a cuerpo' : id === 'grenade' ? 'Arrojadiza' : `Munición ${this.totalAmmo(id)}`) : 'No disponible';
  }

  // ------------------------------------------------------------ aim assist (soft lock)
  _assistWanted(n) {
    if (!n || n.alive === false || !n.position || n.inVehicle) return false;
    if (n.object && n.object.visible === false) return false;
    if (n.hostile || n.weaponOut || n.missionTarget || n.kind === 'gang') return true;
    if (n.kind === 'cop' && (this.G.police?.wanted || 0) > 0) return true;
    return false;
  }
  _chest(n, out) { return out.set(n.position.x, (n.position.y || 0) + (n.height || 1.8) * 0.62, n.position.z); }
  _losTo(from, to) {
    const W = this.G.world;
    if (!W?.raycast) return true;
    _v6.subVectors(to, from); const L = _v6.length(); if (L < 0.5) return true;
    _v6.divideScalar(L);
    const r = W.raycast(from, _v6, L);
    return !(r && r.dist < L - 0.5);
  }
  _findAssistTarget(maxAngle, range) {
    const G = this.G, peds = G.npcs?.list, cam = G.camera;
    if (!peds || !cam) return null;
    cam.getWorldDirection(_v4);
    const C = cam.position, cosMax = Math.cos(maxAngle);
    let best = null, bs = 1e9;
    for (let i = 0; i < peds.length; i++) {
      const n = peds[i];
      if (!this._assistWanted(n)) continue;
      this._chest(n, _v3);
      const dx = _v3.x - C.x, dy = _v3.y - C.y, dz = _v3.z - C.z, d = Math.hypot(dx, dy, dz);
      if (d > range || d < 0.5) continue;
      const c = (dx * _v4.x + dy * _v4.y + dz * _v4.z) / d;
      if (c < cosMax) continue;
      const ang = Math.acos(Math.min(1, c));
      const score = ang + d * 0.0025 - (n.hostile ? 0.02 : 0);
      if (score >= bs) continue;
      if (!this._losTo(C, _v3)) continue;
      bs = score; best = n;
    }
    return best;
  }
  // rotate the camera rig a fraction k of the way toward world point T.
  // The wanted yaw/pitch are absolute (from the lens to T, in the rig's convention: pitch > 0 looks
  // down), never measured from the rendered view: on foot the rendered view is tilted toward Daniel /
  // over his shoulder when squeezed, and using it as the reference made the lock fling the pitch.
  _steerCamera(T, k) {
    const G = this.G, rig = G.cameraRig, cam = G.camera;
    const C = cam.position;
    const dx = T.x - C.x, dy = T.y - C.y, dz = T.z - C.z, d = Math.hypot(dx, dy, dz) || 1;
    const wantYaw = Math.atan2(dx, dz);
    const wantPitch = clamp(-Math.asin(clamp(dy / d, -1, 1)), -0.6, 0.9);
    const eyaw = wrapAngle(wantYaw - (rig.yaw || 0)), ep = wantPitch - (rig.pitch || 0);
    rig.yaw = wrapAngle((rig.yaw || 0) + eyaw * k);
    rig.pitch = clamp((rig.pitch || 0) + ep * k, -0.75, 1.15);
    return Math.hypot(eyaw, ep);
  }
  _updateAimAssist(dt, onFoot, aimHeld) {
    const G = this.G, inp = G.input, rig = G.cameraRig;
    const enabled = G.settings?.aimAssist !== false;
    const gun = this.current !== 'fist' && this.current !== 'grenade';
    if (!enabled || !onFoot || !gun || !aimHeld || !rig || !G.camera) { this.lockTarget = null; this._lockSnapT = 0; this._lockWasOff = true; return; }
    const pad = !!inp.pad && ((inp.pad.buttons?.[6]?.value || 0) > 0.2);
    // fresh press of aim: snap to the best target near the crosshair
    if (this._lockWasOff) {
      const t = this._findAssistTarget((pad ? 18 : 13) * Math.PI / 180, 60);
      this.lockTarget = t; this._lockSnapT = t ? 0.2 : 0; this._lockLosT = 0.25;
    }
    this._lockWasOff = false;
    let t = this.lockTarget;
    if (t && (t.alive === false || !t.position || t.inVehicle)) {
      // target down: gamepad players get the next one automatically
      t = this.lockTarget = pad ? this._findAssistTarget(14 * Math.PI / 180, 60) : null;
      if (t) this._lockSnapT = 0.15;
    }
    if (!t) { this._lockHostile = false; return; }
    this._lockHostile = this._assistWanted(t);
    this._chest(t, _v5);
    // re-check line of sight now and then
    this._lockLosT -= dt;
    if (this._lockLosT <= 0) { this._lockLosT = 0.25; if (!this._losTo(G.camera.position, _v5)) { this.lockTarget = null; return; } }
    const C = G.camera.position;
    G.camera.getWorldDirection(_v4);
    const d = Math.hypot(_v5.x - C.x, _v5.y - C.y, _v5.z - C.z) || 1;
    const err = Math.acos(clamp(((_v5.x - C.x) * _v4.x + (_v5.y - C.y) * _v4.y + (_v5.z - C.z) * _v4.z) / d, -1, 1));
    if (this._lockSnapT > 0) {
      this._lockSnapT -= dt;
      this._steerCamera(_v5, 1 - Math.exp(-dt * 24));
    } else {
      // dropped the lock by aiming well away from it
      if (err > 18 * Math.PI / 180) { this.lockTarget = null; return; }
      // friction: slower look while the crosshair sits on the target (mouse), adhesion (pad)
      const radius = Math.atan2((t.radius || 0.4) * 2.2, d);
      if (err < radius * 1.6) {
        const m = inp.mouse; if (m) { m.dx *= 0.5; m.dy *= 0.5; }
      }
      if (pad && err < 8 * Math.PI / 180) this._steerCamera(_v5, 1 - Math.exp(-dt * 3.5));
    }
  }

  // ------------------------------------------------------------ public weapon API
  has(id) { return !!this.weapons[id]; }
  ownedList() { return ORDER.filter((id) => this.weapons[id]); }
  weaponName(id) { return WEAPONS[id]?.name || id; }

  give(id, ammo = 0) {
    const def = WEAPONS[id];
    if (!def) return false;
    if (id === 'fist') { this.weapons.fist = this.weapons.fist || { ammo: 0, clip: 0 }; return true; }
    ammo = Math.max(0, Math.floor(ammo || 0));
    let w = this.weapons[id];
    const isNew = !w;
    if (!w) w = this.weapons[id] = { ammo: 0, clip: 0 };
    if (id === 'grenade') w.clip = Math.min(def.max, w.clip + Math.max(1, ammo));
    else if (isNew) { const c = Math.min(def.mag, ammo); w.clip = c; w.ammo = Math.min(def.max, ammo - c); }
    else w.ammo = Math.min(def.max, w.ammo + ammo);
    if (isNew) this.G.events.emit('weapon:new', { id });
    return true;
  }
  removeWeapon(id) {
    if (id === 'fist' || !this.weapons[id]) return;
    delete this.weapons[id];
    if (this.current === id) this.select('fist', true);
  }
  clearWeapons() { this.weapons = { fist: { ammo: 0, clip: 0 } }; this.select('fist', true); }
  totalAmmo(id) { const w = this.weapons[id]; return w ? (w.clip || 0) + (w.ammo || 0) : 0; }

  select(id, silent = false) {
    if (!this.weapons[id] || id === this.current) return false;
    this._cancelReload();
    this._recoilPend = 0;
    this.current = id;
    this._drawT = id === 'fist' ? 0 : 0.28;
    this._bloom = Math.max(this._bloom, 0.02);
    if (!silent) this.G.audio?.play?.('tick', { volume: 0.6 });
    this.G.events.emit('weapon:changed', { id });
    return true;
  }
  cycle(dir) {
    const list = this.ownedList();
    if (list.length < 2) return;
    const i = Math.max(0, list.indexOf(this.current));
    this.select(list[(i + dir + list.length) % list.length]);
  }

  reload() { return this._startReload(this._activeGunId()); }
  _activeGunId() {
    if (this.G.player?.vehicle) return this._driveByWeapon();
    const c = this.current;
    return c !== 'fist' && c !== 'grenade' ? c : null;
  }
  _startReload(id) {
    if (!id || this.reloading) return false;
    const def = WEAPONS[id], w = this.weapons[id];
    if (!def?.mag || !w || w.clip >= def.mag || w.ammo <= 0) return false;
    this.reloading = true; this._reloadId = id; this._reloadDur = def.reload; this._reloadT = def.reload;
    this._autoReloadT = -1;
    const P = this.G.player;
    this.G.audio?.play?.('reload', { position: P?.position });
    if (P && !P.vehicle) P.playAnim?.('reload');
    this.G.events.emit('weapon:reload', { id });
    return true;
  }
  _finishReload() {
    const id = this._reloadId, def = WEAPONS[id], w = this.weapons[id];
    this.reloading = false; this._reloadId = null;
    if (!def || !w) return;
    const n = Math.min(def.mag - w.clip, w.ammo);
    w.clip += n; w.ammo -= n;
  }
  _cancelReload() { this.reloading = false; this._reloadId = null; this._autoReloadT = -1; }

  // ------------------------------------------------------------ update
  update(dt) {
    if (!this._ready) return;
    const G = this.G;
    const playing = G.state.phase === 'playing';
    if (!this._relocated && G.missions?.markers?.length) { this._relocated = true; this._relocateFixedPickups(); }
    this._updateFx(dt);
    if (playing) this._updateControls(dt);
    else {
      if (this._wheel?.open) this._closeWheel(false);
      this.lockTarget = null; this._lockWasOff = true;
      if (G.state.phase === 'cutscene' || G.state.phase === 'dead' || G.state.phase === 'busted') {
        if (G.player?.isAiming) G.player.setAiming?.(false);
        this.aimTarget = null;
      }
    }
    // grenade trajectory preview while aiming a grenade
    const P = G.player;
    const wantPreview = playing && P && P.alive !== false && !P.vehicle && !P.swimming && this.current === 'grenade' &&
      !!G.input?.held?.('aim') && (this.weapons.grenade?.clip || 0) > 0 && this._throwT < 0 && !G.hud?.shopOpen && !this._wheel?.open;
    if (wantPreview) this._updatePreview(); else if (this._previewOn) this._hidePreview();
    this._updateGunVisual(dt);
    this._updatePickups(dt, playing);
    this._updateFxPost(dt);
    this._updateUI(dt);
  }

  _updateControls(dt) {
    const G = this.G, inp = G.input, P = G.player;
    if (!inp || !P) return;
    if (G.hud?.shopOpen) { this.aimTarget = null; this.lockTarget = null; if (this._wheel?.open) this._closeWheel(false); return; }
    const alive = P.alive !== false;
    const inCar = !!P.vehicle;

    // ---- weapon switching (fixed digit slots, tap/hold wheel)
    // in an aircraft Q / E are the pedals: no weapon switching, wheel or drive-by
    if (alive && !P.vehicle?.air) this._updateWeaponInput(dt);
    else if (this._wheel?.open) this._closeWheel(false);

    // ---- timers
    this._cool -= dt; this._drawT -= dt; this._buf -= dt; this._emptyT -= dt; this._hipT -= dt;
    if (this._meleeTarget) this._updateMeleeAssist(dt);
    if (this._punchWait > 0) { this._punchWait -= dt; if (this._punchWait <= 0 && this.current === 'fist' && !P.vehicle) this._melee(P.heading || 0, 0); }
    if (this.reloading) { this._reloadT -= dt; if (this._reloadT <= 0) this._finishReload(); }
    if (this._autoReloadT >= 0) { this._autoReloadT -= dt; if (this._autoReloadT < 0) this._startReload(this._activeGunId()); }
    if (inp.action('reload')) this._startReload(this._activeGunId());
    if (this._throwT >= 0) { this._throwT -= dt; if (this._throwT < 0) this._releaseGrenade(); }

    // ---- aim control (combat drives player aiming so hip-fire turns Daniel toward the crosshair)
    const onFoot = alive && !inCar && (P.state === undefined || P.state === 'foot') && !P.swimming;
    const aimHeld = inp.held('aim');
    const wantAim = onFoot && (aimHeld || (this._hipT > 0 && this.current !== 'fist'));
    if (P.setAiming && P.isAiming !== wantAim) P.setAiming(wantAim);
    else if (P.setAiming && !P._aimCtl) P.setAiming(wantAim);

    // ---- spread + recoil recovery + soft lock
    this._updateSpread(dt, onFoot, inCar);
    this._updateRecoil(dt, onFoot);
    this._updateAimAssist(dt, onFoot && !this._wheel?.open, aimHeld);

    // ---- crosshair target (cheap trace, every other frame)
    if (onFoot && (P.isAiming || aimHeld) && this.current !== 'fist' && (++this._aimFrame & 1)) {
      const ray = G.cameraRig?.getAimRay?.();
      const def = WEAPONS[this.current];
      if (ray) {
        const h = this._trace(ray.origin, ray.dir, def?.range || 60, 'player', null, this._hit);
        const ped = h && h.type === 'ped' ? h.target : null;
        this.aimTarget = ped;
        this.aimingAtEnemy = !!ped && (ped.kind === 'gang' || ped.kind === 'cop' || ped.hostile);
      }
    } else if (!onFoot || !(P.isAiming || aimHeld)) { this.aimTarget = null; this.aimingAtEnemy = false; }

    if (!alive) return;
    if (this._wheel?.open) { this._buf = 0; this._heldT = 0; return; }   // no firing while choosing a weapon
    const fireP = inp.action('fire'), fireH = inp.held('fire');
    if (fireP) this._buf = 0.2;
    if (fireH) this._heldT += dt; else this._heldT = 0;

    if (inCar) { if (!P.vehicle.air) this._driveBy(dt, fireH); return; }
    if (!onFoot) return;
    const cur = this.current;
    if (cur === 'fist') {
      if (fireP) this._punch();
      return;
    }
    if (cur === 'grenade') {
      if ((fireP || this._buf > 0) && this._cool <= 0 && this._throwT < 0) this._throwStart();
      return;
    }
    const def = WEAPONS[cur];
    const want = def.auto ? (fireH || this._buf > 0) : (this._buf > 0 || (fireH && this._heldT > 0.32));
    if (!want) { if (this._cool < 0) this._cool = 0; return; }
    let n = 0;
    while (this._cool <= 0 && n < 3) {
      if (!this._fireGun(cur, false)) break;
      this._buf = 0; n++;
      this._cool += def.auto || !fireH || this._heldT < 0.32 ? def.rate : def.rate * 1.7;
      if (!def.auto) break;
    }
  }

  _updateRecoil(dt, onFoot) {
    const G = this.G, cam = G.cameraRig;
    if (!(this._recoilPend > 0) || !cam) return;
    if (!onFoot) { this._recoilPend = 0; return; }
    // the player already pulling the mouse down counts as compensation
    const m = G.input?.mouse;
    if (m && m.dy) {
      let dy = m.dy * 0.0025 * (G.settings?.mouseSens || 1) * (G.settings?.invertY ? -1 : 1);
      if (dy > 0) this._recoilPend = Math.max(0, this._recoilPend - dy * 0.65);
    }
    if (G.time.t - (this._lastShotT || 0) < 0.1) return;   // still firing: let it climb
    const step = this._recoilPend * (1 - Math.exp(-dt * 10));
    cam.pitch = clamp((cam.pitch || 0) + step, -0.75, 1.15);
    this._recoilPend -= step;
    if (this._recoilPend < 1e-4) this._recoilPend = 0;
  }

  _updateSpread(dt, onFoot, inCar) {
    const P = this.G.player;
    const id = inCar ? this._driveByWeapon() : this.current;
    const def = WEAPONS[id];
    if (!def || !def.mag) { this.spreadAngle = 0; this.spread = damp(this.spread, 0, 12, dt); return; }
    this._bloom = Math.max(0, this._bloom - def.recover * dt);
    const v = P.velocity;
    const speed = inCar ? Math.abs(P.vehicle.speed || 0) : (v ? Math.hypot(v.x, v.z) : 0);
    const aiming = !!P.isAiming;
    let base = def.spread * (inCar ? 1.8 : aiming ? (speed < 0.6 ? 0.45 : 0.85) : 1.6);
    let move = def.moveSpread * clamp(speed / (inCar ? 25 : 6), 0, 1.3);
    if (!inCar && P.grounded === false) move += 0.03;
    if (this.reloading) move += 0.02;
    const a = Math.min(def.maxSpread, base + move + this._bloom);
    this.spreadAngle = a;
    this.spread = damp(this.spread, clamp(a / 0.075, 0, 1), 18, dt);
  }

  // ------------------------------------------------------------ firing
  _muzzleWorld(id, out) {
    const g = this.guns[id], P = this.G.player;
    if (g && g.mesh.parent && g.mesh.visible) {
      g.muzzle.updateWorldMatrix(true, false);
      return out.setFromMatrixPosition(g.muzzle.matrixWorld);
    }
    const h = P?.heading || 0;
    return out.set((P?.position.x || 0) + Math.sin(h) * 0.55 - Math.cos(h) * 0.2, (P?.position.y || 0) + 1.38, (P?.position.z || 0) + Math.cos(h) * 0.55 + Math.sin(h) * 0.2);
  }

  _fireGun(id, driveBy) {
    const G = this.G, P = G.player, def = WEAPONS[id], w = this.weapons[id];
    if (!def || !w) return false;
    if (this.reloading || this._drawT > 0) return false;
    if (driveBy && !P.vehicle) return false;
    if (w.clip <= 0) {
      if (w.ammo > 0) this._startReload(id);
      else if (this._emptyT <= 0) {
        this._emptyT = 0.35;
        G.audio?.play?.('empty', { position: P.position });
        if (G.time.t - this._lastSlotNote > 4) { this._lastSlotNote = G.time.t; G.hud?.help?.('Sin munición. Cambia de arma con la rueda o compra balas en la Armería Tornillo.', 2600); }
      }
      return false;
    }
    w.clip--;

    // ---- aim ray -> target point, then shoot from the muzzle toward it
    const cam = G.cameraRig;
    const ray = cam?.getAimRay?.();
    const origin = this._org, dir = this._dir;
    const ignore = driveBy ? P.vehicle : null;
    if (driveBy) {
      this._windowOrigin(P.vehicle, ray ? ray.dir : null, origin);
      const g = this.guns[id]; // the gun is up in his hand: the shot leaves from its muzzle
      if (P._drv?.gunOn && P._drv.v === P.vehicle && g?.mesh.parent) { g.muzzle.updateWorldMatrix(true, false); _v1.setFromMatrixPosition(g.muzzle.matrixWorld); if (_v1.distanceTo(P.vehicle.position) < 4) origin.copy(_v1); }
    }
    else this._muzzleWorld(id, origin);
    if (ray) {
      if (driveBy) {
        const along = _v1.subVectors(P.vehicle.position, ray.origin).dot(ray.dir);
        if (along > 0) ray.origin.addScaledVector(ray.dir, along);
      }
      const h = this._trace(ray.origin, ray.dir, def.range, 'player', ignore, this._hit);
      if (h) this._aimPt.copy(h.point); else this._aimPt.copy(ray.origin).addScaledVector(ray.dir, def.range);
      dir.subVectors(this._aimPt, origin);
      const L = dir.length();
      if (L < 0.4 || dir.dot(ray.dir) / Math.max(L, 1e-6) < 0.2) dir.copy(ray.dir); else dir.divideScalar(L);
    } else dir.set(Math.sin(P.heading || 0), 0, Math.cos(P.heading || 0));

    // ---- pellets
    const pellets = def.pellets || 1;
    const sp = this.spreadAngle || def.spread;
    let anyHit = false;
    for (let i = 0; i < pellets; i++) {
      const r = this.hitscan(origin, dir, def.range, def.damage, 'player', {
        spread: sp + (def.pelletSpread || 0), silent: true, ignore, weapon: id, headMul: def.headMul, vehicleMul: def.vehicleMul, falloff: def.falloff,
        tracer: pellets === 1 || i % 2 === 0, thin: pellets > 1, quietFx: pellets > 1 && i > 3,
      });
      if (r) anyHit = true;
    }
    void anyHit;

    // ---- feedback
    this._muzzleFlash(origin, dir, def.flash, true);
    G.audio?.play?.(def.sound, { position: origin });
    G.events.emit('shot', { position: origin.clone(), shooter: 'player', weapon: id });
    this._bloom += def.bloom * (P.isAiming ? 0.8 : 1);
    this._kick = 1;
    this._hipT = G.input?.held?.('aim') ? 0 : 0.9;
    if (cam && !driveBy) {
      const k = P.isAiming ? 0.75 : 1;
      const p0 = cam.pitch || 0;
      cam.pitch = clamp(p0 - def.recoil * k * (0.8 + Math.random() * 0.4), -0.75, 1.15);
      cam.yaw = (cam.yaw || 0) + (Math.random() - 0.5) * def.recoil * 0.7;
      // the whole climb springs back once the trigger is released (see _updateRecoil), so the view
      // returns to where the player put it; pulling the mouse down while firing counts as recovery
      this._recoilPend = clamp((this._recoilPend || 0) + Math.max(0, p0 - cam.pitch), 0, 0.35);
      this._lastShotT = G.time.t;
    }
    cam?.shake?.(def.shake * (driveBy ? 0.7 : 1), 0.12 + def.shake * 0.25);
    P.playAnim?.('shoot');
    if (def.casing && !driveBy) this._ejectCasing(id);
    this._reportShooting(origin);
    if (w.clip <= 0 && w.ammo > 0) this._autoReloadT = 0.3;
    return true;
  }

  _reportShooting(pos) {
    const G = this.G;
    if (G.time.t - this._crimeT < 1.0) return;
    let near = false;
    const peds = G.npcs?.list;
    if (peds) for (let i = 0; i < peds.length; i++) {
      const n = peds[i]; if (!n || n.alive === false || !n.position) continue;
      const lim = n.kind === 'cop' ? 70 : 40;
      if (Math.abs((n.position.y || 0) - pos.y) > 40) continue; // rooms and the street do not hear each other
      const dx = n.position.x - pos.x, dz = n.position.z - pos.z;
      if (dx * dx + dz * dz < lim * lim) { near = true; break; }
    }
    if (!near) {
      const units = G.police?.units;
      if (units && !G.world?.space) for (const u of units) {
        // police units are plain {x, z, kind} records (radar blips); accept objects too
        const px = u?.x ?? u?.position?.x ?? u?.object?.position?.x, pz = u?.z ?? u?.position?.z ?? u?.object?.position?.z;
        if (!Number.isFinite(px) || !Number.isFinite(pz)) continue;
        const lim = u.kind === 'heli' || u.type === 'heli' ? 120 : 80;
        if (Math.hypot(px - pos.x, pz - pos.z) < lim) { near = true; break; }
      }
    }
    if (!near) return;
    this._crimeT = G.time.t;
    G.events.emit('crime', { type: 'shooting', position: pos.clone(), severity: 0.5 });
  }

  _driveByWeapon() {
    const c = this.current;
    if (DRIVE_BY[c] && this.weapons[c]) return c;
    if (this.weapons.smg && this.totalAmmo('smg') > 0) return 'smg';
    if (this.weapons.pistol) return 'pistol';
    if (this.weapons.smg) return 'smg';
    return null;
  }
  _windowOrigin(v, aimDir, out) {
    const h = v.heading || 0;
    const fx = Math.sin(h), fz = Math.cos(h), rx = -Math.cos(h), rz = Math.sin(h); // right = forward x up
    let side = -1; // driver side (left)
    if (aimDir) { const d = aimDir.x * rx + aimDir.z * rz; if (Math.abs(d) > 0.25) side = d > 0 ? 1 : -1; else side = -1; }
    const hw = (v.width || 2) / 2 + 0.25;
    return out.set(v.position.x + rx * side * hw + fx * 0.15, (v.position.y || 0) + 1.2, v.position.z + rz * side * hw + fz * 0.15);
  }
  _driveBy(dt, fireH) {
    const id = this._driveByWeapon();
    if (!id) return;
    const def = WEAPONS[id];
    const want = def.auto ? (fireH || this._buf > 0) : (this._buf > 0 || (fireH && this._heldT > 0.32));
    if (!want) { if (this._cool < 0) this._cool = 0; return; }
    let n = 0;
    while (this._cool <= 0 && n < 3) {
      if (!this._fireGun(id, true)) break;
      this._buf = 0; n++;
      this._cool += def.auto ? def.rate * 1.15 : def.rate * 1.3;
      if (!def.auto) break;
    }
  }

  // ------------------------------------------------------------ hitscan
  // Nearest hit along a ray (no side effects). Returns `out` or null.
  _trace(origin, dir, range, shooter, ignore, out) {
    const G = this.G;
    let best = range, type = null, target = null, nx = 0, ny = 0, nz = 0, head = false;
    const ox = origin.x, oy = origin.y, oz = origin.z, dx = dir.x, dy = dir.y, dz = dir.z;
    const a2 = dx * dx + dz * dz;
    // ---- peds (vertical cylinders)
    const peds = G.npcs?.list;
    if (peds && a2 > 1e-9) for (let i = 0; i < peds.length; i++) {
      const n = peds[i];
      if (!n || n === ignore || n.alive === false || !n.position || n.inVehicle) continue;
      if (n.object && n.object.visible === false) continue;
      if (shooter === 'police' && n.kind === 'cop') continue;
      if (shooter === n) continue;
      const p = n.position, r = n.radius ? Math.max(0.34, Math.min(0.5, n.radius)) : 0.4, h = n.height || 1.8;
      const px = ox - p.x, pz = oz - p.z;
      const b = px * dx + pz * dz, c = px * px + pz * pz - r * r;
      const disc = b * b - a2 * c;
      if (disc < 0) continue;
      const s = Math.sqrt(disc);
      const t0 = (-b - s) / a2, t1 = (-b + s) / a2;
      if (t1 < 0 || t0 > best) continue;
      if (t0 < 0 && oy >= (p.y || 0) - 0.1 && oy <= (p.y || 0) + h + 0.1) continue; // shooter stands inside this ped
      const tE = Math.max(t0, 0);
      const y0 = p.y || 0, y1 = y0 + h;
      let t = -1;
      const yE = oy + dy * tE;
      if (yE >= y0 && yE <= y1) t = tE;
      else if (Math.abs(dy) > 1e-6) {
        const ta = (y0 - oy) / dy, tb = (y1 - oy) / dy;
        const lo = Math.max(tE, Math.min(ta, tb)), hi = Math.min(t1, Math.max(ta, tb));
        if (lo <= hi) t = lo;
      }
      if (t < 0 || t >= best) continue;
      best = t; type = 'ped'; target = n;
      const hx = ox + dx * t - p.x, hz = oz + dz * t - p.z, hl = Math.hypot(hx, hz) || 1;
      nx = hx / hl; ny = 0; nz = hz / hl;
      head = (oy + dy * t) - y0 > h * 0.83;
    }
    // ---- vehicles (oriented boxes)
    const vehs = G.vehicles?.list;
    if (vehs) for (let i = 0; i < vehs.length; i++) {
      const v = vehs[i];
      if (!v || v === ignore || !v.position) continue;
      if (v.object && v.object.visible === false) continue;
      const len = v.length || 4.4, wid = v.width || 2, vh = v.height || 1.5;
      const cx = v.position.x, cy = (v.position.y || 0) + vh * 0.5, cz = v.position.z;
      const R = Math.max(len, wid) * 0.5 + 0.6;
      // sphere reject
      const sx = ox - cx, sy = oy - cy, sz = oz - cz;
      const sb = sx * dx + sy * dy + sz * dz, sc = sx * sx + sy * sy + sz * sz - R * R;
      const sd = sb * sb - sc;
      if (sd < 0) continue;
      const tf = -sb + Math.sqrt(sd);
      if (tf < 0 || -sb - Math.sqrt(sd) > best) continue;
      const hd = v.heading || 0, fx = Math.sin(hd), fz = Math.cos(hd), rx = Math.cos(hd), rz = -Math.sin(hd);
      const lox = sx * rx + sz * rz, loz = sx * fx + sz * fz, loy = sy;
      const ldx = dx * rx + dz * rz, ldz = dx * fx + dz * fz, ldy = dy;
      let tmin = 0, tmax = best, axis = -1, sgn = 0;
      const ex = [wid * 0.5, vh * 0.5 - 0.08, len * 0.5];
      const lo = [lox, loy + 0.04, loz], ld = [ldx, ldy, ldz];
      let ok = true;
      for (let k = 0; k < 3; k++) {
        if (Math.abs(ld[k]) < 1e-9) { if (lo[k] < -ex[k] || lo[k] > ex[k]) { ok = false; break; } continue; }
        let ta = (-ex[k] - lo[k]) / ld[k], tb = (ex[k] - lo[k]) / ld[k];
        let s0 = -1;
        if (ta > tb) { const tt = ta; ta = tb; tb = tt; s0 = 1; }
        if (ta > tmin) { tmin = ta; axis = k; sgn = s0; }
        if (tb < tmax) tmax = tb;
        if (tmin > tmax) { ok = false; break; }
      }
      if (!ok || tmin >= best) continue;
      best = tmin; type = 'vehicle'; target = v; head = false;
      if (axis === 0) { nx = rx * sgn; ny = 0; nz = rz * sgn; }
      else if (axis === 2) { nx = fx * sgn; ny = 0; nz = fz * sgn; }
      else { nx = 0; ny = sgn; nz = 0; }
      if (axis < 0) { nx = -dx; ny = -dy; nz = -dz; }
    }
    // ---- player
    const P = G.player;
    if (shooter !== 'player' && P && P !== ignore && P.alive !== false && !P.vehicle && P.position && a2 > 1e-9) {
      const p = P.position, r = 0.42, h = P.height || 1.8;
      const px = ox - p.x, pz = oz - p.z;
      const b = px * dx + pz * dz, c = px * px + pz * pz - r * r;
      const disc = b * b - a2 * c;
      if (disc >= 0) {
        const s = Math.sqrt(disc), t0 = (-b - s) / a2, t1 = (-b + s) / a2;
        if (t1 >= 0 && t0 < best && t0 >= 0) {
          const tE = t0, y = oy + dy * tE;
          if (y >= p.y && y <= p.y + h) {
            best = tE; type = 'player'; target = P; head = y - p.y > h * 0.83;
            const hx = ox + dx * tE - p.x, hz = oz + dz * tE - p.z, hl = Math.hypot(hx, hz) || 1;
            nx = hx / hl; ny = 0; nz = hz / hl;
          }
        }
      }
    }
    // ---- world
    const wr = G.world?.raycast?.(origin, dir, best);
    if (wr && wr.dist < best) {
      best = wr.dist; type = 'world'; target = null; head = false;
      nx = wr.normal.x; ny = wr.normal.y; nz = wr.normal.z;
    }
    if (!type) return null;
    out.type = type; out.target = target; out.dist = best; out.headshot = head;
    out.point.set(ox + dx * best, oy + dy * best, oz + dz * best);
    out.normal.set(nx, ny, nz);
    return out;
  }

  // Public: fire a bullet. opts: {spread, ignore, silent, sound, weapon, tracer, headMul, vehicleMul}
  hitscan(origin, dir, range = 100, damage = 20, shooter = 'npc', opts = {}) {
    if (!origin || !dir) return null;
    const G = this.G;
    const d = _v2.copy(dir);
    if (d.lengthSq() < 1e-9) return null;
    d.normalize();
    const spread = opts.spread || 0;
    if (spread > 0) this._applySpread(d, spread);
    const o = _v3.copy(origin);
    const h = this._trace(o, d, range, shooter, opts.ignore || null, this._hit);
    const end = _v4;
    if (h) end.copy(h.point); else end.copy(o).addScaledVector(d, range);
    const isPlayer = shooter === 'player';
    if (opts.tracer !== false && (isPlayer || Math.random() < 0.85)) this._spawnTracer(o, end, isPlayer, opts.thin);
    if (!opts.silent) {
      this._muzzleFlash(o, d, opts.flash || 0.8, false);
      G.audio?.play?.(opts.sound || opts.weapon || 'pistol', { position: o });
      G.events.emit('shot', { position: o.clone(), shooter, weapon: opts.weapon || null });
    }
    if (!h) return null;
    const res = { type: h.type, target: h.target, point: h.point.clone(), normal: h.normal.clone(), dist: h.dist, headshot: h.headshot, killed: false };
    // damage falloff with distance: falloff = [fullUntil, farDist, minFactor]
    const fo = opts.falloff;
    if (fo && h.dist > fo[0]) damage *= lerp(1, fo[2], clamp((h.dist - fo[0]) / Math.max(1, fo[1] - fo[0]), 0, 1));
    this._applyHit(res, damage, shooter, d, opts, o);
    return res;
  }

  _applySpread(d, spread) {
    // random direction inside a cone (centre weighted)
    const a = Math.random() * TAU, r = spread * Math.random();
    const ux = Math.abs(d.y) < 0.95 ? 0 : 1, uy = Math.abs(d.y) < 0.95 ? 1 : 0;
    // u = normalize(cross(d, up)), v = cross(u, d)
    let cx = d.y * 0 - d.z * uy, cy = d.z * ux - d.x * 0, cz = d.x * uy - d.y * ux;
    const cl = Math.hypot(cx, cy, cz) || 1; cx /= cl; cy /= cl; cz /= cl;
    const vx = cy * d.z - cz * d.y, vy = cz * d.x - cx * d.z, vz = cx * d.y - cy * d.x;
    const ca = Math.cos(a) * r, sa = Math.sin(a) * r;
    d.x += cx * ca + vx * sa; d.y += cy * ca + vy * sa; d.z += cz * ca + vz * sa;
    d.normalize();
  }

  // Damage source handed to player.damage for bullets: carries where the shot came from so the
  // hit reaction / HUD can show the direction. Also emits 'player:hit' {fromX, fromZ, amount, type}.
  _bulletSource(shooter, origin, dir) {
    const o = origin || this.G.player?.position;
    return { type: 'bullet', shooter, source: shooter, position: new THREE.Vector3(o.x, o.y, o.z), dir: dir ? dir.clone() : null };
  }
  _emitPlayerHit(src, amount) {
    const p = src?.position;
    if (!p) return;
    this.G.events.emit('player:hit', { fromX: p.x, fromZ: p.z, amount, type: src.type || 'bullet', shooter: src.shooter ?? src.source });
  }

  _applyHit(hit, damage, shooter, dir, opts, origin) {
    const G = this.G;
    const p = hit.point, n = hit.normal;
    const quiet = !!opts.quietFx;
    if (hit.type === 'ped') {
      const ped = hit.target;
      const dmg = damage * (hit.headshot ? (opts.headMul || 2.4) : 1);
      const wasAlive = ped.alive !== false;
      if (ped.kind === 'gang' && shooter !== 'player' && (shooter?.kind === 'gang' || opts.ignore?.kind === 'gang')) { this._redPuff(p, dir, 0.4, true); return; }   // a gang does not thin itself out
      G.npcs?.damage?.(ped, dmg, shooter, p.clone(), dir.clone());
      hit.killed = wasAlive && ped.alive === false;
      this._redPuff(p, dir, hit.headshot ? 1.3 : 1, quiet);
      if (shooter === 'player') G.events.emit('combat:hit', { kill: hit.killed, headshot: hit.headshot, target: ped, type: 'ped' });
    } else if (hit.type === 'vehicle') {
      const v = hit.target;
      if (opts.ghost) { this._sparks(p, n, dir, 4, true); return; } // a friend's shot, already counted in his game
      if (p.y - (v.y || 0) < 0.75 && G.vehicles?.puncture?.(v, p)) damage *= 0.4;
      G.averia?.hit?.(v, p, dir, damage * (opts.vehicleMul || 1), shooter);
      G.vehicles?.damage?.(v, damage * (opts.vehicleMul || 1), shooter);
      this._sparks(p, n, dir, quiet ? 3 : 7, true);
      if (Math.random() < 0.12) G.audio?.play?.('glass', { position: p, volume: 0.35, pitch: 1.2 + Math.random() * 0.3 });
      const P = G.player;
      if (P && P.vehicle === v && shooter !== 'player') {
        const src = this._bulletSource(shooter, origin, dir);
        const hp0 = (P.health ?? 0) + (P.armor ?? 0);
        P.damage?.(damage * 0.3, src);
        if ((P.health ?? 0) + (P.armor ?? 0) < hp0) this._emitPlayerHit(src, damage * 0.3);
        G.cameraRig?.shake?.(0.15, 0.15);
      }
      if (shooter === 'player' && v.driver && v.driver !== 'player') G.events.emit('combat:hit', { kill: false, target: v, type: 'vehicle' });
    } else if (hit.type === 'player') {
      const P = hit.target;
      const src = this._bulletSource(shooter, origin, dir);
      const amt = damage * (hit.headshot ? 1.5 : 1);
      const hp0 = (P.health ?? 0) + (P.armor ?? 0);
      P.damage?.(amt, src);
      if ((P.health ?? 0) + (P.armor ?? 0) < hp0) this._emitPlayerHit(src, amt);
      this._redPuff(p, dir, 1, quiet);
      G.cameraRig?.shake?.(0.25, 0.18);
    } else if (hit.type === 'world') {
      const W = G.world;
      const water = W?.isWater?.(p.x, p.z) && p.y < 0;
      if (water) {
        this._splash(p, 0.5);
      } else {
        G.surtidor?.hitPump?.(p, damage, shooter);
        if (n.y > 0.9 && W?.isSidewalk?.(p.x, p.z) && p.y < 0.16) p.y = 0.15;
        this._sparks(p, n, dir, quiet ? 2 : 5, false);
        if (!quiet || Math.random() < 0.4) this._dust(p, n, quiet ? 0.6 : 1);
        this._bulletHole(p, n);
      }
    }
  }

  // Convenience for AI shooters (police / gangs): fires a weapon with its sound, pellets and spread.
  fireWeapon(id, origin, dir, shooter = 'npc', opts = {}) {
    const def = WEAPONS[id] && WEAPONS[id].mag ? WEAPONS[id] : WEAPONS.pistol;
    const pellets = def.pellets || 1;
    let first = null;
    for (let i = 0; i < pellets; i++) {
      const r = this.hitscan(origin, dir, opts.range || def.range, (opts.damage ?? def.damage * (opts.damageMul ?? 0.6)), shooter, {
        spread: (opts.spread ?? 0.04) + (def.pelletSpread || 0), silent: true, ignore: opts.ignore, weapon: def.id, headMul: 1.3, falloff: def.falloff,
        tracer: pellets === 1 || i % 3 === 0, quietFx: i > 2, thin: pellets > 1,
      });
      if (!first && r) first = r;
    }
    this._muzzleFlash(origin, _v1.copy(dir).normalize(), def.flash, false);
    this.G.audio?.play?.(def.sound, { position: origin });
    this.G.events.emit('shot', { position: origin.clone ? origin.clone() : new THREE.Vector3(origin.x, origin.y, origin.z), shooter, weapon: def.id });
    return first;
  }
  fireAt(origin, target, id = 'pistol', shooter = 'npc', opts = {}) {
    const d = new THREE.Vector3(target.x - origin.x, (target.y ?? 1.2) - origin.y, target.z - origin.z);
    return this.fireWeapon(id, origin, d.normalize(), shooter, opts);
  }

  // ------------------------------------------------------------ melee
  melee() { this._punch(); }
  _punch() {
    const P = this.G.player;
    if (!P) return;
    // melee target assist: pick who we mean to hit, then turn/lunge toward them during the wind-up
    const t = this._pickMeleeTarget();
    this._meleeTarget = t; this._meleeT = t ? 0.6 : 0;
    P.meleeTarget = t || null;
    if (P.playAnim) { P.playAnim('punch'); this._punchWait = 0.65; }
    else this._melee(P.heading || 0, 0);
  }
  _onPunchEvent(e) {
    this._punchWait = 0;
    const P = this.G.player;
    if (!P || P.vehicle || this.current !== 'fist') return;
    this._melee(e?.heading ?? P.heading ?? 0, e?.combo || 0);
  }
  // clear line between Daniel's chest and a ped (no punching through walls)
  _meleeLOS(n, d) {
    const W = this.G.world, P = this.G.player;
    if (!W?.raycast || d < 0.5) return true;
    const y0 = P.position.y + 1.3;
    _v5.set(P.position.x, y0, P.position.z);
    _v6.set(n.position.x - P.position.x, (n.position.y || 0) + 1.2 - y0, n.position.z - P.position.z);
    const L = _v6.length(); if (L < 1e-4) return true;
    _v6.divideScalar(L);
    const r = W.raycast(_v5, _v6, L);
    return !(r && r.dist < L - 0.3 && Math.abs(r.normal.y) < 0.5);
  }
  _meleeCandidate(n) {
    const P = this.G.player;
    return n && n.alive !== false && n.position && !n.inVehicle && !(n.object && n.object.visible === false) &&
      Math.abs((n.position.y || 0) - P.position.y) <= 1.2;
  }
  _pickMeleeTarget() {
    const G = this.G, P = G.player, peds = G.npcs?.list;
    if (!P || !peds) return null;
    // intent: movement input (camera-relative) if any, else both facing and camera direction
    const dirs = [];
    const yaw = G.cameraRig?.yaw ?? P.heading ?? 0;
    const ax = G.input?.axis?.() || { x: 0, y: 0 };
    if (Math.hypot(ax.x, ax.y) > 0.25) {
      const fx = Math.sin(yaw), fz = Math.cos(yaw), rx = -Math.cos(yaw), rz = Math.sin(yaw);
      const x = fx * ax.y + rx * ax.x, z = fz * ax.y + rz * ax.x, l = Math.hypot(x, z) || 1;
      dirs.push([x / l, z / l]);
    } else {
      dirs.push([Math.sin(P.heading || 0), Math.cos(P.heading || 0)]);
      dirs.push([Math.sin(yaw), Math.cos(yaw)]);
    }
    const minDot = Math.cos(100 * Math.PI / 180);
    let best = null, bs = 1e9;
    for (let i = 0; i < peds.length; i++) {
      const n = peds[i];
      if (!this._meleeCandidate(n)) continue;
      const dx = n.position.x - P.position.x, dz = n.position.z - P.position.z;
      const d = Math.hypot(dx, dz);
      if (d > 2.5) continue;
      let dot = -1;
      for (const [x, z] of dirs) dot = Math.max(dot, d > 0.01 ? (dx * x + dz * z) / d : 1);
      if (dot < minDot) continue;
      if (!this._meleeLOS(n, d)) continue;
      const threat = n.hostile || n.state === 'fight' || n.state === 'attack' ? 0.5 : 0;
      const score = d * 0.8 - dot * 1.1 - threat;
      if (score < bs) { bs = score; best = n; }
    }
    return best;
  }
  // during the wind-up: rotate Daniel toward the target and close small gaps (magnetism)
  _updateMeleeAssist(dt) {
    const P = this.G.player, n = this._meleeTarget;
    if (!n) return;
    this._meleeT -= dt;
    if (this._meleeT <= 0 || !this._meleeCandidate(n) || P.vehicle || this.current !== 'fist') { this._meleeTarget = null; P.meleeTarget = null; return; }
    const dx = n.position.x - P.position.x, dz = n.position.z - P.position.z, d = Math.hypot(dx, dz);
    if (d > 3.2) { this._meleeTarget = null; P.meleeTarget = null; return; }
    const pt = P.punch?.t ?? 0;
    if (pt < 0.5 || this._punchWait > 0) {
      P.heading = wrapAngle(dampAngle(P.heading || 0, Math.atan2(dx, dz), 26, dt));
      if (d > 1.1) {
        const step = Math.min(d - 1.0, 3.2 * dt);
        const nx = P.position.x + dx / d * step, nz = P.position.z + dz / d * step;
        const c = this.G.world?.collideAt?.(nx, nz, P.radius || 0.4, P.position.y);
        if (c) { P.position.x = c.x; P.position.z = c.z; } else { P.position.x = nx; P.position.z = nz; }
      }
    }
  }
  _melee(heading, combo) {
    const G = this.G, P = G.player;
    if (!P || P.alive === false) return;
    const peds = G.npcs?.list;
    let best = null, bd = 1e9;
    const R = WEAPONS.fist.range;
    // the assisted target, if still reachable, always takes the hit
    const lt = this._meleeTarget;
    if (lt && this._meleeCandidate(lt)) {
      const dx = lt.position.x - P.position.x, dz = lt.position.z - P.position.z, d = Math.hypot(dx, dz);
      if (d <= R + 0.6 && this._meleeLOS(lt, d)) { best = lt; if (d > 0.05) heading = Math.atan2(dx, dz); }
    }
    const fx = Math.sin(heading), fz = Math.cos(heading);
    if (!best && peds) for (let i = 0; i < peds.length; i++) {
      const n = peds[i];
      if (!this._meleeCandidate(n)) continue;
      const dx = n.position.x - P.position.x, dz = n.position.z - P.position.z;
      const d = Math.hypot(dx, dz);
      if (d > R + 0.2) continue;
      const dot = d > 0.01 ? (dx * fx + dz * fz) / d : 1;
      if (dot < 0.3) continue;
      if (!this._meleeLOS(n, d)) continue;
      const score = d - dot * 0.5;
      if (score < bd) { bd = score; best = n; }
    }
    this._meleeTarget = null; P.meleeTarget = null;
    const dmg = WEAPONS.fist.damage[combo % 3];
    if (best) {
      const hp = new THREE.Vector3(best.position.x - fx * 0.25, (best.position.y || 0) + 1.45, best.position.z - fz * 0.25);
      const dir = new THREE.Vector3(fx, 0.25, fz).normalize();
      const wasAlive = best.alive !== false;
      G.npcs?.damage?.(best, dmg, 'player', hp, dir);
      const killed = wasAlive && best.alive === false;
      // knock back
      const push = combo === 2 ? 0.55 : 0.3;
      const c = G.world?.collideAt?.(best.position.x + fx * push, best.position.z + fz * push, 0.35, best.position.y || 0);
      if (c) { best.position.x = c.x; best.position.z = c.z; } else { best.position.x += fx * push; best.position.z += fz * push; }
      G.audio?.play?.('punch', { position: hp, pitch: combo === 2 ? 0.85 : 1 });
      G.cameraRig?.shake?.(combo === 2 ? 0.22 : 0.12, 0.12);
      for (let i = 0; i < 6; i++) this.pSpark.spawn(hp.x, hp.y, hp.z, (Math.random() - 0.5) * 2 + fx, Math.random() * 1.5, (Math.random() - 0.5) * 2 + fz, 0.18, 0.12, 0.3, 1, 0.95, 0.85, 0.7, 1, 0.7, 0.4, 0, 4, 0);
      this._redPuff(hp, dir, 0.5, true);
      G.events.emit('combat:hit', { kill: killed, target: best, type: 'melee' });
      if (G.time.t - this._assaultT > 0.6) {
        this._assaultT = G.time.t;
        G.events.emit('crime', { type: 'assault', position: P.position.clone(), severity: 0.3, victim: best, cop: best.kind === 'cop' });
      }
    } else {
      // punching a car: dent it a little
      const v = G.vehicles?.nearest?.(P.position, 2.6);
      if (v && v.position) {
        const dx = v.position.x - P.position.x, dz = v.position.z - P.position.z, d = Math.hypot(dx, dz) || 1;
        if ((dx * fx + dz * fz) / d > 0.2) {
          G.vehicles?.damage?.(v, 3, 'player');
          G.audio?.play?.('punch', { position: P.position, pitch: 0.7, volume: 0.6 });
          G.cameraRig?.shake?.(0.1, 0.1);
        }
      }
    }
  }

  // ------------------------------------------------------------ grenades
  _throwStart() {
    const G = this.G, P = G.player, w = this.weapons.grenade;
    if (!w || w.clip <= 0) return;
    this._cool = WEAPONS.grenade.rate;
    this._throwT = 0.2;
    this._buf = 0;
    P.playAnim?.('punch');
    this._punchWait = 0;
    G.audio?.play?.('melee', { position: P.position, pitch: 1.5, volume: 0.4 });
  }
  _releaseGrenade() {
    const G = this.G, P = G.player, w = this.weapons.grenade;
    if (!P || !w || w.clip <= 0 || P.vehicle) return;
    w.clip--;
    const o = new THREE.Vector3(), vel = new THREE.Vector3();
    this._grenadeLaunch(o, vel);
    this.throwGrenade(o, vel, 'player');
    this._hidePreview();
    if (w.clip <= 0) {
      delete this.weapons.grenade;
      const list = this.ownedList();
      this.current = list.includes('pistol') ? 'pistol' : list[list.length - 1] || 'fist';
      this.G.events.emit('weapon:changed', { id: this.current });
    }
  }
  // launch origin + velocity of a player throw (shared by the throw and the aim preview)
  _grenadeLaunch(o, vel) {
    const G = this.G, P = G.player;
    this._muzzleWorld('grenade', o);
    const ray = G.cameraRig?.getAimRay?.();
    if (ray) vel.copy(ray.dir); else vel.set(Math.sin(P.heading || 0), 0.2, Math.cos(P.heading || 0));
    vel.multiplyScalar(15.5); vel.y += 4.8;
    if (P.velocity) vel.addScaledVector(P.velocity, 0.5);
  }

  _buildPreview() {
    const dg = new THREE.SphereGeometry(0.04, 6, 4);
    this.previewDotMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, depthWrite: false, fog: false, toneMapped: false });
    this.previewDots = new THREE.InstancedMesh(dg, this.previewDotMat, 64);
    this._initInst(this.previewDots, 26);
    this.previewDots.setColorAt(0, _c1.set(0xffffff));
    const rg = new THREE.PlaneGeometry(2, 2); rg.rotateX(-Math.PI / 2);
    this.previewRingMat = new THREE.MeshBasicMaterial({ map: this.tex.ring, color: 0xffd060, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false });
    this.previewRing = new THREE.Mesh(rg, this.previewRingMat);
    this.previewBlastMat = new THREE.MeshBasicMaterial({ map: this.tex.ring, color: 0xff7030, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false });
    this.previewBlast = new THREE.Mesh(rg, this.previewBlastMat);
    for (const m of [this.previewRing, this.previewBlast]) { m.visible = false; m.frustumCulled = false; m.renderOrder = 26; this.root.add(m); }
    this._pg = { p: new THREE.Vector3(), v: new THREE.Vector3(), t: 3, age: 0, owner: 'player', landed: false, firstLand: null, water: false };
    this._previewFrame = 0;
  }
  _hidePreview() {
    if (!this.previewDots) return;
    this.previewDots.visible = false; this.previewDots.count = 0;
    this.previewRing.visible = false; this.previewBlast.visible = false;
    this._previewOn = false;
  }
  // dotted arc + landing ring, using exactly the live grenade integration
  _updatePreview() {
    if (!this.previewDots) return;
    this._previewOn = true;
    if ((++this._previewFrame & 1) === 0 && this.previewDots.visible) return; // every other frame
    const g = this._pg;
    this._grenadeLaunch(g.p, g.v);
    g.t = 3; g.age = 0; g.landed = false; g.water = false;
    const h = 1 / 80, dotEvery = 0.07;
    const m = this.previewDots, cap = m.instanceMatrix.count;
    let k = 0, acc = dotEvery, boom = false, rest = false;
    const t0 = this.G.time.t;
    for (let i = 0; i < 240; i++) {
      g.age += h; g.t -= h;
      if (g.t <= 0) break;
      if (this._grenadeStep(g, h, true)) { boom = true; break; }
      acc += h;
      if (acc >= dotEvery && k < cap && g.age > 0.06) {
        acc = 0;
        const pulse = 0.8 + 0.2 * Math.sin(t0 * 9 - k * 0.7);
        _m1.makeTranslation(g.p.x, g.p.y, g.p.z);
        const sc = g.landed ? 0.8 : 1;
        _m1.scale(_s1.set(sc, sc, sc));
        m.setMatrixAt(k, _m1);
        if (g.landed) m.setColorAt(k, _c1.setRGB(1.0 * pulse, 0.42 * pulse, 0.18 * pulse));
        else m.setColorAt(k, _c1.setRGB(1.0 * pulse, 0.86 * pulse, 0.32 * pulse));
        k++;
      }
      if (g.landed && g.v.lengthSq() < 0.09) { rest = true; break; }
      if (g.water) break;
    }
    void boom; void rest;
    m.count = k; m.visible = k > 0;
    if (k) { m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; }
    // landing ring + blast radius at the predicted detonation point
    const W = this.G.world;
    const gy = (W?.isSidewalk?.(g.p.x, g.p.z) ? 0.15 : 0) + (W?.isWater?.(g.p.x, g.p.z) ? -0.55 : 0) + 0.05;
    const ry = Math.max(gy, Math.min(g.p.y, gy + 0.02));
    const P = this.G.player, R = WEAPONS.grenade.radius;
    const danger = P && Math.hypot(P.position.x - g.p.x, P.position.z - g.p.z) < R * 0.85;
    const sp = 0.9 + 0.1 * Math.sin(t0 * 6);
    this.previewRing.position.set(g.p.x, ry, g.p.z); this.previewRing.scale.set(0.7 * sp, 1, 0.7 * sp);
    this.previewRingMat.color.set(danger ? 0xff3030 : 0xffd060);
    this.previewBlast.position.set(g.p.x, ry - 0.005, g.p.z); this.previewBlast.scale.set(R, 1, R);
    this.previewBlastMat.color.set(danger ? 0xff2020 : 0xff7030);
    this.previewBlastMat.opacity = danger ? 0.7 : 0.4;
    this.previewRing.visible = this.previewBlast.visible = true;
  }

  // Public: spawn a live grenade (fuse 3 s, explodes on contact with people / vehicles)
  throwGrenade(origin, velocity, owner = 'npc', fuse = 3) {
    if (this._grenades.length >= 16) this._explodeGrenade(this._grenades[0]);
    const g = { p: new THREE.Vector3(origin.x, origin.y, origin.z), v: new THREE.Vector3(velocity.x, velocity.y, velocity.z), owner, t: fuse, spin: new THREE.Vector3(Math.random() * 12, Math.random() * 8, Math.random() * 10), rot: new THREE.Euler(), blink: 0, age: 0 };
    this._grenades.push(g);
    return g;
  }
  _explodeGrenade(g) {
    const i = this._grenades.indexOf(g);
    if (i >= 0) this._grenades.splice(i, 1);
    this.explosion(g.p.clone().setY(Math.max(g.p.y, 0.15)), WEAPONS.grenade.radius, WEAPONS.grenade.damage, g.owner);
  }
  // One integration sub-step of a grenade (shared by the live simulation and the aim preview,
  // so the dotted arc shows exactly where the grenade will go). Returns true on contact detonation.
  _grenadeStep(g, h, sim) {
    const G = this.G, W = G.world;
    g.v.y -= 20 * h;
    g.p.addScaledVector(g.v, h);
    // ground: street, water, or the roof / interior floor under it
    const py = g.p.y - g.v.y * h; // height before this step (a fast grenade must not tunnel through a slab)
    const gy = this._floorY(g.p.x, g.p.z, Math.max(py, g.p.y)) + 0.06;
    if (g.p.y < gy) {
      if (gy < 0 && W?.isWater?.(g.p.x, g.p.z)) {
        if (!sim) this._splash(g.p, 0.6);
        g.t = Math.min(g.t, 0.6); g.v.multiplyScalar(0.2); g.p.y = gy; g.water = true;
      } else {
        g.p.y = gy;
        if (!sim && g.v.y < -2.5) G.audio?.play?.('step', { position: g.p, pitch: 1.8, volume: 0.25 });
        if (!g.landed) { g.landed = true; if (g.firstLand) g.firstLand.copy(g.p); }
        g.v.y = -g.v.y * 0.3; g.v.x *= 0.6; g.v.z *= 0.6;
        if (Math.abs(g.v.y) < 0.6) g.v.y = 0;
        if (!sim) g.spin.multiplyScalar(0.7);
      }
    }
    // walls (colliders taller than the grenade): soft bounce (~0.2 restitution) + tangential friction
    const c = W?.collideCircle?.(g.p.x, g.p.z, 0.08, g.p.y);
    if (c && c.hit) {
      g.p.x = c.x; g.p.z = c.z;
      const vn = g.v.x * c.nx + g.v.z * c.nz;
      if (vn < 0) {
        const tx = g.v.x - vn * c.nx, tz = g.v.z - vn * c.nz;
        g.v.x = tx * 0.55 - 0.2 * vn * c.nx; g.v.z = tz * 0.55 - 0.2 * vn * c.nz;
        g.v.y *= 0.8;
        if (!sim) { G.audio?.play?.('step', { position: g.p, pitch: 2, volume: 0.25 }); g.spin.multiplyScalar(0.6); }
      }
    }
    // contact with people / vehicles -> instant detonation (after a short arming time)
    if (g.age > 0.12) {
      const peds = G.npcs?.list;
      if (peds) for (let i = 0; i < peds.length; i++) {
        const n = peds[i]; if (!n || n.alive === false || !n.position) continue;
        const dx = n.position.x - g.p.x, dz = n.position.z - g.p.z;
        if (dx * dx + dz * dz < 0.3 && g.p.y < (n.position.y || 0) + 1.8 && g.p.y > (n.position.y || 0) - 0.5) return true;
      }
      const vehs = G.vehicles?.list;
      if (vehs) for (let i = 0; i < vehs.length; i++) {
        const v = vehs[i]; if (!v || !v.position) continue;
        const sx = g.p.x - v.position.x, sz = g.p.z - v.position.z;
        if (sx * sx + sz * sz > 16) continue;
        const hd = v.heading || 0;
        const lx = sx * Math.cos(hd) - sz * Math.sin(hd), lz = sx * Math.sin(hd) + sz * Math.cos(hd);
        if (Math.abs(lx) < (v.width || 2) / 2 + 0.1 && Math.abs(lz) < (v.length || 4.4) / 2 + 0.1 && g.p.y < (v.position.y || 0) + (v.height || 1.5) && g.p.y > (v.position.y || 0) - 0.5) return true;
      }
      const P = G.player;
      if (g.owner !== 'player' && P && P.alive !== false && !P.vehicle) {
        const dx = P.position.x - g.p.x, dz = P.position.z - g.p.z;
        if (dx * dx + dz * dz < 0.3 && g.p.y < P.position.y + 1.8 && g.p.y > P.position.y - 0.5) return true;
      }
    }
    return false;
  }

  _updateGrenades(dt) {
    const list = this._grenades;
    for (let gi = list.length - 1; gi >= 0; gi--) {
      const g = list[gi];
      g.t -= dt; g.age += dt;
      if (g.t <= 0) { this._explodeGrenade(g); continue; }
      const steps = 2, h = dt / steps;
      let boom = false;
      for (let s = 0; s < steps && !boom; s++) boom = this._grenadeStep(g, h, false);
      if (boom) { this._explodeGrenade(g); continue; }
      g.rot.x += g.spin.x * dt; g.rot.y += g.spin.y * dt; g.rot.z += g.spin.z * dt;
      // blinking fuse light, faster near the end
      g.blink -= dt;
      if (g.blink <= 0) {
        g.blink = g.t < 1 ? 0.12 : 0.35;
        this.pSpark.spawn(g.p.x, g.p.y + 0.08, g.p.z, 0, 0, 0, 0.12, 0.35, 0.3, 1, 0.15, 0.1, 1, 1, 0.1, 0.05, 0, 0, 0);
      }
      if (Math.random() < dt * 20) this.pSmoke.spawn(g.p.x, g.p.y + 0.05, g.p.z, 0, 0.3, 0, 0.5, 0.06, 0.2, 0.7, 0.7, 0.7, 0.25, 0.8, 0.8, 0.8, -0.2, 1, 0);
    }
    // instance matrices
    const m = this.grenadeMesh;
    let k = 0;
    for (const g of list) {
      _q1.setFromEuler(g.rot);
      _m1.compose(g.p, _q1, _s1.set(1, 1, 1));
      m.setMatrixAt(k++, _m1);
    }
    // grenades in hand flight already handled; set count
    m.count = k; m.visible = k > 0;
    if (k) m.instanceMatrix.needsUpdate = true;
  }

  // ------------------------------------------------------------ explosions
  explosion(position, radius = 6, damage = 100, source = 'explosion', opts = {}) {
    const G = this.G;
    if (!position) return;
    const pos = new THREE.Vector3(position.x, position.y ?? 0.5, position.z);
    radius = Math.max(1, radius || 6); damage = damage ?? 100;
    const W = G.world;
    const water = W?.isWater?.(pos.x, pos.z) && pos.y < 0.5;
    this._boomVisual(pos, radius, water);
    // ---- damage
    const P = G.player;
    const peds = G.npcs?.list;
    let kills = 0;
    if (peds) for (let i = 0; i < peds.length; i++) {
      const n = peds[i];
      if (!n || n.alive === false || !n.position) continue;
      const dx = n.position.x - pos.x, dy = (n.position.y || 0) + 0.9 - pos.y, dz = n.position.z - pos.z;
      const d = Math.hypot(dx, dy, dz);
      if (d > radius) continue;
      let k = 1 - d / radius; k = k * 0.55 + k * k * 0.45;
      if (this._blocked(pos, n.position.x, (n.position.y || 0) + 0.9, n.position.z, d)) k *= 0.3;
      const dir = new THREE.Vector3(dx, Math.max(0.5, dy + 0.8), dz).normalize();
      const was = n.alive !== false;
      G.npcs?.damage?.(n, damage * k * 1.2, source, n.position.clone(), dir);
      if (was && n.alive === false) kills++;
    }
    if (kills && source === 'player') G.events.emit('combat:hit', { kill: true, type: 'explosion' });
    const vehs = G.vehicles?.list;
    const srcVeh = source && typeof source === 'object' && source.position ? source : null;
    if (vehs) for (let i = 0; i < vehs.length; i++) {
      const v = vehs[i];
      if (!v || !v.position || v === opts.ignore || v === srcVeh || v.exploded) continue;
      const dx = v.position.x - pos.x, dz = v.position.z - pos.z, dy = (v.position.y || 0) + 0.7 - pos.y;
      const d = Math.max(0, Math.hypot(dx, dy, dz) - (v.radius || 2) * 0.35);
      if (d > radius * 1.25) continue;
      const k = clamp(1 - d / (radius * 1.25), 0, 1);
      // deferred: gives chain reactions a satisfying ripple
      this._deferred.push({ t: 0.06 + (d / radius) * 0.28 + Math.random() * 0.1, v, dmg: damage * k * (k > 0.6 ? 11 : 7), src: source });
      if (v.velocity && v.velocity.isVector3) {
        const L = Math.hypot(dx, dz) || 1;
        v.velocity.x += dx / L * 7 * k; v.velocity.z += dz / L * 7 * k;
      }
    }
    if (P && P.alive !== false && P.position) {
      const dx = P.position.x - pos.x, dy = P.position.y + 0.9 - pos.y, dz = P.position.z - pos.z;
      const d = Math.hypot(dx, dy, dz);
      if (d < radius) {
        let k = 1 - d / radius; k = k * 0.55 + k * k * 0.45;
        if (!P.vehicle && this._blocked(pos, P.position.x, P.position.y + 0.9, P.position.z, d)) k *= 0.3;
        const amt = damage * k * (P.vehicle ? 0.35 : 1);
        if (amt > 0.5) {
          const src = { type: 'explosion', position: pos.clone(), source };
          P.damage?.(amt, src);
          this._emitPlayerHit(src, amt);
        }
        if (!P.vehicle && P.velocity && P.alive !== false) {
          const L = Math.hypot(dx, dz) || 1;
          P.velocity.x += dx / L * 6 * k; P.velocity.z += dz / L * 6 * k;
        }
      }
    }
    // ---- camera + sound + events
    const cam = G.camera?.position;
    if (cam) {
      const d = cam.distanceTo(pos);
      const k = clamp(1 - d / (radius * 12), 0, 1);
      if (k > 0) G.cameraRig?.shake?.(Math.min(1.8, (0.25 + 1.4 * k * k) * clamp(radius / 6, 0.5, 1.6)), 0.5 + 0.6 * k);
    }
    G.audio?.play?.('explosion', { position: pos, volume: clamp(radius / 6, 0.6, 1.4) });
    if (water) G.audio?.play?.('splash', { position: pos });
    G.events.emit('shot', { position: pos.clone(), shooter: source, explosion: true });
    G.events.emit('explosion', { position: pos.clone(), radius, damage, source });
    if (source === 'player') G.events.emit('crime', { type: 'explosion', position: pos.clone(), severity: 1 });
  }

  // visible floor under a point at height y (street + kerb, roof, interior floor)
  _floorY(x, z, y = 0) {
    const W = this.G.world;
    if (!W) return 0;
    const gy = W.floorAt(x, z, y, 0.05);
    return gy === 0 && W.isSidewalk(x, z) ? 0.15 : gy;
  }
  _blocked(from, x, y, z, d) {
    const W = this.G.world;
    if (!W?.raycast || d < 0.8) return false;
    _v1.set(x - from.x, y - from.y, z - from.z).divideScalar(d);
    _v4.copy(from).addScaledVector(_UP, 0.3);
    const r = W.raycast(_v4, _v1, d - 0.4);
    return !!(r && r.dist < d - 0.5 && r.normal.y < 0.5);
  }

  _boomVisual(pos, radius, water) {
    const k = clamp(radius / 6, 0.5, 2);
    const night = this.G.world?.isNight?.() ? 1 : 0;
    // fireball + ring
    let b = this.booms.find((x) => !x.active) || this.booms.reduce((a, c) => (c.t > a.t ? c : a));
    b.active = true; b.t = 0; b.r = radius; b.x = pos.x; b.y = pos.y; b.z = pos.z; b.rot = Math.random() * TAU; b.water = water;
    b.outer.visible = b.inner.visible = !water; b.ring.visible = true;
    b.outer.material.color.setRGB(1, 0.55, 0.18);
    // light (shared FX light, top priority)
    this.flashLight(_v1.set(pos.x, pos.y + 1.8, pos.z), 0xff8a3a, 160 * k * k * (night ? 1 : 0.7), 0.9, LIGHT_PRI.explosion, radius * 5);
    const sp = this.pSpark, fi = this.pFire, sm = this.pSmoke;
    const R = Math.random;
    // white flash
    sp.spawn(pos.x, pos.y + 0.8, pos.z, 0, 0, 0, 0.14, radius * 1.1, radius * 1.7, 1, 0.85, 0.6, 0.7, 1, 0.5, 0.15, 0, 0, 0);
    if (water) {
      for (let i = 0; i < 70 * k; i++) {
        const a = R() * TAU, s = R() * 3 * k;
        sm.spawn(pos.x + Math.cos(a) * s * 0.3, 0, pos.z + Math.sin(a) * s * 0.3, Math.cos(a) * s, 6 + R() * 12 * k, Math.sin(a) * s, 1.2 + R() * 1.2, 0.6, 2.4, 0.9, 0.95, 1, 0.85, 0.85, 0.9, 0.95, 12, 0.6, (R() - 0.5) * 2);
      }
      return;
    }
    // fire burst
    const nf = Math.round((this.low ? 18 : 32) * k);
    for (let i = 0; i < nf; i++) {
      const a = R() * TAU, u = R() * 0.9 + 0.1, s = (2.5 + R() * 5) * k;
      const vx = Math.cos(a) * s * (1 - u * 0.5), vz = Math.sin(a) * s * (1 - u * 0.5), vy = u * s * 0.8 + 1.5;
      fi.spawn(pos.x + vx * 0.08, pos.y + 0.3 + R() * 0.5, pos.z + vz * 0.08, vx, vy, vz, 0.35 + R() * 0.4, (0.9 + R() * 1.1) * k, (1.8 + R() * 1.6) * k,
        1.0, 0.62, 0.22, 0.6, 0.55, 0.1, 0.02, -2.5, 3.5, (R() - 0.5) * 3);
    }
    // billowing fire-smoke: starts burnt orange-brown, darkens quickly (normal blending keeps it from saturating)
    const nb = Math.round((this.low ? 10 : 18) * k);
    const dk0 = night ? 0.45 : 1;
    for (let i = 0; i < nb; i++) {
      const a = R() * TAU, u = R(), s = (1.5 + R() * 3.5) * k;
      sm.spawn(pos.x + Math.cos(a) * 0.4, pos.y + 0.5 + u, pos.z + Math.sin(a) * 0.4, Math.cos(a) * s, 1.5 + u * 4 * k, Math.sin(a) * s, 1.8 + R() * 1.6, (1.0 + R()) * k, (3.2 + R() * 2) * k,
        0.42 * dk0, 0.2 * dk0, 0.08 * dk0, 0.9, 0.11 * dk0, 0.1 * dk0, 0.1 * dk0, -0.8, 1.6, (R() - 0.5) * 0.8);
    }
    // sparks / embers
    const ns = Math.round((this.low ? 25 : 45) * k);
    for (let i = 0; i < ns; i++) {
      const a = R() * TAU, s = (8 + R() * 18) * k, u = R();
      sp.spawn(pos.x, pos.y + 0.5, pos.z, Math.cos(a) * s * (1 - u * 0.6), 3 + u * s * 0.9, Math.sin(a) * s * (1 - u * 0.6), 0.7 + R() * 1.1, 0.14 + R() * 0.12, 0.05, 1, 0.85, 0.5, 1, 1, 0.35, 0.05, 11, 0.7, 0);
    }
    // ground dust ring
    const fy0 = this._floorY(pos.x, pos.z, pos.y);
    for (let i = 0; i < (pos.y - fy0 < 5 ? 26 * k : 0); i++) {
      const a = R() * TAU, s = (6 + R() * 6) * k;
      sm.spawn(pos.x, fy0 + 0.25, pos.z, Math.cos(a) * s, 0.4 + R(), Math.sin(a) * s, 1.4 + R() * 1.2, 0.8 * k, 3.2 * k, 0.55, 0.5, 0.44, 0.5, 0.42, 0.4, 0.38, 0, 2.2, (R() - 0.5));
    }
    // initial dark smoke burst
    const dk = night ? 0.35 : 1;
    for (let i = 0; i < 18 * k; i++) {
      const a = R() * TAU, s = (1 + R() * 3) * k;
      sm.spawn(pos.x + Math.cos(a) * 0.5, pos.y + 0.8 + R(), pos.z + Math.sin(a) * 0.5, Math.cos(a) * s, 2 + R() * 3, Math.sin(a) * s, 2.5 + R() * 2, 1.4 * k, 4.5 * k,
        0.12 * dk, 0.11 * dk, 0.1 * dk, 0.75, 0.2 * dk, 0.19 * dk, 0.18 * dk, -0.6, 0.9, (R() - 0.5) * 0.8);
    }
    // smoke column + lingering flames
    this._emitters.push({ kind: 'smoke', x: pos.x, y: pos.y, z: pos.z, t: 0, dur: 6 * Math.sqrt(k), rate: 14 * k, acc: 0, k, dk });
    this._emitters.push({ kind: 'fire', x: pos.x, y: Math.max(0.1, pos.y - 0.3), z: pos.z, t: 0, dur: 1.8 + 0.8 * k, rate: 18 * k, acc: 0, k, dk });
    if (this._emitters.length > 24) this._emitters.splice(0, this._emitters.length - 24);
    // debris
    const nd = Math.round((this.low ? 6 : 12) * k);
    for (let i = 0; i < nd; i++) {
      if (this.debris.length >= 120) this.debris.shift();
      const a = R() * TAU, s = (4 + R() * 9) * k;
      const shade = 0.12 + R() * 0.25;
      this.debris.push({
        p: new THREE.Vector3(pos.x, pos.y + 0.5, pos.z), v: new THREE.Vector3(Math.cos(a) * s, 5 + R() * 9 * k, Math.sin(a) * s),
        r: new THREE.Euler(R() * 3, R() * 3, R() * 3), w: new THREE.Vector3((R() - 0.5) * 14, (R() - 0.5) * 14, (R() - 0.5) * 14),
        s: 0.4 + R() * 1.1, t: 0, life: 3 + R() * 2, c: [shade * 1.1, shade, shade * 0.9], trail: R() < 0.5, tr: 0, rest: false,
      });
    }
    // scorch decal
    if (pos.y - fy0 < 2.5) {
      const gy = fy0 + 0.03;
      const s = radius * 1.1;
      _q1.setFromAxisAngle(_UP, R() * TAU);
      _m1.compose(_v1.set(pos.x, gy, pos.z), _q1, _s1.set(s, 1, s));
      this.scorchMesh.setMatrixAt(this.scorchN, _m1);
      this.scorchN = (this.scorchN + 1) % this.scorchMesh.instanceMatrix.count;
      this.scorchCount = Math.min(this.scorchCount + 1, this.scorchMesh.instanceMatrix.count);
      this.scorchMesh.count = this.scorchCount; this.scorchMesh.visible = true;
      this.scorchMesh.instanceMatrix.needsUpdate = true;
    }
  }

  // ------------------------------------------------------------ small effects
  _muzzleFlash(pos, dir, scale = 1, isPlayer = false) {
    if (this.flashes.length >= 24) this.flashes.shift();
    this.flashes.push({ x: pos.x, y: pos.y, z: pos.z, dx: dir.x, dy: dir.y, dz: dir.z, s: scale * (0.85 + Math.random() * 0.4), roll: Math.random() * TAU, t: 0 });
    // tiny glow + smoke wisp
    this.pSpark.spawn(pos.x, pos.y, pos.z, dir.x * 2, dir.y * 2, dir.z * 2, 0.07, 0.5 * scale, 0.7 * scale, 1, 0.8, 0.45, 0.9, 1, 0.5, 0.1, 0, 0, 0);
    if (!this.low) this.pSmoke.spawn(pos.x + dir.x * 0.15, pos.y + dir.y * 0.15, pos.z + dir.z * 0.15, dir.x * 1.2, 0.35 + dir.y, dir.z * 1.2, 0.6 + Math.random() * 0.4, 0.08 * scale, 0.45 * scale, 0.75, 0.75, 0.75, 0.22, 0.8, 0.8, 0.8, -0.3, 2.2, (Math.random() - 0.5) * 2);
    if (this.fxLight && !this.low) {
      const cam = this.G.camera.position;
      const d2 = (cam.x - pos.x) ** 2 + (cam.z - pos.z) ** 2;
      if (isPlayer || d2 < 45 * 45) {
        this.flashLight(_v5.set(pos.x + dir.x * 0.3, pos.y + dir.y * 0.3 + 0.05, pos.z + dir.z * 0.3), 0xffb45a, (this._night ? 14 : 8) * scale * (isPlayer && this.G.cameraRig?.inCabin ? 0.22 : 1), 0.06, LIGHT_PRI.muzzle, 14);
      }
    }
  }
  _spawnTracer(a, b, isPlayer, thin) {
    const len = a.distanceTo(b);
    if (len < 1.2) return;
    if (this.tracers.length >= 96) this.tracers.shift();
    const dx = (b.x - a.x) / len, dy = (b.y - a.y) / len, dz = (b.z - a.z) / len;
    this.tracers.push({ ax: a.x, ay: a.y, az: a.z, dx, dy, dz, len, head: Math.min(len, 1.5 + Math.random() * 3), speed: 420 + Math.random() * 80, t: 0, w: (thin ? 0.016 : 0.026) * (isPlayer ? 1 : 0.9), seg: Math.min(len, 6 + Math.random() * 4), done: 0 });
  }
  _sparks(p, n, dir, count, metal) {
    const R = Math.random;
    for (let i = 0; i < count; i++) {
      // reflect-ish spray around the normal
      const rx = n.x * 2 - dir.x * 0.6 + (R() - 0.5) * 1.6, ry = n.y * 2 - dir.y * 0.6 + R() * 1.2, rz = n.z * 2 - dir.z * 0.6 + (R() - 0.5) * 1.6;
      const s = (metal ? 4 : 3) + R() * 5;
      const l = Math.hypot(rx, ry, rz) || 1;
      this.pSpark.spawn(p.x + n.x * 0.04, p.y + n.y * 0.04, p.z + n.z * 0.04, rx / l * s, ry / l * s, rz / l * s, 0.18 + R() * 0.35, 0.07 + R() * 0.05, 0.02, 1, 0.9, 0.6, 1, 1, 0.45, 0.08, 9.8, 1.5, 0);
    }
    this.pSpark.spawn(p.x + n.x * 0.05, p.y + n.y * 0.05, p.z + n.z * 0.05, 0, 0, 0, 0.06, 0.35, 0.5, 1, 0.85, 0.55, 0.9, 1, 0.5, 0.2, 0, 0, 0);
  }
  _dust(p, n, k) {
    const R = Math.random;
    const W = this.G.world;
    const sand = W?.isBeach?.(p.x, p.z);
    const cr = sand ? 0.85 : 0.62, cg = sand ? 0.76 : 0.6, cb = sand ? 0.58 : 0.56;
    for (let i = 0; i < 4 * k; i++) {
      const s = 0.6 + R() * 1.5;
      this.pSmoke.spawn(p.x + n.x * 0.06, p.y + n.y * 0.06, p.z + n.z * 0.06, n.x * s + (R() - 0.5) * 0.6, n.y * s + R() * 0.6, n.z * s + (R() - 0.5) * 0.6, 0.6 + R() * 0.6, 0.12, 0.55 + R() * 0.3, cr, cg, cb, 0.55, cr * 0.9, cg * 0.9, cb * 0.9, 0.4, 2.5, (R() - 0.5) * 2);
    }
    // chips
    for (let i = 0; i < 3 * k; i++) {
      const s = 2 + R() * 3;
      this.pSmoke.spawn(p.x, p.y, p.z, n.x * s + (R() - 0.5) * 2, n.y * s + 1 + R() * 2, n.z * s + (R() - 0.5) * 2, 0.5 + R() * 0.3, 0.04, 0.035, 0.3, 0.28, 0.26, 1, 0.3, 0.28, 0.26, 12, 0.3, 4);
    }
  }
  _redPuff(p, dir, k = 1, quiet = false) {
    // stylised, non-graphic: a soft red puff and a few droplets that fade fast
    const R = Math.random;
    const n = quiet ? 2 : Math.round(5 * k);
    for (let i = 0; i < n; i++) {
      const s = 0.6 + R() * 1.4;
      this.pSmoke.spawn(p.x, p.y, p.z, dir.x * s + (R() - 0.5) * 0.8, dir.y * s + (R() - 0.2) * 0.8, dir.z * s + (R() - 0.5) * 0.8, 0.28 + R() * 0.25, 0.1, 0.42 * k + R() * 0.2, 0.62, 0.04, 0.06, 0.85, 0.42, 0.02, 0.04, 1.5, 3, (R() - 0.5) * 3);
    }
    if (!quiet) for (let i = 0; i < 4 * k; i++) {
      const s = 1.5 + R() * 2.5;
      this.pSmoke.spawn(p.x, p.y, p.z, dir.x * s + (R() - 0.5) * 1.5, dir.y * s + R() * 1.5, dir.z * s + (R() - 0.5) * 1.5, 0.35 + R() * 0.2, 0.05, 0.03, 0.7, 0.05, 0.07, 1, 0.5, 0.03, 0.04, 9, 0.5, 0);
    }
  }
  _splash(p, k = 1) {
    const R = Math.random;
    for (let i = 0; i < 10 * k + 4; i++) {
      const a = R() * TAU, s = R() * 1.6;
      this.pSmoke.spawn(p.x, -0.55, p.z, Math.cos(a) * s, 2 + R() * 3.5 * k, Math.sin(a) * s, 0.5 + R() * 0.4, 0.08, 0.22, 0.92, 0.97, 1, 0.9, 0.9, 0.95, 1, 9.8, 0.4, 0);
    }
    this.G.audio?.play?.('splash', { position: p, volume: 0.25 * k });
  }
  _bulletHole(p, n) {
    const m = this.holeMesh;
    _q1.setFromUnitVectors(_Z, n);
    _q2.setFromAxisAngle(_Z, Math.random() * TAU);
    _q1.multiply(_q2);
    const s = 0.09 + Math.random() * 0.05;
    _m1.compose(_v1.set(p.x + n.x * 0.012, p.y + n.y * 0.012, p.z + n.z * 0.012), _q1, _s1.set(s, s, s));
    m.setMatrixAt(this.holeN, _m1);
    const cap = m.instanceMatrix.count;
    this.holeN = (this.holeN + 1) % cap;
    this.holeCount = Math.min(this.holeCount + 1, cap);
    m.count = this.holeCount; m.visible = true;
    m.instanceMatrix.needsUpdate = true;
  }
  _ejectCasing(id) {
    const g = this.guns[id];
    if (!g || !g.mesh.visible) return;
    g.eject.updateWorldMatrix(true, false);
    const p = new THREE.Vector3().setFromMatrixPosition(g.eject.matrixWorld);
    // gun's right vector in world space
    const r = _v1.set(1, 0, 0).transformDirection(g.mesh.matrixWorld);
    if (this.casings.length >= 48) this.casings.shift();
    const s = 1.6 + Math.random() * 1.2;
    this.casings.push({ p, v: new THREE.Vector3(r.x * s, 1.8 + Math.random() * 1.4, r.z * s), r: new THREE.Euler(Math.random() * 3, Math.random() * 3, 0), w: (Math.random() - 0.5) * 30, t: 0, big: id === 'shotgun' });
  }

  // ------------------------------------------------------------ per-frame effect simulation
  _updateFx(dt) {
    const G = this.G;
    G.renderer.getDrawingBufferSize(this._psize);
    if ((this._nightT = (this._nightT || 0) - dt) <= 0) { this._nightT = 1; this._night = !!G.world?.isNight?.(); }
    this._uScale = this._psize.y * 0.5 * G.camera.projectionMatrix.elements[5];

    // deferred vehicle damage (explosion chains)
    for (let i = this._deferred.length - 1; i >= 0; i--) {
      const d = this._deferred[i];
      d.t -= dt;
      if (d.t <= 0) { this._deferred.splice(i, 1); G.vehicles?.damage?.(d.v, d.dmg, d.src); }
    }
    this._updateEmitters(dt);
    this._updateGrenades(dt);

    // debris
    {
      const m = this.debrisMesh, list = this.debris;
      let k = 0;
      for (let i = list.length - 1; i >= 0; i--) {
        const d = list[i];
        d.t += dt;
        if (d.t > d.life) { list.splice(i, 1); continue; }
        if (!d.rest) {
          d.v.y -= 18 * dt;
          d.p.addScaledVector(d.v, dt);
          d.r.x += d.w.x * dt; d.r.y += d.w.y * dt; d.r.z += d.w.z * dt;
          const fy = (d.fy ?? (d.fy = this._floorY(d.p.x, d.p.z, d.p.y))) + 0.06 * d.s; // floor under the blast
          if (d.p.y < fy) {
            d.p.y = fy; d.v.y = -d.v.y * 0.35; d.v.x *= 0.55; d.v.z *= 0.55; d.w.multiplyScalar(0.5);
            if (Math.abs(d.v.y) < 0.8 && Math.hypot(d.v.x, d.v.z) < 0.6) d.rest = true;
          }
          if (d.trail && d.t < 1.4) {
            d.tr -= dt;
            if (d.tr <= 0) {
              d.tr = 0.045;
              this.pSmoke.spawn(d.p.x, d.p.y, d.p.z, 0, 0.4, 0, 0.9, 0.18, 0.7, 0.15, 0.14, 0.13, 0.55, 0.3, 0.3, 0.3, -0.3, 1, 1);
              this.pFire.spawn(d.p.x, d.p.y, d.p.z, 0, 0, 0, 0.18, 0.3, 0.12, 1, 0.6, 0.2, 1, 0.8, 0.2, 0.05, 0, 0, 0);
            }
          }
        }
        const fade = d.t > d.life - 0.5 ? (d.life - d.t) / 0.5 : 1;
        _q1.setFromEuler(d.r);
        _m1.compose(d.p, _q1, _s1.set(d.s * fade, d.s * 0.7 * fade, d.s * 0.9 * fade));
        m.setMatrixAt(k, _m1);
        m.setColorAt(k, _c1.setRGB(d.c[0], d.c[1], d.c[2]));
        k++;
      }
      m.count = k; m.visible = k > 0;
      if (k) { m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; }
    }
    // casings
    {
      const m = this.casingMesh, list = this.casings;
      let k = 0;
      for (let i = list.length - 1; i >= 0; i--) {
        const c = list[i];
        c.t += dt;
        if (c.t > 2.5) { list.splice(i, 1); continue; }
        if (c.p.y > (c.fy || 0) + 0.01 || c.v.y > 0) {
          c.v.y -= 14 * dt;
          c.p.addScaledVector(c.v, dt);
          c.r.x += c.w * dt; c.r.y += c.w * 0.5 * dt;
          if (c.fy === undefined) c.fy = this._floorY(c.p.x, c.p.z, c.p.y);
          const gy = c.fy + 0.005;
          if (c.p.y < gy) {
            c.p.y = gy;
            if (c.v.y < -1.5 && Math.random() < 0.5) this.G.audio?.play?.('tick', { position: c.p, volume: 0.12, pitch: 2.2 + Math.random() * 0.5 });
            c.v.y = -c.v.y * 0.3; c.v.x *= 0.5; c.v.z *= 0.5; c.w *= 0.5;
            if (Math.abs(c.v.y) < 0.4) { c.v.set(0, 0, 0); c.r.x = Math.PI / 2 * (Math.random() < 0.5 ? 0 : 0); }
          }
        }
        _q1.setFromEuler(c.r);
        const s = c.big ? 2.2 : 1;
        _m1.compose(c.p, _q1, _s1.set(s, s, s));
        m.setMatrixAt(k++, _m1);
      }
      m.count = k; m.visible = k > 0;
      if (k) m.instanceMatrix.needsUpdate = true;
    }
    // explosion fireballs & rings
    for (const b of this.booms) {
      if (!b.active) continue;
      b.t += dt;
      const t = b.t;
      if (t > 1.0) { b.active = false; b.outer.visible = b.inner.visible = b.ring.visible = false; continue; }
      const r = b.r;
      if (!b.water) {
        const ft = clamp(t / 0.42, 0, 1);
        const s = r * (0.12 + 0.36 * easeOut(Math.min(1, t / 0.25)));
        b.outer.position.set(b.x, b.y + s * 0.5 + t * 2.0, b.z);
        b.outer.scale.set(s, s * 0.9, s);
        b.outer.rotation.set(0, b.rot + t * 0.8, 0);
        b.outer.material.opacity = Math.max(0, 0.7 * (1 - ft * ft));
        b.outer.material.color.setRGB(1, lerp(0.55, 0.16, ft), lerp(0.18, 0.02, ft));
        b.outer.visible = ft < 1;
        const si = s * 0.6 * (1 - ft * 0.4);
        b.inner.position.copy(b.outer.position);
        b.inner.scale.set(si, si, si);
        b.inner.rotation.set(0, -b.rot - t, 0);
        b.inner.material.opacity = Math.max(0, 0.75 * (1 - ft * 1.8));
        b.inner.visible = ft < 0.55;
      }
      const rt = clamp(t / 0.5, 0, 1);
      const rs = r * (0.3 + 2.1 * easeOut(rt));
      b.ring.position.set(b.x, (b.water ? -0.5 : (b.fy ?? (b.fy = this._floorY(b.x, b.z, b.y) + 0.06))), b.z);
      b.ring.scale.set(rs, 1, rs);
      b.ring.material.opacity = Math.max(0, 0.9 * (1 - rt));
      b.ring.visible = rt < 1 && (b.water || b.y - b.fy < 5); // no ground ring under an air burst
    }
  }

  // packs things spawned this frame (flashes, tracers, particles) so they render immediately
  _updateFxPost(dt) {
    // muzzle flashes
    {
      const m = this.flashMesh, list = this.flashes;
      let k = 0;
      for (let i = list.length - 1; i >= 0; i--) if (list[i].t > 0.055) list.splice(i, 1);
      for (const f of list) {
        _v1.set(f.dx, f.dy, f.dz);
        _q1.setFromUnitVectors(_Z, _v1);
        _q2.setFromAxisAngle(_Z, f.roll);
        _q1.multiply(_q2);
        const s = f.s * 0.55;
        _m1.compose(_v2.set(f.x, f.y, f.z), _q1, _s1.set(s, s, s * (1.1 + Math.random() * 0.3)));
        m.setMatrixAt(k, _m1);
        const c = 1 - f.t / 0.07;
        m.setColorAt(k, _c1.setRGB(1.6 * c, 1.4 * c, 1.1 * c));
        k++;
        f.t += dt;
      }
      m.count = k; m.visible = k > 0;
      if (k) { m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; }
    }
    // tracers
    {
      const m = this.tracerMesh, list = this.tracers;
      let k = 0;
      for (let i = list.length - 1; i >= 0; i--) {
        const t = list[i];
        t.t += dt;
        t.head = Math.min(t.len, t.head + t.speed * dt);
        if (t.head >= t.len) t.done += dt;
        if (t.done > 0.06) list.splice(i, 1);
      }
      for (const t of list) {
        const tail = Math.max(0, t.head - t.seg);
        const L = t.head - tail;
        if (L < 0.05) continue;
        _v1.set(t.dx, t.dy, t.dz);
        _q1.setFromUnitVectors(_Z, _v1);
        _m1.compose(_v2.set(t.ax + t.dx * tail, t.ay + t.dy * tail, t.az + t.dz * tail), _q1, _s1.set(t.w, t.w, L));
        m.setMatrixAt(k, _m1);
        const c = 1 - t.done / 0.06;
        m.setColorAt(k, _c1.setRGB(2.2 * c, 1.7 * c, 1.0 * c));
        k++;
      }
      m.count = k; m.visible = k > 0;
      if (k) { m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; }
    }
    this._updateLight(dt);
    // particles
    this.pSmoke.update(dt, this._uScale); this.pFire.update(dt, this._uScale); this.pSpark.update(dt, this._uScale);
  }

  _updateEmitters(dt) {
    const R = Math.random;
    for (let i = this._emitters.length - 1; i >= 0; i--) {
      const e = this._emitters[i];
      e.t += dt;
      if (e.t > e.dur) { this._emitters.splice(i, 1); continue; }
      const fade = 1 - e.t / e.dur;
      e.acc += dt * e.rate * (0.4 + 0.6 * fade);
      while (e.acc >= 1) {
        e.acc -= 1;
        if (e.kind === 'smoke') {
          const k = e.k, dk = e.dk;
          const g = 0.1 + R() * 0.08;
          this.pSmoke.spawn(e.x + (R() - 0.5) * 1.2 * k, e.y + 1 + R() * 1.5, e.z + (R() - 0.5) * 1.2 * k, (R() - 0.5) * 0.8 + 0.5, 2.4 + R() * 2.2, (R() - 0.5) * 0.8 + 0.3,
            4 + R() * 3, 1.2 * k, (4.5 + R() * 3) * k, g * dk, g * dk, g * 1.05 * dk, 0.75 * (0.5 + 0.5 * fade), (g + 0.18) * dk, (g + 0.17) * dk, (g + 0.17) * dk, -0.25, 0.25, (R() - 0.5) * 0.6);
        } else {
          const k = e.k;
          this.pFire.spawn(e.x + (R() - 0.5) * 1.6 * k, e.y + R() * 0.3, e.z + (R() - 0.5) * 1.6 * k, (R() - 0.5) * 0.6, 1.2 + R() * 1.6, (R() - 0.5) * 0.6,
            0.4 + R() * 0.35, 0.45 * k * fade + 0.25, 0.9 * k * fade + 0.25, 1, 0.6, 0.2, 0.65, 0.7, 0.12, 0.02, -1.5, 1.5, (R() - 0.5) * 3);
        }
      }
    }
  }

  // ------------------------------------------------------------ held weapon visual
  _updateGunVisual(dt) {
    const G = this.G, P = G.player;
    if (!P) return;
    this._kick = Math.max(0, this._kick - dt * 9);
    const inCar = !!P.vehicle;
    let show = !inCar && P.alive !== false && this.current !== 'fist' && !P.swimming;
    if (P.model && P.model.visible === false) show = false;
    if (this.current === 'grenade') show = show && this._throwT < 0 && this._cool < WEAPONS.grenade.rate - 0.35 && (this.weapons.grenade?.clip || 0) > 0;
    const seat = inCar && P.alive !== false && P._drv?.gunOn && P.model?.visible !== false ? this._driveByWeapon() : null; // firing from the car
    for (const id in this.guns) {
      const g = this.guns[id];
      const vis = seat ? id === seat : show && id === this.current;
      if (g.mesh.visible !== vis) g.mesh.visible = vis;
      if (!vis) continue;
      const kk = this._kick * this._kick;
      let tilt = -0.32 * kk * (id === 'shotgun' ? 1.6 : 1);
      if (this.reloading && this._reloadId === id) {
        const pr = 1 - this._reloadT / this._reloadDur;
        tilt += Math.sin(pr * Math.PI) * 0.7;
      }
      if (this._drawT > 0) tilt += this._drawT * 2.2;
      g.mesh.rotation.set(tilt, 0, 0);
      g.mesh.position.set(0, 0, -0.035 * kk);
    }
  }

  // ------------------------------------------------------------ pickups
  spawnPickup(kind, position, amount) {
    if (!PICKUP_KINDS[kind] || !position) return null;
    const def = PICKUP_KINDS[kind];
    const dyn = this.pickups.filter((p) => !p.fixed);
    if (dyn.length >= 48) this.removePickup(dyn[0]);
    const W = this.G.world;
    const y = position.y !== undefined && position.y > 0.3 ? position.y : this._floorY(position.x, position.z, 0);
    const p = {
      kind, amount: amount ?? def.amount ?? (kind === 'cash' ? 50 : 1),
      position: new THREE.Vector3(position.x, Math.max(0, y), position.z),
      fixed: false, active: true, respawnAt: 0, expire: this.G.time.t + (kind === 'cash' ? 40 : 60), phase: Math.random() * TAU, spawnT: this.G.time.t,
    };
    this.pickups.push(p);
    return p;
  }
  removePickup(p) { const i = this.pickups.indexOf(p); if (i >= 0) this.pickups.splice(i, 1); }

  _placeFixedPickups() {
    const G = this.G, W = G.world;
    if (!W) return;
    const rng = makeRng(20261220);
    const P = W.places || {};
    const pt = (near, r) => { try { return W.randomSidewalkPoint?.(near, r); } catch (e) { return null; } };
    // keep pickups off respawn spots / save points / shops (and later mission markers)
    const avoid = [];
    for (const k of ['hospital', 'policeStation', 'safehouse', 'garage', 'sprayShop', 'gunShop']) if (P[k]) avoid.push(P[k]);
    if (W.spawn) avoid.push(W.spawn);
    this._pickupAvoid = avoid;
    const clear = (q) => this._pickupSpotClear(q.x, q.z);
    let nextId = 0;
    const fixed = (kind, near, r, amount) => {
      const id = 'f' + (nextId++);
      let q = null;
      for (let i = 0; i < 10 && !q; i++) { const c = near ? pt(near, r + i * 3) : pt(); if (c && clear(c)) q = c; }
      if (!q) return;
      if (kind === 'cash' && this._takenFixed?.has(id)) return;   // one-shot cash already collected (save)
      const p = this.spawnPickup(kind, { x: q.x, z: q.z }, amount);
      if (p) { p.fixed = true; p.expire = Infinity; p.id = id; p.oneShot = kind === 'cash'; }
    };
    const sp = W.spawn || P.safehouse;
    if (sp) { fixed('cash', sp, 22, 150); fixed('pistol', sp, 28, 24); fixed('health', sp, 35); }
    if (P.hospital) { fixed('health', P.hospital, 20); fixed('health', P.hospital, 30); }
    if (P.policeStation) { fixed('armor', P.policeStation, 30); fixed('shotgun', P.policeStation, 45, 12); }
    if (P.gunShop) fixed('pistol', P.gunShop, 25, 36);
    if (P.beach) { fixed('smg', P.beach, 40, 90); fixed('cash', P.beach, 60, 200); }
    if (P.port) { fixed('rifle', P.port, 40, 60); fixed('grenade', P.port, 60, 3); fixed('armor', P.port, 50); }
    if (P.downtown) { fixed('cash', P.downtown, 40, 250); fixed('armor', P.downtown, 50); }
    if (P.villas) { fixed('grenade', P.villas, 50, 3); fixed('cash', P.villas, 50, 300); }
    if (P.park) fixed('health', P.park, 40);
    const kinds = ['cash', 'cash', 'cash', 'cash', 'health', 'health', 'armor', 'pistol', 'smg', 'shotgun', 'rifle', 'grenade'];
    let guard = 0;
    while (nextId < 26 && guard++ < 60) {
      const kind = kinds[Math.floor(rng() * kinds.length)];
      fixed(kind, null, 0, kind === 'cash' ? 50 + Math.floor(rng() * 6) * 25 : undefined);
    }
  }

  _pickupSpotClear(x, z) {
    for (const a of this._pickupAvoid || []) if (Math.hypot(a.x - x, a.z - z) < 5.5) return false;
    const mk = this.G.missions?.markers;
    if (mk) for (const m of mk) if (m && Math.hypot(m.x - x, m.z - z) < 5) return false;
    for (const p of this.pickups) if (p.fixed && Math.hypot(p.position.x - x, p.position.z - z) < 3) return false;
    return true;
  }
  // once missions exist (they init after combat), move any fixed pickup that ended up on a marker
  _relocateFixedPickups() {
    const W = this.G.world, mk = this.G.missions?.markers;
    if (!W || !mk?.length) return;
    for (const p of this.pickups) {
      if (!p.fixed) continue;
      let bad = false;
      for (const m of mk) if (m && Math.hypot(m.x - p.position.x, m.z - p.position.z) < 5) { bad = true; break; }
      if (!bad) continue;
      for (let i = 0; i < 12; i++) {
        let q = null;
        try { q = W.randomSidewalkPoint?.({ x: p.position.x, z: p.position.z }, 14 + i * 3); } catch (e) { q = null; }
        if (q && this._pickupSpotClear(q.x, q.z)) { p.position.set(q.x, (W.isSidewalk?.(q.x, q.z) ? 0.15 : 0), q.z); break; }
      }
    }
  }

  _collect(p) {
    const G = this.G, P = G.player, def = PICKUP_KINDS[p.kind];
    let ok = true, msg = '', snd = 'pickup';
    if (p.kind === 'cash') {
      G.state.money = (G.state.money || 0) + p.amount;
      msg = '+' + formatMoney(p.amount); snd = 'cash';
    } else if (p.kind === 'health') {
      if ((P.health ?? 100) >= 99.5) ok = false;
      else { P.health = Math.min(100, (P.health ?? 0) + p.amount); msg = 'Salud +' + p.amount; }
    } else if (p.kind === 'armor') {
      if ((P.armor ?? 0) >= 99.5) ok = false;
      else { if (P.addArmor) P.addArmor(p.amount); else P.armor = Math.min(100, (P.armor || 0) + p.amount); msg = 'Chaleco antibalas +' + p.amount; }
    } else if (def.weapon) {
      const id = def.weapon, wd = WEAPONS[id], had = !!this.weapons[id];
      if (had && id !== 'grenade' && this.weapons[id].ammo >= wd.max) ok = false;
      else if (had && id === 'grenade' && this.weapons[id].clip >= wd.max) ok = false;
      else {
        this.give(id, p.amount);
        msg = had ? `${wd.name}: +${p.amount} ${id === 'grenade' ? 'granadas' : 'balas'}` : `Nueva arma: ${wd.name}`;
        if (!had && !P.vehicle && (this.current === 'fist')) this.select(id, true);
      }
    }
    if (!ok) {
      if (!p._denyT || G.time.t - p._denyT > 5) {
        p._denyT = G.time.t;
        G.hud?.help?.(p.kind === 'health' ? 'Ya tienes la salud al máximo.' : p.kind === 'armor' ? 'Ya llevas el chaleco al máximo.' : 'No puedes llevar más munición.', 1800);
      }
      return false;
    }
    G.audio?.play?.(snd, { position: p.position });
    G.hud?.notify?.(msg, 2200);
    G.events.emit('pickup', { kind: p.kind, amount: p.amount, position: p.position.clone() });
    // collect burst
    _c1.set(def.color);
    for (let i = 0; i < 18; i++) {
      const a = Math.random() * TAU, s = 1 + Math.random() * 2.5;
      this.pSpark.spawn(p.position.x, p.position.y + 0.9, p.position.z, Math.cos(a) * s, 1 + Math.random() * 3, Math.sin(a) * s, 0.5 + Math.random() * 0.4, 0.16, 0.04, _c1.r * 1.4, _c1.g * 1.4, _c1.b * 1.4, 1, _c1.r, _c1.g, _c1.b, 3, 1.5, 0);
    }
    this.pSpark.spawn(p.position.x, p.position.y + 0.9, p.position.z, 0, 0, 0, 0.3, 1, 2.5, _c1.r, _c1.g, _c1.b, 0.8, _c1.r, _c1.g, _c1.b, 0, 0, 0);
    return true;
  }

  _updatePickups(dt, playing) {
    const G = this.G, P = G.player, t = G.time.t;
    const cam = G.camera.position;
    const inCar = !!P?.vehicle;
    const ref = inCar ? P.vehicle.position : P?.position;
    const reach = inCar ? 2.8 : 1.2;
    const counts = {};
    for (const k in this.pickupMeshes) counts[k] = 0;
    let nb = 0;
    const list = this.pickups;
    for (let i = list.length - 1; i >= 0; i--) {
      const p = list[i];
      if (!p.active) {
        if (p.fixed && t >= p.respawnAt) { p.active = true; p.spawnT = t; }
        else continue;
      }
      if (!p.fixed && t > p.expire) { list.splice(i, 1); continue; }
      // collect
      if (playing && ref && P.alive !== false) {
        const dx = ref.x - p.position.x, dz = ref.z - p.position.z;
        if (dx * dx + dz * dz < reach * reach && Math.abs((ref.y || 0) - p.position.y) < 2.5 && t - p.spawnT > 0.4) {
          if (this._collect(p)) {
            if (p.fixed && p.oneShot) { (this._takenFixed || (this._takenFixed = new Set())).add(p.id); list.splice(i, 1); }
            else if (p.fixed) { p.active = false; p.respawnAt = t + (PICKUP_KINDS[p.kind]?.weapon ? PICKUP_RESPAWN_WEAPON : PICKUP_RESPAWN); }
            else list.splice(i, 1);
            continue;
          }
        }
      }
      // cull far ones
      const cdx = cam.x - p.position.x, cdz = cam.z - p.position.z;
      const d2 = cdx * cdx + cdz * cdz;
      if (d2 > 230 * 230) continue;
      // blink when about to expire
      if (!p.fixed && p.expire - t < 5 && Math.floor(t * 6) % 2 === 0) continue;
      const mesh = this.pickupMeshes[p.kind];
      const ci = counts[p.kind];
      if (ci >= mesh.instanceMatrix.count) continue;
      const pop = Math.min(1, (t - p.spawnT) / 0.35);
      const bob = Math.sin(t * 2.4 + p.phase) * 0.1;
      _q1.setFromAxisAngle(_UP, t * 1.9 + p.phase);
      const sc = pop * (p.kind === 'cash' ? 1.0 : 1.05);
      _m1.compose(_v1.set(p.position.x, p.position.y + 0.85 + bob, p.position.z), _q1, _s1.set(sc, sc, sc));
      mesh.setMatrixAt(ci, _m1);
      counts[p.kind] = ci + 1;
      if (nb < this.beamMesh.instanceMatrix.count) {
        const pulse = 0.75 + 0.25 * Math.sin(t * 3 + p.phase);
        const night = this._night ? 0.55 : 0.4;
        _c1.set(PICKUP_KINDS[p.kind].color).multiplyScalar(pulse * night);
        const near = d2 < 120 * 120;
        _m1.compose(_v1.set(p.position.x, p.position.y + 0.03, p.position.z), _q1.identity(), _s1.set(1, near ? 1 : 0.0001, 1));
        this.beamMesh.setMatrixAt(nb, _m1); this.beamMesh.setColorAt(nb, _c1);
        const gs = 0.9 + 0.15 * Math.sin(t * 3 + p.phase);
        _m1.compose(_v1.set(p.position.x, p.position.y + 0.04, p.position.z), _q1, _s1.set(gs, 1, gs));
        this.glowMesh.setMatrixAt(nb, _m1); this.glowMesh.setColorAt(nb, _c1);
        nb++;
      }
    }
    for (const k in this.pickupMeshes) {
      const m = this.pickupMeshes[k], c = counts[k];
      m.count = c; m.visible = c > 0;
      if (c) m.instanceMatrix.needsUpdate = true;
    }
    for (const m of [this.beamMesh, this.glowMesh]) {
      m.count = nb; m.visible = nb > 0;
      if (nb) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
    }
  }

  // ------------------------------------------------------------ save
  serialize() {
    const w = {};
    for (const id of Object.keys(this.weapons)) w[id] = { ammo: this.weapons[id].ammo | 0, clip: this.weapons[id].clip | 0 };
    return { weapons: w, current: this.current, takenPickups: [...(this._takenFixed || [])] };
  }
  deserialize(o) {
    if (!o || typeof o !== 'object') return;
    if (o.weapons && typeof o.weapons === 'object') {
      const w = { fist: { ammo: 0, clip: 0 } };
      for (const id of Object.keys(o.weapons)) {
        if (!WEAPONS[id] || id === 'fist') continue;
        const s = o.weapons[id] || {}, def = WEAPONS[id];
        const clip = clamp(s.clip | 0, 0, def.mag || def.max || 99), ammo = clamp(s.ammo | 0, 0, def.max || 999);
        if (id === 'grenade' && clip + ammo <= 0) continue;
        w[id] = { clip, ammo };
      }
      this.weapons = w;
    }
    this._cancelReload();
    this.current = this.weapons[o.current] ? o.current : 'fist';
    if (Array.isArray(o.takenPickups)) {
      this._takenFixed = new Set(o.takenPickups.filter((x) => typeof x === 'string').slice(0, 200));
      // drop already-collected one-shot cash pickups
      for (let i = this.pickups.length - 1; i >= 0; i--) { const p = this.pickups[i]; if (p.oneShot && this._takenFixed.has(p.id)) this.pickups.splice(i, 1); }
    }
  }
}
