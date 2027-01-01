// SOL ROJO — Puerto Palmera. G.story2: "De oído" for Act I, Act II "Par máximo" (up to the power bench), the first half of Act III and
// the optional jobs. The cast and what it is about: DESIGN-V4.md, 10 and 11. The island, the night of the fire and the end: story4.js.
// Holds no engine code: it registers missions with G.missions, which runs, pays, fails, retries and saves them. The toolbox they
// use (checkpoints, fades, scenes, questions, air rings, runners) is documented in missions.js, "toolbox for the missions".
//
// A mission is a function (M, run) -> { intro, start, update(dt), cleanup }:
//   start()    looks at run.from (null, or the checkpoint { name, data } a retry goes on from) and puts Daniel in his place
//   update()   reads `stage`; every stage writes M.objective and calls M._goal(place) for the marker and the radar
//   cleanup()  undoes what the toolbox does not know: club.reset(), unlocked doors, venues. It runs on success, failure and abort
// The order of the campaign lives in missions.js (CAMPAIGN): here a job only gives its id. Never register anything after init().
import * as THREE from 'three';
import { AIRPORT, CAYO } from './layout.js';
import { clamp, lerp, damp, wrapAngle, canvasTexture, formatMoney, TAU } from './util.js';

const hyp = Math.hypot, PI = Math.PI, HP = Math.PI / 2;
const pick = (a) => a[(Math.random() * a.length) | 0];

// ------------------------------------------------------------------------------------------------ cast
// The cast comes from npcs.castLook / missions.contactLook; these are the people nobody else needs, and a spare for each of the others
const LOOKS = {
  sabotaje: (N) => N.makeLook('worker', { female: false, scale: 0.97, gT: 0.94, gH: 0.98, skin: '#e0b48c', hair: '#2e1c12', hairStyle: 'S', shirt: '#f2c230', print: 'hivis', pants: '#3d3a35', shoe: '#5a3a22', hat: 'hardhat', hatCol: '#ffffff', glasses: true, bag: false, faceId: 'mTired' }),
  haddad: (N) => N.makeLook('business', { female: true, scale: 0.96, gT: 1.0, gH: 1.02, skin: '#b07a54', hair: '#1c1512', hairStyle: 'B', shirt: '#e9f3f2', pants: '#e9f3f2', print: 'plain', longSleeve: false, shoe: '#ffffff', hat: null, glasses: false, bag: false, dress: false }),
  marisol: (N) => N.makeLook('worker', { female: true, scale: 0.97, gT: 0.92, skin: '#b9825a', hair: '#14100e', hairStyle: 'B', shirt: '#c8322b', print: 'plain', pants: '#c8322b', shoe: '#2b2320', hat: null, glasses: false, bag: false, dress: false, shorts: false }),
  tito: (N) => N.makeLook('worker', { female: true, scale: 0.98, gT: 1.08, gH: 1.06, skin: '#c99a78', hair: '#b9b5ae', hairStyle: 'L', shirt: '#2f4a7a', print: 'plain', longSleeve: true, pants: '#2f4a7a', shoe: '#3b2416', hat: null, glasses: true, bag: false, dress: false, shorts: false }),
  perla: (N) => N.makeLook('business', { female: true, scale: 1.0, skin: '#e2b896', hair: '#d8d6d2', hairStyle: 'B', shirt: '#0f7a5a', print: 'suit', acc: '#e6d9a8', longSleeve: true, pants: '#0f7a5a', shoe: '#15110f', hat: null, glasses: false, bag: false, dress: false }),
  baldo: (N) => N.makeLook('elder', { female: false, scale: 1.0, gT: 1.08, gH: 1.06, skin: '#d2a07a', hair: '#efeae0', hairStyle: 'Q', beard: false, faceId: 'mStache', shirt: '#7a4a2c', sleeve: true, longSleeve: true, print: 'open', acc: '#f4efe2', pants: '#c2a878', shorts: false, dress: false, shoe: '#3b2416', hat: 'cap', hatCol: '#3a4252', glasses: false, bag: false }),
  chispa: (N) => N.makeLook('casual', { female: false, scale: 0.98, gT: 0.9, gH: 0.98, skin: '#b07a54', hair: '#16100c', hairStyle: 'C', shirt: '#f2c230', sleeve: true, longSleeve: true, print: 'plain', pants: '#2b3550', shorts: false, dress: false, shoe: '#f2f2f2', hat: null, glasses: false, bag: true }),
  ramos: (N) => N.makeLook('business', { female: false, scale: 1.03, gT: 1.16, gH: 1.04, skin: '#d6a77a', hair: '#5a5550', shirt: '#c9b79c', longSleeve: true, print: 'suit', pants: '#5b4a35', shoe: '#3b2416', hat: null, glasses: false, bag: false, dress: false, beard: false, faceId: 'mStache' }),
  valcarcel: (N) => N.makeLook('business', { female: false, scale: 1.05, gT: 0.98, gH: 0.98, skin: '#e2b896', hair: '#3a3430', hairStyle: 'S', shirt: '#24304a', pants: '#24304a', print: 'suit', acc: '#e9edf2', longSleeve: true, shoe: '#15110f', hat: null, glasses: false, bag: false, dress: false, beard: false }),
  quiroga: (N) => N.makeLook('business', { female: true, scale: 1.0, gT: 0.96, gH: 1.0, skin: '#a86e4b', hair: '#3a332e', hairStyle: 'B', shirt: '#27406e', pants: '#1b2233', print: 'suit', acc: '#dfe6ee', longSleeve: true, shoe: '#1c1c1c', hat: null, glasses: false, bag: false, dress: false }),
  norma: (N) => N.makeLook('casual', { female: true, scale: 1.01, skin: '#d9a882', hair: '#8a3a1c', hairStyle: 'L', shirt: '#f4f4f0', print: 'plain', longSleeve: true, pants: '#1f4e8c', shoe: '#f4f4f0', hat: null, glasses: false, bag: false, dress: false, shorts: false }),
  remedios: (N) => N.makeLook('elder', { female: true, scale: 0.92, skin: '#e0b896', hair: '#d8d2c8', hairStyle: 'B', shirt: '#7a5aa0', dress: true, dressCol: '#8a5fb0', hat: null, glasses: true, bag: true, shorts: false }),
  dalia: (N) => N.makeLook('casual', { female: true, scale: 1.0, skin: '#caa07e', hair: '#e8e8ec', hairStyle: 'S', shirt: '#c9ced6', print: 'open', acc: '#1a1c20', longSleeve: true, pants: '#1a1c20', shoe: '#1a1c20', hat: null, glasses: false, bag: false, dress: false, shorts: false }),
  ruiz: (N) => N.makeLook('worker', { female: false, scale: 0.98, gT: 1.12, gH: 1.08, skin: '#d8a884', hair: '#3a2a20', hairStyle: 'S', shirt: '#e9efe9', print: 'plain', longSleeve: true, pants: '#2f5d73', shoe: '#e9e9e2', hat: null, glasses: false, bag: false }),
  plomo: (N) => N.makeLook('casual', { female: false, scale: 1.06, gT: 1.22, gH: 1.08, skin: '#e0b48c', hair: '#e0b48c', hairStyle: 'N', shirt: '#8a4a5c', print: 'plain', longSleeve: true, pants: '#4a4238', shoe: '#2b2320', hat: null, glasses: true, bag: false }),
  celso: (N) => N.makeLook('elder', { female: false, scale: 1.0, gT: 1.02, skin: '#b9825c', hair: '#efece4', beard: true, shirt: '#27405a', print: 'plain', longSleeve: true, pants: '#2f3a4a', shoe: '#2b2320', hat: 'cap', hatCol: '#1f3552', glasses: false, bag: false, shorts: false, dress: false }),
  jueza: (N) => N.makeLook('business', { female: true, scale: 0.95, gT: 1.02, skin: '#d9a882', hair: '#8f8a84', hairStyle: 'B', shirt: '#4a2f3e', print: 'suit', acc: '#efe6da', longSleeve: true, pants: '#2a2528', shoe: '#17191d', hat: null, glasses: true, glassCol: '#b9c6cc', bag: true, dress: false }),
  elena: (N) => N.makeLook('casual', { female: true, scale: 1.0, gT: 0.92, skin: '#e2b896', hair: '#2a2320', hairStyle: 'L', shirt: '#cfd6de', print: 'plain', longSleeve: true, pants: '#cfd6de', shoe: '#17191d', hat: null, glasses: false, bag: false, dress: false, shorts: false }),
};
/** Look of somebody of the cast by his key (DESIGN-V4.md, 10). undefined lets spawnPed choose. */
export const look = (G, id) => { const own = id === 'sabotaje' || id === 'haddad' || id === 'jueza' || id === 'elena'; let L; try { L = own ? null : G.npcs.castLook?.(id); L ||= LOOKS[id](G.npcs); } catch (e) { /* default look */ } return L; };
/** Rows of lines with a pause between two uses of the same list (radio chatter). */
export class Chatter {
  constructor(M, gap = 10) { this.M = M; this.gap = gap; this.t = 0; this.used = new Map(); }
  tick(dt) { this.t -= dt; }
  say(key, who, lines, gap = this.gap) {
    if (this.t > 0) return false;
    const i = this.used.get(key) || 0; if (i >= lines.length) return false;
    this.used.set(key, i + 1); this.t = gap; this.M._say([[who, lines[i]]]); return true;
  }
}

/** Names of the driving controls on the device in use, for texts between braces: 'gas', 'lados', 'izq', 'der'. */
export const mando = (G, k) => ({ gas: ['W', 'RT', 'el joystick arriba'], lados: ['A y D', 'el stick', 'el joystick'] })[k][G.input?.device === 'pad' ? 1 : G.input?.device === 'touch' ? 2 : 0];





// ================================================================================================ shared: roads and engines
/** The way by street from a to b, as points every `step` metres in the right-hand lane. p.v = m/s a good driver would do there. */
export const streets = (G, a, b, lane = 3.2, step = 22) => {
  const raw = G.gps?.find ? G.gps.find(a.x, a.z, b.x, b.z) : [a.x, a.z, b.x, b.z], P = [], L = [];
  for (let i = 0; i < raw.length; i += 2) { const q = P[P.length - 1]; if (!q || hyp(raw[i] - q.x, raw[i + 1] - q.z) > 2) P.push({ x: raw[i], z: raw[i + 1] }); }
  for (let i = 0; i < P.length - 1; i++) { const p = P[i], q = P[i + 1], d = hyp(q.x - p.x, q.z - p.z) || 1, dx = (q.x - p.x) / d, dz = (q.z - p.z) / d, n = Math.max(1, Math.round(d / step)); for (let k = i ? 1 : 0; k <= n; k++) { const c = Math.min(k / n * d, d - Math.min(d * 0.3, 7)); L.push({ x: p.x + dx * Math.max(c, i ? Math.min(d * 0.3, 7) : 0) - dz * lane, z: p.z + dz * Math.max(c, i ? Math.min(d * 0.3, 7) : 0) + dx * lane }); } }
  for (let i = 0; i < L.length; i++) { const p = L[Math.max(0, i - 1)], q = L[i], r = L[Math.min(L.length - 1, i + 1)], t = Math.abs(wrapAngle(Math.atan2(r.x - q.x, r.z - q.z) - Math.atan2(q.x - p.x, q.z - p.z))); q.v = i && i < L.length - 1 ? lerp(40, 9, clamp(t / 1.1, 0, 1)) : 40; } return L;
};
/** v goes along the points of streets(). speed(v, i) = m/s wanted; v.k = the point it goes to, v.done = it has arrived and stands. */
export const rail = (G, v, R, speed, i0 = 1) => {
  v.k = i0; v.done = false; v.autopilot = (c, dt) => {
    const n = R.length - 1, q = R[Math.min(v.k, n)], d = hyp(c.position.x - q.x, c.position.z - q.z), w = speed(c, v.k); if (v.k < n && d < 7 + Math.abs(c.speed) * 0.35) v.k++;
    if (w <= 0 || v.k >= n && d < 9) { c.ctrl.accel = 0; c.ctrl.reverse = 0; c.ctrl.steer *= 0.9; c.ctrl.brake = 1; c.ctrl.handbrake = Math.abs(c.speed) < 2; if (w > 0) v.done = Math.abs(c.speed) < 1; return; }
    let m = w; for (let k = 0; k < 3; k++) { const a = R[Math.min(n, v.k + k)]; m = Math.min(m, a.v + (d + k * 20) * 0.32); } G.vehicles.driveToward(c, q.x, q.z, dt, { maxSpeed: m, aggressive: true });
  };
  return v;
};
/** Like rail(), but nothing on the way can stop it, push it or break it: it slides along the points at a steady speed (m/s). */
export const glide = (G, v, R, speed, i0 = 1) => {
  let k = Math.max(1, i0), d = 0; v.done = false; v.k = k; v.autopilot = (c, dt) => {
    c.ctrl.accel = c.ctrl.reverse = c.ctrl.steer = 0; c.ctrl.brake = v.done ? 1 : 0; c.ctrl.handbrake = v.done; c.health = Math.max(c.health, 900); c.flipped = false; if (!v.done) d += speed * dt;
    let a = R[k - 1], b = R[k], L = hyp(b.x - a.x, b.z - a.z) || 1; while (d >= L && !v.done) { if (k >= R.length - 1) { d = L; v.done = true; } else { d -= L; k++; a = R[k - 1]; b = R[k]; L = hyp(b.x - a.x, b.z - a.z) || 1; } } v.k = k;
    const q = d / L, n = R[Math.min(R.length - 1, k + 1)], h0 = Math.atan2(b.x - a.x, b.z - a.z), h1 = n === b ? h0 : Math.atan2(n.x - b.x, n.z - b.z), h = h0 + wrapAngle(h1 - h0) * Math.max(0, q - 0.5), s = v.done ? 0 : speed;
    c.position.x = a.x + (b.x - a.x) * q; c.position.z = a.z + (b.z - a.z) * q; c.heading = wrapAngle(h); c.velocity.set(Math.sin(h0) * s, 0, Math.cos(h0) * s); c.speed = s; c.yawRate = 0;
  };
  return v;
};
/** Takes the wheel away from an autopilot; `leave`: it goes on as traffic. */
export const letGo = (v, leave) => { if (!v || v.removed) return; v.autopilot = null; if (v.driver === 'script' || leave && v.driver === 'ai') { v.driver = leave ? 'ai' : null; v.ai.mode = leave ? 'traffic' : 'park'; v.ai.target = null; v.ai.path = null; v.ai.from = undefined; } };

// An engine to listen to. Two loops cut from the same cycles run locked together: `all` has every cylinder but one and `one` has
// only that one, so a job can let it fail little by little (weak: 0 it fires like the rest .. 1 it does not fire at all).
// kind 'diesel': a lorry with its clatter. 'candela': the engine of the Monteros, a breath with four folds and nothing else.
export class Oido {
  constructor(G) { this.G = G; this.buf = {}; this.on = null; }
  _make(kind, bad) {
    const key = kind + bad, N = kind === 'diesel' ? 6 : 4; if (this.buf[key]) return this.buf[key]; const c = this.G.audio.ctx, sr = c.sampleRate, D = kind === 'diesel', base = D ? 620 : 900, cyc = 120 / base, n = Math.round(cyc * 6 * sr), out = [c.createBuffer(1, n, sr), c.createBuffer(1, n, sr)], A = out.map((b) => b.getChannelData(0)); let lp = 0;
    for (let q = 0; q < 6; q++) for (let k = 0; k < N; k++) {
      const a = A[k === bad ? 1 : 0], i0 = Math.round((q + k / N) * cyc * sr), g = 0.92 + Math.random() * 0.16, len = Math.round((D ? 0.05 : 0.075) * sr), f = D ? 58 + k * 1.5 : 118; lp = 0;
      for (let i = 0; i < len; i++) { const t = i / sr, e = Math.exp(-t / (D ? 0.013 : 0.022)), w = Math.random() * 2 - 1; lp += (w - lp) * (D ? 0.3 : 0.12); const s = D ? Math.sin(TAU * f * t) * e * 0.8 + lp * e * 0.55 + Math.sin(TAU * 1150 * t) * Math.exp(-t / 0.0022) * 0.3 : lp * Math.min(1, t / 0.006) * e * 1.5 + Math.sin(TAU * f * t) * e * 0.16; a[(i0 + i) % n] += s * g * 0.7; }
    }
    return (this.buf[key] = { all: out[0], one: out[1], base });
  }
  start(kind = 'diesel', bad = 4) {
    const A = this.G.audio, c = A?.ctx; this.stop(); if (!c) return; const B = this._make(kind, bad), o = this.on = { base: B.base }; o.lp = c.createBiquadFilter(); o.lp.type = 'lowpass'; o.lp.frequency.value = 6000; o.g = c.createGain(); o.g.gain.value = 0; o.w = c.createGain(); o.w.gain.value = 1; o.pan = c.createStereoPanner ? c.createStereoPanner() : null;
    o.src = [B.all, B.one].map((b) => { const s = c.createBufferSource(); s.buffer = b; s.loop = true; return s; }); o.src[0].connect(o.lp); o.src[1].connect(o.w); o.w.connect(o.lp); o.lp.connect(o.g); if (o.pan) { o.g.connect(o.pan); o.pan.connect(A.outBus || A.engineBus); } else o.g.connect(A.outBus || A.engineBus); const t = c.currentTime + 0.02; for (const s of o.src) s.start(t);
  }
  /** Every frame. at = { x, y, z } in the world or null = in his hands; ref, max: metres at which it starts to fade / cannot be heard. */
  set(at, rpm, weak = 0, vol = 1, ref = 9, max = 260) {
    const o = this.on, A = this.G.audio; if (!o) return; const t = A.ctx.currentTime, S = at && A._spatial ? A._spatial(at.x, at.y ?? 1, at.z, ref, max) : null;
    for (const s of o.src) s.playbackRate.setTargetAtTime(Math.max(0.05, rpm / o.base), t, 0.06); o.w.gain.setTargetAtTime(1 - weak, t, 0.05); o.g.gain.setTargetAtTime(vol * (S ? S.gain : 1), t, 0.08); o.lp.frequency.setTargetAtTime(S && S.lp ? clamp(S.lp, 300, 9000) : 6500, t, 0.1); o.pan?.pan.setTargetAtTime(S ? S.pan : 0, t, 0.06);
  }
  stop() { const o = this.on; this.on = null; if (!o) return; const t = this.G.audio.ctx.currentTime; o.g.gain.setTargetAtTime(0, t, 0.06); for (const s of o.src) s.stop(t + 0.5); }
}







// ================================================================================================ shared by the second half
// PROPS: small things that only the missions need. Each one is a single mesh with vertex colours and they share one material, so
// a prop costs one draw while it is out and nothing otherwise. Built once in Story2.init, lent with S.put(name, x, y, z, heading).
export const tint = (list) => { // [[geometry, colour, [x, y, z], [rx, ry, rz], scale]] -> one geometry
  const G0 = [], c = new THREE.Color(), m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  for (const [geo, col, p = [0, 0, 0], r = [0, 0, 0], s = 1] of list) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone(), n = g.attributes.position.count, a = new Float32Array(n * 3); c.set(col);
    for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(a, 3));
    m.compose(new THREE.Vector3(...p), q.setFromEuler(e.set(r[0], r[1], r[2], 'YXZ')), Array.isArray(s) ? new THREE.Vector3(...s) : new THREE.Vector3(s, s, s)); G0.push(g.applyMatrix4(m));
  }
  const N = G0.reduce((k, g) => k + g.attributes.position.count, 0), out = new THREE.BufferGeometry();
  for (const k of ['position', 'normal', 'color']) { const a = new Float32Array(N * 3); let o = 0; for (const g of G0) { a.set(g.attributes[k].array, o); o += g.attributes[k].array.length; } out.setAttribute(k, new THREE.BufferAttribute(a, 3)); }
  out.computeBoundingSphere(); return out;
};
export const box = (x, y, z) => new THREE.BoxGeometry(x, y, z), cyl = (a, b, h, n = 16) => new THREE.CylinderGeometry(a, b, h, n), ball = (r, a = 14, b = 10) => new THREE.SphereGeometry(r, a, b), tor = (r, t, a = 10, b = 28, arc = TAU) => new THREE.TorusGeometry(r, t, a, b, arc);
const PROPS = {
  // table for two under a parasol: the last garden of the five
  mesa() {
    const L = [[cyl(0.72, 0.8, 0.7, 22), '#f6f1e6', [0, 0.37, 0]], [cyl(0.74, 0.74, 0.03, 22), '#ffffff', [0, 0.735, 0]], [cyl(0.03, 0.03, 2.6, 8), '#c9b48a', [0, 1.3, 0]], [cyl(0.05, 1.75, 0.55, 8), '#14b8a6', [0, 2.5, 0]], [cyl(0.02, 0.9, 0.29, 8), '#f6f1e6', [0, 2.64, 0]]];
    for (const s of [-1, 1]) L.push([box(0.46, 0.06, 0.46), '#e8d9b8', [0, 0.45, s * 1.12]], [box(0.46, 0.55, 0.05), '#e8d9b8', [0, 0.76, s * 1.34]], ...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([a, b]) => [box(0.04, 0.44, 0.04), '#8a6a45', [a * 0.2, 0.22, s * 1.12 + b * 0.2]]), [cyl(0.15, 0.11, 0.025, 18), '#ffffff', [0, 0.765, s * 0.42]], [ball(0.045, 8, 6), '#c98532', [0.04, 0.795, s * 0.42]], [ball(0.045, 8, 6), '#c98532', [-0.05, 0.795, s * 0.4]], [cyl(0.035, 0.02, 0.1, 10), '#b0174f', [0.24, 0.84, s * 0.3]]);
    return L;
  },
  // what the other four gardens hide: a barrier, a timing hut, braking marks, an engine on a crane. All looked at from above
  garita() {
    const L = [[box(1.5, 0.1, 1.5), '#8d8f92', [0, 0.05, 0]], [box(1.3, 1.0, 1.3), '#e9edf2', [0, 0.6, 0]], [box(1.26, 0.85, 1.26), '#23333d', [0, 1.52, 0]], [box(1.75, 0.12, 1.75), '#c3ccd6', [0, 2.0, 0]], [cyl(0.05, 0.05, 0.5, 6), '#33363c', [0.6, 2.3, 0.6]], [ball(0.12, 8, 6), '#ff9f1c', [0.6, 2.58, 0.6]], [box(0.34, 1.05, 0.34), '#33363c', [1.5, 0.52, 0.4]]];
    for (const x of [-0.6, 0.6]) for (const z of [-0.6, 0.6]) L.push([box(0.09, 0.9, 0.09), '#e9edf2', [x, 1.52, z]]); for (let i = 0; i < 8; i++) L.push([box(0.62, 0.12, 0.09), i % 2 ? '#d8322b' : '#f7f7f4', [1.75 + i * 0.6, 1.02, 0.4]]);
    L.push([box(6.5, 0.03, 4.2), '#3c3f44', [4.4, 0.02, 2.6]], [box(6.5, 0.035, 0.14), '#f2f2ee', [4.4, 0.025, 4.4]], [box(1.1, 0.75, 0.05), '#f7f7f4', [-1.6, 1.5, 0.6]], [box(0.9, 0.12, 0.06), '#33363c', [-1.6, 1.62, 0.61]], [box(0.07, 1.2, 0.07), '#55595f', [-1.6, 0.6, 0.6]]); return L;
  },
  crono() {
    const L = [[box(2.6, 2.0, 1.7), '#e9edf2', [0, 1.35, 0]], [box(2.7, 0.1, 1.8), '#c3ccd6', [0, 2.4, 0]], [box(1.9, 0.75, 0.05), '#23333d', [-0.1, 1.65, 0.86]], [cyl(0.03, 0.045, 3.2, 6), '#55595f', [0.9, 4.0, -0.5]], [box(1.0, 0.04, 0.04), '#55595f', [0.9, 5.3, -0.5]], [box(0.7, 0.04, 0.04), '#55595f', [0.9, 4.9, -0.5]], [cyl(0.42, 0.1, 0.16, 16), '#f7f7f4', [-0.7, 2.75, 0], [0.7, 0, 0]], [box(1.6, 0.62, 0.14), '#15171b', [0, 2.85, 0.5]]];
    for (const x of [-0.9, 0.9]) L.push([tor(0.24, 0.1, 8, 16), '#1c1d20', [x, 0.3, 0.8]], [tor(0.24, 0.1, 8, 16), '#1c1d20', [x, 0.3, -0.8]]); for (let i = 0; i < 5; i++) L.push([box(0.2, 0.36, 0.03), '#ff4a3a', [-0.56 + i * 0.28, 2.85, 0.58]]);
    L.push([box(9, 0.03, 4.4), '#3c3f44', [0, 0.02, 4.2]], [box(0.5, 0.036, 4.4), '#f7f7f4', [0, 0.025, 4.2]], [cyl(0.03, 0.03, 1.0, 6), '#33363c', [0.6, 0.5, 1.8]], [box(0.22, 0.16, 0.3), '#d8322b', [0.6, 1.06, 1.8]], [box(0.46, 0.05, 0.46), '#d8322b', [-1.0, 0.46, 1.6]], [box(0.46, 0.5, 0.05), '#d8322b', [-1.0, 0.75, 1.38]], [box(0.05, 0.46, 0.4), '#55595f', [-1.2, 0.23, 1.6]], [box(0.05, 0.46, 0.4), '#55595f', [-0.8, 0.23, 1.6]]); return L;
  },
  frenada() {
    const L = [[box(12, 0.03, 7), '#3c3f44', [0, 0.02, 0]]]; for (const o of [0, 0.95]) for (let i = 0; i < 12; i++) { const a = i / 12 * 1.35; L.push([box(0.95, 0.036, 0.3), '#17181b', [-5.4 + Math.sin(a) * 8.6 + o * Math.sin(a), 0.026, -3.2 + (1 - Math.cos(a)) * 7 + o * Math.cos(a)], [0, -a * 0.86, 0]]); }
    for (let i = 0; i < 9; i++) for (let k = 0; k < 3; k++) L.push([tor(0.36, 0.17, 8, 14), (i + k) % 2 ? '#f2f2ee' : '#d8322b', [-3.2 + i * 0.78, 0.18 + k * 0.33, 4.0], [HP, 0, 0]]);
    for (let i = 0; i < 6; i++) L.push([box(0.9, 0.05, 0.5), i % 2 ? '#d8322b' : '#f7f7f4', [-5.4 + i * 0.9, 0.04, 3.4]]); return L;
  },
  motor() {
    const L = [[box(0.14, 0.14, 2.6), '#d8322b', [-0.55, 0.16, 0.5]], [box(0.14, 0.14, 2.6), '#d8322b', [0.55, 0.16, 0.5]], [box(1.3, 0.16, 0.16), '#d8322b', [0, 0.18, -0.75]], [box(0.18, 2.3, 0.18), '#d8322b', [0, 1.3, -0.7]], [box(0.14, 0.16, 2.3), '#d8322b', [0, 2.5, 0.3], [-0.12, 0, 0]], [cyl(0.06, 0.06, 1.4, 8), '#55595f', [0, 1.75, -0.2], [0.75, 0, 0]], [cyl(0.02, 0.02, 0.7, 5), '#33363c', [0, 2.2, 1.25]]];
    L.push([box(0.62, 0.5, 1.0), '#8b9198', [0, 1.45, 1.25]], [box(0.5, 0.2, 0.96), '#c3ccd6', [0, 1.78, 1.25]], [box(0.4, 0.26, 0.8), '#3b3f45', [0, 1.1, 1.25]], [cyl(0.15, 0.15, 0.08, 16), '#55595f', [0, 1.35, 1.8], [HP, 0, 0]], [box(0.86, 0.06, 0.8), '#b4502f', [0.02, 1.92, 1.08]], [box(0.05, 0.62, 0.8), '#b4502f', [0.44, 1.62, 1.08], [0, 0, 0.09]], [box(0.05, 0.42, 0.8), '#a04527', [-0.42, 1.72, 1.08], [0, 0, -0.09]]);
    for (const x of [-0.55, 0.55]) for (const z of [-0.7, 1.7]) L.push([cyl(0.09, 0.09, 0.08, 10), '#1c1d20', [x, 0.09, z], [0, 0, HP]]); for (let i = 0; i < 6; i++) L.push([cyl(0.035, 0.035, 0.16, 8), '#c8743a', [0.36, 1.62, 0.88 + i * 0.15], [0, 0, HP]]);
    L.push([box(4.6, 0.05, 3.6), '#a9a59b', [0, 0.02, 0.6]], [box(1.5, 0.8, 0.6), '#4a5563', [-1.6, 0.42, -0.8]], [box(1.6, 0.05, 0.7), '#8a6a45', [-1.6, 0.85, -0.8]]); return L;
  },
  // two cactuses: a real one with a flower and a plastic one with a price tag. Local x: -0.0 each at its own prop
  cactus() { return [[cyl(0.09, 0.07, 0.13, 14), '#c8553d', [0, 0.065, 0]], [cyl(0.055, 0.06, 0.22, 10), '#3f8f4f', [0, 0.23, 0]], [ball(0.056, 10, 8), '#3f8f4f', [0, 0.34, 0]], [cyl(0.024, 0.024, 0.09, 8), '#3f8f4f', [0.07, 0.25, 0], [0, 0, -1.2]], [cyl(0.024, 0.026, 0.08, 8), '#3f8f4f', [0.105, 0.29, 0]], [ball(0.045, 8, 6), '#ff3d8b', [0, 0.4, 0]], [ball(0.02, 6, 5), '#ffd23f', [0, 0.44, 0]], [cyl(0.045, 0.04, 0.1, 14), '#f4efe2', [0.26, 0.05, 0.03]]]; },
  plastico() { return [[cyl(0.09, 0.07, 0.13, 14), '#f4f4f4', [0, 0.065, 0]], [cyl(0.05, 0.055, 0.26, 8), '#19d37a', [0, 0.25, 0]], [ball(0.05, 8, 6), '#19d37a', [0, 0.38, 0]], [cyl(0.022, 0.022, 0.1, 6), '#19d37a', [-0.07, 0.27, 0], [0, 0, 1.2]], [box(0.09, 0.06, 0.004), '#ffd23f', [0.07, 0.17, 0.07], [0, 0.3, 0.2]]]; },
  sobre() { return [[box(0.34, 0.025, 0.24), '#d9a95b', [0, 0.013, 0]], [cyl(0.03, 0.03, 0.012, 14), '#b0174f', [0, 0.03, 0.02]]]; },
  caja() { return [[box(1.1, 0.8, 0.8), '#a9743f', [0, 0.4, 0]], [box(1.14, 0.1, 0.84), '#5a3a22', [0, 0.18, 0]], [box(1.14, 0.1, 0.84), '#5a3a22', [0, 0.62, 0]], [box(0.5, 0.26, 0.02), '#ff3d8b', [0, 0.4, 0.41]]]; },
  tela() { const g = ball(1.7, 16, 6); const h = new THREE.SphereGeometry(1.7, 16, 6, 0, TAU, 0, 1.25); void g; const L = [[h, '#ff3d8b', [0, 1.9, 0]]]; for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; L.push([cyl(0.012, 0.012, 2.0, 4), '#f4f4f4', [Math.sin(a) * 0.95, 1.55, Math.cos(a) * 0.95], [Math.cos(a) * 0.62, 0, -Math.sin(a) * 0.62]]); } return L; },
  bengala() { return [[cyl(0.55, 0.62, 0.34, 14), '#e8243c', [0, 0.05, 0]], [cyl(0.09, 0.09, 0.9, 8), '#f4f1ea', [0, 0.6, 0]], [ball(0.17, 10, 8), '#ffd9a0', [0, 1.1, 0]]]; },
  cuerda() { const L = [[cyl(0.022, 0.022, 1, 6), '#e8d9b8', [0, 0.5, 0]]]; return L; },
  eslinga() { return [[tor(0.26, 0.035, 8, 20), '#ff8b3d', [0, 0, 0], [HP, 0, 0]], [cyl(0.012, 0.012, 0.75, 4), '#e8d9b8', [0.13, 0.36, 0], [0, 0, 0.35]], [cyl(0.012, 0.012, 0.75, 4), '#e8d9b8', [-0.13, 0.36, 0], [0, 0, -0.35]]]; },
  flamenco() {
    const p = '#ff6fa3', L = [[tor(1.15, 0.42, 12, 32), p, [0, 0.12, 0], [HP, 0, 0], [1, 1.25, 1]], [cyl(1.0, 1.0, 0.1, 22), '#ff94bd', [0, 0.02, 0], [0, 0, 0], [1, 1, 1.25]], [ball(0.34, 12, 9), p, [0, 0.45, -1.65], [0.5, 0, 0], [0.6, 0.8, 1.2]]];
    const n = [[0, 0.3, 1.35], [0, 0.95, 1.72], [0, 1.55, 1.62], [0, 2.0, 1.25], [0, 2.3, 1.3], [0, 2.42, 1.62]];
    for (let i = 1; i < n.length; i++) { const a = new THREE.Vector3(...n[i - 1]), b = new THREE.Vector3(...n[i]), d = b.clone().sub(a), l = d.length(); L.push([cyl(0.17, 0.19, l + 0.08, 10), p, a.add(b).multiplyScalar(0.5).toArray(), [Math.atan2(d.z, d.y), 0, 0]], [ball(0.18, 10, 8), p, n[i]]); }
    L.push([ball(0.27, 12, 9), p, [0, 2.42, 1.72], [0, 0, 0], [0.85, 0.9, 1.1]], [new THREE.ConeGeometry(0.13, 0.42, 10), '#2b2118', [0, 2.24, 2.02], [2.5, 0, 0]], [ball(0.05, 6, 5), '#17181c', [0.2, 2.5, 1.84]], [ball(0.05, 6, 5), '#17181c', [-0.2, 2.5, 1.84]]); return L;
  },
  ferry() {
    const L = [[box(9, 2.6, 34), '#f4f1ea', [0, 0.9, 0]], [new THREE.CylinderGeometry(4.5, 4.5, 2.6, 3, 1), '#f4f1ea', [0, 0.9, 18.9], [0, 0, 0], [1.15, 1, 1]], [box(9.1, 0.6, 34.1), '#e8243c', [0, 0.1, 0]], [box(7.8, 2.4, 25), '#fffaf0', [0, 3.4, -2]], [box(6.6, 2.0, 15), '#fffaf0', [0, 5.6, -1]], [box(5.0, 1.8, 4), '#fffaf0', [0, 7.5, 5]], [cyl(1.0, 1.2, 3.4, 14), '#14b8a6', [0, 8.0, -4]], [cyl(1.03, 1.03, 0.7, 14), '#22252c', [0, 9.6, -4]]];
    for (const s of [-1, 1]) { L.push([box(0.06, 0.8, 23), '#1b3a4a', [s * 3.92, 3.6, -2]], [box(0.06, 0.7, 13.5), '#1b3a4a', [s * 3.32, 5.8, -1]]); for (let i = 0; i < 4; i++) L.push([box(0.7, 0.5, 2.4), '#ff8b3d', [s * 3.8, 5.0, -10 + i * 4]]); }
    L.push([box(4.6, 0.9, 0.06), '#1b3a4a', [0, 7.7, 7.02]]); return L;
  },
  // a camp fire that has been lit before: stones, ash, logs. The flames are G.story2.fire
  hoguera() { const L = [[cyl(0.62, 0.68, 0.05, 18), '#2a2623', [0, 0.02, 0]]]; for (let i = 0; i < 11; i++) { const a = i / 11 * TAU; L.push([ball(0.15, 7, 5), i % 3 ? '#8f8a82' : '#6f6b65', [Math.sin(a) * 0.66, 0.07, Math.cos(a) * 0.66], [a, i, 0], [1, 0.75, 1.1]]); } for (let i = 0; i < 5; i++) { const a = i / 5 * TAU + 0.3; L.push([cyl(0.055, 0.07, 0.72, 8), i % 2 ? '#3b2a1e' : '#1d1613', [Math.sin(a) * 0.17, 0.19, Math.cos(a) * 0.17], [Math.cos(a) * 0.95, 0, -Math.sin(a) * 0.95]]); }
    for (const [x, z, h] of [[-0.1, 1.65, 0.1], [1.62, 0.62, 1.25]]) L.push([cyl(0.2, 0.22, 1.15, 12), '#6b4c33', [x, 0.21, z], [0, h, HP]], [cyl(0.185, 0.185, 1.17, 12), '#c9a273', [x, 0.21, z], [0, h, HP]]); return L; },
  // the tilted bed of a tow truck: 11 m long, 2.5 m at the front edge (el último puente drives over it). Origin in the middle, front to +z
  plataforma() { const an = -Math.atan2(2.5, 11), L = [[box(4.2, 0.12, 11.3), '#3b434c', [0, 1.17, 0], [an, 0, 0]]]; for (const s of [-1, 1]) { L.push([box(0.14, 0.34, 11.3), '#c8322b', [s * 2.1, 1.26, 0], [an, 0, 0]], [box(0.3, 0.02, 10.6), '#ffd23f', [s * 1.25, 1.245, 0], [an, 0, 0]], [cyl(0.09, 0.09, 1.9, 10), '#c3ccd6', [s * 1.2, 1.25, 3.4], [0.5, 0, 0]], [box(0.22, 0.12, 0.08), '#ff8b3d', [s * 1.9, 0.18, -5.62]]); for (const z of [3.5, 4.7]) L.push([tor(0.36, 0.16, 8, 18), '#1b1c1f', [s * 1.75, 0.5, z], [0, HP, 0]], [cyl(0.2, 0.2, 0.2, 12), '#aab2b8', [s * 1.78, 0.5, z], [0, 0, HP]]); }
    for (let i = 0; i < 12; i++) L.push([box(3.9, 0.03, 0.06), '#565f68', [0, 1.245 + (i - 5.5) * 0.205, (i - 5.5) * 0.9], [an, 0, 0]]); L.push([box(2.9, 0.34, 3.4), '#8f1f1a', [0, 0.75, 4.1]], [box(3.9, 1.0, 0.1), '#c8322b', [0, 1.6, 5.5]], [box(2.6, 0.34, 0.03), '#f4f1ea', [0, 1.75, 5.57]]); return L; },
  // the wall of the last bend: a photograph, a number 9, white flowers in a tin, a candle
  recuerdo() { const L = [[box(1.9, 0.55, 0.36), '#d8cfbd', [0, 0.27, 0]], [box(2.0, 0.07, 0.44), '#efe7d6', [0, 0.58, 0]], [box(0.26, 0.34, 0.025), '#8a6a45', [-0.42, 0.79, 0.02], [-0.16, 0.15, 0]], [box(0.21, 0.28, 0.01), '#dfe9ee', [-0.42, 0.79, 0.04], [-0.16, 0.15, 0]], [ball(0.045, 10, 8), '#e2b896', [-0.42, 0.82, 0.05], [0, 0, 0], [1, 1.2, 0.3]], [box(0.13, 0.07, 0.012), '#cfd6de', [-0.42, 0.725, 0.056], [-0.16, 0.15, 0]], [cyl(0.075, 0.07, 0.17, 14), '#c3ccd6', [0.12, 0.7, 0]], [cyl(0.035, 0.035, 0.1, 10), '#f4efe2', [0.42, 0.67, 0.06]], [ball(0.016, 8, 6), '#ffb24a', [0.42, 0.745, 0.06], [0, 0, 0], [0.8, 1.7, 0.8]], [cyl(0.17, 0.17, 0.02, 22), '#e9ecef', [0.68, 0.79, -0.04], [HP - 0.2, 0, 0]], [tor(0.05, 0.014, 6, 16), '#b0174f', [0.68, 0.83, -0.02], [-0.2, 0, 0]], [box(0.024, 0.11, 0.014), '#b0174f', [0.72, 0.765, -0.015], [-0.2, 0, -0.25]]];
    for (let i = 0; i < 9; i++) { const a = i * 2.4, r = 0.03 + (i % 3) * 0.035; L.push([cyl(0.006, 0.006, 0.24, 5), '#3f8f4f', [0.12 + Math.sin(a) * r, 0.86, Math.cos(a) * r], [Math.cos(a) * 0.3, 0, -Math.sin(a) * 0.3]], [ball(0.036, 8, 6), '#fdfbf4', [0.12 + Math.sin(a) * r * 2, 0.98 + (i % 4) * 0.02, Math.cos(a) * r * 2]], [ball(0.013, 6, 5), '#ffd23f', [0.12 + Math.sin(a) * r * 2, 1.005 + (i % 4) * 0.02, Math.cos(a) * r * 2 + 0.024]]); } return L; },
  // six spark plugs on a rail: five with rust, one without
  bujias() { const L = [[box(0.62, 0.05, 0.12), '#8f8a82', [0, 0.025, 0]]]; for (let i = 0; i < 6; i++) { const x = -0.25 + i * 0.1, r = i < 5; L.push([cyl(0.011, 0.011, 0.045, 8), r ? '#7a4a2a' : '#c3ccd6', [x, 0.07, 0]], [cyl(0.02, 0.02, 0.022, 6), r ? '#8a5530' : '#dfe6ec', [x, 0.1, 0]], [cyl(0.011, 0.014, 0.05, 10), r ? '#d9cdb8' : '#ffffff', [x, 0.134, 0]], [cyl(0.007, 0.007, 0.02, 8), r ? '#7a4a2a' : '#c3ccd6', [x, 0.168, 0]]); } return L; },
};
export const _p0 = new THREE.Vector3(), _p1 = new THREE.Vector3(), _p2 = new THREE.Vector3(), _p3 = new THREE.Vector3();

// The things of the second half: props, view cones, the camera window, photographs. One object, G.story2.kit
export class Kit {
  constructor(G, M) {
    this.G = G; this.M = M; this.mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.02 }); this.parts = {}; this.out = [];
    const g = this.group = new THREE.Group(); g.name = 'atrezo'; G.scene.add(g);
    for (const k in PROPS) { const m = new THREE.Mesh(tint(PROPS[k]()), this.mat); m.name = k; m.visible = false; m.castShadow = true; m.receiveShadow = true; g.add(m); this.parts[k] = [m]; }
    // window in the air: an open tube of light with a rim above and below
    const fx = M.fx, w = this.win = new THREE.Group(), T = (o) => { o.renderOrder = 4; w.add(o); return o; }; w.visible = false; g.add(w);
    this.tubeMat = fx.mat('beam', '#ffd23f').clone(); this.tubeMat.opacity = 0.2; this.tube = T(new THREE.Mesh(fx.beamGeo, this.tubeMat)); this.rims = [T(new THREE.Mesh(fx.ringGeo, fx.mat('ring', '#ffd23f'))), T(new THREE.Mesh(fx.ringGeo, fx.mat('ring', '#ffd23f')))];
    // what a watchman sees, on the floor. +Z is ahead
    this.coneGeo = new THREE.CircleGeometry(1, 18, -HP - 0.62, 1.24); this.coneGeo.rotateX(-HP); this.cones = [];
    for (let i = 0; i < 6; i++) { const c = new THREE.Mesh(this.coneGeo, fx.mat('disc', '#3ddc84')); c.renderOrder = 3; c.visible = false; g.add(c); this.cones.push(c); }
    this.css();
  }
  // compiled with the loading screen up, in the format the post chain draws in (as club.js does)
  warm() {
    const G = this.G, r = G.renderer, rt = G.post ? new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 }) : null, prev = r.getRenderTarget(), m = this.parts.mesa[0], root = G.interiors?.root, on = root?.visible;
    try { m.visible = true; r.setRenderTarget(rt); r.compile(this.group, G.camera, G.scene); if (root) { root.visible = true; r.compile(this.group, G.camera, G.scene); } } finally { m.visible = false; if (root) root.visible = on; r.setRenderTarget(prev); rt?.dispose(); }
  }
  /** Lends a prop: returns its mesh (move it freely). A second one of the same kind is a clone that is kept for the next time. */
  put(name, x = 0, y = 0, z = 0, h = 0) {
    const L = this.parts[name]; let m = L.find((q) => !q.visible); if (!m) { m = L[0].clone(); this.group.add(m); L.push(m); }
    m.visible = true; m.position.set(x, y, z); m.rotation.set(0, h, 0); m.scale.setScalar(1); return m;
  }
  clear() { for (const k in this.parts) for (const m of this.parts[k]) m.visible = false; this.win.visible = false; for (const c of this.cones) c.visible = false; this.sheet(null); this.pol?.remove(); this.pol = null; }
  window(p, on) { // p = { x, z, lo, hi, r }
    const w = this.win; if (!p) { w.visible = false; return; }
    const c = on === 2 ? '#3ddc84' : on ? '#ffd23f' : '#2de2e6', fx = this.M.fx; w.visible = true; w.position.set(p.x, 0, p.z);
    if (this.wc !== c) { this.wc = c; this.tubeMat.color.set(c); for (const q of this.rims) q.material = fx.mat('ring', c); }
    this.tube.position.y = p.lo; this.tube.scale.set(p.r, p.hi - p.lo, p.r); this.rims[0].position.y = p.lo; this.rims[1].position.y = p.hi; for (const q of this.rims) q.scale.setScalar(p.r * 1.03);
  }
  cone(i, p, h, r, col) { const c = this.cones[i]; if (!c) return; if (!p) { c.visible = false; return; } c.visible = true; c.position.set(p.x, (p.y || 0) + 0.035 + i * 0.002, p.z); c.rotation.y = h; c.scale.set(r, 1, r); if (c.userData.c !== col) { c.userData.c = col; c.material = this.M.fx.mat('disc', col); } }

  // PHOTOGRAPHS. The scene is drawn once more from the lens of the photographer, in the same pass as the game (so nothing compiles),
  // and copied from the canvas before the browser shows it. hide: objects that must not appear.
  snap(from, look, fov, caption, hide = []) {
    const G = this.G, cam = G.camera, r = G.renderer, W = 300, H = 220, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const p = cam.position.clone(), q = cam.quaternion.clone(), f = cam.fov, n = cam.near, vis = hide.filter((o) => o?.visible), out = [this.win, this.M.fx.root].filter((o) => o.visible); let ok = true;
    try {
      for (const o of [...vis, ...out]) o.visible = false; cam.position.copy(from); cam.lookAt(look); cam.fov = fov; cam.near = 0.5; cam.updateProjectionMatrix(); cam.updateMatrixWorld(true);
      if (G.post?.render) G.post.render(); else r.render(G.scene, cam);
      const s = r.domElement, k = Math.min(s.width / W, s.height / H), w = W * k, h = H * k; cv.getContext('2d').drawImage(s, (s.width - w) / 2, (s.height - h) / 2, w, h, 0, 0, W, H);
    } catch (e) { ok = false; console.warn('[foto]', e?.message || e); } finally { for (const o of [...vis, ...out]) o.visible = true; cam.position.copy(p); cam.quaternion.copy(q); cam.fov = f; cam.near = n; cam.updateProjectionMatrix(); cam.updateMatrixWorld(true); }
    G.audio?.play?.('shutter', { volume: 0.9 }); G.hud?.flash?.('#ffffff'); if (!ok) return null;
    return this.card(cv, caption, 2600);
  }
  css() {
    if (document.getElementById('sr-foto-css')) return; const s = document.createElement('style'); s.id = 'sr-foto-css';
    s.textContent = `.sr-foto{background:#fbf6ea;padding:9px 9px 8px;border-radius:3px;box-shadow:0 12px 34px #000a;color:#2b2118;font:600 16px/1.15 Barlow,"Barlow Condensed",Arial,sans-serif;text-align:center}.sr-foto canvas{display:block;width:100%;height:auto;margin-bottom:6px;background:#111}
body.sr-cielo #sr-game>*:not(#sr-sub):not(#sr-skip){visibility:hidden!important}body.sr-cielo #sr-fly{display:none!important}body.sr-cielo #touch{visibility:hidden}
#sr-pol{position:fixed;z-index:6;right:max(20px,env(safe-area-inset-right));top:max(15vh,66px);width:min(230px,26vw);transform:rotate(2.5deg);transition:transform .5s cubic-bezier(.2,1.4,.4,1),opacity .4s;pointer-events:none}#sr-pol.in{transform:translateX(120%) rotate(14deg);opacity:0}
#sr-album{position:fixed;z-index:6;left:50%;top:max(7vh,44px);transform:translateX(-50%);display:flex;flex-wrap:wrap;justify-content:center;gap:14px;width:min(1100px,92vw);pointer-events:none}#sr-album .sr-foto{width:min(190px,17vw);font-size:clamp(11px,1.25vw,15px)}
@media (max-height:430px){#sr-pol{width:min(170px,22vw);padding:6px;font-size:13px}}`; document.head.append(s);
  }
  card(cv, caption, ms = 0) {
    this.css(); this.pol?.remove(); const d = this.pol = document.createElement('div'); d.id = 'sr-pol'; d.className = 'sr-foto in'; const t = document.createElement('div'); t.textContent = caption; d.append(cv, t); document.body.append(d); void d.offsetWidth; d.classList.remove('in');
    if (ms) this.M._later2(ms / 1000, () => { if (this.pol === d) { d.classList.add('in'); this.pol = null; setTimeout(() => d.remove(), 500); } }); return { cv, caption };
  }
  sheet(list) { this.alb?.remove(); this.alb = null; if (!list?.length) return; this.css(); const a = this.alb = document.createElement('div'); a.id = 'sr-album'; list.forEach((q, i) => { if (!q) return; const d = document.createElement('div'); d.className = 'sr-foto'; d.style.transform = `rotate(${[-3, 2, -1.5, 3, -2][i % 5]}deg)`; const t = document.createElement('div'); t.textContent = q.caption; d.append(q.cv, t); a.append(d); }); document.body.append(a); }
}
const roofUnder = (W, x, z) => { const s = W.supportAt(x, z, 300, 1); return s ? s.y : 0; };
const daylight = (G, a = 6.8, b = 18.8, to = 10) => { const h = G.time.hour, r = G.missions.run; if (h > b || h < a) G.time.hour = to; if (r) r.clock = { rate: 0.3, to: Math.max(b, 18.8) }; };
const beside = (v, d = 3) => ({ x: v.position.x + Math.cos(v.heading) * d, z: v.position.z - Math.sin(v.heading) * d });

// ================================================================================================ shared: fire, smoke and what they sound like
const NOISE = 'float h2(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); } float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); } float fb(vec2 p){ return n2(p) * 0.55 + n2(p * 2.1 + 3.7) * 0.3 + n2(p * 4.3 + 9.1) * 0.15; }';
/** Flames (one draw for all of them) and layers of smoke for one room. Lent by G.story2.fire: set() places, update() every frame, clear(). */
export class Fuego {
  constructor(G, n = 56) {
    this.G = G; this.n = n; this.t = 0; this.list = []; const g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1.7); q.translate(0, 0.85, 0); g.index = q.index; g.setAttribute('position', q.attributes.position); g.setAttribute('uv', q.attributes.uv);
    this.aP = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage); this.aK = new THREE.InstancedBufferAttribute(new Float32Array(n * 2), 2).setUsage(THREE.DynamicDrawUsage); g.setAttribute('aP', this.aP); g.setAttribute('aK', this.aK); g.instanceCount = 0;
    this.fm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uT: { value: 0 } },
      vertexShader: 'attribute vec4 aP; attribute vec2 aK; varying vec2 vU; varying vec2 vK; void main(){ vU = uv; vK = aK; vec3 c = cameraPosition - aP.xyz; vec3 r = normalize(vec3(c.z, 0.0, -c.x) + 1e-5); vec3 p = aP.xyz + (r * position.x + vec3(0, position.y * (0.55 + 0.45 * aK.y), 0)) * aP.w; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }',
      fragmentShader: `varying vec2 vU, vK; uniform float uT; ${NOISE} void main(){ float n = fb(vec2(vU.x * 3.2 + vK.x * 7.0, vU.y * 2.3 - uT * (1.7 + 0.5 * fract(vK.x * 3.0)))); float x = abs(vU.x - 0.5 + (n - 0.5) * 0.55 * vU.y); float w = 0.44 * pow(1.0 - vU.y, 0.75) + 0.02; float f = smoothstep(w, w * 0.2, x) * smoothstep(0.95, 0.2, vU.y + (n - 0.5) * 0.95) * smoothstep(0.0, 0.07, vU.y) * smoothstep(0.5, 0.36, abs(vU.x - 0.5)); vec3 c = mix(vec3(1.0, 0.13, 0.015), vec3(1.0, 0.66, 0.2), clamp(f * f * (1.25 - vU.y), 0.0, 1.0)); gl_FragColor = vec4(c * f * vK.y * 1.7, 1.0); }` });
    this.flames = new THREE.Mesh(g, this.fm); this.flames.frustumCulled = false; this.flames.renderOrder = 6; this.flames.visible = false; G.scene.add(this.flames);
    this.sm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uT: this.fm.uniforms.uT, uK: { value: 0 }, uC: { value: new THREE.Color('#17120f') }, uG: { value: 0.35 } },
      vertexShader: 'varying vec3 vP; varying vec2 vU; void main(){ vU = uv; vec4 w = modelMatrix * vec4(position, 1.0); vP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: `varying vec3 vP; varying vec2 vU; uniform float uT, uK, uG; uniform vec3 uC; ${NOISE} void main(){ float n = fb(vP.xz * 0.55 + vec2(uT * 0.16, vP.y * 1.7 - uT * 0.09)); float a = uK * smoothstep(0.16, 0.74, n + 0.22 * uK) * smoothstep(0.35, 1.7, distance(vP, cameraPosition)); vec2 e = smoothstep(0.0, 0.05, vU) * smoothstep(1.0, 0.95, vU); gl_FragColor = vec4(uC + vec3(0.5, 0.16, 0.04) * uG * n * n, a * e.x * e.y * 0.62); }` });
    this.layers = []; this.kS = 0;
  }
  /** list: [{ x, y, z, s (metres), k (0..1) }]; the array is read every frame, so a job may move and feed the flames in place. */
  set(list) { this.list = list; const A = this.aK.array; for (let i = 0; i < this.n; i++) A[i * 2] = (i * 0.618) % 1; this.flames.visible = list.length > 0; }
  /** Smoke under a ceiling: rect in world metres, y0 lowest layer, y1 the highest. */
  smoke(x0, x1, z0, z1, y0, y1, n = 6) {
    this.noSmoke(); const g = this.sg = new THREE.PlaneGeometry(x1 - x0, z1 - z0); g.rotateX(-HP); for (let i = 0; i < n; i++) { const m = new THREE.Mesh(g, this.sm); m.position.set((x0 + x1) / 2, lerp(y0, y1, n > 1 ? i / (n - 1) : 0), (z0 + z1) / 2); m.userData.y = m.position.y; m.renderOrder = 7; m.frustumCulled = false; this.G.scene.add(m); this.layers.push(m); }
  }
  noSmoke() { for (const m of this.layers) m.removeFromParent(); this.layers.length = 0; this.sg?.dispose(); this.sg = null; }
  level(k, down = 0) { this.sm.uniforms.uK.value = k; for (const m of this.layers) { m.position.y = m.userData.y - down; m.visible = k > 0.02; } }
  update(dt) {
    if (!this.flames.visible && !this.layers.length) return; this.t += dt; this.fm.uniforms.uT.value = this.t; const L = this.list, n = Math.min(this.n, L.length), P = this.aP.array, K = this.aK.array; let k = 0;
    for (let i = 0; i < n; i++) { const q = L[i]; if (q.k <= 0.02) continue; const a = k * 4; P[a] = q.x; P[a + 1] = q.y; P[a + 2] = q.z; P[a + 3] = q.s; K[k * 2 + 1] = q.k * (0.9 + 0.1 * Math.sin(this.t * 11 + i * 2.4)); k++; }
    this.flames.geometry.instanceCount = k; this.aP.needsUpdate = this.aK.needsUpdate = true;
  }
  clear() { this.list = []; this.flames.visible = false; this.flames.geometry.instanceCount = 0; this.noSmoke(); this.hush(); }
  // a bed of fire for the ears: a roar and its crackle. level 0..1, at = { x, y, z } or null = all round him
  roar(level, at = null, ref = 5, max = 90) {
    const A = this.G.audio, c = A?.ctx; if (!c || !A._loopNoise) return; let o = this.snd; if (!o) { if (level <= 0) return; o = this.snd = { g: c.createGain(), lp: c.createBiquadFilter() }; o.g.gain.value = 0; o.lp.type = 'lowpass'; o.lp.frequency.value = 900; const a = A._loopNoise('brown', 0.9), b = A._loopNoise('crackle', 0.7), cg = c.createGain(); cg.gain.value = 0.9; a.connect(o.lp); o.lp.connect(o.g); b.connect(cg); cg.connect(o.g); o.g.connect(A.outBus || A.engineBus); o.src = [a, b]; }
    const S = at && A._spatial ? A._spatial(at.x, at.y ?? 1, at.z, ref, max) : null, t = c.currentTime; o.g.gain.setTargetAtTime(level * (S ? S.gain : 1), t, 0.15); o.lp.frequency.setTargetAtTime(420 + 900 * level, t, 0.2);
  }
  hush() { const o = this.snd; this.snd = null; if (!o) return; const t = this.G.audio.ctx.currentTime; o.g.gain.setTargetAtTime(0, t, 0.15); for (const s of o.src) s.stop(t + 0.9); }
}

// ================================================================================================ shared: the island
/** Height of the ground (the island has hills). */
/** Whoever gives this job plays a part in it: the one who waits at the marker goes away until the function returned is called. */
export const aparte = (M, key) => { const s = M.places['m_' + key], was = s?.space; if (s) s.space = 'aparte'; return () => { if (s) s.space = was; }; };
export const ground = (G, x, z) => { const W = G.world, y = W.terrainHeight && !W.isWater?.(x, z) ? W.terrainHeight(x, z) : 0; return Number.isFinite(y) && y > 0 ? y : 0; };
/** Places of the island whichever way it is built: camp (site for motorhomes), faro, casa (the keeper's), bend (last one before the light), road. */
/** The way up to the last bend from a point of the city, by the road of the bends, on the right-hand lane. Same points as streets(). */
export const subida = (G, a, lane) => { const I = isla(G), n = I.bend.i, C = I.via ? I.road.slice(I.road.findIndex((p) => hyp(p.x - I.via.x, p.z - I.via.z) < 16) + 1, n + 1) : null; if (!C?.length) return streets(G, a, { x: I.bend.x, z: I.bend.z }, lane); const L = streets(G, a, I.via, lane); L.pop(); C.forEach((p, i) => { const q = C[Math.min(i + 1, C.length - 1)], o = C[Math.max(0, i - 1)], d = hyp(q.x - o.x, q.z - o.z) || 1; L.push({ x: p.x - (q.z - o.z) / d * lane, z: p.z + (q.x - o.x) / d * lane, v: p.v }); }); return L; };
const ISLAS = new WeakMap();
export const isla = (G) => {
  const W = G.world, P = W.places, L = W.lightTop || CAYO.light; let r = ISLAS.get(W); if (r) return r;
  const faro = P.faro || { x: L.x - 8, z: L.z + 9 }, plot = P.camping?.pitches?.[3], camp = plot ? { x: plot.x + 1.9, z: plot.z + 0.8 } : P.camping || M0(G, 748, 432), casa = P.casaJulian || { x: L.x - 10, z: L.z + 12 }, C = W.curva?.points, in0 = { x: C ? 704 : CAYO.rect[0] + 4, z: CAYO.bridgeZ }; let bend = null, best = 60, ox = 0, oz = 0;
  const road = C ? [...streets(G, in0, C[0], 0, 12), ...C.slice(1).map((p) => ({ x: p.x, z: p.z, v: 40 }))] : streets(G, in0, faro, 0, 12), turn = (i) => { const a = road[i - 1], b = road[i], c = road[i + 1]; return wrapAngle(Math.atan2(c.x - b.x, c.z - b.z) - Math.atan2(b.x - a.x, b.z - a.z)); };
  if (C) for (let i = 1; i < road.length - 1; i++) road[i].v = lerp(40, 11, clamp(Math.abs(turn(i)) / 1.1, 0, 1));
  // the last bend: with a cliff, the one whose edge is nearest beyond it with nothing in between and the sea below; without, the last corner before the lighthouse
  if (C) for (let i = road.length - 2; i > road.length - 12 && i > 1; i--) { const b = road[i], t = turn(i); if (Math.abs(t) < 0.08 || hyp(b.x - faro.x, b.z - faro.z) < 22) continue; const h = Math.atan2(road[i + 1].x - road[i - 1].x, road[i + 1].z - road[i - 1].z), s = t > 0 ? -1 : 1, x = Math.cos(h) * s, z = -Math.sin(h) * s, d = filo(G, b, x, z), far = d + 15, sheer = d < 60 && (W.isWater(b.x + x * far, b.z + z * far) || ground(G, b.x + x * far, b.z + z * far) < ground(G, b.x, b.z) - 16); if (d + (sheer ? 0 : 30) < best) { best = d + (sheer ? 0 : 30); bend = i; ox = x; oz = z; } }
  if (!bend) { for (let i = road.length - 2; i > 1 && !bend; i--) if (road[i].v < 30 && hyp(road[i].x - faro.x, road[i].z - faro.z) > 22) bend = i; bend ||= Math.max(1, road.length - 4); const h = Math.atan2(road[bend].x - road[Math.max(0, bend - 2)].x, road[bend].z - road[Math.max(0, bend - 2)].z), s = turn(bend) > 0 ? -1 : 1; ox = Math.cos(h) * s; oz = -Math.sin(h) * s; }
  const b = road[bend], a = road[Math.max(0, bend - 2)]; r = { faro, camp, casa, light: L, road, via: C ? W.curva.start : null, bend: { x: b.x, z: b.z, h: Math.atan2(b.x - a.x, b.z - a.z), i: bend, ox, oz, d: filo(G, b, ox, oz) } }; ISLAS.set(W, r); return r; // ox, oz: the side of the road that looks outwards, d: metres to the edge
};
/** Metres from p, going (x, z), to where the ground falls away or the water begins. 99 = something stands in the way. */
const filo = (G, p, x, z) => { const W = G.world, y0 = ground(G, p.x, p.z); for (let d = 6; d < 46; d += 0.5) { const a = p.x + x * d, c = p.z + z * d, a1 = a + x * 2.4, c1 = c + z * 2.4; if (W.isWater(a1, c1) || ground(G, a1, c1) < ground(G, a, c) - 1.7 || ground(G, a1, c1) < y0 - 4) return d; if (!G.missions._free(a, c, 1.1)) return 99; } return 99; };
const M0 = (G, x, z) => G.missions._findSpot(x, z, (a, b) => !G.world.isRoad(a, b) && !G.world.isWater(a, b) && G.missions._free(a, b, 3.2), 40);

// ================================================================================================ shared: rooms built for one job
const TEX = {}, speck = (c, w, h, n, cols, r = 1.6) => { for (let i = 0; i < n; i++) { c.fillStyle = cols[i % cols.length]; const q = Math.random() * r + 0.4; c.fillRect(Math.random() * w, Math.random() * h, q, q); } };
const stain = (c, x, y, r, col) => { for (const [ox, oy] of [[0, 0], [512, 0], [-512, 0], [0, 512], [0, -512]]) { const g = c.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r); g.addColorStop(0, col); g.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = g; c.fillRect(0, 0, 512, 512); } };
const PAINT = { // 4 x 4 metres each
  hormigon(c) { c.fillStyle = '#8b8a85'; c.fillRect(0, 0, 512, 512); speck(c, 512, 512, 5200, ['#7d7c77', '#989791', '#84837e', '#74736e']); for (let i = 0; i < 9; i++) stain(c, Math.random() * 512, Math.random() * 512, 40 + Math.random() * 90, `rgba(${i % 3 ? '30,26,22' : '170,166,158'},${0.1 + Math.random() * 0.14})`); c.strokeStyle = 'rgba(40,38,34,.55)'; c.lineWidth = 2; c.strokeRect(0, 0, 512, 512); },
  aceite(c) { PAINT.hormigon(c); c.fillStyle = 'rgba(92,70,48,.34)'; c.fillRect(0, 0, 512, 512); for (let i = 0; i < 7; i++) stain(c, Math.random() * 512, Math.random() * 512, 26 + Math.random() * 60, 'rgba(14,11,9,.62)'); c.strokeStyle = 'rgba(22,18,14,.35)'; c.lineWidth = 9; c.beginPath(); c.moveTo(0, 150); c.bezierCurveTo(170, 130, 330, 190, 512, 150); c.stroke(); },
  epoxi(c) { c.fillStyle = '#b9bfc5'; c.fillRect(0, 0, 512, 512); speck(c, 512, 512, 3600, ['#c6ccd1', '#adb3b9', '#a2a9b0', '#d3d8dc'], 2.2); c.strokeStyle = 'rgba(80,88,96,.35)'; c.lineWidth = 2; c.strokeRect(0, 0, 512, 512); },
  ladrillo(c) { c.fillStyle = '#9c8f80'; c.fillRect(0, 0, 512, 512); for (let j = 0; j < 32; j++) for (let i = -1; i < 9; i++) { const v = Math.random(); c.fillStyle = `hsl(${14 + v * 8},${34 + v * 12}%,${34 + v * 13}%)`; c.fillRect(i * 64 + (j & 1) * 32 + 1.5, j * 16 + 1.5, 61, 13); } c.fillStyle = 'rgba(236,226,206,.9)'; c.fillRect(0, 0, 512, 330); speck(c, 512, 330, 1500, ['#e2d8c2', '#f2ead9', '#d6cbb4'], 2.4); for (let i = 0; i < 6; i++) stain(c, Math.random() * 512, 330 * Math.random(), 60, 'rgba(120,96,66,.16)'); c.fillStyle = '#3f6a63'; c.fillRect(0, 330, 512, 9); },
  acustico(c) { c.fillStyle = '#3a4149'; c.fillRect(0, 0, 512, 512); for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) { const x = i * 64, y = j * 64; if ((i + j) & 1) for (let k = 0; k < 4; k++) { const g = c.createLinearGradient(x + k * 16, 0, x + k * 16 + 16, 0); g.addColorStop(0, '#2b3138'); g.addColorStop(0.5, '#59626c'); g.addColorStop(1, '#272c33'); c.fillStyle = g; c.fillRect(x + k * 16, y, 16, 62); } else for (let k = 0; k < 4; k++) { const g = c.createLinearGradient(0, y + k * 16, 0, y + k * 16 + 16); g.addColorStop(0, '#515a64'); g.addColorStop(0.5, '#363d45'); g.addColorStop(1, '#23282e'); c.fillStyle = g; c.fillRect(x, y + k * 16, 62, 16); } } },
  techo(c) { c.fillStyle = '#5d5a55'; c.fillRect(0, 0, 512, 512); for (let i = 0; i < 16; i++) { const g = c.createLinearGradient(i * 32, 0, i * 32 + 32, 0); g.addColorStop(0, '#4a4743'); g.addColorStop(0.5, '#77736c'); g.addColorStop(1, '#4a4743'); c.fillStyle = g; c.fillRect(i * 32, 0, 32, 512); } },
};
const skin = (k, rough = 0.85) => TEX[k] || (TEX[k] = new THREE.MeshStandardMaterial({ map: canvasTexture(512, 512, PAINT[k], { repeat: true }), roughness: rough, metalness: 0 }));
const quad = (mat, w, h, x, y, z, rx, ry) => { const g = new THREE.PlaneGeometry(w, h), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w / 4, uv.getY(i) * h / 4); const m = new THREE.Mesh(g, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, 0); m.receiveShadow = true; return m; };
/** A street door that leads to a room of ours: `base` lends the place, `id` names the room (its kind is registered with I.registerKind). */
export const portal = (G, id, base, name) => { const d = G.world.doorById(base) || G.world.doors[0]; return { ...d, id, kind: id, name, floors: undefined, floor: undefined, space: undefined, street: undefined, hours: null, at: undefined, bay: undefined }; };
/** Builder of a room: o = { w, d, h, floor, wall, ceil (names of PAINT), parts(add, col) with the furniture in the format of the props, glow: the same but
 *  shining, lamps, light, make?(group, room) for what moves. */
export const sala = (G, o) => () => {
  const g = new THREE.Group(), { w, d, h } = o, cols = [], L = [], B = [], K = G.story2.kit;
  g.add(quad(skin(o.floor, 0.55), w, d, 0, 0, d / 2, -HP, 0), quad(skin(o.ceil || 'techo'), w, d, 0, h, d / 2, HP, 0), quad(skin(o.wall), w, h, 0, h / 2, 0, 0, 0), quad(skin(o.wall), w, h, 0, h / 2, d, 0, PI), quad(skin(o.wall), d, h, -w / 2, h / 2, d / 2, 0, HP), quad(skin(o.wall), d, h, w / 2, h / 2, d / 2, 0, -HP));
  o.parts((...q) => L.push(q), (x0, x1, z0, z1, hh = 1, walk = false) => cols.push({ x0, x1, z0, z1, h: hh, walk })); o.glow?.((...q) => B.push(q));
  const m = new THREE.Mesh(tint(L), K.mat); m.castShadow = m.receiveShadow = true; g.add(m); let bm = null; if (B.length) { bm = new THREE.Mesh(tint(B), K.glowMat || (K.glowMat = new THREE.MeshBasicMaterial({ vertexColors: true }))); g.add(bm); }
  const room = { group: g, size: [w, d, h], colliders: cols, uses: [], people: [], lamps: o.lamps, light: { ...o.light }, plan: [], arrive: o.arrive || [0, 1.4, 0], dispose: () => { for (const c of g.children) if (c.geometry && !c.userData.keep) c.geometry.dispose(); room.end?.(); } };
  o.make?.(g, room); return room;
};


/** Where a big vehicle can stop next to a place: the nearest point of a street. */
export const roadside = (G, p) => { let b = null, bd = 1e9; for (const r of G.world.roads) { const dx = r.bx - r.ax, dz = r.bz - r.az, L = dx * dx + dz * dz || 1, k = clamp(((p.x - r.ax) * dx + (p.z - r.az) * dz) / L, 0, 1), x = r.ax + dx * k, z = r.az + dz * k, d = hyp(x - p.x, z - p.z); if (d < bd) { bd = d; b = { x, z }; } } return b || { x: p.x, z: p.z }; };

/** The engine that makes no noise, for whenever engines.js has nothing better. Crank along z, origin at the crank. */
export const candelaParts = () => { const L = [[box(0.36, 0.34, 0.84), '#8b9198', [0, 0.1, 0]], [box(0.3, 0.2, 0.82), '#c3ccd6', [0.02, 0.37, 0], [0, 0, 0.12]], [box(0.26, 0.09, 0.78), '#b0174f', [0.04, 0.5, 0], [0, 0, 0.12]], [box(0.3, 0.16, 0.7), '#3b3f45', [0, -0.15, 0]], [cyl(0.13, 0.13, 0.05, 20), '#55595f', [0, 0, 0.46], [HP, 0, 0]], [cyl(0.06, 0.06, 0.05, 14), '#c3ccd6', [0.17, 0.26, 0.46], [HP, 0, 0]], [cyl(0.17, 0.17, 0.05, 22), '#6d757e', [0, 0, -0.45], [HP, 0, 0]], [cyl(0.055, 0.055, 0.8, 10), '#c3ccd6', [-0.36, 0.36, 0], [HP, 0, 0]], [cyl(0.05, 0.05, 0.75, 10), '#a9743f', [0.36, 0.12, 0], [HP, 0, 0]]]; for (let i = 0; i < 4; i++) { const z = -0.3 + i * 0.2; L.push([cyl(0.026, 0.026, 0.24, 8), '#c3ccd6', [-0.24, 0.36, z], [0, 0, HP - 0.1]], [cyl(0.024, 0.024, 0.24, 8), '#b5763a', [0.27, 0.24, z], [0, 0, 0.9]], [cyl(0.02, 0.02, 0.06, 8), '#17181b', [0.05, 0.56, z]]); } return L; };
/** Daniel stays where he is told, whatever keys he presses: s = { x, y, z, heading }. */
export const pin = (G, s, pose) => { const P = G.player; P.position.set(s.x, s.y, s.z); P.velocity.set(0, 0, 0); P.heading = s.heading; if (P.setPose && P.pose?.id !== pose) P.setPose(pose || null, { hold: true, prop: null }); };






// ================================================================================================ Correo nocturno
const RADAR = 40;                                                             // metres: above this the airport sees him
const FLARES = [{ x: 528, z: 250 }, { x: 540, z: 70 }, { x: 528, z: -110 }];  // the boathouse is at z 10
// a crate under its little parachute: same numbers for the fall and for the mark that shows where it would fall now
const drift = (c, dt) => { const k = Math.exp(-0.55 * dt); c.vx *= k; c.vz *= k; c.vy = Math.max(-8.5, c.vy - 9.8 * dt); c.x += c.vx * dt; c.z += c.vz * dt; c.y += c.vy * dt; };

function carga(M, run) {
  const G = M.G, A = G.aircraft, N = G.npcs, K = G.story2.kit, W = G.world, talk = new Chatter(M, 9), R = AIRPORT.runway, boat = M.boat;
  let stage = '', t = 0, plane = null, baldo = null, tito = null, done = run.from?.data.done?.slice() || [false, false, false], left = run.from?.data.left ?? 5, radar = 0, off = 0, hold = 0, load = 0, bx = 470, bz = 10, bh = HP, wait = 0, spark = 0, queue = [], lit = [], gone = 0;
  const go = (s) => { stage = run.stage = s; t = 0; }, falls = [], sim = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 };
  const flares = () => { for (const m of lit) m.visible = false; lit = FLARES.map((f, i) => (done[i] ? null : K.put('bengala', f.x, -0.25, f.z))).filter(Boolean); };
  const crew = (x, z, h) => { for (const p of [baldo, tito]) M._drop(p); baldo = M._spawnPed(x, z, { arch: 'elder', look: look(G, 'baldo'), heading: h, idle: 'wave' }); tito = M._spawnPed(x + 1.6, z + 0.5, { arch: 'worker', look: look(G, 'tito'), heading: h, idle: 'armsCrossed' }); };
  const runway = () => { for (const m of lit) m.visible = false; lit = []; for (let i = 0; i < 6; i++) for (const s of [-1, 1]) lit.push(K.put('bengala', 330 - i * 62, 0, R.z + s * 13)); };
  const drop = () => {
    if (load > 0 || left <= 0) return; load = 1.2; left--; const v = plane, c = { x: v.position.x, y: v.y - 0.6, z: v.position.z, vx: v.velocity.x, vy: Math.min(0, v.vy) - 1, vz: v.velocity.z, t: 0 }; c.box = K.put('caja', c.x, c.y, c.z, v.heading); c.top = K.put('tela', c.x, c.y + 0.6, c.z, 0); c.top.scale.setScalar(0.1); falls.push(c); G.audio?.play?.('chute', { volume: 0.8 });
  };
  const splash = (c) => {
    c.top.visible = false; c.box.position.y = -0.35; c.box.rotation.z = 0.12; G.combat?._splash?.(new THREE.Vector3(c.x, 0, c.z), 1.4); M.burst.emit(c.x, 0.3, c.z, 40, '#e8fbff', 6, 5); G.audio?.play?.('splash', { position: { x: c.x, y: 0, z: c.z }, volume: 1 });
    let b = -1, bd = 1e9; FLARES.forEach((f, i) => { const d = hyp(f.x - c.x, f.z - c.z); if (!done[i] && d < bd) { bd = d; b = i; } }); const need = done.filter((q) => !q).length;
    if (b >= 0 && bd < 32) {
      done[b] = true; const n = 3 - need + 1; flares(); queue.push(c); G.audio?.play?.('checkpoint'); M.burst.emit(c.x, 2, c.z, 40, '#ffd23f', 9, 6); G.hud?.notify?.(`${bd < 12 ? '¡En la bengala!' : 'Entregada'} {${n}/3} · a ${Math.round(bd)} m`, 2600);
      M._say([['Pons', bd < 12 ? ['¡Me ha salpicado la báscula! Treinta y dos kilos justos.', '¡Otra en su sitio! ¿Le pongo algo más?', 'La tercera. Fresca es. Legal, hasta el jueves.'][n - 1] : ['La veo. Voy. Despacito, que la barcaza se llama como se llama.', 'Esta pesa dos kilos de menos. No pregunto.', 'Tres de tres. Una venía mojada: se la cobro como marisco.'][n - 1]]]);
      if (n < 3) M._checkpoint(n === 1 ? 'Una entregada' : 'Dos entregadas', { done: done.slice(), left });
    } else { G.audio?.play?.('fail', { volume: 0.4 }); M._say([['Pons', pick(['Esa se la quedan los calamares. No dan recibo.', '¡Lejos! ¡Yo voy, pero cobro por metro!', 'Ha caído en el mar de al lado. ¿Era la frágil?'])]]); if (left < done.filter((q) => !q).length) gone = 1.6; }
  };
  // the high-wing plane has no use for the horn button on a touch screen: it is lent to the crates while there are any
  let lent = 0; const button = (on) => { const e = document.querySelector('#touch [data-act=horn]'); if (!e || !on && !lent) return; lent = on ? 1 : 0; e.style.display = on ? '' : 'none'; const w = e.querySelector('span'); if (w) w.textContent = on ? 'CAJA' : 'CLAXON'; };
  const boatStep = (dt) => { // Pons goes for each crate, one sandwich late
    if (hyp(bx - G.player.position.x, bz - G.player.position.z) > 900) return; const c = queue[0]; let tx = 486, tz = 10; if (c) { if (!c.w) { c.w = 1; wait = 3; } if ((wait -= dt) > 0) { tx = bx; tz = bz; } else { tx = c.x; tz = c.z; } }
    const dx = tx - bx, dz = tz - bz, d = hyp(dx, dz); if (d > 2.5) { bh += wrapAngle(Math.atan2(dx, dz) - bh) * Math.min(1, dt * 1.8); const s = Math.min(15, d * 0.6 + 2); bx += Math.sin(bh) * s * dt; bz += Math.cos(bh) * s * dt; } else if (c && wait <= 0) { c.box.visible = false; queue.shift(); G.audio?.play?.('pickup', { volume: 0.6 }); }
    boat.visible = true; boat.position.set(bx, -0.45 + Math.sin(run.t * 2) * 0.07, bz); boat.rotation.set(d > 6 ? -0.07 : 0, bh, Math.sin(run.t * 1.3) * 0.04);
  };
  const fly = (x, y, z, h, sp) => { const v = M._spawnVeh('avioneta', x, z, h, { y, heading: h, livery: 0 }); if (!v) return null; A.launch(v, { speed: sp }); M._board(v); G.cameraRig?.snapBehind?.(); return v; };
  return {
    guests: { Berta: () => ({ arch: 'worker', look: look(G, 'tito'), idle: 'armsCrossed' }) },
    intro: [
      ['Prat', 'Cinco cajas de recambios. En la aduana llevan un mes mirándolas. Ellas ya empiezan a mirarlos a ellos.'],
      ['Berta', 'Tres están vendidas. Las otras dos, por si tu puntería.'],
      ['Daniel', '¿Cuáles son cuáles?'],
      ['Berta', 'Las marqué a lápiz. Con estas manos.'],
      ['Prat', 'Pegado a la costa y por debajo de cuarenta metros. Por encima, la torre le ve. Y la torre se aburre mucho.'],
      ['Prat', 'Pons espera en La Paciencia con tres bengalas. Una caja en cada una. Y no me moje usted a la señorita.'],
    ],
    start() {
      run.quiet = true; G.time.hour = 23.2; run.clock = { rate: 0.15 }; const cp = run.from?.name; run.data.shots = 0;
      if (cp === 'La vuelta') { plane = fly(560, 34, 330, 0.1, 42); runway(); crew(110, 978, 0); go('vuelta'); return; }
      if (cp) { const f = FLARES[0], n = done.findIndex((q) => !q); plane = fly(f.x + 10, 28, FLARES[n].z + 520, PI, 42); flares(); go('entrega'); return; }
      M._fadeTo(() => { plane = M._aircraftAt('P1', 'avioneta'); if (!plane) return; plane.position.set(-300, 0, R.z); plane.heading = HP; plane.fs.h = HP; A._quat?.(plane); plane.y = 0; M._goto({ x: -298, z: R.z - 5.5, y: 0, heading: 0 }); crew(-292, R.z - 8, PI); flares(); }, { hour: 23.2, title: 'CORREO NOCTURNO', sub: 'Luces apagadas y tripulación despierta. Más o menos', then: () => { go('sube'); M._say([['Berta', 'Cargada y sin luces. Si preguntan, es una cortacésped.']]); } });
    },
    update(dt) {
      t += dt; talk.tick(dt); if (!stage || stage === 'fin') return; const P = G.player, v = plane; load = Math.max(0, load - dt);
      if (!M._vehOk(v)) { M._failStory(v?.sinking || W.isWater(v?.position.x, v?.position.z) ? 'La Garza 2 ha aprendido a nadar. Mal' : 'El correo ha llegado todo junto y al mismo sitio'); return; }
      const a = v.air, inn = M._playerIn(v), p = v.position; boatStep(dt);
      for (let i = falls.length - 1; i >= 0; i--) { const c = falls[i]; c.t += dt; drift(c, dt); c.box.position.set(c.x, c.y, c.z); c.top.position.set(c.x, c.y + 0.6, c.z); c.top.scale.setScalar(clamp(c.t * 1.6, 0.1, 1)); const sea = W.isWater(c.x, c.z), g = sea ? 0 : roofUnder(W, c.x, c.z); if (c.y <= g) { falls.splice(i, 1); c.y = g; splash(c); } }
      if (gone > 0 && (gone -= dt) <= 0) { M._failStory('No quedan cajas para tantas bengalas. Pons ya ha guardado la báscula'); return; }
      if (!inn) {
        if (stage !== 'sube') { off += dt; if (!a.onGround || off > 25) { M._failStory('Has saltado del correo. El sello no cubre eso'); return; } }
        M.objective = 'Sube a la {Garza 2}'; M.target = p; M._goldTarget = v; M._hideCps(); return;
      }
      M._goldTarget = null; off = 0;
      const near = p.x > -480 && p.x < 480 && p.z > 760, y = v.y; // the tower
      if (!a.onGround && y > RADAR && stage !== 'sube') { radar = Math.min(1, radar + dt * clamp(0.07 + (y - RADAR) / 40 * 0.16, 0, 0.4)); if (y > RADAR + 3) talk.say('radar', 'Torre', ['Eh... veo un puntito. ¿Alguien ha pedido un puntito?', 'Puntito sin identificar, ¿es usted una gaviota?', 'Voy a despertar a mi jefe. Si sigue ahí, lo despierto.', 'Última oportunidad, gaviota.'], 7); } else radar = Math.max(0, radar - dt * 0.09);
      if (radar >= 1) { M._failStory('La torre ha visto una gaviota con matrícula y ha llamado a la policía'); return; }
      const alt = `${Math.round(y)}/${RADAR} m` + (radar > 0.02 ? ` · Radar ${M._bar(radar, 5)}` : '');
      if (stage === 'sube') {
        M.objective = 'Despega hacia el {mar} sin luces'; M.target = { x: 440, z: R.z };
        if (!a.onGround && a.agl > 6) { go('entrega'); M._checkpoint('En el aire', { done, left }); M._sayNow([['Prat', `Bien. A la izquierda sobre el agua, y no suba usted de ${RADAR}. Las cajas se sueltan con {${M._k('caja')}}.`], ['Pons', 'Aquí La Paciencia. Tres bengalas encendidas y hielo para dos horas. Cuando guste.']]); G.hud?.help?.(`[${M._k('caja')}] suelta una caja. El {círculo rosa} es donde caería ahora mismo`, 9000); }
      } else if (stage === 'entrega') {
        if (!lent || t % 1 < dt) button(true); if (G.input?.action?.('horn')) drop();
        let b = -1, bd = 1e9; const fx = Math.sin(v.heading), fz = Math.cos(v.heading); FLARES.forEach((f, i) => { if (done[i]) return; const dx = f.x - p.x, dz = f.z - p.z, d = hyp(dx, dz) + (dx * fx + dz * fz < -20 ? 400 : 0); if (d < bd) { bd = d; b = i; } });
        const f = FLARES[b]; if (f) {
          M.target = f; M._cp(0, f.x, f.z, '#ff3048', 12, 0.2);
          Object.assign(sim, { x: p.x, y: y - 0.6, z: p.z, vx: v.velocity.x, vy: Math.min(0, v.vy) - 1, vz: v.velocity.z }); for (let i = 0; i < 120 && sim.y > 0; i++) drift(sim, 0.066); const d = hyp(sim.x - f.x, sim.z - f.z), on = d < 14; M._cp(1, sim.x, sim.z, on ? '#3ddc84' : '#ff3d8b', 5, 0.3);
          M.objective = (on ? `¡AHORA! Suelta con {${M._k('caja')}}` : `{Bengala} ${done.filter(Boolean).length + 1}/3 · Cajas ${left}`) + ` · ${alt}`;
          if ((spark -= dt) <= 0) { spark = 0.12; for (const [i, q] of FLARES.entries()) if (!done[i]) M.burst.emit(q.x, 1.1, q.z, 3, '#ff6a3d', 2.2, 5); }
          if (bd < 240 && bd > 60) talk.say('cerca', 'Pons', ['¡Le oigo! ¡O es el compresor del hielo!', '¡A su derecha hay agua! ¡A la izquierda, también!'], 16);
        }
        if (y < 7 && !a.onGround && W.isWater(p.x, p.z)) talk.say('bajo', 'Prat', ['¡Que le moja usted los pies a la señorita!', '¡Eso que oye es espuma! ¡Arriba!'], 7);
        if (done.every(Boolean) && !falls.length) { M._hideCps(); button(false); go('vuelta'); M._checkpoint('La vuelta', { done, left }); runway(); crew(110, 978, 0); M._sayNow([['Pons', 'Las tres a bordo, y bien pesadas. Si un día quiere trabajar, yo pago en lubina.'], ['Prat', 'A casa, hijo. Berta ha marcado con bengalas el trozo de pista que la torre no mira. Entre por el mar.']]); }
      } else if (stage === 'vuelta') {
        const on = p.x > R.x0 - 10 && p.x < R.x1 + 14 && Math.abs(p.z - R.z) < R.width / 2 + 6, lined = p.x > 420 && Math.abs(p.z - R.z) < 60;
        const q = lined || on ? { x: 300, z: R.z, y: 0 } : { x: 760, z: R.z - 10, y: 32, h: -HP }; M.target = a.onGround && on ? { x: p.x - 60, z: R.z } : q; if (q.y) M._ring(0, q, { r: 20, color: '#ffd23f' }); else M._hideRings();
        M.objective = a.onGround ? (on ? '{Frena} hasta parar' : 'Eso no es la {pista}. Vuelve al asfalto') : lined ? `Aterriza: {bengalas} · ${alt}` : `Entra por el {mar} · ${alt}`;
        if (near && !a.onGround && y < 30) radar = Math.max(0, radar - dt * 0.2);
        hold = a.onGround && on && a.airspeed < 1.4 ? hold + dt : 0;
        if (hold > 0.7) {
          go('fin'); M.objective = ''; M.target = null; M._hideRings();
          M._fadeTo(() => { P.exitVehicle?.(true); const q2 = beside(v, 5), z = q2.z; M._goto({ x: q2.x, z, y: 0, heading: v.heading + HP }); const b2 = beside(v, 7.4); crew(b2.x, b2.z, 0); for (const c of [baldo, tito]) if (c) { N.faceTo(c, q2.x, q2.z); M._pose(c, 'chat'); } boat.visible = false; }, {
            then: () => M._scene([
              ['Berta', 'Pons ya está en alta mar. Dice que el peso, conforme.'],
              ['Daniel', left ? `Me ha sobrado carga. ${left === 1 ? 'Una caja' : 'Dos cajas'}.` : 'No me ha sobrado ni una.'],
              ['Prat', left ? 'Quédesela. Lo que vuelve volando trae suerte. O trae multa.' : 'Mejor. Lo que sobra en un avión siempre es una pieza.'],
              ['Daniel', 'Un mes en la aduana y diez minutos en el aire.'],
              ['Prat', 'Y ni una firma, hijo. Así era antes la aviación.'],
            ], () => { const bonus = left * 400; M._passStory(run.def.reward + bonus, [], `Correo nocturno · +${formatMoney(run.def.reward + bonus)}${left ? ' · Buena puntería' : ''}`); }, { Prat: baldo, Berta: tito }),
          });
        }
      }
    },
    cleanup() { button(false); if (G.player.vehicle !== plane || !plane) { const e = document.querySelector('#touch [data-act=horn]'); if (e) e.style.display = ''; } boat.visible = false; for (const c of falls) c.box.visible = c.top.visible = false; K.clear(); if (plane && !plane.removed) plane.missionCar = false; },
  };
}



// ================================================================================================ extra · Escuela de vuelo
// rings { x, y, z }; their heading comes from the path. gold / silver / bronze in seconds
const LESSONS = [
  { id: 'v1', name: 'Vuelta al gallinero', type: 'avioneta', r: 15, sp: 44, at: [100, 45, 1000, HP], sub: 'Garza 2 · un circuito tranquilo alrededor del aeropuerto', pts: [[470, 50, 1000], [816, 68, 918], [828, 82, 638], [500, 90, 540], [120, 90, 540], [-260, 84, 540], [-580, 74, 548], [-815, 62, 770], [-610, 52, 1000], [-200, 46, 1000]] },
  { id: 'v2', name: 'Peinar la playa', type: 'avioneta', r: 14, sp: 46, at: [478, 46, 930, PI], sub: 'Garza 2 · rasante por la orilla. Salude a los bañistas', pts: [[475, 34, 700], [482, 26, 530], [472, 22, 360], [486, 26, 200], [500, 38, 40], [490, 30, -120], [476, 22, -280], [486, 32, -440]] },
  { id: 'v3', name: 'Tetera batida', type: 'acrobata', r: 15, sp: 58, at: [440, 90, 1110, HP], sub: 'Libélula · subidas, bajadas y té por las paredes', pts: [[720, 70, 1110], [937, 130, 985], [937, 185, 735], [720, 110, 610], [503, 48, 735], [503, 120, 985], [720, 185, 1110], [937, 90, 985]] },
  { id: 'h1', name: 'Paseo con Tábano', type: 'heli', r: 9, sp: 14, at: [300, 14, 800, 0], sub: 'Tábano · suave como un ascensor con hambre', pts: [[300, 26, 870], [360, 30, 920], [440, 28, 870], [440, 26, 750], [372, 34, 676], [280, 38, 640], [180, 36, 700], [130, 34, 830], [230, 24, 890]] },
  { id: 'h2', name: 'Entre torres', type: 'heli', r: 9, sp: 12, at: [160, 70, 320, PI], sub: 'Tábano · el centro, sin despeinar a ningún abogado', pts: [[160, 60, 240], [160, 55, 160], [160, 52, 80], [80, 55, 80], [80, 60, 0], [0, 60, 0], [0, 60, -80], [-80, 64, -80], [-80, 72, -160]] },
];
for (const L of LESSONS) {
  let d = 0, a = [L.at[0], L.at[1], L.at[2]];
  L.rings = L.pts.map((p, i) => { const q = L.pts[i + 1], o = q || p, b = q ? p : L.pts[i - 1]; d += hyp(p[0] - a[0], p[1] - a[1], p[2] - a[2]); a = p; const prev = L.pts[i - 1] || L.at, h0 = Math.atan2(p[0] - prev[0], p[2] - prev[2]), h1 = Math.atan2(o[0] - b[0], o[2] - b[2]); return { x: p[0], y: p[1], z: p[2], h: h0 + wrapAngle(h1 - h0) / 2 }; });
  const v = { avioneta: 41, acrobata: 50, heli: 15 }[L.type]; L.gold = Math.round(d / v); L.silver = Math.round(L.gold * 1.3); L.bronze = Math.round(L.gold * 1.9);
}
const MEDAL = [null, ['BRONCE', 200, '#c98a4b'], ['PLATA', 350, '#d9e2ea'], ['ORO', 600, '#ffd23f']];
const medalOf = (L, s) => (s <= L.gold ? 3 : s <= L.silver ? 2 : s <= L.bronze ? 1 : 0);
const secs = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')},${Math.floor((s % 1) * 10)}`;

function vuelo(M, run) {
  const G = M.G, A = G.aircraft; let L = null, v = null, i = 0, clock = 0, count = 0, off = 0, menu = 0;
  const best = (id) => M.extraBest['vuelo_' + id];
  const begin = (l) => {
    L = l; M._fadeTo(() => {
      daylight(G, 6.5, 20, 10);
      v = M._spawnVeh(L.type, L.at[0], L.at[2], L.at[3], { y: L.at[1], heading: L.at[3] }); if (!v) return;
      A.launch(v, { speed: L.sp }); M._board(v); i = 0; clock = 0; count = 0;
    }, { title: L.name.toUpperCase(), sub: `Oro ${secs(L.gold)} · Plata ${secs(L.silver)} · Bronce ${secs(L.bronze)}`, hold: 1.6, then: () => { count = 1; M._checkpoint(L.name, { id: L.id }); M._say([['Prat', { v1: 'Sin prisa. Bueno, con un poco: lo estoy cronometrando.', v2: 'Bajito, pero sin mojarse. Las gaviotas tienen preferencia. Lo pone en algún sitio.', v3: 'Esta no la enseño: la confieso.', h1: 'El helicóptero no se conduce, se convence. Háblele de usted.', h2: 'Si ve a alguien dentro de una oficina, salude y suba.' }[L.id]]]); } });
  };
  const ask = () => {
    const ok = G.interiors.menu('ESCUELA DE VUELO', 'Comandante Ulises Prat, instructor desde el suelo', LESSONS.map((l, k) => { const b = best(l.id), m = b ? medalOf(l, b) : 0; return { label: `${k + 1}. ${l.name}` + (m ? ` · ${MEDAL[m][0]}` : ''), desc: `${l.sub}. ${b ? `Tu mejor tiempo: ${secs(b)}. ` : ''}Oro ${secs(l.gold)}, plata ${secs(l.silver)}, bronce ${secs(l.bronze)}.`, act: () => { menu = 2; G.interiors.closeMenu(); begin(l); } }; })); void ok; menu = 1;
  };
  return {
    intro: Object.keys(M.extraBest).some((k) => k.startsWith('vuelo_')) ? null : [['Prat', 'Cinco lecciones, tres medallas y un botiquín. El botiquín es nuevo.'], ['Daniel', '¿Y usted viene conmigo?'], ['Prat', 'Yo le miro desde aquí con el ojo bueno. El otro lo reservo para los aterrizajes.']],
    places: true,
    start() { const id = run.from?.data.id; if (id) begin(LESSONS.find((l) => l.id === id)); else ask(); },
    update(dt) {
      if (!L) { M.objective = 'Elige una {lección}'; if (menu === 1 && !G.hud?.shopOpen) { M._cleanupRun(); M._placeStoryMarker(); } return; }
      if (!count) return;
      if (!M._vehOk(v)) { M._failStory('El aparato necesita reposo. Y piezas'); return; }
      if (!M._playerIn(v)) { off += dt; if (off > 0.5) M._failStory('La lección se da dentro del aparato'); return; }
      clock += dt; const q = L.rings[i], g = L.rings[i + 1];
      M._ring(0, q, { r: L.r }); M._ring(1, g, { r: L.r, color: '#ffffff', fill: false }); M.target = q;
      const m = medalOf(L, clock); M.objective = `{${L.name}} · Anillo ${i + 1}/${L.rings.length} · ${secs(clock)} · ${m ? 'vas de ' + MEDAL[m][0].toLowerCase() : 'sin medalla'}`;
      if (clock > L.bronze * 1.8) { M._failStory('Se ha hecho de noche en el cronómetro de Prat'); return; }
      const hit = M._through(q, L.r + 1, L.type === 'heli' ? 28 : 48);
      if (hit === 2) { clock += 5; G.audio?.play?.('fail', { volume: 0.35 }); G.hud?.notify?.('Por fuera: {+5 s}', 1600); }
      if (hit) {
        if (hit === 1) G.audio?.play?.('checkpoint'); if (hit === 1) M.burst.emit(q.x, q.y, q.z, 30, '#2de2e6', 10, 4);
        if (++i >= L.rings.length) {
          const b = best(L.id), was = b ? medalOf(L, b) : 0, rec = !b || clock < b; if (rec) M.extraBest['vuelo_' + L.id] = +clock.toFixed(2);
          const pay = m > was ? MEDAL[m][1] - (was ? MEDAL[was][1] : 0) : m ? 60 : 0, all = LESSONS.every((l) => best(l.id) && medalOf(l, best(l.id)) > 0);
          M._passStory(pay, [['Prat', m === 3 ? 'Oro. En mi época le habría invitado a un coñac. En la suya, a un zumo.' : m ? 'Medalla. Pequeña, pero pincha igual.' : 'Ha llegado. Tarde y entero, que es el orden correcto.']], `${L.name} · ${secs(clock)}${rec && b ? ' · Récord' : ''}${pay ? ' · +' + formatMoney(pay) : ''}`, { done: all, title: m ? 'MEDALLA DE ' + MEDAL[m][0] : 'SIN MEDALLA' });
        }
      }
    },
    cleanup() { if (menu === 1 && G.hud?.shopOpen) { menu = 0; G.hud.closeShop(); } },
  };
}

// ================================================================================================ extra · Donde caiga
const ROOFS = ['hospital', 'torre10', 'torre7', 'torre6', 'torre5', 'torre9', 'torre8'];
function aterrizaje(M, run) {
  const G = M.G, L = ROOFS.map((id) => G.world.helipads.find((p) => p.id === id)).filter(Boolean); let v = null, i = 0, pts = 0, hold = 0, on = false;
  return {
    intro: [['Prat', 'Siete azoteas y un depósito optimista. Tómelas todas. Dentro del círculo.'], ['Daniel', '¿Y si caigo fuera?'], ['Prat', 'Entonces ya no se llama aterrizar. Hay otra palabra y se rellena otro papel.']],
    places: true,
    start() {
      M._fadeTo(() => { daylight(G, 6.5, 20, 10); v = M._aircraftAt('H1', 'heli'); if (v) M._board(v); }, { hour: undefined, title: 'DONDE CAIGA', sub: 'Siete azoteas. Cuanto más al centro, más puntos', then: () => { on = true; M._timerStart(75, 'COMBUSTIBLE', () => M._failStory('Se acabó el combustible. El optimismo no quema')); } });
    },
    update(dt) {
      if (!on) return;
      if (!M._vehOk(v)) { M._failStory('El Tábano ha dejado de zumbar'); return; }
      const p = L[i], d = hyp(v.position.x - p.x, v.position.z - p.z), dy = v.y - p.y; M.target = p; M._cp(0, p.x, p.z, undefined, 5.5, p.y); if (L[i + 1]) M._cp(1, L[i + 1].x, L[i + 1].z, '#ffffff', 3, L[i + 1].y);
      if (!M._playerIn(v)) { M.objective = 'Vuelve al {Tábano}'; M._goldTarget = v; if (hyp(G.player.position.x - v.position.x, G.player.position.z - v.position.z) > 80 || !v.air.onGround) M._failStory('Has dejado el Tábano solo'); return; }
      M._goldTarget = null; M.objective = `{${p.name}} · ${dy > 2 ? 'baja ' + Math.round(dy) + ' m' : dy < -2 ? 'sube ' + Math.round(-dy) + ' m' : 'a nivel'} · ${i + 1}/7`;
      hold = v.air.onGround && d < 7.5 && Math.abs(dy) < 1.6 ? hold + dt : 0;
      if (hold > 0.35) {
        const s = Math.round(clamp(100 - Math.max(0, d - 0.6) * 13, 20, 100)); pts += s; hold = 0; i++; G.audio?.play?.('checkpoint'); M.burst.emit(p.x, p.y + 1, p.z, 40, '#ffd23f', 6, 5); G.hud?.notify?.(`${s > 92 ? '¡En el centro!' : s > 60 ? 'Buen sitio' : 'Por los pelos'} {+${s}} · ${pts} puntos`, 2400);
        if (i >= L.length) { M._timerStop(); const b = M.extraBest.azoteas || 0, rec = pts > b; if (rec) M.extraBest.azoteas = pts; M._passStory(b ? 300 + (rec ? 200 : 0) : run.def.reward, [['Prat', pts > 600 ? 'Siete dianas. Con dos ojos yo no lo hacía mejor.' : 'Siete azoteas y ninguna denuncia. Me conformo.']], `Donde caiga · ${pts} de 700 puntos${rec && b ? ' · Récord' : ''}`); return; }
        if (M.timer) M.timer.left += 26; G.hud?.notify?.('Depósito {+26 s}', 1800);
      }
    },
    cleanup() { M._goldTarget = null; },
  };
}

// ================================================================================================ extra · Baile de la Medusa
const RIVALS = [
  { name: 'NEREA', track: 'club_siesta', level: 1, skill: 0.5, say: ['Nerea', 'Empiezo yo, que voy calentando. Es de siesta: no te duermas.'] },
  { name: 'IVÁN', track: 'club_salitre', level: 2, skill: 0.56, say: ['Iván', 'Yo bailo con la sal. La sal no perdona las rodillas.'] },
  { name: 'CELIA', track: 'club_grua', level: 3, skill: 0.6, say: ['Celia', 'La compuso una grúa y la bailo yo. Tú procura no estorbar.'] },
];
function ronda(M, run) {
  const G = M.G, C = G.club, at = C.spot('floor'); let k = 0, wins = 0, total = 0, wait = 1.5, busy = true, tries = 0; const crew = {};
  return {
    start() {
      C.forceOpen = true; C.autoShow = false; if (C.show) C.stopShow(); M._goto(C.spot('floor')); const P = G.player.position, L = C.local(P);
      for (const [n, x, z, fem, c, a] of [['Nerea', 1.5, 14.5, true, '#1fb6c9', '#ff3d8b'], ['Iván', -1.4, 14.6, false, '#ff3d8b', '#1fb6c9'], ['Celia', 3.0, 13.4, true, '#e9e2ea', '#1fb6c9']]) {
        const p = C.spawn([x, z, Math.atan2(L.x - x, L.z - z), 0], { arch: 'dancer', look: G.npcs.makeLook('dancer', { female: fem, shirt: c, pants: fem ? a : '#1b1630', acc: a }), idle: 'chat' }); if (p) { run.peds.push(p); p.missionPed = true; crew[n] = p; }
      }
      const go = () => { busy = false; for (const n in crew) G.npcs.setIdle?.(crew[n], 'dance'); };
      if (M.extraBest.baile || !crew.Nerea) { go(); return; }
      M._scene([['Nerea', '¿Tú eres el de la grúa? Dicen que conduces bien. A ver si también tienes pies.'], ['Daniel', 'Tengo embrague. Es parecido.'], ['Nerea', 'Tres canciones, tres bailarines. Gana dos y te enseñamos la reverencia.']], go, crew);
    },
    update(dt) {
      if (!C.inside || !C.open) { M._failStory(C.open ? 'Has dejado la pista a medias' : 'Se ha hecho de día. Las medusas duermen'); return; }
      if (busy) return;
      M.objective = `Baila contra {${RIVALS[k].name}} · Canción ${k + 1}/3 · Ganadas ${wins}`; M.target = at;
      if ((wait -= dt) > 0) return;
      const R = RIVALS[k]; if (!R.said) { M._say([R.say]); R.said = 1; wait = 3.4; return; }
      busy = C.dance({ track: R.track, level: R.level, beats: 64, name: R.name, noTips: true, rival: { name: R.name, skill: R.skill }, onDone: (r) => {
        busy = false; if (M.run !== run) return;
        if (r.cancelled) { M._failStory('Te has ido de la pista a media canción'); return; }
        total += r.score; if (r.win) wins++; M._say([[R.say[0], r.win ? pick(['Vale. Eso no me lo esperaba. Ni mi espalda.', 'Has ganado. La medusa ha pestañeado.']) : pick(['Bonito intento. Sobre todo lo de los brazos.', 'Te he visto contar. Se cuenta por dentro.'])]]);
        k++; wait = 3.2; const lost = k - wins;
        if (wins >= 2 && k === 3 || k === 3 && wins >= 2) return done(); if (lost >= 2) { M._failStory(`Los bailarines ganan ${lost} a ${wins}`); return; }
      } }) === true;
      if (!busy) { wait = 1; if (++tries > 12) M._failStory('La pista no está para bailes'); }
      const done = () => { const b = M.extraBest.baile || 0, rec = total > b; if (rec) M.extraBest.baile = total; M._passStory(b ? 250 + (rec ? 250 : 0) : run.def.reward, [['Nerea', wins === 3 ? 'Tres de tres. Mañana ensayas con nosotros. Trae rodilleras.' : 'Dos de tres. Te has ganado la reverencia. Con cuidado, que cruje.']], `Baile de la Medusa · ${total} puntos${rec && b ? ' · Récord' : ''}`); };
    },
    cleanup() { for (const R of RIVALS) R.said = 0; for (const n in crew) M._drop(crew[n]); C.game?.stop?.(true); C.reset(); },
  };
}

// ================================================================================================ extra · Puntería
// Three jumps from the Garza (the parrot flies it). at: middle of the target; from: heading of the run-in, h: height of the jump
const SALTOS = [
  { n: 'La playa', at: [440, 240], y: 0, from: 0.15, h: 190, say: 'La playa. Blanda, ancha y llena de gente que opina.' },
  { n: 'Las salinas', at: [-535, 905], y: 0, from: -HP, h: 210, say: 'Las salinas. Si falla, al menos se conserva.' },
  { n: 'El muelle', at: [545, 96], y: 0, from: 2.6, h: 220, say: 'El muelle. Doce metros de ancho. El resto es Atlántico.' },
];
function paracaidas(M, run) {
  const G = M.G, A = G.aircraft; let k = run.from?.data.k || 0, pts = run.from?.data.pts || 0, v = null, stage = '', t = 0, air = 0, asked = 0;
  const go = (s) => { stage = run.stage = s; t = 0; };
  const lift = () => {
    const J = SALTOS[k]; go('sube');
    M._fadeTo(() => {
      if (v && !v.removed) { G.player.exitVehicle?.(true); G.vehicles.remove(v); } daylight(G, 7, 18.6, 10.5);
      const s = Math.sin(J.from), c = Math.cos(J.from), x = J.at[0] - s * 430, z = J.at[1] - c * 430; v = M._spawnVeh('avioneta', x, z, J.from, { y: J.h, heading: J.from, driver: 'script', livery: 0 }); if (!v) return; v.name = 'Garza 2 (piloto automático)';
      A.launch(v, { speed: 36 }); A.autopilot(v, [{ x: J.at[0] + s * 260, y: J.h, z: J.at[1] + c * 260, speed: 34 }, { x: J.at[0] + s * 1500, y: J.h + 40, z: J.at[1] + c * 1500, speed: 50 }]); M._goto({ x, z, y: J.h, heading: J.from }); G.player.rideAs(v, { seat: 0, canLeave: 'jump' }); G.cameraRig?.snapBehind?.();
    }, { title: J.n.toUpperCase(), sub: `Salto ${k + 1} de 3 · Llevas ${pts} puntos`, hold: 1.5, then: () => { go('avion'); if (k) M._checkpoint(J.n, { k, pts }); M._say([['Prat', J.say]]); G.hud?.help?.(`[${M._k('saltar')}] salta · [${G.input?.device === 'touch' ? 'SALTO' : G.input?.device === 'pad' ? 'A' : 'Espacio'}] abre el paracaídas`, 7000); } });
  };
  return {
    intro: Object.keys(M.extraBest).includes('punteria') ? null : [['Prat', 'Tres dianas, tres saltos. Hoy la señorita va con el piloto automático, que está arreglado desde el martes.'], ['Daniel', '¿Y antes del martes?'], ['Prat', 'Antes del martes yo no le ofrecía este trabajo.']],
    places: true,
    start() { lift(); },
    update(dt) {
      t += dt; const J = SALTOS[k], P = G.player, p = P.position; if (stage === 'sube' || !stage) return;
      const d = hyp(p.x - J.at[0], p.z - J.at[1]); M.target = { x: J.at[0], z: J.at[1] }; M._cp(0, J.at[0], J.at[1], '#ff3048', 14, J.y); M._cp(1, J.at[0], J.at[1], '#ffd23f', 3.4, J.y + 0.05);
      if (stage === 'avion') {
        M.objective = `Salta con {${M._k('saltar')}} cuando lo veas claro`; if (t > 5 && !asked) { asked = 1; M._say([['Piloto automático', 'La luz verde es que puede saltar. La roja es la cafetera.', 2400]]); }
        if (!P.vehicle) { go('cae'); air = 0; G.audio?.play?.('shout', { volume: 0.5 }); return; } if (t > 24) { M._failStory('La Garza ha dado la vuelta sola. Al piloto automático se le ha acabado la paciencia'); return; }
      } else if (stage === 'cae') {
        air += dt; const open = P.motion?.kind === 'chute'; M.objective = (open ? 'Planea hasta la {diana}' : 'Cae hacia la {diana} y abre a tiempo') + ` · Alto ${Math.max(0, Math.round(p.y - J.y))} m`;
        if (air > 1 && !open && (P.grounded || P.swimming)) {
          const s = P.swimming ? 0 : Math.max(0, Math.round(100 - Math.max(0, d - 1.5) * 2.6)); pts += s; go('suelo'); M._hideCps(); G.audio?.play?.(s ? 'checkpoint' : 'splash'); if (s > 60) M.burst.emit(p.x, p.y + 1, p.z, 50, '#ffd23f', 8, 6);
          G.hud?.notify?.(`${s > 90 ? '¡Diana!' : s > 50 ? 'Buen salto' : s ? 'Por el barrio' : P.swimming ? 'Al agua' : 'En otro código postal'} {+${s}} · a ${d.toFixed(1).replace('.', ',')} m`, 3000);
          M._say([['Prat', s > 90 ? '¡En todo el centro! Lo he visto con el ojo malo y aun así lo he visto.' : s > 50 ? 'Bien. La diana se ha asustado, y eso cuenta.' : P.swimming ? 'Eso es agua. La diana es lo rojo.' : 'Ha caído. Es lo importante. El sitio ya lo hablaremos.']]);
        }
      } else if (stage === 'suelo') {
        M.objective = `Puntos: {${pts}}`; M.target = null; if (t < 3) return; if (++k < SALTOS.length) { lift(); return; }
        const b = M.extraBest.punteria || 0, rec = pts > b; if (pts < 90) { k = 2; M._failStory(`${pts} puntos de 300. La cafetera lo haría mejor`); return; } if (rec) M.extraBest.punteria = pts;
        M._passStory(b ? 250 + (rec ? 250 : 0) : run.def.reward, [['Prat', pts > 250 ? 'Con esa puntería podría usted repartir el correo sin bajar.' : 'Aprobado. Las rodillas, a la basura, pero aprobado.']], `Puntería · ${pts} de 300 puntos${rec && b ? ' · Récord' : ''}`);
      }
    },
    cleanup() { if (v && !v.removed) { if (G.player.vehicle === v) G.player.exitVehicle?.(true); if (hyp(G.player.position.x - v.position.x, G.player.position.z - v.position.z) > 60) G.vehicles.remove(v); else { A.autopilot(v, null); } } },
  };
}

// ================================================================================================ extra · Aerotaxi Palmera
// rule: what spoils the ride. Returns how fast the tip melts (1/s) and the word for the bar
const CLIENTES = [
  { n: 'Novia', a: 'a la {novia}', arch: 'party', look: { female: true, dress: true, dressCol: '#ffffff', sequin: 0.4, hairStyle: 'L', hat: null }, from: 'hospital', to: 'torre8', w: 'Prisa', say: 'Me caso en ocho minutos. Bueno, me casaba. ¡Vuele, vuele!', hint: 'Tiene {prisa}: cada segundo cuesta propina', rule: () => 1 / 78, bad: '¡Han empezado sin mí! ¡Con el cuñado!', ok: '¡Llego! ¡Con el velo del revés, pero llego!', no: 'La novia se ha casado por teléfono. Con el operador' },
  { n: 'Pastelero', a: 'al {pastelero}', arch: 'worker', look: { female: false, print: 'plain', shirt: '#ffffff', hat: null, acc: '#ff94bd' }, from: 'policia', to: 'hospital', w: 'Tarta', say: 'Llevo una tarta de siete pisos. Si nos inclinamos, serán siete plantas bajas.', hint: 'La {tarta}: ni inclinarse mucho ni frenar de golpe', rule: (v) => (Math.abs(v.air.bank) > 0.28 || Math.abs(v.air.pitch) > 0.3 ? 0.05 : 0), bad: '¡Se mueve el quinto! ¡Se mueve el quinto!', ok: 'Entera. Con acento en la guinda. Es usted un artista.', no: 'La tarta es ahora una alfombra. De siete pisos' },
  { n: 'Contable con vértigo', a: 'al {contable}', arch: 'business', look: { female: false, glasses: true, hat: null }, from: 'torre8', to: 'policia', w: 'Calma', say: 'Tengo vértigo. Si pasamos de noventa metros, grito. En si bemol.', hint: 'Vértigo: no pases de {90 m}', rule: (v) => (v.y > 90 ? 0.12 : 0), bad: '¡AAAAAH! Perdone. ¡AAAAAH!', ok: 'He abierto un ojo. El izquierdo. Ha sido bonito.', no: 'El contable se ha desmayado y ha dejado de cuadrar' },
  { n: 'Soprano', a: 'a la {soprano}', arch: 'party', look: { female: true, dress: true, dressCol: '#8a1c2a', hairStyle: 'B', hat: null }, from: 'policia', to: 'heliport', w: 'Voz', say: 'Necesito ensayar donde nadie me oiga. Más arriba de ciento veinte metros, si es tan amable.', hint: 'Ensaya: vuela por {encima de 120 m}', rule: (v, t, d) => (t > 14 && v.y < 120 && d > 130 ? 0.09 : 0), bad: '¡Aquí me oyen! ¡Un señor ha cerrado la ventana!', ok: 'Un do limpio. Ha caído una gaviota, pero limpio.', no: 'La soprano se ha callado. Es lo peor que puede hacer una soprano' },
  { n: 'Turista', a: 'al {turista}', arch: 'tourist', look: { female: false, hat: 'sunhat', shorts: true }, from: 'heliport', to: 'torre1', w: 'Fotos', via: { x: 520, z: 96, r: 90, n: 'el muelle' }, say: 'Yo quiero foto del muelle. Cerca, cerca. Luego, hotel.', hint: 'Pasa primero junto al {muelle}', rule: () => 1 / 130, bad: '¡Muelle! ¡Muelle! ¡Eso es un aparcamiento!', ok: 'Very bonito. Salen mis dedos en todas, pero bonito.', no: 'El turista ha pedido el libro de reclamaciones. Y se lo ha quedado' },
  { n: 'Ladrón de guante blanco', a: 'al {ladrón}', arch: 'business', look: { female: false, shirt: '#111316', pants: '#111316', print: 'suit', hat: null, glasses: true }, from: 'torre1', to: 'heliport', w: 'Discreción', say: 'Buenas noches. Sí, ya sé que es de día. Vuele bajo y no pregunte por la bolsa.', hint: 'Discreción: no pases de {60 m} sobre el suelo', rule: (v) => (v.air.agl > 60 ? 0.11 : 0), bad: 'Nos ve todo el barrio. Y yo salgo mal de perfil.', ok: 'Perfecto. No me ha visto. Yo a usted, tampoco. Quédese el reloj.', no: 'Su pasajero ha saludado a tres testigos y ha preferido bajarse' },
];
function taxi_aereo(M, run) {
  const G = M.G, W = G.world, A = G.aircraft, N = G.npcs, talk = new Chatter(M, 6); let v = null, list = [], i = 0, stage = '', t = 0, ped = null, mood = 1, total = run.from?.data.total || 0, off = 0, seen = false, last = 1;
  const go = (s) => { stage = run.stage = s; t = 0; }, pad = (id) => (id === 'heliport' ? { ...AIRPORT.pads[0], y: 0, name: 'Helipuerto Palmera' } : W.helipads.find((p) => p.id === id));
  const next = () => { if (ped && !ped.removed) { const q = ped; M._later2(6, () => { if (!q.removed) M._drop(q); }); } ped = null; mood = 1; last = 1; seen = false; go('busca'); };
  const wait = () => { const C = CLIENTES[list[i]], p = pad(C.from); ped = M._spawnPed(p.x + 4.6, p.z + 3.4, { y: p.y || 0, arch: C.arch, look: N.makeLook(C.arch, { bag: false, towel: false, ...C.look }), idle: 'wave' }); if (ped) { ped.arrowY = 2.6; N.faceTo(ped, p.x, p.z); } };
  return {
    intro: M.extraBest.taxi ? null : [['Berta', 'Un helicóptero de una herencia. El dueño murió debiéndome un embrague. Vuela, y alguien tiene que pagarlo.'], ['Daniel', '¿Quieres que haga de taxi?'], ['Berta', 'Quiero cobrar un embrague.'], ['Berta', 'Tres carreras por turno. Cada cliente trae su manía. Si se la respetas, propina. Si no, conversación.']],
    places: true,
    start() {
      run.quiet = true; list = run.from?.data.list || CLIENTES.map((_, k) => k).sort(() => Math.random() - 0.5).slice(0, 3); i = run.from?.data.i || 0;
      M._fadeTo(() => { daylight(G, 7, 19.5, 11); v = i ? null : M._aircraftAt('H3', 'heli'); if (i) { const p = pad(CLIENTES[list[i - 1]].to); v = M._spawnVeh('heli', p.x, p.z, 0, { y: (p.y || 0) + 14, heading: 0, livery: 2 }); if (v) A.launch(v, { speed: 0 }); } if (v) M._board(v); }, { title: 'AEROTAXI PALMERA', sub: `Turno de tres carreras · ${i ? 'Carrera ' + (i + 1) : 'Bajada de bandera, veinte dólares y un suspiro'}`, then: () => next() });
    },
    update(dt) {
      t += dt; talk.tick(dt); if (!stage) return; const C = CLIENTES[list[i]]; if (!M._vehOk(v)) { M._failStory('El aerotaxi es ahora un taxi. Y no arranca'); return; }
      if (!M._playerIn(v)) { off += dt; M.objective = 'Vuelve al {Tábano}'; M.target = v.position; M._goldTarget = v; if (!v.air.onGround || off > 25) M._failStory('El piloto se ha bajado. El cliente, no'); return; } M._goldTarget = null; off = 0;
      const from = pad(C.from), to = pad(C.to), p = v.position;
      if (stage === 'busca') {
        if (!ped && hyp(p.x - from.x, p.z - from.z) < 330) wait(); const d = hyp(p.x - from.x, p.z - from.z); M._cp(0, from.x, from.z, undefined, 6, from.y || 0); M.target = from; M._arrowTargets = ped ? [ped] : null; M.objective = `${i + 1}/3 · {${from.name.replace('Hospital San Rafael', 'Hospital').replace('Comisaría Central', 'Comisaría').replace('Edificio ', '').replace('Helipuerto Palmera', 'Helipuerto')}}: recoge ${C.a}`;
        if (v.air.onGround && d < 7.5 && Math.abs(v.y - (from.y || 0)) < 1.8) { if (!ped) wait(); go('sube'); const c = beside(v, -1.9); if (ped) M._runPath(ped, [{ x: c.x, z: c.z, r: 1.2 }], { speed: 3.2 }); }
      } else if (stage === 'sube') {
        M.objective = `Espera ${C.a}`; if (!v.air.onGround && v.air.agl > 4) { M._failStory('Te has ido sin el cliente. Ha pedido un taxi de los de ruedas'); return; } if (!ped?.alive) { M._failStory('Tu cliente ha caído'); return; }
        if (hyp(ped.position.x - p.x, ped.position.z - p.z) < 2.9 || t > 7) { ped.controller = null; N.seatPed(ped, v, 0); G.audio?.play?.('door'); M._arrowTargets = null; go('vuelo'); M._sayNow([[C.n, C.say]]); G.hud?.help?.(C.hint, 6500); }
      } else if (stage === 'vuelo') {
        const goal = C.via && !seen ? C.via : to, d = hyp(p.x - goal.x, p.z - goal.z), dt2 = hyp(p.x - to.x, p.z - to.z); const r = v.air.onGround && t < 4 ? 0 : C.rule(v, t, dt2); mood = clamp(mood - r * dt + (r ? 0 : dt * 0.012), 0, 1); if (mood < last - 0.36) { last = mood; talk.t = 0; M._say([[C.n, C.bad, 2300]]); }
        if (C.via && !seen && d < C.via.r) { seen = true; G.audio?.play?.('shutter'); mood = Math.min(1, mood + 0.2); M._say([[C.n, '¡Click! ¡Click! Ahora, hotel.', 1800]]); }
        M.target = goal; if (goal === to) M._cp(0, to.x, to.z, undefined, 6, to.y || 0); else { M._cp(0, goal.x, goal.z, '#2de2e6', 8, 0); }
        M.objective = `{${C.w}} ${M._bar(mood, 6)} · ` + (goal === to ? `Aterriza en ${to.name.replace('Hospital San Rafael', 'el hospital').replace('Comisaría Central', 'la comisaría').replace('Helipuerto Palmera', 'el helipuerto')}` : `Pasa por ${C.via.n}`);
        if (mood <= 0) { M._failStory(C.no); return; }
        if (goal === to && v.air.onGround && dt2 < 7.5 && Math.abs(v.y - (to.y || 0)) < 1.8) {
          const pay = Math.round((180 + 220 * mood) / 5) * 5; total += pay; G.audio?.play?.('cash', { volume: 0.8 }); G.hud?.notify?.(`${C.n}: {+${formatMoney(pay)}}${mood > 0.8 ? ' · Cinco estrellas' : mood > 0.4 ? ' · Tres estrellas' : ' · Una estrella y un suspiro'}`, 3200); M._say([[C.n, C.ok]]); N.unseatPed(ped); const q = beside(v, -8); M._runPath(ped, [{ x: q.x, z: q.z, r: 1 }], { speed: 2 });
          if (++i >= 3) { const b = M.extraBest.taxi || 0, rec = total > b; if (rec) M.extraBest.taxi = total; M._hideCps(); M._passStory(total + (b ? 0 : run.def.reward), [['Berta', total > 1100 ? 'Tres propinas. El difunto ya solo me debe el disco.' : 'Nadie ha vomitado dentro. Buen turno.']], `Aerotaxi Palmera · Turno de ${formatMoney(total)}${rec && b ? ' · Récord' : ''}`); return; }
          M._checkpoint('Carrera ' + (i + 1), { i, total, list: list.slice() }); next();
        }
      }
    },
    cleanup() { M._goldTarget = null; if (ped && !ped.removed) { if (ped.seat) M._drop(ped); } },
  };
}

// ================================================================================================ extra · Mudanza exprés
const TRASTOS = [ // name, size in the van, value
  ['el sofá', 4, 460], ['la tele', 2, 260], ['los patos de porcelana', 1, 190], ['la lámpara de flecos', 1, 110], ['el busto de su madre', 3, 520], ['el acuario (sin pez)', 3, 330], ['la cafetera', 1, 170], ['el jamón', 1, 240], ['el piano de juguete', 2, 210], ['la bici estática', 2, 90], ['el cuadro del velero', 1, 150], ['la butaca', 2, 280],
];
function mudanza(M, run) {
  const G = M.G, W = G.world, I = G.interiors, N = G.npcs, K = G.story2.kit, CAP = 9, talk = new Chatter(M, 14);
  let stage = '', t = 0, van = null, good = null, bad = null, items = [], load = 0, value = 0, hand = null, wrong = 0, park = null, dest = null, was = G.player.walkMode, inside = false, granny = null, flam = [], done = 0, mid = null;
  const go = (s) => { stage = run.stage = s; t = 0; };
  const houses = () => W.buildings.filter((b) => b.kind === 'house' && b.doors[0] && b.rect[0] > -545 && b.rect[0] < -300 && b.rect[2] > -390 && b.rect[2] < 70 && !W.isRoad(b.doors[0].ox, b.doors[0].oz));
  const setup = () => {
    // two houses that both have the van in front: at most 26 m from the kerb
    let a = null, b = null, bd = 1e9; const L = houses(), at = (h, s) => hyp(h.doors[0].ox - s.x, h.doors[0].oz - s.z); for (let n = 0; n < 40 && bd > 26; n++) { const h = pick(L); for (const q of L) { if (q === h || hyp(q.doors[0].ox - h.doors[0].ox, q.doors[0].oz - h.doors[0].oz) > 46) continue; const s = M._curbSpot((h.doors[0].ox + q.doors[0].ox) / 2, (h.doors[0].oz + q.doors[0].oz) / 2, 40), d = Math.max(at(h, s), at(q, s)); if (d < bd - (bd > 26 ? 0 : 99)) { bd = d; a = h; b = q; } if (bd <= 26) break; } }
    if (!a) a = pick(L); if (b && Math.random() < 0.5) [a, b] = [b, a];
    good = a.doors[0]; bad = (b || L.find((h) => h !== a)).doors[0]; items = TRASTOS.slice().sort(() => Math.random() - 0.5).slice(0, 7).map(([n, s, v]) => ({ n, s, v })); if (items.reduce((k, q) => k + q.s, 0) <= CAP) items[0] = { n: 'el sofá', s: 4, v: 460 };
    const mx = (good.ox + bad.ox) / 2, mz = (good.oz + bad.oz) / 2, s = M._curbSpot(mx, mz, 40); mid = { x: mx, z: mz }; park = s; van = M._spawnVeh('van', s.x, s.z, s.heading || 0, { color: '#ffd23f', locked: false, parked: true }); if (van) { van.name = 'Furgón de mudanzas'; van.arrowY = 3; }
    const far = L.map((h) => h.doors[0]).filter((d) => { const q = hyp(d.ox - s.x, d.oz - s.z); return q > 220 && q < 420; }), e = pick(far.length ? far : [good]), r = M._roadNear(e.ox, e.oz, 60); dest = { x: r.x, z: r.z };
    // the client's flamingo turns its back on the street; the neighbour's looks at whoever goes by
    for (const [d, back] of [[good, 1], [bad, 0]]) { const h = d.heading, c = Math.cos(h), k = Math.sin(h), m = K.put('flamenco', 0, 0.02, 0, h + (back ? PI : 0)); let ok = false;
      for (const f of [1.4, 2.4, 3.4]) for (const l of [1.9, -1.9, 2.9, -2.9]) { if (ok) continue; const x = d.ox + c * l + k * f, z = d.oz - k * l + c * f; if (W.collideAt(x, z, 0.75, 0).hit) continue; ok = true; m.position.set(x, 0.02, z); } if (!ok) m.position.set(d.ox + c * 1.9 + k, 0.02, d.oz - k * 1.9 + c); m.scale.setScalar(0.42); flam.push(m); }
  };
  const furnish = () => { // the things to carry stand in the room, each on a free piece of floor
    const R = I.room, d = good; for (const p of [...R.peds]) if (p.room?.role === 'resident') { R.peds.splice(R.peds.indexOf(p), 1); N.remove(p); } const [w, dp] = R.size, x0 = R.x0 ?? -w / 2; let n = 0;
    for (const it of items) { if (it.gone) continue; if (!it.at) { for (let k = 0; k < 240 && !it.at; k++) { const lx = x0 + 0.8 + Math.random() * (w - 1.6), lz = 1.6 + Math.random() * (dp - 2.4), q = I.spot(d.id, lx, lz); if (W.collideAt(q.x, q.z, 0.62, 1000).hit || items.some((o) => o.at && hyp(o.at[0] - lx, o.at[1] - lz) < 1.25) || W.supportAt(q.x, q.z, 1000.4).y > 1000.06) continue; if (!reach(d, lx, lz)) continue; it.at = [lx, lz]; } if (!it.at) { it.gone = true; continue; } }
      const q = I.spot(d.id, it.at[0], it.at[1]); const m = it.mesh = K.put('caja', q.x, 1000, q.z, n++ * 0.7); m.scale.setScalar(0.42 + it.s * 0.13);
      it.use = I.addUse({ x: it.at[0], z: it.at[1], r: 1.35, y: 0, label: `coger ${it.n} · ocupa ${it.s} · ${formatMoney(it.v)}`, fn: () => take(it) }); }
  };
  // walkable from the door? coarse flood over half-metre cells, built once
  let flood = null; const reach = (d, lx, lz) => { if (!flood) { flood = new Set(); const R = I.room, [w, dp] = R.size, x0 = R.x0 ?? -w / 2, key = (a, b) => a * 64 + b, open = [[Math.round(-x0 * 2), 2]]; while (open.length) { const [a, b] = open.pop(), kk = key(a, b); if (flood.has(kk) || a < 0 || b < 1 || a > w * 2 || b > dp * 2) continue; const q = I.spot(d.id, x0 + a / 2, b / 2); if (W.collideAt(q.x, q.z, 0.3, 1000).hit) continue; flood.add(kk); open.push([a + 1, b], [a - 1, b], [a, b + 1], [a, b - 1]); } } const R = I.room, x0 = R.x0 ?? -R.size[0] / 2; return flood.has(Math.round((lx - x0) * 2) * 64 + Math.round(lz * 2)); };
  const take = (it) => { if (hand) { I.say(null, 'Dos manos, un trasto. Las matemáticas del mudancero.'); return; } if (load + it.s > CAP) { I.say(null, `No cabe: ${it.n} ocupa ${it.s} y quedan ${CAP - load}.`); I.sfx('empty'); return; } hand = it; it.gone = true; it.mesh.visible = false; I.removeUse(it.use); I.sfx('pickup'); G.player.walkMode = it.s >= 3; G.hud?.notify?.(`Llevas {${it.n}}${it.s >= 3 ? ' · pesa: vas despacio' : ''}`, 2200); };
  const tail = () => { const h = van.heading, l = (van.length || 5) / 2 + 0.9; return { x: van.position.x - Math.sin(h) * l, z: van.position.z - Math.cos(h) * l, y: 0 }; };
  return {
    intro: M.extraBest.mudanza ? null : [
      ['Berta', 'Un cliente se separa y quiere sacar lo suyo antes de que vuelva el cuñado. La casa está abierta, la furgoneta enfrente.'], ['Daniel', '¿Qué casa?'],
      ['Berta', 'Hay dos con un flamenco en la puerta. La suya es la del tímido: el que le da la espalda a la calle.'], ['Berta', 'No cabe todo. Coge lo que valga, no lo que brille. Eso ya te lo enseñé.'],
    ],
    start() { run.quiet = true; daylight(G, 7, 19, 16); M._fadeTo(() => { setup(); const q = van ? beside(van, -3.4) : park, f = W.collideAt(q.x, q.z, 0.4, 0); M._goto({ x: f.x, z: f.z, y: 0, heading: Math.atan2(good.ox - q.x, good.oz - q.z) }); }, { title: 'MUDANZA EXPRÉS', sub: 'Dos casas, dos flamencos y un cuñado en camino', then: () => { go('casa'); M._timerStart(175, 'VUELVE EL CUÑADO', () => { if (stage === 'casa') M._failStory('El cuñado ha vuelto. Y ha pedido que le dejes el sofá donde estaba'); }); G.hud?.help?.('La casa buena es la del {flamenco que da la espalda} a la calle', 7000); } }); },
    update(dt) {
      t += dt; talk.tick(dt); if (!stage) return; const P = G.player, sp = W.space?.id; if (!M._vehOk(van)) { M._failStory('La furgoneta ya no es una furgoneta. Es una mudanza en sí misma'); return; }
      if (stage === 'casa') {
        const bar = `Furgón ${load}/${CAP} · ${formatMoney(value)}`; M._goldTarget = null;
        if (sp && sp === good.id) { if (!inside && !I.busy) { inside = true; furnish(); M._hideCps(); M._sayOnce('dentro', [['Daniel', 'Siete trastos y nueve huecos. Esto es como la vida, pero con jamón.']]); } M.target = null; M.objective = hand ? `Saca {${hand.n}} a la furgoneta · ${bar}` : `Elige qué te llevas · ${bar}`; }
        else if (sp && sp === bad.id) {
          if (!granny && !I.busy && I.room) { const q = I.spot(bad.id, 0.3, 2.6, PI); for (const p of [...I.room.peds]) { I.room.peds.splice(I.room.peds.indexOf(p), 1); N.remove(p); } granny = N.spawnPed(q.x, q.z, { y: q.y, arch: 'elder', look: N.makeLook('elder', { female: true, dress: true, dressCol: '#8a5fb0', hairStyle: 'B' }), heading: q.heading, idle: 'argue', persistent: true, keep: true }); if (granny) { granny.room = { name: 'Doña Encarna', lines: ['¡La del flamenco tímido es la otra! ¡El mío es muy sociable!'], idle: 'argue', fixed: true }; I.room.peds.push(granny); }
            wrong++; if (M.timer) M.timer.left = Math.max(15, M.timer.left - 20); G.hud?.notify?.('Casa equivocada {−20 s}', 2600); G.audio?.play?.('fail', { volume: 0.4 }); M._sayNow([['Doña Encarna', wrong > 1 ? '¿Otra vez usted? Siéntese y le hago un café, que así acabamos antes.' : '¡Mi flamenco mira a la calle porque es cotilla! ¡El tímido es el de al lado!']]); if (wrong >= 3) { M._failStory('Doña Encarna te ha adoptado. No puedes irte sin merendar'); return; } }
          M.objective = 'Aquí {no es}. Sal y busca el otro flamenco'; M.target = null;
        } else if (!sp) {
          if (inside || granny) { if (inside && !I.busy) for (const it of items) if (it.mesh) { it.mesh.visible = false; } if (!I.busy) { inside = false; granny = null; } }
          const q = tail(); if (hand) { M._cp(0, q.x, q.z, undefined, 1.4); M.target = q; M.objective = `Mete {${hand.n}} en la furgoneta · ${bar}`; if (M._playerIn(van) || !P.vehicle && hyp(P.position.x - q.x, P.position.z - q.z) < 2.5) { load += hand.s; value += hand.v; done++; G.audio?.play?.('door', { position: van.position }); G.hud?.notify?.(`Cargado: {${hand.n}} · ${CAP - load === 1 ? 'queda 1 hueco' : `quedan ${CAP - load} huecos`}`, 2400); hand = null; P.walkMode = was; if (load >= CAP - 0) M._say([['Daniel', 'Llena. Si respiro dentro, no cierra.']]); } }
          else { M._hideCps(); M._goldTarget = done ? van : null; M.target = done ? van.position : mid; if (!done && !P.vehicle) for (const [k, f] of flam.entries()) if (hyp(P.position.x - f.position.x, P.position.z - f.position.z) < 9) M._sayOnce('fl' + k, [['Daniel', k ? 'Este flamenco me está mirando. De arriba abajo.' : 'Este ni me mira. Le da la espalda a la calle entera.', 2600]]); M.objective = done ? `Vuelve a por más o {arranca} · ${bar}` : 'Entra en la casa del {flamenco tímido}'; if (M._playerIn(van) && done) { M._timerStop(); for (const f of flam) f.visible = false; go('lleva'); M._goldTarget = null; M._say([['Daniel', 'Me llevo esto. El resto, que se lo repartan los cuñados.']]); return; } if (M._playerIn(van) && !done) talk.say('vacia', 'Berta', ['La furgoneta vacía ya sé que anda. Llena, por favor.']); }
        }
      } else if (stage === 'lleva') {
        if (!M._playerIn(van)) { M.objective = 'Vuelve a la {furgoneta}'; M.target = van.position; M._goldTarget = van; if (hyp(P.position.x - van.position.x, P.position.z - van.position.z) > 90) M._failStory('Has abandonado los muebles. Ellos nunca lo harían'); return; }
        M._goldTarget = null; M._cp(0, dest.x, dest.z, undefined, 3.6); M.target = dest; M.objective = `Lleva los trastos a la {casa nueva} · ${formatMoney(value)}`; if (t > 5) talk.say('carga', 'Daniel', ['Algo ha hecho «cuac» ahí detrás. Espero que sea la porcelana.', 'Despacio en las curvas, que ahí detrás todo tiene dueño y opinión.']);
        if (hyp(van.position.x - dest.x, van.position.z - dest.z) < 6.5 && Math.abs(van.speed) < 3) { const k = clamp(van.health / 1000, 0.4, 1), pay = Math.round((250 + value * 0.6 * k) / 10) * 10, b = M.extraBest.mudanza || 0, rec = value > b; if (rec) M.extraBest.mudanza = value; M._passStory(pay + (b ? 0 : run.def.reward), [['Berta', value > 1300 ? 'Ni un trasto malo. Tienes ojo, niño. El busto da miedo.' : 'El cliente está contento. Se ha abrazado a la cafetera.']], `Mudanza exprés · Carga tasada en ${formatMoney(value)}${rec && b ? ' · Récord' : ''}`); }
      }
    },
    cleanup() { G.player.walkMode = was; for (const it of items) if (it.use) I.removeUse(it.use); K.clear(); M._goldTarget = null; },
  };
}

// ================================================================================================ extra · Socorro en el agua
function rescate(M, run) {
  const G = M.G, W = G.world, A = G.aircraft, N = G.npcs, K = G.story2.kit, talk = new Chatter(M, 8), P0 = { x: 552, z: 330 }, home = W.helipads.find((p) => p.id === 'hospital');
  let stage = '', t = 0, v = null, fl = null, ferry = null, girl = null, x = 0, z = 0, vx = 0, vz = 0, hook = 0, fz = 0, rope = null, sling = null, held = false, off = 0, spin = 0, wave = 0;
  const go = (s) => { stage = run.stage = s; t = 0; }, FX = 564;
  const scene = () => { x = P0.x; z = P0.z; vx = 0; vz = 0; hook = 0; fl = K.put('flamenco', x, 0, z, 0.6); ferry = K.put('ferry', FX, 0.4, z - 560, 0); fz = z - 560; girl = M._spawnPed(x, z, { y: 0.3, arch: 'tourist', look: N.makeLook('tourist', { female: true, hat: 'sunhat', glasses: true, bag: false, shorts: true }), idle: 'wave', health: 300 }); if (girl) { girl.controller = () => { girl.ai.move = null; }; girl.arrowY = 3.2; } };
  return {
    intro: M.extraBest.rescate ? null : [['Socorrista', '¿Usted pilota el Cachalote? Hay una turista a la deriva en un flamenco hinchable. Lleva media hora saludando.'], ['Daniel', '¿Pide ayuda?'], ['Socorrista', 'Pide un mojito. Pero el transbordador de las cinco pasa justo por ahí, y ese no frena ni por flamencos.'], ['Socorrista', 'Póngase encima, baje la cuerda y no se acerque demasiado: el aire de la hélice se los lleva.']],
    places: true,
    start() {
      run.quiet = true;
      if (run.from?.name === 'La turista') { daylight(G, 8, 18.5, 16.8); v = M._spawnVeh('heliPesado', P0.x, P0.z, -HP, { y: 40, heading: -HP }); if (v) { A.launch(v, { speed: 0 }); M._board(v); } scene(); fz = P0.z + 60; if (girl) { girl.controller = null; N.seatPed(girl, v, 1); } go('vuelve'); return; }
      M._fadeTo(() => { daylight(G, 8, 18.5, 16.8); v = M._spawnVeh('heliPesado', 430, 470, 2.4, { y: 46, heading: 2.4 }); if (v) { A.launch(v, { speed: 0 }); M._board(v); } scene(); }, { title: 'SOCORRO EN EL AGUA', sub: 'Un flamenco, una turista y un transbordador puntual', then: () => { go('busca'); M._timerStart(95, 'TRANSBORDADOR', () => { if (stage === 'busca') M._failStory('El transbordador ha llegado puntual. El flamenco ya no hace pie'); }); } }); },
    update(dt) {
      t += dt; talk.tick(dt); if (!stage || stage === 'fin') return; if (!M._vehOk(v)) { M._failStory('El Cachalote ha vuelto a su medio natural'); return; }
      if (!M._playerIn(v)) { off += dt; M.objective = 'Vuelve al {Cachalote}'; M.target = v.position; M._goldTarget = v; if (!v.air.onGround || off > 20) M._failStory('El Cachalote se ha quedado solo. Y la turista, más'); return; } M._goldTarget = null; off = 0;
      const p = v.position, y = v.y;
      if (stage === 'busca') {
        // wind of the rotor: pushes the float away when he comes low from one side
        const dx = x - p.x, dz = z - p.z, d = hyp(dx, dz), blow = y < 17 && d < 26 && d > 2.2 ? (1 - d / 26) * (1 - y / 22) * 2.6 : 0; vx += (dx / (d || 1)) * blow * dt; vz += (dz / (d || 1)) * blow * dt; vx = damp(vx, 0.1, 0.7, dt); vz = damp(vz, -0.12, 0.7, dt); x = clamp(x + vx * dt, 505, 590); z += vz * dt; spin += (blow * 0.35 + 0.05) * dt; wave += dt;
        const bob = Math.sin(wave * 1.7) * 0.12; fl.position.set(x, bob, z); fl.rotation.set(Math.sin(wave * 1.3) * 0.05, 0.6 + spin, Math.sin(wave * 1.9) * 0.05); if (girl) { girl.position.set(x, 0.22 + bob, z); girl.heading = Math.atan2(p.x - x, p.z - z); girl.groundY = 0.22 + bob; }
        fz += 560 / 95 * dt; ferry.position.set(FX, 0.4 + Math.sin(wave * 0.8) * 0.15, fz); if (M.timer && M.timer.left < 26) M._sayOnce('sirena', [['Transbordador', '¡TUUUUUT! Señores pasajeros, a babor pueden ver un flamenco. Por poco tiempo.', 3400]]); if (M.timer && M.timer.left < 25 && !fl.horn) { fl.horn = 1; G.audio?.play?.('horn', { position: { x: FX, y: 4, z: fz }, volume: 1, pitch: 0.35 }); }
        const lo = 8, hi = 15, inY = y > lo && y < hi, ok = d < 4.6 && inY && v.velocity.length() < 5; hook = clamp(hook + (ok ? dt / 4.2 : -dt / 5), 0, 1); K.window({ x, z, lo, hi, r: 5 }, ok ? 2 : d < 6 ? 1 : 0); M.target = { x, z }; M._arrowTargets = null;
        M.objective = ok ? `¡Quieto! Está {agarrándose} ${M._bar(hook, 6)}` : d > 40 ? 'Vuela hasta el {flamenco}' : y >= hi ? `Baja a {${lo}–${hi} m} · vas a ${Math.round(y)}` : y <= lo ? `Sube a {${lo}–${hi} m} · vas a ${Math.round(y)}` : 'Colócate justo {encima}';
        if (blow > 0.35) talk.say('aire', 'Turista', ['¡Uy! ¡Qué aire más bueno! ¡Me voy a Portugal!', '¡Más despacio, que se me vuela el sombrero! ¡Y yo detrás!', '¡Hola! ¡Adiós! ¡Hola!'], 7);
        // the rope: down to her hands in the first third of the time, then up with her
        if (hook > 0.01) {
          if (!rope) { rope = K.put('cuerda'); sling = K.put('eslinga'); } const u = clamp(hook / 0.34, 0, 1), up = clamp((hook - 0.34) / 0.66, 0, 1), top = y + 0.35, gy = lerp(0.24 + bob, top - 2.9, up * up * (3 - 2 * up)), end = up > 0 ? gy + 1.95 : lerp(top - 0.4, 2.2 + bob, u);
          const gx = lerp(x, p.x, up), gz = lerp(z, p.z, up), len = Math.max(0.1, top - end); _p0.set(gx - p.x, end - top, gz - p.z).normalize(); rope.visible = sling.visible = true; rope.position.set(p.x, top, p.z); rope.quaternion.setFromUnitVectors(_p1.set(0, 1, 0), _p0); rope.scale.set(1, len, 1); sling.position.set(lerp(p.x, gx, 1), end - 0.75, lerp(p.z, gz, 1));
          if (girl) { if (up > 0) { girl.position.set(gx, gy, gz); girl.groundY = gy; if (!held) { held = true; N.setIdle?.(girl, 'handsUp'); } } else if (held) { held = false; N.setIdle?.(girl, 'wave'); } }
        } else if (rope) rope.visible = sling.visible = false;
        if (hook >= 1) { M._timerStop(); K.window(null); if (rope) rope.visible = sling.visible = false; N.seatPed(girl, v, 1); G.audio?.play?.('pickup'); M.burst.emit(x, 1, z, 40, '#ff6fa3', 6, 5); go('vuelve'); M._checkpoint('La turista', {}); M._sayNow([['Turista', '¡Qué servicio! En mi hotel el ascensor tarda más. ¿Y el flamenco?'], ['Daniel', 'El flamenco sabe nadar.'], ['Turista', 'Se llama Ernesto.']]); }
      } else if (stage === 'vuelve') {
        fz += 6 * dt; if (ferry) ferry.position.z = fz; const d = hyp(p.x - home.x, p.z - home.z); M.target = home; M._cp(0, home.x, home.z, undefined, 7, home.y); M.objective = 'Llévala al tejado del {hospital}' + (d < 90 ? ` · ${Math.round(y - home.y)} m` : ''); if (t > 9) talk.say('charla', 'Turista', ['Yo solo quería broncearme un poco más al este.', '¿Eso de ahí es Cuba? ¿No? ¿Y eso?', 'Voy a ponerle una reseña. ¿Con cuántas hélices?'], 11);
        if (v.air.onGround && d < 8.5 && Math.abs(y - home.y) < 1.8) { N.unseatPed(girl); const b = M.extraBest.rescate || 0, s = Math.round(run.t), rec = !run.from && (!b || s < b); if (rec) M.extraBest.rescate = s; go('fin'); M._hideCps(); M._passStory(b ? 350 + (rec ? 200 : 0) : run.def.reward, [['Turista', '¿Y el mojito?'], ['Daniel', 'En urgencias se lo preparan. Con suero.']], `Socorro en el agua · ${s} s${rec && b ? ' · Récord' : ''}`); }
      }
    },
    cleanup() { if (girl && !girl.removed) { if (girl.seat || girl.position.y < 5) M._drop(girl); } K.clear(); },
  };
}

// ================================================================================================ extra · Tinta en el cielo
// Closed drawings on a level plane, in metres round the middle of the bay. The hand has to stay within reach of the line with the smoke on
const FIGURAS = [
  { id: 'sol', n: 'El sol', pts: () => ring(64, (a) => [Math.sin(a) * 230, Math.cos(a) * 230]), say: 'Un círculo. El sol. Lo dibuja hasta un niño. Bueno, un niño con licencia.' },
  { id: 'ocho', n: 'El infinito', pts: () => ring(96, (a) => [Math.sin(a) * 340, Math.sin(a * 2) * 185]), say: 'Un ocho tumbado. El infinito, o unas gafas. No me lo personalice.' },
  { id: 'gota', n: 'La medusa', pts: () => ring(110, (a) => { const r = 235 + 62 * Math.cos(a * 4); return [Math.sin(a) * r, Math.cos(a) * r]; }), say: 'Y la medusa de Doña Olvido. Cuatro jorobas. Redondeadas, que luego me llama.' },
];
const ring = (n, f) => Array.from({ length: n }, (_, i) => f(i / n * TAU));
function acrobacia(M, run) {
  const G = M.G, A = G.aircraft, K = G.story2.kit, C = { x: 760, z: 420, y: 130 }; let k = run.from?.data.k || 0, tot = run.from?.data.tot || 0, v = null, L = null, i = 0, stage = '', t = 0, sum = 0, n = 0, trace = [], lost = 0, sheet = run.data.album = run.from?.data.sheet?.slice() || [], tick = 0, smoke = 0;
  const go = (s) => { stage = run.stage = s; t = 0; }, at = (j) => { const q = L[(j + L.length) % L.length]; return { x: C.x + q[0], y: C.y, z: C.z + q[1] }; };
  const begin = () => {
    const F = FIGURAS[k]; L = F.pts(); i = 0; sum = 0; n = 0; trace = []; lost = 0; smoke = 0; go('espera');
    M._fadeTo(() => { daylight(G, 7, 18.3, 15); if (v && !v.removed) { G.player.exitVehicle?.(true); G.vehicles.remove(v); } const a = at(0), b = at(2), h = Math.atan2(b.x - a.x, b.z - a.z); v = M._spawnVeh('acrobata', a.x - Math.sin(h) * 190, a.z - Math.cos(h) * 190, h, { y: C.y, heading: h, livery: k % 2 }); if (v) { A.launch(v, { speed: 50 }); M._board(v); } }, { title: F.n.toUpperCase(), sub: `Dibujo ${k + 1} de 3 · con el humo encendido y sin salirte de la línea`, hold: 1.4, then: () => { go('vuela'); if (k) M._checkpoint(F.n, { k, tot, sheet: sheet.slice() }); M._say([['Prat', F.say]]); G.hud?.help?.(`[${M._k('humo')}] enciende el humo. Sigue los {anillos} a ${C.y} m`, 7000); } });
  };
  // the drawing as Prat sees it from the ground: the model in dots, what came out in ink
  const paint = (F, score) => { const cv = document.createElement('canvas'); cv.width = 300; cv.height = 220; const c = cv.getContext('2d'), g = c.createLinearGradient(0, 0, 0, 220), S = 0.27, X = (q) => 150 + q[0] * S, Y = (q) => 110 + q[1] * S; g.addColorStop(0, '#5aa9dc'); g.addColorStop(1, '#cfe7ef'); c.fillStyle = g; c.fillRect(0, 0, 300, 220); c.setLineDash([3, 6]); c.strokeStyle = '#ffffffaa'; c.lineWidth = 2; c.beginPath(); F.pts().forEach((q, j) => (j ? c.lineTo(X(q), Y(q)) : c.moveTo(X(q), Y(q)))); c.closePath(); c.stroke(); c.setLineDash([]); c.lineCap = 'round'; c.lineJoin = 'round'; for (const [w, col] of [[11, 'rgba(255,79,154,.35)'], [5, '#ff4f9a']]) { c.lineWidth = w; c.strokeStyle = col; c.beginPath(); let on = false; for (const q of trace) { if (!q) { on = false; continue; } if (on) c.lineTo(X(q), Y(q)); else c.moveTo(X(q), Y(q)); on = true; } c.stroke(); } return { cv, caption: `${F.n} · ${score}/100` }; };
  return {
    intro: M.extraBest.tinta ? null : [['Prat', 'De joven escribía en el cielo el nombre de mi novia. Encarnación. Tres depósitos.'], ['Daniel', '¿Y se casaron?'], ['Prat', 'Se casó con un tal Luis. Hoy, tres dibujos sobre la bahía. Yo los miro desde aquí.']],
    places: true,
    start() { begin(); },
    update(dt) {
      t += dt; if (stage === 'espera' || !stage) return; const F = FIGURAS[k]; if (!M._vehOk(v)) { M._failStory('El dibujo ha salido movido. Y la Libélula, también'); return; }
      if (stage === 'vuela') {
        if (!M._playerIn(v)) { M._failStory('Has soltado el lápiz en pleno dibujo'); return; } const p = v.position, a = v.air, step = 6; let q = at(i), q2 = at(i + step);
        // next point of the line: move on when it is behind him
        let best = i, bd = 1e9; for (let j = i; j <= Math.min(L.length, i + 5); j++) { const o = at(j), d = hyp(o.x - p.x, o.z - p.z); if (d < bd) { bd = d; best = j; } } const e = hyp(bd, (v.y - C.y) * 0.8), began = i > 0 || bd < 40; if (best > i && bd < 95) { i = best; }
        if (began) { if ((tick += dt) > 0.12) { tick = 0; trace.push(a.smoke ? [p.x - C.x, p.z - C.z] : null); const s = a.smoke ? clamp(1 - Math.max(0, e - 7) / 48, 0, 1) : 0; sum += s; n++; } smoke = a.smoke ? 0 : smoke + dt; }
        const nx = Math.min(L.length, i + step), o = at(nx), o2 = at(nx + step), o3 = at(nx + 1); M._ring(0, { ...o, h: Math.atan2(o3.x - at(nx - 1).x, o3.z - at(nx - 1).z) }, { r: 13, color: a.smoke ? '#ff4f9a' : '#2de2e6' }); M._ring(1, nx + step <= L.length ? { ...o2, h: Math.atan2(at(nx + step + 1).x - at(nx + step - 1).x, at(nx + step + 1).z - at(nx + step - 1).z) } : null, { r: 13, color: '#ffffff', fill: false }); M.target = o; void q; void q2;
        lost = bd > 150 || Math.abs(v.y - C.y) > 90 ? lost + dt : 0; if (lost > 7) { M._failStory('Te has salido del papel. Y casi del país'); return; }
        const sc = n ? Math.round(sum / n * 100) : 100; M.objective = !a.smoke && !a.onGround ? `Enciende el {humo} con ${M._k('humo')}` : `{${F.n}} ${Math.round(Math.min(1, i / L.length) * 100)} % · Trazo ${sc}/100` + (Math.abs(v.y - C.y) > 14 ? ` · ${v.y > C.y ? 'baja' : 'sube'} ${Math.round(Math.abs(v.y - C.y))} m` : '');
        if (i >= L.length - 1) {
          const score = n ? Math.round(sum / n * 100) : 0; tot += score; sheet[k] = paint(F, score); K.card(sheet[k].cv, sheet[k].caption, 4200); G.audio?.play?.('checkpoint'); M._hideRings(); go('mira');
          M._say([['Prat', score > 80 ? ['Eso es un sol. Me he quitado la gorra.', 'Infinito perfecto. Se me ha hecho corto.', 'La medusa. A Doña Olvido le va a gustar y no lo va a decir.'][k] : score > 45 ? 'Se reconoce. Con cariño y guiñando el ojo que me queda.' : ['Bonita patata.', 'Eso es un tres con hipo.', 'Parece un huevo en una pelea.'][k]]]);
        }
      } else if (stage === 'mira') {
        M.objective = `Total: {${tot}} de ${(k + 1) * 100}`; M.target = null; if (t < 4.6) return; if (++k < 3) { begin(); return; }
        const b = M.extraBest.tinta || 0, rec = tot > b; if (tot < 120) { k = 2; M._failStory(`${tot} puntos de 300. La bahía ha pedido una goma de borrar`); return; } if (rec) M.extraBest.tinta = tot; go('fin'); K.sheet(sheet); M._later2(7, () => K.sheet(null)); const S = sheet; M._passStory(b ? 300 + (rec ? 250 : 0) : run.def.reward, [['Prat', tot > 240 ? 'Los cuelgo en el aeroclub. Al lado de Encarnación, que salió movida.' : 'Arte moderno. En el museo cobran por cosas peores.']], `Tinta en el cielo · ${tot} de 300 puntos${rec && b ? ' · Récord' : ''}`); K.sheet(S);
      }
    },
    cleanup() { if (v && !v.removed) v.air.smoke = false; K.clear(); },
  };
}

// ================================================================================================ the module
export class Story2 {
  constructor(G) { this.G = G; this._t = 0; this.lessons = LESSONS; this.roofs = ROOFS; }
  init() {
    const G = this.G, M = G.missions, I = G.interiors, C = G.club, W = G.world;
    if (!M?.addStory || !I || !C || !W?.doorById?.('club')) return;
    this.ear = new Oido(G); this.kit = new Kit(G, M); this.fire = new Fuego(G);
    G.events.on('ready', () => { try { this.kit.warm(); } catch (e) { console.warn('[story2 warm]', e); } });
    // shots fired by Daniel, for the missions that forbid them
    G.events.on('shot', (e) => { if (M.run && (e?.shooter === 'player' || e?.shooter === G.player)) M.run.data.shots = (M.run.data.shots || 0) + 1; });
    // ---- people who give work
    const pd = C.at(-17.3, 10.9, 0, 0, { via: 'clubBack' }), pe = C.at(-19.1, 9.9); pd.ped = { x: pe.x, z: pe.z };
    M.addGiver('perla', pd, { name: 'Doña Olvido', speaker: 'Olvido', idle: 'armsCrossed', look: () => look(G, 'perla') });
    const bd = I.spot('aeroclub', 1.7, 7.6, 0), be = I.spot('aeroclub', 3.4, 7.5, 0); bd.ped = { x: be.x, z: be.z };
    M.addGiver('baldo', bd, { name: 'Comandante Prat', speaker: 'Prat', look: () => look(G, 'baldo') });
    // ---- extras
    M.addExtra({ id: 'vuelo_anillos', title: 'Escuela de vuelo', giver: 'baldo', reward: 0, repeat: true, foot: true, places: true, spot: I.spot('aeroclub', -4.4, 2.0, PI), label: 'Escuela de vuelo' }, vuelo);
    const hp = W.places?.heliport || { x: 296, z: 742 };
    M.addExtra({ id: 'aterrizaje', title: 'Donde caiga', reward: 1500, repeat: true, foot: true, places: true, spot: { x: hp.x + 6, z: hp.z - 1.5 }, label: 'Donde caiga: siete azoteas' }, aterrizaje);
    M.addExtra({ id: 'ronda', title: 'Baile de la Medusa', reward: 1200, repeat: true, foot: true, places: true, spot: C.at(-7.9, 9.6, 0.6, HP), label: 'Baile de la Medusa', confirm: 'retar a los bailarines de la casa', when: () => C.open && !(C.inside && C.show) }, ronda);
    M.addExtra({ id: 'carga', title: 'Correo nocturno', giver: 'baldo', reward: 7500, repeat: true, foot: true, places: true, spot: I.spot('aeroclub', -2.2, 7.4, 0), label: 'Correo nocturno' }, carga);
    const free = (x, z, r = 30) => M._findSpot(x, z, (a, b) => M._free(a, b, 1.6) && !W.isRoad(a, b) && !W.isWater(a, b), r), rent = W.doorById('heliport');
    M.addExtra({ id: 'paracaidas', title: 'Puntería', reward: 1800, repeat: true, foot: true, places: true, spot: free(-190, 896), label: 'Puntería: saltos en paracaídas' }, paracaidas);
    M.addExtra({ id: 'taxi_aereo', title: 'Aerotaxi Palmera', reward: 600, repeat: true, foot: true, places: true, spot: free((rent?.ox ?? 296) - 9, (rent?.oz ?? 744) - 1), label: 'Aerotaxi Palmera' }, taxi_aereo);
    M.addExtra({ id: 'mudanza', title: 'Mudanza exprés', reward: 700, repeat: true, foot: true, places: true, spot: free(-404, -166), label: 'Mudanza exprés' }, mudanza);
    M.addExtra({ id: 'rescate', title: 'Socorro en el agua', reward: 2000, repeat: true, foot: true, places: true, spot: free(446, 400), label: 'Socorro en el agua' }, rescate);
    M.addExtra({ id: 'acrobacia', title: 'Tinta en el cielo', reward: 2200, repeat: true, foot: true, places: true, spot: free(-140, 896), label: 'Tinta en el cielo: humo de colores' }, acrobacia);
    for (const d of M.extras) if (d.trigger?.space) { const o = d.trigger.obj.userData; o.h = 1.8; o.beam.scale.y = 1.8; }
  }
  update(dt) {
    this.fire?.update(dt); if ((this._t -= dt) > 0) return; this._t = 0.4;
    // Olvido is in one place at a time: while she waits in her dressing room, the one of the office is away (but she still sings)
    const M = this.G.missions, C = this.G.club; if (!C?.inside || !M) return;
    const there = !!M.contacts.perla?.ped && !M.contacts.perla.ped.removed, on = !there || C.show?.id === 'perla';
    if (C._perlaOn !== on) C.setPerla(on);
  }
}
