// SOL ROJO v4: life on the road. Toll of the motorway, tow of the air behind a lorry, wind on the viaduct, hot tyres of a long bend, laps on the Aldana track.
//   v.draft 0..1 (air drag it is spared: vehicles.js reads it)   ·   v.gust m/s2 to the side (the same)   ·   ruta.best: best lap in seconds
import { clamp, smoothstep } from './util.js';
import { PEAJE, LAKE, limitAt } from './campo.js';
import { trackLine } from './story5.js';

const limitY = (G, v) => G.world.terrainHeight(v.position.x, v.position.z) + 6;
export class Ruta {
  constructor(G) { this.G = G; this.best = 0; this.lap = null; this.side = 0; this.wind = 0; this.paid = 0; this.seen = {}; this.t = 0; }
  init() {
    const G = this.G; try { const b = JSON.parse(localStorage.getItem('solrojo.pista.v1') || 'null'); if (b > 5) this.best = b; } catch (e) { /* no record */ }
    this.T = trackLine(G.world); G.events.on('game:new', () => { this.lap = null; this.paid = 0; });
  }
  // the limit of the country road one is on, as a round sign next to the speedometer; no limit = the grey sign with the bars
  _limit(v) {
    const G = this.G, L = v && !v.ext && !v.air && !v.boat && !G.world.space && G.state.phase === 'playing' && !G.cinematic && v.position.y < limitY(G, v) ? limitAt(v.position.x, v.position.z) : null, k = L ? L.kmh : null; let e = this.el;
    if (!e) { if (k === null) return; e = this.el = document.createElement('div'); e.id = 'sr-limit'; e.className = 'sr-hide-dead sr-hide-cut'; e.style.cssText = 'position:absolute;width:52px;height:52px;border-radius:50%;box-sizing:border-box;display:none;align-items:center;justify-content:center;font:800 21px "Barlow Condensed","Arial Narrow",sans-serif;color:#17191c;background:#f7f6f2;box-shadow:0 2px 10px rgba(0,0,0,.45);pointer-events:none'; (document.getElementById('sr-game') || document.body).appendChild(e); }
    if (k !== this.limK) { const was = this.limK; this.limK = k; e.style.display = k === null ? 'none' : 'flex'; if (k === 0) { e.style.border = '3px solid #6d7378'; e.style.background = 'linear-gradient(135deg,#f7f6f2 0 40%,#17191c 40% 43%,#f7f6f2 43% 47%,#17191c 47% 50%,#f7f6f2 50% 54%,#17191c 54% 57%,#f7f6f2 57%)'; e.textContent = ''; } else if (k) { e.style.border = '6px solid #c9202b'; e.style.background = '#f7f6f2'; e.textContent = k; }
      if (k === 0 && !this.seen.free) { this.seen.free = 1; G.hud?.help?.('{Tramo sin límite}: aquí corres lo que quieras. Deja libre el carril izquierdo', 5200); } void was; }
    if (k) { const over = Math.abs(v.speed) * 3.6 > k * 1.1; e.style.transform = over && this.t % 0.6 < 0.3 ? 'scale(1.12)' : ''; }
  }
  update(dt) {
    const G = this.G, P = G.player, v = P?.vehicle; this.t += dt; this._limit(v); if (!v || v.ext || G.world.space) { this.lap = null; this.side = 0; return; } const x = v.position.x, z = v.position.z, sp = Math.abs(v.speed);
    // ---- the hole in the air behind something tall: less drag, and a pull that is felt when leaving it
    let k = 0; if (sp > 17) { const s = Math.sin(v.heading), c = Math.cos(v.heading); for (const o of G.vehicles.list) { if (o === v || o === v.trailer || o.distP > 60) continue; const dx = o.position.x - x, dz = o.position.z - z, f = dx * s + dz * c - (o.length + v.length) / 2; if (f < 0.4 || f > 34 || Math.abs(dx * c - dz * s) > 1.7 || Math.cos(o.heading - v.heading) < 0.9 || Math.abs(o.speed) < 12) continue; k = Math.max(k, clamp((o.width * o.height) / 5.4, 0.35, 1) * (1 - f / 36)); } }
    v.draft = (v.draft || 0) + (k * smoothstep(17, 28, sp) - (v.draft || 0)) * Math.min(1, dt * 2.5); if (v.draft > 0.45 && !this.seen.draft) { this.seen.draft = 1; G.hud?.help?.('{Rebufo}: detrás de otro coche el aire frena menos. Coge velocidad y sal a adelantar', 4600); }
    // ---- wind across the viaduct: gusts, worse for tall and light cars
    const on = Math.hypot((x - LAKE.x) / LAKE.rx, (z - LAKE.z) / LAKE.rz) < 1.05 && G.world.terrainHeight(x, z) > 8; this.wind += ((on ? 1 : 0) - this.wind) * Math.min(1, dt * 1.6);
    const g = this.wind * (0.45 + 0.55 * Math.sin(this.t * 0.9) * Math.sin(this.t * 0.37 + 1) + 0.35 * Math.sin(this.t * 3.1)) * (1 + (G.gfx?.weather?.rain || 0)); v.gust = this.wind < 0.02 ? 0 : g * clamp((v.length * v.height) / v.mass * 230, 0.5, 2.6) * smoothstep(8, 30, sp) * (G.settings.driving === 'arcade' ? 0.35 : 1);
    if (v.gust && !v.airborne) { const q = v.gust * dt; v.position.x += Math.cos(v.heading) * q * 0.22; v.position.z -= Math.sin(v.heading) * q * 0.22; v.heading += q * 0.004; }
    if (on && sp > 15 && !this.seen.wind) { this.seen.wind = 1; G.hud?.help?.('Viento lateral en el viaducto: {las dos manos}. A menos velocidad empuja menos', 4600); }
    // ---- toll: read as the car goes under the frame
    const s = Math.sign(z - PEAJE.z); if (Math.abs(x - PEAJE.x) < 17 && Math.abs(z - PEAJE.z) < 30) { if (this.side && s && s !== this.side && this.t - (this.tollT ?? -99) > 6) this._toll(v, sp); this.side = s || this.side; } else this.side = 0;
    this._laps(dt, v, x, z);
  }
  _toll(v, sp) {
    const G = this.G; this.tollT = this.t; if (G.missions?.run?.quiet || (G.police?.wanted | 0) > 0) return; const kmh = Math.round(sp * 3.6), S = G.state;
    if (S.money >= 3) { S.money -= 3; this.paid += 3; G.hud?.notify?.('Peaje automático: {−3 $}', 2200); } else G.hud?.notify?.('Peaje sin saldo. Te llegará a casa', 2400);
    G.audio?.play?.('ui', { volume: 0.5 }); if (kmh > 150) { if (G.vida?._fine && !G.vida.easy) G.vida._fine('Exceso de velocidad en el peaje', 90, 2, 'Autovía del Sol', `Su vehículo cruzó el peaje a ${kmh} km/h. La barrera no tuvo tiempo de apartarse; por eso la quitamos.`); }
  }
  _laps(dt, v, x, z) {
    const T = this.T, G = this.G; if (!T || G.missions?.run || G.missions?.side) { this.lap = null; return; } const L = this.lap, g = L ? T.gates[L.i] : T.gates[0], d = Math.hypot(g.x - x, g.z - z);
    if (!L) { if (d < 7 && Math.abs(v.y - 9) < 2 && Math.cos(v.heading - T.start.heading) > 0.5) { this.lap = { i: 1, t: 0 }; G.hud?.notify?.(this.best ? `Vuelta en marcha · récord {${this.best.toFixed(2)} s}` : 'Vuelta en marcha en la {pista Aldana}', 2400); } return; }
    L.t += dt; if (L.t > 180 || Math.hypot(x + 742, z + 508) > 190) { this.lap = null; return; } if (d < 12) { L.i++; if (L.i > 12) { const t = L.t, rec = !this.best || t < this.best; this.lap = { i: 1, t: 0 }; G.audio?.play?.('pickup'); G.hud?.notify?.(rec ? `Récord de la pista: {${t.toFixed(2)} s}` : `Vuelta: {${t.toFixed(2)} s} · récord ${this.best.toFixed(2)}`, 3600); if (rec) { if (this.best) G.missions?._earn?.(150); this.best = t; try { localStorage.setItem('solrojo.pista.v1', JSON.stringify(+t.toFixed(3))); } catch (e) { /* private window */ } } } }
  }
}
