// SOL ROJO, Puerto Palmera. The campaign: thirty jobs in five acts, the story of Daniel Vargas. Steps and tools: trama.js.
// Facts that every scene respects:
//   2004  12 May: five people sign the project SOL ROJO (Javier, Roberto, Marcos, Ignacio Ferrán and Elena). It becomes Solaris Group.
//   2014  Elena asks Javier to leave it. He does not. She shuts the door of the house; Daniel is fifteen.
//   2018  Javier finds that the safety reports of the dam of Las Ánimas are false: there is a crack, and Solaris has known for years.
//   2019  14 November: Andrés Ibarra, a technician, dies in the gallery of the dam. Javier copies the archive and disappears: if he talks,
//         Elena's signature (the fifth) goes to court with his.
//   2020  Daniel and Álex break into a store of Solaris looking for Javier; a watchman is hurt. Solaris drops the charge in exchange for Álex. Daniel leaves.
//   2026  Javier, ill, goes back to Peñaluz in October. 2027: he dies there on 11 January. Daniel comes home on the 22nd.
import * as THREE from 'three';
import { clamp } from './util.js';
import { job, reach, meet, talk, cut, search, show, ask, escape, fight, tail, sneak, tune, code, photo, shot, say, lensMode } from './trama.js';

const hyp = Math.hypot, PI = Math.PI, HP = PI / 2;
export const HOME = 'campo_casa9010';                                                // the house of the Vargas family, in Peñaluz
export const inHome = (x, z, h = 0) => (S) => S.inn(HOME, x, z, h), porch = (S) => { const d = S.G.world.doorById(HOME); return S.at(d.ox + Math.sin(d.heading) * 1.5, d.oz + Math.cos(d.heading) * 1.5, 8); };
// the flat top of the Mirador del Zorro lies 16 m south of its mark: the mark itself is the slope over the tunnel
export const P = (k, dx = 0, dz = 0, r) => (S) => { const q = S.G.world.places[k]; return S.at(q.x + dx, q.z + dz + (k === 'tunel' ? 16 : 0), r); };
const street = (k, dx = 0, dz = 0) => (S) => { const q = S.G.world.places[k]; return S.road(q.x + dx, q.z + dz); };
/** The store nearest to a place. */
const store = (S, x, z) => { let b = null, bd = 1e9; for (const d of S.G.world.doors) if (d.kind === 'warehouse' && !d.space) { const q = hyp(d.ox - x, d.oz - z); if (q < bd) { bd = q; b = d; } } return b; };
const portStore = (S) => { const q = S.G.world.places.port; return S._ps || (S._ps = store(S, q.x, q.z)); }, saltStore = (S) => { const q = S.G.world.places.salinas; return S._ss || (S._ss = store(S, q.x, q.z)); };
const rain = (G, on) => { const X = G.gfx; if (!X?.setWeather) return; X.weatherLock = false; X.setWeather(on ? 'shower' : 'clear', { seconds: on ? 900 : 60, instant: on }); };

// ------------------------------------------------------------------------------------------------ what is written on paper
const DOC = {
  nota: { hand: 1, text: 'Daniel:\n\nNo conseguí terminar lo que empecé.\n\nNo te pido que lo termines tú. Te pido que sepas que lo intenté.\n\nJ.' },
  empresa: { title: 'Certificación de obra nº 14', text: 'Presa del Embalse de las Ánimas. Revisión decenal.\n\nEmpresa responsable: #SOLARIS GROUP, S. A.#\nResultado: APTA, sin observaciones.\n\nFirmado: ingeniero director, J. Vargas Soler.\n\n(Al margen, a lápiz) *Esta firma no es mía.*' },
  acta: { title: 'Reunión del consejo · 3 de octubre de 2019', text: 'Asisten: R. Salvatierra, M. Vidal, I. Ferrán, J. Vargas.\nExcusa su ausencia el quinto socio, que delega su voto.\n\nPunto único. El señor Vargas presenta un informe propio sobre la presa y pide parar la explotación.\nVotos a favor: uno. En contra: cuatro.\n\nEl señor Vargas anuncia que *dejará el grupo*.' },
  vuelos: { title: 'Libro de vuelo · I. Ferrán', text: 'Un vuelo cada mes, entre 2016 y 2019. Siempre a la misma hora. Siempre de vuelta en la misma pista a los treinta minutos.\n\nSalida: Punta Garza. Destino: Punta Garza.\n\nEn todas las hojas, el mismo punto marcado a lápiz: *Embalse de las Ánimas*.' },
  llave2: { title: 'Etiqueta de una llave', text: 'Cuadro de válvulas. Galería inferior.\n\nResponsable: *M. Vidal*.\n\nDetrás, escrito a mano: 14-11-2019. «Lo siento, Javier».' },
  carta: { hand: 1, text: 'Hijo:\n\nNo me fui por ti. Me fui para que no te preguntaran por mí.\n\nAquella noche murió un hombre y yo estaba a diez metros. Tengo los papeles que lo explican. También tengo miedo, y es la primera vez que lo escribo.\n\nSi denuncio, cae Roberto. Y cae otra persona, a la que quiero más que a la verdad.\n\nNo sé si algún día entenderás que se puede ser cobarde por amor. Yo todavía no lo entiendo.\n\nTu padre' },
  nomina: { title: 'Cordia Seguridad (Solaris Group) · Personal', text: 'Empleado: *Alejandro Romero Gil*\nAlta: 20 de enero de 2020\nFunción: enlace externo\n\nObservaciones: informará de cualquier contacto con *Daniel Vargas*. Mientras cumpla, no se presentará la denuncia por los hechos del almacén 9.\n\nAutoriza: R. Salvatierra.' },
  cuaderno: { hand: 1, text: 'La Candela, martes.\n\nLa fábrica abandonada era suya antes de llamarse Solaris. En la fachada aún se lee, debajo de la pintura: SOL ROJO.\n\nHay un coche negro en el puerto desde ayer. Si no vuelvo a la tasca, busca donde *no da la luz pero la ves siempre*.\n\nL. H.' },
  fundacion: { title: 'Acta fundacional · 12 de mayo de 2004', text: 'En Puerto Palmera se constituye la sociedad SOL ROJO, para el estudio y la construcción del embalse de las Ánimas.\n\nSocios fundadores:\nJavier Vargas Soler\nRoberto Salvatierra Ochoa\nMarcos Vidal Ruiz\nIgnacio Ferrán Mas\n#Elena Montes Aguirre#\n\nCada socio responderá con su firma de *todos* los actos de la sociedad.' },
  informe: { title: 'Informe Vargas · noviembre de 2019', text: 'La grieta de la galería inferior avanza once milímetros al año.\nSolaris lo sabe desde 2012. Hay siete revisiones falsas.\n\nEl 14 de noviembre pedí cerrar la válvula dos con *Andrés Ibarra* dentro de la galería. Desde la oficina dieron la orden contraria.\n\nEl archivo completo está donde la sal. La llave es el día en que nacimos todos.' },
  registro: { title: 'Notaría del Centro · Libro 88, folio 12', text: 'Comparecen el día doce de mayo de dos mil cuatro:\n\nDon Javier Vargas Soler.\nDon Roberto Salvatierra Ochoa.\nDon Marcos Vidal Ruiz.\nDon Ignacio Ferrán Mas.\nDoña *Elena Montes Aguirre*, casada con el primero.' },
};

// the five of 2004, drawn by the game itself: younger looks, one of them with the face burnt out of the print
const FIVE = ['javier', 'roberto', 'marcos', 'ferran', 'elenav'];
const young = (L, k) => (L ? { ...L, hair: { javier: '#3a2a1e', roberto: '#2a211c', marcos: '#2e1d12', ferran: '#57402a', elenav: '#3b2317' }[k], beard: k === 'ferran', beardL: false, glasses: k === 'marcos', mantle: false, coat: false } : undefined);
/** Under a fade: five people with the bay behind them, and a picture of it. burn: the fifth has no face. */
export const five = (S, o = {}) => ({ enter() { const M = S.M, G = S.G, c = S.at(G.world.places.tunel.x, G.world.places.tunel.z + 16), back = { x: G.player.position.x, y: G.player.position.y, z: G.player.position.z, heading: G.player.heading, space: G.world.space?.id || null }, hour = G.time.hour; S._ok = false; S._pho = null; let t = 0, pp = null;
  M._startSeq({ t: 0, update: (dt) => { t += dt; if (!pp) { M._fade(1, 0.3); if (t < 0.45) return false; if (!back.space) G.player.teleport(c.x - 9, S.y(c.x - 9, c.z), c.z, HP); G.interiors.forceExit?.(); G.player.teleport(c.x + 12, S.y(c.x + 12, c.z), c.z, -HP); G.time.hour = 18.3; pp = FIVE.map((k, i) => { const x = c.x + (i - 2) * 0.72, z = c.z + Math.abs(i - 2) * 0.12, p = M._spawnPed(x, z, { look: young(M.contactLook(k), k), y: S.y(x, z), heading: 0, idle: ['stand', 'armsCrossed', 'stand', 'stand', 'stand'][i] }); if (p) { p.controller = (a) => { a.ai.move = null; a.heading = 0; }; } return p; }); t = 1; return false; }
      if (t < 2.1) { M._fade(1, 0.01); return false; } const at = new THREE.Vector3(c.x, S.y(c.x, c.z) + 1.25, c.z), from = new THREE.Vector3(c.x + 0.7, at.y + 0.35, c.z + 4.9); S._pho = shot(G, from, at, 40, { tone: 'vieja', points: pp.map((p) => (p ? new THREE.Vector3(p.position.x, p.position.y + 1.62, p.position.z) : at.clone())), burn: o.burn ? 5 : 0, date: o.date }); return true; },
    finish: () => { for (const p of pp || []) M._drop(p); G.time.hour = hour; if (back.space) { const s = { ...back }; try { G.interiors.enter(back.space.split('@')[0], { instant: true }); G.player.teleport(s.x, s.y, s.z, s.heading); } catch (e) { /* he stays where he is */ } } else G.player.teleport(back.x, back.y, back.z, back.heading); G.cameraRig?.snapBehind?.(); }, then: () => { S._ok = true; } }); }, tick: () => S._ok });
export const foto5 = (o = {}) => ({ enter(S) { S._q = five(S, o); S._q.enter(); }, tick: (S) => S._q.tick() });
export const verFoto = (foot, o = {}) => show((S) => ({ photo: S._pho || document.createElement('canvas'), foot }), o);

// the grave of Javier, beside the hermitage: a stone that is only there when the story needs it
export const grave = (G) => { const g = new THREE.Group(), m = new THREE.MeshStandardMaterial({ color: '#b9b4a8', roughness: 0.95 }), cv = document.createElement('canvas'); cv.width = 512; cv.height = 640; const c = cv.getContext('2d'); c.fillStyle = '#aaa598'; c.fillRect(0, 0, 512, 640); for (let i = 0; i < 2600; i++) { c.fillStyle = `rgba(${i % 2 ? '60,60,50' : '240,236,225'},.07)`; c.fillRect((i * 197) % 512, (i * 313) % 640, 3, 3); } c.fillStyle = '#35322b'; c.textAlign = 'center'; c.font = '700 54px Georgia,serif'; c.fillText('JAVIER', 256, 230); c.fillText('VARGAS SOLER', 256, 296); c.font = '400 40px Georgia,serif'; c.fillText('1968 · 2027', 256, 372); const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.95, 0.13), [m, m, m, m, new THREE.MeshStandardMaterial({ map: t, roughness: 0.95 }), m]); s.position.y = 0.47; const b = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.12, 1.9), m); b.position.set(0, 0.05, 0.85); for (const q of [s, b]) { q.castShadow = q.receiveShadow = true; g.add(q); } const print = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.16), new THREE.MeshStandardMaterial({ color: '#e9dcc0', roughness: 0.8 })); print.rotation.x = -HP; print.position.set(0.12, 0.115, 0.5); print.visible = false; g.add(print); g.userData.print = print; G.scene.add(g); return g; };
/** The open grass in front of the hermitage: no wall, road or bush within a few metres, with the valley behind. */
export const graveSpot = (G) => { const W = G.world, q = W.places.ermita, ok = (x, z) => G.missions._free(x, z, 3.2) && !W.isRoad(x, z) && !W.isWater(x, z); for (let r = 9; r < 46; r += 3) for (let i = 0; i < 16; i++) { const a = i / 16 * PI * 2 + 0.3, x = q.x + Math.cos(a) * r, z = q.z + Math.sin(a) * r, y = W.groundHeightAt(x, z); if (ok(x, z) && Math.abs(W.groundHeightAt(x + 4, z) - y) < 0.7 && Math.abs(W.groundHeightAt(x, z + 4) - y) < 0.7 && Math.abs(W.groundHeightAt(x - 3, z - 3) - y) < 0.7) return { x, z, y }; } return { x: q.x - 9, z: q.z + 6, y: W.groundHeightAt(q.x - 9, q.z + 6) }; };
export const placeGrave = (S) => { const s = graveSpot(S.G), g = S._gr = S._gr || grave(S.G); g.position.set(s.x, s.y, s.z); g.visible = true; return { x: s.x, z: s.z + 2.6, y: s.y, heading: PI }; };
export const noGrave = (S) => { const g = S._gr; if (!g) return; S._gr = null; g.removeFromParent(); g.traverse((o) => { o.geometry?.dispose(); for (const m of [].concat(o.material || [])) { m.map?.dispose(); m.dispose(); } }); };

// ------------------------------------------------------------------------------------------------ the jobs
export const JOBS = {
  // ============================================================================================ ACTO I · El regreso
  volver: {
    hour: 19.2, fade(S) { const d = S.G.world.doorById('terminal'); S._out = S.at(d.ox + 2, d.oz - 4); S.M._goto({ ...S._out, heading: PI }); const r = S.road(d.ox + 14, d.oz - 14); S.car('his', 'sedan', r, { color: '#3b5568' }); S._al = S.at(d.ox + 6, d.oz - 8); S.who('A', S._al, 'phone'); }, title: 'ACTO I', sub: 'El regreso',
    restore(S) { const r = S.road(0, 724); S.car('his', 'sedan', r, { color: '#3b5568' }); S.M._board(S.veh.his); S.who('A', S.at(r.x + 3, r.z), 'stand'); S.ride('A'); },
    steps: [
      meet('A', (S) => S._al, 'Busca a {Álex} a la salida de la terminal', [
        ['A', 'Siete años y traes la misma bolsa.'], ['D', 'Tu mensaje decía «ven». Nada más.'], ['A', 'No sabía cómo escribir lo otro.'], ['D', 'Álex.'], ['A', 'Es tu padre, Dani. Ha muerto. El corazón. Hace once días.'], ['D', '¿Once días?'], ['A', 'Tu madre no quería que te enteraras por teléfono. Yo tampoco. Así que lo hemos hecho peor.'], ['D', 'Creía que llevaba siete años muerto.'], ['A', 'Conduce tú, anda. Te vendrá bien mirar a la carretera.']]),
      reach((S) => street('safehouse')(S), 'Conduce hasta los {Apartamentos Miramar}', { cp: 'El coche de Álex', car: 1, stop: 1, r: 11, with: ['A'], drive: 1, need: 'Sube al {coche de Álex}', chat: [
        [5, [['D', '¿Dónde estaba?'], ['A', 'En Peñaluz. Con Elena. Volvió en octubre, enfermo. Casi nadie lo supo.']]],
        [20, [['D', 'Mi madre habló conmigo en Navidad. No me dijo nada.'], ['A', 'Él se lo pidió. Eso me contó ella.']]],
        [36, [['A', 'Le alquilaron un piso, hace años. En Miramar. El recibo sigue llegando pagado y está a tu nombre.'], ['D', '¿A mi nombre? ¿Desde cuándo?'], ['A', 'Desde que te fuiste.']]],
        [54, [['D', 'Ese coche negro estaba en el aeropuerto.'], ['A', 'Hay muchos coches negros, Dani.'], ['D', 'Ya.']]]] }),
      talk((S) => [['A', 'Es ese portal. Aquí tienes la llave.'], ['D', '¿Subes?'], ['A', 'Hoy no. Descansa. Mañana ve a ver a tu madre: está en la casa de siempre, en Peñaluz.'], ['D', 'Álex. ¿Fuiste al entierro?'], ['A', 'Fuimos cuatro. Uno no se acercó.'], ['D', '¿Quién?'], ['A', 'No lo sé. Llevaba un coche negro.']]),
      cut((S) => { const v = S.veh.his; S.off('A'); S.drop('A'); if (S.G.player.vehicle) S.G.player.exitVehicle(true); if (v && !v.removed) S.G.vehicles.remove(v); const d = S.G.world.doorById('safehouse'), q = S.at(d.ox + Math.sin(d.heading) * 2, d.oz + Math.cos(d.heading) * 2); S.M._goto({ ...q, heading: d.heading + PI }); }),
    ],
    pass: [['D', 'Un piso pagado siete años. Y nadie lo había mencionado nunca.']],
  },

  siete: {
    hour: 10.2, restore(S) { S.who('E', inHome(0, 4.4)(S), 'stand'); },
    steps: [
      reach(inHome(0, 1.2), 'Entra en la {casa de los Vargas}', { r: 1.6, foot: 1 }),
      meet('E', inHome(0, 4.4, PI), 'Habla con {Elena}', [
        ['E', 'Has adelgazado.'], ['D', 'Mamá.'], ['E', 'Siéntate. O no te sientes. No sé qué se hace.'], ['D', '¿Por qué no me llamaste cuando volvió?'], ['E', 'Porque me lo pidió. Y porque estaba enfadada contigo por haberte ido y con él por haber vuelto.'], ['D', '¿Dijo algo? Al final.'], ['E', 'Preguntó si seguías mordiéndote las uñas. Le dije que no lo sabía.'], ['E', 'Sus cosas están en el cuarto. Yo no he podido abrir los cajones. Hazlo tú, por favor.']]),
      search((S) => [
        { at: inHome(-3.6, 5.3)(S), label: 'mirar el corcho de la pared', say: [['D', 'Recibos, un calendario de la cooperativa... y todos mis cumpleaños marcados. Hasta los que no estuvo.']] },
        { at: inHome(4.4, 4.4)(S), label: 'abrir el cajón de Javier', say: [['D', 'Medicinas. Un reloj parado. Y una caja metálica al fondo, envuelta en un jersey.']] },
        { at: inHome(-3.6, 1.7)(S), label: 'mirar junto al sillón', say: [['D', 'Su sillón. Desde aquí se ve la puerta y la ventana a la vez.']] }], 'Registra las {cosas de Javier}', { cp: 'Las cosas de Javier', home: inHome(0, 1.6) }),
      show(DOC.nota), show({ title: DOC.empresa.title, text: DOC.empresa.text }),
      talk([['D', 'Una nota. Un papel de una empresa. Una llave pequeña, con el número 212. Y una foto.'], ['E', '¿Una foto de qué?'], ['D', 'De gente que no conozco. ¿Quiénes son?'], ['E', 'Compañeros de trabajo, supongo. Hace mucho de eso.'], ['D', 'Ni la has mirado.'], ['E', 'No me hace falta mirarla para saber que no quiero verla.'], ['D', 'El anillo. ¿Ya no lo llevas?'], ['E', 'Me aprieta. Llévate la caja, Daniel. Pero no dejes que te lleve ella a ti.']]),
      reach((S) => porch(S), 'Sal a la {calle}', { r: 2.6, foot: 1 }),
      escape(['sedan'], { cp: 'El coche negro', home: (S) => porch(S), car: 'muscle', obj: 'Un coche te sigue desde el pueblo. {Piérdelo}', enter(S) { S.now([['D', 'El mismo coche. Ahora ya no es casualidad.']]); S.M._later2(2, () => S.G.player.vehicle || S.G.hud?.help?.('Sube a un {coche} y aléjate', 5000)); } }),
    ],
    pass: [['D', 'Nadie vigila a un hombre que no tenía nada que esconder.']],
    setup(S) { const p = porch(S), r = S.road(p.x, p.z); if (!S.drives()) S.car('mine', 'muscle', r, { color: '#7a1f24' }); },
  },

  foto: {
    hour: 18.1, intro: [['D', 'Desde aquí se ve todo. Mi padre me traía los domingos y me decía el nombre de cada obra.'], ['D', 'Nunca me dijo con quién las hacía.']],
    steps: [
      search((S) => [{ at: P('tunel', -4, 2)(S), label: 'comparar la barandilla con la foto', say: [['D', 'La barandilla es la misma. La hicieron aquí.']] }, { at: P('tunel', 6, -3)(S), label: 'buscar el punto exacto', say: [['D', 'Y el que disparó estaba justo aquí, de espaldas al túnel.']] }], 'Busca {dónde se hizo} la fotografía'),
      foto5({ burn: 1 }), verFoto('Cinco personas. A una le han quemado la cara.'),
      talk([['D', 'Mi padre, el primero. Sonríe. No recuerdo esa sonrisa.'], ['D', 'El de al lado... lo he visto esta mañana en una valla. Roberto Salvatierra. Medio Puerto Palmera lleva su nombre en la fachada.'], ['D', 'Y al quinto alguien le ha quemado la cara. Con cuidado. Sólo la cara.']]),
      photo(P('tunel', 6, -3), (S) => { const W = S.G.world.places, h = (k, y) => ({ x: W[k].x, y, z: W[k].z }); return [{ name: 'el centro de Puerto Palmera', at: h('downtown', 40), caption: 'Centro', cone: 0.16, zoom: 30 }, { name: 'el Puerto de Carga', at: h('port', 14), caption: 'Puerto de Carga', cone: 0.16, zoom: 26 }]; }, 'Vuelve al punto de la foto: {compara las obras} de Salvatierra', { cp: 'Lo que construyó', leash: 14, home: P('tunel', 6, -3) }),
      talk([['D', 'Las torres. El puerto. La autovía. El embalse, detrás de las lomas.'], ['D', 'Todo lo que se ve desde aquí lo hizo la gente de esta foto.'], ['T', 'Bonita vista.'], ['D', '¿Le conozco?'], ['T', 'No. Pero conocí a su padre, y él también venía aquí a pensar. Le fue mal.']], { enter(S) { const p = S.G.player.position, q = S.at(p.x + 5, p.z + 3, 10); S.who('T', q, 'armsCrossed', { arch: 'guard' }); } }),
      escape(['sedan', 'suv'], { cp: 'Cuesta abajo', home: P('tunel'), car: 'sedan', obj: 'Baja del mirador y {piérdelos}', enter(S) { S.drop('T'); if (!S.drives()) S.car('mine', 'sedan', S.road(-412, -782)); S.now([['D', 'Dos coches. Han venido a comprobar qué he encontrado.']]); } }),
    ],
    pass: [['D', 'Álex, soy yo. ¿Qué sabes de Roberto Salvatierra?'], ['A', 'Por teléfono no. En el Cine Coral, esta noche.']],
  },

  conocidos: {
    hour: 21.6, restore(S) { S.who('A', S.inn('cinema', 1.6, 3.5), 'stand'); },
    steps: [
      meet('A', (S) => S.inn('cinema', 1.6, 3.5), 'Entra en el {Cine Coral} y busca a Álex', [
        ['A', 'Nos colábamos por esa puerta. ¿Te acuerdas?'], ['D', 'Me acuerdo de que tú te reías y nos pillaban.'], ['A', 'Enséñame la foto.'], ['D', 'Éste es mi padre. Éste, Salvatierra.'], ['A', 'Y éste es Marcos Vidal. Era su socio. Del tercero no sé el nombre.'], ['D', '¿Vidal vive?'], ['A', 'Aquí mismo. Cada noche cena solo, en la misma mesa, y se vuelve a casa a la misma hora.'], ['D', '¿Cómo sabes tú todo eso?'], ['A', 'Es una ciudad pequeña, Dani. La gente habla.']]),
      reach((S) => { const d = S.G.world.doorById('cinema'); return S.at(d.ox + 3, d.oz, 8); }, 'Sal a la calle: {Vidal} está a punto de irse', { cp: 'Marcos Vidal', home: (S) => { const d = S.G.world.doorById('cinema'); return S.at(d.ox + 3, d.oz, 8); }, car: 'sedan', enter(S) { if (!S.drives() && !S.veh.mine) { const d = S.G.world.doorById('cinema'); S.car('mine', 'sedan', S.road(d.ox + 8, d.oz + 14), { color: '#5b6670' }); } } }),
      tail({ cp: 'Siguiendo a Vidal', home: (S) => S.road(300, 300), car: 'sedan', obj: 'Sigue el coche de {Marcos Vidal} sin que te vea', color: '#4b2f2a', route: (S) => [S.road(300, 318), S.road(80, 160), S.road(-80, 0), S.road(-240, -160), S.road(-400, -300)] }),
      talk([['D', 'Vive detrás de una verja, con cuatro cámaras y las persianas bajadas.'], ['D', 'No es la casa de un hombre rico. Es la casa de un hombre asustado.']]),
    ],
    pass: [['D', 'Álex, ya sé dónde vive.'], ['A', 'Entonces no llames a su puerta. Averigua primero de qué tiene miedo.'], ['D', 'El papel de la caja lleva un sello de la plaza. Empiezo por ahí.']],
  },

  documento: {
    hour: 11.2, intro: [['D', 'El nombre de la empresa está tachado. Pero el registro lleva el sello de la Plaza de la Libertad.'], ['D', 'Alguien de por aquí tuvo que ver pasar este papel.']],
    steps: [
      meet('notaria', P('downtown', 9, 7), 'Pregunta a la {oficial de la notaría}', [['D', 'Perdone. ¿Reconoce este sello?'], ['Oficial', 'Es nuestro. De los antiguos. ¿De dónde lo ha sacado?'], ['D', 'Era de mi padre. Javier Vargas.'], ['Oficial', 'Yo no le he dicho nada. Pero el tachón es de tinta, y la tinta vieja, a contraluz, se transparenta. Busque un cristal.']], { idle: 'text' }),
      search((S) => [{ at: P('downtown', -12, 4)(S), label: 'poner el papel a contraluz', ev: { title: 'Certificación nº 14, a contraluz', text: 'Empresa responsable: *SOLARIS GROUP, S. A.*\nDomicilio: Plaza de la Libertad, Puerto Palmera.' } }, { at: P('downtown', 2, -16)(S), label: 'leer la placa del edificio', say: [['D', 'Solaris Group. Agua, puertos, energía, seguridad. Cuatro placas y un solo timbre.']] }], 'Mira el papel {a contraluz} y busca el nombre en la plaza', { cp: 'A contraluz', home: P('downtown') }),
      talk([['D', 'Solaris Group. Ya tienes nombre.'], ['D', 'Y ese hombre lleva un rato haciéndome fotos.']], { enter(S) { const p = S.G.player.position, q = S.at(p.x + 16, p.z + 6, 14); S.who('T', q, 'phone', { arch: 'business' }); } }),
      { cp: 'El de las fotos', home: P('downtown'), enter(S) { const w = S.who('T', P('downtown', 18, 8)(S), 'phone', { arch: 'business' }); if (!w) return; w.invuln = false; const pts = [[40, 30], [78, 62], [80, 120], [30, 158], [-60, 160], [-80, 90], [-76, 20]].map(([x, z]) => S.at(x, z, 20)); S._r = S.M._runPath(w, pts, { speed: (d) => (d < 9 ? 6.3 : d < 20 ? 5.2 : 3.4) }); S.music('sr_persecucion'); S.now([['T', 'Me ha visto. Corto.']]); }, tick(S) { const w = S.ped.T, p = S.M._ppos(); if (!w || w.removed || !w.alive) { S.M.objective = ''; return true; } const d = S.M._dist(w.position, p); S.M.target = w.position; S.M._arrowTargets = [w]; S.M.objective = `Alcanza al {hombre de la cámara}, a pie · ${Math.round(d)} m`; if (S.G.player.vehicle && d < 14) S.M.objective = 'Baja y {alcánzalo a pie}'; if (d > 130 || S._r?.done) { S.fail('Se ha perdido entre la gente'); return false; } if (d < 2 && !S.G.player.vehicle) { S._r?.stop(); S.M._pose(w, 'handsUp', p); return true; } return false; }, leave(S) { S.M._arrowTargets = null; S.music(null); } },
      talk([['T', '¡Vale! ¡Vale! Yo sólo hago fotos.'], ['D', '¿Para quién?'], ['T', 'Para Cordia. Seguridad privada. Me pasan un nombre y una cara.'], ['D', '¿Qué nombre?'], ['T', 'El suyo. Desde el día que compró el billete.']]),
    ],
    pass: [['D', 'Cordia es de Solaris. Sabían que volvía antes que mi madre.'], ['M', 'Señor Vargas. Soy Marcos Vidal. Deje de dar vueltas a mi casa. Mirador de la Cimera, al final de la tarde.']],
  },

  pasado: {
    hour: 17.6, setup(S) { if (!S.drives() && !S.veh.mine) S.car('mine', 'sedan', S.road(-1000, -700), { color: '#5b6670' }); },
    steps: [
      meet('M', P('eolico', 3, 4), 'Habla con {Marcos Vidal}', [
        ['M', 'Tiene usted la forma de andar de Javier. Mirando al suelo, como si contara.'], ['D', 'Salía con usted en una foto.'], ['M', 'En una foto caben muchas cosas que luego no caben en la vida.'], ['D', '¿Qué es Solaris Group?'], ['M', 'Trabajo para tres mil familias. El agua que bebe. El puerto. Y una puerta que su padre abrió y no supo cerrar.'], ['D', 'Dígame qué le pasó.'], ['M', 'Le pasó que tenía razón. Aquí no hay nada más caro.'], ['M', 'Tengo cuarenta y seis años y duermo con la luz encendida. Entierre a su padre, Daniel. Entiérrelo del todo.'], ['D', '¿Me está amenazando?'], ['M', 'Ojalá. Le estoy rogando.']], { ask: { who: 'M', text: 'Marcos mira la carretera, no a ti. Tiene las llaves en la mano.', options: [{ id: 'dura', label: 'No voy a parar.', sub: 'Dejárselo claro' }, { id: 'blanda', label: '¿De qué tiene miedo usted?', sub: 'Preguntar por él' }], pick: (S, id) => { S.F.marcos = id; }, then: { dura: [['D', 'No voy a parar.'], ['M', 'Él dijo lo mismo. Con esas palabras.']], blanda: [['D', '¿De qué tiene miedo usted?'], ['M', 'De que un día me pregunten qué hice aquella noche. Y de contestar.']] } } }),
      reach((S) => S._dn || (S._dn = S.road(-880, -480)), (S) => (S.drives() ? `¡No hay {frenos}! Mantén el coche en la carretera · ${Math.round(Math.abs(S.drives().speed) * 3.6)} km/h` : 'Sube al {coche} y baja de la sierra'), { cp: 'La bajada', home: P('eolico'), car: 'sedan', r: 26, each(S, dt) { const v = S.drives(); if (v && !S._cutB) { S._cutB = v; S.M._later2(3, () => S.now([['D', 'El pedal se va al fondo. Han tocado los frenos.']])); S.music('sr_persecucion'); } if (v) { v.noBrakes = true; if (!v.airborne && v.speed < 17) { const s = Math.sin(v.heading), c = Math.cos(v.heading); v.velocity.x += s * dt * 2.2; v.velocity.z += c * dt * 2.2; } if (v.wrecked || v.sinking) S.fail('El coche no ha aguantado la bajada'); } else if (S._cutB && S.t > 8 && S.M._dist(S._cutB.position, S.M._ppos()) > 2) { /* he jumped out: that also counts */ S._s = S._dn; } }, leave(S) { const v = S._cutB; if (v) v.noBrakes = false; S.music(null); } }),
      talk([['D', 'Han cortado el latiguillo. Limpio. Con una herramienta.'], ['T', '¿Daniel Vargas?'], ['D', '¿Quién es?'], ['T', 'Alguien que quería a su padre. No vuelva a subir a un coche sin mirarlo. Y no se fíe de quien le fue a buscar al aeropuerto.'], ['D', 'Oiga. ¡Oiga!']], { wait: 1.2 }),
    ],
    pass: [['D', '«De quien le fue a buscar al aeropuerto». Sólo fue una persona.']],
  },

  // ============================================================================================ ACTO II · Una ciudad de mentiras
  periodista: {
    hour: 12.4, title: 'ACTO II', sub: 'Una ciudad de mentiras', fade(S) { const r = S.road(-41, 20); S.M._goto(P('downtown', -4, 3)(S)); if (!S.veh.mine) S.car('mine', 'sedan', r, { color: '#5b6670' }); },
    steps: [
      meet('L', P('downtown', 6, 9), 'Reúnete con la {mujer que te ha escrito}', [
        ['L', 'Daniel Vargas. No se siente ahí: se le ve desde la torre.'], ['D', '¿Fue usted quien me llamó?'], ['L', 'No. Yo escribo. Lucía Herrera. Hace ocho meses que investigo a Solaris Group.'], ['D', '¿Y qué tiene?'], ['L', 'Dos demandas, un piso al que han entrado y una fuente que ya no contesta. Era su padre.'], ['D', 'Mi padre no hablaba con nadie.'], ['L', 'Conmigo, once veces. Estaba investigando a la empresa que había fundado. Decía que aún le faltaba una pieza.'], ['L', 'Me citó para el doce de enero. Murió el once.'], ['D', 'Del corazón.'], ['L', 'Sí. He visto el informe. Me lo creo. Lo que no me creo es que se quedara tranquilo.'], ['L', 'Nos miran. Ha traído coche, ¿verdad?']]),
      escape(['sedan', 'suv'], { cp: 'Con Lucía', home: P('downtown'), car: 'sedan', obj: 'Saca a Lucía del Centro: {piérdelos}', enter(S) { S.who('L', P('downtown', 2, 4)(S)); const go = () => { if (S.over) return; if (S.drives()) S.ride('L'); }; S._rl = go; S.M._follow(S.ped.L); }, chat: [[4, [['L', 'El de delante es de Cordia. El de detrás, también. Ahorran en coches.']]], [18, [['D', '¿Siempre es así?'], ['L', 'No. Antes se escondían.']]]] }),
      reach((S) => S.road(-390, 420), 'Lleva a {Lucía} a Altamira', { car: 1, stop: 1, r: 12, with: ['L'], drive: 1, chat: [[2, [['L', 'Su padre me dejó un número. Doscientos doce. No sé de qué.'], ['D', 'Yo sí sé de qué. De una llave.']]], [15, [['L', 'En el Puerto de Carga hay taquillas de los años de la obra. Las antiguas van del doscientos al trescientos.'], ['D', '¿Por qué me ayuda?'], ['L', 'Porque él me pidió que, si no llegaba, se lo contara a usted. Y porque quiero saber cómo acaba.']]]] }),
      talk([['L', 'Déjeme aquí. Y tutéame, que vamos a pasar mucho rato con miedo.'], ['D', 'Vale. Ten cuidado, Lucía.'], ['L', 'El cuidado lo perdí en la segunda demanda.']]),
      { tick(S) { S.off('L'); return true; } },
    ],
    pass: [['D', 'Puerto de Carga. Taquilla 212. Esta noche.']],
  },

  cargas: {
    hour: 22.3, quiet: 1,
    steps: [
      reach((S) => { const d = portStore(S); return S.at(d.ox + Math.sin(d.heading) * 2, d.oz + Math.cos(d.heading) * 2, 8); }, 'Entra en el {almacén} del Puerto de Carga', { r: 3, foot: 1, chat: [[1, [['D', 'Vigilancia de Cordia. Para unas taquillas que no usa nadie.']]]] }),
      cut((S) => { S.G.interiors.enter(portStore(S).id, { instant: true }); }, {}),
      sneak(search((S) => { const d = portStore(S).id; return [{ at: S.inn(d, -3.2, 1.6), label: 'buscar las taquillas', say: [['D', 'De la ciento veinte a la ciento noventa. Más al fondo.']] }, { at: S.inn(d, 5.6, 9.6), label: 'abrir la taquilla 212', ev: { ...DOC.acta } }]; }, 'Encuentra la {taquilla 212}'), { cp: 'Dentro del almacén', step: { home: (S) => S.inn(portStore(S).id, 0, 0.9) }, at: (S) => S.inn(portStore(S).id, 0, 8), rounds: [[[-1.5, -5], [5.5, -5], [5.5, 3], [-1.5, 3]], [[3, 5], [-5, 5], [-5, 1]]], range: 6.5, caught: 'Los vigilantes te han visto' }),
      talk([['D', 'Cuatro votos contra uno. Mi padre se quedó solo.'], ['D', 'Cinco socios. Y el quinto no fue. Mandó el voto.'], ['X', 'Luz en el fondo. ¿Quién anda ahí?']]),
      cut((S) => { S.G.interiors.forceExit?.(); const d = portStore(S); S._o = S.road(d.ox, d.oz); if (!S.drives()) S.car('mine', 'pickup', S._o, { color: '#6b6f72' }); }),
      fight((S) => { const d = portStore(S); return S.at(d.ox, d.oz, 10); }, [[[14, 10, 'pistol'], [-14, 8, 'pistol']], [[22, -4, 'pistol'], [18, 16, 'smg']]], 'Ábrete paso entre los {vigilantes}', { cp: 'La salida', home: (S) => { const d = portStore(S); return S.at(d.ox, d.oz, 10); }, cry: [[['X', '¡Está fuera! ¡Que no llegue a la verja!']]] }),
      escape(['suv'], { obj: 'Sal del puerto y {piérdelos}' }),
    ],
    pass: [['L', '¿Lo tienes?'], ['D', 'El acta de una reunión. Mi padre quiso irse en 2019 y se lo votaron en contra.'], ['L', 'Pues hay un hombre que le sacó de aquí aquella noche. Un pescador. Sale del Muelle del Sol.']],
  },

  secretos: {
    hour: 8.1, intro: [['D', 'Baltasar Roca. Sesenta y ocho años y un barco sin nombre pintado.'], ['D', 'En el muelle dicen que no atraca cuando ve trajes. Habrá que ir a buscarlo.']],
    setup(S) { S._b0 = { x: 506, z: 108 }; }, restore(S, s) { const at = s.cp === 'De vuelta' ? { x: 742, z: 250 } : { x: 530, z: 118 }; S.veh.boat = S.G.boats.spawn('lancha', at.x, at.z, HP); S.M._board(S.veh.boat); },
    steps: [
      { enter(S) { const s = S.G.boats.slots.find((q) => q.type === 'lancha'), v = s?.v && !s.v.removed ? s.v : S.G.boats.spawn('lancha', 512, 110, HP); v.keep = true; S.veh.boat = v; v.arrowY = 2; }, tick(S) { const v = S.veh.boat; S.M.objective = 'Coge la {lancha} del Embarcadero del Sol'; S.M.target = v.position; S.M._goldTarget = v; return S.M._playerIn(v) || !!S.G.player.vehicle?.boat; } },
      { cp: 'Mar adentro', enter(S) { S._k = 0; S.now([['L', 'Te oigo. Sale hacia el este y luego costea. Mira las boyas.']]); }, tick(S) { const L = [[600, 170], [650, 60], [742, 130], [760, 250]], q = L[S._k], M = S.M; if (!S.G.player.vehicle?.boat) { M.objective = 'Vuelve a la {lancha}'; M.target = S.veh.boat.position; return false; } M.target = { x: q[0], z: q[1] }; M.objective = `Sigue el {rastro del pesquero} · ${S._k}/4`; M._cp(0, q[0], q[1], '#2de2e6', 9); if (hyp(M._ppos().x - q[0], M._ppos().z - q[1]) < 13) { S._k++; if (S._k === 2) S.say([['D', 'Ha cortado las boyas de Solaris. Una por una.'], ['L', 'Me empieza a caer bien.']]); } return S._k >= 4; } },
      { enter(S) { const v = S.veh.fish = S.G.boats.spawn('pesquero', 792, 262, 0.4); v.keep = true; v.locked = true; const p = S.who('B', { x: 792, z: 262, y: 1.1 }, 'stand'); if (p) { p.controller = null; S.G.npcs.seatPed(p, v, 'driver'); } }, tick(S) { const v = S.veh.fish, M = S.M; M.objective = 'Acércate despacio al {pesquero}'; M.target = v.position; M._goldTarget = v; return M._dist(M._ppos(), v.position) < 15 && Math.abs(S.G.player.vehicle?.speed || 0) < 5; } },
      talk([['B', 'Ni un metro más. Aquí la mar es mía.'], ['D', 'Soy el hijo de Javier Vargas.'], ['B', 'Quítate del sol, que te vea la cara.'], ['B', 'Sí. Lo eres. Le saqué yo, en noviembre de 2019. Subió mojado hasta el pecho, y no había llovido.'], ['D', '¿Mojado de qué?'], ['B', 'De agua dulce. Un hombre de mar eso lo huele. Llevaba una caja contra el cuerpo y repetía un nombre: Andrés.'], ['D', '¿Adónde le llevó?'], ['B', 'A La Candela. Tres meses durmió en la casa del farero. Cada noche miraba hacia tu pueblo.'], ['B', 'No le preguntes al mar por qué se fue. Pregúntale a la presa.'], ['B', 'Y ahora vete. Esa lancha gris no viene a pescar.']]),
      { cp: 'De vuelta', enter(S) { const p = S.M._ppos(); S.music('sr_persecucion'); for (const [dx, dz] of [[60, -50], [80, 30]]) { const v = S.G.boats.spawn('lancha', p.x + dx, p.z + dz, -HP, { livery: 1 }); if (!v) continue; v.keep = true; v.driver = 'script'; v.arrowY = 3; (S._bt = S._bt || []).push(v); v.autopilot = (c, dt) => { const q = S.M._ppos(), h = Math.atan2(q.x - c.position.x, q.z - c.position.z), a = Math.atan2(Math.sin(h - c.heading), Math.cos(h - c.heading)); c.ctrl.steer = clamp(a * 1.6, -1, 1); c.ctrl.accel = hyp(q.x - c.position.x, q.z - c.position.z) > 9 ? (Math.abs(a) < 1 ? 0.86 : 0.4) : 0.1; c.ctrl.brake = c.ctrl.reverse = 0; }; } }, tick(S, dt) { const M = S.M, L = (S._bt || []).filter((v) => M._vehOk(v)); M._arrowTargets = L; M.objective = 'Vuelve al {Muelle del Sol} sin que te embistan'; if (M._goal({ x: 512, z: 110 }, { r: 15 })) return true; if (!S.G.player.vehicle?.boat && S.t > 20 && S.G.player.swimming) { M.objective = 'Nada hasta el {muelle}'; } for (const v of L) if (M._dist(v.position, M._ppos()) < 30) S.once('gris', [['X', 'Apague el motor. Esto es zona privada de Solaris.'], ['D', 'Es el mar.']]); return false; }, leave(S) { S.M._arrowTargets = null; S.music(null); for (const v of S._bt || []) if (!v.removed) { v.autopilot = null; S.G.vehicles.remove(v); } } },
    ],
    pass: [['D', 'Agua dulce, Lucía. Mi padre salió aquella noche de la presa.'], ['L', 'Andrés. Un técnico se mató allí en 2019. «Caída accidental». Andrés Ibarra.']],
    cleanup(S) { for (const v of [S.veh.fish, ...(S._bt || [])]) if (v && !v.removed) S.G.vehicles.remove(v); if (S.veh.boat) S.veh.boat.keep = false; },
  },

  amistad: {
    hour: 16.3, intro: [['D', 'Álex me dijo que hoy no trabajaba. Y ahí está su coche, en marcha.'], ['D', 'Ojalá me equivoque.']], setup(S) { if (!S.drives()) S.car('mine', 'sedan', S.road(-392, 620), { color: '#5b6670' }); },
    steps: [
      { tick: (S) => { S.M.objective = 'Sube a un {coche}'; const c = S.veh.mine; if (c) S.M.target = c.position; return !!S.drives(); } },
      tail({ cp: 'Tras Álex', home: (S) => S.road(-392, 620), car: 'sedan', obj: 'Sigue a {Álex} por Las Salinas', color: '#3b5568', route: (S) => [S.road(-330, 620), S.road(-160, 640), S.road(20, 620), S.road(160, 640), S.road(saltStore(S).ox, saltStore(S).oz)] }),
      { enter(S) { const v = S.veh.target, q = S.at(v.position.x + 5, v.position.z + 3, 14), r = S.at(q.x + 1.9, q.z, 6); S._q = q; S.who('A', q, 'stand'); S.who('jefecordia', r, 'armsCrossed', { arch: 'bouncer' }); S._hear = 0; }, tick(S, dt) { const d = S.M._dist(S._q, S.M._ppos()); S.M.target = S._q; S.M.objective = d < 7 ? 'Demasiado cerca: {aléjate}' : `Acércate {a pie} y escucha · ${S.M._bar(S._hear, 6)}`; if (d < 7) { S._near = (S._near || 0) + dt; if (S._near > 2.5) S.fail('Han callado al verte'); return false; } S._near = 0; if (!S.G.player.vehicle && d < 17) { S._hear += dt / 13; S.once('o1', [['Cordia', 'El señor Salvatierra quiere saber qué había en la taquilla.'], ['A', 'No me lo ha dicho.'], ['Cordia', 'Pues que te lo diga. Para eso cobras.'], ['A', 'Cobro para que le dejéis en paz. Ese era el trato.']]); } return S._hear >= 1; } },
      { enter(S) { S.drop('jefecordia'); }, tick: () => true },
      meet('A', (S) => S._q, 'Ve a hablar con {Álex}', [['A', 'Dani. No es lo que...'], ['D', 'Dime tú lo que es.'], ['A', 'Trabajo para ellos. Para Cordia. Desde que te fuiste.'], ['D', 'Siete años.'], ['A', 'La noche del almacén, aquel vigilante acabó en el hospital. Tenían tu cara en la cámara. Salvatierra me llamó a su despacho y me puso dos papeles delante: tu denuncia y mi contrato.'], ['A', 'Firmé el mío.'], ['D', 'Y me dijiste que me fuera. Que tú te encargabas.'], ['A', 'Y me encargué. De la única forma que supe.'], ['D', 'Podías habérmelo dicho.'], ['A', 'Habrías vuelto.']], { cp: 'La verdad de Álex', home: (S) => S.road(-392, 620), ask: { who: 'A', text: 'Álex no aparta la mirada. Espera lo que sea.', options: [{ id: 'gracias', label: 'Me salvaste. Y me vendiste.', sub: 'Decir las dos cosas' }, { id: 'frio', label: '¿Qué les has contado de mí?', sub: 'Preguntar por el daño' }], pick: (S, id) => { S.F.alex1 = id; }, then: { gracias: [['D', 'Me salvaste. Y me vendiste. En el mismo papel.'], ['A', 'Ya lo sé. Lo leo todas las noches.']], frio: [['D', '¿Qué les has contado?'], ['A', 'Cuándo llegabas. Lo de la foto. Lo de la caja, no. Te lo juro.']] } } }),
    ],
    pass: [['L', '¿Cómo ha ido?'], ['D', 'Como tú decías.'], ['L', 'Lo siento. De verdad.'], ['L', 'Hay algo más. El tercer hombre de la foto se llamaba Ignacio Ferrán. Tenía una avioneta en Punta Garza.']],
  },

  vuelo: {
    hour: 9.8, quiet: 1, setup(S) { S._in = 0; },
    restore(S) { const v = S.veh.av = S.M._spawnVeh('avioneta', -700, 300, -2.2, { y: 130, heading: -2.2 }); if (v) { S.G.aircraft.launch(v, { speed: 48 }); S.M._board(v); } },
    steps: [
      search((S) => [{ at: S.at(-340, 905, 20), label: 'leer el libro de vuelo de Ferrán', ev: { ...DOC.vuelos } }], 'Registra el {hangar} donde guardaba la avioneta', { enter(S) { S.say([['L', 'Ferrán murió en 2021. Cáncer. Pero el aeroclub guarda los libros diez años.']]); } }),
      cut((S) => { const v = S.veh.av = S.M._aircraftAt('P1', 'avioneta'); if (v) { v.locked = false; v.arrowY = 3; } }),
      { enter(S) { S.now([['D', 'Cada mes, el mismo paseo. Treinta minutos mirando un embalse.'], ['L', '¿Sabes volar?'], ['D', 'Trabajé cuatro años fumigando campos. Es lo único útil que me llevé de aquello.']]); }, tick(S) { const v = S.veh.av; if (!S.M._vehOk(v)) { S.fail('La avioneta ha quedado inservible'); return false; } S.M.target = v.position; S.M._goldTarget = S.M._playerIn(v) ? null : v; S.M.objective = S.M._playerIn(v) ? 'Despega: {más gas} y tira suave cuando coja velocidad' : 'Sube a la {avioneta de Ferrán}'; return S.M._playerIn(v) && v.y > 24; } },
      { cp: 'En el aire', enter(S) { S._k = 0; S._rt = [[-620, 110, 760], [-900, 130, 420], [-985, 120, 170]].map(([x, y, z], i, L) => ({ x, y, z, h: i ? Math.atan2(x - L[i - 1][0], z - L[i - 1][2]) : -1.9 })); }, tick(S) { const M = S.M, v = S.veh.av, q = S._rt[S._k]; if (!M._vehOk(v)) { S.fail('La avioneta se ha perdido'); return false; } if (!M._playerIn(v)) { S.fail('Has abandonado la avioneta'); return false; } if (!q) return true; M._ring(0, q, { r: 20 }); M._ring(1, S._rt[S._k + 1] || null, { r: 20, color: '#ffffff' }); M.target = q; M.objective = `Repite la {ruta de Ferrán} · ${S._k}/3`; if (M._through(q, 20) || M._dist(v.position, q) < 34) { S._k++; M.run.data._rp = null; S.G.audio?.play?.('pickup'); if (S._k === 2) S.say([['L', '¿Qué ves?'], ['D', 'Nada. Campos. El viaducto. Y ahora, el agua.']]); } return false; }, leave(S) { S.M._hideRings(); } },
      { enter(S) { S._w = 0; S._e = S.G.world.places.embalse; }, tick(S, dt) { const M = S.M, v = S.veh.av, e = S._e; if (!M._vehOk(v) || !M._playerIn(v)) { S.fail('La avioneta se ha perdido'); return false; } const d = hyp(v.position.x - e.x, v.position.z - e.z); M.target = e; S._w += d < 190 && v.y > e.y + 15 ? dt : 0; M.objective = `Da una vuelta sobre el {embalse} y mira la presa · ${M._bar(S._w / 9, 6)}`; if (S._w > 2) S.once('p', [['D', 'La presa está remendada. Hay un parche de cemento nuevo, de lado a lado.'], ['D', 'No venía a pasear. Venía a medirlo.']]); if (S._w > 9 && !S._sh) { S._sh = 1; const c = new THREE.Vector3(e.x + 90, e.y + 70, e.z + 90); S.G.story2?.kit?.card?.(shot(S.G, c, new THREE.Vector3(e.x, e.y, e.z), 46), 'Embalse de las Ánimas', 3000); } return S._w > 11; } },
      { cp: 'El regreso', tick(S) { const v = S.veh.av, M = S.M; if (!M._vehOk(v)) { S.fail('La avioneta se ha perdido'); return false; } M.target = { x: -300, z: 1000 }; M.objective = 'Vuelve a {Punta Garza} y aterriza'; return v.air?.onGround && Math.abs(v.position.z - 960) < 130 && Math.abs(v.position.x) < 520 && v.velocity.length() < 9; } },
    ],
    pass: [['D', 'Ferrán vigilaba una grieta. Cada mes, durante tres años. Y se lo calló.'], ['L', 'O no. Tu padre grababa sus conversaciones, Daniel. Y sé quién guarda una de las cintas.'], ['L', 'Área de servicio de Los Almendros. Esta noche, a las once.']],
  },

  grabacion: {
    hour: 23.1, restore(S) { if (!S.drives()) S.car('mine', 'muscle', S.road(118, -790)); },
    steps: [
      meet('L', (S) => S.inn('campo_cafe', 0, 2.8), 'Entra en el {café de Los Almendros}', [['L', 'El camionero de la barra me ha dado esto y se ha ido sin terminarse el café.'], ['D', '¿Quién era?'], ['L', 'El chófer de tu padre en Solaris. Lleva la cinta en la guantera desde 2019.'], ['L', 'Está dañada. Habrá que buscar la voz entre el ruido.']]),
      tune('Cinta 3 · octubre de 2019', [['R', 'Siéntate, Javier. Estás cansado.'], ['J', 'Siete revisiones, Roberto. Siete firmas que no son mías.'], ['R', 'Son tuyas desde el momento en que no protestaste.'], ['J', 'Debajo de esa presa viven cuatro pueblos.'], ['R', 'Debajo de esa presa trabajan tres mil personas. Elige por cuál lloras.'], ['J', 'Me voy. Dejo Solaris. Y voy a contar lo que sé.'], ['R', 'Entonces cuéntalo todo. Cuenta también quién firmó contigo.']], { cp: 'La cinta', home: (S) => S.inn('campo_cafe', 0, 1.4) }),
      talk([['D', 'Era su voz.'], ['L', '¿Cuánto hacía que no la oías?'], ['D', 'Desde los quince. Entonces no le temblaba.'], ['L', '«Quién firmó contigo». Hay alguien a quien protegía.'], ['L', 'Daniel. Han apagado las luces de fuera.']]),
      cut((S) => { S.drop('L'); S.G.interiors.forceExit?.(); const q = S.G.world.places.areaServicio, r = S.road(q.x, q.z + 16); if (!S.drives()) S.car('mine', 'muscle', r, { color: '#7a1f24' }); S.who('L', S.at(r.x + 3, r.z - 3)); }),
      fight((S) => S.at(132, -808, 12), [[[18, 12, 'pistol'], [-18, 10, 'pistol']], [[20, -8, 'smg'], [-16, 16, 'pistol'], [4, 24, 'pistol']]], 'Protege la {cinta}', { cp: 'Los Almendros', home: (S) => S.at(132, -812, 12), who: 'L', cry: [[['X', 'La cinta. Dejadla en el suelo y nadie se hace daño.'], ['D', 'Eso ya lo he oído esta noche.']]] }),
      escape(['suv', 'sedan'], { cp: 'La autovía', home: (S) => S.at(118, -800), car: 'muscle', obj: 'Sal por la autovía con Lucía y {piérdelos}', enter(S) { const r = S.M._ppos(), p = S.who('L', S.at(r.x + 3, r.z)); if (p) S.M._follow(p); }, each: 1, chat: [[6, [['L', '¡A la autovía! ¡Ahí no nos pueden cerrar el paso!']]]] }),
    ],
    pass: [['J', '«Me voy. Dejo Solaris. Y voy a contar lo que sé».', 4200], ['L', 'Lo he copiado tres veces. Una para ti.'], ['D', 'Empieza por la presa, dijo el pescador. Pues voy a la presa.']],
  },

  // ============================================================================================ ACTO III · La traición
  embalse: {
    hour: 7.2, title: 'ACTO III', sub: 'La traición', fade(S) { S.M._goto(P('embalse', 4, 10)(S)); }, quiet: 1,
    steps: [
      sneak(search((S) => [{ at: P('embalse', -14, -12)(S), label: 'leer las marcas del agua', say: [['D', 'El nivel está dos metros por debajo de lo que publican.']] }, { at: P('embalse', 16, -18)(S), label: 'tocar el cemento nuevo', say: [['D', 'El parche tiene una grieta. El parche.']] }, { at: P('embalse', 20, 16)(S), label: 'forzar la caja del cuadro de válvulas', ev: { ...DOC.llave2 } }], 'Inspecciona la {presa} sin que te vean'), { cp: 'La presa', step: { home: P('embalse', 4, 10) }, at: P('embalse'), rounds: [[[-20, -4], [4, -16], [22, -6]], [[10, 20], [26, 8], [14, -2]], [[-12, 14], [-24, 4]]], range: 13, caught: 'Los vigilantes de la presa te han dado el alto' }),
      talk([['D', 'Una llave. «Responsable: M. Vidal». Y una disculpa.'], ['D', 'Catorce de noviembre. La noche en que murió Andrés Ibarra. La noche en que mi padre se fue.'], ['D', 'Lucía, he encontrado... ¿Lucía?'], ['L', 'Estoy conduciendo. Voy a La Candela, tengo una pista sobre la fábrica. Te llamo mañana.']]),
      reach((S) => S.road(-900, 180), 'Aléjate de la {presa}', { r: 16 }),
    ],
    pass: [['E', 'Daniel. Ven a casa. Hay algo que tendría que haberte dado hace años.']],
  },

  queda: {
    hour: 20.2, restore(S) { S.who('E', inHome(0, 4.4)(S)); },
    steps: [
      meet('E', inHome(0, 4.4, PI), 'Habla con {Elena}', [['E', 'He hecho cena para tres. La costumbre vuelve enseguida.'], ['D', 'Mamá, ¿qué querías darme?'], ['E', 'Llegó en febrero de 2020. Tú te habías ido en enero. Venía a tu nombre.'], ['D', 'Una carta suya.'], ['E', 'La abrí. Eso también lo tienes que saber.'], ['D', 'Hace siete años que tienes esto.'], ['E', 'La he quemado cuatro veces. Siempre la apago a tiempo.']]),
      show(DOC.carta),
      ask({ who: 'E', text: 'Elena tiene las manos sobre la mesa, muy quietas.', options: [{ id: 'rabia', label: 'No tenías derecho.', sub: 'Decírselo' }, { id: 'calla', label: '¿Quién es esa otra persona?', sub: 'Preguntar por la carta' }], pick: (S, id) => { S.F.carta = id; }, then: { rabia: [['D', 'He pasado siete años pensando que no se despidió.'], ['E', 'Lo sé.'], ['D', 'No. No lo sabes. Yo le odié, mamá. Para poder dormir.'], ['E', 'Yo te dejé odiarle. Me parecía más fácil que explicarte a quién quería proteger.']], calla: [['D', '«A la que quiero más que a la verdad». ¿Quién es?'], ['E', 'Come algo, Daniel.'], ['D', 'Mamá.'], ['E', 'Por favor. Hoy no.']] } }),
      search((S) => [{ at: inHome(-3.6, 1.7)(S), label: 'sentarte en el sillón de tu padre', say: [['D', 'Siete años enfadado con un hombre que miraba hacia esta casa desde un faro.']] }, { at: inHome(0.8, 2.6)(S), label: 'mirar por la ventana', say: [['D', 'Hay un coche arriba, en la curva. Con las luces apagadas.']] }], 'Quédate un momento en la {casa}', { cp: 'La carta', home: inHome(0, 1.6) }),
      talk([['E', '¿Te quedas a dormir?'], ['D', 'Me quedo hasta que se vaya ese coche.'], ['E', 'Entonces te hago la cama. Ése no se va nunca.']]),
      cut(null, { title: 'PEÑALUZ', sub: 'A la mañana siguiente', hour: 8.5 }),
    ],
    pass: [['D', 'Vidal, tengo su llave. La de la galería.'], ['M', '... Ermita de San Telmo. Venga solo.']],
  },

  socio: {
    hour: 12.2, setup: placeGrave, cleanup: noGrave,
    steps: [
      reach((S) => { const g = placeGrave(S); return g; }, 'Acércate a la {tumba de Javier}', { r: 2.2, foot: 1 }),
      talk([['D', 'Hola, papá.'], ['D', 'No he traído flores. He traído preguntas.']]),
      meet('M', P('ermita', 5, 3), 'Habla con {Marcos}', [['M', 'Vengo cada semana. Me quedo en el coche casi siempre.'], ['D', 'Era usted el del entierro.'], ['M', 'Yo tenía veintitrés años cuando firmé. Hacía las fotocopias. Me dijeron que pusiera mi nombre y fui la persona más feliz de Puerto Palmera.'], ['D', 'Catorce de noviembre de 2019.'], ['M', 'Javier bajó a la galería con Ibarra, para medir. Yo estaba en el cuadro de válvulas. Llamó Roberto. Me dijo: «Abre la dos».'], ['D', 'Y la abrió.'], ['M', 'Dije que había gente abajo. Me contestó: «No hay nadie. ¿Entiendes? No hay nadie».'], ['M', 'Su padre salió nadando. Andrés, no.'], ['D', '¿Y lo contó?'], ['M', 'Lo intentó. Fue a la comisaría, al juzgado, a un periódico. En cada sitio le esperaba alguien que ya había cenado con Salvatierra.'], ['M', 'Quise decírselo el día del entierro. Llevaba un discurso. Seis folios.']], { cp: 'Marcos', home: P('ermita'), ask: { who: 'M', text: '«Dígame algo. Lo que sea.»', options: [{ id: 'declara', label: 'Dígaselo a la madre de Andrés.', sub: 'Pedirle que hable' }, { id: 'vete', label: 'No vuelva a esta tumba.', sub: 'Cerrarle la puerta' }], pick: (S, id) => { S.F.marcos2 = id; }, then: { declara: [['D', 'A mí no. Dígaselo a la madre de Andrés.'], ['M', 'Consuelo. Sí. Todavía vive en el molino.']], vete: [['D', 'No vuelva a esta tumba.'], ['M', 'Es justo.'], ['M', 'Pregunte en el molino. La madre de Andrés sabe más que yo.']] } } }),
      talk([['M', 'Hay coches en el camino. No son míos.'], ['D', 'Quédese detrás de mí.']]),
      fight(P('ermita', 2, 2), [[[16, 12, 'pistol'], [-14, 16, 'pistol']], [[20, 2, 'smg'], [8, 22, 'pistol']]], 'Defiende a {Marcos}', { cp: 'La ermita', home: P('ermita', 2, 2), who: 'M' }),
    ],
    pass: [['M', 'Me han disparado a mí también. Veintitrés años firmando y hoy me disparan.'], ['D', 'Váyase lejos, Vidal. Y conteste al teléfono cuando le llame.'], ['D', 'Álex sabía lo de Peñaluz. Lo de la ermita. Alguien me sigue informando de mí mismo.']],
  },

  caras: {
    hour: 13.1, intro: [['D', 'Álex entrega un sobre cada martes, en la plaza. Me lo contó él, para que le creyera.'], ['D', 'Hoy es martes.']],
    steps: [
      { cp: 'El martes', home: P('downtown', -18, -8), enter(S) { const p = S.who('A', P('downtown', 20, 14)(S), 'stand'); S._en = P('downtown', -10, 22)(S); S.who('enlace', S._en, 'text', { arch: 'business' }); if (p) S._r = S.M._runPath(p, [[6, 10], [-6, 2], [-16, 10], [-9, 20]].map(([x, z]) => ({ ...P('downtown', x, z)(S), pause: 1.6 })), { speed: 1.6 }); S._sus = 0; S.music('sr_tension', 0.7); }, tick(S, dt) { const p = S.ped.A; if (!p) return false; const d = S.M._dist(p.position, S.M._ppos()); S._sus = clamp(S._sus + (d < 6 ? 0.4 : -0.15) * dt, 0, 1); S.M.target = p.position; S.M.objective = d < 6 ? `Te va a ver: {más lejos} · ${S.M._bar(S._sus, 5)}` : 'Vigila a {Álex} entre la gente, a distancia'; if (S._sus >= 1) { S.fail('Álex te ha visto'); return false; } return S._r?.done; }, leave(S) { S.music(null); } },
      photo(null, (S) => [{ name: 'la entrega del sobre', at: () => { const p = S.ped.A?.position || S._en; return { x: p.x, y: (p.y || 0) + 1.3, z: p.z }; }, cone: 0.09, zoom: 24, caption: 'Martes, 13:20' }], 'Fotografía la {entrega}'),
      cut((S) => { S.drop('A'); S.drop('enlace'); S.M._goto(S.inn('bank', 0, 3)); S._arch = 1; }, { title: 'BANCO PALMERA', sub: 'El enlace deja el sobre en un archivador' , hour: 14.2 }),
      sneak(search((S) => [{ at: S.inn('bank', -4.2, 11.6), label: 'mirar la mesa del enlace', say: [['D', 'Cordia Seguridad. Cliente: Solaris Group. Casi ni se molestan en esconderlo.']] }, { at: S.inn('bank', 4.6, 12.6), label: 'abrir el archivador', ev: { ...DOC.nomina } }], 'Encuentra el {sobre} en el archivo'), { cp: 'El archivo', step: { home: (S) => S.inn('bank', 0, 3) }, at: (S) => S.inn('bank', 0, 6), rounds: [[[-5.5, -3], [5.5, -3]], [[6, 6], [6, 0]]], range: 5.5, caught: 'El vigilante del banco te ha echado' }),
      talk([['D', '«Informará de cualquier contacto con Daniel Vargas».'], ['D', 'Yo creía que lo peor era no saberlo.']]),
      cut((S) => { S.G.interiors.forceExit?.(); S.M._goto(P('downtown')(S)); }),
    ],
    pass: [['D', 'Cine Coral. Ahora.'], ['A', '¿Ha pasado algo?'], ['D', 'Sí. Hace siete años.']],
  },

  quiebre: {
    hour: 22, restore(S) { S.who('A', S.inn('cinema', 1.6, 3.5)); },
    steps: [
      meet('A', (S) => S.inn('cinema', 1.6, 3.5), 'Habla con {Álex} en el cine', [['A', 'Están cerrando. Nos dejan un rato.'], ['D', 'Lee.'], ['A', '... ¿De dónde has sacado esto?'], ['D', '«Enlace externo». Queda bien. ¿Quién les dijo lo de la ermita?'], ['A', 'Dani...'], ['D', 'Había un hombre allí. Le dispararon. ¿Quién se lo dijo?'], ['A', 'Me preguntaron dónde estabas. Dije que rezando. Pensé que era una broma y que lo dejarían pasar.'], ['D', 'Lucía estaba sola en la isla. ¿Eso también se lo has dicho?'], ['A', '...'], ['D', 'Álex.'], ['A', 'Sí.']], { ask: { who: 'A', text: 'La pantalla está en blanco. Se oye el proyector.', options: [{ id: 'golpe', label: 'Apartarlo de un empujón', sub: 'Con las manos' }, { id: 'silencio', label: 'Devolverle la llave del piso', sub: 'Sin decir nada' }], pick: (S, id) => { S.F.quiebre = id; }, then: { golpe: [['A', 'Pégame otra vez. Me lo debes.'], ['D', 'No. A ti ya no te debo nada.']], silencio: [['A', 'No me hagas esto. Grítame.'], ['D', 'Cuando éramos críos me hiciste jurar que no te dejaría atrás. Acabas de soltarte tú.']] } } }),
      reach((S) => { const d = S.G.world.doorById('cinema'); return S.at(d.ox + 3, d.oz, 8); }, 'Sal del {cine}', { cp: 'Fuera', home: (S) => S.inn('cinema', 0, 1.2), foot: 1, r: 2.6, enter(S) { const d = S.G.world.doorById('cinema'); if (!S.veh.mine) S.car('mine', 'muscle', S.road(d.ox + 8, d.oz + 12), { color: '#7a1f24' }); } }),
      escape(['sedan', 'suv', 'sedan'], { cp: 'La encerrona', home: (S) => { const d = S.G.world.doorById('cinema'); return S.at(d.ox + 3, d.oz, 8); }, car: 'muscle', obj: 'Era una encerrona. {Piérdelos}', enter(S) { S.now([['A', '¡Dani, corre! ¡No he sido yo! ¡Nos han seguido a los dos!']]); } }),
    ],
    pass: [['D', 'Lucía, cógelo. Por favor.'], ['D', 'Apagado. Su última señal es de la isla.']],
  },

  desaparecida: {
    hour: 11, intro: [['D', 'Su coche está ahí, en el puerto. Bien aparcado. Con el café frío dentro.'], ['D', 'Nadie aparca tan bien si tiene prisa.']],
    steps: [
      search((S) => [{ at: P('cayo', 6, 4)(S), label: 'mirar dentro del coche de Lucía', say: [['D', 'El ordenador no está. El cargador, sí.']] }, { at: P('puertoIsla', -4, -4)(S), label: 'preguntar en el puerto', say: [['Pescador', 'La periodista. Preguntó por la fábrica y por el faro. Detrás de ella iban dos que no compraron ni agua.']] }], 'Busca {pistas de Lucía} en Isla Candela'),
      reach((S) => S.inn('isla_tasca', 1.6, 1.4), 'Entra en la {Tasca La Sal}', { r: 1.7, foot: 1, cp: 'La tasca', home: P('cayo') }),
      search((S) => [{ at: S.inn('isla_tasca', 1.4, 4.4), label: 'preguntar por Lucía', say: [['Tabernera', 'Dejó esto debajo del servilletero. Dijo que vendría un chico con cara de no dormir.']] }, { at: S.inn('isla_tasca', -0.6, 0.9), label: 'abrir su cuaderno', ev: { ...DOC.cuaderno } }], 'Encuentra lo que {dejó Lucía}'),
      talk([['D', '«Donde no da la luz pero la ves siempre».'], ['D', 'El pie del faro. El haz pasa por encima.']]),
      reach(P('fabrica', 0, 14), 'Comprueba antes la {fábrica abandonada}', { r: 6, cp: 'La fábrica', home: P('cayo') }),
      search((S) => [{ at: P('fabrica', -8, 10)(S), label: 'rascar la pintura del muro', say: [['D', 'Debajo pone otra cosa. S. O. L. R... «SOL ROJO».']] }, { at: P('fabrica', 10, 12)(S), label: 'recoger un teléfono roto', say: [['D', 'El de Lucía. Lo pisaron a propósito.']] }], 'Registra la {fachada}'),
      fight(P('fabrica', 0, 14), [[[16, 8, 'pistol'], [-16, 6, 'pistol'], [0, 20, 'smg']]], 'Te esperaban. {Defiéndete}', { home: P('fabrica', 0, 14), enter(S) { S.now([['X', 'El señor Salvatierra dijo que vendría. Siempre acierta.']]); } }),
    ],
    pass: [['L', 'Número nuevo. Estoy bien. Escondida. He encontrado algo importante, Daniel. No es Solaris lo que hay que buscar.'], ['L', 'Ven al faro cuando sea de noche. Y trae barco.']],
  },

  // ============================================================================================ ACTO IV · El verdadero SOL ROJO
  lucia: {
    hour: 4.8, title: 'ACTO IV', sub: 'El verdadero SOL ROJO', fade(S) { S.M._goto(P('faro', 4, 8)(S)); }, restore(S, s) { if (s.cp === 'Por el agua') { const q = S.G.world.places.puertoIsla; S.veh.boat = S.G.boats.spawn('lancha', q.x - 40, q.z + 30, -HP); S.M._board(S.veh.boat); } },
    steps: [
      meet('L', (S) => S.inn('casaJulian', 0, 4.4), 'Entra en la {casa del farero}', [['L', 'Apaga eso. Se ve desde el puerto.'], ['D', 'Creía que...'], ['L', 'Yo también. Media noche debajo de una barca, con el agua por la cintura. Ven, siéntate.'], ['D', '¿Qué has encontrado?'], ['L', 'Solaris no existe. Quiero decir: no es el principio. En 2004 había otra sociedad, con otro nombre. Cinco socios, un embalse en un papel y una fábrica alquilada.'], ['D', 'Sol Rojo.'], ['L', 'Tu padre la llamó así. Por el amanecer, la primera vez que subieron a ver el valle. Lo escribió en la pared de esta casa. Mira.'], ['D', '«Sol rojo, mar en calma. Empezamos mañana».'], ['L', 'Quince años después durmió aquí, escondido, debajo de su propia frase.']]),
      talk([['L', 'El acta original está en el Puerto de Carga. Un contenedor con dos cerraduras.'], ['D', 'Dos llaves. La de la caja de mi padre. Y la de Marcos.'], ['L', 'Hay linternas en el camino. Tres. No, cinco.']]),
      cut((S) => { S.drop('L'); S.G.interiors.forceExit?.(); S.who('L', P('faro', -2, 10)(S)); const q = S.G.world.places.puertoIsla; S.veh.boat = S.G.boats.spawn('lancha', q.x - 16, q.z + 14, -HP); if (S.veh.boat) { S.veh.boat.keep = true; S.veh.boat.arrowY = 2.4; } }),
      fight(P('faro', 0, 10), [[[18, 10, 'pistol'], [-14, 16, 'pistol']], [[14, 20, 'smg'], [-20, 6, 'pistol'], [2, 26, 'pistol']]], 'Protege a {Lucía}', { cp: 'El faro', home: P('faro', 0, 10), who: 'L' }),
      { cp: 'Hacia el puerto', home: P('faro', 0, 10), car: 'compact', enter(S) { const p = S.who('L', P('faro', 0, 8)(S)); if (p) S.M._follow(p); if (!S.drives()) { const q = S.M._ppos(); S.car('mine', 'compact', S.road(q.x, q.z), { color: '#8a8f86' }); } if (!S.veh.boat) { const q = S.G.world.places.puertoIsla; S.veh.boat = S.G.boats.spawn('lancha', q.x - 16, q.z + 14, -HP); } }, tick(S) { const b = S.veh.boat; S.M.objective = 'Baja al puerto de la isla y coge la {lancha}'; S.M.target = b.position; S.M._goldTarget = b; const v = S.drives(); if (v && Math.abs(v.speed) < 3) S.ride('L'); return !!S.G.player.vehicle?.boat; } },
      { cp: 'Por el agua', enter(S) { S.drop('L'); const v = S.G.player.vehicle, p = S.who('L', { ...S.M._ppos(), y: 1 }); if (p) { p.controller = null; if (!S.G.npcs.seatPed(p, v, 0)) S.drop('L'); } S.now([['L', 'Rodea el puente. Por debajo no nos ven.']]); }, tick(S) { S.M.objective = 'Cruza la bahía hasta el {Muelle del Sol}'; if (!S.G.player.vehicle?.boat) { S.M.objective = 'Vuelve a la {lancha}'; S.M.target = S.veh.boat.position; return false; } return S.M._goal({ x: 512, z: 110 }, { r: 16 }); } },
    ],
    pass: [['L', 'Está amaneciendo.'], ['D', 'Rojo.'], ['L', 'Ya. Ahora ya no me parece tan bonito.']],
    cleanup(S) { if (S.veh.boat) S.veh.boat.keep = false; },
  },

  origen: {
    hour: 1.2, quiet: 1,
    steps: [
      reach((S) => { const d = portStore(S); return S.at(d.ox + 2, d.oz + Math.cos(d.heading) * 3, 9); }, 'Vuelve al {Puerto de Carga}', { r: 4, foot: 1, chat: [[1, [['L', 'El contenedor 04-05 está dentro. Han doblado la guardia desde tu última visita.']]]] }),
      cut((S) => { S.G.interiors.enter(portStore(S).id, { instant: true }); }),
      sneak(search((S) => [{ at: S.inn(portStore(S).id, 6.2, 12.4), label: 'usar las dos llaves', ev: { ...DOC.fundacion } }], 'Abre el {contenedor} con las dos llaves'), { cp: 'Las dos llaves', step: { home: (S) => S.inn(portStore(S).id, 0, 0.9) }, at: (S) => S.inn(portStore(S).id, 0, 8), rounds: [[[-1.5, -5], [5.8, -5], [5.8, 1]], [[2.5, 5], [6, 3]], [[-5.5, -1], [-1.5, 3], [-1.5, -4]]], range: 6, caught: 'Te han visto junto al contenedor' }),
      talk([['D', 'Doce de mayo de 2004. Cinco firmas. Cuatro nombres y uno tachado.'], ['L', '¿Se puede leer?'], ['D', 'No. Lo han tachado dos veces. Con dos tintas distintas.'], ['L', 'Dos personas querían esconder el mismo nombre.']]),
      cut((S) => { S.G.interiors.forceExit?.(); const d = portStore(S); S.car('mine', 'truck', S.road(d.ox + 12, d.oz + 6), { color: '#8a3b2a' }); }),
      { cp: 'El camión', home: (S) => { const d = portStore(S); return S.at(d.ox, d.oz, 10); }, enter(S) { if (!S.veh.mine) { const d = portStore(S); S.car('mine', 'truck', S.road(d.ox + 12, d.oz + 6), { color: '#8a3b2a' }); } S.now([['D', 'Me llevo el contenedor entero. Que lo echen de menos.']]); }, tick(S) { const v = S.veh.mine; S.M.objective = 'Sube al {camión} cargado'; S.M.target = v.position; S.M._goldTarget = v; return S.M._playerIn(v); } },
      reach((S) => { const d = saltStore(S); return S.road(d.ox, d.oz); }, (S) => `Lleva el camión a {Las Salinas} · carga ${S.M._bar((S.veh.mine?.health || 0) / 1000, 6)}`, { car: 1, r: 13, stop: 1, enter(S) { S.chase.length = 0; S.dark('sedan', 60, 130); S.dark('suv', 70, 150); S.music('sr_persecucion'); }, each(S) { if (!S.M._vehOk(S.veh.mine)) S.fail('El camión y los papeles se han perdido'); S.M._arrowTargets = S.chase.filter((c) => S.M._vehOk(c)); }, when: (S) => S.M._playerIn(S.veh.mine), leave(S) { for (const c of S.chase) S.M._tail(c, false); S.chase.length = 0; S.music(null); } }),
    ],
    pass: [['L', 'Entre los papeles hay otra copia de la foto. La misma, sin quemar. Pero está rota por la mitad.'], ['D', '¿Falta un trozo?'], ['L', 'Falta ella. Es una mujer, Daniel. Se le ve una mano.']],
  },

  cinco: {
    hour: 18, intro: [['D', 'Mi padre apuntó un sitio detrás de la foto: «La Cimera, segunda torre, al pie».'], ['D', 'Le gustaba enterrar cosas. De pequeño hacíamos mapas.']],
    steps: [
      photo(P('eolico', 3, 4), (S) => { const W = S.G.world.places; return [{ name: 'el embalse', at: { x: W.embalse.x, y: W.embalse.y, z: W.embalse.z }, cone: 0.2, zoom: 30, caption: 'Primera pista: el agua', say: [['D', 'El agua a la izquierda...']] }, { name: 'el Mirador del Zorro', at: { x: W.tunel.x, y: W.tunel.y + 2, z: W.tunel.z }, cone: 0.2, zoom: 30, caption: 'Segunda pista: el mirador', say: [['D', '... y el Zorro al frente. Donde se cruzan, al pie de la torre.']] }]; }, 'Busca con la cámara los {puntos del dibujo}', { leash: 20 }),
      search((S) => [{ at: P('eolico', 12, -8)(S), label: 'excavar al pie de la torre', say: [['D', 'Madera. Una lata. Siempre usaba la misma clase de lata.']] }], 'Excava donde se {cruzan las líneas}', { cp: 'Al pie de la torre', home: P('eolico') }),
      foto5({ burn: 1 }), verFoto('12 de mayo de 2004. Javier, Roberto, Marcos, Ignacio... y E.'),
      talk([['D', 'Javier Vargas. Roberto Salvatierra. Marcos Vidal. Ignacio Ferrán.'], ['D', 'Y detrás, con su letra: «E., que tuvo la idea». Nada más que una letra.'], ['L', 'Cinco personas. Dos muertos, uno escondido, uno en lo alto de una torre.'], ['D', 'Y una a la que mi padre protegió hasta el final.'], ['D', 'Lleva un anillo. Plano, con una raya en medio. Yo he visto ese anillo.'], ['L', '¿Dónde?'], ['D', 'No me acuerdo. O no quiero acordarme.']]),
      fight(P('eolico', 2, 2), [[[18, 10, 'pistol'], [-16, 12, 'pistol'], [4, 20, 'smg']]], 'Han subido detrás de ti. {Defiende la foto}', { cp: 'En la cima', home: P('eolico') }),
    ],
    pass: [['L', 'Queda un testigo. La madre de Andrés Ibarra. Vive en el Molino de Trigal.'], ['D', 'El molino de Trigalejo. Voy.']],
  },

  testigo: {
    hour: 16.4, restore(S) { S.who('C', P('molino', 3, 5)(S)); },
    steps: [
      meet('C', P('molino', 3, 5), 'Habla con {Consuelo Ibarra}', (S) => [['C', 'Otro de traje no, por favor.'], ['D', 'No llevo traje, señora. Soy el hijo de Javier Vargas.'], ['C', 'Entonces pasa. Tu padre venía los domingos. Me cortaba la leña y no decía nada.'], ...(S.F.marcos2 === 'declara' ? [['C', 'Ayer vino Vidal. Se quedó en la puerta hora y media. Al final lo dijo. Le di un vaso de agua.']] : []), ['D', '¿Qué sabía mi padre, Consuelo?'], ['C', 'Que no fue un descuido. Mi Andrés descubrió que los aparatos de la presa estaban trucados para que marcaran bien. Se lo contó a Javier. Bajaron juntos a comprobarlo.'], ['C', 'Y que la presa no va a aguantar otro invierno como el del diecinueve. Ése era el secreto. No el dinero. El agua.'], ['D', 'Hay cuatro pueblos debajo.'], ['C', 'Y este molino el primero.'], ['C', 'Me ofrecieron una casa nueva. Firmar y callar. Les dije que mi hijo tenía veintiséis años y que las casas no me hacían falta.']]),
      search((S) => [{ at: P('molino', -6, 8)(S), label: 'recoger la caja de herramientas de Andrés', say: [['D', 'Un sensor abierto. Alguien le soldó un puente para que diera siempre el mismo número.']] }, { at: P('molino', 9, -3)(S), label: 'cortar un poco de leña', say: [['D', 'Los domingos. Así que aquí pasabas los domingos.']] }], 'Ayuda a Consuelo y busca el {sensor de Andrés}', { cp: 'El sensor', home: P('molino') }),
      talk([['C', 'Ahí vienen otra vez. Los de la casa nueva.'], ['D', 'Entre y cierre, Consuelo.'], ['C', 'Llevo siete años cerrando. Hoy me quedo en la puerta.']]),
      fight(P('molino', 3, 7), [[[20, 10, 'pistol'], [-18, 12, 'pistol']], [[22, -6, 'smg'], [-10, 22, 'pistol']], [[14, 20, 'pistol'], [-20, 2, 'smg'], [0, 26, 'pistol']]], 'Defiende el {molino}', { cp: 'El molino', home: P('molino', 3, 7), who: 'C', cry: [[['X', '¡Rodead la casa!']], [['C', '¡Por el trigo! ¡Vienen por el trigo!']]] }),
    ],
    pass: [['C', 'Javier me dejó un recado, por si venías. «Que vaya a la presa de noche. Que escuche».'], ['D', '¿Que escuche qué?'], ['C', 'No lo sé, hijo. Yo desde entonces no puedo ir.']],
  },

  noche: {
    hour: 22.4, title: '14 DE NOVIEMBRE DE 2019', sub: 'Lo que pasó aquella noche', fade(S) { rain(S.G, true); S.M._goto(P('embalse', 4, 12)(S)); }, setup(S) { rain(S.G, true); }, cleanup(S) { rain(S.G, false); },
    steps: [
      tune('Grabadora de Javier · 14-11-2019', [['J', 'Son las diez y cuarto. Estoy con Andrés en la entrada de la galería.'], ['J', 'Si alguien encuentra esto, que siga el camino. Lo voy contando.']], { enter(S) { S.say([['D', 'Una grabadora, dentro de una bolsa, en el hueco de la escalera. Siete años.']]); } }),
      search((S) => [{ at: P('embalse', -14, -12)(S), label: 'escuchar: el camino', say: [['J', 'Andrés mide. Once milímetros este año. Me lo enseña sin decir nada.', 4200]] }, { at: P('embalse', 16, -18)(S), label: 'escuchar: la galería', say: [['J', 'Hemos bajado. La válvula dos está cerrada, lo he comprobado yo.', 4000], ['J', 'Se oye agua. No debería oírse agua.', 3600]] }, { at: P('embalse', 20, 16)(S), label: 'escuchar: la orilla', say: [['J', '¡Andrés! ¡Andrés, la mano!', 2600], ['J', '...', 2200], ['J', 'No le he cogido. Le he tenido cogido y no le he cogido.', 4600]] }], 'Sigue los pasos de {Javier} aquella noche', { cp: 'Sus pasos', home: P('embalse', 4, 12), enter(S) { S.music('sr_memoria', 0.8); }, leave(S) { S.music(null); } }),
      talk([['D', '...'], ['D', 'Lo llevaste tú solo. Todo este tiempo.']]),
      search((S) => [{ at: P('embalse', -2, 20)(S), label: 'leer lo que escondió con la grabadora', ev: { ...DOC.informe } }], 'Recoge el {último informe}'),
      talk([['D', '«Donde la sal». Las Salinas. «El día en que nacimos todos».'], ['X', '¡Alto! ¡La compuerta! ¡Hay alguien en la compuerta!']]),
      { cp: 'La crecida', home: P('embalse', -2, 20), enter(S) { S.G.hud && S.M._timerStart(75, 'LA COMPUERTA', () => S.fail('El agua ha cortado el camino')); S._go = S.road(-900, 180); S.music('sr_persecucion'); S.now([['D', 'Han abierto la compuerta. Igual que aquella noche.']]); for (const d of [30, 46]) S.dark('suv', d + 10, 120); }, tick(S) { S.M.objective = 'Huye del {embalse} antes de que llegue el agua'; S.G.cameraRig?.shake?.(0.04); return S.M._goal(S._go, { r: 15 }); }, leave(S) { S.M._timerStop(); S.music(null); for (const c of S.chase) S.M._tail(c, false); S.chase.length = 0; } },
    ],
    pass: [['L', 'Un archivo completo. Lo preparó entero antes de desaparecer.'], ['D', 'Y no lo usó. Por esa quinta firma.'], ['L', 'En la notaría del Centro guardan el libro original. Sin tachar.'], ['D', 'Entonces ya sé adónde voy.']],
  },

  hombre: {
    hour: 23.6, intro: [['L', 'El libro 88 está en la cámara del banco. La notaría lo deja ahí desde 2010.'], ['D', '¿Seguro que quieres saberlo tú también?'], ['L', 'Yo sí. ¿Y tú?']],
    steps: [
      cut((S) => { S.M._goto(S.inn('bank', 0, 3)); }, { title: 'BANCO PALMERA', sub: '23:40' }),
      sneak(search((S) => [{ at: S.inn('bank', -4.2, 11.6), label: 'desconectar la alarma', say: [['D', 'Ya está. Tres minutos.']] }, { at: S.inn('bank', 0.2, 12.5), label: 'acercarte a la cámara', say: [['D', 'Cerradura de seis cifras. La última vez que alguien la cambió fue en 2010. Él.']] }], 'Llega a la {cámara acorazada}'), { cp: 'La cámara', step: { home: (S) => S.inn('bank', 0, 3) }, at: (S) => S.inn('bank', 0, 6), rounds: [[[-5.5, -3], [5.5, -3]], [[6, 6], [6, 0]], [[-6, 0], [-6, 6]]], range: 5.5, caught: 'La alarma del banco ha saltado' }),
      code('Cámara 88', '120504', 'Seis cifras. «La llave es el día en que nacimos todos.»', { help: 'El día de la fundación: *12 de mayo de 2004*. Día, mes y año.' }),
      show(DOC.registro),
      talk([['D', 'Elena Montes Aguirre.'], ['L', '¿La conoces?'], ['D', 'Casada con el primero.'], ['L', 'Daniel...'], ['D', 'El anillo. Una raya en medio. «Me aprieta», me dijo.'], ['D', 'El hombre detrás de todo es mi madre.']]),
      cut((S) => { S.G.interiors.forceExit?.(); S.M._goto(P('downtown', -3, -3)(S)); }, { hour: 0.4 }),
      meet('E', P('downtown', 6, 5), 'Alguien te espera en la {plaza}', [['E', 'Me ha llamado Marcos. Me ha dicho que ibas a abrir el libro.'], ['D', 'Y has venido.'], ['E', 'Llevo veintitrés años esperando a que alguien lo abriera. Prefería que no fueras tú.'], ['D', '¿Lo sabías? Lo de Andrés. Lo de la presa.'], ['E', 'Una parte. La que pude soportar.'], ['E', 'Tu padre se escondió para que no me llevaran a mí. Y yo me callé para que no te pasara nada a ti. Nos quedamos los tres solos, Daniel. Cada uno protegiendo a otro.'], ['D', 'No puedo hablar contigo ahora.'], ['E', 'Ya lo sé. Estaré en casa. Esta vez no voy a esconder nada.']], { cp: 'La plaza', home: P('downtown', -3, -3) }),
    ],
    pass: [['D', 'Hay verdades que destruyen vidas.'], ['D', 'Y mentiras que las destruyen todavía más.']],
  },

  // ============================================================================================ ACTO V · El último amanecer
  madre: {
    hour: 9.1, title: 'ACTO V', sub: 'El último amanecer', fade(S) { S.M._goto(porch(S)); }, restore(S) { S.who('E', inHome(0, 4.4)(S)); },
    steps: [
      meet('E', inHome(0, 4.4, PI), 'Entra en casa y escucha a {Elena}', [['E', 'Pregunta. Contesto a todo.'], ['D', 'Desde el principio.'], ['E', 'La idea fue mía. Un embalse, agua para el valle, luz barata. Tu padre hizo los planos. Roberto puso el dinero y la corbata.'], ['E', 'Yo llevaba las cuentas. En 2012 vi la primera revisión falsa. Roberto me dijo que pararlo dejaba a tres mil personas en la calle. Me convenció. Eso no me lo perdono: que me convenció.'], ['D', '¿Y en 2014?'], ['E', 'Le pedí a tu padre que lo dejáramos los dos. Él creía que podía arreglarlo desde dentro. Le cerré esta puerta. Vendí mi parte y borré mi nombre.'], ['D', 'El voto de 2019. El quinto. Lo delegaste.'], ['E', 'Roberto guardaba un papel mío firmado en blanco. Votó por mí, contra tu padre. Lo supe cuando volvió para morirse.']]),
      ask({ who: 'E', text: '«No te voy a pedir que me perdones. Dime sólo qué quieres que haga.»', options: [{ id: 'declara', label: 'Que lo cuentes. Todo. Con tu nombre.', sub: 'Pedirle que declare' }, { id: 'protege', label: 'Que te pongas a salvo.', sub: 'Dejarla fuera' }, { id: 'nada', label: 'No lo sé todavía.', sub: 'Ser sincero' }], pick: (S, id) => { S.F.madre = id; }, then: { declara: [['E', 'Con mi nombre. El de soltera también.'], ['E', 'Gracias. Creía que no ibas a dejarme.']], protege: [['E', 'Eso mismo dijo él. Y mira.'], ['E', 'No más escondites, Daniel. Pero te quiero por decirlo.']], nada: [['E', 'Es la primera respuesta honrada que se oye en esta casa en años.']] } }),
      talk([['E', 'Toma. El anillo. Él llevaba el otro.'], ['E', 'Y hay una cosa más: Roberto sabe que has abierto el libro. Va a mandar a alguien. Aquí.'], ['D', 'Coge el abrigo.']]),
      reach((S) => porch(S), 'Sal con {Elena}', { cp: 'Salir de Peñaluz', home: (S) => porch(S), r: 3, foot: 1, enter(S) { const p = porch(S); if (!S.drives() && !S.veh.mine) S.car('mine', 'suv', S.road(p.x, p.z), { color: '#3f4c45' }); }, leave(S) { S.drop('E'); const p = S.who('E', S.at(S.M._ppos().x + 2, S.M._ppos().z, 8)); if (p) S.M._follow(p); } }),
      reach((S) => { const d = S.G.world.doorById('safehouse'); return S.road(d.ox, d.oz); }, 'Lleva a {Elena} a tu piso de Miramar', { cp: 'El coche de Elena', home: (S) => porch(S), car: 1, stop: 1, r: 12, with: ['E'], drive: 1, enter(S) { const q = S.M._ppos(), p = S.who('E', S.at(q.x + 2, q.z, 8)); if (p && !p.seat) S.M._follow(p); S.M._later2(6, () => { if (!S.over) { S.dark('sedan', 70, 140); S.dark('suv', 80, 150); S.music('sr_persecucion'); } }); }, each(S) { S.M._arrowTargets = S.chase.filter((c) => S.M._vehOk(c)); }, leave(S) { S.M._arrowTargets = null; for (const c of S.chase) S.M._tail(c, false); S.chase.length = 0; S.music(null); }, chat: [[10, [['E', 'Conduces como él. Pegado a la derecha.']]], [26, [['D', '¿Por qué «Sol Rojo»?'], ['E', 'Porque llevábamos toda la noche en el coche y amaneció. Él dijo el nombre y los cinco nos callamos. Éramos felices, Daniel. Eso también es verdad.']]]] }),
    ],
    pass: [['E', 'Así que éste era el piso. Lo pagaba él. Yo encontraba los recibos y no preguntaba.'], ['D', 'Cierra con llave. Vuelvo esta noche.']],
  },

  archivo: {
    hour: 15.2, restore(S) { const d = saltStore(S).id; S.who('L', S.inn(d, 1.2, 4)); },
    steps: [
      reach((S) => { const d = saltStore(S); return S.at(d.ox + Math.sin(d.heading) * 2, d.oz + Math.cos(d.heading) * 2, 8); }, 'Ve al almacén de {Las Salinas}', { r: 3, foot: 1 }),
      cut((S) => { S.G.interiors.enter(saltStore(S).id, { instant: true }); S.who('L', S.inn(saltStore(S).id, 0.4, 3.4)); }),
      meet('L', (S) => S.inn(saltStore(S).id, 0.4, 3.4), 'Habla con {Lucía}', [['L', 'Cuarenta cajas, debajo de un metro de sal. Tu padre tardó un año en traerlas aquí.'], ['D', '¿Y qué dicen?'], ['L', 'Todo. Pero en desorden, a propósito. Hay que unirlo. Yo leo y tú, que le conocías, me dices con qué va.']]),
      ...[['«Hay siete revisiones de la presa firmadas por Javier. ¿Quién las firmó en realidad?»', ['Ignacio Ferrán', 'Nadie: la firma está copiada en la oficina de Roberto', 'Marcos Vidal'], 1, 'La letra es la misma en las siete. Exactamente la misma. Una firma de verdad nunca se repite.'], ['«Cordia Seguridad cobra de una cuenta llamada Ánimas. ¿Qué paga con ella?»', ['La vigilancia del puerto', 'Las obras de la autovía', 'El silencio de la gente: Consuelo, Álex, el juzgado'], 2, 'Mira los conceptos. «Casa nueva». «Denuncia retirada». Eso no son cámaras.'], ['«El 14 de noviembre, a las 22:31, hay una llamada de la torre a la presa. ¿Qué prueba?»', ['Que Roberto dio la orden de abrir la válvula', 'Que Javier avisó a Roberto', 'Que Andrés pidió ayuda'], 0, 'La llamada sale de la torre, no de la galería. Y la contesta Marcos.']].map(([q, opt, good, tip]) => ({ enter(S) { const go = () => S.M._ask({ who: 'Lucía', text: q, options: opt.map((label, i) => ({ id: String(i), label })), onPick: (id) => { if (+id === good) { S.G.audio?.play?.('pickup'); S._ok = true; } else { S._miss = (S._miss | 0) + 1; S.say([['L', tip]]); S.M._later2(3.4, () => { if (!S.over) go(); }); } } }); S._ok = false; go(); }, tick: (S) => S._ok })),
      talk([['L', 'Ya está. Es una línea recta. De una mesa de la torre a una válvula.'], ['D', '¿Puede caer?'], ['L', 'Si se publica entero, sí. Si falta una hoja, dirá que es una falsificación de un hijo resentido.'], ['L', '¿Hueles eso?'], ['D', 'Gasolina.']], { cp: 'La línea recta', home: (S) => S.inn(saltStore(S).id, 0, 1) }),
      cut((S) => { S.drop('L'); S.G.interiors.forceExit?.(); const d = saltStore(S); S.who('L', S.at(d.ox + 5, d.oz + 4)); if (!S.drives()) S.car('mine', 'muscle', S.road(d.ox + 10, d.oz + 6), { color: '#7a1f24' }); }),
      fight((S) => { const d = saltStore(S); return S.at(d.ox + 4, d.oz + 4); }, [[[16, 12, 'pistol'], [-16, 8, 'pistol'], [2, 20, 'smg']]], 'Saca las cajas del {fuego}: quítatelos de encima', { cp: 'El fuego', home: (S) => { const d = saltStore(S); return S.at(d.ox + 4, d.oz + 4); }, who: 'L' }),
      { cp: 'La caja que falta', home: (S) => { const d = saltStore(S); return S.at(d.ox + 4, d.oz + 4); }, car: 'muscle', enter(S) { const v = S.M._chrome('pickup', S.M._laneSpot(S.M._ppos(), 40, 90), { color: '#15181c' }); S.veh.thief = v; if (v) { v.ai.cruise = 21; v.arrowY = 3; } S.music('sr_persecucion'); S.now([['L', '¡La caja de las llamadas! ¡Se la llevan en la camioneta!']]); }, tick(S) { const v = S.veh.thief; if (!v) return true; if (v.removed) { S.fail('La caja se ha perdido'); return false; } v.ai.cruise = 21; const d = S.M._dist(v.position, S.M._ppos()); S.M.target = v.position; S.M._arrowTargets = [v]; S._d0 = S._d0 || v.health; const k = clamp((S._d0 - v.health) / 320, 0, 1); S.M.objective = `Embiste la {camioneta} hasta que pare · ${S.M._bar(k, 6)}`; if (d > 380) { S.fail('La camioneta se ha ido con la caja'); return false; } return k >= 1 || v.wrecked || v.exploded; }, leave(S) { S.M._arrowTargets = null; S.music(null); } },
    ],
    pass: [['D', 'La tengo. Con un golpe, pero la tengo.'], ['L', 'Entonces está completo. Por primera vez desde 2019.'], ['A', 'Dani. Sé que no quieres oírme. Estoy en el Coral. Cinco minutos.']],
  },

  empezar: {
    hour: 20.4, restore(S) { S.who('A', S.inn('cinema', 1.6, 3.5)); },
    steps: [
      meet('A', (S) => S.inn('cinema', 1.6, 3.5), 'Escucha a {Álex}', (S) => [['A', S.F.quiebre === 'golpe' ? 'Todavía me duele la mandíbula. Me alegro.' : 'He traído la llave que me devolviste. No sabía dónde dejarla.'], ['D', 'Cinco minutos.'], ['A', 'He dejado Cordia. Bueno, me he ido corriendo de Cordia, que es distinto.'], ['A', 'Perdóname. Por lo de ahora, no por lo de entonces. Lo de entonces lo volvería a hacer, mejor.'], ['D', '¿Cómo?'], ['A', 'Contándotelo.'], ['A', 'Salvatierra sale de la ciudad mañana por la noche. Antes va a vaciar su caja del puerto. Conozco los turnos, los códigos y al del barco.'], ['A', 'Puedes creerme o puedes no creerme. Yo voy a ir igual.']]),
      ask({ who: 'A', text: 'Álex deja la llave sobre la barra, entre los dos.', options: [{ id: 'si', label: 'Coger la llave. Vamos juntos.', sub: 'Volver a confiar en él' }, { id: 'no', label: 'Dejarla ahí. Iré sin ti.', sub: 'No volver a confiar' }], pick: (S, id) => { S.F.alex = id; }, then: { si: [['D', 'Si me vuelves a mentir, que sea para algo mejor que esto.'], ['A', 'Trato hecho.'], ['D', 'Trae los turnos. Y come algo, que pareces un fantasma.']], no: [['D', 'Te creo. Pero no voy a darte la espalda esta noche.'], ['A', 'Lo entiendo.'], ['A', 'Toma los turnos igualmente. No los uses por mí. Úsalos por Andrés.']] } }),
      { enter(S) { const d = S.G.world.doorById('cinema'); S._ex = S.at(d.ox + 3, d.oz, 8); if (!S.drives()) S.car('mine', 'sports', S.road(d.ox + 8, d.oz + 12), { color: '#26343b' }); }, tick(S) { S.M.objective = 'Sal a la {calle}'; return S.M._goal(S._ex, { r: 2.8, foot: 1 }); } },
      escape(['sedan', 'suv'], { cp: 'Los turnos', home: (S) => { const d = S.G.world.doorById('cinema'); return S.at(d.ox + 3, d.oz, 8); }, car: 'sports', obj: 'Cordia busca a Álex. {Despístalos}', enter(S) { if (S.F.alex === 'si') { const q = S.M._ppos(), p = S.who('A', S.at(q.x + 2, q.z, 6)); if (p) S.M._follow(p); S._with = 1; } }, chat: [[5, [['D', 'Están en todas las esquinas.']]], [16, [['A', 'Gira en la siguiente. En la otra hay una cámara. La puse yo.']]]] }),
    ],
    pass: (S) => (S.F.alex === 'si' ? [['A', 'Mañana, en el Muelle del Sol. Como cuando robábamos la barca de mi tío.'], ['D', 'Se hundió.'], ['A', 'Ésta la he alquilado.']] : [['L', '¿Vas a ir solo?'], ['D', 'Contigo al teléfono. Ya no es ir solo.']]),
  },

  viaje: {
    hour: 2.2, quiet: 1, setup(S) { S._b0 = { x: 512, z: 110 }; },
    restore(S, s) { if (s.cp === 'Mar negro') { S.veh.boat = S.G.boats.spawn('lancha', 540, 100, -HP); S.M._board(S.veh.boat); } },
    steps: [
      meet('L', P('marina', -6, 4), 'Reúnete con los tuyos en el {Muelle del Sol}', (S) => [['L', 'El archivo está en tres sitios. Si esta noche sale mal, sale igual a las ocho.'], ...(S.F.alex === 'si' ? [['A', 'El barco de Cordia pasa cada cuatro minutos. Con foco. Apagad las luces y no corráis.']] : [['D', 'Álex dejó escritos los turnos. Un barco, cada cuatro minutos, con foco.']]), ['D', '¿Y Salvatierra?'], ['L', 'Su caja está en el almacén del puerto. Dentro hay un libro negro, con las órdenes de su puño y letra. Es lo único que no se puede copiar.'], ['D', 'Entonces voy a por el original.'], ['L', 'Daniel. Vuelve con él o vuelve sin él. Pero vuelve.']], { each(S) { if (S.F.alex === 'si') S.who('A', P('marina', -4, 6)(S), 'armsCrossed'); } }),
      { enter(S) { const v = S.veh.boat = S.G.boats.slots.find((q) => q.type === 'lancha')?.v; if (!v || v.removed) S.veh.boat = S.G.boats.spawn('lancha', 512, 110, HP); S.veh.boat.keep = true; S.veh.boat.arrowY = 2.2; }, tick(S) { S.M.objective = 'Sube a la {lancha}'; S.M.target = S.veh.boat.position; S.M._goldTarget = S.veh.boat; return !!S.G.player.vehicle?.boat; } },
      { cp: 'Mar negro', enter(S) { S._a = 0; S._h = 0; const K = S.G.story2?.kit; S._K = K; S.music('sr_tension', 0.8); }, tick(S, dt) { const M = S.M, b = S.G.player.vehicle, L = [[586, 20], [590, -150], [560, -300], [505, -392]], q = L[S._kk | 0]; if (!q) return true; if (!b?.boat) { M.objective = 'Vuelve a la {lancha}'; M.target = S.veh.boat.position; return false; } S._a += dt * 0.26; const px = 560 + Math.sin(S._a) * 52, pz = -150 + Math.sin(S._a * 0.8 + 1) * 190, d = hyp(b.position.x - px, b.position.z - pz); S._K?.cone(0, { x: px, y: -0.55, z: pz }, S._a * 3, 34, d < 34 ? '#ff3048' : '#ffd23f'); S._h = clamp(S._h + (d < 34 ? 0.5 : Math.abs(b.speed) > 15 && d < 80 ? 0.16 : -0.14) * dt, 0, 1); if (S._h >= 1) { S.fail('El foco te ha encontrado'); return false; } M.target = { x: q[0], z: q[1] }; M._cp(0, q[0], q[1], '#2de2e6', 9); M.objective = `Cruza sin que te dé el {foco} · ${S._kk | 0}/4${S._h > 0.04 ? ` · Alerta ${M._bar(S._h, 6)}` : ''}`; if (hyp(b.position.x - q[0], b.position.z - q[1]) < 15) S._kk = (S._kk | 0) + 1; return false; }, leave(S) { S._K?.cone(0, null); S.music(null); } },
      cut((S) => { S.G.player.exitVehicle?.(true); S.M._goto(S.inn(portStore(S).id, 0, 0.9)); }, { title: 'PUERTO DE CARGA', sub: '03:05' }),
      sneak(search((S) => [{ at: S.inn(portStore(S).id, -5.6, 2.4), label: 'cortar las cámaras', say: [['D', 'Cámaras fuera.']] }, { at: S.inn(portStore(S).id, 6.2, 12.4), label: 'coger el libro negro', say: [['D', 'Su letra. «Válvula dos, abrir». Con la hora al lado. Como quien apunta la compra.']] }], 'Consigue el {libro negro} de Salvatierra'), { cp: 'El libro negro', step: { home: (S) => S.inn(portStore(S).id, 0, 0.9) }, at: (S) => S.inn(portStore(S).id, 0, 8), rounds: [[[-1.5, -5], [5.8, -5], [5.8, 1]], [[2.5, 5], [6, 3]], [[-5.5, -1], [-1.5, 3], [-1.5, -4]]], range: 6, caught: 'Te han visto con el libro en la mano' }),
      talk((S) => [['D', 'Señor Salvatierra. Soy Daniel Vargas. Tengo su libro.'], ['R', 'Ya era hora de que habláramos. ¿Le parece bien el Mirador del Zorro? Su padre y yo lo arreglábamos todo allí.'], ['D', 'Mañana. Al caer el sol.'], ['R', 'Venga solo. No por mí. Por usted. Hay cosas que no querrá que oiga nadie.']]),
      cut((S) => { S.G.interiors.forceExit?.(); const d = portStore(S); S.M._goto(S.at(d.ox, d.oz, 10)); S.car('mine', 'sports', S.road(d.ox + 8, d.oz + 4), { color: '#26343b' }); }),
      escape(['suv', 'sedan'], { cp: 'Salir del puerto', home: (S) => { const d = portStore(S); return S.at(d.ox, d.oz, 10); }, car: 'sports', obj: 'Sal del puerto con el {libro}' }),
    ],
    pass: [['L', 'Mañana al caer el sol. En veinticuatro horas esto se ha acabado.'], ['D', 'Se acaba cuando yo sepa qué hacer con ello.']],
    cleanup(S) { if (S.veh.boat) S.veh.boat.keep = false; },
  },

  roberto: {
    hour: 18.7, restore(S) { S.who('R', P('tunel', 3, 3)(S)); },
    steps: [
      meet('R', P('tunel', 3, 3), 'Habla con {Roberto Salvatierra}', [['R', 'Aquí mismo estaba yo. Y Javier donde usted. Se reía. ¿Lo ha visto reírse en la foto?'], ['D', 'Andrés Ibarra tenía veintiséis años.'], ['R', 'Lo sé. Le pago el entierro a esa familia todos los años, desde hace siete. No me lo aceptan.'], ['D', 'Usted mandó abrir la válvula.'], ['R', 'Mandé salvar una ciudad. Si aquella noche no aliviábamos la presa, se venía abajo entera. Tenía un hombre en la galería o cuatro pueblos en la cama. Dispuse de once segundos.'], ['D', 'Le dijeron que había gente.'], ['R', 'Me lo dijeron. Por eso fueron once segundos y no uno.'], ['D', 'Y después lo tapó.'], ['R', 'Después protegí a tres mil familias. Y a su madre, que firmó conmigo. Y a usted, al que pude meter en la cárcel con veintiún años.'], ['R', 'Yo no maté a su padre, Daniel. Le quité todo lo demás. No es lo mismo. Algunas noches tampoco es distinto.']]),
      ask({ who: 'R', text: '«Ese libro vale lo que usted quiera que valga. ¿Qué ha venido a pedirme?»', options: [{ id: 'verdad', label: 'Que lo diga en voz alta. Delante de Consuelo.', sub: 'Pedir la verdad' }, { id: 'presa', label: 'Que vacíe la presa esta noche.', sub: 'Pedir que nadie más muera' }, { id: 'precio', label: '¿Cuánto vale?', sub: 'Dejar que ponga él el precio' }], pick: (S, id) => { S.F.roberto = id; }, then: { verdad: [['R', 'Eso no se lo puedo dar. Es lo único que no se puede comprar, y por eso nunca lo he tenido.']], presa: [['R', 'Ya la están vaciando. Desde ayer. ¿Sorprendido? Yo también sé leer un informe cuando me queda un solo lector.']], precio: [['R', 'Una silla. La de su padre. Mi puesto, dentro de cinco años. La ciudad entera, sin que nadie sepa nunca por qué.'], ['D', '¿Así de fácil?'], ['R', 'Así de fácil fue para todos.']] } }),
      talk([['R', 'Piénselo. Tiene hasta el amanecer.'], ['R', 'Mis hombres, en cambio, no tienen mi paciencia. Lo lamento sinceramente.']]),
      { enter(S) { S.drop('R'); }, tick: () => true },
      fight(P('tunel', 2, 2), [[[16, 10, 'pistol'], [-16, 10, 'pistol']], [[20, 0, 'smg'], [-12, 18, 'pistol'], [6, 20, 'pistol']]], 'Sal vivo del {mirador}', { cp: 'El mirador', home: P('tunel', 2, 2), each(S) { if (S.F.alex === 'si' && S._w === 1) S.once('ax', [['A', '¡Dani, agáchate! ¡Estoy en la curva, yo te cubro!']]); } }),
      escape(['suv', 'sedan', 'sports'], { cp: 'La última carretera', home: P('tunel'), car: 'sports', obj: 'Baja a la ciudad. {Piérdelos}', enter(S) { if (!S.drives() && !S.veh.mine) { const q = S.M._ppos(); S.car('mine', 'sports', S.road(q.x, q.z), { color: '#26343b' }); } if (S.F.alex === 'si') { S.chase.pop(); S.now([['A', 'A ése me lo llevo yo. Nos vemos abajo.']]); } }, near: 55, far: 130 }),
    ],
    pass: [['L', '¿Estás vivo?'], ['D', 'Estoy en la carretera. Se ve la ciudad entera.'], ['L', 'A las seis, en la plaza. Decidas lo que decidas.']],
  },

  solrojo: {
    hour: 6.35, title: 'PLAZA DE LA LIBERTAD', sub: 'El último amanecer', fade(S) { S.M._goto(P('downtown', -9, -3)(S)); },
    steps: [
      meet({ L: [0, 0, 'stand'], E: [1.6, 0.7, 'stand'] }, P('downtown', 6, 5), 'Ve al centro de la {plaza}', (S) => [['L', 'No he dormido.'], ['E', 'Yo tampoco. Hacía años que no me sentaba tan bien.'], ...(S.F.alex === 'si' ? [['L', 'Álex está entregando a los de la curva. Con las manos en alto, por si acaso.']] : []), ['L', 'Está todo aquí. El archivo, la cinta, el libro negro. Una tecla.'], ['D', 'Y si la pulso, cae también mi madre.'], ['E', S.F.madre === 'declara' ? 'Tu madre ya ha escrito su declaración. Cuatro folios. Me ha costado más la primera línea que las otras cien.' : 'Tu madre tiene cincuenta y cuatro años y sabe estar de pie. No decidas por mí, hijo. Ya lo hicieron por ti.'], ['R', 'Señor Vargas. Estoy en mi despacho, viéndole desde arriba. El teléfono del notario y el de la silla están sobre la mesa. Usted dirá.'], ['D', 'Papá no consiguió terminar lo que empezó.'], ['E', 'No. Pero llegó hasta ti.']]),
      { cp: 'La decisión', home: P('downtown', 4, 3), enter(S) { S._ok = false; S.M._ask({ who: 'El futuro de Puerto Palmera', text: 'Amanece. El sol sale rojo entre las torres. ¿Qué haces con la verdad?', options: [{ id: 'verdad', label: 'Publicarlo todo', sub: 'La verdad: que lo sepa la ciudad entera' }, { id: 'poder', label: 'Subir a la torre y sentarte en la silla', sub: 'El poder: usar lo que sabes' }, { id: 'vida', label: 'Entregarlo a las autoridades y marcharte', sub: 'Una nueva vida: soltarlo' }], onPick: (id) => { S.F.final = id || 'verdad'; S._ok = true; } }); }, tick: (S) => S._ok },
      talk((S) => ({ verdad: [['D', 'Púlsala tú. Tú le escuchaste primero.'], ['L', 'No. Los dos.'], ['L', '... Ya está. Ya no hay manera de volver a meterlo en la caja.']], poder: [['D', 'Guarda eso, Lucía.'], ['L', '¿Cuánto tiempo?'], ['D', 'El que haga falta. Puedo arreglarlo desde dentro.'], ['E', 'Esa frase ya la he oído, Daniel. En mi cocina. En 2014.'], ['L', 'Adiós, señor Vargas.']], vida: [['D', 'Que lo lleven a la fiscalía. Todo. Tu copia también, si quieres escribirlo después.'], ['L', '¿Y tú?'], ['D', 'Yo quiero saber cómo es un lunes.'], ['E', 'Ven aquí.']] }[S.F.final])),
    ],
    end(S) { ending(S); }, pass: [],
  },
};

// ------------------------------------------------------------------------------------------------ the three endings
function ending(S) {
  const M = S.M, G = S.G, id = S.F.final || 'verdad', V = (x, y, z) => new THREE.Vector3(x, y, z), rig = G.cameraRig, def = S.run.def; S.music('sr_final', 0.95); for (const k of Object.keys(S.ped)) S.drop(k);
  const E = { p: [], g: null }, put = (k, s, idle, o = {}) => { const q = M._spawnPed(s.x, s.z, { look: M.contactLook(k) || undefined, y: s.y || 0, idle, heading: s.heading || 0, ...o }); if (q) { q.controller = (a) => { a.ai.move = null; }; E.p.push(q); } return q; }, clear = () => { for (const q of E.p) M._drop(q); E.p.length = 0; };
  const go = (s, hour) => { clear(); if (G.player.vehicle) G.player.exitVehicle(true); M._goto(s); if (hour !== undefined) G.time.hour = hour; };
  // a slow move between two lenses, in metres around a point: [dx, dy, dz]
  const move = (c, a, b, look, fov, dur) => (t) => { const k = clamp(t / dur, 0, 1), e = k * k * (3 - 2 * k); rig.setCinematic(V(c.x + a[0] + (b[0] - a[0]) * e, c.y + a[1] + (b[1] - a[1]) * e, c.z + a[2] + (b[2] - a[2]) * e), V(c.x + look[0], c.y + look[1], c.z + look[2]), fov, true); };
  const at = (k, dx = 0, dz = 0) => P(k, dx, dz)(S), plaza = at('downtown', 4, 3), C = [];
  const grv = placeGrave(S), air = (() => { const d = G.world.doorById('terminal'); return S.at(d.ox + 2, d.oz - 6); })(), tower = (() => { const d = G.world.doorById('valcarcel') || { ox: plaza.x, oz: plaza.z }; return S.at(d.ox, d.oz + 3, 14); })();
  if (id === 'verdad') C.push(
    { dur: 7, title: 'La verdad', sub: 'A las seis y cuarenta y un minutos, la investigación llegó a todos los teléfonos de Puerto Palmera.', enter() { go(plaza, 7.2); for (let i = 0; i < 7; i++) put('', S.at(plaza.x + Math.cos(i * 0.9) * 5, plaza.z + Math.sin(i * 0.9) * 5), i % 2 ? 'phone' : 'text', { look: undefined, arch: i % 3 ? 'casual' : 'business' }); }, shot: move(plaza, [9, 2.2, 9], [4, 3.6, 12], [0, 1.4, 0], 42, 7) },
    { dur: 7, title: 'Solaris Group', sub: 'Roberto Salvatierra dejó la torre esa misma mañana. No dijo nada. Nadie se lo pidió.', enter() { go(tower, 9); const r = put('roberto', { ...S.at(tower.x + 1, tower.z + 3), heading: 0 }, 'stand'), q = S.at(tower.x + 2.6, tower.z + 3.4); put('', { ...q, heading: 0 }, 'stand', { look: undefined, arch: 'cop' }); put('', { ...S.at(tower.x - 1, tower.z + 2.2), heading: 0 }, 'stand', { look: undefined, arch: 'cop' }); G.player.teleport(tower.x + 18, tower.y, tower.z + 14, 0); void r; }, shot: move(tower, [5.5, 1.5, 8.5], [3, 1.6, 7.4], [1, 1.35, 3], 34, 7) },
    { dur: 7, title: 'Elena Montes Aguirre', sub: S.F.madre === 'declara' ? 'Declaró durante dos días. Con su nombre. Con los dos.' : 'Declaró sin que nadie la llamara. Con su nombre. Con los dos.', enter() { go(porch(S), 11); const p = porch(S); put('elenav', { ...S.at(p.x + 1, p.z - 1), heading: PI }, 'stand'); G.player.teleport(p.x - 0.8, p.y, p.z - 1.2, PI); }, shot: (() => { const p = porch(S); return move(p, [3.6, 1.9, -6.5], [1.6, 1.7, -5.2], [0, 1.35, 0], 38, 7); })() },
    { dur: 11, title: '', sub: '«Ya está, papá. Ya puedes descansar».', enter() { go(grv, 18.9); placeGrave(S).print; S._gr.userData.print.visible = true; G.player.setPose?.('kneel'); }, shot: move({ x: grv.x, y: grv.y, z: grv.z - 1.6 }, [3.4, 1.4, 1.9], [2.1, 2.6, 5.4], [0, 0.75, 0.3], 40, 11) });
  else if (id === 'poder') C.push(
    { dur: 7, title: 'El poder', sub: 'El archivo volvió a su caja. La caja, a una caja fuerte. La combinación sólo la sabe uno.', enter() { go(tower, 8.5); }, shot: move(tower, [7, 1.2, 9], [3, 1.7, 6], [0, 1.45, 0], 36, 7) },
    { dur: 7, title: 'Lucía Herrera', sub: 'Dejó la ciudad en abril. En su último artículo no aparecía ningún nombre. Sólo un hueco.', enter() { go(plaza, 17.5); const l = put('lucia', { ...S.at(plaza.x + 2, plaza.z + 2), heading: HP }, 'stand'); if (l) { l.controller = (a) => { a.ai.move = { x: plaza.x + 30, z: plaza.z + 3, speed: 1.4 }; }; } }, shot: move(plaza, [-4, 1.7, 1], [-3, 2, 0.5], [6, 1.2, 2.5], 38, 7) },
    { dur: 7, title: 'Álex Romero', sub: S.F.alex === 'si' ? 'Devolvió la llave por correo. Sin nota.' : 'Nadie volvió a verle por el Coral.', enter() { const d = G.world.doorById('cinema'); go(S.at(d.ox + 12, d.oz + 8), 22); E.c = S.at(d.ox + 4, d.oz); put('alex', { ...E.c, heading: HP }, 'smoke'); }, shot: (t) => move(E.c, [7, 1.5, 3], [9, 2.2, 4], [0, 1.3, 0], 34, 7)(t) },
    { dur: 11, title: '', sub: '«Al final, todos tenemos un precio».', enter() { go(at('tunel', 3, 3), 18.9); G.player.heading = 0.3; }, shot: (() => { const q = at('tunel', 3, 3); return move(q, [-2.6, 1.9, -4.6], [-4.6, 4.2, -8], [3, 1, 12], 44, 11); })() });
  else C.push(
    { dur: 7, title: 'Una nueva vida', sub: 'La fiscalía tardó catorce meses. Salvatierra, catorce años. La presa se vació en nueve días.', enter() { go(at('embalse', 4, 10), 8); }, shot: (() => { const q = at('embalse', 4, 10); return move(q, [14, 9, 16], [22, 15, 26], [-12, 0, -16], 50, 7); })() },
    { dur: 7, title: 'Peñaluz', sub: 'Cenaron los tres. Álex trajo el vino. Nadie habló de la empresa hasta el postre, y entonces tampoco.', enter() { const p = porch(S); go(p, 19.6); put('elenav', { ...S.at(p.x + 1.1, p.z - 0.6), heading: PI }, 'chat'); if (S.F.alex === 'si') put('alex', { ...S.at(p.x + 2.2, p.z - 1.4), heading: -2 }, 'chat'); }, shot: (() => { const p = porch(S); return move(p, [4.6, 1.9, -6.2], [2.4, 1.7, -5], [0.6, 1.3, 0], 38, 7); })() },
    { dur: 7, title: 'Lucía Herrera', sub: 'Lo contó todo en un libro. La dedicatoria dice: «A J., que me citó un doce de enero».', enter() { go(at('pier', 30, 30), 10); E.c = at('marina', -6, 4); put('lucia', { ...E.c, heading: HP }, 'text'); G.player.teleport(E.c.x - 14, E.c.y, E.c.z + 8, 0); }, shot: (t) => move(E.c, [4, 1.6, 2.6], [5, 2.2, 3.4], [0, 1.3, 0], 36, 7)(t) },
    { dur: 11, title: '', sub: '«A veces ganar significa saber cuándo marcharse».', enter() { go({ ...air, heading: 0 }, 7); put('elenav', { ...S.at(air.x - 3, air.z - 5), heading: 0 }, 'wave'); }, shot: move(air, [-3.5, 1.7, -7.5], [-5, 3.4, -11], [0.5, 1.4, 3], 42, 11) });
  C.push({ dur: 6, title: 'SOL ROJO', sub: 'Hay verdades que destruyen vidas. Y mentiras que las destruyen todavía más.', enter() { go(at('tunel', 20, 20), 6.6); G.player.setModelVisible?.(false); }, shot: (() => { const q = at('tunel', 3, 3); return move(q, [0, 10, 0], [0, 26, -14], [60, 4, 90], 52, 6); })() });
  M._credits(C, () => { clear(); G.player.setPose?.(null); G.player.setModelVisible?.(true); noGrave(S); M._goto(at('downtown', -4, 3)); G.time.hour = 10; if (id === 'poder') G.state.money += 250000; G.vida.flags.fin = id;
    M._passStory(def.reward, say(id === 'poder' ? [['D', 'Hay una foto en casa de mi padre que todavía no he mirado bien.']] : [['E', 'He encontrado otra foto detrás del espejo de tu padre. Ven a verla cuando puedas. Está en casa.']]), { verdad: 'Final: La verdad', poder: 'Final: El poder', vida: 'Final: Una nueva vida' }[id], { title: 'FIN' }); });
}

// ------------------------------------------------------------------------------------------------ where each one begins: [title, place, who waits, reward, what the radar says, diary]
const S0 = (G) => ({ G, M: G.missions, y: (x, z) => G.world.groundHeightAt?.(x, z) || 0, at(x, z, r = 24, room = 0.9) { const W = G.world, s = G.missions._findSpot(x, z, (a, b) => !W.isWater?.(a, b) && G.missions._free(a, b, room), r, 1); return { x: s.x, z: s.z, y: this.y(s.x, s.z), heading: 0 }; }, inn: (d, x, z, h = 0) => G.interiors.spot(d, x, z, h) });
const door = (id, k = 2.2) => (S) => { const d = S.G.world.doorById(id); return S.at(d.ox + Math.sin(d.heading) * k, d.oz + Math.cos(d.heading) * k, 10); };
export const SLATE6 = {
  volver: ['Volver a casa', door('terminal', 4), 1000, 'el Aeropuerto Punta Garza', 'Mi padre ha muerto. Me lo ha dicho Álex en la puerta del aeropuerto, con las manos en los bolsillos. Lleva siete años pagándome un piso y nadie lo había mencionado.'],
  siete: ['Siete años después', door(HOME, 2), 1500, 'la casa de tu madre, en Peñaluz', 'Una caja metálica envuelta en un jersey. Una foto, una llave con el número 212, un papel y una nota: «No conseguí terminar lo que empecé». Mi madre no ha querido mirar la foto.'],
  foto: ['La fotografía', P('tunel'), 2000, 'el Mirador del Zorro', 'Cinco personas delante de la bahía. Mi padre se ríe. A su lado, Roberto Salvatierra. A la quinta le han quemado la cara.'],
  conocidos: ['Viejos conocidos', door('cinema', 3), 2000, 'el Cine Coral', 'Marcos Vidal cena solo, a la misma hora, en la misma mesa. Vive detrás de una verja. Álex sabía todo eso sin tener que pensarlo.'],
  documento: ['El documento', P('downtown'), 2500, 'la Plaza de la Libertad', 'A contraluz se lee: Solaris Group. Un hombre me hacía fotos en la plaza. Tenían mi nombre desde el día en que compré el billete.'],
  pasado: ['No remuevas el pasado', P('eolico', 8, 10), 3000, 'el Mirador de la Cimera', (F) => 'Vidal me ha rogado que pare. ' + (F.marcos === 'blanda' ? 'Le he preguntado de qué tiene miedo. De contestar, me ha dicho. ' : 'Le he dicho que no. ') + 'Me han cortado los frenos. Y una voz me ha avisado: no te fíes de quien te fue a buscar.'],
  periodista: ['La periodista', P('downtown', -6, 4), 3000, 'la Plaza de la Libertad', 'Lucía Herrera. Ocho meses detrás de Solaris. Mi padre habló con ella once veces. La última cita era para el día siguiente a su muerte.'],
  cargas: ['El puerto', P('port'), 4000, 'el Puerto de Carga', 'Taquilla 212. El acta de una reunión de 2019: mi padre pidió parar la presa y perdió cuatro a uno. El quinto socio no fue. Mandó su voto.'],
  secretos: ['Agua y secretos', P('marina', -8, 2), 4000, 'el Muelle del Sol', 'El pescador que le sacó de aquí dice que subió mojado de agua dulce y que repetía un nombre: Andrés.'],
  amistad: ['Una vieja amistad', P('salinas'), 4500, 'Las Salinas', (F) => 'Álex trabaja para ellos desde enero de 2020. Firmó para que retiraran mi denuncia. ' + (F.alex1 === 'gracias' ? 'Le he dicho las dos cosas: que me salvó y que me vendió.' : 'No le he dado las gracias. Tampoco me las ha pedido.')],
  vuelo: ['Vuelo sin destino', (S) => S.at(-376, 726, 16), 5000, 'el aeroclub de Punta Garza', 'Ferrán despegaba cada mes y volvía a los treinta minutos. Iba a mirar la presa. Hay un parche de cemento de lado a lado.'],
  grabacion: ['La grabación', door('campo_cafe', 3), 5500, 'el Área de Servicio Los Almendros', 'He vuelto a oír su voz. «Me voy. Dejo Solaris. Y voy a contar lo que sé». Roberto le contestó que entonces contara también quién firmó con él.'],
  embalse: ['El embalse', P('embalse', 6, 14), 5000, 'el Embalse de las Ánimas', 'La llave de la galería lleva el nombre de Vidal y una fecha. Detrás, a mano: «Lo siento, Javier».'],
  queda: ['Lo que queda de nosotros', door(HOME, 2), 3000, 'la casa de tu madre, en Peñaluz', (F) => 'La carta llegó en febrero de 2020. Mi madre la ha tenido siete años. ' + (F.carta === 'rabia' ? 'Le he dicho que no tenía derecho. Lo pienso todavía.' : 'Le he preguntado a quién protegía mi padre. Me ha dicho que coma algo.')],
  socio: ['El antiguo socio', P('ermita', 2, 12), 6000, 'la Ermita de San Telmo', (F) => 'Marcos abrió la válvula. Le dijeron que no había nadie abajo y él sabía que sí. ' + (F.marcos2 === 'declara' ? 'Le he pedido que se lo cuente a la madre de Andrés.' : 'Le he dicho que no vuelva a esta tumba.')],
  caras: ['Dos caras', P('downtown', -16, -8), 6000, 'la Plaza de la Libertad', '«Informará de cualquier contacto con Daniel Vargas». Hay un papel que dice lo que valgo, y lo firma mi mejor amigo.'],
  quiebre: ['Punto de quiebre', door('cinema', 3), 6500, 'el Cine Coral', (F) => (F.quiebre === 'golpe' ? 'Le he empujado contra la barra. No me he sentido mejor.' : 'Le he devuelto la llave. Me ha pedido que le gritara.') + ' Les dijo dónde estaba Lucía.'],
  desaparecida: ['Desaparecida', P('cayo'), 7000, 'Isla Candela', 'El café de Lucía seguía en el coche, frío. Debajo de la pintura de la fábrica pone SOL ROJO.'],
  lucia: ['La verdad de Lucía', P('faro', 2, 10), 7500, 'el faro de Isla Candela', 'Solaris nació con otro nombre. Lo puso mi padre, mirando un amanecer. Quince años después se escondió debajo de su propia frase.'],
  origen: ['El origen', P('port', 6, 6), 8000, 'el Puerto de Carga', 'Doce de mayo de 2004. Cinco firmas y un nombre tachado dos veces, con dos tintas.'],
  cinco: ['Cinco personas', P('eolico', 4, 12), 8000, 'el Mirador de la Cimera', '«E., que tuvo la idea». Una mano, un anillo con una raya en medio. Yo he visto ese anillo.'],
  testigo: ['El último testigo', P('molino', 6, 14), 8500, 'el Molino de Trigal', 'Consuelo lleva siete años cerrando la puerta. El secreto no era el dinero. Era el agua: la presa no aguanta otro invierno.'],
  noche: ['La noche de 2019', P('embalse', 6, 16), 9000, 'el Embalse de las Ánimas', 'He escuchado a mi padre perder a Andrés. «Le he tenido cogido y no le he cogido».'],
  hombre: ['El hombre detrás de todo', P('downtown', -6, -6), 9000, 'la Plaza de la Libertad', 'La quinta firma es la de mi madre.'],
  madre: ['La madre', door(HOME, 2), 6000, 'la casa de tu madre, en Peñaluz', (F) => 'La idea fue suya. También el silencio. ' + ({ declara: 'Le he pedido que lo cuente con su nombre.', protege: 'Le he pedido que se ponga a salvo. Me ha dicho que no más escondites.', nada: 'No sé qué quiero que haga. Se lo he dicho.' }[F.madre] || '')],
  archivo: ['El archivo final', P('salinas', 4, 6), 10000, 'Las Salinas', 'Cuarenta cajas debajo de la sal. De una mesa de la torre a una válvula hay una línea recta, y la hemos dibujado entera.'],
  empezar: ['Vuelta a empezar', door('cinema', 3), 8000, 'el Cine Coral', (F) => (F.alex === 'si' ? 'He cogido la llave. No sé si le he perdonado. Sé que quiero que venga.' : 'He dejado la llave en la barra. Le creo, y aun así no puedo.')],
  viaje: ['El último viaje', P('marina', -10, 2), 12000, 'el Muelle del Sol', '«Válvula dos, abrir». Con la hora al lado, como quien apunta la compra. Tengo su libro.'],
  roberto: ['Roberto Salvatierra', P('tunel', 8, 8), 15000, 'el Mirador del Zorro', 'Once segundos, dice. Tardó once segundos. Lo peor es que le creo.'],
  solrojo: ['Sol Rojo', P('downtown', -8, -4), 30000, 'la Plaza de la Libertad', (F) => ({ verdad: 'Lo sabe todo el mundo. Le he llevado la foto a mi padre.', poder: 'Desde aquí arriba la plaza parece muy pequeña.', vida: 'He dejado la caja en una ventanilla. Me han dado un recibo. Nunca he tenido un papel tan ligero.' }[F.final] || '')],
};
export const ACTS6 = [[0, 'Acto I · El regreso'], [6, 'Acto II · Una ciudad de mentiras'], [12, 'Acto III · La traición'], [18, 'Acto IV · El verdadero SOL ROJO'], [24, 'Acto V · El último amanecer']];

const TRACK = (id, o) => ({ id, genre: 'Tema', swing: 0, style: 'theme', scale: 'minor', keys: [50], progs: [[0, 5, 2, 6], [3, 0, 5, 4]], chord: 4, form: ['verse', 'chorus', 'verse', 'chorus'], pump: 0, delaySteps: 3, delayFb: 0.4, delayWet: 0.32, verb: 0.46, trim: 1.05, ...o });
const MUSIC = [
  TRACK('sr_tension', { name: 'Galería inferior', bpm: 68, seed: 51209, keys: [45], progs: [[0, 0, 5, 0], [0, 3, 0, 4]], form: ['verse', 'break', 'verse', 'break'], verb: 0.6, hook: [[0, 0, 6], [12, 2, 4], [20, 1, 6]] }),
  TRACK('sr_persecucion', { name: 'Coches negros', bpm: 126, seed: 77013, style: 'house', keys: [45, 48], progs: [[0, 0, 5, 6], [0, 2, 5, 4]], chord: 3, form: ['groove', 'build', 'drop', 'drop2'], pump: 0.14, verb: 0.12, delayWet: 0.16, trim: 0.74, hook: 'farol', perc: 1, vox: 0 }),
  TRACK('sr_memoria', { name: 'Lo voy contando', bpm: 60, seed: 14119, keys: [52], progs: [[0, 5, 3, 4], [5, 3, 0, 4]], form: ['verse', 'verse', 'chorus', 'verse'], verb: 0.62, hook: [[0, 4, 5], [8, 2, 4], [14, 1, 6], [24, 0, 6]] }),
  TRACK('sr_final', { name: 'El último amanecer', bpm: 74, seed: 120504, keys: [50, 53], progs: [[0, 5, 2, 6], [5, 6, 0, 0]], form: ['verse', 'chorus', 'chorus', 'chorus'], verb: 0.5, hook: [[0, 4, 3], [3, 7, 5], [8, 9, 2], [10, 7, 6], [16, 5, 3], [19, 4, 5], [24, 2, 4], [28, 4, 4]] }),
];

// ================================================================================================ G.trama
export class Campaign {
  constructor(G) { this.G = G; }
  init() {
    const G = this.G, M = G.missions, W = G.world; if (!M?.addStory || !G.interiors || !W.doorById?.(HOME)) { console.error('[campaña] falta el mapa'); return; }
    const d = W.doorById(HOME); d.name = 'Casa de los Vargas'; lensMode(G); for (const t of MUSIC) G.audio?.registerTrack?.(t); const S = S0(G);
    for (const id in SLATE6) { const [title, spot, reward, where, diary] = SLATE6[id], k = 'g_' + id, s = spot(S); M.addGiver(k, s, { name: where }); M.addStory({ id, title, giver: k, reward, diary, places: true, where }, job(JOBS[id])); }
    G.events.on('intro:done', () => { if ((M.storyIndex | 0) === 0) setTimeout(() => { if (G.state.phase === 'playing' && !M.run && !G.intro?.active) M._startStory(0, true); }, 80); });
  }
  update() {}
}
