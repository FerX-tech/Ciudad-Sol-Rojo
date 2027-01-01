// SOL ROJO — Puerto Palmera. G.aircraft: planes, helicopters, flight physics, parachute, flight cameras, ambient air
// traffic. Contract: DESIGN-V2.md, sections 6 and 8. Everything is procedural and original.
//
// Map of this file
//   1. modelling kit   Loft (hulls with see-through windows), Builder (wings with hinged surfaces, tubes, primitives)
//   2. liveries        one canvas per paint scheme: side view, wing top, wing bottom
//   3. the aircraft    DEF[type] = { spec, tuning, build(B, lod) }
//   4. cockpit panels  live canvas instruments (only the player's aircraft)
//   5. physics         _plane / _heli, contacts, autopilot
//   6. parachute, cameras, trails, ambient traffic, stands
//
// How it plugs in: vehicles.registerType puts every aircraft in vehicles.list (enter, damage, bullets, radar, explosions);
// v.fuel (0..100) and v.dry work as in the cars: every stand and pad refills it (press G), an empty tank stops the engine and it glides;
// v.air marks it for every other module; cameraRig.registerMode draws the cameras; player.motion drives the parachute;
// G.input.fly() is the only source of flight controls.
import * as THREE from 'three';
import * as LAYOUT from './layout.js';
import { clamp, lerp, damp, makeRng, smoothstep, wrapAngle, dampAngle, TAU } from './util.js';

const { AIRPORT, FLIGHT } = LAYOUT;

/**
 * v.air, read by hud, audio, police, npcs and missions:
 * @typedef {object} AirState
 * @property {'plane'|'heli'} kind
 * @property {number} throttle  0..1 engine power (plane) or collective (heli)
 * @property {number} rotor     0..1 rotor / propeller spin
 * @property {number} pitch     rad, + = nose up
 * @property {number} bank      rad, + = right wing down
 * @property {number} airspeed  m/s, 3D
 * @property {number} agl       m above the support under the aircraft (world.supportAt)
 * @property {boolean} onGround
 * @property {boolean} stalled
 * @property {number} gear      0 up .. 1 down
 * @property {'ok'|'warn'|'hard'} zone  flight envelope, see layout.FLIGHT
 * Also: vy (m/s), smoke (stunt smoke on), light (searchlight on), stall / rotate / top (m/s, for gauges), flaps 0..1.
 */
export const makeAirState = (kind) => ({ kind, throttle: 0, rotor: 0, pitch: 0, bank: 0, airspeed: 0, agl: 0, onGround: true, stalled: false, gear: 1, zone: 'ok', vy: 0, smoke: false, light: false, flaps: 0 });

const G0 = 9.81, HP = Math.PI / 2;
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3(), _e = new THREE.Vector3(), _f = new THREE.Vector3();
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _eu = new THREE.Euler(0, 0, 0, 'YXZ'), _m4 = new THREE.Matrix4(), _col = new THREE.Color();
const UP = new THREE.Vector3(0, 1, 0);

// ============================================================================================ 1. modelling kit
const TEX = 1024, SIDE_H = 340, WING_Y = 680, WING_H = 165;   // livery canvas layout: left side, right side, wing top, wing bottom
const WHITE_UV = [8 / TEX, 1 - 1018 / TEX];                    // a white swatch: parts coloured by vertex colour only
// surface kinds: [roughness, metalness, glow]
const PAINT = [0.3, 0.05, 0], SATIN = [0.55, 0.1, 0], MATTE = [0.9, 0, 0], RUBBER = [0.95, 0, 0], METAL = [0.32, 0.85, 0], CHROME = [0.14, 1, 0], CLOTH = [0.95, 0, 0], GLOW = [0.6, 0, 3.2];
const DARK = '#22252b', TYRE = '#15161a', STEEL = '#aeb4bc', LINING = '#6a6860', SEATC = '#6b3f2a';

// Monotone-ish cubic through the section table: [z, yBottom, yTop, halfWidth, yWidest, exponent], nose first (z falling)
class Loft {
  constructor(rows) { this.rows = rows; this.z0 = rows[0][0]; this.z1 = rows[rows.length - 1][0]; }
  at(z, out = []) {
    const R = this.rows; let i = 0;
    while (i < R.length - 2 && z < R[i + 1][0]) i++;
    const A = R[i], B = R[i + 1], P = R[i - 1] || A, N = R[i + 2] || B, h = B[0] - A[0], t = clamp((z - A[0]) / h, 0, 1);
    const t2 = t * t, t3 = t2 * t;
    for (let k = 1; k < 6; k++) {
      const d = (B[k] - A[k]) / h, dp = P === A ? d : (A[k] - P[k]) / (A[0] - P[0]), dn = N === B ? d : (N[k] - B[k]) / (N[0] - B[0]);
      const m0 = dp * d <= 0 ? 0 : 2 * dp * d / (dp + d), m1 = dn * d <= 0 ? 0 : 2 * dn * d / (dn + d); // harmonic mean: no overshoot
      out[k] = (2 * t3 - 3 * t2 + 1) * A[k] + (t3 - 2 * t2 + t) * h * m0 + (-2 * t3 + 3 * t2) * B[k] + (t3 - t2) * h * m1;
    }
    return out;
  }
  // t 0 = keel, 0.25 = left side, 0.5 = spine (left half only; mirror x for the right)
  pt(z, t, out) {
    const s = this.at(z, this._s || (this._s = [])), th = t * TAU, si = Math.abs(Math.sin(th)), c = Math.cos(th), e = 2 / s[5];
    const x = s[3] * Math.pow(si, e), k = Math.pow(Math.abs(c), e);
    return out.set(x, c > 0 ? s[4] - (s[4] - s[1]) * k : s[4] + (s[2] - s[4]) * k, z);
  }
  nrm(z, t, out) {
    const h = 0.004, zz = clamp(z, this.z1 + 0.002, this.z0 - 0.002);
    this.pt(zz + 0.002, t, _d); this.pt(zz - 0.002, t, _e); _d.sub(_e);
    const ta = clamp(t - h, 0.0005, 0.4995), tb = clamp(t + h, 0.0005, 0.4995);
    this.pt(zz, tb, _e); this.pt(zz, ta, _f); _e.sub(_f);
    out.crossVectors(_e, _d);
    if (out.lengthSq() < 1e-14) return out.set(0, t < 0.25 ? -1 : 1, 0);
    out.normalize();
    if (t < 0.003 || t > 0.497) { out.x = 0; out.normalize(); }
    return out;
  }
  tOfY(z, y) {
    const s = this.at(z, []), up = y > s[4], k = clamp(up ? (y - s[4]) / (s[2] - s[4]) : (s[4] - y) / (s[4] - s[1]), 0, 1), c = Math.pow(k, s[5] / 2);
    return Math.acos(up ? -c : c) / TAU;
  }
  tOfX(z, f) { const s = this.at(z, []); return (Math.PI - Math.asin(Math.pow(clamp(f, 0, 1), s[5] / 2))) / TAU; }
}

// Collects one opaque skinned mesh (all moving parts are bones: a whole aircraft is one draw) and one glass mesh.
class Builder {
  constructor(box, lod) {
    this.lod = lod; this.box = box;                     // box: { z0 (tail), z1 (nose), y0, y1, span, chord: [zLE, length] } of the livery projection
    this.p = []; this.n = []; this.uv = []; this.c = []; this.m = []; this.b = []; this.i = [];
    this.gp = []; this.gn = []; this.gi = [];
    this.bones = [{ name: 'root', pos: [0, 0, 0], q: new THREE.Quaternion() }];
    this.boneIx = { root: 0 };
    this.bone_ = 0;
  }
  bone(name, pos, axis) {                               // axis: hinge direction, becomes the bone's local X
    const q = new THREE.Quaternion(); if (axis) q.setFromUnitVectors(_a.set(1, 0, 0), _b.set(...axis).normalize());
    this.boneIx[name] = this.bones.length; this.bones.push({ name, pos, q });
    return name;
  }
  on(name, fn) { const k = this.bone_; this.bone_ = this.boneIx[name] ?? 0; fn(); this.bone_ = k; }
  sideUV(p, left) {
    const B = this.box, px = clamp((B.z1 - p.z) / (B.z1 - B.z0), 0.002, 0.998) * TEX, py = clamp((B.y1 - p.y) / (B.y1 - B.y0), 0.006, 0.994) * SIDE_H + (left ? 0 : SIDE_H);
    return [px / TEX, 1 - py / TEX];
  }
  wingUV(p, top) {
    const B = this.box, px = clamp((B.span / 2 - p.x) / B.span, 0.002, 0.998) * TEX, py = clamp((B.chord[0] - p.z) / B.chord[1], 0.01, 0.99) * WING_H + WING_Y + (top ? 0 : WING_H);
    return [px / TEX, 1 - py / TEX];
  }
  // four corners, corner normals (outwards); the winding is fixed here from the normals
  quad(P, N, UV, col, mat, glass) {
    _d.subVectors(P[1], P[0]); _e.subVectors(P[2], P[0]); _f.crossVectors(_d, _e);
    if (_f.lengthSq() < 1e-12) { _d.subVectors(P[2], P[0]); _e.subVectors(P[3], P[0]); _f.crossVectors(_d, _e); }
    const flip = _f.dot(N[0]) + _f.dot(N[2]) < 0;
    if (glass && !this.lod) {
      const k = this.gp.length / 3;
      for (let i = 0; i < 4; i++) { this.gp.push(P[i].x, P[i].y, P[i].z); this.gn.push(N[i].x, N[i].y, N[i].z); }
      flip ? this.gi.push(k, k + 2, k + 1, k, k + 3, k + 2) : this.gi.push(k, k + 1, k + 2, k, k + 2, k + 3);
      return;
    }
    if (glass) { UV = null; col = '#16303c'; mat = [0.12, 0.4, 0]; }
    const k = this.p.length / 3; _col.set(col || '#ffffff');
    for (let i = 0; i < 4; i++) {
      this.p.push(P[i].x, P[i].y, P[i].z); this.n.push(N[i].x, N[i].y, N[i].z);
      const u = UV ? UV[i] : WHITE_UV; this.uv.push(u[0], u[1]);
      this.c.push(_col.r, _col.g, _col.b); this.m.push(mat[0], mat[1], mat[2]); this.b.push(this.bone_);
    }
    flip ? this.i.push(k, k + 2, k + 1, k, k + 3, k + 2) : this.i.push(k, k + 1, k + 2, k, k + 2, k + 3);
  }
  // any three.js primitive, flat colour
  geo(g, col, mat = SATIN, pos = [0, 0, 0], rot = null, scale = null) {
    _m4.compose(_a.set(...pos), rot ? _q.setFromEuler(new THREE.Euler(rot[0], rot[1], rot[2], 'YXZ')) : _q.identity(), scale ? _b.set(...scale) : _b.set(1, 1, 1));
    const h = g.clone().applyMatrix4(_m4), P = h.attributes.position, N = h.attributes.normal, I = h.index, k = this.p.length / 3;
    _col.set(col);
    for (let i = 0; i < P.count; i++) {
      this.p.push(P.getX(i), P.getY(i), P.getZ(i)); this.n.push(N.getX(i), N.getY(i), N.getZ(i)); this.uv.push(...WHITE_UV);
      this.c.push(_col.r, _col.g, _col.b); this.m.push(mat[0], mat[1], mat[2]); this.b.push(this.bone_);
    }
    for (let i = 0; i < (I ? I.count : P.count); i++) this.i.push(k + (I ? I.getX(i) : i));
    h.dispose(); g.dispose();
  }
  box3(x, y, z, sx, sy, sz, col, mat, rot) { this.geo(new THREE.BoxGeometry(sx, sy, sz), col, mat, [x, y, z], rot); }
  ball(x, y, z, r, col, mat, scale, seg = 12) { this.geo(new THREE.SphereGeometry(r, this.lod ? 6 : seg, this.lod ? 4 : Math.max(6, seg * 0.7 | 0)), col, mat, [x, y, z], null, scale); }
  tube(p0, p1, r0, r1, col, mat = SATIN, seg = 10, flat = 1) {  // flat < 1: streamlined section (thin across x)
    const A = new THREE.Vector3(...p0), D = new THREE.Vector3(...p1).sub(A), L = D.length();
    const g = new THREE.CylinderGeometry(r1, r0, L, this.lod ? 5 : seg, 1); g.translate(0, L / 2, 0); if (flat !== 1) g.scale(flat, 1, 1);
    g.applyQuaternion(_q2.setFromUnitVectors(UP, D.normalize()));
    this.geo(g, col, mat, p0);
  }
  pipe(pts, r, col, mat = SATIN, seg = 7) {
    if (this.lod) { for (let i = 1; i < pts.length; i++) this.tube(pts[i - 1], pts[i], r, r, col, mat); return; }
    this.geo(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), pts.length * 5, r, seg), col, mat);
  }
  wheel(x, y, z, r, w, hub = STEEL) {
    const g = new THREE.CylinderGeometry(r, r, w, this.lod ? 8 : 20); g.rotateZ(HP); this.geo(g, TYRE, RUBBER, [x, y, z]);
    if (this.lod) return;
    for (const s of [-1, 1]) {
      const t = new THREE.TorusGeometry(r - w * 0.24, w * 0.26, 6, 20); t.rotateY(HP); this.geo(t, TYRE, RUBBER, [x + s * w * 0.42, y, z]);
      const h = new THREE.CylinderGeometry(r * 0.52, r * 0.52, w * 0.2, 12); h.rotateZ(HP); this.geo(h, hub, METAL, [x + s * w * 0.46, y, z]);
      for (let k = 0; k < 5; k++) this.box3(x + s * w * 0.58, y + Math.sin(k * TAU / 5) * r * 0.3, z + Math.cos(k * TAU / 5) * r * 0.3, 0.012, r * 0.13, r * 0.13, DARK, SATIN);
    }
  }
  /**
   * Hull from a Loft. rings: z list (nose first); belt(z): height of the window sill; roof: 0..1 share of the half width that is roof;
   * segs [below the sill, windows, roof]; cell(z, band 0|1|2, y, side) -> 'skin' | 'glass' | null; inner [z1, z0]: lined on the inside.
   */
  hull(L, o) {
    const S = this.lod ? o.segs.map((s) => Math.max(1, Math.ceil(s / 2.4))) : o.segs, J = S[0] + S[1] + S[2];
    const rings = this.lod && o.lodRings ? o.lodRings : o.rings, col = o.col || '#ffffff', mat = o.mat || PAINT;
    const lines = rings.map((z) => {
      let b = clamp(L.tOfY(z, o.belt(z)), 0.1, 0.42), r = clamp(o.roofY && o.roofY(z) ? L.tOfY(z, o.roofY(z)) : L.tOfX(z, typeof o.roof === 'function' ? o.roof(z) : o.roof), b + 0.02, 0.492);
      const t = []; for (let j = 0; j <= J; j++) t.push(j <= S[0] ? b * j / S[0] : j <= S[0] + S[1] ? lerp(b, r, (j - S[0]) / S[1]) : lerp(r, 0.5, (j - S[0] - S[1]) / S[2]));
      return t;
    });
    const band = (j) => (j < S[0] ? 0 : j < S[0] + S[1] ? 1 : 2);
    const kind = (i, j, side) => {
      if (i < 0 || j < 0 || i >= rings.length - 1 || j >= J) return 'skin';
      const z = (rings[i] + rings[i + 1]) / 2; L.pt(z, (lines[i][j] + lines[i][j + 1] + lines[i + 1][j] + lines[i + 1][j + 1]) / 4, _c);
      return o.cell ? o.cell(z, band(j), _c.y, side) : 'skin';
    };
    const mk = (i, j, side, off) => {
      const p = L.pt(rings[i], lines[i][j], new THREE.Vector3()), n = L.nrm(rings[i], lines[i][j], new THREE.Vector3());
      p.x *= side; n.x *= side; if (off) p.addScaledVector(n, -off);
      return [p, n];
    };
    for (const side of [1, -1]) for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < J; j++) {
      const k = kind(i, j, side); if (!k) continue;
      const C = [mk(i, j, side), mk(i, j + 1, side), mk(i + 1, j + 1, side), mk(i + 1, j, side)], P = C.map((c) => c[0]), N = C.map((c) => c[1]);
      if (k === 'glass') { this.quad(P, N, null, null, null, true); continue; }
      this.quad(P, N, o.flat ? null : P.map((p) => this.sideUV(p, side > 0)), typeof k === 'string' && k[0] === '#' ? k : col, mat);
      const zm = (rings[i] + rings[i + 1]) / 2;
      if (this.lod || !o.inner || zm > o.inner[0] || zm < o.inner[1]) continue;
      const D = [mk(i, j, side, 0.035), mk(i, j + 1, side, 0.035), mk(i + 1, j + 1, side, 0.035), mk(i + 1, j, side, 0.035)], Q = D.map((c) => c[0]);
      this.quad(Q, N.map((n) => n.clone().negate()), null, band(j) === 2 ? '#a39c8c' : band(j) === 1 ? o.pillar || '#8b8577' : o.lining || LINING, MATTE);
      // window reveals: close the gap between skin and lining
      const nb = [[i - 1, j, 0, 1], [i, j + 1, 1, 2], [i + 1, j, 2, 3], [i, j - 1, 3, 0]];
      for (const [ii, jj, a, b] of nb) {
        if (jj < 0 || jj >= J || kind(ii, jj, side) === 'skin' || ii < 0 || ii >= rings.length - 1) continue;
        const mid = _a.addVectors(P[a], P[b]).multiplyScalar(0.5).clone(), cen = P[0].clone().add(P[1]).add(P[2]).add(P[3]).multiplyScalar(0.25), n = mid.sub(cen).normalize();
        this.quad([P[a], P[b], Q[b], Q[a]], [n, n, n, n], null, o.frame || '#55534e', SATIN);
      }
    }
    // caps: horizontal slats, so a window band can run right across a blunt nose
    for (const [i, on, s] of [[0, o.capFront, 1], [rings.length - 1, o.capBack, -1]]) if (on) {
      const n = new THREE.Vector3(0, 0, s), N = [n, n, n, n];
      for (let j = 0; j < J; j++) { const a = mk(i, j, 1)[0], b = mk(i, j + 1, 1)[0], c = mk(i, j + 1, -1)[0], d = mk(i, j, -1)[0]; const g = s > 0 && o.capGlass && band(j) === 1; this.quad([a, b, c, d], N, on === '#ffffff' ? [a, b, c, d].map((p) => this.sideUV(p, true)) : null, on, mat, g); }
    }
  }
  // Frame strip lying on a loft: pts [[z, t], ...]
  rib(L, pts, w, col, mat = SATIN, side = 1, out = 0.012) {
    if (this.lod) return;
    const P = pts.map(([z, t]) => { const p = L.pt(z, t, new THREE.Vector3()), n = L.nrm(z, t, new THREE.Vector3()); p.x *= side; n.x *= side; return [p, n]; });
    // the sideways direction belongs to the point, not to the piece: consecutive pieces share their edge and leave no seam
    const S = P.map(([, n], i) => P[Math.min(P.length - 1, i + 1)][0].clone().sub(P[Math.max(0, i - 1)][0]).normalize().cross(n).normalize().multiplyScalar(w / 2));
    for (let i = 0; i < P.length - 1; i++) {
      const [p, n] = P[i], [q, m] = P[i + 1], s0 = S[i], s1 = S[i + 1];
      const o = (v, k, s, h) => v.clone().addScaledVector(k, h).add(s), ns = (s, k) => s.clone().multiplyScalar(k).normalize();
      const a = o(p, n, s0, out), b = o(q, m, s1, out), c = o(q, m, s1.clone().negate(), out), e = o(p, n, s0.clone().negate(), out);
      const a2 = o(p, n, s0, -0.046), b2 = o(q, m, s1, -0.046), c2 = o(q, m, s1.clone().negate(), -0.046), e2 = o(p, n, s0.clone().negate(), -0.046), nn = n.clone().negate();
      this.quad([a, b, c, e], [n, m, m, n], null, col, mat); this.quad([a2, b2, c2, e2], [nn, nn, nn, nn], null, col, mat);
      this.quad([a, b, b2, a2], Array(4).fill(ns(s0, 1)), null, col, mat); this.quad([e, c, c2, e2], Array(4).fill(ns(s0, -1)), null, col, mat);
    }
  }
  /**
   * Wing, tail or fin with hinged trailing edge. secs: [[x, y, zLeadingEdge, chord, thickness], ...] root to tip (left side).
   * o: { side: 1 | -1, n: thickness direction, split: hinge at this share of the chord, ctl(k): bone name for the span cell k or null,
   *      uv: 'wing' | 'side' | null, col, camber, cap }
   */
  surf(secs, o = {}) {
    const side = o.side || 1, NN = new THREE.Vector3(...(o.n || [0, 1, 0])); if (o.mirrorN !== false) NN.x *= side;
    const T = (s) => 5 * (0.2969 * Math.sqrt(s) - 0.126 * s - 0.3516 * s * s + 0.2843 * s ** 3 - 0.1036 * s ** 4), dT = (s) => (T(Math.min(1, s + 0.004)) - T(Math.max(0, s - 0.004))) / (Math.min(1, s + 0.004) - Math.max(0, s - 0.004));
    const split = o.split || 0.72, cam = o.camber ?? 0.02;
    const main = this.lod ? [0, 0.08, 0.4, split] : [0, 0.012, 0.045, 0.11, 0.22, 0.38, 0.55, split], tail = this.lod ? [split, 1] : [split + 0.012, (split + 1) / 2, 1];
    const pt = (S, s, top) => {
      const h = (top ? 1 : -1) * T(s) * S[4] * S[3] + cam * S[3] * Math.sin(Math.PI * Math.min(1, s * 1.1)) * 0.9;
      return new THREE.Vector3(S[0] * side, S[1], S[2] - s * S[3]).addScaledVector(NN, h);
    };
    const nr = (S, s, top) => { const n = NN.clone().multiplyScalar(top ? 1 : -1); n.z += Math.min(4, dT(Math.max(0.004, s)) * S[4]); return n.normalize(); };
    const uvs = (P, top) => (o.uv === 'wing' ? P.map((p) => this.wingUV(p, top)) : o.uv === 'side' ? P.map((p) => this.sideUV(p, NN.x === 0 ? side > 0 : (top ? 1 : -1) * Math.sign(NN.x) > 0)) : null);
    const col = o.col || '#ffffff', mat = o.mat || PAINT;
    const strip = (A, B, ss) => {
      for (const top of [true, false]) for (let i = 0; i < ss.length - 1; i++) {
        const P = [pt(A, ss[i], top), pt(B, ss[i], top), pt(B, ss[i + 1], top), pt(A, ss[i + 1], top)];
        this.quad(P, [nr(A, ss[i], top), nr(B, ss[i], top), nr(B, ss[i + 1], top), nr(A, ss[i + 1], top)], uvs(P, top), col, mat);
      }
    };
    const wall = (A, B, s, d) => { const n = new THREE.Vector3(0, 0, d); this.quad([pt(A, s, true), pt(B, s, true), pt(B, s, false), pt(A, s, false)], [n, n, n, n], null, o.gap || '#2b2f36', SATIN); };
    const cap = (S, ss, d) => { const n = new THREE.Vector3((secs[1][0] - secs[0][0]) * side, secs[1][1] - secs[0][1], 0).normalize().multiplyScalar(d); for (let i = 0; i < ss.length - 1; i++) { const P = [pt(S, ss[i], true), pt(S, ss[i + 1], true), pt(S, ss[i + 1], false), pt(S, ss[i], false)]; this.quad(P, [n, n, n, n], uvs(P, true), col, mat); } };
    for (let k = 0; k < secs.length - 1; k++) {
      const A = secs[k], B = secs[k + 1], ctl = o.ctl ? o.ctl(k) : null;
      strip(A, B, main);
      if (ctl) {
        wall(A, B, split, -1);
        if (this.boneIx[ctl] === undefined) { const a = pt(A, split, true), b = pt(B, split, true), a2 = pt(A, split, false); this.bone(ctl, [(a.x + b.x) / 2, (a.y + b.y + 2 * a2.y) / 4 + (a.y - a2.y) * 0.25, (a.z + b.z) / 2], side > 0 || o.fin ? [b.x - a.x, b.y - a.y, b.z - a.z] : [a.x - b.x, a.y - b.y, a.z - b.z]); }
        this.on(ctl, () => { strip(A, B, tail); wall(A, B, tail[0], 1); cap(A, tail, -1); cap(B, tail, 1); });
      } else strip(A, B, [split, ...tail.slice(1)]);
    }
    cap(secs[secs.length - 1], [...main, ...tail.slice(1)], 1);
  }
  blade(ang, r0, r1, chord, col, tip, o = {}) { // propeller (axis z) or rotor (axis y) blade around the current bone's origin; needs `at`
    const g = new THREE.BoxGeometry(chord, r1 - r0, o.th || 0.035, 1, this.lod ? 1 : 6, 1), P = g.attributes.position;
    for (let i = 0; i < P.count; i++) {
      const k = P.getY(i) / (r1 - r0) + 0.5, w = o.rotor ? 1 : (0.55 + 1.5 * k * (1 - k) + 0.12 * (1 - k)) , tw = o.rotor ? 0.06 : lerp(0.95, 0.3, k), x = P.getX(i) * w, z = P.getZ(i) * (o.rotor ? 1 : lerp(1.6, 0.5, k));
      P.setXYZ(i, x * Math.cos(tw) - z * Math.sin(tw), P.getY(i) + (r0 + r1) / 2, x * Math.sin(tw) + z * Math.cos(tw));
    }
    g.computeVertexNormals();
    if (o.rotor) { g.rotateX(HP); g.rotateY(ang); } else g.rotateZ(ang);
    this.geo(g, col, SATIN, o.at);
    if (tip) { const L = (r1 - r0) * 0.09, t = new THREE.BoxGeometry(chord * (o.rotor ? 1.02 : 0.62), L, (o.th || 0.035) * 1.15); t.translate(0, r1 - L / 2, 0); if (o.rotor) { t.rotateX(HP); t.rotateY(ang); } else { t.rotateY(-0.33); t.rotateZ(ang); } this.geo(t, tip, SATIN, o.at); }
  }
  // blinking lights are bones: scale 0 = off
  lamp(name, x, y, z, r, col, glow = 5) { if (this.lod) return; this.bone(name, [x, y, z]); this.on(name, () => { this.ball(x, y, z, r, col, [0.5, 0, glow], null, 8); }); }
  seat(x, y, z, col = SEATC, w = 0.46) {
    if (this.lod) return;
    this.box3(x, y - 0.09, z, w, 0.14, 0.48, col, CLOTH); this.box3(x, y + 0.27, z - 0.27, w, 0.66, 0.12, col, CLOTH, [-0.12, 0, 0]);
    for (const s of [-1, 1]) { this.box3(x + s * w * 0.44, y - 0.03, z + 0.01, 0.05, 0.1, 0.46, col, CLOTH); this.box3(x + s * w * 0.42, y + 0.27, z - 0.24, 0.06, 0.58, 0.13, col, CLOTH, [-0.12, 0, 0]); }
    this.box3(x, y + 0.7, z - 0.33, 0.26, 0.17, 0.09, col, CLOTH, [-0.12, 0, 0]);
    this.box3(x, y - 0.24, z - 0.02, 0.3, 0.18, 0.4, DARK, SATIN);
  }
  pilot(x, y, z, shirt = '#e9e4d6') { // simple pilot for scripted flights (Daniel has his own body): bone scale 0 hides him
    if (this.lod) return;
    this.bone('pilot', [x, y, z]);
    this.on('pilot', () => {
      this.ball(x, y + 0.3, z - 0.1, 0.2, shirt, CLOTH, [1, 1.5, 0.75]); this.ball(x, y + 0.75, z - 0.07, 0.115, '#c58a62', MATTE, [0.92, 1.15, 1]);
      this.ball(x, y + 0.82, z - 0.08, 0.125, '#273246', SATIN, [1, 0.62, 1.05]); this.box3(x, y + 0.79, z + 0.06, 0.18, 0.02, 0.1, '#11151c', SATIN);
      for (const s of [-1, 1]) { this.tube([x + s * 0.19, y + 0.46, z - 0.1], [x + s * 0.22, y + 0.22, z + 0.12], 0.06, 0.05, shirt, CLOTH, 7); this.tube([x + s * 0.22, y + 0.22, z + 0.12], [x + s * 0.1, y + 0.26, z + 0.36], 0.05, 0.04, '#c58a62', MATTE, 7); this.tube([x + s * 0.1, y + 0.02, z + 0.02], [x + s * 0.11, y + 0.04, z + 0.42], 0.09, 0.07, '#2b3040', CLOTH, 7); this.tube([x + s * 0.11, y + 0.04, z + 0.42], [x + s * 0.11, y - 0.36, z + 0.55], 0.07, 0.05, '#2b3040', CLOTH, 7); this.ball(x + s * 0.12, y + 0.76, z - 0.07, 0.045, '#d8452f', SATIN); }
    });
  }
  finish() {
    const g = new THREE.BufferGeometry(), F = (a, n) => new THREE.Float32BufferAttribute(a, n);
    g.setAttribute('position', F(this.p, 3)); g.setAttribute('normal', F(this.n, 3)); g.setAttribute('uv', F(this.uv, 2)); g.setAttribute('color', F(this.c, 3)); g.setAttribute('aMat', F(this.m, 3));
    const n = this.p.length / 3;
    if (!this.lod) {
      const si = new Uint8Array(n * 4), sw = new Uint8Array(n * 4);
      for (let i = 0; i < n; i++) { si[i * 4] = this.b[i]; sw[i * 4] = 255; }
      g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4, true));
    }
    g.setIndex(this.i); g.computeBoundingSphere();
    let glass = null;
    if (this.gp.length) { glass = new THREE.BufferGeometry(); glass.setAttribute('position', F(this.gp, 3)); glass.setAttribute('normal', F(this.gn, 3)); glass.setIndex(this.gi); glass.computeBoundingSphere(); }
    return { body: g, glass, bones: this.bones, tris: this.i.length / 3 };
  }
}

// ============================================================================================ 2. liveries
const FONT = "'Barlow Condensed','Arial Narrow',Arial,sans-serif";
// paint(pen): pen.side((c, s) => ...) draws in metres (z, y) on both flanks; pen.text(str, z, y, size, col) reads correctly on both
class Pen {
  constructor(ctx, box, k) { this.c = ctx; this.B = box; this.k = k; this.s = 1; }
  side(fn) {
    const { c, B, k } = this;
    for (const s of [1, -1]) {
      this.s = s; this.oy = s > 0 ? 0 : SIDE_H; this.sx = TEX / (B.z1 - B.z0); this.sy = SIDE_H / (B.y1 - B.y0);
      c.save(); c.setTransform(k, 0, 0, k, 0, 0); c.beginPath(); c.rect(0, this.oy, TEX, SIDE_H); c.clip();
      c.setTransform(-this.sx * k, 0, 0, -this.sy * k, B.z1 * this.sx * k, (this.oy + B.y1 * this.sy) * k);
      fn(c, s); c.restore();
    }
  }
  fill(col) { const c = this.c; c.save(); c.setTransform(this.k, 0, 0, this.k, 0, 0); c.fillStyle = col; c.fillRect(0, this.oy, TEX, SIDE_H); c.restore(); }
  px(z, y) { return [(this.B.z1 - z) * this.sx, this.oy + (this.B.y1 - y) * this.sy]; }
  text(str, z, y, size, col, o = {}) {
    const c = this.c, [x, yy] = this.px(z, y); c.save(); c.setTransform(this.k, 0, 0, this.k, 0, 0); c.translate(x, yy); c.scale(this.s, 1); if (o.rot) c.rotate(o.rot * this.s); c.scale((this.sx / this.sy) * (o.wide || 1), 1);
    c.font = `${o.italic ? 'italic ' : ''}${o.w || 800} ${size * this.sy}px ${FONT}`; c.textAlign = o.align || 'center'; c.textBaseline = 'middle'; if (o.stroke) { c.lineWidth = size * this.sy * 0.18; c.strokeStyle = o.stroke; c.lineJoin = 'round'; c.strokeText(str, 0, 0); } c.fillStyle = col; c.fillText(str, 0, 0); c.restore();
  }
  poly(pts, col) { const c = this.c; c.fillStyle = col; c.beginPath(); pts.forEach((p, i) => (p.length === 2 ? (i ? c.lineTo(...p) : c.moveTo(...p)) : c.bezierCurveTo(...p))); c.closePath(); c.fill(); }
  line(pts, w, col) { const c = this.c; c.strokeStyle = col; c.lineWidth = w; c.beginPath(); pts.forEach((p, i) => (p.length === 2 ? (i ? c.lineTo(...p) : c.moveTo(...p)) : c.bezierCurveTo(...p))); c.stroke(); }
  panels(zs, ys, rects = [], col = 'rgba(20,28,40,0.22)') { // seams, rivets, hatches
    const { B } = this, w = (B.z1 - B.z0) / TEX * 1.3;
    for (const z of zs) { this.line([[z, B.y0], [z, B.y1]], w, col); this.c.save(); this.c.setLineDash([w * 0.8, w * 4]); this.line([[z + w * 4, B.y0], [z + w * 4, B.y1]], w * 0.9, col); this.c.restore(); }
    for (const [y, a, b] of ys) this.line([[a, y], [b, y]], w, col);
    for (const [z, y, dw, dh] of rects) { this.c.strokeStyle = col; this.c.lineWidth = w; this.c.strokeRect(z - dw / 2, y - dh / 2, dw, dh); }
  }
  grime(z0, z1, y, h, col = 'rgba(30,24,20,', a = 0.35) { const c = this.c, g = c.createLinearGradient(z0, 0, z1, 0); g.addColorStop(0, col + a + ')'); g.addColorStop(1, col + '0)'); c.fillStyle = g; c.beginPath(); c.moveTo(z0, y - h * 0.3); c.lineTo(z1, y - h); c.lineTo(z1, y + h); c.lineTo(z0, y + h * 0.3); c.fill(); }
  // wing canvas in metres (x across the span, z along the chord). which: 0 top, 1 bottom
  wing(fn) {
    const { c, B, k } = this;
    for (const w of [0, 1]) { const sx = TEX / B.span, sy = WING_H / B.chord[1], oy = WING_Y + w * WING_H; c.save(); c.setTransform(k, 0, 0, k, 0, 0); c.beginPath(); c.rect(0, oy, TEX, WING_H); c.clip(); c.setTransform(-sx * k, 0, 0, -sy * k, B.span / 2 * sx * k, (oy + B.chord[0] * sy) * k); fn(c, w); c.restore(); }
  }
  wfill(col) { const c = this.c, B = this.B; c.fillStyle = col; c.fillRect(-B.span / 2, B.chord[0] - B.chord[1], B.span, B.chord[1]); }
}
function heron(P, z, y, s, col) { // our own little heron, facing the nose
  P.line([[z + 0.5 * s, y + 0.52 * s], [z + 0.2 * s, y + 0.5 * s], [z + 0.05 * s, y + 0.62 * s, z + 0.02 * s, y + 0.2 * s, z - 0.12 * s, y + 0.12 * s]], 0.06 * s, col);
  P.poly([[z - 0.02 * s, y + 0.2 * s], [z - 0.3 * s, y + 0.2 * s, z - 0.6 * s, y + 0.05 * s, z - 0.75 * s, y - 0.12 * s], [z - 0.4 * s, y - 0.12 * s, z - 0.1 * s, y - 0.1 * s, z - 0.02 * s, y + 0.2 * s]], col);
  P.line([[z - 0.3 * s, y - 0.05 * s], [z - 0.26 * s, y - 0.55 * s]], 0.035 * s, col); P.line([[z - 0.42 * s, y - 0.05 * s], [z - 0.46 * s, y - 0.55 * s]], 0.035 * s, col);
}

// ============================================================================================ 3. the aircraft
const range = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => a + (b - a) * i / n);
const uniq = (a) => [...new Set(a.map((x) => +x.toFixed(3)))].sort((p, q) => q - p);
const mirror = (fn) => { fn(1); fn(-1); };
const gearLeg = (B, name, x, y, z) => B.bone(name, [x, y, z]);

const DEF = {};

// ---------------------------------------------------------------- Garza 2: high-wing trainer
DEF.avioneta = {
  kind: 'plane', label: 'Garza 2', names: ['Garza 2'], mass: 1100,
  L: 7.3, W: 1.7, H: 2.3, nC: 4, colR: 0.85, tipR: 4.6, tipY: 2.3, cg: 1.3,
  seat: [0.31, 1.12, 0.3], seats: [[-0.31, 1.12, 0.3]], door: [1.25, 0, 0.35], eye: [0.31, 1.88, 0.27], engine: { y: 1.3, z: 2.2 }, exhaust: [0.32, 0.95, 1.9],
  hands: { l: [0.44, 1.4, 0.74], r: [0.2, 1.4, 0.74] }, stick: 'yoke',
  stall: 22, rotate: 28, approach: 32, top: 75, thrust: 7, bank: 1.05, pitchUp: 0.55, roll: 1.9, rest: 0.0, wheelZ: -0.36, cam: [11.5, 3.0],
  panel: { z: 1.02, y: 1.4, w: 1.08, h: 0.38, tilt: 0.16, style: 'analog' },
  disc: { z: 2.86, y: 1.24, r: 0.98 }, lights: { l: [5.28, 2.46, 0.05], tail: [0, 2.95, -4.35], beacon: [0, 2.42, 0.1] },
  box: { z0: -4.7, z1: 3.05, y0: 0.25, y1: 3.05, span: 10.8, chord: [0.85, 1.7] },
  liveries: [
    { id: 'garza', a: '#f6f3ea', b: '#14a3a8', c: '#ff6b57', reg: 'PP·G21' },
    { id: 'mango', a: '#fff1d6', b: '#f39a1f', c: '#5b2a6e', reg: 'PP·G08' },
  ],
  paint(P, V) {
    P.side((c) => {
      P.fill(V.a);
      P.poly([[3.1, 1.02], [1.6, 1.0], [-0.6, 1.02, -2.4, 1.3, -3.3, 2.1], [-3.75, 3.1], [-4.8, 3.1], [-4.8, 1.0], [-3, 1.0, -1.2, 0.7, 3.1, 0.86]], V.b);
      P.poly([[3.1, 1.12], [1.5, 1.08], [-0.8, 1.12, -2.3, 1.45, -3.05, 2.15], [-3.45, 3.1], [-3.62, 3.1], [-3.2, 2.1], [-2.4, 1.36, -0.7, 1.05, 1.5, 1.02], [3.1, 1.05]], V.c);
      P.poly([[-4.8, 0.2], [3.1, 0.2], [3.1, 0.62], [-4.8, 0.62]], V.a);
      P.poly([[2.75, 1.78], [0.9, 1.8], [1.3, 1.62], [2.75, 1.52]], '#2a2f36');               // anti-glare on the cowl
      P.panels([2.3, 1.38, -1.35, -2.4, -3.3], [[1.5, 3, 1.4], [0.82, 2.4, -1.3]], [[1.9, 1.22, 0.5, 0.26], [-1.9, 1.45, 0.3, 0.22]]);
      P.line([[0.72, 0.84], [0.72, 1.55], [0.72, 2.05], [-0.1, 2.06], [-0.16, 1.5], [-0.05, 0.84], [0.72, 0.84]], 0.014, 'rgba(20,28,40,.55)');
      P.line([[0.02, 1.36], [0.16, 1.36]], 0.035, '#3c434d');
      P.text(V.reg, -1.72, 1.3, 0.36, V.a, { w: 800, stroke: V.b }); P.text('GARZA 2', 1.85, 1.36, 0.17, V.b, { italic: true });
      heron(P, -3.75, 2.45, 0.62, V.a); P.text('AEROCLUB', -3.98, 1.78, 0.13, V.a);
      for (let y = 1.12; y < 1.4; y += 0.055) P.line([[2.52, y], [2.42, y]], 0.018, '#20242b');
      P.grime(1.9, 0.2, 0.9, 0.07);
    });
    P.wing((c, w) => {
      P.wfill(V.a); const t = (x0, x1, col) => { for (const s of [1, -1]) { c.fillStyle = col; c.fillRect(Math.min(s * x0, s * x1), -2, x1 - x0, 4); } };
      t(4.15, 5.6, V.b); t(3.98, 4.1, V.c); if (w) t(0, 0.0001, V.a);
      for (let x = -5; x <= 5; x += 0.72) P.line([[x, 1], [x, -1]], 0.012, 'rgba(20,28,40,.13)');
      P.line([[-5.4, 0.3], [5.4, 0.3]], 0.012, 'rgba(20,28,40,.2)'); for (const s of [1, -1]) { c.strokeStyle = 'rgba(20,28,40,.3)'; c.lineWidth = 0.016; c.beginPath(); c.arc(s * 1.3, 0.12, 0.09, 0, TAU); c.stroke(); }
      if (!w) { c.fillStyle = 'rgba(30,34,40,.8)'; for (const s of [1, -1]) c.fillRect(s * 0.98 - 0.12, -0.35, 0.24, 1.1); }
    });
  },
  build(B) {
    const L = new Loft([[2.78, 0.99, 1.47, 0.27, 1.24, 2.1], [2.62, 0.9, 1.6, 0.41, 1.24, 2.3], [2.2, 0.8, 1.68, 0.52, 1.25, 2.6], [1.4, 0.74, 1.75, 0.6, 1.26, 2.9], [0.78, 0.72, 2.14, 0.64, 1.3, 3.1], [-0.3, 0.73, 2.19, 0.64, 1.3, 3.1], [-1.05, 0.82, 2.08, 0.55, 1.35, 2.7], [-2.0, 1.0, 1.82, 0.36, 1.42, 2.3], [-3.3, 1.2, 1.68, 0.19, 1.45, 2.1], [-4.45, 1.34, 1.58, 0.06, 1.46, 2]]);
    const pil = [[0.76, 0.69], [-0.16, -0.24]];
    B.hull(L, {
      rings: uniq([...range(2.78, 1.42, 6), 1.42, 1.25, 1.1, 0.95, 0.76, 0.69, 0.45, 0.15, -0.16, -0.24, -0.5, -0.78, -0.95, -1.05, ...range(-1.05, -4.45, 9)]), lodRings: [2.78, 2.2, 1.42, 0.76, -0.24, -0.95, -2, -4.45],
      belt: (z) => lerp(1.56, 1.5, clamp((1.4 - z) / 2, 0, 1)), roof: 0.72, segs: [8, 4, 4], inner: [1.45, -1.05], capFront: '#23272e', capBack: '#ffffff',
      cell: (z, b, y) => {
        if (z < 1.42 && z > 0.76) return b >= 1 && y > 1.66 - (1.42 - z) * 0.1 ? 'glass' : 'skin';           // wraparound windscreen
        if (b === 1 && z < 0.69 && z > -0.95 && !pil.some(([a, c]) => z < a && z > c)) return 'glass';
        if (b === 2 && z < 0.45 && z > -0.16 && y > 2.1) return 'skin';
        return 'skin';
      },
    });
    mirror((s) => { B.rib(L, range(1.4, 0.76, 6).map((z) => [z, L.tOfX(z, 0.72)]), 0.045, '#e8e4da', SATIN, s); });
    // cowl, spinner, exhaust
    B.geo(new THREE.CylinderGeometry(0.27, 0.27, 0.05, 20).rotateX(HP), '#23272e', SATIN, [0, 1.23, 2.79]);
    mirror((s) => { B.ball(s * 0.17, 1.3, 2.72, 0.12, '#0c0e12', MATTE, [1, 0.75, 0.6]); B.tube([s * 0.3, 0.92, 2.0], [s * 0.36, 0.72, 1.75], 0.04, 0.045, '#5b524a', METAL); });
    B.box3(0, 0.84, 2.55, 0.34, 0.12, 0.2, '#0c0e12', MATTE);
    B.bone('prop', [0, 1.24, 2.86]);
    B.on('prop', () => {
      const g = new THREE.SphereGeometry(0.19, 16, 10, 0, TAU, 0, HP); g.rotateX(HP); g.scale(1, 1, 1.7); B.geo(g, '#d9dde2', CHROME, [0, 1.24, 2.82]);
    });
    B.bone('blades', [0, 1.24, 2.86]); B.on('blades', () => { for (let i = 0; i < 2; i++) B.blade(i * Math.PI, 0.1, 0.98, 0.17, '#2a2d33', '#f2c230', { at: [0, 1.24, 2.88] }); });
    // wing with flaps, ailerons and raised heron tips
    mirror((s) => {
      const N = s > 0 ? 'L' : 'R';
      B.surf([[0, 2.23, 0.72, 1.42, 0.14], [0.66, 2.24, 0.72, 1.42, 0.14], [2.7, 2.28, 0.72, 1.42, 0.14], [4.35, 2.32, 0.62, 1.2, 0.13], [4.85, 2.37, 0.5, 0.98, 0.12], [5.12, 2.5, 0.32, 0.76, 0.11], [5.28, 2.76, 0.02, 0.44, 0.1]], { side: s, uv: 'wing', split: 0.73, ctl: (k) => (k === 1 ? 'flap' + N : k === 2 ? 'ail' + N : null) });
      B.tube([s * 0.6, 0.88, 0.3], [s * 2.55, 2.2, 0.32], 0.055, 0.045, '#ffffff', PAINT, 8, 0.45); B.tube([s * 0.6, 0.88, 0.22], [s * 2.55, 2.2, -0.28], 0.042, 0.036, '#ffffff', PAINT, 8, 0.45);
      B.tube([s * 1.75, 1.65, 0.26], [s * 1.8, 2.22, 0.3], 0.02, 0.02, '#ffffff', PAINT, 6);
      // main gear: sprung leg, wheel, spat
      B.pipe([[s * 0.5, 0.84, -0.32], [s * 0.85, 0.62, -0.34], [s * 1.12, 0.3, -0.36]], 0.045, '#ffffff', PAINT);
      B.wheel(s * 1.18, 0.24, -0.36, 0.24, 0.15); B.ball(s * 1.18, 0.34, -0.42, 0.2, B.V.b, PAINT, [0.72, 0.85, 2.05], 14);
      B.box3(s * 0.66, 0.6, 0.62, 0.16, 0.025, 0.22, DARK, MATTE); B.tube([s * 0.55, 0.8, 0.62], [s * 0.66, 0.6, 0.62], 0.014, 0.014, STEEL, METAL, 6);
      // tail
      B.surf([[0.04, 1.52, -3.35, 1.02, 0.1], [1.3, 1.54, -3.52, 0.78, 0.1], [1.62, 1.55, -3.72, 0.5, 0.09]], { side: s, col: '#ffffff', split: 0.6, camber: 0, ctl: (k) => (k === 0 ? 'elev' + N : null), uv: null });
      B.box3(s * 1.45, 1.55, -3.78, 0.3, 0.1, 0.72, B.V.c, PAINT);
    });
    B.surf([[0, 1.62, -2.75, 1.55, 0.07], [0, 1.86, -3.16, 1.24, 0.1], [0, 2.55, -3.62, 0.92, 0.1], [0, 2.92, -3.94, 0.6, 0.1]], { n: [1, 0, 0], uv: 'side', split: 0.6, camber: 0, fin: true, ctl: (k) => (k >= 1 ? 'rud' : null) });
    // nose gear (steers)
    gearLeg(B, 'nose', 0, 0.8, 1.95);
    B.on('nose', () => { B.tube([0, 0.86, 1.98], [0, 0.2, 1.92], 0.035, 0.03, STEEL, METAL); mirror((s) => B.tube([s * 0.09, 0.42, 1.94], [s * 0.09, 0.2, 1.92], 0.016, 0.016, STEEL, METAL, 6)); B.wheel(0, 0.2, 1.92, 0.2, 0.12); B.ball(0, 0.3, 1.87, 0.16, B.V.b, PAINT, [0.72, 0.9, 2.0], 14); });
    // small things
    if (!B.lod) {
      B.pipe([[0, 2.3, -0.6], [0, 2.55, -0.75], [0, 2.62, -0.95]], 0.008, STEEL, METAL, 5); B.tube([-3.1, 2.24, 0.62], [-3.1, 2.22, 1.0], 0.012, 0.01, STEEL, METAL, 6);
      B.ball(0, 0.96, 2.6, 0.09, '#fff6dd', [0.1, 0, 0.6], [1, 1, 0.5]);
      B.seat(0.31, 1.12, 0.3); B.seat(-0.31, 1.12, 0.3); B.box3(0, 0.86, 0.35, 0.92, 0.03, 1.9, '#4a423c', CLOTH); B.box3(0, 1.14, -0.72, 0.8, 0.26, 0.4, '#8a6a4a', CLOTH); B.ball(0.2, 1.34, -0.7, 0.16, '#c9432f', CLOTH, [1.5, 0.8, 0.9]);
      B.box3(0, 1.22, 1.4, 1.08, 0.84, 0.03, '#474a50', MATTE);
      cockpit(B, this.panel, { xs: [0.31, -0.31], yokeZ: 0.76, yokeY: 1.39, floor: 0.84, seatY: 1.12, seatZ: 0.3, ped: 1.22 });
    }
    B.lamp('navL', 5.3, 2.72, 0.0, 0.05, '#ff1408', 1.9); B.lamp('navR', -5.3, 2.72, 0.0, 0.05, '#0cff3a', 1.6); B.lamp('strobe', 0, 2.95, -4.2, 0.06, '#ffffff', 8); B.lamp('beacon', 0, 2.36, 0.1, 0.055, '#ff4a2e', 6); B.lamp('land', 0, 0.96, 2.66, 0.08, '#fff2cf', 7);
    B.pilot(0.31, 1.12, 0.3);
  },
};

// Shared cockpit furniture: coaming, panel frame, yokes or sticks, throttle quadrant, pedals, compass
function cockpit(B, p, o) {
  const st = Math.sin(p.tilt), ct = Math.cos(p.tilt), W = p.w;
  B.box3(0, p.y - 0.02, p.z + 0.09, W + 0.06, p.h + 0.08, 0.14, '#474a50', MATTE, [p.tilt, 0, 0]);
  B.box3(0, p.y + p.h / 2 + 0.045, p.z + 0.05, W + 0.1, 0.035, 0.3, '#3b3a39', MATTE, [0.06, 0, 0]);                 // coaming
  B.box3(0, p.y - p.h / 2 - 0.05, p.z + 0.03, W * 0.96, 0.06, 0.08, '#55585e', SATIN);
  for (let i = 0; i < 9; i++) B.box3(-W * 0.36 + i * W * 0.09, p.y - p.h / 2 - 0.045, p.z - 0.018, 0.014, 0.03, 0.016, i % 4 === 1 ? '#d6402f' : '#c9ccd0', SATIN);
  o.xs.forEach((x, i) => {
    if (o.stick) {
      B.bone('stick' + i, [x, o.floor, o.stickZ]);
      B.on('stick' + i, () => { const top = o.stickTop; B.pipe([[x, o.floor, o.stickZ], [x, (o.floor + top) / 2, o.stickZ + 0.05], [x, top - 0.1, o.stickZ - 0.02]], 0.014, STEEL, METAL); B.tube([x, top - 0.12, o.stickZ - 0.02], [x, top + 0.02, o.stickZ - 0.05], 0.024, 0.027, DARK, MATTE); B.ball(x, top + 0.035, o.stickZ - 0.052, 0.014, '#e0402c', SATIN); });
    } else {
      B.bone('stick' + i, [x, o.yokeY, o.yokeZ]);
      B.on('stick' + i, () => {
        B.tube([x, o.yokeY, o.yokeZ], [x, o.yokeY + 0.01, p.z + 0.02], 0.016, 0.016, STEEL, METAL); B.box3(x, o.yokeY, o.yokeZ, 0.13, 0.06, 0.035, DARK, SATIN);
        for (const s of [-1, 1]) B.pipe([[x + s * 0.05, o.yokeY - 0.01, o.yokeZ], [x + s * 0.12, o.yokeY - 0.02, o.yokeZ - 0.005], [x + s * 0.145, o.yokeY + 0.04, o.yokeZ - 0.015], [x + s * 0.135, o.yokeY + 0.11, o.yokeZ - 0.02]], 0.017, DARK, MATTE);
      });
    }
    for (const s of [-1, 1]) { B.box3(x + s * 0.09, o.floor + 0.12, o.ped, 0.09, 0.13, 0.025, STEEL, METAL, [-0.4, 0, 0]); B.tube([x + s * 0.09, o.floor, o.ped + 0.1], [x + s * 0.09, o.floor + 0.12, o.ped], 0.01, 0.01, DARK, SATIN, 5); }
  });
  if (!o.stick) {
    const q = o.quad || [0, p.y - p.h / 2 - 0.06, p.z - 0.06];
    B.box3(q[0], q[1] - 0.06, q[2] + 0.05, 0.2, 0.12, 0.16, '#2a2d34', SATIN);
    B.bone('thr', [q[0], q[1] - 0.04, q[2]]); B.on('thr', () => { B.tube([q[0] - 0.045, q[1] - 0.04, q[2]], [q[0] - 0.045, q[1] + 0.09, q[2]], 0.007, 0.007, STEEL, METAL, 5); B.ball(q[0] - 0.045, q[1] + 0.1, q[2], 0.022, '#15161a', SATIN); });
    B.tube([q[0], q[1] - 0.04, q[2] + 0.01], [q[0], q[1] + 0.07, q[2] + 0.03], 0.007, 0.007, STEEL, METAL, 5); B.ball(q[0], q[1] + 0.08, q[2] + 0.03, 0.019, '#2f63c8', SATIN); B.tube([q[0] + 0.045, q[1] - 0.04, q[2] + 0.01], [q[0] + 0.045, q[1] + 0.07, q[2] + 0.03], 0.007, 0.007, STEEL, METAL, 5); B.ball(q[0] + 0.045, q[1] + 0.08, q[2] + 0.03, 0.019, '#cf3a2b', SATIN);
  }
  B.ball(0, p.y + p.h / 2 + 0.12, p.z + 0.1, 0.045, '#14161a', SATIN); B.box3(0, p.y + p.h / 2 + 0.12, p.z + 0.062, 0.05, 0.03, 0.02, '#e9e4d6', SATIN);
  // a small plastic flamingo on the coaming: every Puerto Palmera cockpit has one
  if (o.charm !== false) { const x = o.xs[o.xs.length - 1] * 0.95, y = p.y + p.h / 2 + 0.065; B.tube([x, y, p.z + 0.08], [x, y + 0.05, p.z + 0.08], 0.003, 0.003, '#ff7aa8', SATIN, 4); B.ball(x, y + 0.065, p.z + 0.08, 0.022, '#ff5f98', SATIN, [0.7, 0.8, 1.2]); B.pipe([[x, y + 0.07, p.z + 0.06], [x, y + 0.11, p.z + 0.045], [x, y + 0.115, p.z + 0.03]], 0.005, '#ff5f98', SATIN, 5); }
}

// ---------------------------------------------------------------- Libélula: joined-wing stunt biplane
DEF.acrobata = {
  kind: 'plane', label: 'Libélula', names: ['Libélula'], mass: 820, acro: true,
  L: 6.0, W: 1.5, H: 1.9, nC: 4, colR: 0.75, tipR: 3.4, tipY: 1.4, cg: 1.15,
  seat: [0, 0.98, -0.62], seats: [[0, 0.98, 0.42]], door: [1.15, 0, -0.2], eye: [0, 1.78, -0.66], engine: { y: 1.1, z: 1.7 }, exhaust: [0.2, 0.6, 1.3],
  hands: { r: [0, 1.22, -0.2], l: [0.28, 1.18, -0.2] }, stick: 'stick',
  stall: 24, rotate: 30, approach: 34, top: 95, thrust: 10.5, bank: 1.2, pitchUp: 0.75, roll: 3.8, pitchRate: 1.75, rest: 0.17, wheelZ: 1.02, cam: [10, 2.6],
  panel: { z: 0.0, y: 1.32, w: 0.6, h: 0.3, tilt: 0.2, style: 'sport' },
  disc: { z: 2.2, y: 1.13, r: 1.0 }, lights: { l: [3.65, 1.4, 0], tail: [0, 2.3, -3.4], beacon: [0, 2.1, -1.4] },
  box: { z0: -3.8, z1: 2.45, y0: 0.1, y1: 2.4, span: 7.6, chord: [1.5, 2.3] },
  liveries: [{ id: 'libelula', a: '#2b1650', b: '#18c2b8', c: '#ff4f9a', reg: 'PP·L7' }, { id: 'avispa', a: '#17181c', b: '#ffc21c', c: '#ff7a1c', reg: 'PP·L3' }],
  paint(P, V) {
    P.side((c) => {
      P.fill(V.a); const g = c.createLinearGradient(2.4, 0, -3.8, 0); g.addColorStop(0, V.b); g.addColorStop(0.35, V.b); g.addColorStop(0.62, V.c); g.addColorStop(1, V.a);
      P.poly([[2.5, 0.8], [2.5, 1.36], [0.8, 1.42, -1.4, 1.5, -3.9, 1.32], [-3.9, 1.1], [-1.2, 0.72, 0.8, 0.6, 2.5, 0.8]], g);
      for (let i = 0; i < 9; i++) { const z = -0.9 - i * 0.3; P.poly([[z, 1.72], [z - 0.14, 1.72], [z - 0.26, 0.8], [z - 0.12, 0.8]], V.a); }   // segmented dragonfly tail
      P.poly([[2.2, 1.7], [0.9, 1.62], [1.05, 1.46], [2.2, 1.44]], '#14161b');
      P.panels([1.55, 0.95, -1.55, -2.6], [[1.42, 1.5, -1.5]], [[1.8, 1.12, 0.32, 0.3]], 'rgba(0,0,0,.35)');
      P.text('Libélula', 0.55, 1.02, 0.4, '#ffffff', { italic: true, stroke: V.a }); P.text(V.reg, -2.62, 1.24, 0.24, '#ffffff', { stroke: V.a });
      P.poly([[-2.6, 1.55], [-3.3, 2.5], [-3.9, 2.5], [-3.9, 1.5]], V.c); P.line([[-2.7, 1.62], [-3.36, 2.5]], 0.05, '#ffffff'); P.text('7', -3.35, 1.98, 0.42, '#ffffff', { italic: true });
      P.grime(1.35, -0.6, 0.68, 0.06, 'rgba(10,8,8,', 0.5);
    });
    P.wing((c, w) => {
      const g = c.createLinearGradient(-3.8, 0, 3.8, 0); for (const [k, col] of [[0, V.c], [0.18, V.a], [0.42, V.b], [0.58, V.b], [0.82, V.a], [1, V.c]]) g.addColorStop(k, col); P.wfill(g);
      if (w) { for (let i = 0; i < 26; i += 2) { const a = Math.PI * i / 13, b = Math.PI * (i + 1) / 13; P.poly([[0, 0.3], [Math.cos(a) * 9, 0.3 + Math.sin(a) * 9], [Math.cos(b) * 9, 0.3 + Math.sin(b) * 9]], '#fff4e0'); } }
      else { // dragonfly veins
        const r = (n) => { const x = Math.sin(n * 91.7) * 43758.5; return x - Math.floor(x); };
        const ve = (k, u) => [0.42 + u * 3.4, lerp(1.24 - k * 0.27, 0.72 - k * 0.2, u) + Math.sin(u * 3.1) * (0.1 - k * 0.03)]; // vein k at u along the wing
        for (const s of [1, -1]) for (let k = 0; k < 9; k++) {
          P.line(range(0, 1, 16).map((u) => { const [x, z] = ve(k, u); return [s * x, z]; }), k % 4 === 0 ? 0.034 : 0.013, k % 4 === 0 ? 'rgba(255,255,255,.8)' : 'rgba(255,255,255,.42)');
          if (k < 8) for (let i = 0; i < 13; i++) { const u = (i + 0.1 + r(i * 7 + k * 31) * 0.8) / 13, sl = (k % 2 ? -1 : 1) * 0.022 + (r(i * 3 + k * 5) - 0.5) * 0.03, a = ve(k, u), b = ve(k + 1, u + sl); P.line([[s * a[0], a[1]], [s * b[0], b[1]]], 0.011, 'rgba(255,255,255,.3)'); if (r(i + k * 17) > 0.8) { const c = ve(k, u + 0.06), d = ve(k + 1, u + 0.07); P.poly([[s * a[0], a[1]], [s * c[0], c[1]], [s * d[0], d[1]], [s * b[0], b[1]]], 'rgba(255,255,255,.16)'); } }
        }
      }
    });
  },
  build(B) {
    const V = B.V;
    const L = new Loft([[2.12, 0.78, 1.48, 0.35, 1.13, 2], [1.98, 0.68, 1.58, 0.45, 1.13, 2], [1.5, 0.62, 1.63, 0.49, 1.13, 2.1], [0.95, 0.62, 1.6, 0.45, 1.13, 2.4], [0.4, 0.64, 1.55, 0.42, 1.14, 2.5], [-1.2, 0.72, 1.56, 0.38, 1.18, 2.4], [-1.9, 0.82, 1.52, 0.29, 1.22, 2.2], [-2.9, 0.98, 1.4, 0.15, 1.24, 2], [-3.65, 1.08, 1.32, 0.05, 1.22, 2]]);
    B.hull(L, {
      rings: uniq([2.12, 2.05, 1.98, 1.8, 1.5, 1.2, 0.95, 0.88, 0.6, 0.2, -0.2, -0.6, -1.0, -1.2, ...range(-1.2, -3.65, 7)]), lodRings: [2.12, 1.98, 0.95, -0.2, -1.2, -2.4, -3.65],
      belt: () => 1.42, roof: 0.8, segs: [9, 2, 4], inner: [1.0, -1.25], capFront: '#101216', capBack: '#ffffff',
      cell: (z, b, y) => (z < 0.88 && z > -1.2 && b === 2 ? null : 'skin'),
    });
    // bubble canopy with frames
    const C = new Loft([[1.02, 1.5, 1.56, 0.2, 1.5, 2], [0.72, 1.4, 1.84, 0.345, 1.42, 2], [0.25, 1.4, 2.0, 0.395, 1.42, 2.05], [-0.5, 1.4, 2.04, 0.39, 1.42, 2.05], [-1.1, 1.4, 1.88, 0.31, 1.42, 2], [-1.55, 1.44, 1.58, 0.14, 1.46, 2]]);
    B.hull(C, { rings: range(1.02, -1.55, 16), lodRings: [1.02, 0.5, -0.5, -1.55], belt: () => 1.46, roof: 0.6, segs: [1, 5, 5], flat: true, cell: (z, b) => (b === 0 ? null : 'glass') });
    mirror((s) => { B.rib(C, range(1.0, -1.5, 16).map((z) => [z, C.tOfY(z, 1.47)]), 0.05, '#e8e4da', SATIN, s, 0.014); for (const z of [0.7, -0.12, -1.0]) B.rib(C, range(0.27, 0.5, 9).map((t) => [z, t]), 0.045, '#e8e4da', SATIN, s, 0.014); });
    // cowl face with cylinders, spinner
    B.geo(new THREE.TorusGeometry(0.34, 0.09, 10, 28), V.b, PAINT, [0, 1.13, 2.1]); if (!B.lod) for (let i = 0; i < 7; i++) { const a = i * TAU / 7; B.tube([Math.sin(a) * 0.1, 1.13 + Math.cos(a) * 0.1, 2.13], [Math.sin(a) * 0.29, 1.13 + Math.cos(a) * 0.29, 2.13], 0.045, 0.055, '#6a6f78', METAL, 8); }
    B.bone('prop', [0, 1.13, 2.2]); B.on('prop', () => { const g = new THREE.SphereGeometry(0.17, 16, 10, 0, TAU, 0, HP); g.rotateX(HP); g.scale(1, 1, 1.9); B.geo(g, V.c, PAINT, [0, 1.13, 2.14]); });
    B.bone('blades', [0, 1.13, 2.2]); B.on('blades', () => { for (let i = 0; i < 3; i++) B.blade(i * TAU / 3, 0.1, 1.0, 0.18, '#23262b', '#ffffff', { at: [0, 1.13, 2.21] }); });
    mirror((s) => {
      const N = s > 0 ? 'L' : 'R';
      // upper wing sweeps back, lower wing sweeps forward, both meet at one tip plate
      B.surf([[0, 2.16, 1.42, 0.95, 0.12], [0.5, 2.15, 1.38, 0.94, 0.12], [1.4, 2.08, 1.18, 0.88, 0.12], [3.2, 1.88, 0.74, 0.74, 0.12], [3.62, 1.82, 0.62, 0.68, 0.11]], { side: s, uv: 'wing', split: 0.72, camber: 0.004, ctl: (k) => (k === 2 ? 'ail' + N : null) });
      B.surf([[0.3, 0.8, 0.1, 0.98, 0.13], [0.75, 0.82, 0.14, 0.95, 0.13], [3.1, 0.98, 0.5, 0.76, 0.12], [3.62, 1.02, 0.6, 0.7, 0.11]], { side: s, uv: 'wing', split: 0.72, camber: 0.004, ctl: (k) => (k === 1 ? 'ailB' + N : null) });
      B.surf([[3.6, 0.66, 0.4, 0.34, 0.05], [3.63, 0.74, 0.58, 0.64, 0.05], [3.64, 1.0, 0.7, 0.84, 0.05], [3.64, 1.8, 0.72, 0.86, 0.05], [3.63, 2.08, 0.52, 0.66, 0.05], [3.6, 2.2, 0.22, 0.34, 0.05]], { side: s, n: [1, 0, 0], col: V.c, camber: 0 });
      B.tube([s * 0.36, 1.52, 1.1], [s * 0.5, 2.12, 1.05], 0.035, 0.03, '#ffffff', PAINT, 7, 0.4); B.tube([s * 0.4, 1.5, 0.72], [s * 0.5, 2.1, 0.75], 0.03, 0.03, '#ffffff', PAINT, 7, 0.4);
      B.pipe([[s * 0.35, 0.72, 0.95], [s * 0.62, 0.5, 1.0], [s * 0.86, 0.26, 1.02]], 0.05, V.a, PAINT); B.wheel(s * 0.92, 0.22, 1.02, 0.22, 0.13); B.ball(s * 0.92, 0.31, 0.95, 0.18, V.b, PAINT, [0.72, 0.85, 2.1], 14);
      B.surf([[0.03, 1.3, -2.72, 0.86, 0.09], [1.05, 1.32, -2.92, 0.62, 0.09], [1.3, 1.33, -3.08, 0.42, 0.08]], { side: s, col: V.b, split: 0.55, camber: 0, ctl: (k) => (k === 0 ? 'elev' + N : null) });
      B.tube([s * 0.2, 0.68, 1.5], [s * 0.26, 0.55, 1.1], 0.045, 0.05, '#5b524a', METAL);
    });
    B.surf([[0, 1.38, -2.45, 1.2, 0.08], [0, 1.6, -2.72, 1.02, 0.1], [0, 2.1, -3.02, 0.84, 0.1], [0, 2.32, -3.24, 0.56, 0.1]], { n: [1, 0, 0], uv: 'side', split: 0.52, camber: 0, fin: true, ctl: (k) => (k >= 1 ? 'rud' : null) });
    gearLeg(B, 'nose', 0, 0.9, -3.15); B.on('nose', () => { B.pipe([[0, 1.05, -3.0], [0, 0.92, -3.18], [0, 0.82, -3.3]], 0.025, STEEL, METAL); B.wheel(0, 0.8, -3.32, 0.09, 0.06); });
    if (!B.lod) {
      B.tube([0.08, 0.6, 0.4], [0.08, 0.6, -0.4], 0.025, 0.025, STEEL, METAL);                          // smoke pipe
      B.seat(0, 0.98, -0.62, '#7a2b4a', 0.42); B.box3(0, 0.86, 0.42, 0.42, 0.12, 0.44, '#7a2b4a', CLOTH); B.box3(0, 1.1, 0.17, 0.42, 0.5, 0.1, '#7a2b4a', CLOTH, [-0.12, 0, 0]); B.box3(0, 0.7, -0.1, 0.62, 0.03, 2.1, '#22252b', MATTE);
      cockpit(B, this.panel, { xs: [0], stick: true, stickZ: -0.22, stickTop: 1.2, floor: 0.72, ped: 0.12, charm: false }); B.box3(0, 1.1, 0.93, 0.78, 0.84, 0.03, '#474a50', MATTE);
      B.box3(0.33, 1.2, -0.25, 0.05, 0.05, 0.3, '#2a2d34', SATIN); B.bone('thr', [0.31, 1.18, -0.24]); B.on('thr', () => { B.tube([0.31, 1.18, -0.24], [0.31, 1.28, -0.24], 0.008, 0.008, STEEL, METAL, 5); B.ball(0.31, 1.29, -0.24, 0.024, '#e0402c', SATIN); });
    }
    B.lamp('navL', 3.7, 1.42, 0.3, 0.045, '#ff1408', 1.9); B.lamp('navR', -3.7, 1.42, 0.3, 0.045, '#0cff3a', 1.6); B.lamp('strobe', 0, 2.36, -3.45, 0.05, '#ffffff', 8); B.lamp('beacon', 0, 0.6, -0.6, 0.05, '#ff4a2e', 6);
    B.pilot(0, 0.98, -0.62, '#d8452f');
  },
};

// ---------------------------------------------------------------- Marabú R: business jet, twin dorsal engines, V tail
DEF.reactor = {
  kind: 'plane', label: 'Marabú R', names: ['Marabú R'], mass: 7200, jet: true, retract: true,
  L: 14.0, W: 2.4, H: 2.8, nC: 6, colR: 1.15, tipR: 5.9, tipY: 1.5, cg: 1.8,
  seat: [0.42, 1.52, 4.0], seats: [[-0.42, 1.52, 4.0], [0.55, 1.42, 1.5], [-0.55, 1.42, 1.5], [0.55, 1.42, -0.3]], door: [1.75, 0, 2.6], eye: [0.42, 2.3, 3.92], engine: { y: 3.1, z: -3.4 }, exhaust: [0.62, 3.05, -4.7],
  hands: { l: [0.55, 1.8, 4.44], r: [0.29, 1.8, 4.44] }, stick: 'yoke',
  stall: 38, rotate: 50, approach: 54, top: 130, thrust: 9, bank: 1.0, pitchUp: 0.5, roll: 1.6, rest: 0, cam: [21, 5],
  panel: { z: 4.78, y: 1.82, w: 1.34, h: 0.42, tilt: 0.14, style: 'glass' },
  lights: { l: [6.4, 1.7, -2.5] },
  box: { z0: -7.6, z1: 7.2, y0: 0.7, y1: 4.3, span: 13.2, chord: [1.2, 4.6] },
  liveries: [{ id: 'marabu', a: '#f7f5ef', b: '#142a4d', c: '#c9a24b', reg: 'PP·VLC' }, { id: 'noche', a: '#22262e', b: '#0f1116', c: '#e0563f', reg: 'PP·R90' }],
  paint(P, V) {
    P.side((c) => {
      P.fill(V.a);
      P.poly([[7.3, 1.35], [3.5, 1.2, -1, 1.3, -4.4, 2.35], [-6, 2.95, -7, 3.6, -7.8, 4.4], [-7.8, 0.6], [7.3, 0.6]], V.b);
      P.line([[7.3, 1.42], [3.5, 1.27, -1, 1.38, -4.4, 2.44], [-6, 3.05, -7, 3.72, -7.7, 4.4]], 0.07, V.c); P.line([[7.3, 1.56], [3.5, 1.4, -1, 1.55, -4.1, 2.58]], 0.025, V.c);
      P.panels([5.9, 4.95, 3.1, 0.2, -2.4, -4.6, -6], [[2.05, 5.4, -2.6]], [[-3.3, 1.75, 0.7, 0.4], [6.3, 1.5, 0.5, 0.3]], V.id === 'noche' ? 'rgba(255,255,255,.12)' : 'rgba(20,28,40,.2)');
      for (const z of [1.55, 0.6, -0.35, -1.3]) { c.strokeStyle = 'rgba(60,66,76,.8)'; c.lineWidth = 0.045; c.beginPath(); c.roundRect(z - 0.29, 1.93, 0.58, 0.5, 0.14); c.stroke(); }
      c.strokeStyle = 'rgba(30,36,48,.75)'; c.lineWidth = 0.03; c.beginPath(); c.roundRect(2.18, 1.0, 0.82, 1.52, 0.14); c.stroke(); P.line([[2.3, 1.75], [2.52, 1.75]], 0.05, '#7d8590');
      P.text('Marabú R', 3.95, 1.62, 0.3, V.b === '#0f1116' ? '#fff' : V.b, { italic: true, w: 700 }); P.text(V.reg, -3.1, 1.5, 0.4, '#ffffff', { w: 700 });
      P.poly([[-3.9, 3.5], [-2.2, 3.55], [-2.2, 3.4], [-3.9, 3.4]], V.c);
    });
    P.wing((c, w) => { P.wfill(V.id === 'noche' ? '#2a2f38' : '#e4e5e4'); for (const s of [1, -1]) { P.poly([[s * 5.6, 2], [s * 7, 2], [s * 7, -4], [s * 5.6, -4]], V.b); P.line([[s * 5.55, 2], [s * 5.55, -4]], 0.08, V.c); for (let x = 1.4; x < 5.4; x += 0.8) P.line([[s * x, 1.2], [s * x, -3.4]], 0.018, 'rgba(20,28,40,.18)'); P.line([[s * 1, 0.4], [s * 6.4, -2.4]], 0.02, 'rgba(20,28,40,.25)'); } if (!w) { c.fillStyle = 'rgba(30,34,40,.75)'; for (const s of [1, -1]) c.fillRect(s * 1.25 - 0.2, -1.7, 0.4, 2.2); } });
  },
  build(B) {
    const V = B.V;
    const L = new Loft([[7.0, 1.5, 1.62, 0.05, 1.56, 2], [6.75, 1.33, 1.76, 0.22, 1.55, 2], [6.1, 1.12, 1.97, 0.47, 1.55, 2.1], [5.3, 0.97, 2.18, 0.72, 1.58, 2.2], [4.9, 0.93, 2.3, 0.82, 1.62, 2.25], [3.9, 0.87, 2.8, 0.96, 1.72, 2.3], [3.0, 0.85, 2.86, 1.0, 1.76, 2.3], [-2.4, 0.85, 2.86, 1.0, 1.76, 2.3], [-4.2, 1.15, 2.8, 0.78, 1.95, 2.2], [-6.0, 1.75, 2.6, 0.38, 2.15, 2], [-7.2, 2.12, 2.42, 0.1, 2.27, 2]]);
    const wins = [1.55, 0.6, -0.35, -1.3];
    B.hull(L, {
      rings: uniq([7.0, 6.9, 6.75, 6.45, 6.1, 5.7, 5.3, 4.9, 4.62, 4.36, 4.12, 4.06, 3.8, 3.42, 3.0, 2.4, ...wins.flatMap((z) => [z + 0.25, z - 0.25]), -2.4, -3, -3.6, -4.2, -4.8, -5.4, -6, -6.6, -7.2]), lodRings: [7, 6.1, 4.9, 3.9, -2.4, -4.2, -6, -7.2],
      belt: (z) => (z > 3.2 ? 2.06 : 1.97), roof: 0.68, segs: [9, 4, 4], inner: [5.0, -2.4], capBack: '#30343c', lining: '#cfc7b8',
      cell: (z, b, y) => {
        if (z < 4.9 && z > 4.12) return b >= 1 && y > 2.08 ? 'glass' : 'skin';
        if (z < 4.06 && z > 3.42) return b === 1 ? 'glass' : 'skin';
        return b === 1 && y < 2.45 && wins.some((w) => Math.abs(z - w) < 0.2) ? 'glass' : 'skin';
      },
    });
    B.rib(L, range(4.88, 4.1, 6).map((z) => [z, 0.4995]), 0.05, '#e8e4da', SATIN); mirror((s) => B.rib(L, range(4.86, 4.1, 6).map((z) => [z, L.tOfX(z, 0.68)]), 0.05, '#e8e4da', SATIN, s));
    mirror((s) => {
      const N = s > 0 ? 'L' : 'R';
      B.surf([[0.6, 1.02, 1.05, 3.3, 0.12], [1.5, 1.08, 0.5, 2.7, 0.12], [3.2, 1.22, -0.42, 2.0, 0.11], [5.4, 1.42, -1.6, 1.35, 0.1], [6.1, 1.5, -2.0, 1.1, 0.1], [6.36, 1.72, -2.3, 0.85, 0.1], [6.48, 2.4, -2.85, 0.45, 0.1]], { side: s, uv: 'wing', split: 0.74, camber: 0.012, ctl: (k) => (k === 1 ? 'flap' + N : k === 2 ? 'ail' + N : null) });
      B.surf([[0.28, 2.45, -5.0, 1.55, 0.1], [0.55, 2.74, -5.25, 1.42, 0.1], [1.55, 3.82, -6.2, 0.95, 0.1], [1.72, 4.0, -6.42, 0.66, 0.1]], { side: s, n: [-0.73, 0.68, 0], uv: 'side', split: 0.62, camber: 0, ctl: (k) => (k === 1 ? 'elev' + N : null) });
      // engine nacelle over the rear cabin
      const g = new THREE.LatheGeometry([[0.36, 0], [0.42, 0.06], [0.5, 0.3], [0.53, 0.9], [0.5, 1.8], [0.4, 2.5], [0.33, 2.75], [0.29, 2.75], [0.33, 2.3]].map(([r, y]) => new THREE.Vector2(r, -y)), B.lod ? 8 : 24); g.rotateX(HP);
      B.geo(g, V.b, PAINT, [s * 0.62, 3.12, -1.85]); const lip = new THREE.TorusGeometry(0.39, 0.045, 8, 26); B.geo(lip, '#d9dde2', CHROME, [s * 0.62, 3.12, -1.87]);
      const inn = new THREE.CylinderGeometry(0.37, 0.3, 0.7, 20, 1, true); inn.scale(-1, 1, 1); inn.rotateX(HP); B.geo(inn, '#5a606a', METAL, [s * 0.62, 3.12, -2.18]);
      const back = new THREE.CircleGeometry(0.31, 18); back.rotateY(Math.PI); B.geo(back, '#1a1310', MATTE, [s * 0.62, 3.12, -4.3]);
      B.bone('fan' + N, [s * 0.62, 3.12, -2.35]); B.on('fan' + N, () => { const d = new THREE.CircleGeometry(0.36, 20); B.geo(d, '#14161a', SATIN, [s * 0.62, 3.12, -2.42]); if (!B.lod) for (let i = 0; i < 14; i++) { const q = new THREE.BoxGeometry(0.05, 0.26, 0.02); q.translate(0, 0.21, 0); q.rotateY(0.6); q.rotateZ(i * TAU / 14); B.geo(q, '#8d949e', METAL, [s * 0.62, 3.12, -2.38]); } const cone = new THREE.ConeGeometry(0.1, 0.2, 12); cone.rotateX(HP); B.geo(cone, '#e6e2d6', SATIN, [s * 0.62, 3.12, -2.28]); });
      B.box3(s * 0.34, 2.86, -3.0, 0.5, 0.2, 1.7, '#ffffff', PAINT, [0, 0, s * 0.35]);
      // main gear
      gearLeg(B, 'gear' + N, s * 1.55, 1.02, -0.75); B.on('gear' + N, () => { B.tube([s * 1.55, 1.05, -0.75], [s * 1.55, 0.3, -0.75], 0.07, 0.05, STEEL, METAL); B.tube([s * 1.15, 1.0, -0.75], [s * 1.52, 0.5, -0.75], 0.03, 0.03, STEEL, METAL, 6); B.wheel(s * 1.42, 0.3, -0.75, 0.3, 0.17); B.wheel(s * 1.68, 0.3, -0.75, 0.3, 0.17); });
    });
    gearLeg(B, 'nose', 0, 1.1, 4.75); B.on('nose', () => { B.tube([0, 1.15, 4.8], [0, 0.24, 4.72], 0.055, 0.045, STEEL, METAL); B.tube([0, 0.95, 5.15], [0, 0.55, 4.76], 0.025, 0.025, STEEL, METAL, 6); B.wheel(0.11, 0.23, 4.72, 0.23, 0.12); B.wheel(-0.11, 0.23, 4.72, 0.23, 0.12); if (!B.lod) B.ball(0, 0.72, 4.86, 0.07, '#fff6dd', [0.1, 0, 0.6]); });
    if (!B.lod) {
      B.box3(0, 1.08, 1.2, 1.5, 0.04, 7.2, '#5b4a3e', CLOTH); B.box3(0, 1.8, 3.35, 1.72, 1.4, 0.05, '#cfc7b8', SATIN); B.box3(0, 1.72, 3.32, 0.62, 1.3, 0.08, '#4a4038', SATIN);
      B.seat(0.42, 1.52, 4.0, '#2b2e36', 0.5); B.seat(-0.42, 1.52, 4.0, '#2b2e36', 0.5); for (const [x, z] of [[0.55, 1.5], [-0.55, 1.5], [0.55, -0.3], [-0.55, -0.3]]) B.seat(x, 1.42, z, '#d9c7a4', 0.52);
      B.box3(0.6, 1.62, 0.62, 0.5, 0.04, 0.6, '#5a3a22', SATIN); B.ball(0.6, 1.7, 0.6, 0.05, '#e8b13a', SATIN, [1, 1.4, 1]);
      B.box3(0, 1.3, 4.35, 0.26, 0.42, 0.7, '#2a2d34', SATIN);
      B.box3(0, 1.55, 4.98, 1.5, 1.1, 0.03, '#474a50', MATTE);
      cockpit(B, this.panel, { xs: [0.42, -0.42], yokeZ: 4.46, yokeY: 1.79, floor: 1.1, ped: 4.95, quad: [0, 1.56, 4.3] });
    }
    B.lamp('navL', 6.5, 2.3, -3.0, 0.06, '#ff1408', 1.9); B.lamp('navR', -6.5, 2.3, -3.0, 0.06, '#0cff3a', 1.6); B.lamp('strobe', 0, 2.3, -7.25, 0.07, '#ffffff', 8); B.lamp('beacon', 0, 2.92, 0.4, 0.07, '#ff4a2e', 6); B.lamp('land', 0, 0.72, 4.92, 0.08, '#fff2cf', 7);
    B.pilot(0.42, 1.52, 4.0);
  },
};

// ---------------------------------------------------------------- Tábano: light helicopter with compound-eye canopy
DEF.heli = {
  kind: 'heli', label: 'Tábano', names: ['Tábano'], mass: 1500,
  L: 4.2, W: 2.0, H: 2.5, nC: 3, colR: 1.05, tipR: 0, rotorR: 4.8, rotorY: 2.95, tail: [0, 1.95, -6.0], cg: 1.6,
  seat: [0.36, 0.98, 0.42], seats: [[-0.36, 0.98, 0.42], [0.36, 0.98, -0.5], [-0.36, 0.98, -0.5]], door: [1.55, 0, 0.35], eye: [0.36, 1.74, 0.36], engine: { y: 2.3, z: -0.9 },
  hands: { r: [0.33, 1.3, 0.78], l: [0.62, 1.05, 0.62] }, stick: 'stick',
  top: 62, climb: 9, sink: 7, tilt: 0.42, yaw: 1.5, cam: [12.5, 3.4],
  panel: { z: 1.22, y: 1.12, w: 1.0, h: 0.34, tilt: 0.32, style: 'heli' },
  main: { y: 2.95, z: 0, r: 4.8 }, 
  box: { z0: -6.5, z1: 2.2, y0: 0.2, y1: 3.1, span: 4, chord: [1, 2] },
  liveries: [{ id: 'coral', a: '#ff5e4d', b: '#fff0dc', c: '#0f6f78', reg: 'PP·T14' }, { id: 'marino', a: '#0f6f78', b: '#f4ead2', c: '#ffb03a', reg: 'PP·T02' }, { id: 'limon', a: '#f5c526', b: '#26303a', c: '#ff5e4d', reg: 'PP·T33' }],
  paint(P, V) {
    P.side((c) => {
      P.fill(V.a);
      P.poly([[2.3, 0.86], [0.9, 0.8, -0.4, 0.95, -1.0, 1.5], [-1.6, 1.85, -3, 1.95, -6.6, 1.95], [-6.6, 1.0], [-1, 0.2], [2.3, 0.2]], V.b);
      P.line([[2.3, 0.94], [0.9, 0.88, -0.45, 1.02, -1.05, 1.58], [-1.65, 1.95, -3, 2.04, -5.0, 2.03]], 0.07, V.c);
      for (let i = 0; i < 4; i++) P.poly([[-4.2 - i * 0.34, 2.4], [-4.36 - i * 0.34, 2.4], [-4.46 - i * 0.34, 1.5], [-4.3 - i * 0.34, 1.5]], V.c);
      P.poly([[-5.4, 2.1], [-6.0, 3.1], [-6.6, 3.1], [-6.6, 1.2], [-5.9, 1.2]], V.c); P.text('T', -6.12, 2.52, 0.42, V.b);
      P.panels([-0.95, -1.7, -3.0], [[1.98, 0.2, -1.6]], [[-0.62, 1.2, 0.5, 0.5], [-0.9, 2.3, 0.6, 0.26]]);
      P.text(V.reg, -2.75, 1.86, 0.26, V.b === '#26303a' ? '#fff' : V.c, { w: 800 }); P.text('Tábano', 0.38, 0.76, 0.2, V.c, { italic: true });
      P.line([[0.9, 0.62], [0.9, 1.9]], 0.018, 'rgba(20,24,30,.5)'); P.line([[-0.2, 0.62], [-0.2, 1.9]], 0.018, 'rgba(20,24,30,.5)'); P.line([[-0.06, 1.0], [0.1, 1.0]], 0.04, '#2b2f36');
      P.grime(-1.4, -3.2, 2.2, 0.16);
    });
    P.wing(() => P.wfill(V.b));
  },
  build(B) {
    const V = B.V;
    const L = new Loft([[2.02, 0.98, 1.18, 0.1, 1.08, 2], [1.92, 0.78, 1.4, 0.36, 1.06, 2], [1.6, 0.58, 1.72, 0.62, 1.05, 2.1], [1.1, 0.48, 2.0, 0.8, 1.1, 2.2], [0.4, 0.44, 2.14, 0.88, 1.15, 2.3], [-0.4, 0.46, 2.14, 0.86, 1.2, 2.4], [-1.0, 0.72, 2.08, 0.66, 1.4, 2.3], [-1.5, 1.15, 2.02, 0.42, 1.65, 2.1], [-2.2, 1.5, 2.02, 0.25, 1.77, 2], [-4.2, 1.72, 2.06, 0.16, 1.89, 2], [-6.1, 1.86, 2.1, 0.11, 1.98, 2]]);
    B.hull(L, {
      rings: uniq([2.02, 1.98, 1.92, 1.78, 1.6, 1.4, 1.1, 0.95, 0.88, 0.6, 0.3, 0.0, -0.14, -0.22, -0.45, -0.72, -0.8, -1.0, -1.25, -1.5, -1.85, -2.2, -3.2, -4.2, -5.2, -6.1]), lodRings: [2.02, 1.6, 0.9, -0.2, -0.8, -1.5, -2.2, -6.1],
      belt: (z) => lerp(0.92, 1.12, clamp((1.9 - z) / 2.6, 0, 1)), roof: (z) => lerp(0.42, 0.13, smoothstep(0.95, 1.5, z)), segs: [8, 6, 2], inner: [2.0, -1.02], capBack: '#30343c', capFront: V.a, lining: '#4a4640',
      cell: (z, b, y, s) => {
        if (z > 0.95) return b >= 1 || (b === 0 && y < 0.86 && y > 0.6 && z > 1.4 && z < 1.92) ? 'glass' : 'skin';     // eye lobes, chin windows
        if (b === 1 && z < 0.88 && z > -0.14) return 'glass';
        if (b === 1 && z < -0.22 && z > -0.72) return 'glass';
        if (b === 2 && z < 0.88 && z > 0.0) return '#1d3a42';
        return 'skin';
      },
    });
    mirror((s) => { for (const z of [0.915]) B.rib(L, range(L.tOfY(z, 0.98), L.tOfX(z, 0.42), 18).map((t) => [z, t]), 0.062, V.a, PAINT, s, 0.016); });
    // engine deck, intake, exhaust, mast
    const D = new Loft([[0.55, 2.08, 2.16, 0.14, 2.1, 2], [0.25, 2.0, 2.42, 0.34, 2.12, 2.2], [-0.5, 1.95, 2.56, 0.42, 2.12, 2.4], [-1.2, 1.9, 2.46, 0.36, 2.1, 2.2], [-1.9, 1.9, 2.2, 0.16, 2.05, 2]]);
    B.hull(D, { rings: range(0.55, -1.9, 9), lodRings: [0.55, 0, -1, -1.9], belt: () => 2.2, roof: 0.7, segs: [2, 3, 3], capBack: '#1a1c20' });
    mirror((s) => { B.box3(s * 0.4, 2.24, -0.15, 0.05, 0.2, 0.34, '#14161a', MATTE); for (let i = 0; i < 4; i++) B.box3(s * 0.43, 2.17 + i * 0.05, -0.15, 0.03, 0.012, 0.34, STEEL, METAL); B.tube([s * 0.2, 2.24, -1.25], [s * 0.3, 2.34, -1.85], 0.09, 0.1, '#4d4540', METAL, 12); });
    B.tube([0, 2.4, 0], [0, 2.95, 0], 0.07, 0.055, STEEL, METAL, 12); B.tube([0, 2.5, 0], [0, 2.62, 0], 0.2, 0.16, DARK, SATIN, 14);
    B.bone('rotor', [0, 2.95, 0]); B.on('rotor', () => { B.geo(new THREE.CylinderGeometry(0.17, 0.2, 0.16, 14), DARK, SATIN, [0, 2.95, 0]); B.ball(0, 3.05, 0, 0.13, V.a, PAINT, [1, 0.6, 1]); for (let i = 0; i < 3; i++) { const a = i * TAU / 3; B.tube([0, 2.95, 0], [Math.sin(a) * 0.75, 2.95, Math.cos(a) * 0.75], 0.055, 0.035, STEEL, METAL, 6); B.blade(a, 0.7, 4.8, 0.24, '#24272d', '#ffd23a', { rotor: true, th: 0.03, at: [0, 2.95, 0] }); if (!B.lod) B.tube([Math.sin(a + 0.4) * 0.14, 2.6, Math.cos(a + 0.4) * 0.14], [Math.sin(a + 0.25) * 0.36, 2.93, Math.cos(a + 0.25) * 0.36], 0.012, 0.012, STEEL, METAL, 5); } });
    // tail: swept fin, stabiliser with end plates, tail rotor in a guard ring
    B.surf([[0, 2.02, -5.35, 0.85, 0.12], [0, 2.95, -6.0, 0.48, 0.12]], { n: [1, 0, 0], uv: 'side', camber: 0 }); B.surf([[0, 1.88, -5.5, 0.7, 0.12], [0, 1.25, -5.95, 0.4, 0.12]], { n: [1, 0, 0], uv: 'side', camber: 0 });
    mirror((s) => { B.surf([[0.08, 1.92, -4.35, 0.52, 0.12], [0.95, 1.92, -4.45, 0.42, 0.12]], { side: s, col: V.a, camber: 0 }); B.surf([[0.96, 1.62, -4.45, 0.36, 0.08], [0.96, 1.92, -4.35, 0.6, 0.08], [0.96, 2.3, -4.6, 0.34, 0.08]], { side: s, n: [1, 0, 0], col: V.c, camber: 0 }); });
    B.tube([0, 1.98, -6.0], [0.26, 1.98, -6.0], 0.06, 0.05, DARK, SATIN); B.bone('tail', [0.28, 1.98, -6.0]); B.on('tail', () => { B.ball(0.28, 1.98, -6.0, 0.07, DARK, SATIN); for (let i = 0; i < 4; i++) { const g = new THREE.BoxGeometry(0.02, 0.66, 0.11); g.translate(0, 0.38, 0); g.rotateX(i * HP); B.geo(g, i % 2 ? '#24272d' : '#e8e4da', SATIN, [0.3, 1.98, -6.0]); } });
    B.pipe([[0, 1.5, -5.95], [0, 1.12, -6.25], [0, 1.18, -6.5]], 0.022, STEEL, METAL, 6);
    // skids
    mirror((s) => { B.pipe([[s * 1.12, 0.3, 1.95], [s * 1.12, 0.09, 1.7], [s * 1.12, 0.05, 1.3], [s * 1.12, 0.05, 0], [s * 1.12, 0.05, -1.3]], 0.045, DARK, SATIN); B.pipe([[0, 0.52, 0.85], [s * 0.6, 0.47, 0.85], [s * 1.12, 0.06, 0.9]], 0.038, DARK, SATIN); B.pipe([[0, 0.54, -0.6], [s * 0.6, 0.5, -0.6], [s * 1.12, 0.06, -0.65]], 0.038, DARK, SATIN); B.box3(s * 1.05, 0.24, 0.35, 0.2, 0.025, 0.34, DARK, MATTE); });
    if (!B.lod) {
      B.ball(0, 0.5, 1.25, 0.13, DARK, SATIN); B.ball(0, 0.47, 1.33, 0.1, '#fff6dd', [0.1, 0, 0.8]);
      for (const [x, z] of [[0.36, 0.42], [-0.36, 0.42], [0.36, -0.5], [-0.36, -0.5]]) B.seat(x, 0.98, z, z > 0 ? '#2d3440' : '#8a4b32', 0.5);
      B.box3(0, 0.64, 0.4, 1.4, 0.03, 2.4, '#33302c', CLOTH); B.box3(0, 0.82, 1.38, 0.34, 0.42, 0.24, '#474a50', MATTE);
      cockpit(B, this.panel, { xs: [0.36, -0.36], stick: true, stickZ: 0.76, stickTop: 1.28, floor: 0.68, ped: 1.42 });
      B.bone('coll', [0.64, 0.8, 0.35]); B.on('coll', () => { B.tube([0.64, 0.8, 0.35], [0.64, 0.98, 0.72], 0.014, 0.014, STEEL, METAL, 6); B.tube([0.64, 0.93, 0.62], [0.64, 1.0, 0.76], 0.024, 0.024, DARK, MATTE, 8); });
    }
    B.lamp('navL', 0.98, 1.92, -4.95, 0.045, '#ff1408', 1.9); B.lamp('navR', -0.98, 1.92, -4.95, 0.045, '#0cff3a', 1.6); B.lamp('strobe', 0, 3.0, -6.42, 0.05, '#ffffff', 8); B.lamp('beacon', 0, 0.4, -0.2, 0.06, '#ff4a2e', 6); B.lamp('land', 0, 0.42, 1.4, 0.09, '#fff2cf', 7);
    B.pilot(0.36, 0.98, 0.42);
  },
};

// ---------------------------------------------------------------- Cachalote: cargo helicopter shaped like a sperm whale
DEF.heliPesado = {
  kind: 'heli', label: 'Cachalote', names: ['Cachalote'], mass: 7800,
  L: 9.4, W: 3.1, H: 3.5, nC: 4, colR: 1.6, tipR: 0, rotorR: 7.6, rotorY: 4.45, tail: [0, 3.0, -9.0], cg: 2.4,
  seat: [0.55, 1.62, 4.05], seats: [[-0.55, 1.62, 4.05], [0.95, 1.2, 1.6], [-0.95, 1.2, 1.6], [0.95, 1.2, 0.4], [-0.95, 1.2, 0.4], [0.95, 1.2, -0.8]], door: [2.1, 0, 2.6], eye: [0.55, 2.38, 3.98], engine: { y: 3.5, z: -0.6 },
  hands: { r: [0.52, 1.92, 4.42], l: [0.86, 1.68, 4.3] }, stick: 'stick',
  top: 50, climb: 7, sink: 6, tilt: 0.36, yaw: 1.0, cam: [21, 5.2],
  panel: { z: 4.92, y: 1.78, w: 1.3, h: 0.4, tilt: 0.3, style: 'heli' },
  main: { y: 4.45, z: 0.3, r: 7.6 },
  box: { z0: -9.8, z1: 5.8, y0: 0.4, y1: 4.2, span: 6, chord: [1, 3] },
  liveries: [{ id: 'ballena', a: '#3d5566', b: '#dfe6e4', c: '#ff8b3d', reg: 'PP·C50' }],
  paint(P, V) {
    P.side((c) => {
      P.fill(V.a);
      P.poly([[5.9, 1.08], [4.6, 0.98, 3.6, 1.4, 2.2, 1.28], [0, 1.1, -2.5, 1.25, -5, 2.35], [-9.9, 2.7], [-9.9, 0.3], [5.9, 0.3]], V.b);
      P.line([[5.9, 1.12], [4.6, 1.02, 3.6, 1.44, 2.2, 1.32]], 0.05, '#1e2c36');                                    // the whale's mouth
      for (let i = 0; i < 6; i++) P.line([[3.4 - i * 0.28, 0.98 - i * 0.012], [0.8 - i * 0.3, 0.86 - i * 0.02]], 0.02, 'rgba(60,80,92,.45)');
      P.poly([[-5.3, 4], [-5.9, 4], [-6.5, 2], [-5.9, 2]], V.c); P.poly([[-6.1, 4], [-6.3, 4], [-6.9, 2], [-6.7, 2]], V.c);
      P.panels([3.3, 1.9, 0.2, -1.6, -3.2, -5], [[2.95, 4.8, -3]], [[-2.4, 2.1, 0.7, 0.5]]);
      c.strokeStyle = 'rgba(15,20,26,.6)'; c.lineWidth = 0.035; c.strokeRect(0.25, 0.98, 1.55, 1.82); P.line([[1.55, 1.85], [1.72, 1.85]], 0.07, '#14181e'); P.line([[1.9, 2.86], [-1.8, 2.86]], 0.05, '#20272e'); c.strokeRect(2.18, 0.98, 0.86, 1.82);
      P.text('CACHALOTE', -0.35, 1.58, 0.44, V.b, { w: 800, wide: 1.1 }); P.text(V.reg, -3.9, 2.7, 0.4, V.b, { w: 700 }); P.text('CARGA AÉREA PALMERA', -2.75, 2.42, 0.17, V.c, { w: 700 });
      c.strokeStyle = 'rgba(220,230,232,.35)'; c.lineWidth = 0.03; c.beginPath(); c.arc(4.4, 2.75, 0.22, 0.4, 2.6); c.stroke(); c.beginPath(); c.arc(4.9, 1.5, 0.18, 1, 3.4); c.stroke(); // old squid scars
      P.grime(-1.6, -5, 3.2, 0.3);
    });
    P.wing(() => P.wfill(V.a));
  },
  build(B) {
    const V = B.V;
    const L = new Loft([[5.7, 1.3, 2.8, 0.66, 2.02, 2.5], [5.62, 1.06, 2.95, 0.9, 2.0, 2.6], [5.46, 0.9, 3.05, 1.06, 2.0, 2.7], [5.1, 0.72, 3.18, 1.24, 2.0, 2.9], [4.2, 0.6, 3.26, 1.36, 2.0, 3.1], [2.5, 0.58, 3.24, 1.38, 1.95, 3.2], [-1.5, 0.6, 3.16, 1.34, 1.95, 3.1], [-3.2, 0.98, 3.1, 1.12, 2.1, 2.7], [-4.8, 1.85, 3.08, 0.66, 2.5, 2.3], [-6.4, 2.35, 3.08, 0.36, 2.74, 2], [-8.9, 2.68, 3.12, 0.2, 2.9, 2]]);
    B.hull(L, {
      rings: uniq([5.7, 5.67, 5.62, 5.55, 5.46, 5.3, 5.1, 4.86, 4.78, 4.4, 4.0, 3.62, 3.54, 3.3, 2.95, 2.85, 2.35, 2.2, 1.6, 1.5, 0.55, 0.3, -0.4, -0.9, -1.5, -2.2, -3.2, -4, -4.8, -5.6, -6.4, -7.6, -8.9]), lodRings: [5.7, 5.46, 5.1, 3.6, 0, -3.2, -4.8, -6.4, -8.9],
      belt: (z) => (z > 3.5 ? 1.62 : 1.9), roof: 0.66, roofY: (z) => (z > 3.5 ? 2.58 : 0), segs: [8, 5, 4], inner: [5.7, -1.6], capFront: '#ffffff', capGlass: true, capBack: '#30343c', lining: '#515a5c', frame: '#1c2228',
      cell: (z, b, y) => {
        if (z > 4.86) return b === 1 ? 'glass' : 'skin';
        if (z < 4.78 && z > 3.62) return b === 1 ? 'glass' : 'skin';
        if (b === 1 && y < 2.6 && y > 1.95 && ((z < 2.85 && z > 2.35) || (z < 1.5 && z > 0.55) || (z < -0.4 && z > -0.9))) return 'glass';
        return 'skin';
      },
    });
    if (!B.lod) { mirror((s) => { B.ball(s * 1.36, 1.72, 3.1, 0.13, '#0e1216', [0.1, 0.2, 0], [0.4, 1, 1]); B.ball(s * 1.4, 1.755, 3.13, 0.035, '#ffffff', [0.1, 0, 0.3]); }); // the whale's eye
      B.tube([0, 2.6, 5.7], [0, 1.6, 5.7], 0.03, 0.03, V.a, PAINT); mirror((s) => B.pipe([[s * 0.1, 1.5, 5.72], [s * 0.35, 1.95, 5.74], [s * 0.42, 2.3, 5.74]], 0.012, DARK, SATIN, 5)); }
    // engines and mast fairing
    mirror((s) => { const D = new Loft([[1.9, 3.28, 3.6, 0.2, 3.44, 2], [1.7, 3.2, 3.76, 0.32, 3.46, 2.2], [0.4, 3.15, 3.82, 0.36, 3.46, 2.4], [-1.2, 3.12, 3.72, 0.3, 3.42, 2.2], [-1.9, 3.2, 3.6, 0.2, 3.4, 2]]);
      const P0 = B.p.length / 3; B.hull(D, { rings: range(1.9, -1.9, 9), lodRings: [1.9, 0.5, -1.9], belt: () => 3.4, roof: 0.7, segs: [2, 2, 3], col: V.a, flat: true, capFront: '#121519', capBack: '#121519' }); for (let i = P0; i < B.p.length / 3; i++) B.p[i * 3] += s * 0.62;
      B.tube([s * 0.72, 3.45, -1.8], [s * 1.0, 3.55, -2.4], 0.17, 0.19, '#4d4540', METAL, 14); });
    const M = new Loft([[1.5, 3.2, 3.4, 0.3, 3.3, 2], [0.9, 3.2, 3.98, 0.44, 3.4, 2.2], [-0.4, 3.2, 4.02, 0.42, 3.4, 2.2], [-2.6, 3.0, 3.3, 0.24, 3.1, 2]]); B.hull(M, { rings: range(1.5, -2.6, 8), lodRings: [1.5, 0.3, -2.6], belt: () => 3.5, roof: 0.7, segs: [2, 2, 3], col: V.c, flat: true });
    B.tube([0, 3.9, 0.3], [0, 4.45, 0.3], 0.14, 0.11, STEEL, METAL, 14);
    B.bone('rotor', [0, 4.45, 0.3]); B.on('rotor', () => { B.geo(new THREE.CylinderGeometry(0.3, 0.36, 0.24, 16), DARK, SATIN, [0, 4.45, 0.3]); B.ball(0, 4.6, 0.3, 0.24, V.c, PAINT, [1, 0.5, 1]); for (let i = 0; i < 5; i++) { const a = i * TAU / 5; B.tube([0, 4.45, 0.3], [Math.sin(a) * 1.2, 4.47, 0.3 + Math.cos(a) * 1.2], 0.09, 0.06, STEEL, METAL, 6); B.blade(a, 1.1, 7.6, 0.4, '#24272d', '#ff8b3d', { rotor: true, th: 0.045, at: [0, 4.47, 0.3] }); } });
    // whale fluke, tail pylon and rotor
    mirror((s) => B.surf([[0.05, 2.95, -8.1, 1.3, 0.12], [0.7, 2.98, -8.25, 1.12, 0.11], [1.5, 3.04, -8.72, 0.72, 0.1], [2.15, 3.12, -9.3, 0.36, 0.1], [2.4, 3.16, -9.62, 0.12, 0.1]], { side: s, col: V.a, camber: 0 }));
    B.surf([[0, 3.0, -7.4, 1.4, 0.13], [0, 4.0, -8.35, 0.8, 0.12], [0, 4.14, -8.5, 0.55, 0.12]], { n: [1, 0, 0], uv: 'side', camber: 0 });
    B.tube([0, 3.85, -8.75], [0.34, 3.85, -8.75], 0.1, 0.08, DARK, SATIN); B.bone('tail', [0.36, 3.85, -8.75]); B.on('tail', () => { B.ball(0.36, 3.85, -8.75, 0.11, DARK, SATIN); for (let i = 0; i < 4; i++) { const g = new THREE.BoxGeometry(0.03, 1.15, 0.19); g.translate(0, 0.66, 0); g.rotateX(i * HP); B.geo(g, i % 2 ? '#24272d' : '#e8e4da', SATIN, [0.4, 3.85, -8.75]); } });
    // sponsons and wheels
    mirror((s) => { B.ball(s * 1.45, 0.82, -1.3, 0.42, V.b, PAINT, [0.85, 0.7, 2.6], 16); B.tube([s * 1.5, 0.8, -1.3], [s * 1.6, 0.34, -1.3], 0.07, 0.06, STEEL, METAL); B.wheel(s * 1.6, 0.34, -1.3, 0.34, 0.24); });
    gearLeg(B, 'nose', 0, 0.7, 3.4); B.on('nose', () => { B.tube([0, 0.75, 3.42], [0, 0.3, 3.36], 0.06, 0.05, STEEL, METAL); B.wheel(0.14, 0.27, 3.36, 0.27, 0.16); B.wheel(-0.14, 0.27, 3.36, 0.27, 0.16); });
    B.tube([0, 0.62, 0.3], [0, 0.48, 0.3], 0.05, 0.05, STEEL, METAL); if (!B.lod) B.geo(new THREE.TorusGeometry(0.09, 0.025, 6, 14, 5), '#ffb03a', METAL, [0, 0.4, 0.3]);
    if (!B.lod) {
      mirror((s) => { B.tube([s * 1.5, 2.96, 1.9], [s * 1.46, 2.94, -1.7], 0.025, 0.025, DARK, SATIN, 6); for (const z of [1.6, 0.4, -0.8]) B.seat(s * 0.95, 1.2, z, '#4a5240', 0.46); });
      B.box3(0, 0.8, 1.4, 2.4, 0.04, 6.6, '#5a5e60', METAL); B.box3(0, 1.25, 4.1, 2.3, 0.05, 1.9, '#3d4245', MATTE); B.box3(0, 1.9, 3.0, 2.4, 2.1, 0.04, '#515a5c', SATIN); B.box3(0, 1.8, 3.02, 0.8, 1.7, 0.06, '#22262b', MATTE);
      B.seat(0.55, 1.62, 4.05, '#33383f', 0.54); B.seat(-0.55, 1.62, 4.05, '#33383f', 0.54); B.box3(0, 1.5, 5.12, 0.5, 0.5, 0.3, '#474a50', MATTE);
      cockpit(B, this.panel, { xs: [0.55, -0.55], stick: true, stickZ: 4.4, stickTop: 1.9, floor: 1.3, ped: 5.05 });
      B.bone('coll', [0.88, 1.4, 4.0]); B.on('coll', () => { B.tube([0.88, 1.4, 4.0], [0.88, 1.62, 4.4], 0.016, 0.016, STEEL, METAL, 6); B.tube([0.88, 1.57, 4.3], [0.88, 1.65, 4.46], 0.026, 0.026, DARK, MATTE, 8); });
    }
    B.lamp('navL', 1.42, 2.4, 3.2, 0.06, '#ff1408', 1.9); B.lamp('navR', -1.42, 2.4, 3.2, 0.06, '#0cff3a', 1.6); B.lamp('strobe', 0, 4.2, -9.0, 0.07, '#ffffff', 8); B.lamp('beacon', 0, 0.52, -0.6, 0.08, '#ff4a2e', 6); B.lamp('land', 0.4, 0.62, 4.6, 0.1, '#fff2cf', 7);
    B.pilot(0.55, 1.62, 4.05);
  },
};

// ---------------------------------------------------------------- Albatros 70: regional airliner of the ambient traffic (never flown by Daniel)
DEF.avion = {
  kind: 'plane', label: 'Albatros 70', names: ['Albatros 70'], mass: 24000, jet: true, retract: true, ambient: true,
  L: 24, W: 3.4, H: 4.2, nC: 7, colR: 1.7, tipR: 0, tipY: 2, cg: 2.6,
  seat: [0.5, 2.2, 9.6], seats: [[-0.5, 2.2, 9.6]], door: [2.4, 0, 2], eye: [0.5, 3, 9.8], engine: { y: 1.4, z: 1 },
  stall: 34, rotate: 48, approach: 52, top: 120, thrust: 6, bank: 0.7, pitchUp: 0.35, roll: 0.7, rest: 0, cam: [34, 8],
  box: { z0: -13.4, z1: 12.4, y0: 0.8, y1: 8.2, span: 25.6, chord: [2.6, 8.6] },
  liveries: [{ id: 'cormoran', a: '#fbf8f0', b: '#ff5a4e', c: '#ffb347', reg: 'PP·A70' }],
  paint(P, V) {
    P.side((c) => {
      P.fill(V.a);
      P.poly([[-3, 0.8], [-6, 2.4, -8.6, 4.4, -9.6, 8.4], [-13.6, 8.4], [-13.6, 0.8]], V.b); P.poly([[-4.6, 0.8], [-7.4, 2.4, -9.8, 4.4, -10.8, 8.4], [-13.6, 8.4], [-13.6, 0.8]], V.c); P.poly([[-6.2, 0.8], [-8.8, 2.4, -11, 4.4, -11.9, 8.4], [-13.6, 8.4], [-13.6, 0.8]], '#7a2a6b');
      c.fillStyle = '#1d2836'; for (let z = 7.4; z > -7; z -= 0.72) if (Math.abs(z - 1.1) > 0.5) { c.beginPath(); c.roundRect(z - 0.17, 2.78, 0.34, 0.52, 0.12); c.fill(); }
      c.strokeStyle = 'rgba(30,40,52,.6)'; c.lineWidth = 0.05; for (const z of [8.2, -7.4]) { c.beginPath(); c.roundRect(z - 0.42, 1.6, 0.84, 1.9, 0.14); c.stroke(); }
      P.panels([9.4, 5.2, 1.1, -3, -7.8], [[2.2, 9, -8]]);
      P.text('CORMORÁN', 4.6, 3.72, 0.86, V.b, { italic: true, w: 800 }); P.text('PUERTO PALMERA', 4.6, 2.3, 0.4, '#7a2a6b', { w: 600 }); P.text(V.reg, -10.4, 3.7, 0.5, V.a, { w: 700 });
    });
    P.wing((c) => { P.wfill('#d9dcdd'); for (const s of [1, -1]) { for (let x = 2; x < 12; x += 1.2) P.line([[s * x, 3], [s * x, -6]], 0.03, 'rgba(20,28,40,.2)'); P.poly([[s * 11.4, 3], [s * 13, 3], [s * 13, -7], [s * 11.4, -7]], V.b); } });
  },
  build(B) {
    const V = B.V;
    const L = new Loft([[12.2, 2.2, 2.5, 0.12, 2.35, 2], [11.7, 1.75, 2.95, 0.6, 2.35, 2], [10.6, 1.4, 3.6, 1.15, 2.5, 2.1], [9.2, 1.2, 4.2, 1.5, 2.7, 2.1], [7.6, 1.15, 4.35, 1.6, 2.75, 2.1], [-6, 1.15, 4.35, 1.6, 2.75, 2.1], [-9, 1.9, 4.3, 1.1, 3.1, 2], [-12.6, 3.1, 4.0, 0.3, 3.6, 2]]);
    B.hull(L, { rings: uniq([12.2, 12, 11.7, 11.2, 10.6, 10.2, 9.85, 9.2, 8.4, 7.6, 4, 0, -3, -6, -7.5, -9, -10.5, -12.6]), lodRings: [12.2, 11.2, 9.2, 7.6, -6, -9, -12.6], belt: (z) => (z > 9 ? 3.05 : 3.3), roof: 0.4, segs: [7, 4, 2], capBack: '#30343c', cell: (z, b, y) => (z < 10.6 && z > 9.85 && b >= 1 && y > 3.02 ? 'glass' : 'skin') });
    if (!B.lod) { const C = new THREE.SphereGeometry(0.9, 8, 6); B.geo(C, '#10151c', MATTE, [0, 3, 9.7], null, [1.2, 0.7, 0.6]); }
    mirror((s) => {
      const N = s > 0 ? 'L' : 'R';
      B.surf([[1.0, 1.55, 2.5, 5.4, 0.12], [2.2, 1.7, 1.7, 4.4, 0.12], [6.0, 2.1, -0.7, 2.9, 0.11], [10.6, 2.6, -3.4, 1.75, 0.1], [12, 2.75, -4.2, 1.35, 0.1], [12.5, 3.2, -4.8, 1.0, 0.1], [12.7, 4.4, -5.7, 0.5, 0.1]], { side: s, uv: 'wing', split: 0.74, camber: 0.012, ctl: (k) => (k === 1 ? 'flap' + N : k === 2 ? 'ail' + N : null) });
      const g = new THREE.LatheGeometry([[0.62, 0], [0.72, 0.1], [0.84, 0.5], [0.86, 1.4], [0.72, 2.6], [0.52, 3.3], [0.45, 3.3]].map(([r, y]) => new THREE.Vector2(r, -y)), B.lod ? 8 : 24); g.rotateX(HP); B.geo(g, V.b, PAINT, [s * 4.3, 1.25, 2.6]);
      if (!B.lod) { B.geo(new THREE.TorusGeometry(0.67, 0.07, 8, 26), '#d9dde2', CHROME, [s * 4.3, 1.25, 2.56]); B.geo(new THREE.CircleGeometry(0.64, 20), '#1a1c21', SATIN, [s * 4.3, 1.25, 2.3]); }
      B.box3(s * 4.3, 1.95, 0.9, 0.2, 0.8, 2.6, '#ffffff', PAINT, [-0.1, 0, 0]);
      B.surf([[0.1, 7.75, -11.2, 2.3, 0.1], [3.6, 7.85, -12.3, 1.2, 0.1]], { side: s, col: '#ffffff', split: 0.68, camber: 0, ctl: () => 'elev' + N });
      gearLeg(B, 'gear' + N, s * 2.3, 1.7, -1.4); B.on('gear' + N, () => { B.tube([s * 2.3, 1.7, -1.4], [s * 2.3, 0.5, -1.4], 0.13, 0.1, STEEL, METAL); for (const d of [-0.22, 0.22]) B.wheel(s * 2.3 + d, 0.48, -1.4, 0.48, 0.28); });
    });
    B.surf([[0, 4.1, -8.2, 4.4, 0.08], [0, 5.0, -9.4, 3.4, 0.1], [0, 7.8, -11.0, 2.3, 0.1]], { n: [1, 0, 0], uv: 'side', split: 0.68, camber: 0, fin: true, ctl: (k) => (k === 1 ? 'rud' : null) });
    gearLeg(B, 'nose', 0, 1.6, 9.2); B.on('nose', () => { B.tube([0, 1.7, 9.2], [0, 0.4, 9.15], 0.09, 0.07, STEEL, METAL); mirror((s) => B.wheel(s * 0.18, 0.36, 9.15, 0.36, 0.2)); });
    B.lamp('navL', 12.6, 3.6, -5.4, 0.12, '#ff1408', 1.9); B.lamp('navR', -12.6, 3.6, -5.4, 0.12, '#0cff3a', 1.6); B.lamp('strobe', 0, 3.6, -12.8, 0.14, '#ffffff', 8); B.lamp('beacon', 0, 4.45, 1, 0.12, '#ff4a2e', 6); B.lamp('land', 0, 1.1, 9.35, 0.16, '#fff2cf', 7);
  },
};

// ============================================================================================ 4. cockpit panels
const compass = (h) => ((Math.round((Math.PI - h) * 180 / Math.PI) % 360) + 360) % 360;     // north = -Z = heading PI, clockwise
const LOW_FUEL = (v) => (v.fuel ?? 100) < 12;
class Panel {
  constructor(D, low) {
    const p = D.panel, W = low ? 512 : 1024, H = Math.round(W * p.h / p.w);
    this.D = D; this.W = 1024; this.H = Math.round(1024 * p.h / p.w); this.k = W / 1024;
    const mk = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c; };
    this.cv = mk(); this.bg = mk(); this.c = this.cv.getContext('2d');
    const b = this.bg.getContext('2d'); b.scale(this.k, this.k); this.gauges = [];
    this['_' + p.style](b);
    this.tex = new THREE.CanvasTexture(this.cv); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = 4;
    this.mat = new THREE.MeshStandardMaterial({ map: this.tex, emissiveMap: this.tex, emissive: '#ffffff', emissiveIntensity: 0.35, roughness: 0.6 });
    this.draw({ air: makeAirState(D.kind), y: 0, heading: 0, health: 1000 });
  }
  _plate(b, col = '#2a2e36') {
    const { W, H } = this; b.fillStyle = col; b.fillRect(0, 0, W, H); b.strokeStyle = 'rgba(255,255,255,.08)'; b.lineWidth = 4; b.strokeRect(6, 6, W - 12, H - 12);
    b.fillStyle = 'rgba(0,0,0,.5)'; for (const x of [18, W / 2, W - 18]) for (const y of [18, H - 18]) { b.beginPath(); b.arc(x, y, 6, 0, TAU); b.fill(); }
  }
  // round dial; the needle is drawn live. arcs: [[from, to, colour], ...]
  dial(b, x, y, r, o) {
    const g = b.createRadialGradient(x, y, r * 0.2, x, y, r); g.addColorStop(0, '#15181d'); g.addColorStop(1, '#0a0c10');
    b.fillStyle = '#4a505a'; b.beginPath(); b.arc(x, y, r * 1.09, 0, TAU); b.fill(); b.fillStyle = '#15171b'; b.beginPath(); b.arc(x, y, r * 1.03, 0, TAU); b.fill(); b.fillStyle = g; b.beginPath(); b.arc(x, y, r, 0, TAU); b.fill();
    const A0 = o.a0 ?? -0.75 * Math.PI - HP, A1 = o.a1 ?? 0.75 * Math.PI - HP, at = (v) => A0 + (A1 - A0) * clamp((v - o.min) / (o.max - o.min), -0.02, 1.02);
    for (const [f, t, c] of o.arcs || []) { b.strokeStyle = c; b.lineWidth = r * 0.07; b.beginPath(); b.arc(x, y, r * 0.94, at(f), at(t)); b.stroke(); }
    b.textAlign = 'center'; b.textBaseline = 'middle';
    for (let v = o.min, i = 0; v <= o.max + 1e-6; v += o.step / (o.sub || 5), i++) {
      const big = i % (o.sub || 5) === 0, a = at(v), k = big ? 0.8 : 0.87; b.strokeStyle = '#f1ede2'; b.lineWidth = big ? r * 0.035 : r * 0.016;
      b.beginPath(); b.moveTo(x + Math.cos(a) * r * k, y + Math.sin(a) * r * k); b.lineTo(x + Math.cos(a) * r * 0.95, y + Math.sin(a) * r * 0.95); b.stroke();
      if (big && !o.noNum) { b.fillStyle = '#f1ede2'; b.font = `600 ${r * 0.21}px ${FONT}`; b.fillText(String(Math.round(v / (o.div || 1))), x + Math.cos(a) * r * 0.62, y + Math.sin(a) * r * 0.62); }
    }
    b.fillStyle = '#9fb0b4'; b.font = `600 ${r * 0.15}px ${FONT}`; b.fillText(o.label, x, y - r * 0.26); if (o.unit) b.fillText(o.unit, x, y + r * 0.3);
    this.gauges.push((c, v) => { const a = at(o.val(v)); c.save(); c.translate(x, y); c.rotate(a); c.fillStyle = o.col || '#ffffff'; c.shadowColor = 'rgba(0,0,0,.6)'; c.shadowBlur = 6; c.beginPath(); c.moveTo(-r * 0.2, -r * 0.035); c.lineTo(r * 0.76, -r * 0.014); c.lineTo(r * 0.84, 0); c.lineTo(r * 0.76, r * 0.014); c.lineTo(-r * 0.2, r * 0.035); c.fill(); c.shadowBlur = 0; c.fillStyle = '#30343c'; c.beginPath(); c.arc(0, 0, r * 0.1, 0, TAU); c.fill(); c.restore(); });
  }
  horizon(b, x, y, r, sq) {
    if (b && !sq) { b.fillStyle = '#4a505a'; b.beginPath(); b.arc(x, y, r * 1.09, 0, TAU); b.fill(); }
    this.gauges.push((c, v) => {
      const A = v.air; c.save(); c.beginPath(); if (sq) c.rect(x - sq[0], y - sq[1], sq[0] * 2, sq[1] * 2); else c.arc(x, y, r, 0, TAU); c.clip(); c.translate(x, y); c.save(); c.rotate(-A.bank);
      const s = r * 1.5, o = A.pitch * s; c.fillStyle = '#2f8fd0'; c.fillRect(-r * 4, -r * 8 + o, r * 8, r * 8); c.fillStyle = '#8a5a30'; c.fillRect(-r * 4, o, r * 8, r * 8); c.fillStyle = '#fff'; c.fillRect(-r * 4, o - r * 0.012, r * 8, r * 0.024);
      c.strokeStyle = '#fff'; c.fillStyle = '#fff'; c.lineWidth = r * 0.02; c.font = `600 ${r * 0.13}px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle';
      for (let d = -60; d <= 60; d += 10) if (d) { const yy = o - d * Math.PI / 180 * s; if (Math.abs(yy) > r) continue; const w = d % 20 ? r * 0.14 : r * 0.28; c.beginPath(); c.moveTo(-w, yy); c.lineTo(w, yy); c.stroke(); if (d % 20 === 0) c.fillText(String(Math.abs(d)), w + r * 0.14, yy); }
      if (!sq) { for (const a of [-60, -45, -30, 0, 30, 45, 60]) { c.save(); c.rotate(a * Math.PI / 180); c.fillRect(-r * 0.014, -r, r * 0.028, r * 0.13); c.restore(); } }
      c.restore(); c.fillStyle = '#ffb52e'; c.fillRect(-r * 0.55, -r * 0.022, r * 0.33, r * 0.045); c.fillRect(r * 0.22, -r * 0.022, r * 0.33, r * 0.045); c.beginPath(); c.arc(0, 0, r * 0.04, 0, TAU); c.fill(); c.beginPath(); c.moveTo(0, -r * 0.86); c.lineTo(-r * 0.06, -r * 0.74); c.lineTo(r * 0.06, -r * 0.74); c.fill(); c.restore();
    });
  }
  rose(b, x, y, r) {
    b.fillStyle = '#4a505a'; b.beginPath(); b.arc(x, y, r * 1.09, 0, TAU); b.fill(); b.fillStyle = '#0c0e12'; b.beginPath(); b.arc(x, y, r, 0, TAU); b.fill();
    this.gauges.push((c, v) => {
      const deg = compass(v.heading); c.save(); c.translate(x, y); c.save(); c.rotate(-deg * Math.PI / 180); c.strokeStyle = c.fillStyle = '#f1ede2'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = `700 ${r * 0.24}px ${FONT}`;
      for (let d = 0; d < 360; d += 10) { c.save(); c.rotate(d * Math.PI / 180); c.fillRect(-r * 0.012, -r * 0.96, r * 0.024, d % 30 ? r * 0.08 : r * 0.14); if (d % 30 === 0) { c.fillStyle = d % 90 ? '#f1ede2' : '#ffb52e'; c.fillText(d % 90 ? String(d / 10) : 'NEsO'.charAt(d / 90).toUpperCase(), 0, -r * 0.68); } c.restore(); }
      c.restore(); c.fillStyle = '#ff7a4a'; c.beginPath(); c.moveTo(0, -r * 0.5); c.lineTo(r * 0.08, -r * 0.2); c.lineTo(r * 0.3, r * 0.05); c.lineTo(r * 0.07, r * 0.02); c.lineTo(r * 0.06, r * 0.26); c.lineTo(-r * 0.06, r * 0.26); c.lineTo(-r * 0.07, r * 0.02); c.lineTo(-r * 0.3, r * 0.05); c.lineTo(-r * 0.08, -r * 0.2); c.fill(); c.restore();
    });
  }
  lamps(b, x, y, w, list) { // annunciators: [text, colour, test]
    const n = list.length, cw = w / n; b.font = `700 ${Math.min(20, cw * 0.24)}px ${FONT}`;
    list.forEach(([t, col, f], i) => { b.fillStyle = '#121419'; b.fillRect(x + i * cw + 3, y, cw - 6, 30); this.gauges.push((c, v) => { const on = f(v); c.fillStyle = on ? col : 'rgba(255,255,255,.13)'; c.font = `700 ${Math.min(20, cw * 0.24)}px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; if (on) { c.globalAlpha = 0.25; c.fillRect(x + i * cw + 3, y, cw - 6, 30); c.globalAlpha = 1; } c.fillText(t, x + (i + 0.5) * cw, y + 16); }); });
  }
  _speed(D) { const k = 3.6, a = (D.stall || 0) * k, t = D.top * k; return { min: 0, max: Math.ceil(t * 1.1 / 50) * 50, step: t > 300 ? 100 : 50, label: 'VELOCIDAD', unit: 'km/h', val: (v) => v.air.airspeed * k, arcs: D.kind === 'plane' ? [[a, a * 1.8, '#f1ede2'], [a * 1.25, t * 0.86, '#38b45c'], [t * 0.86, t, '#f0b429'], [t, t * 1.1, '#e0402c']] : [[0, t * 0.85, '#38b45c'], [t * 0.85, t * 1.05, '#f0b429']] }; }
  _alt() { return { min: 0, max: 500, step: 100, label: 'ALTURA', unit: 'm', val: (v) => v.y }; }
  _vsi() { return { min: -10, max: 10, step: 5, label: 'SUBE / BAJA', unit: 'm/s', a0: Math.PI * 0.2, a1: Math.PI * 1.8, val: (v) => v.air.vy }; }
  _rpm(l = 'MOTOR') { return { min: 0, max: 30, step: 10, label: l, unit: 'rpm x100', val: (v) => v.air.rotor * (8 + 19 * v.air.throttle), arcs: [[8, 26, '#38b45c'], [26, 28, '#f0b429'], [28, 30, '#e0402c']] }; }
  _warn(plane) { return [['MOTOR', '#ff5040', (v) => v.health < 350 || v.air.rotor < 0.1 || v.dry], ['PÉRDIDA', '#ff5040', (v) => v.air.stalled], ['LÍMITE', '#ffb52e', (v) => v.air.zone !== 'ok'], plane ? ['FLAPS', '#5fe08a', (v) => v.air.flaps > 0.3] : ['FARO', '#5fe08a', (v) => v.air.light], ['TIERRA', '#5fe08a', (v) => v.air.onGround], ['RESERVA', '#ffb52e', LOW_FUEL]]; }
  _analog(b) {
    const D = this.D; this._plate(b, '#343a42'); const r = 74, y0 = 92, y1 = 264, X = [360 + 330, 360 + 500, 360 + 170]; // the pilot sits on the left: his dials are on the left of the canvas
    this.dial(b, 100, y0, r, this._speed(D)); this.horizon(b, 270, y0, r); this.dial(b, 440, y0, r, this._alt());
    this.lamps(b, 20, 334 - 4, 500, this._warn(true)); this.dial(b, 100, y1 - 14, r * 0.9, this._rpm()); this.rose(b, 270, y1 - 14, r * 0.9); this.dial(b, 440, y1 - 14, r * 0.9, this._vsi());
    // radio stack, circuit breakers and a sticker on the right
    b.fillStyle = '#15171c'; b.fillRect(560, 24, 190, 270); for (let i = 0; i < 3; i++) { b.fillStyle = '#0a0c10'; b.fillRect(572, 38 + i * 84, 166, 44); b.fillStyle = '#ff9a3c'; b.font = `700 32px ${FONT}`; b.textAlign = 'center'; b.textBaseline = 'middle'; b.fillText(['118.70', '091.27', '7 0 0 3'][i], 655, 61 + i * 84); b.fillStyle = '#545b66'; for (const x of [588, 625, 685, 722]) { b.beginPath(); b.arc(x, 100 + i * 84, 9, 0, TAU); b.fill(); } }
    this.dial(b, 836, 84, 54, { min: 0, max: 4, step: 1, sub: 2, label: 'COMBUST.', noNum: true, val: (v) => (v.fuel ?? 80) * 0.04, arcs: [[0, 0.6, '#e0402c']] }); this.dial(b, 956, 84, 48, { min: 0, max: 4, step: 1, sub: 2, label: 'ACEITE', noNum: true, val: (v) => 1.2 + v.air.throttle * 1.3, arcs: [[1, 3, '#38b45c']] });
    b.fillStyle = '#f7e7c2'; b.save(); b.translate(890, 232); b.rotate(-0.05); b.fillRect(-105, -56, 210, 112); b.fillStyle = '#1d3a42'; b.font = `700 23px ${FONT}`; b.fillText('ANTES DE VOLAR:', 0, -32); b.font = `600 20px ${FONT}`; b.fillText('gas · morro · fe', 0, -4); b.fillText('No tocar al loro', 0, 22); b.font = `italic 600 16px ${FONT}`; b.fillText('firmado: Prat', 40, 44); b.restore();
  }
  _sport(b) {
    const D = this.D; this._plate(b, '#1c1e23'); b.fillStyle = '#ff4f9a'; b.fillRect(0, 0, this.W, 10);
    this.dial(b, 190, 190, 150, this._speed(D)); this.horizon(b, 512, 170, 130); this.dial(b, 834, 190, 150, this._alt()); this.dial(b, 512, 402, 78, this._rpm()); this.lamps(b, 30, 440, 380, this._warn(true).slice(0, 3)); this.lamps(b, 620, 440, 380, [['HUMO', '#ff8ac0', (v) => v.air.smoke], ['LÍMITE', '#ffb52e', (v) => v.air.zone !== 'ok'], ['TIERRA', '#5fe08a', (v) => v.air.onGround], ['RESERVA', '#ffb52e', LOW_FUEL]]);
  }
  _glass(b) {
    this._plate(b, '#24272e'); const H = this.H;
    for (const x of [24, 360, 696]) { b.fillStyle = '#0a0c10'; b.fillRect(x, 24, 304, H - 78); b.strokeStyle = '#4a505a'; b.lineWidth = 5; b.strokeRect(x, 24, 304, H - 78); }
    this.lamps(b, 24, H - 44, 640, this._warn(true)); this._pfd(24, 24, 304, H - 78); this._engine(360, 24, 304, H - 78); this._map(696, 24, 304, H - 78);
  }
  _heli(b) {
    const D = this.D, H = this.H, r = Math.min(100, H * 0.24); this._plate(b, '#2b2e35');
    this.dial(b, 130, r + 26, r, this._speed(D)); this.horizon(b, 130 + r * 2.45, r + 26, r); this.dial(b, 130 + r * 4.9, r + 26, r, this._alt());
    const y = H - r * 0.82 - 48; this.dial(b, 130, y, r * 0.78, { min: 0, max: 110, step: 50, label: 'ROTOR', unit: '%', val: (v) => v.air.rotor * 100, arcs: [[85, 105, '#38b45c'], [0, 60, '#e0402c']] }); this.rose(b, 130 + r * 2.45, y, r * 0.78); this.dial(b, 130 + r * 4.9, y, r * 0.78, this._vsi());
    b.fillStyle = '#0a0c10'; b.fillRect(740, 24, 256, H - 90); this._map(740, 24, 256, H - 90); this.lamps(b, 24, H - 40, 690, this._warn(false));
  }
  _pfd(x, y, w, h) {
    this.horizon(null, x + w / 2, y + h / 2, h * 0.62, [w / 2 - 4, h / 2 - 4]);
    this.gauges.push((c, v) => {
      const tape = (tx, val, step, tw, al) => { c.save(); c.beginPath(); c.rect(tx, y + 4, tw, h - 8); c.clip(); c.fillStyle = 'rgba(10,12,16,.55)'; c.fillRect(tx, y, tw, h); c.fillStyle = '#fff'; c.font = `600 18px ${FONT}`; c.textAlign = al; c.textBaseline = 'middle'; const px = 34 / step; for (let q = Math.floor(val / step - 5) * step; q < val + step * 5; q += step) if (q >= 0) c.fillText(String(Math.round(q)), al === 'left' ? tx + 8 : tx + tw - 8, y + h / 2 - (q - val) * px); c.fillStyle = '#0a0c10'; c.fillRect(tx, y + h / 2 - 15, tw, 30); c.strokeStyle = '#ffb52e'; c.lineWidth = 2; c.strokeRect(tx + 1, y + h / 2 - 15, tw - 2, 30); c.fillStyle = '#ffdf9a'; c.font = `700 24px ${FONT}`; c.fillText(String(Math.round(val)), al === 'left' ? tx + 8 : tx + tw - 8, y + h / 2 + 1); c.restore(); };
      tape(x + 4, v.air.airspeed * 3.6, 20, 58, 'right'); tape(x + w - 62, v.y, 20, 58, 'left'); c.fillStyle = 'rgba(10,12,16,.7)'; c.fillRect(x + w / 2 - 34, y + h - 32, 68, 26); c.fillStyle = '#fff'; c.font = `700 22px ${FONT}`; c.textAlign = 'center'; c.fillText(String(compass(v.heading)).padStart(3, '0') + '°', x + w / 2, y + h - 18);
    });
  }
  _engine(x, y, w, h) {
    this.gauges.push((c, v) => {
      const A = v.air; c.textAlign = 'center'; c.textBaseline = 'middle';
      for (let i = 0; i < 2; i++) { const cx = x + w * (0.27 + i * 0.46), cy = y + h * 0.36, r = h * 0.25, a = A.rotor * (0.22 + 0.76 * A.throttle); c.lineWidth = 9; c.strokeStyle = '#2b323c'; c.beginPath(); c.arc(cx, cy, r, Math.PI * 0.75, Math.PI * 2.25); c.stroke(); c.strokeStyle = a > 0.94 ? '#ffb52e' : '#4fe0a0'; c.beginPath(); c.arc(cx, cy, r, Math.PI * 0.75, Math.PI * (0.75 + 1.5 * a)); c.stroke(); c.fillStyle = '#fff'; c.font = `700 28px ${FONT}`; c.fillText(String(Math.round(a * 100)), cx, cy); c.font = `600 15px ${FONT}`; c.fillStyle = '#8fa3ad'; c.fillText('N1 ' + (i ? 'DER' : 'IZQ'), cx, cy + r * 0.86); }
      c.font = `600 19px ${FONT}`; c.fillStyle = A.gear > 0.95 ? '#4fe0a0' : A.gear > 0.05 ? '#ffb52e' : '#77838c'; c.fillText(A.gear > 0.95 ? 'TREN ABAJO' : A.gear > 0.05 ? 'TREN…' : 'TREN ARRIBA', x + w * 0.27, y + h * 0.82); c.fillStyle = A.flaps > 0.05 ? '#4fe0a0' : '#77838c'; c.fillText('FLAPS ' + Math.round(A.flaps * 30) + '°', x + w * 0.73, y + h * 0.82);
    });
  }
  _map(x, y, w, h) { // little moving map: coast, runway, own position
    this.gauges.push((c, v) => {
      const s = h / 900, px = v.position?.x || 0, pz = v.position?.z || 0, X = (a) => x + w / 2 + (a - px) * s, Y = (a) => y + h / 2 + (a - pz) * s;
      c.save(); c.beginPath(); c.rect(x + 4, y + 4, w - 8, h - 8); c.clip(); c.fillStyle = '#10313a'; c.fillRect(x, y, w, h); c.fillStyle = '#3d4d3a'; c.fillRect(X(-1300), Y(-1300), (470 + 1300) * s, 2800 * s); c.fillStyle = '#6d6a62'; c.fillRect(X(-600), Y(-600), 1000 * s, 1320 * s);
      c.strokeStyle = '#8f8a7c'; c.lineWidth = 1; for (let q = -560; q <= 385; q += 80) { c.beginPath(); c.moveTo(X(q), Y(-600)); c.lineTo(X(q), Y(720)); c.stroke(); } for (let q = -560; q <= 720; q += 80) { c.beginPath(); c.moveTo(X(-600), Y(q)); c.lineTo(X(400), Y(q)); c.stroke(); }
      const R = AIRPORT.runway; c.fillStyle = '#f4f0e4'; c.fillRect(X(R.x0), Y(R.z) - 3, (R.x1 - R.x0) * s, 6); c.fillStyle = '#ffb52e'; c.font = `700 15px ${FONT}`; c.textAlign = 'center'; c.fillText('PUNTA GARZA', X(0), Y(R.z) + 16);
      c.translate(x + w / 2, y + h / 2); c.rotate(compass(v.heading) * Math.PI / 180); c.fillStyle = '#ff7a4a'; c.beginPath(); c.moveTo(0, -14); c.lineTo(9, 11); c.lineTo(0, 5); c.lineTo(-9, 11); c.fill(); c.restore();
    });
  }
  draw(v) { const c = this.c; c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(this.bg, 0, 0); c.setTransform(this.k, 0, 0, this.k, 0, 0); for (const g of this.gauges) { c.save(); g(c, v); c.restore(); } this.tex.needsUpdate = true; }
}

// ============================================================================================ trails
// Stunt smoke, wing-tip vapour and rotor dust: one Points cloud aged on the GPU (one draw, no per-frame loop).
class Trail {
  constructor(scene, cap) {
    this.cap = cap; this.n = 0; this.last = 0; this.dirty = false;
    const g = this.g = new THREE.BufferGeometry(); this.A = {};
    for (const [k, s] of [['position', 3], ['aCol', 4], ['aLife', 4]]) { this.A[k] = new THREE.BufferAttribute(new Float32Array(cap * s), s).setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, this.A[k]); } // aLife: birth, life, size0, size1
    this.A.aLife.array.fill(-1e6);
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uNow: { value: 0 }, uScale: { value: 500 }, uLight: { value: new THREE.Color(1, 1, 1) }, uFog: { value: new THREE.Color() }, uFogR: { value: new THREE.Vector2(300, 1500) } }, transparent: true, depthWrite: false,
      vertexShader: 'attribute vec4 aCol, aLife; uniform float uNow, uScale; varying vec4 vC; varying float vD; varying float vR; void main(){ float k = (uNow - aLife.x) / aLife.y; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; if (k < 0.0 || k >= 1.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); float d = max(0.1, -mv.z); vD = d; float s = mix(aLife.z, aLife.w, 1.0 - pow(1.0 - clamp(k, 0.0, 1.0), 2.2)); gl_PointSize = min(s * uScale / d, 340.0); vC = aCol; vC.a *= smoothstep(0.0, 0.04, k) * pow(1.0 - clamp(k, 0.0, 1.0), 1.3) * smoothstep(1.0, 6.0, d); vR = fract(aLife.x * 7.31) * 6.28; }',
      fragmentShader: 'uniform vec3 uLight, uFog; uniform vec2 uFogR; varying vec4 vC; varying float vD; varying float vR; void main(){ vec2 p = gl_PointCoord * 2.0 - 1.0; float r = dot(p, p); if (r > 1.0) discard; float a = atan(p.y, p.x) + vR; float e = (1.0 - r) * (0.78 + 0.22 * sin(a * 3.0) * sin(a * 5.0 + 1.0)); float al = vC.a * smoothstep(0.0, 0.42, e); float sh = 0.8 + 0.2 * (-p.y); gl_FragColor = vec4(mix(vC.rgb * uLight * sh, uFog, smoothstep(uFogR.x, uFogR.y, vD) * 0.8), al);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}',
    });
    this.pts = new THREE.Points(g, this.mat); this.pts.frustumCulled = false; this.pts.renderOrder = 5; this.pts.visible = false; scene.add(this.pts);
  }
  add(t, x, y, z, r, g, b, a, life, s0, s1) {
    const i = this.n; this.n = (i + 1) % this.cap; const P = this.A.position.array, C = this.A.aCol.array, L = this.A.aLife.array;
    P[i * 3] = x; P[i * 3 + 1] = y; P[i * 3 + 2] = z; C[i * 4] = r; C[i * 4 + 1] = g; C[i * 4 + 2] = b; C[i * 4 + 3] = a; L[i * 4] = t; L[i * 4 + 1] = life; L[i * 4 + 2] = s0; L[i * 4 + 3] = s1; this.last = Math.max(this.last, t + life); this.dirty = true;
  }
  update(t, G) {
    this.pts.visible = t < this.last && !G.world?.space; if (!this.pts.visible) return;
    const U = this.mat.uniforms, W = G.world; U.uNow.value = t; U.uScale.value = (globalThis.innerHeight || 720) * G.renderer.getPixelRatio() * 0.5 * G.camera.projectionMatrix.elements[5];
    if (W?.hemi && W.sun) { const L = U.uLight.value; L.copy(W.hemi.color).multiplyScalar(W.hemi.intensity * 0.42).add(_col.copy(W.sun.color).multiplyScalar(W.sun.intensity * 0.2)); const m = Math.max(L.r, L.g, L.b); if (m > 1.1) L.multiplyScalar(1.1 / m); L.r = Math.max(L.r, 0.16); L.g = Math.max(L.g, 0.16); L.b = Math.max(L.b, 0.2); }
    if (G.scene.fog) { U.uFog.value.copy(G.scene.fog.color); U.uFogR.value.set(G.scene.fog.near, G.scene.fog.far); }
    if (this.dirty) { for (const k in this.A) this.A[k].needsUpdate = true; this.dirty = false; }
  }
}
const SMOKE = [['#ff4f9a', '#ffffff'], ['#18c2b8', '#ffffff'], ['#ffb52e', '#ff5e4d']];

// ============================================================================================ 5. the system
const _bodyShader = (sh) => {
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aMat; varying vec3 vMat;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvMat = aMat;');
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vMat;')
    .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor *= vMat.x;').replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor *= vMat.y;')
    .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vMat.z;');
};
const HELP = {
  plane: { key: 'Espacio: más gas · A/D: virar · S: subir · W: bajar · Shift o Z: menos gas y freno · C: cámara', pad: 'RT: más gas · Stick: volar · LT: menos gas y freno · Cruceta abajo: cámara', touch: 'SUBIR: más gas · Joystick: volar · BAJAR: menos gas y freno' },
  heli: { key: 'Espacio: subir · Shift o Z: bajar · W/S: avanzar y frenar · A/D: ladear · Q/E: girar · H: faro', pad: 'RT: subir · LT: bajar · Stick: moverse · LB/RB: girar', touch: 'SUBIR y BAJAR: altura · Joystick: moverse · Flechas curvas: girar' },
  acro: { key: 'Acrobacia: con altura, suelta S y tira otra vez: rizo · A+Q o D+E: tonel · H: humo · Espacio: más gas', pad: 'Acrobacia: con altura, suelta el stick y tira otra vez: rizo · Stick + LB/RB: tonel · R3: humo · RT: más gas', touch: 'Acrobacia: con altura, suelta el joystick y tira otra vez: rizo · Joystick + flecha curva: tonel · CLAXON: humo' },
};

export class Aircraft {
  constructor(G) {
    this.G = G;
    this.ready = false;            // true once types are registered and stands are filled
    this.types = [];               // registered type keys: 'avioneta', 'acrobata', 'reactor', 'heli', 'heliPesado', 'avion' (scenery only)
    this.def = DEF;                // tuning by type: stall, rotate, approach, top (m/s)...
    this.ambient = true;           // missions may switch the ambient traffic off
    this.t = 0; this.pack = 0; this.canopy = null; this.models = {}; this.panels = {}; this.slots = []; this.traffic = [];
    this.low = G.settings?.quality === 'low';
    this.cam = { yaw: 0, pitch: 0, idle: 9, dir: new THREE.Vector3(0, 0, 1), up: new THREE.Vector3(0, 1, 0), dist: 12, v: null, fov: 60, last: 0, lastP: 0 };
  }

  init() {
    const G = this.G, V = G.vehicles; if (!V?.registerType) return;
    this.root = new THREE.Group(); this.root.name = 'aircraft-fx'; G.scene.add(this.root);
    this._materials();
    for (const type of Object.keys(DEF)) {
      const D = DEF[type]; D.type = type;
      const v3 = (a) => ({ x: a[0], y: a[1], z: a[2] });
      V.registerType(type, {
        spec: { mass: D.mass, names: D.names, top: D.top },
        meta: { L: D.L, W: D.W, H: D.H, seat: v3(D.seat), seats: D.seats.map(v3), door: D.door, engine: D.engine, colR: D.colR, nC: D.nC, eye: D.eye, headPos: { x: 0, y: 0.3, z: D.box.z1 + 2.7 }, drawDist: (this.low ? 500 : 900) * (D.ambient ? 1.9 : 1) },
        air: () => Object.assign(makeAirState(D.kind), { stall: D.stall || 0, rotate: D.rotate || 0, top: D.top }),
        build: (v, opts) => this._build(v, D, opts || {}),
        update: (v, dt) => this._update(v, dt),
        render: (v, dt, vis) => this._render(v, dt, vis),
      });
      this.types.push(type);
    }
    this.trail = new Trail(this.root, this.low ? 1000 : 2600);
    this._makeStreaks(); this._makeShadow(); this._makeCanopy(); this._makeBeam();
    G.cameraRig?.registerMode?.('air', { when: (p) => !!p?.vehicle?.air, update: (rig, dt, p, looking) => this._airCam(rig, dt, p, looking) });
    G.cameraRig?.registerMode?.('chute', { when: (p) => !!p && !p.vehicle && p.alive !== false && (this.chuteOpen || this.pack > 0 && !p.grounded && !p.swimming && this._fallH > 5), update: (rig, dt, p, looking) => this._chuteCam(rig, dt, p, looking) });
    const E = G.events;
    E?.on?.('player:bailed', ({ v }) => { if (v?.air) this.giveChute(); });
    E?.on?.('player:enteredVehicle', ({ v }) => { this.pack = 0; if (v?.air) this._entered(v); });
    E?.on?.('player:exitedVehicle', () => { this._showHead(); if (G.cameraRig) G.cameraRig._nearT = undefined; this.cam.v = null; });
    E?.on?.('vehicle:removed', ({ v }) => { if (!v?.air || !v.bodyMesh) return; v.bodyMesh.skeleton.dispose(); v.discMesh?.geometry.dispose(); v.panelMesh?.geometry.dispose(); }); // geometry and textures are shared by type
    E?.on?.('player:respawned', () => this._dropCanopy(true));
    this._fillSlots();
    this.ready = true;
  }

  _materials() {
    const G = this.G, env = (m, k) => G.gfx?.registerEnvMaterial?.(m, k) || m;
    this.glassMat = env(new THREE.MeshPhysicalMaterial({ color: '#7fb4b8', transparent: true, opacity: 0.26, roughness: 0.04, metalness: 0.0, specularIntensity: 1, side: THREE.DoubleSide, depthWrite: false }), 1.7);
    this.wreckMat = new THREE.MeshStandardMaterial({ color: '#14110f', roughness: 0.95, metalness: 0.1 });
    // rotor / propeller blur: faint blades, brighter tip ring
    const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d'), im = x.createImageData(256, 256);
    for (let j = 0; j < 256; j++) for (let i = 0; i < 256; i++) {
      const dx = (i - 127.5) / 127, dy = (j - 127.5) / 127, r = Math.hypot(dx, dy), a = Math.atan2(dy, dx), k = (j * 256 + i) * 4;
      let al = r > 1 ? 0 : (0.36 + 0.3 * Math.pow(0.5 + 0.5 * Math.cos(a * 3), 3)) * (0.5 + 0.5 * r) * smoothstep(0.04, 0.16, r) * (1 - smoothstep(0.985, 1, r)); const tip = r > 0.962 && r < 0.985;
      im.data[k] = tip ? 255 : 58; im.data[k + 1] = tip ? 205 : 60; im.data[k + 2] = tip ? 90 : 66; im.data[k + 3] = 255 * al * (tip ? 0.95 : 1);
    }
    x.putImageData(im, 0, 0); const t = this.discTex = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    this.discMat = new THREE.MeshLambertMaterial({ map: t, transparent: true, depthWrite: false, side: THREE.DoubleSide, opacity: 0.55, emissive: '#30333a', emissiveIntensity: 0.4 });
  }

  // geometry + livery texture of one type and paint scheme, built once
  _model(D, li) {
    const key = D.type + li; if (this.models[key]) return this.models[key];
    const V = D.liveries[li % D.liveries.length], k = this.low ? 0.5 : D.ambient ? 0.75 : 1;
    const cv = document.createElement('canvas'); cv.width = cv.height = TEX * k; const ctx = cv.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, TEX, TEX); ctx.scale(k, k); D.paint(new Pen(ctx, D.box, k), V); ctx.setTransform(k, 0, 0, k, 0, 0); ctx.fillStyle = '#fff'; ctx.fillRect(0, 1010, TEX, 14);
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = this.low ? 2 : 8;
    const mat = new THREE.MeshStandardMaterial({ map: tex, vertexColors: true, roughness: 1, metalness: 1, emissive: '#aebbe0', emissiveMap: tex, emissiveIntensity: 0 }); mat.onBeforeCompile = _bodyShader; mat.customProgramCacheKey = () => 'sr-air'; this.G.gfx?.registerEnvMaterial?.(mat, 0.75);
    const mk = (lod) => { const B = new Builder(D.box, lod); B.V = V; D.build(B); return B.finish(); };
    const near = mk(false), far = mk(true);
    return (this.models[key] = { near, far, mat, V });
  }
  _build(v, D, opts) {
    const li = opts.livery ?? 0, M = this._model(D, li);
    v.def = D; v.livery = li; if (v.fuel === undefined) v.fuel = opts.fuel ?? 62 + makeRng(v.id * 4421 + 3)() * 38; v.color.set(M.V.a); v.reg = M.V.reg;
    v.fs = { q: new THREE.Quaternion(), h: v.heading, p: D.rest || 0, b: 0, cg: 0, ox: 0, oz: 0, spin: 0, free: false, idle: 9, ail: 0, elev: 0, rud: 0, flare: 0, agl0: 0, hitT: -9, toff: false, dust: 0, vis: 0, crash: false, still: 0 };
    v.air.pitch = v.fs.p; this._quat(v);
    const near = new THREE.Group(), bones = [], inv = [];
    for (const b of M.near.bones) { const o = new THREE.Bone(); o.position.set(...b.pos); o.quaternion.copy(b.q); o.userData.q = b.q; o.userData.p = b.pos; bones.push(o); inv.push(new THREE.Matrix4().compose(o.position, b.q, _b.set(1, 1, 1)).invert()); }
    const body = new THREE.SkinnedMesh(M.near.body, M.mat); for (const o of bones) body.add(o);
    body.bind(new THREE.Skeleton(bones, inv), new THREE.Matrix4()); body.boundingSphere = new THREE.Sphere(M.near.body.boundingSphere.center.clone(), M.near.body.boundingSphere.radius + 1); body.castShadow = true; body.receiveShadow = true;
    near.add(body);
    if (M.near.glass) { const g = new THREE.Mesh(M.near.glass, this.glassMat); g.renderOrder = 4; near.add(g); v.glassMesh = g; }
    if (D.panel) {
      const p = D.panel, P = this.panels[D.type] || (this.panels[D.type] = new Panel(D, this.low)), g = new THREE.PlaneGeometry(p.w, p.h); g.rotateY(Math.PI); g.rotateX(p.tilt);
      const m = new THREE.Mesh(g, P.mat); m.position.set(0, p.y, p.z - 0.012); near.add(m); v.panelMesh = m; v.panel = P;
    }
    if (D.disc || D.main) {
      const d = D.disc || D.main, g = new THREE.CircleGeometry(d.r * 1.01, 40), m = new THREE.Mesh(g, this.discMat); m.renderOrder = 6;
      if (D.main) { m.rotation.order = 'YXZ'; m.position.set(0, d.y + 0.03, d.z); m.rotation.x = -HP; } else m.position.set(0, d.y, d.z); m.visible = false; v.object.add(m); v.discMesh = m;
    }
    const far = new THREE.Mesh(M.far.body, M.mat); far.visible = false; far.castShadow = false;
    v.object.add(near); v.object.add(far); v.near = near; v.far = far; v.bodyMesh = body; v.bone = {}; M.near.bones.forEach((b, i) => { v.bone[b.name] = bones[i]; });
    if (opts.speed || opts.flying) this.launch(v, { speed: opts.speed || D.approach || 0, throttle: opts.throttle });
    if (v.driver) v.air.rotor = 1;
  }

  // =========================================================================== public API
  // every live aircraft (subset of vehicles.list)
  get list() { return (this.G.vehicles?.list || []).filter((v) => v.air); }
  /** Spawns on the exact spot (no road snapping). opts: { y, heading, persistent, driver, livery, speed (starts flying) }. Returns the vehicle or null. */
  spawn(type, x, z, opts = {}) {
    if (!this.types.includes(type)) return null;
    return this.G.vehicles.spawn(type, x, z, opts.heading || 0, opts);
  }
  /** Puts an aircraft in flight right where it is (missions, cutscenes): engine running, level. opts: { speed, throttle, climb } */
  launch(v, o = {}) {
    const D = v.def, A = v.air, S = v.fs, s = o.speed ?? (D.approach || 0);
    A.onGround = false; v.airborne = true; A.rotor = 1; A.throttle = o.throttle ?? (D.kind === 'heli' ? 0.5 : clamp((s / D.top) ** 2 + 0.12, 0.35, 1)); A.gear = D.retract && s > D.approach * 1.2 ? 0 : 1;
    S.h = v.heading; S.p = 0; S.b = 0; S.cg = 1; S.toff = true; S.free = false; v.velocity.set(Math.sin(v.heading) * s, o.climb || 0, Math.cos(v.heading) * s); v.speed = s; v.vy = o.climb || 0; this._quat(v); return v;
  }
  /** Vehicle parked at an AIRPORT stand / pad id ('P1', 'H2'...) or a city helipad id, respawned if it was destroyed. null until ready. */
  atStand(id) { return this.list.find((v) => v.standId === id && !v.exploded) || null; }
  standInfo(id) { return AIRPORT.stands.find((s) => s.id === id) || AIRPORT.pads.find((p) => p.id === id) || (this.G.world?.helipads || []).find((p) => p.id === id) || null; }
  /** Refills one stand now (mission start). Returns the aircraft. */
  refill(id) { const s = this.slots.find((q) => q.id === id); if (!s) return null; const v = this.atStand(id); if (v && Math.hypot(v.position.x - s.x, v.position.z - s.z) < 3 && v.health > 600) return v; if (v && v !== this.G.player?.vehicle) { v.standId = null; v.persistent = false; } return this._fillSlot(s); }

  /** 'ok' | 'warn' | 'hard' for a position */
  zoneOf(p) {
    const inside = (r) => p.x > r[0] && p.x < r[1] && p.z > r[2] && p.z < r[3];
    return !inside(FLIGHT.hard) || p.y > FLIGHT.ceiling + 60 ? 'hard' : !inside(FLIGHT.warn) || p.y > FLIGHT.ceiling ? 'warn' : 'ok';
  }

  /**
   * Flies v along path = [{ x, y, z, speed, land? }] without a pilot; Daniel may be a passenger (player.rideAs). It taxies, takes off when
   * a waypoint is higher, follows the straight legs, flares on `land` waypoints (touchdown point) and stops at the last one.
   * opts: { onDone(v), onPoint(i, v), release: leave it without driver at the end }. A null path stops it. Returns false if it could not start.
   */
  autopilot(v, path, opts = {}) {
    if (!v?.air || v.exploded) return false;
    if (!path || !path.length) { v.ap = null; if (v.driver === 'script') v.driver = null; return true; }
    if (v.driver === 'player') return false;
    // a parked aircraft on the landing place goes if nobody is near enough to see it leave
    for (const w of path) if (w.land) for (const o of [...this.list]) if (o !== v && !o.driver && !o.exploded && o !== this.G.player?.vehicle && Math.hypot(o.position.x - w.x, o.position.z - w.z) < 10 && Math.abs(o.y - w.y) < 4 && Math.hypot(o.position.x - this.G.player.position.x, o.position.z - this.G.player.position.z) > 60) { const s = this.slots.find((q) => q.v === o); if (s) { s.v = null; s.t = 0; } this.G.vehicles.remove(o); }
    v.driver = 'script'; v.ap = { path: path.map((p) => ({ ...p })), i: 0, from: { x: v.position.x, y: v.y, z: v.position.z }, opts, t: 0, done: false };
    v.air.rotor = Math.max(v.air.rotor, 0.6); return true;
  }

  // ---- parachute (on foot, in the air)
  get chuteOpen() { return this.G.player?.motion?.kind === 'chute'; }
  /** Gives Daniel a pack (automatic when he bails out of an aircraft): main and reserve. */
  giveChute() { this.pack = 2; this._bailT = this.t; this._chuteHint = false; }
  /** Opens it if he is falling and more than 12 m above the ground. Returns true if it opened. */
  openChute() {
    const P = this.G.player; if (!P || P.vehicle || P.grounded || P.swimming || !P.alive || P.motion || this.pack <= 0 || this.G.world?.space) return false;
    if (P.velocity.y > -6 || this._height() < 12) return false;
    this.pack--; this._openCanopy(P); return true;
  }

  serialize() { return {}; }       // aircraft are not saved: the stands are refilled on load
  deserialize() {
    this._dropCanopy(true); this.pack = 0; if (!this.ready) return;
    const V = this.G.vehicles, P = this.G.player;
    for (const v of this.list) if (v !== P?.vehicle && !v.def.ambient) V.remove(v);
    for (const s of this.slots) { s.v = null; s.t = 0; } this._fillSlots();
  }

  // =========================================================================== stands, respawn, ambient traffic
  _fillSlots() {
    const W = this.G.world; if (!this.slots.length || this._pads !== (W?.helipads?.length || 0)) {
      const S = [], south = (LAYOUT.BOUNDS?.z1 || 0) >= AIRPORT.runway.z + AIRPORT.runway.width;
      const kind = { plane: 'avioneta', stunt: 'acrobata', jet: 'reactor' }, n = {};
      if (south) {
        for (const s of AIRPORT.stands) { const type = kind[s.kind] || 'avioneta', i = n[type] = (n[type] ?? -1) + 1; S.push({ id: s.id, type, x: s.x, z: s.z, heading: s.heading, livery: i }); }
        for (const p of AIRPORT.pads) S.push({ id: p.id, type: p.id === 'H2' ? 'heliPesado' : 'heli', x: p.x, z: p.z, heading: 0, livery: p.id === 'H3' ? 1 : 0 });
      }
      const ids = new Set(AIRPORT.pads.map((p) => p.id));
      (W?.helipads || []).filter((p) => !ids.has(p.id)).slice(0, 3).forEach((p, i) => S.push({ id: p.id, type: 'heli', x: p.x, z: p.z, y: p.y || 0, heading: p.heading || 0, livery: 2 - i % 3 }));
      this.slots = S.map((s) => ({ ...s, ...(this.slots.find((q) => q.id === s.id) || { v: null, t: 0 }) })); this._pads = W?.helipads?.length || 0;
    }
    for (const s of this.slots) if (!s.v || s.v.removed) this._fillSlot(s);
  }
  _fillSlot(s) {
    const y = s.y ?? this.G.world?.supportAt?.(s.x, s.z, 1.5, 0.5).y ?? 0, v = this.spawn(s.type, s.x, s.z, { y, heading: s.heading, livery: s.livery % DEF[s.type].liveries.length });
    if (v) { v.standId = s.id; s.v = v; s.t = 0; } return v;
  }
  _slotsUpdate(dt) {
    const P = this.G.player, pp = P?.position; if (!pp) return;
    if (this._pads !== (this.G.world?.helipads?.length || 0)) this._fillSlots();
    const fly = P.vehicle?.air?.kind === 'heli' && !P.vehicle.air.onGround;
    for (const s of this.slots) {
      // while Daniel flies a helicopter the light ones parked far away leave their pads, so he finds them free
      if (fly && s.type === 'heli' && s.v && s.v !== P.vehicle && !s.v.driver && !s.v.removed && Math.hypot(pp.x - s.x, pp.z - s.z) > 280 && Math.hypot(s.v.position.x - s.x, s.v.position.z - s.z) < 3) { s.v.standId = null; this.G.vehicles.remove(s.v); s.v = null; s.t = 0; }
      const v = s.v, away = !v || v.removed || v.exploded || v.sinking || Math.hypot(v.position.x - s.x, v.position.z - s.z) > 25 || Math.abs(v.y - (s.y || 0)) > 6;
      if (!away) { s.t = 0; continue; }
      if (v && (v === P.vehicle || v.driver === 'script')) { s.t = 0; continue; }
      s.t += dt; if (fly && s.type === 'heli') s.t = Math.min(s.t, 150); if (s.t < 180 || Math.hypot(pp.x - s.x, pp.z - s.z) < 150) continue;
      if (v && !v.removed) { if (Math.hypot(pp.x - v.position.x, pp.z - v.position.z) < 150) continue; if (v.standId === s.id) v.standId = null; this.G.vehicles.remove(v); }
      if (this.list.some((o) => Math.hypot(o.position.x - s.x, o.position.z - s.z) < 9 && Math.abs(o.y - (s.y || 0)) < 5)) continue;
      this._fillSlot(s);
    }
  }
  _trafficUpdate(dt) {
    const G = this.G, P = G.player, R = AIRPORT.runway; if (!P || G.world?.space) return;
    this.traffic = this.traffic.filter((v) => !v.removed);
    for (const v of this.traffic) {
      if (v.exploded) { v.persistent = false; continue; }
      // something on the runway while it is still high: go around
      if (v.type === 'avion' && v.ap && v.ap.path[v.ap.i]?.land && v.y > 9 && !v.ap.around) {
        const block = G.vehicles.list.some((o) => o !== v && o.y < 6 && !o.exploded && Math.abs(o.position.z - R.z) < 19 && o.position.x > -430 && o.position.x < 440);
        if (block && v.position.x < 900) { v.ap.around = true; this.autopilot(v, [{ x: 0, y: 95, z: R.z, speed: 70 }, { x: -700, y: 190, z: R.z - 40, speed: 80 }, { x: -1900, y: 300, z: R.z - 200, speed: 90 }], { onDone: (o) => G.vehicles.remove(o) }); v.ap.around = true; }
      }
    }
    if (!this.ambient || G.state?.phase !== 'playing' || (LAYOUT.BOUNDS?.z1 || 0) < 1050) return;
    this._linerT = (this._linerT ?? 50) - dt; this._lightT = (this._lightT ?? 25) - dt;
    if (this._linerT <= 0) { this._linerT = 330; if (!this.traffic.some((v) => v.type === 'avion')) this.spawnAirliner(); }
    if (this._lightT <= 0) { this._lightT = 240; if (!this.traffic.some((v) => v.type === 'avioneta')) this._spawnLight(); }
  }
  /** Scenery airliner: lands from the sea on 27, taxies round and takes off again towards the sea. */
  spawnAirliner(from = 1750) {
    const R = AIRPORT.runway, T = AIRPORT.taxiway.z, v = this.spawn('avion', from, R.z, { y: 6 + (from - R.touchdown27) * 0.125, heading: -HP, driver: 'script', speed: 60 }); if (!v) return null;
    this.traffic.push(v); v.object.visible = false;
    const out = () => this.G.vehicles.remove(v);
    this.autopilot(v, [{ x: R.touchdown27, y: 0, z: R.z, speed: 54, land: true }, { x: -165, y: 0, z: R.z, speed: 13 }, { x: -200, y: 0, z: R.z - 14, speed: 7 }, { x: -203, y: 0, z: T + 12, speed: 7 }, { x: -222, y: 0, z: T, speed: 6 }, { x: -385, y: 0, z: T, speed: 10 }, { x: -409, y: 0, z: T + 14, speed: 5 }, { x: -408, y: 0, z: R.z - 14, speed: 6 }, { x: -388, y: 0, z: R.z, speed: 5 }, { x: 700, y: 60, z: R.z, speed: 85 }, { x: 1900, y: 260, z: R.z - 60, speed: 95 }], { onDone: out });
    return v;
  }
  _spawnLight() {
    const v = this.spawn('avioneta', 560, -900, { y: 150, heading: 0, driver: 'script', speed: 48, livery: 1 }); if (!v) return; this.traffic.push(v);
    const loop = [[545, 120, -500], [560, 110, 250], [560, 130, 700], [430, 165, 860], [-420, 190, 860], [-640, 200, 600], [-650, 210, -480], [-420, 200, -700], [420, 170, -700]].map(([x, y, z]) => ({ x, y, z, speed: 48 }));
    this.autopilot(v, [...loop, ...loop, { x: 700, y: 200, z: -1500, speed: 60 }], { onDone: () => this.G.vehicles.remove(v) });
  }

  // =========================================================================== per step
  update(dt) {
    const G = this.G; if (!(dt > 0) || !this.ready) return;
    this.t += dt; this._slotT = (this._slotT || 0) + dt;
    if (this._slotT > 1) { this._slotsUpdate(this._slotT); this._trafficUpdate(this._slotT); this._slotT = 0; }
    const P = G.player; this._fallH = P ? this._height() : 0;
    this._reach(P); this._fall(dt, P); this._canopyUpdate(dt, P);
    if (this._headOff && !(P?.vehicle?.air && (G.cameraRig?.airView | 0) === 2)) this._showHead();
    this.root.visible = !G.world?.space;
    const lift = 0.05 * (G.world?.nightFactor || 0); for (const k in this.models) this.models[k].mat.emissiveIntensity = lift;   // moonlight: never a black silhouette
    this.trail.update(this.t, G); this._streaks(dt, P); this._shadow(P); this._beam(P);
  }
  _height() { const P = this.G.player, p = P.position; return p.y - (this.G.world?.supportAt?.(p.x, p.z, p.y).y ?? 0); }
  // doors of the long aircraft are more than 3.5 m away from their centre: F works at the door too
  _reach(P) {
    const G = this.G; if (P?.vehicle) this._leftT = this.t; if (!P || this.t - (this._leftT ?? -9) < 0.5 || !P.grounded || P.vehicle || P._enter || P.motion || !P.alive || P.nearVehicle || P.state !== 'foot' || G.state?.phase !== 'playing' || G.world?.space || G.state.uiOpen) return;
    let best = null, bd = 3.2;
    for (const v of this.list) { if (v.wrecked || v.driver || v.distP > 16 || Math.abs(v.y - P.position.y) > 2.5) continue; const D = v.def.door, s = Math.sin(v.heading), c = Math.cos(v.heading), d = Math.hypot(v.position.x + D[0] * c + D[2] * s - P.position.x, v.position.z - D[0] * s + D[2] * c - P.position.z); if (d < bd) { bd = d; best = v; } }
    if (!best) return;
    if (this._reachV !== best) { this._reachV = best; G.hud?.help?.('Pulsa F para subir ' + (/^(Garza|Lib)/.test(best.name) ? 'a la ' : 'al ') + best.name, 2500); }
    if (G.input?.action?.('enter')) P.enterVehicle(best);
  }
  _entered(v) {
    const G = this.G, P = G.player, I = G.input, C = this.cam; C.v = null; if (P?.passenger) return;
    const mode = I?.touch?.active ? 'touch' : I?.pad ? 'pad' : 'key', seen = this._seen || (this._seen = {});
    if (!seen[v.air.kind]) { seen[v.air.kind] = true; G.hud?.help?.(HELP[v.air.kind][mode], 9000); }
    if (v.def.acro && !seen.acro) { seen.acro = true; seen.plane = true; G.hud?.help?.(HELP.acro[mode], 11000); }
    if (v.standId === 'policia' && !v.stolen && !this.G.missions?.run) { v.stolen = true; G.events?.emit?.('crime', { type: 'policeHeli', position: v.position.clone(), severity: 1, vehicle: v }); G.hud?.notify?.('Ese helicóptero era de la comisaría', 2600); }
    G.hud?.notify?.(v.name + ' · ' + (v.reg || ''), 2200);
  }

  _quat(v) { const S = v.fs; S.q.setFromEuler(_eu.set(-S.p, S.h, S.b, 'YXZ')); }
  _euler(v) { // attitude -> heading, pitch, bank
    const S = v.fs, f = _a.set(0, 0, 1).applyQuaternion(S.q), l = _b.set(1, 0, 0).applyQuaternion(S.q), u = _c.set(0, 1, 0).applyQuaternion(S.q);
    S.p = Math.asin(clamp(f.y, -1, 1)); if (Math.hypot(f.x, f.z) > 0.02) S.h = Math.atan2(f.x, f.z); S.b = Math.atan2(l.y, u.y);
  }

  // what the pilot asks for: sticks (player), nothing (nobody)
  _ctl(v) {
    const G = this.G, P = G.player, o = this._c0 || (this._c0 = { pitch: 0, roll: 0, yaw: 0, power: 0, player: false });
    o.pitch = o.roll = o.yaw = o.power = 0; o.player = false;
    if (v.driver === 'player' && P?.vehicle === v && !P.passenger) {
      o.player = true;
      if (G.state.phase === 'playing' && !G.state.uiOpen) {
        const f = G.input?.fly?.(); if (f) { o.pitch = f.pitch; o.roll = f.roll; o.yaw = f.yaw; o.power = f.power; }
        if (G.input?.action?.('horn')) { if (v.def.acro) { v.air.smoke = !v.air.smoke; G.hud?.notify?.(v.air.smoke ? 'Humo encendido' : 'Humo apagado', 1000); } else if (v.air.kind === 'heli') { v.air.light = !v.air.light; G.hud?.notify?.(v.air.light ? 'Faro encendido' : 'Faro apagado', 1000); } }
      }
    }
    return o;
  }

  _update(v, dt) {
    const A = v.air, S = v.fs, D = v.def;
    v.position.x -= S.ox; v.position.z -= S.oz; S.ox = S.oz = 0;                       // undo the visual pivot offset of the last frame
    if (v.exploded) { this._wreck(v, dt); return; }
    if (v.sinking) { v.sinkT += dt; v.y -= dt * 0.55; S.p = damp(S.p, 0.25, 0.6, dt); this._quat(v); v.velocity.multiplyScalar(Math.exp(-2 * dt)); return; }
    if (v.y > 500) return;
    const idle = !v.driver && A.onGround && Math.abs(v.speed) < 0.05 && A.rotor < 0.005;
    if (idle) { v.speed = 0; v.airborne = false; if ((S.still += dt) > 0.5) { v.velocity.set(0, 0, 0); return; } } else S.still = 0;
    // no health left or nothing in the tank: engine out
    if (v.driver === 'player') this._fuel(v, dt); const out = v.health <= 0 || !!v.dry, on = !!v.driver && !out, r0 = A.rotor;
    A.rotor = clamp(A.rotor + dt * (on ? 1 / (D.kind === 'heli' ? 3 : 1.4) : -1 / (D.kind === 'heli' ? 9 : 4)), 0, 1);
    if (r0 === 0 && A.rotor > 0) this._cough(v);
    const c = this._ctl(v); if (v.ap) this._pilot(v, dt); else v.cmd = null;
    A.zone = this.zoneOf({ x: v.position.x, y: v.y, z: v.position.z });
    if (A.zone === 'hard' && c.player && !S.hard) { S.hard = true; this.G.hud?.notify?.('La torre te devuelve a Puerto Palmera', 2600); } else if (A.zone === 'ok') S.hard = false;
    (D.kind === 'heli' ? this._heli : this._plane).call(this, v, dt, c, out);
    if (!v.removed && !v.exploded && D.rotorR && !A.onGround && v.driver !== 'script') this._others(v, dt);
    if (v.removed || v.exploded) return;
    A.airspeed = v.velocity.length(); A.vy = v.velocity.y; v.vy = v.velocity.y; A.pitch = S.p; A.bank = S.b; v.heading = S.h; v.airborne = !A.onGround;
    const sup = this.G.world?.supportAt?.(v.position.x, v.position.z, v.y, 0.6); A.agl = Math.max(0, v.y - (sup?.y ?? 0));
    if (!A.onGround && !S.toff && A.agl > 3) { S.toff = true; this.G.events?.emit?.('aircraft:takeoff', { v }); }
    if (D.retract) A.gear = clamp(A.gear + dt * (A.onGround || A.agl < 100 && A.airspeed < D.approach * 1.55 && v.velocity.y < 1.5 || A.agl < 12 ? 0.55 : A.agl > 18 ? -0.45 : 0), 0, 1);
    S.cg = damp(S.cg, A.onGround ? 0 : 1, 4, dt);
    this._smokeFx(v, dt);
  }

  // the tank: v.fuel in %, about a quarter of an hour flat out. Script pilots never look at it, and a job never lets it run out
  _fuel(v, dt) {
    const G = this.G, A = v.air, was = v.fuel, run = G.missions?.run, thr = A.throttle * A.rotor; if (!v.dry) v.fuel = Math.max(run ? 8 : 0, Math.min(was, was - dt * (A.rotor * 0.012 + thr * (v.def.jet ? 0.1 : 0.075))));
    v.km = (v.km || 0) + v.velocity.length() * dt / 1000;
    if (v.fuel <= 0 && !v.dry) { v.dry = true; G.audio?.play?.('empty', {}); G.hud?.notify?.(A.onGround ? 'Sin combustible' : A.kind === 'heli' ? 'Sin combustible. Baja recto y tira del mando justo antes de tocar' : 'Sin combustible. Morro abajo, planea y busca dónde posarte', 5600); }
    if (v.fuel < 12 && was >= 12) G.hud?.notify?.('Reserva de combustible: en Punta Garza y en los helipuertos hay más', 4200);
    if (!A.onGround || Math.abs(v.speed) > 1 || v.fuel > 97) { if (!A.onGround) this._pumpAt = null; return; }
    let near = null; for (const s of this.slots) if (Math.abs(v.y - (s.y || 0)) < 3 && Math.hypot(s.x - v.position.x, s.z - v.position.z) < 16) { near = s; break; } if (!near) return;
    if (this._pumpAt !== near) { this._pumpAt = near; G.hud?.help?.(G.input?.touch?.active ? 'Mantén el botón de acción para llenar el depósito' : 'Mantén [G] para echar {combustible} · $2 el litro', 4200); }
    if (!(G.input?.held?.('interact') || G.input?.down?.('KeyG'))) return; if (G.state.money < 1) { if (!(this._poor > this.t)) { this._poor = this.t + 4; G.hud?.notify?.('Ni para medio litro'); } return; }
    const n = Math.min(dt * 12, 100 - v.fuel); v.fuel += n; if (v.fuel > 0.5) v.dry = false; this._bill = (this._bill || 0) + n * 1.8; while (this._bill >= 1 && G.state.money > 0) { this._bill--; G.state.money--; }
    if (this.t - (this._glug || 0) > 0.45) { this._glug = this.t; G.audio?.play?.('ui', { pitch: 0.6, volume: 0.4 }); } if (v.fuel > 97) G.hud?.notify?.('Depósito lleno');
  }
  /** What vehicles.dash cannot work out by itself: revs, litres, use per hundred kilometres and how far that goes at this speed. */
  dash(v) {
    const D = v.def, A = v.air, o = v._fly || (v._fly = { idle: 700, redline: 2700, oil: 1, battery: 1, tank: 0 }), k = A.throttle, jet = !!D.jet; o.idle = jet ? 6500 : 700; o.redline = jet ? 22000 : 2700; o.rpm = A.rotor * (o.idle + (o.redline * 0.96 - o.idle) * k); o.tank = D.fuelTank || (jet ? 1400 : A.kind === 'heli' ? 320 : 180);
    o.fuel = clamp((v.fuel ?? 100) / 100, 0, 1); o.litres = o.fuel * o.tank; const burn = (0.012 + 0.075 * Math.max(0.3, k)) * o.tank / 100, sp = Math.max(A.airspeed, D.top * 0.5); o.consumption = burn / sp * 1e5 / 8; o.range = o.litres / o.consumption * 100;       // the map is small: a real tank would never empty in it
    o.temp = 0.42 + 0.18 * k * A.rotor + (v.health < 350 ? 0.4 : 0); o.engine = A.rotor > 0.05 && !v.dry; o.power = o.engine ? k : 0; o.cv = D.cv || (jet ? 3200 : A.kind === 'heli' ? 420 : 180); o.odo = v.km || 0; o.check = v.health < 350 || !!v.dry; return o;
  }

  // =========================================================================== planes
  _plane(v, dt, c, out) {
    const G = this.G, D = v.def, A = v.air, S = v.fs, W = G.world, cmd = v.cmd, assist = !!cmd || G.settings.flyAssist !== false;
    if (c.player && !out) A.throttle = clamp(A.throttle + c.power * dt * 0.75, 0, 1); else if (cmd) A.throttle = damp(A.throttle, cmd.thr, 2.5, dt); else if (!c.player) A.throttle = Math.max(0, A.throttle - dt * (A.onGround ? 0.5 : 0.04)); if (out) A.throttle = Math.max(0, A.throttle - dt);
    const eng = out ? 0 : A.rotor, thr = A.throttle * eng;
    let V = v.velocity.length(); const gd = A.onGround;
    const flapT = V < D.stall * 1.75 && (gd ? V > 3 || thr > 0.3 : A.agl < 160) ? 1 : 0; A.flaps = damp(A.flaps, flapT, 1.4, dt);
    S.ail = damp(S.ail, cmd ? clamp((cmd.bank - S.b) * 2, -1, 1) : c.roll, 10, dt); S.elev = damp(S.elev, cmd ? clamp((cmd.gamma - S.p) * 3, -1, 1) : c.pitch, 10, dt); S.rud = damp(S.rud, clamp(cmd ? cmd.steer || 0 : c.yaw + c.roll * 0.4, -1, 1), 9, dt);

    if (gd) {
      // ---- rolling: throttle, brakes, nose-wheel steering, rotation
      let f = v.velocity.x * Math.sin(S.h) + v.velocity.z * Math.cos(S.h);
      const brake = cmd ? cmd.brake : c.player ? (c.power < -0.1 && A.throttle < 0.03 ? -c.power : 0) : v.driver ? 0 : 0.6;
      f += (D.thrust * Math.pow(thr, 1.3) * (1 - (f / D.top) ** 2)) * dt;
      const fr = 0.45 + brake * 9 + (A.throttle < 0.05 && f > D.stall ? 1.6 : 0);
      if (c.player && c.power < -0.1 && A.throttle < 0.02 && f < 0.4) f = damp(f, -2.6, 1.5, dt); else f = f > 0 ? Math.max(0, f - fr * dt) : Math.min(0, f + (fr + 1) * dt);   // holding the brake at a stop backs up slowly
      const st = cmd ? clamp(cmd.steer || 0, -1, 1) : clamp(c.roll + c.yaw, -1, 1); S.steer = damp(S.steer || 0, st, 6, dt);
      const turn = S.steer * clamp(f / 4, -1, 1) * lerp(1.05, 0.1, clamp(f / 45, 0, 1)) * (D.L > 20 ? 0.75 : 1); S.h = wrapAngle(S.h - turn * dt);
      const up = c.pitch > 0.15 || cmd?.rotate, fast = f > D.rotate * 0.9; let pT = lerp(D.rest || 0, 0, smoothstep(6, D.stall * 0.8, f)); if (fast && (up || assist && thr > 0.5 && f > D.rotate * 1.1)) pT = 0.17;
      const slope = this._slope(v); S.p = damp(S.p, pT + slope.p, fast ? 3.4 : 4, dt); S.b = damp(S.b, slope.b - S.steer * clamp(f / 40, 0, 1) * 0.04, 5, dt); S.free = false; this._quat(v);
      v.velocity.set(Math.sin(S.h) * f, slope.vy * f, Math.cos(S.h) * f); v.speed = f; A.stalled = false;
      if (fast && S.p - slope.p > 0.09 && f > D.stall * 1.05) { A.onGround = false; v.airborne = true; v.velocity.y = Math.max(1.4, f * 0.045); S.liftT = this.t; }
      this._move(v, dt); return;
    }

    // ---- flying
    const L = clamp((V / (D.stall * (assist && v.driver ? 0.84 : 1))) ** 2, 0, 1), aoa = Math.min(0.16, 0.12 * (D.stall / Math.max(V, 10)) ** 2 + 0.005);
    A.stalled = V < D.stall * (assist && v.driver ? 0.86 : 0.98) && A.agl > 2.5;
    const hard = A.zone === 'hard' && (c.player || !v.driver);
    // free attitude: loops and rolls (Libélula, or the assists are off)
    const barrel = Math.abs(c.roll) > 0.4 && Math.abs(c.yaw) > 0.4 && Math.sign(c.roll) === Math.sign(c.yaw);
    // Libélula: S climbs like in the other planes; loops need a new pull on the stick once there is air below
    if (A.agl < 40 && !S.free) S.loop = false; else if (c.pitch < 0.1 && A.agl > 55) S.loop = true;
    const wantFree = !cmd && !hard && (D.acro || !assist) && c.player && (!assist || Math.abs(c.pitch) > 0.1 && ((S.p > 0.55 || S.p < -0.6) && S.loop || S.free) || barrel || Math.abs(S.b) > D.bank + 0.12 || Math.abs(S.p) > 0.95 || S.free && (Math.abs(S.b) > 0.8 || Math.abs(S.p) > 0.7));
    const moving = Math.abs(c.pitch) + Math.abs(c.roll) + Math.abs(c.yaw) > 0.08; S.idle = moving ? 0 : S.idle + dt;
    const eff = clamp(V / (D.stall * 1.15), 0.25, 1);
    if (wantFree) {
      S.free = true; const rr = (D.roll || 1.8) * eff, pr = (D.pitchRate || 0.95) * eff; let wx = c.pitch * pr, wz = c.roll * rr, wy = c.yaw * 0.5;
      const upright = Math.abs(S.b) < D.bank + 0.1 && Math.abs(S.p) < 1.0;
      if (assist && upright && !barrel) wz = clamp((c.roll * D.bank - S.b) * 3.5, -rr, rr);
      if (assist && S.idle > 0.25) { wz = clamp(-S.b * 2.6, -rr * 0.75, rr * 0.75); wx = Math.abs(S.b) < 1 ? clamp((aoa - S.p) * 1.8, -pr, pr) : 0; }
      if (A.stalled) wx = lerp(wx, S.p > -0.5 ? -0.9 : 0, 0.8);
      S.wx = damp(S.wx || 0, wx, 7, dt); S.wz = damp(S.wz || 0, wz, 8, dt);
      S.q.multiply(_q.setFromAxisAngle(_a.set(1, 0, 0), -S.wx * dt)).multiply(_q.setFromAxisAngle(_a.set(0, 0, 1), S.wz * dt)).multiply(_q.setFromAxisAngle(_a.set(0, 1, 0), -wy * dt));
      _b.set(1, 0, 0).applyQuaternion(S.q); S.q.premultiply(_q.setFromAxisAngle(UP, -clamp(_b.y, -1, 1) * Math.max(0, Math.cos(S.p)) * G0 * 1.25 / Math.max(V, D.stall) * dt)).normalize(); // banked wings turn
      this._euler(v);
    } else {
      if (S.free) { S.free = false; S.wx = S.wz = 0; }
      let bankT, gT, yaw = 0; const rate = D.roll * eff;
      if (cmd) { bankT = cmd.bank; gT = cmd.gamma; }
      else if (hard) { const e = wrapAngle(Math.atan2(0 - v.position.x, 250 - v.position.z) - S.h); bankT = clamp(-e * 1.4, -D.bank * 0.9, D.bank * 0.9); gT = v.y > FLIGHT.ceiling ? -0.2 : v.y < 60 ? 0.2 : 0.02; }
      else if (!v.driver) { bankT = S.b + Math.sin(v.id) * dt * 0.05; bankT = clamp(bankT + Math.sign(Math.sin(v.id)) * 0.1, -0.5, 0.5); gT = -0.09; }   // nobody at the controls
      else {
        bankT = c.roll * D.bank; yaw = c.yaw; gT = c.pitch > 0 ? c.pitch * (D.acro && !S.loop ? Math.min(D.pitchUp, 0.5) : D.pitchUp) : c.pitch * 0.62;
        if (assist && Math.abs(c.pitch) < 0.05 && A.throttle > 0.6 && A.agl < 45 && this.t - S.liftT < 14) gT = 0.13;       // hands off after take-off: it keeps climbing by itself
        if (!assist && Math.abs(c.roll) < 0.05) bankT = S.b;
      }
      if (assist || !v.driver) {
        // never into a stall: the nose comes down before the speed runs out
        const gm = clamp((V - D.stall * 1.12) / (D.stall * 0.5), -0.16, 1) * D.pitchUp; gT = Math.min(gT, gm);
      }
      gT = Math.min(gT, clamp((FLIGHT.ceiling + 25 - v.y) / 90, -0.25, 1));
      // landing help: near the ground the descent is softened until the wheels touch
      if (assist && v.driver && A.gear > 0.4) { const a = A.agl, fl = a < 30 && (!cmd || cmd.flare); if (fl) { const vm = -(A.throttle < 0.62 && Math.abs(c.pitch) < 0.3 || cmd ? 0.9 + a * 0.34 : 2.6 + a * 0.75); gT = Math.max(gT, vm / Math.max(V, 12)); } if (a < 7) bankT = clamp(bankT, -0.1 - a * 0.06, 0.1 + a * 0.06); }
      if (A.stalled) { gT = assist && v.driver && A.agl < 35 ? Math.max(gT, -0.1) : Math.min(gT, -0.32); bankT *= 0.4; }
      S.b += clamp((bankT - S.b) * (1 - Math.exp(-3.4 * dt)), -rate * dt, rate * dt);
      const pT = gT + aoa + Math.abs(S.b) * 0.03; S.pv = damp(S.pv || 0, clamp((pT - S.p) * 3.2, -1.0, 1.0) * eff, 6, dt); S.p += S.pv * dt;
      S.h = wrapAngle(S.h - (Math.tan(clamp(S.b, -1.2, 1.2)) * G0 * (hard ? 2.4 : 1.3) / Math.max(V, D.stall) + yaw * 0.32) * dt);
      this._quat(v);
    }
    // the path follows the nose; energy: thrust, drag, climb
    const nose = _a.set(0, 0, 1).applyQuaternion(S.q), upv = _b.set(0, 1, 0).applyQuaternion(S.q), dir = _c.copy(v.velocity).multiplyScalar(1 / Math.max(V, 0.1));
    const want = _d.copy(nose).addScaledVector(upv, -aoa * (S.free && upv.y < 0 ? -0.4 : 1)).normalize();
    dir.lerp(want, 1 - Math.exp(-(S.free ? 3.2 : 4.6) * L * dt)).normalize();
    const over = Math.max(0, V - (cmd ? cmd.speed + 2 : 999));
    V += (D.thrust * thr * (1 - 0.12 * Math.abs(S.b)) - D.thrust * (V / D.top) ** 2 - 0.35 - (A.gear * 0.25 + A.flaps * 0.55) * (V / D.stall) * (thr < 0.4 ? 1 : 0.35) - over * 0.35 - Math.min(2.5, Math.abs(S.wx || 0) * (S.free ? 1.2 : 0)) - G0 * 0.7 * dir.y) * dt;
    V = clamp(V, 3, D.top * 1.35);
    v.velocity.copy(dir).multiplyScalar(V); v.velocity.y -= G0 * (1 - L) * dt * 1.2;
    v.speed = V;
    this._move(v, dt);
  }

  // =========================================================================== helicopters
  _heli(v, dt, c, out) {
    const G = this.G, D = v.def, A = v.air, S = v.fs, cmd = v.cmd, assist = !!cmd || G.settings.flyAssist !== false;
    const pow = A.rotor * (out ? 0.3 : 1), hard = A.zone === 'hard' && c.player;
    let pit = -c.pitch, rol = c.roll, yaw = c.yaw, vyT = c.power > 0 ? c.power * D.climb : c.power * D.sink;            // pit + = forward
    if (hard) { const e = wrapAngle(Math.atan2(0 - v.position.x, 250 - v.position.z) - S.h); yaw = clamp(-e * 1.5, -1, 1); pit = Math.abs(e) < 0.7 ? 0.8 : 0; rol = 0; if (v.y > FLIGHT.ceiling) vyT = -5; }
    if (cmd) { yaw = cmd.yaw; vyT = cmd.vy; }
    if (!v.driver) { vyT = -11; yaw = 0.35; }
    if (v.y > FLIGHT.ceiling - 20) vyT = Math.min(vyT, clamp((FLIGHT.ceiling + 30 - v.y) * 0.18, -5, 9));
    S.ail = damp(S.ail, rol, 9, dt); S.elev = damp(S.elev, -pit, 9, dt); S.rud = damp(S.rud, yaw, 9, dt);
    const s = Math.sin(S.h), co = Math.cos(S.h), vf = v.velocity.x * s + v.velocity.z * co, vr = -v.velocity.x * co + v.velocity.z * s;         // forward, right
    if (A.onGround) {
      A.throttle = damp(A.throttle, clamp(c.power, 0, 1) * 0.6, 3, dt); const k = Math.exp(-6 * dt); v.velocity.x *= k; v.velocity.z *= k; v.velocity.y = 0; v.speed = vf * k;
      const sl = this._slope(v); S.p = damp(S.p, sl.p, 5, dt); S.b = damp(S.b, sl.b, 5, dt); S.yr = 0; this._quat(v);
      if (v.driver && pow > 0.86 && vyT > 0.5) { A.onGround = false; v.velocity.y = 1.2; S.liftT = this.t; } else { if (vyT > 0.5 && pow < 0.86 && c.player && !S.wait) { S.wait = true; G.hud?.help?.('Espera: el rotor está cogiendo vueltas…', 1600); } this._move(v, dt); return; }
    }
    S.wait = false;
    // tilt: the stick asks for an attitude; with the assists on, letting go brakes to a hover
    let pT, bT;
    if (cmd) { const ex = cmd.vx - v.velocity.x, ez = cmd.vz - v.velocity.z; pT = clamp((ex * s + ez * co) * 0.07, -D.tilt, D.tilt); bT = clamp((-ex * co + ez * s) * 0.07, -D.tilt, D.tilt); }
    else {
      const lat = lerp(1, 0.75, clamp(Math.abs(vf) / 25, 0, 1));
      pT = Math.abs(pit) > 0.05 ? pit * D.tilt : assist && v.driver ? clamp(-vf * 0.045, -0.3, 0.3) : 0; bT = Math.abs(rol) > 0.05 ? rol * D.tilt * lat : assist && v.driver ? clamp(-vr * 0.07, -0.35, 0.35) : 0;
      // near the ground the brake is firmer so that the pad does not slide away
      if (A.agl < 12 && assist && Math.abs(pit) < 0.05) pT = clamp(-vf * 0.09, -0.34, 0.34);
    }
    const tr = A.agl < 1.2 ? 0.35 : 1, tilt = S.tilt || (S.tilt = { p: 0, b: 0 }); tilt.p = damp(tilt.p, pT * tr, 3.2, dt); tilt.b = damp(tilt.b, bT * tr, 3.6, dt); S.p = -tilt.p; S.b = tilt.b;
    const turn = clamp(vf / 22, -1, 1) * Math.tan(tilt.b) * G0 * 0.95 / Math.max(14, Math.abs(vf)); S.yr = damp(S.yr || 0, yaw * D.yaw * lerp(1, 0.55, clamp(Math.abs(vf) / D.top, 0, 1)), 4, dt); S.h = wrapAngle(S.h - (S.yr + turn) * dt); this._quat(v);
    const kd = G0 * Math.tan(D.tilt) / (D.top * D.top), ax = G0 * Math.tan(tilt.p) * pow, ar = G0 * Math.tan(tilt.b) * pow, sp = Math.hypot(vf, vr);
    let nf = vf + (ax - kd * vf * sp) * dt, nr = vr + (ar - kd * 2.2 * vr * sp - vr * clamp(Math.abs(vf) / 60, 0, 0.8)) * dt;
    const s2 = Math.sin(S.h), c2 = Math.cos(S.h);
    // vertical: hold the height with the stick centred; soft touchdown; autorotation without engine
    if (assist && v.driver && !out && A.agl < 14 && vyT < 0) vyT = Math.max(vyT, -(1.1 + A.agl * 0.6));
    let vy = v.velocity.y; const target = pow > 0.55 ? vyT : out ? -8 : lerp(-13, vyT, pow / 0.55); vy = damp(vy, target, pow > 0.55 ? 2.6 : 1.2, dt);
    if (out && c.player && c.power > 0.2 && A.agl < 14) vy = damp(vy, -2.6, 3.4, dt);                                       // autorotation flare
    A.throttle = damp(A.throttle, clamp(0.5 + vy / D.climb * 0.4 + sp / D.top * 0.15, 0.1, 1), 3, dt);
    v.velocity.set(s2 * nf - c2 * nr, vy, c2 * nf + s2 * nr); v.speed = nf; A.stalled = false;
    this._move(v, dt);
  }

  // =========================================================================== movement and contacts
  // terrain slope under the wheels (hills only: the city is flat)
  _slope(v) {
    const W = this.G.world, o = this._sl || (this._sl = { p: 0, b: 0, vy: 0 }), x = v.position.x, z = v.position.z; o.p = o.b = o.vy = 0;
    if (!W?.terrainHeight || W.inBounds?.(x, z) !== false) return o;
    const s = Math.sin(v.fs.h), c = Math.cos(v.fs.h), h = (a, b) => W.terrainHeight(x + s * a + c * b, z + c * a - s * b), f = (h(2, 0) - h(-2, 0)) / 4, l = (h(0, 1.5) - h(0, -1.5)) / 3;
    o.p = Math.atan(f); o.b = Math.atan(l); o.vy = 0; return o;
  }
  _move(v, dt) {
    const W = this.G.world, D = v.def, A = v.air, S = v.fs, V = v.velocity.length(), steps = Math.min(12, Math.max(1, Math.ceil(V * dt / 0.85))), h = dt / steps;
    if (!W) { v.position.addScaledVector(v.velocity, dt); v.y += v.velocity.y * dt; return; }
    for (let i = 0; i < steps; i++) {
      const y0 = v.y; v.position.x += v.velocity.x * h; v.position.z += v.velocity.z * h; let ny = v.y + v.velocity.y * h;
      const sup = W.supportAt(v.position.x, v.position.z, y0, 0.55, 0.45);
      if (A.onGround) {
        if (sup.y < y0 - 0.7) { A.onGround = false; v.airborne = true; S.liftT = this.t; } else if (sup.water) { this._ditch(v); return; } else { const st = sup.y - y0; if (st > 0.9) { this._crash(v, Math.abs(v.speed)); return; } ny = sup.y; }
      } else if (ny <= sup.y) {
        if (sup.water) { v.y = sup.y; this._ditch(v); return; }
        if (!this._touch(v, sup)) return; ny = sup.y;
      }
      v.y = ny; if (!this._obstacles(v)) return;
    }
    v.position.y = v.y;
  }
  // wheels or skids meet the ground. false = crashed
  _touch(v, sup) {
    const G = this.G, W = G.world, D = v.def, A = v.air, S = v.fs, vel = v.velocity; let imp = -vel.y;
    if (sup.kind === 'ground' && W.inBounds?.(v.position.x, v.position.z) === false) { const x = v.position.x, z = v.position.z, n = _a.set(W.terrainHeight(x - 2, z) - W.terrainHeight(x + 2, z), 4, W.terrainHeight(x, z - 2) - W.terrainHeight(x, z + 2)).normalize(); imp = -vel.dot(n); }
    const heli = D.kind === 'heli', bank = Math.abs(S.b), limit = heli ? 9 : 8, nose = !heli && S.p < -0.22, up = Math.cos(S.b) * Math.cos(S.p);
    if (imp > limit || bank > 0.85 || up < 0.4 || nose && imp > 4.5) { this._crash(v, Math.max(imp, 10)); return false; }
    let dmg = Math.max(0, imp - 4) * 110; if (!heli && bank > 0.3) dmg += (bank - 0.3) * 500; if (D.retract && A.gear < 0.5) dmg += 260;
    if (dmg > 0) { G.vehicles.damage(v, dmg, { type: 'crash' }); this._hurt(v, dmg * 0.06); G.audio?.play?.('crash', { position: v.position, volume: clamp(dmg / 300, 0.2, 0.9) }); G.vehicles._sparks?.(v.position.x, sup.y + 0.2, v.position.z, 14); }
    if (v.driver === 'player' || G.player?.vehicle === v) G.cameraRig?.shake?.(clamp(imp / 9, 0.05, 0.8), 0.3);
    if (!heli && vel.length() > 14 && v.distP < 200) { for (const s of [-1, 1]) for (let k = 0; k < 4; k++) this.trail.add(this.t, v.position.x + Math.cos(S.h) * s * D.W * 0.7 + (Math.random() - 0.5), sup.y + 0.2, v.position.z - Math.sin(S.h) * s * D.W * 0.7 + (Math.random() - 0.5), 0.75, 0.74, 0.72, 0.5, 0.9 + Math.random() * 0.6, 0.4, 2.4); G.audio?.play?.('step', { position: v.position, volume: 0.6, pitch: 1.6 }); }
    const vy = vel.y; A.onGround = true; v.airborne = false; vel.y = 0; S.free = false; v.y = sup.y;
    if (S.toff) { S.toff = false; G.events?.emit?.('aircraft:landed', { v, vy, ...this.placeAt(v.position.x, v.position.z, sup) }); }
    return true;
  }
  /** Where an aircraft stands: { place: 'runway' | 'pad' | 'taxiway' | 'roof' | 'road' | 'ground', id, name } */
  placeAt(x, z, sup) {
    const W = this.G.world, R = AIRPORT.runway, T = AIRPORT.taxiway, y = sup?.y || 0;
    const pad = [...AIRPORT.pads, ...(W?.helipads || [])].find((p) => Math.hypot(p.x - x, p.z - z) < (p.r || 8) && Math.abs((p.y || 0) - y) < 2);
    if (pad) return { place: 'pad', id: pad.id, name: pad.name || 'Helipuerto Palmera' };
    if (x > R.x0 - 5 && x < R.x1 + 12 && Math.abs(z - R.z) < R.width / 2) return { place: 'runway', id: '09-27', name: AIRPORT.name };
    if (x > T.x0 && x < T.x1 && Math.abs(z - T.z) < T.width / 2) return { place: 'taxiway', id: null, name: AIRPORT.name };
    if (sup?.kind === 'solid' && y > 2.2) return { place: 'roof', id: null, name: 'Azotea' };
    return W?.isRoad?.(x, z) ? { place: 'road', id: null, name: W.streetName?.(x, z) || null } : { place: 'ground', id: null, name: W?.districtName?.(x, z) || null };
  }
  // hull, wing tips and rotor against buildings, props and walls. false = crashed
  _obstacles(v) {
    const W = this.G.world, D = v.def, A = v.air, S = v.fs; if (v.y > 262 || !W._cellsAround) return true;
    if (!A.onGround && v.y > 60) { let any = false; W._cellsAround(v.position.x, v.position.z, Math.max(D.L / 2, D.tipR, D.rotorR || 0) + 1, (c) => { if (c.h > v.y - 2) any = true; }); if (!any) return true; }
    const s = Math.sin(S.h), c = Math.cos(S.h), hl = D.L / 2 - D.colR * 0.9;
    for (let i = 0; i < D.nC; i++) { const o = -hl + 2 * hl * i / (D.nC - 1), dy = Math.sin(S.p) * o * 0.8; if (!this._circle(v, s * o, c * o, D.colR, v.y + dy + (A.onGround ? 0.45 : 0.2), v.y + dy + D.H, false)) return false; }
    if (D.tipR) for (const k of [1, -1]) { const dy = D.tipY - k * -Math.sin(S.b) * D.tipR; if (!this._circle(v, c * k * D.tipR, -s * k * D.tipR, 0.6, v.y + dy - 0.35, v.y + dy + 0.35, false)) return false; }
    if (D.rotorR && A.rotor > 0.3 && !this._circle(v, 0, 0, D.rotorR * 0.86, v.y + D.rotorY - 0.3, v.y + D.rotorY + 0.3, true)) return false;
    return true;
  }
  _circle(v, ox, oz, r, y0, y1, rotor) {
    const W = this.G.world, x = v.position.x + ox, z = v.position.z + oz, sp = v.velocity.length();
    // lamps, small palms, benches... are knocked over
    if (y0 < 13 && sp > 3) { const L = this._brk || (this._brk = []); L.length = 0; W._cellsAround(x, z, r, (b) => { if (b.brk && b.h > y0 && (b.y0 || 0) < y1 && x + r > b.minX && x - r < b.maxX && z + r > b.minZ && z - r < b.maxZ) L.push(b); }, !rotor && y0 < 1.2); for (const b of L) { W.breakProp?.(b, { x: v.velocity.x * 0.5, z: v.velocity.z * 0.5 }, { vehicle: v, byPlayer: v.driver === 'player' }); if (this.t - v.fs.hitT > 0.25) { v.fs.hitT = this.t; this.G.vehicles.damage(v, 25, { type: 'crash' }); } v.velocity.multiplyScalar(0.985); } }
    const h = W.collideCircle(x, z, r, y0, y1, true); if (!h.hit) return true;
    const dx = h.x - x, dz = h.z - z, d = Math.hypot(dx, dz); if (d < 1e-4) return true;
    v.position.x += dx; v.position.z += dz; const nx = dx / d, nz = dz / d, vn = -(v.velocity.x * nx + v.velocity.z * nz); if (vn <= 0) return true;
    v.velocity.x += nx * vn * 1.25; v.velocity.z += nz * vn * 1.25;
    return this._bump(v, vn, rotor, h);
  }
  // A flying helicopter against other aircraft: its rotor needs free air. Slow contact slides it aside and holds it above the other
  // rotor; a fast one is a rotor strike for both.
  _others(v, dt) {
    const D = v.def;
    for (const o of this.list) {
      if (o === v || o.exploded || o.sinking || o.removed) continue;
      const E = o.def, top = o.y + (E.rotorY ? E.rotorY + 0.35 : Math.max(E.H, E.tipY || 0) + 0.3); if (v.y > top + 0.5 || v.y + D.rotorY + 0.3 < o.y) continue;
      let dx = v.position.x - o.position.x, dz = v.position.z - o.position.z, R = D.rotorR * 0.95; const s = Math.sin(o.heading), c = Math.cos(o.heading);
      if (Math.abs(dx) + Math.abs(dz) > 40) continue;
      if (E.rotorR) R += E.rotorR * 0.95;
      else { // aeroplane: nearest point of its fuselage or of its wings
        const f = dx * s + dz * c, l = dx * c - dz * s, a = clamp(f, E.box.z0, E.box.z1), b = clamp(l, -(E.tipR || 1), E.tipR || 1), fus = Math.hypot(f - a, l) < Math.hypot(f, l - b), pf = fus ? a : 0, pl = fus ? 0 : b;
        dx -= s * pf + c * pl; dz -= c * pf - s * pl; R += 0.9;
      }
      let d = Math.hypot(dx, dz); if (d >= R) continue; if (d < 0.05) { dx = Math.cos(v.heading); dz = -Math.sin(v.heading); d = 1; }
      const nx = dx / d, nz = dz / d, vn = -((v.velocity.x - o.velocity.x) * nx + (v.velocity.z - o.velocity.z) * nz), push = Math.min(R - d, 3.4 * dt);
      v.position.x += nx * push; v.position.z += nz * push; if (vn > 0) { v.velocity.x += nx * vn; v.velocity.z += nz * vn; }
      if (v.y > top - 0.9 && v.velocity.y < 0) { v.velocity.y = 0; v.y = Math.max(v.y, Math.min(top, v.y + 2 * dt)); v.position.y = v.y; }
      if (vn > 6 && this.t - (o.fs.strikeT || -9) > 0.4) { o.fs.strikeT = this.t; o.sleep = false; o.fs.still = 0; this.G.vehicles.damage(o, 60 + vn * 16, { type: 'crash' }); if (!this._bump(v, vn, true)) return; }
      else if (v.driver === 'player' && this.t - (this._busyT || -9) > 9) { this._busyT = this.t; this.G.hud?.notify?.('Sitio ocupado: busca un hueco libre', 2200); }
    }
  }
  _bump(v, vn, rotor) {
    const G = this.G, S = v.fs, kind = v.def.kind; if (vn < 1.6 && !rotor) return true;
    if (!rotor && vn > (kind === 'heli' ? 12 : 10) || rotor && vn > 24) { this._crash(v, vn); return false; }
    if (this.t - S.hitT > 0.3) { S.hitT = this.t; const dmg = rotor ? 50 + vn * 18 : (vn - 1.5) * 45; G.vehicles.damage(v, dmg, { type: 'crash' }); this._hurt(v, dmg * 0.05); G.audio?.play?.('crash', { position: v.position, volume: clamp(vn / 10, 0.25, 0.9), pitch: rotor ? 1.5 : 1 }); G.vehicles._sparks?.(v.position.x, v.y + (rotor ? v.def.rotorY : 1), v.position.z, 12); if (G.player?.vehicle === v) G.cameraRig?.shake?.(clamp(vn / 12, 0.15, 0.8), 0.35); }
    if (v.ap && vn > 4) v.ap.t = 0; return true;
  }
  _hurt(v, n) { const P = this.G.player; if (P?.vehicle === v && n > 1) P.damage?.(Math.min(35, n), { type: 'crash', position: v.position }); }
  _crash(v, impact) {
    if (v.exploded || v.fs.crash) return; v.fs.crash = true;
    const G = this.G, P = G.player; G.events?.emit?.('aircraft:crashed', { v, impact });
    v.position.y = v.y; v.velocity.multiplyScalar(0.25); v.velocity.y = Math.max(2, v.velocity.y); const inside = P?.vehicle === v; v.ap = null; if (v.driver === 'script') v.driver = null;
    if (inside && impact > 13) { P.invuln = 0; P.damage?.(400, { type: 'explosion', position: v.position }); }
    G.vehicles.explode(v); v.persistent = false;
    if (P?.vehicle === v) { P.exitVehicle?.(true); if (P.alive) { P.velocity.set((Math.random() - 0.5) * 6, 5, (Math.random() - 0.5) * 6); P.grounded = false; } }
  }
  _ditch(v) {
    const G = this.G, P = G.player, V = v.velocity.length(); G.audio?.play?.('splash', { position: v.position, volume: 1, pitch: 0.7 }); G.vehicles._splash?.(v.position.x, v.position.z, 14);
    if (V > 45 || -v.velocity.y > 12) { this._crash(v, Math.max(14, -v.velocity.y)); return; }
    v.sinking = true; v.sinkT = 0; v.fuse = -1; v.health = Math.min(v.health, 100); v.persistent = false; v.airborne = false; v.air.onGround = true; v.ap = null; v.velocity.multiplyScalar(0.3); v.velocity.y = 0; v.position.y = v.y;
    if (P?.vehicle === v) { P.exitVehicle?.(true); G.hud?.notify?.((/^(Garza|Lib)/.test(v.name) ? 'La ' : 'El ') + v.name + ' se va al fondo. Los peces, encantados', 3000); } v.driver = null;
    G.events?.emit?.('aircraft:crashed', { v, impact: V, water: true });
  }
  _wreck(v, dt) {
    const S = v.fs, W = this.G.world; v.persistent = false; if (S.done) return;
    v.velocity.y -= 14 * dt; v.velocity.x *= Math.exp(-0.6 * dt); v.velocity.z *= Math.exp(-0.6 * dt); S.b += Math.sin(v.id * 3) * 0.9 * dt * (v.airborne ? 1 : 0); S.p -= 0.35 * dt * (v.airborne ? 1 : 0); this._quat(v);
    const y0 = v.y, n = Math.max(1, Math.ceil(v.velocity.length() * dt)); for (let i = 0; i < n; i++) { v.position.x += v.velocity.x * dt / n; v.position.z += v.velocity.z * dt / n; const c = W?.collideCircle?.(v.position.x, v.position.z, v.def.colR, v.y + 0.3, v.y + v.def.H, true); if (c?.hit) { v.position.x = c.x; v.position.z = c.z; v.velocity.x *= 0.3; v.velocity.z *= 0.3; } }
    v.y += v.velocity.y * dt; const sup = W?.supportAt?.(v.position.x, v.position.z, y0, 0.5);
    if (sup && v.y <= sup.y) { if (sup.water) { v.y -= dt * 0.5; v.velocity.set(0, 0, 0); if (v.y < -6) { S.done = true; v.object.visible = false; } return; } if (v.velocity.y < -14 && !S.boom) { S.boom = true; this.G.vehicles._fireball?.(v.position, 0.8); this.G.audio?.play?.('explosion', { position: v.position, volume: 0.8 }); } v.y = sup.y; v.airborne = false; v.velocity.multiplyScalar(0.4); v.velocity.y = 0; S.b = clamp(S.b, -0.35, 0.35); S.p = clamp(S.p, -0.12, 0.12); this._quat(v); if (v.velocity.length() < 0.4) S.done = true; }
  }

  // =========================================================================== autopilot
  _pilot(v, dt) {
    const P = v.ap, D = v.def, A = v.air, S = v.fs; if (P.done) { v.cmd = D.kind === 'heli' ? { vx: 0, vz: 0, vy: 0, yaw: 0 } : { bank: 0, gamma: 0, thr: A.onGround ? 0 : 0.5, speed: 40, brake: 1, steer: 0 }; return; }
    P.t += dt; const W = P.path[P.i], F = P.from, px = v.position.x, pz = v.position.z, lx = W.x - F.x, lz = W.z - F.z, len = Math.hypot(lx, lz) || 1, last = P.i === P.path.length - 1, nxt = P.path[P.i + 1];
    const along = ((px - F.x) * lx + (pz - F.z) * lz) / len, left = len - along, dist = Math.hypot(W.x - px, W.z - pz), V = v.velocity.length();
    const next = () => { P.opts.onPoint?.(P.i, v); if (last) { P.done = true; const f = P.opts.onDone; if (P.opts.release) { v.driver = null; v.ap = null; } f?.(v); } else { P.from = { x: W.x, y: W.y, z: W.z }; P.i++; P.t = 0; } };
    if (D.kind === 'heli') {
      const c = v.cmd = { vx: 0, vz: 0, vy: 0, yaw: 0 }, land = W.land, gy = land ? this.G.world?.supportAt?.(W.x, W.z, W.y + 3, 1).y ?? W.y : W.y; let sp = Math.min(W.speed || 30, (last || land || (nxt && this._sharp(F, W, nxt))) ? Math.max(0, dist * 0.42 - 0.3) : 99);
      const safe = land && dist >= 2.5 ? gy + 6 : -99, ty = land && dist < 2.2 ? gy - 1 : land ? Math.max(gy + 7, lerp(F.y, gy + 7, clamp(along / len, 0, 1))) : lerp(F.y, W.y, clamp((along + V * 1.5) / len, 0, 1));
      if (A.onGround) { if (land && dist < 2.5 && P.t > 0.5 && P.i > 0) { next(); return; } c.vy = ty > v.y + 1 || dist > 4 ? 4 : 0; return; }
      if (ty - v.y > 12 && A.agl < 25) sp *= 0.25; if (A.agl < 3 && !(land && dist < 3)) sp = 0;
      c.vx = (W.x - px) / Math.max(dist, 0.5) * sp; c.vz = (W.z - pz) / Math.max(dist, 0.5) * sp; c.vy = clamp((ty - v.y) * 0.7, land && dist < 2.5 ? -2.2 : -D.sink, D.climb); if (safe > v.y + 1 && c.vy < 1) c.vy = 2;
      if (A.agl < 3.2 && !(land && dist < 3)) c.vy = Math.max(c.vy, 3); // straight up first: it does not move forward yet, so the height along the leg would stay at 0
      const hw = dist > 8 ? Math.atan2(W.x - px, W.z - pz) : W.heading ?? S.h; c.yaw = clamp(-wrapAngle(hw - S.h) * 1.6, -1, 1);
      if (!land && (dist < Math.max(4, last ? 3 : V * 0.8)) && Math.abs(W.y - v.y) < 8) next(); return;
    }
    const la = A.onGround ? Math.max(5, V * 0.75) + (D.L > 20 ? 4 : 0) : Math.max(55, V * 1.9), a = Math.min(along + la, len + (W.land || A.onGround && !last ? 0 : la)), q = Math.max(0, a), tx = F.x + lx / len * q, tz = F.z + lz / len * q;
    let gx = tx, gz = tz; if (W.land && left < la) { gx = W.x + lx / len * (la - left); gz = W.z + lz / len * (la - left); }
    const err = wrapAngle(Math.atan2(gx - px, gz - pz) - S.h), climb = W.y - v.y > 6 || (!A.onGround);
    const c = v.cmd = { bank: clamp(-err * 2.0, -D.bank * 0.85, D.bank * 0.85), gamma: 0, thr: 0, speed: W.speed || 45, brake: 0, steer: clamp(-err * 2.2, -1, 1), rotate: false, flare: !!W.land };
    if (A.onGround) {
      const rollout = P.i > 0 && P.path[P.i - 1].land && last;
      if (W.land && P.air) { if (!last) { next(); return; } c.brake = 0.5; c.thr = 0; c.steer = clamp(-wrapAngle(Math.atan2(lx, lz) - S.h) * 2 , -1, 1); if (V < 0.8) next(); return; } // last point: full stop
      if (W.y - v.y > 5) { c.thr = Math.abs(err) < 0.5 || V > 12 ? 1 : 0.25; c.rotate = true; if (V > D.rotate * 0.8) c.steer *= 0.5; }
      else { let sp = W.speed || 8; if (last) sp = Math.min(sp, Math.max(0, left * 0.5)); const bl = nxt && nxt.speed < V && nxt.y - v.y < 5 ? Math.sqrt(Math.max(0, nxt.speed ** 2 + 2 * 3 * Math.max(0, left))) : 99; sp = Math.min(sp, bl); if (Math.abs(err) > 0.5) sp = Math.min(sp, 4.5); c.speed = sp; c.thr = V < sp ? clamp((sp - V) * 0.18 + 0.12, 0, 0.6) : 0; c.brake = V > sp + 0.5 ? clamp((V - sp) * 0.09, 0, 0.75) : 0; }
      if (left < Math.max(1.5, V * 0.12) && (!last || V < 0.6) && !(W.y - v.y > 5) || last && left < 1.2 && V < 0.8 || rollout && V < 0.6) next();
      return;
    }
    P.air = true;
    // the final approach is a straight line down to the touchdown point; everything else climbs along the leg
    const g0 = (W.y - F.y) / len; c.gamma = clamp(g0 + (lerp(F.y, W.y, clamp(along / len, 0, 1)) - v.y) / Math.max(60, V * 2.2), -0.3, 0.34); if (W.land && left < 0) c.gamma = -0.05;
    const base = clamp((c.speed / D.top) ** 2 + 0.05 + c.gamma * G0 * 0.7 / D.thrust + (A.gear * 0.25 + A.flaps * 0.55) * (V / D.stall) * 0.35 / D.thrust, 0, 1); c.thr = clamp(base + (c.speed - V) * 0.12, 0, 1); if (W.land && A.agl < 5) c.thr = 0;
    if (!W.land && left < (last ? 10 : Math.min(len * 0.45, V * clamp(this._sharp(F, W, nxt || W) * 1.5, 0.3, 2.2)))) next();
  }
  _sharp(F, W, N) { const a = Math.atan2(W.x - F.x, W.z - F.z), b = Math.atan2(N.x - W.x, N.z - W.z); return N === W ? 0 : Math.abs(wrapAngle(b - a)); }

  // =========================================================================== drawing
  _render(v, dt, vis) {
    const S = v.fs, D = v.def, A = v.air, o = v.object, cam = this.G.camera, mine = this.G.player?.vehicle === v; if (!S) return;
    o.quaternion.copy(S.q);
    // on the ground it pivots on the main wheels, in the air on the centre of gravity
    const up = _a.set(0, 1, 0).applyQuaternion(S.q), k = S.cg * D.cg; S.ox = -up.x * k; S.oz = -up.z * k;
    o.position.x += S.ox; o.position.z += S.oz; o.position.y = v.y + k * (1 - up.y) - (D.wheelZ ? Math.sin(S.p) * D.wheelZ * (1 - S.cg) : 0);
    if (!vis) return;
    const d = Math.hypot(o.position.x - cam.position.x, v.y - cam.position.y, o.position.z - cam.position.z), far = d > (this.low ? 130 : 250) * (D.ambient ? 1.8 : 1) && !mine;
    v.near.visible = !far; v.far.visible = far;
    if (v.exploded && !S.black) { S.black = true; v.bodyMesh.material = this.wreckMat; v.far.material = this.wreckMat; if (v.glassMesh) v.glassMesh.visible = false; if (v.panelMesh) v.panelMesh.visible = false; if (v.discMesh) v.discMesh.visible = false; for (const n of ['blades', 'prop', 'pilot', 'navL', 'navR', 'strobe', 'beacon', 'land']) v.bone[n]?.scale.setScalar(1e-4); }
    if (v.exploded) return;
    const rot = A.rotor; S.spin += dt * (D.kind === 'heli' ? 26 : 60) * Math.min(1, rot * 1.05) * (rot > 0 ? 1 : 0);
    if (v.discMesh) { v.discMesh.visible = rot > 0.35; if (v.discMesh.visible) { if (D.kind === 'heli') { v.discMesh.rotation.z = S.spin * 0.23; } else v.discMesh.rotation.z = S.spin * 0.31; } }
    if (far) return;
    const B = v.bone, set = (n, x, y, z) => { const b = B[n]; if (b) b.quaternion.copy(b.userData.q).multiply(_q.setFromEuler(_eu.set(x, y, z, 'XYZ'))); }, show = (n, on) => { const b = B[n]; if (b) b.scale.setScalar(on ? 1 : 1e-4); };
    const ail = S.ail, el = S.elev, ru = S.rud, day = (this.G.world?.nightFactor ?? 0) < 0.25;
    if (D.kind === 'plane') {
      set('ailR', ail * 0.36, 0, 0); set('ailL', -ail * 0.36, 0, 0); set('ailBR', ail * 0.36, 0, 0); set('ailBL', -ail * 0.36, 0, 0);
      const fl = -A.flaps * 0.55; set('flapL', fl, 0, 0); set('flapR', fl, 0, 0);
      if (D.type === 'reactor') { set('elevL', el * 0.38 - ru * 0.3, 0, 0); set('elevR', el * 0.38 + ru * 0.3, 0, 0); } else { set('elevL', el * 0.42, 0, 0); set('elevR', el * 0.42, 0, 0); }
      set('rud', ru * 0.42, 0, 0);
      set('prop', 0, 0, S.spin); set('blades', 0, 0, S.spin); show('blades', rot < 0.6); set('fanL', 0, 0, S.spin * 0.6); set('fanR', 0, 0, S.spin * 0.6);
      if (D.retract) { const g = 1 - A.gear; set('gearL', 0, 0, D.type === 'avion' ? 0 : -g * 1.45); set('gearR', 0, 0, D.type === 'avion' ? 0 : g * 1.45); set('nose', -g * 1.5, -(S.steer || 0) * 0.5 * A.gear, 0); if (D.type === 'avion') { set('gearL', g * 1.45, 0, 0); set('gearR', g * 1.45, 0, 0); } for (const n of ['gearL', 'gearR', 'nose']) show(n, A.gear > 0.03); } else set('nose', 0, -(S.steer || 0) * 0.5, 0);
      set('thr', lerp(-0.45, 0.45, A.throttle), 0, 0);
      if (D.stick === 'yoke') for (const n of ['stick0', 'stick1']) { set(n, 0, 0, ail * 0.95); const b = B[n]; if (b) b.position.z = b.userData.p[2] + 0.02 - el * 0.05; } else set('stick0', -el * 0.24, 0, ail * 0.24);
    } else {
      const R = B.rotor; if (R) R.quaternion.setFromEuler(_eu.set(-el * 0.07, 0, ail * 0.07)).multiply(_q.setFromAxisAngle(UP, S.spin)); set('tail', S.spin * 1.6, 0, 0); set('nose', 0, -(S.rud || 0) * 0.3, 0);
      for (const n of ['stick0', 'stick1']) set(n, -el * 0.22, 0, ail * 0.22); set('coll', -clamp(A.throttle, 0, 1) * 0.3, 0, 0);
    }
    // lights: navigation at night, strobe and beacon while the engine runs
    const run = rot > 0.05, t = this.t + v.id * 0.37; show('navL', !day && (run || v.driver)); show('navR', !day && (run || v.driver)); show('strobe', run && (t % 1.3 < 0.05 || t % 1.3 > 0.14 && t % 1.3 < 0.19)); show('beacon', run && t % 1.1 < 0.14); show('land', run && (!day || D.ambient) && A.agl < 160);
    show('pilot', v.driver === 'script' || v.driver === 'ai');
    if (v.panelMesh) v.panelMesh.visible = d < 25;
    if (mine) {
      const cock = (this.G.cameraRig?.airView | 0) === 2; S.panT = (S.panT || 0) - dt; if (S.panT <= 0) { S.panT = cock ? 0.05 : 0.5; v.panel?.draw(v); }
      if (v.panel) v.panel.mat.emissiveIntensity = lerp(0.35, 0.85, this.G.world?.nightFactor || 0);
      this._hands(v);
    }
  }
  // Daniel's hands hold the yoke, stick or collective
  _hands(v) {
    const P = this.G.player, D = v.def; if (P.passenger || !P._solveArm || !P.J?.lSh || !P.J.lEl || P.model?.parent !== v.object) return;
    v.object.updateMatrixWorld(true); const at = (h, n) => { const b = v.bone[n], q = b.userData.q, p = _d.set(...b.userData.p); return new THREE.Vector3(...h).sub(p).applyQuaternion(_q.copy(b.quaternion).multiply(_q2.copy(q).invert())).add(b.position).applyMatrix4(v.object.matrixWorld); };
    try {
      const H = D.hands, st = 'stick0'; P._solveArm(P.J.rSh, P.J.rEl, 0.29, 0.32, at(H.r, st), -0.3, 1, 'r');
      P._solveArm(P.J.lSh, P.J.lEl, 0.29, 0.32, at(H.l, D.stick === 'yoke' ? st : v.bone.coll ? 'coll' : 'thr'), 0.3, 1, 'l');
    } catch (e) { if (!this._ikErr) { this._ikErr = true; console.warn('[aircraft hands]', e); } }
  }
  // cockpit view: only his arms and legs are drawn
  _hideHead() { if (this._headOff) return; const J = this.G.player?.J || {}; this._headOff = []; const off = (o) => { if (o?.visible) { o.visible = false; this._headOff.push(o); } }; off(J.head); for (const k of ['neck', 'chest', 'spine', 'hips']) for (const o of J[k]?.children || []) if (o.isMesh) off(o); }
  _showHead() { for (const o of this._headOff || []) o.visible = true; this._headOff = null; }

  // start-up cough, stunt smoke, wing-tip vapour, rotor dust
  _cough(v) { const D = v.def, e = D.exhaust; if (!e || D.jet || v.distP > 150) return; const s = Math.sin(v.heading), c = Math.cos(v.heading); for (let i = 0; i < 9; i++) this.trail.add(this.t + i * 0.05, v.position.x + e[0] * c + e[2] * s, v.y + e[1] - 0.1 + i * 0.05, v.position.z - e[0] * s + e[2] * c, 0.42, 0.42, 0.45, 0.5, 1.6, 0.25, 1.6); }
  _smokeFx(v, dt) {
    const D = v.def, A = v.air, S = v.fs, V = A.airspeed; if (v.distP > 1300) return;
    const put = (lx, ly, lz) => _d.set(lx, ly, lz).applyQuaternion(S.q).add(v.position), n = (key, step) => { const a = (S[key] || 0) + V * dt / step, k = Math.min(40, Math.floor(a)); S[key] = a - Math.floor(a); return k; };
    if (A.smoke && !A.onGround && A.rotor > 0.5) { // V m/s: one puff every 2.2 m, placed along the step
      const m = n('sk', this.low ? 3.4 : 1.35), C = SMOKE[v.livery % SMOKE.length]; for (let i = 0; i < m; i++) { const b = i / Math.max(1, m), p = put(0, 0.6, -1.5); _col.set(C[0]); this.trail.add(this.t, p.x - v.velocity.x * dt * b, p.y - v.velocity.y * dt * b, p.z - v.velocity.z * dt * b, _col.r, _col.g, _col.b, 0.42, 34, 3.4, 11); }
    } else if (A.smoke && A.onGround) A.smoke = false;
    if (D.tipR && !A.onGround && !this.low) { // tight turn: vapour threads
      const g = Math.abs(S.wx || 0) + Math.abs(Math.sin(S.b)) * (V / D.top); if (g > 0.85 && V > D.stall * 1.5) { const m = n('vk', 1.7); for (let i = 0; i < m; i++) for (const s of [1, -1]) { const b = i / Math.max(1, m), p = put(s * (D.lights?.l?.[0] || D.tipR), D.tipY, -0.5); this.trail.add(this.t, p.x - v.velocity.x * dt * b, p.y - v.velocity.y * dt * b, p.z - v.velocity.z * dt * b, 1, 1, 1, 0.22, 0.9, 0.12, 0.42); } }
    }
    if (D.kind === 'heli' && A.agl < 9 && A.rotor > 0.7 && v.distP < 220) { // downwash
      S.dust += dt * 26 * (1 - A.agl / 9); const y = v.y - A.agl, sea = this.G.world?.isWater?.(v.position.x, v.position.z) && y < 0.5; while (S.dust > 1) { S.dust--; const a = Math.random() * TAU, r = D.rotorR * (0.55 + Math.random() * 0.75); this.trail.add(this.t, v.position.x + Math.cos(a) * r, y + 0.25 + Math.random() * 0.4, v.position.z + Math.sin(a) * r, sea ? 0.85 : 0.62, sea ? 0.92 : 0.57, sea ? 0.95 : 0.48, 0.2, 0.8, 0.6, 3.2); }
    }
  }

  // speed streaks around the lens
  _makeStreaks() {
    const N = this.low ? 24 : 46, g = new THREE.BufferGeometry(); this.stN = N; this.stP = new Float32Array(N * 6); this.stC = new Float32Array(N * 8); this.stO = Array.from({ length: N }, () => new THREE.Vector3((Math.random() - 0.5) * 60, (Math.random() - 0.5) * 34, (Math.random() - 0.5) * 60));
    g.setAttribute('position', new THREE.BufferAttribute(this.stP, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('color', new THREE.BufferAttribute(this.stC, 4).setUsage(THREE.DynamicDrawUsage));
    this.streaks = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, fog: false })); this.streaks.frustumCulled = false; this.streaks.visible = false; this.root.add(this.streaks);
  }
  _streaks(dt, P) {
    const v = P?.vehicle?.air ? P.vehicle : null, fall = !v && (this.chuteOpen || this.pack > 0 && !P?.grounded), vel = v ? v.velocity : P?.velocity, V = vel?.length() || 0, k = v ? clamp((V - 26) / 70, 0, 1) : fall ? clamp((V - 14) / 45, 0, 1) : 0;
    this.streaks.visible = k > 0.01; if (!this.streaks.visible) return;
    const C = this.G.camera.position, night = this.G.world?.nightFactor || 0;
    for (let i = 0; i < this.stN; i++) {
      const o = this.stO[i]; // world points wrapped into a box that travels with the lens
      const w = (a, c, s) => c + ((((a - c) % s) + s * 1.5) % s) - s / 2; const x = w(o.x, C.x, 60), y = w(o.y, C.y, 34), z = w(o.z, C.z, 60), L = 0.016 + 0.02 * k, d = Math.hypot(x - C.x, y - C.y, z - C.z), a = k * 0.34 * smoothstep(3, 9, d) * (1 - smoothstep(20, 30, d)) * (1 - 0.6 * night);
      this.stP.set([x, y, z, x + vel.x * L, y + vel.y * L, z + vel.z * L], i * 6); this.stC.set([1, 1, 1, 0, 1, 1, 1, a], i * 8);
    }
    this.streaks.geometry.attributes.position.needsUpdate = true; this.streaks.geometry.attributes.color.needsUpdate = true;
  }
  // soft marker straight below: tells the height when landing
  _makeShadow() {
    const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 2, 32, 32, 31); g.addColorStop(0, 'rgba(0,0,0,.9)'); g.addColorStop(0.55, 'rgba(0,0,0,.55)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64);
    this.shMat = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }); const q = new THREE.PlaneGeometry(1, 1); q.rotateX(-HP); this.shadow = new THREE.Mesh(q, this.shMat); this.shadow.renderOrder = 2; this.shadow.visible = false; this.root.add(this.shadow);
  }
  _shadow(P) {
    const v = P?.vehicle?.air ? P.vehicle : null, chute = this.chuteOpen, S = this.shadow; if (!v && !chute || v?.air.onGround) { S.visible = false; return; }
    const p = v ? v.position : P.position, h = v ? v.air.agl : this._fallH, y = (v ? v.y : p.y) - h; S.visible = h > 1.5 && h < 140; if (!S.visible) return;
    S.position.set(p.x, y + 0.1, p.z); const D = v?.def, e = 1 + h / 90; S.rotation.y = v ? v.fs.h : P.heading; S.scale.set((D ? D.rotorR ? D.rotorR * 1.5 : D.tipR * 2 : 5) * e, 1, (D ? D.L * 1.05 : 2.6) * e); this.shMat.opacity = 0.34 * (1 - smoothstep(30, 140, h));
  }
  // searchlight of the helicopters: glowing cone and a pool on the ground (no real light is created)
  _makeBeam() {
    const g = new THREE.ConeGeometry(1, 1, 28, 1, true); g.translate(0, -0.5, 0); const n = g.attributes.position.count, c = new Float32Array(n * 4); for (let i = 0; i < n; i++) c.set([1, 0.95, 0.8, g.attributes.position.getY(i) > -0.5 ? 0.17 : 0.0], i * 4); g.setAttribute('color', new THREE.BufferAttribute(c, 4));
    this.beam = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false })); this.beam.frustumCulled = false; this.beam.renderOrder = 7;
    const t = document.createElement('canvas'); t.width = t.height = 64; const x = t.getContext('2d'), r = x.createRadialGradient(32, 32, 2, 32, 32, 31); r.addColorStop(0, 'rgba(255,246,220,1)'); r.addColorStop(0.6, 'rgba(255,238,200,.55)'); r.addColorStop(1, 'rgba(255,230,190,0)'); x.fillStyle = r; x.fillRect(0, 0, 64, 64);
    const q = new THREE.PlaneGeometry(2, 2); q.rotateX(-HP); const tx = new THREE.CanvasTexture(t); tx.colorSpace = THREE.SRGBColorSpace; this.pool = new THREE.Mesh(q, new THREE.MeshBasicMaterial({ map: tx, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.6, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })); this.pool.renderOrder = 3; this.beam.visible = this.pool.visible = false; this.root.add(this.beam, this.pool);
  }
  _beam(P) {
    const v = P?.vehicle, on = !!v?.air?.light && !v.exploded; this.beam.visible = this.pool.visible = on; if (!on) return;
    const s = Math.sin(v.fs.h), c = Math.cos(v.fs.h), h = v.air.agl + 0.4, fw = Math.min(45, 5 + h * 0.8), z0 = 1.5; _a.set(v.position.x + s * z0, v.y + 0.45, v.position.z + c * z0); const gx = _a.x + s * fw, gz = _a.z + c * fw, gy = this.G.world?.supportAt?.(gx, gz, v.y).y ?? 0; _b.set(gx, gy, gz).sub(_a); const L = _b.length(), r = 2 + L * 0.13, n = 0.25 + 0.75 * (this.G.world?.nightFactor || 0);
    this.beam.position.copy(_a); this.beam.quaternion.setFromUnitVectors(_c.set(0, -1, 0), _b.multiplyScalar(1 / L)); this.beam.scale.set(r, L, r); this.beam.material.opacity = 0.55 * n; this.pool.position.set(gx, gy + 0.12, gz); this.pool.scale.set(r, 1, r * 1.25); this.pool.rotation.y = v.fs.h; this.pool.material.opacity = 0.7 * n;
  }

  // =========================================================================== parachute
  _makeCanopy() {
    // ram-air wing: 9 cells in sunset colours, lines and risers
    const N = 9, seg = 4, span = 7.8, ch = 2.7, P = [], C = [], I = [], cols = ['#5b2a6e', '#a5337a', '#ff3d6e', '#ff6b4a', '#ffb347', '#ff6b4a', '#ff3d6e', '#a5337a', '#5b2a6e'], prof = [[0, 0.02], [0.02, 0.24], [0.12, 0.42], [0.35, 0.44], [0.7, 0.24], [1, 0.0]];
    const at = (u, s, top) => { const a = (u - 0.5) * 1.55, R = span / 1.55, cell = u * N, b = Math.sin((cell % 1) * Math.PI) * 0.13, h = top ? prof[s][1] + b * (s && s < 5 ? 1 : 0.2) : -0.04 - b * 0.3 * (s > 0 && s < 5 ? 1 : 0); return [Math.sin(a) * (R + h), Math.cos(a) * (R + h) - R * 0.98, ch * (0.5 - prof[s][0]) * (1 - 0.16 * Math.abs(u - 0.5) * 2)]; };
    const tri = (a, b, c, col) => { _col.set(col); for (const p of [a, b, c]) { P.push(...p); C.push(_col.r, _col.g, _col.b); } };
    for (let i = 0; i < N * seg; i++) { const u0 = i / (N * seg), u1 = (i + 1) / (N * seg), col = cols[Math.floor(i / seg)]; for (let s = 0; s < 5; s++) for (const top of [true, false]) { const a = at(u0, s, top), b = at(u1, s, top), c = at(u1, s + 1, top), d = at(u0, s + 1, top), q = top && s === 2 && i % seg < seg ? col : top ? col : '#ffe2c2'; tri(a, b, c, q); tri(a, c, d, q); } tri(at(u0, 0, true), at(u1, 0, true), at(u1, 0, false), '#2a1030'); tri(at(u0, 0, true), at(u1, 0, false), at(u0, 0, false), '#2a1030'); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.computeVertexNormals(); void I;
    const G = this.canG = new THREE.Group(), wing = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, emissive: '#ffffff', emissiveIntensity: 0.03 })); wing.castShadow = true; wing.position.y = 6.4; G.add(wing);
    const L = []; for (const s of [1, -1]) for (let k = 0; k <= 4; k++) for (const z of [1, 4]) { const u = 0.5 + s * (0.03 + k * 0.117), e = at(clamp(u, 0, 1), z, false), m = [s * 0.55, 1.7, z === 1 ? 0.18 : -0.12]; L.push(s * 0.2, 0, 0, ...m, ...m, e[0], e[1] + 6.4, e[2]); }
    const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(L, 3)); this.lines = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: '#f4ead8', transparent: true, opacity: 0.7 })); G.add(this.lines); G.visible = false; G.rotation.order = 'YXZ'; this.root.add(G); this.wingMesh = wing;
  }
  _openCanopy(P) {
    const M = P.motion = { kind: 'chute', t: 0, heading: P.speed > 3 ? Math.atan2(P.velocity.x, P.velocity.z) : P.heading, turn: 0, flare: 0, update: (dt, p, can) => this._chute(dt, p, can, M), onLand: (imp) => this._chuteLand(imp) };
    this.canopy = { t: 0, state: 'open', x: 0, y: 0, z: 0 }; P.airPose = 'chute'; this.G.audio?.play?.('door', { position: P.position, volume: 0.9, pitch: 0.5 }); this.G.cameraRig?.shake?.(0.5, 0.4); this.G.hud?.help?.(this.G.input?.touch?.active ? 'Joystick: girar · Atrás: frenar · Adelante: picar' : 'A/D: girar · S: frenar antes de tocar suelo · W: picar · F: soltar', 5000); this.G.events?.emit?.('chute:open', { position: P.position.clone() });
  }
  _chute(dt, P, can, M) {
    const G = this.G; M.t += dt; if (P.swimming || P.vehicle || !P.alive) { this._dropCanopy(); return false; }
    const f = can ? G.input?.fly?.() : null; let r = f ? f.roll : 0, pi = f ? f.pitch : 0;
    if (can && M.t > 0.5 && G.input?.action?.('enter')) { this._dropCanopy(); G.hud?.notify?.(this.pack > 0 ? 'Paracaídas suelto. Queda el de reserva (Espacio)' : 'Paracaídas suelto', 2000); this._chuteHint = true; return false; }
    // turned gently back towards the map
    const W = G.world, p = P.position; if (W?.inBounds && !W.inBounds(p.x, p.z, 25)) { const b = W.bounds, e = wrapAngle(Math.atan2(clamp(p.x, b.x0 + 130, 380) - p.x, clamp(p.z, b.z0 + 130, b.z1 - 130) - p.z) - M.heading); r = clamp(r * 0.35 - e * 1.2, -1, 1); }
    M.turn = damp(M.turn, r, 3, dt); M.flare = damp(M.flare, pi, 4, dt); M.heading = wrapAngle(M.heading - M.turn * 1.1 * dt);
    const k = smoothstep(0, 0.7, M.t), fl = Math.max(0, M.flare), dv = Math.max(0, -M.flare), low = this._fallH < 3.5; let vy = -5 + fl * 2.2 - dv * 4 - Math.abs(M.turn) * 1.1, vf = 9 - fl * 3.6 + dv * 4.5; if (low) vy = Math.max(vy, -4.2);
    P.velocity.y = damp(P.velocity.y, vy, lerp(1.2, 5, k), dt); P.velocity.x = damp(P.velocity.x, Math.sin(M.heading) * vf, 2.2 * k, dt); P.velocity.z = damp(P.velocity.z, Math.cos(M.heading) * vf, 2.2 * k, dt); P.heading = M.heading; return true;
  }
  _chuteLand(imp) { const P = this.G.player; this.pack = 0; this._dropCanopy(); P.airPose = null; P.velocity.x *= 0.4; P.velocity.z *= 0.4; this.G.events?.emit?.('chute:landed', { position: P.position.clone(), impact: imp }); }
  _dropCanopy(now) { const P = this.G.player; if (P?.motion?.kind === 'chute' && (now || !P.alive || P.vehicle)) P.motion = null; if (P && P.airPose === 'chute') P.airPose = null; if (this.canopy && this.canopy.state === 'open') { this.canopy.state = 'fall'; this.canopy.t = 0; } if (now) { this.canopy = null; if (this.canG) this.canG.visible = false; } }
  _fall(dt, P) {
    if (P?.grounded && P.motion?.kind === 'chute' && P.motion.t > 0.3) { P.motion = null; this._chuteLand(0); }   // safety net: never a canopy on the ground
    const G = this.G; if (!P || this.pack <= 0) return;
    if (P.vehicle || P.swimming || !P.alive || G.world?.space) { this.pack = 0; if (P.airPose === 'fall') P.airPose = null; return; }
    if (P.grounded) { if (this.t - (this._bailT || 0) > 0.6) { this.pack = 0; if (P.airPose === 'fall') P.airPose = null; } return; }
    if (P.motion) return; const vy = P.velocity.y, h = this._fallH; P.airPose = h > 4 ? 'fall' : null;
    if (vy > -6 || h < 12) return;
    if (!this._chuteHint) { this._chuteHint = true; G.hud?.help?.(G.input?.touch?.active ? 'SALTO: abrir el paracaídas' : 'Espacio: abrir el paracaídas', 4000); }
    if (G.state.phase === 'playing' && G.input?.action?.('jump')) { this.openChute(); return; }
    if (h < 16 - vy * 1.15) { this.openChute(); G.hud?.notify?.('El paracaídas se abre solo: cosido por la madre de Prat', 2600); }
  }
  _canopyUpdate(dt, P) {
    const c = this.canopy, g = this.canG; if (!g) return; if (!c) { g.visible = false; return; } c.t += dt; g.visible = true; const M = P?.motion?.kind === 'chute' ? P.motion : null;
    if (c.state === 'open' && !M) { c.state = 'fall'; c.t = 0; }
    if (M) {
      const k = smoothstep(0, 0.85, M.t), sw = Math.sin(this.t * 1.7) * 0.035; g.position.copy(P.position); g.position.y += 1.42; g.rotation.set(-M.flare * 0.12 + sw, M.heading, M.turn * 0.42 + sw * 0.6); this.wingMesh.scale.set(lerp(0.12, 1, k), lerp(1.7, 1, k), lerp(0.35, 1, k) * (1 + Math.sin(this.t * 9) * 0.006)); this.wingMesh.position.y = lerp(4.6, 6.4, k); this.lines.visible = k > 0.5; this.lines.material.opacity = 0.7;
      if (P._solveArm && P.J?.lSh) { g.updateMatrixWorld(true); P.object.updateMatrixWorld(true); const pull = M.flare > 0 ? M.flare * 0.5 : 0; try { for (const s of [1, -1]) { const one = pull + Math.max(0, -s * M.turn) * 0.35, t = new THREE.Vector3(s * 0.3, 0.42 - one, 0.08).applyMatrix4(g.matrixWorld); P._solveArm(s > 0 ? P.J.lSh : P.J.rSh, s > 0 ? P.J.lEl : P.J.rEl, 0.29, 0.32, t, s * 0.35, 1, s > 0 ? 'l' : 'r'); } } catch (e) { /* pose only */ } }
    } else { // let go: it sails on and folds
      const k = Math.min(1, c.t / 2.4); this.lines.visible = false; g.position.y -= dt * (0.8 + c.t * 1.4); g.position.x += Math.sin(g.rotation.y) * dt * 3.5 * (1 - k); g.position.z += Math.cos(g.rotation.y) * dt * 3.5 * (1 - k); g.rotation.x += dt * 0.35; this.wingMesh.scale.set(1 - k * 0.55, Math.max(0.05, 1 - k), 1 - k * 0.3); if (k >= 1) { this.canopy = null; g.visible = false; }
    }
  }

  // =========================================================================== cameras
  _look(rig, dt, looking, hold) { // free look around the base direction; springs back while moving
    const C = this.cam; if (C.v0 !== this.G.player.vehicle) { C.v0 = this.G.player.vehicle; C.last = rig.yaw; C.lastP = rig.pitch; C.yaw = C.pitch = 0; }
    if (looking) { C.yaw = wrapAngle(C.yaw + wrapAngle(rig.yaw - C.last)); C.pitch = clamp(C.pitch + rig.pitch - C.lastP, -0.9, 1.1); C.idle = 0; } else C.idle += dt;
    if (C.idle > hold) { C.yaw = damp(C.yaw, 0, 2.2, dt); C.pitch = damp(C.pitch, 0, 2.2, dt); } return C;
  }
  _place(rig, pivot, pos, up, look) { // keeps the lens out of walls and off the ground
    const W = this.G.world, cam = this.G.camera; if (W?.raycast) { _e.copy(pos).sub(pivot); const L = _e.length(); _e.multiplyScalar(1 / L); const h = W.raycast(pivot, _e, L + 0.6); if (h && h.dist < L + 0.6) pos.copy(pivot).addScaledVector(_e, Math.max(1.2, h.dist - 0.6)); const g = W.groundHeight?.(pos.x, pos.z) ?? 0; if (pos.y < g + 0.6) pos.y = g + 0.6; }
    cam.position.copy(pos); cam.up.copy(up); cam.lookAt(look); cam.up.set(0, 1, 0); rig.position?.copy?.(pos);
    const f = cam.getWorldDirection(_f); if (Math.hypot(f.x, f.z) > 0.05) rig.yaw = Math.atan2(f.x, f.z); rig.pitch = clamp(-Math.asin(clamp(f.y, -1, 1)), -0.7, 1.1); this.cam.last = rig.yaw; this.cam.lastP = rig.pitch;
  }
  _airCam(rig, dt, P, looking) {
    const v = P.vehicle, D = v.def, A = v.air, S = v.fs; if (!S) return; const view = rig.airView | 0, C = this._look(rig, dt, looking, view === 2 ? 2.5 : A.airspeed > 6 ? 1.3 : 4), back = !!this.G.input?.held?.('lookBack'), V = v.velocity.length(), sk = clamp(V / D.top, 0, 1.2);
    if (rig._airV !== view) { if (rig._airV !== undefined && C.v === v) this.G.hud?.notify?.('Cámara: ' + ['cerca', 'lejos', 'cabina'][view], 1000); rig._airV = view; C.v = null; }
    if (view === 2) this._hideHead(); else if (this._headOff) this._showHead(); P.setModelVisible?.(true);
    const first = C.v !== v; C.v = v; rig._hoodW = 0;
    if (view === 2) {
      const pos = P.passenger?.pos, e = pos ? [pos.x, pos.y + 0.74, pos.z + 0.08] : D.eye; v.object.updateMatrixWorld(); const cam = this.G.camera; _a.set(...e); if (back) { _a.x *= pos ? 1 : 0.1; _a.y += 0.1; _a.z += 0.12; } _a.applyMatrix4(v.object.matrixWorld);   // looking back he leans to the middle, clear of his own headrest
      _q.setFromEuler(_eu.set(-0.17 - C.pitch, Math.PI + clamp(C.yaw, -2.5, 2.5) + (back ? Math.PI : 0), 0, 'YXZ')); cam.position.copy(_a); cam.quaternion.copy(S.q).multiply(_q); // camera looks along -Z
      if (V > 5 && !A.onGround) cam.position.y += Math.sin(this.t * 23) * 0.0016 * sk; rig.position?.copy?.(_a); rig.fov = damp(rig.fov, 72 + sk * 5, 5, dt); rig._nearT = 0.09;
      const f = cam.getWorldDirection(_f); rig.yaw = Math.atan2(f.x, f.z); rig.pitch = 0; C.last = rig.yaw; C.lastP = 0; return;
    }
    const heli = D.kind === 'heli', flip = S.free && (Math.abs(S.p) > 0.75 || Math.cos(S.b) < 0.1);
    // where the camera trails from: travel direction blended with the nose
    _a.set(0, 0, 1).applyQuaternion(S.q); if (heli) { _a.set(Math.sin(S.h), 0, Math.cos(S.h)); } else { if (V > 12) _a.multiplyScalar(0.45).addScaledVector(v.velocity, 0.55 / V); if (!flip) _a.y *= 0.72; } _a.normalize();
    if (first) { C.dir.copy(_a); C.up.set(0, 1, 0); C.dist = D.cam[0]; C.pull = 0; } C.dir.lerp(_a, 1 - Math.exp(-(heli ? 3.6 : flip ? 4.2 : 3.4) * dt)).normalize();
    _b.set(0, 1, 0); _c.set(0, 1, 0).applyQuaternion(S.q); if (flip) _b.copy(_c); else _b.lerp(_c, heli ? 0.18 : 0.32); C.up.lerp(_b, 1 - Math.exp(-(flip ? 4 : 3) * dt)).normalize();
    C.pull = damp(C.pull || 0, clamp((V - (C.V0 ?? V)) / Math.max(dt, 1e-3), -8, 10) * 0.12, 2, dt); C.V0 = V;
    C.dist = damp(C.dist, D.cam[0] * (view === 1 ? 1.75 : 1) * (1 + 0.22 * sk), 2.5, dt); const dist = C.dist + C.pull;
    const dir = _d.copy(C.dir), up = C.up; if (back) dir.applyAxisAngle(up, Math.PI); if (Math.abs(C.yaw) > 0.002) dir.applyAxisAngle(up, C.yaw); const right = _e.crossVectors(dir, up).normalize(); const tilt = -C.pitch - 0.05; dir.applyAxisAngle(right, tilt);
    const u2 = new THREE.Vector3().crossVectors(right, dir).normalize(), piv = new THREE.Vector3(v.position.x, v.y + D.H * 0.62, v.position.z), hgt = D.cam[1] * (view === 1 ? 1.35 : 1);
    const pos = piv.clone().addScaledVector(dir, -dist).addScaledVector(u2, hgt), look = piv.clone().addScaledVector(dir, 9).addScaledVector(u2, hgt * 0.42);
    if (V > D.top * 0.55 && !A.onGround) { const b = (sk - 0.5) * 0.05 * (1 + 2 * smoothstep(40, 5, A.agl)); pos.x += Math.sin(this.t * 31) * b; pos.y += Math.sin(this.t * 37 + 1) * b; } if (A.stalled) pos.y += Math.sin(this.t * 44) * 0.09;
    rig.fov = damp(rig.fov, lerp(58, heli ? 70 : 80, clamp(sk, 0, 1) ** 1.4), 3, dt); rig._nearT = lerp(0.5, 1, smoothstep(20, 60, A.agl)); this._place(rig, piv, pos, u2, look);
  }
  _chuteCam(rig, dt, P, looking) {
    const C = this._look(rig, dt, looking, 1.6), open = this.chuteOpen, h = open ? P.motion.heading : P.speed > 4 ? Math.atan2(P.velocity.x, P.velocity.z) : P.heading; P.setModelVisible?.(true); rig._hoodW = 0;
    if (C.mode !== open || C.v !== 'chute') { if (C.v !== 'chute') C.hy = rig.yaw; C.mode = open; C.v = 'chute'; } C.hy = dampAngle(C.hy, h, 2.4, dt); C.hp = damp(C.hp ?? 0.4, open ? 0.24 : 0.62, 2, dt); C.dist = damp(C.dist, open ? 13 : 6.5, 2.2, dt);
    const y = C.hy + C.yaw, p = clamp(C.hp + C.pitch, -1.2, 1.4), dir = new THREE.Vector3(Math.sin(y) * Math.cos(p), -Math.sin(p), Math.cos(y) * Math.cos(p)), piv = new THREE.Vector3(P.position.x, P.position.y + (open ? 3.6 : 1.1), P.position.z), pos = piv.clone().addScaledVector(dir, -C.dist);
    const V = P.velocity.length(); if (!open && V > 25) { pos.x += Math.sin(this.t * 41) * 0.02; pos.y += Math.sin(this.t * 47) * 0.03; } rig.fov = damp(rig.fov, open ? 62 : 64 + clamp((V - 15) / 40, 0, 1) * 16, 3, dt); rig._nearT = 0.4; this._place(rig, piv, pos, UP, piv);
  }
}
