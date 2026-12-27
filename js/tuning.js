// SOL ROJO v4: G.tuning. What is under the bonnet of each vehicle and what it does to it (DESIGN-V4.md, 4). Owner: package TALLER (FISICA wrote it).
//   build(v)   the parts, wear, km, temperature and dirt of a car: a plain object, created on first use
//   stats(v)   figures for a data sheet, worked out by driving the same formulas as the car itself (vehicles.js)
//   power(v)   the numbers the physics runs on, kept until the build changes (touch(v) throws them away)
//   parts(v) · fits(v, slot) · price(v, slot, level) · install(v, slot, level) · engines(v) · swapEngine(v, id) · preview(v, change)
//   stage(v)   0..3, how far the engine looks from stock (vehicles.js: buildEngine)
//   service(v, what) · servicePrice(v, what) · faults(v) · own(v, key) · disown(key) · pack(v) / unpack(v, s)
// Nothing here takes money: whoever sells it does.
import { ENGINES } from './engines.js';
import { clamp, lerp, smoothstep } from './util.js';

const TWO_PI_60 = Math.PI / 30, CV = 7023.5;   // rpm -> rad/s; nm = cv * CV / rpm
const N = 49;                                  // samples of the torque curve, idle side to past the limiter
// What each type carries when nothing says otherwise: want = [layout, fuel, turbo, cv], drive, gears, tank in litres (kWh when
// electric), room = how long an engine fits when the model does not list them (see LONG)
const TYPE = {
  compact: { want: ['I3', 'gasolina', 0, 80], drive: 'FWD', gears: 5, tank: 42, room: 2 }, sedan: { want: ['I4', 'gasolina', 0, 115], drive: 'FWD', gears: 5, tank: 55, room: 3 },
  sports: { want: ['V6', 'gasolina', 1, 300], drive: 'RWD', gears: 6, tank: 65, room: 5 }, muscle: { want: ['V8', 'gasolina', 0, 340], drive: 'RWD', gears: 5, tank: 70, room: 5 },
  taxi: { want: ['I4', 'diesel', 1, 130], drive: 'FWD', gears: 6, tank: 60, room: 3 }, van: { want: ['I4', 'diesel', 1, 130], drive: 'FWD', gears: 6, tank: 75, room: 3 },
  police: { want: ['V6', 'gasolina', 0, 260], drive: 'RWD', gears: 6, tank: 72, room: 4 }, truck: { want: ['I6', 'diesel', 1, 260], drive: 'RWD', gears: 7, tank: 180, room: 6 },
  suv: { want: ['I6', 'gasolina', 0, 230], drive: 'AWD', gears: 6, tank: 80, room: 4 }, pickup: { want: ['V6', 'gasolina', 0, 230], drive: 'AWD', gears: 6, tank: 85, room: 4 },
  centella: { want: ['E', 'electrico', 0, 400], drive: 'AWD', gears: 1, tank: 82, room: 1 }, guisante: { want: ['E', 'electrico', 0, 60], drive: 'RWD', gears: 1, tank: 24, room: 1 },
  caracola: { want: ['B4', 'gasolina', 0, 70], drive: 'RWD', gears: 5, tank: 48, room: 2 }, spider: { want: ['I4', 'gasolina', 1, 180], drive: 'RWD', gears: 5, tank: 45, room: 3 },
  nomada: { want: ['I4', 'diesel', 1, 120], drive: 'RWD', gears: 5, tank: 65, room: 3 }, lince: { want: ['I4', 'gasolina', 1, 240], drive: 'AWD', gears: 6, tank: 55, room: 3 },
  bike: { want: ['B2', 'gasolina', 0, 90], drive: 'RWD', gears: 6, tank: 16, room: 0 },
  albatros: { want: ['I4', 'diesel', 1, 150], drive: 'FWD', gears: 6, tank: 90, room: 3 }, tortuga: { want: ['I6', 'diesel', 1, 280], drive: 'RWD', gears: 7, tank: 200, room: 6 },
};
const LONG = { E: 1, B2: 0, V2: 0, I3: 1.5, B4: 2, I4: 2, V6: 3.2, I6: 4, V8: 4, V10: 4.5, V12: 5 }, longOf = (e) => (e.cc > 6500 && e.fuel === 'diesel' ? 5.5 : LONG[e.layout] ?? 3);
const HIDDEN = new Set(['candela']), TWO = (e) => e.layout === 'B2' || e.layout === 'V2';   // engines no shop has on the shelf · motorbike engines
const TRAC = { FWD: 9.4, RWD: 10.4, AWD: 12.4 };   // m/s² the driven wheels can put down on dry asphalt
export const SLOTS = ['intake', 'exhaust', 'ecu', 'turbo', 'cams', 'block', 'gearbox', 'brakes', 'tyres', 'suspension', 'weight', 'cooling'];
export const WEAR = ['oil', 'plugs', 'filter', 'belt', 'battery', 'tyres', 'brakes', 'coolant'];
const LIFE = { oil: 60, plugs: 130, filter: 90, belt: 220, battery: 260, tyres: 80, brakes: 70, coolant: 180 };   // km of the game (the island is small) from new to finished

const L = (name, price, desc, gain, tech) => ({ name, price, desc, gain, tech });   // desc: what the shop says · gain: figures · tech: what it does to the engine
const PARTS = [
  { id: 'intake', name: 'Filtro y colector', desc: 'Por donde respira. Aire frío y sin atascos.', levels: [
    L('Filtro de alto caudal', 180, 'Suena más y filtra lo justo.', '+3 % de potencia', 'Papel fuera, algodón aceitado dentro: el motor aspira con menos esfuerzo.'), L('Toma de aire frío', 420, 'El aire viene de fuera, no del capó.', '+5 % de potencia', 'Aire de detrás de la parrilla: más frío, más denso, más oxígeno por carrera.'), L('Colector pulido', 980, 'Horas de lija. Se agradece.', '+7 % de potencia', 'Conductos lijados e igualados con la culata: el aire llega sin escalones a cada cilindro.')] },
  { id: 'exhaust', name: 'Línea de escape', desc: 'Lo que entra tiene que salir. Con educación o sin ella.', levels: [
    L('Silencioso deportivo', 240, 'Los vecinos lo sabrán.', '+3 % de potencia', 'Un silencioso de paso recto: menos contrapresión a partir de medio régimen.'), L('Línea completa', 620, 'Tubo ancho hasta atrás, menos peso.', '+6 % de potencia', 'Tubo ancho desde el catalizador: los gases salen sin cola y se van doce kilos.'), L('Colectores 4 en 1', 1350, 'De competición. La ITV, otro día.', '+8 % de potencia', 'Tubos de la misma longitud: el gas de un cilindro ayuda a vaciar el siguiente.')] },
  { id: 'ecu', name: 'Centralita', desc: 'El cerebro. Se le puede convencer de casi todo.', levels: [
    L('Mapa de calle', 300, 'Un repaso a la inyección y al encendido.', '+5 % de par y potencia', 'Mezcla y avance de encendido corregidos con la sonda lambda en marcha.'), L('Mapa deportivo', 750, 'Más chispa, más corte.', '+8 % y 150 rpm más', 'Más avance arriba y el corte de inyección 150 vueltas más tarde.'), L('Mapa a medida', 1600, 'Hecha en banco, para tu motor y para nadie más.', '+11 % y 300 rpm más', 'Mapa punto a punto en el banco, con margen de detonación para tu gasolina.')] },
  { id: 'turbo', name: 'Turbo', desc: 'Aire a presión. El motor no vuelve a ser el mismo.', levels: [
    L('Turbo pequeño', 1500, 'Carga pronto y no asusta.', '0,5 bar: hasta +15 % de par', 'Turbina pequeña a 0,5 bar: sopla desde abajo con poco retraso.'), L('Turbo híbrido', 3100, 'Carga a medio régimen. Agárrate.', '0,9 bar: hasta +25 % de par', 'Rueda más ancha a 0,9 bar e intercooler: el empujón llega a medio régimen.'), L('Turbo grande', 5600, 'Primero nada. Luego, todo.', '1,4 bar: hasta +36 % de par', 'Turbina grande a 1,4 bar: tarda en girar; cuando gira, conviene ir recto.')] },
  { id: 'cams', name: 'Árboles de levas', desc: 'Cuándo se abren las válvulas y cuánto rato.', levels: [
    L('Levas de carretera', 520, 'Un poco más arriba.', '+4 % a altas vueltas', 'Unos grados más de apertura: respira mejor arriba sin perder el ralentí.'), L('Levas de subida', 1100, 'Ralentí con carácter.', '+7 % a altas vueltas', 'Más alzado y más cruce: gana arriba y el ralentí empieza a cojear.'), L('Levas de carreras', 2100, 'Abajo, perezoso. Arriba, otra persona.', '+10 % arriba, algo menos abajo', 'Cruce de competición: cede par abajo a cambio de potencia arriba.')] },
  { id: 'block', name: 'Bloque', desc: 'Pistones, bielas y cilindrada.', levels: [
    L('Equilibrado', 900, 'Gira redondo y dura más.', '+5 % de par, +200 rpm', 'Cigüeñal, bielas y pistones pesados al gramo: menos vibración, 200 vueltas más.'), L('Pistones forjados', 2300, 'Aguantan lo que les eches.', '+10 % de par, +400 rpm', 'Pistones forjados y bielas de acero: aguantan más presión y 400 vueltas más.'), L('Más cilindrada', 4600, 'No hay sustituto.', '+15 % de par, +650 rpm', 'Cilindros rectificados y cigüeñal de más carrera: más mezcla en cada explosión.')] },
  { id: 'gearbox', name: 'Caja de cambios', desc: 'Las marchas y el tiempo que se pierde entre ellas.', levels: [
    L('Selector corto', 350, 'Menos paseo de palanca.', 'Cambia un 25 % antes', 'Palanca de recorrido corto: el embrague está abierto menos tiempo.'), L('Relación cerrada', 1200, 'El motor no se cae al subir.', 'Cambia un 45 % antes', 'Marchas más juntas: al subir, el motor cae en la zona de par.'), L('Secuencial', 3200, 'Una marcha más y casi sin pausa.', 'Una marcha más, 70 % más rápido', 'Engranajes rectos y una marcha más: el par apenas se corta al cambiar.')] },
  { id: 'brakes', name: 'Frenos', desc: 'Correr lo hace cualquiera.', levels: [
    L('Pastillas deportivas', 260, 'Muerden antes.', 'Frena un 7 % más, aguanta calor', 'Compuesto que muerde en frío y no se cristaliza hasta los 550 grados.'), L('Discos ventilados', 780, 'Se enfrían solos.', 'Frena un 14 % más, casi sin fatiga', 'Discos con canales por dentro: el aire se lleva el calor de cada frenada.'), L('Pinzas de seis pistones', 1900, 'Ponte el cinturón.', 'Frena un 22 % más, sin fatiga', 'Seis pistones reparten la presión por toda la pastilla: frenada corta y repetible.')] },
  { id: 'tyres', name: 'Neumáticos', desc: 'Cuatro huellas del tamaño de una mano. Todo pasa por ahí.', levels: [
    L('De verano', 320, 'Goma honrada.', '+5 % de agarre', 'Compuesto de verano: más agarre en caliente, dibujo entero para la lluvia.'), L('Deportivos', 720, 'Blandos y anchos.', '+10 % de agarre', 'Goma blanda y flanco rígido: la huella se queda plana en el apoyo.'), L('Semilisos', 1500, 'En seco, pegamento. En mojado, reza.', '+16 % en seco, peor con lluvia', 'Casi sin dibujo: más goma en el suelo. Con agua no tiene por dónde sacarla.')] },
  { id: 'suspension', name: 'Suspensión', desc: 'Que la carrocería no vaya por su cuenta.', levels: [
    L('Muelles cortos', 380, 'Dos dedos más bajo.', 'Balancea un 20 % menos', 'Muelles más duros y 25 mm menos de altura: el peso se mueve menos.'), L('Amortiguadores regulables', 950, 'Firme sin romperte la espalda.', 'Balancea un 38 % menos, gira mejor', 'Compresión y extensión regulables: la rueda copia el bache sin rebotar.'), L('Coilovers', 2200, 'Lee el suelo en voz alta.', 'Balancea un 55 % menos, +9 % en curva', 'Altura y dureza por rueda: el coche se apoya plano y gira antes.')] },
  { id: 'weight', name: 'Aligerado', desc: 'Lo que no llevas no hay que empujarlo.', levels: [
    L('Fuera lo que sobra', 200, 'Rueda de repuesto, alfombras y un paraguas.', '-4 % de peso', 'Rueda de repuesto, insonorizante y trastos: kilos que no hacen nada.'), L('Asientos de competición', 1100, 'Dos kilos. Incómodos, pero dos kilos.', '-8 % de peso', 'Dos bacquets y sin asiento trasero acolchado: el centro de gravedad baja.'), L('Paneles de fibra', 3400, 'No te apoyes en la puerta.', '-13 % de peso', 'Capó, aletas y portón de fibra: se nota al acelerar, al frenar y al girar.')] },
  { id: 'cooling', name: 'Refrigeración', desc: 'Todo lo anterior da calor.', levels: [
    L('Radiador de aluminio', 280, 'Más grande y más limpio.', 'Se calienta un 25 % menos', 'Más superficie de panal: evacúa más calor con el mismo aire.'), L('Radiador de aceite', 640, 'El aceite también suda.', 'Se calienta un 45 % menos', 'Un radiador para el aceite: a fondo mantiene la viscosidad.'), L('Circuito completo', 1300, 'Bomba, manguitos y dos ventiladores.', 'Se calienta un 65 % menos', 'Bomba de más caudal, manguitos de silicona y dos ventiladores.')] },
];
const SERVICE = {
  oil: { name: 'Aceite y filtro', price: 60, bad: 'El aceite es alquitrán' }, plugs: { name: 'Bujías', price: 48, bad: 'Falla una bujía' }, filter: { name: 'Filtro de aire', price: 28, bad: 'El filtro no deja pasar ni el polvo' },
  belt: { name: 'Correa', price: 90, bad: 'La correa chilla' }, battery: { name: 'Batería', price: 85, bad: 'La batería está en las últimas' }, tyres: { name: 'Juego de neumáticos', price: 220, bad: 'Los neumáticos van lisos' },
  brakes: { name: 'Pastillas', price: 110, bad: 'Quedan pastillas para una frenada' }, coolant: { name: 'Refrigerante', price: 32, bad: 'Falta refrigerante' },
};
const NO_ELECTRIC = new Set(['intake', 'exhaust', 'turbo', 'cams', 'gearbox']);
const NO_BIKE = new Set(['turbo', 'weight']);
const at = (levels, l) => levels[clamp(l | 0, 0, 3)];

// ------------------------------------------------------------------------------------------ shared with the physics
/** Torque (nm at the crank, all things included) at some rpm. Zero past the limiter. */
export function torqueAt(p, rpm) { if (rpm >= p.cut) return 0; const x = clamp((rpm - p.r0) / p.dr, 0, N - 1.001), i = x | 0; return p.nm[i] + (p.nm[i + 1] - p.nm[i]) * (x - i); }
/** Engine speed in gear g (0 = first) at v m/s with the clutch slipping when it has to. */
export function rpmAt(p, g, v, thr = 1) { const r = Math.abs(v) * p.ratio[g]; return p.electric ? r : Math.max(r, lerp(p.idle, p.launch, thr)); }
/** Full throttle push in m/s² in gear g, before the tyres have their say. */
export function push(p, g, v) { return p.K * torqueAt(p, rpmAt(p, g, v)) * p.ratio[g] * TWO_PI_60 / p.mass; }
/** What holds it back in m/s²: tyres and air. */
export function resist(p, v) { return 0.3 + p.drag * v * v; }
/** Gear an attentive driver would be in at v with this much throttle, coming from gear g. */
export function autoGear(p, g, v, thr) {
  if (p.gears < 2) return 0;
  const r = Math.abs(v) * p.ratio[g], up = lerp(p.idle + (p.redline - p.idle) * 0.42, p.redline * 0.965, thr * thr);
  if (r > up && g < p.gears - 1 && Math.abs(v) * p.ratio[g + 1] > p.idle * 1.25) return thr > 0.9 && r < p.cut * 0.99 && push(p, g + 1, v) - resist(p, v) < 0.35 * (push(p, g, v) - resist(p, v)) ? g : g + 1; // flat out he does not change into a gear that has nothing left to give
  if (g > 0) { const d = Math.abs(v) * p.ratio[g - 1]; if (d < up * (0.66 + 0.16 * thr)) return g - 1; }
  return g;
}

/** Runs a car from rest at full throttle: seconds to `v1`, or null. The same step as Vehicles._drive. */
function run(p, v1, tMax = 60) {
  let v = 0, g = 0, sh = 0, t = 0; const dt = 1 / 60;
  while (t < tMax) {
    const n = sh > 0 ? g : autoGear(p, g, v, 1); if (n !== g) { g = n; sh = p.shift; } sh -= dt;
    v = Math.max(0, v + (Math.min(push(p, g, v) * (sh > 0 ? p.gap : 1), p.trac) - resist(p, v)) * dt); t += dt;
    if (v >= v1) return t;
  }
  return null;
}
/** Fastest it gets on the flat, in m/s, changing gear by itself as the car does: the figure of the data sheet. */
function topOf(p) { let v = 5, g = 0, sh = 0, t = 0, top = 0, t1 = 0; const dt = 1 / 25; while (t < 150) { const n = sh > 0 ? g : autoGear(p, g, v, 1); if (n !== g) { g = n; sh = p.shift; } sh -= dt; v = Math.max(0, v + (Math.min(push(p, g, v) * (sh > 0 ? p.gap : 1), p.trac) - resist(p, v)) * dt); t += dt; if (v > top + 0.02) { top = v; t1 = t; } else if (t - t1 > 5) break; } return Math.max(top, v); }
/** Seconds a car takes from rest to cover `m` metres at full throttle. */
function standing(p, m, tMax = 70) {
  let v = 0, g = 0, sh = 0, t = 0, x = 0; const dt = 1 / 60;
  while (t < tMax) { const n = sh > 0 ? g : autoGear(p, g, v, 1); if (n !== g) { g = n; sh = p.shift; } sh -= dt; v = Math.max(0, v + (Math.min(push(p, g, v) * (sh > 0 ? p.gap : 1), p.trac) - resist(p, v)) * dt); t += dt; x += v * dt; if (x >= m) return t; }
  return null;
}
/** Seconds a type took to reach 62 % of its top before v4: the feel every car keeps with its stock engine. */
function oldTime(S) { let v = 0, t = 0; const dt = 1 / 60; while (v < S.top * 0.62 && t < 60) { const a = Math.min(9.45, S.accel * (1 - Math.pow(v / S.top, 1.6)) * (1 + 0.25 * (1 - Math.min(1, v / 8)))); v += (a - 0.32 - 0.018 * v) * dt; t += dt; } return t; }

export class Tuning {
  constructor(G) { this.G = G; this.owned = {}; this._cal = {}; this._fd = {}; this._def = {}; this._keep = {}; this._t = 0; }
  init() { this.G.events?.on?.('vehicle:removed', (e) => { const v = e?.v; if (v?.owned) this._keep[v.owned] = this.pack(v); }); } // what is bolted on outlives the car: it comes back with the next one

  // ---------------------------------------------------------------------------------------- what it carries
  _type(v) { return TYPE[v.type] || TYPE.sedan; }
  /** Id of the engine a type leaves the factory with: the one drawn in its bay, or the closest in the catalogue. */
  stock(v) {
    const own = v.meta?.bay?.engine; if (own && ENGINES[own]) return own;
    let id = this._def[v.type]; if (id) return id;
    const [lay, fuel, turbo, cv] = this._type(v).want; let best = -1e9;
    for (const k in ENGINES) { const e = ENGINES[k], s = (e.layout === lay || lay === 'B2' && TWO(e) ? 6 : 0) - (HIDDEN.has(k) ? 20 : 0) + (e.fuel === fuel ? 5 : 0) + (!!e.turbo === !!turbo ? 1.5 : 0) - Math.abs(Math.log(e.cv / cv)) * 3; if (s > best) { best = s; id = k; } }
    return (this._def[v.type] = id);
  }
  build(v) {
    if (v.build?.wear) return v.build;
    const own = v.homeCar || v.owned, r = (((v.id || 1) * 2654435761) >>> 0) / 4294967296, b = v.build = { engine: this.stock(v), parts: {}, wear: {}, km: own ? 187000 : Math.round(4000 + r * 160000), temp: 0.3, dirt: 0.1 + r * 0.3 };
    for (const s of SLOTS) b.parts[s] = 0; WEAR.forEach((w, i) => { b.wear[w] = own ? 0.3 : 0.05 + ((r * (i + 3) * 7.13) % 1) * 0.4; });
    return b;
  }
  /** Call it after writing into v.build by hand. */
  touch(v) { v._pow = null; }

  /** Engine figures with its parts (honest cv and nm, the ones on the data sheet) into `p`. */
  _engine(p, id, L, W, v) {
    const e = ENGINES[id] || Object.values(ENGINES)[0], E = p.electric = e.fuel === 'electrico', red = E ? (e.redline || 15000) : e.redline + at([0, 0, 150, 300], L.ecu) + at([0, 200, 400, 650], L.block);
    p.engine = id; p.e = e; p.idle = E ? 0 : e.idle; p.redline = red; p.cut = red * 1.02; p.r0 = E ? 0 : e.idle * 0.6; p.dr = (p.cut - p.r0) / (N - 1); p.launch = E ? 0 : lerp(e.idle, red, 0.4);
    const mul = (1 + at([0, 0.03, 0.05, 0.07], L.intake)) * (1 + at([0, 0.03, 0.06, 0.08], L.exhaust)) * (1 + at([0, 0.05, 0.08, 0.11], L.ecu)) * (1 + at([0, 0.05, 0.1, 0.15], L.block))
      * (E ? 1 : (1 - 0.07 * smoothstep(0.55, 1, W.filter || 0)) * (1 - 0.08 * smoothstep(0.6, 1, W.plugs || 0)) * (1 - 0.05 * smoothstep(0.7, 1, W.oil || 0)));
    const boost = E ? 0 : at([0, 0.5, 0.9, 1.4], L.turbo), tq = at([0, 0.15, 0.25, 0.36], L.turbo) * (e.turbo ? 0.7 : e.cyl > 5 ? 0.8 : 1), cam = E ? 0 : at([0, 0.04, 0.07, 0.1], L.cams);
    p.bar = boost + (e.turbo ? 0.8 : 0); p.spool = E ? 0 : 0.3 + 0.12 * (L.turbo || 0); p.nm = p.nm || new Float32Array(N); p.peakNm = 0; p.peakCv = 0;
    const base = E ? e.cv * CV / e.nm : 0, rp = e.redline * (e.fuel === 'diesel' ? 0.82 : 0.9), rt = e.redline * (e.turbo || e.fuel === 'diesel' ? 0.42 : 0.56), tp = e.cv * CV / rp;
    for (let i = 0; i < N; i++) {
      const r = p.r0 + i * p.dr, x = r / e.redline; let n;
      if (E) n = r < base ? e.nm : e.nm * base / r;
      else if (r < rt) n = e.nm * (0.58 + 0.42 * smoothstep(0, 1, clamp((r - e.idle * 0.6) / (rt - e.idle * 0.6), 0, 1)));
      else if (r < rp) { const k = (r - rt) / (rp - rt); n = lerp(e.nm, tp, k * k); }
      else { const k = (r - rp) / (red - rp + 1); n = tp * (1 - 0.13 * k * k) * rp / r; }
      n *= mul * (1 + tq * smoothstep(p.spool - 0.18, p.spool + 0.14, x)) * (1 + cam * smoothstep(0.45, 0.85, x) - cam * 0.6 * (1 - smoothstep(0.2, 0.5, x)));
      p.nm[i] = n; if (n > p.peakNm) p.peakNm = n; const cv = n * r / CV; if (cv > p.peakCv) p.peakCv = cv;
    }
    return p;
  }
  /** Numbers for one build: the gearbox, the push and what the chassis can take. `cal` = { K, drag } or null while calibrating. */
  _make(v, b, cal) {
    const S = v.spec, T = this._type(v), P = b.parts, W = b.wear, p = this._engine({}, b.engine, P, W, v), e = p.e, stock = ENGINES[this.stock(v)] || e;
    p.mass = Math.max(120, (S.mass + (e.mass - stock.mass)) * (1 - at([0, 0.04, 0.08, 0.13], P.weight))); p.massK = p.mass / S.mass;
    p.gears = p.electric ? 1 : Math.max(T.gears, T.gears < 2 ? 5 : 0) + (P.gearbox === 3 && T.gears < 7 ? 1 : 0); // an electric car with a petrol engine gets a box
    p.shift = at([0.3, 0.225, 0.165, 0.09], P.gearbox) * (v.meta?.bike ? 0.6 : 1); p.gap = P.gearbox === 3 ? 0.55 : 0.2;
    // top gear leaves room for tuning; with a close box the lower ones move up
    const vmax = S.top * (p.electric ? 1.3 : 1.2) * (cal ? Math.cbrt(Math.max(1, p.peakCv / stock.cv)) ** 0.75 : 1), f1 = p.gears < 6 ? 0.215 : 0.18; p.ratio = [];
    for (let g = 0; g < p.gears; g++) { const f = p.gears < 2 ? 1 : Math.pow(f1, Math.pow((p.gears - 1 - g) / (p.gears - 1), at([1.28, 1.28, 1.42, 1.42], P.gearbox))); p.ratio.push(p.redline / (vmax * f)); }
    const wet = P.tyres === 3 ? 0.86 : 1; p.tyre = (1 + at([0, 0.05, 0.1, 0.16], P.tyres)) * (1 - 0.12 * smoothstep(0.6, 1, W.tyres || 0)); p.wet = wet * (1 - 0.18 * smoothstep(0.5, 1, W.tyres || 0));
    p.drive = v.meta?.drive || T.drive; p.trac = TRAC[p.drive] * Math.sqrt(S.grip / 9) * p.tyre; p.grip = S.grip * p.tyre; p.roll = at([1, 0.8, 0.62, 0.45], P.suspension); p.corner = S.latAcc * (0.35 + 0.65 * p.tyre) * at([1, 1.02, 1.05, 1.09], P.suspension) / Math.pow(p.massK, 0.3);
    { const b0 = S.brake * (1 - 0.16 * smoothstep(0.6, 1, W.brakes || 0)) / Math.pow(p.massK, 0.5), b1 = b0 * at([1, 1.07, 1.14, 1.22], P.brakes), cap = 15.5 * p.tyre; p.brake = b1 < cap ? b1 : cap + 0.35 * (b1 - Math.max(cap, b0)); } // past what the tyres hold, better brakes only help a little
    p.fade = at([1, 0.6, 0.25, 0], P.brakes);
    p.cool = at([1, 0.75, 0.55, 0.35], P.cooling); p.heat = Math.pow(p.peakCv / stock.cv, 0.6); p.tank = T.tank; p.fuel = e.fuel;
    p.K = cal ? cal.K * Math.pow(Math.max(1, p.peakCv / stock.cv), -0.25) : 1; p.drag = cal ? cal.drag * (1 + (P.weight === 3 ? -0.03 : 0)) : 0;
    // another engine or another box: the shop fits the final drive that lets it reach its best speed (worked out once per combination)
    if (cal && p.gears > 1 && (b.engine !== this.stock(v) || P.gearbox > 1)) {
      const id = v.type + b.engine + SLOTS.map((q) => P[q] || 0).join(''), R = p.ratio.slice(), set = (f) => { for (let g = 0; g < p.gears; g++) p.ratio[g] = R[g] / f; }; let k = this._fd[id];
      if (!k) { k = 1; let best = topOf(p) * 1.012; for (const f of [0.94, 0.88, 0.82, 0.76]) { set(f); const t = topOf(p); if (t > best) { best = t; k = f; } } this._fd[id] = k; } set(k);
    }
    return p;
  }
  /** Gearing force and air drag that give the stock car the time and top speed of its type. Once per type and engine. */
  _calibrate(v) {
    const S = v.spec, id = this.stock(v), key = v.type + id; let c = this._cal[key]; if (c) return c;
    const b = { engine: id, parts: {}, wear: {} }, p = this._make(v, b, null), F = push(p, p.gears - 1, S.top), aim = S.top * 0.62, set = (K) => { p.K = K; p.drag = Math.max(0.0002, (K * Math.max(F, push(Object.assign({}, p, { K: 1 }), Math.max(0, p.gears - 2), S.top)) - 0.3) / (S.top * S.top)); return run(p, aim); };
    let lo = 0.31 / Math.max(F, 0.01), hi = lo, best = 1e9;   // past some point more push only adds air drag to fight: stop there
    for (let K = lo * 1.2; K < 14; K *= 1.2) { const t = set(K); if (t !== null && t < best) { best = t; hi = K; } else if (t !== null && t > best * 1.05) break; }
    const goal = Math.max(oldTime(S), best * 1.03);
    for (let i = 0; i < 20; i++) { const m = (lo + hi) / 2, t = set(m); if (t === null || t > goal) lo = m; else hi = m; }
    set(hi); return (this._cal[key] = { K: p.K, drag: p.drag });
  }
  power(v) { return v._pow || (v._pow = this._make(v, this.build(v), this._calibrate(v))); }

  // ---------------------------------------------------------------------------------------- data sheet
  _sheet(v, b) {
    const p = this._make(v, b, this._calibrate(v)), e = p.e, S = v.spec, top = topOf(p);
    let s = 100 / 3.6, m = 0; while (s > 0) { s -= (p.brake + resist(p, s)) / 120; m += Math.max(0, s) / 120; }
    const z = run(p, 100 / 3.6), km = standing(p, 1000);
    return { engine: b.engine, name: e.name, layout: e.layout, fuel: e.fuel, cyl: e.cyl, cc: e.cc, cv: Math.round(p.peakCv), nm: Math.round(p.peakNm), redline: Math.round(p.redline), idle: p.idle, turbo: p.bar, mass: Math.round(p.mass), top: Math.round(top * 3.6), zero100: z && Math.round(z * 10) / 10, z100: z && Math.round(z * 100) / 100, km: km && Math.round(km * 100) / 100, brake: Math.round(m * 10) / 10, grip: Math.round(p.corner / 9.81 * 100) / 100, drive: p.drive, gears: p.gears, tank: p.tank,
      curve: (rpm) => { const n = torqueAt(p, rpm); return { nm: n, cv: n * rpm / CV }; },
      consumption: Math.round((p.electric ? 8.5 + p.mass * 0.0045 + p.peakCv * 0.006 : (2.4 + p.mass * 0.0016 + p.peakCv * 0.012 + S.top * 0.012) * (e.fuel === 'diesel' ? 0.8 : 1) * (v.meta?.bike ? 0.75 : 1) * (1 + 0.12 * (b.wear.filter || 0) + 0.06 * (b.wear.plugs || 0))) * 10) / 10 };
  }
  /** Figures of the car as it is. Kept until something changes. */
  stats(v) { const p = this.power(v); return p.sheet || (p.sheet = this._sheet(v, this.build(v))); }
  /** change: { slot, level } · { engine } · { parts: {...} } · { service }: figures after it, nothing touched. */
  preview(v, c = {}) {
    const o = this.build(v), b = { engine: o.engine, parts: { ...o.parts, ...(c.parts || {}) }, wear: { ...o.wear } };
    if (c.slot) b.parts[c.slot] = clamp(c.level | 0, 0, 3); if (c.engine && ENGINES[c.engine]) b.engine = c.engine; if (c.service) for (const w of c.service === 'all' ? WEAR : [c.service]) b.wear[w] = 0;
    return this._sheet(v, b);
  }

  // ---------------------------------------------------------------------------------------- the shop
  parts(v = null) { return v ? PARTS.filter((s) => this.fits(v, s.id)) : PARTS; }
  fits(v, slot) { const E = ENGINES[this.build(v).engine]?.fuel === 'electrico'; return SLOTS.includes(slot) && !(E && NO_ELECTRIC.has(slot)) && !(v.meta?.bike && NO_BIKE.has(slot)) && !v.meta?.hitch && !v.ext; }
  /** Dearer on big and fast vehicles; going up a level discounts half of the part taken off, going down is only the labour. */
  price(v, slot, level) { const s = PARTS.find((q) => q.id === slot); if (!s) return 0; const k = this._dear(v), now = this.build(v).parts[slot] || 0, tag = (l) => (l > 0 ? s.levels[l - 1].price : 0); if (level <= now) return Math.max(20, Math.round(40 * k / 5) * 5); return Math.max(20, Math.round((tag(level) - tag(now) * 0.5) * k / 5) * 5); }
  _dear(v) { const S = v.spec || {}; return clamp(0.7 + (S.top || 45) / 160 + (S.mass || 1300) / 14000, 0.75, 1.6); }
  install(v, slot, level) { if (!this.fits(v, slot)) return false; const b = this.build(v), l = clamp(level | 0, 0, 3); if (b.parts[slot] === l) return false; b.parts[slot] = l; if (slot === 'tyres') { b.wear.tyres = 0; } if (slot === 'brakes') b.wear.brakes = 0; if (slot === 'cooling') b.wear.coolant = 0; this._changed(v, slot, l); return true; }
  /** Engines that go into this bay: [{ id, ...ENGINES[id], price, now }], smallest first. */
  engines(v) {
    const T = this._type(v), now = this.build(v).engine, E = ENGINES[now]?.fuel === 'electrico', room = v.meta?.bay?.room ?? T.room, bike = !!v.meta?.bike, holds = v.meta?.bay?.fits, stock = ENGINES[this.stock(v)];
    if (v.meta?.hitch || v.ext) return [];
    return Object.keys(ENGINES).filter((id) => { const e = ENGINES[id]; return id === now || id === this.stock(v) || (!HIDDEN.has(id) && e.cv > stock.cv * 0.4 && (e.fuel === 'electrico') === E && (holds ? holds.includes(id) : TWO(e) === bike && longOf(e) <= room && e.mass <= Math.max(260, (v.spec?.mass || 1300) * 0.2))); })
      .map((id) => ({ id, ...ENGINES[id], price: this.enginePrice(id), now: id === now })).sort((a, b) => a.cv - b.cv);
  }
  enginePrice(id) { const e = ENGINES[id]; return e ? Math.round((700 + e.cv * 17 + e.cyl * 90 + (e.turbo ? 500 : 0)) / 10) * 10 : 0; }
  /** force: also what no shop sells or would dare to fit (the story uses it for 'candela'). */
  swapEngine(v, id, force = false) { const b = this.build(v); if (!ENGINES[id] || b.engine === id || !force && !this.engines(v).some((e) => e.id === id)) return false; b.engine = id; for (const w of ['oil', 'plugs', 'filter', 'belt', 'coolant']) b.wear[w] = 0; for (const s of SLOTS) if (!this.fits(v, s)) b.parts[s] = 0; this._changed(v, 'engine', id); this.G.vehicles?.refreshEngine?.(v); return true; }
  services() { return WEAR.map((id) => ({ id, name: SERVICE[id].name, price: SERVICE[id].price })); }
  servicePrice(v, what = 'all') { const b = this.build(v); return Math.round((what === 'all' ? WEAR.reduce((q, w) => q + (b.wear[w] > 0.12 ? SERVICE[w].price : 0), 0) * 0.85 : SERVICE[what]?.price || 0) * this._dear(v)); }
  /** what: one of WEAR, 'all' or 'wash'. */
  service(v, what = 'all') { const b = this.build(v); if (what === 'wash') { b.dirt = 0; return true; } const l = what === 'all' ? WEAR : SERVICE[what] ? [what] : null; if (!l) return false; for (const w of l) b.wear[w] = 0; if (what === 'all' || what === 'coolant') b.temp = Math.min(b.temp, 0.5); this._changed(v, 'service', what); return true; }
  /** What a mechanic would point at, worst first: [{ id, name, text, wear }]. */
  faults(v) { const b = this.build(v), E = ENGINES[b.engine]?.fuel === 'electrico'; return WEAR.filter((w) => b.wear[w] > 0.7 && !(E && (w === 'oil' || w === 'plugs' || w === 'filter' || w === 'belt'))).sort((a, c) => b.wear[c] - b.wear[a]).map((id) => ({ id, name: SERVICE[id].name, text: SERVICE[id].bad, wear: b.wear[id] })); }
  /** How far its engine looks from stock, 0..3: any turbo that was not there shows, and so does a good amount of other work. */
  stage(v) { const P = this.build(v).parts, n = (P.intake || 0) + (P.exhaust || 0) + (P.ecu || 0) + (P.cams || 0) + (P.block || 0) + (P.cooling || 0); return (P.turbo || 0) > 0 ? 3 : n > 8 ? 2 : n > 0 ? 1 : 0; }
  _changed(v, what, value) { this.touch(v); this.G.events?.emit?.('tuning:change', { v, what, value }); }

  // ---------------------------------------------------------------------------------------- use: heat, wear, km
  update(dt) {
    const home = this.G.vehicles?.homeCar; if (home && this.owned.casa !== home && !home.removed) this.own(home, 'casa');
    const v = this.G.player?.vehicle; if (!v || v.ext || v.meta?.hitch) return;
    const b = this.build(v), p = this.power(v), thr = Math.max(0, v.throttle || 0), sp = Math.abs(v.speed || 0), rev = p.electric ? 0.3 * thr : clamp((v.rpm || p.idle) / p.redline, 0, 1);
    // cold 0.3, happy 0.55, trouble from 1: only standing hard on it, tuned and badly cooled, or with a hole in the radiator, gets there
    const work = (0.1 + thr * rev * 0.62) * p.heat * p.cool / (1 + sp * 0.012), leak = 0.3 * smoothstep(0.6, 1, b.wear.coolant) + 0.4 * clamp(1 - (v.health ?? 1000) / 500, 0, 1), aim = clamp(0.5 + work * 0.62 + leak * (0.4 + thr), 0.2, 1.2);
    b.temp += (aim - b.temp) * dt * (aim > b.temp ? 0.022 + 0.02 * thr : 0.05); v.hotK = 1 - 0.3 * smoothstep(1, 1.18, b.temp);
    const km = sp * dt / 1000; if (km > 0) {
      b.km += km; v.trip = (v.trip || 0) + km; b.dirt = Math.min(1, b.dirt + km * (0.012 + (v.rough || 0) * 0.08)); const W = b.wear;
      for (const k in LIFE) W[k] = Math.min(1, W[k] + km / LIFE[k] * (k === 'oil' ? 0.5 + rev * 1.6 : k === 'tyres' ? 0.7 + (v.drifting ? 6 : 0) + (v.wheelspin || 0) * 4 : k === 'brakes' ? (v.braking ? 5 : 0.2) : k === 'plugs' || k === 'coolant' ? 0.6 + rev : 1));
    }
    if ((this._t += dt) > 4) { this._t = 0; const s = v._pow; if (s) { v._pow = null; this.power(v); } v.faulty = this.faults(v).length > 0; this._note(v, b); }
  }
  _note(v, b) { const H = this.G.hud; if (b.temp > 1.02 && !v._hotSaid) { v._hotSaid = true; H?.notify?.('El motor se está calentando: afloja o acabará echando humo', 4200); } else if (b.temp < 0.8) v._hotSaid = false; }

  // ---------------------------------------------------------------------------------------- owned cars and saves
  /** Remembers this car's build in the saved game under `key` ('casa' = the home car, on its own). A new car given the same key gets it back. */
  own(v, key) { const old = this.owned[key]; if (!v || old === v) return; if (old) { this._keep[key] = this.pack(old); old.owned = null; } v.owned = key; const s = this._keep[key]; if (s) this.unpack(v, s); else this.build(v); this.owned[key] = v; }
  disown(key) { const v = this.owned[key]; if (v?.owned === key) v.owned = null; delete this.owned[key]; delete this._keep[key]; }
  pack(v) { const b = this.build(v); return [b.engine, SLOTS.map((s) => b.parts[s] || 0).join(''), WEAR.map((w) => Math.round((b.wear[w] || 0) * 100)), Math.round(b.km), Math.round(b.dirt * 100), v.color?.getHexString?.() || 0]; }
  unpack(v, s) {
    if (!Array.isArray(s)) return false; const b = this.build(v), [e, l, w, km, dirt, col] = s; if (typeof col === 'string' && /^[0-9a-f]{6}$/i.test(col)) v.color?.set?.('#' + col); b.engine = ENGINES[e] ? e : this.stock(v);
    SLOTS.forEach((k, i) => { b.parts[k] = clamp(+(l || '')[i] || 0, 0, 3); }); WEAR.forEach((k, i) => { b.wear[k] = clamp((+(w || [])[i] || 0) / 100, 0, 1); }); b.km = Math.max(0, +km || 0); b.dirt = clamp((+dirt || 0) / 100, 0, 1); this.touch(v); this.G.vehicles?.refreshEngine?.(v); return true;
  }
  serialize() { for (const k in this.owned) { const v = this.owned[k]; if (v && (!v.removed || k === 'casa' && v.build)) this._keep[k] = this.pack(v); } const o = {}; for (const k in this._keep) o[k] = this._keep[k]; return Object.keys(o).length ? { cars: o } : {}; }
  deserialize(o = {}) { this._keep = { ...(o?.cars || {}) }; for (const k in this.owned) { const v = this.owned[k]; if (!v || v.removed) { delete this.owned[k]; continue; } if (this._keep[k]) this.unpack(v, this._keep[k]); else { v.build = null; this.touch(v); this.G.vehicles?.refreshEngine?.(v); } } }
}
