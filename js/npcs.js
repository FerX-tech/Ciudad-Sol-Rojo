// SOL ROJO — Puerto Palmera · npcs.js
// Pedestrians, Los Tiburones gang members, sunbathers and (body/AI shell for) cops on foot.
// Rendering: every body part is ONE InstancedMesh shared by all peds (per-instance colour),
// a tiny 16-joint procedural rig is evaluated on the CPU per ped and written into the
// instance matrices -> ~26 draw calls for the whole crowd regardless of its size.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp, lerp, damp, dampAngle, wrapAngle, TAU } from './util.js';

const MAX = 112;                 // ped slots (instances per part)
const NJ = 16;
const PELVIS = 0, SPINE = 1, CHEST = 2, HEAD = 3, SHL = 4, ELL = 5, HANDL = 6, SHR = 7, ELR = 8, HANDR = 9,
  HIPL = 10, KNEEL = 11, ANKL = 12, HIPR = 13, KNEER = 14, ANKR = 15;
const PARENT = [-1, 0, 1, 2, 2, 4, 5, 2, 7, 8, 0, 10, 11, 0, 13, 14];
// left side of the body is +X (the figure faces +Z)
const OFF = [
  [0, 0, 0], [0, 0.06, 0], [0, 0.43, 0], [0, 0.075, 0],
  [0.195, -0.015, 0], [0, -0.275, 0], [0, -0.255, 0],
  [-0.195, -0.015, 0], [0, -0.275, 0], [0, -0.255, 0],
  [0.092, -0.045, 0], [0, -0.43, 0], [0, -0.42, 0],
  [-0.092, -0.045, 0], [0, -0.43, 0], [0, -0.42, 0],
];
const HIP_H = 0.045 + 0.43 + 0.42 + 0.08;   // pelvis height when standing (scale 1)
const LIE_H = 0.13;                           // pelvis height when lying
const CURB_H = 0.15;
const GRAV = 19;

const rand = Math.random;
const rr = (a, b) => a + (b - a) * rand();
const pick = (a) => a[(rand() * a.length) | 0];
const chance = (p) => rand() < p;
const ease = (t) => t * t * (3 - 2 * t);

// ------------------------------------------------------------------ palettes (original)
const SKIN = ['#f3d6c1', '#ecc4a8', '#e0ad8a', '#d29a74', '#c08660', '#a86e4b', '#915a3a', '#77452b', '#5c3320', '#f6e0cf', '#b97d58', '#e8b996'];
const HAIR = ['#16110d', '#16110d', '#2e1c12', '#4a2c19', '#6b4429', '#8c5a32', '#c49a58', '#dcc591', '#7a2f17'];
const HAIR_FUN = ['#e0558f', '#2aa8b8', '#8b5cf6', '#f2f2f2'];
const HAIR_OLD = ['#bdb8b0', '#d9d5cf', '#8f8a84', '#eeeae4'];
const SHIRT = ['#ff6f61', '#ffd166', '#06d6a0', '#118ab2', '#ef476f', '#f8f4e3', '#ffffff', '#2b2d42', '#8ecae6', '#ffb4a2', '#b5838d', '#e9c46a',
  '#2a9d8f', '#f4a261', '#e76f51', '#9b5de5', '#00bbf9', '#fee440', '#f15bb5', '#3a86ff', '#cdb4db', '#a7c957', '#5c677d', '#d62828'];
const HAWAII = ['#ff7b54', '#ffb26b', '#2ec4b6', '#ff5d8f', '#4cc9f0', '#f9c74f', '#90be6d', '#f94144'];
const PANTS = ['#2f4a7a', '#2f4a7a', '#3e5f99', '#1f2f4f', '#c2a878', '#25262b', '#e8e4da', '#6b6b6b', '#5b6b3a', '#7d5a44'];
const SHORTS = ['#2f4a7a', '#c2a878', '#e8e4da', '#25262b', '#ef476f', '#118ab2', '#06d6a0', '#ffd166', '#6b6b6b', '#ff8fab'];
const DRESS = ['#ff7aa2', '#ffd23f', '#3bceac', '#ee4266', '#540d6e', '#f7f7f7', '#ff9f1c', '#2ec4b6', '#e84a5f', '#8ecae6', '#ffafcc', '#06d6a0'];
const SHOES = ['#f2f2f2', '#f2f2f2', '#1c1c1c', '#5a3a22', '#c0392b', '#b08d63', '#2b59c3'];
const HATS = ['#f2f2f2', '#1d3557', '#e63946', '#f4a261', '#2a9d8f', '#111111', '#ffd166'];
const STRAW = ['#d9c08c', '#e6d3a3', '#cdb27a', '#f2e6c4'];
const BAGS = ['#c8a165', '#c8a165', '#ffffff', '#ff3d8b', '#2de2e6', '#232323', '#ffd166'];
const TOWELS = ['#ff3d8b', '#2de2e6', '#ffd166', '#06d6a0', '#ef476f', '#118ab2', '#ff9f1c', '#9b5de5'];
const BUSINESS_SHIRT = ['#f4f4f4', '#dfe8f5', '#c9d6e8', '#2b2d42', '#e9e2d0', '#f7e1d7'];
const BUSINESS_PANTS = ['#22252c', '#2f3440', '#3d3a35', '#1b2233', '#4a4e57'];
const NEON = ['#ff3d8b', '#2de2e6', '#ffd23f', '#b14aed', '#ffffff', '#111111', '#ff6b35'];
const GANG_TEAL = '#14b8a6';
const COP_SHIRT = '#1c2b4d', COP_PANTS = '#141c33';

// ------------------------------------------------------------------ geometry
function T(geo, { s, r, t } = {}) {
  if (s) geo.scale(s[0], s[1], s[2]);
  if (r) { if (r[0]) geo.rotateX(r[0]); if (r[1]) geo.rotateY(r[1]); if (r[2]) geo.rotateZ(r[2]); }
  if (t) geo.translate(t[0], t[1], t[2]);
  return geo;
}
function M(list) {
  const g = mergeGeometries(list, false);
  for (const x of list) x.dispose();
  return g;
}
function buildGeos() {
  const PI = Math.PI;
  const g = {};
  // torso (lathe, origin at spine joint)
  const prof = [[0, 0], [0.15, 0], [0.158, 0.08], [0.163, 0.19], [0.185, 0.32], [0.203, 0.4], [0.198, 0.45], [0.15, 0.495], [0.07, 0.52], [0, 0.525]]
    .map(([x, y]) => new THREE.Vector2(x, y));
  g.torso = T(new THREE.LatheGeometry(prof, 10), { s: [1, 1, 0.62] });
  g.hips = T(new THREE.CylinderGeometry(0.163, 0.15, 0.2, 10), { s: [1, 1, 0.68], t: [0, -0.02, 0] });
  g.skirt = T(new THREE.CylinderGeometry(0.17, 0.3, 0.5, 12, 1, true), { s: [1, 1, 0.82], t: [0, -0.19, 0] });
  // head (neck + skull + nose + ears)
  g.head = M([
    T(new THREE.CylinderGeometry(0.048, 0.056, 0.12, 8), { t: [0, 0.03, 0] }),
    T(new THREE.SphereGeometry(0.1, 10, 8), { s: [0.9, 1.1, 1.0], t: [0, 0.17, 0.01] }),
    T(new THREE.BoxGeometry(0.024, 0.042, 0.03), { r: [0.25, 0, 0], t: [0, 0.158, 0.106] }),
    T(new THREE.SphereGeometry(0.022, 6, 4), { s: [0.5, 1, 0.8], t: [0.09, 0.168, 0.0] }),
    T(new THREE.SphereGeometry(0.022, 6, 4), { s: [0.5, 1, 0.8], t: [-0.09, 0.168, 0.0] }),
    T(new THREE.SphereGeometry(0.06, 7, 4), { s: [1.05, 0.7, 0.9], t: [0, 0.112, 0.035] }), // jaw
  ]);
  g.face = M([
    T(new THREE.SphereGeometry(0.013, 6, 4), { s: [1, 0.75, 0.6], t: [0.034, 0.186, 0.097] }),
    T(new THREE.SphereGeometry(0.013, 6, 4), { s: [1, 0.75, 0.6], t: [-0.034, 0.186, 0.097] }),
    T(new THREE.BoxGeometry(0.032, 0.007, 0.01), { r: [0, 0, 0.12], t: [0.036, 0.205, 0.096] }),
    T(new THREE.BoxGeometry(0.032, 0.007, 0.01), { r: [0, 0, -0.12], t: [-0.036, 0.205, 0.096] }),
    T(new THREE.BoxGeometry(0.036, 0.007, 0.01), { t: [0, 0.128, 0.1] }),
  ]);
  const cap = (rad, th, tilt, sc = [0.95, 1.08, 1.05], y = 0.175) =>
    T(new THREE.SphereGeometry(rad, 10, 5, 0, TAU, 0, PI * th), { s: sc, r: [tilt, 0, 0], t: [0, y, 0.0] });
  g.hairS = cap(0.108, 0.52, -0.38);
  g.hairL = M([cap(0.109, 0.55, -0.3), T(new THREE.BoxGeometry(0.2, 0.3, 0.06), { t: [0, 0.085, -0.068] }),
    T(new THREE.BoxGeometry(0.045, 0.2, 0.08), { t: [0.085, 0.12, -0.02] }), T(new THREE.BoxGeometry(0.045, 0.2, 0.08), { t: [-0.085, 0.12, -0.02] })]);
  g.hairB = M([cap(0.108, 0.52, -0.35), T(new THREE.SphereGeometry(0.05, 8, 6), { t: [0, 0.255, -0.085] })]);
  g.hairC = cap(0.13, 0.56, -0.5, [1, 0.95, 1], 0.185);
  g.cap = M([T(new THREE.SphereGeometry(0.112, 12, 6, 0, TAU, 0, PI / 2), { s: [1, 0.75, 1.05], t: [0, 0.2, 0] }),
    T(new THREE.BoxGeometry(0.16, 0.012, 0.11), { r: [-0.12, 0, 0], t: [0, 0.205, 0.125] })]);
  g.sunhat = M([T(new THREE.CylinderGeometry(0.095, 0.11, 0.1, 12), { t: [0, 0.255, 0] }),
    T(new THREE.CylinderGeometry(0.235, 0.235, 0.012, 16), { t: [0, 0.212, 0] })]);
  g.copcap = M([T(new THREE.CylinderGeometry(0.118, 0.103, 0.085, 12), { t: [0, 0.25, 0] }),
    T(new THREE.CylinderGeometry(0.122, 0.122, 0.015, 12), { t: [0, 0.295, 0] }),
    T(new THREE.BoxGeometry(0.15, 0.012, 0.08), { r: [-0.25, 0, 0], t: [0, 0.215, 0.11] }),
    T(new THREE.BoxGeometry(0.04, 0.03, 0.01), { t: [0, 0.255, 0.118] })]);
  g.glasses = M([T(new THREE.BoxGeometry(0.15, 0.012, 0.012), { t: [0, 0.198, 0.103] }),
    T(new THREE.BoxGeometry(0.052, 0.034, 0.012), { t: [0.036, 0.185, 0.105] }),
    T(new THREE.BoxGeometry(0.052, 0.034, 0.012), { t: [-0.036, 0.185, 0.105] }),
    T(new THREE.BoxGeometry(0.008, 0.008, 0.1), { t: [0.083, 0.192, 0.05] }),
    T(new THREE.BoxGeometry(0.008, 0.008, 0.1), { t: [-0.083, 0.192, 0.05] })]);
  g.bandana = M([cap(0.113, 0.5, -0.22, [0.98, 1.04, 1.07], 0.178),
    T(new THREE.BoxGeometry(0.035, 0.11, 0.012), { r: [0.3, 0, 0.35], t: [0.025, 0.14, -0.118] }),
    T(new THREE.BoxGeometry(0.035, 0.1, 0.012), { r: [0.3, 0, -0.3], t: [-0.02, 0.145, -0.118] })]);
  g.uarm = T(new THREE.CapsuleGeometry(0.047, 0.19, 2, 7), { t: [0, -0.13, 0] });
  g.sleeve = T(new THREE.CylinderGeometry(0.07, 0.063, 0.15, 8), { t: [0, -0.055, 0] });
  g.farm = T(new THREE.CapsuleGeometry(0.04, 0.18, 2, 7), { t: [0, -0.12, 0] });
  g.hand = T(new THREE.SphereGeometry(0.042, 6, 4), { s: [0.9, 1.35, 0.68], t: [0, -0.045, 0.006] });
  g.thigh = T(new THREE.CylinderGeometry(0.084, 0.063, 0.45, 8), { t: [0, -0.2, 0] });
  g.shin = T(new THREE.CylinderGeometry(0.062, 0.047, 0.43, 8), { t: [0, -0.2, 0] });
  g.shoe = M([T(new THREE.BoxGeometry(0.095, 0.07, 0.2), { t: [0, -0.047, 0.03] }),
    T(new THREE.CylinderGeometry(0.0475, 0.0475, 0.07, 8, 1, false, 0, PI), { r: [0, PI / 2, 0], t: [0, -0.047, 0.13] })]);
  g.bag = M([T(new THREE.BoxGeometry(0.09, 0.26, 0.22), { t: [0, -0.24, 0] }),
    T(new THREE.BoxGeometry(0.012, 0.11, 0.012), { t: [0, -0.07, 0.05] }), T(new THREE.BoxGeometry(0.012, 0.11, 0.012), { t: [0, -0.07, -0.05] })]);
  g.phone = T(new THREE.BoxGeometry(0.014, 0.11, 0.056), { t: [0, -0.07, 0.02] });
  g.gun = M([T(new THREE.BoxGeometry(0.03, 0.17, 0.042), { t: [0, -0.1, 0.01] }),
    T(new THREE.BoxGeometry(0.026, 0.04, 0.09), { r: [0.25, 0, 0], t: [0, -0.045, -0.04] })]);
  g.towel = M([T(new THREE.BoxGeometry(0.13, 0.34, 0.022), { t: [0.1, -0.13, 0.136] }),
    T(new THREE.BoxGeometry(0.13, 0.34, 0.022), { t: [0.1, -0.13, -0.136] }),
    T(new THREE.BoxGeometry(0.13, 0.025, 0.29), { t: [0.1, 0.045, 0] })]);
  g.mat = T(new THREE.PlaneGeometry(0.85, 1.9), { r: [-PI / 2, 0, 0] });
  g.pool = T(new THREE.CircleGeometry(0.5, 14), { r: [-PI / 2, 0, 0] });
  return g;
}

// name, geometry, joints (2 = bilateral), colour key, casts shadow, girth
const PARTS = [
  ['hips', [PELVIS], 'pants', true, 'h'],
  ['skirt', [PELVIS], 'dress', true, 'h'],
  ['torso', [SPINE], 'shirt', true, 't'],
  ['head', [HEAD], 'skin', true, null],
  ['face', [HEAD], 'face', false, null],
  ['hairS', [HEAD], 'hair', false, null],
  ['hairL', [HEAD], 'hair', true, null],
  ['hairB', [HEAD], 'hair', false, null],
  ['hairC', [HEAD], 'hair', false, null],
  ['cap', [HEAD], 'hat', false, null],
  ['sunhat', [HEAD], 'hat', true, null],
  ['copcap', [HEAD], 'hat', false, null],
  ['glasses', [HEAD], 'glasses', false, null],
  ['bandana', [HEAD], 'bandana', false, null],
  ['uarm', [SHL, SHR], 'uarm', true, null],
  ['sleeve', [SHL, SHR], 'shirt', false, null],
  ['farm', [ELL, ELR], 'farm', false, null],
  ['hand', [HANDL, HANDR], 'skin', false, null],
  ['thigh', [HIPL, HIPR], 'thigh', true, null],
  ['shin', [KNEEL, KNEER], 'shin', true, null],
  ['shoe', [ANKL, ANKR], 'shoe', false, null],
  ['bag', [HANDL], 'bag', false, null],
  ['phone', [HANDR], 'phone', false, null],
  ['gun', [HANDR], 'gun', false, null],
  ['towel', [CHEST], 'towel', false, null],
];
const PI_ = {}; PARTS.forEach((p, i) => { PI_[p[0]] = i; });
const DENSE_PARTS = new Set(['hips', 'torso', 'head', 'face', 'uarm', 'farm', 'hand', 'thigh', 'shin', 'shoe']);

// ------------------------------------------------------------------ looks
function makeLook(arch) {
  const L = {
    arch, female: chance(0.5), scale: rr(0.93, 1.06), gT: 1, gH: 1,
    skin: pick(SKIN), hair: pick(HAIR), hairStyle: 'S', shirt: pick(SHIRT), sleeve: true, longSleeve: false,
    pants: pick(PANTS), shorts: false, dress: false, dressCol: '#ff7aa2', shoe: pick(SHOES), hat: null, hatCol: pick(HATS),
    glasses: chance(0.15), bandana: false, bag: false, bagCol: pick(BAGS), towel: false, towelCol: pick(TOWELS),
    walk: rr(1.1, 1.5), face: '#24160f', glassCol: '#101114',
  };
  if (chance(0.08)) L.hair = pick(HAIR_FUN);
  if (L.female) { L.scale *= 0.955; L.gT = rr(0.86, 0.94); L.gH = rr(1.0, 1.07); L.hairStyle = pick(['L', 'L', 'B', 'S', 'C', 'L']); L.walk *= 1.02; }
  else { L.gT = rr(0.98, 1.12); L.gH = rr(0.97, 1.06); L.hairStyle = pick(['S', 'S', 'S', 'C', 'N', 'S']); }
  if (chance(0.16)) { L.gT *= 1.15; L.gH *= 1.13; L.walk *= 0.9; }
  const casualBottom = () => { if (L.female && chance(0.32)) { L.dress = true; L.dressCol = pick(DRESS); } else if (chance(0.35)) { L.shorts = true; L.pants = pick(SHORTS); } };
  switch (arch) {
    case 'business':
      L.longSleeve = true; L.shirt = pick(BUSINESS_SHIRT); L.pants = pick(BUSINESS_PANTS); L.shoe = pick(['#1c1c1c', '#3b2416', '#1c1c1c']);
      if (L.female && chance(0.3)) { L.dress = true; L.dressCol = pick(['#2b2d42', '#540d6e', '#8d0801', '#1b2233', '#f7f7f7']); L.longSleeve = false; L.sleeve = false; }
      if (chance(0.3)) { L.bag = true; L.bagCol = pick(['#2a1e16', '#1c1c1c', '#5a3a22']); }
      L.glasses = chance(0.1); L.walk = rr(1.3, 1.6);
      break;
    case 'tourist':
      L.shirt = pick(HAWAII); L.shorts = chance(0.75); L.pants = L.shorts ? pick(SHORTS) : pick(PANTS);
      if (chance(0.6)) { L.hat = chance(0.5) ? 'sunhat' : 'cap'; L.hatCol = L.hat === 'sunhat' ? pick(STRAW) : pick(HATS); }
      L.glasses = chance(0.55); L.bag = chance(0.35); L.shoe = pick(['#b08d63', '#f2f2f2', '#c9b79c']); L.walk = rr(0.95, 1.25);
      break;
    case 'beach':
      L.sleeve = !chance(0.6); L.shorts = true; L.pants = pick(SHORTS);
      if (L.female && chance(0.35)) { L.dress = true; L.dressCol = pick(DRESS); L.sleeve = false; }
      if (chance(0.35)) { L.hat = chance(0.6) ? 'sunhat' : 'cap'; L.hatCol = L.hat === 'sunhat' ? pick(STRAW) : pick(HATS); }
      L.glasses = chance(0.6); L.towel = chance(0.5); L.shoe = chance(0.5) ? L.skin : pick(['#b08d63', '#ff3d8b', '#2de2e6']);
      L.walk = rr(0.95, 1.3);
      break;
    case 'jogger':
      L.sleeve = !chance(0.6); L.shorts = true; L.dress = false; L.pants = pick(['#111111', '#25262b', '#118ab2', '#ef476f', '#6b6b6b']);
      L.shirt = pick(['#fee440', '#00bbf9', '#f15bb5', '#ffffff', '#06d6a0', '#ff6f61', '#111111']);
      L.shoe = pick(['#f2f2f2', '#ff3d8b', '#2de2e6', '#fee440']); if (chance(0.3)) { L.hat = 'cap'; L.hatCol = pick(HATS); }
      L.glasses = chance(0.25); L.walk = rr(3.0, 3.7); L.jog = true; if (L.female && L.hairStyle === 'L') L.hairStyle = 'B';
      break;
    case 'elder':
      L.hair = pick(HAIR_OLD); L.scale *= 0.97; L.walk = rr(0.8, 1.05); L.shirt = pick(['#e9e2d0', '#a8b5a2', '#c9d6e8', '#d8b4a0', '#8ecae6', '#f8f4e3']);
      L.pants = pick(['#c2a878', '#8a8478', '#5b6b3a', '#3d3a35']); if (L.female && chance(0.4)) { L.dress = true; L.dressCol = pick(['#8ecae6', '#cdb4db', '#a8b5a2', '#f7f7f7']); }
      if (chance(0.45)) { L.hat = chance(0.5) ? 'sunhat' : 'cap'; L.hatCol = L.hat === 'sunhat' ? pick(STRAW) : '#f2f2f2'; }
      L.glasses = chance(0.3); L.bag = chance(0.25); if (!L.female && chance(0.4)) L.hairStyle = 'N';
      break;
    case 'worker':
      L.female = L.female && chance(0.4); L.shirt = pick(['#ff8c1a', '#f2c230', '#ff8c1a', '#5c677d']); L.pants = pick(['#2f4a7a', '#3d3a35', '#1f2f4f']);
      L.shoe = pick(['#5a3a22', '#3b2416']); if (chance(0.6)) { L.hat = 'cap'; L.hatCol = pick(['#f2c230', '#ffffff', '#ff8c1a']); }
      L.walk = rr(1.1, 1.35); L.gT *= 1.05;
      break;
    case 'party':
      L.shirt = pick(NEON); if (L.female && chance(0.55)) { L.dress = true; L.dressCol = pick(NEON); L.sleeve = false; } else casualBottom();
      L.glasses = chance(0.15); L.walk = rr(1.0, 1.3);
      break;
    case 'gang':
      L.female = chance(0.15); L.sleeve = !chance(0.75); L.shirt = pick(['#f4f4f4', '#151515', '#3a3f44', '#0f766e', '#f4f4f4']);
      L.pants = pick(['#1f2f4f', '#151515', '#3a3f44', '#2f4a7a']); L.shorts = chance(0.2); L.shoe = pick(['#f2f2f2', '#151515', '#f2f2f2']);
      L.bandana = true; L.glasses = chance(0.35); L.gT = L.female ? 0.92 : rr(1.06, 1.16); L.hairStyle = L.female ? 'B' : pick(['S', 'N', 'S']);
      L.walk = rr(1.1, 1.3); L.dress = false;
      break;
    case 'cop':
      L.female = chance(0.25); L.shirt = COP_SHIRT; L.pants = COP_PANTS; L.shoe = '#101010'; L.hat = 'copcap'; L.hatCol = COP_PANTS;
      L.dress = false; L.shorts = false; L.sleeve = true; L.longSleeve = false; L.glasses = chance(0.2); L.gT = L.female ? 0.95 : rr(1.04, 1.14);
      if (L.hairStyle === 'L') L.hairStyle = 'B'; L.walk = rr(1.2, 1.4); L.bag = false;
      break;
    case 'swimmer':
      L.sleeve = false; L.shorts = true; L.dress = false; L.shirt = pick(TOWELS); L.pants = chance(0.5) ? L.shirt : pick(SHORTS);
      L.shoe = L.skin; L.glasses = chance(0.45); if (chance(0.25)) { L.hat = 'sunhat'; L.hatCol = pick(STRAW); }
      break;
    default: // casual
      if (chance(0.3)) L.sleeve = false;
      casualBottom(); if (chance(0.15)) { L.hat = 'cap'; L.hatCol = pick(HATS); } L.bag = chance(0.14);
      break;
  }
  if (L.dress) { L.shorts = false; if (!L.sleeve) L.sleeve = false; }
  return L;
}

// ------------------------------------------------------------------ scratch objects
const _eu = new THREE.Euler();
const _q = new THREE.Quaternion();
const _pv = new THREE.Vector3();
const _sc = new THREE.Vector3();
const _ml = new THREE.Matrix4();
const _mg = new THREE.Matrix4();
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
const WHITE = new THREE.Color(1, 1, 1);

export class NPCs {
  constructor(G) {
    this.G = G;
    this.list = [];
    this.groups = [];
    this.gangHostile = false;
    this.ready = false;
    this._free = [];
    for (let i = MAX - 1; i >= 0; i--) this._free.push(i);
    this._slotUsed = new Uint8Array(MAX);
    this._hi = 0;
    this._frame = 0;
    this._popT = 0;
    this._scanT = 0;
    this._lastScream = -9;
    this._screams = 0;
    this._colorCache = new Map();
    this._T = new Float32Array(NJ * 3);
    this._J = []; for (let i = 0; i < NJ; i++) this._J.push(new THREE.Matrix4());
    this._nextId = 1;
    this._initialFill = false;
    this._errs = new Map();
    this._driverGeos = [];
    this.stats = { spawned: 0, killed: 0 };
  }

  async init() {
    const G = this.G;
    const geos = buildGeos();
    this.geos = geos;
    this.mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.78, metalness: 0.02 });
    this.matDS = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.82, metalness: 0, side: THREE.DoubleSide });
    this.matShiny = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3, metalness: 0.55 });
    // night lift: a touch of self-illumination in each instance's own colour (keeps clothes readable at night)
    this._lift = { value: 0 };
    for (const m of [this.mat, this.matDS]) {
      m.onBeforeCompile = (sh) => {
        sh.uniforms.uNightLift = this._lift;
        sh.fragmentShader = 'uniform float uNightLift;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n\ttotalEmissiveRadiance += diffuseColor.rgb * uNightLift;');
      };
      m.customProgramCacheKey = () => 'npcLift';
    }
    const shadows = G.settings?.quality !== 'low';
    this.parts = PARTS.map(([name, joints, ck, sh, girth]) => {
      const mult = joints.length;
      const mat = name === 'skirt' ? this.matDS : (name === 'glasses' || name === 'gun') ? this.matShiny : this.mat;
      const mesh = new THREE.InstancedMesh(geos[name], mat, MAX * mult);
      mesh.name = 'ped_' + name;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.castShadow = shadows && sh;
      mesh.receiveShadow = true;
      for (let i = 0; i < MAX * mult; i++) { mesh.setMatrixAt(i, ZERO); mesh.setColorAt(i, WHITE); }
      mesh.count = 0;
      G.scene.add(mesh);
      // accessories (hats, hair styles, bags, guns...) keep a compact list of wearers, so their
      // instance count is the number of peds wearing them instead of every slot
      const sparse = !DENSE_PARTS.has(name);
      return { name, joints, ck, girth, mult, mesh, sparse, map: sparse ? new Int16Array(MAX).fill(-1) : null, slots: sparse ? [] : null };
    });
    const mkFlat = (geo, rough) => {
      const m = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: rough, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), MAX);
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; m.receiveShadow = true; m.renderOrder = 1;
      for (let i = 0; i < MAX; i++) { m.setMatrixAt(i, ZERO); m.setColorAt(i, WHITE); }
      m.count = 0; G.scene.add(m); return m;
    };
    this.matMesh = mkFlat(geos.mat, 0.95);
    this.poolMesh = mkFlat(geos.pool, 0.25);
    this.poolMesh.material.transparent = true; this.poolMesh.material.opacity = 0.85; this.poolMesh.material.depthWrite = false;

    this._buildNav();

    G.events.on('shot', (e) => this._onShot(e));
    G.events.on('explosion', (e) => this._onExplosion(e));
    G.events.on('player:respawned', () => this._calmAll());
    G.events.on('player:died', () => this._calmAll(true));
    G.events.on('gang:hostile', (e) => this.setGangHostile(e?.value ?? e ?? true));
    this.ready = true;
  }

  // ================================================================== navigation (sidewalk strips)
  _buildNav() {
    const W = this.G.world;
    const strips = (W && W.walkStrips) || [];
    this.strips = strips.map((s, i) => {
      const dx = s.bx - s.ax, dz = s.bz - s.az, len = Math.hypot(dx, dz) || 1;
      const ux = dx / len, uz = dz / len;
      const px = uz, pz = -ux; // perpendicular
      const mx = (s.ax + s.bx) / 2, mz = (s.az + s.bz) / 2;
      let curb = 0;
      try {
        if (W.isRoad?.(mx + px * 3.2, mz + pz * 3.2)) curb = 1;
        else if (W.isRoad?.(mx - px * 3.2, mz - pz * 3.2)) curb = -1;
      } catch (e) { /* ignore */ }
      return { i, ax: s.ax, az: s.az, bx: s.bx, bz: s.bz, ux, uz, px, pz, len, curb, turn: [[], []], cross: [[], []] };
    });
    // spatial grid
    this._cell = 50;
    this._grid = new Map();
    for (const s of this.strips) {
      const x0 = Math.floor((Math.min(s.ax, s.bx) - 3) / this._cell), x1 = Math.floor((Math.max(s.ax, s.bx) + 3) / this._cell);
      const z0 = Math.floor((Math.min(s.az, s.bz) - 3) / this._cell), z1 = Math.floor((Math.max(s.az, s.bz) + 3) / this._cell);
      for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) {
        const k = x * 4096 + z; let a = this._grid.get(k); if (!a) { a = []; this._grid.set(k, a); } a.push(s.i);
      }
    }
    // endpoint links
    const E = [];
    for (const s of this.strips) { E.push({ s, k: 0, x: s.ax, z: s.az }); E.push({ s, k: 1, x: s.bx, z: s.bz }); }
    const rast = (x, z) => (W?.surfaceAt ? W.surfaceAt(x, z) : W && W._rast ? W._rast(x, z) : (W?.isRoad?.(x, z) ? 1 : W?.isSidewalk?.(x, z) ? 2 : 0));
    const pathOk = (ax, az, bx, bz) => {
      const L = Math.hypot(bx - ax, bz - az), n = Math.max(2, Math.ceil(L / 1.5));
      let road = 0;
      for (let i = 1; i < n; i++) {
        const x = ax + (bx - ax) * i / n, z = az + (bz - az) * i / n;
        const v = rast(x, z);
        if (v === 1) road++; else if (v !== 2 && v !== 7) return false;
        const c = W.collideCircle?.(x, z, 0.25); if (c && c.hit) return false;
      }
      return road > 0;
    };
    for (let a = 0; a < E.length; a++) {
      const ea = E[a], s = ea.s;
      const ox = ea.k === 1 ? s.ux : -s.ux, oz = ea.k === 1 ? s.uz : -s.uz;      // outward
      const nx = s.px * s.curb, nz = s.pz * s.curb;                              // towards curb
      for (let b = 0; b < E.length; b++) {
        if (a === b) continue;
        const eb = E[b]; if (eb.s === s) continue;
        const dx = eb.x - ea.x, dz = eb.z - ea.z;
        if (Math.abs(dx) > 36 || Math.abs(dz) > 36) continue;
        const d = Math.hypot(dx, dz);
        if (d < 4.6) { s.turn[ea.k].push(b); continue; }
        const along = dx * ox + dz * oz, lat = Math.abs(dx * oz - dz * ox);
        let ok = along > 4.5 && along < 34 && lat < 2.4;
        if (!ok && s.curb) { const an = dx * nx + dz * nz, la = Math.abs(dx * ox + dz * oz); ok = an > 4.5 && an < 34 && la < 2.4; }
        if (!ok) continue;
        if (!pathOk(ea.x, ea.z, eb.x, eb.z)) continue;
        const mx = (ea.x + eb.x) / 2, mz = (ea.z + eb.z) / 2;
        let node = null; try { node = W.nearestNode?.(mx, mz) || null; } catch (e) { node = null; }
        if (node && Math.hypot(node.x - mx, node.z - mz) > 30) node = null;
        s.cross[ea.k].push({ e: b, axis: Math.abs(dx) > Math.abs(dz) ? 'z' : 'x', node, mx, mz });
      }
    }
    this._E = E;
  }
  _nearestStrip(x, z, maxD = 40) {
    let best = null, bd = maxD, bt = 0;
    const cx = Math.floor(x / this._cell), cz = Math.floor(z / this._cell);
    for (let ix = cx - 1; ix <= cx + 1; ix++) for (let iz = cz - 1; iz <= cz + 1; iz++) {
      const a = this._grid?.get(ix * 4096 + iz); if (!a) continue;
      for (const i of a) {
        const s = this.strips[i];
        const t = clamp(((x - s.ax) * s.ux + (z - s.az) * s.uz), 0, s.len);
        const d = Math.hypot(s.ax + s.ux * t - x, s.az + s.uz * t - z);
        if (d < bd) { bd = d; best = s; bt = t; }
      }
    }
    return best ? { s: best, t: bt, d: bd } : null;
  }

  // ================================================================== public API
  spawnPed(x, z, opts = {}) {
    const kind = opts.kind || 'ped';
    const arch = opts.arch || (kind === 'gang' ? 'gang' : kind === 'cop' ? 'cop' : this._archFor(x, z));
    const look = opts.look || makeLook(arch);
    const ped = this._create(x, z, kind, look, opts);
    if (!ped) return null;
    ped.persistent = opts.persistent !== undefined ? !!opts.persistent : !opts.ambient;
    if (opts.hostile) this._makeHostile(ped);
    else if (opts.state === 'idle' || opts.idle) this._setIdle(ped, opts.idle || 'stand', opts.idleTime ?? Infinity);
    else if (kind === 'gang') { ped.ai.home = { x: ped.position.x, z: ped.position.z }; this._setIdle(ped, 'hang', Infinity); }
    else this._resumeWalk(ped);
    return ped;
  }
  remove(ped) {
    const i = this.list.indexOf(ped);
    if (i < 0) return;
    this.list.splice(i, 1);
    this._releaseSlot(ped);
    if (ped.group) { const m = ped.group.members; const k = m.indexOf(ped); if (k >= 0) m.splice(k, 1); }
    ped.removed = true;
  }
  nearest(pos, maxDist = Infinity, filter) {
    let best = null, bd = maxDist * maxDist;
    for (const p of this.list) {
      if (filter && !filter(p)) continue;
      const dx = p.position.x - pos.x, dz = p.position.z - pos.z, d = dx * dx + dz * dz;
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  }
  // public: turn a ped against the player (gangs draw guns / fight, cops attack) or calm them down
  makeHostile(ped) { if (ped && !ped.removed) this._makeHostile(ped); }
  calm(ped) { if (ped && !ped.removed) this._calm(ped); }
  setGangHostile(on = true) {
    this.gangHostile = !!on;
    for (const p of this.list) if (p.kind === 'gang' && p.alive) { if (on) this._makeHostile(p); else this._calm(p); }
    for (const g of this.groups) g.hostile = !!on;
  }

  damage(ped, amount, source, hitPoint, dir) {
    if (!ped || !ped.alive || amount <= 0 || ped.removed) return;
    const G = this.G;
    const fromPlayer = this._isPlayer(source);
    const melee = fromPlayer && (G.combat?.current === 'fist' || source === 'player' && !dir?.lengthSq?.()) && G.player && Math.hypot(G.player.position.x - ped.position.x, G.player.position.z - ped.position.z) < 2.6;
    const explosive = !!(dir && dir.y > 0.45 && amount > 25 && !melee);
    ped.health -= amount;
    ped.lastHit = { source, fromPlayer, t: G.time.t };
    G.events.emit('npc:damaged', { ped, amount, source, fromPlayer });
    if (ped.health <= 0) { this._kill(ped, source, dir, amount, explosive); return; }
    ped.ai.flinch = 0.28;
    // knockback / knock-down
    if (dir && (explosive || amount >= 45)) {
      const k = explosive ? clamp(3 + amount * 0.06, 3, 11) : 2.2;
      this._launch(ped, dir.x * k, explosive ? 3 + amount * 0.03 : 1.6, dir.z * k, (chance(0.5) ? 1 : -1) * rr(4, 7), rr(-3, 3), rr(-2, 2));
    } else if (melee && amount >= 18 && chance(0.35)) {
      const hx = dir ? dir.x : Math.sin(G.player.heading), hz = dir ? dir.z : Math.cos(G.player.heading);
      this.faceTo(ped, ped.position.x - hx, ped.position.z - hz);
      this._launch(ped, hx * 2.6, 2.2, hz * 2.6, -rr(4.5, 6.5), rr(-1, 1), rr(-1, 1));
    }
    // behaviour reaction
    if (ped.kind === 'gang') { if (fromPlayer) this._makeGroupHostile(ped); return; }
    if (ped.kind === 'cop') { if (fromPlayer && !ped.controller) this._makeHostile(ped); G.events.emit('npc:copAssaulted', { ped, source }); return; }
    if (ped.controller || ped.hostile) return;
    if (melee && fromPlayer) {
      if (ped.state !== 'fight' && ped.health > ped.maxHealth * 0.4 && chance(0.5) && !ped.look.jog && ped.look.arch !== 'elder') {
        this._startFight(ped);
      } else if (ped.state !== 'fight' || ped.health < ped.maxHealth * 0.4) this._flee(ped, G.player.position.x, G.player.position.z, rr(8, 14), true);
    } else if (!ped.bodyOn) {
      const sx = hitPoint?.x ?? G.player?.position.x ?? ped.position.x, sz = hitPoint?.z ?? G.player?.position.z ?? ped.position.z;
      const src = fromPlayer && G.player ? G.player.position : { x: sx - (dir?.x || 0) * 5, z: sz - (dir?.z || 0) * 5 };
      this._flee(ped, src.x, src.z, rr(10, 16), true);
    } else ped.ai.afterGetup = 'flee';
  }

  hitByVehicle(ped, v) {
    if (!ped || ped.removed || !v) return;
    const G = this.G;
    const vel = v.velocity;
    let vx = vel ? vel.x : Math.sin(v.heading || 0) * (v.speed || 0);
    let vz = vel ? vel.z : Math.cos(v.heading || 0) * (v.speed || 0);
    let sp = Math.hypot(vx, vz);
    if (!(sp > 0)) sp = Math.abs(v.speed || 0);
    if (!ped.alive) {
      if (ped.bodyOn && sp > 3) { const b = ped.body; b.vx += vx * 0.5; b.vz += vz * 0.5; b.vy = Math.max(b.vy, 1 + sp * 0.12); b.air = true; b.rest = 0; }
      return;
    }
    const h = v.heading || 0, s = Math.sin(h), c = Math.cos(h);
    const dx = ped.position.x - v.position.x, dz = ped.position.z - v.position.z;
    const lx = dx * c - dz * s;
    const side = lx >= 0 ? 1 : -1;
    const rx = c * side, rz = -s * side;
    if (sp < 2.2) { // nudge
      ped.position.x += rx * 0.35; ped.position.z += rz * 0.35; ped.ai.flinch = 0.3;
      if (ped.kind === 'ped' && !ped.hostile && !ped.controller && chance(0.5)) this._flee(ped, v.position.x, v.position.z, rr(3, 6), false);
      return;
    }
    const src = v.driver === 'player' || v === G.player?.vehicle ? 'player' : v;
    const dmg = sp * sp * 0.55 + 4;
    this.faceTo(ped, v.position.x, v.position.z);
    const up = 1.6 + sp * 0.33;
    this._launch(ped, vx * 0.9 + rx * sp * 0.22, up, vz * 0.9 + rz * sp * 0.22, -(4 + sp * 0.45), rr(-4, 4), rr(-3, 3) * side);
    G.audio?.play?.('punch', { position: ped.position, pitch: 0.55, volume: 1 });
    if (sp > 9) G.audio?.play?.('crash', { position: ped.position, volume: 0.25, pitch: 1.4 });
    this._scream(ped, 1);
    ped.health -= dmg;
    ped.lastHit = { source: src, fromPlayer: src === 'player', t: G.time.t };
    G.events.emit('npc:damaged', { ped, amount: dmg, source: src, fromPlayer: src === 'player' });
    if (ped.health <= 0) this._kill(ped, src, null, dmg, true);
    else {
      if (ped.kind === 'gang' && src === 'player') this._makeGroupHostile(ped);
      else if (ped.kind === 'ped' && !ped.controller) ped.ai.afterGetup = 'flee';
    }
    this._panicAround(ped.position.x, ped.position.z, 16, v.position.x, v.position.z);
  }

  eject(x, z, fromVehicle, driverKind) {
    const G = this.G;
    const isCop = driverKind === 'police' || !!fromVehicle?.isPolice;
    let px = x, pz = z;
    let ax = 1, az = 0;
    const FV = fromVehicle?.position ? fromVehicle : null;
    if (FV) {
      // put the body clear of the bodywork: a full metre outside the door, on the side it came from
      const h = FV.heading || 0, s = Math.sin(h), c = Math.cos(h);
      const dx = x - FV.position.x, dz = z - FV.position.z;
      const lx = dx * c - dz * s, lz = clamp(dx * s + dz * c, -(FV.length || 4.4) * 0.3, (FV.length || 4.4) * 0.3);
      const side = lx >= 0 ? 1 : -1, off = (FV.width || 1.9) / 2 + 1.0;
      px = FV.position.x + c * side * off + s * lz; pz = FV.position.z - s * side * off + c * lz;
      ax = c * side; az = -s * side;
    }
    const c = G.world?.collideCircle?.(px, pz, 0.35); if (c) { px = c.x; pz = c.z; }
    const ped = this.spawnPed(px, pz, { kind: isCop ? 'cop' : 'ped', ambient: true, arch: isCop ? 'cop' : pick(['casual', 'business', 'casual', 'tourist', 'worker', 'party']) });
    if (!ped) return null;
    ped.persistent = false;
    if (!FV && fromVehicle?.position) { ax = px - fromVehicle.position.x; az = pz - fromVehicle.position.z; const l = Math.hypot(ax, az) || 1; ax /= l; az /= l; }
    // facing away from the car and stumbling forward onto the tarmac
    this.faceTo(ped, ped.position.x + ax, ped.position.z + az);
    const carjack = !!fromVehicle && !fromVehicle.bailed && fromVehicle.driver !== null || driverKind === undefined;
    if (carjack) {
      const out = rr(2.5, 3.5);
      this._launch(ped, ax * out, rr(1.2, 1.8), az * out, rr(3, 4), rr(-1, 1), rr(-0.6, 0.6));
      ped.body.getupDelay = rr(0.5, 1.1);
      ped.ai.ejectV = fromVehicle || null; ped.ai.ejectT = 2.5;
    } else ped.ai.flinch = 0.3; // bailing out on their own: they jump out and run
    this._scream(ped, 0.8);
    const P = G.player;
    if (isCop) {
      if ((G.police?.wanted || 0) > 0) ped.ai.afterGetup = 'hostile';
      else ped.ai.afterGetup = 'walk';
    } else if (P && !P.vehicle && chance(0.33) && ped.look.arch !== 'elder') ped.ai.afterGetup = 'fight';
    else if (P && chance(0.33) && ped.look.arch !== 'elder') ped.ai.afterGetup = 'fight';
    else ped.ai.afterGetup = 'flee';
    if (ped.ai.afterGetup === 'fight' && P?.vehicle) ped.ai.afterGetup = 'flee';
    ped.ai.carjack = carjack;
    if (!carjack) {
      const nxt = ped.ai.afterGetup; ped.ai.afterGetup = null;
      if (nxt === 'hostile') this._makeHostile(ped);
      else if (nxt === 'fight') this._startFight(ped);
      else if (nxt === 'walk') this._resumeWalk(ped);
      else this._flee(ped, FV ? FV.position.x : px - ax, FV ? FV.position.z : pz - az, rr(8, 14), true);
    }
    G.events.emit('npcs:ejected', { ped, vehicle: fromVehicle, kind: ped.kind });
    return ped;
  }

  // Seated driver mesh (single merged mesh, vertex colours). Origin at the hip/seat point, facing +Z.
  makeDriver(opts = {}) {
    const kind = opts.kind || (opts.police ? 'cop' : 'ped');
    let entry;
    if (kind === 'cop') entry = this._driverGeos.find((d) => d.cop);
    else if (this._driverGeos.filter((d) => !d.cop).length >= 8) entry = pick(this._driverGeos.filter((d) => !d.cop));
    if (!entry) {
      const look = makeLook(kind === 'cop' ? 'cop' : pick(['casual', 'business', 'casual', 'tourist', 'worker', 'party', 'elder']));
      look.bag = false; look.towel = false;
      const A = new Float32Array(NJ * 3);
      A[HIPL * 3] = -1.45; A[HIPR * 3] = -1.45; A[KNEEL * 3] = 1.35; A[KNEER * 3] = 1.35; A[ANKL * 3] = 0.1; A[ANKR * 3] = 0.1;
      A[HIPL * 3 + 2] = 0.06; A[HIPR * 3 + 2] = -0.06;
      A[SHL * 3] = -0.95; A[SHR * 3] = -0.95; A[SHL * 3 + 2] = -0.12; A[SHR * 3 + 2] = 0.12; A[ELL * 3] = -0.7; A[ELR * 3] = -0.7;
      A[SPINE * 3] = -0.12; A[HEAD * 3] = 0.08;
      entry = { cop: kind === 'cop', geo: this._bake(look, A) };
      this._driverGeos.push(entry);
    }
    if (!this._driverMat) this._driverMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78 });
    const mesh = new THREE.Mesh(entry.geo, this._driverMat);
    mesh.castShadow = false;
    const g = new THREE.Group(); g.add(mesh); g.name = 'npcDriver'; g.userData.npcDriver = true;
    return g;
  }

  // ---- helpers for other modules (police, missions) driving a ped through ped.controller
  moveTo(ped, x, z, speed = 1.4) { ped.ai.move = { x, z, speed }; }
  stop(ped) { ped.ai.move = null; }
  faceTo(ped, x, z) { const dx = x - ped.position.x, dz = z - ped.position.z; if (dx * dx + dz * dz > 1e-6) { ped.heading = Math.atan2(dx, dz); ped.ai.wantH = ped.heading; } }
  aimAt(ped, target) { ped.ai.aim = target || null; ped.weaponOut = !!target && !!ped.weapon; }
  fire(ped, target, damage = 8, opts = {}) { return this._fireAt(ped, target, damage, opts); }
  handPosition(ped, out = new THREE.Vector3()) {
    const h = ped.heading, s = Math.sin(h), c = Math.cos(h), sc = ped.scale;
    return out.set(ped.position.x + s * 0.5 * sc - c * 0.18 * sc, ped.groundY + 1.36 * sc, ped.position.z + c * 0.5 * sc + s * 0.18 * sc);
  }

  // ================================================================== creation / slots
  _archFor(x, z) {
    const G = this.G, W = G.world;
    const night = this._isNightHour();
    let d = '';
    try { d = W?.districtName?.(x, z) || ''; } catch (e) { d = ''; }
    if (x > 350 && z > -380) return night && chance(0.35) ? 'party' : pick(['beach', 'beach', 'beach', 'tourist', 'tourist', 'jogger', 'casual', 'beach']);
    if (night && chance(0.3)) return 'party';
    switch (d) {
      case 'Centro Financiero': return pick(['business', 'business', 'business', 'casual', 'casual', 'casual', 'tourist', 'jogger', 'elder']);
      case 'Barrio Art Déco': return pick(['casual', 'casual', 'tourist', 'tourist', 'party', 'beach', 'jogger', 'elder', 'casual']);
      case 'Zona Industrial': case 'Puerto de Carga': return pick(['worker', 'worker', 'worker', 'casual', 'casual']);
      case 'Colinas de Altamira': return pick(['elder', 'elder', 'jogger', 'jogger', 'casual', 'casual', 'business']);
      case 'Parque de la Laguna': return pick(['jogger', 'jogger', 'casual', 'elder', 'tourist']);
      default: return pick(['casual', 'casual', 'casual', 'casual', 'tourist', 'elder', 'jogger', 'business', 'business']);
    }
  }
  _isNightHour() { const h = this.G.time.hour; return h >= 20.5 || h < 5.5; }
  _color(hex) {
    let c = this._colorCache.get(hex);
    if (!c) { c = new THREE.Color(hex); this._colorCache.set(hex, c); }
    return c;
  }
  _create(x, z, kind, look, opts = {}) {
    if (!this._free.length) {
      // recycle the farthest ambient ped
      const P = this._anchor(); let far = null, fd = 0;
      for (const p of this.list) { if (p.persistent) continue; const d = Math.hypot(p.position.x - P.x, p.position.z - P.z); if (d > fd) { fd = d; far = p; } }
      if (!far) return null;
      this.remove(far);
    }
    const slot = this._free.pop();
    this._slotUsed[slot] = 1;
    if (slot + 1 > this._hi) this._hi = slot + 1;
    const obj = new THREE.Object3D();
    obj.name = 'npc';
    const ped = {
      id: this._nextId++, slot, kind, look, object: obj, position: obj.position, heading: opts.heading ?? rr(-Math.PI, Math.PI),
      velocity: new THREE.Vector3(), vx: 0, vz: 0, speed: 0,
      health: opts.health ?? (kind === 'cop' ? 120 : kind === 'gang' ? 110 : 70), maxHealth: 0, alive: true, state: 'idle',
      radius: 0.35, height: 1.8 * look.scale, scale: look.scale,
      hostile: false, weapon: opts.weapon !== undefined ? opts.weapon : (kind === 'cop' ? 'pistol' : null), weaponOut: false,
      persistent: true, controller: null, group: null,
      pose: new Float32Array(NJ * 3), phase: rand() * TAU, rootY: 0,
      px: x, py: 0, pz: z, rx: 0, ry: 0, rz: 0, groundY: 0,
      gT: new THREE.Vector3(look.gT, 1, (look.gT + 1) / 2), gH: new THREE.Vector3(look.gH, 1, look.gH),
      vis: new Uint8Array(PARTS.length), rnd: [rand(), rand(), rand(), rand(), rand(), rand()],
      bodyOn: false, body: null, lod: 0, hitWall: false, wnx: 0, wnz: 0,
      ai: { t: 0, dur: 0, idle: 'stand', strip: null, dir: 1, lat: rr(-0.75, 0.75), tx: x, tz: z, wantH: 0,
        react: null, flinch: 0, punch: -1, punchT: 0, punchSide: 1, fireCd: rr(0.5, 1.2), burst: 0, burstT: 0, recoil: 0,
        dodgeCd: 0, losT: 0, los: true, strafe: chance(0.5) ? 1 : -1, strafeT: 0, lookYaw: 0, nextIdle: rr(15, 45),
        move: null, aim: null, afterGetup: null, deadT: 0, pool: 0, dropT: -1, home: null, leader: null },
    };
    ped.maxHealth = ped.health;
    ped.ai.wantH = ped.heading;
    obj.userData.ped = ped;
    obj.rotation.y = ped.heading;
    const W = this.G.world;
    const c = W?.collideCircle?.(x, z, 0.36);
    ped.position.set(c ? c.x : x, 0, c ? c.z : z);
    ped.groundY = this._groundY(ped.position.x, ped.position.z);
    ped.position.y = ped.groundY;
    // visibility & colours
    const L = look, V = ped.vis;
    const vis = {
      hips: 1, skirt: L.dress ? 1 : 0, torso: 1, head: 1, face: 1,
      hairS: L.hairStyle === 'S' && !L.bandana ? 1 : 0, hairL: L.hairStyle === 'L' ? 1 : 0, hairB: L.hairStyle === 'B' ? 1 : 0, hairC: L.hairStyle === 'C' ? 1 : 0,
      cap: L.hat === 'cap' ? 1 : 0, sunhat: L.hat === 'sunhat' ? 1 : 0, copcap: L.hat === 'copcap' ? 1 : 0, glasses: L.glasses ? 1 : 0, bandana: L.bandana ? 1 : 0,
      uarm: 1, sleeve: (L.sleeve && !L.longSleeve) ? 1 : 0, farm: 1, hand: 1, thigh: 1, shin: 1, shoe: 1,
      bag: L.bag ? 1 : 0, phone: 0, gun: 0, towel: L.towel ? 1 : 0,
    };
    if (L.hat && L.hairStyle === 'C') vis.hairC = 0, vis.hairS = 1;
    if (L.hat === 'copcap' && L.hairStyle === 'L') { vis.hairL = 0; vis.hairB = 1; }
    const shirt = L.dress ? L.dressCol : L.shirt;
    const cols = {
      pants: L.dress ? L.dressCol : L.pants, dress: L.dressCol, shirt, skin: L.skin, face: L.face, hair: L.hair, hat: L.hatCol,
      glasses: L.glassCol, bandana: GANG_TEAL, uarm: L.longSleeve ? shirt : L.skin, farm: L.longSleeve ? shirt : L.skin,
      thigh: L.dress ? L.skin : L.pants, shin: (L.dress || L.shorts) ? L.skin : L.pants, shoe: L.shoe, bag: L.bagCol,
      phone: '#16181d', gun: '#1d1f24', towel: L.towelCol,
    };
    ped.cols = new Array(PARTS.length);
    for (let k = 0; k < PARTS.length; k++) {
      const part = this.parts[k];
      const col = this._color(cols[part.ck] || '#ff00ff');
      ped.cols[k] = col;
      if (part.sparse) { this._setVis(ped, k, vis[part.name] ? 1 : 0); continue; }
      V[k] = vis[part.name] ? 1 : 0;
      for (let s = 0; s < part.mult; s++) { part.mesh.setColorAt(slot * part.mult + s, col); part.mesh.setMatrixAt(slot * part.mult + s, ZERO); }
      part.mesh.instanceColor.needsUpdate = true;
      part.mesh.instanceMatrix.needsUpdate = true;
    }
    this.matMesh.setMatrixAt(slot, ZERO); this.poolMesh.setMatrixAt(slot, ZERO);
    this.poolMesh.setColorAt(slot, this._color('#4a0b0e'));
    this.poolMesh.instanceColor.needsUpdate = true;
    this.list.push(ped);
    this.stats.spawned++;
    this._place(ped);
    return ped;
  }
  // show / hide one part of a ped; accessory parts are added to / swap-removed from their compact list
  _setVis(ped, k, on) {
    const V = ped.vis;
    if (V[k] === on) return;
    V[k] = on;
    const part = this.parts[k], slot = ped.slot, mult = part.mult, mesh = part.mesh;
    if (slot < 0) return;
    if (!part.sparse) { if (!on) for (let s = 0; s < mult; s++) mesh.setMatrixAt(slot * mult + s, ZERO); return; }
    const map = part.map, list = part.slots;
    if (on) {
      if (map[slot] >= 0) return;
      const idx = list.length;
      list.push(slot); map[slot] = idx;
      const col = ped.cols?.[k] || WHITE;
      for (let s = 0; s < mult; s++) { mesh.setColorAt(idx * mult + s, col); mesh.setMatrixAt(idx * mult + s, ZERO); }
      mesh.instanceColor.needsUpdate = true;
      ped.dirty = true;
    } else {
      const idx = map[slot];
      if (idx < 0) return;
      const last = list.length - 1;
      if (idx !== last) {
        const ls = list[last];
        const M = mesh.instanceMatrix.array, C = mesh.instanceColor.array;
        M.copyWithin(idx * mult * 16, last * mult * 16, (last + 1) * mult * 16);
        C.copyWithin(idx * mult * 3, last * mult * 3, (last + 1) * mult * 3);
        list[idx] = ls; map[ls] = idx;
        mesh.instanceColor.needsUpdate = true;
      }
      list.pop(); map[slot] = -1;
    }
  }
  _releaseSlot(ped) {
    const slot = ped.slot;
    if (slot < 0 || !this._slotUsed[slot]) return;
    for (let k = 0; k < this.parts.length; k++) {
      const part = this.parts[k];
      if (part.sparse) { this._setVis(ped, k, 0); continue; }
      for (let s = 0; s < part.mult; s++) part.mesh.setMatrixAt(slot * part.mult + s, ZERO);
    }
    this.matMesh.setMatrixAt(slot, ZERO); this.poolMesh.setMatrixAt(slot, ZERO);
    this._slotUsed[slot] = 0;
    this._free.push(slot);
    this._free.sort((a, b) => b - a); // keep low slots first (compact instance count)
    while (this._hi > 0 && !this._slotUsed[this._hi - 1]) this._hi--;
    ped.slot = -1;
  }
  _groundY(x, z) {
    const W = this.G.world;
    if (!W) return 0;
    let v = 0;
    try { v = W.surfaceAt ? W.surfaceAt(x, z) : W._rast ? W._rast(x, z) : (W.isSidewalk?.(x, z) ? 2 : 0); } catch (e) { v = 0; }
    if (v === 2) return CURB_H;
    if (v === 7) return 0.06;
    if (v === 4 || W.isWater?.(x, z)) return W.groundHeight?.(x, z) ?? -0.6;
    return 0;
  }
  _anchor() {
    const P = this.G.player;
    if (P?.vehicle?.position) return P.vehicle.position;
    if (P?.position) return P.position;
    return this.G.camera.position;
  }
  _isPlayer(src) {
    const G = this.G;
    if (!src) return false;
    if (src === 'player' || src === G.player) return true;
    if (typeof src === 'object') {
      if (src.driver === 'player' || (G.player?.vehicle && src === G.player.vehicle)) return true;
      if (src.shooter === 'player' || src.source === 'player' || src.player === true) return true;
    }
    return false;
  }

  // ================================================================== population
  _population() {
    const G = this.G, W = G.world;
    if (!W || !W.randomSidewalkPoint) return;
    const A = this._anchor();
    const cam = G.camera;
    cam.getWorldDirection(_v1);
    const low = G.settings?.quality === 'low';
    const night = this._isNightHour();
    let target = low ? 30 : 54;
    if (night) target = Math.round(target * 0.62);
    let dname = '';
    try { dname = W.districtName?.(A.x, A.z) || ''; } catch (e) { dname = ''; }
    if (dname === 'Zona Industrial') target = Math.round(target * 0.6);
    if (dname === 'Centro Financiero') target = Math.round(target * 1.15);
    // despawn
    let ambient = 0, close = 0;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const p = this.list[i];
      const d = Math.hypot(p.position.x - A.x, p.position.z - A.z);
      if (!p.persistent && d > 165) { this.remove(p); continue; }
      if (!p.persistent && p.kind !== 'gang' && !p.lounge && p.alive) { ambient++; if (d < 55) close++; }
    }
    const wantClose = Math.round(target * 0.3);
    // groups cleanup
    for (let i = this.groups.length - 1; i >= 0; i--) if (!this.groups[i].members.length) this.groups.splice(i, 1);
    const initial = !this._initialFill;
    const tries = initial ? 200 : 8;
    let spawned = 0;
    for (let k = 0; k < tries && ambient < target && this._free.length > 6; k++) {
      const needClose = close < wantClose;
      const pt = W.randomSidewalkPoint({ x: A.x, z: A.z }, initial ? (k % 2 ? 60 : 110) : needClose ? 60 : 130);
      if (!pt) continue;
      const dx = pt.x - A.x, dz = pt.z - A.z, d = Math.hypot(dx, dz);
      if (d > 145) continue;
      if (initial) { if (d < 8) continue; }
      else {
        const inView = (dx * _v1.x + dz * _v1.z) / (d || 1) > 0.35;
        if (inView ? d < 80 : d < (needClose ? 22 : 40)) continue;
      }
      if (d < 55) close++;
      const n = this._spawnAmbient(pt);
      ambient += n; spawned += n;
      if (!initial && spawned >= 2) break;
    }
    if (initial) this._initialFill = true;
    this._spawnGangs(A, initial);
    this._spawnBeach(A, initial);
  }
  _spawnAmbient(pt) {
    const arch = this._archFor(pt.x, pt.z);
    const ped = this.spawnPed(pt.x, pt.z, { arch, ambient: true, heading: pt.heading });
    if (!ped) return 0;
    ped.persistent = false;
    let n = 1;
    const r = rand();
    if (r < 0.16 && arch !== 'jogger') {
      // couple walking together
      const L2 = makeLook(arch === 'business' ? 'business' : arch === 'elder' ? 'elder' : pick([arch, 'casual']));
      if (ped.look.female === L2.female && chance(0.6)) { L2.female = !L2.female; }
      const s = ped.ai.strip;
      const off = 0.75;
      const px = ped.position.x + (s ? s.px : 0) * off, pz = ped.position.z + (s ? s.pz : 0) * off;
      const p2 = this.spawnPed(px, pz, { look: L2, ambient: true, heading: ped.heading });
      if (p2) { p2.persistent = false; p2.ai.leader = ped; p2.state = 'follow'; p2.look.walk = ped.look.walk; n++; }
    } else if (r < 0.3 && arch !== 'jogger') {
      // two people chatting
      const h = pt.heading + Math.PI / 2;
      const ox = Math.sin(h) * 0.55, oz = Math.cos(h) * 0.55;
      ped.position.x += ox; ped.position.z += oz;
      const p2 = this.spawnPed(pt.x - ox, pt.z - oz, { arch: chance(0.6) ? arch : 'casual', ambient: true });
      const dur = rr(12, 40);
      this.faceTo(ped, pt.x - ox, pt.z - oz); this._setIdle(ped, 'chat', dur);
      if (p2) { p2.persistent = false; this.faceTo(p2, ped.position.x, ped.position.z); this._setIdle(p2, 'chat', dur + rr(-4, 4)); n++; }
    } else if (r < 0.42 && arch !== 'jogger') {
      this._setIdle(ped, pick(['phone', 'look', 'phone', 'stand']), rr(5, 18));
    } else if (r < 0.52 && arch !== 'jogger') {
      this._trySit(ped);
    }
    return n;
  }
  // optional: world.benches = [{x, z, heading, y?}] (heading = direction a seated person faces)
  _trySit(ped) {
    const B = this.G.world?.benches;
    if (!Array.isArray(B) || !B.length) return false;
    let best = null, bd = 60;
    for (const b of B) {
      if (!b || b._npc && !b._npc.removed && b._npc.alive && b._npc.state === 'idle' && b._npc.ai.idle === 'sit') continue;
      const d = Math.hypot(b.x - ped.position.x, b.z - ped.position.z);
      if (d < bd) { bd = d; best = b; }
    }
    if (!best) return false;
    best._npc = ped;
    ped.position.x = best.x; ped.position.z = best.z; ped.heading = best.heading || 0;
    ped.ai.seatY = best.y ?? null;
    this._setIdle(ped, 'sit', rr(20, 70));
    return true;
  }
  _spawnGangs(A, initial) {
    const G = this.G, W = G.world;
    const port = W.places?.port;
    const nearPort = A.z < -300 || (port && Math.hypot(A.x - port.x, A.z - port.z) < 260);
    if (!nearPort) return;
    const maxGroups = 3;
    let near = 0;
    for (const g of this.groups) if (Math.hypot(g.x - A.x, g.z - A.z) < 170) near++;
    if (near >= maxGroups || this._free.length < 12) return;
    if (!initial && chance(0.7)) return;
    for (let k = 0; k < 6; k++) {
      const pt = W.randomSidewalkPoint({ x: A.x, z: A.z }, 140);
      if (!pt) continue;
      if (pt.z > -330) continue;
      const d = Math.hypot(pt.x - A.x, pt.z - A.z);
      if (d < (initial ? 25 : 55) || d > 140) continue;
      if (this.groups.some((g) => Math.hypot(g.x - pt.x, g.z - pt.z) < 50)) continue;
      this._spawnGangGroup(pt.x, pt.z, 3 + ((rand() * 3) | 0));
      break;
    }
  }
  _spawnGangGroup(x, z, n) {
    const grp = { x, z, members: [], hostile: this.gangHostile };
    for (let i = 0; i < n; i++) {
      const a = i / n * TAU + rr(-0.3, 0.3), r = rr(1.2, 1.7);
      const ped = this.spawnPed(x + Math.cos(a) * r, z + Math.sin(a) * r, { kind: 'gang', ambient: true, weapon: chance(0.65) ? 'pistol' : null });
      if (!ped) continue;
      ped.persistent = false; ped.group = grp;
      ped.ai.home = { x: ped.position.x, z: ped.position.z };
      this.faceTo(ped, x, z);
      this._setIdle(ped, 'hang', Infinity);
      grp.members.push(ped);
      if (grp.hostile) this._makeHostile(ped);
    }
    this.groups.push(grp);
    return grp;
  }
  _spawnBeach(A, initial) {
    const W = this.G.world;
    if (A.x < 260 || A.z < -380) return;
    let n = 0;
    for (const p of this.list) if (p.lounge) n++;
    if (n >= 10 || this._free.length < 10) return;
    for (let k = 0; k < (initial ? 30 : 2); k++) {
      const x = rr(410, 462), z = A.z + rr(-130, 130);
      const d = Math.hypot(x - A.x, z - A.z);
      if (d > 140 || d < (initial ? 12 : 50)) continue;
      const v = W.surfaceAt ? W.surfaceAt(x, z) : W._rast ? W._rast(x, z) : (W.isBeach?.(x, z) ? 3 : 0);
      if (v !== 3 || W.isWater?.(x, z)) continue;
      const c = W.collideCircle?.(x, z, 1.2); if (c && c.hit) continue;
      if (this.list.some((p) => p.lounge && Math.hypot(p.position.x - x, p.position.z - z) < 3)) continue;
      const lying = chance(0.72);
      const ped = this.spawnPed(x, z, { arch: 'swimmer', ambient: true, heading: rr(-Math.PI, Math.PI) });
      if (!ped) break;
      ped.persistent = false; ped.lounge = true;
      if (lying) { this._setIdle(ped, 'lounge', Infinity); ped.heading = rr(0.9, 2.2) * (chance(0.5) ? 1 : -1); this.matMesh.setColorAt(ped.slot, this._color(pick(TOWELS))); this.matMesh.instanceColor.needsUpdate = true; }
      else this._setIdle(ped, pick(['look', 'chat', 'stand', 'phone']), Infinity);
      if (++n >= 10) break;
    }
  }

  // ================================================================== state changes
  _place(ped) { ped.px = ped.position.x; ped.pz = ped.position.z; ped.py = ped.groundY + HIP_H * ped.scale; ped.ry = ped.heading; }
  _setIdle(ped, idle, dur) {
    ped.state = 'idle'; ped.ai.idle = idle; ped.ai.t = 0; ped.ai.dur = dur; ped.ai.move = null;
  }
  _resumeWalk(ped) {
    const ns = this._nearestStrip(ped.position.x, ped.position.z, 60);
    if (!ns) { this._setIdle(ped, 'stand', rr(4, 10)); return; }
    const s = ns.s;
    ped.ai.strip = s;
    ped.ai.dir = Math.cos(ped.heading - Math.atan2(s.ux, s.uz)) >= 0 ? 1 : -1;
    if (ns.d > 1.6) {
      ped.state = 'return';
      ped.ai.tx = s.ax + s.ux * ns.t + s.px * ped.ai.lat; ped.ai.tz = s.az + s.uz * ns.t + s.pz * ped.ai.lat;
    } else ped.state = 'walk';
    ped.ai.t = 0;
  }
  _flee(ped, tx, tz, dur, scream) {
    if (!ped.alive || ped.controller) return;
    if (ped.kind === 'gang' && ped.hostile) return;
    if (ped.lounge && ped.state === 'idle' && ped.ai.idle === 'lounge') { ped.lounge = false; this.matMesh.setMatrixAt(ped.slot, ZERO); this._getupFromLounge(ped); ped.ai.afterGetup = 'flee'; ped.ai.tx = tx; ped.ai.tz = tz; return; }
    if (ped.bodyOn || ped.state === 'getup' || ped.state === 'dying') { ped.ai.afterGetup = 'flee'; ped.ai.tx = tx; ped.ai.tz = tz; return; }
    const was = ped.state === 'flee';
    ped.state = 'flee'; ped.ai.t = 0; ped.ai.dur = Math.max(dur, was ? ped.ai.dur - ped.ai.t : 0);
    ped.ai.tx = tx; ped.ai.tz = tz;
    if (!was) { ped.ai.bias = rr(-0.6, 0.6); ped.ai.panic = chance(0.3); ped.ai.fleeSpeed = ped.look.arch === 'elder' ? rr(2.6, 3.4) : rr(5.0, 6.4); }
    if (scream && !was) this._scream(ped, 1);
    if (ped.ai.leader === null) for (const o of this.list) if (o.ai.leader === ped && o.alive) this._flee(o, tx, tz, dur, false);
  }
  _cower(ped, dur, handsUp) {
    if (!ped.alive || ped.controller || ped.bodyOn) return;
    ped.state = 'cower'; ped.ai.t = 0; ped.ai.dur = dur; ped.ai.handsUp = !!handsUp;
  }
  _startFight(ped) {
    const P = this.G.player;
    if (!P || ped.controller) return;
    ped.state = 'fight'; ped.ai.t = 0; ped.ai.dur = rr(12, 20); ped.ai.punchT = rr(0.4, 0.9); ped.ai.punch = -1;
    ped.ai.ang = Math.atan2(ped.position.x - P.position.x, ped.position.z - P.position.z);
    if (ped.kind === 'ped') this._scream(ped, 0.5, true);
  }
  _makeHostile(ped) {
    if (!ped.alive) return;
    ped.hostile = true;
    if (ped.controller) return;
    if (ped.lounge) { ped.lounge = false; this.matMesh.setMatrixAt(ped.slot, ZERO); }
    if (ped.bodyOn || ped.state === 'getup') { ped.ai.afterGetup = 'hostile'; return; }
    if (ped.weapon) { ped.state = 'attack'; ped.ai.t = 0; ped.ai.fireCd = rr(0.4, 1.1); }
    else this._startFight(ped);
  }
  _makeGroupHostile(ped) {
    const grp = ped.group;
    if (grp) { grp.hostile = true; for (const m of grp.members) this._makeHostile(m); }
    else this._makeHostile(ped);
    // nearby gang members join in
    for (const o of this.list) {
      if (o.kind !== 'gang' || !o.alive || o.hostile) continue;
      if (Math.hypot(o.position.x - ped.position.x, o.position.z - ped.position.z) < 45) { if (o.group) { o.group.hostile = true; for (const m of o.group.members) this._makeHostile(m); } else this._makeHostile(o); }
    }
  }
  _calm(ped) {
    if (!ped.alive) return;
    ped.hostile = false; ped.weaponOut = false;
    if (ped.controller || ped.bodyOn) return;
    if (ped.kind === 'gang' && ped.ai.home) { ped.state = 'return'; ped.ai.tx = ped.ai.home.x; ped.ai.tz = ped.ai.home.z; ped.ai.homeReturn = true; ped.ai.t = 0; return; }
    this._resumeWalk(ped);
  }
  _calmAll(onlyHostile) {
    for (const p of this.list) {
      if (!p.alive) continue;
      if (p.hostile || p.state === 'fight' || p.state === 'attack') { if (p.kind === 'gang' && this.gangHostile) continue; this._calm(p); }
    }
    for (const g of this.groups) if (!this.gangHostile) g.hostile = false;
  }
  _panicAround(x, z, R, tx, tz) {
    for (const o of this.list) {
      if (!o.alive || o.kind !== 'ped' || o.controller || o.hostile) continue;
      const d = Math.hypot(o.position.x - x, o.position.z - z);
      if (d < R && d > 0.5 && o.state !== 'flee') o.ai.react = { t: rr(0.15, 0.6), x: tx, z: tz, d, kind: 'panic' };
    }
  }
  _launch(ped, vx, vy, vz, pv, yv, rv) {
    if (ped.lounge) { ped.lounge = false; this.matMesh.setMatrixAt(ped.slot, ZERO); }
    let b = ped.body;
    if (!b) b = ped.body = {};
    if (!ped.bodyOn) {
      b.x = ped.position.x; b.z = ped.position.z; b.y = ped.py || (ped.groundY + HIP_H * ped.scale);
      b.pitch = ped.rx || 0; b.roll = ped.rz || 0; b.yaw = ped.heading;
    }
    b.vx = vx; b.vy = vy; b.vz = vz; b.pv = pv; b.yv = yv; b.rv = rv; b.rest = 0; b.air = true; b.bounces = 0;
    b.getupDelay = rr(1.2, 2.6);
    ped.bodyOn = true;
    if (ped.alive) ped.state = 'knocked';
    ped.weaponOut = false;
    ped.ai.punch = -1;
  }
  _kill(ped, source, dir, amount, launched) {
    const G = this.G;
    if (!ped.alive) return;
    ped.alive = false; ped.health = 0; ped.hostile = false; ped.weaponOut = false;
    ped.ai.deadT = 0; ped.ai.pool = 0;
    const fromPlayer = this._isPlayer(source);
    this.stats.killed++;
    if (ped.lounge) { ped.lounge = false; this.matMesh.setMatrixAt(ped.slot, ZERO); }
    if (ped.bodyOn) ped.state = 'dead';
    else if (launched || amount > 70) {
      const dx = dir ? dir.x : 0, dz = dir ? dir.z : 0;
      this._launch(ped, dx * 3.2, 1.6, dz * 3.2, -rr(5, 7), rr(-2, 2), rr(-1.5, 1.5));
      ped.state = 'dead';
    } else {
      const fx = Math.sin(ped.heading), fz = Math.cos(ped.heading);
      const dot = dir ? dir.x * fx + dir.z * fz : -1;
      ped.state = 'dying'; ped.ai.t = 0; ped.ai.fallDir = dot < 0 ? -1 : 1;
      ped.ai.sx = ped.position.x; ped.ai.sz = ped.position.z;
    }
    if (fromPlayer) {
      G.events.emit('crime', { type: 'murder', position: ped.position.clone(), severity: ped.kind === 'cop' ? 2 : 1, victim: ped, victimKind: ped.kind, ped });
    }
    G.events.emit('npc:killed', { ped, source, fromPlayer, kind: ped.kind });
    // loot
    const p = ped.kind === 'gang' ? 0.8 : ped.kind === 'cop' ? 0.35 : 0.5;
    if (chance(p)) { ped.ai.dropT = 0.7; ped.ai.dropCash = ped.kind === 'gang' ? (30 + ((rand() * 90) | 0)) : (10 + ((rand() * 71) | 0)); }
    if (ped.weapon && chance(ped.kind === 'cop' ? 0.6 : 0.45)) { ped.ai.dropT = 0.7; ped.ai.dropGun = ped.weapon; }
    // witnesses
    if (ped.group) this._makeGroupHostile(ped);
    for (const o of this.list) if (o.ai.leader === ped) o.ai.leader = null;
    this._panicAround(ped.position.x, ped.position.z, 28, G.player?.position.x ?? ped.position.x, G.player?.position.z ?? ped.position.z);
  }
  _getupFromLounge(ped) {
    // sunbather sits up
    ped.state = 'getup'; ped.ai.t = 0; ped.ai.gp = ped.rx || -Math.PI / 2; ped.ai.gy0 = ped.py;
    ped.bodyOn = false;
  }

  // ================================================================== events
  _onShot(e) {
    if (!e || !e.position || !this.ready) return;
    const pos = e.position;
    const R = e.explosion ? 75 : e.shooter === 'player' ? 50 : 40;
    const pl = this.G.player;
    for (const p of this.list) {
      if (!p.alive || p.controller) continue;
      const dx = p.position.x - pos.x, dz = p.position.z - pos.z;
      if (Math.abs(dx) > R || Math.abs(dz) > R) continue;
      const d = Math.hypot(dx, dz);
      if (d > R) continue;
      if (p.kind === 'gang') {
        if (!p.hostile && (e.shooter === 'player' || e.explosion) && d < 28 && pl) this._makeGroupHostile(p);
        continue;
      }
      if (p.kind === 'cop') { if (!p.controller && e.shooter === 'player' && d < 40 && (this.G.police?.wanted || 0) >= 1) this._makeHostile(p); continue; }
      if (p.hostile || p.state === 'fight' && d > 8) continue;
      if (p.state === 'flee') { p.ai.tx = pos.x; p.ai.tz = pos.z; p.ai.dur = Math.max(p.ai.dur, p.ai.t + rr(6, 10)); continue; }
      if (!p.ai.react) p.ai.react = { t: rr(0.05, 0.4) + d * 0.004, x: pos.x, z: pos.z, d, kind: e.explosion ? 'boom' : 'shot' };
    }
  }
  _onExplosion(e) {
    if (!e || !e.position) return;
    const pos = e.position, R = (e.radius || 6) * 1.8;
    for (const p of this.list) {
      if (!p.alive || p.bodyOn) continue;
      const dx = p.position.x - pos.x, dz = p.position.z - pos.z, d = Math.hypot(dx, dz);
      if (d > R || d < (e.radius || 6) * 0.95) continue; // inner radius handled by combat damage
      const k = 1 - d / R;
      this._launch(p, dx / (d || 1) * (2 + k * 5), 1.5 + k * 3, dz / (d || 1) * (2 + k * 5), (chance(0.5) ? 1 : -1) * rr(3, 6), rr(-2, 2), rr(-2, 2));
      p.ai.afterGetup = p.hostile ? 'hostile' : 'flee'; p.ai.tx = pos.x; p.ai.tz = pos.z;
    }
  }

  // ================================================================== update
  update(dt) {
    if (!this.ready || !(dt > 0)) return;
    const G = this.G;
    this._frame++;
    this._popT -= dt;
    if (this._popT <= 0) { this._popT = this._initialFill ? 0.25 : 0; try { this._population(); } catch (e) { this._err('population', e); } }
    this._scanT -= dt;
    if (this._scanT <= 0) { this._scanT = 0.12; try { this._threatScan(); } catch (e) { this._err('scan', e); } }
    const list = this.list;
    for (let i = 0; i < list.length; i++) {
      const p = list[i];
      try { this._updatePed(p, dt); } catch (e) { this._err('ped', e); }
    }
    this._separate(dt);
    // gentle night lift so crowds don't turn into pure silhouettes
    const nf = clamp(G.world?.nightFactor ?? (this._isNightHour() ? 1 : 0), 0, 1);
    if (Math.abs(nf - (this._nf ?? -1)) > 0.01) {
      this._nf = nf;
      this._lift.value = nf * 0.07;
    }
    // render
    const cam = G.camera.position;
    for (let i = 0; i < list.length; i++) {
      const p = list[i];
      if (p.removed) continue;
      const dc = Math.hypot(p.px - cam.x, p.pz - cam.z);
      const every = dc < 40 ? 1 : dc < 80 ? 2 : 3;
      p.lod += dt;
      if ((this._frame + p.slot) % every !== 0 && !p.dirty) continue;
      const adt = Math.min(p.lod, 0.15); p.lod = 0; p.dirty = false;
      try { this._pose(p, adt); this._writeMatrices(p); } catch (e) { this._err('pose', e); }
    }
    // upload only the live part of each instance buffer
    for (const part of this.parts) {
      const n = (part.sparse ? part.slots.length : this._hi) * part.mult;
      part.mesh.count = n;
      if (n > 0) { const IM = part.mesh.instanceMatrix; IM.clearUpdateRanges?.(); IM.addUpdateRange?.(0, n * 16); IM.needsUpdate = true; }
    }
    for (const m of [this.matMesh, this.poolMesh]) {
      m.count = this._hi;
      if (this._hi > 0) { const IM = m.instanceMatrix; IM.clearUpdateRanges?.(); IM.addUpdateRange?.(0, this._hi * 16); IM.needsUpdate = true; }
    }
    // remove finished corpses
    for (let i = list.length - 1; i >= 0; i--) if (list[i].fadeDone) this.remove(list[i]);
  }
  _err(k, e) {
    const key = k + ':' + (e && e.message);
    const n = (this._errs.get(key) || 0) + 1; this._errs.set(key, n);
    if (n === 1) console.error('[npcs ' + k + ']', e);
  }

  _updatePed(p, dt) {
    const ai = p.ai;
    ai.t += dt;
    if (ai.flinch > 0) ai.flinch -= dt;
    if (ai.dodgeCd > 0) ai.dodgeCd -= dt;
    if (ai.recoil > 0) ai.recoil = Math.max(0, ai.recoil - dt * 6);
    if (ai.dropT > 0) { ai.dropT -= dt; if (ai.dropT <= 0) this._drop(p); }
    // delayed reaction to gunfire etc.
    if (ai.react && p.alive) {
      ai.react.t -= dt;
      if (ai.react.t <= 0) {
        const r = ai.react; ai.react = null;
        if (!p.bodyOn && !p.hostile && !p.controller && p.state !== 'flee' && p.state !== 'dying') {
          if (p.lounge && r.kind !== 'boom' && chance(0.4)) { /* keep sunbathing, just look */ }
          else if (r.d < 11 && r.kind !== 'panic' && chance(0.35)) { this._cower(p, rr(2.5, 5), false); this._scream(p, 1); }
          else this._flee(p, r.x, r.z, rr(8, 15), r.kind !== 'panic' || chance(0.3));
        }
      }
    }
    if (p.bodyOn) { this._bodyStep(p, dt); return; }
    if (!p.alive) { if (p.state === 'dying') this._dying(p, dt); return; }
    if (p.controller) {
      // a controlled ped (police officer, mission NPC) knocked down by a car or a blast still has to
      // get back up through the npcs state machine: the controller is paused until it has finished
      // (without this the officer stayed in 'getup' forever and its controller kept bailing out)
      if (p.state === 'getup') {
        this._sGetupControlled(p, dt);
        return;
      }
      if (p.state === 'knocked') p.state = 'idle';
      let ok = true;
      try { p.controller(p, dt); } catch (e) { ok = false; this._err('controller', e); }
      if (ok && !p.bodyOn && p.alive) { this._controlled(p, dt); this._integrate(p, dt); }
      this._place2(p);
      return;
    }
    switch (p.state) {
      case 'walk': this._sWalk(p, dt); break;
      case 'follow': this._sFollow(p, dt); break;
      case 'return': this._sReturn(p, dt); break;
      case 'wait': this._sWait(p, dt); break;
      case 'cross': this._sCross(p, dt); break;
      case 'idle': this._sIdle(p, dt); break;
      case 'flee': this._sFlee(p, dt); break;
      case 'cower': this._sCower(p, dt); break;
      case 'dodge': this._sDodge(p, dt); break;
      case 'fight': this._sFight(p, dt); break;
      case 'attack': this._sAttack(p, dt); break;
      case 'warn': this._sWarn(p, dt); break;
      case 'getup': this._sGetup(p, dt); return;
      case 'knocked': break;
      default: this._resumeWalk(p);
    }
    this._integrate(p, dt);
    this._place2(p);
  }
  _place2(p) {
    p.px = p.position.x; p.pz = p.position.z;
    if (p.state === 'idle' && p.ai.idle === 'lounge') {
      p.py = p.groundY + LIE_H; p.rx = -Math.PI / 2; p.rz = 0; p.ry = p.heading;
    } else if (p.state === 'idle' && p.ai.idle === 'sit') {
      p.py = (p.ai.seatY ?? p.groundY) + 0.5; p.rx = 0; p.rz = 0; p.ry = p.heading;
    } else {
      p.py = p.groundY + (HIP_H + p.rootY) * p.scale;
      p.rx = p.leanX || 0; p.rz = p.leanZ || 0; p.ry = p.heading;
    }
    p.position.y = p.groundY;
    p.velocity.set(p.vx, 0, p.vz);
    p.object.rotation.y = p.heading;
  }

  // ---- steering primitives
  _steer(p, tx, tz, speed, dt, turn = 7) {
    const dx = tx - p.position.x, dz = tz - p.position.z, d = Math.hypot(dx, dz);
    if (d > 0.05) {
      let want = Math.atan2(dx, dz);
      if (p.hitWall && p.ai.wallT > 0) {
        // slide along the wall
        const tx1 = -p.wnz, tz1 = p.wnx;
        const s = tx1 * dx + tz1 * dz >= 0 ? 1 : -1;
        want = Math.atan2(tx1 * s + p.wnx * 0.3, tz1 * s + p.wnz * 0.3);
      }
      p.ai.wantH = want;
      p.heading = dampAngle(p.heading, want, turn, dt);
      const align = Math.max(0, Math.cos(wrapAngle(want - p.heading)));
      const sp = speed * (0.35 + 0.65 * align) * (d < 0.6 ? d / 0.6 : 1);
      p.vx = damp(p.vx, Math.sin(p.heading) * sp, 8, dt);
      p.vz = damp(p.vz, Math.cos(p.heading) * sp, 8, dt);
    } else this._brake(p, dt);
    return d;
  }
  _brake(p, dt, k = 10) { p.vx = damp(p.vx, 0, k, dt); p.vz = damp(p.vz, 0, k, dt); }
  _moveDir(p, dx, dz, speed, dt) { // move along (dx,dz) without changing facing
    const l = Math.hypot(dx, dz) || 1;
    p.vx = damp(p.vx, dx / l * speed, 8, dt); p.vz = damp(p.vz, dz / l * speed, 8, dt);
  }
  _integrate(p, dt) {
    const W = this.G.world;
    let nx = p.position.x + p.vx * dt, nz = p.position.z + p.vz * dt;
    p.speed = Math.hypot(p.vx, p.vz);
    if (p.ai.wallT > 0) p.ai.wallT -= dt;
    if (p.speed > 0.02 && W) {
      if (W.isWater?.(nx, nz)) {
        p.hitWall = true; p.wnx = -p.vx / (p.speed || 1); p.wnz = -p.vz / (p.speed || 1); p.ai.wallT = 0.8;
        nx = p.position.x; nz = p.position.z;
      } else {
        const c = W.collideCircle?.(nx, nz, 0.32);
        if (c) {
          if (c.hit) { p.hitWall = true; p.wnx = c.nx; p.wnz = c.nz; p.ai.wallT = 0.6; } else if (p.ai.wallT <= 0) p.hitWall = false;
          nx = c.x; nz = c.z;
        }
      }
    }
    p.position.x = clamp(nx, -598, 598); p.position.z = clamp(nz, -598, 598);
    const gy = this._groundY(p.position.x, p.position.z);
    p.groundY = Math.abs(gy - p.groundY) > 0.5 ? gy : damp(p.groundY, gy, 16, dt);
    // walk phase
    if (p.speed > 0.05) {
      const run = p.speed > 2.6;
      const stride = run ? 1.0 + p.speed * 0.27 : 0.9 + p.speed * 0.38;
      p.phase += dt * p.speed / stride * TAU;
    }
  }

  // ---- states
  _sWalk(p, dt) {
    const ai = p.ai, s = ai.strip;
    if (!s) { this._resumeWalk(p); return; }
    const endK = ai.dir > 0 ? 1 : 0;
    const ex = endK ? s.bx : s.ax, ez = endK ? s.bz : s.az;
    const tx = ex + s.px * ai.lat, tz = ez + s.pz * ai.lat;
    const sp = p.look.walk;
    const d = this._steer(p, tx, tz, sp, dt, p.look.jog ? 6 : 7);
    // stray too far from the line (pushed) -> drift back
    if (d < 0.8) { this._atEnd(p, s, endK); return; }
    ai.nextIdle -= dt;
    if (ai.nextIdle <= 0 && !p.look.jog) {
      ai.nextIdle = rr(25, 60);
      if (chance(0.5)) {
        // stop for a moment: phone / look at a shop window
        const kind = pick(['phone', 'look', 'look', 'stand']);
        if (kind === 'look' && s.curb) p.ai.wantH = Math.atan2(-s.px * s.curb, -s.pz * s.curb);
        this._setIdle(p, kind, rr(3, 9)); p.ai.resume = true;
      }
    }
  }
  _atEnd(p, s, endK) {
    const ai = p.ai;
    const turns = s.turn[endK], cross = s.cross[endK];
    const r = rand();
    if (cross.length && r < (p.look.jog ? 0.4 : 0.3)) {
      const c = pick(cross);
      const e = this._E[c.e];
      const ex = endK ? s.bx : s.ax, ez = endK ? s.bz : s.az;
      const dx = e.x - ex, dz = e.z - ez, l = Math.hypot(dx, dz) || 1;
      ai.cross = { e, c, wx: ex + dx / l * 1.3, wz: ez + dz / l * 1.3 };
      p.state = 'wait'; ai.t = 0;
      return;
    }
    if (turns.length && r < 0.86) {
      const e = this._E[pick(turns)];
      ai.strip = e.s; ai.dir = e.k === 0 ? 1 : -1;
      return;
    }
    if (r < 0.93 && !p.look.jog) { this._setIdle(p, pick(['look', 'phone', 'stand']), rr(2, 6)); p.ai.resume = true; ai.dir = -ai.dir; return; }
    ai.dir = -ai.dir;
  }
  _sFollow(p, dt) {
    const L = p.ai.leader;
    if (!L || !L.alive || L.removed || L.state === 'flee') { p.ai.leader = null; if (L && L.state === 'flee') this._flee(p, L.ai.tx, L.ai.tz, rr(8, 12), false); else this._resumeWalk(p); return; }
    const h = L.heading, rx = -Math.cos(h), rz = Math.sin(h);
    const tx = L.position.x + rx * 0.72 + Math.sin(h) * 0.1, tz = L.position.z + rz * 0.72 + Math.cos(h) * 0.1;
    const d = Math.hypot(tx - p.position.x, tz - p.position.z);
    if (L.speed < 0.2 && d < 0.6) { this._brake(p, dt); p.heading = dampAngle(p.heading, L.state === 'idle' ? Math.atan2(L.position.x - p.position.x, L.position.z - p.position.z) : L.heading, 4, dt); p.ai.chat = L.state === 'idle'; return; }
    p.ai.chat = false;
    this._steer(p, tx, tz, clamp(L.speed + (d - 0.2) * 1.2, 0, 3.2), dt, 8);
  }
  _sReturn(p, dt) {
    const ai = p.ai;
    const d = this._steer(p, ai.tx, ai.tz, ai.homeReturn ? 1.3 : p.look.walk, dt);
    if (d < 0.6 || ai.t > 30) {
      if (ai.homeReturn) { ai.homeReturn = false; if (p.group) this.faceTo(p, p.group.x, p.group.z); this._setIdle(p, 'hang', Infinity); return; }
      p.state = ai.strip ? 'walk' : 'idle'; ai.t = 0;
      if (!ai.strip) this._resumeWalk(p);
    }
  }
  _sWait(p, dt) {
    const ai = p.ai, cr = ai.cross;
    if (!cr) { p.state = 'walk'; return; }
    const d = Math.hypot(cr.wx - p.position.x, cr.wz - p.position.z);
    if (d > 0.35 && ai.t < 6) { this._steer(p, cr.wx, cr.wz, p.look.walk * 0.8, dt); return; }
    this._brake(p, dt);
    p.heading = dampAngle(p.heading, Math.atan2(cr.e.x - p.position.x, cr.e.z - p.position.z), 5, dt);
    if (((ai.t * 4) | 0) === ((ai.t - dt) * 4 | 0)) return; // check 4x per second
    const W = this.G.world;
    let go = false;
    const n = cr.c.node;
    if (n && n.hasLight && W.trafficLightState) {
      let st = 'green'; try { st = W.trafficLightState(n, cr.c.axis); } catch (e) { st = 'green'; }
      go = st === 'red' && !this._carNear(cr.c.mx, cr.c.mz, 7);
    } else go = !this._carNear(cr.c.mx, cr.c.mz, 16);
    if (!go && ai.t > 11 && !this._carNear(cr.c.mx, cr.c.mz, 9)) go = true; // jaywalk
    if (go || p.look.jog && !this._carNear(cr.c.mx, cr.c.mz, 12)) { p.state = 'cross'; ai.t = 0; }
  }
  _carNear(x, z, R) {
    const vs = this.G.vehicles?.list;
    if (!vs) return false;
    for (const v of vs) {
      if (!v || !v.position || v.wrecked) continue;
      const dx = v.position.x - x, dz = v.position.z - z;
      if (Math.abs(dx) > R + 12 || Math.abs(dz) > R + 12) continue;
      const sp = Math.abs(v.speed || 0), d = Math.hypot(dx, dz);
      if (d < R * 0.5 + 2) return true;
      if (sp > 1.5 && d < R + sp * 1.2) {
        // approaching?
        const hx = Math.sin(v.heading || 0) * Math.sign(v.speed || 1), hz = Math.cos(v.heading || 0) * Math.sign(v.speed || 1);
        if (-(dx * hx + dz * hz) > -2) return true;
      }
    }
    return false;
  }
  _sCross(p, dt) {
    const ai = p.ai, cr = ai.cross;
    if (!cr) { p.state = 'walk'; return; }
    const e = cr.e;
    const d = this._steer(p, e.x, e.z, p.look.jog ? p.look.walk : p.look.walk * 1.35, dt, 8);
    if (d < 0.8 || ai.t > 25) {
      ai.strip = e.s; ai.dir = e.k === 0 ? 1 : -1; ai.cross = null; p.state = 'walk'; ai.t = 0;
    }
  }
  _sIdle(p, dt) {
    const ai = p.ai;
    this._brake(p, dt, 8);
    if (ai.idle === 'hang' && ai.home) {
      const d = Math.hypot(ai.home.x - p.position.x, ai.home.z - p.position.z);
      if (d > 0.5) { this._steer(p, ai.home.x, ai.home.z, 1.1, dt); return; }
      const P = this.G.player;
      if (P && P.alive && !P.vehicle && Math.hypot(P.position.x - p.position.x, P.position.z - p.position.z) < 7) {
        p.heading = dampAngle(p.heading, Math.atan2(P.position.x - p.position.x, P.position.z - p.position.z), 2.5, dt);
      } else if (p.group) p.heading = dampAngle(p.heading, Math.atan2(p.group.x - p.position.x, p.group.z - p.position.z), 2, dt);
      return;
    }
    if (ai.idle !== 'lounge' && ai.wantH !== undefined && ai.idle === 'look') p.heading = dampAngle(p.heading, ai.wantH, 3, dt);
    if (ai.t > ai.dur) {
      if (ai.idle === 'chat' && chance(0.5)) p.heading += Math.PI * rr(0.6, 1.4);
      this._resumeWalk(p);
    }
  }
  _sFlee(p, dt) {
    const ai = p.ai;
    let dx = p.position.x - ai.tx, dz = p.position.z - ai.tz;
    let l = Math.hypot(dx, dz);
    if (l < 0.01) { dx = Math.sin(p.heading); dz = Math.cos(p.heading); l = 1; }
    const b = ai.bias, cb = Math.cos(b), sb = Math.sin(b);
    const fx = (dx * cb - dz * sb) / l, fz = (dx * sb + dz * cb) / l;
    this._steer(p, p.position.x + fx * 5, p.position.z + fz * 5, ai.fleeSpeed || 5.5, dt, 9);
    if (ai.t > ai.dur || l > 70) {
      if (chance(0.5) && l > 25) this._setIdle(p, 'phone', rr(4, 10)); // calls the police
      else this._resumeWalk(p);
    }
  }
  _sCower(p, dt) {
    this._brake(p, dt, 14);
    const P = this.G.player;
    if (P) p.heading = dampAngle(p.heading, Math.atan2(P.position.x - p.position.x, P.position.z - p.position.z), 3, dt);
    if (p.ai.t > p.ai.dur) this._flee(p, P ? P.position.x : p.position.x, P ? P.position.z : p.position.z, rr(8, 14), chance(0.5));
  }
  _sDodge(p, dt) {
    const ai = p.ai;
    p.vx = ai.dvx; p.vz = ai.dvz;
    const k = clamp(ai.t / 0.5, 0, 1);
    p.rootY = Math.sin(k * Math.PI) * 0.22 - k * 0.1;
    if (ai.t > 0.5) { p.rootY = 0; this._flee(p, ai.tx, ai.tz, rr(4, 7), false); }
  }
  _sFight(p, dt) {
    const ai = p.ai, G = this.G, P = G.player;
    if (P && P.alive && G.state.phase === 'cutscene') { this._holdOff(p, dt); return; }
    if (!P || !P.alive || G.state.phase !== 'playing') { this._calm(p); return; }
    const dx = P.position.x - p.position.x, dz = P.position.z - p.position.z, d = Math.hypot(dx, dz);
    if (P.vehicle) {
      if (p.weapon) { p.state = 'attack'; return; }
      if (ai.t > 3 || d > 10) { this._calm(p); return; }
    }
    if (p.kind === 'ped' && P.isAiming && G.combat?.current && G.combat.current !== 'fist') { this._flee(p, P.position.x, P.position.z, rr(10, 15), true); return; }
    if ((!p.hostile && ai.t > ai.dur) || d > (p.hostile ? 60 : 18)) { this._calm(p); return; }
    if (p.kind === 'ped' && p.health < p.maxHealth * 0.35) { this._flee(p, P.position.x, P.position.z, rr(10, 15), true); return; }
    const want = Math.atan2(dx, dz);
    // keep a personal angle around the player so groups surround instead of stacking
    ai.ang = dampAngle(ai.ang ?? (want + Math.PI), want + Math.PI, 0.6, dt);
    const ox = P.position.x + Math.sin(ai.ang) * 1.0, oz = P.position.z + Math.cos(ai.ang) * 1.0;
    const od = Math.hypot(ox - p.position.x, oz - p.position.z);
    if (d > 1.6 || od > 0.45) { this._steer(p, ox, oz, d > 4 ? (p.kind === 'gang' ? 5.2 : 3.8) : 1.8, dt, 10); if (d < 3) p.heading = dampAngle(p.heading, want, 12, dt); }
    else { this._brake(p, dt, 14); p.heading = dampAngle(p.heading, want, 10, dt); }
    ai.punchT -= dt;
    if (ai.punch < 0 && ai.punchT <= 0 && d < 1.5 && !P.vehicle) { ai.punch = 0; ai.punchSide = -ai.punchSide; ai.punchT = rr(0.75, 1.4); ai.hitDone = false; }
    if (ai.punch >= 0) {
      ai.punch += dt * 3.2;
      if (!ai.hitDone && ai.punch > 0.45) {
        ai.hitDone = true;
        const dd = Math.hypot(P.position.x - p.position.x, P.position.z - p.position.z);
        const facing = Math.cos(wrapAngle(Math.atan2(P.position.x - p.position.x, P.position.z - p.position.z) - p.heading)) > 0.5;
        if (dd < 1.6 && facing && !P.vehicle) {
          const dmg = p.kind === 'gang' ? rr(4, 7) : rr(2, 5);
          try { P.damage?.(dmg, { type: 'melee', source: p, ped: p, position: p.position.clone() }); } catch (e) { this._err('pdamage', e); }
          P.playAnim?.('hit');
          G.audio?.play?.('punch', { position: P.position, pitch: rr(0.85, 1.1) });
          G.cameraRig?.shake?.(0.16, 0.14);
        } else G.audio?.play?.('step', { position: p.position, volume: 0.3, pitch: 1.6 });
      }
      if (ai.punch >= 1) ai.punch = -1;
    }
  }
  // cutscene in progress: the player has no control, so hostiles keep their distance and hold fire
  _holdOff(p, dt) {
    const P = this.G.player, ai = p.ai;
    const tp = P.vehicle?.position || P.position;
    const dx = tp.x - p.position.x, dz = tp.z - p.position.z, d = Math.hypot(dx, dz) || 1;
    if (d < 6) this._moveDir(p, -dx, -dz, 1.6, dt); else this._brake(p, dt);
    p.heading = dampAngle(p.heading, Math.atan2(dx, dz), 6, dt);
    ai.burst = 0; ai.punch = -1;
    ai.fireCd = Math.max(ai.fireCd || 0, rr(1.2, 2.2));   // a beat before anyone shoots once play resumes
    ai.punchT = Math.max(ai.punchT || 0, 0.8);
  }
  _sAttack(p, dt) {
    const ai = p.ai, G = this.G, P = G.player;
    if (P && P.alive && G.state.phase === 'cutscene') { this._holdOff(p, dt); return; }
    if (!P || !P.alive || G.state.phase !== 'playing') { this._calm(p); return; }
    if (!p.weapon) { this._startFight(p); return; }
    const tp = P.vehicle?.position || P.position;
    if (p.kind === 'cop') {
      const wl = G.police?.wanted ?? 3;
      if (wl <= 0) { this._calm(p); return; }
      if (wl < 3) { // chase on foot (police module handles the arrest), gun stays holstered
        p.weaponOut = false;
        const d0 = Math.hypot(tp.x - p.position.x, tp.z - p.position.z);
        if (d0 > 1.8) this._steer(p, tp.x, tp.z, d0 > 6 ? 5.4 : 2.2, dt, 9);
        else { this._brake(p, dt); p.heading = dampAngle(p.heading, Math.atan2(tp.x - p.position.x, tp.z - p.position.z), 8, dt); }
        return;
      }
    }
    const dx = tp.x - p.position.x, dz = tp.z - p.position.z, d = Math.hypot(dx, dz);
    if (d > 110 && !p.persistent) { this._calm(p); return; }
    p.weaponOut = true;
    // line of sight (cached)
    ai.losT -= dt;
    if (ai.losT <= 0) {
      ai.losT = 0.35 + rand() * 0.2;
      ai.los = this._hasLOS(p, tp, P.vehicle ? 1.0 : 1.3);
    }
    const want = Math.atan2(dx, dz);
    const cop = p.kind === 'cop';
    if (!ai.los || d > 22) this._steer(p, tp.x, tp.z, 4.6, dt, 9);
    else {
      p.heading = dampAngle(p.heading, want, 9, dt);
      ai.strafeT -= dt;
      if (ai.strafeT <= 0) { ai.strafeT = rr(1.2, 3); ai.strafe = chance(0.5) ? 1 : -1; ai.stand = chance(0.35); }
      const rx = -dz / (d || 1), rz = dx / (d || 1);
      if (d < 5) this._moveDir(p, -dx, -dz, 2.2, dt);
      else if (ai.stand) this._brake(p, dt);
      else this._moveDir(p, rx * ai.strafe + dx / d * (d > 14 ? 0.6 : 0), rz * ai.strafe + dz / d * (d > 14 ? 0.6 : 0), 1.5, dt);
    }
    // shooting
    ai.fireCd -= dt;
    const aligned = Math.cos(wrapAngle(want - p.heading)) > 0.9;
    if (ai.burst > 0) {
      ai.burstT -= dt;
      if (ai.burstT <= 0 && aligned && ai.los) { ai.burst--; ai.burstT = rr(0.16, 0.26); this._fireAt(p, tp, cop ? 8 : 6, { inVehicle: !!P.vehicle }); }
    } else if (ai.fireCd <= 0 && ai.los && aligned && d < 65) {
      ai.burst = 1 + ((rand() * (cop ? 3 : 2)) | 0); ai.burstT = 0; ai.fireCd = rr(1.0, 2.2) + d * 0.012;
    }
  }
  // an officer with a gun pointed at them: weapon drawn, warns the player, then calls it in
  _sWarn(p, dt) {
    const ai = p.ai, G = this.G, P = G.player;
    if (!P || !P.alive) { p.weaponOut = false; ai.aim = null; this._resumeWalk(p); return; }
    this._brake(p, dt, 12);
    p.heading = dampAngle(p.heading, Math.atan2(P.position.x - p.position.x, P.position.z - p.position.z), 8, dt);
    ai.aim = P; p.weaponOut = !!p.weapon;
    ai.aimedT = Math.max(0, (ai.aimedT || 0) - dt * 0.5);
    if (ai.t > ai.dur && ai.aimedT <= 0) { p.weaponOut = false; ai.aim = null; this._resumeWalk(p); }
  }
  _bark(p, lines, speaker) {
    const G = this.G, now = G.time.t;
    if (G.state.phase !== 'playing' || now - (this._barkT ?? -99) < 7) return;
    const cam = G.camera.position;
    if (Math.hypot(p.position.x - cam.x, p.position.z - cam.z) > 30) return;
    this._barkT = now;
    G.hud?.subtitle?.(speaker || (p.kind === 'cop' ? 'Agente' : p.look.female ? 'Vecina' : 'Vecino'), pick(lines), 1700);
  }
  _hasLOS(p, tp, h) {
    const W = this.G.world;
    if (!W?.raycast) return true;
    _v1.set(p.position.x, p.groundY + 1.5 * p.scale, p.position.z);
    _v2.set(tp.x - _v1.x, (tp.y || 0) + h - _v1.y, tp.z - _v1.z);
    const L = _v2.length(); if (L < 0.5) return true;
    _v2.multiplyScalar(1 / L);
    let r = null; try { r = W.raycast(_v1, _v2, L); } catch (e) { r = null; }
    return !r || r.dist > L - 1.2;
  }
  _fireAt(p, target, damage, opts = {}) {
    const G = this.G;
    if (!p.alive || !target) return null;
    const origin = this.handPosition(p, new THREE.Vector3());
    const P = G.player;
    // officers shooting at the player go through the police gunfire balance (hit chance + DPS cap)
    if (p.kind === 'cop' && P && (target === P.position || target === P.vehicle?.position) && typeof G.police?.fireAtPlayer === 'function') {
      p.ai.recoil = 1; p.weaponOut = true;
      try { return G.police.fireAtPlayer(origin, { weapon: p.weapon === 'smg' ? 'smg' : 'pistol', ignore: p, range: opts.range || 90 }); } catch (e) { this._err('copfire', e); return null; }
    }
    const inV = opts.inVehicle ?? !!(P?.vehicle && target === P.vehicle.position);
    const ty = (target.y || 0) + (opts.height ?? (inV ? 0.9 : 1.25));
    const dir = new THREE.Vector3(target.x - origin.x, ty - origin.y, target.z - origin.z);
    const d = dir.length(); if (d < 0.1) return null;
    dir.multiplyScalar(1 / d);
    const moving = P && (P.velocity ? Math.hypot(P.velocity.x, P.velocity.z) : 0) > 4;
    const spread = (opts.spread ?? (0.045 + d * 0.0018 + (moving ? 0.035 : 0))) * (p.kind === 'cop' ? 0.85 : 1);
    p.ai.recoil = 1; p.weaponOut = true;
    const shooter = opts.shooter || (p.kind === 'cop' ? 'police' : 'gang');
    let res = null;
    if (G.combat?.hitscan) {
      try { res = G.combat.hitscan(origin, dir, opts.range || 90, damage, shooter, { spread, ignore: p, weapon: p.weapon || 'pistol', sound: 'pistol' }); } catch (e) { this._err('hitscan', e); }
    } else {
      G.audio?.play?.('pistol', { position: origin });
      G.events.emit('shot', { position: origin, shooter });
      if (P && P.alive && rand() < clamp(0.5 - d * 0.006, 0.08, 0.5)) P.damage?.(damage, { type: 'gun', source: p });
    }
    return res;
  }
  // getup for a ped driven by a controller: same animation, then hand the ped back to its controller
  _sGetupControlled(p, dt) {
    const ai = p.ai;
    const k = clamp(ai.t / 1.1, 0, 1), e = ease(k);
    p.rx = (ai.gp || 0) * (1 - e); p.rz = (ai.gr || 0) * (1 - e);
    p.py = lerp(ai.gy0 ?? p.groundY + LIE_H, p.groundY + HIP_H * p.scale, e);
    p.px = p.position.x; p.pz = p.position.z; p.ry = p.heading;
    p.rootY = 0; p.vx = 0; p.vz = 0; p.speed = 0; p.velocity?.set?.(0, 0, 0);
    if (k >= 1 || ai.t > 3) { p.rx = 0; p.rz = 0; ai.afterGetup = null; p.state = 'idle'; ai.t = 0; }
  }
  _sGetup(p, dt) {
    const ai = p.ai;
    const k = clamp(ai.t / 1.1, 0, 1), e = ease(k);
    p.rx = (ai.gp || 0) * (1 - e); p.rz = (ai.gr || 0) * (1 - e);
    p.py = lerp(ai.gy0 ?? p.groundY + LIE_H, p.groundY + HIP_H * p.scale, e);
    p.px = p.position.x; p.pz = p.position.z; p.ry = p.heading;
    p.rootY = 0; p.vx = 0; p.vz = 0; p.speed = 0;
    if (k >= 1) {
      p.rx = 0; p.rz = 0;
      const nxt = ai.afterGetup; ai.afterGetup = null;
      const P = this.G.player;
      if (nxt === 'hostile' || p.hostile) { p.hostile = false; this._makeHostile(p); }
      else if (nxt === 'fight' && P && !P.vehicle) this._startFight(p);
      else if (nxt === 'flee' || p.kind === 'ped') this._flee(p, ai.tx ?? P?.position.x ?? p.position.x, ai.tz ?? P?.position.z ?? p.position.z, rr(8, 14), chance(0.4));
      else this._resumeWalk(p);
      if (nxt === 'walk' && p.kind === 'cop') this._resumeWalk(p);
    }
  }
  _dying(p, dt) {
    const ai = p.ai;
    const t = ai.t;
    const k1 = clamp(t / 0.35, 0, 1), k2 = clamp((t - 0.22) / 0.55, 0, 1);
    const f = k2 * k2;
    p.rx = ai.fallDir * (Math.PI / 2) * f;
    const hip = HIP_H * p.scale;
    p.py = p.groundY + lerp(hip - 0.32 * k1 * p.scale, LIE_H, f);
    // the pelvis travels a bit in the fall direction (backwards when falling face-up)
    const fwd = ai.fallDir * 0.45 * f;
    p.px = ai.sx + Math.sin(p.heading) * fwd; p.pz = ai.sz + Math.cos(p.heading) * fwd;
    p.ry = p.heading; p.rz = 0;
    p.dying = k1 * (1 - f);
    if (t >= 0.8) {
      p.position.x = p.px; p.position.z = p.pz;
      this.G.audio?.play?.('step', { position: p.position, volume: 0.7, pitch: 0.55 });
      const b = p.body || (p.body = {});
      b.x = p.px; b.z = p.pz; b.y = p.py; b.vx = 0; b.vy = 0; b.vz = 0; b.pitch = p.rx; b.roll = 0; b.yaw = p.heading;
      b.pv = 0; b.yv = 0; b.rv = 0; b.rest = 0; b.air = false; b.bounces = 3;
      p.bodyOn = true; p.state = 'dead'; p.dying = 0;
    }
  }
  _bodyStep(p, dt) {
    const b = p.body, W = this.G.world;
    b.vy -= GRAV * dt;
    let nx = b.x + b.vx * dt, nz = b.z + b.vz * dt;
    // freshly ejected from a car: keep the ragdoll out of that car's bodywork
    const EV = p.ai.ejectV;
    if (EV && p.ai.ejectT > 0) {
      p.ai.ejectT -= dt;
      if (EV.position && !EV.removed) {
        const h = EV.heading || 0, s = Math.sin(h), c = Math.cos(h);
        const hl = (EV.length || 4.4) / 2 + 0.45, hw = (EV.width || 1.9) / 2 + 0.5;
        const dx = nx - EV.position.x, dz = nz - EV.position.z;
        let lz = dx * s + dz * c, lx = dx * c - dz * s;
        if (Math.abs(lz) < hl && Math.abs(lx) < hw) {
          if (hw - Math.abs(lx) < hl - Math.abs(lz)) lx = Math.sign(lx || 1) * hw; else lz = Math.sign(lz || 1) * hl;
          nx = EV.position.x + lx * c + lz * s; nz = EV.position.z - lx * s + lz * c;
        }
      }
      if (p.ai.ejectT <= 0) p.ai.ejectV = null;
    }
    if (W && (Math.abs(b.vx) + Math.abs(b.vz)) > 0.01) {
      const c = W.collideCircle?.(nx, nz, 0.3);
      if (c && c.hit) {
        const vn = b.vx * c.nx + b.vz * c.nz;
        if (vn < 0) {
          b.vx -= 1.4 * vn * c.nx; b.vz -= 1.4 * vn * c.nz; b.vx *= 0.5; b.vz *= 0.5; b.yv *= -0.5;
          if (vn < -3) this.G.audio?.play?.('punch', { position: p.position, pitch: 0.5, volume: 0.6 });
        }
        nx = c.x; nz = c.z;
      }
    }
    b.x = clamp(nx, -598, 598); b.z = clamp(nz, -598, 598);
    b.y += b.vy * dt;
    b.pitch += b.pv * dt; b.yaw += b.yv * dt; b.roll += b.rv * dt;
    const gyT = this._groundY(b.x, b.z);
    const water = W?.isWater?.(b.x, b.z);
    p.groundY = water ? -0.75 : (Math.abs(gyT - p.groundY) > 0.5 ? gyT : damp(p.groundY, gyT, 12, dt));
    const up = Math.max(0, Math.cos(b.pitch)) * Math.max(0, Math.cos(b.roll));
    const restH = LIE_H + (HIP_H * p.scale - LIE_H) * up * 0.85;
    const lieT = Math.cos(b.pitch) > 0 ? (wrapAngle(b.pitch) >= 0 ? Math.PI / 2 : -Math.PI / 2) : (wrapAngle(b.pitch) >= 0 ? Math.PI / 2 : -Math.PI / 2);
    if (b.y <= p.groundY + restH) {
      b.y = p.groundY + restH;
      if (b.vy < -2.5 && b.bounces < 3) {
        b.bounces++;
        const imp = -b.vy;
        b.vy = imp * 0.26; b.vx *= 0.62; b.vz *= 0.62; b.pv *= 0.5; b.yv *= 0.5; b.rv *= 0.4;
        this.G.audio?.play?.('step', { position: p.position, volume: clamp(imp / 8, 0.3, 1), pitch: 0.5 });
        if (imp > 6 && p.alive) { p.health -= (imp - 6) * 3; if (p.health <= 0) { this._kill(p, p.lastHit?.source, null, 0, true); } }
      } else {
        b.vy = 0; b.air = false;
        const f = Math.exp(-(water ? 3 : 6) * dt);
        b.vx *= f; b.vz *= f; b.yv *= Math.exp(-7 * dt); b.rv *= Math.exp(-7 * dt);
        b.pv *= Math.exp(-9 * dt);
        b.pitch = dampAngle(b.pitch, lieT, 6, dt);
        b.roll = dampAngle(b.roll, 0, 6, dt);
      }
    } else b.air = true;
    const sp = Math.hypot(b.vx, b.vz);
    if (!b.air && sp < 0.3 && Math.abs(wrapAngle(b.pitch - lieT)) < 0.12) b.rest += dt;
    p.position.set(b.x, p.groundY, b.z);
    p.heading = b.yaw;
    p.px = b.x; p.py = b.y; p.pz = b.z; p.rx = b.pitch; p.rz = b.roll; p.ry = b.yaw;
    p.vx = b.vx; p.vz = b.vz; p.speed = 0;
    p.velocity.set(b.vx, b.vy, b.vz);
    p.flail = b.air ? 1 : Math.max(0, (p.flail || 0) - dt * 3);
    if (p.alive) {
      if (b.rest > (b.getupDelay ?? 1.6)) {
        // get up
        p.bodyOn = false;
        p.state = 'getup'; p.ai.t = 0; p.ai.gp = wrapAngle(b.pitch); p.ai.gr = wrapAngle(b.roll); p.ai.gy0 = b.y;
        p.heading = b.yaw;
        if (water) { p.position.x -= 2; }
      }
    } else {
      p.ai.deadT += dt;
      if (b.rest > 0.4) p.ai.pool = Math.min(1, p.ai.pool + dt * 0.22);
      if (p.ai.deadT > 20) {
        const k = clamp((p.ai.deadT - 20) / 2.5, 0, 1);
        p.py = b.y - k * 0.45; p.sink = k;
        if (k >= 1) p.fadeDone = true;
      }
    }
  }
  _drop(p) {
    const C = this.G.combat;
    const pos = new THREE.Vector3(p.position.x + rr(-0.3, 0.3), 0, p.position.z + rr(-0.3, 0.3));
    try {
      if (p.ai.dropCash) C?.spawnPickup?.('cash', pos, p.ai.dropCash);
      if (p.ai.dropGun) C?.spawnPickup?.(p.ai.dropGun, new THREE.Vector3(pos.x + 0.6, 0, pos.z + 0.3), p.ai.dropGun === 'pistol' ? 12 : 30);
    } catch (e) { this._err('drop', e); }
    p.ai.dropCash = 0; p.ai.dropGun = null;
  }
  _controlled(p, dt) {
    const ai = p.ai;
    if (ai.drive) {
      // the controller already wrote p.vx / p.vz this frame (police): integrate as is
      ai.drive = false;
    } else if (ai.move) {
      const d = this._steer(p, ai.move.x, ai.move.z, ai.move.speed ?? 1.4, dt, 9);
      if (d < 0.4) this._brake(p, dt);
    } else this._brake(p, dt);
    if (ai.aim) {
      const a = ai.aim, x = a.x ?? a.position?.x, z = a.z ?? a.position?.z;
      if (x !== undefined) p.heading = dampAngle(p.heading, Math.atan2(x - p.position.x, z - p.position.z), 9, dt);
    }
  }

  // ---- crowd separation & pushes
  _separate(dt) {
    const L = this.list, n = L.length, G = this.G;
    const P = G.player;
    const pOn = P && P.alive !== false && !P.vehicle && P.position;
    for (let i = 0; i < n; i++) {
      const a = L[i];
      if (a.bodyOn || !a.alive || a.state === 'getup' || a.lounge || a.ai.idle === 'sit' && a.state === 'idle') continue;
      const ax = a.position.x, az = a.position.z;
      for (let j = i + 1; j < n; j++) {
        const b = L[j];
        if (b.bodyOn || !b.alive || b.state === 'getup' || b.lounge || b.ai.idle === 'sit' && b.state === 'idle') continue;
        const dx = b.position.x - ax, dz = b.position.z - az;
        if (dx > 0.72 || dx < -0.72 || dz > 0.72 || dz < -0.72) continue;
        const d2 = dx * dx + dz * dz;
        if (d2 >= 0.5184 || d2 < 1e-8) continue;
        const d = Math.sqrt(d2), push = (0.72 - d) * 0.5, nx = dx / d, nz = dz / d;
        a.position.x -= nx * push; a.position.z -= nz * push;
        b.position.x += nx * push; b.position.z += nz * push;
        // walkers on the same line side-step
        if (a.state === 'walk' && b.state === 'walk' && a.ai.strip === b.ai.strip && a.ai.dir !== b.ai.dir) {
          a.ai.lat = clamp(a.ai.lat + dt * 2, -0.85, 0.85); b.ai.lat = clamp(b.ai.lat - dt * 2, -0.85, 0.85);
        }
      }
      if (pOn) {
        const dx = ax - P.position.x, dz = az - P.position.z;
        const d2 = dx * dx + dz * dz;
        if (d2 < 0.6 && d2 > 1e-8) {
          const d = Math.sqrt(d2), push = (0.775 - d);
          a.position.x += dx / d * push; a.position.z += dz / d * push;
          const sp = P.velocity ? Math.hypot(P.velocity.x, P.velocity.z) : 0;
          if (sp > 4.2 && (a.kind === 'ped' || a.kind === 'cop' && !a.controller) && a.ai.flinch <= 0 && !a.hostile && a.state !== 'flee') {
            a.ai.flinch = 0.45;
            const macho = a.kind === 'ped' && !a.look.female && a.look.gT > 1.08 && a.look.arch !== 'elder';
            if (a.kind === 'cop') {
              a.position.x += dx / d * 0.35; a.position.z += dz / d * 0.35;
              this.faceTo(a, P.position.x, P.position.z);
              this._bark(a, ['¡Cuidado, chaval!', '¡Eh! ¡Más despacio!', 'Sigue corriendo y te detengo.'], 'Agente');
            } else if (sp > 5.5 && chance(0.25)) {
              this._launch(a, dx / d * 2.6, 1.8, dz / d * 2.6, (chance(0.5) ? 1 : -1) * 5, 0, 0);
              a.ai.afterGetup = macho && chance(0.6) ? 'fight' : chance(0.3) ? 'fight' : 'walk'; this._scream(a, 0.6, true);
              this._bark(a, ['¡Animal!', '¡¿Pero tú estás loco?!', '¡Que me has tirado, idiota!']);
            } else {
              // stumble: shoved aside, staggers a step, turns to complain
              a.position.x += dx / d * 0.45; a.position.z += dz / d * 0.45;
              a.vx = dx / d * 2.2; a.vz = dz / d * 2.2;
              this.faceTo(a, P.position.x, P.position.z);
              this._scream(a, 0.4, true);
              if (macho && chance(0.25) && a.state !== 'fight') { this._startFight(a); this._bark(a, ['¿Me empujas? ¡Ven aquí!', '¿Tienes algún problema, eh?']); }
              else this._bark(a, ['¡Oye, mira por dónde vas!', '¡Eh! ¡Sin empujar!', '¡Qué prisas, hombre!', '¡Bruto!', 'Perdona, ¿eh? Tranquilo...']);
            }
          }
        }
      }
    }
    // vehicles: push peds out of car bodies (parked/slow)
    if ((this._frame & 1) === 0) {
      const vs = G.vehicles?.list;
      if (vs && vs.length) for (const v of vs) {
        if (!v || !v.position) continue;
        const h = v.heading || 0, s = Math.sin(h), c = Math.cos(h);
        const hl = (v.length || 4.4) / 2 + 0.3, hw = (v.width || 2) / 2 + 0.3;
        for (let i = 0; i < n; i++) {
          const a = L[i];
          if (a.bodyOn || !a.alive || a.lounge) continue;
          const dx = a.position.x - v.position.x, dz = a.position.z - v.position.z;
          if (dx > hl + 0.5 || dx < -hl - 0.5 || dz > hl + 0.5 || dz < -hl - 0.5) continue;
          let lz = dx * s + dz * c, lx = dx * c - dz * s;
          if (Math.abs(lz) >= hl || Math.abs(lx) >= hw) continue;
          if (hw - Math.abs(lx) < hl - Math.abs(lz)) lx = Math.sign(lx || 1) * hw; else lz = Math.sign(lz || 1) * hl;
          a.position.x = v.position.x + lx * c + lz * s; a.position.z = v.position.z - lx * s + lz * c;
        }
      }
    }
  }

  // ---- player-centric threat scan (speeding car, aimed gun, nearby fights)
  _threatScan() {
    const G = this.G, P = G.player;
    if (!P || P.alive === false) return;
    const v = P.vehicle;
    if (v && v.position) {
      const sp = Math.abs(v.speed || 0);
      if (sp > 6) {
        const h = v.heading || 0, s = Math.sin(h), c = Math.cos(h), sg = (v.speed || 0) >= 0 ? 1 : -1;
        const hw = (v.width || 2) / 2;
        for (const p of this.list) {
          if (!p.alive || p.bodyOn || p.controller || (p.hostile && p.weapon) || p.state === 'dodge') continue;
          const dx = p.position.x - v.position.x, dz = p.position.z - v.position.z;
          if (Math.abs(dx) > 34 || Math.abs(dz) > 34) continue;
          const lz = (dx * s + dz * c) * sg, lx = dx * c - dz * s;
          if (lz > 0 && lz < sp * 1.15 + 4 && Math.abs(lx) < hw + 1.5) {
            if (p.ai.dodgeCd > 0) continue;
            p.ai.dodgeCd = 2.5;
            if (p.lounge) continue;
            const pDodge = clamp(1.05 - sp / 32, 0.3, 0.9) * (p.look.arch === 'elder' ? 0.6 : 1);
            if (chance(pDodge) && lz > 2.5) {
              const side = Math.abs(lx) < 0.25 ? (chance(0.5) ? 1 : -1) : Math.sign(lx);
              const rx = c * side, rz = -s * side;
              p.state = 'dodge'; p.ai.t = 0; p.ai.dvx = rx * 5.8; p.ai.dvz = rz * 5.8;
              p.heading = Math.atan2(rx, rz);
              p.ai.tx = v.position.x; p.ai.tz = v.position.z;
              this._scream(p, 1);
            } else if (p.state !== 'cower') { this._cower(p, rr(1, 2), true); this._scream(p, 1); }
          } else if (sp > 13 && Math.hypot(dx, dz) < 13 && p.kind === 'ped' && !p.hostile && p.state !== 'flee' && !p.lounge) {
            if (!p.ai.react) p.ai.react = { t: rr(0.1, 0.4), x: v.position.x, z: v.position.z, d: 20, kind: 'panic' };
          }
        }
      }
      return;
    }
    // gun aimed at people
    if (P.isAiming && G.combat?.current && G.combat.current !== 'fist') {
      let ray = null; try { ray = G.cameraRig?.getAimRay?.(); } catch (e) { ray = null; }
      if (!ray) return;
      const o = ray.origin, d = ray.dir;
      for (const p of this.list) {
        if (!p.alive || p.bodyOn || p.controller) continue;
        const dx = p.position.x - o.x, dy = p.groundY + 1.2 - o.y, dz = p.position.z - o.z;
        const t = dx * d.x + dy * d.y + dz * d.z;
        if (t < 0 || t > 32) continue;
        const px = dx - d.x * t, py = dy - d.y * t, pz = dz - d.z * t;
        if (px * px + py * py + pz * pz > (1.1 + t * 0.03) ** 2) continue;
        if (p.kind === 'gang') { if (!p.hostile && t < 22) this._makeGroupHostile(p); continue; }
        if (p.kind === 'cop') { if (t < 20 && !p.hostile) this._copAimedAt(p); continue; }
        if (p.kind !== 'ped' || p.hostile || p.state === 'flee' || p.state === 'cower') continue;
        if (p.state === 'fight') { this._flee(p, P.position.x, P.position.z, rr(10, 15), true); continue; }
        if (chance(0.55)) { this._cower(p, rr(1.5, 3.5), true); if (chance(0.5)) this._scream(p, 0.8); }
        else this._flee(p, P.position.x, P.position.z, rr(8, 14), true);
      }
    }
  }

  _copAimedAt(p) {
    const G = this.G, ai = p.ai;
    if (p.state === 'attack' || p.state === 'getup' || p.state === 'knocked') return;
    if (p.state !== 'warn') {
      p.state = 'warn'; ai.t = 0; ai.dur = rr(4, 6); ai.aimedT = 0; ai.move = null;
      this._bark(p, ['¡Suelta el arma!', '¡Baja eso ahora mismo!', '¡Policía! ¡El arma al suelo!', '¡Ni se te ocurra!'], 'Agente');
      this._barkT = G.time.t - 5; // let a follow-up line come sooner
    }
    ai.t = Math.min(ai.t, 1);
    ai.aimedT = (ai.aimedT || 0) + 0.12 * 1.5; // scan period, decays at half speed in _sWarn
    if (ai.aimedT > 1.5 && (G.police?.wanted || 0) < 1) {
      ai.aimedT = 0;
      this._bark(p, ['¡Agente amenazado! ¡Necesito apoyo!', '¡Tú lo has querido!'], 'Agente');
      try { if (G.police?.addHeat) G.police.addHeat(1.05); else G.police?.setWanted?.(1); } catch (e) { this._err('copwarn', e); }
    }
  }

  // ================================================================== poses
  _pose(p, dt) {
    const Tg = this._T; Tg.fill(0);
    const t = this.G.time.t + p.rnd[0] * 50;
    const ai = p.ai, A = p.pose;
    let lam = 12;
    let rootY = 0;
    const I = (j, ax) => j * 3 + ax;
    // relaxed arms
    Tg[I(SHL, 2)] = 0.08; Tg[I(SHR, 2)] = -0.08; Tg[I(ELL, 0)] = -0.14; Tg[I(ELR, 0)] = -0.14;
    let phoneOn = false;
    const st = p.state;
    const lying = p.bodyOn || st === 'dead' || (st === 'idle' && (ai.idle === 'lounge' || ai.idle === 'sit'));
    if (p.bodyOn) {
      const fl = p.flail || 0;
      const r = p.rnd;
      // resting splayed pose
      Tg[I(SHL, 2)] = 0.9 + r[1] * 0.7; Tg[I(SHR, 2)] = -(0.9 + r[2] * 0.7);
      Tg[I(SHL, 0)] = (r[3] - 0.5) * 0.9; Tg[I(SHR, 0)] = (r[4] - 0.5) * 0.9;
      Tg[I(ELL, 0)] = -0.25 - r[2] * 0.6; Tg[I(ELR, 0)] = -0.25 - r[3] * 0.6;
      Tg[I(HIPL, 2)] = 0.1 + r[4] * 0.2; Tg[I(HIPR, 2)] = -(0.1 + r[5] * 0.2);
      Tg[I(HIPL, 0)] = (r[1] - 0.5) * 0.4; Tg[I(HIPR, 0)] = (r[5] - 0.5) * 0.4;
      Tg[I(KNEEL, 0)] = 0.1 + r[0] * 0.35; Tg[I(KNEER, 0)] = 0.1 + r[3] * 0.35;
      Tg[I(ANKL, 0)] = 0.35; Tg[I(ANKR, 0)] = 0.35;
      Tg[I(HEAD, 1)] = (r[5] - 0.5) * 1.3; Tg[I(HEAD, 0)] = (p.rx > 0 ? 0.2 : -0.1);
      if (fl > 0) {
        const tt = t * 1.0;
        Tg[I(SHL, 0)] = lerp(Tg[I(SHL, 0)], Math.sin(tt * 11) * 1.4, fl); Tg[I(SHR, 0)] = lerp(Tg[I(SHR, 0)], Math.sin(tt * 11 + 2) * 1.4, fl);
        Tg[I(SHL, 2)] = lerp(Tg[I(SHL, 2)], 1.5 + Math.sin(tt * 9) * 0.6, fl); Tg[I(SHR, 2)] = lerp(Tg[I(SHR, 2)], -1.5 - Math.sin(tt * 9 + 1) * 0.6, fl);
        Tg[I(ELL, 0)] = lerp(Tg[I(ELL, 0)], -0.9 + Math.sin(tt * 13) * 0.6, fl); Tg[I(ELR, 0)] = lerp(Tg[I(ELR, 0)], -0.9 + Math.sin(tt * 12) * 0.6, fl);
        Tg[I(HIPL, 0)] = lerp(Tg[I(HIPL, 0)], Math.sin(tt * 8) * 0.9, fl); Tg[I(HIPR, 0)] = lerp(Tg[I(HIPR, 0)], Math.sin(tt * 8 + 2.5) * 0.9, fl);
        Tg[I(KNEEL, 0)] = lerp(Tg[I(KNEEL, 0)], 0.7 + Math.sin(tt * 10) * 0.5, fl); Tg[I(KNEER, 0)] = lerp(Tg[I(KNEER, 0)], 0.7 + Math.sin(tt * 10 + 1) * 0.5, fl);
        Tg[I(SPINE, 0)] = Math.sin(tt * 6) * 0.3 * fl;
        lam = 20;
      } else lam = 5;
    } else if (st === 'dying') {
      const k = p.dying || 0;
      Tg[I(KNEEL, 0)] = 1.3 * k; Tg[I(KNEER, 0)] = 1.2 * k; Tg[I(HIPL, 0)] = -0.7 * k; Tg[I(HIPR, 0)] = -0.6 * k;
      Tg[I(ANKL, 0)] = -0.5 * k; Tg[I(ANKR, 0)] = -0.5 * k;
      Tg[I(SPINE, 0)] = 0.35 * k * (ai.fallDir > 0 ? 1 : -0.6); Tg[I(HEAD, 0)] = -0.4 * k * (ai.fallDir < 0 ? 1 : -0.5);
      Tg[I(SHL, 2)] = 0.5 + 0.6 * (1 - k); Tg[I(SHR, 2)] = -0.5 - 0.6 * (1 - k); Tg[I(SHL, 0)] = -0.6; Tg[I(SHR, 0)] = -0.4;
      Tg[I(ELL, 0)] = -0.8; Tg[I(ELR, 0)] = -0.9;
      lam = 14;
    } else if (st === 'idle' && ai.idle === 'lounge') {
      const r = p.rnd;
      if (r[2] > 0.5) { Tg[I(SHL, 2)] = 2.5; Tg[I(SHR, 2)] = -2.5; Tg[I(SHL, 0)] = -0.25; Tg[I(SHR, 0)] = -0.25; Tg[I(ELL, 0)] = -2.2; Tg[I(ELR, 0)] = -2.2; Tg[I(SHL, 1)] = 0.6; Tg[I(SHR, 1)] = -0.6; }
      else { Tg[I(SHL, 2)] = 0.22; Tg[I(SHR, 2)] = -0.22; Tg[I(ELL, 0)] = -0.1; Tg[I(ELR, 0)] = -0.1; }
      if (r[3] > 0.45) { Tg[I(HIPR, 0)] = -0.75; Tg[I(KNEER, 0)] = 1.45; Tg[I(ANKR, 0)] = -0.6; }
      Tg[I(HIPL, 2)] = 0.08; Tg[I(HIPR, 2)] = -0.08; Tg[I(ANKL, 0)] = 0.5;
      Tg[I(HEAD, 0)] = -0.25; Tg[I(HEAD, 1)] = Math.sin(t * 0.2) * 0.4;
      lam = 4;
    } else if (st === 'idle' && ai.idle === 'sit') {
      Tg[I(HIPL, 0)] = -1.5; Tg[I(HIPR, 0)] = -1.5; Tg[I(KNEEL, 0)] = 1.45; Tg[I(KNEER, 0)] = 1.45;
      Tg[I(HIPL, 2)] = 0.08; Tg[I(HIPR, 2)] = -0.08; Tg[I(SPINE, 0)] = -0.08;
      Tg[I(SHL, 0)] = -0.55; Tg[I(SHR, 0)] = -0.55; Tg[I(ELL, 0)] = -0.6; Tg[I(ELR, 0)] = -0.6;
      if (p.rnd[2] > 0.5) { Tg[I(SHR, 0)] = -0.5; Tg[I(SHR, 1)] = 0.9; Tg[I(SHR, 2)] = -0.25; Tg[I(ELR, 0)] = -2.45; phoneOn = true; }
      Tg[I(HEAD, 1)] = Math.sin(t * 0.3) * 0.5;
      lam = 6;
    } else if (st === 'getup') {
      const k = clamp(ai.t / 1.1, 0, 1), s = Math.sin(k * Math.PI);
      Tg[I(HIPL, 0)] = -1.4 * (1 - k) * (ai.gp < 0 ? 1 : 0.3) - 0.5 * s; Tg[I(HIPR, 0)] = -1.2 * (1 - k) - 0.4 * s;
      Tg[I(KNEEL, 0)] = 1.9 * s + 0.4 * (1 - k); Tg[I(KNEER, 0)] = 1.6 * s + 0.4 * (1 - k);
      Tg[I(ANKL, 0)] = -0.6 * s; Tg[I(ANKR, 0)] = -0.6 * s;
      Tg[I(SPINE, 0)] = 0.5 * s; Tg[I(SHL, 0)] = -0.7 * s; Tg[I(SHR, 0)] = -0.7 * s; Tg[I(ELL, 0)] = -0.4; Tg[I(ELR, 0)] = -0.4;
      Tg[I(SHL, 2)] = 0.3; Tg[I(SHR, 2)] = -0.3;
      lam = 12;
    } else if (st === 'cower') {
      if (ai.handsUp) {
        Tg[I(SHL, 2)] = 2.55; Tg[I(SHR, 2)] = -2.55; Tg[I(SHL, 0)] = -0.35; Tg[I(SHR, 0)] = -0.35;
        Tg[I(ELL, 0)] = -0.75; Tg[I(ELR, 0)] = -0.75; Tg[I(HEAD, 0)] = 0.15; Tg[I(SPINE, 0)] = -0.06;
        Tg[I(KNEEL, 0)] = 0.15; Tg[I(KNEER, 0)] = 0.15; rootY = -0.02 + Math.sin(t * 22) * 0.004;
      } else {
        Tg[I(HIPL, 0)] = -1.65; Tg[I(HIPR, 0)] = -1.55; Tg[I(KNEEL, 0)] = 2.3; Tg[I(KNEER, 0)] = 2.25;
        Tg[I(ANKL, 0)] = -0.65; Tg[I(ANKR, 0)] = -0.7; Tg[I(HIPL, 2)] = 0.15; Tg[I(HIPR, 2)] = -0.15;
        Tg[I(SPINE, 0)] = 0.6; Tg[I(HEAD, 0)] = 0.45;
        Tg[I(SHL, 0)] = -2.4; Tg[I(SHR, 0)] = -2.4; Tg[I(SHL, 2)] = 0.55; Tg[I(SHR, 2)] = -0.55; Tg[I(ELL, 0)] = -2.3; Tg[I(ELR, 0)] = -2.3;
        rootY = -0.5 + Math.sin(t * 25) * 0.006;
      }
      lam = 10;
    } else if (st === 'dodge') {
      Tg[I(SHL, 0)] = -2.3; Tg[I(SHR, 0)] = -2.3; Tg[I(ELL, 0)] = -0.3; Tg[I(ELR, 0)] = -0.3;
      Tg[I(HIPL, 0)] = -0.5; Tg[I(HIPR, 0)] = 0.3; Tg[I(KNEEL, 0)] = 0.9; Tg[I(KNEER, 0)] = 0.6; Tg[I(SPINE, 0)] = 0.45;
      rootY = p.rootY; lam = 18;
    } else {
      // locomotion or standing
      const sp = p.speed;
      const moving = sp > 0.12;
      const fight = st === 'fight';
      if (moving) this._walkPose(p, Tg, sp, st === 'flee' && ai.panic);
      if (moving) lam = 18;
      const run = sp > 2.6;
      if (!moving) {
        // idle body
        const b = Math.sin(t * 1.7);
        const w = Math.sin(t * 0.33 + p.rnd[1] * 6);
        Tg[I(SPINE, 0)] = 0.02 + b * 0.012;
        Tg[I(PELVIS, 2)] = w * 0.035; Tg[I(HIPL, 2)] = -w * 0.035; Tg[I(HIPR, 2)] = -w * 0.035;
        Tg[I(KNEEL, 0)] = Math.max(0, w) * 0.16; Tg[I(KNEER, 0)] = Math.max(0, -w) * 0.16;
        Tg[I(ANKL, 0)] = -Tg[I(KNEEL, 0)] * 0.5; Tg[I(ANKR, 0)] = -Tg[I(KNEER, 0)] * 0.5;
        rootY = -0.008 * Math.abs(w);
        const idle = st === 'idle' ? ai.idle : (st === 'wait' ? 'wait' : (ai.chat ? 'chat' : 'stand'));
        if (idle === 'chat') {
          const g1 = Math.sin(t * 1.9 + p.rnd[2] * 9), g2 = Math.sin(t * 1.3 + p.rnd[3] * 9);
          if (g1 > 0.2) { const k = (g1 - 0.2) / 0.8; Tg[I(SHL, 0)] = -0.55 * k; Tg[I(ELL, 0)] = -1.3 * k - 0.14; Tg[I(SHL, 1)] = -0.3 * k; }
          if (g2 > 0.45) { const k = (g2 - 0.45) / 0.55; Tg[I(SHR, 0)] = -0.5 * k; Tg[I(ELR, 0)] = -1.2 * k - 0.14; Tg[I(SHR, 1)] = 0.3 * k; }
          Tg[I(HEAD, 0)] = Math.sin(t * 3.1) * 0.06; Tg[I(HEAD, 1)] = Math.sin(t * 0.7) * 0.15;
        } else if (idle === 'phone') {
          phoneOn = true;
          Tg[I(SHR, 0)] = -0.5; Tg[I(SHR, 1)] = 0.9; Tg[I(SHR, 2)] = -0.25; Tg[I(ELR, 0)] = -2.45;
          Tg[I(HEAD, 2)] = -0.12; Tg[I(HEAD, 0)] = 0.05 + Math.sin(t * 2.3) * 0.04;
          if (Math.sin(t * 0.9) > 0.3) { Tg[I(SHL, 0)] = -0.3; Tg[I(ELL, 0)] = -1.0; }
        } else if (idle === 'hang' || idle === 'wait' && p.rnd[4] > 0.6) {
          const v = p.rnd[2];
          if (v < 0.45) { // arms crossed
            Tg[I(SHL, 0)] = -0.55; Tg[I(SHR, 0)] = -0.55; Tg[I(SHL, 2)] = -0.12; Tg[I(SHR, 2)] = 0.12;
            Tg[I(SHL, 1)] = -0.75; Tg[I(SHR, 1)] = 0.75; Tg[I(ELL, 0)] = -1.95; Tg[I(ELR, 0)] = -1.85;
          } else if (v < 0.75) { // talking with hands
            const g = Math.sin(t * 2.4 + p.rnd[3] * 7);
            Tg[I(SHR, 0)] = -0.4 - Math.max(0, g) * 0.5; Tg[I(ELR, 0)] = -1.2 - Math.max(0, g) * 0.4; Tg[I(SHR, 1)] = 0.3;
            Tg[I(SHL, 2)] = 0.45; Tg[I(ELL, 0)] = -1.6; Tg[I(SHL, 1)] = -1.1;
          } else { // hand to mouth (smoking / drinking)
            const s = Math.sin(t * 0.8 + p.rnd[5] * 5) > 0.55 ? 1 : 0;
            Tg[I(SHR, 0)] = -0.35 - 0.3 * s; Tg[I(SHR, 1)] = 0.6 * s; Tg[I(ELR, 0)] = -0.9 - 1.5 * s; Tg[I(SHR, 2)] = -0.1;
          }
          if (p.kind === 'gang' && !p.hostile) Tg[I(SPINE, 0)] = -0.04;
        } else if (idle === 'look') {
          Tg[I(HEAD, 1)] = Math.sin(t * 0.5) * 0.5; Tg[I(HEAD, 0)] = 0.08;
          if (p.rnd[3] > 0.5) { Tg[I(SHL, 1)] = -0.6; Tg[I(SHR, 1)] = 0.6; Tg[I(SHL, 0)] = 0.25; Tg[I(SHR, 0)] = 0.25; Tg[I(ELL, 0)] = -0.5; Tg[I(ELR, 0)] = -0.5; } // hands behind back
        } else {
          Tg[I(HEAD, 1)] = Math.sin(t * 0.37) * 0.35;
        }
        lam = 7;
      }
      if (fight) {
        const b = Math.sin(t * 7) * 0.02;
        Tg[I(SHL, 0)] = -1.05; Tg[I(SHR, 0)] = -0.95; Tg[I(SHL, 2)] = -0.18; Tg[I(SHR, 2)] = 0.18;
        Tg[I(SHL, 1)] = -0.3; Tg[I(SHR, 1)] = 0.3; Tg[I(ELL, 0)] = -2.05; Tg[I(ELR, 0)] = -2.15;
        Tg[I(SPINE, 0)] = 0.14; Tg[I(HEAD, 0)] = -0.05;
        if (!moving) { Tg[I(HIPL, 0)] = -0.25; Tg[I(HIPR, 0)] = 0.1; Tg[I(KNEEL, 0)] = 0.35; Tg[I(KNEER, 0)] = 0.25; rootY = -0.04 + b; }
        if (ai.punch >= 0) {
          const e = Math.sin(clamp(ai.punch, 0, 1) * Math.PI);
          if (ai.punchSide > 0) { Tg[I(SHR, 0)] = lerp(-0.95, -1.6, e); Tg[I(ELR, 0)] = lerp(-2.15, -0.1, e); Tg[I(SHR, 1)] = lerp(0.3, 0, e); Tg[I(SPINE, 1)] = 0.4 * e; }
          else { Tg[I(SHL, 0)] = lerp(-1.05, -1.6, e); Tg[I(ELL, 0)] = lerp(-2.05, -0.1, e); Tg[I(SHL, 1)] = lerp(-0.3, 0, e); Tg[I(SPINE, 1)] = -0.4 * e; }
          lam = 26;
        }
      }
      // aiming a pistol
      if (p.weaponOut && (st === 'attack' || ai.aim && (p.controller || st === 'warn'))) {
        let pitch = 0;
        const P = this.G.player;
        const tp = st === 'attack' ? (P?.vehicle?.position || P?.position) : (ai.aim?.position || ai.aim);
        if (tp) { const d = Math.hypot(tp.x - p.position.x, tp.z - p.position.z) || 1; pitch = Math.atan2(((tp.y || 0) + 1.1) - (p.groundY + 1.4), d); }
        const rec = ai.recoil * 0.3;
        Tg[I(SHR, 0)] = -1.55 - pitch - rec; Tg[I(SHR, 1)] = 0; Tg[I(SHR, 2)] = 0.12; Tg[I(ELR, 0)] = -0.05 - rec * 0.5;
        Tg[I(SHL, 0)] = -1.35 - pitch; Tg[I(SHL, 2)] = -0.55; Tg[I(SHL, 1)] = -0.2; Tg[I(ELL, 0)] = -0.55;
        Tg[I(SPINE, 1)] = 0.22; Tg[I(HEAD, 1)] = -0.22;
        if (run) { Tg[I(SPINE, 0)] = 0.12; }
        lam = 22;
      }
      // look at the player when close
      const P = this.G.player;
      if (P && P.position && !run && !fight && st !== 'attack') {
        const dx = P.position.x - p.position.x, dz = P.position.z - p.position.z;
        if (dx * dx + dz * dz < 50) {
          const rel = wrapAngle(Math.atan2(dx, dz) - p.heading);
          if (Math.abs(rel) < 1.9) Tg[I(HEAD, 1)] = clamp(rel, -1.1, 1.1) * 0.9 - Tg[I(SPINE, 1)];
        }
      }
      if (ai.flinch > 0) { const f = ai.flinch / 0.3; Tg[I(SPINE, 0)] -= 0.4 * f; Tg[I(HEAD, 0)] -= 0.35 * f; Tg[I(SHL, 2)] += 0.4 * f; Tg[I(SHR, 2)] -= 0.4 * f; lam = 25; }
      if (st !== 'idle' || ai.idle !== 'lounge') { if (!moving || st === 'attack' || fight) rootY += 0; else rootY = p.rootY; }
    }
    // smooth towards target
    const k = 1 - Math.exp(-lam * dt);
    for (let i = 0; i < NJ * 3; i++) A[i] += (Tg[i] - A[i]) * k;
    if (!lying && st !== 'getup' && st !== 'dying') {
      p.rootY = st === 'dodge' ? p.rootY : damp(p.rootY, rootY, 14, dt);
      if (p.speed > 0.12 && st !== 'dodge' && st !== 'cower') p.rootY = this._bob;
      // place again with the fresh bob
      p.py = p.groundY + (HIP_H + p.rootY) * p.scale;
    }
    // dynamic props
    const vi = p.vis;
    const ph = phoneOn ? 1 : 0;
    if (vi[PI_.phone] !== ph) this._setVis(p, PI_.phone, ph);
    const gn = p.weaponOut && p.weapon && p.alive ? 1 : 0;
    if (vi[PI_.gun] !== gn) this._setVis(p, PI_.gun, gn);
    const bg = p.look.bag && st !== 'fight' && !(p.weaponOut) && !p.bodyOn && p.alive ? 1 : 0;
    if (vi[PI_.bag] !== bg) this._setVis(p, PI_.bag, bg);
  }
  _walkPose(p, Tg, sp, panic) {
    const run = sp > 2.6;
    const k = clamp(sp / 1.4, 0, 1);
    const fem = p.look.female;
    const amp = run ? 0.62 + clamp((sp - 3) / 4, 0, 1) * 0.28 : (0.36 + (fem ? 0 : 0.04)) * k;
    const s = Math.sin(p.phase), c = Math.cos(p.phase);
    Tg[HIPL * 3] = -s * amp; Tg[HIPR * 3] = s * amp;
    Tg[KNEEL * 3] = 0.06 + Math.max(0, c) * amp * (run ? 2.1 : 1.35) + (run ? 0.25 : 0);
    Tg[KNEER * 3] = 0.06 + Math.max(0, -c) * amp * (run ? 2.1 : 1.35) + (run ? 0.25 : 0);
    Tg[ANKL * 3] = -(Tg[HIPL * 3] + Tg[KNEEL * 3]) * 0.55;
    Tg[ANKR * 3] = -(Tg[HIPR * 3] + Tg[KNEER * 3]) * 0.55;
    Tg[HIPL * 3 + 2] = 0.02; Tg[HIPR * 3 + 2] = -0.02;
    const armA = amp * (run ? 1.05 : 0.85);
    Tg[SHL * 3] = s * armA; Tg[SHR * 3] = -s * armA;
    if (run) { Tg[ELL * 3] = -1.45 - Math.max(0, -s) * 0.3; Tg[ELR * 3] = -1.45 - Math.max(0, s) * 0.3; Tg[SHL * 3 + 2] = 0.12; Tg[SHR * 3 + 2] = -0.12; }
    else { Tg[ELL * 3] = -0.22 - k * 0.12 - Math.max(0, -s) * 0.35 * k; Tg[ELR * 3] = -0.22 - k * 0.12 - Math.max(0, s) * 0.35 * k; Tg[SHL * 3 + 2] = 0.07; Tg[SHR * 3 + 2] = -0.07; }
    if (p.look.bag && !run) { Tg[SHL * 3] *= 0.3; Tg[ELL * 3] = -0.08; Tg[SHL * 3 + 2] = 0.13; }
    if (panic && run) { // hands over the head while running away
      Tg[SHL * 3] = -0.3 + s * 0.2; Tg[SHR * 3] = -0.3 - s * 0.2; Tg[SHL * 3 + 2] = 2.3; Tg[SHR * 3 + 2] = -2.3; Tg[ELL * 3] = -1.4; Tg[ELR * 3] = -1.4;
    }
    Tg[SPINE * 3] = run ? 0.2 : 0.035;
    Tg[SPINE * 3 + 1] = s * amp * 0.22;
    Tg[PELVIS * 3 + 1] = -s * amp * 0.16;
    Tg[PELVIS * 3 + 2] = c * (fem ? 0.055 : 0.025) * k;
    Tg[HEAD * 3 + 1] = -Tg[SPINE * 3 + 1] * 0.9 - Tg[PELVIS * 3 + 1];
    Tg[HEAD * 3] = run ? -0.12 : 0.0;
    // vertical bob (applied directly, not smoothed)
    this._bob = run ? (Math.abs(c) - 0.55) * 0.075 : (Math.abs(c) - 0.7) * 0.035 * k;
  }

  _writeMatrices(p) {
    if (p.slot < 0) return;
    const J = this._J, A = p.pose;
    _eu.set(p.rx, p.ry, p.rz, 'YXZ');
    _q.setFromEuler(_eu);
    _sc.set(p.scale, p.scale, p.scale);
    _pv.set(p.px, p.py, p.pz);
    J[0].compose(_pv, _q, _sc);
    _eu.set(A[0], A[1], A[2], 'XYZ'); _ml.makeRotationFromEuler(_eu); J[0].multiply(_ml);
    for (let j = 1; j < NJ; j++) {
      _eu.set(A[j * 3], A[j * 3 + 1], A[j * 3 + 2], 'XYZ');
      _ml.makeRotationFromEuler(_eu);
      const o = OFF[j], e = _ml.elements; e[12] = o[0]; e[13] = o[1]; e[14] = o[2];
      J[j].multiplyMatrices(J[PARENT[j]], _ml);
    }
    const slot = p.slot, V = p.vis, parts = this.parts;
    for (let k = 0; k < parts.length; k++) {
      if (!V[k]) continue;
      const part = parts[k], js = part.joints, mult = part.mult;
      const base = part.sparse ? part.map[slot] : slot;
      if (base < 0) continue;
      for (let s = 0; s < mult; s++) {
        let m = J[js[s]];
        if (part.girth) { _mg.copy(m).scale(part.girth === 't' ? p.gT : p.gH); m = _mg; }
        part.mesh.setMatrixAt(base * mult + s, m);
      }
    }
    // decals: sunbather towel and pool under corpses
    if (p.lounge && p.state === 'idle' && p.ai.idle === 'lounge') {
      _eu.set(0, p.heading, 0, 'YXZ'); _q.setFromEuler(_eu);
      const h = p.heading, off = -0.12;
      _pv.set(p.px + Math.sin(h) * off, p.groundY + 0.02, p.pz + Math.cos(h) * off);
      _sc.set(1, 1, 1);
      _mg.compose(_pv, _q, _sc); this.matMesh.setMatrixAt(slot, _mg);
    }
    if (!p.alive && p.ai.pool > 0) {
      const e = J[CHEST].elements;
      const r = (0.25 + 0.55 * Math.sqrt(p.ai.pool)) * (1 - (p.sink || 0));
      _pv.set((e[12] + p.px) / 2, p.groundY + 0.012, (e[14] + p.pz) / 2);
      _q.identity(); _sc.set(r * (0.9 + p.rnd[1] * 0.3), 1, r);
      _mg.compose(_pv, _q, _sc); this.poolMesh.setMatrixAt(slot, _mg);
    }
  }

  // bake a ped (look + pose array) into one vertex-coloured geometry (origin at pelvis)
  _bake(look, A) {
    const J = []; for (let i = 0; i < NJ; i++) J.push(new THREE.Matrix4());
    J[0].makeScale(look.scale, look.scale, look.scale);
    for (let j = 1; j < NJ; j++) {
      _eu.set(A[j * 3], A[j * 3 + 1], A[j * 3 + 2], 'XYZ'); _ml.makeRotationFromEuler(_eu);
      const o = OFF[j], e = _ml.elements; e[12] = o[0]; e[13] = o[1]; e[14] = o[2];
      J[j].multiplyMatrices(J[PARENT[j]], _ml);
    }
    const L = look;
    const shirt = L.dress ? L.dressCol : L.shirt;
    const cols = {
      pants: L.dress ? L.dressCol : L.pants, dress: L.dressCol, shirt, skin: L.skin, face: L.face, hair: L.hair, hat: L.hatCol,
      glasses: L.glassCol, bandana: GANG_TEAL, uarm: L.longSleeve ? shirt : L.skin, farm: L.longSleeve ? shirt : L.skin,
      thigh: L.dress ? L.skin : L.pants, shin: (L.dress || L.shorts) ? L.skin : L.pants, shoe: L.shoe, bag: L.bagCol, phone: '#16181d', gun: '#1d1f24', towel: L.towelCol,
    };
    const want = {
      hips: 1, skirt: L.dress, torso: 1, head: 1, face: 1, hairS: L.hairStyle === 'S' && !L.bandana, hairL: L.hairStyle === 'L' && L.hat !== 'copcap', hairB: L.hairStyle === 'B',
      hairC: L.hairStyle === 'C' && !L.hat, cap: L.hat === 'cap', sunhat: L.hat === 'sunhat', copcap: L.hat === 'copcap', glasses: L.glasses, bandana: L.bandana,
      uarm: 1, sleeve: L.sleeve && !L.longSleeve, farm: 1, hand: 1, thigh: 1, shin: 1, shoe: 1,
    };
    const list = [];
    const gT = new THREE.Vector3(L.gT, 1, (L.gT + 1) / 2), gH = new THREE.Vector3(L.gH, 1, L.gH);
    for (const [name, joints, ck, , girth] of PARTS) {
      if (!want[name]) continue;
      const col = new THREE.Color(cols[ck] || '#ff00ff');
      for (const j of joints) {
        const geo = this.geos[name].clone();
        const m = J[j].clone(); if (girth) m.scale(girth === 't' ? gT : gH);
        geo.applyMatrix4(m);
        const n = geo.attributes.position.count, ca = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) { ca[i * 3] = col.r; ca[i * 3 + 1] = col.g; ca[i * 3 + 2] = col.b; }
        geo.setAttribute('color', new THREE.BufferAttribute(ca, 3));
        list.push(geo);
      }
    }
    return M(list);
  }

  // ================================================================== audio
  _scream(p, vol = 1, shout = false) {
    const G = this.G, A = G.audio;
    if (!A || !p) return;
    const now = G.time.t;
    if (now - this._lastScream < (shout ? 0.6 : 0.35) || this._screams > 3) return;
    const cam = G.camera.position;
    const dx = p.position.x - cam.x, dz = p.position.z - cam.z, d = Math.hypot(dx, dz);
    if (d > 55) return;
    this._lastScream = now;
    const fem = p.look.female;
    try { if (A.play?.(shout ? 'shout' : 'scream', { position: p.position, volume: vol, pitch: fem ? 1.35 : 1 })) return; } catch (e) { /* fall through */ }
    const ctx = A.ctx;
    if (!ctx || ctx.state !== 'running') return;
    try {
      const dest = A.sfxBus || A.master || ctx.destination;
      const t = ctx.currentTime + 0.01;
      const dur = shout ? rr(0.25, 0.4) : rr(0.55, 1.0);
      const f0 = (fem ? rr(560, 780) : rr(300, 440)) * (shout ? 0.7 : 1);
      const osc = ctx.createOscillator(); osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f0 * 0.82, t);
      osc.frequency.linearRampToValueAtTime(f0 * 1.12, t + 0.1);
      osc.frequency.linearRampToValueAtTime(f0 * (shout ? 0.75 : 0.86), t + dur);
      const lfo = ctx.createOscillator(); lfo.frequency.value = rr(5.5, 8.5);
      const lg = ctx.createGain(); lg.gain.value = f0 * 0.035; lfo.connect(lg); lg.connect(osc.frequency);
      const f1 = ctx.createBiquadFilter(); f1.type = 'bandpass'; f1.frequency.value = fem ? 1050 : 760; f1.Q.value = 4;
      const f2 = ctx.createBiquadFilter(); f2.type = 'bandpass'; f2.frequency.value = fem ? 2700 : 2250; f2.Q.value = 6;
      const g2 = ctx.createGain(); g2.gain.value = 0.55;
      const g = ctx.createGain();
      const peak = Math.max(0.0002, 0.55 * vol * Math.pow(clamp(1 - d / 55, 0, 1), 1.6));
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(peak, t + 0.035);
      g.gain.setValueAtTime(peak, t + dur * 0.55);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
      const e = G.camera.matrixWorld.elements;
      if (pan) pan.pan.value = clamp((dx * e[0] + dz * e[2]) / (d || 1), -1, 1) * 0.8;
      osc.connect(f1); osc.connect(f2); f2.connect(g2); f1.connect(g); g2.connect(g);
      if (pan) { g.connect(pan); pan.connect(dest); } else g.connect(dest);
      osc.start(t); lfo.start(t); osc.stop(t + dur + 0.05); lfo.stop(t + dur + 0.05);
      this._screams++;
      osc.onended = () => {
        this._screams = Math.max(0, this._screams - 1);
        try { osc.disconnect(); lfo.disconnect(); lg.disconnect(); f1.disconnect(); f2.disconnect(); g2.disconnect(); g.disconnect(); pan?.disconnect(); } catch (err) { /* ignore */ }
      };
    } catch (e) { /* audio optional */ }
  }
}
