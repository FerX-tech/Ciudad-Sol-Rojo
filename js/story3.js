// SOL ROJO, Puerto Palmera. G.story3: the first morning (a playable prologue inside the flat) and Act 3, "Marea baja".
// The prologue is not a mission: it is a list of steps offered through G.vida.goal. It never locks anything: going to see Marisol ends it.
// Act 3 uses the toolbox of missions.js like story2.js does. Story order is a save format: append only.
// Choices are kept in G.vida.flags and G.vida.rel; the last mission and the epilogue read them.
import * as THREE from 'three';
import { clamp } from './util.js';

const hyp = Math.hypot, HP = Math.PI / 2;
const WATER = -0.6;

// ================================================================================================ the first morning
const MORNING = [
  { id: 'telefono', text: () => 'Contesta al {móvil}: pulsa N', done: (S) => S.phone, enter: (S) => { S.ring = 0; S.say([['Telmo', 'Veinte horas durmiendo. He soñado que las merluzas me contaban a mí.']]); },
    tick: (S, dt) => { if ((S.ring -= dt) <= 0) { S.ring = 3.2; S.G.audio?.play?.('ui', { pitch: 1.5, volume: 0.6 }); setTimeout(() => S.G.audio?.play?.('ui', { pitch: 1.5, volume: 0.6 }), 260); } },
    leave: (S) => S.say([['Marisol', 'Buenos días, bello durmiente. Te he dejado las llaves, un coche con poca gasolina y la nevera llena. Más o menos.'], ['Telmo', '¿Cuánto es más o menos?'], ['Marisol', 'Hay un yogur. Desayuna, llena el depósito y ven a verme. En ese orden, que con hambre conduces fatal.']]) },
  { id: 'desayuno', text: () => 'Desayuna algo: abre la {nevera} o baja a un bar', done: (S) => S.ate, leave: (S) => S.say([['Telmo', 'Caducado en otra vida. Pero el estómago ya no protesta: negocia.']]) },
  { id: 'calle', text: () => 'Baja a la {calle}', done: (S) => !S.G.world.space, at: (S) => S.exitSpot(), leave: (S) => S.porter() },
  { id: 'portera', text: () => 'Habla con {Remedios}, la portera', done: (S) => S.talked || S.away(26), at: (S) => S.ped?.position },
  { id: 'coche', text: () => 'Sube a tu {Tronador}', done: (S) => S.G.player.vehicle && !S.G.player.vehicle.ext, at: (S) => S.G.vehicles.homeCar?.position, leave: (S) => { const v = S.G.player.vehicle; if (v && !S.G.vida.flags.can) v.fuel = Math.min(S.G.vida.fuel(v), 16); S.say([['Telmo', S.G.vida.flags.can ? 'Gracias a Remedios, el depósito tiene algo más que fe.' : 'La aguja está tan abajo que pide permiso para subir.']]); } },
  { id: 'surtidor', text: () => 'Llena el depósito en un {surtidor}: para y mantén G', done: (S) => S.full || S.fueled(), at: (S) => S.pump(), leave: (S) => S.say([['Telmo', 'Depósito lleno, estómago lleno, conciencia a medias. Vamos con Marisol.']]) },
];
class Morning {
  constructor(G) { this.G = G; this.i = -1; this.q = []; G.events.on('vida:phone', () => { this.phone = true; if (this.i === 0) setTimeout(() => G.vida.phone(false), 350); }); G.events.on('vida:eat', () => { this.ate = true; }); G.events.on('vida:full', () => { this.full = true; }); }
  start() {
    const G = this.G, I = G.interiors, V = G.vida; this.stop(); this.i = -1; this.phone = this.ate = this.talked = this.full = false; V.food = 24; V.rest = 100; G.time.hour = 9.1; V._h = null;
    for (const k of ['mover', 'piso', 'casa', 'coche', 'marisol']) G.intro?.guide?.add?.(k); // the prologue tells these things itself
    I.forceExit(); if (I.enter('safehouse', { instant: true, at: [1.3, 5.2, Math.PI] })) { G.fade?.(1, 0); G.fade?.(0, 1.6); G.cameraRig?.snapBehind?.(); if (G.interiors.room) G.interiors.room.greet = 0; }
    this.on = true; this.next(); G.hud?.bigMessage?.('VEINTE HORAS DESPUÉS', 'Apartamentos Miramar, 9:06', 3600, { noDesat: true, color: '#ffb347' });
  }
  stop() { if (this.ped && !this.ped.removed) { this.ped.persistent = false; this.ped.controller = null; this.G.npcs.remove(this.ped); } this.ped = null; if (this.on) { this.on = false; this.G.vida.goal = null; const T = this.G.missions?.tStory; if (T) T.hidden = false; } }
  next() { const o = MORNING[this.i]; o?.leave?.(this); this.i++; const s = MORNING[this.i]; if (!s) { this.end(); return; } s.enter?.(this); }
  end() { this.G.vida.flags.home = 'Veinte meses en un congelador y veinte horas en una cama. La ciudad no me ha esperado, pero me ha guardado sitio.'; this.stop(); try { this.G.save?.(); } catch (e) { /* the next bed will do */ } }
  say(L) { this.G.missions?._say?.(L); }
  exitSpot() { const d = this.G.world.doorById('safehouse'); return d ? { x: d.ox, z: d.oz } : null; }
  pump() { const p = this.G.player.position; let b = null, bd = 1e9; for (const q of this.G.vida.pumps) { const d = hyp(q.x - p.x, q.z - p.z); if (d < bd) { bd = d; b = q; } } return b; }
  fueled() { const v = this.G.player.vehicle; return !!v && !v.ext && this.G.vida.fuel(v) > 70; }
  away(r) { const d = this.G.world.doorById('safehouse'), p = this.G.player.position; return hyp(d.x - p.x, d.z - p.z) > r; }
  // the side of the door where Marisol is not waiting
  side(d) { const m = this.G.missions.places?.m_marisol; if (!m) return 2.4; const c = Math.cos(d.heading), s = Math.sin(d.heading); return (m.x - d.x) * c - (m.z - d.z) * s > 0 ? -2.6 : 2.6; }
  porter() {
    const G = this.G, d = G.world.doorById('safehouse'), s = Math.sin(d.heading), c = Math.cos(d.heading), look = G.npcs.makeLook('elder', { female: true, hair: '#d8d2c8', hairStyle: 'B', shirt: '#b56a80', print: 'dots', pants: '#4a3f5a', glasses: true, bag: false });
    this.ped = G.npcs.spawnPed(d.x + s * 2.6 + c * this.side(d), d.z + c * 2.6 - s * this.side(d), { arch: 'elder', look, persistent: true, idle: 'sweep', heading: d.heading }); if (this.ped) this.ped.controller = () => {};
  }
  talk() {
    const G = this.G, V = G.vida, I = G.interiors; if (this.talked) return; this.talked = true; G.npcs.faceTo?.(this.ped, G.player.position.x, G.player.position.z); this.say([['Remedios', 'Anda, el del congelador. ¿Vienes a quedarte o a que te persigan por la escalera?']]);
    setTimeout(() => { if (!this.on) return; const end = (f) => () => { I.closeMenu(); f(); };
      I.menu('REMEDIOS', '¿Qué le contestas?', [
        { label: 'A quedarme. ¿Le subo las bolsas?', desc: 'Amable', act: end(() => { V.rel.remedios = 2; V.flags.can = 1; V.rest -= 6; const c = G.vehicles.homeCar; if (c) V.refuel(c, 24); this.say([['Remedios', 'Tercero izquierda. Y toma: le he echado un bidón a tu coche. Mi difunto siempre iba en reserva. Así acabó.']]); }) },
        { label: 'Depende de quién suba detrás', desc: 'Sincero', act: end(() => { V.rel.remedios = 1; this.say([['Remedios', 'Pues que se limpien los zapatos. Acabo de fregar.']]); }) },
        { label: 'Tengo prisa, señora', desc: 'Seco', act: end(() => { V.rel.remedios = -1; this.say([['Remedios', 'Prisa. Veinte meses fuera y prisa. Ya vendrás a por sal.']]); }) }]); }, 2600);
  }
  update(dt) {
    if (!this.on) return; const G = this.G, M = G.missions; if (M.run || M.storyIndex > 0 || M.cut) { this.stop(); return; } if (G.state.phase !== 'playing') return; const s = MORNING[this.i]; if (!s) return; if (M.tStory) M.tStory.hidden = this.i < 4; s.tick?.(this, dt);
    G.vida.goal = { text: s.text(this), at: s.at?.(this) || null }; if (s.id === 'portera' && this.ped && !this.talked) { const d = hyp(this.ped.position.x - G.player.position.x, this.ped.position.z - G.player.position.z); if (d < 2.4) { if (!this.hint) { this.hint = 1; G.hud?.help?.('Pulsa [G] para hablar con {Remedios}', 4000); } if (G.input.action('interact')) { G.input.consume('interact'); this.talk(); } } }
    if (s.done(this) && !G.state.uiOpen) this.next();
  }
}

// ================================================================================================ Act 3
const TX = { teal: '#14b8a6', gold: '#ffd23f' };
const wait = (M, sec, fn) => M._later2(sec, fn);
// scenes and fades always clear the sky: the storm comes back as soon as the job goes on
const storm = (G) => { if (G.gfx && G.gfx.weather.kind !== 'shower') { G.gfx.weatherLock = false; G.gfx.setWeather('shower', { seconds: 1200, instant: true }); } };

// ------------------------------------------------------------------------------------------------ 18 · Se traspasa
function traspaso(M, run) {
  const G = M.G, V = G.vida, W = G.world; let stage = '', t = 0, v = null, boxes = [], door = null, bought = false, off = null;
  const go = (s) => { stage = run.stage = s; t = 0; }, tito = M.places.garage || W.places.garage;
  const near = () => { const s = W.places.safehouse; let b = null, bd = 1e9; for (const d of W.doors) { if (d.kind !== 'local' || !W.isSidewalk(d.x + Math.sin(d.heading) * 5, d.z + Math.cos(d.heading) * 5)) continue; const q = hyp(d.x - s.x, d.z - s.z); if (q > 25 && q < bd) { bd = q; b = d; } } return b; };
  return {
    intro: [['Marisol', 'La policía ha hecho limpieza, Valcárcel ha hecho las maletas y tú no has hecho nada con tu parte.'], ['Telmo', 'La he contado dos veces. Me relaja.'], ['Marisol', 'He pagado el traspaso de un local. A tu nombre. El de verdad.'], ['Telmo', '¿Y qué hago yo con un local?'], ['Marisol', 'Abrir por la mañana y cerrar por la noche. Es lo que hace la gente. Tito te presta la Dromedario para los muebles.']],
    start() { V.flags.freeUnit = 1; const r = V._road(tito.x, tito.z); v = M._spawnVeh('pickup', r.x, r.z, r.h, { color: '#c8763a' }); if (v) { v.fuel = 80; v.locked = false; v.arrowY = 2.9; } door = near(); if (!door || !v) { M._failStory('El local ya tenía otro dueño'); return; }
      const k = W.randomSidewalkPoint({ x: tito.x, z: tito.z }, 30) || tito; boxes = [[0, 0, 0], [0.55, 0, 0], [0.27, 0.365, 0], [1.1, 0, 0.1]].map(([a, y, b]) => { const q = G.physics.add({ kind: 'carton', x: k.x + a, y: 0.335 + y, z: k.z + b, sleep: true }); q.job = true; return q; }); off = G.events.on('vida:unit', () => { bought = true; }); go(run.from ? 'viaje' : 'carga'); if (run.from) for (const b of boxes) { b.p.set(v.position.x, 1.4, v.position.z - 1.6); b.on = null; G.physics._load(b, v, 9); } },
    update(dt) {
      t += dt; if (!stage || stage === 'fin') return; if (!M._vehOk(v)) { M._failStory('La Dromedario de Tito es ahora una escultura'); return; } const on = boxes.filter((b) => b.on === v).length, P = G.player;
      if (stage === 'carga') { M._goldTarget = G.physics.held || on >= 4 ? v : null; const b = boxes.find((q) => q.on !== v && q !== G.physics.held); M.target = G.physics.held ? v.position : b ? b.p : v.position; M.objective = t < 14 && !on ? 'Coge las {cajas} con G y déjalas en la {Dromedario}' : `Carga las cajas en la {Dromedario} · ${on}/4`; if (t > 1) M._sayOnce('tito', [['Tito', 'La mudanza está en la acera. Son cuatro cajas. Una pone «frágil» y otra pone «más frágil todavía».']]); if (on >= 4) { go('viaje'); M._checkpoint('Camino del local'); M._sayNow([['Tito', 'Todo dentro. Y conduce como si llevaras huevos, no como si los huevos te persiguieran.']]); } }
      else if (stage === 'viaje') { M._goldTarget = M._playerIn(v) ? null : v; M.objective = `Lleva las cajas al {local} · ${on}/4`; const at = { x: door.ox + Math.sin(door.heading) * 4, z: door.oz + Math.cos(door.heading) * 4 }; if (!on) { M._failStory('Has llegado con la camioneta. Las cajas, en cambio, han elegido otros caminos'); return; } if (M._playerIn(v) ? M._goal(at, { r: 9 }) && Math.abs(v.speed) < 1 : false) { run.data.kept = on; go('entra'); M._checkpoint('El local'); M._sayNow([['Telmo', on === 4 ? 'Cuatro de cuatro. Esto de ser honrado se me da bien.' : `${on} de cuatro. A lo mejor las otras montan su propio negocio.`]]); } if (!M._playerIn(v)) M.target = v.position; }
      else if (stage === 'entra') { M.objective = 'Entra en el local y decide {qué vas a abrir}'; M.target = { x: door.ox, z: door.oz }; M._cp(0, door.ox, door.oz, TX.gold, 1.4); if (bought || V.units.length) { go('fin'); M._hideCps?.(); const u = V.units[0]; V.flags.shop = u.trade; V.rel.marisol = (V.rel.marisol || 0) + 1; wait(M, 5.2, () => { if (M.run === run) M._passStory(run.def.reward, [['Marisol', `«${u.name}». Suena a alguien que se queda.`], ['Telmo', 'Suena a facturas.'], ['Marisol', 'Es lo mismo.']], `Se traspasa · ${u.name}`); }); } }
    },
    cleanup() { off?.(); for (const b of boxes) { b.on = null; G.physics.remove(b); } },
  };
}

// ------------------------------------------------------------------------------------------------ 19 · La lonja
function lonja(M, run) {
  const G = M.G, V = G.vida, PH = G.physics; let stage = '', t = 0, boat = null, fish = [], patrol = null, heat = 0, i = 0, asked = false; const home = { x: 497, z: 106 }, BUOYS = [{ x: 566, z: 214 }, { x: 652, z: 330 }, { x: 590, z: 458 }];
  const go = (s) => { stage = run.stage = s; t = 0; }; const lamp = new THREE.Group(), buoys = [];
  const mk = (c, r, h, y) => new THREE.Mesh(new THREE.CylinderGeometry(r * 0.7, r, h, 12), new THREE.MeshStandardMaterial({ color: c, roughness: 0.6, emissive: c, emissiveIntensity: 0.25 })).translateY(y);
  const setup = () => { for (const b of BUOYS) { const g = new THREE.Group(); g.add(mk('#ff7a1a', 0.55, 0.9, 0.3), mk('#ffffff', 0.4, 0.3, 0.9), new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), new THREE.MeshBasicMaterial({ color: '#ffe08a' })).translateY(1.35)); g.position.set(b.x, WATER, b.z); lamp.add(g); buoys.push(g); } G.scene.add(lamp); const c = new THREE.Mesh(new THREE.CircleGeometry(1, 28).rotateX(-HP), new THREE.MeshBasicMaterial({ color: '#fff1b8', transparent: true, opacity: 0.2, depthWrite: false, blending: THREE.AdditiveBlending })); c.scale.setScalar(26); patrol = { m: c, a: 0 }; lamp.add(c); };
  return {
    intro: [['Gordo Ruiz', 'Varela. La lonja me debe tres nasas y tú me debes una lancha.'], ['Telmo', 'La lancha se hundió sola.'], ['Gordo Ruiz', 'Con tu ayuda. Coge La Paciencia, que es lenta pero discreta, y recoge las nasas de las boyas. Sin hacer olas: hay patrullera con foco.'], ['Telmo', '¿Y qué hay en las nasas?'], ['Gordo Ruiz', 'Marisco. Marisco que no se come.']],
    places: true,
    start() { M._fadeTo(() => { G.interiors?.forceExit?.(); const s = G.boats.slots.find((q) => q.type === 'pesquero'); if (s?.v && !s.v.removed) G.vehicles.remove(s.v); boat = G.boats.spawn('pesquero', home.x + 8, home.z + 6, HP); if (boat) { boat.keep = true; if (s) s.v = boat; M._board(boat); } setup(); i = run.from?.data.i || 0; if (i && boat) { const b = BUOYS[i - 1]; boat.position.set(b.x + 9, boat.y, b.z); } go(i >= 3 ? 'vuelve' : 'nasas'); }, { hour: 22.6, title: 'LA LONJA', sub: 'Tres boyas, un foco y ninguna pregunta' }); },
    update(dt) {
      t += dt; if (!stage || stage === 'fin') return; if (!M._vehOk(boat)) { M._failStory('La Paciencia se ha agotado'); return; } const p = boat.position, tm = G.time.t; for (let k = 0; k < 3; k++) { const g = buoys[k]; g.visible = k >= i; g.position.y = WATER + Math.sin(tm * 1.3 + k) * 0.14; g.rotation.z = Math.sin(tm * 0.9 + k * 2) * 0.12; }
      patrol.a += dt * 0.16; const px = 610 + Math.sin(patrol.a) * 88, pz = 330 + Math.sin(patrol.a * 1.7 + 1) * 150; patrol.m.position.set(px, WATER + 0.08, pz); const lit = hyp(p.x - px, p.z - pz) < 26, loud = Math.abs(boat.speed) > 7.5; heat = clamp(heat + (lit ? dt * (loud ? 0.42 : 0.2) : -dt * 0.12), 0, 1); patrol.m.material.color.set(heat > 0.5 ? '#ff6a4a' : '#fff1b8'); if (lit) M._sayOnce('foco', [['Patrullera', 'Embarcación sin identificar: mantenga rumbo y dignidad.']]); if (heat >= 1) { M._failStory('La patrullera ha confiscado las nasas, el barco y tu bocadillo'); return; }
      if (!M._playerIn(boat)) { M.objective = 'Vuelve a {La Paciencia}'; M.target = p; M._goldTarget = boat; return; } M._goldTarget = null; const danger = heat > 0.05 ? ` · Alerta ${M._bar(heat, 6)}` : '';
      if (stage === 'nasas') { const b = BUOYS[i], d = hyp(p.x - b.x, p.z - b.z); M.target = b; M.objective = `Recoge la {nasa ${i + 1}} de 3${danger}`; if (d < 7.5 && Math.abs(boat.speed) < 4) { i++; G.audio?.play?.('splash', { position: p, volume: 0.6 }); M._checkpoint(`Nasa ${i}`, { i }); M._say([[['Telmo', 'Pesa como un secreto.'], ['Gordo Ruiz', 'Una más. Y no abras nada, que se escapa el sabor.'], ['Telmo', 'La he abierto. Son libretas. Con nombres.']][i - 1]]); if (i >= 3) go('decide'); } }
      else if (stage === 'decide') { M.objective = 'Lee lo que hay en la {nasa}'; if (t > 4.5 && !asked) { asked = true; M._ask({ who: 'Telmo', text: 'Las cuentas de medio puerto: quién paga, quién cobra y quién calla. ¿A quién se las llevo?', options: [{ id: 'ruiz', label: 'A Gordo Ruiz. Un trato es un trato.' }, { id: 'quiroga', label: 'A la teniente Quiroga. Ya va siendo hora.' }], onPick: (o) => { const id = o?.id || o; V.flags.lonja = id; V.rel[id === 'ruiz' ? 'ruiz' : 'quiroga'] = 2; M._checkpoint('De vuelta al muelle', { i: 3 }); go('vuelve'); } }); } }
      else if (stage === 'vuelve') { const q = V.flags.lonja === 'quiroga'; M.objective = `Lleva las nasas al {embarcadero}, donde espera ${q ? 'Quiroga' : 'Gordo Ruiz'}${danger}`; if (M._goal({ x: home.x, z: home.z + 1 }, { r: 9 }) && Math.abs(boat.speed) < 2) { go('fin'); G.player.exitVehicle(true); M._passStory(q ? 6000 : 9000, q ? [['Quiroga', 'Con esto caen doce. No puedo pagarle mucho, Varela.'], ['Telmo', 'Póngame a cero la cuenta.'], ['Quiroga', 'Eso es muchísimo.']] : [['Gordo Ruiz', '¿Las has leído?'], ['Telmo', 'Tengo mala vista.'], ['Gordo Ruiz', 'Eso es lo que más me gusta de ti.']], q ? 'La lonja · Las libretas, a Quiroga' : 'La lonja · Las libretas, a Ruiz'); } }
    },
    cleanup() { M._askClose?.(); if (boat) boat.keep = false; lamp.removeFromParent(); lamp.traverse((o) => { o.geometry?.dispose(); o.material?.dispose?.(); }); },
  };
}

// ------------------------------------------------------------------------------------------------ 20 · La curva del faro
function curva(M, run) {
  const G = M.G, V = G.vida, W = G.world; let stage = '', t = 0, car = null, i = 0, rival = null, R = [], left = 0, ghost = 0; const go = (s) => { stage = run.stage = s; t = 0; };
  // a loop of long straights and corners taken from the road graph: twelve crossings of the east side
  const route = () => { const X = [385, 385, 385, 240, 240, 80, 80, 0, 0, 160, 160, 320, 385], Z = [80, -80, -240, -240, -320, -320, -160, -160, 80, 80, 240, 240, 240]; return X.map((x, k) => { const n = W.nearestNode?.(x, Z[k]) || { x, z: Z[k] }; return { x: n.x, z: n.z }; }).filter((p, k, L) => !k || hyp(p.x - L[k - 1].x, p.z - L[k - 1].z) > 30); };
  return {
    intro: [['Tito', 'Este Levante lo empezó mi padre. Treinta años le faltó una pieza. La he encontrado yo. En una tostadora.'], ['Telmo', 'Es precioso, Tito.'], ['Tito', 'Pues hay una que dice que no llega ni a la esquina. Norma Salcedo. Corre esta noche, y va a llover.'], ['Telmo', '¿Y quieres que corra yo?'], ['Tito', 'Yo no puedo. Si pierde, lloro. Si gana, también.']],
    start() { R = route(); i = run.from?.data.i || 0; M._fadeTo(() => { const a = i ? R[i - 1] : { x: R[0].x, z: R[0].z + 90 }, b = R[i], h = Math.atan2(b.x - a.x, b.z - a.z), sx = Math.cos(h), sz = -Math.sin(h); car = M._spawnVeh('spider', a.x + sx * 2.6, a.z + sz * 2.6, h, { color: '#e8443a' }); if (car) { car.fuel = 100; M._board(car); } rival = M._spawnVeh('sports', a.x - sx * 2.8, a.z - sz * 2.8, h, { color: '#1f2226', driver: 'script', locked: true }); if (rival) { rival.name = 'Norma Salcedo'; rival.arrowY = 2; let k = i; rival.k = () => k; rival.autopilot = (c, dt) => { if (stage === 'salida' || !stage) { c.ctrl.brake = 1; c.ctrl.accel = 0; return; } const q = R[Math.min(k, R.length - 1)]; G.vehicles.driveToward(c, q.x, q.z, dt); const top = 21 + clamp((i - k) * 5, -9, 7); if (c.speed > top) { c.ctrl.accel = 0; c.ctrl.brake = Math.max(c.ctrl.brake, clamp((c.speed - top) * 0.12, 0, 0.6)); } if (hyp(c.position.x - q.x, c.position.z - q.z) < 15) k++; }; } go('salida'); }, { hour: 21.4, title: 'LA CURVA DEL FARO', sub: 'Asfalto mojado: frena antes, gira después' }); },
    update(dt) {
      t += dt; if (!stage || stage === 'fin') return; storm(G); if (!M._vehOk(car)) { M._failStory('El Levante ha vuelto a ser piezas. Tito está sentado en la acera'); return; }
      if (stage === 'salida') { car.velocity.multiplyScalar(0); const n = 3 - Math.floor(t); M.objective = 'Salida'; if (n !== left && n > 0) { left = n; G.hud?.bigMessage?.(String(n), '', 700, { noDesat: true, noBars: true }); G.audio?.play?.('ui', { pitch: 1 }); } if (t > 3) { go('corre'); G.hud?.bigMessage?.('¡YA!', '', 800, { noDesat: true, noBars: true, color: '#3ddc84' }); M._timerStart(run.from ? 150 : 210, 'LLUVIA', () => M._failStory('Norma ya está cenando')); } return; }
      if (!M._playerIn(car)) { ghost += dt; M.objective = 'Vuelve al {Levante}'; M.target = car.position; if (ghost > 15) M._failStory('Has aparcado en mitad de una carrera'); return; } ghost = 0; const q = R[i], k = rival?.k?.() ?? 0; M.target = q; M._cp(0, q.x, q.z, TX.gold, 8); if (R[i + 1]) M._cp(1, R[i + 1].x, R[i + 1].z, TX.teal, 5);
      const ahead = i > k || i === k && rival && hyp(car.position.x - q.x, car.position.z - q.z) < hyp(rival.position.x - q.x, rival.position.z - q.z); M.objective = `Curva {${i + 1}} de ${R.length} · Vas ${ahead ? '{primero}' : 'segundo'}`; if (i === 4) M._sayOnce('norma', [['Norma', '¿Eso es un coche o un recuerdo?']]); if (i === 8) M._sayOnce('norma2', [['Norma', 'Vale. Es un coche.']]);
      if (hyp(car.position.x - q.x, car.position.z - q.z) < 14) { i++; G.audio?.play?.('pickup'); if (i === 5 || i === 9) M._checkpoint(`Curva ${i}`, { i }); if (i >= R.length) { M._timerStop(); go('fin'); const win = (rival?.k?.() ?? 0) < R.length; V.flags.norma = win ? 'gana' : 'pierde'; V.rel.tito = (V.rel.tito || 0) + 2; const c = car; M._passStory(win ? 9000 : 4500, win ? [['Norma', 'Bonito trasto. Dile al que lo ha montado que lo quiero contratar.'], ['Tito', 'Dile que no. Dile que gracias. Dile que espere, que se me ha metido lluvia en el ojo.']] : [['Tito', 'Segundo. Con el coche de mi padre. Entero.'], ['Telmo', 'Lo siento, Tito.'], ['Tito', '¿Qué dices? Treinta años parado y ha acabado segundo. Es el mejor día de mi vida.']], win ? 'La curva del faro · Primero' : 'La curva del faro · Segundo'); if (c) { c.persistent = true; c.locked = false; } } }
    },
    cleanup() { G.gfx?.setWeather?.('clear'); if (rival) rival.driver = null; },
  };
}

// ------------------------------------------------------------------------------------------------ 21 · Temporal
function temporal(M, run) {
  const G = M.G, V = G.vida, W = G.world, N = G.npcs, H = W.places.hospital; let stage = '', t = 0, car = null, L = [], got = 0, saved = run.from?.data.saved || 0, sea = null, girl = null; const go = (s) => { stage = run.stage = s; t = 0; };
  const FOLK = [['Eulogio', 'elder', 'He venido a ver el mar y el mar ha venido a verme a mí.'], ['Chispa', 'casual', '¡Mi cámara está seca! ¡Yo no, pero la cámara sí!'], ['Un camarero', 'waiter', 'Había dejado una mesa para dos en la terraza. Ahora es una balsa.']];
  const spot = (x, z) => { const s = W.randomSidewalkPoint({ x, z }, 60) || { x, z }; return { x: s.x, z: s.z }; };
  return {
    intro: [['Quiroga', 'El puerto está bajo el agua y tengo la mitad de los coches flotando. Necesito a alguien que conduzca bien y obedezca mal.'], ['Telmo', '¿Me está pidiendo ayuda, teniente?'], ['Quiroga', 'Le estoy pidiendo un coche alto, tres paradas y el hospital. Y que hoy no robe nada.'], ['Telmo', 'Lo del coche alto va a ser prestado.']],
    start() { M._fadeTo(() => { G.interiors?.forceExit?.(); const s = W.places.policeStation, r = V._road(s.x, s.z); car = M._spawnVeh('pickup', r.x, r.z, r.h, { color: '#e9e5da' }); if (car) { car.fuel = 100; M._board(car); } if (saved >= 3) { go('mar'); return; } L = [spot(330, -60), spot(340, 150), spot(330, 330)].map((p, k) => { const f = FOLK[k], ped = M._spawnPed(p.x, p.z, { arch: f[1], idle: 'wave', persistent: true }); if (ped) { ped.controller = () => {}; ped.arrowY = 2.4; } return { p, ped, f, in: false }; }); go('ciudad'); }, { hour: 18.2, title: 'TEMPORAL', sub: 'Agua de lado y nadie en la calle, salvo tres' }); },
    update(dt) {
      t += dt; if (!stage || stage === 'fin') return; storm(G); const P = G.player;
      if (stage === 'ciudad') { if (!M._vehOk(car)) { M._failStory('La camioneta de la comisaría también necesita rescate'); return; } const next = L.filter((q) => !q.in); if (!next.length) { go('hospital'); M._sayNow([['Telmo', 'Tres personas, dos asientos y una caja de carga. Agárrense.']]); return; } const pp = M._ppos(), b = next.reduce((a, c) => (M._dist(a.p, pp) < M._dist(c.p, pp) ? a : c)); M.target = b.p; M.objective = `Recoge a {los atrapados} por el agua · ${3 - next.length}/3`; M._cp(0, b.p.x, b.p.z, TX.teal, 3); if (M._playerIn(car) && M._dist(car.position, b.p) < 9 && Math.abs(car.speed) < 1.2) { b.in = true; got++; if (b.ped) M._drop(b.ped); G.audio?.play?.('door'); M._say([[b.f[0], b.f[2]]]); } }
      else if (stage === 'hospital') { if (!M._vehOk(car)) { M._failStory('Tres rescatados y un siniestro total'); return; } M.objective = 'Llévalos al {Hospital San Rafael}'; if (car._crashD > 160 && G.vehicles.t - (car._crashT ?? -9) < 0.2) M._sayOnce('golpe', [['Eulogio', '¡Que venimos del agua, no del paragolpes!']]); if (M._goal({ x: H.x, z: H.z }, { r: 11 }) && M._playerIn(car) && Math.abs(car.speed) < 1) { saved = 3; go('mar'); M._checkpoint('La moto de agua', { saved: 3 }); M._sayNow([['Quiroga', 'Queda una. Una niña en una colchoneta, frente al muelle. Los helicópteros no vuelan con esto.'], ['Telmo', 'Yo no vuelo. Yo floto.']]); } }
      else if (stage === 'mar') { if (!sea) { const m = W.places.marina; sea = G.boats.list.find((b) => b.type === 'motoagua' && !b.sinking && hyp(b.position.x - m.x, b.position.z - m.z) < 40) || G.boats.spawn('motoagua', 494, 88.6, -HP); if (sea) sea.keep = true; girl = { x: 604, z: 246, m: new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.22, 2), new THREE.MeshStandardMaterial({ color: '#ffd23f' })) }; G.scene.add(girl.m); girl.ped = M._spawnPed(girl.x, girl.z, { y: -0.35, arch: 'swimmer', idle: 'wave', persistent: true }); if (girl.ped) girl.ped.controller = () => {}; }
        const y = WATER + 0.12 + Math.sin(G.time.t * 1.6) * 0.22; girl.x += Math.sin(G.time.t * 0.2) * dt * 0.6; girl.z += dt * 0.5; girl.m.position.set(girl.x, y, girl.z); if (girl.ped) { girl.ped.position.set(girl.x, y + 0.1, girl.z); girl.ped.groundY = y + 0.1; } if (!M._playerIn(sea)) { M.objective = 'Coge la {moto de agua} del embarcadero'; M.target = sea.position; M._goldTarget = sea; if (!M._vehOk(sea)) M._failStory('La moto de agua se ha rendido antes que tú'); return; } M._goldTarget = null; M.target = girl; M.objective = 'Acércate {despacio} a la colchoneta'; const d = hyp(sea.position.x - girl.x, sea.position.z - girl.z); if (d < 5 && Math.abs(sea.speed) > 9) { M._failStory('Demasiado rápido. La ola la ha tirado. La ha recogido otro barco, por suerte'); return; } if (d < 4.6 && Math.abs(sea.speed) < 5) { M._drop(girl.ped); girl.ped = null; girl.m.visible = false; go('vuelve'); M._checkpoint('A la orilla', { saved: 3 }); M._sayNow([['Niña', '¿Eres policía?'], ['Telmo', 'Hoy, un poco.']]); } }
      else if (stage === 'vuelve') { M.objective = 'Llévala a la {playa}'; if (!M._vehOk(sea)) { M._failStory('Os ha recogido un barco pesquero. A los dos'); return; } M.target = { x: 474, z: 200 }; M._cp(0, 474, 200, TX.gold, 9); if (sea.position.x < 484) { go('fin'); V.rel.quiroga = (V.rel.quiroga || 0) + 2; V.flags.temporal = 1; if (sea) sea.keep = false; M._passStory(run.def.reward, [['Quiroga', 'Cuatro. Hoy ha sacado del agua a cuatro personas.'], ['Telmo', 'Conducía por aquí.'], ['Quiroga', 'Hay un expediente con su nombre, Varela. Creo que se ha mojado. No se lee nada.']]); } }
    },
    cleanup() { G.gfx?.setWeather?.('clear'); for (const q of L) if (q.ped && !q.ped.removed) M._drop(q.ped); if (girl) { if (girl.ped && !girl.ped.removed) M._drop(girl.ped); girl.m.removeFromParent(); girl.m.geometry.dispose(); girl.m.material.dispose(); } if (sea) sea.keep = false; },
  };
}

// ------------------------------------------------------------------------------------------------ 22 · Inventario
function inventario(M, run) {
  const G = M.G, V = G.vida, W = G.world; let stage = '', t = 0, k = 0, asked = false; const go = (s) => { stage = run.stage = s; t = 0; }, F = V.flags;
  const VISIT = [['taller', () => W.places.garage, () => [['Tito', F.norma === 'gana' ? 'Norma me ha ofrecido trabajo. Le he dicho que aquí ya tengo jefe: yo.' : 'He puesto el trofeo de segundo en el salón. Es una taza. Pero brilla.'], ['Tito', 'Toma. Las llaves del Levante. Mi padre lo querría en marcha, no bajo una lona.']]],
    ['club', () => W.places.club, () => [['Perla', 'Dicen que has montado un negocio limpio. Qué excentricidad.'], ['Telmo', 'Alguien tenía que ser el raro.'], ['Perla', 'Mis chicas irán los martes. Y pagarán. A ti sí te pagan.']]],
    ['comisaría', () => W.places.policeStation, () => (F.lonja === 'quiroga' ? [['Quiroga', 'Doce detenidos por tus libretas. Y ni una línea sobre ti.'], ['Telmo', 'Con esta letra, normal.'], ['Quiroga', 'Vete a casa, Varela. Es la primera vez que se lo digo a alguien en serio.']] : [['Quiroga', 'Alguien leyó las libretas del puerto antes que yo.'], ['Telmo', 'Qué lástima. Habrá sido un buen lector.'], ['Quiroga', 'Le debo cuatro vidas y usted me debe una verdad. Estamos en paz. De momento.']])]];
  return {
    intro: [['Marisol', 'Mañana hace un año del barco congelador.'], ['Telmo', '¿Hay que celebrarlo?'], ['Marisol', 'Hay que hacer inventario. Pasa por el taller, por el club y por la comisaría. Mira qué debes y qué te deben.'], ['Telmo', '¿Y luego?'], ['Marisol', 'Luego me lo cuentas. Invito yo.']],
    start() { k = run.from?.data.k || 0; go('ronda'); },
    update(dt) {
      t += dt; if (!stage || stage === 'fin') return;
      if (stage === 'ronda') { const v = VISIT[k]; if (!v) { go('final'); return; } const p = v[1](); M.objective = `Pasa por {${k === 0 ? 'el taller de Tito' : k === 1 ? 'La Medusa' : 'la comisaría'}} · ${k}/3`; if (M._goal({ x: p.x, z: p.z }, { r: 7 })) { k++; go('habla'); M._checkpoint(`Visita ${k}`, { k }); M._scene(v[2](), () => go('ronda')); } }
      else if (stage === 'final') { const m = M.places.m_marisol; M.objective = 'Vuelve con {Marisol}'; if (M._goal({ x: m.x, z: m.z }, { r: 4 })) { go('habla'); M._scene([['Marisol', '¿Y bien?'], ['Telmo', 'Debo dos favores, una disculpa y el alquiler.'], ['Marisol', '¿Y te deben?'], ['Telmo', 'Un café. En mi propio local.'], ['Marisol', 'Hay un barco que sale mañana. Buen sueldo. Lejos de todo esto. Me han pedido un nombre.']], () => go('pregunta')); } }
      else if (stage === 'pregunta' && !asked) { asked = true; M.objective = 'Decide'; M._ask({ who: 'Marisol', text: '«¿Les doy el tuyo, o les digo que te has quedado?»', options: [{ id: 'queda', label: 'Diles que me he quedado.' }, { id: 'marcha', label: 'Dales el mío. Pero solo de ida y vuelta.' }], onPick: (o) => { const id = o?.id || o; F.final = id; go('fin'); const u = V.units[0]?.name || 'el local', kids = V.rel.remedios > 0 ? 'Remedios riega las plantas de Telmo y le cobra en conversación.' : 'Remedios sigue sin prestarle sal.'; M._scene(id === 'queda' ? [['Marisol', 'Ya se lo había dicho.'], ['Telmo', '¿Y si llego a decir que no?'], ['Marisol', 'Habría mentido mejor.']] : [['Marisol', 'Ida y vuelta. Lo pongo por escrito.'], ['Telmo', 'Una semana. Alguien tiene que decirles a las merluzas que estoy bien.']], () => M._fadeTo(null, { title: id === 'queda' ? 'SE QUEDÓ' : 'IDA Y VUELTA', sub: `${u} abre todos los días. ${kids}`, hold: 5.5, then: () => M._passStory(run.def.reward, [['Telmo', 'Mismo sol rojo sobre la bahía. Ahora me toca abrir a mí.']], 'Fin del tercer acto') })); } }); }
    },
    cleanup() { M._askClose?.(); },
  };
}

export class Story3 {
  constructor(G) { this.G = G; }
  init() {
    const G = this.G, M = G.missions, N = G.npcs, W = G.world; if (!M?.addStory || !G.vida || !G.boats || !G.physics) return; this.morning = new Morning(G);
    const mr = W.places.marina;
    M.addGiver('ruiz', { x: mr.x - 14, z: mr.z + 1.5, heading: HP }, { name: 'Gordo Ruiz', speaker: 'Gordo Ruiz', idle: 'drink', look: () => N.makeLook('worker', { female: false, scale: 1.02, gT: 1.32, gH: 1.22, skin: '#c98a62', hair: '#3a2a20', beard: true, hat: 'cap', hatCol: '#2f5d73', shirt: '#e9e2cf', pants: '#3a4a5a', bag: false }) });
    M.addStory({ id: 'traspaso', title: 'Se traspasa', giver: 'marisol', reward: 3000 }, traspaso);
    M.addStory({ id: 'lonja', title: 'La lonja', giver: 'ruiz', reward: 9000, places: true }, lonja);
    M.addStory({ id: 'curva', title: 'La curva del faro', giver: 'tito', reward: 9000 }, curva);
    M.addStory({ id: 'temporal', title: 'Temporal', giver: 'quiroga', reward: 8000 }, temporal);
    M.addStory({ id: 'inventario', title: 'Inventario', giver: 'marisol', reward: 10000 }, inventario);
    G.events.on('intro:done', () => { if ((M.storyIndex | 0) === 0) setTimeout(() => { if (G.state.phase === 'playing' && !M.run && !G.intro?.active) this.morning.start(); }, 60); });
    G.events.on('game:new', () => this.morning.stop()); G.events.on('game:load', () => this.morning.stop());
    this.ready = true;
  }
  update(dt) { if (this.ready && dt > 0) this.morning.update(dt); }
  serialize() { return {}; }
  deserialize() { this.morning?.stop(); }
}
