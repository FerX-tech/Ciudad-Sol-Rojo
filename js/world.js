// SOL ROJO — Puerto Palmera · World module
// City generation (roads graph, districts, buildings, street furniture), colliders + spatial grid,
// sky dome, day/night cycle, fog, sun with player-following shadows, ocean shader, night lights,
// traffic lights and optional bloom post-processing.
import * as THREE from 'three';
import { makeRng, clamp, lerp, smoothstep, canvasTexture, TAU } from './util.js';
import { BOUNDS, SPECIAL_DOORS, AIRPORT, SALINAS, CLUB, FLIGHT, CAYO } from './layout.js';
import { signMaterial, signs } from './senales.js';
import { RADARES } from './layout.js';
import * as isla from './isla.js';
import * as campo from './campo.js';

// post-processing modules are requested while the page boots (before the service worker takes control of the page)
// and stay optional: if they fail the game runs without bloom
const POST_MODULES = Promise.all([
  import('three/addons/postprocessing/EffectComposer.js'), import('three/addons/postprocessing/RenderPass.js'),
  import('three/addons/postprocessing/UnrealBloomPass.js'), import('three/addons/postprocessing/OutputPass.js'),
]);
POST_MODULES.catch(() => { /* reported by _makePost */ });

// ---------------------------------------------------------------------------------------------
// Constants & layout
// ---------------------------------------------------------------------------------------------
// World extents. Everything that used to assume a 1200 x 1200 m square centred on 0 derives from BOUNDS (js/layout.js):
// raster, collider grid, chunk / cell grids, lamp grid, far shadow, outer walls, and (through world.bounds) hud, player,
// npcs and camera. The city itself still starts at x0 / z0 = -600; it only grows towards +z.
const BX0 = BOUNDS.x0, BX1 = BOUNDS.x1, BZ0 = BOUNDS.z0, BZ1 = BOUNDS.z1;
const CX0 = -600, CZ0 = -600; // where the streets of the city begin; from there out the ground belongs to campo.js
const RW = BX1 - BX0, RH = BZ1 - BZ0; // raster size (1 m cells, row-major in z)
const SIDEWALK = 4;
const CURB_H = 0.15;
// buildings / signs / big props merge into 400 m chunks (few, cheap draw calls: the whole city is ~35k building
// triangles); ground is one mesh; small props + foliage share one material in 100 m cells with distance tiers
const CHUNK = 400, NCH = Math.ceil(RW / CHUNK), NCHZ = Math.ceil(RH / CHUNK);
const M_GROUND = 0, M_BUILD = 1, M_PROP = 2, M_FOL = 3, M_SIGN = 4, M_PROPBIG = 5, M_RELIEF = 6, NMAT = 7, M_SENAL = 7, M_HILL = 8; // M_RELIEF: ledges and fins of the towers
// small props and foliage (most of the triangles) live in a finer grid so frustum / shadow culling and
// distance LOD work per 100 m cell instead of per 200 m chunk
const FCH = 100, NF = Math.ceil(RW / FCH), NFZ = Math.ceil(RH / FCH);
// fine-cell tiers (concatenated per cell, selected per frame with drawRange): 0 = tiny props / roof clutter (near),
// 1 = detail props + foliage (mid), 2 = low-poly far proxies of palms / trees (far)
const LODS = { low: [36, 80, 260], medium: [58, 124, 460], high: [66, 150, 520], max: [125, 215, 700] };
const SHORE_X = 470;
const HILL_K = 32; // metres of ground height at full blue of the lamp grid
const ISLA_X = 560; // east of here the ground belongs to isla.js
const BOULEVARD_X = 385;
const PROM_X0 = 394, PROM_X1 = 402;
const QUAY_Z = -400; // north of this (z < QUAY_Z, top of the map) the coast is a concrete quay (port)
const WATER_Y = -0.6;
const OC = 2, HB = 1024, HA = TAU / HB, HK = 10; // see _makeSight: cell of the map of solid buildings (m), directions of the skyline, steps kept in each
// breakable street furniture: a vehicle closing faster than minSpeed (m/s, normal to the contact) knocks the prop over
// and keeps (1 - speedLoss) of its speed; slower it is solid. half / h = collider half size / height (when not given by
// the placement). veh = collider only seen by vehicles (these props had no collider before: walkers pass as always).
// tall = tips over around its base; otherwise it is thrown and tumbles (rest = resting height of its centre).
const PROP_KINDS = {
  lamp: { minSpeed: 6.0, speedLoss: 0.2, damage: 30, tall: true, half: 0.2, h: 7.5 },
  lampPark: { minSpeed: 4.5, speedLoss: 0.12, damage: 14, tall: true, half: 0.15, h: 3.9, veh: true },
  tree: { minSpeed: 6.0, speedLoss: 0.22, damage: 35, tall: true },
  palm: { minSpeed: 6.5, speedLoss: 0.22, damage: 40, tall: true },
  bench: { minSpeed: 4.0, speedLoss: 0.14, damage: 12, rest: 0.32, h: 0.9, veh: true },
  bin: { minSpeed: 3.5, speedLoss: 0.08, damage: 5, rest: 0.3, half: 0.32, h: 1.0, veh: true },
  hydrant: { minSpeed: 4.5, speedLoss: 0.15, damage: 15, rest: 0.17, half: 0.2, h: 0.8, veh: true, spray: true },
  bollard: { minSpeed: 5.0, speedLoss: 0.2, damage: 20, rest: 0.22, half: 0.24, h: 0.8, veh: true },
  mailbox: { minSpeed: 3.5, speedLoss: 0.06, damage: 4, rest: 0.15, half: 0.22, h: 1.3, veh: true },
  gateArm: { minSpeed: 2.5, speedLoss: 0.05, damage: 4, rest: 0.12, h: 1.25, veh: true }, // barrier of the airport gate
  umbrella: { minSpeed: 2.0, speedLoss: 0.04, damage: 3, rest: 0.4, half: 0.12, h: 2.3, veh: true },
  table: { minSpeed: 2.0, speedLoss: 0.07, damage: 5, rest: 0.35, half: 0.45, h: 0.8, veh: true },
  drum: { minSpeed: 2.5, speedLoss: 0.1, damage: 8, rest: 0.35, half: 0.32, h: 0.9, veh: true },
  cart: { minSpeed: 2.5, speedLoss: 0.1, damage: 8, rest: 0.4, half: 0.45, h: 1.0, veh: true },
  senal: { minSpeed: 2.2, speedLoss: 0.03, damage: 3, rest: 0.12, half: 0.07, h: 2.9, veh: true },
  panel: { minSpeed: 5.0, speedLoss: 0.12, damage: 14, rest: 0.15, half: 1.0, h: 3.6 },
  cone: { minSpeed: 1.0, speedLoss: 0.01, damage: 1, rest: 0.2, half: 0.2, h: 0.6, veh: true },
};
for (const k in PROP_KINDS) PROP_KINDS[k].kind = k;
const PROP_PIECES_MAX = 6, PROP_LIFE = 22, PROP_FADE = 2.5, PROP_RESPAWN_AFTER = 30, PROP_RESPAWN_DIST = 150;
const _pq = new THREE.Quaternion(), _pq2 = new THREE.Quaternion(), _pAxis = new THREE.Vector3(), _pUp = new THREE.Vector3(0, 1, 0);
const _pSphere = new THREE.Sphere(), _pFrustum = new THREE.Frustum(), _pMat = new THREE.Matrix4();

const XL = [-600, -560, -480, -400, -320, -240, -160, -80, 0, 80, 160, 240, 320, 385];
const ZL = [-600, -560, -480, -400, -320, -240, -160, -80, 0, 80, 160, 240, 320, 400, 480, 560, 600];
const X_W = { '-600': 0, '-560': 20, '-320': 18, '0': 18, '385': 18 };
const Z_W = { '-600': 0, '600': 0, '-560': 20, '560': 20, '-320': 18, '0': 18, '320': 18, ...SALINAS.zWidths };
// Las Salinas (z 560..720): its two street lines are kept apart from ZL so that everything of the old city keeps its
// node ids, block order and random placement; nodes, edges and blocks of the south are appended after the old ones
const ZS = [560, ...SALINAS.zLines], ZS1 = ZS[ZS.length - 1];
const widthX = (x) => (X_W[x] !== undefined ? X_W[x] : 12);
const widthZ = (z) => (Z_W[z] !== undefined ? Z_W[z] : 12);
const X_NAMES = {
  '-560': 'Autopista del Oeste', '-480': 'Calle Hibisco', '-400': 'Calle Gaviota', '-320': 'Avenida de los Pinos',
  '-240': 'Calle Caracola', '-160': 'Calle Velero', '-80': 'Calle Ancla', '0': 'Avenida Central', '80': 'Calle Mango',
  '160': 'Calle Sirena', '240': 'Calle Flamenco', '320': 'Calle Coral', '385': 'Bulevar del Mar',
};
const Z_NAMES = {
  '-560': 'Autopista Norte', '-480': 'Calle Grúa', '-400': 'Calle Ostra', '-320': 'Avenida del Puerto', '-240': 'Calle Brisa',
  '-160': 'Calle Delfín', '-80': 'Calle Faro', '0': 'Avenida Libertad', '80': 'Calle Marea', '160': 'Calle Arena',
  '240': 'Calle Tortuga', '320': 'Avenida Altamira', '400': 'Calle Jazmín', '480': 'Calle Mirador', '560': 'Autopista Sur',
  ...SALINAS.zNames,
};
const MAIN_X = new Set([-560, -320, 0, 385]);
const MAIN_Z = new Set([-560, -320, 0, 320, 560, ...SALINAS.mainZ]);

// zones that merge several grid cells (edges inside them are removed from the road graph)
const ZONES = [
  { name: 'port', district: 'port', lx0: -80, lx1: 385, lz0: -560, lz1: -400, rect: [-74, 376, -550, -406], walk: { nx: 1, px: 1, nz: 1, pz: 1 } },
  { name: 'park', district: 'park', lx0: -160, lx1: 0, lz0: 240, lz1: 400, rect: [-154, -9, 246, 394], walk: { nx: 1, px: 1, nz: 1, pz: 1 } },
  // the verges, open where the roads of the country come in
  ...[[-600, -335], [-305, 305], [335, 600]].map(([a, b]) => ({ name: 'edgeW', district: 'edge', rect: [-600, -570, a, b], walk: { px: 1 } })),
  ...[[-570, -14], [14, 304], [336, 376]].map(([a, b]) => ({ name: 'edgeS', district: 'edge', rect: [a, b, -600, -570], walk: { pz: 1 } })),
];

// special buildings by grid cell (lower-left line coordinates)
const SPECIALS = [
  { kind: 'safehouse', lx: 240, lz: 80, front: 'nx' },
  { kind: 'hospital', lx: 80, lz: 240, front: 'nz' },
  { kind: 'police', lx: -160, lz: -160, front: 'pz' },
  { kind: 'garage', lx: -240, lz: -400, front: 'pz' },
  { kind: 'spray', lx: 80, lz: -400, front: 'pz' },
  { kind: 'gunshop', lx: -80, lz: -320, front: 'pz' },
  { kind: 'cinema', lx: 240, lz: 240, front: 'px' },
  { kind: 'gas', lx: -320, lz: 160, front: 'px' },
  { kind: 'gas', lx: 160, lz: 400, front: 'nz' },
  { kind: 'gas', lx: 160, lz: -320, front: 'nz' },
  { kind: 'gas', lx: -480, lz: -160, front: 'px' },
  { kind: 'rampLot', lx: 80, lz: 400, front: 'nz' },
  { kind: 'rampLot', lx: -400, lz: -480, front: 'pz' },
  { kind: 'motel', lx: -480, lz: 480, front: 'nx' },
  { kind: 'plaza', lx: -80, lz: -80, front: 'pz' },
  { kind: 'workshop', lx: 240, lz: -160, front: 'pz' },
];
// names on the doors of the special buildings that win over the ones of layout.js (the ids belong to saved games)
const DOOR_NAMES = { safehouse: 'Piso de Daniel', gunShop: 'Armería Tornillo', garage: 'Taller Quintana', valcarcel: 'Torre Aldana' };
// the 24 cells of Las Salinas by 'lx,lz' (see _genSalinas)
const SAL_CELLS = {
  '-560,560': 'pans', '-480,560': 'pans', '-400,560': 'works', '-320,560': 'naves', '-240,560': 'flats', '-160,560': 'gas',
  '-80,560': 'flats', '0,560': 'plaza', '80,560': 'flats', '160,560': 'naves', '240,560': 'flats', '320,560': 'sea',
  '-560,640': 'pans', '-480,640': 'naves', '-400,640': 'rental', '-320,640': 'motel', '-240,640': 'naves', '-160,640': 'flats',
  '-80,640': 'hotel', '0,640': 'parking', '80,640': 'hotel', '160,640': 'flats', '240,640': 'naves', '320,640': 'club',
};
// blocks along the airport side of Avenida del Aeropuerto (kerb only) and the one inside the Camino de los Hangares loop
const AIR_BLOCKS = [
  { name: 'airKerbW', rect: [-550, -406, 729, 742], walk: { nz: 1 } },
  { name: 'airLoop', rect: [-394, -246, 729, 874], walk: { nx: 1, px: 1, nz: 1, pz: 1 } },
  { name: 'airKerb1', rect: [-234, 257, 729, 742], walk: { nz: 1 } },
  { name: 'airKerb2', rect: [273, 394, 729, 742], walk: { nz: 1 } },
];
// Main entrances that keep their view: [x, z, heading out of the door, half width, depth]. Lamps, palms and small props that the
// furniture generator puts in front of them move aside along the pavement (positions of the doors: _genDoors).
const CLEAR_FRONTS = [[-120, -94, 0, 3.6, 16], [-54.8, 17.3, Math.PI, 3.6, 16], [38, -16, 0, 3.6, 16], [120, 262, Math.PI, 4, 18], [310, 278.5, Math.PI / 2, 5, 14], [250, 118, -Math.PI / 2, 2.6, 12], [-41.5, 698, 0, 4, 22], [120, 698, 0, 4, 22],
  [362, 678, Math.PI / 2, 6, 40], [0, 746, Math.PI, 5, 20], [-376, 735, Math.PI, 3.6, 12], [274.8, -92.6, 0, 8.4, 14], [178.8, 629, 0, 8.4, 14], [-47.9, -250, 0, 2.6, 12], [101, 770, Math.PI, 3, 10]];
function clearFront(x, z) {
  for (const [ax, az, h, w, d] of CLEAR_FRONTS) {
    const nx = Math.round(Math.sin(h)), nz = Math.round(Math.cos(h)), out = (x - ax) * nx + (z - az) * nz, lat = (x - ax) * nz - (z - az) * nx;
    if (out > -1 && out < d && Math.abs(lat) < w) { const k = (lat < 0 ? -w : w) - lat; return [x + nz * k, z - nx * k]; }
  }
  return [x, z];
}
const PROM_Z1 = 945; // south end of the promenade (the runway platform starts at z = 960)

const FACING = { pz: 0, nz: Math.PI, px: Math.PI / 2, nx: -Math.PI / 2 };

// facade styles: atlas tile index, tile size in metres (width, height), bay & floor size
const FS = {
  glassBlue: { tile: 0, tw: 12, th: 14.4, bay: 3, floor: 3.6 },
  glassTeal: { tile: 1, tw: 12, th: 14.4, bay: 3, floor: 3.6 },
  glassBronze: { tile: 2, tw: 12, th: 14.4, bay: 3, floor: 3.6 },
  office: { tile: 3, tw: 12, th: 14.4, bay: 3, floor: 3.6 },
  decoA: { tile: 4, tw: 14, th: 14, bay: 3.5, floor: 3.5 },
  decoB: { tile: 5, tw: 14, th: 14, bay: 3.5, floor: 3.5 },
  apt: { tile: 6, tw: 12.8, th: 12.8, bay: 3.2, floor: 3.2 },
  house: { tile: 7, tw: 12, th: 12, bay: 3, floor: 3 },
  villa: { tile: 8, tw: 16, th: 14, bay: 4, floor: 3.5 },
  brick: { tile: 9, tw: 16, th: 12, bay: 4, floor: 3 },
  shop: { tile: 10, tw: 16, th: 4.5, bay: 4, floor: 4.5 },
  lime: { tile: 15 + 32, tw: 26, th: 26, bay: 26, floor: 26 }, // concrete tile, lime-washed (see atFlag in the shader)
  hall: { tile: 1 + 16, tw: 16, th: 12.6, bay: 4, floor: 3.2 }, // teal curtain wall, lit all night
  container: { tile: 14, tw: 6, th: 2.6, bay: 6, floor: 2.6 },
  concrete: { tile: 15, tw: 8, th: 8, bay: 2, floor: 3 },
};
const T_ROOF_GRAVEL = 11, T_ROOF_CONC = 12, T_ROOF_TERRA = 13;
// ground atlas tiles
const G_ASPH = 0, G_ROAD = 1, G_MAIN = 2, G_ZEBRA = 3, G_PAVER = 4, G_CURB = 5, G_GRASS = 6, G_SAND = 7,
  G_PLAZA = 8, G_PARK = 9, G_PORT = 10, G_PATH = 11, G_DIRT = 12, G_PROM = 13, G_COURT = 14, G_POOL = 15,
  G_RUNWAY = 16, G_APRON = 17, G_SALT = 18, G_SALTLAND = 19, G_DRYGRASS = 21, G_PAINT = 23, G_ROWS = 6;
// not an atlas tile: brine of the salt pans (uv = 0..1 inside the pan, vertex colour = brine), made in the ground shader
const G_BRINE = 24;

// shop fronts that the deco block of the workshop used before it had one (see _genSpecial)
const WORKSHOP_SEQ = 16;
// doors of 3.0 whose houses are gone with the old island: the ones of the new village that take their place in old saves
const OLD_DOORS = { house_735_440: 'isla_tasca', house_739_415: 'isla_tasca', house_739_465: 'isla_tasca', house_756_415: 'isla_tienda', house_756_465: 'isla_tienda', house_771_415: 'isla_tienda', house_771_465: 'isla_tienda', shop_food_840_422: 'isla_tienda', house_784_415: 'isla_horno', house_784_465: 'isla_horno', house_785_440: 'isla_horno' };
const PAL = {
  deco: ['#f9b4c8', '#a7e8d0', '#fff0a5', '#a9d6f5', '#ffc9a3', '#d9bdf5', '#f7f3ea', '#b5f0e8', '#ffd1dc', '#fde2c0'],
  decoAccent: ['#20a9a3', '#ff5f8f', '#ffb347', '#4d7cff', '#ffffff', '#e84a5f', '#7a4dff'],
  apt: ['#efe2cf', '#e8c9a8', '#f3d9b1', '#dcb8a0', '#cfd8dc', '#f0e6d8', '#e6d0c0', '#c9b79c', '#f2d4c4', '#d9e4d2'],
  house: ['#f2efe6', '#b9d7e8', '#f3e2a9', '#c8e3c1', '#f4c7b8', '#e0d4f0', '#ffffff', '#ffe0c2'],
  roof: ['#c8643c', '#a8553a', '#7d6a5a', '#5f6670', '#b0703f', '#8c4a3a'],
  container: ['#c0392b', '#2e86de', '#e67e22', '#27ae60', '#ecf0f1', '#8e44ad', '#d35400', '#16a085', '#7f8c8d', '#f1c40f', '#1e3799'],
  car: ['#d63031', '#0984e3', '#fdcb6e', '#dfe6e9', '#2d3436', '#00b894', '#e17055', '#6c5ce7'],
  umbrella: [['#ff3d8b', '#ffffff'], ['#2de2e6', '#ffffff'], ['#ffb347', '#ffffff'], ['#ff5f6d', '#ffe66d'], ['#4d7cff', '#ffffff'], ['#00b894', '#ffeaa7']],
  // Las Salinas: sun-bleached lime and salt, turquoise trims
  salFlat: ['#f3eee2', '#e9dccb', '#dfe9e4', '#f2dcd2', '#e6e2d6', '#d8e6e6', '#f6ead0'],
  salNave: ['#f1ece1', '#e4ddd0', '#dbe6e3', '#ecd9cd', '#d9d6cd'],
  salTrim: ['#35b3aa', '#2a9d9a', '#5fc9bf', '#e8836b', '#35b3aa'],
  brine: ['#f0a0a8', '#e88a94', '#d9707f', '#9fdcd2', '#7cc9c4', '#cfe8e4', '#e9b98a', '#f3c3bd'],
  neon: ['#ff3d8b', '#2de2e6', '#ffb347', '#b46bff', '#57ff8a', '#ff5f3a'],
};

const _c = new THREE.Color();
// height of the top of a collider at (x, z). Flat boxes: c.h. Sloping roofs: slope = [axis 'x' | 'z', a, ya, b, yb], a
// plane from height ya at coordinate a to yb at b (c.h is then the highest point)
const colTop = (c, x, z) => { const s = c.slope; return s ? s[2] + (s[4] - s[2]) * clamp(((s[0] === 'x' ? x : z) - s[1]) / (s[3] - s[1]), 0, 1) : c.h; };
function hexRGB(hex, out) { _c.set(hex); out[0] = _c.r; out[1] = _c.g; out[2] = _c.b; return out; }

// ---------------------------------------------------------------------------------------------
// Geometry accumulator (growable typed arrays). One per (chunk, material).
// ---------------------------------------------------------------------------------------------
class Bucket {
  constructor(spec) {
    this.spec = spec; this.nv = 0; this.ni = 0;
    this.pos = new Float32Array(3 * 2048); this.nor = new Float32Array(3 * 2048); this.col = new Uint8Array(3 * 2048);
    if (spec.uv) this.uv = new Float32Array(2 * 2048);
    if (spec.tile) this.tile = new Float32Array(2048);
    if (spec.sway) { this.sway = new Float32Array(2048); this.leaf = new Uint8Array(2 * 2048); this.l0 = 0; this.l1 = 0; } // aLeaf: see patchFoliage
    this.idx = new Uint32Array(4096);
    this.r = 255; this.g = 255; this.b = 255; this.t = 0; this.s = 0;
  }
  color(hex) { _c.set(hex); this.r = Math.round(_c.r * 255); this.g = Math.round(_c.g * 255); this.b = Math.round(_c.b * 255); return this; }
  rgb(r, g, b) { this.r = Math.round(clamp(r, 0, 1) * 255); this.g = Math.round(clamp(g, 0, 1) * 255); this.b = Math.round(clamp(b, 0, 1) * 255); return this; }
  _growV() {
    const n = this.pos.length / 3 * 2;
    const g = (a, k) => { const b = new a.constructor(n * k); b.set(a); return b; };
    this.pos = g(this.pos, 3); this.nor = g(this.nor, 3); this.col = g(this.col, 3);
    if (this.uv) this.uv = g(this.uv, 2);
    if (this.tile) this.tile = g(this.tile, 1);
    if (this.sway) { this.sway = g(this.sway, 1); this.leaf = g(this.leaf, 2); }
  }
  _growI() { const b = new Uint32Array(this.idx.length * 2); b.set(this.idx); this.idx = b; }
  v(x, y, z, nx, ny, nz, u = 0, w = 0) {
    if (this.nv * 3 + 3 > this.pos.length) this._growV();
    const i = this.nv, i3 = i * 3;
    this.pos[i3] = x; this.pos[i3 + 1] = y; this.pos[i3 + 2] = z;
    this.nor[i3] = nx; this.nor[i3 + 1] = ny; this.nor[i3 + 2] = nz;
    this.col[i3] = this.r; this.col[i3 + 1] = this.g; this.col[i3 + 2] = this.b;
    if (this.uv) { this.uv[i * 2] = u; this.uv[i * 2 + 1] = w; }
    if (this.tile) this.tile[i] = this.t;
    if (this.sway) { this.sway[i] = this.s; this.leaf[i * 2] = this.l0; this.leaf[i * 2 + 1] = this.l1; }
    this.nv++;
    return i;
  }
  tri(a, b, c) {
    if (this.ni + 3 > this.idx.length) this._growI();
    this.idx[this.ni++] = a; this.idx[this.ni++] = b; this.idx[this.ni++] = c;
  }
  // quad a(bl) b(br) c(tr) d(tl), counter-clockwise seen from the front. uv per corner
  quad(ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz, u0 = 0, v0 = 0, u1 = 1, v1 = 1) {
    const ex = bx - ax, ey = by - ay, ez = bz - az, fx = dx - ax, fy = dy - ay, fz = dz - az;
    let nx = ey * fz - ez * fy, ny = ez * fx - ex * fz, nz = ex * fy - ey * fx;
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    const i = this.v(ax, ay, az, nx, ny, nz, u0, v0);
    this.v(bx, by, bz, nx, ny, nz, u1, v0);
    this.v(cx, cy, cz, nx, ny, nz, u1, v1);
    this.v(dx, dy, dz, nx, ny, nz, u0, v1);
    this.tri(i, i + 1, i + 2); this.tri(i, i + 2, i + 3);
  }
  // horizontal quad facing up (or down) covering x0..x1, z0..z1 at height y, uv = world / scale
  hquad(x0, z0, x1, z1, y, scale = 1, down = false, uo = 0, vo = 0) {
    const u0 = x0 / scale + uo, u1 = x1 / scale + uo, w0 = -z1 / scale + vo, w1 = -z0 / scale + vo;
    if (!down) this.quad(x0, y, z1, x1, y, z1, x1, y, z0, x0, y, z0, u0, w0, u1, w1);
    else this.quad(x0, y, z0, x1, y, z0, x1, y, z1, x0, y, z1, u0, w1, u1, w0);
  }
  // axis aligned box with flat shading (no uv semantics) — for props
  box(x0, y0, z0, x1, y1, z1, bottom = false) {
    this.quad(x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1);
    this.quad(x1, y0, z0, x0, y0, z0, x0, y1, z0, x1, y1, z0);
    this.quad(x1, y0, z1, x1, y0, z0, x1, y1, z0, x1, y1, z1);
    this.quad(x0, y0, z0, x0, y0, z1, x0, y1, z1, x0, y1, z0);
    this.quad(x0, y1, z1, x1, y1, z1, x1, y1, z0, x0, y1, z0);
    if (bottom) this.quad(x0, y0, z0, x1, y0, z0, x1, y0, z1, x0, y0, z1);
  }
  // rotated box: centre (cx, cy=bottom, cz), half sizes, rotation about Y
  rbox(cx, y0, cz, hx, h, hz, rot) {
    const c = Math.cos(rot), s = Math.sin(rot);
    // local (lx, lz) -> world: x = cx + lx*c + lz*s ; z = cz - lx*s + lz*c   (heading convention rotation)
    const P = (lx, lz) => [cx + lx * c + lz * s, cz - lx * s + lz * c];
    const a = P(-hx, hz), b = P(hx, hz), d = P(hx, -hz), e = P(-hx, -hz);
    const y1 = y0 + h;
    this.quad(a[0], y0, a[1], b[0], y0, b[1], b[0], y1, b[1], a[0], y1, a[1]);
    this.quad(d[0], y0, d[1], e[0], y0, e[1], e[0], y1, e[1], d[0], y1, d[1]);
    this.quad(b[0], y0, b[1], d[0], y0, d[1], d[0], y1, d[1], b[0], y1, b[1]);
    this.quad(e[0], y0, e[1], a[0], y0, a[1], a[0], y1, a[1], e[0], y1, e[1]);
    this.quad(a[0], y1, a[1], b[0], y1, b[1], d[0], y1, d[1], e[0], y1, e[1]);
  }
  build() {
    if (!this.nv) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos.slice(0, this.nv * 3), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(this.nor.slice(0, this.nv * 3), 3));
    g.setAttribute('color', new THREE.BufferAttribute(this.col.slice(0, this.nv * 3), 3, true));
    if (this.uv) g.setAttribute('uv', new THREE.BufferAttribute(this.uv.slice(0, this.nv * 2), 2));
    if (this.tile) g.setAttribute('aTile', new THREE.BufferAttribute(this.tile.slice(0, this.nv), 1));
    if (this.sway) { g.setAttribute('aSway', new THREE.BufferAttribute(this.sway.slice(0, this.nv), 1)); g.setAttribute('aLeaf', new THREE.BufferAttribute(this.leaf.slice(0, this.nv * 2), 2, true)); }
    g.setIndex(new THREE.BufferAttribute(this.idx.slice(0, this.ni), 1));
    g.computeBoundingSphere(); g.computeBoundingBox();
    return g;
  }
}

// Template = small reusable mesh (vertex colours, optional sway) appended many times with a transform
class Template {
  constructor() { this.p = []; this.n = []; this.c = []; this.s = []; this.l = []; this.i = []; } // l: aLeaf pairs (0..1), only for leaves
  add(geom, matrix, hex, sway = 0, swayFn = null) {
    const g = geom.index ? geom : geom;
    const m = matrix || new THREE.Matrix4();
    const nm = new THREE.Matrix3().getNormalMatrix(m);
    const pa = g.attributes.position, na = g.attributes.normal;
    const base = this.p.length / 3;
    const v = new THREE.Vector3(), nv = new THREE.Vector3();
    const col = typeof hex === 'function' ? null : new THREE.Color(hex);
    for (let k = 0; k < pa.count; k++) {
      v.fromBufferAttribute(pa, k).applyMatrix4(m);
      nv.fromBufferAttribute(na, k).applyMatrix3(nm).normalize();
      this.p.push(v.x, v.y, v.z); this.n.push(nv.x, nv.y, nv.z);
      const cc = col || new THREE.Color(hex(k, v));
      this.c.push(cc.r, cc.g, cc.b);
      this.s.push(swayFn ? swayFn(v) : sway);
    }
    if (g.index) for (let k = 0; k < g.index.count; k++) this.i.push(base + g.index.getX(k));
    else for (let k = 0; k < pa.count; k++) this.i.push(base + k);
    geom.dispose?.();
    return this;
  }
  // raw triangle-strip leaf etc: verts [[x,y,z],...], tris [[a,b,c]...]
  raw(verts, tris, hexFn, swayFn) {
    const base = this.p.length / 3;
    const nrm = verts.map(() => [0, 0, 0]);
    for (const [a, b, c] of tris) {
      const A = verts[a], B = verts[b], C = verts[c];
      const ex = B[0] - A[0], ey = B[1] - A[1], ez = B[2] - A[2], fx = C[0] - A[0], fy = C[1] - A[1], fz = C[2] - A[2];
      const nx = ey * fz - ez * fy, ny = ez * fx - ex * fz, nz = ex * fy - ey * fx;
      for (const k of [a, b, c]) { nrm[k][0] += nx; nrm[k][1] += ny; nrm[k][2] += nz; }
    }
    verts.forEach((P, k) => {
      const N = nrm[k]; const l = Math.hypot(N[0], N[1], N[2]) || 1;
      this.p.push(P[0], P[1], P[2]); this.n.push(N[0] / l, N[1] / l, N[2] / l);
      const cc = new THREE.Color(hexFn(k, P)); this.c.push(cc.r, cc.g, cc.b);
      this.s.push(swayFn ? swayFn(P) : 0);
    });
    for (const [a, b, c] of tris) this.i.push(base + a, base + b, base + c);
    return this;
  }
  // frond: raw() with (along, across) of every vertex, so the shader can cut the leaflets
  frond(verts, tris, hexFn, swayFn, leaf) { const b = this.p.length / 3; this.raw(verts, tris, hexFn, swayFn); leaf.forEach((l, k) => { this.l[(b + k) * 2] = 0.2 + 0.8 * l[0]; this.l[(b + k) * 2 + 1] = l[1]; }); return this; }
  // sprig: one square of leaves standing out of the crown toward (dx, dy, dz); the shader cuts the leaves
  card(x, y, z, dx, dy, dz, size, hex, C, roll, sway = 0.4) {
    const d = new THREE.Vector3(dx, dy, dz).normalize(), a = new THREE.Vector3(-d.z, 0, d.x).normalize().applyAxisAngle(d, roll), b = this.p.length / 3, col = new THREE.Color(hex);
    for (const [u, v] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) {
      const px = x + a.x * u * size * 0.45 + d.x * v * size, py = y + a.y * u * size * 0.45 + d.y * v * size - v * size * 0.18, pz = z + a.z * u * size * 0.45 + d.z * v * size, nx = px - C[0], ny = py - C[1] + 0.9, nz = pz - C[2], l = Math.hypot(nx, ny, nz) || 1, i = this.p.length / 3;
      this.p.push(px, py, pz); this.n.push(nx / l, ny / l, nz / l); this.c.push(col.r, col.g, col.b); this.s.push(sway + v * 0.25); this.l[i * 2] = 0.1255 + u * 0.0157; this.l[i * 2 + 1] = v;
    }
    this.i.push(b, b + 1, b + 2, b, b + 2, b + 3); return this;
  }
  // ball of leaves: a lumpy ellipsoid with round shading; normals fan out from (cx, cy, cz), the middle of the whole crown,
  // and the lower part is darker. The shader breaks its outline into leaves
  blob(det, x, y, z, rx, ry, rz, hex, C, rng, sway = 0.35) {
    const g = new THREE.IcosahedronGeometry(1, det), pa = g.attributes.position, key = new Map(), base = this.p.length / 3, col = new THREE.Color(hex);
    for (let k = 0; k < pa.count; k++) {
      const a = pa.getX(k), b = pa.getY(k), c = pa.getZ(k), id = a.toFixed(3) + b.toFixed(3) + c.toFixed(3); let i = key.get(id);
      if (i === undefined) {
        const j = 0.9 + rng() * 0.22, px = x + a * rx * j, py = y + b * ry * j, pz = z + c * rz * j;
        let nx = a / rx + (px - C[0]) * 0.35, ny = b / ry + (py - C[1]) * 0.35 + 0.12, nz = c / rz + (pz - C[2]) * 0.35; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
        i = this.p.length / 3; key.set(id, i); this.p.push(px, py, pz); this.n.push(nx, ny, nz); this.c.push(col.r, col.g, col.b); this.s.push(sway); this.l[i * 2] = 0.1; this.l[i * 2 + 1] = clamp(0.5 + b * 0.35 + (py - C[1]) * 0.12, 0, 1);
      }
      this.i.push(i);
    }
    void base; g.dispose(); return this;
  }
}
const M4 = (x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) =>
  new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));

function appendTemplate(B, T, x, y, z, rot = 0, sc = 1, tint = null) {
  const c = Math.cos(rot), s = Math.sin(rot);
  const n = T.p.length / 3;
  const base = B.nv;
  const tr = tint ? tint[0] : 1, tg = tint ? tint[1] : 1, tb = tint ? tint[2] : 1;
  for (let k = 0; k < n; k++) {
    const px = T.p[k * 3] * sc, py = T.p[k * 3 + 1] * sc, pz = T.p[k * 3 + 2] * sc;
    const nx = T.n[k * 3], ny = T.n[k * 3 + 1], nz = T.n[k * 3 + 2];
    // rotation by heading 'rot' (local +z -> (sin rot, cos rot))
    B.r = Math.round(T.c[k * 3] * tr * 255); B.g = Math.round(T.c[k * 3 + 1] * tg * 255); B.b = Math.round(T.c[k * 3 + 2] * tb * 255);
    if (B.sway) { B.s = T.s[k]; B.l0 = Math.round((T.l[k * 2] || 0) * 255); B.l1 = Math.round((T.l[k * 2 + 1] || 0) * 255); }
    B.v(x + px * c + pz * s, y + py, z - px * s + pz * c, nx * c + nz * s, ny, -nx * s + nz * c);
  }
  for (let k = 0; k < T.i.length; k += 3) B.tri(base + T.i[k], base + T.i[k + 1], base + T.i[k + 2]);
  if (B.sway) B.l0 = B.l1 = 0;
}

// concatenate buckets with the fine-cell layout (position, normal, colour, sway) into a single geometry, e.g. the tiers
// of one cell; userData.ranges = index end of each input bucket (tiers [0, 1, 2] -> setDrawRange)
const boxOf = (g) => { if (!g.boundingBox) g.computeBoundingBox(); const b = g.boundingBox; return [b.min.x, b.max.x, b.min.z, b.max.z, b.max.y]; };
function concatBuckets(tiers) {
  let nv = 0, ni = 0;
  for (const b of tiers) if (b) { nv += b.nv; ni += b.ni; }
  if (!ni) return null;
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), col = new Uint8Array(nv * 3), sw = new Float32Array(nv), lf = new Uint8Array(nv * 2);
  const idx = new Uint32Array(ni), ranges = tiers.map(() => 0);
  let ov = 0, oi = 0; const boxes = [];
  tiers.forEach((b, t) => {
    if (b && b.ni) {
      pos.set(b.pos.subarray(0, b.nv * 3), ov * 3); nor.set(b.nor.subarray(0, b.nv * 3), ov * 3); col.set(b.col.subarray(0, b.nv * 3), ov * 3);
      sw.set(b.sway.subarray(0, b.nv), ov); lf.set(b.leaf.subarray(0, b.nv * 2), ov * 2);
      for (let k = 0; k < b.ni; k++) idx[oi + k] = b.idx[k] + ov;
      if (b._brk) (b._geo || (b._geo = [])).push([null, ov]); // geometry filled in below (breakable props)
      ov += b.nv; oi += b.ni;
    }
    ranges[t] = oi;
    { const q = [Infinity, -Infinity, Infinity, -Infinity, -Infinity]; if (b) for (let i = 0; i < b.nv; i++) { const x = b.pos[i * 3], z = b.pos[i * 3 + 2]; if (x < q[0]) q[0] = x; if (x > q[1]) q[1] = x; if (z < q[2]) q[2] = z; if (z > q[3]) q[3] = z; if (b.pos[i * 3 + 1] > q[4]) q[4] = b.pos[i * 3 + 1]; } boxes.push(q); } // x0 x1 z0 z1 top of each tier
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3, true));
  g.setAttribute('aSway', new THREE.BufferAttribute(sw, 1)); g.setAttribute('aLeaf', new THREE.BufferAttribute(lf, 2, true));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.computeBoundingSphere(); g.computeBoundingBox();
  g.userData.ranges = ranges; g.userData.boxes = boxes;
  for (const b of tiers) if (b && b._geo) for (const e of b._geo) if (!e[0]) e[0] = g;
  return g;
}

// ---------------------------------------------------------------------------------------------
// Procedural textures
// ---------------------------------------------------------------------------------------------
/** Triangles of a geometry after gluing together what is closer than `cell` metres: a new geometry with its own index over the same
 *  vertex data (nothing else is copied). For shadows and for shapes far away. keep(i) false = leave that vertex's triangles out. */
export function thinned(geo, cell, keep = null) {
  const P = geo.attributes.position, I = geo.index, n = I ? I.count : P.count, at = new Map(), rep = new Uint32Array(P.count), out = [], g = geo.isInstancedBufferGeometry ? new THREE.InstancedBufferGeometry() : new THREE.BufferGeometry(), seen = new Set();
  for (let i = 0; i < P.count; i++) { const k = (Math.round(P.getX(i) / cell) + 4096) * 67108864 + (Math.round(P.getY(i) / cell) + 4096) * 8192 + Math.round(P.getZ(i) / cell) + 4096, r = at.get(k); if (r === undefined) at.set(k, i); rep[i] = r ?? i; }
  for (let i = 0; i < n; i += 3) {
    const a = I ? I.getX(i) : i, b = I ? I.getX(i + 1) : i + 1, c = I ? I.getX(i + 2) : i + 2; if (keep && !keep(a)) continue;
    const x = rep[a], y = rep[b], z = rep[c]; if (x === y || y === z || x === z) continue;
    const lo = Math.min(x, y, z), hi = Math.max(x, y, z), k = lo * 4294967296 + (x + y + z - lo - hi) * 65536 + hi % 65536; if (seen.has(k)) continue; seen.add(k); out.push(x, y, z);
  }
  for (const k in geo.attributes) g.setAttribute(k, geo.attributes[k]); g.setIndex(out); g.boundingBox = geo.boundingBox; g.boundingSphere = geo.boundingSphere; return g;
}
function mkCanvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
let LOWQ = false; // low quality: half-size atlases
let FINE = false; // high and max: relief and sheen of ground and plaster near the eye
function toTex(c, srgb = true, mip = true, aniso = 4) {
  if (LOWQ && c.width >= 2048) { const h = mkCanvas(c.width / 2, c.height / 2); h.getContext('2d').drawImage(c, 0, 0, h.width, h.height); c = h; aniso = Math.min(aniso, 2); }
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = aniso; t.generateMipmaps = mip;
  t.minFilter = mip ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
  return t;
}
function noise(ctx, x, y, w, h, n, colors, rng, smin = 1, smax = 3) {
  for (let i = 0; i < n; i++) {
    ctx.fillStyle = colors[(rng() * colors.length) | 0];
    const s = smin + rng() * (smax - smin);
    ctx.fillRect(x + rng() * w, y + rng() * h, s, s);
  }
}
const FONT = (px, w = '') => `${w} ${px}px Anton, Impact, "Arial Black", "Helvetica Neue", Arial, sans-serif`;
const FONT2 = (px, w = '700') => `${w} ${px}px "Barlow Condensed", "Arial Narrow", Arial, sans-serif`;

// Facade atlas: map (2048), emissive (1024), rm (1024: R=light threshold, G=roughness, B=glass mask)
function makeFacadeAtlas() {
  const S = 512;
  const mc = mkCanvas(2048, 2048), ec = mkCanvas(1024, 1024), rc = mkCanvas(1024, 1024);
  const m = mc.getContext('2d'), e = ec.getContext('2d'), r = rc.getContext('2d');
  e.scale(0.5, 0.5); r.scale(0.5, 0.5);
  e.fillStyle = '#000'; e.fillRect(0, 0, 2048, 2048);
  r.fillStyle = 'rgb(255,217,0)'; r.fillRect(0, 0, 2048, 2048);
  const rm = (th, rough, glass) => `rgb(${th | 0},${(rough * 255) | 0},${(glass * 255) | 0})`;
  const R = (x, y, w, h, cm, ce, cr) => {
    if (cm) { m.fillStyle = cm; m.fillRect(x, y, w, h); }
    if (ce) { e.fillStyle = ce; e.fillRect(x, y, w, h); }
    if (cr) { r.fillStyle = cr; r.fillRect(x, y, w, h); }
  };
  const lit = ['#ffd08a', '#ffe4b5', '#fff1d6', '#cfe6ff', '#ffc070', '#bfe0ff', '#ffdca0'];
  const tiles = [];
  for (let t = 0; t < 16; t++) tiles.push([(t % 4) * S, Math.floor(t / 4) * S]);
  const clip = (ox, oy) => { for (const c of [m, e, r]) { c.save(); c.beginPath(); c.rect(ox, oy, S, S); c.clip(); } };
  const unclip = () => { m.restore(); e.restore(); r.restore(); };
  const winLight = (rng, x, y, w, h, darkP = 0.2, warm = true) => {
    const dark = rng() < darkP;
    const th = dark ? 255 : 10 + rng() * 235;
    const col = warm ? lit[(rng() * lit.length) | 0] : lit[3 + ((rng() * 3) | 0)];
    if (!dark) {
      e.fillStyle = col; e.fillRect(x, y, w, h);
      // interior variation: darker lower part / blinds
      const blind = rng();
      if (blind < 0.4) { e.fillStyle = 'rgba(0,0,0,0.45)'; e.fillRect(x, y, w, h * (0.2 + rng() * 0.5)); }
      else if (blind < 0.6) { e.fillStyle = 'rgba(0,0,0,0.3)'; for (let k = 0; k < h; k += 6) e.fillRect(x, y + k, w, 2); }
    } else rng(), rng();
    return th;
  };

  // glass curtain walls 0,1,2
  const glassDefs = [
    { top: '#9cc8ea', bot: '#24527c', frame: '#a9b8c6', span: '#3d5a75' },
    { top: '#a8efe2', bot: '#14605c', frame: '#e8f0ee', span: '#2b6e68' },
    { top: '#f0d2a0', bot: '#4a3420', frame: '#3b3633', span: '#5a4532' },
  ];
  glassDefs.forEach((gd, t) => {
    const [ox, oy] = tiles[t]; const rng = makeRng(100 + t);
    clip(ox, oy);
    R(ox, oy, S, S, gd.frame, '#000', rm(255, 0.35, 0.3));
    for (let fy = 0; fy < 4; fy++) for (let bx = 0; bx < 4; bx++) {
      const x = ox + bx * 128 + 3, y = oy + fy * 128 + 3, w = 122, h = 100;
      const g = m.createLinearGradient(x, y, x + 40, y + h);
      g.addColorStop(0, gd.top); g.addColorStop(1, gd.bot);
      m.fillStyle = g; m.fillRect(x, y, w, h);
      m.fillStyle = 'rgba(255,255,255,0.10)';
      m.beginPath(); m.moveTo(x + 20 + rng() * 30, y); m.lineTo(x + 60 + rng() * 30, y); m.lineTo(x + 10, y + h); m.lineTo(x - 20, y + h); m.fill();
      m.fillStyle = gd.span; m.fillRect(x - 3, y + h, w + 6, 22);
      m.fillStyle = 'rgba(0,0,0,0.25)'; m.fillRect(x - 3, y + h, w + 6, 3);
      m.fillStyle = gd.frame; m.fillRect(x + 60, y, 3, h);
      const th = winLight(rng, x, y, w, h, 0.18, t !== 0);
      r.fillStyle = rm(th, 0.08, 1); r.fillRect(x, y, w, h);
      r.fillStyle = rm(255, 0.3, 0.55); r.fillRect(x - 3, y + h, w + 6, 22);
    }
    unclip();
  });

  // 3: office ribbon windows
  {
    const [ox, oy] = tiles[3]; const rng = makeRng(203); clip(ox, oy);
    R(ox, oy, S, S, '#e4e1da', '#000', rm(255, 0.8, 0));
    noise(m, ox, oy, S, S, 1500, ['#d6d2ca', '#ecebe6', '#cfcac0'], rng);
    for (let fy = 0; fy < 4; fy++) {
      const y = oy + fy * 128 + 34;
      for (let k = 0; k < 8; k++) {
        const x = ox + k * 64;
        const g = m.createLinearGradient(0, y, 0, y + 60); g.addColorStop(0, '#7f9fb6'); g.addColorStop(1, '#2a3e52');
        m.fillStyle = g; m.fillRect(x, y, 64, 60);
        const th = winLight(rng, x + 2, y, 60, 60, 0.25, false);
        r.fillStyle = rm(th, 0.1, 0.9); r.fillRect(x, y, 64, 60);
        m.fillStyle = '#555c63'; m.fillRect(x, y, 3, 60);
      }
      m.fillStyle = 'rgba(0,0,0,0.2)'; m.fillRect(ox, y + 60, S, 4);
    }
    unclip();
  }

  // 4: art-deco A (tinted by vertex colour)
  {
    const [ox, oy] = tiles[4]; const rng = makeRng(204); clip(ox, oy);
    R(ox, oy, S, S, '#f3efe8', '#000', rm(255, 0.9, 0));
    noise(m, ox, oy, S, S, 900, ['#ebe6dd', '#f8f5f0'], rng);
    for (let bx = 0; bx < 4; bx++) {
      m.fillStyle = '#fbf9f6'; m.fillRect(ox + bx * 128, oy, 14, S);
      m.fillStyle = 'rgba(0,0,0,0.10)'; m.fillRect(ox + bx * 128 + 14, oy, 4, S);
    }
    for (let fy = 0; fy < 4; fy++) {
      m.fillStyle = 'rgba(0,0,0,0.12)'; m.fillRect(ox, oy + fy * 128 + 124, S, 4);
      for (let bx = 0; bx < 4; bx++) {
        const x = ox + bx * 128 + 30, y = oy + fy * 128 + 30, w = 72, h = 78;
        m.fillStyle = '#ffffff'; m.fillRect(x - 6, y - 6, w + 12, h + 12);
        const g = m.createLinearGradient(x, y, x, y + h); g.addColorStop(0, '#5b9aa6'); g.addColorStop(1, '#1d3d47');
        m.fillStyle = g; m.fillRect(x, y, w, h);
        m.fillStyle = '#ffffff'; m.fillRect(x + w / 2 - 2, y, 4, h); m.fillRect(x, y + 30, w, 3);
        m.fillStyle = '#fdfcfa'; m.fillRect(x - 12, y - 18, w + 24, 9);
        m.fillStyle = 'rgba(0,0,0,0.22)'; m.fillRect(x - 10, y - 9, w + 20, 6);
        const th = winLight(rng, x, y, w, h, 0.3);
        r.fillStyle = rm(th, 0.15, 0.8); r.fillRect(x, y, w, h);
      }
    }
    unclip();
  }

  // 5: streamline deco B (portholes + speed lines)
  {
    const [ox, oy] = tiles[5]; const rng = makeRng(205); clip(ox, oy);
    R(ox, oy, S, S, '#f5f1ea', '#000', rm(255, 0.9, 0));
    noise(m, ox, oy, S, S, 900, ['#ede8de', '#faf8f3'], rng);
    for (let fy = 0; fy < 4; fy++) {
      const y0 = oy + fy * 128;
      m.fillStyle = 'rgba(0,0,0,0.13)';
      for (let k = 0; k < 3; k++) m.fillRect(ox, y0 + 104 + k * 7, S, 3);
      for (let bx = 0; bx < 4; bx++) {
        const cx = ox + bx * 128 + 64, cy = y0 + 54;
        if ((bx + fy) % 3 === 1) {
          m.fillStyle = '#ffffff'; m.beginPath(); m.arc(cx, cy, 34, 0, TAU); m.fill();
          const g = m.createRadialGradient(cx - 8, cy - 8, 4, cx, cy, 30); g.addColorStop(0, '#7fc2cc'); g.addColorStop(1, '#1b3a44');
          m.fillStyle = g; m.beginPath(); m.arc(cx, cy, 28, 0, TAU); m.fill();
          const th = winLight(rng, cx - 20, cy - 20, 40, 40, 0.35);
          r.fillStyle = rm(th, 0.15, 0.8); r.beginPath(); r.arc(cx, cy, 28, 0, TAU); r.fill();
          if (e.fillStyle !== '#000000') { /* circle already rect-lit, fine */ }
        } else {
          const x = cx - 48, y = cy - 34, w = 96, h = 62;
          m.fillStyle = '#ffffff'; m.fillRect(x - 5, y - 5, w + 10, h + 10);
          const g = m.createLinearGradient(x, y, x, y + h); g.addColorStop(0, '#6aa9b4'); g.addColorStop(1, '#1d3d47');
          m.fillStyle = g; m.fillRect(x, y, w, h);
          m.fillStyle = '#fff'; for (let k = 1; k < 3; k++) m.fillRect(x + (w * k) / 3 - 1, y, 3, h);
          const th = winLight(rng, x, y, w, h, 0.3);
          r.fillStyle = rm(th, 0.15, 0.8); r.fillRect(x, y, w, h);
        }
      }
    }
    unclip();
  }

  // 6: stucco apartments with shutters and balconies
  {
    const [ox, oy] = tiles[6]; const rng = makeRng(206); clip(ox, oy);
    R(ox, oy, S, S, '#f1ebe2', '#000', rm(255, 0.95, 0));
    noise(m, ox, oy, S, S, 2500, ['#e7dfd3', '#f8f3ec', '#e2d9cc'], rng);
    const shut = ['#3f7d5a', '#6b4a2f', '#3e6a8e', '#a3443a', '#d9d3c4'];
    for (let fy = 0; fy < 4; fy++) for (let bx = 0; bx < 4; bx++) {
      const x = ox + bx * 128 + 36, y = oy + fy * 128 + 22, w = 56, h = 76;
      m.fillStyle = '#d8cfc2'; m.fillRect(x - 4, y - 4, w + 8, h + 8);
      const g = m.createLinearGradient(x, y, x, y + h); g.addColorStop(0, '#4e6f80'); g.addColorStop(1, '#1f2c35');
      m.fillStyle = g; m.fillRect(x, y, w, h);
      const sc = shut[(rng() * shut.length) | 0]; const open = rng() < 0.6;
      m.fillStyle = sc;
      if (open) { m.fillRect(x - 22, y, 18, h); m.fillRect(x + w + 4, y, 18, h); }
      else { m.fillRect(x, y, w, h); }
      m.fillStyle = 'rgba(0,0,0,0.25)';
      for (let k = 0; k < h; k += 7) { if (open) { m.fillRect(x - 22, y + k, 18, 2); m.fillRect(x + w + 4, y + k, 18, 2); } else m.fillRect(x, y + k, w, 2); }
      const th = open ? winLight(rng, x, y, w, h, 0.3) : (rng(), rng(), rng(), rng(), 255);
      r.fillStyle = rm(th, 0.2, open ? 0.6 : 0); r.fillRect(x, y, w, h);
      if ((fy + bx) % 2 === 0) { // balcony
        m.fillStyle = '#cfc6b8'; m.fillRect(x - 26, y + h + 2, w + 52, 8);
        m.fillStyle = 'rgba(0,0,0,0.3)'; m.fillRect(x - 26, y + h + 10, w + 52, 5);
        m.fillStyle = '#2b2b2b'; m.fillRect(x - 26, y + h - 28, w + 52, 3);
        for (let k = 0; k <= w + 52; k += 8) m.fillRect(x - 26 + k, y + h - 28, 2, 30);
      } else if (rng() < 0.4) { m.fillStyle = '#dcdcdc'; m.fillRect(x + 8, y + h + 6, 34, 18); m.fillStyle = '#9a9a9a'; m.fillRect(x + 12, y + h + 10, 14, 10); }
    }
    unclip();
  }

  // 7: house siding
  {
    const [ox, oy] = tiles[7]; const rng = makeRng(207); clip(ox, oy);
    R(ox, oy, S, S, '#f4f1ea', '#000', rm(255, 0.85, 0));
    for (let y = 0; y < S; y += 9) { m.fillStyle = 'rgba(0,0,0,0.09)'; m.fillRect(ox, oy + y + 7, S, 2); m.fillStyle = 'rgba(255,255,255,0.5)'; m.fillRect(ox, oy + y, S, 1); }
    for (let fy = 0; fy < 4; fy++) for (let bx = 0; bx < 4; bx++) {
      if (rng() < 0.3) { rng(); rng(); rng(); continue; }
      const x = ox + bx * 128 + 38, y = oy + fy * 128 + 28, w = 52, h = 64;
      m.fillStyle = '#ffffff'; m.fillRect(x - 7, y - 7, w + 14, h + 16);
      const g = m.createLinearGradient(x, y, x, y + h); g.addColorStop(0, '#89aabb'); g.addColorStop(1, '#2b3c48');
      m.fillStyle = g; m.fillRect(x, y, w, h);
      m.fillStyle = '#fff'; m.fillRect(x + w / 2 - 2, y, 4, h); m.fillRect(x, y + h / 2 - 2, w, 4);
      const th = winLight(rng, x, y, w, h, 0.35);
      r.fillStyle = rm(th, 0.15, 0.7); r.fillRect(x, y, w, h);
      if (fy % 4 === 3 && bx === 1) { // front door on ground floor
        m.fillStyle = '#7a4b2a'; m.fillRect(ox + bx * 128 + 40, oy + fy * 128 + 30, 46, 98);
      }
    }
    unclip();
  }

  // 8: modern villa
  {
    const [ox, oy] = tiles[8]; const rng = makeRng(208); clip(ox, oy);
    R(ox, oy, S, S, '#f8f6f1', '#000', rm(255, 0.8, 0));
    for (let fy = 0; fy < 4; fy++) {
      m.fillStyle = 'rgba(0,0,0,0.12)'; m.fillRect(ox, oy + fy * 128 + 120, S, 8);
      for (let bx = 0; bx < 4; bx++) {
        const x = ox + bx * 128, y = oy + fy * 128;
        const kind = (bx + fy * 3) % 4;
        if (kind === 0 || kind === 2) {
          const g = m.createLinearGradient(x, y, x + 60, y + 118); g.addColorStop(0, '#a9cbe0'); g.addColorStop(1, '#22343f');
          m.fillStyle = g; m.fillRect(x + 6, y + 6, 116, 110);
          m.fillStyle = '#2a2a2a'; m.fillRect(x + 62, y + 6, 3, 110);
          const th = winLight(rng, x + 6, y + 6, 116, 110, 0.4);
          r.fillStyle = rm(th, 0.06, 1); r.fillRect(x + 6, y + 6, 116, 110);
        } else if (kind === 1) {
          m.fillStyle = '#a77445'; m.fillRect(x + 6, y + 6, 116, 110);
          m.fillStyle = 'rgba(0,0,0,0.25)'; for (let k = 0; k < 116; k += 9) m.fillRect(x + 6 + k, y + 6, 3, 110);
          rng(); rng(); rng();
        } else { rng(); rng(); rng(); }
      }
    }
    unclip();
  }

  // 9: brick warehouse (one repetition = whole wall)
  {
    const [ox, oy] = tiles[9]; const rng = makeRng(209); clip(ox, oy);
    R(ox, oy, S, S, '#8e4b36', '#000', rm(255, 0.95, 0));
    for (let y = 0; y < S; y += 12) for (let x = ((y / 12) % 2) * 14 - 14; x < S; x += 28) {
      const v = rng(); m.fillStyle = v < 0.3 ? '#9c5640' : v < 0.6 ? '#7f4230' : '#8a4a35';
      m.fillRect(ox + x + 1, oy + y + 1, 26, 10);
    }
    m.fillStyle = '#d8d2c6'; m.fillRect(ox, oy + 20, S, 10);
    for (let k = 0; k < 8; k++) {
      const x = ox + 12 + k * 63, y = oy + 50;
      m.fillStyle = '#e3ded3'; m.fillRect(x - 3, y - 3, 46, 56);
      m.fillStyle = '#2f3b44'; m.fillRect(x, y, 40, 50);
      m.fillStyle = '#e3ded3'; m.fillRect(x + 19, y, 2, 50); m.fillRect(x, y + 24, 40, 2);
      const th = winLight(rng, x, y, 40, 50, 0.5);
      r.fillStyle = rm(th, 0.2, 0.6); r.fillRect(x, y, 40, 50);
    }
    for (const dx of [40, 290]) {
      m.fillStyle = '#6e7378'; m.fillRect(ox + dx, oy + 300, 170, 212);
      for (let k = 0; k < 212; k += 8) { m.fillStyle = k % 16 ? '#80858a' : '#5d6267'; m.fillRect(ox + dx, oy + 300 + k, 170, 4); }
      m.fillStyle = '#f1c40f'; m.fillRect(ox + dx - 6, oy + 294, 182, 6);
    }
    unclip();
  }

  // 10: shop fronts — legacy tile: the facade shader now draws every shop from the shop atlas (makeShopAtlas)
  {
    const [ox, oy] = tiles[10]; const rng = makeRng(210); clip(ox, oy);
    R(ox, oy, S, S, '#d9d4cc', '#000', rm(255, 0.8, 0));
    const signs = ['#ff3d8b', '#2de2e6', '#ffb347', '#20a9a3', '#e84a5f', '#4d7cff', '#ffe066', '#57c46b'];
    for (let k = 0; k < 4; k++) {
      const x = ox + k * 128;
      const sc = signs[(rng() * signs.length) | 0];
      m.fillStyle = sc; m.fillRect(x + 4, oy + 20, 120, 80);
      m.fillStyle = 'rgba(255,255,255,0.85)';
      for (let j = 0; j < 4 + rng() * 3; j++) m.fillRect(x + 16 + j * 16, oy + 48, 10, 24);
      m.fillStyle = '#2b2b2b'; m.fillRect(x, oy + 104, 128, 10);
      const g = m.createLinearGradient(x, oy + 120, x, oy + 470); g.addColorStop(0, '#5d7f8f'); g.addColorStop(1, '#25343c');
      m.fillStyle = g; m.fillRect(x + 6, oy + 120, 116, 350);
      // interior silhouettes
      m.fillStyle = 'rgba(0,0,0,0.35)';
      for (let j = 0; j < 3; j++) m.fillRect(x + 12, oy + 220 + j * 80, 104, 8);
      const door = rng() < 0.6;
      if (door) { m.fillStyle = '#1c262c'; m.fillRect(x + 76, oy + 230, 40, 240); m.fillStyle = '#c0c0c0'; m.fillRect(x + 80, oy + 340, 4, 30); }
      m.fillStyle = '#3a3a3a'; m.fillRect(x, oy + 470, 128, 42);
      m.fillStyle = '#d9d4cc'; m.fillRect(x, oy + 114, 6, 360); m.fillRect(x + 122, oy + 114, 6, 360);
      // night interior (emissive): dim warm room, brighter pools under ceiling lights, dark shelves /
      // mannequin silhouettes, counter; the saturated sign strip is the only part bright enough to bloom
      const kind = k % 4;
      const roomA = ['#7a5434', '#6e5a3e', '#5a4a52', '#486068'][kind], roomB = ['#3a2616', '#30281c', '#2a2230', '#1c2a30'][kind];
      const rg = e.createLinearGradient(0, oy + 120, 0, oy + 470); rg.addColorStop(0, roomA); rg.addColorStop(1, roomB);
      e.fillStyle = rg; e.fillRect(x + 6, oy + 120, 116, 350);
      for (let j = 0; j < 2; j++) {
        const px = x + 34 + j * 58, py = oy + 132;
        const pg = e.createRadialGradient(px, py, 2, px, py + 30, 70);
        pg.addColorStop(0, kind === 3 ? 'rgba(230,248,255,0.6)' : 'rgba(255,214,150,0.6)'); pg.addColorStop(1, 'rgba(255,200,130,0)');
        e.fillStyle = pg; e.fillRect(x + 6, oy + 120, 116, 160);
        e.fillStyle = kind === 3 ? '#e8f6ff' : '#ffe2b0'; e.fillRect(px - 12, oy + 122, 24, 3);
      }
      e.fillStyle = 'rgba(8,5,3,0.75)';
      if (kind === 1) { for (let j = 0; j < 3; j++) { const mx = x + 22 + j * 30; e.beginPath(); e.arc(mx, oy + 250, 7, 0, TAU); e.fill(); e.fillRect(mx - 9, oy + 260, 18, 70); e.fillRect(mx - 3, oy + 330, 6, 60); } }
      else for (let j = 0; j < 3; j++) { e.fillRect(x + 12, oy + 220 + j * 80, 104, 8); for (let q = 0; q < 6; q++) e.fillRect(x + 16 + q * 17, oy + 196 + j * 80, 9, 24); }
      e.fillStyle = 'rgba(10,6,4,0.85)'; e.fillRect(x + 6, oy + 420, 116, 50);
      if (door) { e.fillStyle = 'rgba(0,0,0,0.55)'; e.fillRect(x + 76, oy + 230, 40, 240); }
      e.fillStyle = sc; e.fillRect(x + 4, oy + 20, 120, 80);
      e.fillStyle = 'rgba(0,0,0,0.55)'; e.fillRect(x + 8, oy + 24, 112, 72);
      e.fillStyle = '#fff'; for (let j = 0; j < 5; j++) e.fillRect(x + 16 + j * 16, oy + 48, 10, 24);
      e.fillStyle = sc; e.fillRect(x + 4, oy + 92, 120, 6);
      r.fillStyle = rm(20 + rng() * 200, 0.1, 0.9); r.fillRect(x + 6, oy + 120, 116, 350);
      r.fillStyle = rm(rng() * 60, 0.5, 0); r.fillRect(x + 4, oy + 20, 120, 80);
    }
    unclip();
  }

  // 11: gravel roof, 12: concrete roof, 13: roof tiles (tinted), 14: container ribs, 15: concrete
  {
    let [ox, oy] = tiles[11]; let rng = makeRng(211); clip(ox, oy);
    R(ox, oy, S, S, '#8d8b86', '#000', rm(255, 1, 0));
    noise(m, ox, oy, S, S, 9000, ['#7a7874', '#a19e98', '#6c6a66', '#96938e'], rng, 1, 3);
    m.fillStyle = 'rgba(30,30,30,0.35)'; m.fillRect(ox, oy + 250, S, 5); m.fillRect(ox + 250, oy, 5, S);
    unclip();
    [ox, oy] = tiles[12]; rng = makeRng(212); clip(ox, oy);
    R(ox, oy, S, S, '#b3aea5', '#000', rm(255, 0.95, 0));
    noise(m, ox, oy, S, S, 4000, ['#a7a299', '#bdb8b0', '#9d988f'], rng);
    m.fillStyle = 'rgba(0,0,0,0.18)'; for (let k = 0; k < S; k += 128) { m.fillRect(ox + k, oy, 3, S); m.fillRect(ox, oy + k, S, 3); }
    for (let k = 0; k < 10; k++) { m.fillStyle = 'rgba(40,40,40,0.25)'; m.beginPath(); m.arc(ox + rng() * S, oy + rng() * S, 6 + rng() * 26, 0, TAU); m.fill(); }
    unclip();
    [ox, oy] = tiles[13]; rng = makeRng(213); clip(ox, oy);
    R(ox, oy, S, S, '#efe7df', '#000', rm(255, 0.75, 0));
    for (let y = 0; y < S; y += 32) for (let x = 0; x < S; x += 32) {
      const g = m.createLinearGradient(ox + x, 0, ox + x + 32, 0);
      const v = 0.9 + rng() * 0.15;
      g.addColorStop(0, `rgba(${180 * v | 0},${170 * v | 0},${160 * v | 0},1)`); g.addColorStop(0.5, `rgba(${255 * v | 0},${248 * v | 0},${240 * v | 0},1)`); g.addColorStop(1, `rgba(${150 * v | 0},${140 * v | 0},${130 * v | 0},1)`);
      m.fillStyle = g; m.fillRect(ox + x, oy + y, 32, 30);
      m.fillStyle = 'rgba(0,0,0,0.3)'; m.fillRect(ox + x, oy + y + 28, 32, 4);
    }
    unclip();
    [ox, oy] = tiles[14]; rng = makeRng(214); clip(ox, oy);
    R(ox, oy, S, S, '#e9e9e9', '#000', rm(255, 0.6, 0.05));
    for (let x = 0; x < S; x += 16) { m.fillStyle = (x / 16) % 2 ? '#f6f6f6' : '#cfcfcf'; m.fillRect(ox + x, oy, 10, S); }
    m.fillStyle = '#8f8f8f'; m.fillRect(ox, oy, S, 18); m.fillRect(ox, oy + S - 18, S, 18);
    noise(m, ox, oy, S, S, 600, ['rgba(120,80,50,0.35)', 'rgba(0,0,0,0.15)'], rng, 1, 5);
    unclip();
    [ox, oy] = tiles[15]; rng = makeRng(215); clip(ox, oy);
    R(ox, oy, S, S, '#c4bfb5', '#000', rm(255, 0.95, 0));
    noise(m, ox, oy, S, S, 3000, ['#bab5ab', '#cdc8bf', '#b2ada3'], rng);
    m.fillStyle = 'rgba(0,0,0,0.15)'; for (let k = 0; k < S; k += 128) { m.fillRect(ox + k, oy, 2, S); m.fillRect(ox, oy + k, S, 2); }
    for (let k = 0; k < 14; k++) { const x = ox + rng() * S; const g = m.createLinearGradient(0, oy, 0, oy + S); g.addColorStop(0, 'rgba(60,50,40,0.18)'); g.addColorStop(1, 'rgba(60,50,40,0)'); m.fillStyle = g; m.fillRect(x, oy + rng() * 200, 6 + rng() * 14, 200 + rng() * 300); }
    unclip();
  }
  const map = toTex(mc, true), emi = toTex(ec, true, true, 1), rmt = toTex(rc, false, true, 1);
  return { map, emi, rm: rmt };
}

// Ground atlas (2048): roads, sidewalks, grass, sand...
function makeGroundAtlas() {
  const S = 512; const c = mkCanvas(2048, S * G_ROWS); const m = c.getContext('2d');
  const T = (t) => [(t % 4) * S, Math.floor(t / 4) * S];
  const clip = (ox, oy) => { m.save(); m.beginPath(); m.rect(ox, oy, S, S); m.clip(); };
  const asphalt = (ox, oy, rng, base = '#5b5d60') => {
    m.fillStyle = base; m.fillRect(ox, oy, S, S);
    noise(m, ox, oy, S, S, 9000, ['#525457', '#66686b', '#4b4d50', '#727477'], rng, 1, 2.5);
    for (let k = 0; k < 6; k++) { m.fillStyle = `rgba(${rng() < 0.5 ? '40,40,43' : '112,113,115'},0.16)`; m.fillRect(ox + rng() * S, oy + rng() * S, 30 + rng() * 120, 20 + rng() * 90); }
    m.strokeStyle = 'rgba(15,15,15,0.35)'; m.lineWidth = 1.5;
    for (let k = 0; k < 5; k++) { m.beginPath(); let x = ox + rng() * S, y = oy + rng() * S; m.moveTo(x, y); for (let j = 0; j < 6; j++) { x += (rng() - 0.5) * 40; y += (rng() - 0.5) * 40; m.lineTo(x, y); } m.stroke(); }
  };
  const wear = (ox, oy, cx, w) => { const g = m.createLinearGradient(cx - w, 0, cx + w, 0); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.5, 'rgba(10,10,12,0.22)'); g.addColorStop(1, 'rgba(0,0,0,0)'); m.fillStyle = g; m.fillRect(cx - w, oy, 2 * w, S); };
  let rng, ox, oy;
  // 0 plain asphalt
  [ox, oy] = T(G_ASPH); rng = makeRng(300); clip(ox, oy); asphalt(ox, oy, rng); m.restore();
  // 1 road 12m: px per m = 42.67
  [ox, oy] = T(G_ROAD); rng = makeRng(301); clip(ox, oy); asphalt(ox, oy, rng);
  { const pm = S / 12; wear(ox, oy, ox + 3 * pm, 30); wear(ox, oy, ox + 9 * pm, 30);
    m.fillStyle = '#e8e6df'; m.fillRect(ox + 0.55 * pm, oy, 6, S); m.fillRect(ox + S - 0.55 * pm - 6, oy, 6, S);
    m.fillStyle = '#ece9e0'; for (let y = 0; y < S; y += 256) m.fillRect(ox + S / 2 - 3, oy + y + 40, 6, 128); }
  m.restore();
  // 2 main avenue 18m: double yellow, parking lanes
  [ox, oy] = T(G_MAIN); rng = makeRng(302); clip(ox, oy); asphalt(ox, oy, rng, '#57595d');
  { const pm = S / 18, cx = ox + S / 2;
    wear(ox, oy, cx - 3 * pm, 34); wear(ox, oy, cx + 3 * pm, 34);
    m.fillStyle = '#f2c230'; m.fillRect(cx - 8, oy, 5, S); m.fillRect(cx + 3, oy, 5, S);
    m.fillStyle = '#e8e6df'; m.fillRect(cx - 6 * pm - 3, oy, 5, S); m.fillRect(cx + 6 * pm - 2, oy, 5, S);
    m.fillRect(cx - 8.6 * pm - 2, oy, 4, S); m.fillRect(cx + 8.6 * pm - 2, oy, 4, S);
    for (let y = 0; y < S; y += S / 2) { m.fillRect(cx - 8.6 * pm, oy + y, 2.6 * pm, 4); m.fillRect(cx + 6 * pm, oy + y, 2.6 * pm, 4); } }
  m.restore();
  // 3 zebra crossing (4m)
  [ox, oy] = T(G_ZEBRA); rng = makeRng(303); clip(ox, oy); asphalt(ox, oy, rng);
  m.fillStyle = '#efede6'; for (let x = 0; x < S; x += 128) m.fillRect(ox + x + 32, oy + 30, 64, S - 60);
  noise(m, ox, oy, S, S, 1500, ['rgba(60,60,60,0.5)'], rng, 1, 4);
  m.restore();
  // 4 pavers (4m, 1m squares)
  [ox, oy] = T(G_PAVER); rng = makeRng(304); clip(ox, oy);
  m.fillStyle = '#86817a'; m.fillRect(ox, oy, S, S);
  for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { const v = 168 + rng() * 22 | 0; m.fillStyle = `rgb(${v},${v - 5},${v - 13})`; m.fillRect(ox + x * 128 + 3, oy + y * 128 + 3, 122, 122); }
  noise(m, ox, oy, S, S, 3000, ['rgba(0,0,0,0.08)', 'rgba(255,255,255,0.12)'], rng, 1, 3);
  for (let k = 0; k < 5; k++) { m.fillStyle = 'rgba(40,30,20,0.12)'; m.beginPath(); m.arc(ox + rng() * S, oy + rng() * S, 5 + rng() * 20, 0, TAU); m.fill(); }
  m.restore();
  // 5 curb concrete
  [ox, oy] = T(G_CURB); rng = makeRng(305); clip(ox, oy);
  m.fillStyle = '#bcb7ad'; m.fillRect(ox, oy, S, S); noise(m, ox, oy, S, S, 4000, ['#afaaa0', '#c8c4bb', '#a5a096'], rng);
  m.fillStyle = 'rgba(0,0,0,0.12)'; for (let x = 0; x < S; x += 128) m.fillRect(ox + x, oy, 2, S);
  m.restore();
  // 6 grass
  [ox, oy] = T(G_GRASS); rng = makeRng(306); clip(ox, oy);
  m.fillStyle = '#5a7e40'; m.fillRect(ox, oy, S, S);
  noise(m, ox, oy, S, S, 14000, ['#4f7338', '#6c8f4c', '#567a3c', '#789a55', '#4a6c34'], rng, 1, 3);
  for (let k = 0; k < 20; k++) { m.fillStyle = `rgba(${rng() < 0.5 ? '120,110,50' : '40,80,30'},0.15)`; m.beginPath(); m.arc(ox + rng() * S, oy + rng() * S, 15 + rng() * 50, 0, TAU); m.fill(); }
  m.restore();
  // 7 sand
  [ox, oy] = T(G_SAND); rng = makeRng(307); clip(ox, oy);
  m.fillStyle = '#d9c49a'; m.fillRect(ox, oy, S, S);
  noise(m, ox, oy, S, S, 12000, ['#d0ba8c', '#e2d0a8', '#cab284', '#e8d9b8', '#c4ab7c'], rng, 1, 2.5);
  m.strokeStyle = 'rgba(160,130,80,0.12)'; m.lineWidth = 3;
  for (let y = 0; y < S; y += 22) { m.beginPath(); for (let x = 0; x <= S; x += 16) m.lineTo(ox + x, oy + y + Math.sin(x * 0.03 + y) * 5); m.stroke(); }
  m.restore();
  // 8 plaza slabs (8m: 2m slabs)
  [ox, oy] = T(G_PLAZA); rng = makeRng(308); clip(ox, oy);
  for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { const alt = (x + y) % 2; const v = alt ? 188 : 162; const j = rng() * 12 | 0; m.fillStyle = alt ? `rgb(${v + j},${v - 6 + j},${v - 16 + j})` : `rgb(${v + j},${v + j},${v + 2 + j})`; m.fillRect(ox + x * 128, oy + y * 128, 128, 128); }
  m.fillStyle = 'rgba(0,0,0,0.18)'; for (let k = 0; k <= S; k += 128) { m.fillRect(ox + k - 1, oy, 2, S); m.fillRect(ox, oy + k - 1, S, 2); }
  noise(m, ox, oy, S, S, 3000, ['rgba(0,0,0,0.07)', 'rgba(255,255,255,0.1)'], rng);
  m.restore();
  // 9 mowed park lawn
  [ox, oy] = T(G_PARK); rng = makeRng(309); clip(ox, oy);
  for (let k = 0; k < 4; k++) { m.fillStyle = k % 2 ? '#5f7e44' : '#69884d'; m.fillRect(ox + k * 128, oy, 128, S); }
  noise(m, ox, oy, S, S, 12000, ['#54733b', '#778f56', '#637f46', '#4c6936'], rng, 1, 2.5);
  for (let k = 0; k < 30; k++) { m.fillStyle = rng() < 0.5 ? '#fff6' : '#ffe06688'; m.fillRect(ox + rng() * S, oy + rng() * S, 3, 3); }
  m.restore();
  // 10 port concrete
  [ox, oy] = T(G_PORT); rng = makeRng(310); clip(ox, oy);
  m.fillStyle = '#9e9990'; m.fillRect(ox, oy, S, S); noise(m, ox, oy, S, S, 8000, ['#948f86', '#a8a39a', '#8a857c'], rng);
  m.fillStyle = 'rgba(0,0,0,0.2)'; for (let k = 0; k < S; k += 128) { m.fillRect(ox + k, oy, 2, S); m.fillRect(ox, oy + k, S, 2); }
  for (let k = 0; k < 12; k++) { m.fillStyle = 'rgba(30,25,20,0.2)'; m.beginPath(); m.ellipse(ox + rng() * S, oy + rng() * S, 10 + rng() * 40, 6 + rng() * 20, rng() * 3, 0, TAU); m.fill(); }
  m.fillStyle = '#e6b92e'; m.fillRect(ox + 60, oy, 8, S); m.fillRect(ox + 444, oy, 8, S);
  m.restore();
  // 11 gravel path
  [ox, oy] = T(G_PATH); rng = makeRng(311); clip(ox, oy);
  m.fillStyle = '#cbb48b'; m.fillRect(ox, oy, S, S); noise(m, ox, oy, S, S, 10000, ['#bda57a', '#d8c39d', '#b39b70', '#e0cfad'], rng, 1, 3);
  m.restore();
  // 12 garden soil with plants
  [ox, oy] = T(G_DIRT); rng = makeRng(312); clip(ox, oy);
  m.fillStyle = '#6b5036'; m.fillRect(ox, oy, S, S); noise(m, ox, oy, S, S, 6000, ['#5c442d', '#7a5d40', '#634a32'], rng);
  for (let k = 0; k < 90; k++) { const x = ox + rng() * S, y = oy + rng() * S, s = 8 + rng() * 18; m.fillStyle = rng() < 0.3 ? (rng() < 0.5 ? '#ff5f8f' : '#ffd166') : (rng() < 0.5 ? '#3f7d2f' : '#5a9a3a'); m.beginPath(); m.arc(x, y, s / 2, 0, TAU); m.fill(); }
  m.restore();
  // 13 promenade wave pavers
  [ox, oy] = T(G_PROM); rng = makeRng(313); clip(ox, oy);
  m.fillStyle = '#e0d4bd'; m.fillRect(ox, oy, S, S);
  m.fillStyle = '#c45a40';
  for (let k = -1; k < 5; k++) { m.beginPath(); const y0 = oy + k * 128; m.moveTo(ox, y0); for (let x = 0; x <= S; x += 8) m.lineTo(ox + x, y0 + Math.cos(x / S * TAU) * 34); for (let x = S; x >= 0; x -= 8) m.lineTo(ox + x, y0 + 50 + Math.cos(x / S * TAU) * 34); m.closePath(); m.fill(); }
  noise(m, ox, oy, S, S, 4000, ['rgba(0,0,0,0.07)', 'rgba(255,255,255,0.15)'], rng);
  m.restore();
  // 14 sports court
  [ox, oy] = T(G_COURT); rng = makeRng(314); clip(ox, oy);
  m.fillStyle = '#2f8f86'; m.fillRect(ox, oy, S, S); m.fillStyle = '#d0703c'; m.fillRect(ox + 40, oy + 40, S - 80, S - 80);
  m.strokeStyle = '#fff'; m.lineWidth = 5; m.strokeRect(ox + 40, oy + 40, S - 80, S - 80);
  m.beginPath(); m.moveTo(ox + 40, oy + S / 2); m.lineTo(ox + S - 40, oy + S / 2); m.stroke();
  m.beginPath(); m.arc(ox + S / 2, oy + S / 2, 50, 0, TAU); m.stroke();
  m.beginPath(); m.arc(ox + S / 2, oy + 40, 120, 0, Math.PI); m.stroke(); m.beginPath(); m.arc(ox + S / 2, oy + S - 40, 120, Math.PI, TAU); m.stroke();
  noise(m, ox, oy, S, S, 2000, ['rgba(0,0,0,0.06)'], rng);
  m.restore();
  // 15 pool water
  [ox, oy] = T(G_POOL); rng = makeRng(315); clip(ox, oy);
  m.fillStyle = '#2fb8de'; m.fillRect(ox, oy, S, S);
  m.strokeStyle = 'rgba(255,255,255,0.35)'; m.lineWidth = 3;
  for (let k = 0; k < 40; k++) { m.beginPath(); let x = ox + rng() * S, y = oy + rng() * S; m.moveTo(x, y); for (let j = 0; j < 4; j++) { x += (rng() - 0.5) * 70; y += (rng() - 0.5) * 70; m.lineTo(x, y); } m.stroke(); }
  m.fillStyle = '#e9f6fa'; m.fillRect(ox, oy, S, 18); m.fillRect(ox, oy + S - 18, S, 18); m.fillRect(ox, oy, 18, S); m.fillRect(ox + S - 18, oy, 18, S);
  m.restore();
  // 16 runway: dark grooved asphalt with paving seams (20 m)
  [ox, oy] = T(G_RUNWAY); rng = makeRng(316); clip(ox, oy);
  m.fillStyle = '#4a4c50'; m.fillRect(ox, oy, S, S);
  noise(m, ox, oy, S, S, 11000, ['#44464a', '#515357', '#3f4145', '#585a5e'], rng, 1, 2.5);
  for (let k = 0; k < 14; k++) { m.fillStyle = `rgba(${rng() < 0.5 ? '25,25,28' : '110,110,112'},0.07)`; m.fillRect(ox, oy + rng() * S, S, 8 + rng() * 40); }
  m.fillStyle = 'rgba(20,20,22,0.55)'; for (let k = 0; k < S; k += 128) m.fillRect(ox, oy + k, S, 2); m.fillRect(ox, oy, 2, S);
  m.strokeStyle = 'rgba(24,24,26,0.6)'; m.lineWidth = 2;
  for (let k = 0; k < 4; k++) { m.beginPath(); let x = ox + rng() * S, y = oy + rng() * S; m.moveTo(x, y); for (let j = 0; j < 7; j++) { x += 10 + rng() * 40; y += (rng() - 0.5) * 34; m.lineTo(x, y); } m.stroke(); }
  m.restore();
  // 17 apron: pale concrete slabs with tar joints, tyre and oil marks (16 m, 4 m slabs)
  [ox, oy] = T(G_APRON); rng = makeRng(317); clip(ox, oy);
  for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { const v = 158 + rng() * 11 | 0; m.fillStyle = `rgb(${v},${v - 2},${v - 8})`; m.fillRect(ox + x * 128, oy + y * 128, 128, 128); }
  noise(m, ox, oy, S, S, 9000, ['rgba(0,0,0,0.06)', 'rgba(255,255,255,0.09)', 'rgba(90,80,60,0.08)'], rng, 1, 3);
  for (let k = 0; k < 9; k++) { const x = ox + rng() * S, y = oy + rng() * S, r = 8 + rng() * 26, g = m.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, 'rgba(30,26,20,0.28)'); g.addColorStop(1, 'rgba(30,26,20,0)'); m.fillStyle = g; m.fillRect(x - r, y - r, 2 * r, 2 * r); }
  m.fillStyle = 'rgba(60,57,52,0.5)'; for (let k = 0; k < S; k += 128) { m.fillRect(ox + k, oy, 2, S); m.fillRect(ox, oy + k, S, 2); }
  m.restore();
  // 18 salt crust: white polygons with raised rims (8 m)
  [ox, oy] = T(G_SALT); rng = makeRng(318); clip(ox, oy);
  {
    m.fillStyle = '#eae5dc'; m.fillRect(ox, oy, S, S);
    noise(m, ox, oy, S, S, 9000, ['#f6f3ec', '#ded7cb', '#efe6df', '#e3dcd2'], rng, 1, 3);
    // wrapping Voronoi cells (~1.1 m): bright raised rims with a soft shadow on one side
    const N = 256, P = []; for (let j = 0; j < 7; j++) for (let i = 0; i < 7; i++) P.push([(i + 0.5 + (rng() - 0.5) * 0.85) / 7 * N, (j + 0.5 + (rng() - 0.5) * 0.85) / 7 * N, 0.94 + rng() * 0.06]);
    const E = new Float32Array(N * N), K = new Float32Array(N * N), wrap = (d) => (d > N / 2 ? d - N : d < -N / 2 ? d + N : d);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { let a = 1e9, b = 1e9, k = 1; for (const p of P) { const dx = wrap(x - p[0]), dy = wrap(y - p[1]), d = dx * dx + dy * dy; if (d < a) { b = a; a = d; k = p[2]; } else if (d < b) b = d; } const e = Math.sqrt(b) - Math.sqrt(a); E[y * N + x] = Math.max(0, 1 - e / 3.4); K[y * N + x] = k; }
    const h = mkCanvas(N, N), g = h.getContext('2d'), im = g.createImageData(N, N);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const q = y * N + x, e = E[q], sh = E[((y - 2 + N) % N) * N + (x - 2 + N) % N], v = K[q] * (0.96 - 0.16 * sh * (1 - e)) + e * 0.12, o = q * 4; im.data[o] = Math.min(255, 238 * v); im.data[o + 1] = Math.min(255, 231 * v); im.data[o + 2] = Math.min(255, 222 * v); im.data[o + 3] = 215; }
    g.putImageData(im, 0, 0); m.imageSmoothingEnabled = true; m.drawImage(h, ox, oy, S, S);
  }
  m.restore();
  // 19 salty earth: pale ochre ground with white efflorescence (16 m)
  [ox, oy] = T(G_SALTLAND); rng = makeRng(319); clip(ox, oy);
  m.fillStyle = '#c3b295'; m.fillRect(ox, oy, S, S);
  noise(m, ox, oy, S, S, 12000, ['#b8a688', '#cfc0a5', '#ad9b7e', '#d8ccb6'], rng, 1, 3);
  for (let k = 0; k < 70; k++) { const x = ox + rng() * S, y = oy + rng() * S, r = 10 + rng() * 46, g = m.createRadialGradient(x, y, 0, x, y, r), q = rng() < 0.7 ? '240,234,224' : '140,120,92'; g.addColorStop(0, `rgba(${q},0.42)`); g.addColorStop(1, `rgba(${q},0)`); m.fillStyle = g; m.fillRect(x - r, y - r, 2 * r, 2 * r); }
  noise(m, ox, oy, S, S, 500, ['#8a8a55', '#7d8450', '#9a9560'], rng, 2, 5);
  m.restore();
  // 21 dry coastal grass (12 m); its colour also fills the free tiles beside it, so distant mip levels do not pick up white
  m.fillStyle = '#a49e7a'; m.fillRect(0, 5 * S, S * 3, S);
  [ox, oy] = T(G_DRYGRASS); rng = makeRng(321); clip(ox, oy);
  noise(m, ox, oy, S, S, 16000, ['#9b9670', '#afa985', '#959269', '#b7b08d', '#8d8d63'], rng, 1, 2.5);
  for (let k = 0; k < 46; k++) { const x = ox + rng() * S, y = oy + rng() * S, r = 30 + rng() * 80, g = m.createRadialGradient(x, y, 0, x, y, r), q = rng() < 0.45 ? '186,172,122' : rng() < 0.6 ? '118,132,72' : '200,190,156'; g.addColorStop(0, `rgba(${q},0.26)`); g.addColorStop(1, `rgba(${q},0)`); m.fillStyle = g; m.fillRect(x - r, y - r, 2 * r, 2 * r); }
  m.lineWidth = 1.2; for (let k = 0; k < 1500; k++) { const x = ox + rng() * S, y = oy + rng() * S; m.strokeStyle = rng() < 0.5 ? 'rgba(196,184,132,0.5)' : 'rgba(96,104,56,0.45)'; m.beginPath(); m.moveTo(x, y); m.lineTo(x + (rng() - 0.5) * 6, y - 3 - rng() * 6); m.stroke(); }
  m.restore();
  // 23 road / runway paint, slightly worn (4 m)
  [ox, oy] = T(G_PAINT); rng = makeRng(320); clip(ox, oy);
  m.fillStyle = '#f4f2ec'; m.fillRect(ox, oy, S, S); noise(m, ox, oy, S, S, 2600, ['#e2dfd6', '#d2cfc6', '#fbfaf6', '#c4c1ba'], rng, 1, 5);
  m.restore();
  return toTex(c, true);
}

// Sign atlas: billboards, neon signs, special signs, awnings, lamp/emissive swatches.
// map 2048 + emissive 1024. Returns { map, emi, rects: name -> [u0, v0, u1, v1] }
function makeSignAtlas() {
  const W = 2048, H = 4096;
  const mc = mkCanvas(W, H), ec = mkCanvas(W / 2, H / 2);
  const m = mc.getContext('2d'), e = ec.getContext('2d');
  e.scale(0.5, 0.5); e.fillStyle = '#000'; e.fillRect(0, 0, W, H);
  m.fillStyle = '#222'; m.fillRect(0, 0, W, H);
  const rects = {};
  const rows = []; let cy = 0; // shelves [x, y, height]: a picture goes to the first one with room for it
  const alloc = (name, w, h) => {
    let q = rows.find((v) => v[2] >= h && v[2] <= h * 1.6 + 24 && v[0] + w <= W); if (!q) { rows.push(q = [0, cy, h]); cy += h + 4; }
    const r = [q[0], q[1], w, h]; q[0] += w + 4;
    if (r[1] + h > H) console.warn('[world] sign atlas overflow', name);
    rects[name] = [r[0] / W, 1 - (r[1] + h) / H, (r[0] + w) / W, 1 - r[1] / H];
    return r;
  };
  const glowText = (ctx, text, x, y, color, px, font = FONT, core = '#fff', blur = 18) => {
    ctx.save(); ctx.font = font(px); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.shadowColor = color; ctx.shadowBlur = blur; ctx.fillStyle = color;
    ctx.fillText(text, x, y); ctx.fillText(text, x, y);
    ctx.shadowBlur = 0; ctx.fillStyle = core; ctx.globalAlpha = 0.85; ctx.fillText(text, x, y);
    ctx.restore();
  };
  const fitPx = (ctx, text, maxW, px, font = FONT) => { ctx.font = font(px); const w = ctx.measureText(text).width; return w > maxW ? Math.floor(px * maxW / w) : px; };
  const pale = (hex, k = 0.55) => { const c = new THREE.Color(hex); c.lerp(new THREE.Color('#ffffff'), k); return '#' + c.getHexString(); };

  // --- solid swatches (lamp lens, white light, red light, hazard) ---
  { const [x, y] = alloc('white', 32, 32); m.fillStyle = '#f4f1ea'; m.fillRect(x, y, 32, 32); e.fillStyle = '#fff'; e.fillRect(x, y, 32, 32); }
  { const [x, y] = alloc('lamp', 32, 32); m.fillStyle = '#fff6e0'; m.fillRect(x, y, 32, 32); e.fillStyle = '#fff'; e.fillRect(x, y, 32, 32); }
  { const [x, y] = alloc('dark', 32, 32); m.fillStyle = '#26282c'; m.fillRect(x, y, 32, 32); }
  { const [x, y] = alloc('hazard', 128, 128); m.fillStyle = '#f1c40f'; m.fillRect(x, y, 128, 128); m.fillStyle = '#1b1b1b';
    m.save(); m.beginPath(); m.rect(x, y, 128, 128); m.clip(); for (let k = -128; k < 256; k += 32) { m.beginPath(); m.moveTo(x + k, y); m.lineTo(x + k + 16, y); m.lineTo(x + k + 16 + 128, y + 128); m.lineTo(x + k + 128, y + 128); m.fill(); } m.restore();
    e.fillStyle = 'rgba(255,200,60,0.15)'; e.fillRect(x, y, 128, 128); }
  { const [x, y] = alloc('helipad', 256, 256); m.fillStyle = '#3d4046'; m.fillRect(x, y, 256, 256); m.strokeStyle = '#f1c40f'; m.lineWidth = 10; m.beginPath(); m.arc(x + 128, y + 128, 110, 0, TAU); m.stroke();
    m.fillStyle = '#fff'; m.font = FONT(150); m.textAlign = 'center'; m.textBaseline = 'middle'; m.fillText('H', x + 128, y + 136);
    e.strokeStyle = '#7fff9a'; e.lineWidth = 8; e.beginPath(); e.arc(x + 128, y + 128, 110, 0, TAU); e.stroke(); }

  // --- awnings ---
  const awn = [['#ff3d8b', '#fff'], ['#20a9a3', '#fff'], ['#ffb347', '#fff'], ['#e84a5f', '#fff'], ['#4d7cff', '#fff'], ['#2e8b57', '#f4ecd8'], ['#7a4dff', '#fff'], ['#ffd23f', '#e84a5f']];
  awn.forEach(([a, b], i) => {
    const [x, y] = alloc('awning' + i, 128, 64);
    for (let k = 0; k < 8; k++) { m.fillStyle = k % 2 ? b : a; m.fillRect(x + k * 16, y, 16, 64); }
    m.fillStyle = 'rgba(0,0,0,0.15)'; m.fillRect(x, y + 54, 128, 10);
  });

  // --- brand billboards 512x256 ---
  const bb = (name, draw) => { const [x, y, w, h] = alloc(name, 512, 256); m.save(); m.beginPath(); m.rect(x, y, w, h); m.clip(); m.translate(x, y); draw(m, w, h); m.restore();
    e.save(); e.globalAlpha = 0.55; e.drawImage(mc, x, y, w, h, x, y, w, h); e.restore(); };
  const T = (ctx, text, x, y, px, color, font = FONT, align = 'center', stroke = null) => { ctx.font = font(px); ctx.textAlign = align; ctx.textBaseline = 'middle'; if (stroke) { ctx.lineWidth = px / 8; ctx.strokeStyle = stroke; ctx.strokeText(text, x, y); } ctx.fillStyle = color; ctx.fillText(text, x, y); };
  bb('bb_faro', (c, w, h) => {
    const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#0b2a5b'); g.addColorStop(1, '#1d5fa8'); c.fillStyle = g; c.fillRect(0, 0, w, h);
    c.fillStyle = 'rgba(255,230,140,0.25)'; c.beginPath(); c.moveTo(110, 70); c.lineTo(512, 0); c.lineTo(512, 120); c.fill();
    c.fillStyle = '#fff'; c.fillRect(85, 70, 40, 150); c.fillStyle = '#e63946'; c.fillRect(85, 110, 40, 22); c.fillRect(85, 160, 40, 22);
    c.fillStyle = '#ffe28a'; c.fillRect(80, 50, 50, 24); c.fillStyle = '#e63946'; c.beginPath(); c.moveTo(75, 52); c.lineTo(105, 25); c.lineTo(135, 52); c.fill();
    c.fillStyle = '#d9b26a'; c.fillRect(0, 220, w, 36);
    T(c, 'CERVEZA FARO', 330, 100, 64, '#ffe28a', FONT, 'center', '#081d40'); T(c, 'La luz de la costa', 330, 165, 34, '#fff', FONT2);
  });
  bb('bb_pollo', (c, w, h) => {
    c.fillStyle = '#ffd23f'; c.fillRect(0, 0, w, h); c.fillStyle = '#e63946'; for (let k = 0; k < 12; k++) { c.beginPath(); c.moveTo(110, 128); c.arc(110, 128, 300, k * TAU / 12, (k + 0.5) * TAU / 12); c.fill(); }
    c.fillStyle = '#fff'; c.beginPath(); c.arc(110, 135, 62, 0, TAU); c.fill(); c.fillStyle = '#e63946'; c.beginPath(); c.moveTo(95, 72); c.lineTo(110, 50); c.lineTo(125, 72); c.fill();
    c.fillStyle = '#f39c12'; c.beginPath(); c.moveTo(165, 130); c.lineTo(195, 140); c.lineTo(165, 150); c.fill(); c.fillStyle = '#111'; c.beginPath(); c.arc(130, 118, 9, 0, TAU); c.arc(100, 118, 9, 0, TAU); c.fill();
    c.fillStyle = 'rgba(255,255,255,0.9)'; c.fillRect(215, 40, 285, 175);
    T(c, 'POLLO', 357, 85, 60, '#e63946', FONT); T(c, 'SIN FRENOS', 357, 145, 54, '#e63946', FONT); T(c, '¡Pica que te pica!', 357, 193, 28, '#333', FONT2);
  });
  bb('bb_banco', (c, w, h) => {
    c.fillStyle = '#f5f7f2'; c.fillRect(0, 0, w, h); c.fillStyle = '#0f6b4f'; c.fillRect(0, 0, 170, h);
    c.strokeStyle = '#e9f5e1'; c.lineWidth = 9; c.beginPath(); c.moveTo(85, 220); c.quadraticCurveTo(80, 140, 95, 90); c.stroke();
    c.fillStyle = '#e9f5e1'; for (let k = 0; k < 6; k++) { c.save(); c.translate(95, 90); c.rotate(-2.6 + k * 0.85); c.beginPath(); c.ellipse(38, 0, 40, 10, 0, 0, TAU); c.fill(); c.restore(); }
    T(c, 'BANCO', 340, 80, 62, '#0f6b4f'); T(c, 'PALMERA', 340, 145, 62, '#0f6b4f'); T(c, 'Tu dinero, a la sombra', 340, 205, 28, '#555', FONT2);
  });
  bb('bb_mango', (c, w, h) => {
    const g = c.createLinearGradient(0, 0, w, h); g.addColorStop(0, '#ff7e2d'); g.addColorStop(1, '#ffcd3c'); c.fillStyle = g; c.fillRect(0, 0, w, h);
    c.fillStyle = '#6b2b06'; c.beginPath(); c.moveTo(70, 230); c.lineTo(70, 110); c.quadraticCurveTo(70, 80, 88, 70); c.lineTo(88, 40); c.lineTo(112, 40); c.lineTo(112, 70); c.quadraticCurveTo(130, 80, 130, 110); c.lineTo(130, 230); c.fill();
    c.fillStyle = '#fff'; c.fillRect(70, 130, 60, 50); c.fillStyle = '#ff7e2d'; c.beginPath(); c.arc(100, 155, 16, 0, TAU); c.fill();
    c.fillStyle = 'rgba(255,255,255,0.5)'; for (let k = 0; k < 10; k++) { c.beginPath(); c.arc(150 + Math.sin(k * 7) * 30 + k * 30, 40 + (k * 37) % 180, 5 + (k % 3) * 4, 0, TAU); c.fill(); }
    T(c, 'MANGO COLA', 330, 105, 66, '#fff', FONT, 'center', '#a63a00'); T(c, 'Refresca tu verano', 330, 172, 34, '#5a1f00', FONT2);
  });
  bb('bb_flamenco', (c, w, h) => {
    const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#2b0f3a'); g.addColorStop(1, '#7b1e57'); c.fillStyle = g; c.fillRect(0, 0, w, h);
    c.strokeStyle = '#ff6fae'; c.lineWidth = 8; c.lineCap = 'round';
    c.beginPath(); c.moveTo(95, 230); c.lineTo(100, 160); c.stroke(); c.beginPath(); c.moveTo(100, 160); c.lineTo(115, 200); c.lineTo(105, 215); c.stroke();
    c.fillStyle = '#ff6fae'; c.beginPath(); c.ellipse(105, 140, 38, 24, -0.3, 0, TAU); c.fill();
    c.beginPath(); c.moveTo(125, 128); c.quadraticCurveTo(160, 60, 130, 50); c.stroke(); c.beginPath(); c.arc(128, 48, 9, 0, TAU); c.fill();
    T(c, 'MOTEL', 335, 70, 56, '#ff6fae'); T(c, 'FLAMENCO', 335, 130, 64, '#ffd3e6'); T(c, 'Piscina · Aire acondicionado · TV', 335, 195, 24, '#ffd3e6', FONT2);
  });
  bb('bb_radio', (c, w, h) => {
    c.fillStyle = '#3a1c71'; c.fillRect(0, 0, w, h);
    for (let k = 0; k < 6; k++) { c.strokeStyle = `hsla(${280 + k * 15},90%,65%,0.8)`; c.lineWidth = 6; c.beginPath(); for (let x = 0; x <= w; x += 8) c.lineTo(x, 190 + k * 10 + Math.sin(x * 0.03 + k) * 14); c.stroke(); }
    T(c, 'RADIO OLA', 256, 80, 72, '#2de2e6', FONT, 'center', '#1a0b38'); T(c, '98.3 FM · La música del puerto', 256, 140, 30, '#fff', FONT2);
  });
  bb('bb_tortuga', (c, w, h) => {
    c.fillStyle = '#0e7c7b'; c.fillRect(0, 0, w, h); c.fillStyle = '#17bebb'; c.fillRect(0, 200, w, 56);
    c.fillStyle = '#7dd87d'; c.beginPath(); c.ellipse(105, 140, 70, 48, 0, Math.PI, TAU); c.fill(); c.fillRect(35, 138, 140, 12);
    c.fillStyle = '#4e9d4e'; for (let k = 0; k < 4; k++) { c.beginPath(); c.arc(70 + k * 24, 118, 10, 0, TAU); c.fill(); }
    c.fillStyle = '#7dd87d'; c.beginPath(); c.arc(185, 128, 18, 0, TAU); c.fill();
    T(c, 'SEGUROS', 345, 70, 52, '#fff'); T(c, 'TORTUGA', 345, 128, 62, '#ffe66d'); T(c, 'Protección con caparazón', 345, 182, 28, '#e0fffd', FONT2);
  });
  bb('bb_cine', (c, w, h) => {
    c.fillStyle = '#7a0f1c'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#ffd166'; for (let x = 10; x < w; x += 24) { c.beginPath(); c.arc(x, 14, 6, 0, TAU); c.arc(x, h - 14, 6, 0, TAU); c.fill(); }
    T(c, 'CINE CORAL', 256, 95, 72, '#ffd166', FONT, 'center', '#3d050c'); T(c, 'Estrenos cada viernes · Butacas reclinables', 256, 165, 26, '#fff', FONT2);
  });
  bb('bb_welcome', (c, w, h) => {
    const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#ff9a3c'); g.addColorStop(0.6, '#ff3d8b'); g.addColorStop(1, '#5b1f7a'); c.fillStyle = g; c.fillRect(0, 0, w, h);
    c.fillStyle = '#ffe66d'; c.beginPath(); c.arc(256, 190, 70, Math.PI, TAU); c.fill();
    c.fillStyle = '#1b0b2e'; for (let k = 0; k < 5; k++) c.fillRect(0, 175 + k * 12, w, 5);
    T(c, 'BIENVENIDOS A', 256, 50, 34, '#fff', FONT2); T(c, 'PUERTO PALMERA', 256, 105, 60, '#fff', FONT, 'center', '#5b1f7a');
  });

  // --- neon signs (dark backing panel; glow in emissive) ---
  const neon = (name, text, color, w = 320, h = 96, px = 58, font = FONT) => {
    const [x, y] = alloc(name, w, h);
    m.fillStyle = '#16121c'; m.fillRect(x, y, w, h);
    m.strokeStyle = pale(color, 0.3); m.lineWidth = 4; m.strokeRect(x + 6, y + 6, w - 12, h - 12);
    const p = fitPx(m, text, w - 30, px, font);
    m.font = font(p); m.textAlign = 'center'; m.textBaseline = 'middle'; m.fillStyle = pale(color, 0.35); m.fillText(text, x + w / 2, y + h / 2 + 2);
    e.strokeStyle = color; e.lineWidth = 4; e.shadowColor = color; e.shadowBlur = 12; e.strokeRect(x + 6, y + 6, w - 12, h - 12); e.shadowBlur = 0;
    glowText(e, text, x + w / 2, y + h / 2 + 2, color, p, font);
  };
  const neonList = [
    ['n_hotel', 'HOTEL', '#ff3d8b'], ['n_bar', 'BAR LA OLA', '#2de2e6'], ['n_tacos', 'TACOS DOÑA LUPE', '#ffb347'], ['n_cafe', 'CAFÉ BRISA', '#57ff8a'],
    ['n_club', 'CLUB MEDUSA', '#b46bff'], ['n_farmacia', 'FARMACIA', '#3dff6e'], ['n_bodega', 'BODEGA 24H', '#ff5f3a'], ['n_helados', 'HELADOS COCO', '#2de2e6'],
    ['n_disco', 'DISCO', '#ff3d8b'], ['n_salon', 'SALÓN ROSA', '#ff6fae'], ['n_pizza', 'PIZZA', '#ffb347'], ['n_cocteles', 'CÓCTELES', '#2de2e6'],
    ['n_lavanderia', 'LAVANDERÍA', '#8fd3ff'], ['n_open', 'ABIERTO', '#ff3d3d'], ['n_mariscos', 'MARISCOS', '#2de2e6'], ['n_tattoo', 'TATUAJES', '#b46bff'],
    ['n_gym', 'GIMNASIO', '#57ff8a'], ['n_cerveza', 'CERVEZA FARO', '#ffd23f'], ['n_mango', 'MANGO COLA', '#ff8c2d'], ['n_casino', 'CASINO ÓPALO', '#ffd23f'],
  ];
  neonList.forEach(([n, t, c]) => neon(n, t, c));
  // vertical blade signs
  const blade = (name, text, color) => {
    const w = 96, h = 360; const [x, y] = alloc(name, w, h);
    m.fillStyle = '#f6f1e6'; m.fillRect(x, y, w, h); m.fillStyle = color; m.fillRect(x + 6, y + 6, w - 12, h - 12);
    const step = (h - 30) / text.length;
    for (let i = 0; i < text.length; i++) { T(m, text[i], x + w / 2, y + 22 + step * (i + 0.5), Math.min(64, step * 0.9), '#fff'); glowText(e, text[i], x + w / 2, y + 22 + step * (i + 0.5), color, Math.min(64, step * 0.9)); }
  };
  blade('b_hotel', 'HOTEL', '#ff3d8b'); blade('b_cine', 'CINE', '#e63946'); blade('b_bar', 'BAR', '#20a9a3'); blade('b_club', 'CLUB', '#7a4dff');
  // hotel rooftop names
  const roofName = (name, text, color) => {
    const w = 640, h = 110; const [x, y] = alloc(name, w, h);
    m.fillStyle = 'rgba(0,0,0,0)'; m.clearRect(x, y, w, h); m.fillStyle = '#1a1620'; m.fillRect(x, y, w, h);
    const p = fitPx(m, text, w - 20, 86);
    T(m, text, x + w / 2, y + h / 2 + 4, p, pale(color, 0.2)); glowText(e, text, x + w / 2, y + h / 2 + 4, color, p, FONT, '#fff', 22);
  };
  roofName('r_marea', 'HOTEL MAREA', '#2de2e6'); roofName('r_sirena', 'GRAN HOTEL SIRENA', '#ff3d8b'); roofName('r_palmera', 'HOTEL PALMERA AZUL', '#4dc3ff');
  roofName('r_flamenco', 'MOTEL FLAMENCO', '#ff6fae'); roofName('r_banco', 'BANCO PALMERA', '#7dffb0'); roofName('r_tortuga', 'SEGUROS TORTUGA', '#2de2e6');
  roofName('r_ola', 'RADIO OLA', '#b46bff'); roofName('r_coral', 'TORRE CORAL', '#ff8c5a'); roofName('r_faro', 'CERVEZA FARO', '#ffd23f');

  // --- special building signs ---
  const panel = (name, w, h, bg, fg, text, sub, glowCol, icon) => {
    const [x, y] = alloc(name, w, h);
    m.fillStyle = bg; m.fillRect(x, y, w, h); m.strokeStyle = fg; m.lineWidth = 6; m.strokeRect(x + 6, y + 6, w - 12, h - 12);
    let tx = x + w / 2, tw = w - 40;
    if (icon) { icon(m, x + h / 2 + 6, y + h / 2, h * 0.36, false); icon(e, x + h / 2 + 6, y + h / 2, h * 0.36, true); tx = x + h + (w - h) / 2; tw = w - h - 30; }
    const p = fitPx(m, text, tw, sub ? h * 0.48 : h * 0.62);
    T(m, text, tx, y + (sub ? h * 0.38 : h * 0.54), p, fg);
    glowText(e, text, tx, y + (sub ? h * 0.38 : h * 0.54), glowCol, p, FONT, '#fff', 10);
    if (sub) { const p2 = fitPx(m, sub, tw, h * 0.22, FONT2); T(m, sub, tx, y + h * 0.75, p2, fg, FONT2); e.globalAlpha = 0.7; T(e, sub, tx, y + h * 0.75, p2, glowCol, FONT2); e.globalAlpha = 1; }
  };
  const cross = (col) => (ctx, x, y, s, isE) => { ctx.fillStyle = isE ? col : col; ctx.fillRect(x - s * 0.3, y - s, s * 0.6, s * 2); ctx.fillRect(x - s, y - s * 0.3, s * 2, s * 0.6); };
  const star = (ctx, x, y, s, isE) => { ctx.fillStyle = isE ? '#9fd0ff' : '#ffd23f'; ctx.beginPath(); for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + k * Math.PI / 5, rr = k % 2 ? s * 0.45 : s; ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); } ctx.fill(); };
  panel('s_policia', 640, 140, '#0d3b8c', '#ffffff', 'POLICÍA', 'Comisaría Central · Puerto Palmera', '#6fb6ff', star);
  panel('s_hospital', 760, 140, '#ffffff', '#c8102e', 'HOSPITAL SAN RAFAEL', 'Urgencias 24 horas', '#ff4d5e', cross('#e3002b'));
  { const [x, y] = alloc('s_cross', 160, 160); m.fillStyle = '#fff'; m.fillRect(x, y, 160, 160); cross('#e3002b')(m, x + 80, y + 80, 62); e.fillStyle = '#ff2040'; cross('#ff2040')(e, x + 80, y + 80, 62, true); }
  { const [x, y] = alloc('s_greencross', 160, 160); m.fillStyle = '#103'; m.fillRect(x, y, 160, 160); cross('#3dff6e')(m, x + 80, y + 80, 62); cross('#3dff6e')(e, x + 80, y + 80, 62, true); }
  panel('s_armeria', 640, 140, '#2a0d0d', '#e8c26a', 'ARMERÍA TORNILLO', 'Armas · Munición · Chalecos', '#ff9a3c', (c, x, y, s, isE) => { c.fillStyle = isE ? '#ff9a3c' : '#e8c26a'; c.beginPath(); c.arc(x, y, s, 0, TAU); c.fill(); c.fillStyle = isE ? '#000' : '#2a0d0d'; c.beginPath(); c.arc(x, y, s * 0.6, 0, TAU); c.fill(); c.fillStyle = isE ? '#ff9a3c' : '#e8c26a'; c.fillRect(x - s * 1.2, y - 3, s * 2.4, 6); c.fillRect(x - 3, y - s * 1.2, 6, s * 2.4); });
  { const [x, y] = alloc('s_pintura', 640, 140);
    const g = m.createLinearGradient(x, 0, x + 640, 0); ['#0f6f8a', '#2de2e6', '#f4fbff', '#9fe9f5', '#2de2e6', '#0f6f8a'].forEach((c, i) => g.addColorStop(i / 5, c)); m.fillStyle = g; m.fillRect(x, y, 640, 140);
    m.fillStyle = 'rgba(0,0,0,0.55)'; m.fillRect(x + 10, y + 10, 620, 120);
    T(m, 'TÚNEL LA ESPUMA', x + 320, y + 60, 70, '#fff'); T(m, 'Lavado · Cera de color · Discreción', x + 320, y + 112, 28, '#ffe66d', FONT2);
    glowText(e, 'TÚNEL LA ESPUMA', x + 320, y + 60, '#ff3d8b', 70); glowText(e, 'Lavado · Cera de color · Discreción', x + 320, y + 112, '#ffe66d', 28, FONT2); }
  panel('s_taller', 640, 140, '#1c1c1c', '#ff8c1a', 'TALLER QUINTANA', 'Mecánica · Chapa · Tuning', '#ff8c1a', (c, x, y, s, isE) => { c.strokeStyle = '#ff8c1a'; c.lineWidth = s * 0.3; c.beginPath(); c.arc(x, y, s * 0.7, 0, TAU); c.stroke(); for (let k = 0; k < 8; k++) { const a = k * TAU / 8; c.fillStyle = '#ff8c1a'; c.fillRect(x + Math.cos(a) * s * 0.85 - 5, y + Math.sin(a) * s * 0.85 - 5, 10, 10); } });
  panel('s_tuercas', 640, 140, '#fff3dc', '#e4572e', 'TRES TUERCAS', 'Taller · Se aprieta lo que haga falta', '#ff7a4a', (c, x, y, s) => { for (const [dx, dy, q] of [[-0.42, 0.36, 0.52], [0.46, 0.4, 0.46], [0.02, -0.46, 0.5]]) { c.fillStyle = '#e4572e'; c.beginPath(); for (let k = 0; k < 6; k++) { const a = k * TAU / 6 + dx; c.lineTo(x + dx * s + Math.cos(a) * s * q, y + dy * s + Math.sin(a) * s * q); } c.closePath(); c.moveTo(x + dx * s + s * q * 0.45, y + dy * s); c.arc(x + dx * s, y + dy * s, s * q * 0.45, 0, TAU, true); c.fill(); } });
  panel('s_salmuera', 640, 140, '#1f6f73', '#ffe9b8', 'TALLER SALMUERA', 'Chapa sin óxido, casi siempre', '#7ff0e0', (c, x, y, s) => { c.strokeStyle = '#ffe9b8'; c.lineWidth = s * 0.2; c.beginPath(); c.arc(x, y, s * 0.74, 0, TAU); c.stroke(); for (let k = 0; k < 3; k++) { c.beginPath(); for (let q = -0.5; q <= 0.501; q += 0.1) c.lineTo(x + q * s, y + (k - 1) * s * 0.3 + Math.sin(q * 12.6) * s * 0.09); c.lineWidth = s * 0.12; c.stroke(); } });
  panel('s_miramar', 640, 120, '#f6efe1', '#1a7f8e', 'APARTAMENTOS MIRAMAR', null, '#2de2e6');
  panel('s_gas', 512, 128, '#ffffff', '#e63946', 'GASOLINERA SOL', '24h · Tienda · Lavado', '#ffb347', (c, x, y, s) => { c.fillStyle = '#ffb347'; c.beginPath(); c.arc(x, y, s * 0.6, 0, TAU); c.fill(); for (let k = 0; k < 8; k++) { c.save(); c.translate(x, y); c.rotate(k * TAU / 8); c.fillRect(s * 0.7, -4, s * 0.35, 8); c.restore(); } });
  { const [x, y] = alloc('s_precios', 256, 256); m.fillStyle = '#f4ead6'; m.fillRect(x, y, 256, 256); m.fillStyle = '#e4452f'; m.fillRect(x, y, 256, 10); [['95', '1,45'], ['GASOIL', '1,30'], ['kWh', '0,35']].forEach(([a, b], i) => { const q = y + 22 + i * 78; m.fillStyle = '#15201d'; m.fillRect(x + 108, q, 138, 66); T(m, a, x + 56, q + 36, a.length > 3 ? 25 : 38, '#1d2a30'); T(m, b, x + 177, q + 37, 46, '#ffd77a'); glowText(e, b, x + 177, q + 37, '#ffb13d', 46); }); }
  panel('s_puerto', 640, 128, '#0b3d5c', '#ffffff', 'PUERTO DE CARGA', 'Terminal de contenedores', '#4dc3ff');
  panel('s_socorrista', 256, 80, '#e63946', '#ffffff', 'SOCORRISTA', null, '#ff8c8c');
  panel('s_parada', 128, 128, '#1d5fa8', '#ffffff', 'BUS', null, '#9fd0ff');
  panel('s_cinema', 760, 150, '#7a0f1c', '#ffd166', 'CINE CORAL', 'Hoy: "Marea Roja" · "Brisa de Verano"', '#ffd166');
  panel('s_chiringuito', 384, 100, '#2b7a78', '#ffe66d', 'CHIRINGUITO', 'Bebidas frías', '#ffe66d');
  panel('s_parking', 160, 160, '#1d5fa8', '#ffffff', 'P', null, '#9fd0ff');
  panel('s_stunt', 384, 110, '#111111', '#f1c40f', 'SALTO', 'Pista de acrobacias', '#f1c40f');
  // --- chalk A-frame boards outside shops (no emissive)
  const aframe = (name, lines, accent) => {
    const [x, y] = alloc(name, 128, 176);
    m.fillStyle = '#9a6a3a'; m.fillRect(x, y, 128, 176); m.fillStyle = '#7a5028'; m.fillRect(x, y + 168, 128, 8);
    m.fillStyle = '#1f2b27'; m.fillRect(x + 8, y + 8, 112, 156);
    m.fillStyle = 'rgba(255,255,255,0.06)'; for (let k = 0; k < 40; k++) m.fillRect(x + 10 + ((k * 37) % 100), y + 12 + ((k * 53) % 140), 8, 2);
    m.textAlign = 'center'; m.textBaseline = 'middle';
    lines.forEach((l, i) => {
      const big = i < 2;
      m.font = big ? FONT(fitPx(m, l, 100, 26)) : FONT2(fitPx(m, l, 104, 18, FONT2));
      m.fillStyle = big ? (i === 0 ? accent : '#f4f1e0') : '#e8e4d4';
      m.fillText(l, x + 64, y + 30 + i * 32);
    });
    m.strokeStyle = accent; m.lineWidth = 2; m.beginPath(); m.moveTo(x + 24, y + 152); m.lineTo(x + 104, y + 152); m.stroke();
  };
  aframe('af_cafe', ['CAFÉ', 'BRISA', 'café con leche', 'tostada + zumo $3'], '#7fe0e6');
  aframe('af_pan', ['PAN', 'RECIÉN HECHO', 'pan de coco', 'empanadas $1'], '#ffd27a');
  aframe('af_helado', ['HELADOS', 'COCO', 'mango · maracuyá', '2 bolas $2,5'], '#ff9ec4');
  aframe('af_menu', ['HOY', 'MANGO COLA', 'bien fría $1', 'prensa · revistas'], '#ffb347');
  aframe('af_bar', ['2x1', 'CERVEZA FARO', 'de 18 a 21 h', 'tapas caseras'], '#ffb347');
  aframe('af_pizza', ['PIZZA', 'AL CORTE', 'porción $2', 'horno de leña'], '#ff7a5a');
  aframe('af_pollo', ['MENÚ', 'SIN FRENOS', 'pollo + papas', '+ Mango Cola $6'], '#ffe066');
  aframe('af_taco', ['TACOS', 'AL PASTOR', '3 tacos $4', 'salsa de la casa'], '#57ff8a');
  aframe('af_coctel', ['HORA', 'FELIZ', 'mojito $4', 'de 20 a 22 h'], '#ff6ad5');
  if (globalThis.SRDBG) console.log('[world] atlas', cy);
  southSigns({ m, e, alloc, panel, bb, T, glowText, fitPx, pale, mc });
  doorTextures({ m, e, alloc, T, glowText, fitPx, pale });
  if (globalThis.SRDBG) console.log('[world] atlas end', cy);
  const map = toTex(mc, true, true, 2), emi = toTex(ec, true, true, 1);
  return { map, emi, rects };
}

// Signs, murals and small facade parts of Las Salinas and the airport. No name may start with n_ (random neon picks).
function southSigns({ m, e, alloc, panel, bb, T, glowText, fitPx, pale }) {
  const TQ = '#1f8f8a', CO = '#d9694f';
  // free-standing letters: transparent background (alphaTest of the sign material), glowing at night
  const cut = (name, text, color, glow, w, h = 110, px = 92) => { const [x, y] = alloc(name, w, h); m.clearRect(x - 3, y - 3, w + 6, h + 6); const p = fitPx(m, text, w - 12, px); T(m, text, x + w / 2, y + h / 2 + 4, p, color); glowText(e, text, x + w / 2, y + h / 2 + 4, glow, p, FONT, pale(glow, 0.5), 6); };
  // order matters: the atlas is packed in shelves (rows of equal height)
  const P = (n, bg, fg, text, sub, glow) => panel(n, 405, 77, bg, fg, text, sub, glow);
  P('s_salinera', '#f4efe4', TQ, 'SALINERA PUNTA GARZA', 'Flor de sal desde 1928', '#58efe4'); P('s_rental', '#ffb347', '#5a2a08', 'SOL Y RUEDA', 'Alquiler de coches', '#ffd27a');
  P('s_escuela', '#f4efe4', TQ, 'ESCUELA DE VUELO', 'Primera clase: no mirar abajo', '#58efe4'); P('s_heli', '#fbf8f1', CO, 'HELIPUERTO PALMERA', 'Paseos · Traslados · Vistas', '#ff9a6a');
  P('s_fuel', '#fbf8f1', CO, 'COMBUSTIBLE', 'Prohibido fumar. De verdad', '#ff9a6a'); P('s_bomberos', '#c8323a', '#ffffff', 'BOMBEROS', 'Parque del aeropuerto', '#ff8c84'); P('s_carga', TQ, '#ffffff', 'CARGA AÉREA', 'Entrega de bultos', '#58efe4');
  P('s_paso', '#24303a', '#ffd23f', 'PASO DE AERONAVES', 'Ceda siempre. Son más grandes', '#ffd23f'); P('s_acceso', '#fbf8f1', '#c8323a', 'ACCESO RESTRINGIDO', 'Zona de aeronaves', '#ff8c84');
  P('s_salidas', '#24303a', '#ffd23f', 'SALIDAS', null, '#ffd23f'); P('s_llegadas', '#24303a', '#ffd23f', 'LLEGADAS', null, '#ffd23f');
  P('s_nave1', '#f4efe4', TQ, 'TALLERES SALITRE', 'Motores marinos', '#58efe4'); P('s_nave2', '#d8eef6', '#1d5fa8', 'HIELOS PINGÜINO', 'En barra, en cubo y picado', '#8fd3ff'); P('s_nave3', '#fbe9d8', CO, 'VELAS LEVANTE', 'Toldos · Velas · Costuras', '#ff9a6a');
  P('s_nave4', '#1d4a6a', '#ffe28a', 'CONSERVAS DOÑA SAL', 'Anchoa · Bonito · Mejillón', '#ffd27a'); P('s_nave5', '#24303a', '#ffb347', 'NEUMÁTICOS ZURDO', 'Giramos a los dos lados', '#ffb347'); P('s_nave6', '#2a1838', '#ff6ad5', 'RÓTULOS NEÓN PACO', 'Si brilla, es nuestro', '#ff6ad5');
  { const [x, y] = alloc('winstrip', 256, 64); m.fillStyle = '#f4f1ea'; m.fillRect(x, y, 256, 64); for (let k = 0; k < 6; k++) { const g = m.createLinearGradient(0, y, 0, y + 64); g.addColorStop(0, '#8fc6d6'); g.addColorStop(1, '#234a5a'); m.fillStyle = g; m.fillRect(x + 4 + k * 42, y + 5, 38, 54); e.fillStyle = k % 3 === 1 ? '#6a5a40' : '#c89a60'; e.fillRect(x + 4 + k * 42, y + 5, 38, 54); } }
  for (const c of 'ABCDE') { const [x, y] = alloc('tx_' + c, 72, 66); m.fillStyle = '#111'; m.fillRect(x, y, 72, 66); m.strokeStyle = '#f2c230'; m.lineWidth = 4; m.strokeRect(x + 4, y + 4, 64, 58); T(m, c, x + 36, y + 36, 50, '#f2c230'); T(e, c, x + 36, y + 36, 50, '#f2c230'); }
  // faded wall paintings (no glow), 512 x 213
  const mural = (name, draw) => { const w = 508, h = 212, [x, y] = alloc(name, w, h); m.save(); m.beginPath(); m.rect(x, y, w, h); m.clip(); m.translate(x, y); draw(m, w, h); const rng = makeRng(name.length * 991 + name.charCodeAt(4)); for (let k = 0; k < 900; k++) { m.fillStyle = `rgba(240,234,222,${0.08 + rng() * 0.3})`; const s = 1 + rng() * 5; m.fillRect(rng() * w, rng() * h, s * 2, s); } for (let k = 0; k < 7; k++) { m.fillStyle = 'rgba(238,232,220,0.8)'; m.beginPath(); const cx = rng() * w, cy = rng() * h; for (let j = 0; j < 8; j++) m.lineTo(cx + Math.cos(j * 0.8) * (4 + rng() * 16), cy + Math.sin(j * 0.8) * (3 + rng() * 11)); m.fill(); } m.restore(); };
  mural('mu_salt', (c, w, h) => { c.fillStyle = '#efe8da'; c.fillRect(0, 0, w, h); c.strokeStyle = '#4a7f8a'; c.lineWidth = 7; c.strokeRect(12, 12, w - 24, h - 24); T(c, 'SAL PUNTA GARZA', w / 2, 70, fitPx(c, 'SAL PUNTA GARZA', 430, 62), '#3f7480'); T(c, 'ALMACÉN Nº 1 · AÑO 1928', w / 2, 122, fitPx(c, 'ALMACÉN Nº 1 · AÑO 1928', 430, 32, FONT2), '#b0644e', FONT2); c.fillStyle = '#3f7480'; c.beginPath(); c.moveTo(196, 186); c.lineTo(256, 142); c.lineTo(316, 186); c.fill(); c.fillStyle = '#efe8da'; c.beginPath(); c.moveTo(226, 178); c.lineTo(256, 154); c.lineTo(286, 178); c.fill(); });
  mural('mu_flamenco', (c, w, h) => { const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#f2a48c'); g.addColorStop(0.62, '#f6d2a8'); g.addColorStop(0.63, '#7fc4bd'); g.addColorStop(1, '#4f9f9d'); c.fillStyle = g; c.fillRect(0, 0, w, h); c.fillStyle = '#fbe6b8'; c.beginPath(); c.arc(400, 128, 42, Math.PI, TAU); c.fill();
    for (const [x, s, f] of [[110, 1.15, 1], [215, 0.85, -1], [300, 1, 1]]) { c.save(); c.translate(x, 0); c.scale(s * f, s); c.strokeStyle = '#d9566c'; c.fillStyle = '#ea7486'; c.lineCap = 'round'; c.lineWidth = 6; c.beginPath(); c.moveTo(-4, 112); c.lineTo(-2, 178); c.moveTo(8, 112); c.lineTo(4, 146); c.lineTo(20, 160); c.stroke(); c.beginPath(); c.ellipse(0, 96, 34, 20, -0.25, 0, TAU); c.fill(); c.lineWidth = 9; c.strokeStyle = '#ea7486'; c.beginPath(); c.moveTo(26, 88); c.bezierCurveTo(62, 74, 24, 46, 46, 34); c.stroke(); c.fillStyle = '#2b2b2b'; c.beginPath(); c.moveTo(46, 28); c.lineTo(68, 46); c.lineTo(48, 42); c.fill(); c.restore(); } });
  mural('mu_avion', (c, w, h) => { c.fillStyle = '#7fb9c4'; c.fillRect(0, 0, w, h); c.fillStyle = '#f0c98a'; for (let k = 0; k < 9; k++) { c.beginPath(); c.moveTo(70, h); c.arc(70, h, 620, -1.5 + k * 0.17, -1.42 + k * 0.17); c.fill(); } c.fillStyle = '#fbf3e2'; for (const [x, y, r] of [[330, 60, 26], [362, 52, 34], [400, 64, 24]]) { c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); }
    c.save(); c.translate(230, 116); c.rotate(-0.2); c.fillStyle = '#d9694f'; c.beginPath(); c.ellipse(0, 0, 92, 19, 0, 0, TAU); c.fill(); c.fillRect(-96, -42, 26, 42); c.fillStyle = '#f7ead0'; c.fillRect(-14, -44, 58, 12); c.fillRect(-20, 14, 66, 12); c.strokeStyle = '#6a3a28'; c.lineWidth = 4; c.beginPath(); c.moveTo(-4, -34); c.lineTo(-8, 16); c.moveTo(34, -34); c.lineTo(36, 16); c.moveTo(94, -28); c.lineTo(94, 28); c.stroke(); c.restore(); T(c, 'VUELA BAJO, VUELVE PRONTO', 256, 190, fitPx(c, 'VUELA BAJO, VUELVE PRONTO', 430, 36), '#fbf3e2'); });
  mural('mu_medusa', (c, w, h) => { const g = c.createLinearGradient(0, 0, w, h); g.addColorStop(0, '#2f5a7a'); g.addColorStop(1, '#6a4a86'); c.fillStyle = g; c.fillRect(0, 0, w, h); c.strokeStyle = '#8fd8d2'; c.lineWidth = 4; for (let k = 0; k < 5; k++) { c.beginPath(); for (let x = 0; x <= w; x += 10) c.lineTo(x, 30 + k * 42 + Math.sin(x * 0.025 + k) * 12); c.globalAlpha = 0.35; c.stroke(); } c.globalAlpha = 1;
    c.fillStyle = '#ef9ab4'; c.beginPath(); c.ellipse(120, 78, 62, 48, 0, Math.PI, TAU); c.fill(); c.lineWidth = 7; c.strokeStyle = '#9fe4de'; for (let k = 0; k < 6; k++) { c.beginPath(); const x = 72 + k * 19; c.moveTo(x, 80); c.bezierCurveTo(x - 18, 112, x + 20, 140, x - 4, 186); c.stroke(); } T(c, 'CÓCTELES MEDUSA', 344, 92, fitPx(c, 'CÓCTELES MEDUSA', 290, 50), '#fbe0e8'); T(c, 'Pican lo justo', 344, 142, fitPx(c, 'Pican lo justo', 290, 32, FONT2), '#9fe4de', FONT2); });
  // the heron of the airport: neck, bill and one spread wing in a few strokes
  { const [x, y] = alloc('c_garza', 256, 256); m.clearRect(x - 3, y - 3, 262, 262);
    for (const [c, col] of [[m, '#1f8f8a'], [e, '#58efe4']]) { c.save(); c.translate(x, y); c.strokeStyle = c.fillStyle = col; c.lineCap = 'round'; c.lineWidth = 13;
      c.beginPath(); c.moveTo(118, 150); c.bezierCurveTo(60, 130, 120, 84, 78, 52); c.stroke(); c.beginPath(); c.moveTo(84, 44); c.lineTo(18, 62); c.lineTo(80, 64); c.fill();
      for (let k = 0; k < 6; k++) { const a = -1.35 + k * 0.27, L = 128 - k * 9; c.save(); c.translate(116, 156); c.rotate(a); c.beginPath(); c.moveTo(0, -9); c.quadraticCurveTo(L * 0.6, -17, L, 0); c.quadraticCurveTo(L * 0.6, 9, 0, 7); c.fill(); c.restore(); }
      c.lineWidth = 7; c.beginPath(); c.moveTo(122, 164); c.lineTo(112, 240); c.moveTo(134, 166); c.lineTo(140, 240); c.stroke(); c.restore(); } }
  // glass block, 4 x 4 m (tinted by vertex colour)
  { const [x, y] = alloc('glassblk', 256, 256); m.fillStyle = '#c9dedd'; m.fillRect(x, y, 256, 256); e.fillStyle = '#080808'; e.fillRect(x, y, 256, 256);
    for (let j = 0; j < 10; j++) for (let i = 0; i < 10; i++) { const X = x + i * 25.6, Y = y + j * 25.6, v = ((i * 37 + j * 61) % 17) / 17; m.fillStyle = `rgb(${226 + v * 26},${240 + v * 14},${240 + v * 14})`; m.fillRect(X + 1.5, Y + 1.5, 22.6, 22.6); m.fillStyle = 'rgba(120,160,165,0.35)'; m.fillRect(X + 5, Y + 7 + v * 4, 15, 9); m.fillStyle = 'rgba(255,255,255,0.8)'; m.fillRect(X + 3, Y + 3, 17, 2.5);
      const q = Math.floor(52 + v * 62); e.fillStyle = `rgb(${q},${q},${q})`; e.fillRect(X + 2, Y + 2, 21.6, 21.6); e.fillStyle = 'rgba(255,255,255,0.16)'; e.fillRect(X + 7, Y + 7, 11, 11); } }
  // roll doors (metal with stencil) and small windows
  [['rolldoor', '#5fb3ac', '#4a9a94'], ['rolldoor2', '#c9c4b8', '#aba599']].forEach(([n, a, b], i) => { const [x, y] = alloc(n, 256, 240); m.fillStyle = a; m.fillRect(x, y, 256, 240); for (let k = 0; k < 240; k += 12) { m.fillStyle = b; m.fillRect(x, y + k, 256, 4); m.fillStyle = 'rgba(255,255,255,0.18)'; m.fillRect(x, y + k + 5, 256, 2); }
    m.fillStyle = 'rgba(110,70,40,0.25)'; for (let k = 0; k < 14; k++) m.fillRect(x + ((k * 73) % 250), y + 150 + ((k * 31) % 60), 3 + (k % 4), 60); m.fillStyle = '#33383a'; m.fillRect(x, y + 230, 256, 10); m.fillRect(x + 118, y + 205, 20, 8); m.globalAlpha = 0.55; T(m, i ? 'NO APARCAR' : 'VADO', x + 128, y + 96, 40, '#fbf8f1'); m.globalAlpha = 1; });
  { const [x, y] = alloc('porthole', 96, 96); m.clearRect(x - 3, y - 3, 102, 102); m.fillStyle = '#35b3aa'; m.beginPath(); m.arc(x + 48, y + 48, 46, 0, TAU); m.fill(); m.fillStyle = '#2f5a6a'; m.beginPath(); m.arc(x + 48, y + 48, 34, 0, TAU); m.fill(); e.fillStyle = '#c89a60'; e.beginPath(); e.arc(x + 48, y + 48, 34, 0, TAU); e.fill(); }
  cut('c_salitre', 'MOTEL SALITRE', '#d9694f', '#ff6fae', 380);
  bb('bb_salinas', (c, w, h) => { const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#ffb68a'); g.addColorStop(0.55, '#ff7f8a'); g.addColorStop(0.56, '#f2a0a8'); g.addColorStop(1, '#3fb0aa'); c.fillStyle = g; c.fillRect(0, 0, w, h); c.fillStyle = '#fff2c8'; c.beginPath(); c.arc(396, 142, 46, Math.PI, TAU); c.fill(); c.fillStyle = 'rgba(255,255,255,0.75)'; for (let k = 0; k < 6; k++) c.fillRect(0, 156 + k * 17, w, 3); T(c, 'LAS SALINAS', 190, 70, 66, '#fff', FONT, 'center', '#b0485a'); T(c, 'Playa · Hoteles · Aeropuerto', 190, 122, 30, '#fff', FONT2); });
  cut('c_airport', 'AEROPUERTO PUNTA GARZA', '#1f8f8a', '#58efe4', 1400, 120, 106);
  { const [x, y] = alloc('tx_hold', 224, 88); m.fillStyle = '#c0202a'; m.fillRect(x, y, 224, 88); T(m, '09-27', x + 112, y + 48, 66, '#fff'); e.fillStyle = '#5a0a10'; e.fillRect(x, y, 224, 88); T(e, '09-27', x + 112, y + 48, 66, '#fff'); }
  cut('c_A', 'A', '#fffaf0', '#58efe4', 110, 110, 104); cut('c_B', 'B', '#fffaf0', '#ff9a6a', 110, 110, 104);
  cut('c_C', 'C', '#fffaf0', '#ffd27a', 110, 110, 104);
  cut('c_aeroclub', 'AEROCLUB GARZA', '#1f8f8a', '#ffd27a', 500);
  cut('c_hgarza', 'HOTEL PUNTA GARZA', '#1f8f8a', '#2de2e6', 760); cut('c_escala', 'HOTEL ESCALA', '#d9694f', '#ff8c5a', 760);
}

// Door leaves of every building (200 px = 2.15-2.4 m high), house numbers and small door signs. Leaves are painted in
// pale tones: the vertex colour of each door tints them. The emissive layer lights the glass at night.
function doorTextures({ m, e, alloc, T, glowText, fitPx, pale }) {
  const H = 200, W = '#f2ede2', SH = '#b8b0a2', DK = '#6f685c', HI = '#ffffff', BR = '#f0c660', BRD = '#8a6420', GL = '#3d5a66';
  const mk = (n, w, fn) => {
    const [x, y] = alloc(n, w, H), b = (X, Y, a, h, c) => { m.fillStyle = c; m.fillRect(x + X, y + Y, a, h); if (c[0] === '#') { e.fillStyle = '#000'; e.fillRect(x + X, y + Y, a, h); } }, l = (X, Y, a, h, c) => { e.fillStyle = c; e.fillRect(x + X, y + Y, a, h); };
    // sunk panel: dark top / left, light bottom / right
    const pan = (X, Y, a, h, c = '#e2dccf') => { b(X, Y, a, h, DK); b(X + 2, Y + 2, a - 2, h - 2, HI); b(X + 2, Y + 2, a - 4, h - 4, c); b(X + 6, Y + 6, a - 12, h - 12, W); b(X + 6, Y + h - 8, a - 12, 2, SH); b(X + a - 8, Y + 6, 2, h - 12, SH); };
    const glass = (X, Y, a, h, em = '#b98a50') => { b(X - 3, Y - 3, a + 6, h + 6, DK); const g = m.createLinearGradient(0, y + Y, 0, y + Y + h); g.addColorStop(0, '#a9cdd6'); g.addColorStop(1, GL); m.fillStyle = g; m.fillRect(x + X, y + Y, a, h); m.save(); m.beginPath(); m.rect(x + X, y + Y, a, h); m.clip(); m.fillStyle = 'rgba(255,255,255,0.35)'; m.beginPath(); m.moveTo(x + X + a * 0.35, y + Y); m.lineTo(x + X + a * 0.7, y + Y); m.lineTo(x + X + a * 0.15, y + Y + h); m.lineTo(x + X - a * 0.2, y + Y + h); m.fill(); m.restore();
      // night: a lit hall seen through the pane, bright ceiling, darker floor, a plant or a lamp in silhouette
      const c = new THREE.Color(em), q = (k) => '#' + c.clone().multiplyScalar(k).getHexString(), G = e.createLinearGradient(0, y + Y, 0, y + Y + h); G.addColorStop(0, q(1)); G.addColorStop(0.3, q(0.62)); G.addColorStop(0.72, q(0.42)); G.addColorStop(0.74, q(0.2)); G.addColorStop(1, q(0.3)); e.fillStyle = G; e.fillRect(x + X, y + Y, a, h);
      if (a > 28 && h > 120) { e.save(); e.beginPath(); e.rect(x + X, y + Y, a, h); e.clip(); e.fillStyle = q(0.12); const px = x + X + a * 0.3, py = y + Y + h * 0.78; e.fillRect(px - 5, py - 4, 10, 14); for (let k = -2; k < 3; k++) { e.beginPath(); e.ellipse(px + k * 5, py - 18 + Math.abs(k) * 4, 3, 15, k * 0.45, 0, TAU); e.fill(); } e.fillStyle = q(1.25); e.beginPath(); e.arc(x + X + a * 0.68, y + Y + 16, 5, 0, TAU); e.fill(); e.restore(); } };
    const knob = (X, Y) => { b(X - 4, Y - 9, 9, 20, BRD); b(X - 3, Y - 8, 6, 17, BR); m.fillStyle = '#fff2c0'; m.beginPath(); m.arc(x + X, y + Y - 1, 5, 0, TAU); m.fill(); m.fillStyle = '#3a2a10'; m.fillRect(x + X - 1, y + Y + 5, 2, 4); };
    b(0, 0, w, H, W); l(0, 0, w, H, '#000');
    for (let k = 0; k < 60; k++) b((k * 37) % w, (k * 71) % H, 1, 14, 'rgba(120,100,70,0.08)');
    fn(b, l, pan, glass, knob, x, y, w);
    b(0, 0, w, 3, 'rgba(0,0,0,0.45)'); b(0, 0, 2, H, 'rgba(0,0,0,0.3)'); b(w - 2, 0, 2, H, 'rgba(0,0,0,0.3)'); b(0, H - 4, w, 4, '#3a342c');
  };
  mk('d_panel', 94, (b, l, pan, glass, knob) => { glass(14, 14, 29, 34); glass(51, 14, 29, 34); pan(11, 60, 33, 56); pan(50, 60, 33, 56); pan(11, 128, 33, 58); pan(50, 128, 33, 58); knob(86, 112); });
  mk('d_louvre', 94, (b, l, pan, glass, knob) => { for (const [Y, h] of [[12, 84], [106, 80]]) { b(12, Y, 70, h, DK); for (let q = 2; q < h - 4; q += 8) { b(14, Y + q, 66, 6, W); b(14, Y + q, 66, 1, HI); b(14, Y + q + 5, 66, 2, SH); } } knob(87, 102); });
  mk('d_plank', 94, (b, l, pan, glass, knob, x, y) => { for (let k = 0; k < 6; k++) { b(k * 16, 0, 2, H, DK); b(k * 16 + 2, 0, 1, H, HI); } for (const Y of [22, 160]) { b(0, Y, 60, 7, '#3a3a3e'); b(0, Y, 60, 2, '#77777e'); }
    for (const [c, r, col] of [[m, 23, BRD], [m, 20, BR], [m, 16, GL], [e, 16, '#c08c4c']]) { c.fillStyle = col; c.beginPath(); c.arc(x + 47, y + 62, r, 0, TAU); c.fill(); } b(46, 46, 2, 32, BR); b(31, 61, 32, 2, BR); knob(85, 114); });
  mk('d_glassw', 94, (b, l, pan, glass, knob) => { glass(14, 14, 66, 92, '#c08a50'); b(14, 14, 20, 92, 'rgba(255,250,240,0.55)'); b(60, 14, 20, 92, 'rgba(255,250,240,0.55)'); b(45, 14, 4, 92, W); b(14, 58, 66, 4, W); pan(11, 122, 72, 62); knob(87, 114); });
  mk('d_steel', 94, (b, l, pan, glass, knob, x, y) => { b(0, 0, 94, H, '#dfe2e2'); b(4, 4, 86, H - 8, '#eceeee'); b(4, 4, 86, 2, HI); glass(30, 20, 34, 44, '#b0a070'); for (let k = 0; k < 5; k++) { b(30, 24 + k * 9, 34, 1, '#22302f'); b(33 + k * 7, 20, 1, 44, '#22302f'); } b(8, 160, 78, 28, '#b9bfbf'); b(8, 160, 78, 2, HI); for (let k = 0; k < 9; k++) b(12 + k * 8.6, 173, 3, 3, '#8a9090'); b(76, 98, 8, 24, '#4a4f52'); b(60, 106, 22, 6, '#2c3032'); b(60, 106, 22, 2, '#8a9296'); b(14, 80, 48, 13, '#ffffff'); T(m, 'PERSONAL', x + 38, y + 87, 11, '#c8323a', FONT2); });
  mk('d_roof', 94, (b, l, pan, glass, knob, x, y) => { b(0, 0, 94, H, '#d9dcdc'); b(4, 4, 86, H - 8, '#e8ebea'); b(4, 4, 86, 2, HI); for (let k = 0; k < 7; k++) { b(24, 24 + k * 6, 46, 3, '#8c9494'); b(24, 27 + k * 6, 46, 1, HI); } b(8, 104, 78, 9, '#c8323a'); b(8, 104, 78, 2, '#ff8a80'); b(8, 100, 6, 17, '#4a4f52'); b(80, 100, 6, 17, '#4a4f52'); b(18, 80, 58, 15, '#1f8a4a'); T(m, 'ESCALERA', x + 47, y + 88, 12, '#ffffff', FONT2); l(18, 80, 58, 15, '#2a8a50'); });
  mk('d_pivot', 126, (b, l, pan, glass) => { for (let k = 0; k < 13; k++) { b(k * 8, 0, 8, H, k % 2 ? '#e9dfcc' : '#f6eedd'); b(k * 8, 0, 1, H, DK); } glass(108, 6, 12, 186, '#d0a060'); b(90, 40, 6, 120, '#5a5a60'); b(91, 40, 2, 120, '#e8e8ee'); });
  mk('d_portal', 126, (b, l, pan, glass) => { b(0, 0, 126, H, '#d8d2c4'); for (const X of [6, 66]) { glass(X + 4, 12, 46, 172, '#c49458'); for (let k = 1; k < 4; k++) b(X + 4 + k * 11.5 - 1, 12, 2, 172, W); for (const Y of [50, 100, 146]) b(X + 4, Y, 46, 3, W); for (let k = 0; k < 4; k++) { m.strokeStyle = W; m.lineWidth = 2; } } b(61, 0, 4, H, DK); b(55, 84, 4, 42, BR); b(67, 84, 4, 42, BR); });
  mk('d_gold', 126, (b, l, pan, glass, knob, x, y) => { b(0, 0, 126, H, '#e8c878'); for (const X of [5, 66]) { glass(X + 5, 12, 45, 172, '#d8a45c'); for (const c of [m, e]) { c.strokeStyle = c === m ? '#fff0b8' : '#fff0c0'; c.lineWidth = 2; for (let k = 0; k < 3; k++) { c.beginPath(); c.arc(x + X + 27, y + 92, 10 + k * 6, Math.PI, TAU); c.stroke(); } } b(X + 5, 92, 45, 3, '#fff0b8'); } b(61, 0, 4, H, BRD); b(54, 70, 5, 62, '#fff2c0'); b(67, 70, 5, 62, '#fff2c0'); });
  mk('d_auto', 200, (b, l, pan, glass) => { b(0, 0, 200, H, '#c9d0d2'); glass(6, 6, 91, 186, '#a89878'); glass(103, 6, 91, 186, '#a89878'); b(98, 0, 4, H, '#59636a'); for (const X of [6, 103]) for (let k = 0; k < 6; k++) b(X + 5 + k * 15, 92, 9, 9, 'rgba(255,255,255,0.85)'); b(6, 180, 91, 12, '#aeb6ba'); b(103, 180, 91, 12, '#aeb6ba'); b(88, 70, 4, 60, '#eef2f4'); b(108, 70, 4, 60, '#eef2f4'); });
  mk('d_motel', 94, (b, l, pan, glass, knob) => { pan(12, 74, 70, 50); pan(12, 134, 70, 50); glass(28, 14, 38, 26, '#c08a50'); knob(86, 112); });
  mk('d_armour', 94, (b, l, pan, glass, knob, x, y) => { b(0, 0, 94, H, '#8f8a86'); b(5, 5, 84, H - 10, '#a8a29c'); for (const Y of [14, 70, 126, 182]) { b(5, Y, 84, 8, '#77716c'); b(5, Y, 84, 2, '#d0cac4'); for (let k = 0; k < 7; k++) { m.fillStyle = '#e0dad2'; m.beginPath(); m.arc(x + 12 + k * 11.7, y + Y + 4, 2.4, 0, TAU); m.fill(); } } b(28, 38, 38, 14, '#1c1c1e'); b(30, 40, 34, 10, '#4a5a60'); l(30, 40, 34, 10, '#d0503a'); b(74, 92, 9, 28, '#2a2a2c'); b(56, 102, 24, 7, '#d8d2ca'); });
  mk('d_cine', 160, (b, l, pan, glass, knob, x, y) => { b(0, 0, 160, H, '#d8505c'); for (const X of [4, 82]) { b(X, 4, 74, H - 8, '#c63a48'); for (let r = 0; r < 9; r++) for (let k = 0; k < 4; k++) { m.fillStyle = '#ffd97a'; m.beginPath(); m.arc(x + X + 10 + k * 18 + (r % 2) * 5, y + 100 + r * 10, 1.8, 0, TAU); m.fill(); } for (const [c, q, col] of [[m, 23, '#ffe09a'], [m, 18, '#3a2a30'], [e, 18, '#d08a48']]) { c.fillStyle = col; c.beginPath(); c.arc(x + X + 37, y + 56, q, 0, TAU); c.fill(); } } b(78, 0, 4, H, '#5a1018'); b(68, 86, 6, 50, '#ffe09a'); b(86, 86, 6, 50, '#ffe09a'); });
  mk('d_club', 180, (b, l, pan, glass, knob, x, y) => { b(0, 0, 180, H, '#3a2c58'); for (const X of [4, 92]) { b(X, 4, 84, H - 8, '#4a386e'); b(X, 4, 84, 2, '#8a70c0'); b(X + 6, 150, 72, 38, '#c0a0e8'); b(X + 8, 152, 68, 34, '#6a4f9a'); }
    for (const c of [m, e]) { c.strokeStyle = '#ff5aa8'; c.lineWidth = 5; c.beginPath(); c.arc(x + 90, y + 74, 40, Math.PI, TAU); c.closePath(); c.stroke(); c.strokeStyle = '#2de2e6'; c.lineWidth = 3.5; for (let k = 0; k < 8; k++) { const q = x + 55 + k * 10; c.beginPath(); c.moveTo(q, y + 78); c.bezierCurveTo(q - 8, y + 98, q + 9, y + 112, q - 2, y + 138); c.stroke(); } } b(88, 0, 4, H, '#150e24'); b(76, 92, 6, 48, '#e8d8ff'); b(98, 92, 6, 48, '#e8d8ff'); });
  // ---- second row: house numbers (white on blue enamel) and small signs
  for (let k = 0; k < 10; k++) { const [x, y] = alloc('dn_' + k, 22, 32); m.fillStyle = '#17539a'; m.fillRect(x - 2, y - 2, 26, 36); T(m, String(k), x + 11, y + 17, 30, '#ffffff'); T(e, String(k), x + 11, y + 17, 30, '#5a6a80'); }
  const small = (n, w, text, bg, fg, glow, font = FONT) => { const [x, y] = alloc(n, w, 32); m.fillStyle = bg; m.fillRect(x, y, w, 32); T(m, text, x + w / 2, y + 17, fitPx(m, text, w - 12, 25, font), fg, font); if (glow) glowText(e, text, x + w / 2, y + 17, glow, fitPx(m, text, w - 12, 25, font), font, pale(glow, 0.6), 5); };
  small('dx_entrada', 150, 'ENTRADA', '#24303a', '#ffffff', '#ffd9a0'); small('dx_hotel', 150, 'RECEPCIÓN', '#5a1a24', '#ffe09a', '#ffd070'); small('dx_urgencias', 190, 'URGENCIAS', '#c8323a', '#ffffff', '#ff8a7a');
  small('dx_oficina', 130, 'OFICINA', '#1c1c1c', '#ffb04a', '#ffb04a'); small('dx_banco', 330, 'BANCO PALMERA', '#0b3d5c', '#ffd166', '#ffd166');
  { const w = 440, [x, y] = alloc('c_valcarcel', w, 32); m.clearRect(x - 3, y - 3, w + 6, 38); const p = fitPx(m, 'TORRE ALDANA', w - 8, 30); T(m, 'TORRE ALDANA', x + w / 2, y + 18, p, '#ffe6b0'); glowText(e, 'TORRE ALDANA', x + w / 2, y + 18, '#ffc860', p, FONT, '#fff0c8', 3); }
}

// Shop-front atlas for every ground-floor shop (facade tile 10): 8 x 6 cells of 256 x 256 px, one cell = one 4 m wide
// shop, 4.5 m tall. Rows 0-1: day shops (open ~8:00-21:00), row 2: roll-down shutters with graffiti (closed shops and
// empty premises), row 3: bars / late-night venues / 24 h stores, row 4: special fronts (lobby, minimarket, gun shop,
// kiosks, cinema) + 2 more day shops. The atlas shader (patchAtlasMaterial) picks a cell per shop from a per-face seed
// stored in aTile and the hour (see shopInfo) — same draw calls as before. Emissive = interior light + sign band.
// Cell layout (px from the top): 0-8 cornice, 8-54 sign band, 54-62 lintel, 62-226 glass, 226-246 riser, 246-256 plinth.
const SHOP_SIGN_V = 1 - 54 / 256; // v (from the bottom of the cell) where the sign band starts
const SHOP_DAY = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 38, 39]; // day-shop cells
const SHOP_PROP_CELLS = new Set([0, 2, 8, 10]); // day shops with day-only street props: fixed 8:00-21:00 hours
const SHOP_24H = new Set([25, 29]);
const SHOP_FORCE = 4000; // aTile seed >= SHOP_FORCE: always-open forced cell (seed - SHOP_FORCE)
// A-frame boards (sign atlas 'af_*') and matching upper-floor neon signs per shop cell
const SHOP_AFRAME = { 1: 'af_pan', 2: 'af_cafe', 10: 'af_helado', 13: 'af_menu', 24: 'af_bar', 27: 'af_pizza', 28: 'af_pollo', 30: 'af_taco', 26: 'af_coctel' };
const SHOP_NEON = { 2: 'n_cafe', 3: 'n_farmacia', 7: 'n_salon', 10: 'n_helados', 13: 'n_mango', 24: 'n_cerveza', 25: 'n_bodega', 26: 'n_cocteles', 27: 'n_pizza', 29: 'n_farmacia', 30: 'n_tacos', 38: 'n_lavanderia' };
// integer hash shared with the shader (uint maths): seed = face seed, i = shop index along the face (floor(u * 4))
function shopHash(seed, i) {
  let h = (Math.imul(seed, 747796405) + Math.imul(i, 2891336453 | 0) + 12345) >>> 0;
  h ^= h >>> 16; h = Math.imul(h, 2246822519 | 0) >>> 0; h ^= h >>> 13; h = Math.imul(h, 3266489917 | 0) >>> 0; h ^= h >>> 16;
  return h >>> 0;
}
// what a shop is (mirrors the GLSL in patchAtlasMaterial): cell, category, opening hours
function shopInfo(seed, i) {
  if (seed >= SHOP_FORCE) return { cell: seed - SHOP_FORCE, cat: 'force', open: [0, 24], shutter: 16 };
  const h = shopHash(seed, i), c = (h & 1023) / 1024, j = ((h >>> 20) & 255) / 255, shutter = 16 + ((h >>> 14) & 7);
  if (c < 0.15) return { cell: shutter, cat: 'empty', open: null, shutter };
  if (c < 0.42) {
    const cell = 24 + ((h >>> 10) & 7);
    return { cell, cat: 'night', open: SHOP_24H.has(cell) ? [0, 24] : [11 + j * 2, 2.5 + j * 2], shutter };
  }
  let cell = SHOP_DAY[((h >>> 10) >>> 0) % 18]; if (SHOP_ALT[cell] && (h >>> 18) & 1) cell = SHOP_ALT[cell];
  const fixed = SHOP_PROP_CELLS.has(cell);
  return { cell, cat: 'day', open: fixed ? [8, 21] : [7.5 + j * 1.5, 20.5 + ((j * 7.31) % 1) * 1.5], shutter };
}

const SHOP_CELLS = [
  // ---- row 0: day shops
  { name: 'FRUTERÍA LA HUERTA', band: '#2e8b57', ink: '#fff6d8', int: 'fruit', wall: '#f3ead2', door: 'l', hours: '8:00 - 21:00' },
  { name: 'PANADERÍA EL TRIGAL', band: '#8a5a2b', ink: '#ffe9b8', int: 'bread', wall: '#f6dfb8', door: 'r', hours: '7:30 - 20:30' },
  { name: 'CAFÉ BRISA', band: '#1f6f78', ink: '#ffffff', int: 'cafe', wall: '#e9d6bc', door: 'l', hours: '8:00 - 21:00', tag: 'café · zumos · tostadas' },
  { name: 'FARMACIA', band: '#178a4a', ink: '#ffffff', int: 'pharmacy', wall: '#f2f6f4', door: 'r', hours: '9:00 - 21:00', cross: true },
  { name: 'MODA CORAL', band: '#ff6f7d', ink: '#ffffff', int: 'fashion', wall: '#fbeee8', door: 'l', hours: '10:00 - 21:00' },
  { name: 'ZAPATOS PASITO', band: '#3b3f8f', ink: '#ffd66b', int: 'shoes', wall: '#efe8f4', door: 'r', hours: '10:00 - 21:00' },
  { name: 'ELECTRO OLA', band: '#0d4f9e', ink: '#7ff3ff', int: 'electro', wall: '#dfe6ee', door: 'l', hours: '10:00 - 21:00' },
  { name: 'PELUQUERÍA ROSI', band: '#c2408f', ink: '#ffffff', int: 'salon', wall: '#fbe4ef', door: 'r', hours: '9:30 - 20:00' },
  // ---- row 1: day shops
  { name: 'FLORISTERÍA JAZMÍN', band: '#6a3f8f', ink: '#ffe0f4', int: 'flowers', wall: '#eef4e4', door: 'l', hours: '8:00 - 21:00' },
  { name: 'LIBROS LA GAVIOTA', band: '#5a3b2a', ink: '#f6e2b8', int: 'books', wall: '#efe2cc', door: 'r', hours: '10:00 - 20:30' },
  { name: 'HELADERÍA COCO', band: '#ff9ec4', ink: '#5a2340', int: 'icecream', wall: '#fff4f8', door: 'l', hours: '8:00 - 21:00', tag: 'mango · coco · maracuyá' },
  { name: 'BANCO PALMERA', band: '#0b3d5c', ink: '#ffd166', int: 'bank', wall: '#e8eef2', door: 'r', hours: '8:30 - 14:30', tag: 'cajero 24 h' },
  { name: 'SURF OLA ALTA', band: '#00a6a6', ink: '#fff36b', int: 'surf', wall: '#e6f6f4', door: 'l', hours: '10:00 - 20:00' },
  { name: 'KIOSCO MANGO', band: '#ff8a1f', ink: '#ffffff', int: 'kiosk', wall: '#fff0dc', door: 'r', hours: '7:00 - 21:00', tag: 'prensa · Mango Cola' },
  { name: 'SEGUROS TORTUGA', band: '#2f6b3a', ink: '#e8ffd8', int: 'office', wall: '#eef0ea', door: 'l', hours: '9:00 - 18:00' },
  { name: 'ÓPTICA LINCE', band: '#22252b', ink: '#9fe7ff', int: 'optics', wall: '#f4f6f8', door: 'r', hours: '10:00 - 20:30' },
  // ---- row 2: roll-down shutters (graffiti); the band shows only on empty premises
  { kind: 'shutter', metal: '#8d9399', band: '#c9c2b5', ink: '#b03a2e', name: 'SE ALQUILA', tags: ['OLA', '#ff3d8b', '#2de2e6'] },
  { kind: 'shutter', metal: '#6f8f7a', band: '#b9b3a8', ink: '#555', name: '', tags: ['KRAK', '#ffd23f', '#e84a5f'] },
  { kind: 'shutter', metal: '#7d8ea8', band: '#d8d0c0', ink: '#1d5fa8', name: 'SE TRASPASA', tags: ['ZUMO', '#57ff8a', '#7a4dff'] },
  { kind: 'shutter', metal: '#a8735f', band: '#bfb6a6', ink: '#666', name: '', tags: ['RUIDO', '#ffffff', '#ff5f3a'] },
  { kind: 'shutter', metal: '#9a9a8a', band: '#cfc8bb', ink: '#b03a2e', name: 'SE VENDE', tags: ['MAREA', '#2de2e6', '#1a1a2e'] },
  { kind: 'shutter', metal: '#5f6b78', band: '#a9a397', ink: '#444', name: '', tags: ['NEÓN', '#ff3d8b', '#ffd23f'] },
  { kind: 'shutter', metal: '#b0a48a', band: '#d6cdbd', ink: '#2e6b4e', name: 'SE ALQUILA', tags: ['BRISA', '#4d7cff', '#ffffff'] },
  { kind: 'shutter', metal: '#7a6f8f', band: '#c4bcb0', ink: '#555', name: '', tags: ['SOL', '#ffb347', '#20a9a3'] },
  // ---- row 3: bars, late-night venues, 24 h stores (stay open at night)
  { name: 'BAR EL ANCLA', band: '#3a1d12', ink: '#ffb347', int: 'bar', wall: '#4a2a1a', door: 'r', hours: '11:00 - 3:00', tag: 'Cerveza Faro bien fría', night: true },
  { name: 'BODEGA 24H', band: '#c0392b', ink: '#ffffff', int: 'bodega', wall: '#f4f6f6', door: 'l', hours: 'ABIERTO 24 H', night: true },
  { name: 'CÓCTELES MEDUSA', band: '#2a0f3a', ink: '#ff6ad5', int: 'cocktail', wall: '#3a1a4a', door: 'r', hours: '18:00 - 4:00', night: true },
  { name: 'PIZZERÍA VOLCÁN', band: '#b8321f', ink: '#ffe9a8', int: 'pizza', wall: '#f1d6b0', door: 'l', hours: '12:00 - 2:00', tag: 'horno de leña', night: true },
  { name: 'POLLO SIN FRENOS', band: '#ffcf1f', ink: '#c0161b', int: 'chicken', wall: '#fff1cc', door: 'r', hours: '11:00 - 2:00', tag: '¡antes que el hambre!', night: true },
  { name: 'FARMACIA 24H', band: '#0f7a3e', ink: '#ffffff', int: 'pharmacy', wall: '#eef8f2', door: 'l', hours: 'DE GUARDIA 24 H', cross: true, night: true },
  { name: 'TAQUERÍA LA CEIBA', band: '#1f8a70', ink: '#ffe066', int: 'tacos', wall: '#ffe2c2', door: 'r', hours: '12:00 - 3:00', night: true },
  { name: 'RECREATIVOS NEÓN', band: '#14082a', ink: '#2de2e6', int: 'arcade', wall: '#1c1030', door: 'l', hours: '11:00 - 3:00', night: true },
  // ---- row 4: special fronts (forced cells) + two more day shops
  { name: '', band: '#d9d4cc', ink: '#333', int: 'lobby', wall: '#e9edf0', door: 'n', hours: '' },
  { name: 'MINIMARKET 24H', band: '#e63946', ink: '#ffffff', int: 'bodega', wall: '#f4f6f6', door: 'n', hours: 'ABIERTO 24 H', night: true },
  { name: 'ARMAS · CAZA · TIRO', band: '#3b2a22', ink: '#e8c07a', int: 'guns', wall: '#5a4a3e', door: 'n', hours: 'ABIERTO 24 H' },
  { name: 'PRENSA · REFRESCOS', band: '#1d5fa8', ink: '#ffffff', int: 'kiosk', wall: '#fff0dc', door: 'n', hours: '' },
  { name: 'HELADOS', band: '#2de2e6', ink: '#14304a', int: 'icecream', wall: '#fff4f8', door: 'n', hours: '' },
  { name: 'TAQUILLA', band: '#7a0f1c', ink: '#ffd166', int: 'cinema', wall: '#3a0d14', door: 'n', hours: 'sesiones 17 · 19:30 · 22', night: true },
  { name: 'LAVANDERÍA BURBUJAS', band: '#4db8ff', ink: '#ffffff', int: 'laundry', wall: '#eaf6ff', door: 'l', hours: '8:00 - 22:00' },
  { name: 'FERRETERÍA EL TORNILLO', band: '#d35400', ink: '#ffffff', int: 'hardware', wall: '#eee6da', door: 'r', hours: '8:30 - 20:00' },
  // ---- row 5: half of the shops of cells 14, 9 and 15 (see SHOP_ALT), then the ground floors of the public buildings
  { name: 'TATUAJES TINTA BRAVA', band: '#1b1b22', ink: '#ff5a5f', int: 'tattoo', wall: '#3a2f3c', door: 'l', hours: '9:00 - 21:00', tag: 'sin faltas de ortografía' },
  { name: 'DISCOS BOLERO', band: '#6a2f8a', ink: '#ffd66b', int: 'music', wall: '#e8d8c0', door: 'r', hours: '10:00 - 20:30', tag: 'vinilos · guitarras' },
  { name: 'LOTERÍAS LA SUERTE', band: '#c0161b', ink: '#ffe28a', int: 'bank', wall: '#f4efe2', door: 'r', hours: '9:00 - 20:30', tag: 'aquí casi tocó' },
  { name: '', band: '#dfeeea', ink: '#333', int: 'f_hospital', wall: '#e4f1ec', door: 'n', hours: '' },
  { name: '', band: '#1c2b4d', ink: '#333', int: 'f_police', wall: '#dbe2e8', door: 'n', hours: '' },
  { name: '', band: '#e8dcc6', ink: '#333', int: 'f_hotel', wall: '#f0dcc0', door: 'n', hours: '' },
  { name: '', band: '#e9f1f3', ink: '#333', int: 'f_airport', wall: '#e8f0f4', door: 'n', hours: '' },
  { name: '', band: '#dcd8d0', ink: '#333', int: 'f_lounge', wall: '#e6e3da', door: 'n', hours: '' },
];
const SHOP_ALT = { 14: 40, 9: 41, 15: 42 }; // bit 18 of the shop hash turns these cells into the second kind (also in the shader)
// room kind, name and theme of each shop cell (interiors.js builds the room from them)
const SHOP_ROOM = {
  0: ['shop_food', 'Frutería La Huerta', 'fruteria'], 1: ['shop_food', 'Panadería El Trigal', 'panaderia'], 2: ['shop_cafe', 'Café Brisa', 'cafe'], 3: ['shop_pharmacy', 'Farmacia', 'pharmacy'],
  4: ['shop_clothes', 'Moda Coral', 'fashion'], 5: ['shop_clothes', 'Zapatos Pasito', 'shoes'], 6: ['shop_electronics', 'Electro Ola', 'electro'], 7: ['shop_salon', 'Peluquería Rosi', 'salon'],
  8: ['shop_flowers', 'Floristería Jazmín', 'flowers'], 9: ['shop_books', 'Libros La Gaviota', 'books'], 10: ['shop_food', 'Heladería Coco', 'helados'], 11: ['shop_bank', 'Oficina del Banco Palmera', 'miniBank'],
  12: ['shop_clothes', 'Surf Ola Alta', 'surf'], 13: ['shop_food', 'Kiosco Mango', 'kiosk'], 14: ['shop_office', 'Seguros Tortuga', 'insure'], 15: ['shop_optics', 'Óptica Lince', 'optics'],
  24: ['shop_bar', 'Bar El Ancla', 'bar'], 25: ['shop_food', 'Bodega 24H', 'market'], 26: ['shop_bar', 'Cócteles Medusa', 'cocktail'], 27: ['shop_food', 'Pizzería Volcán', 'pizza'],
  28: ['shop_food', 'Pollo Sin Frenos', 'pollo'], 29: ['shop_pharmacy', 'Farmacia 24H', 'pharmacy'], 30: ['shop_food', 'Taquería La Ceiba', 'tacos'], 31: ['shop_arcade', 'Recreativos Neón', 'arcade'],
  33: ['shop_food', 'Minimarket 24H', 'market'], 35: ['shop_food', 'Prensa y refrescos', 'kiosk'], 36: ['shop_food', 'Helados del Muelle', 'helados'], 38: ['shop_laundry', 'Lavandería Burbujas', 'laundry'],
  39: ['shop_hardware', 'Ferretería El Tornillo', 'hardware'], 40: ['shop_tattoo', 'Tatuajes Tinta Brava', 'tattoo'], 41: ['shop_music', 'Discos Bolero', 'music'], 42: ['shop_lottery', 'Loterías La Suerte', 'lottery'],
};
const SHOP_CELL_FORCE = { lobby: 32, minimarket: 33, guns: 34, kiosk: 35, icecream: 36, cinema: 37, hospital: 43, police: 44, hotel: 45, airport: 46 }; // 43-46: some bays show cell 47 instead, some are mirrored (shader)

function makeShopAtlas() {
  const C = 256, W = 2048, H = 1536;
  const mc = mkCanvas(W, H), ec = mkCanvas(W / 2, H / 2);
  const m = mc.getContext('2d'), e = ec.getContext('2d');
  e.scale(0.5, 0.5); e.fillStyle = '#000'; e.fillRect(0, 0, W, H);
  SHOP_CELLS.forEach((d, i) => {
    const ox = (i % 8) * C, oy = Math.floor(i / 8) * C;
    for (const c of [m, e]) { c.save(); c.beginPath(); c.rect(ox, oy, C, C); c.clip(); c.translate(ox, oy); }
    try { drawShopCell(m, e, mc, ox, oy, d, makeRng(500 + i)); } catch (err) { console.warn('[world] shop cell', i, err); }
    m.restore(); e.restore();
  });
  return { map: toTex(mc, true, true, 4), emi: toTex(ec, true, true, 2) };
}

function drawShopCell(m, e, mc, ox, oy, d, rng) {
  const X0 = 8, X1 = 248, GY0 = 62, GY1 = 226;
  const fitText = (ctx, text, x, y, maxW, px, font, col, align = 'center') => {
    ctx.font = font(px); const w = ctx.measureText(text).width; if (w > maxW) ctx.font = font(Math.max(8, Math.floor(px * maxW / w)));
    ctx.fillStyle = col; ctx.textAlign = align; ctx.textBaseline = 'middle'; ctx.fillText(text, x, y);
  };
  const box = (x, y, w, h, c) => { m.fillStyle = c; m.fillRect(x, y, w, h); };
  // stone frame
  box(0, 0, 256, 256, '#d9d4cc');
  noise(m, 0, 0, 256, 256, 260, ['#cfc9bf', '#e3ded6', '#d2ccc2'], rng);
  box(0, 6, 256, 2, 'rgba(0,0,0,0.18)');
  // sign band
  const band = () => {
    box(X0, 8, X1 - X0, 46, d.band);
    box(X0, 8, X1 - X0, 3, 'rgba(255,255,255,0.18)'); box(X0, 51, X1 - X0, 3, 'rgba(0,0,0,0.25)');
    if (d.name) {
      if (d.cross) {
        m.fillStyle = '#57ff8a'; m.fillRect(X0 + 10, 21, 20, 6); m.fillRect(X0 + 17, 14, 6, 20);
        fitText(m, d.name, 138, d.tag ? 26 : 31, 186, 30, FONT, d.ink);
      } else fitText(m, d.name, 128, d.tag ? 26 : 31, 224, 30, FONT, d.ink);
      if (d.tag) fitText(m, d.tag, 128, 44, 210, 12, FONT2, d.ink);
    }
  };
  if (d.kind === 'shutter') { drawShutter(m, d, rng, band, box, fitText); return; }
  band();
  // ---- interior (lit room): back wall, ceiling lights, floor
  const wall = new THREE.Color(d.wall);
  const g = m.createLinearGradient(0, GY0, 0, GY1);
  g.addColorStop(0, '#' + wall.clone().lerp(new THREE.Color('#ffffff'), 0.35).getHexString()); g.addColorStop(0.75, d.wall);
  g.addColorStop(1, '#' + wall.clone().multiplyScalar(0.72).getHexString());
  m.fillStyle = g; m.fillRect(X0, GY0, X1 - X0, 246 - GY0);
  const dark = wall.getHSL({}).l < 0.35;
  box(X0, 206, X1 - X0, 40, dark ? '#2a1c16' : '#c9b9a2');
  box(X0, 206, X1 - X0, 2, 'rgba(0,0,0,0.25)');
  for (let k = 0; k < 3; k++) { box(X0 + 30 + k * 78, GY0 + 2, 34, 4, dark ? '#ffcf8a' : '#fffbe8'); }
  drawInterior(m, d, rng, box, fitText);
  // ---- emissive: the lit interior + sign band (warm light), then cut out the frame
  e.drawImage(mc, ox + X0, oy + 8, X1 - X0, 46, X0, 8, X1 - X0, 46);
  e.drawImage(mc, ox + X0, oy + GY0, X1 - X0, 246 - GY0, X0, GY0, X1 - X0, 246 - GY0);
  e.save(); e.globalCompositeOperation = 'multiply';
  e.fillStyle = d.night ? '#e8c8ff' : '#ffe2b8'; e.fillRect(X0, GY0, X1 - X0, 246 - GY0);
  e.fillStyle = 'rgba(70,60,50,1)'; e.fillRect(X0, 206, X1 - X0, 40);
  e.restore();
  // ---- door: closed glazed leaf in the colour of the shop (2.15 m) under a transom light. 'n' = shop window only: the
  // door of that building is real geometry (_genDoors). Leaves are 58 px wide at 14 px ('l') or 184 px ('r')
  const none = d.door === 'n', dw = none ? -6 : 58, dx = none ? -30 : d.door === 'l' ? X0 + 6 : d.door === 'r' ? X1 - 6 - dw : 128 - dw / 2, D0 = 124;
  const frame = d.night ? '#2a2a30' : '#5c6268', lum = new THREE.Color(d.band).getHSL({}).l;
  const leaf = '#' + new THREE.Color(d.band).lerp(new THREE.Color(lum < 0.2 ? '#7a6a5a' : '#ffffff'), lum < 0.2 ? 0.35 : 0.06).getHexString(), dark2 = '#' + new THREE.Color(leaf).multiplyScalar(0.55).getHexString(), lite = '#' + new THREE.Color(leaf).lerp(new THREE.Color('#ffffff'), 0.4).getHexString();
  if (!none) {
    const E = (x, y, w, h, c) => { e.fillStyle = c; e.fillRect(x, y, w, h); }, solid = (x, y, w, h, c) => { box(x, y, w, h, c); E(x, y, w, h, '#000'); };
    solid(dx - 4, 66, dw + 8, 180, '#ece6da'); // surround, then the transom
    box(dx, 72, dw, 44, '#bcd3d6'); m.fillStyle = 'rgba(255,255,255,0.35)'; m.beginPath(); m.moveTo(dx + 8, 72); m.lineTo(dx + 26, 72); m.lineTo(dx + 8, 116); m.lineTo(dx, 116); m.lineTo(dx, 90); m.fill(); E(dx, 72, dw, 44, '#8a6a42');
    fitText(m, 'ENTRADA', dx + dw / 2, 95, dw - 8, 13, FONT2, '#2a2a2a');
    solid(dx - 4, 117, dw + 8, 6, dark2);
    solid(dx, D0, dw, 122, leaf); box(dx, D0, dw, 2, lite); box(dx, D0, 2, 122, lite); box(dx + dw - 2, D0, 2, 122, dark2);
    const gx = dx + 10, gw = dw - 20, gy = D0 + 10, gh = 72;
    box(gx - 2, gy - 2, gw + 4, gh + 4, dark2); m.fillStyle = dark ? '#6a4a3a' : '#dfe6e2'; m.fillRect(gx, gy, gw, gh); m.fillStyle = 'rgba(30,60,72,0.45)'; m.fillRect(gx, gy, gw, gh);
    m.fillStyle = 'rgba(255,255,255,0.28)'; m.beginPath(); m.moveTo(gx + 14, gy); m.lineTo(gx + 26, gy); m.lineTo(gx + 6, gy + gh); m.lineTo(gx, gy + gh); m.lineTo(gx, gy + 44); m.fill();
    E(gx, gy, gw, gh, d.night ? '#8a5a78' : '#a8804e');
    box(dx + 10, D0 + 92, dw - 20, 20, dark2); box(dx + 11, D0 + 93, dw - 22, 18, lite); box(dx + 12, D0 + 94, dw - 23, 17, leaf); // kick panel
    const hx = d.door === 'r' ? dx + 3 : dx + dw - 7; box(hx, D0 + 38, 4, 40, '#ffe09a'); box(hx + 3, D0 + 38, 1, 40, '#8a6420'); // brass pull
    box(gx + 3, gy + 20, gw - 6, 13, '#ffffff'); fitText(m, 'ABIERTO', gx + gw / 2, gy + 27, gw - 9, 10, FONT2, '#d6202a'); E(gx + 3, gy + 20, gw - 6, 13, '#ff6a5a');
  }
  // window riser below the glass (not under the door)
  const wins = none ? [[X0, X1]] : d.door === 'l' ? [[dx + dw + 5, X1]] : [[X0, dx - 5]];
  for (const [a, b] of wins) {
    box(a, GY1, b - a, 20, '#bdb5a8'); box(a, GY1, b - a, 3, '#e9e4dc');
    e.fillStyle = '#000'; e.fillRect(a, GY1, b - a, 20);
    // glass sheen + reflections (diffuse only)
    m.fillStyle = 'rgba(190,225,240,0.10)'; m.fillRect(a, GY0, b - a, GY1 - GY0);
    m.fillStyle = 'rgba(255,255,255,0.16)';
    for (let k = 0; k < 2; k++) { const sx = a + 10 + rng() * (b - a - 40); m.beginPath(); m.moveTo(sx, GY0); m.lineTo(sx + 22, GY0); m.lineTo(sx - 18, GY1); m.lineTo(sx - 40, GY1); m.fill(); }
    // mullions
    box(a, GY0, b - a, 3, frame); box(a, GY1 - 3, b - a, 3, frame);
    if (b - a > 120) box((a + b) / 2 - 1.5, GY0, 3, GY1 - GY0, frame);
  }
  box(0, 246, 256, 10, '#8a8478'); box(0, 54, 256, 8, '#cfc8bd'); box(0, 60, 256, 2, 'rgba(0,0,0,0.2)');
  box(0, 0, X0, 256, '#d2ccc2'); box(X1, 0, 256 - X1, 256, '#d2ccc2');
  e.fillStyle = '#000'; e.fillRect(0, 246, 256, 10); e.fillRect(0, 54, 256, 8); e.fillRect(0, 0, X0, 256); e.fillRect(X1, 0, 256 - X1, 256);
  // glass decals: opening hours + "ABIERTO" plate next to the door
  if (d.hours) {
    const hx = d.door === 'l' ? dx + dw + 34 : d.door === 'r' ? dx - 34 : 206;
    m.fillStyle = 'rgba(255,255,255,0.85)'; m.fillRect(hx - 26, 150, 52, 22);
    fitText(m, 'HORARIO', hx, 156, 48, 8, FONT2, '#333'); fitText(m, d.hours, hx, 166, 48, 8, FONT2, '#111');
    e.fillStyle = '#5a5a5a'; e.fillRect(hx - 26, 150, 52, 22);
  }
}

function drawShutter(m, d, rng, band, box, fitText) {
  // empty premises keep a faded band ("SE ALQUILA"...); closed shops show their own band (shader)
  box(8, 8, 240, 46, d.band); noise(m, 8, 8, 240, 46, 160, ['rgba(0,0,0,0.08)', 'rgba(255,255,255,0.1)'], rng);
  if (d.name) { m.save(); m.translate(128, 31); m.rotate(-0.03); fitText(m, d.name, 0, 0, 200, 26, FONT, d.ink); m.restore(); }
  else { m.fillStyle = 'rgba(0,0,0,0.12)'; for (let k = 0; k < 5; k++) m.fillRect(20 + k * 44, 20, 30, 22); }
  box(0, 54, 256, 8, '#cfc8bd');
  // shutter housing + slats
  box(6, 60, 244, 10, '#5d6066');
  const metal = new THREE.Color(d.metal);
  for (let y = 70; y < 246; y += 6) {
    const k = 0.9 + 0.1 * Math.sin(y * 0.7);
    m.fillStyle = '#' + metal.clone().multiplyScalar(k).getHexString(); m.fillRect(8, y, 240, 6);
    m.fillStyle = 'rgba(0,0,0,0.22)'; m.fillRect(8, y + 4, 240, 2);
    m.fillStyle = 'rgba(255,255,255,0.18)'; m.fillRect(8, y, 240, 1);
  }
  noise(m, 8, 70, 240, 176, 500, ['rgba(80,50,30,0.25)', 'rgba(0,0,0,0.12)', 'rgba(255,255,255,0.12)'], rng);
  box(8, 238, 240, 8, '#4d5056'); box(118, 232, 20, 12, '#2b2d31');
  // graffiti: bubble tag with outline + drips + small throw-ups
  const [word, fill, line] = d.tags;
  m.save(); m.translate(128, 150); m.rotate((rng() - 0.5) * 0.2);
  m.font = FONT(64); m.textAlign = 'center'; m.textBaseline = 'middle';
  const w = m.measureText(word).width, s = Math.min(1, 200 / w); m.scale(s, s * 1.1);
  m.lineJoin = 'round'; m.lineWidth = 14; m.strokeStyle = '#111'; m.strokeText(word, 4, 5);
  m.lineWidth = 9; m.strokeStyle = line; m.strokeText(word, 0, 0);
  m.fillStyle = fill; m.fillText(word, 0, 0);
  m.fillStyle = 'rgba(255,255,255,0.55)'; m.fillRect(-w / 2, -6, w, 4);
  m.restore();
  m.fillStyle = fill;
  for (let k = 0; k < 7; k++) { const x = 40 + rng() * 176, y = 168 + rng() * 14; m.fillRect(x, y, 3, 8 + rng() * 26); }
  m.strokeStyle = line; m.lineWidth = 3;
  for (let k = 0; k < 2; k++) { const x = 30 + rng() * 190, y = 90 + rng() * 30; m.beginPath(); m.moveTo(x, y); for (let q = 0; q < 5; q++) m.lineTo(x + q * 8 + rng() * 6, y + (q % 2 ? 10 : -4)); m.stroke(); }
  // stuck-on poster
  if (rng() < 0.7) { const px = 26 + rng() * 150; m.fillStyle = '#f4efe2'; m.fillRect(px, 196, 46, 34); m.fillStyle = '#e84a5f'; m.fillRect(px + 4, 200, 38, 10); m.fillStyle = '#333'; for (let q = 0; q < 3; q++) m.fillRect(px + 5, 214 + q * 5, 30 - q * 6, 2); }
  box(0, 0, 8, 256, '#d2ccc2'); box(248, 0, 8, 256, '#d2ccc2'); box(0, 246, 256, 10, '#8a8478');
}

function drawInterior(m, d, rng, box, fitText) {
  const X0 = 8, X1 = 248, FY = 206; // floor line
  const pick = (a) => a[(rng() * a.length) | 0];
  const shelves = (x0, x1, ys, cols, itemW = [6, 12], hMin = 8) => {
    for (const y of ys) {
      box(x0, y, x1 - x0, 4, '#6b5a48');
      for (let x = x0 + 2; x < x1 - 4;) { const w = itemW[0] + rng() * (itemW[1] - itemW[0]), h = hMin + rng() * 10; box(x, y - h, Math.min(w, x1 - 2 - x), h, pick(cols)); x += w + 1 + rng() * 2; }
    }
  };
  const counter = (x0, x1, y0, c, top = '#f2efe8') => { box(x0, y0, x1 - x0, FY - y0 + 6, c); box(x0 - 2, y0 - 4, x1 - x0 + 4, 5, top); box(x0, y0 + 6, x1 - x0, 2, 'rgba(0,0,0,0.18)'); };
  const board = (x, y, w, h, title, lines, bg = '#22282a', ink = '#f4f1e0') => {
    box(x, y, w, h, '#6b4a2e'); box(x + 2, y + 2, w - 4, h - 4, bg);
    if (title) fitText(m, title, x + w / 2, y + 9, w - 8, 10, FONT, ink);
    m.fillStyle = ink; lines.forEach((l, i) => { fitText(m, l, x + w / 2, y + 21 + i * 9, w - 8, 8, FONT2, ink); });
  };
  const person = (x, y, shirt) => { // back-of-shop silhouette (clerk / customer)
    m.fillStyle = '#6b4a3a'; m.beginPath(); m.arc(x, y, 7, 0, TAU); m.fill();
    box(x - 9, y + 7, 18, 30, shirt); box(x - 8, y + 37, 16, FY - y - 37, '#2f3a4a');
  };
  const pendant = (x, c = '#ffd27a') => { box(x - 1, 62, 2, 18, '#333'); m.fillStyle = c; m.beginPath(); m.moveTo(x - 9, 88); m.lineTo(x + 9, 88); m.lineTo(x + 5, 80); m.lineTo(x - 5, 80); m.fill(); };
  const FR = ['#ff8a1f', '#e8322b', '#ffd23f', '#5fbf3f', '#9b3fbf', '#ff5f6d'];
  const PROD = ['#e84a5f', '#4d7cff', '#ffd23f', '#20a9a3', '#ff8a1f', '#f4f1ea', '#57c46b', '#b46bff'];
  switch (d.int) {
    case 'fruit': {
      for (let r = 0; r < 3; r++) for (let k = 0; k < 4; k++) {
        const x = X0 + 12 + k * 56, y = 112 + r * 32; box(x, y + 12, 50, 14, '#a8743f');
        const c = pick(FR); m.fillStyle = c; for (let q = 0; q < 9; q++) { m.beginPath(); m.arc(x + 6 + (q % 5) * 10, y + 10 - ((q / 5) | 0) * 6, 5, 0, TAU); m.fill(); }
      }
      board(X0 + 160, 74, 64, 34, 'HOY', ['mango $1', 'papaya $2']); person(X0 + 108, 140, '#2e8b57');
      break;
    }
    case 'bread': {
      shelves(X0 + 10, X1 - 70, [110, 140, 170], ['#c8843f', '#e0a85a', '#9a5a2a', '#f0c27a'], [10, 18], 8);
      counter(X0 + 6, X1 - 10, 176, '#b07a4a'); for (let k = 0; k < 6; k++) { m.fillStyle = pick(['#e0a85a', '#c8843f', '#ffe0a0']); m.beginPath(); m.ellipse(X0 + 30 + k * 32, 172, 12, 5, 0, 0, TAU); m.fill(); }
      person(X1 - 40, 120, '#ffffff');
      break;
    }
    case 'cafe': {
      board(X0 + 30, 74, 80, 46, 'CARTA', ['café 1,5', 'cortado 1,8', 'zumo 3']);
      shelves(X0 + 130, X1 - 20, [100], ['#8a5a2b', '#f4f1ea', '#20a9a3'], [6, 10]);
      counter(X0 + 20, X1 - 20, 160, '#1f6f78');
      box(X0 + 150, 132, 40, 26, '#c9ccce'); box(X0 + 156, 138, 8, 10, '#333'); box(X0 + 176, 138, 8, 10, '#333');
      for (const x of [X0 + 60, X0 + 120, X0 + 180]) pendant(x);
      person(X0 + 100, 118, '#f4f1ea');
      break;
    }
    case 'pharmacy': {
      shelves(X0 + 6, X1 - 6, [100, 128, 156, 184], ['#ffffff', '#57c46b', '#4d7cff', '#ffd23f', '#e8f0ff'], [6, 10], 9);
      m.fillStyle = '#18a050'; m.fillRect(120, 70, 16, 40); m.fillRect(108, 82, 40, 16);
      counter(X0 + 40, X1 - 40, 180, '#e9f2ee'); person(X0 + 130, 126, '#ffffff');
      break;
    }
    case 'fashion': {
      for (let k = 0; k < 3; k++) {
        const x = X0 + 50 + k * 70, c = pick(['#ff6f7d', '#20a9a3', '#ffd23f', '#7a4dff', '#f4f1ea']);
        m.fillStyle = '#e8d8c8'; m.beginPath(); m.arc(x, 104, 8, 0, TAU); m.fill();
        m.fillStyle = c; m.beginPath(); m.moveTo(x - 14, 114); m.lineTo(x + 14, 114); m.lineTo(x + 22, 172); m.lineTo(x - 22, 172); m.fill();
        box(x - 2, 172, 4, 34, '#555'); box(x - 12, 202, 24, 4, '#555');
      }
      box(X0 + 6, 84, X1 - X0 - 12, 3, '#999');
      for (let x = X0 + 12; x < X1 - 12; x += 9) box(x, 87, 6, 18 + rng() * 10, pick(PROD));
      break;
    }
    case 'shoes': {
      for (let r = 0; r < 4; r++) { const y = 98 + r * 26; box(X0 + 10, y, X1 - X0 - 20, 3, '#ddd'); for (let k = 0; k < 7; k++) { m.fillStyle = pick(PROD); const x = X0 + 18 + k * 31; m.beginPath(); m.moveTo(x, y); m.lineTo(x + 18, y); m.lineTo(x + 18, y - 6); m.lineTo(x + 6, y - 9); m.lineTo(x, y - 9); m.fill(); } }
      box(X0 + 70, 186, 100, 20, '#3b3f8f');
      break;
    }
    case 'electro': {
      for (let r = 0; r < 2; r++) for (let k = 0; k < 4; k++) {
        const x = X0 + 16 + k * 56, y = 80 + r * 50; box(x, y, 48, 34, '#111');
        const gg = m.createLinearGradient(x, y, x + 48, y + 34); gg.addColorStop(0, pick(['#2de2e6', '#ff3d8b', '#ffd23f', '#57ff8a'])); gg.addColorStop(1, pick(['#4d7cff', '#7a4dff', '#ff8a1f']));
        m.fillStyle = gg; m.fillRect(x + 3, y + 3, 42, 28);
      }
      counter(X0 + 30, X1 - 30, 186, '#0d4f9e');
      break;
    }
    case 'salon': {
      for (let k = 0; k < 3; k++) {
        const x = X0 + 40 + k * 72; box(x - 20, 84, 40, 56, '#c9e8f5'); box(x - 22, 82, 44, 3, '#c2408f');
        box(x - 14, 150, 28, 30, '#2b2b2b'); box(x - 16, 140, 32, 12, '#2b2b2b'); box(x - 2, 180, 4, 26, '#888');
      }
      person(X0 + 112, 118, '#c2408f');
      break;
    }
    case 'flowers': {
      for (let r = 0; r < 2; r++) for (let k = 0; k < 6; k++) {
        const x = X0 + 22 + k * 38, y = 150 + r * 34; box(x - 9, y, 18, 20, '#6a7a8a');
        m.fillStyle = '#3f8f2f'; m.fillRect(x - 6, y - 14, 12, 14);
        m.fillStyle = pick(['#ff5f8f', '#ffd23f', '#ffffff', '#ff8a1f', '#b46bff', '#e8322b']);
        for (let q = 0; q < 5; q++) { m.beginPath(); m.arc(x - 8 + rng() * 16, y - 14 - rng() * 12, 5, 0, TAU); m.fill(); }
      }
      for (let k = 0; k < 5; k++) { m.fillStyle = '#4a8a36'; m.beginPath(); m.arc(X0 + 30 + k * 46, 78, 12, 0, TAU); m.fill(); box(X0 + 29 + k * 46, 62, 2, 8, '#666'); }
      break;
    }
    case 'books': {
      shelves(X0 + 6, X1 - 6, [96, 124, 152, 180], ['#c0392b', '#2e86de', '#27ae60', '#f1c40f', '#8e44ad', '#ecf0f1', '#d35400', '#34495e'], [3, 6], 14);
      box(X0 + 70, 188, 100, 18, '#5a3b2a');
      break;
    }
    case 'icecream': {
      counter(X0 + 14, X1 - 14, 150, '#ffffff', '#cfe8f0');
      box(X0 + 20, 132, X1 - X0 - 40, 18, 'rgba(200,235,245,0.7)');
      for (let k = 0; k < 8; k++) { box(X0 + 24 + k * 25, 138, 22, 10, pick(['#ffe066', '#ff9ec4', '#f4e1c1', '#8a5a2b', '#b5f0a8', '#ff8a1f', '#ffffff'])); }
      board(X0 + 70, 74, 100, 44, 'HELADOS', ['1 bola $1,5', '2 bolas $2,5']);
      person(X0 + 40, 104, '#ff9ec4');
      break;
    }
    case 'bank': {
      box(X0 + 6, 80, X1 - X0 - 12, 30, '#0b3d5c'); fitText(m, 'BANCO PALMERA', 128, 95, 180, 16, FONT, '#ffd166');
      counter(X0 + 20, X1 - 60, 160, '#cfd8dc'); for (let k = 0; k < 3; k++) box(X0 + 50 + k * 50, 126, 3, 34, 'rgba(255,255,255,0.6)');
      box(X1 - 50, 120, 34, 86, '#5a6670'); box(X1 - 44, 128, 22, 16, '#7ff3ff'); box(X1 - 44, 150, 22, 10, '#333');
      person(X0 + 75, 118, '#0b3d5c');
      break;
    }
    case 'surf': {
      for (let k = 0; k < 6; k++) {
        const x = X0 + 24 + k * 36, c = pick(['#ff3d8b', '#2de2e6', '#ffd23f', '#ffffff', '#ff8a1f', '#57c46b']);
        m.fillStyle = c; m.beginPath(); m.ellipse(x, 140, 12, 64, 0, 0, TAU); m.fill();
        m.fillStyle = 'rgba(0,0,0,0.25)'; m.fillRect(x - 1, 80, 2, 120);
      }
      break;
    }
    case 'kiosk': {
      for (let r = 0; r < 4; r++) for (let k = 0; k < 6; k++) box(X0 + 10 + k * 24, 82 + r * 28, 20, 24, pick(PROD));
      box(X1 - 70, 76, 58, 130, '#ff8a1f'); box(X1 - 64, 84, 46, 110, 'rgba(255,255,255,0.35)');
      fitText(m, 'MANGO', X1 - 41, 80, 50, 9, FONT, '#fff'); for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) box(X1 - 62 + k * 11, 92 + r * 26, 8, 18, pick(['#ff8a1f', '#ffd23f', '#e84a5f']));
      break;
    }
    case 'office': {
      for (let k = 0; k < 2; k++) {
        const x = X0 + 40 + k * 110; box(x - 30, 160, 60, 6, '#8a6a4a'); box(x - 26, 166, 4, 40, '#555'); box(x + 22, 166, 4, 40, '#555');
        box(x - 12, 136, 24, 18, '#222'); box(x - 10, 138, 20, 14, '#9fd0ff'); person(x + 4, 120, '#2f6b3a');
      }
      m.fillStyle = '#3f8f2f'; m.beginPath(); m.arc(X1 - 24, 160, 14, 0, TAU); m.fill(); box(X1 - 30, 172, 12, 34, '#8a6a4a');
      box(X0 + 60, 74, 110, 20, '#2f6b3a'); fitText(m, 'SEGUROS TORTUGA', X0 + 115, 84, 104, 10, FONT, '#e8ffd8');
      break;
    }
    case 'tattoo': {
      for (let k = 0; k < 9; k++) { const x = 92 + (k % 5) * 30, y = 72 + ((k / 5) | 0) * 34; box(x, y, 24, 28, '#f4ead8'); m.strokeStyle = pick(['#c0161b', '#1b1b22', '#1f6f78']); m.lineWidth = 2.5; m.beginPath(); m.arc(x + 12, y + 12, 6, 0, TAU * 0.8); m.moveTo(x + 6, y + 23); m.lineTo(x + 18, y + 19); m.stroke(); }
      box(116, 176, 74, 12, '#c0161b'); box(180, 150, 12, 38, '#c0161b'); box(146, 188, 10, 18, '#999'); box(206, 160, 30, 46, '#2f2a38'); fitText(m, 'SIN DOLOR*', 160, 158, 80, 11, FONT2, '#ffd66b');
      break;
    }
    case 'music': {
      for (let k = 0; k < 4; k++) { const x = 22 + k * 40; m.fillStyle = pick(['#c8643c', '#7a2a1a', '#e0a83a', '#1f6f78']); m.beginPath(); m.ellipse(x + 10, 122, 12, 15, 0, 0, TAU); m.ellipse(x + 10, 104, 9, 10, 0, 0, TAU); m.fill(); box(x + 8, 68, 4, 42, '#4a2a1a'); m.fillStyle = '#1b1b1b'; m.beginPath(); m.arc(x + 10, 116, 4, 0, TAU); m.fill(); }
      for (let r = 0; r < 2; r++) for (let k = 0; k < 12; k++) box(14 + k * 13, 152 + r * 26, 12, 20, pick(['#ff6f7d', '#2de2e6', '#ffd66b', '#6a2f8a', '#2e8b57', '#f4f1e0']));
      box(12, 172, 160, 6, '#6b4a2e'); box(12, 198, 160, 8, '#6b4a2e');
      break;
    }
    case 'optics': {
      for (let r = 0; r < 4; r++) for (let k = 0; k < 6; k++) {
        const x = X0 + 26 + k * 36, y = 88 + r * 26; m.strokeStyle = pick(['#222', '#8a5a2b', '#c0392b', '#2e86de']); m.lineWidth = 2.5;
        m.beginPath(); m.arc(x - 6, y, 5, 0, TAU); m.stroke(); m.beginPath(); m.arc(x + 6, y, 5, 0, TAU); m.stroke();
      }
      box(X0 + 60, 190, 120, 16, '#22252b');
      break;
    }
    case 'laundry': {
      for (let k = 0; k < 4; k++) { const x = X0 + 34 + k * 56; box(x - 24, 140, 48, 66, '#ffffff'); m.fillStyle = '#9fd8ff'; m.beginPath(); m.arc(x, 172, 16, 0, TAU); m.fill(); m.strokeStyle = '#777'; m.lineWidth = 3; m.stroke(); }
      for (let k = 0; k < 4; k++) box(X0 + 10 + k * 60, 96, 50, 30, '#ffffff');
      break;
    }
    case 'hardware': {
      box(X0 + 6, 76, X1 - X0 - 12, 70, '#b08a5a'); m.fillStyle = 'rgba(0,0,0,0.25)'; for (let y = 82; y < 146; y += 8) for (let x = X0 + 10; x < X1 - 10; x += 8) m.fillRect(x, y, 2, 2);
      for (let k = 0; k < 9; k++) { const x = X0 + 20 + k * 25; box(x, 86 + rng() * 10, 4, 34, pick(['#d35400', '#333', '#c0392b', '#f1c40f'])); box(x - 5, 84, 14, 6, '#666'); }
      shelves(X0 + 10, X1 - 10, [176, 200], ['#d35400', '#7f8c8d', '#f1c40f', '#2e86de'], [10, 18]);
      break;
    }
    case 'bar': {
      box(X0 + 6, 76, X1 - X0 - 12, 70, '#2a160c');
      for (let r = 0; r < 2; r++) { box(X0 + 10, 108 + r * 32, X1 - X0 - 20, 3, '#ffb347'); for (let x = X0 + 14; x < X1 - 14; x += 10) { box(x, 92 + r * 32, 6, 16, pick(['#ffb347', '#7fd36f', '#ffd27a', '#e84a5f', '#d9f0ff'])); } }
      box(X0 + 80, 78, 80, 12, '#ffb347'); fitText(m, 'CERVEZA FARO', X0 + 120, 84, 76, 9, FONT, '#3a1d12');
      counter(X0 + 6, X1 - 6, 166, '#5a2e18', '#a8703f');
      for (const x of [X0 + 50, X0 + 120, X0 + 190]) { pendant(x, '#ffb347'); box(x - 6, 190, 12, 4, '#222'); box(x - 1, 194, 2, 12, '#222'); }
      person(X0 + 150, 122, '#f4f1ea');
      break;
    }
    case 'bodega': {
      for (let k = 0; k < 2; k++) { const x = X0 + 10 + k * 56; box(x, 74, 50, 132, '#cfd8dc'); for (let r = 0; r < 5; r++) for (let q = 0; q < 5; q++) box(x + 4 + q * 9, 80 + r * 25, 7, 18, pick(['#ff8a1f', '#e84a5f', '#4d7cff', '#57c46b', '#ffd23f', '#2de2e6'])); box(x, 74, 50, 132, 'rgba(220,245,255,0.25)'); }
      shelves(X0 + 124, X1 - 10, [110, 140, 170], PROD, [6, 12]);
      box(X0 + 124, 182, X1 - X0 - 134, 24, '#c0392b');
      break;
    }
    case 'cocktail': {
      const gg = m.createLinearGradient(X0, 62, X1, 206); gg.addColorStop(0, '#5a1a6a'); gg.addColorStop(1, '#1a2a6a'); m.fillStyle = gg; m.fillRect(X0, 62, X1 - X0, 144);
      m.strokeStyle = '#ff6ad5'; m.lineWidth = 4; m.beginPath(); m.moveTo(X0 + 90, 80); m.lineTo(X0 + 130, 80); m.lineTo(X0 + 110, 104); m.closePath(); m.stroke(); box(X0 + 108, 104, 4, 20, '#ff6ad5'); box(X0 + 98, 124, 24, 3, '#ff6ad5');
      for (let x = X0 + 14; x < X1 - 14; x += 11) box(x, 140, 6, 14, pick(['#2de2e6', '#ff6ad5', '#ffd27a', '#b46bff']));
      box(X0 + 10, 154, X1 - X0 - 20, 3, '#2de2e6');
      for (const x of [X0 + 50, X0 + 180]) { m.fillStyle = '#111'; m.beginPath(); m.ellipse(x, 182, 20, 5, 0, 0, TAU); m.fill(); box(x - 2, 182, 4, 24, '#111'); }
      person(X0 + 118, 150, '#ff6ad5');
      break;
    }
    case 'pizza': {
      m.fillStyle = '#b8a090'; m.beginPath(); m.arc(X0 + 70, 150, 46, Math.PI, 0); m.lineTo(X0 + 116, 196); m.lineTo(X0 + 24, 196); m.fill();
      const fg = m.createRadialGradient(X0 + 70, 168, 4, X0 + 70, 168, 30); fg.addColorStop(0, '#fff2a0'); fg.addColorStop(0.5, '#ff8a1f'); fg.addColorStop(1, '#5a1a0a');
      m.fillStyle = fg; m.beginPath(); m.arc(X0 + 70, 176, 26, Math.PI, 0); m.fill();
      board(X0 + 140, 74, 90, 50, 'PIZZAS', ['margarita $6', 'tropical $8', 'del volcán $9']);
      counter(X0 + 130, X1 - 10, 168, '#b8321f'); person(X0 + 186, 132, '#ffffff');
      break;
    }
    case 'chicken': {
      for (let k = 0; k < 3; k++) board(X0 + 12 + k * 76, 72, 70, 40, ['POLLO', 'COMBOS', 'BEBIDAS'][k], [['1/2 pollo $5', 'entero $9'], ['con prisa $7', 'sin freno $10'], ['Mango Cola', 'agua']][k], '#c0161b', '#ffe066');
      box(X0 + 20, 122, 80, 40, '#3a1a0a'); const rg = m.createLinearGradient(0, 122, 0, 162); rg.addColorStop(0, '#ffcf6a'); rg.addColorStop(1, '#ff6a1f'); m.fillStyle = rg; m.fillRect(X0 + 24, 126, 72, 32);
      for (let k = 0; k < 4; k++) { m.fillStyle = '#a8501f'; m.beginPath(); m.ellipse(X0 + 34 + k * 17, 142, 7, 5, 0, 0, TAU); m.fill(); }
      counter(X0 + 10, X1 - 10, 172, '#ffcf1f', '#c0161b'); person(X0 + 160, 128, '#c0161b');
      break;
    }
    case 'tacos': {
      for (let k = 0; k < 9; k++) { m.fillStyle = pick(['#ff3d8b', '#ffd23f', '#2de2e6', '#57c46b', '#ff8a1f']); const x = X0 + 10 + k * 26; m.beginPath(); m.moveTo(x, 66); m.lineTo(x + 22, 66); m.lineTo(x + 18, 82); m.lineTo(x + 4, 82); m.fill(); }
      board(X0 + 40, 92, 90, 46, 'TACOS', ['al pastor $1,5', 'de pescado $2']);
      counter(X0 + 10, X1 - 10, 170, '#1f8a70', '#ffe066'); person(X0 + 180, 128, '#ffe066');
      break;
    }
    case 'arcade': {
      for (let k = 0; k < 4; k++) {
        const x = X0 + 14 + k * 58; box(x, 96, 46, 110, pick(['#2a1a4a', '#3a0a2a', '#0a2a3a']));
        const gg = m.createLinearGradient(x, 104, x, 140); gg.addColorStop(0, pick(['#2de2e6', '#ff3d8b', '#ffd23f'])); gg.addColorStop(1, pick(['#7a4dff', '#57ff8a']));
        m.fillStyle = gg; m.fillRect(x + 6, 106, 34, 30); box(x + 4, 96, 38, 8, pick(['#ff3d8b', '#2de2e6', '#ffd23f'])); box(x + 10, 146, 26, 6, '#888');
      }
      break;
    }
    case 'lobby': {
      box(X0 + 60, 160, 120, 46, '#cfd8dc'); box(X0 + 58, 156, 124, 5, '#ffffff');
      for (const x of [X0 + 20, X1 - 20]) { m.fillStyle = '#3f8f2f'; m.beginPath(); m.arc(x, 150, 14, 0, TAU); m.fill(); box(x - 7, 162, 14, 44, '#8a8a8a'); }
      box(X0 + 90, 80, 60, 36, '#9aa6ae'); person(X0 + 120, 130, '#2f3a4a');
      break;
    }
    case 'f_hospital': { // curtained bays, a bed, a nurse
      box(X0, 150, X1 - X0, 3, '#7fbfb2'); box(X0 + 8, 74, X1 - X0 - 16, 3, '#9aa8ac');
      for (const [x, w] of [[X0 + 10, 44], [X0 + 128, 26]]) for (let q = 0; q < w; q += 6) box(x + q, 77, 4, 112, q % 12 ? '#9fd6cb' : '#b9e4db');
      box(X0 + 62, 158, 62, 9, '#ffffff'); box(X0 + 62, 167, 62, 6, '#8fc9bd'); box(X0 + 60, 144, 4, 44, '#9aa8ac'); box(X0 + 122, 152, 4, 36, '#9aa8ac'); m.fillStyle = '#c99a78'; m.beginPath(); m.arc(X0 + 74, 154, 5, 0, TAU); m.fill(); for (const x of [X0 + 66, X0 + 118]) box(x, 173, 3, 31, '#9aa8ac');
      box(X0 + 132, 96, 2, 108, '#b0bcc0'); box(X0 + 128, 98, 9, 15, '#d8ecf4'); person(X0 + 178, 122, '#ffffff'); box(X0 + 172, 144, 12, 9, '#e8d9b0'); box(X0 + 204, 84, 22, 30, '#ffffff'); box(X0 + 212, 90, 6, 18, '#d8433b'); box(X0 + 206, 96, 18, 6, '#d8433b');
      break;
    }
    case 'f_police': { // high counter, notice board, bench
      box(X0, 164, X1 - X0, 42, '#a9b6c4'); box(X0, 162, X1 - X0, 3, '#1c2b4d'); box(X0 + 14, 84, 76, 52, '#b98a5a'); for (let k = 0; k < 9; k++) box(X0 + 18 + (k % 4) * 18 + rng() * 3, 88 + ((k / 4) | 0) * 16, 13, 12, pick(['#fff', '#f4e8c0', '#d8e4f0', '#f0c8c0']));
      box(X0 + 112, 158, 108, 48, '#2f4a6a'); box(X0 + 108, 154, 116, 6, '#c9b48a'); box(X0 + 126, 138, 22, 16, '#22262d'); person(X0 + 186, 118, '#3a5f8a'); box(X0 + 179, 108, 14, 5, '#1c2b4d'); box(X0 + 22, 184, 70, 6, '#6b4a2e'); box(X0 + 26, 190, 4, 14, '#444'); box(X0 + 84, 190, 4, 14, '#444');
      box(X0 + 120, 80, 92, 18, '#1c2b4d'); fitText(m, 'ATENCIÓN AL CIUDADANO', X0 + 166, 89, 84, 9, FONT2, '#fff');
      break;
    }
    case 'f_hotel': { // key rack, lamps, luggage
      box(X0 + 20, 80, 96, 66, '#8a5a34'); for (let r = 0; r < 4; r++) for (let k = 0; k < 7; k++) { box(X0 + 24 + k * 13, 84 + r * 15, 10, 12, '#5a3820'); if (rng() < 0.7) box(X0 + 28 + k * 13, 89 + r * 15, 3, 6, '#e8c063'); }
      counter(X0 + 14, X0 + 126, 164, '#a8643f', '#f4e2c0'); person(X0 + 62, 122, '#8a2f35'); m.fillStyle = '#e8c063'; m.beginPath(); m.arc(X0 + 104, 157, 4, Math.PI, TAU); m.fill();
      for (const x of [X0 + 150, X0 + 206]) { pendant(x, '#ffd9a0'); } box(X0 + 142, 150, 72, 30, '#2a8a86'); box(X0 + 138, 160, 8, 40, '#237470'); box(X0 + 210, 160, 8, 40, '#237470'); box(X0 + 144, 178, 68, 18, '#33a09b');
      box(X0 + 152, 96, 54, 36, '#e8d3b0'); box(X0 + 155, 99, 48, 30, '#f0a060'); box(X0 + 155, 116, 48, 13, '#2f7f8a'); box(X0 + 186, 190, 26, 16, '#6b3f2a'); box(X0 + 190, 184, 18, 6, '#8a5a3a');
      break;
    }
    case 'f_airport': { // check-in desks, screens, a queue with suitcases
      for (let k = 0; k < 3; k++) { const x = X0 + 12 + k * 76; box(x, 78, 62, 26, '#12202a'); box(x + 4, 82, 54, 8, pick(['#ffd23f', '#5fd4c8', '#ff9a5a'])); box(x + 4, 94, 34, 4, '#dfe8ec'); counter(x + 4, x + 58, 166, k === 1 ? '#35b3aa' : '#e6ecee', '#0f4c81'); if (k !== 1) person(x + 32, 126, '#0f4c81'); }
      person(X0 + 122, 130, pick(['#e2604f', '#e9b44c'])); for (const [x, c] of [[X0 + 98, '#c98a4a'], [X0 + 142, '#8a3b5a'], [X0 + 156, '#2f6f73']]) { box(x, 182, 16, 22, c); box(x + 5, 174, 6, 8, '#555'); }
      break;
    }
    case 'f_lounge': { // nobody: armchairs, a tall window plant and a landscape
      box(X0 + 66, 82, 112, 50, '#ffffff'); box(X0 + 70, 86, 104, 42, '#a9d3dc'); m.fillStyle = '#e6b36a'; m.beginPath(); m.ellipse(X0 + 150, 128, 46, 18, 0, Math.PI, TAU); m.fill(); m.fillStyle = '#5f9a8a'; m.beginPath(); m.ellipse(X0 + 96, 128, 40, 12, 0, Math.PI, TAU); m.fill();
      for (const x of [X0 + 44, X0 + 146]) { box(x, 160, 46, 28, '#c98a5a'); box(x - 5, 170, 8, 32, '#a86f45'); box(x + 43, 170, 8, 32, '#a86f45'); box(x + 2, 184, 42, 16, '#dba070'); } box(X0 + 102, 184, 32, 4, '#6b4a2e'); box(X0 + 116, 188, 4, 16, '#6b4a2e');
      box(X0 + 208, 182, 20, 24, '#e8e2d6'); m.strokeStyle = '#4f8a52'; m.lineWidth = 5; for (let k = 0; k < 9; k++) { const a = -Math.PI * (0.15 + k * 0.0875); m.beginPath(); m.moveTo(X0 + 218, 184); m.quadraticCurveTo(X0 + 218 + Math.cos(a) * 14, 150 + Math.sin(a) * 26, X0 + 218 + Math.cos(a) * 24, 146 + Math.sin(a) * 40); m.stroke(); }
      break;
    }
    case 'guns': {
      box(X0 + 6, 76, X1 - X0 - 12, 86, '#3a2a20');
      for (let k = 0; k < 6; k++) { const y = 86 + k * 13; box(X0 + 20, y, 140, 4, '#1a1a1a'); box(X0 + 120, y + 3, 30, 6, '#5a3a22'); }
      counter(X0 + 10, X1 - 10, 172, '#5a3a22', '#8a6a4a'); person(X0 + 190, 128, '#3a3a3a');
      break;
    }
    case 'cinema': {
      for (let k = 0; k < 3; k++) { const x = X0 + 14 + k * 76; box(x, 72, 60, 84, '#111'); box(x + 4, 76, 52, 76, pick(['#ff3d8b', '#2de2e6', '#ffb347', '#7a4dff'])); box(x + 8, 126, 44, 18, 'rgba(0,0,0,0.45)'); }
      counter(X0 + 40, X1 - 40, 176, '#7a0f1c', '#ffd166');
      break;
    }
    default: break;
  }
}

function makeGlowTexture() {
  return canvasTexture(128, 128, (ctx, w, h) => {
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.35, 'rgba(255,255,255,0.45)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  });
}

// Shadows are sharp where the thing touches the ground and get wider with the distance to what casts them (the sun is not a
// point): six looks for the depth of the caster, then a disc of that size. Replaces three's 3 x 3 filter in every material
function softShadows(taps, box) {
  const C = THREE.ShaderChunk, a = '#elif defined( SHADOWMAP_TYPE_PCF_SOFT )', i = C.shadowmap_pars_fragment.indexOf(a), j = C.shadowmap_pars_fragment.indexOf('#elif defined( SHADOWMAP_TYPE_VSM )', i); if (i < 0 || j < 0) return;
  C.shadowmap_pars_fragment = C.shadowmap_pars_fragment.slice(0, i) + a + `
    vec3 ssX = dFdx( shadowCoord.xyz ), ssY = dFdy( shadowCoord.xyz ); float ssE = ssX.x * ssY.y - ssX.y * ssY.x;
    vec2 ssG = abs( ssE ) > 1e-14 ? vec2( ssY.y * ssX.z - ssX.y * ssY.z, ssX.x * ssY.z - ssY.x * ssX.z ) / ssE : vec2( 0.0 ); // slope of the surface as the sun sees it
    float ssA = 6.2831853 * fract( 52.9829189 * fract( dot( floor( gl_FragCoord.xy ), vec2( 0.06711056, 0.00583715 ) ) ) ), ssD = 0.0, ssN = 0.0;
    for ( int k = 0; k < 6; k ++ ) { float a = ssA + float( k ) * 2.3999632; vec2 o = vec2( cos( a ), sin( a ) ) * sqrt( ( float( k ) + 0.5 ) / 6.0 ) * ${(1.1 / box).toFixed(6)};
      float z = shadowCoord.z + clamp( dot( ssG, o ), -0.0016, 0.0016 ) - unpackRGBAToDepth( texture2D( shadowMap, shadowCoord.xy + o ) ); if ( z > 0.0 ) { ssD += z; ssN += 1.0; } }
    float ssR = 1.4 / shadowMapSize.x; // no caster found: a small disc all the same, or poles and wires would throw dotted shadows
    { if ( ssN > 0.5 ) ssR = clamp( ssD / ssN * ${(899 * 0.03 / box).toFixed(5)}, 1.4 / shadowMapSize.x, ${(1.1 / box).toFixed(6)} ); shadow = 0.0;
      for ( int k = 0; k < ${taps}; k ++ ) { float a = ssA + float( k ) * 2.3999632; vec2 o = vec2( cos( a ), sin( a ) ) * sqrt( ( float( k ) + 0.5 ) / ${taps}.0 ) * ssR; shadow += texture2DCompare( shadowMap, shadowCoord.xy + o, shadowCoord.z + clamp( dot( ssG, o ), -0.0016, 0.0016 ) ); }
      shadow /= ${taps}.0; }
  ` + C.shadowmap_pars_fragment.slice(j);
}
// Two small tiles that the ground, wall, leaf and water shaders read instead of computing hashes (which also makes low quality
// faster). noise: r = speckle, g and b = two smooth noises of 32 x 32 cells, a = net of cracks. grain: rg = normal of a surface of
// small stones (0.5 = flat), b = its height, a = patches
function makeNoiseTiles(aniso) {
  const smooth = (C, rng) => { const l = new Float32Array(C * C).map(() => rng()); return (u, v) => { const x = u * C, y = v * C, i = Math.floor(x), j = Math.floor(y); let a = x - i, b = y - j; a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b); const at = (p, q) => l[((q % C + C) % C) * C + (p % C + C) % C]; return lerp(lerp(at(i, j), at(i + 1, j), a), lerp(at(i, j + 1), at(i + 1, j + 1), a), b); }; };
  const cells = (C, rng) => { const px = new Float32Array(C * C).map(() => rng()), py = new Float32Array(C * C).map(() => rng()); return (u, v) => { const x = u * C, y = v * C, i = Math.floor(x), j = Math.floor(y); let f1 = 9, f2 = 9; for (let q = -1; q < 2; q++) for (let k = -1; k < 2; k++) { const c = ((j + q + C) % C) * C + (i + k + C) % C, d = (i + k + px[c] - x) ** 2 + (j + q + py[c] - y) ** 2; if (d < f1) { f2 = f1; f1 = d; } else if (d < f2) f2 = d; } return [Math.sqrt(f1), Math.sqrt(f2)]; }; };
  const tile = (N, data, an = 1) => { const t = new THREE.DataTexture(data, N, N, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = an; t.needsUpdate = true; return t; };
  const rng = makeRng(0x6a17), N = 512, A = new Uint8Array(N * N * 4), g = smooth(32, rng), b = smooth(32, rng), w = smooth(24, rng), w2 = smooth(24, rng), W = cells(9, rng);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const u = i / N, v = j / N, q = (j * N + i) * 4, [f1, f2] = W(u + (w(u, v) - 0.5) * 0.07, v + (w2(u, v) - 0.5) * 0.07);
    A[q] = rng() * 255; A[q + 1] = g(u, v) * 255; A[q + 2] = b(u, v) * 255; A[q + 3] = 255 * (1 - smoothstep(0.012, 0.06, f2 - f1));
  }
  const M = 256, B = new Uint8Array(M * M * 4), h = new Float32Array(M * M), S1 = cells(26, rng), S2 = cells(52, rng), n1 = smooth(16, rng), n2 = smooth(64, rng);
  for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) { const u = i / M, v = j / M; h[j * M + i] = 0.5 * (1 - Math.min(1, S1(u, v)[0] * 1.5)) + 0.3 * (1 - Math.min(1, S2(u, v)[0] * 1.5)) + 0.2 * n2(u, v); }
  for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) {
    const at = (x, y) => h[((y + M) % M) * M + (x + M) % M], q = (j * M + i) * 4, c = (v) => clamp(127.5 + v * 200, 0, 255);
    B[q] = c(at(i - 1, j) - at(i + 1, j)); B[q + 1] = c(at(i, j - 1) - at(i, j + 1)); B[q + 2] = clamp(h[j * M + i] * 255, 0, 255); B[q + 3] = n1(i / M, j / M) * 255;
  }
  return { noise: tile(N, A), grain: tile(M, B, aniso) };
}

// ---------------------------------------------------------------------------------------------
// Materials
// ---------------------------------------------------------------------------------------------
// Shared world lighting injected into every static world material (Lambert):
//  - far "city shadow": a sun-space depth map of all buildings covering the whole city, used beyond the
//    dynamic shadow box that follows the player (aerial / long views get building shadows too)
//  - street-lamp light: a baked 2D light grid (1 texel ≈ 1.5 m) lights ground, facades, props and foliage
//    at night with a soft falloff (replaces the flat additive decals)
const WL_VERT_PARS = `
uniform mat4 uFarShMat; uniform mat4 uDynShMat;
varying vec3 vFarSP; varying vec3 vWPos; varying vec3 vDynSP;`;
const WL_VERT = `
{
  vec4 wlW = modelMatrix * vec4(transformed, 1.0);
  vWPos = wlW.xyz;
  vec3 wlN = normalize(mat3(modelMatrix) * objectNormal);
  vec4 wlS = uFarShMat * vec4(wlW.xyz + wlN * 0.9, 1.0);
  vFarSP = wlS.xyz * 0.5 + 0.5;
  vDynSP = (uDynShMat * wlW).xyz;
}`;
const WL_FRAG_PARS = `
uniform sampler2D uFarShMap; uniform float uFarShOn; uniform vec2 uFarShTexel;
uniform sampler2D uLampGrid; uniform vec4 uLampRect; uniform float uLampOn; uniform vec3 uLampCol; uniform vec3 uBounce, uPbSun; uniform float uProbe;
varying vec3 vFarSP; varying vec3 vWPos; varying vec3 vDynSP;`;
const wlFrag = () => `
{
  vec3 wlN = ${LOWQ ? 'vec3(0.0, dot(normal, viewMatrix[1].xyz), 0.0)' : 'normalize((vec4(normal, 0.0) * viewMatrix).xyz)'};
  // the sky is not the same all round: warmer and brighter toward the sun, cooler on the other side; and the sunlit ground and
  // houses send light back into the shade of the streets, less and less with the height
  ${LOWQ ? '' : 'reflectedLight.indirectDiffuse *= vec3(1.0) + dot(wlN.xz, uPbSun.xz) * vec3(0.30, 0.13, -0.08) * uProbe;'}
  reflectedLight.indirectDiffuse += diffuseColor.rgb * uBounce * (0.66 - 0.4 * wlN.y) / (1.0 + max(vWPos.y, 0.0) * 0.04);
  if (uFarShOn > 0.001) {
    // blend in only where the fragment falls outside (or near the border of) the dynamic shadow map
    vec2 wlD = abs(vDynSP.xy - 0.5) * 2.0;
    float wlB = max(smoothstep(0.78, 0.97, max(wlD.x, wlD.y)), step(1.0, vDynSP.z)) * uFarShOn;
    if (wlB > 0.001 && vFarSP.z < 1.0 && vFarSP.x > 0.0 && vFarSP.x < 1.0 && vFarSP.y > 0.0 && vFarSP.y < 1.0) {
      float wlZ = vFarSP.z - 0.0004;
      float wlS = ${(LOWQ ? [[-0.4, -0.4], [0.4, 0.4]] : [[-0.6, -0.6], [0.6, -0.6], [-0.6, 0.6], [0.6, 0.6]]).map(([a, b]) => `step(wlZ, texture2D(uFarShMap, vFarSP.xy + vec2(${a}, ${b}) * uFarShTexel).r)`).join(' + ')};
      reflectedLight.directDiffuse *= mix(1.0, wlS * ${LOWQ ? 0.5 : 0.25}, wlB);
    }
  }
  if (uLampOn > 0.001) {
    vec3 wlG = texture2D(uLampGrid, (vWPos.xz - uLampRect.xy) * uLampRect.zw).rgb; float wlL = wlG.r;
    if (wlL > 0.002) {
      float wlH = 1.0 - smoothstep(0.5, 9.0, vWPos.y - wlG.b * ${HILL_K}.0);
      float wlF = 0.45 + 0.55 * max(wlN.y, 0.0);
      reflectedLight.directDiffuse += (diffuseColor.rgb + 0.05) * uLampCol * (wlL * wlL * 1.4 + wlL * 0.22) * wlH * wlF * uLampOn;
    }
  }
}`;
function injectWorldLight(sh, U) {
  Object.assign(sh.uniforms, {
    uFarShMat: U.uFarShMat, uDynShMat: U.uDynShMat, uFarShMap: U.uFarShMap, uFarShOn: U.uFarShOn, uFarShTexel: U.uFarShTexel,
    uLampGrid: U.uLampGrid, uLampRect: U.uLampRect, uLampOn: U.uLampOn, uLampCol: U.uLampCol, uBounce: U.uBounce, uPbSun: U.uPbSun, uProbe: U.uProbe,
  });
  sh.vertexShader = sh.vertexShader
    .replace('#include <common>', '#include <common>' + WL_VERT_PARS)
    .replace('#include <project_vertex>', '#include <project_vertex>' + WL_VERT);
  sh.fragmentShader = sh.fragmentShader
    .replace('#include <common>', '#include <common>' + WL_FRAG_PARS)
    .replace('#include <aomap_fragment>', wlFrag() + '\n#include <aomap_fragment>');
}

// Shop fronts (facade tile 10): the cell of the shop atlas (makeShopAtlas) is chosen per shop from the face seed
// (aTile / 16) and the shop index along the face (floor(u * 4)), with the same integer hash as shopInfo() in JS.
// Closed shops (outside their hours / empty premises) show a roll-down shutter below their own sign band.
const SHOP_GLSL_FN = `
uint shHash(uint s, uint i) {
  uint h = s * 747796405u + i * 2891336453u + 12345u;
  h ^= h >> 16u; h *= 2246822519u; h ^= h >> 13u; h *= 3266489917u; h ^= h >> 16u;
  return h;
}`;
const SHOP_GLSL_MAP = `
bool shOn = atI > 9.5 && atI < 10.5, shFlip = false;
float shOpen = 0.0, shSignF = 0.0; vec2 shUv = vec2(0.0);
vec2 shDx = dFdx(vAtUv) * vec2(4.0 * 0.98 / 8.0, 0.992 / 6.0), shDy = dFdy(vAtUv) * vec2(4.0 * 0.98 / 8.0, 0.992 / 6.0);
if (shOn) {
  uint shSeed = uint(floor(atRaw / 16.0 + 0.001));
  float shU = vAtUv.x * 4.0;
  uint shIdx = uint(max(floor(shU + 0.0005), 0.0));
  float shV = clamp(vAtUv.y, 0.0, 1.0);
  uint h = shHash(shSeed, shIdx);
  float cat = float(h & 1023u) / 1024.0, j = float((h >> 20u) & 255u) / 255.0;
  float shut = 16.0 + float((h >> 14u) & 7u), cell;
  if (shSeed >= ${SHOP_FORCE}u) { cell = float(shSeed - ${SHOP_FORCE}u); shOpen = 1.0; if (cell > 42.5) { if ((h & 3u) == 0u) cell = 47.0; shFlip = ((h >> 7u) & 1u) == 1u; } }
  else if (cat < 0.15) { cell = shut; shOpen = 0.0; }
  else if (cat < 0.42) {
    cell = 24.0 + float((h >> 10u) & 7u);
    shOpen = (cell == 25.0 || cell == 29.0 || uHour >= 11.0 + j * 2.0 || uHour < 2.5 + j * 2.0) ? 1.0 : 0.0;
  } else {
    uint dv = (h >> 10u) % 18u;
    cell = dv < 16u ? float(dv) : float(dv + 22u);
    if (((h >> 18u) & 1u) == 1u) cell = dv == 14u ? 40.0 : dv == 9u ? 41.0 : dv == 15u ? 42.0 : cell;
    bool fixedH = dv == 0u || dv == 2u || dv == 8u || dv == 10u;
    float o0 = fixedH ? 8.0 : 7.5 + j * 1.5, o1 = fixedH ? 21.0 : 20.5 + fract(j * 7.31) * 1.5;
    shOpen = (uHour >= o0 && uHour < o1) ? 1.0 : 0.0;
  }
  shSignF = step(${SHOP_SIGN_V.toFixed(5)}, shV);
  if (shOpen < 0.5 && shSignF < 0.5) cell = shut;
  vec2 shC = vec2(mod(cell, 8.0), floor(cell / 8.0 + 0.001));
  shUv = vec2((shC.x + 0.01 + (shFlip ? 1.0 - fract(shU) : fract(shU)) * 0.98) / 8.0, (5.0 - shC.y + 0.004 + shV * 0.992) / 6.0);
  sampledDiffuseColor = textureGrad(uShopMap, shUv, shDx, shDy);
}`;

// Atlas material: per-vertex 'aTile' selects a 4x4 atlas cell, uv repeats inside it (fract + textureGrad).
// The ground atlas has G_ROWS rows instead of 4 (rows option); tile G_BRINE is a procedural surface: the salt pans.
const BRINE_FN = `
uniform float uTime; uniform float uSunset; uniform float uWet; uniform float uRain; uniform sampler2D uNoiseT, uGrainT;
float brH(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float brN(vec2 p) { return texture2D(uNoiseT, p * 0.03125).g; }`;
// water / crust limit: dry rim along the dykes, with irregular islands of crust
const BRINE_MAP = `
float brW = 0.0;
if (atRaw > ${G_POOL - 0.5} && atRaw < ${G_POOL + 0.5}) { // swimming pools: the net of light on the floor and a surface that mirrors
  brW = 0.75 * smoothstep(0.05, 0.2, sampledDiffuseColor.b - sampledDiffuseColor.r); vec2 pq = vWPos.xz;
  float pc = abs(brN(pq * 1.1 + uTime * 0.35) - brN(pq * 1.23 - uTime * 0.3 + 5.0)); sampledDiffuseColor.rgb *= 1.0 + brW * (0.75 * (1.0 - smoothstep(0.0, 0.16, pc)) - 0.12);
}
if (atRaw > ${G_BRINE - 0.5}) {
  vec2 brP = vWPos.xz;
  float brE = min(min(vAtUv.x, 1.0 - vAtUv.x), min(vAtUv.y, 1.0 - vAtUv.y));
  float brM = brN(brP * 0.16) * 0.6 + brN(brP * 0.55) * 0.3 + brN(brP * 1.9) * 0.1;
  brW = smoothstep(0.0, 0.05, brE - 0.015 - 0.17 * smoothstep(0.42, 0.85, brM));
  vec2 brC = vec2(mod(${G_SALT}.0, 4.0), ${G_ROWS - 1}.0 - floor(${G_SALT}.0 / 4.0)) * atCellS;
  vec4 brS = textureGrad(map, brC + 0.004 * atCellS * 4.0 + fract(brP / 8.0) * 0.968 * atCellS, dFdx(brP) * 0.121 * atCellS, dFdy(brP) * 0.121 * atCellS);
  // the crust ignores the brine tint, but turns pinkish where it is damp
  vec3 brT = max(vColor.rgb, vec3(0.04));
  sampledDiffuseColor.rgb = mix(brS.rgb * mix(vec3(1.0), brT * 1.25, 0.25 + 0.4 * smoothstep(0.0, 0.5, brW)) / brT, vec3(0.92 + 0.16 * brM), brW);
}`;
// open land (dry grass, salty earth, aprons): slow colour changes that hide the repetition of the tile from the air
const OPEN_MAP = `
if (atRaw > ${G_APRON - 0.5} && atRaw < ${G_DRYGRASS + 0.5}) {
  vec2 opP = vWPos.xz; float opN = brN(opP * 0.011) * 0.5 + brN(opP * 0.037 + 7.0) * 0.32 + brN(opP * 0.13) * 0.18;
  sampledDiffuseColor.rgb *= atRaw > ${G_DRYGRASS - 0.5} ? mix(vec3(0.72, 0.84, 0.62), vec3(1.2, 1.1, 1.02), smoothstep(0.25, 0.75, opN)) : vec3(0.88 + 0.22 * opN);
}`;
// asphalt: sun-bleached and darker areas, repair patches with tar seams, oil, covers; close up only what is thinner than a
// pixel from afar, so nothing sparkles from the air. Stone, lawns and sand: broad stains. South of the airport the sand
// runs into the grass in tongues instead of along a ruler
const streetMap = () => `
{
  vec2 gp = vWPos.xz; float gD = length(cameraPosition - vWPos), gK = 1.0 - smoothstep(35.0, 80.0, gD);
  float gN = ${LOWQ ? 'brN(gp * 0.13 + 3.0)' : 'brN(gp * 0.055 + 3.0) * 0.5 + brN(gp * 0.23) * 0.3 + brN(gp * 0.9) * 0.2'};
  if (atRaw < 3.5) {
    sampledDiffuseColor.rgb *= 0.76 + 0.48 * gN;
    ${LOWQ ? '' : `if (gK > 0.0) {
      vec2 c = floor(gp / vec2(7.0, 9.0)), f = fract(gp / vec2(7.0, 9.0)); float h = brH(c + 3.0);
      if (h < 0.24) { vec2 a = vec2(0.12 + h, 0.1 + 0.8 * h), b = a + vec2(0.3, 0.36) + 0.25 * brH(c + 8.0); vec2 e = min(f - a, b - f) * vec2(7.0, 9.0); float d = min(e.x, e.y) + (brN(gp * 3.0) - 0.5) * 0.12;
        sampledDiffuseColor.rgb *= mix(1.0, 0.8, smoothstep(-0.02, 0.02, d) * gK) * (1.0 - 0.45 * gK * (1.0 - smoothstep(0.03, 0.07, abs(d)))); }
      vec2 o = (fract(gp / 5.3) - 0.5) * 5.3 - (vec2(brH(floor(gp / 5.3)), brH(floor(gp / 5.3) + 4.0)) - 0.5) * 3.4; float ho = brH(floor(gp / 5.3) + 9.0);
      if (ho < 0.4) sampledDiffuseColor.rgb *= 1.0 - 0.42 * gK * (1.0 - smoothstep(0.0, 0.25 + ho, length(o) + (brN(gp * 7.0) - 0.5) * 0.3));
      vec2 q = (fract(gp / 23.0) - 0.5) * 23.0 - vec2(1.7, 4.0); float r = length(q);
      if (r < 0.42) sampledDiffuseColor.rgb = mix(sampledDiffuseColor.rgb, vec3(0.13, 0.125, 0.12) * (r > 0.36 ? 0.45 : 0.8 + 0.5 * step(0.5, fract(q.x * 9.0)) * step(0.5, fract(q.y * 9.0))), gK);
      sampledDiffuseColor.rgb *= 1.0 + gK * (brN(gp * 23.0) - 0.5) * 0.3;
    }
    { float cr = texture2D(uNoiseT, gp * 0.061).a * smoothstep(0.5, 0.68, brN(gp * 0.11 + 13.0)); sampledDiffuseColor.rgb *= 1.0 - 0.42 * cr * gK; }`}
  } else if (atRaw < 9.5 && atRaw > 5.5 && atRaw != 8.0) sampledDiffuseColor.rgb *= mix(vec3(0.86, 0.88, 0.8), vec3(1.14, 1.1, 1.04), smoothstep(0.25, 0.75, gN)) ${LOWQ ? '' : '* (1.0 + gK * (brN(gp * 14.0) - 0.5) * 0.35)'};
  ${LOWQ ? '' : 'if (atRaw == 7.0) sampledDiffuseColor.rgb *= vec3(0.98, 1.0, 1.1); // sand: paler'}
  else if (atRaw < 13.5) sampledDiffuseColor.rgb *= 0.86 + 0.26 * gN;
  if (atRaw > ${G_DRYGRASS - 0.5} && atRaw < ${G_DRYGRASS + 0.5} && vWPos.z > ${BZ1 - 1}.0) {
    float dS = smoothstep(-14.0, 8.0, gp.x - ${PROM_X1}.0 + 50.0 * brN(gp * 0.021) + 16.0 * brN(gp * 0.09) + 9.0 * brN(gp * 0.4));
    sampledDiffuseColor.rgb = mix(sampledDiffuseColor.rgb, vec3(0.66, 0.49, 0.25) / max(vColor.rgb, vec3(0.2)) * (0.92 + 0.16 * gN), dS);
  }
}`;
// close to the eye: small stones, joints and ripples of sand tilt the surface, and the sun glances off it at low angles
const FINE_GROUND = `
float gfD = length(cameraPosition - vWPos), gfK = 1.0 - smoothstep(12.0, 48.0, gfD), gfG = atRaw < 3.5 ? 0.55 : atRaw < 5.5 || atRaw == 8.0 || atRaw > 9.5 && atRaw < 13.5 && atRaw != 12.0 ? 0.42 : 0.0;
if (gfK > 0.0 && brW < 0.5) {
  vec2 gq = vWPos.xz; vec4 a = texture2D(uGrainT, gq * 0.62), b = texture2D(uGrainT, gq * 0.11 + 0.37); bool soft = atRaw > 5.5 && atRaw < 9.5 && atRaw != 8.0, sand = atRaw == 7.0 || atRaw == 19.0;
  float ka = atRaw < 3.5 ? 0.85 : soft ? 1.0 : 0.3, kb = soft ? 1.5 : atRaw < 3.5 ? 0.45 : 0.25;
  vec2 n = (a.xy - 0.5) * ka + (b.xy - 0.5) * kb;
  if (sand) { float rp = dot(gq, vec2(5.2, 1.7)) + (texture2D(uNoiseT, gq * 0.022).g - 0.5) * 34.0; n += vec2(0.95, 0.31) * cos(rp) * 0.16 * smoothstep(0.35, 0.65, texture2D(uNoiseT, gq * 0.004).b); }
  diffuseColor.rgb *= 1.0 + (a.b - 0.42) * gfK * (atRaw < 3.5 ? 1.1 : soft ? 0.8 : 0.35);
  if (!soft) normal = bumpN(normal, -vViewPosition, dot(sampledDiffuseColor.rgb, vec3(0.333)) * 0.022 * gfK);
  normal = normalize(normal + (viewMatrix * vec4(n.x, 0.0, n.y, 0.0)).xyz * gfK);
}`;
const FINE_SHEEN = `
if (gfG > 0.0 && uSunDirW.y > 0.0) {
  vec3 sV = (cameraPosition - vWPos) / gfD, sH = normalize(sV + uSunDirW), sN = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
  float sF = 0.04 + 0.96 * pow(1.0 - max(dot(sV, sH), 0.0), 5.0), sE = dot(reflectedLight.directDiffuse, vec3(0.333)) / max(dot(diffuseColor.rgb, vec3(0.333)), 0.03);
  outgoingLight += uSunCol * min(sE * sF * gfG * 4.0 * pow(max(dot(sN, sH), 0.0), 26.0), 0.9);
}`;
const WET_FN = `
float wtH(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
float wtN(vec2 p) { return texture2D(uNoiseT, p * 0.03125).b; }`;
// rain on the street. The puddles have the same shape as those of the post chain (gfx.js, wetGround), which adds the
// reflected lights in high quality; low has no chain, so there the sky, the darker stone and the lamps are made here
const wetStreet = (low) => `
if (uWet > 0.01 && vWPos.y > -0.2 && brW < 0.5 && dot(vNormal, viewMatrix[1].xyz) > 0.7) {
  vec3 wV = cameraPosition - vWPos; float wD = length(wV); wV /= wD;
  float pud = smoothstep(0.42, 0.62, wtN(vWPos.xz * 0.23) * 0.7 + wtN(vWPos.xz * 0.9) * 0.3) * uWet, wR = 0.0;
  if (uRain > 0.05 && wD < 28.0) for (int i = 0; i < 2; i++) {
    vec2 rp = vWPos.xz * (2.6 + 1.7 * float(i)) + float(i) * 7.3, rc = floor(rp), rf = fract(rp) - 0.5; float rh = wtH(rc + 11.0), rt = fract(uTime * (0.9 + rh * 0.6) + rh * 7.0);
    float rr = length(rf - (vec2(rh, wtH(rc + 5.0)) - 0.5) * 0.4); wR += (1.0 - smoothstep(0.02, 0.06, abs(rr - rt * 0.42))) * (1.0 - rt);
  }
  wR *= uRain * (0.3 + 0.7 * pud) * (1.0 - smoothstep(14.0, 28.0, wD));
  float wF = 0.03 + 0.97 * pow(1.0 - max(wV.y, 0.0), 5.0);
  vec3 wS = mix(uSkyHorizon, uSkyZenith, smoothstep(0.0, 0.8, wV.y));
  outgoingLight *= 1.0 - ${low ? '0.42 * uWet - 0.12 * pud' : '0.2 * pud'};
  outgoingLight += wS * wF * ${low ? '(0.3 * uWet + 0.5 * pud)' : '0.28 * pud'} + wS * wR * 0.13;
  ${low ? 'outgoingLight += uLampCol * texture2D(uLampGrid, (vWPos.xz - uLampRect.xy) * uLampRect.zw).r * uLampOn * (0.05 + 0.3 * wF) * (0.3 + pud);' : ''}
}`;
// thin still brine is a mirror at low angles: the sky dome again (gradient, sunset band, sun, clouds) on faint ripples
const brineReflect = (clouds) => `
if (brW > 0.003) {
  vec3 brV = cameraPosition - vWPos; float brD = length(brV); brV /= brD;
  vec2 brP = vWPos.xz; float brF = 1.0 / (1.0 + brD * 0.02);
  vec2 brG = (vec2(brN(brP * 2.6 + uTime * vec2(0.5, 0.2)), brN(brP * 2.9 - uTime * vec2(0.3, 0.45))) - 0.5) * 0.045 * brF;
  brG += vec2(cos(dot(brP, vec2(0.8, 0.35)) + uTime * 0.9), cos(dot(brP, vec2(-0.3, 0.95)) + uTime * 1.2)) * 0.006;
  vec3 brNr = normalize(vec3(-brG.x, 1.0, -brG.y));
  vec3 brR = reflect(-brV, brNr); brR.y = abs(brR.y);
  float brFr = 0.07 + 0.93 * pow(1.0 - max(dot(brNr, brV), 0.0), 3.2);
  vec3 brS = mix(uSkyHorizon, uSkyZenith, pow(smoothstep(0.0, 0.85, brR.y), 0.55));
  float brSd = max(dot(brR, uSunDirW), 0.0), brB = exp(-brR.y * 6.0);
  brS += uSunCol * brB * pow(brSd, 3.0) * (0.35 + 0.9 * uSunset);
  brS = mix(brS, vec3(0.9, 0.4, 0.5), brB * uSunset * 0.25 * (1.0 - brSd));
  ${clouds ? `{
    vec2 q = brR.xz / (brR.y + 0.12) * 2.08 + vec2(uTime * 0.0052, uTime * 0.00195);
    float c = 0.5 * brN(q) + 0.25 * brN(q * 2.03) + 0.125 * brN(q * 4.12) + 0.0625;
    c = smoothstep(0.52, 0.85, c) * smoothstep(0.0, 0.18, brR.y);
    vec3 cc = mix(mix(mix(vec3(1.0), uSkyHorizon * 1.15, 0.25), uSunCol * 1.3 + vec3(0.25, 0.08, 0.15), uSunset * 0.8), uSkyZenith * 1.8 + vec3(0.03, 0.03, 0.05), uNight);
    brS = mix(brS, cc, c * 0.8);
  }` : ''}
  brS += uSunCol * (pow(brSd, 900.0) * 9.0 + pow(brSd, 70.0) * 0.5) * smoothstep(-0.05, 0.03, uSunDirW.y);
  outgoingLight = mix(outgoingLight, mix(outgoingLight * 0.82, brS, brFr), brW);
}
#include <opaque_fragment>`;

// Facades: relief, rooms and shade without geometry. Everything hangs on the 4 x 4 window cells of the atlas tiles 0-8:
// rlCell = metres of one cell, rlPane = where its glass is (x0, x1, top, bottom; fractions, y from the top of the cell).
const FACADE_FN = `
vec2 rlCell(float t) { return t < 3.5 ? vec2(3.0, 3.6) : t < 5.5 ? vec2(3.5) : t < 6.5 ? vec2(3.2) : t < 7.5 ? vec2(3.0) : vec2(4.0, 3.5); }
vec4 rlPane(float t) { return t < 2.5 ? vec4(0.02, 0.98, 0.02, 0.8) : t < 3.5 ? vec4(0.0, 1.0, 0.266, 0.734) : t < 4.5 ? vec4(0.234, 0.797, 0.234, 0.844) : t < 5.5 ? vec4(0.125, 0.875, 0.156, 0.64) : t < 6.5 ? vec4(0.281, 0.719, 0.172, 0.766) : t < 7.5 ? vec4(0.297, 0.703, 0.219, 0.72) : vec4(0.05, 0.95, 0.05, 0.9); }
float rlQF(float t, float y) { vec4 q = rlPane(t); return (y - q.z) / (q.w - q.z); }
float atN(vec2 p) { return texture2D(uNoiseT, p * 0.03125).g; }`;
// relief from what is painted: joints, mouldings and frames catch the light (h = height in metres, vp = view position)
const BUMP_FN = `
vec3 bumpN(vec3 n, vec3 vp, float h) {
  vec3 sx = dFdx(vp), sy = dFdy(vp), r1 = cross(sy, n), r2 = cross(n, sx); float det = dot(sx, r1);
  vec3 g = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2); return normalize(abs(det) * n - g);
}`;
// glass sits 0.3 m behind the wall: the lintel and the jamb on the sun side throw a shadow on it. Walls get rain streaks
// and a dirty foot, and less sky light near the street
const facadeRelief = () => `
vec3 rlN = normalize((vec4(normal, 0.0) * viewMatrix).xyz), rlV = cameraPosition - vWPos; float rlD = length(rlV); rlV /= rlD;
vec3 rlT = normalize(vec3(rlN.z, 0.0, -rlN.x) + vec3(1e-5, 0.0, 0.0));
bool rlWall = abs(rlN.y) < 0.3, rlOn = rlWall && !shOn && atI < 8.5 && atFlag < 1.5;
vec2 rlC = atFlag > 0.5 ? vec2(4.0, 3.15) : rlCell(atI), rlP = vec2(fract(vAtUv.x * 4.0), 1.0 - fract(vAtUv.y * 4.0));
vec3 rlId = vec3(floor(vAtUv * 4.0 + 0.001), atI);
float rlSun = 1.0, rlAmb = 1.0, rlGlass = shOn ? 0.0 : smoothstep(0.35, 0.6, atRM.b);
if (rlWall) {
  float rlU = dot(vWPos.xz, rlT.xz), rlS = ${LOWQ ? 'atN(vec2(rlU * 1.7, vWPos.y * 0.12))' : 'atN(vec2(rlU * 0.9, vWPos.y * 0.09)) * 0.6 + atN(vec2(rlU * 3.7, vWPos.y * 0.21 + 9.0)) * 0.4'};
  if (!shOn) diffuseColor.rgb *= 1.0 - (1.0 - rlGlass) * (0.26 * smoothstep(0.45, 0.85, rlS) + 0.2 * (1.0 - smoothstep(0.0, 1.6, vWPos.y + rlS)));
  ${FINE ? `if (!shOn && rlGlass < 0.5 && rlD < 60.0) { // plaster: grain, hairline cracks and patches of an older coat
    float rk = 1.0 - smoothstep(22.0, 60.0, rlD); vec2 ru = vec2(rlU, vWPos.y); vec4 ra = texture2D(uGrainT, ru * 0.8), rb = texture2D(uNoiseT, ru * 0.11);
    diffuseColor.rgb *= 1.0 - rk * (0.24 * rb.a * smoothstep(0.55, 0.75, atN(ru * 0.33 + 3.0)) + 0.12 * smoothstep(0.7, 0.74, atN(ru * 0.21 + 21.0)));
    normal = bumpN(normal, -vViewPosition, dot(sampledDiffuseColor.rgb, vec3(0.333)) * 0.05 * rk);
    normal = normalize(normal + (viewMatrix * vec4(rlT * (ra.x - 0.5) + vec3(0.0, ra.y - 0.5, 0.0), 0.0)).xyz * 0.34 * rk);
  }` : ''}
  rlAmb = mix(shOn ? 0.8 : 0.66, 1.0, smoothstep(-0.5, 4.5, vWPos.y)) * (atI < 3.5 ? mix(0.82, 1.0, smoothstep(0.0, 45.0, vWPos.y)) : 1.0);
}
if (rlOn) {
  if (atI < 2.5) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.3, 0.5, 0.2))) * vec3(0.94, 1.0, 1.06), 0.55); // coloured glass, not coloured paint
  vec4 rlQ = rlPane(atI); float rlL = dot(uSunDirW, rlN), rlW = dot(uSunDirW, rlT), rlE = 0.3, rlX = (rlD * 0.003 + 0.012) / max(abs(dot(rlV, rlN)), 0.25);
  float rlDy = (rlP.y - rlQ.z) * rlC.y, rlDx = (rlW > 0.0 ? rlQ.y - rlP.x : rlP.x - rlQ.x) * rlC.x;
  if (rlL > 0.02 && rlGlass > 0.0) { float sy = rlE * uSunDirW.y / rlL, sx = rlE * abs(rlW) / rlL;
    rlSun = 1.0 - rlGlass * 0.9 * max(1.0 - smoothstep(sy - rlX, sy + rlX, rlDy), 1.0 - smoothstep(sx - rlX, sx + rlX, rlDx));
    rlSun = mix(rlSun, 1.0 - rlGlass * 0.45, smoothstep(90.0, 220.0, rlD)); } // from afar only the average
  rlAmb *= 1.0 - rlGlass * 0.45 * exp(-max(rlDy, 0.0) * 2.6);
  // glass is dark, what it shows is the room and the sky; the gradient painted in the atlas is only a hint
  diffuseColor.rgb *= mix(1.0, 0.5, rlGlass * (1.0 - 0.4 * uNight));
}`;
// a room behind every window up to ~110 m: the ray goes on into a box of one cell and finds wall, floor, ceiling or furniture
const FACADE_ROOMS = `
if (rlOn && rlGlass > 0.1 && rlD < 120.0) {
  float imK = rlGlass * (1.0 - smoothstep(55.0, 120.0, rlD));
  float h1 = atHash(rlId + 2.3), h2 = atHash(rlId + 4.9), h3 = atHash(rlId + 8.1);
  vec3 rd = vec3(-dot(rlV, rlT), -rlV.y, max(dot(rlV, rlN), 0.03)), ro = vec3(rlP.x * rlC.x, (1.0 - rlP.y) * rlC.y, 0.0);
  rd.xy += step(abs(rd.xy), vec2(1e-4)) * 2e-4;
  vec3 tt = vec3(((rd.x > 0.0 ? rlC.x : 0.0) - ro.x) / rd.x, ((rd.y > 0.0 ? rlC.y - 0.35 : 0.12) - ro.y) / rd.y, (2.6 + 3.4 * h1) / rd.z);
  if (tt.y < 0.0) tt.y = 0.0;
  float t = min(tt.x, min(tt.y, tt.z)); vec3 hp = ro + rd * t;
  vec3 wc = mix(vec3(0.72, 0.68, 0.6), h2 < 0.3 ? vec3(0.42, 0.56, 0.6) : h2 < 0.6 ? vec3(0.66, 0.42, 0.32) : vec3(0.6, 0.62, 0.42), 0.55 * h3), c;
  if (t >= tt.z) { float q = floor(hp.x * 1.4 + h1 * 9.0), k = atHash(vec3(q, rlId.xy)); c = wc; if (hp.y < 0.5 + 1.5 * k) c *= mix(vec3(0.3, 0.24, 0.2), vec3(0.55, 0.5, 0.5), h3); else if (k > 0.55 && hp.y > 1.5 && hp.y < 2.3 && fract(hp.x * 1.4 + h1 * 9.0) > 0.25) c = mix(vec3(0.9, 0.5, 0.35), vec3(0.3, 0.6, 0.75), h1); }
  else if (t >= tt.y) { c = rd.y > 0.0 ? vec3(0.85) + 2.2 * atLit * step(abs(hp.x - rlC.x * 0.5), 0.3) * step(abs(fract(hp.z * 0.45) - 0.5), 0.3) : vec3(0.36, 0.29, 0.23); }
  else c = wc * 0.75;
  // blinds and curtains
  if (h3 > 0.62) { float dr = h3 > 0.84 ? step(abs(rlP.x - 0.5), 0.5 * fract(h3 * 37.0)) : step(rlQF(atI, rlP.y), 0.25 + 0.6 * fract(h3 * 53.0)); if (h3 > 0.84) dr = 1.0 - dr; c = mix(c, vec3(0.78, 0.74, 0.66) * (0.85 + 0.15 * (1.0 - smoothstep(14.0, 40.0, rlD)) * sin(h3 > 0.84 ? rlP.x * 90.0 : rlP.y * 110.0)), dr); hp.z *= 1.0 - dr; }
  vec3 dayC = c * dot(uSkyHorizon, vec3(0.33)) * (1.0 - uNight) * 0.34 / (1.0 + hp.z * 0.55);
  // a lamp on the ceiling lights the room unevenly; somebody stands at some windows, and a few rooms only have the television on
  vec3 lq = hp - vec3(rlC.x * (0.3 + 0.4 * h2), rlC.y - 0.7, 1.3 + h1); float lp = 0.42 + 2.3 / (1.0 + dot(lq, lq) * 1.1), tv = step(0.9, fract(h1 * 17.0));
  if (h2 > 0.8 && t > 1.5 / rd.z * 0.999 && atRaw < 160.0) { vec2 sp = (ro + rd * (1.5 / rd.z)).xy - vec2(rlC.x * (0.25 + 0.5 * h1), 0.0); if (length((sp - vec2(0.0, 1.62)) * vec2(1.0, 0.85)) < 0.125 || abs(sp.x) < 0.24 - 0.1 * smoothstep(1.15, 1.5, sp.y) && sp.y < 1.5) lp *= 0.12; }
  vec3 nigC = c * mix(atTint, vec3(0.25, 0.42, 0.9) * (0.55 + 0.3 * atHash(vec3(floor(uTime * 5.0 + h1 * 50.0), h1, 2.0))), tv) * atLit * lp;
  totalEmissiveRadiance = mix(totalEmissiveRadiance, nigC, imK * step(0.001, atLit)) + dayC * imK * (1.0 - atLit);
}`;
const FACADE_LIGHT = `
reflectedLight.directDiffuse *= rlSun; reflectedLight.indirectDiffuse *= rlAmb;`;

function patchAtlasMaterial(mat, U, { rm = false, emi = false, reflect = false, key = 'atlas', rows = 4 } = {}) {
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uNight: U.uNight, uSkyZenith: U.uSkyZenith, uSkyHorizon: U.uSkyHorizon, uSunDirW: U.uSunDirW, uSunCol: U.uSunCol, uLitFrac: U.uLitFrac, uLitEpoch: U.uLitEpoch, uNoiseT: U.uNoiseT, uGrainT: U.uGrainT, uTime: U.uTime });
    const ground = key === 'ground';
    if (ground) Object.assign(sh.uniforms, { uSunset: U.uSunset, uWet: U.uWet, uRain: U.uRain });
    if (rm) sh.uniforms.uRM = { value: rm };
    if (emi) Object.assign(sh.uniforms, { uShopMap: U.uShopMap, uShopEmi: U.uShopEmi, uHour: U.uHour, uHole: U.uHole, uHoleN: U.uHoleN });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aTile;\nvarying vec2 vAtUv;\nvarying float vAtTile;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvAtUv = uv; vAtTile = aTile;');
    // courts, roads and paint lie 1 to 6 cm over the lots: from the air that is less than one step of the depth buffer, so each
    // layer is also drawn a few steps nearer (18 cm nearer at 200 m, nothing near the ground)
    if (ground) sh.vertexShader = sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nif (position.y > 0.004 && position.y < 0.2) gl_Position.z -= gl_Position.w * 3.0e-7 * min(position.y * 100.0, 3.0);');
    let f = sh.fragmentShader
      .replace('#include <common>', `#include <common>
uniform float uNight; uniform vec3 uSkyZenith; uniform vec3 uSkyHorizon; uniform vec3 uSunDirW; uniform vec3 uSunCol;
uniform float uLitFrac; uniform float uLitEpoch;
${rm ? 'uniform sampler2D uRM;' : ''}
${emi ? 'uniform sampler2D uShopMap; uniform sampler2D uShopEmi; uniform float uHour; uniform vec4 uHole[12]; uniform int uHoleN;' : ''}
varying vec2 vAtUv; varying float vAtTile;
float atHash(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
const vec2 atCellS = vec2(0.25, ${(1 / rows).toFixed(8)});
${ground ? BRINE_FN + WET_FN : ''}
${emi ? 'uniform sampler2D uNoiseT, uGrainT; uniform float uTime;' + SHOP_GLSL_FN + FACADE_FN : ''}
${FINE ? BUMP_FN : ''}`)
      .replace('#include <map_fragment>', `
${emi ? `// real premises (shopfronts.js) stand behind these openings: centre x, z and normal of each one
if (uHoleN > 0 && vWPos.y < 3.42 && vWPos.y > 0.1) for (int i = 0; i < 12; i++) { if (i >= uHoleN) break; vec2 hd = vWPos.xz - uHole[i].xy; if (abs(dot(hd, uHole[i].zw)) < 0.06 && abs(hd.x * uHole[i].w - hd.y * uHole[i].z) < 1.87) discard; }` : ''}
// aTile = atlas tile (0-15) + 16 * shop-face seed (shop fronts only)
float atRaw = floor(vAtTile + 0.5);
float atI = ${ground ? 'atRaw' : 'mod(atRaw, 16.0)'};
vec2 atOff = vec2(mod(atI, 4.0), ${rows - 1}.0 - floor(atI / 4.0)) * atCellS;
vec2 atUv = atOff + 0.016 * atCellS + fract(vAtUv) * 0.968 * atCellS;
vec2 atDx = dFdx(vAtUv) * 0.968 * atCellS; vec2 atDy = dFdy(vAtUv) * 0.968 * atCellS;
vec4 sampledDiffuseColor = textureGrad(map, atUv, atDx, atDy);
${ground ? BRINE_MAP + OPEN_MAP + streetMap() : ''}
${emi ? SHOP_GLSL_MAP : ''}
${emi ? 'float atFlag = shOn ? 0.0 : floor(atRaw / 16.0 + 0.001);\nif (atFlag > 1.5) sampledDiffuseColor.rgb = vec3(0.84, 0.83, 0.80) * mix(1.0, clamp(dot(sampledDiffuseColor.rgb, vec3(0.333)) / 0.5, 0.0, 1.25), 0.35);' : ''}
diffuseColor *= sampledDiffuseColor;
${rm ? 'vec4 atRM = textureGrad(uRM, atUv, atDx, atDy);' : ''}
`);
    if (emi) f = f.replace('#include <emissivemap_fragment>', `
// night windows: each pane has a threshold (atRM.r, 1 = never lit). The threshold is re-scrambled per facade
// repetition so whole floors never switch together; the lit fraction follows the hour (busy evening, few
// late-night windows) and a few panes toggle every ~10 game minutes.
float atLit = 0.0;
vec3 atTint = vec3(1.0);
if (uNight >= 0.02) {
  // per-window id (facade repetition + 4x4 cell); thresholds stay monotone in atRM.r so filtered pane
  // borders fade out cleanly instead of sparkling
  vec2 atRep = floor(vAtUv + 0.001);
  vec2 atCell = floor(fract(vAtUv) * 4.0);
  vec3 atWin = vec3(atRep * 4.0 + atCell, atI);
  float atH = atHash(atWin);
  float atR = atRM.r;
  float atThr = atR + (atH - 0.5) * 0.6 * (1.0 - smoothstep(0.9, 0.985, atR));
  atLit = step(atThr, uLitFrac);
  if (atFlag > 0.5 && atFlag < 1.5) atLit = 1.0;
  else if (atHash(atWin + vec3(17.0, 3.0, uLitEpoch)) < 0.04 && atR < 0.9) atLit = 1.0 - atLit;
  float atC = fract(atH * 13.7);
  atTint = atC < 0.62 ? vec3(1.0, 0.56, 0.24) : atC < 0.78 ? vec3(1.0, 0.74, 0.46) : atC < 0.88 ? vec3(0.42, 0.62, 1.0)
         : atC < 0.95 ? vec3(0.62, 1.0, 0.72) : vec3(1.0, 0.45, 0.85);
  atTint *= 0.5 + 0.25 * fract(atH * 41.3);
  if (atFlag > 0.5 && atFlag < 1.5) atTint = vec3(0.95, 0.66, 0.4) * (0.55 + 0.2 * fract(atH * 41.3));
}
if (shOn) {
  // shop fronts: lit interior while open (dimmer by day), sign band lit only while open; shutters stay dark
  vec3 shE = textureGrad(uShopEmi, shUv, shDx, shDy).rgb;
  float shWin = smoothstep(0.02, 0.1, dot(shE, vec3(0.333))) * (1.0 - shSignF);
  totalEmissiveRadiance = shE * shOpen * mix(mix(0.3, 1.05, uNight), mix(0.12, 2.0, uNight), shSignF);
  atRM.b = shOpen * shWin * mix(0.32, 0.12, uNight);
  atLit = 0.0;
} else if (atLit > 0.0) { // most panes are dark: no light, no fetch
  vec3 atE = textureGrad(emissiveMap, atUv, atDx, atDy).rgb;
  float atLum = dot(atE, vec3(0.299, 0.587, 0.114));
  totalEmissiveRadiance = vec3(atLum) * atTint * atLit * (atFlag > 0.5 ? 1.15 : 0.62 + 0.95 * fract(vAtUv.y * 4.0) * fract(vAtUv.y * 4.0)); // brighter toward the ceiling lamp
} else totalEmissiveRadiance = vec3(0.0);` + facadeRelief() + (LOWQ ? '' : FACADE_ROOMS)).replace('#include <aomap_fragment>', FACADE_LIGHT + '\n#include <aomap_fragment>');
    if (ground) f = f.replace('#include <opaque_fragment>', (FINE ? FINE_SHEEN : '') + wetStreet(LOWQ) + brineReflect(!LOWQ)).replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + (FINE ? FINE_GROUND : ''))
      // foot of the buildings: less sky light on the ground beside a wall (green channel of the lamp grid, see _makeLampGrid)
      .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= 1.0 + 0.45 * uNight; reflectedLight.indirectDiffuse *= 1.0 - 0.6 * texture2D(uLampGrid, (vWPos.xz - uLampRect.xy) * uLampRect.zw).g * (1.0 - smoothstep(0.5, 3.0, vWPos.y));\n#include <aomap_fragment>');
    if (reflect) f = f.replace('#include <opaque_fragment>', `
if (atRM.b > 0.012) { // the bare wall mirrors nothing
  // every pane hangs a little differently, so the mirrored skyline breaks up from window to window
  vec3 rN = normalize(rlN + (vec3(atHash(rlId), atHash(rlId + 5.1), atHash(rlId + 9.7)) - 0.5) * 0.035 / (1.0 + rlD * 0.012));
  vec3 rW = reflect(-rlV, rN);
  bool rTw = !shOn && atI < 2.5; float fres = mix(rTw ? 0.3 : 0.05, 1.0, pow(1.0 - max(dot(rN, rlV), 0.0), 4.0)); // coated glass of the towers mirrors a third of the light even head on
  vec3 sky = mix(uSkyHorizon * 0.9, uSkyZenith, pow(smoothstep(0.0, 0.8, rW.y), 0.6));
  ${LOWQ ? '' : 'if (atRM.b > 0.1 && rW.y > 0.0) { vec2 rC = rW.xz / (rW.y + 0.14) * 1.5; float rK = smoothstep(0.5, 0.8, atN(rC) * 0.65 + atN(rC * 2.7) * 0.35); sky = mix(sky, mix(vec3(0.95), uSkyHorizon * 1.2, 0.4) * (1.0 - 0.9 * uNight), rK * 0.6); }'}
  // the city across the street: blocks of different heights along the horizon
  float rA = atan(rW.z, rW.x) * 9.0, rH = 0.06 + 0.42 * atHash(vec3(floor(rA), 3.0, 7.0)) * atHash(vec3(floor(rA), 8.0, 1.0));
  float rB = 1.0 - smoothstep(rH - 0.02, rH + 0.02, rW.y);
  sky = mix(sky, uSkyHorizon * mix(0.42, 0.2, atHash(vec3(floor(rA), 1.0, 2.0))) + vec3(0.02), rB * 0.85);
  sky = mix(sky, uSkyHorizon * 0.3 + vec3(0.03), 1.0 - smoothstep(-0.25, 0.0, rW.y));
  if (!shOn) sky *= mix(vec3(1.0), atI < 0.5 || atI > 2.5 ? vec3(0.78, 0.94, 1.1) : atI < 1.5 ? vec3(0.76, 1.04, 1.0) : vec3(1.14, 0.96, 0.78), 0.75 * (1.0 - fres) * step(atI, 2.5) + 0.2);
  float sunS = pow(max(dot(rW, uSunDirW), 0.0), 350.0) * (1.0 - rB);
  float glass = atRM.b * (1.0 - atLit * 0.7);
  outgoingLight = mix(outgoingLight, sky * 0.95, glass * fres * 0.8) + glass * (sky * (shOn ? 0.1 : atI < 2.5 ? 0.2 : 0.1) + uSunCol * sunS * 6.0);
}
#include <opaque_fragment>`);
    sh.fragmentShader = f;
    injectWorldLight(sh, U);
  };
  mat.customProgramCacheKey = () => key;
  return mat;
}

// relief: ledges sink into the tone of the glass before they are thinner than a pixel (white lines crawl from the air)
function patchProp(mat, U, relief = false) {
  mat.onBeforeCompile = (sh) => {
    if (relief) sh.uniforms.uSkyHorizon = U.uSkyHorizon;
    if (!LOWQ) { // plain paint is never plain: uneven tone, rain streaks under the ledges, dust near the ground
      sh.uniforms.uNoiseT = U.uNoiseT; sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uNoiseT;').replace('#include <color_fragment>', `#include <color_fragment>
{ vec3 P = vWPos; vec3 N = abs(normalize((vec4(vNormal, 0.0) * viewMatrix).xyz)); float h = P.x * N.z + P.z * N.x; float a = texture2D(uNoiseT, vec2(h, P.y + P.x * N.y + P.z * N.y) / 5.5).b, b = texture2D(uNoiseT, vec2(h / 1.1, P.y / 9.0)).b, f = 1.0 - smoothstep(30.0, 110.0, length(cameraPosition - P)), w = 1.0 - smoothstep(0.55, 0.9, N.y);
  diffuseColor.rgb *= 1.0 + f * ((a - 0.5) * 0.26 - w * smoothstep(0.55, 0.85, b) * 0.15); }`); }
    if (relief) sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uSkyHorizon;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * uSkyHorizon * 0.42;').replace('#include <color_fragment>', `#include <color_fragment>
{ float rD = length(cameraPosition - vWPos), rK = smoothstep(60.0, 180.0, rD); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.333))) * vec3(0.3, 0.42, 0.48), rK); }`);
    injectWorldLight(sh, U);
  };
  mat.customProgramCacheKey = () => (relief ? 'relief' : 'prop');
  return mat;
}

// the mountains round the bay: woods, dry grass and bare rock painted per pixel, with the relief of the tree tops in the light
function patchHill(mat, U) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uNoiseT = U.uNoiseT;
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uNoiseT; float hlW = 0.0, hlR = 0.0;\nfloat hlN(vec2 p) { return texture2D(uNoiseT, p).b; }')
      .replace('#include <color_fragment>', `#include <color_fragment>
{ vec3 P = vWPos; vec3 N = normalize((vec4(vNormal, 0.0) * viewMatrix).xyz); vec2 q = P.xz;
  float a = hlN(q / 9000.0), b = hlN(q / 2600.0 + 0.37), c = hlN(q / 700.0 + P.y / 2400.0), d = hlN(q / 170.0 + P.y / 520.0), st = 1.0 - N.y;
  hlR = smoothstep(0.30, 0.52, st + (c - 0.5) * 0.30 + (d - 0.5) * 0.18 + smoothstep(120.0, 260.0, P.y) * 0.10);
  hlW = smoothstep(0.47, 0.56, a * 0.55 + b * 0.45 + (c - 0.5) * 0.16 - st * 0.12 - smoothstep(150.0, 250.0, P.y) * 0.12) * (1.0 - hlR);
  vec3 dry = mix(vec3(0.42, 0.37, 0.17), vec3(0.27, 0.31, 0.12), smoothstep(0.35, 0.65, b + (c - 0.5) * 0.4)) * (0.82 + 0.36 * d), wood = mix(vec3(0.075, 0.125, 0.045), vec3(0.145, 0.195, 0.07), d) * (0.75 + 0.5 * c);
  float band = hlN(vec2(q.x * 0.0011 + q.y * 0.0007, P.y / 34.0)); vec3 rock = mix(vec3(0.36, 0.31, 0.25), vec3(0.56, 0.50, 0.41), band * 0.6 + d * 0.4);
  diffuseColor.rgb = mix(mix(dry, wood, hlW), rock, hlR); }`)
      .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
{ vec2 q = vWPos.xz / 170.0 + vWPos.y / 520.0; float e = 0.012, k0 = hlN(q); vec3 g = vec3(k0 - hlN(q + vec2(e, 0.0)), 0.0, k0 - hlN(q + vec2(0.0, e)));
  normal = normalize(normal + (viewMatrix * vec4(g, 0.0)).xyz * (1.4 + 2.6 * hlW + 2.0 * hlR) * (1.0 - smoothstep(1200.0, 3200.0, length(cameraPosition - vWPos)))); }`);
    injectWorldLight(sh, U);
  };
  mat.customProgramCacheKey = () => 'hill'; return mat;
}

function patchFoliage(mat, U) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = U.uTime; sh.uniforms.uDayOpen = U.uDayOpen; sh.uniforms.uNoiseT = U.uNoiseT;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aSway; attribute vec2 aLeaf; varying vec2 vLeaf;\nuniform float uTime; uniform float uDayOpen;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
vLeaf = aLeaf;
float swA = max(aSway, 0.0);
float swP = uTime * 1.3 + position.x * 0.07 + position.z * 0.05;
transformed.x += sin(swP) * swA * 0.22 + sin(swP * 2.7) * max(swA - 1.0, 0.0) * 0.12;
transformed.z += cos(swP * 0.8) * swA * 0.16;
transformed.y += sin(swP * 3.1) * max(swA - 1.0, 0.0) * 0.1;
// aSway = -1: day-only street props (café tables, fruit / flower stands) are folded away outside 8:00-21:00
if (aSway < -0.5 && uDayOpen < 0.5) transformed = vec3(0.0, -60.0, 0.0);`);
    // aLeaf: (0, 0) = plain prop; x = 0.1 = ball of leaves, y = height in the crown; x >= 0.2 = palm frond, x = along, y = across.
    // The gaps between leaflets and the ragged outline of the crowns are cut here, no texture and no extra triangles
    sh.uniforms.uSunDirW = U.uSunDirW; sh.uniforms.uSunCol = U.uSunCol;
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec2 vLeaf; uniform vec3 uSunDirW; uniform vec3 uSunCol;
float lfH(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
${LOWQ ? 'uniform sampler2D uNoiseT; float lfN(vec3 p) { return mix(texture2D(uNoiseT, (p.xy + p.z * vec2(0.5, 0.9)) * 0.03125).g, texture2D(uNoiseT, (p.zy + p.x * vec2(-0.5, 0.9)) * 0.03125).b, 0.5); }' : `float lfN(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); vec2 e = vec2(0.0, 1.0);
  return mix(mix(mix(lfH(i), lfH(i + e.yxx), f.x), mix(lfH(i + e.xyx), lfH(i + e.yyx), f.x), f.y), mix(mix(lfH(i + e.xxy), lfH(i + e.yxy), f.x), mix(lfH(i + e.xyy), lfH(i + 1.0), f.x), f.y), f.z); }`}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
float lfThin = 0.0;
if (vLeaf.x > 0.17) {
  float lS = (vLeaf.x - 0.2) * 1.25, lD = abs(vLeaf.y - 0.5) * 2.0, lQ = (lS - lD * 0.1) * 17.0, lW = fwidth(lQ);
  float lT = abs(fract(lQ) - 0.5) * 2.0, lB = mix(1.02 - 0.72 * lD, 1.1, smoothstep(0.35, 0.9, lW));
  if (lD > 0.1 && lT > lB) discard;
  diffuseColor.rgb *= mix(1.0, 0.8 + 0.32 * (1.0 - lT), 1.0 - smoothstep(0.3, 0.8, lW)) * mix(0.75, 1.08, smoothstep(0.02, 0.25, lD));
  lfThin = 0.55;
} else if (vLeaf.x > 0.105) { // sprig: broad leaves on both sides of a twig
  float lU = (vLeaf.x - 0.1098) * 63.7 - 1.0, lA = abs(lU), lE = 0.97 * sqrt(max(sin(3.1416 * clamp(vLeaf.y * 0.95 + 0.03, 0.0, 1.0)), 0.0)), lT = lA / max(lE, 0.01), lQ = vLeaf.y * 6.0 - lA * 2.4 + step(0.0, lU) * 0.5, lW = fwidth(vLeaf.y) * 6.0;
  float lB = mix(0.5 * sqrt(max(sin(3.1416 * clamp(lT * 0.95 + 0.05, 0.0, 1.0)), 0.0)), 0.4 * step(lT, 0.85), smoothstep(0.35, 1.0, lW)), lC = abs(fract(lQ) - 0.5);
  if (lT > 1.0 || lA > 0.03 && lC > lB) discard;
  diffuseColor.rgb *= (0.72 + 0.6 * lfH(vec3(floor(lQ), step(0.0, lU), floor(vWPos.x)))) * mix(1.0, 0.82 + 0.5 * lC, 1.0 - smoothstep(0.3, 0.9, lW)) * mix(1.0, 1.25, step(lC, 0.03));
  if (!gl_FrontFacing) normal = -normal;
  lfThin = 0.5;
} else if (vLeaf.x > 0.05) {
  float lD = length(vViewPosition), lK = 1.0 - smoothstep(30.0, 110.0, lD);
  float lN = lfN(vWPos * 1.9) * 0.45 + 0.55 * ${LOWQ ? 'mix(0.5, texture2D(uNoiseT, (vWPos.xy + vWPos.z * vec2(0.5, 0.9)) * 0.22).g, lK)' : 'mix(0.5, lfN(vWPos * vec3(6.0, 8.0, 6.0)) * 0.5 + lfN(vWPos * vec3(15.0, 19.0, 15.0) + 7.0) * 0.5, lK)'};
  float lF = abs(dot(normal, normalize(vViewPosition)));
  if (lF < (lN - 0.24) * 1.55) discard;
  diffuseColor.rgb *= mix(1.0, 0.42 + 1.35 * smoothstep(0.25, 0.72, lN), 0.45 + 0.55 * lK) * mix(0.66, 1.18, vLeaf.y);
  if (!gl_FrontFacing) { diffuseColor.rgb *= 0.7; normal = -normal; } // the far side seen through the gaps: lit from outside too
  normal = normalize(normal + (lN - 0.5) * 2.2 * vec3(sin(vWPos.x * 9.0 + vWPos.y * 5.0), 0.7, cos(vWPos.z * 9.0 - vWPos.y * 4.0)) * (0.3 + 0.7 * lK));
  lfThin = 0.25;
}`)
      // light through the leaves when the sun is behind them
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
if (lfThin > 0.0) { vec3 lV = normalize(vWPos - cameraPosition); totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 1.05, 0.45) * uSunCol * (pow(max(dot(lV, uSunDirW), 0.0), 3.0) * 0.8 + 0.08) * lfThin * smoothstep(-0.02, 0.1, uSunDirW.y); }`);
    injectWorldLight(sh, U);
  };
  mat.customProgramCacheKey = () => 'foliage';
  return mat;
}

function patchSign(mat, U) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uDayOpen = U.uDayOpen;
    // quads emitted with u + 10 are day-only (A-frame boards of day shops): folded away outside 8:00-21:00
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uDayOpen;')
      .replace('#include <uv_vertex>', `#include <uv_vertex>
#ifdef USE_MAP
if (uv.x > 5.0) vMapUv.x -= 10.0;
#endif
#ifdef USE_EMISSIVEMAP
if (uv.x > 5.0) vEmissiveMapUv.x -= 10.0;
#endif`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
if (uv.x > 5.0 && uDayOpen < 0.5) transformed = vec3(0.0, -60.0, 0.0);`);
    // free-standing letters: transparent texels are black, so undo their share in the filtered colour
    sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb /= max(diffuseColor.a, 0.2);').replace('#include <emissivemap_fragment>', `
#ifdef USE_EMISSIVEMAP
  totalEmissiveRadiance *= texture2D(emissiveMap, vEmissiveMapUv).rgb * vColor.rgb;
#endif`);
  };
  mat.customProgramCacheKey = () => 'sign';
  return mat;
}

// ---------------------------------------------------------------------------------------------
// Templates (procedural props merged into chunk geometry)
// ---------------------------------------------------------------------------------------------
function makeTemplates() {
  const T = {};
  const cyl = (rt, rb, h, seg = 6) => new THREE.CylinderGeometry(rt, rb, Math.max(h, 0.01), Math.min(seg, 8), 1, h > 1.5);
  const boxG = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  // palms (foliage bucket, with sway)
  const palm = (h, bend, seed) => {
    const rng = makeRng(seed); const t = new Template();
    const verts = [], tris = [], cols = [];
    const LV = 4, RS = 5;
    for (let i = 0; i <= LV; i++) {
      const s = i / LV, y = s * h, ox = bend * s * s * h * 0.12, rad = i ? lerp(0.25, 0.16, s) : 0.36;
      for (let k = 0; k < RS; k++) { const a = k / RS * TAU; verts.push([ox + Math.cos(a) * rad, y, Math.sin(a) * rad]); cols.push(i % 2 ? '#8a6a48' : '#6f533a'); }
    }
    for (let i = 0; i < LV; i++) for (let k = 0; k < RS; k++) {
      const a = i * RS + k, b = i * RS + (k + 1) % RS, c = a + RS, d = b + RS;
      tris.push([a, c, b], [b, c, d]);
    }
    t.raw(verts, tris, (k) => cols[k], (P) => (P[1] / h) * 0.9 * (h / 10));
    const top = [bend * h * 0.12, h, 0];
    // crown: a ring of long arched fronds, a younger upright one inside; cross section like a roof
    const fronds = 11;
    for (let f = 0; f < fronds; f++) {
      const up = f % 3 === 2, a = f / fronds * TAU + rng() * 0.35, L = (up ? 2.7 : 3.5) + rng() * 1.0, lift = up ? 1.7 + rng() * 0.5 : 0.75 + rng() * 0.8, drop = up ? 1.0 : 1.9 + rng() * 1.0;
      const dx = Math.cos(a), dz = Math.sin(a), px = -dz, pz = dx, fv = [], ft = [], fc = [], fl = [], N = 3;
      const g1 = new THREE.Color(f === 4 ? '#a8a04c' : '#4c8f35').lerp(new THREE.Color('#8fbb4c'), rng() * 0.45);
      for (let i = 0; i <= N; i++) {
        const q = i / N, cx = top[0] + dx * q * L * (1 - 0.12 * q), cz = top[2] + dz * q * L * (1 - 0.12 * q), cy = top[1] + Math.sin(q * Math.PI * 0.6) * lift - q * q * drop, w = [0.3, 0.95, 0.85, 0.1][i], c = '#' + g1.clone().multiplyScalar(0.72 + q * 0.4).getHexString();
        fv.push([cx + px * w, cy - w * 0.42, cz + pz * w], [cx, cy + 0.06, cz], [cx - px * w, cy - w * 0.42, cz - pz * w]); fc.push(c, c, c); fl.push([q, 0], [q, 0.5], [q, 1]);
      }
      for (let i = 0; i < N; i++) { const b = i * 3; ft.push([b, b + 3, b + 1], [b + 1, b + 3, b + 4], [b + 1, b + 4, b + 2], [b + 2, b + 4, b + 5]); }
      t.frond(fv, ft, (k) => fc[k], (P) => 0.9 * (h / 10) + 0.6 * Math.hypot(P[0] - top[0], P[2] - top[2]) / L, fl);
    }
    for (let k = 0; k < 2; k++) t.add(new THREE.OctahedronGeometry(0.22, 0), M4(top[0] + Math.cos(k * 2.7) * 0.25, h - 0.35, Math.sin(k * 2.7) * 0.25), '#5a3d1e', 0.9 * h / 10);
    return t;
  };
  T.palms = [palm(8, 1.2, 1), palm(10.5, -0.8, 2), palm(12.5, 1.6, 3), palm(7, 0.3, 4)];
  // far palm proxy (~18 tris instead of ~190): straight 3-sided trunk + 6 single-quad drooping fronds
  const palmFar = (h, bend, seed) => {
    const rng = makeRng(seed + 50); const t = new Template();
    const tx = bend * h * 0.12, verts = [], tris = [], cols = [];
    for (let k = 0; k < 3; k++) { const a = k / 3 * TAU; verts.push([Math.cos(a) * 0.3, 0, Math.sin(a) * 0.3], [tx + Math.cos(a) * 0.18, h, Math.sin(a) * 0.18]); cols.push('#6f533a', '#8a6a48'); }
    for (let k = 0; k < 3; k++) { const a = k * 2, b = ((k + 1) % 3) * 2; tris.push([a, a + 1, b], [b, a + 1, b + 1]); }
    t.raw(verts, tris, (k) => cols[k], (P) => (P[1] / h) * 0.9 * (h / 10));
    for (let f = 0; f < 7; f++) {
      const a = f / 7 * TAU + rng() * 0.4, L = 3.7 + rng() * 0.8, dx = Math.cos(a), dz = Math.sin(a), px = -dz, pz = dx, m = 0.55, w = 0.85;
      const fv = [[tx, h + 0.1, 0], [tx + dx * L * m + px * w, h + 0.3, dz * L * m + pz * w], [tx + dx * L * m, h + 0.7, dz * L * m], [tx + dx * L * m - px * w, h + 0.3, dz * L * m - pz * w], [tx + dx * L, h - 1.4, dz * L]];
      t.frond(fv, [[0, 1, 2], [0, 2, 3], [1, 4, 2], [2, 4, 3]], (k) => (k === 4 ? '#8ab04a' : k === 0 ? '#36692a' : '#568f3a'), (P) => 0.9 * (h / 10) + 0.6 * Math.hypot(P[0] - tx, P[2]) / L, [[0, 0.5], [m, 0], [m, 0.5], [m, 1], [1, 0.5]]);
    }
    return t;
  };
  T.palmsFar = [palmFar(8, 1.2, 1), palmFar(10.5, -0.8, 2), palmFar(12.5, 1.6, 3), palmFar(7, 0.3, 4)];
  // broadleaf trees, three trunk heights x three kinds: laurel (round), poinciana (flat crown in flower), almond (tiers)
  const GREENS = ['#4c7f33', '#578c3a', '#467530', '#66983f'], KIND = [0, 1, 2];
  const trunk = (t, h, seg) => t.add(new THREE.CylinderGeometry(0.13, 0.27, h, seg, 1, true), M4(0, h / 2, 0), '#6b5340', 0);
  const tree = (seed, h, kind) => {
    const rng = makeRng(seed + kind * 40), t = trunk(new Template(), h, 5), C = [0, h + 1.1, 0], g = () => GREENS[(rng() * 4) | 0];
    if (kind === 1) {
      for (let k = 0; k < 2; k++) { const a = rng() * 1 + k * 3.1; t.add(new THREE.CylinderGeometry(0.06, 0.13, 2.1, 3, 1, true), M4(Math.cos(a) * 0.7, h + 0.45, Math.sin(a) * 0.7, Math.sin(a) * 0.85, 0, -Math.cos(a) * 0.85), '#6b5340', 0); }
      t.blob(1, 0, h + 1.5, 0, 3.0, 0.95, 2.9, '#5d8a38', C, rng);
      for (let k = 0; k < 3; k++) { const a = k * 2.1 + rng(), r = 1.5 + rng() * 0.5; t.blob(0, Math.cos(a) * r, h + 1.75 + rng() * 0.4, Math.sin(a) * r, 1.35, 0.7, 1.3, ['#d8482a', '#e2622e', '#c93b2c'][k], C, rng); }
    } else if (kind === 2) {
      t.blob(1, 0, h + 0.7, 0, 2.5, 1.0, 2.4, g(), C, rng);
      t.blob(0, 0.3, h + 1.9, 0.2, 1.7, 0.95, 1.7, g(), C, rng); t.blob(0, -0.2, h + 2.8, -0.1, 1.0, 0.8, 1.0, '#6f9e44', C, rng);
    } else {
      t.blob(1, 0, h + 1.2, 0, 2.15, 1.75, 2.15, g(), C, rng);
      for (let k = 0; k < 3; k++) { const a = k * 2.1 + rng() * 0.8, r = 1.35 + rng() * 0.4; t.blob(0, Math.cos(a) * r, h + 0.7 + rng() * 1.2, Math.sin(a) * r, 1.3 + rng() * 0.3, 1.1, 1.3, g(), C, rng); }
    }
    const limb = (a, y, l, tilt) => t.add(new THREE.CylinderGeometry(0.05, 0.1, l, 3, 1, true), M4(Math.sin(a) * l * 0.35, y, Math.cos(a) * l * 0.35, Math.cos(a) * tilt, 0, -Math.sin(a) * tilt), '#5f4a38', 0);
    if (kind !== 1) for (let k = 0; k < 3; k++) limb(seed + k * 2.2, h - 0.15 + k * 0.12, 1.7, 0.8);
    if (FINE) { // twigs break the outline of the crown
      const S = kind === 1 ? [2.9, 0.7, h + 1.55] : kind === 2 ? [2.25, 1.2, h + 1.0] : [2.0, 1.5, h + 1.3];
      for (let k = 0; k < 40; k++) { const a = k * 2.4 + rng() * 0.6, e = -0.62 + 1.55 * ((k + 0.5) / 40), c = Math.sqrt(Math.max(0.05, 1 - e * e)), q = 0.86 + rng() * 0.18, dx = Math.cos(a) * c, dz = Math.sin(a) * c; t.card(dx * S[0] * q, S[2] + e * S[1] * q, dz * S[0] * q, dx + (rng() - 0.5) * 0.9, e * 0.5 + 0.1 + (rng() - 0.5) * 0.5, dz + (rng() - 0.5) * 0.9, 0.62 + rng() * 0.4, kind === 1 && k % 4 === 3 && e > 0 ? '#d8482a' : g(), C, rng() * 2.4 - 1.2); }
    }
    return t;
  };
  const H3 = [3.2, 4, 2.8]; T.trees = H3.flatMap((h, i) => KIND.map((k) => tree(11 + i, h, k)));
  const treeFar = (h, kind) => { const rng = makeRng(90 + kind), t = trunk(new Template(), h, 3), C = [0, h + 1, 0];
    return kind === 1 ? t.blob(0, 0, h + 1.6, 0, 3.1, 1.15, 3.0, '#a0552f', C, rng) : kind === 2 ? t.blob(0, 0, h + 1.5, 0, 2.5, 1.9, 2.4, '#558739', C, rng) : t.blob(0, 0, h + 1.2, 0, 2.7, 2.1, 2.7, '#4f8036', C, rng); };
  T.treesFar = H3.flatMap((h) => KIND.map((k) => treeFar(h, k)));
  { const rng = makeRng(5); T.farTree = trunk(new Template(), 2.2, 3).blob(0, 0, 4.4, 0, 3.0, 3.0, 3.0, '#4a7034', [0, 4, 0], rng, 0.1); }
  T.farPalm = new Template().add(new THREE.CylinderGeometry(0.2, 0.3, 9, 3, 1, true), M4(0, 4.5, 0), '#6f533a', 0.5).add(new THREE.ConeGeometry(3, 1.6, 6), M4(0, 9, 0), '#4f8f35', 1.0);
  { const rng = makeRng(6); T.bush = new Template().blob(0, 0, 0.6, 0, 1.25, 0.8, 1.0, '#4c8236', [0, 0.3, 0], rng, 0.15).blob(0, 0.7, 0.5, 0.2, 0.7, 0.6, 0.7, '#5f9640', [0, 0.3, 0], rng, 0.15);
    T.flowerBush = new Template().blob(0, 0, 0.55, 0, 1.0, 0.7, 0.9, '#4c8236', [0, 0.3, 0], rng, 0.15).blob(0, 0.15, 0.75, 0.1, 0.85, 0.6, 0.75, '#d8487e', [0, 0.3, 0], rng, 0.15); }
  // street lamp (prop): arm along +z
  T.lamp = new Template()
    .add(boxG(0.5, 0.7, 0.5), M4(0, 0.35, 0), '#3a3f44')
    .add(cyl(0.09, 0.14, 7.6, 5), M4(0, 3.8, 0), '#4a5056')
    .add(boxG(0.1, 0.1, 2.2), M4(0, 7.45, 1.05), '#4a5056')
    .add(boxG(0.42, 0.18, 0.8), M4(0, 7.42, 2.1), '#2f3337');
  T.lampPark = new Template()
    .add(cyl(0.07, 0.1, 3.6, 8), M4(0, 1.8, 0), '#24302c')
    .add(cyl(0.28, 0.12, 0.25, 8), M4(0, 3.9, 0), '#24302c');
  T.lampTower = new Template()
    .add(cyl(0.3, 0.5, 22, 8), M4(0, 11, 0), '#8a9096')
    .add(boxG(3, 0.3, 0.3), M4(0, 22, 0), '#5a6066');
  // traffic light poles (head faces +z, mast arm along -x)
  T.tlPole = new Template()
    .add(cyl(0.1, 0.12, 4.4, 8), M4(0, 2.2, 0), '#3b4045')
    .add(boxG(0.38, 1.05, 0.3), M4(0, 3.85, 0.15), '#1e2124')
    .add(boxG(0.5, 1.2, 0.04), M4(0, 3.85, -0.02), '#f1c40f');
  T.tlMast = new Template()
    .add(cyl(0.13, 0.17, 6.6, 8), M4(0, 3.3, 0), '#3b4045')
    .add(boxG(6.6, 0.16, 0.16), M4(-3.3, 6.3, 0), '#3b4045')
    .add(boxG(0.38, 1.05, 0.3), M4(-5.8, 5.6, 0.15), '#1e2124')
    .add(boxG(0.5, 1.2, 0.04), M4(-5.8, 5.6, -0.02), '#f1c40f')
    .add(boxG(0.38, 1.05, 0.3), M4(0, 3.6, 0.15), '#1e2124');
  T.bench = new Template()
    .add(boxG(1.9, 0.07, 0.5), M4(0, 0.48, 0), '#a8703f').add(boxG(1.9, 0.4, 0.06), M4(0, 0.78, -0.24, -0.15), '#a8703f')
    .add(boxG(0.08, 0.5, 0.5), M4(-0.8, 0.25, 0), '#2d4a4a').add(boxG(0.08, 0.5, 0.5), M4(0.8, 0.25, 0), '#2d4a4a');
  T.bin = new Template().add(cyl(0.3, 0.27, 0.95, 6), M4(0, 0.475, 0), '#2e6b4e').add(boxG(0.62, 0.08, 0.62), M4(0, 0.98, 0), '#24543d');
  T.hydrant = new Template().add(cyl(0.15, 0.17, 0.62, 5), M4(0, 0.31, 0), '#d63031').add(new THREE.ConeGeometry(0.16, 0.18, 5), M4(0, 0.71, 0), '#f1c40f')
    .add(boxG(0.44, 0.1, 0.1), M4(0, 0.42, 0), '#d63031');
  T.mailbox = new Template().add(boxG(0.08, 1.1, 0.08), M4(0, 0.55, 0), '#555').add(boxG(0.25, 0.25, 0.5), M4(0, 1.2, 0), '#2d5aa0');
  T.waterTank = new Template().add(cyl(1.3, 1.3, 2.4, 8), M4(0, 2.6, 0), '#8a6b4e').add(new THREE.ConeGeometry(1.35, 0.6, 8), M4(0, 4.1, 0), '#6b5038')
    .add(boxG(0.12, 1.5, 0.12), M4(0.9, 0.75, 0.9), '#444').add(boxG(0.12, 1.5, 0.12), M4(-0.9, 0.75, 0.9), '#444').add(boxG(0.12, 1.5, 0.12), M4(0.9, 0.75, -0.9), '#444').add(boxG(0.12, 1.5, 0.12), M4(-0.9, 0.75, -0.9), '#444');
  T.ac = new Template().add(boxG(1.4, 0.9, 1.0), M4(0, 0.45, 0), '#c9ccce').add(boxG(0.7, 0.04, 0.7), M4(0, 0.92, 0), '#55595c');
  T.antenna = new Template().add(cyl(0.05, 0.08, 6, 5), M4(0, 3, 0), '#777').add(boxG(1.4, 0.05, 0.05), M4(0, 4.5, 0), '#777').add(boxG(1.0, 0.05, 0.05), M4(0, 5.3, 0), '#777');
  T.dish = new Template().add(new THREE.ConeGeometry(0.6, 0.3, 7, 1, true), M4(0, 0.9, 0, Math.PI - 1.0), '#e8e8e8').add(boxG(0.08, 0.9, 0.08), M4(0, 0.45, 0), '#888');
  T.rocks = [0, 1, 2].map((k) => new Template().add(new THREE.IcosahedronGeometry(1, 0), M4(0, 0.2, 0, k, k * 2, 0, 1.4 + k * 0.3, 0.8 + k * 0.2, 1.1), '#7d7a72'));
  T.bollard = new Template().add(cyl(0.18, 0.22, 0.7, 8), M4(0, 0.35, 0), '#222').add(cyl(0.26, 0.26, 0.1, 8), M4(0, 0.72, 0), '#222');
  T.tank = new Template().add(cyl(6, 6, 9, 20), M4(0, 4.5, 0), '#dfe3e6').add(new THREE.SphereGeometry(6, 20, 4, 0, TAU, 0, 0.5), M4(0, 9, -0.0, 0, 0, 0, 1, 0.5, 1), '#cfd4d8').add(cyl(6.05, 6.05, 0.6, 20), M4(0, 6, 0), '#e8a33a');
  T.chimney = new Template().add(cyl(1.1, 1.6, 26, 12), M4(0, 13, 0), '#a8553a').add(cyl(1.15, 1.15, 1.2, 12), M4(0, 24, 0), '#eeeeee').add(cyl(1.15, 1.15, 1.2, 12), M4(0, 21, 0), '#d63031');
  T.tyres = new Template(); for (let k = 0; k < 4; k++) T.tyres.add(new THREE.CylinderGeometry(0.34, 0.34, 0.21, 10), M4(k % 2 * 0.03, 0.12 + k * 0.23, (k % 3) * 0.02), k % 2 ? '#26282a' : '#1b1c1e').add(new THREE.CylinderGeometry(0.19, 0.19, 0.012, 8), M4(k % 2 * 0.03, 0.232 + k * 0.23, (k % 3) * 0.02), '#0c0c0d');
  T.motorStand = new Template().add(boxG(0.1, 0.1, 1.1), M4(-0.35, 0.1, 0), '#c8323a').add(boxG(0.1, 0.1, 1.1), M4(0.35, 0.1, 0), '#c8323a').add(boxG(0.8, 0.1, 0.1), M4(0, 0.1, -0.45), '#c8323a').add(boxG(0.12, 0.9, 0.12), M4(0, 0.5, -0.45), '#c8323a').add(boxG(0.42, 0.5, 0.6), M4(0, 0.92, 0.02), '#7d868a')
    .add(boxG(0.2, 0.16, 0.56), M4(-0.24, 1.2, 0.02, 0, 0, 0.5), '#d8a030').add(boxG(0.2, 0.16, 0.56), M4(0.24, 1.2, 0.02, 0, 0, -0.5), '#d8a030').add(boxG(0.26, 0.14, 0.4), M4(0, 1.26, 0.02), '#33383b').add(new THREE.CylinderGeometry(0.15, 0.15, 0.08, 10), M4(0, 0.86, 0.37, Math.PI / 2), '#24282b');
  T.hoist = new Template().add(boxG(0.1, 0.1, 1.5), M4(-0.42, 0.12, 0.2), '#f2c230').add(boxG(0.1, 0.1, 1.5), M4(0.42, 0.12, 0.2), '#f2c230').add(boxG(0.94, 0.1, 0.1), M4(0, 0.12, -0.5), '#f2c230').add(boxG(0.14, 1.9, 0.14), M4(0, 1.05, -0.5), '#f2c230').add(boxG(0.12, 0.14, 1.6), M4(0, 2.1, 0.18, -0.16), '#f2c230').add(boxG(0.09, 0.09, 1.1), M4(0, 1.5, -0.12, -0.9), '#5b6266').add(boxG(0.03, 0.5, 0.03), M4(0, 1.92, 0.9), '#3a3f43').add(boxG(0.1, 0.12, 0.05), M4(0, 1.64, 0.9), '#3a3f43');
  T.pump = new Template().add(boxG(1.5, 0.16, 1.0), M4(0, 0.08, 0), '#c9c5ba').add(boxG(0.84, 1.5, 0.5), M4(0, 0.91, 0), '#e4452f').add(boxG(0.9, 0.12, 0.56), M4(0, 0.22, 0), '#2b2f33').add(boxG(0.94, 0.42, 0.58), M4(0, 1.87, 0), '#f4ead6').add(boxG(0.96, 0.05, 0.6), M4(0, 2.1, 0), '#e9a13a').add(boxG(0.1, 1.5, 0.1), M4(-0.42, 0.91, 0), '#f4ead6').add(boxG(0.1, 1.5, 0.1), M4(0.42, 0.91, 0), '#f4ead6');
  for (const s of [1, -1]) { T.pump.add(boxG(0.56, 0.34, 0.02), M4(0, 1.4, s * 0.255), '#15201d').add(boxG(0.4, 0.07, 0.024), M4(0, 1.47, s * 0.258), '#ffd77a').add(boxG(0.4, 0.07, 0.024), M4(0, 1.35, s * 0.258), '#ffd77a').add(boxG(0.2, 0.12, 0.02), M4(-0.17, 1.08, s * 0.255), '#3b4348').add(boxG(0.5, 0.16, 0.02), M4(0, 1.87, s * 0.295), '#e4452f');
    for (const [k, c] of [[-0.02, '#2f8f5b'], [0.13, '#23272a'], [0.28, '#e9a13a']]) T.pump.add(boxG(0.09, 0.3, 0.07), M4(k, 0.98, s * 0.28), '#1b1e20').add(boxG(0.06, 0.08, 0.13), M4(k, 1.12, s * 0.33), c).add(boxG(0.03, 0.62, 0.03), M4(k, 0.62, s * 0.3), '#16181a'); }
  T.statue = new Template().add(boxG(2.2, 2, 2.2), M4(0, 1, 0), '#d8d2c4').add(cyl(0.35, 0.45, 2.6, 8), M4(0, 3.3, 0), '#5f8f86').add(new THREE.SphereGeometry(0.38, 8, 6), M4(0, 4.9, 0), '#5f8f86').add(boxG(1.8, 0.15, 0.2), M4(0.5, 4.3, 0, 0, 0, 0.6), '#5f8f86');
  T.fountain = new Template().add(cyl(4.2, 4.4, 0.6, 20), M4(0, 0.3, 0), '#d8d2c4').add(cyl(3.8, 3.8, 0.05, 20), M4(0, 0.58, 0), '#3fb6d8').add(cyl(0.5, 0.8, 1.8, 10), M4(0, 1.2, 0), '#d8d2c4').add(cyl(1.6, 1.2, 0.3, 14), M4(0, 2.1, 0), '#d8d2c4').add(cyl(1.4, 1.4, 0.04, 14), M4(0, 2.26, 0), '#6fd0ea').add(cyl(0.12, 0.25, 1.4, 8), M4(0, 2.9, 0), '#cfefff');
  T.gazebo = new Template().add(cyl(4.5, 4.5, 0.5, 8), M4(0, 0.25, 0), '#e8e2d4').add(new THREE.ConeGeometry(5.4, 2.4, 8), M4(0, 5.4, 0), '#b04a3a');
  for (let k = 0; k < 8; k++) T.gazebo.add(cyl(0.15, 0.15, 3.8, 6), M4(Math.cos(k * TAU / 8 + 0.39) * 4, 2.4, Math.sin(k * TAU / 8 + 0.39) * 4), '#f4f1ea');
  // umbrellas (two-tone cone)
  T.umbrellas = PAL.umbrella.map(([a, b]) => {
    const t = new Template(); const N = 10, R = 1.8, H = 2.3;
    const verts = [[0, H + 0.45, 0]]; for (let k = 0; k <= N; k++) { const an = k / N * TAU; verts.push([Math.cos(an) * R, H, Math.sin(an) * R]); }
    const tris = []; for (let k = 0; k < N; k++) tris.push([0, k + 2, k + 1]);
    const fv = [], ft = [], fc = [];
    tris.forEach(([p, q, r], i) => { const base = fv.length; fv.push(verts[p], verts[q], verts[r]); ft.push([base, base + 1, base + 2]); const cc = i % 2 ? a : b; fc.push(cc, cc, cc); });
    t.raw(fv, ft, (k) => fc[k], () => 0.05);
    t.add(cyl(0.035, 0.035, H + 0.4, 5), M4(0, (H + 0.4) / 2, 0), '#eeeeee', 0);
    return t;
  });
  T.sailboat = new Template().add(boxG(2.4, 1.0, 7.5), M4(0, 0.2, 0), '#f4f4f4').add(boxG(2.0, 0.6, 3.0), M4(0, 0.9, -0.5), '#e8e1d0')
    .add(cyl(0.07, 0.07, 9, 5), M4(0, 5, 0.8), '#cccccc').add(boxG(2.6, 0.15, 7.7), M4(0, -0.25, 0), '#1d5fa8');
  // two-sided sail: separate vertices per side (shared verts would average opposite normals to zero = black)
  T.sailboat.raw([[-0.02, 1.6, 0.9], [-0.02, 9.2, 0.85], [-0.02, 1.6, -2.8], [0.02, 1.6, 0.9], [0.02, 9.2, 0.85], [0.02, 1.6, -2.8]], [[0, 1, 2], [3, 5, 4]], () => '#fdfbf5');
  T.sailboat.raw([[-0.05, 1.5, 0.95], [-0.05, 6.2, 0.9], [-0.05, 1.5, 3.4], [0.05, 1.5, 0.95], [0.05, 6.2, 0.9], [0.05, 1.5, 3.4]], [[0, 2, 1], [3, 4, 5]], () => '#f2efe6');
  T.yacht = new Template().add(boxG(4, 1.6, 14), M4(0, 0.3, 0), '#fafafa').add(boxG(3.2, 1.4, 6), M4(0, 1.8, -1), '#f0f0f0').add(boxG(3.3, 0.5, 6.1), M4(0, 2.1, -1), '#20323f').add(boxG(2.4, 0.9, 3), M4(0, 3.0, -1.5), '#fafafa').add(boxG(4.1, 0.2, 14.1), M4(0, -0.4, 0), '#c0392b');
  // street life outside shops (sway -1 = day-only: hidden by the foliage shader while uDayOpen = 0)
  const cafeSet = (sw) => {
    const t = new Template()
      .add(cyl(0.36, 0.36, 0.04, 8), M4(0, 0.74, 0), '#f4f1ea', sw).add(cyl(0.03, 0.03, 0.72, 4), M4(0, 0.37, 0), '#6a6a6a', sw)
      .add(cyl(0.2, 0.22, 0.03, 6), M4(0, 0.015, 0), '#555555', sw);
    for (const sx of [-1, 1]) {
      t.add(boxG(0.4, 0.05, 0.4), M4(sx * 0.62, 0.45, 0), '#ffffff', sw).add(boxG(0.05, 0.42, 0.4), M4(sx * 0.84, 0.68, 0), '#ffffff', sw)
        .add(boxG(0.36, 0.43, 0.04), M4(sx * 0.62, 0.215, 0.17), '#d0d0d0', sw).add(boxG(0.36, 0.43, 0.04), M4(sx * 0.62, 0.215, -0.17), '#d0d0d0', sw);
    }
    return t;
  };
  T.cafeSet = cafeSet(0); T.cafeSetDay = cafeSet(-1);
  // fruit stand: trestle table with three tilted crates (local +z = towards the street)
  T.fruitStand = new Template().add(boxG(1.7, 0.06, 0.75), M4(0, 0.7, 0), '#a8743f', -1)
    .add(boxG(0.06, 0.7, 0.7), M4(-0.8, 0.35, 0), '#7a5430', -1).add(boxG(0.06, 0.7, 0.7), M4(0.8, 0.35, 0), '#7a5430', -1);
  [['#ff8a1f', -0.55], ['#e8322b', 0], ['#7fcf3f', 0.55]].forEach(([c, x]) => {
    T.fruitStand.add(boxG(0.5, 0.16, 0.62), M4(x, 0.86, -0.02, 0.32), '#b98550', -1).add(boxG(0.44, 0.07, 0.56), M4(x, 0.96, 0.0, 0.32), c, -1);
  });
  T.fruitStand.add(boxG(0.5, 0.14, 0.5), M4(0.5, 0.07, 0.55), '#b98550', -1).add(boxG(0.44, 0.06, 0.44), M4(0.5, 0.15, 0.55), '#ffd23f', -1);
  // flower stand: stepped shelf with buckets of colour
  T.flowerStand = new Template().add(boxG(1.6, 0.35, 0.8), M4(0, 0.175, 0), '#8a8a8a', -1).add(boxG(1.6, 0.35, 0.4), M4(0, 0.525, -0.2), '#8a8a8a', -1);
  ['#ff5f8f', '#ffd23f', '#ffffff', '#b46bff', '#ff8a1f', '#e8322b'].forEach((c, i) => {
    const x = -0.55 + (i % 3) * 0.55, y = i < 3 ? 0.7 : 0.35, z = i < 3 ? -0.2 : 0.2;
    T.flowerStand.add(cyl(0.13, 0.11, 0.24, 6), M4(x, y + 0.12, z), '#5f7080', -1).add(new THREE.IcosahedronGeometry(0.2, 0), M4(x, y + 0.36, z, 0, i, 0, 1, 0.7, 1), c, -1);
  });
  Object.assign(T, southTemplates(cyl, boxG));
  for (const k in T) { if (Array.isArray(T[k])) T[k].forEach((t, i) => { t._n = k + i; }); else T[k]._n = k; }
  return T;
}

// props of Las Salinas and the airfield (local +z = front)
function southTemplates(cyl, boxG) {
  const T = {}, W = '#fbf8f1', TQ = '#35b3aa', CO = '#e8836b';
  const tube = (rt, rb, h, seg) => new THREE.CylinderGeometry(rt, rb, h, seg, 1);
  // unit salt heap: faceted cone with a slumped skirt (radius 1, height 1)
  { const t = new Template(), rng = makeRng(77), N = 13, R = [1, 0.78, 0.5, 0.23], Y = [0, 0.2, 0.5, 0.82], v = [], tr = [];
    for (let j = 0; j < 4; j++) for (let k = 0; k < N; k++) { const a = (k + j * 0.5) / N * TAU, r = R[j] * (0.92 + rng() * 0.16); v.push([Math.cos(a) * r, Y[j] * (0.95 + rng() * 0.1), Math.sin(a) * r]); }
    v.push([0.03, 1, 0.02]);
    for (let j = 0; j < 3; j++) for (let k = 0; k < N; k++) { const a = j * N + k, b = j * N + (k + 1) % N; tr.push([a, a + N, b], [b, a + N, b + N]); }
    for (let k = 0; k < N; k++) tr.push([3 * N + k, 4 * N, 3 * N + (k + 1) % N]);
    const fv = [], ft = [], fc = []; tr.forEach((q, i) => { const b = fv.length; fv.push(...q.map((k) => v[k])); ft.push([b, b + 1, b + 2]); const c = q.some((k) => k < N) ? ['#ece4da', '#f3ede5'][i % 2] : ['#fdfbf7', '#f6f1ea', '#fffdfa'][i % 3]; fc.push(c, c, c); });
    t.raw(fv, ft, (k) => fc[k]); T.saltHeap = t; }
  // flamingos (standing / head down) and a heron, ~1.4 m
  const bird = (body, wing, leg, down, big) => {
    const t = new Template(), y = big ? 0.72 : 0.78;
    for (const x of [-0.05, 0.07]) t.add(boxG(0.022, y, 0.022), M4(x, y / 2, x), leg);
    t.add(new THREE.IcosahedronGeometry(0.2, 0), M4(0, y + 0.08, -0.04, -0.2, 0, 0, 0.75, 0.75, 1.5), body).add(boxG(0.3, 0.09, 0.34), M4(0, y + 0.12, -0.16, -0.25), wing);
    const nk = down ? [[0, y + 0.12, 0.24], [0, y + 0.1, 0.42], [0, y - 0.35, 0.5], [0, 0.12, 0.44]] : [[0, y + 0.14, 0.22], [0, y + 0.38, 0.34], [0, y + 0.62, 0.2], [0, y + 0.72, 0.26]];
    for (let k = 0; k < 3; k++) { const a = nk[k], b = nk[k + 1], L = Math.hypot(b[1] - a[1], b[2] - a[2]); t.add(boxG(0.05, 0.05, L + 0.03), M4(0, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, -Math.atan2(b[1] - a[1], b[2] - a[2])), body); }
    const h = nk[3]; t.add(boxG(0.07, 0.08, 0.13), M4(0, h[1], h[2] + 0.04), body).add(boxG(0.035, 0.04, big ? 0.26 : 0.12), M4(0, h[1] - (down ? 0.06 : 0.02), h[2] + 0.16, 0.5), big ? '#e0a83a' : '#2b2b2b');
    return t;
  };
  T.flamingo = [bird('#f59aa8', '#e8647c', '#d9707f', false), bird('#f7b0b8', '#ee7488', '#d9707f', true)];
  T.heron = bird('#f4f4f0', '#dfe6ea', '#4a4a4a', false, true);
  // salt windmill
  T.saltMill = new Template().add(tube(1.5, 2.3, 7.4, 12), M4(0, 3.7, 0), W).add(tube(2.34, 2.42, 0.7, 12), M4(0, 0.35, 0), TQ).add(new THREE.ConeGeometry(1.95, 2.0, 12), M4(0, 8.4, 0), TQ)
    .add(boxG(1.0, 2.0, 0.2), M4(0, 1.0, 2.2, -0.1), '#7a4a2a').add(boxG(0.6, 0.7, 0.2), M4(0, 4.8, 1.78, -0.1), '#33505a').add(boxG(0.22, 0.22, 2.0), M4(0, 7.9, 1.9), '#7a4a2a');
  for (let k = 0; k < 6; k++) {
    const a = k / 6 * TAU + 0.2, c = Math.cos(a), s = Math.sin(a);
    T.saltMill.add(boxG(0.1, 5.4, 0.1), M4(-s * 2.7, 7.9 + c * 2.7, 2.8, 0, 0, a), '#8a5a30');
    const P = (u, w) => [-s * u + c * w, 7.9 + c * u + s * w, 2.84 + w * 0.12], f = [P(1.2, 0), P(5.2, 0), P(5.0, 1.25), P(1.5, 1.0)], b = f.map((p) => [p[0], p[1], p[2] - 0.02]);
    T.saltMill.raw([...f, ...b], [[0, 1, 2], [0, 2, 3], [4, 6, 5], [4, 7, 6]], () => (k % 2 ? '#fff6e8' : '#f7dccf'));
  }
  T.saltCart = new Template().add(boxG(1.3, 0.12, 2.0), M4(0, 0.5, 0), '#7a5430').add(boxG(0.1, 0.6, 2.0), M4(-0.65, 0.8, 0, 0, 0, 0.25), '#8a5a30').add(boxG(0.1, 0.6, 2.0), M4(0.65, 0.8, 0, 0, 0, -0.25), '#8a5a30').add(boxG(1.3, 0.5, 0.1), M4(0, 0.75, -1), '#8a5a30')
    .add(new THREE.ConeGeometry(0.85, 0.75, 6), M4(0, 0.95, 0, 0, 0.3, 0, 0.75, 1, 1.15), '#fbf8f3').add(tube(0.4, 0.4, 0.08, 8), M4(-0.72, 0.4, 0.3, 0, 0, Math.PI / 2), '#4a3826').add(tube(0.4, 0.4, 0.08, 8), M4(0.72, 0.4, 0.3, 0, 0, Math.PI / 2), '#4a3826').add(boxG(0.07, 0.07, 1.4), M4(-0.4, 0.55, 1.6, 0.1), '#7a5430').add(boxG(0.07, 0.07, 1.4), M4(0.4, 0.55, 1.6, 0.1), '#7a5430');
  // conveyor: feet at the origin, belt climbing 17 m forward to 9.5 m over the heap
  { const a = 0.49, L = 20; T.conveyor = new Template().add(boxG(1.1, 0.35, L), M4(0, 0.9 + Math.sin(a) * L / 2, Math.cos(a) * L / 2, -a), TQ).add(boxG(0.8, 0.06, L), M4(0, 1.12 + Math.sin(a) * L / 2, Math.cos(a) * L / 2, -a), W).add(boxG(2.4, 1.6, 2.2), M4(0, 0.8, -0.4), CO);
    for (const u of [0.35, 0.72]) for (const x of [-0.9, 0.9]) T.conveyor.add(boxG(0.16, 0.9 + Math.sin(a) * L * u, 0.16), M4(x, (0.9 + Math.sin(a) * L * u) / 2, Math.cos(a) * L * u), '#8d9a9a'); }
  // halite: interlocked salt cubes
  T.halite = new Template(); { const q = M4(0, 0, 0, 0.16, 0.5, 0.12); [[0, 1.5, 0, 4], [1.6, 3.7, 0.7, 2.8], [-1.6, 3.3, -0.9, 2.4], [0.1, 5.4, -0.2, 2.6], [1.3, 6.7, 0.5, 1.5], [-1.4, 0.9, 2.0, 2.4], [2.3, 0.8, -1.6, 2.2], [-0.5, 7.0, -0.7, 1.2], [-2.2, 0.6, -1.9, 1.5]]
    .forEach(([x, y, z, s], i) => T.halite.add(boxG(s, s, s), q.clone().multiply(M4(x, y, z)), ['#fffdf9', '#fdeeea', '#f3faf8'][i % 3])); }
  T.stairTower = new Template().add(tube(2.6, 2.6, 27, 16), M4(0, 13.5, 0), W).add(tube(2.75, 2.75, 0.4, 16), M4(0, 27, 0), CO); for (let k = 0; k < 7; k++) T.stairTower.add(tube(2.66, 2.66, 0.8, 16), M4(0, 6 + k * 3.2, 0), '#7fb8c0');
  T.taperCol = new Template().add(new THREE.CylinderGeometry(0.16, 0.34, 6.1, 8), M4(0, 3.05, 0), W).add(tube(0.42, 0.42, 0.16, 8), M4(0, 0.08, 0), TQ);
  T.trolley = new Template().add(boxG(0.55, 0.06, 0.9), M4(0, 0.22, 0), '#aab4b6').add(boxG(0.55, 0.5, 0.05), M4(0, 0.55, 0.42), '#c3cbcc').add(boxG(0.6, 0.05, 0.05), M4(0, 1.0, 0.48), CO);
  // ramp vehicles (+z forward)
  const wheels = (t, xs, zs, r, w = 0.3) => { for (const x of xs) for (const z of zs) t.add(tube(r, r, w, 9), M4(x, r, z, 0, 0, Math.PI / 2), '#1d1f21'); return t; };
  T.bagTug = wheels(new Template().add(boxG(1.4, 0.55, 2.6), M4(0, 0.62, 0), '#f1c40f').add(boxG(1.3, 0.08, 1.1), M4(0, 1.75, -0.4), W).add(boxG(1.2, 0.35, 0.1), M4(0, 1.05, 0.25), '#2b3f4a').add(boxG(0.06, 0.9, 0.06), M4(-0.6, 1.3, 0.1), '#555').add(boxG(0.06, 0.9, 0.06), M4(0.6, 1.3, 0.1), '#555').add(boxG(0.06, 0.9, 0.06), M4(-0.6, 1.3, -0.9), '#555').add(boxG(0.06, 0.9, 0.06), M4(0.6, 1.3, -0.9), '#555'), [-0.65, 0.65], [-0.85, 0.85], 0.32);
  T.bagCart = wheels(new Template().add(boxG(1.4, 0.12, 2.1), M4(0, 0.5, 0), '#7f8a8c').add(boxG(0.5, 0.45, 0.7), M4(-0.35, 0.8, 0.5), '#c8643c').add(boxG(0.6, 0.55, 0.5), M4(0.3, 0.84, 0.6), '#33505a').add(boxG(0.7, 0.4, 0.8), M4(0.15, 0.77, -0.45), '#8a5a30').add(boxG(0.45, 0.35, 0.6), M4(-0.4, 0.74, -0.6), '#e0a83a').add(boxG(0.5, 0.3, 0.5), M4(0, 1.15, 0.2), '#e8836b').add(boxG(0.06, 0.06, 0.7), M4(0, 0.4, 1.3), '#555'), [-0.6, 0.6], [-0.75, 0.75], 0.22, 0.16);
  T.stairTruck = wheels(new Template().add(boxG(2.0, 0.7, 5.6), M4(0, 0.85, 0), W).add(boxG(1.9, 1.1, 1.5), M4(0, 1.75, 1.9), W).add(boxG(1.92, 0.55, 1.2), M4(0, 1.95, 2.05), '#2b3f4a').add(boxG(1.4, 0.18, 6.4), M4(0, 2.5, -0.9, -0.5), TQ).add(boxG(0.06, 0.9, 6.4), M4(-0.7, 3.0, -0.9, -0.5), W).add(boxG(0.06, 0.9, 6.4), M4(0.7, 3.0, -0.9, -0.5), W), [-0.9, 0.9], [-1.8, 1.8], 0.42);
  T.fuelTruck = wheels(new Template().add(boxG(2.2, 0.4, 7.4), M4(0, 0.8, 0), '#3a3f44').add(tube(1.1, 1.1, 4.8, 12), M4(0, 1.95, -1.2, Math.PI / 2), W).add(tube(1.13, 1.13, 0.5, 12), M4(0, 1.95, -1.2, Math.PI / 2), CO).add(boxG(2.2, 1.7, 1.8), M4(0, 1.75, 2.6), CO).add(boxG(2.22, 0.7, 1.3), M4(0, 2.1, 2.9), '#2b3f4a'), [-0.95, 0.95], [-2.6, -1.6, 2.5], 0.48);
  T.fireTruck = wheels(new Template().add(boxG(2.6, 1.9, 7.6), M4(0, 1.75, 0), '#c8323a').add(boxG(2.62, 0.8, 1.6), M4(0, 2.2, 3.02), '#2b3f4a').add(boxG(2.64, 0.25, 7.62), M4(0, 1.35, 0), '#f4f1ea').add(boxG(0.5, 0.35, 2.4), M4(0, 2.95, 2.0, -0.15), '#f4f1ea').add(boxG(1.6, 0.2, 0.4), M4(0, 2.82, 3.2), '#4d7cff'), [-1.15, 1.15], [-2.5, -1.2, 2.4], 0.6, 0.4);
  T.fuelTank = new Template().add(tube(2, 2, 10, 16), M4(0, 2.4, 0, Math.PI / 2), W).add(new THREE.SphereGeometry(2, 14, 6), M4(0, 2.4, 5, 0, 0, 0, 1, 1, 0.4), W).add(new THREE.SphereGeometry(2, 14, 6), M4(0, 2.4, -5, 0, 0, 0, 1, 1, 0.4), W).add(tube(2.03, 2.03, 0.7, 16), M4(0, 2.4, 2, Math.PI / 2), TQ).add(boxG(3, 0.6, 0.5), M4(0, 0.3, 3.4), '#b9bdc0').add(boxG(3, 0.6, 0.5), M4(0, 0.3, -3.4), '#b9bdc0').add(boxG(0.8, 0.5, 0.8), M4(0, 4.5, 0), '#8d9a9a');
  T.cone = new Template().add(new THREE.ConeGeometry(0.17, 0.6, 8), M4(0, 0.32, 0), '#ff7a2d').add(boxG(0.4, 0.05, 0.4), M4(0, 0.03, 0), '#ff7a2d').add(tube(0.095, 0.125, 0.12, 8), M4(0, 0.35, 0), '#ffffff');
  T.drum = new Template().add(tube(0.3, 0.3, 0.9, 10), M4(0, 0.45, 0), '#ffffff').add(tube(0.32, 0.32, 0.05, 10), M4(0, 0.3, 0), '#dddddd').add(tube(0.32, 0.32, 0.05, 10), M4(0, 0.62, 0), '#dddddd');
  T.gateArm = new Template(); for (let k = 0; k < 12; k++) T.gateArm.add(boxG(1, 0.14, 0.09), M4(-5.5 + k, 0.08, 0), k % 2 ? '#e84a3a' : '#ffffff');
  // windsock: five striped cones streaming along +z, swaying
  T.windsock = new Template(); for (let k = 0; k < 5; k++) T.windsock.add(new THREE.CylinderGeometry(0.52 - k * 0.07, 0.45 - k * 0.07, 0.75, 10, 1, true), M4(0, -0.05 - k * k * 0.05, 0.4 + k * 0.73, -Math.PI / 2 + k * 0.09), k % 2 ? '#ffffff' : '#ff6a2d', 0.15 + k * 0.42);
  T.propeller = new Template().add(boxG(1.2, 1.0, 1.2), M4(0, 0.5, 0), '#e9e4d8').add(boxG(0.3, 3.4, 0.1), M4(0, 2.5, 0, 0, 0.3, 0.25), '#8a5a30').add(tube(0.22, 0.22, 0.3, 8), M4(0, 2.5, 0, Math.PI / 2), '#e0a83a');
  // aircraft: smooth lathe fuselage along z (nose = +z). st = [[z, radius, y], ...]
  const hull = (t, st, hexFn, seg = 14) => { const v = [], tr = []; st.forEach(([z, r, y]) => { for (let k = 0; k < seg; k++) { const a = k / seg * TAU; v.push([Math.sin(a) * r, y + Math.cos(a) * r, z]); } }); for (let j = 0; j < st.length - 1; j++) for (let k = 0; k < seg; k++) { const a = j * seg + k, b = j * seg + (k + 1) % seg; tr.push([a, b, a + seg], [b, b + seg, a + seg]); } return t.raw(v, tr, hexFn(seg)); };
  // tapered surface: root and tip sections [x, y, zLead, zTrail, thickness]
  const wing = (t, A, B, hex) => { const S = ([x, y, zl, zt, th], up) => (up ? [[x, y, zl], [x - th / 2, y, (zl * 2 + zt) / 3], [x, y, zt], [x + th / 2, y, (zl * 2 + zt) / 3]] : [[x, y, zl], [x, y + th / 2, (zl * 2 + zt) / 3], [x, y, zt], [x, y - th / 2, (zl * 2 + zt) / 3]]); const up = Math.abs(B[1] - A[1]) > Math.abs(B[0] - A[0]), a = S(A, up), b = S(B, up), flip = up ? false : B[0] < A[0]; const tr = [];
    for (let k = 0; k < 4; k++) { const m = (k + 1) % 4; const f = [[k, m, 4 + k], [m, 4 + m, 4 + k]]; for (const q of f) tr.push(flip ? [q[0], q[2], q[1]] : q); } tr.push(flip ? [4, 6, 5] : [4, 5, 6], flip ? [4, 7, 6] : [4, 6, 7]);
    const v = [], fl = []; for (const q of tr) { const i = v.length; v.push(...q.map((k) => (k < 4 ? a[k] : b[k - 4]))); fl.push([i, i + 1, i + 2], [i + 3, i + 5, i + 4]); v.push(...q.map((k) => (k < 4 ? a[k] : b[k - 4]))); } return t.raw(v, fl, () => hex); };
  { const t = T.airliner = new Template(), Y = 3.3;
    hull(t, [[17, 0.05, Y - 0.35], [16.4, 0.75, Y - 0.25], [15.2, 1.35, Y - 0.1], [13.2, 1.8, Y], [10, 1.95, Y], [-6, 1.95, Y], [-11, 1.6, Y + 0.3], [-15, 0.85, Y + 0.85], [-17.4, 0.25, Y + 1.15]], (seg) => (k) => { const c = Math.cos((k % seg) / seg * TAU); return c < -0.55 ? '#dfe5e4' : (k / seg | 0) >= 6 ? TQ : '#fdfbf6'; }, 16);
    for (const s of [-1, 1]) {
      for (let k = 0; k < 17; k++) t.add(boxG(0.05, 0.42, 0.3), M4(s * 1.915, Y + 0.42, 11 - k * 1.05), '#24303a'); t.add(boxG(0.04, 0.2, 21), M4(s * 1.95, Y - 0.25, 1), CO); t.add(boxG(0.06, 1.7, 0.85), M4(s * 1.9, Y + 0.05, 12.4), '#cfd7d6');
      wing(t, [s * 1.6, Y - 1.0, 3.4, -2.4, 0.6], [s * 14.6, Y - 0.1, -3.4, -5.2, 0.16], '#e9ecea'); wing(t, [s * 14.6, Y - 0.1, -3.4, -5.2, 0.16], [s * 15.1, Y + 1.5, -4.8, -5.8, 0.08], TQ);
      wing(t, [s * 0.5, Y + 1.2, -13.4, -16.4, 0.3], [s * 5.4, Y + 1.5, -15.6, -17.2, 0.12], '#e9ecea');
      hull(t, [[3.4, 0.72, Y - 1.55], [3.1, 0.86, Y - 1.55], [1, 0.82, Y - 1.5], [-0.8, 0.45, Y - 1.4]].map(([z, r, y]) => [z, r, y]), () => (k) => (k < 10 ? CO : '#fdfbf6'), 10);
      const n = t.p.length / 3 - 40; for (let k = n; k < n + 40; k++) t.p[k * 3] += s * 5.2; t.add(new THREE.CircleGeometry(0.7, 10), M4(s * 5.2, Y - 1.55, 3.3), '#1d2226');
      wheels(t, [s * 2.45, s * 2.85], [-1.2, 0.2], 0.5, 0.28); t.add(boxG(0.2, 1.8, 0.2), M4(s * 2.65, 1.4, -0.5), '#b9bdc0');
    }
    t.add(boxG(2.3, 0.55, 0.9), M4(0, Y + 0.75, 14.45, 0.55), '#24303a'); wing(t, [0, Y + 1.5, -11.2, -16.2, 0.4], [0, Y + 7.2, -16.2, -18.2, 0.14], TQ); wing(t, [0, Y + 3.7, -13.15, -17.0, 0.34], [0, Y + 5.0, -14.3, -17.45, 0.3], CO); wheels(t, [-0.2, 0.2], [13], 0.36, 0.2); t.add(boxG(0.16, 1.4, 0.16), M4(0, 1.1, 13), '#b9bdc0'); }
  // An old crop duster, retired on a pylon (origin at its belly)
  { const t = T.oldPlane = new Template(); hull(t, [[3.4, 0.35, 0.85], [3.1, 0.62, 0.85], [1.6, 0.68, 0.85], [-0.6, 0.6, 0.9], [-3.6, 0.2, 1.1]], () => () => '#f2c230', 10); t.add(boxG(0.7, 0.55, 1.1), M4(0, 1.6, 0.1), '#33505a').add(boxG(0.16, 2.2, 0.08), M4(0, 0.85, 3.5, 0, 0, 0.7), '#7a4a2a').add(tube(0.16, 0.16, 0.3, 8), M4(0, 0.85, 3.5, Math.PI / 2), CO);
    for (const s of [-1, 1]) { wing(t, [s * 0.3, 0.45, 2.0, 0.5, 0.22], [s * 5.4, 0.75, 1.8, 0.6, 0.12], '#f4efe4'); wing(t, [0, 2.4, 2.3, 0.8, 0.22], [s * 5.8, 2.5, 2.1, 0.9, 0.12], CO); wing(t, [0, 1.15, -2.8, -3.7, 0.12], [s * 1.7, 1.15, -3.0, -3.7, 0.06], '#f4efe4'); for (const z of [0.9, 1.9]) t.add(boxG(0.06, 1.75, 0.06), M4(s * 3.6, 1.55, z), '#7a4a2a'); t.add(tube(0.32, 0.32, 0.16, 9), M4(s * 0.8, -0.35, 1.7, 0, 0, Math.PI / 2), '#1d1f21').add(boxG(0.07, 0.8, 0.07), M4(s * 0.6, 0.05, 1.7, 0, 0, s * 0.35), '#555'); }
    wing(t, [0, 1.2, -2.7, -3.8, 0.12], [0, 2.4, -3.3, -4.0, 0.06], CO); }
  return T;
}

// ---------------------------------------------------------------------------------------------
// World
// ---------------------------------------------------------------------------------------------
const ms0 = (G) => G.q?.shadows || 2048;
// what isla.js may use of this file (it never imports it: that would be a cycle)
const ISLA_KIT = { THREE, Template, M4, FS, PAL, FACING, M_GROUND, M_BUILD, M_PROP, M_FOL, M_SIGN, M_PROPBIG, M_RELIEF, G_ASPH, G_ROAD, G_MAIN, G_ZEBRA, G_PAVER, G_CURB, G_GRASS, G_SAND, T_ROOF_GRAVEL, T_ROOF_CONC, T_ROOF_TERRA, WATER_Y, CURB: CURB_H };
export class World {
  constructor(G) {
    this.G = G;
    this.size = RW; // legacy; use bounds / rasterW / rasterH
    // outer extents and raster geometry: raster[(z + rasterOZ | 0) * rasterW + (x + rasterOX | 0)]
    this.bounds = { x0: BX0, x1: BX1, z0: BZ0, z1: BZ1 };
    this.rasterW = RW; this.rasterH = RH; this.rasterOX = -BX0; this.rasterOZ = -BZ0;
    // v2 registries (see addBuilding / addDoor / addHelipad) and the active interior space (see setSpace)
    this.buildings = []; this.doors = []; this.helipads = []; this.space = null;
    this._freeIds = [];
    this.roads = []; this.nodes = []; this.colliders = []; this.laneOffset = 3;
    this.ramps = []; this.parkingSpots = []; this.busStops = []; this.lamps = [];
    this.spawn = { x: 0, z: 0, heading: 0 };
    this.places = {};
    this.sunDir = new THREE.Vector3(0.5, 0.8, -0.3).normalize();
    this.moonDir = new THREE.Vector3(-0.5, 0.6, 0.3).normalize();
    this.nightFactor = 0;
    this.blocks = []; this.walkStrips = []; this.edges = [];
    this._buckets = new Map();
    this._shopFaces = []; this._towers = []; this._lawns = [];
    this._tl = []; this._tlTimer = 0; this._plTimer = 0;
    // breakable props: records (one per prop), falling copies, sim clock
    this.props = []; this._pieces = []; this._propT = 0; this._propTimer = 0; this._rec = null; this._pieceGeo = new Map(); this.brokenCount = 0;
    this.U = {
      uNight: { value: 0 }, uSkyZenith: { value: new THREE.Color('#3c7fd0') }, uSkyHorizon: { value: new THREE.Color('#bfe0f0') },
      uSunDirW: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: new THREE.Color('#ffffff') }, uTime: { value: 0 },
      uNoiseT: { value: null }, uGrainT: { value: null }, uBounce: { value: new THREE.Color(0, 0, 0) }, uPbSun: { value: new THREE.Vector3() }, uProbe: { value: 0 }, // see makeNoiseTiles and WL_FRAG
      uSunset: { value: 0 }, uWet: { value: 0 }, uRain: { value: 0 }, // from G.gfx.weather; ground, water and facade shaders may read them
      uLitFrac: { value: 0 }, uLitEpoch: { value: 0 },
      // shop fronts: atlas textures, game hour (opening hours) and 1 while day-only street props are out (8:00-21:00)
      uShopMap: { value: null }, uShopEmi: { value: null }, uHour: { value: 12 }, uHole: { value: Array.from({ length: 12 }, () => new THREE.Vector4()) }, uHoleN: { value: 0 }, uDayOpen: { value: 1 },
      uFarShMat: { value: new THREE.Matrix4() }, uFarShMap: { value: null }, uFarShOn: { value: 0 }, uDynShMat: { value: new THREE.Matrix4() },
      uFarShTexel: { value: new THREE.Vector2(1 / 2048, 1 / 2048) },
      uLampGrid: { value: null }, uLampRect: { value: new THREE.Vector4(BX0, BZ0, 1 / RW, 1 / RH) }, uLampOn: { value: 0 }, uLampCol: { value: new THREE.Color('#ffb066') },
    };
    this.minimap = null;
  }

  async init() {
    const G = this.G;
    this.rng = makeRng(0x50a1 ^ 20261219);
    LOWQ = G.settings.quality === 'low'; FINE = !LOWQ && G.level !== 'medium';
    if (FINE) softShadows(G.level === 'max' ? 22 : 13, 2 * (ms0(G) >= 4096 ? 96 : ms0(G) <= 1024 ? 62 : 80));
    if (LOWQ) { G.camera.far = 820; G.camera.updateProjectionMatrix(); } // fog is opaque by ~720 m in low quality
    this._layout();
    try { await Promise.race([document.fonts?.load?.('64px Anton'), new Promise((r) => setTimeout(r, 1200))]); } catch (e) { /* ignore */ }
    this.tex = { facade: makeFacadeAtlas(), ground: makeGroundAtlas(), sign: makeSignAtlas(), glow: makeGlowTexture(), shop: makeShopAtlas() };
    this.U.uShopMap.value = this.tex.shop.map; this.U.uShopEmi.value = this.tex.shop.emi;
    { const t = makeNoiseTiles(G.q?.aniso || 4); this.U.uNoiseT.value = t.noise; this.U.uGrainT.value = t.grain; }
    this._makeMaterials();
    this.T = makeTemplates();
    this._generate();
    this._buildColliderGrid();
    try { this._genDoors(); } catch (e) { console.error('[world gen doors]', e); }
    this._buildMeshes();
    try { this._clearLanes(); } catch (e) { console.error('[world lanes]', e); }
    this._makeSky();
    this._makeWater();
    this._makeLights();
    if (FINE) this._makeGrass();
    this._makeTrafficLights();
    this._makeLampGlow();
    this._makeSight();
    this.minimap = { roads: this.roads, buildings: this.colliders, places: this.places };
    await this._makePost();
    this.update(0);
  }

  // ------------------------------------------------------------------------- layout & graph
  _layout() {
    const realX = XL.filter((x) => x !== -600), realZ = ZL.filter((z) => z !== -600 && z !== 600);
    const key = (x, z) => x + ',' + z;
    const nodeMap = new Map();
    for (const x of realX) for (const z of realZ) {
      const n = { id: 0, x, z, links: [], hasLight: false, wx: widthX(x), wz: widthZ(z), mainX: MAIN_X.has(x), mainZ: MAIN_Z.has(z) };
      nodeMap.set(key(x, z), n);
    }
    const inZone = (mx, mz) => ZONES.some((zn) => zn.lx0 !== undefined && mx > zn.lx0 && mx < zn.lx1 && mz > zn.lz0 && mz < zn.lz1);
    const edges = [];
    // roads running along z (constant x)
    for (const x of realX) for (let j = 0; j < realZ.length - 1; j++) {
      const z0 = realZ[j], z1 = realZ[j + 1];
      if (inZone(x, (z0 + z1) / 2)) continue;
      edges.push({ a: nodeMap.get(key(x, z0)), b: nodeMap.get(key(x, z1)), axis: 'z', width: widthX(x), name: X_NAMES[x] || 'Calle', line: x });
    }
    for (const z of realZ) for (let i = 0; i < realX.length - 1; i++) {
      const x0 = realX[i], x1 = realX[i + 1];
      if (inZone((x0 + x1) / 2, z)) continue;
      edges.push({ a: nodeMap.get(key(x0, z)), b: nodeMap.get(key(x1, z)), axis: 'x', width: widthZ(z), name: Z_NAMES[z] || 'Calle', line: z });
    }
    for (const e of edges) { e.a.links.push(e.b); e.b.links.push(e.a); }
    // Las Salinas: every X street goes on from z = 560 to 720 (appended, so the ids of the old nodes do not change)
    const addNode = (x, z, wx = widthX(x), wz = widthZ(z)) => { const n = { id: 0, x, z, links: [], hasLight: false, wx, wz, mainX: MAIN_X.has(x), mainZ: MAIN_Z.has(z) }; nodeMap.set(key(x, z), n); return n; };
    const link = (e) => { edges.push(e); e.a.links.push(e.b); e.b.links.push(e.a); };
    for (const x of realX) for (const z of SALINAS.zLines) addNode(x, z);
    for (const x of realX) for (let j = 0; j < ZS.length - 1; j++) link({ a: nodeMap.get(key(x, ZS[j])), b: nodeMap.get(key(x, ZS[j + 1])), axis: 'z', width: widthX(x), name: X_NAMES[x] || 'Calle', line: x });
    for (const z of SALINAS.zLines) for (let i = 0; i < realX.length - 1; i++) link({ a: nodeMap.get(key(realX[i], z)), b: nodeMap.get(key(realX[i + 1], z)), axis: 'x', width: widthZ(z), name: Z_NAMES[z], line: z });
    // Camino de los Hangares: a loop hanging from Avenida del Aeropuerto, so traffic, GPS and police reach the airfield
    {
      const S = AIRPORT.serviceRoad, W = S.width, pts = S.points.map(([x, z]) => nodeMap.get(key(x, z)) || addNode(x, z, W, W));
      for (let i = 0; i < pts.length - 1; i++) {
        let a = pts[i], b = pts[i + 1]; const axis = a.x === b.x ? 'z' : 'x'; if (a.x > b.x || a.z > b.z) [a, b] = [b, a];
        link({ a, b, axis, width: W, name: S.name, line: axis === 'z' ? a.x : a.z });
      }
    }
    isla.roads({ addNode, link, node: (x, z) => nodeMap.get(key(x, z)) });
    campo.roads({ addNode, link, node: (x, z) => nodeMap.get(key(x, z)) });
    const nodes = [...nodeMap.values()].filter((n) => n.links.length > 0);
    nodes.forEach((n, i) => { n.id = i; });
    for (const n of nodes) {
      n.links = n.links.map((l) => l.id);
      const deg = n.links.length;
      n.hasLight = deg >= 3 && (n.mainX || n.mainZ);
      n.phase = ((n.id * 7919) % 97) / 97 * 20;
    }
    this.nodes = nodes;
    this.edges = edges;
    this.roads = edges.map((e) => ({ ax: e.a.x, az: e.a.z, bx: e.b.x, bz: e.b.z, width: e.width, name: e.name, lim: e.lim, axis: e.axis, a: e.a.id, b: e.b.id }));

    // blocks (grid cells not in zones) + zones
    const blocks = [];
    const cellInZone = (cx, cz) => ZONES.find((zn) => zn.lx0 !== undefined && cx > zn.lx0 && cx < zn.lx1 && cz > zn.lz0 && cz < zn.lz1);
    for (let i = 0; i < XL.length - 1; i++) for (let j = 0; j < ZL.length - 1; j++) {
      const lx0 = XL[i], lx1 = XL[i + 1], lz0 = ZL[j], lz1 = ZL[j + 1];
      const cx = (lx0 + lx1) / 2, cz = (lz0 + lz1) / 2;
      if (cellInZone(cx, cz)) continue;
      // edge strips are zones too
      if (lx0 === -600 || lz0 === -600 || lz1 === 600) continue;
      const b = {
        lx0, lx1, lz0, lz1,
        x0: lx0 + widthX(lx0) / 2, x1: lx1 - widthX(lx1) / 2, z0: lz0 + widthZ(lz0) / 2, z1: lz1 - widthZ(lz1) / 2,
        walk: { nx: 1, px: 1, nz: 1, pz: 1 },
        main: { nx: MAIN_X.has(lx0), px: MAIN_X.has(lx1), nz: MAIN_Z.has(lz0), pz: MAIN_Z.has(lz1) },
      };
      b.district = this._districtOf((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2);
      const sp = SPECIALS.find((s) => s.lx === lx0 && s.lz === lz0);
      if (sp) { b.special = sp.kind; b.front = sp.front; }
      blocks.push(b);
    }
    for (const zn of ZONES) {
      const [x0, x1, z0, z1] = zn.rect;
      blocks.push({ x0, x1, z0, z1, walk: zn.walk, main: { nx: false, px: false, nz: false, pz: false }, district: zn.district, zone: zn.name });
    }
    // the south, after all the old blocks: 24 cells, the west verge and the airport kerbs
    for (let i = 1; i < XL.length - 1; i++) for (let j = 0; j < ZS.length - 1; j++) {
      const lx0 = XL[i], lx1 = XL[i + 1], lz0 = ZS[j], lz1 = ZS[j + 1];
      blocks.push({
        lx0, lx1, lz0, lz1,
        x0: lx0 + widthX(lx0) / 2, x1: lx1 - widthX(lx1) / 2, z0: lz0 + widthZ(lz0) / 2, z1: lz1 - widthZ(lz1) / 2,
        walk: { nx: 1, px: 1, nz: 1, pz: 1 },
        main: { nx: MAIN_X.has(lx0), px: MAIN_X.has(lx1), nz: MAIN_Z.has(lz0), pz: MAIN_Z.has(lz1) },
        district: 'salinas', cell: SAL_CELLS[lx0 + ',' + lz0], ...(SAL_CELLS[lx0 + ',' + lz0] === 'gas' ? { special: 'gas', front: 'pz' } : {}),
      });
    }
    blocks.push({ x0: -600, x1: -570, z0: 600, z1: 704, walk: { px: 1 }, main: {}, district: 'edge', zone: 'edgeW2' });
    for (const a of AIR_BLOCKS) blocks.push({ x0: a.rect[0], x1: a.rect[1], z0: a.rect[2], z1: a.rect[3], lz0: ZS1, lz1: 880, lx0: -400, lx1: -240, walk: a.walk, main: { nz: true }, district: 'airport', zone: a.name });
    blocks.push(...isla.blocks());
    for (const b of blocks) {
      b.ix0 = b.x0 + (b.walk.nx ? SIDEWALK : 0); b.ix1 = b.x1 - (b.walk.px ? SIDEWALK : 0);
      b.iz0 = b.z0 + (b.walk.nz ? SIDEWALK : 0); b.iz1 = b.z1 - (b.walk.pz ? SIDEWALK : 0);
      b.cx = (b.x0 + b.x1) / 2; b.cz = (b.z0 + b.z1) / 2;
    }
    this.blocks = blocks;

    // raster for isRoad / isSidewalk (1 m cells over the world bounds)
    const R = new Uint8Array(RW * RH); this.raster = R;
    const fill = (x0, z0, x1, z1, v) => {
      const a = clamp(Math.floor(x0 - BX0), 0, RW), b = clamp(Math.ceil(x1 - BX0), 0, RW);
      const c = clamp(Math.floor(z0 - BZ0), 0, RH), d = clamp(Math.ceil(z1 - BZ0), 0, RH);
      for (let z = c; z < d; z++) R.fill(v, z * RW + a, z * RW + b);
    };
    this._fill = fill;
    // ground default: 0 = lot/ground
    fill(SHORE_X, BZ0, BX1, BZ1, 4);      // water
    fill(PROM_X1, QUAY_Z + 20, SHORE_X, BZ1, 3); // sand
    isla.raster(fill); campo.raster(fill, this.bounds);
    for (const b of blocks) {
      const w = b.walk;
      if (w.nz) fill(b.x0, b.z0, b.x1, b.z0 + SIDEWALK, 2);
      if (w.pz) fill(b.x0, b.z1 - SIDEWALK, b.x1, b.z1, 2);
      if (w.nx) fill(b.x0, b.z0, b.x0 + SIDEWALK, b.z1, 2);
      if (w.px) fill(b.x1 - SIDEWALK, b.z0, b.x1, b.z1, 2);
      if (b.district === 'park') fill(b.ix0, b.iz0, b.ix1, b.iz1, 5);
    }
    fill(PROM_X0, QUAY_Z + 20, PROM_X1, PROM_Z1 + 15, 2); // promenade
    { // airfield: runway, taxiway, aprons... are class 8 (tarmac), never roads
      fill(376, 1040, PROM_X1, BZ1, 3);
      for (const [x0, x1, z0, z1] of this._tarmacRects()) fill(x0, z0, x1, z1, 8);
    }
    for (const e of edges) {
      const hw = e.width / 2;
      if (e.axis === 'z') fill(e.a.x - hw, Math.min(e.a.z, e.b.z) - e.a.wz / 2, e.a.x + hw, Math.max(e.a.z, e.b.z) + e.b.wz / 2, 1);
      else fill(Math.min(e.a.x, e.b.x) - e.a.wx / 2, e.a.z - hw, Math.max(e.a.x, e.b.x) + e.b.wx / 2, e.a.z + hw, 1);
    }
    this.pier = { x0: 455, x1: 585, z0: 90, z1: 102 };
    fill(this.pier.x0, this.pier.z0, this.pier.x1, this.pier.z1, 7);

    // pedestrian walking lines (2.6 m from the curb)
    const strips = [];
    for (const b of blocks) {
      const o = 2.6, w = b.walk;
      if (w.nz) strips.push({ ax: b.x0 + 1.5, az: b.z0 + o, bx: b.x1 - 1.5, bz: b.z0 + o });
      if (w.pz) strips.push({ ax: b.x0 + 1.5, az: b.z1 - o, bx: b.x1 - 1.5, bz: b.z1 - o });
      if (w.nx) strips.push({ ax: b.x0 + o, az: b.z0 + 1.5, bx: b.x0 + o, bz: b.z1 - 1.5 });
      if (w.px) strips.push({ ax: b.x1 - o, az: b.z0 + 1.5, bx: b.x1 - o, bz: b.z1 - 1.5 });
    }
    strips.push({ ax: 397.5, az: QUAY_Z + 25, bx: 397.5, bz: 565 });
    strips.push({ ax: 470, az: 96, bx: 575, bz: 96 });
    strips.push({ ax: 397.5, az: 565, bx: 397.5, bz: PROM_Z1 + 8 });
    strips.push({ ax: -66, az: 740, bx: 66, bz: 740 }, { ax: -64, az: 743, bx: 64, bz: 743 }); // terminal forecourt
    strips.push({ ax: 365, az: 657, bx: 365, bz: 699 }); // forecourt of the club
    for (const s of strips) s.len = Math.hypot(s.bx - s.ax, s.bz - s.az);
    this.walkStrips = strips;
  }

  _districtOf(cx, cz) {
    if (cz > 560) return 'salinas';
    if (cz < -400) return 'industrial';
    if (cx > 160) return 'deco';
    if (cx > -240 && cx < 160 && Math.abs(cz) < 240) return 'downtown';
    if (cx < -160 && cz > 240) return 'villas';
    if (cx < -240) return 'suburb';
    return 'mixed';
  }

  // ------------------------------------------------------------------------- materials
  _makeMaterials() {
    const U = this.U, t = this.tex;
    this.mats = [];
    // Lambert everywhere (cheap per-pixel); glass reflections / sun glints are added in the atlas patch
    this.mats[M_GROUND] = patchAtlasMaterial(new THREE.MeshLambertMaterial({ map: t.ground.map || t.ground, vertexColors: true }), U, { key: 'ground', rows: G_ROWS });
    this.mats[M_BUILD] = patchAtlasMaterial(new THREE.MeshLambertMaterial({
      map: t.facade.map, emissiveMap: t.facade.emi, emissive: new THREE.Color(1, 1, 1), vertexColors: true,
      polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 2, // ledges and shop fronts lie on the walls: the wall loses the tie
    }), U, { rm: t.facade.rm, emi: true, reflect: true, key: 'build' });
    this.mats[M_PROPBIG] = patchProp(new THREE.MeshLambertMaterial({ vertexColors: true }), U);
    this.mats[M_RELIEF] = patchProp(new THREE.MeshLambertMaterial({ vertexColors: true }), U, true);
    this.mats[M_FOL] = patchFoliage(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), U);
    this.mats[M_PROP] = this.mats[M_FOL]; // small props live in the foliage cells (sway 0)
    if (!LOWQ) this.mats[M_HILL] = patchHill(new THREE.MeshLambertMaterial(), U);
    this.mats[M_SENAL] = signMaterial(this.roads.filter((q) => Math.max(q.ax, q.bx) < 465).map((q) => q.name), LOWQ);
    this.mats[M_SIGN] = patchSign(new THREE.MeshLambertMaterial({ map: t.sign.map, emissiveMap: t.sign.emi, emissive: 0xffffff, emissiveIntensity: 1, vertexColors: true, alphaTest: 0.24 }), this.U); // alphaTest: free-standing letters
    this.signRects = t.sign.rects;
  }

  // bucket for a material at world position
  B(mat, x, z) {
    let k, cell = -1, tier = 0;
    const fine = mat === M_PROP || mat === M_FOL;
    if (fine) {
      // small props and foliage share one (double-sided, swaying) material: one draw call per 100 m cell
      const fx = clamp(Math.floor((x - BX0) / FCH), 0, NF - 1), fz = clamp(Math.floor((z - BZ0) / FCH), 0, NFZ - 1);
      cell = fz * NF + fx; tier = this._tierForce ?? this._tierHint ?? 1;
      k = 100000 + cell * 4 + tier;
    } else if (mat === M_GROUND) {
      k = -1;
    } else if ((mat === M_SIGN || mat === M_RELIEF) && !LOWQ) { // half chunks: many triangles, and most of them behind the camera
      k = mat * 1000000 + clamp(Math.floor((x - BX0) / (CHUNK / 2)), 0, NCH * 2) + 100 * clamp(Math.floor((z - BZ0) / (CHUNK / 2)), 0, NCHZ * 2);
    } else {
      const cx = clamp(Math.floor((x - BX0) / CHUNK), 0, NCH - 1), cz = clamp(Math.floor((z - BZ0) / CHUNK), 0, NCHZ - 1);
      k = (cz * NCH + cx) * NMAT + mat;
    }
    let b = this._buckets.get(k);
    if (!b) {
      b = new Bucket({ uv: mat === M_GROUND || mat === M_BUILD || mat === M_SIGN, tile: mat === M_GROUND || mat === M_BUILD, sway: fine });
      b.mat = fine ? M_FOL : mat; b.cell = cell; b.tier = tier; this._buckets.set(k, b);
    }
    if (mat === M_PROP) b.s = 0; // props never sway (the bucket's current sway may be left over from foliage)
    return b;
  }
  // Solid box from y0 (default 0) up to h. h is ALSO the walkable top: make it the visual roof height and add thin
  // parapet colliders separately. opts: { y0, walk } (walk: true / false forces / forbids standing on top; default:
  // any top <= 1.6 m, or a box at least 1 m wide on both sides).
  collider(x0, z0, x1, z1, h = 10, opts = null) {
    if (x1 < x0) [x0, x1] = [x1, x0];
    if (z1 < z0) [z0, z1] = [z1, z0];
    const c = { minX: x0, maxX: x1, minZ: z0, maxZ: z1, h };
    if (opts) { if (opts.y0) c.y0 = opts.y0; if (opts.walk !== undefined) c.walk = opts.walk; if (opts.tag) c.tag = opts.tag; if (opts.slope) { c.slope = opts.slope; c.h = Math.max(opts.slope[2], opts.slope[4]); c.walk = opts.walk ?? true; } }
    this.colliders.push(c);
    if (this._g) this._gridPut(c, this.colliders.length - 1);
    return c;
  }
  // the two slopes of a gable roof (same numbers as gable()), from the eaves up: the box under them ends at y
  _gableCol(x0, z0, x1, z1, y, rh, along, over = 0.4) {
    const ax = along === 'x' ? 'z' : 'x', a = ax === 'z' ? z0 : x0, b = ax === 'z' ? z1 : x1, m = (a + b) / 2, e = y - over * 0.3 + over * (rh + over * 0.3) / (m - a + over), o = { y0: y, walk: true };
    for (const [p, yp, q, yq] of [[a, e, m, y + rh], [m, y + rh, b, e]]) { const S = { ...o, slope: [ax, p, yp, q, yq] }; if (ax === 'z') this.collider(x0, p, x1, q, 0, S); else this.collider(p, z0, q, z1, 0, S); }
  }
  // thin boxes along the edge of a roof (see _parapet)
  _railCol(x0, z0, x1, z1, y, h = 0.9, t = 0.3) {
    const o = { y0: y };
    this.collider(x0, z0, x1, z0 + t, y + h, o); this.collider(x0, z1 - t, x1, z1, y + h, o); this.collider(x0, z0 + t, x0 + t, z1 - t, y + h, o); this.collider(x1 - t, z0 + t, x1, z1 - t, y + h, o);
  }

  // ------------------------------------------------------------------------- emit helpers
  // facade prism (axis aligned). st = facade style, uo/vo = atlas offsets (bays/floors)
  prism(x0, z0, x1, z1, y0, y1, st, tint = '#ffffff', o = {}) {
    const B = this.B(M_BUILD, (x0 + x1) / 2, (z0 + z1) / 2);
    B.color(tint); B.t = st.tile;
    const uo = o.uo || 0, vo = o.vo || 0, tw = o.tw || st.tw, th = o.th || st.th;
    const v0 = vo, v1 = vo + (y1 - y0) / th, wx = (x1 - x0) / tw, wz = (z1 - z0) / tw;
    // shop fronts: every face gets its own seed (aTile = 10 + 16 * seed) so the shader can pick each shop's front
    // and hours; o.shopCell forces one always-open cell (special buildings)
    let seeds = null;
    if (st === FS.shop) {
      if (o.shopCell !== undefined) seeds = [0, 1, 2, 3].map(() => SHOP_FORCE + o.shopCell);
      else { const n = (this._shopSeq = (this._shopSeq || 0) + 1); seeds = [0, 1, 2, 3].map((f) => 1 + ((n * 4 + f) % 3999)); }
    }
    const vs = B.nv, S = (f) => { if (seeds) B.t = st.tile + 16 * seeds[f]; };
    S(0); B.quad(x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1, uo, v0, uo + wx, v1);
    S(1); B.quad(x1, y0, z0, x0, y0, z0, x0, y1, z0, x1, y1, z0, uo + 0.5, v0, uo + 0.5 + wx, v1);
    S(2); B.quad(x1, y0, z1, x1, y0, z0, x1, y1, z0, x1, y1, z1, uo + 0.25, v0, uo + 0.25 + wz, v1);
    S(3); B.quad(x0, y0, z0, x0, y0, z1, x0, y1, z1, x0, y1, z0, uo + 0.75, v0, uo + 0.75 + wz, v1);
    if (o.roof !== false) { B.t = o.roof ?? T_ROOF_GRAVEL; B.color(o.roofTint || '#ffffff'); B.hquad(x0, z0, x1, z1, y1, 16); }
    if (seeds && o.shopCell === undefined) { const f = { r: [x0, z0, x1, z1], seeds, uo, tw, skip: {}, B, v0: vs }; this._shopFaces.push(f); return f; }
    return seeds ? { seeds, uo, tw } : null;
  }
  // convex polygon prism (pts: [[x,z],...])
  polyPrism(pts, y0, y1, st, tint = '#ffffff', o = {}) {
    let cx = 0, cz = 0; for (const p of pts) { cx += p[0]; cz += p[1]; } cx /= pts.length; cz /= pts.length;
    const B = this.B(M_BUILD, cx, cz); B.color(tint); B.t = st.tile;
    const th = o.th || st.th, tw = o.tw || st.tw; let u = o.uo || 0; const v0 = o.vo || 0, v1 = v0 + (y1 - y0) / th;
    // orientation
    const p0 = pts[0], p1 = pts[1];
    const nx0 = -(p1[1] - p0[1]), nz0 = p1[0] - p0[0];
    const mx = (p0[0] + p1[0]) / 2 - cx, mz = (p0[1] + p1[1]) / 2 - cz;
    const P = nx0 * mx + nz0 * mz >= 0 ? pts : pts.slice().reverse();
    for (let i = 0; i < P.length; i++) {
      const a = P[i], b = P[(i + 1) % P.length]; const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      B.quad(a[0], y0, a[1], b[0], y0, b[1], b[0], y1, b[1], a[0], y1, a[1], u, v0, u + L / tw, v1);
      u += Math.round(L / tw * 4) / 4;
    }
    if (o.roof !== false) {
      B.t = o.roof ?? T_ROOF_GRAVEL; B.color('#ffffff');
      const c = B.v(cx, y1, cz, 0, 1, 0, cx / 16, -cz / 16);
      const idx = P.map((p) => B.v(p[0], y1, p[1], 0, 1, 0, p[0] / 16, -p[1] / 16));
      for (let i = 0; i < idx.length; i++) {
        const a = P[i], b = P[(i + 1) % P.length];
        const ny = (a[1] - cz) * (b[0] - cx) - (a[0] - cx) * (b[1] - cz);
        if (ny > 0) B.tri(c, idx[i], idx[(i + 1) % idx.length]); else B.tri(c, idx[(i + 1) % idx.length], idx[i]);
      }
    }
  }
  // gable roof over x0..x1,z0..z1 starting at y, ridge along 'x' or 'z'
  gable(x0, z0, x1, z1, y, rh, along, tint, wallTint, st = FS.house, over = 0.4) {
    const B = this.B(M_BUILD, (x0 + x1) / 2, (z0 + z1) / 2);
    const yt = y + rh;
    if (along === 'x') {
      const zc = (z0 + z1) / 2, X0 = x0 - over, X1 = x1 + over, Z0 = z0 - over, Z1 = z1 + over;
      const sl = Math.hypot(zc - Z0, rh) / 4;
      B.color(tint); B.t = T_ROOF_TERRA;
      B.quad(X1, y - over * 0.3, Z0, X0, y - over * 0.3, Z0, X0, yt, zc, X1, yt, zc, 0, 0, (X1 - X0) / 4, sl);
      B.quad(X0, y - over * 0.3, Z1, X1, y - over * 0.3, Z1, X1, yt, zc, X0, yt, zc, 0, 0, (X1 - X0) / 4, sl);
      B.color(wallTint); B.t = st.tile;
      const vb = 0.5, vt = 0.5 + rh / st.th;
      for (const [xx, s] of [[x1, 1], [x0, -1]]) {
        const za = s > 0 ? z1 : z0, zb = s > 0 ? z0 : z1;
        const i = B.v(xx, y, za, s, 0, 0, 0, vb); B.v(xx, y, zb, s, 0, 0, (z1 - z0) / st.tw, vb); B.v(xx, yt, zc, s, 0, 0, (z1 - z0) / st.tw / 2, vt);
        B.tri(i, i + 1, i + 2);
      }
    } else {
      const xc = (x0 + x1) / 2, X0 = x0 - over, X1 = x1 + over, Z0 = z0 - over, Z1 = z1 + over;
      const sl = Math.hypot(xc - X0, rh) / 4;
      B.color(tint); B.t = T_ROOF_TERRA;
      B.quad(X1, y - over * 0.3, Z1, X1, y - over * 0.3, Z0, xc, yt, Z0, xc, yt, Z1, 0, 0, (Z1 - Z0) / 4, sl);
      B.quad(X0, y - over * 0.3, Z0, X0, y - over * 0.3, Z1, xc, yt, Z1, xc, yt, Z0, 0, 0, (Z1 - Z0) / 4, sl);
      B.color(wallTint); B.t = st.tile;
      const vb = 0.5, vt = 0.5 + rh / st.th;
      for (const [zz, s] of [[z1, 1], [z0, -1]]) {
        const xa = s > 0 ? x0 : x1, xb = s > 0 ? x1 : x0;
        const i = B.v(xa, y, zz, 0, 0, s, 0, vb); B.v(xb, y, zz, 0, 0, s, (x1 - x0) / st.tw, vb); B.v(xc, yt, zz, 0, 0, s, (x1 - x0) / st.tw / 2, vt);
        B.tri(i, i + 1, i + 2);
      }
    }
  }
  // ledge around a rectangle: outer face, top and underside (24 triangles). Relief only: no collider
  _band(x0, z0, x1, z1, y0, y1, out, hex, mat = M_RELIEF) {
    const B = this.B(mat, (x0 + x1) / 2, (z0 + z1) / 2), X0 = x0 - out, X1 = x1 + out, Z0 = z0 - out, Z1 = z1 + out; B.color(hex);
    B.quad(X0, y0, Z1, X1, y0, Z1, X1, y1, Z1, X0, y1, Z1); B.quad(X1, y0, Z0, X0, y0, Z0, X0, y1, Z0, X1, y1, Z0); B.quad(X1, y0, Z1, X1, y0, Z0, X1, y1, Z0, X1, y1, Z1); B.quad(X0, y0, Z0, X0, y0, Z1, X0, y1, Z1, X0, y1, Z0);
    for (const [y, up] of [[y1, 1], [y0, 0]]) for (const [a, b, c, d] of [[[X0, Z1], [X1, Z1], [x1, z1], [x0, z1]], [[X1, Z0], [X0, Z0], [x0, z0], [x1, z0]], [[X1, Z1], [X1, Z0], [x1, z0], [x1, z1]], [[X0, Z0], [X0, Z1], [x0, z1], [x0, z0]]]) {
      if (up) B.quad(a[0], y, a[1], b[0], y, b[1], c[0], y, c[1], d[0], y, d[1]); else B.quad(b[0], y, b[1], a[0], y, a[1], d[0], y, d[1], c[0], y, c[1]);
    }
  }
  // upright fin on a wall: two sides and the front (6 triangles). f = side, t = place along it, d = depth, w = width
  _fin(r, f, t, y0, y1, w, d, hex) {
    const n = f === 'px' || f === 'pz' ? 1 : -1, B = this.B(M_RELIEF, (r[0] + r[2]) / 2, (r[1] + r[3]) / 2); B.color(hex);
    const P = f === 'pz' || f === 'nz' ? (u, o) => [r[0] + t + u * n, (n > 0 ? r[3] : r[1]) + o * n] : (u, o) => [(n > 0 ? r[2] : r[0]) + o * n, r[1] + t - u * n];
    const a = P(-w / 2, 0), b = P(-w / 2, d), c = P(w / 2, d), e = P(w / 2, 0);
    for (const [p, q] of [[a, b], [b, c], [c, e]]) B.quad(p[0], y0, p[1], q[0], y0, q[1], q[0], y1, q[1], p[0], y1, p[1]);
  }
  // relief of one shaft of a tower: 0 slabs every few floors, 1 fins, 2 corner piers with slabs. Chosen from the position
  _towerRelief(r, y0, y1, st, kind, last) {
    const top = y1 - (last ? 1.4 : 0.2), dark = { 0: '#5f7284', 1: '#5b8780', 2: '#6d5a46', 3: '#cfcac0' }[st.tile] || '#8a8f94', light = { 0: '#6f8799', 1: '#5f8a82', 2: '#8a7256', 3: '#cfcabf' }[st.tile] || '#b4bcc0', W = r[2] - r[0], D = r[3] - r[1];
    if (top - y0 < 5) return;
    if (kind !== 1) for (let y = y0 + 3.6 * (kind ? 4 : 3), k = 0; y < top - 1; y += 3.6 * (kind ? 6 : 3), k++) this._band(r[0], r[1], r[2], r[3], y - 0.32, y + 0.05, kind ? 0.5 : 0.4, kind ? light : k % 2 ? dark : light);
    if (kind === 1) for (const f of ['nz', 'pz', 'nx', 'px']) { const L = f[1] === 'z' ? W : D; for (let t = 0; t <= L + 0.01; t += L > 26 ? 6 : 3) this._fin(r, f, clamp(t, 0.12, L - 0.12), y0, top, 0.24, 0.45, light); }
    if (kind === 2) for (const f of ['nz', 'pz', 'nx', 'px']) { const L = f[1] === 'z' ? W : D; for (const t of [0.5, L - 0.5]) this._fin(r, f, t, y0, top, 1.0, 0.42, dark); if (L > 20) this._fin(r, f, L / 2, y0, top, 0.7, 0.42, dark); }
  }
  // windows of a wall along the front: calls fn(t, floor, k) for the bays of a face, t from its left end seen from the street
  _balcony(P, t, y, w, d, rail, floor = '#e9e4da') {
    // slab with underside and a rail panel: 18 triangles, near tier
    const a = P(t - w / 2, 0), b = P(t + w / 2, 0), c = P(t + w / 2, d), e = P(t - w / 2, d), mx = (a[0] + c[0]) / 2, mz = (a[1] + c[1]) / 2;
    this._tierHint = 1; const B = this.B(M_PROP, mx, mz); this._tierHint = null; B.color(floor);
    const q = (p, r, y0, y1) => B.quad(p[0], y0, p[1], r[0], y0, r[1], r[0], y1, r[1], p[0], y1, p[1]);
    B.quad(e[0], y, e[1], c[0], y, c[1], b[0], y, b[1], a[0], y, a[1]); B.quad(c[0], y - 0.14, c[1], e[0], y - 0.14, e[1], a[0], y - 0.14, a[1], b[0], y - 0.14, b[1]);
    q(e, c, y - 0.14, y); q(a, e, y - 0.14, y); q(c, b, y - 0.14, y);
    B.color(rail); q(e, c, y + 0.1, y + 0.92); q(a, e, y + 0.1, y + 0.92); q(c, b, y + 0.1, y + 0.92);
  }
  _facePoint(r, f) { return f === 'pz' ? (t, o) => [r[0] + t, r[3] + o] : f === 'nz' ? (t, o) => [r[2] - t, r[1] - o] : f === 'px' ? (t, o) => [r[2] + o, r[3] - t] : (t, o) => [r[0] - o, r[1] + t]; }
  // flat coloured box in the prop material
  pbox(x0, y0, z0, x1, y1, z1, hex, mat = M_PROP) {
    // big structures stay visible far away (and in the far city shadow)
    const ext = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0));
    if (mat === M_PROP && Math.abs(y1 - y0) > 4 && ext > 6) mat = M_PROPBIG;
    this._tierHint = ext < 2.5 ? 0 : 1;
    const B = this.B(mat, (x0 + x1) / 2, (z0 + z1) / 2); this._tierHint = null;
    B.color(hex); B.box(x0, y0, z0, x1, y1, z1); const st = this._tplStats || (this._tplStats = {}); st.pbox = (st.pbox || 0) + 10; }
  prbox(cx, y0, cz, hx, h, hz, rot, hex, mat = M_PROP) {
    this._tierHint = Math.max(hx * 2, hz * 2, h) < 2.5 ? 0 : 1;
    const B = this.B(mat, cx, cz); this._tierHint = null; B.color(hex); B.rbox(cx, y0, cz, hx, h, hz, rot);
  }
  tpl(T, x, y, z, rot = 0, sc = 1, mat = M_PROP, tint = null) {
    if (T._r === undefined) { let r = 0; for (let k = 0; k < T.p.length; k += 3) r = Math.max(r, Math.hypot(T.p[k], T.p[k + 1], T.p[k + 2])); T._r = r; }
    if (mat === M_PROP && T._r * sc > 10) mat = M_PROPBIG;
    this._tierHint = T._r * sc < 2.2 ? 0 : 1; // benches, bins, hydrants, bushes, pumps... only drawn up close
    const B = this.B(mat, x, z); this._tierHint = null;
    const v0 = B.nv;
    appendTemplate(B, T, x, y, z, rot, sc, tint);
    if (this._rec) this._recSeg(B, v0, T, x, y, z, rot, sc);
    const st = this._tplStats || (this._tplStats = {}); st[T._n || '?'] = (st[T._n || '?'] || 0) + T.i.length / 3;
  }
  // ground quad with atlas tile
  gq(tile, x0, z0, x1, z1, y = 0, scale = 8, tint = '#ffffff') {
    if (x1 - x0 < 0.01 || z1 - z0 < 0.01) return;
    if (FINE && y > -0.05 && y < 0.2) this._lawns.push(tile === G_PARK || tile === G_GRASS ? 1 : tile === G_DRYGRASS ? 2 : 0, x0, z0, x1, z1); // see _makeGrass
    if ((tile === G_ASPH || tile === G_APRON) && y > -0.05 && y < 0.05) { // yards, car parks and workshop floors: hard ground (class 8), not a lot where the tyres sink
      const a = clamp(Math.round(x0 - BX0), 0, RW), b = clamp(Math.round(x1 - BX0), 0, RW), d = clamp(Math.round(z1 - BZ0), 0, RH);
      for (let z = clamp(Math.round(z0 - BZ0), 0, RH); z < d; z++) for (let k = z * RW + a, e = z * RW + b; k < e; k++) if (this.raster[k] === 0) this.raster[k] = 8;
    }
    const B = this.B(M_GROUND, (x0 + x1) / 2, (z0 + z1) / 2); B.t = tile; B.color(tint); B.hquad(x0, z0, x1, z1, y, scale);
  }
  // vertical ground-atlas face (curbs, walls) along x (normal ±z) or along z (normal ±x)
  gface(tile, x0, z0, x1, z1, y0, y1, nrm, scale = 4) {
    const B = this.B(M_GROUND, (x0 + x1) / 2, (z0 + z1) / 2); B.t = tile; B.color('#ffffff');
    const L = Math.hypot(x1 - x0, z1 - z0) / scale, H = (y1 - y0) / scale;
    if (nrm === 'pz') B.quad(x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1, 0, 0, L, H);
    else if (nrm === 'nz') B.quad(x1, y0, z0, x0, y0, z0, x0, y1, z0, x1, y1, z0, 0, 0, L, H);
    else if (nrm === 'px') B.quad(x1, y0, z1, x1, y0, z0, x1, y1, z0, x1, y1, z1, 0, 0, L, H);
    else B.quad(x0, y0, z0, x0, y0, z1, x0, y1, z1, x0, y1, z0, 0, 0, L, H);
  }
  // sign quad facing 'rot' (heading of the normal)
  sign(name, cx, cy, cz, rot, w, h, tint = '#ffffff', twoSided = false) {
    const r = this.signRects[name]; if (!r) return;
    const B = this.B(M_SIGN, cx, cz); B.color(tint);
    const nx = Math.sin(rot), nz = Math.cos(rot), rx = nz, rz = -nx, hw = w / 2;
    const ax = cx - rx * hw, az = cz - rz * hw, bx = cx + rx * hw, bz = cz + rz * hw;
    B.quad(ax, cy - h / 2, az, bx, cy - h / 2, bz, bx, cy + h / 2, bz, ax, cy + h / 2, az, r[0], r[1], r[2], r[3]);
    if (twoSided) {
      const ox = -nx * 0.02, oz = -nz * 0.02;
      B.quad(bx + ox, cy - h / 2, bz + oz, ax + ox, cy - h / 2, az + oz, ax + ox, cy + h / 2, az + oz, bx + ox, cy + h / 2, bz + oz, r[0], r[1], r[2], r[3]);
    }
  }
  flatSign(name, cx, y, cz, w, d) {
    const r = this.signRects[name]; if (!r) return;
    const B = this.B(M_SIGN, cx, cz); B.color('#ffffff');
    B.quad(cx - w / 2, y, cz + d / 2, cx + w / 2, y, cz + d / 2, cx + w / 2, y, cz - d / 2, cx - w / 2, y, cz - d / 2, r[0], r[1], r[2], r[3]);
  }
  // glowing box (lamp lenses, neon strips) using a sign swatch
  // a tyre lying flat: tread, shoulders, side wall and the hole
  _tyre(B, x, y, z, R = 0.36, h = 0.23) {
    const N = 14, P = [[R - 0.03, 0, '#17181a'], [R, 0.05, '#222427'], [R, h - 0.05, '#17181a'], [R - 0.04, h, '#2b2d30'], [R * 0.6, h - 0.012, '#0c0d0e'], [R * 0.56, 0]];
    for (let i = 0; i < N; i++) { const a = i / N * Math.PI * 2, b = (i + 1) / N * Math.PI * 2, s = Math.sin(a), c = Math.cos(a), u = Math.sin(b), w = Math.cos(b); for (let q = 0; q < P.length - 1; q++) { const [r0, y0, hex] = P[q], [r1, y1] = P[q + 1]; B.color(hex); B.quad(x + s * r0, y + y0, z + c * r0, x + u * r0, y + y0, z + w * r0, x + u * r1, y + y1, z + w * r1, x + s * r1, y + y1, z + c * r1); } }
  }
  sbox(x0, y0, z0, x1, y1, z1, name = 'lamp', hex = '#ffd9a0') {
    const r = this.signRects[name]; const B = this.B(M_SIGN, (x0 + x1) / 2, (z0 + z1) / 2); B.color(hex);
    if (this._rec) this._recSeg(B, B.nv);
    const u0 = r[0] + 0.0005, v0 = r[1] + 0.0005, u1 = r[2] - 0.0005, v1 = r[3] - 0.0005;
    B.quad(x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1, u0, v0, u1, v1);
    B.quad(x1, y0, z0, x0, y0, z0, x0, y1, z0, x1, y1, z0, u0, v0, u1, v1);
    B.quad(x1, y0, z1, x1, y0, z0, x1, y1, z0, x1, y1, z1, u0, v0, u1, v1);
    B.quad(x0, y0, z0, x0, y0, z1, x0, y1, z1, x0, y1, z0, u0, v0, u1, v1);
    B.quad(x0, y1, z1, x1, y1, z1, x1, y1, z0, x0, y1, z0, u0, v0, u1, v1);
    B.quad(x0, y0, z0, x1, y0, z0, x1, y0, z1, x0, y0, z1, u0, v0, u1, v1);
    if (this._rec) this._recSegEnd(B);
  }
  // awning: sloped striped canopy over a facade, centred at (cx,cz), facing rot, width w, top at y
  awning(cx, y, cz, rot, w, depth = 1.6, idx = 0) {
    const r = this.signRects['awning' + (idx % 8)]; const B = this.B(M_SIGN, cx, cz); B.color('#ffffff');
    const nx = Math.sin(rot), nz = Math.cos(rot), rx = nz, rz = -nx, hw = w / 2;
    const ax = cx - rx * hw, az = cz - rz * hw, bx = cx + rx * hw, bz = cz + rz * hw;
    const fx = nx * depth, fz = nz * depth, yb = y - 0.9;
    (this.awnings || (this.awnings = [])).push([Math.min(ax, bx, ax + fx, bx + fx), Math.max(ax, bx, ax + fx, bx + fx), Math.min(az, bz, az + fz, bz + fz), Math.max(az, bz, az + fz, bz + fz), yb - 0.35, y]);   // cloth: no collider, but a lens must know
    const reps = Math.max(1, Math.round(w / 2));
    const U0 = r[0], U1 = r[0] + (r[2] - r[0]), V0 = r[1], V1 = r[3];
    // top slope (outer edge low)
    B.quad(ax + fx, yb, az + fz, bx + fx, yb, bz + fz, bx, y, bz, ax, y, az, U0, V0, U1, V1);
    // underside
    B.quad(bx + fx, yb, bz + fz, ax + fx, yb, az + fz, ax, y, az, bx, y, bz, U0, V0, U1, V1);
    // valance
    B.quad(ax + fx, yb - 0.35, az + fz, bx + fx, yb - 0.35, bz + fz, bx + fx, yb, bz + fz, ax + fx, yb, az + fz, U0, V0, U1, V0 + (V1 - V0) * 0.3);
    void reps;
  }
  /** Is there an awning between two points (cameras)? */
  awningBetween(a, b) {
    for (const q of this.awnings || []) {
      if (Math.max(a.x, b.x) < q[0] || Math.min(a.x, b.x) > q[1] || Math.max(a.z, b.z) < q[2] || Math.min(a.z, b.z) > q[3] || Math.max(a.y, b.y) < q[4] || Math.min(a.y, b.y) > q[5]) continue;
      let t0 = 0, t1 = 1; const s = (o, e, mn, mx) => { const d = e - o; if (Math.abs(d) < 1e-6) return o >= mn && o <= mx; let u = (mn - o) / d, v = (mx - o) / d; if (u > v) { const w = u; u = v; v = w; } t0 = Math.max(t0, u); t1 = Math.min(t1, v); return t0 <= t1; };
      if (s(a.x, b.x, q[0], q[1]) && s(a.y, b.y, q[4], q[5]) && s(a.z, b.z, q[2], q[3])) return true;
    }
    return false;
  }
  // world position of a local offset relative to (x,z) rotated by rot (heading convention)
  _loc(x, z, rot, lx, lz) { const c = Math.cos(rot), s = Math.sin(rot); return [x + lx * c + lz * s, z - lx * s + lz * c]; }
  addLamp(x, z, rot, kind = 'street', pool = 0) {
    if (kind === 'street') {
      const rec = this._propBegin('lamp', x, z);
      this.tpl(this.T.lamp, x, 0, z, rot);
      const [hx, hz] = this._loc(x, z, rot, 0, 2.1);
      this.sbox(hx - 0.18, 7.22, hz - 0.18, hx + 0.18, 7.32, hz + 0.18, 'lamp', '#ffcf8a');
      rec.lamp = this.lamps.length; this.lamps.push(z > 565 ? { x: hx, y: 7.1, z: hz, col: '#ff9438' } : { x: hx, y: 7.1, z: hz }); // sodium in the south
      this._propEnd(rec);
    } else if (kind === 'park') {
      const rec = this._propBegin('lampPark', x, z);
      this.tpl(this.T.lampPark, x, 0, z, rot);
      this.sbox(x - 0.22, 3.55, z - 0.22, x + 0.22, 3.85, z + 0.22, 'lamp', '#ffe2b0');
      rec.lamp = this.lamps.length; this.lamps.push({ x, y: 3.7, z, small: true });
      this._propEnd(rec);
    } else if (kind === 'tower') {
      this.tpl(this.T.lampTower, x, 0, z, rot);
      for (const lx of [-1.1, -0.35, 0.35, 1.1]) { const [hx, hz] = this._loc(x, z, rot, lx, 0.25); this.sbox(hx - 0.25, 21.4, hz - 0.2, hx + 0.25, 21.9, hz + 0.2, 'lamp', '#fff1d6'); }
      this.lamps.push(pool ? { x, y: 21, z, big: true, pool, col: '#ffe6c0' } : { x, y: 21, z, big: true });
      this.collider(x - 0.5, z - 0.5, x + 0.5, z + 0.5, 22);
    }
  }
  // ------------------------------------------------------------------------- breakable props (generation side)
  // every tpl()/sbox() emitted between _propBegin and _propEnd is recorded as vertex ranges of its bucket, so the prop
  // can later be hidden inside the merged cell geometry (collapsed to a point) and restored, at no draw-call cost
  _propBegin(kind, x, z) {
    const rec = { k: PROP_KINDS[kind], x, z, y: 0, rot: 0, sc: 1, T: null, segs: [], c: null, lamp: -1, broken: false, bt: 0, piece: null };
    this._rec = rec;
    return rec;
  }
  _recSeg(B, v0, T = null, x = 0, y = 0, z = 0, rot = 0, sc = 1) {
    const rec = this._rec;
    B._brk = true;
    rec.segs.push({ b: B, v0, v1: T ? B.nv : -1 });
    if (T && !rec.T) { rec.T = T; rec.y = y; rec.rot = rot; rec.sc = sc; }
  }
  _recSegEnd(B) { const sg = this._rec.segs[this._rec.segs.length - 1]; if (sg && sg.b === B && sg.v1 < 0) sg.v1 = B.nv; }
  _propEnd(rec, half, h, halfZ) {
    this._rec = null;
    const K = rec.k, x = rec.x, z = rec.z;
    let hx = half ?? K.half ?? 0.3, hz = halfZ ?? hx;
    if (K.kind === 'bench') { const c = Math.abs(Math.cos(rec.rot)), s = Math.abs(Math.sin(rec.rot)); hx = c * 0.95 + s * 0.27; hz = s * 0.95 + c * 0.27; }
    const col = this.collider(x - hx, z - hz, x + hx, z + hz, h ?? K.h ?? 4);
    col.brk = rec; if (K.veh) col.veh = true;
    rec.c = col;
    this.props.push(rec);
    return rec;
  }
  _propCancel() { this._rec = null; }
  brkTpl(kind, T, x, y, z, rot = 0, sc = 1, mat = M_PROP, tint = null) {
    const rec = this._propBegin(kind, x, z);
    this.tpl(T, x, y, z, rot, sc, mat, tint);
    return this._propEnd(rec);
  }
  // detailed version (tier 1) + low-poly proxy for the far tier (2), same transform
  addPalm(x, z, rng, sc = 1) {
    const i = (rng() * 4) | 0, r = rng() * TAU, s = sc * (0.85 + rng() * 0.3), q = shopHash(Math.round(x * 7) & 65535, Math.round(z * 7) & 65535), tint = [0.88 + (q & 15) / 60, 0.9 + ((q >> 4) & 15) / 75, 0.8 + ((q >> 8) & 15) / 50];
    this.tpl(this.T.palms[i], x, 0, z, r, s, M_FOL, tint);
    this._tierForce = 2; this.tpl(this.T.palmsFar[i], x, 0, z, r, s, M_FOL, tint); this._tierForce = null;
    return [8, 10.5, 12.5, 7][i] * s; // height
  }
  addTree(x, z, rng, sc = 1) {
    // kind and tint come from the position, not from rng: the random sequence of the city stays as it was
    const i = (rng() * 3) | 0, r = rng() * TAU, s = sc * (0.8 + rng() * 0.4), q = shopHash(Math.round(x * 7) & 65535, Math.round(z * 7) & 65535), k = i * 3 + ((q & 7) < 2 ? 1 : (q & 7) < 4 ? 2 : 0);
    const l = 0.86 + ((q >> 4) & 15) / 55, tint = [l * (0.94 + ((q >> 8) & 7) / 45), l, l * 0.95];
    this.tpl(this.T.trees[k], x, 0, z, r, s, M_FOL, tint);
    this._tierForce = 2; this.tpl(this.T.treesFar[k], x, 0, z, r, s, M_FOL, tint); this._tierForce = null;
  }
  addRamp(x, z, heading, length = 12, height = 2.6, width = 5) {
    // wedge: low end at -length/2 (along heading), high end at +length/2
    const c = Math.cos(heading), s = Math.sin(heading);
    const P = (lx, lz) => [x + lx * c + lz * s, z - lx * s + lz * c];
    const hw = width / 2, hl = length / 2;
    const a = P(-hw, -hl), b = P(hw, -hl), cc = P(hw, hl), d = P(-hw, hl);
    const r = this.signRects.hazard;
    const S = this.B(M_SIGN, x, z); S.color('#ffffff');
    S.quad(a[0], 0.03, a[1], d[0], height, d[1], cc[0], height, cc[1], b[0], 0.03, b[1], r[0], r[1], r[2], r[3]);
    const B = this.B(M_PROP, x, z); B.color('#6d6f73');
    // sides
    let i = B.v(b[0], 0, b[1], c, 0, -s); B.v(cc[0], 0, cc[1], c, 0, -s); B.v(cc[0], height, cc[1], c, 0, -s); B.tri(i, i + 2, i + 1);
    i = B.v(d[0], 0, d[1], -c, 0, s); B.v(a[0], 0, a[1], -c, 0, s); B.v(d[0], height, d[1], -c, 0, s); B.tri(i, i + 2, i + 1);
    B.quad(d[0], 0, d[1], cc[0], 0, cc[1], cc[0], height, cc[1], d[0], height, d[1]);
    // edge stripe on top lip
    B.color('#f1c40f');
    const lip = 0.12;
    B.quad(d[0], height, d[1], cc[0], height, cc[1], cc[0], height + lip, cc[1], d[0], height + lip, d[1]);
    // supports
    this.ramps.push({ x, z, heading, length, height, width });
  }

  // ------------------------------------------------------------------------- generation
  _generate() {
    const rng = this.rng;
    this._genRoads();
    for (const b of this.blocks) {
      this._genSidewalk(b);
      const r = makeRng(Math.floor((b.cx + 1000) * 31 + (b.cz + 1000) * 977));
      try {
        if (b.special) this._genSpecial(b, r);
        else if (b.district === 'downtown') this._genDowntown(b, r);
        else if (b.district === 'deco') this._genDeco(b, r);
        else if (b.district === 'mixed') this._genMixed(b, r);
        else if (b.district === 'suburb') this._genSuburb(b, r);
        else if (b.district === 'villas') this._genVillas(b, r);
        else if (b.district === 'industrial') this._genIndustrial(b, r);
        else if (b.district === 'port') this._genPort(b, r);
        else if (b.district === 'park') this._genPark(b, r);
        else if (b.district === 'edge') this._genEdge(b, r);
        else if (b.district === 'salinas') this._genSalinas(b, r);
        else if (b.district === 'airport') this._genAirportBlock(b, r);
      } catch (e) { console.error('[world gen block]', b.district, e); }
      this._genFurniture(b, r);
    }
    this._genTrafficPoles();
    try { this._genStringLights(makeRng(0x5f1e57a)); } catch (e) { console.warn('[world] string lights', e); }
    this._genCoast(rng);
    try { this._genAirport(); } catch (e) { console.error('[world gen airport]', e); }
    this._genOutskirts();
    // places fallbacks
    const P = this.places;
    P.beach = P.beach || { x: 432, z: 150, name: 'Playa Coral' };
    P.port = P.port || { x: 120, z: -404, name: 'Puerto de Carga' };
    P.downtown = P.downtown || { x: 12, z: 12, name: 'Centro Financiero' };
    P.villas = P.villas || { x: -400, z: 404, name: 'Colinas de Altamira' };
    P.park = P.park || { x: -80, z: 244, name: 'Parque de la Laguna' };
    P.pier = { x: 520, z: 96, name: 'Muelle del Sol' };
    P.marina = { x: 495, z: 97, name: 'Embarcadero del Sol' };
    for (const k of ['safehouse', 'hospital', 'policeStation', 'garage', 'sprayShop', 'gunShop']) if (!P[k]) P[k] = { x: 0, z: 0, name: k };
    try { signs(this, { Template, M4, Bucket, M_PROP, MAT: M_SENAL, CURB: CURB_H, radars: RADARES }); } catch (e) { console.error('[world gen señales]', e); }
    const sh = P.safehouse;
    this.spawn = { x: sh.x, z: sh.z, heading: 0 }; // facing the flat's door
  }

  _genRoads() {
    const Y = 0.02;
    for (const e of this.edges) {
      if (e.campo) { // only the piece on the verge of the city: beyond it campo.js lays its own
        const c = e.a.campo ? e.b : e.a; if (c.campo) continue; if (c.x === -560) this._roadQuad('x', c.z, e.width / 2, CX0, -570, G_ASPH, Y, 8); else this._roadQuad('z', c.x, e.width / 2, CZ0, -570, G_ASPH, Y, 8); continue;
      }
      const W = e.width, hw = W / 2, tile = W > 13 ? G_MAIN : G_ROAD;
      let s0, s1;
      if (e.axis === 'z') { s0 = e.a.z + e.a.wz / 2; s1 = e.b.z - e.b.wz / 2; }
      else { s0 = e.a.x + e.a.wx / 2; s1 = e.b.x - e.b.wx / 2; }
      const zebA = e.a.links.length >= 3, zebB = e.b.links.length >= 3;
      const r0 = s0 + (zebA ? 4 : 0), r1 = s1 - (zebB ? 4 : 0);
      this._roadQuad(e.axis, e.line, hw, r0, r1, tile, Y, W);
      if (zebA) this._roadQuad(e.axis, e.line, hw, s0, s0 + 4, G_ZEBRA, Y, 4, true);
      if (zebB) this._roadQuad(e.axis, e.line, hw, s1 - 4, s1, G_ZEBRA, Y, 4, true);
      // highway median barrier on the ring roads
      if (W >= 20) {
        const m0 = s0 + 10, m1 = s1 - 10;
        if (m1 > m0) {
          if (e.axis === 'z') { this.pbox(e.line - 0.3, 0, m0, e.line + 0.3, 0.85, m1, '#c9c5bc'); this.collider(e.line - 0.3, m0, e.line + 0.3, m1, 0.85); }
          else { this.pbox(m0, 0, e.line - 0.3, m1, 0.85, e.line + 0.3, '#c9c5bc'); this.collider(m0, e.line - 0.3, m1, e.line + 0.3, 0.85); }
        }
      }
    }
    for (const [a, b, c, d] of [[-600, -335, -570, -325], [-600, -315, -570, -305], [-600, 305, -570, 315], [-600, 325, -570, 335], [-600, 704, -570, 706], [-14, -600, -5, -570], [5, -600, 14, -570], [304, -600, 306, -570], [334, -600, 336, -570], [-600, -600, -570, -570], [376, -600, 392, -570]]) this.gq(G_GRASS, a, b, c, d, 0, 8);
    for (const n of this.nodes) if (!n.campo) this.gq(G_ASPH, n.x - n.wx / 2, n.z - n.wz / 2, n.x + n.wx / 2, n.z + n.wz / 2, Y, 8);
  }
  _roadQuad(axis, line, hw, s0, s1, tile, y, tileLen, zebra = false) {
    if (s1 - s0 < 0.05) return;
    const B = this.B(M_GROUND, axis === 'z' ? line : (s0 + s1) / 2, axis === 'z' ? (s0 + s1) / 2 : line);
    B.t = tile; B.color('#ffffff');
    const across = zebra ? (2 * hw) / 4 : 1;
    if (axis === 'z') {
      const x0 = line - hw, x1 = line + hw;
      const a = B.v(x0, y, s1, 0, 1, 0, 0, s1 / tileLen), b = B.v(x1, y, s1, 0, 1, 0, across, s1 / tileLen);
      const c = B.v(x1, y, s0, 0, 1, 0, across, s0 / tileLen), d = B.v(x0, y, s0, 0, 1, 0, 0, s0 / tileLen);
      B.tri(a, b, c); B.tri(a, c, d);
    } else {
      const z0 = line - hw, z1 = line + hw;
      const a = B.v(s0, y, z1, 0, 1, 0, across, s0 / tileLen), b = B.v(s1, y, z1, 0, 1, 0, across, s1 / tileLen);
      const c = B.v(s1, y, z0, 0, 1, 0, 0, s1 / tileLen), d = B.v(s0, y, z0, 0, 1, 0, 0, s0 / tileLen);
      B.tri(a, b, c); B.tri(a, c, d);
    }
  }

  _genSidewalk(b) {
    const w = b.walk, H = CURB_H, C = 0.32;
    const strips = [];
    if (w.nz) strips.push(['nz', b.x0, b.z0, b.x1, b.z0 + SIDEWALK]);
    if (w.pz) strips.push(['pz', b.x0, b.z1 - SIDEWALK, b.x1, b.z1]);
    if (w.nx) strips.push(['nx', b.x0, b.z0 + (w.nz ? SIDEWALK : 0), b.x0 + SIDEWALK, b.z1 - (w.pz ? SIDEWALK : 0)]);
    if (w.px) strips.push(['px', b.x1 - SIDEWALK, b.z0 + (w.nz ? SIDEWALK : 0), b.x1, b.z1 - (w.pz ? SIDEWALK : 0)]);
    for (const [side, x0, z0, x1, z1] of strips) {
      if (side === 'nz') { this.gq(G_CURB, x0, z0, x1, z0 + C, H, 4); this.gq(G_PAVER, x0, z0 + C, x1, z1, H, 4); this.gface(G_CURB, x0, z0, x1, z0, 0, H, 'nz'); this.gface(G_CURB, b.ix0, z1, b.ix1, z1, 0, H, 'pz'); }
      if (side === 'pz') { this.gq(G_CURB, x0, z1 - C, x1, z1, H, 4); this.gq(G_PAVER, x0, z0, x1, z1 - C, H, 4); this.gface(G_CURB, x0, z1, x1, z1, 0, H, 'pz'); this.gface(G_CURB, b.ix0, z0, b.ix1, z0, 0, H, 'nz'); }
      if (side === 'nx') { this.gq(G_CURB, x0, z0, x0 + C, z1, H, 4); this.gq(G_PAVER, x0 + C, z0, x1, z1, H, 4); this.gface(G_CURB, x0, b.z0, x0, b.z1, 0, H, 'nx'); this.gface(G_CURB, x1, b.iz0, x1, b.iz1, 0, H, 'px'); }
      if (side === 'px') { this.gq(G_CURB, x1 - C, z0, x1, z1, H, 4); this.gq(G_PAVER, x0, z0, x1 - C, z1, H, 4); this.gface(G_CURB, x1, b.z0, x1, b.z1, 0, H, 'px'); this.gface(G_CURB, x0, b.iz0, x0, b.iz1, 0, H, 'nx'); }
    }
  }

  // street furniture along the sidewalks of a block
  _genFurniture(b, rng) {
    const w = b.walk;
    const d = b.district;
    const sides = [];
    if (w.nz) sides.push({ s: 'nz', ax: b.x0, az: b.z0, bx: b.x1, bz: b.z0, rot: Math.PI, main: b.main.nz, line: b.lz0 });
    if (w.pz) sides.push({ s: 'pz', ax: b.x0, az: b.z1, bx: b.x1, bz: b.z1, rot: 0, main: b.main.pz, line: b.lz1 });
    if (w.nx) sides.push({ s: 'nx', ax: b.x0, az: b.z0, bx: b.x0, bz: b.z1, rot: -Math.PI / 2, main: b.main.nx, line: b.lx0 });
    if (w.px) sides.push({ s: 'px', ax: b.x1, az: b.z0, bx: b.x1, bz: b.z1, rot: Math.PI / 2, main: b.main.px, line: b.lx1 });
    for (const sd of sides) {
      const L = Math.hypot(sd.bx - sd.ax, sd.bz - sd.az);
      const dx = (sd.bx - sd.ax) / L, dz = (sd.bz - sd.az) / L;
      const nx = Math.sin(sd.rot), nz = Math.cos(sd.rot); // towards road
      const at = (t, off) => [sd.ax + dx * t - nx * off, sd.az + dz * t - nz * off];
      const used = [];
      const free = (t, r) => used.every((u) => Math.abs(u - t) > r);
      // lamps
      const nL = Math.max(1, Math.round((L - 16) / 34));
      for (let k = 0; k < nL; k++) {
        const t = nL === 1 ? L / 2 : 9 + k * ((L - 18) / (nL - 1));
        const [x, z] = clearFront(...at(t, 0.7)); this.addLamp(x, z, sd.rot); used.push(t);
      }
      const bigRoad = sd.main;
      // bus stop on main avenues
      if (bigRoad && L > 40 && rng() < 0.45 && d !== 'edge' && d !== 'port' && !(b.cell === 'club' && sd.s === 'px')) {
        const t = L * (0.3 + rng() * 0.4);
        if (free(t, 5)) { this._busStop(...at(t, 1.0), sd.rot + Math.PI, rng); used.push(t); this.busStops.push({ x: at(t, 1)[0], z: at(t, 1)[1], heading: sd.rot }); }
      }
      // trees / palms
      const treeKind = d === 'deco' || d === 'villas' || (bigRoad && d !== 'industrial') ? (b.cell === 'pans' ? null : 'palm') : d === 'downtown' ? 'planter' : (d === 'mixed' || d === 'suburb' || d === 'park' || (d === 'salinas' && b.cell !== 'pans')) ? 'tree' : null;
      if (treeKind) {
        const step = treeKind === 'palm' ? 14 : 16;
        for (let t = 12; t < L - 10; t += step + rng() * 4) {
          if (!free(t, 3)) continue;
          const [x, z] = clearFront(...at(t, 1.0));
          if (b.cell === 'club' && sd.s === 'px' && Math.abs(z - CLUB.door.z) < 11) continue; // clear view of the neon
          // street trees and small palms (<= 9.6 m) break; big palms and concrete planters stay solid
          if (treeKind === 'palm') {
            const rec = this._propBegin('palm', x, z);
            const ph = this.addPalm(x, z, rng);
            if (ph <= 9.6) this._propEnd(rec, 0.35, 4); else { this._propCancel(rec); this.collider(x - 0.35, z - 0.35, x + 0.35, z + 0.35, 4); }
          } else if (treeKind === 'planter') { this.pbox(x - 0.8, 0, z - 0.8, x + 0.8, 0.55, z + 0.8, '#8c8a84'); this.addTree(x, z, rng, 0.6); this.collider(x - 0.35, z - 0.35, x + 0.35, z + 0.35, 4); }
          else { const rec = this._propBegin('tree', x, z); this.addTree(x, z, rng, 0.85); this._propEnd(rec, 0.35, 4); }
          used.push(t);
        }
      }
      // small props
      const props = [['hydrant', 0.5], ['bin', 0.7], ['bench', d === 'downtown' || d === 'deco' ? 0.6 : 0.3], ['bin', 0.3]];
      for (const [kind, p] of props) {
        if (rng() > p) continue;
        for (let tries = 0; tries < 4; tries++) {
          const t = 8 + rng() * (L - 16);
          if (!free(t, 2.2)) continue;
          if (kind === 'hydrant') { const [x, z] = clearFront(...at(t, 0.6)); this.brkTpl('hydrant', this.T.hydrant, x, CURB_H, z, sd.rot); }
          else if (kind === 'bin') { const [x, z] = clearFront(...at(t, 0.65)); this.brkTpl('bin', this.T.bin, x, CURB_H, z, sd.rot); }
          else { const [x, z] = clearFront(...at(t, 1.0)); this.brkTpl('bench', this.T.bench, x, CURB_H, z, sd.rot + Math.PI); }
          used.push(t); break;
        }
      }
      // parking spots on 18 m avenues (parking lane 1.5 m into the road)
      if (bigRoad && d !== 'edge') {
        const W = sd.s === 'nz' || sd.s === 'pz' ? widthZ(sd.line) : widthX(sd.line);
        if (W === 18) {
          // traffic on this side of the road drives along +d or -d ?
          const travel = Math.atan2(dx, dz); // heading along the side
          const rightX = -Math.cos(travel), rightZ = Math.sin(travel);
          // the block is on the right of travel if right points away from road (−n)
          const h = (rightX * -nx + rightZ * -nz) > 0 ? travel : travel + Math.PI;
          for (let t = 14; t < L - 14; t += 6.5) {
            if (!free(t, 3)) continue;
            const [x, z] = at(t, -1.5);
            this.parkingSpots.push({ x, z, heading: h, fill: d === 'downtown' || d === 'deco' ? 0.68 : 0.55 });
          }
        }
      }
      // kerb-side parking on one side (the block's -x / -z face) of the 12 m streets in the city districts
      if (!bigRoad && (sd.s === 'nz' || sd.s === 'nx') && (d === 'downtown' || d === 'deco' || d === 'mixed' || (d === 'salinas' && b.cell !== 'pans'))) {
        const W = sd.s === 'nz' ? widthZ(sd.line) : widthX(sd.line);
        if (W === 12) {
          const travel = Math.atan2(dx, dz);
          const rightX = -Math.cos(travel), rightZ = Math.sin(travel);
          const h = (rightX * -nx + rightZ * -nz) > 0 ? travel : travel + Math.PI;
          for (let t = 15; t < L - 15; t += 6.4) {
            if (!free(t, 2.6)) continue;
            const [x, z] = at(t, -1.0);
            if (this._rast(x, z) !== 1 || this._rast(...at(t, -3)) !== 1) continue; // a real road lane next to the kerb
            this.parkingSpots.push({ x, z, heading: h, fill: d === 'mixed' ? 0.55 : d === 'salinas' ? 0.45 : 0.65, narrow: true });
          }
        }
      }
    }
  }

  _busStop(x, z, rot, rng) {
    // rot faces the building side; shelter opens toward the road
    const B = this.B(M_PROP, x, z);
    const P = (lx, lz) => this._loc(x, z, rot, lx, lz);
    B.color('#2b3a42');
    for (const lx of [-1.9, 1.9]) { const [px, pz] = P(lx, 0.7); B.box(px - 0.06, CURB_H, pz - 0.06, px + 0.06, CURB_H + 2.6, pz + 0.06); }
    this.prbox(x, CURB_H + 2.6, z, 2.1, 0.1, 1.0, rot, '#2b3a42');
    const [bx, bz] = P(0, 0.75);
    this.prbox(bx, CURB_H + 0.25, bz, 1.8, 2.2, 0.04, rot, '#9fc3cf');
    const ads = ['bb_mango', 'bb_faro', 'bb_pollo', 'bb_radio', 'bb_tortuga', 'bb_cine', 'bb_banco'];
    const [ax, az] = P(1.9, 0.0);
    this.sign(ads[(rng() * ads.length) | 0], ax, CURB_H + 1.4, az, rot + Math.PI / 2, 1.4, 0.7 * 1.4 / 1.4 * 1.0, '#ffffff', true);
    this.tpl(this.T.bench, ...P(0, 0.35), CURB_H, rot + Math.PI);
    const [sx, sz] = P(-2.4, -0.2);
    this.pbox(sx - 0.04, CURB_H, sz - 0.04, sx + 0.04, CURB_H + 2.8, sz + 0.04, '#666');
    this.sign('s_parada', sx, CURB_H + 2.6, sz, rot + Math.PI, 0.5, 0.5, '#ffffff', true);
    void B;
  }

  _genTrafficPoles() {
    for (const n of this.nodes) {
      if (!n.hasLight) continue;
      const linked = n.links.map((id) => this.nodes[id]);
      const dirs = [[0, 1], [0, -1], [1, 0], [-1, 0]];
      for (const [dx, dz] of dirs) {
        // approach from the node on the -d side, travelling +d
        const from = linked.find((m) => Math.sign(m.x - n.x) === -dx && Math.sign(m.z - n.z) === -dz && (dx === 0 ? m.x === n.x : m.z === n.z));
        if (!from) continue;
        const h = Math.atan2(dx, dz);
        const rx = -Math.cos(h), rz = Math.sin(h);
        const wide = (z) => (linked.some((m) => m.campo && (z ? m.x === n.x : m.z === n.z) && this.edges.some((q) => q.width >= 28 && (q.a === n && q.b === m || q.a === m && q.b === n))) ? 14.2 : 0); // a motorway joins here
        const halfAcross = Math.max(dz !== 0 ? n.wx / 2 : n.wz / 2, wide(dz !== 0)), halfAlong = Math.max(dz !== 0 ? n.wz / 2 : n.wx / 2, wide(dz === 0));
        const px = n.x - dx * (halfAlong + 0.9) + rx * (halfAcross + 0.8);
        const pz = n.z - dz * (halfAlong + 0.9) + rz * (halfAcross + 0.8);
        const rot = h + Math.PI;
        const mast = halfAcross >= 8.5;
        this.tpl(mast ? this.T.tlMast : this.T.tlPole, px, CURB_H, pz, rot);
        this.collider(px - 0.22, pz - 0.22, px + 0.22, pz + 0.22, 5);
        const axis = dz !== 0 ? 'z' : 'x';
        const heads = mast ? [[-5.8, 5.6], [0, 3.6]] : [[0, 3.85]];
        for (const [lx, ly] of heads) {
          for (let k = 0; k < 3; k++) {
            const [wx, wz] = this._loc(px, pz, rot, lx, 0.32);
            this._tl.push({ node: n.id, axis, k, x: wx, y: CURB_H + ly + (1 - k) * 0.32, z: wz });
          }
        }
      }
    }
  }

  // ------------------------------------------------------------------------- lots & buildings
  // split the interior into lots along its perimeter. returns lots with front side + leftover court
  _perimeterLots(b, depth, minW, maxW, rng) {
    const x0 = b.ix0, x1 = b.ix1, z0 = b.iz0, z1 = b.iz1;
    const W = x1 - x0, D = z1 - z0;
    const lots = [];
    const split = (a0, a1) => {
      const out = []; let a = a0;
      while (a1 - a > maxW + minW) { const w = minW + rng() * (maxW - minW); out.push([a, a + w]); a += w; }
      if (a1 - a > maxW) { const m = (a + a1) / 2; out.push([a, m], [m, a1]); } else out.push([a, a1]);
      return out;
    };
    if (D < depth * 2 + 6) {
      const m = (z0 + z1) / 2;
      for (const [a, c] of split(x0, x1)) { lots.push({ x0: a, x1: c, z0, z1: m, front: 'nz' }, { x0: a, x1: c, z0: m, z1, front: 'pz' }); }
      return { lots, court: null };
    }
    for (const [a, c] of split(x0, x1)) { lots.push({ x0: a, x1: c, z0, z1: z0 + depth, front: 'nz' }); lots.push({ x0: a, x1: c, z0: z1 - depth, z1, front: 'pz' }); }
    if (W >= depth * 2 + 6) {
      for (const [a, c] of split(z0 + depth, z1 - depth)) { lots.push({ x0, x1: x0 + depth, z0: a, z1: c, front: 'nx' }); lots.push({ x0: x1 - depth, x1, z0: a, z1: c, front: 'px' }); }
      return { lots, court: { x0: x0 + depth, x1: x1 - depth, z0: z0 + depth, z1: z1 - depth } };
    }
    return { lots, court: { x0, x1, z0: z0 + depth, z1: z1 - depth } };
  }
  // dims of a lot along its front & depth
  _lotFrame(l) {
    const along = l.front === 'nz' || l.front === 'pz' ? 'x' : 'z';
    return { along, w: along === 'x' ? l.x1 - l.x0 : l.z1 - l.z0, d: along === 'x' ? l.z1 - l.z0 : l.x1 - l.x0, rot: FACING[l.front] };
  }
  // rect of a building of width w (along front) and depth d inside lot, set back 'sb' from the front edge
  _placeInLot(l, w, d, sb = 0) {
    const cxl = (l.x0 + l.x1) / 2, czl = (l.z0 + l.z1) / 2;
    switch (l.front) {
      case 'nz': return [cxl - w / 2, l.z0 + sb, cxl + w / 2, l.z0 + sb + d];
      case 'pz': return [cxl - w / 2, l.z1 - sb - d, cxl + w / 2, l.z1 - sb];
      case 'nx': return [l.x0 + sb, czl - w / 2, l.x0 + sb + d, czl + w / 2];
      default: return [l.x1 - sb - d, czl - w / 2, l.x1 - sb, czl + w / 2];
    }
  }
  // point on the front face centre of rect r facing f, pushed out by 'off'
  _frontPoint(r, f, off = 0) {
    const [x0, z0, x1, z1] = r;
    switch (f) {
      case 'nz': return [(x0 + x1) / 2, z0 - off];
      case 'pz': return [(x0 + x1) / 2, z1 + off];
      case 'nx': return [x0 - off, (z0 + z1) / 2];
      default: return [x1 + off, (z0 + z1) / 2];
    }
  }
  _faceWidth(r, f) { return f === 'nz' || f === 'pz' ? r[2] - r[0] : r[3] - r[1]; }
  // sidewalk point in front of a block side (for places)
  _sidewalkPoint(b, f, t = 0.5) {
    switch (f) {
      case 'nz': return { x: lerp(b.x0 + 6, b.x1 - 6, t), z: b.z0 + 2.2, heading: Math.PI };
      case 'pz': return { x: lerp(b.x0 + 6, b.x1 - 6, t), z: b.z1 - 2.2, heading: 0 };
      case 'nx': return { x: b.x0 + 2.2, z: lerp(b.z0 + 6, b.z1 - 6, t), heading: -Math.PI / 2 };
      default: return { x: b.x1 - 2.2, z: lerp(b.z0 + 6, b.z1 - 6, t), heading: Math.PI / 2 };
    }
  }
  _roofClutter(x0, z0, x1, z1, y, rng, n = 3, tanks = false, keep = null) {
    const w = x1 - x0, d = z1 - z0;
    if (w < 4 || d < 4) return;
    // keep: rect [x0, z0, x1, z1] left free for the roof hut and the way out of it (same random numbers either way)
    const col = (x, z, hx, hz, h) => this.collider(x - hx, z - hz, x + hx, z + hz, y + h, { y0: y });
    // AC units, dishes and vents fall in the near tier by size; antennas / water tanks stay in the mid tier (skyline)
    for (let k = 0; k < n; k++) {
      const x = x0 + 1.5 + rng() * (w - 3), z = z0 + 1.5 + rng() * (d - 3), q = rng(), free = !keep || x < keep[0] - 1.2 || x > keep[2] + 1.2 || z < keep[1] - 1.2 || z > keep[3] + 1.2;
      if (tanks && q < 0.3) { const a = rng() * TAU; if (free) { this.tpl(this.T.waterTank, x, y, z, a, 0.8); col(x, z, 1.05, 1.05, 3.4); } }
      else if (q < 0.65) { const k = (rng() * 4) | 0; if (free) { this.tpl(this.T.ac, x, y, z, k * Math.PI / 2); col(x, z, k % 2 ? 0.5 : 0.7, k % 2 ? 0.7 : 0.5, 0.92); } }
      else if (q < 0.8) { const a = rng() * TAU; if (free) this.tpl(this.T.dish, x, y, z, a); }
      else if (q < 0.9) { const a = rng() * TAU; if (free) this.tpl(this.T.antenna, x, y, z, a); }
      else if (free) { this.pbox(x - 1.2, y, z - 1, x + 1.2, y + 2.2, z + 1, '#bdb8ae'); col(x, z, 1.2, 1, 2.2); }
    }
  }
  _parapet(x0, z0, x1, z1, y, hex = '#e6e1d8', h = 0.9, t = 0.3) {
    this.pbox(x0, y, z0, x1, y + h, z0 + t, hex); this.pbox(x0, y, z1 - t, x1, y + h, z1, hex);
    this.pbox(x0, y, z0 + t, x0 + t, y + h, z1 - t, hex); this.pbox(x1 - t, y, z0 + t, x1, y + h, z1 - t, hex);
  }

  // glass tower with podium
  _tower(x0, z0, x1, z1, h, rng, opts = {}) {
    const styles = [FS.glassBlue, FS.glassTeal, FS.glassBronze, FS.office, FS.glassBlue, FS.glassTeal];
    const st = opts.style || styles[(rng() * styles.length) | 0];
    const snap = (v) => Math.max(9, Math.floor(v / 3) * 3);
    let w = snap(x1 - x0), d = snap(z1 - z0);
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    const X0 = cx - w / 2, X1 = cx + w / 2, Z0 = cz - d / 2, Z1 = cz + d / 2;
    const uo = ((rng() * 4) | 0) * 0.25, vo = ((rng() * 4) | 0) * 0.25;
    // podium: shops + 0-2 office floors
    this.prism(X0, Z0, X1, Z1, 0, 4.5, FS.shop, '#ffffff', { roof: false, uo: ((rng() * 4) | 0) * 0.25 });
    const podFl = (rng() * 3) | 0;
    const podTop = 4.5 + podFl * 3.6;
    if (podFl) this.prism(X0, Z0, X1, Z1, 4.5, podTop, FS.office, '#ffffff', { roof: false, uo, vo });
    this.B(M_BUILD, cx, cz).t = T_ROOF_CONC;
    { const B = this.B(M_BUILD, cx, cz); B.t = T_ROOF_CONC; B.color('#ffffff'); B.hquad(X0, Z0, X1, Z1, podTop, 16); }
    this.collider(X0, Z0, X1, Z1, podTop); const tier = (a, y0, y1) => this.collider(a[0], a[1], a[2], a[3], y1, { y0 });
    this._railCol(X0, Z0, X1, Z1, podTop, 0.9); this._parapet(X0, Z0, X1, Z1, podTop, '#cfccc4', 0.9, 0.3);
    const tint = st === FS.office ? '#ffffff' : ['#ffffff', '#f2f8ff', '#fff8ee'][(rng() * 3) | 0];
    const type = opts.type || (rng() < 0.35 ? 'setback' : rng() < 0.5 ? 'octa' : 'box');
    let topRect; const look = shopHash(Math.round(cx * 3) & 65535, Math.round(cz * 3) & 65535) % 5 % 3;
    this._band(X0, Z0, X1, Z1, 4.32, 4.62, 0.55, '#bdb7ac'); // canopy over the shops
    const ins = w > 24 && d > 24 ? 3 : 0;
    if (type === 'box' || Math.min(w, d) < 18) {
      const a = [X0 + ins, Z0 + ins, X1 - ins, Z1 - ins];
      this.prism(a[0], a[1], a[2], a[3], podTop, h, st, tint, { uo, vo }); tier(a, podTop, h); this._towerRelief(a, podTop, h, st, look, true);
      topRect = a;
    } else if (type === 'setback') {
      let a = [X0 + ins, Z0 + ins, X1 - ins, Z1 - ins], y = podTop;
      const tiers = 2 + ((rng() * 2) | 0);
      for (let k = 0; k < tiers; k++) {
        const yt = k === tiers - 1 ? h : y + (h - y) * (0.45 + rng() * 0.2);
        this.prism(a[0], a[1], a[2], a[3], y, yt, st, tint, { uo, vo: vo + (y - podTop) / st.th }); tier(a, y, yt); this._towerRelief(a, y, yt, st, look, k === tiers - 1);
        if (k < tiers - 1) {
          this._parapet(a[0], a[1], a[2], a[3], yt, '#d9d6cf', 1.0, 0.4); this._railCol(a[0], a[1], a[2], a[3], yt, 1, 0.4);
          const s = 3 * (1 + ((rng() * 2) | 0));
          if (a[2] - a[0] - 2 * s < 9 || a[3] - a[1] - 2 * s < 9) { topRect = a; h = yt; break; }
          a = [a[0] + s, a[1] + s, a[2] - s, a[3] - s];
        }
        y = yt; topRect = a;
      }
    } else {
      const a = [X0 + ins, Z0 + ins, X1 - ins, Z1 - ins], c = Math.min(6, Math.floor((Math.min(a[2] - a[0], a[3] - a[1]) / 4) / 3) * 3 || 3);
      const pts = [[a[0] + c, a[1]], [a[2] - c, a[1]], [a[2], a[1] + c], [a[2], a[3] - c], [a[2] - c, a[3]], [a[0] + c, a[3]], [a[0], a[3] - c], [a[0], a[1] + c]];
      this.polyPrism(pts, podTop, h, st, tint, { uo, vo });
      { // rings of the eight-sided shafts
        const B = this.B(M_RELIEF, cx, cz), cl = { 0: '#6f8799', 1: '#5f8a82', 2: '#8a7256', 3: '#cfcabf' }[st.tile] || '#b4bcc0', k0 = 0.45, O = pts.map(([x, z]) => { const l = Math.hypot(x - cx, z - cz); return [cx + (x - cx) * (1 + k0 / l), cz + (z - cz) * (1 + k0 / l)]; });
        for (let y = podTop + 10.8; y < h - 3; y += 3.6 * (look ? 4 : 3)) for (let i = 0; i < 8; i++) { const j = (i + 1) % 8, a = pts[i], b = pts[j], p = O[i], q = O[j], y0 = y - 0.32, y1 = y + 0.05; B.color(cl); B.quad(q[0], y0, q[1], p[0], y0, p[1], p[0], y1, p[1], q[0], y1, q[1]); B.quad(q[0], y1, q[1], p[0], y1, p[1], a[0], y1, a[1], b[0], y1, b[1]); B.quad(p[0], y0, p[1], q[0], y0, q[1], b[0], y0, b[1], a[0], y0, a[1]); }
      }
      topRect = [a[0] + c, a[1] + c, a[2] - c, a[3] - c];
      for (let k = 0, n = Math.max(2, Math.round(c / 1.5)); k <= n; k++) { const p = c * Math.max(0, k - 0.25) / n, q = c * Math.max(0, n - k - 0.25) / n; tier([a[0] + p, a[1] + q, a[2] - p, a[3] - q], podTop, h); }
      // crown ring
      const col = PAL.neon[(rng() * PAL.neon.length) | 0];
      for (let i = 0; i < 8; i++) {
        const p = pts[i], q = pts[(i + 1) % 8];
        const mx = (p[0] + q[0]) / 2, mz = (p[1] + q[1]) / 2, L = Math.hypot(q[0] - p[0], q[1] - p[1]);
        const rot = Math.atan2(mx - cx, mz - cz);
        const nrot = Math.round(rot / (Math.PI / 4)) * (Math.PI / 4);
        this.sign('white', mx + Math.sin(nrot) * 0.06, h - 0.6, mz + Math.cos(nrot) * 0.06, nrot, L, 0.35, col);
      }
    }
    const [t0, t1, t2, t3] = topRect;
    // crown neon strips on box/setback tops
    if (type !== 'octa' && rng() < 0.6) {
      const col = PAL.neon[(rng() * PAL.neon.length) | 0];
      const yy = h - 0.5;
      this.sign('white', (t0 + t2) / 2, yy, t3 + 0.06, 0, t2 - t0, 0.3, col);
      this.sign('white', (t0 + t2) / 2, yy, t1 - 0.06, Math.PI, t2 - t0, 0.3, col);
      this.sign('white', t2 + 0.06, yy, (t1 + t3) / 2, Math.PI / 2, t3 - t1, 0.3, col);
      this.sign('white', t0 - 0.06, yy, (t1 + t3) / 2, -Math.PI / 2, t3 - t1, 0.3, col);
    }
    this._parapet(t0, t1, t2, t3, h, '#cfccc4', 1.1, 0.35); if (type !== 'setback') this._railCol(t0, t1, t2, t3, h, 1.1, 0.35); else if (!this.colliders.some((c) => c.y0 === h && c.minX === t0 && c.minZ === t1)) this._railCol(t0, t1, t2, t3, h, 1.1, 0.35);
    const bld = this.addBuilding({ kind: 'office', rect: [X0, X1, Z0, Z1], h: podTop, roofY: h, top: [t0, t2, t1, t3], roofSign: opts.roofSign || null, tower: true, want: [] }); this._towers.push(bld);
    const tw = t2 - t0, td = t3 - t1, tcx = (t0 + t2) / 2, tcz = (t1 + t3) / 2;
    if (tw >= 20 && td >= 20 && rng() < 0.5) {
      this.flatSign('helipad', tcx, h + 0.06, tcz, 14, 14); bld.pad = { x: tcx, z: tcz };
    } else if (tw > 12 && td > 12) {
      bld.pent = [tcx - tw * 0.225, tcz - td * 0.225, tcx + tw * 0.225, tcz + td * 0.225]; this.collider(...bld.pent, h + 4.5, { y0: h });
      const pw = tw * 0.45, pd = td * 0.45;
      this.prism(tcx - pw / 2, tcz - pd / 2, tcx + pw / 2, tcz + pd / 2, h, h + 4.5, FS.concrete, '#ffffff', { roof: T_ROOF_CONC });
      this._roofClutter(t0 + 1, t1 + 1, t2 - 1, t3 - 1, h, rng, 3, false, [bld.pent[0] - 0.2, bld.pent[1] - 2, bld.pent[2] + 0.2, bld.pent[3] + 2]);
    }
    if (h > 110 && rng() < 0.7) {
      let sh = 12 + rng() * 20;
      const ax = bld.pad ? t2 - 1.1 : tcx, az = bld.pad ? t1 + 1.1 : tcz; if (bld.pad) sh = Math.min(sh, 9); // a pad keeps its middle free: short mast in the corner
      this.pbox(ax - 0.25, h, az - 0.25, ax + 0.25, h + sh, az + 0.25, '#b8bcc0', M_PROPBIG);
      this.sbox(ax - 0.35, h + sh, az - 0.35, ax + 0.35, h + sh + 0.6, az + 0.35, 'white', '#ff2a2a');
    }
    if (opts.roofSign) {
      const sw = Math.min(tw * 0.9, 26), sh2 = sw * 110 / 640;
      this.sign(opts.roofSign, tcx, h + 2.2 + sh2 / 2, t3 - 1.5, 0, sw, sh2, '#ffffff', true);
      this.pbox(tcx - sw / 2, h, t3 - 1.7, tcx - sw / 2 + 0.3, h + 2.4, t3 - 1.4, '#555'); this.pbox(tcx + sw / 2 - 0.3, h, t3 - 1.7, tcx + sw / 2, h + 2.4, t3 - 1.4, '#555');
    }
    return { rect: [X0, Z0, X1, Z1], h };
  }

  // art-deco low rise on a lot (with shop, awning, neon)
  _decoBuilding(l, rng, opts = {}) {
    const f = this._lotFrame(l);
    const bay = 3.5;
    const w = Math.max(7, Math.floor((f.w - 0.6) / bay) * bay), d = Math.max(8, Math.min(f.d - 1, 18));
    const r = this._placeInLot(l, w, d, 0);
    const floors = opts.floors || (2 + ((rng() * 3) | 0));
    const H = 4.5 + (floors - 1) * 3.5;
    const tint = opts.tint || PAL.deco[(rng() * PAL.deco.length) | 0];
    const accent = PAL.decoAccent[(rng() * PAL.decoAccent.length) | 0];
    const st = rng() < 0.55 ? FS.decoA : FS.decoB;
    const shopFace = this.prism(r[0], r[1], r[2], r[3], 0, 4.5, FS.shop, '#ffffff', { roof: false, uo: ((rng() * 4) | 0) * 0.25 });
    this.prism(r[0], r[1], r[2], r[3], 4.5, H, st, tint, { uo: ((rng() * 4) | 0) * 0.25, vo: ((rng() * 4) | 0) * 0.25, roofTint: '#ffffff' });
    this.collider(r[0], r[1], r[2], r[3], H); this._railCol(r[0], r[1], r[2], r[3], H, 1.05);
    // accent band & parapet
    this._parapet(r[0] - 0.15, r[1] - 0.15, r[2] + 0.15, r[3] + 0.15, H - 0.2, accent, 0.45, 0.35);
    this._parapet(r[0], r[1], r[2], r[3], H + 0.25, tint, 0.8, 0.3);
    this.pbox(r[0] - 0.12, 4.4, r[1] - 0.12, r[2] + 0.12, 4.65, r[3] + 0.12, accent);
    { const P = this._facePoint(r, l.front), W0 = this._faceWidth(r, l.front), cu = shopHash(Math.round(r[0] * 5) & 65535, Math.round(r[1] * 5) & 65535);
      for (let y = 4.5; y < H - 1; y += 3.5) { // continuous eyebrows (or, on some houses, balconies under every other window)
        const yb = y + 2.98, a = P(0.5, 0), b = P(W0 - 0.5, 0.42); this.pbox(Math.min(a[0], b[0]), yb, Math.min(a[1], b[1]), Math.max(a[0], b[0]), yb + 0.13, Math.max(a[1], b[1]), cu % 3 ? tint : accent);
        if (cu % 3 === 1 && y > 5) for (let t = bay / 2, k = 0; t < W0; t += bay, k++) if ((k + cu) % 2 === 0) this._balcony(P, t, y + 0.2, 2.7, 0.95, accent, '#f4efe6');
      } }
    // stepped deco crown on the front
    const [fx, fz] = this._frontPoint(r, l.front, 0);
    const along = f.along;
    const cw = Math.min(w * 0.4, 7);
    if (along === 'x') {
      const zz0 = l.front === 'nz' ? r[1] : r[3] - 1.2, zz1 = zz0 + 1.2;
      this.collider(fx - cw / 2, zz0, fx + cw / 2, zz1, H + 2.4, { y0: H });
      this.pbox(fx - cw / 2, H, zz0, fx + cw / 2, H + 2.4, zz1, tint); this.pbox(fx - cw / 4, H + 2.4, zz0, fx + cw / 4, H + 3.6, zz1, tint);
      this.pbox(fx - cw / 2 - 0.05, H + 1.0, zz0 - 0.05, fx + cw / 2 + 0.05, H + 1.25, zz1 + 0.05, accent);
    } else {
      const xx0 = l.front === 'nx' ? r[0] : r[2] - 1.2, xx1 = xx0 + 1.2;
      this.collider(xx0, fz - cw / 2, xx1, fz + cw / 2, H + 2.4, { y0: H });
      this.pbox(xx0, H, fz - cw / 2, xx1, H + 2.4, fz + cw / 2, tint); this.pbox(xx0, H + 2.4, fz - cw / 4, xx1, H + 3.6, fz + cw / 4, tint);
      this.pbox(xx0 - 0.05, H + 1.0, fz - cw / 2 - 0.05, xx1 + 0.05, H + 1.25, fz + cw / 2 + 0.05, accent);
    }
    // awning + neon sign
    const [ax, az] = this._frontPoint(r, l.front, 0.02);
    const fw = this._faceWidth(r, l.front);
    if (rng() < 0.8) this.awning(ax, 3.5, az, f.rot, Math.min(fw - 1, 9), 1.5, (rng() * 8) | 0);
    const shops = this._shopFront(r, l.front, shopFace, rng);
    const neonNames = Object.keys(this.signRects).filter((k) => k.startsWith('n_'));
    const nn = opts.neon || this._shopNeon(shops, fw) || neonNames[(rng() * neonNames.length) | 0];
    const [sx, sz] = this._frontPoint(r, l.front, 0.08);
    this.sign(nn, sx, 5.6, sz, f.rot, Math.min(fw - 1.5, 5.4), Math.min(fw - 1.5, 5.4) * 96 / 320);
    if (floors >= 3 && rng() < 0.35) {
      const blades = ['b_hotel', 'b_bar', 'b_club', 'b_cine'];
      const off = fw / 2 - 0.6;
      const rx = Math.cos(f.rot), rz = -Math.sin(f.rot);
      const [bx, bz] = this._frontPoint(r, l.front, 0.8);
      this.sign(blades[(rng() * 4) | 0], bx + rx * off, 8.5, bz + rz * off, f.rot + Math.PI / 2, 1.4, 5.2, '#ffffff', true);
    }
    const hut = this._hutAt(r, l.front);
    this._roofClutter(r[0] + 0.5, r[1] + 0.5, r[2] - 0.5, r[3] - 0.5, H, rng, 2, false, hut.keep);
    const bld = this._site('flat', r, H, l.front, { want: [{ st: 'portal', shops, face: shopFace, tint, accent, floors, hut }] });
    return { rect: r, H, bld };
  }

  // apartment / mixed mid-rise
  _aptBuilding(l, rng, opts = {}) {
    const f = this._lotFrame(l);
    const bay = 3.2;
    const w = Math.max(9.6, Math.floor((f.w - 0.8) / bay) * bay), d = Math.max(9.6, Math.min(f.d - 1.5, 16));
    const r = this._placeInLot(l, w, d, 0);
    const floors = opts.floors || (3 + ((rng() * 5) | 0));
    const shop = opts.shop ?? rng() < 0.5;
    const base = shop ? 4.5 : 0;
    const H = base + (floors - (shop ? 1 : 0)) * 3.2;
    const pal = opts.pal || PAL.apt, tint = pal[(rng() * pal.length) | 0];
    const shopFace = shop ? this.prism(r[0], r[1], r[2], r[3], 0, 4.5, FS.shop, '#ffffff', { roof: false, uo: ((rng() * 4) | 0) * 0.25 }) : null;
    const st = rng() < 0.15 && !opts.pal ? FS.office : FS.apt;
    const uo = ((rng() * 4) | 0) * 0.25, vo = ((rng() * 4) | 0) * 0.25; this.prism(r[0], r[1], r[2], r[3], base, H, st, tint, { uo, vo });
    if (st === FS.apt) {
      const cu = shopHash(Math.round(r[0] * 5) & 65535, Math.round(r[1] * 5) & 65535), rail = ['#3d4a4f', '#6b4a2f', '#e8e2d6', '#4f7d78', '#a8584a'][cu % 5], fs = opts.pal ? [] : LOWQ ? [l.front] : l.front === 'nz' || l.front === 'pz' ? ['nz', 'pz'] : ['nx', 'px'];
      for (const f of fs) {
        const P = this._facePoint(r, f), W0 = this._faceWidth(r, f), u0 = uo + { pz: 0, nz: 0.5, px: 0.25, nx: 0.75 }[f];
        for (let y = base || 3.2; y < H - 1; y += 3.2) for (let t = bay / 2, k = 0; t < W0; t += bay, k++) {
          const bx = Math.floor((u0 + (t / 12.8)) * 4 + 1e-3) & 3, fy = 3 - (Math.floor((vo + (y - base + 1.6) / 12.8) * 4) & 3);
          if ((fy + bx) % 2 || (f === l.front && y < 7.2 && Math.abs(t - W0 / 2) < 4)) continue; // painted there; neon and portal stay clear
          this._balcony(P, t, y + 0.6, 2.75, 1.0, rail, tint);
        }
      }
    }
    this.collider(r[0], r[1], r[2], r[3], H); this._railCol(r[0], r[1], r[2], r[3], H, 0.9, 0.25);
    this._parapet(r[0], r[1], r[2], r[3], H, tint, 0.9, 0.25); let shops = null;
    if (shop) {
      this.pbox(r[0] - 0.1, 4.4, r[1] - 0.1, r[2] + 0.1, 4.6, r[3] + 0.1, opts.trim || '#7a6a5a');
      const [ax, az] = this._frontPoint(r, l.front, 0.02);
      if (rng() < 0.6) this.awning(ax, 3.5, az, f.rot, Math.min(this._faceWidth(r, l.front) - 1, 8), 1.4, (rng() * 8) | 0);
      shops = this._shopFront(r, l.front, shopFace, rng);
      if (rng() < 0.5) {
        const neonNames = Object.keys(this.signRects).filter((k) => k.startsWith('n_'));
        const [sx, sz] = this._frontPoint(r, l.front, 0.08);
        this.sign(this._shopNeon(shops, this._faceWidth(r, l.front)) || neonNames[(rng() * neonNames.length) | 0], sx, 5.4, sz, f.rot, 4.4, 4.4 * 96 / 320);
      }
    }
    const hut = this._hutAt(r, l.front);
    this._roofClutter(r[0] + 0.4, r[1] + 0.4, r[2] - 0.4, r[3] - 0.4, H, rng, 3, true, hut.keep);
    const bld = this._site('flat', r, H, l.front, { want: [{ st: 'portal', shops, face: shopFace, tint, accent: opts.trim || '#7a6a5a', floors, hut }] });
    return { rect: r, H, base, floors, tint, bld };
  }

  // street life in front of the shops of one facade (the lot's front face): café tables, fruit / flower stands and chalk
  // A-frame boards, chosen from the same per-shop data the facade shader uses (shopInfo). Props of day shops are
  // day-only (folded away 21:00-8:00 as their fronts close); bars / late venues keep theirs out. Returns the shops.
  _shopFront(r, front, face, rng) {
    if (!face) return null;
    const fi = { pz: 0, nz: 1, px: 2, nx: 3 }[front], seed = face.seeds[fi], tw = face.tw;
    const L = this._faceWidth(r, front), u0 = face.uo + [0, 0.5, 0.25, 0.75][fi], rot = FACING[front];
    // t = distance along the face in the direction u grows (left -> right seen from the street)
    const P = (t, off) => {
      switch (front) {
        case 'pz': return [r[0] + t, r[3] + off];
        case 'nz': return [r[2] - t, r[1] - off];
        case 'px': return [r[2] + off, r[3] - t];
        default: return [r[0] - off, r[1] + t];
      }
    };
    const shops = [];
    for (let k = Math.floor(u0 * 4 + 1e-4); k < 4096; k++) {
      const ta = (k / 4 - u0) * tw; if (ta >= L - 0.05) break;
      const a = Math.max(0, ta), b = Math.min(L, ta + tw / 4);
      shops.push({ k, a, b, ...shopInfo(seed, k) });
    }
    const st = this.shopStats || (this.shopStats = { faces: 0, shops: 0, empty: 0, night: 0, day: 0, tables: 0, stands: 0, boards: 0, list: [] });
    st.faces++;
    const TABLE_TINT = { 2: [0.55, 0.85, 0.9], 10: [1, 0.72, 0.85], 24: [0.62, 0.45, 0.32], 26: [0.75, 0.5, 0.95], 27: [1, 0.55, 0.45], 30: [0.6, 1, 0.8] };
    for (const s of shops) {
      if (s.b - s.a >= 3.9) { st.shops++; st[s.cat] = (st[s.cat] || 0) + 1; }
      if (s.b - s.a < 3.9 || s.cat === 'empty' || s.cat === 'force') continue;
      const def = SHOP_CELLS[s.cell]; if (!def) continue;
      const day = s.cat === 'day';
      const tProp = s.a + (def.door === 'l' ? 2.6 : 1.4), tBoard = s.a + (def.door === 'l' ? 1.45 : 2.55);
      if (TABLE_TINT[s.cell] && rng() < 0.85) {
        const [x, z] = P(tProp, 0.85);
        day ? this.tpl(this.T.cafeSetDay, x, CURB_H, z, rot, 1, M_PROP, TABLE_TINT[s.cell]) : this.brkTpl('table', this.T.cafeSet, x, CURB_H, z, rot, 1, M_PROP, TABLE_TINT[s.cell]);
        s.prop = true; st.tables++; if (st.list.length < 400) st.list.push({ x, z, rot, cell: s.cell, what: 'mesas' });
      } else if (s.cell === 0 || s.cell === 8) {
        const [x, z] = P(tProp, 0.55); this.tpl(s.cell === 0 ? this.T.fruitStand : this.T.flowerStand, x, CURB_H, z, rot);
        s.prop = true; st.stands++; if (st.list.length < 400) st.list.push({ x, z, rot, cell: s.cell, what: 'puesto' });
      }
      const af = SHOP_AFRAME[s.cell];
      if (af && rng() < 0.75) { const [x, z] = P(tBoard, 0.6); this._aframe(af, x, z, rot, day); st.boards++; }
    }
    return shops;
  }
  // upper-floor neon matching the shop in the middle of the facade (if it has one)
  _shopNeon(shops, L) {
    if (!shops) return null;
    const s = shops.find((q) => q.a <= L / 2 && q.b > L / 2);
    return s && s.cat !== 'empty' && SHOP_NEON[s.cell] && this.signRects[SHOP_NEON[s.cell]] ? SHOP_NEON[s.cell] : null;
  }
  // chalk A-frame board (two leaning boards) on the sidewalk, facing rot; day-only boards use u + 10 (sign shader)
  _aframe(name, x, z, rot, dayOnly) {
    const r = this.signRects[name]; if (!r) return;
    const B = this.B(M_SIGN, x, z); B.color('#ffffff');
    const du = dayOnly ? 10 : 0, nx = Math.sin(rot), nz = Math.cos(rot), rx = nz, rz = -nx, hw = 0.3, sp = 0.24, y0 = CURB_H, y1 = CURB_H + 0.95;
    B.quad(x - rx * hw + nx * sp, y0, z - rz * hw + nz * sp, x + rx * hw + nx * sp, y0, z + rz * hw + nz * sp, x + rx * hw, y1, z + rz * hw, x - rx * hw, y1, z - rz * hw, r[0] + du, r[1], r[2] + du, r[3]);
    B.quad(x + rx * hw - nx * sp, y0, z + rz * hw - nz * sp, x - rx * hw - nx * sp, y0, z - rz * hw - nz * sp, x - rx * hw, y1, z - rz * hw, x + rx * hw, y1, z + rz * hw, r[0] + du, r[1], r[2] + du, r[3]);
  }
  // festoon string lights zig-zagging across some narrow streets (deco / La Ribera), hung between facing facades;
  // warm or multicolour bulbs on the sign material (they glow at night with its emissive intensity)
  _genStringLights(rng) {
    const cols = this.colliders.filter((c) => c.h >= 8 && !c.brk);
    const solid = (x, z) => cols.some((c) => x > c.minX && x < c.maxX && z > c.minZ && z < c.maxZ);
    const lampR = this.signRects.lamp, darkR = this.signRects.dark;
    if (!lampR || !darkR) return;
    const lu = (lampR[0] + lampR[2]) / 2, lv = (lampR[1] + lampR[3]) / 2, du = (darkR[0] + darkR[2]) / 2, dv = (darkR[1] + darkR[3]) / 2;
    let strands = 0;
    for (const e of this.edges) {
      if (e.width !== 12) continue;
      const mx = (e.a.x + e.b.x) / 2, mz = (e.a.z + e.b.z) / 2, d = this._districtOf(mx, mz);
      if (rng() >= (d === 'deco' ? 0.6 : d === 'mixed' ? 0.3 : d === 'downtown' ? 0.12 : d === 'salinas' ? 0.3 : 0)) continue;
      const alongZ = e.axis === 'z';
      const s0 = (alongZ ? Math.min(e.a.z, e.b.z) : Math.min(e.a.x, e.b.x)) + 14, s1 = (alongZ ? Math.max(e.a.z, e.b.z) : Math.max(e.a.x, e.b.x)) - 14;
      const pal = rng() < 0.55 ? ['#ffd9a0', '#ffc878'] : ['#ff3d8b', '#2de2e6', '#ffd23f', '#57ff8a', '#ffb347'];
      const pt = (s, o) => (alongZ ? [e.line + o, s] : [s, e.line + o]);
      const STEP = 6, Y = 7.0, SAG = 1.1, N = 8;
      for (let s = s0, side = -1; s + STEP <= s1; s += STEP, side = -side) {
        const a = pt(s, side * 9.98), b = pt(s + STEP, -side * 9.98);
        const ai = pt(s, side * 10.3), bi = pt(s + STEP, -side * 10.3);
        if (!solid(ai[0], ai[1]) || !solid(bi[0], bi[1])) continue;
        const B = this.B(M_SIGN, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
        const P = (k) => { const t = k / N; return [a[0] + (b[0] - a[0]) * t, Y - SAG * 4 * t * (1 - t), a[1] + (b[1] - a[1]) * t]; };
        // wire: a thin ribbon facing down (seen from the street)
        B.color('#ffffff');
        for (let k = 0; k < N; k++) {
          const p = P(k), q = P(k + 1), dx = q[0] - p[0], dz = q[2] - p[2], l = Math.hypot(dx, dz) || 1, wx = -dz / l * 0.015, wz = dx / l * 0.015;
          B.quad(p[0] - wx, p[1], p[2] - wz, q[0] - wx, q[1], q[2] - wz, q[0] + wx, q[1], q[2] + wz, p[0] + wx, p[1], p[2] + wz, du, dv, du, dv);
        }
        // bulbs: small octahedra hanging under the wire
        for (let k = 1; k < N; k++) {
          const p = P(k), c = p[1] - 0.1, R = 0.085;
          B.color(pal[(k + strands) % pal.length]);
          const V = [[0, 1, 0], [0, -1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]].map(([x, y, z]) => B.v(p[0] + x * R, c + y * R * 1.3, p[2] + z * R, x, y, z, lu, lv));
          const [T0, B0, X1, X0, Z1, Z0] = V;
          B.tri(T0, Z1, X1); B.tri(T0, X1, Z0); B.tri(T0, Z0, X0); B.tri(T0, X0, Z1);
          B.tri(B0, X1, Z1); B.tri(B0, Z0, X1); B.tri(B0, X0, Z0); B.tri(B0, Z1, X0);
        }
        strands++;
      }
    }
    this.stringLightStrands = strands;
  }

  // suburban house
  _house(l, rng) {
    const f = this._lotFrame(l);
    const w = clamp(Math.floor((f.w - 4) / 3) * 3, 6, 12), d = 9;
    const r = this._placeInLot(l, w, d, 5);
    const floors = rng() < 0.45 ? 2 : 1, H = floors * 3;
    const tint = PAL.house[(rng() * PAL.house.length) | 0];
    this.prism(r[0], r[1], r[2], r[3], 0, H, FS.house, tint, { roof: false, vo: 0.75 - (floors - 1) * 0.25, uo: ((rng() * 4) | 0) * 0.25 });
    const along = f.along;
    this.gable(r[0], r[1], r[2], r[3], H, 2.2, along, PAL.roof[(rng() * PAL.roof.length) | 0], tint);
    this.collider(r[0], r[1], r[2], r[3], H); this._gableCol(r[0], r[1], r[2], r[3], H, 2.2, along);
    // driveway + garage annex
    const side = rng() < 0.5 ? -1 : 1;
    const rx = Math.cos(f.rot), rz = -Math.sin(f.rot), fnx = Math.sin(f.rot), fnz = Math.cos(f.rot);
    const [fx, fz] = this._frontPoint(r, l.front, 0);
    const gx = fx + rx * side * (w / 2 + 1.8), gz = fz + rz * side * (w / 2 + 1.8);
    // driveway from garage to sidewalk
    const ex = gx + fnx * 5.2, ez = gz + fnz * 5.2;
    this.gq(G_CURB, Math.min(gx, ex) - (along === 'x' ? 1.6 : 0) - (along === 'z' ? 0 : 0), Math.min(gz, ez) - (along === 'z' ? 1.6 : 0), Math.max(gx, ex) + (along === 'x' ? 1.6 : 0), Math.max(gz, ez) + (along === 'z' ? 1.6 : 0), 0.03, 4);
    if (rng() < 0.6 && f.w - w > 7) {
      const gr = along === 'x' ? [gx - 1.7, Math.min(gz, gz - fnz * 6), gx + 1.7, Math.max(gz, gz - fnz * 6)] : [Math.min(gx, gx - fnx * 6), gz - 1.7, Math.max(gx, gx - fnx * 6), gz + 1.7];
      this.prism(gr[0], gr[1], gr[2], gr[3], 0, 2.8, FS.concrete, tint, { roof: T_ROOF_CONC });
      this.collider(gr[0], gr[1], gr[2], gr[3], 2.8);
    }
    // mailbox & yard trees & pool
    const [mx, mz] = this._frontPoint(r, l.front, 4.4);
    this.brkTpl('mailbox', this.T.mailbox, mx - rx * side * 2, 0, mz - rz * side * 2, f.rot);
    if (rng() < 0.7) { const [tx, tz] = this._frontPoint(r, l.front, 2.6); if (rng() < 0.5) this.addPalm(tx - rx * side * (w / 2 - 1), tz - rz * side * (w / 2 - 1), rng, 0.8); else this.addTree(tx - rx * side * (w / 2 - 1), tz - rz * side * (w / 2 - 1), rng, 0.8); }
    // the door stands between two window bays; the middle bush makes room for it
    const doorT = Math.round(w / 3) % 2 ? side * 1.5 : 0;
    for (let k = 0; k < 3; k++) { const [bx, bz] = this._frontPoint(r, l.front, 0.8), T = rng() < 0.4 ? this.T.flowerBush : this.T.bush, a = rng() * TAU, o = k === 1 ? -side * 0.5 : (k - 1) * w * 0.3; if (k !== 1 || doorT) this.tpl(T, bx + rx * o, 0, bz + rz * o, a, 0.7, M_FOL); }
    // back yard
    const backDepth = f.d - 5 - d;
    if (backDepth > 6 && rng() < 0.45) {
      const [px, pz] = this._frontPoint(r, l.front, -d - backDepth / 2);
      const pw = along === 'x' ? Math.min(w - 2, 7) : 3.4, pd = along === 'x' ? 3.4 : Math.min(w - 2, 7);
      this.gq(G_CURB, px - pw / 2 - 0.8, pz - pd / 2 - 0.8, px + pw / 2 + 0.8, pz + pd / 2 + 0.8, 0.02, 4);
      this.gq(G_POOL, px - pw / 2, pz - pd / 2, px + pw / 2, pz + pd / 2, 0.04, Math.max(pw, pd));
    } else if (backDepth > 4) { const [px, pz] = this._frontPoint(r, l.front, -d - backDepth / 2); this.addTree(px, pz, rng, 0.9); }
    // low fence on the lot sides (visual)
    const fence = '#f4f1ea';
    if (along === 'x') { this.pbox(l.x0, 0, l.z0 + 0.5, l.x0 + 0.08, 0.9, l.z1 - 0.5, fence); }
    else { this.pbox(l.x0 + 0.5, 0, l.z0, l.x1 - 0.5, 0.9, l.z0 + 0.08, fence); }
    this._site('house', r, H, l.front, { ridge: H + 2.2, want: [{ st: 'house', ts: [doorT], path: 5, tint }] });
    return { rect: r };
  }

  // ------------------------------------------------------------------------- districts
  _genDowntown(b, rng) {
    this.gq(G_PLAZA, b.ix0, b.iz0, b.ix1, b.iz1, 0, 8);
    const dist = Math.hypot(b.cx, b.cz);
    const base = 30 + 175 * Math.exp(-Math.pow(dist / 190, 2));
    const W = b.ix1 - b.ix0, D = b.iz1 - b.iz0, m = 3;
    const q = rng();
    let lots;
    if (q < 0.3) lots = [[b.ix0 + m, b.iz0 + m, b.ix1 - m, b.iz1 - m]];
    else if (q < 0.75) {
      if (W > D) { const xm = b.ix0 + W * (0.4 + rng() * 0.2); lots = [[b.ix0 + m, b.iz0 + m, xm - 2, b.iz1 - m], [xm + 2, b.iz0 + m, b.ix1 - m, b.iz1 - m]]; }
      else { const zm = b.iz0 + D * (0.4 + rng() * 0.2); lots = [[b.ix0 + m, b.iz0 + m, b.ix1 - m, zm - 2], [b.ix0 + m, zm + 2, b.ix1 - m, b.iz1 - m]]; }
    } else {
      const xm = (b.ix0 + b.ix1) / 2, zm = (b.iz0 + b.iz1) / 2;
      lots = [[b.ix0 + m, b.iz0 + m, xm - 2, zm - 2], [xm + 2, b.iz0 + m, b.ix1 - m, zm - 2], [b.ix0 + m, zm + 2, xm - 2, b.iz1 - m], [xm + 2, zm + 2, b.ix1 - m, b.iz1 - m]];
    }
    const roofSigns = ['r_banco', 'r_tortuga', 'r_ola', 'r_coral', 'r_faro'];
    for (const L of lots) {
      const area = (L[2] - L[0]) * (L[3] - L[1]);
      let h = base * (0.55 + rng() * 0.75) * (area < 700 ? 0.7 : 1);
      h = Math.max(24, Math.round(h / 3.6) * 3.6 + 4.5);
      const opts = {};
      if (h > 120 && rng() < 0.45) opts.roofSign = roofSigns[(rng() * roofSigns.length) | 0];
      this._tower(L[0], L[1], L[2], L[3], h, rng, opts);
    }
    // planters & trees in the plaza margins
    for (let k = 0; k < 4; k++) {
      const x = lerp(b.ix0 + 1.5, b.ix1 - 1.5, rng()), z = rng() < 0.5 ? b.iz0 + 1.4 : b.iz1 - 1.4;
      this.brkTpl('bench', this.T.bench, x, 0, z, z < b.cz ? Math.PI : 0);
    }
  }

  _genDeco(b, rng) {
    this.gq(G_PAVER, b.ix0, b.iz0, b.ix1, b.iz1, 0, 4);
    const { lots, court } = this._perimeterLots(b, 17, 8, 15, rng);
    const nearBeach = b.lx1 === BOULEVARD_X;
    const hotels = ['r_marea', 'r_sirena', 'r_palmera'];
    for (const l of lots) {
      if (nearBeach && l.front === 'px' && rng() < 0.7) {
        const floors = 5 + ((rng() * 5) | 0);
        const res = this._decoBuilding(l, rng, { floors, neon: rng() < 0.5 ? 'n_hotel' : 'n_cocteles' });
        const r = res.rect, H = res.H;
        const sw = Math.min(r[3] - r[1] - 1, 14), sh = sw * 110 / 640;
        const hn = (rng() * 3) | 0; res.bld.kind = 'hotel'; Object.assign(res.bld.want[0], { st: 'hotel', name: ['Hotel Marea', 'Hotel Sirena', 'Hotel Palmera'][hn] });
        this.sign(hotels[hn], r[2] - 1.2, H + 1.6 + sh / 2, (r[1] + r[3]) / 2, Math.PI / 2, sw, sh, '#ffffff', true);
        this.pbox(r[2] - 1.4, H, (r[1] + r[3]) / 2 - sw / 2, r[2] - 1.0, H + 1.7, (r[1] + r[3]) / 2 - sw / 2 + 0.4, '#555');
        this.pbox(r[2] - 1.4, H, (r[1] + r[3]) / 2 + sw / 2 - 0.4, r[2] - 1.0, H + 1.7, (r[1] + r[3]) / 2 + sw / 2, '#555');
      } else this._decoBuilding(l, rng);
    }
    if (court) this._court(court, rng, 'deco');
  }

  _court(c, rng, kind) {
    const w = c.x1 - c.x0, d = c.z1 - c.z0;
    if (w < 4 || d < 4) return;
    if (kind === 'parking' || (kind !== 'garden' && rng() < 0.45)) {
      this.gq(G_ASPH, c.x0, c.z0, c.x1, c.z1, 0.01, 8);
      for (let x = c.x0 + 2; x < c.x1 - 2; x += 2.7) this.pbox(x, 0.011, c.z0 + 0.5, x + 0.12, 0.02, c.z0 + 5, '#e8e6df', M_PROP);
    } else {
      this.gq(G_GRASS, c.x0, c.z0, c.x1, c.z1, 0.01, 8);
      const n = Math.floor(w * d / 120);
      for (let k = 0; k < n; k++) {
        const x = lerp(c.x0 + 2, c.x1 - 2, rng()), z = lerp(c.z0 + 2, c.z1 - 2, rng());
        if (kind === 'deco' && rng() < 0.6) this.addPalm(x, z, rng, 0.8); else this.addTree(x, z, rng, 0.8);
      }
      if (w > 10 && d > 10 && rng() < 0.4) { this.gq(G_POOL, (c.x0 + c.x1) / 2 - 4, (c.z0 + c.z1) / 2 - 2.5, (c.x0 + c.x1) / 2 + 4, (c.z0 + c.z1) / 2 + 2.5, 0.03, 8); }
    }
  }

  _genMixed(b, rng) {
    this.gq(G_PAVER, b.ix0, b.iz0, b.ix1, b.iz1, 0, 4);
    const { lots, court } = this._perimeterLots(b, 19, 10, 18, rng);
    for (const l of lots) {
      const mainFront = b.main[l.front];
      if (!mainFront && rng() < 0.08) { this._court(l, rng, 'parking'); continue; }
      this._aptBuilding(l, rng, { shop: mainFront || rng() < 0.3 });
    }
    if (court) this._court(court, rng);
  }

  _genSuburb(b, rng) {
    this.gq(G_GRASS, b.ix0, b.iz0, b.ix1, b.iz1, 0, 8);
    const { lots, court } = this._perimeterLots(b, 24, 13, 18, rng);
    for (const l of lots) this._house(l, rng);
    if (court) {
      this.gq(G_PARK, court.x0, court.z0, court.x1, court.z1, 0.01, 8);
      for (let k = 0; k < 3; k++) this.addTree(lerp(court.x0 + 2, court.x1 - 2, rng()), lerp(court.z0 + 2, court.z1 - 2, rng()), rng);
    }
  }

  _genVillas(b, rng) {
    this.gq(G_GRASS, b.ix0, b.iz0, b.ix1, b.iz1, 0, 8);
    const W = b.ix1 - b.ix0, D = b.iz1 - b.iz0;
    const lots = W > D
      ? [{ x0: b.ix0, x1: b.cx, z0: b.iz0, z1: b.iz1, front: rng() < 0.5 ? 'nz' : 'pz' }, { x0: b.cx, x1: b.ix1, z0: b.iz0, z1: b.iz1, front: rng() < 0.5 ? 'nz' : 'pz' }]
      : [{ x0: b.ix0, x1: b.ix1, z0: b.iz0, z1: b.cz, front: 'nz' }, { x0: b.ix0, x1: b.ix1, z0: b.cz, z1: b.iz1, front: 'pz' }];
    for (const l of lots) this._villa(l, rng);
  }
  _villa(l, rng) {
    const stone = '#d8c7a6', wallT = 0.6, wallH = 2.6, gate = 7;
    const f = this._lotFrame(l);
    // perimeter wall with a gate on the front side
    const segs = [];
    const { x0, x1, z0, z1 } = l;
    const cxl = (x0 + x1) / 2, czl = (z0 + z1) / 2;
    const addSeg = (a, b2, c, d) => { segs.push([a, b2, c, d]); };
    if (l.front === 'nz') { addSeg(x0, z0, cxl - gate / 2, z0 + wallT); addSeg(cxl + gate / 2, z0, x1, z0 + wallT); } else addSeg(x0, z0, x1, z0 + wallT);
    if (l.front === 'pz') { addSeg(x0, z1 - wallT, cxl - gate / 2, z1); addSeg(cxl + gate / 2, z1 - wallT, x1, z1); } else addSeg(x0, z1 - wallT, x1, z1);
    if (l.front === 'nx') { addSeg(x0, z0, x0 + wallT, czl - gate / 2); addSeg(x0, czl + gate / 2, x0 + wallT, z1); } else addSeg(x0, z0, x0 + wallT, z1);
    if (l.front === 'px') { addSeg(x1 - wallT, z0, x1, czl - gate / 2); addSeg(x1 - wallT, czl + gate / 2, x1, z1); } else addSeg(x1 - wallT, z0, x1, z1);
    for (const s of segs) {
      this.pbox(s[0], 0, s[1], s[2], wallH, s[3], stone); this.pbox(s[0] - 0.1, wallH, s[1] - 0.1, s[2] + 0.1, wallH + 0.2, s[3] + 0.1, '#efe6d2');
      this.collider(s[0], s[1], s[2], s[3], wallH);
    }
    // hedge tops
    // terrace platform at the back half
    const back = this._placeInLot(l, f.w - 3, f.d * 0.55, f.d * 0.45 - 1.5);
    this.pbox(back[0], 0, back[1], back[2], 1.4, back[3], stone);
    this.pbox(back[0] - 0.1, 1.4, back[1] - 0.1, back[2] + 0.1, 1.55, back[3] + 0.1, '#efe6d2');
    this.gq(G_GRASS, back[0], back[1], back[2], back[3], 1.56, 8);
    this.collider(back[0], back[1], back[2], back[3], 1.4);
    // villa on the terrace: stacked white volumes
    const vw = Math.min(f.w - 10, 22), vd = Math.min(f.d * 0.55 - 5, 12);
    const vr = this._placeInLot(l, vw, vd, f.d - vd - 3);
    this.prism(vr[0], vr[1], vr[2], vr[3], 1.4, 1.4 + 3.5, FS.villa, '#ffffff', { roof: T_ROOF_CONC, uo: ((rng() * 4) | 0) * 0.25 });
    const shift = (rng() - 0.5) * 6;
    const rx = Math.cos(f.rot), rz = -Math.sin(f.rot);
    const ur = [vr[0] + 2 + rx * shift, vr[1] + 1 + rz * shift, vr[2] - 2 + rx * shift, vr[3] - 1 + rz * shift];
    const [fnx, fnz] = [Math.sin(f.rot), Math.cos(f.rot)];
    ur[0] += Math.min(0, fnx * 2.5); ur[2] += Math.max(0, fnx * 2.5); ur[1] += Math.min(0, fnz * 2.5); ur[3] += Math.max(0, fnz * 2.5);
    this.prism(ur[0], ur[1], ur[2], ur[3], 4.9, 8.4, FS.villa, '#fbf8f2', { roof: T_ROOF_CONC, vo: 0.25 });
    this._parapet(ur[0], ur[1], ur[2], ur[3], 8.4, '#ffffff', 0.5, 0.2);
    this.pbox(vr[0], 4.85, vr[1], vr[2], 5.0, vr[3], '#ffffff');
    this.collider(Math.min(vr[0], ur[0]), Math.min(vr[1], ur[1]), Math.max(vr[2], ur[2]), Math.max(vr[3], ur[3]), 4.9, { walk: false }); // hull (same footprint as ever)
    this.collider(vr[0], vr[1], vr[2], vr[3], 5); this.collider(ur[0], ur[1], ur[2], ur[3], 8.4); this._railCol(ur[0], ur[1], ur[2], ur[3], 8.4, 0.5, 0.2);
    const palms = [];
    // pool & palms in the front garden
    const [px, pz] = this._frontPoint(this._placeInLot(l, 10, 4, 0), l.front, -(f.d * 0.25));
    const pw = f.along === 'x' ? 10 : 4.5, pd = f.along === 'x' ? 4.5 : 10;
    this.gq(G_PLAZA, px - pw / 2 - 1.2, pz - pd / 2 - 1.2, px + pw / 2 + 1.2, pz + pd / 2 + 1.2, 0.02, 8);
    this.gq(G_POOL, px - pw / 2, pz - pd / 2, px + pw / 2, pz + pd / 2, 0.05, 10);
    for (let k = 0; k < 4; k++) {
      const t = rng();
      const x = lerp(x0 + 3, x1 - 3, t), z = lerp(z0 + 3, z1 - 3, rng());
      if (Math.abs(x - px) < pw / 2 + 2 && Math.abs(z - pz) < pd / 2 + 2) continue;
      if (x > back[0] - 1 && x < back[2] + 1 && z > back[1] - 1 && z < back[3] + 1) continue;
      this.addPalm(x, z, rng, 1.1); palms.push([x, z]);
    }
    this._villaEntrance(l, f, back, palms, [vr[0], vr[1], vr[2], vr[3]]);
    // hedges inside walls
    for (const s of segs) {
      const hx0 = s[0], hx1 = s[2], hz0 = s[1], hz1 = s[3];
      const B = this.B(M_FOL, (hx0 + hx1) / 2, (hz0 + hz1) / 2); B.color('#3f7a33'); B.s = 0;
      const isX = hx1 - hx0 > hz1 - hz0;
      if (isX) B.box(hx0, wallH + 0.2, hz0 + 0.05, hx1, wallH + 0.9, hz1 - 0.05); else B.box(hx0 + 0.05, wallH + 0.2, hz0, hx1 - 0.05, wallH + 0.9, hz1);
    }
  }

  _genIndustrial(b, rng) {
    this.gq(G_PORT, b.ix0, b.iz0, b.ix1, b.iz1, 0, 16);
    const W = b.ix1 - b.ix0, D = b.iz1 - b.iz0;
    const n = W > 50 ? 2 : 1, gaps = [];
    for (let k = 0; k < n; k++) {
      const x0 = b.ix0 + 3 + k * (W / n), x1 = x0 + W / n - 6;
      const d = D * (0.5 + rng() * 0.2), z0 = rng() < 0.5 ? b.iz0 + 3 : b.iz1 - 3 - d, z1 = z0 + d;
      const h = 8 + rng() * 6;
      const st = rng() < 0.6 ? FS.brick : FS.container;
      const tint = st === FS.brick ? '#ffffff' : ['#9fb3c8', '#c8c2b0', '#a9b8a0'][(rng() * 3) | 0];
      this.prism(x0, z0, x1, z1, 0, h, st, tint, { th: st === FS.brick ? h : 12, tw: st === FS.brick ? 16 : 8, roof: T_ROOF_CONC });
      this.gable(x0, z0, x1, z1, h, 1.6, (x1 - x0) > (z1 - z0) ? 'x' : 'z', '#8f979e', tint, st, 0.3);
      const along = (x1 - x0) > (z1 - z0) ? 'x' : 'z', r = [x0, z0, x1, z1], front = z0 < b.iz0 + 4 ? 'nz' : 'pz';
      this.collider(x0, z0, x1, z1, h); this._gableCol(x0, z0, x1, z1, h, 1.6, along, 0.3);
      const ts = this._brickDoors(r, front, st === FS.brick), [dx, dz] = this._frontPoint(r, front, 0.06), rot = FACING[front];
      if (st !== FS.brick) this.sign('rolldoor2', dx + Math.cos(rot) * (ts[0] - 4.4), 2.05, dz, rot, 4.4, 4.1, tint);
      this._site('warehouse', r, h, front, { ridge: h + 1.6, want: [{ st: 'steel', ts }] });
      if (front === 'nz') gaps.push(dx + Math.cos(rot) * ts[0]);
    }
    const q = rng();
    if (q < 0.5) {
      const tx = rng() < 0.5 ? b.ix0 + 9 : b.ix1 - 9, tz = b.cz;
      this.tpl(this.T.tank, tx, 0, tz, 0, 0.9); this.collider(tx - 5.4, tz - 5.4, tx + 5.4, tz + 5.4, 9);
    } else if (q < 0.8) {
      const tx = b.cx + (rng() - 0.5) * 20, tz = b.cz + (rng() - 0.5) * 10;
      this.tpl(this.T.chimney, tx, 0, tz); this.collider(tx - 1.6, tz - 1.6, tx + 1.6, tz + 1.6, 26);
    }
    // chain-link fence along the block (visual)
    { let a = b.ix0; for (const g of [...gaps.sort((p, q) => p - q), b.ix1 + 1.6]) { if (g - 1.6 > a) this.pbox(a, 0, b.iz0, g - 1.6, 2.2, b.iz0 + 0.05, '#8d9399'); a = g + 1.6; } } // open in front of the doors
  }

  _containerStack(x, z, rot, levels, rng) {
    const L = 12.2, Wc = 2.44, Hc = 2.6;
    for (let k = 0; k < levels; k++) {
      const col = PAL.container[(rng() * PAL.container.length) | 0];
      const B = this.B(M_BUILD, x, z); B.color(col); B.t = FS.container.tile;
      const alongX = Math.abs(Math.sin(rot)) > 0.5;
      const hx = alongX ? L / 2 : Wc / 2, hz = alongX ? Wc / 2 : L / 2;
      this.prism(x - hx, z - hz, x + hx, z + hz, k * Hc, (k + 1) * Hc - 0.02, FS.container, col, { roof: FS.container.tile, roofTint: col, tw: 6, th: 2.6 });
    }
  }

  _genPort(b, rng) {
    this.gq(G_PORT, b.ix0, b.iz0, b.ix1, b.iz1, 0, 16);
    // warehouses on the west side
    for (let k = 0; k < 2; k++) {
      const z0 = b.iz0 + 8 + k * 70, z1 = z0 + 52;
      if (z1 > b.iz1 - 6) break;
      this.prism(b.ix0 + 4, z0, b.ix0 + 44, z1, 0, 12, FS.brick, '#ffffff', { th: 12, tw: 16, roof: T_ROOF_CONC });
      this.gable(b.ix0 + 4, z0, b.ix0 + 44, z1, 12, 2, 'z', '#7b848c', '#ffffff', FS.brick, 0.4);
      { const r = [b.ix0 + 4, z0, b.ix0 + 44, z1]; this.collider(...r, 12); this._gableCol(...r, 12, 2, 'z'); this._site('warehouse', r, 12, 'nx', { ridge: 14, name: `Almacén ${k + 1} del puerto`, want: [{ st: 'steel', ts: this._brickDoors(r, 'nx', true) }] }); }
    }
    this.sign('s_puerto', b.ix0 + 24, 15.5, b.iz1 - 2.5, 0, 16, 3.2, '#ffffff', true);
    this.pbox(b.ix0 + 15.5, 0, b.iz1 - 2.7, b.ix0 + 16, 14, b.iz1 - 2.3, '#555'); this.pbox(b.ix0 + 32, 0, b.iz1 - 2.7, b.ix0 + 32.5, 14, b.iz1 - 2.3, '#555');
    // container yard rows (leave a clear stunt lane along z = -470)
    const yardX0 = b.ix0 + 56, yardX1 = b.ix1 - 8;
    for (let z = b.iz0 + 8; z < b.iz1 - 10; z += 9) {
      if (Math.abs(z - -470) < 10) continue;
      for (let x = yardX0; x < yardX1 - 12; x += 14) {
        if (rng() < 0.15) continue;
        const lv = 1 + ((rng() * 4) | 0);
        for (let j = 0; j < 2; j++) { const n = Math.max(1, lv - ((rng() * 2) | 0)); this._containerStack(x + 6.1, z + j * 2.6, Math.PI / 2, n, rng); this.collider(x, z - 1.3 + j * 2.6, x + 12.2, z + 1.3 + j * 2.6, n * 2.6 - 0.02); }
      }
    }
    this.addRamp(yardX0 + 30, -470, Math.PI / 2, 14, 3);
    this.sign('s_stunt', yardX0 + 18, 2.4, -476, Math.PI / 2, 4, 1.15, '#ffffff', true);
    // light towers
    for (let x = yardX0; x < yardX1; x += 70) for (const z of [b.iz0 + 4, b.iz1 - 4]) this.addLamp(x, z, z < b.cz ? 0 : Math.PI, 'tower');
    this.places.port = { x: (b.ix0 + b.ix1) / 2, z: b.z1 - 2.2, name: 'Puerto de Carga', heading: 0 };
  }

  _genPark(b, rng) {
    const x0 = b.ix0, x1 = b.ix1, z0 = b.iz0, z1 = b.iz1, cx = b.cx, cz = b.cz;
    this.gq(G_PARK, x0, z0, x1, z1, 0, 8);
    const pw = 4;
    // pond
    this.pond = { x: cx - 18, z: cz + 14, rx: 26, rz: 18 };
    const P = this.pond;
    // paths (avoid the pond): cross + ring
    this.gq(G_PATH, x0, cz - 40 - pw / 2, x1, cz - 40 + pw / 2, 0.03, 4);
    this.gq(G_PATH, cx + 30 - pw / 2, z0, cx + 30 + pw / 2, z1, 0.03, 4);
    this.gq(G_PATH, x0 + 6, z0 + 6, x0 + 6 + pw, z1 - 6, 0.03, 4);
    this.gq(G_PATH, x1 - 6 - pw, z0 + 6, x1 - 6, z1 - 6, 0.03, 4);
    this.gq(G_PATH, x0 + 6, z1 - 6 - pw, x1 - 6, z1 - 6, 0.03, 4);
    this.gq(G_PATH, x0 + 6, z0 + 6, x1 - 6, z0 + 6 + pw, 0.03, 4);
    // rocks around the pond
    for (let k = 0; k < 26; k++) { const a = k / 26 * TAU; this.tpl(this.T.rocks[k % 3], P.x + Math.cos(a) * (P.rx + 0.6), -0.2, P.z + Math.sin(a) * (P.rz + 0.6), a, 0.6 + rng() * 0.4); }
    // gazebo, statue, court, fountain
    this.tpl(this.T.gazebo, cx + 48, 0, cz - 2); this.collider(cx + 43.5, cz - 6.5, cx + 52.5, cz + 2.5, 1);
    this.tpl(this.T.statue, cx + 30, 0, cz - 40); this.collider(cx + 28.9, cz - 41.1, cx + 31.1, cz - 38.9, 5);
    this.gq(G_COURT, cx - 55, cz - 70, cx - 39, cz - 54, 0.03, 16);
    this.pbox(cx - 47.1, 0, cz - 69.5, cx - 46.9, 3.4, cz - 69.3, '#ddd'); this.pbox(cx - 47.1, 0, cz - 54.7, cx - 46.9, 3.4, cz - 54.5, '#ddd');
    // trees
    for (let k = 0; k < 70; k++) {
      const x = lerp(x0 + 3, x1 - 3, rng()), z = lerp(z0 + 3, z1 - 3, rng());
      if (((x - P.x) / (P.rx + 5)) ** 2 + ((z - P.z) / (P.rz + 5)) ** 2 < 1) continue;
      if (Math.abs(z - (cz - 40)) < 4 || Math.abs(x - (cx + 30)) < 4) continue;
      if (Math.abs(x - (cx + 48)) < 9 && Math.abs(z - (cz - 2)) < 9) continue;
      if (x > cx - 58 && x < cx - 36 && z > cz - 73 && z < cz - 51) continue;
      if (rng() < 0.3) this.addPalm(x, z, rng); else this.addTree(x, z, rng, 1.2);
      this.collider(x - 0.4, z - 0.4, x + 0.4, z + 0.4, 4);
    }
    // benches & lamps along paths
    for (let x = x0 + 14; x < x1 - 10; x += 18) { this.brkTpl('bench', this.T.bench, x, 0, cz - 40 - 3, 0); this.addLamp(x + 8, cz - 40 + 2.8, 0, 'park'); }
    for (let z = z0 + 14; z < z1 - 10; z += 20) { this.brkTpl('bench', this.T.bench, cx + 30 + 3, 0, z, -Math.PI / 2); this.addLamp(cx + 30 - 2.8, z + 9, 0, 'park'); }
    this.places.park = { x: cx + 30, z: b.z0 + 2.2, name: 'Parque de la Laguna' };
  }

  _genEdge(b, rng) {
    const zn = b.zone;
    if (zn === 'edgeW2') this.gq(G_SALTLAND, b.ix0, b.iz0, b.ix1, b.iz1, 0, 16); else this.gq(G_GRASS, b.ix0, b.iz0, b.ix1, b.iz1, 0, 8);
    // boundary wall
    const treesAlong = (ax, az, bx, bz, step) => {
      const L = Math.hypot(bx - ax, bz - az);
      for (let t = 4; t < L - 4; t += step + rng() * 3) {
        const x = ax + (bx - ax) * t / L, z = az + (bz - az) * t / L;
        if (rng() < 0.45) this.addPalm(x, z, rng, 1.1); else this.addTree(x, z, rng, 1.3);
      }
    };
    const billboards = ['bb_faro', 'bb_pollo', 'bb_banco', 'bb_mango', 'bb_flamenco', 'bb_radio', 'bb_tortuga', 'bb_cine'];
    let bi = (rng() * 8) | 0;
    const billboard = (x, z, rot, name) => {
      this.sign(name, x, 9, z, rot, 16, 8, '#ffffff', true);
      const rx = Math.cos(rot), rz = -Math.sin(rot);
      for (const s of [-5, 5]) { const px = x + rx * s, pz = z + rz * s; this.pbox(px - 0.25, 0, pz - 0.25, px + 0.25, 5, pz + 0.25, '#6a6f75'); this.collider(px - 0.3, pz - 0.3, px + 0.3, pz + 0.3, 5); }
      this.prbox(x, 4.9, z, 8.3, 0.25, 0.6, rot, '#4a4f55');
      for (const s of [-5, 0, 5]) { const [lx, lz] = this._loc(x, z, rot, s, 1.2); this.sbox(lx - 0.3, 13.2, lz - 0.15, lx + 0.3, 13.4, lz + 0.15, 'lamp', '#fff1d6'); }
    };
    if (zn === 'edgeW') {
      treesAlong(-590, b.z0 + 6, -590, b.z1 - 6, 10);
      for (let z = b.z0 + 70; z < b.z1 - 40; z += 190) billboard(-580, z, Math.PI / 2, z > 300 ? 'bb_welcome' : billboards[bi++ % 8]);
    } else if (zn === 'edgeW2') {
      // only a rope fence separates the avenue from the open salt pans
      treesAlong(-590, 604, -590, 640, 10);
      billboard(-581, 652, Math.PI / 2 + 0.25, 'bb_salinas');
      this._ropeFence([[-574, 664], [-574, 700]]);
    } else if (zn === 'edgeS') {
      if (b.x1 - b.x0 > 60) treesAlong(b.x0 + 10, -590, b.x1 - 6, -590, 10);
      for (let x = b.x0 + 120; x < b.x1 - 60; x += 210) billboard(x, -582, 0, billboards[bi++ % 8]);
    }
  }

  // ------------------------------------------------------------------------- special places
  _genSpecial(b, rng) {
    const kind = b.special, f = b.front;
    const rot = FACING[f];
    const fnx = Math.sin(rot), fnz = Math.cos(rot), rx = Math.cos(rot), rz = -Math.sin(rot);
    const lotFront = { x0: b.ix0, x1: b.ix1, z0: b.iz0, z1: b.iz1, front: f };
    const fr = this._lotFrame(lotFront);
    const P = this.places;
    if (kind === 'safehouse' || kind === 'gunshop' || kind === 'cinema') {
      // perimeter lots, the front-centre one becomes the special building
      this.gq(G_PAVER, b.ix0, b.iz0, b.ix1, b.iz1, 0, 4);
      const { lots, court } = this._perimeterLots(b, kind === 'cinema' ? 22 : 18, 10, 16, rng);
      let best = null, bd = 1e9;
      for (const l of lots) { if (l.front !== f) continue; const d = Math.hypot((l.x0 + l.x1) / 2 - b.cx, (l.z0 + l.z1) / 2 - b.cz); if (d < bd) { bd = d; best = l; } }
      for (const l of lots) {
        if (l === best) continue;
        if (kind === 'gunshop') this._aptBuilding(l, rng, { shop: b.main[l.front] }); else this._decoBuilding(l, rng);
      }
      if (court) this._court(court, rng, kind === 'cinema' ? 'parking' : 'garden');
      const l = best;
      if (kind === 'safehouse') {
        const res = this._decoBuilding(l, rng, { floors: 4, tint: '#a7e8d0', neon: 'n_cafe' }); Object.assign(res.bld.want[0], { st: 'safe', id: 'safehouse', kind: 'safehouse', floors: 0, hut: null });
        const [sx, sz] = this._frontPoint(res.rect, f, 0.1);
        this.sign('s_miramar', sx, 10.5, sz, rot, 9, 9 * 120 / 640);
        const sp = this._sidewalkPoint(b, f, ((l.x0 + l.x1) / 2 - b.x0 - 6) / Math.max(1, b.x1 - b.x0 - 12));
        const [px, pz] = this._frontPoint(res.rect, f, 0);
        sp.x = f === 'nx' || f === 'px' ? sp.x : px; sp.z = f === 'nz' || f === 'pz' ? sp.z : pz;
        P.safehouse = { x: sp.x, z: sp.z, name: 'Apartamentos Miramar (piso franco)', heading: sp.heading };
      } else if (kind === 'gunshop') {
        const lf = this._lotFrame(l);
        const w = Math.min(lf.w - 1, 16), d = Math.min(lf.d - 2, 12);
        const r = this._placeInLot(l, w, d, 0);
        this.prism(r[0], r[1], r[2], r[3], 0, 4.5, FS.shop, '#c9b8b0', { roof: false, shopCell: SHOP_CELL_FORCE.guns });
        this.prism(r[0], r[1], r[2], r[3], 4.5, 7.2, FS.brick, '#ffffff', { th: 12, roof: T_ROOF_CONC, vo: 0.6 });
        this.collider(r[0], r[1], r[2], r[3], 7.2); this._site('shop', r, 7.2, f, { want: [{ st: 'gun', id: 'gunShop', ts: [0.8] }] });
        const [sx, sz] = this._frontPoint(r, f, 0.1);
        this.sign('s_armeria', sx, 5.9, sz, rot, Math.min(w - 1, 10), Math.min(w - 1, 10) * 140 / 640);
        // window bars
        for (let k = -3; k <= 3; k++) { const bx = sx + rx * k * 1.6 + fnx * 0.05, bz = sz + rz * k * 1.6 + fnz * 0.05; this.pbox(bx - 0.04, 0.6, bz - 0.04, bx + 0.04, 3.8, bz + 0.04, '#222'); }
        const [px, pz] = this._frontPoint(r, f, 0);
        const sp = this._sidewalkPoint(b, f, 0.5); if (f === 'nz' || f === 'pz') sp.x = px; else sp.z = pz;
        P.gunShop = { x: sp.x, z: sp.z, name: 'Armería Tornillo', heading: sp.heading };
      } else {
        const lf = this._lotFrame(l);
        const w = Math.floor((lf.w - 1) / 3.5) * 3.5, d = Math.min(lf.d - 1, 20);
        const r = this._placeInLot(l, w, d, 0);
        this.prism(r[0], r[1], r[2], r[3], 0, 5, FS.shop, '#ffffff', { roof: false, th: 5, shopCell: SHOP_CELL_FORCE.cinema });
        this.prism(r[0], r[1], r[2], r[3], 5, 16, FS.decoB, '#ffd1dc', { roof: T_ROOF_GRAVEL });
        this.collider(r[0], r[1], r[2], r[3], 16); this._railCol(r[0], r[1], r[2], r[3], 16, 0.8, 0.4); this._site('cinema', r, 16, f, { want: [{ st: 'cine', id: 'cinema', ts: [0], hours: [16, 1] }] });
        this._parapet(r[0], r[1], r[2], r[3], 16, '#e84a5f', 0.8, 0.4);
        const [mx, mz] = this._frontPoint(r, f, 1.6);
        this.prbox(mx, 5.2, mz, Math.min(w, 16) / 2, 0.4, 1.7, rot, '#7a0f1c');
        this.sign('s_cinema', mx + fnx * 1.72, 6.2, mz + fnz * 1.72, rot, Math.min(w - 1, 15), Math.min(w - 1, 15) * 150 / 760);
        const [bx, bz] = this._frontPoint(r, f, 0.9);
        this.sign('b_cine', bx, 11, bz, rot + Math.PI / 2, 2.2, 8.2, '#ffffff', true);
        this.sign('bb_cine', bx + rx * 5, 13, bz + rz * 5, rot, 7, 3.5);
        for (let k = -6; k <= 6; k += 2) this.sbox(mx + rx * k - 0.1 + fnx * 1.7, 5.0, mz + rz * k - 0.1 + fnz * 1.7, mx + rx * k + 0.1 + fnx * 1.7, 5.15, mz + rz * k + 0.1 + fnz * 1.7, 'lamp', '#ffd166');
        P.cinema = { ...this._sidewalkPoint(b, f, 0.5), name: 'Cine Coral' };
      }
      return;
    }
    if (kind === 'hospital') {
      this.gq(G_ASPH, b.ix0, b.iz0, b.ix1, b.iz1, 0.0, 8);
      const r = this._placeInLot(lotFront, Math.floor((fr.w - 8) / 3) * 3, 24, 12);
      this.prism(r[0], r[1], r[2], r[3], 0, 4.5, FS.shop, '#e8f1f4', { roof: false, shopCell: SHOP_CELL_FORCE.hospital });
      this.prism(r[0], r[1], r[2], r[3], 4.5, 26.1, FS.office, '#f4f8fa', { roof: T_ROOF_CONC });
      this._parapet(r[0], r[1], r[2], r[3], 26.1, '#ffffff', 1, 0.4);
      this.collider(r[0], r[1], r[2], r[3], 26.1); this._railCol(r[0], r[1], r[2], r[3], 26.1, 1, 0.4);
      { const bx = (r[0] + r[2]) / 2, bz = (r[1] + r[3]) / 2; this.addHelipad({ id: 'hospital', x: bx, y: 26.1, z: bz, r: 7, name: 'Hospital San Rafael', order: 3 });
        this._site('hospital', r, 26.1, f, { want: [{ st: 'auto', id: 'hospital', ts: [0], tint: '#e84a5f', floors: [{ id: 'planta', label: 'Planta 3', kind: 'hospital' }], hut: this._hutAt(r, f) }] }); }
      // wing toward the back
      const wr = this._placeInLot(lotFront, 18, fr.d - 36 - 2, 36 + 1);
      if (wr[2] > wr[0] && wr[3] > wr[1]) { this.prism(wr[0], wr[1], wr[2], wr[3], 0, 15.3, FS.office, '#eef4f6', { roof: T_ROOF_CONC }); this.collider(wr[0], wr[1], wr[2], wr[3], 15.3); }
      const [sx, sz] = this._frontPoint(r, f, 0.12);
      this.sign('s_hospital', sx, 8.2, sz, rot, 16, 16 * 140 / 760);
      for (const fc of ['nz', 'pz', 'nx', 'px']) { const [cx, cz] = this._frontPoint(r, fc, 0.12); this.sign('s_cross', cx, 22, cz, FACING[fc], 4, 4); }
      const tcx = (r[0] + r[2]) / 2, tcz = (r[1] + r[3]) / 2;
      this.flatSign('helipad', tcx, 26.2, tcz, 14, 14);
      // entrance canopy
      const [ex, ez] = this._frontPoint(r, f, 3);
      this.prbox(ex, 3.6, ez, 6, 0.35, 3, rot, '#ffffff');
      this.sbox(ex - 0.1 + fnx * 2.9, 3.5, ez - 0.1 + fnz * 2.9, ex + 0.1 + fnx * 2.9, 3.6, ez + 0.1 + fnz * 2.9, 'lamp', '#ffffff');
      for (const s of [-5.6, 5.6]) { const px = ex + rx * s + fnx * 2.6, pz = ez + rz * s + fnz * 2.6; this.pbox(px - 0.15, 0, pz - 0.15, px + 0.15, 3.6, pz + 0.15, '#ddd'); this.collider(px - 0.2, pz - 0.2, px + 0.2, pz + 0.2, 3.6); }
      const sp = this._sidewalkPoint(b, f, 0.5);
      P.hospital = { x: sp.x, z: sp.z, name: 'Hospital San Rafael', heading: sp.heading };
      for (let k = 0; k < 6; k++) this.addPalm(...clearFront(...this._frontPoint(r, f, 7 + (k % 2) * 3).map((v, i) => v + (i === 0 ? rx : rz) * [-25, -19, -13, 13, 19, 25][k])), rng);
      return;
    }
    if (kind === 'police') {
      this.gq(G_ASPH, b.ix0, b.iz0, b.ix1, b.iz1, 0, 8);
      const r = this._placeInLot(lotFront, 42, 22, 4);
      this.prism(r[0], r[1], r[2], r[3], 0, 4.5, FS.shop, '#cfe0f5', { roof: false, shopCell: SHOP_CELL_FORCE.police });
      this.prism(r[0], r[1], r[2], r[3], 4.5, 15.3, FS.office, '#dfe8f2', { roof: T_ROOF_CONC });
      this.pbox(r[0] - 0.15, 4.3, r[1] - 0.15, r[2] + 0.15, 4.8, r[3] + 0.15, '#0d3b8c');
      this._parapet(r[0], r[1], r[2], r[3], 15.3, '#0d3b8c', 0.9, 0.35);
      this.collider(r[0], r[1], r[2], r[3], 15.3); this._railCol(r[0], r[1], r[2], r[3], 15.3, 0.9, 0.35);
      { const px = (r[0] + r[2]) / 2 + 9, pz = (r[1] + r[3]) / 2; this.flatSign('helipad', px, 15.36, pz, 14, 14); this.addHelipad({ id: 'policia', x: px, y: 15.3, z: pz, r: 7, name: 'Comisaría Central', order: 1 });
        this._site('police', r, 15.3, f, { want: [{ st: 'auto', id: 'police', ts: [0], tint: '#0d3b8c', floors: [{ id: 'planta', label: 'Planta 2', kind: 'police' }], hut: this._hutAt(r, f, px > (r[0] + r[2]) / 2 ? -1 : 1) }] }); }
      const [sx, sz] = this._frontPoint(r, f, 0.12);
      this.sign('s_policia', sx, 7.2, sz, rot, 13, 13 * 140 / 640);
      this.sbox(sx - 0.3 + rx * 8, 3.2, sz - 0.3 + rz * 8, sx + 0.3 + rx * 8, 3.8, sz + 0.3 + rz * 8, 'white', '#3d7bff');
      this.sbox(sx - 0.3 - rx * 8, 3.2, sz - 0.3 - rz * 8, sx + 0.3 - rx * 8, 3.8, sz + 0.3 - rz * 8, 'white', '#3d7bff');
      // flag pole
      const [fx, fz] = this._frontPoint(r, f, 3);
      this.pbox(fx + rx * 14 - 0.08, 0, fz + rz * 14 - 0.08, fx + rx * 14 + 0.08, 10, fz + rz * 14 + 0.08, '#ccc');
      this.prbox(fx + rx * 14 + rx * 1.2, 8.4, fz + rz * 14 + rz * 1.2, 1.1, 1.4, 0.03, rot, '#ff9a3c');
      // parking stripes
      const back = this._placeInLot(lotFront, fr.w - 6, fr.d - 34, 30);
      for (let k = 0; k < 10; k++) { const t = lerp(back[0] + 2, back[2] - 2, k / 9); this.pbox(t - 0.06, 0.01, back[1] + 1, t + 0.06, 0.02, back[1] + 6, '#ffffff'); }
      this.addLamp(...this._frontPoint(back, f, -8).map((v, i) => v + (i === 0 ? rx : rz) * 10), rot);
      const sp = this._sidewalkPoint(b, f, 0.5);
      P.policeStation = { x: sp.x, z: sp.z, name: 'Comisaría Central', heading: sp.heading };
      return;
    }
    if (kind === 'garage' || kind === 'spray') {
      this.gq(G_PORT, b.ix0, b.iz0, b.ix1, b.iz1, 0, 16);
      const r = this._placeInLot(lotFront, 30, 18, 14);
      const H = 7;
      if (kind === 'garage') {
        this.prism(r[0], r[1], r[2], r[3], 0, H, FS.brick, '#ffffff', { th: 12, tw: 16, roof: T_ROOF_CONC });
        this.collider(r[0], r[1], r[2], r[3], H); this._site('workshop', r, H, f, { want: [{ st: 'steel', id: 'garage', ts: this._brickDoors(r, f, true), tint: '#ff8c1a' }] });
        const [sx, sz] = this._frontPoint(r, f, 0.12);
        this.sign('s_taller', sx, H + 1.6, sz, rot, 12, 12 * 140 / 640, '#ffffff', true);
        // tyre stacks & barrels
        for (let k = 0; k < 6; k++) { const [tx, tz] = this._frontPoint(r, f, 2 + rng() * 6); const s = (rng() - 0.5) * 26; const x = tx + rx * s, z = tz + rz * s; for (let j = 0; j < 1 + ((rng() * 4) | 0); j++) { const B = this.B(M_PROP, x, z); this._tyre(B, x + Math.sin(k * 5 + j * 2.4) * 0.03, 0.012 + j * 0.235, z + Math.cos(k * 3 + j * 1.9) * 0.03); } }
        const sp = this._sidewalkPoint(b, f, 0.5);
        P.garage = { x: sp.x, z: sp.z, name: 'Taller Quintana', heading: sp.heading };
      } else {
        // drive-in bay: back + side walls + roof, open front
        const t = 0.5;
        const walls = [];
        if (f === 'pz') walls.push([r[0], r[1], r[2], r[1] + t], [r[0], r[1], r[0] + t, r[3]], [r[2] - t, r[1], r[2], r[3]]);
        else if (f === 'nz') walls.push([r[0], r[3] - t, r[2], r[3]], [r[0], r[1], r[0] + t, r[3]], [r[2] - t, r[1], r[2], r[3]]);
        else if (f === 'px') walls.push([r[0], r[1], r[0] + t, r[3]], [r[0], r[1], r[2], r[1] + t], [r[0], r[3] - t, r[2], r[3]]);
        else walls.push([r[2] - t, r[1], r[2], r[3]], [r[0], r[1], r[2], r[1] + t], [r[0], r[3] - t, r[2], r[3]]);
        for (const w of walls) { this.prism(w[0], w[1], w[2], w[3], 0, H, FS.concrete, '#f0f0f0', { roof: T_ROOF_CONC }); this.collider(w[0], w[1], w[2], w[3], H); }
        this.pbox(r[0], H, r[1], r[2], H + 0.5, r[3], '#e9e9e9'); this.collider(r[0], r[1], r[2], r[3], H + 0.5, { y0: H });
        // stripes inside & neon
        const [sx, sz] = this._frontPoint(r, f, 0.15);
        this.sign('s_pintura', sx, H + 2, sz, rot, 14, 14 * 140 / 640, '#ffffff', true);
        this.pbox(sx - 0.1, H + 0.5, sz - 0.1, sx + 0.1, H + 0.6, sz + 0.1, '#333');
        const cx = (r[0] + r[2]) / 2, cz = (r[1] + r[3]) / 2;
        for (const s of [-4, 0, 4]) { const [lx, lz] = [cx + rx * s, cz + rz * s]; this.sbox(lx - 0.6, H - 0.15, lz - 0.6, lx + 0.6, H - 0.05, lz + 0.6, 'white', '#ffffff'); }
        this.gq(G_ZEBRA, cx - 4, cz - 4, cx + 4, cz + 4, 0.03, 4);
        P.sprayShop = { x: cx, z: cz, name: 'Túnel La Espuma', heading: rot + Math.PI };
      }
      return;
    }
    if (kind === 'workshop') {
      // Taller Tres Tuercas: the old deco block without its south side, where the hall and its forecourt stand between two houses
      const seq = this._shopSeq || 0, { lots, court } = this._perimeterLots(b, 17, 8, 15, rng), w = 26, x0 = b.cx - w / 2, x1 = b.cx + w / 2, z0 = b.iz1 - 17;
      this.gq(G_PAVER, b.ix0, b.iz0, b.ix1, b.iz1, 0, 4);
      for (const l of [...lots.filter((q) => q.front !== f), { x0: b.ix0, x1: x0 - 1.4, z0, z1: b.iz1, front: f }, { x0: x1 + 1.4, x1: b.ix1, z0, z1: b.iz1, front: f }]) this._decoBuilding(l, rng);
      if (court) this._court(court, rng, 'deco');
      this._shopSeq = seq + WORKSHOP_SEQ; // the shops of the blocks that follow keep the numbers, and so the doors, they always had
      this.gq(G_ASPH, x0, z0, x1, b.iz1, 0.012, 8);
      this._workshop([x0, z0, x1, b.iz1 - 2.6], f, 'taller2', { name: 'Taller Tres Tuercas', sign: 's_tuercas', tint: '#f3e3cf', trim: '#e4572e', base: '#2a5d68', rng });
      return;
    }
    if (kind === 'gas') {
      this.gq(G_ASPH, b.ix0, b.iz0, b.ix1, b.iz1, 0.0, 8);
      const cr = this._placeInLot(lotFront, 26, 16, 6);
      const cx = (cr[0] + cr[2]) / 2, cz = (cr[1] + cr[3]) / 2;
      // canopy: cream fascia with a red and an amber line, light panels underneath
      this.pbox(cr[0], 5.2, cr[1], cr[2], 6.2, cr[3], '#f4ead6'); this.collider(cr[0], cr[1], cr[2], cr[3], 6.2, { y0: 5.2 });
      this.pbox(cr[0] - 0.06, 5.2, cr[1] - 0.06, cr[2] + 0.06, 5.48, cr[3] + 0.06, '#e4452f'); this.pbox(cr[0] - 0.05, 5.48, cr[1] - 0.05, cr[2] + 0.05, 5.58, cr[3] + 0.05, '#e9a13a');
      const L = (s, d) => [cx + rx * s + Math.sin(rot) * d, cz + rz * s + Math.cos(rot) * d], slab = (s, d, hs, hd, y0, y1, c, solid) => { const [x, z] = L(s, d), a = Math.abs(rx) > 0.5 ? hs : hd, e = Math.abs(rx) > 0.5 ? hd : hs; this.pbox(x - a, y0, z - e, x + a, y1, z + e, c); if (solid) this.collider(x - a, z - e, x + a, z + e, y1); };
      for (const s of [-9, -3, 3, 9]) for (const d of [-4.6, 0, 4.6]) { const [x, z] = L(s, d), a = Math.abs(rx) > 0.5 ? 1.5 : 0.45, e = Math.abs(rx) > 0.5 ? 0.45 : 1.5; this.sbox(x - a, 5.12, z - e, x + a, 5.21, z + e, 'white', '#fff4dc'); }
      for (const s of [-6, 6]) { const [x, z] = L(s, 0); this.lamps?.push?.({ x, y: 5.1, z, small: true, pool: 12, size: 1.2 }); }
      // columns stand on the island, between the pumps: the lanes on both sides stay clear
      slab(0, 0, 9.6, 0.75, 0, 0.13, '#cdc7b8'); slab(0, 0, 9.7, 0.85, 0, 0.06, '#e9a13a');
      for (const s of [-3, 3]) { slab(s, 0, 0.24, 0.24, 0, 5.2, '#f4ead6', true); slab(s, 0, 0.27, 0.27, 0.13, 1.1, '#e4452f'); slab(s, 0.36, 0.09, 0.09, 0.75, 1.3, '#d6362a'); }
      for (const s of [-9.2, 9.2]) { const [x, z] = L(s, 0); this.tpl(this.T.bollard, x, 0.1, z); this.collider(x - 0.2, z - 0.2, x + 0.2, z + 0.2, 0.9); }
      for (const s of [-6, 0, 6]) { const [px, pz] = L(s, 0); this.tpl(this.T.pump, px, 0, pz, rot); (this.pumps || (this.pumps = [])).push({ x: px, z: pz, rot }); this.collider(px - 0.45, pz - 0.45, px + 0.45, pz + 0.45, 2.1); }
      const [sx, sz] = this._frontPoint(cr, f, 0.08);
      this.sign('s_gas', sx, 5.9, sz, rot, 5.2, 1.3);
      const shop = this._placeInLot(lotFront, 18, 10, fr.d - 12);
      this.prism(shop[0], shop[1], shop[2], shop[3], 0, 4.5, FS.shop, '#ffffff', { roof: T_ROOF_CONC, shopCell: SHOP_CELL_FORCE.minimarket });
      this.collider(shop[0], shop[1], shop[2], shop[3], 4.5); this._site('shop', shop, 4.5, f, { want: [{ st: 'shop', cell: SHOP_CELL_FORCE.minimarket, ts: [0, 4, -4], tint: '#e63946' }] });
      // tall price sign
      const [tx, tz] = this._frontPoint(cr, f, 5);
      const px = tx + rx * 16, pz = tz + rz * 16;
      this.pbox(px - 0.25, 0, pz - 0.25, px + 0.25, 9, pz + 0.25, '#888'); this.collider(px - 0.3, pz - 0.3, px + 0.3, pz + 0.3, 9);
      this.sign('s_gas', px, 9.5, pz, rot, 5, 1.25, '#ffffff', true); this.sign('s_precios', px, 7.1, pz, rot, 3.2, 3.2, '#ffffff', true);
      return;
    }
    if (kind === 'rampLot') {
      this.gq(G_ASPH, b.ix0, b.iz0, b.ix1, b.iz1, 0.0, 8);
      const cx = b.cx, cz = b.cz;
      const h = f === 'nz' || f === 'pz' ? 0 : Math.PI / 2;
      this.addRamp(cx, cz - 10, h, 12, 2.4);
      this.addRamp(cx, cz + 12, h + Math.PI, 10, 1.6);
      const [sx, sz] = this._frontPoint([b.ix0, b.iz0, b.ix1, b.iz1], f, -2);
      this.sign('s_stunt', sx, 2.4, sz, rot, 4.5, 1.3, '#ffffff', true);
      for (let k = 0; k < 14; k++) { const a = k / 14 * TAU; const x = cx + Math.cos(a) * 22, z = cz + Math.sin(a) * 22; this.pbox(x - 0.3, 0, z - 0.3, x + 0.3, 0.9, z + 0.3, k % 2 ? '#f1c40f' : '#e63946'); }
      for (const c of [[b.ix0 + 2, b.iz0 + 2], [b.ix1 - 2, b.iz1 - 2]]) this.addLamp(c[0], c[1], 0, 'tower');
      return;
    }
    if (kind === 'motel') {
      this.gq(G_ASPH, b.ix0, b.iz0, b.ix1, b.iz1, 0, 8);
      // L-shaped two storey motel
      const r1 = [b.ix0 + 4, b.iz1 - 18, b.ix1 - 6, b.iz1 - 4];
      const r2 = [b.ix1 - 18, b.iz0 + 6, b.ix1 - 4, b.iz1 - 18];
      for (const r of [r1, r2]) { this.prism(r[0], r[1], r[2], r[3], 0, 6.4, FS.apt, '#ffb8d2', { roof: T_ROOF_GRAVEL }); this._parapet(r[0], r[1], r[2], r[3], 6.4, '#ff6fae', 0.5, 0.3); this.collider(r[0], r[1], r[2], r[3], 6.4); this._railCol(r[0], r[1], r[2], r[3], 6.4, 0.5); }
      this._site('motel', r1, 6.4, 'nz', { want: [{ st: 'motel', id: 'motel', ts: [1.6, 4.8, -1.6], num: 1 }] }); this._site('motel', r2, 6.4, 'nx', { want: [{ st: 'motel', kind: 'piso', name: 'Motel Flamenco, habitación 9', ts: [1.6, 4.8, -1.6], num: 9 }] });
      this.pbox(r1[0], 3.1, r1[1] - 1.6, r1[2], 3.3, r1[1], '#ffffff');
      this.gq(G_PLAZA, b.ix0 + 6, b.iz0 + 8, b.ix0 + 26, b.iz0 + 24, 0.02, 8);
      this.gq(G_POOL, b.ix0 + 9, b.iz0 + 11, b.ix0 + 23, b.iz0 + 21, 0.05, 14);
      const px = b.ix0 + 4, pz = b.cz + 4;
      this.pbox(px - 0.35, 0, pz - 0.35, px + 0.35, 11, pz + 0.35, '#777'); this.collider(px - 0.4, pz - 0.4, px + 0.4, pz + 0.4, 11);
      this.sign('bb_flamenco', px, 13, pz, -Math.PI / 2, 9, 4.5, '#ffffff', true);
      this.sign('n_open', px - 0.1, 9.8, pz, -Math.PI / 2, 3, 0.9, '#ffffff', true);
      this.sign('r_flamenco', (r1[0] + r1[2]) / 2, 8.2, r1[1] - 0.05, Math.PI, 14, 14 * 110 / 640);
      for (let k = 0; k < 4; k++) this.addPalm(b.ix0 + 6 + k * 6, b.iz0 + 4, rng);
      return;
    }
    if (kind === 'plaza') {
      this.gq(G_PLAZA, b.ix0, b.iz0, b.ix1, b.iz1, 0, 8);
      const cx = b.cx, cz = b.cz;
      this.tpl(this.T.fountain, cx, 0, cz, 0, 1.4); this.collider(cx - 6, cz - 6, cx + 6, cz + 6, 1);
      for (let k = 0; k < 12; k++) { const a = k / 12 * TAU; this.addPalm(cx + Math.cos(a) * 20, cz + Math.sin(a) * 20, rng); this.collider(cx + Math.cos(a) * 20 - 0.4, cz + Math.sin(a) * 20 - 0.4, cx + Math.cos(a) * 20 + 0.4, cz + Math.sin(a) * 20 + 0.4, 4); }
      for (let k = 0; k < 8; k++) { const a = (k + 0.5) / 8 * TAU; this.brkTpl('bench', this.T.bench, cx + Math.cos(a) * 12, 0, cz + Math.sin(a) * 12, Math.atan2(Math.cos(a), Math.sin(a))); }
      this.tpl(this.T.statue, b.ix0 + 6, 0, b.iz1 - 6); this.collider(b.ix0 + 4.9, b.iz1 - 7.1, b.ix0 + 7.1, b.iz1 - 4.9, 5);
      for (const c of [[b.ix0 + 3, b.iz0 + 3], [b.ix1 - 3, b.iz0 + 3], [b.ix0 + 3, b.iz1 - 3], [b.ix1 - 3, b.iz1 - 3]]) this.addLamp(c[0], c[1], 0, 'park');
      // kiosk
      this.prism(b.ix1 - 10, b.iz0 + 6, b.ix1 - 5, b.iz0 + 10, 0, 3, FS.shop, '#ffffff', { roof: T_ROOF_CONC, th: 3, shopCell: SHOP_CELL_FORCE.kiosk });
      this.collider(b.ix1 - 10, b.iz0 + 6, b.ix1 - 5, b.iz0 + 10, 3); this._site('kiosk', [b.ix1 - 10, b.iz0 + 6, b.ix1 - 5, b.iz0 + 10], 3, 'nz', { want: [{ st: 'kiosk', cell: SHOP_CELL_FORCE.kiosk, fronts: ['nx', 'px', 'pz'], ts: [0], tint: '#1d5fa8' }] });
      this.awning(b.ix1 - 7.5, 3, b.iz0 + 5.98, Math.PI, 5, 1.2, 1);
      this.places.downtown = { x: cx, z: b.z1 - 2.2, name: 'Plaza de la Libertad · Centro', heading: 0 };
      return;
    }
    this._genMixed(b, rng);
  }

  // ------------------------------------------------------------------------- coast
  _genCoast(rng) {
    const rngOld = rng;
    const Z0 = QUAY_Z + 20, Z1 = 598, ZE = PROM_Z1 + 15, r2 = makeRng(0x5a11a5); // everything past the old end (z 600) uses its own generator
    // promenade
    const BR = CAYO.bridgeZ, gap = (z, m = 9) => Math.abs(z - BR) < m;
    for (const [za, zb] of [[Z0, BR - 6], [BR + 6, ZE]]) {
      this.gq(G_PROM, PROM_X0 + 0.32, za, PROM_X1, zb, CURB_H, 4); this.gq(G_CURB, PROM_X0, za, PROM_X0 + 0.32, zb, CURB_H, 4);
      this.gface(G_CURB, PROM_X0, za, PROM_X0, zb, 0, CURB_H, 'nx'); this.gface(G_CURB, PROM_X1, za, PROM_X1, zb, -0.2, CURB_H, 'px');
      this.gface(G_CURB, PROM_X0, za === Z0 ? BR - 6 : BR + 6, PROM_X1, za === Z0 ? BR - 6 : BR + 6, 0, CURB_H, za === Z0 ? 'pz' : 'nz');
    } this.gface(G_CURB, PROM_X0, ZE, PROM_X1, ZE, -0.2, CURB_H, 'pz');
    for (let z = Z0 + 8; z < 566; z += 32) if (!gap(z)) this.addLamp(PROM_X0 + 0.8, z, -Math.PI / 2);
    for (let z = Z0 + 16; z < Z1 - 4; z += 14) { if (Math.abs(z - 96) < 8 || gap(z)) continue; this.addPalm(PROM_X1 - 1.6, z, rng, 1.1); this.collider(PROM_X1 - 2, z - 0.4, PROM_X1 - 1.2, z + 0.4, 4); }
    for (let z = Z0 + 23; z < Z1 - 4; z += 28) if (!gap(z)) this.brkTpl('bench', this.T.bench, PROM_X1 - 3.2, CURB_H, z, -Math.PI / 2);
    // western limit of the south: a ranch fence with scrub at its foot, over the seam of the two grounds
    for (let z = 562; z < 728; z += 4) { if (z > 706 && z < 734) continue; this.pbox(CX0 + 0.9, 0, z - 0.09, CX0 + 1.08, 1.25, z + 0.09, '#8a6a4c'); if (z < 724) for (const y of [0.45, 0.95]) this.pbox(CX0 + 0.95, y, z, CX0 + 1.03, y + 0.13, z + 4, '#9b7a58'); if (r2() < 0.8) { const h = 0.35 + r2() * 0.5, w = 0.5 + r2() * 0.9, q = z + r2() * 3; this.pbox(BX0 + 0.1, 0, q - w, BX0 + 0.8, h, q + w, r2() < 0.5 ? '#6d7f45' : '#7f8a4e'); } }
    // the promenade past the airport: lamps, palms, benches and a bay to watch the planes come in
    for (let z = 580; z < PROM_Z1; z += 32) this.addLamp(PROM_X0 + 0.8, Math.abs(z - CLUB.door.z) < 9 ? z + (z < CLUB.door.z ? -9 : 9) : z, -Math.PI / 2);
    for (let z = 602; z < PROM_Z1 - 6; z += 14) { this.addPalm(PROM_X1 - 1.6, z, r2, 1.1); this.collider(PROM_X1 - 2, z - 0.4, PROM_X1 - 1.2, z + 0.4, 4); }
    for (let z = 609; z < PROM_Z1 - 6; z += 28) this.brkTpl('bench', this.T.bench, PROM_X1 - 3.2, CURB_H, z, -Math.PI / 2);
    for (const x of [395.5, 398, 400.5]) this.brkTpl('bench', this.T.bench, x, CURB_H, ZE - 3, 0);
    this.pbox(PROM_X0, CURB_H, ZE - 0.3, PROM_X1, 1.15, ZE, '#f4efe4'); this.collider(PROM_X0, ZE - 0.3, PROM_X1, ZE, 1.15);
    // beach props
    const umbrellas = this.T.umbrellas;
    for (let z = Z0 + 10; z < 590; z += 6 + rng() * 9) {
      if (Math.abs(z - 96) < 14 || gap(z, 12)) continue;
      const x = 412 + rng() * 48;
      if (rng() < 0.55) {
        this.brkTpl('umbrella', umbrellas[(rng() * umbrellas.length) | 0], x, 0, z, rng() * TAU, 1);
        const tc = PAL.umbrella[(rng() * PAL.umbrella.length) | 0][0];
        const a = rng() * TAU;
        this.prbox(x + Math.cos(a) * 1.2, 0.01, z + Math.sin(a) * 1.2, 0.8, 0.02, 1.0, a, tc);
        if (rng() < 0.5) this.prbox(x - Math.cos(a) * 1.3, 0.25, z - Math.sin(a) * 1.3, 0.35, 0.1, 0.95, a, '#f4f4f4');
      }
    }
    for (let z = 606; z < 930; z += 7 + r2() * 10) {
      const x = 412 + r2() * 46, a = r2() * TAU;
      this.brkTpl('umbrella', umbrellas[(r2() * umbrellas.length) | 0], x, 0, z, r2() * TAU, 1);
      this.prbox(x + Math.cos(a) * 1.2, 0.01, z + Math.sin(a) * 1.2, 0.8, 0.02, 1.0, a, PAL.umbrella[(r2() * PAL.umbrella.length) | 0][0]);
      if (r2() < 0.5) this.prbox(x - Math.cos(a) * 1.3, 0.25, z - Math.sin(a) * 1.3, 0.35, 0.1, 0.95, a, '#f4f4f4');
    }
    // lifeguard towers
    for (const z of [-300, -140, 30, 190, 350, 510, 670, 830]) {
      const x = 452, rng = z > 600 ? r2 : rngOld;
      for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) this.pbox(x + dx * 1.1 - 0.08, 0, z + dz * 1.1 - 0.08, x + dx * 1.1 + 0.08, 2.4, z + dz * 1.1 + 0.08, '#f4f1ea');
      const col = PAL.deco[(rng() * PAL.deco.length) | 0];
      this.pbox(x - 1.5, 2.4, z - 1.5, x + 1.5, 2.6, z + 1.5, '#e8e2d4');
      this.pbox(x - 1.3, 2.6, z - 1.3, x + 1.3, 4.6, z + 1.3, col);
      this.pbox(x - 1.6, 4.6, z - 1.6, x + 1.6, 4.85, z + 1.6, '#e63946');
      this.prbox(x - 2.6, 0, z, 0.6, 0.1, 1.5, Math.PI / 2, '#e8e2d4');
      this.sign('s_socorrista', x + 1.32, 3.9, z, Math.PI / 2, 2.4, 0.75);
      this.collider(x - 1.3, z - 1.3, x + 1.3, z + 1.3, 4.8);
      this.pbox(x + 1.6, 0, z + 1.6, x + 1.7, 6, z + 1.7, '#ccc'); this.prbox(x + 1.65, 5.2, z + 2.2, 0.03, 0.6, 0.5, 0, '#e63946');
    }
    // beach bars
    for (const [z, nm] of [[-220, 's_chiringuito'], [60, 's_chiringuito'], [300, 's_chiringuito'], [520, 's_chiringuito'], [742, 's_chiringuito']]) {
      const x = 414;
      this.prism(x - 4, z - 5, x + 4, z + 5, 0, 3, FS.villa, '#e8d2a8', { roof: false, th: 3 });
      const B = this.B(M_FOL, x, z); B.color('#b08a55'); B.s = 0.05;
      appendTemplate(B, new Template().add(new THREE.ConeGeometry(7.2, 2.2, 6), M4(0, 0, 0), '#b08a55', 0.05), x, 4.0, z, 0.3, 1);
      this.sign(nm, x + 4.05, 2.4, z, Math.PI / 2, 5, 1.3);
      this.pbox(x + 4, 0, z - 4, x + 5.2, 1.1, z + 4, '#8a5a30');
      this.collider(x - 4, z - 5, x + 5.2, z + 5, 3);
      // straw cone (6 sides, 2.2 m high, 7.2 m wide): 1 m strips, one slope to each side of the tip
      const hy = (dx, dz) => { let q = 0; for (let k = 0; k < 6; k++) { const a = 0.3 + (k + 0.5) * Math.PI / 3; q = Math.max(q, dx * Math.sin(a) + dz * Math.cos(a)); } return 5.1 - 2.2 * q / (7.2 * Math.cos(Math.PI / 6)); };
      for (let k = -5; k < 5; k++) for (const [a, b] of [[-4, -2], [-2, 0], [0, 2], [2, 4]]) this.collider(x + a, z + k, x + b, z + k + 1, 0, { y0: 3, walk: true, slope: ['x', x + a, hy(a, k + 0.5), x + b, hy(b, k + 0.5)] }); this._site('kiosk', [x - 4, z - 5, x + 4, z + 5], 3, 'px', { name: 'Chiringuito', want: [{ st: 'kiosk', kind: 'shop_bar', theme: 'bar', name: 'Chiringuito', fronts: ['nz', 'pz', 'nx'], ts: [0, -1, 1], tint: '#2b7a78', hours: [9, 2] }] });
      for (let k = 0; k < 3; k++) { const tx = x + 9, tz = z - 4 + k * 4; this.pbox(tx - 0.6, 0.7, tz - 0.6, tx + 0.6, 0.78, tz + 0.6, '#f4f4f4'); this.pbox(tx - 0.05, 0, tz - 0.05, tx + 0.05, 0.7, tz + 0.05, '#ddd'); this.tpl(umbrellas[k % umbrellas.length], tx, 0, tz, 0, 0.8); }
      this.lamps.push({ x: x + 4.5, y: 2.8, z, small: true });
    }
    // volleyball nets
    for (const z of [-60, 240, 440, 620, 790]) {
      const x = 432;
      this.pbox(x - 0.06, 0, z - 4.5, x + 0.06, 2.5, z - 4.4, '#ddd'); this.pbox(x - 0.06, 0, z + 4.4, x + 0.06, 2.5, z + 4.5, '#ddd');
      this.pbox(x - 0.02, 1.5, z - 4.4, x + 0.02, 2.4, z + 4.4, '#f4f4f4');
    }
    // stunt ramps on the sand
    this.addRamp(426, -110, 0, 12, 2.4);
    this.addRamp(428, 470, Math.PI, 12, 2.8);
    // pier
    const pr = this.pier;
    this.pbox(pr.x0, -0.25, pr.z0, pr.x1, 0.05, pr.z1, '#a77b52');
    { const B = this.B(M_PROP, (pr.x0 + pr.x1) / 2, pr.z0); B.color('#8a6340'); for (let x = pr.x0; x < pr.x1; x += 0.9) B.box(x, 0.05, pr.z0, x + 0.06, 0.055, pr.z1); }
    for (let x = pr.x0 + 4; x <= pr.x1; x += 6) for (const z of [pr.z0 + 0.4, pr.z1 - 0.4]) this.pbox(x - 0.2, -4, z - 0.2, x + 0.2, 0, z + 0.2, '#6b4e35');
    for (const [a, b] of [[pr.x0 + 10, 486], [504, pr.x1]]) this.pbox(a, 0.05, pr.z1 - 0.12, b, 1.1, pr.z1, '#f4f1ea');
    for (const [a, b] of [[pr.x0 + 10, 488], [500, pr.x1]]) this.pbox(a, 0.05, pr.z0, b, 1.1, pr.z0 + 0.12, '#f4f1ea');
    for (const x of [487, 495, 503]) this.pbox(x - 0.14, 0.05, pr.z1 - 0.45, x + 0.14, 0.5, pr.z1 - 0.17, '#2b3f4a');
    this.pbox(pr.x1 - 0.12, 0.05, pr.z0, pr.x1, 1.1, pr.z1, '#f4f1ea');
    for (const [a, b] of [[pr.x0 + 10, 486], [504, pr.x1]]) this.collider(a, pr.z1 - 0.12, b, pr.z1 + 0.3, 1.1);
    for (const [a, b] of [[pr.x0 + 10, 488], [500, pr.x1]]) this.collider(a, pr.z0 - 0.3, b, pr.z0 + 0.12, 1.1); this.collider(pr.x1 - 0.12, pr.z0, pr.x1 + 0.3, pr.z1, 1.1);
    for (let x = pr.x0 + 14; x < pr.x1; x += 20) { this.addLamp(x, pr.z0 + 0.5, 0, 'park'); }
    this.prism(pr.x1 - 14, pr.z0 + 2, pr.x1 - 6, pr.z1 - 2, 0.05, 3.2, FS.shop, '#ffffff', { roof: false, th: 3.2, shopCell: SHOP_CELL_FORCE.icecream });
    this.pbox(pr.x1 - 14.6, 3.2, pr.z0 + 1.4, pr.x1 - 5.4, 3.6, pr.z1 - 1.4, '#2de2e6');
    this.sign('n_helados', pr.x1 - 14.06, 2.6, (pr.z0 + pr.z1) / 2, -Math.PI / 2, 4, 1.2);
    this.collider(pr.x1 - 14, pr.z0 + 2, pr.x1 - 6, pr.z1 - 2, 3.6); this._site('kiosk', [pr.x1 - 14, pr.z0 + 2, pr.x1 - 6, pr.z1 - 2], 3.6, 'nx', { want: [{ st: 'kiosk', cell: SHOP_CELL_FORCE.icecream, fronts: ['nx', 'px'], ts: [2.4, -2.4, 0], tint: '#2de2e6' }] });
    // boats
    const boats = [[505, 75, 0.2, 'sail'], [528, 118, 2.9, 'sail'], [548, 70, 1.4, 'yacht'], [600, 140, -0.6, 'yacht'], [640, 40, 0.8, 'sail'], [700, 220, 2.1, 'sail'], [560, 300, 0.4, 'yacht']];
    this.anchored = boats.map(([x, z, r, k]) => ({ x, z, h: r, r: k === 'sail' ? 1.3 : 2.1, half: k === 'sail' ? 2.6 : 5 })); // hulls for boats.js
    for (const [x, z, r, k] of boats) this.tpl(k === 'sail' ? this.T.sailboat : this.T.yacht, x, WATER_Y - 0.1, z, r);
    // groynes / breakwaters
    for (let x = 402; x < 560; x += 3.2) { this.tpl(this.T.rocks[(x | 0) % 3], x, -0.4 - Math.max(0, x - 460) * 0.02, BZ1 - 4 + (rng() - 0.5) * 2, rng() * TAU, 1.4 + rng() * 0.6); }
    for (let x = 402; x < 520; x += 3.2) { this.tpl(this.T.rocks[(x | 0) % 3], x, -0.4 - Math.max(0, x - 460) * 0.02, Z0 - 2 + (rng() - 0.5) * 2, rng() * TAU, 1.3 + rng() * 0.5); }
    this.collider(402, BZ1 - 7, 560, BZ1 - 1, 3); this.collider(402, Z0 - 4, 520, Z0, 3);
    // quay (port coast)
    this.gq(G_PORT, PROM_X0, -600, SHORE_X, Z0, 0.0, 16);
    this.gq(G_PORT, 376, -600, PROM_X0, -570, 0.0, 16);
    this.gface(G_CURB, SHORE_X, -600, SHORE_X, Z0, -6, 0, 'px', 4);
    this.gface(G_CURB, PROM_X0, Z0, SHORE_X, Z0, -1.5, 0, 'pz', 4);
    this._fill(PROM_X0, -600, SHORE_X, Z0, 0);
    for (let z = -596; z < Z0; z += 12) this.brkTpl('bollard', this.T.bollard, SHORE_X - 0.8, 0, z);
    // gantry cranes
    for (const cz of [-540, -478, -416]) this._crane(452, cz);
    // cargo ship
    this._ship(512, -500);
    try { this._genCayo(makeRng(0xfa40)); } catch (e) { console.error('[world gen cayo]', e); }
    { const seen = []; for (const p of this.pumps) if (!seen.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < 30)) { seen.push(p); this.places['gas' + seen.length] = { x: p.x, z: p.z, name: 'Gasolinera Sol' }; } }
  }

  // ------------------------------------------------------------------------- the bridge and Isla Candela
  // the bridge and the island are built by isla.js
  _genCayo(rng) { isla.build(this, rng, ISLA_KIT); campo.build(this, makeRng(0xc0a4), ISLA_KIT); }

  _crane(x, z) {
    const red = '#d63031', white = '#f1f2f6';
    const legs = [[-12, -6], [-12, 6], [12, -6], [12, 6]];
    for (const [dx, dz] of legs) { this.pbox(x + dx - 0.6, 0, z + dz - 0.6, x + dx + 0.6, 28, z + dz + 0.6, dx < 0 ? red : white); this.collider(x + dx - 0.7, z + dz - 0.7, x + dx + 0.7, z + dz + 0.7, 28); }
    this.pbox(x - 13, 0.4, z - 6.8, x + 13, 1.6, z - 5.2, '#555'); this.pbox(x - 13, 0.4, z + 5.2, x + 13, 1.6, z + 6.8, '#555');
    this.pbox(x - 12.8, 26, z - 6.8, x + 12.8, 28.5, z - 5.2, red); this.pbox(x - 12.8, 26, z + 5.2, x + 12.8, 28.5, z + 6.8, red);
    this.pbox(x - 30, 30, z - 2, x + 62, 32.5, z + 2, red);
    this.pbox(x - 13, 28.5, z - 6.5, x - 11, 38, z + 6.5, white); this.pbox(x + 11, 28.5, z - 6.5, x + 13, 38, z + 6.5, white);
    this.pbox(x - 14, 38, z - 3, x + 14, 39.5, z + 3, red);
    this.pbox(x - 30, 32.5, z - 2.5, x - 20, 36, z + 2.5, '#636e72');
    this.pbox(x + 20, 27, z - 2.2, x + 25, 30, z + 2.2, '#f1c40f');
    this.pbox(x + 22.4, 12, z - 0.05, x + 22.6, 27, z + 0.05, '#333');
    this.pbox(x + 20.5, 10.5, z - 1.3, x + 24.5, 12, z + 1.3, '#f1c40f');
    for (let k = 0; k < 6; k++) { const t = -28 + k * 18; this.pbox(x + t, 32.5, z - 0.15, x + t + 0.3, 38.5, z + 0.15, white); }
    this.sbox(x + 61.4, 32.5, z - 0.3, x + 62, 33.1, z + 0.3, 'white', '#ff2a2a');
    this.sbox(x - 0.3, 39.5, z - 0.3, x + 0.3, 40.1, z + 0.3, 'white', '#ff2a2a');
    this.lamps.push({ x: x, y: 26, z, big: true });
  }

  _ship(x, z) {
    const L = 150, W = 26;
    const z0 = z - L / 2, z1 = z + L / 2, x0 = x - W / 2, x1 = x + W / 2;
    this.pbox(x0, -6, z0 + 8, x1, 6, z1 - 10, '#1e3799');
    this.pbox(x0 + 0.05, -6, z0 + 8, x1 - 0.05, -0.2, z1 - 10, '#b33939');
    // bow (taper) & stern
    { const B = this.B(M_PROPBIG, x, z0); B.color('#1e3799');
      const tip = [x, z0 - 6];
      B.quad(x0, -6, z0 + 8, tip[0], -6, tip[1], tip[0], 7, tip[1], x0, 6, z0 + 8);
      B.quad(tip[0], -6, tip[1], x1, -6, z0 + 8, x1, 6, z0 + 8, tip[0], 7, tip[1]);
      B.color('#5d6d7e'); const i = B.v(x0, 6, z0 + 8, 0, 1, 0); B.v(x1, 6, z0 + 8, 0, 1, 0); B.v(tip[0], 7, tip[1], 0, 1, 0); B.tri(i, i + 2, i + 1); }
    this.pbox(x0, -6, z1 - 10, x1, 6, z1, '#1e3799');
    this.pbox(x0 + 0.3, 6, z0 + 8, x1 - 0.3, 6.2, z1 - 0.3, '#5d6d7e');
    // bridge superstructure near stern
    this.prism(x0 + 3, z1 - 22, x1 - 3, z1 - 6, 6.2, 22, FS.office, '#ffffff', { roof: T_ROOF_CONC });
    this.prism(x0 + 1, z1 - 18, x1 - 1, z1 - 12, 22, 25, FS.office, '#ffffff', { roof: T_ROOF_CONC });
    this.pbox(x - 2, 25, z1 - 14, x + 2, 32, z1 - 10, '#e67e22');
    this.pbox(x - 2.05, 29, z1 - 14.05, x + 2.05, 30, z1 - 9.95, '#2d3436');
    // deck containers
    const rng = makeRng(77);
    for (let zz = z0 + 12; zz < z1 - 26; zz += 13) for (let xx = x0 + 1.5; xx < x1 - 2; xx += 2.5) {
      const lv = 1 + ((rng() * 4) | 0);
      for (let k = 0; k < lv; k++) { const col = PAL.container[(rng() * PAL.container.length) | 0]; this.prism(xx, zz, xx + 2.44, zz + 12.2, 6.2 + k * 2.6, 6.2 + (k + 1) * 2.6 - 0.02, FS.container, col, { roof: FS.container.tile, roofTint: col, tw: 6, th: 2.6 }); }
    }
    this.collider(x0, z0 - 6, x1, z1, 12);
    this.sbox(x - 0.4, 32, z1 - 12.4, x + 0.4, 32.6, z1 - 11.6, 'white', '#ff2a2a');
    this.lamps.push({ x, y: 20, z: z1 - 12, big: true });
  }

  // ------------------------------------------------------------------------- Las Salinas (z 560..720)
  // record of a building of the south for world.buildings (doors are registered by package MUNDO-B)
  // extra.want: the doors _genDoors gives it: [{ st: style, ts: [offsets along the front], fronts?, id?, kind?, name?, floors?, hut?, ... }]
  _site(kind, r, h, front, extra = {}) { return this.addBuilding({ kind, rect: [r[0], r[2], r[1], r[3]], h, roofY: h, front, heading: FACING[front], ...extra }); }
  // low rope fence (white posts, two ropes) along axis-aligned points: the edge of the salt pans
  _ropeFence(pts, solid = true) {
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, az] = pts[i], [bx, bz] = pts[i + 1], L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(L / 3)), alongX = Math.abs(bx - ax) > Math.abs(bz - az);
      for (let k = 0; k <= n; k++) { const x = lerp(ax, bx, k / n), z = lerp(az, bz, k / n); this.pbox(x - 0.07, 0, z - 0.07, x + 0.07, 0.85, z + 0.07, k % 4 ? '#f1ece1' : '#35b3aa'); }
      for (const y of [0.42, 0.74]) for (let k = 0; k < L; k += 24) {
        const e = Math.min(L, k + 24), a = [lerp(ax, bx, k / L), lerp(az, bz, k / L)], b = [lerp(ax, bx, e / L), lerp(az, bz, e / L)];
        if (alongX) this.pbox(Math.min(a[0], b[0]), y, az - 0.02, Math.max(a[0], b[0]), y + 0.04, az + 0.02, '#cdbb98'); else this.pbox(ax - 0.02, y, Math.min(a[1], b[1]), ax + 0.02, y + 0.04, Math.max(a[1], b[1]), '#cdbb98');
      }
      if (solid) this.collider(Math.min(ax, bx) - 0.08, Math.min(az, bz) - 0.08, Math.max(ax, bx) + 0.08, Math.max(az, bz) + 0.08, 0.85, { walk: false });
    }
  }
  // Salt pans over a rectangle: jittered grid of dykes, each pan with its own brine (or drained: crust and windrows).
  // Everything is ground geometry at y ~ 0 (walkable). Returns the pans: [x0, z0, x1, z1, wet].
  _saltPans(x0, z0, x1, z1, nx, nz, rng, o = {}) {
    const D = o.dyke ?? 1.5, cut = (a, b, n) => { const s = (b - a) / n, out = [a]; for (let k = 1; k < n; k++) out.push(a + s * (k + (rng() - 0.5) * 0.34)); out.push(b); return out; };
    const X = cut(x0, x1, nx), pans = [], top = 0.05;
    const B = this.B(M_GROUND, 0, 0);
    for (let i = 0; i < nx; i++) {
      const xa = X[i] + D / 2, xb = X[i + 1] - D / 2, Z = cut(z0, z1, nz);
      this.gq(G_SALTLAND, X[i] - (i ? D / 2 : 0), z0, xa, z1, top, 9, '#fff6ea'); if (i === nx - 1) this.gq(G_SALTLAND, xb, z0, x1, z1, top, 9, '#fff6ea');
      for (let j = 0; j < nz; j++) {
        const za = Z[j] + (j ? D / 2 : D * 0.5), zb = Z[j + 1] - D / 2;
        this.gq(G_SALTLAND, xa, Z[j] - (j ? D / 2 : 0), xb, za, top, 9, '#fff6ea'); if (j === nz - 1) this.gq(G_SALTLAND, xa, zb, xb, z1, top, 9, '#fff6ea');
        const wet = rng() < (o.wet ?? 0.8);
        if (wet) {
          B.t = G_BRINE; B.color(PAL.brine[(rng() * PAL.brine.length) | 0]);
          B.quad(xa, 0, zb, xb, 0, zb, xb, 0, za, xa, 0, za, 0, 0, 1, 1);
        } else this.gq(G_SALT, xa, za, xb, zb, 0, 8);
        // crusted slopes of the dykes: they catch the low sun
        const w = 0.5, lip = (ax, ya, az, bx, yb, bz, cx, yc, cz, dx, yd, dz) => { B.t = G_SALT; B.color('#ffffff'); B.quad(ax, ya, az, bx, yb, bz, cx, yc, cz, dx, yd, dz, 0, 0, Math.hypot(bx - ax, bz - az) / 8, 0.06); }, lo = 0.004;
        lip(xa, top, zb, xa + w, lo, zb - w, xa + w, lo, za + w, xa, top, za); lip(xb - w, lo, zb - w, xb, top, zb, xb, top, za, xb - w, lo, za + w);
        lip(xa, top, zb, xb, top, zb, xb - w, lo, zb - w, xa + w, lo, zb - w); lip(xa + w, lo, za + w, xb - w, lo, za + w, xb, top, za, xa, top, za);
        pans.push([xa, za, xb, zb, wet]);
      }
    }
    return pans;
  }
  // white salt heap; big ones are solid
  _saltHeap(x, z, r, h, rng) {
    const t = this.T.saltHeap, B = this.B(r > 3 ? M_PROPBIG : M_PROP, x, z), rot = rng() * TAU, c = Math.cos(rot), q = Math.sin(rot), n = t.p.length / 3, base = B.nv;
    for (let k = 0; k < n; k++) {
      const px = t.p[k * 3] * r, py = t.p[k * 3 + 1] * h, pz = t.p[k * 3 + 2] * r, nx = t.n[k * 3] / r, ny = t.n[k * 3 + 1] / h, nz = t.n[k * 3 + 2] / r, l = Math.hypot(nx, ny, nz) || 1;
      B.rgb(t.c[k * 3], t.c[k * 3 + 1], t.c[k * 3 + 2]);
      B.v(x + px * c + pz * q, py, z - px * q + pz * c, (nx * c + nz * q) / l, ny / l, (-nx * q + nz * c) / l);
    }
    for (let k = 0; k < t.i.length; k += 3) B.tri(base + t.i[k], base + t.i[k + 1], base + t.i[k + 2]);
    if (r > 1.6) { this.collider(x - r * 0.62, z - r * 0.62, x + r * 0.62, z + r * 0.62, h * 0.5, { walk: false }); this.collider(x - r * 0.3, z - r * 0.3, x + r * 0.3, z + r * 0.3, h * 0.85, { walk: false }); }
  }
  // wading birds, a few per pan
  _waders(p, rng, n) {
    for (let k = 0; k < n; k++) {
      const x = lerp(p[0] + 3, p[2] - 3, rng()), z = lerp(p[1] + 3, p[3] - 3, rng());
      this.tpl(rng() < 0.78 ? this.T.flamingo[(rng() * 2) | 0] : this.T.heron, x, 0, z, rng() * TAU, 0.9 + rng() * 0.25);
    }
  }
  // salt-works windmill: white tapered tower, turquoise cap, six lattice sails
  _windmill(x, z, rot) {
    this.tpl(this.T.saltMill, x, 0, z, rot, 1, M_PROPBIG);
    this.collider(x - 2.1, z - 2.1, x + 2.1, z + 2.1, 9.5, { walk: false });
  }
  // flat ground from a stack of rectangles (later ones win), cut so that nothing overlaps or leaves gaps.
  // rects: [x0, x1, z0, z1, tile | null (leave empty), scale, tint]
  _tiles(area, base, rects) {
    const all = [[...area, ...base], ...rects];
    const clampU = (v, a, b) => Math.min(b, Math.max(a, v)), uniq = (a) => [...new Set(a.map((v) => +v.toFixed(3)))].sort((p, q) => p - q);
    const X = uniq(all.flatMap((r) => [clampU(r[0], area[0], area[1]), clampU(r[1], area[0], area[1])])), Z = uniq(all.flatMap((r) => [clampU(r[2], area[2], area[3]), clampU(r[3], area[2], area[3])]));
    const top = (x, z) => { for (let k = all.length - 1; k >= 0; k--) { const r = all[k]; if (x > r[0] && x < r[1] && z > r[2] && z < r[3]) return k; } return 0; };
    const nx = X.length - 1, nz = Z.length - 1, id = new Int16Array(nx * nz);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) id[j * nx + i] = top((X[i] + X[i + 1]) / 2, (Z[j] + Z[j + 1]) / 2);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const v = id[j * nx + i]; if (v < 0) continue;
      let i1 = i; while (i1 + 1 < nx && id[j * nx + i1 + 1] === v) i1++;
      let j1 = j; grow: while (j1 + 1 < nz) { for (let q = i; q <= i1; q++) if (id[(j1 + 1) * nx + q] !== v) break grow; j1++; }
      for (let b = j; b <= j1; b++) for (let a = i; a <= i1; a++) id[b * nx + a] = -1;
      const r = all[v]; if (r[4] === null) continue;
      this.gq(r[4], X[i], Z[j], X[i1 + 1], Z[j1 + 1], 0, r[5] || 8, r[6] || '#ffffff');
    }
  }
  // text painted on the ground, read by somebody moving towards 'up' (heading); h = letter height in metres
  _groundText(text, cx, cz, up, h, tint = '#ffffff', y = 0.06, rows = 44) {
    const c = mkCanvas(8, 8), g = c.getContext('2d'); g.font = FONT(rows * 1.25); const w = Math.ceil(g.measureText(text).width) + 4;
    c.width = w; c.height = rows + 4; g.font = FONT(rows * 1.25); g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.fillStyle = '#fff'; g.fillText(text, w / 2, rows + 2);
    const d = g.getImageData(0, 0, w, c.height).data, on = (i, j) => d[(j * w + i) * 4 + 3] > 120;
    const px = h / rows, sx = Math.sin(up), sz = Math.cos(up), rx = -sz, rz = sx, B = this.B(M_GROUND, 0, 0); B.t = G_PAINT; B.color(tint);
    const open = new Map();
    const flush = (key, r) => { open.delete(key); const [a, b, j0, j1] = r, u0 = (a - w / 2) * px, u1 = (b - w / 2) * px, v1 = (c.height / 2 - j0) * px, v0 = (c.height / 2 - j1) * px, P = (u, v) => [cx + rx * u + sx * v, y, cz + rz * u + sz * v]; B.quad(...P(u0, v0), ...P(u1, v0), ...P(u1, v1), ...P(u0, v1), u0 / 4, v0 / 4, u1 / 4, v1 / 4); };
    for (let j = 0; j <= c.height; j++) {
      const runs = new Set();
      if (j < c.height) for (let i = 0; i < w; i++) if (on(i, j)) { let e = i; while (e < w && on(e, j)) e++; runs.add(i + ',' + e); i = e; }
      for (const [k, r] of [...open]) if (!runs.has(k)) flush(k, r); else r[3] = j + 1;
      for (const k of runs) if (!open.has(k)) { const [a, b] = k.split(',').map(Number); open.set(k, [a, b, j, j + 1]); }
    }
  }
  // free quad with both faces in the big-prop material (canopies, wings, blades)
  _plate(a, b, c, d, hex, hexUnder = hex) {
    const B = this.B(M_PROPBIG, (a[0] + c[0]) / 2, (a[2] + c[2]) / 2);
    B.color(hex); B.quad(...a, ...b, ...c, ...d); B.color(hexUnder); B.quad(...b, ...a, ...d, ...c);
  }
  // glowing line (thin box on the sign material) between two points of the same height or the same x, z
  _neonLine(x0, y0, z0, x1, y1, z1, hex, t = 0.06) { this.sbox(Math.min(x0, x1) - t, Math.min(y0, y1) - t, Math.min(z0, z1) - t, Math.max(x0, x1) + t, Math.max(y0, y1) + t, Math.max(z0, z1) + t, 'white', hex); }

  // workshop hall of the salt works era: lime-washed walls, turquoise trim, roll doors, saw-tooth or flat roof, mural
  _nave(r, front, rng, o = {}) {
    const [x0, z0, x1, z1] = r, h = o.h || 6.5 + ((rng() * 3) | 0) * 0.8, tint = o.tint || PAL.salNave[(rng() * PAL.salNave.length) | 0], trim = o.trim || PAL.salTrim[(rng() * PAL.salTrim.length) | 0], rot = FACING[front];
    this.prism(x0, z0, x1, z1, 0, h, FS.lime, tint, { roof: T_ROOF_CONC, vo: 0.05 });
    const saw = o.saw ?? rng() < 0.55, W = this._faceWidth(r, front);
    this.pbox(x0 - 0.12, h - 0.55, z0 - 0.12, x1 + 0.12, h - 0.1, z1 + 0.12, trim); this.pbox(x0 - 0.08, 0, z0 - 0.08, x1 + 0.08, 0.7, z1 + 0.08, '#b9b2a4');
    let top = h;
    if (saw) {
      // teeth: vertical glass to the north, slope to the south
      const n = Math.max(2, Math.round((z1 - z0) / 6)), d = (z1 - z0) / n, th = 2.0;
      const B = this.B(M_BUILD, (x0 + x1) / 2, (z0 + z1) / 2);
      for (let k = 0; k < n; k++) {
        const a = z0 + k * d, b = a + d;
        B.t = FS.glassTeal.tile; B.color('#ffffff'); B.quad(x1, h, a, x0, h, a, x0, h + th, a, x1, h + th, a, 0, 0.05, (x1 - x0) / 12, 0.22);
        B.t = T_ROOF_CONC; B.color('#e9dfd0'); B.quad(x0, h, b, x1, h, b, x1, h + th, a, x0, h + th, a, 0, 0, (x1 - x0) / 16, 0.4);
        B.t = FS.lime.tile; B.color(tint);
        let i = B.v(x1, h, b, 1, 0, 0, 0, 0.8); B.v(x1, h, a, 1, 0, 0, 0.25, 0.8); B.v(x1, h + th, a, 1, 0, 0, 0.25, 0.9); B.tri(i, i + 1, i + 2);
        i = B.v(x0, h, a, -1, 0, 0, 0, 0.8); B.v(x0, h, b, -1, 0, 0, 0.25, 0.8); B.v(x0, h + th, a, -1, 0, 0, 0, 0.9); B.tri(i, i + 1, i + 2);
      }
      for (let k = 0; k < n; k++) this.collider(x0, z0 + k * d, x1, z0 + (k + 1) * d, 0, { y0: h, slope: ['z', z0 + k * d, h + th, z0 + (k + 1) * d, h] });
      top = h + th;
    } else { this._parapet(x0, z0, x1, z1, h, tint, 0.6, 0.25); this._railCol(x0, z0, x1, z1, h, 0.6, 0.25); }
    this.collider(x0, z0, x1, z1, h);
    // front: roll doors, personnel door, sign
    const nx = Math.sin(rot), nz = Math.cos(rot), rx = nz, rz = -nx, [fx, fz] = this._frontPoint(r, front, 0.06), at = (t, off = 0) => [fx + rx * t + nx * off, fz + rz * t + nz * off];
    const nd = Math.max(1, Math.floor((W - 5) / 6.4)), y0 = 0;
    for (let k = 0; k < nd; k++) {
      const [dx, dz] = at((k - (nd - 1) / 2) * 6.4 - 1.2); this.sign(rng() < 0.75 ? 'rolldoor' : 'rolldoor2', dx, y0 + 2.05, dz, rot, 4.4, 4.1);
      this.prbox(...[dx + nx * 0.08, 4.12, dz + nz * 0.08], 2.4, 0.18, 0.12, rot, trim);
      const [lx, lz] = at((k - (nd - 1) / 2) * 6.4 - 1.2, 0.35); this.sbox(lx - 0.16, 4.5, lz - 0.16, lx + 0.16, 4.62, lz + 0.16, 'lamp', '#ff9a42');
    }
    if (o.sign) { const w = Math.min(W - 2, 11), [sx, sz] = at(0, 0.05); this.sign(o.sign, sx, h - 1.55 > 5.2 ? 5.55 : h - 0.2, sz, rot, w, w * 120 / 640); }
    if (o.mural) { // painted on a side wall
      const side = front === 'nz' || front === 'pz' ? (rng() < 0.5 ? 'nx' : 'px') : (rng() < 0.5 ? 'nz' : 'pz');
      for (const sd of [side, { nx: 'px', px: 'nx', nz: 'pz', pz: 'nz' }[side]]) { const mw = Math.min(this._faceWidth(r, sd) - 1.5, (h - 1.6) * 2.4), [mx, mz] = this._frontPoint(r, sd, 0.05); this.sign(sd === side ? o.mural : 'mu_salt', mx, 0.85 + mw / 4.8, mz, FACING[sd], mw, mw / 2.4); }
    }
    for (const f of ['nz', 'pz', 'nx', 'px']) {
      if (f === front) continue;
      const side = (f[1] === 'z') !== (front[1] === 'z'); this._naveWall(r, f, h, trim, tint, side ? 'side' : 'back', !!o.mural && side);
    }
    this._roofClutter(x0 + 1, saw ? z1 - 1 : z0 + 1, x1 - 1, z1 - 1, h, rng, saw ? 0 : 3);
    this._site('warehouse', r, h, front, { name: o.name, ridge: top, want: [{ st: 'steel', ts: [3.2 * nd - 0.5], name: o.name, tint: trim }] });
    return { rect: r, h };
  }

  // Car workshop with two bays open to the street: walls and roof are thin, so a car drives in and stops between the posts of
  // the lift (left bay, seen from the street). Everything inside is made of the shared prop cells. Registers this.places[id]:
  // x, z = middle of the lift, heading = way out, door = spot on the pavement, bay = { x, z, w, d, h }, rect
  _workshop(r, f, id, o) {
    const rot = FACING[f], P = this._facePoint(r, f), W = this._faceWidth(r, f), D = f[1] === 'z' ? r[3] - r[1] : r[2] - r[0], H = 5.8, oh = 4.4, T = 0.35, tl = 4.1, ol = -Math.min(5.6, D * 0.42), B1 = [1, 7.2], B2 = [8.4, 14.6], of = 15.4, { rng, trim, tint, base } = o;
    const span = (t0, t1, o0, o1) => { const a = P(t0, o0), b = P(t1, o1); return [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])]; };
    const box = (t0, t1, y0, y1, o0, o1, hex) => { const q = span(t0, t1, o0, o1); this.pbox(q[0], y0, q[1], q[2], y1, q[3], hex); }, hit = (t0, t1, o0, o1, h, opt) => { const q = span(t0, t1, o0, o1); this.collider(...q, h, opt); };
    const wall = (t0, t1, o0, o1, y0 = 0, y1 = H) => { const q = span(t0, t1, o0, o1); this.prism(...q, y0, y1, FS.lime, tint, { roof: false }); this.collider(...q, y1, y0 ? { y0 } : null); };
    wall(0, W, -D, -D + T); wall(0, T, -D + T, 0); wall(W - T, W, -D + T, -6); wall(T, B1[0], -T, 0); wall(B1[1], B2[0], -T, 0); wall(B2[1], of, -6, 0); wall(T, of, -T, 0, oh, H);
    { const q = span(of, W, -6, 0); this.prism(...q, 0, 4.5, FS.shop, '#ffffff', { roof: false, shopCell: SHOP_CELL_FORCE.lobby }); this.prism(...q, 4.5, H, FS.lime, tint, { roof: false }); this.collider(...q, H); }
    // roof, ribbon and skylights
    { const q = span(0, W, -D, 0), B = this.B(M_BUILD, (q[0] + q[2]) / 2, (q[1] + q[3]) / 2); this.collider(...q, H + 0.3, { y0: H }); B.t = T_ROOF_CONC; B.color('#ffffff'); B.hquad(q[0], q[1], q[2], q[3], H + 0.3, 16); B.color('#d9d6ce'); B.t = FS.concrete.tile; B.quad(q[0], H, q[1], q[2], H, q[1], q[2], H, q[3], q[0], H, q[3], 0, 0, W / 8, D / 8);
      this._band(q[0], q[1], q[2], q[3], H, H + 0.85, 0.22, trim, M_PROPBIG); this._band(q[0], q[1], q[2], q[3], H - 0.28, H, 0.1, '#fbf6ea', M_PROPBIG); this._parapet(q[0], q[1], q[2], q[3], H + 0.3, trim, 0.55, 0.25); this._railCol(q[0], q[1], q[2], q[3], H + 0.3, 0.55, 0.25); this._roofClutter(q[0] + 2, q[1] + 2, q[2] - 2, q[3] - 5, H + 0.3, rng, 2, false); }
    { const [x, z] = P(7.8, 0.32), w = 12.5; this.sign(o.sign, x, H + 1.75, z, rot, w, w * 140 / 640, '#ffffff', true); }
    // painted foot of the walls, frames of the bays, bumper posts
    box(0, B1[0], 0, 1.1, 0, 0.05, base); box(B1[1], B2[0], 0, 1.1, 0, 0.05, base); box(B2[1], of, 0, 1.1, 0, 0.05, base); box(T, W - T, 0.02, 1.25, -D + T, -D + T + 0.04, base); box(T, T + 0.04, 0.02, 1.25, -D + T, -T, base); box(of - 0.8 - 0.04, of - 0.8, 0.02, 1.25, -6, -T, base);
    for (const [a, b] of [B1, B2]) { box(a, b, oh - 0.55, oh, -0.75, -0.2, '#c4c8c6'); for (const t of [a, b]) { box(t - 0.09, t + 0.09, 0, oh, -T - 0.03, 0.07, trim); const [x, z] = P(t + (t === a ? -0.35 : 0.35), 0.42); this.pbox(x - 0.09, 0, z - 0.09, x + 0.09, 0.95, z + 0.09, '#f2c230'); this.collider(x - 0.1, z - 0.1, x + 0.1, z + 0.1, 0.95, { walk: false }); } }
    { const q = span(T, W - T, -D + T, 0); this.gq(G_APRON, ...q, 0.02, 8, '#aeb4b2'); for (const t of [B1[0] + 0.35, B1[1] - 0.35, B2[0] + 0.35, B2[1] - 0.35]) this.gq(G_PAINT, ...span(t - 0.06, t + 0.06, -D + 1.6, -0.2), 0.035, 4, '#ffd23f'); this.gq(G_ZEBRA, ...span(9.4, 13.6, -9.2, -8.2), 0.035, 2, '#ffe28a'); }
    // two-post lift: columns, top beam, folded arms with pads, control box
    for (const s of [-1, 1]) { const t = tl + s * 1.72; box(t - 0.16, t + 0.16, 0, 3.75, ol - 0.2, ol + 0.2, trim); box(t - 0.36, t + 0.36, 0.02, 0.07, ol - 0.42, ol + 0.42, '#5b6266'); box(t - s * 0.16 - 0.05, t - s * 0.16 + 0.05, 0.25, 3.5, ol - 0.09, ol + 0.09, '#3a3f43'); hit(t - 0.18, t + 0.18, ol - 0.22, ol + 0.22, 3.75, { walk: false });
    } // the carriages and their arms move: setLift
    box(tl - 1.9, tl + 1.9, 3.75, 3.92, ol - 0.12, ol + 0.12, trim); box(tl + 1.9, tl + 2.06, 1.25, 1.75, ol - 0.13, ol + 0.13, '#e9ecea'); { const [x, z] = P(tl + 1.98, ol + 0.15); this.sbox(x - 0.04, 1.6, z - 0.04, x + 0.04, 1.67, z + 0.04, 'lamp', '#5dff8a'); }
    // back wall: bench with a vice, board of tools, chest, shelves with tins, tyres; a motor on its stand and a crane
    const bk = -D + T; box(1, 5.6, 0.82, 0.9, bk, bk + 0.75, '#b9854e'); for (const t of [1.1, 3.3, 5.5]) box(t - 0.06, t + 0.06, 0, 0.82, bk + 0.08, bk + 0.68, '#4a5358'); box(1.1, 5.5, 0.3, 0.35, bk + 0.08, bk + 0.66, '#8f979a'); hit(1, 5.6, bk, bk + 0.75, 0.9); box(4.7, 4.95, 0.9, 1.12, bk + 0.42, bk + 0.72, '#3d6f9a');
    box(1.2, 5.4, 1.35, 2.75, bk, bk + 0.05, '#33434a'); for (let k = 0; k < 13; k++) { const t = 1.45 + k * 0.3, h = 0.25 + ((k * 7) % 5) * 0.09; box(t, t + 0.07, 2.55 - h, 2.55, bk + 0.05, bk + 0.09, ['#d9dcda', '#e4572e', '#d9dcda', '#f2c230', '#8fb8c8'][k % 5]); } for (let k = 0; k < 7; k++) box(1.45 + k * 0.52, 1.75 + k * 0.52, 1.5, 1.68, bk + 0.05, bk + 0.16, ['#e4572e', '#2f8f8a', '#f2c230'][k % 3]);
    box(6.1, 7.2, 0.08, 1.15, bk + 0.05, bk + 0.65, '#c8323a'); for (let k = 0; k < 5; k++) box(6.18, 7.12, 0.22 + k * 0.18, 0.25 + k * 0.18, bk + 0.65, bk + 0.68, '#e9ecea'); hit(6.1, 7.2, bk, bk + 0.65, 1.15);
    for (const y of [0.3, 1.0, 1.7, 2.4]) box(8.6, 13.2, y, y + 0.05, bk, bk + 0.5, '#8f979a'); for (const t of [8.6, 10.9, 13.2]) box(t - 0.04, t + 0.04, 0, 2.45, bk, bk + 0.5, '#5b6266'); hit(8.5, 13.3, bk, bk + 0.5, 2.45); for (let k = 0; k < 26; k++) { const q = shopHash(k + 7, W | 0), t = 8.75 + (k % 9) * 0.48, y = 0.35 + ((k / 9) | 0) * 0.7; box(t, t + 0.2 + (q % 3) * 0.08, y, y + 0.2 + ((q >> 3) % 4) * 0.09, bk + 0.08, bk + 0.4, ['#e4572e', '#f2c230', '#2f8f8a', '#d9dcda', '#3a6fa5', '#b98550'][(q >> 6) % 6]); }
    for (const [t, d, k] of [[14.2, bk + 0.55, 0], [of + 1, bk + 0.6, 1], [of + 1.9, bk + 0.55, 2]]) { const [x, z] = P(t, d); this.tpl(this.T.tyres, x, 0.02, z, k * 1.3); this.collider(x - 0.4, z - 0.4, x + 0.4, z + 0.4, 1.0); }
    { const [x, z] = P(of + 4.2, bk + 1.4); this.tpl(this.T.motorStand, x, 0.02, z, rot + 0.5); this.collider(x - 0.55, z - 0.55, x + 0.55, z + 0.55, 1.2, { walk: false }); const [cx, cz] = P(13.5, -D + 3.4); this.tpl(this.T.hoist, cx, 0.02, cz, rot + Math.PI * 0.85); this.collider(cx - 0.5, cz - 0.5, cx + 0.5, cz + 0.5, 2, { walk: false }); }
    // light tubes, and light for the night
    for (const [a, b] of [B1, B2]) { for (const t of [a + 1, b - 1]) { const q = span(t - 0.07, t + 0.07, -D + 2, -1.6); this.sbox(q[0], H - 0.22, q[1], q[2], H - 0.12, q[3], 'white', '#fff4dc'); } const [x, z] = P((a + b) / 2, ol); this.lamps.push({ x, y: H - 0.3, z, small: true, col: '#fff0d4', pool: 12, size: 0.02 }); }
    for (const t of [B1[0] - 0.5, 7.8, B2[1] + 0.4]) { const [x, z] = P(t, 0.3); box(t - 0.14, t + 0.14, oh + 0.62, oh + 0.72, 0, 0.42, '#3a3f43'); this.sbox(x - 0.1, oh + 0.56, z - 0.1, x + 0.1, oh + 0.62, z + 0.1, 'lamp', '#ffcf8a'); }
    const [lx, lz] = P(tl, ol), [px, pz] = P(tl, 5);
    this.places[id] = { x: lx, z: lz, name: o.name, heading: rot, door: { x: px, z: pz }, bay: { x: lx, z: lz, w: B1[1] - B1[0], d: D - T, h: oh }, rect: r };
    this._site('workshop', r, H, f, { name: o.name, open: true });
  }

  // a wall of a hall that has no doors for the player: piers, a strip of factory glass (lit at night), pipes, fans, a service
  // door and faded lettering. Relief only, at most 0.35 m deep
  _naveWall(r, f, h, trim, tint, where, mural) {
    const P = this._facePoint(r, f), W = this._faceWidth(r, f), rot = FACING[f], n = Math.max(2, Math.round(W / 5.2)), s = W / n, q = shopHash(Math.round(r[0] * 5) & 65535, Math.round(r[1] * 5 + rot * 3) & 65535);
    const box = (t, o, y0, w, hh, d, hex) => { const [x, z] = P(t, o); this.prbox(x, y0, z, w / 2, hh, d / 2, rot, hex); };
    for (let k = 0; k <= n; k++) box(clamp(k * s, 0.2, W - 0.2), 0.08, 0.7, 0.36, h - 1.2, 0.18, tint);
    if (mural) return;
    const y0 = h - 2.6, y1 = h - 1.0, B = this.B(M_BUILD, (r[0] + r[2]) / 2, (r[1] + r[3]) / 2);
    for (let k = 0; k < n; k++) {
      if (where === 'back' && k === (q >> 3) % n) continue;
      const a = P(k * s + 0.5, 0.04), b = P(k * s + s - 0.5, 0.04), u = ((q >> 5) + k) % 4 * 0.25;
      B.t = FS.office.tile; B.color('#ffffff'); B.quad(a[0], y0, a[1], b[0], y0, b[1], b[0], y1, b[1], a[0], y1, a[1], u, 0.0715 + 0.25 * (k % 3), u + (s - 1) / 12, 0.178 + 0.25 * (k % 3));
      box(k * s + s / 2, 0.12, y0 - 0.12, s - 0.7, 0.12, 0.24, trim); box(k * s + s / 2, 0.1, y1, s - 0.7, 0.1, 0.2, trim);
      for (let t = 1; t < 3; t++) box(k * s + 0.5 + (s - 1) * t / 3, 0.06, y0, 0.07, y1 - y0, 0.08, '#59625f');
    }
    if (where !== 'back') return;
    const kd = (q >> 3) % n, td = kd * s + s / 2; // service door with a hood
    box(td, 0.05, 0, 1.5, 2.45, 0.1, '#f4efe4'); box(td, 0.09, 0.02, 1.14, 2.2, 0.1, trim); box(td, 0.35, 2.55, 1.9, 0.1, 0.7, trim); { const [x, z] = P(td, 0.2); this.sbox(x - 0.12, 2.4, z - 0.12, x + 0.12, 2.52, z + 0.12, 'lamp', '#ffcf8a'); }
    for (const t of [s * ((kd + 1) % n) + 0.55, W - 0.6]) { box(t, 0.14, 0.1, 0.13, h - 0.7, 0.13, '#9aa39f'); box(t, 0.14, h - 0.9, 0.3, 0.3, 0.26, '#9aa39f'); }
    const tv = s * ((kd + 1) % n) + s / 2; box(tv, 0.2, 1.6, 1.15, 0.8, 0.4, '#d5d3cb'); box(tv, 0.42, 1.7, 0.7, 0.6, 0.04, '#5a6062'); // fan
    if (n > 3) { const [x, z] = P(s * ((kd + 2) % n) + s / 2, 0.05); this.sign(q & 1 ? 'rolldoor' : 'rolldoor2', x, 1.75, z, rot, 3.6, 3.3); }
  }

  // two or three storey flats with turquoise slabs and balconies on the street
  _salFlat(l, rng, o = {}) {
    const trim = PAL.salTrim[(rng() * PAL.salTrim.length) | 0], b = this._aptBuilding(l, rng, { pal: PAL.salFlat, trim, floors: o.floors || 2 + ((rng() * 3) | 0), shop: o.shop });
    const r = b.rect, f = l.front, rot = FACING[f], nx = Math.sin(rot), nz = Math.cos(rot), rx = nz, rz = -nx, W = this._faceWidth(r, f), [fx, fz] = this._frontPoint(r, f, 0);
    this.pbox(r[0] - 0.12, b.H - 0.32, r[1] - 0.12, r[2] + 0.12, b.H - 0.02, r[3] + 0.12, trim);
    for (let y = b.base || 3.2; y < b.H - 1; y += 3.2) for (const s of W > 11 ? [-0.27, 0.27] : [0]) {
      const cx = fx + rx * W * s + nx * 0.6, cz = fz + rz * W * s + nz * 0.6;
      this.prbox(cx, y + 0.02, cz, 1.55, 0.14, 0.62, rot, '#f7f3ea'); this.prbox(cx + nx * 0.58, y + 0.16, cz + nz * 0.58, 1.55, 0.85, 0.05, rot, trim);
      if (rng() < 0.4) this.prbox(cx + rx * (rng() - 0.5) * 2, y + 0.16, cz + rz * (rng() - 0.5) * 2, 0.22, 0.5, 0.2, rot, rng() < 0.5 ? '#5a9a3a' : '#c8643c');
    }
    { const back = { nz: 'pz', pz: 'nz', nx: 'px', px: 'nx' }[f], P = this._facePoint(r, back), W1 = this._faceWidth(r, back), q = shopHash(Math.round(r[0] * 5) & 65535, Math.round(r[1] * 5) & 65535);
      for (let y = b.base || 3.2, k = q & 1; y < b.H - 1; y += 3.2, k++) { const t = W1 * (k % 2 ? 0.27 : 0.73); this._balcony(P, t, y + 0.12, 2.6, 0.9, trim, '#f7f3ea'); if ((q >> k) & 1) { const [x, z] = P(W1 - t, 0.25); this.prbox(x, y + 1.9, z, 0.45, 0.6, 0.18, FACING[back], '#d5d3cb'); } } }
    return b;
  }

  // airport hotels: lobby podium, slab with fins and balconies, pool deck, free-standing roof letters
  _salHotel(b, rng, o) {
    this.gq(G_PAVER, b.ix0, b.iz0, b.ix1, b.iz1, 0, 4, '#f4ece0');
    const f = 'pz', x0 = b.cx - 22, x1 = b.cx + 22, z1 = b.iz1 - 9, z0 = z1 - 15, H = 4.5 + o.floors * 3.2;
    this.prism(x0 - 2, z0 - 2, x1 + 2, z1, 0, 4.5, FS.shop, '#ffffff', { roof: T_ROOF_CONC, shopCell: SHOP_CELL_FORCE.hotel });
    this.prism(x0, z0, x1, z1 - 2, 4.5, H, FS.apt, o.tint, { roof: T_ROOF_CONC, uo: 0.25 });
    this.collider(x0 - 2, z0 - 2, x1 + 2, z1, 4.7); this.collider(x0, z0, x1, z1 - 2, H);
    this._parapet(x0, z0, x1, z1 - 2, H, o.tint, 0.9, 0.3); this.pbox(x0 - 2.15, 4.35, z0 - 2.15, x1 + 2.15, 4.7, z1 + 0.15, o.trim);
    // continuous balconies and full-height fins on the avenue side
    for (let y = 7.7; y < H - 0.5; y += 3.2) { this.pbox(x0, y - 0.12, z1 - 2, x1, y, z1 - 0.9, '#faf6ee'); this.pbox(x0, y, z1 - 0.98, x1, y + 0.8, z1 - 0.9, o.trim); }
    for (let x = x0; x <= x1 + 0.1; x += 11) this.pbox(x - 0.18, 4.5, z1 - 2.05, x + 0.18, H + 0.9, z1 - 0.7, '#faf6ee');
    // round stair tower at one end, porte-cochere, sign
    const tx = o.flip ? x1 + 1.2 : x0 - 1.2; this.tpl(this.T.stairTower, tx, 0, z0 + 6, 0, 1, M_PROPBIG, null); this.collider(tx - 2.6, z0 + 3.4, tx + 2.6, z0 + 8.6, 34 * 0.8, { walk: false });
    this.pbox(b.cx - 7, 3.9, z1, b.cx + 7, 4.4, z1 + 7.5, '#faf6ee'); this.pbox(b.cx - 7.1, 4.4, z1, b.cx + 7.1, 4.55, z1 + 7.6, o.trim); this.collider(b.cx - 7, z1, b.cx + 7, z1 + 7.5, 4.5, { y0: 3.9 });
    for (const s of [-6, 6]) { this.pbox(b.cx + s - 0.2, 0, z1 + 6.6, b.cx + s + 0.2, 3.9, z1 + 7, o.trim); this.collider(b.cx + s - 0.25, z1 + 6.55, b.cx + s + 0.25, z1 + 7.05, 3.9); }
    for (const s of [-4, 0, 4]) this.sbox(b.cx + s - 0.5, 3.82, z1 + 3.3, b.cx + s + 0.5, 3.9, z1 + 4.3, 'lamp', '#ffe2b0'); this.lamps.push({ x: b.cx, y: 3.6, z: z1 + 4, small: true });
    const sw = 30; this.sign(o.sign, b.cx, H + 3.6, z1 - 3, 0, sw, sw * 110 / 760, '#ffffff', true); for (const s of [-10, 0, 10]) this.pbox(b.cx + s - 0.1, H, z1 - 3.12, b.cx + s + 0.1, H + 2.2, z1 - 2.95, '#777');
    this._roofClutter(x0 + 2, z0 + 2, x1 - 2, z0 + 8, H, rng, 6, false, this._hutAt([x0, z0, x1, z1 - 2], f, o.flip ? -1 : 1).keep);
    this._railCol(x0, z0, x1, z1 - 2, H);
    this._site('hotel', [x0 - 2, z0 - 2, x1 + 2, z1], 4.5, f, { name: o.name, tower: [x0, x1, z0, z1 - 2, H], want: [{ st: 'auto', ts: [0], tint: o.trim, name: o.name, roofY: H, floors: [{ id: 'planta', label: 'Planta 2', kind: 'hotel' }, { id: 'alta', label: `Planta ${o.floors}`, kind: 'hotel' }], hut: this._hutAt([x0, z0, x1, z1 - 2], f, o.flip ? -1 : 1) }] });
    // garden and pool behind
    this.gq(G_PLAZA, b.cx - 16, b.iz0 + 4, b.cx + 16, b.iz0 + 21, 0.012, 8, '#fff7ea'); this.gq(G_POOL, b.cx - 9, b.iz0 + 8, b.cx + 9, b.iz0 + 16, 0.03, 18);
    for (let k = 0; k < 6; k++) { const x = b.cx - 13 + k * 5.2; this.tpl(this.T.umbrellas[(k + o.floors) % this.T.umbrellas.length], x, 0, b.iz0 + 18.6, 0, 0.9); this.prbox(x + 1.3, 0.25, b.iz0 + 18.6, 0.35, 0.1, 0.95, 0, '#fdfbf4'); }
    for (const [x, z] of [[b.ix0 + 4, b.iz0 + 5], [b.ix1 - 4, b.iz0 + 6], [b.ix0 + 5, b.iz0 + 18], [b.ix1 - 5, b.iz0 + 19], [b.cx - 14, b.iz1 - 3], [b.cx + 14, b.iz1 - 3], [b.cx - 20, b.iz1 - 3.4], [b.cx + 20, b.iz1 - 3.4]]) { this.addPalm(x, z, rng); this.collider(x - 0.35, z - 0.35, x + 0.35, z + 0.35, 4, { walk: false }); }
  }

  _genSalinas(b, rng) {
    const kind = b.cell, x0 = b.ix0, x1 = b.ix1, z0 = b.iz0, z1 = b.iz1;
    if (kind === 'sea') { this._genDeco(b, rng); return; }
    if (kind === 'pans') {
      const pans = this._saltPans(x0, z0, x1, z1, 2, 2, rng, { wet: 0.95 });
      this._ropeFence([[x0 + 0.4, z0 + 0.4], [b.cx - 2, z0 + 0.4]]); this._ropeFence([[b.cx + 2, z0 + 0.4], [x1 - 0.4, z0 + 0.4], [x1 - 0.4, z1 - 0.4], [b.cx + 2, z1 - 0.4]]); this._ropeFence([[b.cx - 2, z1 - 0.4], [x0 + 0.4, z1 - 0.4], [x0 + 0.4, z0 + 0.4]]);
      for (const p of pans) {
        this._waders(p, rng, 1 + ((rng() * 4) | 0));
        for (let k = 0; k < 3; k++) if (rng() < 0.6) this._saltHeap(p[0] + 1.6 + k * 2.6, p[1] + 1.2, 1.1, 0.9, rng); // small harvest heaps along a dyke
      }
      if (b.lx0 === -480) this._windmill(b.cx, b.cz, Math.PI * 0.75); else if (b.lz0 === 640) this._windmill(b.cx, b.cz, Math.PI * 1.2);
      this.brkTpl('cart', this.T.saltCart, x1 - 5, 0, b.cz + 1.5, rng() * TAU);
      return;
    }
    if (kind === 'works') {
      // Salinera Punta Garza: hall, conveyor and three salt mountains
      this.gq(G_SALTLAND, x0, z0, x1, z1, 0, 16, '#fff8ee');
      this._nave([x0 + 30, z0 + 3, x1 - 3, z0 + 25], 'nz', rng, { h: 9.7, saw: true, tint: '#f4efe4', trim: '#35b3aa', sign: 's_salinera', name: 'Salinera Punta Garza', mural: 'mu_flamenco' });
      for (const [x, z, r, h] of [[x0 + 14, z1 - 14, 12, 9], [x0 + 33, z1 - 11, 9, 6.6], [x0 + 12, z0 + 14, 8, 5.6]]) this._saltHeap(x, z, r, h, rng);
      this.tpl(this.T.conveyor, x0 + 31, 0, z0 + 27, -Math.PI * 0.62, 1, M_PROPBIG);
      this.collider(x0 + 29.6, z0 + 25.6, x0 + 32.4, z0 + 28.4, 2.5, { walk: false });
      for (let k = 0; k < 3; k++) this.brkTpl('cart', this.T.saltCart, x0 + 44 + k * 4, 0, z1 - 6, 0.2 * k);
      for (let k = 0; k < 8; k++) { const x = x1 - 6 - (k % 4) * 1.7, z = z1 - 18 - ((k / 4) | 0) * 1.7; this.pbox(x - 0.7, 0, z - 0.7, x + 0.7, 1.1, z + 0.7, k % 3 ? '#f4f1ea' : '#9fd6d0'); }
      this.collider(x1 - 12, z1 - 20.5, x1 - 5.2, z1 - 17.2, 1.1);
      this.addLamp(x0 + 24, z0 + 2.5, 0, 'tower');
      const sp = this._sidewalkPoint(b, 'nx', 0.55); this.places.salinas = { ...sp, name: 'Las Salinas' };
      return;
    }
    if (kind === 'naves') {
      this.gq(G_APRON, x0, z0, x1, z1, 0, 16, '#efe6d8');
      const S = [['s_nave1', 'Talleres Salitre'], ['s_nave2', 'Hielos Pingüino'], ['s_nave3', 'Velas Levante'], ['s_nave4', 'Conservas Doña Sal'], ['s_nave5', 'Neumáticos Zurdo'], ['s_nave6', 'Rótulos Neón Paco']], MU = ['mu_avion', 'mu_flamenco', 'mu_medusa'];
      const n0 = (b.lx0 / 80 + 12 + (b.lz0 === 640 ? 3 : 0)) % 6, W = x1 - x0, m = x0 + W * (0.46 + rng() * 0.1), D = 22 + rng() * 3;
      const list = [[[x0 + 1, z0, m - 1.6, z0 + D], 'nz'], [[m + 1.6, z0, x1 - 1, z0 + D - 2], 'nz'], [[x0 + 1, z1 - D + 1, m - 1.6, z1], 'pz'], [[m + 1.6, z1 - D, x1 - 1, z1], 'pz']];
      list.forEach(([r, f], k) => {
        if (k === 3 && rng() < 0.4) { // open yard: boats and pallets waiting for repair
          this.tpl(this.T.yacht, (r[0] + r[2]) / 2, 1.0, (r[1] + r[3]) / 2, Math.PI / 2); this.collider((r[0] + r[2]) / 2 - 7, (r[1] + r[3]) / 2 - 2, (r[0] + r[2]) / 2 + 7, (r[1] + r[3]) / 2 + 2, 3.4);
          for (let q = -4; q <= 4; q += 4) this.pbox((r[0] + r[2]) / 2 + q - 0.3, 0, (r[1] + r[3]) / 2 - 1.8, (r[0] + r[2]) / 2 + q + 0.3, 0.6, (r[1] + r[3]) / 2 + 1.8, '#8a5a30');
          return;
        }
        if (k === 2 && b.lx0 === 160) { this._workshop([r[0], r[1], r[2], r[3] - 1], f, 'taller3', { name: 'Taller Salmuera', sign: 's_salmuera', tint: '#eef0e6', trim: '#f0a030', base: '#1f8f8a', rng }); return; }
        const s = S[(n0 + k * 2 + (k > 2 ? 1 : 0)) % 6]; this._nave(r, f, rng, { sign: s[0], name: s[1], mural: MU[(n0 + k) % 3] });
      });
      for (let k = 0; k < 7; k++) { const x = lerp(x0 + 3, x1 - 3, rng()), z = b.cz + (rng() - 0.5) * 5; if (rng() < 0.5) this.pbox(x - 0.6, 0, z - 0.6, x + 0.6, 0.15 + rng() * 0.9, z + 0.6, rng() < 0.5 ? '#b98550' : '#9fd6d0'); else this.tpl(this.T.bush, x, 0, z, rng() * TAU, 0.6, M_FOL); }
      return;
    }
    if (kind === 'flats') {
      this.gq(G_PAVER, x0, z0, x1, z1, 0, 4, '#f7efe4');
      const { lots, court } = this._perimeterLots(b, 17, 11, 17, rng);
      for (const l of lots) this._salFlat(l, rng, { shop: !!b.main[l.front] || rng() < 0.3, floors: b.main[l.front] ? 3 + ((rng() * 2) | 0) : undefined });
      if (court) {
        this.gq(G_SALTLAND, court.x0, court.z0, court.x1, court.z1, 0.012, 16);
        for (let k = 0; k < 4; k++) { const x = lerp(court.x0 + 3, court.x1 - 3, rng()), z = lerp(court.z0 + 3, court.z1 - 3, rng()); if (rng() < 0.5) this.addPalm(x, z, rng, 0.8); else this.addTree(x, z, rng, 0.8); }
        // washing lines
        for (let k = 0; k < 2; k++) { const z = lerp(court.z0 + 3, court.z1 - 3, 0.3 + k * 0.4), xa = court.x0 + 4, xb = Math.min(court.x1 - 4, xa + 9); for (const x of [xa, xb]) this.pbox(x - 0.05, 0, z - 0.05, x + 0.05, 2, z + 0.05, '#777'); this.pbox(xa, 1.92, z - 0.01, xb, 1.95, z + 0.01, '#ddd'); for (let q = xa + 0.6; q < xb - 1; q += 1.1) this.pbox(q, 1.1 + rng() * 0.3, z - 0.02, q + 0.8, 1.92, z + 0.02, ['#ffffff', '#ff9ec4', '#7fd0c8', '#ffd27a', '#8fb8e8'][(rng() * 5) | 0]); }
      }
      return;
    }
    if (kind === 'plaza') {
      // Plaza de la Sal: halite cubes rising from a shallow brine pool
      this.gq(G_PLAZA, x0, z0, x1, z1, 0, 8, '#fff6e8');
      const cx = b.cx, cz = b.cz, B = this.B(M_GROUND, 0, 0);
      B.t = G_BRINE; B.color('#8fd6cf'); B.quad(cx - 9, 0.012, cz + 9, cx + 9, 0.012, cz + 9, cx + 9, 0.012, cz - 9, cx - 9, 0.012, cz - 9, 0, 0, 1, 1);
      for (const [a, c, d, e] of [[-10, -10, 10, -9], [-10, 9, 10, 10], [-10, -9, -9, 9], [9, -9, 10, 9]]) { this.pbox(cx + a, 0, cz + c, cx + d, 0.42, cz + e, '#f4efe4'); this.collider(cx + a, cz + c, cx + d, cz + e, 0.42); }
      this.tpl(this.T.halite, cx, 0, cz, 0.35, 1, M_PROPBIG); this.collider(cx - 3, cz - 3, cx + 3, cz + 3, 6, { walk: false });
      for (const s of [-1, 1]) for (const t of [-1, 1]) this.sbox(cx + s * 4.5 - 0.15, 0, cz + t * 4.5 - 0.15, cx + s * 4.5 + 0.15, 0.1, cz + t * 4.5 + 0.15, 'white', '#ff9ec4');
      this.lamps.push({ x: cx, y: 1, z: cz, small: true, col: '#ff9ec4', pool: 12 });
      for (let k = 0; k < 10; k++) { const a = k / 10 * TAU + 0.31; const x = cx + Math.cos(a) * 21, z = cz + Math.sin(a) * 21; if (Math.abs(z - cz) > 27) continue; this.addPalm(x, z, rng); this.collider(x - 0.35, z - 0.35, x + 0.35, z + 0.35, 4, { walk: false }); }
      for (let k = 0; k < 8; k++) { const a = (k + 0.5) / 8 * TAU, s = Math.sin(a), c = Math.cos(a); this.brkTpl('bench', this.T.bench, cx + c * 14.5, 0, cz + s * 14.5, Math.atan2(c, s)); }
      for (const [px, pz, w, d] of [[x0 + 9, z0 + 5, 7, 2.2], [x1 - 9, z0 + 5, 7, 2.2], [x0 + 5, cz, 2.2, 8], [x1 - 5, cz, 2.2, 8], [cx, z1 - 5, 8, 2.2], [cx, z0 + 5, 6, 2.2]]) {
        this.pbox(px - w, 0, pz - d, px + w, 0.5, pz + d, '#f4efe4'); this.gq(G_DIRT, px - w + 0.3, pz - d + 0.3, px + w - 0.3, pz + d - 0.3, 0.52, 6); this.collider(px - w, pz - d, px + w, pz + d, 0.5);
        for (let k = 0; k < 5; k++) { const x = lerp(px - w + 1, px + w - 1, w > d ? (k + 0.5) / 5 : rng()), z = lerp(pz - d + 1, pz + d - 1, w > d ? rng() : (k + 0.5) / 5); if (k % 2) this.addTree(x, z, rng, 0.75); else this.tpl(rng() < 0.6 ? this.T.flowerBush : this.T.bush, x, 0.4, z, rng() * TAU, 0.9, M_FOL); }
      }
      for (const c of [[x0 + 3, z0 + 3], [x1 - 3, z0 + 3], [x0 + 3, z1 - 3], [x1 - 3, z1 - 3]]) this.addLamp(c[0], c[1], 0, 'park');
      for (const [kx, idx] of [[x0 + 6, 1], [x1 - 11, 6]]) {
        this.prism(kx, z1 - 9, kx + 5, z1 - 5, 0, 3, FS.shop, '#ffffff', { roof: T_ROOF_CONC, th: 3, shopCell: idx === 1 ? SHOP_CELL_FORCE.kiosk : SHOP_CELL_FORCE.icecream }); this.collider(kx, z1 - 9, kx + 5, z1 - 5, 3);
        this.awning(kx + 2.5, 3, z1 - 4.98, 0, 5, 1.2, idx); this._site('kiosk', [kx, z1 - 9, kx + 5, z1 - 5], 3, 'pz', { want: [{ st: 'kiosk', cell: idx === 1 ? SHOP_CELL_FORCE.kiosk : SHOP_CELL_FORCE.icecream, fronts: ['px', 'nx', 'nz'], ts: [0], tint: idx === 1 ? '#1d5fa8' : '#2de2e6' }] });
      }
      return;
    }
    if (kind === 'rental' || kind === 'parking') {
      this.gq(G_ASPH, x0, z0, x1, z1, 0, 8);
      const rows = [[z0 + 6, 0], [z0 + 23, Math.PI], [z0 + 31, 0], [z1 - 8, Math.PI]];
      const xe = kind === 'rental' ? x1 - 22 : x1 - 3;
      for (const [z, h] of rows) for (let x = x0 + 4; x < xe; x += 3) {
        this.gq(G_PAINT, x - 1.56, z - 2.6, x - 1.44, z + 2.6, 0.045, 4);
        const post = kind === 'parking' && z < z0 + 10 && [1.2, 12.3].some((q) => Math.abs(((x - x0 - 3 - q + 14.5 * 9) % 14.5 + 7.25) % 14.5 - 7.25) < 1.6); // canopy post in the way
        if (rng() < 0.8 && !post) this.parkingSpots.push({ x, z, heading: h, fill: kind === 'rental' ? 0.8 : 0.5, narrow: true });
      }
      if (kind === 'parking') { // solar canopies over the middle rows
        for (const zc of [z0 + 6, z0 + 27]) for (let x = x0 + 3; x < x1 - 12; x += 14.5) {
          const w = zc < z0 + 10 ? 3 : 7; this._plate([x, 2.9, zc + w], [x + 13.5, 2.9, zc + w], [x + 13.5, 3.7, zc - w], [x, 3.7, zc - w], '#24405e', '#e9e4d8');
          for (const px of [x + 1.2, x + 12.3]) { this.pbox(px - 0.12, 0, zc - 0.12, px + 0.12, 3.3, zc + 0.12, '#35b3aa'); this.collider(px - 0.15, zc - 0.15, px + 0.15, zc + 0.15, 3.3); }
          this.sbox(x + 6.3, 3.15, zc - 0.1, x + 7.2, 3.22, zc + 0.1, 'lamp', '#fff1d6');
        }
        this.pbox(x1 - 4.2, 0, z1 - 2.2, x1 - 3.8, 9, z1 - 1.8, '#e9e4d8'); this.collider(x1 - 4.3, z1 - 2.3, x1 - 3.7, z1 - 1.7, 9, { walk: false }); this.sign('s_parking', x1 - 4, 10.2, z1 - 2, 0, 3.4, 3.4, '#ffffff', true);
        this.pbox(x1 - 9, 0, b.cz - 1.2, x1 - 6, 2.6, b.cz + 1.2, '#f4efe4'); this.pbox(x1 - 9.3, 2.6, b.cz - 1.5, x1 - 5.7, 2.8, b.cz + 1.5, '#35b3aa'); this.collider(x1 - 9, b.cz - 1.2, x1 - 6, b.cz + 1.2, 2.8);
      } else {
        const r = [x1 - 18, z1 - 16, x1 - 3, z1 - 5]; this.prism(...r, 0, 4.5, FS.shop, '#ffffff', { roof: T_ROOF_CONC, shopCell: SHOP_CELL_FORCE.lobby }); this.collider(...r, 4.8);
        this.pbox(r[0] - 1.4, 4.4, r[1] - 1.4, r[2] + 1.4, 4.8, r[3] + 1.8, '#ffb347'); this.sign('s_rental', (r[0] + r[2]) / 2, 5.95, r[3] + 1.2, 0, 13, 13 * 120 / 640, '#ffffff', true); this._site('office', r, 4.5, 'pz', { name: 'Sol y Rueda', want: [{ st: 'auto', ts: [0], name: 'Sol y Rueda', tint: '#ffb347', hours: [7, 23] }] });
        // pennant lines
        for (const z of [z0 + 14.5, z1 - 1.2]) for (let x = x0 + 2; x < x1 - 24; x += 12) { this.pbox(x - 0.05, 0, z - 0.05, x + 0.05, 5, z + 0.05, '#ddd'); for (let q = 1; q < 11; q++) { const y = 4.9 - Math.sin(q / 11 * Math.PI) * 0.9; const Bp = this.B(M_PROP, x + q, z); Bp.color(['#ffb347', '#35b3aa', '#ff5f6d'][q % 3]); const i = Bp.v(x + q - 0.35, y, z, 0, 0, 1); Bp.v(x + q, y - 0.7, z, 0, 0, 1); Bp.v(x + q + 0.35, y, z, 0, 0, 1); Bp.tri(i, i + 1, i + 2); } }
      }
      this.addLamp(x0 + 2, b.cz, Math.PI / 2, 'tower');
      return;
    }
    if (kind === 'motel') {
      // Motel Salitre: two wings of coral doors around a forecourt with a kidney of palms
      this.gq(G_ASPH, x0, z0, x1, z1, 0, 8, '#fff4ea');
      const A = [x0 + 2, z0 + 2, x1 - 2, z0 + 13], C = [x0 + 2, z0 + 13, x0 + 13, z1 - 8];
      for (const r of [A, C]) { this.prism(...r, 0, 6.4, FS.apt, '#fff2e2', { roof: T_ROOF_GRAVEL }); this._parapet(...r, 6.4, '#e8836b', 0.6, 0.25); this.collider(...r, 6.4); this._railCol(...r, 6.4, 0.6, 0.25); }
      this.pbox(A[0], 3.1, A[3], A[2], 3.28, A[3] + 1.7, '#fdfbf4'); this.pbox(C[2], 3.1, C[1], C[2] + 1.7, 3.28, C[3], '#fdfbf4');
      for (let x = C[2] + 3; x < A[2]; x += 5.6) { this.pbox(x - 0.07, 0, A[3] + 1.55, x + 0.07, 6.4, A[3] + 1.69, '#35b3aa'); this.sbox(x - 0.15, 2.95, A[3] + 0.8, x + 0.15, 3.05, A[3] + 1.1, 'lamp', '#ffb066'); } this.pbox(C[2] + 1.7, 3.28, A[3] + 1.6, A[2], 4.1, A[3] + 1.68, '#35b3aa');
      for (let z = C[1] + 5; z < C[3]; z += 5.6) this.pbox(C[2] + 1.55, 0, z - 0.07, C[2] + 1.69, 6.4, z + 0.07, '#35b3aa'); this.pbox(C[2] + 1.6, 3.28, C[1] + 1.7, C[2] + 1.68, 4.1, C[3], '#35b3aa');
      this.gq(G_PLAZA, x1 - 26, z1 - 24, x1 - 4, z1 - 8, 0.012, 8); this.gq(G_POOL, x1 - 23, z1 - 21, x1 - 8, z1 - 12, 0.03, 15);
      for (let k = 0; k < 6; k++) { const x = C[2] + 6 + k * 4.1; this.gq(G_PAINT, x - 0.06, A[3] + 2.4, x + 0.06, A[3] + 7.4, 0.045, 4); this.parkingSpots.push({ x: x + 2, z: A[3] + 5, heading: Math.PI, fill: 0.6, narrow: true }); }
      const px = x1 - 5, pz = z1 - 4; this.pbox(px - 0.3, 0, pz - 0.3, px + 0.3, 12.6, pz + 0.3, '#35b3aa'); this.pbox(px - 2.3, 0, pz - 0.2, px - 2, 12.6, pz + 0.2, '#e8836b'); this.collider(px - 2.4, pz - 0.35, px + 0.35, pz + 0.35, 12, { walk: false });
      this.sign('c_salitre', px - 3, 10.7, pz + 0.4, 0, 13, 13 * 110 / 380, '#ffffff', true); this.sign('n_open', px - 1, 8.1, pz + 0.4, 0, 3, 0.9, '#ffffff', true);
      for (const [x, z] of [[x1 - 28, z1 - 6], [x1 - 15, z1 - 6], [x1 - 27, z1 - 22]]) this.addPalm(x, z, rng);
      this._site('motel', A, 6.4, 'pz', { name: 'Motel Salitre', want: [{ st: 'motel', name: 'Motel Salitre', ts: [1.6, 4.8, 8], num: 1 }] }); this._site('motel', C, 6.4, 'px', { name: 'Motel Salitre', want: [{ st: 'motel', kind: 'piso', name: 'Motel Salitre, habitación 12', ts: [-1.6, 1.6, 4.8], num: 12 }] });
      return;
    }
    if (kind === 'hotel') { this._salHotel(b, rng, b.lx0 < 0 ? { sign: 'c_hgarza', name: 'Hotel Punta Garza', floors: 6, tint: '#f7f1e4', trim: '#35b3aa' } : { sign: 'c_escala', name: 'Hotel Escala', floors: 4, tint: '#f8e2d6', trim: '#e8836b', flip: true }); return; }
    if (kind === 'club') this._genClubSite(b, rng);
  }

  // Shell and site of La Medusa Eléctrica (layout.CLUB): the old salt warehouse nº 1 with a rippling glass-block front.
  // The neon jellyfish, its tentacle canopy, the queue and the door staff belong to club.js.
  _genClubSite(b, rng) {
    const [x0, x1, z0, z1] = CLUB.building, H = CLUB.h, D = CLUB.door, F = CLUB.forecourt;
    this.gq(G_APRON, b.ix0, b.iz0, F[0], b.iz1, 0, 16, '#efe6d8'); this.gq(G_PLAZA, F[0], b.iz0, b.ix1, b.iz1, 0, 8, '#e9ddf0');
    this.prism(x0, z0, x1 - 1, z1, 0, H, FS.lime, '#f6f2ea', { roof: false, vo: 0.05 });
    this.collider(x0, z0, x1, z1, H); { const B = this.B(M_BUILD, x0 + 9, z0 + 9); B.t = T_ROOF_CONC; B.color('#fbf8f0'); B.hquad(x0, z0, x1 - 1, z1, H - 0.03, 16); } // the cornice alone is not drawn from far away
    // lime-washed buttresses on the long side and the back walls, cornice, old painted name
    for (let z = z0; z <= z1 + 0.1; z += 7.33) this.pbox(x0 - 0.5, 0, Math.min(z1 - 0.9, Math.max(z0, z - 0.45)), x0, H - 1.4, Math.min(z1, Math.max(z0 + 0.9, z + 0.45)), '#ece6da');
    for (const z of [z0 - 0.5, z1]) for (let x = x0 + 0.2; x < x1 - 6; x += 7) { if (z < z0 && Math.abs(x + 0.45 - CLUB.back.x) < 2.6) continue; this.pbox(x, 0, z, x + 0.9, H - 1.4, z + 0.5, '#ece6da'); }
    this.pbox(x0 - 0.35, H - 0.7, z0 - 0.35, x1 - 0.2, H, z1 + 0.35, '#fbf8f0'); this.pbox(x0 - 0.2, H - 1.15, z0 - 0.2, x1 - 0.3, H - 0.95, z1 + 0.2, '#35b3aa');
    this.sign('mu_salt', (x0 + x1) / 2 + 2, 6.2, z1 + 0.04, 0, 13, 13 / 2.4); this.sign('mu_salt', x0 - 0.04, 6.4, (z0 + z1) / 2 - 3.6, -Math.PI / 2, 6.4, 6.4 / 2.4);
    // stepped gable towards the boulevard with room for the jellyfish (9 m over the door)
    this.pbox(x1 - 1.4, H, D.z - 9, x1 - 0.4, H + 2.2, D.z + 9, '#f6f2ea'); this.pbox(x1 - 1.4, H + 2.2, D.z - 5.5, x1 - 0.4, H + 4.0, D.z + 5.5, '#f6f2ea'); this.pbox(x1 - 1.45, H + 4.0, D.z - 5.6, x1 - 0.35, H + 4.2, D.z + 5.6, '#35b3aa');
    // the front: vertical waves of glass block, lit from behind at night; a dark portal in the middle
    const B = this.B(M_SIGN, x1, D.z), r = this.signRects.glassblk, N = 44, y0 = 0.5, y1 = H - 1.2, wave = (z) => x1 - 0.5 + Math.sin((z - z0) * 1.43) * 0.42;
    const seg = (za, zb, ya, yb) => {
      const n = Math.max(1, Math.round((zb - za) / ((z1 - z0) / N / 2)));
      for (let k = 0; k < n; k++) {
        const a = lerp(za, zb, k / n), c = lerp(za, zb, (k + 1) / n), xa = wave(a), xc = wave(c), s = 0.5 + 0.5 * Math.sin(a * 0.31 + 1.1), U = (z) => { const t = ((z - z0) / 4) % 1; return r[0] + (r[2] - r[0]) * (0.002 + 0.996 * t); };
        let ua = U(a), uc = U(c); if (uc < ua) uc = r[2];
        const col = _c.set('#ff5aa8').lerp(new THREE.Color('#35dfe8'), s).lerp(new THREE.Color('#ffffff'), 0.12); B.r = Math.round(col.r * 255); B.g = Math.round(col.g * 255); B.b = Math.round(col.b * 255);
        const ym = (y0 + y1) / 2, V = (y, base) => r[1] + (r[3] - r[1]) * ((y - base) / (ym - y0));
        for (const [q0, q1, base] of [[ya, Math.min(yb, ym), y0], [Math.max(ya, ym), yb, ym]]) if (q1 > q0) B.quad(xc, q0, c, xa, q0, a, xa, q1, a, xc, q1, c, uc, V(q0, base), ua, V(q1, base));
      }
    };
    const pz0 = D.z - 3.4, pz1 = D.z + 3.4, pt = 4.6; seg(z0 + 0.6, pz0, y0, y1); seg(pz1, z1 - 0.6, y0, y1); seg(pz0, pz1, pt, y1);
    this.pbox(x1 - 1, 0, z0, x1 - 0.02, y0, pz0, '#d9d2c4'); this.pbox(x1 - 1, 0, pz1, x1 - 0.02, y0, z1, '#d9d2c4'); this.pbox(x1 - 1, 0, z0, x1 - 0.02, H, z0 + 0.6, '#f6f2ea'); this.pbox(x1 - 1, 0, z1 - 0.6, x1 - 0.02, H, z1, '#f6f2ea');
    this.pbox(x1 - 0.9, 0, pz0, x1, pt, pz0 + 1.2, '#241a38'); this.pbox(x1 - 0.9, 0, pz1 - 1.2, x1, pt, pz1, '#241a38'); this.pbox(x1 - 0.9, 3.2, pz0 + 1.2, x1, pt, pz1 - 1.2, '#241a38'); this.pbox(x1 - 0.55, 0, pz0 + 1.2, x1 - 0.45, 3.2, pz1 - 1.2, '#120c20');
    for (const z of [pz0, pz1]) this._neonLine(x1 + 0.02, 0.1, z, x1 + 0.02, pt, z, '#ff3d8b', 0.05); this._neonLine(x1 + 0.02, pt, pz0, x1 + 0.02, pt, pz1, '#2de2e6', 0.05);
    // artists' door in the alley
    const K = CLUB.back; this.pbox(K.x - 1, 0, K.z - 0.12, K.x + 1, 2.5, K.z + 0.02, '#35b3aa'); this.pbox(K.x - 0.75, 0, K.z - 0.16, K.x + 0.75, 2.25, K.z, '#5a2340'); this.pbox(K.x - 1.3, 2.7, K.z - 1.2, K.x + 1.3, 2.82, K.z, '#fbf8f0');
    this.sbox(K.x - 0.2, 2.56, K.z - 0.4, K.x + 0.2, 2.66, K.z - 0.2, 'lamp', '#ff9ec4'); this.lamps.push({ x: K.x, y: 2.5, z: K.z - 0.8, small: true, col: '#ff9ec4' });
    for (const [bx, bz, w, c] of [[336, 654.4, 1.1, '#2e6b4e'], [340, 654.6, 0.9, '#2e6b4e'], [355.5, 654.2, 0.8, '#b98550'], [357.4, 654.3, 0.7, '#b98550']]) { this.pbox(bx - w, 0, bz - 0.7, bx + w, 1.25, bz + 0.7, c); this.collider(bx - w, bz - 0.7, bx + w, bz + 0.7, 1.25); }
    // palm forecourt, uplights, low salt-white planters; the lane to the door stays free
    for (const z of [659.5, 666.5, 689.5, 696.5]) { this.addPalm(367.5, z, rng, 0.95); this.collider(366.6, z - 0.9, 368.4, z + 0.9, 0.6); this.pbox(366.6, 0, z - 0.9, 368.4, 0.6, z + 0.9, '#f4efe4'); this.sbox(368.42, 0.1, z - 0.3, 368.5, 0.3, z + 0.3, 'white', '#b46bff'); this.lamps.push({ x: 367.5, y: 1, z, small: true, col: '#b46bff', pool: 7 }); }
    for (let z = 672; z <= 684; z += 2.4) for (const x of [363.6, 371.4]) this.sbox(x - 0.12, 0, z - 0.12, x + 0.12, 0.06, z + 0.12, 'white', z % 4.8 < 2.4 ? '#ff3d8b' : '#2de2e6');
    this.places.club = { x: 369.8, z: D.z, name: CLUB.name, heading: Math.PI / 2 };
    this.places.clubBack = { x: K.x, z: K.z - 2.2, name: CLUB.name + ': camerinos', heading: K.heading };
    this._site('club', [x0, z0, x1, z1], H, 'px', { name: CLUB.name, want: [{ st: 'club', id: 'club', at: CLUB.door, hours: [20, 6] }, { st: 'stage', id: 'clubBack', at: CLUB.back }] });
  }

  // ------------------------------------------------------------------------- Aeropuerto Punta Garza
  // everything paved for aircraft, as [x0, x1, z0, z1] (raster class 8)
  _tarmacRects() {
    const A = AIRPORT, R = A.runway, T = A.taxiway, H = A.heliport, hw = R.width / 2;
    return [
      [R.x0 - 12, R.x1, R.z - hw, R.z + hw], A.seaPlatform, [T.x0, T.x1, T.z - T.width / 2, T.z + T.width / 2],
      ...A.connectors.map((x) => [x - 10, Math.min(x + 10, 392), T.z + 10, R.z - hw]), A.apron, A.hangarApron, ...A.hangars.map((h) => h.rect),
      [-248, A.apron[0], 900, 936], [-140, 60, 796, A.apron[2]], [H[0] + 2, H[1] - 2, 776, 828], [326, 342, 828, T.z - 10], [A.gate.x - 7, A.gate.x + 7, 733, 812], [A.apron[1], A.gate.x + 7, 800, 812],
    ];
  }
  // chain fence: posts, rails and thin wires along axis-aligned points
  _fence(pts, h = 2.2) {
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, az] = pts[i], [bx, bz] = pts[i + 1], x0 = Math.min(ax, bx), x1 = Math.max(ax, bx), z0 = Math.min(az, bz), z1 = Math.max(az, bz), alongX = x1 - x0 > z1 - z0, L = Math.max(x1 - x0, z1 - z0), n = Math.max(1, Math.round(L / 4));
      for (let k = 0; k <= n; k++) { const x = lerp(x0, x1, k / n), z = lerp(z0, z1, k / n); this.pbox(x - 0.05, 0, z - 0.05, x + 0.05, h, z + 0.05, '#dfe5e4'); }
      for (let k = 0; k < L; k += 32) {
        const e = Math.min(L, k + 32);
        for (let y = 0.12; y < h; y += (h - 0.2) / 7) { const t = y < 0.2 || y > h - 0.35 ? 0.035 : 0.012, c = t > 0.02 ? '#cfd7d6' : '#b4bdbd'; if (alongX) this.pbox(x0 + k, y, z0 - t, x0 + e, y + t * 1.6, z0 + t, c); else this.pbox(x0 - t, y, z0 + k, x0 + t, y + t * 1.6, z0 + e, c); }
      }
      this.collider(x0 - 0.06, z0 - 0.06, x1 + 0.06, z1 + 0.06, h, { walk: false });
    }
  }
  // paint on the tarmac: a rectangle, 6 cm above it
  _pt(x0, z0, x1, z1, tint = '#ffffff', y = 0.06) { this.gq(G_PAINT, Math.min(x0, x1), Math.min(z0, z1), Math.max(x0, x1), Math.max(z0, z1), y, 4, tint); }
  // airfield light: small lens plus a halo that carries far (dawn to dusk only)
  _afl(x, z, hex, o = {}) { const y = o.y ?? 0.18, s = o.s ?? 0.075; this.sbox(x - s, y - s, z - s, x + s, y + s, z + s, 'white', hex); const l = { x, y: y + 0.12, z, small: true, col: hex, pool: o.pool ?? 0, far: o.far ?? 2.1, size: o.size ?? 0.85 }; this.lamps.push(l); return this.lamps.length - 1; }

  _genAirportBlock(b, rng) {
    if (b.zone !== 'airLoop') return; // the kerbs only carry sidewalk and furniture; their ground belongs to _genAirport
    const A = AIRPORT, x0 = b.ix0, x1 = b.ix1, z0 = b.iz0, z1 = b.iz1, C = A.aeroclub.rect;
    this._tiles([x0, x1, z0, z1], [G_DRYGRASS, 12, '#fff8e6'], [
      [x0, C[1] + 14, z0, C[3] + 16, G_PLAZA, 8, '#fff6e8'], [-352, -300, z0, 768, G_ASPH, 8], [-388, -300, 772, 790, G_ASPH, 8], [-312, -300, 760, 780, G_ASPH, 8],
      [-290, x1, z0, z1, G_APRON, 16, '#e9e2d4'], [x0, -300, 852, z1, G_SALTLAND, 16],
    ]);
    this._genAeroclub(rng);
    // car park of the aeroclub
    for (let k = 0; k < 9; k++) { const x = -349 + k * 5; this.gq(G_PAINT, x - 0.06, 750, x + 0.06, 756, 0.045, 4); if (k < 8) this.parkingSpots.push({ x: x + 2.5, z: 753, heading: 0, fill: 0.5, narrow: true }); }
    // boneyard: the field's retired crop duster on a pylon, and a glider trailer row
    this.tpl(this.T.oldPlane, -331, 5.2, 742, -Math.PI / 2 - 0.35, 1, M_PROPBIG); this.pbox(-331.3, 0, 741.6, -330.7, 5, 742.4, '#e9e4d8'); this.collider(-331.4, 741.5, -330.6, 742.5, 5, { walk: false }); this.sbox(-333, 0, 739.6, -332.6, 0.2, 740, 'white', '#ffd9a0');
    // maintenance and school sheds on the east side
    this._nave([-286, 738, x1 - 2, 762], 'nz', rng, { h: 7.3, saw: true, tint: '#eef0ea', sign: 's_escuela', name: 'Escuela de vuelo', mural: 'mu_avion' });
    this._nave([-284, 806, x1 - 6, 836], 'px', rng, { h: 7.3, saw: false, tint: '#e4ddd0', sign: 's_nave6', name: 'Rótulos Neón Paco', mural: 'mu_medusa' });
    for (let k = 0; k < 6; k++) { const z = 773 + k * 5; this.gq(G_PAINT, -262, z - 0.06, -256, z + 0.06, 0.045, 4); if (k < 5) this.parkingSpots.push({ x: -259, z: z + 2.5, heading: Math.PI / 2, fill: 0.45, narrow: true }); }
    // orchard of tamarisks and palms in the middle
    for (let k = 0; k < 26; k++) { const x = lerp(x0 + 5, -304, rng()), z = lerp(796, 848, rng()); if (rng() < 0.35) this.addPalm(x, z, rng); else this.addTree(x, z, rng, 1.05); this.collider(x - 0.35, z - 0.35, x + 0.35, z + 0.35, 4, { walk: false }); }
    const pans = this._saltPans(x0 + 2, 854, -302, z1 - 1.5, 4, 1, rng, { wet: 0.9 }); for (const p of pans) this._waders(p, rng, 2);
    this._ropeFence([[x0 + 1, 852.5], [-301, 852.5]]);
  }

  // Aeroclub Garza: a small streamline clubhouse like a beached ship
  _genAeroclub(rng) {
    const A = AIRPORT.aeroclub, [x0, x1, z0, z1] = A.rect, H = A.h, D = A.door, W = '#fbf7ee', T = '#35b3aa';
    this.prism(x0, z0, x1, z1, 0, H, FS.lime, W, { roof: T_ROOF_CONC, vo: 0.05 }); this.collider(x0, z0, x1, z1, H);
    for (const y of [1.0, 3.35, 3.75]) this.pbox(x0 - 0.06, y, z0 - 0.06, x1 + 0.06, y + 0.16, z1 + 0.06, y < 3 ? '#e8836b' : T);
    // ribbon window (glass strip) broken at the door, portholes at the ends
    const g = (a, b, z, rot) => this.sign('winstrip', (a + b) / 2, 2.35, z, rot, b - a, 1.5);
    g(x0 + 5, D.x - 1.8, z0 - 0.08, Math.PI); g(D.x + 1.8, x1 - 5, z0 - 0.08, Math.PI); g(x0 + 3, x1 - 3, z1 + 0.08, 0);
    for (const x of [x0 + 1.6, x0 + 3.4, x1 - 3.4, x1 - 1.6]) this.sign('porthole', x, 2.35, z0 - 0.07, Math.PI, 1.2, 1.2);
    this.pbox(D.x - 0.95, 0, z0 - 0.1, D.x + 0.95, 2.6, z0 + 0.02, T); this.pbox(D.x - 0.7, 0, z0 - 0.14, D.x + 0.7, 2.35, z0, '#7a4a2a');
    this.pbox(D.x - 4.5, 3.0, z0 - 2.4, D.x + 4.5, 3.2, z0 + 0.1, W); this.pbox(D.x - 4.55, 3.2, z0 - 2.45, D.x + 4.55, 3.32, z0, '#e8836b'); this.collider(D.x - 4.5, z0 - 2.4, D.x + 4.5, z0, 3.3, { y0: 3 });
    this.sbox(D.x - 0.6, 2.92, z0 - 1.4, D.x + 0.6, 3.0, z0 - 1.1, 'lamp', '#ffe2b0'); this.lamps.push({ x: D.x, y: 2.8, z: z0 - 1.2, small: true });
    // bridge deck on the roof with rails, mast and flags
    this.prism(x0 + 5, z0 + 4, x0 + 14, z1 - 4, H, H + 2.9, FS.hall, '#ffffff', { roof: T_ROOF_CONC, th: 11, tw: 9 }); this.collider(x0 + 5, z0 + 4, x0 + 14, z1 - 4, H + 3.1, { y0: H }); this.pbox(x0 + 4.4, H + 2.9, z0 + 3.4, x0 + 14.6, H + 3.1, z1 - 3.4, W);
    for (const y of [0.45, 0.9]) { this.pbox(x0, H + y, z0, x1, H + y + 0.05, z0 + 0.05, '#ffffff'); this.pbox(x0, H + y, z1 - 0.05, x1, H + y + 0.05, z1, '#ffffff'); this.pbox(x0, H + y, z0, x0 + 0.05, H + y + 0.05, z1, '#ffffff'); this.pbox(x1 - 0.05, H + y, z0, x1, H + y + 0.05, z1, '#ffffff'); }
    for (let x = x0; x <= x1; x += 4) for (const z of [z0 + 0.03, z1 - 0.03]) this.pbox(x - 0.03, H, z - 0.03, x + 0.03, H + 0.95, z + 0.03, '#ffffff');
    this.sign('c_aeroclub', x1 - 6.6, H + 1.35, z0 + 0.6, Math.PI, 11.6, 11.6 * 110 / 500, '#ffffff', true);
    const mx = x0 + 9.5, mz = (z0 + z1) / 2; this.pbox(mx - 0.08, H + 3.1, mz - 0.08, mx + 0.08, H + 9, mz + 0.08, '#e9e4d8'); ['#e8836b', '#ffd23f', '#35b3aa'].forEach((c, k) => this.prbox(mx + 0.85, H + 7.9 - k * 1.1, mz, 0.8, 0.7, 0.03, 0, c));
    // terrace towards the pans and the runway
    for (let k = 0; k < 5; k++) { const x = x0 + 3 + k * 5.4, z = z1 + 5 + (k % 2) * 3; this.brkTpl('umbrella', this.T.umbrellas[(k * 2) % this.T.umbrellas.length], x, 0, z, 0, 0.95); this.brkTpl('table', this.T.cafeSet, x, 0, z, k, 1, M_PROP, [0.55, 0.85, 0.9]); }
    this._ropeFence([[x0, z1 + 12.5], [x1 + 10, z1 + 12.5]]);
    this.tpl(this.T.propeller, x1 + 5, 0, z0 + 2, 0.4, 1, M_PROP); this.collider(x1 + 4.4, z0 + 1.4, x1 + 5.6, z0 + 2.6, 1, { walk: false });
    this._site('aeroclub', [x0, z0, x1, z1], H, 'nz', { name: 'Aeroclub Garza', want: [{ st: 'aero', id: 'aeroclub', at: D }] });
    this.places.aeroclub = { x: D.x, z: z0 - 3.4, name: 'Aeroclub Garza', heading: D.heading };
  }

  _genAirport() {
    const A = AIRPORT, R = A.runway, T = A.taxiway, P = this.places, rng = makeRng(0xa1f0), hw = R.width / 2, rz0 = R.z - hw, rz1 = R.z + hw, tz0 = T.z - T.width / 2, tz1 = T.z + T.width / 2;
    const [ax0, ax1, az0, az1] = A.apron, [bx0, , , bz1] = A.rect, TR = A.terminal.rect;
    // ---- ground (z 729..1100), one tiling without overlaps
    const G0 = [G_DRYGRASS, 12, '#ffffff'], asph = [G_ASPH, 8, '#d9d9d9'], apr = [G_APRON, 16, '#ffffff'], salt = [G_SALTLAND, 16, '#ffffff'];
    this._tiles([CX0, PROM_X0, 729, BZ1], G0, [
      [CX0, bx0, 729, BZ1, null], [CX0, PROM_X0, bz1 + 1, BZ1, null], // salt pans, see below
      [-550, -406, 729, 733, null], [-234, 257, 729, 733, null], [273, PROM_X0, 729, 733, null], [-406, -234, 729, 886, null], // kerbs, loop road and its block
      [bx0, -550, 729, 733, ...salt], [257, 273, 729, 733, ...asph],
      [TR[0] - 6, TR[1] + 6, 733, 746, G_PLAZA, 8, '#fff6e8'], [96, 106, 733, 770, G_PLAZA, 8, '#fff6e8'], [280, 312, 733, 752, G_PLAZA, 8, '#fff6e8'],
      [A.gate.x - 7, A.gate.x + 7, 733, 812, ...asph], [ax1, A.gate.x + 7, 800, 812, ...asph], [108, A.gate.x - 7, 742, 768, ...apr], [-214, TR[0] - 8, 744, 800, ...apr],
      [-406, -234, 886, 892, G_SALTLAND, 16, '#ffffff'], [-248, ax0, 886, 936, ...apr], [...A.hangarApron, ...apr], ...A.hangars.map((h) => [...h.rect, G_PLAZA, 8, '#c9c9c6']),
      [ax0, ax1, az0, az1, ...apr], [-140, 60, 792, az0, ...apr], [60, 140, 792, 800, ...apr],
      [T.x0, T.x1, tz0, tz1, G_RUNWAY, 20, '#d9dbe0'], ...A.connectors.map((x) => [x - 10, Math.min(x + 10, 392), tz1, rz0, G_RUNWAY, 20, '#d9dbe0']),
      [R.x0 - 12, PROM_X0, rz0, rz1, G_RUNWAY, 20, '#ffffff'], [392, PROM_X0, A.seaPlatform[2], A.seaPlatform[3], ...apr], [392, PROM_X0, rz0, rz1, G_RUNWAY, 20, '#ffffff'],
      [376, PROM_X0, 1040, BZ1, G_SAND, 8, '#ffffff'], [A.heliport[0] + 2, A.heliport[1] - 2, 776, 828, ...apr], [326, 342, 828, tz0, ...asph], [392, PROM_X0, 733, 960, G_CURB, 4, '#ffffff'],
    ]);
    this.gq(G_SAND, PROM_X0, 1040, PROM_X1, BZ1, 0, 8);
    // platform carrying the runway end over the beach
    const S = A.seaPlatform;
    this._tiles([PROM_X0, S[1], S[2], S[3]], [G_APRON, 16, '#ffffff'], [[PROM_X0, R.x1, rz0, rz1, G_RUNWAY, 20, '#ffffff'], [R.x1, S[1], rz0, rz1, G_RUNWAY, 20, '#b9bbc0']]);
    this.gface(G_CURB, S[1], S[2], S[1], S[3], -1.6, 0, 'px', 4); this.gface(G_CURB, PROM_X0, S[3], S[1], S[3], -0.5, 0, 'pz', 4); this.gface(G_CURB, PROM_X0, S[2], S[1], S[2], -0.5, 0, 'nz', 4);
    for (const z of [S[2] + 0.2, S[3] - 0.2]) { this.pbox(392, 0, z - 0.2, S[1], 0.75, z + 0.2, '#e9e4d8'); for (let x = 396; x < S[1]; x += 8) this.pbox(x, 0.1, z - 0.23, x + 4, 0.62, z + 0.23, '#e8836b'); this.collider(392, z - 0.2, S[1], z + 0.2, 0.75); }
    for (let k = 0; k < 22; k++) { const z = lerp(S[2] - 6, S[3] + 6, k / 21); this.tpl(this.T.rocks[k % 3], S[1] + 3 + rng() * 3, -0.5, z, rng() * TAU, 1.2 + rng() * 0.8); }

    // ---- salt pans around the airfield: west of it, south of it, and on through the valley outside the map
    { const D1 = this._saltPans(CX0, ZS1 + 12, bx0, 958, 3, 7, rng, { wet: 0.9 }), D2 = this._saltPans(CX0, 958, bx0, BZ1, 3, 4, rng, { wet: 0.9 }), D3 = this._saltPans(bx0, bz1 + 1, 376, BZ1 - 7, 22, 1, rng, { wet: 0.92, dyke: 1.2 });
      this._saltPans(-1010, 850, CX0, BZ1 + 60, 9, 6, rng, { wet: 0.9, dyke: 2.4 });
      this.gq(G_SALTLAND, bx0, BZ1 - 7, 376, BZ1, 0, 16, '#e9dfc8');
      // south edge: low lime-washed wall and wind-bent trees; the west side stays open to the pans and the valley
      this.pbox(bx0, 0, BZ1 - 1.6, PROM_X1, 1.7, BZ1 - 1.1, '#efe8da'); this.pbox(bx0 - 0.1, 1.7, BZ1 - 1.7, PROM_X1, 1.85, BZ1 - 1, '#35b3aa'); this.collider(bx0, BZ1 - 1.6, PROM_X1, BZ1 - 1.1, 1.85);
      for (let x = bx0 + 6; x < 372; x += 9 + rng() * 9) { const z = BZ1 - 4.6 + rng() * 1.6; if (rng() < 0.35) this.addPalm(x, z, rng, 1.05); else this.addTree(x, z, rng, 1.15); this.collider(x - 0.35, z - 0.35, x + 0.35, z + 0.35, 4, { walk: false }); }
      for (const p of [...D1, ...D2]) { if (rng() < 0.6) this._waders(p, rng, 1 + ((rng() * 5) | 0)); if (rng() < 0.4) for (let k = 0; k < 4; k++) this._saltHeap(p[0] + 2 + k * 2.8, p[1] + 1.4, 1.15, 0.95, rng); }
      for (const p of D3) if (rng() < 0.4) this._waders(p, rng, 1 + ((rng() * 3) | 0));
      this._saltHeap(-540, 770, 11, 8, rng); this._saltHeap(-556, 786, 7, 5, rng); this._windmill(-524, 812, 2.2); this._windmill(-583, 905, 1.4); }
    this._ropeFence([[-576, ZS1 + 14.6], [-552, ZS1 + 14.6]]); // clear of the slip lane of the motorway

    // ---- runway paint
    const Y = '#f2c230', edge = hw - 1.4;
    for (const s of [-1, 1]) this._pt(R.x0, R.z + s * edge - 0.45, R.x1, R.z + s * edge + 0.45);
    for (const s of [-1, 1]) {
      const X = (d) => s * (R.x1 - d); // d = metres from the threshold; s = -1 is the west end (09)
      for (let k = 0; k < 6; k++) for (const q of [-1, 1]) { const z = R.z + q * (2.4 + k * 2.75); this._pt(X(5), z - 0.85, X(33), z + 0.85); }
      this._groundText(s < 0 ? '09' : '27', X(48), R.z, s < 0 ? Math.PI / 2 : -Math.PI / 2, 15, '#ffffff', 0.06, 120);
      for (const q of [-1, 1]) { this._pt(X(150), R.z + q * 7.6 - 2.1, X(192), R.z + q * 7.6 + 2.1); for (const [d, n] of [[82, 3], [115, 2], [232, 2], [270, 1]]) for (let k = 0; k < n; k++) this._pt(X(d), R.z + q * (5.6 + k * 2.6) - 0.8, X(d + 20), R.z + q * (5.6 + k * 2.6) + 0.8); }
      // rubber left by the wheels
      for (let k = 0; k < 90; k++) { const d = 70 + 190 * (rng() + rng()) / 2, z = R.z + (rng() < 0.5 ? -1 : 1) * (1.2 + rng() * 2.9), L = 9 + rng() * 34; this.gq(G_RUNWAY, Math.min(X(d), X(d + L)), z - 0.16 - rng() * 0.12, Math.max(X(d), X(d + L)), z + 0.16, 0.035, 20, '#4a4a4e'); }
    }
    for (let x = R.x0 + 72; x < R.x1 - 72; x += 40) this._pt(x, R.z - 0.42, x + 24, R.z + 0.42);
    // stopway chevrons on the platform end and before threshold 09
    const chevron = (x, d) => { for (const q of [-1, 1]) { const B = this.B(M_GROUND, 0, 0); B.t = G_PAINT; B.color(Y); const z1 = R.z + q * 17, w = 1.3, pts = [[x, R.z], [x + w * d, R.z], [x + (w + 5) * d, z1], [x + 5 * d, z1]]; const up = q * d > 0 ? pts : pts.slice().reverse(); B.quad(up[0][0], 0.06, up[0][1], up[3][0], 0.06, up[3][1], up[2][0], 0.06, up[2][1], up[1][0], 0.06, up[1][1], 0, 0, 1, 1); } };
    chevron(R.x1 + 2, 1); chevron(R.x0 - 2, -1); chevron(R.x0 - 6, -1);
    // ---- taxiway paint
    this._pt(T.x0 + 10, T.z - 0.22, T.x1 - 10, T.z + 0.22, Y); for (const s of [-1, 1]) for (const o of [9.2, 9.7]) { if (s < 0) this._pt(T.x0, T.z - o - 0.1, T.x1, T.z - o + 0.1, Y); }
    A.connectors.forEach((x, i) => {
      this._pt(x - 0.22, T.z, x + 0.22, R.z - hw + 3, Y); // to the runway edge
      const zh = 965; for (const [o, dash] of [[0, 0], [0.7, 0], [1.4, 1], [2.1, 1]]) if (!dash) this._pt(x - 9.6, zh + o, x + 9.6, zh + o + 0.32, Y); else for (let q = -9.6; q < 9.4; q += 2) this._pt(x + q, zh + o, Math.min(x + q + 1.1, x + 9.6), zh + o + 0.32, Y);
      this._groundText('ABCDE'[i], x + 5, 958.6, 0, 3, Y, 0.06, 28);
      for (const s of [-1, 1]) { const sx = x + s * 12.4; if (sx > 391) continue; this.pbox(sx - 1.5, 0, zh - 0.12, sx + 1.5, 0.35, zh + 0.12, '#3a3f44'); this.sign('tx_hold', sx, 0.95, zh - 0.02, Math.PI, 3, 1.2, '#ffffff', true); this.collider(sx - 1.5, zh - 0.12, sx + 1.5, zh + 0.12, 1.5, { walk: false }); }
      const sx = x - 12.4; if (sx > T.x0) { this.sign('tx_' + 'ABCDE'[i], sx, 0.95, tz0 - 1.4, Math.PI, 1.3, 1.2, '#ffffff', true); this.pbox(sx - 0.6, 0, tz0 - 1.5, sx + 0.6, 0.35, tz0 - 1.44, '#3a3f44'); }
    });
    // ---- apron paint: taxi lane, a lead-in line and a red box for each stand
    const zl = 912; this._pt(ax0 + 6, zl - 0.18, ax1 - 10, zl + 0.18, Y);
    for (const s of A.stands) {
      const r = s.kind === 'jet' ? 11 : 7.5; this._pt(s.x - 0.16, s.z - r, s.x + 0.16, zl, Y); this._pt(s.x - 1.6, s.z - 0.18, s.x + 1.6, s.z + 0.18, Y);
      const red = '#c8323a'; for (const q of [-1, 1]) this._pt(s.x + q * r - 0.12, s.z - r, s.x + q * r + 0.12, s.z + r, red); this._pt(s.x - r, s.z - r - 0.12, s.x + r, s.z - r + 0.12, red);
      this._groundText(s.id, s.x + r - 2.4, s.z + r - 1.8, Math.PI, 2, Y, 0.06, 28);
    }
    for (const x of [-200, 0, 200]) this._pt(x - 0.18, zl, x + 0.18, T.z, Y);
    this._pt(-400, 931 - 0.18 + 5, ax0 + 6, 936.2 - 0.02, '#e9e4d8'); for (const h of A.hangars) { const x = (h.rect[0] + h.rect[1]) / 2; this._pt(x - 0.18, h.rect[2] + 4, x + 0.18, T.z, Y); }
    for (let k = 0; k < 18; k++) { const x = -132 + k * 11; if (Math.abs(x) < 6) continue; this._pt(x, 797, x + 5.5, 797.4, '#ffffff'); } // staff walkway along the terminal
    this._groundText('PUNTA GARZA', 170, 868, Math.PI, 11, '#fff8ea', 0.06, 40);

    // ---- lights
    for (let x = R.x0; x <= R.x1; x += 55) for (const s of [-1, 1]) { const end = x < R.x0 + 1 || x > R.x1 - 1; if (!end) this._afl(x, R.z + s * (hw + 1), Math.abs(x) > 270 ? '#ffd27a' : '#fff6e0', { pool: 7 }); }
    for (const s of [-1, 1]) for (let k = -6; k <= 6; k++) { if (k === 0) continue; this._afl(s * (R.x1 + 1.5), R.z + k * 3.1, '#3dff7e', { y: 0.12, s: 0.1 }); }
    for (let x = T.x0 + 10; x < T.x1; x += 26) for (const s of [-1, 1]) { if (s > 0 && A.connectors.some((c) => Math.abs(c - x) < 12)) continue; if (s < 0 && ((x > -391 && x < -247) || (x > ax0 - 18 && x < ax1) || (x > 324 && x < 344))) continue; this._afl(x, T.z + s * 11, '#3d6bff', { size: 0.6, far: 1.3 }); }
    for (const x of A.connectors) for (const s of [-1, 1]) if (x + s * 11 < 392) this._afl(x + s * 11, 974, '#3d6bff', { size: 0.6, far: 1.3 });
    // approach lights: on posts over the pans (09) and over the sea (27)
    for (let k = 1; k <= 7; k++) for (const s of [-1, 1]) {
      const x = s < 0 ? R.x0 - 12 - k * 22 : 456 + k * 22, y = s < 0 ? 1.0 : 2.6, w = k === 4 ? 9 : 2.6;
      if (s < 0) this.pbox(x - 0.06, 0, R.z - 0.06, x + 0.06, y, R.z + 0.06, '#e8836b'); else for (const q of [-w * 0.7, w * 0.7]) this.pbox(x - 0.16, -5, R.z + q - 0.16, x + 0.16, y, R.z + q + 0.16, '#d9d2c4');
      this.pbox(x - 0.1, y, R.z - w, x + 0.1, y + 0.12, R.z + w, '#e9e4d8'); for (let q = -w; q <= w + 0.01; q += w / 2) this._afl(x, R.z + q, '#fff6e0', { y: y + 0.24, s: 0.12 });
    }
    // PAPI: four lights beside each touchdown zone; update() turns them white / red with the angle of the camera
    this._papi = [-1, 1].map((s) => { const x = s * (R.x1 - 170), l = []; for (let k = 0; k < 4; k++) { const z = R.z - s * (hw + 7 + k * 2.6) ; this.pbox(x - 0.5, 0, z - 0.4, x + 0.5, 0.5, z + 0.4, '#e8836b'); l.push(this._afl(x, z, '#ffffff', { y: 0.62, s: 0.12, size: 1.3, far: 2.6 })); } return { x, z: R.z, dir: s, l }; });

    this._genTerminal(rng); this._genTower(); this._genHangars(rng); this._genHeliport(rng);

    // ---- fuel farm
    { const [x0, x1, z0, z1] = A.fuel; for (const x of [x0 + 8, x0 + 20]) { this.tpl(this.T.fuelTank, x, 0, z0 + 9, Math.PI / 2, 1, M_PROPBIG); this.collider(x - 6 + 0.4, z0 + 7, x + 6 - 0.4, z0 + 11, 4.4, { walk: false }); }
      for (const [a, b, c, d] of [[x0, z0, x1, z0 + 0.3], [x0, z1 - 0.3, x1 - 10, z1], [x0, z0, x0 + 0.3, z1], [x1 - 0.3, z0, x1, z1 - 6]]) { this.pbox(a, 0, b, c, 0.7, d, '#e9e4d8'); this.collider(a, b, c, d, 0.7); }
      this.tpl(this.T.pump, x1 - 6, 0, z0 + 6, 0); this.collider(x1 - 6.5, z0 + 5.5, x1 - 5.5, z0 + 6.5, 1.8); this.sign('s_fuel', x0 + 14, 2.0, z0 - 0.04, Math.PI, 9, 9 * 120 / 640, '#ffffff', true); this.tpl(this.T.fuelTruck, x1 - 8, 0, z1 + 4, Math.PI / 2, 1, M_PROPBIG); this.collider(x1 - 12, z1 + 2.7, x1 - 4, z1 + 5.3, 3); }
    // ---- fire station and cargo shed
    { const r = [172, 748, 214, 768]; this.prism(...r, 0, 7.5, FS.lime, '#f1e4d8', { roof: T_ROOF_CONC, vo: 0.05 }); this.collider(...r, 7.5); this._railCol(...r, 7.5, 0.6); this._parapet(...r, 7.5, '#c8323a', 0.6, 0.3); this.pbox(r[0] - 0.1, 5.5, r[1] - 0.1, r[2] + 0.1, 5.9, r[3] + 0.1, '#c8323a');
      for (let k = 0; k < 4; k++) this.sign('rolldoor2', r[0] + 7 + k * 9.3, 2.3, r[3] + 0.06, 0, 6.6, 4.6, '#ff8c84'); this.sign('s_bomberos', 193, 6.75, r[3] + 0.36, 0, 12, 12 * 120 / 640); this.sign('s_bomberos', 193, 4.2, r[1] - 0.06, Math.PI, 12, 12 * 120 / 640);
      this.prism(216, 752, 222, 758, 0, 13, FS.lime, '#f1e4d8', { roof: T_ROOF_CONC }); this.collider(216, 752, 222, 758, 13); this.pbox(215.9, 11.4, 751.9, 222.1, 11.9, 758.1, '#c8323a'); this.tpl(this.T.fireTruck, 183, 0, 775, 0, 1, M_PROPBIG); this.collider(181.5, 771, 184.5, 779, 3.1); this._site('office', r, 7.5, 'pz', { name: 'Bomberos del aeropuerto', want: [{ st: 'steel', kind: 'office', name: 'Bomberos del aeropuerto', ts: [19.2], tint: '#c8323a' }] }); }
    { const r = [-204, 756, -124, 784]; this.prism(...r, 0, 8.5, FS.lime, '#e9ebe4', { roof: T_ROOF_CONC, vo: 0.05 }); this.gable(...r, 8.5, 2.2, 'x', '#cfe0dc', '#e9ebe4', FS.lime, 0.6); this.collider(...r, 8.5); this._gableCol(...r, 8.5, 2.2, 'x', 0.6); this.pbox(r[0] - 0.1, 7.6, r[1] - 0.1, r[2] + 0.1, 8.1, r[3] + 0.1, '#35b3aa'); this.pbox(r[0] - 0.1, 0, r[1] - 0.1, r[2] + 0.1, 0.9, r[3] + 0.1, '#b9b2a4');
      for (let k = 0; k < 8; k++) { const x = r[0] + 8 + k * 9.2; this.sign(k % 3 ? 'rolldoor' : 'rolldoor2', x, 2.6, r[3] + 0.12, 0, 5.4, 4.4); this.pbox(x - 2.9, 0.1, r[3], x + 2.9, 0.5, r[3] + 1.2, '#f1c40f'); if (k < 5) this.sign('rolldoor', x + 14, 2.3, r[1] - 0.12, Math.PI, 5, 4.2); }
      this.sign('s_carga', -164, 6.4, r[3] + 0.12, 0, 16, 3); this.sign('s_carga', -164, 6.4, r[1] - 0.12, Math.PI, 16, 3); this.sign('mu_flamenco', r[2] + 0.12, 4.4, 770, Math.PI / 2, 15, 6.25); this._site('warehouse', r, 8.5, 'nz', { name: 'Carga aérea', ridge: 10.7, want: [{ st: 'steel', name: 'Carga aérea', ts: [-31, -33, 34], tint: '#35b3aa' }] });
      for (let k = 0; k < 9; k++) { const x = -206 + rng() * 78, z = 790 + rng() * 4; this.pbox(x - 1, 0.1, z - 1, x + 1, 0.5 + rng() * 1.3, z + 1, ['#b98550', '#9fd6d0', '#d9d2c4'][k % 3]); this.collider(x - 1, z - 1, x + 1, z + 1, 1.6); } }
    // ---- ramp vehicles
    for (const [x, z, r] of [[-20, 822, 0.3], [8, 806, 1.57], [118, 806, 1.5]]) { this.tpl(this.T.bagTug, x, 0, z, r); for (let k = 1; k <= 3; k++) { const [cx, cz] = this._loc(x, z, r, 0, -1.6 - k * 2.5); this.tpl(this.T.bagCart, cx, 0, cz, r); } const c = Math.abs(Math.cos(r)), s = Math.abs(Math.sin(r)), [mx, mz] = this._loc(x, z, r, 0, -4.6); this.collider(mx - 0.8 - s * 4, mz - 0.8 - c * 4, mx + 0.8 + s * 4, mz + 0.8 + c * 4, 1.4); }
    this.tpl(this.T.stairTruck, 62, 0, 842, 2.4, 1, M_PROPBIG); this.collider(60, 840, 64, 844, 2.4);
    for (const s of A.stands) for (const q of [-1, 1]) this.brkTpl('cone', this.T.cone, s.x + q * (s.kind === 'jet' ? 11.6 : 8), 0, s.z - 5, 0);

    // ---- windsock, beacon mast, floodlights
    { const W = A.windsock; this.pbox(W.x - 0.08, 0, W.z - 0.08, W.x + 0.08, 6.6, W.z + 0.08, '#f4f1ea'); this.tpl(this.T.windsock, W.x, 6.3, W.z, 0.9, 1, M_FOL); this.collider(W.x - 0.15, W.z - 0.15, W.x + 0.15, W.z + 0.15, 6.6, { walk: false }); this._afl(W.x, W.z, '#ffb347', { y: 6.75, pool: 8 }); for (let k = 0; k < 20; k++) { const a = k / 20 * TAU; this._pt(W.x + Math.cos(a) * 5 - 0.35, W.z + Math.sin(a) * 5 - 0.35, W.x + Math.cos(a) * 5 + 0.35, W.z + Math.sin(a) * 5 + 0.35, '#ffffff', 0.05); } }
    for (const x of [-226, -112, 84, 165, 246]) this.addLamp(x, x === 84 ? 796 : 802, 0, 'tower', 105); this.addLamp(-243, 890, 0, 'tower', 70); this.addLamp(-394, 889, 0, 'tower', 60); this.addLamp(283, 772, 0, 'tower', 60); this.addLamp(388, 832, 0, 'tower', 60);

    // ---- perimeter fence, vehicle gate with a breakable barrier, open passes for the player
    const g0 = A.gate.x - A.gate.width / 2, g1 = A.gate.x + A.gate.width / 2, zf = 742;
    this._fence([[bx0, 958], [bx0, zf], [-411, zf], [-411, 890]]); this._fence([[-411, 890], [-411, 893], [-384.2, 893]]); this._fence([[-345.4, 893], [-338.6, 893]]); this._fence([[-299.4, 893], [-292.6, 893]]);
    this._fence([[-232, 890], [-232, zf], [TR[0] - 0.2, zf], [TR[0] - 0.2, 746]]); this._fence([[TR[1] + 0.2, 746], [TR[1] + 0.2, zf], [96, zf]]); this._fence([[106, zf], [g0 - 0.6, zf]]);
    this._fence([[g1 + 0.6, zf], [279, zf], [279, 752], [286, 752]]); this._fence([[306, 752], [313, 752]]); this._fence([[317, 752], [391.6, 752], [391.6, 956]]);
    this._fence([[bx0, 1042], [bx0, bz1], [391.6, bz1], [391.6, 1041]]);
    this.sign('s_paso', -244, 3.4, 886.6, Math.PI, 8, 1.5, '#ffffff', true); for (const x of [-248.4, -239.6]) { this.pbox(x - 0.12, 0, 886.5, x + 0.12, 4.2, 886.74, '#35b3aa'); this.collider(x - 0.15, 886.4, x + 0.15, 886.8, 4.2, { walk: false }); }
    for (const x of [g0 - 0.4, g1 + 0.4]) { this.pbox(x - 0.5, 0, zf - 0.5, x + 0.5, 1.15, zf + 0.5, '#f4efe4'); this.pbox(x - 0.52, 1.15, zf - 0.52, x + 0.52, 1.3, zf + 0.52, '#35b3aa'); this.collider(x - 0.5, zf - 0.5, x + 0.5, zf + 0.5, 1.3); this.sbox(x - 0.12, 1.3, zf - 0.12, x + 0.12, 1.5, zf + 0.12, 'white', '#ff4a3a'); }
    { const cx = A.gate.x, rec = this._propBegin('gateArm', cx, zf); this.tpl(this.T.gateArm, cx, 0.98, zf, 0); this._propEnd(rec, A.gate.width / 2 - 0.2, 1.3, 0.14); }
    this.pbox(g0 - 5, 0, zf + 1, g0 - 2, 2.7, zf + 4, '#f4efe4'); this.pbox(g0 - 5.05, 1.2, zf + 0.95, g0 - 1.95, 2.1, zf + 3.2, '#2b3f4a'); this.pbox(g0 - 5.4, 2.7, zf + 0.6, g0 - 1.6, 2.9, zf + 4.4, '#35b3aa'); this.collider(g0 - 5, zf + 1, g0 - 2, zf + 4, 2.9); this.lamps.push({ x: g0 - 1.4, y: 2.6, z: zf + 1, small: true });
    this.sign('s_acceso', g1 + 5, 2.1, zf - 0.1, Math.PI, 7, 7 * 120 / 640, '#ffffff', true);
    this._pt(g0 + 0.5, zf - 2.2, g1 - 0.5, zf - 1.7, '#ffffff', 0.05);

    // ---- places
    P.airport = { x: 0, z: 731.4, name: A.name, heading: Math.PI }; P.terminal = { x: 0, z: 743.4, name: 'Terminal de Punta Garza', heading: Math.PI }; P.tower = { x: 101, z: 766.5, name: 'Torre de control', heading: Math.PI };
    P.heliport = { x: 296, z: 742.6, name: 'Helipuerto Palmera', heading: Math.PI }; for (const h of A.hangars) P[h.id] = { x: (h.rect[0] + h.rect[1]) / 2, z: 930, name: 'Hangar ' + h.label, heading: 0 };
    P.runway09 = { x: R.x0 + 8, z: R.z, name: 'Pista 09', heading: Math.PI / 2 }; P.runway27 = { x: R.x1 - 8, z: R.z, name: 'Pista 27', heading: -Math.PI / 2 };
  }

  // Terminal: a long glass hall under a folded salt-white canopy; on the roof two fans of feathers, the spread wings of a
  // heron (garza), 34 m over the avenue and visible from half the city.
  _genTerminal(rng) {
    const A = AIRPORT.terminal, [x0, x1, z0, z1] = A.rect, H = A.h, W = '#fbf8f1', T = '#35b3aa';
    this.prism(x0, z0, -14, z1, 0, 4.5, FS.hall, '#ffffff', { roof: false }); this.prism(14, z0, x1, z1, 0, 4.5, FS.hall, '#ffffff', { roof: false });
    this.prism(-14, z0, 14, z1, 0, 4.5, FS.shop, '#ffffff', { roof: false, shopCell: SHOP_CELL_FORCE.airport });
    this.pbox(x0 - 0.12, 4.35, z0 - 0.12, x1 + 0.12, 4.75, z1 + 0.12, W); this.pbox(x0 - 0.1, 0, z0 - 0.1, -14, 0.45, z1 + 0.1, '#d9d2c4'); this.pbox(14, 0, z0 - 0.1, x1 + 0.1, 0.45, z1 + 0.1, '#d9d2c4');
    this.prism(x0, z0, x1, z1, 4.5, 10.8, FS.hall, '#ffffff', { roof: false });
    this.pbox(x0, 10.8, z0, x1, H, z1, W); this.collider(x0, z0, x1, z1, H);
    { const B = this.B(M_BUILD, 0, 769); B.t = T_ROOF_CONC; B.color('#f4efe6'); B.hquad(x0, z0, x1, z1, H + 0.02, 16); }
    // overhanging fascia (split in two bands) with a lit reveal
    this.pbox(x0 - 1.4, 11.4, z0 - 1.4, x1 + 1.4, 12.0, z1 + 1.4, T); this.pbox(x0 - 1.8, 12.0, z0 - 1.8, x1 + 1.8, H - 0.02, z1 + 1.8, W);
    this._neonLine(x0 - 1.42, 11.3, z0 - 1.42, x1 + 1.42, 11.3, z0 - 1.42, '#9ff0ea', 0.05); this._neonLine(x0 - 1.42, 11.3, z1 + 1.42, x1 + 1.42, 11.3, z1 + 1.42, '#9ff0ea', 0.05);
    for (const [a, b, c, d] of [[x0 - 1.8, z0 - 1.8, x1 + 1.8, z0], [x0 - 1.8, z1, x1 + 1.8, z1 + 1.8], [x0 - 1.8, z0, x0, z1], [x1, z0, x1 + 1.8, z1]]) this.collider(a, b, c, d, H, { y0: 11.4 });
    // blades along both glass walls
    for (let x = x0; x <= x1 + 0.1; x += 10) { if (Math.abs(x) < 1) continue; for (const s of [-1, 1]) { const z = s < 0 ? z0 : z1; this.pbox(x - 0.16, 0, s < 0 ? z - 0.9 : z, x + 0.16, 11.4, s < 0 ? z : z + 0.9, W); this.collider(x - 0.16, s < 0 ? z - 0.9 : z, x + 0.16, s < 0 ? z : z + 0.9, 11.4, { walk: false }); } }
    // folded canopy over the forecourt: 14 bays, valleys on tapered columns, ridges between them
    const zc0 = 734.2, zc1 = z0 - 0.95, bay = 10, yv = 6.1, yr = 8.3;
    for (let x = x0; x < x1 - 0.1; x += bay) {
      const m = x + bay / 2, L = [x, yv, zc0 + 1.6], L2 = [x, yv + 0.4, zc1], M = [m, yr - 0.5, zc0 - 0.4], M2 = [m, yr, zc1], Q = [x + bay, yv, zc0 + 1.6], Q2 = [x + bay, yv + 0.4, zc1];
      this._plate(L, M, M2, L2, W, '#f0dccb'); this._plate(M, Q, Q2, M2, '#f3eee3', '#e9d0bf');
      this._neonLine(m, yr - 0.72, zc0 + 1.2, m, yr - 0.45, zc1 - 0.6, '#ffe0b0', 0.045);
      this.collider(x, zc0, x + bay, zc1, yr - 0.6, { y0: yv - 0.1 });
      if (x % 20 === -10 || x % 20 === 10) this.lamps.push({ x: m, y: 6.6, z: 739, col: '#ffd9a0', size: 0.01, pool: 11 });
    }
    for (let x = x0; x <= x1 + 0.1; x += bay) { if (Math.abs(x) < 1) { this.pbox(-10, yv - 0.35, 737.2, 10, yv + 0.05, 737.6, W); continue; } /* free view of the doors: a beam carries this valley */ this.tpl(this.T.taperCol, x, 0, 737.4, 0, 1, M_PROPBIG); this.collider(x - 0.35, 737.05, x + 0.35, 737.75, yv, { walk: false }); }
    // free-standing name over the fascia; smaller one on the air side
    this.sign('c_airport', 0, H + 2.9, z0 - 1.0, Math.PI, 62, 62 * 120 / 1400, '#ffffff', true); for (let x = -28; x <= 28; x += 7) this.pbox(x - 0.07, H, z0 - 0.9, x + 0.07, H + 0.9, z0 - 0.76, '#8d9399');
    this.sign('c_airport', 38, H + 1.9, z1 + 1.0, 0, 44, 44 * 120 / 1400, '#ffffff', true);
    for (const [n, x] of [['s_salidas', -45], ['s_llegadas', 45]]) { this.sign(n, x, 5.15, zc0 + 1.2, Math.PI, 9, 9 * 120 / 640, '#ffffff', true); for (const q of [-3.5, 3.5]) this.pbox(x + q - 0.04, 5.9, zc0 + 1.16, x + q + 0.04, 7, zc0 + 1.24, '#8d9399'); }
    // revolving-door drum at the main entrance (the door itself is registered by MUNDO-B)
    this.pbox(-3.4, 0, z0 - 0.35, -2.9, 5, z0, T); this.pbox(2.9, 0, z0 - 0.35, 3.4, 5, z0, T); this.pbox(-3.4, 4.5, z0 - 0.5, 3.4, 5.2, z0, T); this.pbox(-3.4, 0, z1, -2.9, 5, z1 + 0.35, T); this.pbox(2.9, 0, z1, 3.4, 5, z1 + 0.35, T); this.pbox(-3.4, 4.5, z1, 3.4, 5.2, z1 + 0.5, T);
    // the wings
    const zc = 766, N = 9;
    for (const s of [-1, 1]) for (let k = 0; k < N; k++) {
      const t = k / (N - 1), a = 0.16 + t * 0.98, L = 19.5 - 9.5 * Math.pow(t, 1.5), bx = s * (1.6 + k * 2.15), dx = Math.sin(a) * s, dy = Math.cos(a), w0 = 1.05, w1 = 0.16, th = 0.17, z = zc + k * 0.42;
      const p = (u, w, q) => [bx + dx * u + dy * w * s, H + 0.02 + dy * u - Math.abs(dx) * w, z + q]; // u along the feather, w across, q thickness
      const A0 = p(0, -w0, 0), B0 = p(0, w0, 0), M0 = p(L * 0.62, w0 * 1.25, 0), M1 = p(L * 0.62, -w0 * 1.05, 0), E0 = p(L, w1, 0), E1 = p(L, -w1, 0);
      const shade = _c.set('#fffdf7').lerp(new THREE.Color('#ffc9c2'), t * 0.75).getStyle();
      for (const off of [th, -th]) for (const f of [[A0, B0, M0, M1], [M1, M0, E0, E1]]) this._plate(...f.map((v) => [v[0], v[1], v[2] + off]), shade);
      const rim = (P, Q) => { const a1 = [P[0], P[1], P[2] - th], a2 = [P[0], P[1], P[2] + th], b1 = [Q[0], Q[1], Q[2] - th], b2 = [Q[0], Q[1], Q[2] + th]; this._plate(a1, a2, b2, b1, '#e9dccb'); }; rim(B0, M0); rim(M0, E0); rim(A0, M1); rim(M1, E1); rim(E1, E0);
      // lit rachis on both faces
      const r = this.signRects.white, S = this.B(M_SIGN, bx, z); S.color(_c.set('#ff7fa8').lerp(new THREE.Color('#2fd6cf'), t).getStyle());
      for (const off of [th + 0.03, -th - 0.03]) { const q = [p(0.5, -0.11, off), p(0.5, 0.11, off), p(L * 0.96, 0.05, off), p(L * 0.96, -0.05, off)]; S.quad(...q[0], ...q[1], ...q[2], ...q[3], r[0], r[1], r[2], r[3]); S.quad(...q[1], ...q[0], ...q[3], ...q[2], r[0], r[1], r[2], r[3]); }
    }
    this.pbox(-21, H, zc - 1.2, 21, H + 0.8, zc + 5.2, '#efe8da'); this.collider(-21, zc - 1.2, 21, zc + 5.2, H + 0.8, { y0: H });
    // saw of roof lanterns, plant
    for (let x = x0 + 9; x < x1 - 8; x += 13) { if (Math.abs(x + 3) < 26) continue; this.prism(x, 754, x + 6, 786, H, H + 1.4, FS.hall, '#ffffff', { roof: T_ROOF_CONC, th: 9, tw: 12 }); this.collider(x, 754, x + 6, 786, H + 1.4, { y0: H }); }
    this._roofClutter(-26, 776, 26, 790, H, rng, 7);
    // kerb life: planters, trolleys
    for (const x of [-62, -34, 34, 62]) { this.pbox(x - 2.2, 0, 734.6, x + 2.2, 0.6, 736, '#f4efe4'); this.collider(x - 2.2, 734.6, x + 2.2, 736, 0.6); for (let k = -1; k <= 1; k++) this.tpl(k ? this.T.flowerBush : this.T.bush, x + k * 1.3, 0.35, 735.3, k, 0.7, M_FOL); }
    for (const x of [-24, 22]) for (let k = 0; k < 6; k++) this.brkTpl('cart', this.T.trolley, x + k * 0.55, 0, 744.6, Math.PI / 2);
    // jet bridge and the airliner of the local company, nose to the glass
    this.prism(-47, z1, -43.6, 808, 4.2, 7.2, FS.hall, '#f4f8f8', { roof: T_ROOF_CONC, th: 9, tw: 12 }); this.pbox(-47.1, 4.0, z1, -43.5, 4.25, 808, T); this.pbox(-45.9, 0, 802, -44.7, 4, 803.2, '#b9bdc0'); this.collider(-47, z1, -43.6, 808, 7.2, { y0: 4 }); this.collider(-45.9, 802, -44.7, 803.2, 4);
    this.tpl(this.T.airliner, -50.2, 0, 828, Math.PI, 1, M_PROPBIG); this.collider(-52.2, 811, -48.2, 845, 5.2, { y0: 1.5 }); this.collider(-65, 826, -35.5, 831.5, 2.7, { y0: 2 }); this.collider(-50.6, 814, -49.8, 815, 2); for (const s of [-1, 1]) this.collider(-50.2 + s * 2.6 - 0.4, 829, -50.2 + s * 2.6 + 0.4, 830.4, 2);
    this._site('terminal', [x0, z0, x1, z1], H, 'nz', { name: AIRPORT.name, want: [{ st: 'auto', wide: true, id: 'terminal', at: A.door, tint: T }, { st: 'auto', wide: true, id: 'terminalAir', at: A.airside, tint: T }] });
  }

  // Control tower: fluted white shaft, flared glass cab, flat roof at exactly h (lift and hut by MUNDO-B)
  _genTower() {
    const A = AIRPORT.tower, [x0, x1, z0, z1] = A.rect, H = A.h, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, W = '#fbf8f1', T = '#35b3aa', Y = 33;
    this.prism(x0 + 0.7, z0 + 0.7, x1 - 0.7, z1 - 0.7, 0, Y, FS.lime, '#e9e2d4', { roof: false }); this.collider(x0, z0, x1, z1, Y);
    for (const [ax, az] of [[x0, z0], [x1 - 1.8, z0], [x0, z1 - 1.8], [x1 - 1.8, z1 - 1.8]]) this.pbox(ax, 0, az, ax + 1.8, Y, az + 1.8, W);
    for (const f of ['nz', 'pz', 'nx', 'px']) { const [fx, fz] = this._frontPoint([x0 + 0.7, z0 + 0.7, x1 - 0.7, z1 - 0.7], f, 0.03), rot = FACING[f]; for (let y = 8; y < (f === 'nz' || f === 'pz' ? 21 : Y - 3); y += 6.2) this.sign('winstrip', fx, y, fz, rot, 4.6, 1.1); const nx = Math.sin(rot), nz = Math.cos(rot); this.prbox(fx + nx * 0.2, 0, fz + nz * 0.2, 0.22, f === 'nz' || f === 'pz' ? 21.6 : Y, 0.3, rot, T); }
    this.sign('c_garza', cx, 25.5, z0 - 0.1, Math.PI, 5.4, 5.4); this.sign('c_garza', cx, 25.5, z1 + 0.1, 0, 5.4, 5.4);
    // cab
    const oct = (r) => { const c = r * 0.4142; return [[cx - c, cz - r], [cx + c, cz - r], [cx + r, cz - c], [cx + r, cz + c], [cx + c, cz + r], [cx - c, cz + r], [cx - r, cz + c], [cx - r, cz - c]]; };
    const ring = (ra, ya, rb, yb, hex, glass) => { const a = oct(ra), b = oct(rb); for (let i = 0; i < 8; i++) { const j = (i + 1) % 8, B = this.B(glass ? M_BUILD : M_PROPBIG, cx, cz); B.color(hex); if (glass) B.t = FS.glassBlue.tile; B.quad(a[j][0], ya, a[j][1], a[i][0], ya, a[i][1], b[i][0], yb, b[i][1], b[j][0], yb, b[j][1], 0.02, 0.03, 0.48, 0.23); } };
    ring(5, Y - 0.5, 7.2, 35, W); ring(7.2, 35, 7.2, 36.2, T); ring(6.6, 36.2, 7.8, 40.6, '#e6f6ff', true); ring(8.4, 40.6, 8.6, H, W); ring(7.7, 40.6, 8.4, 40.6, '#cfc8ba');
    this.polyPrism(oct(8.6), H - 0.02, H, FS.lime, W, { roof: T_ROOF_CONC });
    this._neonLine(cx - 3.2, 35.6, cz - 7.25, cx + 3.2, 35.6, cz - 7.25, '#9ff0ea', 0.05); this._neonLine(cx - 3.2, 35.6, cz + 7.25, cx + 3.2, 35.6, cz + 7.25, '#9ff0ea', 0.05);
    this.collider(cx - 7.4, cz - 7.4, cx + 7.4, cz + 7.4, H - 1, { y0: 34 }); this.collider(cx - 8.35, cz - 8.35, cx + 8.35, cz + 8.35, H, { y0: H - 1 });
    // rail, aerials and the rotating beacon
    { const p = oct(8.2); for (let i = 0; i < 8; i++) { const a = p[i], b = p[(i + 1) % 8], mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2, L = Math.hypot(b[0] - a[0], b[1] - a[1]), rot = Math.atan2(mx - cx, mz - cz); for (const y of [0.5, 0.95]) this.prbox(mx, H + y, mz, L / 2, 0.05, 0.03, rot, '#ffffff');
      { const n = Math.abs(a[0] - b[0]) > 0.5 && Math.abs(a[1] - b[1]) > 0.5 ? 12 : 1; for (let k = 0; k < n; k++) { const x0 = lerp(a[0], b[0], k / n), x1 = lerp(a[0], b[0], (k + 1) / n), z0 = lerp(a[1], b[1], k / n), z1 = lerp(a[1], b[1], (k + 1) / n); this.collider(Math.min(x0, x1) - 0.12, Math.min(z0, z1) - 0.12, Math.max(x0, x1) + 0.12, Math.max(z0, z1) + 0.12, H + 1, { y0: H, walk: false }); } } this.pbox(a[0] - 0.04, H, a[1] - 0.04, a[0] + 0.04, H + 1, a[1] + 0.04, '#ffffff'); } }
    this.pbox(cx + 4.4, H, cz + 4.4, cx + 4.6, H + 7, cz + 4.6, '#d9d2c4'); this.pbox(cx + 4.1, H + 7, cz + 4.1, cx + 4.9, H + 7.5, cz + 4.9, '#3a3f44'); this._beacon = this._afl(cx + 4.5, cz + 4.5, '#ffffff', { y: H + 7.8, s: 0.25, size: 2.6, far: 3 });
    this.tpl(this.T.antenna, cx - 5, H, cz + 4, 0, 0.8); this.tpl(this.T.dish, cx + 5.4, H, cz - 3, 1);
    this._site('tower', [x0, z0, x1, z1], H, 'nz', { name: 'Torre de control', want: [{ st: 'aero', id: 'tower', at: A.door, off: 0.2, roofY: H, floors: [{ id: 'cabina', label: 'Cabina de control', kind: 'tower' }], hut: { x: cx - 3, z: cz - 3.4, heading: 0 } }] });
    this.pbox(cx - 1.4, 0, z0 - 0.16, cx + 1.4, 3, z0 + 0.75, T); this.pbox(cx - 1.05, 0, z0 - 0.2, cx + 1.05, 2.5, z0, '#24303a'); this.pbox(cx - 2.6, 3, z0 - 2, cx + 2.6, 3.2, z0 + 0.8, W); this.sbox(cx - 0.4, 2.92, z0 - 1.2, cx + 0.4, 3, z0 - 0.9, 'lamp', '#ffe2b0'); this.lamps.push({ x: cx, y: 2.8, z: z0 - 1.2, small: true });
  }

  // Hangars A, B, C: open to the south (+z). Three thin walls and a barrel roof made of strips that can be walked on.
  _genHangars(rng) {
    const COL = { A: ['#35b3aa', '#dff0ec'], B: ['#e8836b', '#f6e4da'], C: ['#e0a83a', '#f5ecd2'] };
    for (const h of AIRPORT.hangars) {
      const [x0, x1, z0, z1] = h.rect, [main, pale] = COL[h.label], eave = 8.2, top = h.h, w = x1 - x0, cx = (x0 + x1) / 2, arc = (x) => eave + (top - eave) * Math.sqrt(Math.max(0, 1 - ((x - cx) / (w / 2)) ** 2 * 0.98)), t = 0.4;
      const wall = (a, b, c, d) => { this.prism(a, b, c, d, 0, eave, FS.container, pale, { roof: T_ROOF_CONC, tw: 8, th: 9 }); this.collider(a, b, c, d, eave, { walk: false }); };
      wall(x0, z0, x0 + t, z1); wall(x1 - t, z0, x1, z1); wall(x0 + t, z0, x1 - t, z0 + t);
      const N = 12, B = this.B(M_BUILD, cx, (z0 + z1) / 2);
      for (let k = 0; k < N; k++) {
        const a = x0 + w * k / N, b = x0 + w * (k + 1) / N, ya = arc(a), yb = arc(b), zo = z1 + 1.2;
        B.t = FS.container.tile; B.color(k % 6 === 2 ? '#e8f4f2' : main); B.quad(a, ya, zo, b, yb, zo, b, yb, z0 - 0.3, a, ya, z0 - 0.3, 0, a / 6, 6, b / 6); // corrugated, one light strip each side
        B.color('#d8d4ca'); B.quad(b, yb - 0.35, zo, a, ya - 0.35, zo, a, ya - 0.35, z0, b, yb - 0.35, z0, 0, a / 6, 6, b / 6);
        // gables: closed behind, a deep fascia in front
        B.color(pale); B.quad(b, eave, z0, a, eave, z0, a, ya, z0, b, yb, z0, 0, 0, 0.5, 0.4); B.quad(a, eave, z0 + t, b, eave, z0 + t, b, yb, z0 + t, a, ya, z0 + t, 0, 0, 0.5, 0.4);
        this._plate([a, Math.max(eave + 0.4, ya - 3.3), zo], [b, Math.max(eave + 0.4, yb - 3.3), zo], [b, yb + 0.02, zo], [a, ya + 0.02, zo], main);
        this._plate([a, ya - 0.3, zo + 0.08], [b, yb - 0.3, zo + 0.08], [b, yb + 0.12, zo + 0.08], [a, ya + 0.12, zo + 0.08], '#fbf8f1');
        this._plate([a, ya + 0.02, zo - 0.5], [a, ya + 0.02, zo], [b, yb + 0.02, zo], [b, yb + 0.02, zo - 0.5], '#fbf8f1');
        this.collider(a, z0, b, z1 + 1.2, 0, { y0: Math.min(ya, yb) - 0.4, slope: ['x', a, ya, b, yb] });
      }
      // stacked sliding doors at both sides, frame, ribs, letter
      for (const s of [0, 1]) for (let k = 0; k < 3; k++) { const a = s ? x1 - 3.4 + k * 0.1 : x0 + k * 0.1, z = z1 + 0.15 + k * 0.28; this.pbox(a, 0, z, a + 3.2, eave + 0.3, z + 0.2, k % 2 ? pale : main); }
      for (const s of [0, 1]) this.collider(s ? x1 - 3.4 : x0, z1, s ? x1 : x0 + 3.4, z1 + 1, eave, { walk: false });
      for (let z = z0 + 6; z < z1; z += 9) for (let k = 0; k < N; k++) { const a = x0 + w * k / N, b = x0 + w * (k + 1) / N, ya = arc(a) - 0.4, yb = arc(b) - 0.4; this._plate([a, ya - 0.5, z], [b, yb - 0.5, z], [b, yb, z], [a, ya, z], '#8d9a9a'); }
      this.sign('c_' + h.label, cx, 11.15, z1 + 1.32, 0, 3.6, 3.6); this._groundText(h.label, cx, z1 + 7, 0, 5, '#ffffff', 0.06, 72);
      for (const q of [-0.28, 0, 0.28]) for (const z of [z0 + 9, z0 + 24]) { const x = cx + q * w, y = arc(x) - 1.6; this.sbox(x - 0.8, y, z - 0.16, x + 0.8, y + 0.1, z + 0.16, 'lamp', '#fff1d6'); this.pbox(x - 0.03, y, z - 0.03, x + 0.03, y + 1.2, z + 0.03, '#777'); }
      for (const z of [z0 + 8, z0 + 25]) for (const q of [-0.3, 0, 0.3]) this.lamps.push({ x: cx + q * w, y: 6, z, col: '#fff1d6', size: 0.01, pool: 19 });
      // benches and shelves along the back wall, drums in the corners: the middle stays free for aircraft
      for (let x = x0 + 4; x < x1 - 6; x += 5.2) { const y = 0.95; if (rng() < 0.6) { this.pbox(x, 0, z0 + 0.5, x + 3.6, y, z0 + 1.5, '#8a5a30'); this.pbox(x + 0.3, y, z0 + 0.7, x + 1.4, y + 0.5, z0 + 1.2, '#c8323a'); this.pbox(x + 2, y, z0 + 0.7, x + 2.6, y + 0.3, z0 + 1.2, '#3a3f44'); } else { for (let k = 0; k < 3; k++) this.pbox(x, 0.5 + k, z0 + 0.5, x + 3.6, 0.58 + k, z0 + 1.3, '#8d9a9a'); for (let k = 0; k < 6; k++) this.pbox(x + 0.1 + (k % 3) * 1.2, 0.58 + ((k / 3) | 0), z0 + 0.6, x + 1 + (k % 3) * 1.2, 1 + ((k / 3) | 0) + rng() * 0.3, z0 + 1.2, ['#b98550', '#9fd6d0', '#e0a83a', '#d9d2c4'][(rng() * 4) | 0]); } }
      this.collider(x0 + t, z0 + t, x1 - t, z0 + 1.6, 1, {});
      for (const s of [0, 1]) for (let k = 0; k < 3; k++) { const x = s ? x1 - 1.2 : x0 + 1.2, z = z0 + 4 + k * 0.95; this.brkTpl('drum', this.T.drum, x, 0, z, 0, 1, M_PROP, k % 2 ? [0.9, 0.35, 0.3] : [0.3, 0.7, 0.68]); }
      this._site('hangar', [x0, z0, x1, z1], top, 'pz', { name: 'Hangar ' + h.label, open: true });
    }
  }

  _genHeliport(rng) {
    const A = AIRPORT, O = A.heliportOffice, [x0, x1, z0, z1] = O.rect, H = O.h, D = O.door, W = '#fbf8f1', T = '#35b3aa', Y = '#f2c230';
    // office with a round lounge corner and a deck roof
    for (const [a, b, st] of [[x0, x0 + 8, FS.hall], [x0 + 8, x0 + 12, FS.shop], [x0 + 12, x1, FS.hall]]) this.prism(a, z0, b, z1, 0, H, st, '#ffffff', { roof: T_ROOF_CONC, shopCell: SHOP_CELL_FORCE.airport }); this.collider(x0, z0, x1, z1, H);
    this.pbox(x0 - 1.2, H - 0.45, z0 - 1.6, x1 + 1.2, H - 0.02, z1 + 1.6, W); this.pbox(x0 - 1.25, H - 0.62, z0 - 1.65, x1 + 1.25, H - 0.45, z1 + 1.65, '#e8836b'); this.sign('s_heli', D.x, H + 1.05, z0 - 1.2, Math.PI, 11, 11 * 120 / 640, '#ffffff', true); this._site('heliport', [x0, z0, x1, z1], H, 'nz', { name: 'Helipuerto Palmera', want: [{ st: 'auto', id: 'heliport', at: D, tint: '#e8836b' }] });
    this.lamps.push({ x: D.x, y: 3.6, z: z0 - 1, small: true });
    for (const p of A.pads) {
      // disc, ring and H as ground paint: they must be readable from the air
      const B = this.B(M_GROUND, 0, 0), ring = (ra, rb, y, tile, hex, N = 40) => { B.t = tile; B.color(hex); for (let k = 0; k < N; k++) { const a = k / N * TAU, b = (k + 1) / N * TAU, P = (r, q) => [p.x + Math.cos(q) * r, y, p.z + Math.sin(q) * r]; if (ra < 0.01) { const c = P(0, 0), d = P(rb, a), e = P(rb, b), i = B.v(...c, 0, 1, 0, c[0] / 16, c[2] / 16); B.v(...d, 0, 1, 0, d[0] / 16, d[2] / 16); B.v(...e, 0, 1, 0, e[0] / 16, e[2] / 16); B.tri(i, i + 2, i + 1); } else B.quad(...P(rb, b), ...P(rb, a), ...P(ra, a), ...P(ra, b), 0, 0, 0.4, 0.2); } };
      ring(0, p.r + 0.6, 0.03, G_RUNWAY, '#7fc9c2'); ring(p.r - 0.7, p.r, 0.07, G_PAINT, '#ffffff'); ring(p.r - 1.5, p.r - 1.15, 0.07, G_PAINT, Y);
      this._pt(p.x - 2.5, p.z - 3.4, p.x - 1.5, p.z + 3.4, '#ffffff', 0.075); this._pt(p.x + 1.5, p.z - 3.4, p.x + 2.5, p.z + 3.4, '#ffffff', 0.075); this._pt(p.x - 1.5, p.z - 0.5, p.x + 1.5, p.z + 0.5, '#ffffff', 0.075); this._groundText(p.id, p.x, p.z + p.r + 3.2, 0, 2.2, Y, 0.06, 28);
      for (let k = 0; k < 10; k++) { const a = k / 10 * TAU; this._afl(p.x + Math.cos(a) * (p.r + 0.9), p.z + Math.sin(a) * (p.r + 0.9), '#57ff9a', { y: 0.1, s: 0.1, size: 0.6 }); }
      this._pt(p.x - 0.14, p.z + p.r + 5.5, p.x + 0.14, 822, Y); this.lamps.push({ x: p.x, y: 0.3, z: p.z, size: 0.01, col: '#57ff9a', pool: 15 });
    }
    this._pt(A.pads[0].x, 821.8, A.pads[2].x, 822.1, Y); this._pt(333.86, 822, 334.14, A.taxiway.z, Y);
    for (let k = 0; k < 9; k++) { const x = 284 + rng() * 34, z = 834 + rng() * 90; this.addPalm(x, z, rng, 0.8); this.collider(x - 0.35, z - 0.35, x + 0.35, z + 0.35, 4, { walk: false }); }
    this.pbox(383, 0, 780, 387, 2.4, 784, '#f4efe4'); this.pbox(382.8, 2.4, 779.8, 387.2, 2.6, 784.2, T); this.collider(383, 780, 387, 784, 2.6); this.sign('s_fuel', 382.94, 1.5, 782, -Math.PI / 2, 3.4, 0.64);
    this.pbox(281.4, 0, 826.4, 281.6, 5, 826.6, '#f4f1ea'); this.tpl(this.T.windsock, 281.5, 4.8, 826.5, 0.9, 0.8, M_FOL);
  }

  // ------------------------------------------------------------------------- doors, portals and roof huts
  // Buildings ask for their doors in `want` (see _site); _genDoors runs once the collider grid exists, picks a spot the player can
  // really stand on and reach from the street, draws the door and registers it. Every painted shop door that passes the
  // same test becomes a door too, with a frame around it. The language is the same everywhere: a frame that sticks out of
  // the wall, a leaf in another colour with a brass handle, a mat, and a lit lantern.

  // hut on a roof r = [x0, z0, x1, z1], in the corner opposite to the street; keep = floor it needs free
  _hutAt(r, front, side = 1) {
    const rot = FACING[front], nx = Math.sin(rot), nz = Math.cos(rot), L = this._faceWidth(r, front), D = this._faceWidth(r, front === 'nz' || front === 'pz' ? 'px' : 'pz');
    const [bx, bz] = this._frontPoint(r, front, -(D - 1.75)), t = side * (L / 2 - 1.85), x = bx + nz * t, z = bz - nx * t, hx = Math.abs(nz) * 1.3 + Math.abs(nx) * 1.2, hz = Math.abs(nx) * 1.3 + Math.abs(nz) * 1.2;
    return { x, z, heading: rot, keep: [x - hx + Math.min(0, nx * 2), z - hz + Math.min(0, nz * 2), x + hx + Math.max(0, nx * 2), z + hz + Math.max(0, nz * 2)] };
  }
  // spots of a personnel door between the painted roll doors of a brick wall (16 m pattern), nearest to the middle first
  _brickDoors(r, front, brick) {
    const L = this._faceWidth(r, front); if (!brick) return [Math.min(3.2, L / 2 - 1.2)];
    const uo = { pz: 0, nz: 0.5, px: 0.25, nx: 0.75 }[front], out = [];
    for (let k = 0; k < 40; k++) for (const q of [0.488, 0.953]) { const s = (q - uo + k) * 16; if (s > 1.2 && s < L - 1.2) out.push(s - L / 2); }
    return out.length ? out.sort((a, b) => Math.abs(a) - Math.abs(b)) : [0];
  }
  // villas stand on a 1.4 m terrace: a white entrance pavilion at garden level leads up into the house; next to it, steps
  _villaEntrance(l, f, back, palms, vr) {
    const nx = Math.sin(f.rot), nz = Math.cos(f.rot), rx = nz, rz = -nx, [bx, bz] = this._frontPoint(back, l.front, 0), [gx, gz] = this._frontPoint([l.x0, l.z0, l.x1, l.z1], l.front, 0), dist = Math.abs((gx - bx) * nx + (gz - bz) * nz);
    const near = (t) => palms.some(([x, z]) => { const a = (x - bx) * rx + (z - bz) * rz, o = (x - bx) * nx + (z - bz) * nz; return Math.abs(a - t) < 2.6 && o < 5 && o > -1; });
    const s = near(8) && !near(-8) ? -1 : 1, T = 8.2 * s, P = (t, o) => [bx + rx * t + nx * o, bz + rz * t + nz * o];
    const B = (t0, t1, y0, y1, o0, o1, hex, col) => { const a = P(t0, o0), b = P(t1, o1), q = [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])]; this.pbox(q[0], y0, q[1], q[2], y1, q[3], hex); if (col) this.collider(...q, y1, { walk: true }); };
    B(T - 1.75, T + 1.75, 0, 3.0, -1.5, 1.25, '#fbf8f2', true); B(T - 2.0, T + 2.0, 3.0, 3.18, -1.75, 2.1, '#b58a5c'); this.colliders[this.colliders.length - 1].h = 3.18;
    for (let k = 0; k < 4; k++) B(T - s * 3.6 - 1.5, T - s * 3.6 + 1.5, k ? 0.35 * k : 0, 0.35 * (k + 1), 0, (4 - k) * 0.42, k % 2 ? '#e9dcc0' : '#f4ead4', true);
    // path: gate -> along the wall -> door
    const G = (t0, t1, o0, o1) => { const a = P(t0, o0), b = P(t1, o1); this.gq(G_PATH, Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1]), 0.028, 4, '#fff4e0'); };
    G(-0.9, 0.9, dist - 2.8, dist); G(Math.min(-0.9, T - 0.9), Math.max(0.9, T + 0.9), dist - 4.4, dist - 2.8); G(T - 0.9, T + 0.9, 1.25, dist - 4.4);
    const names = ['Magnolia', 'Bugambilia', 'Los Tamarindos', 'La Cigarra', 'Miraflores', 'El Capricho', 'Las Tórtolas', 'Buenavista', 'El Retiro', 'Los Almendros', 'La Pérgola', 'Mar de Fondo', 'Las Buganvillas', 'El Limonar', 'Santa Clara', 'La Quimera', 'Dos Vientos', 'El Reposo'];
    const [dx, dz] = P(T, 1.25), n = this._villas = (this._villas || 0) + 1;
    this.addBuilding({ kind: 'villa', rect: [vr[0], vr[2], vr[1], vr[3]], h: 5, roofY: 8.4, front: l.front, heading: f.rot, terrace: 1.4, name: 'Villa ' + names[(n - 1) % names.length], want: [{ st: 'villa', at: { x: dx, z: dz, heading: f.rot }, name: 'Villa ' + names[(n - 1) % names.length] }] });
  }

  // cells (1 m) that can be walked to from the streets
  _reachMap() {
    const blk = new Uint8Array(RW * RH), R = this.raster, seen = new Uint8Array(RW * RH), q = new Int32Array(RW * RH);
    for (const c of this.colliders) {
      if (c.h <= 0.45 || (c.y0 || 0) >= 1.8 || c.veh || c.tag === 'limit') continue;
      const a = clamp(Math.ceil(c.minX - 0.8 - BX0), 0, RW), b = clamp(Math.floor(c.maxX - 0.2 - BX0) + 1, 0, RW), d = clamp(Math.ceil(c.minZ - 0.8 - BZ0), 0, RH), e = clamp(Math.floor(c.maxZ - 0.2 - BZ0) + 1, 0, RH);
      for (let z = d; z < e; z++) blk.fill(1, z * RW + a, Math.max(z * RW + a, z * RW + b));
    }
    let n = 0, i = 0;
    for (let k = 0; k < R.length; k++) if (R[k] === 1 && !blk[k]) { seen[k] = 1; q[n++] = k; }
    while (i < n) { const k = q[i++], x = k % RW; for (const o of [x ? -1 : 0, x < RW - 1 ? 1 : 0, k >= RW ? -RW : 0, k < R.length - RW ? RW : 0]) { const j = k + o; if (o && !seen[j] && !blk[j] && R[j] !== 4) { seen[j] = 1; q[n++] = j; } } }
    return (x, z) => { const ix = Math.floor(x - BX0), iz = Math.floor(z - BZ0); for (const [a, b] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) if (seen[(iz + b) * RW + ix + a]) return true; return false; };
  }
  // street and number of a door
  _address(x, z, rot) {
    const fx = Math.sin(rot), fz = Math.cos(rot); let best = null, bd = 1e9;
    for (const r of this.roads) {
      const v = r.axis === 'z', d = v ? (r.ax - x) * fx : (r.az - z) * fz; if (d < 1 || d > bd) continue;
      const p = v ? z : x, a = v ? Math.min(r.az, r.bz) : Math.min(r.ax, r.bx), b = v ? Math.max(r.az, r.bz) : Math.max(r.ax, r.bx); if (p < a - 8 || p > b + 8) continue;
      bd = d; best = { street: r.name, num: Math.max(1, Math.round((p - (v ? BZ0 : BX0)) / 8)) * 2 + ((v ? fx : fz) > 0 ? 1 : 0) };
    }
    return best || { street: this.districtName(x, z), num: Math.max(1, Math.round((x - BX0) / 12)) };
  }

  _genDoors() {
    const reach = this._reachMap(), rng = makeRng(0xd0025), ids = new Set(), byRect = new Map(), huts = [];
    const free = (x, z, rot, needReach = true) => { const ox = x + Math.sin(rot) * 1.1, oz = z + Math.cos(rot) * 1.1; return !this.collideCircle(ox, oz, 0.45).hit && (!needReach || reach(ox, oz)); };
    const spec = Object.fromEntries(SPECIAL_DOORS.map((s) => [s.id, { ...s, name: DOOR_NAMES[s.id] || s.name }]));
    this._towerDoors();
    for (const b of this.buildings) { byRect.set(b.rect.map((v) => v.toFixed(2)).join(), b); b.r4 = [b.rect[0], b.rect[2], b.rect[1], b.rect[3]]; }
    const reg = (b, w, x, z, rot, extra = {}) => {
      const s = spec[w.id] || {}, room = SHOP_ROOM[w.cell], A = this._address(x, z, rot), y0 = this.isSidewalk(x + Math.sin(rot) * 1.1, z + Math.cos(rot) * 1.1) ? CURB_H : 0;
      const kind = w.kind || s.kind || room?.[0] || { portal: 'flat', flat: 'flat', house: 'house', villa: 'villa', hotel: 'hotel', steel: 'warehouse', lobby: 'office', auto: b.kind, motel: 'motel' }[w.st] || b.kind;
      const name = w.name || s.name || room?.[1] || b.name || { flat: `Portal ${A.num}, ${A.street}`, house: `${A.street}, ${A.num}`, warehouse: `Almacén ${A.num}, ${A.street}` }[kind] || `${A.street}, ${A.num}`;
      let id = w.id || `${kind}_${Math.round(x)}_${Math.round(z)}`; while (ids.has(id)) id += 'b'; ids.add(id);
      let floors = w.floors;
      if (typeof floors === 'number') { const top = floors - 1, hot = kind === 'hotel'; floors = top > 0 ? [...new Set([1, Math.ceil(top / 2), top])].map((n) => ({ id: 'p' + n, label: hot ? `Planta ${n}` : n === top && top > 1 ? 'Ático' : `Piso ${n}`, kind })) : null; }
      const d = { id, kind, name, x, z, heading: rot, hours: w.hours || null, building: b, w: w.w || 1, ...extra };
      if (room?.[2] || w.theme) d.theme = w.theme || room[2]; if (w.cell !== undefined) d.shopCell = w.cell; if (s.space) d.space = s.space; if (floors?.length) d.floors = floors;
      this.addDoor(d); if (w.hut) huts.push([b, w, d]);
      return { d, y0, num: A.num };
    };
    for (const b of this.buildings) for (const w of b.want || []) {
      const portal = (w.st === 'portal' || w.st === 'safe' || w.st === 'hotel') && w.shops;
      if (portal) { // the portal takes a whole bay of the shop front, the leftover one at the end if there is one
        const fi = { pz: 0, nz: 1, px: 2, nx: 3 }[b.front], L = this._faceWidth(b.r4, b.front), need = w.st !== 'portal' || !w.shops.some((s) => s.cat !== 'empty' && s.b - s.a > 1.3), rot = FACING[b.front];
        const sc = (s, i) => { const q = s.b - s.a; return q < 1.55 ? 99 : q < 3.9 ? 0 : s.cat === 'empty' ? 1 + Math.abs(i - w.shops.length / 2) * -0.01 : !s.prop && w.shops.length > 1 ? 2 : need ? 3 : 99; };
        const c = w.shops.map((s, i) => [sc(s, i), s]).filter((q) => q[0] < 90).sort((p, q) => p[0] - q[0]); let ok = false;
        for (const [, s] of c) {
          const t = (s.a + s.b) / 2 - L / 2, [fx, fz] = this._frontPoint(b.r4, b.front, 0), x = fx + Math.cos(rot) * t, z = fz - Math.sin(rot) * t; if (!free(x, z, rot)) continue;
          (w.face.skip[fi] || (w.face.skip[fi] = [])).push([s.a, s.b]); const q = reg(b, w, x, z, rot); this._doorArt(w, b, x, z, rot, q.y0, q.num, rng, s.b - s.a); ok = true; break;
        }
        if (ok || !need) continue;
      }
      const st = w.st === 'portal' ? 'flat' : w.st, c = [];
      if (w.at) c.push([w.at.x, w.at.z, w.at.heading]);
      else {
        const fronts = w.fronts || [b.front], put = (f, t) => { const L = this._faceWidth(b.r4, f); if (Math.abs(t) > L / 2 - 0.7) return; const [fx, fz] = this._frontPoint(b.r4, f, 0), rot = FACING[f]; c.push([fx + Math.cos(rot) * t, fz - Math.sin(rot) * t, rot]); };
        for (const f of fronts) for (const t of w.ts || [0, 3.2, -3.2, 1.6, -1.6, 6.4, -6.4]) put(f, t);
        for (const f of [...fronts, 'nz', 'pz', 'nx', 'px']) for (let k = 0; k < 40; k++) put(f, (k % 2 ? -1 : 1) * Math.ceil(k / 2) * 1.6);
      }
      const p = c.find((q) => free(...q)) || c.find((q) => free(...q, false)) || c[0], q = reg(b, w, ...p);
      if (this.collideCircle(q.d.ox, q.d.oz, 0.4).hit) console.warn('[world] blocked door', q.d.id);
      this._doorArt({ ...w, st }, b, ...p, q.y0, q.num, rng, 0);
    }
    // painted shop doors. Back and alley faces nobody can walk along keep their shutters down for good: no false doors
    for (const f of this._shopFaces) ['pz', 'nz', 'px', 'nx'].forEach((front, fi) => {
      const L = this._faceWidth(f.r, front), found = []; let seen = 0;
      const u0 = f.uo + [0, 0.5, 0.25, 0.75][fi], rot = FACING[front], nx = Math.sin(rot), nz = Math.cos(rot), [fx, fz] = this._frontPoint(f.r, front, 0), b = byRect.get([f.r[0], f.r[2], f.r[1], f.r[3]].map((v) => v.toFixed(2)).join());
      for (let k = Math.floor(u0 * 4 + 1e-4); k < 4096; k++) {
        const a = (k / 4 - u0) * f.tw; if (a >= L - 0.05) break;
        const s = shopInfo(f.seeds[fi], k), def = SHOP_CELLS[s.cell], mt = s.cat === 'empty'; if (!mt && !def?.door) continue;
        const t = a + (mt ? 2 : def.door === 'l' ? 0.645 : 3.355); if (mt && a + 4 > L + 0.05) continue; if (t - 0.6 < 0 || t + 0.62 > L || f.skip[fi]?.some(([p, q]) => t > p - 0.6 && t < q + 0.6)) continue;
        const x = fx + Math.cos(rot) * (t - L / 2), z = fz - Math.sin(rot) * (t - L / 2); seen++; if (!free(x, z, rot) || this.collideCircle(x + nx * 3.6, z + nz * 3.6, 0.3).hit && this.collideCircle(x + nx * 2.6, z + nz * 2.6, 0.3).hit) continue;
        found.push([s, def, x, z]);
      }
      if (b?.front !== front && found.length < seen * 0.5) { const t = FS.shop.tile + 16 * (SHOP_FORCE + 16 + ((f.seeds[fi] * 7) % 8)); for (let v = f.v0 + fi * 4; v < f.v0 + fi * 4 + 4; v++) f.B.tile[v] = t; return; }
      for (const [s, def, x, z] of found) {
        if (s.cat === 'empty') { const q = reg(b, { st: 'shop', kind: 'local', name: 'Local vacío', w: 2.6 }, x, z, rot); q.d.bay = 'm'; q.d.band = def.band; continue; }
        const q = reg(b, { st: 'shop', cell: s.cell, hours: s.open[1] - s.open[0] === 24 ? null : s.open, w: 0.93 }, x, z, rot); q.d.bay = def.door; q.d.band = def.band; if ([3, 7, 11].some((o) => this.isSidewalk(x + nx * o, z + nz * o))) this._shopFrame(def, x, z, rot, q.y0);
      }
    });
    // roof huts: `space` is the street door, `floor` the stop they open on
    for (const [b, w, a] of huts) {
      const h = w.hut, y = w.roofY ?? b.roofY, nx = Math.sin(h.heading), nz = Math.cos(h.heading), o = h.pent ? 0 : 1.2, x = h.x + nx * o, z = h.z + nz * o;
      this._hutArt(h, x, z, y, b);
      const d = this.addDoor({ id: a.id + '_azotea', kind: 'azotea', name: 'Azotea, ' + a.name, label: 'Azotea', x, z, heading: h.heading, hours: null, building: b, w: 1, space: a.id, y, floor: a.floors ? a.floors[a.floors.length - 1].id : null });
      if (this.collideCircle(d.ox, d.oz, 0.4, y + 0.45, y + 1.8).hit) console.warn('[world] blocked hut', d.id);
    }
    for (const b of this.buildings) { if (!b.doors.length && !b.open) console.warn('[world] building without door', b.kind, b.rect.join()); delete b.want; delete b.r4; delete b.pent; }
    this.helipads.sort((a, b) => (a.order ?? 9) - (b.order ?? 9));
    this._shopFaces = null; this._towers = null;
  }

  // downtown: names, the bank, Torre Aldana, lobby portals and which towers have an open roof
  _towerDoors() {
    const N = ['Torre Marejada', 'Edificio Caracola', 'Torre Alisios', 'Centro Levante', 'Torre Cobalto', 'Edificio Marisma', 'Torre Poniente', 'Edificio Cormorán', 'Torre Bonanza', 'Edificio Brújula', 'Torre Barlovento', 'Centro Sotavento', 'Torre Rompeolas', 'Edificio Catamarán', 'Torre Lapislázuli', 'Edificio Bajamar', 'Torre Nácar', 'Edificio Astrolabio', 'Torre Cénit', 'Edificio Siesta', 'Torre Anémona', 'Edificio Sextante', 'Torre Cuarzo', 'Edificio Malecón', 'Torre Estribor', 'Edificio Babor', 'Torre Meridiana', 'Edificio Salitre', 'Torre Pleamar', 'Edificio Bahía Norte', 'Torre Huracán', 'Edificio Plancton', 'Torre Solsticio', 'Edificio Gaviotas', 'Torre Escollera', 'Edificio Tamarindo'];
    const L = this._towers, D = this.places.downtown || { x: 0, z: 0 }, c = (b) => [(b.rect[0] + b.rect[1]) / 2, (b.rect[2] + b.rect[3]) / 2], dist = (b) => { const [x, z] = c(b); return Math.hypot(x - D.x, z - D.z); };
    const near = L.filter((b) => b.pad && Math.hypot(...c(b)) < 260), val = (near.length ? near : L).reduce((a, b) => (a && a.roofY >= b.roofY ? a : b), null);
    const bank = L.filter((b) => b !== val).sort((a, b) => dist(a) - (a.roofSign === 'r_banco' ? 60 : 0) - dist(b) + (b.roofSign === 'r_banco' ? 60 : 0))[0];
    let k = 0, pads = 0;
    for (const b of L) {
      const r = [b.rect[0], b.rect[2], b.rect[1], b.rect[3]], [t0, t1, z0, z1] = b.top, [cx, cz] = c(b);
      // main front: the face whose sidewalk is nearest, wide avenues first
      let best = null, bs = 1e9;
      for (const f of ['nz', 'pz', 'nx', 'px']) { const [x, z] = this._frontPoint(r, f, 0), h = FACING[f]; let d = 0; while (d < 40 && !this.isSidewalk(x + Math.sin(h) * d, z + Math.cos(h) * d)) d++; const A = this._address(x, z, h); const s = d - (/Avenida/.test(A.street) ? 4 : 0) - (b === bank && Math.sin(h) * (D.x - x) + Math.cos(h) * (D.z - z) > 0 ? 30 : 0); if (s < bs) { bs = s; best = f; } }
      b.front = best; b.heading = FACING[best];
      const bays = Math.floor(this._faceWidth(r, best) / 4), t = (Math.floor((bays - 1) / 2) + 0.5) * 4 - this._faceWidth(r, best) / 2, sgn = { r_tortuga: 'Seguros Tortuga, sede central', r_ola: 'Edificio Ola', r_coral: 'Torre Coral', r_faro: 'Edificio Cerveza Faro' }[b.roofSign];
      const fi = { pz: 0, nz: 1, px: 2, nx: 3 }[best], face = this._shopFaces.find((q) => q.r.every((v, i) => Math.abs(v - r[i]) < 0.01)), a = (Math.floor((bays - 1) / 2)) * 4; if (face) face.skip[fi] = [[a, a + 4]];
      b.name = b === val ? 'Torre Aldana' : b === bank ? 'Banco Palmera' : sgn || N[k % N.length] + (k++ < N.length ? '' : ' II');
      const top = Math.round((b.roofY - 4.5) / 3.6), w = { st: 'lobby', ts: [t], name: b.name, hours: [7, 22], roofY: b.roofY };
      if (b === bank) Object.assign(w, { id: 'bank', style: 'bank', hours: [8, 20] });
      else w.floors = b === val ? [{ id: 'piso', label: 'Planta 20, Promociones Aldana', kind: 'office' }, { id: 'atico', label: `Planta ${top}, dirección`, kind: 'office' }] : [{ id: 'p' + Math.ceil(top / 2), label: `Planta ${Math.ceil(top / 2)}`, kind: 'office' }, { id: 'p' + top, label: `Planta ${top}`, kind: 'office' }];
      if (b === val) { Object.assign(w, { id: 'valcarcel', style: 'val' }); this.sign('c_valcarcel', cx, b.roofY + 2.1, z1 - 0.9, 0, 17, 17 * 32 / 440, '#ffffff', true); for (const s of [-7, 0, 7]) this.pbox(cx + s - 0.08, b.roofY, z1 - 0.98, cx + s + 0.08, b.roofY + 1.6, z1 - 0.92, '#777'); }
      if (w.floors && b.pad) w.hut = { x: t0 + 2.1, z: z0 + 2, heading: 0 }; // the pad keeps a clear circle of 7 m
      else if (w.floors && b.pent) w.hut = { x: (b.pent[0] + b.pent[2]) / 2, z: b.pent[3], heading: 0, pent: true };
      if (b.pad) this.addHelipad({ id: b === val ? 'valcarcel' : 'torre' + ++pads, x: b.pad.x, y: b.roofY, z: b.pad.z, r: 7, name: b.name, order: b === val ? 0 : 4 + pads });
      b.want = [w];
    }
    for (const b of L) if (b.pad) this._padApproach(b);
    const far = this.helipads.filter((h) => /^torre/.test(h.id)).sort((p, q) => Math.hypot(q.x - val.pad?.x, q.z - val.pad?.z) - Math.hypot(p.x - val.pad?.x, p.z - val.pad?.z))[0]; if (far) far.order = 2; // VUELO parks a helicopter on the first three
  }

  // Pads between taller towers: finds the freest side for a straight 8 degree descent and shows it, two yellow chevrons on
  // the roof that point at the H and two green lights on the parapet. Paint only, no colliders
  _padApproach(b) {
    const { x, z } = b.pad, h = b.roofY, N = 24, free = [], C = this.colliders.filter((c) => c.h > h + 1.5 && !c.brk && Math.abs((c.minX + c.maxX) / 2 - x) < 220 && Math.abs((c.minZ + c.maxZ) / 2 - z) < 220);
    for (let i = 0; i < N; i++) {
      const s = Math.sin(i / N * TAU), k = Math.cos(i / N * TAU); let r = 9;
      for (; r < 160; r += 3) { const px = x + s * r, pz = z + k * r, y = h + r * 0.14 - 3; if (C.some((c) => c.h > y && (c.y0 || 0) < y + 8 && c.minX < px + 7 && c.maxX > px - 7 && c.minZ < pz + 7 && c.maxZ > pz - 7 && !(c.h < h + 3.5 && r < 20))) break; }
      free.push(r);
    }
    let best = 0, bs = -1; for (let i = 0; i < N; i++) { const f = (k) => free[(i + k + N) % N], q = Math.min(f(-1), f(0), f(1)) * 3 + Math.min(f(-2), f(2)) + Math.min(f(-3), f(3)) * 0.5; if (q > bs) { bs = q; best = i; } }
    const a = best / N * TAU, s = Math.sin(a), k = Math.cos(a), [t0, t1, z0, z1] = b.top, edge = Math.min(s > 1e-3 ? (t1 - x) / s : s < -1e-3 ? (t0 - x) / s : 1e9, k > 1e-3 ? (z1 - z) / k : k < -1e-3 ? (z0 - z) / k : 1e9);
    b.pad.approach = a; const P = (u, v) => [x + s * u + k * v, z + k * u - s * v], G = this.B(M_GROUND, 0, 0); G.t = G_PAINT; G.color('#f2c230');
    for (const u of [7.6, 9.2]) if (u + 0.6 < edge - 0.6) for (const m of [-1, 1]) { const q = [P(u - 0.9, 0), P(u, m * 1.5), P(u + 0.55, m * 1.5), P(u - 0.35, 0)]; if (m > 0) q.reverse(); const v = q.map(([a0, a1]) => [a0, h + 0.12, a1]); G.quad(...v[0], ...v[1], ...v[2], ...v[3], 0, 0, 0.3, 0.3); }
    for (const m of [-2.2, 2.2]) { const [lx, lz] = P(Math.max(6, edge - 0.5), m), cx = clamp(lx, t0 + 0.2, t1 - 0.2), cz = clamp(lz, z0 + 0.2, z1 - 0.2); this.sbox(cx - 0.18, h + 1.1, cz - 0.18, cx + 0.18, h + 1.34, cz + 0.18, 'white', '#3dff8a'); }
  }

  // drawing frame of a door: t along the wall (to the right seen from the street), y up from the threshold, o out of the wall
  _doorFrame(x, z, rot, y) {
    const nx = Math.sin(rot), nz = Math.cos(rot), rx = nz, rz = -nx, P = (t, o) => [x + rx * t + nx * o, z + rz * t + nz * o];
    const box = (t0, t1, y0, y1, o0, o1, hex) => { const a = P(t0, o0), b = P(t1, o1); this.pbox(Math.min(a[0], b[0]), y + y0, Math.min(a[1], b[1]), Math.max(a[0], b[0]), y + y1, Math.max(a[1], b[1]), hex); };
    const glow = (t0, t1, y0, y1, o0, o1, hex, name = 'lamp') => { const a = P(t0, o0), b = P(t1, o1); this.sbox(Math.min(a[0], b[0]), y + y0, Math.min(a[1], b[1]), Math.max(a[0], b[0]), y + y1, Math.max(a[1], b[1]), name, hex); };
    const sign = (n, t, yc, o, w, h, tint) => { const p = P(t, o); this.sign(n, p[0], y + yc, p[1], rot, w, h, tint); };
    const lamp = (t, yc, o, pool = 5, col = '#ffc98a', size = 0.7) => { const p = P(t, o); this.lamps.push({ x: p[0], y: y + yc, z: p[1], small: true, pool, col, size }); };
    const lantern = (t, yc, light = true) => { box(t - 0.07, t + 0.07, yc - 0.18, yc + 0.18, 0, 0.05, '#22252a'); box(t - 0.13, t + 0.13, yc + 0.15, yc + 0.21, 0.02, 0.3, '#22252a'); glow(t - 0.09, t + 0.09, yc - 0.14, yc + 0.15, 0.07, 0.25, '#ffd9a0'); box(t - 0.1, t + 0.1, yc - 0.18, yc - 0.14, 0.05, 0.26, '#22252a'); if (light) lamp(t, yc, 0.45); };
    const number = (n, t, yc, o = 0.02, s = 0.2) => { const q = String(n), w = s * 0.69; box(t - q.length * w / 2 - 0.035, t + q.length * w / 2 + 0.035, yc - s / 2 - 0.035, yc + s / 2 + 0.035, 0, o, '#f4f1ea'); [...q].forEach((c, i) => sign('dn_' + c, t + (i + 0.5 - q.length / 2) * w, yc, o + 0.012, w, s)); };
    // frame of an opening w x h: jambs, head, threshold and mat; the leaf sits deep inside it
    const opening = (w, h, hex, dp = 0.2, j = 0.13, mat = '#4a3a30') => { box(-w / 2 - j, -w / 2, 0, h + j, 0, dp, hex); box(w / 2, w / 2 + j, 0, h + j, 0, dp, hex); box(-w / 2, w / 2, h, h + j, 0, dp, hex); box(-w / 2 - j - 0.04, w / 2 + j + 0.04, h + j, h + j + 0.06, 0, dp + 0.05, hex); box(-w / 2, w / 2, 0, 0.035, 0, dp + 0.06, '#8d877c'); if (mat) box(-w * 0.42, w * 0.42, 0, 0.022, dp + 0.14, dp + 0.72, mat); };
    return { box, glow, sign, lamp, lantern, number, opening, P };
  }
  // frame around a painted shop door, in the colour of the shop
  _shopFrame(def, x, z, rot, y) {
    const F = this._doorFrame(x, z, rot, y), c = _c.set(def.band), l = c.getHSL({}).l, hex = '#' + (l < 0.12 ? c.lerp(new THREE.Color('#8a7a90'), 0.45) : l > 0.4 ? c.multiplyScalar(0.72) : c).getHexString();
    F.box(-0.58, -0.46, 0, 2.2, 0, 0.15, hex); F.box(0.46, 0.58, 0, 2.2, 0, 0.15, hex); F.box(-0.62, 0.62, 2.2, 2.33, 0, 0.24, hex); F.box(-0.42, 0.42, 0, 0.02, 0.18, 0.78, def.band);
    
  }

  // w: the want record; width: metres of shop front the portal replaces (0 = plain wall)
  _doorArt(w, b, x, z, rot, y, num, rng, width) {
    const F = this._doorFrame(x, z, rot, y), pick = (a) => a[(rng() * a.length) | 0], shade = (hex, k, to = '#000000') => '#' + _c.set(hex).lerp(new THREE.Color(to), k).getHexString(), WHITE = '#fbf8f1', st = w.st;
    if (st === 'house') {
      const leaf = pick(['d_panel', 'd_panel', 'd_louvre', 'd_plank', 'd_glassw']), c = pick(['#d8483c', '#2f8f8a', '#3a6fb5', '#c8803a', '#4f8a4a', '#e0a030', '#8a4a8a', '#7a4a2a']), cap = pick(['#b0563a', '#6f7a80', '#8c4a3a', '#3f7f7a']);
      F.box(-0.95, 0.95, 0, 2.62, 0, 0.05, WHITE); F.opening(1.0, 2.15, WHITE, 0.24, 0.15, null); F.sign(leaf, 0, 1.075, 0.075, 1.0, 2.15, c);
      F.box(-1.0, 1.0, 0, 0.13, 0.2, 0.62, '#d9d0c0'); F.box(-0.42, 0.42, 0.13, 0.15, 0.27, 0.6, shade(c, 0.45));
      // porch roof on two brackets
      F.box(-1.15, 1.15, 2.66, 2.76, 0, 1.05, WHITE); F.box(-1.22, 1.22, 2.76, 2.86, 0, 1.12, cap); F.box(-1.05, 1.05, 2.86, 2.96, 0, 0.75, cap);
      for (const s of [-1.0, 1.0]) { F.box(s - 0.05, s + 0.05, 2.1, 2.66, 0, 0.09, WHITE); F.box(s - 0.05, s + 0.05, 2.54, 2.66, 0.09, 0.75, WHITE); }
      F.lantern(-0.79, 1.86); F.number(num, 0.82, 1.62, 0.07, 0.17);
    } else if (st === 'villa') {
      F.opening(1.5, 2.45, '#4a4038', 0.2, 0.14, '#5a4a3a'); F.sign('d_pivot', 0, 1.225, 0.06, 1.5, 2.45, pick(['#b87a48', '#a5683c', '#c08a5a'])); F.box(0.5, 0.56, 0.5, 1.95, 0.12, 0.18, '#d8d8dc');
      F.lantern(-1.2, 1.9); F.lantern(1.2, 1.9, false); F.glow(-1.5, 1.5, 2.93, 2.98, 0.25, 0.32, '#ffd9a0');
      for (const s of [-1.35, 1.35]) { F.box(s - 0.3, s + 0.3, 0, 0.5, 0.35, 0.95, '#c8643c'); const p = F.P(s, 0.65); this.tpl(this.T.bush, p[0], 0.4, p[1], s, 0.55, M_FOL); }
    } else if (st === 'flat' || st === 'portal' || st === 'safe' || st === 'hotel') {
      const hotel = st === 'hotel', safe = st === 'safe', accent = safe ? '#1a7f8e' : hotel ? '#7a1f30' : w.accent, W = width || 2.9, H = width ? 4.38 - y : 3.05, one = W < 2.05, dw = one ? 1.0 : 1.4, dh = 2.3, base = _c.set(w.tint || '#e8e0d0').getHSL({}).l, wall = safe ? '#fff3dc' : hotel ? '#f6e9d2' : shade(w.tint || '#e8e0d0', base > 0.6 ? 0.1 : 0.25, base > 0.6 ? accent : '#ffffff');
      F.box(-W / 2, W / 2, 0, H, 0, 0.1, wall); F.box(-W / 2, W / 2, 0, 0.75, 0.1, 0.13, shade(accent, 0.25)); if (width) F.box(-W / 2, W / 2, 3.42, 3.56, 0, 0.17, accent);
      const G = (t0, t1, y0, y1, o0, o1, hex) => F.box(t0, t1, y0, y1, o0 + 0.1, o1 + 0.1, hex), j = 0.15, frame = hotel ? '#e0b860' : shade(accent, 0.12);
      G(-dw / 2 - j, -dw / 2, 0, dh + j, 0, 0.24, frame); G(dw / 2, dw / 2 + j, 0, dh + j, 0, 0.24, frame); G(-dw / 2, dw / 2, dh, dh + j, 0, 0.24, frame); G(-dw / 2 - j - 0.05, dw / 2 + j + 0.05, dh + j, dh + j + 0.09, 0, 0.3, frame);
      if (!width) { G(-1.25, 1.25, 2.62, 2.74, 0, 1.05, WHITE); G(-1.3, 1.3, 2.74, 2.84, 0, 1.1, accent); }
      F.sign(hotel ? 'd_gold' : one ? pick(['d_glassw', 'd_panel']) : 'd_portal', 0, dh / 2, 0.145, dw, dh, hotel ? '#ffffff' : safe ? '#a8e2d2' : pick(['#e8dcc4', '#8fc0b8', '#c98a54', '#d86a58', '#7fa8c8', '#b8b0a4']));
      F.box(-dw / 2, dw / 2, 0, 0.05, 0.1, 0.4, '#8d877c'); F.glow(-dw / 2 + 0.1, dw / 2 - 0.1, dh - 0.035, dh - 0.005, 0.2, 0.32, '#ffe2b0'); F.lamp(0, 2.0, 0.7, 6, '#ffd09a', 0.01);
      if (hotel) { F.box(-0.75, 0.75, 0, 0.018, 0.4, 2.6, '#a01f34'); F.sign('dx_hotel', 0, dh + 0.52, 0.12, Math.min(1.9, W - 0.2), 0.4); } else F.box(-dw * 0.4, dw * 0.4, 0, 0.02, 0.5, 1.05, shade(accent, 0.5));
      const s = dw / 2 + j + 0.2, room = W / 2 - dw / 2 - j;
      if (room > 0.3) { const L = (t) => { F.box(t - 0.13, t + 0.13, 2.12, 2.18, 0.1, 0.38, '#22252a'); F.glow(t - 0.09, t + 0.09, 1.84, 2.12, 0.14, 0.32, '#ffd9a0'); F.box(t - 0.1, t + 0.1, 1.8, 1.84, 0.1, 0.33, '#22252a'); F.lamp(t, 1.98, 0.5, 4.5); }; L(-s); if (hotel || W > 3.5) L(s); }
      if (!hotel) { const nt = room > 0.42 ? s : 0, ny = room > 0.42 ? 1.72 : dh + 0.45; const p = this._doorFrame(...F.P(0, 0.1), rot, y); p.number(num, nt, ny, 0.025, room > 0.42 && room < 0.6 ? 0.15 : 0.19); if (room > 0.42) { p.box(nt - 0.08, nt + 0.08, 1.15, 1.45, 0, 0.03, '#b9bec0'); p.box(nt - 0.04, nt + 0.04, 1.2, 1.4, 0.03, 0.04, '#33383a'); } }
      if (room > 0.95 && !hotel) for (let r = 0; r < 3; r++) F.box(s + 0.22, s + 0.82, 1.05 + r * 0.24, 1.26 + r * 0.24, 0.1, 0.17, r % 2 ? '#c9a24a' : '#b8923f'); // letter boxes
      if (safe) F.sign('s_miramar', 0, 3.97, 0.125, Math.min(W - 0.15, 3.4), Math.min(W - 0.15, 3.4) * 120 / 640); // above the awning of the shop next door
    } else if (st === 'lobby') {
      const bank = w.style === 'bank', val = w.style === 'val', stone = bank ? '#efe8da' : val ? '#1d1e24' : pick(['#3a4250', '#5a4a40', '#d9d2c4', '#2f4a4a']), metal = bank ? '#0b3d5c' : val ? '#d8a94a' : '#c9d0d4', H = 4.42 - y;
      F.box(-2, 2, 0, H, 0, 0.14, stone); const D = this._doorFrame(...F.P(0, 0.14), rot, y); D.opening(2.4, 2.4, metal, 0.26, 0.14, '#2c2f33'); D.sign('d_auto', 0, 1.2, 0.06, 2.4, 2.4, val ? '#ffe9c0' : '#ffffff');
      D.sign(val ? 'c_valcarcel' : bank ? 'dx_banco' : 'dx_entrada', 0, 2.83, 0.03, val ? 3.4 : bank ? 3 : 1.7, val ? 3.4 * 32 / 440 : bank ? 0.3 : 0.36);
      D.box(-2.25, 2.25, 3.2, 3.36, -0.14, 1.75, metal); D.box(-2.2, 2.2, 3.36, 3.44, -0.14, 1.7, stone); D.glow(-1.9, 1.9, 3.15, 3.2, 1.35, 1.5, '#ffe6c0'); D.lamp(0, 3.0, 1.2, 8, '#ffe0b0', 0.01);
      for (const s of [-1.72, 1.72]) { D.glow(s - 0.04, s + 0.04, 0.3, 2.9, 0, 0.05, val ? '#ffcf80' : '#ffe6c0'); if (bank) D.box(s - 0.22, s + 0.22, 0, 3.2, 0.05, 0.42, WHITE); }
      if (bank) this.sign('r_banco', ...(([p, q]) => [p, 5.75, q])(F.P(0, 0.2)), rot, 11, 11 * 110 / 640);
    } else if (st === 'auto') {
      const n = w.wide ? 2 : 1, W = 2.4 * n, h = 2.4; F.opening(W, h, '#c3cbce', 0.3, 0.14, '#2c2f33');
      for (let k = 0; k < n; k++) F.sign('d_auto', (k - (n - 1) / 2) * 2.4, h / 2, 0.08, 2.4, h, '#ffffff'); if (n > 1) F.box(-0.05, 0.05, 0, h, 0.08, 0.2, '#c3cbce');
      F.box(-W / 2 - 0.2, W / 2 + 0.2, h + 0.2, h + 0.68, 0, 0.32, w.tint || '#24303a'); F.sign(w.id === 'hospital' ? 'dx_urgencias' : b.kind === 'hotel' ? 'dx_hotel' : 'dx_entrada', 0, h + 0.44, 0.34, 1.8, 0.36); F.glow(-W / 2 + 0.2, W / 2 - 0.2, h - 0.04, h, 0.16, 0.26, '#fff0d8'); F.lamp(0, 2.1, 0.9, 8, '#ffe6c0', 0.01);
    } else if (st === 'steel') {
      const tint = w.tint || pick(['#3f8f8a', '#c8643c', '#3a6fa5', '#d8a030']); F.box(-0.85, 0.85, 0, 2.55, 0, 0.05, '#cfc8ba'); F.opening(1.0, 2.15, '#f2c230', 0.22, 0.12, '#33363a'); F.sign('d_steel', 0, 1.075, 0.075, 1.0, 2.15, tint);
      F.box(-0.95, 0.95, 2.5, 2.58, 0, 0.8, shade(tint, 0.25)); F.lantern(0.82, 1.95); if (w.id === 'garage') F.sign('dx_oficina', 0, 2.78, 0.06, 1.5, 0.37); else F.number(num, -0.82, 1.65, 0.07, 0.16);
    } else if (st === 'kiosk' || st === 'shop') {
      const big = st === 'shop', w1 = big ? 1.4 : 0.95, tint = w.tint || '#2b7a78'; F.box(-w1 / 2 - 0.3, w1 / 2 + 0.3, 0, 2.62, 0, 0.06, WHITE); F.opening(w1, 2.15, tint, 0.2, 0.12, shade(tint, 0.4)); F.sign(big ? 'd_portal' : 'd_glassw', 0, 1.075, 0.085, w1, 2.15, big ? '#ffffff' : shade(tint, 0.25, '#ffffff')); F.lantern(w1 / 2 + 0.27, 1.9); if (big) F.sign('dx_entrada', 0, 2.44, 0.22, 1.2, 0.24);
    } else if (st === 'motel') {
      F.box(-0.85, 0.85, 0, 2.62, 0, 0.05, WHITE); F.opening(1.0, 2.15, '#fbf3e6', 0.2, 0.12, '#2f8f8a'); F.sign('d_motel', 0, 1.075, 0.075, 1.0, 2.15, '#f0705a'); F.lantern(0.8, 1.9); F.number(w.num || 1, -0.76, 1.66, 0.07, 0.2); if (!w.kind) F.sign('dx_hotel', 0, 2.47, 0.21, 1.25, 0.27);
    } else if (st === 'gun') {
      F.box(-0.72, 0.72, 0, 2.62, 0, 0.09, '#3b2a22'); F.opening(1.0, 2.2, '#8a5a2a', 0.26, 0.12, '#2a2420'); F.sign('d_armour', 0, 1.1, 0.11, 1.0, 2.2, '#b8a898'); F.sign('dx_entrada', 0, 2.47, 0.28, 0.95, 0.2); F.lamp(0, 2.2, 0.6, 5, '#ff9a5a', 0.4); F.glow(-0.4, 0.4, 2.16, 2.2, 0.14, 0.24, '#ffb070');
    } else if (st === 'cine') {
      for (const s of [-1.35, 1.35]) { const D = this._doorFrame(...F.P(s, 0), rot, y); D.opening(1.9, 2.4, '#e0b050', 0.24, 0.12, null); D.sign('d_cine', 0, 1.2, 0.08, 1.9, 2.4, '#ffffff'); }
      F.box(-0.25, 0.25, 0, 2.52, 0, 0.3, '#7a0f1c'); F.box(-2.6, 2.6, 2.6, 3.1, 0, 0.34, '#7a0f1c'); F.sign('dx_entrada', 0, 2.85, 0.36, 2, 0.4, '#ffe0a0'); F.box(-2.3, 2.3, 0, 0.018, 0.3, 2.4, '#a01f34'); F.lamp(0, 2.4, 0.9, 7, '#ffd09a', 0.01);
    } else if (st === 'club') {
      F.sign('d_club', 0, 1.6, -0.43, 3.4, 3.2, '#ffffff'); F.box(-1.6, 1.6, 0, 0.018, 0, 2.6, '#5a1f5a');
    } else if (st === 'stage') {
      F.sign('d_plank', 0, 1.125, 0.17, 1.5, 2.25, '#c84a84'); F.box(-0.5, 0.5, 0, 0.02, 0.25, 0.85, '#35b3aa');
    } else if (st === 'aero') { // over the leaf that is already there (tower, aeroclub)
      const tower = w.id === 'tower', o = tower ? 0.225 : 0.165; F.sign(tower ? 'd_auto' : 'd_plank', 0, tower ? 1.25 : 1.175, o, tower ? 2.1 : 1.4, tower ? 2.5 : 2.35, tower ? '#ffffff' : '#d88a50'); F.box(-0.6, 0.6, 0, 0.02, 0.35, 1.0, '#33363a'); F.lantern(tower ? 1.75 : 1.25, 1.9); if (tower) F.sign('dx_entrada', 0, 2.75, o, 1.3, 0.28);
    }
  }
  _hutArt(h, x, z, y, b) {
    const F = this._doorFrame(x, z, h.heading, y), wall = b.kind === 'office' ? '#cfccc4' : '#efe8da';
    if (!h.pent) { F.box(-1.3, 1.3, 0, 2.55, -2.4, 0, wall); F.box(-1.42, 1.42, 2.55, 2.7, -2.52, 0.7, '#c8643c'); this.pbox(h.x - 0.25, y + 2.7, h.z - 0.25, h.x + 0.25, y + 3.2, h.z + 0.25, '#8d9399');
      const a = F.P(-1.3, -2.4), c = F.P(1.3, 0); this.collider(Math.min(a[0], c[0]), Math.min(a[1], c[1]), Math.max(a[0], c[0]), Math.max(a[1], c[1]), y + 2.7, { y0: y });
    } else F.box(-1.3, 1.3, 2.6, 2.75, 0, 0.9, '#c8643c');
    F.opening(1.0, 2.1, '#f2c230', 0.2, 0.12, '#33363a'); F.sign('d_roof', 0, 1.05, 0.06, 1.0, 2.1, '#9fc4cc'); F.lantern(0.86, 1.9);
  }

  // ------------------------------------------------------------------------- outskirts (ground beyond the city, hills, sea floor)
  _genOutskirts() {
    const extra = [];
    // base land plane (under everything)
    { const b = this.B(M_GROUND, 0, 0); b.t = G_DRYGRASS; b.color('#c4cdb2'); // 0.5 m deep under the city (8 cm would flicker through roads and lots in the distance), 8 cm around it.
      const L = 3000, Z1 = BZ1, P0 = -1010, PA = 850, PB = BZ1 + 60, QX = -1260, QZ = -1060, QE = 380; // [QX, CX0] and [QZ, CZ0]: campo.js. [P0, CX0] x [PA, PB]: salt pans of the valley (see _genAirport)
      b.hquad(-L, -L, PROM_X1, QZ, -0.08, 40); b.hquad(QE, QZ, PROM_X1, CZ0, -0.08, 40); b.hquad(-L, QZ, QX, PA, -0.08, 40); b.hquad(-L, PB, PROM_X1, L, -0.08, 40); b.hquad(CX0, Z1, PROM_X1, PB, -0.08, 40); b.hquad(-L, PA, P0, PB, -0.08, 40);
      b.hquad(CX0, CZ0, PROM_X1, Z1, -0.5, 40); }
    // sand beach + sea floor profile
    {
      const b = this.B(M_GROUND, 0, 0); b.t = G_SAND;
      const S = AIRPORT.seaPlatform, xs = [PROM_X1, S[1], 455, 466, 476, 495, 540, 700, 1400, 3000], ys = [0, 0, 0, -0.45, -0.85, -1.5, -2.8, -6, -12, -20];
      const cols = ['#ffffff', '#fbf6ea', '#fbf6ea', '#d9c9a0', '#b9a983', '#a49674', '#8f8466', '#7b7258', '#6a634d', '#5a5442'];
      const zs = []; for (let z = QUAY_Z + 18; z <= 2600; z += 100) zs.push(Math.min(z, 2600)); zs.push(S[2], S[3]); zs.sort((p, q) => p - q);
      for (let j = 0; j < zs.length - 1; j++) for (let i = 0; i < xs.length - 1; i++) {
        const za = zs[j], zb = zs[j + 1];
        if (i === 0 && za >= S[2] && zb <= S[3]) continue; // the runway platform lies here
        const idx = [];
        for (const [x, y, c, z] of [[xs[i], ys[i], cols[i], zb], [xs[i + 1], ys[i + 1], cols[i + 1], zb], [xs[i + 1], ys[i + 1], cols[i + 1], za], [xs[i], ys[i], cols[i], za]]) {
          b.color(c); idx.push(b.v(x, y, z, 0, 1, 0, x / 8, -z / 8));
        }
        b.tri(idx[0], idx[1], idx[2]); b.tri(idx[0], idx[2], idx[3]);
      }
      // quay continues north (-z) outside the city
      b.t = G_PORT; b.color('#ffffff'); b.hquad(PROM_X0, -2600, SHORE_X, -600, 0.0, 16);
      b.t = G_CURB; b.quad(SHORE_X, -8, -600, SHORE_X, -8, -2600, SHORE_X, 0, -2600, SHORE_X, 0, -600, 0, 0, 500, 2);
      b.quad(SHORE_X, -8, QUAY_Z + 18, SHORE_X, -8, -600, SHORE_X, 0, -600, SHORE_X, 0, QUAY_Z + 18, 0, 0, 60, 2);
    }
    // hills: a horseshoe (north, west, south; half circles of the inner radius joined by a straight side in the west), open
    // to the sea and cut by a valley west of the runway, where the salt pans go on
    {
      // single-sided (the open ends of the ring must stay culled from the back)
      const b = new Bucket({}); const rng = makeRng(4242);
      const A0 = 0.42 * Math.PI, A1 = 1.58 * Math.PI, NA = LOWQ ? 132 : 210, NS = LOWQ ? 28 : 44, DZ = BZ1 - 600, RZ = AIRPORT.runway.z;
      const half = (L) => L.flatMap((v, i) => (i ? [(v + L[i - 1]) / 2, v] : [v])), fine = (L) => { const q = half(L); if (LOWQ) return q; const o = []; for (let i = 0; i < q.length; i++) { o.push(q[i]); if (i < q.length - 1) { const a = q[Math.max(0, i - 1)], b = q[i], c = q[i + 1], d = q[Math.min(q.length - 1, i + 2)]; o.push((9 * (b + c) - a - d) / 16); } } return o; }, R = fine([1235, 1300, 1390, 1500, 1640, 1810, 2010, 2260, 2600]), HB = fine([0, 22, 58, 104, 152, 206, 246, 214, 120]);
      const ray = []; // [cos, sin, centre z, angle for the noise]
      for (let i = 0; i <= NA; i++) { const a = A0 + (Math.PI - A0) * i / NA; ray.push([Math.cos(a), Math.sin(a), DZ, a]); }
      for (let i = 1; i <= NS; i++) ray.push([-1, 0, DZ * (1 - i / NS), Math.PI + i * 0.434 / NS]);
      for (let i = 1; i <= NA; i++) { const a = Math.PI + (A1 - Math.PI) * i / NA; ray.push([Math.cos(a), Math.sin(a), 0, a + 0.434]); }
      const wob = (x, z) => Math.sin(x * 0.011 + z * 0.007) * 0.5 + Math.sin(x * 0.023 - z * 0.019 + 1.7) * 0.3 + Math.sin(z * 0.041 + x * 0.013 + 0.6) * 0.2;
      // valley: flat within 185 m of the runway axis, closing slowly to the west
      const valley = (x, z) => { const d = Math.abs(z - RZ), k = smoothstep(185, 430, d); return x > -1480 ? k : Math.max(k, smoothstep(-1480, -2080, x) * 0.62); };
      const Hk = (k, x, z, a) => { const n = Math.sin(a * 7.3) * 0.5 + Math.sin(a * 13.1 + 1.3) * 0.3 + Math.sin(a * 29.7 + 0.4) * 0.2; const g = 1 - Math.abs(Math.sin(x * 0.0173 + Math.sin(z * 0.009) * 2.1 + z * 0.0061)), g2 = Math.sin(x * 0.047 + z * 0.033) * Math.sin(z * 0.051 - x * 0.029); /* spurs and gullies */ return k === 0 ? -0.5 : -0.5 + HB[k] * Math.max(0.12, 0.7 + 0.30 * n + 0.40 * wob(x * 0.58, z * 0.58) + 0.20 * g * g + 0.05 * g2) * (x < 0 ? valley(x, z) : 1); };
      // both ends sink into the plain before the coast
      const grid = ray.map(([c, s, cz, a], i) => { const e = smoothstep(0, LOWQ ? 26 : 41, Math.min(i, ray.length - 1 - i)); return R.map((r, k) => { const x = c * r, z = cz + s * r, y = Hk(k, x, z, a); return [x, y > 0 ? y * e - (1 - e) * 0.5 : y, z]; }); });
      const c0 = new THREE.Color('#6f7f48'), c1 = new THREE.Color('#8a8354'), c2 = new THREE.Color('#a3917a'), cw = new THREE.Color('#4c6238'), cc = new THREE.Color();
      const NI = ray.length, at = (i, k) => grid[clamp(i, 0, NI - 1)][clamp(k, 0, R.length - 1)], vid = [];
      for (let i = 0; i < NI; i++) for (let k = 0; k < R.length; k++) {
        const P = at(i, k), a = at(i + 1, k), c = at(i - 1, k), d = at(i, k + 1), e = at(i, k - 1);
        const ux = a[0] - c[0], uy = a[1] - c[1], uz = a[2] - c[2], vx = d[0] - e[0], vy = d[1] - e[1], vz = d[2] - e[2];
        let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = (Math.hypot(nx, ny, nz) || 1) * (ny < 0 ? -1 : 1); nx /= l; ny /= l; nz /= l;
        const w = wob(P[0] * 2.3, P[2] * 2.3);
        cc.copy(c0).lerp(c1, clamp(P[1] / 170 + w * 0.22, 0, 1)).lerp(c2, clamp((1 - ny) * 3.4 - 0.3 + w * 0.12, 0, 0.8)).lerp(cw, clamp(wob(P[0] * 1.7 + 300, P[2] * 1.7 - 90) * 1.6 - (1 - ny) * 1.2 + 0.1, 0, 0.7)); // woods in the damp folds
        b.rgb(cc.r, cc.g, cc.b); vid.push(b.v(P[0], P[1], P[2], nx, ny, nz));
      }
      for (let i = 0; i < NI - 1; i++) for (let k = 0; k < R.length - 1; k++) { const q = i * R.length + k, p = [vid[q], vid[q + R.length], vid[q + R.length + 1], vid[q + 1]]; b.tri(p[0], p[1], p[2]); b.tri(p[0], p[2], p[3]); }
      extra.push([b, LOWQ ? M_PROPBIG : M_HILL, false]);
      this._rasterTerrain(b);
      // scattered distant trees on the hills (always outside the dynamic shadow box: no casting)
      const fbs = [0, 1, 2, 3].map(() => new Bucket({ sway: true })), nr = ray.length - 1; // one per quarter of the horizon
      const NT = LOWQ ? 600 : 2000; let cu = 0, cr = 0; // in copses of a dozen, with a few on their own
      for (let k = 0; k < NT; k++) {
        const lone = rng() < 0.12; if (lone || k % 13 === 0) { cu = rng() * nr; cr = 1250 + rng() * 620; }
        const u = clamp(cu + (lone ? 0 : (rng() + rng() - 1) * nr * 0.007), 0, nr - 0.01), i = Math.min(nr - 1, u | 0), f = u - i, rr = cr + (lone ? 0 : (rng() + rng() - 1) * 46), A = ray[i], B = ray[i + 1];
        const x = lerp(A[0], B[0], f) * rr, z = lerp(A[2] + A[1] * rr, B[2] + B[1] * rr, f);
        if (Math.abs(z - RZ) < 190 && x < 0) continue;
        const y = this.terrainHeight(x, z) - 0.6;
        appendTemplate(fbs[(x > 0 ? 1 : 0) + (z > DZ / 2 ? 2 : 0)], this.T.farTree, x, Math.max(-0.5, y), z, rng() * TAU, 0.75 + rng() * 0.8);
      }
      for (const fb of fbs) extra.push([fb, M_FOL, false]);
    }
    this._extra = extra;
  }

  // Height field of the land outside the city, sampled from the triangles of the hill bucket, so terrainHeight always agrees
  // with the mesh whatever shape MUNDO gives it. 8 m cells covering the hard flight envelope.
  _rasterTerrain(b) {
    const CS = 8, [fx0, fx1, fz0, fz1] = FLIGHT.hard, X0 = fx0 - 150, Z0 = fz0 - 150;
    const NX = Math.ceil((fx1 + 150 - X0) / CS) + 1, NZ = Math.ceil((fz1 + 150 - Z0) / CS) + 1, h = new Float32Array(NX * NZ);
    const p = b.pos, ix = b.idx;
    for (let k = 0; k < b.ni; k += 3) {
      const a = ix[k] * 3, c = ix[k + 1] * 3, d = ix[k + 2] * 3;
      const ax = p[a], az = p[a + 2], cx = p[c], cz = p[c + 2], dx = p[d], dz = p[d + 2];
      const den = (cz - dz) * (ax - dx) + (dx - cx) * (az - dz); if (Math.abs(den) < 1e-6) continue;
      const i0 = Math.max(0, Math.ceil((Math.min(ax, cx, dx) - X0) / CS)), i1 = Math.min(NX - 1, Math.floor((Math.max(ax, cx, dx) - X0) / CS));
      const j0 = Math.max(0, Math.ceil((Math.min(az, cz, dz) - Z0) / CS)), j1 = Math.min(NZ - 1, Math.floor((Math.max(az, cz, dz) - Z0) / CS));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const x = X0 + i * CS, z = Z0 + j * CS;
        const u = ((cz - dz) * (x - dx) + (dx - cx) * (z - dz)) / den, v = ((dz - az) * (x - dx) + (ax - dx) * (z - dz)) / den, w = 1 - u - v;
        if (u < -1e-4 || v < -1e-4 || w < -1e-4) continue;
        const y = u * p[a + 1] + v * p[c + 1] + w * p[d + 1], q = j * NX + i;
        if (y > h[q]) h[q] = y;
      }
    }
    this._terr = { CS, X0, Z0, NX, NZ, h };
  }

  // ------------------------------------------------------------------------- meshes
  _buildMeshes() {
    const G = this.G;
    this.group = new THREE.Group(); this.group.name = 'world';
    G.scene.add(this.group);
    let calls = 0;
    this.lod = [];
    // pond island goes into the prop cells (no extra draw call / material)
    if (this.pond) {
      const P = this.pond;
      this.tpl(new Template().add(new THREE.CylinderGeometry(4, 5, 0.6, 12), M4(0, 0, 0), '#5a8f3a'), P.x + 6, 0.1, P.z - 3, 0, 1, M_PROP);
    }
    const cells = new Map();
    for (const [, b] of this._buckets) {
      if (b.cell >= 0) { let c = cells.get(b.cell); if (!c) cells.set(b.cell, c = [null, null, null]); c[b.tier] = b; continue; }
      const g = b.build(); if (!g) continue;
      if (b._brk) b._geo = [[g, 0]];
      const mesh = new THREE.Mesh(g, this.mats[b.mat]);
      mesh.matrixAutoUpdate = false; mesh.updateMatrix();
      mesh.receiveShadow = b.mat === M_GROUND || b.mat === M_BUILD;
      // buildings + big props are cheap casters (~35k tris for the whole city); small props / foliage are
      // the bulk of the triangles, so they only cast while their 100 m cell is near the shadow box (see update)
      mesh.castShadow = b.mat === M_BUILD || b.mat === M_PROPBIG || b.mat === M_RELIEF;
      const lodD = { [M_SIGN]: 480, [M_PROPBIG]: 1100, [M_RELIEF]: LOWQ ? 330 : 440, [M_SENAL]: LOWQ ? 110 : 190 }[b.mat];
      if (lodD) this.lod.push({ mesh, c: g.boundingSphere.center.clone(), r: g.boundingSphere.radius, d: lodD });
      if (b.mat === M_BUILD) this.lod.push({ mesh, c: g.boundingSphere.center.clone(), r: 0, d: 1e9 });
      if (b.mat === M_BUILD || b.mat === M_PROPBIG) mesh.layers.enable(1); // far city shadow casters
      mesh.name = 'w_' + ['ground', 'build', 'prop', 'fol', 'sign', 'propbig', 'relief', 'senal'][b.mat];
      this.group.add(mesh); calls++;
    }
    // fine cells: tiers concatenated into one geometry; update() picks the tier range with setDrawRange
    // far proxies are also merged per 2x2 cells ("super cells"): when all four cells are in the far band one draw
    // call replaces up to four
    this.superCells = [];
    const supers = new Map();
    for (const [cell, tiers] of cells) {
      const g = concatBuckets(tiers); if (!g) continue;
      const mesh = new THREE.Mesh(g, this.mats[M_FOL]);
      mesh.matrixAutoUpdate = false; mesh.updateMatrix(); mesh.name = 'w_cell' + cell;
      mesh.castShadow = true; mesh.receiveShadow = false;
      const l = { mesh, bb: g.boundingBox, ranges: g.userData.ranges, boxes: g.userData.boxes, box: new Float64Array(5), t: -1, d: 0, s: 0, e: 0, shS: 0, shE: 0 };
      // the shadow pass draws its own range (see update)
      mesh.onBeforeShadow = (r, o, c, sc, geo) => { geo.drawRange.start = l.shS; geo.drawRange.count = l.shE - l.shS; };
      mesh.onAfterShadow = (r, o, c, sc, geo) => { geo.drawRange.start = l.s; geo.drawRange.count = l.e - l.s; };
      this.lod.push(l);
      this.group.add(mesh); calls++;
      if (tiers[2] && tiers[2].ni) {
        const sk = (Math.floor(cell / NF) >> 1) * 100 + ((cell % NF) >> 1);
        let S = supers.get(sk); if (!S) supers.set(sk, S = { cells: [], buckets: [] });
        S.cells.push(l); S.buckets.push(tiers[2]);
      }
    }
    for (const [sk, S] of supers) {
      const g = concatBuckets(S.buckets); if (!g) continue;
      const mesh = new THREE.Mesh(g, this.mats[M_FOL]);
      mesh.matrixAutoUpdate = false; mesh.updateMatrix(); mesh.name = 'w_farcell' + sk;
      mesh.castShadow = false; mesh.receiveShadow = false; mesh.visible = false;
      this.superCells.push({ mesh, cells: S.cells, box: boxOf(g) });
      this.group.add(mesh);
    }
    for (const [b, mat, cast] of this._extra || []) {
      const g = b.build(); if (!g) continue;
      const mesh = new THREE.Mesh(g, this.mats[mat]);
      mesh.matrixAutoUpdate = false; mesh.updateMatrix();
      mesh.receiveShadow = mat === M_GROUND; mesh.castShadow = cast; mesh.name = 'w_far'; if (mat !== M_GROUND) this.lod.push({ mesh, c: g.boundingSphere.center.clone(), r: 0, d: 1e9 });
      this.group.add(mesh); calls++;
    }
    // breakable props: bucket vertex ranges -> ranges of the final geometries' position attributes
    for (const rec of this.props) {
      const segs = [];
      for (const sg of rec.segs) {
        const n = sg.v1 - sg.v0; if (!(n > 0)) continue;
        for (const [g, vo] of sg.b._geo || []) if (g) segs.push({ a: g.attributes.position, s: vo + sg.v0, n, save: null });
      }
      rec.segs = segs;
    }
    this._buckets.clear(); this._extra = null;
    // pond
    if (this.pond) {
      const P = this.pond;
      const geo = new THREE.CircleGeometry(1, 40); geo.rotateX(-Math.PI / 2);
      const mesh = this.pondMesh = new THREE.Mesh(geo, this._waterMat(true)); mesh.scale.set(P.rx, 1, P.rz); mesh.position.set(P.x, 0.05, P.z); mesh.renderOrder = 1; mesh.name = 'pond';
      this.group.add(mesh);
      calls += 1;
    }
    for (const id of ['taller2', 'taller3', 'tallerIsla', 'garage']) this.setLift(id, 0);
    // compiled with the rest during loading, so the first lamp or palm knocked down does not stall the game
    { const m = new THREE.Mesh(new THREE.BufferGeometry(), this._newPieceMat()); m.geometry.setAttribute('position', new THREE.Float32BufferAttribute(9, 3)); m.visible = false; m.name = 'w_warm'; this.group.add(m); }
    this.staticCalls = calls;
  }

  // ------------------------------------------------------------------------- sky
  _makeSky() {
    const U = this.U;
    this.skyU = {
      uZenith: { value: new THREE.Color() }, uHorizon: { value: new THREE.Color() }, uGround: { value: new THREE.Color() },
      uSunDir: { value: new THREE.Vector3() }, uSunCol: { value: new THREE.Color() }, uMoonDir: { value: new THREE.Vector3() },
      uNight: U.uNight, uTime: U.uTime, uSunset: { value: 0 }, uNoiseT: U.uNoiseT,
    };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.skyU, side: THREE.BackSide, depthWrite: false, fog: false,
      vertexShader: /* glsl */`
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          gl_Position = p.xyww;
        }`,
      fragmentShader: /* glsl */`
        uniform vec3 uZenith, uHorizon, uGround, uSunCol, uSunDir, uMoonDir;
        uniform float uNight, uTime, uSunset;
        varying vec3 vDir;
        float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
        uniform sampler2D uNoiseT;
        float noise(vec2 p) { return textureLod(uNoiseT, p * 0.03125, 0.0).g; }
        const mat2 RT = mat2(0.8, 0.6, -0.6, 0.8);
        float fbm(vec2 p) { float v = 0.0, a = 0.5; for (int i = 0; i < 3; i++) { v += a * noise(p); p *= 2.03; a *= 0.5; } return v + 0.0625; }
        // heaped clouds: rounded lumps (ridges of the noise) on a slow base
        float heap(vec2 p) { float v = 0.0, a = 0.5; for (int i = 0; i < ${LOWQ ? 3 : 5}; i++) { v += a * (i == 0 ? noise(p) : abs(2.0 * noise(p) - 1.0)); p = RT * p * 2.17 + 3.1; a *= 0.46; } return v; }
        void main() {
          vec3 d = normalize(vDir);
          float h = d.y;
          // under the horizon the sky goes on with the colour of the horizon itself: the far sea fades to exactly this (see
          // _makeWater), so there is no line between them at any height
          vec3 dh = normalize(vec3(d.x, max(h, 0.0), d.z)); float hh = max(h, 0.0);
          vec3 col = mix(uHorizon, uZenith, pow(smoothstep(0.0, 0.85, hh), 0.55));
          // sunset glow band toward the sun
          float sd = max(dot(dh, uSunDir), 0.0);
          float band = exp(-hh * 6.0);
          col += uSunCol * band * pow(sd, 3.0) * (0.35 + 0.9 * uSunset);
          col = mix(col, vec3(1.0, 0.45, 0.55) * 0.9, band * uSunset * 0.25 * (1.0 - sd));
          if (h < 0.0) col = mix(col, uGround, 1.0 - smoothstep(-0.6, -0.25, h));
          // sun disc + halo
          float sunVis = smoothstep(-0.06, 0.02, uSunDir.y);
          sd = max(dot(d, uSunDir), 0.0);
          // small HDR disc (bloom gives it a soft glow), tinted with the sun colour; wide soft halo
          col += uSunCol * (smoothstep(0.99994, 0.99998, sd) * 24.0 + pow(sd, 2400.0) * 2.5 + pow(sd, 260.0) * 0.45 + pow(sd, 30.0) * 0.16) * sunVis;
          // clouds: a veil of high streaks and a layer of heaps lit from the side of the sun
          if (h > 0.0) {
            vec2 cp = d.xz / (h + 0.13) * 1.35 + vec2(uTime * 0.004, uTime * 0.0015);
            vec3 cDay = mix(vec3(1.0), uHorizon * 1.15, 0.12);
            vec3 cLit = mix(cDay, uSunCol * 1.25 + vec3(0.28, 0.1, 0.14), uSunset * 0.85);
            vec3 cShade = mix(mix(uHorizon, uZenith, 0.35) * 0.72 + 0.16, vec3(0.5, 0.36, 0.52), uSunset * 0.8);
            vec3 cNight = uZenith * 1.9 + vec3(0.032, 0.032, 0.055);
            ${LOWQ ? '' : `float veil = smoothstep(0.45, 0.95, fbm(vec2(cp.x * 0.45 + cp.y * 0.8, cp.y * 0.5 - cp.x * 0.3) * 1.4 + 1.6 * noise(cp * 0.8) + 11.0)) * smoothstep(0.03, 0.4, h);
            col = mix(col, mix(cLit, cNight * 0.8, uNight), veil * 0.34);`}
            float big = ${LOWQ ? 'noise(cp * 0.42 + 5.0) * 0.62 + 0.19' : 'fbm(cp * 0.42 + 5.0)'}, n = heap(cp * 1.15) * 0.62 + big * 0.62;
            float c = smoothstep(0.585, 0.725, n) * smoothstep(0.0, 0.09, h);
            if (c > 0.002) {
              ${LOWQ ? 'float lit = 1.0 - smoothstep(0.6, 0.9, n) * 0.6;' : `vec2 to = normalize(uSunDir.xz + 1e-4) * (0.1 + 0.05 * (1.0 - max(uSunDir.y, 0.0)));
              float n2 = heap((cp - to) * 1.15) * 0.62 + big * 0.62, n3 = heap((cp + to) * 1.15) * 0.62 + big * 0.62;
              float lit = clamp(0.62 + (n2 - n3) * -1.9 - smoothstep(0.68, 0.95, n) * 0.3, 0.0, 1.0);`}
              vec3 cc = mix(mix(cShade, cLit, lit), cNight * (0.7 + 0.5 * lit), uNight);
              cc += uSunCol * pow(sd, 10.0) * (1.0 - c) * 0.7 * sunVis;
              col = mix(col, mix(uHorizon * (1.0 - 0.3 * uNight) + uSunCol * band * pow(sd, 3.0) * 0.3 * uSunset, cc, smoothstep(0.02, 0.22, h)), c * 0.93);
            }
          }
          // stars
          if (uNight > 0.01 && h > 0.0) {
            vec3 sp = floor(d * 260.0);
            float s = hash(sp);
            float star = step(0.9965, s) * (0.5 + 0.5 * sin(uTime * (2.0 + s * 6.0) + s * 40.0));
            vec3 f = fract(d * 260.0) - 0.5;
            star *= 1.0 - smoothstep(0.1, 0.5, length(f));
            col += vec3(0.9, 0.95, 1.0) * star * uNight * smoothstep(0.0, 0.3, h) * 1.6;
            ${LOWQ ? '' : `// milky band: tilted, patchy and faded toward the horizon so it never reads as a searchlight beam
            float mw = exp(-pow(dot(d, normalize(vec3(0.72, 0.42, -0.55))), 2.0) * 9.0);
            mw *= smoothstep(0.45, 0.85, fbm(vec2(dot(d, vec3(0.62, -0.78, 0.0)), dot(d, vec3(-0.35, -0.3, -0.89))) * 6.0 + 9.0)) * (0.5 + 0.5 * fbm(vec2(dot(d, vec3(0.62, -0.78, 0.0)), dot(d, vec3(-0.35, -0.3, -0.89))) * 17.0 + 9.0)) * smoothstep(0.2, 0.6, h);
            col += vec3(0.24, 0.22, 0.34) * mw * uNight * 0.45;`}
          }
          // moon
          float md = dot(d, normalize(uMoonDir));
          float moon = smoothstep(0.99955, 0.9997, md);
          if (moon > 0.0) col = mix(col, vec3(0.95, 0.95, 0.88) * (1.0 - noise(d.xy * 900.0) * 0.25), moon * uNight);
          col += vec3(0.5, 0.55, 0.7) * pow(max(md, 0.0), 300.0) * uNight * 0.4;
          col = clamp(col, 0.0, 60.0);
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    const geo = new THREE.SphereGeometry(2000, 32, 16);
    this.sky = new THREE.Mesh(geo, mat);
    this.sky.frustumCulled = false; this.sky.renderOrder = 900; // drawn after opaque geometry so covered pixels are skipped by the depth test
    this.G.scene.add(this.sky);
    this.G.scene.background = null;
    this.G.scene.fog = new THREE.Fog('#c4dcea', 200, 1400);
  }

  // ------------------------------------------------------------------------- ocean
  _makeWater() {
    const geo = new THREE.PlaneGeometry(2700, 6000, 90, 60); geo.rotateX(-Math.PI / 2);
    geo.translate(455 + 1350, 0, 0);
    this.water = new THREE.Mesh(geo, this._waterMat(false));
    this.water.position.y = WATER_Y; this.water.renderOrder = 1;
    this.water.receiveShadow = false;
    this.G.scene.add(this.water);
  }
  // one shader for the sea and for the pond of the park (pond: no swell, green water, water lilies, the trees mirrored in it)
  _waterMat(pond) {
    if (!this.waterU) {
      this.waterU = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
        uTime: { value: 0 }, uSunDir: { value: new THREE.Vector3() }, uSunCol: { value: new THREE.Color() }, uMoonDir: { value: new THREE.Vector3() },
        uZenith: { value: new THREE.Color() }, uHorizon: { value: new THREE.Color() }, uNight: { value: 0 }, uSunset: { value: 0 }, uFarK: { value: 1 }, uAmb: { value: new THREE.Color() },
      }]);
      this.waterU.uNoiseT = this.U.uNoiseT;
    }
    return new THREE.ShaderMaterial({
      uniforms: this.waterU, fog: true, transparent: true, depthWrite: true, name: pond ? 'pond' : 'sea',
      vertexShader: /* glsl */`
        #include <fog_pars_vertex>
        uniform float uTime;
        varying vec3 vW; varying vec2 vL;
        void main() {
          vL = position.xz;
          vec4 w = modelMatrix * vec4(position, 1.0);
          ${pond ? '' : `float fade = smoothstep(470.0, 520.0, w.x);
          w.y += (sin(w.x * 0.05 + uTime * 0.9) * 0.18 + sin(w.z * 0.07 + w.x * 0.02 + uTime * 1.3) * 0.12) * fade;`}
          vW = w.xyz;
          vec4 mvPosition = viewMatrix * w;
          gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: /* glsl */`
        #include <common>
        #include <fog_pars_fragment>
        uniform float uTime, uNight, uSunset, uFarK;
        uniform vec3 uSunDir, uSunCol, uMoonDir, uZenith, uHorizon, uAmb;
        uniform sampler2D uNoiseT;
        varying vec3 vW; varying vec2 vL;
        float noise(vec2 p) { return texture2D(uNoiseT, p * 0.03125).g; }
        float net(vec2 p) { return texture2D(uNoiseT, p).a; } // thin threads: foam and the light on the bottom
        float sandY(float x) {
          if (x < 455.0) return 0.0;
          if (x < 466.0) return mix(0.0, -0.45, (x - 455.0) / 11.0);
          if (x < 476.0) return mix(-0.45, -0.85, (x - 466.0) / 10.0);
          if (x < 495.0) return mix(-0.85, -1.5, (x - 476.0) / 19.0);
          if (x < 540.0) return mix(-1.5, -2.8, (x - 495.0) / 45.0);
          if (x < 700.0) return mix(-2.8, -6.0, (x - 540.0) / 160.0);
          return mix(-6.0, -12.0, clamp((x - 700.0) / 700.0, 0.0, 1.0));
        }
        void main() {
          vec2 p = vW.xz;
          float dist = length(cameraPosition - vW);
          float detail = 1.0 / (1.0 + dist * 0.004);
          vec2 g = vec2(0.0); float crest = 0.0;
          ${pond ? '' : `// analytic wave normal (sum of directional sines)
          vec4 dirs[4];
          dirs[0] = vec4(normalize(vec2(-1.0, 0.25)), 0.11, 1.1);
          dirs[1] = vec4(normalize(vec2(-0.7, -0.6)), 0.23, 1.7);
          dirs[2] = vec4(normalize(vec2(-0.2, 1.0)), 0.47, 2.3);
          dirs[3] = vec4(normalize(vec2(0.8, 0.4)), 0.9, 3.1);
          float amps[4]; amps[0] = 0.5; amps[1] = 0.3; amps[2] = 0.18; amps[3] = 0.1;
          // the swell bends and comes in patches, and each wave fades out before it is thinner than a pixel:
          // from the air plain sines would draw a comb across the whole bay
          float bend = (noise(p * 0.011) - 0.5) * 11.0 + (noise(p * 0.034 + 7.0) - 0.5) * 4.0;
          float swell = 0.3 + 1.1 * noise(p * 0.0052 + vec2(uTime * 0.012, 3.0));
          for (int i = 0; i < 4; i++) {
            float ph = dot(dirs[i].xy, p) * dirs[i].z + uTime * dirs[i].w + bend * (i > 1 ? 0.5 : 1.0);
            float seen = 1.0 - smoothstep(0.35, 1.5, fwidth(ph));
            g += dirs[i].xy * cos(ph) * amps[i] * dirs[i].z * seen * (i > 1 ? detail : swell / (1.0 + dist * 0.0012));
            crest += sin(ph) * amps[i] * seen * swell;
          }`}
          // small ripples in two sizes that cross each other
          float e = 0.35 + dist * 0.004;
          vec2 q1 = p * 0.6 + uTime * vec2(0.4, 0.13), q2 = p * 1.9 - uTime * vec2(0.25, 0.6);
          float n1 = noise(q1);
          g += (vec2(noise(q1 + vec2(e, 0.0)), noise(q1 + vec2(0.0, e))) - n1) * ${pond ? '0.16' : '0.32'} * detail / e;
          ${LOWQ ? '' : `float n2 = noise(q2);
          g += (vec2(noise(q2 + vec2(e, 0.0)), noise(q2 + vec2(0.0, e))) - n2) * ${pond ? '0.05' : '0.2'} * detail / (e * (1.0 + dist * 0.02));`}
          vec3 N = normalize(vec3(-g.x, 1.0, -g.y));
          vec3 V = normalize(cameraPosition - vW);
          vec3 R = reflect(-V, N); R.y = abs(R.y);
          float fres = 0.02 + 0.98 * pow(1.0 - max(dot(N, V), 0.0), 5.0);
          vec3 sky = mix(uHorizon, uZenith, smoothstep(0.0, 0.7, R.y));
          ${LOWQ ? '' : `{ vec2 cq = R.xz / (R.y + 0.14) * 1.5 + uTime * 0.005; float ck = smoothstep(0.5, 0.8, noise(cq) * 0.65 + noise(cq * 2.7) * 0.35) * smoothstep(0.02, 0.2, R.y); // clouds
            sky = mix(sky, mix(vec3(0.95), uHorizon * 1.2, 0.35 + 0.5 * uSunset) * (1.0 - 0.9 * uNight), ck * 0.55); }`}
          vec3 amb = uAmb, lit = amb * 0.9 + uSunCol * max(uSunDir.y, 0.0) * 0.45;
          ${pond ? `float rim = length(vL), depth = (1.0 - rim) * 9.0;
          { float az = atan(R.z, R.x) * 5.0, th = 0.13 + 0.2 * noise(vec2(az * 1.7, 3.0)) + 0.05 * noise(vec2(az * 9.0, 8.0)); // the trees of the far bank
            sky = mix(sky, uHorizon * vec3(0.13, 0.2, 0.1) + vec3(0.004, 0.006, 0.004), 1.0 - smoothstep(th - 0.03, th + 0.03, R.y)); }
          vec3 base = mix(vec3(0.34, 0.40, 0.18), mix(vec3(0.09, 0.24, 0.17), vec3(0.03, 0.11, 0.11), smoothstep(1.5, 6.0, depth)), smoothstep(0.0, 1.6, depth));
          base *= 0.8 + 0.4 * noise(p * 0.3 + uTime * 0.03);` : `float port = step(vW.z, -380.0);
          float depth = mix(-0.6 - sandY(vW.x), 9.0, port); // isla.js swaps sandY for its own bed round the island, and the lines of base and alpha
          vec3 shallow = vec3(0.34, 0.88, 0.76), mid = vec3(0.04, 0.52, 0.60), deep = vec3(0.012, 0.17, 0.30);
          vec3 base = mix(shallow, mid, smoothstep(0.0, 2.2, depth));
          base = mix(base, deep, smoothstep(2.0, 9.0, depth));
          base *= 1.0 - 0.32 * smoothstep(0.55, 0.75, noise(p * 0.045 + 4.0)) * smoothstep(0.6, 2.0, depth) * (1.0 - smoothstep(4.0, 9.0, depth)); // sea grass on the bottom
          float caus = net(p * 0.07 + uTime * 0.012 + g * 0.03) + net(p.yx * 0.081 - uTime * 0.01); // light of the waves on the sand
          base *= 1.0 + 0.5 * caus * (1.0 - smoothstep(0.8, 3.0, depth)) * detail;
          base += vec3(0.02, 0.16, 0.13) * clamp(crest * 0.9 + 0.1, 0.0, 1.0) * (0.4 + 0.6 * pow(max(dot(-V, uSunDir), 0.0), 2.0)); // light through the crests`}
          vec3 col = base * lit;
          col = mix(col, sky, fres * ${pond ? '0.95' : '0.88'});
          float sunS = pow(max(dot(R, uSunDir), 0.0), 220.0) * 3.5 + pow(max(dot(R, uSunDir), 0.0), 18.0) * 0.12;
          col += uSunCol * sunS * smoothstep(-0.05, 0.05, uSunDir.y);
          float moonS = pow(max(dot(R, normalize(uMoonDir)), 0.0), 120.0);
          col += vec3(0.6, 0.65, 0.8) * moonS * uNight * 1.2;
          ${pond ? `float fo = 0.0;
          { // water lilies in the quiet corners
            vec2 c = floor(p / 1.15), f = fract(p / 1.15) - 0.5; float h = texture2D(uNoiseT, (c + 0.5) / 512.0).r, h2 = texture2D(uNoiseT, (c + vec2(37.5, 11.5)) / 512.0).r;
            f -= (vec2(h2, fract(h * 7.0)) - 0.5) * 0.35; float r = length(f), a = atan(f.y, f.x) + h * 6.28, k = smoothstep(0.56, 0.62, noise(c * 1.15 * 0.13 + 2.0)) * step(0.35, h) * step(rim, 0.95);
            float pad = k * (1.0 - smoothstep(0.25 + 0.1 * h2, 0.27 + 0.1 * h2, r)) * smoothstep(0.1, 0.16, abs(a - 6.2831853 * floor(a / 6.2831853 + 0.5)) + 0.1 * step(r, 0.03));
            vec3 pc = vec3(0.16, 0.36, 0.1) * (0.75 + 0.5 * h2) * (0.85 + 0.3 * smoothstep(0.1, 0.0, abs(fract(a * 1.6) - 0.5)));
            if (h > 0.86) { float pt = 0.13 + 0.035 * cos(a * 8.0); pc = mix(pc, mix(vec3(0.95, 0.85, 0.3), vec3(0.92, 0.5, 0.62), smoothstep(0.03, 0.05, r)), 1.0 - smoothstep(pt - 0.01, pt, r)); }
            col = mix(col, pc * (lit * 1.5 + 0.02), pad); }
          float alpha = mix(0.6, 0.97, smoothstep(0.0, 1.2, depth));` : `// night reflections of the lit seafront: trace the reflected ray to the shoreline plane and pick up
          // promenade lamps / window light there; wave normals stretch them into vertical streaks
          if (uNight > 0.01 && R.x < -0.02 && vW.x > 456.0) {
            float tt = (455.0 - vW.x) / R.x;
            vec3 hp = vW + R * tt;
            float hy = smoothstep(-1.0, 3.0, hp.y) * (1.0 - smoothstep(14.0, 45.0, hp.y));
            float lmp = pow(0.5 + 0.5 * cos(hp.z * 0.37), 12.0) * (1.0 - smoothstep(5.0, 12.0, hp.y));
            float win = smoothstep(0.6, 0.92, noise(vec2(hp.z * 0.11, floor(hp.y * 0.3) * 7.3)));
            float sh = (lmp * 1.6 + win * 0.3) * hy * step(-380.0, hp.z);
            col += vec3(1.0, 0.62, 0.3) * sh * uNight * (0.35 + 0.65 * fres) * (1.0 - smoothstep(480.0, 900.0, vW.x));
          }
          // foam: a lace of threads that runs up the sand, lines of small breakers behind it, a white edge at the quay
          float lap = sin(uTime * 0.7 + vW.z * 0.025) * 0.18 + sin(uTime * 1.13 + vW.z * 0.061) * 0.08;
          float dd = depth + lap, lace = max(net(p * 0.16 + g * 0.05 + uTime * 0.006), net(p * 0.37 - uTime * 0.009) * 0.8);
          float foam = (1.0 - smoothstep(0.0, 0.14, dd)) * 0.75 + (1.0 - smoothstep(0.05, 0.5, dd)) * (0.2 + 0.8 * lace) * (0.45 + 0.55 * noise(p * 2.5 + uTime));
          float bands = smoothstep(0.72, 1.0, sin(dd * 9.0 - uTime * 2.2)) * (1.0 - smoothstep(0.2, 1.3, dd)) * (0.35 + 0.65 * lace) * smoothstep(0.3, 0.6, noise(p * 0.09 + vec2(0.0, uTime * 0.1)));
          float quay = port * (1.0 - smoothstep(0.0, 2.0, vW.x - 470.0)) * (0.5 + 0.5 * noise(p * 3.0 + uTime * 1.5));
          float wc = smoothstep(0.35, 0.75, crest) * smoothstep(0.5, 0.72, noise(p * 0.12 + uTime * 0.08)) * (0.25 + 0.75 * lace) * 0.6 * detail * smoothstep(1.5, 4.0, depth) * (1.0 - port * 0.6);
          float fo = clamp(foam + bands + quay + wc, 0.0, 1.0);
          vec3 foamCol = vec3(0.95, 0.97, 0.98) * (amb * 1.1 + uSunCol * max(uSunDir.y, 0.0) * 0.6 + 0.05);
          col = mix(col, foamCol, fo);
          float alpha = mix(0.55, 0.97, smoothstep(0.0, 2.2, depth));
          alpha = max(alpha, fo * 0.95);`}
          alpha = mix(alpha, 1.0, fres * 0.5);
          // distance: the colour of the sky dome at the horizon in this direction, not the flat fog colour
          vec3 hd = normalize(vec3(-V.x, 0.0, -V.z)); float hs = max(dot(hd, uSunDir), 0.0);
          vec3 hz = uHorizon + uSunCol * pow(hs, 3.0) * (0.35 + 0.9 * uSunset);
          hz = mix(hz, vec3(1.0, 0.45, 0.55) * 0.9, uSunset * 0.25 * (1.0 - hs)) + uSunCol * pow(hs, 30.0) * 0.16 * smoothstep(-0.06, 0.02, uSunDir.y);
          float ff = smoothstep(fogNear, fogFar * 0.92, dist);
          col = mix(clamp(col, 0.0, 60.0), ${pond ? 'fogColor' : 'hz * uFarK'}, ff); alpha = mix(alpha, 1.0, ff);
          gl_FragColor = vec4(col, clamp(alpha, 0.0, 1.0));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
  }

  // ------------------------------------------------------------------------- grass
  // tufts of grass on lawns, gardens and dry land round the camera: one draw call. They sit on a fixed lattice of the world
  // that wraps with the camera; a mask of 1 m cells (red: lawn, green: height of the ground, blue: dry land) says where they grow
  _makeGrass() {
    const max = this.G.level === 'max', N = max ? 15000 : 8000, RAD = max ? 36 : 27, M = new Uint8Array(RW * RH * 4), Q = this._lawns, D = this.raster;
    const put = (x0, z0, x1, z1, v) => { const a = clamp(Math.round(x0 - BX0), 0, RW), b = clamp(Math.round(x1 - BX0), 0, RW), c = clamp(Math.round(z0 - BZ0), 0, RH), d = clamp(Math.round(z1 - BZ0), 0, RH); for (let z = c; z < d; z++) for (let x = a; x < b; x++) { const k = (z * RW + x) * 4; M[k] = v === 1 ? 255 : 0; M[k + 2] = v === 2 ? 255 : 0; } };
    for (let i = 0; i < Q.length; i += 5) put(Q[i + 1], Q[i + 2], Q[i + 3], Q[i + 4], Q[i]);
    // the country round the city: meadows with flowers in the damp hollows, dry grass elsewhere
    { const S = 2, wv = (x, z) => Math.sin(x * 0.021 + Math.sin(z * 0.017) * 2) + Math.sin(z * 0.027 - x * 0.009);
      for (let z = BZ0; z < BZ1 - S; z += S) { const xe = z >= CZ0 ? CX0 : 376; let a = null; for (let x = BX0; x < xe; x += S) { const b = campo.height(x + S, z + S / 2), h0 = a; a = b; if (D[(z - BZ0) * RW + x - BX0] !== 5 || h0 === null || b === null || b > HILL_K - 1 || Math.abs(b - h0) > 1.3) continue; const wet = wv(x, z) > 0.55; for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) { const k = ((z + j - BZ0) * RW + x + i - BX0) * 4; M[k + 1] = Math.round(Math.max(0, h0 + (b - h0) * (i + 0.5) / S) / HILL_K * 255); M[k] = wet ? 255 : 0; M[k + 2] = wet ? 0 : 255; } } } }
    for (const c of this.colliders) if (!(c.y0 > 0.4) && !c.veh) put(c.minX - 0.4, c.minZ - 0.4, c.maxX + 0.4, c.maxZ + 0.4, 0);
    for (let i = 0; i < D.length; i++) if (D[i] === 1 || D[i] === 2 || D[i] === 4 || D[i] === 8) M[i * 4] = M[i * 4 + 2] = 0;
    { const P = this.pond; if (P) for (let z = Math.floor(P.z - P.rz - 1); z < P.z + P.rz + 1; z++) for (let x = Math.floor(P.x - P.rx - 1); x < P.x + P.rx + 1; x++) if (((x + 0.5 - P.x) / (P.rx + 0.8)) ** 2 + ((z + 0.5 - P.z) / (P.rz + 0.8)) ** 2 < 1) M[((z - BZ0) * RW + x - BX0) * 4] = 0; }
    for (let z = Math.max(BZ0, CAYO.rect[2]); z < Math.min(BZ1, CAYO.rect[3]); z++) for (let x = Math.max(BX0, CAYO.rect[0]); x < Math.min(BX1, CAYO.rect[1]); x++) { const k = ((z - BZ0) * RW + x - BX0) * 4, y = isla.height(x + 0.5, z + 0.5); if (!(y > 0)) continue; M[k + 1] = Math.min(255, Math.round(y / HILL_K * 255)); if (D[k / 4] === 5 && Math.abs(isla.height(x + 1.5, z + 0.5) - y) + Math.abs(isla.height(x + 0.5, z + 1.5) - y) < 0.75) M[k + 2] = 255; }
    this._lawnMask = M; this._lawns = null;
    const tex = new THREE.DataTexture(M, RW, RH, THREE.RGBAFormat); tex.magFilter = tex.minFilter = THREE.LinearFilter; tex.needsUpdate = true;
    const g = new THREE.InstancedBufferGeometry(), P = [], C = [], rng = makeRng(0x9a55);
    for (let k = 0; k < 7; k++) { const a = k * 0.898 + rng() * 0.5, r = 0.02 + rng() * 0.15, w = 0.013 + rng() * 0.009, h = 0.1 + rng() * 0.15, l = 0.05 + rng() * 0.1, cx = Math.cos(a), cz = Math.sin(a), l1 = 0.62 + rng() * 0.3; P.push(cx * r - cz * w, 0, cz * r + cx * w, cx * r + cz * w, 0, cz * r - cx * w, cx * (r + l), h, cz * (r + l)); C.push(l1 * 0.8, l1 * 0.86, l1 * 0.75, l1 * 0.8, l1 * 0.86, l1 * 0.75, l1 * 1.5, l1 * 1.5, l1 * 1.2); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(P.map((v, i) => (i % 3 === 1 ? 1 : 0)), 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
    const s = new Float32Array(N * 4); for (let i = 0; i < s.length; i++) s[i] = rng();
    g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(s, 4)); g.instanceCount = N;
    const U = this.grassU = { uGC: { value: new THREE.Vector2() }, uGMask: { value: tex }, uGR: { value: new THREE.Vector4(BX0, BZ0, 1 / RW, 1 / RH) } }, mat = new THREE.MeshLambertMaterial({ color: '#7c9a55', vertexColors: true, side: THREE.DoubleSide });
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, U, { uTime: this.U.uTime });
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aSeed; uniform vec2 uGC; uniform sampler2D uGMask; uniform vec4 uGR; uniform float uTime;')
        .replace('#include <color_vertex>', `#include <color_vertex>
vec2 gB = vec2(${(RAD * 2).toFixed(1)}), gP = mod(aSeed.xy * gB - uGC, gB) - gB * 0.5, gW = uGC + gP; vec3 gM = texture2D(uGMask, (gW - uGR.xy) * uGR.zw).rgb;
float gK = step(0.55, max(gM.r, gM.b)) * (1.0 - smoothstep(0.55, 1.0, length(gP) / ${RAD.toFixed(1)})) * (0.55 + 0.75 * aSeed.z * aSeed.z), gY = position.y / 0.2;
if (gM.b > gM.r) { vColor.rgb *= vec3(1.75, 1.3, 0.95); gK *= 1.55 * step(0.45, aSeed.w); }
else if (aSeed.z > 0.965 && gY > 0.9) vColor.rgb = aSeed.w > 0.5 ? vec3(3.2, 2.7, 0.9) : vec3(3.0, 2.8, 3.2);`)
        .replace('#include <begin_vertex>', `float gA = aSeed.w * 6.2831853, gc = cos(gA), gs = sin(gA);
vec3 transformed = vec3(gc * position.x + gs * position.z, position.y, gc * position.z - gs * position.x) * vec3(gK * 1.15, gK, gK * 1.15);
transformed.xz *= 1.0 + 0.035 * length(gP) * (1.0 - min(gY, 1.0));
float gV = sin(uTime * 1.7 + gW.x * 0.35 + gW.y * 0.22) + 0.5 * sin(uTime * 3.9 + gW.x * 1.1 - gW.y * 0.8);
transformed.xz += vec2(0.8, 0.45) * gV * 0.045 * gK * gY * gY; transformed += vec3(gW.x, gM.g * ${HILL_K}.0, gW.y);`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal), nonPerturbedNormal = normal;'); // both sides are lit like the lawn itself
      injectWorldLight(sh, this.U);
    };
    mat.customProgramCacheKey = () => 'grass' + RAD;
    const m = this.grass = new THREE.Mesh(g, mat); m.frustumCulled = false; m.receiveShadow = true; m.visible = false; m.name = 'grass'; m.matrixAutoUpdate = false; this._grassT = 0; this._grassR = RAD;
    this.group.add(m);
  }
  _updateGrass(dt) {
    const c = this.G.camera.position, f = this.G.camera.getWorldDirection(_v3), l = Math.hypot(f.x, f.z) || 1, k = this._grassR * 0.62, x = c.x + f.x / l * k, z = c.z + f.z / l * k;
    this.grassU.uGC.value.set(x, z);
    if ((this._grassT -= dt) > 0) return;
    this._grassT = 0.25; let n = 0; const M = this._lawnMask, H = this._grassHits || (this._grassHits = new Float32Array(147));
    if (c.y - this.groundHeightAt(c.x, c.z) < 22) for (let j = -3; j < 4; j++) for (let i = -3; i < 4; i++) { const u = x + i * 9, v = z + j * 9, a = (u - BX0) | 0, b = (v - BZ0) | 0; if (a >= 0 && b >= 0 && a < RW && b < RH && (M[(b * RW + a) * 4] || M[(b * RW + a) * 4 + 2])) { H[n++] = u; H[n++] = this.groundHeightAt(u, v) + 0.3; H[n++] = v; } }
    this._grassN = n;
  }
  // 56k triangles, so only with a lawn in the picture: often it is the garden of a courtyard behind the houses
  _grassSeen() {
    const H = this._grassHits, n = this._grassN || 0; if (this.space || !H) return false;
    for (let i = 0; i < n; i += 3) if (this._inView(H[i], H[i + 1], H[i + 2], 9) && !this.hidden(H[i], H[i + 2], 6, H[i + 1] + 0.3)) return true;
    return false;
  }

  // ------------------------------------------------------------------------- lifts of the workshops
  /**
   * Moves the lift of a workshop. id: 'taller2' | 'taller3' | 'tallerIsla' (two posts; the arms swing under the car first) | 'garage' (the yard of Taller
   * Quintana: a platform on scissors that folds into the ground). k: 0 down .. 1 up (LIFT_H = 1.7 m). at: { x, z, y?, heading? } puts the platform of the yard
   * somewhere else. False if there is no such lift. Whoever calls raises the car by the same k * 1.7. world.lifts[id] = { x, y, z, heading, k, top }
   */
  setLift(id, k = 0, at = null) {
    const L = this.lifts || (this.lifts = {}); let l = L[id]; if (!l && !(l = this._makeLift(id))) return false;
    k = clamp(+k || 0, 0, 1); if (at && l.legs) { l.x = at.x; l.z = at.z; l.y = at.y || 0; l.heading = at.heading ?? l.heading; l.group.position.set(l.x, l.y, l.z); l.group.rotation.y = l.heading; l.lod.c.set(l.x, l.y + 1, l.z); l.lod.box = [l.x - 3, l.x + 3, l.z - 3, l.z + 3, l.y + 4]; } l.k = k; l.top = l.y + k * 1.7;
    if (l.legs) { l.lod.d = k > 0.002 ? 90 : -1e9; l.deck.position.y = k * 1.7; const h = 0.1 + k * 1.7, a = Math.asin(Math.min(0.96, h / 2.05)); for (const m of l.legs) { m.rotation.x = m.userData.s * a; m.position.y = 0.02 + h / 2; } }
    else { const a = smoothstep(0, 0.09, k) * 1.02; l.deck.position.y = Math.max(0, k - 0.05) / 0.95 * 1.7; for (const m of l.arms) m.rotation.y = m.userData.s * a; }
    return true;
  }
  _makeLift(id) {
    const P = this.places?.[id], yard = id === 'garage'; if (!P || !yard && (!P.bay || !/^taller/.test(id))) return null;
    const mat = this.mats[M_PROPBIG], g = new THREE.Group(), deck = new THREE.Group(), H = P.heading || 0, l = { id, x: P.bay?.x ?? P.x, y: this.terrainHeight(P.bay?.x ?? P.x, P.bay?.z ?? P.z) || 0, z: P.bay?.z ?? P.z, heading: H, k: 0, top: 0, group: g, deck, arms: null, legs: null };
    const mk = (fn, to, x = 0, y = 0, z = 0) => { const b = new Bucket({}); fn((x0, y0, z0, x1, y1, z1, hex) => b.color(hex).box(x0, y0, z0, x1, y1, z1, true)); const m = new THREE.Mesh(b.build(), mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; to.add(m); return m; };
    if (yard) {
      // in the yard, where the story leaves the cars: 5.6 m in front of the door, a little to one side
      const s = Math.sin(H), c = Math.cos(H); l.x = P.x - 5.5 * c - 5.6 * s; l.z = P.z + 5.5 * s - 5.6 * c; l.legs = [];
      mk((B) => { for (const u of [-0.68, 0.68]) { B(u - 0.27, 0.05, -1.15, u + 0.27, 0.12, 1.15, '#e9b44c'); B(u - 0.2, 0.12, -0.95, u + 0.2, 0.16, -0.65, '#24282b'); B(u - 0.2, 0.12, 0.65, u + 0.2, 0.16, 0.95, '#24282b'); } }, deck);
      mk((B) => { for (const u of [-0.68, 0.68]) B(u - 0.27, 0, -1.15, u + 0.27, 0.045, 1.15, '#3a3f43'); B(-0.41, 0.01, -0.06, 0.41, 0.05, 0.06, '#3a3f43'); }, g);
      for (const q of [-1, 1]) { const m = mk((B) => { for (const u of [-0.68, 0.68]) B(u + q * 0.12 - 0.035, -0.04, -1.02, u + q * 0.12 + 0.035, 0.04, 1.02, '#f2402f'); }, g); m.userData.s = q; l.legs.push(m); }
    } else {
      const px = id === 'tallerIsla' ? 1.55 : 1.72; l.arms = [];
      mk((B) => { for (const q of [-1, 1]) { const u = q * px; B(u - 0.19, 0.08, -0.23, u + 0.19, 0.74, 0.23, '#e9b44c'); B(u - q * 0.26 - 0.15, 0.05, -0.17, u - q * 0.26 + 0.15, 0.2, 0.17, '#3a3f43'); } }, deck);
      for (const q of [-1, 1]) for (const d of [-1, 1]) { const m = mk((B) => { B(-0.07, 0, Math.min(0, d * 1.1), 0.07, 0.08, Math.max(0, d * 1.1), '#d8dcda'); B(-0.12, 0.08, d * 1.02 - 0.13, 0.12, 0.13, d * 1.02 + 0.13, '#24282b'); }, deck, q * (px - 0.32), 0.07, d * 0.12); m.userData.s = -q * d; l.arms.push(m); }
    }
    g.name = 'lift_' + id; g.add(deck); g.position.set(l.x, l.y, l.z); g.rotation.y = l.heading; this.group.add(g); l.lod = { mesh: g, c: new THREE.Vector3(l.x, l.y + 1, l.z), r: 3, d: yard ? -1e9 : LOWQ ? 130 : 90, box: [l.x - 3, l.x + 3, l.z - 3, l.z + 3, l.y + 4] }; this.lod.push(l.lod); return this.lifts[id] = l;
  }

  // ------------------------------------------------------------------------- what the houses hide
  // From the street, most of the city stands behind the first row of houses. A coarse map of the solid buildings (OC m cells, metres of
  // height) and, for each frame, the skyline around the lens (HB directions: how high the houses reach at which distance) tell what
  // cannot be in the picture. Runs when the renderer starts on G.camera, so it always uses the lens of this very frame.
  //   world.hidden(x, z, r, top)   true = that upright cylinder is wholly behind buildings (seen from the last picture's lens)
  //   world.onCull                 [(camera) => ..] called right after, before anything is drawn (people, cars)
  //   world.shadowOnly             meshes that only exist for the shadow map: { mesh, on }. Never drawn in the picture
  _makeSight() {
    const G = this.G, R = G.renderer, w = this._oW = Math.ceil(RW / OC), h = Math.ceil(RH / OC), M = this._occ = new Uint8Array(w * h); this._occH = h; this._occTop = 0;
    for (const c of this.colliders) {
      if (c.y0 || c.slope || c.tag || c.veh || c.brk || !(c.h >= 4) || c.maxX - c.minX < 3 || c.maxZ - c.minZ < 3) continue;
      const a = Math.max(0, Math.ceil((c.minX + 0.3 - BX0) / OC)), b = Math.min(w, Math.floor((c.maxX - 0.3 - BX0) / OC)), d = Math.max(0, Math.ceil((c.minZ + 0.3 - BZ0) / OC)), e = Math.min(h, Math.floor((c.maxZ - 0.3 - BZ0) / OC)), H = Math.min(255, Math.floor(c.h - 0.2));
      for (let z = d; z < e; z++) for (let x = a; x < b; x++) if (M[z * w + x] < H) M[z * w + x] = H; if (H > this._occTop) this._occTop = H;
    }
    const cw = this._ocW = (w + 7) >> 3, ch = (h + 7) >> 3, Q = this._occC = new Uint8Array(cw * ch); for (let z = 0; z < h; z++) for (let x = 0; x < w; x++) { const i = (z >> 3) * cw + (x >> 3), v = M[z * w + x]; if (v > Q[i]) Q[i] = v; } // the highest house of every 16 m: empty stretches are crossed in one step
    this._hzE = new Float64Array(20); this._hzN = new Uint8Array(HB); this._hzD = new Float32Array(HB * HK); this._hzS = new Float32Array(HB * HK); this._sightOn = false; this._hzX = this._hzY = this._hzZ = 1e9; this.onCull = []; this.shadowOnly = []; this._shShow = [];
    this._seen = new THREE.Frustum(); this._seenM = new THREE.Matrix4(); this.sight = true; // false: nothing is left out (to compare pictures)
    for (const l of this.lod) { const g = l.mesh.geometry; if (!g) continue; l.sph = g.boundingSphere; if (!l.ranges) l.box = boxOf(g); }
    G.scene.onBeforeRender = (r, s, cam) => this._cull(cam);
    // the shadow map has its own list: what the picture leaves out but still throws a shadow into it, and the light shapes of cars and people
    const draw = R.shadowMap.render, sm = R.shadowMap, W = this;
    R.shadowMap.render = function (lights, scene, cam) {
      if (!sm.enabled || !lights.length || !sm.autoUpdate && !sm.needsUpdate || scene !== G.scene) return draw.call(sm, lights, scene, cam);
      for (const m of W._shShow) m.visible = true; for (const o of W.shadowOnly) o.mesh.visible = o.on; for (const f of W.onShadow) f(true);
      try { draw.call(sm, lights, scene, cam); } finally { for (const m of W._shShow) m.visible = false; for (const o of W.shadowOnly) o.mesh.visible = false; for (const f of W.onShadow) f(false); }
    };
    this.onShadow = [];
  }
  _skyline(cam) {
    const e = cam.matrixWorld.elements, E = this._hzE, pe = cam.projectionMatrix.elements; let same = this._sightOn && this.sight && !this.space; // a still camera: the last one holds
    if (E[16] !== pe[0] || E[17] !== pe[5]) { E[16] = pe[0]; E[17] = pe[5]; same = false; } for (let i = 0; i < 16; i++) if (E[i] !== e[i]) { E[i] = e[i]; same = false; } if (same) return;
    this._sightOn = false; const C = this._occC, cw = this._ocW, cx = e[12], cy = e[13], cz = e[14], M = this._occ, w = this._oW, h = this._occH, N = this._hzN, D = this._hzD, S = this._hzS; this._hzX = cx; this._hzY = cy; this._hzZ = cz;
    const gx = Math.floor((cx - BX0) / OC), gz = Math.floor((cz - BZ0) / OC); if (!this.sight || this.space || cy > this._occTop + 40 || cy < -3 || !(cy < 400) || gx >= 0 && gz >= 0 && gx < w && gz < h && M[gz * w + gx] > cy) return;
    // directions in the picture: from the corners of the frustum, with room to spare
    const fx = -e[8], fy = -e[9], fz = -e[10], p = cam.projectionMatrix.elements, tv = 1 / p[5], th = 1 / p[0], fl = Math.hypot(fx, fz), q = fl - Math.abs(fy) * tv, half = q > 0.2 ? Math.atan2(th, q) + 0.22 : Math.PI; let i0 = 0, n = HB;
    if (half < 3) { i0 = Math.floor((Math.atan2(fx, fz) - half) / HA); n = Math.min(HB, Math.ceil(2 * half / HA) + 1); } this._hz0 = i0; this._hzNb = n;
    const top = this._occTop - cy;
    for (let k = 0; k < n; k++) {
      const b = (i0 + k) & (HB - 1), a = (i0 + k + 0.5) * HA, sx = Math.sin(a) / OC, sz = Math.cos(a) / OC, o = b * HK, ox = (cx - BX0) / OC, oz = (cz - BZ0) / OC; let c = 0, s = -9;
      for (let d = 1; d < 460; d += d < 90 ? 1.5 : 3) {
        if (s > 0 && top < s * d) break; const x = (ox + sx * d) | 0, z = (oz + sz * d) | 0; if (x < 0 || z < 0 || x >= w || z >= h) break;
        const bx = x >> 3, bz = z >> 3, B = C[bz * cw + bx], ex = sx > 0 ? ((bx + 1) * 8 - ox) / sx : sx < 0 ? (bx * 8 - ox) / sx : 1e9, ez = sz > 0 ? ((bz + 1) * 8 - oz) / sz : sz < 0 ? (bz * 8 - oz) / sz : 1e9, q = ex < ez ? ex : ez;
        if (!B || (B - cy) / (B > cy ? d : q) <= s) { const st = d < 90 ? 1.5 : 3; if (q > d) d += Math.floor((q - d) / st) * st; continue; }
        const H = M[z * w + x]; if (!H) continue; const v = (H - cy) / d; if (v <= s) continue;
        if (c && d - D[o + c - 1] < 7 || c === HK) { S[o + c - 1] = s = v; D[o + c - 1] = d; } else { D[o + c] = d; S[o + c++] = s = v; } // a rising roof line counts from where it ends
      }
      N[b] = c;
    }
    this._sightOn = true;
  }
  /** For whoever asks before the picture is drawn: the skyline seen from where the camera is now, worked out again only if it has moved on. */
  lookFrom(cam) { const p = cam.position; if (Math.abs(p.x - this._hzX) + Math.abs(p.y - this._hzY) + Math.abs(p.z - this._hzZ) < 1.2) return; this._skyline(cam); }
  /** Is the box x0..x1, z0..z1 with its top at `y` behind buildings? Unsure = false. */
  hiddenBox(x0, x1, z0, z1, y) {
    if (!this._sightOn) return false; const cx = this._hzX, cz = this._hzZ, dx = Math.max(x0 - cx, 0, cx - x1), dz = Math.max(z0 - cz, 0, cz - z1), dn = Math.sqrt(dx * dx + dz * dz); if (dn < 6) return false;
    const mx = (x0 + x1) / 2 - cx, mz = (z0 + z1) / 2 - cz, a = Math.atan2(mx, mz); let lo = 0, hi = 0;
    for (let i = 0; i < 4; i++) { const u = (i & 1 ? x1 : x0) - cx, v = (i & 2 ? z1 : z0) - cz, r = Math.atan2(u * mz - v * mx, u * mx + v * mz); if (r < lo) lo = r; if (r > hi) hi = r; }
    const t = y - this._hzY, fx = Math.max(Math.abs(x0 - cx), Math.abs(x1 - cx)), fz = Math.max(Math.abs(z0 - cz), Math.abs(z1 - cz)), far = Math.sqrt(fx * fx + fz * fz); return this._behind(a + lo, a + hi, dn, t > 0 ? t / dn : t / far);
  }
  hidden(x, z, r, y) { if (!this._sightOn) return false; const dx = x - this._hzX, dz = z - this._hzZ, d = Math.sqrt(dx * dx + dz * dz), dn = d - r; if (dn < 6) return false; const a = Math.atan2(dx, dz), w = Math.atan2(r, dn), t = y - this._hzY; return this._behind(a - w, a + w, dn, t > 0 ? t / dn : t / (d + r)); }
  _behind(a0, a1, d, s) {
    const N = this._hzN, D = this._hzD, S = this._hzS, i0 = this._hz0, n = this._hzNb; let any = false;
    for (let i = Math.floor(a0 / HA), e = Math.floor(a1 / HA); i <= e; i++) {
      const b = i & (HB - 1); if (((b - i0) & (HB - 1)) >= n) continue; any = true; // outside the picture: the frustum decides
      let c = N[b], o = b * HK; while (c > 0 && D[o + c - 1] >= d) c--; if (!c || S[o + c - 1] <= s + 0.004) return false;
    }
    return any;
  }
  _inView(x, y, z, r) { const P = this._seen.planes; for (let i = 0; i < 6; i++) { const p = P[i], n = p.normal; if (n.x * x + n.y * y + n.z * z + p.constant < -r) return false; } return true; }
  _cull(cam) {
    const main = cam === this.G.camera, L = this.lod, Q = this._shShow; if (!L) return; Q.length = 0;
    if (main) { this._seen.setFromProjectionMatrix(this._seenM.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); this._skyline(cam); } else this._sightOn = false;
    for (let i = 0; i < L.length; i++) { const l = L[i], b = l.box, m = l.mesh; if (!l.on) continue; const g = l.sph, h = this._sightOn && b !== undefined && (g === undefined || this._inView(g.center.x, g.center.y, g.center.z, g.radius)) && this.hiddenBox(b[0], b[1], b[2], b[3], b[4]); // (outside the picture the renderer leaves it out by itself)
      if (m.visible === h) m.visible = !h; if (h && m.castShadow) Q.push(m); }
    for (const S of this.superCells) if (S.on) { const b = S.box; S.mesh.visible = !this.hiddenBox(b[0], b[1], b[2], b[3], b[4]); }
    if (this.grass) this.grass.visible = main && this._grassSeen();
    for (let i = 0; i < this.onCull.length; i++) this.onCull[i](cam, main);
  }

  // ------------------------------------------------------------------------- lights
  _makeLights() {
    const G = this.G;
    const low = G.settings.quality === 'low';
    this.hemi = new THREE.HemisphereLight('#cfe8ff', '#8a7a5a', 1.0);
    G.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight('#ffffff', 3);
    this.sun.castShadow = true;
    const S = this.sun.shadow;
    // dynamic shadow box following the player: 160 m at 2048 (≈8 cm texels). Small props / foliage only cast
    // from nearby 60 m cells and buildings are cheap, so the bigger box costs little; beyond it the far city
    // shadow map takes over (see _makeFarShadow)
    this.shExt = low || ms0(G) <= 1024 ? 62 : ms0(G) >= 4096 ? 96 : 80;
    const ms = G.q?.shadows || (low ? 1024 : 2048);
    S.mapSize.set(ms, ms);
    S.camera.left = -this.shExt; S.camera.right = this.shExt; S.camera.top = this.shExt; S.camera.bottom = -this.shExt;
    S.camera.near = 1; S.camera.far = 900;
    S.bias = -0.0003; S.normalBias = 0.035;
    G.scene.add(this.sun); G.scene.add(this.sun.target);
    // street lamps light the world through a baked light grid (no forward point lights: they would multiply the
    // per-fragment cost of every material)
    this.pointLights = [];
    this._makeFarShadow();
    this._makeLampGrid();
  }

  // whole-city sun-space depth map of the buildings, re-rendered every few game minutes as the sun moves
  _makeFarShadow() {
    const G = this.G;
    this._farOK = !!G.renderer.shadowMap.enabled;
    this._farDir = new THREE.Vector3(0, -1, 0); // setSpace writes it with shadows off too
    if (!this._farOK) return;
    const N = 2048;
    const rt = new THREE.WebGLRenderTarget(N, N, { depthBuffer: true, generateMipmaps: false });
    rt.depthTexture = new THREE.DepthTexture(N, N, THREE.UnsignedIntType);
    rt.depthTexture.minFilter = rt.depthTexture.magFilter = THREE.NearestFilter;
    this._farRT = rt;
    this._farCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 4000);
    this._farCam.layers.set(1);
    this._farMat = new THREE.MeshBasicMaterial({ colorWrite: false });
    this._farTimer = 0;
    this.U.uFarShMap.value = rt.depthTexture;
    this.U.uFarShTexel.value.set(1 / N, 1 / N);
  }
  _renderFarShadow() {
    const G = this.G, r = G.renderer, cam = this._farCam, d = this.sunDir;
    const C = _v1.set((CX0 + 600) / 2 + 60, 0, (CZ0 + BZ1) / 2); // the far shadows cover the mainland
    cam.position.copy(C).addScaledVector(d, 1800);
    cam.up.set(0, 1, 0); if (Math.abs(d.y) > 0.98) cam.up.set(0, 0, 1);
    cam.lookAt(C); cam.updateMatrixWorld(true);
    const inv = cam.matrixWorldInverse;
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const X of [CX0 - 25, 625]) for (const Y of [-8, 240]) for (const Z of [CZ0 - 25, BZ1 + 25]) {
      _v2.set(X, Y, Z).applyMatrix4(inv);
      x0 = Math.min(x0, _v2.x); x1 = Math.max(x1, _v2.x); y0 = Math.min(y0, _v2.y); y1 = Math.max(y1, _v2.y); z0 = Math.min(z0, _v2.z); z1 = Math.max(z1, _v2.z);
    }
    cam.left = x0; cam.right = x1; cam.bottom = y0; cam.top = y1; cam.near = Math.max(0.5, -z1 - 10); cam.far = -z0 + 10;
    cam.updateProjectionMatrix();
    this.U.uFarShMat.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    const prevRT = r.getRenderTarget(), prevAuto = r.shadowMap.autoUpdate, prevOv = G.scene.overrideMaterial, prevAC = r.autoClear;
    r.shadowMap.autoUpdate = false; G.scene.overrideMaterial = this._farMat; r.autoClear = true;
    try { r.setRenderTarget(this._farRT); r.render(G.scene, cam); }
    finally { r.setRenderTarget(prevRT); r.shadowMap.autoUpdate = prevAuto; G.scene.overrideMaterial = prevOv; r.autoClear = prevAC; }
    this._farDir.copy(d);
  }

  // street-lamp light grid: soft radial pools summed (and capped) in a canvas covering the city (≈1.17 m per texel)
  _makeLampGrid() {
    const s = 1024 / 1200, w = Math.round(RW * s), h = Math.round(RH * s);
    const c = mkCanvas(w, h), g = c.getContext('2d');
    g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
    g.globalCompositeOperation = 'lighter';
    // green: closeness to walls (ambient shade at the foot of the buildings); red: lamp light
    for (const c of this.colliders) if (!c.brk && !c.veh && !(c.y0 > 1) && c.h > 2.2 && c.tag !== 'limit' && c.maxX - c.minX > 1.5 && c.maxZ - c.minZ > 1.5 && c.minX > BX0 - 5) {
      for (const [e, a] of [[3.4, 0.14], [2.3, 0.2], [1.3, 0.26], [0.5, 0.3]]) { g.fillStyle = `rgba(0,255,0,${a})`; g.fillRect((c.minX - e - BX0) * s, (c.minZ - e - BZ0) * s, (c.maxX - c.minX + 2 * e) * s, (c.maxZ - c.minZ + 2 * e) * s); }
    }
    for (const l of this.lamps) {
      if (l.pool === 0) continue;
      const R = (l.pool || (l.big ? 34 : l.small ? 9 : 19)) * s, a = l.pool && l.big ? 1 : l.big ? 0.8 : l.small ? 0.5 : 0.66;
      const x = (l.x - BX0) * s, y = (l.z - BZ0) * s;
      const gr = g.createRadialGradient(x, y, 0, x, y, R);
      gr.addColorStop(0, `rgba(255,0,0,${a})`); gr.addColorStop(0.2, `rgba(255,0,0,${a * 0.6})`);
      gr.addColorStop(0.5, `rgba(255,0,0,${a * 0.24})`); gr.addColorStop(1, 'rgba(255,0,0,0)');
      g.fillStyle = gr; g.fillRect(x - R, y - R, 2 * R, 2 * R);
    }
    g.globalCompositeOperation = 'source-over'; g.fillStyle = '#000'; g.fillRect(0, 0, w, 2); g.fillRect(0, h - 2, w, 2); g.fillRect(0, 0, 2, h); g.fillRect(w - 2, 0, 2, h); // the edge repeats for ever outside the city
    { // blue: height of the ground, so the lamps of the island also light its hills
      const i0 = Math.max(0, Math.floor((ISLA_X - BX0) * s)), iw = w - i0, im = g.getImageData(i0, 0, iw, h), d = im.data; let any = false;
      for (let j = 0; j < h; j++) for (let i = 0; i < iw; i++) { const y = isla.height(BX0 + (i0 + i + 0.5) / s, BZ0 + (j + 0.5) / s); if (y > 0) { d[(j * iw + i) * 4 + 2] = Math.min(255, y / HILL_K * 255); any = true; } }
      if (any) g.putImageData(im, i0, 0);
      // and the ones of the country: blocks of 4 x 4 are enough
      const cw = Math.round((CX0 - BX0) * s), ch = Math.round((CZ0 - BZ0) * s), ce = Math.round((380 - BX0) * s), paint = (x0, y0, x1, y1) => { const im = g.getImageData(x0, y0, x1 - x0, y1 - y0), d = im.data, w = x1 - x0; for (let j = y0; j < y1; j += 4) for (let i = x0; i < x1; i += 4) { const y = campo.height(BX0 + (i + 2) / s, BZ0 + (j + 2) / s); if (y > 0) { const v = Math.min(255, y / HILL_K * 255); for (let q = j; q < Math.min(j + 4, y1); q++) for (let p = i; p < Math.min(i + 4, x1); p++) d[((q - y0) * w + p - x0) * 4 + 2] = v; } } g.putImageData(im, x0, y0); };
      paint(0, 0, ce, ch); paint(0, ch, cw, h);
    }
    const t = new THREE.CanvasTexture(c);
    t.flipY = false; t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    this.lampGridTex = t; this.U.uLampGrid.value = t;
  }
  // lamp light (0..1) at a world position — other systems can use it to light characters/cars at night
  lampLightAt(x, z) {
    const c = this.lampGridTex?.image; if (!c) return 0;
    if (!this._lampData) this._lampData = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    const i = clamp(Math.floor((x - BX0) / RW * c.width), 0, c.width - 1), j = clamp(Math.floor((z - BZ0) / RH * c.height), 0, c.height - 1);
    return this._lampData[(j * c.width + i) * 4] / 255 * this.nightFactor;
  }

  _makeTrafficLights() {
    const n = this._tl.length;
    if (!n) return;
    const geo = new THREE.IcosahedronGeometry(0.14, 0);
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const im = new THREE.InstancedMesh(geo, mat, n);
    const m = new THREE.Matrix4();
    this._tl.forEach((t, i) => { m.makeTranslation(t.x, t.y, t.z); im.setMatrixAt(i, m); im.setColorAt(i, new THREE.Color(0.1, 0.1, 0.1)); });
    im.instanceMatrix.needsUpdate = true;
    im.frustumCulled = false;
    // only the lenses near the camera are packed into the first instance slots (see _packTrafficLights)
    im.count = 0; this._tlSlots = []; this._tlPackAt = null;
    this.tlMesh = im;
    this.group.add(im);
    this._tlCol = { red: [new THREE.Color(6, 0.25, 0.15), new THREE.Color(0.25, 0.03, 0.02)], yellow: [new THREE.Color(6, 3.2, 0.2), new THREE.Color(0.25, 0.16, 0.02)], green: [new THREE.Color(0.2, 5, 1.4), new THREE.Color(0.02, 0.2, 0.06)] };
    this._tlState = new Array(n).fill('');
  }

  // pack the traffic-light lenses within R of the camera into the first instance slots (the rest are not drawn)
  _packTrafficLights(cp, R) {
    const im = this.tlMesh, m = _m4 || (_m4 = new THREE.Matrix4()), R2 = R * R, slots = this._tlSlots;
    slots.length = 0;
    for (let i = 0; i < this._tl.length; i++) {
      const t = this._tl[i], dx = t.x - cp.x, dy = (t.y - cp.y) * 0.5, dz = t.z - cp.z;
      if (dx * dx + dy * dy + dz * dz > R2) continue;
      m.makeTranslation(t.x, t.y, t.z); im.setMatrixAt(slots.length, m);
      slots.push(i); this._tlState[i] = ''; // force a colour write into the new slot
    }
    im.count = slots.length;
    im.instanceMatrix.needsUpdate = true;
    this._tlPackAt = (this._tlPackAt || new THREE.Vector3()).copy(cp);
  }

  _makeLampGlow() {
    // lamp halo flares: screen-space points whose size is physically based but clamped (no giant discs near
    // the camera), faded out up close and with fog distance, depth-tested against buildings
    const n = this.lamps.length;
    const pos = new Float32Array(n * 3), sz = new Float32Array(n);
    this.lamps.forEach((l, i) => { pos[i * 3] = l.x; pos[i * 3 + 1] = l.y; pos[i * 3 + 2] = l.z; sz[i] = l.big ? 3.0 : l.small ? 0.9 : 1.6; });
    // colour and reach of each halo: lamps may carry col (hex) and far (multiplier of the fade distance: airfield lights)
    const col = new Float32Array(n * 4);
    this.lamps.forEach((l, i) => { _c.set(l.col || '#ffc27a'); col[i * 4] = _c.r; col[i * 4 + 1] = _c.g; col[i * 4 + 2] = _c.b; col[i * 4 + 3] = l.far || 1; if (l.size) sz[i] = l.size; });
    const pg = new THREE.BufferGeometry();
    pg.setAttribute('aCol', new THREE.BufferAttribute(col, 4));
    pg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); pg.setAttribute('aSize', new THREE.BufferAttribute(sz, 1));
    this._flareGeo = pg; // breakProp hides the halo of a knocked-down lamp
    this.flareMat = new THREE.ShaderMaterial({
      uniforms: { map: { value: this.tex.glow }, uColor: { value: new THREE.Color(1.4, 1.4, 1.4) }, uOpacity: { value: 0 },
        uScale: { value: 400 }, uMaxPx: { value: 48 }, uFogNear: { value: 200 }, uFogFar: { value: 1400 } },
      vertexShader: /* glsl */`
        attribute float aSize; attribute vec4 aCol; uniform float uScale, uMaxPx, uFogNear, uFogFar; varying float vA; varying vec3 vC;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          float d = max(-mv.z, 0.1);
          gl_Position = projectionMatrix * mv;
          float far = step(1.25, aCol.a); // airfield lights stay readable from the approach
          gl_PointSize = clamp(aSize * (1.0 + 0.5 * far) * uScale / d, mix(2.0, 4.5, far), uMaxPx);
          vC = aCol.rgb;
          vA = mix(smoothstep(3.0, 10.0, d), smoothstep(1.0, 4.0, d), far) * (1.0 - smoothstep(uFogNear * aCol.a, uFogFar * aCol.a, d)) * (0.55 + 0.45 * smoothstep(2.0, 6.0, aSize * uScale / d)) * (1.0 + 1.1 * far);
        }`,
      fragmentShader: /* glsl */`
        uniform sampler2D map; uniform vec3 uColor; uniform float uOpacity; varying float vA; varying vec3 vC;
        void main() {
          float a = texture2D(map, gl_PointCoord).a * vA * uOpacity;
          if (a < 0.004) discard;
          gl_FragColor = vec4(uColor * vC, a);
        }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    });
    const pts = new THREE.Points(pg, this.flareMat); pts.frustumCulled = false; pts.renderOrder = 3; this.flarePts = pts;
    this.group.add(pts);
  }

  async _makePost() {
    const G = this.G;
    this._bloom = null;
    if (G.settings.quality === 'low') { G.post = null; return; }
    try {
      const [{ EffectComposer }, { RenderPass }, { UnrealBloomPass }, { OutputPass }] = await POST_MODULES;
      const r = G.renderer;
      const size = r.getSize(new THREE.Vector2());
      // one render path day and night (no shader-variant doubling / hitch at dusk), MSAA target, pixel ratio
      // capped for the post chain on high-DPR screens
      const prC = () => Math.min(r.getPixelRatio(), 1.25);
      const rt = new THREE.WebGLRenderTarget(Math.round(size.x * prC()), Math.round(size.y * prC()), { type: THREE.HalfFloatType, samples: 4 });
      rt.texture.name = 'SolRojo.rt1';
      const composer = new EffectComposer(r, rt);
      composer.setPixelRatio(prC()); composer.setSize(size.x, size.y);
      composer.addPass(new RenderPass(G.scene, G.camera));
      const bloom = new UnrealBloomPass(new THREE.Vector2(size.x * prC(), size.y * prC()), 0.12, 0.4, 1.3);
      // NaN/Inf guard inside the bloom high-pass (instead of a separate full-res pass): bad pixels would smear
      // into black blocks through the blur chain
      bloom.materialHighPassFilter.fragmentShader = bloom.materialHighPassFilter.fragmentShader.replace('vec4 texel = texture2D( tDiffuse, vUv );',
        'vec4 texel = texture2D( tDiffuse, vUv ); if ( any( isnan( texel ) ) || any( isinf( texel ) ) ) texel = vec4( 0.0 ); texel = clamp( texel, 0.0, 50.0 );');
      composer.addPass(bloom);
      const out = new OutputPass();
      out.uniforms.uSat = { value: 1.08 }; out.uniforms.uVig = { value: 0.28 };
      out.material.fragmentShader = out.material.fragmentShader
        .replace('uniform sampler2D tDiffuse;', 'uniform sampler2D tDiffuse; uniform float uSat; uniform float uVig;')
        .replace('gl_FragColor = texture2D( tDiffuse, vUv );', 'gl_FragColor = texture2D( tDiffuse, vUv ); if ( any( notEqual( gl_FragColor, gl_FragColor ) ) ) gl_FragColor = vec4( 0.0, 0.0, 0.0, 1.0 ); gl_FragColor.rgb = clamp( gl_FragColor.rgb, 0.0, 60.0 );')
        .replace('// color space', `{ float l = dot( gl_FragColor.rgb, vec3( 0.2126, 0.7152, 0.0722 ) ); gl_FragColor.rgb = max( mix( vec3( l ), gl_FragColor.rgb, uSat ), 0.0 );
          vec2 q = vUv - 0.5; gl_FragColor.rgb *= 1.0 - uVig * dot( q, q ) * 2.0; }
			// color space`);
      composer.addPass(out);
      this._bloom = bloom; this._composer = composer; this._out = out;
      G.post = {
        render() {
          // keep renderer.info meaningful (scene + post passes of this frame) instead of only the last pass
          const inf = r.info, ar = inf.autoReset;
          if (ar) { inf.reset(); inf.autoReset = false; }
          try { composer.render(); } finally { inf.autoReset = ar; }
        },
        setSize(w, h) { composer.setPixelRatio(prC()); composer.setSize(w, h); },
        // pre-warm shader programs for the variant actually used (scene rendered into the composer target)
        compile() { const prev = r.getRenderTarget(); r.setRenderTarget(composer.readBuffer); try { r.compile(G.scene, G.camera); } finally { r.setRenderTarget(prev); } },
      };
    } catch (e) { console.warn('[world] post-processing unavailable', e); G.post = null; }
  }

  // ------------------------------------------------------------------------- colliders: uniform grid
  _buildColliderGrid() {
    // boundary (ocean side and outer limits): 30 m high, not walkable. Invisible, so rays never hit it, and airborne
    // bodies pass with collideCircle(..., air = true): their limits are layout FLIGHT
    const wall = { walk: false, tag: 'limit' }, E = BX1 + 160;
    this.collider(BX0 - 40, BZ0 - 40, BX0, BZ1 + 40, 30, wall); this.collider(BX0 - 40, BZ1, E, BZ1 + 40, 30, wall);
    this.collider(BX0 - 40, BZ0 - 40, E, BZ0, 30, wall); this.collider(E - 40, BZ0 - 40, E, BZ1 + 40, 30, wall);
    const CS = 16, X0 = BX0 - 56, Z0 = BZ0 - 56, NX = Math.ceil((E + 24 - X0) / CS), NZ = Math.ceil((BZ1 + 56 - Z0) / CS);
    this._g = { CS, X0, Z0, NX, NZ, cells: new Array(NX * NZ) };
    this.colliders.forEach((c, i) => this._gridPut(c, i));
    this._stamp = new Uint32Array(this.colliders.length + 4096); this._stampN = 1;
  }
  _gridCells(c, fn) {
    const { CS, X0, Z0, NX, NZ } = this._g;
    const a = clamp(Math.floor((c.minX - X0) / CS), 0, NX - 1), b = clamp(Math.floor((c.maxX - X0) / CS), 0, NX - 1);
    const d = clamp(Math.floor((c.minZ - Z0) / CS), 0, NZ - 1), e = clamp(Math.floor((c.maxZ - Z0) / CS), 0, NZ - 1);
    for (let z = d; z <= e; z++) for (let x = a; x <= b; x++) fn(z * NX + x);
  }
  _gridPut(c, i) { const cells = this._g.cells; this._gridCells(c, (k) => (cells[k] || (cells[k] = [])).push(i)); }
  // Colliders created after init (interior rooms, gates, parked props). list = [{minX,maxX,minZ,maxZ,h,y0?,walk?,tag?}];
  // returns the same array, to be handed back to removeColliders. Never keep them past their owner's life.
  addColliders(list) {
    for (const c of list) {
      const id = this._freeIds.length ? this._freeIds.pop() : this.colliders.length;
      this.colliders[id] = c; c._id = id; c.off = false; c.dyn = true;
      if (id >= this._stamp.length) { const n = new Uint32Array(this._stamp.length * 2); n.set(this._stamp); this._stamp = n; }
      this._stamp[id] = 0;
      this._gridPut(c, id);
    }
    return list;
  }
  removeColliders(list) {
    for (const c of list || []) {
      const id = c._id; if (id === undefined || this.colliders[id] !== c) continue;
      this._gridCells(c, (k) => { const L = this._g.cells[k], i = L ? L.indexOf(id) : -1; if (i >= 0) L.splice(i, 1); });
      c.off = true; c._id = undefined;
      this.colliders[id] = { minX: 0, maxX: 0, minZ: 0, maxZ: 0, h: 0, off: true, dyn: true }; // tombstone, id reused
      this._freeIds.push(id);
    }
  }
  // veh = also visit colliders only vehicles collide with (small street furniture); knocked-down props are skipped
  _cellsAround(x, z, r, fn, veh = false) {
    const g = this._g; if (!g) return;
    const a = clamp(Math.floor((x - r - g.X0) / g.CS), 0, g.NX - 1), b = clamp(Math.floor((x + r - g.X0) / g.CS), 0, g.NX - 1);
    const d = clamp(Math.floor((z - r - g.Z0) / g.CS), 0, g.NZ - 1), e = clamp(Math.floor((z + r - g.Z0) / g.CS), 0, g.NZ - 1);
    const st = ++this._stampN;
    for (let cz = d; cz <= e; cz++) for (let cx = a; cx <= b; cx++) {
      const list = g.cells[cz * g.NX + cx]; if (!list) continue;
      for (let i = 0; i < list.length; i++) {
        const id = list[i]; if (this._stamp[id] === st) continue; this._stamp[id] = st;
        const c = this.colliders[id]; if (c.off || (c.veh && !veh)) continue;
        fn(c);
      }
    }
  }
  // circle vs boxes (2D). returns corrected position + push normal
  // maxH: boxes whose top is at or below it are ignored (pass feet + 0.45). headY: boxes whose bottom (y0) is at or
  // above it are ignored; when omitted it is derived from maxH, so street-level callers never touch bridges, canopies
  // or interiors. Anything that can be off the ground must pass maxH (or use collideAt).
  // air = true: ignore the invisible map limits (aircraft in flight, parachute, falling after a bail-out).
  collideCircle(x, z, r, maxH = Infinity, headY = maxH === Infinity ? 2.2 : maxH + 1.4, air = false) {
    const out = this._cc || (this._cc = { x: 0, z: 0, hit: false, nx: 0, nz: 0 });
    out.x = x; out.z = z; out.hit = false; out.nx = 0; out.nz = 0;
    if (!this._g) return out;
    for (let iter = 0; iter < 3; iter++) {
      let moved = false;
      this._cellsAround(out.x, out.z, r, (c) => {
        if (maxH !== Infinity && c.h <= maxH) return;
        if (c.y0 !== undefined && c.y0 >= headY) return;
        if (air && c.tag === 'limit') return;
        const px = clamp(out.x, c.minX, c.maxX), pz = clamp(out.z, c.minZ, c.maxZ);
        if (c.slope && maxH !== Infinity && colTop(c, px, pz) <= maxH) return;
        let dx = out.x - px, dz = out.z - pz;
        const d2 = dx * dx + dz * dz;
        if (d2 >= r * r) return;
        let nx, nz, pen;
        if (d2 > 1e-8) { const d = Math.sqrt(d2); nx = dx / d; nz = dz / d; pen = r - d; }
        else {
          // centre inside the box: push out through the nearest face
          const l = out.x - c.minX, rr = c.maxX - out.x, t = out.z - c.minZ, bb = c.maxZ - out.z;
          const m = Math.min(l, rr, t, bb);
          if (m === l) { nx = -1; nz = 0; pen = l + r; } else if (m === rr) { nx = 1; nz = 0; pen = rr + r; } else if (m === t) { nx = 0; nz = -1; pen = t + r; } else { nx = 0; nz = 1; pen = bb + r; }
        }
        out.x += nx * pen; out.z += nz * pen; out.nx += nx; out.nz += nz; out.hit = true; moved = true;
      });
      if (!moved) break;
    }
    if (out.hit) { const l = Math.hypot(out.nx, out.nz) || 1; out.nx /= l; out.nz /= l; }
    return { x: out.x, z: out.z, hit: out.hit, nx: out.nx, nz: out.nz };
  }
  // collideCircle for a body standing at feetY (peds, cops, pickups): identical to the plain 2D test on the street,
  // height-aware on roofs and inside interiors
  collideAt(x, z, r, feetY = 0, air = false) { return feetY > 1.2 ? this.collideCircle(x, z, r, feetY + 0.45, feetY + 1.8, air) : this.collideCircle(x, z, r); }

  // ------------------------------------------------------------------------- vertical support (v2)
  // Highest surface a body with its feet at feetY can stand on at (x, z): terrain, water, or the top of any walkable
  // collider not higher than feetY + step. r = half footprint. Returns out (a shared object unless you pass one):
  // { y, kind: 'ground' | 'water' | 'solid' | 'space', c: collider | null, water: bool }.
  // Stunt ramps (world.ramps) and vehicle roofs are handled by vehicles / player.
  supportAt(x, z, feetY = 0, r = 0.28, step = 0.45, out = this._sup || (this._sup = { y: 0, kind: 'ground', c: null, water: false })) {
    const sp = feetY > 500 ? this.space : null;
    out.c = null; out.water = false;
    if (sp) { out.y = sp.y; out.kind = 'space'; } // the pocket floor is a safety net: nobody falls out of an interior
    else { out.water = this.isWater(x, z); out.y = out.water ? WATER_Y : this.terrainHeight(x, z); out.kind = out.water ? 'water' : 'ground'; }
    const lim = feetY + step;
    this._cellsAround(x, z, r, (c) => {
      const h = c.slope ? colTop(c, x, z) : c.h;
      if (h > lim || h <= out.y || x + r < c.minX || x - r > c.maxX || z + r < c.minZ || z - r > c.maxZ) return;
      if (c.walk === false || (c.walk !== true && c.h > 1.6 && (c.maxX - c.minX < 1 || c.maxZ - c.minZ < 1))) return;
      out.y = h; out.c = c; out.kind = 'solid'; out.water = false;
    });
    return out;
  }
  // height only
  floorAt(x, z, feetY = 0, r = 0.28) { return this.supportAt(x, z, feetY, r).y; }

  // ------------------------------------------------------------------------- extents (v2)
  inBounds(x, z, m = 0) { return x >= BX0 + m && x <= BX1 - m && z >= BZ0 + m && z <= BZ1 - m; }
  clampX(x, m = 2) { return clamp(x, BX0 + m, BX1 - m); }
  clampZ(z, m = 2) { return clamp(z, BZ0 + m, BZ1 - m); }

  // ------------------------------------------------------------------------- registries (v2)
  // rec: { kind, rect: [x0, x1, z0, z1] (same order as layout.js), h, roofY, front: 'nx'|'px'|'nz'|'pz', name?, special? }. Returns it with an id.
  addBuilding(rec) { rec.id = this.buildings.length; rec.doors = rec.doors || []; this.buildings.push(rec); return rec; }
  // d: { kind, x, z, heading (facing the street), id?, name?, hours: [open, close] | null, w?, shopCell?, building?,
  //      floors?: [{ id, label, kind }] (lift stops; the street door itself is floor 0 / 'pb'),
  //      space? (id of the anchor door when it is not the door's own room), y? (height outdoors: roof huts, default 0),
  //      floor? (stop it opens on), at?: [lx, lz, heading] (where it stands inside the room), street? (id of the street door
  //      used by saves, death and maps; default: the anchor) }. (x, z) = threshold on the wall plane.
  // Ids are stable between sessions (saves and missions use them). A repeated id replaces the previous door.
  addDoor(d) {
    d.id = d.id || `${d.kind}_${Math.round(d.x)}_${Math.round(d.z)}`;
    d.ox = d.x + Math.sin(d.heading) * 1.1; d.oz = d.z + Math.cos(d.heading) * 1.1; // spot in front of the door
    const I = this._doorIndex(), old = I.ids.get(d.id);
    if (old) { this.doors[this.doors.indexOf(old)] = d; this._dIx = null; } else { this.doors.push(d); this._indexDoor(I, d); }
    if (d.building && !d.building.doors.includes(d)) d.building.doors.push(d);
    return d;
  }
  // doors by id and by 16 m cell of the spot in front (there are thousands); rebuilt if somebody edits `doors` directly
  _indexDoor(I, d) { I.ids.set(d.id, d); const k = Math.floor(d.ox / 16) * 65536 + Math.floor(d.oz / 16), l = I.cells.get(k); if (l) l.push(d); else I.cells.set(k, [d]); I.n++; }
  _doorIndex() {
    let I = this._dIx; if (I && I.n === this.doors.length) return I;
    I = this._dIx = { n: 0, ids: new Map(), cells: new Map() }; for (const d of this.doors) this._indexDoor(I, d);
    I.n = this.doors.length; return I;
  }
  doorById(id) { return this._doorIndex().ids.get(id) || (typeof id === 'string' ? this._oldDoor(id) : null); }
  // an id of an older version (the number is its place, kind_x_z) whose house is no longer there: the door that stands for it today, or null.
  // Units bought, homes and unlocked doors of old saves keep working
  _oldDoor(id) {
    const C = this._oldIds || (this._oldIds = new Map()), c = C.get(id); if (c !== undefined && this.doors.length === C.n) return c; if (this.doors.length !== C.n) { C.clear(); C.n = this.doors.length; }
    const ids = this._doorIndex().ids, m = /^([a-z_]+?)_(-?\d+)_(-?\d+)b*(_azotea)?$/.exec(id); let d = OLD_DOORS[id] ? ids.get(OLD_DOORS[id]) : null;
    if (!d && m) { let bs = 1e9; for (const q of this.doors) { if (q.y > 1 !== !!m[4] || q.street) continue; const r = Math.hypot(q.x - m[2], q.z - m[3]), t = r + (m[4] || q.kind === m[1] ? 0 : 30); if (r < 24 && t < bs) { bs = t; d = q; } } }
    C.set(id, d || null); return d || null;
  }
  // only doors on the same level as feet height y
  nearestDoor(x, z, maxDist = 2, y = 0) {
    let best = null, bd = maxDist * maxDist; const C = this._doorIndex().cells;
    for (let i = Math.floor((x - maxDist) / 16); i <= Math.floor((x + maxDist) / 16); i++) for (let j = Math.floor((z - maxDist) / 16); j <= Math.floor((z + maxDist) / 16); j++) for (const d of C.get(i * 65536 + j) || []) { if (Math.abs((d.y || 0) - y) > 1.2) continue; const k = (d.ox - x) ** 2 + (d.oz - z) ** 2; if (k < bd) { bd = k; best = d; } }
    return best;
  }
  // h: { id, x, y, z, r, name? } (y = deck height)
  addHelipad(h) { this.helipads.push(h); return h; }

  // ------------------------------------------------------------------------- interior space (v2)
  // Called only by interiors.js, under a black fade. s = null (outdoors) or
  // { id, kind, name, y, door, bounds: [x0, x1, z0, z1], plan?, light?: { sky, ground, intensity, clear, exposure } }.
  // While set: the outdoor world is hidden, sun / fog / sky are off and the hemisphere light follows s.light.
  setSpace(s) {
    const prev = this.space;
    if (prev === s) return;
    this.space = s;
    const out = !s, cam = this.G.camera;
    if (this.group) this.group.visible = out;
    if (this.sky) this.sky.visible = out;
    if (this.water) this.water.visible = out;
    if (this.sun) this.sun.shadow.autoUpdate = out;
    if (out && prev) { this._farTimer = 0; this._farDir.set(0, -1, 0); } // the sun moved while the far shadow map was paused
    if (s && !prev) this._farOut = cam.far;
    cam.far = s ? 160 : this._farOut || cam.far; cam.updateProjectionMatrix();
    this.update(0);
    this.G.events.emit('space', { space: s, prev });
  }
  isIndoors(p) { return !!this.space && (p?.y ?? 0) > 500; }
  // position to use on maps, saves, police searches and distances to outdoor things: the door while indoors
  outdoorPos(p) { const d = this.isIndoors(p) ? this.space.door : null; return d ? { x: d.ox ?? d.x, y: 0, z: d.oz ?? d.z } : p; }
  _spaceLight() {
    const L = this.space.light || {}, G = this.G;
    this.sun.intensity = 0;
    this.hemi.color.set(L.sky ?? '#fff1dc'); this.hemi.groundColor.set(L.ground ?? '#6b5a4c'); this.hemi.intensity = L.intensity ?? 1.6;
    if (G.scene.fog) { G.scene.fog.near = 400; G.scene.fog.far = 900; }
    G.renderer.setClearColor(L.clear ?? '#07060b');
    G.renderer.toneMappingExposure = L.exposure ?? 1;
    const g = this.G.gfx?.grade; if (g) { g.bloom = L.bloom ?? 0.25; g.threshold = 1.1; g.indoors = true; }
  }
  // hands the grading of this frame (G.gfx.grade) to the built-in post chain; a chain made by gfx.js reads grade itself
  _applyGrade() {
    const g = this.G.gfx?.grade; if (!g) return;
    if (this._bloom) { this._bloom.strength = g.bloom; this._bloom.threshold = g.threshold; this._bloom.radius = g.radius; }
    if (this._out) { this._out.uniforms.uSat.value = g.sat; this._out.uniforms.uVig.value = g.vig; }
  }

  // ray vs colliders (3D boxes from y0 (0) to h), ground / water plane and the hills outside the city.
  // Invisible map limits never stop a ray.
  raycast(origin, dir, maxDist = 500) {
    if (!origin || !dir) return null;
    let best = maxDist, bn = null;
    const ox = origin.x, oy = origin.y, oz = origin.z, dx = dir.x, dy = dir.y, dz = dir.z;
    // hills of the island: steps as long as the air under the ray allows
    const [ix0, ix1, iz0, iz1] = CAYO.rect; let isle = false;
    if (Math.max(ox, ox + dx * best) > ix0 - 30) {
      let a = 0, b = best;
      for (let k = 0; k < 2; k++) { const o = k ? oz : ox, d = k ? dz : dx, p = (k ? iz0 : ix0) - 30, q = (k ? iz1 : ix1) + 30; if (Math.abs(d) < 1e-9) { if (o < p || o > q) b = -1; continue; } const u = (p - o) / d, v = (q - o) / d; a = Math.max(a, Math.min(u, v)); b = Math.min(b, Math.max(u, v)); }
      if (b > a && Math.min(oy + dy * a, oy + dy * b) < 60) {
        const gap = (t) => oy + dy * t - this.groundHeight(ox + dx * t, oz + dz * t); let g = gap(a), t = a;
        isle = g > 0 && (dy >= 0 || this._onIsle(ox - dx * oy / dy, oz - dz * oy / dy)); // the flat test below would miss the slope
        while (g > 0 && t < b) {
          const n = Math.min(b, t + clamp(g * 0.7, 0.5, 25)); g = gap(n);
          if (g > 0) { t = n; continue; }
          let hi = n; for (let k = 0; k < 9; k++) { const m = (t + hi) / 2; if (gap(m) > 0) t = m; else hi = m; }
          best = hi; this.groundNormal(ox + dx * hi, oz + dz * hi, _v1); bn = [_v1.x, _v1.y, _v1.z];
        }
      }
    }
    // ground
    if (dy < -1e-6 && !isle) {
      const t = (0 - oy) / dy;
      const gx = ox + dx * t, gz = oz + dz * t;
      if (t >= 0 && t < best && !((gx < CX0 || gz < CZ0) && gx < 380)) {
        const gy = this.groundHeight(gx, gz);
        const t2 = (gy - oy) / dy;
        if (t2 >= 0 && t2 < best) { best = t2; bn = [0, 1, 0]; }
      }
    }
    // hills: only for rays that leave the city
    const out = (x, z) => x < CX0 || z < CZ0 || x > BX1 || z > BZ1;
    if (this._terr && oy < 400 && (out(ox, oz) || out(ox + dx * best, oz + dz * best))) {
      const hAt = (t) => oy + dy * t - this.terrainHeight(ox + dx * t, oz + dz * t);
      if (hAt(0) > 0) for (let a = 0, st = 12; a < best; a += st) {
        let hi = Math.min(best, a + st);
        if (hAt(hi) > 0) continue;
        let lo = a; for (let k = 0; k < 10; k++) { const m = (lo + hi) / 2; if (hAt(m) > 0) lo = m; else hi = m; }
        if (this.terrainHeight(ox + dx * hi, oz + dz * hi) > 0) {
          best = hi; const x = ox + dx * hi, z = oz + dz * hi;
          bn = [this.terrainHeight(x - 4, z) - this.terrainHeight(x + 4, z), 8, this.terrainHeight(x, z - 4) - this.terrainHeight(x, z + 4)];
        }
        break;
      }
    }
    const g = this._g;
    if (g) {
      // DDA over grid cells
      const CS = g.CS;
      let cx = Math.floor((ox - g.X0) / CS), cz = Math.floor((oz - g.Z0) / CS);
      const stepX = dx > 0 ? 1 : -1, stepZ = dz > 0 ? 1 : -1;
      const tDX = Math.abs(dx) > 1e-9 ? CS / Math.abs(dx) : Infinity, tDZ = Math.abs(dz) > 1e-9 ? CS / Math.abs(dz) : Infinity;
      let tMX = Math.abs(dx) > 1e-9 ? ((dx > 0 ? (cx + 1) * CS + g.X0 - ox : ox - (cx * CS + g.X0)) / Math.abs(dx)) : Infinity;
      let tMZ = Math.abs(dz) > 1e-9 ? ((dz > 0 ? (cz + 1) * CS + g.Z0 - oz : oz - (cz * CS + g.Z0)) / Math.abs(dz)) : Infinity;
      const st = ++this._stampN;
      let t = 0, guard = 0;
      while (t <= best && guard++ < 400) {
        if (cx >= 0 && cz >= 0 && cx < g.NX && cz < g.NZ) {
          const list = g.cells[cz * g.NX + cx];
          if (list) for (let i = 0; i < list.length; i++) {
            const id = list[i]; if (this._stamp[id] === st) continue; this._stamp[id] = st;
            const c = this.colliders[id];
            if (c.off || c.veh || c.tag === 'limit') continue;
            // slab test
            let t0 = 0, t1 = best, n0 = null;
            const slab = (o, d, mn, mx, axis) => {
              if (Math.abs(d) < 1e-9) return o >= mn && o <= mx;
              let a = (mn - o) / d, b = (mx - o) / d;
              if (a > b) { const tmp = a; a = b; b = tmp; }
              if (a > t0) { t0 = a; n0 = [0, 0, 0]; n0[axis] = d > 0 ? -1 : 1; }
              if (b < t1) t1 = b;
              return t0 <= t1;
            };
            if (!slab(ox, dx, c.minX, c.maxX, 0)) continue;
            if (!slab(oy, dy, c.y0 || 0, c.h, 1)) continue;
            if (!slab(oz, dz, c.minZ, c.maxZ, 2)) continue;
            if (c.slope) { // the box is only the hull of a sloping roof
              const over = (q) => oy + dy * q - colTop(c, ox + dx * q, oz + dz * q), a = over(t0);
              if (a > 0) { const b = over(t1), k = (c.slope[4] - c.slope[2]) / (c.slope[3] - c.slope[1]); if (b > 0) continue; t0 += (t1 - t0) * a / (a - b); n0 = c.slope[0] === 'x' ? [-k, 1, 0] : [0, 1, -k]; }
            }
            if (t0 < best && t0 >= 0) { best = t0; bn = n0 || [-dx, -dy, -dz]; }
          }
        } else if ((cx < 0 && stepX < 0) || (cz < 0 && stepZ < 0) || (cx >= g.NX && stepX > 0) || (cz >= g.NZ && stepZ > 0)) break;
        if (tMX < tMZ) { t = tMX; tMX += tDX; cx += stepX; } else { t = tMZ; tMZ += tDZ; cz += stepZ; }
      }
    }
    if (!bn) return null;
    return { dist: best, point: new THREE.Vector3(ox + dx * best, oy + dy * best, oz + dz * best), normal: new THREE.Vector3(bn[0], bn[1], bn[2]).normalize() };
  }

  // ------------------------------------------------------------------------- breakable props (runtime)
  isBreakable(c) { return !!(c && c.brk && !c.off); }
  // { kind, minSpeed, speedLoss, damage, ... } of a breakable collider, or null
  propSpec(c) { return c && c.brk && !c.off ? c.brk.k : null; }
  // knock a prop over: collider off, static copy hidden inside its merged cell, a short-lived falling copy thrown along
  // impulse ({x, z} velocity of the hitter, m/s). by = { vehicle?, byPlayer? }. Returns false if not breakable.
  breakProp(c, impulse = null, by = null) {
    const rec = c && c.brk;
    if (!rec || c.off) return false;
    const G = this.G, K = rec.k;
    c.off = true; rec.broken = true; rec.bt = this._propT; this.brokenCount++;
    (this._broken || (this._broken = [])).push(rec);
    this._propShow(rec, false);
    let dx = impulse?.x || 0, dz = impulse?.z || 0;
    const sp = Math.hypot(dx, dz);
    if (sp > 1e-3) { dx /= sp; dz /= sp; } else { const a = Math.random() * TAU; dx = Math.cos(a); dz = Math.sin(a); }
    try { this._spawnPiece(rec, dx, dz, Math.max(sp, 4)); } catch (e) { console.warn('[world] prop piece', e); }
    const pos = new THREE.Vector3(rec.x, 0.6, rec.z);
    const pitch = K.kind === 'lamp' || K.kind === 'lampPark' || K.kind === 'bollard' || K.kind === 'hydrant' ? 1.4 : K.tall ? 0.7 : 1.15;
    G.audio?.play?.('crash', { position: pos, volume: K.tall ? 0.5 : 0.3, pitch });
    G.events?.emit?.('prop:broken', { kind: K.kind, x: rec.x, z: rec.z, position: pos, speed: sp, byPlayer: !!by?.byPlayer, vehicle: by?.vehicle || null });
    return true;
  }
  // lamps, posts, trees and bins that ended up inside a traffic lane (mouths of the motorway, roads laid after the street furniture) go for good
  _clearLanes() {
    const cells = new Map(), key = (x, z) => ((x + 4000) >> 6) * 4096 + ((z + 4000) >> 6);
    for (const r of this.roads) { const L = Math.hypot(r.bx - r.ax, r.bz - r.az) || 1; for (let s = 0; s <= L + 30; s += 30) { const t = Math.min(1, s / L), x = r.ax + (r.bx - r.ax) * t, z = r.az + (r.bz - r.az) * t; for (const [i, j] of [[-32, -32], [32, -32], [-32, 32], [32, 32]]) { const k = key(x + i, z + j), l = cells.get(k); if (!l) cells.set(k, [r]); else if (!l.includes(r)) l.push(r); } } }
    let n = 0;
    for (const rec of this.props) {
      if (!rec.c || rec.k.kind === 'gateArm') continue;
      for (const r of cells.get(key(rec.x, rec.z)) || []) {
        const dx = r.bx - r.ax, dz = r.bz - r.az, l2 = dx * dx + dz * dz || 1, t = ((rec.x - r.ax) * dx + (rec.z - r.az) * dz) / l2; if (t < 0 || t > 1) continue;
        const d = Math.abs((rec.x - r.ax) * dz - (rec.z - r.az) * dx) / Math.sqrt(l2), half = r.width >= 28 ? 11.7 : r.width / 2 - 0.4; if (d > half || r.width >= 20 && d < 1.2) continue;
        if (Math.abs((rec.c.y0 ?? rec.c.h) - this.terrainHeight(rec.x, rec.z)) > 12) continue;
        rec.c.off = true; rec.broken = true; this._propShow(rec, false); n++; break;
      }
    }
    this.lanesCleared = n;
  }
  _propShow(rec, on) {
    for (const sg of rec.segs) {
      const a = sg.a, arr = a.array, o = sg.s * 3, n3 = sg.n * 3;
      if (on) { if (!sg.save) continue; arr.set(sg.save, o); }
      else {
        if (!sg.save) sg.save = arr.slice(o, o + n3);
        const x = arr[o], y = arr[o + 1], z = arr[o + 2];
        for (let k = o; k < o + n3; k += 3) { arr[k] = x; arr[k + 1] = y; arr[k + 2] = z; } // degenerate: draws nothing
      }
      a.addUpdateRange(o, n3); a.needsUpdate = true;
    }
    if (rec.lamp >= 0 && this._flareGeo) {
      const fa = this._flareGeo.attributes.position;
      fa.setY(rec.lamp, on ? this.lamps[rec.lamp].y : -5000); this.lamps[rec.lamp].dead = !on;
      fa.addUpdateRange(rec.lamp * 3, 3); fa.needsUpdate = true;
    }
  }
  // falling props use the shader of the standing ones (cut leaves included)
  _newPieceMat() { return patchFoliage(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, transparent: true, opacity: 1 }), this.U); }
  _pieceGeometry(T, center) {
    const key = (T._n || '?') + (center ? ':c' : ':b');
    let e = this._pieceGeo.get(key);
    if (e) return e;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(T.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(T.n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(T.c, 3));
    { const l = new Float32Array(T.p.length / 3 * 2); for (let k = 0; k < l.length; k++) l[k] = T.l[k] || 0; g.setAttribute('aLeaf', new THREE.BufferAttribute(l, 2)); }
    g.setIndex(T.i);
    g.computeBoundingBox();
    const bb = g.boundingBox, cy = center ? (bb.min.y + bb.max.y) / 2 : 0;
    if (cy) { g.translate(0, -cy, 0); g.computeBoundingBox(); }
    g.computeBoundingSphere();
    e = { g, cy, h: bb.max.y - bb.min.y };
    this._pieceGeo.set(key, e);
    return e;
  }
  _spawnPiece(rec, dx, dz, sp) {
    if (!rec.T) return;
    const K = rec.k, tall = !!K.tall;
    while (this._pieces.length >= PROP_PIECES_MAX) this._dropPiece(this._pieces[0]);
    const pg = this._pieceGeometry(rec.T, !tall);
    const mesh = new THREE.Mesh(pg.g, this._newPieceMat());
    mesh.scale.setScalar(rec.sc); mesh.castShadow = true; mesh.receiveShadow = false; mesh.name = 'w_prop_' + K.kind;
    const P = { mesh, rec, tall, t: 0, rest: false, x: rec.x, y: rec.y, z: rec.z, dx, dz, sp, th: 0, w: 0, vx: 0, vy: 0, vz: 0, L: pg.h * rec.sc, ax: new THREE.Vector3(dz, 0, -dx), q: new THREE.Quaternion() };
    P.q.setFromAxisAngle(_pUp, rec.rot);
    if (tall) {
      // tips over around its base, the base skids a little along the hit
      P.w = clamp(sp * 0.45 / Math.max(1, P.L * 0.5), 0.6, 3.2);
      P.thMax = K.kind === 'tree' ? 1.32 : K.kind === 'palm' ? 1.45 : 1.54;
      P.vx = dx * sp * 0.25; P.vz = dz * sp * 0.25;
    } else {
      // thrown ahead of the car, tumbling
      const side = (Math.random() - 0.5) * 0.5;
      P.y = rec.y + pg.cy * rec.sc;
      P.vx = (dx - dz * side) * sp * 0.8; P.vz = (dz + dx * side) * sp * 0.8; P.vy = 1.6 + sp * 0.16;
      P.ax.set(dz + (Math.random() - 0.5) * 0.6, (Math.random() - 0.5) * 0.4, -dx + (Math.random() - 0.5) * 0.6).normalize();
      P.w = sp * (0.7 + Math.random() * 0.5);
      P.restH = K.rest ?? 0.25;
    }
    rec.piece = P;
    if (!tall && this.G.physics?.ready) { pg.g.computeBoundingBox?.(); const bb = pg.g.boundingBox, h = [(bb.max.x - bb.min.x) / 2, (bb.max.y - bb.min.y) / 2, (bb.max.z - bb.min.z) / 2].map((q) => Math.max(0.06, q * rec.sc)); mesh.userData.hw = h; P.body = this.G.physics.add({ mesh: new THREE.Object3D(), half: h, mass: K.kind === 'bench' ? 34 : K.kind === 'hydrant' || K.kind === 'bollard' ? 45 : 14, e: 0.22, mu: 0.5, x: P.x, y: P.y + 0.12, z: P.z, quat: P.q, vel: [P.vx, P.vy, P.vz], spin: [P.ax.x * P.w, P.ax.y * P.w, P.ax.z * P.w] }); }
    this._pieces.push(P);
    this.group.add(mesh);
    this._placePiece(P);
  }
  _placePiece(P) {
    const m = P.mesh;
    m.position.set(P.x, P.y, P.z);
    if (P.tall) { _pq2.setFromAxisAngle(P.ax, P.th); m.quaternion.multiplyQuaternions(_pq2, P.q); }
    else m.quaternion.copy(P.q);
  }
  _dropPiece(P) {
    const i = this._pieces.indexOf(P); if (i >= 0) this._pieces.splice(i, 1);
    this.group.remove(P.mesh); P.mesh.material.dispose(); if (P.body) this.G.physics?.remove(P.body);
    if (P.rec.piece === P) P.rec.piece = null;
  }
  _updateProps(dt) {
    this._propT += dt;
    const G = this.G;
    for (let i = this._pieces.length - 1; i >= 0; i--) {
      const P = this._pieces[i];
      P.t += dt;
      if (P.body) { const b = P.body; P.x = b.p.x; P.y = b.p.y; P.z = b.p.z; P.q.copy(b.q); this._placePiece(P); if (!b.sleep && P.t > 8) P.t = 8; }
      else if (!P.rest) {
        const gy = this.groundHeight(P.x, P.z);
        if (P.tall) {
          P.w += (14.7 / Math.max(1, P.L)) * Math.sin(Math.max(P.th, 0.04)) * dt;
          P.th += P.w * dt;
          const k = Math.exp(-3.5 * dt); P.vx *= k; P.vz *= k;
          P.x += P.vx * dt; P.z += P.vz * dt;
          if (P.th >= P.thMax) {
            P.th = P.thMax;
            if (P.w > 1.2) {
              P.w = -P.w * 0.2;
              if (!P.thud) { P.thud = true; G.audio?.play?.('crash', { position: P.mesh.position, volume: 0.35, pitch: 0.6 }); }
            } else { P.w = 0; P.rest = true; }
          }
          if (gy < -0.1) P.y = Math.max(P.y - dt * 0.4, gy - 1.5); // into the sea: sinks
        } else {
          P.vy -= 9.81 * dt;
          P.x += P.vx * dt; P.y += P.vy * dt; P.z += P.vz * dt;
          _pq2.setFromAxisAngle(P.ax, P.w * dt); P.q.premultiply(_pq2);
          const floor = gy + P.restH;
          if (P.y <= floor) {
            P.y = floor;
            if (P.vy < -1.5) { P.vy = -P.vy * 0.3; P.vx *= 0.7; P.vz *= 0.7; P.w *= 0.6; }
            else {
              P.vy = 0;
              const k = Math.exp(-4 * dt); P.vx *= k; P.vz *= k; P.w *= Math.exp(-5 * dt);
              if (Math.hypot(P.vx, P.vz) < 0.25 && P.w < 0.3) P.rest = true;
            }
          }
        }
        this._placePiece(P);
      }
      if (P.t > PROP_LIFE) {
        const o = 1 - (P.t - PROP_LIFE) / PROP_FADE;
        if (o <= 0) { this._dropPiece(P); continue; }
        P.mesh.material.opacity = o;
        if (P.mesh.castShadow && o < 0.6) P.mesh.castShadow = false;
      }
    }
    // respawn knocked props once nobody is around to see it (player > 150 m and the spot out of view)
    this._propTimer -= dt;
    if (this._propTimer > 0 || !this._broken || !this._broken.length) return;
    this._propTimer = 1;
    const cam = G.camera, pp = G.player?.position || cam.position;
    _pMat.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); _pFrustum.setFromProjectionMatrix(_pMat);
    for (let i = this._broken.length - 1; i >= 0; i--) {
      const rec = this._broken[i];
      if (rec.piece || this._propT - rec.bt < PROP_RESPAWN_AFTER) continue;
      if (Math.hypot(pp.x - rec.x, pp.z - rec.z) < PROP_RESPAWN_DIST || Math.hypot(cam.position.x - rec.x, cam.position.z - rec.z) < PROP_RESPAWN_DIST) continue;
      _pSphere.center.set(rec.x, 3, rec.z); _pSphere.radius = 8;
      // in view: wait, unless it is so far that a street prop is a pixel or two (fog / distance)
      if (_pFrustum.intersectsSphere(_pSphere) && Math.hypot(cam.position.x - rec.x, cam.position.z - rec.z) < 320) continue;
      const vl = G.vehicles?.list;
      if (vl && vl.some((v) => v.position && Math.abs(v.position.x - rec.x) < 3.5 && Math.abs(v.position.z - rec.z) < 3.5)) continue;
      this.respawnProp(rec.c);
    }
  }
  // put a knocked prop back (normally automatic, see _updateProps)
  respawnProp(c) {
    const rec = c && c.brk;
    if (!rec || !c.off) return false;
    if (rec.piece) this._dropPiece(rec.piece);
    this._propShow(rec, true);
    c.off = false; rec.broken = false; this.brokenCount = Math.max(0, this.brokenCount - 1);
    const i = this._broken ? this._broken.indexOf(rec) : -1; if (i >= 0) this._broken.splice(i, 1);
    return true;
  }

  // ------------------------------------------------------------------------- queries
  // height of the land or of the water, without kerbs: what physics stands on before it adds the kerb of isSidewalk
  groundHeight(x, z) { return this.isWater(x, z) ? WATER_Y : this.terrainHeight(x, z); }
  // height of the ground one sees: hills, kerbs, promenade, paint of the road and planks of the pier. For decals, ribbons, effects and shadows
  groundHeightAt(x, z) { if (this.isWater(x, z)) return WATER_Y; const v = this._rast(x, z); return this.terrainHeight(x, z) + (v === 2 ? CURB_H : v === 7 ? 0.05 : v === 1 ? 0.02 : 0); }
  // class of the ground: 0 lot, 1 road, 2 pavement, 3 sand, 4 water (ponds too), 5 park, 7 pier, 8 tarmac (airfield, yards, car parks, workshops), 255 outside the map
  surfaceAt(x, z) { return this.isWater(x, z) ? 4 : this._rast(x, z); }
  // slope of the ground as an upward normal (written into out)
  groundNormal(x, z, out = new THREE.Vector3()) { const e = 0.75; return out.set(this.terrainHeight(x - e, z) - this.terrainHeight(x + e, z), 2 * e, this.terrainHeight(x, z - e) - this.terrainHeight(x, z + e)).normalize(); }
  // the hills of the island and those outside the city (0 in the rest of the map: the streets are flat)
  terrainHeight(x, z) {
    if (x > ISLA_X) { const h = isla.height(x, z); if (h !== null) return h; }
    if ((x < CX0 || z < CZ0) && x < 380) { const h = campo.height(x, z); if (h !== null) return h; }
    const T = this._terr; if (!T || this.inBounds(x, z)) return 0;
    const u = clamp((x - T.X0) / T.CS, 0, T.NX - 1.001), v = clamp((z - T.Z0) / T.CS, 0, T.NZ - 1.001), i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, q = j * T.NX + i, h = T.h;
    return (h[q] * (1 - a) + h[q + 1] * a) * (1 - b) + (h[q + T.NX] * (1 - a) + h[q + T.NX + 1] * a) * b;
  }
  // airfield, runway and the platform over the beach (layout.AIRPORT)
  inAirport(x, z) {
    if (BZ1 <= 600) return false; // v1 extents: the airport does not exist yet
    const A = AIRPORT, R = A.runway, inR = (r) => x >= r[0] && x <= r[1] && z >= r[2] && z <= r[3];
    return inR(A.rect) || inR(A.seaPlatform) || (x >= R.x0 && x <= R.x1 && Math.abs(z - R.z) <= R.width / 2);
  }
  _onIsle(x, z) { const r = CAYO.rect; return x > r[0] - 30 && x < r[1] + 30 && z > r[2] - 30 && z < r[3] + 30; }
  isWater(x, z) {
    if (x > SHORE_X) {
      const p = this.pier; if (p && x >= p.x0 && x <= p.x1 && z >= p.z0 && z <= p.z1) return false;
      return x < ISLA_X && Math.abs(z - CAYO.bridgeZ) > 7 || (this._rast(x, z) === 4 || this._rast(x, z) === 255);
    }
    if (x < CX0 || z < CZ0) return campo.water(x, z);
    const P = this.pond;
    if (P && ((x - P.x) / P.rx) ** 2 + ((z - P.z) / P.rz) ** 2 < 0.92) return true;
    return false;
  }
  _rast(x, z) {
    const ix = Math.floor(x - BX0), iz = Math.floor(z - BZ0);
    if (ix < 0 || iz < 0 || ix >= RW || iz >= RH) return 255;
    return this.raster[iz * RW + ix];
  }
  isRoad(x, z) { return this._rast(x, z) === 1; }
  isSidewalk(x, z) { const v = this._rast(x, z); return v === 2 || v === 7; }
  isBeach(x, z) { return this._rast(x, z) === 3; }
  // which road (index) contains the point, or -1
  roadAt(x, z) {
    for (let i = 0; i < this.roads.length; i++) {
      const r = this.roads[i], hw = r.width / 2;
      if (r.axis === 'z') { if (Math.abs(x - r.ax) <= hw && z >= Math.min(r.az, r.bz) && z <= Math.max(r.az, r.bz)) return i; }
      else if (Math.abs(z - r.az) <= hw && x >= Math.min(r.ax, r.bx) && x <= Math.max(r.ax, r.bx)) return i;
    }
    return -1;
  }
  streetName(x, z) { const i = this.roadAt(x, z); return i >= 0 ? this.roads[i].name : null; }
  districtName(x, z) {
    if (this.inAirport(x, z)) return AIRPORT.name;
    if ((x < CX0 || z < CZ0) && x < 380) return z > 830 ? 'Las Salinas' : campo.district(x, z);
    if (x > 600 && z > CAYO.rect[2] - 60 && z < CAYO.rect[3] + 60) return CAYO.name;
    if (x > PROM_X1 && z > QUAY_Z) return 'Playa Coral';
    if (x > PROM_X0 && z <= QUAY_Z) return 'Puerto de Carga';
    if (BZ1 > 600 && z > 560) return SALINAS.name;
    const d = z < -400 && x > -80 ? 'port' : this._districtOf(x, z);
    if (x > -160 && x < 0 && z > 240 && z < 400) return 'Parque de la Laguna';
    return { downtown: 'Centro Financiero', deco: 'Barrio Art Déco', mixed: 'La Ribera', suburb: 'Villa Hibisco', villas: 'Colinas de Altamira', industrial: 'Zona Industrial', port: 'Puerto de Carga' }[d] || 'Puerto Palmera';
  }
  _pickStrip(list, near, radius, rng) {
    if (!near) return list[(rng() * list.length) | 0];
    const cands = this._cands || (this._cands = []); cands.length = 0;
    for (const s of list) {
      // distance from near to segment
      const vx = s.bx - s.ax, vz = s.bz - s.az, L2 = vx * vx + vz * vz || 1;
      const t = clamp(((near.x - s.ax) * vx + (near.z - s.az) * vz) / L2, 0, 1);
      const dx = s.ax + vx * t - near.x, dz = s.az + vz * t - near.z;
      if (dx * dx + dz * dz < radius * radius) cands.push(s);
    }
    if (!cands.length) return null;
    return cands[(rng() * cands.length) | 0];
  }
  randomSidewalkPoint(near, radius = 120) {
    const rng = Math.random;
    for (let tries = 0; tries < 12; tries++) {
      const s = this._pickStrip(this.walkStrips, near, radius, rng) || this.walkStrips[(rng() * this.walkStrips.length) | 0];
      const t = rng();
      const x = s.ax + (s.bx - s.ax) * t, z = s.az + (s.bz - s.az) * t;
      if (near && Math.hypot(x - near.x, z - near.z) > radius && tries < 8) continue;
      const c = this.collideCircle(x, z, 0.5);
      if (c.hit && tries < 10) continue;
      let h = Math.atan2(s.bx - s.ax, s.bz - s.az); if (rng() < 0.5) h += Math.PI;
      return { x, z, heading: h };
    }
    const s = this.walkStrips[0];
    return { x: s.ax, z: s.az, heading: 0 };
  }
  randomRoadPoint(near, radius = 200) {
    const rng = Math.random;
    for (let tries = 0; tries < 12; tries++) {
      const r = this._pickStrip(this.roads, near, radius, rng) || this.roads[(rng() * this.roads.length) | 0];
      const a = this.nodes[r.a], b = this.nodes[r.b];
      // stay away from intersections
      const L = Math.hypot(r.bx - r.ax, r.bz - r.az);
      const m0 = (r.axis === 'z' ? a.wz : a.wx) / 2 + 3, m1 = (r.axis === 'z' ? b.wz : b.wx) / 2 + 3;
      if (L - m0 - m1 < 2) continue;
      const t = (m0 + rng() * (L - m0 - m1)) / L;
      const x = r.ax + (r.bx - r.ax) * t, z = r.az + (r.bz - r.az) * t;
      if (near && Math.hypot(x - near.x, z - near.z) > radius && tries < 8) continue;
      const fwd = rng() < 0.5;
      const heading = Math.atan2((r.bx - r.ax) * (fwd ? 1 : -1), (r.bz - r.az) * (fwd ? 1 : -1));
      const rx = -Math.cos(heading), rz = Math.sin(heading);
      return { x, z, heading, laneX: x + rx * this.laneOffset, laneZ: z + rz * this.laneOffset, road: this.roads.indexOf(r), from: fwd ? r.a : r.b, to: fwd ? r.b : r.a };
    }
    const r = this.roads[0];
    return { x: r.ax, z: r.az, heading: 0, laneX: r.ax, laneZ: r.az, road: 0, from: r.a, to: r.b };
  }
  nearestNode(x, z) {
    let best = null, bd = Infinity;
    for (const n of this.nodes) { const d = (n.x - x) ** 2 + (n.z - z) ** 2; if (d < bd) { bd = d; best = n; } }
    return best;
  }
  // axis 'x' = traffic travelling along the x axis, 'z' along z.
  // 24 s cycle with 1.5 s all-red clearance at both changes:
  //   z: green 0-8, yellow 8-10.5, red 10.5-24      x: red 0-12, green 12-20, yellow 20-22.5, red 22.5-24
  trafficLightState(nodeId, axis) {
    const n = typeof nodeId === 'object' ? nodeId : this.nodes[nodeId];
    if (!n || !n.hasLight) return 'green';
    const t = ((this.G.time.t + (this.G.lightOff || 0) + n.phase) % 24 + 24) % 24;
    if (axis === 'z') return t < 8 ? 'green' : t < 10.5 ? 'yellow' : 'red';
    return t < 12 ? 'red' : t < 20 ? 'green' : t < 22.5 ? 'yellow' : 'red';
  }
  isNight() { return this.nightFactor > 0.5; }

  // fraction of windows lit (before the night fade): busy early evening, few late-night owls, early risers at dawn
  _litFraction(hour) {
    const x = hour < 12 ? hour + 24 : hour; // 18 .. 30
    const K = [[17, 0.5], [19.5, 0.48], [21, 0.36], [23, 0.24], [25, 0.12], [27, 0.04], [29, 0.1], [31, 0.2]];
    for (let i = 0; i < K.length - 1; i++) if (x <= K[i + 1][0]) return lerp(K[i][1], K[i + 1][1], smoothstep(K[i][0], K[i + 1][0], x));
    return 0.25;
  }

  // ------------------------------------------------------------------------- day / night
  update(dt) {
    const G = this.G;
    const hour = G.time.hour;
    const low = G.settings.quality === 'low';
    this.U.uTime.value += dt;
    if (dt > 0 && (this._pieces.length || this._broken?.length)) this._updateProps(dt);
    // sun path: rises east (+x, over the ocean) at 6:30, sets west (behind the hills) at 19:30
    const a = (hour - 6.5) / 13 * Math.PI;
    this.sunDir.set(Math.cos(a), Math.sin(a), -0.32).normalize();
    this.moonDir.set(-Math.cos(a) * 0.8, -Math.sin(a) * 0.9 + 0.25, 0.35).normalize();
    if (this.moonDir.y < 0.15) { this.moonDir.y = 0.15; this.moonDir.normalize(); }
    const e = this.sunDir.y;
    const night = 1 - smoothstep(-0.14, 0.03, e);
    this.nightFactor = night;
    const P = this._palette(e);
    const sunset = clamp(1 - Math.abs(e - 0.02) / 0.22, 0, 1);
    this.U.uSunset.value = sunset;
    // sky & fog
    if (this.skyU) {
      this.skyU.uZenith.value.copy(P.zen); this.skyU.uHorizon.value.copy(P.hor); this.skyU.uGround.value.copy(P.fog).multiplyScalar(0.8);
      this.skyU.uSunDir.value.copy(this.sunDir); this.skyU.uSunCol.value.copy(P.sun); this.skyU.uMoonDir.value.copy(this.moonDir);
      this.skyU.uSunset.value = sunset;
      this.sky.position.copy(G.camera.position);
    }
    if (G.scene.fog) {
      G.scene.fog.color.copy(P.fog).multiplyScalar(lerp(1, 0.6, night)); // the far city stays under the brightness of the night sky
      if (low) { const far = G.camera.position.y > 30 ? 1700 : 820; if (G.camera.far !== far) { G.camera.far = far; G.camera.updateProjectionMatrix(); } G.scene.fog.near = lerp(140, 80, night); G.scene.fog.far = lerp(720, 560, night); }
      else { G.scene.fog.near = lerp(430, 90, night); G.scene.fog.far = lerp(2700, 1350, night); /* clear days show the green of the hills, 880 m away */ }
      const vw = G.q?.view ?? 1; if (vw < 1 || low && vw > 1) { const k = G.camera.position.y > 30 ? Math.max(vw, 0.85) : vw; G.scene.fog.near *= k; G.scene.fog.far *= k; const far = Math.min(low ? G.camera.far : 2500, G.scene.fog.far * 1.14 + 30); if (Math.abs(G.camera.far - far) > 4) { G.camera.far = far; G.camera.updateProjectionMatrix(); } } else if (!low && G.camera.far !== 2500 && !this.space) { G.camera.far = 2500; G.camera.updateProjectionMatrix(); }
    }
    const wx = G.gfx?.weather;
    if (wx) {
      this.U.uWet.value = wx.wet; this.U.uRain.value = wx.rain;
      if (wx.haze > 0 && G.scene.fog) { G.scene.fog.near *= 1 - 0.6 * wx.haze; G.scene.fog.far *= 1 - 0.55 * wx.haze; }
    }
    G.renderer.setClearColor(P.fog);
    // lights
    if (this.sun) {
      const useMoon = e < -0.04;
      const ld = useMoon ? this.moonDir : this.sunDir;
      this.sun.color.copy(useMoon ? _tmpC.set('#8fa6ff') : P.sun);
      this.sun.intensity = useMoon ? 0.35 * night : P.sunI;
      this.hemi.color.copy(P.hemiS); this.hemi.groundColor.copy(P.hemiG); this.hemi.intensity = P.hemiI;
      const target = G.player?.position || G.camera.position;
      const tx = target.x, tz = target.z;
      // snap to shadow texels to avoid shimmering
      const texel = (2 * this.shExt) / this.sun.shadow.mapSize.x;
      const sx = Math.round(tx / texel) * texel, sz = Math.round(tz / texel) * texel;
      const sy = Math.round(Math.max(0, this.terrainHeight?.(sx, sz) || 0) / 4) * 4; // uphill the shadow box climbs too (in steps: no shimmer)
      this.sun.target.position.set(sx, sy, sz);
      this.sun.position.set(sx + ld.x * 400, sy + ld.y * 400, sz + ld.z * 400);
      this.sun.target.updateMatrixWorld(); this.sun.updateMatrixWorld();
      this._shCenter = this._shCenter || new THREE.Vector2(); this._shCenter.set(sx, sz);
      if (this._farOK) {
        this.sun.shadow.updateMatrices(this.sun);
        this.U.uDynShMat.value.copy(this.sun.shadow.matrix);
        // far city shadows: refresh when the sun has moved ~0.6° (a couple of game minutes)
        const farOn = useMoon ? 0 : smoothstep(-0.01, 0.06, e);
        this.U.uFarShOn.value = farOn;
        this._farTimer -= dt;
        if (farOn > 0 && !this.space && (this._farDir.dot(this.sunDir) < 0.99995 || this._farTimer < -30) && this._farTimer <= 0) {
          this._farTimer = 1.0;
          try { this._renderFarShadow(); } catch (err) { this._farOK = false; this.U.uFarShOn.value = 0; console.warn('[world] far shadow disabled', err); }
        }
      }
    }
    // shared material uniforms
    this.U.uNight.value = night * 0.97;
    this.U.uLitFrac.value = this._litFraction(hour) * clamp(night * 1.6 - 0.1, 0, 1);
    this.U.uLitEpoch.value = Math.floor(hour * 6); // a few windows toggle every 10 game minutes
    this.U.uHour.value = hour;
    this.U.uDayOpen.value = hour >= 8 && hour < 21 ? 1 : 0;
    this.U.uBounce.value.copy(P.sun).multiplyScalar(P.sunI * Math.max(e, 0) * 0.115 * (1 - 0.7 * (wx?.haze > 0.5 ? wx.rain : 0))); this.U.uProbe.value = smoothstep(-0.05, 0.1, e); this.U.uPbSun.value.set(this.sunDir.x, 0, this.sunDir.z).normalize();
    this.U.uLampOn.value = smoothstep(0.25, 0.75, night);
    this.U.uSkyZenith.value.copy(P.zen); this.U.uSkyHorizon.value.copy(P.hor);
    this.U.uSunDirW.value.copy(this.sunDir); this.U.uSunCol.value.copy(P.sun).multiplyScalar(e > -0.05 ? 1 : 0);
    if (this.mats) { this.mats[M_SIGN].emissiveIntensity = lerp(0.15, 2.4, night); this.mats[M_SENAL].emissiveIntensity = lerp(0, 0.34, night); }
    if (this.flareMat) {
      const F = this.flareMat.uniforms;
      F.uOpacity.value = smoothstep(0.3, 0.8, night) * 0.6; this.flarePts.visible = night > 0.3;
      const pr = G.post ? Math.min(G.renderer.getPixelRatio(), 1.25) : G.renderer.getPixelRatio();
      const H = innerHeight * pr;
      F.uScale.value = H / (2 * Math.tan(THREE.MathUtils.degToRad(G.camera.fov) / 2));
      F.uMaxPx.value = 40 * pr;
      if (G.scene.fog) { F.uFogNear.value = G.scene.fog.near * 0.5; F.uFogFar.value = G.scene.fog.far * 0.85; }
    }
    G.renderer.toneMappingExposure = lerp(lerp(1.0, 0.93, smoothstep(0.05, 0.3, e)), 1.1, night);
    if (this.waterU) {
      const W = this.waterU;
      W.uTime.value = this.U.uTime.value; W.uSunDir.value.copy(this.sunDir); W.uSunCol.value.copy(P.sun).multiplyScalar(e > -0.05 ? 1 : 0);
      W.uMoonDir.value.copy(this.moonDir); W.uZenith.value.copy(P.zen); W.uHorizon.value.copy(P.hor); W.uNight.value = night; W.uSunset.value = sunset; W.uFarK.value = G.post ? lerp(1, 0.48, night) : 1; // the post chain lifts dark surfaces more than the dark sky
      W.uAmb.value.copy(P.hemiS).multiplyScalar(Math.max(P.hemiI, 0.55) * 0.75);
      W.fogColor.value.copy(P.fog); W.fogNear.value = G.scene.fog.near; W.fogFar.value = G.scene.fog.far;
    }
    const grade = G.gfx?.grade;
    if (grade) {
      // subtle highlight bloom all day (sun disc, glass glints), ramping up for neon / lamps at night
      grade.bloom = lerp(0.14, 0.5, night) + sunset * 0.08;
      grade.threshold = lerp(1.25, 0.95, night);
      grade.radius = lerp(0.4, 0.45, night);
      // grading: punchy daylight, extra warmth / saturation through golden hour, slightly richer neon nights
      grade.sat = lerp(1.16 + sunset * 0.06, 1.1, night); grade.vig = lerp(0.26, 0.4, night);
      grade.night = night; grade.sunset = sunset; grade.indoors = false;
    }
    if (night > 0.25) this._airfieldLights();
    if (this.grass) { if (this.space) this.grass.visible = false; else this._updateGrass(dt); }
    if (this.space) { this._spaceLight(); this._applyGrade(); return; } // interiors: own light, nothing outdoors to cull
    this._applyGrade();
    // distance culling of small static detail (+ shadow casting only for small-detail cells near the shadow box)
    if (this.lod) {
      const cp = G.camera.position;
      const far = low ? 0.45 : 1;
      const T = LODS[G.level] || (low ? LODS.low : LODS.high);
      // fine cells cast only when their box overlaps the dynamic shadow box (+ margin for shadows falling into it)
      const sc = this._shCenter, castH = this.shExt + 6;
      // ... and are not entirely behind the camera (their shadows could not reach anything visible)
      const fw = G.camera.getWorldDirection(_v3); let fl = Math.hypot(fw.x, fw.z); const fx = fl > 1e-3 ? fw.x / fl : 0, fz = fl > 1e-3 ? fw.z / fl : 0;
      for (const l of this.lod) {
        if (l.ranges) {
          const b = l.bb;
          const dx = Math.max(b.min.x - cp.x, 0, cp.x - b.max.x), dy = Math.max(b.min.y - cp.y, 0, cp.y - b.max.y), dz = Math.max(b.min.z - cp.z, 0, cp.z - b.max.z);
          const d = Math.sqrt(dx * dx + dy * dy + dz * dz), R = l.ranges;
          let s = 0, e = 0, t = -1;
          if (d < T[0]) { e = R[1]; t = 0; } else if (d < T[1]) { s = R[0]; e = R[1]; t = 1; } else if (d < T[2]) { s = R[1]; e = R[2]; t = 2; }
          if (t !== l.t) { l.t = t; if (t >= 0) { const B = l.box, a = l.boxes[t], c = t ? a : l.boxes[1]; B[0] = Math.min(a[0], c[0]); B[1] = Math.max(a[1], c[1]); B[2] = Math.min(a[2], c[2]); B[3] = Math.max(a[3], c[3]); B[4] = Math.max(a[4], c[4]); } }
          const vis = e > s;
          l.mesh.visible = l.on = vis; l.d = d; l.s = s; l.e = e;
          if (vis) l.mesh.geometry.setDrawRange(s, e - s);
          const ahead = Math.max(b.min.x * fx, b.max.x * fx) + Math.max(b.min.z * fz, b.max.z * fz) - (cp.x * fx + cp.z * fz) > -25;
          l.mesh.castShadow = vis && ahead && !low && !!sc && b.max.x > sc.x - castH && b.min.x < sc.x + castH && b.max.z > sc.y - castH && b.min.z < sc.y + castH;
          // tiny props (benches, bins, AC units...) only cast within ~15 m of the player; from 30 m on the light far trees cast for the whole cell
          l.shS = s; l.shE = e;
          if (l.mesh.castShadow) { const g = Math.max(b.min.x - sc.x, 0, sc.x - b.max.x, b.min.z - sc.y, sc.y - b.max.z); if (g > 30 && R[2] > R[1]) { l.shS = R[1]; l.shE = R[2]; } else if (g > 15 && s < R[0]) l.shS = R[0]; }
        } else l.mesh.visible = l.on = l.c.distanceTo(cp) - l.r < l.d * far;
      }
      for (const S of this.superCells) {
        let all = true, any = false;
        for (const c of S.cells) { if (c.d < T[1]) { all = false; break; } if (c.d < T[2]) any = true; }
        const on = all && any;
        S.mesh.visible = S.on = on;
        if (on) for (const c of S.cells) c.mesh.visible = c.on = false;
      }
    }
    // traffic lights
    this._tlTimer -= dt;
    if (this.tlMesh && this._tlTimer <= 0) {
      this._tlTimer = 0.2;
      const cp = G.camera.position, pk = this._tlPackAt;
      if (!pk || Math.hypot(cp.x - pk.x, cp.z - pk.z) > 20 || Math.abs(cp.y - pk.y) > 40) this._packTrafficLights(cp, low ? 200 : 330);
      const names = ['red', 'yellow', 'green'];
      let dirty = false;
      const slots = this._tlSlots;
      for (let j = 0; j < slots.length; j++) {
        const i = slots[j], t = this._tl[i];
        const st = this.trafficLightState(t.node, t.axis);
        if (this._tlState[i] === st) continue;
        this._tlState[i] = st;
        const nm = names[t.k];
        this.tlMesh.setColorAt(j, this._tlCol[nm][st === nm ? 0 : 1]);
        dirty = true;
      }
      if (dirty) this.tlMesh.instanceColor.needsUpdate = true;
    }
  }

  // PAPI (white = high, red = low; two and two = on a 4 degree slope) and the rotating beacon of the tower
  _airfieldLights() {
    const at = this._flareGeo?.attributes.aCol; if (!at || !this._papi) return;
    const cp = this.G.camera.position, set = (i, r, g, b) => { at.setXYZ(i, r, g, b); };
    for (const p of this._papi) {
      const dx = (cp.x - p.x) * p.dir, a = Math.atan2(cp.y, Math.max(1, Math.hypot(dx, cp.z - p.z))) * 57.3;
      p.l.forEach((i, k) => { if (a > 3 + k * 0.67) set(i, 1.6, 1.5, 1.3); else set(i, 2.2, 0.08, 0.05); });
    }
    const t = (this.U.uTime.value * 0.5) % 2, g = t > 1, k = Math.pow(Math.max(0, Math.sin((t % 1) * Math.PI)), 6) * 2.4;
    if (this._beacon >= 0) set(this._beacon, g ? 0.1 * k : k, k, g ? 0.35 * k : k * 0.9);
    at.needsUpdate = true;
  }

  _palette(e) {
    // keys by sun elevation (sunDir.y): long warm late afternoon, saturated golden hour with cool violet shade,
    // lavender dusk haze (distant buildings stay separated), deep blue night
    const K = this._keys || (this._keys = [
      { e: -1.0, zen: '#02040e', hor: '#0c1232', fog: '#0f1532', sun: '#000000', sunI: 0, hemiS: '#5268ae', hemiG: '#24222e', hemiI: 0.66 },
      { e: -0.2, zen: '#050a1f', hor: '#18214c', fog: '#161e42', sun: '#000000', sunI: 0, hemiS: '#566cb0', hemiG: '#262430', hemiI: 0.66 },
      { e: -0.07, zen: '#1c235a', hor: '#6e3f7c', fog: '#4e4072', sun: '#ff5a3a', sunI: 0, hemiS: '#7466b0', hemiG: '#2a2036', hemiI: 0.7 },
      { e: 0.0, zen: '#34428a', hor: '#ff8550', fog: '#c08e8a', sun: '#ff7a34', sunI: 1.6, hemiS: '#a68cc0', hemiG: '#6a4840', hemiI: 1.3 },
      { e: 0.08, zen: '#3a5fae', hor: '#ffa862', fog: '#d4aa98', sun: '#ff9845', sunI: 3.1, hemiS: '#b8aed2', hemiG: '#8e6a4e', hemiI: 1.35 },
      { e: 0.2, zen: '#3474c9', hor: '#ffd096', fog: '#d6c6b8', sun: '#ffc27a', sunI: 3.6, hemiS: '#b2c4e6', hemiG: '#a0845c', hemiI: 1.3 },
      { e: 0.35, zen: '#2c72cf', hor: '#cfe3ee', fog: '#c0d6e6', sun: '#ffe2ae', sunI: 3.7, hemiS: '#b0c8ee', hemiG: '#a68e68', hemiI: 1.16 },
      { e: 0.5, zen: '#236bcc', hor: '#afd5f2', fog: '#b1d1ec', sun: '#fff0d4', sunI: 3.8, hemiS: '#b0caf2', hemiG: '#a8926c', hemiI: 1.05 },
      { e: 1.0, zen: '#1a5ec6', hor: '#9dccf2', fog: '#a9cdec', sun: '#fff6e6', sunI: 3.85, hemiS: '#b0caf2', hemiG: '#a8926c', hemiI: 1.0 },
    ].map((k) => ({ ...k, zen: new THREE.Color(k.zen), hor: new THREE.Color(k.hor), fog: new THREE.Color(k.fog), sun: new THREE.Color(k.sun), hemiS: new THREE.Color(k.hemiS), hemiG: new THREE.Color(k.hemiG) })));
    const out = this._pal || (this._pal = { zen: new THREE.Color(), hor: new THREE.Color(), fog: new THREE.Color(), sun: new THREE.Color(), hemiS: new THREE.Color(), hemiG: new THREE.Color(), sunI: 0, hemiI: 0 });
    let i = 0; while (i < K.length - 2 && e > K[i + 1].e) i++;
    const A = K[i], B = K[i + 1];
    const t = smoothstep(A.e, B.e, e);
    for (const k of ['zen', 'hor', 'fog', 'sun', 'hemiS', 'hemiG']) out[k].copy(A[k]).lerp(B[k], t);
    out.sunI = lerp(A.sunI, B.sunI, t); out.hemiI = lerp(A.hemiI, B.hemiI, t);
    return out;
  }
}
const _tmpC = new THREE.Color();
const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3();
let _m4 = null;
