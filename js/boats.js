// Boats you can take out to sea. Plugs in through vehicles.registerType like the aircraft: they live in vehicles.list (enter,
// damage, bullets, radar) with v.boat set, and this module moves and draws them.
//   boats.list · boats.spawn(type, x, z, heading, opts) · boats.moorings · boats.dash(v) (read through vehicles.dash)
// Fuel: v.fuel in % of the tank, as in the cars; v.dry when there is none left. Any mooring has a hose. With the tank empty he rows.
// Own hulls and names: Marejada 23 (speedboat), Salpicón (water scooter), La Paciencia (fishing boat).
import * as THREE from 'three';
import { CAYO } from './layout.js';
import { clamp, damp, lerp, makeRng, smoothstep, wrapAngle, TAU } from './util.js';

const WATER_Y = -0.6;
const LIMIT = { x1: 1110, z0: -640, z1: 1130 }; // open sea ends here: the engine cuts back and the current turns the bow
const DEF = {
  lancha: { names: ['Marejada 23'], L: 7, W: 2.4, H: 1.5, mass: 1500, top: 25, acc: 8.5, turn: 1.15, plane: 0.13, lean: 0.022, seat: [0.42, 0.95, -0.2], engine: { y: 0.8, z: -3.3 }, rev: [750, 5800], tank: 180, cv: 225, burn: 55, colors: ['#e8443a', '#1aa6a0', '#f2a33a'], wake: 1.5 },
  motoagua: { names: ['Salpicón'], L: 3.1, W: 1.15, H: 1.1, mass: 380, top: 23, acc: 10.5, turn: 1.7, plane: 0.15, lean: 0.032, seat: [0, 0.86, -0.42], engine: { y: 0.6, z: -1.2 }, rev: [1100, 8000], tank: 60, cv: 130, burn: 38, colors: ['#ff5d8f', '#ffd23f', '#2de2e6'], wake: 0.8 },
  pesquero: { names: ['La Paciencia'], L: 9.4, W: 3.2, H: 3.4, mass: 7000, top: 10.5, acc: 2.4, turn: 0.6, plane: 0.03, lean: 0.012, seat: [0, 1.35, 0.35], engine: { y: 1.3, z: -2.6 }, rev: [450, 2400], tank: 400, cv: 160, burn: 60, colors: ['#2f7f8f'], wake: 2.2 },
};
// pier slots: port side (+x local) against the planks; the others wait off the beach, a short swim away
const SLOTS = [
  ['lancha', 500, 103.45, Math.PI / 2], ['pesquero', 489.4, 103.85, Math.PI / 2], ['motoagua', 494, 89.25, -Math.PI / 2],
  ['motoagua', 474.5, 246, Math.PI / 2], ['motoagua', 474.5, -210, Math.PI / 2], ['lancha', 477, 742, Math.PI / 2], ['motoagua', 668, 440, -Math.PI / 2], ['lancha', 760, 524, Math.PI / 2],
];

const _c = new THREE.Color(), _m = new THREE.Matrix4(), _e = new THREE.Euler();

// merges coloured primitives into one geometry
class Shape {
  constructor() { this.p = []; this.n = []; this.c = []; }
  add(g, color, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
    g = g.index ? g.toNonIndexed() : g; g.applyMatrix4(_m.makeRotationFromEuler(_e.set(rx, ry, rz)).setPosition(x, y, z)); if (!g.attributes.normal) g.computeVertexNormals();
    _c.set(color); this.p.push(...g.attributes.position.array); this.n.push(...g.attributes.normal.array);
    for (let i = 0; i < g.attributes.position.count; i++) this.c.push(_c.r, _c.g, _c.b);
    return this;
  }
  box(w, h, d, color, x, y, z, rx, ry, rz) { return this.add(new THREE.BoxGeometry(w, h, d), color, x, y, z, rx, ry, rz); }
  // lofted hull: stations [z, half beam at the deck, deck height, half beam at the chine, chine height, keel height]
  hull(st, side, bottom, deck, band) {
    const quad = (a, b, c, d, col) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c, ...a, ...c, ...d], 3)); g.computeVertexNormals(); this.add(g, col); };
    const mix = (a, b, t) => a.map((v, i) => lerp(v, b[i], t));
    for (let i = 0; i < st.length - 1; i++) for (const s of [1, -1]) {
      const pt = (q) => ({ k: [0, q[5], q[0]], c: [s * q[3], q[4], q[0]], g: [s * q[1], q[2], q[0]] }), A = pt(st[i]), B = pt(st[i + 1]);
      const face = (a, b, c, d, col) => (s > 0 ? quad(a, b, c, d, col) : quad(d, c, b, a, col));
      face(A.k, A.c, B.c, B.k, bottom);
      const a1 = mix(A.c, A.g, 0.66), b1 = mix(B.c, B.g, 0.66), a2 = mix(A.c, A.g, 0.86), b2 = mix(B.c, B.g, 0.86);
      face(A.c, a1, b1, B.c, side); face(a1, a2, b2, b1, band); face(a2, A.g, B.g, b2, side);
      if (deck && st[i][0] >= deck.from) face(A.g, [0, st[i][2] + 0.05, st[i][0]], [0, st[i + 1][2] + 0.05, st[i + 1][0]], B.g, deck.color);
    }
    const q = st[0]; for (const s of [1, -1]) { const a = [0, q[5], q[0]], b = [s * q[3], q[4], q[0]], c = [s * q[1], q[2], q[0]], d = [0, q[2], q[0]]; if (s > 0) quad(d, c, b, a, side); else quad(a, b, c, d, side); }
    return this;
  }
  geo() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.computeBoundingSphere(); return g; }
}
const cyl = (a, b, h, s = 10) => new THREE.CylinderGeometry(a, b, h, s);

const BUILD = {
  lancha(c) {
    const S = new Shape(), G = new Shape(), W = '#f6f2e8';
    S.hull([[-3.4, 1.12, 0.62, 0.95, -0.05, -0.32], [-1.6, 1.2, 0.64, 1.0, -0.05, -0.36], [0.4, 1.18, 0.7, 0.94, 0.0, -0.36], [1.8, 0.95, 0.8, 0.66, 0.1, -0.28], [2.8, 0.55, 0.92, 0.3, 0.3, -0.05], [3.5, 0.03, 1.02, 0.02, 0.72, 0.55]], W, '#c9503f', { from: 0.4, color: W }, c);
    S.box(2.0, 0.06, 3.9, '#b98a5c', 0, 0.12, -1.5); // cockpit sole, sunk between the gunwales
    for (let i = 0; i < 7; i++) S.box(0.02, 0.01, 3.9, '#6e4a2e', -0.9 + i * 0.3, 0.155, -1.5);
    for (const s of [-1, 1]) S.box(0.12, 0.5, 3.9, W, s * 1.02, 0.36, -1.5).box(0.16, 0.05, 3.9, c, s * 1.1, 0.68, -1.5);
    S.box(2.0, 0.5, 0.12, W, 0, 0.36, 0.42).box(1.9, 0.34, 0.5, W, 0, 0.72, 0.3, -0.15).box(0.55, 0.16, 0.03, '#15181c', 0.42, 0.78, 0.03, -0.3);
    S.add(new THREE.TorusGeometry(0.17, 0.022, 6, 18), '#20242a', 0.42, 0.86, -0.08, -0.5);
    for (const x of [-0.42, 0.42]) S.box(0.52, 0.32, 0.5, c, x, 0.3, -0.62).box(0.52, 0.55, 0.12, W, x, 0.62, -0.9, -0.12).box(0.44, 0.45, 0.13, c, x, 0.62, -0.89, -0.12);
    S.box(1.9, 0.34, 0.55, W, 0, 0.32, -2.6).box(1.8, 0.09, 0.52, c, 0, 0.53, -2.6).box(1.8, 0.4, 0.12, c, 0, 0.72, -2.9, -0.15);
    S.box(0.46, 0.62, 0.55, '#23272d', 0, 0.86, -3.62).box(0.48, 0.12, 0.57, c, 0, 0.98, -3.62).box(0.2, 0.9, 0.3, '#3a4048', 0, 0.12, -3.62);
    for (const s of [-1, 1]) for (const z of [1.3, 2.3]) S.add(cyl(0.02, 0.02, 0.3, 6), '#d8dde0', s * (z < 2 ? 0.95 : 0.66), 1.02, z);
    for (const s of [-1, 1]) S.add(cyl(0.02, 0.02, 1.12, 6), '#d8dde0', s * 0.81, 1.17, 1.8, Math.PI / 2, s * -0.28, 0);
    G.add(new THREE.PlaneGeometry(1.7, 0.5), '#ffffff', 0, 1.1, 0.42, -0.65).add(new THREE.PlaneGeometry(0.7, 0.42), '#ffffff', 0.93, 1.06, 0.05, 0, Math.PI / 2 - 0.2).add(new THREE.PlaneGeometry(0.7, 0.42), '#ffffff', -0.93, 1.06, 0.05, 0, Math.PI / 2 + 0.2);
    return [S, G];
  },
  motoagua(c) {
    const S = new Shape(), D = '#22262c';
    S.hull([[-1.5, 0.46, 0.38, 0.42, 0.0, -0.18], [-0.5, 0.55, 0.4, 0.48, 0.0, -0.22], [0.5, 0.5, 0.46, 0.42, 0.04, -0.2], [1.1, 0.32, 0.56, 0.2, 0.18, -0.02], [1.55, 0.03, 0.62, 0.02, 0.45, 0.35]], '#f6f2e8', D, { from: -9, color: '#f6f2e8' }, c);
    S.box(0.42, 0.3, 1.3, D, 0, 0.58, -0.55).box(0.36, 0.08, 1.25, c, 0, 0.75, -0.55).box(0.46, 0.34, 0.8, c, 0, 0.66, 0.4, 0.25).box(0.34, 0.16, 0.5, D, 0, 0.88, 0.28, 0.5);
    S.add(cyl(0.05, 0.06, 0.4, 8), D, 0, 0.92, 0.15, -0.5).add(cyl(0.025, 0.025, 0.74, 8), D, 0, 1.08, 0.04, 0, 0, Math.PI / 2);
    for (const s of [-1, 1]) S.box(0.13, 0.04, 1.3, D, s * 0.36, 0.42, -0.6).box(0.12, 0.07, 0.03, '#bcd8e0', s * 0.34, 1.02, 0.25);
    return [S, null];
  },
  pesquero(c) {
    const S = new Shape(), G = new Shape(), W = '#f3ead8', R = '#a8432f', T = '#a97a4e';
    S.hull([[-4.5, 1.3, 1.0, 1.05, 0.0, -0.5], [-2.6, 1.55, 0.95, 1.25, -0.1, -0.7], [0, 1.6, 1.02, 1.25, -0.1, -0.75], [2.2, 1.35, 1.25, 0.85, 0.1, -0.65], [3.7, 0.75, 1.55, 0.3, 0.5, -0.2], [4.6, 0.04, 1.85, 0.03, 1.2, 0.9]], c, R, { from: 0, color: T }, W);
    S.box(2.7, 0.07, 4.6, T, 0, 0.5, -2.2); for (const s of [-1, 1]) S.box(0.1, 0.5, 4.5, W, s * 1.42, 0.75, -2.25).box(0.18, 0.07, 4.6, T, s * 1.48, 1.02, -2.25);
    S.box(2.6, 0.5, 0.1, W, 0, 0.75, -4.42);
    for (const s of [-1, 1]) S.box(0.08, 2.0, 1.9, W, s * 0.95, 1.95, 1.0).box(0.09, 0.7, 1.3, '#25404c', s * 0.96, 2.35, 1.0); // wheelhouse, open at the back
    S.box(1.98, 1.15, 0.08, W, 0, 1.5, 1.95).box(1.98, 0.22, 0.08, W, 0, 2.86, 1.95).box(2.4, 0.1, 2.6, c, 0, 3.0, 0.95).box(1.6, 0.5, 0.35, T, 0, 1.4, 1.65);
    S.add(new THREE.TorusGeometry(0.28, 0.03, 6, 18), '#6b4426', 0, 1.75, 1.38, -0.2);
    S.add(cyl(0.06, 0.08, 3.4, 8), T, 0, 4.4, 0.3).add(cyl(0.05, 0.05, 3.2, 8), T, 0, 4.6, -1.0, -1.0).box(0.3, 0.2, 0.3, '#ffd98a', 0, 6.15, 0.3);
    S.add(cyl(0.22, 0.22, 1.7, 12), '#3a4048', 0, 0.95, -1.2, 0, 0, Math.PI / 2).box(0.7, 0.45, 0.9, '#d9822b', 0.75, 0.76, -3.4).box(0.7, 0.3, 0.8, '#2f7f8f', -0.75, 0.7, -3.3);
    for (const z of [-3, -1, 1.2]) for (const s of [-1, 1]) S.add(new THREE.TorusGeometry(0.2, 0.08, 6, 12), '#25282c', s * 1.62, 0.62, z, 0, Math.PI / 2);
    G.add(new THREE.PlaneGeometry(1.9, 0.68), '#ffffff', 0, 2.42, 1.95);
    return [S, G];
  },
};

// foam ribbon behind a moving boat: a strip that widens and fades with age
class Wake {
  constructor(root) {
    const N = this.N = 44, g = new THREE.BufferGeometry(), idx = [];
    this.pos = new Float32Array(N * 9); this.col = new Float32Array(N * 12).fill(1); this.pts = []; this.v = null;
    for (let i = 0; i < N - 1; i++) for (let k = 0; k < 2; k++) { const a = i * 3 + k, b = a + 1, c = a + 3, d = a + 4; idx.push(a, b, c, b, d, c); }
    g.setAttribute('position', this.aP = new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('color', this.aC = new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage)); g.setIndex(idx);
    this.mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.renderOrder = 1; root.add(this.mesh);
  }
  update(dt, v, light) {
    if (v !== this.v) { this.v = v; this.pts.length = 0; }
    const P = this.pts; for (const p of P) p.t += dt; while (P.length && P[P.length - 1].t > 5) P.pop();
    if (v) {
      const s = Math.sin(v.heading), c = Math.cos(v.heading), x = v.position.x - s * v.length * 0.45, z = v.position.z - c * v.length * 0.45, l = P[0], sp = Math.abs(v.speed);
      if (!l || Math.hypot(x - l.x, z - l.z) > 0.9) { if (l && Math.hypot(x - l.x, z - l.z) > 12) P.length = 0; P.unshift({ x, z, h: v.heading, t: 0, a: smoothstep(1.5, 9, sp) }); if (P.length > this.N) P.pop(); }
    }
    this.mesh.visible = P.length > 2; if (!this.mesh.visible) return;
    const w0 = v ? v.def.wake : 1;
    for (let i = 0; i < this.N; i++) {
      const p = P[Math.min(i, P.length - 1)], w = w0 * (0.35 + p.t * 0.55), a = i < P.length ? p.a * Math.max(0, 1 - p.t / 5) : 0, cx = Math.cos(p.h) * w, sz = -Math.sin(p.h) * w, o = i * 9, q = i * 12;
      for (let k = 0; k < 3; k++) { const m = k - 1; this.pos[o + k * 3] = p.x + cx * m; this.pos[o + k * 3 + 1] = WATER_Y + 0.05; this.pos[o + k * 3 + 2] = p.z + sz * m; for (let j = 0; j < 3; j++) this.col[q + k * 4 + j] = light; this.col[q + k * 4 + 3] = a * (m ? 0.75 : 0.35); }
    }
    this.aP.needsUpdate = true; this.aC.needsUpdate = true;
  }
}

export class Boats {
  constructor(G) { this.G = G; this.ready = false; this.t = 0; this.models = {}; this.slots = SLOTS.map(([type, x, z, h]) => ({ type, x, z, h, v: null })); this._chk = 0; }
  get list() { return (this.G.vehicles?.list || []).filter((v) => v.boat); }
  get moorings() { return this.slots; }

  init() {
    const G = this.G, V = G.vehicles; if (!V?.registerType) return;
    this.root = new THREE.Group(); this.root.name = 'boats-fx'; G.scene.add(this.root);
    const env = (m, k) => G.gfx?.registerEnvMaterial?.(m, k) || m;
    this.mat = env(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.08, side: THREE.DoubleSide }), 0.6);
    this.glass = env(new THREE.MeshStandardMaterial({ color: '#8fc3c8', transparent: true, opacity: 0.35, roughness: 0.05, side: THREE.DoubleSide, depthWrite: false }), 1.3);
    this.burnt = new THREE.MeshStandardMaterial({ color: '#17130f', roughness: 1, side: THREE.DoubleSide });
    const v3 = (a) => ({ x: a[0], y: a[1], z: a[2] });
    for (const type of Object.keys(DEF)) {
      const D = DEF[type];
      V.registerType(type, {
        spec: { mass: D.mass, names: D.names, top: D.top, steer: 0.5, accel: D.acc, cv: D.cv },
        meta: { L: D.L, W: D.W, H: D.H, seat: v3(D.seat), engine: D.engine, nC: type === 'motoagua' ? 2 : 3, colR: D.W / 2 * 0.95, hood: { x: 0, y: D.H + 0.7, z: D.L * 0.1 }, headPos: { x: 0, y: 1, z: D.L / 2 }, drawDist: this.G.settings?.quality === 'low' ? 320 : 600 },
        build: (v, o) => this._build(v, D, type, o || {}), update: (v, dt) => this._update(v, dt), render: (v, dt, vis) => this._render(v, dt, vis),
      });
    }
    this.wake = new Wake(this.root);
    for (const s of this.slots) this._moor(s);
    G.events?.on?.('player:enteredVehicle', ({ v }) => { if (v?.boat) { v.slot = null; this.fuel(v); G.hud?.help?.(G.input?.isTouch ? 'Acelera y gira como en un coche. Para bajar, acércate al muelle o a la arena' : 'W acelerar · S frenar y marcha atrás · A/D girar · Espacio giro cerrado · F bajar', 7000); } });
    this.ready = true;
  }
  _moor(s) { const v = this.spawn(s.type, s.x, s.z, s.h); if (v) { v.slot = s; s.v = v; } }
  spawn(type, x, z, heading = 0, opts = {}) { return DEF[type] ? this.G.vehicles.spawn(type, x, z, heading, { ...opts, y: WATER_Y, persistent: true }) : null; }

  _build(v, D, type, opts) {
    const i = opts.livery ?? v.id % D.colors.length, key = type + i, col = D.colors[i];
    const M = this.models[key] || (this.models[key] = BUILD[type](col).map((s) => s && s.geo()));
    v.boat = true; v.def = D; v.color.set(col); v.driver = opts.driver ?? null;
    const body = new THREE.Mesh(M[0], this.mat); body.castShadow = true; body.receiveShadow = true;
    v.tilt = new THREE.Group(); v.tilt.add(body); v.object.add(v.tilt); v.hullMesh = body;
    if (M[1]) { const g = new THREE.Mesh(M[1], this.glass); g.renderOrder = 4; v.tilt.add(g); v.glassMesh = g; }
    v.bs = { heave: 0, heaveV: 0, slam: 0, spray: 0, hitT: -9 };
  }

  /** Engine figures for vehicles.dash. An outboard has no gears: revs follow the throttle until the hull climbs on the plane (v.rpm, worked out in _update). */
  dash(v) {
    const D = v.def, o = v._sea || (v._sea = { auto: true, oil: 1, battery: 1 }), thr = Math.abs(v.throttle || 0), f = clamp(Math.abs(v.speed) / D.top, 0, 1), on = v.driver !== null && !v.sinking && !v.exploded && !v.dry;
    o.idle = D.rev[0]; o.redline = D.rev[1]; o.rpm = v.rpm || 0; o.gear = v.reversing ? 'R' : thr > 0.05 && on ? 'D' : 'N'; o.engine = on; o.power = on ? clamp(thr * (0.35 + 0.65 * f), 0, 1) : 0; o.cv = D.cv; o.odo = v.km || 0; o.trip = v.trip || 0;
    o.tank = D.tank; o.fuel = clamp(this.fuel(v) / 100, 0, 1); o.litres = o.fuel * D.tank; o.consumption = D.burn; o.range = o.litres / D.burn * 100; o.temp = v.heat ?? 0.3; o.check = v.health < 350 || !!v.dry; return o;
  }
  /** What is left in the tank, 0..100. */
  fuel(v) { if (v.fuel === undefined) v.fuel = 52 + makeRng(v.id * 6151 + 11)() * 46; return v.fuel; }
  _engine(v, thr, dt) {
    const D = v.def, G = this.G, f = clamp(Math.abs(v.speed) / D.top, 0, 1), on = v.driver !== null && !v.dry, bite = v.speed < 0.5 && thr < 0 ? 0.3 : 0.42 + 0.5 * f;
    v.rpm = damp(v.rpm || 0, on ? lerp(D.rev[0], D.rev[1], Math.abs(thr) * bite) : 0, on ? 5 : 2.2, dt); v.heat = damp(v.heat ?? 0.3, on ? 0.46 + 0.12 * Math.abs(thr) + (v.health < 350 ? 0.35 : 0) : 0.3, 0.05, dt);
    if (v.driver !== 'player') return; const was = this.fuel(v);
    if (on) v.fuel = Math.max(G.missions?.run ? 4 : 0, Math.min(was, was - dt * (0.004 + Math.abs(thr) * (0.012 + 0.034 * v.rpm / D.rev[1]))));      // a job never leaves him adrift
    if (v.fuel <= 0 && !v.dry) { v.dry = true; G.events?.emit?.('engine:stall', { v }); G.hud?.notify?.('Sin gasolina. A remo, hasta el amarre más cercano', 5200); }
    if (v.fuel < 12 && was >= 12) G.hud?.notify?.('Reserva: en cualquier amarre hay manguera', 3600);
  }
  // a hose at every mooring, at the price of the pumps ashore
  _hose(v, dt) {
    const G = this.G; let near = null; if (Math.abs(v.speed) < 1.6) for (const s of this.slots) if (Math.hypot(s.x - v.position.x, s.z - v.position.z) < 12) { near = s; break; }
    if (!near) { this._hoseAt = null; return; } if (this.fuel(v) > 97) return;
    if (this._hoseAt !== near) { this._hoseAt = near; G.hud?.help?.(G.input?.isTouch ? 'Hay manguera en el amarre: mantén el botón de acción para echar gasolina' : 'Mantén [G] para echar {gasolina} · $1 el litro', 4200); }
    if (!(G.input?.held?.('interact') || G.input?.down?.('KeyG'))) return; if (G.state.money < 1) { if (!(this._poor > this.t)) { this._poor = this.t + 4; G.hud?.notify?.('Ni para medio litro'); } return; }
    const n = Math.min(dt * 14, 100 - v.fuel); v.fuel += n; if (v.fuel > 0.5) v.dry = false; this._bill = (this._bill || 0) + n * 0.6; while (this._bill >= 1 && G.state.money > 0) { this._bill--; G.state.money--; }
    if (this.t - (this._glug || 0) > 0.45) { this._glug = this.t; G.audio?.play?.('ui', { pitch: 0.6, volume: 0.4 }); } if (v.fuel > 97) { G.hud?.notify?.('Depósito lleno'); G.events?.emit?.('vida:full', { v }); }
  }

  // is this spot of the hull over land (or a quay)?
  _dry(x, z) { if (x > 612.5 && x < 683.5 && Math.abs(z - CAYO.bridgeZ) < 10) return false; /* the ship channel, between the gates of the bridge */ return !this.G.world.supportAt(x, z, 0.2, 0.15, 0.2).water; }

  _update(v, dt) {
    const G = this.G, W = G.world, V = G.vehicles, D = v.def, B = v.bs;
    if (v.exploded || v.sinking) { // goes down slowly, stern first
      v.airborne = false; v.vy = 0; v.sinkT += dt; v.y = Math.max(-6, v.y - dt * (0.15 + v.sinkT * 0.05)); v.pitch = damp(v.pitch, -0.5, 0.3, dt); v.velocity.multiplyScalar(Math.exp(-1.5 * dt)); v.speed *= Math.exp(-1.5 * dt);
      if (v.hullMesh.material !== this.burnt) { v.hullMesh.material = this.burnt; if (v.glassMesh) v.glassMesh.visible = false; }
      if (v.sinkT > 14 && G.player?.vehicle !== v) v.despawnMe = true, v.persistent = false; return;
    }
    const mine = v.driver === 'player' && G.player?.vehicle === v, live = mine && G.state.phase === 'playing' && !G.player.passenger;
    if (!mine && v.distP > 260) { v.velocity.set(0, 0, 0); v.speed = 0; v.rpm = 0; return; }
    const inp = live ? G.input?.drive?.() || {} : {}, thr = v.stopRequested ? 0 : inp.throttle || 0, hb = live && !!G.input?.held?.('handbrake');
    const h = v.heading, s = Math.sin(h), c = Math.cos(h); let vx = v.velocity.x, vz = v.velocity.z, f = vx * s + vz * c, l = vx * c - vz * s;
    const f0 = f, k = v.health < 250 ? 0.6 : 1; if (mine) { const d = Math.hypot(vx, vz) * dt / 1000; v.km = (v.km || 0) + d; v.trip = (v.trip || 0) + d; }
    if (live) this._hose(v, dt); const oar = v.dry && mine;                                   // rowing: slow, but it gets there
    v.steer = damp(v.steer, -(inp.steer || 0), 5, dt); v.throttle = oar ? 0 : thr; this._engine(v, v.throttle, dt); v.braking = thr < 0 && f > 0.5; v.reversing = f < -0.3;
    if (oar) { const q = Math.max(0, Math.sin(this.t * 3.4)); f += thr * q * 1.9 * Math.max(0, 1 - Math.abs(f) / 1.9) * dt; if (thr && q > 0.98 && !(this._oarT > this.t)) { this._oarT = this.t + 1; G.audio?.play?.('splash', { position: v.position, volume: 0.22, pitch: 1.5 }); } }
    else if (thr > 0) f += D.acc * thr * k * Math.max(0, 1 - Math.pow(Math.max(0, f) / D.top, 1.7)) * dt;
    else if (thr < 0) f -= (f > 0.5 ? D.acc * 0.9 : D.acc * 0.35 * Math.max(0, 1 + f / (D.top * 0.22))) * -thr * dt;
    f *= Math.exp(-(0.12 + (thr ? 0 : 0.28) + (hb ? 0.5 : 0) + (v.stopRequested ? 1.4 : 0)) * dt); l *= Math.exp(-(hb ? 0.7 : 1.9) * dt);
    const bite = clamp(Math.abs(f) / 5, 0, 1) + (thr > 0 || oar && v.steer ? 0.25 : 0), yaw = v.steer * D.turn * bite * (f < -0.3 ? -0.7 : 1) * (hb ? 1.5 : 1) * lerp(1, 0.72, smoothstep(8, D.top, Math.abs(f)));
    v.yawRate = damp(v.yawRate, yaw, hb ? 4 : 2.6, dt); v.heading = wrapAngle(h + v.yawRate * dt);
    vx = f * s + l * c; vz = f * c - l * s;
    // moored: lines keep it in place
    if (v.slot && !mine) { const S = v.slot; vx += (S.x - v.position.x) * 0.8 * dt; vz += (S.z - v.position.z) * 0.8 * dt; const q = Math.exp(-1.2 * dt); vx *= q; vz *= q; v.yawRate += wrapAngle(S.h - v.heading) * 0.6 * dt; }
    // edge of the chart
    const ox = Math.max(0, v.position.x - LIMIT.x1), oz = Math.max(0, v.position.z - LIMIT.z1) - Math.max(0, LIMIT.z0 - v.position.z);
    if (ox || oz) { vx -= ox * 0.9 * dt; vz -= oz * 0.9 * dt; if (mine && !(this._warn > this.t)) { this._warn = this.t + 12; G.hud?.notify?.('Mar abierto: la corriente te empuja de vuelta a la bahía', 3200); } }
    let x = v.position.x + vx * dt, z = v.position.z + vz * dt;
    // shore, quays, props and anchored boats
    let imp = 0, px = 0, pz = 0, sand = false;
    const push = (nx, nz, pen, qx, qz) => { x += nx * pen; z += nz * pen; const n = vx * nx + vz * nz; if (n < 0) { vx -= nx * n * 1.15; vz -= nz * n * 1.15; const rx = qx - x, rz = qz - z; v.yawRate += clamp((rz * nx - rx * nz) * -n * 0.03, -0.6, 0.6); if (-n > imp) { imp = -n; px = qx; pz = qz; } } };
    if (mine || Math.hypot(vx, vz) > 0.15) {
      const s1 = Math.sin(v.heading), c1 = Math.cos(v.heading), hl = v.length / 2 - v.meta.colR * 0.6;
      for (let i = 0; i < v.nC; i++) {
        const o = lerp(-hl, hl, i / (v.nC - 1)), r = v.meta.colR * (i === v.nC - 1 ? 0.6 : 0.95);
        const res = V._worldCircle(W, x + s1 * o, z + c1 * o, r, 0.25, vx, vz, null);
        if (res.hit) push(res.nx, res.nz, Math.hypot(res.dx, res.dz), x + s1 * o - res.nx * r, z + c1 * o - res.nz * r);
        const bx = x + s1 * o, bz = z + c1 * o; let nx = 0, nz = 0, dry = 0;
        for (let a = 0; a < 8; a++) { const dx = Math.sin(a * TAU / 8), dz = Math.cos(a * TAU / 8); if (this._dry(bx + dx * r, bz + dz * r)) { nx -= dx; nz -= dz; dry++; } }
        if (dry) { const m = Math.hypot(nx, nz); if (m < 0.1) { nx = 1; nz = 0; } else { nx /= m; nz /= m; } if (W.isBeach(bx - nx * 2, bz - nz * 2)) sand = true; push(nx, nz, Math.min(0.5, 0.06 * dry), bx - nx * r, bz - nz * r); }
        for (const A of W.anchored || []) {
          if (Math.abs(A.x - bx) > 9 || Math.abs(A.z - bz) > 9) continue;
          const as = Math.sin(A.h), ac = Math.cos(A.h), t = clamp((bx - A.x) * as + (bz - A.z) * ac, -A.half, A.half), dx = bx - A.x - as * t, dz = bz - A.z - ac * t, d = Math.hypot(dx, dz) || 0.01;
          if (d < r + A.r) push(dx / d, dz / d, r + A.r - d, bx - dx / d * r, bz - dz / d * r);
        }
      }
      if (sand) { const q = Math.exp(-1.5 * dt); vx *= q; vz *= q; }
      if (imp > 1.5 && this.t - B.hitT > 0.3) { B.hitT = this.t; V._impact(v, sand ? imp * 0.5 : imp * 0.8, px, pz); v.airborne = false; }
    }
    // a parked or passing car's collision may have moved it: position is the only state kept outside
    v.position.set(x, v.y, z); v.velocity.set(vx, 0, vz); v.speed = vx * Math.sin(v.heading) + vz * Math.cos(v.heading);
    // the sea: long swell plus the chop met at speed; bow up when it climbs onto the plane, heeling into the turns
    const sp = Math.abs(v.speed), t = this.t, big = clamp(6 / v.length, 0.6, 1.5);
    const swell = (Math.sin(x * 0.11 + t * 0.9) + Math.sin(z * 0.14 - t * 0.7)) * 0.09 * big, chop = Math.sin((x + z) * 0.42 + t * 1.6) * 0.05 * big * smoothstep(4, 18, sp);
    B.heaveV += ((swell + chop + D.plane * 1.2 * smoothstep(5, 14, sp) - B.heave) * 38 - B.heaveV * 5) * dt; B.heave += B.heaveV * dt;
    if (mine && sp > 13 && Math.random() < dt * 0.8 * big) { B.heaveV += 0.6 + sp * 0.05; B.slam = 0.35; }
    if (B.slam > 0) { B.slam -= dt; if (B.slam <= 0) { v.pitchV += 0.5; G.audio?.play?.('splash', { position: v.position, volume: 0.35, pitch: 1.2 }); this._spray(v, 8, 1.6); G.cameraRig?.shake?.(0.12, 0.15); } }
    v.y = WATER_Y + B.heave;
    const acc = (f - f0) / dt, pT = -clamp(acc * 0.012, -0.08, 0.12) - D.plane * smoothstep(3, 9, sp) * (1 - 0.6 * smoothstep(10, D.top, sp)) + Math.cos(x * 0.11 + t * 0.9) * 0.02 * big, rT = clamp(-v.yawRate * v.speed * D.lean, -0.5, 0.5) + Math.sin(t * 1.1 + v.id) * 0.022 * big;
    v.pitchV += ((pT - v.pitch) * 30 - v.pitchV * 7) * dt; v.pitch += v.pitchV * dt; v.rollV += ((rT - v.roll) * 26 - v.rollV * 6.5) * dt; v.roll += v.rollV * dt;
    if (v.distP < 120 && sp > 4) { B.spray += dt * sp * 1.3; while (B.spray > 1) { B.spray -= 1; this._spray(v, 1, 0.5 + sp * 0.05); } }
  }
  _spray(v, n, k) {
    const S = this.G.vehicles.smoke, s = Math.sin(v.heading), c = Math.cos(v.heading);
    for (let i = 0; i < n; i++) {
      const m = Math.random() < 0.5 ? -1 : 1, z = v.length * (0.1 + Math.random() * 0.25), x = m * v.width * 0.45, wx = v.position.x + x * c + z * s, wz = v.position.z - x * s + z * c, o = m * (1.5 + Math.random() * 2) * k;
      S.spawn(wx, WATER_Y + 0.15, wz, v.velocity.x * 0.45 + c * o, (1.2 + Math.random() * 1.6) * k, v.velocity.z * 0.45 - s * o, 0.5 + Math.random() * 0.4, 0.25, 1.0, 0.88, 0.95, 0.97, 0.6, 0.85, 0.93, 0.97, 7, 0.7);
    }
  }
  _render(v, dt, vis) {
    v.object.rotation.set(v.pitch, v.heading, v.roll, 'YXZ');
    v.tilt.visible = vis;
  }

  update(dt) {
    if (!this.ready || !(dt > 0)) return;
    this.t += dt; const G = this.G, P = G.player, cx = P?.position?.x ?? 0, cz = P?.position?.z ?? 0;
    this.root.visible = !G.world?.space;
    let best = null, bd = 160; for (const v of G.vehicles.list) if (v.boat && !v.sinking && !v.exploded && Math.abs(v.speed) > 1.5) { const d = v.driver === 'player' ? 0 : Math.hypot(v.position.x - cx, v.position.z - cz); if (d < bd) { bd = d; best = v; } }
    this.wake.update(dt, best || this.wake.v, lerp(0.95, 0.35, G.world?.nightFactor || 0));
    // boats lost or left somewhere come back to their mooring once nobody is looking
    this._chk -= dt; if (this._chk > 0) return; this._chk = 4;
    for (const s of this.slots) {
      const v = s.v; if (Math.hypot(s.x - cx, s.z - cz) < 140) continue;
      if (v && !v.removed && !v.exploded && !v.sinking) { if (v.slot || P?.vehicle === v || v.distP < 200 || v.keep) continue; v.persistent = false; G.vehicles.remove(v); if (!v.removed) continue; }
      this._moor(s);
    }
  }
}
