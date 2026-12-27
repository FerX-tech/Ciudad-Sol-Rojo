// SOL ROJO: road signs of the whole map. Pure generator: world.js calls signs(W, K) when streets, airport and island already exist, and signMaterial() for the paint.
// Everything is drawn here: one picture (atlas) for the faces, a few posts for the shapes. Faces share one material and are merged by squares of the map;
// posts go with the other small props, so a car knocks a sign down and it comes back later like any lamp or bin.
import * as THREE from 'three';
import { ways as campoWays, TUNNEL, PEAJE } from './campo.js';
const inTunnel = (x, z) => Math.abs(z - TUNNEL.z) < 40 && x > TUNNEL.x0 - 25 && x < TUNNEL.x1 + 25;
import { CAYO, AIRPORT } from './layout.js';
import { ways } from './isla.js';

const TAU = Math.PI * 2, PI = Math.PI, HP = PI / 2, AW = 2048, AH = 1024, C = 124, RED = '#c9202b', BLUE = '#1f56a5', INK = '#17191c', WHITE = '#f7f6f2', F = (px) => `800 ${px}px "Arial Narrow", "Barlow Condensed", Arial, sans-serif`;
const hsh = (i, j) => { let h = Math.imul(i | 0, 374761393) + Math.imul(j | 0, 668265263) | 0; h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; };

// ------------------------------------------------------------------------------------------------ pictograms, in a square of -1..1
const line = (g, w, ...p) => { g.lineWidth = w; g.beginPath(); p.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); }, fill = (g, ...p) => { g.beginPath(); p.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fill(); }, dot = (g, x, y, r) => { g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); }, box = (g, x, y, w, h) => g.fillRect(x, y, w, h);
const arrow = (g, x, y, a, s = 0.24) => { g.save(); g.translate(x, y); g.rotate(a); fill(g, [0, -s], [s * 0.95, s * 0.7], [-s * 0.95, s * 0.7]); g.restore(); };
const walker = (g, x = 0, y = 0, k = 1) => { g.save(); g.translate(x, y); g.scale(k, k); dot(g, 0.05, -0.74, 0.15); line(g, 0.24, [0.02, -0.5], [-0.04, 0.05]); line(g, 0.13, [0.02, -0.46], [0.34, -0.16], [0.46, -0.2]); line(g, 0.13, [0, -0.46], [-0.32, -0.2], [-0.36, 0.06]); line(g, 0.17, [-0.02, 0.02], [0.24, 0.36], [0.3, 0.8]); line(g, 0.17, [-0.05, 0.02], [-0.18, 0.42], [-0.46, 0.76]); g.restore(); };
const car = (g, x = 0, y = 0, k = 1) => { g.save(); g.translate(x, y); g.scale(k, k); fill(g, [-0.62, 0.3], [-0.62, 0.02], [-0.44, -0.04], [-0.3, -0.36], [0.3, -0.36], [0.44, -0.04], [0.62, 0.02], [0.62, 0.3]); box(g, -0.56, 0.28, 0.2, 0.18); box(g, 0.36, 0.28, 0.2, 0.18); g.restore(); };
const PIC = {
  autopista: (g) => { fill(g, [-0.62, 0.6], [-0.2, -0.6], [-0.08, -0.6], [-0.14, 0.6]); fill(g, [0.62, 0.6], [0.2, -0.6], [0.08, -0.6], [0.14, 0.6]); box(g, -0.72, -0.24, 1.44, 0.14); },
  exclama: (g) => { fill(g, [-0.13, -0.6], [0.13, -0.6], [0.07, 0.2], [-0.07, 0.2]); dot(g, 0, 0.45, 0.13); },
  curvaD: (g) => { line(g, 0.2, [-0.16, 0.62], [-0.16, 0], [0.22, -0.36]); arrow(g, 0.3, -0.44, PI * 0.25, 0.25); }, curvaI: (g) => { line(g, 0.2, [0.16, 0.62], [0.16, 0], [-0.22, -0.36]); arrow(g, -0.3, -0.44, -PI * 0.25, 0.25); },
  curvas: (g) => { line(g, 0.18, [-0.12, 0.64], [-0.12, 0.34], [0.18, 0.08], [0.18, -0.12], [-0.08, -0.34]); arrow(g, -0.12, -0.44, -PI * 0.2, 0.23); },
  baja: (g) => { fill(g, [-0.66, -0.12], [-0.66, 0.56], [0.7, 0.56]); g.font = F(0.5); g.textAlign = 'center'; g.fillText('10%', 0.22, -0.02); },
  ninos: (g) => { walker(g, -0.3, 0.08, 0.66); walker(g, 0.3, 0.2, 0.52); }, peatones: (g) => { walker(g, 0, -0.04, 0.72); for (const x of [-0.6, -0.2, 0.2, 0.6]) box(g, x - 0.1, 0.58, 0.2, 0.1); },
  obras: (g) => { dot(g, -0.1, -0.5, 0.13); line(g, 0.2, [-0.08, -0.3], [-0.2, 0.1]); line(g, 0.13, [-0.2, 0.06], [0.02, 0.32], [-0.06, 0.6]); line(g, 0.13, [-0.2, 0.06], [-0.38, 0.6]); line(g, 0.07, [-0.24, -0.34], [0.42, 0.34]); fill(g, [0.24, 0.6], [0.74, 0.6], [0.5, 0.28]); },
  viento: (g) => { line(g, 0.08, [-0.52, 0.62], [-0.52, -0.5]); fill(g, [-0.5, -0.5], [0.66, -0.24], [0.66, -0.02], [-0.5, -0.06]); g.fillStyle = WHITE; fill(g, [-0.2, -0.44], [0.04, -0.38], [0.04, -0.05], [-0.2, -0.05]); fill(g, [0.26, -0.33], [0.46, -0.29], [0.46, -0.03], [0.26, -0.04]); },
  piedras: (g) => { fill(g, [-0.66, 0.6], [-0.66, -0.5], [-0.36, -0.36], [-0.3, 0], [-0.08, 0.2], [0, 0.6]); for (const [x, y, r] of [[-0.02, -0.26, 0.12], [0.22, 0.08, 0.15], [0.42, 0.48, 0.12]]) dot(g, x, y, r); },
  cabra: (g) => { fill(g, [-0.5, -0.06], [0.26, -0.14], [0.4, -0.42], [0.62, -0.32], [0.66, -0.18], [0.5, -0.1], [0.36, 0.2], [-0.44, 0.22]); for (const x of [-0.42, -0.26, 0.14, 0.28]) box(g, x, 0.16, 0.09, 0.44); line(g, 0.07, [0.42, -0.38], [0.3, -0.62], [0.14, -0.6]); line(g, 0.06, [-0.5, -0.04], [-0.6, -0.16]); },
  muelle: (g) => { g.save(); g.rotate(0.42); car(g, -0.06, -0.26, 0.6); g.restore(); fill(g, [-0.72, 0.6], [-0.72, 0.12], [-0.22, 0.12], [-0.22, 0.6]); for (const y of [0.36, 0.54]) line(g, 0.07, [-0.12, y], [0.06, y - 0.08], [0.24, y], [0.42, y - 0.08], [0.64, y]); },
  avion: (g) => { fill(g, [0, -0.72], [0.1, -0.52], [0.1, -0.2], [0.72, 0.16], [0.72, 0.3], [0.1, 0.12], [0.08, 0.46], [0.26, 0.6], [0.26, 0.7], [0, 0.62], [-0.26, 0.7], [-0.26, 0.6], [-0.08, 0.46], [-0.1, 0.12], [-0.72, 0.3], [-0.72, 0.16], [-0.1, -0.2], [-0.1, -0.52]); },
  badén: (g) => { g.beginPath(); g.moveTo(-0.72, 0.4); g.lineTo(-0.4, 0.4); g.quadraticCurveTo(0, -0.34, 0.4, 0.4); g.lineTo(0.72, 0.4); g.lineTo(0.72, 0.56); g.lineTo(-0.72, 0.56); g.fill(); },
  resbala: (g) => { car(g, 0, -0.24, 0.62); g.lineWidth = 0.08; for (const x of [-0.24, 0.18]) { g.beginPath(); g.moveTo(x, 0.14); g.bezierCurveTo(x + 0.3, 0.26, x - 0.24, 0.42, x + 0.08, 0.62); g.stroke(); } },
  luces: (g) => { box(g, -0.2, -0.62, 0.4, 1.16); for (const [y, c] of [[-0.42, '#e02c2c'], [-0.04, '#f0b429'], [0.34, '#2fae5c']]) { g.fillStyle = c; dot(g, 0, y, 0.13); } },
  cruce: (g) => { box(g, -0.09, -0.6, 0.18, 1.2); box(g, -0.46, -0.12, 0.92, 0.12); }, estrecha: (g) => { line(g, 0.13, [-0.36, 0.6], [-0.36, 0.2], [-0.14, -0.14], [-0.14, -0.56]); line(g, 0.13, [0.36, 0.6], [0.36, 0.2], [0.14, -0.14], [0.14, -0.56]); },
  camion: (g) => { box(g, -0.68, -0.4, 0.84, 0.62); fill(g, [0.22, 0.22], [0.22, -0.2], [0.5, -0.2], [0.68, 0.02], [0.68, 0.22]); dot(g, -0.38, 0.3, 0.15); dot(g, 0.42, 0.3, 0.15); },
  coches: (g) => { car(g, 0.36, 0, 0.52); g.fillStyle = RED; car(g, -0.36, 0, 0.52); }, giro: (g) => { g.lineWidth = 0.17; g.beginPath(); g.moveTo(0.28, 0.56); g.lineTo(0.28, -0.14); g.arc(0, -0.14, 0.28, 0, PI, true); g.lineTo(-0.28, 0.14); g.stroke(); arrow(g, -0.28, 0.3, PI, 0.22); },
  recto: (g) => { line(g, 0.24, [0, 0.62], [0, -0.2]); arrow(g, 0, -0.34, 0, 0.36); }, derecha: (g) => { line(g, 0.24, [-0.62, 0], [0.2, 0]); arrow(g, 0.34, 0, HP, 0.36); },
  h: (g) => { g.font = F(1.5); g.textAlign = 'center'; g.fillText('H', 0, 0.06); }, p: (g) => { g.font = F(1.6); g.textAlign = 'center'; g.fillText('P', 0.04, 0.06); }, i: (g) => { g.font = F(1.6); g.textAlign = 'center'; g.fillText('i', 0, 0.06); }, taxi: (g) => { g.font = F(0.72); g.textAlign = 'center'; g.fillText('TAXI', 0, -0.32); car(g, 0, 0.36, 0.72); },
  surtidor: (g) => { box(g, -0.42, -0.6, 0.56, 1.2); box(g, -0.52, 0.52, 0.76, 0.12); line(g, 0.09, [0.12, 0.1], [0.32, 0.12], [0.36, 0.46], [0.52, 0.46], [0.52, -0.18], [0.3, -0.42]); g.globalCompositeOperation = 'source-atop'; g.fillStyle = BLUE; box(g, -0.32, -0.48, 0.36, 0.34); g.globalCompositeOperation = 'source-over'; },
  llave: (g) => { g.save(); g.rotate(PI / 4); box(g, -0.11, -0.4, 0.22, 1.02); g.beginPath(); g.arc(0, -0.5, 0.32, -HP + 0.62, -HP - 0.62 + TAU); g.lineTo(-0.1, -0.44); g.lineTo(0.1, -0.44); g.fill(); g.restore(); },
  tienda: (g) => { fill(g, [0, -0.52], [0.72, 0.52], [0.2, 0.52], [0, 0.12], [-0.2, 0.52], [-0.72, 0.52]); line(g, 0.07, [-0.1, -0.66], [0, -0.5], [0.1, -0.66]); }, foto: (g) => { box(g, -0.6, -0.3, 1.2, 0.8); box(g, -0.2, -0.48, 0.4, 0.22); g.fillStyle = BLUE; dot(g, 0, 0.1, 0.28); g.fillStyle = WHITE; dot(g, 0, 0.1, 0.17); },
  sombrilla: (g) => { g.beginPath(); g.arc(0.06, -0.06, 0.56, PI, TAU); g.fill(); line(g, 0.09, [0.06, -0.1], [-0.02, 0.56]); line(g, 0.09, [-0.68, 0.6], [0.7, 0.6]); }, barco: (g) => { fill(g, [-0.68, 0.16], [0.68, 0.16], [0.42, 0.5], [-0.42, 0.5]); fill(g, [-0.04, -0.64], [-0.04, 0.06], [-0.5, 0.06]); fill(g, [0.08, -0.5], [0.08, 0.06], [0.46, 0.06]); },
  faro: (g) => { fill(g, [-0.16, -0.34], [0.16, -0.34], [0.26, 0.6], [-0.26, 0.6]); box(g, -0.14, -0.6, 0.28, 0.2); for (const s of [-1, 1]) fill(g, [s * 0.2, -0.52], [s * 0.7, -0.72], [s * 0.7, -0.3]); }, sirena: (g) => { dot(g, 0.02, -0.56, 0.15); line(g, 0.24, [0, -0.36], [0.02, -0.02]); line(g, 0.1, [0, -0.32], [0.34, -0.1]); g.lineWidth = 0.24; g.beginPath(); g.moveTo(0.02, 0); g.quadraticCurveTo(0.1, 0.42, -0.3, 0.42); g.stroke(); fill(g, [-0.24, 0.42], [-0.68, 0.14], [-0.56, 0.44], [-0.7, 0.7]); },
  nada: (g) => { dot(g, 0.42, -0.1, 0.15); line(g, 0.16, [0.24, 0.06], [-0.1, -0.18], [-0.36, 0.1]); line(g, 0.09, [-0.64, 0.34], [-0.36, 0.24], [-0.1, 0.34], [0.16, 0.24], [0.42, 0.34], [0.64, 0.26]); }, perro: (g) => { fill(g, [-0.5, -0.16], [0.24, -0.16], [0.34, -0.46], [0.62, -0.34], [0.62, -0.2], [0.42, -0.12], [0.36, 0.14], [-0.48, 0.14]); for (const x of [-0.46, 0.2]) box(g, x, 0.1, 0.12, 0.44); line(g, 0.08, [-0.48, -0.12], [-0.66, -0.36]); },
  policia: (g) => { fill(g, [0, -0.66], [0.56, -0.42], [0.46, 0.3], [0, 0.68], [-0.46, 0.3], [-0.56, -0.42]); g.fillStyle = BLUE; for (let k = 0; k < 5; k++) { const a = k * TAU / 5 - HP; fill(g, [Math.cos(a) * 0.3, Math.sin(a) * 0.3 - 0.04], [Math.cos(a + 1.9) * 0.12, Math.sin(a + 1.9) * 0.12 - 0.04], [Math.cos(a - 1.9) * 0.12, Math.sin(a - 1.9) * 0.12 - 0.04]); } },
  grua: (g) => { line(g, 0.12, [-0.2, 0.6], [-0.2, -0.56], [0.62, -0.56]); line(g, 0.07, [-0.2, -0.2], [0.2, -0.56]); line(g, 0.05, [0.5, -0.56], [0.5, -0.1]); box(g, 0.32, -0.1, 0.36, 0.26); box(g, -0.5, 0.54, 0.6, 0.12); }, arbol: (g) => { dot(g, 0, -0.28, 0.38); dot(g, -0.24, 0, 0.26); dot(g, 0.24, 0, 0.26); box(g, -0.07, 0, 0.14, 0.62); }, casas: (g) => { for (const [x, k] of [[-0.36, 0.8], [0.3, 1]]) fill(g, [x - 0.3 * k, 0.5], [x - 0.3 * k, -0.1 * k], [x, -0.5 * k], [x + 0.3 * k, -0.1 * k], [x + 0.3 * k, 0.5]); }, torres: (g) => { box(g, -0.6, -0.1, 0.34, 0.66); box(g, -0.18, -0.66, 0.36, 1.22); box(g, 0.26, -0.34, 0.34, 0.9); }, sal: (g) => { fill(g, [-0.72, 0.5], [-0.26, -0.34], [0.2, 0.5]); fill(g, [-0.02, 0.5], [0.34, -0.12], [0.72, 0.5]); }, uva: (g) => { for (const [x, y] of [[-0.3, -0.2], [0, -0.2], [0.3, -0.2], [-0.16, 0.06], [0.16, 0.06], [0, 0.32]]) dot(g, x, y, 0.17); line(g, 0.07, [0, -0.3], [0.08, -0.62]); },
};
// ------------------------------------------------------------------------------------------------ the pictures: shape of the plate, border, drawing
const SHAPE = { // outline in -1..1, as many corners as its post
  tri: Array.from({ length: 3 }, (_, k) => [Math.sin(k * TAU / 3), -Math.cos(k * TAU / 3)]), ceda: Array.from({ length: 3 }, (_, k) => [Math.sin(k * TAU / 3 + PI), -Math.cos(k * TAU / 3 + PI)]), circ: Array.from({ length: 16 }, (_, k) => [Math.sin(k * TAU / 16), -Math.cos(k * TAU / 16)]), octo: Array.from({ length: 8 }, (_, k) => [Math.sin((k + 0.5) * TAU / 8), -Math.cos((k + 0.5) * TAU / 8)]), rombo: [[0, -1], [1, 0], [0, 1], [-1, 0]], cuad: [[-0.86, -0.86], [0.86, -0.86], [0.86, 0.86], [-0.86, 0.86]],
};
const SIGNS = {
  stop: ['octo', 'STOP'], ceda: ['ceda'], prioridad: ['rombo'], prohibido: ['circ', 'no'], noaparcar: ['circ', 'na'], noparar: ['circ', 'np'],
  l30: ['circ', 30], l40: ['circ', 40], l50: ['circ', 50], l70: ['circ', 70], l60: ['circ', 60], l80: ['circ', 80], l100: ['circ', 100], l130: ['circ', 130], l120: ['circ', 120], fin: ['circ', 'fin'], noadelantar: ['circ', 'x', 'coches'], nogiro: ['circ', 'x', 'giro'], nocamion: ['circ', 'x', 'camion'], nonadar: ['circ', 'x', 'nada'], noperro: ['circ', 'x', 'perro'], recto: ['circ', 'b', 'recto'], derecha: ['circ', 'b', 'derecha'],
  ...Object.fromEntries(['exclama', 'curvaD', 'curvaI', 'curvas', 'baja', 'ninos', 'obras', 'viento', 'piedras', 'cabra', 'muelle', 'avion', 'badén', 'resbala', 'luces', 'cruce', 'estrecha'].map((k) => ['t_' + k, ['tri', k === 'obras' ? 'y' : 'w', k]])),
  peatones: ['cuad', 'paso'], hospital: ['cuad', 'b', 'h'], parking: ['cuad', 'b', 'p'], info: ['cuad', 'b', 'i'], taxis: ['cuad', 'b', 'taxi'], gasolina: ['cuad', 'b', 'surtidor'], taller: ['cuad', 'b', 'llave'], camping: ['cuad', 'b', 'tienda'], mirador: ['cuad', 'b', 'foto'], playa: ['cuad', 'b', 'sombrilla'], barco: ['cuad', 'b', 'barco'], radar: ['cuad', 'radar'], chevron: ['cuad', 'chev'], sirena: ['cuad', 'm', 'sirena'],
};
// destinations: id -> [text, colour, pictogram, place or point]
const BROWN = '#7a4a24', GREEN = '#1c6b46';
const DEST = {
  centro: ['Centro', BLUE, 'torres', 'downtown'], playa: ['Playa Coral', BROWN, 'sombrilla', 'beach'], puerto: ['Puerto de Carga', BLUE, 'grua', 'port'], aeropuerto: ['Aeropuerto', BLUE, 'avion', 'terminal'], salinas: ['Las Salinas', BLUE, 'sal', 'salinas'], isla: ['Isla Candela', BROWN, 'sirena', { x: 470, z: CAYO.bridgeZ }], hospital: ['Hospital', RED, 'h', 'hospital'], policia: ['Comisaría', BLUE, 'policia', 'policeStation'],
  altamira: ['Altamira', BLUE, 'casas', 'villas'], parque: ['Parque Laguna', BROWN, 'arbol', 'park'], muelle: ['Muelle del Sol', BROWN, 'barco', 'pier'], taller: ['Taller Quintana', BLUE, 'llave', 'garage'], oeste: ['Autopista Oeste', GREEN, 'autopista', { x: -560, z: 0 }], norte: ['Autopista Norte', GREEN, 'autopista', { x: 0, z: -560 }],
  pueblo: ['Pueblo Blanco', BLUE, 'casas', 'pueblo'], puertoIsla: ['Puerto', BLUE, 'barco', 'puertoIsla'], faro: ['Faro', BROWN, 'faro', 'faro'], camping: ['Camping', BROWN, 'tienda', 'camping'], cala: ['La Cala', BROWN, 'sombrilla', 'bar'], vinas: ['Las Viñas', BROWN, 'uva', { x: 856, z: 450 }], ciudad: ['Puerto Palmera', BLUE, 'torres', { x: 560, z: CAYO.bridgeZ }],
  almendros: ['Los Almendros', BLUE, 'surtidor', 'areaServicio'], aldana: ['Pista Aldana', BROWN, 'autopista', 'pista'], masia: ['Masía Quintana', BROWN, 'uva', 'masia'], penaluz: ['Peñaluz', BLUE, 'casas', 'penaluz'], trigalejo: ['Trigalejo', BLUE, 'casas', 'trigalejo'],
};
const BIGS = { puente: ['PUENTE DE LAS SIRENAS', BROWN, 'sirena'], bienvenida: ['PUERTO PALMERA', BLUE, 'torres'] };

let RECTS = null, STREETS = [];
/** Paint of every face. Returns the material; call it once per world, before signs(). `names` = names of the streets. */
export function signMaterial(names, low) {
  STREETS = [...new Set(names)]; RECTS = {}; const cv = document.createElement('canvas'); cv.width = AW; cv.height = AH; const g = cv.getContext('2d'); let x = 0, y = 0, rh = 0;
  const room = (id, w, h) => { if (x + w > AW) { x = 0; y += rh + 4; rh = 0; } if (y + h > AH) console.warn('[senales] atlas lleno', id); const r = [x, y, w, h]; RECTS[id] = [x / AW, 1 - (y + h) / AH, (x + w) / AW, 1 - y / AH]; x += w + 4; rh = Math.max(rh, h); return r; };
  const poly = (pts, k, hex) => { g.fillStyle = hex; g.beginPath(); pts.forEach(([a, b], i) => (i ? g.lineTo(a * k, b * k) : g.moveTo(a * k, b * k))); g.closePath(); g.fill(); }, pic = (id, k, hex, oy = 0) => { g.save(); g.translate(0, oy); g.scale(k, k); g.fillStyle = g.strokeStyle = hex; g.lineJoin = 'round'; g.textBaseline = 'middle'; PIC[id](g); g.restore(); };
  for (const id in SIGNS) {
    const [sh, a, b] = SIGNS[id], [px, py] = room(id, C, C), P = SHAPE[sh], bar = (t, hex) => { g.save(); g.rotate(t); g.fillStyle = hex; g.fillRect(-0.86, -0.08, 1.72, 0.16); g.restore(); }; g.save(); g.beginPath(); g.rect(px, py, C, C); g.clip(); g.translate(px + C / 2, py + C / 2); g.scale(C / 2 - 1, C / 2 - 1); g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineCap = 'butt';
    if (sh === 'octo') { poly(P, 1, WHITE); poly(P, 0.93, RED); g.fillStyle = WHITE; g.font = F(0.72); g.fillText(a, 0, 0.05); }
    else if (sh === 'ceda') { poly(P, 1, RED); poly(P, 0.6, WHITE); }
    else if (sh === 'rombo') { poly(P, 1, WHITE); poly(P, 0.93, INK); poly(P, 0.88, WHITE); poly(P, 0.64, '#f2b91d'); }
    else if (sh === 'tri') { poly(P, 1, RED); poly(P, 0.7, a === 'y' ? '#f7c52b' : WHITE); pic(b, 0.41, INK, 0.1); }
    else if (sh === 'circ') {
      if (a === 'no') { poly(P, 1, WHITE); poly(P, 0.95, RED); g.fillStyle = WHITE; g.fillRect(-0.66, -0.16, 1.32, 0.32); }
      else if (a === 'na' || a === 'np') { poly(P, 1, RED); poly(P, 0.8, BLUE); bar(PI / 4, RED); if (a === 'np') bar(-PI / 4, RED); }
      else if (a === 'b') { poly(P, 1, WHITE); poly(P, 0.94, BLUE); pic(b, 0.78, WHITE); }
      else if (a === 'fin') { poly(P, 1, '#c9c9c4'); poly(P, 0.93, WHITE); for (const k of [-0.2, 0, 0.2]) { g.save(); g.rotate(-PI / 4); g.fillStyle = INK; g.fillRect(-0.9, k - 0.04, 1.8, 0.07); g.restore(); } }
      else { poly(P, 1, RED); poly(P, 0.79, WHITE); if (a === 'x') { pic(b, 0.6, INK); if (b !== 'coches') bar(PI / 4, RED); } else { g.fillStyle = INK; g.font = F(a > 99 ? 0.8 : 1.02); g.fillText(String(a), 0, 0.06); } }
    } else {
      poly(P, 1, WHITE);
      if (a === 'paso') { poly(P, 0.94, BLUE); g.fillStyle = WHITE; g.save(); g.scale(0.72, 0.72); g.beginPath(); g.moveTo(0, -0.95); g.lineTo(0.98, 0.82); g.lineTo(-0.98, 0.82); g.fill(); g.restore(); pic('peatones', 0.46, INK, 0.14); }
      else if (a === 'chev') { poly(P, 0.96, INK); g.strokeStyle = WHITE; for (const k of [-0.42, 0.3]) line(g, 0.3, [k - 0.2, -0.86], [k + 0.36, 0], [k - 0.2, 0.86]); }
      else if (a === 'radar') { poly(P, 0.94, BLUE); pic('foto', 0.62, WHITE, -0.2); g.fillStyle = WHITE; g.font = F(0.42); g.fillText('RADAR', 0, 0.56); }
      else { poly(P, 0.94, a === 'm' ? BROWN : BLUE); pic(b, 0.72, WHITE); }
    }
    g.restore();
  }
  const strip = (id, text, bg, w, h, p, px) => { const [a, b] = room(id, w, h); g.fillStyle = WHITE; g.fillRect(a, b, w, h); g.fillStyle = bg; g.fillRect(a + 2, b + 2, w - 4, h - 4); let l = 12; if (p) { g.save(); g.translate(a + h * 0.62, b + h / 2); g.scale(h * 0.4, h * 0.4); g.fillStyle = g.strokeStyle = WHITE; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.beginPath(); PIC[p](g); g.restore(); l = h * 1.18; } g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillStyle = WHITE; let q = px; g.font = F(q); while (g.measureText(text).width > w - l - 10 && q > 12) g.font = F(--q); g.fillText(text, a + l, b + h / 2 + 2); };
  for (const id in DEST) strip('d_' + id, DEST[id][0], DEST[id][1], 280, 48, DEST[id][2], 36); for (const id in BIGS) strip('b_' + id, BIGS[id][0], BIGS[id][1], 500, 70, BIGS[id][2], 46);
  [['izq', -HP], ['rec', 0], ['der', HP]].forEach(([id, a]) => { for (const [c, hex] of [['b', BLUE], ['m', BROWN], ['v', GREEN], ['r', RED]]) { const [px, py] = room('f_' + id + c, 48, 48); g.fillStyle = WHITE; g.fillRect(px, py, 48, 48); g.fillStyle = hex; g.fillRect(px + 2, py + 2, 44, 44); g.save(); g.translate(px + 24, py + 24); g.rotate(a); g.fillStyle = WHITE; g.fillRect(-4, -4, 8, 20); g.beginPath(); g.moveTo(0, -18); g.lineTo(14, 0); g.lineTo(-14, 0); g.fill(); g.restore(); } });
  for (const n of STREETS) strip('c_' + n, n, '#123c6b', 220, 34, null, 25);
  const map = new THREE.CanvasTexture(cv); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = low ? 2 : 8; map.generateMipmaps = true; map.minFilter = THREE.LinearMipmapLinearFilter;
  // a sign gives back the light it gets: a little of its own at night, like the real sheeting
  return new THREE.MeshLambertMaterial({ map, emissiveMap: map, emissive: 0xffffff, emissiveIntensity: 0, vertexColors: true, alphaTest: 0.5 });
}

// ------------------------------------------------------------------------------------------------ placing them
const POST = '#8f979c', BACK = '#7d868b', R = 0.4;
function posts(K) {
  const { Template, M4 } = K, T = {}, plate = (t, sh, y, r) => { const s = new THREE.Shape(); SHAPE[sh].forEach(([a, b], i) => (i ? s.lineTo(-a * r, -b * r) : s.moveTo(-a * r, -b * r))); return t.add(new THREE.ShapeGeometry(s), M4(0, y, 0.035, 0, PI, 0), BACK); };
  for (const sh in SHAPE) { const t = new Template().add(new THREE.CylinderGeometry(0.032, 0.032, 2.85, 5, 1, true), M4(0, 1.425, 0), POST); T[sh] = plate(t, sh, 2.5, R); }
  T.calle = new Template().add(new THREE.CylinderGeometry(0.035, 0.045, 3.0, 6, 1, true), M4(0, 1.5, 0), '#23343f').add(new THREE.SphereGeometry(0.07, 6, 4), M4(0, 3.03, 0), '#d8b25a');
  for (const n of [1, 2, 3, 4]) { const t = new Template(), h = n * 0.44, w = 2.6; for (const s of [-1, 1]) t.add(new THREE.CylinderGeometry(0.05, 0.05, 2.25 + h, 6, 1, true), M4(s * 0.95, (2.25 + h) / 2, -0.05), POST); T['panel' + n] = t.add(new THREE.BoxGeometry(w, h, 0.05), M4(0, 2.2 + h / 2, 0), BACK); }
  return T;
}

export function signs(W, K) {
  const { M_PROP, Bucket, MAT, CURB, Template, M4 } = K, T = posts(K), low = W.G.settings.quality === 'low', put = [], count = {}, grid = new Map(), cellOf = (x, z) => Math.floor(x / 20) * 4096 + Math.floor(z / 20);
  for (const c of W.colliders) { if (c.maxX - c.minX > 260 || c.maxZ - c.minZ > 260) continue; for (let i = Math.floor(c.minX / 20); i <= Math.floor(c.maxX / 20); i++) for (let j = Math.floor(c.minZ / 20); j <= Math.floor(c.maxZ / 20); j++) { const k = i * 4096 + j; let l = grid.get(k); if (!l) grid.set(k, l = []); l.push(c); } }
  const doors = (W.doors || []).filter((d) => d.x !== undefined), pumps = W.pumps || [];
  // room for a post: not on the tarmac, not inside or against anything, not before a door or a pump, not next to another sign
  const free = (x, z, r = 0.45, apart = 4) => {
    const s = W._rast(x, z); if (s === 1 || s === 4 || s === 255) return false; const y = W.terrainHeight(x, z);
    for (const c of grid.get(cellOf(x, z)) || []) if (x > c.minX - r && x < c.maxX + r && z > c.minZ - r && z < c.maxZ + r && (c.y0 || 0) < y + 3 && c.h > y + 0.1) return false;
    for (const d of doors) if (Math.abs(d.x - x) < 2.6 && Math.abs(d.z - z) < 2.6) return false; for (const p of pumps) if (Math.abs(p.x - x) < 6 && Math.abs(p.z - z) < 6) return false;
    for (const q of put) if (Math.abs(q[0] - x) < apart && Math.abs(q[1] - z) < apart) return false; return true;
  };
  const bucket = (x, z) => { const k = `s${Math.floor(x / 150)},${Math.floor(z / 150)}`; let b = W._buckets.get(k); if (!b) { b = new Bucket({ uv: true, tile: false, sway: false }); b.mat = MAT; b.cell = -1; b.tier = 0; W._buckets.set(k, b); } return b; };
  // one face looking towards `rot`; lx to the right of who reads it
  const face = (rec, id, x, y, z, rot, lx, w, h, off = 0.05, flip = false) => {
    const r = RECTS[id]; if (!r) return; const B = bucket(x, z), v0 = B.nv, nx = Math.sin(rot), nz = Math.cos(rot), rx = nz, rz = -nx, cx = x + rx * lx + nx * off, cz = z + rz * lx + nz * off, a = w / 2; if (rec) W._recSeg(B, v0); B.color('#ffffff');
    B.quad(cx - rx * a, y - h / 2, cz - rz * a, cx + rx * a, y - h / 2, cz + rz * a, cx + rx * a, y + h / 2, cz + rz * a, cx - rx * a, y + h / 2, cz - rz * a, flip ? r[2] : r[0], r[1], flip ? r[0] : r[2], r[3]); if (rec) W._recSegEnd(B);
  };
  const ground = (x, z) => W.terrainHeight(x, z) + (x < 470 && W._rast(x, z) === 2 ? CURB : 0), begin = (x, z, kind = 'senal') => { put.push([x, z]); return W._propBegin(kind, x, z); };
  const sign = (id, x, z, rot, o = {}) => { // o.under: second plate below; o.flip: mirrored
    if (!o.force && !free(x, z, 0.45, o.apart)) return false; const sh = SIGNS[id][0], y = o.y ?? ground(x, z), rec = begin(x, z); W.tpl(T[sh], x, y, z, rot); face(rec, id, x, y + 2.5, z, rot, 0, R * 2, R * 2, 0.05, o.flip); if (o.under) face(rec, o.under, x, y + 1.92, z, rot, 0, 0.8, 0.8 * 0.17); W._propEnd(rec, 0.07, y + 2.9); count[id] = (count[id] || 0) + 1; return true;
  };
  const ways4 = { izq: 'izq', rec: 'rec', der: 'der' }, tone = { [BLUE]: 'b', [BROWN]: 'm', [GREEN]: 'v', [RED]: 'r' };
  const panel = (rows, x, z, rot, o = {}) => { // rows: [[destination, exit], ...] from the top
    if (!rows.length || !o.force && !free(x, z, 1.1, 6)) return false; const n = Math.min(4, rows.length), y = o.y ?? ground(x, z), rec = begin(x, z, 'panel'); W.tpl(T['panel' + n], x, y, z, rot);
    for (let i = 0; i < n; i++) { const [d, e] = rows[i], h = y + 2.2 + (n - i - 0.5) * 0.44, left = e === 'izq'; face(rec, 'f_' + ways4[e] + tone[DEST[d][1]], x, h, z, rot, left ? -1.07 : 1.07, 0.42, 0.42, 0.04); face(rec, 'd_' + d, x, h, z, rot, left ? 0.22 : -0.22, 2.12, 0.42, 0.04); }
    W._propEnd(rec, 1.0, y + 2.3 + n * 0.44); count.panel = (count.panel || 0) + 1; return true;
  };
  // where to go from (x, z) when travelling towards h: up to n destinations, spread over the exits, the nearest first
  const exits = (x, z, h, ids, n, can) => { const L = []; for (const id of ids) { const q = DEST[id][3], p = typeof q === 'string' ? W.places[q] : q; if (!p) continue; const dx = p.x - x, dz = p.z - z, d = Math.hypot(dx, dz); if (d < 70) continue; let a = Math.atan2(dx, dz) - h; a = Math.atan2(Math.sin(a), Math.cos(a)); if (Math.abs(a) > 2.2) continue; const e = Math.abs(a) < 0.62 ? 'rec' : a > 0 ? 'izq' : 'der'; if (!can(e)) continue; L.push([id, e, d]); } L.sort((p, q) => p[2] - q[2]); const out = []; for (const e of ['rec', 'izq', 'der']) { const q = L.find((v) => v[1] === e); if (q) out.push(q); } for (const q of L) if (out.length < n && !out.includes(q)) out.push(q); const O = { rec: 0, izq: 1, der: 2 }; return out.slice(0, n).sort((p, q) => O[p[1]] - O[q[1]]); };

  // ---- the city, the south and the airport: every approach to every crossing, and the stretches between them
  const N = W.nodes, city = W.roads.filter((r) => Math.max(r.ax, r.bx) < 465 && !N[r.a].campo && !N[r.b].campo), at = new Map(N.map((n) => [n.id, []])), width = (r) => r.width; for (const r of city) { at.get(r.a).push(r); at.get(r.b).push(r); }
  const ids = Object.keys(DEST).slice(0, 14), schools = [[-240, 160], [80, -160], [-400, 640]], near = (x, z, p, d) => p && Math.hypot(p.x - x, p.z - z) < d, P = W.places;
  for (const r of city) for (const dir of [1, -1]) {
    const from = N[dir > 0 ? r.a : r.b], to = N[dir > 0 ? r.b : r.a], dx = Math.sign(to.x - from.x), dz = Math.sign(to.z - from.z), h = Math.atan2(dx, dz), rx = -Math.cos(h), rz = Math.sin(h), L = Math.hypot(to.x - from.x, to.z - from.z), hw = r.width / 2, rot = h + PI, big = r.width >= 18, ring = r.width >= 20, port = (r.az + r.bz) / 2 < -390, air = (r.az + r.bz) / 2 > 725;
    const spot = (s, off = 0.85) => [from.x + dx * s + rx * (hw + off), from.z + dz * s + rz * (hw + off)], a0 = (dx ? from.wx : from.wz) / 2, a1 = L - (dx ? to.wx : to.wz) / 2, seed = hsh(from.id * 7 + dir, to.id), try1 = (id, s, o) => { for (const k of [0, 1.6, -1.6, 3.2, -3.2]) for (const off of [0.85, 1.5]) { const [x, z] = spot(s + k, off); if (s + k < a0 + 1 || s + k > a1 - 1) continue; if (sign(id, x, z, rot, o)) return true; } return false; };
    if (a1 - a0 < 16) continue; const T3 = at.get(to.id), arms = T3.length, wide = T3.some((q) => q.axis !== r.axis && width(q) >= 18);
    // who gives way
    if (arms >= 3 && !to.hasLight) { const cross = T3.filter((q) => q.axis !== r.axis), stem = arms === 3 && cross.length === 2; if (stem || wide || arms === 4 && r.axis === 'x') try1(seed < 0.55 ? 'stop' : 'ceda', a1 - 1.4); else if (seed > 0.3) try1('prioridad', a1 - 9); if (seed > 0.6) try1('peatones', a1 - 5.4); }
    else if (to.hasLight && L > 60 && (big || seed < 0.22)) try1('t_luces', a1 - 26);
    else if (arms === 2 && T3.some((q) => q.axis !== r.axis)) { const o = T3.find((q) => q !== r), k = N[o.a === to.id ? o.b : o.a], side = (k.x - to.x) * rx + (k.z - to.z) * rz; try1(side > 0 ? 't_curvaD' : 't_curvaI', a1 - 24); }
    // limits: 120 on the ring, 80 on the avenues, 50 or 30 in the streets
    const school = schools.some(([x, z]) => near(x, z, { x: (from.x + to.x) / 2, z: (from.z + to.z) / 2 }, 60)), hosp = near((from.x + to.x) / 2, (from.z + to.z) / 2, P.hospital, 60); if (big || school || hosp || seed > 0.45) try1(ring ? 'l120' : big ? 'l80' : school || hosp ? 'l30' : 'l50', a0 + 9);
    if (school) try1('t_ninos', a0 + 15); if (hosp) try1('hospital', a0 + 22);
    // what this stretch has that others do not
    const pool = port ? ['t_muelle', 't_obras', 'nocamion', 'noparar'] : air ? ['t_avion', 'noparar', 'taxis', 'parking', 't_avion'] : ring ? ['noparar', 't_viento', 'noadelantar', 't_resbala'] : big ? ['noaparcar', 'nogiro', 'noparar', 'taxis', 't_obras', 'noadelantar'] : ['noaparcar', 'parking', 't_badén', 'noaparcar', 't_estrecha', 'nocamion', 't_cruce', 'recto', 'noperro', 't_exclama'];
    if (L > 60) try1(pool[Math.floor(hsh(to.id, from.id + 9) * pool.length)], (a0 + a1) / 2 - 6); if (L > 110) try1(pool[Math.floor(hsh(to.id + 3, from.id) * pool.length)], a0 + (a1 - a0) * 0.72);
    // services at hand
    for (const [id, l] of [['gasolina', ['gas1', 'gas2', 'gas3', 'gas4', 'gas5']], ['taller', ['garage', 'taller2', 'taller3', 'sprayShop']], ['info', ['policeStation', 'cinema', 'club', 'pier']], ['playa', ['beach']], ['barco', ['marina', 'port']]]) for (const k of l) { const p = P[k]; if (!p) continue; const s = (p.x - from.x) * dx + (p.z - from.z) * dz, o = Math.abs((p.x - from.x) * rx + (p.z - from.z) * rz); if (s > a0 + 20 && s < a1 + 10 && o < (id === 'playa' || id === 'barco' ? 130 : 34)) try1(id, s - 18); }
    for (const q of K.radars || []) if (q[0] === r.axis && Math.abs((r.axis === 'z' ? r.ax : r.az) - q[1]) < 1) { const s = r.axis === 'z' ? (q[2] - from.z) * dz : (q[2] - from.x) * dx; if (s > a0 + 6 && s < a1) try1('radar', Math.max(a0 + 13, s - 26)); }
    // boards with places, before the crossings of the wide roads
    if (big && arms >= 3 && L > 70) { const can = (e) => T3.some((q) => { if (q === r) return false; const k = N[q.a === to.id ? q.b : q.a], u = (k.x - to.x) * dx + (k.z - to.z) * dz, v = (k.x - to.x) * rx + (k.z - to.z) * rz; return e === 'rec' ? u > 1 : e === 'der' ? v > 1 : v < -1; }), rows = exits(to.x, to.z, h, ids, 4, can); for (const k of [38, 34, 42, 30, 46]) { const [x, z] = spot(a1 - k, 1.75); if (panel(rows, x, z, rot)) break; } }
  }
  // names of the streets: a post in one corner of each crossing with a plate along each street, read from both sides
  for (const n of N) { const q = at.get(n.id); if (!q || q.length < 2) continue; const X = q.find((r) => r.axis === 'x'), Z = q.find((r) => r.axis === 'z'); if (!X || !Z) continue;
    for (const [sx, sz] of [[1, 1], [-1, -1], [1, -1], [-1, 1]]) { const x = n.x + sx * (n.wx / 2 + 2.6), z = n.z + sz * (n.wz / 2 + 2.6); if (W._rast(x, z) !== 2 || !free(x, z, 0.5, 2.5)) continue; const y = ground(x, z), rec = begin(x, z); W.tpl(T.calle, x, y, z, 0); for (const [r, h, a] of [[X, 2.82, 0], [Z, 2.58, HP]]) for (const b of [0, PI]) face(rec, 'c_' + r.name, x, y + h, z, a + b, 0, 1.42, 0.22, 0.045); W._propEnd(rec, 0.08, y + 3); count.calles = (count.calles || 0) + 1; break; } }
  // gantries over the ring road
  const gantry = (x, z, axis, half) => { const X = axis === 'x', put1 = (u0, y0, v0, u1, y1, v1) => (X ? W.pbox(x + v0, y0, z + u0, x + v1, y1, z + u1, POST) : W.pbox(x + u0, y0, z + v0, x + u1, y1, z + v1, POST)); for (const s of [-1, 1]) { const u = s * (half + 0.7); put1(u - 0.16, 0, -0.16, u + 0.16, 7.4, 0.16); W.collider(X ? x - 0.25 : x + u - 0.25, X ? z + u - 0.25 : z - 0.25, X ? x + 0.25 : x + u + 0.25, X ? z + u + 0.25 : z + 0.25, 7.4); } for (const y of [6.1, 7.2]) put1(-half - 0.7, y, -0.09, half + 0.7, y + 0.16, 0.09);
    for (const d of [1, -1]) { const h = X ? d * HP : d > 0 ? 0 : PI, rx = -Math.cos(h), rz = Math.sin(h), rows = exits(x, z, h, ids, 3, () => true), cx = x + rx * half * 0.5, cz = z + rz * half * 0.5; rows.forEach(([id, e], i) => { const y = 7.2 - i * 0.78; face(null, 'f_' + e + tone[DEST[id][1]], cx, y, cz, h + PI, e === 'izq' ? -2.2 : 2.2, 0.74, 0.74, 0.2); face(null, 'd_' + id, cx, y, cz, h + PI, e === 'izq' ? 0.4 : -0.4, 4.3, 0.74, 0.2); }); const w = 5.3, H = rows.length * 0.78 + 0.1, b = [cx - rz * 0 - w / 2 * Math.abs(rx), cz - w / 2 * Math.abs(rz)], t = 0.12; const y1 = 7.2 + 0.44; if (X) W.pbox(cx - t, y1 - H, cz - w / 2, cx + t, y1, cz + w / 2, BACK); else W.pbox(cx - w / 2, y1 - H, cz - t, cx + w / 2, y1, cz + t, BACK); count.porticos = (count.porticos || 0) + 1; } };
  for (const [x, z, a] of [[-560, -200, 'z'], [-560, 200, 'z'], [-200, -560, 'x'], [200, -560, 'x'], [-360, 560, 'x'], [-40, 560, 'x'], [280, 560, 'x']]) { const r = city.find((q) => q.axis === a && q.width >= 20 && (a === 'z' ? Math.abs(q.ax - x) < 1 && z > Math.min(q.az, q.bz) && z < Math.max(q.az, q.bz) : Math.abs(q.az - z) < 1 && x > Math.min(q.ax, q.bx) && x < Math.max(q.ax, q.bx))); if (r) { const m = a === 'z' ? [x, (r.az + r.bz) / 2 + 9] : [(r.ax + r.bx) / 2 + 9, z]; gantry(m[0], m[1], a, r.width / 2); } }
  // the promenade: what one may and may not do on the beach
  for (let z = -360, i = 0; z < 700; z += 46, i++) for (const k of [0, 3, -3, 6]) if (sign(['playa', 'noperro', 'nonadar', 'info'][i % 4], 401, z + k, -HP)) break;

  // ---- the bridge
  const BR = CAYO.bridgeZ, deck = (id, x, east, o) => sign(id, x, BR + (east ? 6.35 : -6.35), east ? -HP : HP, { force: true, y: W.terrainHeight(x, BR), ...o });
  for (const [x, e, id] of [[486, 1, 'l50'], [520, 1, 't_viento'], [576, 1, 'noadelantar'], [664, 1, 'fin'], [676, 0, 'l50'], [646, 0, 't_viento'], [566, 0, 'noadelantar'], [478, 0, 'fin'], [597, 1, 'mirador'], [597, 0, 'mirador']]) deck(id, x, e);
  panel([['isla', 'rec']], 462, BR + 7.6, -HP); panel(exits(385, BR, -HP, ids, 4, () => true), 418, BR - 7.8, HP);

  // ---- Isla Candela: its roads bend and climb, so the signs come from the line of each road
  for (const w of ways()) {
    if (w.k !== 'road') continue; const Q = w.pts, S = w.s, n = Q.length, off = w.hw + w.sh + 0.55, idx = (d) => { let i = 0; while (i < n - 2 && S[i + 1] < d) i++; return i; }, dirAt = (i) => Math.atan2(Q[Math.min(n - 1, i + 1)][0] - Q[Math.max(0, i - 1)][0], Q[Math.min(n - 1, i + 1)][1] - Q[Math.max(0, i - 1)][1]), turn = (a, b) => { const d = dirAt(b) - dirAt(a); return Math.atan2(Math.sin(d), Math.cos(d)); };
    const side = (id, d, back, o = {}) => { if (d < 9 || d > w.len - 9) return false; for (const k of [0, 2.5, -2.5, 5, -5]) { const i = idx(d + k), h = dirAt(i) + (back ? PI : 0), s = o.left ? -1 : 1, x = Q[i][0] - Math.cos(h) * off * s, z = Q[i][1] + Math.sin(h) * off * s; if (W._rast(x, z) === 1) continue; if (sign(id, x, z, h + PI, o)) return true; } return false; };
    side('l40', 17, false); side('l40', w.len - 17, true); if (w.b) { side('ceda', w.len - 10, false); side('t_cruce', w.len - 34, false); } if (w.a) { side('ceda', 10, true); side('t_cruce', 34, true); }
    // sharp bends: a warning before them from each side, arrows along the outside
    for (let d = 24; d < w.len - 24; d += 5) { const i = idx(d), a = turn(idx(d - 13), idx(d + 13)); if (Math.abs(a) < 0.72) continue; const r = a < 0; side(r ? 't_curvaD' : 't_curvaI', d - 34, false); side(r ? 't_curvaI' : 't_curvaD', d + 34, true); for (const k of [-7, 0, 7]) { const j = idx(d + k), h = dirAt(j), s = r ? -1 : 1, x = Q[j][0] - Math.cos(h) * off * s, z = Q[j][1] + Math.sin(h) * off * s; if (W._rast(x, z) !== 1) sign('chevron', x, z, h + PI + (r ? -0.5 : 0.5) * 0.6, { flip: !r, apart: 3 }); } d += 26; }
    // slopes, and what lives beside the road
    for (let d = 30; d < w.len - 40; d += 55) { const i = idx(d), j = idx(d + 30), g = (Q[j][2] - Q[i][2]) / 30; if (g < -0.07) side('t_baja', d, false); else if (g > 0.07) side('t_baja', d + 30, true); }
    const ex = { 'Camino de las Viñas': ['t_cabra', 't_curvas'], 'Paseo de la Cala': ['playa', 'camping', 't_cabra', 't_curvas', 'mirador', 't_piedras'], 'Bajada del Puerto': ['t_muelle', 'peatones', 'barco'] }[w.name] || ['t_piedras', 't_curvas', 't_cabra', 't_viento', 'mirador']; ex.forEach((id, k) => { const d = w.len * (k + 0.7) / (ex.length + 0.4); side(id, d, k % 2 === 1); if (w.len > 150) side(ex[(k + 1) % ex.length], d + 22, k % 2 === 0); });
  }
  // ---- La Comarca: gantries and limits on the motorway, warnings on the country roads
  T.portico = new Template(); for (const u of [-1, 1]) T.portico.add(new THREE.BoxGeometry(0.34, 7.6, 0.34), M4(u * 16.4, 3.8, 0), POST); for (const y of [6.1, 7.4]) T.portico.add(new THREE.BoxGeometry(32.8, 0.16, 0.16), M4(0, y, 0), POST); for (let u = -15; u <= 15; u += 2) T.portico.add(new THREE.BoxGeometry(0.1, 1.3, 0.1), M4(u, 6.75, 0), POST);
  const cids = [...ids, 'almendros', 'aldana', 'masia', 'penaluz', 'trigalejo'];
  for (const w of campoWays()) {
    if (w.k !== 'auto' && w.k !== 'road') continue; const auto = w.k === 'auto', Q = w.pts, S = w.s, n = Q.length, off = auto ? 16.5 : w.hw + w.sh + 0.6, idx = (d) => { let i = 0; while (i < n - 2 && S[i + 1] < d) i++; return i; }, dirAt = (i) => Math.atan2(Q[Math.min(n - 1, i + 1)][0] - Q[Math.max(0, i - 1)][0], Q[Math.min(n - 1, i + 1)][1] - Q[Math.max(0, i - 1)][1]);
    const side = (id, d, back) => { for (const k of [0, 4, -4, 9, -9]) { if (d + k < 12 || d + k > w.len - 12) continue; const i = idx(d + k), h = dirAt(i) + (back ? PI : 0), x = Q[i][0] - Math.cos(h) * off, z = Q[i][1] + Math.sin(h) * off; if (sign(id, x, z, h + PI)) return true; } return false; };
    // the limit of each stretch, where it begins and again on the way, in both directions
    (w.lim || []).forEach(([s0, k], i) => { const s1 = w.lim[i + 1]?.[0] ?? w.len, id = k ? 'l' + k : 'fin'; for (let d = s0 + (i ? 3 : 32); d < s1 - 12; d += 240) side(id, d, false); for (let d = s1 - (w.lim[i + 1] ? 3 : 32); d > s0 + 12; d -= 240) side(id, d, true); });
    const L = auto ? ['t_cruce', 'noparar', 't_viento', 'gasolina', 't_curvas', 'chevron'] : w.len < 150 ? ['peatones', 't_ninos'] : ['t_curvas', 't_cabra', 'noadelantar', 't_piedras'], gap = auto ? 90 : 62; for (let d = 26, k = 0; d < w.len - 20; d += gap, k++) { if (L[k % L.length] !== 'radar') side(L[k % L.length], d, false); const e = L[(k + 3) % L.length]; if (e !== 'radar') side(e, d + gap * 0.5, true); }
    side(auto ? 't_cruce' : 'ceda', w.len - (auto ? 70 : 24), false); side(auto ? 't_cruce' : 'ceda', auto ? 70 : 24, true);
    if (!auto) continue; for (let d = w.len < 200 ? w.len * 0.5 : 130; d < w.len - 50; d += 230) { const i = idx(d), [x, z] = Q[i], y = W.terrainHeight(x, z); if (W._rast(x, z) !== 1 || inTunnel(x, z) || Math.hypot(x - PEAJE.x, z - PEAJE.z) < 45) continue; const h0 = dirAt(i); W.tpl(T.portico, x, y, z, h0);
      for (const u of [-1, 1]) { const px = x + Math.cos(h0) * 16.4 * u, pz = z - Math.sin(h0) * 16.4 * u; W.collider(px - 0.25, pz - 0.25, px + 0.25, pz + 0.25, y + 7.6, { y0: y - 1 }); }
      for (const b of [0, PI]) { const h = h0 + b, cx = x - Math.cos(h) * 7.6, cz = z + Math.sin(h) * 7.6, X = x + Math.sin(h) * 200, Z = z + Math.cos(h) * 200; exits(X, Z, h, cids, 3, (e) => e === 'rec').concat(exits(X, Z, h, cids, 1, (e) => e !== 'rec')).slice(0, 3).forEach(([id, e], j) => { const Y = y + 7.5 - j * 0.78; face(null, 'f_' + e + tone[DEST[id][1]], cx, Y, cz, h + PI, e === 'izq' ? -2.2 : 2.2, 0.74, 0.74, 0.2); face(null, 'd_' + id, cx, Y, cz, h + PI, e === 'izq' ? 0.44 : -0.44, 4.4, 0.74, 0.2); }); } }
  }
  const isl = ['pueblo', 'puertoIsla', 'faro', 'camping', 'cala', 'vinas', 'ciudad']; for (const [x, z, h] of [[724.4, BR + 6.5, HP], [711.5, BR + 12, PI], [708.5, BR - 13, 0], [809, 514.6, HP], [823.4, 501, -HP], [807.4, 497, 0], [815.4, 381, PI], [829.5, 365.4, -HP]]) for (const k of [0, 2, -2, 4]) { const X = x + (Math.abs(Math.sin(h)) > 0.5 ? k : 0), Z = z + (Math.abs(Math.cos(h)) > 0.5 ? k : 0); if (panel(exits(X, Z, h, isl, 4, () => true), X, Z, h + PI)) break; }
  if (low) void 0; W.signCount = count; return count;
}
