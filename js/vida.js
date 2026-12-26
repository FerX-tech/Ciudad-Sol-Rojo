// Everyday life in Puerto Palmera (G.vida): hunger and sleep, petrol, the calendar with its rent, the phone, premises that can be
// bought and run, and the moving job. Nothing here kills: a hungry or sleepy Telmo is only slower and grumpier.
//   vida.eat(n) · slept(hours) · fuel(v) · refuel(v, n) · viewUnit(door) · phone(on) · job · rel (what people think of him, -5..5)
// Runs after missions: when no mission is on, `goal` ({ text, at }) writes the objective and the GPS.
import * as THREE from 'three';
import { clamp, damp, formatMoney, makeRng } from './util.js';

const DAYS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'], MONTHS = ['septiembre', 'octubre', 'noviembre', 'diciembre', 'enero', 'febrero'];
const RENT = 90, BED = { x: 0.8, z0: -2.52, z1: -0.82, y: 0.765 };
const TRADES = {
  cafe: { name: 'Cafetería', names: ['Café Merluza Cero', 'La Tostada Honrada', 'Café del Regreso'], kind: 'shop_cafe', theme: 'cafe', income: 210, stock: 70, desc: 'Cruasanes, cotilleos y margen razonable.' },
  music: { name: 'Tienda de discos', names: ['Vinilos Varela', 'Cara B', 'Surco 33'], kind: 'shop_music', theme: 'music', income: 170, stock: 45, desc: 'Se gana poco, pero suena bien.' },
  flowers: { name: 'Floristería', names: ['Flores del Muelle', 'Pétalo y Medio', 'La Orquídea Lista'], kind: 'shop_flowers', theme: 'flowers', income: 185, stock: 55, desc: 'Bodas, funerales y disculpas.' },
  arcade: { name: 'Recreativos', names: ['Última Moneda', 'Salón Sol Rojo', 'Partida Extra'], kind: 'shop_arcade', theme: 'arcade', income: 260, stock: 90, desc: 'Ruido, neón y monedas.' },
};
// what Telmo writes at night, one page for each job of the story
const DIARY = [
  ['Vuelta a casa', 'Veinte meses fuera y Marisol me recibe con un encargo antes que con un abrazo. El abrazo vino después. Pesaba más.'],
  ['Entrega caliente', 'Tito dice que un coche robado es un coche que cambia de aires. Le he llevado aire fresco a doscientos por hora.'],
  ['Cobros pendientes', 'He cobrado tres deudas y he hecho cero amigos. Uno pagó en helados. Los he contado: faltaba uno. Era de coco.'],
  ['Sin colas', 'Los Tiburones reparten pollo y miedo en la misma furgoneta. Hoy no han repartido nada.'],
  ['Fuego en el puerto', 'El puerto olía a sal y a gasolina, como cuando era crío. Solo que de crío no me disparaban.'],
  ['Calor azul', 'El inspector Ramos cobra por mirar hacia otro lado. Hoy he visto hacia dónde mira: hacia arriba.'],
  ['El gran golpe', 'Lo hicimos. Nadie habló en la lancha. Marisol miraba la ciudad como quien mira una casa que va a vender.'],
  ['La luz del fondo', 'Doña Perla lava dinero y corta orejas con la misma sonrisa. Creo que me cae bien. Creo que lo sabe.'],
  ['Noche en la puerta', 'Ocho horas decidiendo quién entra. Ahora entiendo a la gente que no me dejó entrar a mí.'],
  ['Bajo continuo', 'He perseguido un camión de oído. Tito dice que tengo sentido del ritmo. Es lo más bonito que me ha dicho.'],
  ['Alas prestadas', 'Baldo enseña a volar con los ojos tapados. Los suyos. Desde arriba la ciudad parece inocente.'],
  ['Azotea con vistas', 'Chispa llevaba un día en una azotea por unos papeles. Hay quien se juega la vida por menos. Yo, por ejemplo.'],
  ['Fotos de familia', 'Ramos y Valcárcel cenan juntos. Marisol miró la foto mucho rato y luego pidió otra copa. No era para ella.'],
  ['La silla de Ramos', 'He entrado en una comisaría por mi propio pie. La teniente Quiroga no dio las gracias. Dio un café. Es más.'],
  ['Correo nocturno', 'Tres cajas al mar y ni una luz encendida. Gordo Ruiz llegó tarde y con un bocadillo. Todo en orden.'],
  ['Salida internacional', 'Valcárcel me ofreció la ciudad entera. Le pedí una receta de croquetas. Tenía que ver su cara.'],
  ['Sol rojo', 'Vinieron a quemarlo todo y no pudieron. Al amanecer olía a humo y a café. He decidido quedarme.'],
  ['Se traspasa', 'Tengo un local, cuatro cajas y ninguna idea de contabilidad. Por primera vez los papeles llevan mi nombre.'],
  ['La lonja', 'De noche el mar no tiene dueño, pero sí cobradores. He aprendido a leer las boyas. Y a la gente que las mueve.'],
  ['La curva del faro', 'Se corre por orgullo, dice Tito. Yo corrí por él, que es otra manera de decir lo mismo.'],
  ['Temporal', 'Llovió como si alguien lavara la ciudad. Saqué a cuatro personas del agua. Ninguna me preguntó por mi pasado.'],
  ['Inventario', 'He hecho cuentas. No de dinero. Salgo a deber, pero ya sé a quién.'],
  ['El faro apagado', 'He cruzado un puente con una bombilla de dos metros en el asiento de atrás. Con cinturón. Doscientas personas llegaron a casa.'],
  ['El último puente', 'Marisol me pidió que no llamara la atención. Crucé el puente con media ciudad detrás. Discreto, para ser yo.'],
  ['El otro lado', 'Hemos visto amanecer desde el faro. La ciudad cabe entera en una ventana. Desde aquí ya no parece tan grande.'],
];

const CSS = `
#sr-needs{position:absolute;left:calc(var(--pad) + var(--rs) + 12px);bottom:calc(var(--pad) + 4px);display:flex;gap:7px;align-items:flex-end;font:600 11px "Barlow Condensed",sans-serif;color:#fff;transition:opacity .4s}
#sr-needs .n{width:15px;display:flex;flex-direction:column;align-items:center;gap:3px}#sr-needs .b{width:6px;height:46px;border-radius:3px;background:#0009;overflow:hidden;display:flex;align-items:flex-end;box-shadow:0 0 0 1px #0006}
#sr-needs .b i{display:block;width:100%;border-radius:3px;transition:height .5s}#sr-needs svg{width:14px;height:14px;fill:#fff;filter:drop-shadow(0 1px 1px #000)}#sr-needs .low{animation:srNeed 1s steps(2) infinite}@keyframes srNeed{50%{opacity:.35}}
#hud.cabin #sr-needs,#hud.hidden #sr-needs,body:not([data-phase=playing]) #sr-needs,body:not([data-phase=playing]) #sr-fuel{opacity:0}#hud.touch #sr-needs{bottom:auto;top:calc(var(--pad) + 6px)}
#sr-phone{position:fixed;right:max(18px,3vw);bottom:-620px;width:min(300px,82vw);height:min(540px,88vh);z-index:9;transition:bottom .32s cubic-bezier(.2,.9,.25,1);background:#16121c;border-radius:30px;padding:10px;box-shadow:0 18px 60px #000b,inset 0 0 0 2px #3a3148;font:500 15px Barlow,system-ui,sans-serif;color:#2a1f2e}
#sr-phone.on{bottom:max(16px,2.5vh)}#sr-phone .scr{height:100%;border-radius:21px;overflow:hidden;background:#fff4e2;display:flex;flex-direction:column}
#sr-phone .top{background:#d8432f;color:#fff6e4;padding:9px 16px 8px;display:flex;justify-content:space-between;font-weight:600}#sr-phone h3{margin:0;padding:11px 16px 5px;font:400 25px Anton,Impact,sans-serif;letter-spacing:.02em;color:#5a1f3c}
#sr-phone .list{flex:1;overflow:auto;padding:4px 10px 12px;scrollbar-width:thin}#sr-phone .r{padding:9px 11px;border-radius:11px;margin:4px 0;line-height:1.28;cursor:pointer}#sr-phone .r b{display:block;font-weight:600;font-size:16px}#sr-phone .r span{opacity:.75;font-size:14px}#sr-phone .r.sel{background:#5a1f3c;color:#fff4e2}
#sr-phone .txt{padding:6px 12px;line-height:1.4}#sr-phone .bar{height:8px;background:#e4d2b8;border-radius:4px;margin:3px 0 9px;overflow:hidden}#sr-phone .bar i{display:block;height:100%;background:#d8432f}
#sr-phone .ft{padding:7px 14px;font-size:13px;background:#f3e0c2;color:#6a4a55}
#sr-phonebtn{position:fixed;right:14px;top:112px;width:44px;height:44px;border-radius:12px;border:0;background:#1c0a20c9;color:#fff;font-size:20px;z-index:5;display:none}body[data-phase=playing] #sr-phonebtn.t{display:block}
#sr-fuel{position:absolute;right:calc(var(--pad) + 122px);bottom:calc(var(--pad) + 14px);width:6px;height:62px;border-radius:3px;background:#0009;overflow:hidden;display:none;align-items:flex-end;box-shadow:0 0 0 1px #0006}#sr-fuel i{display:block;width:100%;background:#ffb347}#sr-fuel.low i{background:#ff3b33;animation:srNeed 1s steps(2) infinite}#hud.cabin #sr-fuel{opacity:0}`;
const ICON = { food: '<svg viewBox="0 0 24 24"><path d="M6 2v8a3 3 0 0 0 2 2.8V22h2V12.800A3 3 0 0 0 12 10V2h-1.500v7H9.800V2H8.200v7H7.500V2zM17 2c-2 0-3 3-3 7 0 2 .7 3.500 2 4v9h2V2z"/></svg>', bed: '<svg viewBox="0 0 24 24"><path d="M20 14.500A8.500 8.500 0 0 1 9.500 4 8.500 8.500 0 1 0 20 14.500zM15 3h6v1.600L17.600 9H21v1.600h-6V9l3.400-4.400H15z"/></svg>' };

export class Vida {
  constructor(G) { this.G = G; this.reset(); this.goal = null; this.signs = new Map(); this._t = 0; }
  reset() { this.food = 78; this.rest = 90; this.day = 0; this.units = []; this.rel = {}; this.flags = {}; this.job = null; this.odo = 0; this.debt = 0; this._h = null; this.jobs = 0; }

  init() {
    const G = this.G, st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st); const root = document.getElementById('hud') || document.body;
    this.el = document.createElement('div'); this.el.id = 'sr-needs'; this.el.innerHTML = ['food', 'bed'].map((k) => `<div class="n ${k}"><div class="b"><i></i></div>${ICON[k]}</div>`).join(''); root.appendChild(this.el); this.bars = [...this.el.querySelectorAll('i')];
    this.fe = document.createElement('div'); this.fe.id = 'sr-fuel'; this.fe.innerHTML = '<i></i>'; root.appendChild(this.fe);
    this.ph = document.createElement('div'); this.ph.id = 'sr-phone'; this.ph.innerHTML = '<div class="scr"><div class="top"><span class="h"></span><span class="m"></span></div><h3></h3><div class="list"></div><div class="ft"></div></div>'; document.body.appendChild(this.ph);
    this.btn = document.createElement('button'); this.btn.id = 'sr-phonebtn'; this.btn.textContent = '☎'; this.btn.setAttribute('aria-label', 'Móvil'); document.body.appendChild(this.btn); this.btn.addEventListener('click', () => this.phone(!this.open));
    addEventListener('keydown', (e) => this._key(e), true);
    const E = G.events; E.on('interior:enter', (e) => this._entered(e)); E.on('phase', (e) => { if (e?.phase !== 'playing' && this.open) this.phone(false); });
    E.on('vehicle:sunk', ({ v }) => { if (this.job?.v === v) this._jobEnd('La camioneta está en el fondo. Con las cajas.'); });
    this.pumps = G.world.pumps || []; this.ready = true;
  }

  // ------------------------------------------------------------------ body
  eat(n) { this.food = Math.min(100, this.food + n * 1.4); this.G.events.emit('vida:eat', { n }); }
  slept(h = 8) { this.rest = Math.min(100, this.rest + h * 14); this.food = Math.max(8, this.food - h * 1.6); this.G.events.emit('vida:slept', { h }); }
  // ------------------------------------------------------------------ petrol
  fuel(v) { if (v.fuel === undefined) v.fuel = v.homeCar ? 46 : 28 + makeRng(v.id * 7919 + 5)() * 66; return v.fuel; }
  refuel(v, n) { v.fuel = clamp(this.fuel(v) + n, 0, 100); if (v.fuel > 0.5) v.dry = false; }
  _drive(dt) {
    const G = this.G, P = G.player, v = P.vehicle, on = v && !v.ext && !P.passenger; this.fe.style.display = on ? 'flex' : 'none'; if (!on) { this._pump = null; return; }
    const f = this.fuel(v), run = G.missions?.run, thr = Math.max(0, v.throttle || 0), sp = Math.abs(v.speed); this.odo += sp * dt;
    if (!v.dry) v.fuel = Math.max(run ? 4 : 0, f - dt * (0.006 + thr * 0.052 * Math.pow(v.mass / 1400, 0.5))); // a job never strands him
    if (v.fuel <= 0 && !v.dry) { v.dry = true; G.audio?.play?.('empty', {}); G.hud?.notify?.('Sin gasolina. Busca un bidón rojo o llama a Tito con el móvil (N)', 5200); }
    if (v.fuel < 12 && !this._warn) { this._warn = 1; G.hud?.notify?.('Reserva de gasolina: busca un surtidor', 3600); } else if (v.fuel > 25) this._warn = 0;
    this.fe.firstChild.style.height = v.fuel + '%'; this.fe.classList.toggle('low', v.fuel < 12);
    let near = null; for (const p of this.pumps) if (Math.hypot(p.x - v.position.x, p.z - v.position.z) < 5.2) near = p;
    if (near && sp < 1 && v.fuel < 98) { if (this._pump !== near) { this._pump = near; G.hud?.help?.('Mantén [G] para echar {gasolina} · $1 el litro', 4200); } if (G.input?.held?.('interact') || G.input?.down?.('KeyG')) { if (G.state.money < 1) { G.hud?.notify?.('Ni para medio litro'); return; } const n = Math.min(dt * 16, 100 - v.fuel); this.refuel(v, n); this._bill = (this._bill || 0) + n * 0.6; while (this._bill >= 1) { this._bill--; G.state.money--; } if (G.time.t - (this._gs || 0) > 0.45) { this._gs = G.time.t; G.audio?.play?.('ui', { pitch: 0.6, volume: 0.4 }); } if (v.fuel > 97) { G.hud?.notify?.('Depósito lleno'); G.events.emit('vida:full', { v }); } } } else if (!near) this._pump = null;
  }
  // ------------------------------------------------------------------ calendar
  date() { const d = this.day + 3, m = Math.floor(d / 30); return { name: DAYS[(this.day + 4) % 7], text: `${DAYS[(this.day + 4) % 7]} ${d % 30 + 1} de ${MONTHS[m % 6]}` }; }
  _newDay() {
    const G = this.G; this.day++; const out = []; let sum = 0;
    for (const u of this.units) { const T = TRADES[u.trade], sold = Math.min(u.stock, 34); const k = sold / 34, n = Math.round(T.income * k * u.k * (0.8 + Math.random() * 0.4)); u.stock = Math.max(0, u.stock - 34); u.till += n; sum += n; if (u.stock < 34) out.push(`${u.name}: falta género`); }
    if (this.flags.rent !== false) { if (G.state.money >= RENT + this.debt) { G.state.money -= RENT + this.debt; out.unshift(this.debt ? `Alquiler atrasado pagado: −${formatMoney(RENT + this.debt)}` : `Alquiler del piso: −$${RENT}`); this.debt = 0; } else { this.debt += RENT; out.unshift(`Debes ${formatMoney(this.debt)} de alquiler`); } }
    if (sum) out.push(`En caja: ${formatMoney(sum)}`); this.news = out; if (G.state.phase === 'playing') G.hud?.notify?.(`${this.date().text} · ${out.join(' · ')}`, 6000);
  }

  // ------------------------------------------------------------------ premises
  price(d) { const D = this.G.world.districtName?.(d.x, d.z) || '', k = /Financiero/.test(D) ? 1.7 : /Art Déco|Coral|Bulevar/.test(D) ? 1.35 : /Industrial|Puerto|Ribera/.test(D) ? 0.7 : 1; return { D, k, cost: Math.round(9000 * k * (0.9 + (Math.abs(d.x * 7 + d.z * 13) % 20) / 100) / 100) * 100 }; }
  viewUnit(d) {
    const G = this.G, I = G.interiors, { D, cost } = this.price(d), free = this.flags.freeUnit && !this.units.length;
    I.menu('SE TRASPASA', `${D || 'Local'} · ${free ? 'pagado por Marisol' : formatMoney(cost)}`, [...Object.entries(TRADES).map(([k, T]) => ({ label: `Abrir ${T.name.toLowerCase()}`, price: free ? 0 : cost, desc: `${T.desc} Unos $${Math.round(T.income * this.price(d).k)} al día.`, act: () => { I.closeMenu(); this.buy(d, k, free ? 0 : cost); } })), { label: 'Me lo pienso', desc: 'El eco del local también se lo piensa.', act: () => I.closeMenu() }]);
  }
  buy(d, trade, cost) {
    const G = this.G; if (G.state.money < cost) { G.hud?.notify?.('No te llega. Todavía'); return false; } G.state.money -= cost; const T = TRADES[trade], u = { id: d.id, trade, name: T.names[this.units.length % 3], stock: 40, till: 0, k: this.price(d).k }; this.units.push(u);
    G.audio?.play?.('cash'); G.interiors._transition(() => { const e = G.interiors.room?.entered; G.interiors._close(); this._dress(u); G.interiors._open(e || d); }, false, 1.1); this._pass(3); G.hud?.bigMessage?.('ABIERTO', u.name, 3200, { color: '#ffd23f', noDesat: true }); G.events.emit('vida:unit', { u }); return true;
  }
  _pass(h) { this.G.time.hour = (this.G.time.hour + h) % 24; }
  // the empty unit becomes a real shop: same door, another room, another sign
  _dress(u) {
    const G = this.G, d = G.world.doorById(u.id), T = TRADES[u.trade]; if (!d || !T) return; d.kind = T.kind; d.theme = T.theme; d.name = u.name; d.mine = true; const F = G.fronts, c = F?.cache?.get(d.id); if (c) { F.root.remove(c.group); F.cache.delete(d.id); const i = F.bays.findIndex((b) => b.d === d); if (i >= 0) F.bays.splice(i, 1); }
    if (this.signs.has(u.id)) return; const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 220; const x = cv.getContext('2d'), draw = () => { x.fillStyle = '#5a1f3c'; x.fillRect(0, 0, 1024, 220); x.fillStyle = '#d8432f'; x.fillRect(0, 196, 1024, 24); x.fillStyle = '#fff0d6'; x.textAlign = 'center'; x.textBaseline = 'middle'; let s = 130; do { x.font = `400 ${s}px Anton, Impact, sans-serif`; s -= 6; } while (x.measureText(u.name.toUpperCase()).width > 960); x.fillText(u.name.toUpperCase(), 512, 100); };
    draw(); const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; document.fonts?.ready?.then(() => { draw(); t.needsUpdate = true; }); const m = new THREE.Mesh(new THREE.PlaneGeometry(3.75, 0.806), new THREE.MeshStandardMaterial({ map: t, emissive: '#ffffff', emissiveMap: t, emissiveIntensity: 0.35, roughness: 0.6 }));
    m.position.set(d.x + Math.sin(d.heading) * 0.05, 3.97, d.z + Math.cos(d.heading) * 0.05); m.rotation.y = d.heading; (G.world.group || G.scene).add(m); this.signs.set(u.id, m);
  }
  _entered(e) { const u = this.units.find((q) => q.id === String(e?.id)); if (!u) return; const I = this.G.interiors; I.addUse({ x: 0, z: 3.1, r: 1.5, label: 'llevar el negocio', fn: () => this.manage(u) }); I.room.greet = 0; }
  manage(u) {
    const G = this.G, I = G.interiors, T = TRADES[u.trade], own = G.player.vehicle?.type === 'pickup' || this._pickupNear(), c = Math.round(T.stock * (own ? 0.5 : 1));
    I.menu(u.name.toUpperCase(), `Género: ${Math.round(u.stock)} % · Caja: ${formatMoney(u.till)}`, [{ label: 'Recoger la caja', desc: u.till ? `${formatMoney(u.till)} contantes y sonantes.` : 'Telarañas. Con clase, eso sí.', act: () => { G.state.money += u.till; if (u.till) G.audio?.play?.('cash'); u.till = 0; I.closeMenu(); } },
      { label: 'Reponer género', price: c, desc: own ? 'Mitad de precio: lo traes tú en la camioneta.' : 'Te lo traen. Con una camioneta en la puerta, a mitad de precio.', act: () => { if (G.state.money < c) return; G.state.money -= c; u.stock = 100; I.closeMenu(); G.hud?.notify?.('Estanterías llenas'); } },
      { label: 'Cerrar y marcharse', desc: 'Un jefe también descansa.', act: () => I.closeMenu() }]);
  }
  _pickupNear() { const d = this.G.interiors?.room?.entered; return !!d && this.G.vehicles.list.some((v) => v.type === 'pickup' && !v.wrecked && Math.hypot(v.position.x - d.x, v.position.z - d.z) < 26); }

  // ------------------------------------------------------------------ moving job: real boxes on a real truck
  startMove() {
    const G = this.G, P = G.player.position, W = G.world, L = W.doors.filter((d) => (d.kind === 'flat' || d.kind === 'house') && !d.space && (d.y || 0) < 1), pick = (x, z, a, b) => { const C = L.filter((d) => { const r = Math.hypot(d.x - x, d.z - z); return r > a && r < b && W.isSidewalk(d.x + Math.sin(d.heading) * 4, d.z + Math.cos(d.heading) * 4); }); return C[(Math.random() * C.length) | 0]; };
    const A = pick(P.x, P.z, 40, 170), B = A && pick(A.x, A.z, 220, 520); if (!A || !B || G.missions?.run) { G.hud?.notify?.('Hoy nadie se muda por aquí'); return false; }
    const at = (d, k, s = 0) => ({ x: d.x + Math.sin(d.heading) * k + Math.cos(d.heading) * s, z: d.z + Math.cos(d.heading) * k - Math.sin(d.heading) * s }), node = this._road(at(A, 7).x, at(A, 7).z), c = at(A, 2.6, 2.2), v = G.vehicles.spawn('pickup', node.x, node.z, node.h, { persistent: true, color: '#c8763a', parked: true });
    v.fuel = 70; v.locked = false; const boxes = [[-0.27, 0, 0], [0.27, 0, 0], [0, 0.365, 0], [0.8, 0, 0.1], [0.82, 0.365, 0.1]].map(([a, y, b]) => G.physics.add({ kind: 'carton', x: c.x + a, y: 0.335 + y, z: c.z + b, sleep: true })); for (const b of boxes) b.job = true;
    this.job = { A, B, v, boxes, stage: 'carga', t: 0, to: at(B, 3.5) }; G.hud?.bigMessage?.('MUDANZA', `De ${A.name} a ${B.name}`, 3600, { color: '#ffd23f', noDesat: true }); G.hud?.help?.('Coge cada caja con [G] y suéltala con [G] junto a la {caja de la camioneta}', 7000); return true;
  }
  _road(x, z) { const W = this.G.world; let b = null, bd = 1e9; for (const r of W.roads) { const v = r.axis === 'z', a = v ? Math.min(r.az, r.bz) : Math.min(r.ax, r.bx), e = v ? Math.max(r.az, r.bz) : Math.max(r.ax, r.bx), p = v ? z : x, off = (v ? x - r.ax : z - r.az); if (p < a || p > e) continue; const d = Math.abs(off); if (d < bd) { bd = d; const lane = Math.sign(off || 1) * (r.width / 2 - 1.7); b = v ? { x: r.ax + lane, z, h: lane > 0 ? 0 : Math.PI } : { x, z: r.az + lane, h: lane > 0 ? -Math.PI / 2 : Math.PI / 2 }; } } return b || { x, z, h: 0 }; }
  _jobTick(dt) {
    const J = this.job, G = this.G; if (!J) return; if (G.missions?.run) { this._jobEnd(null); return; } J.t += dt; const on = J.boxes.filter((b) => b.on === J.v).length, left = J.boxes.filter((b) => !b.gone).length; if (J.v.wrecked || J.v.removed) { this._jobEnd('La camioneta no ha sobrevivido a la mudanza.'); return; }
    if (J.stage === 'carga') { this.goal = { text: on ? `Carga las cajas en la {camioneta} · ${on}/${left}` : 'Lleva las {cajas} del portal a la camioneta', at: G.physics.held ? J.v.position : J.boxes.find((b) => b.on !== J.v)?.p || J.v.position }; if (on >= left && on > 0) { J.stage = 'viaje'; J.t0 = G.time.t; G.hud?.notify?.('Todo cargado. Conduce con mimo: un golpe y las cajas vuelan', 4200); } }
    else { this.goal = { text: `Lleva la mudanza a {${J.B.name}} · ${on} cajas`, at: J.to }; const p = J.v.position; if (Math.hypot(p.x - J.to.x, p.z - J.to.z) < 15 && Math.abs(J.v.speed) < 0.6) { const pay = on * 70 + (on === 5 ? 110 : 0); G.state.money += pay; this.jobs++; this.rel.tito = clamp((this.rel.tito || 0) + 0.5, -5, 5); G.hud?.bigMessage?.('MUDANZA HECHA', `${on} de 5 cajas · +$${pay}`, 3800, { color: '#3ddc84', noDesat: true }); G.audio?.play?.('cash'); this._jobEnd(null); } if (!on) this._jobEnd('Ni una caja ha llegado. El cliente ha llorado un poco.'); }
  }
  _jobEnd(why) { const J = this.job; if (!J) return; this.job = null; this.goal = null; for (const b of J.boxes) { b.on = null; this.G.physics.remove(b); } J.v.persistent = false; if (why) this.G.hud?.bigMessage?.('MUDANZA FALLIDA', why, 3600, { color: '#ff5d5d', noDesat: true }); }

  // ------------------------------------------------------------------ phone
  phone(on) { const G = this.G; if (on && (G.state.phase !== 'playing' || G.state.uiOpen || G.missions?.cut || !G.player?.alive)) return; if (!on && !this.open) return; this.open = on; this.ph.classList.toggle('on', on); G.state.uiOpen = on; if (on) { this.app = null; this.sel = 0; this._draw(); G.events.emit('vida:phone', {}); } G.audio?.play?.('ui', { pitch: on ? 1.2 : 0.9, volume: 0.5 }); }
  _key(e) {
    if (e.code === 'KeyN' && !e.repeat && !/INPUT|TEXTAREA/.test(e.target?.tagName || '')) { if (this.open || this.G.state.phase === 'playing') { this.phone(!this.open); } return; } if (!this.open) return;
    const L = this.rows || [], n = L.length; if (['ArrowDown', 'KeyS'].includes(e.code)) this.sel = (this.sel + 1) % Math.max(1, n); else if (['ArrowUp', 'KeyW'].includes(e.code)) this.sel = (this.sel + n - 1) % Math.max(1, n); else if (['Enter', 'KeyG', 'Space'].includes(e.code)) { e.preventDefault(); e.stopImmediatePropagation(); this._pick(this.sel); return; } else if (['Escape', 'Backspace', 'KeyA', 'ArrowLeft'].includes(e.code)) { e.preventDefault(); e.stopImmediatePropagation(); if (this.app) { this.app = null; this.sel = 0; this._draw(); } else this.phone(false); return; } else return;
    e.preventDefault(); e.stopImmediatePropagation(); this._mark();
  }
  _mark() { [...this.ph.querySelectorAll('.r')].forEach((r, i) => { r.classList.toggle('sel', i === this.sel); if (i === this.sel) r.scrollIntoView({ block: 'nearest' }); }); }
  _pick(i) { const r = this.rows?.[i]; if (!r?.go) return; const k = r.go(); if (k === false) return; if (typeof k === 'string') { this.app = k; this.sel = 0; } if (this.open) this._draw(); }
  _draw() {
    const G = this.G, M = G.missions, q = (s) => this.ph.querySelector(s), h = G.time.hour, esc = (s) => String(s).replace(/[<>&]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' }[c])), bar = (t, v) => `<div class="txt">${t}<div class="bar"><i style="width:${clamp(v, 0, 100)}%"></i></div></div>`;
    q('.h').textContent = `${String(h | 0).padStart(2, '0')}:${String((h % 1) * 60 | 0).padStart(2, '0')}`; q('.m').textContent = formatMoney(G.state.money); let title = '', txt = '', rows = []; const wet = G.world.U?.uWet?.value > 0.2, v = this._car();
    if (!this.app) { title = 'Hola, Telmo'; txt = `<div class="txt">${esc(this.date().text)} · ${wet ? 'lluvia, conduce con calma' : 'cielo despejado'}</div>`; rows = [['Diario', 'La historia, contada por ti', 'diario'], ['Mi estado', 'Hambre, sueño y salud', 'yo'], ['Coche', v ? `${v.name}: ${Math.round(this.fuel(v))} % de gasolina` : 'Ninguno a la vista', 'coche'], ['Trabajos', this.job ? 'Mudanza en curso' : 'Mudanzas con la Dromedario', 'curro'], ['Negocios', this.units.length ? `${this.units.length} en marcha` : 'Todavía ninguno', 'negocio'], ['Llamar', 'Tito, taxi, Marisol', 'llamar']].map(([a, b, go]) => ({ a, b, go: () => go })); }
    else if (this.app === 'diario') { title = 'Diario'; const n = M?.storyIndex | 0; txt = `<div class="txt"><b>Ahora:</b> ${esc((M?.objective || '').replace(/[{}[\]]/g, ''))}</div>`; if (this.flags.home) rows.push({ a: 'La vuelta', b: this.flags.home }); for (let i = Math.min(n, DIARY.length) - 1; i >= 0; i--) rows.push({ a: DIARY[i][0], b: DIARY[i][1] }); if (!rows.length) rows = [{ a: 'Página en blanco', b: 'He dormido veinte horas. Mañana, o sea hoy, empiezo.' }]; }
    else if (this.app === 'yo') { title = 'Mi estado'; txt = bar(`Estómago · ${this.food < 25 ? 'ruge en dos idiomas' : this.food < 60 ? 'picaría algo' : 'contento'}`, this.food) + bar(`Descanso · ${this.rest < 20 ? 'veo doble' : this.rest < 55 ? 'bostezo' : 'fresco'}`, this.rest) + bar('Salud', G.player.health) + `<div class="txt">Mudanzas: ${this.jobs} · Kilómetros: ${(this.odo / 1000).toFixed(1)}${this.debt ? ` · Alquiler pendiente: ${formatMoney(this.debt)}` : ''}</div>`; rows = [{ a: 'Consejo', b: 'Se come en bares, tiendas y neveras. Se duerme en tu piso o en un hotel.' }]; }
    else if (this.app === 'coche') { title = 'Coche'; if (!v) { rows = [{ a: 'Sin coche', b: 'Tito puede traerte el tuyo. Mira en Llamar.' }]; } else { const fl = v.flat ? v.flat.reduce((a, b) => a + b, 0) : 0; txt = `<div class="txt"><b>${esc(v.name)}</b></div>` + bar('Gasolina', this.fuel(v)) + bar('Mecánica', v.health / 10) + `<div class="txt">Ruedas: ${fl ? `${fl} pinchada${fl > 1 ? 's' : ''}` : 'bien'}${v.pull ? ' · la dirección tira a un lado' : ''} · Bollos: ${v.dentList?.length || 0}</div>`; rows = [{ a: 'Surtidor más cercano', b: 'Lo marca en el GPS', go: () => { this._gps(); return false; } }]; } }
    else if (this.app === 'curro') { title = 'Trabajos'; rows = this.job ? [{ a: 'Dejar la mudanza', b: 'Las cajas no te lo perdonarán', go: () => { this._jobEnd('Has colgado el trabajo.'); return false; } }] : [{ a: 'Mudanza', b: 'Cinco cajas, una camioneta y un portal. $70 por caja que llegue entera.', go: () => { if (this.startMove()) this.phone(false); return false; } }]; }
    else if (this.app === 'negocio') { title = 'Negocios'; rows = this.units.length ? this.units.map((u) => ({ a: u.name, b: `Caja ${formatMoney(u.till)} · género ${Math.round(u.stock)} %`, go: () => { const d = G.world.doorById(u.id); if (d) this._way(d.ox, d.oz); this.phone(false); return false; } })) : [{ a: 'Busca un local vacío', b: 'Los que tienen la persiana a medio subir se traspasan. Entra y míralo.', go: () => { const d = G.fronts?.nearestEmpty?.(G.player.position); if (d) this._way(d.ox, d.oz); this.phone(false); return false; } }]; }
    else if (this.app === 'llamar') { title = 'Llamar'; const T = G.world.places, trip = (n, p, c) => ({ a: `Taxi a ${n}`, b: `$${c} · unos minutos`, go: () => { this._taxi(p, c); return false; } }); rows = [{ a: 'Tito: tráeme el coche', b: '$60 · reparado y con el depósito medio', go: () => { this._bring(); return false; } }, { a: 'Tito: gasolina aquí', b: '$45 · media garrafa', go: () => { const c = this._car(); if (!c) G.hud?.notify?.('No veo ningún coche cerca'); else if (this._pay(45)) { this.refuel(c, 40); this._say('Tito', 'Te la he dejado en el depósito. No preguntes cómo he llegado tan rápido.'); } this.phone(false); return false; } },
      trip('mi piso', T.safehouse, 15), trip('La Medusa', T.club, 25), trip('el aeropuerto', T.airport, 35), trip('el embarcadero', T.marina, 20)]; }
    q('h3').textContent = title; const L = q('.list'); L.innerHTML = txt + rows.map((r) => `<div class="r"><b>${esc(r.a)}</b><span>${esc(r.b || '')}</span></div>`).join(''); this.rows = rows; [...L.querySelectorAll('.r')].forEach((r, i) => r.addEventListener('click', () => { this.sel = i; this._pick(i); })); q('.ft').textContent = this.app ? 'Intro: elegir · Retroceso: volver' : 'Flechas e Intro · N: guardar el móvil'; this._mark();
  }
  _say(who, t) { this.G.hud?.subtitle?.(who, t, clamp(1500 + t.length * 52, 2400, 6500)); }
  _pay(n) { const S = this.G.state; if (S.money < n) { this.G.hud?.notify?.('No te llega el dinero'); return false; } S.money -= n; this.G.audio?.play?.('cash'); return true; }
  _car() { const G = this.G, P = G.player; if (P.vehicle && !P.vehicle.ext) return P.vehicle; const L = this._last; if (L && !L.removed && !L.wrecked && Math.hypot(L.position.x - P.position.x, L.position.z - P.position.z) < 60) return L; return null; }
  _way(x, z) { this.G.hud?.setWaypoint?.({ x, z }); }
  _gps() { const p = this.G.player.position, n = this.pumps.reduce((a, b) => (Math.hypot(b.x - p.x, b.z - p.z) < Math.hypot(a.x - p.x, a.z - p.z) ? b : a), this.pumps[0]); if (n) { this._way(n.x, n.z); this.G.hud?.notify?.('Surtidor marcado en el GPS'); } this.phone(false); }
  _bring() { const G = this.G, P = G.player.position; if (G.world.space || G.player.vehicle) { G.hud?.notify?.('Sal a la calle, a pie, y vuelve a llamar'); return; } if (!this._pay(60)) return; const r = this._road(P.x, P.z), F = G.vehicles; let v = F.homeCar; if (v && !v.removed) F.remove(v); v = F.spawn('muscle', r.x, r.z, r.h, { persistent: true, color: '#b3122e' }); v.homeCar = true; F.homeCar = v; v.fuel = 55; this.phone(false); this._say('Tito', 'Ahí lo tienes. Le he quitado los bollos y un chicle.'); }
  _taxi(p, c) { const G = this.G; if (!p || G.missions?.run || G.police?.wanted > 0 || G.world.space || G.player.vehicle) { G.hud?.notify?.(G.police?.wanted > 0 ? 'Ningún taxista para con esas sirenas' : 'El taxi te espera en la calle, a pie y sin encargos'); return; } if (!this._pay(c)) return; this.phone(false); G.fade?.(1, 0.5); setTimeout(() => { const n = G.world.randomSidewalkPoint?.({ x: p.x, z: p.z }, 26) || p; G.player.teleport(n.x, 0, n.z, n.heading ?? 0); this._pass(0.4); G.cameraRig?.snapBehind?.(); G.fade?.(0, 0.7); this._say('Taxista', 'Ya estamos. ¿Factura? Es broma.'); }, 750); }

  // ------------------------------------------------------------------ every frame
  update(dt) {
    if (!this.ready || !(dt > 0)) return; const G = this.G, P = G.player, ph = G.state.phase; if (ph !== 'playing' && ph !== 'cutscene') return; const h = G.time.hour;
    this.btn.classList.toggle('t', document.body.classList.contains('touch') || !!document.querySelector('#hud.touch')); if (this._h !== null && h < this._h - 2 && !G.intro?.active) this._newDay(); this._h = h; if (G.intro?.active) return; const M = G.missions, free = !M?.cut && ph === 'playing';
    if (free && P.alive) {
      const hard = P.isSprinting ? 1.8 : 1; this.food = Math.max(0, this.food - dt * 0.075 * hard); this.rest = Math.max(0, this.rest - dt * 0.062 * hard); P.tired = this.rest < 6 || this.food < 3;
      if (this.food <= 0 && P.health > 30) P.health -= dt * 0.35; this._nag = (this._nag || 0) - dt;
      if (this._nag <= 0 && !M?.run) { if (this.food < 18) { this._nag = 150; this._say('Telmo', ['Mi estómago acaba de presentar una queja por escrito.', 'Me comería una merluza. Y eso que las odio.'][(Math.random() * 2) | 0]); } else if (this.rest < 14) { this._nag = 150; this._say('Telmo', 'Se me cierran los ojos. Necesito una cama.'); } else this._nag = 5; }
      if (P.vehicle && !P.vehicle.ext) this._last = P.vehicle; this._drive(dt); this._jobTick(dt);
      if (this.goal && M && !M.run && !M.side && !M._seq) { M.objective = this.goal.text; if (this.goal.at) M.target = this.goal.at; }
    }
    this._t -= dt; if (this._t > 0) return; this._t = 0.3; const N = this.el.children, set = (i, v, a, b) => { this.bars[i].style.height = v + '%'; this.bars[i].style.background = v < 20 ? '#ff3b33' : v < 45 ? a : b; N[i].classList.toggle('low', v < 12); }; set(0, this.food, '#ffb347', '#ff8a3d'); set(1, this.rest, '#8a7dff', '#7fc4ff'); this.el.style.display = M?.cut || P.vehicle?.air ? 'none' : ''; if (this.open && this.app !== 'diario') { const q = this.ph.querySelector('.h'); if (q) q.textContent = `${String(h | 0).padStart(2, '0')}:${String((h % 1) * 60 | 0).padStart(2, '0')}`; }
  }

  serialize() { return { food: Math.round(this.food), rest: Math.round(this.rest), day: this.day, units: this.units.map((u) => ({ ...u })), rel: { ...this.rel }, flags: { ...this.flags }, odo: Math.round(this.odo), debt: this.debt, jobs: this.jobs }; }
  deserialize(o = {}) {
    if (this.job) this._jobEnd(null); this.phone(false); this.reset(); this.goal = null; for (const [id, m] of this.signs) { m.parent?.remove(m); m.geometry.dispose(); m.material.map.dispose(); m.material.dispose(); const d = this.G.world.doorById(id); if (d) { d.kind = 'local'; d.theme = undefined; d.name = 'Local vacío'; d.mine = false; } } this.signs.clear();
    const num = (v, a, b, k) => (Number.isFinite(v) ? clamp(v, a, b) : k); this.food = num(o.food, 0, 100, 78); this.rest = num(o.rest, 0, 100, 90); this.day = num(o.day, 0, 9999, 0) | 0; this.odo = num(o.odo, 0, 1e9, 0); this.debt = num(o.debt, 0, 1e6, 0); this.jobs = num(o.jobs, 0, 1e6, 0); if (o.rel && typeof o.rel === 'object') this.rel = { ...o.rel }; if (o.flags && typeof o.flags === 'object') this.flags = { ...o.flags };
    for (const u of Array.isArray(o.units) ? o.units : []) if (TRADES[u?.trade] && this.G.world.doorById(u.id)) { const q = { id: u.id, trade: u.trade, name: String(u.name || TRADES[u.trade].names[0]).slice(0, 40), stock: num(u.stock, 0, 100, 40), till: num(u.till, 0, 1e6, 0), k: num(u.k, 0.3, 3, 1) }; this.units.push(q); this._dress(q); }
  }
}
export { BED };
