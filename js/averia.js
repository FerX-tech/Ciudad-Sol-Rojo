// SOL ROJO: engines that take bullets. A round that crosses the engine bay wears the engine (v.eng, 100 = sound, undefined = never hit):
//   < 78 steam from a holed radiator · < 50 it misses and smokes · < 25 black smoke, hardly pulls · 0 it seizes and burns; the fire eats the car.
//   hit(v, point, dir, amount, shooter) · k(v) share of the power left · broken(v) · heal(v). On foot, G by the fire puts it out;
//   with the bonnet open Daniel bodges a dead engine back to a limp. A workshop (vehicles.repair) makes it new.
import * as THREE from 'three';
import { clamp, lerp } from './util.js';

const REACH = 2.6, BURN = 17, LIMP = 24, rnd = (a = 1) => (Math.random() - 0.5) * a;
const _o = new THREE.Vector3(), _d = new THREE.Vector3(), _p = new THREE.Vector3();

export class Averia {
  constructor(G) { this.G = G; this.list = []; this.t = 0; this._ray = new THREE.Raycaster(); this._out = null; }
  init() {
    this.holeG = new THREE.CircleGeometry(0.022, 10); this.rimG = new THREE.RingGeometry(0.02, 0.04, 9);
    this.holeM = new THREE.MeshBasicMaterial({ color: '#050505', polygonOffset: true, polygonOffsetFactor: -2, side: THREE.DoubleSide }); this.rimM = new THREE.MeshStandardMaterial({ color: '#c9ccd0', metalness: 0.8, roughness: 0.35, polygonOffset: true, polygonOffsetFactor: -2, side: THREE.DoubleSide });
  }
  serialize() { return {}; }
  // the extinguisher he holds while G is down
  _tool(on, x, y, z, a) {
    let g = this.ext; if (!on) { if (g) g.visible = false; return; }
    if (!g) { g = this.ext = new THREE.Group(); const M = (c, r = 0.4) => new THREE.MeshStandardMaterial({ color: c, roughness: r }), add = (G2, m, py, pz = 0, rx = 0) => { const o = new THREE.Mesh(G2, m); o.position.set(0, py, pz); o.rotation.x = rx; o.castShadow = true; g.add(o); }, red = M('#d2261e'), dark = M('#17191b', 0.7); add(new THREE.CylinderGeometry(0.075, 0.075, 0.36, 14), red, 0); add(new THREE.SphereGeometry(0.075, 14, 7, 0, 6.3, 0, 1.57), red, 0.18); add(new THREE.CylinderGeometry(0.022, 0.022, 0.07, 8), dark, 0.28); add(new THREE.BoxGeometry(0.03, 0.02, 0.15), dark, 0.32, 0.03); add(new THREE.CylinderGeometry(0.014, 0.028, 0.2, 9), dark, 0.29, 0.16, Math.PI / 2); add(new THREE.BoxGeometry(0.1, 0.12, 0.004), M('#f4ead6'), 0.02, 0.076); this.G.scene.add(g); }
    g.visible = true; g.position.set(x, y, z); g.rotation.y = a;
  }
  deserialize() { for (const v of this.list) this._quiet(v); this.list.length = 0; this._out = null; }

  // ------------------------------------------------------------------ where the engine is
  _bay(v) { const b = v.meta?.bay?.pos, e = v.meta?.engine; return { z: b ? b[2] : e?.z ?? v.length * 0.33, top: Math.max(0.75, e?.y ?? 0.9) + 0.12 }; }
  _at(v, out = _p) { const b = this._bay(v), s = Math.sin(v.heading), c = Math.cos(v.heading); return out.set(v.position.x + s * b.z, v.position.y + b.top - 0.1, v.position.z + c * b.z); }
  /** Does a round that enters the car at p and flies along d cross the engine? */
  _crosses(v, p, d) {
    const b = this._bay(v), s = Math.sin(v.heading), c = Math.cos(v.heading), x = p.x - v.position.x, z = p.z - v.position.z;
    const o = [x * c - z * s, p.y - v.position.y, x * s + z * c], r = [d.x * c - d.z * s, d.y, d.x * s + d.z * c], hw = Math.min(0.62, v.width * 0.36), lo = [-hw, 0.22, b.z - 0.62], hi = [hw, b.top, b.z + 0.62];
    let t0 = -0.05, t1 = REACH;
    for (let k = 0; k < 3; k++) { if (Math.abs(r[k]) < 1e-6) { if (o[k] < lo[k] || o[k] > hi[k]) return false; continue; } let a = (lo[k] - o[k]) / r[k], e = (hi[k] - o[k]) / r[k]; if (a > e) [a, e] = [e, a]; t0 = Math.max(t0, a); t1 = Math.min(t1, e); if (t0 > t1) return false; }
    return true;
  }

  // ------------------------------------------------------------------ damage
  hit(v, p, d, amount, shooter) {
    if (!v || v.ext || v.exploded || v.sinking || v.removed || v.meta?.hitch || !v.meta?.engine || !this._crosses(v, p, d)) return false;
    const G = this.G, mine = shooter === 'player', own = v.driver === 'player', was = v.eng ?? 100;
    // a car that a running job needs never dies of it, unless it is his own and he is the one shooting
    const floor = G.missions?.run && (v.missionLock || v.persistent) && !(v.homeCar && mine) ? 14 : 0;
    v.eng = Math.max(Math.min(floor, was), was - amount * (mine ? 0.4 : own ? 0.13 : 0.22)); if (mine) v.engBy = 'player';
    if (!this.list.includes(v)) this.list.push(v); v.sleep = false; v._holesN = Math.min(14, (v._holesN || 0) + 1);
    if (v.distP < 60) { G.vehicles._sparks?.(p.x, p.y, p.z, 5); if (Math.random() < 0.6) G.audio?.play?.('clunk', { position: p, volume: 0.5, pitch: 1.3 + Math.random() * 0.6 }); }
    if (own) { if (was >= 78 && v.eng < 78) this._say('Le han dado al radiador: el motor pierde agua'); else if (was >= 50 && v.eng < 50) this._say('El motor falla. No va a aguantar mucho más'); else if (was >= 25 && v.eng < 25) this._say('El motor está en las últimas'); }
    if (was > 0 && v.eng <= 0) this._seize(v, own);
    return true;
  }
  _say(t, ms = 3600) { this.G.hud?.notify?.(t, ms); }
  _seize(v, own) {
    const G = this.G; v.burnT = 0; v.engineOn = false; v.stallT = 0; const p = this._at(v).clone();
    G.audio?.play?.('clunk', { position: p, volume: 1, pitch: 0.55 }); G.vehicles._sparks?.(p.x, p.y, p.z, 16);
    for (let i = 0; i < 14; i++) G.vehicles._flameP(p.x + rnd(0.8), p.y, p.z + rnd(0.8), rnd(1.6), 2 + Math.random() * 2.2, rnd(1.6), 0.5 + Math.random() * 0.4, 0.9, 0.35);
    G.audio?.loop?.('motor' + v.id, 'fire', { x: p.x, y: p.y, z: p.z, level: 0.9 }); G.events?.emit?.('engine:broken', { v });
    if (own) this._say('¡Motor roto y en llamas! Sal del coche (F)', 4200);
    if ((v.driver === 'ai' || v.driver === 'police') && !v.bailed) { v.bailed = true; const w = G.vehicles._doorWorld(v), d = v.driver; v.driver = null; try { G.npcs?.eject?.(w.x, w.z, v, d); } catch (e) { /* nobody inside */ } }
  }
  burning(v) { return !!v && v.burnT !== undefined && v.burnT >= 0; }
  broken(v) { return !!v && v.eng !== undefined && v.eng <= 0; }
  k(v) { const e = v.eng; if (e === undefined) return 1; if (e <= 0 || v.cutT > 0) return 0; return e < 25 ? 0.38 : e < 50 ? 0.62 : e < 78 ? 0.86 : 1; }
  _quiet(v) { if (this.burning(v)) this.G.audio?.endLoop?.('motor' + v.id, 0.8); v.burnT = undefined; v.cutT = 0; }
  heal(v) { if (!v) return; this._quiet(v); v.eng = undefined; v._holesN = 0; v.engBy = null; const i = this.list.indexOf(v); if (i >= 0) this.list.splice(i, 1); if (v._bay?.holes) { v._bay.root.remove(v._bay.holes); v._bay.holes = null; } }

  // ------------------------------------------------------------------ every frame
  update(dt) {
    if (!(dt > 0)) return; this.t += dt; const G = this.G, V = G.vehicles;
    if ((this._scan = (this._scan || 0) - dt) <= 0) { this._scan = 1; for (const v of V.list) if (v.eng !== undefined && !this.list.includes(v)) this.list.push(v); } // cars that come back from a save
    for (let i = this.list.length - 1; i >= 0; i--) {
      const v = this.list[i]; if (v.removed || v.exploded || v.eng === undefined) { this._quiet(v); this.list.splice(i, 1); continue; } if (v.sinking) { this._quiet(v); continue; }
      const e = v.eng, near = v.distP < 170, p = this._at(v), vx = v.velocity.x * 0.3, vz = v.velocity.z * 0.3, run = V.engineRunning(v);
      if (v.cutT > 0) v.cutT -= dt; else if (e > 0 && e < 50 && run && v.throttle > 0.1 && Math.random() < dt * lerp(2.6, 0.7, e / 50)) { v.cutT = 0.08 + Math.random() * 0.22; if (v.distP < 50) { V._sparks?.(p.x, p.y, p.z, 2); if (Math.random() < 0.5) G.audio?.play?.('clunk', { position: p, volume: 0.3, pitch: 1.7 }); } }
      if (near && (e < 78 && run || e < 50 || this.burning(v))) {
        v._engS = (v._engS || 0) + dt * (this.burning(v) ? 16 : e < 50 ? lerp(30, 14, e / 50) : 7);
        while (v._engS > 1) { v._engS--; const g = e >= 50 ? 0.9 : lerp(0.05, 0.3, clamp(e / 50, 0, 1)), a = e >= 50 ? 0.36 : 0.86, big = (1 - e / 100) * (e < 50 ? 1.25 : 1); V.smoke.spawn(p.x + rnd(0.6), p.y, p.z + rnd(0.6), vx + rnd(0.6), 1.5 + Math.random() * 1.2, vz + rnd(0.6), 1.2 + big * 1.6, 0.4, 1.6 + big * 2.2, g, g, g, a, g * 0.85, g * 0.85, g * 0.86, -0.8, 0.7); }
      }
      if (this.burning(v)) this._burn(v, dt, p, near, vx, vz);
      if (v._bay?.engine && (v._bay.holesN || 0) < v._holesN) this._hole(v);
    }
    this._hands(dt);
  }
  _burn(v, dt, p, near, vx, vz) {
    const G = this.G, V = G.vehicles; v.burnT += dt; const k = clamp(v.burnT / 9, 0, 1);
    if (near) { v._engF = (v._engF || 0) + dt * lerp(16, 46, k); while (v._engF > 1) { v._engF--; const w = 0.5 + k * 0.7, x = p.x + rnd(w), z = p.z + rnd(w); V._flameP(x, p.y - 0.12 + Math.random() * 0.1, z, vx + rnd(0.5), 1.4 + Math.random() * (1.2 + k), vz + rnd(0.5), 0.4 + Math.random() * 0.4, 0.55 + k * 0.45, 0.25); if (Math.random() < 0.07) V._ember(x, p.y + 0.3, z); } }
    const fire = G.audio?._loops?.get?.('motor' + v.id); if (fire && fire.x !== undefined) { fire.x = p.x; fire.y = p.y; fire.z = p.z; }
    if (v.fuse < 0 && !(this._out?.v === v)) V.damage(v, 1000 * dt / BURN, v.engBy === 'player' ? 'player' : null); // the fire works its way to the tank
  }
  // a hole on whatever the round met: found by looking straight down on the engine, one per frame
  _hole(v) {
    const B = v._bay, g = B.engine; B.holesN = (B.holesN || 0) + 1; if (!B.holes) { B.holes = new THREE.Group(); B.root.add(B.holes); }
    B.root.updateMatrixWorld(true); const c = _o.setFromMatrixPosition(g.matrixWorld).clone(); this._ray.set(_o.set(c.x + rnd(0.34), c.y + 1.4, c.z + rnd(0.4)), _d.set(0, -1, 0)); this._ray.far = 2.2;
    const h = this._ray.intersectObject(g, true).find((q) => q.face && q.object.visible); if (!h) return;
    const m = new THREE.Group(); m.add(new THREE.Mesh(this.holeG, this.holeM), new THREE.Mesh(this.rimG, this.rimM)); const n = h.face.normal.clone().transformDirection(h.object.matrixWorld); if (n.y < 0) n.negate();
    m.position.copy(h.point).addScaledVector(n, 0.004); m.lookAt(_d.copy(m.position).add(n)); m.updateMatrix(); const inv = B.root.matrixWorld.clone().invert(); m.matrix.premultiply(inv); m.matrix.decompose(m.position, m.quaternion, m.scale); B.holes.add(m);
  }

  // ------------------------------------------------------------------ what he can do about it with his hands
  _hands(dt) {
    this._tool(false); const G = this.G, P = G.player, I = G.input; if (!P || P.vehicle || P.alive === false || G.world?.space || P.holding || G.state.phase !== 'playing') { this._out = null; return; }
    let v = null, bd = 3.1; for (const q of this.list) if (this.broken(q)) { const p = this._at(q), d = Math.hypot(p.x - P.position.x, p.z - P.position.z); if (d < bd && Math.abs(q.position.y - P.position.y) < 2) { bd = d; v = q; } }
    if (!v) { this._out = null; return; }
    if (this.burning(v)) {
      if (v.fuse >= 0) { this._out = null; return; } if (G.hud) { G.hud._ctxT = 0.3; G.hud.prompt?.('G', 'Mantén: apagar el fuego con el extintor'); }
      if (!I?.held?.('interact') && !I?.down?.('KeyG')) { this._out = null; return; }
      I.consume?.('interact'); const o = this._out?.v === v ? this._out : (this._out = { v, t: 0, a: 0 }); o.t += dt; o.a += dt * 60; const p = this._at(v), h = P.position, an = Math.atan2(p.x - h.x, p.z - h.z); P.heading = an; this._tool(true, h.x + Math.sin(an) * 0.34 - Math.cos(an) * 0.12, h.y + 0.92, h.z + Math.cos(an) * 0.34 + Math.sin(an) * 0.12, an);
      if (this.t - (this._hs || 0) > 0.25) { this._hs = this.t; G.audio?.play?.('hiss', { position: h, volume: 0.6 }); }
      while (o.a > 1) { o.a--; const dx = p.x - h.x, dz = p.z - h.z, L = Math.hypot(dx, dz) || 1; G.vehicles.smoke.spawn(h.x + dx / L * 0.45, h.y + 1.05, h.z + dz / L * 0.45, dx * 2.4 + rnd(1.2), 0.5 + rnd(0.8), dz * 2.4 + rnd(1.2), 0.5 + Math.random() * 0.3, 0.12, 1.1, 0.95, 0.96, 0.97, 0.75, 0.92, 0.94, 0.95, 0.4, 1.2); }
      v.burnT = Math.max(0, v.burnT - dt * 4); if (o.t > 2.6) { this._quiet(v); this._out = null; if (v.health < 220) v.health = 220; this._say('Fuego apagado. El motor está muerto: abre el capó o llévalo a un taller', 5200); G.events?.emit?.('engine:out', { v }); }
      return;
    }
    this._out = null;
    if (v.hood > 0.9) { if (this._fix?.v !== v) { this._fix = { v, t: 0 }; this._say('A ver si le saco una última carrera…', 3000); } const f = this._fix, a = Math.floor(f.t / 0.9); f.t += dt; if (Math.floor(f.t / 0.9) !== a) G.audio?.play?.('clunk', { position: v.position, volume: 0.4, pitch: 1.4 });
      if (f.t > 6.5) { v.eng = LIMP; v.health = Math.max(v.health, 360); this._fix = null; this._say('Arranca. Cinta, alambre y fe: llévalo a un taller sin correr', 4800); G.events?.emit?.('engine:bodge', { v }); } } else this._fix = null;
  }
}
