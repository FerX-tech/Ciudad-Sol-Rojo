// SOL ROJO: G.net, play together. Private rooms of up to 6 people, no server of our own.
//   The browsers talk to each other (WebRTC data channels). PeerJS and its public broker only introduce them by the room code.
//   A star: the host relays between guests. Each game owns its player and his vehicle and says where they are; the others draw them.
//   Shared: people, vehicles they drive, passengers, shots, blasts, phrases, hour and weather (the host's).
//   Not shared: traffic, passers-by, police, missions, money and saves: each game has its own.
//   Nothing that arrives is trusted: see clean* below. No free text: names are filtered and phrases go by number.
// Hooks elsewhere: v.net (vehicles.js), ped.net (npcs.js), keyTrap (input.js, hud.js), blips() (hud.js).
import * as THREE from 'three';

const VER = 1, MAX = 6, HZ = 15, DELAY = 0.13, PREFIX = 'solrojo-pp-';
const ABC = 'ABCDEFGHJKMNPQRTUVWXYZ2346789', CODE = 6;
const HOME = 'https://ferx-tech.github.io/Ciudad-Sol-Rojo/';
const COLORS = ['#ffc857', '#4fd1c5', '#ff8fa3', '#9ad14b', '#b79bff', '#ff9f43'];
const LOOKS = [
  { shirt: '#d79a1f' }, { shirt: '#1f8f88', print: null, pants: '#2b2f3a', hair: '#0f0d0c' }, { shirt: '#c8475f', print: null, pants: '#d8cfbd', hair: '#8a5a2b', beard: false },
  { shirt: '#6d9a2f', print: null, pants: '#3a3f2c', skin: '#8a5a3c', hair: '#14100e' }, { shirt: '#7a62c9', print: null, pants: '#1d1d24', skin: '#e0b08c', hair: '#c9a15a', beard: false }, { shirt: '#e07a22', print: null, pants: '#3b4a5e', skin: '#6f452d', hair: '#0c0a09' },
];
const PHRASES = [['¡Hola!', 'wave'], ['¡Sígueme!', 'wave'], ['¡Espérame!', 'wave'], ['¡Sube al coche!', 'wave'], ['¡Bien hecho!', 'applaud'], ['¡Cuidado!', 'handsUp'], ['¡A bailar!', 'dance'], ['¡Carrera!', 'cheer'], ['Perdón', 'stand']];

const num = (v, lo, hi, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
const own = (o, k) => !!o && Object.prototype.hasOwnProperty.call(o, k);
const r2 = (v) => Math.round((v || 0) * 100) / 100, r3 = (v) => Math.round((v || 0) * 1000) / 1000;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const cleanName = (s) => (typeof s === 'string' ? s : '').normalize('NFC').replace(/[^\p{L}\p{N} _-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 14) || 'Jugador';
const cleanCode = (s) => String(s || '').toUpperCase().split('').filter((c) => ABC.includes(c)).join('').slice(0, CODE);
const newCode = () => { const b = new Uint32Array(CODE); crypto.getRandomValues(b); return Array.from(b, (x) => ABC[x % ABC.length]).join(''); };
const store = { get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* private window */ } } };

// a state packet: [ts, mode, x, y, z, heading, vx, vz, room, aim, weapon, flags, ride, car]
//   mode 0 on foot · 1 at the wheel · 2 passenger · 3 down · 4 not in the city (menu, opening)
//   car: [id, type, model, colour, x, y, z, heading, speed, steer, pitch, roll, bits, health, quat | null, rotor]
function cleanState(a) {
  if (!Array.isArray(a) || a.length !== 14) return null;
  const s = { ts: num(a[0], 0, 1e12), m: num(a[1], 0, 4) | 0, x: num(a[2], -2e4, 2e4), y: num(a[3], -60, 4000), z: num(a[4], -2e4, 2e4), h: num(a[5], -7, 7), vx: num(a[6], -200, 200), vz: num(a[7], -200, 200),
    room: typeof a[8] === 'string' ? a[8].slice(0, 60) : '', aim: !!a[9], gun: a[10] === 2 ? 'smg' : a[10] === 1 ? 'pistol' : null, fl: num(a[11], 0, 255) | 0, ride: null, car: null };
  if (Array.isArray(a[12])) s.ride = { id: num(a[12][0], 0, 1e6) | 0, seat: num(a[12][1], 0, 1) | 0 };
  const c = a[13];
  if (Array.isArray(c) && c.length === 16 && /^[a-z0-9_]{1,24}$/i.test(c[1]) && typeof c[2] === 'string' && c[2].length < 40 && /^#[0-9a-f]{6}$/i.test(c[3])) {
    let q = null; if (Array.isArray(c[14]) && c[14].length === 4) { q = c[14].map((v) => num(v, -1, 1)); const L = Math.hypot(...q); q = L > 0.5 ? q.map((v) => v / L) : null; }
    s.car = { id: num(c[0], 0, 1e9) | 0, type: c[1], key: c[2], color: c[3], x: num(c[4], -2e4, 2e4), y: num(c[5], -60, 4000), z: num(c[6], -2e4, 2e4), h: num(c[7], -7, 7), sp: num(c[8], -150, 150), st: num(c[9], -2, 2), p: num(c[10], -7, 7), r: num(c[11], -7, 7), b: num(c[12], 0, 255) | 0, hp: num(c[13], 0, 1000), q, rot: num(c[15], 0, 1) };
  }
  return s;
}

// ------------------------------------------------------------------ transports: open(), send, close. PeerJS, or two tabs of one browser (tests)
function loadPeer() {
  if (window.Peer) return Promise.resolve();
  return loadPeer.p || (loadPeer.p = new Promise((ok, no) => { const s = document.createElement('script'); s.src = new URL('./vendor/peerjs.min.js', import.meta.url).href; s.onload = () => (window.Peer ? ok() : no(new Error('lib'))); s.onerror = () => { loadPeer.p = null; s.remove(); no(new Error('lib')); }; document.head.append(s); }));
}
class PeerLink {
  constructor(on) { this.on = on; this.peer = null; this.dead = false; }
  async open(code, host) {
    await loadPeer(); if (this.dead) return;
    const opt = { debug: 0, ...(window.SR_BROKER || {}) };
    const P = this.peer = host ? new window.Peer(PREFIX + code, opt) : new window.Peer(opt);
    await new Promise((ok, no) => {
      const t = setTimeout(() => no(Object.assign(new Error('time'), { type: 'network' })), 20000);
      const fail = (e) => { clearTimeout(t); no(e); };
      P.on('error', (e) => { fail(e); if (!this.dead) this.on.error?.(e); });
      P.on('open', () => { if (host) { clearTimeout(t); ok(); return; }
        const c = P.connect(PREFIX + code, { reliable: true, serialization: 'json' }); this._wire(c, () => { clearTimeout(t); ok(); }); });
      P.on('connection', (c) => { if (host) this._wire(c); else c.close(); });
      P.on('disconnected', () => { if (!this.dead && host) setTimeout(() => { try { if (!this.dead && !P.destroyed) P.reconnect(); } catch (e) { /* next time */ } }, 3000); });
    });
  }
  _wire(c, ready) {
    const w = { send: (m) => { if (c.open) { if ((c.dataChannel?.bufferedAmount || 0) > 262144 && m.t === 's') return; try { c.send(m); } catch (e) { /* closing */ } } }, close: () => setTimeout(() => { try { c.close(); } catch (e) { /* gone */ } }, 120) };
    c.on('open', () => { this.on.open(w); ready?.(); }); c.on('data', (m) => this.on.data(w, m)); c.on('close', () => this.on.close(w)); c.on('error', () => this.on.close(w));
  }
  close() { this.dead = true; const P = this.peer; setTimeout(() => { try { P?.destroy(); } catch (e) { /* gone */ } }, 250); }
}
class TabLink {
  constructor(on) { this.on = on; this.me = Math.random().toString(36).slice(2); this.w = new Map(); }
  async open(code, host) {
    const B = this.b = new BroadcastChannel(PREFIX + code);
    const link = (id) => { let w = this.w.get(id); if (!w) { w = { send: (m) => { try { B.postMessage({ f: this.me, to: id, m: JSON.parse(JSON.stringify(m)) }); } catch (e) { /* closed */ } }, close: () => { w.sendRaw('bye'); this.w.delete(id); }, sendRaw: (k) => { try { B.postMessage({ f: this.me, to: id, k }); } catch (e) { /* closed */ } } }; this.w.set(id, w); } return w; };
    await new Promise((ok, no) => {
      const t = setTimeout(() => no(Object.assign(new Error('none'), { type: 'peer-unavailable' })), 3000);
      B.onmessage = ({ data: d }) => {
        if (host && d.k === 'hi') { const w = link(d.f); w.sendRaw('ok'); this.on.open(w); return; }
        if (d.to !== this.me) return;
        if (d.k === 'ok') { clearTimeout(t); this.on.open(link(d.f)); ok(); } else if (d.k === 'bye') { const w = this.w.get(d.f); if (w) { this.w.delete(d.f); this.on.close(w); } } else if (d.m && this.w.has(d.f)) this.on.data(this.w.get(d.f), d.m);
      };
      if (host) { clearTimeout(t); ok(); } else B.postMessage({ f: this.me, k: 'hi' });
    });
  }
  close() { for (const w of [...this.w.values()]) w.close(); setTimeout(() => this.b?.close(), 100); }
}

// ------------------------------------------------------------------ another player, as this game draws him
class Remote {
  constructor(net, id, name) { this.net = net; this.id = id; this.name = name; this.buf = []; this.off = Infinity; this.ped = null; this.car = null; this.seen = performance.now(); this.cur = null; this.say = null; this.emoT = 0; this.pos = new THREE.Vector3(); this.tag = null; }
  get color() { return COLORS[this.id % COLORS.length]; }
  push(s) {
    const now = performance.now() / 1000, d = now - s.ts; this.seen = performance.now();
    if (d < this.off || d > this.off + 2) this.off = d; else this.off += (d - this.off) * 0.004;         // the fastest packets set the clock
    const B = this.buf, L = B[B.length - 1]; if (L && s.ts <= L.ts) { if (L.ts - s.ts < 5) return; B.length = 0; }
    B.push(s); if (B.length > 40) B.shift();
  }
  // where he was DELAY seconds ago, between two packets; a little ahead of the last one if the next is late
  sample() {
    const B = this.buf; if (!B.length) return null; const t = performance.now() / 1000 - this.off - DELAY;
    while (B.length > 2 && B[1].ts <= t) B.shift();
    const a = B[0], b = B[1]; if (!b || t <= a.ts) return this._ahead(a, Math.min(0.25, Math.max(0, t - a.ts)));
    if (t >= b.ts) return this._ahead(b, Math.min(0.25, t - b.ts));
    const k = (t - a.ts) / (b.ts - a.ts), mix = (p, q) => p + (q - p) * k, ang = (p, q) => p + wrap(q - p) * k, far = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) > 40;
    const s = far ? { ...b } : { ...b, x: mix(a.x, b.x), y: mix(a.y, b.y), z: mix(a.z, b.z), h: ang(a.h, b.h), vx: mix(a.vx, b.vx), vz: mix(a.vz, b.vz) };
    const c = a.car, d = b.car; if (c && d && c.id === d.id && !far) s.car = { ...d, x: mix(c.x, d.x), y: mix(c.y, d.y), z: mix(c.z, d.z), h: ang(c.h, d.h), sp: mix(c.sp, d.sp), st: mix(c.st, d.st), p: ang(c.p, d.p), r: ang(c.r, d.r), rot: mix(c.rot, d.rot), q: c.q && d.q ? new THREE.Quaternion(...c.q).slerp(new THREE.Quaternion(...d.q), k).toArray() : d.q };
    return s;
  }
  _ahead(a, t) { if (!t) return a; const s = { ...a, x: a.x + a.vx * t, z: a.z + a.vz * t }; if (a.car && a.m === 1) s.car = { ...a.car, x: a.car.x + a.vx * t, z: a.car.z + a.vz * t }; return s; }
  update(dt) {
    const G = this.net.G, s = this.cur = this.sample(); if (!s) return;
    if (s.m === 4) { this.dropPed(); this.dropCar(); return; }
    this.pos.set(s.x, s.y, s.z); this._car(s, dt); this._ped(s, dt);
    if (this.emoT > 0) this.emoT -= dt;
    if (this.say && (this.say.t -= dt) <= 0) this.say = null; void G;
  }
  _car(s) {
    const V = this.net.G.vehicles, c = s.car, P = this.net.G.player; let v = this.car;
    if (v && (v.removed || !c || v._nid !== c.id)) { if (!v.removed) this.dropCar(); v = this.car = null; }
    if (!c) return;
    if (!v) {
      const known = own(V.ext, c.type) || own(V.models, c.key) && !own(V.ext, c.type); if (!known || Math.hypot(c.x - P.position.x, c.z - P.position.z) > 1400) return;
      v = V.spawn(c.type, c.x, c.z, c.h, { modelKey: c.key, color: c.color, persistent: true, driver: null, y: c.y, locked: false }); if (!v) return;
      v.net = this; v._nid = c.id; v.passenger = false; v.name = v.model = v.name || ''; this.car = v; v._n = 0;
    }
    v.driver = s.m === 1 ? 'net' : null;
    const dx = c.x, S = v.fs; v.position.set(dx, c.y, c.z); v.y = c.y; v.heading = c.h; v.speed = c.sp; v.steer = c.st; v.parked = false; v.sleep = false; v.airborne = !!(c.b & 8); v.vy = 0; v.yawRate = 0;
    v.velocity.set(s.m === 1 ? s.vx : 0, 0, s.m === 1 ? s.vz : 0); v.health = Math.max(1, c.hp); v.fuse = -1; v.sirenOn = !!(c.b & 2); v.braking = !!(c.b & 1); v.reversing = c.sp < -0.4; v.sinking = false;
    if (S && c.q) { S.q.set(c.q[0], c.q[1], c.q[2], c.q[3]); S.ox = S.oz = 0; S.cg = v.airborne ? 1 : 0; v.air.rotor = c.rot; v.air.onGround = !v.airborne; } else if (v.boat) { v.pitch = c.p; v.roll = c.r; v.rpm = c.rot; } else { v.tiltX = c.p; v.tiltZ = c.r; v.airPitch = v.airRoll = 0; v.pitch = v.roll = v.bounce = 0; v.pitchV = v.rollV = v.bounceV = 0; v.lean = v.meta.bike ? THREE.MathUtils.clamp(-c.st * c.sp * 0.05, -0.6, 0.6) : 0; }
    if (c.b & 4 && !v.exploded) { try { V.explode(v); } catch (e) { console.error('[net explode]', e); } }
  }
  // wheels turn between packets too; called from the vehicles loop
  move(v, dt) { const w = v.meta?.wheels?.[0]; v.spin += v.speed * dt / (w?.r || w?.[3] || 0.34); }
  _ped(s) {
    const G = this.net.G, N = G.npcs, here = G.world?.space?.id || '', V = G.vehicles; let p = this.ped;
    if (p?.removed) p = this.ped = null;
    const sameRoom = s.room === here, near = Math.hypot(s.x - G.player.position.x, s.z - G.player.position.z) < 260;
    let seatV = null, seat = 'driver';
    if (s.m === 1) seatV = this.car; else if (s.m === 2 && s.ride) { seat = s.ride.seat; seatV = s.ride.id === this.net.id ? G.player.passenger ? null : G.player.vehicle : this.net.players.get(s.ride.id)?.car || null; }
    if (s.m === 1 || s.m === 2) { if (!seatV || seatV.removed || seatV.exploded || here) { this.dropPed(); return; } } else if (!sameRoom || !near) { this.dropPed(); return; }
    if (p && !seatV && (p._room || '') !== s.room) { this.dropPed(); p = null; }
    if (!p) {
      p = N.spawnPed(s.x, s.z, { kind: 'ped', arch: 'cast', look: N.castLook('gael', { ...LOOKS[this.id % LOOKS.length] }), y: s.room ? s.y : 0, heading: s.h, persistent: true, health: 1e9, idle: 'stand', weapon: null }); if (!p) return;
      p.net = this; p._room = s.room; p.keep = true; if (s.room) p.indoor = s.room; p.controller = (q, dt) => this._walk(q, dt); this.ped = p;
    }
    if (seatV) { if (p.seat?.v !== seatV || p.seat.id !== seat) { if (p.seat) N.unseatPed(p, s.x, s.y, s.z); if (!N.seatPed(p, seatV, seat)) this.dropPed(); } return; }
    if (p.seat) { N.unseatPed(p, s.x, s.y, s.z); }
    if (p.bodyOn || !p.alive) this.dropPed(); void V;
  }
  _walk(p, dt) {
    const s = this.cur, a = p.ai; if (!s) return; const N = this.net.G.npcs, down = s.m === 3, sp = Math.hypot(s.vx, s.vz);
    const want = down ? 'sleep' : this.emoT > 0 && sp < 0.3 ? this.emo : 'stand';
    if (p.state !== 'idle' || a.idle !== want) { N._setIdle(p, want, Infinity); a.seatH = down ? 0 : undefined; }
    const vx = sp > 14 || down ? 0 : s.vx, vz = sp > 14 || down ? 0 : s.vz;
    p.vx = vx; p.vz = vz; p.position.x = s.x - vx * dt; p.position.z = s.z - vz * dt; p.position.y = p.groundY = p.airY = s.y; a.drive = true;
    p.heading = a.wantH = s.h; p.weapon = s.gun; p.weaponOut = !!s.gun && s.aim; a.aim = p.weaponOut ? { x: s.x + Math.sin(s.h) * 20, z: s.z + Math.cos(s.h) * 20 } : null; a.react = null; p.health = 1e9;
  }
  dropPed() { const p = this.ped; this.ped = null; if (p && !p.removed) this.net.G.npcs.remove(p); }
  dropCar() {
    const v = this.car, G = this.net.G; this.car = null; if (!v || v.removed) return;
    for (const q of this.net.players.values()) if (q.ped?.seat?.v === v) q.dropPed();
    if (G.player.vehicle === v) G.player.exitVehicle(true);
    if (v.exploded) { v.net = null; v.persistent = false; v.driver = null; return; }              // the wreck stays, it is just scrap now
    v.net = null; v.persistent = false; G.vehicles.remove(v);
  }
  drop() { this.dropPed(); this.dropCar(); this.tag?.remove(); this.tag = null; }
}

// ------------------------------------------------------------------ the system
export class Net {
  constructor(G) {
    this.G = G; this.players = new Map(); this.link = null; this.host = false; this.id = 0; this.code = ''; this.state = 'off'; // off | busy | on
    this.name = cleanName(store.get('solrojo.nick') || ''); if (this.name === 'Jugador') this.name = ''; this.pvp = false; this.conns = new Map(); this.acc = 0; this.lastSent = 0; this.err = ''; this.panelOpen = false; this.wheel = false;
    this._v = new THREE.Vector3(); this._d = new THREE.Vector3(); this._drive = null; this._hitBy = null; this.on = false;
  }
  get blocked() { return /(^|\.)(claude\.ai|claudeusercontent\.com|claude\.site)$/.test(location.hostname) || !window.RTCPeerConnection; }
  init() {
    this._dom(); const E = this.G.events;
    E.on('shot', (e) => { if (this.on && e.shooter === 'player' && !e.explosion) { const o = e.position, d = this.G.combat._dir; this.cast({ t: 'f', w: String(e.weapon || 'pistol'), p: [r2(o.x), r2(o.y), r2(o.z), r3(d.x), r3(d.y), r3(d.z)] }); } });
    E.on('explosion', (e) => { if (this.on && e.source === 'player') this.cast({ t: 'b', p: [r2(e.position.x), r2(e.position.y), r2(e.position.z)], r: r2(e.radius), d: Math.round(e.damage || 0) }); });
    E.on('player:died', () => { if (!this.on) return; const by = this._hitBy && performance.now() - this._hitBy.t < 6000 ? this._hitBy.id : -1; this.cast({ t: 'k', by }); this._koText(this.id, by); });
    setInterval(() => { if (this.on && performance.now() - this.lastSent > 900) this._sendState(); this._watch(); }, 1000);                 // a hidden tab draws no frames, but he is still there
    addEventListener('pagehide', () => { if (this.on) this.leave(true); });
    const q = new URLSearchParams(location.search), c = cleanCode(q.get('sala')); if (c.length === CODE) { this.invite = c; const go = () => setTimeout(() => this.open(), 400); E.on('ready', go); }
  }

  // ---- rooms
  async create() {
    if (this.state !== 'off') return; this._begin(); this.host = true; this.id = 0; this.pvp = false;
    for (let i = 0; i < 3; i++) { this.code = newCode(); try { await this._open(); this._up(); this.toast('Sala creada. Pasa el código a tus amigos'); return; } catch (e) { this.link?.close(); if (e?.type !== 'unavailable-id') { this._fail(e); return; } } }
    this._fail({ type: 'network' });
  }
  async join(code, again = false) {
    code = cleanCode(code); if (code.length !== CODE) { this.err = 'El código tiene 6 letras o números. Repásalo.'; this._draw(); return false; }
    if (this.state !== 'off') return false; this._begin(); this.host = false; this.code = code; const K = this.link_no;
    try {
      const hi = new Promise((ok, no) => { this._hi = { ok, no }; setTimeout(() => no({ type: 'time' }), 20000); }); hi.catch(() => {});
      await this._open(); await hi; if (K !== this.link_no) return false; this._up(); this.toast(again ? 'De vuelta en la sala' : 'Ya estás en la sala'); return true;
    } catch (e) { if (K === this.link_no) this._fail(e); return false; }
  }
  _begin() { this.link_no = (this.link_no || 0) + 1; this.state = 'busy'; this.err = ''; if (!this.name) this.name = 'Jugador ' + (1 + Math.floor(Math.random() * 99)); this._draw(); }
  _open() {
    const on = { open: (w) => { if (!this.host) { this.conns.set(w, { id: 0 }); w.send({ t: 'hi', v: VER, n: this.name }); } else this.conns.set(w, { id: -1, t0: performance.now(), n: 0, nt: 0 }); }, data: (w, m) => { try { this._data(w, m); } catch (e) { console.warn('[net data]', e); } }, close: (w) => this._closed(w) };
    this.link = window.SR_NET_TABS ? new TabLink(on) : new PeerLink(on); return this.link.open(this.code, this.host);
  }
  _up() { this.state = 'on'; this.on = true; this.err = ''; this.retry = 0; document.body.classList.add('sr-net-on'); this._draw(); }
  _fail(e) {
    const k = e?.type || e?.message || ''; this._down();
    this.err = k === 'peer-unavailable' ? 'No encuentro esa sala. Repasa el código, y que quien la creó tenga el juego abierto.' : k === 'full' ? 'La sala está llena: caben 6.' : k === 'version' ? 'Tenéis versiones distintas del juego. Cerradlo y abridlo los dos con internet.' : k === 'kick' ? 'Quien creó la sala te ha sacado.'
      : k === 'time' || k === 'webrtc' || k === 'negotiation-failed' ? 'Os encontráis, pero vuestras redes no dejan conectar. Probad con otra wifi o con los datos del móvil.' : 'No hay conexión con el servicio que os presenta. Mira tu internet y prueba otra vez.';
    this._draw();
  }
  _down() { this.on = false; this.state = 'off'; for (const p of this.players.values()) p.drop(); this.players.clear(); this.conns.clear(); const L = this.link; this.link = null; L?.close(); this.wheel = false; this._wheelDraw(); document.body.classList.remove('sr-net-on'); this._draw(); }
  leave(quick = false) { if (this.state === 'off') return; this.link_no++; for (const w of this.conns.keys()) w.send({ t: 'x' }); this._down(); if (!quick) this.toast('Has salido de la sala'); }
  kick(id) { for (const [w, c] of this.conns) if (c.id === id) { w.send({ t: 'no', k: 'kick' }); w.close(); this._closed(w); } }
  _closed(w) {
    const c = this.conns.get(w); if (!c) return; this.conns.delete(w);
    if (this.host) { if (c.id > 0) { this._gone(c.id); this.cast({ t: 'l', id: c.id }); } return; }
    if (this.state === 'busy') { this._hi?.no({ type: 'time' }); return; } if (!this.on) return;
    const code = this.code; this._down(); this.toast('Se ha cortado la conexión. Vuelvo a intentarlo'); this._again(code, 0);
  }
  _again(code, n) { const K = this.link_no; setTimeout(async () => { if (this.state !== 'off' || K !== this.link_no) return; if (await this.join(code, true)) return; if (n < 3 && this.state === 'off') this._again(code, n + 1); else this.toast('La sala se ha cerrado. Sigues jugando solo'); }, 2500); }
  _gone(id) { const p = this.players.get(id); if (!p) return; p.drop(); this.players.delete(id); this.toast(`${p.name} se ha ido`); this._draw(); }
  _add(id, name, quiet) { const p = new Remote(this, id, cleanName(name)); this.players.get(id)?.drop(); this.players.set(id, p); if (!quiet) this.toast(`${p.name} ha entrado en la sala`); this._draw(); return p; }
  _watch() {
    if (!this.on) return; const now = performance.now();
    if (this.host) { for (const [w, c] of this.conns) { const p = this.players.get(c.id); if (now - (p ? p.seen : c.t0) > (p ? 25000 : 10000)) { w.close(); this._closed(w); } } this._world(); }
    else { const h = this.players.get(0); if (h && now - h.seen > 25000) { const w = [...this.conns.keys()][0]; if (w) { w.close(); this._closed(w); } } }
  }
  cast(m, except = null) { for (const [w, c] of this.conns) if (w !== except && (!this.host || c.id > 0)) w.send(m); }

  // ---- what arrives
  _data(w, m) {
    const c = this.conns.get(w); if (!c || !m || typeof m !== 'object' || typeof m.t !== 'string') return;
    let from = 0;
    if (this.host) {
      const now = performance.now(); if (now - c.nt > 1000) { c.nt = now; c.n = 0; } if (++c.n > 90) return;           // more than a game ever sends
      if (c.id < 0) {
        if (m.t !== 'hi') return; if (m.v !== VER) { w.send({ t: 'no', k: 'version' }); w.close(); return; }
        let id = 1; while (this.players.has(id)) id++; if (id >= MAX) { w.send({ t: 'no', k: 'full' }); w.close(); return; }
        w.send({ t: 'ok', id, pvp: this.pvp, l: [[0, this.name], ...[...this.players].map(([i, p]) => [i, p.name])] }); c.id = id; const p = this._add(id, m.n); this.cast({ t: 'j', id, n: p.name }, w); this._world(); return;
      }
      from = c.id;
      if ('sfbkeh'.includes(m.t)) { if (m.t === 'h') { const to = num(m.to, 0, MAX, -1) | 0; if (to !== 0) { for (const [q, d] of this.conns) if (d.id === to) q.send({ t: 'h', to, a: num(m.a, 0, 60), i: from }); return; } } else this.cast({ ...this._slim(m), i: from }, w); }
      else if (m.t === 'x') { w.close(); this._closed(w); return; } else return;
    } else {
      if (m.t === 'ok') { if (this.state !== 'busy') return; this.id = num(m.id, 1, MAX - 1, 1) | 0; this.pvp = m.pvp === true; for (const q of Array.isArray(m.l) ? m.l.slice(0, MAX) : []) if (Array.isArray(q) && num(q[0], 0, MAX) !== this.id) this._add(num(q[0], 0, MAX - 1) | 0, q[1], true); this._hi?.ok(); return; }
      if (m.t === 'no') { const k = ['full', 'version', 'kick'].includes(m.k) ? m.k : 'time'; if (this.state === 'busy') this._hi?.no({ type: k }); else { this.link_no++; this._fail({ type: k }); this.toast(this.err); } return; }
      if (m.t === 'x') { this.link_no++; this._down(); this.toast('La sala se ha cerrado. Sigues jugando solo'); return; }
      if (m.t === 'j') { this._add(num(m.id, 1, MAX - 1) | 0, m.n); return; } if (m.t === 'l') { this._gone(num(m.id, 1, MAX - 1) | 0); return; }
      if (m.t === 'w') { this._clock(m); return; }
      from = num(m.i, 0, MAX - 1, 0) | 0;
    }
    const p = this.players.get(from); if (!p) return;
    if (m.t === 's') { const s = cleanState(m.a); if (s) p.push(s); }
    else if (m.t === 'f') this._shot(p, m); else if (m.t === 'b') this._boom(p, m); else if (m.t === 'h') this._hit(p, num(m.a, 0, 60));
    else if (m.t === 'k') this._koText(from, num(m.by, -1, MAX - 1, -1) | 0); else if (m.t === 'e') this._said(p, num(m.n, 0, PHRASES.length - 1) | 0);
  }
  // relayed messages carry only the fields the protocol has
  _slim(m) { const o = { t: m.t }; for (const k of ['a', 'w', 'p', 'r', 'd', 'n', 'by']) if (own(m, k)) { const v = m[k]; if (typeof v === 'number' || typeof v === 'string' && v.length < 24 || Array.isArray(v) && JSON.stringify(v).length < 600) o[k] = v; } return o; }
  _live() { return ['playing', 'cutscene', 'dead', 'busted'].includes(this.G.state.phase); }
  _shot(p, m) {
    if (!this._live() || !Array.isArray(m.p) || m.p.length !== 6 || this.G.world.space && !p.ped) return; const a = m.p, o = new THREE.Vector3(num(a[0], -2e4, 2e4), num(a[1], -60, 4000), num(a[2], -2e4, 2e4)), d = new THREE.Vector3(num(a[3], -1, 1), num(a[4], -1, 1), num(a[5], -1, 1));
    if (d.lengthSq() < 0.1 || o.distanceTo(this.G.player.position) > 400 || o.distanceTo(p.pos) > 30) return; const W = ['pistol', 'smg', 'shotgun', 'rifle', 'sniper'].includes(m.w) ? m.w : 'pistol';
    this.G.combat.hitscan(o, d, 120, 0, p.ped || 'net', { weapon: W, ignore: p.car && p.cur?.m === 1 ? p.car : p.ped, ghost: true, spread: 0.01 });
  }
  _boom(p, m) {
    if (!this._live() || !Array.isArray(m.p) || this.G.world.space) return; const x = num(m.p[0], -2e4, 2e4), y = num(m.p[1], -60, 4000), z = num(m.p[2], -2e4, 2e4); const now = performance.now(); if (now - (p.boomT || 0) < 150) return; p.boomT = now;
    if (Math.hypot(x - this.G.player.position.x, z - this.G.player.position.z) > 600) return; if (this.pvp) this._hitBy = { id: p.id, t: now };
    this.G.combat.explosion({ x, y, z }, num(m.r, 1, 9, 5), this.pvp ? num(m.d, 0, 120) : 0, 'net');
  }
  _hit(p, a) { const P = this.G.player; if (!this.pvp || this.G.state.phase !== 'playing' || !P.alive || a <= 0) return; this._hitBy = { id: p.id, t: performance.now() }; P.damage(a, { type: 'bullet', position: p.pos.clone(), shooter: p.ped || null }); }
  _koText(id, by) {
    const n = (i) => this.players.get(i)?.name || 'Alguien', me = this.id; if (by === id) by = -1;
    this.toast(by < 0 ? (id === me ? 'Has caído' : `${n(id)} ha caído`) : by === me ? `Has tumbado a ${n(id)}` : id === me ? `${n(by)} te ha tumbado` : `${n(by)} ha tumbado a ${n(id)}`);
  }
  _said(p, n) { p.say = { text: PHRASES[n][0], t: 4 }; p.emo = PHRASES[n][1]; p.emoT = 3.5; if (p.pos.distanceTo(this.G.player.position) > 60) this.toast(`${p.name}: ${PHRASES[n][0]}`); }
  say(n) { if (!this.on || !PHRASES[n]) return; const now = performance.now(); if (now - (this._sayT || 0) < 800) return; this._sayT = now; this.cast({ t: 'e', n }); this.toast(`Tú: ${PHRASES[n][0]}`); const P = this.G.player; if (P.state === 'foot' && P.speed < 0.3) { try { P.setPose(PHRASES[n][1]); clearTimeout(this._poseT); this._poseT = setTimeout(() => P.setPose(null), 2600); } catch (e) { /* no such gesture */ } } }
  _world() { if (this.host && this.on && this._live()) this.cast({ t: 'w', h: r3(this.G.time.hour), k: this.G.gfx?.weather?.kind || 'clear', pvp: this.pvp }); }
  _clock(m) {
    const G = this.G, M = G.missions; if (this.pvp !== (m.pvp === true)) { this.pvp = m.pvp === true; this.toast(this.pvp ? 'Ahora podéis haceros daño' : 'Ya no podéis haceros daño'); this._draw(); }
    if (!this._live() || M?.run || M?.cut || M?._seq || G.intro?.active) return; const h = num(m.h, 0, 24, G.time.hour), d = ((h - G.time.hour + 36) % 24) - 12; if (Math.abs(d) > 0.1) G.time.hour = h % 24;
    if (['clear', 'haze', 'shower'].includes(m.k) && G.gfx?.weather && G.gfx.weather.kind !== m.k && !G.gfx.weatherLock) G.gfx.setWeather(m.k, { seconds: 600 });
  }

  // ---- what this game says
  hitPed(ped, amount, source, dir) { if (this.on && this.pvp && source === 'player' && !(dir?.y > 0.45 && amount > 12)) this._sendHit(ped.net.id, amount); }
  hitCar(v, amount, source) { if (this.on && this.pvp && source === 'player' && v.driver === 'net') this._sendHit(v.net.id, Math.min(8, amount * 0.25)); }
  _sendHit(id, a) { const m = { t: 'h', to: id, a: r2(Math.min(60, a)), i: this.id }; if (this.host) { for (const [w, c] of this.conns) if (c.id === id) w.send(m); } else this.cast(m); }
  _sendState() {
    const G = this.G, P = G.player, now = performance.now(); this.lastSent = now; if (!P?.position) return;
    const out = G.state.phase === 'title' || !!G.intro?.active, D = P.passenger, cur = P.state === 'car' ? P.vehicle : null, W = G.world?.space;
    let mode = out ? 4 : !P.alive ? 3 : cur && D ? D.v.net ? 2 : 4 : cur ? 1 : 0; if (mode === 1) this._drive = cur; let v = this._drive; if (v && (v.removed || v.net || Math.hypot(v.position.x - P.position.x, v.position.z - P.position.z) > 220)) v = this._drive = null;
    if (v && v.exploded && now - (v._boomSent || (v._boomSent = now)) > 3000) v = this._drive = null;
    const o = mode === 1 ? cur : P, vel = o.velocity || { x: 0, z: 0 }, gun = G.combat?.current, S = v?.fs; let car = null;
    if (v) { const e = v.object.rotation; car = [v.id, v.type, v.modelKey, '#' + v.color.getHexString(), r2(v.position.x - (S?.ox || 0)), r2(v.y), r2(v.position.z - (S?.oz || 0)), r3(wrap(v.heading)), r2(v.speed), r3(v.steer), r3(v.boat ? v.pitch : v.airPitch + v.tiltX), r3(v.boat ? v.roll : v.tiltZ + v.airRoll), (v.braking ? 1 : 0) | (v.sirenOn ? 2 : 0) | (v.exploded ? 4 : 0) | (v.airborne ? 8 : 0), Math.round(v.health), S ? S.q.toArray().map(r3) : null, r2(v.air ? v.air.rotor : Math.min(1, v.rpm || 0))]; void e; }
    const wp = !gun || gun === 'fist' || mode === 1 ? 0 : ['smg', 'rifle', 'shotgun', 'sniper'].includes(gun) ? 2 : 1, stop = !this._live();
    this.cast({ t: 's', i: this.id, a: [r3(now / 1000), mode, r2(P.position.x), r2(P.position.y), r2(P.position.z), r3(wrap(P.heading || 0)), stop ? 0 : r2(vel.x), stop ? 0 : r2(vel.z), W?.id ? String(W.id) : '', P.isAiming ? 1 : 0, wp, (G.state.phase === 'paused' || G.state.phase === 'map' || document.hidden ? 1 : 0) | (G.state.phase === 'cutscene' ? 2 : 0), mode === 2 ? [D.v.net.id, D.seat || 0] : null, car] });
  }
  // F next to a friend's car: he takes the free seat
  ride(v) {
    const taken = new Set([...this.players.values()].filter((p) => p.cur?.m === 2 && p.cur.ride?.id === v.net.id).map((p) => p.cur.ride.seat)), M = v.meta, seats = M.seats ? M.seats.length : (M.pass ? 1 : 0) + (M.rearPass ? 1 : 0); let s = 0; while (taken.has(s)) s++;
    if (s >= Math.min(2, seats)) { this.toast('No cabe nadie más'); return false; } if (Math.abs(v.speed) > 6) { this.toast('Que pare primero'); return false; }
    if (!this.G.player.rideAs(v, { seat: s, canLeave: true })) return false; if (this.G.player.passenger) this.G.player.passenger.seat = s; return true;
  }
  goTo(id) {
    const p = this.players.get(id), s = p?.cur, G = this.G, P = G.player, M = G.missions; if (!s || s.m === 4) { this.toast(`${p?.name || 'Tu amigo'} todavía no está en la ciudad`); return; }
    if (G.state.phase === 'title' || G.intro?.active) { this.toast('Empieza a jugar primero'); return; } if (M?.run || M?.cut || M?._seq || M?.side || G.police?.wanted > 0 || !P.alive) { this.toast('Ahora no: acaba la misión o despista a la policía'); return; } if (G.world.space || s.room) { this.toast('Los dos tenéis que estar en la calle'); return; } if (s.m !== 0 && s.y > 25) { this.toast(`${p.name} está volando. Espera a que baje`); return; }
    const a = s.h + Math.PI / 2, x = s.x + Math.sin(a) * 3, z = s.z + Math.cos(a) * 3; if (G.state.phase !== 'playing') G.setPhase('playing'); this.close();
    const S = G.world.supportAt?.(x, z, s.y + 1.5), c = G.world.collideAt?.(x, z, 0.4, s.y); P.teleport(c?.hit ? c.x : x, Math.max(s.y, S?.y ?? S?.h ?? 0), c?.hit ? c.z : z, s.h); this.toast(`Con ${p.name}`);
  }
  update(dt) {
    if (!this.on) return; const live = this._live(); this.acc += dt; if (this.acc >= 1 / HZ) { this.acc = Math.min(this.acc - 1 / HZ, 1 / HZ); this._sendState(); }
    if (live) for (const p of this.players.values()) { try { p.update(dt); } catch (e) { if (!p.bad) { p.bad = true; console.error('[net player]', e); } } }
    this._tags(live);
  }
  reset() { this._drive = null; for (const p of this.players.values()) { p.dropPed(); p.dropCar(); } }
  // friends for the radar and the map: { x, z, h, color, name }
  blips() { const L = []; if (this.on) for (const p of this.players.values()) if (p.cur && p.cur.m !== 4) L.push({ x: p.cur.x, z: p.cur.z, h: p.cur.h, color: p.color, name: p.name }); return L; }

  // ---- page: name tags, messages, phrases, panel
  _dom() {
    const st = document.createElement('style'); st.textContent = `
#sr-net-tags{position:fixed;inset:0;z-index:3;pointer-events:none;overflow:hidden}
#sr-net-tags>div{position:absolute;left:0;top:0;display:flex;flex-direction:column;align-items:center;gap:4px;font:700 16px/1.1 "Barlow Condensed","Arial Narrow",Arial,sans-serif;color:#fff;white-space:nowrap;will-change:transform}
#sr-net-tags .n{padding:3px 8px 4px;background:rgba(14,27,32,.8);border-bottom:3px solid var(--c)}
#sr-net-tags .b{padding:6px 11px 7px;background:#f6efe0;color:#0e1b20;font-size:19px;border-radius:3px}#sr-net-tags .b:empty{display:none}
#sr-net-toast{position:fixed;left:50%;top:76px;transform:translateX(-50%);z-index:60;display:flex;flex-direction:column;gap:6px;align-items:center;pointer-events:none}
#sr-net-toast div{padding:8px 14px 9px;background:rgba(14,27,32,.92);border-left:4px solid #e9b44c;color:#f6efe0;font:600 18px/1.2 "Barlow Condensed","Arial Narrow",Arial,sans-serif;max-width:min(520px,88vw)}
#sr-net-chip{position:fixed;left:50%;top:14px;transform:translateX(-50%);z-index:5;display:none;min-height:36px;padding:6px 14px;border:0;background:rgba(14,27,32,.78);color:#f6efe0;font:700 16px/1 "Barlow Condensed","Arial Narrow",Arial,sans-serif;cursor:pointer}
body.sr-net-on[data-phase=playing] #sr-net-chip{display:block}#sr-net-chip b{color:#e9b44c}@media (pointer:coarse){#sr-net-chip{min-height:44px}}
#sr-net-wheel{position:fixed;left:50%;bottom:16vh;transform:translateX(-50%);z-index:6;display:none;grid-template-columns:repeat(3,auto);gap:6px;padding:10px;background:rgba(14,27,32,.92)}#sr-net-wheel.on{display:grid}
#sr-net-wheel button{min-height:44px;padding:8px 14px;border:0;background:rgba(246,239,224,.1);color:#f6efe0;font:600 18px/1.1 "Barlow Condensed","Arial Narrow",Arial,sans-serif;text-align:left;cursor:pointer}#sr-net-wheel button b{color:#e9b44c;margin-right:8px}#sr-net-wheel button:hover{background:#f2402f}
#sr-net{position:fixed;inset:0;z-index:61;display:none;align-items:center;justify-content:center;padding:16px;background:rgba(8,16,20,.72)}#sr-net.on{display:flex}
#sr-net .caja{width:min(620px,100%);max-height:100%;overflow:auto;background:#0e1b20;border-top:6px solid #f2402f;padding:22px 26px 24px;color:#f6efe0;font:500 18px/1.4 Barlow,Arial,sans-serif}
#sr-net h2{margin:0;font:400 34px/1.1 Anton,Impact,sans-serif;text-transform:uppercase}#sr-net h3{margin:20px 0 8px;font:700 19px/1.2 "Barlow Condensed","Arial Narrow",Arial,sans-serif;color:#e9b44c}#sr-net p{margin:8px 0;max-width:60ch}#sr-net small{display:block;margin-top:16px;font-size:14.5px;line-height:1.4;color:#c5d3d2}
#sr-net .fila{display:flex;gap:10px;align-items:center;flex-wrap:wrap}#sr-net input[type=text]{flex:1 1 180px;min-width:0;height:48px;padding:0 14px;border:2px solid #3a525a;background:#14262d;color:#fff;font:600 20px Barlow,Arial,sans-serif;border-radius:2px}#sr-net input:focus-visible,#sr-net button:focus-visible{outline:3px solid #e9b44c;outline-offset:2px}
#sr-net button{min-height:48px;padding:8px 20px;border:0;border-radius:2px;background:#f2402f;color:#fff;font:700 20px/1.1 "Barlow Condensed","Arial Narrow",Arial,sans-serif;cursor:pointer}#sr-net button.g{background:#24404a}#sr-net button.p{min-height:40px;padding:6px 14px;font-size:17px}#sr-net button:hover{filter:brightness(1.15)}#sr-net button:disabled{opacity:.45}
#sr-net .cod{font:400 52px/1.1 Anton,Impact,sans-serif;letter-spacing:.12em;color:#fff;user-select:all}#sr-net .cab{display:flex;justify-content:space-between;gap:16px;align-items:flex-start}#sr-net .err{padding:10px 14px;background:#5a1a16;color:#ffe3dc}#sr-net ul{list-style:none;margin:0;padding:0}#sr-net li{display:flex;align-items:center;gap:10px;padding:8px 0;border-bottom:1px solid #22383f}#sr-net li i{width:14px;height:14px;flex:none}#sr-net li span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis}#sr-net label{display:flex;gap:12px;align-items:center;margin-top:14px;min-height:44px;cursor:pointer}#sr-net input[type=checkbox]{width:24px;height:24px;accent-color:#f2402f}
@media (max-width:520px){#sr-net .caja{padding:18px 16px 20px}#sr-net .cod{font-size:40px}#sr-net h2{font-size:28px}#sr-net-wheel{grid-template-columns:repeat(2,auto)}}`;
    document.head.append(st); const mk = (t, id) => { const e = document.createElement(t); e.id = id; document.body.append(e); return e; };
    this.elTags = mk('div', 'sr-net-tags'); this.elToast = mk('div', 'sr-net-toast'); this.elToast.setAttribute('role', 'status'); this.elWheel = mk('div', 'sr-net-wheel'); this.elChip = mk('button', 'sr-net-chip'); this.elChip.type = 'button'; this.elPanel = mk('div', 'sr-net');
    this.elChip.onclick = () => this._setWheel(!this.wheel);
    PHRASES.forEach(([t], i) => { const b = document.createElement('button'); b.type = 'button'; b.innerHTML = `<b>${i + 1}</b>${t}`; b.onclick = () => { this.say(i); this._setWheel(false); }; this.elWheel.append(b); });
    for (const e of [this.elPanel, this.elWheel, this.elChip]) for (const t of ['pointerdown', 'mousedown', 'touchstart', 'click', 'wheel']) e.addEventListener(t, (q) => { if (t === 'click' && q.target === this.elPanel) this.close(); q.stopPropagation(); }, { passive: true });
  }
  toast(text) { const d = document.createElement('div'); d.textContent = text; this.elToast.append(d); while (this.elToast.children.length > 4) this.elToast.firstChild.remove(); setTimeout(() => d.remove(), 4200); }
  _setWheel(on) { this.wheel = !!on && this.on; this._wheelDraw(); }
  _wheelDraw() { this.elWheel?.classList.toggle('on', this.wheel); }
  // true: the key was for this module (panel, phrases). input.js and hud.js ask before they use a key
  keyTrap(e) {
    if (e._net !== undefined) return e._net; e._net = false; const c = e.code;
    if (this.panelOpen) { e._net = true; if (c === 'Escape') { e.preventDefault(); this.close(); } return true; }
    if (!this.on || this.G.state.phase !== 'playing' || this.G.state.uiOpen) return false;
    if (c === 'KeyB' && !e.repeat) { this._setWheel(!this.wheel); return (e._net = true); }
    if (this.wheel) { const m = /^(?:Digit|Numpad)([1-9])$/.exec(c); if (m) { this.say(m[1] - 1); this._setWheel(false); return (e._net = true); } if (c === 'Escape') { this._setWheel(false); return (e._net = true); } }
    return false;
  }
  open() { this.panelOpen = true; this.err = ''; this.elPanel.classList.add('on'); this.G.input?.unlock?.(); this._draw(); this.elPanel.querySelector('input,button.pri')?.focus(); }
  close() { this.panelOpen = false; this.elPanel.classList.remove('on'); }
  _tags(live) {
    const cam = this.G.camera, W = innerWidth, H = innerHeight, here = this.G.world?.space?.id || '';
    for (const p of this.players.values()) {
      let e = p.tag; if (!e) { e = p.tag = document.createElement('div'); e.innerHTML = '<span class="b"></span><span class="n"></span>'; e.style.setProperty('--c', p.color); this.elTags.append(e); }
      const s = p.cur, v = this._v; let on = live && !!s && s.m !== 4 && s.room === here && this.G.state.phase === 'playing';
      if (on) { const q = p.ped; if (q?.seat) v.copy(q.position).setY(q.position.y + 1.2); else v.set(s.x, s.y + 2.12, s.z); const d = v.distanceTo(cam.position); v.project(cam); on = v.z < 1 && d < 180 && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1;
        if (on) { const t = p.name + (s.fl & 1 ? ' · en pausa' : s.fl & 2 ? ' · en una escena' : d > 25 ? ` · ${Math.round(d)} m` : ''); if (e._t !== t) e.lastChild.textContent = e._t = t; const b = p.say?.text || ''; if (e._b !== b) e.firstChild.textContent = e._b = b; e.style.transform = `translate(${((v.x + 1) / 2 * W).toFixed(1)}px,${((1 - v.y) / 2 * H).toFixed(1)}px) translate(-50%,-100%)`; } }
      const dsp = on ? '' : 'none'; if (e.style.display !== dsp) e.style.display = dsp;
    }
  }
  _draw() {
    if (!this.elChip) return; const n = this.players.size + 1; this.elChip.innerHTML = `<b>${n}</b> en la sala · Frases${matchMedia('(pointer:coarse)').matches ? '' : ' (B)'}`;
    if (!this.panelOpen) return; const E = this.elPanel, el = (t, o = {}, ...k) => { const e = Object.assign(document.createElement(t), o); e.append(...k); return e; }, btn = (text, fn, cls = '') => el('button', { type: 'button', textContent: text, className: cls, onclick: fn });
    const box = el('div', { className: 'caja' }); box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', 'Multijugador'); box.append(el('div', { className: 'cab' }, el('h2', { textContent: 'Multijugador' }), btn('Cerrar', () => this.close(), 'g p')));
    if (this.err) box.append(el('p', { className: 'err', textContent: this.err }));
    if (this.blocked) { const a = el('a', { href: HOME, target: '_blank', rel: 'noopener', textContent: HOME }); a.style.color = '#e9b44c'; box.append(el('p', { textContent: 'Aquí dentro el juego no puede conectarse con otros jugadores. Para jugar con amigos, abridlo todos en su página:' }), el('p', {}, a)); }
    else if (this.state === 'busy') box.append(el('p', { textContent: this.host ? 'Creando la sala…' : 'Entrando en la sala…' }), btn('Cancelar', () => { this.link_no++; this._down(); }, 'g'));
    else if (this.state === 'off') {
      const nick = el('input', { type: 'text', maxLength: 14, value: this.name, placeholder: 'Un apodo, no tu nombre real', autocomplete: 'off', spellcheck: false }); nick.setAttribute('aria-label', 'Apodo'); const keep = () => { this.name = nick.value.trim() ? cleanName(nick.value) : ''; store.set('solrojo.nick', this.name); };
      const code = el('input', { type: 'text', maxLength: 8, value: this._code || this.invite || '', placeholder: 'Código de 6', autocomplete: 'off', spellcheck: false }); code.setAttribute('aria-label', 'Código de la sala'); code.style.textTransform = 'uppercase'; const go = () => { keep(); this._code = code.value; this.join(code.value); };
      nick.onchange = keep; code.onkeydown = (e) => { if (e.key === 'Enter') go(); };
      box.append(el('p', { textContent: 'Una sala privada para ti y hasta cinco amigos. Solo entra quien tenga el código.' }), el('h3', { textContent: 'Tu apodo' }), el('div', { className: 'fila' }, nick), el('h3', { textContent: 'Entrar en la sala de un amigo' }), el('div', { className: 'fila' }, code, btn('Entrar', go, 'pri')), el('h3', { textContent: 'O crea la tuya' }), btn('Crear sala', () => { keep(); this.create(); }),
        el('small', { textContent: 'Compartís la ciudad: os veis andar, conducir, volar y disparar, y podéis ir en el mismo coche. El tráfico, la policía, las misiones y el dinero son de cada uno. Para encontraros se usa un servicio gratuito, PeerJS. Después los ordenadores se conectan entre sí y pueden ver la dirección de internet del otro: juega solo con gente que conozcas.' }));
    } else {
      const link = location.origin + location.pathname + '?sala=' + this.code;
      box.append(el('h3', { textContent: 'Código de la sala' }), el('div', { className: 'cod', textContent: this.code }), el('div', { className: 'fila' }, btn('Copiar enlace', async (e) => { const b = e.currentTarget; try { await navigator.clipboard.writeText(link); b.textContent = 'Copiado'; } catch (q) { b.textContent = 'Copia el código a mano'; } }, 'g')), el('h3', { textContent: `Jugadores, ${n} de ${MAX}` }));
      const ul = el('ul'); const row = (id, name, c, ...k) => { const i = el('i'); i.style.background = c; ul.append(el('li', {}, i, el('span', { textContent: name }), ...k)); }; row(this.id, this.name + ' (tú)' + (this.host ? ', anfitrión' : ''), COLORS[this.id]);
      for (const p of this.players.values()) row(p.id, p.name + (p.id === 0 ? ', anfitrión' : ''), p.color, btn('Ir a su lado', () => this.goTo(p.id), 'g p'), ...(this.host ? [btn('Sacar', () => this.kick(p.id), 'g p')] : []));
      const ck = el('input', { type: 'checkbox', checked: this.pvp, disabled: !this.host, onchange: () => { this.pvp = ck.checked; this._world(); if (!this._live()) this.cast({ t: 'w', h: this.G.time.hour, k: this.G.gfx?.weather?.kind || 'clear', pvp: this.pvp }); } });
      box.append(ul, el('label', {}, ck, el('span', { textContent: this.host ? 'Podemos hacernos daño' : 'Podéis haceros daño (lo decide el anfitrión)' })), el('p', { textContent: this.G.state.phase === 'title' ? 'Cierra esto y empieza a jugar. En la ciudad, pulsa B para las frases y F junto al coche de un amigo para subir.' : 'Pulsa B para las frases y F junto al coche de un amigo para subir con él.' }), btn('Salir de la sala', () => this.leave(), 'g'));
    }
    const f = E.contains(document.activeElement); E.replaceChildren(box); if (f) box.querySelector('input,button')?.focus();
  }
}
