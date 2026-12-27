// SOL ROJO: petrol stations. Stop beside a pump and press G, from the seat or on foot: a hose joins pump and car, the display counts litres and
// money, and it stops when full, when the money ends or with another G. Drive off with the hose in and it tears. Pumps can be shot: they blow up.
//   start(v, pump) · stop() · on (session or null) · hitPump(point, amount, shooter)
import * as THREE from 'three';
import { clamp } from './util.js';

const hyp = Math.hypot, PRICE = { gasolina: 1.45, diesel: 1.3, electrico: 0.35 }, NAME = { gasolina: 'Gasolina 95', diesel: 'Diésel', electrico: 'Carga rápida' }, RATE = 7.5, rnd = (a = 1) => (Math.random() - 0.5) * a;
const CSS = `.sg{position:fixed;right:max(2.2vw,14px);top:30%;width:212px;z-index:22;padding:12px 14px 11px;background:#f4ead6;color:#1d2a30;border-radius:7px;border-bottom:7px solid #e4452f;box-shadow:0 10px 26px rgba(0,0,0,.4);font:600 12px/1.25 system-ui,sans-serif;pointer-events:none;opacity:0;transform:translateX(16px);transition:opacity .2s,transform .2s}
.sg.on{opacity:1;transform:none}.sg b{display:block;font-size:14px;margin-bottom:7px}.sg .r{display:flex;align-items:baseline;justify-content:space-between;background:#15201d;color:#ffd77a;border-radius:4px;padding:4px 9px;margin-top:4px;font:700 25px/1.1 ui-monospace,Menlo,Consolas,monospace;font-variant-numeric:tabular-nums}.sg .r i{font:600 11px system-ui,sans-serif;color:#b9c7b8}
.sg .t{height:9px;margin:9px 0 6px;border-radius:5px;background:#cfc3aa;overflow:hidden}.sg .t i{display:block;height:100%;background:#e9a13a;width:0}.sg .f{display:flex;justify-content:space-between;gap:8px}.sg .m{margin-top:5px;color:#5a5140}@media (max-width:760px),(max-height:430px){.sg{width:164px;top:20%;padding:8px 10px;font-size:11px}.sg .r{font-size:18px}.sg .m{display:none}}`;

export class Surtidor {
  constructor(G) { this.G = G; this.on = null; this.fires = []; this.last = null; this.t = 0; }
  init() {
    const G = this.G; this.pumps = G.world.pumps || []; const s = document.createElement('style'); s.textContent = CSS; document.head.append(s);
    this.el = document.createElement('div'); this.el.className = 'sg'; this.el.innerHTML = '<b></b><div class="r"><span class="l">0,00</span><i>litros</i></div><div class="r"><span class="d">0,00</span><i>dólares</i></div><div class="t"><i></i></div><div class="f"><span class="q"></span><span class="p"></span></div><div class="m"></div>'; document.body.append(this.el);
    this.hoseM = new THREE.MeshStandardMaterial({ color: '#16181a', roughness: 0.65 }); this.gunM = new THREE.MeshStandardMaterial({ color: '#c8402a', roughness: 0.5 }); this.steelM = new THREE.MeshStandardMaterial({ color: '#b9bdc0', metalness: 0.8, roughness: 0.3 }); this.coalM = new THREE.MeshStandardMaterial({ color: '#141210', roughness: 1 });
    G.events.on('vehicle:exploded', ({ position: p }) => { if (p) for (const q of this.pumps) if (!q.dead && hyp(q.x - p.x, q.z - p.z) < 5) this._hurt(q, 60, 'player'); });
    G.events.on('phase', () => { if (G.state.phase !== 'playing') this.stop(true); });
  }
  serialize() { return {}; }
  deserialize() { this.stop(true); for (const f of this.fires) this._restore(f); this.fires.length = 0; }
  spec(v) { const p = this.G.tuning?.power?.(v), S = this.G.tuning?.stats?.(v), kind = p?.electric ? 'electrico' : p?.e?.fuel || S?.fuel || (['truck', 'van', 'taxi', 'albatros', 'tortuga'].includes(v.type) ? 'diesel' : 'gasolina'); return { kind: PRICE[kind] ? kind : 'gasolina', tank: S?.tank || p?.tank || v.tank || 55 }; }

  // ------------------------------------------------------------------ who could fill what
  _near() {
    const P = this.G.player, v = P.vehicle; let best = null, bd = 1e9; if (P.passenger) return null;
    if (v) { if (v.ext || v.meta?.hitch || Math.abs(v.speed) > 1) return null; for (const p of this.pumps) { const d = hyp(p.x - v.position.x, p.z - v.position.z); if (!p.dead && d < 3 + v.length * 0.5 && d < bd) { bd = d; best = p; } } return best && { v, p: best }; }
    if (P.holding || P.alive === false || this.G.world?.space) return null; for (const p of this.pumps) { const d = hyp(p.x - P.position.x, p.z - P.position.z); if (!p.dead && d < 2.6 && d < bd) { bd = d; best = p; } } if (!best) return null;
    let c = null, cd = 1e9; for (const q of this.G.vehicles.list) { if (q.ext || q.exploded || q.removed || q.meta?.hitch || q.driver || Math.abs(q.speed) > 0.5) continue; const d = hyp(best.x - q.position.x, best.z - q.position.z); if (d < 3 + q.length * 0.5 && d < cd) { cd = d; c = q; } } return { v: c, p: best };
  }
  update(dt) {
    if (!(dt > 0)) return; this.t += dt; const G = this.G, L = G.vida; if (!L || !G.player) return; this._fires(dt);
    if (G.state.phase !== 'playing') return; if (this.on) { this._fill(dt); return; } if (this.wait > 0) { this.wait -= dt; return; }
    const n = this._near(); L._pump = n?.v ? n.p : null; if (!n) { this.last = null; return; }
    const I = G.input, first = this.last !== n.p; this.last = n.p;
    if (!n.v) { if (first) G.hud?.help?.('Deja el coche al lado del surtidor para llenarlo', 3400); return; }
    const S = this.spec(n.v), f = L.fuel(n.v); if (f > 97) { if (first) G.hud?.notify?.(S.kind === 'electrico' ? 'Batería llena' : 'Depósito lleno', 1800); return; }
    if (this.G.averia?.burning?.(n.v)) return; const cost = Math.ceil((100 - f) / 100 * S.tank * PRICE[S.kind]);
    G.hud._ctxT = 0.3; G.hud.prompt?.('G', `${S.kind === 'electrico' ? 'Cargar la batería' : 'Echar gasolina'.replace('gasolina', S.kind === 'diesel' ? 'gasoil' : 'gasolina')} · lleno por $${cost}`);
    if (I?.action?.('interact') || I?.held?.('interact')) { I.consume?.('interact'); this.start(n.v, n.p); }
  }

  // ------------------------------------------------------------------ filling
  start(v, p) {
    const G = this.G; if (this.on || !v || !p) return false; if (G.state.money < 1) { G.audio?.play?.('empty'); G.hud?.notify?.('Ni para medio litro', 2400); this.wait = 1.5; return false; }
    const S = this.spec(v), s = this.on = { v, p, ...S, price: PRICE[S.kind], l: 0, paid: 0, t: 0, x: v.position.x, z: v.position.z, foot: G.player.vehicle !== v }; s.mesh = this._hose(v, p); s.hold = true;
    G.audio?.play?.('clunk', { position: v.position, volume: 0.6, pitch: 1.2 }); G.audio?.loop?.('surtidor', 'pump', { x: p.x, y: (v.position.y || 0) + 1, z: p.z, level: 0.8 });
    const E = this.el, q = (c) => E.querySelector(c); E.firstChild.textContent = NAME[S.kind]; q('.r i').textContent = S.kind === 'electrico' ? 'kWh' : 'litros'; q('.p').textContent = `$${s.price.toFixed(2).replace('.', ',')} / ${S.kind === 'electrico' ? 'kWh' : 'l'}`; q('.m').textContent = G.input?.isTouch ? 'Toca otra vez para parar' : 'G para parar'; this._show(); E.classList.add('on'); G.events?.emit?.('fuel:start', { v }); return true;
  }
  _show() { const s = this.on, E = this.el, q = (c) => E.querySelector(c), f = (n) => n.toFixed(2).replace('.', ','), k = this.G.vida.fuel(s.v); q('.l').textContent = f(s.l); q('.d').textContent = f(s.l * s.price); q('.t i').style.width = k + '%'; q('.q').textContent = `${Math.round(k)} %`; }
  _fill(dt) {
    const G = this.G, s = this.on, v = s.v, L = G.vida, I = G.input; s.t += dt; L._pump = s.p; if (v.removed || v.exploded || s.p.dead || G.averia?.burning?.(v)) return this.stop(true);
    if (hyp(v.position.x - s.x, v.position.z - s.z) > 1.3) { this.stop(true); const n = Math.min(40, G.state.money); L.pay(n, 'Manguera arrancada'); G.audio?.play?.('glass', { position: v.position, volume: 0.6, pitch: 0.7 }); G.hud?.notify?.(`Te has llevado la manguera puesta: −$${n}`, 4200); return; }
    if (s.t < 0.7) return; const add = Math.min(RATE * dt, 100 - L.fuel(v)), l = add / 100 * s.tank, bill = Math.floor((s.l + l) * s.price); if (bill > s.paid) { const n = Math.min(bill - s.paid, G.state.money); G.state.money -= n; s.paid += n; if (L._m != null) L._m -= n; }
    L.refuel(v, add); s.l += l; if (s.t - (s.u || 0) > 0.06) { s.u = s.t; this._show(); }
    G.hud._ctxT = 0.3; G.hud.prompt?.('G', 'Colgar la manguera'); const down = I?.held?.('interact') || I?.down?.('KeyG'); if (!down) s.hold = false;
    if (L.fuel(v) >= 99.5) { G.hud?.notify?.(`${s.kind === 'electrico' ? 'Batería llena' : 'Depósito lleno'}: $${s.paid}`, 3000); G.events.emit('vida:full', { v }); this.stop(); } else if (G.state.money < 1) { G.hud?.notify?.('Se acabó el dinero, se acabó el chorro', 3000); this.stop(); } else if (down && !s.hold) { I.consume?.('interact'); this.stop(); }
  }
  stop(quiet = false) {
    const s = this.on, G = this.G; if (!s) return; this.on = null; this.wait = 1.2; this.el?.classList.remove('on'); G.audio?.endLoop?.('surtidor'); if (!quiet) G.audio?.play?.('clunk', { position: s.v.position, volume: 0.6, pitch: 1 }); if (G.vida) G.vida._pump = null;
    if (s.paid) G.vida?._log?.(-s.paid, s.kind === 'electrico' ? 'Carga del coche' : 'Gasolina'); G.scene.remove(s.mesh); s.mesh.traverse((o) => o.geometry?.dispose?.()); G.events?.emit?.('fuel:stop', { v: s.v, litres: s.l, paid: s.paid });
  }
  // the hose: from the holster of the pump, sagging, to the filler on the side of the car that faces it
  _hose(v, p) {
    const g = new THREE.Group(), s = Math.sin(v.heading), c = Math.cos(v.heading), dx = p.x - v.position.x, dz = p.z - v.position.z, side = dx * c - dz * s >= 0 ? 1 : -1, y0 = v.position.y || 0, lz = clamp(dx * s + dz * c, -v.length * 0.36, -v.length * 0.2), lx = side * (v.width * 0.5 - 0.02), h = clamp(v.height * 0.55, 0.62, 1.05);
    const e = new THREE.Vector3(v.position.x + lx * c + lz * s, y0 + h, v.position.z - lx * s + lz * c), out = new THREE.Vector3(side * c, 0, -side * s), a = new THREE.Vector3(p.x, y0 + 1.42, p.z), t = new THREE.Vector3(e.x - p.x, 0, e.z - p.z).normalize(); a.addScaledVector(t, 0.36);
    const n = e.clone().addScaledVector(out, 0.3); n.y += 0.06; const m = a.clone().lerp(n, 0.5); m.y = y0 + 0.28; const q = a.clone().addScaledVector(t, 0.18); q.y -= 0.35;
    const tube = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([a, q, m, n.clone().addScaledVector(out, 0.14).setY(n.y - 0.16), n]), 28, 0.021, 7), this.hoseM); tube.castShadow = true;
    const gun = new THREE.Group(), box = (w, hh, d, x, y, z, M, r = 0) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, hh, d), M); b.position.set(x, y, z); b.rotation.x = r; b.castShadow = true; gun.add(b); }; box(0.05, 0.07, 0.17, 0, 0, 0.2, this.gunM); box(0.035, 0.13, 0.04, 0, -0.06, 0.25, this.gunM, 0.35); box(0.02, 0.1, 0.015, 0, -0.07, 0.18, this.steelM); const sp = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.16, 8), this.steelM); sp.rotation.x = Math.PI / 2; sp.position.set(0, 0.005, 0.05); gun.add(sp);
    const lid = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.01), this.steelM); lid.position.set(0.13, 0, 0.06); lid.rotation.y = 1.3; gun.add(lid); gun.position.copy(e); gun.rotation.y = Math.atan2(out.x, out.z); g.add(tube, gun); this.G.scene.add(g); return g;
  }

  // ------------------------------------------------------------------ pumps are full of petrol
  hitPump(p, amount, shooter) { for (const q of this.pumps) if (!q.dead && Math.abs(q.x - p.x) < 0.75 && Math.abs(q.z - p.z) < 0.75) { this._hurt(q, amount, shooter, p); return true; } return false; }
  _hurt(q, n, by, at) {
    q.hp = (q.hp ?? 110) - n; const V = this.G.vehicles; if (at) q.y = at.y > 6 ? at.y - 1 : q.y ?? 0; if (at && q.hp > 0) { V._sparks?.(at.x, at.y, at.z, 6); for (let i = 0; i < 4; i++) V.smoke.spawn(at.x, at.y, at.z, rnd(1.4), 0.4, rnd(1.4), 0.5, 0.06, 0.3, 0.8, 0.75, 0.55, 0.6, 0.8, 0.75, 0.55, 8, 0.4); } if (q.hp <= 0 && !q.dead) this._blow(q, by); }
  _blow(q, by) {
    const G = this.G, y = q.y > 6 ? q.y : 0; q.dead = true; const p = new THREE.Vector3(q.x, y + 1, q.z), m = new THREE.Mesh(new THREE.BoxGeometry(1.0, 1.3, 0.82), this.coalM); m.position.set(q.x, y + 0.65, q.z); m.rotation.y = q.rot || 0; const top = new THREE.Mesh(new THREE.BoxGeometry(1.03, 1.02, 0.78), this.coalM); top.position.set(0.02, 1.0, 0); top.rotation.z = 0.05; m.add(top); G.scene.add(m);
    const f = { q, m, t: 0, a: 0, y }; this.fires.push(f); G.audio?.loop?.('gas' + this.pumps.indexOf(q), 'fire', { x: q.x, y: y + 1, z: q.z, level: 1 }); if (this.on?.p === q) this.stop(true); G.combat?.explosion?.(p, 8, 120, by || 'explosion'); G.events?.emit?.('gas:exploded', { position: p });
  }
  _restore(f) { this.G.scene.remove(f.m); f.m.traverse((o) => o.geometry?.dispose?.()); f.q.dead = false; f.q.hp = undefined; this.G.audio?.endLoop?.('gas' + this.pumps.indexOf(f.q)); }
  _fires(dt) {
    const G = this.G, V = G.vehicles, c = G.camera.position; for (let i = this.fires.length - 1; i >= 0; i--) {
      const f = this.fires[i], q = f.q, d = hyp(q.x - c.x, q.z - c.z); f.t += dt; if (f.t > 120 && d > 70) { this._restore(f); this.fires.splice(i, 1); continue; }
      if (f.t > 38) { if (!f.off) { f.off = true; G.audio?.endLoop?.('gas' + this.pumps.indexOf(q), 2); } } if (d > 170 || f.t > 60) continue; const k = clamp(1 - (f.t - 14) / 24, 0, 1); f.a += dt * (4 + 34 * k);
      while (f.a > 1) { f.a--; const x = q.x + rnd(0.8), z = q.z + rnd(0.6); if (k > 0 && Math.random() < 0.72) V._flameP(x, f.y + 0.7 + Math.random() * 0.9, z, rnd(0.6), 2 + Math.random() * 2.6 * k, rnd(0.6), 0.5 + Math.random() * 0.5, 0.6 + 0.8 * k, 0.3); else V.smoke.spawn(x, f.y + 1.8, z, rnd(0.6), 2 + Math.random(), rnd(0.6), 2.6, 0.8, 3.6, 0.07, 0.07, 0.07, 0.6, 0.2, 0.2, 0.2, -0.7, 0.5); }
    }
  }
}
