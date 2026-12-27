// SOL ROJO — Puerto Palmera · police.js
// Wanted level (0-5 stars), witnesses & heat, evasion / search area, responders
// (patrol cars that chase & ram, cops on foot that arrest or shoot), roadblocks,
// the "Unidad Especial" SUVs and a police helicopter with a searchlight.
// Talks to other modules only through G / G.events (every optional call guarded).
import * as THREE from 'three';
import { clamp, lerp, damp, dampAngle, wrapAngle, TAU } from './util.js';
import { AIRPORT } from './layout.js';

// ----------------------------------------------------------------------------- tuning
// Per-star unit caps (a "fair" AAA chase: pressure ramps up, never a swarm):
//   1★ 1 car · 2★ 2 cars · 3★ 3 cars + up to 4 officers on foot · 4★ 4 cars + roadblocks
//   5★ 5 cars (incl. the Unidad Especial SUVs) + helicopter marksman
const CAR_WANT = [0, 1, 2, 3, 4, 5];      // chasing cars per star level (parked/deployed cars included)
const FOOT_WANT = [0, 2, 3, 4, 5, 6];     // max cops on foot per star level (roadblock officers included)
const MAX_CARS = 5;                       // chasing cars (roadblocks separate)
const MAX_FOOT = 6;
// spawn ring (m) per star: at high heat units are dispatched from closer (still never in view)
const SPAWN_MIN_W = [70, 70, 70, 55, 50, 50];
const SPAWN_MAX_W = [160, 160, 155, 125, 115, 110];
// dispatch delay before the first unit is sent (s) and between reinforcements
const DISPATCH_DELAY = [0, 3.0, 2.4, 1.0, 0.6, 0.5];
const REINFORCE_GAP = [0, 6, 4.5, 2.6, 2.0, 1.5];
// Gunfire balance. Every police bullet aimed at the player goes through _fireAtPlayer(), which rolls
// the hit chance (star base × distance × player speed × "settled aim" × light) and then a leaky
// damage bucket caps the incoming damage per second, whatever the number of shooters.
// Target (counted from the moment the stars appear, arrival of the units included) for a player
// standing still in the open: ~15-18 s at 3★, ~11-13 s at 4★, ~8-10 s at 5★; moving, driving or
// fighting from cover at least doubles it. At 1-2★ police gunfire / batons never kill (arrest only).
const HIT_BASE = [0, 0.30, 0.34, 0.46, 0.58, 0.62];
const MAX_DPS = [0, 3.2, 4.6, 16, 21, 25];        // sustained police damage per second (health points)
const DPS_BURST = 1.0;                            // bucket capacity in seconds of MAX_DPS
const COP_DMG = [0, 5, 6, 8, 9, 10];              // pistol bullet damage per star (smg ×0.8)
const ARREST_DIST = 2.2, ARREST_TIME = 2.0;
// Interiors: at RAID_WANTED stars officers who saw the player go in follow him after RAID_DELAY s, one every RAID_GAP s
const RAID_WANTED = 3, RAID_MAX = 3, RAID_DELAY = 8, RAID_GAP = 1.3;
// Air: the helicopter goes up at HELI_AIR_WANTED stars when the player flies, keeps AIR_BACK m behind and AIR_UP m above him
const HELI_AIR_WANTED = 3, AIR_BACK = 34, AIR_UP = 9, AIR_TOP = 78;

// crime table: min = stars it puts you at when witnessed, heat = added heat,
// hear = cops hear it within this radius without line of sight, phone = witnesses call it in
const CRIMES = {
  assault: { min: 1, heat: 0.35 },
  shooting: { min: 1, heat: 0.28, hear: 60 },
  carjack: { min: 1, heat: 0.55, phone: true, delay: 5 },   // the driver has a phone too
  carTheft: { min: 1, heat: 0.4 },                             // a broken window and its alarm are always reported (loud)
  hitPed: { min: 1, heat: 0.35 },
  murder: { min: 2, heat: 1.0, phone: true },
  explosion: { min: 1, heat: 0.6, hear: 80, phone: true },
  ramPolice: { min: 1, heat: 0.35, auto: true },
  policeHeli: { min: 2, heat: 0.4, auto: true },  // taken from the roof of the station
  trespass: { min: 1, heat: 0.15, auto: true },   // a car on the runway: the tower sees everything
  default: { min: 1, heat: 0.3 },
};

// all lines are original
const SHOUT_STOP = ['¡Alto! ¡Policía!', '¡Quieto ahí!', '¡Las manos donde pueda verlas!', '¡Al suelo, ya!', '¡No te muevas!', '¡Se acabó la carrera, amigo!'];
const SHOUT_FIGHT = ['¡Suelta el arma!', '¡Está armado! ¡Cubríos!', '¡Agente pide refuerzos!', '¡Fuego, fuego!', '¡No le dejéis escapar!', '¡Rodeadlo!'];
const SHOUT_SEEN = ['¡Sospechoso a la vista!', '¡Ahí está!', '¡Lo tengo, lo tengo!', '¡Contacto visual!'];
const RADIO_UP = [
  '',
  'Atención unidades: incidente en {d}. Acudan con precaución.',
  'Persecución activa en {d}. Todas las patrullas cercanas, apoyen.',
  'Sospechoso armado y peligroso en {d}. Autorizado el uso de la fuerza.',
  'Cortad las calles: controles de carretera y apoyo aéreo en camino.',
  'Desplegad a la Unidad Especial. Objetivo prioritario en {d}.',
];
const SHOUT_AIR = ['¡Aquí Garza Uno! ¡Pose ese aparato ahora mismo!', '¡Está usted volando muy mal y muy buscado!', '¡Aterrice donde podamos verle las manos!', '¡Última vuelta, piloto! ¡Al suelo!'];
const SHOUT_RAID = ['¡Policía! ¡Vamos a entrar!', '¡Sabemos que estás ahí dentro!', '¡Sal con las manos en alto o entramos!'];
const RADIO_LOST = ['Hemos perdido al sospechoso. Volved a patrulla.', 'Sin rastro del objetivo. Fin de la búsqueda.', 'Ni rastro. Todas las unidades, retomad la ronda.'];

// scratch
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _d = new THREE.Vector3();
const _q = new THREE.Quaternion(), _up = new THREE.Vector3(0, 1, 0), _down = new THREE.Vector3(0, -1, 0);
const _m4 = new THREE.Matrix4();
const _sphere = new THREE.Sphere();

const hyp = Math.hypot;

export class Police {
  constructor(G) {
    this.G = G;
    this.wanted = 0;
    this.heat = 0;
    this.evading = false;
    this.searchCenter = { x: 0, z: 0 };
    this.searchRadius = 0;
    this.units = [];                 // radar: [{x, z, kind:'car'|'foot'|'heli', type}]
    this.lastKnown = { x: 0, z: 0 };
    this.cars = [];                  // chase car records
    this.cops = [];                  // foot cop records
    this.roadblocks = [];
    this.heli = null;
    this.t = 0;
    this.frame = 0;
    this.seenT = -99;                // last time any unit saw the player
    this.clearT = 0;                 // evasion timer
    this.hostileT = -99;             // last time the player attacked the police
    this.arrestT = 0;
    this.spawnT = 0;
    this.rbT = 0;
    this.sweepI = 0;
    this.sweepT = 0;
    this.calls = [];                 // delayed witness phone calls
    this.shoutT = -99;
    this.radioT = -99;
    this.helpT = -99;
    this.footOK = true;
    this.contact = false;            // a unit has actually laid eyes on the player since the crime
    this.lastVel = { x: 0, z: 0 };   // player velocity at the last sighting (search extrapolation)
    this.bust = null;                // arrest presentation in progress
    this._bustCam = false;
    this._unitPool = [];
    this.settle = 0;                 // 0..1: police aim settles on a suspect standing still in the open
    this.raid = null;                // officers about to follow him into a building
    this.runwayPass = 0;             // > 0: scripted scenes may drive on the runway (missions: += 1 in start, -= 1 in cleanup)
    this._runwayT = -99; this._runwayIn = false;
    this.dmgBucket = 0;              // leaky bucket of recent police gunfire damage (DPS cap)
    this._frustum = new THREE.Frustum();
    this._pv = new THREE.Matrix4();
    this.debug = { carsSpawned: 0, copsSpawned: 0, shots: 0, hits: 0, capped: 0, blocked: 0, dmg: 0, roadblocks: 0, evaded: 0, busted: 0, heli: 0 };
  }

  async init() {
    const G = this.G;
    const ev = G.events;
    ev?.on?.('crime', (e) => this._onCrime(e || {}));
    ev?.on?.('vehicle:exploded', (e) => this._onVehicleExploded(e || {}));
    ev?.on?.('combat:hit', (e) => this._onCombatHit(e || {}));
    ev?.on?.('shot', (e) => this._onShot(e || {}));
    ev?.on?.('player:respawned', () => { this.clear(true); this._endBustCam(); });
    ev?.on?.('phase', (e) => { if (e?.phase === 'title') this.clear(true); });
    ev?.on?.('interior:enter', (e) => this._onRoomEnter(e || {}));
    ev?.on?.('interior:exit', (e) => this._onRoomExit(e || {}));
    this._buildFallbackCopAssets();
  }

  // ======================================================================= public API
  setWanted(n) {
    n = clamp(Math.round(+n || 0), 0, 5);
    if (n <= 0) { this.clear(); return; }
    const old = this.wanted;
    this.heat = n + 0.0001;
    this.wanted = n;
    this._know();
    if (n !== old) this._onLevelChange(old, n);
  }

  addHeat(amount) {
    if (!(amount > 0)) return;
    const old = this.wanted;
    this.heat = clamp(this.heat + amount, 0, 5.999);
    this.wanted = clamp(Math.floor(this.heat), 0, 5);
    if (this.wanted > 0) this._know();
    if (this.wanted !== old) this._onLevelChange(old, this.wanted);
  }

  clear(silent = false) {
    const old = this.wanted;
    this.wanted = 0; this.heat = 0;
    this.evading = false; this.clearT = 0; this.arrestT = 0;
    this.searchRadius = 0;
    this.hostileT = -99;
    this.calls.length = 0;
    this.contact = false;
    this.bust = null; this.raid = null;
    this.settle = 0; this.dmgBucket = 0;
    for (const c of this.cars) this._releaseCar(c);
    this.cars.length = 0;
    for (const rb of this.roadblocks) this._releaseRoadblock(rb);
    this.roadblocks.length = 0;
    for (const r of this.cops) r.state = 'leave';
    if (this.heli) this.heli.state = 'leave';
    if (old > 0 && !silent) this.G.events?.emit?.('police:cleared', {});
  }

  // read-only summary (handy for tests / hud)
  stats() {
    return {
      wanted: this.wanted, heat: +this.heat.toFixed(2), evading: this.evading,
      cars: this.cars.length, cops: this.cops.length, roadblocks: this.roadblocks.length,
      heli: this.heli ? this.heli.state : null, clearT: +this.clearT.toFixed(1),
      searchRadius: this.searchRadius, seenAgo: +(this.t - this.seenT).toFixed(1), debug: this.debug,
    };
  }

  // ======================================================================= events
  _playerPos() {
    const P = this.G.player;
    if (!P) return null;
    return P.vehicle?.position || P.position;
  }
  _playerVel() {
    const P = this.G.player;
    return P?.vehicle?.velocity || P?.velocity || null;
  }
  _playerSpeed() {
    const v = this._playerVel();
    return v ? hyp(v.x, v.z) : 0;
  }
  // height of the player's feet / wheels, and whether police on the ground can physically reach him there
  _playerY() { const P = this.G.player; return P?.vehicle ? P.vehicle.position.y || 0 : P?.position?.y || 0; }
  // flying: any aircraft off its wheels, however low, or a parachute
  _airborne() { const P = this.G.player, v = P?.vehicle; if (v) return !!v.air && (this._playerY() > 4 || (v.air.onGround === false && (v.air.agl ?? 0) > 0.3)); return P?.motion?.kind === 'chute'; }
  // same storey: officers on the street, on a roof and in a room share x, z
  _level(p, tol = 3) { return Math.abs((p.position.y || 0) - this._playerY()) <= tol; }
  _indoors() { return !!this.G.world?.space; }
  _playing() { return this.G.state?.phase === 'playing'; }

  _know() {
    if (this.t - (this.foamT ?? -9) < 0.25) return;      // hidden in the foam of the car wash (missions._foam)
    const pp = this._playerPos();
    if (pp) { this.lastKnown.x = pp.x; this.lastKnown.z = pp.z; }
    const pv = this._playerVel();
    if (pv) { this.lastVel.x = pv.x; this.lastVel.z = pv.z; }
    this.seenT = this.t; this.clearT = 0;
  }
  // how long units keep tracking the player after losing sight of them
  _memory() { return 6 + 0.5 * this.wanted; }
  _knows() { return this.t - this.seenT < this._memory(); }
  // in the camera frustum AND not hidden behind a building
  _visible(x, z, r = 4, y = 1.2) {
    if (!this._inView(x, z, r, y)) return false;
    const cam = this.G.camera;
    return this._los(cam.position.x, cam.position.y, cam.position.z, x, y + 0.6, z);
  }
  _isRoadblockCar(v) { return !!v && this.roadblocks.some((rb) => rb.cars.includes(v)); }

  _raise(min, heat) {
    const old = this.wanted;
    this.heat = clamp(Math.max(this.heat + heat, min + 0.0001), 0, 5.999);
    this.wanted = clamp(Math.floor(this.heat), 0, 5);
    this._know();
    if (this.wanted !== old) this._onLevelChange(old, this.wanted);
  }

  _onLevelChange(old, n) {
    const G = this.G;
    G.events?.emit?.('police:wanted', { wanted: n, prev: old });
    if (n > old) {
      if (old === 0) { this.spawnT = this.t + DISPATCH_DELAY[n]; this.contact = false; }      // dispatch reaction time
      else this.spawnT = Math.min(this.spawnT, this.t + 0.6);
      if (this.t - this.radioT > 5 && n >= 1) {
        this.radioT = this.t;
        const pp = this._playerPos();
        const d = (pp && G.world?.districtName?.(pp.x, pp.z)) || 'Puerto Palmera';
        G.hud?.subtitle?.('Central', RADIO_UP[n].replace('{d}', d), 3800);
      }
    }
  }

  _isCopPed(p) { return !!p && (p.kind === 'cop' || p.isCop || !!p._police); }

  _onCrime(e) {
    const G = this.G;
    if (G.state?.phase !== 'playing') return;
    // crimes committed by NPCs (gang fights...) are ignored unless flagged as player's
    if (e.byNpc || (e.shooter && e.shooter !== 'player' && e.shooter !== G.player)) return;
    const pp = this._playerPos();
    const pos = e.position || pp;
    if (!pos) return;
    const cfg = CRIMES[e.type] || CRIMES.default;
    if (e.type === 'ramPolice') {
      const rv = e.vehicle;
      // bumping a parked/empty unit or crashing through a roadblock is not an assault on officers
      if (rv && (this._isRoadblockCar(rv) || (rv.driver !== 'police' && rv.driver !== 'ai'))) return;
      // at 3+ stars the chase is already violent: ramming a unit barely moves the needle
      if (this.wanted >= 3) { this.hostileT = this.t; this._raise(this.wanted, 0.08); return; }
    }
    let min = cfg.min, heat = cfg.heat, witnessed = !!cfg.auto;
    let victim = e.ped || e.victim || e.target || null;
    if (typeof victim !== 'object') victim = e.ped || null;
    const copVictim = this._isCopPed(victim) || e.cop === true || e.victimKind === 'cop';
    if (copVictim && victim && typeof victim === 'object') {
      // the same kill can arrive both as combat:hit and as a crime: count it once
      const dead = e.type === 'murder' || victim.alive === false;
      if (dead) {
        if (victim._copKillT !== undefined && this.t - victim._copKillT < 2) { this.hostileT = this.t; return; }
        victim._copKillT = this.t;
      }
    }
    const polVeh = e.type !== 'trespass' && (e.police === true || !!e.vehicle?.isPolice);
    if (copVictim) {
      witnessed = true; this.hostileT = this.t;
      const dead = e.type === 'murder' || victim?.alive === false;
      if (dead) { min = 3; heat = 1.5; } else { min = Math.max(min, 1); heat += 0.25; }
    }
    if (/^car/.test(e.type) && e.vehicle && !(e.vehicle.hot > (G.vehicles?.t || 0))) e.vehicle.hot = (G.vehicles?.t || 0) + 300;
    if (polVeh && e.type !== 'ramPolice') { witnessed = true; min = Math.max(min, 2); heat += 0.3; }
    if (e.type === 'hitPed' && (e.severity || 1) >= 2) heat += 0.2;
    if (!witnessed) witnessed = this._witnessed(pos, cfg.hear || 0);
    if (witnessed) {
      // heat scales a bit with reported severity
      const sev = typeof e.severity === 'number' ? clamp(e.severity, 0.2, 2) : 1;
      this._raise(min, heat * (0.75 + sev * 0.25));
    } else if (cfg.phone || e.loud || (e.severity || 0) >= 1 && (e.type === 'murder' || e.type === 'hitPed')) {
      // a civilian may call it in
      if (this.calls.length < 4) this.calls.push({ t: this.t + (cfg.delay || (e.loud ? 6 : 3)), stolen: /^car/.test(e.type) ? e.vehicle : null, x: pos.x, y: pos.y || 0, z: pos.z, type: e.type });
    }
  }

  _onVehicleExploded(e) {
    const v = e.v;
    if (!v || !v.isPolice || !this._playing()) return;
    const pp = this._playerPos();
    if (!pp) return;
    const d = hyp(v.position.x - pp.x, v.position.z - pp.z);
    if (this._indoors()) return;
    if (d < 90 || this.wanted > 0) { this.hostileT = this.t; this._raise(Math.min(5, Math.max(2, this.wanted + 1)), 0); }
  }

  _onCombatHit(e) {
    const tg = e.target;
    if (!tg || !this._playing()) return;
    if (e.type === 'ped' || e.type === 'melee') {
      if (this._isCopPed(tg)) {
        this.hostileT = this.t;
        if (e.kill) {
          if (tg._copKillT !== undefined && this.t - tg._copKillT < 2) return; // already counted via 'crime'
          tg._copKillT = this.t;
          this._raise(3, 1.5);
        } else this._raise(Math.max(2, this.wanted), 0.35);
      }
    } else if (e.type === 'vehicle' && tg.isPolice && (tg.driver === 'police' || tg.driver === 'ai')) {
      this.hostileT = this.t;
      this._raise(Math.max(1, this.wanted), 0.15);
    }
  }

  _onShot(e) {
    if (!this._playing() || e.shooter !== 'player' || !e.position) return;
    // shooting right next to cops makes them hostile even at low wanted levels
    const p = e.position;
    for (const r of this.cops) {
      const q = r.ped.position;
      if (r.ped.alive !== false && Math.abs(q.y - (p.y || 0)) < 12 && hyp(q.x - p.x, q.z - p.z) < 22) { if (this.wanted > 0) this.hostileT = this.t; break; }
    }
  }

  // ======================================================================= perception
  _los(ax, ay, az, bx, by, bz) {
    const W = this.G.world;
    if (!W?.raycast) return true;
    _a.set(ax, ay, az);
    _d.set(bx - ax, by - ay, bz - az);
    const len = _d.length();
    if (len < 0.5) return true;
    _d.multiplyScalar(1 / len);
    let hit = null;
    try { hit = W.raycast(_a, _d, len); } catch (e) { return true; }
    return !hit || hit.dist >= len - 0.7;
  }

  _night() { return this.G.world?.nightFactor ?? (this.G.world?.isNight?.() ? 1 : 0); }

  // is a crime at pos witnessed by any cop / police car / helicopter?
  _witnessed(pos, hear) {
    const G = this.G;
    const night = this._night();
    const footR = lerp(42, 30, night), carR = lerp(50, 38, night);
    const px = pos.x, pz = pos.z, py = (pos.y || 0) + 1.0;
    // inside an interior only officers in the same room are witnesses; from the street you cannot see (or hear) in
    if (py > 500) return !!G.npcs?.list?.some((n) => n.kind === 'cop' && n.alive !== false && Math.abs(n.position.y + 1 - py) < 4);
    const peds = G.npcs?.list;
    if (peds) for (let i = 0; i < peds.length; i++) {
      const n = peds[i];
      if (!n || n.alive === false || !n.position || n.kind !== 'cop' || n.position.y > 500) continue;
      const d = hyp(n.position.x - px, n.position.z - pz, Math.max(0, Math.abs(n.position.y + 1 - py) - 4));
      if (d < hear || d < 6) return true;
      if (d < footR && this._los(n.position.x, 1.6, n.position.z, px, py, pz)) return true;
    }
    for (const r of this.cops) {
      const n = r.ped;
      if (n.alive === false || !r.own) continue; // npc-managed cops already handled above
      const d = hyp(n.position.x - px, n.position.z - pz);
      if (d < hear || d < 6) return true;
      if (d < footR && this._los(n.position.x, 1.6, n.position.z, px, py, pz)) return true;
    }
    const vl = G.vehicles?.list;
    if (vl) for (let i = 0; i < vl.length; i++) {
      const v = vl[i];
      if (!v || !v.isPolice || v.wrecked || !(v.driver === 'police' || v.driver === 'ai')) continue;
      const d = hyp(v.position.x - px, v.position.z - pz);
      if (d < hear || d < 15) return true;
      if (d < carR && this._los(v.position.x, 1.3, v.position.z, px, py, pz)) return true;
    }
    const H = this.heli;
    if (H && H.state !== 'leave') {
      const d = hyp(H.pos.x - px, H.pos.z - pz);
      if (d < 70 && this._los(H.pos.x, H.pos.y - 1.5, H.pos.z, px, py, pz)) return true;
    }
    return false;
  }

  _updateFrustum() {
    const cam = this.G.camera;
    if (!cam) return;
    cam.updateMatrixWorld();
    this._pv.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    this._frustum.setFromProjectionMatrix(this._pv);
  }
  _inView(x, z, r = 3, y = 1.2) {
    const cam = this.G.camera;
    if (!cam) return false;
    if (hyp(cam.position.x - x, cam.position.z - z) > 320) return false;
    _sphere.center.set(x, y, z); _sphere.radius = r;
    return this._frustum.intersectsSphere(_sphere);
  }

  // throttled sweep: every unit checks line of sight to the player
  _perceive(pp) {
    const night = this._night();
    // chasing crews are actively looking for you: they see much further than ambient witnesses
    const footR = lerp(55, 38, night), carR = lerp(130, 90, night);
    const py = this._playerY(), low = py < 4; // point-blank shortcuts only count on the same level
    const tx = pp.x, tz = pp.z, ty = py + (this.G.player?.vehicle ? 1.0 : 1.25);
    let seen = false, nearestSeer = Infinity;
    for (const r of this.cops) {
      const n = r.ped;
      if (n.alive === false) { r.los = false; continue; }
      const d = hyp(n.position.x - tx, n.position.z - tz);
      r.dist = d;
      const same = Math.abs((n.position.y || 0) - py) < 4;
      if (this._indoors() && !same) { r.los = false; r.dist = d; continue; }
      r.los = (same && d < 7) || (d < footR + 20 && this._los(n.position.x, (n.position.y || 0) + 1.6, n.position.z, tx, ty, tz));
      if (r.los && d < footR) { seen = true; nearestSeer = Math.min(nearestSeer, d); }
    }
    // attack tokens: only the closest few officers with a clear shot may fire at once
    const maxShooters = 2 + this.wanted;
    let given = 0;
    const order = this._tokenOrder || (this._tokenOrder = []);
    order.length = 0;
    for (const r of this.cops) { r.token = false; if (r.los && r.ped.alive !== false && r.state === 'pursue') order.push(r); }
    order.sort((a, b) => a.dist - b.dist);
    for (const r of order) { if (given >= maxShooters) break; r.token = true; given++; }
    for (const c of this.cars) {
      const v = c.v;
      if (v.wrecked || v.removed || v.driver !== 'police' || this._indoors()) { c.los = false; continue; }
      const d = hyp(v.position.x - tx, v.position.z - tz);
      c.dist = d;
      c.los = (low && d < 12) || (d < carR && this._los(v.position.x, 1.4, v.position.z, tx, ty, tz));
      if (c.los) { seen = true; nearestSeer = Math.min(nearestSeer, d); }
    }
    for (const rb of this.roadblocks) {
      const d = hyp(rb.x - tx, rb.z - tz);
      if (d < 50 && !this._indoors() && this._los(rb.x, 1.5, rb.z, tx, ty, tz)) { seen = true; nearestSeer = Math.min(nearestSeer, d); }
    }
    const H = this.heli;
    if (H && !this._indoors() && (H.state === 'orbit' || H.state === 'arrive')) {
      const dh = hyp(H.pos.x - tx, H.pos.z - tz);
      const sd = hyp(H.spot.x - tx, H.spot.z - tz);
      const inCone = sd < 11 + (night < 0.5 ? 12 : 0);
      H.sees = dh < 85 && inCone && this._los(H.pos.x, H.pos.y - 2, H.pos.z, tx, ty, tz);
      if (!H.sees && this._airborne() && dh < 240) H.sees = this._los(H.pos.x, H.pos.y - 1, H.pos.z, tx, ty, tz); // nothing to hide behind up there
      // daylight: the observer spots you anywhere close below as long as nothing covers you
      if (!H.sees && night < 0.5 && dh < 55) H.sees = this._los(H.pos.x, H.pos.y - 2, H.pos.z, tx, ty, tz);
      if (H.sees) seen = true;
    }
    return seen ? nearestSeer : -1;
  }

  // ======================================================================= plates
  /** Patrols carry the plates of the cars reported today. They need a moment to read one: close and slow is quick, across the street at speed it may slip by. */
  _plates(dt) {
    this._hotT = (this._hotT || 0) - dt; if (this._hotT > 0) return; this._hotT = 0.4;
    const G = this.G, hv = G.player?.vehicle, now = G.vehicles?.t || 0; if (!hv || hv.ext || !this._playing()) { this._read = 0; return; }
    // chased in plain view: from now on they are looking for this car too, until it is another colour or some minutes go by
    if (this.wanted >= 2 && this.contact && this.t - this.seenT < 1) { if (!(hv.hot > now)) G.hud?.notify?.('Tu coche ya está fichado: cámbialo o píntalo', 3200); hv.hot = Math.max(hv.hot || 0, now + (hv.homeCar || hv.owned ? 90 : 240)); }
    if (!(hv.hot > now) || this.wanted > 0 || G.missions?.run?.quiet) { this._read = 0; return; }
    let look = 0, who = null; for (const v of G.vehicles.list) {
      if (!v.isPolice || v === hv || v.wrecked || v.driver === null) continue; const d = hyp(v.position.x - hv.position.x, v.position.z - hv.position.z);
      if (d < 42 && this._los(v.position.x, 1.3 + v.y, v.position.z, hv.position.x, 1 + hv.y, hv.position.z)) { const k = lerp(1.3, 0.35, clamp((d - 8) / 34, 0, 1)) * lerp(1, 0.6, clamp(Math.abs(hv.speed) / 30, 0, 1)); if (k > look) { look = k; who = v; } }
    }
    const was = this._read || 0; this._read = who ? was + look * 0.4 : Math.max(0, was - 0.25);
    if (who && was < 0.3 && this._read >= 0.3 && this._read < 1) G.hud?.notify?.('Una patrulla mira tu matrícula', 1800);
    if (this._read >= 1) { this._read = 0; G.hud?.subtitle?.('Patrulla', ['Esa matrícula está en la lista. ¡Pare el coche!', 'Coche robado delante. Vamos a por él.', `Un ${hv.name || 'coche'} con denuncia. Dale a la sirena.`][(Math.random() * 3) | 0], 3000); this._raise(1, 0.5); }
  }

  // ======================================================================= main update
  update(dt) {
    const G = this.G;
    if (!(dt > 0)) return;
    this.t += dt; this.frame++;
    const pp = this._playerPos();
    if (!pp) return;
    const playing = this._playing();
    this._updateFrustum();

    this._plates(dt);
    // delayed witness calls
    if (this.calls.length) {
      for (let i = this.calls.length - 1; i >= 0; i--) {
        const c = this.calls[i];
        if (this.t < c.t) continue;
        this.calls.splice(i, 1);
        if (!playing) continue;
        if (this._civilianNear(c.x, c.z, 38, c.y)) {
          const base = c.type === 'murder' ? Math.min(5, Math.max(1, this.wanted + 1)) : Math.max(1, this.wanted);
          this._raise(base, 0.2);
          if (c.y > 500 && this._indoors() && !this.raid) this._planRaid(4);   // called from inside: they know where he is
          G.hud?.notify?.('Un testigo ha llamado a la policía', 2600);
        }
      }
    }

    // housekeeping: dead / removed units
    this._cleanup();

    // gunfire balance state: the damage bucket leaks at the star's sustained DPS; the officers'
    // aim slowly settles on a suspect who stands still in plain view, and is thrown off at once
    // when they move or break line of sight
    this.dmgBucket = Math.max(0, this.dmgBucket - MAX_DPS[Math.max(1, this.wanted)] * dt);
    if (this.wanted > 0) {
      const still = this.contact && this._playerSpeed() < 1.5 && this.t - this.seenT < 0.6;
      this.settle = still ? Math.min(1, this.settle + dt / 5) : Math.max(0, this.settle - dt * 0.9);
    } else this.settle = 0;

    if (this.wanted > 0) {
      this._adoptAmbient(pp);
      // perception sweep
      this.sweepT -= dt;
      if (this.sweepT <= 0) {
        this.sweepT = 0.2;
        const d = this._perceive(pp);
        if (d >= 0 && playing) {
          if (this.t - this.seenT > 4 && d < 40 && this.t - this.shoutT > 5) {
            this.shoutT = this.t;
            G.hud?.subtitle?.('Agente', SHOUT_SEEN[(Math.random() * SHOUT_SEEN.length) | 0], 1600);
          }
          this.seenT = this.t;
          this.contact = true;
          const pv = this._playerVel();
          if (pv) { this.lastVel.x = pv.x; this.lastVel.z = pv.z; }
        }
      }
      const unseen = this.t - this.seenT;
      // short grace: they still see where you turned
      if (unseen < 1.5) { this.lastKnown.x = pp.x; this.lastKnown.z = pp.z; }
      // stars only start flashing once a unit actually had eyes on you (or the dispatch info went stale)
      this.evading = this.contact ? unseen > 1.5 : unseen > 8 + 2 * this.wanted;
      this.searchRadius = 60 + 40 * this.wanted;
      this.searchCenter.x = this.lastKnown.x; this.searchCenter.z = this.lastKnown.z;
      const outside = hyp(pp.x - this.lastKnown.x, pp.z - this.lastKnown.z) > this.searchRadius;
      if (this.evading && playing && unseen > 3) this.clearT += dt * (outside ? 1 : this._indoors() && !this.raid && !this.cops.some((r) => r.inside) ? 0.4 : 0.2);
      else if (!this.evading) this.clearT = 0;
      if (this.clearT >= 8 + 4 * this.wanted) this._evaded();
    } else {
      this.evading = false;
      this.searchRadius = 0;
    }

    if (this.wanted > 0 && playing) {
      this._spawnLogic(pp);
      this._roadblockLogic(pp);
      this._arrestLogic(pp, dt);
    } else this.arrestT = 0;
    this._raidLogic(dt);
    if (playing) this._runwayLogic(dt);
    this._heliLogic(pp, dt);

    // drive units
    for (let i = 0; i < this.cars.length; i++) this._driveCar(this.cars[i], pp, dt);
    for (let i = 0; i < this.roadblocks.length; i++) this._updateRoadblock(this.roadblocks[i], pp);
    this._flatTyres(G.player, dt);
    for (let i = 0; i < this.cops.length; i++) {
      const r = this.cops[i];
      // controllers that the npcs module did not call this frame are run by us
      if (r.own || this.frame - r.ctlFrame > 2) { r.selfDrive = true; this._copThink(r, dt); }
      if (r.own) this._animFallback(r, dt);
    }
    this._updateHeli(dt, pp);
    this._buildUnits();
  }

  _civilianNear(x, z, r, y = 0) {
    const peds = this.G.npcs?.list;
    if (!peds) return false;
    for (let i = 0; i < peds.length; i++) {
      const n = peds[i];
      if (!n || n.alive === false || !n.position || n.kind === 'cop' || Math.abs((n.position.y || 0) - y) > 25) continue;
      if (hyp(n.position.x - x, n.position.z - z) < r) return true;
    }
    return false;
  }

  _evaded() {
    const G = this.G;
    this.debug.evaded++;
    this.clear(true);
    G.hud?.notify?.('Has despistado a la policía', 3200);
    if (this.t - this.radioT > 2) { this.radioT = this.t; G.hud?.subtitle?.('Central', RADIO_LOST[(Math.random() * RADIO_LOST.length) | 0], 3200); }
    G.events?.emit?.('police:evaded', {});
    G.events?.emit?.('police:cleared', {});
  }

  _cleanup() {
    for (let i = this.cars.length - 1; i >= 0; i--) {
      const c = this.cars[i], v = c.v;
      if (v.removed || v.exploded || v.sinking) { this.cars.splice(i, 1); continue; }
      if (v.driver === 'player') { this.cars.splice(i, 1); v.sirenOn = false; continue; }
      if (v.wrecked && c.state !== 'parked') { this.cars.splice(i, 1); v.sirenOn = false; continue; }
      if (v.driver === null && c.state !== 'parked' && c.state !== 'deploy') { this.cars.splice(i, 1); continue; } // driver bailed out
    }
    for (let i = this.cops.length - 1; i >= 0; i--) {
      const r = this.cops[i], p = r.ped;
      if (p.removed || (!r.own && p.alive === false)) {
        this.cops.splice(i, 1);
        if (p.controller && p._police === r) { p.controller = null; }
        p._police = null;
        continue;
      }
    }
  }

  // ambient police (npc cops / police traffic) near the player join the chase
  _adoptAmbient(pp) {
    if ((this.frame & 15) !== 0) return;
    const G = this.G;
    const peds = G.npcs?.list;
    if (peds && this.cops.length < Math.min(MAX_FOOT, FOOT_WANT[this.wanted])) {
      for (let i = 0; i < peds.length; i++) {
        const n = peds[i];
        if (!n || n.alive === false || n.kind !== 'cop' || n._police || n.inVehicle || !n.position || n.controller || n.scripted || !this._level(n, 6)) continue;
        if (hyp(n.position.x - pp.x, n.position.z - pp.z) > 70) continue;
        this._attachCop(n, null, false);
        if (this.cops.length >= Math.min(MAX_FOOT, FOOT_WANT[this.wanted])) break;
      }
    }
    const vl = G.vehicles?.list;
    const carCap = Math.min(MAX_CARS, CAR_WANT[this.wanted]);
    if (vl && this.cars.length < carCap) {
      for (let i = 0; i < vl.length; i++) {
        const v = vl[i];
        if (!v || !v.isPolice || v.wrecked || v.removed || v.driver !== 'ai' && v.driver !== 'police') continue;
        if (this.cars.some((c) => c.v === v) || this.roadblocks.some((rb) => rb.cars.includes(v))) continue;
        if (v.persistent || v._missionCar) continue;
        if (hyp(v.position.x - pp.x, v.position.z - pp.z) > 140) continue;
        v.driver = 'police';
        this._addCar(v);
        if (this.cars.length >= carCap) break;
      }
    }
  }

  // ======================================================================= spawning
  _spawnLogic(pp) {
    if (this.t < this.spawnT) return;
    const G = this.G;
    const w = this.wanted;
    // no fresh ground units while the player is in the air or inside a building (the helicopter handles the air)
    if (this._airborne() || this._indoors()) { this.spawnT = this.t + 1; return; }
    // hard cap per star: deployed (parked) cars still count as units on the scene
    const carCap = Math.min(MAX_CARS, CAR_WANT[w]);
    const hasVeh = typeof G.vehicles?.spawn === 'function';
    const knows = this._knows();
    const areaFar = !knows && hyp(this.lastKnown.x - pp.x, this.lastKnown.z - pp.z) > 330;
    if (hasVeh && this.cars.length < carCap && !areaFar) {
      // 5★: the Unidad Especial always has at least one SUV on the scene
      const special = w >= 5 && (!this.cars.some((k) => k.v.special) || Math.random() < 0.25);
      const c = this._spawnCar(pp, special);
      this.spawnT = this.t + (c ? REINFORCE_GAP[w] * (0.85 + Math.random() * 0.3) : 0.5);
      return;
    }
    // no vehicles module (or no road found): foot patrols come from the sidewalks
    const footWant = hasVeh ? 0 : Math.min(MAX_FOOT, FOOT_WANT[w]);
    if (this.cops.length < footWant) {
      const W = G.world;
      for (let tries = 0; tries < 8; tries++) {
        const p = W?.randomSidewalkPoint?.(pp, 90) || { x: pp.x + (Math.random() - 0.5) * 140, z: pp.z + (Math.random() - 0.5) * 140 };
        const d = hyp(p.x - pp.x, p.z - pp.z);
        if (d < 45 || d > 110 || this._visible(p.x, p.z, 2)) continue;
        this._spawnCop(p.x, p.z, null);
        break;
      }
      this.spawnT = this.t + 1.5;
    } else this.spawnT = this.t + 1.0;
  }

  _vehicleNear(x, z, r) {
    const vl = this.G.vehicles?.list;
    if (!vl) return false;
    for (let i = 0; i < vl.length; i++) {
      const v = vl[i];
      if (Math.abs(v.position.x - x) < r && Math.abs(v.position.z - z) < r && hyp(v.position.x - x, v.position.z - z) < r) return true;
    }
    return false;
  }

  _spawnCar(pp, special) {
    const G = this.G, W = G.world;
    if (!W?.randomRoadPoint) return null;
    const lo = W.laneOffset ?? 3;
    const vel = this._playerVel();
    const spd = vel ? hyp(vel.x, vel.z) : 0;
    const unseen = this.t - this.seenT;
    const knows = unseen < 3;   // fresh sighting: dispatch has the live position
    const SPAWN_MIN = SPAWN_MIN_W[this.wanted] || 70, SPAWN_MAX = SPAWN_MAX_W[this.wanted] || 160;
    let cx = pp.x, cz = pp.z, rad = SPAWN_MAX, dMin = SPAWN_MIN, dMax = SPAWN_MAX + 15;
    let ahead = false;
    if (!knows) {
      // they don't know exactly where the player is: reinforcements converge on where the
      // suspect was last seen heading
      const k = Math.min(unseen, 4);
      cx = this.lastKnown.x + this.lastVel.x * k; cz = this.lastKnown.z + this.lastVel.z * k; rad = Math.max(60, this.searchRadius);
    } else if (spd > 8 && vel) {
      // a fast suspect: units come in from the streets AHEAD of them (60-120 m), so they intercept
      ahead = true;
      cx += vel.x / spd * 90; cz += vel.z / spd * 90; rad = 60; dMin = 60; dMax = 135;
    }
    // while no unit is close yet, the next one is dispatched from the inner ring on a street with a
    // straight run to the suspect, so the first responders arrive within a few seconds
    const first = knows && !ahead && !this.cars.some((k) => (k.dist ?? 999) < 70);
    if (first) { rad = SPAWN_MIN + 45; dMax = SPAWN_MIN + 50; }
    for (let tries = 0; tries < (first ? 36 : 22); tries++) {
      // half-way through, an ahead spawn falls back to the usual ring around the player
      if (ahead && tries === 12) { cx = pp.x; cz = pp.z; rad = SPAWN_MAX; dMin = SPAWN_MIN; dMax = SPAWN_MAX + 15; }
      if (first && tries === 24) { rad = SPAWN_MAX; dMax = SPAWN_MAX + 15; }
      let p = null;
      try { p = W.randomRoadPoint({ x: cx, z: cz }, rad); } catch (e) { p = null; }
      if (!p) continue;
      const d = hyp(p.x - pp.x, p.z - pp.z);
      if (d < dMin || (knows && d > dMax)) continue;
      if (!knows && hyp(p.x - cx, p.z - cz) > rad + 20) continue;
      // never pop a car into existence where the player can see it
      if (this._visible(p.x, p.z, 4)) continue;
      if (W.isWater?.(p.x, p.z)) continue;
      // face the player: pick the travel direction toward them, then the right-hand lane
      let h = p.heading || 0;
      const toP = knows ? Math.atan2(pp.x - p.x, pp.z - p.z) : Math.atan2(cx - p.x, cz - p.z);
      if (Math.abs(wrapAngle(toP - h)) > Math.PI / 2) h = wrapAngle(h + Math.PI);
      const rx = -Math.cos(h), rz = Math.sin(h);
      const x = p.x + rx * lo, z = p.z + rz * lo;
      if (this._vehicleNear(x, z, 9)) continue;
      // prefer streets with a straight run to the suspect (the route graph can't always find a way
      // through the blocks quickly); after a few tries take any road
      if (knows && tries < (first ? 24 : 10) && d < 150 && !this._los(x, 1.0, z, pp.x, 1.0, pp.z)) continue;
      const type = special ? 'suv' : 'police';
      const opts = { driver: 'police', isPolice: true, aiMode: 'chase', speed: 12 };
      if (special) { opts.modelKey = 'suv_police'; opts.color = '#141619'; }
      let v = null;
      try { v = G.vehicles.spawn(type, x, z, h, opts); } catch (e) { console.error('[police spawn car]', e); v = null; }
      if (!v) return null;
      v.special = !!special;
      this._addCar(v);
      this.debug.carsSpawned++;
      return v;
    }
    return null;
  }

  _addCar(v) {
    v.sirenOn = true;
    v.isPolice = true;
    v.stopRequested = false;
    if (!v.ai) v.ai = {};
    v.ai.mode = 'chase';
    v.ai.target = this.G.player;
    // formation slot: spreads the units around / behind the suspect instead of stacking them
    let slot = 0;
    while (this.cars.some((k) => k.slot === slot)) slot++;
    const c = {
      v, slot, state: 'chase', crew: [], crewN: v.special ? 3 : 2, los: false, dist: 999,
      searchPt: null, searchT: 0, stuckT: 0, bornT: this.t, deployT: 0, boardT: 0,
      gunT: 1 + Math.random() * 2, burst: 0, burstT: 0,
      // dispatch: a newly assigned unit is told where the suspect is for a while, even unseen
      knowUntil: this.t + 8 + 2 * this.wanted, stopT: 0,
    };
    this.cars.push(c);
    return c;
  }

  _releaseCar(c) {
    const v = c.v;
    if (!v || v.removed) return;
    v.stopRequested = false;
    if (v.driver === 'police') {
      v.sirenOn = false;
      if (v.ai) { v.ai.mode = 'traffic'; v.ai.target = null; v.ai.path = null; v.ai.from = undefined; v.ai.to = undefined; v.ai.next = null; v.ai.route = null; }
      // far & unseen: just remove it
      if (!this._inView(v.position.x, v.position.z, 4) && this.G.player?.vehicle !== v) this._removeVehicle(v);
    } else if (v.driver === null) {
      v.sirenOn = !v.wrecked && Math.random() < 0.5; // abandoned car keeps flashing for a bit
      if (v.ai) { v.ai.mode = 'park'; v.ai.target = null; }
    }
  }

  _removeVehicle(v) {
    if (!v || v.removed) return;
    if (this.G.player?.vehicle === v) return;
    try { (this.G.vehicles?.remove || this.G.vehicles?.despawn)?.call(this.G.vehicles, v); } catch (e) { /* optional */ }
  }

  // ======================================================================= car AI
  _driveCar(c, pp, dt) {
    const G = this.G, VS = G.vehicles, v = c.v;
    if (!VS || v.removed) return;
    const playing = this._playing();
    const P = G.player;
    const dx = pp.x - v.position.x, dz = pp.z - v.position.z;
    const dist = hyp(dx, dz);
    c.dist = dist;

    if (c.state === 'parked') {
      v.stopRequested = false;
      // crew boarding back when the player drives away
      const crewAlive = c.crew.filter((r) => r.ped.alive !== false && !r.ped.removed && this.cops.includes(r));
      if (crewAlive.length === 0) {
        if (c.boarded > 0 && !v.wrecked && v.driver === null) { this._resumeChase(c); return; }
        // abandoned: drop the record (vehicles module keeps the empty car)
        if (dist > 60 || this.wanted === 0) { const i = this.cars.indexOf(c); if (i >= 0) this.cars.splice(i, 1); this._releaseCar(c); }
        return;
      }
      if (v.wrecked || v.driver === 'player') return;
      const leaving = this.wanted === 0;
      const playerFlees = P?.vehicle && dist > 30 && this._playerSpeed() > 4;
      if (leaving || playerFlees) {
        c.boardT += dt;
        for (const r of crewAlive) if (r.state !== 'board' && hyp(r.ped.position.x - v.position.x, r.ped.position.z - v.position.z) < 45) { r.state = 'board'; }
        if (c.boarded > 0 && (crewAlive.every((r) => r.state !== 'board') || c.boardT > 9)) this._resumeChase(c);
      } else c.boardT = 0;
      return;
    }

    if (c.state === 'deploy') {
      v.stopRequested = true;
      c.deployT -= dt;
      if (c.deployT <= 0 && Math.abs(v.speed || 0) < 2.5) this._deployCrew(c);
      else if (c.deployT < -3) this._deployCrew(c);
      return;
    }

    if (v.driver !== 'police' || v.wrecked) return;
    if (!playing) { v.stopRequested = true; return; }
    v.stopRequested = false;
    v.sirenOn = true;
    if (v.ai) { v.ai.mode = 'chase'; v.ai.target = P; }

    const w = this.wanted;
    const knows = this._knows() || this.t < c.knowUntil;
    let tx, tz, aggressive = true, maxSpeed = 0;
    const pv = this._playerVel();
    const pSpeed = pv ? hyp(pv.x, pv.z) : 0;
    const top = v.spec?.top || 55;
    if (knows || dist < 35) {
      c.searchPt = null;
      // predict where the player will be (more lead the further away)
      const lead = clamp(dist / 28, 0, 1.6) * (w >= 3 ? 1 : 0.7);
      tx = pp.x + (pv ? pv.x * lead : 0);
      tz = pp.z + (pv ? pv.z * lead : 0);
      if (P?.vehicle) {
        const PV = P.vehicle;
        const ph = PV.heading || 0, pfx = Math.sin(ph), pfz = Math.cos(ph);
        // suspect sitting still in a car: pull up, crew gets out (arrest at 1-2★, gunfight at 3★+)
        if (dist < (w >= 3 ? 20 : 15) && pSpeed < 1.5 && !this._airborne()) c.stopT += dt; else c.stopT = Math.max(0, c.stopT - dt * 2);
        if (c.stopT > (w >= 3 ? 2.5 : 2) && this.footOK && this.cops.length < Math.min(MAX_FOOT, FOOT_WANT[w])) {
          c.state = 'deploy'; c.deployT = 0.4; c.stopT = 0; v.stopRequested = true;
          return;
        }
        if (this._airborne()) { // shadow him from the street, nobody can ram an aircraft in flight
          if (dist < 16) { v.stopRequested = true; return; }
          maxSpeed = Math.max(8, pSpeed + 4);
        } else if (w < 3 && dist < 18) {
          if (pSpeed < 3) {
            // box in: cut in and stop across the front of the suspect's car
            // first unit cuts across the front, the next ones close the sides / rear
            const side = (c.slot & 1) ? 1 : -1;
            const fo = c.slot === 0 ? 6.5 : c.slot === 1 ? -7 : 0, so = c.slot >= 2 ? side * 4.2 : side * 0.8;
            tx = pp.x + pfx * fo + pfz * so; tz = pp.z + pfz * fo - pfx * so;
            const dt0 = hyp(tx - v.position.x, tz - v.position.z);
            if (dt0 < 2.5) { v.stopRequested = true; return; }
            maxSpeed = clamp(dt0 * 0.9, 3, 9);
          } else {
            // low heat: tail the player, box them in but don't ram
            maxSpeed = Math.max(4, pSpeed + (dist > 10 ? 3 : -1));
            const back = 7;
            tx = pp.x - pv.x / pSpeed * back * 0.3; tz = pp.z - pv.z / pSpeed * back * 0.3;
          }
        } else if (w >= 3 && dist < 25) {
          // ram / PIT: aim at the player's rear quarter (left / right by slot; later units trail behind)
          const side = (c.slot & 1) ? 1 : -1, trail = (c.slot >> 1) * 6;
          tx = pp.x + Math.cos(ph) * side * 1.2 - pfx * (1.5 + trail) + (pv ? pv.x * 0.25 : 0);
          tz = pp.z - Math.sin(ph) * side * 1.2 - pfz * (1.5 + trail) + (pv ? pv.z * 0.25 : 0);
          // close the gap firmly but nudge (PIT) rather than slam into the suspect at full speed
          maxSpeed = Math.max(8, pSpeed + (dist > 12 ? 9 : 4.5));
        }
      } else {
        c.stopT = 0;
        // on foot: pull up and send the crew out
        // (with a clear view they stop further out: officers cover the last stretch on foot, guns up,
        // instead of the car crawling up to the suspect)
        const room = this.cops.length < Math.min(MAX_FOOT, FOOT_WANT[w]) && this.footOK;
        if (dist < (c.los ? 36 : 28) && room) {
          c.state = 'deploy'; c.deployT = 0.6; v.stopRequested = true;
          return;
        }
        if (dist < 45) maxSpeed = Math.max(5, (dist - 14) * 0.6);
        if (dist < 18 || (!room && w >= 3 && c.los && dist < 40)) {
          // no room for more officers: pull up next to the suspect instead of running them over
          // (the crew still fights from the windows)
          v.stopRequested = true;
          if (w >= 3 && c.los && playing) this._carGunner(c, pp, dt);
          return;
        }
      }
    } else {
      c.stopT = 0;
      // lost sight: first race to where the suspect was heading, then sweep the search area
      const unseen = this.t - this.seenT;
      if (!c.searchPt) {
        const k = Math.min(unseen, 4);
        c.searchPt = { x: this.lastKnown.x + this.lastVel.x * k, z: this.lastKnown.z + this.lastVel.z * k };
        c.searchT = this.t + 20;
      } else if (this.t > c.searchT || hyp(c.searchPt.x - v.position.x, c.searchPt.z - v.position.z) < 14) {
        let p = null;
        try { p = G.world?.randomRoadPoint?.(this.lastKnown, this.searchRadius * 0.75); } catch (e) { p = null; }
        c.searchPt = p ? { x: p.x, z: p.z } : { x: this.lastKnown.x + (Math.random() - 0.5) * 60, z: this.lastKnown.z + (Math.random() - 0.5) * 60 };
        c.searchT = this.t + 14;
      }
      tx = c.searchPt.x; tz = c.searchPt.z;
      aggressive = w >= 2;
      maxSpeed = w >= 2 ? top * 0.8 : 18;
    }
    // don't pile into the other units: queue / swing out around a police car stopped ahead
    {
      const h = v.heading || 0, fx = Math.sin(h), fz = Math.cos(h);
      const sp = Math.abs(v.speed || 0);
      const look = 4.2 + sp * 0.45;
      let block = null, bf = Infinity;
      const test = (o) => {
        if (o === v || o.removed) return;
        const ox = o.position.x - v.position.x, oz = o.position.z - v.position.z;
        if (Math.abs(ox) > look + 3 || Math.abs(oz) > look + 3) return;
        const f = ox * fx + oz * fz, l = ox * fz - oz * fx;
        if (f > 0.5 && f < look && Math.abs(l) < 2.6 && f < bf) { bf = f; block = { f, l, o }; }
      };
      for (let i = 0; i < this.cars.length; i++) test(this.cars[i].v);
      for (const rb of this.roadblocks) for (const o of rb.cars) test(o);
      // wedged nose-to-tail with another unit: the later one backs off
      if (sp < 2 && dist > 30 && c.stuckT > 1.5 && v.ai && !(v.ai.revT > 0)) {
        for (let i = 0; i < this.cars.length; i++) {
          const o = this.cars[i];
          if (o === c || o.slot > c.slot || o.v.removed) continue;
          if (hyp(o.v.position.x - v.position.x, o.v.position.z - v.position.z) < 3.6) { v.ai.revT = 1.1; break; }
        }
      }
      if (block) {
        const oSpd = Math.abs(block.o.speed || 0);
        if (dist < 30 && (oSpd < 2 || !P?.vehicle)) {
          // the unit ahead already stopped near the suspect: pull up behind / beside it (and send
          // the crew out from there when the suspect is on foot)
          if (bf < 6.5) {
            v.stopRequested = true; c.stopT += dt * 0.5;
            if (w >= 3 && c.los && playing && dist > 5) this._carGunner(c, pp, dt);
            if (!P?.vehicle && dist < 45 && this.footOK && this.cops.length < Math.min(MAX_FOOT, FOOT_WANT[w])) { c.state = 'deploy'; c.deployT = 0.5; }
            return;
          }
          maxSpeed = Math.min(maxSpeed || 99, Math.max(2, bf - 3));
        } else if (oSpd < sp - 1 || oSpd < 2) {
          // slower / stuck unit ahead: swing out and pass it on the free side instead of rear-ending it
          const s2 = block.l > 0 ? -1 : 1, O = block.o.position;
          tx = O.x + fz * s2 * 3.8 + fx * 5; tz = O.z - fx * s2 * 3.8 + fz * 5;
          maxSpeed = Math.min(maxSpeed || 99, Math.max(4, oSpd + 3 + bf * 0.6));
        }
      }
    }
    const opts = c.opts || (c.opts = { aggressive: true, maxSpeed: 0 });
    opts.aggressive = aggressive;
    opts.maxSpeed = maxSpeed || undefined;
    try { VS.driveToward?.(v, tx, tz, dt, opts); } catch (e) { /* stub */ }

    // catch-up when far behind & off-screen (keeps pressure on without visible cheating)
    const fwdSpeed = v.speed || 0;
    if (w >= 2 && dist > 70 && knows && v.velocity && !this._inView(v.position.x, v.position.z, 4)) {
      const topC = top * (w >= 5 ? 1.05 : 0.95);
      if (fwdSpeed > 3 && fwdSpeed < topC) {
        const k = (w >= 5 ? 7 : w >= 4 ? 5 : 3.5) * dt;
        v.velocity.x += Math.sin(v.heading) * k; v.velocity.z += Math.cos(v.heading) * k;
      }
    }

    // stuck (wedged against a wall or another unit, shuffling back and forth) / hopelessly far →
    // recycle, only where the player can't see it happen (frustum + occlusion)
    if (Math.abs(fwdSpeed) < 3 && dist > 30) c.stuckT += dt; else c.stuckT = Math.max(0, c.stuckT - dt * 0.5);
    // no progress toward a stationary / slow suspect for a long while (lost in the street graph)
    if (knows && dist > 30 && pSpeed < 6) {
      if (c.bestD === undefined || dist < c.bestD - 5) { c.bestD = dist; c.bestT = this.t; }
      // circling the block near a suspect on foot: park and go in on foot (the officers find a way
      // through on foot); further out, a unit lost in the street graph is recycled sooner at high heat
      else if (!P?.vehicle && dist < 55 && this.t - c.bestT > (w >= 3 ? 2 : 4)) c.stuckT = Math.max(c.stuckT, 4);
      else if (this.t - c.bestT > (w >= 3 ? 5 : 9)) c.stuckT = Math.max(c.stuckT, 6.5);
    } else { c.bestD = undefined; }
    const lost = knows ? dist > 260 : (dist > 380 || hyp(v.position.x - this.lastKnown.x, v.position.z - this.lastKnown.z) > this.searchRadius + 140);
    // can't get any closer to a suspect on foot: park and continue on foot from here
    if (c.stuckT > 3.5 && dist < 55 && !P?.vehicle && knows && this.footOK && this.cops.length < Math.min(MAX_FOOT, FOOT_WANT[w])) {
      c.state = 'deploy'; c.deployT = 0.3; c.stuckT = 0; v.stopRequested = true;
      return;
    }
    const visible = (lost || c.stuckT > 6) && this._visible(v.position.x, v.position.z, 3);
    if (visible && !lost && c.stuckT > 6 && dist < 100 && !P?.vehicle && knows && this.footOK && this.cops.length < Math.min(MAX_FOOT, FOOT_WANT[w])) {
      c.state = 'deploy'; c.deployT = 0.3; c.stuckT = 0; v.stopRequested = true;
      return;
    }
    if (!visible && ((c.stuckT > 6 && dist > 45) || lost)) {
      const i = this.cars.indexOf(c);
      if (i >= 0) this.cars.splice(i, 1);
      this._removeVehicle(v);
      return;
    }

    // shooting from the passenger window: 4★+ on the move, 3★+ from a unit pulled up near the suspect
    if (c.los && dist > 5 && playing && (w >= 4 && dist < 40 || w >= 3 && v.stopRequested && dist < 30)) this._carGunner(c, pp, dt);
  }

  _carGunner(c, pp, dt) {
    const G = this.G, v = c.v;
    c.gunT -= dt;
    if (c.burst > 0) {
      c.burstT -= dt;
      if (c.burstT <= 0) {
        c.burst--; c.burstT = 0.11;
        const h = v.heading, rx = Math.cos(h), rz = -Math.sin(h);
        const side = ((pp.x - v.position.x) * rx + (pp.z - v.position.z) * rz) >= 0 ? 1 : -1;
        _a.set(v.position.x + rx * side * 1.1, 1.35, v.position.z + rz * side * 1.1);
        // firing from a moving car: much less accurate than a planted officer
        this._fireAtPlayer(_a, { weapon: 'smg', sound: 'smg', ignore: v, range: 90, mul: Math.abs(v.speed || 0) < 2 ? 0.8 : 0.55, first: c.burstN === c.burst + 1 });
      }
    } else if (c.gunT <= 0) {
      c.burst = c.burstN = 3 + ((Math.random() * 3) | 0); c.burstT = 0.35; c.gunT = 2.6 + Math.random() * 2;
    }
  }

  _resumeChase(c) {
    const v = c.v;
    c.state = 'chase'; c.crew.length = 0; c.boarded = 0; c.boardT = 0;
    v.driver = 'police'; v.stopRequested = false;
    if (this.wanted === 0) { const i = this.cars.indexOf(c); if (i >= 0) this.cars.splice(i, 1); this._releaseCar(c); }
    else { v.sirenOn = true; if (v.ai) { v.ai.mode = 'chase'; v.ai.target = this.G.player; } }
  }

  _deployCrew(c) {
    const v = c.v;
    c.state = 'parked'; c.boarded = 0; c.boardT = 0;
    const h = v.heading, rx = Math.cos(h), rz = -Math.sin(h), fx = Math.sin(h), fz = Math.cos(h);
    const n = Math.min(c.crewN, Math.max(0, Math.min(MAX_FOOT, FOOT_WANT[this.wanted]) - this.cops.length));
    for (let i = 0; i < n; i++) {
      const side = i % 2 === 0 ? 1 : -1;
      const back = i >= 2 ? -1.6 : 0.2;
      let x = v.position.x + rx * side * (v.width ? v.width / 2 + 0.6 : 1.6) + fx * back;
      let z = v.position.z + rz * side * (v.width ? v.width / 2 + 0.6 : 1.6) + fz * back;
      const col = this.G.world?.collideCircle?.(x, z, 0.4);
      if (col) { x = col.x; z = col.z; }
      const r = this._spawnCop(x, z, c);
      if (r) c.crew.push(r);
    }
    if (c.crew.length) {
      v.driver = null;           // empty car, lights still flashing
      v.sirenOn = true;
      v.stopRequested = false;
      if (v.ai) { v.ai.mode = 'park'; v.ai.target = null; }
      this.G.audio?.play?.('door', { position: v.position, volume: 0.7 });
    } else { c.state = 'chase'; this.footOK = false; setTimeout(() => { this.footOK = true; }, 4000); }
  }

  // ======================================================================= buildings
  // inner side of the door he used (or the lift) of the active room
  _roomDoor() {
    const G = this.G, I = G.interiors, r = I?.room, sp = G.world?.space, d = r?.entered || sp?.door;
    if (!sp || !d) return null;
    if (sp.floor != null && r && I.toWorld) { const a = r.arrive || [0, 1.2]; const q = I.toWorld(r.door, a[0], 0, a[1]); return { x: q.x, y: sp.y, z: q.z }; }
    return { x: d.x - Math.sin(d.heading) * 0.9, y: sp.y, z: d.z - Math.cos(d.heading) * 0.9 };
  }
  _planRaid(delay, n = 0) { this.raid = { t: delay, n: n || clamp(this.wanted - 1, 2, RAID_MAX), sent: 0, said: false }; }
  _onRoomEnter() {
    const back = this._moved; this._moved = null;
    if (back) { if (this.wanted >= RAID_WANTED) this._planRaid(6 + Math.random() * 2, back); return; }        // took the lift with officers behind him
    if (this.wanted >= RAID_WANTED && this.contact && this.t - this.seenT < 2) {
      this._planRaid(RAID_DELAY);
      if (this.t - this.radioT > 3) { this.radioT = this.t; const nm = this.G.world?.space?.name; this.G.hud?.subtitle?.('Central', nm ? `Ha entrado en ${nm}. Cubrid la salida.` : 'Se ha metido en un edificio. Cubrid la salida.', 3000); }
    }
  }
  _onRoomExit() { // the room is gone: whoever was in it follows him, by the lift or out of the door
    let n = 0;
    for (let i = this.cops.length - 1; i >= 0; i--) { const r = this.cops[i]; if (!r.inside) continue; if (r.ped.alive !== false && r.state !== 'leave') n++; this._removeCop(r); }
    if (this.raid) { n = Math.max(n, this.raid.t < 3 ? 1 : 0); this.raid = null; }
    this._moved = n; this._out = n > 0 ? { n, t: 2.4, x: null, y: 0, z: 0 } : null;
  }
  _raidLogic(dt) {
    const G = this.G, W = G.world, R = this.raid, O = this._out;
    if (O && !this._indoors()) {
      this._moved = null;
      const P = G.player;
      if (O.x === null) { O.x = P.position.x; O.y = P.position.y; O.z = P.position.z; }
      if (this.wanted < 1 || P.vehicle && this._airborne()) this._out = null;
      else if (this._playing() && (O.t -= dt) <= 0) {
        const c = W.collideAt?.(O.x, O.z, 0.4, O.y) || O;
        const r = this.cops.length < MAX_FOOT ? this._spawnCop(c.x, c.z, null, O.y) : null;
        if (r) G.audio?.play?.('door', { position: r.ped.position, volume: 0.7 });
        O.t = RAID_GAP; if (--O.n <= 0) this._out = null;
      }
    } else if (O) this._out = null;
    if (!R) return;
    if (!this._indoors() || this.wanted < RAID_WANTED) { this.raid = null; return; }
    if (!this._playing() || G.interiors?.busy) return;
    R.t -= dt;
    const q = this._roomDoor(); if (!q) return;
    if (!R.said && R.t < 3.6) {
      R.said = true; this.shoutT = this.t;
      G.hud?.subtitle?.('Agente', SHOUT_RAID[(Math.random() * SHOUT_RAID.length) | 0], 2200);
      for (let i = 0; i < 3; i++) setTimeout(() => { if (this.raid === R) G.audio?.play?.('punch', { position: new THREE.Vector3(q.x, q.y + 1.3, q.z), volume: 0.9, pitch: 0.55 }); }, i * 260);
    }
    if (R.t > 0) return;
    // one of the officers waiting outside goes in; if there is none close, another one from the cars
    let best = null, bd = 70;
    for (const r of this.cops) { if (r.inside || r.own || r.ped.alive === false || r.ped.bodyOn) continue; const d = hyp(r.ped.position.x - q.x, r.ped.position.z - q.z); if (d < bd) { bd = d; best = r; } }
    if (best) { const w = best.ped.weapon; this._removeCop(best); best = w; } else if (this.cops.length >= MAX_FOOT) { this.raid = null; return; }
    const r = this._spawnCop(q.x, q.z, null, q.y);
    if (r) {
      r.inside = true; r.pref = 4 + Math.random() * 4; r.react = 0; r.knowUntil = this.t + 10;
      r.ped.heading = Math.atan2(G.player.position.x - q.x, G.player.position.z - q.z);
      G.audio?.play?.('door', { position: r.ped.position, volume: 1 });
      this._know(); this.contact = true;
    }
    R.sent++; R.t = RAID_GAP * (0.8 + Math.random() * 0.5);
    if (R.sent >= R.n) this.raid = null;
  }

  // a car on the runway is a crime of its own (one star). Aircraft, passengers and scripted scenes (runwayPass) are free
  _runwayLogic(dt) {
    this._rwT = (this._rwT || 0) - dt; if (this._rwT > 0) return; this._rwT = 0.25;
    const G = this.G, P = G.player, v = P?.vehicle, R = AIRPORT.runway, B = G.world?.bounds;
    const on = !!v && !v.air && !P.passenger && (v.position.y || 0) < 2 && !!B && B.z1 > R.z + R.width / 2 && v.position.x > R.x0 && v.position.x < R.x1 && Math.abs(v.position.z - R.z) < R.width / 2 - 1;
    if (on && !this._runwayIn && !(this.runwayPass > 0) && this.t - this._runwayT > 20) {
      this._runwayT = this.t;
      G.hud?.subtitle?.('Torre de control', '¡Un coche en la pista! ¡Seguridad, sáquenlo antes de que alguien aterrice encima!', 3600);
      G.events?.emit?.('crime', { type: 'trespass', position: v.position.clone(), severity: 0.5, vehicle: v, own: true });
    }
    if (on) this._runwayT = Math.max(this._runwayT, this.t - 12);
    this._runwayIn = on;
  }

  // ======================================================================= roadblocks
  _roadblockLogic(pp) {
    if (this.wanted < 4 || this.t < this.rbT || this.roadblocks.length >= 1) return;
    const G = this.G, W = G.world, P = G.player;
    if (!P?.vehicle || P.vehicle.air || !W?.roads || !W.roadAt || typeof G.vehicles?.spawn !== 'function') return;
    const vel = P.vehicle.velocity;
    const spd = vel ? hyp(vel.x, vel.z) : 0;
    if (spd < 9) return;
    this.rbT = this.t + 3;
    const dx = vel.x / spd, dz = vel.z / spd;
    for (const ahead of [150, 185, 220, 255, 280]) {
      let x = pp.x + dx * ahead, z = pp.z + dz * ahead;
      const ri = W.roadAt(x, z);
      if (ri < 0) continue;
      const r = W.roads[ri];
      const axis = r.axis || (Math.abs(r.bx - r.ax) > Math.abs(r.bz - r.az) ? 'x' : 'z');
      // road must run along the player's direction of travel
      if (axis === 'x' && Math.abs(dx) < 0.7) continue;
      if (axis === 'z' && Math.abs(dz) < 0.7) continue;
      // snap to the centre line and keep clear of the intersections
      if (axis === 'x') { z = r.az; const lo = Math.min(r.ax, r.bx), hi = Math.max(r.ax, r.bx); if (x - lo < 18 || hi - x < 18) continue; }
      else { x = r.ax; const lo = Math.min(r.az, r.bz), hi = Math.max(r.az, r.bz); if (z - lo < 18 || hi - z < 18) continue; }
      // built out of sight (behind a corner / crest) or so far down the road it is a speck
      if (hyp(x - pp.x, z - pp.z) < 245 && (this._visible(x, z, 7) || this._visible(x - (axis === 'x' ? Math.sign(dx) * 16 : 0), z - (axis === 'z' ? Math.sign(dz) * 16 : 0), 3))) continue;
      if (this._vehicleNear(x, z, 6)) continue;
      this._buildRoadblock(x, z, axis, r.width || 12, axis === 'x' ? Math.sign(dx) : Math.sign(dz));
      this.rbT = this.t + 26;
      return;
    }
  }

  _buildRoadblock(x, z, axis, width, travelSign) {
    const G = this.G;
    const hw = width / 2;
    const offs = width >= 18 ? [-0.62, 0, 0.62] : [-0.45, 0.45];
    const rb = { x, z, axis, sign: travelSign, cars: [], cops: [], t: this.t };
    for (let i = 0; i < offs.length; i++) {
      // cars sit across the road, angled into a "V"
      const o = offs[i] * hw;
      const ang = (i - (offs.length - 1) / 2) * 0.38;
      let cx, cz, h;
      if (axis === 'x') { cx = x + (i % 2 ? 1.2 : -1.2); cz = z + o; h = (i % 2 ? 0 : Math.PI) + ang; }
      else { cx = x + o; cz = z + (i % 2 ? 1.2 : -1.2); h = Math.PI / 2 + (i % 2 ? 0 : Math.PI) + ang; }
      let v = null;
      try { v = G.vehicles.spawn(this.wanted >= 5 && i === 1 ? 'suv' : 'police', cx, cz, h, { driver: 'police', isPolice: true, aiMode: 'none', modelKey: this.wanted >= 5 && i === 1 ? 'suv_police' : undefined }); } catch (e) { v = null; }
      if (!v) continue;
      v.sirenOn = true; v.stopRequested = true;
      if (v.ai) { v.ai.mode = 'none'; v.ai.target = null; }
      // anchored: wheels chocked, handbrake on — ramming through costs a lot of speed
      if (v.mass) { v._rbMass = v.mass; v.mass *= 4; }
      if (v.inertia) { v._rbInertia = v.inertia; v.inertia *= 4; }
      if (v.ctrl) v.ctrl.handbrake = true;
      rb.cars.push(v);
      this.debug.carsSpawned++;
    }
    if (!rb.cars.length) return;
    // a couple of officers behind the cars
    const bx = axis === 'x' ? travelSign * 4.5 : 0, bz = axis === 'z' ? travelSign * 4.5 : 0;
    const nCops = Math.min(2, Math.max(0, Math.min(MAX_FOOT, FOOT_WANT[this.wanted]) - this.cops.length));
    for (let i = 0; i < nCops; i++) {
      const o = (i ? 0.3 : -0.3) * hw;
      const px = x + bx + (axis === 'z' ? o : 0), pz = z + bz + (axis === 'x' ? o : 0);
      const r = this._spawnCop(px, pz, null);
      if (r) { r.post = { x: px, z: pz }; rb.cops.push(r); }
    }
    // spike strip across the approach, a few metres in front of the cars
    {
      const off = -travelSign * 11;
      const sx = axis === 'x' ? x + off : x, sz = axis === 'z' ? z + off : z;
      rb.spike = { x: sx, z: sz, len: width * 0.92, mesh: this._makeSpikeMesh(width * 0.92, axis) };
      if (rb.spike.mesh) {
        const gy = G.world?.groundHeight ? Math.max(0, G.world.groundHeight(sx, sz)) : 0;
        rb.spike.mesh.position.set(sx, gy + 0.02, sz);
        G.scene?.add(rb.spike.mesh);
      }
    }
    this.roadblocks.push(rb);
    this.debug.roadblocks++;
  }

  _makeSpikeMesh(len, axis) {
    if (!this._spikeAssets) {
      const strip = new THREE.BoxGeometry(1, 0.035, 0.42);
      const tooth = new THREE.ConeGeometry(0.035, 0.11, 4); tooth.translate(0, 0.07, 0);
      this._spikeAssets = {
        strip, tooth,
        band: new THREE.MeshStandardMaterial({ color: '#1a1b1e', roughness: 0.7, metalness: 0.3 }),
        stripe: new THREE.MeshStandardMaterial({ color: '#e8c21c', roughness: 0.6 }),
        steel: new THREE.MeshStandardMaterial({ color: '#b9bcc2', roughness: 0.3, metalness: 0.85 }),
      };
    }
    const A = this._spikeAssets;
    const g = new THREE.Group(); g.name = 'spike-strip';
    const n = Math.max(4, Math.round(len / 0.9));
    for (let i = 0; i < n; i++) {
      const seg = new THREE.Mesh(A.strip, i % 2 ? A.stripe : A.band);
      seg.scale.x = len / n * 0.96; seg.position.x = -len / 2 + (i + 0.5) * len / n; seg.receiveShadow = true;
      g.add(seg);
    }
    const teeth = new THREE.InstancedMesh(A.tooth, A.steel, n * 6);
    let k = 0; const m = new THREE.Matrix4();
    for (let i = 0; i < n; i++) for (let j = 0; j < 6; j++) {
      m.makeTranslation(-len / 2 + (i + 0.2 + (j % 3) * 0.3) * len / n, 0, j < 3 ? -0.1 : 0.1);
      teeth.setMatrixAt(k++, m);
    }
    g.add(teeth);
    if (axis === 'x') g.rotation.y = Math.PI / 2;   // road runs along x: strip lies across it (along z)
    return g;
  }

  // a player vehicle over the strip loses its tyres: low top speed, wobbly steering
  _spikeCheck(rb, P) {
    const S = rb.spike, PV = P?.vehicle;
    if (!S || S.hit || !PV || PV.air || (PV.position.y || 0) > 1) return;
    const along = rb.axis === 'x' ? PV.position.x - S.x : PV.position.z - S.z;
    const across = rb.axis === 'x' ? PV.position.z - S.z : PV.position.x - S.x;
    if (Math.abs(along) < (PV.length || 4.4) * 0.5 && Math.abs(across) < S.len / 2 + 0.6) {
      S.hit = true;
      PV._flatUntil = this.t + 30;
      const G = this.G;
      G.audio?.play?.('glass', { position: PV.position, volume: 0.6, pitch: 0.5 });
      G.audio?.play?.('crash', { position: PV.position, volume: 0.35, pitch: 1.6 });
      G.hud?.notify?.('¡Pinchazo! Las ruedas están destrozadas', 2600);
      G.cameraRig?.shake?.(0.35, 0.3);
    }
  }

  _flatTyres(P, dt) {
    const PV = P?.vehicle;
    if (!PV || PV.air || !(PV._flatUntil > this.t) || !PV.velocity) return;
    const vx = PV.velocity.x, vz = PV.velocity.z, sp = hyp(vx, vz);
    const cap = 15;
    if (sp > cap) { const k = Math.max(cap / sp, Math.exp(-1.6 * dt)); PV.velocity.x *= k; PV.velocity.z *= k; }
    if (sp > 3 && PV.yawRate !== undefined) PV.yawRate += Math.sin(this.t * 13.7) * 0.9 * dt * Math.min(1, sp / 12);
  }

  _updateRoadblock(rb, pp) {
    for (let i = rb.cars.length - 1; i >= 0; i--) {
      const v = rb.cars[i];
      if (v.removed || v.exploded || v.driver === 'player') {
        if (v._rbMass) { v.mass = v._rbMass; v._rbMass = 0; }
        if (v._rbInertia) { v.inertia = v._rbInertia; v._rbInertia = 0; }
        rb.cars.splice(i, 1); continue;
      }
      if (v.driver === 'police') { v.stopRequested = true; v.sirenOn = true; if (v.ai) v.ai.mode = 'none'; if (v.ctrl) v.ctrl.handbrake = true; }
    }
    this._spikeCheck(rb, this.G.player);
    const along = rb.axis === 'x' ? (pp.x - rb.x) * rb.sign : (pp.z - rb.z) * rb.sign;
    const d = hyp(pp.x - rb.x, pp.z - rb.z);
    const done = this.wanted < 3 || rb.cars.length === 0 || d > 300 || (along > 70 && !this._inView(rb.x, rb.z, 8)) || (this.t - rb.t > 90 && !this._inView(rb.x, rb.z, 8));
    if (done) {
      const i = this.roadblocks.indexOf(rb);
      if (i >= 0) this.roadblocks.splice(i, 1);
      this._releaseRoadblock(rb);
    }
  }

  _releaseRoadblock(rb) {
    const vis = this._inView(rb.x, rb.z, 8);
    if (rb.spike?.mesh) { rb.spike.mesh.parent?.remove(rb.spike.mesh); rb.spike.mesh.traverse((o) => { if (o.isInstancedMesh) o.dispose?.(); }); rb.spike.mesh = null; }
    for (const v of rb.cars) {
      if (v.removed) continue;
      v.stopRequested = false;
      if (v._rbMass) { v.mass = v._rbMass; v._rbMass = 0; }
      if (v._rbInertia) { v.inertia = v._rbInertia; v._rbInertia = 0; }
      if (v.ctrl) v.ctrl.handbrake = false;
      if (!vis && v.driver === 'police') { this._removeVehicle(v); continue; }
      if (v.driver === 'police') { v.sirenOn = false; if (v.ai) { v.ai.mode = 'traffic'; v.ai.target = null; v.ai.path = null; v.ai.from = undefined; } }
    }
    for (const r of rb.cops) { r.post = null; if (this.wanted === 0) r.state = 'leave'; }
    rb.cars.length = 0;
  }

  // ======================================================================= arrest
  _arrestLogic(pp, dt) {
    const G = this.G, P = G.player;
    if (this.bust) { this._bustUpdate(pp, dt); return; }
    for (const r of this.cops) r.bust = false;
    if (!P || P.alive === false) { this.arrestT = 0; return; }
    // 3★+: no more arrests, it's a gunfight. At 1-2★ even a suspect who fought back is taken in alive
    const hostile = this._hostile();
    if (this._airborne() || P.motion) { this.arrestT = 0; return; } // nobody arrests a man in the air
    if (hostile && this.wanted >= 3) { this.arrestT = Math.max(0, this.arrestT - dt * 2); return; }
    let near = Infinity, nearR = null;
    for (const r of this.cops) {
      const n = r.ped;
      if (n.alive === false || n.bodyOn || r.state === 'leave' || r.state === 'board') continue;
      if (Math.abs((n.position.y || 0) - this._playerY()) > 1.8) continue; // roofs, aircraft, interiors
      const d = hyp(n.position.x - pp.x, n.position.z - pp.z);
      if (d < near) { near = d; nearR = r; }
    }
    const spd = this._playerSpeed();
    let progressing = false;
    if (!P.vehicle) progressing = near < ARREST_DIST && spd < 3.6;
    else progressing = near < 3.4 && spd < 0.8; // boxed in and stopped: pulled out of the car
    if (progressing) {
      this.arrestT += dt * (P.vehicle ? 0.7 : 1);
      if (nearR) nearR.bust = true;   // closest officer squares up, gun drawn
      if (this.t - this.helpT > 2.5) { this.helpT = this.t; G.hud?.help?.('¡Te están arrestando! Huye o resiste', 1800); }
      if (this.arrestT > 0.4 && this.t - this.shoutT > 4) { this.shoutT = this.t; G.hud?.subtitle?.('Agente', SHOUT_STOP[(Math.random() * SHOUT_STOP.length) | 0], 1500); }
      if (this.arrestT > 1.0 && !P.vehicle && !this._handsUp) { this._handsUp = true; try { P.playAnim?.('handsUp', 3); } catch (e) { /* optional */ } }
      if (this.arrestT >= ARREST_TIME) this._startBust(pp, nearR);
    } else { this.arrestT = Math.max(0, this.arrestT - dt * 1.5); if (this.arrestT <= 0) this._handsUp = false; }
  }

  // short arrest cinematic (officer moves in behind the suspect, cuffs), then the busted screen
  _startBust(pp, r) {
    const G = this.G, P = G.player;
    this.arrestT = 0;
    this.debug.busted++;
    this.bust = { t: 0, x: pp.x, z: pp.z, cop: r || null, dur: 1.7 };
    if (r) r.bust = true;
    if (this.t - this.shoutT > 0.5) { this.shoutT = this.t; G.hud?.subtitle?.('Agente', P?.vehicle ? '¡Fuera del coche! ¡Quedas detenido!' : '¡Quedas detenido! Las manos a la espalda.', 1800); }
    try { P?.playAnim?.('handsUp', 3); } catch (e) { /* optional */ }
    if (P?.vehicle) P.vehicle.stopRequested = true;
    G.audio?.play?.('reload', { position: P?.position, volume: 0.9, pitch: 1.35 });
    this._bustCamera(true);
  }

  _bustCamera(snap) {
    const G = this.G, P = G.player, B = this.bust;
    const rig = G.cameraRig;
    if (!rig?.setCinematic || !P || !B) return;
    const h = (P.vehicle ? P.vehicle.heading : P.heading) || 0;
    const k = B.t / B.dur;
    // low three-quarter angle from the front-side, slowly orbiting
    const a = h + 0.75 + k * 0.35;
    const dist = P.vehicle ? 7.5 : 4.6 - k * 0.6;
    const px = B.x + Math.sin(a) * dist, pz = B.z + Math.cos(a) * dist;
    const py = (P.position?.y || 0) + (P.vehicle ? 2.2 : 1.35);
    _a.set(px, py, pz);
    _b.set(B.x, (P.position?.y || 0) + (P.vehicle ? 0.9 : 1.15), B.z);
    try { rig.setCinematic(_a, _b, 48, !!snap); this._bustCam = true; } catch (e) { /* optional */ }
  }

  _bustUpdate(pp, dt) {
    const G = this.G, P = G.player, B = this.bust;
    B.t += dt;
    if (!P || P.alive === false || G.state?.phase !== 'playing') { this.bust = null; this._endBustCam(); return; }
    // the suspect is held in place while the cuffs go on
    if (!P.vehicle && P.position) {
      P.position.x = B.x; P.position.z = B.z;
      if (P.velocity) { P.velocity.x = 0; P.velocity.z = 0; }
    }
    this._bustCamera(false);
    if (B.t >= B.dur) {
      this.bust = null;
      this._handsUp = false;
      G.events?.emit?.('player:busted', { by: 'police', wanted: this.wanted });
      // camera stays on the scene until the respawn (main.js shows the busted screen)
      if (G.state?.phase === 'playing') this._endBustCam();
    }
  }

  _endBustCam() {
    if (!this._bustCam) return;
    this._bustCam = false;
    try { this.G.cameraRig?.clearCinematic?.(); } catch (e) { /* optional */ }
  }

  _hostile() { return this.wanted >= 3 || (this.wanted >= 1 && this.t - this.hostileT < 25); }

  // ======================================================================= cops on foot
  _spawnCop(x, z, car, y = 0) {
    const G = this.G;
    if (this.cops.length >= MAX_FOOT) return null;
    let ped = null, own = false;
    const opts = { kind: 'cop', armed: true, weapon: this.wanted >= 4 ? 'smg' : 'pistol', police: true, special: !!car?.v?.special, y };
    if (typeof G.npcs?.spawnPed === 'function') {
      try { ped = G.npcs.spawnPed(x, z, opts); } catch (e) { console.error('[police spawnPed]', e); ped = null; }
    }
    if (!ped || !ped.position) { ped = this._makeFallbackCop(x, z, opts.special); own = true; }
    const r = this._attachCop(ped, car, own);
    if (car?.v) {
      const toCar = car.v.position;
      ped.heading = Math.atan2(x - toCar.x, z - toCar.z);
    }
    this.debug.copsSpawned++;
    return r;
  }

  _attachCop(ped, car, own) {
    ped.kind = 'cop';
    ped.isCop = true;
    ped.armed = true;
    if (!ped.weapon) ped.weapon = this.wanted >= 4 ? 'smg' : 'pistol';
    const r = {
      ped, car, own, state: 'pursue', los: false, dist: 999,
      pref: 12 + Math.random() * 10, strafe: Math.random() < 0.5 ? 1 : -1, strafeT: 1 + Math.random() * 2,
      fireT: 0, burst: 0, burstT: 0, react: 0, ctlFrame: this.frame, selfDrive: false, post: null,
      speed: 0, animT: Math.random() * 10, bornT: this.t, aimT: 0, pauseT: 0, sx: 0, sz: 0,
    };
    ped._police = r;
    const self = this;
    ped.controller = function (p, dt) {
      const rr = p._police;
      if (!rr) return;
      rr.ctlFrame = self.frame + 1; // npcs runs before police in the frame order
      rr.selfDrive = false;
      self._copThink(rr, dt || self.G.time?.dt || 0.016);
    };
    this.cops.push(r);
    return r;
  }

  _removeCop(r) {
    const G = this.G, p = r.ped;
    const i = this.cops.indexOf(r);
    if (i >= 0) this.cops.splice(i, 1);
    p._police = null; p.controller = null;
    if (r.own) {
      p.object?.parent?.remove(p.object);
      p.removed = true; p.alive = false;
      const L = G.npcs?.list;
      if (Array.isArray(L)) { const j = L.indexOf(p); if (j >= 0) L.splice(j, 1); }
      return;
    }
    const N = G.npcs;
    const fn = N?.remove || N?.despawn || N?.removePed || N?.despawnPed;
    if (typeof fn === 'function') { try { fn.call(N, p); } catch (e) { /* optional */ } p.removed = true; return; }
    // last resort: hide it and take it out of the shared list
    p.object?.parent?.remove(p.object);
    p.removed = true;
    const L = N?.list;
    if (Array.isArray(L)) { const j = L.indexOf(p); if (j >= 0) L.splice(j, 1); }
  }

  _copThink(r, dt) {
    const G = this.G, ped = r.ped, W = G.world;
    if (ped.alive === false || ped.removed) return;
    // knocked down / getting up: the npcs body physics own the ped right now
    if (ped.bodyOn || ped.state === 'knocked' || ped.state === 'getup' || ped.state === 'dying') { r.speed = 0; return; }
    const pp = this._playerPos();
    if (!pp) return;
    const P = G.player;
    const playing = this._playing();
    const pos = ped.position;
    const dxP = pp.x - pos.x, dzP = pp.z - pos.z;
    const distP = hyp(dxP, dzP), base = pos.y || 0, same = this._level(ped), air = this._airborne();
    r.dist = distP;
    let mx = 0, mz = 0, speed = 0, face = null, aiming = false;

    if (r.state === 'leave' || this.wanted === 0 && r.state !== 'board') {
      r.state = r.car && !r.car.v.removed && !r.car.v.wrecked && r.car.state === 'parked' ? 'board' : 'leave';
    }
    if (!playing) {
      // freeze (death / arrest screens): stand and watch
      face = Math.atan2(dxP, dzP);
    } else if (r.state === 'board') {
      const v = r.car?.v;
      if (!v || v.removed || v.wrecked || v.driver === 'player' || (r.car.state !== 'parked')) { r.state = this.wanted ? 'pursue' : 'leave'; }
      else {
        const h = v.heading, side = (r.ped.position.x - v.position.x) * Math.cos(h) - (r.ped.position.z - v.position.z) * Math.sin(h) >= 0 ? 1 : -1;
        const tx = v.position.x + Math.cos(h) * side * 1.5, tz = v.position.z - Math.sin(h) * side * 1.5;
        const d = hyp(tx - pos.x, tz - pos.z);
        if (d < 1.4) {
          r.car.boarded = (r.car.boarded || 0) + 1;
          this._removeCop(r);
          G.audio?.play?.('door', { position: v.position, volume: 0.6 });
          return;
        }
        mx = (tx - pos.x) / d; mz = (tz - pos.z) / d; speed = d > 4 ? 5.5 : 2.5;
      }
    } else if (r.state === 'leave') {
      if (r.inside) { // out by the door he came in
        const q = this._roomDoor(), d = q ? hyp(q.x - pos.x, q.z - pos.z) : 0; if (!q || !same || d < 1.1) { this._removeCop(r); return; }
        const n = this._navTo(r, q.x, q.z), dn = hyp(n.x - pos.x, n.z - pos.z) || 1; mx = (n.x - pos.x) / dn; mz = (n.z - pos.z) / dn; speed = 1.7;
      } else {
      // walk away from the player, get removed once out of sight
      if (distP > 75 || (distP > 30 && !this._inView(pos.x, pos.z, 1.5))) { this._removeCop(r); return; }
      mx = -dxP / (distP || 1); mz = -dzP / (distP || 1); speed = 1.5;
      }
    } else {
      // pursue
      const hostile = this._hostile();
      const knows = this.t - this.seenT < 4 || r.los;
      const gx = knows ? pp.x : this.lastKnown.x, gz = knows ? pp.z : this.lastKnown.z;
      const dgx = gx - pos.x, dgz = gz - pos.z, dg = hyp(dgx, dgz) || 1;
      if (distP > 140 && !this._inView(pos.x, pos.z, 1.5, base + 1.2)) { this._removeCop(r); return; }
      if (!same && !air && (this._indoors() || !r.los)) {
        // he is in a building or up on a roof: spread out around the door and keep it covered
        const a = ped.id * 2.4, R = 4.5 + (ped.id % 3) * 1.7, L = this.lastKnown, tx = L.x + Math.sin(a) * R, tz = L.z + Math.cos(a) * R, d = hyp(tx - pos.x, tz - pos.z);
        if (d > 1.2 && !(r.siege > this.t)) { const n = this._navTo(r, tx, tz), dn = hyp(n.x - pos.x, n.z - pos.z) || 1; mx = (n.x - pos.x) / dn; mz = (n.z - pos.z) / dn; speed = d > 9 ? 5.6 : Math.min(2.6, d * 1.4); if (d < 7 && (r.siegeT = (r.siegeT || 0) + dt) > 4) { r.siege = this.t + 6; r.siegeT = 0; } }
        face = Math.atan2(L.x - pos.x, L.z - pos.z); aiming = hostile && d < 8; r.burst = 0; r.flank = null;
      } else if (air) {
        // an aircraft overhead: stay out from under it, follow it with the gun, never cuffs
        if (distP < 9) { mx = -dxP / (distP || 1); mz = -dzP / (distP || 1); speed = 3; } else if (distP > 34) { const n = this._navTo(r, pp.x, pp.z), dn = hyp(n.x - pos.x, n.z - pos.z) || 1; mx = (n.x - pos.x) / dn; mz = (n.z - pos.z) / dn; speed = 5.4; }
        face = Math.atan2(dxP, dzP); aiming = r.los && distP < 90; r.flank = null;
        if (aiming && playing && r.token && this.wanted >= 3 && this._playerY() < 70) this._copShoot(r, pp, distP, dt); else r.burst = 0;
      } else if (r.bust && this.bust && r === this.bust.cop) {
        // cuffing: step in behind the suspect
        const PV = P?.vehicle;
        const h = (PV ? PV.heading : P?.heading) || 0;
        let bx, bz;
        if (PV) { const hw = (PV.width || 1.9) / 2 + 0.55; bx = PV.position.x + Math.cos(h) * hw; bz = PV.position.z - Math.sin(h) * hw; }
        else { bx = pp.x - Math.sin(h) * 0.75; bz = pp.z - Math.cos(h) * 0.75; }
        const db = hyp(bx - pos.x, bz - pos.z);
        if (db > 0.12) { mx = (bx - pos.x) / db; mz = (bz - pos.z) / db; speed = Math.min(2.2, db * 3); }
        face = Math.atan2(dxP, dzP); aiming = db > 0.6;
      } else if (r.post && hostile) {
        // roadblock officer: hold position, shoot over the cars
        const dp = hyp(r.post.x - pos.x, r.post.z - pos.z);
        if (dp > 1) { mx = (r.post.x - pos.x) / dp; mz = (r.post.z - pos.z) / dp; speed = Math.min(4, dp * 2); }
        face = Math.atan2(dxP, dzP); aiming = true;
      } else if (!hostile || (this.wanted <= 2 && distP < 10 && !P?.vehicle && knows)) {
        // arrest attempt: run in, slow down to a weapon-drawn approach close up. At 1-2★ a suspect who
        // fought back is still taken in alive: the officers who reach them use the baton, not the gun
        let ax = gx, az = gz, stop = 1.25;
        const PV = P?.vehicle;
        if (PV && knows) {
          // suspect in a car: go to the driver's door (2nd officer covers the passenger side)
          const h = PV.heading || 0, hw = (PV.width || 1.9) / 2 + 0.55;
          const own = r.car?.crew?.indexOf(r) ?? 0;
          const side = own === 1 ? -1 : 1;
          ax = PV.position.x + Math.cos(h) * hw * side + Math.sin(h) * 0.3;
          az = PV.position.z - Math.sin(h) * hw * side + Math.cos(h) * 0.3;
          stop = 0.35;
        }
        const dax = ax - pos.x, daz = az - pos.z, da = hyp(dax, daz) || 1;
        if (da > stop) {
          mx = dax / da; mz = daz / da;
          if (da > 3) { const n = this._navTo(r, ax, az); const dn = hyp(n.x - pos.x, n.z - pos.z) || 1; mx = (n.x - pos.x) / dn; mz = (n.z - pos.z) / dn; }
          speed = da > 9 ? (this.wanted >= 2 ? 6.3 : 5.9) : da > 4 ? (hostile ? 5.2 : 4.2) : Math.min(hostile ? 3.4 : 2.4, 0.6 + da * 1.5);
        }
        face = da < 4 || distP < 8 ? Math.atan2(dxP, dzP) : null;
        aiming = distP < 12;
        if (hostile && playing && !PV && distP < 4) { aiming = false; this._copMelee(r, distP, dt); }
        r.flank = null; r.burst = 0;
      } else {
        // combat: use the patrol car as cover when there is one, otherwise keep a stand-off
        // distance and strafe; alternate peeking (shooting) and ducking (not shooting). Nobody holds
        // one spot for long: officers periodically break cover / reposition to flank the suspect.
        const w = this.wanted;
        aiming = r.los && distP < 70;
        r.inCover = false;
        const cv = r.car?.v;
        let cover = null;
        if (cv && !cv.removed && !cv.wrecked && r.car.state === 'parked' && distP > 7 && distP < 60) {
          const cdx = cv.position.x - pp.x, cdz = cv.position.z - pp.z, cd = hyp(cdx, cdz) || 1;
          if (hyp(cv.position.x - pos.x, cv.position.z - pos.z) < 28 && cd > 5) {
            const back = Math.max(cv.length || 4.4, cv.width || 1.9) * 0.5 + 0.9;
            const own = Math.max(0, r.car.crew.indexOf(r));
            const lat = (own % 2 ? 1 : -1) * (1.1 + (own >> 1) * 1.2);
            cover = { x: cv.position.x + cdx / cd * back - cdz / cd * lat, z: cv.position.z + cdz / cd * back + cdx / cd * lat };
          }
        }
        // no line of fire from that spot (car roof, a palm, a corner): leave it and close in for a while
        r.noLosT = r.los ? 0 : (r.noLosT || 0) + dt;
        if (cover && r.noLosT > 1.5) r.coverOffT = this.t + 5;
        // reposition / flank: after holding a spot for a few seconds, without an attack token, or with
        // no line of fire, pick a new firing position on an arc around the suspect (60-120° apart)
        r.holdT = (r.holdT || 0) + dt;
        if (r.holdNeed === undefined) r.holdNeed = 3 + Math.random() * 4;
        if (r.flank) {
          const df = hyp(r.flank.x - pos.x, r.flank.z - pos.z);
          if (df < 0.9 || this.t > r.flank.until || !knows || distP > 60) {
            r.flank = null; r.holdT = 0; r.holdNeed = 4 + Math.random() * 5;
            r.coverOffT = this.t + 3 + Math.random() * 4;   // fight from the new spot for a while
          }
        } else if (knows && distP > 6 && distP < 50 && (r.holdT > r.holdNeed || (!r.token && r.holdT > 1.2) || (r.noLosT > 1.0 && distP < 35))) {
          // no line of fire for a long while (suspect tucked into a corner): any spot with a view of
          // the suspect will do, the officer finds a way there along the streets
          r.flank = this._flankPoint(r, pp, r.noLosT > 4);
          r.holdT = 0;
          if (!r.flank) r.holdNeed = 1.0 + Math.random();   // nowhere good: try again shortly
        }
        if (r.flank || this.t < (r.coverOffT || 0)) cover = null;
        r.strafeT -= dt;
        if (r.strafeT <= 0) { r.strafeT = 1.6 + Math.random() * 2.2; r.strafe = -r.strafe; if (Math.random() < 0.3) r.pauseT = 0.5 + Math.random() * 0.6; r.pref = 12 + Math.random() * 12; }
        if (distP < (r.inside ? 2.6 : w >= 3 ? 5 : 3.5)) {
          // right on top of the suspect: back off to firing range, gun still up
          mx = -dxP / (distP || 1); mz = -dzP / (distP || 1); speed = 3.6;
          r.flank = null;
        } else if (r.flank) {
          const df = hyp(r.flank.x - pos.x, r.flank.z - pos.z) || 1;
          const n = r.flank.loose && df > 3 ? this._navTo(r, r.flank.x, r.flank.z) : r.flank, dn = hyp(n.x - pos.x, n.z - pos.z) || 1;
          mx = (n.x - pos.x) / dn; mz = (n.z - pos.z) / dn;
          speed = df > 3 ? (r.los ? 4.4 : 5.8) : Math.max(1.4, df * 1.4);
        } else if (cover) {
          const dc = hyp(cover.x - pos.x, cover.z - pos.z);
          if (dc > 0.6) {
            const n = dc > 3 ? this._navTo(r, cover.x, cover.z) : cover, dn = hyp(n.x - pos.x, n.z - pos.z) || 1;
            mx = (n.x - pos.x) / dn; mz = (n.z - pos.z) / dn; speed = dc > 4 ? 5.6 : Math.max(1.2, dc * 1.5);
          } else r.inCover = true;
        } else if (!r.los || dg > r.pref + 5) {
          const n = this._navTo(r, gx, gz), dn = hyp(n.x - pos.x, n.z - pos.z) || 1;
          mx = (n.x - pos.x) / dn; mz = (n.z - pos.z) / dn; speed = dg > 25 ? 6.2 : 4.6;
          if (r.los && dg < r.pref + 14) speed = 3.0; // advance while aiming
        } else if (dg < r.pref - 5 && dg < 11) {
          mx = -dgx / dg; mz = -dgz / dg; speed = 2.8;   // too close: back off to a safer distance
        } else if (r.pauseT > 0) {
          r.pauseT -= dt;
        } else {
          mx = -dgz / dg * r.strafe; mz = dgx / dg * r.strafe; speed = 1.9;
        }
        // peek / duck cycle (ducked officers hold fire; out in the open they pause between bursts less)
        r.coverT = (r.coverT ?? Math.random() * 2) - dt;
        if (r.coverT <= 0) {
          r.hidden = !r.hidden;
          r.coverT = r.hidden ? (r.inCover ? 0.9 + Math.random() * 0.7 : 0.4 + Math.random() * 0.4) : 2.6 + Math.random() * 1.6;
        }
        if (r.hidden && r.inCover) aiming = false;
        face = Math.atan2(dxP, dzP);
        if (aiming && playing && r.token) this._copShoot(r, pp, distP, dt);
        else { r.react = Math.max(0, r.react - dt * (r.hidden && r.inCover ? 0.3 : 2)); r.burst = 0; }
      }
    }

    // separation from the other cops
    {
      let sx = 0, sz = 0;
      for (let i = 0; i < this.cops.length; i++) {
        const o = this.cops[i];
        if (o === r || o.ped.alive === false) continue;
        const ox = pos.x - o.ped.position.x, oz = pos.z - o.ped.position.z;
        const d2 = ox * ox + oz * oz;
        if (d2 < 2.2 && d2 > 1e-4) { const d = Math.sqrt(d2); sx += ox / d * (1.5 - d); sz += oz / d * (1.5 - d); }
      }
      // don't stand inside the player either
      const minD = r.bust ? 0.55 : 0.9;
      if (!P?.vehicle && distP < minD && distP > 1e-3) { sx -= dxP / distP * (minD - distP) * 3; sz -= dzP / distP * (minD - distP) * 3; }
      if (sx || sz) { pos.x += sx * dt * 3; pos.z += sz * dt * 3; }
    }

    // smooth speed & move
    r.speed = damp(r.speed, speed, 8, dt);
    if (r.speed > 0.05 && (mx || mz)) {
      const ml = hyp(mx, mz) || 1;
      r.mx = mx / ml; r.mz = mz / ml;
    }
    // npcs-managed peds: we hand the npcs module a velocity so its integrator moves the ped
    // (legs animate from vx/vz); our own fallback cops (or unmanaged frames) move directly
    const delegate = !r.own && !r.selfDrive && G.npcs && 'vx' in ped;
    if (delegate) { ped.vx = 0; ped.vz = 0; }
    if (r.speed > 0.05 && r.mx !== undefined) {
      this._carSlide(r, pos);
      let nx = pos.x + r.mx * r.speed * dt, nz = pos.z + r.mz * r.speed * dt;
      if (W?.collideAt) {
        const c = W.collideAt(nx, nz, r.inside ? 0.32 : ped.radius || 0.4, base);
        if (c) {
          // slide along walls; if blocked hard, sidestep
          if (c.hit && r.speed > 2 && hyp(c.x - pos.x, c.z - pos.z) < r.speed * dt * 0.3) { const t0 = r.mx; r.mx = -r.mz * r.strafe; r.mz = t0 * r.strafe; }
          nx = c.x; nz = c.z;
        }
      }
      if (base < 1.2 && W?.isWater?.(nx, nz)) { nx = pos.x; nz = pos.z; }
      if (delegate) { ped.vx = (nx - pos.x) / dt; ped.vz = (nz - pos.z) / dt; }
      else { pos.x = nx; pos.z = nz; }
    }
    if (delegate && ped.ai) ped.ai.drive = true;
    // trying to move but going nowhere (pinned on a wall / fence corner): re-plan along the streets
    if (speed > 1.5) {
      r.stuckChk = (r.stuckChk || 0) + dt;
      if (r.stuckChk > 1.2) {
        if (r.stuckX !== undefined && hyp(pos.x - r.stuckX, pos.z - r.stuckZ) < 0.5) { r.navForce = true; r.flank = null; r.strafe = -(r.strafe || 1); }
        r.stuckChk = 0; r.stuckX = pos.x; r.stuckZ = pos.z;
      }
    } else { r.stuckChk = 0; r.stuckX = undefined; }
    // vehicles: don't stand inside police cars / traffic (very cheap push-out)
    const vl = G.vehicles?.list;
    if (vl && base < 3 && (this.frame + (ped.id || 0)) % 3 === 0) {
      for (let i = 0; i < vl.length; i++) {
        const v = vl[i];
        const ox = pos.x - v.position.x, oz = pos.z - v.position.z;
        if (Math.abs(ox) > 3.5 || Math.abs(oz) > 3.5) continue;
        const h = v.heading || 0, fx = Math.sin(h), fz = Math.cos(h);
        const lf = ox * fx + oz * fz, lr = ox * fz - oz * fx;
        const hl = (v.length || 4.4) / 2 + 0.35, hw = (v.width || 1.9) / 2 + 0.35;
        if (Math.abs(lf) < hl && Math.abs(lr) < hw) {
          const pf = hl - Math.abs(lf), pr = hw - Math.abs(lr);
          if (pr < pf) { const s = Math.sign(lr) || 1; pos.x += fz * s * pr; pos.z += -fx * s * pr; }
          else { const s = Math.sign(lf) || 1; pos.x += fx * s * pf; pos.z += fz * s * pf; }
        }
      }
    }
    if (!delegate) pos.y = Math.max(0, W?.floorAt?.(pos.x, pos.z, pos.y) ?? 0);
    // facing
    const wantH = face !== null ? face : (r.speed > 0.3 && r.mx !== undefined ? Math.atan2(r.mx, r.mz) : (ped.heading || 0));
    ped.heading = dampAngle(ped.heading || 0, wantH, 10, dt);
    if (ped.object) ped.object.rotation.y = ped.heading;
    // animation: draw / holster the gun through the npcs API (sets weaponOut + ai.aim)
    if (r.bust && !(this.bust && r === this.bust.cop)) { aiming = true; face = Math.atan2(dxP, dzP); }
    const meleeing = this.t - (r.meleeAt ?? -9) < 0.12 && r.melee > 0;
    if (!meleeing && r.swing >= 0) { r.swing = -1; if (ped.ai) ped.ai.punch = -1; }
    if (!r.own && G.npcs?.aimAt) {
      const drawn = !meleeing && (aiming || (r.state === 'pursue' && this.wanted > 0 && this._hostile() && distP < 90 && !(this.wanted <= 2 && distP < 10)));
      const want = drawn && playing ? (P || null) : null;
      if ((ped.ai?.aim || null) !== want) { try { G.npcs.aimAt(ped, want); } catch (e) { /* optional */ } }
    }
    ped.aiming = aiming; ped.isAiming = aiming;
    ped.policeState = r.state;
    if (!delegate) {
      if (!r.own) { ped.vx = 0; ped.vz = 0; } // npcs will not integrate this frame
      ped.moveSpeed = r.speed;
      if (r.own) ped.speed = r.speed;
      ped.state = meleeing ? 'fight' : r.speed > 3.5 ? 'run' : r.speed > 0.4 ? 'walk' : aiming ? 'aim' : 'guard';
      if (ped.velocity && ped.velocity.isVector3 && r.mx !== undefined) ped.velocity.set(r.mx * r.speed, 0, r.mz * r.speed);
    } else {
      ped.moveSpeed = r.speed;
      ped.state = meleeing ? 'fight' : r.speed > 3.5 ? 'run' : r.speed > 0.4 ? 'walk' : aiming ? 'aim' : 'guard';
    }
    // occasional shouts
    if (playing && r.state === 'pursue' && distP < 22 && this.t - this.shoutT > 7 && Math.random() < dt * 0.5) {
      this.shoutT = this.t;
      const L = this._hostile() ? SHOUT_FIGHT : SHOUT_STOP;
      G.hud?.subtitle?.('Agente', L[(Math.random() * L.length) | 0], 1600);
    }
  }

  // ---- on-foot navigation: a straight line while the way is clear, otherwise along the street graph
  // (world.nodes: the road intersections; streets between them are free of buildings)
  _navTo(r, tx, tz) {
    const pos = r.ped.position, W = this.G.world;
    const out = r.navOut || (r.navOut = { x: 0, z: 0 });
    out.x = tx; out.z = tz;
    if (pos.y > 500) return this.G.npcs?.roomStep?.(pos.x, pos.z, tx, tz, out) || out; // around the furniture
    if (pos.y > 1.2) return out;
    if (!W?.nodes?.length || hyp(tx - pos.x, tz - pos.z) < 3) { r.navPath = null; return out; }
    const goalMoved = !r.navGoal || hyp(r.navGoal.x - tx, r.navGoal.z - tz) > 8;
    if (this.t >= (r.navCheckT || 0) || r.navForce) {
      r.navCheckT = this.t + 0.4 + Math.random() * 0.25;
      r.navDirect = !r.navForce && this._clearWalk(pos.x, pos.z, tx, tz);
      if (r.navDirect) r.navPath = null;
      else {
        if (!r.navPath || goalMoved || this.t >= (r.navPathT || 0) || r.navForce) {
          r.navPath = this._nodePath(pos.x, pos.z, tx, tz);
          r.navPathT = this.t + 2.5;
          r.navGoal = r.navGoal || { x: 0, z: 0 }; r.navGoal.x = tx; r.navGoal.z = tz;
        }
        // string pulling: skip a waypoint once the one after it is in straight reach
        const P = r.navPath;
        if (P && P.length > 1 && this._clearWalk(pos.x, pos.z, P[1].x, P[1].z)) P.shift();
      }
      r.navForce = false;
    }
    const P = r.navPath;
    if (r.navDirect || !P || !P.length) return out;
    while (P.length > 1 && hyp(P[0].x - pos.x, P[0].z - pos.z) < 2.5) P.shift();
    out.x = P[0].x; out.z = P[0].z;
    return out;
  }

  // walk around cars (parked units, traffic) instead of pressing into them: drop the part of the
  // move that points into a car's footprint and keep going along its side
  _carSlide(r, pos) {
    const vl = this.G.vehicles?.list;
    if (!vl || pos.y > 3) return;
    for (let i = 0; i < vl.length; i++) {
      const v = vl[i];
      const ox = pos.x - v.position.x, oz = pos.z - v.position.z;
      if (Math.abs(ox) > 4.6 || Math.abs(oz) > 4.6 || v.removed) continue;
      const h = v.heading || 0, fx = Math.sin(h), fz = Math.cos(h);
      const lf = ox * fx + oz * fz, lr = ox * fz - oz * fx;
      const hl = (v.length || 4.4) / 2 + 0.7, hw = (v.width || 1.9) / 2 + 0.7;
      if (Math.abs(lf) > hl || Math.abs(lr) > hw) continue;
      let nx, nz;
      if (hw - Math.abs(lr) < hl - Math.abs(lf)) { const sg = Math.sign(lr) || 1; nx = fz * sg; nz = -fx * sg; }
      else { const sg = Math.sign(lf) || 1; nx = fx * sg; nz = fz * sg; }
      const dn = r.mx * nx + r.mz * nz;
      if (dn >= 0) continue;
      let tx = r.mx - dn * nx, tz = r.mz - dn * nz;
      const tl = hyp(tx, tz);
      if (tl < 0.25) { const sg = r.strafe || 1; tx = -nz * sg; tz = nx * sg; } else { tx /= tl; tz /= tl; }
      r.mx = tx; r.mz = tz;
    }
  }

  _clearWalk(ax, az, bx, bz) {
    // two rays a shoulder-width apart, at hip height
    const dx = bx - ax, dz = bz - az, d = hyp(dx, dz) || 1, px = -dz / d * 0.3, pz = dx / d * 0.3;
    return this._los(ax + px, 0.7, az + pz, bx + px, 0.7, bz + pz) && this._los(ax - px, 0.7, az - pz, bx - px, 0.7, bz - pz);
  }

  _nodePath(ax, az, bx, bz) {
    const W = this.G.world, N = W.nodes;
    if (!this._nodeById || this._nodeN !== N.length) {
      this._nodeById = new Map(); this._nodeN = N.length;
      for (const n of N) this._nodeById.set(n.id, n);
    }
    // entry / exit nodes: the closest intersections in straight reach (fall back to the closest)
    const pick = (x, z) => {
      const c = [];
      for (const n of N) { const d = hyp(n.x - x, n.z - z); if (d < 140) c.push([d, n]); }
      c.sort((p, q) => p[0] - q[0]);
      for (let i = 0; i < Math.min(5, c.length); i++) if (this._clearWalk(x, z, c[i][1].x, c[i][1].z)) return c[i][1];
      return c[0]?.[1] || W.nearestNode?.(x, z) || null;
    };
    const s0 = pick(ax, az), g0 = pick(bx, bz);
    if (!s0 || !g0) return null;
    // Dijkstra over the (small) intersection graph
    const dist = new Map(), prev = new Map(), open = [s0];
    dist.set(s0.id, 0);
    let guard = 0;
    while (open.length && guard++ < 600) {
      let bi = 0;
      for (let i = 1; i < open.length; i++) if (dist.get(open[i].id) + hyp(open[i].x - bx, open[i].z - bz) < dist.get(open[bi].id) + hyp(open[bi].x - bx, open[bi].z - bz)) bi = i;
      const n = open.splice(bi, 1)[0];
      if (n === g0) break;
      const dn = dist.get(n.id);
      for (const id of n.links || []) {
        const m = this._nodeById.get(id);
        if (!m) continue;
        const nd = dn + hyp(m.x - n.x, m.z - n.z);
        if (nd < (dist.get(m.id) ?? Infinity)) { dist.set(m.id, nd); prev.set(m.id, n); if (!open.includes(m)) open.push(m); }
      }
    }
    const path = [];
    let n = g0;
    if (n !== s0 && !prev.has(n.id)) return [{ x: s0.x, z: s0.z }, { x: bx, z: bz }];
    while (n) { path.unshift({ x: n.x, z: n.z }); if (n === s0) break; n = prev.get(n.id); }
    path.push({ x: bx, z: bz });
    return path;
  }

  // a new firing position for an officer: on an arc around the suspect, off to one side of where
  // the officer stands now, in the open, with a line of fire and a straight run to get there
  _flankPoint(r, pp, loose = false) {
    const W = this.G.world, pos = r.ped.position;
    const a0 = Math.atan2(pos.x - pp.x, pos.z - pp.z);
    const by = pos.y || 0, B = by > 500 ? W?.space?.bounds : null;
    const R = B ? 3 + Math.random() * 5 : loose ? 5 + Math.random() * 9 : clamp(r.pref || 16, 10, 22);
    const s0 = (r.flankSide = -(r.flankSide || (Math.random() < 0.5 ? 1 : -1)));
    for (let i = 0; i < (loose ? 10 : 6); i++) {
      const side = i & 1 ? -s0 : s0;
      const a = loose ? Math.random() * Math.PI * 2 : a0 + side * (0.55 + Math.random() * 0.75);
      const rr = R * (0.8 + Math.random() * 0.4);
      const x = pp.x + Math.sin(a) * rr, z = pp.z + Math.cos(a) * rr;
      if (B && (x < B[0] + 0.5 || x > B[1] - 0.5 || z < B[2] + 0.5 || z > B[3] - 0.5)) continue;
      const c = W?.collideAt?.(x, z, 0.5, by);
      if (c && (c.hit || hyp(c.x - x, c.z - z) > 0.05)) continue;
      if (by < 1.2 && W?.isWater?.(x, z)) continue;
      if (this.cops.some((o) => o !== r && o.flank && hyp(o.flank.x - x, o.flank.z - z) < 3)) continue;
      if (!this._los(x, by + 1.5, z, pp.x, this._playerY() + 1.25, pp.z)) continue;
      if (!loose && !B && !this._los(pos.x, by + 0.9, pos.z, x, by + 0.9, z)) continue;
      const dd = hyp(x - pos.x, z - pos.z);
      return { x, z, loose: loose || !!B, until: this.t + (loose ? 4 + dd * 1.8 / 4.5 : 1.5 + dd / 3.5) };
    }
    return null;
  }

  // 1-2★: an officer within reach of a suspect who fought back uses the baton (never lethal)
  _copMelee(r, distP, dt) {
    const G = this.G, P = G.player, ped = r.ped, ai = ped.ai;
    r.meleeT = (r.meleeT ?? 0.3) - dt;
    if (r.swing === undefined) r.swing = -1;
    if (r.swing < 0 && r.meleeT <= 0 && distP < 1.7) { r.swing = 0; r.hitDone = false; r.meleeT = 1.2 + Math.random() * 0.6; if (ai) ai.punchSide = -(ai.punchSide || 1); }
    if (r.swing >= 0) {
      r.swing += dt * 3.0;
      if (!r.hitDone && r.swing > 0.45) {
        r.hitDone = true;
        const facing = Math.cos(wrapAngle(Math.atan2(P.position.x - ped.position.x, P.position.z - ped.position.z) - (ped.heading || 0))) > 0.4;
        if (distP < 1.9 && facing && P.alive !== false) {
          // non-lethal: never takes the suspect below 20 HP (they are taken in, not killed)
          const dmg = Math.min(4 + Math.random() * 3, Math.max(0, (P.health || 0) - 20));
          if (dmg > 0.5) { try { P.damage?.(dmg, { type: 'melee', source: ped, ped, position: ped.position.clone(), police: true }); } catch (e) { /* optional */ } }
          try { P.playAnim?.('hit'); } catch (e) { /* optional */ }
          G.audio?.play?.('punch', { position: P.position, pitch: 0.8 + Math.random() * 0.2 });
          G.cameraRig?.shake?.(0.14, 0.12);
          // a stunned suspect can't sprint off straight away: the cuffs are closer
          this.arrestT = Math.min(ARREST_TIME * 0.8, this.arrestT + 0.35);
        }
      }
      if (r.swing >= 1) r.swing = -1;
    }
    if (ai) ai.punch = r.swing;
    r.melee = r.swing >= 0 ? 0.25 : Math.max(0, (r.melee || 0) - dt);
    r.meleeAt = this.t;
  }

  _copShoot(r, pp, distP, dt) {
    const ped = r.ped, w = this.wanted;
    // reaction delay after acquiring line of sight (drawn per engagement: officers don't all open
    // fire on the same frame)
    if (r.react <= 0) r.reactNeed = 0.8 + Math.random() * 0.7 + (w <= 3 ? 0.35 : 0) - w * 0.05;
    r.react += dt;
    if (r.react < (r.reactNeed || 1)) return;
    // ducked behind cover between peeks
    if (r.hidden) return;
    // only fire roughly facing the target
    const want = Math.atan2(pp.x - ped.position.x, pp.z - ped.position.z);
    if (Math.abs(wrapAngle(want - (ped.heading || 0))) > 0.5) return;
    r.fireT -= dt;
    const smg = ped.weapon === 'smg' || ped.weapon === 'rifle';
    if (r.burst > 0) {
      r.burstT -= dt;
      if (r.burstT > 0) return;
      r.burst--;
      r.burstT = smg ? 0.11 : 0.24 + Math.random() * 0.1;
      const h = ped.heading || 0, fx = Math.sin(h), fz = Math.cos(h), rx = Math.cos(h), rz = -Math.sin(h);
      _a.set(ped.position.x + fx * 0.5 - rx * 0.18, (ped.position.y || 0) + 1.42, ped.position.z + fz * 0.5 - rz * 0.18);
      this._fireAtPlayer(_a, {
        weapon: smg ? 'smg' : 'pistol', ignore: r.car?.v || null, first: r.burst === r.burstN - 1,
        mul: (r.inCover ? 0.85 : 1) * (r.speed > 2.5 ? 0.8 : 1),
      });
      if (ped.ai) ped.ai.recoil = 1;   // npcs pose kicks the arms back
      ped.lastShotT = this.t;
      if (r.own) r.recoil = 1;
    } else if (r.fireT <= 0) {
      r.burst = r.burstN = smg ? 3 + ((Math.random() * 3) | 0) : 2 + ((Math.random() * 3) | 0);
      r.burstT = 0;
      r.fireT = (smg ? 1.5 : 1.2) + Math.random() * 1.0 - w * 0.06;
    }
  }

  // ======================================================================= gunfire balance
  // chance that one police bullet aimed at the player connects
  _hitChance(dist, opts) {
    const w = this.wanted, P = this.G.player;
    const spd = this._playerSpeed();
    let p = HIT_BASE[w] || HIT_BASE[1];
    p *= clamp(1.2 - dist / 60, 0.18, 1.05);                   // ~1 up close, 0.7 at 30 m, 0.37 at 50 m
    p /= 1 + spd * (P?.vehicle ? 0.05 : 0.3);                  // aim-walk ×0.5, running ×0.36, sprinting ×0.3, car at 90 km/h ×0.45
    p *= 0.72 + 0.58 * this.settle;                            // aim settles on a stationary suspect (×0.72 → ×1.3)
    if (P?.vehicle) p *= 0.85;
    if (this._night() > 0.6) p *= 0.85;
    if (opts?.first) p *= 0.75;                                // the opening shot of a burst is a snap shot
    if (opts?.mul) p *= opts.mul;
    return clamp(p, 0.02, 0.85);
  }

  // Every police bullet aimed at the player comes through here: roll the hit, respect the DPS bucket,
  // then fire a real hitscan either at the body or deliberately past it (tracers whiz by, impacts on
  // the street / walls behind). Returns the hitscan result (or null).
  _fireAtPlayer(origin, opts = {}) {
    const G = this.G, P = G.player;
    const pp = this._playerPos();
    if (!pp || !P || P.alive === false || !G.combat?.hitscan) return null;
    const w = Math.max(1, this.wanted);
    const inCar = !!P.vehicle;
    const dx = pp.x - origin.x, dz = pp.z - origin.z;
    const dist = hyp(dx, dz, ((inCar ? P.vehicle.position.y : P.position?.y) || 0) - origin.y) || 1;
    const weapon = opts.weapon || 'pistol';
    let dmg = opts.damage ?? COP_DMG[w] * (weapon === 'smg' ? 0.8 : 1);
    const taken = inCar ? dmg * 0.3 : dmg;                    // what the player would actually lose
    let hit = Math.random() < this._hitChance(dist, opts);
    // 1-2★: the police want the suspect in cuffs, not dead: gunfire never takes them below 20 HP
    if (hit && w <= 2 && (P.health || 0) + (P.armor || 0) - taken < 20) hit = false;
    if (hit) {
      const cap = Math.max(MAX_DPS[w] * DPS_BURST, taken * 1.05);
      if (this.dmgBucket + taken > cap) { hit = false; this.debug.capped++; }
      else { this.dmgBucket += taken; this.debug.hits++; this.debug.dmg += taken; }
    }
    const baseY = (inCar ? P.vehicle.position.y : P.position?.y) || 0;
    let tx = pp.x, tz = pp.z, ty;
    if (hit) {
      ty = baseY + (inCar ? 0.8 + Math.random() * 0.4 : 0.85 + Math.random() * 0.5);
    } else {
      // pass to the side of / over the target: clear of the body (or the car) by a safe margin
      const d2 = hyp(dx, dz) || 1, px = -dz / d2, pz = dx / d2;
      const side = Math.random() < 0.5 ? -1 : 1;
      const off = (inCar ? 3.0 : 1.05) + Math.random() * (inCar ? 2.5 : 1.8);
      tx += px * side * off; tz += pz * side * off;
      ty = baseY + (Math.random() < 0.35 ? 2.3 + Math.random() * 1.2 : 0.2 + Math.random() * 1.6);
    }
    _b.set(tx - origin.x, ty - origin.y, tz - origin.z).normalize();
    this.debug.shots++;
    let res = null;
    try {
      res = G.combat.hitscan(origin, _b, opts.range || 120, dmg, 'police', {
        spread: hit ? 0.004 : 0.012, weapon, sound: opts.sound || weapon, ignore: opts.ignore || null,
      });
    } catch (e) { /* optional */ }
    // a "hit" stopped by cover (a car, a palm, a corner) doesn't count against the damage budget
    if (hit && !(res && (res.type === 'player' || (inCar && res.type === 'vehicle' && res.target === P.vehicle)))) {
      this.dmgBucket = Math.max(0, this.dmgBucket - taken); this.debug.hits--; this.debug.dmg -= taken; this.debug.blocked++;
    }
    return res;
  }

  // public: lets the npcs module route its (unadopted) officers' shots through the same balance
  fireAtPlayer(origin, opts) { return this._fireAtPlayer(origin, opts); }

  // ======================================================================= fallback cop mesh (when npcs has no spawnPed)
  _buildFallbackCopAssets() {
    const box = (w, h, d, y = 0) => { const g = new THREE.BoxGeometry(w, h, d); g.translate(0, y, 0); return g; };
    this._fb = {
      torso: box(0.46, 0.58, 0.26, 0.29),
      leg: box(0.17, 0.84, 0.19, -0.42),
      arm: box(0.13, 0.62, 0.14, -0.29),
      head: new THREE.SphereGeometry(0.135, 10, 8),
      cap: (() => { const g = new THREE.CylinderGeometry(0.145, 0.15, 0.09, 12); g.translate(0, 0.08, 0); return g; })(),
      brim: (() => { const g = new THREE.BoxGeometry(0.24, 0.02, 0.12); g.translate(0, 0.04, 0.14); return g; })(),
      belt: box(0.48, 0.07, 0.28, 0.02),
      badge: box(0.07, 0.08, 0.02, 0),
      gun: box(0.05, 0.08, 0.24, 0),
      navy: new THREE.MeshStandardMaterial({ color: '#1f2d4d', roughness: 0.75 }),
      navyDark: new THREE.MeshStandardMaterial({ color: '#141c30', roughness: 0.8 }),
      special: new THREE.MeshStandardMaterial({ color: '#16181c', roughness: 0.7 }),
      belt_m: new THREE.MeshStandardMaterial({ color: '#0d0d0f', roughness: 0.5 }),
      gold: new THREE.MeshStandardMaterial({ color: '#e7c35a', roughness: 0.3, metalness: 0.8 }),
      skins: ['#e9c4a3', '#c99674', '#a26b4a', '#7a4b30', '#5b3622'].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.7 })),
      gunM: new THREE.MeshStandardMaterial({ color: '#202124', roughness: 0.4, metalness: 0.6 }),
    };
  }

  _makeFallbackCop(x, z, special) {
    const F = this._fb, G = this.G;
    const root = new THREE.Group();
    root.name = 'cop';
    const body = special ? F.special : F.navy;
    const skin = F.skins[(Math.random() * F.skins.length) | 0];
    const mk = (geo, mat, px, py, pz, parent = root) => { const m = new THREE.Mesh(geo, mat); m.position.set(px, py, pz); m.castShadow = true; parent.add(m); return m; };
    const hips = new THREE.Group(); hips.position.y = 0.9; root.add(hips);
    const torso = mk(F.torso, body, 0, 0, 0, hips);
    mk(F.belt, F.belt_m, 0, 0, 0, hips);
    mk(F.badge, F.gold, -0.12, 0.42, 0.135, hips);
    const head = mk(F.head, skin, 0, 0.74, 0, hips);
    mk(F.cap, special ? F.belt_m : F.navyDark, 0, 0.06, 0, head);
    mk(F.brim, special ? F.belt_m : F.navyDark, 0, 0.06, 0, head);
    const legL = mk(F.leg, F.navyDark, -0.11, 0, 0, hips);
    const legR = mk(F.leg, F.navyDark, 0.11, 0, 0, hips);
    const armL = mk(F.arm, body, -0.31, 0.55, 0, hips);
    const armR = mk(F.arm, body, 0.31, 0.55, 0, hips);
    const gun = mk(F.gun, F.gunM, 0, -0.6, 0.08, armR);
    root.position.set(x, 0, z);
    G.scene?.add(root);
    const ped = {
      id: 90000 + this.debug.copsSpawned, object: root, position: root.position, heading: 0, health: 100, alive: true,
      state: 'idle', radius: 0.4, height: 1.8, kind: 'cop', own: true,
      parts: { hips, torso, head, legL, legR, armL, armR, gun },
    };
    const L = G.npcs?.list;
    if (Array.isArray(L)) L.push(ped);
    return ped;
  }

  _animFallback(r, dt) {
    const p = r.ped.parts;
    if (!p) return;
    const s = r.speed;
    r.animT += dt * (2 + s * 1.7);
    const sw = Math.sin(r.animT) * clamp(s / 6, 0, 1) * 0.9;
    p.legL.rotation.x = sw; p.legR.rotation.x = -sw;
    p.hips.position.y = 0.9 + Math.abs(Math.cos(r.animT)) * 0.05 * clamp(s / 5, 0, 1);
    const aim = r.ped.aiming;
    r.recoil = Math.max(0, (r.recoil || 0) - dt * 8);
    p.armR.rotation.x = aim ? -1.45 - r.recoil * 0.25 : -sw * 0.8;
    p.armL.rotation.x = aim ? -1.3 : sw * 0.8;
    p.armL.rotation.z = aim ? -0.35 : 0;
    p.torso.rotation.x = s > 4 ? 0.12 : 0;
  }

  // ======================================================================= helicopter
  _heliLogic(pp, dt) {
    const w = this.wanted, H = this.heli, air = this._airborne();
    if (air) this._airT = this.t;
    const up = w >= 4 || (w >= HELI_AIR_WANTED && this.t - (this._airT ?? -99) < 15);
    if (up && this._playing() && !H && !(this._indoors() && w < 4)) this._spawnHeli(pp);
    if (H && H.state === 'leave' && up && hyp(H.pos.x - pp.x, H.pos.z - pp.z) < 220) H.state = 'arrive';
    if (H && !up && H.state !== 'leave') H.state = 'leave';
  }

  _buildHeliMesh() {
    const g = new THREE.Group();
    g.name = 'police-heli';
    const navy = new THREE.MeshStandardMaterial({ color: '#1a2a4c', roughness: 0.45, metalness: 0.35 });
    const white = new THREE.MeshStandardMaterial({ color: '#eef1f5', roughness: 0.4, metalness: 0.2 });
    const dark = new THREE.MeshStandardMaterial({ color: '#16181c', roughness: 0.6, metalness: 0.4 });
    const glass = new THREE.MeshStandardMaterial({ color: '#0d1a26', roughness: 0.08, metalness: 0.9, transparent: true, opacity: 0.85 });
    const add = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1, parent = g) => {
      const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.scale.set(sx, sy, sz); m.castShadow = true; parent.add(m); return m;
    };
    const sph = new THREE.SphereGeometry(1, 18, 12);
    // fuselage (two-tone) + cockpit bubble
    add(sph, navy, 0, 0, 0, 0, 0, 0, 1.25, 1.05, 2.3);
    add(sph, white, 0, -0.32, 0.05, 0, 0, 0, 1.22, 0.62, 2.2);
    add(sph, glass, 0, 0.18, 1.35, 0, 0, 0, 0.95, 0.75, 1.15);
    // engine housing
    add(new THREE.BoxGeometry(1.0, 0.5, 1.8), dark, 0, 1.0, -0.3);
    // tail boom + fin + stabiliser
    const boom = new THREE.CylinderGeometry(0.22, 0.38, 4.6, 10); boom.rotateX(Math.PI / 2);
    add(boom, navy, 0, 0.35, -3.9);
    add(new THREE.BoxGeometry(0.12, 1.3, 0.8), navy, 0, 0.95, -6.0, -0.3, 0, 0);
    add(new THREE.BoxGeometry(1.6, 0.08, 0.5), white, 0, 0.4, -5.4);
    // skids
    const skid = new THREE.CylinderGeometry(0.06, 0.06, 3.4, 6); skid.rotateX(Math.PI / 2);
    const strut = new THREE.CylinderGeometry(0.05, 0.05, 0.7, 6);
    for (const s of [-1, 1]) {
      add(skid, dark, s * 0.95, -1.35, 0.1);
      add(strut, dark, s * 0.8, -1.05, 0.9, 0, 0, s * 0.35);
      add(strut, dark, s * 0.8, -1.05, -0.7, 0, 0, s * 0.35);
    }
    // side text decal "POLICÍA" (original livery)
    const c = document.createElement('canvas'); c.width = 256; c.height = 64;
    const ctx = c.getContext('2d');
    ctx.fillStyle = 'rgba(0,0,0,0)'; ctx.fillRect(0, 0, 256, 64);
    ctx.font = 'bold 40px Arial, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff'; ctx.fillText('POLICÍA', 128, 26);
    ctx.font = 'bold 16px Arial, sans-serif'; ctx.fillStyle = '#ffcf3d'; ctx.fillText('PUERTO PALMERA · GARZA 1', 128, 54);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    const decalM = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false });
    const pg = new THREE.PlaneGeometry(2.2, 0.55);
    add(pg, decalM, 1.27, 0.05, -0.2, 0, Math.PI / 2, 0);
    add(pg, decalM, -1.27, 0.05, -0.2, 0, -Math.PI / 2, 0);
    // main rotor: hub, 4 blades, motion-blur disc
    const rotor = new THREE.Group(); rotor.position.set(0, 1.45, -0.2); g.add(rotor);
    add(new THREE.CylinderGeometry(0.16, 0.2, 0.35, 8), dark, 0, -0.1, 0, 0, 0, 0, 1, 1, 1, rotor);
    const blade = new THREE.BoxGeometry(0.26, 0.04, 5.4); blade.translate(0, 0, 2.7);
    for (let i = 0; i < 4; i++) add(blade, dark, 0, 0, 0, 0, i * Math.PI / 2, 0, 1, 1, 1, rotor);
    const discM = new THREE.MeshBasicMaterial({ color: '#2a2d33', transparent: true, opacity: 0.18, depthWrite: false, side: THREE.DoubleSide });
    const disc = new THREE.Mesh(new THREE.CircleGeometry(5.4, 28), discM); disc.rotation.x = -Math.PI / 2; disc.position.y = 1.44; disc.position.z = -0.2; g.add(disc);
    // tail rotor
    const tail = new THREE.Group(); tail.position.set(0.2, 0.95, -6.1); g.add(tail);
    const tb = new THREE.BoxGeometry(0.03, 1.2, 0.12);
    add(tb, dark, 0, 0, 0, 0, 0, 0, 1, 1, 1, tail); add(tb, dark, 0, 0, 0, Math.PI / 2, 0, 0, 1, 1, 1, tail);
    // nav lights (flashing)
    const lg = new THREE.SphereGeometry(0.12, 6, 5);
    const red = new THREE.MeshBasicMaterial({ color: '#ff2040', toneMapped: false });
    const blue = new THREE.MeshBasicMaterial({ color: '#2a6bff', toneMapped: false });
    const strobe = new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false });
    const lr = add(lg, red, -1.2, -0.2, 0.6), lb = add(lg, blue, 1.2, -0.2, 0.6), ls = add(lg, strobe, 0, 1.4, -6.4);
    // searchlight housing
    add(new THREE.CylinderGeometry(0.2, 0.25, 0.3, 10), dark, 0, -1.0, 1.6);
    // light cone (fake volumetric) + ground spot
    const coneGeo = new THREE.ConeGeometry(1, 1, 24, 1, true); coneGeo.translate(0, -0.5, 0);
    const coneM = new THREE.MeshBasicMaterial({ color: '#fff3d0', transparent: true, opacity: 0.1, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
    const cone = new THREE.Mesh(coneGeo, coneM); cone.frustumCulled = false; cone.renderOrder = 5;
    const spotTex = (() => {
      const cc = document.createElement('canvas'); cc.width = cc.height = 128;
      const x = cc.getContext('2d');
      const gr = x.createRadialGradient(64, 64, 4, 64, 64, 64);
      gr.addColorStop(0, 'rgba(255,248,225,1)'); gr.addColorStop(0.55, 'rgba(255,240,200,0.55)'); gr.addColorStop(1, 'rgba(255,240,200,0)');
      x.fillStyle = gr; x.fillRect(0, 0, 128, 128);
      const t = new THREE.CanvasTexture(cc); t.colorSpace = THREE.SRGBColorSpace; return t;
    })();
    const spotM = new THREE.MeshBasicMaterial({ map: spotTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, opacity: 0.6 });
    const spotGeo = new THREE.PlaneGeometry(1, 1); spotGeo.rotateX(-Math.PI / 2);
    const spot = new THREE.Mesh(spotGeo, spotM); spot.renderOrder = 4; spot.frustumCulled = false;
    return { group: g, rotor, tail, disc, lr, lb, ls, cone, coneM, spot, spotM, red, blue, strobe };
  }

  _spawnHeli(pp) {
    const G = this.G;
    if (!G.scene) return;
    if (!this._heliMesh) this._heliMesh = this._buildHeliMesh();
    const M = this._heliMesh;
    const a = Math.random() * TAU;
    const H = this.heli = {
      state: 'arrive', mesh: M,
      pos: new THREE.Vector3(pp.x + Math.cos(a) * 260, Math.max(75, this._airborne() ? this._playerY() + 20 : 0), pp.z + Math.sin(a) * 260),
      vel: new THREE.Vector3(), heading: 0, pitch: 0, roll: 0, orbitA: a, spot: new THREE.Vector3(pp.x, 0, pp.z),
      sees: false, gunT: 3, voiceT: this.t + 4, rotorA: 0, sweepA: Math.random() * TAU, bornT: this.t,
    };
    H.heading = Math.atan2(pp.x - H.pos.x, pp.z - H.pos.z);
    G.scene.add(M.group); G.scene.add(M.cone); G.scene.add(M.spot);
    M.group.position.copy(H.pos); H.spot.y = 0;
    this.debug.heli++;
  }

  _updateHeli(dt, pp) {
    const H = this.heli;
    if (!H) return;
    const G = this.G, M = H.mesh;
    const playing = this._playing() || G.state?.phase === 'dead' || G.state?.phase === 'busted';
    if (!playing && G.state?.phase !== 'cutscene') { this._heliAudio(H, pp, 0); return; }
    // goal
    let gx, gz, gy = 52, maxV = 30, kv = 1.2, ky = 1.5, vy = 8;
    const py = this._indoors() ? 0 : this._playerY(), air = this._airborne() && H.state !== 'leave';
    if (py > 1.2) gy = py + 34;
    const knows = this.t - this.seenT < 3;
    if (H.state === 'leave') {
      const dx = H.pos.x - pp.x, dz = H.pos.z - pp.z, d = hyp(dx, dz) || 1;
      gx = H.pos.x + dx / d * 100; gz = H.pos.z + dz / d * 100; gy = 95; maxV = 34;
      if (d > 330) { this._removeHeli(); return; }
    } else {
      const fx = knows ? pp.x : this.lastKnown.x, fz = knows ? pp.z : this.lastKnown.z;
      if (H.state === 'arrive' && hyp(H.pos.x - fx, H.pos.z - fz) < 60) H.state = 'orbit';
      H.orbitA += dt * (H.state === 'orbit' ? 0.22 : 0);
      const R = H.state === 'orbit' ? 26 : 0;
      gx = fx + Math.cos(H.orbitA) * R; gz = fz + Math.sin(H.orbitA) * R;
      const pv = this._playerVel();
      if (knows && pv) { gx += pv.x * 1.2; gz += pv.z * 1.2; }
      if (air && (knows || H.blind > 0)) {
        // chase in the air: behind him and a little above, weaving, at his speed (a jet gets away)
        const sp0 = pv ? hyp(pv.x, pv.z) : 0;
        let ux, uz; if (sp0 > 6) { ux = pv.x / sp0; uz = pv.z / sp0; } else { const l = hyp(fx - H.pos.x, fz - H.pos.z) || 1; ux = (fx - H.pos.x) / l; uz = (fz - H.pos.z) / l; H.weave = (H.weave || 0) + dt * 0.25; const c = Math.cos(dt * 0.25), s0 = Math.sin(dt * 0.25), q = ux * c - uz * s0; uz = ux * s0 + uz * c; ux = q; }
        const side = Math.sin(this.t * 0.35) * 13;
        gx = fx - ux * AIR_BACK - uz * side + (pv ? pv.x * 0.55 : 0); gz = fz - uz * AIR_BACK + ux * side + (pv ? pv.z * 0.55 : 0);
        gy = Math.max(14, py + AIR_UP + Math.sin(this.t * 0.5) * 2 + (pv?.y || 0) * 0.5); if (H.blind > 5) { gy += Math.min(150, (H.blind - 5) * 14); gx = fx; gz = fz; } maxV = clamp(sp0 + 24, 36, AIR_TOP); kv = 2.4; ky = 2.6; vy = 16;
      }
    }
    // steer (critically damped toward goal)
    const ex = gx - H.pos.x, ey = gy - H.pos.y, ez = gz - H.pos.z;
    const el = hyp(ex, ez);
    const desV = Math.min(maxV, el * (air ? 0.9 : 0.6));
    const dvx = el > 0.01 ? ex / el * desV : 0, dvz = el > 0.01 ? ez / el * desV : 0;
    const pvA = air && knows ? this._playerVel() : null; // match his speed, close the rest of the gap
    let wx = dvx + (pvA ? pvA.x * 0.6 : 0), wz = dvz + (pvA ? pvA.z * 0.6 : 0); const wl = hyp(wx, wz); if (wl > maxV) { wx *= maxV / wl; wz *= maxV / wl; }
    H.vel.x = damp(H.vel.x, wx, kv, dt); H.vel.z = damp(H.vel.z, wz, kv, dt);
    // a tower or a hill in the way: climb over it, and never through it
    if ((this.frame & 3) === 0 && G.world?.raycast) {
      const vl = hyp(H.vel.x, H.vel.z); H.wall = 0;
      if (vl > 4) { _a.set(H.pos.x, H.pos.y - 1, H.pos.z); _d.set(H.vel.x / vl, 0, H.vel.z / vl); const L = Math.max(26, vl * 2.4), h = G.world.raycast(_a, _d, L); if (h) { H.wall = clamp(1.4 - h.dist / L, 0.3, 1.2); H.nx = h.normal.x; H.nz = h.normal.z; } }
    }
    H.blind = air && !H.sees ? (H.blind || 0) + dt : Math.max(0, (H.blind || 0) - dt * 3); const round = air && H.blind < 5; // lost among the towers: go over them and look from above
    H.wallT = H.wall ? (H.wallT || 0) + dt : Math.max(0, (H.wallT || 0) - dt * 0.5);
    if (H.wall && round && H.wallT < 7 && (H.nx || H.nz)) { // chasing: round the corner rather than over the roof, always the same way round
      if (!(H.sideT > this.t)) H.side = (-H.nz * ex + H.nx * ez) >= 0 ? 1 : -1;
      H.sideT = this.t + 5; const a = 34 * H.wall * dt; H.vel.x += -H.nz * H.side * a; H.vel.z += H.nx * H.side * a;
      const n = H.vel.x * H.nx + H.vel.z * H.nz; if (n < 0) { const k = 1 - Math.exp(-2.6 * H.wall * dt); H.vel.x -= n * k * H.nx; H.vel.z -= n * k * H.nz; }
    }
    H.vel.y = damp(H.vel.y, H.wall && !(round && H.wallT < 7) ? 9 + 14 * H.wall : clamp(ey * 0.8, -vy * 0.8, vy), ky, dt);
    if (H.wall && !round) { const k = Math.exp(-H.wall * 1.8 * dt); H.vel.x *= k; H.vel.z *= k; }
    H.pos.addScaledVector(H.vel, dt);
    if (G.world?.collideCircle && H.pos.y < 260) { const c = G.world.collideCircle(H.pos.x, H.pos.z, 3.2, H.pos.y - 1.6, H.pos.y + 2, true); if (c.hit) { H.pos.x = c.x; H.pos.z = c.z; const n = H.vel.x * c.nx + H.vel.z * c.nz; if (n < 0) { H.vel.x -= n * c.nx; H.vel.z -= n * c.nz; } } }
    // keep above tall buildings around
    const W = G.world;
    if (W?.raycast && !air && (this.frame & 7) === 0) {
      _a.set(H.pos.x, H.pos.y + 30, H.pos.z);
      const hit = W.raycast(_a, _down, 80);
      if (hit && hit.point.y > H.pos.y - 14) H.pos.y = damp(H.pos.y, hit.point.y + 16, 6, dt * 8);
    }
    const sp = hyp(H.vel.x, H.vel.z);
    // heading: face travel when fast, face the target when hovering
    const faceX = (H.state === 'leave' || sp > 12) ? H.vel.x : (H.spot.x - H.pos.x);
    const faceZ = (H.state === 'leave' || sp > 12) ? H.vel.z : (H.spot.z - H.pos.z);
    const wantH = Math.atan2(faceX, faceZ);
    const prevH = H.heading;
    H.heading = dampAngle(H.heading, wantH, 1.4, dt);
    const yawRate = wrapAngle(H.heading - prevH) / dt;
    // pitch forward with speed along heading, roll into turns
    const fwd = H.vel.x * Math.sin(H.heading) + H.vel.z * Math.cos(H.heading);
    const lat = H.vel.x * Math.cos(H.heading) - H.vel.z * Math.sin(H.heading);
    H.pitch = damp(H.pitch, clamp(fwd / 30, -0.4, 0.4) * 0.35, 2, dt);
    H.roll = damp(H.roll, clamp(-lat / 30 + yawRate * 0.15, -0.4, 0.4), 2, dt);
    const g = M.group;
    g.position.copy(H.pos);
    g.position.y += Math.sin(this.t * 1.3) * 0.25;
    g.rotation.order = 'YXZ';
    g.rotation.set(H.pitch, H.heading, H.roll);
    H.rotorA += dt * 38;
    M.rotor.rotation.y = H.rotorA;
    M.tail.rotation.x = H.rotorA * 1.7;
    // nav lights
    const ph = (this.t * 2.2) % 1;
    M.lr.visible = ph < 0.5; M.lb.visible = ph >= 0.5;
    M.ls.visible = (this.t * 1.1) % 1 < 0.08;
    // searchlight: tracks the player when seen, otherwise sweeps the search area
    const night = this._night();
    if (H.state !== 'leave') {
      let sx, sz;
      if (H.sees || (knows && this.t - this.seenT < 1)) { sx = pp.x; sz = pp.z; }
      else {
        H.sweepA += dt * 0.6;
        const rr = Math.min(this.searchRadius * 0.45, 60);
        sx = this.lastKnown.x + Math.cos(H.sweepA) * rr; sz = this.lastKnown.z + Math.sin(H.sweepA * 1.37) * rr;
      }
      const k = H.sees ? 4 : 1.4;
      H.spot.x = damp(H.spot.x, sx, air ? 9 : k, dt); H.spot.z = damp(H.spot.z, sz, air ? 9 : k, dt); H.spot.y = damp(H.spot.y, H.sees || air ? py : 0, air ? 9 : 3, dt);
    }
    // cone transform from the belly light to the ground spot
    const lx = H.pos.x + Math.sin(H.heading) * 1.6, lz = H.pos.z + Math.cos(H.heading) * 1.6, ly = g.position.y - 1.1;
    _d.set(H.spot.x - lx, H.spot.y + (air ? 0.8 : 0.05) - ly, H.spot.z - lz);
    const L = _d.length();
    _d.multiplyScalar(1 / L);
    _q.setFromUnitVectors(_down, _d);
    const rad = air ? 2.6 : 6.5;
    M.cone.position.set(lx, ly, lz);
    M.cone.quaternion.copy(_q);
    M.cone.scale.set(rad, L, rad);
    const lightOn = H.state !== 'leave';
    // fade the beam when the camera stands inside it (avoids a white wash over the screen)
    const cam = G.camera;
    const camIn = cam ? clamp(hyp(cam.position.x - H.spot.x, cam.position.z - H.spot.z) / 14, 0.25, 1) : 1;
    M.coneM.opacity = lightOn ? lerp(0.022, 0.1, night) * camIn : 0;
    M.cone.visible = lightOn && M.coneM.opacity > 0.01;
    M.spot.position.set(H.spot.x, H.spot.y + 0.08, H.spot.z);
    M.spot.scale.set(rad * 2.4, 1, rad * 2.4);
    M.spotM.opacity = lightOn ? lerp(0.12, 0.75, night) : 0;
    M.spot.visible = lightOn && !air;
    // loudspeaker
    if (air && H.sees && this._playing() && this.t > H.voiceT && H.pos.distanceTo(pp) < 130) { H.voiceT = this.t + 9 + Math.random() * 6; G.hud?.subtitle?.('Garza Uno', SHOUT_AIR[(Math.random() * SHOUT_AIR.length) | 0], 2600); }
    // marksman at 5★ (from 4★ against an aircraft)
    if ((this.wanted >= 5 || air && this.wanted >= 4) && H.sees && this._playing() && (H.state === 'orbit' || air)) {
      H.gunT -= dt;
      if (H.gunT <= 0) {
        H.gunT = 2.4 + Math.random() * 1.8;
        _a.set(H.pos.x, H.pos.y - 1.2, H.pos.z);
        this._fireAtPlayer(_a, { weapon: 'rifle', sound: 'rifle', range: 190, damage: 9, mul: air ? 0.55 : 0.8 });
      }
    }
    // rotor wash shake when it flies low overhead
    const dh = hyp(H.pos.x - pp.x, H.pos.z - pp.z);
    const vol = clamp(1 - hyp(dh, H.pos.y - py) / 260, 0, 1) * (this._indoors() ? 0.15 : 1);
    if (dh < 30 && !air && !this._indoors() && (this.frame % 20) === 0) G.cameraRig?.shake?.(0.04, 0.3);
    this._heliAudio(H, pp, vol * vol);
  }

  _removeHeli() {
    const H = this.heli;
    if (!H) return;
    const M = H.mesh;
    M.group.parent?.remove(M.group); M.cone.parent?.remove(M.cone); M.spot.parent?.remove(M.spot);
    this._heliAudio(H, null, 0);
    this.heli = null;
  }

  // rotor sound, synthesised on the shared AudioContext when the audio module exposes one
  _heliAudio(H, pp, vol) {
    const A = this.G.audio;
    const ctx = A?.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const out = A.sfxBus || A.master;
    if (!out) return;
    if (!this._rotorSnd) {
      if (vol <= 0) return;
      try {
        const len = ctx.sampleRate * 2;
        const buf = ctx.createBuffer(1, len, ctx.sampleRate);
        const d = buf.getChannelData(0);
        let b = 0;
        for (let i = 0; i < len; i++) { b = b * 0.97 + (Math.random() * 2 - 1) * 0.03; d[i] = b * 6; }
        const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
        const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 420; lp.Q.value = 0.8;
        const am = ctx.createGain(); am.gain.value = 0.55;
        const lfo = ctx.createOscillator(); lfo.type = 'sawtooth'; lfo.frequency.value = 13;
        const lfoG = ctx.createGain(); lfoG.gain.value = 0.45;
        lfo.connect(lfoG); lfoG.connect(am.gain);
        const thump = ctx.createOscillator(); thump.type = 'sine'; thump.frequency.value = 52;
        const thG = ctx.createGain(); thG.gain.value = 0.25;
        thump.connect(thG); thG.connect(am);
        const g = ctx.createGain(); g.gain.value = 0;
        const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
        src.connect(lp); lp.connect(am); am.connect(g);
        if (pan) { g.connect(pan); pan.connect(out); } else g.connect(out);
        src.start(); lfo.start(); thump.start();
        this._rotorSnd = { src, lfo, thump, g, pan, lp };
      } catch (e) { this._rotorSnd = null; return; }
    }
    const S = this._rotorSnd;
    const t = ctx.currentTime;
    S.g.gain.setTargetAtTime(vol * 0.55, t, 0.3);
    if (pp && H && S.pan) {
      const cam = this.G.camera;
      const yaw = this.G.cameraRig?.yaw;
      if (cam && typeof yaw === 'number') {
        const dx = H.pos.x - cam.position.x, dz = H.pos.z - cam.position.z, d = hyp(dx, dz) || 1;
        // camera right vector for a yaw-based rig (forward = (sin yaw, cos yaw) looking away)
        const rx = -Math.cos(yaw), rz = Math.sin(yaw);
        S.pan.pan.setTargetAtTime(clamp((dx * rx + dz * rz) / d, -0.85, 0.85), t, 0.2);
      }
    }
    if (H) S.lfo.frequency.setTargetAtTime(12 + clamp(hyp(H.vel.x, H.vel.z) / 30, 0, 1) * 3, t, 0.5);
    if (vol <= 0 && !this.heli) {
      // fully stop after fade-out
      const s = S; this._rotorSnd = null;
      setTimeout(() => { try { s.src.stop(); s.lfo.stop(); s.thump.stop(); s.g.disconnect(); } catch (e) { /* ignore */ } }, 1500);
    }
  }

  // ======================================================================= radar units
  _buildUnits() {
    const U = this.units, pool = this._unitPool;
    let n = 0;
    const put = (x, z, kind) => {
      let u = pool[n];
      if (!u) { u = pool[n] = { x: 0, z: 0, kind: 'car', type: 'car' }; }
      u.x = x; u.z = z; u.kind = kind; u.type = kind;
      U[n] = u; n++;
    };
    for (const c of this.cars) if (!c.v.removed) put(c.v.position.x, c.v.position.z, 'car');
    for (const rb of this.roadblocks) for (const v of rb.cars) if (!v.removed) put(v.position.x, v.position.z, 'car');
    for (const r of this.cops) if (r.ped.alive !== false) put(r.ped.position.x, r.ped.position.z, 'foot');
    if (this.heli && this.heli.state !== 'leave') put(this.heli.pos.x, this.heli.pos.z, 'heli');
    U.length = n;
  }
}
