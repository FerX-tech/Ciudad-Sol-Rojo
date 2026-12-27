// Rigid bodies: everything loose in the city. Boxes with eight contact corners on the ground, walls from the world grid, cars as
// moving boxes and other bodies as spheres; impulses with restitution and Coulomb friction, sleeping when they settle.
//   physics.add({ mesh | kind, half: [x, y, z], mass, x, y, z, quat?, vel?, spin?, life?, e?, mu?, round? }) -> body
//   physics.panel(x, y, z, colour, vehicle, zone)   a piece of bodywork that comes off
//   physics.blast(x, y, z, radius, power)           explosions
// Loose things of the street (boxes, balls, crates...) appear around the player, always the same in the same place. He can push them,
// pick up the light ones (G) and throw them (left click).
import * as THREE from 'three';
import { clamp, makeRng, TAU } from './util.js';

const G0 = 9.81, _v = new THREE.Vector3(), _r = new THREE.Vector3(), _n = new THREE.Vector3(), _t = new THREE.Vector3(), _w = new THREE.Vector3(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), _s = new THREE.Vector3(1, 1, 1), _c = new THREE.Color(), _e = new THREE.Euler();
const CORN = []; for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) CORN.push([x, y, z]);

const col = (g, hex) => { g = g.index ? g.toNonIndexed() : g; _c.set(hex); const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = _c.r; a[i * 3 + 1] = _c.g; a[i * 3 + 2] = _c.b; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.deleteAttribute('uv'); return g; };
const join = (L) => { const g = new THREE.BufferGeometry(); for (const k of ['position', 'normal', 'color']) { const a = []; for (const q of L) a.push(...q.attributes[k].array); g.setAttribute(k, new THREE.Float32BufferAttribute(a, 3)); } return g; };
const box = (w, h, d, c, x = 0, y = 0, z = 0) => col(new THREE.BoxGeometry(w, h, d).translate(x, y, z), c);
const cyl = (a, b, h, c, y = 0, s = 12) => col(new THREE.CylinderGeometry(a, b, h, s).translate(0, y, 0), c);
const ball = (r, cs) => { const g = new THREE.SphereGeometry(r, 14, 10).toNonIndexed(), P = g.attributes.position, a = new Float32Array(P.count * 3); for (let i = 0; i < P.count; i += 3) { const u = Math.atan2(P.getZ(i) + P.getZ(i + 1), P.getX(i) + P.getX(i + 1)), k = ((u / TAU + 1) * 6 | 0) % cs.length; _c.set(cs[k]); for (let j = 0; j < 3; j++) { a[(i + j) * 3] = _c.r; a[(i + j) * 3 + 1] = _c.g; a[(i + j) * 3 + 2] = _c.b; } } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.deleteAttribute('uv'); return g; };

// loose things: half size, mass, bounce, friction, what the hint says
const KINDS = {
  carton: { half: [0.24, 0.18, 0.2], mass: 3, e: 0.1, mu: 0.5, name: 'la caja', geo: () => join([box(0.48, 0.36, 0.4, '#b98a5a'), box(0.485, 0.02, 0.09, '#d9c08a', 0, 0.175), box(0.12, 0.09, 0.405, '#8a6440', 0.1, 0.02)]) },
  crate: { half: [0.36, 0.3, 0.3], mass: 16, e: 0.12, mu: 0.6, name: null, geo: () => join([box(0.66, 0.54, 0.54, '#8a6440'), ...[-0.2, 0, 0.2].flatMap((y) => [box(0.72, 0.13, 0.03, '#b98a58', 0, y, 0.285), box(0.72, 0.13, 0.03, '#b98a58', 0, y, -0.285)]), ...[-1, 1].flatMap((s) => [box(0.05, 0.6, 0.6, '#a37a4a', s * 0.335)])]) },
  can: { half: [0.17, 0.24, 0.17], mass: 5, e: 0.2, mu: 0.45, round: 0.17, name: 'el bidón', geo: () => join([cyl(0.17, 0.17, 0.46, '#d94a35'), cyl(0.175, 0.175, 0.03, '#f4f1ea', 0.12), cyl(0.05, 0.05, 0.04, '#222', 0.25)]) },
  beach: { half: [0.2, 0.2, 0.2], mass: 0.4, e: 0.78, mu: 0.35, round: 0.2, drag: 0.5, name: 'la pelota', geo: () => ball(0.2, ['#ff5d5d', '#ffffff', '#ffd23f', '#ffffff', '#2de2e6', '#ffffff']) },
  foot: { half: [0.115, 0.115, 0.115], mass: 0.45, e: 0.68, mu: 0.4, round: 0.115, drag: 0.12, name: 'el balón', geo: () => ball(0.115, ['#ffffff', '#1d1e21', '#ffffff', '#ffffff', '#1d1e21', '#ffffff']) },
  cone: { half: [0.17, 0.26, 0.17], mass: 2, e: 0.25, mu: 0.6, name: 'el cono', geo: () => join([box(0.36, 0.04, 0.36, '#23262b', 0, -0.24), cyl(0.03, 0.13, 0.46, '#ff7a1a', 0.01), cyl(0.065, 0.085, 0.1, '#ffffff', 0.04)]) },
  sack: { half: [0.26, 0.2, 0.22], mass: 7, e: 0.02, mu: 0.8, name: 'la bolsa', geo: () => join([col(new THREE.IcosahedronGeometry(0.26, 1).scale(1, 0.78, 0.86), '#23262b'), cyl(0.07, 0.03, 0.1, '#33373d', 0.22, 6)]) },
  tyre: { half: [0.31, 0.11, 0.31], mass: 9, e: 0.35, mu: 0.7, name: 'la rueda', geo: () => col(new THREE.TorusGeometry(0.22, 0.1, 8, 18).rotateX(Math.PI / 2), '#1d1e21') },
  chair: { half: [0.24, 0.4, 0.24], mass: 3.5, e: 0.2, mu: 0.45, name: 'la silla', geo: () => join([box(0.46, 0.04, 0.44, '#f4f1ea', 0, 0.02), box(0.46, 0.42, 0.04, '#f4f1ea', 0, 0.2, -0.21), ...[-1, 1].flatMap((a) => [-1, 1].map((b) => box(0.04, 0.42, 0.04, '#d9d4c8', a * 0.2, -0.2, b * 0.18)))]) },
};

export class Physics {
  constructor(G) { this.G = G; this.list = []; this.cells = new Map(); this.held = null; this._t = 0; this.t = 0; this.moved = new Set(); }

  init() {
    const G = this.G; this.low = G.settings?.quality === 'low'; this.root = new THREE.Group(); this.root.name = 'physics'; G.scene.add(this.root);
    this.mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 }); this.cap = this.low ? 26 : 60; this.inst = {};
    for (const k in KINDS) { const m = new THREE.InstancedMesh(KINDS[k].geo(), this.mat, 40); m.count = 0; m.frustumCulled = false; m.castShadow = !this.low; m.receiveShadow = true; this.root.add(m); this.inst[k] = m; }
    G.events?.on?.('player:died', () => { this.held = null; }); G.events?.on?.('player:enteredVehicle', () => this.drop(0)); G.events?.on?.('space', () => this.drop(0));
    G.events?.on?.('vehicle:exploded', ({ position: p }) => p && this.blast(p.x, 0.3, p.z, 11, 13));
    this.ready = true;
  }

  add(o) {
    const K = o.kind ? KINDS[o.kind] : o, h = K.half, m = o.mass || K.mass, i = m / 3, b = { p: new THREE.Vector3(o.x, o.y, o.z), q: o.quat ? o.quat.clone() : new THREE.Quaternion(), v: new THREE.Vector3(), w: new THREE.Vector3(), h, m, I: [i * (h[1] ** 2 + h[2] ** 2), i * (h[0] ** 2 + h[2] ** 2), i * (h[0] ** 2 + h[1] ** 2)],
      r: Math.max(h[0], h[1], h[2]), R: Math.hypot(...h), e: K.e ?? 0.2, mu: K.mu ?? 0.55, round: K.round || 0, drag: K.drag || 0.02, kind: o.kind || null, mesh: o.mesh || null, life: o.life ?? Infinity, t: 0, still: 0, sleep: !!o.sleep, key: o.key || null, onEnd: o.onEnd || null, hitV: null, name: K.name || null };
    if (o.vel) b.v.set(...o.vel); if (o.spin) b.w.set(...o.spin); this.list.push(b);
    if (this.list.length > this.cap) { const k = this.list.findIndex((q) => q.life < Infinity && q !== this.held && q !== b); if (k >= 0) this.remove(this.list[k]); }
    return b;
  }
  remove(b) { const i = this.list.indexOf(b); if (i < 0) return; this.list.splice(i, 1); if (this.held === b) this.held = null; b.gone = true; b.onEnd?.(b); if (b.own) { this.root.remove(b.mesh); b.mesh.geometry.dispose(); b.mesh.material.dispose(); } }

  // bodywork that comes loose: zone 0 front bumper, 1 rear bumper, 2-3 door skin / mirror
  panel(x, y, z, color, v, zone) {
    const w = v.width, side = zone > 1, h = side ? [0.03, 0.26, 0.42] : [w * 0.42, 0.1, 0.09], g = side ? join([box(0.05, 0.5, 0.82, '#ffffff'), box(0.06, 0.04, 0.18, '#202226', 0, 0.12, -0.2)]) : join([box(w * 0.84, 0.17, 0.13, '#ffffff'), box(w * 0.6, 0.07, 0.15, '#202226', 0, -0.03)]);
    const mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color, vertexColors: true, roughness: 0.4, metalness: 0.3 })); mesh.castShadow = !this.low; this.root.add(mesh);
    const a = Math.random() * TAU, b = this.add({ mesh, half: h, mass: 9, e: 0.25, mu: 0.45, x, y, z, quat: _q.setFromEuler(_e.set(0, v.heading, 0)), vel: [v.velocity.x * 0.6 + Math.cos(a) * 2, 2.2 + Math.random() * 2.2, v.velocity.z * 0.6 + Math.sin(a) * 2], spin: [Math.random() * 8 - 4, Math.random() * 8 - 4, Math.random() * 8 - 4], life: 45 }); b.own = true; b.hitV = v; b.hitT = 0.5; return b;
  }
  blast(x, y, z, R, power) { for (const b of this.list) { _v.set(b.p.x - x, b.p.y - y + 0.5, b.p.z - z); const d = _v.length(); if (d > R) continue; const k = power * (1 - d / R) * clamp(6 / (b.m + 3), 0.25, 1.4); _v.multiplyScalar(k / (d + 0.1)); b.v.add(_v); b.w.set(Math.random() * 10 - 5, Math.random() * 10 - 5, Math.random() * 10 - 5); this.wake(b); } }
  wake(b) { if (!b.sleep) { b.still = 0; return; } b.sleep = false; b.still = 0; for (const o of this.list) if (o.sleep && o.p.distanceToSquared(b.p) < 0.9) this.wake(o); }
  impulse(b, jx, jy, jz, rx = 0, ry = 0, rz = 0) { // world impulse at the offset r
    b.v.x += jx / b.m; b.v.y += jy / b.m; b.v.z += jz / b.m; if (!rx && !ry && !rz) return;
    _t.set(ry * jz - rz * jy, rz * jx - rx * jz, rx * jy - ry * jx).applyQuaternion(_q.copy(b.q).conjugate()); _t.set(_t.x / b.I[0], _t.y / b.I[1], _t.z / b.I[2]).applyQuaternion(b.q); b.w.add(_t);
  }
  // contact at offset r with normal n, penetration speed resolved against a surface moving at (sx, sy, sz)
  _contact(b, r, n, e, mu, sx = 0, sy = 0, sz = 0) {
    const vx = b.v.x + b.w.y * r.z - b.w.z * r.y - sx, vy = b.v.y + b.w.z * r.x - b.w.x * r.z - sy, vz = b.v.z + b.w.x * r.y - b.w.y * r.x - sz, vn = vx * n.x + vy * n.y + vz * n.z; if (vn >= 0) return 0;
    const K = (a) => { _t.set(r.y * a.z - r.z * a.y, r.z * a.x - r.x * a.z, r.x * a.y - r.y * a.x).applyQuaternion(_q.copy(b.q).conjugate()); return 1 / b.m + _t.x * _t.x / b.I[0] + _t.y * _t.y / b.I[1] + _t.z * _t.z / b.I[2]; };
    const j = -(1 + (vn < -1 ? e : 0)) * vn / K(n); let tx = vx - n.x * vn, ty = vy - n.y * vn, tz = vz - n.z * vn; const tl = Math.hypot(tx, ty, tz);
    this.impulse(b, n.x * j, n.y * j, n.z * j, r.x, r.y, r.z); if (tl > 0.02) { _w.set(tx / tl, ty / tl, tz / tl); const jt = Math.min(mu * j, tl / K(_w)); this.impulse(b, -_w.x * jt, -_w.y * jt, -_w.z * jt, r.x, r.y, r.z); }
    return -vn;
  }
  _step(b, dt) {
    const W = this.G.world, wet = b.p.y < 500 && W.isWater?.(b.p.x, b.p.z); b.v.y -= G0 * dt; const k = Math.exp(-b.drag * b.v.length() * dt * 0.5); b.v.multiplyScalar(k); b.w.multiplyScalar(Math.exp(-0.35 * dt)); const wl = b.w.length(); if (wl > 26) b.w.multiplyScalar(26 / wl);
    b.p.addScaledVector(b.v, dt); if (wl > 1e-4) b.q.premultiply(_q.setFromAxisAngle(_v.copy(b.w).multiplyScalar(1 / wl), wl * dt)).normalize();
    // water: light things float
    if (wet && b.p.y < -0.2) { const den = b.m / (8 * b.h[0] * b.h[1] * b.h[2] * 1000), sub = clamp((-0.6 - b.p.y + b.h[1]) / (2 * b.h[1]), 0, 1); b.v.y += G0 * sub * Math.min(1.6, 1 / Math.max(0.3, den)) * dt; b.v.multiplyScalar(Math.exp(-2 * sub * dt)); b.w.multiplyScalar(Math.exp(-2 * sub * dt)); if (b.p.y < -5) this.remove(b); return; }
    const gy = this._floor(b); let hit = 0, touch = 0; _n.set(0, 1, 0);
    if (b.round && b.round === b.h[1]) { const d = gy + b.round - b.p.y; if (d > 0) { b.p.y += d; hit = this._contact(b, _r.set(0, -b.round, 0), _n, b.e, b.mu); touch = 4; b.w.multiplyScalar(Math.exp(-0.9 * dt)); } }
    else if (b.p.y - b.R < gy) { let deep = 0; const c = this._cr || (this._cr = CORN.map(() => new THREE.Vector3())); for (let i = 0; i < 8; i++) { c[i].set(CORN[i][0] * b.h[0], CORN[i][1] * b.h[1], CORN[i][2] * b.h[2]).applyQuaternion(b.q); deep = Math.max(deep, gy - b.p.y - c[i].y); } if (deep > 0) { b.p.y += deep * 0.8; for (let it = 0; it < 2; it++) for (let i = 0; i < 8; i++) if (b.p.y + c[i].y < gy + 0.015) { hit = Math.max(hit, this._contact(b, _r.copy(c[i]), _n, b.e, b.mu)); touch++; } } }
    // walls
    const hs = Math.hypot(b.v.x, b.v.z); if (hs > 0.05) { const r = Math.min(b.h[0], b.h[2]) + 0.05, c = W.collideAt?.(b.p.x, b.p.z, r, Math.max(0, b.p.y - b.h[1])); if (c?.hit) { const dx = c.x - b.p.x, dz = c.z - b.p.z, d = Math.hypot(dx, dz); if (d > 1e-4) { b.p.x = c.x; b.p.z = c.z; hit = Math.max(hit, this._contact(b, _r.set(-dx / d * r, 0, -dz / d * r), _n.set(dx / d, 0, dz / d), b.e, b.mu)); } } }
    if (hit > 2.2 && b.t - (b.snd || -9) > 0.12) { b.snd = b.t; this.G.audio?.play?.(b.own ? 'crash' : 'step', { position: b.p, volume: clamp(hit / 14, 0.08, 0.5), pitch: b.own ? 1.5 : clamp(1.7 - b.m * 0.06, 0.6, 1.7) }); }
    if (touch && b.v.lengthSq() < 0.03 && b.w.lengthSq() < 0.12) { if ((b.still += dt) > 0.5) { b.sleep = true; b.v.set(0, 0, 0); b.w.set(0, 0, 0); } } else b.still = 0;
  }
  _floor(b) { const W = this.G.world, y = b.p.y - b.h[1]; if ((y > 0.9 || b.p.x > 560 || b.p.x < -600 || b.p.z < -600) && W.supportAt) { const s = W.supportAt(b.p.x, b.p.z, y + 0.1, 0.1, 0.25); return s.water ? -9 : s.kind === 'ground' ? this._street(b.p.x, b.p.z) : s.y; } return W.isWater?.(b.p.x, b.p.z) ? -9 : this._street(b.p.x, b.p.z); }
  _street(x, z) { const W = this.G.world, k = W._rast ? W._rast(x, z) : 0; return (k === 2 ? 0.15 : k === 7 ? 0.06 : 0) + ((x > 560 || x < -600 || z < -600) && W.terrainHeight ? Math.max(-0.5, W.terrainHeight(x, z)) : 0); }

  // cars are boxes that hardly notice; the body is pushed out through the nearest side
  _cars(b, dt) {
    if (b.on) return; for (const v of this.G.vehicles.list) {
      if (v.type === 'pickup' && !v.exploded && b.m < 25 && this._load(b, v)) return;
      const dx = b.p.x - v.position.x, dz = b.p.z - v.position.z, R = v.radius + b.R; if (dx * dx + dz * dz > R * R || b.p.y - b.h[1] > v.y + v.height || b.p.y + b.h[1] < v.y || v.air && v.y > 3) continue; if (b.hitV === v && (b.hitT -= dt) > 0) continue; b.hitV = null;
      const s = Math.sin(v.heading), c = Math.cos(v.heading), lx = dx * c - dz * s, lz = dx * s + dz * c, r = Math.min(b.h[0], b.h[2]) * 0.95, ex = v.width / 2 + r - Math.abs(lx), ez = v.length / 2 + r - Math.abs(lz); if (ex <= 0 || ez <= 0) continue;
      const sp = Math.hypot(v.velocity.x, v.velocity.z); if (b.sleep && sp < 0.15) continue; this.wake(b); let nx, nz, pen; if (ex < ez) { const q = Math.sign(lx) || 1; nx = c * q; nz = -s * q; pen = ex; } else { const q = Math.sign(lz) || 1; nx = s * q; nz = c * q; pen = ez; }
      b.p.x += nx * pen; b.p.z += nz * pen; const lift = clamp(sp * 0.05, 0, 0.5); _n.set(nx, lift, nz).normalize(); const hit = this._contact(b, _r.set(-nx * r, -b.h[1] * 0.4, -nz * r), _n, 0.25, 0.3, v.velocity.x, 0, v.velocity.z);
      if (hit > 2) { const k = b.m / v.mass; v.velocity.x -= nx * hit * k * 1.2; v.velocity.z -= nz * hit * k * 1.2; if (b.m > 6 && hit > 5) this.G.vehicles._dent?.(v, b.p.x - nx * r, b.p.z - nz * r, clamp(hit * b.m / 600, 0.04, 0.3), clamp(b.p.y - v.y, 0.3, 1.2)); if (b.t - (b.snd || -9) > 0.15) { b.snd = b.t; this.G.audio?.play?.('crash', { position: b.p, volume: clamp(hit * b.m / 160, 0.06, 0.4), pitch: 1.5 }); } }
    }
  }
  // the load bed of a pickup: what falls or is left in it travels with it until a hard knock
  _load(b, v, reach = 0) {
    const s = Math.sin(v.heading), c = Math.cos(v.heading), dx = b.p.x - v.position.x, dz = b.p.z - v.position.z; let x = dx * c - dz * s, z = dx * s + dz * c; const lx = 0.84 + reach, y = b.p.y - v.y;
    if (Math.abs(x) > lx || z > -0.85 + reach * 0.2 || z < -2.5 - reach || !reach && y - b.h[1] < 0.55 || y > 2.6 || b.t < (b.offT || 0)) return false;
    x = clamp(x, -0.8 + b.h[0], 0.8 - b.h[0]); z = clamp(z, -2.46 + b.h[2], -0.9 - b.h[2]); let h = 0.765; const spots = []; for (let i = 0; i < 9; i++) spots.push([[-0.5, 0, 0.5][i % 3], -1.15 - (i / 3 | 0) * 0.5]); spots.sort((p, q) => Math.hypot(p[0] - x, p[1] - z) - Math.hypot(q[0] - x, q[1] - z));
    const top = (px, pz) => { let t = 0.765; for (const o of this.list) if (o !== b && o.on === v && Math.abs(o.lp.x - px) < o.h[0] + b.h[0] - 0.03 && Math.abs(o.lp.z - pz) < o.h[2] + b.h[2] - 0.03) t = Math.max(t, o.lp.y + o.h[1]); return t; }; let best = null; for (const q of spots) { const t = top(...q); if (!best || t < best[2] - 0.05) best = [q[0], q[1], t]; } [x, z, h] = best;
    b.on = v; b.lp = new THREE.Vector3(x, h + b.h[1] + 0.005, z); b.sleep = true; b.v.set(0, 0, 0); b.w.set(0, 0, 0); v.bounceV -= Math.min(0.5, b.m * 0.02); this.G.audio?.play?.('step', { position: b.p, volume: 0.5, pitch: 0.8 }); return true;
  }
  _ride(b) {
    const v = b.on, T = this.G.vehicles.t; if (v.removed) { if (b.job) { b.on = null; b.sleep = false; } else this.remove(b); return; }
    const hit = T - (v._crashT ?? -9) < 0.1 && v._crashD > 55, tip = Math.abs(v.tiltZ || 0) > 0.6 || Math.abs(v.tiltX || 0) > 0.6; if (hit || tip || v.exploded) { b.on = null; b.offT = b.t + 1.2; b.sleep = false; b.still = 0; b.p.y += 0.25; b.v.set(v.velocity.x * 0.9 + Math.random() * 3 - 1.5, 2.6 + Math.random() * 2, v.velocity.z * 0.9 + Math.random() * 3 - 1.5); b.w.set(Math.random() * 6 - 3, Math.random() * 6 - 3, Math.random() * 6 - 3); b.hitV = v; b.hitT = 0.6; return; }
    const B = v.bodyMatrix && this.G.player.vehicle === v ? v.bodyMatrix : v.object.matrixWorld; b.p.copy(b.lp).applyMatrix4(B); b.q.setFromRotationMatrix(B);
  }
  _bodies(b) { for (const o of this.list) { if (o === b || o === this.held || o.sleep && b.sleep) continue; const R = (b.r + o.r) * 0.82; _v.subVectors(b.p, o.p); const d = _v.length(); if (d >= R || d < 1e-4) continue; _v.multiplyScalar(1 / d); const vn = (b.v.x - o.v.x) * _v.x + (b.v.y - o.v.y) * _v.y + (b.v.z - o.v.z) * _v.z, k = 1 / (1 / b.m + 1 / o.m), pen = R - d; if (vn < -0.15 || pen > 0.06) this.wake(o); b.p.addScaledVector(_v, pen * 0.5 * o.m / (b.m + o.m)); if (!o.sleep) o.p.addScaledVector(_v, -pen * 0.5 * b.m / (b.m + o.m)); if (vn < 0) { const j = -1.2 * vn * k; b.v.addScaledVector(_v, j / b.m); if (!o.sleep) o.v.addScaledVector(_v, -j / o.m); } } }
  _people(b) { // the player shoves and kicks, a thing in flight knocks people
    const P = this.G.player; if (P && !P.vehicle && P.alive && b !== this.held && b.t > (b.freeT || 0)) { const dx = b.p.x - P.position.x, dz = b.p.z - P.position.z, d = Math.hypot(dx, dz), R = 0.3 + Math.min(b.h[0], b.h[2]); if (d < R && b.p.y - b.h[1] < P.position.y + 1.7 && b.p.y + b.h[1] > P.position.y) { const nx = dx / (d || 1), nz = dz / (d || 1), sp = Math.max(0, (P.velocity?.x || 0) * nx + (P.velocity?.z || 0) * nz); if (sp > 0.2) { this.wake(b); const k = clamp(9 / (b.m + 4), 0.25, 1.35), kick = b.round ? 1.5 : 1; b.p.x += nx * (R - d) * k; b.p.z += nz * (R - d) * k; const want = sp * k * kick, have = b.v.x * nx + b.v.z * nz; if (want > have) this.impulse(b, nx * (want - have) * b.m, b.round ? sp * 0.28 * b.m : 0, nz * (want - have) * b.m, 0, b.h[1] * 0.3, 0); } if (b.m > 12) { P.position.x -= nx * (R - d) * 0.7; P.position.z -= nz * (R - d) * 0.7; } } }
    const sp = b.v.length(); if (sp < 6 || b.m < 1.5) return; for (const n of this.G.npcs?.list || []) { if (!n.alive || n.bodyOn || n === b.by) continue; if (Math.hypot(n.position.x - b.p.x, n.position.z - b.p.z) < 0.35 + b.r && Math.abs(n.position.y + 1 - b.p.y) < 1) { this.G.npcs.damage?.(n, Math.min(45, sp * b.m * 0.6), b.thrown ? 'player' : null, b.p, { x: b.v.x / sp, z: b.v.z / sp }); b.v.multiplyScalar(-0.2); b.by = n; } }
  }

  // ------------------------------------------------------------------ street clutter
  _stream() {
    const G = this.G, W = G.world, P = G.player.position; if (W.space || P.y > 30) return; const S = 22, R = this.low ? 1 : 2, cx = Math.floor(P.x / S), cz = Math.floor(P.z / S);
    for (const [k, c] of this.cells) if (Math.abs(c.i - cx) > R + 1 || Math.abs(c.j - cz) > R + 1) { for (const b of c.L) if (b !== this.held && !b.gone) this.remove(b); this.cells.delete(k); }
    for (let i = cx - R; i <= cx + R; i++) for (let j = cz - R; j <= cz + R; j++) {
      const k = i + ',' + j; if (this.cells.has(k)) continue; const c = { i, j, L: [] }; this.cells.set(k, c); const r = makeRng((i * 73856093) ^ (j * 19349663) ^ 77); if (r() > 0.42 || this.list.length > this.cap - 8) continue;
      for (let q = 0; q < 6; q++) {
        const x = (i + r()) * S, z = (j + r()) * S, sw = W.isSidewalk(x, z), be = W.isBeach?.(x, z), D = W.districtName?.(x, z) || ''; if (!sw && !be || x > 866 && x < 924 && z > 471 && z < 501 || W.collideCircle(x, z, 0.9).hit || W.nearestDoor?.(x, z, 3.2)) continue;
        const port = /Puerto|Industrial|Ribera|Salinas/.test(D), t = r(), T = be ? (t < 0.6 ? 'beach' : 'chair') : port ? (t < 0.35 ? 'crates' : t < 0.6 ? 'can' : t < 0.8 ? 'tyres' : 'cartons') : t < 0.4 ? 'cartons' : t < 0.62 ? 'sacks' : t < 0.76 ? 'cones' : t < 0.88 ? 'foot' : 'crates', a = r() * TAU, y0 = this._street(x, z);
        const put = (kind, ox, oy, oz, ry = r() * 0.6) => { const K = KINDS[kind]; c.L.push(this.add({ kind, x: x + Math.cos(a) * ox - Math.sin(a) * oz, y: y0 + K.half[1] + oy + 0.003, z: z + Math.sin(a) * ox + Math.cos(a) * oz, quat: new THREE.Quaternion().setFromEuler(_e.set(0, a + ry, 0)), sleep: true })); };
        if (T === 'cartons') { put('carton', -0.27, 0, 0); put('carton', 0.28, 0, 0.03); put('carton', 0, 0.365, 0); if (t < 0.15) put('carton', 0.05, 0.73, 0); } else if (T === 'crates') { put('crate', -0.4, 0, 0, 0); put('crate', 0.38, 0, 0.05, 0.1); if (r() < 0.6) put('crate', -0.02, 0.605, 0, 0.05); }
        else if (T === 'sacks') { put('sack', 0, 0, 0); put('sack', 0.5, 0, 0.1); if (r() < 0.5) put('sack', 0.2, 0, 0.5); } else if (T === 'cones') for (let n = 0; n < 3; n++) put('cone', n * 1.1 - 1.1, 0, 0); else if (T === 'tyres') for (let n = 0; n < 3; n++) put('tyre', 0, n * 0.225, 0); else put(T, 0, 0, 0); break;
      }
    }
  }

  // ------------------------------------------------------------------ hands
  _hands(dt) {
    const G = this.G, P = G.player, I = G.input; if (!P || P.vehicle || !P.alive || G.state.phase !== 'playing' || P.state !== 'foot' || P.swimming || G.state.uiOpen) { if (this.held) this.drop(0); return; }
    const h = this.held; if (h) {
      const s = Math.sin(P.heading), c = Math.cos(P.heading); h.p.lerp(_v.set(P.position.x + s * (0.36 + h.h[2]), P.position.y + 1.12, P.position.z + c * (0.36 + h.h[2])), 1 - Math.exp(-22 * dt)); h.q.slerp(_q.setFromEuler(_e.set(0, P.heading, 0)), 1 - Math.exp(-12 * dt)); h.v.set(0, 0, 0); h.w.set(0, 0, 0); h.sleep = false; P.holding = true;
      if (I.action('fire')) { I.consume?.('fire'); P.playAnim?.('punch'); const a = G.cameraRig?.getAimRay?.()?.dir || _v.set(s, 0.2, c), pw = clamp(26 / (h.m + 2.2), 4.5, 15); this.held = null; P.holding = false; h.thrown = true; h.freeT = h.t + 0.5; h.v.set(a.x * pw + (P.velocity?.x || 0) * 0.6, a.y * pw + 2.4, a.z * pw + (P.velocity?.z || 0) * 0.6); h.w.set(c * 5, 0, -s * 5); }
      else if (I.action('interact')) { I.consume('interact'); this.drop(1); } return;
    }
    P.holding = false; if (G.interiors?.near || G.interiors?.nearUse || P.nearVehicle) { this._hint = null; return; }
    let best = null, bd = 1.25; for (const b of this.list) { if (!b.name || b.m > 10 || b.on && b.job) continue; const d = Math.hypot(b.p.x - P.position.x, b.p.z - P.position.z) + Math.abs(b.p.y - P.position.y - 0.4) * 0.4; if (d < bd) { bd = d; best = b; } }
    if (best !== this._hint) { this._hint = best; if (best && !this._told?.[best.kind]) { (this._told || (this._told = {}))[best.kind] = 1; G.hud?.help?.(`Pulsa [G] para coger {${best.name}} · clic izquierdo para lanzar`, 3200); } }
    if (best && I.action('interact')) { I.consume('interact'); this.held = best; best.on = null; best.life = Infinity; this.wake(best); G.audio?.play?.('step', { position: P.position, volume: 0.4, pitch: 1.4 }); }
  }
  drop(k) {
    const h = this.held; if (!h) return; this.held = null;
    if (k) for (const v of this.G.vehicles.list) { const near = Math.hypot(v.position.x - h.p.x, v.position.z - h.p.z); if (near > 6 || v.wrecked) continue; if (v.type === 'pickup' && this._load(h, v, 1.15)) { this.G.player.holding = false; return; } if (h.kind === 'can' && !v.ext && near < 3.6 && this.G.vida) { this.G.vida.refuel(v, 32); this.remove(h); this.G.player.holding = false; this.G.hud?.notify?.('Bidón vaciado en el depósito'); this.G.audio?.play?.('splash', { volume: 0.3, pitch: 1.6 }); return; } } if (this.G.player) this.G.player.holding = false; h.freeT = h.t + 0.4; h.v.set(0, 0, 0).addScaledVector(this.G.player?.velocity || _v.set(0, 0, 0), 0.6 * k); }

  update(dt) {
    if (!this.ready || !(dt > 0)) return; const G = this.G, P = G.player; this.root.visible = !G.world.space || this.list.some((b) => b.p.y > 500); this._t -= dt; if (this._t <= 0) { this._t = 0.6; if (P) this._stream(); }
    this._hands(dt); const n = Math.min(4, Math.ceil(dt / 0.012)), h = dt / n;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const b = this.list[i]; if (!b) continue; b.t += dt; if (b.t > b.life) { this.remove(b); continue; } if (b === this.held) continue; if (b.on) { this._ride(b); if (b.on || b.gone) continue; } const far = P && Math.hypot(b.p.x - P.position.x, b.p.z - P.position.z) > 70; if (far) continue;
      this._people(b); this._cars(b, dt); if (b.sleep) continue; for (let k = 0; k < n && !b.sleep && !b.gone; k++) this._step(b, h); if (!b.gone) this._bodies(b);
    }
    for (const k in this.inst) this.inst[k].count = 0;
    for (const b of this.list) { if (b.mesh) { b.mesh.position.copy(b.p); b.mesh.quaternion.copy(b.q); if (b.life < Infinity && b.own) b.mesh.visible = b.t < b.life - 0.1; continue; } const m = this.inst[b.kind]; if (m.count >= 40) continue; m.setMatrixAt(m.count++, _m.compose(b.p, b.q, _s)); }
    for (const k in this.inst) { const m = this.inst[k]; m.visible = m.count > 0; if (m.count) m.instanceMatrix.needsUpdate = true; }
  }
}
