// SOL ROJO — Puerto Palmera. HUD / UI module.
// Everything the player sees on top of the 3D view: title screen, radar with GPS route,
// money / weapon / wanted / clock, speedometer, subtitles, notifications, help box,
// big cinematic messages, shop modal, full-screen map, pause menu with settings.
// Pure DOM + canvas, styles injected from here. Talks to other modules only through G.
import { LEVELS, OLD_PC, needsReload } from './quality.js';
import { clamp, damp, formatMoney, wrapAngle, TAU } from './util.js';

// ------------------------------------------------------------------------------------------
// constants / data
// ------------------------------------------------------------------------------------------
const C = { sun: '#ff7a3d', pink: '#ff3d8b', cyan: '#2de2e6', gold: '#ffc94a', green: '#5df08a', blue: '#4aa8ff', red: '#ff3b4e' };

const SPEAKER_COLORS = {
  telmo: C.cyan, marisol: C.pink, 'la jefa': C.pink, tito: C.sun, ramos: C.blue, inspector: C.blue,
  radio: '#c9a6ff', policía: C.blue, policia: C.blue, tiburón: '#3de8b0', tiburones: '#3de8b0',
};
const WEAPON_NAMES = { fist: 'Puños', pistol: 'Pistola', smg: 'Subfusil', shotgun: 'Escopeta', rifle: 'Fusil', grenade: 'Granadas', bat: 'Bate', knife: 'Navaja' };
const VEHICLE_NAMES = {
  compact: 'Gato Compacto', sedan: 'Corsario Sedán', sports: 'Relámpago GT', muscle: 'Tronador', taxi: 'Taxi Palmera',
  van: 'Furgón Mulo', police: 'Patrulla PPP', truck: 'Camión Buey', bike: 'Moto Colibrí', suv: 'Terral 4x4', bus: 'Autobús Línea 7',
  avioneta: 'Garza 2', acrobata: 'Libélula', reactor: 'Marabú R', heli: 'Tábano', heliPesado: 'Cachalote',
};
const PLACE_ICONS = {
  safehouse: { kind: 'safehouse', label: 'Piso franco' },
  hospital: { kind: 'hospital', label: 'Hospital' },
  policeStation: { kind: 'police', label: 'Comisaría' },
  gunShop: { kind: 'gun', label: 'Armería Plomo' },
  sprayShop: { kind: 'spray', label: 'Túnel La Espuma' },
  garage: { kind: 'garage', label: 'Taller de Tito' },
  airport: { kind: 'plane', label: 'Aeropuerto Punta Garza' },
  club: { kind: 'club', label: 'La Medusa Eléctrica' },
  aeroclub: { kind: 'prop', label: 'Aeroclub Garza' },
  heliport: { kind: 'heli', label: 'Helipuerto' },
  marina: { kind: 'boat', label: 'Embarcadero del Sol' },
  faro: { kind: 'light', label: 'Faro de Cayo Faro' },
  ...Object.fromEntries([1, 2, 3, 4, 5, 6, 7, 8].map((i) => ['gas' + i, { kind: 'gas', label: 'Gasolinera Sol' }])),
};
// named places that only matter close up: small label on the big map from zoom 1.3 on
const MINOR_PLACES = /^(terminal|tower|hangar[A-Z]|runway\d+|clubBack|salinas)$/;
// glyph names that any marker may use as its `icon` (missions.markers[].icon), besides one or two letters
const GLYPHS = new Set(['safehouse', 'hospital', 'police', 'gun', 'spray', 'garage', 'ramp', 'shell', 'flag', 'plane', 'prop', 'heli', 'club', 'chute', 'door', 'taxi', 'music', 'boat', 'camera', 'box']);
// colours match the 3D activity markers (missions.js COL) so radar, map, legend and world agree
const ICON_COLORS = { gas: '#ff9a3c', light: '#ffe9a8', safehouse: '#7fe0ff', hospital: '#ffffff', police: '#3d7bff', gun: '#3ddc84', spray: '#3d9bff', garage: C.cyan, mission: '#ffd23f', extra: '#2de2e6', target: C.gold, waypoint: '#c46bff', race: '#ff9f1c', delivery: '#ff3b3b',
  plane: '#e8642a', prop: '#e8642a', heli: '#e8642a', club: '#d8317f', door: '#8a2a4c', chute: '#e8642a', taxi: '#d99a14', music: '#d8317f', boat: '#1f7f9c', camera: '#6a5acd', box: '#a8703a' };
// activity marker letters (missions.markers[].icon) that stand for an icon place: drawn with the place glyph instead
const MARKER_PLACE = { '$': 'gun', P: 'spray', H: 'safehouse' };
const MARKER_KIND = { '$': 'gun', P: 'spray', H: 'safehouse', C: 'race', R: 'delivery', M: 'mission' };
// ambient speakers (police radio, cop barks, passers-by): never queue in front of dialogue
const RADIO_SPEAKERS = /^(central|centralita|radio policial|dispatch)$/i;
const AMBIENT_SPEAKERS = /^(agente|agentes|polic[ií]a|vecin[oa]|transe[uú]nte|peat[oó]n|conductor[a]?|taxista|turista|guardia)$/i;

// weapon silhouettes (viewBox 0 0 120 48)
const WEAPON_SVG = {
  fist: '<path d="M38 14c0-4 3-6 6-6s6 2 6 6v2c0-4 3-6 6-6s6 2 6 6v1c0-4 3-6 6-6s6 2 6 6v2c0-3 3-5 6-5s5 2 5 5v16c0 9-7 15-16 15H52c-8 0-14-6-14-14v-6l-6-4c-3-2-4-6-2-9 2-3 6-3 9-1l-1-1z"/><path d="M50 18v8M62 17v9M74 18v8" stroke="#000" stroke-opacity=".35" stroke-width="2" fill="none"/>',
  pistol: '<path d="M18 12h72l4 3v9H52l-2 3h-6l-4 17H24l6-20h-12z"/><path d="M44 27h8c0 6-3 9-8 9z" fill="none" stroke="currentColor" stroke-width="3"/><rect x="22" y="14" width="62" height="2" fill="#000" fill-opacity=".3"/>',
  smg: '<path d="M8 20l10-4h70v4h20v5H88v4H66l-2 4h-6l-3 13h-11l3-13h-8l-2 4H24l-4-6H8z"/><path d="M58 29h7v17h-7z"/><rect x="26" y="18" width="50" height="2" fill="#000" fill-opacity=".3"/>',
  shotgun: '<path d="M2 24l20-8h16l6 3h72v5H52v4H40l-6 6H20l-6 4H4z"/><rect x="60" y="25" width="30" height="5" rx="2"/><rect x="40" y="18" width="70" height="2" fill="#000" fill-opacity=".3"/>',
  rifle: '<path d="M2 22l18-6h20l4 2h46v3h28v4H90v4H74l-4 2H58l4 12h-10l-5-12h-7l-6 5H22l-4-5H4z"/><path d="M48 8h26v6H48z"/><rect x="56" y="14" width="4" height="4"/><rect x="24" y="19" width="62" height="2" fill="#000" fill-opacity=".3"/>',
  grenade: '<ellipse cx="60" cy="29" rx="14" ry="16"/><path d="M54 10h12v6H54z"/><path d="M66 12c8 0 12 4 12 12" fill="none" stroke="currentColor" stroke-width="3"/><circle cx="50" cy="9" r="4" fill="none" stroke="currentColor" stroke-width="2"/><path d="M47 25h26M47 33h26M60 14v30" stroke="#000" stroke-opacity=".35" stroke-width="2"/>',
  bat: '<path d="M8 28l80-12c10-2 22 0 24 6s-8 10-18 10L12 34z"/>',
  knife: '<path d="M14 24h36v6H14z"/><path d="M50 22l56 2c-8 6-30 8-56 8z"/>',
};


// controls by situation: [action, keyboard, controller, touch]. Keys are split at spaces, "_" stands for a space in a name.
const CONTROLS = [
  ['A pie', [
    ['Moverse', 'W A S D', 'Stick_izq.', 'Joystick'], ['Mirar', 'Ratón', 'Stick_der.', 'Arrastrar'], ['Correr', 'Mayús', 'L3', 'CORRER'], ['Saltar', 'Espacio', 'A', 'SALTO'],
    ['Subir a un vehículo', 'F', 'Y', 'COCHE'], ['Puertas, ascensores, gente', 'G', 'B', 'USAR'], ['Disparar o golpear', 'Clic_izq.', 'RT', 'DISP.'], ['Apuntar', 'Clic_der.', 'LT', 'APUNT.'],
    ['Cambiar de arma', '1-6 Rueda Q E', 'LB RB', 'ARMA'], ['Rueda de armas', 'Tab', 'LB_(mantener)', ''], ['Recargar', 'T', 'X', 'Automático'], ['Abrir el paracaídas', 'Espacio', 'A', 'SALTO'],
  ]],
  ['Al volante', [
    ['Acelerar y frenar', 'W S', 'RT LT', 'Joystick'], ['Girar', 'A D', 'Stick_izq.', 'Joystick'], ['Freno de mano', 'Espacio', 'A', 'FRENO_M.'], ['Salir', 'F', 'Y', 'COCHE'],
    ['Cámara: cerca, lejos, capó, interior', 'C', 'Cruceta_↓', 'CÁMARA'], ['Mirar atrás', 'V', 'Cruceta_→', ''], ['Claxon', 'H', 'R3', 'CLAXON'], ['Emisora', 'R', 'Cruceta_↑', 'RADIO'], ['Disparar desde el coche', 'Clic_izq.', 'X', 'DISP.'],
  ]],
  ['En el aire', [
    ['Morro abajo y arriba', 'W S', 'Stick_izq.', 'Joystick'], ['Alabeo', 'A D', 'Stick_izq.', 'Joystick'], ['Pedales', 'Q E', 'LB RB', '↶ ↷'], ['Más potencia o subir', 'Espacio', 'RT', 'SUBIR'],
    ['Menos potencia, bajar, frenar', 'Mayús Z', 'LT', 'BAJAR'], ['Salir o saltar', 'F', 'Y', 'SALIR'], ['Cámara y cabina', 'C', 'Cruceta_↓', 'CÁMARA'], ['Humo o foco', 'H', 'R3', 'HUMO FOCO'], ['Emisora', 'R', 'Cruceta_↑', 'RADIO'],
    ['Paracaídas: girar', 'A D', 'Stick_izq.', 'Joystick'], ['Paracaídas: frenar o picar', 'S W', 'Stick_izq.', 'Joystick'], ['Paracaídas: soltar', 'F', 'Y', 'SOLTAR'],
  ]],
  ['Menús', [
    ['Mapa', 'M', 'Select', 'Botón_del_mapa'], ['Pausa', 'Esc P', 'Start', 'Botón_☰'], ['Elegir', 'Intro', 'A', 'Tocar'], ['Volver', 'Esc', 'B', '✕'],
    ['Saltar escena, aceptar avisos', 'Intro', 'Cruceta_← A', 'Tocar_el_aviso'], ['Mapa: marcar destino', 'Clic_der.', 'A', 'Mantener_pulsado'], ['Mapa: acercar y alejar', 'Rueda', 'RT LT', 'Pellizcar'], ['Mapa: coleccionables', 'Tab', 'X', 'Leyenda'],
  ]],
];
// story titles by save index (missions.js / story2.js order, which never changes): shown next to "Continuar"
const STORY_TITLES = ['Vuelta a casa', 'Entrega caliente', 'Cobros pendientes', 'Sin colas', 'Fuego en el puerto', 'Calor azul', 'El gran golpe',
  'La luz del fondo', 'Noche en la puerta', 'Bajo continuo', 'Alas prestadas', 'Azotea con vistas', 'Fotos de familia', 'La silla de Ramos', 'Correo nocturno', 'Salida internacional', 'Sol rojo',
  'Se traspasa', 'La lonja', 'La curva del faro', 'Temporal', 'Inventario', 'El faro apagado', 'El último puente', 'El otro lado'];

const INTRO_LINES = [
  ['Telmo', 'Veinte meses contando merluzas a treinta bajo cero. Puerto Palmera sigue oliendo a salitre, gasolina y promesas rotas.', 4200],
  ['Telmo', 'Mismo sol rojo sobre la bahía. Distintos dueños en cada esquina.', 3800],
  ['Marisol', '¿Telmo? Casi dos años sin una postal y me entero por la radio de que has vuelto.', 4200],
  ['Telmo', 'Las malas noticias corren rápido, Marisol.', 2600],
  ['Marisol', 'Y las buenas pagan bien. Instálate en el piso franco y pásate a verme.', 4200],
  ['Marisol', 'Y, por favor, no llames la atención el primer día. Los Tiburones tienen ojos en todas partes.', 4600],
];

// Hints name keyboard keys ("Pulsa F", "[Espacio]"); fmt() shows what does the same thing on the device in use. Keys
// without an equivalent keep their key cap. Aircraft and parachute use some keys differently (KEYS.*.air).
const KEYS = {
  touch: {
    base: { F: 'COCHE', Espacio: 'SALTO', 'Mayús': 'CORRER', 'Clic izq.': 'DISP.', 'Clic der.': 'APUNT.', G: 'USAR', H: 'CLAXON', C: 'CÁMARA', R: 'RADIO', Rueda: 'ARMA', E: 'ARMA', Q: 'ARMA', M: 'MAPA', Esc: 'PAUSA', P: 'PAUSA', 'Esc / P': 'PAUSA',
      W: 'Joystick', A: 'Joystick', S: 'Joystick', D: 'Joystick' },
    car: { Espacio: 'FRENO M.' },
    air: { F: 'SALIR', COCHE: 'SALIR', Espacio: 'SUBIR', 'Mayús': 'BAJAR', Z: 'BAJAR', Q: '↶', E: '↷' },
    chute: { F: 'SOLTAR', COCHE: 'SOLTAR' },
  },
  pad: {
    base: { F: 'Y', Espacio: 'A', 'Mayús': 'L3', 'Clic izq.': 'RT', 'Clic der.': 'LT', G: 'B', H: 'R3', C: 'Cruceta ↓', R: 'Cruceta ↑', V: 'Cruceta →', T: 'X', Rueda: 'RB', E: 'RB', Q: 'LB', M: 'Select', Esc: 'Start', P: 'Start', 'Esc / P': 'Start',
      Intro: 'Cruceta ←', W: 'Stick izq.', A: 'Stick izq.', S: 'Stick izq.', D: 'Stick izq.', Tab: 'LB' },
    car: { W: 'RT', S: 'LT' },
    air: { Espacio: 'RT', 'Mayús': 'LT', Z: 'LT', W: 'Stick izq.', S: 'Stick izq.' },
    chute: {},
  },
};
let TOUCH = false;    // touch layout: the on-screen buttons exist
let DEV = 'kb';       // device in use: 'kb' | 'pad' | 'touch' (input.device)
let CTL = 'foot';     // input.context()
const keyName = (k) => {
  const K = KEYS[DEV]; if (!K) return k;
  const c = CTL === 'plane' || CTL === 'heli' ? K.air : K[CTL];
  return c?.[k] ?? K.base[k] ?? k;
};
const kbd = (k) => `<kbd${DEV === 'pad' ? ' class="pb"' : ''}>${k}</kbd>`;

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// "{texto}" -> highlighted, "[F]" -> key cap, "Pulsa F para" -> key cap
function fmt(text) {
  let s = esc(text);
  s = s.replace(/\[([^\]]{1,14})\]/g, '<kbd>$1</kbd>');
  s = s.replace(/\b(Pulsa|Mantén|pulsa|mantén|Usa|usa)\s+((?:[A-ZÑ0-9]{1,3}|Espacio|Mayús|Intro|Esc|Tab|Clic izq\.|Clic der\.|Rueda)(?:\/[A-Z0-9]{1,3})?)(?=[\s,.;:)]|$)/g, '$1 <kbd>$2</kbd>');
  // lists of controls, "Espacio: subir · A/D: ladear": the names before each colon are keys too
  s = s.replace(/(^|· )((?:Espacio|Mayús|Shift|Intro|Tab|Esc|RT|LT|LB|RB|L3|R3|Stick|Joystick|SUBIR|BAJAR|SALTO|[A-Z])(?:(?:\/| o | y )(?:Espacio|Mayús|Shift|Intro|RT|LT|LB|RB|BAJAR|[A-Z]))*)(?=:)/g, (m, a, k) => a + k.replace(/[^\s/]{2,}|[A-Z]/g, (q) => `<kbd>${q === 'Shift' ? 'Mayús' : q}</kbd>`));
  s = s.replace(/\{([^}]{1,60})\}/g, '<b class="hl">$1</b>');
  if (DEV !== 'kb') {
    if (DEV === 'touch') s = s.replace(/\b(Pulsa|pulsa)\s+<kbd>Intro<\/kbd>/g, (m, w) => (w === 'Pulsa' ? 'Toca aquí' : 'toca aquí'));
    s = s.replace(/<kbd>([^<]{1,14})<\/kbd>/g, (m, k) => kbd(keyName(k)));
    // several keys that became the same button (W A S D -> stick) are shown once
    s = s.replace(/(<kbd[^>]*>[^<]+<\/kbd>)(?:(?: o |[\s\/-]*)\1)+/g, '$1');
  }
  return s;
}
const pad2 = (n) => (n < 10 ? '0' : '') + n;

// ------------------------------------------------------------------------------------------
// canvas icon painter (radar, full map, legend)
// ------------------------------------------------------------------------------------------
function drawGlyph(ctx, kind, s) {
  // glyphs in a box of size s centred at 0,0 (white)
  ctx.save();
  ctx.fillStyle = '#fff'; ctx.strokeStyle = '#fff'; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const u = s / 20;
  ctx.beginPath();
  switch (kind) {
    case 'safehouse':
      ctx.moveTo(-7 * u, -0.5 * u); ctx.lineTo(0, -7.5 * u); ctx.lineTo(7 * u, -0.5 * u); ctx.lineTo(5 * u, -0.5 * u);
      ctx.lineTo(5 * u, 6.5 * u); ctx.lineTo(1.5 * u, 6.5 * u); ctx.lineTo(1.5 * u, 2 * u); ctx.lineTo(-1.5 * u, 2 * u);
      ctx.lineTo(-1.5 * u, 6.5 * u); ctx.lineTo(-5 * u, 6.5 * u); ctx.lineTo(-5 * u, -0.5 * u); ctx.closePath(); ctx.fill(); break;
    case 'hospital':
      ctx.fillStyle = '#e8243c';
      ctx.rect(-2.4 * u, -7 * u, 4.8 * u, 14 * u); ctx.rect(-7 * u, -2.4 * u, 14 * u, 4.8 * u); ctx.fill(); break;
    case 'police': {
      for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + i * Math.PI / 5, r = (i % 2 ? 3.2 : 7.6) * u;
        if (i) ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r + 0.5 * u); else ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r + 0.5 * u);
      }
      ctx.closePath(); ctx.fill(); break;
    }
    case 'gun':
      ctx.moveTo(-8 * u, -5 * u); ctx.lineTo(8 * u, -5 * u); ctx.lineTo(8 * u, -1 * u); ctx.lineTo(-1 * u, -1 * u);
      ctx.lineTo(-2 * u, 1 * u); ctx.lineTo(-3.5 * u, 7 * u); ctx.lineTo(-8 * u, 7 * u); ctx.lineTo(-6 * u, -1 * u); ctx.lineTo(-8 * u, -1 * u);
      ctx.closePath(); ctx.fill(); break;
    case 'gas':
      ctx.rect(-6 * u, -8 * u, 9 * u, 16 * u); ctx.fill(); ctx.beginPath(); ctx.lineWidth = 1.8 * u; ctx.moveTo(3 * u, 1 * u); ctx.lineTo(6 * u, 1 * u); ctx.lineTo(6 * u, 6 * u); ctx.lineTo(8.5 * u, 5 * u); ctx.lineTo(8.5 * u, -4 * u); ctx.lineTo(5.5 * u, -7 * u); ctx.stroke(); ctx.globalCompositeOperation = 'destination-out'; ctx.fillRect(-4 * u, -6 * u, 5 * u, 4.5 * u); ctx.globalCompositeOperation = 'source-over'; break;
    case 'light':
      ctx.moveTo(-4 * u, 8 * u); ctx.lineTo(-2 * u, -3 * u); ctx.lineTo(2 * u, -3 * u); ctx.lineTo(4 * u, 8 * u); ctx.closePath(); ctx.rect(-2.5 * u, -7 * u, 5 * u, 3 * u); ctx.fill(); break;
    case 'spray':
      ctx.rect(-4 * u, -3 * u, 8 * u, 11 * u); ctx.rect(-2 * u, -6 * u, 4 * u, 3 * u); ctx.fill();
      ctx.beginPath(); ctx.arc(6 * u, -7 * u, 1.2 * u, 0, TAU); ctx.arc(8.5 * u, -4.5 * u, 1 * u, 0, TAU); ctx.arc(4.5 * u, -9.5 * u, 0.9 * u, 0, TAU); ctx.fill(); break;
    case 'garage':
      ctx.lineWidth = 3 * u; ctx.moveTo(-6 * u, 6 * u); ctx.lineTo(3 * u, -3 * u); ctx.stroke();
      ctx.beginPath(); ctx.arc(4 * u, -4 * u, 4.2 * u, Math.PI * 0.95, Math.PI * 2.55); ctx.lineWidth = 2.6 * u; ctx.stroke(); break;
    case 'ramp':
      ctx.moveTo(-8 * u, 6 * u); ctx.lineTo(7 * u, 6 * u); ctx.lineTo(7 * u, -2 * u); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.lineWidth = 2 * u; ctx.moveTo(-6 * u, -1 * u); ctx.quadraticCurveTo(-1 * u, -10 * u, 6 * u, -6 * u); ctx.stroke(); break;
    case 'shell':
      ctx.moveTo(0, 7 * u);
      for (let i = 0; i <= 6; i++) { const a = Math.PI + (i / 6) * Math.PI; ctx.lineTo(Math.cos(a) * 8 * u, Math.sin(a) * 7 * u + 1 * u); }
      ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.strokeStyle = 'rgba(0,0,0,.45)'; ctx.lineWidth = 1.2 * u;
      for (let i = 1; i < 6; i++) { const a = Math.PI + (i / 6) * Math.PI; ctx.moveTo(0, 7 * u); ctx.lineTo(Math.cos(a) * 7 * u, Math.sin(a) * 6 * u + 1 * u); }
      ctx.stroke(); break;
    case 'flag':
      ctx.lineWidth = 2 * u; ctx.moveTo(-5 * u, 8 * u); ctx.lineTo(-5 * u, -8 * u); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-5 * u, -8 * u); ctx.lineTo(7 * u, -5 * u); ctx.lineTo(-5 * u, -1 * u); ctx.closePath(); ctx.fill(); break;
    case 'plane': planePath(ctx, u); ctx.fill(); break;
    case 'prop':
      for (let i = 0; i < 3; i++) { ctx.save(); ctx.rotate(i * TAU / 3); ctx.beginPath(); ctx.ellipse(0, -5 * u, 1.9 * u, 4.6 * u, 0.25, 0, TAU); ctx.fill(); ctx.restore(); }
      ctx.beginPath(); ctx.arc(0, 0, 2.4 * u, 0, TAU); ctx.fill(); break;
    case 'heli':
      ctx.lineWidth = 1.8 * u; ctx.moveTo(-8 * u, -6 * u); ctx.lineTo(8 * u, -6 * u); ctx.moveTo(1.5 * u, -6 * u); ctx.lineTo(1.5 * u, -3 * u); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(2 * u, 0.6 * u, 5.4 * u, 3.8 * u, 0, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.moveTo(-1 * u, -1.5 * u); ctx.lineTo(-8.5 * u, -2.4 * u); ctx.lineTo(-8.5 * u, 0); ctx.lineTo(-1 * u, 2 * u); ctx.fill();
      ctx.beginPath(); ctx.moveTo(-3 * u, 7 * u); ctx.lineTo(7 * u, 7 * u); ctx.stroke(); break;
    case 'club':
      ctx.arc(0, -1 * u, 6.8 * u, Math.PI, 0); ctx.quadraticCurveTo(5 * u, 1.4 * u, 3.4 * u, -0.6 * u); ctx.quadraticCurveTo(1.6 * u, 1.6 * u, 0, -0.6 * u);
      ctx.quadraticCurveTo(-1.6 * u, 1.6 * u, -3.4 * u, -0.6 * u); ctx.quadraticCurveTo(-5 * u, 1.4 * u, -6.8 * u, -1 * u); ctx.fill();
      ctx.lineWidth = 1.5 * u; ctx.beginPath();
      for (const x of [-4.4, -1.5, 1.5, 4.4]) { ctx.moveTo(x * u, 1.6 * u); ctx.bezierCurveTo((x + 2) * u, 4 * u, (x - 2) * u, 5.4 * u, (x + 0.4) * u, 8 * u); }
      ctx.stroke(); break;
    case 'chute':
      ctx.arc(0, -1.5 * u, 7.4 * u, Math.PI, 0); ctx.quadraticCurveTo(5 * u, -3.4 * u, 2.6 * u, -1.5 * u); ctx.quadraticCurveTo(0, -3.4 * u, -2.6 * u, -1.5 * u); ctx.quadraticCurveTo(-5 * u, -3.4 * u, -7.4 * u, -1.5 * u); ctx.fill();
      ctx.lineWidth = 1.2 * u; ctx.beginPath(); for (const x of [-6.8, -2.4, 2.4, 6.8]) { ctx.moveTo(x * u, -1.4 * u); ctx.lineTo(0, 6 * u); } ctx.stroke();
      ctx.beginPath(); ctx.arc(0, 6.6 * u, 1.9 * u, 0, TAU); ctx.fill(); break;
    case 'door':
      ctx.rect(-5 * u, -8 * u, 10 * u, 16 * u); ctx.fill(); ctx.beginPath(); ctx.fillStyle = 'rgba(0,0,0,.5)'; ctx.arc(2.6 * u, 0.6 * u, 1.3 * u, 0, TAU); ctx.fill(); break;
    case 'taxi':
      ctx.moveTo(-8 * u, 5 * u); ctx.lineTo(-8 * u, 0.5 * u); ctx.lineTo(-5 * u, -0.6 * u); ctx.lineTo(-3 * u, -4 * u); ctx.lineTo(3.4 * u, -4 * u); ctx.lineTo(5.6 * u, -0.6 * u); ctx.lineTo(8 * u, 0.4 * u); ctx.lineTo(8 * u, 5 * u); ctx.closePath(); ctx.fill();
      ctx.fillRect(-2 * u, -7 * u, 4 * u, 2.2 * u); ctx.beginPath(); ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.arc(-4.4 * u, 5 * u, 2 * u, 0, TAU); ctx.arc(4.4 * u, 5 * u, 2 * u, 0, TAU); ctx.fill(); break;
    case 'music':
      ctx.ellipse(-4 * u, 5 * u, 3 * u, 2.3 * u, -0.3, 0, TAU); ctx.fill(); ctx.beginPath(); ctx.ellipse(5 * u, 3.4 * u, 3 * u, 2.3 * u, -0.3, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.lineWidth = 2 * u; ctx.moveTo(-1.6 * u, 4.6 * u); ctx.lineTo(-1.6 * u, -6 * u); ctx.lineTo(7.2 * u, -7.6 * u); ctx.lineTo(7.2 * u, 3 * u); ctx.stroke(); break;
    case 'boat':
      ctx.moveTo(-8 * u, 2 * u); ctx.lineTo(8 * u, 2 * u); ctx.lineTo(5.4 * u, 7 * u); ctx.lineTo(-5.4 * u, 7 * u); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(-0.6 * u, 0.6 * u); ctx.lineTo(-0.6 * u, -8 * u); ctx.lineTo(6.4 * u, 0.6 * u); ctx.closePath(); ctx.fill(); break;
    case 'camera':
      ctx.fillRect(-8 * u, -4 * u, 16 * u, 10.5 * u); ctx.fillRect(-3 * u, -6.6 * u, 6 * u, 3 * u); ctx.fillStyle = 'rgba(0,0,0,.5)'; ctx.arc(0, 1.2 * u, 3.4 * u, 0, TAU); ctx.fill(); break;
    case 'box':
      ctx.fillRect(-7 * u, -6 * u, 14 * u, 13 * u); ctx.fillStyle = 'rgba(0,0,0,.4)'; ctx.fillRect(-1.4 * u, -6 * u, 2.8 * u, 13 * u); break;
    default:
      ctx.font = `700 ${Math.round(13 * u)}px "Barlow Condensed", Arial, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(String(kind).slice(0, 2).toUpperCase(), 0, 0.8 * u);
  }
  ctx.restore();
}
// aircraft seen from above, nose up, about 18 units long
// helicopter seen from above: cabin, tail with its small rotor, two crossed blades
function heliPath(ctx, u) {
  ctx.beginPath(); ctx.ellipse(0, -1.5 * u, 2.7 * u, 4.4 * u, 0, 0, TAU);
  ctx.rect(-0.7 * u, 2 * u, 1.4 * u, 7 * u); ctx.rect(-2.3 * u, 8 * u, 4.6 * u, 1.3 * u);
  for (const a of [0.7, -0.87]) { const c = Math.cos(a) * 8 * u, s = Math.sin(a) * 8 * u, n = 0.6 * u, px = -Math.sin(a) * n, py = Math.cos(a) * n; ctx.moveTo(c + px, s + py - 1.5 * u); ctx.lineTo(c - px, s - py - 1.5 * u); ctx.lineTo(-c - px, -s - py - 1.5 * u); ctx.lineTo(-c + px, -s + py - 1.5 * u); ctx.closePath(); }
}
const airPath = (ctx, u, v) => (v?.air?.kind === 'heli' ? heliPath : planePath)(ctx, u);
function planePath(ctx, u) {
  const p = [0, -8.5, 1.3, -6.5, 1.4, -2.4, 8.5, 2.2, 8.5, 4, 1.3, 1.9, 1, 5.4, 3.3, 7.2, 3.3, 8.5, 0, 7.6];
  ctx.beginPath(); ctx.moveTo(p[0], p[1] * u);
  for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i] * u, p[i + 1] * u);
  for (let i = p.length - 4; i > 0; i -= 2) ctx.lineTo(-p[i] * u, p[i + 1] * u);
  ctx.closePath();
}
function drawBadge(ctx, kind, x, y, s, color) {
  const col = color || ICON_COLORS[kind] || C.gold;
  ctx.save();
  ctx.translate(x, y);
  ctx.beginPath(); ctx.arc(0, 0, s * 0.5 + 1.5, 0, TAU); ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fill();
  ctx.beginPath(); ctx.arc(0, 0, s * 0.5, 0, TAU);
  ctx.fillStyle = kind === 'hospital' ? '#ffffff' : col; ctx.fill();
  ctx.lineWidth = Math.max(1, s * 0.07); ctx.strokeStyle = 'rgba(0,0,0,0.6)'; ctx.stroke();
  drawGlyph(ctx, kind, s * 0.8);
  ctx.restore();
}
// glyph of an activity marker: icon places ($ P H) and any glyph name; null = a letter
const markerGlyph = (mk) => MARKER_PLACE[mk.icon] || (GLYPHS.has(mk.icon) ? mk.icon : null);
// mission marker: coloured circle with letter
function drawLetterBadge(ctx, letter, x, y, s, color) {
  ctx.save();
  ctx.translate(x, y);
  ctx.beginPath(); ctx.arc(0, 0, s * 0.5 + 1.5, 0, TAU); ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fill();
  ctx.beginPath(); ctx.arc(0, 0, s * 0.5, 0, TAU); ctx.fillStyle = color || C.gold; ctx.fill();
  ctx.fillStyle = '#1a0c22'; ctx.font = `700 ${Math.round(s * 0.66)}px "Barlow Condensed", Arial, sans-serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(String(letter || '!').slice(0, 2).toUpperCase(), 0, s * 0.04);
  ctx.restore();
}
function iconDataURL(kind, size = 28, color) {
  const c = document.createElement('canvas');
  const d = 2; c.width = c.height = size * d;
  const x = c.getContext('2d'); x.scale(d, d);
  if (kind === 'player') {
    x.translate(size / 2, size / 2); playerArrow(x, size * 0.75);
  } else if (kind === 'route') {
    x.strokeStyle = C.gold; x.lineWidth = 4; x.lineCap = 'round'; x.beginPath(); x.moveTo(4, size - 6); x.quadraticCurveTo(size / 2, 2, size - 4, size / 2); x.stroke();
  } else if (kind === 'policeUnit') {
    x.fillStyle = '#ff2848'; x.beginPath(); x.arc(size * 0.35, size / 2, size * 0.2, 0, TAU); x.fill();
    x.fillStyle = '#2f6bff'; x.beginPath(); x.arc(size * 0.68, size / 2, size * 0.2, 0, TAU); x.fill();
  } else if (kind === 'mission') drawLetterBadge(x, 'M', size / 2, size / 2, size * 0.86, color || ICON_COLORS.mission);
  else if (kind === 'extra') drawLetterBadge(x, 'E', size / 2, size / 2, size * 0.86, color || ICON_COLORS.extra);
  else if (kind === 'race') drawLetterBadge(x, 'C', size / 2, size / 2, size * 0.86, color || ICON_COLORS.race);
  else if (kind === 'delivery') drawLetterBadge(x, 'R', size / 2, size / 2, size * 0.86, color || ICON_COLORS.delivery);
  else if (kind === 'jump') drawBadge(x, 'ramp', size / 2, size / 2, size * 0.86, '#c46bff');
  else if (kind === 'jumpDone') { x.globalAlpha = 0.5; drawBadge(x, 'ramp', size / 2, size / 2, size * 0.8, '#7a6a90'); }
  else if (kind === 'shell') drawBadge(x, 'shell', size / 2, size / 2, size * 0.86, '#ffd23f');
  else if (kind === 'shellOpen') { x.globalAlpha = 0.75; drawBadge(x, 'shell', size / 2, size / 2, size * 0.8, '#6a5a2a'); }
  else if (kind === 'target') { x.translate(size / 2, size / 2); targetBlip(x, size * 0.8, color || C.gold, 0); }
  else if (kind === 'waypoint') drawBadge(x, 'flag', size / 2, size / 2, size * 0.86, ICON_COLORS.waypoint);
  else drawBadge(x, kind, size / 2, size / 2, size * 0.86, color);
  return c.toDataURL();
}
function playerArrow(ctx, s) {
  ctx.beginPath();
  ctx.moveTo(0, -s * 0.62); ctx.lineTo(s * 0.44, s * 0.46); ctx.lineTo(0, s * 0.22); ctx.lineTo(-s * 0.44, s * 0.46); ctx.closePath();
  ctx.fillStyle = '#ffffff'; ctx.fill();
  ctx.lineWidth = Math.max(1.5, s * 0.1); ctx.strokeStyle = '#1a0c22'; ctx.stroke();
  ctx.beginPath(); ctx.moveTo(0, -s * 0.62); ctx.lineTo(0, s * 0.22); ctx.lineTo(-s * 0.44, s * 0.46); ctx.closePath();
  ctx.fillStyle = 'rgba(255,122,61,0.55)'; ctx.fill();
}
function targetBlip(ctx, s, color, t) {
  const pulse = 0.5 + 0.5 * Math.sin(t * 6);
  ctx.beginPath(); ctx.arc(0, 0, s * (0.55 + pulse * 0.25), 0, TAU); ctx.strokeStyle = color; ctx.globalAlpha = 0.35 + 0.4 * (1 - pulse); ctx.lineWidth = 2; ctx.stroke();
  ctx.globalAlpha = 1;
  ctx.beginPath(); ctx.arc(0, 0, s * 0.36, 0, TAU); ctx.fillStyle = color; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = '#1a0c22'; ctx.stroke();
  ctx.beginPath(); ctx.arc(0, 0, s * 0.12, 0, TAU); ctx.fillStyle = '#1a0c22'; ctx.fill();
}

// ------------------------------------------------------------------------------------------
// CSS
// ------------------------------------------------------------------------------------------
const CSS = `
#hud{--rs:210px;--pad:22px;font-family:"Barlow Condensed","Arial Narrow",Arial,sans-serif;color:#fff;--panel:rgba(28,10,32,.74);--line:rgba(255,240,214,.14);--grad:linear-gradient(90deg,#ff6a2f,#ff2d3e)}
#hud.bigsub #sr-sub{font-size:30px}
#hud *{box-sizing:border-box}
#hud kbd{display:inline-block;min-width:1.55em;padding:0 .38em;margin:0 .08em;border-radius:5px;background:#fff;color:#1a0c22;font:700 .92em/1.45 "Barlow Condensed",Arial,sans-serif;text-align:center;box-shadow:0 2px 0 #b8a7c8,0 0 0 1px #0006;vertical-align:.05em;text-shadow:none}
#hud kbd.pb{border-radius:1em;background:#1c0a20;color:#fff0d6;box-shadow:0 0 0 1.5px #fff0d6}
.sr-item.sel kbd{box-shadow:none}
#hud .hl{color:#ffb36b;font-weight:700}
.sr-layer{position:absolute;inset:0;pointer-events:none}
.sr-panel{background:var(--panel);border:1px solid var(--line);box-shadow:0 10px 30px #0005}
.sr-ts{text-shadow:0 2px 0 #000b,0 0 10px #000a}
/* phase visibility */
#sr-game{transition:opacity .35s}
body:not([data-phase=playing]):not([data-phase=cutscene]):not([data-phase=dead]):not([data-phase=busted]) #sr-game{opacity:0;visibility:hidden}
/* letterboxed moments (death / arrest, cutscenes, big messages with cinematic bars) fade the gameplay HUD out so
   nothing sits on the black bars; it comes back with each element's own transition */
body[data-phase=dead] #sr-game .sr-hide-dead,body[data-phase=busted] #sr-game .sr-hide-dead,body.sr-bigbars #sr-game .sr-hide-dead,body.sr-black #sr-game .sr-hide-dead,body[data-phase=cutscene] #sr-game .sr-hide-cut{opacity:0!important;visibility:hidden;pointer-events:none;transition:opacity .3s,visibility 0s .3s}
#sr-tr{transition:opacity .35s}
body[data-phase=dead] #sr-sub,body[data-phase=busted] #sr-sub,body.sr-bigbars #sr-sub{bottom:calc(11vh + 14px)}
body:not([data-phase=title]) #sr-title{opacity:0;visibility:hidden;pointer-events:none}
body:not([data-phase=paused]) #sr-pause{opacity:0;visibility:hidden;pointer-events:none}
body:not([data-phase=map]) #sr-map{opacity:0;visibility:hidden;pointer-events:none}
#game{transition:filter .6s}
body.sr-bigon #sr-help,body.sr-bigon #sr-notes,body.sr-bigon #sr-loc,body.sr-bigon #sr-radio{opacity:0!important}
/* colour grading of the 3D view goes through the post shader (see HUD._updateGrade); the CSS filter is only a
   fallback for the short big-message desaturation when there is no post chain, and for the static pause view */
body.sr-desat.sr-nopost #game{filter:grayscale(.88) contrast(1.08) brightness(.82)}
body[data-phase=paused] #game{filter:saturate(.55) brightness(.55)}
body.sr-shopon #sr-sub,body.sr-shopon #sr-obj,body.sr-shopon #sr-help,body.sr-shopon #sr-skip,body.sr-shopon #sr-loc{opacity:0!important;visibility:hidden}
@media (max-width:1280px){#hud.subon #sr-loc:not(.car){opacity:0}}
/* ---------- radar ---------- */
#sr-radar{position:absolute;left:var(--pad);bottom:var(--pad);width:var(--rs);transform-origin:left bottom;transition:opacity .3s,transform .3s cubic-bezier(.2,.8,.2,1)}
/* over-the-shoulder aim: the radar shrinks into the corner and fades so it never covers Telmo */
#sr-gps{position:absolute;left:var(--pad);bottom:calc(var(--pad) + var(--rs) + 116px);display:none;align-items:center;gap:10px;padding:7px 14px 7px 10px;border-radius:12px;background:rgba(16,9,30,.72);border-left:4px solid var(--gc,#ffd23f);font-weight:700;font-size:17px;color:#fff}#sr-gps.on{display:flex}#sr-gps b{font-size:28px;line-height:1;color:var(--gc,#ffd23f);min-width:26px;text-align:center}#sr-gps span{display:flex;flex-direction:column;line-height:1.15}#sr-gps small{font-size:12px;font-weight:500;opacity:.8}#hud.touch #sr-gps{left:calc(var(--pad) + var(--rs) + 10px);top:var(--pad);bottom:auto}
#hud.aiming #sr-radar{transform:scale(.7);opacity:.5}
#hud.aiming #sr-radar .zone{opacity:0}
#sr-radar .ring{position:relative;width:var(--rs);height:var(--rs);border-radius:50%;padding:4px;background:conic-gradient(from 210deg,#ff6a2f,#ff3b33,#8a1238,#ffc46b,#ff6a2f);box-shadow:0 8px 26px #000a,0 0 0 1px #0008}
#sr-radar canvas{display:block;width:100%;height:100%;border-radius:50%;background:#1a1426}
#sr-purse>*{flex:none}
#sr-purse{display:flex;width:max-content;align-items:baseline;gap:16px;margin:0 0 calc(var(--rs)*.085 + 4px) 2px;white-space:nowrap}
#sr-radar .north{position:absolute;left:50%;top:50%;width:20px;height:20px;margin:-10px 0 0 -10px;border-radius:50%;background:#1a0c22;border:2px solid #fff;font:700 11px/16px "Barlow Condensed","Arial Narrow",Arial,sans-serif;text-align:center;color:#fff}
#sr-radar .gloss{position:absolute;inset:4px;border-radius:50%;pointer-events:none;background:radial-gradient(circle at 50% 50%,transparent 62%,rgba(10,4,20,.55) 100%)}
#sr-radar .bars{display:flex;gap:5px;margin-top:11px;padding:0 10px}
#sr-radar .bar{position:relative;height:9px;background:#0009;border:1px solid #0008;border-radius:2px;overflow:hidden;transform:skewX(-18deg);box-shadow:0 2px 6px #0007}
#sr-radar .bar.hp{flex:2}#sr-radar .bar.ar{flex:1}
#sr-radar .bar i{position:absolute;left:0;top:0;bottom:0;width:100%;transform-origin:left;transition:transform .25s}
#sr-radar .bar.hp i{background:linear-gradient(180deg,#8dffb0,#2fcf68)}
#sr-radar .bar.ar i{background:linear-gradient(180deg,#9fd4ff,#2f86ff)}
#sr-radar .bar .lag{background:#fff!important;opacity:.55;transition:transform .9s .25s}
#sr-radar .bar.hp.low i:not(.lag){background:linear-gradient(180deg,#ff8a8a,#ff2a3c);animation:srBlink .6s infinite}
#sr-radar .zone{margin-top:6px;text-align:center;font:600 13px/1.12 "Barlow Condensed","Arial Narrow",Arial,sans-serif;letter-spacing:.12em;text-transform:uppercase;color:#ffffffcc}
#sr-radar .zone b,#sr-radar .zone i{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-style:normal}
#sr-radar .zone b{font-weight:700}
#sr-radar .zone i{font-size:11.5px;letter-spacing:.07em;color:#ffd0a8;opacity:.85;margin-top:1px}
/* ---------- top right ---------- */
#sr-tr{position:absolute;right:var(--pad);top:calc(var(--pad) - 6px);display:flex;flex-direction:column;align-items:flex-end;gap:4px;text-align:right}
#sr-clock{font:600 19px "Barlow Condensed","Arial Narrow",Arial,sans-serif;letter-spacing:.06em;display:flex;align-items:center;gap:6px;opacity:.95}
#sr-clock svg{width:17px;height:17px;align-self:center}
#sr-weapon{display:flex;align-items:center;gap:10px;padding:6px 12px 6px 10px;border-radius:4px;clip-path:polygon(10px 0,100% 0,100% 100%,0 100%,0 10px)}
#sr-weapon svg{width:96px;height:38px;color:#fff;fill:#fff;filter:drop-shadow(0 2px 0 #000a)}
#sr-weapon .ammo{font:400 26px/1 Anton,Impact,"Arial Black",sans-serif;letter-spacing:.02em;min-width:68px}
#sr-weapon .ammo small{font:600 16px "Barlow Condensed","Arial Narrow",Arial,sans-serif;opacity:.7;margin-left:2px}
#sr-weapon .ammo.empty{color:#ff5a6a}
#sr-weapon .wname{font:600 12px "Barlow Condensed","Arial Narrow",Arial,sans-serif;letter-spacing:.18em;text-transform:uppercase;opacity:.7;display:block;margin-top:3px}
#sr-weapon.swap{animation:srPop .35s}
#sr-money{position:relative;font:400 30px/1 Anton,Impact,sans-serif;letter-spacing:.02em;color:#fff}
#sr-money .cur{color:#7dffa8;margin-right:2px}
#sr-money.up{animation:srMoneyUp .5s}
#sr-money.down{animation:srMoneyDown .5s}
.sr-delta{position:absolute;left:0;bottom:104%;font:400 22px Anton,Impact,"Arial Black",sans-serif;white-space:nowrap;animation:srDelta 1.8s forwards}
.sr-delta.plus{color:#7dffa8}.sr-delta.minus{color:#ff5a6a}
#sr-stars{position:absolute;inset:-10%;pointer-events:none}
#sr-stars svg{display:block;width:100%;height:100%;overflow:visible}
#sr-stars .s path{fill:#1c0a20b0;stroke:#fff0d655;stroke-width:.5;stroke-linejoin:round}
#sr-stars .s.on path{fill:#ff3b33;stroke:#fff0d6;stroke-width:.7}
#sr-stars .s.on{filter:drop-shadow(0 0 3px #ff3b33)}
#sr-stars .s{transform-origin:60px 60px}
#sr-stars.flash .s.on{animation:srStarFlash .5s steps(2) infinite}
#sr-stars .s.pop{animation:srRayPop .55s}
@keyframes srRayPop{0%{transform:scale(.9)}45%{transform:scale(1.09)}100%{transform:none}}
#sr-stars.none{opacity:0;transition:opacity .6s}
#sr-chat{display:flex;align-items:flex-start;gap:7px;max-width:min(330px,40vw);margin-top:4px;padding:5px 10px 6px 9px;border-right:3px solid #3d7bff;border-radius:3px 0 0 3px;background:linear-gradient(270deg,rgba(14,26,64,.78),rgba(14,26,64,.38));font:500 15px/1.22 "Barlow Condensed","Arial Narrow",sans-serif;color:#dce6ff;text-align:right;opacity:0;transform:translateX(10px);transition:opacity .3s,transform .3s}
#sr-chat.on{opacity:1;transform:none}
#sr-chat .who{display:block;font-weight:700;font-size:11px;letter-spacing:.22em;text-transform:uppercase;color:#7fb0ff}
#sr-chat svg{flex:none;width:15px;height:15px;margin-top:2px;fill:#7fb0ff}
#sr-chat.amb{border-right-color:#ff6a2f;background:linear-gradient(270deg,rgba(40,14,26,.72),rgba(40,14,26,.3))}
#sr-chat.amb .who{color:#ffb38a}#sr-chat.amb svg{display:none}
#sr-slots{display:flex;gap:4px;margin-top:4px;transition:opacity .4s}
#sr-slots.hide{opacity:0}
#sr-slots div{width:52px;height:36px;display:grid;place-items:center;background:var(--panel);border:1px solid var(--line);border-radius:3px;position:relative;opacity:.55}
#sr-slots div.cur{opacity:1;border-color:#ff6a2f;box-shadow:0 0 0 1px #ff6a2f inset}
#sr-slots svg{width:44px;height:18px;fill:#fff;color:#fff}
#sr-slots b{position:absolute;left:3px;top:1px;font:700 10px "Barlow Condensed","Arial Narrow",Arial,sans-serif;opacity:.8}
#sr-fps{position:absolute;right:8px;bottom:6px;font:600 12px monospace;opacity:.6;display:none}
/* ---------- help / notify ---------- */
#sr-help{position:absolute;left:var(--pad);top:var(--pad);max-width:min(380px,42vw);padding:12px 16px 12px 18px;font:500 19px/1.3 Barlow,"Barlow Condensed",sans-serif;border-left:4px solid #ff6a2f;border-radius:2px 6px 6px 2px;opacity:0;transform:translateX(-14px);transition:opacity .25s,transform .25s}
#sr-help.on{opacity:1;transform:none}
#sr-notes{position:absolute;left:var(--pad);top:calc(var(--pad) + 8px);display:flex;flex-direction:column;gap:6px;max-width:min(360px,44vw);transition:top .25s}
#sr-notes.below{top:calc(var(--pad) + var(--helpH,0px) + 16px)}
.sr-note{padding:8px 14px 8px 12px;font:600 17px/1.25 "Barlow Condensed","Arial Narrow",Arial,sans-serif;letter-spacing:.02em;border-radius:3px;border-left:3px solid #ffc46b;animation:srNoteIn .3s;transition:opacity .4s,transform .4s}
.sr-note.out{opacity:0;transform:translateX(-20px)}
/* ---------- centre bits ---------- */
#sr-cross{position:absolute;left:50%;top:50%;width:0;height:0;opacity:0;transition:opacity .15s}
#sr-cross.on{opacity:1}
#sr-cross i{position:absolute;background:#fff;box-shadow:0 0 0 1px #000a;border-radius:1px}
#sr-cross .d{width:4px;height:4px;left:-2px;top:-2px;border-radius:50%}
#sr-cross .t{width:2px;height:8px;left:-1px;top:-14px}#sr-cross .b{width:2px;height:8px;left:-1px;top:6px}
#sr-cross .l{width:8px;height:2px;left:-14px;top:-1px}#sr-cross .r{width:8px;height:2px;left:6px;top:-1px}
#sr-cross.fist .t,#sr-cross.fist .b,#sr-cross.fist .l,#sr-cross.fist .r{display:none}
#sr-cross.enemy i{background:#ff3b4e}
#sr-hit{position:absolute;left:50%;top:50%;width:0;height:0;opacity:0}
#sr-hit i{position:absolute;width:3px;height:11px;background:#fff;left:-1.5px;top:-5.5px;box-shadow:0 0 0 1px #000a}
#sr-hit i:nth-child(1){transform:rotate(45deg) translateY(-12px)}#sr-hit i:nth-child(2){transform:rotate(135deg) translateY(-12px)}
#sr-hit i:nth-child(3){transform:rotate(225deg) translateY(-12px)}#sr-hit i:nth-child(4){transform:rotate(315deg) translateY(-12px)}
#sr-hit.on{animation:srHit .28s ease-out}
#sr-hit.kill i{background:#ff3b4e}
#sr-skip{position:absolute;right:calc(var(--pad) + 6px);top:4.5vh;transform:translateY(-50%);display:none;align-items:center;gap:8px;padding:6px 14px;font:600 16px "Barlow Condensed","Arial Narrow",sans-serif;letter-spacing:.14em;text-transform:uppercase;color:#ffffffd8;background:rgba(0,0,0,.45);border-radius:3px}
body[data-phase=cutscene] #sr-skip,#sr-skip.force{display:flex;animation:srSkipIn .5s .6s both}
body[data-phase=cutscene] #sr-sub{bottom:calc(9vh + 14px)}
#sr-timer{position:absolute;left:50%;top:var(--pad);transform:translateX(-50%);padding:4px 22px 6px;font:400 40px/1 Anton,Impact,"Arial Black",sans-serif;letter-spacing:.04em;border-radius:4px;display:none;text-align:center}
#sr-timer small{display:block;font:600 11px "Barlow Condensed","Arial Narrow",Arial,sans-serif;letter-spacing:.3em;opacity:.7;margin-bottom:1px}
#sr-timer.on{display:block}
#sr-timer.warn{color:#ff5a6a;animation:srPulse .5s infinite alternate}
#sr-radio{position:absolute;left:50%;top:calc(var(--pad) - 4px);transform:translate(-50%,-10px);text-align:center;opacity:0;transition:opacity .3s,transform .3s}
#sr-radio.on{opacity:1;transform:translate(-50%,0)}
#sr-radio .st{font:400 30px/1 Anton,Impact,"Arial Black",sans-serif;letter-spacing:.03em;background:linear-gradient(180deg,#fff,#ffd0e6);-webkit-background-clip:text;background-clip:text;color:transparent;filter:drop-shadow(0 2px 0 #000b) drop-shadow(0 0 12px #ff3b3388)}
#sr-radio .ge{font:600 14px "Barlow Condensed","Arial Narrow",Arial,sans-serif;letter-spacing:.3em;text-transform:uppercase;color:#ffc46b;margin-top:4px}
#sr-radio .eq{display:flex;gap:3px;justify-content:center;height:11px;align-items:flex-end;margin-top:5px}
#hud.timeron #sr-radio{top:calc(var(--pad) + 74px)}
#sr-radio .eq i{width:4px;background:#ffc46b;animation:srEq .5s infinite alternate;border-radius:1px}
#sr-radio.off .eq{display:none}#sr-radio.off .st{background:linear-gradient(180deg,#bbb,#888);-webkit-background-clip:text;background-clip:text}
/* ---------- bottom centre ---------- */
#sr-sub{position:absolute;left:50%;bottom:calc(var(--pad) + var(--objH,40px) + 12px);transform:translateX(-50%);width:min(860px,64vw,calc(100vw - 2 * var(--rs) - 4 * var(--pad)));text-align:center;font:600 23px/1.3 Barlow,"Barlow Condensed",sans-serif;transition:opacity .25s}
#sr-sub .line{display:inline;padding:3px 10px;background:rgba(10,4,20,.55);box-decoration-break:clone;-webkit-box-decoration-break:clone;border-radius:3px;line-height:1.55}
#sr-sub .who{font-weight:700;margin-right:6px}
#sr-sub.off{opacity:0}
#sr-obj{position:absolute;left:50%;bottom:calc(var(--pad) + 2px);transform:translateX(-50%);max-width:min(760px,60vw,calc(100vw - 2 * var(--rs) - 4 * var(--pad)));padding:7px 18px 8px 16px;font:600 19px/1.2 "Barlow Condensed","Arial Narrow",Arial,sans-serif;letter-spacing:.03em;border-radius:3px;display:flex;align-items:center;gap:10px;transition:opacity .3s,transform .3s;white-space:normal}
#sr-obj .dia{width:10px;height:10px;transform:rotate(45deg);background:var(--grad);flex:none;box-shadow:0 0 8px #ff6a2f}
#sr-obj .txt{overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}
#sr-obj .dist{opacity:.65;font-weight:500;margin-left:4px;white-space:nowrap;flex:none}
#sr-obj.off{opacity:0;transform:translate(-50%,8px)}
#sr-obj.new{animation:srObjNew .9s}
/* ---------- bottom right: speedo & location ---------- */
#sr-speedo{position:absolute;right:var(--pad);bottom:calc(var(--pad) - 6px);width:200px;height:200px;opacity:0;transform:translateY(16px) scale(.95);transition:opacity .3s,transform .3s}
#sr-speedo.on{opacity:1;transform:none}
#sr-speedo svg{position:absolute;inset:0;width:100%;height:100%;overflow:visible}
#sr-speedo .num{position:absolute;left:0;right:0;top:78px;text-align:center;font:400 48px/1 Anton,Impact,"Arial Black",sans-serif;letter-spacing:.01em}
#sr-speedo .unit{position:absolute;left:0;right:0;top:128px;text-align:center;font:600 13px "Barlow Condensed","Arial Narrow",Arial,sans-serif;letter-spacing:.32em;opacity:.7}
#sr-speedo .gear{position:absolute;left:0;right:0;top:146px;text-align:center;font:700 16px "Barlow Condensed","Arial Narrow",Arial,sans-serif;color:#ff6a2f}
#sr-speedo .vname{position:absolute;right:6px;bottom:-4px;left:6px;text-align:center;font:600 14px "Barlow Condensed","Arial Narrow",Arial,sans-serif;letter-spacing:.2em;text-transform:uppercase;opacity:.85;white-space:nowrap}
#sr-speedo .vhp{position:absolute;left:58px;right:58px;bottom:16px;height:4px;background:#0008;border-radius:2px;overflow:hidden}
#sr-speedo .vhp i{position:absolute;inset:0;background:#ffc46b;transform-origin:left;transition:transform .3s}
#sr-speedo .vhp.low i{background:#ff3b4e;animation:srBlink .5s infinite}
#sr-loc{position:absolute;right:var(--pad);bottom:calc(var(--pad) + 6px);text-align:right;opacity:0;transform:translateX(16px);transition:opacity .6s,transform .6s,bottom .3s}
#sr-loc.on{opacity:1;transform:none}
#sr-loc.car{bottom:calc(var(--pad) + 214px)}
#hud.objon #sr-loc:not(.car){bottom:calc(var(--pad) + var(--objH,40px) + 16px)}
#sr-loc .d{font:400 34px/1 Anton,Impact,"Arial Black",sans-serif;letter-spacing:.02em}
#sr-loc .s{font:600 16px "Barlow Condensed","Arial Narrow",Arial,sans-serif;letter-spacing:.2em;text-transform:uppercase;color:#ffd0a8;margin-top:4px}
/* ---------- vignettes ---------- */
#sr-flash,#sr-lowhp{position:absolute;inset:0;pointer-events:none;opacity:0}
#sr-flash{background:radial-gradient(ellipse at center,transparent 45%,var(--fc,rgba(255,30,30,.5)) 100%)}
#sr-flash.on{animation:srFlash .55s ease-out}
#sr-lowhp{background:radial-gradient(ellipse at center,transparent 50%,rgba(200,0,20,.55) 100%)}
#sr-lowhp.on{animation:srLow 1.1s ease-in-out infinite}
/* ---------- big message ---------- */
#sr-big{position:absolute;inset:0;pointer-events:none;opacity:0;visibility:hidden;transition:opacity .4s,visibility .4s}
#sr-big.on{opacity:1;visibility:visible}
#sr-big .lb{position:absolute;left:0;right:0;height:11vh;background:#000;transition:transform .6s cubic-bezier(.2,.8,.2,1)}
#sr-big .lb.t{top:0;transform:translateY(-100%)}#sr-big .lb.b{bottom:0;transform:translateY(100%)}
#sr-big.on .lb{transform:none}
#sr-big .band{position:absolute;left:0;right:0;top:50%;transform:translateY(-50%);padding:3vh 0;background:linear-gradient(90deg,transparent,rgba(8,2,16,.72) 18%,rgba(8,2,16,.72) 82%,transparent);text-align:center}
#sr-big .title{font:400 clamp(48px,9vw,118px)/1 Anton,Impact,sans-serif;letter-spacing:.04em;color:var(--bc,#ff3b33);text-shadow:0 5px 0 #000a,0 0 40px var(--bc,#ff3b33)}
#sr-big.on .title{animation:srBigIn .9s cubic-bezier(.2,.9,.25,1)}
#sr-big .sub{margin-top:10px;font:600 clamp(16px,2.2vw,26px) "Barlow Condensed","Arial Narrow",Arial,sans-serif;letter-spacing:.14em;color:#fff;text-transform:uppercase;opacity:0}
#sr-big.on .sub{animation:srFadeUp .6s .45s forwards}
#sr-big .rule{width:min(520px,60vw);height:3px;margin:12px auto 0;background:linear-gradient(90deg,transparent,var(--bc,#ff3b33),transparent);transform:scaleX(0)}
#sr-big.on .rule{animation:srRule .8s .25s forwards}
body[data-phase=cutscene] #sr-cine .lb{transform:none}
#sr-cine .lb{position:absolute;left:0;right:0;height:9vh;background:#000;transition:transform .6s}
#sr-cine .lb.t{top:0;transform:translateY(-100%)}#sr-cine .lb.b{bottom:0;transform:translateY(100%)}
/* ---------- shop ---------- */
#sr-shop{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%) scale(.96);width:min(560px,92vw);pointer-events:auto;opacity:0;visibility:hidden;transition:opacity .25s,transform .25s,visibility .25s}
#sr-shop.on{opacity:1;visibility:visible;transform:translate(-50%,-50%)}
#sr-shop .hd{padding:16px 20px 12px;background:var(--grad);clip-path:polygon(0 0,100% 0,100% 100%,18px 100%,0 calc(100% - 18px))}
#sr-shop .hd h2{margin:0;font:400 38px/1 Anton,Impact,"Arial Black",sans-serif;letter-spacing:.03em;color:#fff;text-shadow:0 3px 0 #0005}
#sr-shop .hd p{margin:4px 0 0;font:600 15px "Barlow Condensed","Arial Narrow",Arial,sans-serif;letter-spacing:.16em;text-transform:uppercase;color:#2a0b3d}
#sr-shop .body{position:relative;background:rgba(28,10,32,.97);border:1px solid var(--line);border-top:0;display:grid;grid-template-columns:1fr 1fr;min-height:min(240px,40vh)}
#sr-shop ul{list-style:none;margin:0;padding:8px 0;max-height:max(120px,min(52vh,calc(100vh - 290px)));overflow:auto;border-right:1px solid var(--line);scrollbar-width:thin;scrollbar-color:#ff6a2f55 transparent}
#sr-shop .more{position:absolute;left:0;width:50%;height:30px;display:none;place-items:center;pointer-events:none;font-size:13px;color:#ffb38a}
#sr-shop .more.dn{bottom:0;background:linear-gradient(180deg,transparent,rgba(28,10,32,.98) 70%)}
#sr-shop .more.up{top:0;background:linear-gradient(0deg,transparent,rgba(28,10,32,.98) 70%)}
#sr-shop.ovf-b .more.dn,#sr-shop.ovf-t .more.up{display:grid}
#sr-shop li{display:flex;justify-content:space-between;gap:8px;padding:9px 16px;font:600 19px "Barlow Condensed","Arial Narrow",Arial,sans-serif;cursor:pointer;border-left:3px solid transparent}
#sr-shop li>span:first-child{flex:1 1 auto;min-width:0}
#sr-shop li .p{color:#7dffa8;flex:none;white-space:nowrap;text-align:right}
#sr-shop li.dis .p{color:#ff6a7a}
#sr-shop li.sel{background:#fff0d6;color:#1c0a20;border-left-color:#ff3b33}#sr-shop li.sel .p{color:#12703a}#sr-shop li.sel.dis .p{color:#b0182c}
#sr-shop .info{padding:16px 18px;font:500 17px/1.35 Barlow,sans-serif;display:flex;flex-direction:column;gap:10px}
#sr-shop .info h3{margin:0;font:400 28px/1 Anton,Impact,"Arial Black",sans-serif;letter-spacing:.02em}
#sr-shop .info .pr{font:400 26px Anton,Impact,"Arial Black",sans-serif;color:#7dffa8}
#sr-shop .info svg{width:150px;height:60px;fill:#fff;color:#fff;align-self:center;opacity:.9}
#sr-shop .ft{display:flex;justify-content:space-between;padding:10px 16px;background:rgba(28,10,32,.98);border:1px solid var(--line);border-top:0;font:600 15px "Barlow Condensed","Arial Narrow",Arial,sans-serif;letter-spacing:.05em;opacity:.95}
#sr-shop .ft .m{color:#7dffa8;font:400 20px Anton,Impact,"Arial Black",sans-serif}
#sr-shop.shake{animation:srShake .35s}
/* ---------- menus (title / pause) ---------- */
.sr-menu{position:relative;z-index:0;display:flex;flex-direction:column;gap:2px;min-width:300px}
.sr-note-s{font:500 15px/1.35 Barlow,sans-serif;opacity:.75;padding:8px 22px 0;max-width:460px;white-space:normal;text-transform:none;letter-spacing:0}
/* rows: the selected one is a strip of cream paper with a red sun */
.sr-item{position:relative;display:flex;align-items:center;justify-content:space-between;gap:20px;padding:8px 18px 9px 20px;font:700 25px/1.1 "Barlow Condensed","Arial Narrow",Arial,sans-serif;letter-spacing:.05em;text-transform:uppercase;color:#fff0d6;cursor:pointer;transition:color .12s,padding .16s cubic-bezier(.2,.8,.2,1);white-space:nowrap;--trk:#fff0d638;--fil:#fff0d6;--knb:#ff3b33}
.sr-item::before{content:"";position:absolute;inset:0;background:rgba(255,240,214,.985);opacity:0;transform:scaleX(.2);transform-origin:left;transition:opacity .1s,transform .18s cubic-bezier(.2,.8,.2,1);z-index:-1}
.sr-item::after{content:"";position:absolute;left:16px;top:50%;width:15px;height:15px;margin-top:-7.5px;border-radius:50%;background:#ff3b33;transform:scale(0);transition:transform .18s}
.sr-item.sel{color:#1c0a20;padding-left:42px;--trk:#1c0a2030;--fil:#1c0a20}
.sr-item.sel::before{opacity:1;transform:none}.sr-item.sel::after{transform:none}
.sr-item.dis{opacity:.38;pointer-events:none}
.sr-item .lbl{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis}
.sr-item .lbl small{display:block;margin-top:3px;font:600 15px/1.25 "Barlow Condensed","Arial Narrow",Arial,sans-serif;letter-spacing:.03em;text-transform:none;color:#ffc9a0;overflow:hidden;text-overflow:ellipsis}
.sr-item.sel .lbl small{color:#9b1c2c}
.sr-panel .sr-item .lbl,#sr-pause .sr-menu.settings .sr-item .lbl{white-space:normal;line-height:1.05}
.sr-item .val{flex:none;font-size:20px;letter-spacing:.03em;display:flex;align-items:center;gap:10px}
.sr-item .val .num{min-width:2.6em;text-align:right}
.sr-item .arrow{opacity:0;font-size:14px;color:#ff3b33}.sr-item.sel .arrow{opacity:1}
.sr-slider{width:clamp(90px,11vw,150px);height:8px;background:var(--trk);border-radius:4px;position:relative;cursor:pointer}
.sr-slider i{position:absolute;left:0;top:0;bottom:0;background:var(--fil);border-radius:4px}
.sr-slider b{position:absolute;top:50%;width:18px;height:18px;margin:-9px 0 0 -9px;border-radius:50%;background:var(--knb)}
.sr-toggle{width:46px;height:24px;border-radius:12px;background:var(--trk);position:relative;transition:background .2s}
.sr-toggle::after{content:"";position:absolute;left:3px;top:3px;width:18px;height:18px;border-radius:50%;background:var(--fil);transition:transform .2s,background .2s}
.sr-toggle.on{background:#ff3b33}.sr-toggle.on::after{transform:translateX(22px);background:#fff0d6}
.sr-foot{display:flex;flex-wrap:wrap;gap:4px 18px;font:600 15px/1.5 "Barlow Condensed","Arial Narrow",Arial,sans-serif;letter-spacing:.05em;color:#fff0d6cc}
.sr-foot kbd{font-size:13px!important}
/* controls: one tab per situation, a row per action, a column per device */
.sr-tabs{display:flex;flex-wrap:wrap;gap:2px 22px;margin:0 0 10px;border-bottom:1px solid var(--line)}
.sr-tabs button{padding:4px 0 7px;margin-bottom:-1px;border:0;border-bottom:3px solid transparent;background:none;color:#fff0d6a8;font:700 19px/1.1 "Barlow Condensed","Arial Narrow",Arial,sans-serif;letter-spacing:.04em;cursor:pointer}
.sr-tabs button.on{color:#fff0d6;border-color:#ff3b33}
.sr-ctrl{display:grid;grid-template-columns:minmax(0,1.25fr) minmax(0,1fr) minmax(0,1fr);gap:0 16px;font:500 17px/1.25 "Barlow Condensed","Arial Narrow",Arial,sans-serif}
.sr-ctrl>*{padding:4px 0;min-height:32px;border-bottom:1px solid #fff0d614;display:flex;flex-wrap:wrap;align-items:center;gap:3px}
.sr-ctrl .h{min-height:0;padding:0 0 3px;font-weight:600;font-size:15px;color:#ffb38a}
.sr-ctrl kbd{font-size:.86em!important}
.sr-ctrl .no{opacity:.4}
/* title */
#sr-title{position:absolute;inset:0;pointer-events:auto;transition:opacity .5s,visibility .5s;overflow:hidden}
#sr-title .shade{position:absolute;inset:0;background:linear-gradient(90deg,rgba(28,10,32,.93) 0%,rgba(28,10,32,.8) 26%,rgba(28,10,32,.34) 50%,rgba(28,10,32,0) 72%),linear-gradient(0deg,rgba(28,10,32,.6) 0%,rgba(28,10,32,0) 26%)}
#sr-title .grain{position:absolute;inset:0;opacity:.34;pointer-events:none}
#sr-title .halo{position:absolute;left:calc(var(--bx) + var(--bw)*.52 - 45vmin);top:calc(var(--by) + var(--bw)*.22 - 45vmin);width:90vmin;height:90vmin;border-radius:50%;background:radial-gradient(circle,rgba(255,59,51,.42),rgba(255,59,51,0) 66%);animation:srHalo 6s ease-in-out infinite}
@keyframes srHalo{50%{opacity:.6}}
#sr-title .menuwrap,#sr-title .confirm{position:absolute;left:calc(var(--bx) - 20px);top:calc(var(--by) + var(--bw)*.86 + 3.6vh);width:calc(var(--bw) + 20px);max-height:calc(100vh - var(--by) - var(--bw)*.86 - 3.6vh - 52px);overflow-y:auto;overflow-x:hidden;scrollbar-width:none}
@media (min-height:780px) and (min-width:1200px){#sr-title .menuwrap .sr-item,#sr-title .confirm .sr-item{font-size:calc(var(--bw)*.054)}#sr-title .menuwrap .lbl small{font-size:calc(var(--bw)*.033)}}
#sr-title .menuwrap .sr-item{animation:srItemIn .5s cubic-bezier(.2,.8,.2,1) both}
#sr-title .menuwrap .sr-item:nth-child(2){animation-delay:.06s}#sr-title .menuwrap .sr-item:nth-child(3){animation-delay:.12s}#sr-title .menuwrap .sr-item:nth-child(4){animation-delay:.18s}#sr-title .menuwrap .sr-item:nth-child(5){animation-delay:.24s}
@keyframes srItemIn{0%{opacity:0;transform:translateX(-26px)}100%{opacity:1;transform:none}}
#sr-title .confirm{display:none;padding-left:20px}
#sr-title .confirm.on{display:block;animation:srFadeUp .25s both}
#sr-title .confirm h3{margin:0 0 6px;font:400 28px/1.1 Anton,Impact,sans-serif;letter-spacing:.02em;color:#fff0d6}
#sr-title .confirm p{margin:0 0 12px;font:400 16px/1.4 Barlow,sans-serif;color:#fff0d6d9;max-width:44ch}
#sr-title .confirm .sr-menu{margin-left:-20px}
#sr-title .panel{position:absolute;right:max(4vw,20px);top:max(6.5vh,14px);width:min(680px,calc(100vw - var(--bx) - var(--bw) - 12vw));max-height:calc(100vh - 13vh);overflow:auto;padding:20px 22px;display:none;scrollbar-width:thin;scrollbar-color:#ff3b3388 transparent;background:rgba(28,10,32,.93)}
#sr-title .panel.on{display:block;animation:srFadeUp .25s both}
#sr-title .panel h3{margin:0 0 10px;font:400 30px/1 Anton,Impact,"Arial Black",sans-serif;letter-spacing:.02em;color:#fff0d6}
#sr-title .panel .sr-menu{margin:0 -10px}
#sr-title .foot{position:absolute;left:var(--bx);bottom:18px}
#sr-title .spot{position:absolute;right:max(4vw,20px);bottom:18px;text-align:right;color:#fff0d6;text-shadow:0 1px 8px #1c0a20cc;transition:opacity .6s}
#sr-title .spot b{display:block;font:400 clamp(20px,2.3vw,34px)/1.05 Anton,Impact,sans-serif;letter-spacing:.02em}
#sr-title .spot span{font:600 16px/1.3 "Barlow Condensed","Arial Narrow",Arial,sans-serif;letter-spacing:.05em}
#sr-title.panel-open .spot,#sr-title .spot.off{opacity:0}
#install-app{background:#fff0d6!important;color:#1c0a20!important;box-shadow:none!important;border-radius:4px!important}
/* the picture opens like an eye out of a red sun when a game starts */
#sr-iris{position:absolute;inset:0;overflow:hidden;visibility:hidden;pointer-events:none;z-index:9}
#sr-iris i{position:absolute;left:50%;top:50%;width:0;height:0;border-radius:50%;transform:translate(-50%,-50%);box-shadow:0 0 0 220vmax #ff3b33}
#sr-iris.on{visibility:visible}#sr-iris.on i{animation:srIris .95s cubic-bezier(.7,0,.75,.4) both}
@keyframes srIris{0%,12%{width:0;height:0}100%{width:150vmax;height:150vmax}}
/* pause: two columns (header + menu | stats panel); one column on phones. Every column scrolls on its own. */
#sr-pause{position:absolute;inset:0;pointer-events:auto;transition:opacity .25s,visibility .25s;background:linear-gradient(90deg,rgba(28,10,32,.94) 0%,rgba(28,10,32,.7) 45%,rgba(28,10,32,.4) 100%);
 display:grid;grid-template-columns:minmax(250px,1fr) minmax(0,min(540px,48vw));grid-template-rows:auto minmax(0,1fr) auto;column-gap:clamp(20px,4vw,64px);row-gap:clamp(10px,3vh,28px);
 padding:clamp(16px,7vh,72px) max(5vw,24px) clamp(14px,5vh,48px)}
#sr-pause .hdr{grid-area:1/1;min-width:0}
#sr-pause .hdr h1{margin:0;font:400 clamp(52px,8vw,96px)/1 Anton,Impact,"Arial Black",sans-serif;letter-spacing:.02em;color:#fff0d6}
#sr-pause .hdr p{margin:2px 0 0;font:600 16px "Barlow Condensed","Arial Narrow",Arial,sans-serif;letter-spacing:.3em;text-transform:uppercase;color:#ffc46b;white-space:nowrap}
#sr-pause .hdr .sr-prog{margin-top:8px;letter-spacing:.16em;font-size:13px}#sr-pause .hdr .sr-prog .tr{width:min(160px,22vw)}
.sr-prog{display:flex;align-items:center;gap:10px;font:600 14px "Barlow Condensed","Arial Narrow",sans-serif;letter-spacing:.2em;text-transform:uppercase;color:#ffd0a8}
.sr-prog:empty{display:none}
.sr-prog .tr{width:150px;height:6px;border-radius:3px;background:#ffffff22;overflow:hidden}
.sr-prog .tr i{display:block;height:100%;background:var(--grad);border-radius:3px}
#sr-pause .menuwrap{grid-area:2/1;min-height:0;max-height:100%;align-self:start;overflow-y:auto;overflow-x:hidden;scrollbar-width:thin;scrollbar-color:#ff6a2f55 transparent;padding:2px 6px 2px 0}
#sr-pause .menuwrap .sr-note-s:empty{display:none}
#sr-pause .sr-menu.main{max-width:440px}
#sr-pause .menuwrap .hint{padding:12px 20px 0}
#sr-pause .side{grid-area:1/2/4/3;min-height:0;max-height:100%;align-self:start;overflow-y:auto;overflow-x:hidden;padding:18px 22px 20px;scrollbar-width:thin;scrollbar-color:#ff6a2f66 transparent;container-type:inline-size;background:rgba(28,10,32,.78);border-top:2px solid #ff6a2f}
#sr-pause .side:empty{display:none}
#sr-pause .side::before,#sr-pause .side::after{content:"";position:sticky;z-index:1;display:block;pointer-events:none;opacity:0;transition:opacity .2s}
#sr-pause .side::before{top:-18px;height:30px;margin:-18px -22px -12px;background:linear-gradient(180deg,rgba(28,10,32,.98),rgba(28,10,32,0))}
#sr-pause .side::after{bottom:-20px;height:46px;margin:-46px -22px 0;background:linear-gradient(180deg,rgba(28,10,32,0),rgba(28,10,32,.97) 75%)}
#sr-pause .side.ovf-t::before,#sr-pause .side.ovf-b::after{opacity:1}
#sr-pause .side h3{margin:0 0 10px;font:400 28px/1 Anton,Impact,"Arial Black",sans-serif;letter-spacing:.05em}
#sr-pause .side h4.sec{margin:16px 0 6px;font:400 15px Anton,Impact,sans-serif;letter-spacing:.1em;color:#ff6a2f}
#sr-pause .side .objc{margin:0 0 16px;padding:10px 12px 11px 14px;background:linear-gradient(90deg,rgba(255,122,61,.16),rgba(255,61,139,.04));border-left:3px solid #ff6a2f}
#sr-pause .side .objc h4.sec{margin:0 0 3px;font-size:13px}
#sr-pause .side .objc .ob{font:600 18px/1.3 "Barlow Condensed","Arial Narrow",Arial,sans-serif}
#sr-pause .side .nosave{margin:-2px 0 10px;font:500 15px/1.3 Barlow,sans-serif;color:#ffb38a}
#sr-pause .stats{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:5px 18px;font:500 17px/1.2 "Barlow Condensed","Arial Narrow",Arial,sans-serif}
#sr-pause .stats span{color:#ffffffd6;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#sr-pause .stats b{font-weight:700;text-align:right;white-space:nowrap}
#sr-pause .stats b.done{color:#7dffa8}
@container (min-width:400px){#sr-pause .stats.shells{grid-template-columns:minmax(0,1fr) auto minmax(0,1fr) auto}}
#sr-pause .foot{grid-area:3/1;align-self:end;display:flex;flex-wrap:wrap;gap:4px 16px;}
#sr-pause .foot kbd{font-size:12px!important}
#sr-pause .foot .pg{display:none}#sr-pause.scrollable .foot .pg{display:inline}
#sr-pause[data-page=settings] .menuwrap{grid-column:1 / -1;max-width:680px}
/* map */
#sr-map{position:absolute;inset:0;background:#0d0a18;pointer-events:auto;transition:opacity .25s,visibility .25s;cursor:grab;--mt:64px;--mb:44px}
#sr-map.drag{cursor:grabbing}
#sr-map canvas{position:absolute;inset:0;width:100%;height:100%}
#sr-map .top{position:absolute;left:0;right:0;top:0;display:flex;align-items:center;justify-content:space-between;gap:18px;padding:10px 24px 11px;background:linear-gradient(180deg,rgba(13,9,24,.98),rgba(16,9,30,.94));box-shadow:0 6px 18px #0007;pointer-events:none}
#sr-map .top::after{content:"";position:absolute;left:0;right:0;bottom:0;height:2px;background:linear-gradient(90deg,#ff6a2f,#ff3b33 40%,#8a1238 75%,transparent)}
#sr-map .top .ttl{display:flex;align-items:baseline;gap:6px 16px;flex-wrap:wrap}
#sr-map .top h2{margin:0;font:400 36px/1 Anton,Impact,"Arial Black",sans-serif;letter-spacing:.04em;text-shadow:0 3px 0 #000a;white-space:nowrap}
#sr-map .top p{margin:0;font:600 14px "Barlow Condensed","Arial Narrow",Arial,sans-serif;letter-spacing:.28em;text-transform:uppercase;color:#ffc46b;white-space:nowrap}
#sr-map .top .meta{display:flex;flex-direction:column;align-items:flex-end;gap:5px;min-width:0}
#sr-map .top .cursor{font:600 14px "Barlow Condensed","Arial Narrow",Arial,sans-serif;letter-spacing:.1em;text-transform:uppercase;color:#ffffffc0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:46vw;min-height:1.2em}
#sr-map .help{position:absolute;left:0;right:0;bottom:0;display:flex;flex-wrap:wrap;justify-content:center;gap:2px 18px;padding:8px 16px 9px;background:linear-gradient(0deg,rgba(13,9,24,.98),rgba(16,9,30,.94));border-top:1px solid var(--line);font:600 14px/1.7 "Barlow Condensed","Arial Narrow",Arial,sans-serif;letter-spacing:.05em;color:#ffffffd0;pointer-events:none}
#sr-map .help span{white-space:nowrap}
@media (max-width:1100px){#sr-map .help{font-size:13px;gap:2px 11px;letter-spacing:.03em}}
#sr-map .help kbd{margin-right:4px!important}
#sr-map .legend{position:absolute;right:0;top:var(--mt);bottom:var(--mb);width:224px;padding:12px 14px 12px 16px;border-width:0 0 0 1px;background:rgba(28,10,32,.9);box-shadow:-8px 0 24px #0006;pointer-events:auto;overflow:auto;scrollbar-width:thin;scrollbar-color:#ff6a2f55 transparent;transition:width .2s}
#sr-map .legend h4{margin:0 0 6px;font:400 18px Anton,Impact,"Arial Black",sans-serif;letter-spacing:.07em;color:#ff6a2f}
#sr-map .legend h4.hd{display:flex;align-items:center;justify-content:space-between;gap:10px;cursor:pointer}
#sr-map .legend h4.hd kbd{font-size:13px}
#sr-map .legend .r{display:flex;align-items:center;gap:9px;font:600 15px/1.15 "Barlow Condensed","Arial Narrow",Arial,sans-serif;padding:2px 0}
#sr-map .legend img{width:20px;height:20px;flex:none}
#sr-map .legend .sep{height:1px;margin:8px 0;background:var(--line)}
#sr-map .legend .tg{margin-top:8px;font:600 14px/1.3 "Barlow Condensed","Arial Narrow",Arial,sans-serif;opacity:.8}
#sr-map.leg-closed .legend{bottom:auto;top:calc(var(--mt) + 10px);right:10px;width:auto;padding:7px 12px;border-width:1px;border-radius:4px}
#sr-map.leg-closed .legend h4.hd{margin:0;font-size:16px}
#sr-map.leg-closed .legend .rows{display:none}
#sr-map.leg-overlay .legend{width:min(250px,78vw)}
@media (max-height:620px){#sr-map .legend .r{font-size:14px;padding:1px 0}#sr-map .legend img{width:18px;height:18px}#sr-map .legend{padding:9px 12px}#sr-map .legend h4{font-size:16px;margin-bottom:4px}
 #sr-map .top{padding:7px 20px 8px}#sr-map .top h2{font-size:30px}#sr-map .help{padding:5px 12px 6px;font-size:13px}}
/* animations */
@keyframes srBlink{50%{opacity:.35}}
@keyframes srSkipIn{0%{opacity:0}100%{opacity:1}}
@keyframes srPop{0%{transform:scale(1.15)}100%{transform:none}}
@keyframes srMoneyUp{0%{transform:scale(1.18);color:#7dffa8}100%{transform:none}}
@keyframes srMoneyDown{0%{transform:translateX(-6px);color:#ff6a7a}30%{transform:translateX(5px)}60%{transform:translateX(-3px)}100%{transform:none}}
@keyframes srDelta{0%{opacity:0;transform:translateY(6px)}12%{opacity:1;transform:none}75%{opacity:1}100%{opacity:0;transform:translateY(-10px)}}
@keyframes srStarFlash{0%{opacity:1}100%{opacity:.18}}
@keyframes srNoteIn{0%{opacity:0;transform:translateX(-24px)}100%{opacity:1;transform:none}}
@keyframes srHit{0%{opacity:1;transform:scale(.7)}100%{opacity:0;transform:scale(1.25)}}
@keyframes srPulse{0%{transform:translateX(-50%) scale(1)}100%{transform:translateX(-50%) scale(1.08)}}
@keyframes srEq{0%{height:3px}100%{height:16px}}
@keyframes srObjNew{0%{box-shadow:0 0 0 0 #ff6a2fcc}100%{box-shadow:0 0 0 18px #ff6a2f00}}
@keyframes srFlash{0%{opacity:1}100%{opacity:0}}
@keyframes srLow{0%,100%{opacity:.25}50%{opacity:.9}}
@keyframes srBigIn{0%{opacity:0;transform:scale(1.5);letter-spacing:.4em;filter:blur(10px)}60%{opacity:1;filter:blur(0)}100%{transform:none;letter-spacing:.04em}}
@keyframes srFadeUp{0%{opacity:0;transform:translateY(14px)}100%{opacity:1;transform:none}}
@keyframes srRule{0%{transform:scaleX(0)}100%{transform:scaleX(1)}}
@keyframes srShake{0%,100%{margin-left:0}20%{margin-left:-10px}40%{margin-left:9px}60%{margin-left:-6px}80%{margin-left:4px}}
/* responsive */
@media (max-width:1000px){#hud{--rs:170px;--pad:16px}#sr-money{font-size:27px}#sr-weapon svg{width:80px;height:32px}#sr-speedo{transform:scale(.85);transform-origin:bottom right}#sr-speedo.on{transform:scale(.85)}}
@media (max-width:760px),(max-height:520px){#hud{--rs:128px;--pad:12px}#sr-money{font-size:23px}#sr-clock{font-size:16px}
 #sr-weapon{padding:4px 8px}#sr-weapon svg{width:62px;height:26px}#sr-weapon .ammo{font-size:20px;min-width:50px}
 #sr-speedo{transform:scale(.66);transform-origin:bottom right}#sr-speedo.on{transform:scale(.66)}#sr-loc.car{bottom:calc(var(--pad) + 140px)}
 #sr-sub{font-size:16px;bottom:calc(var(--pad) + 40px)}#sr-obj{font-size:14px;padding:5px 12px}#sr-help{font-size:15px;max-width:60vw}
 #hud.timeron #sr-help,#hud.timeron #sr-notes{max-width:calc(50vw - 84px)}
 #sr-chat{font-size:13px;max-width:46vw}#sr-skip{font-size:13px}
 .sr-note{font-size:14px}#sr-radio .st{font-size:28px}#sr-loc .d{font-size:24px}#sr-radar .zone{display:none}
 .sr-item{font-size:19px;padding:7px 14px 7px 16px}.sr-item .val{font-size:16px}.sr-menu{min-width:220px}
 #sr-slots div{width:40px;height:28px}#sr-slots svg{width:34px;height:14px}}
@media (max-width:760px){
 #sr-map .top{padding:8px 12px 9px;flex-direction:column;align-items:flex-start;gap:4px}#sr-map .top h2{font-size:26px}#sr-map .top p{font-size:12px;letter-spacing:.18em}
 #sr-map .top .meta{align-items:flex-start}#sr-map .top .cursor{max-width:calc(100vw - 24px);font-size:13px}
 #sr-map .help{font-size:12.5px;gap:0 12px;padding:6px 10px 7px}
 #sr-pause{grid-template-columns:minmax(0,1fr);grid-template-rows:auto auto minmax(0,1fr) auto;padding:max(4vh,16px) 5vw max(3vh,12px);row-gap:12px}
 #sr-pause .hdr h1{font-size:52px}#sr-pause .hdr p{font-size:14px}
 #sr-pause .menuwrap{grid-area:2/1;max-height:none}#sr-pause[data-page=settings] .menuwrap{grid-row:2 / 4;max-height:100%}
 #sr-pause .side{grid-area:3/1;padding:12px 14px 14px}#sr-pause .side::after{margin:-46px -14px 0;bottom:-14px}#sr-pause .side::before{top:-12px;margin:-12px -14px -18px}
 #sr-pause .stats{font-size:15px;gap:3px 14px}#sr-pause .side h3{font-size:22px}#sr-pause .side .objc .ob{font-size:16px}
 #sr-pause .foot{grid-area:4/1;font-size:12px;gap:2px 12px}
 #sr-obj{left:calc(var(--pad) + var(--rs) + 12px);right:var(--pad);bottom:var(--pad);transform:none;max-width:none;width:auto}#sr-obj.off{transform:translateY(8px)}
 #sr-sub{width:calc(100vw - 2 * var(--pad));bottom:calc(var(--pad) + var(--rs) + 30px)}
 #sr-help,#sr-notes{max-width:calc(54vw - var(--pad))}#sr-chat{max-width:42vw}
 #sr-obj{flex-wrap:wrap;row-gap:0}#sr-obj .txt{-webkit-line-clamp:3;flex:1 1 0}#sr-obj .dist{flex-basis:100%;margin-left:20px;font-size:13px}
 .sr-item{letter-spacing:.04em;gap:12px}.sr-slider{width:clamp(70px,22vw,150px)}#sr-map.leg-overlay .legend{background:rgba(28,10,32,.97)}#sr-pause .foot .pg,#sr-pause.scrollable .foot .pg{display:none}
 #hud.objon #sr-loc:not(.car){bottom:calc(var(--pad) + var(--objH,40px) + 12px)}
 #hud.touch #sr-obj{left:var(--pad);bottom:calc(var(--pad) + 176px)}#hud.touch #sr-sub{bottom:calc(var(--pad) + 176px + var(--objH,40px) + 10px)}
 #hud.touch #sr-help,#hud.touch #sr-notes{max-width:calc(100vw - var(--rs) - 3 * var(--pad) - 14px)}}
@media (max-height:520px) and (min-width:761px){
 #sr-pause .stats{font-size:15px;gap:2px 14px}}
@media (max-height:560px){
 #sr-pause{padding-top:max(3vh,10px);padding-bottom:max(3vh,10px);row-gap:8px}#sr-pause .hdr h1{font-size:46px}#sr-pause .side{padding:12px 16px 14px}#sr-pause .side h3{font-size:24px}}
#hud.touch #sr-radar{bottom:auto;top:var(--pad);transform-origin:left top}
#hud.touch #sr-help,#hud.touch #sr-notes{left:calc(var(--pad) + var(--rs) + 18px);top:calc(var(--pad) + 34px)}
#hud.touch #sr-notes.below{top:calc(var(--pad) + 42px + var(--helpH,0px))}
#hud.touch #sr-speedo{bottom:auto;top:calc(var(--pad) + 190px);transform:scale(.6);transform-origin:top right}
/* phones (portrait): top row = radar | timer | status column; help & notes drop below the radar so they never cover
   the money / weapon column, the speedometer sits under the police chatter, location & radio toasts stay clear of
   the touch buttons; the shop becomes a single column that ends above them */
@media (max-width:760px){
 #sr-timer{font-size:28px;padding:3px 10px 5px}#sr-timer small{font-size:9px;letter-spacing:.2em}
 #hud.touch #sr-help,#hud.touch #sr-notes{left:var(--pad);top:calc(var(--pad) + var(--rs) + 30px);max-width:calc(60vw - 2 * var(--pad))}
 #hud.touch #sr-notes.below{top:calc(var(--pad) + var(--rs) + 38px + var(--helpH,0px))}
 #hud.touch #sr-chat{max-width:40vw}
 #hud.touch #sr-speedo{top:calc(var(--pad) + var(--rs) + 176px)}
 #hud.touch #sr-loc,#hud.touch #sr-loc.car,#hud.touch.objon #sr-loc:not(.car){bottom:calc(var(--pad) + 176px + var(--objH,40px) + 14px)}
 #hud.touch #sr-radio{top:34vh}
 body.sr-shopon #sr-tr,body.sr-shopon #sr-radar,body.sr-shopon #sr-speedo{opacity:0!important}
 #sr-shop,#sr-shop.on{top:var(--pad);transform:translateX(-50%);width:calc(100vw - 2 * var(--pad))}
 #sr-shop .hd{padding:12px 16px 10px}#sr-shop .hd h2{font-size:28px}#sr-shop .hd p{font-size:12px;letter-spacing:.1em}
 #sr-shop .body{grid-template-columns:1fr;min-height:0}
 #sr-shop ul{border-right:0;border-bottom:1px solid var(--line);max-height:max(120px,calc(100vh - 290px))}
 #hud.touch #sr-shop ul{max-height:max(120px,calc(100vh - 460px))}
 #sr-shop li{font-size:17px;padding:8px 14px}
 #sr-shop.ovf-b .more.dn,#sr-shop.ovf-t .more.up{display:none}
 #sr-shop.ovf-b ul{-webkit-mask-image:linear-gradient(180deg,#000 calc(100% - 34px),transparent);mask-image:linear-gradient(180deg,#000 calc(100% - 34px),transparent)}
 #sr-shop .info{padding:10px 14px 12px;gap:6px;font-size:15px}#sr-shop .info h3{font-size:22px}#sr-shop .info .pr{font-size:22px}#sr-shop .info svg{display:none}
 #sr-shop .ft{flex-wrap:wrap;gap:2px 12px;font-size:13px}
}
/* ---------- touch screens: close buttons, tappable prompts, map zoom buttons ---------- */
.sr-x{position:absolute;right:10px;top:50%;transform:translateY(-50%);width:40px;height:40px;display:grid;place-items:center;padding:0;border-radius:50%;border:2px solid #fff9;background:#0006;color:#fff;font:700 19px/1 Barlow,Arial,sans-serif;cursor:pointer;pointer-events:auto}
.sr-x:hover,.sr-x:active{background:#ff3b33}
#sr-shop .hd{position:relative;padding-right:60px}
#sr-map .top{padding-right:64px}
#sr-shop .info .buy{margin-top:2px;padding:10px 14px;border:0;border-radius:4px;background:var(--grad);color:#fff;font:700 19px "Barlow Condensed","Arial Narrow",Arial,sans-serif;letter-spacing:.08em;text-transform:uppercase;cursor:pointer}
#sr-shop .info .buy.dis{background:#ffffff1f;color:#ffb3bd}
#sr-map .zbtns{position:absolute;right:12px;bottom:calc(var(--mb) + 100px);display:flex;flex-direction:column;gap:8px;pointer-events:auto}
#sr-map .zbtns button{width:46px;height:46px;border-radius:50%;border:2px solid #fff8;background:rgba(28,10,32,.85);color:#fff;font:700 24px/1 Barlow,Arial,sans-serif;padding:0}
#sr-map .zbtns button:active{background:#ff3b33}
#sr-map:not(.leg-closed):not(.leg-overlay) .zbtns{right:236px}
#sr-map .legend .coll{cursor:pointer}
#hud.touch #sr-map.leg-closed .legend{right:72px}
#sr-map .help b{color:#ffb38a}
#sr-help.tap.on{pointer-events:auto;cursor:pointer;border-left-color:#ffc46b;box-shadow:0 0 0 2px #ffc46b88,0 6px 18px #0007}
#hud.touch #sr-skip{top:auto;bottom:calc(var(--pad) + 6px);right:50%;transform:translateX(50%);padding:9px 18px;font-size:15px;white-space:nowrap;pointer-events:none}
#hud.touch #sr-skip b{font-size:20px;line-height:.8}
/* the top-right touch row (index.html #touch-top: map + pause) sits over the status column on phones: move it down */
@media (max-width:760px){
 #hud.touch #sr-tr{top:calc(var(--pad) + 46px)}
 #hud.touch #sr-speedo{top:calc(var(--pad) + var(--rs) + 222px)}
 #hud.touch #sr-shop ul{max-height:max(120px,calc(100vh - 340px))}
}
/* short landscape screens (phones on their side): the shop sits at the top and fits the height (the touch buttons are
   hidden while it is open, index.html), two columns, no weapon picture */
@media (max-height:520px){
 body.sr-shopon #sr-tr,body.sr-shopon #sr-radar,body.sr-shopon #sr-speedo{opacity:0!important}
 #sr-shop,#sr-shop.on{top:6px;transform:translateX(-50%);width:min(760px,calc(100vw - 2 * var(--pad)))}
 #sr-shop .hd{padding:8px 60px 7px 16px}#sr-shop .hd h2{font-size:26px}#sr-shop .hd p{font-size:12px;letter-spacing:.1em}
 #sr-shop .body{min-height:0}
 #sr-shop ul{max-height:max(110px,calc(100vh - 140px))}
 #sr-shop li{font-size:17px;padding:6px 14px}
 #sr-shop .info{padding:10px 14px;gap:6px;font-size:15px}#sr-shop .info h3{font-size:22px}#sr-shop .info .pr{font-size:20px}#sr-shop .info svg{display:none}
 #sr-shop .info .buy{padding:7px 12px;font-size:16px}
 #sr-shop .ft{padding:6px 14px;font-size:13px}#sr-shop .ft .m{font-size:17px}
 #hud.touch #sr-skip{bottom:3px;padding:5px 14px;font-size:13px}
}
/* wider screens: the touch row sits left of the status column instead (index.html), nothing moves */
/* the row of weapons shows for a moment only: last in its column, so that money and stars never move */
#sr-slots{order:5}#sr-chat{order:6}
/* ---------- in the air: instruments (canvas, bottom right) and warnings ---------- */
#sr-fly{position:absolute;right:calc(var(--pad) - 6px);bottom:calc(var(--pad) - 8px);width:336px;height:232px;opacity:0;visibility:hidden;transition:opacity .3s,visibility .3s}
#sr-fly.on{opacity:1;visibility:visible}
#sr-fly.chute{width:190px;height:150px}
#sr-warn{position:absolute;left:50%;top:20vh;transform:translateX(-50%);display:flex;flex-direction:column;align-items:center;gap:6px;pointer-events:none}
#sr-warn b{white-space:nowrap;padding:4px 16px 5px;background:#ff2d3e;color:#fff;font:700 24px/1.1 "Barlow Condensed","Arial Narrow",Arial,sans-serif;letter-spacing:.06em;animation:srBlink .5s infinite}
#sr-warn b.soft{background:rgba(28,10,32,.82);color:#ffc46b;animation:none}
#hud.air #sr-weapon,#hud.air #sr-slots,#hud.chute #sr-weapon,#hud.chute #sr-slots{display:none}
#hud.air #sr-loc{bottom:calc(var(--pad) + 236px)!important}#hud.chute #sr-loc,#hud:not(.touch):has(#sr-fly.chute.on) #sr-loc{bottom:calc(var(--pad) + 156px)!important}
#hud.air:not(.touch) #sr-sub,#hud.air:not(.touch) #sr-obj{max-width:calc(100vw - var(--rs) - 336px - 5*var(--pad));left:calc(50% + (var(--rs) - 336px)/2)}
#hud.panel:not(.touch) #sr-obj{bottom:auto;top:calc(var(--pad) + 4px);left:auto;right:var(--pad);transform:none;max-width:336px}
#hud.air:not(.touch) #sr-sub{width:min(860px,calc(100vw - var(--rs) - 336px - 5*var(--pad)))}
@media (max-width:1000px),(max-height:520px){#hud:not(.touch) #sr-fly{transform:scale(.72);transform-origin:right bottom}}
/* ---------- touch layout: left column = radar, speed, stick; right = status, buttons (index.html); the middle is for words ---------- */
#hud.touch{--colL:176px;--colR:222px}
#hud.touch #sr-purse{position:absolute;left:calc(var(--rs) + 20px);top:-2px;margin:0}
#hud.touch.air #sr-purse,#hud.touch.chute #sr-purse{display:none}
#hud.touch .sr-delta{bottom:auto;top:100%}
#hud.touch #sr-radar .zone{display:none}
#hud.touch #sr-speedo,#hud.touch #sr-speedo.on{left:var(--pad);right:auto;bottom:auto;top:calc(var(--pad) + var(--rs) + 24px);width:var(--rs);height:30px;transform:none}
#hud.touch #sr-speedo svg,#hud.touch #sr-speedo .gear,#hud.touch #sr-speedo .vname{display:none}
#hud.touch #sr-speedo .num{position:static;display:inline-block;width:62px;text-align:right;font-size:26px;line-height:26px}
#hud.touch #sr-speedo .unit{position:static;display:inline-block;margin-left:5px;font-size:13px;letter-spacing:.02em}
#hud.touch #sr-speedo .vhp{left:8px;right:8px;bottom:0}
#hud.touch #sr-fly,#hud.touch #sr-fly.chute{right:auto;bottom:auto;left:calc(var(--pad) + var(--rs) + 10px);top:var(--pad);width:184px;height:66px}
#hud.touch.air #sr-help,#hud.touch.air #sr-notes,#hud.touch.chute #sr-help,#hud.touch.chute #sr-notes{top:calc(var(--pad) + 74px)}
#hud.touch.air #sr-notes.below,#hud.touch.chute #sr-notes.below{top:calc(var(--pad) + 82px + var(--helpH,0px))}
#hud.touch #sr-loc,#hud.touch.air #sr-loc,#hud.touch.chute #sr-loc,#hud.touch #sr-loc.car,#hud.touch.objon #sr-loc:not(.car){left:var(--colL);right:var(--colR);text-align:center;bottom:calc(var(--pad) + var(--objH,0px) + 12px)!important}
#hud.touch.subon #sr-loc{opacity:0}
@media (min-width:761px){
 #hud.touch #sr-obj{left:var(--colL);right:var(--colR);transform:none;max-width:none;width:fit-content;margin:0 auto}#hud.touch #sr-obj.off{transform:translateY(8px)}
 #hud.touch #sr-sub{left:var(--colL);right:var(--colR);transform:none;width:auto;max-width:none}
 #hud.touch #sr-help,#hud.touch #sr-notes{max-width:min(300px,34vw)}
 #hud.touch #sr-radio{left:calc(50% + 210px);top:58px}#hud.touch #sr-radio .st{font-size:22px}#hud.touch #sr-radio .ge{font-size:12px;letter-spacing:.08em}
 body[data-phase=cutscene] #hud.touch #sr-sub{left:8vw;right:8vw}
}
@media (max-width:760px){
 #hud.touch #sr-loc,#hud.touch #sr-loc.car,#hud.touch.air #sr-loc,#hud.touch.objon #sr-loc:not(.car){left:var(--pad);right:var(--pad);bottom:calc(var(--pad) + 214px + var(--objH,0px))!important}
 #hud.touch #sr-obj{bottom:calc(var(--pad) + 206px)}#hud.touch #sr-sub{bottom:calc(var(--pad) + 206px + var(--objH,40px) + 10px)}
 #hud.touch #sr-help,#hud.touch #sr-notes,#hud.touch.air #sr-help,#hud.touch.air #sr-notes{top:calc(var(--pad) + var(--rs) + 62px)}
 #hud.touch #sr-notes.below,#hud.touch.air #sr-notes.below{top:calc(var(--pad) + var(--rs) + 70px + var(--helpH,0px))}
 #hud.touch #sr-fly,#hud.touch #sr-fly.chute{left:var(--pad);top:calc(var(--pad) + var(--rs) + 24px)}
 #hud.touch.air #sr-help,#hud.touch.air #sr-notes,#hud.touch.chute #sr-help,#hud.touch.chute #sr-notes{top:calc(var(--pad) + var(--rs) + 100px)}
 #hud.touch.air #sr-notes.below,#hud.touch.chute #sr-notes.below{top:calc(var(--pad) + var(--rs) + 108px + var(--helpH,0px))}
}
@media (min-width:761px) and (max-width:1000px),(max-height:520px) and (min-width:761px){ /* the clock of a mission has the top centre: words start below it */
 #hud.touch.timeron #sr-help,#hud.touch.timeron #sr-notes{top:calc(var(--pad) + 66px);max-width:min(300px,34vw)}#hud.touch.timeron #sr-notes.below{top:calc(var(--pad) + 74px + var(--helpH,0px))}
 #hud.touch #sr-chat{max-width:min(270px,34vw)}#hud.touch.timeron #sr-chat{margin-top:0}}
/* big messages wait while a menu covers the game */
body[data-phase=paused] #sr-big,body[data-phase=map] #sr-big{opacity:0!important;visibility:hidden}
/* driver's seat: wheel and dials stay free, the objective goes to the top right corner */
#hud.cabin:not(.touch) #sr-obj{bottom:auto;top:calc(var(--pad) + 104px);left:auto;right:var(--pad);transform:none;max-width:min(336px,34vw)}
#hud.cabin:not(.touch) #sr-sub{bottom:calc(var(--pad) + 8px)}
#hud.cabin:not(.touch) #sr-chat{transform:translateY(112px)}
#hud.cabin:not(.touch) #sr-obj *{-webkit-line-clamp:3;font-size:15px}
@media (max-width:760px),(max-height:520px){#hud.bigsub #sr-sub{font-size:21px}}
@media (max-height:520px){#sr-pause .sr-item{padding-top:5px;padding-bottom:6px}#hud.touch #sr-pause .foot{display:none}}
/* title and controls on small screens */
@media (max-width:1100px){#sr-title .panel .sr-item{font-size:19px;padding-top:6px;padding-bottom:7px}.sr-ctrl{font-size:15px;gap:0 10px}}
@media (max-width:760px) and (orientation:portrait){
 #sr-title .shade{background:linear-gradient(180deg,rgba(28,10,32,.86) 0%,rgba(28,10,32,.62) 55%,rgba(28,10,32,.3) 78%,rgba(28,10,32,.75) 100%)}
 #sr-title .menuwrap,#sr-title .confirm{width:min(84vw,420px)}
 #sr-title .panel{left:4vw;right:4vw;width:auto;top:3vh;max-height:94vh;z-index:2;background:rgba(28,10,32,.97)}
 #sr-title .foot{display:none}}
@media (max-height:660px) and (min-height:521px) and (min-width:761px){ /* laptops with little height: the whole menu fits */
 #sr-title .menuwrap .sr-item,#sr-title .confirm .sr-item{font-size:19px;padding-top:4px;padding-bottom:5px}#sr-title .menuwrap .lbl small{font-size:12.5px;margin-top:1px}
 #sr-title .menuwrap,#sr-title .confirm{top:calc(var(--by) + var(--bw)*.86 + 8px);max-height:calc(100vh - var(--by) - var(--bw)*.86 - 40px)}#sr-title .foot{bottom:10px}}
@media (max-height:520px) and (orientation:landscape){
 #sr-title .menuwrap,#sr-title .confirm{left:calc(var(--bx) + var(--bw) + 5vw);top:9vh;width:min(400px,calc(100vw - var(--bx) - var(--bw) - 9vw));max-height:84vh}
 #sr-title .shade{background:linear-gradient(90deg,rgba(28,10,32,.9) 0%,rgba(28,10,32,.6) 60%,rgba(28,10,32,.3) 100%)}
 #sr-title .sr-item{font-size:20px;padding-top:7px;padding-bottom:8px}
 #sr-title .panel{left:4vw;right:4vw;width:auto;top:10px;max-height:calc(100vh - 20px);padding:12px 16px;z-index:2;background:rgba(28,10,32,.97)}
 #sr-title .foot,#sr-title .spot{display:none}}

`;

// ------------------------------------------------------------------------------------------
// flight instruments (canvas, CSS px). The horizon is the red sun of the logo: ember sky over ink ground.
// ------------------------------------------------------------------------------------------
const FC = { ink: '#1c0a20', cream: '#fff0d6', red: '#ff3b33', dim: 'rgba(255,240,214,.55)', panel: 'rgba(28,10,32,.8)' };
const flyFont = (px, w = 700) => `${w} ${px}px "Barlow Condensed","Arial Narrow",Arial,sans-serif`;
const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'];
// attitude disc of radius r at the origin; k = px per radian of pitch
function drawHorizon(c, r, pitch, bank, k, ladder) {
  c.save();
  c.beginPath(); c.arc(0, 0, r, 0, TAU); c.clip();
  c.rotate(-bank);
  const y = clamp(pitch, -1.2, 1.2) * k;
  const g = c.createLinearGradient(0, y - r * 1.6, 0, y); g.addColorStop(0, '#c41a3a'); g.addColorStop(0.6, '#ff3f33'); g.addColorStop(1, '#ff9a4a');
  c.fillStyle = g; c.fillRect(-r * 2, -r * 4, r * 4, r * 4 + y);
  c.fillStyle = '#33143a'; c.fillRect(-r * 2, y, r * 4, r * 4);
  c.fillStyle = FC.cream; c.fillRect(-r * 2, y - 1, r * 4, 2);
  if (ladder) {
    c.font = flyFont(11); c.textAlign = 'left'; c.textBaseline = 'middle'; c.lineWidth = 1.5; c.strokeStyle = c.fillStyle = 'rgba(255,240,214,.85)';
    for (let d = -60; d <= 60; d += 10) {
      if (!d) continue;
      const yy = y - d * Math.PI / 180 * k; if (Math.abs(yy) > r * 0.74) continue;
      const w = d % 20 ? 10 : 19;
      c.beginPath(); c.moveTo(-w, yy); c.lineTo(w, yy); c.stroke();
      if (d % 20 === 0) c.fillText(Math.abs(d), w + 4, yy);
    }
  }
  c.restore();
  // fixed aircraft symbol: spread wings of a heron
  c.lineCap = 'round'; c.lineJoin = 'round';
  c.beginPath(); c.moveTo(-r * 0.56, 0); c.lineTo(-r * 0.2, 0); c.lineTo(0, r * 0.13); c.lineTo(r * 0.2, 0); c.lineTo(r * 0.56, 0);
  c.strokeStyle = FC.ink; c.lineWidth = r * 0.11; c.stroke(); c.strokeStyle = '#ffd36b'; c.lineWidth = r * 0.055; c.stroke();
  c.lineCap = 'butt';
}
function drawTape(c, x, y, w, h, val, step, big, px, left, red) {
  c.save();
  c.fillStyle = FC.panel; c.fillRect(x, y, w, h);
  c.beginPath(); c.rect(x, y, w, h); c.clip();
  const mid = y + h / 2, edge = left ? x + w : x, dir = left ? -1 : 1;
  if (red > 0) { const yy = mid - (red - val) * px; c.fillStyle = 'rgba(255,45,62,.75)'; c.fillRect(left ? x + w - 5 : x, yy, 5, h * 4); }
  c.strokeStyle = FC.dim; c.fillStyle = FC.dim; c.lineWidth = 1.5; c.font = flyFont(13, 600); c.textBaseline = 'middle'; c.textAlign = left ? 'right' : 'left';
  const n0 = Math.max(0, Math.floor((val - h / 2 / px) / step)), n1 = Math.ceil((val + h / 2 / px) / step);
  c.beginPath();
  for (let n = n0; n <= n1; n++) {
    const yy = mid - (n * step - val) * px, b = (n * step) % big === 0;
    c.moveTo(edge, yy); c.lineTo(edge + dir * (b ? 9 : 5), yy);
    if (b && Math.abs(yy - mid) > 17) c.fillText(n * step, edge + dir * 13, yy + 0.5);
  }
  c.stroke(); c.restore();
  // value window
  c.fillStyle = FC.cream; c.beginPath();
  c.moveTo(edge, mid - 14); c.lineTo(edge + dir * w, mid - 14); c.lineTo(edge + dir * w, mid + 14); c.lineTo(edge, mid + 14); c.lineTo(edge - dir * 6, mid); c.closePath(); c.fill();
  c.fillStyle = FC.ink; c.font = flyFont(24); c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(Math.round(val), x + w / 2, mid + 1);
}
function drawFlight(c, W, H, o) {
  const cx = W / 2, cy = 122, r = 76, tw = 62, th = 152, ty = cy - th / 2;
  // heading strip
  const hw = 176, hx = cx - hw / 2, deg = ((180 - o.heading * 180 / Math.PI) % 360 + 360) % 360, k = 1.5;
  c.save();
  c.fillStyle = FC.panel; c.fillRect(hx, 4, hw, 26); c.beginPath(); c.rect(hx, 4, hw, 26); c.clip();
  c.textAlign = 'center'; c.textBaseline = 'middle';
  for (let d = Math.ceil((deg - 65) / 15) * 15; d <= deg + 65; d += 15) {
    const x = cx + (d - deg) * k, m = ((d % 360) + 360) % 360;
    if (m % 45 === 0) { c.fillStyle = m === 0 ? '#ff8a5a' : FC.cream; c.font = flyFont(m % 90 ? 14 : 18); c.fillText(COMPASS[m / 45], x, 18); } else { c.fillStyle = FC.dim; c.fillRect(x - 0.75, 14, 1.5, 7); }
  }
  c.restore();
  if (o.tgt) { // bearing of the objective
    const x = cx + clamp(-o.tgt.brg * 180 / Math.PI * k, -hw / 2 + 6, hw / 2 - 6);
    c.fillStyle = o.tgt.col; c.strokeStyle = FC.ink; c.lineWidth = 1.5; c.beginPath(); c.moveTo(x, 34); c.lineTo(x - 7, 25); c.lineTo(x + 7, 25); c.closePath(); c.fill(); c.stroke();
  } else { c.fillStyle = FC.cream; c.beginPath(); c.moveTo(cx, 34); c.lineTo(cx - 5, 28); c.lineTo(cx + 5, 28); c.fill(); }
  // attitude
  c.save(); c.translate(cx, cy);
  c.beginPath(); c.arc(0, 0, r + 5, 0, TAU); c.fillStyle = FC.panel; c.fill();
  drawHorizon(c, r, o.pitch, o.bank, 108, true);
  c.strokeStyle = FC.cream; c.lineWidth = 2;
  for (const d of [-60, -45, -30, -20, -10, 0, 10, 20, 30, 45, 60]) { const a = d * Math.PI / 180 - Math.PI / 2, l = d % 30 ? 5 : 9; c.beginPath(); c.moveTo(Math.cos(a) * r, Math.sin(a) * r); c.lineTo(Math.cos(a) * (r - l), Math.sin(a) * (r - l)); c.stroke(); }
  c.rotate(-clamp(o.bank, -1.15, 1.15)); c.fillStyle = '#ffd36b'; c.beginPath(); c.moveTo(0, -r + 10); c.lineTo(-6, -r + 20); c.lineTo(6, -r + 20); c.closePath(); c.fill();
  c.restore();
  // speed and height
  drawTape(c, 6, ty, tw, th, o.kmh, 10, 50, 0.78, true, o.kind === 'plane' ? o.stall : 0);
  drawTape(c, W - 6 - tw, ty, tw, th, o.alt, 10, 50, 0.78, false, 0);
  if (o.tgt?.y != null) { const y = clamp(cy - (o.tgt.y - o.alt) * 0.78, ty + 5, ty + th - 5), x = W - 6 - tw; c.fillStyle = o.tgt.col; c.beginPath(); c.moveTo(x + 11, y); c.lineTo(x, y - 7); c.lineTo(x, y + 7); c.closePath(); c.fill(); }
  c.font = flyFont(13, 600); c.fillStyle = FC.cream; c.textBaseline = 'alphabetic'; c.shadowColor = '#1c0a20'; c.shadowBlur = 4;
  c.textAlign = 'center'; c.fillText('km/h', 6 + tw / 2, ty - 5); c.fillText('altura m', W - 6 - tw / 2, ty - 5);
  // climb: a bar that grows from the middle of the height tape
  const vy = clamp(o.vy, -15, 15), vh = vy / 15 * (th / 2 - 4);
  c.shadowBlur = 0; c.fillStyle = 'rgba(28,10,32,.6)'; c.fillRect(W - 4, ty, 4, th); c.fillStyle = vy < -8 ? FC.red : '#ffc46b'; c.fillRect(W - 4, Math.min(cy, cy - vh), 4, Math.abs(vh));
  // power and state of the aircraft
  const bx = 72, bw = W - 168, by = H - 24;
  c.fillStyle = FC.panel; c.fillRect(bx, by, bw, 9); c.fillStyle = FC.cream; c.fillRect(bx, by, bw * o.thr, 9);
  c.fillStyle = 'rgba(28,10,32,.8)'; c.fillRect(bx, by + 11, bw, 4); c.fillStyle = o.hp < 0.3 ? FC.red : '#ffc46b'; c.fillRect(bx, by + 11, bw * o.hp, 4);
  c.shadowBlur = 4; c.fillStyle = FC.cream; c.font = flyFont(14, 600); c.textBaseline = 'middle';
  c.textAlign = 'left'; c.fillText(o.kind === 'heli' ? 'Colectivo' : 'Potencia', 8, by + 6); c.textAlign = 'right';
  c.fillText(o.agl < 120 && o.agl > 0.5 ? `Suelo ${Math.round(o.agl)} m` : o.name, W - 2, by + 6);
  c.shadowBlur = 0;
}
// phones: horizon, speed and height in one strip next to the radar
function drawFlightSmall(c, W, H, o) {
  c.fillStyle = FC.panel; c.beginPath(); c.moveTo(33, 0); c.lineTo(W, 0); c.lineTo(W, H); c.lineTo(33, H); c.arc(33, 33, 33, Math.PI / 2, -Math.PI / 2); c.fill();
  c.save(); c.translate(33, 33); drawHorizon(c, 28, o.pitch, o.bank, 40, false); c.restore();
  c.fillStyle = FC.cream; c.textBaseline = 'alphabetic'; c.textAlign = 'center';
  c.font = flyFont(26); c.fillStyle = o.kind === 'plane' && o.kmh < o.stall ? '#ff8a7a' : FC.cream; c.fillText(Math.round(o.kmh), 96, 28); c.fillStyle = FC.cream; c.fillText(Math.round(o.alt), 150, 28);
  c.font = flyFont(12, 600); c.fillStyle = FC.dim; c.fillText('km/h', 96, 42); c.fillText('altura m', 150, 42);
  c.fillStyle = o.vy < -8 ? FC.red : '#ffc46b'; const up = Math.abs(o.vy) > 0.6 ? Math.sign(o.vy) : 0;
  if (up) { c.beginPath(); c.moveTo(178, 22 - up * 6); c.lineTo(173, 22 + up * 3); c.lineTo(183, 22 + up * 3); c.fill(); }
  c.fillStyle = 'rgba(255,240,214,.2)'; c.fillRect(70, 50, 106, 6); c.fillStyle = FC.cream; c.fillRect(70, 50, 106 * o.thr, 6);
  c.fillStyle = o.hp < 0.3 ? FC.red : '#ffc46b'; c.fillRect(70, 58, 106 * o.hp, 3);
}
// parachute and free fall: height over whatever is below, and how fast it comes
function drawAltimeter(c, W, H, o) {
  const v = Math.max(0, -o.vy), col = v < 3.4 ? '#5df08a' : v < 7 ? '#ffc46b' : FC.red, word = !o.open ? 'Caída libre' : v < 3.4 ? 'Aterrizaje suave' : v < 7 ? 'Descenso normal' : 'Demasiado rápido';
  const D = o.small ? { t: 14, n: 30, x: W / 2, y1: 30, y2: 50 } : { t: 17, n: 60, x: W / 2, y1: 70, y2: 100 };
  c.fillStyle = FC.panel; c.fillRect(0, 0, W, H);
  c.textAlign = 'center'; c.textBaseline = 'alphabetic'; c.fillStyle = FC.cream; c.font = flyFont(D.n); c.fillText(`${Math.round(o.alt)} m`, D.x, D.y1);
  c.font = flyFont(D.t, 600); c.fillText(`${v.toFixed(0)} m/s · ${word}`, D.x, D.y2, W - 16);
  const y = H - (o.small ? 9 : 26), w = W - 24;
  c.fillStyle = 'rgba(255,240,214,.2)'; c.fillRect(12, y, w, o.small ? 4 : 10); c.fillStyle = col; c.fillRect(12, y, w * clamp(v / 14, 0.03, 1), o.small ? 4 : 10);
}

// ------------------------------------------------------------------------------------------
// small reusable keyboard/mouse menu list
// ------------------------------------------------------------------------------------------
class MenuList {
  constructor(el, hud) { this.el = el; this.hud = hud; this.items = []; this.sel = 0; }
  set(items) {
    this.items = items;
    this.sel = Math.max(0, items.findIndex((it) => !it.disabled?.()));
    this.render();
  }
  render() {
    const el = this.el;
    el.innerHTML = '';
    this.rows = this.items.map((it, i) => {
      const row = document.createElement('div');
      row.className = 'sr-item';
      row.innerHTML = `<span class="lbl">${esc(it.label)}${it.sub ? `<small>${esc(it.sub)}</small>` : ''}</span><span class="val"></span>`;
      row.addEventListener('mouseenter', () => { if (!it.disabled?.()) this.select(i, true); });
      row.addEventListener('click', (e) => {
        if (it.disabled?.()) return;
        this.select(i);
        if (it.type === 'slider') return;
        this.activate(0, e);
      });
      if (it.type === 'slider') {
        const val = row.querySelector('.val');
        val.innerHTML = '<span class="num"></span><div class="sr-slider"><i></i><b></b></div>';
        const tr = val.querySelector('.sr-slider');
        const setFrom = (ev) => {
          const r = tr.getBoundingClientRect();
          const k = clamp((ev.clientX - r.left) / r.width, 0, 1);
          let v = it.min + k * (it.max - it.min);
          v = Math.round(v / it.step) * it.step;
          it.set(+v.toFixed(3)); this.refresh();
        };
        tr.addEventListener('pointerdown', (ev) => {
          ev.preventDefault(); setFrom(ev);
          const mv = (e2) => setFrom(e2);
          const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); };
          addEventListener('pointermove', mv); addEventListener('pointerup', up);
        });
      }
      el.appendChild(row);
      return row;
    });
    this.refresh();
  }
  refresh() {
    this.items.forEach((it, i) => {
      const row = this.rows[i];
      if (!row) return;
      row.classList.toggle('sel', i === this.sel);
      row.classList.toggle('dis', !!it.disabled?.());
      if (it.hidden) row.style.display = it.hidden() ? 'none' : '';
      const val = row.querySelector('.val');
      if (it.type === 'slider') {
        const v = it.get(), k = (v - it.min) / (it.max - it.min);
        val.querySelector('.num').textContent = it.format ? it.format(v) : v;
        val.querySelector('i').style.width = (k * 100) + '%';
        val.querySelector('b').style.left = (k * 100) + '%';
      } else if (it.type === 'toggle') {
        val.innerHTML = `<div class="sr-toggle ${it.get() ? 'on' : ''}"></div>`;
      } else if (it.type === 'choice') {
        const o = it.options.find((x) => x.value === it.get()) || it.options[0];
        val.innerHTML = `<span class="arrow">◀</span><span>${esc(o.label)}</span><span class="arrow">▶</span>`;
      } else if (it.hint) {
        val.innerHTML = `<span style="font-size:15px;opacity:.7">${esc(typeof it.hint === 'function' ? it.hint() : it.hint)}</span>`;
      }
    });
  }
  visible(i) { const it = this.items[i]; return it && !it.disabled?.() && !(it.hidden && it.hidden()); }
  select(i, quiet) {
    if (i === this.sel) return;
    this.sel = i; this.refresh();
    this._reveal();
    this.hud._uiSound('tick');
  }
  _reveal() {
    const row = this.rows?.[this.sel], sc = this.el.closest('.menuwrap, .panel');
    if (!row || !sc || sc.scrollHeight <= sc.clientHeight + 2) return;
    const rr = row.getBoundingClientRect(), cr = sc.getBoundingClientRect();
    if (rr.top < cr.top + 6) sc.scrollTop -= cr.top + 6 - rr.top;
    else if (rr.bottom > cr.bottom - 6) sc.scrollTop += rr.bottom - (cr.bottom - 6);
  }
  move(d) {
    const n = this.items.length;
    if (!n) return;
    let i = this.sel;
    for (let k = 0; k < n; k++) { i = (i + d + n) % n; if (this.visible(i)) break; }
    this.select(i);
  }
  activate(dir = 0, ev) {
    const it = this.items[this.sel];
    if (!it || it.disabled?.()) return;
    if (it.type === 'slider') {
      if (!dir) return;
      it.set(+clamp(it.get() + dir * it.step, it.min, it.max).toFixed(3));
    } else if (it.type === 'toggle') {
      it.set(!it.get());
    } else if (it.type === 'choice') {
      const opts = it.options, idx = opts.findIndex((o) => o.value === it.get());
      it.set(opts[(idx + (dir || 1) + opts.length) % opts.length].value);
    } else if (!dir) {
      this.hud._uiSound('select');
      it.action?.(ev);
      return;
    } else return;
    this.hud._uiSound('tick');
    this.refresh();
  }
  key(code) {
    if (code === 'ArrowUp' || code === 'KeyW') { this.move(-1); return true; }
    if (code === 'ArrowDown' || code === 'KeyS') { this.move(1); return true; }
    if (code === 'ArrowLeft' || code === 'KeyA') { this.activate(-1); return true; }
    if (code === 'ArrowRight' || code === 'KeyD') { this.activate(1); return true; }
    if (code === 'Enter' || code === 'NumpadEnter' || code === 'Space') { this.activate(0); return true; }
    return false;
  }
}

// ------------------------------------------------------------------------------------------
// HUD
// ------------------------------------------------------------------------------------------
export class HUD {
  constructor(G) {
    this.G = G;
    this.root = document.getElementById('hud') || (() => { const d = document.createElement('div'); d.id = 'hud'; document.body.appendChild(d); return d; })();
    this._now = 0;             // real seconds, paused while in menus
    this._last = performance.now();
    this._t = 0;
    this.money = G.state?.money ?? 0;
    this._moneyShown = this.money;
    this._subs = []; this._sub = null;
    this._notes = [];
    this._lastNote = { text: '', t: -9 };
    this._help = { until: 0, ext: false, text: '' };
    this._big = { until: 0 };
    this._timer = { on: false, left: 0, label: '' };
    this._shop = null;
    this._objText = ''; this._objFromMissions = undefined;
    this.waypoint = null;
    this._route = []; this._routeT = 0; this._routeKey = '';
    this._ctxT = 0; this._ctxShown = {};
    this._cache = {};
    this._radarZoom = 110;
    this._lastHealth = null;
    this._zoneT = 0; this._zone = ''; this._street = '';
    this._map = { cx: 0, cz: 0, zoom: 0.8, dirty: true, t: 0, cursor: null };
    this._radioName = ''; this._radioT = -9;
    this.titleMenuOpen = true;
  }

  // ---------------------------------------------------------------- init
  async init() {
    const G = this.G;
    const style = document.createElement('style');
    style.id = 'sr-hud-style';
    style.textContent = CSS;
    document.head.appendChild(style);
    this.touch = TOUCH = !!(G.input?.touch?.active || matchMedia('(pointer: coarse)').matches);
    DEV = G.input?.device || (TOUCH ? 'touch' : 'kb');
    if (this.touch) this.root.classList.add('touch');
    this._build();
    this._buildRadarBase();
    this._bindEvents();
    this._setupTitle();
    this._setupPause();
    this._onDevice(true);
    this._applySubSize();
    this._resize();
    addEventListener('resize', () => this._resize());
    addEventListener('keydown', (e) => this._onKey(e), true);
    if (this.touch) this._setupTouchUI();
  }

  // touch-only extras: tap anywhere to skip a cutscene; "Toca aquí" help prompts feed the mission key (Intro)
  _setupTouchUI() {
    const G = this.G;
    let t0 = null;
    const onUI = (el) => !!el?.closest?.('#touch-top, #touch, .ui, #sr-help.tap');
    addEventListener('touchstart', (e) => {
      const t = e.changedTouches[0];
      t0 = t && !onUI(e.target) ? { x: t.clientX, y: t.clientY, ms: performance.now(), id: t.identifier } : null;
    }, { passive: true, capture: true });
    addEventListener('touchend', (e) => {
      const s0 = t0; t0 = null;
      if (!s0) return;
      const t = [...e.changedTouches].find((x) => x.identifier === s0.id);
      if (!t || Math.hypot(t.clientX - s0.x, t.clientY - s0.y) > 24 || performance.now() - s0.ms > 700) return;
      const cut = G.state.phase === 'cutscene' || this.el.skip.classList.contains('force');
      if (cut) G.input?.touchPress?.('mission');
    }, { passive: true, capture: true });
    this.el.help.addEventListener('click', (e) => {
      if (!this.el.help.classList.contains('tap')) return;
      e.stopPropagation();
      G.input?.touchPress?.('mission');
      this._uiSound('select');
    });
  }

  _build() {
    const R = this.root;
    R.innerHTML = `
<svg width="0" height="0" style="position:absolute"><defs>
  <linearGradient id="srSpdGrad" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="#2de2e6"/><stop offset=".6" stop-color="#ff7a3d"/><stop offset="1" stop-color="#ff3d8b"/></linearGradient>
</defs></svg>
<div id="sr-cine" class="sr-layer"><div class="lb t"></div><div class="lb b"></div></div>
<div id="sr-game" class="sr-layer">
  <div id="sr-flash"></div><div id="sr-lowhp"></div>
  <div id="sr-gps" class="sr-hide-dead sr-hide-cut"></div>
  <div id="sr-radar" class="sr-hide-dead sr-hide-cut">
    <div id="sr-purse"><div id="sr-money" class="sr-ts"><span class="cur">$</span><span class="v">0</span></div><div id="sr-clock" class="sr-ts"><svg viewBox="0 0 24 24"></svg><span>00:00</span></div></div>
    <div class="ring"><div id="sr-stars" class="none"></div><canvas></canvas><div class="gloss"></div></div>
    <div class="bars"><div class="bar hp"><i class="lag"></i><i class="v"></i></div><div class="bar ar"><i class="lag"></i><i class="v"></i></div></div>
    <div class="zone sr-ts"></div></div>
  <div id="sr-tr" class="sr-hide-dead sr-hide-cut">
    <div id="sr-weapon" class="sr-panel"><svg viewBox="0 0 120 48"></svg><div class="ammo sr-ts"></div></div>
    <div id="sr-slots" class="hide"></div>
    <div id="sr-chat"><div class="t"></div><svg viewBox="0 0 24 24"><path d="M6 7h13a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2zm1-1l9-4 .6 1.4L10 6zM15.5 10.5a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM6 10h5v1.6H6zm0 3h5v1.6H6z"/></svg></div>
  </div>
  <div id="sr-help" class="sr-panel sr-hide-cut"></div>
  <div id="sr-notes" class="sr-hide-cut"></div>
  <div id="sr-timer" class="sr-panel sr-ts sr-hide-dead sr-hide-cut"><small>TIEMPO</small><span>0:00</span></div>
  <div id="sr-radio" class="sr-hide-dead sr-hide-cut"><div class="st"></div><div class="ge"></div><div class="eq"><i></i><i></i><i></i><i></i><i></i><i></i><i></i></div></div>
  <div id="sr-cross"><i class="d"></i><i class="t"></i><i class="b"></i><i class="l"></i><i class="r"></i></div>
  <div id="sr-hit"><i></i><i></i><i></i><i></i></div>
  <div id="sr-loc" class="sr-hide-dead sr-hide-cut sr-ts"><div class="d"></div><div class="s"></div></div>
  <div id="sr-speedo" class="sr-hide-dead sr-hide-cut"></div>
  <canvas id="sr-fly" class="sr-hide-dead sr-hide-cut"></canvas>
  <div id="sr-warn" class="sr-hide-dead sr-hide-cut"></div>
  <div id="sr-obj" class="sr-panel off sr-hide-dead sr-hide-cut"><span class="dia"></span><span class="txt"></span><span class="dist"></span></div>
  <div id="sr-sub" class="off sr-ts"></div>
  <div id="sr-skip"></div>
  <div id="sr-fps"></div>
</div>
<div id="sr-big"><div class="lb t"></div><div class="lb b"></div><div class="band"><div class="title"></div><div class="rule"></div><div class="sub"></div></div></div>
<div id="sr-shop" class="ui"><div class="hd"><h2></h2><p></p><button class="sr-x" aria-label="Salir">✕</button></div><div class="body"><ul></ul><div class="info"></div><div class="more up">▲</div><div class="more dn">▼</div></div>
  <div class="ft"><span class="k"></span><span class="m"></span></div></div>
<div id="sr-map" class="ui"><canvas></canvas>
  <div class="top"><div class="ttl"><h2>PUERTO PALMERA</h2><p>Mapa de la ciudad</p></div><div class="meta"><div class="sr-prog prog"></div><div class="cursor"></div></div><button class="sr-x" aria-label="Cerrar mapa">✕</button></div>
  <div class="legend sr-panel"></div>
  ${TOUCH ? '<div class="zbtns"><button data-z="in" aria-label="Acercar">+</button><button data-z="out" aria-label="Alejar">−</button><button data-z="me" aria-label="Centrar en ti">◎</button></div>' : ''}
  <div class="help"></div>
</div>
<div id="sr-pause" class="ui"></div>
<div id="sr-title" class="ui"></div>
<div id="sr-iris"><i></i></div>`;
    const $ = (s) => R.querySelector(s);
    this.el = {
      game: $('#sr-game'), radar: $('#sr-radar'), radarCanvas: $('#sr-radar canvas'), hpBar: $('#sr-radar .bar.hp'), arBar: $('#sr-radar .bar.ar'),
      hpV: $('#sr-radar .bar.hp .v'), hpLag: $('#sr-radar .bar.hp .lag'), arV: $('#sr-radar .bar.ar .v'), arLag: $('#sr-radar .bar.ar .lag'), zone: $('#sr-radar .zone'),
      clock: $('#sr-clock span'), clockIcon: $('#sr-clock svg'), weapon: $('#sr-weapon'), weaponSvg: $('#sr-weapon svg'), ammo: $('#sr-weapon .ammo'),
      slots: $('#sr-slots'), money: $('#sr-money'), moneyV: $('#sr-money .v'), stars: $('#sr-stars'),
      help: $('#sr-help'), notes: $('#sr-notes'), timer: $('#sr-timer'), timerV: $('#sr-timer span'),
      radio: $('#sr-radio'), radioSt: $('#sr-radio .st'), radioGe: $('#sr-radio .ge'),
      cross: $('#sr-cross'), hit: $('#sr-hit'), loc: $('#sr-loc'), locD: $('#sr-loc .d'), locS: $('#sr-loc .s'),
      chat: $('#sr-chat'), chatT: $('#sr-chat .t'), skip: $('#sr-skip'), mapProg: $('#sr-map .top .prog'),
      speedo: $('#sr-speedo'), obj: $('#sr-obj'), objTxt: $('#sr-obj .txt'), objDist: $('#sr-obj .dist'), sub: $('#sr-sub'),
      flash: $('#sr-flash'), lowhp: $('#sr-lowhp'), big: $('#sr-big'), bigTitle: $('#sr-big .title'), bigSub: $('#sr-big .sub'),
      shop: $('#sr-shop'), map: $('#sr-map'), mapCanvas: $('#sr-map canvas'), mapLegend: $('#sr-map .legend'), mapCursor: $('#sr-map .cursor'), mapTop: $('#sr-map .top'), mapHelp: $('#sr-map .help'),
      pause: $('#sr-pause'), title: $('#sr-title'), fps: $('#sr-fps'),
      fly: $('#sr-fly'), warn: $('#sr-warn'), iris: $('#sr-iris'), shopKeys: $('#sr-shop .ft .k'),
    };
    // wanted level: the radar is our red sun and every level lights three more of its rays, from left to right over the top
    let rays = '';
    for (let l = 0; l < 5; l++) {
      let d = '';
      for (let k = 0; k < 3; k++) { const a = (-116 + (l * 3 + k) * 232 / 14 - 90) * Math.PI / 180, w = 0.052, r0 = 51.4, r1 = k === 1 ? 58.6 : 56.8, q = (e, R) => `${(60 + Math.cos(e) * R).toFixed(2)} ${(60 + Math.sin(e) * R).toFixed(2)}`; d += `M${q(a - w, r0)}L${q(a, r1)}L${q(a + w, r0)}Z`; }
      rays += `<g class="s"><path d="${d}"/></g>`;
    }
    this.el.stars.innerHTML = `<svg viewBox="0 0 120 120">${rays}</svg>`;
    this._starEls = [...this.el.stars.querySelectorAll('.s')];
    // speedometer
    this._buildSpeedo();
    this.radarCtx = this.el.radarCanvas.getContext('2d');
    this.mapCtx = this.el.mapCanvas.getContext('2d');
    // map legend
    this._renderLegend();
    this._setupMapInput();
  }

  _buildSpeedo() {
    const cx = 100, cy = 100, r = 80;
    const pt = (deg, rr) => [cx + rr * Math.cos(deg * Math.PI / 180), cy + rr * Math.sin(deg * Math.PI / 180)];
    let ticks = '', labels = '';
    for (let k = 0; k <= 240; k += 10) {
      const a = 135 + 270 * k / 240, major = k % 40 === 0;
      const [x1, y1] = pt(a, major ? 64 : 68), [x2, y2] = pt(a, 74);
      ticks += `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${k >= 200 ? '#ff3d8b' : '#fff'}" stroke-opacity="${major ? 0.95 : 0.45}" stroke-width="${major ? 2.4 : 1.2}"/>`;
      if (major) { const [lx, ly] = pt(a, 53); labels += `<text x="${lx.toFixed(1)}" y="${(ly + 4).toFixed(1)}">${k}</text>`; }
    }
    const [sx, sy] = pt(135, r), [ex, ey] = pt(45, r);
    const arc = `M${sx.toFixed(2)},${sy.toFixed(2)} A${r},${r} 0 1 1 ${ex.toFixed(2)},${ey.toFixed(2)}`;
    this.el.speedo.innerHTML = `
<svg viewBox="0 0 200 200">
  <circle cx="100" cy="100" r="92" fill="rgba(14,7,26,.62)" stroke="rgba(255,255,255,.08)"/>
  <path d="${arc}" fill="none" stroke="#ffffff1f" stroke-width="7" stroke-linecap="round"/>
  <path class="fill" d="${arc}" fill="none" stroke="url(#srSpdGrad)" stroke-width="7" stroke-linecap="round" pathLength="100" stroke-dasharray="0 100"/>
  ${ticks}
  <g font-family="Barlow Condensed, Arial" font-weight="700" font-size="11" fill="#fff" fill-opacity=".8" text-anchor="middle">${labels}</g>
  <g class="needle" style="transform-origin:100px 100px"><path d="M98.5,100 L100,32 L101.5,100 Z" fill="#ff3d8b"/><circle cx="100" cy="100" r="6" fill="#1a0c22" stroke="#ff3d8b" stroke-width="2"/></g>
</svg>
<div class="gear">N</div><div class="num sr-ts">0</div><div class="unit">KM/H</div><div class="vhp"><i></i></div><div class="vname sr-ts"></div>`;
    this._spd = {
      fill: this.el.speedo.querySelector('.fill'), needle: this.el.speedo.querySelector('.needle'), num: this.el.speedo.querySelector('.num'),
      gear: this.el.speedo.querySelector('.gear'), vname: this.el.speedo.querySelector('.vname'), vhp: this.el.speedo.querySelector('.vhp'), vhpI: this.el.speedo.querySelector('.vhp i'),
      shown: 0, kmh: -1,
    };
  }

  _bindEvents() {
    const G = this.G, ev = G.events;
    ev.on('phase', (e) => this._onPhase(e));
    ev.on('ready', () => { this._refreshTitle(); if (!this.roadsDrawn) this._buildRadarBase(); });
    ev.on('radio', (e) => this._showRadio(e?.name || 'Radio', e?.genre, e?.index));
    ev.on('player:enteredVehicle', (e) => {
      if (e?.v?.air || this.G.player?.passenger) return; // aircraft.js shows its own help; a passenger drives nothing
      this._tutorial('car', DEV === 'touch' ? 'Joystick: arriba acelera, abajo frena, a los lados gira · [FRENO M.] freno de mano · [COCHE] salir'
        : '[W]/[S] acelerar y frenar · [Espacio] freno de mano · [R] emisora · [C] cámara y vista interior · [F] salir', 6500, 1.2, () => !!this.G.player?.vehicle && !this.G.player.passenger);
    });
    ev.on('player:respawned', () => { this.el.lowhp.classList.remove('on'); document.body.classList.remove('sr-lowhp'); this._lastHealth = null; });
    ev.on('player:died', () => this._closeShop(true));
    ev.on('player:busted', () => this._closeShop(true));
    ev.on('combat:hit', (e) => this.hitMarker(!!e?.kill));
    ev.on('input:device', () => this._onDevice());
    ev.on('input:pad', (e) => {
      const live = G.state.phase === 'playing' || G.state.phase === 'cutscene';
      if (e?.on) this.notify('Mando conectado', 2200);
      else { this.notify('Mando desconectado', 2600); if (e?.used && live && G.autoPause) G.setPhase?.('paused'); }
    });
    ev.on('space', () => { this._zoneT = 0; });
    // controller vibration
    const mine = (e) => e?.byPlayer || e?.shooter === 'player';
    ev.on('shot', (e) => { if (mine(e)) G.input?.rumble?.(0.22, 60); });
    ev.on('prop:broken', (e) => { if (mine(e)) G.input?.rumble?.(0.45, 130); });
    ev.on('vehicle:exploded', (e) => { const a = e?.v?.position, b = G.player?.position; if (a && b && a.distanceTo(b) < 45) G.input?.rumble?.(1, 420); });
    ev.on('aircraft:landed', (e) => { if (e?.v && e.v === G.player?.vehicle) G.input?.rumble?.(clamp(Math.abs(e.vy || 0) / 7, 0.15, 1), 200); });
  }

  _resize() {
    // radar canvas resolution
    const dpr = Math.min(devicePixelRatio || 1, 2);
    const rs = this.el.radar.querySelector('.ring').clientWidth || 210;
    const px = Math.max(64, Math.round((rs - 8) * dpr));
    if (this.el.radarCanvas.width !== px) { this.el.radarCanvas.width = px; this.el.radarCanvas.height = px; }
    const mc = this.el.mapCanvas;
    const mw = Math.round(innerWidth * Math.min(dpr, 1.5)), mh = Math.round(innerHeight * Math.min(dpr, 1.5));
    if (mc.width !== mw || mc.height !== mh) { mc.width = mw; mc.height = mh; }
    const M = this._map;
    if (this.G.state?.phase === 'map') { this._applyLegendState(); if (M.fitZoom && Math.abs(M.zoom - M.fitZoom) < 1e-3) this._mapFit(); else this._mapLayout(); }
    M.dirty = true;
    if (this._objText) this._measureObj();
  }

  // ---------------------------------------------------------------- radar base (static, cached)
  _buildRadarBase() {
    const W = this.G.world;
    if (!W || !W.roads || !W.roads.length) return;
    const K = this.G.settings?.quality === 'low' ? 1 : 1.5;
    const RW = W.rasterW, RH = W.rasterH, OX = W.rasterOX, OZ = W.rasterOZ; // world extents (world.bounds)
    const SW = Math.round(RW * K), SH = Math.round(RH * K);
    const c = document.createElement('canvas');
    c.width = SW; c.height = SH;
    const ctx = c.getContext('2d');
    // 1) raster ground classes
    const R = W.raster;
    ctx.fillStyle = '#231d33'; ctx.fillRect(0, 0, SW, SH);
    if (R && R.length === RW * RH) {
      const raw = document.createElement('canvas'); raw.width = RW; raw.height = RH;
      const rctx = raw.getContext('2d');
      const img = rctx.createImageData(RW, RH);
      const d = img.data;
      const pal = [
        [35, 29, 51], [88, 82, 110], [56, 50, 74], [150, 124, 84], [24, 84, 122], [38, 74, 52], [35, 29, 51], [96, 80, 64], [104, 104, 118],
      ];
      for (let i = 0, j = 0; i < R.length; i++, j += 4) {
        const p = pal[R[i]] || pal[0];
        d[j] = p[0]; d[j + 1] = p[1]; d[j + 2] = p[2]; d[j + 3] = 255;
      }
      rctx.putImageData(img, 0, 0);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(raw, 0, 0, SW, SH);
      ctx.imageSmoothingEnabled = true;
    } else {
      ctx.fillStyle = '#18547a'; ctx.fillRect((470 + OX) * K, 0, SW, SH);
      ctx.fillStyle = '#967c54'; ctx.fillRect((402 + OX) * K, 0, 68 * K, SH);
    }
    // pond (not in raster)
    if (W.pond) {
      ctx.fillStyle = '#18547a';
      ctx.beginPath(); ctx.ellipse((W.pond.x + OX) * K, (W.pond.z + OZ) * K, W.pond.rx * K, W.pond.rz * K, 0, 0, TAU); ctx.fill();
    }
    // 2) buildings
    ctx.fillStyle = '#3c3454'; ctx.strokeStyle = '#4c4368'; ctx.lineWidth = 1;
    for (const b of W.colliders || []) {
      const w = (b.maxX - b.minX), h = (b.maxZ - b.minZ);
      if (w * h < 4 || b.dyn || b.y0 > 3 || b.tag === 'limit') continue;
      ctx.fillRect((b.minX + OX) * K, (b.minZ + OZ) * K, w * K, h * K);
    }
    for (const b of W.colliders || []) {
      const w = (b.maxX - b.minX), h = (b.maxZ - b.minZ);
      if (w * h < 30 || b.dyn || b.y0 > 3 || b.tag === 'limit') continue;
      ctx.strokeRect((b.minX + OX) * K + 0.5, (b.minZ + OZ) * K + 0.5, w * K - 1, h * K - 1);
    }
    // 3) roads (vector, crisp)
    ctx.fillStyle = '#6a6484';
    for (const r of W.roads) {
      const hw = (r.width || 12) / 2;
      const x0 = Math.min(r.ax, r.bx) - hw, x1 = Math.max(r.ax, r.bx) + hw, z0 = Math.min(r.az, r.bz) - hw, z1 = Math.max(r.az, r.bz) + hw;
      ctx.fillRect((x0 + OX) * K, (z0 + OZ) * K, (x1 - x0) * K, (z1 - z0) * K);
    }
    // centre lines on big roads
    ctx.fillStyle = 'rgba(255,214,140,.35)';
    for (const r of W.roads) {
      if ((r.width || 12) < 17) continue;
      const x0 = Math.min(r.ax, r.bx), x1 = Math.max(r.ax, r.bx), z0 = Math.min(r.az, r.bz), z1 = Math.max(r.az, r.bz);
      if (x1 - x0 > z1 - z0) ctx.fillRect((x0 + OX) * K, (z0 + OZ) * K - 0.6 * K, (x1 - x0) * K, 1.2 * K);
      else ctx.fillRect((x0 + OX) * K - 0.6 * K, (z0 + OZ) * K, 1.2 * K, (z1 - z0) * K);
    }
    this.base = c; this.baseK = K; this.roadsDrawn = true;
    this._map.dirty = true;
  }

  // ---------------------------------------------------------------- title screen
  _setupTitle() {
    const T = this.el.title;
    // the mark is the one of the loading screen (index.html), copied with its own gradient ids: it stays in place while
    // the loading screen fades and the city appears behind it
    const brand = (document.querySelector('#loading .sr-brand')?.outerHTML || '<div class="sr-brand"><h1>SOL ROJO</h1></div>').replace(/\bsl(c|g\d)\b/g, 'st$1');
    T.innerHTML = `
<div class="shade"></div><div class="halo"></div><div class="grain"></div>
${brand}
<div class="menuwrap"><div class="sr-menu"></div></div>
<div class="confirm"><h3>¿Empezar de cero?</h3><p>Se borrará tu partida guardada: la historia, el dinero y las armas.</p><div class="sr-menu"></div></div>
<div class="foot sr-foot"></div>
<div class="spot off"><b></b><span></span></div>
<div class="panel sr-panel" data-p="controls"></div>
<div class="panel sr-panel" data-p="settings"><h3>Ajustes</h3><div class="sr-menu"></div><div class="sr-note-s q"></div></div>`;
    // printed-paper grain: one small tile
    const g = document.createElement('canvas'); g.width = g.height = 128;
    const gx = g.getContext('2d'), im = gx.createImageData(128, 128);
    for (let i = 0; i < im.data.length; i += 4) { const v = Math.random() * 255; im.data[i] = im.data[i + 1] = im.data[i + 2] = v; im.data[i + 3] = 26; }
    gx.putImageData(im, 0, 0);
    T.querySelector('.grain').style.background = `url(${g.toDataURL()})`;
    // a tap outside an open panel closes it
    T.addEventListener('click', (e) => {
      if (this.G.state.phase !== 'title' || !this._titlePanel || this._titlePanel === 'confirm' || e.target.closest('.sr-menu, .panel, .confirm, button, a')) return;
      this._titleShow(null); this._uiSound('back');
    });
    this.titleMenu = new MenuList(T.querySelector('.menuwrap .sr-menu'), this);
    this.titleSettings = new MenuList(T.querySelector('[data-p=settings] .sr-menu'), this);
    this.titleConfirm = new MenuList(T.querySelector('.confirm .sr-menu'), this);
    this.titleConfirm.set([
      { label: 'Cancelar', action: () => { this._titleShow(null); this._uiSound('back'); } },
      { label: 'Sí, nueva partida', action: () => { this._titleShow(null); this._startGame(false, true); } },
    ]);
    this._titlePanel = null;
    this._titleShots();
    this._refreshTitle();
  }
  // The city behind the menu, always at dusk: the bay with the towers, La Medusa with its sign on and the runway into the sunset. All
  // three lenses stay on the sea side, so the blends between them pass over water and beach. The subject is on the right: the mark and
  // the menu cover the left.
  _titleShots() {
    const rig = this.G.cameraRig;
    if (!rig || rig.titleShots) return;
    const u = (t, i) => ((t - i * 18 + 27) % 54 + 54) % 54 - 27;   // seconds since shot i began (negative while it blends in)
    rig.titleShots = [
      (t, pos, look) => { const k = u(t, 0); pos.set(640 - k * 1.2, 26 - k * 0.35, 40 - k * 2.4); look.set(0, 60, 130 - k * 2.4); },
      (t, pos, look) => { const k = u(t, 1); pos.set(400.5 - k * 0.08, 3 + k * 0.05, 696 - k * 0.7); look.set(362, 9.6, 694 - k * 0.45); },
      (t, pos, look) => { const k = u(t, 2); pos.set(466 - k * 0.9, 9 - k * 0.12, 1034 - k * 0.5); look.set(0, 16, 962 - k * 1.5); },
    ];
  }
  // nothing but the world runs behind the title, so the front of the club gets its light and its beat from here
  _titleNeon() {
    const G = this.G, u = G.club?.outdoor?.u; if (!u?.uOnF) return;
    const b = (this._duskT || 0) * 2.03; u.uOnF.value = 1; u.uNight.value = clamp(G.world?.nightFactor ?? 1, 0, 1); u.uB.value = b; u.uPulse.value = Math.exp(-(b % 1) * 3.2);
  }
  // the clock of the title screen is only for show: the game's own hour comes back when it is left
  _titleClock(on) {
    const T = this.G.time;
    if (on && this._gameHour === undefined) this._gameHour = T.hour;
    else if (!on && this._gameHour !== undefined) { T.hour = this._gameHour; this._gameHour = undefined; }
  }
  // one line about the saved game: next mission, money, when it was saved. Old saves have no date.
  _saveInfo() {
    let d = null;
    try { d = JSON.parse(localStorage.getItem('solrojo.save.v1') || 'null'); } catch (e) { return ''; }
    if (!d) return '';
    const i = d.missions?.storyIndex | 0, out = [];
    out.push(STORY_TITLES[i] ? `Misión ${i + 1}: ${STORY_TITLES[i]}` : 'Historia completada');
    if (Number.isFinite(d.money)) out.push(formatMoney(d.money));
    if (Number.isFinite(d.savedAt)) {
      const t = new Date(d.savedAt), day = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
      const ago = Math.round((day(new Date()) - day(t)) / 864e5), hm = pad2(t.getHours()) + ':' + pad2(t.getMinutes());
      out.push(ago === 0 ? `hoy, ${hm}` : ago === 1 ? `ayer, ${hm}` : t.toLocaleDateString('es', { day: 'numeric', month: 'long', ...(t.getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}) }));
    }
    return out.join(' · ');
  }
  _refreshTitle() {
    const G = this.G;
    const has = !!G.hasSave?.();
    this.titleMenu.set([
      { label: 'Continuar', sub: has ? this._saveInfo() : '', hidden: () => !has, disabled: () => !has, action: () => this._startGame(true) },
      { label: 'Nueva partida', action: () => this._startGame(false) },
      { label: 'Controles', action: () => this._titleShow('controls') },
      { label: 'Ajustes', action: () => this._titleShow('settings') },
    ]);
    this.titleSettings.set(this._settingsItems(() => this._titleShow(null)));
    this._titleShow(null);
  }
  _titleShow(p) {
    this._titlePanel = p;
    const T = this.el.title;
    for (const el of T.querySelectorAll('.panel')) el.classList.toggle('on', el.dataset.p === p);
    T.querySelector('.confirm')?.classList.toggle('on', p === 'confirm');
    T.querySelector('.menuwrap').style.visibility = p === 'confirm' ? 'hidden' : '';
    T.classList.toggle('panel-open', p === 'settings' || p === 'controls');
    if (p === 'controls') this._drawControls(T.querySelector('[data-p=controls]'), () => { this._titleShow(null); this._uiSound('back'); });
    if (p === 'settings') { this.titleSettings.sel = 0; this.titleSettings.refresh(); }
    if (p === 'confirm') { this.titleConfirm.sel = 0; this.titleConfirm.refresh(); }
    this._drawFeet();
  }
  // caption of the live picture behind the menu: what the title camera is looking at. The theme music is in audio.js
  _updateTitle(rdt) {
    this._titleClock(true);
    this._duskT = (this._duskT || 0) + rdt;
    this.G.time.hour = 19.72 - 0.32 * Math.cos((this.G.cameraRig?._titleT ?? this._duskT) * TAU / 54);   // in step with the shots: the bay and the runway at sunset, the club at night
    this._titleNeon();
    this._spotT = (this._spotT || 0) - rdt;
    if (this._spotT > 0) return;
    this._spotT = 1;
    const G = this.G, W = G.world, cam = G.camera, el = this.el.title.querySelector('.spot');
    if (!W?.districtName || !cam) return;
    const q = cam.quaternion, dx = -2 * (q.x * q.z + q.w * q.y), dy = 2 * (q.w * q.x - q.y * q.z), dz = 2 * (q.x * q.x + q.y * q.y) - 1; // forward
    const d = clamp(dy < -0.02 ? cam.position.y / -dy : 260, 60, 420), b = W.bounds;
    const x = clamp(cam.position.x + dx * d, b.x0, b.x1), z = clamp(cam.position.z + dz * d, b.z0, b.z1);
    const name = W.districtName(x, z) || 'Puerto Palmera', clock = this._clockText();
    if (name !== this._spotName) {
      // only a place that stays in view for two looks: the camera crosses several districts while it turns
      if (this._spotNext !== name && this._spotName) { this._spotNext = name; return; }
      this._spotName = name; el.classList.add('off');
      setTimeout(() => { el.querySelector('b').textContent = this._spotName; el.classList.remove('off'); }, this._spotShown ? 600 : 0);
      this._spotShown = true;
    }
    this._spotNext = name;
    if (clock !== this._spotClock) { this._spotClock = clock; el.querySelector('span').textContent = `Puerto Palmera, ${clock}`; }
  }
  _irisOut() {
    const e = this.el.iris;
    e.classList.remove('on'); void e.offsetWidth; e.classList.add('on');
    clearTimeout(this._irisT);
    this._irisT = setTimeout(() => e.classList.remove('on'), 1000);
  }

  // ---------------------------------------------------------------- device in use: key caps, hints and help follow it
  _onDevice(first) {
    DEV = this.G.input?.device || DEV;
    this.root.dataset.dev = DEV;
    this._drawFeet();
    this._renderLegend();
    if (first) return;
    if (this._help.text) this.el.help.innerHTML = fmt(this._help.text);
    this.el.help.classList.toggle('tap', DEV === 'touch' && /\b(Pulsa|pulsa)\s+\[?Intro\b/.test(this._help.text));
    if (this.G.state.phase === 'map') this._mapLayout();
    this._map.dirty = true;
  }
  _drawFeet() {
    const E = this.el, k = kbd, x = (...a) => a.map((s) => `<span>${s}</span>`).join('');
    const pick = { kb: x(`${k('↑')} ${k('↓')} Elegir`, `${k('Intro')} Aceptar`), pad: x(`${k('Cruceta')} Elegir`, `${k('A')} Aceptar`), touch: x('Toca una opción para elegirla') }[DEV];
    const back = { kb: x(`${k('Esc')} Volver`), pad: x(`${k('B')} Volver`), touch: '' }[DEV];
    const page = { kb: `<span class="pg">${k('Re Pág')} ${k('Av Pág')} Desplazar</span>`, pad: `<span class="pg">${k('Stick der.')} Desplazar</span>`, touch: '' }[DEV];
    const tf = E.title.querySelector('.foot'); if (tf) tf.innerHTML = pick + (this._titlePanel ? back : '');
    const pf = E.pause.querySelector('.foot'); if (pf) pf.innerHTML = pick + back + page;
    E.shopKeys.innerHTML = { kb: `${k('↑')} ${k('↓')} Elegir · ${k('Intro')} Aceptar · ${k('Esc')} Salir`, pad: `${k('Cruceta')} Elegir · ${k('A')} Aceptar · ${k('B')} Salir`, touch: 'Toca un artículo para verlo, y otra vez para elegirlo' }[DEV];
    E.mapHelp.innerHTML = {
      kb: x(`${k('Arrastrar')} ${k('WASD')} Mover`, `${k('Rueda')} Zoom`, `${k('Clic der.')} Marcar destino`, `${k('Espacio')} Centrar en ti`, `${k('Tab')} Coleccionables`, `${k('L')} Leyenda`, `${k('M')} ${k('Esc')} Cerrar`),
      pad: x(`${k('Stick izq.')} Mover`, `${k('RT')} ${k('LT')} Zoom`, `${k('A')} Marcar destino`, `${k('Y')} Centrar en ti`, `${k('X')} Coleccionables`, `${k('LB')} Leyenda`, `${k('B')} Cerrar`),
      touch: x('Arrastra para mover', 'Pellizca o <b>+</b> <b>−</b> para el zoom', 'Mantén pulsado para marcar destino', '<b>◎</b> Centrar en ti'),
    }[DEV];
    E.skip.innerHTML = DEV === 'touch' ? '<span>Toca para saltar</span><b>»</b>' : `${k(DEV === 'pad' ? 'A' : 'Intro')}<span>Saltar escena</span>`;
  }
  _applySubSize() { this.root.classList.toggle('bigsub', this.G.settings.subSize === 'big'); }

  _startGame(cont, confirmed = false) {
    const G = this.G;
    if (this._starting) return;
    // a new game over an existing save asks first
    if (!cont && !confirmed && G.hasSave?.()) { this._titleShow('confirm'); return; }
    this._starting = true;
    this._titleClock(false);   // before loading or resetting, which set the hour
    this._irisOut();
    G.input?.consume?.();   // the A that chose the option must not also make Telmo jump
    setTimeout(() => { this._starting = false; }, 800);
    try { G.audio?.unlock?.(); } catch (e) { /* ignore */ }
    let loaded = false;
    this._resetHudState();
    if (cont) { try { loaded = !!G.loadSaved?.(); } catch (e) { console.error('[hud loadSaved]', e); } }
    else this._resetGame();
    this._moneyShown = this.money = G.state.money;
    G.setPhase?.('playing');
    G.events?.emit?.('hud:start', { continued: loaded });
    if (loaded) {
      this.bigMessage('PUERTO PALMERA', 'Partida cargada · ' + this._clockText(), 2600, { color: C.cyan, noDesat: true, noBars: true });
    } else {
      let own = false;
      try { own = !!(G.intro?.ready && G.intro.start()); } catch (e) { console.error('[hud intro]', e); }
      if (!own) this._intro();
    }
  }
  // full reset of the game state for "Nueva partida" (the world keeps running behind the title screen, so a
  // previous session's story, money, weapons, wanted level and position must be wiped explicitly)
  _resetGame() {
    const G = this.G;
    try { G.newGame?.(); } catch (e) { /* ignore */ }
    if (typeof G.resetGame === 'function') {
      try { G.resetGame(); return; } catch (e) { console.error('[hud resetGame]', e); }
    }
    G.state.money = 500;
    G.time.hour = 17.5;
    const M = G.missions;
    if (M?.deserialize) {
      const stats = {}; for (const k of Object.keys(M.data || {})) stats[k] = 0;
      try { M.deserialize({ storyIndex: 0, shells: [], jumps: [], raceBest: null, deliveryBest: 0, stats }); } catch (e) { console.error('[hud reset missions]', e); }
    }
    try { G.combat?.deserialize?.({ weapons: {}, current: 'fist', takenPickups: [] }); } catch (e) { console.error('[hud reset combat]', e); }
    try { G.police?.clear?.(true); } catch (e) { console.error('[hud reset police]', e); }
    const sp = G.world?.spawn, P = G.player;
    if (sp && P?.respawn) {
      try { P.respawn(sp.x, sp.z); if (Number.isFinite(sp.heading)) P.heading = sp.heading; } catch (e) { console.error('[hud reset player]', e); }
    }
    G.events?.emit?.('game:new', {});
  }
  _resetHudState() {
    this.clearSubtitles(true); this._closeShop(true); this.showTimer(null); this.help(null);
    this._objManual = false; this._objFromMissions = undefined; this._setObjective('');
    this.waypoint = null; this._route.length = 0; this._routeKey = '';
    this._ctxShown = {}; this._tut = [];
    this._zone = ''; this._street = ''; this._cache = {};
    this._lastHealth = null;
    this._hideChat();
    clearTimeout(this._introTimer);
  }
  _intro() {
    const G = this.G;
    this.bigMessage('SOL ROJO', 'Puerto Palmera · ' + this._clockText(), 3200, { color: C.sun, noDesat: true });
    this._introTimer = setTimeout(() => {
      if (G.state.phase === 'title') return;
      this.clearSubtitles(true);
      let last = null;
      INTRO_LINES.forEach(([who, txt, ms], i) => {
        last = this.subtitle(who, txt, ms, { priority: 2 });
        if (i === 2 && last) last.onStart = () => { this.notify('Llamada entrante: {Marisol «La Jefa» Duarte}', 3000); G.audio?.play?.('ui'); };
      });
      // runs when the call ends or is cut short (e.g. the player walks into Mission 1 during the call)
      // The movement hint is only for a player who is still standing around: not once a mission / cutscene has started
      // (walking into Mission 1 during the call cuts it short) or Telmo is driving, and not if he already walked off.
      const sp = G.player?.position ? { x: G.player.position.x, z: G.player.position.z } : null;
      const idle = () => {
        const M = G.missions, P = G.player;
        if (M?.run || M?.cut || M?._seq || M?.side || P?.vehicle || G.state.phase === 'cutscene') return false;
        return !(sp && P?.position && Math.hypot(P.position.x - sp.x, P.position.z - sp.z) > 12);
      };
      if (last) last.onEnd = () => {
        G.events?.emit?.('intro:done', {});
        if (!idle()) return;
        this._tutorial('move', DEV === 'touch' ? 'Mueve el {joystick} para andar, arrastra en la parte derecha de la pantalla para mirar y mantén [CORRER] para correr. El botón de arriba a la derecha abre el {mapa}.'
          : `Usa [W][A][S][D] para moverte, ${DEV === 'pad' ? 'el [Stick der.]' : 'el ratón'} para mirar y [Mayús] para correr. Pulsa [M] para ver el mapa.`, 7000, 0.4, idle);
      };
    }, 2600);
    G.events?.emit?.('intro:start', {});
  }

  _settingsItems(back) {
    const G = this.G, S = G.settings;
    const save = () => { try { G.saveSettings?.(); } catch (e) { /* ignore */ } };
    const q0 = 0; void q0;
    const toggle = (label, key, def = false) => ({ label, type: 'toggle', get: () => S[key] ?? def, set: (v) => { S[key] = v; save(); } });
    const pct = (v) => Math.round(v * 100) + ' %';
    return [
      { label: 'Gráficos y rendimiento', sub: `${LEVELS[S.gfx]?.label || 'Alta'} · resolución, sombras, tráfico, ordenadores antiguos`, action: () => { const L = this._settingsList(); L?.set(this._gfxItems(() => L.set(this._settingsItems(back)))); this._uiSound?.('ok'); } },
      { label: 'Flechas del GPS en la calle', type: 'toggle', get: () => S.gpsLine !== false, set: (v) => { S.gpsLine = v; save(); } },
      { label: 'Volumen general', type: 'slider', min: 0, max: 1, step: 0.05, get: () => S.volume ?? 0.8, set: (v) => { S.volume = v; save(); G.audio?.setVolume?.(v); }, format: pct },
      { label: 'Volumen de la música', type: 'slider', min: 0, max: 1, step: 0.05, get: () => S.musicVolume ?? 1, set: (v) => { S.musicVolume = v; save(); }, format: pct },
      { label: 'Sensibilidad de la cámara', type: 'slider', min: 0.2, max: 3, step: 0.1, get: () => S.mouseSens ?? 1, set: (v) => { S.mouseSens = v; save(); }, format: (v) => v.toFixed(1).replace('.', ',') },
      toggle('Invertir cámara vertical', 'invertY'),
      { label: 'Conducción', type: 'choice', options: [{ value: 'sim', label: 'Realista' }, { value: 'arcade', label: 'Sencilla' }], get: () => S.driving || 'sim', set: (v) => { S.driving = v; save(); } },
      toggle('Ayuda de vuelo', 'flyAssist', true),
      toggle('Invertir cabeceo al volar', 'invertFly'),
      toggle('Vibración del mando', 'rumble', true),
      { label: 'Subtítulos', type: 'choice', options: [{ value: 'normal', label: 'Normales' }, { value: 'big', label: 'Grandes' }], get: () => S.subSize || 'normal', set: (v) => { S.subSize = v; save(); this._applySubSize(); } },
      { label: 'Volver', action: back },
    ];
  }
  // the list that is on screen: the one of the title or the one of the pause menu
  _settingsList() { return this.G.state.phase === 'title' ? this.titleSettings : this.pauseSettings; }
  _gfxItems(back) {
    const G = this.G, S = G.settings, note = () => this._qualityNote(needsReload(G)), set = (k, v) => { S[k] = v; try { G.saveSettings?.(); } catch (e) { /* ignore */ } G.refreshScale?.(); note(); };
    const ch = (label, k, opts, d = 'auto', sub) => ({ label, sub, type: 'choice', options: opts.map(([value, l]) => ({ value, label: l })), get: () => S[k] ?? d, set: (v) => set(k, v) });
    const go = () => { if (G.state.phase !== 'title') { try { if (this._canSave()) G.save?.(); } catch (e) { /* ignore */ } } location.reload(); };
    return [
      ch('Calidad gráfica', 'gfx', Object.entries(LEVELS).map(([k, L]) => [k, L.label.toUpperCase()]), 'high'),
      { label: 'Aplicar y recargar', sub: 'Tu progreso guardado se mantiene', hidden: () => !needsReload(G), action: go },
      { label: 'Ordenador antiguo', sub: 'Lo pone todo al mínimo y recarga: para equipos muy viejos', action: () => { Object.assign(S, OLD_PC); G.saveSettings?.(); go(); } },
      { label: 'Resolución', type: 'slider', min: 0.4, max: 1.2, step: 0.05, get: () => S.res ?? 1, set: (v) => set('res', v), format: (v) => Math.round(v * 100) + ' %' },
      { label: 'Resolución automática', sub: 'Baja la nitidez sola si el juego va a tirones', type: 'toggle', get: () => S.dynRes !== false, set: (v) => set('dynRes', v) },
      ch('Límite de fotogramas', 'fpsCap', [[0, 'Sin límite'], [60, '60'], [45, '45'], [30, '30']], 0),
      ch('Sombras', 'shadows', [['auto', 'Según calidad'], ['off', 'Sin sombras'], ['low', 'Bajas'], ['high', 'Altas'], ['max', 'Máximas']]),
      ch('Distancia de dibujado', 'view', [['auto', 'Según calidad'], ['short', 'Corta'], ['medium', 'Media'], ['long', 'Larga']]),
      ch('Efectos de luz', 'effects', [['auto', 'Según calidad'], ['off', 'No'], ['on', 'Sí']]),
      ch('Tráfico', 'traffic', [['auto', 'Según calidad'], ['few', 'Poco'], ['normal', 'Normal'], ['many', 'Mucho']]),
      ch('Gente en la calle', 'crowd', [['auto', 'Según calidad'], ['few', 'Poca'], ['normal', 'Normal'], ['many', 'Mucha']]),
      ch('Tiendas en 3D', 'shops', [['auto', 'Según calidad'], ['none', 'Ninguna'], ['few', 'Pocas'], ['many', 'Muchas']]),
      { label: 'Mostrar FPS', type: 'toggle', get: () => !!S.showFps, set: (v) => set('showFps', v) },
      { label: 'Volver', action: () => { back(); this._uiSound?.('back'); } },
    ];
  }
  _qualityNote(changed) {
    for (const n of this.root.querySelectorAll('.sr-note-s.q')) n.textContent = changed ? 'La calidad gráfica se aplicará al recargar el juego (tu progreso guardado se mantiene).' : '';
    this.titleSettings?.refresh(); this.pauseSettings?.refresh();
  }
  // tabs by situation; the columns are keyboard and controller, or touch and controller on a touch screen
  _drawControls(el, back) {
    const t = this._ctrlTab || 0, cell = (k) => (k ? k.split(' ').map((q) => `<kbd>${esc(q.replace(/_/g, ' '))}</kbd>`).join(' ') : '<span class="no">–</span>');
    const c = TOUCH ? 3 : 1;
    el.innerHTML = `<h3>Controles</h3><div class="sr-tabs">${CONTROLS.map(([n], i) => `<button data-t="${i}"${i === t ? ' class="on"' : ''}>${n}</button>`).join('')}</div>
<div class="sr-ctrl"><span class="h"></span><span class="h">${TOUCH ? 'Pantalla' : 'Teclado y ratón'}</span><span class="h">Mando</span>${CONTROLS[t][1].map((r) => `<span>${esc(r[0])}</span><span>${cell(r[c])}</span><span>${cell(r[2])}</span>`).join('')}</div>`
      + (back && TOUCH ? '<div class="sr-tabs" style="margin:10px 0 0;border:0"><button class="on back">Volver</button></div>' : '');
    el.querySelectorAll('[data-t]').forEach((b) => { b.onclick = (e) => { e.stopPropagation(); this._ctrlTab = +b.dataset.t; this._uiSound('tick'); this._drawControls(el, back); }; });
    const bk = el.querySelector('.back'); if (bk) bk.onclick = (e) => { e.stopPropagation(); back(); };
    this._ctrlEl = el; this._ctrlBack = back;
  }
  _ctrlMove(d) { this._ctrlTab = ((this._ctrlTab || 0) + d + CONTROLS.length) % CONTROLS.length; this._uiSound('tick'); this._drawControls(this._ctrlEl, this._ctrlBack); if (this.G.state.phase === 'paused') this._pauseOverflow(); }

  // ---------------------------------------------------------------- pause menu
  _setupPause() {
    const P = this.el.pause;
    P.innerHTML = `
<div class="hdr"><h1>PAUSA</h1><p>Puerto Palmera</p><div class="sr-prog"></div></div>
<div class="menuwrap"><div class="sr-menu main"></div><div class="sr-menu settings" style="display:none"></div><div class="sr-note-s hint"></div><div class="sr-note-s q"></div></div>
<div class="side sr-panel"></div>
<div class="foot sr-foot"></div>`;
    const side = P.querySelector('.side');
    side.addEventListener('scroll', () => this._pauseOverflow(), { passive: true });
    this.pauseMain = new MenuList(P.querySelector('.sr-menu.main'), this);
    this.pauseSettings = new MenuList(P.querySelector('.sr-menu.settings'), this);
    this._pausePage = 'main';
    this._pauseMainItems();
    this.pauseSettings.set(this._settingsItems(() => this._pauseShow('main')));
  }
  _pauseMainItems() {
    const G = this.G;
    this.pauseMain.set([
      { label: 'Reanudar', action: () => G.setPhase?.('playing') },
      { label: 'Mapa', action: () => G.setPhase?.('map') },
      { label: 'Guardar partida', disabled: () => !this._canSave(), 
        action: () => {
        if (!this._canSave()) return;
        let ok = false;
        try { G.save?.(); ok = true; } catch (e) { console.error('[hud save]', e); }
        this.notify(ok ? 'Partida guardada · ' + this._clockText() : 'No se pudo guardar la partida', 2500);
        this._pauseSide();
      } },
      { label: 'Ajustes', action: () => this._pauseShow('settings') },
      { label: 'Controles', action: () => this._pauseShow('controls') },
      { label: 'Salir al título', action: () => this._pauseShow('confirm') },
    ]);
  }
  // same rule as the safehouse: no saving mid-mission or with the police on your tail
  _canSave() {
    const G = this.G, M = G.missions;
    return !(M?.run || M?.side || M?.cut || G.intro?.active) && !((G.police?.wanted | 0) > 0);
  }
  _progressHTML() {
    let c = null;
    try { c = this.G.missions?.completion; } catch (e) { /* ignore */ }
    if (!Number.isFinite(c)) return '';
    c = clamp(Math.round(c), 0, 100);
    return `<span>Progreso ${c}%</span><span class="tr"><i style="width:${c}%"></i></span>`;
  }
  // scroll cues for the side panel (fade at the edge that has more content)
  _pauseOverflow() {
    const sd = this.el.pause.querySelector('.side');
    if (!sd) return;
    const more = sd.scrollHeight - sd.clientHeight > 4;
    sd.classList.toggle('ovf-b', more && sd.scrollTop + sd.clientHeight < sd.scrollHeight - 4);
    sd.classList.toggle('ovf-t', more && sd.scrollTop > 4);
    this.el.pause.classList.toggle('scrollable', more);
  }
  _pauseShow(page) {
    const G = this.G;
    this._pausePage = page;
    const P = this.el.pause;
    P.dataset.page = page;
    const hint = P.querySelector('.menuwrap .hint');
    if (hint) hint.textContent = page === 'settings' ? 'Los cambios se aplican al instante, menos la calidad gráfica.' : '';
    const main = P.querySelector('.sr-menu.main'), set = P.querySelector('.sr-menu.settings');
    main.style.display = page === 'main' || page === 'controls' || page === 'confirm' ? '' : 'none';
    set.style.display = page === 'settings' ? '' : 'none';
    if (page === 'confirm') {
      this._confirmPrev = this.pauseMain.items;
      this.pauseMain.set([
        { label: 'Cancelar', action: () => { this._pauseMainItems(); this._pauseShow('main'); } },
        { label: 'Sí, salir al título', action: () => {
          this._pauseMainItems(); this._pausePage = 'main';
          this.clearSubtitles(); this._closeShop(true); this.showTimer(null);
          G.setPhase?.('title');
        } },
      ]);
      P.querySelector('.side').innerHTML = '<h3>¿SALIR AL TÍTULO?</h3><div class="sr-note-s" style="padding:0">Se perderá el progreso que no hayas guardado. Puedes guardar en el piso franco o desde este menú (fuera de misiones y sin la policía detrás).</div>';
      this._pauseOverflow();
      return;
    }
    if (page === 'settings') { this.pauseSettings.sel = 0; this.pauseSettings.refresh(); }
    const pr = P.querySelector('.hdr .sr-prog'); if (pr) pr.innerHTML = this._progressHTML();
    this._pauseSide();
  }
  _pauseSide() {
    const G = this.G, side = this.el.pause.querySelector('.side');
    side.scrollTop = 0;
    if (this._pausePage === 'controls') { this._drawControls(side); this._pauseOverflow(); return; }
    if (this._pausePage === 'settings') { side.innerHTML = ''; this._pauseOverflow(); return; }
    const p = G.player?.position;
    const rows = [
      ['Dinero', formatMoney(G.state.money)],
      ['Hora', this._clockText()],
      ['Zona', p ? (G.world?.districtName?.(p.x, p.z) || 'Puerto Palmera') : '—'],
      ['Nivel de búsqueda', '★'.repeat(G.police?.wanted || 0) || 'Ninguno'],
    ];
    try {
      const st = G.missions?.stats?.();
      if (st && typeof st === 'object') for (const k of Object.keys(st)) rows.push([k, String(st[k])]);
    } catch (e) { /* ignore */ }
    try {
      const c = G.missions?.completion;
      if (Number.isFinite(c)) rows.unshift(['Progreso total', Math.round(c) + '%']);
    } catch (e) { /* ignore */ }
    // golden shells per district (count only: the shells themselves stay secret until found)
    const shells = G.missions?.shells, W = G.world;
    let shellHTML = '';
    if (Array.isArray(shells) && shells.length && W?.districtName) {
      const by = new Map();
      for (const sh of shells) {
        const d = W.districtName(sh.x, sh.z) || 'Puerto Palmera';
        const e = by.get(d) || [0, 0]; e[1]++; if (sh.found) e[0]++; by.set(d, e);
      }
      shellHTML = '<h4 class="sec">CONCHAS POR BARRIO</h4><div class="stats shells">' + [...by.entries()].sort((a, b) => a[0].localeCompare(b[0]))
        .map(([d, [f, t]]) => `<span>${esc(d)}</span><b class="${f === t ? 'done' : ''}">${f}/${t}${f === t ? ' ✓' : ''}</b>`).join('') + '</div>';
    }
    const obj = this._objText || G.missions?.objective;
    const noSave = this._canSave() ? '' : `<div class="nosave">No puedes guardar durante una misión ni con la policía detrás.</div>`;
    side.innerHTML = (obj ? `<div class="objc"><h4 class="sec">OBJETIVO ACTUAL</h4><div class="ob">${fmt(obj)}</div></div>` : '') +
      `<h3>ESTADÍSTICAS</h3>${noSave}<div class="stats">${rows.map(([k, v]) => `<span>${esc(k)}</span><b>${esc(v)}</b>`).join('')}</div>${shellHTML}`;
    this._pauseOverflow();
  }

  // ---------------------------------------------------------------- keyboard capture for UI
  _onKey(e) {
    const G = this.G, ph = G.state.phase, code = e.code;
    const consume = () => { e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation?.(); };
    // shop: WASD auto-repeat (W is usually still held from walking into the marker) must not spin the list
    if (e.repeat && this._shop && /^Key[WASD]$/.test(code)) { consume(); return; }
    if (e.repeat && !/Arrow|Key[WASD]/.test(code)) { if (this._shop || ph === 'title' || ph === 'paused' || (ph === 'map' && code === 'Tab')) consume(); return; }
    if (this._shop) {
      if (code === 'Escape' || code === 'Backspace') { consume(); this._closeShop(); return; }
      if (code === 'ArrowUp' || code === 'KeyW') { consume(); this._shopMove(-1); return; }
      if (code === 'ArrowDown' || code === 'KeyS') { consume(); this._shopMove(1); return; }
      if (code === 'Enter' || code === 'NumpadEnter' || code === 'Space') { consume(); this._shopBuy(); return; }
      if (code === 'KeyM' || code === 'KeyP' || code === 'KeyF' || code === 'KeyA' || code === 'KeyD') { consume(); return; }
      return;
    }
    if (ph === 'title' || ph === 'paused') { if (this._menuKey(code)) consume(); return; }
    if (ph === 'map') {
      if (code === 'Tab') { consume(); this._toggleCollectibles(); }
      if (code === 'Space') { consume(); this._mapCenter(); }
      if (code === 'KeyL') { consume(); this._toggleLegend(); }
      if (code === 'Delete' || code === 'Backspace') { consume(); this.setWaypoint(null); }
    }
  }

  // title and pause menus: one handler for the keyboard (KeyboardEvent.code) and the controller (_updatePad). true = used
  _menuKey(code) {
    const G = this.G, title = G.state.phase === 'title', page = title ? this._titlePanel : this._pausePage;
    const back = code === 'Escape' || code === 'Backspace', ok = code === 'Enter' || code === 'NumpadEnter' || code === 'Space';
    const root = title || page === 'main';
    const close = () => {
      if (title) this._titleShow(null);
      else { if (page === 'confirm') this._pauseMainItems(); this._pauseShow('main'); }
      this._uiSound('back');
    };
    if (back || (!title && code === 'KeyP' && !root)) {
      if (title ? !page : root) return false;       // main.js resumes the game
      close(); return true;
    }
    if (page === 'controls') {
      if (ok) { close(); return true; }
      const d = { ArrowLeft: -1, KeyA: -1, ArrowRight: 1, KeyD: 1 }[code];
      if (d) { this._ctrlMove(d); return true; }
      if (title) return false;
    }
    if (!title && (code === 'PageDown' || code === 'PageUp')) {
      const sd = this.el.pause.querySelector('.side');
      sd?.scrollBy({ top: (code === 'PageDown' ? 1 : -1) * sd.clientHeight * 0.8, behavior: 'smooth' });
      return true;
    }
    const list = title ? (page === 'confirm' ? this.titleConfirm : page === 'settings' ? this.titleSettings : this.titleMenu) : page === 'settings' ? this.pauseSettings : this.pauseMain;
    return list.key(code);
  }
  // controller in every menu. input.padMenu / input.nav stay alive while a menu is open; gameplay does not see them.
  _updatePad(rdt) {
    const G = this.G, I = G.input, ph = G.state.phase;
    if (!I?.padRaw || !I.padMenu) return;
    const has = (i) => I.padMenu.has(i), nav = I.nav, S = this._shop;
    if (S) {
      if (S.fresh) { S.fresh = false; return; }      // the press that opened it
      if (nav === 'up') this._shopMove(-1); else if (nav === 'down') this._shopMove(1);
      if (has(0)) this._shopBuy(); else if (has(1) || has(9)) this._closeShop();
      return;
    }
    if (ph === 'title' || ph === 'paused') {
      if (this._padPh !== ph) { this._padPh = ph; return; } // the press that opened it
      if (nav) this._menuKey({ up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight' }[nav]);
      const ctrl = (ph === 'title' ? this._titlePanel : this._pausePage) === 'controls';
      if (ctrl && has(4)) this._ctrlMove(-1);
      if (ctrl && has(5)) this._ctrlMove(1);
      const ry = I.padRaw.axes?.[3] || 0;
      if (Math.abs(ry) > 0.2) (ph === 'title' ? this._ctrlEl : this.el.pause.querySelector('.side'))?.scrollBy?.(0, ry * 900 * rdt);
      if (has(0) || (ph === 'title' && has(9) && !this._titlePanel)) { this._menuKey('Enter'); I.consume(); }
      else if (has(1)) { if (!this._menuKey('Escape') && ph === 'paused') { G.setPhase?.('playing'); this._uiSound('back'); } I.consume(); }
      return;
    }
    if (ph === 'map') {
      if (this._padPh !== ph) { this._padPh = ph; return; }
      const L = this._map.L;
      if (has(0) && L) this._toggleWaypoint(L.cx, L.cy);
      if (has(2)) this._toggleCollectibles();
      if (has(3)) this._mapCenter();
      if (has(4)) this._toggleLegend();
      if (has(1)) { this._uiSound('back'); G.setPhase?.('playing'); }
      I.consume();
      return;
    }
    this._padPh = ph;
  }
  // control context (foot, car, plane...): key names in hints, words on the touch buttons, a lit USAR next to a door
  _updateContextUI() {
    const G = this.G, P = G.player, ctl = G.input?.context?.() || 'foot', b = document.body;
    const type = P?.vehicle?.type || '', key = ctl + type;
    if (key !== this._ctlKey) {
      this._ctlKey = key; CTL = ctl;
      const air = ctl === 'plane' || ctl === 'heli';
      this.root.classList.toggle('air', air); this.root.classList.toggle('chute', ctl === 'chute');
      if (this._help.text) this.el.help.innerHTML = fmt(this._help.text);
      if (TOUCH) {
        const word = (act, w) => { const e = document.querySelector(`#touch [data-act=${act}] span`); if (e) e.textContent = w; };
        word('enter', air ? 'SALIR' : ctl === 'chute' ? 'SOLTAR' : ctl === 'ride' ? 'SALTAR' : 'COCHE');
        const en = document.querySelector('#touch [data-act=enter] svg'), foot = ctl === 'foot' || ctl === 'car';
        if (en) { this._carSvg ||= en.innerHTML; en.innerHTML = foot ? this._carSvg : document.querySelector('#touch [data-act=down] svg').innerHTML; }
        const hb = document.querySelector('#touch [data-act=horn]');
        if (hb) hb.style.display = ctl === 'plane' && type !== 'acrobata' ? 'none' : '';   // only the stunt plane has smoke
        word('horn', ctl === 'plane' ? 'HUMO' : ctl === 'heli' ? 'FOCO' : 'CLAXON');
      }
    }
    const use = !!G.interiors?.near, leave = !!P?.passenger?.canLeave;
    if (use !== this._cache.use) { this._cache.use = use; b.classList.toggle('sr-usable', use); }
    if (leave !== this._cache.leave) { this._cache.leave = leave; b.classList.toggle('sr-canleave', leave); }
  }

  _uiSound(kind) {
    try { this.G.audio?.play?.('ui', { volume: kind === 'tick' ? 0.25 : 0.5, pitch: kind === 'back' ? 0.8 : kind === 'tick' ? 1.4 : 1 }); } catch (e) { /* ignore */ }
  }

  _onPhase(e) {
    const G = this.G, p = e?.phase, prev = e?.prev;
    if (prev === 'title') this._titleClock(false);
    if (p === 'title') {
      this._refreshTitle();
      this._hideBig(); this.clearSubtitles(true); this.help(null); this.showTimer(null); this._hideChat();
      clearTimeout(this._introTimer);
      document.body.classList.remove('sr-desat', 'sr-lowhp');
    }
    if (p === 'paused') {
      this._pauseMainItems(); this._pauseShow('main');
      this._closeShop(true);
    }
    if (p === 'map') { this.el.mapProg.innerHTML = this._progressHTML(); this._renderLegend(); this._resize(); this._mapFit(); this._mapNear(); }
    if (p === 'playing' && (prev === 'dead' || prev === 'busted')) this._hideBig();
    if (p === 'dead' || p === 'busted') { this.help(null); this._closeShop(true); this.el.cross.classList.remove('on'); }
  }

  // ---------------------------------------------------------------- public API
  help(text, ms = 4000) {
    const h = this._help;
    // the cutscene skip hint has its own prompt (#sr-skip, visible only while a cutscene plays)
    if (text && /saltar la escena/i.test(text)) return;
    if (!text) { h.until = 0; h.text = ''; this.el.help.classList.remove('on', 'tap'); this.el.notes.classList.remove('below'); return; }
    h.until = this._now + ms / 1000; h.ext = true;
    if (h.text !== text) {
      h.text = text;
      this.el.help.innerHTML = fmt(text);
      // touch: a "Pulsa Intro para …" prompt is a button (tap = the mission key)
      this.el.help.classList.toggle('tap', TOUCH && /\b(Pulsa|pulsa)\s+\[?Intro\b/.test(text));
      this.el.help.classList.remove('on'); void this.el.help.offsetWidth;
      this.G.audio?.play?.('ui', { volume: 0.2, pitch: 1.6 });
    }
    this.el.help.classList.add('on');
    this.root.style.setProperty('--helpH', this.el.help.offsetHeight + 'px');
    this.el.notes.classList.add('below');
    this._fitNotes();
  }
  // Hints of the first minutes (intro.js): shown only if nothing else is on screen, unless force. Returns whether it was shown.
  hint(text, ms = 7000, force = false) {
    if (this._shop || this._big.until || (!force && (this._help.until > this._now || this._tut?.some((t) => t.at - this._now < 1.5)))) return false;
    this.help(text, ms); return true;
  }
  unhint(text) { if (text && this._help.text === text) this.help(null); }
  _ctxHelp(text, ms = 1500) {
    // internal context hint: never overrides a help text set by another module
    if (this._help.until > this._now && this._help.text !== text && this._help.ext) return;
    this.help(text, ms);
    this._help.ext = false;
  }

  notify(text, ms = 3200) {
    if (!text) return;
    text = String(text);
    // de-dup: identical toast within 1.5s, or radio station names (shown in the radio toast)
    if (this._lastNote.text === text && this._now - this._lastNote.t < 1.5) return;
    if (text === this._radioName && this._now - this._radioT < 1.5) return;
    this._lastNote = { text, t: this._now };
    const d = document.createElement('div');
    d.className = 'sr-note sr-panel';
    d.innerHTML = fmt(text);
    this.el.notes.appendChild(d);
    const n = { el: d, until: this._now + ms / 1000 };
    this._notes.push(n);
    while (this._notes.length > 4) this._dropNote(this._notes[0]);
    this._fitNotes();
    return n;
  }
  // The column of toasts ends above the money and the clock: the oldest ones go first, and the text of the hint counts too.
  _fitNotes() {
    if (this._notes.length < 2 && !this._help.text) return;
    const lim = document.getElementById('sr-purse')?.getBoundingClientRect(); if (!lim?.height) return;
    const col = this.el.notes.getBoundingClientRect(), under = col.top > lim.bottom || col.left > lim.right;   // touch: under or beside the money, so what they must not reach is Telmo
    // (measured from the place the column is going to, not from where its transition is now)
    const top = this.el.notes.classList.contains('below') ? this.el.help.getBoundingClientRect().bottom + 8 : col.top;
    let free = (under ? Math.max(col.top + 80, innerHeight * 0.46) : lim.top - 10) - top, k = this._notes.length; for (; k > 0; k--) { free -= this._notes[k - 1].el.offsetHeight + 6; if (free < 0) break; }
    for (const n of this._notes.slice(0, Math.min(k, this._notes.length - 1))) this._dropNote(n, true);
  }
  _dropNote(n, now) {
    const i = this._notes.indexOf(n);
    if (i >= 0) this._notes.splice(i, 1);
    if (now) { n.el.remove(); return; }
    n.el.classList.add('out');
    setTimeout(() => n.el.remove(), 420);
  }

  // subtitle(speaker, text, ms, {priority, ttl, radio})
  //  priority 2 (default): story / mission dialogue, strict FIFO
  //  priority 0: ambient barks (cops, passers-by) - auto for known ambient speakers; never wait in front of
  //              dialogue: dropped from the queue when dialogue arrives, expire after ttl (2.5 s)
  //  police radio ('Central') goes to its own small radio line under the wanted stars
  subtitle(speaker, text, ms, opts = {}) {
    if (!text && !speaker) return;
    if (!text) { text = speaker; speaker = ''; }
    if (typeof opts === 'number') opts = { priority: opts };
    opts = opts || {};
    const spk = String(speaker || '').trim();
    text = String(text);
    const dur = ms || clamp(1400 + text.length * 55, 2000, 8000);
    let pri = opts.priority;
    if (pri === undefined) pri = RADIO_SPEAKERS.test(spk) ? -1 : AMBIENT_SPEAKERS.test(spk) ? 0 : 2;
    if (opts.radio || pri < 0) { this.chatter(spk, text, dur, false); return null; }
    const dialogueBusy = (this._sub && this._sub.pri > 0) || this._subs.some((q) => q.pri > 0);
    if (pri === 0 && dialogueBusy) { this.chatter(spk, text, Math.min(dur, 2600), true); return null; }
    // only the newest ambient line may wait; dialogue also cuts an ambient line already on screen
    for (let i = this._subs.length - 1; i >= 0; i--) if (this._subs[i].pri === 0) this._subs.splice(i, 1);
    if (pri > 0 && this._sub && this._sub.pri === 0) { this._sub.until = 0; this._subGap = 0; }
    const item = { speaker: spk, text, ms: dur, pri, t: this._now, ttl: opts.ttl ?? (pri === 0 ? 2.5 : 0) };
    this._subs.push(item);
    return item;
  }
  // silent: drop everything without running onEnd callbacks (title screen / new game)
  clearSubtitles(silent = false) {
    const pend = silent ? [] : [this._sub, ...this._subs].filter((x) => x && x.onEnd);
    this._subs.length = 0; this._sub = null; this.el.sub.classList.add('off'); this.root.classList.remove('subon');
    for (const it of pend) { try { it.onEnd(); } catch (e) { console.error('[hud subtitle onEnd]', e); } }
  }
  // small radio / bark line under the wanted stars (police chatter never competes with dialogue)
  chatter(speaker, text, ms = 3200, ambient = false) {
    if (!text) return;
    const E = this.el;
    E.chatT.innerHTML = `${speaker ? `<span class="who">${esc(speaker)}</span>` : ''}${fmt(text)}`;
    E.chat.classList.toggle('amb', !!ambient);
    E.chat.classList.remove('on'); void E.chat.offsetWidth; E.chat.classList.add('on');
    this._chat = { until: this._now + clamp(ms, 1500, 4500) / 1000, radio: !ambient };
  }
  _hideChat() { this._chat = null; this.el?.chat?.classList.remove('on'); }
  skipPrompt(on) { this.el.skip.classList.toggle('force', !!on); }

  objective(text) {
    this._objManual = true;
    this._setObjective(text || '');
  }
  _setObjective(text) {
    if (text === this._objText) return;
    this._objText = text;
    const o = this.el.obj;
    if (!text) { o.classList.add('off'); this._measureObj(); return; }
    this.el.objTxt.innerHTML = fmt(text);
    o.classList.remove('off', 'new'); void o.offsetWidth; o.classList.add('new');
    this._measureObj();
  }
  // subtitles and the location toast sit above the (up to two-line) objective bar
  _measureObj() {
    const on = !!this._objText;
    this.root.classList.toggle('objon', on);
    this.root.style.setProperty('--objH', (on ? this.el.obj.offsetHeight : 0) + 'px');
  }

  bigMessage(title, sub = '', ms = 3500, opts = {}) {
    const B = this._big, el = this.el.big;
    const T = String(title || '').toUpperCase();
    let col = opts.color;
    if (!col) {
      if (/SUPERAD|COMPLETAD|CONSEGUID|ÉXITO|RÉCORD|NUEVA/.test(T)) col = C.gold;
      else if (/ARREST|DETENID/.test(T)) col = C.cyan;
      else if (/CAÍDO|CAIDO|MUERT|FALLID|DESTRUID|FRACAS/.test(T)) col = C.red;
      else col = C.pink;
    }
    el.style.setProperty('--bc', col);
    this.el.bigTitle.textContent = title || '';
    this.el.bigSub.textContent = sub || '';
    // on touch screens the joystick / buttons stay up while playing: no cinematic bars under them (HUD stays too)
    const noBars = !!opts.noBars || (!!this.G.input?.touch?.active && this.G.state.phase === 'playing');
    el.querySelectorAll('.lb').forEach((b) => { b.style.display = noBars ? 'none' : ''; });
    el.classList.remove('on'); void el.offsetWidth; el.classList.add('on');
    B.until = performance.now() + ms; B.desat = !opts.noDesat;
    document.body.classList.toggle('sr-desat', B.desat);
    document.body.classList.add('sr-bigon');
    // cinematic bars: radar / weapon / money / objective / speedometer step aside until the message is gone
    document.body.classList.toggle('sr-bigbars', !noBars);
  }
  _hideBig() { this._big.until = 0; this.el.big.classList.remove('on'); document.body.classList.remove('sr-desat', 'sr-bigon', 'sr-bigbars'); }

  showTimer(seconds, label) {
    const T = this._timer;
    if (seconds === null || seconds === undefined || seconds === false) { T.on = false; this.el.timer.classList.remove('on'); this.root.classList.remove('timeron'); return; }
    T.on = true; T.left = Math.max(0, +seconds || 0);
    this.root.classList.add('timeron');
    if (label !== undefined) this.el.timer.querySelector('small').textContent = String(label).toUpperCase();
    this.el.timer.classList.add('on');
    this._renderTimer();
  }
  get timerLeft() { return this._timer.on ? this._timer.left : null; }
  _renderTimer() {
    const T = this._timer, s = Math.ceil(T.left);
    const txt = Math.floor(s / 60) + ':' + pad2(s % 60);
    if (txt !== this._cache.timer) { this._cache.timer = txt; this.el.timerV.textContent = txt; }
    this.el.timer.classList.toggle('warn', T.left <= 10);
  }

  flash(color = 'rgba(255,30,30,0.5)') {
    const f = this.el.flash;
    f.style.setProperty('--fc', color);
    f.classList.remove('on'); void f.offsetWidth; f.classList.add('on');
    this._flashT = this._now;
  }

  hitMarker(kill = false) {
    const h = this.el.hit;
    h.classList.toggle('kill', !!kill);
    h.classList.remove('on'); void h.offsetWidth; h.classList.add('on');
  }

  setWaypoint(p) {
    this.waypoint = p ? { x: p.x, z: p.z } : null;
    this._routeKey = ''; this._routeT = 0;
    this._map.dirty = true;
    if (p) this.notify('Destino marcado en el GPS', 1600);
  }

  // shop modal --------------------------------------------------------------
  openShop(items, onBuy, opts = {}) {
    const G = this.G;
    if (typeof opts === 'string') opts = { title: opts };
    this._shop = { items: items || [], onBuy, opts, sel: 0, fresh: true };
    G.state.uiOpen = true;
    G.input?.unlock?.();
    const el = this.el.shop;
    el.querySelector('.hd h2').textContent = opts.title || 'ARMERÍA PLOMO';
    el.querySelector('.hd .sr-x').onclick = (e) => { e.stopPropagation(); this._closeShop(); };
    el.querySelector('.hd p').textContent = opts.subtitle || 'Género de calidad · sin preguntas';
    this._renderShop();
    el.classList.add('on');
    document.body.classList.add('sr-shopon');
    const ul = el.querySelector('ul');
    ul.onscroll = () => this._shopOverflow();
    requestAnimationFrame(() => this._shopOverflow());
    this._uiSound('select');
  }
  closeShop() { this._closeShop(); }
  get shopOpen() { return !!this._shop; }
  _renderShop() {
    const S = this._shop; if (!S) return;
    const el = this.el.shop, ul = el.querySelector('ul');
    const money = this.G.state.money;
    ul.innerHTML = S.items.map((it, i) => {
      const owned = it.owned || it.disabled;
      const price = it.price > 0 ? formatMoney(it.price) : (it.price === 0 ? 'Gratis' : '');
      return `<li data-i="${i}" class="${i === S.sel ? 'sel' : ''} ${it.price > money && !owned ? 'dis' : ''}"><span>${esc(it.label ?? it.name ?? '')}</span><span class="p">${owned ? 'COMPRADO' : esc(price)}</span></li>`;
    }).join('') + `<li data-i="-1" class="${S.sel === S.items.length ? 'sel' : ''}"><span>Salir</span><span class="p"></span></li>`;
    ul.onpointerdown = (e) => { this._shopPtr = e.pointerType; };
    ul.querySelectorAll('li').forEach((li) => {
      const i = +li.dataset.i;
      li.onpointerenter = (e) => { if (e.pointerType !== 'mouse') return; const v = i < 0 ? S.items.length : i; if (S.sel !== v) { S.sel = v; this._renderShop(); this._uiSound('tick'); } };
      li.onclick = () => {
        const v = i < 0 ? S.items.length : i;
        const touchy = this._shopPtr ? this._shopPtr !== 'mouse' : TOUCH;
        this._shopPtr = null;
        // touch has no hover: the first tap on an item only shows it (price, description), the next one buys
        if (touchy && S.tapSel !== v && i >= 0) { S.sel = S.tapSel = v; this._renderShop(); this._uiSound('tick'); return; }
        S.sel = v; this._shopBuy();
      };
    });
    const it = S.items[S.sel];
    const info = el.querySelector('.info');
    if (it) {
      const wid = WEAPON_SVG[it.id] ? it.id : (WEAPON_SVG[it.weapon] ? it.weapon : null);
      const owned = it.owned || it.disabled, poor = !owned && it.price > money;
      const buy = !TOUCH ? '' : owned ? '<button class="buy dis" disabled>Ya lo tienes</button>'
        : `<button class="buy${poor ? ' dis' : ''}">${poor ? 'Te faltan ' + formatMoney(it.price - money) : (it.price > 0 ? 'Comprar · ' + formatMoney(it.price) : 'Elegir')}</button>`;
      info.innerHTML = `<h3>${esc(it.label ?? it.name ?? '')}</h3>${wid ? `<svg viewBox="0 0 120 48">${WEAPON_SVG[wid]}</svg>` : ''}<div>${fmt(it.desc || '')}</div><div class="pr">${it.price > 0 ? formatMoney(it.price) : ''}</div>${buy}`;
      const b = info.querySelector('button.buy:not([disabled])');
      if (b) b.onclick = (e) => { e.stopPropagation(); this._shopBuy(); };
    } else info.innerHTML = `<h3>Salir</h3><div>${esc(S.opts.exitText ?? 'Vuelve cuando quieras. Aquí no hacemos preguntas.')}</div>${TOUCH ? '<button class="buy">Salir</button>' : ''}`;
    if (!it) { const b = info.querySelector('button.buy'); if (b) b.onclick = (e) => { e.stopPropagation(); this._closeShop(); }; }
    el.querySelector('.ft .m').textContent = formatMoney(money);
    const sel = ul.querySelector('li.sel'); sel?.scrollIntoView?.({ block: 'nearest' });
    this._shopOverflow();
  }
  _shopOverflow() {
    const el = this.el.shop, ul = el.querySelector('ul');
    if (!ul) return;
    el.classList.toggle('ovf-t', ul.scrollTop > 2);
    el.classList.toggle('ovf-b', ul.scrollTop + ul.clientHeight < ul.scrollHeight - 2);
  }
  _shopMove(d) {
    const S = this._shop; if (!S) return;
    const n = S.items.length + 1;
    S.sel = (S.sel + d + n) % n;
    this._renderShop(); this._uiSound('tick');
  }
  _shopBuy() {
    const S = this._shop; if (!S) return;
    if (S.sel >= S.items.length) { this._closeShop(); return; }
    const it = S.items[S.sel];
    let res;
    if (it.price > this.G.state.money && !it.owned) res = false;
    else { try { res = S.onBuy?.(it); } catch (e) { console.error('[hud shop onBuy]', e); res = false; } }
    if (res === false) {
      const el = this.el.shop; el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake');
      this.G.audio?.play?.('empty');
      if (it.price > this.G.state.money) this.notify('No tienes suficiente dinero', 1800);
    } else {
      this.G.audio?.play?.('cash');
    }
    this._renderShop();
  }
  _closeShop(silent) {
    const S = this._shop;
    if (!S) return;
    this._shop = null;
    this.G.state.uiOpen = false;
    this.el.shop.classList.remove('on');
    document.body.classList.remove('sr-shopon');
    try { S.opts?.onClose?.(); } catch (e) { console.error('[hud shop onClose]', e); }
    if (!silent && this.G.state.phase === 'playing') this.G.input?.lock?.();
    if (!silent) this._uiSound('back');
  }

  // ---------------------------------------------------------------- update
  update(dt) {
    const G = this.G, ph = G.state.phase;
    const nowMs = performance.now();
    const rdt = Math.min(0.5, (nowMs - this._last) / 1000);
    this._last = nowMs;
    this._t += rdt;
    const running = ph !== 'paused' && ph !== 'map' && ph !== 'title';
    if (running) this._now += rdt;

    // big message timeout (real time)
    if (this._big.until && nowMs > this._big.until) this._hideBig();
    this._updateBlackout();
    this._updateGrade(rdt);
    this._updateContextUI();
    this._updatePad(rdt);
    if (G.state.phase !== ph) return;   // a controller press left this menu

    if (ph === 'title') { this._updateTitle(rdt); return; }
    if (ph === 'map') { this._updateMap(rdt); return; }
    if (ph === 'paused') { return; }

    this._updateStatus(rdt, dt);
    const aiming = G.cameraRig?.mode === 'aim' && ph === 'playing';
    if (aiming !== this._cache.aiming) { this._cache.aiming = aiming; this.root.classList.toggle('aiming', aiming); }
    this._updateRadar(rdt);
    this._updateTexts(rdt);
    this._updateVehicle(rdt);
    this._updateContext(rdt);
    if (this._timer.on && ph === 'playing') { this._timer.left = Math.max(0, this._timer.left - dt); this._renderTimer(); }
    if (G.settings.showFps) { this.el.fps.style.display = 'block'; if (((this._t * 4) | 0) !== this._cache.fpsT) { this._cache.fpsT = (this._t * 4) | 0; this.el.fps.textContent = (G.fps || 0) + ' FPS'; } }
    else if (this.el.fps.style.display !== 'none') this.el.fps.style.display = 'none';
  }

  // full-screen black layers (main.js respawn card #sr-fade, missions' #sr-msn-fade): while the picture is mostly
  // black the gameplay HUD steps aside instead of floating over the location card
  _updateBlackout() {
    const els = this._fadeEls || (this._fadeEls = []);
    if (els.length < 2 && (this._t - (this._fadeLook || -9)) > 1) {
      this._fadeLook = this._t;
      for (const id of ['sr-fade', 'sr-msn-fade']) { const e = document.getElementById(id); if (e && !els.includes(e)) els.push(e); }
    }
    let black = false;
    for (const e of els) if (e.style.display !== 'none' && (+e.style.opacity || 0) > 0.6) black = true;
    if (black !== !!this._cache.black) { this._cache.black = black; document.body.classList.toggle('sr-black', black); }
  }

  // colour grade of the 3D view (big-message desaturation, low health) through the world's output-pass uniforms
  // instead of a CSS filter on the full-screen canvas. world.js rewrites uSat/uVig every simulated frame, so the
  // HUD applies its grade on top of whatever base value it finds (and reuses its own base while the sim is paused).
  _updateGrade(rdt) {
    const G = this.G, u = G.world?._out?.uniforms, body = document.body;
    const hasPost = !!(u && u.uSat && u.uVig);
    if (hasPost !== this._hasPost) { this._hasPost = hasPost; body.classList.toggle('sr-nopost', !hasPost); }
    const g = this._grade || (this._grade = { s: 1, v: 0 });
    let ts = 1, tv = 0;
    if (G.state.phase !== 'title') {
      if (body.classList.contains('sr-desat')) { ts = 0.12; tv = 0.42; }
      else if (this._cache.low) { ts = 0.42; tv = 0.3; }
    }
    g.s = damp(g.s, ts, 5, rdt); g.v = damp(g.v, tv, 5, rdt);
    if (Math.abs(g.s - ts) < 0.002) g.s = ts;
    if (Math.abs(g.v - tv) < 0.002) g.v = tv;
    if (!hasPost) return;
    const W = this._gradeW, cs = u.uSat.value, cv = u.uVig.value;
    const bs = W && cs === W.s ? W.bs : cs, bv = W && cv === W.v ? W.bv : cv;
    u.uSat.value = bs * g.s; u.uVig.value = bv + g.v;
    this._gradeW = { s: u.uSat.value, v: u.uVig.value, bs, bv };
  }

  _clockText() {
    const h = this.G.time?.hour ?? 12;
    const hh = Math.floor(h) % 24, mm = Math.floor((h - Math.floor(h)) * 60);
    return pad2(hh) + ':' + pad2(mm);
  }

  _updateStatus(rdt, dt) {
    const G = this.G, P = G.player, E = this.el, cache = this._cache;
    // clock
    const ct = this._clockText();
    const sig = (G.gfx?.weather?.rain > 0.15) + '' + (G.gfx?.weather?.haze > 0.3) + !!G.world?.space; if (sig !== cache.wx) { cache.wx = sig; cache.clock = null; }
    if (ct !== cache.clock) {
      cache.clock = ct; E.clock.textContent = ct;
      const h = G.time.hour, night = h < 6.5 || h > 20, wx = G.gfx?.weather, sky = !G.world?.space && wx?.rain > 0.15 ? 'r' : !G.world?.space && wx?.haze > 0.3 ? 'h' : '', key = night + sky;
      if (key !== cache.night) {
        cache.night = key;
        const cloud = '<path d="M7 16a4 4 0 0 1-.4-8A5.4 5.4 0 0 1 17 7.4 4.3 4.3 0 0 1 17.4 16z" fill="#dfe6f2"/>';
        E.clockIcon.innerHTML = sky === 'r' ? cloud + '<path d="M8 18.2l-1 3M12.4 18.2l-1 3M16.8 18.2l-1 3" stroke="#6fd3ff" stroke-width="2" stroke-linecap="round"/>' : sky === 'h' ? (night ? '' : '<circle cx="16" cy="8" r="4.6" fill="#ffc94a"/>') + '<g transform="translate(-1 4)">' + cloud + '</g>' : night
          ? '<path d="M15 3a8.5 8.5 0 1 0 6 13.8A7 7 0 0 1 15 3z" fill="#bfc8ff"/>'
          : '<circle cx="12" cy="12" r="5" fill="#ffc94a"/><g stroke="#ffc94a" stroke-width="2" stroke-linecap="round"><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></g>';
      }
    }
    // money count-up + delta pop
    const m = G.state.money | 0;
    if (m !== this.money) {
      const d = m - this.money;
      this.money = m;
      const pop = document.createElement('div');
      pop.className = 'sr-delta ' + (d > 0 ? 'plus' : 'minus');
      pop.textContent = (d > 0 ? '+' : '−') + formatMoney(Math.abs(d));
      E.money.appendChild(pop);
      setTimeout(() => pop.remove(), 1850);
      E.money.classList.remove('up', 'down'); void E.money.offsetWidth; E.money.classList.add(d > 0 ? 'up' : 'down');
    }
    if (this._moneyShown !== m) {
      const diff = m - this._moneyShown;
      const step = Math.max(1, Math.abs(diff) * Math.min(1, rdt * 6));
      this._moneyShown = Math.abs(diff) <= step ? m : this._moneyShown + Math.sign(diff) * step;
    }
    const ms = formatMoney(this._moneyShown).slice(1);
    if (ms !== cache.money) { cache.money = ms; E.moneyV.textContent = ms; }

    // health / armor
    if (P) {
      const hp = clamp((P.health ?? 100) / 100, 0, 1), ar = clamp((P.armor ?? 0) / 100, 0, 1);
      const hk = Math.round(hp * 200), ak = Math.round(ar * 200);
      if (hk !== cache.hp) {
        cache.hp = hk;
        E.hpV.style.transform = `scaleX(${hp})`; E.hpLag.style.transform = `scaleX(${hp})`;
        E.hpBar.classList.toggle('low', hp < 0.25);
      }
      if (ak !== cache.ar) { cache.ar = ak; E.arV.style.transform = `scaleX(${ar})`; E.arLag.style.transform = `scaleX(${ar})`; E.arBar.style.opacity = ar > 0 ? 1 : 0.45; }
      // auto damage flash when health drops (in case the damage source did not call flash)
      const hNow = (P.health ?? 100) + (P.armor ?? 0);
      if (this._lastHealth !== null && hNow < this._lastHealth - 0.5 && this._now - (this._flashT ?? -9) > 0.2) {
        G.input?.rumble?.(clamp((this._lastHealth - hNow) / 30, 0.25, 1), 180);
        this.flash((P.armor ?? 0) > 0 ? 'rgba(60,140,255,0.35)' : 'rgba(255,30,30,0.45)');
      }
      this._lastHealth = hNow;
      const low = P.alive !== false && (P.health ?? 100) < 25 && G.state.phase === 'playing';
      if (low !== cache.low) { cache.low = low; E.lowhp.classList.toggle('on', low); document.body.classList.toggle('sr-lowhp', low); }
    }

    // weapon & ammo
    const CB = G.combat;
    // in a vehicle the panel shows the drive-by weapon actually used
    let wid = CB?.current || 'fist';
    if (P?.vehicle) { try { wid = CB?._driveByWeapon?.() || wid; } catch (e) { /* ignore */ } }
    if (wid !== cache.wid) {
      const first = cache.wid === undefined;
      cache.wid = wid;
      E.weaponSvg.innerHTML = WEAPON_SVG[wid] || WEAPON_SVG.pistol;
      E.weapon.classList.remove('swap'); void E.weapon.offsetWidth; E.weapon.classList.add('swap');
      E.cross.classList.toggle('fist', wid === 'fist');
      if (!first) this._showSlots();
    }
    const w = CB?.weapons?.[wid];
    let ammoTxt = '';
    if (wid !== 'fist' && w) {
      const clip = w.clip ?? 0, res = w.ammo ?? 0;
      ammoTxt = wid === 'grenade' ? `${clip + res}` : `${clip}<small>/ ${res}</small>`;
      ammoTxt += '|' + (clip + res === 0 ? 'e' : '');
    } else ammoTxt = '|';
    const atxt = ammoTxt + wid;
    if (atxt !== cache.ammo) {
      cache.ammo = atxt;
      const [txt, flag] = ammoTxt.split('|');
      E.ammo.innerHTML = (txt || `<span style="font-size:20px">${esc(WEAPON_NAMES[wid] || wid)}</span>`) + `<span class="wname">${wid === 'fist' ? '' : esc(WEAPON_NAMES[wid] || wid)}</span>`;
      E.ammo.classList.toggle('empty', flag === 'e');
    }
    if (this._slotsUntil && this._now > this._slotsUntil) { this._slotsUntil = 0; E.slots.classList.add('hide'); }

    // wanted stars
    const PO = G.police;
    const wanted = clamp(PO?.wanted | 0, 0, 5), evading = !!PO?.evading;
    if (wanted !== cache.wanted) {
      const prev = cache.wanted ?? 0;
      cache.wanted = wanted;
      this._starEls.forEach((s, i) => {
        s.classList.toggle('on', i < wanted);
        if (i >= prev && i < wanted) { s.classList.remove('pop'); void s.getBoundingClientRect(); s.classList.add('pop'); }
      });
      E.stars.classList.toggle('none', wanted === 0);
      if (wanted > 0 && prev === 0) this._tutorial('wanted', '¡Te busca la policía! Sal del {círculo de búsqueda} del radar y escóndete hasta que se apaguen los rayos rojos.', 6000, 0.6, () => (this.G.police?.wanted | 0) > 0);
      if (wanted === 0 && this._chat?.radio) this._hideChat();
    }
    if (evading !== cache.evading) { cache.evading = evading; E.stars.classList.toggle('flash', evading); }

    // crosshair
    const mode = G.cameraRig?.mode;
    const aiming = G.state.phase === 'playing' && !G.player?.vehicle && (mode === 'aim' || (!!P?.isAiming && wid !== 'fist'));
    if (aiming !== cache.aim) {
      cache.aim = aiming; E.cross.classList.toggle('on', aiming);
      if (aiming && wid !== 'fist') this._tutorial('aim', DEV === 'touch' ? '[DISP.] dispara · [ARMA] cambia de arma · recarga automática al vaciar el cargador' : '[Clic izq.] dispara · [T] recarga · [Rueda] o [1]-[5] cambia de arma', 4500, 0);
    }
    if (aiming) {
      const enemy = !!(CB?.aimTarget || CB?.aimingAtEnemy);
      if (enemy !== cache.enemy) { cache.enemy = enemy; E.cross.classList.toggle('enemy', enemy); }
      // dynamic spread from combat if available
      const spr = clamp(+(CB?.spread ?? CB?.currentSpread ?? 0) || 0, 0, 1);
      const sk = Math.round(spr * 20);
      if (sk !== cache.spread) { cache.spread = sk; const o = sk; for (const [c, tr] of [['t', `0,-${o}px`], ['b', `0,${o}px`], ['l', `-${o}px,0`], ['r', `${o}px,0`]]) E.cross.querySelector('.' + c).style.transform = `translate(${tr})`; }
    }
  }

  _showSlots() {
    const G = this.G, CB = G.combat, E = this.el;
    const order = ['fist', 'pistol', 'smg', 'shotgun', 'rifle', 'grenade'];
    const owned = order.filter((id) => id === 'fist' || CB?.weapons?.[id]);
    for (const id of Object.keys(CB?.weapons || {})) if (!owned.includes(id)) owned.push(id);
    if (owned.length < 2) return;
    E.slots.innerHTML = owned.map((id, i) => `<div class="${id === CB?.current ? 'cur' : ''}"><b>${i + 1}</b><svg viewBox="0 0 120 48">${WEAPON_SVG[id] || WEAPON_SVG.pistol}</svg></div>`).join('');
    E.slots.classList.remove('hide');
    this._slotsUntil = this._now + 1.8;
  }

  _updateTexts(rdt) {
    const E = this.el, now = this._now;
    // help timeout
    if (this._help.until && now > this._help.until) { this._help.until = 0; this._help.text = ''; this._help.ext = false; E.help.classList.remove('on'); E.notes.classList.remove('below'); }
    // notes timeout
    for (let i = this._notes.length - 1; i >= 0; i--) if (now > this._notes[i].until) this._dropNote(this._notes[i]);
    // police radio / bark line
    if (this._chat && now > this._chat.until) this._hideChat();
    // subtitles queue
    const s = this._sub;
    if (s && now > s.until) {
      this._sub = null; E.sub.classList.add('off'); this.root.classList.remove('subon');
      try { s.onEnd?.(); } catch (e) { console.error('[hud subtitle onEnd]', e); }
      this._subGap = now + 0.25;
    }
    // stale ambient lines are dropped instead of showing after the moment has passed
    for (let i = this._subs.length - 1; i >= 0; i--) { const q = this._subs[i]; if (q.ttl && now - q.t > q.ttl) this._subs.splice(i, 1); }
    if (!this._sub && this._subs.length && now > (this._subGap || 0)) {
      const n = this._subs.shift();
      n.until = now + n.ms / 1000;
      this._sub = n;
      const key = n.speaker.toLowerCase().replace(/[«»"]/g, '').trim();
      let col = SPEAKER_COLORS[key] || SPEAKER_COLORS[key.split(' ')[0]];
      if (!col) { let hsh = 0; for (const ch of key) hsh = (hsh * 31 + ch.charCodeAt(0)) | 0; col = `hsl(${Math.abs(hsh) % 360},90%,68%)`; }
      E.sub.innerHTML = `<span class="line">${n.speaker ? `<span class="who" style="color:${col}">${esc(n.speaker)}:</span>` : ''}${fmt(n.text)}</span>`;
      E.sub.classList.remove('off'); this.root.classList.add('subon');
      try { n.onStart?.(); } catch (e) { console.error('[hud subtitle onStart]', e); }
    }
    // objective mirror from missions
    const mo = this.G.missions?.objective;
    if (mo !== this._objFromMissions) {
      this._objFromMissions = mo;
      if (typeof mo === 'string' || mo == null) this._setObjective(mo || (this._objManual ? this._objText : ''));
    }
    // objective distance
    if (this._objText) {
      const t = this._targetPos(), p = this.G.player?.position;
      let dtxt = '';
      if (t && p) {
        const d = Math.hypot(t.x - p.x, t.z - p.z);
        dtxt = d >= 1000 ? (d / 1000).toFixed(1).replace('.', ',') + ' km' : Math.round(d / 5) * 5 + ' m';
      }
      if (dtxt !== this._cache.objDist) { this._cache.objDist = dtxt; E.objDist.textContent = dtxt ? '· ' + dtxt : ''; }
    }
    // radio toast
    if (this._radioUntil && now > this._radioUntil) { this._radioUntil = 0; E.radio.classList.remove('on'); }
    // location toast
    if (this._locUntil && now > this._locUntil) { this._locUntil = 0; E.loc.classList.remove('on'); }
    this._zoneT -= rdt;
    const P = this.G.player, W = this.G.world;
    if (this._zoneT <= 0 && P && W) {
      this._zoneT = 0.5;
      const sp = W.space, wasIn = this._zoneIn;
      const zone = sp ? sp.name || 'Interior' : W.districtName?.(P.position.x, P.position.z) || '';
      if (sp) this._street = this._floorLabel(sp);
      else {
        const street = W.streetName?.(P.position.x, P.position.z) || '';
        // between two streets the last one stays for a moment; in the air, at sea and off the map there is none
        const off = P.position.y > 20 && !W.space || P.swimming || W.inBounds?.(P.position.x, P.position.z) === false || W._rast?.(P.position.x, P.position.z) === 4;
        if (street) { this._street = off ? '' : street; this._streetT = now; } else if (wasIn || off || now - (this._streetT ?? now) > 2.5) this._street = '';
      }
      this._zoneIn = !!sp;
      if (zone && zone !== this._zone) {
        const first = !this._zone;
        this._zone = zone;
        E.locD.textContent = zone; E.locS.textContent = this._street || (sp ? '' : 'Puerto Palmera');
        if (!first || this.G.state.phase === 'playing') { E.loc.classList.add('on'); this._locUntil = now + 4.5; }
      }
      const zl = zone + '|' + (this._street || '');
      if (zl !== this._cache.zoneLine) { this._cache.zoneLine = zl; E.zone.innerHTML = `<b>${esc(zone.replace(/^Aeropuerto (?=.)/, ''))}</b>${this._street ? `<i>${esc(this._street)}</i>` : ''}`; }
    }
  }

  _showRadio(name, genre, index) {
    const E = this.el;
    this._radioName = name; this._radioT = this._now;
    E.radioSt.textContent = name;
    const off = /apagad|off/i.test(name);
    E.radioGe.textContent = off ? '' : (genre || 'Radio');
    E.radio.classList.toggle('off', off);
    E.radio.querySelectorAll('.eq i').forEach((i, k) => { i.style.animationDelay = (-(k * 0.13 + (index || 0) * 0.07)).toFixed(2) + 's'; i.style.animationDuration = (0.32 + ((k * 37) % 5) * 0.06) + 's'; });
    E.radio.classList.add('on');
    this._radioUntil = this._now + 2.8;
  }

  _updateVehicle(rdt) {
    const G = this.G, v = G.player?.vehicle, S = this._spd, E = this.el;
    this._updateFlight(rdt);
    const inCar = !!v && !v.air && !G.player.passenger && G.state.phase !== 'title';
    const dial = inCar && !(G.cameraRig?.inCabin && !document.getElementById('hud')?.classList.contains('touch')); // the cabin has its own needles
    const cabin = inCar && !!G.cameraRig?.inCabin; if (cabin !== this._cache.cabin) { this._cache.cabin = cabin; this.root.classList.toggle('cabin', cabin); }
    if (dial !== this._cache.dial) { this._cache.dial = dial; E.speedo.classList.toggle('on', dial); }
    if (inCar !== this._cache.inCar) {
      this._cache.inCar = inCar;
      E.loc.classList.toggle('car', inCar);
      if (inCar) {
        const name = v.name || v.displayName || (typeof v.model === 'string' && v.model.length > 2 ? v.model : null) || VEHICLE_NAMES[v.type] || 'Vehículo';
        S.vname.textContent = name;
      }
    }
    if (!inCar) return;
    const kmh = Math.abs(v.speed || 0) * 3.6;
    S.shown = damp(S.shown, kmh, 10, rdt);
    const k = Math.round(S.shown);
    if (k !== S.kmh) {
      S.kmh = k;
      S.num.textContent = k;
      const f = clamp(S.shown / 240, 0, 1);
      S.fill.setAttribute('stroke-dasharray', `${(f * 100).toFixed(1)} 100`);
      S.needle.style.transform = `rotate(${(-135 + f * 270).toFixed(1)}deg)`;
      const rev = (v.speed || 0) < -0.3;
      const gear = rev ? 'R' : k < 2 ? 'N' : String(Math.min(6, 1 + Math.floor(k / 38)));
      if (gear !== S.gearTxt) { S.gearTxt = gear; S.gear.textContent = gear; }
    }
    const hp = clamp((v.health ?? 1000) / 1000, 0, 1), hk = Math.round(hp * 100);
    if (hk !== S.hpk) { S.hpk = hk; S.vhpI.style.transform = `scaleX(${hp})`; S.vhp.classList.toggle('low', hp < 0.3); }
  }

  // ---------------------------------------------------------------- in the air
  // Instruments of planes and helicopters (v.air, see js/aircraft.js) and altimeter of the parachute and of a free fall.
  _updateFlight(rdt) {
    const G = this.G, P = G.player, E = this.el, v = P?.vehicle, A = v?.air || null;
    const chute = P?.motion?.kind === 'chute';
    const fall = !v && !chute && P && !P.grounded && !G.world?.space && P.position.y - (P.supportY || 0) > 9;
    const on = G.state.phase !== 'title' && (!!A && !P.passenger || chute || fall), mode = A ? 'air' : 'chute';
    if (on !== this._cache.fly || (on && mode !== this._cache.flyM)) {
      this._cache.fly = on; this._cache.flyM = mode;
      E.fly.classList.toggle('on', on); this._cache.flyIn = null; E.fly.classList.toggle('chute', mode === 'chute');
      if (!on) { this._warn(''); this.root.classList.remove('panel'); return; }
      this._flySize = 0;
    }
    if (!on) return;
    // in the cockpit the aircraft's own panel is live: the drawn instruments would only cover it
    const panel = !!A && (G.cameraRig?.airView | 0) === 2 && !this.touch;
    if (panel !== this._cache.flyIn) { this._cache.flyIn = panel; E.fly.classList.toggle('on', !panel); this.root.classList.toggle('panel', panel); }
    const cv = E.fly, w = cv.clientWidth, h = cv.clientHeight, dpr = Math.min(devicePixelRatio || 1, 2), size = w * dpr + h;
    if (size !== this._flySize) { this._flySize = size; cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
    const c = cv.getContext('2d');
    c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, w, h);
    const y = (v ? v.y ?? v.position.y : P.position.y) || 0, vel = v ? v.velocity : P.velocity;
    const f = this._fl || (this._fl = { y, vy: 0 });
    f.vy = damp(f.vy, clamp(vel?.y || 0, -60, 60), 8, rdt);
    if (A) {
      const o = { kmh: (A.kind === 'heli' ? Math.hypot(v.velocity?.x || 0, v.velocity?.z || 0) : A.airspeed || 0) * 3.6, alt: Math.max(0, y), agl: Math.max(0, A.agl || 0), vy: f.vy, pitch: A.pitch || 0, bank: A.bank || 0, heading: v.heading || 0,
        thr: clamp(A.throttle || 0, 0, 1), hp: clamp((v.health ?? 1000) / 1000, 0, 1), stall: A.kind === 'plane' ? (A.stall || 0) * 3.6 : 0, name: v.name || VEHICLE_NAMES[v.type] || 'Aeronave', kind: A.kind, tgt: null };
      const t = this._targetPos();
      if (t) { o.tgt = { brg: wrapAngle(Math.atan2(t.x - v.position.x, t.z - v.position.z) - o.heading), y: Number.isFinite(t.y) && t.y > 3 && t.y < 900 ? t.y : null, col: t.color || (t === this.waypoint ? ICON_COLORS.waypoint : C.gold) }; }
      (this.touch ? drawFlightSmall : drawFlight)(c, w, h, o);
      const air = !A.onGround, sink = f.vy < -2 && o.agl / -f.vy < 3.2;
      this._warn(A.zone === 'hard' ? 'Fin del espacio aéreo: das la vuelta' : A.stalled && air ? 'Pérdida: baja el morro' : air && sink && (f.vy < -9 || (A.gear < 0.5 && o.agl < 60)) ? 'Suelo: sube' : A.zone === 'warn' ? '~Límite de vuelo: da la vuelta' : '');
    } else {
      drawAltimeter(c, w, h, { alt: Math.max(0, y - (P.supportY || 0)), vy: f.vy, open: chute, small: this.touch });
      this._warn('');
    }
  }
  // '~' in front: a notice, not an alarm
  _warn(t) {
    if (t === this._cache.warn) return;
    this._cache.warn = t;
    this.el.warn.innerHTML = t ? `<b${t[0] === '~' ? ' class="soft"' : ''}>${esc(t.replace('~', ''))}</b>` : '';
    if (t && t[0] !== '~') { this.G.audio?.play?.('ui', { volume: 0.5, pitch: 0.7 }); this.G.input?.rumble?.(0.4, 200); }
  }

  // one-time tutorial hints: queued, shown only when no other help text is on screen
  // cond: optional validity check, the hint is dropped if it no longer applies when its turn comes
  _tutorial(key, text, ms = 4500, delay = 0, cond = null) {
    if (this._ctxShown[key]) return;
    this._ctxShown[key] = true;
    (this._tut || (this._tut = [])).push({ text, ms, at: this._now + delay, cond, key });
  }
  _updateContext(rdt) {
    const G = this.G, P = G.player;
    const tq = this._tut;
    if (tq && tq.length) {
      for (let i = tq.length - 1; i >= 0; i--) {
        let ok = true;
        try { ok = !tq[i].cond || !!tq[i].cond(); } catch (e) { ok = false; }
        if (!ok) tq.splice(i, 1);
      }
      // not during races / timed sections, where the player has no time to read
      // (basic movement / driving controls are always allowed)
      const busy = (this._timer.on || G.missions?.side?.kind === 'race') && !(tq[0].key === 'move' || tq[0].key === 'car');
      if (tq.length && !busy && G.state.phase === 'playing' && !(this._help.until > this._now) && !this._shop && this._now >= tq[0].at) {
        const t = tq.shift(); this.help(t.text, t.ms); this._help.ext = false;
      }
    }
    this._ctxT -= rdt;
    if (this._ctxT > 0 || !P || G.state.phase !== 'playing' || this._shop) return;
    this._ctxT = 0.25;
    if (P.vehicle) return;
    // near a vehicle (player.js may already show this; only fills in when nothing else is shown)
    const v = G.vehicles?.nearest?.(P.position, 3.5, (x) => !x.wrecked && x.driver !== 'player');
    if (v && !(this._help.until > this._now)) {
      this._ctxHelp(v.driver === 'ai' || v.driver === 'police' ? 'Pulsa F para sacar al conductor y robar el vehículo' : 'Pulsa F para entrar al vehículo', 1200);
      return;
    }
    // near a shop / place
    const pl = G.world?.places;
    if (pl && !(this._help.until > this._now)) {
      const near = (p, r) => p && Math.hypot(p.x - P.position.x, p.z - P.position.z) < r;
      if (near(pl.safehouse, 5) && !this._ctxShown.safe && !G.intro?.guide) { this._ctxShown.safe = true; this._ctxHelp('Este es tu {piso franco}: entra en el marcador para guardar la partida.', 4000); }
      else if (near(pl.sprayShop, 9) && (G.police?.wanted | 0) > 0 && this._ctxShown.sprayT !== (G.police.wanted | 0)) { this._ctxShown.sprayT = G.police.wanted | 0; this._ctxHelp('Escóndete con un coche en el túnel {La Espuma} hasta que se enfríe la búsqueda ($80).', 4000); }
    }
  }

  // ---------------------------------------------------------------- GPS route
  _targetPos() {
    const M = this.G.missions;
    const t = M?.target;
    if (this.waypoint) return this.waypoint;                       // what the player marks goes before the mission
    if (t && Number.isFinite(t.x) && Number.isFinite(t.z)) return t;
    return null;
  }
  _updateRoute(rdt) {
    const G = this.G, P = G.player, W = G.world, t = this._targetPos();
    if (!t || !P || !W?.nodes?.length) { this._route.length = 0; G.gps?.plan(null); return; }
    // waypoint reached
    if (t === this.waypoint && Math.hypot(t.x - P.position.x, t.z - P.position.z) < 14) { this.waypoint = null; this.notify('Has llegado a tu destino', 1800); this._route.length = 0; G.gps?.plan(null); return; }
    this._route = G.gps ? G.gps.plan(t, this._routeColor(t), rdt) : this._astar(P.position.x, P.position.z, t.x, t.z);
  }
  _routeColor(t) { return (t && t.color) || (t === this.waypoint ? '#ff5fc4' : C.gold); }
  _astar(sx, sz, tx, tz) {
    const W = this.G.world;
    if (!this._nodeMap) { this._nodeMap = new Map(); for (const n of W.nodes) this._nodeMap.set(n.id, n); }
    const nm = this._nodeMap;
    const nearest = (x, z) => { let b = null, bd = 1e18; for (const n of W.nodes) { const d = (n.x - x) ** 2 + (n.z - z) ** 2; if (d < bd) { bd = d; b = n; } } return b; };
    const a = nearest(sx, sz), b = nearest(tx, tz);
    if (!a || !b) return [];
    const direct = Math.hypot(tx - sx, tz - sz);
    if (a === b || direct < 40) return [sx, sz, tx, tz];
    const open = [a.id], g = new Map([[a.id, 0]]), f = new Map([[a.id, Math.hypot(a.x - b.x, a.z - b.z)]]), from = new Map(), closed = new Set();
    let guard = 0;
    while (open.length && guard++ < 4000) {
      let bi = 0; for (let i = 1; i < open.length; i++) if (f.get(open[i]) < f.get(open[bi])) bi = i;
      const cur = open[bi];
      if (cur === b.id) break;
      open.splice(bi, 1); closed.add(cur);
      const cn = nm.get(cur);
      for (const lid of cn?.links || []) {
        if (closed.has(lid)) continue;
        const ln = nm.get(lid); if (!ln) continue;
        const ng = g.get(cur) + Math.hypot(ln.x - cn.x, ln.z - cn.z);
        if (!g.has(lid) || ng < g.get(lid)) {
          g.set(lid, ng); f.set(lid, ng + Math.hypot(ln.x - b.x, ln.z - b.z)); from.set(lid, cur);
          if (!open.includes(lid)) open.push(lid);
        }
      }
    }
    if (!from.has(b.id)) return [sx, sz, tx, tz];
    const path = [];
    for (let id = b.id; id !== undefined; id = from.get(id)) { const n = nm.get(id); path.push(n.z, n.x); if (id === a.id) break; }
    path.reverse(); // now x,z pairs from a to b
    // snap start/end: drop first node if it's behind us relative to the second
    const out = [sx, sz];
    for (let i = 0; i < path.length; i += 2) out.push(path[i], path[i + 1]);
    out.push(tx, tz);
    return out;
  }

  // dark casing, wide colour, white dashes that run towards the destination
  _strokeRoute(ctx, col, u) {
    ctx.strokeStyle = 'rgba(8,4,18,.8)'; ctx.lineWidth = 9 * u; ctx.stroke(); ctx.strokeStyle = col; ctx.lineWidth = 6 * u; ctx.stroke();
    ctx.setLineDash([5 * u, 11 * u]); ctx.lineDashOffset = -(performance.now() * 0.02 * u) % (16 * u); ctx.strokeStyle = 'rgba(255,255,255,.95)'; ctx.lineWidth = 2.2 * u; ctx.stroke(); ctx.setLineDash([]);
  }
  // next bend and distance left, over the radar
  _drawTurn() {
    const g = this.G.gps, el = this.el.gps || (this.el.gps = this.root.querySelector('#sr-gps')); if (!el || !g) return; const on = g.route.length >= 4 && !this.G.world.space && this.G.state.phase === 'playing'; el.classList.toggle('on', on); if (!on) return;
    const t = g.turn, m = (d) => (d >= 950 ? (d / 1000).toFixed(1).replace('.', ',') + ' km' : Math.max(10, Math.round(d / 10) * 10) + ' m'), a = t ? { left: '↰', right: '↱', back: '⮌' }[t.dir] : '↑', k = a + (t ? m(t.d) : 'Sigue recto') + m(g.dist) + g.color;
    if (k !== this._cache.gps) { this._cache.gps = k; el.innerHTML = `<b>${a}</b><span>${t ? m(t.d) : 'Sigue recto'}<small>Destino a ${m(g.dist)}</small></span>`; el.style.setProperty('--gc', g.color); }
  }
  // ---------------------------------------------------------------- radar
  _updateRadar(rdt) {
    const G = this.G, P = G.player, ctx = this.radarCtx, cv = this.el.radarCanvas;
    if (!ctx || !P) return;
    if (!this.base) this._buildRadarBase();
    this._updateRoute(rdt); this._drawTurn();
    const W = cv.width, H = cv.height, R = W / 2;
    const px = P.position.x, pz = P.position.z;
    const yaw = G.cameraRig?.yaw ?? P.heading ?? 0;
    const v = P.vehicle;
    const spd = v ? Math.abs(v.speed || 0) : 0;
    const space = G.world?.space || null;
    if (space) { this._drawRoom(ctx, W, space); return; }
    const air = v?.air || (P.motion?.kind === 'chute' ? { agl: P.position.y } : null);
    const wantRange = (v ? 130 : 95) + (air ? clamp((P.position.y || 0) * 1.1 + spd * 2.4, 0, 430) : clamp(spd * 3.2, 0, 150));
    this._radarZoom = damp(this._radarZoom, wantRange, 2, rdt);
    const range = this._radarZoom;           // metres from centre to edge
    const s = R / range;                     // px per metre
    const th = yaw - Math.PI;
    const cos = Math.cos(th), sin = Math.sin(th);
    const toScreen = (x, z, out) => {
      const dx = (x - px) * s, dz = (z - pz) * s;
      out.x = R + dx * cos - dz * sin; out.y = R + dx * sin + dz * cos;
      return out;
    };
    const tmp = this._tmpPt || (this._tmpPt = { x: 0, y: 0 });
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.save();
    ctx.beginPath(); ctx.arc(R, R, R, 0, TAU); ctx.clip();
    ctx.fillStyle = '#22382f'; ctx.fillRect(0, 0, W, H);   // hills all around, open sea to the east
    // static map
    if (this.base) {
      const K = this.baseK, ox = G.world.rasterOX, oz = G.world.rasterOZ;
      ctx.save();
      ctx.translate(R, R); ctx.rotate(th); ctx.scale(s / K, s / K);
      ctx.translate(-(px + ox) * K, -(pz + oz) * K);
      if (px + range > 470) { ctx.fillStyle = '#18547a'; ctx.fillRect((470 + ox) * K, (pz + oz - range * 1.6) * K, 3000 * K, range * 3.2 * K); } // (the key and its bridge come with the picture)
      // only the visible source window
      const span = range * 1.45 * K;
      const sx0 = clamp((px + ox) * K - span, 0, this.base.width), sy0 = clamp((pz + oz) * K - span, 0, this.base.height);
      const sx1 = clamp((px + ox) * K + span, 0, this.base.width), sy1 = clamp((pz + oz) * K + span, 0, this.base.height);
      if (sx1 > sx0 && sy1 > sy0) ctx.drawImage(this.base, sx0, sy0, sx1 - sx0, sy1 - sy0, sx0, sy0, sx1 - sx0, sy1 - sy0);
      ctx.restore();
    }
    // night tint
    const night = G.world?.nightFactor ?? 0;
    if (night > 0.05) { ctx.fillStyle = `rgba(10,6,30,${(night * 0.28).toFixed(3)})`; ctx.fillRect(0, 0, W, H); }
    const ui = W / 200; // ui scale (radar drawn for ~200 css px)
    // police search area
    const PO = G.police;
    const wanted = PO?.wanted | 0;
    if (wanted > 0) {
      const sa = PO.searchArea || PO.search || (PO.searchCenter ? { x: PO.searchCenter.x, z: PO.searchCenter.z, r: PO.searchRadius } : null) || (PO.lastKnown ? { x: PO.lastKnown.x, z: PO.lastKnown.z, r: PO.searchRadius } : null);
      if (sa && Number.isFinite(sa.x)) {
        const rr = (sa.r || sa.radius || 120) * s;
        toScreen(sa.x, sa.z, tmp);
        const flash = (this._t * 2) % 1 < 0.5;
        ctx.beginPath(); ctx.arc(tmp.x, tmp.y, rr, 0, TAU);
        ctx.fillStyle = flash ? 'rgba(255,40,72,0.16)' : 'rgba(47,107,255,0.16)'; ctx.fill();
        ctx.lineWidth = 2 * ui; ctx.setLineDash([6 * ui, 4 * ui]); ctx.strokeStyle = flash ? 'rgba(255,60,90,0.75)' : 'rgba(80,130,255,0.75)'; ctx.stroke(); ctx.setLineDash([]);
      } else {
        // generic red/blue edge pulse when wanted but no search info
        const a = 0.25 + 0.2 * Math.sin(this._t * 8);
        ctx.lineWidth = 10 * ui; ctx.strokeStyle = ((this._t * 2) % 1 < 0.5) ? `rgba(255,40,72,${a})` : `rgba(47,107,255,${a})`;
        ctx.beginPath(); ctx.arc(R, R, R - 5 * ui, 0, TAU); ctx.stroke();
      }
    }
    // GPS route
    const route = this._route;
    const tgt = this._targetPos();
    const tcol = this._routeColor(tgt);
    if (route.length >= 4) {
      ctx.beginPath();
      for (let i = 0; i < route.length; i += 2) { toScreen(route[i], route[i + 1], tmp); if (i) ctx.lineTo(tmp.x, tmp.y); else ctx.moveTo(tmp.x, tmp.y); }
      ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      this._strokeRoute(ctx, tcol, ui);
    }
    // places + activity markers. Only the story 'M' marker and the safehouse stay pinned to the rim when out of
    // range; everything else is drawn only inside the radar. Activity markers for icon places ($ P H) use the
    // place glyph (one icon per place, matching the map legend).
    const places = G.world?.places || {};
    const markers = G.missions?.markers || [];
    const drawn = this._radarDrawn || (this._radarDrawn = []);
    drawn.length = 0;
    const markerKinds = new Set();
    for (const mk of markers) if (mk && MARKER_PLACE[mk.icon]) markerKinds.add(MARKER_PLACE[mk.icon]);
    const pin = (x, z, rim, draw) => {
      toScreen(x, z, tmp);
      const dx = tmp.x - R, dy = tmp.y - R, d = Math.hypot(dx, dy);
      if (d > R - 11 * ui) {
        if (!rim) return;
        const k = (R - 12 * ui) / d; tmp.x = R + dx * k; tmp.y = R + dy * k;
        draw(tmp.x, tmp.y, 13 * ui);
      } else draw(tmp.x, tmp.y, 17 * ui);
      drawn.push(tmp.x, tmp.y);
    };
    for (const key in PLACE_ICONS) {
      const p = places[key], kind = PLACE_ICONS[key].kind;
      if (!p || (!p.x && !p.z) || markerKinds.has(kind)) continue;
      pin(p.x, p.z, kind === 'safehouse', (x, y, sz) => drawBadge(ctx, kind, x, y, sz));
    }
    // story marker last so it sits on top
    const sorted = markers.length > 1 ? [...markers].sort((a, b) => (a?.icon === 'M') - (b?.icon === 'M')) : markers;
    for (const mk of sorted) {
      if (!mk || !Number.isFinite(mk.x)) continue;
      const kind = markerGlyph(mk);
      const rim = mk.icon === 'M' || kind === 'safehouse';
      if (kind) pin(mk.x, mk.z, rim, (x, y, sz) => drawBadge(ctx, kind, x, y, sz, mk.color || ICON_COLORS[kind]));
      else pin(mk.x, mk.z, rim, (x, y, sz) => drawLetterBadge(ctx, mk.icon || 'M', x, y, sz * (mk.icon === 'M' ? 1.12 : 1), mk.color || C.gold));
    }
    // other aircraft, and the pads while flying a helicopter
    const planes = G.aircraft?.list;
    if (planes?.length) for (const a of planes) {
      if (!a || a === v || a.exploded || a.wrecked) continue;
      toScreen(a.position.x, a.position.z, tmp);
      if ((tmp.x - R) ** 2 + (tmp.y - R) ** 2 > (R - 8 * ui) ** 2) continue;
      ctx.save(); ctx.translate(tmp.x, tmp.y); ctx.rotate(yaw - (a.heading || 0)); airPath(ctx, 0.75 * ui, a); ctx.fillStyle = a.driver ? '#fff0d6' : '#fff0d699'; ctx.fill(); ctx.restore();
    }
    if (v?.air?.kind === 'heli') for (const h of G.world.helipads || []) {
      toScreen(h.x, h.z, tmp);
      if ((tmp.x - R) ** 2 + (tmp.y - R) ** 2 < (R - 10 * ui) ** 2) drawLetterBadge(ctx, 'H', tmp.x, tmp.y, 13 * ui, '#fff0d6');
    }
    // hostile peds (optional flags from npcs)
    const npcs = G.npcs?.list;
    if (npcs && npcs.length) {
      ctx.fillStyle = '#ff3b4e';
      for (let i = 0; i < npcs.length; i++) {
        const n = npcs[i];
        if (!n || !n.alive || !(n.hostile || n.state === 'attack' || n.state === 'fight') || n.kind === 'cop') continue;
        const pos = n.position; if (!pos) continue;
        toScreen(pos.x, pos.z, tmp);
        if ((tmp.x - R) ** 2 + (tmp.y - R) ** 2 > R * R) continue;
        ctx.beginPath(); ctx.arc(tmp.x, tmp.y, 3.5 * ui, 0, TAU); ctx.fill();
      }
    }
    // police units
    const units = PO?.units;
    if (units && units.length) {
      const ph = (this._t * 5) | 0;
      for (let i = 0; i < units.length; i++) {
        const u = units[i];
        const pos = u?.position || u?.object?.position || u?.vehicle?.position || u;
        if (!pos || !Number.isFinite(pos.x)) continue;
        toScreen(pos.x, pos.z, tmp);
        const dx = tmp.x - R, dy = tmp.y - R, d = Math.hypot(dx, dy);
        let r = (u.vehicle || u.isPolice || u.type === 'car' ? 5 : 3.5) * ui;
        if (d > R - 6 * ui) { if (!wanted) continue; const k = (R - 6 * ui) / d; tmp.x = R + dx * k; tmp.y = R + dy * k; r *= 0.8; }
        ctx.beginPath(); ctx.arc(tmp.x, tmp.y, r + 1.5 * ui, 0, TAU); ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.fill();
        ctx.beginPath(); ctx.arc(tmp.x, tmp.y, r, 0, TAU); ctx.fillStyle = ((ph + i) & 1) ? '#ff2848' : '#2f6bff'; ctx.fill();
      }
    }
    // objective / waypoint blip + edge arrow (hidden when it is right on top of the player or of a drawn marker)
    if (tgt) {
      toScreen(tgt.x, tgt.z, tmp);
      const dx = tmp.x - R, dy = tmp.y - R, d = Math.hypot(dx, dy);
      let onMarker = Math.hypot(tgt.x - px, tgt.z - pz) < 12;
      // target is a rim-pinned marker (story M / safehouse): the badge already points the way
      const pinned = markers.some((mk) => mk && (mk.icon === 'M' || MARKER_PLACE[mk.icon] === 'safehouse') && Math.hypot(mk.x - tgt.x, mk.z - tgt.z) < 6);
      if (pinned) onMarker = true;
      for (let i = 0; i < drawn.length && !onMarker; i += 2) if (Math.hypot(drawn[i] - tmp.x, drawn[i + 1] - tmp.y) < 7 * ui) onMarker = true;
      if (pinned || (onMarker && d < R - 12 * ui)) { /* marker already shows it */ }
      else if (d < R - 12 * ui) {
        ctx.save(); ctx.translate(tmp.x, tmp.y); targetBlip(ctx, 18 * ui, tcol, this._t); ctx.restore();
      } else {
        const ang = Math.atan2(dy, dx), er = R - 11 * ui;
        ctx.save(); ctx.translate(R + Math.cos(ang) * er, R + Math.sin(ang) * er); ctx.rotate(ang + Math.PI / 2);
        const bob = Math.sin(this._t * 6) * 1.5 * ui;
        ctx.beginPath(); ctx.moveTo(0, -9 * ui + bob); ctx.lineTo(8 * ui, 6 * ui + bob); ctx.lineTo(0, 2 * ui + bob); ctx.lineTo(-8 * ui, 6 * ui + bob); ctx.closePath();
        ctx.fillStyle = tcol; ctx.fill(); ctx.lineWidth = 2 * ui; ctx.strokeStyle = '#1a0c22'; ctx.stroke();
        ctx.restore();
      }
    }
    // player arrow
    ctx.save(); ctx.translate(R, R); ctx.rotate(yaw - (v ? (v.heading ?? P.heading) : P.heading ?? 0));
    if (v?.air) { airPath(ctx, 1.5 * ui, v); ctx.lineWidth = 3 * ui; ctx.strokeStyle = '#1a0c22'; ctx.stroke(); ctx.fillStyle = '#fff'; ctx.fill(); }
    else playerArrow(ctx, 20 * ui);
    ctx.restore();
    ctx.restore();
    // north marker on the rim
    // direction of -Z on screen: toScreen dir (0,-1) => (sin, -cos)
    const nx = R + sin * (R - 11 * ui), ny = R - cos * (R - 11 * ui);
    ctx.beginPath(); ctx.arc(nx, ny, 8.5 * ui, 0, TAU); ctx.fillStyle = '#1a0c22'; ctx.fill(); ctx.lineWidth = 1.5 * ui; ctx.strokeStyle = '#ffffffaa'; ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.font = `700 ${Math.round(11 * ui)}px "Barlow Condensed", Arial`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('N', nx, ny + 0.5 * ui);
  }

  // ---------------------------------------------------------------- radar indoors: plan of the room
  // space = world.space: bounds, plan (walls) and door in world x, z; the room turns with the camera like the city does
  _drawRoom(ctx, W, space) {
    const G = this.G, P = G.player, R = W / 2, ui = W / 200, b = space.bounds || [P.position.x - 5, P.position.x + 5, P.position.z - 5, P.position.z + 5];
    // small rooms fit whole; in big ones the plan follows Telmo
    const half = Math.hypot(b[1] - b[0], b[3] - b[2]) / 2, range = clamp(half * 1.12, 6, 17), whole = half * 1.12 <= 17;
    const cx = whole ? (b[0] + b[1]) / 2 : P.position.x, cz = whole ? (b[2] + b[3]) / 2 : P.position.z;
    const yaw = G.cameraRig?.yaw ?? P.heading ?? 0, th = yaw - Math.PI, s = (R - 8 * ui) / range, cos = Math.cos(th), sin = Math.sin(th);
    const at = (x, z) => { const dx = (x - cx) * s, dz = (z - cz) * s; return [R + dx * cos - dz * sin, R + dx * sin + dz * cos]; };
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, W, W);
    ctx.save();
    ctx.beginPath(); ctx.arc(R, R, R, 0, TAU); ctx.clip();
    ctx.fillStyle = '#160819'; ctx.fillRect(0, 0, W, W);
    ctx.save();
    ctx.translate(R, R); ctx.rotate(th); ctx.scale(s, s); ctx.translate(-cx, -cz);
    ctx.fillStyle = '#5a2b46'; ctx.fillRect(b[0], b[2], b[1] - b[0], b[3] - b[2]);
    ctx.beginPath(); // floor boards every metre: scale and turning are easy to read
    for (let x = Math.ceil(b[0]); x < b[1]; x++) { ctx.moveTo(x, b[2]); ctx.lineTo(x, b[3]); }
    ctx.strokeStyle = 'rgba(28,10,32,.35)'; ctx.lineWidth = 0.05; ctx.stroke();
    ctx.fillStyle = '#d9b79a';
    for (const p of space.plan || []) ctx.fillRect(p[0], p[2], Math.max(0.12, p[1] - p[0]), Math.max(0.12, p[3] - p[2]));
    ctx.strokeStyle = '#fff0d6'; ctx.lineWidth = 3 * ui / s; ctx.strokeRect(b[0], b[2], b[1] - b[0], b[3] - b[2]);
    ctx.restore();
    // ways out: a gap in the wall, and the door on it
    const I = G.interiors;
    for (const d of I?.room?.doors || []) {
      const q = d.at && I._insidePos ? I._insidePos(d) : d, [x, y] = at(q.x, q.z);
      drawBadge(ctx, 'door', x, y, 17 * ui, C.sun);
    }
    for (const t of G.missions?.triggers || []) {
      if (t.space !== space.id || t.hidden || t.visibleNow === false) continue;
      const [x, y] = at(t.x, t.z), k = markerGlyph(t);
      if (k) drawBadge(ctx, k, x, y, 17 * ui, t.color); else drawLetterBadge(ctx, t.icon || 'M', x, y, 18 * ui, t.color || C.gold);
    }
    const py = P.position.y || 0;
    for (const n of G.npcs?.list || []) {
      if (!n?.alive || !n.position || Math.abs((n.position.y || 0) - py) > 6) continue;
      const [x, y] = at(n.position.x, n.position.z);
      if ((x - R) ** 2 + (y - R) ** 2 > R * R) continue;
      ctx.beginPath(); ctx.arc(x, y, 3.4 * ui, 0, TAU);
      ctx.fillStyle = n.kind === 'cop' ? '#4f86ff' : n.hostile || n.state === 'attack' || n.state === 'fight' ? '#ff3b4e' : '#fff0d6'; ctx.fill();
    }
    const tg = G.missions?.target;
    if (tg && (tg.space === space.id || (Number.isFinite(tg.y) && Math.abs(tg.y - py) < 6))) { const [x, y] = at(tg.x, tg.z); ctx.save(); ctx.translate(x, y); targetBlip(ctx, 18 * ui, tg.color || C.gold, this._t); ctx.restore(); }
    const [x, y] = at(P.position.x, P.position.z);
    ctx.translate(x, y); ctx.rotate(yaw - (P.heading || 0)); playerArrow(ctx, 20 * ui);
    ctx.restore();
  }
  // "Planta baja", "Azotea"...: label of the lift stop of this room, empty in buildings without a lift
  _floorLabel(sp) {
    const f = this.G.interiors?.room?.door?.floors;
    if (!f?.length) return '';
    return sp.floor == null ? 'Planta baja' : f.find((q) => q.id === sp.floor)?.label || '';
  }

  // ---------------------------------------------------------------- full map
  _setupMapInput() {
    const el = this.el.map, M = this._map;
    let drag = null, pinch = null, press = null;
    const ptrs = new Map();   // active pointers (touch: two fingers pinch-zoom)
    this.el.mapLegend.addEventListener('click', (e) => {
      if (e.target.closest('.hd')) this._toggleLegend();
      else if (e.target.closest('.coll')) this._toggleCollectibles();
    });
    el.querySelector('.top .sr-x')?.addEventListener('click', (e) => { e.stopPropagation(); if (this.G.state.phase === 'map') { this._uiSound('back'); this.G.setPhase?.('playing'); } });
    for (const b of el.querySelectorAll('.zbtns [data-z]')) {
      b.addEventListener('pointerdown', (e) => e.stopPropagation());
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        const z = b.dataset.z;
        if (z === 'me') this._mapCenter();
        else this._mapZoomAt(z === 'in' ? 1.4 : 1 / 1.4, M.L?.cx ?? innerWidth / 2, M.L?.cy ?? innerHeight / 2);
        this._uiSound('tick');
      });
    }
    const toggleWaypoint = this._toggleWaypoint = (cx, cy) => {
      const w = this._mapToWorld(cx, cy);
      if (this.waypoint && Math.hypot(this.waypoint.x - w.x, this.waypoint.z - w.z) < 12 / M.zoom + 6) this.setWaypoint(null);
      else this.setWaypoint(w);
    };
    const cancelPress = () => { if (press) { clearTimeout(press.timer); press = null; } };
    el.addEventListener('pointerdown', (e) => {
      if (e.target.closest('.legend, button')) return;
      if (e.button === 2) { toggleWaypoint(e.clientX, e.clientY); return; }
      ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
      el.setPointerCapture?.(e.pointerId);
      if (ptrs.size >= 2) {
        // second finger: pinch-zoom around the midpoint, no drag / long-press
        cancelPress(); drag = null;
        const [a, b] = [...ptrs.values()];
        pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, zoom: M.zoom };
        return;
      }
      drag = { x: e.clientX, y: e.clientY, cx: M.cx, cz: M.cz };
      el.classList.add('drag');
      // touch / pen: hold still for half a second to mark (or clear) the destination
      if (e.pointerType !== 'mouse') {
        const x = e.clientX, y = e.clientY;
        press = { x, y, timer: setTimeout(() => { press = null; drag = null; el.classList.remove('drag'); toggleWaypoint(x, y); try { navigator.vibrate?.(30); } catch (er) { /* ignore */ } }, 550) };
      }
    });
    el.addEventListener('pointermove', (e) => {
      const p = ptrs.get(e.pointerId);
      if (p) { p.x = e.clientX; p.y = e.clientY; }
      if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 10) cancelPress();
      if (pinch && ptrs.size >= 2) {
        const [a, b] = [...ptrs.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y) || 1;
        this._mapZoomAt((pinch.zoom * d / pinch.d) / M.zoom, (a.x + b.x) / 2, (a.y + b.y) / 2);
        return;
      }
      const w = this._mapToWorld(e.clientX, e.clientY);
      M.cursor = w;
      if (drag) { M.cx = drag.cx - (e.clientX - drag.x) / M.zoom; M.cz = drag.cz - (e.clientY - drag.y) / M.zoom; this._clampMap(); M.dirty = true; }
      const z = this.G.world?.districtName?.(w.x, w.z);
      const st = this.G.world?.streetName?.(w.x, w.z);
      const txt = z ? (st ? `${z} · ${st}` : z) : '';
      if (txt !== this._cache.mapCur) { this._cache.mapCur = txt; this.el.mapCursor.textContent = txt; }
    });
    const end = (e) => {
      ptrs.delete(e.pointerId); cancelPress();
      if (ptrs.size < 2) pinch = null;
      if (ptrs.size === 1) { const [q] = [...ptrs.values()]; drag = { x: q.x, y: q.y, cx: M.cx, cz: M.cz }; return; }
      drag = null; el.classList.remove('drag');
    };
    el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
    el.addEventListener('wheel', (e) => {
      e.preventDefault();
      this._mapZoomAt(e.deltaY < 0 ? 1.18 : 1 / 1.18, e.clientX, e.clientY);
    }, { passive: false });
    el.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  // zoom the full map by factor k keeping the world point under screen point (cx, cy) fixed
  _mapZoomAt(k, cx, cy) {
    const M = this._map;
    const before = this._mapToWorld(cx, cy);
    M.zoom = clamp(M.zoom * k, this._mapMinZoom(), 5);
    const after = this._mapToWorld(cx, cy);
    M.cx += before.x - after.x; M.cz += before.z - after.z;
    this._clampMap(); M.dirty = true;
  }
  _toggleCollectibles() {
    const M = this._map;
    M.coll = !M.coll; M.dirty = true;
    this._renderLegend();
    this._uiSound('tick');
  }
  _renderLegend() {
    const M = this._map, MI = this.G.missions;
    const row = (k, l) => `<div class="r"><img alt="" src="${(this._legendIcons || (this._legendIcons = {}))[k] || (this._legendIcons[k] = iconDataURL(k, 22))}"><span>${esc(l)}</span></div>`;
    const leg = [['player', 'Tú'], ['target', 'Objetivo'], ['mission', 'Misión de la historia'], ['extra', 'Encargo especial'], ['waypoint', 'Destino marcado'], ['safehouse', 'Piso franco'],
      ['gun', 'Armería Plomo'], ['spray', 'Túnel La Espuma'], ['race', 'Carrera del Malecón'], ['delivery', 'Repartos Pollo Sin Frenos'],
      ['plane', 'Aeropuerto'], ['heli', 'Helipuerto'], ['club', 'La Medusa Eléctrica'], ['hospital', 'Hospital'], ['police', 'Comisaría'], ['garage', 'Taller'], ['policeUnit', 'Policía'], ['route', 'Ruta GPS']];
    let html = `<h4 class="hd"><span>LEYENDA</span>${DEV === 'kb' ? '<kbd>L</kbd>' : '<b>▾</b>'}</h4><div class="rows">` + leg.map(([k, l]) => row(k, l)).join('');
    if (M.coll && MI) {
      const sh = MI.shells || [], nf = sh.filter((x) => x?.found).length;
      const jd = MI.jumpsDone?.size ?? 0, jt = MI.jumps?.length ?? 0;
      html += '<div class="sep"></div><h4>COLECCIONABLES</h4>' + row('jump', `Salto único (${jd}/${jt})`) + row('jumpDone', 'Salto completado') +
        row('shellOpen', `Concha encontrada (${nf}/${sh.length})`) + (nf >= 10 ? row('shell', 'Concha por encontrar') : `<div class="tg">Encuentra 10 conchas para revelar el resto</div>`);
    }
    html += `<div class="tg coll">${DEV === 'kb' ? '<kbd>Tab</kbd> ' : DEV === 'pad' ? kbd('X') + ' ' : ''}${M.coll ? 'Ocultar' : 'Mostrar'} coleccionables</div></div>`;
    this.el.mapLegend.innerHTML = html;
    this._applyLegendState();
  }
  // legend: a sidebar on the right on wide screens (the map is fitted to the area left of it), collapsed to a small tab
  // on phones or when the player hides it (L / click on its header)
  _legendOpen() { const M = this._map; return M.legendOpen ?? (innerWidth >= 760 && !this.touch); }
  _applyLegendState() {
    const open = this._legendOpen();
    this.el.map.classList.toggle('leg-closed', !open);
    this.el.map.classList.toggle('leg-overlay', open && innerWidth < 760);
  }
  _toggleLegend() {
    const M = this._map, wasFit = M.fitZoom && Math.abs(M.zoom - M.fitZoom) < 1e-3;
    M.legendOpen = !this._legendOpen();
    this._applyLegendState();
    if (wasFit) this._mapFit(); else M.dirty = true;
    this._uiSound('tick');
  }
  // safe area of the map in CSS px: below the title band, above the help band, left of an open legend sidebar
  _mapLayout() {
    const E = this.el, M = this._map, W = innerWidth, H = innerHeight;
    const t = Math.round(E.mapTop.getBoundingClientRect().bottom) || 0;
    const hb = E.mapHelp.getBoundingClientRect();
    const b = hb.height ? Math.round(hb.top) : H;
    const mt = t + 'px', mb = (H - b) + 'px';
    if (this._cache.mapMt !== mt || this._cache.mapMb !== mb) { this._cache.mapMt = mt; this._cache.mapMb = mb; E.map.style.setProperty('--mt', mt); E.map.style.setProperty('--mb', mb); }
    let r = W;
    if (this._legendOpen() && W >= 760) { const lr = E.mapLegend.getBoundingClientRect(); if (lr.width) r = Math.round(lr.left); }
    const L = { l: 0, t, r, b: Math.max(t + 40, b) };
    L.cx = (L.l + L.r) / 2; L.cy = (L.t + L.b) / 2;
    M.L = L;
    return L;
  }
  // fit the whole city (x -600..530 incl. the beach, full z extent) into the safe area, centred
  _mapFit() {
    const M = this._map, L = this._mapLayout(), pad = 14, b = this.G.world.bounds, x1 = Math.min(b.x1, 530);
    M.zoom = Math.max(0.05, Math.min((L.r - L.l - 2 * pad) / (x1 - b.x0), (L.b - L.t - 2 * pad) / (b.z1 - b.z0)));
    M.fitZoom = M.zoom; M.cx = (b.x0 + x1) / 2; M.cz = (b.z0 + b.z1) / 2; M.dirty = true;
  }
  // small screens: the fitted city would be a thin strip in the sea, so the map opens around the player instead
  _mapNear() {
    const M = this._map, P = this.G.player?.position; if (!P || M.fitZoom > 0.42) return;
    const L = M.L, b = this.G.world.bounds, x1 = Math.min(b.x1, 530); M.zoom = Math.max(M.fitZoom, clamp((L.r - L.l) / (x1 - b.x0), 0.55, 0.8)); const hw = (L.r - L.l) / 2 / M.zoom, hh = (L.b - L.t) / 2 / M.zoom;
    M.cx = hw * 2 > x1 - b.x0 ? (b.x0 + x1) / 2 : clamp(P.x, b.x0 + hw, x1 - hw); M.cz = hh * 2 > b.z1 - b.z0 ? (b.z0 + b.z1) / 2 : clamp(P.z, b.z0 + hh, b.z1 - hh); M.dirty = true;
  }
  _mapMinZoom() { return Math.min(this._map.fitZoom || 1, Math.min(innerWidth, innerHeight) / (this.G.world.bounds.z1 - this.G.world.bounds.z0 + 100)) * 0.9; }
  _mapToWorld(cx, cy) {
    const M = this._map, L = M.L || { cx: innerWidth / 2, cy: innerHeight / 2 };
    return { x: M.cx + (cx - L.cx) / M.zoom, z: M.cz + (cy - L.cy) / M.zoom };
  }
  _clampMap() { const M = this._map, b = this.G.world.bounds; M.cx = clamp(M.cx, b.x0, b.x1); M.cz = clamp(M.cz, b.z0, b.z1); }
  _mapCenter() {
    const P = this.G.player?.position, M = this._map;
    if (P) { M.cx = P.x; M.cz = P.z; }
    M.zoom = clamp(Math.max(M.zoom, 1.2), this._mapMinZoom(), 5);
    this._clampMap(); M.dirty = true;
  }
  // district name anchors (sampled once from world.districtName; the sample nearest each district's centroid, on land)
  _districtLabels() {
    if (this._distLbl) return this._distLbl;
    const W = this.G.world;
    if (!W?.districtName || !W.roads?.length) return [];
    const acc = new Map(), b = W.bounds;
    for (let z = b.z0 + 10; z <= b.z1 - 10; z += 20) for (let x = b.x0 + 10; x <= b.x1 - 10; x += 20) {
      if (W._rast?.(x, z) === 4) continue;
      const n = W.districtName(x, z);
      if (!n || n === 'Puerto Palmera') continue;
      let a = acc.get(n); if (!a) acc.set(n, a = { x: 0, z: 0, n: 0, pts: [] });
      a.x += x; a.z += z; a.n++; a.pts.push(x, z);
    }
    const out = [];
    for (const [name, a] of acc) {
      if (a.n < 6) continue;
      const mx = a.x / a.n, mz = a.z / a.n;
      let bx = mx, bz = mz, bd = Infinity;
      for (let i = 0; i < a.pts.length; i += 2) { const d = (a.pts[i] - mx) ** 2 + (a.pts[i + 1] - mz) ** 2; if (d < bd) { bd = d; bx = a.pts[i]; bz = a.pts[i + 1]; } }
      out.push({ name, x: bx, z: bz });
    }
    return (this._distLbl = out);
  }
  _updateMap(rdt) {
    const G = this.G, M = this._map, inp = G.input;
    if (inp) {
      const sp = 500 / M.zoom * rdt;
      let mx = 0, mz = 0;
      if (inp.down('KeyW') || inp.down('ArrowUp')) mz -= sp;
      if (inp.down('KeyS') || inp.down('ArrowDown')) mz += sp;
      if (inp.down('KeyA') || inp.down('ArrowLeft')) mx -= sp;
      if (inp.down('KeyD') || inp.down('ArrowRight')) mx += sp;
      if (inp.down('KeyQ') || inp.down('Minus') || inp.down('NumpadSubtract')) { M.zoom = clamp(M.zoom * (1 - rdt * 1.5), this._mapMinZoom(), 5); M.dirty = true; }
      if (inp.down('KeyE') || inp.down('Equal') || inp.down('NumpadAdd')) { M.zoom = clamp(M.zoom * (1 + rdt * 1.5), this._mapMinZoom(), 5); M.dirty = true; }
      if (inp.padRaw) {
        const ax = (i) => { const q = inp.padRaw.axes?.[i] || 0; return Math.abs(q) < 0.18 ? 0 : q; }, bt = (i) => inp.padRaw.buttons?.[i]?.value || 0;
        mx += (ax(0) + ax(2)) * sp; mz += (ax(1) + ax(3)) * sp;
        const zz = bt(7) - bt(6);
        if (Math.abs(zz) > 0.1) { M.zoom = clamp(M.zoom * (1 + zz * rdt * 1.5), this._mapMinZoom(), 5); this._clampMap(); M.dirty = true; }
      }
      if (mx || mz) { M.cx += mx; M.cz += mz; this._clampMap(); M.dirty = true; }
    }
    this._updateRoute(rdt);
    M.t -= rdt;
    if (!M.dirty && M.t > 0) return;
    M.dirty = false; M.t = 0.1; // ~10 fps for blinking blips
    this._drawMap();
  }
  _drawMap() {
    const G = this.G, M = this._map, ctx = this.mapCtx, cv = this.el.mapCanvas;
    if (!ctx) return;
    if (!this.base) this._buildRadarBase();
    const dpr = cv.width / innerWidth;
    const W = cv.width, H = cv.height;
    const L = this._mapLayout();
    // safe area (device px): labels are kept inside it, HUD bands/legend cover the rest
    const SL = L.l * dpr, ST = L.t * dpr, SR = L.r * dpr, SB = L.b * dpr;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#0d0a18'; ctx.fillRect(0, 0, W, H);
    const z = M.zoom * dpr;
    const ox = L.cx * dpr - M.cx * z, oy = L.cy * dpr - M.cz * z;
    const X = (x) => ox + x * z, Y = (zz) => oy + zz * z;
    const wb = G.world.bounds;
    // ocean beyond the map edge to the east
    ctx.fillStyle = '#18547a'; ctx.fillRect(X(470), 0, W, H);
    if (this.base) {
      const K = this.baseK;
      ctx.imageSmoothingEnabled = z < K * 1.2;
      ctx.drawImage(this.base, X(wb.x0), Y(wb.z0), (wb.x1 - wb.x0) * z, (wb.z1 - wb.z0) * z);
      ctx.imageSmoothingEnabled = true;
    }
    // subtle grid
    ctx.strokeStyle = 'rgba(255,255,255,0.04)'; ctx.lineWidth = 1;
    ctx.beginPath();
    for (let g = wb.x0; g <= wb.x1; g += 100) { ctx.moveTo(X(g), Y(wb.z0)); ctx.lineTo(X(g), Y(wb.z1)); }
    for (let g = wb.z0; g <= wb.z1; g += 100) { ctx.moveTo(X(wb.x0), Y(g)); ctx.lineTo(X(wb.x1), Y(g)); }
    ctx.stroke();
    const u = dpr;
    // ---- label collision: icons are registered as obstacles, labels are placed by priority (first free candidate)
    const obs = [], labels = [];
    const icon = (x, y, r) => obs.push({ x0: x - r, y0: y - r, x1: x + r, y1: y + r });
    const addLabel = (o) => labels.push(o);
    // police search area
    const PO = G.police;
    if ((PO?.wanted | 0) > 0) {
      const sa = PO.searchArea || PO.search || (PO.searchCenter ? { x: PO.searchCenter.x, z: PO.searchCenter.z, r: PO.searchRadius } : null);
      if (sa && Number.isFinite(sa.x)) {
        ctx.beginPath(); ctx.arc(X(sa.x), Y(sa.z), (sa.r || sa.radius || 120) * z, 0, TAU);
        const fl = (this._t * 2) % 1 < 0.5;
        ctx.fillStyle = fl ? 'rgba(255,40,72,.15)' : 'rgba(47,107,255,.15)'; ctx.fill();
        ctx.strokeStyle = fl ? 'rgba(255,60,90,.8)' : 'rgba(80,130,255,.8)'; ctx.lineWidth = 2 * u; ctx.setLineDash([8 * u, 5 * u]); ctx.stroke(); ctx.setLineDash([]);
      }
    }
    // route
    const route = this._route, tgt = this._targetPos();
    const tcol = this._routeColor(tgt);
    if (route.length >= 4) {
      ctx.beginPath();
      for (let i = 0; i < route.length; i += 2) { const x = X(route[i]), y = Y(route[i + 1]); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); }
      ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      this._strokeRoute(ctx, tcol, u);
    }
    // district names (zoomed out) and named places (no icon)
    const places = G.world?.places || {};
    const placeNames = [];
    for (const key in places) {
      const p = places[key];
      if (!p || PLACE_ICONS[key] || !p.name) continue;
      if (MINOR_PLACES.test(key)) { if (M.zoom > 1.3) addLabel({ text: p.name, x: X(p.x), y: Y(p.z), pri: 20, size: 13, weight: 600, col: '#ffe2c4', centre: true }); continue; }
      placeNames.push(p.name.toUpperCase());
      addLabel({ text: p.name.toUpperCase(), x: X(p.x), y: Y(p.z), pri: 50, size: clamp(11 + M.zoom * 3.5, 12, 16), font: 'Anton, Impact, sans-serif', weight: 400, col: '#ffe2c4', centre: true });
    }
    if (M.zoom < 1.4) {
      if (M.zoom <= 0.75 && places.airport) addLabel({ text: 'AEROPUERTO PUNTA GARZA', x: X(places.airport.x), y: Y(places.airport.z + 60), pri: 55, size: 12, font: 'Anton, Impact, sans-serif', weight: 400, col: '#ffe2c4', centre: true });
      const a = clamp((1.4 - M.zoom) / 0.5, 0, 1);
      for (const d of this._districtLabels()) {
        const up = d.name.toUpperCase();
        if (placeNames.some((n) => n.includes(up) || up.includes(n))) continue;
        addLabel({ text: up, x: X(d.x), y: Y(d.z), pri: 40, size: clamp(10 + M.zoom * 5, 11, 15), font: '"Barlow Condensed", "Arial Narrow", Arial', weight: 700, col: `rgba(255,255,255,${(0.72 * a).toFixed(2)})`, centre: true, spacing: 2.5 });
      }
    }
    // collectibles overlay (Tab)
    const MI = G.missions;
    if (M.coll && MI) {
      const jd = MI.jumpsDone instanceof Set ? MI.jumpsDone : new Set();
      for (const j of MI.jumps || []) {
        const r = j?.ramp; if (!r || !Number.isFinite(r.x)) continue;
        const done = jd.has(j.id) || j.done;
        ctx.save(); if (done) ctx.globalAlpha = 0.45;
        drawBadge(ctx, 'ramp', X(r.x), Y(r.z), (done ? 16 : 20) * u, done ? '#7a6a90' : '#c46bff');
        ctx.restore();
        icon(X(r.x), Y(r.z), (done ? 8 : 10) * u);
      }
      const sh = MI.shells || [];
      const nFound = sh.filter((x) => x?.found).length;
      const reveal = nFound >= 10; // unfound shells are revealed once half have been found
      for (const c of sh) {
        if (!c || !Number.isFinite(c.x) || (!c.found && !reveal)) continue;
        ctx.save(); if (!c.found) ctx.globalAlpha = 0.8;
        drawBadge(ctx, 'shell', X(c.x), Y(c.z), (c.found ? 15 : 18) * u, c.found ? '#6a5a2a' : '#ffd23f');
        ctx.restore();
        icon(X(c.x), Y(c.z), 8 * u);
      }
    }
    // icon places + activity markers (activity markers for icon places use the place glyph, one icon per place)
    const mks = MI?.markers || [];
    const markerKinds = new Set();
    for (const mk of mks) if (mk && MARKER_PLACE[mk.icon]) markerKinds.add(MARKER_PLACE[mk.icon]);
    const showIconLabels = M.zoom > 0.75, taken = [];
    for (const key in PLACE_ICONS) {
      const p = places[key], kind = PLACE_ICONS[key].kind;
      if (!p || (!p.x && !p.z) || markerKinds.has(kind)) continue;
      const x = X(p.x), y = Y(p.z), sz = clamp(18 + M.zoom * 5, 20, 24) * u;
      if (taken.some((q) => Math.hypot(q[0] - x, q[1] - y) < sz * 0.8)) continue; taken.push([x, y]);   // the more important one stays until there is room
      drawBadge(ctx, kind, x, y, sz);
      icon(x, y, sz / 2);
      if (showIconLabels) addLabel({ text: PLACE_ICONS[key].label, x, y, r: sz / 2, pri: 60, size: 13, col: '#fff' });
    }
    const sortedMk = [...mks].sort((a, b) => (a?.icon === 'M') - (b?.icon === 'M'));
    for (const mk of sortedMk) {
      if (!mk || !Number.isFinite(mk.x)) continue;
      const x = X(mk.x), y = Y(mk.z), kind = markerGlyph(mk), story = mk.icon === 'M';
      const sz = (kind ? 24 : story ? 30 : 26) * u * (M.zoom < 0.6 ? 0.85 : 1);
      if (kind) drawBadge(ctx, kind, x, y, sz, mk.color || ICON_COLORS[kind]);
      else drawLetterBadge(ctx, mk.icon || 'M', x, y, sz, mk.color || C.gold);
      icon(x, y, sz / 2);
      const lbl = mk.label || (kind && Object.values(PLACE_ICONS).find((pi) => pi.kind === kind)?.label);
      if (lbl && (showIconLabels || story)) addLabel({ text: lbl, x, y, r: sz / 2, pri: story ? 100 : 70, force: story, size: story ? 15 : kind ? 13 : 14, col: kind ? '#fff' : (mk.color || C.gold), plate: story });
    }
    for (const a of (M.zoom > 0.9 && G.aircraft?.list) || []) {
      if (!a || a === G.player?.vehicle || a.exploded) continue;
      ctx.save(); ctx.translate(X(a.position.x), Y(a.position.z)); ctx.rotate(Math.PI - (a.heading || 0)); airPath(ctx, 0.9 * u, a); ctx.fillStyle = '#fff0d6cc'; ctx.fill(); ctx.restore();
    }
    if (M.zoom > 0.75) for (const h of G.world?.helipads || []) { drawLetterBadge(ctx, 'H', X(h.x), Y(h.z), 15 * u, '#fff0d6'); icon(X(h.x), Y(h.z), 8 * u); }
    // police
    const units = PO?.units || [];
    const ph = (this._t * 5) | 0;
    units.forEach((un, i) => {
      const pos = un?.position || un?.object?.position || un?.vehicle?.position || un;
      if (!pos || !Number.isFinite(pos.x)) return;
      ctx.beginPath(); ctx.arc(X(pos.x), Y(pos.z), 5 * u, 0, TAU); ctx.fillStyle = ((ph + i) & 1) ? '#ff2848' : '#2f6bff'; ctx.fill();
    });
    // target & waypoint
    if (this.waypoint) { drawBadge(ctx, 'flag', X(this.waypoint.x), Y(this.waypoint.z), 24 * u, ICON_COLORS.waypoint); icon(X(this.waypoint.x), Y(this.waypoint.z), 12 * u); }
    if (tgt && tgt !== this.waypoint) { ctx.save(); ctx.translate(X(tgt.x), Y(tgt.z)); targetBlip(ctx, 26 * u, tcol, this._t); ctx.restore(); icon(X(tgt.x), Y(tgt.z), 14 * u); }
    // player
    const P = G.player, room = G.world?.space;
    if (P && room) { // indoors: the door of the building, with its name
      const d = room.door || P.position, x = X(d.ox ?? d.x), y = Y(d.oz ?? d.z);
      ctx.beginPath(); ctx.arc(x, y, (20 + 3 * Math.sin(this._t * 5)) * u, 0, TAU); ctx.fillStyle = 'rgba(255,106,47,.25)'; ctx.fill();
      drawBadge(ctx, 'door', x, y, 26 * u); icon(x, y, 14 * u);
      addLabel({ text: 'Estás en: ' + (room.name || 'un interior'), x, y, r: 14 * u, pri: 110, force: true, size: 15, col: '#fff0d6', plate: true });
    } else if (P) {
      const h = P.vehicle ? (P.vehicle.heading ?? P.heading) : P.heading;
      ctx.save(); ctx.translate(X(P.position.x), Y(P.position.z));
      // heading arrow pointing along (sin h, cos h) in map space: up(0,-1) rotated by (PI - h)
      ctx.rotate(Math.PI - (h || 0));
      const pulse = 1 + 0.15 * Math.sin(this._t * 5);
      ctx.beginPath(); ctx.arc(0, 0, 18 * u * pulse, 0, TAU); ctx.fillStyle = 'rgba(255,122,61,.18)'; ctx.fill();
      playerArrow(ctx, 24 * u);
      ctx.restore();
      icon(X(P.position.x), Y(P.position.z), 15 * u);
    }
    // street names at high zoom (lowest priority, rotated along vertical streets)
    if (M.zoom > 1.6) {
      const seen = new Map();
      for (const r of G.world?.roads || []) {
        if (!r.name) continue;
        const mx = X((r.ax + r.bx) / 2), my = Y((r.az + r.bz) / 2);
        if (mx < SL - 100 || my < ST - 100 || mx > SR + 100 || my > SB + 100) continue;
        const prev = seen.get(r.name) || [];
        if (prev.some(([px, py]) => Math.hypot(px - mx, py - my) < 260 * u)) continue;
        prev.push([mx, my]); seen.set(r.name, prev);
        addLabel({ text: r.name, x: mx, y: my, pri: 10, size: 12, weight: 600, col: 'rgba(255,255,255,.75)', centre: true, stroke: false, vertical: Math.abs(r.bz - r.az) > Math.abs(r.bx - r.ax), maxLen: Math.hypot(r.bx - r.ax, r.bz - r.az) * z });
      }
    }
    this._placeLabels(ctx, labels, obs, u, SL, ST, SR, SB);
    // controller: aiming cross in the middle of the map, where A puts the destination
    if (DEV === 'pad') {
      const x = L.cx * dpr, y = L.cy * dpr;
      ctx.beginPath(); ctx.arc(x, y, 11 * u, 0, TAU); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { ctx.moveTo(x + a * 6 * u, y + b * 6 * u); ctx.lineTo(x + a * 18 * u, y + b * 18 * u); }
      ctx.strokeStyle = '#1c0a20'; ctx.lineWidth = 5 * u; ctx.stroke(); ctx.strokeStyle = '#fff0d6'; ctx.lineWidth = 2 * u; ctx.stroke();
    }
    // compass + scale bar, bottom-right of the safe area
    const cxp = SR - 40 * u, cyp = SB - 62 * u;
    ctx.save(); ctx.translate(cxp, cyp);
    ctx.beginPath(); ctx.arc(0, 0, 20 * u, 0, TAU); ctx.fillStyle = 'rgba(14,7,26,.75)'; ctx.fill(); ctx.strokeStyle = '#ffffff44'; ctx.lineWidth = 1.5 * u; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, -15 * u); ctx.lineTo(5 * u, 0); ctx.lineTo(-5 * u, 0); ctx.closePath(); ctx.fillStyle = C.pink; ctx.fill();
    ctx.fillStyle = '#fff'; ctx.font = `700 ${Math.round(12 * u)}px "Barlow Condensed"`; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'; ctx.fillText('N', 0, 9 * u);
    ctx.restore();
    const meters = M.zoom > 2 ? 50 : M.zoom > 0.8 ? 100 : M.zoom > 0.35 ? 250 : 500;
    const sx1 = SR - 20 * u, sy = SB - 16 * u;
    ctx.fillStyle = 'rgba(14,7,26,.6)'; ctx.fillRect(sx1 - meters * z - 4 * u, sy - 17 * u, meters * z + 8 * u, 23 * u);
    ctx.fillStyle = '#fff'; ctx.fillRect(sx1 - meters * z, sy, meters * z, 3 * u);
    ctx.fillRect(sx1 - meters * z, sy - 4 * u, 2 * u, 7 * u); ctx.fillRect(sx1 - 2 * u, sy - 4 * u, 2 * u, 7 * u);
    ctx.font = `600 ${Math.round(12 * u)}px "Barlow Condensed"`; ctx.textAlign = 'right'; ctx.fillText(meters + ' m', sx1, sy - 5 * u);
  }
  // greedy label placement: highest priority first, the first candidate position that is inside the safe area and
  // overlaps no icon or earlier label wins; forced labels (the story mission) always get drawn
  _placeLabels(ctx, labels, obs, u, SL, ST, SR, SB) {
    labels.sort((a, b) => b.pri - a.pri);
    const placed = obs.slice();
    const hit = (r, skip) => { for (const q of placed) if (q !== skip && r.x0 < q.x1 && r.x1 > q.x0 && r.y0 < q.y1 && r.y1 > q.y0) return true; return false; };
    const inside = (r) => r.x0 >= SL + 4 * u && r.x1 <= SR - 4 * u && r.y0 >= ST + 4 * u && r.y1 <= SB - 4 * u;
    const hasLS = 'letterSpacing' in ctx;
    const out = [];
    for (const lb of labels) {
      const fs = Math.round(lb.size * u);
      const font = `${lb.weight ?? 700} ${fs}px ${lb.font || '"Barlow Condensed", "Arial Narrow", Arial'}`;
      ctx.font = font;
      if (hasLS) ctx.letterSpacing = lb.spacing ? `${lb.spacing * u}px` : '0px';
      const tw = ctx.measureText(lb.text).width;
      if (lb.maxLen && lb.maxLen < tw + 30 * u) continue;
      const th = fs * 1.15, pad = 3 * u;
      const w = (lb.vertical ? th : tw) + pad * 2, h = (lb.vertical ? tw : th) + pad * 2;
      const own = lb.r ? obs.find((o) => Math.abs((o.x0 + o.x1) / 2 - lb.x) < 1 && Math.abs((o.y0 + o.y1) / 2 - lb.y) < 1) : null;
      let cands;
      if (lb.r) {
        const g = lb.r + 5 * u;
        cands = [[lb.x + g + w / 2, lb.y], [lb.x - g - w / 2, lb.y], [lb.x, lb.y - g - h / 2], [lb.x, lb.y + g + h / 2],
          [lb.x + g + w / 2, lb.y - h * 0.8], [lb.x + g + w / 2, lb.y + h * 0.8], [lb.x - g - w / 2, lb.y - h * 0.8], [lb.x - g - w / 2, lb.y + h * 0.8]];
      } else cands = [[lb.x, lb.y], [lb.x, lb.y - h * 0.9], [lb.x, lb.y + h * 0.9], [lb.x + w * 0.3, lb.y], [lb.x - w * 0.3, lb.y], [lb.x, lb.y - h * 1.9], [lb.x, lb.y + h * 1.9], [lb.x + w * 0.45, lb.y - h * 0.9], [lb.x - w * 0.45, lb.y + h * 0.9]];
      let pick = null;
      for (const [cx, cy] of cands) {
        const r = { x0: cx - w / 2, y0: cy - h / 2, x1: cx + w / 2, y1: cy + h / 2, cx, cy };
        if (inside(r) && !hit(r, own)) { pick = r; break; }
      }
      if (!pick && lb.force) {
        for (const [cx, cy] of cands) { const r = { x0: cx - w / 2, y0: cy - h / 2, x1: cx + w / 2, y1: cy + h / 2, cx, cy }; if (inside(r)) { pick = r; break; } }
      }
      if (!pick) continue;
      placed.push(pick);
      out.push({ lb, r: pick, font, tw });
    }
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const { lb, r, font } of out) {
      ctx.font = font;
      if (hasLS) ctx.letterSpacing = lb.spacing ? `${lb.spacing * u}px` : '0px';
      ctx.save(); ctx.translate(r.cx, r.cy); if (lb.vertical) ctx.rotate(-Math.PI / 2);
      if (lb.plate) {
        const w = r.x1 - r.x0, h = r.y1 - r.y0;
        ctx.fillStyle = 'rgba(14,7,26,.82)'; ctx.fillRect(-w / 2, -h / 2, w, h);
        ctx.fillStyle = lb.col; ctx.fillRect(-w / 2, -h / 2, 2 * u, h);
      }
      if (lb.stroke !== false && !lb.plate) { ctx.lineWidth = 3.5 * u; ctx.lineJoin = 'round'; ctx.strokeStyle = 'rgba(10,4,20,.88)'; ctx.strokeText(lb.text, 0, 0.5 * u); }
      ctx.fillStyle = lb.col; ctx.fillText(lb.text, 0, 0.5 * u);
      ctx.restore();
    }
    if (hasLS) ctx.letterSpacing = '0px';
  }
}
