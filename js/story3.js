// SOL ROJO, Puerto Palmera. G.story3: the first morning (a playable prologue in the flat of Gael's father) and five jobs of "Línea Roja" that need
// boats, rain or a van: La prueba, Libretas mojadas, Temporal, Se abre and Inventario.
// The prologue is not a mission: it is a list of steps offered through G.vida.goal. It never locks anything: going to see Nadia ends it.
// The jobs use the toolbox of missions.js like story2.js does; their place in the story comes from CAMPAIGN there.
// Choices are kept in G.vida.flags and G.vida.rel; the last job and the epilogue read them.
import * as THREE from 'three';
import * as ENGINES from './engines.js';
import { clamp, canvasTexture } from './util.js';

const hyp = Math.hypot, HP = Math.PI / 2;
const WATER = -0.6;

// ================================================================================================ the first morning
const MORNING = [
  { id: 'telefono', text: (S) => (S.G.input?.device === 'touch' ? 'Contesta al {móvil}: toca su icono, a la derecha' : 'Contesta al {móvil}: pulsa N'), done: (S) => S.phone, enter: (S) => { S.ring = 2.4; document.body.classList.add('sr-llama'); S.say([['Gael', 'La grieta del techo sigue teniendo forma de perro.']]); },
    tick: (S, dt) => { if ((S.ring -= dt) <= 0) { S.ring = 3.2; S.G.audio?.play?.('ui', { pitch: 1.5, volume: 0.6 }); S.G.missions._later2(0.26, () => S.G.audio?.play?.('ui', { pitch: 1.5, volume: 0.6 })); } },
    leave: (S) => document.body.classList.remove('sr-llama') || S.say([['Nadia', '¿Vivo?'], ['Gael', '¿Qué hora es?'], ['Nadia', 'La de venir a verme. Te he dejado en la puerta el coche de tu padre. Si se lo pides bien, arranca.'], ['Gael', '¿Y si se lo pido mal?'], ['Nadia', 'Me llamas y te cobro la grúa. Y tráete eso. No me hagas decir por teléfono qué es eso.']]) },
  { id: 'pieza', text: () => 'Mira la {pieza} que hay en la mesa', done: (S) => S.seen || !S.room(), at: (S) => S.piston?.at },
  { id: 'desayuno', text: () => 'Desayuna algo: abre la {nevera} o baja a un bar', done: (S) => S.ate, leave: (S) => S.say([['Gael', 'Leche, huevos, un tomate. Alguien ha hecho la compra y no lo va a reconocer.']]) },
  { id: 'calle', text: () => 'Baja a la {calle}', done: (S) => !S.G.world.space, at: (S) => S.exitSpot(), leave: (S) => S.porter() },
  { id: 'portera', text: () => 'Habla con {Paquita}, la portera', done: (S) => S.talked && !S.wait || S.away(26), at: (S) => S.ped?.position },
  { id: 'coche', text: () => 'Sube al {Tronador} de tu padre', done: (S) => S.G.player.vehicle && !S.G.player.vehicle.ext, at: (S) => S.G.vehicles.homeCar?.position, leave: (S) => { const v = S.G.player.vehicle, can = S.G.vida.flags.can; if (v && !can) v.fuel = Math.min(S.G.vida.fuel(v), 16); S.say([['Gael', can ? 'Medio depósito. Paquita, Paquita.' : 'En reserva. Como lo llevaba él. Decía que así corría menos peso.']]); } },
  { id: 'surtidor', text: () => 'Llena el depósito en un {surtidor}: para al lado y pulsa G', done: (S) => S.full || S.fueled(), at: (S) => S.pump(), leave: (S) => S.say([['Gael', 'El surtidor suena mejor que el motor. Vamos a ver a Nadia.']]) },
];
class Morning {
  constructor(G) { this.G = G; this.i = -1; G.events.on('vida:phone', () => { this.phone = true; if (this.on && this.i === 0) G.missions._later2(0.35, () => G.vida.phone(false)); }); G.events.on('vida:eat', () => { this.ate = true; }); G.events.on('vida:full', () => { this.full = true; }); }
  start() {
    const G = this.G, I = G.interiors, V = G.vida; this.stop(); this.i = -1; this.phone = this.ate = this.talked = this.wait = this.full = this.seen = this.hint = false; V.food = 24; V.rest = 100; G.time.hour = 9.1; V._h = null;
    for (const k of ['mover', 'piso', 'casa', 'coche', 'marisol']) G.intro?.guide?.add?.(k); // the prologue tells these things itself
    I.forceExit(); if (I.enter('safehouse', { instant: true, at: [1.3, 5.2, Math.PI] })) { G.fade?.(1, 0); G.fade?.(0, 1.6); G.cameraRig?.snapBehind?.(); if (I.room) { I.room.greet = 0; this.lay(); } }
    this.on = true; this.next(); G.hud?.bigMessage?.('JUEVES', 'Apartamentos Miramar, 9:06', 3600, { noDesat: true, color: '#ffb347' });
  }
  stop() { this.clear(); document.body.classList.remove('sr-llama'); if (this.ped && !this.ped.removed) { this.ped.persistent = false; this.ped.controller = null; this.G.npcs.remove(this.ped); } this.ped = null; if (this.on) { this.on = false; this.G.vida.goal = null; const T = this.G.missions?.tStory; if (T) T.hidden = false; } }
  next() { const o = MORNING[this.i]; o?.leave?.(this); this.i++; const s = MORNING[this.i]; if (!s) { this.end(); return; } s.enter?.(this); }
  end() { this.G.vida.flags.home = 'Seis años fuera y el piso de mi padre está igual. Eso es lo raro: alguien ha estado pagando para que estuviera igual.'; this.stop(); try { this.G.save?.(); } catch (e) { /* the next bed will do */ } }
  say(L) { this.G.missions?._say?.(L); }
  /** Paquita is within reach and has not been spoken to: the G is for her, not for the door behind. */
  asks() { const q = this.ped, p = this.G.player.position; return this.on && MORNING[this.i]?.id === 'portera' && !!q && !this.talked && hyp(q.position.x - p.x, q.position.z - p.z) < 2.6; }
  room() { return this.G.world.space?.id === 'safehouse'; }
  exitSpot() { const d = this.G.world.doorById('safehouse'); return d ? { x: d.ox, z: d.oz } : null; }
  pump() { const p = this.G.player.position; let b = null, bd = 1e9; for (const q of this.G.vida.pumps) { const d = hyp(q.x - p.x, q.z - p.z); if (d < bd) { bd = d; b = q; } } return b; }
  fueled() { const v = this.G.player.vehicle; return !!v && !v.ext && this.G.vida.fuel(v) > 70; }
  away(r) { const d = this.G.world.doorById('safehouse'), p = this.G.player.position; return hyp(d.x - p.x, d.z - p.z) > r; }
  // the piece that came in the parcel, on the dining table: model of engines.js, or a plainer one turned here
  lay() {
    const G = this.G, I = G.interiors, p = I.toWorld(I.room.door, -0.48, 0.8, 3.82), g = ENGINES.buildPiston({ mark: false }); g.rotation.set(0, 0.6, HP, 'YXZ'); g.position.set(p.x, p.y + 0.042, p.z); G.scene.add(g); // on its side
    // stamped by hand: the M of the Monteros, with the nick of the punch on its last leg, and the month of the casting on the skirt
    const stamp = (w, h, f) => new THREE.MeshStandardMaterial({ map: canvasTexture(w, h, (c) => { c.clearRect(0, 0, w, h); c.lineCap = c.lineJoin = 'round'; for (const [o, k] of [[3, 'rgba(255,255,255,.75)'], [0, '#26221f']]) { c.strokeStyle = c.fillStyle = k; c.save(); c.translate(0, o); f(c); c.restore(); } }), transparent: true, roughness: 0.6, metalness: 0.2, polygonOffset: true, polygonOffsetFactor: -2 });
    g.add(new THREE.Mesh(new THREE.PlaneGeometry(0.046, 0.046).rotateX(-HP).rotateY(Math.PI).translate(0, 0.0368, 0), stamp(256, 256, (c) => { c.lineWidth = 17; c.beginPath(); c.moveTo(56, 204); c.lineTo(66, 58); c.lineTo(128, 146); c.lineTo(190, 58); c.lineTo(200, 204); c.moveTo(196, 150); c.lineTo(226, 138); c.stroke(); })),
      new THREE.Mesh(new THREE.CylinderGeometry(0.0409, 0.0409, 0.017, 12, 1, true, -0.42, 0.84).translate(0, -0.012, 0), stamp(256, 128, (c) => { c.font = '700 84px "Barlow Condensed",Arial'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('F · 06', 128, 66); })));
    this.piston = { g, y: g.position.y, at: { x: p.x, z: p.z, y: 501, space: 'safehouse' } }; this.use = I.addUse({ x: -0.8, z: 4.0, r: 1.75, label: 'mirar la pieza', fn: () => this.look() });
  }
  // he lifts it: the crown with the mark first, then the skirt and the date
  look() {
    const G = this.G, M = G.missions, P = this.piston; if (!P || M._seq || M.run) return; this.seen = true; G.interiors.removeUse(this.use); this.use = null; const g = P.g, p = g.position, h = G.player.heading, s = Math.sin(h), c = Math.cos(h), v = new THREE.Vector3(), l = new THREE.Vector3(), S = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
    this.say([['Gael', 'Pistón. Aluminio forjado. Ochenta y dos de diámetro.', 3000], ['Gael', 'La eme. Con una rayita de más en la última pata.', 3000], ['Gael', 'Y la fecha. Cero seis. Junio. De este año.', 3200], ['Gael', 'El taller ardió hace seis.', 2800]]); G.audio?.play?.('page', { volume: 0.4 }); G.player.setModelVisible?.(false);
    M._startSeq({ t: 0, update: (dt) => { const t = M._seq.t += dt, e = S(0, 1.4, t), f = S(6, 7.7, t), d = 0.4 - t * 0.006; p.y = P.y + e * 0.3; g.rotation.set(e * (-1.2 + f * 1.5), 0.6 + (h - 0.6) * e + (Math.sin(t * 0.5) * 0.3 + f * Math.PI) * e, HP * (1 - e)); v.set(p.x - s * d + c * 0.03, p.y + 0.06, p.z - c * d - s * 0.03); l.set(p.x, p.y - 0.012, p.z); G.cameraRig.setCinematic(v, l, 28, t < 0.05); return t > 12.6 || t > 0.8 && M._missionPressed(); },
      finish: () => { p.y = P.y; g.rotation.set(0, 0.6, HP); G.player.setModelVisible?.(true); G.hud?.clearSubtitles?.(); } });
  }
  clear() { if (this.use) { this.G.interiors?.removeUse?.(this.use); this.use = null; } const P = this.piston; if (!P) return; this.piston = null; P.g.removeFromParent(); P.g.traverse((o) => { o.geometry.dispose(); o.material.map?.dispose(); o.material.dispose(); }); }
  // the side of the door where Nadia is not waiting
  side(d) { const m = this.G.missions.places?.m_marisol_safe; if (!m) return 2.4; const c = Math.cos(d.heading), s = Math.sin(d.heading); return (m.x - d.x) * c - (m.z - d.z) * s > 0 ? -2.6 : 2.6; }
  porter() {
    const G = this.G, d = G.world.doorById('safehouse'), s = Math.sin(d.heading), c = Math.cos(d.heading); this.clear();
    this.ped = G.npcs.spawnPed(d.x + s * 2.6 + c * this.side(d), d.z + c * 2.6 - s * this.side(d), { arch: 'elder', look: G.missions.contactLook('remedios'), persistent: true, idle: 'sweep', heading: d.heading }); if (this.ped) this.ped.controller = () => {};
  }
  talk() {
    const G = this.G, V = G.vida, I = G.interiors, M = G.missions; if (this.talked) return; this.talked = this.wait = true; G.npcs.faceTo?.(this.ped, G.player.position.x, G.player.position.z); G.npcs.setIdle?.(this.ped, 'stand');
    const L = [['Paquita', 'Los pies.'], ['Gael', 'Buenos días, Paquita.'], ['Paquita', 'Este piso lo ha pagado un sobre. Seis años. El día uno, por debajo de mi puerta, sin remite y oliendo a queroseno.'], ['Paquita', 'En agosto no vino. Y yo por un sobre no me preocupo, pero me preocupé.']];
    M._cutscene(L, () => { if (!this.on) return; const end = (f) => () => { I.closeMenu(); this.wait = false; f(); };
      I.menu('PAQUITA', '¿Qué le contestas?', [
        { label: 'Septiembre lo pago yo. ¿Le subo esas bolsas?', desc: 'Echar una mano', act: end(() => { V.rel.remedios = 2; V.flags.can = 1; V.rest -= 6; const c = G.vehicles.homeCar; if (c) V.refuel(c, 24); this.say([['Paquita', 'Al tercero. Y le he hecho echar un bidón al coche. Su padre iba siempre en reserva, en todo.']]); }) },
        { label: '¿Guarda alguno de esos sobres?', desc: 'Preguntar', act: end(() => { V.rel.remedios = 1; this.say([['Paquita', 'Yo no guardo la basura. El último está en el cajón de las llaves, planchado.'], ['Gael', '¿Qué pone?'], ['Paquita', 'Nada. Pero huélalo.']]); }) },
        { label: 'Yo no he pedido que me guarden ningún piso', desc: 'Cortar', act: end(() => { V.rel.remedios = -1; this.say([['Paquita', 'Ni yo que me traigan un inquilino. Los pies, le he dicho.']]); }) }]); }, { cast: { Paquita: this.ped } });
  }
  update(dt) {
    if (!this.on) return; const G = this.G, M = G.missions; if (M.run || M.storyIndex > 0) { this.stop(); return; } if (G.state.phase !== 'playing') return; const s = MORNING[this.i]; if (!s) return; if (M.tStory) M.tStory.hidden = this.i < 5; s.tick?.(this, dt); if (this.piston && !this.room()) this.clear();
    if (this.wait && !G.state.uiOpen && !M.cut) this.wait = false; // the menu was closed without an answer
    G.vida.goal = { text: s.text(this), at: s.at?.(this) || null }; if (this.asks()) { G.hud?.prompt?.('G', 'Hablar con {Paquita}'); if (G.input.action('interact')) { G.input.consume('interact'); this.talk(); } }
    if (s.done(this) && !G.state.uiOpen) this.next();
  }
}

// ================================================================================================ the jobs
const TX = { teal: '#14b8a6', gold: '#ffd23f' };
const wait = (M, sec, fn) => M._later2(sec, fn);
// scenes and fades always clear the sky: the storm comes back as soon as the job goes on
const storm = (G) => { if (G.gfx && G.gfx.weather.kind !== 'shower') { G.gfx.weatherLock = false; G.gfx.setWeather('shower', { seconds: 1200, instant: true }); } };

// ------------------------------------------------------------------------------------------------ 25 · Se abre
function traspaso(M, run) {
  const G = M.G, V = G.vida, W = G.world; let stage = '', t = 0, v = null, boxes = [], door = null, bought = false, off = null;
  const go = (s) => { stage = run.stage = s; t = 0; }, home = M.places.garage || W.places.garage;
  const near = () => { const s = W.places.safehouse; let b = null, bd = 1e9; for (const d of W.doors) { if (d.kind !== 'local' || !W.isSidewalk(d.x + Math.sin(d.heading) * 5, d.z + Math.cos(d.heading) * 5)) continue; const q = hyp(d.x - s.x, d.z - s.z); if (q > 25 && q < bd) { bd = q; b = d; } } return b; };
  return {
    intro: [['Nadia', 'He pagado la señal de un local.'], ['Gael', '¿Para quién?'], ['Nadia', 'A tu nombre. A nombre del que se va no alquila nadie.'], ['Gael', 'No he dicho que me quede.'], ['Nadia', 'Tampoco has dicho que te vayas. Y mira que es una frase corta.'], ['Nadia', 'Berta te deja la Dromedario. Tus cosas caben en cuatro cajas, Gael. Las he contado dos veces.']],
    start() { V.flags.freeUnit = 1; const r = V._road(home.x, home.z); v = M._spawnVeh('pickup', r.x, r.z, r.h, { color: '#c8763a' }); if (v) { v.fuel = 80; v.locked = false; v.arrowY = 2.9; } door = near(); if (!door || !v) { M._failStory('El local ya tenía otra señal encima'); return; }
      const k = W.randomSidewalkPoint({ x: home.x, z: home.z }, 30) || home; boxes = [[0, 0, 0], [0.55, 0, 0], [0.27, 0.365, 0], [1.1, 0, 0.1]].map(([a, y, b]) => { const q = G.physics.add({ kind: 'carton', x: k.x + a, y: 0.335 + y, z: k.z + b, sleep: true }); q.job = true; return q; }); off = G.events.on('vida:unit', () => { bought = true; }); go(run.from ? 'viaje' : 'carga'); if (run.from) for (const b of boxes) { b.p.set(v.position.x, 1.4, v.position.z - 1.6); b.on = null; G.physics._load(b, v, 9); } },
    update(dt) {
      t += dt; if (!stage || stage === 'fin') return; if (!M._vehOk(v)) { M._failStory('Berta te había prestado la Dromedario. Prestado'); return; } const on = boxes.filter((b) => b.on === v).length, P = G.player;
      if (stage === 'carga') { M._goldTarget = G.physics.held || on >= 4 ? v : null; const b = boxes.find((q) => q.on !== v && q !== G.physics.held); M.target = G.physics.held ? v.position : b ? b.p : v.position; M.objective = t < 14 && !on ? 'Coge las {cajas} con G y déjalas en la {Dromedario}' : `Carga las cajas en la {Dromedario} · ${on}/4`; if (t > 1) M._sayOnce('cajas', [['Berta', 'Ahí las tienes, en la acera. Una pone «frágil» y otra «Julián, no tocar». Ésa ya la puedes tocar.']]); if (on >= 4) { go('viaje'); M._checkpoint('Camino del local'); M._sayNow([['Berta', 'Ya está todo. Conduce como si llevaras a alguien.']]); } }
      else if (stage === 'viaje') { M._goldTarget = M._playerIn(v) ? null : v; M.objective = `Lleva las cajas al {local} · ${on}/4`; const at = { x: door.ox + Math.sin(door.heading) * 4, z: door.oz + Math.cos(door.heading) * 4 }; if (!on) { M._failStory('Has perdido las cuatro. Hay que tener mano'); return; } if (M._playerIn(v) ? M._goal(at, { r: 9 }) && Math.abs(v.speed) < 1 : false) { run.data.kept = on; go('entra'); M._checkpoint('El local'); M._sayNow([['Gael', on === 4 ? 'Cuatro de cuatro. Y sigue pareciendo vacío.' : `${on} de cuatro. La que falta será la de «frágil».`]]); } if (!M._playerIn(v)) M.target = v.position; }
      else if (stage === 'entra') { M.objective = 'Entra en el local y decide {qué vas a abrir}'; M.target = { x: door.ox, z: door.oz }; M._cp(0, door.ox, door.oz, TX.gold, 1.4); if (bought || V.units.length) { go('fin'); M._hideCps?.(); const u = V.units[0]; V.flags.shop = u.trade; V.rel.marisol = (V.rel.marisol || 0) + 1; wait(M, 5.2, () => { if (M.run === run) M._passStory(run.def.reward, [['Nadia', `«${u.name}». Vale.`], ['Gael', '¿Vale bien o vale mal?'], ['Nadia', 'Vale de que mañana hay que abrir.']], `Se abre · ${u.name}`); }); } }
    },
    cleanup() { off?.(); for (const b of boxes) { b.on = null; G.physics.remove(b); } },
  };
}

// ------------------------------------------------------------------------------------------------ 19 · Libretas mojadas
function lonja(M, run) {
  const G = M.G, V = G.vida, PH = G.physics; let stage = '', t = 0, boat = null, fish = [], patrol = null, heat = 0, i = 0, asked = false; const home = { x: 497, z: 106 }, BUOYS = [{ x: 566, z: 214 }, { x: 652, z: 330 }, { x: 590, z: 458 }];
  const go = (s) => { stage = run.stage = s; t = 0; }; const lamp = new THREE.Group(), buoys = [];
  const mk = (c, r, h, y) => new THREE.Mesh(new THREE.CylinderGeometry(r * 0.7, r, h, 12), new THREE.MeshStandardMaterial({ color: c, roughness: 0.6, emissive: c, emissiveIntensity: 0.25 })).translateY(y);
  const setup = () => { for (const b of BUOYS) { const g = new THREE.Group(); g.add(mk('#ff7a1a', 0.55, 0.9, 0.3), mk('#ffffff', 0.4, 0.3, 0.9), new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), new THREE.MeshBasicMaterial({ color: '#ffe08a' })).translateY(1.35)); g.position.set(b.x, WATER, b.z); lamp.add(g); buoys.push(g); } G.scene.add(lamp); const c = new THREE.Mesh(new THREE.CircleGeometry(1, 28).rotateX(-HP), new THREE.MeshBasicMaterial({ color: '#fff1b8', transparent: true, opacity: 0.2, depthWrite: false, blending: THREE.AdditiveBlending })); c.scale.setScalar(26); patrol = { m: c, a: 0 }; lamp.add(c); };
  return {
    intro: [['Pons', 'Caballero. Anoche entró alguien en la pescadería y me dejó el hielo por el suelo.'], ['Gael', '¿Qué buscaban?'], ['Pons', 'Mis libretas. Veinte años de puerto: quién paga, quién cobra y a cuánto estaba la gamba.'], ['Gael', '¿Y las encontraron?'], ['Pons', 'Están en tres nasas, fondeadas ahí fuera. Yo hago pescado con cosas dentro, ya lo sabe.'], ['Pons', 'Coja La Paciencia. Despacio, que hay una patrullera con foco y la discreción va por nudos.']],
    start() { M._fadeTo(() => { G.interiors?.forceExit?.(); const s = G.boats.slots.find((q) => q.type === 'pesquero'); if (s?.v && !s.v.removed) G.vehicles.remove(s.v); boat = G.boats.spawn('pesquero', home.x + 8, home.z + 6, HP); if (boat) { boat.keep = true; if (s) s.v = boat; M._board(boat); } setup(); i = run.from?.data.i || 0; if (i && boat) { const b = BUOYS[i - 1]; boat.position.set(b.x + 9, boat.y, b.z); } go(i >= 3 ? 'vuelve' : 'nasas'); }, { hour: 22.6, title: 'LIBRETAS MOJADAS', sub: 'Tres boyas, un foco y poco motor' }); },
    update(dt) {
      t += dt; if (!stage || stage === 'fin') return; if (!M._vehOk(boat)) { M._failStory('La Paciencia se ha hundido. Pons ha pedido un minuto de silencio'); return; } const p = boat.position, tm = G.time.t; for (let k = 0; k < 3; k++) { const g = buoys[k]; g.visible = k >= i; g.position.y = WATER + Math.sin(tm * 1.3 + k) * 0.14; g.rotation.z = Math.sin(tm * 0.9 + k * 2) * 0.12; }
      patrol.a += dt * 0.16; const px = 610 + Math.sin(patrol.a) * 88, pz = 330 + Math.sin(patrol.a * 1.7 + 1) * 150; patrol.m.position.set(px, WATER + 0.08, pz); const lit = hyp(p.x - px, p.z - pz) < 26, loud = Math.abs(boat.speed) > 7.5; heat = clamp(heat + (lit ? dt * (loud ? 0.42 : 0.2) : -dt * 0.12), 0, 1); patrol.m.material.color.set(heat > 0.5 ? '#ff6a4a' : '#fff1b8'); if (lit) M._sayOnce('foco', [['Patrullera', 'Embarcación sin luces, identifíquese. Y encienda las luces.']]); if (heat >= 1) { M._failStory('La patrullera se ha quedado con las nasas'); return; }
      if (!M._playerIn(boat)) { M.objective = 'Vuelve a {La Paciencia}'; M.target = p; M._goldTarget = boat; return; } M._goldTarget = null; const danger = heat > 0.05 ? ` · Alerta ${M._bar(heat, 6)}` : '';
      if (stage === 'nasas') { const b = BUOYS[i], d = hyp(p.x - b.x, p.z - b.z); M.target = b; M.objective = `Recoge la {nasa ${i + 1}} de 3${danger}`; if (d < 7.5 && Math.abs(boat.speed) < 4) { i++; G.audio?.play?.('splash', { position: p, volume: 0.6 }); M._checkpoint(`Nasa ${i}`, { i }); M._say([[['Gael', 'Pesa más que una nasa llena.'], ['Pons', 'No las abra al aire, que se les va la tinta. Es sepia.'], ['Gael', 'Se ha abierto sola, Pons. Bueno. La he abierto.']][i - 1]]); if (i >= 3) go('decide'); } }
      else if (stage === 'decide') { M.objective = 'Lee lo que hay en la {nasa}'; if (t > 4.5 && !asked) { asked = true; M._ask({ who: 'Libreta 9, julio de hace seis años', text: '«Aldana, para el subinspector C.: encimera, horno y campana». Y doce nombres más. ¿A quién se las llevas?', options: [{ id: 'ruiz', label: 'A Pons.', sub: 'Son suyas' }, { id: 'quiroga', label: 'A la comisaria Arce.', sub: 'Es de las que cuentan páginas' }], onPick: (o) => { const id = o?.id || o; V.flags.lonja = id; V.rel[id === 'ruiz' ? 'ruiz' : 'quiroga'] = 2; M._checkpoint('De vuelta al muelle', { i: 3 }); go('vuelve'); } }); } }
      else if (stage === 'vuelve') { const q = V.flags.lonja === 'quiroga'; M.objective = `Lleva las nasas al {embarcadero}, donde espera ${q ? 'Arce' : 'Pons'}${danger}`; if (M._goal({ x: home.x, z: home.z + 1 }, { r: 9 }) && Math.abs(boat.speed) < 2) { go('fin'); const L = q ? [['Arce', 'Esto está mojado.'], ['Gael', 'Estaba en el mar.'], ['Arce', 'Entonces lo ha encontrado paseando por la orilla.'], ['Gael', 'Lo he encontrado paseando por la orilla.'], ['Arce', 'No le estoy dando las gracias, Montero. Le estoy no deteniendo.']] : [['Pons', '¿Las ha leído?'], ['Gael', 'Sólo la parte de la cocina.'], ['Pons', 'Esa hoja se la regalo. Arránquela por la línea de puntos. El resto, entre usted y yo, es pescado.'], ['Pons', 'Y llévese una lubina. Pesa lo que pesa un favor.']]; let at = null; const dry = (x, z) => !G.world.isWater(x, z) && M._free(x, z, 0.6);
        M._fadeTo(() => { const s = M._findSpot(home.x, home.z - 3, dry, 40, 1), k = M._findSpot(s.x + 1.9, s.z - 0.6, dry, 8, 0.6); G.player.exitVehicle(true); G.player.teleport(s.x, G.world.groundHeightAt?.(s.x, s.z) || 0, s.z, Math.atan2(k.x - s.x, k.z - s.z)); at = { ...k, y: G.world.groundHeightAt?.(k.x, k.z) || 0 }; G.cameraRig?.snapBehind?.(); }, { then: () => M._meet(q ? 'quiroga' : 'ruiz', at, L, () => M._passStory(q ? 6000 : 9000, [], q ? 'Libretas mojadas · Las tiene Arce' : 'Libretas mojadas · Las tiene Pons')) }); } }
    },
    cleanup() { M._askClose?.(); if (boat) boat.keep = false; lamp.removeFromParent(); lamp.traverse((o) => { o.geometry?.dispose(); o.material?.dispose?.(); }); },
  };
}

// ------------------------------------------------------------------------------------------------ 14 · La prueba
function curva(M, run) {
  const G = M.G, V = G.vida, W = G.world; let stage = '', t = 0, car = null, i = 0, rival = null, R = [], left = 0, ghost = 0; const go = (s) => { stage = run.stage = s; t = 0; };
  // a loop of long straights and corners taken from the road graph: twelve crossings of the east side
  const route = () => { const X = [385, 385, 385, 240, 240, 80, 80, 0, 0, 160, 160, 320, 385], Z = [80, -80, -240, -240, -320, -320, -160, -160, 80, 80, 240, 240, 240]; return X.map((x, k) => { const n = W.nearestNode?.(x, Z[k]) || { x, z: Z[k] }; return { x: n.x, z: n.z }; }).filter((p, k, L) => !k || hyp(p.x - L[k - 1].x, p.z - L[k - 1].z) > 30); };
  return {
    intro: [['Irene', 'Aldana Motor busca piloto de pruebas. Han venido once. Siguen buscando.'], ['Gael', '¿Qué hay que hacer?'], ['Irene', 'Seguirme. De noche y con el suelo mojado. Correr ya sé que corres: quiero ver dónde frenas.'], ['Gael', '¿Y si gano?'], ['Irene', 'Entonces lo querré ver otra vez, más despacio.'], ['Irene', 'Elena Aldana hacía esta vuelta sin levantar el pie. Yo lo levanto en dos sitios. Pregúntame cuáles cuando acabemos.']],
    start() { R = route(); i = run.from?.data.i || 0; M._fadeTo(() => { const a = i ? R[i - 1] : { x: R[0].x, z: R[0].z + 90 }, b = R[i], h = Math.atan2(b.x - a.x, b.z - a.z), sx = Math.cos(h), sz = -Math.sin(h); car = M._spawnVeh('spider', a.x + sx * 2.6, a.z + sz * 2.6, h, { color: '#e8443a' }); if (car) { car.fuel = 100; M._board(car); } rival = M._spawnVeh('sports', a.x - sx * 2.8, a.z - sz * 2.8, h, { color: '#1f2226', driver: 'script', locked: true }); if (rival) { rival.name = 'Irene Vidal'; rival.arrowY = 2; let k = i; rival.k = () => k; rival.autopilot = (c, dt) => { if (stage === 'salida' || !stage) { c.ctrl.brake = 1; c.ctrl.accel = 0; return; } const q = R[Math.min(k, R.length - 1)]; G.vehicles.driveToward(c, q.x, q.z, dt); const top = 21 + clamp((i - k) * 5, -9, 7); if (c.speed > top) { c.ctrl.accel = 0; c.ctrl.brake = Math.max(c.ctrl.brake, clamp((c.speed - top) * 0.12, 0, 0.6)); } if (hyp(c.position.x - q.x, c.position.z - q.z) < 15) k++; }; } go('salida'); }, { hour: 21.4, title: 'LA PRUEBA', sub: 'Asfalto mojado: frena antes, gira después' }); },
    update(dt) {
      t += dt; if (!stage || stage === 'fin') return; storm(G); if (!M._vehOk(car)) { M._failStory('El Levante es de Berta. Era de Berta'); return; }
      if (stage === 'salida') { car.velocity.multiplyScalar(0); const n = 3 - Math.floor(t); M.objective = 'Salida'; if (n !== left && n > 0) { left = n; G.hud?.bigMessage?.(String(n), '', 700, { noDesat: true, noBars: true }); G.audio?.play?.('ui', { pitch: 1 }); } if (t > 3) { go('corre'); M._sayOnce('levante', [['Berta', 'Ese Levante lo montó tu padre. Yo no te digo nada. Te digo que lo montó tu padre.']]); G.hud?.bigMessage?.('¡YA!', '', 800, { noDesat: true, noBars: true, color: '#3ddc84' }); M._timerStart(run.from ? 150 : 210, 'LLUVIA', () => M._failStory('Irene ya está cenando. El puesto sigue libre')); } return; }
      if (!M._playerIn(car)) { ghost += dt; M.objective = 'Vuelve al {Levante}'; M.target = car.position; if (ghost > 15) M._failStory('Has aparcado en mitad de una carrera'); return; } ghost = 0; const q = R[i], k = rival?.k?.() ?? 0; M.target = q; M._cp(0, q.x, q.z, TX.gold, 8); if (R[i + 1]) M._cp(1, R[i + 1].x, R[i + 1].z, TX.teal, 5);
      const ahead = i > k || i === k && rival && hyp(car.position.x - q.x, car.position.z - q.z) < hyp(rival.position.x - q.x, rival.position.z - q.z); M.objective = `Curva {${i + 1}} de ${R.length} · Vas ${ahead ? '{primero}' : 'segundo'}`; if (i === 4) M._sayOnce('frena', [['Irene', 'Has frenado cuatro metros tarde.']]); if (i === 8) M._sayOnce('frena2', [['Irene', 'Cinco. ¿Es una táctica?']]);
      if (hyp(car.position.x - q.x, car.position.z - q.z) < 14) { i++; G.audio?.play?.('pickup'); if (i === 5 || i === 9) M._checkpoint(`Curva ${i}`, { i }); if (i >= R.length) { M._timerStop(); go('fin'); const win = (rival?.k?.() ?? 0) < R.length; V.flags.norma = win ? 'gana' : 'pierde'; V.rel.norma = (V.rel.norma || 0) + (win ? 2 : 1); V.rel.valcarcel = (V.rel.valcarcel || 0) + 1; G.gfx?.setWeather?.('clear'); const c = car, x = c.position.x, z = c.position.z, foot = (dx, dz) => M._findSpot(x + dx, z + dz, (a, b) => M._walkable(a, b), 24, 1); c.velocity.set(0, 0, 0); if (rival) { G.vehicles.remove(rival); rival = null; }
        M._fadeTo(() => { const s = foot(5, 5); c.velocity.set(0, 0, 0); G.player.exitVehicle(true); G.player.teleport(s.x, 0, s.z, 0); run.data.s = s; }, { hold: 0.7, then: () => { const s = run.data.s, q = foot(s.x - x + 1.9, s.z - z + 1.5), ir = M._spawnPed(q.x, q.z, { kind: 'ped', look: M.contactLook('norma'), idle: 'armsCrossed' }); if (ir) { ir.controller = () => {}; G.npcs.faceTo?.(ir, s.x, s.z); run.data.met = [ir]; }
          M._meet('valcarcel', foot(s.x - x - 0.6, s.z - z + 2.4), [
            ['Irene', win ? 'Me has ganado. Repítelo despacio, que quiero odiarlo bien.' : 'Once metros. Has perdido por once metros. Nadie se había quedado tan cerca.'],
            ['Víctor', 'Frenas como montabas en bici. Cuando ya no hay remedio.'],
            ['Gael', 'Los ruedines me los quitaste tú.'],
            ['Víctor', 'Un domingo. Tu padre decía que era pronto. Te solté en la cuesta y no miraste atrás ni una vez.'],
            ['Víctor', 'Yo estuve una semana sin dormir.'],
            ['Gael', '¿Sabes quién soy y me das trabajo?'],
            ['Víctor', 'Al revés, Gael. El lunes a las ocho. ¿Has comido?'],
          ], () => M._fadeTo(null, { then: () => M._passStory(win ? run.def.reward : run.def.reward / 2, [['Irene', 'Los dos sitios donde levanto el pie. No me lo has preguntado.'], ['Gael', '¿Cuáles son?'], ['Irene', 'La última antes del faro. Las dos veces es la última antes del faro.']], win ? 'La prueba · Primero' : 'La prueba · Segundo, por once metros') }), { who: ir ? { Irene: ir } : null }); } });
        if (c) { c.persistent = true; c.locked = false; } } }
    },
    cleanup() { G.gfx?.setWeather?.('clear'); if (rival) G.vehicles.remove(rival); },
  };
}

// ------------------------------------------------------------------------------------------------ 20 · Temporal
function temporal(M, run) {
  const G = M.G, V = G.vida, W = G.world, N = G.npcs, H = W.places.hospital; let stage = '', t = 0, car = null, L = [], got = 0, saved = run.from?.data.saved || 0, sea = null, girl = null; const go = (s) => { stage = run.stage = s; t = 0; };
  const FOLK = [['Onofre', 'worker', '¡El taxi flota! ¡Por fin le encuentro una pega al motor!'], ['Sami', 'casual', 'Estoy bien. Estoy sumergido hasta la rodilla, que médicamente no es nada. ¿Verdad que no es nada?', 'chispa'], ['Quique', 'casual', 'Eran ocho sopas. A domicilio. Ya han llegado, supongo.']];
  const spot = (x, z) => { const s = W.randomSidewalkPoint({ x, z }, 60) || { x, z }; return { x: s.x, z: s.z }; };
  return {
    intro: [['Arce', 'Tengo dos coches, nueve agentes y el paseo marítimo bajo el agua.'], ['Gael', '¿Y Cobos?'], ['Arce', 'De baja. Dice que se le ha inundado la cocina.'], ['Arce', 'Necesito a alguien que conduzca bien. De lo demás ya hablaremos, que también lo tengo apuntado.'], ['Gael', '¿Qué coche me da?'], ['Arce', 'El alto. Tres personas, el hospital y me lo devuelve. Firme aquí. No, eso es por el coche. Por usted ya he firmado yo.']],
    start() { M._fadeTo(() => { G.interiors?.forceExit?.(); const s = W.places.policeStation, r = V._road(s.x, s.z); car = M._spawnVeh('pickup', r.x, r.z, r.h, { color: '#e9e5da' }); if (car) { car.fuel = 100; M._board(car); } if (saved >= 3) { go('mar'); return; } L = [spot(330, -60), spot(340, 150), spot(330, 330)].map((p, k) => { const f = FOLK[k], ped = M._spawnPed(p.x, p.z, { arch: f[1], look: f[3] && M.contactLook(f[3]), idle: 'wave', persistent: true }); if (ped) { ped.controller = () => {}; ped.arrowY = 2.4; } return { p, ped, f, in: false }; }); go('ciudad'); }, { hour: 18.2, title: 'TEMPORAL', sub: 'Avisos en Playa Coral y en el paseo' }); },
    update(dt) {
      t += dt; if (!stage || stage === 'fin') return; storm(G); const P = G.player;
      if (stage === 'ciudad') { if (!M._vehOk(car)) { M._failStory('Había firmado usted por el coche'); return; } const next = L.filter((q) => !q.in); if (!next.length) { go('hospital'); M._sayNow([['Gael', 'Dos delante y uno detrás. El de detrás, que cante, y así sé que sigue.']]); return; } const pp = M._ppos(), b = next.reduce((a, c) => (M._dist(a.p, pp) < M._dist(c.p, pp) ? a : c)); M.target = b.p; M.objective = `Recoge a {los atrapados} por el agua · ${3 - next.length}/3`; M._cp(0, b.p.x, b.p.z, TX.teal, 3); if (M._playerIn(car) && M._dist(car.position, b.p) < 9 && Math.abs(car.speed) < 1.2) { b.in = true; got++; if (b.ped) M._drop(b.ped); G.audio?.play?.('door'); M._say([[b.f[0], b.f[2]]]); } }
      else if (stage === 'hospital') { if (!M._vehOk(car)) { M._failStory('Los tres han llegado al hospital. En otro coche'); return; } M.objective = 'Llévalos al {Hospital San Rafael}'; if (car._crashD > 160 && G.vehicles.t - (car._crashT ?? -9) < 0.2) M._sayOnce('golpe', [['Onofre', '¡Con cariño, hombre! ¡Que llevas a un profesional del volante detrás, cantando!']]); if (M._goal({ x: H.x, z: H.z }, { r: 11 }) && M._playerIn(car) && Math.abs(car.speed) < 1) { saved = 3; go('mar'); M._checkpoint('La moto de agua', { saved: 3 }); M._sayNow([['Arce', 'Queda una. En una colchoneta, delante del muelle. El helicóptero no despega con esto.'], ['Gael', '¿Una qué?'], ['Arce', 'Nueve años.']]); } }
      else if (stage === 'mar') { if (!sea) { const m = W.places.marina; sea = G.boats.list.find((b) => b.type === 'motoagua' && !b.sinking && hyp(b.position.x - m.x, b.position.z - m.z) < 40) || G.boats.spawn('motoagua', 494, 88.6, -HP); if (sea) sea.keep = true; girl = { x: 604, z: 246, m: new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.22, 2), new THREE.MeshStandardMaterial({ color: '#ffd23f' })) }; G.scene.add(girl.m); girl.ped = M._spawnPed(girl.x, girl.z, { y: -0.35, arch: 'swimmer', idle: 'wave', persistent: true }); if (girl.ped) girl.ped.controller = () => {}; }
        const y = WATER + 0.12 + Math.sin(G.time.t * 1.6) * 0.22; girl.x += Math.sin(G.time.t * 0.2) * dt * 0.6; girl.z += dt * 0.5; girl.m.position.set(girl.x, y, girl.z); if (girl.ped) { girl.ped.position.set(girl.x, y + 0.1, girl.z); girl.ped.groundY = y + 0.1; } if (!M._playerIn(sea)) { M.objective = 'Coge la {moto de agua} del embarcadero'; M.target = sea.position; M._goldTarget = sea; if (!M._vehOk(sea)) M._failStory('La moto de agua se ha parado en el peor sitio'); return; } M._goldTarget = null; M.target = girl; M.objective = 'Acércate {despacio} a la colchoneta'; const d = hyp(sea.position.x - girl.x, sea.position.z - girl.z); if (d < 5 && Math.abs(sea.speed) > 9) { M._failStory('Demasiado rápido: la ola la ha tirado. La ha recogido un pesquero'); return; } if (d < 4.6 && Math.abs(sea.speed) < 5) { M._drop(girl.ped); girl.ped = null; girl.m.visible = false; go('vuelve'); M._checkpoint('A la orilla', { saved: 3 }); M._sayNow([['Niña', '¿Eres policía?'], ['Gael', 'Mecánico.'], ['Niña', '¿Y esto lo sabes llevar?'], ['Gael', 'Hace ruido. Si hace ruido, me apaño.']]); } }
      else if (stage === 'vuelve') { M.objective = 'Llévala a la {playa}'; if (!M._vehOk(sea)) { M._failStory('Os ha recogido un pesquero. A los dos'); return; } M.target = { x: 474, z: 200 }; M._cp(0, 474, 200, TX.gold, 9); if (sea.position.x < 484) { go('fin'); V.rel.quiroga = (V.rel.quiroga || 0) + 2; V.flags.temporal = 1; if (sea) sea.keep = false; M._passStory(run.def.reward, [['Arce', 'Cuatro personas. En el informe he puesto «un particular».'], ['Gael', 'Está bien así.'], ['Arce', 'No está bien. Está corto. Un día voy a escribir un informe con todas las páginas, Montero. Vaya haciéndose a la idea.']]); } }
    },
    cleanup() { G.gfx?.setWeather?.('clear'); for (const q of L) if (q.ped && !q.ped.removed) M._drop(q.ped); if (girl) { if (girl.ped && !girl.ped.removed) M._drop(girl.ped); girl.m.removeFromParent(); girl.m.geometry.dispose(); girl.m.material.dispose(); } if (sea) sea.keep = false; },
  };
}

// ------------------------------------------------------------------------------------------------ 26 · Inventario
function inventario(M, run) {
  const G = M.G, V = G.vida, W = G.world; let stage = '', t = 0, k = 0, asked = false; const go = (s) => { stage = run.stage = s; t = 0; }, F = V.flags;
  const VISIT = [
    ['al {Taller Quintana}', () => W.places.garage, 'tito', () => [['Berta', F.norma === 'gana' ? 'Irene Vidal ha venido a ver el Levante. Le ha dado una vuelta entera y se ha ido sin decir nada. De ella, eso es una declaración.' : 'Irene Vidal te ha traído un croquis. Los once metros los perdiste en la tercera, dice. Con flechas.'],
      ['Berta', F.nave === 'papeles' ? 'Y el chico de la nave barre aquí desde el lunes. El de las manos. Me dijo que barrer, podía.' : 'Y Nico es mi aprendiz desde el lunes. Rompe mucho. Pero tuerce la cabeza.'],
      ['Berta', F.padre === 'perdona' ? 'Tu padre viene los jueves. Discutimos. El taller suena mejor.' : F.padre ? 'Tu padre pregunta por ti. Le digo que pregunte más cerca.' : 'He movido el armario de las llaves. He pintado la pared de detrás.'], ['Gael', '¿De qué color?'], ['Berta', 'De pared, niño.']]],
    ['a {La Medusa}', () => W.places.club, 'perla', () => [['Olvido', 'Dicen que ha abierto usted un negocio honrado. No se preocupe, no lo repito.'], ...(F.dalia ? [['Olvido', 'La señorita Rey pregunta si da usted crédito. Le he dicho que no. Que da café.']] : []), ['Gael', '¿Le debo algo, doña Olvido?'], ['Olvido', 'Usted, nada. Su padre me debía un baile y lo pagó el sábado. Baila como cuadra las cuentas: tarde, pero exacto.']]],
    ['a la {comisaría}', () => W.places.policeStation, 'quiroga', () => [['Arce', F.lonja === 'quiroga' ? 'Doce detenidos. Las pruebas hubo que secarlas con un secador de pelo. Consta en acta.' : 'Doce detenidos con una sola hoja, arrancada por la línea de puntos. Apareció en mi buzón. Yo no pregunto.'],
      ['Arce', F.victor === 'saca' ? 'Víctor Aldana declara el martes. Ha pedido dos cosas: un abogado, y saber si usted había comido.' : 'El expediente del incendio tiene cuatro páginas. Lo he contado delante de todos. Cuatro.'], ...(F.temporal ? [['Arce', 'La niña de la colchoneta ha mandado un dibujo. Sale usted muy alto.']] : []), ['Arce', 'Váyase a casa, Montero. Es la primera vez que se lo digo a alguien sin que sea una orden.']]]];
  return {
    intro: [['Nadia', '¿Tú sabes qué día es mañana?'], ['Gael', 'Lunes.'], ['Nadia', 'Hace un año que me llegó la última postal. La del carguero verde.'], ['Gael', 'Era la mejor de las tres.'], ['Nadia', 'Haz inventario. Pasa por el taller, por La Medusa y por comisaría. Lo que debes y lo que te deben. Y luego me lo cuentas a mí, que soy la que apunta.']],
    start() { k = run.from?.data.k || 0; go('ronda'); },
    update(dt) {
      t += dt; if (!stage || stage === 'fin') return;
      if (stage === 'ronda') { const v = VISIT[k]; if (!v) { go('final'); return; } const p = v[1](); M.objective = `Pasa por ${v[0]} · ${k}/3`.replace('por al ', 'por el ').replace('por a ', 'por '); if (M._goal({ x: p.x, z: p.z }, { r: 7 }) && Math.abs(G.player.vehicle?.speed || 0) < 4) { k++; go('habla'); M._hideCps(); const pp = M._ppos(), s = M._findSpot(pp.x + 1.6, pp.z + 2.2, (x, z) => M._walkable(x, z), 16, 1); M._meet(v[2], s, v[3](), () => { M._checkpoint(`Visita ${k}`, { k }); go('ronda'); }); } }
      else if (stage === 'final') { const m = M.places.m_marisol; M.objective = 'Vuelve con {Nadia}'; if (M._goal({ x: m.x, z: m.z }, { r: 4 }) && Math.abs(G.player.vehicle?.speed || 0) < 4) { go('habla'); M._hideCps(); const n = M._contactPed('marisol'); M._scene([['Nadia', '¿Y bien?'], ['Gael', 'Debo dos favores, una disculpa y el alquiler.'], ['Nadia', '¿Y qué te deben?'], ['Gael', 'Un café. En mi propio local.'], ['Nadia', 'Ha llamado tu naviera. Mañana sale un barco y les falta un jefe de máquinas.'], ['Nadia', 'Me han llamado a mí. ¿Por qué tienen mi número?'], ['Gael', 'Había que poner a alguien. Por si pasaba algo.']], () => go('pregunta'), n ? { Nadia: n } : null); } }
      else if (stage === 'pregunta' && !asked) { asked = true; M.objective = 'Contesta a {Nadia}'; M._ask({ who: 'Nadia', text: '«¿Qué les digo?»', options: [{ id: 'queda', label: 'Que me quedo.' }, { id: 'marcha', label: 'Que voy. Un viaje, y vuelvo.' }], onPick: (id) => {
        F.final = id; go('fin'); const n = M._contactPed('marisol'), u = V.units[0]?.name || 'El local', by = V.rel.remedios > 0 ? 'Paquita ha dejado una planta en la puerta y dice que no ha sido ella.' : 'Paquita ha puesto un felpudo. Uno muy grande.';
        M._scene(id === 'queda' ? [['Nadia', 'Ya se lo había dicho.'], ['Gael', '¿Y si llego a decir que me voy?'], ['Nadia', 'Pues los vuelvo a llamar. Tengo tarifa plana.']] : [['Gael', 'Vuelvo el día veinte. En el ferry de las siete.'], ['Nadia', '¿Me estás avisando?'], ['Gael', 'Te estoy avisando.'], ['Nadia', 'Pues mira. Así, sí.']], () => M._fadeTo(null, { title: id === 'queda' ? 'SE QUEDA' : 'AVISA', sub: `${u} abre todos los días. ${by}`, hold: 5.5, then: () => M._passStory(run.def.reward, [['Gael', 'Mañana madrugo. Tengo que enseñarle una cosa a alguien antes de que salga el sol.']], 'Inventario · Punto muerto') }), n ? { Nadia: n } : null);
      } }); }
    },
    cleanup() { M._askClose?.(); },
  };
}

export class Story3 {
  constructor(G) { this.G = G; }
  init() {
    const G = this.G, M = G.missions, N = G.npcs, W = G.world; if (!M?.addStory || !G.vida || !G.boats || !G.physics) return; this.morning = new Morning(G);
    const mr = W.places.marina, b = M.raceStart || M.places.beach, q = M._findSpot(b.x + 7, b.z + 7, (x, z) => W.isSidewalk(x, z), 50, 2);
    M.addGiver('ruiz', { x: mr.x - 14, z: mr.z + 1.5, heading: HP }, { name: 'Pons', speaker: 'Pons', idle: 'stand', look: () => M.contactLook('ruiz') });
    M.addGiver('norma', { x: q.x, z: q.z, heading: b.heading || 0 }, { name: 'Irene', speaker: 'Irene', idle: 'armsCrossed', look: () => M.contactLook('norma') });
    M.addStory({ id: 'curva', giver: 'norma', places: true }, curva); M.impls.curva = curva;
    M.addStory({ id: 'lonja', giver: 'ruiz', places: true }, lonja);
    M.addStory({ id: 'temporal', giver: 'quiroga', places: true }, temporal);
    M.addStory({ id: 'traspaso', giver: 'marisol' }, traspaso);
    M.addStory({ id: 'inventario', giver: 'marisol' }, inventario);
    G.events.on('intro:done', () => { if ((M.storyIndex | 0) === 0) setTimeout(() => { if (G.state.phase === 'playing' && !M.run && !G.intro?.active) this.morning.start(); }, 60); });
    G.events.on('game:new', () => this.morning.stop()); G.events.on('game:load', () => this.morning.stop());
    this.ready = true;
  }
  update(dt) { if (this.ready && dt > 0) this.morning.update(dt); }
  serialize() { return {}; }
  deserialize() { this.morning?.stop(); }
}
