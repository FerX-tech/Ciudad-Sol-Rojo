// SOL ROJO v4: jobs in La Comarca (campo.js). Their place in the campaign is in missions.js (CAMPAIGN); the facts and the voices: DESIGN-V4-VOCES.md.
//   masia "Ochenta kilos" · ensayo "La pista que no sale" · convoy "Kilómetro ochenta"        extra: vueltas (laps against the clock)
import { clamp } from './util.js';
import { ways } from './campo.js';

const hyp = Math.hypot, TEAL = '#35b3aa', GOLD = '#e9b44c';
const flags = (G) => G.vida?.flags || {};

// ---- line of the test track: points every few metres, clockwise, and the finish
export function trackLine(W) {
  const P = W.places.pistaMeta; if (!P) return null; const w = ways().find((q) => q.k === 'oval' && q.pts.length > 40); let k = 0, bd = 1e9; w.pts.forEach((p, i) => { const d = hyp(p[0] - P.x, p[1] - P.z); if (d < bd) { bd = d; k = i; } });
  const n = w.pts.length - 1, L = []; for (let i = 0; i <= 12; i++) { const p = w.pts[(k + Math.round(i / 12 * n)) % n]; L.push({ x: p[0], z: p[1], y: p[2] }); } const h = Math.atan2(L[1].x - L[0].x, L[1].z - L[0].z); return { gates: L, start: { ...L[0], heading: h } };
}

// -------------------------------------------------------------------------------- Ochenta kilos
function masia(M, run) {
  const G = M.G, W = G.world, F = W.places.masia; let stage = '', t = 0, v = null, boxes = [], tie = 1, warned = 0, asked = false; const go = (s) => { stage = run.stage = s; t = 0; }, home = M.places.garage || W.places.garage, left = () => boxes.filter((b) => b.on === v).length;
  return {
    intro: [['Berta', 'Tengo una masía. Era de mis padres. No voy desde hace seis años.'], ['Gael', '¿Y qué hay?'], ['Berta', 'Polvo. Y tres cajas en el pajar que ahora me hacen falta.'], ['Gael', 'Puedo ir mañana.'], ['Berta', 'Hoy. Mañana me lo habré pensado.'], ['Berta', 'Coge la Dromedario y la autovía. Y a la vuelta, sin tirones. Lo que pesa, si se mueve, manda.']],
    start() { const r = G.vida._road(home.x, home.z); v = M._spawnVeh('pickup', r.x, r.z, r.h, { color: '#c8763a' }); if (!v) { M._failStory('La Dromedario no arranca. Otro día'); return; } v.fuel = 90; v.arrowY = 2.9; const lay = () => { boxes = [[0, 0], [1, 0], [2, 0.2]].map(([a, b]) => { const q = G.physics.add({ kind: 'crate', mass: 27, x: F.x + 9 + a, y: F.y + 0.34, z: F.z + 2 + b, sleep: true }); q.job = true; q.name = 'la caja'; return q; }); }; lay();
      if (run.from) { M._park(v, { x: F.x + 2, z: F.z + 8, heading: Math.PI }); v.y = W.terrainHeight(F.x + 2, F.z + 8); go('vuelta'); for (const b of boxes) { b.p.set(v.position.x, v.y + 1.4, v.position.z + 1.6); G.physics._load(b, v, 9); } M._board(v); } else go('ida'); },
    update(dt) {
      t += dt; if (!stage || stage === 'fin') return; if (!M._vehOk(v)) { M._failStory('La Dromedario se ha quedado en la cuneta, con todo dentro'); return; } const P = G.player, on = left();
      if (stage === 'ida') { M._goldTarget = M._playerIn(v) || M._dist(M._ppos(), F) < 40 ? null : v; M.objective = 'Sube a La Comarca por la {Autovía del Sol} hasta la {Masía Quintana}'; if (P.vehicle && v.position.x < -620) M._sayOnce('campo', [['Berta', 'Mi padre decía que aquí arriba el aire no lleva sal y por eso las cosas duran.'], ['Gael', '¿Tenía razón?'], ['Berta', 'No. Pero lo decía muy bien.']]); if (M._goal({ x: F.x, z: F.z + 6, y: F.y }, { r: 9 }) && Math.abs(P.vehicle?.speed || 0) < 2) { go('carga'); M._hideCps(); M._sayNow([['Berta', 'Están junto al pozo. Las clavé yo. Verás que no soy carpintera.']]); } }
      else if (stage === 'carga') { M._goldTarget = G.physics.held ? v : null; const b = boxes.find((q) => q.on !== v && q !== G.physics.held); M.target = G.physics.held || !b ? v.position : b.p; M.objective = t < 12 && !on ? 'Coge las {cajas} con G y déjalas en la {Dromedario}' : `Carga las cajas · ${on}/3`; if (on === 1) M._sayOnce('peso', [['Gael', 'Pesan como un muerto, Berta.'], ['Berta', 'Ochenta kilos entre las tres. Los pesé.']]); if (on >= 3) { go('vuelta'); M._checkpoint('Cargado en la masía'); M._sayNow([['Gael', 'Aquí pone «cigüeñal, segundo juego». ¿Y el primero?'], ['Berta', 'El primero está enterrado.'], ['Berta', 'Conduce, niño. Con las dos manos.']]); } }
      else if (stage === 'vuelta') {
        // the straps give a little with every jerk, and tighten again when he drives smoothly
        const a = Math.abs(v._la || 0), q = Math.abs((v.yawRate || 0) * (v.speed || 0)), jerk = clamp((Math.max(a - 7.2, 0) + Math.max(q - 6.5, 0) * 1.3) * 0.13, 0, 0.6); tie = clamp(tie - jerk * dt + (jerk ? 0 : dt * 0.012), 0, 1); if (G.vehicles.t - (v._crashT ?? -9) < 0.05 && v._crashD > 30) tie = Math.max(0, tie - v._crashD * 0.0012);
        if (tie < 0.45 && !warned) { warned = 1; M._say([['Berta', 'Las oigo desde aquí. Y no estoy aquí.']]); } M.objective = `Vuelve al {Taller Quintana} sin tirones · Cinchas ${M._bar(tie, 8)}`; if (tie <= 0 || on < 2) { M._failStory('Las cinchas han cedido. El cigüeñal ha bajado la cuesta por su cuenta'); return; }
        M._goldTarget = M._playerIn(v) ? null : v; if (M._playerIn(v) && M._goal({ x: home.x, z: home.z }, { r: 9 }) && Math.abs(v.speed) < 1) { go('habla'); M._hideCps(); const pp = M._ppos(), s = M._findSpot(pp.x + 1.8, pp.z + 2.4, (x, z) => M._walkable(x, z), 16, 1);
          M._meet('tito', s, [['Berta', 'Han llegado enteras.'], ['Gael', 'Tú pusiste el otro juego en la caja de mi padre. Para que pesara.'], ['Berta', 'Puse lo que tenía a mano.'], ['Gael', 'Tenías dos a mano y los pesaste.'], ['Berta', 'Una no hace eso a ojo, Gael. Eso o se hace bien o no se hace.']], () => go('pregunta')); } }
      else if (stage === 'pregunta' && !asked) { asked = true; M.objective = 'Contesta a {Berta}'; M._ask({ who: 'Berta', text: '«Di algo. Aunque sea feo.»', options: [{ id: 'casa', label: '¿Quién cerró la caja?', sub: 'Preguntar' }, { id: 'calla', label: 'Ayúdame a bajarlas.', sub: 'Dejarlo estar' }], onPick: (id) => { flags(G).masia = id || 'calla'; go('fin'); M._scene(id === 'casa' ? [['Berta', 'Yo. Ocho tornillos. De los buenos.'], ['Berta', 'Luego la cogiste tú, con el brazo vendado. Y yo mirando si se movía.'], ['Gael', 'Se movía.'], ['Gael', 'Creí que era yo.']] : [['Berta', 'De la esquina, que tiene un clavo.'], ['Gael', 'Ya lo he visto.'], ['Berta', 'Tu padre también dejaba las preguntas para cuando tenía las manos ocupadas.'], ['Gael', '¿Y contestabas?'], ['Berta', 'A la tercera caja. Van dos.']], () => M._passStory(run.def.reward + Math.round(tie * 1000), [['Berta', 'He montado el eje. Gira solo. Ven a verlo cuando no estés enfadado.'], ['Gael', 'No estoy enfadado.'], ['Berta', 'Pues ven ahora.']]), null); } }); }
    },
    cleanup() { M._askClose?.(); for (const b of boxes) { b.on = null; G.physics.remove(b); } },
  };
}

// -------------------------------------------------------------------------------- La pista que no sale
function ensayo(M, run) {
  const G = M.G, W = G.world, T = trackLine(W), GATE = { x: -742, z: -398, y: 9 }; let stage = '', t = 0, v = null, i = 0, lap = 0, clock = 0, best = 0, cars = [], far = 0; const go = (s) => { stage = run.stage = s; t = 0; }, GOAL = 42;
  const chase = () => { for (const k of [0, 1]) { const c = M._chrome(k ? 'sports' : 'suv', { x: -742 + k * 5, z: -350 - k * 9, heading: Math.PI }, {}); if (c) { cars.push(c); M._tail(c); } } };
  return {
    intro: [['Nadia', 'He puesto tus fotos encima de un mapa de verdad. La pista de Aldana está aquí. En La Comarca, detrás de los pinos.'], ['Gael', 'En las fotos no había frenada en la última curva.'], ['Nadia', 'O el que conducía era muy malo.'], ['Gael', 'O era muy bueno y el coche no contestó.'], ['Nadia', 'De noche hay dos guardas y cenan a las once.'], ['Gael', '¿Qué cenan?'], ['Nadia', 'Tortilla. Tienes unos doce minutos, según el tamaño.']],
    start() { M._fadeTo(() => { v = M._tronador(); const s = M.places.garage || W.places.garage, r = G.vida._road(s.x, s.z); if (!v) { M._failStory('El Tronador no está para esto hoy'); return; } M._park(v, { x: r.x, z: r.z, heading: r.h }); v.fuel = Math.max(v.fuel || 0, 70); if (v.health < 700) v.health = 900; if (run.from) { M._park(v, { x: T.start.x, z: T.start.z, heading: T.start.heading }); v.y = 9; } M._board(v); go(run.from ? 'salida' : 'ida'); }, { hour: 23, title: 'LA PISTA QUE NO SALE', sub: 'Las once de la noche. Tortilla' }); },
    update(dt) {
      t += dt; if (!stage || stage === 'fin') return; if (!M._vehOk(v)) { M._failStory('El Tronador era de tu padre. Era'); return; }
      if (stage === 'ida') { M._goldTarget = M._playerIn(v) ? null : v; M.objective = 'Ve por la autovía a la {Pista de Pruebas Aldana}'; if (M._goal(GATE, { r: 9 }) && M._playerIn(v)) { go('salida'); M._checkpoint('En la pista'); M._sayNow([['Nadia', 'La verja está abierta. Tanto secreto, y la verja abierta.'], ['Gael', 'Es que nadie viene a una pista que no existe.']]); } }
      else if (stage === 'salida') { M._goldTarget = M._playerIn(v) ? null : v; M.objective = 'Colócate en la {salida} y para del todo'; if (M._goal(T.start, { r: 6 }) && M._playerIn(v) && Math.abs(v.speed) < 0.8) { i = 1; lap = clock = 0; go('vueltas'); M._sayNow([['Nadia', `Dos vueltas, y una por debajo de ${GOAL} segundos. Así sabremos a qué velocidad llegaba.`], ['Gael', 'Apunta.']]); } }
      else if (stage === 'vueltas') { clock += dt; const g = T.gates[i], n = T.gates[i % 12 + 1] || T.gates[1]; M.target = g; M._cp(0, g.x, g.z, i === 12 ? GOLD : TEAL, 8, g.y); M._cp(1, n.x, n.z, '#ffffff', 5, n.y); M.objective = `Vuelta {${lap + 1}/2} · ${clock.toFixed(1)} s${best ? ` · mejor ${best.toFixed(1)}` : ''} · baja de {${GOAL} s}`;
        if (!M._playerIn(v)) { M.objective = 'Vuelve al {Tronador}'; M.target = v.position; if (t > 90) { M._failStory('Los guardas han acabado la tortilla'); return; } }
        if (M._dist(v.position, g) < 11) { i++; if (i > 12) { best = best ? Math.min(best, clock) : clock; lap++; i = 1; clock = 0; G.audio?.play?.('pickup'); G.hud?.notify?.(`Vuelta en {${best.toFixed(1)} s}`, 2400); if (lap >= 2) { if (best > GOAL) { if (lap >= 5) { M._failStory('Los guardas han acabado la tortilla'); return; } lap = 1; M._say([['Nadia', lap ? 'Más rápido. O ponme voz de cronómetro, que lo entiendo.' : '']]); } else { go('mira'); M._hideCps(); M._checkpoint('La última curva'); M._sayNow([['Nadia', 'Ahí. En la curva de arriba. Párate y mira el suelo.']]); } } } }
      }
      else if (stage === 'mira') { const c = { x: W.places.pistaMeta.cx, z: W.places.pistaMeta.cz - 42 - 62, y: 9 }; M.objective = 'Para en la {última curva}'; if (M._goal(c, { r: 9 }) && Math.abs(M.G.player.vehicle?.speed || 0) < 1.5) { go('habla'); M._hideCps(); M._scene([['Gael', 'Aquí se acaban las marcas. Todas las vueltas, en el mismo metro.'], ['Nadia', '¿Frena ahí?'], ['Gael', 'No. Se calla ahí. Lo llevan hasta que se calla y lo empujan de vuelta a la nave.'], ['Nadia', '¿Cuántas veces?'], ['Gael', 'Cuarenta. Cincuenta.'], ['Nadia', 'Gael. Hay faros en la verja.'], ['Gael', 'Pequeña, la tortilla.']], () => { chase(); go('huye'); M._checkpoint('La última curva'); }); } }
      else if (stage === 'huye') { const n = cars.filter((c) => M._vehOk(c)); for (const c of n) M._tail(c); M._arrowTargets = n; const pp = M._ppos(), near = n.reduce((a, c) => Math.min(a, M._dist(c.position, pp)), 999); M.objective = near < 160 ? `Sal a la autovía y {piérdelos} · ${Math.round(near)} m` : 'Aguanta un poco más'; M.target = W.places.areaServicio; far = near > 160 || !n.length ? far + dt : 0; if (t > 3) M._sayOnce('cr', [['Cromo', 'Montero. Ésa era mi curva.'], ['Gael', 'Pues hay que barrerla.']]);
        if (far > 4) { go('fin'); M._arrowTargets = null; for (const c of n) M._tail(c, false); flags(G).ensayo = +best.toFixed(1); M._passStory(run.def.reward, [['Nadia', `${best.toFixed(1)} segundos. Tu padre, con ese coche, hacía ${(best + 1.4).toFixed(1)}. Lo pone en la guantera.`], ['Gael', '¿Has mirado en mi guantera?'], ['Nadia', 'Estaba buscando la otra mitad de la tortilla.']]); } }
    },
    cleanup() { M._arrowTargets = null; for (const c of cars) M._tail(c, false); },
  };
}

// -------------------------------------------------------------------------------- Kilómetro ochenta
function convoy(M, run) {
  const G = M.G, W = G.world; let stage = '', t = 0, truck = null, cars = [], hold = 0, honk = 0, gone = 0; const go = (s) => { stage = run.stage = s; t = 0; }, L = []; for (const w of ways()) if (w.k === 'auto') for (let i = 0; i < w.pts.length; i += 3) L.push(w.pts[i]);
  // the lorry keeps its lane by itself: it only needs the piece of the graph under it
  const place = () => { const N = W.nodes; let a = null, b = null, bd = 1e9; for (const r of W.roads) { if (r.name !== 'Autovía del Sol') continue; const x = (r.ax + r.bx) / 2, z = (r.az + r.bz) / 2, d = hyp(x + 180, z + 782); if (d < bd) { bd = d; a = N[r.a]; b = N[r.b]; } } if (a.x < b.x) [a, b] = [b, a]; const h = Math.atan2(b.x - a.x, b.z - a.z); return { x: a.x - Math.cos(h) * 6.4, z: a.z + Math.sin(h) * 6.4, heading: h, from: a.id, to: b.id }; };
  return {
    intro: [['Berta', 'Los Cromados vacían la fundición esta noche. Un camión, once motores. Va por la autovía al aeropuerto.'], ['Gael', '¿Quién conduce?'], ['Berta', 'Onofre. El del taxi. Le han dicho que son lavadoras.'], ['Gael', '¿Y él se lo cree?'], ['Berta', 'Le han pagado como si fueran lavadoras.'], ['Berta', 'No le embistas. Ponte a su lado, que te vea la cara, y toca el claxon. Onofre para por educación.']],
    start() { M._fadeTo(() => { const s = M.places.garage || W.places.garage, p = G.player.vehicle; if (run.from || !p) { const r = G.vida._road(s.x, s.z), c = M._spawnVeh('lince', r.x, r.z, r.h, { color: '#e8e4d8' }); if (c) M._board(c); } go('ida'); }, { hour: 21.4 }); },
    update(dt) {
      t += dt; if (!stage || stage === 'fin') return; const pp = M._ppos(), A = W.places.areaServicio;
      if (stage === 'ida') { M.objective = 'Espera al camión en el {Área de Los Almendros}, en la autovía'; if (M._goal({ x: A.x - 40, z: -784, y: A.y }, { r: 14 })) { const s = place(); truck = M._chrome('truck', s, { color: '#d8d2c4' }); if (!truck) { M._failStory('El camión ha salido antes de hora'); return; } truck.health = 1400; truck.arrowY = 4.6; truck.ai.cruise = 17; for (const k of [0, 1]) { const c = M._chrome(k ? 'sports' : 'sedan', { ...s, x: s.x + 26 + k * 14, z: s.z - 1 }); if (c) cars.push(c); } go('caza'); M._hideCps(); M._sayNow([['Nadia', 'Ahí va. Gris, con una lona, y dos coches detrás que no hacen ruido.'], ['Cromado', 'Montero en la cuneta. Avisad al camión de que no pare.']]); } }
      else if (stage === 'caza') {
        if (!truck || truck.removed || truck.exploded || truck.sinking) { M._failStory('Once motores y Onofre. No había que embestirle'); return; } const n = cars.filter((c) => M._vehOk(c)); for (const c of n) M._tail(c); truck.ai.cruise = 17; const d = M._dist(pp, truck.position), s = Math.sin(truck.heading), c = Math.cos(truck.heading), dx = pp.x - truck.position.x, dz = pp.z - truck.position.z, fwd = dx * s + dz * c, lat = Math.abs(dx * c - dz * s), by = !!G.player.vehicle && lat < 7.5 && lat > 1.5 && fwd > -3 && fwd < 9;
        M.target = truck.position; M._arrowTargets = [truck, ...n]; hold = clamp(hold + (by ? dt : -dt * 0.7), 0, 6); if (by && G.player.vehicle.hornOn) honk = 1; if (by) M._sayOnce('onofre', [['Onofre', '¡Hombre, el del motor que no suena! ¿Qué hace usted aquí?'], ['Gael', '¡Para, Onofre! ¡No son lavadoras!']]);
        M.objective = by ? `Aguanta {a su lado}${honk ? '' : ' y toca el {claxon}'} · ${M._bar(hold / 6, 8)}` : `Ponte {al lado de la cabina} del camión · ${Math.round(d)} m`; gone = d > 420 ? gone + dt : 0; if (gone > 6 || t > 260) { M._failStory('Once motores van camino del aeropuerto'); return; }
        if (hold >= 6 && (honk || t > 60)) { go('para'); M._sayNow([['Onofre', '¡Paro, paro! ¡Si es que nadie me explica nada!']]); truck.ai.mode = 'park'; truck.stopRequested = true; } }
      else if (stage === 'para') { truck.velocity.multiplyScalar(Math.max(0, 1 - dt * 1.4)); truck.stopRequested = true; const n = cars.filter((c) => M._vehOk(c)); for (const c of n) M._tail(c, t < 14); const b = { x: truck.position.x - Math.sin(truck.heading) * (truck.length / 2 + 1.4), z: truck.position.z - Math.cos(truck.heading) * (truck.length / 2 + 1.4), y: truck.y || 0 }; M.objective = 'Baja y mira en la {trasera del camión}'; if (Math.abs(truck.speed) < 0.6 && M._goal(b, { r: 2.2, foot: true })) { go('fin'); M._arrowTargets = null; M._hideCps(); for (const c of n) M._tail(c, false); const D = { x: truck.position.x + Math.cos(truck.heading) * 2.6, z: truck.position.z - Math.sin(truck.heading) * 2.6 }, o = M._spawnPed(D.x, D.z, { arch: 'worker', idle: 'stand', persistent: true, y: truck.y || 0 }); if (o) o.controller = () => {};
        M._scene([['Onofre', 'No son lavadoras.'], ['Gael', 'No.'], ['Onofre', 'Me extrañó. Una lavadora pesa más y se queja menos.'], ['Gael', 'Uno de éstos lo llevas tú, en el taxi. A ocho mil doscientas vueltas se para.'], ['Onofre', 'Yo nunca paso de tres mil. Tengo clientes mayores.'], ['Gael', 'Pues por eso estamos hablando.'], ['Onofre', '¿Y qué hago con el camión?'], ['Gael', 'Llévaselo a la comisaria Arce. Dile que es de mi parte y que falta la factura.']], () => { flags(G).convoy = 1; M._passStory(run.def.reward, [['Arce', 'Tengo un taxista en la puerta con once motores y una multa de aparcamiento.'], ['Gael', 'La multa es suya.'], ['Arce', 'La multa se la he quitado. Los motores los he contado dos veces. Siguiente vez, llame antes: no tengo sitio.']]); }, o ? { Onofre: o } : null); } }
    },
    cleanup() { M._arrowTargets = null; for (const c of cars) M._tail(c, false); if (truck) truck.stopRequested = false; },
  };
}

export class Story5 {
  constructor(G) { this.G = G; }
  init() {
    const M = this.G.missions, W = this.G.world; if (!M?.addStory || !W.places.masia || !W.places.pistaMeta || !this.G.physics || !this.G.vida) return;
    M.addStory({ id: 'masia' }, masia); M.addStory({ id: 'ensayo' }, ensayo); M.addStory({ id: 'convoy' }, convoy);
  }
}
