// SOL ROJO: life around the campaign. The jobs anybody can ask Daniel for (street race in the Centro, regatta at the pier, pictures
// from the Mirador del Zorro, family matters in Peñaluz, people of Las Salinas), the encounters of the street and, when the story is
// over, the second photograph. Everything happens in places the map already has.
import { clamp } from './util.js';
import { job, reach, meet, talk, search, photo, tune, show, say } from './trama.js';
import { HOME, P, inHome, porch, foto5, verFoto, placeGrave, noGrave } from './campaign.js';
import { streets, rail, letGo } from './story2.js';
const hyp = Math.hypot, HP = Math.PI / 2, secs = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

// ------------------------------------------------------------------------------------------------ the second photograph
const SEGUNDA = {
  steps: [
    show({ hand: 1, text: 'Daniel:\n\nEstaba detrás del espejo, pegada con cera. Tu padre la escondió de mí. De mí, que salgo en ella.\n\nDale la vuelta.\n\nE.' }),
    foto5({ date: '12 05 04' }), verFoto('Detrás, a lápiz: 12 DE MAYO DE 2004'),
    talk([['D', 'Mi padre. Salvatierra. Vidal, Ferrán. Y ella.'], ['D', 'El día de la firma. Quince años antes de la presa.'], ['D', 'Cinco personas posando. Los cinco miran al que dispara.'], ['D', 'Entonces, ¿quién hizo la foto?']]),
  ],
  end(S) { S.G.vida.flags.foto2004 = true; S.M._passStory(0, say([['D', 'La historia nunca empezó en 2019.']]), 'La historia nunca empezó en 2019', { title: '12 DE MAYO DE 2004' }); },
};

// ------------------------------------------------------------------------------------------------ a race round the Centro, against three cars
const RUTA = [[-41, 46], [118, 60], [150, -150], [-62, -168], [-150, -30]];
const carrera = {
  fade(S) { const G = S.G, q = RUTA.map(([x, z]) => S.road(x, z)); S._q = q; let L = []; for (let i = 0; i < q.length; i++) { const R = streets(G, q[i], q[(i + 1) % q.length]); L = L.concat(i ? R.slice(1) : R); } S._L = L; const a = L[0], b = L[1], h = Math.atan2(b.x - a.x, b.z - a.z), sx = Math.sin(h), cz = Math.cos(h); S._h = h; S._r = [];
    const mine = S.G.player.vehicle && !S.G.player.vehicle.air && !S.G.player.vehicle.boat ? S.G.player.vehicle : null, put = (v, k, side) => { v.position.x = a.x - sx * 7 * k + cz * side; v.position.z = a.z - cz * 7 * k - sx * side; v.heading = h; v.speed = 0; v.velocity?.set?.(0, 0, 0); };
    const v = mine || S.car('mine', 'lince', { x: a.x, z: a.z, heading: h }, { color: '#26343b' }); if (v) { put(v, 2, 0); if (!mine) S.M._board(v); } S._me = v; ['sports', 'muscle', 'levante'].forEach((t, i) => { const c = S.M._spawnVeh(t, a.x - sx * 7 * (i === 2 ? 1 : 0), a.z - cz * 7 * (i === 2 ? 1 : 0), h, { driver: 'script', locked: true, color: ['#c8402a', '#e9b44c', '#3a5f7a'][i] }); if (c) { put(c, i === 2 ? 1 : 0, i === 1 ? -3.4 : 0); c.arrowY = 2.6; S._r.push(c); } }); },
  title: 'VUELTA AL CENTRO', sub: 'Cinco controles, tres rivales y ninguna calle cortada',
  steps: [
    { enter(S) { S.n = 3; S.M._hideCps(); }, tick(S) { const k = 3 - Math.floor(S.t); if (k < S.n && k >= 0) { S.n = k; S.G.audio?.play?.(k ? 'tick' : 'ui', { volume: 0.8 }); } S.M.objective = k > 0 ? `Salida en {${k}}` : '¡Ya!'; if (S._me) { S._me.ctrl.accel = 0; S._me.velocity?.set?.(0, 0, 0); S._me.speed = 0; } return S.t > 3; } },
    { enter(S) { S._k = 1; S._fin = 0; S.music('sr_persecucion'); S._r.forEach((c, i) => { c.health = 1000; rail(S.G, c, S._L, () => [20, 18.5, 17][i]); }); }, tick(S) {
      const M = S.M, q = S._q, n = q.length, to = q[S._k % n], v = S.drives(); for (const c of S._r) if (c.done && !c._in) { c._in = 1; S._fin++; }
      const ahead = S._r.filter((c) => c._in || (c.k || 0) > S._me1).length; let b = 0, bd = 1e9; const p = M._ppos(); S._L.forEach((w, i) => { const d = hyp(w.x - p.x, w.z - p.z); if (d < bd && i >= (S._me1 || 0) - 3 && i < (S._me1 || 0) + 14) { bd = d; b = i; } }); S._me1 = Math.max(S._me1 || 0, b);
      if (!v) { M.objective = 'Vuelve al {coche}'; M.target = S._me?.position; if (S.t > 20 && !M._vehOk(S._me)) S.fail('Te has quedado sin coche'); return false; }
      M.objective = `Vuelta al Centro · control ${S._k} de ${n} · vas {${ahead + 1}.º} · ${secs(S.t)}`; if (M._goal(to, { r: 11 })) { S._k++; S.G.audio?.play?.('pickup', { volume: 0.5 }); if (S._k > n) { S._pos = S._fin + 1; S._time = S.t; return true; } } if (S.t > 300) S.fail('Ya han recogido los conos'); return false; }, leave(S) { S.music(null); } },
  ],
  end(S) { const k = S._pos, F = S.F, best = F.centro_t; if (k === 1 && (!best || S._time < best)) F.centro_t = Math.round(S._time * 10) / 10; S.M._passStory([0, 2500, 1200, 500, 100][k] || 100, say(k === 1 ? [['Abril', 'Siete años fuera y no has olvidado ni un semáforo.']] : [['Abril', `${k}.º. Conduces como quien busca aparcamiento. Vuelve cuando quieras.`]]), `${k}.º puesto · ${secs(S._time)}${F.centro_t ? ` · récord ${secs(F.centro_t)}` : ''}`, { title: k === 1 ? 'PRIMERO' : 'CARRERA TERMINADA' }); },
  cleanup(S) { for (const c of S._r || []) if (c && !c.removed) letGo(c, true); },
};

// ------------------------------------------------------------------------------------------------ the regatta of the Muelle del Sol
const BOYAS = [[586, 20], [590, -150], [690, -60], [742, 130], [760, 250], [650, 220], [600, 170], [524, 110]], ORO = 78, PLATA = 98, BRONCE = 130;
const regata = {
  title: 'REGATA DEL MUELLE', sub: `Oro ${secs(ORO)} · Plata ${secs(PLATA)} · Bronce ${secs(BRONCE)}`,
  fade(S) { const v = S.veh.boat = S.G.boats.spawn('lancha', 520, 112, HP); if (v) { v.keep = true; S.M._board(v); } },
  steps: [
    { enter(S) { S._k = 0; }, tick(S) { const M = S.M, b = S.veh.boat, q = BOYAS[S._k]; if (!M._vehOk(b)) { S.fail('La lancha no da para más'); return false; } if (S.G.player.vehicle !== b) { M.objective = 'Vuelve a la {lancha}'; M.target = b.position; return false; } M.objective = `Boya {${S._k + 1} de ${BOYAS.length}} · ${secs(S.t)}`; if (M._goal({ x: q[0], z: q[1], y: 0 }, { r: 12 })) { S._k++; S.G.audio?.play?.('pickup', { volume: 0.5 }); if (S._k >= BOYAS.length) { S._time = S.t; return true; } } if (S.t > 240) S.fail('Han apagado las balizas'); return false; } },
  ],
  end(S) { const t = S._time, m = t < ORO ? 3 : t < PLATA ? 2 : t < BRONCE ? 1 : 0, F = S.F; if (!F.regata_t || t < F.regata_t) F.regata_t = Math.round(t * 10) / 10; S.M._passStory([150, 700, 1300, 2200][m], say([['Balta', ['Has llegado. El mar no pide más.', 'Bronce. Tu padre hacía lo mismo: abría demasiado en la tercera.', 'Plata. Se te va la popa cuando te pones contento.', 'Oro. No se lo digas a nadie o tendré que volver a entrenar.'][m]]]), `${secs(t)} · mejor ${secs(F.regata_t)}`, { title: ['REGATA TERMINADA', 'BRONCE', 'PLATA', 'ORO'][m] }); },
  cleanup(S) { const v = S.veh.boat; if (v && !v.removed) v.keep = false; },
};

// ------------------------------------------------------------------------------------------------ pictures from the Mirador del Zorro
const gold = (G) => { const h = G.time.hour; return h > 17.3 && h < 19.6 || h > 6 && h < 8; };
const fotos = {
  steps: [
    photo(P('tunel', 6, -3), (S) => { const W = S.G.world.places, h = (k, y, n, c, z) => ({ name: n, caption: c, cone: 0.15, zoom: z, at: { x: W[k].x, y, z: W[k].z } }), L = [h('downtown', 42, 'las torres del Centro', 'El Centro', 28), h('port', 14, 'las grúas del puerto', 'El puerto', 24), h('eolico', 66, 'los molinos de la Cimera', 'La Cimera', 30), h('cayo', 30, 'Isla Candela', 'La isla', 22), h('molino', 14, 'el molino de Trigalejo', 'El molino', 22)]; const k = (S.F.fotos_n || 0) % 5; return [0, 1, 2].map((i) => L[(k + i) % 5]); }, 'Colócate en el {mirador}', { leash: 14, home: P('tunel', 6, -3) }),
  ],
  end(S) { const g = gold(S.G); S.F.fotos_n = (S.F.fotos_n || 0) + 1; S.M._passStory(g ? 900 : 420, say([['Lucía', g ? 'Con esa luz las publico mañana. Y te las pago como Dios manda.' : 'Están bien. Con el sol bajo estarían mejor: vuelve al atardecer y te pago el doble.']]), g ? 'Tres fotos con luz de oro' : 'Tres fotos para el archivo'); },
};

// ------------------------------------------------------------------------------------------------ the family, in Peñaluz
const cerca = (S) => S.road(porch(S).x, porch(S).z), coche = (S) => { if (!S.drives() && !S.M._vehOk(S.veh.mine)) S.car('mine', 'sedan', cerca(S), { color: '#6b7a72' }); };
const FAMILIA = [
  { name: 'El mercado de Trigalejo', steps: [
    meet('E', porch, 'Habla con {Elena}', [['E', 'El coche no me arranca y en Trigalejo hay mercado. ¿Me llevas?'], ['D', 'Claro.'], ['E', 'No hace falta que hablemos.'], ['D', 'Mejor.']]),
    reach((S) => S._m || (S._m = S.road(-676, 498)), 'Lleva a {Elena} al mercado de Trigalejo', { car: 1, with: ['E'], stop: 1, enter: coche, chat: [[7, [['E', 'Tu padre conducía igual. Con una mano y mirando de lado los campos.'], ['D', 'No me acuerdo.'], ['E', 'Yo sí. Por eso te lo cuento.']]], [24, [['E', 'Cuando te fuiste compraba pan para dos. Un año entero. Se lo daba a las gallinas.'], ['D', 'No tienes gallinas.'], ['E', 'Ya no.']]]] }),
    { enter(S) { S.off('E'); }, tick: () => true },
    search((S) => [{ at: P('molino', 5, 4)(S), label: 'comprar tomates', say: [['E', 'Ésos no. Los feos. Los feos son los que saben.']] }, { at: P('molino', -5, 7)(S), label: 'comprar pan', say: [['D', 'Una barra.'], ['E', 'Dos.']] }], 'Haz la {compra}'),
    reach(cerca, 'Volved a {Peñaluz}', { car: 1, with: ['E'], stop: 1, r: 9, chat: [[9, [['E', 'Gracias por no preguntar hoy.'], ['D', 'Otro día preguntaré.'], ['E', 'Lo sé. Otro día contestaré.']]]] }),
  ], pass: [['E', 'Quédate a cenar. Hay pan de sobra.']] },
  { name: 'El grifo de Javier', steps: [
    meet('E', porch, 'Habla con {Elena}', [['E', 'El grifo de la cocina gotea desde octubre. Tu padre decía que lo arreglaba el sábado.'], ['D', '¿Qué sábado?'], ['E', 'Eso le preguntaba yo.']]),
    search((S) => [{ at: inHome(4.4, 4.4)(S), label: 'buscar la caja de herramientas', say: [['D', 'Cada llave en su hueco. Y el hueco, dibujado a lápiz alrededor.']] }, { at: inHome(-3.6, 1.7)(S), label: 'coger la junta de goma', say: [['D', 'La había comprado. Está en su bolsa, con el recibo. Cinco de enero.']] }, { at: inHome(0, 1.6)(S), label: 'cerrar la llave de paso y cambiar la junta', say: [['D', 'Ya está. Dos minutos.']] }], 'Arregla el {grifo}'),
    talk([['E', 'Ya no suena.'], ['D', 'Era la junta.'], ['E', 'Me había acostumbrado. Por las noches parecía que había alguien más en casa.'], ['D', '¿Quieres que lo deje como estaba?'], ['E', 'No seas tonto. Siéntate, que se enfría.']]),
  ], pass: [] },
  { name: 'Flores para la ermita', late: 1, steps: [
    meet('E', porch, 'Habla con {Elena}', [['E', 'Quiero subir a San Telmo. Y no quiero subir sola.']]),
    reach((S) => S._e || (S._e = S.road(-1030, 562)), 'Lleva a {Elena} a la Ermita de San Telmo', { car: 1, with: ['E'], stop: 1, r: 10, enter: coche, chat: [[8, [['E', 'Le he traído romero. Las flores le parecían un gasto.']]], [26, [['E', 'Le fui a ver cada noche, desde octubre. Él en su cuarto y yo en la cocina. Hablábamos por la pared.'], ['D', '¿De qué?'], ['E', 'De ti. Era lo único que no nos había salido mal.']]]] }),
    { enter(S) { placeGrave(S); S.off('E'); }, tick: () => true },
    reach((S) => S._g || (S._g = placeGrave(S)), 'Acércate a la {tumba}', { foot: 1, r: 2.2 }),
    talk([['E', 'Javier. Te lo he traído.'], ['D', 'Hola, papá.'], ['E', 'Está más delgado. Pero come.'], ['D', 'Mamá.'], ['E', 'Se lo tendré que contar a alguien.']]),
  ], pass: [['E', 'Baja tú el coche. Yo me quedo un rato con él.']], cleanup: noGrave },
];
const familia = (M) => { const F = M.G.vida.flags, L = FAMILIA.filter((q) => !q.late || M.storyIndex >= 25), d = L[(F.familia_n || 0) % L.length]; return { intro: null, steps: d.steps, cleanup: d.cleanup, end(S) { F.familia_n = (F.familia_n || 0) + 1; if (S.G.vida) S.G.vida.food = Math.min(100, (S.G.vida.food || 0) + 40); S.M._passStory(0, say(d.pass), d.name, { title: 'EN FAMILIA' }); } }; };

// ------------------------------------------------------------------------------------------------ three people of Las Salinas
const S3 = (x, z) => P('salinas', x, z);
const SALINAS = [
  { name: 'Tomás, el último salinero', steps: [
    meet({ 'Tomás': [0, 0, 'armsCrossed'] }, S3(3, 0), 'Habla con {Tomás}', [['Tomás', 'Cuarenta años rastrillando sal. Mañana vienen a tapar las balsas.'], ['D', '¿Solaris?'], ['Tomás', 'Un señor con corbata. Todos tienen el mismo nombre. Ayúdeme a salvar tres sacos, que ésta ya no se hace más.']]),
    search((S) => [{ at: S3(-8, 9)(S), label: 'cargar un saco de sal' }, { at: S3(-11, -4)(S), label: 'cargar un saco de sal' }, { at: S3(-2, -11)(S), label: 'cargar el último saco', say: [['D', 'Pesa como si llevara dentro los cuarenta años.']] }], 'Recoge los {sacos}'),
    reach((S) => S._t || (S._t = S.road(-676, 498)), 'Lleva la sal al {horno de Trigalejo}', { car: 1, stop: 1, enter(S) { if (!S.drives()) S.car('mine', 'pickup', S.road(-392, 600), { color: '#8b8f86' }); }, chat: [[10, [['D', 'Mi padre compraba esta sal. Me mandaba a mí, en bicicleta. Diez años tenía.']]]] }),
  ], pass: [['Tomás', 'Mientras quede pan con ella, no la han tapado del todo.']] },
  { name: 'Inés y su padre', steps: [
    meet({ 'Inés': [0, 0, 'phone'] }, S3(3, 0), 'Habla con {Inés}', [['Inés', 'Mi padre se ha vuelto a ir. Era controlador. Cuando se pierde, va a ver aterrizar.'], ['D', '¿Al aeropuerto?'], ['Inés', 'A la puerta. No entra nunca. Dígale que es la hora del relevo: así viene.']]),
    reach((S) => { const d = S.G.world.doorById('terminal'); return S._a || (S._a = S.at(d.ox + 9, d.oz - 7)); }, 'Busca al {padre de Inés} delante de la terminal', { r: 6, foot: 1, enter(S) { if (!S.drives()) S.car('mine', 'sedan', S.road(-392, 600)); }, each(S) { if (S._a) S.who('Anselmo', S._a, 'stand', { arch: 'old' }); } }),
    talk([['Anselmo', 'El de las cuatro viene alto.'], ['D', 'Es la hora del relevo, don Anselmo.'], ['Anselmo', '¿Ya? Entonces usted es el nuevo. Tenga cuidado con la dos siete: engaña.'], ['D', 'Lo tendré. Le llevo a casa.']]),
    reach((S) => S._c || (S._c = S.road(-392, 600)), 'Lleva a {Anselmo} a casa', { car: 1, with: ['Anselmo'], stop: 1, r: 9, chat: [[8, [['Anselmo', 'Una noche despegó una avioneta sin luces. Me dijeron que no la había visto.'], ['D', '¿Cuándo fue eso?'], ['Anselmo', 'En noviembre. Siempre es noviembre.']]]] }),
  ], pass: [['Inés', 'Gracias. Mañana se volverá a ir. Pero hoy cena aquí.']] },
  { name: 'Nora y la frecuencia', steps: [
    meet({ Nora: [0, 0, 'text'] }, S3(3, 0), 'Habla con {Nora}', [['Nora', '¿Usted entiende de radios? Hay una emisora que sólo se oye aquí, por el agua salada. Y una voz.'], ['D', '¿Qué dice?'], ['Nora', 'No lo sé. Por eso le pregunto.']]),
    tune('Receptor de onda corta', [['Voz', 'Aquí la boya siete. Viento del oeste, tres nudos.'], ['Voz', 'Temperatura del agua, diecinueve grados.'], ['Voz', 'Si alguien escucha esto: me llamo Julián Mas, cuidaba el faro. Grabé el parte el último día, para que no se quedara vacío.'], ['Voz', 'Buenas noches, Candela. Apaga tú.']]),
    talk([['Nora', 'Es una grabación. De un señor que ya no está.'], ['D', 'Lleva años dando el parte a nadie.'], ['Nora', 'A nadie no. A nosotros.'], ['D', 'Apunta la frecuencia.'], ['Nora', 'Ya la tengo apuntada. En la pared, con permanente.']]),
  ], pass: [['Nora', 'Voy a contestarle. Ya sé que no sirve. Voy a contestarle igual.']] },
];
const salinas = (M) => { const F = M.G.vida.flags, d = SALINAS[(F.salinas_n || 0) % 3]; return { steps: d.steps, end(S) { F.salinas_n = (F.salinas_n || 0) + 1; S.M._passStory(600, say(d.pass), d.name, { title: 'LAS SALINAS' }); } }; };

// ------------------------------------------------------------------------------------------------ encounters in the street
const TALK = [ // people who knew something: [from story index, to, lines]
  [0, 6, [['Vecina', '¿Tú no eres el chico de Javier? Tienes su manera de andar.'], ['Daniel', 'Eso me han dicho hoy tres personas.'], ['Vecina', 'Pues somos cuatro.']]],
  [2, 12, [['Albañil', 'Yo trabajé en la presa. Nos pagaban en sobres y nos pedían que no hiciéramos fotos.'], ['Daniel', '¿Hizo alguna?'], ['Albañil', 'Hice hijos. Con eso ya tenía bastante que perder.']]],
  [6, 18, [['Camarera', 'Hay dos hombres preguntando por usted en el bar. Les he dicho que se fue en barco.'], ['Daniel', 'Gracias.'], ['Camarera', 'No me las dé. Dejan muy mala propina.']]],
  [12, 24, [['Enfermera', 'Su padre pasó por urgencias en octubre. No dio su nombre. Dejó que pusiéramos «Andrés».'], ['Daniel', '¿Dijo algo más?'], ['Enfermera', 'Que era el nombre de un compañero.']]],
  [18, 30, [['Jubilado', 'Lo de la presa lo sabíamos todos un poco. Entre todos, lo sabíamos entero.'], ['Daniel', '¿Y nadie lo dijo?'], ['Jubilado', 'Cada uno tenía sólo su trozo. Es una excusa muy cómoda.']]],
  [30, 99, [['Vecina', 'Le he visto en la foto del periódico. Sale serio.'], ['Daniel', 'Estaba serio.'], ['Vecina', 'Pues hoy tiene mejor cara. Hágase otra.']]],
];
class Calle { // one at a time, in front of him, when nothing else is going on
  constructor(G) { this.G = G; this.wait = 150; this.e = null; this.last = ''; }
  free() { const G = this.G, M = G.missions; return G.state.phase === 'playing' && !M.run && !M.side && !M.cut && !M._seq && !G.state.uiOpen && !G.world.space && !(G.police?.wanted > 0) && !G.intro?.active; }
  spot(a, b) { const G = this.G, M = G.missions, p = G.player.position, h = G.player.vehicle?.heading ?? G.player.heading; for (let i = 0; i < 14; i++) { const q = h + (Math.random() - 0.5) * 1.5, d = a + Math.random() * (b - a), x = p.x + Math.sin(q) * d, z = p.z + Math.cos(q) * d, y = G.world.groundHeightAt(x, z); if (!G.world.isWater?.(x, z) && !G.world.isRoad?.(x, z) && M._free(x, z, 0.9) && Math.abs(y - p.y) < 4) return { x, z, y }; } return null; }
  start(kind) {
    const G = this.G, M = G.missions, K = ['conocido', 'averia', 'tiron', 'turista'].filter((k) => k !== this.last); kind = kind || K[(Math.random() * K.length) | 0]; const s = this.spot(20, 36); if (!s) { this.wait = 12; return false; }
    const e = { kind, t: 0, s, peds: [], ok: false }, ped = (o) => { const p = M._spawnPed(s.x, s.z, { y: s.y, health: 120, heading: Math.atan2(G.player.position.x - s.x, G.player.position.z - s.z), ...o }); if (p) e.peds.push(p); return p; }, still = (p) => { if (p) p.controller = (a) => { a.ai.move = null; const P = G.player.position; a.ai.aim = hyp(P.x - a.position.x, P.z - a.position.z) < 8 ? P : null; }; return p; };
    if (kind === 'conocido') { const i = M.storyIndex, L = TALK.filter(([a, b]) => i >= a && i < b); if (!L.length) return false; e.lines = L[(Math.random() * L.length) | 0][2]; const w = /a$/.test(e.lines[0][0]); e.p = still(ped({ arch: 'casual', female: w, idle: 'stand' })); e.label = 'hablar'; }
    else if (kind === 'turista') { e.p = still(ped({ arch: 'tourist', idle: 'phone' })); e.label = 'dar indicaciones'; e.lines = [['Turista', 'Perdone, ¿el Muelle del Sol? El móvil dice que ya estoy en él.'], ['Daniel', 'Siga el olor a sardina y cuando se moje, ha llegado.'], ['Turista', 'Es usted el primero que me contesta hoy. Tenga, para un café.']]; e.pay = 20; }
    else if (kind === 'averia') { const r = G.vida?._road?.(s.x, s.z) || M._roadNear(s.x, s.z, 60); if (!r) return false; const v = e.v = G.vehicles.spawn('compact', r.x, r.z, r.h ?? r.heading ?? 0, { persistent: true, parked: true, locked: true }); if (v) v.hazard = true; e.s = s; e.p = still(ped({ arch: 'business', idle: 'phone' })); e.label = 'echar un vistazo al motor'; e.work = 3; e.lines = [['Conductor', 'Se ha parado en seco. Y tengo una boda. La mía.'], ['Daniel', 'Un borne suelto. Pruebe ahora.'], ['Conductor', '¡Arranca! Tenga. Y si no tiene plan a las siete, hay sitio en la mesa nueve.']]; e.pay = 180; }
    else { e.p = ped({ arch: 'casual', idle: 'stand' }); const a = e.p, h0 = Math.random() * 6.28; e.h = h0; if (a) a.controller = (q, dt = 1 / 60) => { const P = G.player.position; if (e.ok) { q.ai.move = null; return; } if ((e.re = (e.re || 0) - dt) <= 0) { e.re = 0.8; const away = Math.atan2(q.position.x - P.x, q.position.z - P.z); let b = null; for (const k of [0, 0.5, -0.5, 1, -1, 1.6, -1.6, 2.4]) { const x = q.position.x + Math.sin(away + k) * 9, z = q.position.z + Math.cos(away + k) * 9; if (!G.world.isWater?.(x, z) && M._free(x, z, 0.7)) { b = { x, z }; break; } } e.to = b || { x: P.x, z: P.z }; } q.ai.move = { x: e.to.x, z: e.to.z, speed: e.t > 14 ? 3.2 : 4.9 }; }; M._say([['Una mujer', '¡Mi bolso! ¡Que se lleva mi bolso!']]); G.hud?.notify?.('Un {tirón} en la calle: alcanza al ladrón a pie', 3600); }
    if (!e.p) { this.stop(e); return false; } e.p.arrowY = 2.4; this.e = e; this.last = kind; if (kind !== 'tiron') G.hud?.notify?.({ conocido: 'Alguien te mira como si te conociera', turista: 'Alguien anda perdido con el móvil en la mano', averia: 'Hay un coche averiado cerca' }[kind], 3200); return true;
  }
  stop(e = this.e) { if (!e) return; for (const p of e.peds) this.G.missions._drop(p); if (e.v && !e.v.removed) { e.v.hazard = false; e.v.persistent = false; } if (this.e === e) this.e = null; this.wait = 210 + Math.random() * 190; }
  pay(n) { const G = this.G; if (n) { G.missions._earn(n, true); G.audio?.play?.('pickup'); } this.n = (this.n || 0) + 1; }
  update(dt) {
    const G = this.G, M = G.missions, e = this.e; if (!e) { if (this.free() && !G.player.vehicle && (this.wait -= dt) <= 0) this.start(); return; }
    e.t += dt; const P = G.player.position, p = e.p; if (!p || p.removed || !p.alive) { this.stop(); return; } const d = hyp(P.x - p.position.x, P.z - p.position.z); if (M.run || M.side || d > 95 || e.t > 150 || G.police?.wanted > 0) { this.stop(); return; }
    if (e.ok) { if (e.t > e.end) this.stop(); return; } if (G.state.phase !== 'playing' || G.player.vehicle || G.state.uiOpen) return;
    if (e.kind === 'tiron') { if (d < 1.7) { e.ok = true; e.end = e.t + 7; M._say([['Ladrón', 'Vale, vale. Tome. No llevaba ni para el autobús.'], ['Una mujer', '¡Gracias! Espere, tenga. No, tenga, de verdad.']]); this.pay(120); } return; }
    if (d < 2.6) { M.wantsG = G.time.t; if (e.busy) { e.busy += dt; G.hud?.prompt?.('G', `Revisando · ${Math.round(clamp(e.busy / e.work, 0, 1) * 100)} %`); if (e.busy >= e.work) this.done(e); return; } G.hud?.prompt?.('G', e.label); if (G.input.action('interact')) { G.input.consume('interact'); if (e.work) { e.busy = 0.01; M._say([e.lines[0]]); } else this.done(e); } } else if (e.busy) e.busy = 0;
  }
  done(e) { const t = this.G.missions._say(e.work ? e.lines.slice(1) : e.lines); e.ok = true; e.end = e.t + t + 2; if (e.v) e.v.hazard = false; this.pay(e.pay); }
}

export class Vecinos { // G.vecinos
  constructor(G) { this.G = G; this.calle = new Calle(G); }
  init() {
    const G = this.G, M = G.missions, W = G.world, I = G.interiors; if (!M?.addExtra || !I || !W.doorById?.(HOME)) return; const S = { G, at: (x, z, r = 24, room = 0.9) => { const s = M._findSpot(x, z, (a, b) => !W.isWater?.(a, b) && M._free(a, b, room), r, 1); return { x: s.x, z: s.z, y: W.groundHeightAt(s.x, s.z) || 0, heading: 0 }; }, inn: (d, x, z, h) => { const s = I.spot(d, x, z, h); if (s) s.inn = 1; return s; } };
    const add = (id, title, label, spot, J, o = {}) => M.addExtra({ id, title, label, reward: 0, repeat: true, foot: true, places: true, spot, ...o }, job(J));
    add('foto2004', 'Doce de mayo', 'La segunda fotografía', inHome(2.2, 2.6)(S), SEGUNDA, { repeat: false, when: () => !!G.vida?.flags?.fin });
    add('vuelta_centro', 'Vuelta al Centro', 'Carrera: Vuelta al Centro', P('downtown', 12, 30)(S), carrera, { foot: false });
    add('regata', 'Regata del Muelle', 'Regata del Muelle del Sol', P('marina', 6, -2)(S), regata);
    add('fotos_zorro', 'Luz de la bahía', 'Fotos desde el Mirador del Zorro', P('tunel', -9, 1)(S), fotos, { when: () => M.storyIndex >= 7 });
    const p = porch(S); add('familia', 'En familia', 'En familia: la casa de Peñaluz', S.at(p.x + 3, p.z + 1), familia, { when: () => M.storyIndex >= 3 });
    add('salinas', 'Gente de Las Salinas', 'Gente de Las Salinas', P('salinas', -3, 2)(S), salinas);
    G.events.on?.('mission:passed', () => { this.calle.wait = Math.max(this.calle.wait, 70); });
  }
  update(dt) { this.calle.update(dt); }
}
