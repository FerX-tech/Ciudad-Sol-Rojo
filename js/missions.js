// SOL ROJO — Puerto Palmera · missions.js
// The machinery of the story ("Línea Roja", 28 jobs in the order of CAMPAIGN), Act I and "El prototipo", side activities (Conchas
// Doradas, saltos, carrera, repartos), shops (Armería Tornillo, La Espuma), safehouse save, money & progress data.
// Talks to other modules only through G / G.events (every call guarded).
import * as THREE from 'three';
import * as ENGINES from './engines.js';
import { clamp, lerp, damp, TAU, canvasTexture, formatMoney } from './util.js';

// ----------------------------------------------------------------------------- constants
export const COL = {
  air: '#2de2e6', mission: '#ffd23f', extra: '#2de2e6', shop: '#3ddc84', spray: '#3d9bff', safe: '#7fe0ff',
  race: '#ff9f1c', delivery: '#ff3b3b', check: '#ffd23f', enemy: '#ff3048', pickup: '#2de2e6',
};
const ICON = { mission: 'M', extra: 'E', shop: '$', spray: 'P', safe: 'H', race: 'C', delivery: 'R' };
const MARKER_SHOW_DIST = 260;
const SHELL_COUNT = 20;
const SHELL_DRAW_DIST = 150;
const BEAM_OPACITY = 0.62;
const smooth01 = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// The cast by internal key: the name that speaks in the subtitles. The camera of a scene looks for HERO when he talks.
const HERO = 'Gael';
const CAST = {
  marisol: 'Nadia', tito: 'Berta', ramos: 'Cobos', plomo: 'Tornillo', chispa: 'Sami', perla: 'Olvido', baldo: 'Prat', ruiz: 'Pons', norma: 'Irene',
  remedios: 'Paquita', quiroga: 'Arce', valcarcel: 'Víctor', dalia: 'Cromo', celso: 'Julián', cromado: 'Cromado',
};
// giver key -> name on the map, and who physically stands there (contact id)
const CONTACT_NAMES = { marisol: 'Nadia', marisol_safe: 'Nadia', tito: 'Berta', ramos: 'Cobos' };
const GIVER_CONTACT = { marisol: 'marisol', marisol_safe: 'marisol', tito: 'tito', ramos: 'ramos' };
const CONTACT_SPEAKER = { marisol: 'Nadia', tito: 'Berta', ramos: 'Cobos', plomo: 'Tornillo' };
// control names in texts: keyboard, controller, touch (see _k)
const KEYNAMES = {
  gas: ['Espacio', 'RT', 'SUBIR'], menos: ['Mayús', 'LT', 'BAJAR'], pedales: ['Q y E', 'LB y RB', 'las flechas curvas'], tirar: ['S', 'el stick hacia atrás', 'el joystick hacia abajo'], sprint: ['Mayús', 'L3', 'CORRER'],
  golpe: ['clic izquierdo', 'RT', 'el botón de disparo'], claxon: ['H', 'R3', 'CLAXON'], humo: ['H', 'R3', 'HUMO'], capo: ['G', 'B', 'USAR'], caja: ['H', 'R3', 'CAJA'], saltar: ['F', 'Y', 'SALTAR'], usar: ['G', 'B', 'USAR'], coche: ['F', 'Y', 'COCHE'],
};
const CONTACT_IDLE = {};       // contact id -> pose while waiting, set by addGiver({ idle })
export const baseLook = (o) => ({
  female: false, scale: 1, gT: 1, gH: 1, skin: '#c98e62', hair: '#1a110b', hairStyle: 'S', shirt: '#ffffff', sleeve: true, longSleeve: false,
  pants: '#2b2d42', shorts: false, dress: false, dressCol: '#ff7aa2', shoe: '#1c1c1c', hat: null, hatCol: '#222222', glasses: false, bandana: false,
  bag: false, bagCol: '#2a1e16', towel: false, towelCol: '#ffffff', walk: 1.3, face: '#24160f', glassCol: '#101114', ...o,
});
// Spare looks of the cast: npcs.castLook(key) comes first (see contactLook)
const CAST_LOOKS = {
  // Nadia Ferrer: short black hair, red overalls
  marisol: () => baseLook({ arch: 'worker', female: true, scale: 0.97, gT: 0.92, gH: 1.0, skin: '#b9825a', hair: '#14100e', hairStyle: 'B', shirt: '#c8322b', sleeve: true, pants: '#c8322b', shoe: '#2b2320' }),
  // Berta Quintana: grey plait, blue boiler suit
  tito: () => baseLook({ arch: 'mechanic', female: true, scale: 0.98, gT: 1.08, gH: 1.06, skin: '#c99a78', hair: '#b9b5ae', hairStyle: 'L', shirt: '#2f4a7a', longSleeve: true, pants: '#2f4a7a', shoe: '#3b2416', glasses: true }),
  // Cobos: raincoat colour suit, no hat to hide under
  ramos: () => baseLook({ arch: 'business', scale: 1.03, gT: 1.16, gH: 1.04, skin: '#d6a77a', hair: '#5a5550', shirt: '#c9b79c', longSleeve: true, pants: '#5b4a35', shoe: '#3b2416' }),
  // Tornillo: a cardigan of his own making
  plomo: () => baseLook({ arch: 'casual', scale: 1.06, gT: 1.22, gH: 1.08, skin: '#e0b48c', hair: '#e0b48c', hairStyle: 'N', shirt: '#8a4a5c', longSleeve: true, pants: '#4a4238', shoe: '#2b2320', glasses: true }),
  chispa: () => baseLook({ arch: 'casual', scale: 0.98, gT: 0.9, skin: '#b07a54', hair: '#16100c', shirt: '#f2c230', longSleeve: true, pants: '#2b3550', shoe: '#f2f2f2' }),
  perla: () => baseLook({ arch: 'business', female: true, scale: 1.0, skin: '#e2b896', hair: '#d8d6d2', hairStyle: 'B', shirt: '#0f7a5a', longSleeve: true, pants: '#0f7a5a', shoe: '#15110f' }),
  baldo: () => baseLook({ arch: 'pilot', scale: 1.0, gT: 1.06, skin: '#d2a07a', hair: '#efeae0', shirt: '#7a4a2c', longSleeve: true, pants: '#c2a878', glasses: true }),
  ruiz: () => baseLook({ arch: 'worker', scale: 0.98, gT: 1.12, gH: 1.08, skin: '#d8a884', hair: '#3a2a20', shirt: '#e9efe9', longSleeve: true, pants: '#2f5d73', shoe: '#e9e9e2' }),
  norma: () => baseLook({ arch: 'casual', female: true, scale: 1.01, skin: '#d9a882', hair: '#8a3a1c', hairStyle: 'L', shirt: '#f4f4f0', longSleeve: true, pants: '#1f4e8c', shoe: '#f4f4f0' }),
  remedios: () => baseLook({ arch: 'elder', female: true, scale: 0.92, skin: '#e0b896', hair: '#d8d2c8', hairStyle: 'B', shirt: '#7a5aa0', longSleeve: true, pants: '#4a3f5a', glasses: true }),
  quiroga: () => baseLook({ arch: 'business', female: true, scale: 1.0, skin: '#a86e4b', hair: '#3a332e', hairStyle: 'B', shirt: '#27406e', longSleeve: true, pants: '#1b2233' }),
  valcarcel: () => baseLook({ arch: 'business', scale: 1.05, skin: '#e2b896', hair: '#3a3430', shirt: '#24304a', longSleeve: true, pants: '#24304a', shoe: '#15110f' }),
  dalia: () => baseLook({ arch: 'casual', female: true, scale: 1.0, skin: '#caa07e', hair: '#e8e8ec', hairStyle: 'S', shirt: '#c9ced6', longSleeve: true, pants: '#1a1c20', shoe: '#1a1c20' }),
  cromado: () => baseLook({ arch: 'gang', scale: 1.0, skin: '#c98e62', hair: '#1a110b', shirt: '#c3c9d2', longSleeve: true, pants: '#1f2226', shoe: '#15171a' }),
  celso: () => baseLook({ arch: 'elder', scale: 1.0, gT: 1.02, skin: '#b9825c', hair: '#efece4', shirt: '#27405a', longSleeve: true, pants: '#2f3a4a', hat: 'cap', hatCol: '#1f3552' }),
};
// who stands at a marker: giver key -> look. addGiver() adds the rest
const CONTACT_LOOKS = { marisol: CAST_LOOKS.marisol, tito: CAST_LOOKS.tito, ramos: CAST_LOOKS.ramos, plomo: CAST_LOOKS.plomo };

// ----------------------------------------------------------------------------- the campaign
// "Línea Roja". The order is a save format: a save holds an index into this list (serialize().campaign says which list). Jobs of
// story2/3/4.js fill their place by id with addStory(); a place that nobody fills is stepped over.
const CAMPAIGN = ['vuelta', 'frio', 'entrega', 'cobros', 'colas', 'calor', 'altavoz', 'puerto', 'medusa', 'masia', 'puerta', 'ruedas', 'alas', 'sobrevuelo', 'ensayo', 'tejados',
  'curva', 'banco', 'golpe', 'apagado', 'padre', 'lonja', 'temporal', 'quiroga', 'convoy', 'pista', 'puente', 'sol', 'traspaso', 'inventario', 'solrojo'];
const CAMPAIGN_V = 5;
/** Place in this list of job i of list 4 (the betas), which had no masia, ensayo or convoy. */
export const storyFrom4 = (i) => i + (i > 9 ? 1 : 0) + (i > 13 ? 1 : 0) + (i > 22 ? 1 : 0);
const ACTS = [[0, 'Acto I · Ralentí'], [8, 'Acto II · Par máximo'], [20, 'Acto III · Línea roja'], [28, 'Epílogo · Punto muerto']];
// id: [title, giver, reward, page of the diary (text, or a function of G.vida.flags)]
const SLATE = {
  vuelta: ['La pieza', 'marisol_safe', 1000, 'Le he enseñado el pistón a Berta. Lo ha mirado medio segundo y me ha dicho que estoy flaco. Berta mira las cosas medio segundo cuando ya las ha visto antes.'],
  frio: ['Arranque en frío', 'tito', 1200, (F) => 'El Tronador de mi padre ha arrancado. Era la quinta bujía. ' + (F.frio === 'verdad' ? 'A Berta le he dicho lo del soplete. Ha abierto la boca, la ha cerrado y me ha mandado cerrar el capó.' : 'Berta me ha preguntado por qué no escribía. Le he hablado de turnos de noche. Los dos hemos mirado al motor.')],
  entrega: ['Recuperación', 'marisol', 2000, 'He recuperado un coche para Nadia. Ciento cuarenta por hora y se oía el reloj del salpicadero. Alguien ha rellenado el motor de resina para que nadie mire. Nadie sella un motor del que está orgulloso.'],
  cobros: ['Tres facturas', 'tito', 1800, (F) => 'Tres personas con el mismo motor fantasma y tres mentiras a medida. ' + (F.cobros === 'cuenta' ? 'A Puri le he dicho la verdad y se le ha derretido una cubeta de pistacho escuchándome.' : 'A Puri no le he dicho lo que lleva debajo. Me ha regalado un polo de limón. No me lo he podido acabar.')],
  colas: ['Cromados', 'tito', 2500, 'Las piezas viajan en furgonetas plateadas, con etiqueta y todo: N9. Por la radio, una mujer me ha dado recuerdos para mi padre y luego se ha acordado.'],
  calor: ['Café con Cobos', 'ramos', 3000, 'Cobos me debía un café y me ha pagado con tres patrullas. El parte del incendio tiene cuatro páginas y me ha dado tres. El dos y el cuatro no se dan la mano.'],
  altavoz: ['De oído', 'tito', 4500, 'He seguido un camión por el ruido, con la ventanilla bajada, como cuando mi padre me tapaba los ojos y me hacía adivinar coches. Terminaba siempre en el puerto.'],
  puerto: ['Nave 9', 'marisol', 4000, (F) => 'El banco de mi padre estaba en la Nave 9, con las rayas de mi estatura en la pata. ' + (F.nave === 'chico' ? 'He sacado de allí a un chaval y un solo papel. ' : 'He salido con los brazos llenos de papeles. Un chaval ha salido solo, con las manos quemadas. ') + 'El plano es de marzo del año pasado. En el ataúd había un cigüeñal.'],
  medusa: ['La luz del fondo', 'perla', 3500, 'Doña Olvido lleva las cuentas a mano y la memoria en la cara. La Nave 9 la paga Aldana. Ella ya lo sabía. Quería ver cuánto tardaba yo.'],
  masia: ['Ochenta kilos', 'tito', 4000, (F) => 'Berta tenía otro juego de cigüeñal en el pajar de sus padres. Ochenta kilos, pesados dos veces. ' + (F.masia === 'casa' ? 'Le he preguntado quién cerró la caja. Me lo ha dicho sin quitarse las gafas.' : 'Las hemos bajado entre los dos, sin hablar. Pesaban menos que lo que no decíamos.')],
  puerta: ['Noche en la puerta', 'perla', 4000, 'Ocho horas decidiendo quién entra. Los invitados de Víctor Aldana entran todos. Ahora sé cómo se llaman y qué beben.'],
  ruedas: ['Casa con ruedas', 'marisol', 4000, 'He llevado una casa entera a la isla sin romper un plato. Lo difícil ha venido después, sentados, sin nada que conducir.'],
  alas: ['Alas prestadas', 'baldo', 4500, 'El comandante Prat enseña a volar con el ojo que le queda y el humor que le sobra. Desde arriba no se oye nada. Me ha gustado y me ha dado miedo que me gustara.'],
  sobrevuelo: ['Fotos desde arriba', 'marisol', 6000, 'Aldana tiene una pista que no sale en ningún mapa. En las fotos se ven las frenadas. En la última curva no hay ninguna.'],
  ensayo: ['La pista que no sale', 'marisol', 6500, (F) => `He dado dos vueltas a la pista que no existe${F.ensayo ? `, la mejor en ${F.ensayo} segundos` : ''}. Todas las marcas acaban en el mismo metro. Ahí no frena nadie. Ahí algo se calla.`],
  tejados: ['Azotea con vistas', 'chispa', 5500, 'Sami dice que no tiene miedo, que tiene datos. Llevaba un día entero en una azotea con los datos en una mochila y las piernas temblando.'],
  curva: ['La prueba', 'norma', 9000, (F) => (F.norma === 'pierde' ? 'Irene Vidal me ha ganado por poco y me ha dicho cuánto en metros. ' : 'He ganado a Irene Vidal. Me ha pedido que se lo repita despacio. ') + 'En la meta estaba Víctor. Se acordaba de mi bicicleta mejor que yo.'],
  banco: ['Banco de potencia', 'valcarcel', 7000, 'He tenido el Candela entre las manos y al dueño detrás. No suena. Al llegar arriba del todo, el tercer pistón contiene la respiración. Las máquinas no lo oyen.'],
  golpe: ['El prototipo', 'marisol', 12000, 'Nos hemos llevado el coche más silencioso del mundo haciendo un ruido tremendo. Pons lo ha cruzado a la isla debajo de una lona y tres cajas de sardinas.'],
  apagado: ['El faro apagado', 'celso', 9000, 'El farero oye los motores antes de verlos. Conozco a un solo hombre que ladee así la cabeza. Le enterré hace seis años.'],
  padre: ['Lo que arde', 'celso', 0, 'Me ha contado la noche entera, sin saltarse la parte en la que queda mal. El soplete estaba cerrado. Seis años cerrándolo cada noche en sueños, y estaba cerrado.'],
  lonja: ['Libretas mojadas', 'ruiz', 9000, (F) => 'He pescado las cuentas de medio puerto en tres nasas. ' + (F.lonja === 'quiroga' ? 'Se las he dado a la comisaria. Ha pedido una bandeja y papel secante.' : 'Se las he devuelto a Pons. Me ha dado las gracias y una lubina que pesaba lo mismo.')],
  temporal: ['Temporal', 'quiroga', 8000, 'Ha llovido como si alguien quisiera empezar de cero. Cuatro personas fuera del agua. Ninguna me ha preguntado el apellido.'],
  quiroga: ['La silla de Cobos', 'quiroga', 6500, 'La página tres estaba donde se guardan las cosas que uno no se atreve a tirar. Una foto de un soplete. Cerrado.'],
  convoy: ['Kilómetro ochenta', 'tito', 9000, 'Once motores sin nombre, debajo de una lona, y Onofre al volante convencido de que eran lavadoras. Ha parado por educación. Es más de lo que ha hecho nadie en este asunto.'],
  pista: ['Salida internacional', 'marisol', 9000, 'Víctor tenía un avión en marcha y toda la prisa del mundo. Me preguntó si había comido.'],
  puente: ['El último puente', 'tito', 14000, 'He cruzado el puente con el coche que no hace ruido y toda la policía haciéndolo por él.'],
  sol: ['Línea roja', 'perla', 40000, (F) => (F.victor === 'saca' ? 'A 8.200 vueltas se calló. Le saqué por la ventanilla. Pesaba menos de lo que yo recordaba.' : F.victor === 'motor' ? 'A 8.200 vueltas se calló. Le había avisado. Era lo único que nadie había hecho nunca con ese motor.' : 'A 8.200 vueltas se calló. Después sólo quedaban el mar y nosotros.')],
  traspaso: ['Se abre', 'marisol', 3000, 'Tengo un local, cuatro cajas y ninguna idea de contabilidad. Nadia ha pagado la señal a mi nombre. Dice que a nombre del que se va no alquila nadie.'],
  inventario: ['Inventario', 'marisol', 10000, 'He pasado lista a lo que debo y a lo que me deben. Las dos columnas tienen los mismos nombres.'],
  solrojo: ['Al otro lado', 'marisol', 20000, 'Hemos visto salir el sol desde el lado de donde sale. Mi padre me explicó por qué no quería que nadie pasara de ocho mil. Tardó un café entero.'],
};
const STORY = CAMPAIGN.map((id) => ({ id, title: SLATE[id][0], giver: SLATE[id][1], reward: SLATE[id][2], diary: SLATE[id][3], impl: null }));
for (const [id, o] of [['entrega', { needCar: true }], ['colas', { needCar: true }], ['altavoz', { needCar: true }], ['golpe', { places: true }]]) Object.assign(STORY[CAMPAIGN.indexOf(id)], o);
// stunt jumps are saved as 'j' + index in world.ramps: this list is frozen, new ramps opt in with their own jumpId string
const JUMP_RAMPS = [4, 6, 0, 2, 5];

const SHOP_ITEMS = [
  { id: 'pistol', label: 'Pistola Palmera 9 + 48 balas', price: 300, weapon: 'pistol', ammo: 48, desc: 'Fiable y ligera. Va con funda de ganchillo, regalo de la casa.' },
  { id: 'ammo_pistol', label: 'Munición pistola (48)', price: 60, weapon: 'pistol', ammo: 48, needs: 'pistol', desc: 'Cajas de 9 mm. Sin preguntas, sin recibo.' },
  { id: 'smg', label: 'Subfusil Avispa + 120 balas', price: 1200, weapon: 'smg', ammo: 120, desc: 'Zumba como su nombre. Ideal para disparar desde el coche.' },
  { id: 'ammo_smg', label: 'Munición subfusil (120)', price: 150, weapon: 'smg', ammo: 120, needs: 'smg', desc: 'Cargadores para la Avispa.' },
  { id: 'shotgun', label: 'Escopeta Marea + 24 cartuchos', price: 1500, weapon: 'shotgun', ammo: 24, desc: 'Abre puertas, cierra discusiones.' },
  { id: 'ammo_shotgun', label: 'Cartuchos (24)', price: 120, weapon: 'shotgun', ammo: 24, needs: 'shotgun', desc: 'Perdigones de calibre 12.' },
  { id: 'rifle', label: 'Fusil Tormenta + 120 balas', price: 3500, weapon: 'rifle', ammo: 120, desc: 'Precisión de cirujano, modales de huracán.' },
  { id: 'ammo_rifle', label: 'Munición fusil (120)', price: 300, weapon: 'rifle', ammo: 120, needs: 'rifle', desc: 'Para la Tormenta.' },
  { id: 'grenade', label: 'Granadas (3)', price: 600, weapon: 'grenade', ammo: 3, desc: 'Piña de verdad. No apta para macedonias.' },
  { id: 'armor', label: 'Chaleco antibalas', price: 250, armor: 100, desc: 'Kevlar de importación. Talla única.' },
  { id: 'health', label: 'Botiquín', price: 100, health: 100, desc: 'Vendas, tiritas y un caramelo de menta.' },
];

// ----------------------------------------------------------------------------- tmp objects
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v1b = new THREE.Vector3();
const _m4 = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _s = new THREE.Vector3();
const _c = new THREE.Color();
const UP = new THREE.Vector3(0, 1, 0);

const HP = Math.PI / 2, hyp = Math.hypot;
const money = (n) => formatMoney(n);

// ============================================================================= visuals
class MarkerFX {
  constructor(scene) {
    this.scene = scene;
    this.root = new THREE.Group();
    this.root.name = 'missions';
    scene.add(this.root);
    // shared geometries
    const beam = new THREE.CylinderGeometry(1, 1, 1, 32, 1, true);
    beam.translate(0, 0.5, 0);
    this.beamGeo = beam;
    const ring = new THREE.RingGeometry(0.84, 1, 56);
    ring.rotateX(-Math.PI / 2);
    this.ringGeo = ring;
    const disc = new THREE.CircleGeometry(1, 48);
    disc.rotateX(-Math.PI / 2);
    this.discGeo = disc;
    this.planeGeo = new THREE.PlaneGeometry(1, 1);
    const arrow = new THREE.ConeGeometry(0.5, 1.1, 4, 1);
    arrow.rotateX(Math.PI); // point down
    arrow.rotateY(Math.PI / 4);
    this.arrowGeo = arrow;
    this.torusGeo = new THREE.TorusGeometry(1, 0.06, 10, 64);
    // textures
    this.gradTex = canvasTexture(8, 128, (c, w, h) => {
      const g = c.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, 'rgba(255,255,255,0)');
      g.addColorStop(0.55, 'rgba(255,255,255,0.22)');
      g.addColorStop(0.92, 'rgba(255,255,255,0.75)');
      g.addColorStop(1, 'rgba(255,255,255,1)');
      c.fillStyle = g; c.fillRect(0, 0, w, h);
    }, { mipmaps: false });
    this.bandTex = canvasTexture(8, 64, (c, w, h) => {
      c.fillStyle = '#9a9a9a'; c.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 16) {
        const g = c.createLinearGradient(0, y, 0, y + 16);
        g.addColorStop(0, '#9a9a9a'); g.addColorStop(0.5, '#ffffff'); g.addColorStop(1, '#9a9a9a');
        c.fillStyle = g; c.fillRect(0, y, w, 16);
      }
    }, { repeat: true, mipmaps: false });
    this.bandTex.repeat.set(1, 2);
    this.radTex = canvasTexture(128, 128, (c, w, h) => {
      const g = c.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
      g.addColorStop(0, 'rgba(255,255,255,0.85)');
      g.addColorStop(0.45, 'rgba(255,255,255,0.35)');
      g.addColorStop(0.8, 'rgba(255,255,255,0.08)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = g; c.fillRect(0, 0, w, h);
    });
    this.sparkTex = canvasTexture(64, 64, (c, w, h) => {
      const g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
      g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.2, 'rgba(255,240,190,0.9)');
      g.addColorStop(0.5, 'rgba(255,200,80,0.25)'); g.addColorStop(1, 'rgba(255,200,80,0)');
      c.fillStyle = g; c.fillRect(0, 0, w, h);
      c.strokeStyle = 'rgba(255,255,255,0.9)'; c.lineWidth = 2;
      c.beginPath(); c.moveTo(32, 2); c.lineTo(32, 62); c.moveTo(2, 32); c.lineTo(62, 32); c.stroke();
    });
    this._mats = new Map();
    this._badges = new Map();
  }
  mat(kind, color) {
    const key = kind + color;
    let m = this._mats.get(key);
    if (m) return m;
    const col = new THREE.Color(color);
    const base = { color: col, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: true };
    if (kind === 'beam') m = new THREE.MeshBasicMaterial({ ...base, map: this.bandTex, alphaMap: this.gradTex, side: THREE.DoubleSide, opacity: 0.85 });
    else if (kind === 'ring') m = new THREE.MeshBasicMaterial({ ...base, side: THREE.DoubleSide, opacity: 0.95 });
    else if (kind === 'disc') m = new THREE.MeshBasicMaterial({ ...base, map: this.radTex, opacity: 0.7 });
    else if (kind === 'arrow') m = new THREE.MeshBasicMaterial({ color: col, fog: false, transparent: true, opacity: 0.95, depthTest: true });
    else if (kind === 'torus') m = new THREE.MeshBasicMaterial({ ...base, opacity: 0.9, side: THREE.DoubleSide, blending: THREE.NormalBlending, depthWrite: true });
    this._mats.set(key, m);
    return m;
  }
  badge(letter, color) {
    const key = letter + color;
    let m = this._badges.get(key);
    if (m) return m;
    const tex = canvasTexture(128, 128, (c, w, h) => {
      c.clearRect(0, 0, w, h);
      c.beginPath(); c.arc(64, 64, 58, 0, TAU); c.fillStyle = 'rgba(12,6,24,0.88)'; c.fill();
      c.lineWidth = 9; c.strokeStyle = color; c.stroke();
      c.beginPath(); c.arc(64, 64, 47, 0, TAU); c.lineWidth = 2; c.strokeStyle = 'rgba(255,255,255,0.35)'; c.stroke();
      c.fillStyle = color; c.font = '900 70px "Barlow Condensed", Arial Black, Arial, sans-serif';
      c.textAlign = 'center'; c.textBaseline = 'middle';
      c.shadowColor = color; c.shadowBlur = 14;
      c.fillText(letter, 64, 68);
    });
    m = new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.DoubleSide, depthWrite: false, fog: false });
    this._badges.set(key, m);
    return m;
  }
  // tall glowing marker with ground ring and rotating icon
  marker(x, z, color, letter, opts = {}) {
    const g = new THREE.Group();
    g.position.set(x, 0.06, z);
    const r = opts.radius || 1.3, h = opts.height ?? 5.5;
    // beam + disc get their own material so each marker can fade with camera distance
    const discMat = this.mat('disc', color).clone();
    const beamMat = this.mat('beam', color).clone();
    const beamBase = opts.beamOpacity ?? BEAM_OPACITY;
    beamMat.opacity = beamBase;
    const disc = new THREE.Mesh(this.discGeo, discMat);
    disc.scale.setScalar(r * 1.6); disc.renderOrder = 2;
    const ring = new THREE.Mesh(this.ringGeo, this.mat('ring', color));
    ring.scale.setScalar(r); ring.position.y = 0.02; ring.renderOrder = 3;
    const ring2 = new THREE.Mesh(this.ringGeo, this.mat('ring', color));
    ring2.scale.setScalar(r * 0.6); ring2.position.y = 0.03; ring2.renderOrder = 3;
    const beam = new THREE.Mesh(this.beamGeo, beamMat);
    beam.scale.set(r * 0.92, h, r * 0.92); beam.renderOrder = 4;
    g.add(disc, ring, ring2, beam);
    let icon = null;
    if (letter) {
      icon = new THREE.Mesh(this.planeGeo, this.badge(letter, color));
      icon.scale.setScalar(opts.iconSize || 1.5);
      icon.position.y = h * 0.42 + 1.4;
      icon.renderOrder = 6;
      g.add(icon);
    }
    g.userData = { disc, ring, ring2, beam, icon, r, h, phase: Math.random() * TAU, beamMat, discMat, beamBase, discBase: 0.7 };
    g.frustumCulled = false;
    this.root.add(g);
    return g;
  }
  // cam: camera position (fades the beam/disc when the camera is inside or right next to it,
  // so a marker never blows the screen out to white); noBeam hides the beam entirely
  animMarker(g, t, cam, noBeam = false) {
    const u = g.userData; let face = t * 1.8 + u.phase;
    if (cam) {
      const dc = hyp(cam.x - g.position.x, cam.z - g.position.z);
      const k = smooth01(u.r + 1, u.r + 16, dc);
      u.beamMat.opacity = u.beamBase * (0.04 + 0.96 * k);
      u.discMat.opacity = u.discBase * (0.3 + 0.7 * smooth01(0.5, u.r + 4, dc));
      if (u.icon) u.icon.visible = dc > u.r + 2.5; // never let the badge fill the screen
    }
    // the letter swings within 60 degrees of the camera: it is never read from behind
    if (cam) face = Math.atan2(cam.x - g.position.x, cam.z - g.position.z) + Math.sin(t * 1.8 + u.phase) * 0.95;
    u.beam.visible = !noBeam;
    const k = (t * 0.8 + u.phase) % 1;
    u.ring2.scale.setScalar(u.r * (0.35 + k * 0.9));
    u.ring2.material.opacity = 0.95; // shared material: keep constant
    u.ring.rotation.y = t * 0.6;
    u.disc.scale.setScalar(u.r * (1.5 + Math.sin(t * 3 + u.phase) * 0.12));
    if (u.icon) {
      u.icon.rotation.y = face;
      u.icon.position.y = u.h * 0.42 + 1.4 + Math.sin(t * 2.2 + u.phase) * 0.18;
    }
  }
  arrow(color) {
    const m = new THREE.Mesh(this.arrowGeo, this.mat('arrow', color));
    m.renderOrder = 8;
    m.visible = false;
    this.root.add(m);
    return m;
  }
  sign(title, sub, color, w = 7) {
    const tex = canvasTexture(512, 160, (c, W, H) => {
      c.clearRect(0, 0, W, H);
      const r = 26;
      c.beginPath();
      c.moveTo(r, 8); c.lineTo(W - r, 8); c.quadraticCurveTo(W - 8, 8, W - 8, r); c.lineTo(W - 8, H - r); c.quadraticCurveTo(W - 8, H - 8, W - r, H - 8);
      c.lineTo(r, H - 8); c.quadraticCurveTo(8, H - 8, 8, H - r); c.lineTo(8, r); c.quadraticCurveTo(8, 8, r, 8); c.closePath();
      c.fillStyle = 'rgba(14,6,26,0.86)'; c.fill();
      c.lineWidth = 6; c.strokeStyle = color; c.shadowColor = color; c.shadowBlur = 18; c.stroke();
      c.shadowBlur = 10;
      c.fillStyle = '#ffffff'; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.font = '800 62px "Barlow Condensed", Arial Black, Arial, sans-serif';
      c.fillText(title, W / 2, sub ? 64 : H / 2);
      if (sub) { c.shadowBlur = 0; c.fillStyle = color; c.font = '700 32px "Barlow Condensed", Arial, sans-serif'; c.fillText(sub, W / 2, 118); }
    });
    const m = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, fog: false });
    const s = new THREE.Sprite(m);
    s.scale.set(w, w * 160 / 512, 1);
    s.renderOrder = 7;
    this.root.add(s);
    return s;
  }
}

// gold scallop shell geometry (procedural, ~200 triangles: one rib per two columns)
function shellGeometry() {
  const segR = 3, segA = 18, ribs = segA / 2;
  const pos = [], idx = [];
  const R = 0.36;
  const spread = Math.PI * 0.78; // fan angle
  const vRow = segA + 1;
  for (let i = 0; i <= segR; i++) {
    const rr = i / segR;
    for (let j = 0; j <= segA; j++) {
      const a = -spread + (j / segA) * spread * 2;
      const rib = Math.abs(Math.sin((j / segA) * ribs * Math.PI)) * 0.045 * rr;
      const r = R * rr * (1 + rib * 1.2);
      const x = Math.sin(a) * r;
      const y = Math.cos(a) * r * 0.95 - 0.12;
      const zz = (1 - rr * rr) * 0.07 + rib + 0.06 * rr * (1 - Math.abs(a) / spread); // dome
      pos.push(x, y, zz);
    }
  }
  for (let i = 0; i < segR; i++) for (let j = 0; j < segA; j++) {
    const a = i * vRow + j, b = a + 1, c = a + vRow, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  // back half (mirror in z, flatter) so it reads as a closed shell
  const off = pos.length / 3;
  for (let k = 0; k < off; k++) pos.push(pos[k * 3], pos[k * 3 + 1], -pos[k * 3 + 2] * 0.45);
  for (let i = 0; i < segR; i++) for (let j = 0; j < segA; j++) {
    const a = off + i * vRow + j, b = a + 1, c = a + vRow, d = c + 1;
    idx.push(a, b, c, b, d, c);
  }
  // hinge "ears"
  const e0 = pos.length / 3;
  pos.push(-0.13, -0.14, 0.02, 0.13, -0.14, 0.02, 0.08, -0.04, 0.05, -0.08, -0.04, 0.05);
  idx.push(e0, e0 + 1, e0 + 2, e0, e0 + 2, e0 + 3, e0, e0 + 2, e0 + 1, e0, e0 + 3, e0 + 2);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  g.scale(1.35, 1.35, 1.35);
  return g;
}

// tiny burst particle system (gold sparkles, confetti)
class Burst {
  constructor(root, tex, n = 160) {
    this.n = n;
    this.pos = new Float32Array(n * 3);
    this.col = new Float32Array(n * 3);
    this.vel = new Float32Array(n * 3);
    this.life = new Float32Array(n);
    this.i = 0;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo = g;
    this.points = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.45, map: tex, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true, fog: false }));
    this.points.frustumCulled = false;
    this.points.renderOrder = 9;
    for (let k = 0; k < n; k++) this.pos[k * 3 + 1] = -999;
    root.add(this.points);
    this.alive = 0;
  }
  emit(x, y, z, count, color, speed = 5, up = 4) {
    _c.set(color);
    for (let k = 0; k < count; k++) {
      const i = this.i; this.i = (this.i + 1) % this.n;
      this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
      const a = Math.random() * TAU, s = speed * (0.3 + Math.random() * 0.7);
      this.vel[i * 3] = Math.cos(a) * s; this.vel[i * 3 + 1] = up * (0.4 + Math.random()); this.vel[i * 3 + 2] = Math.sin(a) * s;
      this.life[i] = 0.7 + Math.random() * 0.8;
      const b = 0.75 + Math.random() * 0.25;
      this.col[i * 3] = _c.r * b; this.col[i * 3 + 1] = _c.g * b; this.col[i * 3 + 2] = _c.b * b;
    }
    this.alive = 2.0;
  }
  update(dt) {
    if (this.alive <= 0) return;
    this.alive -= dt;
    const P = this.pos, V = this.vel, L = this.life;
    for (let i = 0; i < this.n; i++) {
      if (L[i] <= 0) continue;
      L[i] -= dt;
      if (L[i] <= 0) { P[i * 3 + 1] = -999; continue; }
      V[i * 3 + 1] -= 9 * dt;
      const k = Math.exp(-1.8 * dt);
      V[i * 3] *= k; V[i * 3 + 2] *= k;
      P[i * 3] += V[i * 3] * dt; P[i * 3 + 1] += V[i * 3 + 1] * dt; P[i * 3 + 2] += V[i * 3 + 2] * dt;
      if (L[i] < 0.3) { this.col[i * 3] *= 0.9; this.col[i * 3 + 1] *= 0.9; this.col[i * 3 + 2] *= 0.9; }
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.color.needsUpdate = true;
  }
}

// ============================================================================= Missions
// ----------------------------------------------------------------------------- the work panel (see _bench)
// Three things one does to wake an old V8: 'oir' finds the cylinder that does not fire (its beat is heard and seen on a scope), 'ver' closes the
// gap of its plug until the feeler gauge just fits, 'arranque' keeps it alive on the pedal until it is warm. Keyboard, controller, touch.
const FIRING = [0, 7, 3, 2, 5, 4, 6, 1];      // 1-8-4-3-6-5-7-2
const BEAT = 0.84;                            // seconds for the eight of them, slow enough to hear each one
const GAUGE = 0.9;                            // mm
const jit = (n) => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); };
class Bench {
  constructor(M, o) {
    const G = M.G, d = document, el = d.createElement('div'); M.bench?.close();
    if (!d.getElementById('sr-bench-css')) {
      const s = d.createElement('style'); s.id = 'sr-bench-css';
      s.textContent = `#sr-bench{position:fixed;z-index:8;left:50%;bottom:max(3vh,env(safe-area-inset-bottom));transform:translateX(-50%);width:min(860px,94vw);font-family:"Barlow Condensed","Arial Narrow",Arial,sans-serif;color:#f4ecdc;user-select:none;-webkit-user-select:none;background:rgba(18,20,24,.94);border:1px solid #ffffff2e;border-top:4px solid #e0a526;border-radius:6px;box-shadow:0 18px 50px #000b;padding:10px 16px 12px}
#sr-bench.hid{visibility:hidden}#sr-bench .hd{display:flex;align-items:baseline;gap:14px}#sr-bench .hd b{font:400 clamp(20px,2.4vw,28px)/1 Anton,Impact,sans-serif;letter-spacing:.03em;color:#e0a526}#sr-bench .hd span{font:600 clamp(15px,1.6vw,19px)/1.2 Barlow,"Barlow Condensed",Arial,sans-serif;flex:1}
#sr-bench .hd i{font:600 15px/1 "Barlow Condensed",Arial,sans-serif;opacity:.6;font-style:normal}#sr-bench canvas{display:block;width:100%;height:auto;margin:8px 0 9px;border-radius:3px}
#sr-bench .op{display:flex;gap:10px}#sr-bench button{flex:0 0 84px;min-height:46px;border-radius:5px;border:1px solid #ffffff33;background:#2a2e35;color:#fff;font:700 clamp(17px,1.9vw,22px)/1 "Barlow Condensed",Arial,sans-serif;cursor:pointer;touch-action:none}#sr-bench button.ok{flex:1;background:#e0a526;color:#1a1408;border-color:#e0a526}#sr-bench button.dn{filter:brightness(1.35)}
@media (max-height:800px){#sr-bench{width:min(620px,66vw);padding:8px 13px 10px}}
@media (max-height:430px){#sr-bench{bottom:4px;width:min(620px,70vw);padding:6px 12px 8px}#sr-bench button{min-height:40px}#sr-bench canvas{margin:5px 0 6px}}`;
      d.head.append(s);
    }
    Object.assign(this, { M, o, el, i: -1, t: 0, sel: 0, dir: 0, gas: false, pf: -1, stick: 0, lock: 0, shut: false });
    el.id = 'sr-bench'; el.innerHTML = '<div class="hd"><b></b><span></span><i></i></div><canvas width="1080" height="270"></canvas><div class="op"><button data-k="-1">◀</button><button data-k="0" class="ok"></button><button data-k="1">▶</button></div>';
    this.c = el.querySelector('canvas').getContext('2d');
    el.querySelectorAll('button').forEach((b) => {
      const k = +b.dataset.k, up = () => { b.classList.remove('dn'); if (k) { if (this.dir === k) this.dir = 0; } else this.gas = false; };
      b.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); b.classList.add('dn'); try { b.setPointerCapture(e.pointerId); } catch (x) { /* old browsers */ } if (k) { this.dir = k; this._step(k); } else { this.gas = true; this._ok(); } });
      b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up);
    });
    const D = { KeyA: -1, ArrowLeft: -1, KeyD: 1, ArrowRight: 1 }, OK = { Enter: 1, NumpadEnter: 1, Space: 1, KeyW: 1, ArrowUp: 1, KeyE: 1, KeyG: 1 };
    this.key = (e) => {
      if (G.state.phase !== 'playing' || !(e.code in D || e.code in OK || /^(Key[QFMCHRTVXZS]|Digit|Arrow|Tab)/.test(e.code))) return;
      e.preventDefault(); e.stopImmediatePropagation(); const dn = e.type === 'keydown';
      if (D[e.code]) { if (dn) { this.dir = D[e.code]; if (!e.repeat) this._step(this.dir); } else if (this.dir === D[e.code]) this.dir = 0; } else if (OK[e.code]) { this.gas = dn; if (dn && !e.repeat) this._ok(); }
    };
    addEventListener('keydown', this.key, true); addEventListener('keyup', this.key, true); d.body.classList.add('sr-asking'); d.body.append(el);
    G.state.uiOpen = true; G.input?.unlock?.(); G.input?.clearBuffer?.(); this.next();
  }
  next() {
    const s = this.o.steps[++this.i]; if (!s) { const f = this.o.done; this.close(); f?.(); return; }
    this.s = s; this.t = 0; this.lock = 0; this.say = 0; this.gas = false; const G = this.M.G, dev = G.input?.device, q = (sel) => this.el.querySelector(sel), pad = dev === 'pad', tc = dev === 'touch';
    if (s.kind === 'oir') { this.n = 0; this.sel = 0; } else if (s.kind === 'ver') { this.gap = 1.62; this.blade = 0; this.res = 0; } else { this.rpm = 0; this.warm = 0; this.crank = 1.1; this.n = 0; this.die = 0; }
    q('.hd b').textContent = s.title; q('.hd span').textContent = s.text; q('.hd i').textContent = `${this.i + 1} / ${this.o.steps.length}`;
    q('.ok').textContent = s.kind === 'arranque' ? (tc ? 'Gas' : pad ? 'Gas (A o RT)' : 'Gas (W o Espacio)') : s.ok + (tc ? '' : pad ? ' (A)' : ' (Intro)'); for (const b of this.el.querySelectorAll('[data-k="-1"],[data-k="1"]')) b.style.display = s.kind === 'arranque' ? 'none' : '';
    this.o.onStep?.(this.i, s);
  }
  _step(k) { if (this.s.kind !== 'oir' || this.lock > 0) return; this.sel = (this.sel + k + 8) % 8; this.M.G.audio?.play?.('ui', { volume: 0.25, pitch: 0.8 }); }
  _ok() {
    if (this.t < 0.35 || this.lock > 0) return; const s = this.s, A = this.M.G.audio;
    if (s.kind === 'oir') { if (this.sel === s.bad) { this.lock = 9; A?.play?.('ratchet', { volume: 0.8 }); s.good?.(); this.after = 1.5; } else { this.lock = 1.3; A?.play?.('fail', { volume: 0.25 }); s.wrong?.(this.sel); } }
    else if (s.kind === 'ver') { const e = this.gap - GAUGE; this.res = e < -0.05 ? -1 : e > 0.075 ? 1 : 2; this.blade = 0.001; this.lock = 1.5; A?.play?.('keys', { volume: 0.4, pitch: 1.4 }); if (this.res === 2) { this.after = 1.5; s.good?.(); } else s.wrong?.(this.res); }
  }
  // strength of beat n of cylinder c: 0..1 (the bad one misses, another one is only lazy)
  _amp(c, n) { const j = jit(n * 8 + c); return c === this.s.bad ? (j < 0.45 ? 0.08 : 0.2 + j * 0.28) : c === this.s.lazy ? 0.66 + j * 0.16 : 0.9 + j * 0.12; }
  update(dt) {
    const G = this.M.G, In = G.input, play = G.state.phase === 'playing'; this.el.classList.toggle('hid', !play); if (!play || this.shut) { this.gas = false; return; }
    G.state.uiOpen = true; this.t += dt; const s = this.s, A = G.audio;
    if (In && this.pf !== In._frame) {
      this.pf = In._frame; const p = In.padRaw, ax = p?.axes?.[0] || 0, B = In.padMenu, k = Math.abs(ax) > 0.5 ? Math.sign(ax) : 0;
      if (B?.has(14)) this._step(-1); if (B?.has(15)) this._step(1); if (k !== this.stick) { this.stick = k; this.dir = k; if (k) this._step(k); }
      if (B?.has(0)) { this.padGas = true; this._ok(); } if (p) { const on = !!(p.buttons?.[0]?.pressed || p.buttons?.[7]?.value > 0.3); if (on) { this.gas = true; this.padGas = true; } else if (this.padGas) { this.gas = false; this.padGas = false; } }
    }
    if (this.after > 0 && (this.after -= dt) <= 0) { this.after = 0; this.next(); return; }
    if (this.lock > 0) this.lock -= dt;
    if (s.kind === 'oir') {
      const n = Math.floor(this.t / BEAT * 8); while (this.n < n) { this.n++; const c = FIRING[this.n % 8], a = this._amp(c, this.n >> 3); if (c === this.sel) A?.play?.(c === s.bad ? 'clunk' : 'tick', { volume: c === s.bad ? 0.12 + a * 0.5 : 0.75 * a, pitch: c === s.bad ? 1.8 - a : 0.62 }); else A?.play?.('tick', { volume: 0.05, pitch: 0.4 }); }
    } else if (s.kind === 'ver') { if (this.dir && !(this.lock > 0)) this.gap = clamp(this.gap + this.dir * dt * 0.42, 0.32, 1.9); if (this.lock > 0) this.blade = Math.min(1, this.blade + dt * 1.8); else this.blade = 0; }
    else {
      if (this.crank > 0) { if ((this.crank -= dt) <= 0) this.rpm = 1150; else if (Math.floor(this.crank * 7) !== Math.floor((this.crank + dt) * 7)) A?.play?.('ratchet', { volume: 0.35, pitch: 0.7 }); }
      else {
        const cold = 1 - this.warm; this.rpm += (this.gas ? (3500 - this.rpm) * 1.05 : -(430 + 330 * cold) - Math.max(0, this.rpm - 900) * 0.25 + Math.sin(this.t * 5.3) * 160 * cold) * dt; if (Math.random() < dt * 0.9 * cold) this.rpm -= 150;
        const ok = this.rpm > 950 && this.rpm < 1750; this.warm = clamp(this.warm + (ok ? dt / 6.5 : -dt / 20), 0, 1); if ((this.n += dt * this.rpm / 160) >= 1) { this.n -= Math.floor(this.n); A?.play?.('tick', { volume: 0.2 + 0.1 * (this.rpm / 3000), pitch: 0.35 + this.rpm / 5200 }); }
        if (this.rpm < 380 || this.rpm > 3050) { s.wrong?.(this.rpm > 3000 ? 1 : -1); A?.play?.('clunk', { volume: 0.9 }); this.rpm = 0; this.crank = 1.9; this.warm *= 0.6; } else if (this.warm >= 1) { s.good?.(); this.next(); return; }
      }
    }
    this.draw(); this.o.view?.(dt, this);
  }
  draw() {
    const c = this.c, s = this.s, W = 1080, H = 270; c.fillStyle = '#0d0f12'; c.fillRect(0, 0, W, H); c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round';
    if (s.kind === 'oir') {
      // the two banks seen from the driver's side, 1-3-5-7 below and 2-4-6-8 above
      c.fillStyle = '#23272e'; c.fillRect(30, 26, 400, 218); c.fillStyle = '#343a44'; c.fillRect(30, 122, 400, 26);
      for (let k = 0; k < 8; k++) { const x = 84 + (k >> 1) * 98 + (k & 1 ? 0 : 14), y = k & 1 ? 74 : 196, on = k === this.sel; c.beginPath(); c.arc(x, y, 37, 0, TAU); c.fillStyle = on ? '#e0a526' : '#4b525e'; c.fill(); c.lineWidth = on ? 6 : 3; c.strokeStyle = on ? '#fff3cf' : '#6a7280'; c.stroke(); c.fillStyle = on ? '#1a1408' : '#d6dbe2'; c.font = '700 38px "Barlow Condensed",Arial'; c.fillText(String(k + 1), x, y + 2); }
      const x0 = 468, w = 582, win = 2.6, mid = 178; c.strokeStyle = '#1f3d38'; c.lineWidth = 1; c.beginPath(); for (let k = 0; k <= 10; k++) { c.moveTo(x0 + k * w / 10, 26); c.lineTo(x0 + k * w / 10, 244); } for (let k = 0; k <= 4; k++) { c.moveTo(x0, 26 + k * 54.5); c.lineTo(x0 + w, 26 + k * 54.5); } c.stroke();
      const ord = FIRING.indexOf(this.sel) / 8; c.strokeStyle = '#6df2c8'; c.lineWidth = 4; c.beginPath();
      for (let k = 0; k <= 290; k++) { const u = this.t - win + k / 290 * win, q = u / BEAT - ord, n = Math.floor(q), f = (q - n) * BEAT, a = u > 0 ? this._amp(this.sel, n) : 0, e = Math.exp(-f * 11); c[k ? 'lineTo' : 'moveTo'](x0 + k / 290 * w, mid - a * 130 * e * Math.cos(f * 42) - (jit(Math.floor(u * 120)) - 0.5) * 7); }
      c.stroke();
    } else if (s.kind === 'ver') {
      const Z = 118, y = 150, g = this.gap * Z, x = 520; c.fillStyle = '#efe9dc'; c.fillRect(0, y - 58, 170, 116); c.fillStyle = '#c9c2b2'; for (let k = 0; k < 4; k++) c.fillRect(22 + k * 36, y - 58, 8, 116); c.fillStyle = '#9aa1aa'; c.fillRect(170, y - 86, 110, 172); c.fillStyle = '#7d848e'; c.fillRect(280, y - 66, 130, 132); c.fillStyle = '#5c636d'; for (let k = 0; k < 8; k++) c.fillRect(284 + k * 16, y - 66, 6, 132);
      c.fillStyle = '#d9cdb4'; c.beginPath(); c.moveTo(410, y - 34); c.lineTo(478, y - 24); c.lineTo(478, y + 24); c.lineTo(410, y + 34); c.fill(); c.fillStyle = '#b9764a'; c.fillRect(478, y - 15, x - 478, 30); // the centre electrode ends at x
      c.strokeStyle = '#aab1ba'; c.lineWidth = 26; c.beginPath(); c.moveTo(400, y - 78); c.lineTo(x + g - 60, y - 84); c.quadraticCurveTo(x + g + 13, y - 84, x + g + 13, y - 30); c.lineTo(x + g + 13, y + 20); c.stroke();
      // the blade comes up from below: it does not go in, it dances, or it just fits
      const b = GAUGE * Z, k = this.blade, top = this.res === -1 ? y + 32 : y - 8, by = lerp(H + 6, top, Math.min(1, k * 1.7)), wob = this.res === 1 && k > 0.5 ? Math.sin(this.t * 26) * (g - b) * 0.45 : 0, bx = x + (g - b) / 2 + (this.res === -1 ? 0 : wob); if (k > 0) { c.fillStyle = this.res === 2 && k > 0.6 ? '#6df2c8' : '#d7dde4'; c.fillRect(bx, by, b, H - by + 10); }
      c.fillStyle = '#d7dde4'; c.fillRect(842, 96, b, 150); c.fillStyle = '#1a1c20'; c.font = '700 40px "Barlow Condensed",Arial'; c.fillText('0,9', 842 + b / 2, 172); c.fillStyle = '#9aa1aa'; c.font = '600 26px "Barlow Condensed",Arial'; c.fillText('galga', 842 + b / 2, 70);
    } else {
      const x0 = 50, w = 980, X = (r) => x0 + clamp(r / 3500, 0, 1) * w; c.fillStyle = '#23272e'; c.fillRect(x0, 60, w, 92); c.fillStyle = '#1f5f4c'; c.fillRect(X(950), 60, X(1750) - X(950), 92); c.fillStyle = '#7a1f1c'; c.fillRect(X(3000), 60, X(3500) - X(3000), 92); c.fillStyle = '#7a1f1c'; c.fillRect(x0, 60, X(380) - x0, 92);
      c.fillStyle = '#8a919c'; c.font = '600 28px "Barlow Condensed",Arial'; for (let r = 0; r <= 3500; r += 500) { c.fillRect(X(r) - 1, 44, 2, 16); c.fillText(String(r / 1000).replace('.', ','), X(r), 26); }
      const x = X(this.rpm) + (this.rpm ? (Math.random() - 0.5) * 8 * (1.2 - this.warm) : 0); c.fillStyle = '#fff3cf'; c.fillRect(x - 5, 50, 10, 112); c.fillStyle = '#23272e'; c.fillRect(x0, 200, w, 24); c.fillStyle = '#e0a526'; c.fillRect(x0, 200, w * this.warm, 24); c.textAlign = 'left'; c.fillStyle = '#b9c0ca'; c.fillText(this.crank > 0 ? 'Contacto…' : 'Temperatura', x0, 248);
    }
  }
  close() {
    if (this.shut) return; this.shut = true; removeEventListener('keydown', this.key, true); removeEventListener('keyup', this.key, true); this.el.remove(); document.body.classList.remove('sr-asking');
    const M = this.M, G = M.G; if (M.bench === this) M.bench = null; G.state.uiOpen = false; G.input?.clearBuffer?.(); this.o.closed?.(); if (G.state.phase === 'playing') G.input?.lock?.();
  }
}

export class Missions {
  constructor(G) {
    this.G = G;
    this.markers = [];          // radar: [{x, z, color, icon, label}]
    this.objective = '';
    this.target = null;          // {x, z}
    this.storyIndex = 0;
    this.run = null;             // active story mission run
    this.side = null;            // active side activity (race / delivery)
    this.cut = null;             // intro cutscene state
    this.shells = [];            // [{id, x, y, z, found}]
    this.shellsFound = new Set();
    this.jumps = [];             // [{id, ramp, done}]
    this.jumpsDone = new Set();
    this.extras = []; this.extraDone = new Set(); this.extraBest = {};
    this.raceBest = null;        // seconds
    this.deliveryBest = 0;       // best chain
    this.data = { missions: 0, earned: 0, deliveries: 0, racesWon: 0, fails: 0, bestJump: 0, kills: 0 };
    this.places = {};
    this.triggers = [];
    this._later = [];
    this._pendingFail = null;
    this._t = 0;
    this._ready = false;
    this._idleObj = '';
    this._seq = null;            // scripted presentation (spray garage, sleep, finale): {update(dt) -> done}
    this._retry = null;          // {index, until} offer to retry a failed story mission
    this._kept = new Map();      // mission id -> last checkpoint of a failed try: its giver offers to go on from there (until the game is closed)
    this.contacts = {};          // id -> {ped, home, face, deadUntil}
    this._shopGuard = false;
    this.choice = null;          // open question panel, see _ask()
    this.bench = null;           // open work panel, see _bench()
    this.impls = {};             // id -> (M, run): jobs offered between the story files (altavoz comes from story2.js, golpe from here, curva from story3.js)
  }

  // --------------------------------------------------------------------------- init
  async init() {
    const G = this.G;
    this.fx = new MarkerFX(G.scene);
    this.burst = new Burst(this.fx.root, this.fx.sparkTex, 200);
    this._resolvePlaces();
    this._buildRace();
    this._buildTriggers();
    this._buildShells();
    this._buildJumps();
    this._buildMissionPool();
    const ev = G.events;
    ev?.on?.('player:died', () => this._onPlayerDown('died'));
    ev?.on?.('player:busted', () => this._onPlayerDown('busted'));
    ev?.on?.('player:respawned', (e) => this._onRespawned(e));
    ev?.on?.('npc:killed', (e) => { if (e?.fromPlayer) this.data.kills++; });
    ev?.on?.('phase', (e) => { const C = this.choice, off = e?.phase !== 'playing'; if (C) { C.el.classList.toggle('hid', off); C.note?.classList.toggle('hid', off); } this.bench?.el.classList.toggle('hid', off); if (e?.phase === 'title') { this._abortAll(true); this._removeContacts(); } });
    ev?.on?.('game:load', () => this._migrated());
    this.impls.golpe = (M, run) => M._m_golpe(run);
    this._buildOverlay();
    this._ready = true;
    this._refreshMarkers();
  }

  // --------------------------------------------------------------------------- places
  _W() { return this.G.world; }
  _free(x, z, r = 0.9) {
    const W = this._W();
    if (!W) return true;
    if (W.isWater?.(x, z)) return false;
    const c = W.collideCircle?.(x, z, r);
    return !(c && c.hit);
  }
  // spiral search around (x, z) for a point that passes `test`
  _findSpot(x, z, test, maxR = 50, step = 1.5) {
    if (test(x, z)) return { x, z };
    for (let r = step; r <= maxR; r += step) {
      const n = Math.max(8, Math.floor(r * 2.2));
      for (let k = 0; k < n; k++) {
        const a = (k / n) * TAU + r * 0.37;
        const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
        if (test(px, pz)) return { x: px, z: pz };
      }
    }
    return { x, z };
  }
  _walkable(x, z) {
    const W = this._W();
    if (!this._free(x, z, 0.9)) return false;
    if (W?.isSidewalk && W.isSidewalk(x, z)) return true;
    if (W?.isBeach && W.isBeach(x, z)) return true;
    return false;
  }
  _nearSidewalk(x, z, d) {
    const W = this._W();
    if (!W?.isSidewalk) return true;
    for (let k = 0; k < 8; k++) {
      const a = k / 8 * TAU;
      if (W.isSidewalk(x + Math.cos(a) * d, z + Math.sin(a) * d) || W.isBeach?.(x + Math.cos(a) * d, z + Math.sin(a) * d)) return true;
    }
    return false;
  }
  // offset a place along its sidewalk (perpendicular to its heading)
  _along(p, d, fwd = 0) {
    const h = p.heading ?? 0;
    let x = p.x + Math.cos(h) * d + Math.sin(h) * fwd;
    let z = p.z - Math.sin(h) * d + Math.cos(h) * fwd;
    const c = this._W()?.collideCircle?.(x, z, 0.9);
    if (c && c.hit) { x = c.x; z = c.z; }
    return { x, z, heading: h, name: p.name };
  }
  _roadNear(x, z, radius = 60) {
    const W = this._W();
    let best = null, bd = Infinity;
    if (W?.randomRoadPoint) {
      for (let k = 0; k < 24; k++) {
        const p = W.randomRoadPoint({ x, z }, radius);
        if (!p) continue;
        const px = p.laneX ?? p.x, pz = p.laneZ ?? p.z;
        if (W.isWater?.(px, pz)) continue;
        const d = hyp(px - x, pz - z);
        if (d < bd) { bd = d; best = { x: px, z: pz, heading: p.heading, from: p.from, to: p.to }; }
      }
    }
    return best || { x, z, heading: 0 };
  }
  _resolvePlaces() {
    const W = this._W();
    const P = W?.places || {};
    const def = (k, x, z, name, heading = 0) => (P[k] && Number.isFinite(P[k].x) ? P[k] : { x, z, name, heading });
    const safehouse = def('safehouse', 248, 114, 'Apartamentos Miramar', -Math.PI / 2);
    const garage = def('garage', -200, -331, 'Taller Quintana');
    const gunShop = def('gunShop', -48, -248, 'Armería Tornillo');
    const spray = def('sprayShop', 120, -356, 'La Espuma', Math.PI);
    const hospital = def('hospital', 120, 248, 'Hospital San Rafael', Math.PI);
    const police = def('policeStation', -120, -88, 'Comisaría Central');
    const cinema = def('cinema', 311.8, 278.5, 'Cine Coral', Math.PI / 2);
    const park = def('park', -51.5, 248, 'Parque de la Laguna');
    const port = def('port', 151, -408, 'Puerto de Carga');
    const downtown = def('downtown', -41.5, -11.2, 'Plaza de la Libertad');
    const beach = def('beach', 432, 150, 'Playa Coral');
    this.places = {
      safehouse, garage, gunShop, spray, hospital, police, cinema, park, port, downtown, beach,
      // marker spots
      // beside the bed, indoors; the sign stays at the street door
      safeMarker: (W?.doorById?.('safehouse') && this.G.interiors?.spot?.('safehouse', 2.55, 6.75, 0)) || this._along(safehouse, -4.5),
      m_marisol_safe: this._along(safehouse, 9),
      m_tito: this._along(garage, 6),
      m_marisol: this._along(cinema, -7),
      m_ramos: this._along(park, 8),
      // at the counter, indoors; the sign stays at the street door
      gunMarker: (() => { const I = this.G.interiors, c = W?.doorById?.('gunShop') && I?.spot?.('gunShop', -1.45, 3.9, -Math.PI / 2); if (!c) return this._along(gunShop, 0); c.ped = I.spot('gunShop', -3.45, 3.9, Math.PI / 2); return c; })(),
      sprayMarker: { x: spray.x, z: spray.z, heading: spray.heading }, // centre of the drive-in bay
    };
    // fried chicken shop for deliveries: a sidewalk near the art-deco strip
    const pl = this._findSpot(170, 40, (x, z) => this._walkable(x, z), 80, 2);
    this.places.pollo = { x: pl.x, z: pl.z, name: 'Pollo Sin Frenos' };
    // beach boathouse (heist finale)
    const bh = this._findSpot(452, 10, (x, z) => (W?.isBeach ? W.isBeach(x, z) : true) && this._free(x, z, 1.5), 90, 2);
    this.places.boathouse = { x: bh.x, z: bh.z, name: 'Cobertizo de la playa' };
  }

  // spot: { x, z, y?, space?, door? } (y / space / door come from interiors.spot(): markers inside a building).
  _mkTrigger(id, kind, spot, opts = {}) {
      const fx = this.fx;
      const t = {
        y: spot.y || 0, space: spot.space || null, spot,
        id, kind, x: spot.x, z: spot.z, r: opts.r || 2.0, needCar: !!opts.needCar, foot: !!opts.foot,
        label: opts.label || '', color: COL[kind] || COL.mission, icon: ICON[kind] || 'M',
        confirm: opts.confirm || null, armed: false, visible: true, obj: null, sign: null, onEnter: opts.onEnter, onInside: opts.onInside,
      };
      t.obj = fx.marker(t.x, t.z, t.color, t.icon, { radius: opts.radius || 1.4, height: opts.height ?? 5.5, beamOpacity: opts.beamOpacity });
      if (opts.sign) { t.sign = fx.sign(opts.sign[0], opts.sign[1], t.color, opts.signW || 7); t.sign.position.set(t.x, opts.signY || 7.6, t.z); }
      this.triggers.push(t);
      return t;
  }
  _buildTriggers() {
    const P = this.places, mk = (...a) => this._mkTrigger(...a);
    this.tGun = mk('gun', 'shop', P.gunMarker, { label: 'Armería Tornillo', foot: true, r: P.gunMarker.space ? 1.0 : 2.0, radius: P.gunMarker.space ? 0.7 : 1.4, height: P.gunMarker.space ? 1.6 : 5.5, sign: ['ARMERÍA TORNILLO', 'Armas · Munición · Chalecos'], onEnter: () => this._openGunShop() });
    this.tSpray = mk('spray', 'spray', P.sprayMarker, { label: 'La Espuma', needCar: true, r: 5.5, radius: 3.6, height: 4, beamOpacity: 0.4, sign: ['TÚNEL LA ESPUMA', 'Lavado · Cera de color · Discreción'], signY: 10.8, onInside: (tr) => this._sprayInside(tr) });
    this.tSafe = mk('safe', 'safe', P.safeMarker, { label: 'Tu piso', foot: true, r: P.safeMarker.space ? 1.0 : 1.7, radius: P.safeMarker.space ? 0.7 : 1.4, beamOpacity: 0.35, height: P.safeMarker.space ? 1.5 : 4.2, sign: ['PISO DE GAEL', 'Dormir · Guardar'], signW: 3.4, signY: 4.3, onEnter: () => this._saveAtSafehouse(), onInside: () => this._safehouseInside() });
    if (P.safeMarker.door) { const d = P.safeMarker.door; this.tSafe.sign.position.set(d.ox + Math.sin(d.heading) * 0.3, 4.3, d.oz + Math.cos(d.heading) * 0.3); }
    this.tRace = mk('race', 'race', this.raceStart || P.beach, { label: 'Carrera del Malecón', needCar: true, r: 6, radius: 3.8, height: 5, sign: ['CARRERA DEL MALECÓN', 'Entra con un coche'], signY: 7.5, onEnter: () => this._startRace() });
    this.tPollo = mk('pollo', 'delivery', P.pollo, { label: 'Repartos Pollo Sin Frenos', r: 2.2, sign: ['POLLO SIN FRENOS', 'Se buscan repartidores'], signY: 6.5, onEnter: () => this._startDelivery() });
    // story mission marker (moves between contacts)
    this.tStory = mk('story', 'mission', P.m_marisol_safe, { label: 'Misión', r: 2.2, radius: 1.5, height: 6.5, onEnter: () => this._tryStartStory() });
    this.tStory.obj.userData.icon.scale.setScalar(1.9);
    this._placeStoryMarker();
  }
  _placeStoryMarker() {
    const t = this.tStory;
    const m = STORY[this._next()];
    if (!m) { t.hidden = true; t.obj.visible = false; return; }
    const spot = this.places['m_' + m.giver] || this.places.m_marisol;
    t.x = spot.x; t.z = spot.z; t.y = spot.y || 0; t.space = spot.space || null; t.spot = spot; t.r = spot.space ? 1.15 : 2.2;
    t.obj.position.set(t.x, t.y + 0.06, t.z);
    t.label = (CONTACT_NAMES[m.giver] || 'Misión') + ': ' + m.title;
    t.hidden = false;
    t.armed = false;
  }

  // --------------------------------------------------------------------------- shells
  _buildShells() {
    const W = this._W();
    const anchors = [
      [430, 150, 'beach'], [445, -250, 'beach'], [425, 420, 'beach'], [452, 560, 'beach'], [418, -60, 'beach'],
      [-60, 300, 'park'], [-130, 360, 'park'], [-20, 380, 'park'],
      [-400, 404, ''], [-500, 300, ''], [-41, -70, ''], [70, -40, ''], [210, -470, ''], [320, -540, ''],
      [-300, -350, ''], [-470, -500, ''], [200, 200, ''], [300, 40, ''], [-300, 100, ''], [-470, 150, ''],
    ];
    const g = shellGeometry();
    // low metalness (there is no env map to reflect) + warm emissive so it reads as polished gold
    const mat = new THREE.MeshStandardMaterial({ color: 0xffc83a, metalness: 0.3, roughness: 0.32, emissive: 0xb86a00, emissiveIntensity: 0.55, side: THREE.DoubleSide, flatShading: true });
    this.shellMesh = new THREE.InstancedMesh(g, mat, SHELL_COUNT);
    this.shellMesh.name = 'conchas';
    this.shellMesh.count = 0;
    this.shellMesh.frustumCulled = true; // bounding sphere recomputed each frame over the near shells only
    this.shellMesh.castShadow = false;
    this.fx.root.add(this.shellMesh);
    for (let i = 0; i < SHELL_COUNT; i++) {
      const [ax, az, kind] = anchors[i];
      let test;
      if (kind === 'beach') test = (x, z) => (W?.isBeach ? W.isBeach(x, z) : true) && this._free(x, z, 1.2);
      else test = (x, z) => this._free(x, z, 1.1) && !(W?.isRoad?.(x, z)) && this._nearSidewalk(x, z, 3.5);
      const p = this._findSpot(ax, az, test, 70, 1.5);
      const y = (W?.isSidewalk?.(p.x, p.z) ? 0.15 : 0) + 0.95;
      this.shells.push({ id: i, x: p.x, y, z: p.z, found: false, phase: i * 1.7 });
    }
    // halo glow sprites (one draw: points) + sparkles
    const n = SHELL_COUNT * 4;
    this.sparkPos = new Float32Array(n * 3);
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(this.sparkPos, 3).setUsage(THREE.DynamicDrawUsage));
    this.sparkGeo = sg;
    this.sparks = new THREE.Points(sg, new THREE.PointsMaterial({ size: 0.38, map: this.fx.sparkTex, color: 0xffe9a8, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    this.sparks.frustumCulled = false;
    this.sparks.renderOrder = 9;
    this.fx.root.add(this.sparks);
    const hg = new THREE.BufferGeometry();
    this.haloPos = new Float32Array(SHELL_COUNT * 3);
    hg.setAttribute('position', new THREE.BufferAttribute(this.haloPos, 3).setUsage(THREE.DynamicDrawUsage));
    this.haloGeo = hg;
    this.halos = new THREE.Points(hg, new THREE.PointsMaterial({ size: 2.4, map: this.fx.radTex, color: 0xffb627, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending, fog: true }));
    this.halos.frustumCulled = false;
    this.fx.root.add(this.halos);
  }
  _updateShells(dt) {
    const P = this.G.player;
    const pp = P?.vehicle?.position || P?.position;
    const t = this._t;
    const M = this.shellMesh;
    let k = 0;
    for (let i = 0; i < this.shells.length; i++) {
      const s = this.shells[i];
      if (s.found) {
        this.haloPos[i * 3 + 1] = -999;
        for (let j = 0; j < 4; j++) this.sparkPos[(i * 4 + j) * 3 + 1] = -999;
        continue;
      }
      const y = s.y + Math.sin(t * 2 + s.phase) * 0.15;
      const d = pp ? hyp(pp.x - s.x, pp.z - s.z) : 999;
      // only near shells are drawn as meshes (the halo + radar guide the player to the rest)
      if (d < SHELL_DRAW_DIST) {
        _e.set(0.25, t * 1.6 + s.phase, 0); _q.setFromEuler(_e); _s.setScalar(1);
        _v1.set(s.x, y, s.z);
        _m4.compose(_v1, _q, _s); M.setMatrixAt(k, _m4);
        k++;
      }
      this.haloPos[i * 3] = s.x; this.haloPos[i * 3 + 1] = y; this.haloPos[i * 3 + 2] = s.z;
      for (let j = 0; j < 4; j++) {
        const o = (i * 4 + j) * 3;
        if (d > 70) { this.sparkPos[o + 1] = -999; continue; }
        const a = t * (1.3 + j * 0.31) + j * 1.57 + s.phase;
        const r = 0.55 + 0.15 * Math.sin(t * 3 + j);
        this.sparkPos[o] = s.x + Math.cos(a) * r;
        this.sparkPos[o + 1] = y + Math.sin(t * 2.6 + j * 2.1) * 0.45;
        this.sparkPos[o + 2] = s.z + Math.sin(a) * r;
      }
      // collect
      if (pp && this.G.state.phase === 'playing' && P.alive !== false) {
        const rad = P.vehicle ? 3.0 : 1.5;
        if (d < rad && Math.abs((pp.y || 0) - s.y) < 4) this._collectShell(s);
      }
    }
    M.count = k;
    M.visible = k > 0;
    if (k > 0) { M.instanceMatrix.needsUpdate = true; M.computeBoundingSphere?.(); }
    this.sparkGeo.attributes.position.needsUpdate = true;
    this.haloGeo.attributes.position.needsUpdate = true;
  }
  _collectShell(s) {
    const G = this.G;
    s.found = true;
    this.shellsFound.add(s.id);
    const n = this.shellsFound.size;
    this.burst.emit(s.x, s.y, s.z, 40, '#ffd23f', 4, 4);
    this.burst.emit(s.x, s.y, s.z, 16, '#ffffff', 2.5, 5);
    G.audio?.play?.('pickup', { volume: 0.9, pitch: 1.25 });
    G.hud?.notify?.(`Concha dorada {${n}/${SHELL_COUNT}}`, 3000);
    this._earn(100, false);
    if (n === 10) {
      this._earn(2500, false);
      G.hud?.bigMessage?.('¡MEDIA COLECCIÓN!', `10 conchas doradas · +${money(2500)}`, 3000, { noDesat: true });
      G.audio?.play?.('mission');
    } else if (n === SHELL_COUNT) {
      this._earn(10000, false);
      G.hud?.bigMessage?.('TODAS LAS CONCHAS DORADAS', `Coleccionista de Puerto Palmera · +${money(10000)}`, 4500, { noDesat: true });
      G.audio?.play?.('mission');
      G.combat?.give?.('rifle', 120);
      G.hud?.notify?.('Regalo: un Fusil Tormenta te espera en tu inventario', 4000);
    }
    G.events?.emit?.('missions:shell', { id: s.id, count: n });
  }

  // --------------------------------------------------------------------------- stunt jumps
  _buildJumps() {
    const ramps = (this._W()?.ramps || []).map((r, i) => ({ ...r, idx: i }));
    const chosen = JUMP_RAMPS.map((i) => ramps[i]).filter(Boolean).concat(ramps.filter((r) => r.jumpId));
    const tex = canvasTexture(64, 64, (c) => {
      c.fillStyle = '#ffd23f'; c.shadowColor = '#ff9f1c'; c.shadowBlur = 10;
      c.beginPath();
      for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + k * Math.PI / 5, r = k % 2 ? 12 : 28; c.lineTo(32 + Math.cos(a) * r, 32 + Math.sin(a) * r); }
      c.closePath(); c.fill();
    });
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, fog: false });
    this.jumps = chosen.map((r, i) => {
      const id = r.jumpId || 'j' + r.idx;
      const sp = new THREE.Sprite(mat);
      const s = Math.sin(r.heading), c = Math.cos(r.heading);
      sp.position.set(r.x + s * r.length * 0.5, r.height + 2.4, r.z + c * r.length * 0.5);
      sp.scale.setScalar(1.4);
      this.fx.root.add(sp);
      return { id, ramp: r, sprite: sp, n: i };
    });
    this.jumpState = null;
  }
  _updateJumps(dt) {
    const G = this.G, P = G.player, v = P?.vehicle;
    const t = this._t;
    for (const j of this.jumps) {
      const done = this.jumpsDone.has(j.id);
      j.sprite.visible = !done;
      if (!done) { j.sprite.position.y = j.ramp.height + 2.4 + Math.sin(t * 2 + j.n) * 0.25; j.sprite.material.rotation = 0; }
    }
    if (!v || v.air || G.state.phase !== 'playing') { this.jumpState = null; return; }
    const st = this.jumpState;
    if (!st) {
      for (const j of this.jumps) {
        const r = j.ramp, s = Math.sin(r.heading), c = Math.cos(r.heading);
        const dx = v.position.x - r.x, dz = v.position.z - r.z;
        if (dx * dx + dz * dz > 400) continue;
        const lx = dx * c - dz * s, lz = dx * s + dz * c;
        const along = (v.velocity?.x || 0) * s + (v.velocity?.z || 0) * c;
        if (Math.abs(lx) < r.width / 2 + 0.6 && Math.abs(lz) < r.length / 2 + 1.5 && along > 11) {
          this.jumpState = { j, t: 0, air: false, x0: 0, z0: 0, airT: 0, maxY: 0 };
          break;
        }
      }
      return;
    }
    st.t += dt;
    if (!st.air) {
      if (v.airborne) { st.air = true; st.x0 = v.position.x; st.z0 = v.position.z; st.airT = 0; }
      else if (st.t > 1.6) this.jumpState = null;
      return;
    }
    st.airT += dt;
    st.maxY = Math.max(st.maxY, v.y || v.position.y || 0);
    if (!v.airborne || st.airT > 8) {
      const dist = hyp(v.position.x - st.x0, v.position.z - st.z0);
      this.jumpState = null;
      if (st.airT < 0.45 || v.wrecked) return;
      this.data.bestJump = Math.max(this.data.bestJump, Math.round(dist * 10) / 10);
      const dtxt = dist.toFixed(1).replace('.', ',') + ' m · ' + st.airT.toFixed(1).replace('.', ',') + ' s en el aire';
      if (!this.jumpsDone.has(st.j.id)) {
        this.jumpsDone.add(st.j.id);
        const bonus = 500 + Math.round(dist) * 10;
        this._earn(bonus, false);
        G.hud?.bigMessage?.('SALTO DE LEYENDA', `${dtxt} · +${money(bonus)}`, 2800, { noDesat: true, noBars: true, color: '#ffd23f' });
        G.audio?.play?.('mission', { volume: 0.8 });
        G.cameraRig?.shake?.(0.4, 0.4);
        this.burst.emit(v.position.x, (v.position.y || 0) + 1.5, v.position.z, 60, '#ffd23f', 7, 5);
        G.hud?.notify?.(`Saltos de leyenda: {${this.jumpsDone.size}/${this.jumps.length}}`, 3000);
        if (this.jumpsDone.size === this.jumps.length) {
          this._earn(3000, false);
          this._later.push({ t: 3, fn: () => G.hud?.bigMessage?.('¡TODOS LOS SALTOS!', `Especialista de Puerto Palmera · +${money(3000)}`, 3500, { noDesat: true }) });
        }
      } else {
        G.hud?.notify?.(`Salto: ${dtxt}`, 2200);
      }
    }
  }

  // --------------------------------------------------------------------------- race route
  _buildRace() {
    const W = this._W();
    this.raceCps = [];
    this.raceStart = null;
    if (!W?.nodes?.length) return;
    const nodes = W.nodes;
    const byId = new Map(nodes.map((n) => [n.id, n]));
    const bfs = (a, b) => {
      if (a === b) return [a];
      const prev = new Map([[a.id, null]]);
      const q = [a];
      while (q.length) {
        const n = q.shift();
        if (n === b) break;
        for (const id of n.links || []) {
          if (prev.has(id)) continue;
          const m = byId.get(id);
          if (!m) continue;
          prev.set(id, n.id); q.push(m);
        }
      }
      if (!prev.has(b.id)) return null;
      const path = [];
      for (let id = b.id; id !== null && id !== undefined; id = prev.get(id)) path.push(byId.get(id));
      return path.reverse();
    };
    // a loop along the seafront boulevard and back through the art-deco district
    const wps = [[388, -330], [388, -60], [388, 250], [388, 520], [250, 520], [250, 250], [250, -60], [250, -330]];
    const wn = [];
    for (const [x, z] of wps) { const n = W.nearestNode(x, z); if (n && (!wn.length || wn[wn.length - 1] !== n)) wn.push(n); }
    if (wn.length < 3) return;
    let route = [];
    for (let i = 0; i < wn.length; i++) {
      const seg = bfs(wn[i], wn[(i + 1) % wn.length]);
      if (!seg) continue;
      for (const n of seg) if (!route.length || route[route.length - 1] !== n) route.push(n);
    }
    if (route.length > 1 && route[route.length - 1] === route[0]) route.pop();
    // drop nodes that are too close together (keep corners)
    const cps = [];
    for (let i = 0; i < route.length; i++) {
      const n = route[i];
      const last = cps[cps.length - 1];
      if (last && hyp(n.x - last.x, n.z - last.z) < 45) {
        const prv = route[i - 1], nxt = route[(i + 1) % route.length];
        const corner = prv && nxt && ((prv.x === n.x) !== (nxt.x === n.x) || Math.abs((nxt.x - n.x) * (n.z - prv.z) - (nxt.z - n.z) * (n.x - prv.x)) > 50);
        if (!corner) continue;
      }
      cps.push({ x: n.x, z: n.z });
    }
    this.raceCps = cps;
    // start grid: on the road between the last and first checkpoints, ~25 m before the first
    const a = cps[cps.length - 1], b = cps[0];
    const d = hyp(b.x - a.x, b.z - a.z) || 1;
    const k = Math.max(0, (d - 28) / d);
    this.raceStart = { x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k, heading: Math.atan2(b.x - a.x, b.z - a.z) };
    // finish line = start: append it as the last checkpoint
    this.raceCps.push({ x: this.raceStart.x, z: this.raceStart.z, finish: true });
    // shift start marker to the right lane
    const lo = W.laneOffset ?? 3, h = this.raceStart.heading;
    this.raceStart.x += -Math.cos(h) * lo; this.raceStart.z += Math.sin(h) * lo;
  }

  _buildMissionPool() {
    const fx = this.fx;
    this.cpPool = [];
    for (let i = 0; i < 4; i++) {
      const g = fx.marker(0, 0, COL.check, null, { radius: 2.6, height: 9 });
      g.visible = false;
      this.cpPool.push(g);
    }
    // race torus rings (next + following)
    this.ringA = new THREE.Mesh(fx.torusGeo, fx.mat('torus', COL.race));
    this.ringB = new THREE.Mesh(fx.torusGeo, fx.mat('torus', '#ffffff'));
    for (const r of [this.ringA, this.ringB]) { r.visible = false; r.renderOrder = 5; fx.root.add(r); }
    this.ringA.scale.set(6.5, 6.5, 2.2); this.ringB.scale.set(4.5, 4.5, 1.6);
    // air rings (3D gates for aircraft), see _ring()
    this.airRings = [];
    const rg = new THREE.TorusGeometry(1, 0.06, 10, 48);
    for (let i = 0; i < 4; i++) {
      const g = new THREE.Group(), t = new THREE.Mesh(rg, fx.mat('torus', COL.air)), d = new THREE.Mesh(fx.discGeo, fx.mat('disc', COL.air));
      d.rotation.x = Math.PI / 2; d.scale.setScalar(0.96); t.renderOrder = 5; d.renderOrder = 4; g.add(t, d); g.visible = false; g.userData = { t, d }; fx.root.add(g); this.airRings.push(g);
    }
    // overhead target arrows
    this.arrows = [];
    for (let i = 0; i < 8; i++) this.arrows.push(fx.arrow(COL.enemy));
    this.goldArrow = fx.arrow(COL.check);
    // package (briefcase) pickup
    const pk = new THREE.Group();
    const caseMat = new THREE.MeshStandardMaterial({ color: 0x2a1d12, roughness: 0.5, metalness: 0.2, emissive: 0x2de2e6, emissiveIntensity: 0.12 });
    const trim = new THREE.MeshStandardMaterial({ color: 0xd9b45a, metalness: 0.9, roughness: 0.3 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.44, 0.18), caseMat);
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.022, 6, 12, Math.PI), trim);
    handle.position.y = 0.22;
    const lock1 = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.05, 0.2), trim); lock1.position.set(-0.18, 0.15, 0);
    const lock2 = lock1.clone(); lock2.position.x = 0.18;
    pk.add(body, handle, lock1, lock2);
    pk.visible = false;
    fx.root.add(pk);
    this.pkg = pk;
    this.pkgMarker = fx.marker(0, 0, COL.pickup, null, { radius: 1.1, height: 3.5 });
    this.pkgMarker.visible = false;
    // envelope variant uses the same mesh scaled flat
    // Pons's barge, for the end of El prototipo
    this.boat = this._makeBoat();
    this.boat.visible = false;
    fx.root.add(this.boat);
  }
  // La Paciencia, the barge of Amadeo Pons: flat, tired, with a wheelhouse aft. userData.load = what travels under the tarpaulin
  _makeBoat() {
    const g = new THREE.Group(), load = new THREE.Group(), std = (color, roughness = 0.7) => new THREE.MeshStandardMaterial({ color, roughness }), teal = std('#2f7f8f'), cream = std('#e9e2cf'), wood = std('#8a6238', 0.9), dark = std('#1f2a30', 0.3), tarp = std('#4a5a3c', 0.95), crate = std('#c9a66b', 0.9), rust = std('#8a3f22');
    const hull = new THREE.BoxGeometry(3.9, 1.1, 11, 1, 1, 5), p = hull.attributes.position; for (let i = 0; i < p.count; i++) { const k = clamp((p.getZ(i) - 2.6) / 2.9, 0, 1), y = p.getY(i); p.setX(i, p.getX(i) * (1 - k * 0.55) * (y < 0 ? 0.82 : 1)); if (y > 0) p.setY(i, y + k * 0.45); } hull.computeVertexNormals();
    const B = (w, h, d, m, x, y, z, to = g) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.castShadow = true; to.add(o); return o; }, H = new THREE.Mesh(hull, teal); H.position.y = 0.2; H.castShadow = true; g.add(H);
    B(3.92, 0.16, 9.4, rust, 0, -0.12, -0.7); B(3.5, 0.06, 7.2, wood, 0, 0.76, 0.6); for (const s of [-1, 1]) B(0.12, 0.34, 8.4, cream, s * 1.84, 0.92, -0.6); B(2.1, 1.7, 1.9, cream, 0, 1.6, -4); B(2.14, 0.56, 1.5, dark, 0, 1.92, -3.96); B(2.5, 0.12, 2.3, teal, 0, 2.5, -4); B(0.08, 2.2, 0.08, wood, 0, 3.5, -4.3); B(0.24, 0.24, 0.24, new THREE.MeshBasicMaterial({ color: '#ffe0a0' }), 0, 4.6, -4.3);
    const body = new THREE.BoxGeometry(1.95, 1.2, 4.7, 1, 2, 6), q = body.attributes.position; for (let i = 0; i < q.count; i++) { const z = q.getZ(i), y = q.getY(i); if (y > 0.1) { const k = clamp(1.25 - Math.abs(z + 0.2) / 1.7, 0, 1); q.setX(i, q.getX(i) * (0.72 + 0.1 * (1 - k))); q.setY(i, 0.12 + k * 0.5 + Math.sin(z * 9) * 0.02); } else if (y > -0.1) q.setX(i, q.getX(i) * 1.02); } body.computeVertexNormals(); const T = new THREE.Mesh(body, tarp); T.position.set(0, 1.38, 0.9); T.castShadow = true; load.add(T); for (const [x, z, y] of [[-0.5, 0.5, 2.06], [0.35, 0.7, 2.06], [-0.05, 0.6, 2.4]]) B(0.8, 0.32, 0.55, crate, x, y, z, load);
    g.add(load); g.userData.load = load; return g;
  }

  // --------------------------------------------------------------------------- update
  update(dt) {
    if (!this._ready) return;
    const G = this.G;
    this._t += dt;
    const phase = G.state.phase;
    // scheduled callbacks
    for (let i = this._later.length - 1; i >= 0; i--) {
      const l = this._later[i];
      l.t -= dt;
      if (l.t <= 0) { this._later.splice(i, 1); try { l.fn(); } catch (e) { console.error('[missions later]', e); } }
    }
    // intro cutscene (real time, in sync with the HUD subtitle queue)
    const nowMs = performance.now();
    const rdt = Math.min(0.5, Math.max(0, (nowMs - (this._lastMs || nowMs)) / 1000));
    this._lastMs = nowMs;
    this._rdt = rdt;
    if (this.cut) this._updateCut(rdt);
    if (this._seq && phase !== 'paused' && phase !== 'map' && phase !== 'title') {
      let done = true;
      if (this._seq.skipTo && this._seq.t > 0.5 && this._seq.t < this._seq.skipTo && this._missionPressed()) this._seq.t = this._seq.skipTo;
      try { done = this._seq.update(dt); } catch (e) { console.error('[missions seq]', e); }
      if (done) this._endSeq();
    }
    this._updateContacts(dt);
    this._updateShopGuard();
    if (this._retry) this._updateRetry();
    // marker visuals
    this._updateTriggers(dt, phase === 'playing');
    this._updateShells(dt);
    this._updateJumps(dt);
    this.burst.update(dt);
    if (phase === 'playing') {
      if (this.run && !this.cut) { try { this._runUpdate(dt); } catch (e) { console.error('[missions run]', e); this._failStory('Algo ha salido mal'); } }
      if (this.side) { try { this.side.update(dt); } catch (e) { console.error('[missions side]', e); this._endSide(); } }
      this._updateTimer(dt);
    }
    this._animCheckpoints(dt);
    this._updateArrows(dt);
    if (this.choice) this._updateAsk(dt);
    if (this.bench) this.bench.update(dt);
    if (!this.run && !this.side && !this.cut) this._idleObjective();
  }

  _updateTriggers(dt, playing) {
    const G = this.G, P = G.player;
    if (!P) return;
    this._extraT = (this._extraT || 0) - dt;
    if (this._extraT <= 0) { this._extraT = 0.5; this._refreshExtras(); }
    const pp = P.vehicle?.position || P.position;
    const busy = !!(this.run || this.side || this.cut || this._seq);
    const t = this._t;
    const cam = G.camera?.position;
    for (const tr of this.triggers) {
      let show = !tr.hidden;
      if (busy && (tr.kind === 'mission' || tr.kind === 'extra' || tr.kind === 'race' || tr.kind === 'delivery')) show = false;
      // a marker inside a building shows at its door until the player is in that interior
      const away = tr.space && this._W()?.space?.id !== tr.space, dr = away && tr.spot.door;
      tr.mx = dr ? dr.ox : tr.x; tr.mz = dr ? dr.oz : tr.z;
      const d = hyp(pp.x - tr.mx, pp.z - tr.mz);
      tr.obj.position.set(tr.mx, (away ? 0 : tr.y) + 0.06, tr.mz);
      tr.visibleNow = show;
      tr.obj.visible = show && d < MARKER_SHOW_DIST;
      if (tr.sign) tr.sign.visible = show && d < 140;
      // foot-only places (safehouse, gun shop) keep only their ground ring + icon while driving
      if (tr.obj.visible) this.fx.animMarker(tr.obj, t, cam, tr.foot && (!!P.vehicle || !!dr));   // (no column of light in front of a door)
      if (!show) { tr.armed = false; continue; }
      const inside = d < tr.r && !away && !P.vehicle?.air && Math.abs((pp.y || 0) - tr.y) < 3;
      if (!inside) { if (tr.foam) { tr.foam = null; if (G.police?.wanted > 0) G.hud?.notify?.('Sales de la espuma antes de tiempo', 1800); } tr.armed = true; tr._hint = false; tr._h2 = 0; continue; }
      if (!playing || P.alive === false || G.state.uiOpen || this._seq) continue;
      if (tr.onInside) tr.onInside(tr);
      if (!tr.armed) continue;
      if (tr.foot && P.vehicle) { if (!tr._hint) { tr._hint = true; G.hud?.help?.('Bájate del vehículo para entrar', 2500); } continue; }
      if (tr.needCar && !P.vehicle) { if (!tr._hint) { tr._hint = true; G.hud?.help?.('Necesitas un vehículo para esto', 2500); } continue; }
      if (P.vehicle && Math.abs(P.vehicle.speed || 0) > (tr.kind === 'spray' ? 14 : 9)) continue;
      if (tr.confirm) { // asks first: G
        if (!tr._hint) { tr._hint = true; G.hud?.help?.(`Pulsa [${this._k('usar')}] para {${tr.confirm}}`, 5000); }
        if (!G.input?.action?.('interact')) continue;
        G.input.consume?.('interact'); G.hud?.help?.('', 1);
      }
      tr.armed = false;
      try { tr.onEnter?.(tr); } catch (e) { console.error('[missions trigger]', tr.id, e); }
    }
    this._refreshMarkers();
  }
  _refreshMarkers() {
    const list = this.markers;
    list.length = 0;
    for (const tr of this.triggers) {
      if (!tr.visibleNow && this._ready && tr.visibleNow !== undefined) continue;
      if (tr.hidden) continue;
      list.push(tr.radar || (tr.radar = { x: tr.x, z: tr.z, color: tr.color, icon: tr.icon, label: tr.label }));
      const r = tr.radar; r.x = tr.mx ?? tr.x; r.z = tr.mz ?? tr.z; r.label = tr.label;
    }
  }

  // --------------------------------------------------------------------------- idle objective
  _idleObjective() {
    const m = STORY[this._next()];
    let txt;
    if (m) {
      const who = CONTACT_NAMES[m.giver] || 'tu contacto';
      txt = `Ve a ver a {${who}}: la M del radar`;
      this.target = { x: this.tStory.mx ?? this.tStory.x, z: this.tStory.mz ?? this.tStory.z };
    } else {
      const n = this.extras.filter((d) => this.extraDone.has(d.id)).length; // the story is told: what is left to enjoy
      txt = `Punto muerto: {ve adonde quieras} · Encargos ${n}/${this.extras.length} · Conchas ${this.shellsFound.size}/${SHELL_COUNT}`;
      this.target = null;
    }
    if (this.G.police?.wanted > 0) {
      txt = 'Pierde a la policía · escóndete en la {espuma del lavadero} (P)';
      this.target = this.tSpray ? { x: this.tSpray.x, z: this.tSpray.z } : null;
    }
    this.objective = txt;
  }

  // --------------------------------------------------------------------------- helpers
  _earn(n, notify = true) {
    if (!(n > 0)) return;
    this.G.state.money = Math.max(0, (this.G.state.money || 0) + Math.round(n));
    this.data.earned += Math.round(n);
    if (notify) this.G.hud?.notify?.(`+${money(n)}`, 2200);
    this.G.audio?.play?.('cash', { volume: 0.7 });
  }
  _say(lines) {
    const H = this.G.hud;
    let total = 0;
    for (const l of lines) {
      const [who, text, ms0] = l;
      const ms = ms0 || clamp(1500 + text.length * 52, 2200, 7000);
      total += ms / 1000 + 0.28;
      H?.subtitle?.(who, text, ms);
    }
    return total;
  }
  _cutscene(lines, then, opts = {}) {
    const G = this.G;
    const dur = this._say(lines);
    // line schedule (same timing as _say) so the camera can cut on each speaker change
    const sched = [];
    let t0 = 0;
    for (const l of lines) {
      const ms = l[2] || clamp(1500 + l[1].length * 52, 2200, 7000);
      sched.push({ who: l[0], t0, t1: t0 + ms / 1000 });
      t0 += ms / 1000 + 0.28;
    }
    this.cut = { left: dur + 0.3, then, t: 0, sched, line: -1, contact: opts.contact || null, cast: opts.cast || null, pair: opts.pair || false, last: null, at: opts.at || null };
    if (G.state.phase === 'playing') G.setPhase?.('cutscene');
    // a skip key pressed just before the scene started (buffered by input) must not skip it straight away
    G.input?.consume?.('mission');
    G.hud?.help?.('Pulsa Intro para saltar la escena', 3000);
    // face Gael toward the contact for the conversation
    const c = this._contactPed(opts.contact) || (opts.cast && Object.values(opts.cast).find((p) => p && !p.removed && p.alive));
    const P = G.player;
    if (c && P && !P.vehicle) {
      P.heading = Math.atan2(c.position.x - P.position.x, c.position.z - P.position.z);
      if (P.object) P.object.rotation.y = P.heading;
    }
    this._cutShot(0);
  }
  _updateCut(dt) {
    const G = this.G, c = this.cut;
    c.t += dt;
    c.left -= dt;
    const ph = G.state.phase;
    if (ph === 'dead' || ph === 'busted') { this.cut = null; G.cameraRig?.clearCinematic?.(); G.hud?.clearSubtitles?.(true); return; }
    if (ph !== 'cutscene' && ph !== 'playing') return; // paused/map: wait
    // camera: cut to a new angle on each new line
    let li = 0;
    for (let i = 0; i < c.sched.length; i++) if (c.t >= c.sched[i].t0 - 0.05) li = i;
    if (li !== c.line) this._cutShot(li);
    const skip = c.t > 0.6 && (this._missionPressed() || G.input?.pressed?.('Space'));
    if (c.left <= 0 || skip) {
      // the key that skipped the scene must not also jump / skip something else once control returns; any other
      // key pressed in the last moments (F to enter a car, weapon keys) stays buffered and fires on the next frame
      if (skip) { G.hud?.clearSubtitles?.(); G.input?.consume?.('mission', 'jump'); }
      this.cut = null;
      G.cameraRig?.clearCinematic?.();
      G.cameraRig?.snapBehind?.();
      if (G.state.phase === 'cutscene') G.setPhase?.('playing');
      try { c.then?.(); } catch (e) { console.error('[missions cut then]', e); }
    }
  }
  // framed conversation shots: over-the-shoulder on whoever speaks, wide two-shot otherwise
  _cutShot(li) {
    const G = this.G, c = this.cut, rig = G.cameraRig;
    if (!c || !rig?.setCinematic) return;
    c.line = li;
    const P = G.player;
    if (!P) return;
    const pv = P.vehicle, base = P.position.y || 0; // rooftops, interiors
    const a = _v1.set(P.position.x, base + (pv ? 1.25 : 1.55), P.position.z);
    const who = c.sched[li]?.who || '', on = (p) => p && !p.removed && p.alive;
    if (c.pair && c.cast) { // two others talking: over the shoulder of whoever listens, or both of them from the side
      const s = c.cast[who], q = Object.values(c.cast).find((p) => p !== s && on(p)), h = (p) => (p.ai?.seatH ? 1.08 : 1.5) * (p.scale || 1);
      if (on(s) && q) {
        const A = s.position, B = q.position, l = hyp(A.x - B.x, A.z - B.z) || 1, ux = (A.x - B.x) / l, uz = (A.z - B.z) / l, sd = 1;
        if (li === 0) rig.setCinematic(new THREE.Vector3((A.x + B.x) / 2 + uz * 5.2, A.y + 1.5, (A.z + B.z) / 2 - ux * 5.2), new THREE.Vector3((A.x + B.x) / 2, A.y + 1.0, (A.z + B.z) / 2), 40, true);
        else rig.setCinematic(new THREE.Vector3(B.x - ux * 1.1 + uz * 1.0 * sd, B.y + h(q) + 0.22, B.z - uz * 1.1 - ux * 1.0 * sd), new THREE.Vector3(A.x - uz * 0.18, A.y + h(s) - 0.06, A.z + ux * 0.18), 40, true);
        return;
      }
    }
    let ped = this._contactPed(c.contact), speaker = c.contact && CONTACT_SPEAKER[c.contact];
    if (c.cast) { // scene with several people: the shot follows whoever speaks, Gael answers the last one
      const p = c.cast[who];
      if (on(p)) { ped = p; speaker = who; } else if (on(c.last)) ped = c.last; else ped = Object.values(c.cast).find(on) || ped;
      c.last = ped;
    }
    let b;
    if (ped) b = _v2.set(ped.position.x, (ped.position.y || 0) + ((ped.ai?.seatH ? 1.15 : 1.5) * (ped.scale || 1)), ped.position.z);
    else {
      // nobody to talk to: Gael on his phone, frame him from the front
      const h = pv ? pv.heading : (P.heading || 0);
      b = _v2.set(a.x + Math.sin(h) * 3, a.y, a.z + Math.cos(h) * 3);
    }
    const shots = [];
    const ots = (focus, shoulder, side) => {
      const dx = focus.x - shoulder.x, dz = focus.z - shoulder.z, l = hyp(dx, dz) || 1;
      const ux = dx / l, uz = dz / l, sx = uz * side, sz = -ux * side;
      const back = pv && shoulder === a ? 3.2 : 1.45;
      return { pos: new THREE.Vector3(shoulder.x - ux * back * 1.25 + sx * 1.15, shoulder.y + 0.2, shoulder.z - uz * back * 1.25 + sz * 1.15), look: new THREE.Vector3(focus.x - sx * 0.22, focus.y - 0.05, focus.z - sz * 0.22), fov: 38 };   // wide of the shoulder: whoever listens frames the shot, never covers the speaker
    };
    const wide = (side, dist = 4.6, hgt = 1.9) => {
      const mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2;
      const dx = b.x - a.x, dz = b.z - a.z, l = hyp(dx, dz) || 1;
      return { pos: new THREE.Vector3(mx + dz / l * dist * side, base + hgt, mz - dx / l * dist * side), look: new THREE.Vector3(mx, base + 1.35, mz), fov: 46 };
    };
    // alone in the frame, from the side of whoever listens: fits in rooms and doorways where the shoulder shot does not
    const solo = (f, o) => { const h0 = Math.atan2(o.x - f.x, o.z - f.z); for (const [k, d] of [[0.45, 2.1], [-0.45, 2.1], [0.9, 2.0], [-0.9, 2.0], [0.35, 1.45], [-0.35, 1.45], [1.3, 1.8], [-1.3, 1.8]]) shots.push({ pos: new THREE.Vector3(f.x + Math.sin(h0 + k) * d, f.y + 0.06, f.z + Math.cos(h0 + k) * d), look: new THREE.Vector3(f.x, f.y - 0.08, f.z), fov: d < 1.6 ? 46 : 38 }); };
    if (ped && who === HERO) { shots.push(ots(a, b, 1), ots(a, b, -1)); if (!pv) solo(a, b); }
    else if (ped && speaker && who === speaker) { shots.push(ots(b, a, -1), ots(b, a, 1)); solo(b, a); }
    else if (!ped) shots.push({ pos: new THREE.Vector3(b.x, base + 1.7, b.z), look: new THREE.Vector3(a.x, a.y, a.z), fov: 42 });
    const ws = li % 2 ? -1 : 1;
    shots.push(wide(ws), wide(-ws), wide(ws, 6.5, 3.4), { pos: new THREE.Vector3(a.x + 2, base + (G.world?.space ? 2.3 : 6), a.z + (G.world?.space ? 2.5 : 6)), look: new THREE.Vector3(a.x, base + 1.2, a.z), fov: 48 });
    const W = G.world;
    for (const s of shots) {
      if (W?.collideCircle) { const h = W.collideAt(s.pos.x, s.pos.z, 0.35, s.pos.y - 1); if (h?.hit) continue; }
      if (W?.raycast) {
        const d = _v1b.subVectors(s.pos, s.look); const len = d.length();
        const hit = len > 0.1 ? W.raycast(s.look, d.normalize(), len) : null;
        if (hit && hit.dist < len - 0.3 && hit.point?.y > base + 0.15) continue;
        if (W.awningBetween?.(s.look, s.pos)) continue;
        // the listener's head must not hide the speaker, nor a passer-by
        if (this._inFrame(s, ped)) continue;
      }
      rig.setCinematic(s.pos, s.look, s.fov, true);
      return;
    }
    const s = shots[shots.length - 1];
    rig.setCinematic(s.pos, s.look, s.fov, true);
  }
  // somebody who is not in the conversation between the lens and what it looks at
  _inFrame(s, ped) {
    const N = this.G.npcs?.list; if (!N) return false; const dx = s.look.x - s.pos.x, dz = s.look.z - s.pos.z, l = hyp(dx, dz) || 1, ux = dx / l, uz = dz / l;
    for (const p of N) { if (!p || p === ped || p.removed || !p.position || Math.abs((p.position.y || 0) + 1 - s.pos.y) > 2) continue; if (this.cut?.cast && Object.values(this.cut.cast).includes(p)) continue; const x = p.position.x - s.pos.x, z = p.position.z - s.pos.z, f = x * ux + z * uz; if (f > 0 && f < l - 0.4 && Math.abs(x * uz - z * ux) < 0.42) return true; }
    return false;
  }
  _missionPressed() {
    const I = this.G.input;
    const hit = !!(I?.action?.('mission') || I?.padPressed?.has?.(14));
    // during a cutscene A (= jump) also counts as the skip key: the press is used up here, so it cannot make Gael
    // jump the moment the scene hands control back
    if (hit && this.G.state.phase === 'cutscene') I?.consume?.('jump');
    return hit;
  }

  // ------------------------------------------------------------------ fade / credits overlay (own DOM, under the HUD)
  _buildOverlay() {
    if (typeof document === 'undefined') return;
    let el = document.getElementById('sr-msn-fade');
    if (!el) {
      el = document.createElement('div');
      el.id = 'sr-msn-fade';
      el.style.cssText = 'position:fixed;inset:0;background:#000;opacity:0;pointer-events:none;z-index:4;transition:opacity .5s ease;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;color:#fff;font-family:"Barlow Condensed","Arial Narrow",Arial,sans-serif';
      const t = document.createElement('div');
      t.className = 'ct';
      t.style.cssText = 'font:400 clamp(40px,7vw,96px)/1 Anton,Impact,sans-serif;letter-spacing:.05em;color:#f2402f;text-shadow:0 2px 0 #0e1b20;transition:opacity .6s;opacity:0';
      const sub = document.createElement('div');
      sub.className = 'cs';
      sub.style.cssText = 'margin-top:2.2vh;max-width:70vw;font:600 clamp(18px,2.4vw,30px)/1.35 Barlow,"Barlow Condensed",sans-serif;color:#ffe6c7;transition:opacity .6s;opacity:0';
      el.append(t, sub);
      document.body.appendChild(el);
    }
    this._ov = el;
  }
  _fade(to, sec = 0.5) {
    const el = this._ov;
    if (!el) return;
    el.style.transition = `opacity ${sec}s ease`;
    el.style.opacity = String(to);
  }
  _overlayText(title, sub) {
    const el = this._ov;
    if (!el) return;
    const t = el.querySelector('.ct'), s = el.querySelector('.cs');
    if (title !== undefined) { t.textContent = title || ''; t.style.opacity = title ? '1' : '0'; }
    if (sub !== undefined) { s.textContent = sub || ''; s.style.opacity = sub ? '1' : '0'; }
  }

  // ------------------------------------------------------------------ scripted sequences
  _startSeq(seq) {
    if (this._seq) this._endSeq(true);
    this._seq = seq;
    if (this.G.state.phase === 'playing') this.G.setPhase?.('cutscene');
  }
  _endSeq(abort = false) {
    const s = this._seq;
    if (!s) return;
    this._seq = null;
    try { s.finish?.(abort); } catch (e) { console.error('[missions seq finish]', e); }
    this.G.cameraRig?.clearCinematic?.();
    this._fade(0, 0.7);
    this._overlayText('', '');
    if (this.G.state.phase === 'cutscene' && !this.cut) this.G.setPhase?.('playing');
    if (!abort) { try { s.then?.(); } catch (e) { console.error('[missions seq then]', e); } }
  }

  // ------------------------------------------------------------------ contacts standing at their markers
  _contactPed(id) {
    const c = id && this.contacts[id];
    return c && c.ped && !c.ped.removed && c.ped.alive ? c.ped : null;
  }
  _contactHome(id) {
    const P = this.places;
    if (id === 'plomo') {
      const g = P.gunMarker;
      if (g.space) return this._W()?.space?.id === g.space ? { x: g.ped.x, z: g.ped.z, y: g.y, fx: g.x, fz: g.z } : null;
      return this._contactSpot(g.x, g.z, 2.6, g);
    }
    const giver = this._giverFor(id);
    const spot = giver ? (P['m_' + giver] || P.m_marisol) : null;
    if (!spot) return null;
    if (spot.space) { // indoor contact: exact spot, only while the player is in that interior
      if (this._W()?.space?.id !== spot.space) return null;
      const h = spot.heading || 0, q = spot.ped || { x: spot.x + Math.sin(h) * 1.8, z: spot.z + Math.cos(h) * 1.8 };
      return { x: q.x, z: q.z, y: spot.y, fx: spot.x, fz: spot.z };
    }
    return this._contactSpot(spot.x, spot.z, 2.4, spot);
  }
  // giver key whose place contact `id` keeps now: the running mission, the next story mission, or an open extra
  _giverFor(id) {
    if (this.run) return GIVER_CONTACT[this.run.def.giver] === id ? this.run.def.giver : null;
    const m = STORY[this._next()];
    if (m && GIVER_CONTACT[m.giver] === id) return m.giver;
    const d = this.extras.find((q) => GIVER_CONTACT[q.giver] === id && !q.trigger.hidden);
    return d ? d.giver : null;
  }
  _contactSpot(x, z, r, face) {
    const key = x.toFixed(1) + ',' + z.toFixed(1);
    this._cspot = this._cspot || new Map();
    let s = this._cspot.get(key);
    if (s) return s;
    const W = this._W();
    for (let k = 0; k < 12 && !s; k++) {
      const a = k / 12 * TAU + 0.3;
      const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
      if (!this._free(px, pz, 0.6) || W?.isRoad?.(px, pz)) continue;
      if (W?.isSidewalk && !W.isSidewalk(px, pz) && !W.isBeach?.(px, pz)) continue;
      s = { x: px, z: pz, fx: face.x, fz: face.z };
    }
    if (!s) s = { x: x + r, z, fx: face.x, fz: face.z };
    this._cspot.set(key, s);
    return s;
  }
  _updateContacts() {
    const G = this.G, N = G.npcs;
    if (!N?.spawnPed) return;
    const pp = this._ppos();
    const want = {};
    const m = STORY[this._next()];
    if (this.run) {
      const id = GIVER_CONTACT[this.run.def.giver];
      if (id && (this.cut || this.contacts[id]?.ped)) want[id] = true;
    } else if (!this.side) {
      if (m && GIVER_CONTACT[m.giver]) want[GIVER_CONTACT[m.giver]] = true;
      for (const d of this.extras) if (d.giver && !d.trigger.hidden && GIVER_CONTACT[d.giver]) want[GIVER_CONTACT[d.giver]] = true;
    }
    want.plomo = true;
    for (const id of Object.keys(CONTACT_LOOKS)) {
      let c = this.contacts[id];
      const home = want[id] ? this._contactHome(id) : null;
      const d = home ? hyp(pp.x - home.x, pp.z - home.z) : Infinity;
      if (c?.ped) {
        const p = c.ped;
        const gone = p.removed || !p.alive;
        const far = !home || (c.home && ((c.home.y || 0) !== (home.y || 0))) || (c.home && (hyp(c.home.x - home.x, c.home.z - home.z) > 1)) || d > 190 || (this.run && !this.cut && d > 70);
        if (gone || far) {
          if (!p.removed) { p.controller = null; p.persistent = false; if (p.alive) N.remove?.(p); }
          if (!p.alive) c.deadUntilFar = true; // (removed alive = he left the room: he is back next time)
          c.ped = null;
        }
        continue;
      }
      if (!home) continue;
      if (c?.deadUntilFar) { if (d > 150) c.deadUntilFar = false; else continue; }
      if (d > 130 || (this.run && !this.cut)) continue;
      if (G.state.phase !== 'playing' && G.state.phase !== 'cutscene') continue;
      let ped = null;
      try {
        ped = N.spawnPed(home.x, home.z, { y: home.y || 0, kind: 'ped', look: this.contactLook(id), persistent: true, idle: CONTACT_IDLE[id] || 'hang', state: 'idle', heading: Math.atan2(home.fx - home.x, home.fz - home.z) });
      } catch (e) { console.error('[missions contact]', e); }
      if (!ped) continue;
      ped.persistent = true; ped.contact = id; ped.name = CONTACT_SPEAKER[id];
      const H = { x: home.x, z: home.z, y: home.y || 0, fx: home.fx, fz: home.fz };
      ped.controller = (p2) => {
        const P = this.G.player, q = P?.vehicle?.position || P?.position;
        const dh = hyp(p2.position.x - H.x, p2.position.z - H.z);
        p2.ai.move = dh > 0.7 ? { x: H.x, z: H.z, speed: 1.4 } : null;
        if (q && hyp(q.x - p2.position.x, q.z - p2.position.z) < 12) p2.ai.aim = q;
        else p2.ai.aim = { x: H.fx + (H.fx - H.x) * 3, z: H.fz + (H.fz - H.z) * 3 };
      };
      this.contacts[id] = { ped, home: H };
    }
  }
  _removeContacts() {
    const N = this.G.npcs;
    for (const id of Object.keys(this.contacts)) {
      const c = this.contacts[id];
      if (c?.ped && !c.ped.removed) { c.ped.controller = null; c.ped.persistent = false; N?.remove?.(c.ped); }
      delete this.contacts[id];
    }
  }

  // ------------------------------------------------------------------ gun shop safe zone
  _updateShopGuard() {
    const G = this.G, P = G.player;
    const open = !!(G.state.uiOpen && this._inShop);
    if (open && P) {
      P.invuln = Math.max(P.invuln || 0, 0.25);
      // keep hostiles from walking in on the customer
      for (const p of G.npcs?.list || []) {
        if (!p.alive || !p.hostile || p.kind === 'cop') continue;
        if (hyp(p.position.x - P.position.x, p.position.z - P.position.z) < 12 && p.ai) p.ai.fireCd = Math.max(p.ai.fireCd || 0, 0.5);
      }
    }
    if (this._inShop && !G.state.uiOpen) this._inShop = false;
  }

  // ------------------------------------------------------------------ retry after a failed story mission
  _offerRetry(index, def = STORY[index], cp = null) {
    if (!def) return;
    this._retry = { index, def, cp, until: this._t + 20 };
    this._later2(1.4, () => { if (this._retry && this._retry.def === def) this.G.hud?.help?.(cp ? `Pulsa Intro para reintentar desde: ${cp.name}` : 'Pulsa Intro para reintentar la misión', 12000); });
  }
  _updateRetry() {
    const G = this.G, R = this._retry;
    if (this._t > R.until || this.run || this.side || this._seq || (R.index >= 0 && this._next() !== R.index)) { this._retry = null; return; }
    if (G.state.phase !== 'playing' || G.player?.alive === false) return;
    if (!this._missionPressed()) return;
    this._retry = null;
    G.hud?.help?.('', 0);
    this._retryStory(R.index, R.def, R.cp);
  }
  _retryStory(index, def = STORY[index], cp = null) {
    const G = this.G, P = G.player;
    if (!def) return;
    G.interiors?.forceExit?.();
    G.police?.clear?.(true);
    if (cp || def.places) { // the mission puts Gael in his place itself (run.from = the checkpoint)
      this._fade(1, 0.01);
      this._later2(0.15, () => { if (!this._seq) this._fade(0, 0.8); });
      if (P && P.health < 60) P.heal?.(60 - P.health);
      this._launch(def, index, true, cp);
      return;
    }
    const at = def.spot || this.places['m_' + def.giver] || this.places.m_marisol;
    const spot = at.space && at.door ? { x: at.door.ox, z: at.door.oz } : at; // indoor givers: back at the door
    // drop Gael back at the contact (with a car for the missions that start with a drive)
    const needCar = def.needCar;
    const v = P?.vehicle;
    if (v && this._vehOk(v) && !v.air) {
      const rp = this._roadNear(spot.x, spot.z, 40);
      v.position.x = rp.x; v.position.z = rp.z; v.heading = rp.heading || 0; v.object.rotation.y = v.heading; v.velocity.set(0, 0, 0); v.speed = 0; v.y = 0; v.airborne = false;
    } else {
      if (v) P.exitVehicle?.(true);
      const s = this._findSpot(spot.x + 1.5, spot.z + 1.5, (x, z) => this._walkable(x, z), 20, 1);
      P?.position?.set?.(s.x, 0, s.z);
      P?.velocity?.set?.(0, 0, 0);
      if (needCar) {
        const rp = this._roadNear(spot.x, spot.z, 40);
        const car = G.vehicles?.spawn?.('sedan', rp.x, rp.z, rp.heading || 0, { parked: true, locked: false });
        if (car) { car.locked = false; car.persistent = false; }
      }
    }
    G.cameraRig?.snapBehind?.();
    this._fade(1, 0.01);
    this._later2(0.15, () => this._fade(0, 0.8));
    this._launch(def, index, true);
  }
  _later2(sec, fn) { this._later.push({ t: sec, fn }); }

  // y: height of the disc (roofs, helipads); air rings are the business of the mission that draws them
  _cp(i, x, z, color = COL.check, radius = 2.6, y = 0) {
    const g = this.cpPool[i];
    if (!g) return null;
    g.position.set(x, y + 0.07, z);
    g.visible = true;
    const u = g.userData;
    if (u.color !== color) {
      u.color = color;
      const ring = this.fx.mat('ring', color);
      u.ring.material = ring; u.ring2.material = ring;
      u.discMat.color.set(color); u.beamMat.color.set(color);
    }
    u.r = radius; u.ring.scale.setScalar(radius); u.beam.scale.set(radius * 0.92, u.h, radius * 0.92);
    return g;
  }
  _hideCps() { for (const g of this.cpPool) g.visible = false; this.ringA.visible = this.ringB.visible = false; }
  _animCheckpoints() {
    const t = this._t, cam = this.G.camera?.position;
    for (const g of this.cpPool) if (g.visible) this.fx.animMarker(g, t, cam);
    if (this.pkgMarker.visible) this.fx.animMarker(this.pkgMarker, t, cam);
    if (this.pkg.visible) { this.pkg.rotation.y = t * 1.5; this.pkg.position.y = this._pkgY + 1 + Math.sin(t * 2.5) * 0.12; }
    if (this.ringA.visible) { const k = 1 + Math.sin(t * 5) * 0.03; this.ringA.scale.set(6.5 * k, 6.5 * k, 2.2); }
  }
  _updateArrows() {
    const t = this._t;
    const list = this._arrowTargets || [];
    for (let i = 0; i < this.arrows.length; i++) {
      const a = this.arrows[i], tg = list[i];
      if (!tg) { a.visible = false; continue; }
      const pos = tg.position || tg;
      const h = tg.arrowY ?? 3.2;
      a.visible = true;
      a.position.set(pos.x, (pos.y || 0) + h + Math.sin(t * 4 + i) * 0.2, pos.z);
      a.rotation.y = t * 2.5;
      const cam = this.G.camera?.position; if (cam) a.scale.setScalar(clamp(a.position.distanceTo(cam) / 13, 0.35, 1)); // small when he is next to it
    }
    const ga = this.goldArrow, gt = this._goldTarget;
    if (gt) {
      const pos = gt.position || gt;
      ga.visible = true;
      ga.position.set(pos.x, (pos.y || 0) + (gt.arrowY ?? 3.4) + Math.sin(t * 4) * 0.25, pos.z);
      ga.rotation.y = t * 2.5;
    } else ga.visible = false;
  }
  _showPackage(x, z, on = true, flat = false, y = 0) {
    this._pkgY = y;
    this.pkg.visible = on; this.pkgMarker.visible = on;
    if (!on) return;
    this.pkg.position.set(x, y + 1, z);
    this.pkg.scale.set(1, flat ? 0.12 : 1, flat ? 1.6 : 1);
    if (flat) this.pkg.scale.set(0.8, 0.6, 0.2);
    this.pkgMarker.position.set(x, y + 0.06, z);
  }

  _timerStart(sec, label, onOut) {
    this.timer = { left: sec, label, onOut, sync: 0 };
    this.G.hud?.showTimer?.(sec, label);
  }
  _timerStop() { this.timer = null; this.G.hud?.showTimer?.(null); }
  _updateTimer(dt) {
    const T = this.timer;
    if (!T) return;
    T.left -= dt;
    T.sync -= dt;
    if (T.sync <= 0) { T.sync = 1; this.G.hud?.showTimer?.(Math.max(0, T.left)); }
    if (T.left <= 0) {
      const fn = T.onOut;
      this._timerStop();
      try { fn?.(); } catch (e) { console.error('[missions timer]', e); }
    }
  }

  _vehOk(v) { return !!v && !v.wrecked && !v.exploded && !v.removed && !v.sinking && (v.health ?? 1) > 0; }
  _playerIn(v) { return !!v && this.G.player?.vehicle === v; }
  _ppos() { const P = this.G.player; return P?.vehicle?.position || P?.position || { x: 0, z: 0 }; }
  _dist3(a, b) { return hyp(a.x - b.x, (a.y || 0) - (b.y || 0), a.z - b.z); }
  _dist(a, b) { return hyp(a.x - b.x, a.z - b.z); }
  _spawnVeh(type, x, z, heading, opts = {}) {
    const V = this.G.vehicles;
    if (!V?.spawn) return null;
    let v = null;
    try { v = V.spawn(type, x, z, heading, { persistent: true, ...opts }); } catch (e) { console.error('[missions spawn vehicle]', e); }
    if (v) { v.persistent = true; v.missionCar = true; this.run?.vehicles.push(v); this.side?.vehicles?.push(v); }
    return v;
  }
  _spawnPed(x, z, opts = {}) {
    const N = this.G.npcs;
    if (!N?.spawnPed) return null;
    let p = null;
    try { p = N.spawnPed(x, z, { persistent: true, ...opts }); } catch (e) { console.error('[missions spawn ped]', e); }
    if (p) { p.persistent = true; p.missionPed = true; this.run?.peds.push(p); }
    return p;
  }
  _hostile(p) {
    if (!p) return;
    const N = this.G.npcs;
    if (N?._makeHostile) { try { N._makeHostile(p); } catch (e) { p.hostile = true; } }
    else p.hostile = true;
  }

  _weaponTip() {
    if (this._tipWeapon) return;
    this._tipWeapon = true;
    this._later2(4.2, () => this.G.hud?.help?.('Cambia de arma con [Rueda] o [1]-[5]', 4000));
  }
  // a free kerbside parking place near (x, z): world parking spots first, else the curb of the nearest road
  _curbSpot(x, z, radius = 60, preferEast = 0) {
    const W = this._W(), V = this.G.vehicles;
    const taken = (px, pz) => (V?.list || []).some((v) => v && !v.removed && hyp(v.position.x - px, v.position.z - pz) < 5.5);
    let best = null, bd = Infinity;
    for (const s of W?.parkingSpots || []) {
      const d = hyp(s.x - x, s.z - z) + (preferEast && s.x < x ? preferEast : 0);
      if (d > radius + preferEast || d >= bd || W.isWater?.(s.x, s.z) || taken(s.x, s.z)) continue;
      bd = d; best = { x: s.x, z: s.z, heading: s.heading };
    }
    if (best) return best;
    let road = null, rd = Infinity, rt = 0;
    for (const r of W?.roads || []) {
      const vx = r.bx - r.ax, vz = r.bz - r.az, L2 = vx * vx + vz * vz || 1;
      const t = clamp(((x - r.ax) * vx + (z - r.az) * vz) / L2, 0.1, 0.9);
      const d = hyp(r.ax + vx * t - x, r.az + vz * t - z);
      if (d < rd) { rd = d; road = r; rt = t; }
    }
    if (!road || rd > radius) return this._roadNear(x, z, radius);
    const L = hyp(road.bx - road.ax, road.bz - road.az) || 1;
    const dx = (road.bx - road.ax) / L, dz = (road.bz - road.az) / L;
    let cx = road.ax + (road.bx - road.ax) * rt, cz = road.az + (road.bz - road.az) * rt;
    const rx = -dz, rz = dx;
    const side = Math.sign((x - cx) * rx + (z - cz) * rz) || 1;
    const off = (road.width || 12) / 2 - 1.4;
    cx += rx * side * off; cz += rz * side * off;
    return { x: cx, z: cz, heading: side > 0 ? Math.atan2(dx, dz) : Math.atan2(-dx, -dz) };
  }

  // =========================================================================== toolbox for the missions of story2.js
  // Everything here is undone by _cleanupRun, whatever way the mission ends.
  //
  // CHECKPOINTS. this._checkpoint('La caza', data): from now on a failure offers to go on from there. The retry launches the
  // mission again with run.from = { name, data }; its start() must look at run.from and place Gael itself (_goto).
  _checkpoint(name, data = {}) {
    if (!this.run || this.run.cp?.name === name) return;
    this.run.cp = { name, data };
    this.G.hud?.notify?.(`Punto de control: {${name}}`, 2200);
  }
  /** Puts Gael at a place at once: { x, z, y?, heading? } outdoors or an interiors.spot() / club.spot(). Use it under a fade. */
  _goto(s) {
    const G = this.G, P = G.player, I = G.interiors, W = this._W();
    if (!P || !s) return;
    if (P.vehicle) P.exitVehicle?.(true);
    P._enter = null; P.motion = null;
    if (s.space) {
      if (W.space?.id !== s.space) {
        I.forceExit(); P.state = 'foot';
        const [id, floor] = s.space.split('@');
        if (!I.enter(id, { instant: true, floor: floor ?? null })) return;
      }
      P.teleport(s.x, s.y, s.z, s.heading ?? 0);
    } else { I?.forceExit?.(); P.teleport(s.x, s.y || 0, s.z, s.heading ?? 0); }
    G.cameraRig?.snapBehind?.();
  }
  /** Black, fn() (move people, change the hour with { hour }), picture back, then(). { title, sub, hold } writes on the black. */
  _fadeTo(fn, o = {}) {
    const G = this.G, run = this.run, hold = o.hold ?? (o.title ? 2.2 : 0.35);
    const swap = () => { if (seq.b) return; seq.b = 1; if (o.hour !== undefined) G.time.hour = o.hour; try { fn?.(); } catch (e) { console.error('[missions fade]', e); } };
    const seq = {
      t: 0, skipTo: o.title ? 0.5 + hold : undefined,
      update: (dt) => {
        seq.t += dt;
        if (!seq.a) { seq.a = 1; this._fade(1, 0.4); }
        if (seq.t > 0.5 && !seq.b) { swap(); if (o.title) this._overlayText(o.title, o.sub || ''); }
        return seq.t > 0.5 + hold;
      },
      finish: (abort) => { if (!abort) swap(); },
      then: () => { if (this.run === run) o.then?.(); },
    };
    this._startSeq(seq);
  }
  /** Conversation in the middle of a mission. cast: { Olvido: ped, Pons: ped2 }: the camera follows who speaks. Without
   *  cast Gael is on the phone. then() runs when it ends or is skipped. o.pair: the cast talks among itself, Gael only watches. */
  _scene(lines, then, cast = null, o = {}) {
    const run = this.run;
    this.G.hud?.clearSubtitles?.();
    this._cutscene(lines, () => { if (this.run === run) then?.(); }, { cast, pair: o.pair });
  }
  /** Objective place: draws disc i, sets the radar target (the door while the place is inside another building, the lift while it
   *  is on another floor or, with spot.lift, on the roof) and says whether Gael is there. spot = { x, z, y?, space?, door?, lift? }. o: { r, color, i, foot, disc } */
  _goal(s, o = {}) {
    const W = this._W(), sp = W?.space?.id || null, want = s.space || null, pp = this._ppos(), r = o.r ?? (want ? 1.0 : 2.2), i = o.i || 0;
    let q = s;
    if (sp !== want) {
      const R = sp && this.G.interiors.room;
      if (R?.arrive && (want ? want.split('@')[0] === sp.split('@')[0] : s.lift)) { const w = this.G.interiors.toWorld(R.door, R.arrive[0], 0, R.arrive[1]); q = { x: w.x, z: w.z, y: w.y }; } // another floor of this building: the lift
      else { const d = sp ? W.space.door : s.door; if (d) q = { x: d.ox, z: d.oz, y: 0 }; }
    }
    this.target = q;
    if (o.disc !== false) {
      const g = this._cp(i, q.x, q.z, o.color || COL.check, want ? Math.max(0.6, r * 0.8) : r, q.y || 0), u = g?.userData;
      if (u) { u.beam.visible = true; u.beam.scale.y = want ? 2.2 : u.h; }
    }
    return sp === want && this._dist(pp, s) < r + 0.3 && Math.abs((pp.y || 0) - (s.y || 0)) < 2.2 && !(o.foot && this.G.player?.vehicle);
  }
  /** Seats Gael at the controls of v at once (car or aircraft). Use it under a fade. */
  _board(v) {
    const P = this.G.player; if (!P || !v) return false;
    if (P.vehicle) P.exitVehicle?.(true);
    this.G.interiors?.forceExit?.(); P._exit = null; P._enter = null; P.motion = null; P.state = 'foot';
    P.position.set(v.position.x, v.position.y, v.position.z); v.locked = false; v.driver = null; P._finishEnter(v);
    this.G.cameraRig?.snapBehind?.(); return P.vehicle === v;
  }
  /** Text gauge for objectives: ●●●○○ */
  _bar(k, n = 8) { const m = clamp(Math.round(k * n), 0, n); return '●'.repeat(m) + '○'.repeat(n - m); }
  /** Says each line group once per mission. */
  _sayOnce(key, lines) {
    const d = this.run?.data; if (!d) return 0;
    const s = d._said || (d._said = new Set());
    if (s.has(key)) return 0;
    s.add(key); return this._say(lines);
  }
  /** Says it at once: what is still waiting to be said about the previous stage is dropped. */
  _sayNow(lines) { this.G.hud?.clearSubtitles?.(); return this._say(lines); }
  /** A fresh aircraft on a stand ('P1', 'H2', 'valcarcel'...), with nothing else on it. Use it under a fade. */
  _aircraftAt(id, type) {
    const G = this.G, A = G.aircraft, s = A?.standInfo?.(id); if (!s) return null;
    if (G.player.vehicle?.air) G.player.exitVehicle?.(true);
    for (const v of [...A.list]) if (hyp(v.position.x - s.x, v.position.z - s.z) < 11 && Math.abs((v.y || 0) - (s.y || 0)) < 6) G.vehicles.remove(v);
    return this._spawnVeh(type, s.x, s.z, s.heading || 0, { y: s.y || 0, heading: s.heading || 0 });
  }
  /** Name of a control on the device in use, for texts: gas, menos, pedales, tirar, sprint, golpe, claxon, humo, caja, usar, coche, saltar. */
  _k(name) { const d = this.G.input?.device, K = KEYNAMES[name]; return K ? K[d === 'pad' ? 1 : d === 'touch' ? 2 : 0] : name; }
  /** Look of somebody of the cast, for scenes away from his marker (same as contactLook). */
  _looks(id) { return this.contactLook(id); }
  /** Bare hands: Gael puts his guns away. */
  _fists() { this.G.combat?.select?.('fist', true); }

  // PEOPLE. All of these go through ped.controller (cleared by the cleanup).
  /** Runs along points [{ x, z, pause?, line? }]. o: { speed(dist, i) or number, onPoint(i), onEnd() }. Returns { i, done, stop() }. */
  _runPath(ped, pts, o = {}) {
    const R = { i: 0, done: false, wait: 0, stop: () => { if (ped.controller === fn) ped.controller = null; ped.ai.move = null; R.done = true; } };
    const fn = (p, dt = 1 / 60) => {
      if (R.done) { p.ai.move = null; return; }
      if (R.wait > 0) { R.wait -= dt; p.ai.move = null; return; }
      const q = pts[R.i], d = hyp(q.x - p.position.x, q.z - p.position.z);
      if (d < (q.r || 1.1)) {
        o.onPoint?.(R.i, q);
        if (q.pause) R.wait = q.pause;
        if (++R.i >= pts.length) { R.done = true; p.ai.move = null; o.onEnd?.(); }
        return;
      }
      const P = this.G.player.position, sp = typeof o.speed === 'function' ? o.speed(hyp(P.x - p.position.x, P.z - p.position.z), R.i) : o.speed || 1.5;
      const m = p.ai.move || (p.ai.move = {}); m.x = q.x; m.z = q.z; m.speed = sp; p.ai.aim = null;
    };
    ped.controller = fn;
    return R;
  }
  /** Walks next to Gael. o: { near = 1.8, speed = 7 } */
  _follow(ped, o = {}) {
    const near = o.near || 1.8;
    ped.controller = (p) => {
      const q = this.G.player.position, d = hyp(q.x - p.position.x, q.z - p.position.z);
      if (Math.abs(q.y - p.position.y) < 3 && d > near) { const m = p.ai.move || (p.ai.move = {}); m.x = q.x; m.z = q.z; m.speed = clamp(d * 1.5, 1.4, o.speed || 7); p.ai.aim = null; } else { p.ai.move = null; p.ai.aim = q; }
    };
  }
  /** Stays where he is, looking at Gael (or at a point), with a pose of npcs.js ('chat', 'handsUp', 'argue'...). */
  _pose(ped, idle, look = null) {
    if (!ped || ped.removed) return;
    this.G.npcs?.setIdle?.(ped, idle);
    if (look) this.G.npcs?.faceTo?.(ped, look.x, look.z);
  }
  /** Takes a mission person out of the scene. */
  _drop(ped) { if (ped && !ped.removed) { ped.controller = null; if (ped.seat) this.G.npcs?.unseatPed?.(ped); this.G.npcs?.remove?.(ped); } }

  // AIR RINGS. _ring(i, { x, y, z, h }, { r, color }) shows gate i facing heading h; _through(p, r, near) says whether the aircraft of
  // Gael has just passed it (also at high speed: it tests the path since the last call): 1 = through, 2 = missed it by less than
  // `near` metres (only if near is given), 0 = no.
  _ring(i, p, o = {}) {
    const g = this.airRings[i]; if (!g) return;
    if (!p) { g.visible = false; return; }
    const r = o.r || 14, c = o.color || COL.air, u = g.userData;
    g.visible = true; g.position.set(p.x, p.y, p.z); g.rotation.y = p.h || 0;
    const k = o.pulse === false ? 1 : 1 + Math.sin(this._t * 4) * 0.02; g.scale.set(r * k, r * k, r);
    if (u.c !== c) { u.c = c; u.t.material = this.fx.mat('torus', c); u.d.material = this.fx.mat('disc', c); }
    u.d.visible = o.fill !== false;
  }
  _hideRings() { if (this.airRings) for (const g of this.airRings) g.visible = false; if (this.run) this.run.data._rp = null; }
  _through(p, r = 14, near = 0) {
    const q = this._ppos(), D = this.run?.data || {}, a = D._rp, b = { x: q.x, y: (q.y || 0) + 1, z: q.z };
    D._rp = b;
    if (this._dist3(b, p) < r * 0.9) return 1;
    if (!a || this._dist3(a, b) > 60) return 0;
    const nx = Math.sin(p.h || 0), nz = Math.cos(p.h || 0), da = (a.x - p.x) * nx + (a.z - p.z) * nz, db = (b.x - p.x) * nx + (b.z - p.z) * nz;
    if (da * db > 0 || da === db) return 0;
    const t = da / (da - db), x = lerp(a.x, b.x, t), y = lerp(a.y, b.y, t), z = lerp(a.z, b.z, t);
    const d = hyp(x - p.x, y - p.y, z - p.z); return d < r ? 1 : d < near ? 2 : 0;
  }

  // QUESTIONS. A panel with 2 to 4 answers; Gael stands still, the world goes on.
  // _ask({ who, text, options: [{ id, label, sub? }], time?, note?: html, onPick(id) }): id is null when the time runs out.
  // Two answers: left / right (A D, arrows, d-pad, tap). Three or four: up / down + Enter, or 1-4, or tap.
  _ask(o) {
    this._askClose();
    const G = this.G, two = o.options.length === 2, dev = G.input?.device, el = document.createElement('div');
    if (!document.getElementById('sr-ask-css')) {
      const s = document.createElement('style'); s.id = 'sr-ask-css';
      s.textContent = `#sr-ask{position:fixed;z-index:8;left:50%;bottom:max(5vh,env(safe-area-inset-bottom));transform:translateX(-50%);width:min(720px,94vw);font-family:"Barlow Condensed","Arial Narrow",Arial,sans-serif;color:#fff;user-select:none;-webkit-user-select:none}
#sr-ask.hid{visibility:hidden}#sr-ask .bx{background:rgba(14,27,32,.95);border:1px solid rgba(242,64,47,.6);border-radius:14px;padding:12px 18px;box-shadow:0 14px 40px #0008}
#sr-ask .w{color:#e9b44c;font:700 17px/1.1 "Barlow Condensed",Arial,sans-serif;letter-spacing:.08em;text-transform:uppercase}#sr-ask .q{font:600 clamp(16px,1.9vw,22px)/1.2 Barlow,"Barlow Condensed",Arial,sans-serif;margin:3px 0 0}
#sr-ask .op{display:flex;gap:10px;margin-top:10px}#sr-ask .op.v{flex-direction:column;gap:6px}#sr-ask button{flex:1;min-height:48px;border-radius:12px;border:2px solid #ffffff33;background:rgba(14,27,32,.95);color:#fff;font:700 clamp(18px,2.2vw,24px)/1.05 "Barlow Condensed",Arial,sans-serif;letter-spacing:.03em;padding:7px 14px;cursor:pointer;pointer-events:auto;touch-action:manipulation}
#sr-ask button small{display:block;font:500 15px/1.15 Barlow,"Barlow Condensed",Arial,sans-serif;letter-spacing:0;opacity:.8;margin-top:1px}#sr-ask button kbd{font:700 15px/1 "Barlow Condensed",Arial,sans-serif;color:#e9b44c;margin:0 8px}#sr-ask.v{width:min(500px,60vw)}#sr-ask .op.v button{text-align:left;min-height:42px}
body.sr-asking #sr-obj,body.sr-asking #sr-fly,body.sr-asking #sr-timer,body.sr-asking #sr-help,body.sr-asking #sr-prompt,body.sr-asking #sr-weapon,body.sr-asking #touch{visibility:hidden}body.sr-asking #sr-radar,body.sr-asking #sr-purse,body.sr-asking #sr-loc{visibility:hidden}body.sr-asking #sr-sub{left:max(18px,env(safe-area-inset-left))!important;right:auto;bottom:auto!important;top:17vh!important;transform:none!important;width:30vw!important;text-align:left!important;font-size:clamp(15px,1.8vw,21px)!important}
#sr-ask .no{border-color:#ff5a5a99}#sr-ask .yes{border-color:#3ddc8499}#sr-ask button.on{background:#f2402f;border-color:#fff}#sr-ask button.on kbd{color:#fff}
#sr-ask .tb{height:5px;border-radius:3px;background:#ffffff22;margin-top:9px;overflow:hidden}#sr-ask .tb i{display:block;height:100%;background:#e9b44c;transform-origin:0 50%}#sr-ask .tb i.lo{background:#ff5a5a}
#sr-ask-note{position:fixed;z-index:8;right:max(18px,env(safe-area-inset-right));top:max(8vh,54px);width:min(280px,34vw);background:#f3e8cf;color:#2b2118;border-radius:4px;padding:14px 16px 16px;transform:rotate(1.2deg);box-shadow:0 12px 34px #000a;font:600 clamp(14px,1.55vw,18px)/1.28 Barlow,"Barlow Condensed",Arial,sans-serif}
#sr-ask-note h4{margin:0 0 6px;font:400 clamp(17px,2vw,23px)/1 Anton,Impact,sans-serif;color:#c22c1e;letter-spacing:.03em}#sr-ask-note p{margin:0 0 5px}#sr-ask-note s{opacity:.55}#sr-ask-note.hid{visibility:hidden}
@media (max-height:430px){#sr-ask{bottom:6px;width:min(560px,62vw)}#sr-ask .bx{padding:7px 12px}#sr-ask .op{margin-top:6px}#sr-ask.v{left:3vw;transform:none;width:58vw}#sr-ask .op.v{gap:4px}#sr-ask-note{top:56px;padding:9px 11px;width:min(230px,31vw)}}`;
      document.head.append(s);
    }
    el.id = 'sr-ask'; if (!two) el.className = 'v'; document.body.classList.add('sr-asking');
    const esc = (t) => String(t).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
    const kb = (i) => dev === 'touch' ? '' : two ? `<kbd>${i ? '▶' : '◀'}</kbd>` : dev === 'pad' ? '' : `<kbd>${i + 1}</kbd>`;
    el.innerHTML = `<div class="bx">${o.who ? `<div class="w">${esc(o.who)}</div>` : ''}<div class="q">${esc(o.text)}</div>${o.time ? '<div class="tb"><i></i></div>' : ''}</div><div class="op ${two ? '' : 'v'}">` +
      o.options.map((p, i) => `<button type="button" data-i="${i}" class="${two ? (i ? 'yes' : 'no') : ''}">${two && i ? '' : kb(i)}${esc(p.label)}${two && i ? kb(i) : ''}${p.sub ? `<small>${esc(p.sub)}</small>` : ''}</button>`).join('') + '</div>';
    const C = this.choice = { o, el, two, sel: 0, left: o.time || 0, total: o.time || 0, note: null, pf: -1, st: 0, bar: el.querySelector('.tb i'), t: 0 };
    if (o.note) { const n = C.note = document.createElement('div'); n.id = 'sr-ask-note'; n.innerHTML = o.note; document.body.append(n); }
    el.querySelectorAll('button').forEach((b) => b.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); this._askPick(+b.dataset.i); }));
    C.key = (e) => {
      if (this.choice !== C || G.state.phase !== 'playing') return;
      const k = e.code, eat = () => { e.preventDefault(); e.stopImmediatePropagation(); };
      if (k === 'Escape' || k === 'KeyP') return;                                   // pause works
      if (!/^(Arrow|Key[WASDGFMQERTCVH]|Digit|Numpad|Enter|Space|Tab)/.test(k)) return;
      eat(); if (e.repeat) return;
      if (two) { if (k === 'ArrowLeft' || k === 'KeyA') this._askPick(0); else if (k === 'ArrowRight' || k === 'KeyD') this._askPick(1); return; }
      const n = /^(Digit|Numpad)[1-4]$/.test(k) ? +k.slice(-1) - 1 : -1;
      if (n >= 0 && n < o.options.length) this._askPick(n);
      else if (k === 'ArrowUp' || k === 'KeyW') this._askSel(-1); else if (k === 'ArrowDown' || k === 'KeyS') this._askSel(1);
      else if (k === 'Enter' || k === 'NumpadEnter' || k === 'Space') this._askPick(C.sel);
    };
    addEventListener('keydown', C.key, true);
    document.body.append(el);
    G.state.uiOpen = true; G.input?.unlock?.(); G.input?.clearBuffer?.();
    this._askSel(0);
  }
  _askSel(d) {
    const C = this.choice; if (!C || C.two) return;
    const n = C.o.options.length; C.sel = (C.sel + d + n) % n;
    C.el.querySelectorAll('button').forEach((b, i) => b.classList.toggle('on', i === C.sel));
    if (d) this.G.audio?.play?.('tick');
  }
  _askPick(i) {
    const C = this.choice; if (!C || C.t < 0.25 && i !== null) return;            // the press that opened it does not answer it
    const id = i === null ? null : C.o.options[i]?.id;
    this._askClose(); this.G.audio?.play?.('ui', { volume: 0.7 });
    try { C.o.onPick?.(id); } catch (e) { console.error('[missions ask]', e); }
  }
  _askClose() {
    const C = this.choice; if (!C) return;
    this.choice = null; removeEventListener('keydown', C.key, true); C.el.remove(); C.note?.remove(); document.body.classList.remove('sr-asking');
    this.G.state.uiOpen = false; this.G.input?.clearBuffer?.();
    if (this.G.state.phase === 'playing') this.G.input?.lock?.();
  }
  _updateAsk(dt) {
    const C = this.choice, G = this.G, play = G.state.phase === 'playing', In = G.input;
    C.el.classList.toggle('hid', !play); C.note?.classList.toggle('hid', !play);
    if (!play) return;
    G.state.uiOpen = true; C.t += dt;
    if (In && C.pf !== In._frame) { // controller: once per drawn frame
      C.pf = In._frame;
      const ax = In.padRaw?.axes?.[0] || 0, s = Math.abs(ax) > 0.6 ? Math.sign(ax) : 0, B = In.padMenu;
      if (C.two) { if (B?.has(14) || s < 0 && C.st !== s) { C.st = s; this._askPick(0); return; } if (B?.has(15) || s > 0 && C.st !== s) { C.st = s; this._askPick(1); return; } }
      else { if (B?.has(12)) this._askSel(-1); if (B?.has(13)) this._askSel(1); if (B?.has(0)) { this._askPick(C.sel); return; } }
      C.st = s;
    }
    if (C.total) {
      C.left -= dt; const k = Math.max(0, C.left / C.total);
      if (C.bar) { C.bar.style.transform = `scaleX(${k.toFixed(3)})`; C.bar.classList.toggle('lo', k < 0.3); }
      if (C.left <= 0) this._askPick(null);
    }
  }

  /** Credits over live pictures. cards: [{ title, sub, dur?, enter(), shot(t, dt) }]: enter() builds the scene while the screen is
   *  black (move Gael there too: the world streams around him), shot() moves the camera every frame. then() when they end or are
   *  skipped. A card without enter() goes on with the picture of the one before. */
  _credits(cards, then = null) {
    const G = this.G, el = this._ov; let n = -1, t = 0, black = 0.5;
    if (el) { el.style.transition = 'none'; el.style.background = 'rgba(0,0,0,0)'; el.style.opacity = '1'; el.style.justifyContent = 'flex-end'; el.style.paddingBottom = '7.5vh'; el.firstChild.style.fontSize = 'clamp(30px,4.6vw,66px)'; el.lastChild.style.marginTop = '1vh'; el.lastChild.style.fontSize = 'clamp(16px,1.9vw,25px)'; void el.offsetWidth; el.style.boxSizing = 'border-box'; }
    const dim = (k) => { if (el) { el.style.transition = 'background-color .45s ease'; el.style.background = `rgba(0,0,0,${k})`; } }; // the texts stay, only the picture goes dark
    const text = (c) => { this._overlayText(c?.title || '', c?.sub || ''); if (el) for (const q of el.children) q.style.textShadow = c ? '0 2px 14px #000c, 0 0 30px #0009' : ''; };
    const seq = {
      t: 0,
      update: (dt) => {
        seq.t += dt; t += dt;
        if (!seq.a) { seq.a = 1; dim(1); G.hud?.clearSubtitles?.(); }
        if (seq.t > 1.5 && this._missionPressed()) return true;
        const c = cards[n];
        if (black > 0) {
          if ((black -= dt) > 0) return false;
          const q = cards[++n]; if (!q) return true; t = 0;
          try { q.enter?.(); } catch (e) { console.error('[credits]', e); } q.shot?.(0, 0, true); dim(0); this._later2(0.35, () => { if (this._seq === seq && cards[n] === q) text(q); });
          return false;
        }
        c.shot?.(t, dt, false); const dur = c.dur || 5, nx = cards[n + 1];
        if (t > dur - 0.55 && !c.out) { c.out = 1; text(null); if (nx?.enter || !nx) dim(1); }
        if (t > dur) { c.out = 0; black = nx?.enter || !nx ? 0.12 : 0.001; }
        return false;
      },
      finish: () => { for (const c of cards) c.out = 0; text(null); if (el) { el.style.justifyContent = 'center'; el.style.paddingBottom = '0'; el.style.transition = 'none'; el.style.background = '#000'; el.firstChild.style.fontSize = 'clamp(40px,7vw,96px)'; el.lastChild.style.marginTop = '2.2vh'; el.lastChild.style.fontSize = 'clamp(18px,2.4vw,30px)'; } }, then,
    };
    this._startSeq(seq);
  }

  /** Work panel over the picture (class Bench). o: { steps: [{ kind: 'oir'|'ver'|'arranque', title, text, ok?, bad?, lazy?, good(), wrong(k) }],
   *  onStep(i, step), view(dt, bench) every frame, done(), closed() }. The cleanup of the mission closes it. */
  _bench(o) { return (this.bench = new Bench(this, o)); }
  /** Leaves v at a spot { x, z, heading } at once, still and shut. */
  _park(v, s) {
    if (!v || !s) return; const h = s.heading || 0; if (this._playerIn(v)) this.G.player.exitVehicle?.(true);
    v.position.x = s.x; v.position.z = s.z; v.heading = h; if (v.object) v.object.rotation.y = h; v.velocity?.set?.(0, 0, 0); v.speed = 0; v.y = 0; v.airborne = v.flipped = v.sleep = false; v.tiltX = v.tiltZ = 0; v.parked = true; v.locked = false;
  }
  /** The old Tronador of Gael's father: the home car, or another like it if that one is scrap. It is not cleared away while the job lasts. */
  _tronador() {
    const V = this.G.vehicles; let v = V?.homeCar; if (!this._vehOk(v)) { V?._spawnHomeCar?.(); v = V?.homeCar; }
    if (this._vehOk(v)) { v.persistent = true; this.run?.vehicles.push(v); return v; }
    const p = this._curbSpot(this.places.m_marisol_safe.x, this.places.m_marisol_safe.z, 50); return this._spawnVeh('muscle', p.x, p.z, p.heading || 0, { parked: true, locked: false, color: '#b3122e' });
  }
  /** The prototype, the same car in every mission that has it: silent, white, with the Candela inside. */
  _prototype(x, z, heading, o = {}) {
    const v = this._spawnVeh('centella', x, z, heading, { color: '#e9ecef', locked: false, ...o }); if (!v) return null;
    v.name = v.model = 'Candela'; v.fuel = 100; v.arrowY = 2.2; this._silent(v); return v;
  }
  /** The Aldana engine in any car, with the close gearbox it needs: the electric cars it hides in have one gear. */
  _silent(v) { const T = this.G.tuning; if (T?.swapEngine?.(v, 'candela', true)) T.install(v, 'gearbox', 3); }
  /** The rule of the Candela: 0..1, how near its third piston is to seizing (at 8.200). It heats while the needle is near the red line, or above
   *  some 170 km/h in any gear, and cools when he lifts. Call it every frame with the car; o: { from: 0.9 (part of the red line where it starts), rise: 7 s, fall: 5 s }. */
  _candela(v, dt, o = {}) {
    const D = this.run?.data; if (!D || !v) return 0; const q = this.G.vehicles.dash?.(v), k = Math.max(q?.redline ? q.rpm / q.redline : 0, Math.abs(v.speed || 0) / 52), from = o.from ?? 0.9, over = clamp((k - from) / (1 - from), 0, 1);
    D.heat = clamp((D.heat || 0) + (over > 0 ? (0.35 + 0.65 * over) * dt / (o.rise || 7) : -dt / (o.fall || 5)), 0, 1);
    if (D.heat > 0.6 && (D.knock = (D.knock || 0) - dt) <= 0) { D.knock = 1.05 - D.heat * 0.7; this.G.audio?.play?.('tick', { volume: 0.35 + D.heat * 0.4, pitch: 0.4 }); }
    return D.heat;
  }
  /** Somebody of the cast appears at a spot and talks to Gael; he is gone when the mission ends. o: { who: more people { name: ped }, idle }. */
  _meet(key, at, lines, then, o = {}) {
    const name = this.castName(key), pp = this._ppos(), p = this._spawnPed(at.x, at.z, { kind: 'ped', look: this.contactLook(key), idle: o.idle || 'stand', y: at.y, heading: Math.atan2(pp.x - at.x, pp.z - at.z) });
    if (p) { p.controller = () => {}; this.run.data.met = (this.run.data.met || []).concat(p); }
    this._scene(lines, then, p ? { [name]: p, ...o.who } : o.who || null); return p;
  }
  /** Sets a car with a driver of its own after Gael (on), or lets it go with the traffic again. */
  _tail(v, on = true) {
    if (!this._vehOk(v) || v.driver !== 'ai') return; const A = v.ai;
    if (on) { A.mode = 'chase'; A.target = this.G.player?.vehicle || this.G.player; } else if (A.mode !== 'traffic') { A.mode = 'traffic'; A.target = null; A.path = null; A.from = undefined; }
  }
  /** A place on a lane some metres from p, for cars that turn up: { x, z, heading, from, to }. */
  _laneSpot(p, near, far) {
    const W = this._W(); let q = null; for (let k = 0; k < 30 && !q; k++) { const r = W?.randomRoadPoint?.(p, far); if (!r) continue; const x = r.laneX ?? r.x, z = r.laneZ ?? r.z, d = hyp(x - p.x, z - p.z); if (d > near && d < far && !W.isWater?.(x, z)) q = { ...r, x, z }; }
    return q || { ...this._roadNear(p.x + near, p.z, far) };
  }
  /** A car of Los Cromados with somebody at the wheel. */
  _chrome(type, s, o = {}) {
    const v = this._spawnVeh(type, s.x, s.z, s.heading || 0, { driver: 'ai', color: '#c9ced6', aiMode: 'traffic', ...o }); if (v) { v.arrowY = 3; if (s.from !== undefined) { v.ai.from = s.from; v.ai.to = s.to; v.ai.next = null; } } return v;
  }
  /** Fire at points { x, y, z, k } (k = size): flames, embers, smoke, and burns for whoever stands in it. Every frame while it lasts. */
  _burn(pts, dt) {
    const V = this.G.vehicles, P = this.G.player, D = this.run?.data; if (!V?._flameP || !D) return; const rate = this.G.settings?.quality === 'low' ? 9 : 20, R = Math.random; D.scorch = (D.scorch || 0) - dt;
    for (const q of pts) {
      q.a = (q.a || 0) + dt * rate;
      while (q.a > 1) { q.a--; const a = R() * TAU, r = R() * 0.55 * q.k, x = q.x + Math.cos(a) * r, z = q.z + Math.sin(a) * r; V._flameP(x, q.y + 0.1, z, (R() - 0.5) * 0.5, (1.3 + R() * 1.4) * q.k, (R() - 0.5) * 0.5, 0.45 + R() * 0.45, 0.85 * q.k, 0.3 * q.k); if (R() < 0.1) V._ember(x, q.y + 0.6, z); if (R() < 0.16) V.smoke.spawn(x, q.y + 1.2 * q.k, z, (R() - 0.5) * 0.5, 1.3 + R(), (R() - 0.5) * 0.5, 1.8 + R(), 0.6 * q.k, 2.2 * q.k, 0.05, 0.045, 0.04, 0.6, 0.16, 0.15, 0.15, -0.5, 0.6); }
      if (P?.alive && !P.vehicle && D.scorch <= 0 && hyp(P.position.x - q.x, P.position.z - q.z) < 0.75 * q.k && Math.abs(P.position.y - q.y) < 1.6) { D.scorch = 0.45; P.damage?.(6, { type: 'fire', position: q }); }
    }
  }

  // --------------------------------------------------------------------------- story flow
  _tryStartStory() {
    const G = this.G;
    if (this.run || this.side || this.cut) return;
    if (G.intro?.active) { this.tStory.armed = true; return; }
    if (G.police?.wanted > 0) { G.hud?.help?.('Pierde a la policía antes de empezar una misión', 3000); this.tStory.armed = true; return; }
    { const i = this._next(); this._offerKept(STORY[i], i); }
  }
  // a mission left half way: from the beginning, or from where it went wrong
  _offerKept(def, index) {
    const cp = def && this._kept.get(def.id);
    if (!cp) { this._launch(def, index, false); return; }
    this._ask({ who: def.title, text: 'Esto ya lo dejaste a medias. ¿Por dónde seguimos?', options: [{ id: 'new', label: 'Desde el principio' }, { id: 'cp', label: 'Seguir', sub: cp.name }], onPick: (id) => {
      if (this.run || this.side) return;
      if (id === 'cp') this._retryStory(index, def, cp); else { this._kept.delete(def.id); this._launch(def, index, false); }
    } });
  }
  // ---- registry for missions that live in other modules (js/story2.js, called from its init)
  // def: { id, title, giver, reward, needCar?, spot? } · impl(M, run) -> { intro: [[speaker, text, ms?]], start(), update(dt),
  // cleanup?() }, exactly like the _m_* methods here (M = this module: use its helpers, finish with M._passStory(reward,
  // lines) / M._failStory(reason)). Giver places: M.addGiver(key, spot, { name, speaker, look }).
  // The place in the story comes from CAMPAIGN; an id that is not there becomes an optional job. def.diary: its page of the diary.
  addStory(def, impl) {
    const i = CAMPAIGN.indexOf(def.id); def.impl = impl;
    if (i < 0) { this.addExtra(def, impl); return; }
    if (STORY[i].impl) return;
    Object.assign(STORY[i], def);
    if (this._ready) this._placeStoryMarker();
  }
  _impl(def) { return def.impl || this.impls[def.id] || (this['_m_' + def.id] ? (M, run) => M['_m_' + def.id](run) : null); }
  /** Index of the next job that exists, from i on (default: where the story is). */
  _next(i = this.storyIndex) { while (i < STORY.length && !this._impl(STORY[i])) i++; return i; }
  _act(i) { let t = ''; for (const [a, n] of ACTS) if (i >= a) t = n; return t; }
  /** Titles of the 28 jobs by save index, for the title screen. */
  titles() { return STORY.map((m) => m.title); }
  /** Gael's diary: [title, text] for each job, by save index. Show the first `storyIndex`. */
  diary() { const F = this.G.vida?.flags || {}; return STORY.map((m) => [m.title, typeof m.diary === 'function' ? m.diary(F) : m.diary || '']); }
  // Optional jobs, playable in any order: own marker, saved by id in `extra`. Extra def fields: spot (interiors.spot() or
  // { x, z }), label, when?() -> bool (unlock condition), foot?, needCar?, repeat? (stays after being completed).
  addExtra(def, impl) {
    if (this.extras.some((m) => m.id === def.id)) return;
    def.impl = impl; this.extras.push(def);
    const spot = def.spot || this.places['m_' + def.giver];
    def.trigger = this._mkTrigger('x_' + def.id, 'extra', spot, { label: def.label || def.title, foot: def.foot, confirm: def.confirm, r: 2.2, radius: 1.5, height: 5.5, onEnter: (t) => this._startExtra(def, t) });
  }
  /** Look of anybody of the cast by internal key ('marisol', 'valcarcel', 'dalia', 'cromado'...). */
  contactLook(k) {
    try { const L = this.G.npcs?.castLook?.(k); if (L) return L; } catch (e) { console.warn('[missions look]', k, e); }
    return (CAST_LOOKS[k] || CONTACT_LOOKS[k])?.();
  }
  castName(k) { return CAST[k] || k; }
  addGiver(key, spot, o = {}) {
    this.places['m_' + key] = spot;
    CONTACT_NAMES[key] = o.name || key;
    if (o.look) { CONTACT_LOOKS[key] = typeof o.look === 'function' ? o.look : () => baseLook(o.look); GIVER_CONTACT[key] = key; CONTACT_SPEAKER[key] = o.speaker || o.name; if (o.idle) CONTACT_IDLE[key] = o.idle; }
    else if (o.contact) GIVER_CONTACT[key] = o.contact;
  }
  _startExtra(def, t) {
    if (this.run || this.side || this.cut || this.G.intro?.active) { if (t) t.armed = true; return; }
    if (this.G.police?.wanted > 0) { this.G.hud?.help?.('Pierde a la policía antes de empezar un encargo', 3000); if (t) t.armed = true; return; }
    this._offerKept(def, -1);
  }
  _refreshExtras() {
    for (const d of this.extras) {
      let ok = !(this.extraDone.has(d.id) && !d.repeat);
      try { if (ok && d.when) ok = !!d.when(); } catch (e) { ok = false; }
      d.trigger.hidden = !ok;
    }
  }
  _startStory(index, skipIntro = false) { return this._launch(STORY[index], index, skipIntro); }
  // index -1 = extra job
  _launch(def, index, skipIntro = false, from = null) {
    const G = this.G;
    if (!def) return false;
    this._abortAll(true);
    const impl = this._impl(def);
    if (!impl) return false;
    if (index < 0) this._fists();
    const run = this.run = { index, extra: index < 0, def, t: 0, stage: '', vehicles: [], peds: [], data: {}, update: null, cleanup: null, from, cp: from, quiet: false, clock: index >= 6 ? { rate: 0.4 } : null };
    const spec = impl(this, run);
    this.run.update = spec.update;
    this.run.cleanup = spec.cleanup;
    this.objective = '';
    this.target = null;
    G.hud?.clearSubtitles?.();
    G.hud?.bigMessage?.(def.title.toUpperCase(), index < 0 ? 'Encargo especial' : `${this._act(index)} · Trabajo ${index + 1} de ${STORY.length}`, 2600, { noDesat: true, noBars: true, color: COL.mission });
    G.audio?.play?.('ui', { volume: 0.6 });
    G.events?.emit?.('mission:start', { index, id: def.id, title: def.title });
    const go = () => { if (this.run === run) { const g = run.data.guests; if (g) this._later2(0.55, () => { for (const p of g) this._drop(p); }); try { spec.start(); } catch (e) { console.error('[missions start]', e); } } };
    this._retry = null;
    if (skipIntro || !spec.intro?.length) go();
    else this._cutscene(spec.intro, go, { contact: GIVER_CONTACT[def.giver], cast: spec.guests ? this._introCast(def, spec.guests, run) : null });
    return true;
  }
  // people who come to the briefing with the giver: beside him, on the free side. They leave under the first fade of the mission
  _introCast(def, guests, run) {
    const c = this._contactPed(GIVER_CONTACT[def.giver]); if (!c) return null;
    const cast = { [CONTACT_SPEAKER[GIVER_CONTACT[def.giver]] || def.giver]: c }, P = this._ppos(), W = this._W(), l = hyp(P.x - c.position.x, P.z - c.position.z) || 1, ux = (P.x - c.position.x) / l, uz = (P.z - c.position.z) / l; let i = 0;
    for (const name in guests) {
      let s = null; for (const k of [1.25, -1.25, 1.7, -1.7, 2.2, -2.2]) { const x = c.position.x + uz * k * (1 + i * 0.6) + ux * 0.35, z = c.position.z - ux * k * (1 + i * 0.6) + uz * 0.35; if (!W?.collideAt?.(x, z, 0.4, c.position.y).hit) { s = { x, z }; break; } }
      if (!s) continue; i++;
      const p = this._spawnPed(s.x, s.z, { y: c.position.y, heading: Math.atan2(P.x - s.x, P.z - s.z), ...guests[name]() }); if (p) { cast[name] = p; this.G.npcs.faceTo?.(p, P.x, P.z); }
    }
    run.data.guests = Object.keys(guests).map((n) => cast[n]).filter(Boolean); return cast;
  }
  _runUpdate(dt) {
    const r = this.run;
    r.t += dt;
    if (r.quiet) { const Q = this.G.police; if (Q?.calls?.length) Q.calls.length = 0; if (Q?.wanted > 0) Q.clear?.(true); } // fights that belong to the mission call nobody
    r.update?.(dt);
    // missions with a sky of their own hold the clock: run.clock = { rate, to } (rate 1 = the usual hour every 30 s, never past `to`)
    const K = this.run === r && r.clock; if (K) { const T = this.G.time; T.hour -= dt * T.daySpeed * (1 - K.rate); if (K.to !== undefined && T.hour > K.to) T.hour = K.to; if (T.hour < 0) T.hour += 24; }
  }
  _cleanupRun() {
    const r = this.run;
    if (!r) return;
    try { r.cleanup?.(); } catch (e) { console.error('[missions cleanup]', e); }
    for (const v of r.vehicles) { if (!v) continue; v.persistent = false; v.missionCar = false; if (v.ai && v.driver === 'ai' && v.ai.mode !== 'traffic' && v.ai.mode !== 'park') { v.ai.mode = 'traffic'; v.ai.path = null; v.ai.from = undefined; } }
    for (const p of r.data.met || []) this._drop(p);
    for (const p of r.peds) { if (p && !p.removed) { p.persistent = false; p.missionPed = false; if (p.controller) p.controller = null; } }
    this._timerStop();
    this._hideCps();
    this._showPackage(0, 0, false);
    this._arrowTargets = null;
    this._goldTarget = null;
    this._hideRings();
    this._askClose(); this.bench?.close();
    if (r.cam) this.G.cameraRig?.clearCinematic?.();
    this.boat.visible = false;
    this.target = null;
    this.objective = '';
    this.run = null;
    if (this.cut) { this.cut = null; this.G.cameraRig?.clearCinematic?.(); if (this.G.state.phase === 'cutscene') this.G.setPhase?.('playing'); }
  }
  // opts: { done: false } leaves a repeatable extra open (no tick in the progress), { title }
  _passStory(reward, lines = [], sub, opts = {}) {
    const G = this.G, r = this.run;
    if (!r) return;
    const def = r.def;
    this._cleanupRun();
    this._kept.delete(def.id);
    this.storyIndex = Math.max(this.storyIndex, r.index + 1);
    this.data.missions = Math.max(this.data.missions, this.storyIndex);
    if (r.extra && opts.done !== false) this.extraDone.add(def.id);
    this._earn(reward, false);
    this._retry = null;
    G.hud?.clearSubtitles?.();
    G.hud?.bigMessage?.(opts.title || 'TRABAJO HECHO', (sub || def.title) + (reward > 0 && !/\+\$/.test(sub || '') ? ` · +${money(reward)}` : ''), 4200, { noDesat: true });
    G.audio?.play?.('mission');
    if (lines.length) this._later2(1.2, () => this._say(lines));
    this._placeStoryMarker();
    // autosave right away (progress + reward), before the next mission can possibly start
    let saved = false;
    try { G.save?.(); saved = true; } catch (e) { console.error('[missions autosave]', e); }
    G.events?.emit?.('mission:passed', { index: r.index, id: def.id, reward });
    const expect = this.storyIndex;
    this._later2(4.5, () => {
      if (G.state.phase !== 'playing') return;
      if (saved) G.hud?.notify?.('Progreso guardado automáticamente', 2200);
      // stale if the player already started the next job
      if (r.extra || this.run || this.cut || this._seq || this.storyIndex !== expect) return;
      const nxt = STORY[this._next()];
      if (nxt) G.hud?.notify?.(`Te espera {${CONTACT_NAMES[nxt.giver] || 'alguien'}}: ${nxt.title}`, 4200);
    });
  }
  _failStory(reason, deferred = false) {
    const G = this.G, r = this.run;
    if (!r) return;
    const def0 = r.def;
    this._cleanupRun();
    if (r.cp) this._kept.set(def0.id, r.cp);
    G.hud?.clearSubtitles?.();
    this.data.fails++;
    this._placeStoryMarker();
    G.events?.emit?.('mission:failed', { index: r.index, id: r.def.id, reason });
    if (deferred) { this._pendingFail = reason; this._pendingRetry = r; return; }
    G.hud?.bigMessage?.('ENCARGO FALLIDO', reason, 4000);
    G.audio?.play?.('fail');
    this._offerRetry(r.index, def0, r.cp);
  }
  _onPlayerDown(kind) {
    const reason = kind === 'busted' ? 'Te han arrestado' : 'Has caído';
    if (this.cut) { this.cut = null; this.G.hud?.clearSubtitles?.(); }
    this.G.cameraRig?.clearCinematic?.();
    if (this._seq) this._endSeq(true);
    const kept = this._retry; this._retry = null;
    if (this.run) this._failStory(reason, true);
    else if (kept) { this._pendingFail = reason; this._pendingRetry = kept; }   // the job had failed a moment before: the offer waits for him to wake up
    if (this.side) { const s = this.side; this._endSide(); this._pendingFail = this._pendingFail || (s.name + ': ' + (kind === 'busted' ? 'arrestado' : 'has caído')); }
    this.jumpState = null;
  }
  _onRespawned() {
    const G = this.G;
    // re-arm triggers so the player does not instantly retrigger where he respawns
    for (const t of this.triggers) t.armed = false;
    if (this._pendingFail) {
      const r = this._pendingFail, idx = this._pendingRetry;
      this._pendingFail = null; this._pendingRetry = undefined;
      this._later2(0.6, () => {
        G.hud?.bigMessage?.('ENCARGO FALLIDO', r, 3800); G.audio?.play?.('fail', { volume: 0.6 });
        if (idx !== undefined) this._offerRetry(idx.index, idx.def, idx.cp);
      });
    }
  }
  _abortAll(silent) {
    if (this.run) this._cleanupRun(); else { this._askClose(); this.bench?.close(); }
    if (this.side) this._endSide();
    if (this._seq) this._endSeq(true);
    this._retry = null;
    if (this.cut) { this.cut = null; this.G.hud?.clearSubtitles?.(); this.G.cameraRig?.clearCinematic?.(); }
    if (!silent) this.G.hud?.notify?.('Actividad cancelada', 2000);
  }

  // =========================================================================== THE STORY · Act I, "Ralentí"
  // 0 · La pieza: the Tronador of Gael's father, sick, to Berta's before she closes. Pressed hard it chokes
  _m_vuelta(run) {
    const G = this.G, P = this.places, dest = this._along(P.garage, 0, 4); let car = null, heat = 0.15, choke = 0, cough = 4, stage = '', gone = 0;
    return {
      intro: [
        ['Nadia', 'Seis años. Tres postales. Las tres de barcos.'],
        ['Gael', 'Era lo que había en el quiosco.'],
        ['Nadia', 'Enséñamela, anda. Lo que llevas en el bolsillo desde que has llegado.'],
        ['Nadia', 'Esa eme la hacía tu padre.'],
        ['Gael', 'Mira el otro lado. Efe, cero seis. Fundida en junio. De este año.'],
        ['Nadia', 'Eso no lo tiene que mirar una con tres grúas. Lo tiene que mirar Berta.'],
        ['Gael', '¿Sigue cerrando cuando le da la gana?'],
        ['Nadia', 'Y hoy le va a dar pronto. Llévale el coche de tu padre. Con él delante no te puede cerrar la puerta.'],
      ],
      start: () => {
        car = this._tronador(); if (!car) { this._failStory('El Tronador no está donde estaba'); return; }
        if (!this._playerIn(car) && this._dist(car.position, P.m_marisol_safe) > 45) this._park(car, this._curbSpot(P.m_marisol_safe.x, P.m_marisol_safe.z, 50));
        car.arrowY = 2.6; car.locked = false; if (car.health < 700) car.health = 700; if (car.fuel !== undefined && car.fuel < 20) car.fuel = 20;
        const w = G.tuning?.build?.(car)?.wear; if (w) { w.plugs = 0.95; w.filter = Math.max(w.filter || 0, 0.7); }
        this._timerStart(170, 'BERTA CIERRA', () => this._failStory('Berta ha bajado la persiana. Ni siquiera ha mirado a los lados')); stage = 'va';
      },
      update: (dt) => {
        if (stage !== 'va') return;
        if (!this._vehOk(car)) { this._failStory('Seis años parado y lo has roto en una mañana'); return; }
        if (!this._playerIn(car)) { this._hideCps(); this.objective = 'Sube al {Tronador} de tu padre'; this.target = car.position; this._goldTarget = car; return; }
        this._goldTarget = null; const sp = Math.abs(car.speed || 0), f = { x: car.position.x + Math.sin(car.heading) * car.length * 0.42, z: car.position.z + Math.cos(car.heading) * car.length * 0.42 };
        heat = clamp(heat + (sp > 21 ? (0.35 + (sp - 21) / 12) * dt * 0.16 : -dt * 0.075), 0, 1);
        if ((cough -= dt) <= 0) { cough = 2.2 + Math.random() * 4 * (1.2 - heat); car.velocity.multiplyScalar(0.94 - heat * 0.08); G.audio?.play?.('clunk', { position: car.position, volume: 0.4 + heat * 0.4, pitch: 0.7 }); G.vehicles.smoke?.spawn?.(car.position.x * 2 - f.x, 0.5, car.position.z * 2 - f.z, 0, 0.8, 0, 1.6, 0.5, 1.8, 0.1, 0.1, 0.11, 0.6, 0.3, 0.3, 0.32, -0.4, 0.6); }
        if (choke <= 0 && heat >= 1) { choke = 2.6; heat = 0.5; G.audio?.play?.('fail', { volume: 0.3 }); this._sayOnce('cala', [['Gael', 'Vale. A tu ritmo, viejo.']]); }
        if (choke > 0) { choke -= dt; car.velocity.multiplyScalar(Math.max(0, 1 - dt * 1.7)); if (Math.random() < dt * 14) G.vehicles.smoke?.spawn?.(f.x, car.y + 0.95, f.z, 0, 1.6, 0, 1.7, 0.4, 2.2, 0.8, 0.82, 0.84, 0.5, 0.8, 0.82, 0.84, -0.6, 0.6); }
        gone += sp * dt; if (run.t > 9 && gone > 90 && sp > 6) this._sayOnce('tose', [['Gael', 'Tose en segunda. Y en tercera. En cuarta reza.']]);
        this._cp(0, dest.x, dest.z, COL.check, 3.2); this.target = dest; this.objective = `${choke > 0 ? 'Se ahoga: {dale aire}' : 'Llega al {Taller Quintana} sin forzar el motor'} · Agobio ${this._bar(heat, 6)}`;
        if (this._dist(car.position, dest) < 6 && sp < 4) {
          stage = 'fin'; this._timerStop(); this._hideCps(); car.velocity.set(0, 0, 0);
          this._meet('tito', this._byWing(car), [
            ['Berta', 'Estás flaco.'],
            ['Gael', 'Te he traído una cosa.'],
            ['Berta', 'Ya la he oído. Dos calles antes de que llegaras.'],
            ['Gael', 'El coche no, Berta. Esto.'],
            ['Berta', 'Medio segundo. No tengo las gafas.'],
            ['Gael', 'Las llevas colgando.'],
            ['Berta', 'Entonces empezamos por el coche. Déjalo ahí. Y lo otro guárdatelo, que se oxida.'],
          ], () => this._fadeTo(() => this._park(car, this._garageBay()), { then: () => this._passStory(run.def.reward, [
            ['Nadia', '¿Qué te ha dicho?'], ['Gael', 'Que estoy flaco.'], ['Nadia', 'Uy. Entonces es grave.'],
          ]) }));
        }
      },
      cleanup: () => { this._goldTarget = null; },
    };
  }
  /** Beside the front wing of a car, on the side that is free: where somebody talks to whoever is at the wheel. */
  _byWing(v, f = 0.9) { const s = Math.sin(v.heading), c = Math.cos(v.heading), r = v.width / 2 + 0.75; for (const k of [r, -r]) { const x = v.position.x + s * f + c * k, z = v.position.z + c * f - s * k; if (this._free(x, z, 0.35)) return { x, z }; } return this._findSpot(v.position.x + s * (v.length / 2 + 1.2), v.position.z + c * (v.length / 2 + 1.2), (x, z) => this._free(x, z, 0.5), 8, 1); }
  /** Where a car is worked on in front of Taller Quintana. */
  _garageBay() { const g = this.places.garage, s = this._along(g, -5.5, -5.6); return { x: s.x, z: s.z, heading: g.heading || 0 }; }

  // 1 · Arranque en frío: the bonnet of the Tronador. Find the cylinder that misses by ear, close the gap of its plug by eye, wake it up
  _m_frio(run) {
    const G = this.G, V = G.vehicles, bay = this._garageBay(), s = Math.sin(bay.heading), c = Math.cos(bay.heading); let car = null, stage = '', t = 0;
    const at = (f, r, y = 0) => ({ x: bay.x + s * f + c * r, y, z: bay.z + c * f - s * r }), key = this._k('capo');
    const go = (q) => { stage = run.stage = q; t = 0; };
    // vehicles.js answers to the same key at any bonnet: whichever sees it first moves the lid
    const lid = (open) => {
      const p = at(car.length / 2 + 0.75, 0), near = this._goal(p, { r: 1.5, foot: true }); this.target = p; this._goldTarget = null;
      this.objective = `Ponte delante del {Tronador} y ${open ? 'abre' : 'cierra'} el capó con ${key}`;
      if (near && !!car.hoodUp !== open && G.input?.action?.('interact')) { G.input.consume?.('interact'); V.toggleHood(car, open); }
      return !!car.hoodUp === open && (open ? car.hood > 0.7 : !(car.hood > 0.05));
    };
    // the picture behind the panel: over the wing, into the bay. The engine there turns at the pace of the panel
    const view = (dt, B) => {
      const k = B.s.kind, on = k === 'oir' || k === 'arranque' && B.crank <= 0, h = V.hoodCam(car); if (on !== !!car.engineOn) V.startEngine(car, on);
      if (on) { car.rpm = k === 'oir' ? 760 + Math.sin(B.t * 9) * 90 : B.rpm; car.revIn = clamp((car.rpm - 700) / 4600, 0, 1); }
      if (h) { const sh = on ? Math.sin(B.t * 31) * 0.0025 : 0; run.cam = 1; h.position.y += sh - 0.12; h.look.y -= 0.74; G.cameraRig?.setCinematic?.(h.position, h.look, 40); }
    };
    return {
      intro: [
        ['Berta', '¿Has comido?'],
        ['Gael', 'Berta. La pieza.'],
        ['Berta', 'La pieza no va a ir a ningún sitio. Y ese coche, tampoco.'],
        ['Gael', '¿Desde cuándo falla?'],
        ['Berta', 'Desde que nadie le habla. Lo arranco los domingos. A veces quiere.'],
        ['Berta', 'Venga, ábrelo y dime qué oyes. Yo hoy tengo los oídos ocupados.'],
      ],
      start: () => {
        car = this._tronador(); if (!car) { this._failStory('El Tronador no está en el taller'); return; }
        this._park(car, bay); car.arrowY = 2.4; car.playerUsed = car.missionLock = true; if (car.health < 1000) car.health = 1000; const w = G.tuning?.build?.(car)?.wear; if (w) w.plugs = 0.95; go('abre');
      },
      update: (dt) => {
        t += dt; if (!stage || stage === 'fin') return; if (!this._vehOk(car)) { this._failStory('El coche de tu padre se merecía otra cosa'); return; }
        if (stage === 'abre') { if (t > 0.6 && lid(true)) { go('mano'); this._hideCps(); this.target = null; this.objective = ''; this._work(run, car, at, view, () => { run.cam = 0; G.cameraRig?.clearCinematic?.(); go('pregunta'); }); } }
        else if (stage === 'pregunta') {
          go('habla'); const b = this._contactPed('tito'), cast = b ? { Berta: b } : null;
          this._scene([
            ['Berta', 'Sigues torciendo la cabeza para escuchar.'],
            ['Gael', 'Se oye mejor.'],
            ['Berta', 'Ya. Eso decía él.'],
            ['Berta', 'Seis años, niño. ¿Tan caro está el sello?'],
          ], () => this._ask({ who: 'Berta', text: 'Berta se limpia las manos con un trapo limpio. ¿Qué le dices?', options: [
            { id: 'calla', label: 'Turnos de noche.', sub: 'Y mirar al motor' }, { id: 'verdad', label: 'Me dejé el soplete encendido.', sub: 'Decirlo de una vez' },
          ], onPick: (id) => {
            const F = G.vida?.flags, R = G.vida?.rel, yes = id === 'verdad'; if (F) F.frio = yes ? 'verdad' : 'calla'; if (R) R.tito = (R.tito || 0) + (yes ? 2 : 1);
            this._scene(yes ? [
              ['Gael', 'Me dejé el soplete encendido, Berta. No te escribía porque no sabía cómo se pone eso en una postal.'],
              ['Berta', 'Gael…'],
              ['Gael', '¿Qué?'],
              ['Berta', 'Que cierres el capó. Que entra polvo.'],
            ] : [
              ['Gael', 'Turnos de noche.'],
              ['Berta', 'Seis años de turnos de noche.'],
              ['Gael', 'Los barcos no duermen.'],
              ['Berta', 'Ni tú, por la cara. Cierra el capó, anda.'],
            ], () => go('cierra'), cast);
          } }), cast);
        } else if (stage === 'cierra') {
          if (t > 0.6 && lid(false)) {
            go('fin'); this._hideCps(); this.target = null; this.objective = ''; const b = this._contactPed('tito');
            this._scene([
              ['Berta', 'Trae eso.'],
              ['Berta', 'La eme la dibuja cualquiera. Esa mella no se copia. El punzón se le cayó a tu padre al suelo en el noventa y ocho.'],
              ['Gael', 'El punzón se quemó con todo lo demás.'],
              ['Berta', 'Eso puse yo en la lista del seguro.'],
              ['Gael', '¿Y quién lo tiene, entonces?'],
              ['Berta', 'Nadia te busca. Tiene un coche que recoger. Toma, la carraca del diez.'],
              ['Gael', 'La del diez no se presta.'],
              ['Berta', 'Pues no me la devuelvas.'],
            ], () => this._passStory(run.def.reward, [['Gael', 'Arranca a la primera. No me acordaba de que sabía hacer esto.']], 'El Tronador vuelve a andar'), b ? { Berta: b } : null);
          }
        }
      },
      cleanup: () => { if (car) { car.missionLock = false; car.parked = false; car.revIn = 0; if (car.engineOn) V.startEngine(car, true, 6); } },
    };
  }
  // the three jobs under the bonnet; at(forward, right, y) = points around the car
  _work(run, car, at, view, done) {
    const G = this.G, P = G.player, light = (n) => { const e = G.vehicles.engineOf(car); if (e) ENGINES.highlightPart(e, n, '#ffc83a', 0.8); }, say = (L) => this._sayNow(L), L = car.length / 2, q = at(L + 0.95, -0.85), b = this._contactPed('tito');
    P.teleport(q.x, 0, q.z, Math.atan2(car.position.x - q.x, car.position.z - q.z)); if (b) { const w = at(L - 1.6, car.width / 2 + 0.7); b.controller = () => {}; b.position.x = w.x; b.position.z = w.z; this._pose(b, 'armsCrossed', car.position); } let miss = 0;
    this._bench({ view, done, closed: () => light(null), onStep: (i) => light(i < 2 ? 'plugs' : 'block'), steps: [
      { kind: 'oir', title: 'ESCUCHAR', text: 'Son ocho y trabajan siete y medio. Acerca el destornillador a cada cilindro y busca el que falla.', ok: 'Es éste', bad: 4, lazy: 1,
        good: () => say([['Gael', 'El cinco. Se salta la mitad de los turnos.'], ['Berta', 'Hay sindicatos más formales.']]),
        wrong: (k) => say([k === 1 ? ['Berta', 'Ése es vago, pero viene todos los días. Escucha otra vez.'] : [['Berta', 'Ése está más sano que tú.'], ['Berta', 'No lo busques con los ojos.'], ['Berta', 'Frío. Y no lo digo por el motor.']][miss++ % 3]]) },
      { kind: 'ver', title: 'MIRAR', text: 'La bujía del cinco tiene los electrodos abiertos. Ciérralos hasta que la galga entre justa.', ok: 'Pasar la galga',
        good: () => { say([['Gael', 'Justa. Ni baila ni aprieta.']]); G.tuning.service(car, 'plugs'); },
        wrong: (k) => say([k < 0 ? ['Berta', 'Ahí no entra ni un suspiro. Ábrela un pelo.'] : ['Berta', 'Baila. Ciérrala más. Nueve décimas, no «a ojo».']]) },
      { kind: 'arranque', title: 'ARRANCAR', text: 'Está frío. Mantenlo vivo con toques cortos de gas, en la zona verde, hasta que coja temperatura.',
        good: () => say([['Berta', 'Mira. Todavía sabe.']]), wrong: (k) => say([k > 0 ? ['Berta', 'Lo has ahogado. Es un motor, no una discusión.'] : ['Berta', 'Se te ha dormido. Un poco de cariño con ese pie.']]) },
    ] });
  }

  // 2 · Recuperación: a car nobody has paid, on the beach. It makes no sound, and somebody else wants it back
  _m_entrega(run) {
    const G = this.G, P = this.places, spot = this._curbSpot(392, 96, 70, 30), drop = this._along(P.port, 6, -3.8); let car = null, stage = '', t = 0, tail = null, clear = 0, lost = false;
    const go = (s) => { stage = run.stage = s; t = 0; };
    return {
      intro: [
        ['Nadia', 'Un coche. Cuatro letras sin pagar. La financiera lo quiere en mi depósito antes de cenar.'],
        ['Gael', '¿Y tus grúas?'],
        ['Nadia', 'Una está en la cuneta. La otra ha ido a buscarla.'],
        ['Nadia', 'Esto es la orden y esto es la copia de la llave. Es todo legal, así que no pongas esa cara, que lo estropeas.'],
        ['Gael', '¿Qué dice el dueño?'],
        ['Nadia', 'Que su coche es especial. Lo dicen todos. Éste, además, se puso a llorar.'],
      ],
      start: () => {
        car = this._spawnVeh('centella', spot.x, spot.z, spot.heading || 0, { parked: true, locked: false, color: '#7a2f1d' }); if (!car) { this._failStory('Alguien ha pagado las letras'); return; }
        car.arrowY = 2.4; car.name = car.model = 'Aldana Alba'; car.fuel = 90; this._silent(car); const slot = (G.vehicles?.spots || []).find((q) => hyp(q.x - spot.x, q.z - spot.z) < 0.6); if (slot && !slot.v) slot.v = car; go('coge'); // its kerb slot is taken
      },
      update: (dt) => {
        t += dt; if (!stage || stage === 'fin') return; if (!this._vehOk(car)) { this._failStory('Ahora debe cuatro letras y un coche'); return; }
        const inCar = this._playerIn(car), pp = this._ppos(), W = G.police?.wanted || 0;
        if (stage === 'coge') {
          this.objective = 'Recoge el {Aldana Alba} aparcado junto a la playa'; this.target = car.position; this._goldTarget = car;
          if (inCar) { go('anda'); this._goldTarget = null; this._say([['Gael', 'No arranca.'], ['Nadia', '¿Cómo que no arranca?'], ['Gael', 'Espera. Sí. Lleva un rato arrancado.']]); }
          return;
        }
        if (!inCar) { this.objective = 'Vuelve al {Aldana Alba}'; this.target = car.position; this._goldTarget = car; this._hideCps(); if (this._dist(pp, car.position) > 160) this._failStory('El coche ha aparecido en la puerta de su dueño. Lavado'); return; }
        this._goldTarget = null; this._cp(0, drop.x, drop.z, COL.check, 3.4); this.target = drop;
        if (stage === 'anda' && t > 9 && Math.abs(car.speed) > 6) { go('aviso'); G.police?.setWanted?.(1); this._say([['Central', 'Aviso de robo en el paseo de la playa. El propietario está muy afectado.'], ['Nadia', 'La orden la tengo yo aquí, en la mano. Qué tonta. No dejes que te paren, que tardan horas en leerla.']]); }
        else if (stage === 'aviso' && W === 0 && t > 4) { go('plata'); tail = this._chrome('sports', this._laneSpot(pp, 60, 130)); if (tail) { tail.ai.cruise = 16; this._tail(tail); } this._say([['Gael', 'Nadia. ¿Tu financiera tiene coches plateados?'], ['Nadia', 'Mi financiera tiene un señor con bigote.'], ['Gael', 'Pues me siguen dos en uno. Y no llevan bigote.']]); }
        else if (stage === 'plata') {
          const d = this._vehOk(tail) ? this._dist(tail.position, car.position) : 999; if (tail && !lost) { this._arrowTargets = [tail]; clear = d > 105 ? clear + dt : 0; if (d < 999 && t < 46) this._tail(tail); if (clear > 3 || t > 60 || d === 999) { lost = true; this._arrowTargets = null; this._tail(tail, false); this._say([['Gael', 'Se han quedado atrás. No querían chocar. Querían ver quién conducía.']]); } } else lost = true;
        }
        const dmg = Math.round((car.health ?? 1000) / 10), chased = stage === 'plata' && !lost;
        this.objective = W > 0 ? `Pierde a la {patrulla} antes de entregarlo · Estado ${dmg}%` : chased ? `Que no te sigan al depósito: {deja atrás el coche plateado} · Estado ${dmg}%` : `Lleva el coche al depósito de {Grúas Ferrer}, en el puerto · Estado ${dmg}%`;
        if (this._dist(car.position, drop) < 6.5) {
          if (W > 0 || chased) { this._sayOnce('nopuedes', [['Nadia', 'Aquí no me traigas público. Da otra vuelta.']]); return; }
          if (Math.abs(car.speed || 0) < 4) {
            const k = clamp((car.health ?? 1000) / 1000, 0.5, 1), pay = Math.round(run.def.reward * k / 10) * 10; go('fin'); this._hideCps(); car.velocity.set(0, 0, 0);
            this._meet('marisol', this._findSpot(drop.x + 2.6, drop.z + 2.4, (x, z) => this._free(x, z, 0.5), 8, 1), [
              ['Nadia', k > 0.93 ? 'Entero. Qué raro es verte trabajar bien, ya no me acordaba.' : 'Las abolladuras las pongo en «estado de origen».'],
              ['Nadia', 'Apágalo, que gasta.'],
              ['Gael', 'Está encendido. Pon la mano.'],
              ['Nadia', '…¿Qué has oído ahí dentro?'],
              ['Gael', 'El reloj del salpicadero.'],
              ['Gael', 'Y el motor va relleno de resina. No se puede abrir sin partirlo. Alguien no quiere que lo miren.'],
              ['Nadia', 'En los papeles pone Aldana Motor. Ésos no esconden nada. Ésos ponen vallas de seis metros.'],
            ], () => this._fadeTo(() => { G.player?.exitVehicle?.(true); G.vehicles.remove(car); }, { then: () => this._passStory(pay, [['Nadia', 'Berta pregunta por ti. Bueno, pregunta por la carraca.']], `Coche recuperado al ${Math.round(k * 100)}% · +${money(pay)}`) }));
          }
        }
      },
      cleanup: () => { this._goldTarget = null; this._arrowTargets = null; },
    };
  }

  // 3 · Tres facturas: three clients with the same impossible engine. Each one lies; the lie can be seen. The third one runs
  _m_cobros(run) {
    const G = this.G, P = this.places, walk = (x, z) => this._walkable(x, z);
    const C = [
      { name: 'Onofre', car: 'taxi', arch: 'worker', pay: 400, at: this._findSpot(P.hospital.x + 16, P.hospital.z, walk, 40), hello: [['Onofre', '¿La factura del taller? Claro. Si es que el coche es una maravilla. Nuevo, de marzo.']], ask: '«Lo estrené yo, se lo juro por el taxímetro». ¿Qué no encaja?',
        opts: [['a', 'El cuentakilómetros: 212.000'], ['b', 'El ambientador, sin abrir'], ['c', 'Las ruedas, recién puestas']], ok: 'a', yes: [['Onofre', 'Vale. Usado. Y me dijeron: «el motor va de regalo, no lo abra».'], ['Gael', '¿Y no preguntó?'], ['Onofre', 'Gasto cuatro euros a la semana, hombre. Como para preguntar.']], no: [['Onofre', 'Si no se fía, le pago la mitad y tan amigos.']] },
      { name: 'Puri', car: 'van', color: '#ffb6c9', arch: 'elder', female: true, pay: 300, at: this._findSpot(398, 200, walk, 50), hello: [['Puri', '¿Del taller de Berta? Ay, hijo. Yo a la furgoneta le echo gasolina y le hablo bien. Nada más.']], ask: '«Al motor no me he acercado en la vida». ¿Qué no encaja?',
        opts: [['a', 'La música de los helados, a medio volumen'], ['b', 'La grasa que tiene debajo de las uñas'], ['c', 'El cartel de «Hoy no hay turrón»']], ok: 'b', yes: [['Puri', 'Una noche lo abrí. Como no lo oía, pensé que se me había caído por el camino.'], ['Gael', '¿Y qué vio?'], ['Puri', 'Una eme. En cada tornillo. Y volví a cerrar, que me pareció una casa ajena.']], no: [['Puri', 'Toma, la mitad, que la otra mitad es de vainilla y todavía no la he vendido.']] },
      { name: 'Quique', car: 'compact', arch: 'casual', pay: 500, run: true, at: this._findSpot(P.park.x + 10, P.park.z + 12, walk, 40), hello: [['Gael', '¿Quique Bermejo?'], ['Quique', 'Quique es mi hermano. Se ha ido. Hace nada. Corriendo. Así, mira.']] },
    ];
    let left = [0, 1, 2], got = 0, chase = null, ct = 0, busy = false, stage = '', paid = 0;
    const settle = (q, k) => { left = left.filter((n) => C[n] !== q); got++; paid += k; this._earn(k); };
    // he turns to a side when a wall is near, zigzags and tires
    const flee = (ped) => {
      const p = G.player?.position || ped.position; let dx = ped.position.x - p.x, dz = ped.position.z - p.z; const l = hyp(dx, dz) || 1, w = Math.sin(this._t * 0.9 + ped.id) * 0.6; dx /= l; dz /= l;
      let ax = dx * Math.cos(w) - dz * Math.sin(w), az = dx * Math.sin(w) + dz * Math.cos(w); if (G.world?.collideCircle?.(ped.position.x + ax * 3, ped.position.z + az * 3, 0.6)?.hit) [ax, az] = [-az, ax];
      const m = ped.ai.move || (ped.ai.move = {}); m.x = ped.position.x + ax * 6; m.z = ped.position.z + az * 6; m.speed = 5.4 * clamp(1 - ct / 60, 0.7, 1); ped.ai.aim = null;
    };
    return {
      intro: [
        ['Berta', 'Tres facturas. Los tres vinieron por lo mismo: que el coche no suena.'],
        ['Gael', '¿Y qué les arreglaste?'],
        ['Berta', 'Nada. Les cobré el rato. Todavía me duele el rato.'],
        ['Gael', 'Es el mismo motor que el de ayer.'],
        ['Berta', 'Yo no he dicho eso.'],
        ['Berta', 'Cada uno me contó cómo lo había conseguido, y los tres me mintieron. Cóbrales. Y fíjate en las manos, no en la boca.'],
      ],
      start: () => {
        for (const q of C) {
          q.ped = this._spawnPed(q.at.x, q.at.z, { kind: 'ped', arch: q.arch, idle: 'stand', look: G.npcs?.makeLook?.(q.arch, q.female ? { female: true, shirt: '#f7d9e3' } : { female: false }) }); if (q.ped) q.ped.controller = (p) => { p.ai.move = null; p.ai.aim = this._dist(this._ppos(), p.position) < 12 ? G.player?.position : null; };
          const k = this._curbSpot(q.at.x, q.at.z, 45); q.v = this._spawnVeh(q.car, k.x, k.z, k.heading || 0, { parked: true, locked: true, color: q.color }); this._silent(q.v);
        }
        stage = 'ronda';
      },
      update: (dt) => {
        const pp = this._ppos(); if (busy || stage === 'fin' || !stage) return;
        if (chase) {
          const p = chase.ped; ct += dt; if (p.removed) { this._failStory('Quique ha doblado la esquina y la siguiente también'); return; } this._arrowTargets = [p]; this.target = p.position; this.objective = 'Alcanza a {Quique} o córtale el paso';
          const d = this._dist(pp, p.position), down = !p.alive || p.bodyOn || p.state === 'knocked' || p.state === 'dying' || p.health < (p.maxHealth || 70) * 0.75, tired = ct > 5 && d < 1.7 && !G.player.vehicle;
          if (down || tired) {
            const q = chase; chase = null; this._arrowTargets = null; if (!p.alive) { this._failStory('Era una factura de quinientos euros, Gael'); return; } p.controller = () => {}; settle(q, q.pay); this._pose(p, down ? 'stand' : 'handsUp', pp);
            this._say([['Quique', '¡Que lo devuelvo! ¡Pero la gasolina que no he gastado no me la pueden cobrar!'], ['Gael', '¿Quién te lo vendió?'], ['Quique', 'Un sitio con moqueta. Aldana Ocasión. Me dieron café.']]);
          } else if (d > 140 && ct > 4) this._failStory('Quique corre mejor de lo que miente');
          return;
        }
        if (stage === 'vuelta') {
          const q = C[1]; if (!q.ped?.alive) { this._failStory('Puri ya no puede contártelo'); return; } this.objective = 'Vuelve un momento con {Puri}'; if (!this._goal({ x: q.at.x, z: q.at.z }, { r: 2.6, foot: true })) return;
          stage = 'fin'; this._hideCps(); const cast = { Puri: q.ped };
          this._scene([['Puri', '¿Se te ha olvidado algo?'], ['Gael', '¿Le corre mucho, la furgoneta?'], ['Puri', 'En la cuesta la pongo a tope. Tú no sabes lo que es eso, sin ruido. Es como caerse, pero hacia delante.']], () => this._ask({ who: 'Puri', text: 'Todos los motores chillan antes de romperse. El de Puri, no.', options: [
            { id: 'calla', label: 'Nada. Que venda mucho.', sub: 'No tienes pruebas de nada' }, { id: 'cuenta', label: 'No la ponga a tope nunca más.', sub: 'Y explicarle por qué' }], onPick: (id) => {
            const F = G.vida?.flags, yes = id === 'cuenta'; if (F) F.cobros = yes ? 'cuenta' : 'calla'; if (yes && G.vida?.rel) G.vida.rel.tito = (G.vida.rel.tito || 0) + 1;
            this._scene(yes ? [['Gael', 'Ese motor no avisa. Un día va a parar, y usted va a estar en la cuesta.'], ['Puri', '¿Y a quién se lo digo yo?'], ['Gael', 'A Berta. Dígale que va de mi parte. Que no le cobre el rato.'], ['Puri', 'Se me ha derretido el pistacho entero, escuchándote.']]
              : [['Gael', 'Nada. Que venda mucho.'], ['Puri', 'Toma, un polo de limón. Que tienes tú más cara de avería que la furgoneta.']], () => this._passStory(run.def.reward, [
              ['Gael', 'Los tres del mismo sitio, Berta. Aldana Ocasión.'], ['Berta', 'Te dejo, que tengo las manos llenas de aceite.'], ['Gael', 'Te he oído lavártelas.'],
            ], `Tres facturas · +${money(run.def.reward + paid)}`), cast);
          } }), cast);
          return;
        }
        if (!left.length) { stage = 'vuelta'; this._later2(3.5, () => { if (this.run === run) this._sayOnce('duda', [['Gael', 'Lo de la cuesta. A ver si Puri…']]); }); return; }
        let q = null, nd = Infinity, ci = 0; for (const n of left) { const d = this._dist(pp, C[n].at); this._cp(ci++, C[n].at.x, C[n].at.z, COL.check, 1.6); if (d < nd) { nd = d; q = C[n]; } } for (; ci < this.cpPool.length; ci++) this.cpPool[ci].visible = false;
        this.target = q.at; this.objective = `Cobra a {${q.name}} · ${got}/3`; if (!q.ped?.alive || q.ped.removed) { this._failStory(`${q.name} no va a pagar ya nada a nadie`); return; }
        if (nd > 2.8 || G.player?.vehicle) return;
        busy = true; this._hideCps(); this._scene(q.hello, () => {
          busy = false; if (q.run) { chase = q; ct = 0; q.ped.controller = flee; return; }
          busy = true; this._ask({ who: q.name, text: q.ask, options: q.opts.map(([id, label]) => ({ id, label })), onPick: (id) => { const ok = id === q.ok; this._scene(ok ? q.yes : q.no, () => { busy = false; settle(q, ok ? q.pay : q.pay / 2); }, { [q.name]: q.ped }); } });
        }, { [q.name]: q.ped });
      },
      cleanup: () => { this._arrowTargets = null; for (const q of C) if (q.ped) q.ped.controller = null; },
    };
  }

  // 4 · Cromados: a silver van full of castings, and the car that looks after it. Stop it and look inside
  _m_colas(run) {
    const G = this.G; let van = null, guard = null, stage = '', t = 0, flee = false, wait = 0; const go = (s) => { stage = run.stage = s; t = 0; }, OUT = 250; // health at which it gives up
    return {
      intro: [
        ['Berta', 'De la fundición sale una furgoneta plateada tres veces por semana. Hoy sale la tercera.'],
        ['Gael', '¿La has estado siguiendo?'],
        ['Berta', 'Voy a por el pan a esa hora.'],
        ['Gael', 'La panadería está al otro lado.'],
        ['Berta', 'Es muy buen pan.'],
        ['Berta', 'Son Los Cromados. Párala y mira qué lleva. Tornillo te manda esto, y una bufanda. Póntela.'],
      ],
      start: () => {
        G.combat?.give?.('pistol', G.combat?.has?.('pistol') ? 36 : 72); G.combat?.select?.('pistol');
        G.hud?.notify?.('Tornillo te presta una {pistola}. Desde el coche se dispara con clic izquierdo; embestir también vale', 4600); this._weaponTip();
        van = this._chrome('van', this._laneSpot(this._ppos(), 110, 210)); if (van) { van.health = 700; van.arrowY = 3.6; van.ai.cruise = 15; }
        go('caza'); this._timerStart(180, 'DESCARGA', () => this._failStory('La furgoneta ha descargado. El pan, en cambio, está recién hecho'));
      },
      update: (dt) => {
        t += dt; if (!stage || stage === 'fin') return; if (!van || van.removed) { this._failStory('Has perdido la furgoneta de vista'); return; } const pp = this._ppos(), d = this._dist(pp, van.position);
        if (stage === 'caza') {
          this._arrowTargets = [van]; this.target = van.position;
          if (van.driver === 'ai') { if (d < 60 && !flee) { flee = true; this._say([['Cromado', 'Cromo, llevamos a uno pegado. Con bufanda.'], ['Cromo', 'Aquí no se corre. Aquí se llega. Llega.']]); guard = this._chrome('sports', this._laneSpot(van.position, 40, 110)); } else if (d > 115 && flee) flee = false; van.ai.mode = flee ? 'flee' : 'traffic'; van.ai.target = flee ? G.player?.vehicle || G.player : null; if (!flee && !van.ai.path) van.ai.from = undefined; }
          if (guard && flee) this._tail(guard);
          if (van.health <= OUT || van.bailed || van.driver === null || van.sinking) {
            if (van.exploded || van.sinking) { this._failStory('Lo que hubiera dentro ya no se puede leer'); return; }
            if (van.driver !== null) { const w = G.vehicles._doorWorld?.(van) || van.position; van.driver = null; van.bailed = true; try { G.npcs?.eject?.(w.x, w.z, van, 'ai'); } catch (e) { /* he stays inside */ } }
            van.fuse = -1; van.health = 420; van.missionLock = true; this._timerStop(); this._arrowTargets = null; go('mira'); this._say([['Gael', 'Ya está. A ver qué tiene tanta prisa.']]); return;
          }
          if (d > 450) { this._failStory('La furgoneta se ha escapado'); return; }
          this.objective = `Para la {furgoneta plateada} sin quemarla · Aguanta ${Math.max(0, Math.round((van.health - OUT) / 4.5))}%`; return;
        }
        // the back doors
        van.velocity.multiplyScalar(Math.max(0, 1 - dt * 3)); if (guard && t < 25) this._tail(guard); else if (guard) this._tail(guard, false); if (van.exploded) { this._failStory('Lo que hubiera dentro ya no se puede leer'); return; }
        const b = { x: van.position.x - Math.sin(van.heading) * (van.length / 2 + 1.1), z: van.position.z - Math.cos(van.heading) * (van.length / 2 + 1.1) }, on = this._goal(b, { r: 1.7, foot: true }) && Math.abs(van.speed) < 1; wait = on ? wait + dt : 0; this.objective = 'Mira en la {trasera} de la furgoneta';
        if (on && wait > 0.7) {
          go('fin'); this._hideCps(); this._goldTarget = null; G.audio?.play?.('trolley', { position: van.position }); this._tail(guard, false); G.police?.clear?.(true);
          this._scene([
            ['Gael', 'Pistones. Doce por caja. Todos con la eme.'],
            ['Gael', 'Sin mella. Éstos sí que están copiados.'],
            ['Cromo', 'Furgoneta dos, llevas cuarenta segundos parada.'],
            ['Gael', 'La furgoneta dos está tomando el aire.'],
            ['Cromo', 'Esa voz. Eres el niño de Montero.'],
            ['Gael', 'Tengo treinta y un años.'],
            ['Cromo', 'Dale recuerdos a tu padre. Ah, no.'],
          ], () => this._passStory(run.def.reward, [
            ['Berta', '¿Qué ponía en las cajas?'], ['Gael', 'Ene, nueve.'], ['Berta', '¿Y la bufanda? ¿Te la has puesto?'], ['Gael', 'Berta.'], ['Berta', 'Hay un policía que toma café en el parque. Firmó un papel, hace seis años. Pregúntale a él, que cobra por hablar.'],
          ]));
        }
      },
      cleanup: () => { this._arrowTargets = null; if (van) van.missionLock = false; },
    };
  }

  // 5 · Café con Cobos: the report of the fire is waiting in an envelope. So is half the police
  _m_calor(run) {
    const G = this.G, P = this.places, env = this._findSpot(P.hospital.x - 26, P.hospital.z - 4, (x, z) => this._walkable(x, z), 50), home = this._along(P.safehouse, 3.5, 4); let stage = '';
    return {
      intro: [
        ['Cobos', 'Siéntate, que de pie pareces sospechoso.'],
        ['Gael', 'Tú firmaste el parte del incendio.'],
        ['Cobos', 'Yo firmo mucho. Tengo la muñeca fatal.'],
        ['Gael', 'Quiero leerlo.'],
        ['Cobos', 'Y yo quiero que lo leas, hombre. Seis años con eso dentro. Te he dejado una copia en un sobre, en el jardín del hospital.'],
        ['Gael', '¿Por qué no me lo das aquí?'],
        ['Cobos', 'Porque aquí me conocen. El café lo pagas tú, ¿no?'],
      ],
      start: () => { stage = 'sobre'; },
      update: () => {
        const pp = this._ppos(), W = G.police?.wanted ?? 0;
        if (stage === 'sobre') {
          this.objective = 'Recoge el {sobre} en el jardín del Hospital San Rafael'; this.target = env; this._showPackage(env.x, env.z, true, true); if (this._dist(pp, env) > 2.4 || G.player?.vehicle) return;
          this._showPackage(0, 0, false); G.audio?.play?.('page'); stage = 'lee';
          this._scene([['Gael', 'Uno. «Soplete encendido, causa accidental». Dos. Cuatro.'], ['Gael', 'Uno, dos y cuatro.'], ['Central', 'A todas las unidades: varón con chaqueta mostaza, jardín del San Rafael. Va armado.'], ['Gael', 'Voy con un sobre.'], ['Cobos', 'Yo no miento, Gael. Yo resumo. Corre, anda.']], () => { stage = 'calor'; G.police?.setWanted?.(3); });
        } else if (stage === 'calor') {
          this.objective = 'Era una trampa: {pierde a la policía}'; this.target = null; if (W === 0) { stage = 'casa'; this._say([['Gael', 'Ya. A casa. A contar hasta cuatro otra vez.']]); }
        } else if (stage === 'casa') {
          this.objective = W > 0 ? 'Te han vuelto a ver: {pierde a la policía}' : 'Vuelve al {piso} con el parte'; this.target = W > 0 ? null : home; if (W > 0) { this._hideCps(); return; }
          this._cp(0, home.x, home.z, COL.check, 2.2); if (this._dist(pp, home) > 3.4 || Math.abs(G.player?.vehicle?.speed || 0) > 4) return;
          stage = 'fin'; this._hideCps();
          this._scene([
            ['Cobos', '¿Lo has leído ya?'],
            ['Gael', 'Falta la página tres.'],
            ['Cobos', '¿Falta? Se habrá traspapelado. En seis años se traspapela hasta la gente.'],
            ['Gael', 'La dos acaba en el soplete. La cuatro empieza en tu firma.'],
            ['Cobos', 'Ahí lo tienes. Muy bien redactado.'],
            ['Gael', 'En el sobre había tres mil euros.'],
            ['Cobos', 'Para que no lo leas dos veces. No es cosa mía, ¿eh? Yo sólo pongo el sobre.'],
          ], () => this._passStory(run.def.reward, [['Nadia', '¿De quién es el dinero?'], ['Gael', 'De alguien a quien le sobra y no le sobra la página tres.'], ['Nadia', 'Díselo a Berta. Pero come antes, que oye las malas noticias por el estómago.']]));
        }
      },
      cleanup: () => { this._showPackage(0, 0, false); },
    };
  }

  // 7 · Nave 9: they are emptying the warehouse, and what they cannot carry they burn. Inside, his father's bench and one trip to make
  _m_puerto(run) {
    const G = this.G, W = this._W(), I = G.interiors, D = W?.doorById?.('warehouse_-66_-440') || W?.doors?.find((d) => d.kind === 'warehouse'), hx = Math.sin(D?.heading || 0), hz = Math.cos(D?.heading || 0), front = this._findSpot(D.ox + hx * 13, D.oz + hz * 13, (x, z) => this._free(x, z, 2), 24, 2);
    let gang = [], stage = '', t = 0, shouted = false, fires = [], bench = null, nico = null, pick = '', hold = 0, name0 = null; const go = (s) => { stage = run.stage = s; t = 0; }, inside = () => W.space?.id === D.id, at = (x, z, h = 0) => I.spot(D.id, x, z, h), out = { x: D.ox, z: D.oz }, BOY = [-1.15, 14.3], DESK = [0.9, 3.4];
    const smoke = (dt) => { if (Math.random() < dt * 9) { const x = D.ox - hx * 0.4 + (Math.random() - 0.5) * 2, z = D.oz - hz * 0.4 + (Math.random() - 0.5) * 2; G.vehicles.smoke?.spawn?.(x, 2.4, z, hx * 1.2, 1.8 + Math.random(), hz * 1.2, 2.6, 1.1, 4.6, 0.09, 0.08, 0.08, 0.75, 0.25, 0.24, 0.24, -0.7, 0.5); } };
    // the bench of the old workshop: a scarred top, a vice, and a leg with the heights of a child scratched on it
    const mkBench = () => {
      const g = new THREE.Group(), wood = new THREE.MeshStandardMaterial({ map: canvasTexture(256, 256, (c) => { c.fillStyle = '#6b4427'; c.fillRect(0, 0, 256, 256); for (let k = 0; k < 90; k++) { c.fillStyle = `rgba(${k % 3 ? '30,16,8' : '150,104,62'},${0.05 + (k % 7) * 0.03})`; c.fillRect(0, (k * 37) % 256, 256, 1 + k % 4); } c.fillStyle = 'rgba(12,8,6,.55)'; for (const [x, y, r] of [[60, 70, 26], [190, 150, 34], [120, 220, 18]]) { c.beginPath(); c.ellipse(x, y, r, r * 0.6, 0.4, 0, TAU); c.fill(); } }), roughness: 0.85 });
      const leg = new THREE.MeshStandardMaterial({ map: canvasTexture(64, 256, (c) => { c.fillStyle = '#7a5231'; c.fillRect(0, 0, 64, 256); c.fillStyle = '#efe2c4'; c.font = '700 17px Arial'; [[226, '5'], [186, '6'], [150, '7'], [112, '8'], [70, '9'], [24, '11½']].forEach(([y, n]) => { c.fillRect(4, y, 30, 3); c.fillText(n, 38, y + 7); }); }), roughness: 0.9 }), iron = new THREE.MeshStandardMaterial({ color: '#3f4a52', roughness: 0.5, metalness: 0.6 });
      const B = (w, h, d, m, x, y, z) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; g.add(o); }; B(2.3, 0.1, 0.8, wood, 0, 0.92, 0); B(2.1, 0.06, 0.66, wood, 0, 0.28, 0); for (const x of [-1.02, 1.02]) for (const z of [-0.3, 0.3]) B(0.14, 0.88, 0.14, leg, x, 0.44, z); B(0.2, 0.16, 0.34, iron, 0.75, 1.05, -0.24); B(0.26, 0.1, 0.1, iron, 0.75, 1.17, -0.42); B(0.5, 0.05, 0.36, new THREE.MeshStandardMaterial({ color: '#d9d2bf', roughness: 0.9 }), -0.4, 0.995, 0);
      const p = at(0, 11.4); g.position.set(p.x, p.y, p.z); g.rotation.y = (D.heading || 0); G.scene.add(g); bench = g;
    };
    const enter = () => {
      mkBench(); for (const p of [...(I.room?.peds || [])]) G.npcs.remove(p); I.room.greet = 0; const h = D.heading || 0;
      fires = [[-2.7, 6.2, 1.1], [2.9, 9.0, 1.3], [-2.9, 11.9, 1], [2.4, 13.6, 1.2], [-3.4, 15.4, 1.2], [3.1, 5.0, 0.8]].map(([x, z, k]) => ({ ...at(x, z), k })); const s = at(...BOY);
      nico = this._spawnPed(s.x, s.z, { y: s.y, kind: 'ped', look: this.contactLook('cromado'), idle: 'crouch', keep: true, heading: h }); if (nico) { nico.controller = () => {}; nico.arrowY = 2; }
      this._timerStart(85, 'HUMO', () => this._failStory('El humo ha llegado antes que tú')); go('banco'); this._say([['Gael', 'Diez pasos. Agáchate y diez pasos.']]);
    };
    const taller = () => this._fadeTo(() => {
      this._timerStop(); I.forceExit(); const g = this.places.garage, s = this._along(g, 1.5, -3.4); G.time.hour = 22.4; G.player.teleport(s.x, 0, s.z, Math.PI + (g.heading || 0)); G.police?.clear?.(true); run.data.b = this._along(g, 1.2, -5.5);
    }, { title: 'TALLER QUINTANA', sub: 'Esa misma noche', then: () => this._meet('tito', run.data.b, [
      ['Berta', 'Hueles a quemado.'],
      ['Gael', 'Estaba su banco, Berta. Con mis rayas en la pata.'],
      ['Gael', 'Y esto.'],
      ['Berta', 'Es su letra.'],
      ['Gael', 'Mira la fecha.'],
      ['Berta', 'Marzo.'],
      ['Gael', 'Del año pasado.'],
      ['Gael', '¿Cuánto pesaba el ataúd?'],
      ['Berta', 'Ochenta kilos.'],
      ['Gael', 'Mi padre pesaba setenta.'],
      ['Berta', 'Era un cigüeñal de camión. No había otra cosa a mano.'],
      ['Gael', '¿Dónde está?'],
      ['Berta', 'No lo sé. Me hizo jurar que no preguntaría. Por San Juan llega una postal en blanco, cada año de un sitio.'],
      ['Gael', 'Fui a ese entierro. Llevé la caja al hombro.'],
      ['Berta', 'Ya lo sé, niño. Iba yo al otro lado.'],
    ], () => { go('fin'); if (G.vida?.rel) G.vida.rel.tito = (G.vida.rel.tito || 0) - 1; this._fadeTo(null, { title: 'RALENTÍ', sub: 'Fin del primer acto', hold: 2.8, then: () => this._passStory(run.def.reward, [
      ['Nadia', 'El plano venía grapado a un recibo. El alquiler de la nave. Tiene un sello: una medusa.'], ['Gael', 'El local de doña Olvido.'], ['Nadia', 'Ponte una camisa limpia. Y no le debas nada, que lo apunta.'],
    ], 'Nave 9 · Fin del primer acto') }); }) });
    return {
      intro: [
        ['Nadia', 'Almacén dos del puerto. En la puerta pone «Nave 9». No hay ni ocho ni diez.'],
        ['Gael', 'Ahí es donde descargó el camión.'],
        ['Nadia', 'Pues hoy cargan. Se lo llevan todo, y con prisa.'],
        ['Gael', 'Voy solo.'],
        ['Nadia', 'Claro. Yo te espero en la puerta con el motor en marcha, para que vayas solo del todo.'],
        ['Nadia', 'De parte de Tornillo: el chaleco y esto otro. Dice que el jersey, cuando le salga bien la manga.'],
      ],
      start: () => {
        name0 = D.name; D.name = 'Nave 9';
        if (run.from) { this._goto({ x: D.ox + hx * 3, z: D.oz + hz * 3, heading: (D.heading || 0) + Math.PI }); go('humo'); return; }
        G.combat?.give?.('smg', 180); G.combat?.select?.('smg'); this._weaponTip(); G.player?.addArmor?.(100); G.hud?.notify?.('Tornillo te presta un {subfusil} y un {chaleco}', 3500); go('va');
      },
      update: (dt) => {
        t += dt; if (!stage || stage === 'fin') return; const pp = this._ppos();
        if (stage === 'va') {
          this.objective = 'Ve a la {Nave 9}, en el Puerto de Carga'; this.target = front; this._cp(0, front.x, front.z, COL.check, 3.5); if (this._dist(pp, front) > 95) return; this._hideCps();
          for (let i = 0; i < 6; i++) { const a = i / 6 * TAU + 0.4, r = 6 + (i % 3) * 4, s = this._findSpot(front.x + Math.cos(a) * r, front.z + Math.sin(a) * r, (x, z) => this._free(x, z, 0.8), 18, 1), p = this._spawnPed(s.x, s.z, { kind: 'gang', look: this.contactLook('cromado'), hostile: false, weapon: i % 3 === 2 ? 'smg' : 'pistol', health: 115 }); if (p) { p.arrowY = 2.6; gang.push(p); } }
          for (let k = 0; k < 2; k++) { const s = this._curbSpot(front.x + k * 6, front.z, 60), v = this._spawnVeh(k ? 'sports' : 'van', s.x, s.z, s.heading || 0, { parked: true, locked: true, color: '#c9ced6' }); if (v) v.arrowY = 3; } go('patio');
        } else if (stage === 'patio') {
          const alive = gang.filter((p) => p.alive && !p.removed); this._arrowTargets = alive; this.objective = `Despeja el patio de la {Nave 9} · ${6 - alive.length}/6`; this.target = alive[0]?.position || front;
          if (!shouted && (this._dist(pp, front) < 48 || alive.some((p) => p.hostile || p.health < 115))) { shouted = true; this._say([['Cromado', '¡Eh! ¡Ése no es de la mudanza!']]); } if (shouted) for (const p of alive) if (!p.hostile) this._hostile(p);
          if (!alive.length) { this._arrowTargets = null; go('humo'); this._checkpoint('La puerta de la Nave 9'); this._say([['Cromo', 'Nave 9, contestad. Nave 9.'], ['Cromo', 'Vale. Lo que quede dentro, que arda. Está hablado.']]); }
        } else if (stage === 'humo') {
          smoke(dt); if (t < 3) { this.objective = 'Sale {humo} por la puerta'; this.target = out; return; } this.objective = 'Entra en la {Nave 9} antes de que se queme'; if (this._goal(out, { r: 1.7, foot: true }) || inside()) { go('entra'); this._hideCps(); if (!inside()) I.enter(D, { at: [0, 1.3, 0] }); }
        } else if (stage === 'entra') { this.objective = ''; if (inside() && !I.busy) enter(); else if (t > 4) go('humo'); }
        else {
          if (stage !== 'fuera' && !inside()) { if (I.busy) return; if (stage !== 'sal') { this._failStory('Lo que buscabas sigue dentro. Lo que queda de ello'); return; } go('fuera'); }
          if (stage !== 'fuera') this._burn(fires, dt);
          if (stage === 'banco') {
            this.objective = 'Cruza la nave por el {pasillo central}'; if (!this._goal(at(0, 10.2), { r: 1.3 })) return; go('mira'); this._hideCps(); this.timer.left += 14;
            this._scene([['Gael', 'Ese quemazo es de mi primera soldadura.'], ['Gael', 'Cinco. Seis. Nueve. Once y medio, que me puse de puntillas.'], ['Cromado', '¡Eh! ¿Hay alguien? ¡Se me ha caído la estantería encima!'], ['Gael', 'Y los papeles, en la mesa de la entrada. Ardiendo por una esquina.']], () => { fires.push({ ...at(DESK[0] + 1.1, DESK[1] + 0.7), k: 0.8 }); go('elige'); });
          } else if (stage === 'elige') {
            this.objective = 'El {chico} del fondo o los {papeles} de la entrada: no hay tiempo para los dos'; const a = at(...BOY), b = at(...DESK); this._showPackage(b.x, b.z, true, true, b.y); this._arrowTargets = nico ? [nico] : null; this._cp(0, a.x, a.z, COL.enemy, 1.1, a.y); this.target = this._dist(pp, a) < this._dist(pp, b) ? a : b;
            pick = this._dist(pp, a) < 1.7 ? 'chico' : this._dist(pp, b) < 1.4 ? 'papeles' : ''; hold = pick ? hold + dt : 0; if (hold < 0.5) return;
            this._showPackage(0, 0, false); this._arrowTargets = null; this._hideCps(); G.audio?.play?.('crash', { volume: 0.7 }); G.cameraRig?.shake?.(0.35, 0.5); if (G.vida) { G.vida.flags.nave = pick; G.vida.rel.dalia = (G.vida.rel.dalia || 0) + (pick === 'chico' ? 2 : -1); }
            const q = pick === 'chico' ? DESK : [BOY[0] + 1.6, BOY[1] - 1.4]; fires.push({ ...at(...q), k: 1.7 }, { ...at(q[0] + 0.9, q[1] + 0.8), k: 1.4 });
            if (pick === 'chico') { this._pose(nico, 'stand'); this._follow(nico, { near: 1.5, speed: 7 }); this._sayNow([['Gael', 'Empuja conmigo. ¿Puedes andar?'], ['Cromado', 'Puedo correr.'], ['Gael', 'Mejor.']]); } else { G.audio?.play?.('page'); this._sayNow([['Gael', '¡Sal por la trampilla! ¡A tu derecha!'], ['Cromado', '¡Está ardiendo! ¡La trampilla está ardiendo!'], ['Gael', '¡Con la manga! ¡Empuja con la manga!']]); }
            go('sal');
          } else if (stage === 'sal') { this.objective = `¡{Fuera}! ${pick === 'chico' ? 'El chico va detrás de ti' : 'Lleva los papeles a la calle'}`; if (this._goal(at(0, 0.9), { r: 1.1 }) && !I.busy) I.exit(); }
          else if (stage === 'fuera') {
            smoke(dt); if (hold > 0) {
              hold = 0; this.objective = ''; this._timerStop(); this._hideCps(); G.police?.clear?.(true); G.audio?.play?.('distantSiren', { volume: 0.6 }); if (bench) bench.visible = false; if (nico && !nico.removed) this._drop(nico); const s = this._findSpot(D.ox + hx * 4 + hz * 1.5, D.oz + hz * 4 - hx * 1.5, (x, z) => this._free(x, z, 0.5), 8, 1), n = this._findSpot(D.ox + hx * 5 - hz * 1.6, D.oz + hz * 5 + hx * 1.6, (x, z) => this._free(x, z, 0.5), 8, 1);
              const who = {}; if (pick === 'chico') { const c = this._spawnPed(s.x, s.z, { kind: 'ped', look: this.contactLook('cromado'), idle: 'hang' }); if (c) { c.controller = () => {}; who.Cromado = c; this.run.data.met = [c]; } }
              this._meet('marisol', n, pick === 'chico' ? [
                ['Nadia', 'Has tardado. ¿Y ése?'], ['Cromado', 'Nico. Me llamo Nico. No le digáis a Cromo que lloraba.'], ['Gael', 'Era el humo.'], ['Cromado', 'Tome. Lo cogí para encender un cigarro. Es lo único que ha salido.'], ['Nadia', '¿Qué es?'], ['Gael', 'Un plano.'], ['Nadia', 'Gael. ¿Qué pone en la fecha?'],
              ] : [
                ['Nadia', 'Has tardado. ¿Y el que gritaba?'], ['Gael', '¿Ha salido?'], ['Nadia', 'Por el patio. Con las manos quemadas. Se lo han llevado los suyos.'], ['Gael', 'Le dije que con la manga.'], ['Nadia', '¿Vale la pena, lo que traes?'], ['Gael', 'Un plano.'], ['Nadia', 'Gael. ¿Qué pone en la fecha?'],
              ], taller, { who });
            }
          }
        }
      },
      cleanup: () => { this._showPackage(0, 0, false); this._arrowTargets = null; if (name0) D.name = name0; for (const p of gang) if (p) p.controller = null; if (bench) { bench.removeFromParent(); bench.traverse((o) => { o.geometry?.dispose(); o.material?.map?.dispose(); o.material?.dispose?.(); }); } },
    };
  }

  // 16 · El prototipo (Act II, impls.golpe): Sami goes up Torre Aldana, Gael holds the kerb, and they change cars in the street. The new one makes
  // no noise and must not see its red line. Pons takes it to the island under a tarpaulin
  _m_golpe(run) {
    const G = this.G, P = this.places, m = P.m_marisol, D = this._W()?.doorById?.('valcarcel') || P.downtown, start = this._roadNear(m.x, m.z, 40), crew = this._findSpot(200, 150, (x, z) => this._walkable(x, z), 60), curb = this._roadNear(crew.x, crew.z, 30), stop = this._roadNear(D.ox ?? D.x, D.oz ?? D.z, 30), shore = P.boathouse, HOLD = 22;
    let van = null, car = null, sami = null, nadia = null, stage = '', t = 0, away = 0, heard = 0, seized = 0; const go = (s) => { stage = run.stage = s; t = 0; }, say = (L) => this._say(L);
    const barge = () => { let x = shore.x + 26; if (G.world?.isWater) for (let k = 6; k < 80; k += 2) if (G.world.isWater(shore.x + k, shore.z)) { x = shore.x + k + 5; break; } this.boat.position.set(x, -0.45, shore.z); this.boat.rotation.set(0, HP, 0); this.boat.userData.load.visible = false; this.boat.visible = true; };
    // the change of cars: the prototype rolls to the kerb a few metres ahead with Sami at the wheel, as pale as the paint
    const swap = () => {
      const s = Math.sin(stop.heading || 0), c = Math.cos(stop.heading || 0), at = van ? this._roadNear(van.position.x + s * 11, van.position.z + c * 11, 20) : stop; car = this._prototype(at.x, at.z, at.heading ?? stop.heading ?? 0); if (!car) { this._failStory('El ascensor se ha parado entre dos plantas'); return false; } return true;
    };
    return {
      intro: [
        ['Nadia', 'Planta baja, Torre Aldana. Detrás de un cristal, en una plataforma que da vueltas, como una tarta.'],
        ['Gael', 'Lo he conducido. Está enfermo.'],
        ['Nadia', 'Pues hoy se da de baja. Sami abre la persiana, tú aguantas en la acera y yo miro si viene alguien.'],
        ['Gael', 'Tú te quedas aquí.'],
        ['Nadia', 'Ya estoy en la furgoneta, Gael. Llevo un rato.'],
        ['Nadia', 'Pons espera en el cobertizo de la playa con la barcaza. Dice que traigas el coche limpio, que se lo pone encima al pescado.'],
      ],
      start: () => {
        G.interiors?.forceExit?.(); nadia = this._spawnPed(start.x + 2, start.z, { kind: 'ped', look: this.contactLook('marisol') }); if (nadia) nadia.controller = () => {};
        if (run.from) { this._goto({ x: stop.x + 2.5, z: stop.z, heading: stop.heading || 0 }); if (!swap()) return; if (nadia) this._drop(nadia); this._board(car); G.police?.setWanted?.(3); barge(); go('huye'); return; }
        van = this._spawnVeh('van', start.x, start.z, start.heading || 0, { parked: true, locked: false, color: '#c8322b' }); if (!van) { this._failStory('La furgoneta está en la cuneta, con las otras'); return; } van.arrowY = 3.4; van.fuel = 90; van.name = van.model = 'Furgón de Grúas Ferrer';
        if (nadia) { nadia.controller = null; if (!G.npcs?.seatPed?.(nadia, van, 0)) this._drop(nadia); } this._goto({ x: start.x + 3, z: start.z, heading: start.heading || 0 });
        sami = this._spawnPed(crew.x, crew.z, { kind: 'ped', look: this.contactLook('chispa'), idle: 'phone' }); if (sami) { sami.controller = () => {}; sami.arrowY = 2.4; } go('sube');
      },
      update: (dt) => {
        t += dt; if (!stage || stage === 'fin') return; const pp = this._ppos(), W = G.police?.wanted || 0;
        if (stage === 'huye' || stage === 'cambia') {
          if (!this._vehOk(car)) { this._failStory('Cinco años de trabajo, un poste'); return; }
          if (!this._playerIn(car)) { this.objective = 'Sube al {Candela}'; this.target = car.position; this._goldTarget = car; this._hideCps(); if (this._dist(pp, car.position) > 120 || stage === 'cambia' && t > 40) this._failStory('El prototipo se ha quedado en la acera'); return; }
          this._goldTarget = null;
          if (stage === 'cambia') { go('huye'); this._checkpoint('El Candela, en la calle'); if (this._vehOk(van)) { van.driver = 'ai'; van.ai.mode = 'traffic'; van.ai.path = null; van.ai.from = undefined; van.ai.cruise = 17; } G.police?.setWanted?.(3); barge(); say([['Gael', '¿Está en marcha?'], ['Sami', 'Está en marcha desde el ascensor. Yo tampoco lo he notado. Casi me bajo.'], ['Nadia', 'Yo me llevo a los de uniforme por la avenida. Tú no corras, que ése no avisa.']]); }
          const h = this._candela(car, dt); if (h >= 1 && !seized) { seized = 2.4; run.data.heat = 0.45; G.vehicles?.damage?.(car, 300, 'player'); G.audio?.play?.('clunk', { volume: 1, pitch: 0.5 }); say([['Gael', '¡El tercero! Suéltalo. Suéltalo ya.']]); } if (seized > 0) { seized = Math.max(0, seized - dt); car.velocity.multiplyScalar(Math.max(0, 1 - dt * 1.9)); } if (h > 0.62) this._sayOnce('calienta', [['Gael', 'No chilla. Aguanta la respiración. Levanta el pie.']]);
          const d = this._dist(car.position, shore), gauge = h > 0.04 ? ` · Tercer pistón ${this._bar(h, 6)}` : ''; this.target = shore; this._cp(0, shore.x, shore.z, W > 0 ? COL.enemy : COL.check, 4); this.objective = (W > 0 ? 'Despista a la {policía} antes de llegar a la playa' : 'Lleva el {Candela} al cobertizo de la playa') + gauge;
          if (d < 8) { if (W > 0) { this._sayOnce('luces', [['Pons', 'Caballero, con esas luces azules detrás yo sólo puedo venderle boquerones.']]); return; } if (Math.abs(car.speed || 0) < 7) { go('fin'); this._hideCps(); this._finale(car); } }
          return;
        }
        if (!this._vehOk(van)) { this._failStory('La última furgoneta que funcionaba'); return; } const inVan = this._playerIn(van);
        if (!inVan) { this.objective = `${stage === 'sube' ? 'Sube al' : 'Vuelve al'} {furgón de Nadia}`; this.target = van.position; this._goldTarget = van; this._hideCps(); if (this._dist(pp, van.position) > 120) this._failStory('Has dejado a Nadia hablando sola'); return; } this._goldTarget = null;
        if (stage === 'sube') { go('sami'); say([['Nadia', 'El asiento se regula. La radio, no.']]); }
        else if (stage === 'sami') {
          if (sami && !sami.alive) { this._failStory('Sami ha perdido la señal'); return; } this.objective = 'Recoge a {Sami}'; this.target = curb; this._cp(0, curb.x, curb.z, COL.check, 3.2); this._arrowTargets = sami ? [sami] : null;
          if (this._dist(van.position, curb) < 7 && Math.abs(van.speed || 0) < 3) { this._drop(sami); this._arrowTargets = null; G.audio?.play?.('door'); go('torre'); say([['Sami', 'Hola. Buenas. He traído tres destornilladores, dos móviles y una tortilla.'], ['Nadia', '¿Una tortilla?'], ['Sami', 'Me dijisteis «lo imprescindible». Con los nervios lo he entendido en general.']]); }
        } else if (stage === 'torre') {
          this.objective = 'Para delante de la {Torre Aldana}'; this.target = stop; this._cp(0, stop.x, stop.z, COL.check, 3.4); if (this._dist(van.position, stop) > 6.5 || Math.abs(van.speed || 0) > 3) return;
          go('aguanta'); this._cp(0, stop.x, stop.z, COL.enemy, 12); G.audio?.play?.('door'); const s = this._spawnPed(van.position.x + ((D.ox ?? D.x) - van.position.x) * 0.45, van.position.z + ((D.oz ?? D.z) - van.position.z) * 0.45, { kind: 'ped', look: this.contactLook('chispa') });
          if (s) { sami = s; this._runPath(s, [{ x: D.ox ?? D.x, z: D.oz ?? D.z }], { speed: 4.6, onEnd: () => this._later2(0.1, () => this._drop(s)) }); } this._timerStart(HOLD, 'PERSIANA', () => { run.data.open = true; }); say([['Sami', 'Vale, vale, vale. Voy. He dicho voy. Que conste la hora.']]);
        } else if (stage === 'aguanta') {
          if (this._dist(van.position, stop) > 14) { away += dt; this.objective = 'Vuelve a la puerta de la {Torre Aldana}'; if (this.timer) this.timer.left += dt; if (away > 12) { this._failStory('Sami ha salido con un coche y no había nadie para verlo'); return; } } else { away = 0; this.objective = `Aguanta en la acera · {${Math.max(0, Math.ceil(this.timer?.left || 0))} s}`; } this.target = stop; const k = HOLD - (this.timer?.left || 0);
          if (k > 6 && heard === 0) { heard = 1; say([['Sami', 'Estoy en el coche. Es blanco. Todo es blanco. Hay un vigilante mirando un partido.'], ['Nadia', '¿Quién gana?'], ['Sami', 'Empatan. Es lo peor que nos podía pasar.']]); } if (k > 15 && heard === 1) { heard = 2; G.police?.setWanted?.(2); say([['Central', 'Persiana abierta en Torre Aldana. Acudan unidades. No es la hora de la persiana.']]); }
          if (run.data.open) { this._timerStop(); this._hideCps(); if (!swap()) return; G.audio?.play?.('glass'); go('cambia'); say([['Nadia', 'Ahí lo tienes. Cámbiate, corre. Y Gael: avisa cuando llegues.']]); }
        }
      },
      cleanup: () => { this._goldTarget = null; this._arrowTargets = null; if (nadia?.seat) this._drop(nadia); },
    };
  }
  // the barge leaves with the car under a tarpaulin -> black -> next morning, a call
  _finale(car) {
    const G = this.G, P = G.player, rig = G.cameraRig, run = this.run, shore = this.places.boathouse, boat = this.boat, wx = boat.position.x; let hidden = false, wake = 0, black = 0, ended = false; const T_FADE = 10.4, T_END = 16;
    G.police?.clear?.(true); G.hud?.clearSubtitles?.(); this.objective = ''; this.target = null; this._arrowTargets = null; this._goldTarget = null;
    this._say([['Pons', 'Buenas noches. ¿Entero o en filetes?'], ['Gael', 'Entero. Y que no se moje.'], ['Pons', 'Con tres cajas de sardinas encima no lo registra ni su madre. En la isla hay un cobertizo, junto al faro. El farero no habla con nadie.'], ['Gael', 'Ya me cae bien.']]);
    this._startSeq({
      t: 0, skipTo: T_END - 0.9,
      update: (dt) => {
        const seq = this._seq, t = seq.t += dt; if (t > 2 && t < T_END - 1 && this._missionPressed()) { seq.t = T_END - 0.9; G.hud?.clearSubtitles?.(); }
        if (!hidden && t > 1.1) { hidden = true; P?.exitVehicle?.(true); P?.setModelVisible?.(false); if (car) { car.velocity?.set?.(0, 0, 0); car.speed = 0; car.position.set(shore.x - 60, -40, shore.z); car.object.visible = false; } boat.userData.load.visible = true; G.audio?.play?.('trolley'); }
        const g = Math.max(0, t - 3.4), x = wx + g * g * 0.42 + g * 0.5; boat.position.x = x; boat.position.y = -0.45 + Math.sin(t * 1.7) * 0.07; boat.rotation.z = Math.sin(t * 1.3) * 0.025; if (g > 0 && (wake -= dt) <= 0 && t < T_FADE + 1) { wake = 0.12; this.burst.emit(x - 5.4, -0.25, shore.z + (Math.random() - 0.5) * 2, 3, '#e8fbff', 1.5, 1.6); }
        if (t < 3.4) rig?.setCinematic?.({ x: shore.x - 6, y: 2.1, z: shore.z + 8 }, { x: wx - 1, y: 1.2, z: shore.z }, 44, t < 0.06); else rig?.setCinematic?.({ x: wx - 12 + g * 0.7, y: 3 + g * 0.2, z: shore.z + 11 + g * 0.4 }, { x: x + 1, y: 1.2, z: shore.z }, 40);
        if (t > 3.4 && black === 0) { black = 1; G.audio?.play?.('splash', { volume: 0.6 }); } if (t >= T_FADE && black === 1) { black = 2; this._fade(1, 1.4); } if (t >= T_FADE + 1.5 && black === 2) { black = 3; G.hud?.clearSubtitles?.(); this._overlayText('LA PACIENCIA', 'Rumbo a Isla Candela, a seis nudos y sin prisa'); } if (t > T_END - 0.7) this._overlayText('', '');
        if (t < T_END) return false;
        ended = true; const home = this._along(this.places.safehouse, 2.5, 0); P?.teleport?.(home.x, 0, home.z, this.places.safehouse.heading || 0); G.time.hour = 10; return true;
      },
      finish: (abort) => {
        boat.visible = false; P?.setModelVisible?.(true); if (car && !car.removed && hidden) G.vehicles.remove(car); if (this.run !== run) return; if (abort) { this._cleanupRun(); return; }
        if (!ended && P) { const home = this._along(this.places.safehouse, 2.5, 0); P.teleport?.(home.x, 0, home.z); }
        this._passStory(run.def.reward, [['Víctor', '¿Has comido? No, en serio. ¿Has comido?'], ['Gael', '¿Has llamado a la policía?'], ['Víctor', '¿Por un coche que no existe? Cuídamelo. Y no lo pases de ocho mil, que tú y yo sabemos lo que hay ahí.'], ['Gael', 'Me lo has dejado robar.'], ['Víctor', 'Come algo, Gael.']], `El prototipo · +${money(run.def.reward)}`);
      },
    });
  }

  // =========================================================================== SIDE: race
  _startRace() {
    const G = this.G, v = G.player?.vehicle;
    if (!v || v.air || this.run || this.side || !this.raceCps.length) return;
    if (G.police?.wanted > 0) { G.hud?.help?.('No puedes correr con la policía detrás', 2500); this.tRace.armed = true; return; }
    const cps = this.raceCps;
    const start = this.raceStart;
    const S = {
      name: 'Carrera del Malecón', kind: 'race', vehicles: [], i: 0, t: 0, count: 3.2, car: v, out: 0,
      rivals: [], finished: false,
      update: (dt) => this._raceUpdate(S, dt),
      cleanup: () => {
        for (const r of S.rivals) if (r.v) { r.v.persistent = false; r.v.missionCar = false; if (r.v.driver === 'ai') { r.v.ai.mode = 'traffic'; r.v.ai.path = null; r.v.ai.from = undefined; } }
      },
    };
    this.side = S;
    // line up: player at start, rivals beside
    const h = start.heading;
    const fx = Math.sin(h), fz = Math.cos(h), rx = -Math.cos(h), rz = Math.sin(h);
    v.position.x = start.x; v.position.z = start.z; v.heading = h; v.object.rotation.y = h;
    v.velocity?.set?.(0, 0, 0); v.speed = 0;
    const colors = ['#2de2e6', '#ffd23f'];
    for (let k = 0; k < 2; k++) {
      const x = start.x - rx * (k === 0 ? 3.4 : -0.5) - fx * (5 + k * 6), z = start.z - rz * (k === 0 ? 3.4 : -0.5) - fz * (5 + k * 6);
      const rv = this._spawnVeh(k ? 'muscle' : 'sports', x, z, h, { driver: 'ai', aiMode: 'none', color: colors[k] });
      if (rv) { rv.ai.mode = 'none'; S.rivals.push({ v: rv, i: 0, done: false, time: 0, skill: 0.84 + k * 0.05 }); }
    }
    G.hud?.bigMessage?.('CARRERA DEL MALECÓN', 'Pasa por todos los puntos de control', 2400, { noDesat: true, noBars: true, color: COL.race });
    G.audio?.play?.('ui');
    this._raceShowCps(S);
  }
  _raceShowCps(S) {
    const cps = this.raceCps;
    const a = cps[S.i], b = cps[S.i + 1];
    this._hideCps();
    if (!a) return;
    this._cp(0, a.x, a.z, a.finish ? '#ffffff' : COL.race, 4.5);
    const nxt = b || a;
    const h = Math.atan2(nxt.x - a.x, nxt.z - a.z);
    this.ringA.visible = true;
    this.ringA.position.set(a.x, 3.4, a.z);
    this.ringA.rotation.set(0, h, 0);
    if (b) {
      this._cp(1, b.x, b.z, '#ffffff', 2.5);
      const c = cps[S.i + 2] || b;
      this.ringB.visible = true;
      this.ringB.position.set(b.x, 3, b.z);
      this.ringB.rotation.set(0, Math.atan2(c.x - b.x, c.z - b.z), 0);
    }
    this.target = a;
  }
  _raceUpdate(S, dt) {
    const G = this.G, cps = this.raceCps, v = G.player?.vehicle;
    // countdown
    if (S.count > 0) {
      S.count = Math.min(S.count, 3); const before = Math.ceil(S.count);
      S.count -= Math.max(dt, this._rdt || 0); // real-time countdown
      const after = Math.ceil(S.count);
      if (S.car && S.car.ctrl) { S.car.velocity?.multiplyScalar?.(0.8); }
      if (before !== after || S.first === undefined) {
        S.first = 1;
        if (after > 0) { G.hud?.bigMessage?.(String(after), '', 800, { noDesat: true, noBars: true, color: COL.race }); G.audio?.play?.('ui', { pitch: 1 }); }
        else { G.hud?.bigMessage?.('¡YA!', '', 900, { noDesat: true, noBars: true, color: '#3ddc84' }); G.audio?.play?.('ui', { pitch: 1.6 }); this._timerStart(240, 'CARRERA', () => this._endRace(S, false, 'Se acabó el tiempo')); }
      }
      // hold rivals
      for (const r of S.rivals) if (r.v) { r.v.ctrl.accel = 0; r.v.ctrl.brake = 1; }
      this.objective = 'Prepárate…';
      return;
    }
    S.t += dt;
    // rivals
    for (const r of S.rivals) {
      const rv = r.v;
      if (!rv || r.done || !this._vehOk(rv) || rv.driver !== 'ai') continue;
      const c = cps[r.i];
      if (!c) { r.done = true; r.time = S.t; continue; }
      const top = (rv.spec?.top || 50) * r.skill;
      G.vehicles?.driveToward?.(rv, c.x, c.z, dt, { aggressive: true, maxSpeed: top });
      if (hyp(rv.position.x - c.x, rv.position.z - c.z) < 11) r.i++;
    }
    if (!v || v !== S.car) {
      S.out += dt;
      this.objective = `Vuelve a tu coche (${Math.ceil(10 - S.out)} s)`;
      if (S.out > 10 || !this._vehOk(S.car)) this._endRace(S, false, 'Has abandonado la carrera');
      return;
    }
    S.out = 0;
    if (!this._vehOk(v)) { this._endRace(S, false, 'Tu coche está destrozado'); return; }
    const c = cps[S.i];
    if (hyp(v.position.x - c.x, v.position.z - c.z) < 10) {
      S.i++;
      G.audio?.play?.('checkpoint', { volume: 0.9 });
      this.burst.emit(c.x, 2, c.z, 20, COL.race, 6, 3);
      if (S.i >= cps.length) { this._endRace(S, true); return; }
      this._raceShowCps(S);
    }
    // position: count rivals ahead
    let pos = 1;
    const myD = hyp(v.position.x - cps[S.i].x, v.position.z - cps[S.i].z);
    for (const r of S.rivals) {
      if (r.done) { pos++; continue; }
      if (!r.v || !this._vehOk(r.v)) continue;
      if (r.i > S.i) pos++;
      else if (r.i === S.i && hyp(r.v.position.x - cps[r.i].x, r.v.position.z - cps[r.i].z) < myD) pos++;
    }
    S.pos = pos;
    this._arrowTargets = null;
    this.objective = `Carrera del Malecón · {${pos}º} de ${S.rivals.length + 1} · Control ${S.i}/${cps.length}`;
  }
  _endRace(S, finished, reason) {
    const G = this.G;
    const t = S.t;
    const pos = finished ? S.pos || 1 : 0;
    this._endSide();
    if (!finished) { G.hud?.bigMessage?.('CARRERA FALLIDA', reason || '', 3200); G.audio?.play?.('fail'); return; }
    const prize = pos === 1 ? 1500 : pos === 2 ? 600 : 250;
    const tt = `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')},${String(Math.floor((t % 1) * 10))}`;
    let rec = '';
    if (this.raceBest === null || t < this.raceBest) { this.raceBest = Math.round(t * 10) / 10; rec = ' · ¡NUEVO RÉCORD!'; }
    if (pos === 1) this.data.racesWon++;
    this._earn(prize, false);
    G.hud?.bigMessage?.(pos === 1 ? '¡VICTORIA!' : `${pos}º PUESTO`, `Tiempo ${tt}${rec} · +${money(prize)}`, 4000, { noDesat: true, color: pos === 1 ? '#ffd23f' : COL.race });
    G.audio?.play?.(pos === 1 ? 'mission' : 'cash');
  }

  // =========================================================================== SIDE: delivery
  _startDelivery() {
    const G = this.G;
    if (this.run || this.side) return;
    if (G.police?.wanted > 0) { G.hud?.help?.('Pollo Sin Frenos no contrata a fugitivos', 2500); this.tPollo.armed = true; return; }
    const shop = this.places.pollo;
    const S = {
      name: 'Repartos Pollo Sin Frenos', kind: 'delivery', vehicles: [], chain: 0, stage: 'go', dest: null, bike: null, idle: 0, earned: 0, cust: null,
      update: (dt) => this._deliveryUpdate(S, dt),
      cleanup: () => { if (S.bike) { S.bike.persistent = false; S.bike.missionCar = false; } this._releaseCustomer(S, false); },
    };
    this.side = S;
    if (!G.player?.vehicle) {
      const rp = this._roadNear(shop.x, shop.z, 30);
      S.bike = this._spawnVeh('bike', rp.x, rp.z, rp.heading || 0, { parked: true, locked: false, color: '#ff3b3b' });
      if (S.bike) { S.bike.locked = false; S.vehicles.push(S.bike); }
    }
    this._say([
      ['Encargado', '¡Bienvenido a Pollo Sin Frenos! Aquí el pollo vuela y tú también.'],
      ['Encargado', 'Entrega cada pedido antes de que se enfríe. Cuantos más seguidos, más propina.'],
    ]);
    G.hud?.notify?.('Usa la {moto de reparto} o cualquier vehículo', 3000);
    this._nextDelivery(S);
  }
  _nextDelivery(S) {
    const G = this.G, W = G.world;
    const from = this._ppos();
    let best = null;
    for (let k = 0; k < 20; k++) {
      const p = W?.randomSidewalkPoint?.(from, 420);
      if (!p) continue;
      const d = hyp(p.x - from.x, p.z - from.z);
      if (d < 140 || d > 430 || W?.isWater?.(p.x, p.z)) continue;
      best = p; break;
    }
    if (!best) best = W?.randomSidewalkPoint?.(from, 500) || { x: from.x + 150, z: from.z };
    const d = hyp(best.x - from.x, best.z - from.z);
    S.dest = { x: best.x, z: best.z };
    S.stage = 'deliver';
    this._releaseCustomer(S, false);
    const secs = Math.round(clamp(d / 9.5 + 22 - S.chain * 1.5, 25, 90));
    this._timerStart(secs, 'PEDIDO', () => this._endDelivery(S, 'El pollo se ha enfriado'));
    S.limit = secs;
    this._cp(0, S.dest.x, S.dest.z, COL.delivery, 2.2);
    this.target = S.dest;
    const streets = ['Calle Flamenco', 'Avenida Coral', 'Paseo del Faro', 'Calle Mango', 'Avenida de la Libertad', 'Callejón del Cine'];
    S.street = G.world?.streetName?.(best.x, best.z) || streets[(Math.random() * streets.length) | 0];
  }
  _deliveryUpdate(S, dt) {
    const G = this.G, P = G.player, pp = this._ppos();
    if (!S.dest) return;
    const v = P?.vehicle;
    if (!v) {
      S.idle += dt;
      if (S.bike && this._vehOk(S.bike) && S.chain === 0) this._goldTarget = S.bike;
      if (S.idle > 25) { this._endDelivery(S, 'Has dejado el reparto a medias'); return; }
    } else { S.idle = 0; this._goldTarget = null; }
    this.objective = `Entrega el pedido en {${S.street}} · Racha ${S.chain}`;
    this.target = S.dest;
    const d = hyp(pp.x - S.dest.x, pp.z - S.dest.z);
    // the customer waits on the kerb and waves you down
    if (!S.cust && d < 90 && G.npcs?.spawnPed) {
      const c = this._findSpot(S.dest.x, S.dest.z, (x, z) => this._walkable(x, z), 8, 1);
      try { S.cust = G.npcs.spawnPed(c.x, c.z, { kind: 'ped', persistent: true, idle: 'chat', state: 'idle' }); } catch (e) { S.cust = null; }
      if (S.cust) {
        S.cust.persistent = true;
        S.cust.controller = (p2) => { const q = this._ppos(); p2.ai.move = null; p2.ai.aim = q; };
      }
    }
    if (S.cust && (S.cust.removed || !S.cust.alive)) S.cust = null;
    if (d < 4.5 && Math.abs(v?.speed || 0) < 6) {
      S.chain++;
      G.audio?.play?.('checkpoint', { volume: 0.8 });
      if (S.cust) {
        const lines = ['¡Por fin! Huele que alimenta.', '¿Esto es lo picante? Que Dios me pille confesado.', 'Quédate el cambio, campeón.', '¡Aún está calentito! Cinco estrellas.', 'Llegas justo: mi suegra ya estaba mordiendo la mesa.'];
        G.hud?.subtitle?.('Cliente', lines[(Math.random() * lines.length) | 0], 2600);
        const cp = S.cust.position;
        this.burst.emit(cp.x, 1.3, cp.z, 18, '#ffd23f', 2.5, 3);
        this._releaseCustomer(S, true);
      }
      const left = this.timer?.left || 0;
      const pay = Math.round(60 + S.chain * 25 + left * 3);
      S.earned += pay;
      this._earn(pay, false);
      this.data.deliveries++;
      this.deliveryBest = Math.max(this.deliveryBest, S.chain);
      G.hud?.notify?.(`¡Pedido entregado! +${money(pay)} · Racha {${S.chain}}`, 2600);
      G.audio?.play?.('cash');
      this.burst.emit(S.dest.x, 1.5, S.dest.z, 25, '#ff3b3b', 4, 4);
      if (S.chain === 10) {
        this._earn(1000, false);
        G.hud?.bigMessage?.('¡REPARTIDOR DEL MES!', `10 pedidos seguidos · +${money(1000)}`, 3200, { noDesat: true });
        G.audio?.play?.('mission');
      }
      this._nextDelivery(S);
    }
  }
  // happy customer keeps facing you for a moment, then goes back to the crowd; an unserved one just leaves
  _releaseCustomer(S, served) {
    const p = S.cust;
    S.cust = null;
    if (!p || p.removed) return;
    if (served && p.alive) {
      this._later2(3.5, () => { if (!p.removed) { p.controller = null; p.persistent = false; } });
    } else { p.controller = null; p.persistent = false; if (p.alive && this._dist(this._ppos(), p.position) > 60) this.G.npcs?.remove?.(p); }
  }
  _endDelivery(S, reason) {
    const G = this.G;
    const chain = S.chain, earned = S.earned;
    this._endSide();
    G.hud?.bigMessage?.('REPARTO TERMINADO', `${reason} · ${chain} pedidos · ${money(earned)}`, 3500, { noDesat: true, color: COL.delivery });
    G.audio?.play?.(chain > 0 ? 'cash' : 'fail');
  }
  _endSide() {
    const S = this.side;
    if (!S) return;
    try { S.cleanup?.(); } catch (e) { console.error('[missions side cleanup]', e); }
    for (const v of S.vehicles || []) if (v) { v.persistent = false; v.missionCar = false; }
    this.side = null;
    this._timerStop();
    this._hideCps();
    this._goldTarget = null;
    this._arrowTargets = null;
    this.target = null;
    this.objective = '';
    for (const t of this.triggers) if (t.kind === 'race' || t.kind === 'delivery') t.armed = false;
  }

  // =========================================================================== SHOPS / PLACES
  _openGunShop() {
    const G = this.G, H = G.hud;
    if (!H?.openShop) { G.hud?.notify?.('La armería está cerrada', 2000); return; }
    if ((G.police?.wanted || 0) > 0) { G.hud?.help?.('Tornillo ha bajado la persiana: vuelve sin la policía detrás', 3000); return; }
    const C = G.combat;
    // weapons you already carry are shown as owned (buy their ammo instead); grenades are consumable
    const ownedWeapon = (it) => !!(it.weapon && !it.needs && !it.consumable && it.weapon !== 'grenade' && C?.has?.(it.weapon));
    const build = () => SHOP_ITEMS.map((it) => {
      const o = { ...it };
      if (ownedWeapon(it)) { o.owned = true; o.desc = it.desc + ' (Ya la tienes: compra munición abajo.)'; }
      if (it.needs && !C?.has?.(it.needs)) { o.disabled = false; o.desc = it.desc + ' (Primero necesitas el arma.)'; }
      if (it.armor && (G.player?.armor || 0) >= 100) o.desc = it.desc + ' (Ya llevas el chaleco puesto.)';
      return o;
    });
    const items = build();
    this._inShop = true;
    const smith = this._contactPed('plomo');
    if (smith && G.npcs?.faceTo && G.player) G.npcs.faceTo(smith, G.player.position.x, G.player.position.z);
    this._say([['Tornillo', ['Pasa, pasa, y cierra, que se me escapa el calor. ¿Qué te pongo?', 'Dos del derecho, una del revés… Dime, corazón, te escucho.', 'Mira y toca, pero no apuntes a la lana, que es merina.'][(Math.random() * 3) | 0], 2600]]);
    H.openShop(items, (it) => {
      if (it.owned) { H.notify?.(`Ya tienes ${it.label.split(' +')[0]}: compra su munición`, 2000); return false; }
      if ((G.state.money || 0) < it.price) return false;
      if (it.needs && !C?.has?.(it.needs)) { H.notify?.('Primero compra el arma', 1800); return false; }
      if (it.weapon) {
        if (!C?.give) return false;
        const ok = C.give(it.weapon, it.ammo);
        if (ok === false) return false;
        if (!it.needs) C.select?.(it.weapon);
      } else if (it.armor) {
        const P = G.player;
        if (!P || (P.armor || 0) >= 100) { H.notify?.('Ya llevas un chaleco completo', 1800); return false; }
        if (P.addArmor) P.addArmor(it.armor); else P.armor = Math.min(100, (P.armor || 0) + it.armor);
      } else if (it.health) {
        const P = G.player;
        if (!P || P.health >= 100) { H.notify?.('Ya estás como nuevo', 1800); return false; }
        if (P.heal) P.heal(it.health); else P.health = Math.min(100, P.health + it.health);
      }
      G.state.money -= it.price;
      H.notify?.(`Comprado: {${it.label}}`, 1800);
      // refresh owned flags in place (the HUD keeps our array)
      const fresh = build();
      for (let i = 0; i < items.length; i++) Object.assign(items[i], fresh[i]);
      return true;
    }, { title: 'ARMERÍA TORNILLO', subtitle: 'Género de calidad · abrígate', onClose: () => { this._inShop = false; } });
  }

  // Túnel La Espuma, car wash. In peace: wash, repair and coloured wax. With the police behind: a hiding place. He pays, stands still in
  // a cloud of foam and the patrols pass by; the search cools down one star at a time while nobody has seen him go in and he keeps calm.
  _sprayInside(tr) {
    const G = this.G, v = G.player?.vehicle, Po = G.police;
    if (!v || this._seq || this.cut) return;
    const wanted = Po?.wanted || 0;
    const sp = Math.abs(v.speed || 0);
    if (sp > 1.5) {
      if (tr.foam) tr.foam.last = this._t;
      if (!(tr._h2 & 1)) { tr._h2 |= 1; G.hud?.help?.('La Espuma · Detén el coche dentro del túnel', 2200); }
      return;
    }
    if (tr.foam || wanted > 0) {
      if (tr.foam) { this._foam(tr, v, Po, wanted); return; }
      if (Po && !Po.evading && (Po.t - Po.seenT) < 1.5) {
        if (!(tr._h2 & 2)) { tr._h2 |= 2; G.hud?.help?.('¡Te están viendo! La espuma no tapa eso: dobla un par de esquinas y vuelve.', 3200); }
        return;
      }
      if ((G.state.money || 0) < 80) { if (!(tr._h2 & 4)) { tr._h2 |= 4; G.hud?.help?.(`La Espuma: necesitas ${money(80)}`, 2500); } return; }
      G.state.money -= 80; tr.foam = { t: 0, last: this._t, step: 0, puff: 0 }; G.hud?.notify?.(`Programa largo, sin preguntas · −${money(80)}`, 2600); G.hud?.help?.('Quieto dentro de la espuma: la búsqueda se enfría', 5000);
      return;
    }
    const price = 100;
    if (!(tr._h2 & 8)) { tr._h2 |= 8; G.hud?.help?.(`La Espuma · Pulsa Intro para lavar, reparar y encerar en otro color (${money(price)})`, 6000); }
    if (this._missionPressed()) {
      if ((G.state.money || 0) < price) { G.hud?.help?.(`La Espuma: necesitas ${money(price)}`, 2500); return; }
      this._spraySequence(v, price);
    }
  }
  _foam(tr, v, Po, wanted) {
    const F = tr.foam, G = this.G, dt = clamp(this._t - F.last, 0, 0.2); F.last = this._t; F.t += dt; F.step += dt; F.puff -= dt;
    if (Po) Po.foamT = Po.t;                                                    // patrols cannot make him out in there (police._know)
    const x = v.position.x, z = v.position.z;
    if (F.puff <= 0) { F.puff = 0.1; const S = G.vehicles?.smoke; for (let i = 0; S && i < 5; i++) { const q = Math.random() * TAU, e = 0.9 + Math.random() * 1.9, w = i % 2 ? 1 : 0.94; S.spawn(x + Math.cos(q) * e, 0.3 + Math.random() * 1.5, z + Math.sin(q) * e, (Math.random() - 0.5) * 0.5, 0.15 + Math.random() * 0.3, (Math.random() - 0.5) * 0.5, 1.9, 0.7, 1.7, w, 0.98, 1, 0.62, 0.96, 0.99, 1, -0.05, 1.2); } const a = Math.random() * TAU, r = 0.8 + Math.random() * 2; this.burst.emit(x + Math.cos(a) * r, 0.7 + Math.random() * 1.4, z + Math.sin(a) * r, 9, ['#ffffff', '#dff6ff', '#ffd9ec'][(Math.random() * 3) | 0], 1.1, 1.4); if (Math.random() < 0.2) G.audio?.play?.('splash', { position: v.position, volume: 0.25, pitch: 2.2 }); }
    if (F.step > 4 && wanted > 0) { F.step = 0; if (wanted > 1) { Po.setWanted(wanted - 1); G.hud?.notify?.('Pasan de largo…', 1400); } else Po.clear(); }
    if ((Po?.wanted || 0) > 0) return;
    tr.foam = null; tr.armed = false; tr._h2 = 15; G.vehicles?.repair?.(v); this.burst.emit(x, 1.4, z, 40, '#ffffff', 4, 3); G.audio?.play?.('cash', { volume: 0.6 });
    G.hud?.notify?.('Coche limpio, conciencia más o menos: ya nadie te busca', 3400); G.events?.emit?.('missions:spray', { v, color: null });
  }
  _spraySequence(v, price) {
    const G = this.G, rig = G.cameraRig;
    G.state.money -= price;
    G.hud?.help?.('', 0);
    const pal = ['#e3122d', '#2de2e6', '#ff3d8b', '#ffd23f', '#1b1b1f', '#f4f6f8', '#3ddc84', '#7a3cff', '#ff9f1c', '#2a5fd8'];
    let col = pal[(Math.random() * pal.length) | 0];
    if (v.color?.getHexString && ('#' + v.color.getHexString()) === col) col = pal[(pal.indexOf(col) + 3) % pal.length];
    const h = v.heading || 0, fx = Math.sin(h), fz = Math.cos(h);
    const px = v.position.x, pz = v.position.z;
    let painted = false;
    const paint = () => {
      if (painted) return;
      painted = true;
      if (G.vehicles?.respray) G.vehicles.respray(v, col); else v.color?.set?.(col);
      G.vehicles?.repair?.(v);
      if (v.plate !== undefined) v.plate = 'PP-' + String(1000 + ((Math.random() * 9000) | 0));
    };
    const seq = {
      t: 0, skipTo: 3.0,
      update: (dt) => {
        seq.t += dt;
        const t = seq.t;
        v.velocity?.set?.(0, 0, 0); v.speed = 0;
        if (rig?.setCinematic) {
          if (t < 1.6) rig.setCinematic({ x: px - fx * 10 + fz * 3, y: 3.2, z: pz - fz * 10 - fx * 3 }, { x: px, y: 1.2, z: pz }, 46, t < 0.06);
          else rig.setCinematic({ x: px + fx * 7.5 + fz * 2.5, y: 1.5, z: pz + fz * 7.5 - fx * 2.5 }, { x: px, y: 0.9, z: pz }, 42, t < 1.66);
        }
        if (t > 0.25 && !seq.door) { seq.door = 1; G.audio?.play?.('door', { volume: 0.9, pitch: 0.55 }); }
        if (t > 0.6 && !seq.black) { seq.black = 1; this._fade(1, 0.45); }
        if (t > 1.1 && !painted) { paint(); G.audio?.play?.('splash', { volume: 0.5, pitch: 2.2 }); }
        if (t > 1.35 && !seq.hiss) { seq.hiss = 1; G.audio?.play?.('splash', { volume: 0.4, pitch: 2.6 }); }
        if (t > 1.65 && !seq.open) { seq.open = 1; this._fade(0, 0.7); G.audio?.play?.('door', { volume: 0.9, pitch: 0.6 }); }
        if (t > 2.1 && !seq.fx) { seq.fx = 1; this.burst.emit(px, 1.4, pz, 40, col, 4, 3); G.audio?.play?.('cash', { volume: 0.7 }); }
        return t > 3.6;
      },
      finish: () => {
        paint();
        G.cameraRig?.snapBehind?.();
        G.hud?.notify?.(`La Espuma: limpio, reparado y con cera de color · −${money(price)}`, 3600);
        G.events?.emit?.('missions:spray', { v, color: col });
        this.tSpray.armed = false;
      },
    };
    this._startSeq(seq);
  }

  _saveAtSafehouse() {
    const G = this.G;
    if (this.run || this.side) { if (this.run?.def.id !== 'calor') G.hud?.help?.('No puedes guardar durante un encargo', 2200); this.tSafe._h2 = 1; return; }
    if (G.police?.wanted > 0) { G.hud?.help?.('No puedes guardar con la policía detrás', 2200); return; }
    try { G.save?.(); } catch (e) { console.error('[missions save]', e); }
    G.hud?.notify?.('Partida guardada', 2200);
    G.hud?.help?.('Tu piso · Pulsa Intro para dormir 6 horas', 4000);
    G.audio?.play?.('ui');
    this._sleepOk = true;
  }
  _safehouseInside() {
    const G = this.G;
    // re-try the save once the mission that blocked it is over
    if (this.tSafe._h2 === 1 && !this.run && !this.side) { this.tSafe._h2 = 0; this._saveAtSafehouse(); return; }
    if (!this._sleepOk || this.run || this.side || this._seq) return;
    if (this._missionPressed()) {
      this._sleepOk = false;
      const from = G.time.hour;
      const fmtH = (hh) => { hh = ((hh % 24) + 24) % 24; return String(Math.floor(hh)).padStart(2, '0') + ':' + String(Math.floor((hh % 1) * 60)).padStart(2, '0'); };
      const seq = {
        t: 0, skipTo: 2.6,
        update: (dt) => {
          seq.t += dt;
          const t = seq.t;
          if (t > 0.05 && !seq.black) { seq.black = 1; this._fade(1, 0.6); }
          const k = smooth01(0.7, 2.6, t);
          G.time.hour = (from + 6 * k) % 24;
          if (t > 0.6) this._overlayText(fmtH(G.time.hour), t > 2.6 ? 'Como nuevo' : 'Durmiendo…');
          if (t > 2.7 && !seq.up) {
            seq.up = 1;
            G.player?.heal?.(100);
            if (G.player && !G.player.heal) G.player.health = 100;
            try { G.save?.(); } catch (e) { /* ignore */ }
            this._fade(0, 0.8);
          }
          return t > 3.3;
        },
        finish: () => {
          G.time.hour = (from + 6) % 24;
          G.hud?.notify?.(`Has dormido 6 horas · ${fmtH(G.time.hour)} · Partida guardada`, 3200);
        },
      };
      this._startSeq(seq);
    }
  }

  // =========================================================================== save / stats / debug
  serialize() {
    return {
      campaign: CAMPAIGN_V, storyIndex: this.storyIndex,
      shells: [...this.shellsFound],
      jumps: [...this.jumpsDone],
      raceBest: this.raceBest,
      deliveryBest: this.deliveryBest,
      stats: { ...this.data },
      extra: { done: [...this.extraDone], best: { ...this.extraBest } },
    };
  }
  deserialize(o) {
    if (!o || typeof o !== 'object') return;
    this._abortAll(true); this._kept.clear();
    // a save of the previous story keeps money, weapons, cars, shells, jumps and records, and begins this one (see _migrated)
    const v4 = o.campaign === 4, old = o.campaign !== CAMPAIGN_V && !v4; this._old = old && (o.storyIndex | 0) > 0;
    this.storyIndex = old ? 0 : clamp(v4 ? storyFrom4(o.storyIndex | 0) : o.storyIndex | 0, 0, STORY.length);
    this.shellsFound = new Set((o.shells || []).filter((n) => Number.isInteger(n) && n >= 0 && n < SHELL_COUNT));
    for (const s of this.shells) s.found = this.shellsFound.has(s.id);
    this.jumpsDone = new Set((o.jumps || []).filter((s) => typeof s === 'string'));
    this.raceBest = Number.isFinite(o.raceBest) ? o.raceBest : null;
    this.deliveryBest = o.deliveryBest | 0;
    if (o.stats && typeof o.stats === 'object') for (const k of Object.keys(this.data)) if (Number.isFinite(o.stats[k])) this.data[k] = o.stats[k];
    if (old) this.data.missions = 0;
    this.extraDone = new Set((o.extra?.done || []).filter((x) => typeof x === 'string')); // absent in v1 saves
    this.extraBest = { ...(o.extra?.best || {}) };
    if (this._ready) this._placeStoryMarker();
  }
  // the whole save is in: what people thought of somebody else and the choices of the other story go; premises and rent stay
  _migrated() {
    if (!this._old) return; this._old = false;
    const V = this.G.vida; if (V) { V.flags = V.flags?.rent === false ? { rent: false } : {}; V.rel = {}; }
    this._later2(2.5, () => this.G.hud?.notify?.('Historia nueva: {Línea Roja}. Tu dinero, tus coches, tus conchas y tus saltos siguen contigo', 8000));
  }
  stats() {
    const rb = this.raceBest;
    return {
      'Trabajos': `${this.storyIndex}/${STORY.length}`,
      'Conchas doradas': `${this.shellsFound.size}/${SHELL_COUNT}`,
      'Saltos de leyenda': `${this.jumpsDone.size}/${this.jumps.length}`,
      'Récord Carrera del Malecón': rb === null ? '—' : `${Math.floor(rb / 60)}:${String(Math.floor(rb % 60)).padStart(2, '0')},${Math.floor((rb % 1) * 10)}`,
      'Mejor racha de repartos': String(this.deliveryBest),
      'Dinero ganado': money(this.data.earned),
      'Salto más largo': this.data.bestJump ? this.data.bestJump.toFixed(1).replace('.', ',') + ' m' : '—',
    };
  }
  get story() { return STORY; }
  get completion() {
    const tot = STORY.length + this.extras.length + SHELL_COUNT + this.jumps.length + 2;
    const got = this.storyIndex + this.extras.filter((d) => this.extraDone.has(d.id)).length + this.shellsFound.size + this.jumpsDone.size + (this.raceBest !== null ? 1 : 0) + (this.deliveryBest >= 10 ? 1 : 0);
    return Math.round(got / tot * 100);
  }
  // debug helpers (console / tests)
  // index or mission id; from = { name, data } starts at a checkpoint
  debugStart(index = this.storyIndex, skipIntro = true, from = null) {
    const G = this.G;
    if (typeof index === 'string') index = STORY.findIndex((m) => m.id === index);
    G.police?.clear?.(true);
    if (G.state.phase !== 'playing' && G.state.phase !== 'cutscene') G.setPhase?.('playing');
    index = clamp(index | 0, 0, STORY.length - 1);
    return this._launch(STORY[index], index, skipIntro, from);
  }
  debugExtra(id, skipIntro = true, from = null) {
    const def = this.extras.find((d) => d.id === id);
    if (!def) return false;
    this.G.police?.clear?.(true);
    if (this.G.state.phase !== 'playing' && this.G.state.phase !== 'cutscene') this.G.setPhase?.('playing');
    return this._launch(def, -1, skipIntro, from);
  }
  debugComplete() {
    const r = this.run;
    if (r) { this._passStory(r.def.reward); return true; }
    if (this.side) { this._endSide(); return true; }
    return false;
  }
  debugInfo() {
    return {
      storyIndex: this.storyIndex, run: this.run ? { id: this.run.def.id, t: +this.run.t.toFixed(1) } : null,
      side: this.side?.kind || null, objective: this.objective, target: this.target ? { x: Math.round(this.target.x), z: Math.round(this.target.z) } : null,
      markers: this.markers.map((m) => ({ icon: m.icon, x: Math.round(m.x), z: Math.round(m.z), label: m.label })),
      shells: this.shells.map((s) => [Math.round(s.x), Math.round(s.z), s.found ? 1 : 0]),
      jumps: this.jumps.map((j) => [j.id, Math.round(j.ramp.x), Math.round(j.ramp.z)]),
      race: this.raceCps.length, timer: this.timer ? Math.round(this.timer.left) : null, cut: !!this.cut,
    };
  }
}
