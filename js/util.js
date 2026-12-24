// Shared helpers (core). Only depends on three.
import * as THREE from 'three';

export class Events {
  constructor() { this.map = new Map(); }
  on(name, fn) { if (!this.map.has(name)) this.map.set(name, new Set()); this.map.get(name).add(fn); return () => this.off(name, fn); }
  off(name, fn) { this.map.get(name)?.delete(fn); }
  emit(name, payload) {
    const set = this.map.get(name);
    if (!set) return;
    for (const fn of [...set]) {
      try { fn(payload); } catch (e) { console.error(`[event ${name}]`, e); }
    }
  }
}

// Mulberry32 seeded random
export function makeRng(seed = 1337) {
  let a = seed >>> 0;
  const r = () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  r.range = (lo, hi) => lo + (hi - lo) * r();
  r.int = (lo, hi) => Math.floor(lo + (hi - lo + 1) * r());
  r.pick = (arr) => arr[Math.floor(r() * arr.length)];
  r.chance = (p) => r() < p;
  return r;
}

export const clamp = (v, lo, hi) => v < lo ? lo : v > hi ? hi : v;
export const lerp = (a, b, t) => a + (b - a) * t;
export const damp = (a, b, lambda, dt) => lerp(a, b, 1 - Math.exp(-lambda * dt));
export const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const TAU = Math.PI * 2;

// Wrap angle to [-PI, PI]
export function wrapAngle(a) {
  a = (a + Math.PI) % TAU;
  if (a < 0) a += TAU;
  return a - Math.PI;
}
export function dampAngle(a, b, lambda, dt) {
  return a + wrapAngle(b - a) * (1 - Math.exp(-lambda * dt));
}
// heading convention: 0 = +Z, forward = (sin h, 0, cos h)
export const headingToDir = (h, out = new THREE.Vector3()) => out.set(Math.sin(h), 0, Math.cos(h));
export const dirToHeading = (x, z) => Math.atan2(x, z);
export const dist2D = (ax, az, bx, bz) => Math.hypot(ax - bx, az - bz);
export const dist3D = (a, b) => Math.hypot(a.x - b.x, (a.y || 0) - (b.y || 0), a.z - b.z);
// Are two points / entities on the same storey? Use it next to every 2D distance: roofs, aircraft and interiors
// (sky pockets at y = 1000) share x,z with the street below them.
export const sameLevel = (a, b, tol = 3) => Math.abs((a?.y || 0) - (b?.y || 0)) <= tol;
// Height difference that counts for a blast or a noise: 0 within 2 m. Third argument of Math.hypot(dx, dz, levelGap(a, b)).
export const levelGap = (ya, yb) => Math.max(0, Math.abs((ya || 0) - (yb || 0)) - 2);

// Canvas texture helper: draw(ctx, w, h) then returns a THREE.CanvasTexture
export function canvasTexture(w, h, draw, { repeat = false, srgb = true, mipmaps = true } = {}) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  draw(ctx, w, h);
  const tex = new THREE.CanvasTexture(c);
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { tex.wrapS = tex.wrapT = THREE.RepeatWrapping; }
  tex.anisotropy = 4;
  tex.generateMipmaps = mipmaps;
  return tex;
}

// Simple object pool
export class Pool {
  constructor(create) { this.create = create; this.free = []; }
  get() { return this.free.pop() || this.create(); }
  release(o) { this.free.push(o); }
}

export function formatMoney(n) {
  return '$' + Math.floor(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

export function disposeObject(obj) {
  obj.traverse?.((o) => {
    if (o.geometry) o.geometry.dispose();
    if (o.material) {
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) { m.map?.dispose?.(); m.dispose?.(); }
    }
  });
}
