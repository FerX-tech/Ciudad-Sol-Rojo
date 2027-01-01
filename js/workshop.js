// SOL ROJO v4: G.workshop. Workshops where engines are looked at, repaired and improved (DESIGN-V4.md, 6). Owner: package TALLER.
//   open(v, place) -> bool   place: 'garage' | 'taller2' | 'taller3' | 'tallerIsla'. The car stands on the lift with its nose out, Daniel beside it
//   close(now)               puts him back at the wheel and saves. now = true: at once, without the curtain (dead, arrested, another scene)
//   active · spot(id) -> { id, x, y, z, heading } where the car stands · why(v, id) -> '' or the reason they will not take it
// The figures are those of tuning.js, which are those of the physics: nothing in the panel is decoration.
// Events: workshop:open {v, place}, workshop:close {v, place}, workshop:lift {v, moving, on: up, secs}, workshop:engine {v}, workshop:install {v, slot, level, what} (when the job starts), workshop:bench {v, on}.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as EN from './engines.js';
import { WEAR } from './tuning.js';
import { clamp, damp, lerp, smoothstep, formatMoney, TAU } from './util.js';

const { ENGINES, buildEngine, highlightPart } = EN;
const pick = (L) => L[(Math.random() * L.length) | 0], esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const dec = (n, d = 1) => (Number.isFinite(n) ? n.toFixed(d).replace('.', ',') : '–'), mil = (n) => Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
const HULL = '#0e1b20', CAL = '#f6efe0', BRASS = '#e9b44c', RED = '#f2402f', FONT = '"Barlow Condensed","Arial Narrow",Arial,sans-serif';

// ------------------------------------------------------------------------------------------ the four workshops
// k(tab, v, stats) multiplies the price · max(slot) highest level they fit · used: wear that a second-hand part brings · engines: do they swap them
const DIESEL = (v, s) => s?.fuel === 'diesel' || v.mass > 2300 || /albatros|tortuga/.test(v.type);
const PLACES = {
  garage: {
    name: 'Taller Quintana', who: 'Berta', cast: 'tito', idle: 'mechanic', tag: 'Motores, y lo demás si queda rato', cheap: { motor: 1, admision: 1, mant: 1 }, engines: true, k: (t) => (t === 'motor' || t === 'admision' || t === 'mant' ? 0.85 : 1), max: (s) => (s === 'weight' || s === 'tyres' ? 2 : 3), paint: [0, 1, 5, 8, 9],
    say: {
      hola: ['Súbelo. Y no me digas qué le pasa, que me lo diga él.', 'Hoy no hay café. Hay motores.', 'Apaga la radio, que quiero oír otra cosa.', 'Déjalo ahí. Recto, niño, que no es un barco.'], robado: ['Ese coche no es tuyo. Ni mío. Así que rapidito.', 'Bonito. ¿Y el dueño lo sabe?'],
      motor: ['La gente pide cilindros como quien pide otra ronda.', 'El motor es una cosa. Lo que haga falta para pararlo es otra factura.'], admision: ['Un motor es una bomba de aire con mal genio. Dale aire.'], escape: ['No busques ruido. El ruido viene solo.'], electronica: ['Esto lo tocaba yo con un destornillador. Ahora, con un cable.'], transmision: ['La mitad del coche que nadie mira.'], frenos: ['Por fin una pregunta de adulto.'], ruedas: ['Cuatro manos en el suelo. No tienes más.'], peso: ['Lo que quites hoy no se rompe mañana.'], mant: ['Esto es lo que gana carreras. Pero no sale en la foto.'], pintura: ['Aquí hay cinco botes. Si quieres poesía, a Tres Tuercas.'], banco: ['Pisa y calla, que está hablando.'],
      compra: ['Bien elegido. No lo digo por contentarte.', 'Apretado con la llave dinamométrica, no con la fe.', 'Ya está. Escúchalo antes de presumir.'], nuevo: ['Trátalo de usted los primeros días.', 'Más grande no es mejor. Éste, sí.'], mas: ['Ahí están. Contados, uno a uno.', 'Eso no lo hace el motor solo. Lo hace el que escucha.'], igual: ['Lo mismo que antes. El banco no hace favores.'], pobre: ['A mí no me mires. Mira la cartera.', 'Vuelve cuando el bolsillo pese más que el volante.'], hecho: ['Limpio. Ahora sí que respira.', 'El trapo está más sucio que el motor. Así es como tiene que ser.'], color: ['Queda bien. Corre lo mismo.'], adios: ['Despacio en la salida, que da a la acera.', 'Y si suena raro, no subas la radio: vuelve.'],
      poli: ['Con esas luces detrás no entra ni mi hermana.'], vacio: ['Está sano. No me des trabajo por darme conversación.'],
    } },
  taller2: {
    name: 'Tres Tuercas', who: 'Chelo', idle: 'armsCrossed', tag: 'Color, ruedas y todo lo que se ve', cheap: { ruedas: 1, pintura: 1, frenos: 1, peso: 1 }, engines: false, k: (t) => ({ ruedas: 0.8, frenos: 0.85, pintura: 0.7, peso: 0.85 })[t] || 1.1, max: (s) => (s === 'block' || s === 'cams' ? 1 : s === 'turbo' ? 2 : 3), paint: null,
    look: ['marisol', { hair: '#d8562a', hairStyle: 'B', faceId: 'f1', skin: '#e0ab88', shirt: '#2a5d68', pants: '#2a5d68', belt: '#e4572e', print: 'boiler', acc: '#e4572e', tied: false, longSleeve: true, sleeveEnd: 0.12, neck: 3, hem: -0.12, iris: '#5b7f96' }],
    say: {
      hola: ['Pasa. No, espera. Deja que lo mire desde aquí. Vale, pasa.', 'Qué líneas. Qué pena de ruedas.', 'Tranquilo, que lo que se ve también corre.'], robado: ['No pregunto. Pero ese color canta el himno de la denuncia.', 'Se nota que no es tuyo: el asiento está bien puesto.'],
      motor: ['De tripas, lo justo. Para cirugía ve a Quintana.'], admision: ['Suena a serpiente. A la gente le gusta.'], escape: ['La punta la pulo yo. Lo otro es fontanería.'], electronica: ['Le cambio la cabeza sin despeinarlo.'], transmision: ['Una palanca corta y te cambia la postura entera.'], frenos: ['Pinzas rojas. No frenan más por ser rojas. Bueno, un poco.'], ruedas: ['Aquí es donde se enamora la gente.'], peso: ['Los paraguas del maletero pesan. Todos llevan tres.'], mant: ['Vengo con guantes. Eso ya es querer.'], pintura: ['Dime un sitio y te digo un color.'], banco: ['Sujétate el pelo.'],
      compra: ['Mira. No, mira de lado, que es donde se ve.', 'Ahora parece que corre hasta aparcado.', 'Eso lo he puesto yo, así que dilo por ahí.'], nuevo: ['Eso, a Quintana.'], mas: ['¿Ves? Y además es bonito.'], igual: ['Igual que antes, pero con público.'], pobre: ['Mirar es gratis. Un rato.', 'Con eso te enceramos un retrovisor.'], hecho: ['Ya no da pena.', 'Huele a nuevo. Es ambientador, pero funciona.'], color: ['No lo toques. No. Lo. Toques.', 'Ése es. Lo he sabido en cuanto has dudado.', 'Con ese color, la multa por lo menos es bonita.'], adios: ['Aparca donde te vean.', 'Vuelve cuando se ensucie. O antes.'],
      poli: ['Con sirenas no, que me descolocan los azules.'], vacio: ['Está perfecto. Me da rabia, pero está perfecto.'],
    } },
  taller3: {
    name: 'Taller Salmuera', who: 'Fabián', idle: 'mechanic', tag: 'Segunda mano: barato, y con pasado', cheap: { motor: 1, admision: 1, escape: 1, transmision: 1, frenos: 1, ruedas: 1 }, engines: true, used: 0.3, k: (t) => ({ mant: 0.8, pintura: 0.75, electronica: 0.8, peso: 0.7 })[t] || 0.58, max: () => 2, paint: [2, 3, 4, 7, 11, 12, 19],
    look: ['ramos', { hair: '#3a2a1e', hairStyle: 'N', buzz: 0.6, faceId: 'mStache', skin: '#b97a52', shirt: '#1f8f8a', pants: '#3a4448', print: 'open', acc: '#f0ead8', longSleeve: false, badge: false, glasses: false, hem: -0.05, apron: true, apronCol: '#c9a05a', shoe: '#2b2b2b' }],
    say: {
      hola: ['Entra, entra. Todo lo que ves ha funcionado alguna vez.', 'Tengo de todo. De casi todo tengo dos, para que elijas el bueno.', 'Aquí las piezas no son viejas. Son veteranas.'], robado: ['¿Tiene papeles? Yo tampoco. Seguimos.', 'Ese coche lo he despiezado yo tres veces. O uno igual.'],
      motor: ['Este motor es de un señor que sólo iba a misa. A doscientos.'], admision: ['El filtro está limpio. Lo he soplado yo.'], escape: ['El óxido es la garantía de que es auténtico.'], electronica: ['La centralita viene con la radio de otro. Regalo de la casa.'], transmision: ['Entran todas las marchas. En algún orden.'], frenos: ['En los frenos no hago bromas. Hago descuento.'], ruedas: ['Media vida. Que es más de lo que me queda a mí.'], peso: ['Lo que te quite me lo quedo. Así funciona el negocio.'], mant: ['El aceite sí es nuevo. Tengo mis límites.'], pintura: ['Colores de fin de bote. No se repiten nunca.'], banco: ['El banco es del ochenta y tres. No miente, pero exagera.'],
      compra: ['Garantía hasta la esquina. Es una esquina larga.', 'Encaja a la primera. No me lo creo ni yo.', 'Esa pieza ya sabe el camino.'], nuevo: ['Nuevo para ti. Que es lo que importa.', 'Ha estado en cuatro coches y no se queja de ninguno.'], mas: ['¡Mira! Y eso que venía usado.'], igual: ['Lo mismo. Pero cuesta la mitad, acuérdate.'], pobre: ['Más barato que esto es encontrártelo.', 'No te lo fío, que me conozco.'], hecho: ['Como nuevo no. Como antes.'], color: ['Quedaba justo para un coche. Para el tuyo, digo.'], adios: ['Si se cae algo, tráemelo, que lo compro.', 'Corre, corre. Que para eso lo has pagado.'],
      poli: ['No, no, no. Aquí, con la policía, no hay ni taller.'], vacio: ['No le falta nada. Vuelve cuando le falte.'],
    } },
  tallerIsla: {
    name: 'Taller de la Isla', who: 'Ovidio', idle: 'armsCrossed', tag: 'Diésel, autocaravanas y paciencia', cheap: {}, engines: true, k: (t, v, s) => (DIESEL(v, s) ? 0.75 : 1.1), good: DIESEL, max: () => 3, paint: [4, 5, 11, 13, 14, 18],
    look: ['ruiz', { hair: '#d9d6cf', faceId: 'mStache', skin: '#b5764e', shirt: '#e6dcc4', print: 'open', acc: '#3a5a6a', apron: false, pants: '#4a5a64', hatCol: '#4a3a2a', longSleeve: true, sleeveEnd: 0.12, hem: -0.05, shoe: '#3b2416' }],
    say: {
      hola: ['Buenas. En la isla no hay prisa. Se la dejan todos en el puente.', 'Ponlo a la sombra. Bueno, ahí. Ahí también vale.', 'Lo miro ahora. Ahora de aquí, no ahora de la ciudad.'], robado: ['Por el puente entra lo que entra. Yo no apunto matrículas.'],
      motor: ['El diésel no corre. Llega.', 'Más cilindros son más cosas que engrasar. Piénsalo.'], admision: ['El aire de aquí ya viene filtrado. Trae sal, eso sí.'], escape: ['Que se oiga lo justo. Aquí se duerme la siesta.'], electronica: ['Mi sobrino me ha dejado el ordenador. Y una nota.'], transmision: ['En la cuesta del faro se ve quién sabe cambiar.'], frenos: ['Lo que sube al faro, baja del faro.'], ruedas: ['La curva tercera se come la goma. Yo la vendo.'], peso: ['¿Cuántos platos llevas en la autocaravana? Pues ahí lo tienes.'], mant: ['El salitre no descansa. Yo, sí.'], pintura: ['Seis colores. Los de las casas.'], banco: ['Se va a enterar el faro.'],
      compra: ['Ya está. Ha tardado lo que tarda.', 'Bien puesto. Lo mío me ha costado agacharme.'], nuevo: ['Pesa como un vecino. Pero tira mejor.', 'Ése sube al faro sin mirar atrás.'], mas: ['Ha subido. Como la marea: sin hacer ruido.'], igual: ['Está donde estaba. También es una virtud.'], pobre: ['Aquí se fía una vez. Y ya fue.', 'Vuelve otro día. La isla no se mueve.'], hecho: ['Listo para otro invierno.'], color: ['Bonito. En un año, el sol te lo cambia gratis.'], adios: ['Cuidado con las cabras. No tienen seguro.', 'Hasta la próxima. Que será pronto, por cómo conduces.'],
      poli: ['Con la policía detrás, no. Que luego quieren café.'], vacio: ['No tiene nada. Ve a la playa.'],
    } },
};
const COLORS = [['Rojo Tronador', '#a8102a'], ['Rojo minio', '#d8361f'], ['Naranja caldero', '#e2641c'], ['Amarillo boya', '#e9a92c'], ['Crema salitre', '#eadfc4'], ['Blanco cal', '#f1f1ec'], ['Gris muelle', '#8b949a'], ['Plomo', '#4b545a'], ['Negro bodega', '#121518'], ['Azul mono', '#28509a'], ['Azul altamar', '#12315a'], ['Celeste verano', '#7db7d6'], ['Turquesa Salinas', '#1f9a94'], ['Verde pino', '#1d4a35'],
  ['Verde agave', '#6f9b6a'], ['Menta', '#a9d8c0'], ['Morado higo', '#4b2a54'], ['Burdeos vendimia', '#5b1524'], ['Rosa concha', '#e0a093'], ['Cobre', '#a8582f'], ['Bronce viejo', '#7d6a45']];
const ENGINE_TEXT = {
  i3: 'Tres cilindros en línea: pocas piezas, poco peso y un temblor honrado.', i4: 'Cuatro en línea, dieciséis válvulas. El sentido común, en aluminio.', i4t: 'Los mismos cuatro, con una turbina que aprovecha el gas de escape.', i6: 'Seis en línea: las fuerzas se anulan solas y gira como la seda.', v6: 'Dos bancadas de tres a sesenta grados: seis cilindros en el largo de tres.', v8: 'Ocho a noventa grados. Par desde el ralentí y una sed notable.', v10: 'Diez cilindros que respiran hasta 8.500 vueltas. Sube y sigue subiendo.', v12: 'Doce: siempre hay uno empujando. Los otros once lo comentan.',
  b4: 'Cilindros tumbados y enfrentados: centro de gravedad bajo y sonido de cazuela.', d4t: 'Gasóleo a 1.800 bares: par abajo y consumo de monasterio.', d6t: 'Once litros de seis cilindros. Mueve casas. Con gente dentro.', v2: 'Dos en uve, refrigerado a gritos.', ev: 'Un imán y un campo que gira: par entero desde parado.', evs: 'Dos motores, uno por eje, y todo el par en el primer milímetro.', candela: 'No suena. No gasta. No avisa.',
};

// ------------------------------------------------------------------------------------------ tabs, their icons and what the camera goes to look at
const ico = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const TABS = [
  { id: 'motor', name: 'Motor', slots: ['block', 'cams', 'cooling'], icon: ico('<path d="M5 9h3V6h7l3 3h2v7h-3l-2 3H8l-3-3zM2 10v5M10 3h4M12 3v3"/>') },
  { id: 'admision', name: 'Admisión', slots: ['intake', 'turbo'], icon: ico('<circle cx="12" cy="13" r="7"/><circle cx="12" cy="13" r="2"/><path d="M12 11c0-3 2-4 4-4M14 14c3 1 3 3 2 5M10 14c-2 2-4 1-5 0M19 13V4h3"/>') },
  { id: 'escape', name: 'Escape', slots: ['exhaust'], icon: ico('<path d="M2 8h4l3 3h6v5H8l-4-4H2zM15 12h6M15 15h6M18 8c0-2 2-1 2-3M21 9c0-1 1-1 1-2"/>') },
  { id: 'electronica', name: 'Electrónica', slots: ['ecu'], icon: ico('<rect x="6" y="6" width="12" height="12"/><path d="M10 10h4v4h-4zM9 6V2M15 6V2M9 22v-4M15 22v-4M6 9H2M6 15H2M22 9h-4M22 15h-4"/>') },
  { id: 'transmision', name: 'Transmisión', slots: ['gearbox'], icon: ico('<path d="M5 5v14M12 5v14M19 5v7H5"/><circle cx="5" cy="4" r="1.6"/><circle cx="12" cy="4" r="1.6"/><circle cx="19" cy="4" r="1.6"/><circle cx="5" cy="20" r="1.6"/><circle cx="12" cy="20" r="1.6"/>') },
  { id: 'frenos', name: 'Frenos', slots: ['brakes'], icon: ico('<circle cx="11" cy="12" r="8"/><circle cx="11" cy="12" r="2.6"/><path d="M17 5.500c3 3 3 10 0 13l3.500 1.500c3-5 3-11 0-16z"/>') },
  { id: 'ruedas', name: 'Ruedas', slots: ['tyres', 'suspension'], icon: ico('<circle cx="12" cy="12" r="9.500"/><circle cx="12" cy="12" r="5"/><path d="M12 7v3M12 14v3M7 12h3M14 12h3"/>') },
  { id: 'peso', name: 'Peso', slots: ['weight'], icon: ico('<path d="M5 9h14l2 12H3z"/><circle cx="12" cy="6" r="3"/><path d="M9 15h6"/>') },
  { id: 'mant', name: 'Mantenimiento', icon: ico('<path d="M14 6a5 5 0 0 1 6.500-3L17 6.500l.5 2 2 .5L23 5.500A5 5 0 0 1 16 11l-9 9.500a2.100 2.100 0 0 1-3-3L13 9a5 5 0 0 1 1-3z"/>') },
  { id: 'pintura', name: 'Pintura', icon: ico('<path d="M4 12h9v9H4zM6 12V8h5v4M8.500 8V4M8.500 4h5M17 4h.1M20 3h.1M20 6h.1M17 8h.1M22 9h.1"/>') },
  { id: 'banco', name: 'Banco de potencia', icon: ico('<path d="M3 3v18h18M6 17c3-1 4-9 8-10 3-1 5 1 6 4"/><path d="M6 19c5 0 8-3 14-13" stroke-dasharray="2 3"/>') },
];
// slot or service -> [shot, part of the engine group]
const LOOK_AT = { block: ['part', 'block'], cams: ['part', 'camshaft'], cooling: ['part', 'radiator'], intake: ['part', 'filter'], turbo: ['part', 'turbo'], ecu: ['part', 'injection'], exhaust: ['under', 'exhaust'], gearbox: ['under', 'gearbox'], brakes: ['wheel'], tyres: ['wheel'], suspension: ['axle', 'suspension'], weight: ['whole'], oil: ['part', 'oil'], plugs: ['part', 'plugs'], filter: ['part', 'filter'], belt: ['part', 'belt'], battery: ['part', 'battery'], coolant: ['part', 'radiator'], wash: ['whole'], body: ['whole'], all: ['bay'], paint: ['side'], bench: ['bay'], engine: ['bay'] };
const SHORT = { block: 'Bloque', cams: 'Levas', cooling: 'Refrigeración', intake: 'Filtro', turbo: 'Turbo', ecu: 'Centralita' };
// figures of the strip: key, name, unit, decimals, least and most of the scale, less is better
const FIG = [['cv', 'Potencia', 'CV', 0, 40, 800], ['nm', 'Par', 'Nm', 0, 40, 1000], ['z100', '0 a 100', 's', 2, 14, 2, 1], ['top', 'Punta', 'km/h', 0, 90, 310], ['brake', 'Frenada', 'm', 1, 46, 18, 1], ['grip', 'En curva', 'g', 2, 0.8, 2.5], ['mass', 'Peso', 'kg', 0, 3400, 200, 1], ['consumption', 'Gasto', 'l/100', 1, 22, 3, 1]];
const WEAR_TEXT = { oil: 'Engrasa, limpia y se lleva el calor. Negro ya no hace ninguna de las tres.', plugs: 'La chispa. Con el electrodo gastado, una explosión de cada veinte se pierde.', filter: 'Deja fuera el polvo. Tapado, el motor respira por una pajita.', belt: 'Mueve alternador y bomba de agua. Avisa chillando, y sólo una vez.', battery: 'Lo que despierta al motor de arranque. Sin ella, a empujar.', tyres: 'Dibujo para echar el agua. Lisos, el coche navega.', brakes: 'Cuando quedan dos milímetros, frenan los remaches.', coolant: 'Agua y anticongelante: sin él, la culata se dobla.' };
const i0 = (a, i) => (i ? Math.max(0, a - 6) : 0), s_max = (D, slot) => D.max(slot);
const part2 = (p) => p !== 'gearbox'; // the exhaust is looked at from the tail, the gearbox from the nose
const LOW_DOWN = new Set(['radiator', 'belt', 'oil', 'turbo']); // behind the front rail or deep down: looked at from above

// ------------------------------------------------------------------------------------------ iron: lift, rollers, crane, what hangs under a car
const _c = new THREE.Color(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _w = new THREE.Vector3(), _s = new THREE.Vector3(), X = new THREE.Vector3(1, 0, 0);
const tint = (g, hex) => { if (g.index) g = g.toNonIndexed(); g.deleteAttribute('uv'); _c.set(hex); const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = _c.r; a[i * 3 + 1] = _c.g; a[i * 3 + 2] = _c.b; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
const box = (x, y, z, w, h, d, hex, rx = 0, ry = 0, rz = 0) => { const g = new THREE.BoxGeometry(w, h, d); if (rx || ry || rz) g.applyMatrix4(_m.makeRotationFromEuler(_e.set(rx, ry, rz))); g.translate(x, y, z); return tint(g, hex); };
const cyl = (x, y, z, r, l, hex, axis = 'x', seg = 18, r2 = r) => { const g = new THREE.CylinderGeometry(r2, r, l, seg); if (axis === 'x') g.rotateZ(Math.PI / 2); else if (axis === 'z') g.rotateX(Math.PI / 2); g.translate(x, y, z); return tint(g, hex); };
const pipe = (pts, r, hex, seg = 10) => { const C = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)), false, 'centripetal'); return tint(new THREE.TubeGeometry(C, pts.length * 7, r, seg), hex); };
const join = (L) => { const g = mergeGeometries(L); for (const q of L) q.dispose(); return g; };

/** Scissor lift let into the floor, for the places whose lift does not move by itself. set(h): height of the platforms. */
function makeLift(mat) {
  const g = new THREE.Group(), L = [box(0, 0.012, 0, 2.5, 0.024, 4.5, '#2b3338'), box(0, 0.03, 0, 2.16, 0.012, 4.16, '#3c464c')];
  for (const s of [1, -1]) { L.push(box(s * 1.2, 0.028, 0, 0.09, 0.012, 4.5, '#e9b44c'), box(0, 0.028, s * 2.2, 2.31, 0.012, 0.09, '#e9b44c')); for (let k = 0; k < 9; k++) L.push(box(s * 1.2, 0.0355, -2 + k * 0.5, 0.09, 0.004, 0.24, '#181d20')); for (let k = 0; k < 7; k++) L.push(box(s * 0.62, 0.0385, -0.9 + k * 0.3, 0.4, 0.004, 0.05, '#596268')); }
  const base = new THREE.Mesh(join(L), mat); base.receiveShadow = true; g.add(base);
  const T = []; for (const s of [1, -1]) { T.push(box(s * 0.62, -0.035, 0, 0.46, 0.07, 2.05, '#c8323a'), box(s * 0.62, 0.006, 0, 0.42, 0.012, 1.98, '#20262a')); for (const z of [-0.72, 0.72]) T.push(box(s * 0.62, 0.045, z, 0.2, 0.07, 0.24, '#15181a')); }
  const top = new THREE.Mesh(join(T), mat); top.castShadow = true; g.add(top);
  const arm = new THREE.InstancedMesh(join([box(0, 0, 0, 0.05, 0.11, 1, '#e9b44c'), cyl(0, 0, 0, 0.055, 0.09, '#1b2023', 'x', 10)]), mat, 8); arm.castShadow = true; arm.frustumCulled = false; g.add(arm);
  const set = (h) => {
    const y = Math.max(0.045, h); top.position.y = y; top.visible = arm.visible = h > 0.02; const l = 1.9, a = Math.asin(clamp((y - 0.06) / l, 0, 0.95)); let i = 0;
    for (const s of [1, -1]) for (const o of [0.12, -0.12]) for (const k of [1, -1]) { if (i > 7) break; _q.setFromAxisAngle(X, k * a); arm.setMatrixAt(i++, _m.compose(_v.set(s * 0.62 + o + k * 0.028, y / 2, 0), _q, _s.set(1, 1, l))); } arm.instanceMatrix.needsUpdate = true;
  };
  set(0); return { g, set };
}
/** Rollers of the power bench under the driven wheels of one car. */
function makeRollers(v, mat) {
  const g = new THREE.Group(), W = v.meta.wheels, drive = v._pow?.drive || 'RWD', zs = W.map((w) => w.z), f = Math.max(...zs), b = Math.min(...zs), ax = v.meta.bike ? [b] : drive === 'AWD' ? [f, b] : drive === 'FWD' ? [f] : [b], L = [], R = [];
  for (const z of ax) for (const w of W.filter((q) => Math.abs(q.z - z) < 0.2)) {
    const r = w.r || 0.33, d = Math.min(0.25, r * 0.72), y = r - Math.sqrt((r + 0.1) ** 2 - d * d), wd = v.meta.bike ? 0.4 : 0.52;
    L.push(box(w.x, 0.02, z, wd + 0.2, 0.03, d * 2 + 0.5, '#2b3338')); for (const s of [1, -1]) { L.push(box(w.x + s * (wd / 2 + 0.05), 0.05, z, 0.06, 0.09, d * 2 + 0.34, '#c8323a')); R.push([w.x, y, z + s * d, wd]); }
  }
  const x = v.width * 0.36, z = b - 0.55, y = 0.34; if (!v.meta.bike) for (const s of [1, -1]) { const l = Math.hypot(1.15, y); L.push(box(s * (x + 0.16), y / 2, z - 0.55, 0.05, 0.012, l, '#e9b44c', Math.atan2(y, 1.15)), box(s * (x + 0.16), 0.03, z - 1.12, 0.2, 0.05, 0.16, '#2b3338')); } // straps
  const frame = new THREE.Mesh(join(L), mat); frame.receiveShadow = true; g.add(frame); const ribs = [cyl(0, 0, 0, 0.1, 1, '#9aa2a6', 'x', 20)]; for (let k = 0; k < 10; k++) { const a = k / 10 * TAU; ribs.push(box(0, Math.cos(a) * 0.1, Math.sin(a) * 0.1, 1, 0.008, 0.012, '#3b4347', a)); }
  const roll = new THREE.InstancedMesh(join(ribs), mat, Math.max(1, R.length)); roll.frustumCulled = false; g.add(roll); let ang = 0; const r0 = W[0]?.r || 0.33;
  const spin = (a) => { ang = (ang - a * r0 / 0.1) % TAU; for (let i = 0; i < R.length; i++) { const q = R[i]; _q.setFromAxisAngle(X, ang); roll.setMatrixAt(i, _m.compose(_v.set(q[0], q[1], q[2]), _q, _s.set(q[3], 1, 1))); } roll.instanceMatrix.needsUpdate = true; }; spin(0);
  return { g, spin, dispose: () => { frame.geometry.dispose(); roll.geometry.dispose(); roll.dispose(); g.removeFromParent(); } };
}
/** Hook, chain and sling of the crane; origin at the lifting point of the engine. */
function makeCrane(mat) {
  const L = [cyl(0, 2.35, 0, 0.012, 4, '#8f979b', 'y', 6), cyl(0, 0.3, 0, 0.045, 0.11, '#e9b44c', 'y', 12), tint(new THREE.TorusGeometry(0.045, 0.013, 8, 16, 4.4).rotateZ(-0.9).translate(0, 0.2, 0), '#c3c8cb'), box(0, 0.13, 0, 0.05, 0.05, 0.5, '#c8323a')];
  for (const s of [1, -1]) L.push(pipe([[0, 0.12, s * 0.23], [0, -0.05, s * 0.25], [0, -0.16, s * 0.24]], 0.011, '#c9ced1', 6)); const m = new THREE.Mesh(join(L), mat); m.castShadow = true; m.visible = false; return m;
}
/** Height of the floor of a model, from its own geometry (median of eight slices). Once per model. */
const FLOOR = {};
function floorOf(V, v) {
  const k = v.modelKey; if (FLOOR[k] !== undefined) return FLOOR[k]; const L = v.length, y = new Float32Array(8).fill(9), w = v.width * 0.3; for (const p of V.groupsN?.[k]?.parts || []) { const a = p.mesh?.geometry?.attributes?.position; if (a) for (let i = 0; i < a.count; i++) if (Math.abs(a.getX(i)) < w) { const b = clamp(((a.getZ(i) / L + 0.5) * 8) | 0, 0, 7), q = a.getY(i); if (q < y[b]) y[b] = q; } }
  y.sort(); return (FLOOR[k] = y[4] < 1.5 ? y[4] : (v.meta.wheels[0]?.r || 0.33) * 0.7);
}
/** What is seen from below: exhaust line and gearbox with its shafts, as fitted. Car space, wheels at y 0. */
function makeUnder(v, b, floor) {
  const M = v.meta, P = b.parts, E = ENGINES[b.engine] || {}, rear = !!M.bay?.rear, y = Math.max(0.07, floor - 0.045), half = v.length / 2, W = M.wheels, zf = Math.max(...W.map((w) => w.z)), zr = Math.min(...W.map((w) => w.z)), ez = M.bay?.pos?.[2] ?? zf, el = E.fuel === 'electrico', drive = v._pow?.drive || 'RWD', out = {};
  const lv = P.exhaust || 0, r = [0.026, 0.029, 0.035, 0.04][lv], hex = ['#6b5a4c', '#868d91', '#b4babd', '#c9ced1'][lv], can = ['#544a42', '#7d868a', '#aab1b4', '#d2d7d9'][lv], twin = E.cyl > 4 || lv > 1, L = [], G = [], Q = [];
  if (!el && !M.bike) {
    const x = 0.16, z0 = rear ? ez - 0.1 : ez - 0.42, z1 = -half + 0.05, mid = rear ? lerp(z0, z1, 0.5) : lerp(z0, zr, 0.42), sx = v.width * 0.28;
    for (const s of twin ? [1, -1] : [1]) {
      const a = s * x, e = s * sx; L.push(pipe(rear ? [[a, y + 0.1, z0], [a, y, z0 - 0.15], [e, y + 0.02, z1 + 0.35], [e, y + 0.05, z1 - 0.02]] : [[a * 0.8, y + 0.14, z0], [a, y + 0.01, z0 - 0.25], [a, y, mid], [a, y, zr + 0.42], [a, y + 0.1, zr], [e, y + 0.05, zr - 0.35], [e, y + 0.06, z1 - 0.02]], r, hex));
      if (!rear) { L.push(cyl(a, y, z0 - 0.5, 0.058, 0.3, lv > 2 ? '#9c8aa0' : '#8a6f58', 'z', 14)); if (lv < 2) L.push(cyl(a, y - 0.005, mid - 0.1, 0.07, 0.46, can, 'z', 16)); for (const z of [z0 - 0.68, mid + 0.3, zr + 0.5]) L.push(cyl(a, y, z, r + 0.012, 0.035, '#3b4144', 'z', 10)); }
      const bw = [0.44, 0.36, 0.3, 0.24][lv]; L.push(cyl(e, y + 0.05, z1 + 0.34, lv > 1 ? 0.075 : 0.092, bw, can, 'z', 20)); L.push(tint(new THREE.CylinderGeometry(r + 0.014, r + 0.01, 0.17, 18, 1, true).rotateX(Math.PI / 2).translate(e, y + 0.055, z1 - 0.04), lv ? '#e8ebec' : '#74706a'));
    }
    if (lv > 2) for (let k = 0; k < 4; k++) L.push(pipe([[x * 0.6 + k * 0.045 - 0.07, y + 0.2, z0 + 0.2 - k * 0.05], [x * 0.7 + k * 0.03 - 0.05, y + 0.1, z0 - 0.02], [x * 0.8, y + 0.04, z0 - 0.2]], 0.019, ['#b08a5a', '#a98fb0', '#7f8fc0', '#c2a06a'][k], 8)); // four into one, blued by the heat
  }
  const gl = P.gearbox || 0, cs = ['#83898c', '#8f9598', '#a5abae', '#c0c6c9'][gl];
  if (el) { G.push(box(0, y + 0.015, (zf + zr) / 2, v.width * 0.62, 0.05, (zf - zr) * 0.72, '#4a5358')); for (let k = 0; k < 6; k++) G.push(box(0, y - 0.013, zr + (zf - zr) * (0.2 + k * 0.12), v.width * 0.56, 0.008, 0.03, '#e9b44c')); }
  else if (!M.bike) {
    const d = rear ? 1 : -1, gz = ez + d * 0.52, trans = Math.abs(M.bay?.rotY || 0) > 1; if (trans) { G.push(cyl(-0.3, y + 0.1, ez, 0.13, 0.3, cs, 'x', 20, 0.1), cyl(-0.48, y + 0.1, ez, 0.1, 0.12, cs, 'x', 18)); }
    else { G.push(cyl(0, y + 0.1, gz - d * 0.2, 0.13, 0.22, cs, 'z', 20, 0.17), cyl(0, y + 0.1, gz + d * 0.12, 0.1, 0.46, cs, 'z', 18), box(0, y - 0.005, gz + d * 0.1, 0.17, 0.03, 0.3, '#5d6468')); for (let k = 0; k < 5; k++) G.push(box(0, y + 0.1, gz + d * (k * 0.09 - 0.05), 0.225, 0.02, 0.018, cs)); }
    const ax = drive === 'AWD' ? [zf, zr] : drive === 'FWD' ? [zf] : [zr]; if (drive !== 'FWD' && !rear) { const z0 = gz - 0.36; G.push(cyl(0, y + 0.08, (z0 + zr) / 2, 0.033, Math.max(0.2, z0 - zr - 0.2), '#aab0b3', 'z', 14)); }
    for (const z of ax) { if (z === zr && !rear || z === zf && drive === 'AWD') G.push(cyl(0, y + 0.09, z, 0.12, 0.17, cs, 'x', 18), cyl(0, y + 0.09, z + 0.12, 0.05, 0.12, '#596063', 'z', 12)); for (const s of [1, -1]) G.push(cyl(s * v.width * 0.2, y + 0.1, z, 0.019, v.width * 0.36, '#9aa0a3', 'x', 10), cyl(s * v.width * 0.33, y + 0.1, z, 0.045, 0.09, '#191b1c', 'x', 12, 0.03)); }
    Q.push(box(0, y + 0.03, zf - 0.1, v.width * 0.7, 0.045, 0.09, '#2c3134'), box(0, y + 0.05, zr + 0.22, v.width * 0.66, 0.05, 0.08, '#2c3134'));
    for (const z of [zf, zr]) for (const s of [1, -1]) { const sl = P.suspension || 0; Q.push(box(s * v.width * 0.27, y + 0.03, z - 0.05, v.width * 0.3, 0.028, 0.07, '#33393c', 0, s * 0.18), cyl(s * v.width * 0.335, y + 0.24, z, 0.05, 0.3, ['#23282b', '#8a2a24', '#d8a02c', '#f2402f'][sl], 'y', 14)); }
  }
  if (L.length) out.exhaust = join(L); if (G.length) out.gearbox = join(G); if (Q.length) out.suspension = join(Q); return out;
}

// ------------------------------------------------------------------------------------------ the panel
const CSS = `
.en-taller :is(#sr-needs,#sr-fuel,#sr-phone,#sr-phonebtn,#touch){display:none!important}
#sr-taller .tl{--pw:clamp(456px,38vw,660px);--bs:20px;position:absolute;inset:0;overflow:hidden;font:500 17px/1.3 ${FONT};color:${CAL};user-select:none;-webkit-user-select:none}
#sr-taller .tl *{box-sizing:border-box}#sr-taller :where(.tl) button{font:inherit;color:inherit;background:none;border:0;padding:0;margin:0;cursor:pointer;text-align:left;touch-action:manipulation}
.tl-vista{position:absolute;inset:0;touch-action:none;cursor:grab}.tl-vista:active{cursor:grabbing}.tl-telon{position:absolute;inset:0;background:#070d10;pointer-events:none;z-index:9}
.tl-panel{position:absolute;left:0;top:0;bottom:0;width:var(--pw);display:grid;grid-template:auto minmax(0,1fr) auto/84px minmax(0,1fr);background:linear-gradient(100deg,rgba(11,24,30,.97) 70%,rgba(14,27,32,.9));clip-path:polygon(0 0,100% 0,calc(100% - 26px) 100%,0 100%);transition:transform .38s cubic-bezier(.2,.9,.25,1)}
.tl.fuera .tl-panel{transform:translateX(-102%)}.tl.fuera .tl-ficha,.tl.fuera .tl-banco{transform:translateY(130%)}.tl.fuera .tl-din,.tl.fuera .tl-voz{opacity:0}
.tl-cab{grid-area:1/1/2/3;padding:max(18px,3vh) 44px 13px 20px;border-bottom:4px solid ${RED}}.tl-cab .rt{font-size:clamp(21px,3.7vh,34px)}.tl-cab p{margin:9px 0 0;font-size:17px;color:${BRASS};font-weight:600}
.tl-cab .co{margin:3px 0 0;color:#f6efe0c4;font-size:16px}
.tl-rail{grid-area:2/1/4/2;display:flex;flex-direction:column;background:#0a161b;overflow:hidden auto;scrollbar-width:none;padding:4px 0}
#sr-taller .tl-rail button{flex:1 1 0;min-height:42px;max-height:74px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;color:#f6efe09c;font-size:14px;font-weight:600;line-height:1;position:relative;text-align:center}
.tl-rail svg{width:23px;height:23px;flex:none}#sr-taller .tl-rail button:hover{color:${CAL}}#sr-taller .tl-rail button.on{color:${CAL};background:#17303a}.tl-rail button.on::before{content:"";position:absolute;left:0;top:0;bottom:0;width:5px;background:${RED}}
.tl-rail button i{position:absolute;right:9px;top:7px;width:8px;height:8px;border-radius:50%;background:${BRASS}}.tl-rail button i.mal{background:${RED}}
.tl-lista{grid-area:2/2;overflow:hidden auto;padding:14px 40px 16px 18px;scrollbar-width:thin;scrollbar-color:#f2402f88 transparent;overscroll-behavior:contain}
.tl-lista h3{margin:2px 0 12px;font-size:21px;line-height:1.1;font-weight:700;display:flex;align-items:baseline;gap:10px}.tl-lista h3 em{font:600 15px/1.1 ${FONT};color:${BRASS}}.tl-lista h4{margin:18px 0 8px;font-size:17px;line-height:1;color:${BRASS};font-weight:700}
.tl-it{position:relative;padding:9px 12px 10px 14px;margin:0 0 6px;background:rgba(246,239,224,.055);border-left:4px solid transparent;cursor:pointer}.tl-it:hover{background:rgba(246,239,224,.1)}.tl-it.sel{background:rgba(246,239,224,.13);border-left-color:${RED}}
.tl-it .h{display:flex;align-items:center;gap:10px;min-height:24px}.tl-it .h b{font-size:19px;line-height:1.1;font-weight:700;flex:1;min-width:0}.tl-it .h span{font-size:16px;color:#f6efe0bd;white-space:nowrap}
.tl-pips{display:inline-flex;gap:4px}.tl-pips i{width:15px;height:8px;background:#f6efe026;clip-path:polygon(4px 0,100% 0,calc(100% - 4px) 100%,0 100%)}.tl-pips i.si{background:${BRASS}}.tl-pips i.ver{background:${CAL}}
.tl-ops{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:5px;margin:9px 0 10px}#sr-taller .tl-ops button{min-height:38px;padding:4px 9px;background:#0b1a20;font-size:15px;line-height:1.08;font-weight:600;color:#f6efe0b8;text-align:left;position:relative;border-bottom:3px solid #f6efe026}
#sr-taller .tl-ops button:hover{color:${CAL}}#sr-taller .tl-ops button.on{background:${CAL};color:${HULL};border-bottom-color:${RED}}#sr-taller .tl-ops button.puesto{border-bottom-color:${BRASS}}#sr-taller .tl-ops button.no{opacity:.42}
.tl-it p{margin:0 0 6px;font:500 16px/1.35 Barlow,${FONT};color:#f6efe0dd}.tl-it p.g{color:${BRASS};font:600 16px/1.25 ${FONT}}.tl-it p.q{color:#f6efe09c;font-style:italic}
#sr-taller .tl-ya{position:sticky;bottom:2px;z-index:1;display:flex;align-items:center;justify-content:space-between;gap:12px;width:100%;min-height:46px;margin:9px 0 2px;padding:7px 14px 8px;background:${RED};color:#fff;font-size:20px;line-height:1.1;font-weight:700;clip-path:polygon(0 0,100% 0,calc(100% - 9px) 100%,0 100%)}#sr-taller .tl-ya:hover{background:#ff5242}
#sr-taller .tl-ya.no{background:#24373f;color:#f6efe0c9;cursor:default}#sr-taller .tl-ya.no em{color:#ffb39f}.tl-ya em{font-style:normal;white-space:nowrap}
.tl-cil{flex:none;width:66px;height:31px}.tl-cil circle{fill:none;stroke:${BRASS};stroke-width:1.7}.tl-cil circle.p{fill:${BRASS};opacity:.32}.tl-cil path{fill:none;stroke:#f6efe066;stroke-width:1.4}
.tl-mot{display:flex;gap:10px;align-items:center}.tl-mot .n{flex:1;min-width:0}.tl-mot .nn{display:flex;align-items:baseline;justify-content:space-between;gap:8px}.tl-mot b{display:block;font-size:19px;line-height:1.1}.tl-mot small{display:block;margin-top:3px;font-size:15.500px;line-height:1.15;color:#f6efe0bd}.tl-mot .cv{font-size:25px;font-weight:700;line-height:1;white-space:nowrap}.tl-mot .cv small{display:inline;font-size:15px;margin-left:3px}
.tl-des{height:9px;background:#0b1a20;margin:7px 0 2px;overflow:hidden;clip-path:polygon(5px 0,100% 0,calc(100% - 5px) 100%,0 100%)}.tl-des i{display:block;height:100%;transition:width .7s cubic-bezier(.2,.8,.2,1)}
.tl-col{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:7px;margin:10px 0 10px}#sr-taller .tl-col button{aspect-ratio:1.15;min-height:34px;border-radius:3px;box-shadow:inset 0 0 0 1px #ffffff2e,inset 0 -9px 14px #0003}#sr-taller .tl-col button.on{outline:3px solid ${CAL};outline-offset:2px}#sr-taller .tl-col button.puesto::after{content:"";display:block;width:9px;height:9px;margin:auto;border-radius:50%;background:${CAL};box-shadow:0 0 0 2px ${HULL}}
.tl-aviso{margin:0 0 12px;padding:8px 12px;border-left:4px solid ${BRASS};background:rgba(233,180,76,.13);font-size:16px;line-height:1.25}
.tl-pie{grid-area:3/2;display:flex;flex-wrap:wrap;gap:5px 13px;padding:9px 44px 12px 18px;font-size:15px;line-height:1.2;color:#f6efe0b0;border-top:1px solid #f6efe01f}.tl-pie span{display:flex;gap:5px;align-items:center;white-space:nowrap}.tl-pie kbd{font:700 14px/1 ${FONT};min-width:22px;text-align:center;padding:3px 5px 4px;border-radius:3px;background:#f6efe022;color:${CAL}}
#sr-taller .tl-sal{margin-left:auto;font-weight:700;font-size:17px;color:${CAL};padding:6px 4px}#sr-taller .tl-sal:hover{color:${RED}}
.tl-ficha{position:absolute;left:calc(var(--pw) + 4px);right:22px;bottom:20px;display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:1px;background:#f6efe01c;transition:transform .38s cubic-bezier(.2,.9,.25,1),opacity .2s;border-bottom:4px solid ${RED};pointer-events:none}
.tl-fig{background:rgba(11,24,30,.9);padding:8px 13px 10px;min-width:0}.tl-fig .t{display:flex;justify-content:space-between;gap:6px;font-size:15px;line-height:1.1;color:#f6efe0b5;font-weight:600;white-space:nowrap}.tl-fig .v{display:flex;align-items:baseline;gap:5px;margin:3px 0 7px;font-size:clamp(22px,3.6vh,32px);line-height:1;font-weight:700;font-variant-numeric:tabular-nums;white-space:nowrap}.tl-fig .v small{font-size:.5em;font-weight:600;color:#f6efe0a8}
.tl-fig .d{font-weight:700;color:#f6efe066}.tl-fig .d.si{color:#7fe0a8}.tl-fig .d.mal{color:#ff9f7d}.tl-fig .b{position:relative;height:5px;background:#f6efe022}.tl-fig .b i,.tl-fig .b u{position:absolute;top:0;bottom:0;left:0;background:${BRASS};transition:left .3s,width .3s}.tl-fig .b u{background:#7fe0a8}.tl-fig .b u.mal{background:#ff9f7d}
.tl-fig.salta .v{animation:tlSalta .7s}@keyframes tlSalta{0%{color:#7fe0a8;transform:translateY(-5px)}100%{color:${CAL};transform:none}}
.tl-banco{position:absolute;left:calc(var(--pw) + 4px);right:22px;bottom:20px;height:min(47vh,430px);background:rgba(9,20,25,.93);border-bottom:4px solid ${RED};transition:transform .38s cubic-bezier(.2,.9,.25,1)}.tl-banco canvas{position:absolute;inset:0;width:100%;height:100%}
.tl-din{position:absolute;right:24px;top:max(18px,2.6vh);font-size:28px;transition:opacity .25s;filter:drop-shadow(0 2px 4px #000a)}.tl-din .rt{justify-content:flex-end}
.tl-voz{position:absolute;left:calc(var(--pw) + 4px);right:22px;bottom:calc(var(--fh,150px) + 34px);text-align:center;font:600 clamp(17px,2.6vh,23px)/1.3 Barlow,${FONT};transition:opacity .3s;pointer-events:none}#sr-taller .tl-voz>span{display:inline-block;padding:5px 16px 7px;background:rgba(9,20,25,.82);clip-path:polygon(7px 0,100% 0,calc(100% - 7px) 100%,0 100%)}.tl-voz b{color:${BRASS};margin-right:8px;font-family:${FONT}}
.tl-obra{position:absolute;left:0;right:0;bottom:0;height:5px;background:#0008}.tl-obra i{display:block;height:100%;width:0;background:${BRASS}}
.tl.obra .tl-lista,.tl.obra .tl-rail{pointer-events:none;opacity:.55}.tl .solo{display:none}#hud.touch .tl-pie span{display:none}#hud.touch .tl-sal{padding:10px 8px;min-height:40px}
@media (max-height:640px){#sr-taller .tl-rail button{min-height:36px;font-size:13px}.tl-rail svg{width:19px;height:19px}.tl-fig .t{font-size:13.500px;gap:3px}.tl-mot small{font-size:14px}.tl-pie{padding-top:7px;padding-bottom:8px;gap:3px 11px}.tl-cab .co{display:none}.tl-cab{padding-top:13px;padding-bottom:10px}.tl-cab p{margin-top:7px;font-size:16px}.tl-it p{font-size:15px;margin-bottom:4px}.tl-it p.q{display:none}.tl-lista{padding-top:10px}.tl-fig{padding:6px 11px 7px}.tl-fig .v{margin:2px 0 5px}}
@media (min-width:1500px) and (min-height:850px){#sr-taller .tl{font-size:20px}.tl-cab p,.tl-it .h b,.tl-mot b{font-size:22px}.tl-it p,.tl-it .h span,.tl-mot small,.tl-aviso,.tl-it p.g{font-size:18.500px}#sr-taller .tl-ops button{font-size:17px;min-height:50px}.tl-lista h3{font-size:26px}.tl-panel{grid-template-columns:104px minmax(0,1fr)}#sr-taller .tl-rail button{font-size:16px}.tl-rail svg{width:28px;height:28px}.tl-fig .t{font-size:17px}.tl-pie{font-size:17px}}
@media (max-height:520px) and (orientation:landscape){#sr-taller .tl{--pw:50vw}.tl-panel{grid-template-columns:46px minmax(0,1fr)}.tl-cab{padding:9px 40px 8px 12px}.tl-cab .rt{font-size:19px}.tl-cab p{display:none}.tl-rail span{display:none}#sr-taller .tl-rail button{min-height:30px}#sr-taller .tl-ops button{min-height:34px;font-size:14px}#hud.touch .tl-sal{min-height:30px;padding:6px 8px}.tl-lista{padding:8px 30px 10px 12px}.tl-lista h3{font-size:18px;margin-bottom:7px}.tl-pie{padding:5px 34px 7px 12px}
 .tl-ficha{bottom:8px;right:8px}.tl-fig{padding:4px 7px 5px}.tl-fig .t,.tl-fig .t .d{font-size:13px}.tl-fig .v{font-size:19px}.tl-banco{bottom:8px;right:8px;height:52vh}.tl-voz{font-size:16px;right:10px;bottom:calc(var(--fh,120px) + 14px)}.tl-din{font-size:20px;top:10px;right:12px}}
@media (max-width:760px) and (orientation:portrait){#sr-taller .tl{--pw:0px}.tl-panel{top:47%;width:100%;clip-path:none;grid-template:auto auto minmax(0,1fr) auto/minmax(0,1fr);background:rgba(11,24,30,.98)}.tl.fuera .tl-panel{transform:translateY(102%)}
 .tl-cab{position:fixed;left:0;top:0;right:0;padding:12px 14px 10px;background:linear-gradient(180deg,rgba(11,24,30,.86),rgba(11,24,30,0));border:0;pointer-events:none}.tl-cab .rt{font-size:21px}.tl-cab p{font-size:15px;margin-top:6px}.tl-cab .co{display:none}
 .tl-rail{grid-area:1/1;flex-direction:row;overflow:auto hidden;padding:0;border-top:4px solid ${RED}}#sr-taller .tl-rail button{flex:0 0 72px;min-height:54px;font-size:13px}.tl-rail button.on::before{left:0;right:0;top:auto;bottom:0;width:auto;height:4px}
 .tl-it p.q{display:none}.tl-lista{grid-area:3/1;padding:10px 12px 12px}.tl-pie{grid-area:4/1;padding:6px 14px max(8px,env(safe-area-inset-bottom))}.tl-ficha,.tl-banco{left:0;right:0;bottom:53%;border:0}.tl-fig{padding:5px 8px 6px;background:rgba(11,24,30,.82)}.tl-fig .t{font-size:13px}.tl-fig .v{font-size:20px;margin:1px 0 4px}.tl-banco{height:27%}
 .tl-voz{left:12px;right:12px;bottom:calc(53% + var(--fh,110px) + 8px);font-size:16px}.tl-din{top:12px;right:14px;font-size:21px}.tl-ops{gap:4px}#sr-taller .tl-ops button{font-size:15px;padding:3px 8px}}
@media (prefers-reduced-motion:reduce){.tl-panel,.tl-ficha,.tl-banco{transition:none}.tl-fig.salta .v{animation:none}}`;
const TAB_SHORT = { transmision: 'Cambio', mant: 'Revisión', banco: 'Banco' };

/** Little drawing of how the cylinders are laid out, seen from above. */
function cylinders(e) {
  const n = e.cyl, W = 74, H = 34, C = []; if (!n) return `<svg class="tl-cil" viewBox="0 0 ${W} ${H}"><circle cx="37" cy="17" r="13"/><circle class="p" cx="37" cy="17" r="6"/><path d="M37 4v6M37 24v6M24 17h6M44 17h6M28 8l4 4M46 26l-4-4M46 8l-4 4M28 26l4-4"/></svg>`;
  const two = e.layout[0] === 'V' || e.layout[0] === 'B', m = two ? n / 2 : n, flat = e.layout[0] === 'B', r = Math.min(two ? 6.2 : 8, 33 / m - 0.8), st = r * 2 + 2, x0 = 37 - st * (m - 1) / 2; let p = '';
  if (two) for (let i = 0; i < m; i++) { C.push([x0 + i * st - (flat ? 0 : 1.4), flat ? 7.5 : 9], [x0 + i * st + (flat ? 0 : 1.4), flat ? 26.5 : 25]); if (flat) p += `M${x0 + i * st} 14v6`; else p += `M${x0 + i * st - 1} 15.500l2 3`; } else for (let i = 0; i < m; i++) C.push([x0 + i * st, 17]);
  return `<svg class="tl-cil" viewBox="0 0 ${W} ${H}"><path d="M${x0 - r - 3} 17H${37 + st * (m - 1) / 2 + r + 3}${p}"/>${C.map(([x, y]) => `<circle cx="${x.toFixed(1)}" cy="${y}" r="${r.toFixed(1)}"/><circle class="p" cx="${x.toFixed(1)}" cy="${y}" r="${(r * 0.55).toFixed(1)}"/>`).join('')}</svg>`;
}
const LAYOUT = { I: 'en línea', V: 'en uve', B: 'bóxer', E: 'eléctrico' };
const engineLine = (e) => (e.cyl ? `${e.cyl} ${LAYOUT[e.layout[0]]} · ${mil(e.cc)} cc<br>${e.fuel === 'diesel' ? 'Diésel' : 'Gasolina'}${e.turbo ? ' turbo' : ''} · ${mil(e.redline)} rpm` : `Eléctrico · ${mil(e.redline)} rpm<br>${mil(e.nm)} Nm desde parado`);

// ------------------------------------------------------------------------------------------ the workshop
export class Workshop {
  constructor(G) { this.G = G; this.active = false; this.s = null; this.prev = {}; this.crew = {}; this.marks = {}; this._t = 0; this._told = {}; }
  init() {
    const G = this.G, on = (k, f) => G.events?.on?.(k, f); this.root = new THREE.Group(); this.root.name = 'taller'; (G.scene || G.world.group).add(this.root); this.mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.46, metalness: 0.55 });
    on('phase', (e) => { const s = this.s; if (!s) return; if (e.phase === 'paused' || e.phase === 'playing') s.el.style.visibility = e.phase === 'playing' ? '' : 'hidden'; else this.close(true); });
    on('game:load', () => this.close(true)); on('game:new', () => this.close(true)); on('vehicle:removed', (e) => { if (e?.v === this.s?.v) this.close(true); }); this.ready = true;
  }
  serialize() { return Object.keys(this.prev).length ? { prev: this.prev } : {}; }
  deserialize(o = {}) { this.close(true); this.prev = o?.prev && typeof o.prev === 'object' ? { ...o.prev } : {}; }

  // ---------------------------------------------------------------------------------------- where, and whether they take the car
  /** Where a car stands in a workshop: the middle of its lift, nose to the street. */
  spot(id) {
    const c = this._spots || (this._spots = {}); if (c[id]) return c[id]; const W = this.G.world, p = W?.places?.[id]; if (!p) return null; const h = p.heading || 0, o = { id, x: p.x, z: p.z, y: 0, heading: h, open: id === 'garage' };
    if (id === 'garage') { const q = this.G.missions?._garageBay?.(); if (q) { o.x = q.x; o.z = q.z; o.heading = q.heading || 0; } else { o.x = p.x - Math.cos(h) * 5.5 - Math.sin(h) * 5.6; o.z = p.z + Math.sin(h) * 5.5 - Math.cos(h) * 5.6; } } else if (p.bay) { o.x = p.bay.x; o.z = p.bay.z; o.top = p.bay.h; }
    o.y = W.groundHeightAt?.(o.x, o.z) ?? p.y ?? 0; o.dx = p.door?.x ?? o.x; o.dz = p.door?.z ?? o.z; o.name = p.name || PLACES[id].name; return (c[id] = o);
  }
  _busy() { const M = this.G.missions, G = this.G; return !!(M?.run || M?.side || M?.cut || M?._seq || M?.bench || M?.choice || G.intro?.active || G.vida?.job || G.state.uiOpen || G.world?.space); }
  /** Why the car is not taken: a sentence, or '' when it is. */
  why(v, id) {
    const G = this.G, L = PLACES[id]?.say; if (!v || !L) return 'Aquí no hay taller'; if (v.ext || v.boat || v.air || !v.meta?.wheels?.length) return 'Eso no cabe en el elevador'; if (v.meta.hitch) return 'Una caravana no tiene motor que mirar';
    if (G.police?.wanted > 0) return pick(L.poli); if (v.trailer) return 'Primero suelta la caravana: con G, en la lanza'; if (v.wrecked || v.exploded || v.sinking || v.flipped) return 'Esto ya no es un coche: es una noticia'; if (v.missionLock) return 'Este coche es de un encargo: no se toca';
    const p = this.spot(id); for (const o of G.vehicles.list) if (o !== v && !o.ext && (o.homeCar || o.owned || o.playerUsed || o.missionLock || o.persistent) && Math.hypot(o.position.x - p.x, o.position.z - p.z) < 3.2 && Math.abs(o.y - p.y) < 2) return 'Hay otro coche encima del elevador';
    return '';
  }
  _near(dt) {
    const G = this.G, P = G.player; if ((this._t -= dt) <= 0) { this._t = 0.4; this._people(); this._marks(); }
    this._spinMarks(); const v = P?.vehicle; if (!v || P.passenger || v.ext || v.driver !== 'player' || G.state.phase !== 'playing') return;
    let id = null, d = 1e9; for (const k in PLACES) { const p = this.spot(k); if (!p || Math.abs(v.y - p.y) > 2.5) continue; const q = Math.min(Math.hypot(v.position.x - p.x, v.position.z - p.z), p.open ? 1e9 : Math.hypot(v.position.x - lerp(p.x, p.dx, 0.5), v.position.z - lerp(p.z, p.dz, 0.5)) + 1.2); if (q < d) { d = q; id = k; } }
    if (d > 60) this._told.at = null; if (!id || d > (this.spot(id).open ? 5 : 4.4)) return; const sp = Math.abs(v.speed), N = this.spot(id).name;
    if (this._busy()) { if (this._told.busy !== id && sp < 3 && !G.state.uiOpen && G.missions?.run) { this._told.busy = id; G.hud?.notify?.(`${N}: primero acaba lo que tienes entre manos`, 2600); } return; }
    this._told.busy = null; if (sp > 1.4) { if (this._told.at !== id) { this._told.at = id; G.hud?.help?.(`{${N}}: para encima del elevador`, 2600); } return; }
    G.hud?.prompt?.('G', `Entrar en ${N}`); if (!G.input?.action?.('interact')) return; G.input.consume?.('interact');
    const no = this.why(v, id); if (no) { G.hud?.prompt?.(null); G.hud?.notify?.(`${PLACES[id].who}: ${no}`, 3400); G.audio?.play?.('fail', { volume: 0.3 }); return; } this.open(v, id);
  }
  // a ring on the ground, as the other places have; radar and map already draw world.places
  _marks() {
    const G = this.G, F = this.G.missions?.fx, pp = this.G.player?.vehicle?.position || this.G.player?.position; if (!F?.marker || !pp) return;
    for (const id in PLACES) { const p = this.spot(id); if (!p) continue; const d = Math.hypot(pp.x - p.x, pp.z - p.z); let m = this.marks[id]; if (!m && d < 170) { m = this.marks[id] = F.marker(p.x, p.z, '#2fa7b5', 'T', { radius: p.open ? 2.2 : 1.7, height: p.open ? 4.5 : 3, beamOpacity: 0.28 }); m.position.y = p.y + 0.06; } if (m) m.visible = d < 150 && !this.s && !this._busy() && !!this.G.player.vehicle; 
      if (id === 'garage' && d < 170 && !this.lift && !G.world.setLift) { this.lift = makeLift(this.mat); this.lift.g.position.set(p.x, p.y, p.z); this.lift.g.rotation.y = p.heading; this.root.add(this.lift.g); this.lift.home = p; } }
    if (this.lift) this.lift.g.visible = !!this.s && !this.s.world || !G.world.setLift && Math.hypot(pp.x - this.lift.home.x, pp.z - this.lift.home.z) < 170;
  }
  _spinMarks() { const F = this.G.missions?.fx; for (const id in this.marks) { const m = this.marks[id]; if (m.visible) F.animMarker(m, this.G.time.t, this.G.camera.position); } }
  // the mechanic of each place, there while somebody is near. Berta may already be there for the story: then she is the one
  _people() {
    const G = this.G, N = G.npcs, pp = G.player?.vehicle?.position || G.player?.position; if (!N?.spawnPed || !pp || G.world?.space) return;
    for (const id in PLACES) {
      const D = PLACES[id], p = this.spot(id); let c = this.crew[id]; if (!p) continue; const d = Math.hypot(pp.x - p.x, pp.z - p.z), other = D.cast && (G.missions?._contactPed?.(D.cast) || G.missions?.run);
      if (c && (c.removed || !c.alive)) { this.crew[id] = null; this._told['gone' + id] = !c.alive; c = null; } if (c && this.s?.ped === c) continue; if (d > 130) this._told['gone' + id] = false;
      if (c && (d > 95 || other)) { N.remove(c); this.crew[id] = null; } else if (!c && !other && d < 70 && !this._told['gone' + id]) {
        const h = p.heading, a = -2.9, b = p.open ? -0.6 : 1.6, x = p.x + Math.cos(h) * a + Math.sin(h) * b, z = p.z - Math.sin(h) * a + Math.cos(h) * b, L = D.cast ? N.castLook?.(D.cast) : N.castLook?.(D.look[0], D.look[1]); if (!L) continue;
        const q = N.spawnPed(x, z, { name: D.who, look: L, idle: 'armsCrossed', heading: h + 0.5, persistent: true, keep: true, y: p.y > 1.2 ? p.y : undefined }); if (q) { this.crew[id] = q; q.tallerHome = [x, z, h + 0.5]; }
      }
    }
  }

  // ---------------------------------------------------------------------------------------- in and out
  open(v, place = 'garage') {
    const id = typeof place === 'string' ? place : place?.id || 'garage', G = this.G; if (this.s || !v || !PLACES[id] || !this.spot(id) || this.why(v, id)) return false;
    const T = G.tuning, b = T.build(v), own = !!(v.homeCar || v.owned), s = this.s = { v, id, D: PLACES[id], sp: this.spot(id), own, st: 'in', t: 0, black: 0, lift: 0, liftTo: 0, tab: 0, i: 0, items: [], opt: {}, seen: {}, oy: 0, op: 0, oz: 1, oT: 0, job: null, bench: null, pv: new Map(), col0: '#' + v.color.getHexString(), cam: { pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 44 }, voice: 0, part: null, eng: null, base: { engine: b.engine, parts: { ...b.parts } }, dirty: false, L: null, spinV: 0 };
    const key = v.homeCar ? 'casa' : v.owned; const pr = key && this.prev[key]; if (pr && ENGINES[pr[0]]) s.base = { engine: pr[0], parts: Object.fromEntries(Object.keys(b.parts).map((k, i) => [k, +String(pr[1])[i] || 0])) };
    this.active = true; G.state.uiOpen = true; G.input?.unlock?.(); G.input?.clearBuffer?.(); G.input?.keys?.clear?.(); G.hud?.prompt?.(null); G.hud?.help?.('', 1); v.velocity.set(0, 0, 0); this._build(); G.events?.emit?.('workshop:open', { v, place: id }); return true;
  }
  close(now = false) {
    const s = this.s; if (!s) return; if (s.job) this._finish(); if (s.bench) this._benchEnd(true); this._unpaint();
    if (now || s.st === 'in') { this._leave(); return; } if (s.st === 'out') return; s.st = 'out'; s.t = 0; s.el.classList.add('fuera'); this._say('adios');
  }
  // behind the curtain: the car on the lift, Daniel out of it, everybody in place
  _enter() {
    const G = this.G, V = G.vehicles, P = G.player, s = this.s, v = s.v, p = s.sp; for (const o of [...V.list]) if (o !== v && !o.ext && !o.homeCar && !o.owned && !o.playerUsed && !o.persistent && o.driver !== 'player' && Math.hypot(o.position.x - p.x, o.position.z - p.z) < 5) V.remove(o);
    if (P.vehicle) P.exitVehicle(true); V.startEngine(v, false); v.driver = null; v.parked = false; v.locked = false; v.playerUsed = true; let f = 0; s.h = p.heading; s.mx = 1; // never with its tail in the wall
    if (p.open) for (const W = G.world; f < 3.2 && W?.collideCircle; f += 0.2) { const k = f - v.length / 2 - 0.5; if (!W.collideCircle(p.x + Math.sin(p.heading) * k, p.z + Math.cos(p.heading) * k, 0.7)?.hit) break; }
    s.x = p.x + Math.sin(p.heading) * f; s.z = p.z + Math.cos(p.heading) * f;
    // no room behind it to see an engine at the back: that one goes in nose first, and comes out as it should
    if (G.world.collideCircle) for (let k = v.length / 2 + 0.3; k < v.length / 2 + 2; k += 0.3) if (G.world.collideCircle(s.x - Math.sin(p.heading) * k, s.z - Math.cos(p.heading) * k, 0.25)?.hit) { if (v.meta.hood?.end < 0 || v.meta.bay?.rear) { s.h = p.heading + Math.PI; s.mx = -1; } else s.tight = true; break; }
    v.heading = s.h; this._hold();
    v.pitch = v.roll = v.bounce = v.pitchV = v.rollV = v.bounceV = v.airPitch = v.airRoll = v.steer = 0; v.object.rotation.set(0, v.heading, 0, 'YXZ'); v.object.updateMatrixWorld(true); v._baym = null;
    s.max = v.meta.bike ? 0 : p.open ? 1.4 : Math.max(0, Math.min(1.4, (p.id === 'tallerIsla' ? 3.45 : 3.62) - v.height)); s.world = !!G.world.setLift?.(s.id, 0, p.open ? { x: s.x, z: s.z, y: p.y, heading: p.heading } : null); if (s.world && this.lift) this.lift.g.visible = false;
    if (!s.world) { const L = this.lift || (this.lift = makeLift(this.mat)); this.root.add(L.g); if (!L.home) L.home = p; L.g.position.set(s.x, p.y, s.z); L.g.rotation.y = p.heading; L.g.visible = !v.meta.bike || p.open; }
    s.under = this._under(); const M = s.D.cast && G.missions?._contactPed?.(s.D.cast), ped = s.ped = M || this.crew[s.id] || null; if (ped) { s.pedHome = ped.tallerHome || [ped.position.x, ped.position.z, ped.heading]; }
    for (const k in this.marks) this.marks[k].visible = false; this._look(true); this._say(s.own || this._told.robado === v ? 'hola' : 'robado'); if (!s.own) this._told.robado = v; G.time.scale = 1;
  }
  _leave() {
    const G = this.G, V = G.vehicles, P = G.player, s = this.s, v = s.v; this.s = null; this.active = false; document.body.classList.remove('en-taller'); removeEventListener('keydown', s.key, true); removeEventListener('resize', s.size); s.el.remove(); G.state.uiOpen = false; G.input?.clearBuffer?.(); G.input?.keys?.clear?.();
    if (s.crane) { s.crane.geometry.dispose(); s.crane.removeFromParent(); } s.roll?.dispose(); if (s.under) { for (const m of s.under.children) { m.geometry.dispose(); m.material.dispose(); } s.under.removeFromParent(); }
    if (s.x !== undefined) {
      if (this.lift) { this.lift.set(0); const h = this.spot('garage'); if (h) { this.lift.g.position.set(h.x, h.y, h.z); this.lift.g.rotation.y = h.heading; this.lift.home = h; } } if (s.world) G.world.setLift(s.id, 0, s.sp.open ? { x: s.sp.x, z: s.sp.z, y: s.sp.y, heading: s.sp.heading } : null); v.revIn = 0;
      P.setPose?.(null); const B = v._bay; if (B?.leaf) { B.leaf.visible = true; B.leaf.position.fromArray(v.meta.hood.pivot); } if (!v.removed) { s.lift = 0; s.h = s.sp.heading; this._hold(s); v.object.rotation.y = v.heading; if (v.hoodUp) V.toggleHood(v, false); if (v.hood > 0) V._shutHood?.(v); v.sleep = false; v.lastPlayerT = V.t; }
      if (s.ped && !s.ped.removed) { const [x, z, h] = s.pedHome; s.ped.position.x = x; s.ped.position.z = z; s.ped.heading = h; if (s.ped.ai) s.ped.ai.wantH = h; G.npcs.setIdle?.(s.ped, 'armsCrossed'); }
      const ok = P.alive !== false && !v.removed && !v.wrecked && ['playing', 'paused', 'map'].includes(G.state.phase); if (ok) { P.position.set(v.position.x, v.y, v.position.z); if (!G.missions?._board?.(v) && !P.vehicle) P.enterVehicle?.(v); }
      const rig = G.cameraRig; if (rig?.cinematic === s.cine) rig?.clearCinematic?.(); if (rig) rig.bay = null; rig?.snapBehind?.(); G.input?.lock?.();
    }
    if (s.dirty) this._save(s); G.events?.emit?.('workshop:close', { v, place: s.id });
  }
  _save(s = this.s) { const G = this.G, v = s.v; if (v.homeCar || v.owned) G.tuning.own(v, v.homeCar ? 'casa' : v.owned); s.dirty = false; try { if (G.hud?._canSave ? G.hud._canSave() : !(G.police?.wanted > 0)) G.save?.(); } catch (e) { console.error('[workshop save]', e); } }
  // the car does what the lift does: no physics while it is up there
  _hold(s = this.s) { const v = s?.v; if (!v) return; v.velocity.set(0, 0, 0); v.speed = 0; v.yawRate = 0; v.sleep = true; v.idleT = 0; v.airborne = false; v.position.x = s.x; v.position.z = s.z; v.y = v.position.y = s.sp.y + s.lift; v.heading = s.h; v.vy = 0; }
  _under() {
    const s = this.s, v = s.v, q = makeUnder(v, this.G.tuning.build(v), floorOf(this.G.vehicles, v)), g = new THREE.Group(), V = this.G.vehicles; for (const k in q) { const m = new THREE.Mesh(q[k], new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.36, metalness: 0.82, envMap: V.env || null, envMapIntensity: (V._envI ?? 1) * 1.1 })); m.name = k; g.add(m); }
    if (s.under) { for (const m of s.under.children) { m.geometry.dispose(); m.material.dispose(); } s.under.removeFromParent(); } this.root.add(g); g.matrixAutoUpdate = false; return (s.under = g);
  }

  // ---------------------------------------------------------------------------------------- every frame
  update(dt) { if (!this.ready) return; const s = this.s; if (s) this._run(dt); else this._near(dt); }
  _run(dt) {
    const G = this.G, P = G.player, s = this.s, v = s.v, V = G.vehicles; s.t += dt; if (P) P.invuln = Math.max(P.invuln || 0, 0.5); G.state.uiOpen = true;
    if (P?.alive === false || v.removed || v.exploded || G.world?.space) { this.close(true); return; }
    if (s.st === 'in') { v.velocity.set(0, 0, 0); v.speed = 0; s.black = Math.min(1, s.t / 0.28); s.telon.style.opacity = s.black; if (s.t > 0.34) { s.st = 'on'; s.t = 0; this._enter(); this._tab(0, true); s.el.classList.remove('fuera'); } return; }
    if (s.st === 'out') { s.black = clamp((s.t - 0.15) / 0.3, 0, 1); s.telon.style.opacity = s.black; if (s.t > 0.55) { const h = this.G.hud?.workshopHost?.(); this._leave(); this._after(h); return; } } else if (s.black > 0) { s.black = Math.max(0, s.black - dt / 0.45); s.telon.style.opacity = s.black; }
    if (G.police?.wanted > 0 && s.st === 'on') { this.close(); return; }
    this._pad(dt);
    // lift
    const to = Math.min(s.liftTo, s.max), d = to - s.lift, mv = Math.abs(d) > 0.002; if (mv !== !!s.moving) { s.moving = mv; G.events?.emit?.('workshop:lift', { v, moving: mv, on: d >= 0, secs: Math.abs(d) / 0.5 + 0.5, place: s.id }); } if (mv) s.lift += clamp(d * 2.6, -0.55, 0.55) * dt + Math.sign(d) * Math.min(Math.abs(d), 0.02 * dt); else s.lift = to;
    this._hold(); if (s.world) G.world.setLift(s.id, clamp(s.lift / 1.7, 0, 1)); else if (this.lift && !v.meta.bike) this.lift.set(s.lift > 0.01 ? s.lift + Math.min(0.2, s.lift * 2) * 0.72 : 0);
    if (s.job) this._work(dt); if (s.bench) this._benchRun(dt);
    // engine built by vehicles.js as the bonnet opens; the workshop makes sure it looks as tuned as it is
    const e = V.engineOf(v); if (e !== s.eng) { s.eng = e; if (e) { this._stage(); s.eng = V.engineOf(v); } } const pulse = 0.72 + 0.28 * Math.sin(s.t * 3.4), hot = s.job ? 1.5 : pulse;
    if (s.eng) highlightPart(s.eng, s.st === 'on' && !s.bench && !s.swap ? s.part : null, s.flash > 0 ? 0x7fe0a8 : 0xffb347, s.flash > 0 ? s.flash * 2.4 : hot); if (s.flash > 0) s.flash -= dt;
    const U = s.under; if (U) { U.visible = s.lift > 0.05; if (U.visible) { U.matrix.copy(v.object.matrixWorld); U.matrixWorldNeedsUpdate = true; for (const m of U.children) { const on = m.name === s.part; m.material.emissive.set(on ? (s.flash > 0 ? 0x1f8a55 : 0xb8721c) : 0x8b949a); m.material.emissiveIntensity = on ? 0.1 + (s.part === 'exhaust' ? 0.2 : 0.3) * hot : s.shot === 'axle' ? 0.3 : 0.13; } } }
    if (s.idle > 0 && !s.bench && (s.idle -= dt) <= 0) V.startEngine(v, false);
    if (Math.abs(s.spinV) > 0.01) { v.spin += s.spinV * dt; s.roll?.spin(s.spinV * dt); }
    // people stay where the scene wants them, whatever pushes them
    if (s.me) { P.position.set(s.me.x, s.sp.y, s.me.z); P.velocity.set(0, 0, 0); P.heading = s.me.h; P.object.rotation.y = s.me.h; P.supportY = s.sp.y; P.grounded = true; } const q = s.ped; if (q && !q.removed && s.pm) { q.position.x = s.pm.x; q.position.z = s.pm.z; }
    if (s.vozT > 0 && (s.vozT -= dt) <= 0) s.voz.style.opacity = 0; this._camera(dt);
  }
  // the picture opens again after the curtain, once the panel is gone
  _after(host) { const d = document.createElement('div'); d.className = 'tl-telon'; d.style.cssText = 'position:absolute;inset:0;background:#070d10;opacity:1;transition:opacity .45s;pointer-events:none'; const o = document.getElementById('hud') || host || document.body; d.style.zIndex = 9; o.appendChild(d); void d.offsetWidth; requestAnimationFrame(() => { d.style.opacity = 0; }); setTimeout(() => d.remove(), 620); }
  _stage() {
    const G = this.G, V = G.vehicles, v = this.s.v, B = v._bay, e = B?.engine, want = G.tuning.stage(v), T = v.build; if (!e || (e.userData.stage | 0) === want || !V._engineOut) return;
    try { const b = v.meta.bay, o = V._engineOpts?.(v, T) || { dirt: clamp(T.dirt * 0.5 + (T.wear.oil || 0) * 0.5, 0, 1), color: '#' + v.color.getHexString(), env: V.env, envK: V._envI ?? 1, bay: b, detail: V.low ? 'bajo' : 'alto' }; o.stage = want; const g = buildEngine(T.engine, o); V._engineOut(B); g.position.fromArray(b.pos); g.scale.setScalar(b.scale || 1); B.root.add(g); B.engine = g; } catch (x) { console.error('[workshop engine]', x); }
  }

  // ---------------------------------------------------------------------------------------- camera, Daniel, mechanic
  _loc(x, y, z, o) { const s = this.s, S = Math.sin(s.h), C = Math.cos(s.h); return o.set(s.x + x * C + z * S, s.sp.y + y, s.z - x * S + z * C); }
  _partPos(name, o) { const e = this.G.vehicles.engineOf(this.s.v), L = e?.userData?.parts, m = L && (L[name] || L[{ turbo: 'exhaust', filter: 'injection', injection: 'plugs', camshaft: 'plugs' }[name]] || L.block); if (!m?.userData.at) return null; o.copy(m.userData.at); if (name === 'turbo' && L.turbo) { const g = m.geometry, b = g.boundingBox || (g.computeBoundingBox(), g.boundingBox); if (b.max.x - b.min.x > 0.45 && !this.s.v.meta.bay.rotY) o.x = b.max.x - 0.09; } // one on each side: look at the near one
    return o.multiplyScalar(e.scale.x).add(e.position).applyMatrix4(this.s.v._baym || this.s.v.object.matrixWorld); }
  /** Goes to look at the thing in hand: camera, height of the lift, bonnet, and what Daniel does. */
  _look(snap = false) {
    const s = this.s, v = s.v, G = this.G, M = v.meta, it = s.items[s.i], [shot, part] = (s.bench ? ['bay'] : LOOK_AT[it?.look || 'all']) || ['bay'], hood = G.vehicles.canHood(v), flap = !!M.hood?.flap || M.hood?.max > 1.4; let k = shot; if (!hood && (k === 'bay' || k === 'part') && !M.bike) k = 'whole'; if (k === 'under' && (s.max < 0.25 || s.tight && part2(part))) k = 'side'; if (k === 'axle' && s.max < 0.25) k = 'wheel'; if (k === 'part' && !G.vehicles.engineOf(v)?.userData?.parts?.[part] && s.eng) k = 'bay'; if (M.bike) k = k === 'whole' || k === 'side' || k === 'wheel' ? k : 'bike';
    s.shot = k; s.part = part || null; s.liftTo = k === 'under' ? 1.05 : k === 'axle' ? 0.95 : k === 'wheel' ? clamp(1.02 - (M.wheels[0]?.r || 0.33), 0, 0.75) : 0; const up = k === 'bay' || k === 'part'; if (hood && !!v.hoodUp !== up && !s.swap) G.vehicles.toggleHood(v, up);
    const W2 = v.width / 2, L2 = v.length / 2, end = M.hood?.end || 1, bz = M.bay?.pos?.[2] ?? L2 * 0.6, zf = Math.max(...M.wheels.map((w) => w.z)), H = s.h; let x = -(W2 + 0.36), z = bz, h = H + Math.PI / 2, pose = s.job ? 'spanner' : 'engine';
    if (up && flap) { x = -W2 * 0.62; z = end * (L2 + 0.6); h = H + (end > 0 ? Math.PI : 0) + 0.25 * end; pose = 'crouch'; } else if (k === 'under') { const bk = part2(s.part) || bz < 0; x = -W2 * 0.35; z = bk ? 0.2 : -0.9; h = H + (bk ? Math.PI : 0); pose = 'under'; } else if (k === 'wheel' || k === 'axle') { x = W2 + 0.52; z = zf - 0.5; h = H - Math.PI / 2 + 0.3; pose = 'spanner'; } else if (k === 'whole' || k === 'side') { x = -(W2 + 0.75); z = L2 * 0.62; h = H + Math.PI / 2 + 0.5; pose = 'cup'; } else if (k === 'bike') { x = -0.78; z = 0; pose = 'crouch'; } else if (s.bench) { x = -(W2 + 0.85); z = bz - 0.2; pose = 'cup'; }
    const m = s.me || (s.me = {}), q = this._loc(x * s.mx, 0, z, _v); m.x = q.x; m.z = q.z; m.h = s.h + (h - s.h) * s.mx; const P = G.player; if (P.pose?.id !== pose) P.setPose?.(pose, { hold: true });
    const n = s.ped; if (n && !n.removed) { const a = s.pm || (s.pm = {}); this._loc(-(W2 + 1.35) * s.mx, 0, up && end < 0 ? Math.max(-L2 + 0.4, bz + 1.2) : Math.min(L2 - 0.2, bz - 1.15), q); a.x = q.x; a.z = q.z; n.position.x = a.x; n.position.z = a.z; this._loc(0, 0, bz, q); G.npcs.faceTo?.(n, q.x, q.z); if (snap) G.npcs.setIdle?.(n, 'armsCrossed'); }
    s.oT = 0; if (snap) this._camera(0, true);
  }
  _lx(x, y, z, o) { return this._loc(x * this.s.mx, y, z, o); }
  _camera(dt, snap = false) {
    const s = this.s, v = s.v, G = this.G, c = s.cam, M = v.meta, W2 = v.width / 2, L2 = v.length / 2, zf = Math.max(...M.wheels.map((w) => w.z)), hub = s.lift + (M.wheels[0]?.r || 0.33), far = Math.max(0, L2 - 2.4); let k = s.shot, f = 44; const p = c.pos, l = c.look;
    if (s.bench) { const b = s.bench, zr = v._pow?.drive === 'FWD' ? zf : Math.min(...M.wheels.map((w) => w.z)); if (b.t > 2.4 && b.t < 5.4) k = 'rodillos'; else if (k !== 'bike') k = 'bay'; if (k === 'rodillos') { this._lx(W2 + 1.7, 0.85, zr + (zr < 0 ? -1.7 : 1.7), p); // from the side away from the posts of the lift
      this._lx(W2 * 0.7, 0.16, zr, l); f = 40; } }
    if (k === 'bay' || k === 'part') { const h = G.vehicles.hoodCam(v); if (h) { p.copy(h.position); l.copy(h.look); } else { this._lx(1.6, 1.7, L2 + 1, p); this._lx(0, 0.7, L2 - 0.8, l); } if (s.swap) { p.sub(l).multiplyScalar(1.5).add(l); p.y += 0.12; l.y += 0.34; } else if (k === 'part' && this._partPos(s.part, _v)) { l.lerp(_v, 0.92); p.lerp(_v, 0.4); f = 38; if (LOW_DOWN.has(s.part) && !M.bay?.rear && M.hood.box && M.hood.box.max.z - M.hood.box.min.z > 0.55) { _w.copy(p).sub(l); const r = _w.length() * 1.12, q = Math.hypot(_w.x, _w.z) || 1; p.set(l.x + _w.x / q * r * 0.36, l.y + r * 0.933, l.z + _w.z / q * r * 0.36); f = 42; } } }
    else if (k === 'under') { const ez = M.bay?.pos?.[2] ?? zf, e = part2(s.part) ? -1 : ez < 0 ? -1 : 1, d = part2(s.part) ? L2 + 1.35 : L2 + 1.15; this._lx(W2 * 0.62, 0.3, e * d, p); this._lx(0, s.lift + 0.24, part2(s.part) ? -L2 * 0.42 : Math.abs(M.bay?.rotY || 0) > 1 && Math.abs(M.bay.rotY) < 2 ? ez * 0.8 : ez - Math.sign(ez) * 0.75, l); f = 50; } else if (k === 'wheel') { this._lx(W2 + 1.5, hub + 0.28, zf + 1.45, p); this._lx(W2 - 0.1, hub - 0.02, zf, l); f = 40; } else if (k === 'axle') { this._lx(W2 * 0.1, 0.38, L2 + 0.75, p); this._lx(W2 * 0.55, hub + 0.12, zf, l); f = 42; }
    else if (k === 'whole') { this._lx(W2 + 2.5 - Math.min(0.9, far * 0.5), 1.8 + far * 0.2, (L2 + 2.7 + far) * s.mx, p); this._lx(0, 0.55 + v.height * 0.1, 0.35 * s.mx, l); f = 45 + Math.min(8, far * 5); } else if (k === 'side') { this._lx(W2 + 3.1 - Math.min(1.4, far * 0.7), 1.25 + far * 0.2, (L2 + 1.5 + far) * s.mx, p); this._lx(0, 0.5 + v.height * 0.1, 0.25 * s.mx, l); f = 45 + Math.min(8, far * 5); } else if (k === 'bike') { this._lx(1.55, 0.95, 0.75, p); this._lx(0, 0.5, 0, l); f = 36; }
    // the hand of the player turns around the thing; let go and it comes back by itself
    s.oT += dt; if (s.oT > 5 && !s.drag) { s.oy = damp(s.oy, 0, 0.8, dt); s.op = damp(s.op, 0, 0.8, dt); s.oz = damp(s.oz, 1, 0.8, dt); } const a = s.oy + 0.05 * Math.sin(s.t * 0.23), S = Math.sin(a), C = Math.cos(a); _v.copy(p).sub(l); const r = _v.length() * s.oz, x = _v.x * C + _v.z * S, z = -_v.x * S + _v.z * C, el = clamp(Math.asin(_v.y / _v.length()) + s.op, -0.7, 1.35), hr = Math.hypot(x, z) || 1; p.set(l.x + x / hr * Math.cos(el) * r, Math.max(s.sp.y + 0.16, l.y + Math.sin(el) * r), l.z + z / hr * Math.cos(el) * r);
    if (s.bench?.shake) { const q = s.bench.shake * 0.006; p.x += Math.sin(s.t * 71) * q; p.y += Math.sin(s.t * 83) * q; }
    // the subject goes to the middle of what the panel leaves free
    const F = s.L || (s.L = this._lens()), R = G.camera.aspect || 1.7; if (R < 1) f = Math.min(66, f * 1.28); const th = Math.tan(f * Math.PI / 360), d = p.distanceTo(l); _v.copy(l).sub(p).normalize(); _w.set(-_v.z, 0, _v.x).normalize(); _s.crossVectors(_w, _v); l.addScaledVector(_w, -F.x * th * R * d).addScaledVector(_s, -F.y * th * d); c.fov = f;
    const rig = G.cameraRig; if (!rig) return; if (snap || !rig.cinematic || rig.cinematic !== s.cine) { rig.setCinematic(p, l, f, snap || !s.cine); s.cine = rig.cinematic; if (snap) rig.fov = f; } else { s.cine.position.copy(p); s.cine.lookAt.copy(l); s.cine.fov = f; }
  }
  _lens() { const s = this.s, w = innerWidth, h = innerHeight, F = s.tabId === 'banco' ? s.banco : s.ficha, port = s.panel.offsetWidth > w * 0.9; s.el.style.setProperty('--fh', F.offsetHeight + 'px'); const x0 = port ? 0 : Math.min(w * 0.6, s.panel.offsetWidth - 14), y1 = F.offsetTop, y0 = port ? 60 : 0; return { x: (x0 + w) / w - 1, y: 1 - (y0 + Math.max(y1, y0 + 80)) / h }; }

  // ---------------------------------------------------------------------------------------- the panel
  _build() {
    const G = this.G, s = this.s, d = document; if (!d.getElementById('sr-taller-css')) { const c = d.createElement('style'); c.id = 'sr-taller-css'; c.textContent = CSS; d.head.append(c); }
    const host = G.hud?.workshopHost?.() || (() => { const e = d.createElement('div'); e.id = 'sr-taller'; e.style.cssText = 'position:fixed;inset:0;z-index:8'; d.body.append(e); return e; })(), el = s.el = d.createElement('div'), $ = (q) => el.querySelector(q), let3 = (t) => G.hud?.lettering?.(t) || esc(t); el.className = 'tl fuera';
    el.innerHTML = `<div class="tl-vista"></div><div class="tl-din"></div><div class="tl-voz"></div><div class="tl-ficha">${FIG.map(([k, n, u]) => `<div class="tl-fig" data-f="${k}"><div class="t"><span>${n}</span><span class="d"></span></div><div class="v"><span></span><small>${u}</small></div><div class="b"><i></i><u></u></div></div>`).join('')}</div><div class="tl-banco solo"><canvas></canvas></div>
<div class="tl-panel" role="dialog" aria-label="${esc(s.sp.name)}"><div class="tl-cab"><div class="no">${let3(s.D.name)}</div><p>${esc(s.D.tag)}</p><p class="co"></p></div><div class="tl-rail" role="tablist">${TABS.map((t, i) => `<button data-t="${i}" role="tab" title="${t.name}" aria-label="${t.name}">${t.icon}<span>${TAB_SHORT[t.id] || t.name}</span></button>`).join('')}</div><div class="tl-lista"></div><div class="tl-pie"></div><div class="tl-obra"><i></i></div></div><div class="tl-telon"></div>`;
    Object.assign(s, { let3, panel: $('.tl-panel'), lista: $('.tl-lista'), rail: $('.tl-rail'), ficha: $('.tl-ficha'), banco: $('.tl-banco'), cv: $('canvas'), din: $('.tl-din'), voz: $('.tl-voz'), telon: $('.tl-telon'), pie: $('.tl-pie'), co: $('.co'), obra: $('.tl-obra i') }); s.telon.style.opacity = 0; s.voz.style.opacity = 0; host.append(el); d.body.classList.add('en-taller');
    s.rail.addEventListener('click', (e) => { const b = e.target.closest('[data-t]'); if (b) this._tab(+b.dataset.t); });
    s.lista.addEventListener('click', (e) => { const row = e.target.closest('[data-i]'); if (!row || s.job || s.bench) return; const i = +row.dataset.i, o = e.target.closest('[data-o]'), ya = e.target.closest('.tl-ya'); if (i !== s.i) this._sel(i, o ? +o.dataset.o : undefined); else if (o) this._opt(+o.dataset.o); if (ya) this._buy(); });
    s.pie.addEventListener('click', (e) => { if (e.target.closest('.tl-sal')) this._back(); });
    const vis = $('.tl-vista'); vis.addEventListener('pointerdown', (e) => { s.drag = { id: e.pointerId, x: e.clientX, y: e.clientY }; try { vis.setPointerCapture(e.pointerId); } catch (x) { /* old browsers */ } }); vis.addEventListener('pointermove', (e) => { const D = s.drag; if (!D || D.id !== e.pointerId) return; s.oy = clamp(s.oy - (e.clientX - D.x) * 0.006, -1.5, 1.5); s.op = clamp(s.op + (e.clientY - D.y) * 0.005, -0.7, 0.9); D.x = e.clientX; D.y = e.clientY; s.oT = 0; }); const up = () => { s.drag = null; }; vis.addEventListener('pointerup', up); vis.addEventListener('pointercancel', up);
    vis.addEventListener('wheel', (e) => { s.oz = clamp(s.oz * (e.deltaY > 0 ? 1.1 : 0.91), 0.55, 1.5); s.oT = 0; }, { passive: true });
    const K = { ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', KeyQ: 'prev', KeyE: 'next', PageUp: 'prev', PageDown: 'next', Enter: 'ok', NumpadEnter: 'ok', Space: 'ok', KeyG: 'ok', Escape: 'back', Backspace: 'back' };
    s.key = (e) => { if (G.state.phase !== 'playing' || e.ctrlKey || e.metaKey || e.altKey || /^F\d/.test(e.code)) return; e.stopImmediatePropagation(); e.preventDefault(); if (s.st !== 'on' && e.code !== 'Escape') return; const k = e.code === 'Tab' ? (e.shiftKey ? 'prev' : 'next') : K[e.code]; if (!k || e.repeat && (k === 'ok' || k === 'back')) return; this._do(k); }; addEventListener('keydown', s.key, true);
    s.size = () => { s.L = null; this._draw(); }; addEventListener('resize', s.size); this._money(); this._keys();
  }
  _do(k) {
    const s = this.s; if (!s) return; if (k === 'back') { this._back(); return; } if (s.bench) { if (k === 'ok') this._benchEnd(false); return; } if (s.job) { if (k === 'ok' && s.job.t > 0.3) this._finish(); return; }
    if (k === 'prev' || k === 'next') { this._tab((s.tab + (k === 'next' ? 1 : TABS.length - 1)) % TABS.length); return; } if (k === 'up' || k === 'down') { const n = s.items.length; if (n) this._sel((s.i + (k === 'down' ? 1 : n - 1)) % n); return; }
    const it = s.items[s.i]; if (k === 'ok') { this._buy(); return; } const n = it?.opts || 0; if (!n) { this._tab((s.tab + (k === 'right' ? 1 : TABS.length - 1)) % TABS.length); return; } this._opt(clamp(this._o(it) + (k === 'right' ? 1 : -1), 0, n - 1));
  }
  _back() { const s = this.s; if (!s) return; if (s.bench) this._benchEnd(true); else this.close(); }
  _pad(dt) { const I = this.G.input, s = this.s, p = I?.padRaw; if (!p || s.pf === I._frame || s.st !== 'on') return; s.pf = I._frame; if (I.nav) this._do(I.nav); const B = I.padMenu; if (B?.size && this.s) { if (B.has(0)) this._do('ok'); else if (B.has(1)) this._do('back'); else if (B.has(4)) this._do('prev'); else if (B.has(5)) this._do('next'); } const x = p.axes?.[2] || 0, y = p.axes?.[3] || 0; if (Math.hypot(x, y) > 0.2) { s.oy = clamp(s.oy - x * 1.6 * dt, -1.5, 1.5); s.op = clamp(s.op + y * 1.1 * dt, -0.7, 0.9); s.oT = 0; } if (s.dev !== I.device) this._keys(); }
  _keys() { const s = this.s, d = s.dev = this.G.input?.device || 'kb', k = (a, t) => `<span>${a.map((q) => `<kbd>${q}</kbd>`).join('')}${t}</span>`; s.pie.innerHTML = (d === 'touch' ? '' : d === 'pad' ? k(['LB', 'RB'], 'sección') + k(['✚'], 'elegir') + k(['A'], 'montar') + k(['R'], 'girar la vista') : k(['Q', 'E'], 'sección') + k(['↑', '↓'], 'pieza') + k(['←', '→'], 'nivel') + k(['Intro'], 'montar')) + `<button class="tl-sal">${d === 'touch' ? 'Salir del taller' : 'Salir'} ${d === 'kb' ? '<kbd>Esc</kbd>' : d === 'pad' ? '<kbd>B</kbd>' : ''}</button>`; }
  _money() { const s = this.s, m = this.G.state.money | 0; if (s.money === m) return; s.money = m; s.din.innerHTML = s.let3(formatMoney(m)); }
  _say(k) { const s = this.s, L = s.D.say[k]; if (!L) return; let t = pick(L); if (L.length > 1 && t === s.last) t = L[(L.indexOf(t) + 1) % L.length]; s.last = t; s.voz.innerHTML = `<span><b>${esc(s.D.who)}</b>${esc(t)}</span>`; s.voz.style.opacity = 1; s.vozT = 2.6 + t.length * 0.055; }

  // ---------------------------------------------------------------------------------------- what is for sale
  _n(k) { return this.G.tuning.build(this.s.v).parts[k] || 0; }
  _k(tab) { const s = this.s; return s.D.k(tab, s.v, this.G.tuning.stats(s.v)); }
  _max(slot) { return s_max(this.s.D, slot); }
  _items(id) {
    const s = this.s, T = this.G.tuning, v = s.v, L = [], E = T.stats(v).fuel === 'electrico', tab = TABS.find((t) => t.id === id);
    if (id === 'motor') { if (s.D.engines) for (const e of T.engines(v)) L.push({ k: 'engine', id: e.id, e, look: 'engine', change: { engine: e.id } }); else L.push({ k: 'nota', text: 'Aquí no se cambian motores enteros. Taller Quintana, Salmuera y el de la isla sí lo hacen.', look: 'engine' }); }
    for (const q of tab?.slots || []) if (T.fits(v, q)) L.push({ k: 'slot', id: q, P: T.parts().find((p) => p.id === q), opts: 4, look: q });
    if (id === 'mant') { L.push({ k: 'service', id: 'all', look: 'all', change: { service: 'all' } }); for (const w of WEAR) if (!(E && /oil|plugs|filter|belt/.test(w))) L.push({ k: 'service', id: w, S: T.services().find((q) => q.id === w), look: w, change: { service: w } }); L.push({ k: 'body', look: 'body' }, { k: 'wash', look: 'wash' }); }
    if (id === 'pintura') { const C = s.D.paint || COLORS.map((_, i) => i); L.push({ k: 'paint', C, opts: C.length, look: 'paint' }, { k: 'wash', look: 'paint' }); }
    if (id === 'banco') L.push({ k: 'bench', look: 'bench' }); if (!L.length) L.push({ k: 'nota', text: { escape: 'Un motor eléctrico no echa humo. Ni conversación.', admision: 'No respira: es eléctrico. Lo que gana, lo gana en la centralita.', transmision: 'Una sola marcha y ninguna palanca. Aquí no hay nada que tocar.', peso: 'No queda nada que quitar.' }[id] || 'Aquí no hay nada que hacerle.', look: 'all' }); return L;
  }
  _o(it) { const s = this.s, key = it.k + (it.id || ''); if (s.opt[key] === undefined) s.opt[key] = it.k === 'slot' ? Math.min(3, this._n(it.id) + (this._n(it.id) < this._max(it.id) ? 1 : 0)) : it.k === 'paint' ? Math.max(0, it.C.findIndex((c) => COLORS[c][1] === s.col0)) : 0; return s.opt[key]; }
  _change(it) { return it?.k === 'slot' ? { slot: it.id, level: this._o(it) } : it?.change || null; }
  /** { price, no: text when it cannot be done, label } of what the button would do now. */
  _deal(it) {
    const s = this.s, T = this.G.tuning, v = s.v, r = (n) => Math.max(5, Math.round(n / 5) * 5), b = T.build(v), tab = TABS[s.tab].id, k = this._k(tab); let price = 0, label = '', no = '';
    if (it.k === 'slot') { const l = this._o(it), n = this._n(it.id); if (l === n) no = 'Ya está montado'; else if (l > this._max(it.id)) no = l > 2 && s.D.used ? 'De ese nivel no llega usado' : 'Eso aquí no lo hacen'; price = r(T.price(v, it.id, l) * (l < n ? 1 : k)); label = l > n ? 'Montar' : l ? 'Volver a este' : 'Volver a serie'; }
    else if (it.k === 'engine') { if (it.id === b.engine) no = 'Es el que lleva'; price = Math.max(300, r((T.enginePrice(it.id) - T.enginePrice(b.engine) * 0.3) * k)); label = 'Cambiar motor'; }
    else if (it.k === 'service') { const all = it.id === 'all', w = all ? Math.max(...WEAR.map((q) => b.wear[q])) : b.wear[it.id]; if (w < 0.05 || all && !T.servicePrice(v)) no = 'Está como nuevo'; price = r(T.servicePrice(v, it.id) * k); label = all ? 'Revisión completa' : 'Cambiar'; }
    else if (it.k === 'body') { const d = 1000 - (v.health ?? 1000); if (d < 8 && !(v.eng < 100) && !v.dents && !v.flat && !v.glassBroken) no = 'Sin un golpe'; price = r((60 + d * 0.9 + (100 - (v.eng ?? 100)) * 7) * T._dear(v) * (k > 1 ? 1 : k)); label = 'Reparar'; } else if (it.k === 'wash') { if (b.dirt < 0.06) no = 'Limpio'; price = 15; label = 'Lavar'; }
    else if (it.k === 'paint') { const c = COLORS[it.C[this._o(it)]][1]; if (c === s.col0) no = 'Es el que lleva'; price = r(320 * T._dear(v) * k); label = 'Pintar'; } else if (it.k === 'bench') { label = 'Subirlo al banco'; if (v.dry) no = 'Sin gasolina no hay banco'; } else no = '-';
    const m = this.G.state.money; return { price, label, no, short: !no && price > m ? price - m : 0 };
  }
  _tab(i, first = false) {
    const s = this.s; if (!s || s.job || s.bench) return; this._unpaint(); s.tab = i; const id = s.tabId = TABS[i].id; s.items = this._items(id); s.i = 0;
    if (id === 'motor') s.i = Math.max(0, s.items.findIndex((q) => q.id === this.G.tuning.build(s.v).engine)); for (const b of s.rail.children) { const on = +b.dataset.t === i; b.classList.toggle('on', on); if (on) b.scrollIntoView?.({ block: 'nearest', inline: 'center' }); }
    s.ficha.classList.toggle('solo', id === 'banco'); s.banco.classList.toggle('solo', id !== 'banco'); s.L = null; if (!first) { this._ui('tick'); if (!s.seen[id]) { s.seen[id] = 1; this._say(id); } } this._list(true); this._figs(); this._look(); if (id === 'banco') this._draw();
  }
  _sel(i, o) { const s = this.s; if (s.job || s.bench) return; this._unpaint(); s.i = i; const it = s.items[i]; if (o !== undefined && it.opts) s.opt[it.k + (it.id || '')] = o; this._ui('tick'); this._list(); this._figs(); this._look(); this._tryPaint(); if (it.k === 'engine') { const V = this.G.vehicles; try { EN.prepareEngine?.(it.id, { ...(V._engineOpts?.(s.v, this.G.tuning.build(s.v)) || {}), stage: this.G.tuning.stage(s.v) }); } catch (e) { /* it is built when it goes in */ } } }
  _opt(o) { const s = this.s, it = s.items[s.i]; if (!it?.opts || s.job) return; const key = it.k + (it.id || ''); if (s.opt[key] === o) return; s.opt[key] = o; this._ui('tick'); this._list(); this._figs(); this._tryPaint(); }
  _ui(n) { this.G.audio?.play?.(n, { volume: 0.35 }); }
  _tryPaint() { const s = this.s, it = s.items[s.i]; if (it?.k === 'paint') s.v.color.set(COLORS[it.C[this._o(it)]][1]); }
  _unpaint() { const s = this.s; if (s && s.col0 && !s.job) s.v.color.set(s.col0); }

  _list(top = false) {
    const s = this.s, G = this.G, T = G.tuning, v = s.v, b = T.build(v), st = T.stats(v), tab = TABS[s.tab], cheap = tab.id === 'banco' ? 0 : s.D.good ? s.D.good(v, st) : s.D.cheap[tab.id], sc = s.lista.scrollTop; let h = `<h3>${tab.name}${cheap ? `<em>${s.D.used && tab.id !== 'mant' ? 'segunda mano' : 'aquí, más barato'}</em>` : ''}</h3>`;
    s.co.textContent = `${v.name || v.model || 'Coche'} · ${st.name} · ${mil(b.km)} km`; if (!s.own && (!s.seen.aviso || s.seen.aviso === s.tabId)) { s.seen.aviso = s.tabId; h += '<div class="tl-aviso">Este coche no es tuyo. Lo que le montes corre igual, pero no se guarda con la partida.</div>'; }
    const buy = (it) => { const d = this._deal(it); if (d.no === '-') return ''; return `<button class="tl-ya${d.no || d.short ? ' no' : ''}"><span>${d.no || d.label}</span>${d.no ? '' : `<em>${d.short ? `Te faltan ${formatMoney(d.short)}` : d.price ? formatMoney(d.price) : 'Gratis'}</em>`}</button>`; };
    let sec = '';
    s.items.forEach((it, i) => {
      const on = i === s.i; let c = '';
      if (it.k === 'engine') {
        const now = it.id === b.engine; c = `<div class="tl-mot">${cylinders(it.e)}<div class="n"><div class="nn"><b>${esc(it.e.name)}</b><div class="cv">${it.e.cv}<small>CV</small></div></div><small>${engineLine(it.e)}</small></div></div>`;
        if (on) c += `<p style="margin-top:9px">${ENGINE_TEXT[it.id] || ''}</p><p class="g">${it.e.nm} Nm · ${it.e.mass} kg${s.D.used && !now ? ' · de desguace, con su desgaste' : now ? ' · montado' : ' · se quedan el tuyo a cuenta'}</p>${buy(it)}`; else if (now) c += '<p class="g" style="margin:5px 0 0">Montado</p>';
      } else if (it.k === 'slot') {
        if (s.items[0].k !== 'slot' && !sec) { sec = 1; h += '<h4>Dentro del motor</h4>'; } const n = this._n(it.id), l = this._o(it), X1 = it.P.levels, q = l ? X1[l - 1] : null, pips = [1, 2, 3].map((k) => `<i class="${k <= n ? 'si' : on && k <= l ? 'ver' : ''}"></i>`).join('');
        c = `<div class="h"><b>${it.P.name}</b><span>${n ? esc(X1[n - 1].name) : 'De serie'}</span><div class="tl-pips">${pips}</div></div>`;
        if (on) c += `<div class="tl-ops">${[0, 1, 2, 3].map((k) => `<button data-o="${k}" class="${k === l ? 'on' : ''}${k === n ? ' puesto' : ''}${k > this._max(it.id) && k !== n ? ' no' : ''}">${k ? esc(X1[k - 1].name) : 'De serie'}</button>`).join('')}</div>${q ? `<p>${q.tech || q.desc}</p><p class="g">${q.gain}${s.D.used && l > n ? ' · usado' : ''}</p><p class="q">${q.desc}</p>` : `<p>${it.P.desc}</p><p class="g">Como salió de fábrica</p>`}${buy(it)}`;
      } else if (it.k === 'service') {
        const all = it.id === 'all', w = all ? WEAR.reduce((a, k) => a + b.wear[k], 0) / WEAR.length : b.wear[it.id], left = Math.round((1 - w) * 100), col = w > 0.7 ? RED : w > 0.4 ? BRASS : '#7fe0a8';
        c = `<div class="h"><b>${all ? 'Revisión completa' : it.S.name}</b><span>${all ? 'estado ' : ''}${left} %</span></div><div class="tl-des"><i style="width:${left}%;background:${col}"></i></div>`; if (on) c += `<p style="margin-top:7px">${all ? 'Aceite, bujías, filtro, correa, batería, neumáticos, pastillas y refrigerante. Todo de una vez, y con un 15 % menos.' : WEAR_TEXT[it.id]}</p>${buy(it)}`;
      } else if (it.k === 'body') { const w = Math.round(clamp((v.health ?? 1000) / 10, 0, 100)); c = `<div class="h"><b>Chapa y cristales</b><span>${w} %</span></div><div class="tl-des"><i style="width:${w}%;background:${w < 35 ? RED : w < 75 ? BRASS : '#7fe0a8'}"></i></div>`; if (on) c += `<p style="margin-top:7px">Golpes, faros, lunas y dirección torcida. Sale como entró la primera vez.</p>${buy(it)}`; }
      else if (it.k === 'wash') { const w = Math.round((1 - b.dirt) * 100); c = `<div class="h"><b>Lavado y desengrasado</b><span>${w} %</span></div><div class="tl-des"><i style="width:${w}%;background:#7db7d6"></i></div>`; if (on) c += `<p style="margin-top:7px">Un motor limpio enseña por dónde pierde.</p>${buy(it)}`; }
      else if (it.k === 'paint') { const o = this._o(it); c = `<div class="h"><b>Color de la carrocería</b><span>${COLORS[it.C[o]][0]}</span></div>`; c += `<div class="tl-col">${it.C.map((k, j) => `<button data-o="${j}" aria-label="${COLORS[k][0]}" title="${COLORS[k][0]}" style="background:${COLORS[k][1]}" class="${on && j === o ? 'on' : ''}${COLORS[k][1] === s.col0 ? ' puesto' : ''}"></button>`).join('')}</div>`; if (on) c += `<p>Dos manos de color y una de barniz. Quien buscaba un coche de otro color, que siga buscando.</p>${buy(it)}`; }
      else if (it.k === 'bench') { const B = T.preview(v, s.base), d = st.cv - B.cv, e = st.nm - B.nm, f = (n) => (n > 0 ? '+' : n < 0 ? '−' : '±') + Math.abs(n); c = `<div class="h"><b>${st.name}</b><span>${st.cyl ? `${st.cyl} ${LAYOUT[st.layout[0]]}, ${mil(st.cc)} cc` : 'eléctrico'}</span></div><p style="margin-top:9px">Las ruedas motrices giran sobre los rodillos y el motor sube de ralentí al corte a fondo. Lo que sale es lo que hay.</p><p class="g">${d || e ? `Desde la última medida: ${f(d)} CV y ${f(e)} Nm` : 'Está como en la última medida'}</p>${buy(it)}`; }
      else c = `<p style="margin:0">${it.text}</p>`; h += `<div class="tl-it${on ? ' sel' : ''}" data-i="${i}">${c}</div>`;
    });
    s.lista.innerHTML = h; s.lista.scrollTop = top ? 0 : sc; const cur = s.lista.querySelector('.tl-it.sel'); if (cur) { const a = cur.offsetTop - s.lista.offsetTop, z = a + cur.offsetHeight, H = s.lista.clientHeight; if (z > s.lista.scrollTop + H - 8) s.lista.scrollTop = z - H + 14; if (a < s.lista.scrollTop + 4) s.lista.scrollTop = i0(a, s.i); }
    const bad = T.faults(v).length, wr = Math.max(...WEAR.map((k) => b.wear[k])), m = s.rail.children[8]; m.querySelector('i')?.remove(); if (bad || wr > 0.45) m.insertAdjacentHTML('beforeend', `<i class="${bad ? 'mal' : ''}"></i>`);
  }
  // the strip: what it is now, and what it would be with the thing in hand
  _figs(jump = false) {
    const s = this.s, T = this.G.tuning, now = T.stats(s.v), ch = this._change(s.items[s.i]), mph = this.G.settings.units === 'mph'; let nx = null; if (ch && !s.job) { const key = JSON.stringify(ch); nx = s.pv.get(key); if (!nx) s.pv.set(key, nx = T.preview(s.v, ch)); }
    for (const [k, , u, d, a, b, inv] of FIG) {
      const e = s.ficha.querySelector(`[data-f="${k}"]`), f = k === 'top' && mph ? 0.6214 : 1, A = now[k], B = nx ? nx[k] : A, df = (B - A) * f, big = Number.isFinite(df) && Math.abs(df) >= 0.5 * 10 ** -d, good = inv ? df < 0 : df > 0, D = e.querySelector('.d'), pa = clamp((A - a) / (b - a), 0.02, 1) * 100, pb = clamp((B - a) / (b - a), 0.02, 1) * 100, U = e.querySelector('u');
      e.querySelector('.v span').textContent = Number.isFinite(B) ? k === 'mass' || k === 'nm' ? mil(B) : dec(B * f, d) : 'no llega'; if (k === 'top') e.querySelector('.v small').textContent = mph ? 'mph' : 'km/h'; if (k === 'consumption') e.querySelector('.v small').textContent = now.fuel === 'electrico' ? 'kWh/100' : 'l/100';
      D.textContent = big ? `${good ? '▲' : '▼'}${df > 0 ? '+' : '−'}${dec(Math.abs(df), d)}` : ''; D.className = 'd ' + (big ? (good ? 'si' : 'mal') : ''); e.querySelector('i').style.width = Math.min(pa, pb) + '%'; U.style.left = Math.min(pa, pb) + '%'; U.style.width = Math.abs(pb - pa) + '%'; U.className = good ? '' : 'mal'; if (jump) { e.classList.remove('salta'); void e.offsetWidth; e.classList.add('salta'); }
    }
  }

  // ---------------------------------------------------------------------------------------- the work
  _buy() {
    const s = this.s, G = this.G, it = s.items[s.i]; if (!it || s.job || s.bench || s.st !== 'on') return; const d = this._deal(it); if (d.no === '-') return;
    if (d.no || d.short) { this._ui('fail'); this._say(d.short ? 'pobre' : it.k === 'service' || it.k === 'body' || it.k === 'wash' ? 'vacio' : 'x'); const b = s.lista.querySelector('.tl-ya'); b?.animate?.([{ transform: 'translateX(-6px)' }, { transform: 'translateX(5px)' }, { transform: 'none' }], 170); return; }
    if (it.k === 'bench') { this._benchStart(); return; } if (d.price) { G.state.money -= d.price; G.audio?.play?.('cash', { volume: 0.7 }); } const j = s.job = { k: it.k, it, t: 0, at: 1.15, T: 2.1, done: false, beat: 0 }, ev = { v: s.v, place: s.id, what: it.k };
    if (it.k === 'slot') { j.level = this._o(it); Object.assign(ev, { slot: it.id, level: j.level }); } else if (it.k === 'service') { ev.what = it.id; if (it.id === 'all') { j.T = 3; j.at = 1.6; } } else if (it.k === 'paint') { j.col = COLORS[it.C[this._o(it)]][1]; j.c0 = new THREE.Color(s.col0); j.c1 = new THREE.Color(j.col); j.T = 2.6; j.at = 2.1; } else if (it.k === 'engine') { j.id = it.id; j.T = G.vehicles.canHood(s.v) && G.vehicles.engineOf(s.v) ? 6.6 : 2.4; j.at = j.T > 4 ? 2.8 : 1.2; s.swap = j.T > 4; j.end = s.v.meta.hood?.end || (s.v.meta.bay?.rear ? -1 : 1); j.flap = s.v.meta.hood?.max > 1.4 || !!s.v.meta.hood?.flap; }
    if (s.swap && !s.crane) this.root.add(s.crane = makeCrane(this.mat)); if (s.me) { const p = j.k === 'paint' ? 'cup' : s.shot === 'under' ? 'under' : s.shot === 'bike' || j.flap ? 'crouch' : 'spanner'; if (G.player.pose?.id !== p) G.player.setPose?.(p, { hold: true }); } if (s.ped) G.npcs.setIdle?.(s.ped, j.k === 'engine' ? 'mechanic' : 'armsCrossed');
    s.el.classList.add('obra'); s.obra.style.width = 0; this._money(); G.events?.emit?.(j.k === 'engine' ? 'workshop:engine' : 'workshop:install', ev); this._figs(); const ya = s.lista.querySelector('.tl-ya'); if (ya) { ya.classList.add('no'); ya.firstChild.textContent = j.k === 'engine' ? 'Cambiando el motor…' : j.k === 'paint' ? 'Pintando…' : j.k === 'wash' ? 'Lavando…' : 'Montando…'; ya.lastChild !== ya.firstChild && (ya.lastChild.textContent = ''); }
  }
  // sounds of the tools, for when audio.js does not listen to the events of the workshop
  _tool(n, o) { const A = this.G.audio; if (A && A._bench === undefined) A.play?.(n, o); }
  _work(dt) {
    const s = this.s, j = s.job, v = s.v, V = this.G.vehicles; j.t += dt; s.obra.style.width = Math.min(100, j.t / j.T * 100) + '%'; const b = (j.t / 0.55) | 0; if (b > j.beat && j.t < j.T - 0.5) { j.beat = b; if (j.k === 'paint' || j.k === 'wash') this._tool('splash', { volume: 0.2 }); else this._tool(s.shot === 'wheel' ? 'airgun' : b % 3 === 2 ? 'clank' : 'ratchet', { volume: 0.4 }); }
    if (!j.done && j.t >= j.at) this._apply(j);
    if (j.k === 'engine' && s.swap) this._swap(j);
    else if (j.k === 'paint' || j.k === 'wash') {
      const k = smoothstep(0.15, j.at, j.t); if (j.c0) v.color.copy(j.c0).lerp(j.c1, k); // the mist goes along the car from nose to tail, as the gun does
      if (j.t < j.at && V.smoke) { const z = lerp(v.length / 2, -v.length / 2, k); for (let i = 0; i < (V.low ? 1 : 2); i++) { const e = i ? 1 : -1, q = this._loc(e * (v.width / 2 + 0.5), 0.5 + Math.random() * v.height * 0.7, z + Math.random() * 0.5, _v), c = j.c1 || _c.set(0xdfeef5); this._loc(0, 0, 0, _w); V.smoke.spawn(q.x, q.y, q.z, (_w.x - q.x) * 0.9, 0.1, (_w.z - q.z) * 0.9, 0.55, 0.14, 0.7, c.r, c.g, c.b, 0.34, c.r, c.g, c.b, -0.2, 1.5); } }
    } else if (j.k === 'slot' || j.k === 'service') {
      // the part comes out, the other one goes in: a short pull and a firm push
      const k = j.t < j.at ? smoothstep(0.25, j.at - 0.08, j.t) : 1 - smoothstep(j.at + 0.1, j.T - 0.2, j.t), e = V.engineOf(v), m = e?.userData?.parts?.[s.part]; if (j.m && j.m !== m) { j.m.position.set(0, 0, 0); j.m.visible = true; }
      if (m && s.part !== 'block' && s.part !== 'belt' && s.shot !== 'under') { j.m = m; m.position.y = k * 0.24; m.visible = k < 0.985; } else if (s.part === 'block' && e) e.userData.rock.position.y = k * 0.05; if (s.shot === 'under' && s.under) for (const c of s.under.children) c.position.y = c.name === s.part ? -k * 0.24 : 0; if (s.shot === 'under' && s.under) for (const c of s.under.children) c.updateMatrix();
      if (s.shot === 'wheel') v.spin += dt * 7 * k;
    }
    if (j.t >= j.T) this._done(j);
  }
  /** Bonnet off, the old one out on the crane, the new one down in its place, bonnet on, and it starts. */
  _swap(j) {
    const s = this.s, v = s.v, V = this.G.vehicles, B = v._bay, g = B?.engine, t = j.t, side = -j.end; if (!B) return; const lid = smoothstep(0.1, 0.85, t) * (1 - smoothstep(5.1, 5.8, t)), H = v.meta.hood, L = B.leaf;
    if (L && H?.pivot) { L.position.set(H.pivot[0] - lid * 0.2, H.pivot[1] + lid * 1.5, H.pivot[2] - j.end * lid * 1.2); L.visible = lid < 0.98 || j.flap; if (j.flap) L.position.fromArray(H.pivot); } if (B.rod) B.rod.visible = lid < 0.02;
    if (!g) { s.crane.visible = false; return; } const out = t < j.at ? smoothstep(0.8, j.at - 0.1, t) : 1 - smoothstep(j.at + 0.05, 5, t); let x = 0, y = 0, z = 0; if (j.flap) { z = j.end * 1.25 * smoothstep(0, 0.45, out); y = 0.1 * smoothstep(0, 0.1, out) + 0.75 * smoothstep(0.42, 0.75, out); x = side * 2.7 * smoothstep(0.6, 1, out); } else { y = 1.12 * smoothstep(0, 0.6, out); x = side * 2.9 * smoothstep(0.5, 1, out); z = j.end * 0.3 * smoothstep(0.3, 0.7, out); }
    const u = g.userData, r = u.rock, a = -(v.meta.bay?.rotY || 0), S = Math.sin(a), C = Math.cos(a), k = 1 / g.scale.x, sw = Math.sin(t * 3.1) * 0.03 * smoothstep(0.05, 0.4, out); r.position.set((x * C + z * S) * k, y * k, (-x * S + z * C) * k); r.rotation.z = sw; r.rotation.x = sw * 0.6;
    const c = s.crane; c.visible = out > 0.012 && !(j.flap && out < 0.4); const b = v.meta.bay; this._loc(b.pos[0] + x, b.pos[1] + s.lift + y + 0.4 * g.scale.x, b.pos[2] + z, c.position); c.rotation.set(0, s.h + Math.PI / 2, sw);
    if (t > 5.55 && !j.on) { j.on = true; V.startEngine(v, true, 9); s.idle = 4.5; } v.revIn = j.on ? 0.5 * smoothstep(5.75, 6, t) * (1 - smoothstep(6.05, 6.3, t)) : 0;
  }
  _apply(j) {
    const s = this.s, G = this.G, T = G.tuning, V = G.vehicles, v = s.v; j.done = true; const b = T.build(v), wear = (w) => { if (s.D.used && b.wear[w] !== undefined) b.wear[w] = Math.max(b.wear[w], s.D.used); };
    if (j.k === 'slot') { const old = b.parts[j.it.id] || 0; T.install(v, j.it.id, j.level); if (j.level > old) { if (/tyres|brakes/.test(j.it.id)) b.wear[j.it.id] = 0; wear({ block: 'oil', cams: 'belt', cooling: 'coolant', intake: 'filter', turbo: 'oil', ecu: 'battery', brakes: 'brakes', tyres: 'tyres' }[j.it.id]); T.touch(v); } if (/exhaust|gearbox|suspension/.test(j.it.id)) s.under = this._under(); s.eng = null; this._stage(); }
    else if (j.k === 'engine') { const g = V.engineOf(v); if (g) highlightPart(g, null); T.swapEngine(v, j.id); wear('oil'); wear('belt'); wear('plugs'); T.touch(v); V.refreshEngine?.(v); s.eng = null; this._stage(); s.under = this._under(); G.events?.emit?.('tuning:engine', { v, engine: j.id }); }
    else if (j.k === 'service') { T.service(v, j.it.id); if (v.meta.hood || v._bay) V.refreshEngine?.(v); s.eng = null; } else if (j.k === 'body') V.repair(v); else if (j.k === 'wash') { T.service(v, 'wash'); V.refreshEngine?.(v); s.eng = null; } else if (j.k === 'paint') { V.respray(v, j.col); s.col0 = j.col; }
    s.pv.clear(); s.dirty = true; if (j.k !== 'paint') this._figs(true);
  }
  _finish() { const s = this.s, j = s?.job; if (!j) return; if (!j.done) this._apply(j); this._done(j); }
  _done(j) {
    const s = this.s, G = this.G, V = G.vehicles, v = s.v; s.job = null; if (j.m) { j.m.position.set(0, 0, 0); j.m.visible = true; } const e = V.engineOf(v), B = v._bay; if (e) { e.userData.rock.position.set(0, 0, 0); e.userData.rock.rotation.set(0, 0, 0); } if (s.under) for (const c of s.under.children) { c.position.y = 0; c.updateMatrix(); }
    if (s.swap) { s.swap = false; s.crane.visible = false; if (B?.leaf) { B.leaf.visible = true; B.leaf.position.fromArray(v.meta.hood.pivot); if (B.rod) B.rod.visible = true; } if (!j.on) { V.startEngine(v, true, 9); s.idle = 3; } v.revIn = 0; }
    if (j.k === 'paint') v.color.set(s.col0); s.flash = 1; s.el.classList.remove('obra'); s.opt = {}; const id = s.items[s.i]?.id, k = s.items[s.i]?.k; s.items = this._items(s.tabId); s.i = Math.max(0, s.items.findIndex((q) => q.k === k && q.id === id)); this._list(); this._figs(); this._look(); this._keys(); if (!s.own) s.seen.aviso = 1;
    this._say(j.k === 'engine' ? 'nuevo' : j.k === 'slot' ? 'compra' : j.k === 'paint' ? 'color' : 'hecho'); G.audio?.play?.('door', { volume: 0.25 }); if (s.own) this._save(); else s.dirty = true;
  }

  // ---------------------------------------------------------------------------------------- the power bench
  _benchStart() {
    const s = this.s, G = this.G, V = G.vehicles, v = s.v, T = G.tuning; if (!V.startEngine(v, true)) { this._ui('fail'); this._say('vacio'); return; } const now = T.stats(v), was = T.preview(v, s.base);
    s.idle = 0; s.bench = { t: 0, end: 7.6, now, was, max: now.idle || 0, cut: 0, shake: 0 }; s.chart = { now, was, to: 0, done: false }; s.roll?.dispose(); s.roll = makeRollers(v, this.mat); this.root.add(s.roll.g); this._loc(0, 0.01, 0, s.roll.g.position); s.roll.g.rotation.y = s.h; s.el.classList.add('obra'); this._look(); this._bbtn(true); G.events?.emit?.('workshop:bench', { v, on: true, place: s.id });
  }
  _bbtn(on) { const b = this.s.lista.querySelector('.tl-ya'); if (b) { b.classList.toggle('no', false); b.firstChild.textContent = on ? 'Parar la medida' : 'Medir otra vez'; if (b.lastChild !== b.firstChild) b.lastChild.textContent = ''; b.style.pointerEvents = on ? 'auto' : ''; b.onclick = on ? (e) => { e.stopPropagation(); this._benchEnd(false); } : null; } }
  _benchRun(dt) {
    const s = this.s, b = s.bench, v = s.v, V = this.G.vehicles, D = b.now; b.t += dt; const u = b.t, el = D.fuel === 'electrico', k = clamp((u - 0.9) / 5.7, 0, 1); v.rpm = v.rpm || 0;
    if (u < 6.8) { v.revIn = u < 0.9 ? 0 : clamp(k * (1 + 0.14 * k) + 0.02, 0, 1); if (v.rpm > D.redline * 0.985 && !el) b.cut = 0.07; if (b.cut > 0) { b.cut -= dt; v.revIn = 0.9; } } else v.revIn = 0;
    if (u < 6.8) { b.max = Math.min(D.redline, Math.max(b.max, v.rpm)); if (u > 6.4 && b.max > D.redline * 0.95) b.max = D.redline; s.chart.to = u < 0.9 ? 0 : b.max; s.chart.rpm = v.rpm; } b.shake = v.revIn * clamp(D.nm / 500, 0.3, 1.4); s.spinV = damp(s.spinV, u < 6.8 ? 6 + 52 * v.rpm / D.redline : 0, 3, dt);
    const n = v.revIn > 0.35 && !el && V.smoke && !V.low ? 1 : 0; if (n && Math.random() < 0.5) { const q = this._loc((Math.random() < 0.5 ? -1 : 1) * v.width * 0.28, 0.28 + s.lift, -v.length / 2 - 0.1, _v), g = D.fuel === 'diesel' ? 0.2 : 0.62, S = -Math.sin(s.h), C = -Math.cos(s.h); V.smoke.spawn(q.x, q.y, q.z, S * 2.4, 0.4, C * 2.4, 0.9, 0.12, 0.8, g, g, g, 0.22, g, g, g, -0.3, 1.2); }
    this._draw(); if (u > 6.8 && !s.chart.done) { s.chart.done = true; s.chart.to = D.redline; const d = D.cv - b.was.cv; this._say(d > 0 ? 'mas' : 'igual'); this._mem(); this._draw(); } if (u > b.end) this._benchEnd(false);
  }
  // this measure is the "before" of the next one, also after saving
  _mem() { const s = this.s, v = s.v, b = this.G.tuning.build(v); s.base = { engine: b.engine, parts: { ...b.parts } }; const key = v.homeCar ? 'casa' : v.owned; if (key) { this.prev[key] = [b.engine, Object.keys(b.parts).map((k) => b.parts[k] || 0).join('')]; s.dirty = true; } }
  _benchEnd(silent) {
    const s = this.s, b = s.bench; if (!b) return; s.bench = null; s.v.revIn = 0; s.spinV = 0; this.G.vehicles.startEngine(s.v, false); s.roll?.dispose(); s.roll = null; s.el.classList.remove('obra'); if (!s.chart.done) { s.chart = null; } this.G.events?.emit?.('workshop:bench', { v: s.v, on: false, place: s.id }); this._list(); if (s.chart?.done) this._bbtn(false); this._look(); this._draw(); void silent;
  }
  /** The sheet of the bench: torque and power against revs on one scale, last measure dashed, the needle where the engine is. */
  _draw() {
    const s = this.s; if (!s?.cv || s.tabId !== 'banco' || !s.v) return; const c = s.cv, w = c.clientWidth, h = c.clientHeight; if (!w || !h) return; const dp = Math.min(2, devicePixelRatio || 1); if (c.width !== Math.round(w * dp) || c.height !== Math.round(h * dp)) { c.width = Math.round(w * dp); c.height = Math.round(h * dp); }
    const g = c.getContext('2d'), T = this.G.tuning, C = s.chart, now = C?.now || T.stats(s.v), was = C?.was || T.preview(s.v, s.base), small = w < 520 || h < 230, fs = small ? 13 : 16, L = small ? 34 : 48, R = small ? 44 : 64, t0 = small ? 34 : 50, B = small ? 24 : 32, pw = w - L - R, ph = h - t0 - B, rm = Math.ceil(Math.max(now.redline, was.redline) * 1.03 / 1000) * 1000; g.setTransform(dp, 0, 0, dp, 0, 0); g.clearRect(0, 0, w, h); g.textBaseline = 'middle';
    const pk = Math.max(now.cv, now.nm, was.cv, was.nm), st = pk > 900 ? 300 : pk > 450 ? 200 : pk > 220 ? 100 : 50, ym = Math.ceil(pk * 1.06 / st) * st, x = (r) => L + r / rm * pw, y = (n) => t0 + ph - n / ym * ph, f = (z, b = 600) => `${b} ${z}px ${FONT}`;
    g.font = f(fs); g.lineWidth = 1; for (let n = 0; n <= ym; n += st) { g.strokeStyle = n ? 'rgba(246,239,224,.1)' : 'rgba(246,239,224,.4)'; g.beginPath(); g.moveTo(L, y(n)); g.lineTo(L + pw, y(n)); g.stroke(); g.fillStyle = 'rgba(246,239,224,.68)'; g.textAlign = 'right'; g.fillText(n, L - 7, y(n)); }
    g.textAlign = 'center'; const sr = rm > 9000 ? (rm > 14000 ? 4000 : 2000) : small ? 2000 : 1000; for (let r = 0; r <= rm; r += sr) { g.fillStyle = 'rgba(246,239,224,.68)'; if (x(r) < w - (small ? 58 : 72)) g.fillText(r ? mil(r) : '0', x(r), t0 + ph + B * 0.5); } g.textAlign = 'right'; g.fillText('rpm', w - 8, t0 + ph + B * 0.5); g.fillStyle = 'rgba(242,64,47,.2)'; g.fillRect(x(now.redline), t0, Math.max(0, L + pw - x(now.redline)), ph);
    const same = was.cv === now.cv && was.nm === now.nm && was.redline === now.redline, line = (S, key, to, col, dash, lw) => { const a = S.idle || 0; if (to <= a) return; g.beginPath(); g.setLineDash(dash || []); g.strokeStyle = col; g.lineWidth = lw; g.lineJoin = 'round'; for (let i = 0, n = 90; i <= n; i++) { const r = a + (to - a) * i / n, q = S.curve(Math.max(1, r))[key]; if (i) g.lineTo(x(r), y(q)); else g.moveTo(x(r), y(q)); } g.stroke(); g.setLineDash([]); };
    if (!same || !C) { line(was, 'nm', was.redline, 'rgba(233,180,76,.55)', [5, 5], 1.6); line(was, 'cv', was.redline, 'rgba(255,110,92,.62)', [5, 5], 1.6); } const to = C ? C.to : 0, lw = small ? 2.4 : 3.4;
    if (to > (now.idle || 0)) {
      line(now, 'nm', to, BRASS, null, lw); line(now, 'cv', to, RED, null, lw); const q = now.curve(Math.max(1, to)); g.font = f(fs + 1, 700); g.textAlign = 'left'; let a = y(q.nm), b = y(q.cv); if (Math.abs(a - b) < fs + 3) { const m = (a + b) / 2, d = (fs + 3) / 2 * (a < b ? -1 : 1); a = m + d; b = m - d; } const lx = Math.min(x(to) + 9, w - (small ? 26 : 34)); g.fillStyle = BRASS; g.fillText('Nm', lx, a); g.fillStyle = '#ff6a5a'; g.fillText('CV', lx, b);
      if (C.done) for (const [key, col, u] of [['nm', BRASS, 'Nm'], ['cv', '#ff6a5a', 'CV']]) { let br = 0, bv = -1; for (let i = 0; i <= 160; i++) { const r = (now.idle || 0) + (now.redline - (now.idle || 0)) * i / 160, z = now.curve(Math.max(1, r))[key]; if (z > bv) { bv = z; br = r; } } g.fillStyle = col; g.beginPath(); g.arc(x(br), y(bv), small ? 3.5 : 5, 0, TAU); g.fill(); g.strokeStyle = HULL; g.lineWidth = 2; g.stroke(); void u; }
    } else if (!C) { g.font = f(small ? 15 : 20); g.textAlign = 'center'; g.fillStyle = 'rgba(246,239,224,.78)'; g.fillText('La línea de puntos es la última medida', L + pw / 2, t0 + ph * 0.86); }
    // needle: where the engine is, now
    if (C && !C.done) { const r = clamp(C.rpm || 0, 0, rm), X0 = x(r); g.strokeStyle = CAL; g.lineWidth = 2; g.beginPath(); g.moveTo(X0, t0 - 4); g.lineTo(X0, t0 + ph); g.stroke(); g.fillStyle = CAL; g.beginPath(); g.moveTo(X0 - 6, t0 - 9); g.lineTo(X0 + 6, t0 - 9); g.lineTo(X0, t0); g.fill(); }
    // heading: the figures, large
    const q = C && !C.done ? now.curve(Math.max(1, C.rpm || 1)) : null, big = small ? 22 : 32; let X1 = L; g.textAlign = 'left'; const put = (n, u, col, d) => { g.font = f(big, 700); g.fillStyle = CAL; g.fillText(n, X1, t0 / 2); X1 += g.measureText(n).width + 5; g.font = f(small ? 14 : 18, 700); g.fillStyle = col; g.fillText(u, X1, t0 / 2 + (small ? 2 : 4)); X1 += g.measureText(u).width + 7; if (d) { g.fillStyle = d > 0 ? '#7fe0a8' : '#ff9f7d'; const z = `${d > 0 ? '▲ +' : '▼ −'}${Math.abs(d)}`; g.fillText(z, X1, t0 / 2 + (small ? 2 : 4)); X1 += g.measureText(z).width; } X1 += small ? 12 : 24; };
    if (q) { put(mil(C.rpm || 0), 'rpm', 'rgba(246,239,224,.7)'); put(mil(q.cv), 'CV', '#ff6a5a'); put(mil(q.nm), 'Nm', BRASS); } else { put(mil(now.cv), 'CV', '#ff6a5a', C && now.cv - was.cv); put(mil(now.nm), 'Nm', BRASS, C && now.nm - was.nm); if (!small) { g.font = f(fs); g.fillStyle = 'rgba(246,239,224,.68)'; g.textAlign = 'right'; g.fillText(C ? 'puntos: medida anterior' : 'última medida', w - 14, t0 / 2 + 3); } }
  }
}
