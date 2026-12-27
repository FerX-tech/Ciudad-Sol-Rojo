// SOL ROJO, Puerto Palmera. G.story4: Isla Candela. The lighthouse (its turning beam) and the end of "Línea roja": the keeper, the
// night of the fire, the bridge, the duel and the last dawn. Same toolbox and same helpers as story2.js; the order of the jobs is in missions.js.
// The first shots of the opening (intro.js, 'puente') are a glimpse of "El último puente".
import * as THREE from 'three';
import { clamp, lerp, damp, wrapAngle, formatMoney, TAU } from './util.js';
import { CAYO } from './layout.js';
import { look, mando, Chatter, streets, rail, letGo, isla, subida, aparte, ground, roadside, sala, portal, pin, tint, box, cyl, ball, tor, _p0, _p1, _p2, _p3 } from './story2.js';

const hyp = Math.hypot, PI = Math.PI, HP = PI / 2, CROMO = '#c3ccd6';
/** Heat of the third piston: the common rule of missions.js, or the same thing in small. */
const piston = (M, v, dt, o) => { if (M._candela) return M._candela(v, dt, o); const D = M.run.data, k = Math.abs(v.speed) / 52; return (D.heat = clamp((D.heat || 0) + (k > 0.9 ? dt / 8 : -dt / 5), 0, 1)); };
const proto = (M, x, z, h, o = {}) => { const v = M._prototype ? M._prototype(x, z, h, o) : M._spawnVeh('centella', x, z, h, { color: '#e9ecef', locked: false, ...o }); if (v) { v.fuel = 100; v.name = v.model = 'Candela'; v.arrowY = 2.2; } return v; };
/** Gael in the picture, or not (the scenes in which the player is somebody else). */
const ver = (G, b) => { const P = G.player; P.setModelVisible?.(b); if (P.object) P.object.visible = b; };
/** The engine of v dies without a word. */
const callar = (v) => { v.stallT = 1e6; v.dry = true; v.fuel = 0; v.engineOn = false; };
const cine = (G, a, b, fov, snap) => G.cameraRig?.setCinematic?.(a, b, fov, snap);
const flags = (G) => G.vida?.flags || {}, feel = (G, k, n) => { const R = G.vida?.rel; if (R) R[k] = clamp((R[k] || 0) + n, -5, 5); };

// ------------------------------------------------------------------------------------------------ El faro apagado
function apagado(M, run) {
  const G = M.G, S = G.story4, W = G.world, K = G.story2.kit, I = isla(G), H = S.home, L = I.light, back = roadside(G, H);
  let stage = '', t = 0, car = null, lamp = 1, hp = 0, foes = [], fix = 0, wave = 0, cel = null, ferry = null, sea = null, tick = 0, vuelve = null; const go = (s) => { stage = run.stage = s; t = 0; }, Y = ground(G, H.x, H.z);
  const keeper = () => { cel = M._spawnPed(H.x, H.z, { y: Y, arch: 'elder', look: look(G, 'celso'), heading: S.homeH, idle: 'look', health: 600 }); return cel; };
  const band = () => { wave = 1; let n = 0; for (const [a, d, w] of [[0.3, 26, 'pistol'], [0.9, 30, 'pistol'], [-0.5, 28, 'smg'], [1.6, 25, null], [-1.1, 31, 'pistol'], [2.3, 29, null]]) { const q = M._findSpot(L.x + Math.sin(a + S.homeH) * d, L.z + Math.cos(a + S.homeH) * d, (x, z) => !W.isWater(x, z) && M._free(x, z, 0.8), 24), p = M._spawnPed(q.x, q.z, { y: ground(G, q.x, q.z), kind: 'gang', weapon: w, health: 80 }); if (p) { p.arrowY = 2.5; M._hostile(p); foes.push(p); n++; } } return n; };
  // the side of the rock with the longest stretch of water, for the ferry to go by
  const lane = () => { let b = null, bs = -1; for (const r of [95, 115, 140, 170]) { for (let i = 0; i < 24; i++) { const a = i / 24 * TAU, dx = Math.sin(a), dz = Math.cos(a); let s = 0; for (let k = -6; k <= 6; k++) if ([-9, 0, 9].every((w) => W.isWater(L.x + dx * (r + w) + dz * k * 22, L.z + dz * (r + w) - dx * k * 22))) s++; if (s > bs) { bs = s; b = { x: L.x + dx * r, z: L.z + dz * r, tx: dz, tz: -dx, dx, dz }; } } if (bs > 12) break; } return b; };
  const arrive = () => { if (G.player.vehicle) G.player.exitVehicle?.(true); if (!cel || cel.removed) keeper(); M._goto({ x: H.x + Math.sin(S.homeH) * 3.4, z: H.z + Math.cos(S.homeH) * 3.4, y: Y, heading: S.homeH + PI }); };
  return {
    intro: [
      ['Celso', 'El mar no perdona, pero tampoco apunta.'],
      ['Gael', '¿Eso es un refrán?'],
      ['Celso', '¿No lo parece? ¿Vienes por lo que me han dejado en el cobertizo o por la bombilla?'],
      ['Gael', 'Por lo del cobertizo.'],
      ['Celso', 'Pues hoy toca bombilla. A las once entra el ferry con esta niebla, que no deja ver ni la culpa. Quintana guarda una.'],
      ['Gael', '¿Conoce a Berta?'],
      ['Celso', '¿Quién no conoce la letra de quien le cobra?'],
    ],
    start() {
      S.dark = true; vuelve = aparte(M, 'celso'); const s = run.from?.data.s || 0; M._fadeTo(() => {
        G.interiors?.forceExit?.(); keeper(); if (s < 2) { car = M._spawnVeh('caracola', back.x, back.z, 0, { color: '#2ea39a', locked: false }); if (car) { car.fuel = 100; car.name = 'La Caracola del faro'; const R = streets(G, back, W.places.garage); if (R[1]) car.heading = Math.atan2(R[1].x - R[0].x, R[1].z - R[0].z); M._board(car); hp = car.health; } } else arrive(); go(s === 2 ? 'arregla' : s ? 'sube' : 'taller');
      }, { hour: 21.4, title: 'EL FARO APAGADO', sub: 'Una bombilla, un puente y muy poca luz' });
    },
    update(dt) {
      t += dt; if (!stage || stage === 'fin' || stage === 'habla') return; S.dark = stage !== 'luz'; const pp = M._ppos();
      if (stage === 'taller' || stage === 'vuelve') {
        if (!M._vehOk(car)) { M._failStory('La Caracola del faro ya no es ni caracola'); return; }
        if (!M._playerIn(car)) { M.objective = 'Vuelve a la {Caracola}'; M.target = car.position; M._goldTarget = car; return; } M._goldTarget = null;
        if (stage === 'taller') {
          const g = W.places.garage; M.objective = 'Recoge la lámpara en el {Taller Quintana}'; if (M._goal({ x: g.x, z: g.z }, { r: 9 }) && Math.abs(car.speed) < 2.5) {
            go('habla'); M._hideCps(); const q = M._findSpot(g.x + 3, g.z + 2, (x, z) => M._free(x, z, 0.8), 12), b = M._spawnPed(q.x, q.z, { arch: 'worker', look: look(G, 'tito'), idle: 'armsCrossed', heading: Math.atan2(pp.x - q.x, pp.z - q.z) });
            M._scene([['Berta', '¿Para el faro? ¿Y quién la pide?'], ['Gael', 'El farero. Un viejo que contesta con preguntas.'], ['Berta', '¿Ah, sí?'], ['Gael', 'Como tú ahora mismo.'], ['Berta', 'Va en el asiento de atrás, con el cinturón. Despacio, niño. Y no lo digo por el cristal.']], () => { hp = car.health; lamp = 1; M._drop(b); M._timerStart(360, 'FERRY', () => M._failStory('El ferry ha entrado a ciegas')); go('vuelve'); }, { Berta: b });
          } return;
        }
        if (car.health < hp - 1) { lamp -= (hp - car.health) / 260; M._sayOnce('golpe', [['Gael', '(Sigue entera. Yo también. Más o menos.)']]); } hp = car.health; if (lamp <= 0) { M._failStory('La lámpara es ahora mil lámparas pequeñas'); return; }
        M.objective = `Lleva la lámpara al {faro} sin golpes · Cristal ${M._bar(lamp, 6)}`; if (t > 22) M._sayOnce('playa', [['Celso', 'Hay gente en mi playa con linternas. ¿Esperas visita?'], ['Gael', 'Cierre la puerta.'], ['Celso', '¿Cuál de las dos?']]);
        if (M._goal({ x: back.x, z: back.z, y: ground(G, back.x, back.z) }, { r: 9 }) && Math.abs(car.speed) < 3) { M._timerStop(); M._hideCps(); M._checkpoint('En el faro', { s: 1 }); go('sube'); }
        return;
      }
      if (stage === 'sube') {
        if (!wave) { band(); M._say([['Cromado', 'Al viejo no me lo toquéis. Lo quiere entero.'], ['Gael', '¿Al viejo?']]); } const live = foes.filter((p) => p.alive && !p.removed); if (cel && !cel.hid) { cel.hid = 1; M._pose(cel, 'hide'); }
        M.objective = `Echa a {Los Cromados} del faro · Quedan ${live.length}`; M._arrowTargets = live; M.target = live[0]?.position || L; if (!live.length) { M._arrowTargets = null; M._checkpoint('La lámpara', { s: 2 }); go('arregla'); M._say([['Celso', '¿Han roto algo?'], ['Gael', 'Una nariz.'], ['Celso', 'Digo del faro.']]); if (cel) M._pose(cel, 'look'); } return;
      }
      if (stage === 'arregla') {
        const q = { x: H.x + Math.sin(S.homeH + 0.9) * 1.7, z: H.z + Math.cos(S.homeH + 0.9) * 1.7, y: Y }, near = hyp(pp.x - q.x, pp.z - q.z) < 3 && !G.player.vehicle; if (!near) { M.objective = 'Ve a la puerta del {faro}'; M._goal(q, { r: 2 }); return; }
        M.target = q; const on = G.input?.held?.('interact'); fix = clamp(fix + (on ? dt / 4.5 : -dt / 6), 0, 1); M.objective = `Mantén {${M._k('usar')}} para montar la lámpara · ${M._bar(fix)}`; if (on && (tick -= dt) < 0) { tick = 0.5; G.audio?.play?.('ratchet', { volume: 0.5, pitch: 0.9 + fix * 0.3 }); }
        if (fix > 0.4) M._sayOnce('manos', [['Celso', '¿Quién te ha enseñado a apretar en cruz?'], ['Gael', 'El que me enseñó a no preguntar.']]);
        if (fix >= 1) { go('luz'); M._hideCps(); S.dark = false; S.flash = 1; G.audio?.play?.('clunk', { volume: 1, pitch: 0.6 }); G.cameraRig?.shake?.(0.25, 0.4); sea = lane(); ferry = K.put('ferry', sea.x - sea.tx * 130, 0.4, sea.z - sea.tz * 130, Math.atan2(sea.tx, sea.tz)); run.cam = 1; }
        return;
      }
      if (stage === 'luz') { // the ferry goes by under the beam
        M.objective = ''; M.target = null; const u = clamp(t / 13, 0, 1); ferry.position.set(sea.x + sea.tx * lerp(-130, 70, u), 0.4 + Math.sin(t * 0.8) * 0.12, sea.z + sea.tz * lerp(-130, 70, u)); const y = W.lightTop?.y || 24; cine(G, _p2.set(L.x - sea.dx * 13 - sea.tx * 12, y + 5, L.z - sea.dz * 13 - sea.tz * 12), _p3.set(ferry.position.x, 3, ferry.position.z), 46, t < 0.1);
        if (t > 3) M._sayOnce('f1', [['Celso', 'La máquina de babor respira mal. Tres años diciéndoselo por radio.', 3600]]); if (t > 8.4) M._sayOnce('f2', [['Gael', '(Ha ladeado la cabeza.)', 2400]]);
        if (t > 12) { go('habla'); run.cam = 0; G.cameraRig?.clearCinematic?.(); M._fadeTo(arrive, { hold: 0.2, then: reveal }); }
      }
    },
    cleanup() { vuelve?.(); S.dark = false; M._timerStop?.(); M._goldTarget = null; K.clear(); if (cel && !cel.removed) M._drop(cel); },
  };
  function reveal() {
    M._scene([
      ['Gael', '¿Cómo ha oído eso? Está a cien metros.'],
      ['Celso', '¿Tú no lo has oído?'],
      ['Gael', 'Yo sí. ¿Quién le enseñó?'],
      ['Celso', '¿Quién te enseñó a ti?'],
      ['Gael', 'Un hombre de setenta kilos. En el ataúd había ochenta.'],
      ['Julián', 'Setenta y dos. Berta siempre redondeaba.'],
    ], () => M._later2(1.4, () => {
      G.audio?.play?.('phone', { volume: 0.7 }); M._scene([
        ['Víctor', 'No le grites. Está mayor.'],
        ['Gael', '¿Cómo sabes que lo he encontrado?'],
        ['Víctor', 'Porque el pistón te lo mandé yo. Yo no sabía dónde vivía. Tú, tampoco. Pero a ti se te da bien seguir ruidos.'],
        ['Gael', '¿Qué quieres?'],
        ['Víctor', 'Un número. Donde escribió que no. Dile que le guardé el punzón.'],
        ['Julián', '¿Es Víctor?'],
        ['Gael', 'Sí.'],
        ['Julián', '¿Ha comido?'],
      ], () => { go('fin'); if (G.vida?.flags) G.vida.flags.faro = 1; M._passStory(run.def.reward, [], `El faro apagado · +${formatMoney(run.def.reward)}`); }, { 'Julián': cel, Celso: cel });
    }), { Celso: cel, 'Julián': cel });
  }
}
// ------------------------------------------------------------------------------------------------ Lo que arde
// The night of San Juan, six years ago, as Julián tells it: Elena drives, Gael closes a valve, two men pull at some papers, and a girl
// with her mother's tow truck goes in for somebody who weighs more than she does.
const R0 = { w: 14, d: 12, h: 4.8 };                                                // the old workshop. Door of the street at z 0, x 1.2..5
const BIDON = [-1.2, 5.8], BANDEJA = [0.1, 6.7], SOPLETE = [-5.75, 3.1];
const BUSCA = [ // where Gael looks for his father: local place, what he finds
  { x: -4.3, z: 9.9, n: 'el despacho', l: [['Gael', '¡Papá!'], ['Gael', '(La silla. La chaqueta. Él no.)']] },
  { x: 0.9, z: 9.0, n: 'detrás del coche', l: [['Gael', '¡Papá, contesta! ¡Lo que sea! ¡Que no!']] },
  { x: 5.0, z: 10.9, n: 'la puerta del patio', l: [['Gael', 'Está abierta. ¿Por qué está abierta?']] },
];
/** A sheet over a low car: its side drawn, pulled across and rounded at the edges. */
const funda = () => { const p = new THREE.Shape(); p.moveTo(-1.95, 0.26); p.lineTo(-1.98, 0.58); p.quadraticCurveTo(-1.95, 0.78, -1.6, 0.82); p.lineTo(-0.62, 0.92); p.quadraticCurveTo(-0.2, 1.28, 0.15, 1.3); p.lineTo(0.72, 1.29); p.quadraticCurveTo(1.15, 1.22, 1.4, 0.98); p.quadraticCurveTo(1.9, 0.94, 1.96, 0.8); p.lineTo(1.98, 0.26); p.closePath(); const g = new THREE.ExtrudeGeometry(p, { depth: 1.5, bevelEnabled: true, bevelSize: 0.16, bevelThickness: 0.2, bevelSegments: 4, curveSegments: 8 }); g.translate(0, 0, -0.75); g.rotateY(-HP); return g; };
const viejoRoom = (G) => sala(G, {
  ...R0, floor: 'aceite', wall: 'ladrillo', arrive: [3, 1.4, 0], light: { sky: '#ffe6c4', ground: '#4c4036', intensity: 0.85 },
  lamps: [{ x: -4.6, y: 3.2, z: 4, color: '#ffd9a0', intensity: 22, dist: 11 }, { x: 2.6, y: 4.0, z: 5, color: '#ffe2b8', intensity: 18, dist: 12 }, { x: -0.6, y: 1.6, z: 6.4, color: '#ff7a2c', intensity: 0, dist: 13 }, { x: -4.6, y: 1.8, z: 7.4, color: '#ff8a3a', intensity: 0, dist: 11 }],
  parts(a, col) {
    // roller door with daylight long gone, the door of the patio left ajar
    for (let i = 0; i < 14; i++) a(box(3.8, 0.25, 0.05), i % 2 ? '#7d8a90' : '#8d9aa0', [3.1, 0.13 + i * 0.26, 0.05]); for (const x of [1.14, 5.06]) a(box(0.14, 3.8, 0.18), '#d8a53a', [x, 1.9, 0.1]); a(box(4.1, 0.4, 0.4), '#6b6257', [3.1, 3.95, 0.2]);
    a(box(0.1, 2.3, 0.16), '#4a3a2a', [4.5, 1.15, 11.92]); a(box(0.1, 2.3, 0.16), '#4a3a2a', [5.7, 1.15, 11.92]); a(box(1.3, 0.12, 0.16), '#4a3a2a', [5.1, 2.32, 11.92]); a(box(1.08, 2.2, 0.05), '#3f6a63', [5.42, 1.1, 11.42], [0, 1.15, 0]);
    // the bench: vice, tools, the torch and its bottles, a stool, a lamp
    a(box(0.95, 0.09, 4.4), '#7a5534', [-6.35, 0.92, 4.6]); for (const z of [2.7, 4.6, 6.5]) a(box(0.8, 0.88, 0.1), '#5a3f28', [-6.35, 0.44, z]); a(box(0.7, 0.05, 4.2), '#4f3622', [-6.4, 0.3, 4.6]); col(-7, -5.85, 2.4, 6.8, 1);
    a(box(0.2, 0.2, 0.3), '#3f5f78', [-6.0, 1.06, 5.6]); a(box(0.08, 0.16, 0.34), '#55748c', [-5.86, 1.12, 5.6]); a(cyl(0.015, 0.015, 0.34, 6), '#c3ccd6', [-5.78, 1.04, 5.6], [HP, 0, 0]); for (let i = 0; i < 16; i++) a(box(0.02, 0.14 + (i * 7 % 5) * 0.05, 0.03), i % 3 ? '#aab2b8' : '#b5483a', [-6.93, 1.75 - (i % 2) * 0.05, 2.9 + i * 0.23]); a(box(0.03, 1.0, 4.0), '#6b5138', [-6.96, 1.75, 4.7]);
    a(cyl(0.045, 0.045, 1.25, 12), '#a9743f', [-6.15, 1.03, 3.6], [HP, 0.25, 0]); a(cyl(0.12, 0.12, 0.55, 14), '#8b9198', [-6.2, 1.06, 4.35], [HP, 0.1, 0]); a(cyl(0.012, 0.012, 0.9, 6), '#33363c', [-6.3, 2.5, 4.0]); a(cyl(0.05, 0.19, 0.16, 14), '#2f6a4a', [-6.3, 2.0, 4.0]);
    for (const [x, c, h] of [[-6.55, '#3a6ea5', 1.35], [-6.15, '#b0342c', 1.15]]) { a(cyl(0.16, 0.16, h, 16), c, [x, h / 2 + 0.06, 1.9]); a(ball(0.16, 14, 8), c, [x, h + 0.06, 1.9]); a(cyl(0.035, 0.035, 0.18, 8), '#c8a24a', [x, h + 0.26, 1.9]); a(cyl(0.06, 0.06, 0.03, 12), '#d9dee2', [x + 0.09, h + 0.24, 1.98], [HP, 0, 0]); } a(box(0.9, 0.06, 0.5), '#3b3f45', [-6.35, 0.03, 1.9]); col(-7, -5.85, 1.6, 2.2, 1.6);
    a(cyl(0.2, 0.2, 0.05, 16), '#7a5534', [-5.2, 0.62, 5.2]); for (let i = 0; i < 3; i++) a(cyl(0.018, 0.022, 0.64, 6), '#5a3f28', [-5.2 + Math.sin(i * 2.1) * 0.13, 0.31, 5.2 + Math.cos(i * 2.1) * 0.13]);
    // drawing board
    a(box(0.06, 1.1, 1.5), '#e8dcc0', [-6.4, 1.35, 8.1], [0, 0, -0.35]); a(box(0.02, 0.9, 1.25), '#dfe9ee', [-6.34, 1.36, 8.1], [0, 0, -0.35]); a(box(0.5, 0.06, 0.06), '#5a3f28', [-6.5, 0.6, 7.5]); a(cyl(0.03, 0.03, 1.1, 8), '#5a3f28', [-6.55, 0.55, 7.6]); a(cyl(0.03, 0.03, 1.1, 8), '#5a3f28', [-6.55, 0.55, 8.6]); col(-7, -6, 7.3, 8.9, 1.6);
    // the office: a partition with a window, a desk, his jacket on the chair
    a(box(3.9, 1.0, 0.12), '#c9b48a', [-5.05, 0.5, 9.0]); a(box(3.9, 0.3, 0.12), '#c9b48a', [-5.05, 2.45, 9.0]); for (const x of [-6.95, -5.1, -3.12]) a(box(0.1, 1.4, 0.12), '#8a6a45', [x, 1.65, 9.0]); a(box(0.12, 2.6, 0.7), '#c9b48a', [-3.12, 1.3, 11.65]); a(box(0.12, 0.35, 2.2), '#c9b48a', [-3.12, 2.42, 10.2]); col(-7, -3.05, 8.92, 9.1, 2.6); col(-3.2, -3.02, 11.2, 12, 2.6);
    a(box(0.75, 0.06, 1.5), '#6b4a2e', [-6.4, 0.76, 10.7]); a(box(0.7, 0.72, 0.08), '#5a3f28', [-6.4, 0.38, 10.05]); a(box(0.7, 0.72, 0.08), '#5a3f28', [-6.4, 0.38, 11.35]); a(box(0.3, 0.02, 0.42), '#f4efe2', [-6.35, 0.8, 10.5], [0, 0.2, 0]); a(box(0.3, 0.22, 0.24), '#33363c', [-6.55, 0.9, 11.15]); col(-7, -5.95, 9.9, 11.5, 0.8); a(box(0.44, 0.06, 0.44), '#7a5534', [-5.35, 0.46, 10.7]); a(box(0.06, 0.55, 0.44), '#7a5534', [-5.12, 0.78, 10.7]); a(box(0.1, 0.5, 0.5), '#31506e', [-5.08, 0.86, 10.7]); for (const s of [-1, 1]) a(box(0.05, 0.46, 0.05), '#5a3f28', [-5.35, 0.23, 10.7 + s * 0.17]);
    // the Tronador under its sheet, on four stands
    a(funda(), '#b9ad92', [3.3, 0, 6.2]); for (let i = 0; i < 9; i++) for (const e of [-1, 1]) a(new THREE.ConeGeometry(0.1 + (i % 3) * 0.03, 0.62 + (i % 2) * 0.16, 7), i % 2 ? '#a99d82' : '#c3b79b', [3.3 + e * 0.93, 0.52, 4.45 + i * 0.44], [0, i, e * -0.06], [0.5, 1, 1.3]); for (const x of [2.5, 4.1]) for (const z of [4.85, 7.55]) { a(tor(0.25, 0.1, 8, 18), '#1b1c1f', [x, 0.27, z], [0, HP, 0]); a(cyl(0.14, 0.14, 0.13, 12), '#aab2b8', [x, 0.27, z], [0, 0, HP]); } col(2.3, 4.3, 4.05, 8.35, 1.5);
    // an engine on a crane, tyres, shelves with tins, a radio
    a(box(0.1, 0.1, 1.8), '#d8322b', [-0.5, 0.1, 10.6]); a(box(0.1, 0.1, 1.8), '#d8322b', [0.3, 0.1, 10.6]); a(box(0.14, 2.0, 0.14), '#d8322b', [-0.1, 1.05, 11.3]); a(box(0.11, 0.13, 1.7), '#d8322b', [-0.1, 2.05, 10.7]); a(cyl(0.012, 0.012, 0.6, 5), '#33363c', [-0.1, 1.72, 9.95]); a(box(0.4, 0.36, 0.62), '#7f868c', [-0.1, 1.2, 9.95]); a(box(0.3, 0.12, 0.58), '#a34a2c', [-0.1, 1.44, 9.95]); col(-0.65, 0.45, 9.6, 11.6, 2);
    for (let i = 0; i < 4; i++) a(tor(0.27, 0.12, 8, 18), '#1c1d20', [6.3, 0.13 + i * 0.23, 1.7], [HP, 0, 0]); a(tor(0.27, 0.12, 8, 18), '#1c1d20', [6.35, 0.35, 2.5], [0.25, HP, 0]); col(5.9, 7, 1.3, 2.8, 1);
    for (const y of [0.4, 1.0, 1.6, 2.2]) { a(box(0.5, 0.04, 3.2), '#6b5138', [6.7, y, 8.2]); for (let i = 0; i < 9; i++) if ((i * 5 + y * 10 | 0) % 7) { const h = 0.16 + (i * 3 % 4) * 0.05; a(cyl(0.09, 0.09, h, 12), ['#b5483a', '#3a6ea5', '#d8a53a', '#8b9198', '#3f6a63'][(i + y * 5 | 0) % 5], [6.68, y + 0.02 + h / 2, 6.85 + i * 0.34]); } } for (const z of [6.6, 9.8]) a(box(0.5, 2.3, 0.05), '#5a3f28', [6.7, 1.15, z]); col(6.4, 7, 6.5, 9.9, 2.3);
    // the tray where the engines are washed. The drum is in make(): it falls
    a(box(0.95, 0.12, 0.7), '#9aa3a9', [BANDEJA[0], 0.06, BANDEJA[1]]); a(box(0.86, 0.02, 0.62), '#4a3f2a', [BANDEJA[0], 0.115, BANDEJA[1]]); col(BIDON[0] - 0.3, BIDON[0] + 0.3, BIDON[1] - 0.3, BIDON[1] + 0.3, 0.86);
    for (const z of [2.2, 5.6, 9]) { a(box(14, 0.26, 0.18), '#57432f', [0, 4.62, z]); } a(box(0.3, 4.8, 0.3), '#8a8276', [-0.0, 2.4, 8.4]); col(-0.15, 0.15, 8.25, 8.55, 4.8); a(cyl(0.02, 0.02, 0.7, 5), '#2a2622', [2.6, 4.35, 5]); a(new THREE.ConeGeometry(0.28, 0.2, 16, 1, true), '#2f6a4a', [2.6, 4.0, 5]);
  },
  glow(a) { a(ball(0.07), '#ffe9b0', [-6.3, 1.93, 4.0]); a(ball(0.08), '#ffe9b0', [2.6, 3.93, 5]); a(box(1.0, 2.2, 0.02), '#1a2740', [5.1, 1.1, 11.985]); },
  make(g, room) { // what the two halves of the night need to move: the torch with its valve, the drum, and a beam that is still up
    const T = (L) => { const m = new THREE.Mesh(tint(L), G.story2.kit.mat); m.castShadow = true; g.add(m); return m; };
    room.torch = T([[cyl(0.016, 0.02, 0.34, 10), '#c8a24a', [0, 0, 0], [0, 0, HP]], [cyl(0.009, 0.013, 0.17, 8), '#d9a15a', [0.235, 0.022, 0], [0, 0, HP - 0.26]], [cyl(0.011, 0.011, 0.5, 6), '#b0342c', [-0.4, -0.012, 0.03], [0, 0.1, HP]], [cyl(0.011, 0.011, 0.5, 6), '#3a6ea5', [-0.4, -0.012, -0.03], [0, -0.1, HP]]]); room.torch.position.set(SOPLETE[0] - 0.25, 1.0, SOPLETE[1]); room.torch.rotation.y = 0.35;
    room.valve = T([[cyl(0.036, 0.036, 0.016, 14), '#d8322b', [0, 0, 0]], [box(0.085, 0.018, 0.02), '#b0241f', [0, 0.004, 0]], [cyl(0.009, 0.009, 0.05, 8), '#c8a24a', [0, -0.03, 0]]]); room.valve.position.set(SOPLETE[0] - 0.31, 1.055, SOPLETE[1] + 0.02);
    room.beam = T([[box(4.6, 0.24, 0.22), '#241a13', [0, 0, 0]], [box(0.8, 0.26, 0.24), '#4a2413', [0.9, 0, 0]]]); room.beam.position.set(-0.4, 4.5, 3.6);
    const u = _p0.set(BANDEJA[0] - BIDON[0], 0, BANDEJA[1] - BIDON[1]).normalize(), dx = u.x * 0.3, dz = u.z * 0.3, D = [[cyl(0.3, 0.3, 0.86, 22), '#6d4a34', [-dx, 0.43, -dz]], [cyl(0.27, 0.27, 0.02, 20), '#140d0a', [-dx, 0.856, -dz]]]; for (const y of [0.05, 0.3, 0.57, 0.84]) D.push([tor(0.305, 0.014, 6, 24), '#55382a', [-dx, y, -dz], [HP, 0, 0]]);
    room.drum = T(D); room.drum.position.set(BIDON[0] + dx, 0, BIDON[1] + dz); const ax = new THREE.Vector3(u.z, 0, -u.x); room.tip = (k) => { room.drum.quaternion.setFromAxisAngle(ax, HP * k); }; // it turns over its own edge, towards the tray
    const sh = room.sheets = []; for (let i = 0; i < 3; i++) { const s = T([[box(0.42, 0.006, 0.3), '#dfe9ee', [0, 0, 0]], [box(0.34, 0.008, 0.01), '#4a7fae', [0, 0, 0.06]], [box(0.01, 0.008, 0.2), '#4a7fae', [-0.08, 0, 0]], [tor(0.06, 0.004, 4, 20), '#4a7fae', [0.08, 0.004, -0.03], [HP, 0, 0]]]); s.visible = false; sh.push(s); }
  },
});

function padre(M, run) {
  const G = M.G, S = G.story4, W = G.world, I = G.interiors, N = G.npcs, K = G.story2.kit, F = G.story2.fire, ear = G.story2.ear, isl = isla(G), H = S.home, Y = ground(G, H.x, H.z), door = S.viejoDoor, at = (x, z, h = 0) => I.spot(door, x, z, h), low = G.settings?.quality === 'low';
  let stage = '', t = 0, car = null, papa = null, vic = null, nad = null, gael = null, who = 0, weld = 0, tap = 0, shut = 0, sheets = 0, burn = 0, air = 1, fires = [], grow = 0, seen = [], fall = 0, vuelve = null, cough = 0, tug = 0, wood = false, said = 0, hb = 0, off = 0; const P = G.player;
  const go = (s) => { stage = run.stage = s; t = 0; }, room = () => (I.room?.door === door ? I.room : null), V3 = (x, y, z, out) => I.toWorld(door, x, y, z, out);
  const shot = (x, y, z, lx, ly, lz, fov, snap) => { run.cam = 1; cine(G, V3(x, y, z, _p2), V3(lx, ly, lz, _p3), fov, snap); }, free = () => { run.cam = 0; G.cameraRig?.clearCinematic?.(); G.cameraRig?.snapBehind?.(); };
  const inside = (x, z, h) => { if (P.vehicle) P.exitVehicle?.(true); I.forceExit(); I.enter(door, { instant: true, at: [x, z, h] }); };
  const man = (key, x, z, h, idle, o = {}) => { const q = at(x, z, h), p = M._spawnPed(q.x, q.z, { y: q.y, heading: q.heading, look: o.look || look(G, key), idle, health: 900, ...o }); if (p) { p.ai.still = true; p.arrowY = 0; } return p; };
  const young = () => { let L; try { L = N.makeLook('worker', { female: false, scale: 1.0, gT: 1.0, skin: '#b9825c', hair: '#5a534b', hairStyle: 'S', beard: true, shirt: '#31506e', print: 'plain', longSleeve: true, pants: '#31506e', shoe: '#2b2320', hat: null, glasses: false, bag: false, dress: false, shorts: false }); } catch (e) { /* default look */ } return L; };
  const son = () => { let L; try { L = N.castLook?.('gael') || N.makeLook('casual', { female: false, scale: 1.0, skin: '#c98e62', hair: '#1a110b', hairStyle: 'S', shirt: '#4a5563', print: 'plain', longSleeve: false, pants: '#2b2d33', shoe: '#1c1c1c', hat: null, glasses: false, bag: false, dress: false, shorts: false }); } catch (e) { /* default look */ } return L; };
  const lamps = (n, fire) => { const R = room(); if (!R) return; const k = 0.8 + 0.2 * Math.sin(G.time.t * 13) * Math.sin(G.time.t * 7.3); R.lamps[0].intensity = 22 * n; R.lamps[1].intensity = 18 * n; R.lamps[2].intensity = 46 * fire * k; R.lamps[3].intensity = 34 * fire * (1.6 - k); R.base.intensity = 0.85 * (0.35 + 0.65 * n) + 0.25 * fire; I._lightAt = -1; if (R.valve) { R.valve.rotation.y = shut * PI * 2.5; } };
  // the fire grows out of the tray: rings of flames around it, along the bench and up the shelves
  const lay = () => { fires = []; const n = low ? 26 : 44, y = at(0, 0).y; for (let i = 0; i < n; i++) { const a = i * 2.4, r = 0.35 + Math.sqrt(i) * 0.78; let x = BANDEJA[0] + Math.sin(a) * r, z = BANDEJA[1] + Math.cos(a) * r; x = clamp(x, -6.7, 6.6); z = clamp(z, 1.6, 11.7); if (x > 1.9 && z < 3.9 || x > 2.1 && x < 4.5 && z < 8.5 || x > 4.2 && z > 9.6 || x < -2.6 && z > 9.2 || x > 0.6 && x < 1.7 || hyp(x + 4, z - 8) < 0.9) continue; const q = at(x, z), top = x < -5.7 ? 0.95 : x > 6.2 ? (i % 3) * 0.6 : 0; fires.push({ x: q.x, y: y + top, z: q.z, s: 0.75 + (i * 7 % 5) * 0.14, k: 0, at: r, lx: x, lz: z }); } F.set(fires); };
  const spread = (r, dt) => { for (const q of fires) q.k = damp(q.k, q.at < r ? 1 : 0, 1.6, dt); };
  const smoky = () => { const a = at(-7, 0), b = at(7, 12); F.smoke(Math.min(a.x, b.x), Math.max(a.x, b.x), Math.min(a.z, b.z), Math.max(a.z, b.z), a.y + 1.75, a.y + 4.4, low ? 4 : 7); };
  const haze = (k) => { const f = G.scene.fog; if (f?.color) { f.near = lerp(20, 0.6, k); f.far = lerp(60, 8.5, k); f.color.setRGB(0.1 + 0.1 * k, 0.055 + 0.03 * k, 0.035); G.renderer.setClearColor(f.color); } };
  const touch = (dt) => { hb -= dt; if (hb > 0) return; const pp = P.position; for (const q of fires) if (q.k > 0.5 && hyp(q.x - pp.x, q.z - pp.z) < 0.5 * q.s) { hb = 0.6; air -= 0.06; G.cameraRig?.shake?.(0.12, 0.2); G.hud?.flash?.('rgba(255,90,20,.35)'); return; } };
  // ---- 1 · Elena
  const elena = () => { I.forceExit?.(); F.clear(); const R = isl.road, a = R[0], b = R[1]; car = proto(M, a.x, a.z, Math.atan2(b.x - a.x, b.z - a.z), { color: '#cfd6de' }); if (!car) return; M._board(car); ver(G, false); const e = M._spawnPed(a.x, a.z, { look: look(G, 'elena'), health: 500 }); if (e) { N.seatPed(e, car, 0); e.arrowY = 0; } bonfires(); G.police?.clear?.(true); };
  const bonfires = () => { fires = []; const R = isl.road; for (let i = 2; i < R.length - 2 && fires.length < (low ? 15 : 27); i += 2) { const a = R[i], b = R[i + 1], h = Math.atan2(b.x - a.x, b.z - a.z), s = i % 4 ? 1 : -1, q = M._findSpot(a.x + Math.cos(h) * s * 15, a.z - Math.sin(h) * s * 15, (x, z) => !W.isRoad(x, z) && !W.isWater(x, z) && M._free(x, z, 1.4), 14); if (W.isRoad(q.x, q.z) || W.isWater(q.x, q.z)) continue; const y = ground(G, q.x, q.z); K.put('hoguera', q.x, y, q.z, i); for (const [x, z, sz] of [[0, 0, 1.25], [0.2, 0.12, 0.95], [-0.2, 0.1, 1.0]]) fires.push({ x: q.x + x, y: y + 0.12, z: q.z + z, s: sz, k: 1 }); if (fires.length % 9 === 0 || fires.length === 3) for (let k = 0; k < 3; k++) { const c = i + k * 2.1, p = M._spawnPed(q.x + Math.sin(c) * 2, q.z + Math.cos(c) * 2, { y, arch: 'party', heading: c + PI, idle: ['dance', 'cheer', 'chat'][k] }); if (p) p.arrowY = 0; } } F.set(fires); };
  // ---- the frame: six years later, the kitchen of the keeper is a rock and two mugs
  const now = () => { ear.stop(); F.clear(); K.clear(); ver(G, true); P.setPose?.(null); I.forceExit(); for (const p of [...run.peds]) if (p && !p.removed) M._drop(p); run.peds.length = 0; free(); papa = M._spawnPed(H.x, H.z, { y: Y, look: look(G, 'celso'), arch: 'elder', heading: S.homeH, idle: 'look', health: 600 }); if (papa) papa.ai.still = true; M._goto({ x: H.x + Math.sin(S.homeH) * 2.3, z: H.z + Math.cos(S.homeH) * 2.3, y: Y, heading: S.homeH + PI }); };
  const black = (lines, then, sub) => { M._fadeTo(() => { ear.stop(); if (car && !car.removed) { if (P.vehicle) P.exitVehicle?.(true); G.vehicles.remove(car); car = null; } for (const p of [...run.peds]) if (p && !p.removed) M._drop(p); run.peds.length = 0; F.clear(); K.clear(); M._say(lines); }, { hold: 0.6 + lines.reduce((s, l) => s + (l[2] || 2600) / 1000 + 0.3, 0), title: ' ', sub: sub || ' ', then }); };
  // ---- 2 · the workshop at half past ten
  const taller = () => { inside(-4.95, SOPLETE[1], -HP); ver(G, true); lamps(1, 0); weld = 0; shut = 0; who = 0; papa = null; };
  // ---- 3 · the drum
  const bidon = () => { inside(5.6, 1.0, 0); ver(G, false); papa = man('celso', BIDON[0] - 0.15, BIDON[1] - 0.78, 0, 'look', { look: young() }); lamps(0.55, 0.15); lay(); sheets = 0; burn = 0; tap = 0; vic = null; const y = at(0, 0).y, q = at(...BIDON); fires = [{ x: q.x, y: y + 0.8, z: q.z, s: 0.5, k: 0.7 }, { x: q.x + 0.08, y: y + 0.8, z: q.z + 0.08, s: 0.38, k: 0.6 }]; F.set(fires); shot(1.5, 1.75, 4.0, -1.2, 1.05, 5.75, 40, true); };
  // ---- 4 · Gael goes in
  const humo = () => { inside(3.1, 2.3, 0); ver(G, true); lay(); for (const q of fires) q.k = q.at < 3.1 ? 1 : 0; grow = 3.1; smoky(); air = 1; seen = []; wood = false; fall = 0; lamps(0, 1); room()?.tip(1); free(); };
  // ---- 5 · Nadia
  const saca = () => { inside(3.1, 1.1, 0); lay(); for (const q of fires) q.k = q.at < 4.4 ? 1 : 0; grow = 4.4; smoky(); air = 1; wood = true; fall = 1; const R = room(), a = at(4.3, 9.9, PI); if (R) { R.tip(1); R.beam.position.set(-0.4, 0.62, 3.6); R.beam.rotation.set(0.2, 0.3, -0.2); } P.teleport(a.x, a.y, a.z, a.heading); ver(G, false); nad = man('marisol', 4.3, 9.9, 0, 'sr_arrastra'); gael = man('gael', 4.3, 10.9, 0, 'sr_tendido', { look: son() }); for (const p of [nad, gael]) if (p) { p.controller = () => {}; p.noPush = true; } lamps(0, 1.2); free(); };
  const drag = (dt) => { // she walks backwards and he follows by the armpits
    const v = hyp(P.velocity.x, P.velocity.z), h = P.heading; tug += dt * (v > 0.2 ? 3.4 : 0); if (nad && !nad.removed) { nad.position.set(P.position.x, P.position.y, P.position.z); nad.heading = h + PI; nad.ai.tug = tug; nad.ai.go = v > 0.2 ? 1 : 0; nad.ai.move = null; } if (gael && !gael.removed) { const d = 0.62 + 0.05 * Math.sin(tug); gael.position.set(P.position.x - Math.sin(h) * d, P.position.y, P.position.z - Math.cos(h) * d); gael.heading = h; gael.ai.move = null; }
  };
  const cuts = { Elena: () => { elena(); go('elena'); }, 'Dos puntos de soldadura': () => { taller(); go('suelda'); }, 'El bidón': () => { bidon(); go('planos'); }, Humo: () => { humo(); go('humo'); }, Nadia: () => { saca(); go('saca'); } };
  const HOURS = { Elena: 21.55, 'Dos puntos de soldadura': 22.5, 'El bidón': 23.25, Humo: 23.66, Nadia: 23.75 };
  const next = (name, o = {}) => { M._checkpoint(name, {}); M._fadeTo(cuts[name], { hour: HOURS[name], ...o }); };
  return {
    intro: [
      ['Julián', 'Siéntate.'],
      ['Gael', 'Estoy bien de pie.'],
      ['Julián', 'Tu madre tampoco se sentaba para las malas noticias.'],
      ['Gael', 'El soplete me lo dejé yo.'],
      ['Julián', '¿Quién te ha dicho eso?'],
      ['Gael', 'Yo. Cada noche. Seis años.'],
      ['Julián', '... Entonces tengo que empezar antes. Tengo que empezar por ella.'],
    ],
    start() {
      vuelve = aparte(M, 'celso'); run.quiet = true; run.clock = { rate: 0, to: 24 }; if (G.audio) G.audio.radioBlocked = true; const cp = run.from?.name; if (cp && cuts[cp]) { M._fadeTo(cuts[cp], { hour: HOURS[cp] }); return; }
      next('Elena', { title: 'NOCHE DE SAN JUAN', sub: 'Hace seis años. Las nueve y media' });
    },
    update(dt) {
      t += dt; if (!stage) return; const R = room(), use = G.input?.held?.('interact'), U = M._k('usar');
      if (stage === 'elena') {
        if (!M._vehOk(car)) { M._failStory('No fue así. Fue peor, y más despacio'); return; } if (!M._playerIn(car)) { M._failStory('Elena no se bajó del coche en ningún momento'); return; } const b = isl.bend, p = car.position, d = hyp(p.x - b.x, p.z - b.z), via = isl.via; if (!via || hyp(p.x - via.x, p.z - via.z) < 24 || d < 90) off = 1e-6; M.target = off ? b : via; M.objective = 'Sube por la carretera del {faro}'; if (!ear.on) ear.start('candela', 2); ear.set(null, 1200 + Math.abs(car.speed) * 135, 0, 0.55);
        if (t > 2) M._sayOnce('e1', [['Elena', 'Vic, respira. Que es una carretera, no una boda.'], ['Víctor', 'Estoy respirando.', 1700], ['Elena', 'Te oigo contar.', 1700], ['Víctor', 'Cuento lo que me ha costado.']]); if (t > 13 || d < 150) M._sayOnce('e2', [['Elena', 'Don Julián, ¿por qué no paso de ocho mil?'], ['Julián', 'Porque no.', 1800], ['Elena', 'Eso no es un porqué. Eso es un padre.']]);
        if (off && d < 14 + Math.abs(car.speed) * 0.3) { // nobody sees it
          go('calla'); M.objective = ''; M.target = null; callar(car); ear.stop(); G.audio?.duckMusic?.(0, 9); for (const v of G.vehicles.list) if (v !== car) v.mute = true; run.cam = 1; M._fade?.(1, 0.12); G.hud?.clearSubtitles?.();
        } else if (t > 170) M._failStory('A las nueve y cincuenta y dos Elena estaba en la última curva');
        return;
      }
      if (stage === 'calla') { car.velocity.set(0, 0, 0); car.speed = 0; if (t > 2.6 && !said) { said = 1; run.cam = 0; black([['Julián', 'No chilló. Los motores chillan antes de romperse. Aquél no. Se calló.', 4600], ['Gael', '¿Le dijiste por qué?', 2200], ['Julián', 'Le dije que no.', 2600]], () => next('Dos puntos de soldadura', { title: 'TALLER MONTERO Y QUINTANA', sub: 'Las diez y media' }), 'Las nueve y cincuenta y dos'); } return; }
      if (!R) return;
      if (stage === 'suelda') { // two more points on an exhaust, and a father who has come back white
        lamps(1, 0); R.valve.visible = false; const q = at(-4.95, SOPLETE[1] + 0.3, -HP); pin(G, q, 'engine'); shot(-3.35, 1.72, 1.9, -5.9, 1.12, 3.75, 42, t < 0.1); const go1 = use && !shut; if (go1) { weld = Math.min(1, weld + dt / 13); const a = V3(-6.12, 1.09, 3.28 + weld * 0.62, _p0); if ((tug -= dt) < 0) { tug = 0.05; M.burst.emit(a.x, a.y, a.z, 3, '#ffd9a0', 0.9, 1.6); } G.combat?.glowLight?.(a, 0x9cc8ff, 26 + Math.random() * 22, 7); if ((hb -= dt) < 0) { hb = 0.16; G.audio?.play?.('splash', { volume: 0.12, pitch: 3 + Math.random() }); } R.torch.position.set(SOPLETE[0] - 0.1, 1.17, SOPLETE[1] + weld * 0.62 + 0.12); R.torch.rotation.set(0, PI - 0.4, -0.5); }
        M.objective = `Mantén {${U}} para soldar el escape · ${M._bar(weld)}`;
        if (weld > 0.16 && !papa) { papa = man('celso', 3.1, 1.2, 0, 'stand', { look: young() }); if (papa) { papa.ai.still = false; const a = at(-3.1, 4.6); M._runPath(papa, [{ x: a.x, z: a.z, r: 0.5 }], { speed: 1.2, onEnd: () => { papa.controller = () => { papa.ai.move = null; }; M._pose(papa, 'stand', P.position); } }); } G.audio?.play?.('door', { volume: 0.6 }); }
        const D = [[0.3, [['Julián', 'Cierra eso. Nos vamos a casa.'], ['Gael', 'Me quedan dos puntos.']]], [0.5, [['Julián', 'He dicho que lo cierres.'], ['Gael', '¿Por qué?', 1500], ['Julián', 'Porque no.', 1700]]], [0.72, [['Gael', 'Me han cogido en el astillero. Empiezo en septiembre.'], ['Julián', 'Aquí hay trabajo para dos.'], ['Gael', 'Aquí hay trabajo para ti y un taburete para mí.']]]]; if (who < 3 && weld > D[who][0]) { M._say(D[who][1]); who++; }
        if (weld >= 1) { go('habla'); M.objective = ''; M._scene([['Julián', 'Esta noche no, Gael.'], ['Gael', '¿Qué te pasa? Estás blanco.'], ['Julián', 'Nada. Cierra y vete a la playa.'], ['Gael', 'Mira, si esto se quema, me harías un favor.']], () => { go('llave'); hb = 0; shut = 0; }, { 'Julián': papa }); }
        return;
      }
      if (stage === 'llave') { // he does it himself, and the hand remembers
        lamps(1, 0); pin(G, at(-4.95, SOPLETE[1] + 0.1, -HP), 'engine'); R.valve.visible = true; shot(SOPLETE[0] + 0.55, 1.5, SOPLETE[1] - 0.62, SOPLETE[0] - 0.24, 1.03, SOPLETE[1] + 0.06, 32, t < 0.1); R.torch.position.set(SOPLETE[0] - 0.25, 1.0, SOPLETE[1]); R.torch.rotation.set(0, 0.35, 0); const n0 = shut * 5 | 0; if (use && shut < 1) shut = Math.min(1, shut + dt / 2.6); if ((shut * 5 | 0) !== n0) G.audio?.play?.('ratchet', { volume: 0.4, pitch: 1.5 - shut * 0.5 }); const f = V3(SOPLETE[0] + 0.08, 1.05, SOPLETE[1] - 0.1, _p0); if (shut < 0.95) { G.combat?.glowLight?.(f, 0x7ab4ff, 2.6 * (1 - shut), 2); if ((tug -= dt) < 0) { tug = 0.05; M.burst.emit(f.x, f.y, f.z, 1, '#8ec5ff', 0.15 * (1 - shut), 0.2); } }
        M.objective = shut < 1 ? `Mantén {${U}} para cerrar el soplete` : ''; if (shut >= 1 && (tap += dt) > 0 && tap - dt <= 0) G.audio?.play?.('clunk', { volume: 0.35, pitch: 1.7 }); if (tap > 2.2) { go('habla'); black([['Gael', 'Lo cerré.', 1800], ['Julián', 'Lo cerraste.', 1800], ['Gael', '... Lo cerré.', 2400], ['Julián', 'Ahora viene lo mío.', 2400]], () => next('El bidón', { title: 'LAS ONCE Y CUARTO', sub: 'Toda la ciudad estaba quemando muebles viejos' })); }
        return;
      }
      if (stage === 'planos') { // his own drawings, one by one, into an oil drum
        lamps(0.5, 0.18 + 0.1 * sheets); shot(lerp(1.5, 0.9, clamp(t / 20, 0, 1)), 1.72, 4.0, -1.2, 1.02, 5.75, 38, false); const s = R.sheets[sheets], a = [BIDON[0] - 0.05, 1.28 - burn * 0.5, BIDON[1] - 0.2 + burn * 0.18]; if (s) { s.visible = true; s.position.set(a[0], a[1], a[2]); s.rotation.set(-1.0 + burn * 0.8, 0.3, 0.1); }
        if (use && s) { burn += dt / 1.9; if (burn >= 1) { burn = 0; s.visible = false; sheets++; G.audio?.play?.('page', { volume: 0.8, pitch: 0.7 }); const q = V3(BIDON[0], 1.0, BIDON[1], _p0); M.burst.emit(q.x, q.y, q.z, 16, '#ff9a3d', 0.7, 2.4); for (const f of fires) f.s += 0.14; M._sayNow([['Julián', ['La culata.', 'El tren de pistones.', 'El conjunto. Aquí firmó ella. «Vuela», puso.'][sheets - 1], sheets === 3 ? 3600 : 1700]]); } } else burn = Math.max(0, burn - dt);
        M.objective = s ? `Mantén {${U}} para quemar el plano · ${sheets + 1} de 3` : ''; F.roar(0.16 + 0.08 * sheets); if (sheets >= 3 && t > 3 && !vic) { vic = man('valcarcel', 3.0, 1.4, 0, 'stand'); if (vic) { vic.ai.still = false; const q = at(0.55, 5.5); M._runPath(vic, [{ x: q.x, z: q.z, r: 0.4 }], { speed: 2.4, onEnd: () => { vic.controller = () => { vic.ai.move = null; }; } }); } t = 0; who = 9; }
        if (vic && t > 4.2) { go('habla'); M.objective = ''; if (papa && vic) { N.faceTo?.(papa, vic.position.x, vic.position.z); N.faceTo?.(vic, papa.position.x, papa.position.z); } M._scene([['Víctor', '¿Dónde está el informe?'], ['Julián', 'Lo firmaste tú. Diecisiete de junio. «Después de la presentación».'], ['Víctor', '¿Y a ella? ¿Qué le dijiste a ella?'], ['Julián', 'Que no pasara de ocho mil.'], ['Víctor', '¿Y te preguntó por qué?'], ['Julián', '...', 1900], ['Víctor', 'Dámelo, Julián.', 2200]], () => { go('forcejeo'); M._pose(papa, 'argue', vic?.position); M._pose(vic, 'argue', papa?.position); }, { 'Julián': papa, 'Víctor': vic }, { pair: true }); }
        return;
      }
      if (stage === 'forcejeo') { // two men and some papers. Neither wanted to burn a workshop
        shot(1.9, 0.62, 7.6, -0.5, 0.75, 6.0, 44, t < 0.1); R.tip(clamp((t - 0.55) / 0.42, 0, 1) ** 2); if (t > 0.9 && !tap) { tap = 1; G.audio?.play?.('clunk', { volume: 1, pitch: 0.7 }); G.cameraRig?.shake?.(0.2, 0.3); lay(); grow = 0.2; } if (tap === 1 && t > 0.9) { grow = Math.min(2.6, grow + dt * 0.85); spread(grow, dt * 3); lamps(0.4, clamp(grow / 2.6, 0, 1)); F.roar(0.25 + grow * 0.18); if (t > 1.6 && papa?.controller !== 0) { papa.controller = 0; const h = at(BIDON[0] - 2.2, 4.2), k = at(2.4, 2.2); M._runPath(papa, [{ x: h.x, z: h.z }], { speed: 3 }); M._runPath(vic, [{ x: k.x, z: k.z }], { speed: 3 }); } }
        if (t > 4.4) { go('habla'); tap = 0; black([['Julián', 'Lo encendí yo. Lo volcó él. Ni él ni yo quisimos.', 4200], ['Gael', '¿Y tú dónde estabas?', 2200], ['Julián', 'Salí por el patio. Anduve hasta el muelle. No miré atrás hasta que oí las sirenas.', 4600], ['Gael', 'Yo sí miré.', 2400]], () => next('Humo', { title: 'LAS DOCE MENOS VEINTE', sub: 'Desde la playa parecía otra hoguera' })); }
        return;
      }
      if (stage === 'humo' || stage === 'saca') {
        const n = stage === 'saca', L = I.room.door, q = _p1.set(P.position.x, 0, P.position.z), o = I.frame(L), lx = (q.x - o.x) * o.c - (q.z - o.z) * o.s, lz = (q.x - o.x) * o.s + (q.z - o.z) * o.c; grow = Math.min(n ? 5.4 : 4.6, grow + dt * 0.035); spread(grow, dt); lamps(0, n ? 1.2 : 1); P.walkMode = true; const clean = !n && (lz < 1.7 || lx > 4.3 && lz > 10), sm = n ? 0.95 : lerp(0.72, 0.95, clamp(t / 60, 0, 1)); F.level(sm, n ? 0.35 : 0.1 + t * 0.004); haze(clean ? sm * 0.75 : sm); F.roar(0.75);
        touch(dt); air = clamp(air + (clean ? 0.16 : n ? -0.0115 : -0.0165) * dt, 0, 1); if ((cough -= dt) < 0 && air < 0.75) { cough = 2 + air * 4; G.audio?.play?.('land', { volume: 0.35, pitch: 1.9 }); G.cameraRig?.shake?.(0.05, 0.25); } if (air <= 0) { M._failStory(n ? 'Nadia no lo soltó. Tampoco llegó' : 'Se apagó antes que el fuego'); return; }
        if (!n) {
          if (seen.length < 3) { let b = null, bd = 1e9; BUSCA.forEach((s, i) => { if (seen.includes(i) || i === 2 && seen.length < 2) return; const d = hyp(lx - s.x, lz - s.z); if (d < bd) { bd = d; b = i; } }); const s = BUSCA[b], w = at(s.x, s.z); M.target = w; M.objective = `Busca a tu {padre} · ${s.n} · Aire ${M._bar(air, 6)}`; M._cp(0, w.x, w.z, '#ffb38a', 0.7, w.y); if (t > 1.5) M._sayOnce('h1', [['Gael', '¡Papá!', 1200], ['Gael', '(El soplete. Me he dejado el soplete.)', 3000]]); if (bd < 1.15) { seen.push(b); M._sayNow(s.l); G.audio?.play?.('checkpoint', { volume: 0.2 }); if (seen.length === 3) { M._hideCps(); go('viga'); } } }
        } else {
          drag(dt); const w = at(3.1, 1.0); M.target = w; M.objective = `Sácalo a la {calle} · Aire ${M._bar(air, 6)}`; M._cp(0, w.x, w.z, '#ffb38a', 1.1, w.y); if (t > 1) M._sayOnce('n1', [['Nadia', 'Pesas como un motor, Montero.', 2400]]); if (lz < 8) M._sayOnce('n2', [['Nadia', 'Camina. Vale. No camines.', 2400]]); if (lz < 4.6) M._sayOnce('n3', [['Nadia', 'He dejado la grúa en marcha. Mi madre me mata.', 2800]]);
          if (lz < 1.75 && lx > 1 && lx < 5.2) { go('habla'); M._hideCps(); M.objective = ''; P.walkMode = false; black([['Gael', 'Me dijeron que fue un vecino.', 2600], ['Julián', 'Nadia lo contó así. Para que no le debieras nada.', 3600]], ending); }
        }
        return;
      }
      if (stage === 'viga') { // the roof lets go of a beam. His left arm is in the way
        haze(0.8); lamps(0, 1); spread(grow, dt); fall += dt; const k = clamp((fall - 1.6) / 0.5, 0, 1), a = at(4.7, 10.4, PI); pin(G, a, wood ? 'crouch' : null); R.beam.position.set(lerp(3.6, 3.9, k), lerp(4.5, 0.55, k * k), lerp(9.2, 9.6, k)); R.beam.rotation.set(0, 1.1 * k, 0.3 * k); shot(1.9, 1.6 - 0.25 * k, 8.75, 4.45, 1.05, 10.3, 54, t < 0.1); if (fall < 1.6 && fall > 1.2) G.cameraRig?.shake?.(0.05, 0.1); if (k > 0.98 && !wood) { wood = true; G.audio?.play?.('crash', { volume: 1 }); G.cameraRig?.shake?.(0.5, 0.6); G.hud?.flash?.('rgba(255,120,40,.8)'); const c = V3(4.1, 0.8, 10.0, _p0); M.burst.emit(c.x, c.y, c.z, 60, '#ff9a3d', 3, 4); M._sayNow([['Gael', '¡El brazo...!', 1500]]); } if (fall > 3.1) { go('habla'); M._fade?.(1, 0.5); M._later2(0.9, () => { if (M.run === run) next('Nadia', { title: ' ', sub: '«¡Montero!»' }); }); }
      }
    },
    cleanup() { vuelve?.(); ear.stop(); F.clear(); K.clear(); P.setPose?.(null); ver(G, true); P.walkMode = false; if (G.audio) G.audio.radioBlocked = false; M._fade?.(0, 0.4); if (room()) I.forceExit(); for (const v of G.vehicles.list) if (v.mute) v.mute = false; },
  };
  function ending() {
    M._fadeTo(now, { hour: 6.3, title: 'ISLA CANDELA', sub: 'Hoy', then: () => { run.clock = null; M._scene([
      ['Julián', 'Berta entró al día siguiente. El soplete estaba en el banco. Cerrado.'],
      ['Gael', '... ¿Berta lo sabía?'],
      ['Julián', 'Lo del ataúd se lo hice jurar yo. Lo del soplete lo calló sola.'],
    ], () => { G.audio?.play?.('phone', { volume: 0.5 }); M._later2(1.5, () => M._scene([
      ['Berta', 'Son las seis y cuarto, niño.'],
      ['Gael', '¿Estaba cerrado?'],
      ['Berta', '...', 2200],
      ['Berta', 'Y frío.', 1900],
      ['Gael', '¿Cuándo pensabas decírmelo?'],
      ['Berta', 'Cada mañana.', 2400],
    ], () => M._scene([['Julián', 'Te dejé creerlo. Eso es lo que hice. Lo demás fueron detalles.']], () => M._ask({ who: 'Julián', text: '«No te estoy pidiendo nada.»', options: [{ id: 'perdona', label: 'Hazme un café.' }, { id: 'todavia', label: 'Todavía no.' }], onPick: (id) => {
      const F0 = G.vida?.flags, y = id !== 'todavia'; if (F0) F0.padre = y ? 'perdona' : 'todavia'; feel(G, 'celso', y ? 2 : -1);
      M._scene(y ? [['Julián', '¿Con azúcar?'], ['Gael', '¿No te acuerdas?'], ['Julián', 'Me acuerdo. Quería que me lo dijeras.']] : [['Julián', '¿Eso es un no?'], ['Gael', 'Es lo que he dicho.'], ['Julián', 'Bien. Mejor que un «porque no».']], () => { go('fin'); M._passStory(run.def.reward, [], 'Lo que arde'); }, { 'Julián': papa });
    } }), { 'Julián': papa }))); }, { 'Julián': papa }); } });
  }
}
/** Two poses of that night, for npcs.js: pulling somebody backwards by the armpits, and being pulled. */
const poses = (N) => {
  const k = N.kit; if (!N.registerPose || !k?.rig) return; const h = k.hand;
  N.registerPose('sr_arrastra', (p, t, T) => { const a = p.ai.tug || 0, on = p.ai.go || 0, s = Math.sin(a), c = Math.cos(a); return k.rig(p, T, { root: [0, -0.2 + 0.03 * Math.abs(s) * on, -0.1], pel: [0.5, 0, 0], spi: [0.42, 0.06 * s * on, 0], che: [0.12, 0, 0], look: [-0.25, 0.1 * s, 0], fL: { x: 0.15, z: -0.12 + 0.24 * s * on, y: Math.max(0, c) * 0.08 * on, yaw: 0.2 }, fR: { x: -0.15, z: -0.12 - 0.24 * s * on, y: Math.max(0, -c) * 0.08 * on, yaw: 0.2 }, hL: h(0.17, -0.5, 0.34, 0.8), hR: h(-0.17, -0.5, 0.34, 0.8) }); });
  N.registerPose('sr_tendido', (p, t, T, J) => { for (let i = 0; i < T.length; i++) T[i] = 0; T[J.PELVIS] = -1.12; T[J.SPINE] = 0.18; T[J.CHEST] = 0.1; T[J.HEAD] = 0.35; T[J.HEAD + 2] = 0.3; T[J.HIPL] = -0.42; T[J.HIPR] = -0.5; T[J.HIPL + 2] = 0.12; T[J.HIPR + 2] = -0.1; T[J.KNEEL] = 0.12; T[J.KNEER] = 0.3; T[J.SHL] = -0.2; T[J.SHR] = -0.1; T[J.SHL + 2] = 0.9; T[J.SHR + 2] = -0.9; T[J.ELL] = -0.5; T[J.ELR] = -0.4; return { exact: true, rootY: -0.72, rootZ: 0, lam: 9 }; });
};
// ------------------------------------------------------------------------------------------------ El último puente
// The car that makes no noise has to be heard by a judge before six. Between the keeper's shed and the duty court there is one bridge.
const BARRERA = 514, RAMPA = 546;                                                   // on the bridge (it goes west): the police cars and, before them, what Nadia has parked badly
function puente(M, run) {
  const G = M.G, V = G.vehicles, W = G.world, Q = G.police, K = G.story2.kit, ear = G.story2.ear, I = isla(G), H = S4(G).home, talk = new Chatter(M, 9), Z = CAYO.bridgeZ;
  const stop = roadside(G, I.casa), way = streets(G, stop, { x: 470, z: Z }, 2.8), court = M._curbSpot(W.places.policeStation.x, W.places.policeStation.z, 45), dy = ground(G, RAMPA, Z);
  let stage = '', t = 0, car = null, papa = null, nad = null, wall = [], pats = [], ramp = null, sus = 0, heat = 0, hid = 0, air = 0, fly = 0, rpm = 0, dead = 0, arce = null, judge = null, helped = 0, off = 0, wk = 0;
  const go = (s) => { stage = run.stage = s; t = 0; }, near = () => { let b = 1e9; const p = M._ppos(); for (const c of Q.cars) if (c.v && !c.v.removed) b = Math.min(b, hyp(c.v.position.x - p.x, c.v.position.z - p.z)); return b; };
  const shed = () => { const h = way[1] ? Math.atan2(way[1].x - way[0].x, way[1].z - way[0].z) : 0; car = proto(M, stop.x, stop.z, h); return car; };
  const patrols = () => { for (const k of [0.36, 0.72]) { const q = way[Math.floor(way.findIndex((p) => p.x < CAYO.rect[0]) * k) || 2], r = way[(way.indexOf(q) + 1) % way.length], h = Math.atan2(r.x - q.x, r.z - q.z), x = q.x - Math.cos(h) * 7.6, z = q.z + Math.sin(h) * 7.6, v = M._spawnVeh('police', x, z, h + 0.2, { parked: true, locked: true }); if (!v) continue; const c = M._spawnPed(x - Math.cos(h) * 1.8, z + Math.sin(h) * 1.8, { y: ground(G, x, z), arch: 'cop', idle: ['phone', 'coffee'][pats.length], heading: h - HP }); pats.push({ v, c }); } };
  // the police cars across the bridge from rail to rail, and the bed of a tow truck with its tail on the tarmac
  const block = () => {
    for (let i = 0; i < 4; i++) { const v = M._spawnVeh('police', BARRERA + (i % 2) * 1.3, Z - 6.4 + i * 4.25, (i % 2 ? 0 : PI) + 0.12, { parked: true, locked: true }); if (!v) continue; v.sirenOn = true; if (v.mass) v.mass *= 9; if (v.inertia) v.inertia *= 9; wall.push(v); } for (const z of [-4, 0.5, 4.6]) { const c = M._spawnPed(BARRERA - 5, Z + z, { y: dy, arch: 'cop', idle: 'guard', heading: HP }); if (c) c.arrowY = 0; }
    ramp = { x: RAMPA, z: Z - 2.6, heading: -HP, length: 11, height: 2.5 + dy, width: 4.2 }; W.ramps.push(ramp); K.put('plataforma', RAMPA, dy, Z - 2.6, -HP); const g = M._spawnVeh('pickup', RAMPA + 1, Z + 4.3, -HP, { color: '#c8322b', parked: true, locked: true }); if (g) g.name = 'Grúas Ferrer'; nad = M._spawnPed(RAMPA + 6.6, Z + 2.2, { y: dy, arch: 'worker', look: look(G, 'marisol'), idle: 'armsCrossed', heading: HP, health: 900 });
  };
  const alarm = (loud) => { for (const p of pats) if (p.v && !p.v.removed) p.v.sirenOn = true; Q.setWanted(loud ? 4 : 3); M._say(loud ? [['Central', 'Coche blanco sin luces en la carretera del faro. No se oye. Repito: no se oye.']] : [['Central', 'Localizador en Isla Candela. Coche robado. Que alguien cierre el puente.'], ['Arce', 'Aquí Arce. Lo cierro yo.']]); };
  const night = (s) => { G.interiors?.forceExit?.(); if (s === 'ciudad') { const h = -HP; car = proto(M, 452, Z - 2.8, h); if (car) M._board(car); Q.setWanted(4); go('ciudad'); return; } if (!shed()) return; if (s) { M._board(car); patrols(); go('costa'); return; } patrols(); papa = M._spawnPed(H.x, H.z, { y: ground(G, H.x, H.z), arch: 'elder', look: look(G, 'celso'), idle: 'look', health: 600 }); const c = Math.cos(car.heading), z = Math.sin(car.heading); if (papa) { papa.position.set(car.position.x + c * 2.3, car.position.y, car.position.z - z * 2.3); papa.heading = car.heading - HP; papa.ai.still = true; } M._goto({ x: car.position.x + c * 2.6 + z * 1.6, z: car.position.z - z * 2.6 + c * 1.6, y: car.position.y, heading: car.heading - 2.2 }); go('sube'); };
  return {
    intro: [
      ['Berta', 'Hay una jueza de guardia hasta las seis.'],
      ['Gael', 'Arce ya tiene los papeles.'],
      ['Berta', 'Los papeles dicen que un motor se muere sin avisar. ¿Tú te lo creerías?'],
      ['Gael', 'No.'],
      ['Berta', 'Pues hay que ponérselo delante. Que lo oiga callarse.'],
      ['Gael', 'Aldana lo ha denunciado por robado.'],
      ['Berta', 'Qué cara. Si lo robamos nosotros.'],
    ],
    start() { if (G.audio) G.audio.radioBlocked = true; run.clock = { rate: 0.05, to: 5.9 }; const s = run.from?.data.s; M._fadeTo(() => night(s), { hour: 4.6, title: 'EL ÚLTIMO PUENTE', sub: 'Isla Candela, cinco menos veinte. La jueza se va a las seis' }); },
    update(dt) {
      t += dt; talk.tick(dt); if (!stage || stage === 'fin' || stage === 'habla') return; if (!M._vehOk(car)) { M._failStory('La única prueba que hacía ruido era ésta, y no lo hacía'); return; } M.target = null;
      if (stage === 'sube') { M.objective = 'Sube al {Candela}'; M.target = car.position; M._goldTarget = car; if (M._playerIn(car)) { M._goldTarget = null; go('habla'); M._scene([['Julián', 'No pases de ocho mil.'], ['Gael', '¿Por qué?'], ['Julián', 'Cuando vuelvas te lo explico.'], ['Gael', '¿Eso es una promesa o un «porque no»?'], ['Julián', 'Un café.']], () => { M._checkpoint('El Candela', { s: 'costa' }); go('costa'); G.hud?.help?.('No suena. {Pasa despacio} junto a las patrullas: a más de 60 se oyen las ruedas', 7000); }, { 'Julián': papa }); } return; }
      if (stage === 'prueba') { trial(dt); return; }
      if (!M._playerIn(car)) { off += dt; M.objective = 'Vuelve al {Candela}'; M.target = car.position; M._goldTarget = car; if (off > 45) M._failStory('Lo han encontrado abierto y sin nadie'); return; } off = 0; M._goldTarget = null;
      const p = car.position, kmh = Math.abs(car.speed) * 3.6; heat = piston(M, car, dt, { rise: 9, fall: 4 }); if (!ear.on) ear.start('candela', 2); ear.set(null, 700 + kmh * 38, clamp((heat - 0.35) * 1.6, 0, 1), 0.28); if (heat >= 1) { callar(car); ear.stop(); M._failStory('El tercer pistón. No ha avisado'); return; } const pist = heat > 0.05 ? ` · Tercer pistón ${M._bar(heat, 6)}` : ''; if (heat > 0.55) M._sayOnce('h', [['Gael', '(El tercero contiene la respiración. Arriba, no.)']]);
      if (stage === 'costa') { // lights off, no engine: only the tyres can give him away
        car.lightsOn = false; let b = null, bd = 1e9; for (const q of pats) if (q.v && !q.v.removed) { const d = hyp(q.v.position.x - p.x, q.v.position.z - p.z); if (d < bd) { bd = d; b = q; } } if (bd < 34) { sus = clamp(sus + (kmh > 62 ? (kmh - 50) / 60 : bd < 4 ? 0.6 : -0.1) * dt, 0, 1); if (kmh < 62) M._sayOnce('pasa' + pats.indexOf(b), pats.indexOf(b) ? [['Patrulla', '¿Has oído algo?', 1500], ['Patrulla', 'El mar.', 1500]] : [['Patrulla', '... y le digo: pues si no suena, será eléctrico.', 2800]]); } else sus = Math.max(0, sus - dt * 0.1);
        M.target = { x: CAYO.rect[0], z: Z }; M.objective = (bd < 60 ? 'Patrulla: {despacio}' : 'Baja al {puente} sin luces') + (sus > 0.03 ? ` · Te oyen ${M._bar(sus, 6)}` : '') + pist; if (sus >= 1 || p.x < CAYO.rect[0] + 14) { const loud = sus >= 1; block(); alarm(loud); car.lightsOn = true; if (!loud) helped = 1; go('puente'); }
      } else if (stage === 'puente') {
        M.target = p.x > RAMPA ? { x: RAMPA, z: Z - 2.6 } : { x: 470, z: Z }; const d = p.x - RAMPA; M.objective = (p.x > CAYO.rect[0] + 20 ? 'Baja al {puente}' : d > 6 ? `{Sube por la plataforma} · ${Math.round(d)} m${kmh < 85 ? ' · Más deprisa' : ''}` : 'Cruza el {puente}') + pist; if (Q.wanted < 3) Q.setWanted(3);
        if (d < 190) M._sayOnce('n', [['Nadia', 'Montero, estoy en el puente. He aparcado mal.', 2600], ['Gael', '¿Cómo de mal?', 1400], ['Nadia', 'Con la plataforma bajada y mirando a la policía.', 2800]]); if (d < 60 && d > 0) M._sayOnce('n2', [['Nadia', '¡No frenes! ¡Es de Berta, aguanta!', 1800]]);
        if (car.airborne || p.y > dy + 1.5) { fly += dt; if (fly > 0.12 && !air) { air = 1; M._slowmo?.(); } } if (p.x < BARRERA - 8) { M._checkpoint('Al otro lado del puente', { s: 'ciudad' }); Q.setWanted(4); go('ciudad'); M._sayNow([['Gael', '... Está entero.', 1500], ['Nadia', 'Cincuenta metros más y no llegas. De nada.', 2600], ['Central', '¡Ha pasado por encima! ¡Ha pasado por encima de la barrera!', 2600]]); if (nad) M._pose(nad, 'wave'); }
        if (t > 100) M._failStory('Han traído otra barrera. Y a otro que sabe aparcar');
      } else if (stage === 'ciudad') {
        const w = Q.wanted, d = near(); if (d > 62 && w) hid += dt; else hid = Math.max(0, hid - dt * 2); if (hid > 5 && w) { hid = 0; if (w > 1) Q.setWanted(w - 1); else Q.clear(); M._sayOnce('arce' + w, { 4: [['Central', 'Lo hemos perdido. No se oye.', 2200], ['Arce', 'Unidades del centro, esperen instrucciones.', 2400], ['Central', '¿Qué instrucciones, comisaria?', 2000], ['Arce', 'Las estoy escribiendo.', 2000]], 3: [['Central', 'Creo que ha pasado por mi lado. O el viento.', 2400]], 2: [['Arce', 'Sigo escribiendo.', 1800]] }[w] || []); }
        M.target = court; const dc = hyp(p.x - court.x, p.z - court.z); M.objective = (w ? `{Despista} a la policía: no te oyen, que no te vean${hid > 0.5 ? ' ' + M._bar(hid / 5, 5) : ''}` : 'Lleva el Candela a la {comisaría}') + pist; if (!w) { M._cp(0, court.x, court.z, undefined, 7); if (dc < 8 && Math.abs(car.speed) < 2.5) judgeIn(); } else M._hideCps(); if (G.time.hour > 5.88) M._failStory('La jueza ha fichado a las seis en punto');
      }
    },
    cleanup() { ear.stop(); P0(G); if (G.audio) G.audio.radioBlocked = false; M._goldTarget = null; const i = W.ramps.indexOf(ramp); if (i >= 0) W.ramps.splice(i, 1); K.clear(); if (nad && !nad.removed) M._drop(nad); if (papa && !papa.removed) M._drop(papa); Q.clear(true); for (const v of wall) if (!v.removed) V.remove(v); for (const q of pats) if (!q.v.removed) V.remove(q.v); if (car && !car.removed && dead) V.remove(car); },
  };
  // the engine tells the judge everything it knows: nothing
  function judgeIn() {
    go('habla'); M._hideCps(); M.objective = ''; M._fadeTo(() => {
      Q.clear(true); const h = court.heading || 0; car.position.set(court.x, ground(G, court.x, court.z), court.z); car.y = car.position.y; car.heading = h; car.velocity.set(0, 0, 0); car.speed = 0; car.lightsOn = false; const s = Math.sin(h), c = Math.cos(h), q = (f, l) => ({ x: court.x + s * f + c * l, z: court.z + c * f - s * l }), a = q(3.7, -1.5), b = q(4.1, 0.5); wk = 5.65; run.clock = null; G.time.hour = wk;
      arce = M._spawnPed(a.x, a.z, { arch: 'business', look: look(G, 'quiroga'), idle: 'armsCrossed', heading: h + PI }); judge = M._spawnPed(b.x, b.z, { arch: 'business', idle: 'coffee', heading: h + PI, look: look(G, 'jueza') }); for (const p of [arce, judge]) if (p) { p.ai.still = true; p.controller = () => {}; }
    }, { then: () => M._scene([['Arce', 'Las seis menos veinte.'], ['Gael', 'Había gente en el puente.'], ['Arce', 'Lo sé. La puse yo. Despacio.'], ['Jueza', '¿Es éste? No lo oigo.'], ['Gael', 'Está en marcha, señoría.'], ['Jueza', '...', 1500], ['Jueza', 'Siga.']], () => { go('prueba'); rpm = 480; ear.start('candela', 2); G.hud?.help?.('Esta vez, {hasta el fondo}', 4000); }, { Arce: arce, Jueza: judge }) });
  }
  function trial(dt) {
    run.cam = 1; const h = car.heading, s = Math.sin(h), c = Math.cos(h), p = car.position; car.velocity.set(0, 0, 0); car.speed = 0; car.ctrl.accel = 0; car.ctrl.handbrake = true; p.x = court.x; p.z = court.z; const k = clamp(rpm / 8200, 0, 1); cine(G, _p2.set(p.x - s * lerp(1.2, 0.4, k) - c * lerp(4.6, 3.6, k), p.y + 1.5, p.z - c * lerp(1.2, 0.4, k) + s * lerp(4.6, 3.6, k)), _p3.set(p.x + s * 2.5, p.y + 1.15, p.z + c * 2.5), 44, t < 0.1);
    if (!dead) { rpm = clamp(rpm + (G.input?.held?.('accelerate') ? 1250 : -1500) * dt, 480, 8200); const bad = clamp((rpm - 7200) / 900, 0, 1); ear.set(null, rpm, bad * (0.6 + 0.4 * Math.sin(t * 7)), 0.8 + rpm / 12000); if (rpm > 5500) G.cameraRig?.shake?.(0.02, 0.1); M.objective = `Mantén {${mando(G, 'gas')}} · ${Math.round(rpm / 50) * 50} de 8.200`; if (rpm > 6000) M._sayOnce('j', [['Arce', 'Señoría, yo me apartaría.', 1900]]); if (rpm >= 8195) { dead = 0.01; callar(car); ear.stop(); G.audio?.duckMusic?.(0, 5); M.objective = ''; const a = _p0.set(p.x + s * 1.6, p.y + 0.95, p.z + c * 1.6); for (let i = 0; i < 10; i++) V.smoke?.spawn(a.x + (Math.random() - 0.5) * 0.7, a.y, a.z + (Math.random() - 0.5) * 0.7, 0, 0.7 + Math.random() * 0.5, 0, 3 + Math.random() * 2, 0.3, 1.8, 0.8, 0.8, 0.8, 0.35, 0.9, 0.9, 0.9, -0.3, 0.6); } return; }
    dead += dt; if (dead > 2.8 && dead - dt <= 2.8) { run.cam = 0; go('fin'); M._scene([['Jueza', '¿Ya está?'], ['Gael', 'Ya está.'], ['Jueza', 'No he oído nada.'], ['Gael', 'Eso es lo que hay que poner en el acta.'], ['Arce', 'Con hora, señoría. Yo se la digo.']], () => { const k2 = helped ? 1 : 0.85, pay = Math.round(run.def.reward * k2 / 500) * 500; M._passStory(pay, [], `El último puente · +${formatMoney(pay)}${helped ? ' · Sin una luz' : ''}`); }, { Arce: arce, Jueza: judge }); }
  }
}
/** Holds a car where the scene wants it: the physics leaves it alone. pitch + = nose down. */
const quieto = (v, x, y, z, h, pitch = 0, roll = 0) => { v.sleep = true; v.airborne = false; v.velocity.set(0, 0, 0); v.speed = 0; v.yawRate = 0; v.position.set(x, y, z); v.y = y; v.heading = h; v.airPitch = pitch; v.airRoll = roll; v.pitch = v.roll = v.bounce = 0; };
const S4 = (G) => G.story4, P0 = (G) => { G.player.setPose?.(null); ver(G, true); };

// ------------------------------------------------------------------------------------------------ Línea roja
// First the people Víctor has stopped paying, in the empty club. Then two cars, one road and the last bend.
const OLEADAS = [ // where they come from (names of club.spots), weapon, health. torch: goes for the ledgers in the office
  { light: 'only', floor: 'ripple', say: ['Olvido', 'Señores, está cerrado. Y con lo que he pagado de moqueta, les ruego que no sangren.'], who: [['tunnel', 'pistol', 70], ['cloak', null, 90], ['terrace', 'pistol', 70], ['stairs', null, 90]] },
  { light: 'red', floor: 'bars', say: ['Olvido', 'Uno trae una antorcha. Va a mi despacho. En este local el fuego lo pongo yo.'], who: [['tunnel', 'pistol', 70], ['sideDoor', 'torch', 100], ['mezz', 'pistol', 70], ['wing', null, 100], ['barLeft', 'pistol', 70]] },
  { light: 'only', floor: 'sun', say: ['Biela', 'Quince años llevando cajas. ¡Alguien me va a dar un finiquito!'], who: [['tunnel', 'boss', 300], ['sideDoor', 'torch', 100], ['terrace', 'pistol', 80], ['stairs', 'smg', 70], ['cloak', 'torch', 100], ['wing', 'pistol', 80]] },
];
const PALABRAS = (F) => [ // said between two cars with the phones open: share of the road, lines
  [0.05, [['Víctor', 'Te oigo desde aquí. Al mío, no.'], ['Gael', 'Por eso.', 1500]]],
  [0.2, [['Víctor', '¿Te acuerdas de la bici?'], ['Gael', 'Me soltaste.', 1700], ['Víctor', 'Ya ibas solo. Desde la fuente ibas solo.']]],
  [0.4, [['Víctor', '¿Qué número era, Gael? El de la cota.'], ['Gael', 'Puso que no.', 1700], ['Víctor', 'Ya sé lo que puso.', 1700], ['Gael', 'Ése era el número.', 2000]]],
  [0.6, F.banco === 'avisa' ? [['Gael', 'Te lo dije en el banco. El tercero deja de respirar.'], ['Víctor', 'Me lo dijiste. Llevo toda la semana oyéndolo.']] : [['Gael', 'En el banco no se me fue el pie. Oí el tercero.'], ['Víctor', 'Lo sé. Te vi la cara de tu padre.']]],
  [0.78, [['Víctor', 'Si paso la curva, ella tenía razón y el coche, también.'], ['Gael', 'A ella nadie le dijo que había un informe.'], ['Víctor', '... No. No se lo dije.', 2600]]],
];
function sol(M, run) {
  const G = M.G, C = G.club, N = G.npcs, V = G.vehicles, K = G.story2.kit, W = G.world, F = G.story2.fire, ear = G.story2.ear, B = flags(G), talk = new Chatter(M, 10), I = isla(G);
  let stage = '', t = 0, wave = run.from?.data.wave || 0, foes = [], fire = 0, wait = 0, off = 0, spark = 0, me = null, vic = null, R = [], len = [], tot = 1, said = 0, heat = 0, warn = 0, cd = 0, lost = 0, vped = null, slip = 0, pull = 0, edge = null, flames = [], sea = false, dal = null, gone = 0, count = 0, calm = 0; const P = G.player;
  const go = (s) => { stage = run.stage = s; t = 0; };
  const dark = () => { C.forceOpen = true; C.autoShow = false; C.setCrowd(false); C.setStaff(false); C.setPerla(false); C.setQueue(false); C.setDoormen(false); };
  const foe = (at, w, hp) => {
    const s = C.spots[at], p = C.spawn([s[0] + (Math.random() - 0.5), s[1] + (Math.random() - 0.5) * 0.6, s[2], s[3] || 0], { kind: 'gang', weapon: w === 'boss' ? 'smg' : w === 'torch' ? null : w, health: hp }); if (!p) return null; run.peds.push(p); p.missionPed = true; p.arrowY = 2.5; p.torch = w === 'torch'; p.boss = w === 'boss';
    if (p.torch) { p.weapon = null; const L = [[-8.9, 15], [-11.8, 15.1], [-11.9, 10.4], [-11.4, 8.7]].map(([x, z]) => { const q = C.at(x, z); return { x: q.x, z: q.z, r: 0.9 }; }); M._runPath(p, L, { speed: 3.6, onEnd: () => { p.burning = true; N.setIdle?.(p, 'argue'); } }); } else M._hostile(p); return p;
  };
  const start = (k) => { wave = k; const o = OLEADAS[k]; C.setLights(o.light); C.setFloor(o.floor); M._sayNow([o.say]); foes = o.who.slice(0, k === 2 && B.dalia ? 3 : 9).map((q) => foe(...q)).filter(Boolean); go('oleada'); };
  const arm = () => { const X = G.combat; if (!X) return; X.give('smg', X.weapons?.smg ? 90 : 150); if (X.weapons?.pistol) X.give('pistol', 24); if (X.current === 'fist') X.select('smg', true); P.addArmor?.(60); };
  // ---- the duel
  const line = () => { // the Tronador and the other Candela, side by side outside the workshop where it all began
    G.interiors?.forceExit?.(); C.reset(); M._fists?.(); const g = W.places.garage, a = roadside(G, g); R = subida(G, a, 2.7); len = [0]; for (let i = 1; i < R.length; i++) len[i] = len[i - 1] + hyp(R[i].x - R[i - 1].x, R[i].z - R[i - 1].z); tot = len[len.length - 1]; const h = Math.atan2(R[1].x - R[0].x, R[1].z - R[0].z), q = R[0];
    me = M._tronador ? M._tronador() : null; if (!me) { me = M._spawnVeh('muscle', q.x, q.z, h, { color: '#b3122e', locked: false }); if (me) me.name = 'El Tronador'; } if (!me) return; me.sleep = false; me.parked = false; me.locked = false; me.health = Math.max(me.health, 900); me.fuel = 100; V.repair?.(me); me.position.set(q.x - Math.cos(h) * 4.2, ground(G, q.x, q.z), q.z + Math.sin(h) * 4.2); me.y = me.position.y; me.heading = h; me.velocity.set(0, 0, 0); me.speed = 0; for (const v of [...V.list]) if (v !== me && v.driver === 'ai' && hyp(v.position.x - q.x, v.position.z - q.z) < 60) V.remove(v); M._board(me);
    vic = proto(M, q.x, q.z, h, { driver: 'script', locked: true, color: '#1c2026' }); if (vic) { vic.name = 'El segundo Candela'; vic.arrowY = 2.4; const e = M._spawnPed(q.x + 2, q.z, { look: look(G, 'valcarcel'), health: 900 }); if (e) { N.seatPed(e, vic, -1) || M._drop(e); } } G.police?.clear?.(true); run.quiet = true; count = 3.99; calm = calm || V.trafficTarget; V.trafficTarget = calm * 0.4; go('salida');
  };
  const progress = (p, k) => { const i = clamp(k, 1, R.length - 1), a = R[i - 1], b = R[i], L = hyp(b.x - a.x, b.z - a.z) || 1; return len[i - 1] + clamp(((p.x - a.x) * (b.x - a.x) + (p.z - a.z) * (b.z - a.z)) / L, 0, L); };
  let mk = 1; const mine = () => { const p = me.position; while (mk < R.length - 1 && hyp(p.x - R[mk].x, p.z - R[mk].z) > hyp(p.x - R[mk + 1].x, p.z - R[mk + 1].z)) mk++; return progress(p, mk); };
  const lift = () => { // Gael warns him: the only thing nobody did for that engine
    if (cd > 0 || !G.input?.held?.('horn')) return; cd = 5; warn++; heat = Math.max(0, heat - 0.22); M._sayNow([pick3([['Gael', '¡Levanta el pie!', 1300], ['Víctor', '... Lo oigo. Lo oigo yo también.', 2200]], [['Gael', '¡El tercero, Víctor!', 1400], ['Víctor', 'Un poco más.', 1500]], [['Gael', '¡Te estoy avisando!', 1500], ['Víctor', 'Gracias. No lo había hecho nadie.', 2400]])[Math.min(warn, 3) - 1]].flat()); };
  const pick3 = (...a) => a;
  // the last bend: his car goes on without a sound and stops half over the edge
  const bend = () => { const b = I.bend, d = b.d < 60 ? b.d : 7, x = b.x + b.ox * d, z = b.z + b.oz * d; sea = [5, 9, 14, 18].some((k) => W.isWater(x + b.ox * k, z + b.oz * k)); edge = { x, z, y: ground(G, x, z), h: Math.atan2(b.ox, b.oz) + 0.3, fx: vic.position.x, fz: vic.position.z, fh: vic.heading, T: 0.9 + d / 22, cx: 0, cz: 0 }; for (const [k, o] of [[-9, 1.5], [9, 1.5], [-7, 4], [7, 4], [-12, 3], [12, 3], [0, 9]]) { edge.cx = x - b.ox * o + Math.sin(b.h) * k; edge.cz = z - b.oz * o + Math.cos(b.h) * k; if (![0, 3, 6].some((q) => { _p2.set(edge.cx, edge.y + 2, edge.cz); _p3.set(x + b.ox * q, edge.y + 1, z + b.oz * q).sub(_p2); const l = _p3.length(); return W.raycast?.(_p2, _p3.normalize(), l - 1.2); })) break; } }; // a place to watch the fall from with no tree in between
  const wreck = (u) => { const k = clamp(u, 0, 1), e = 1 - (1 - k) * (1 - k), x = lerp(edge.fx, edge.x, e), z = lerp(edge.fz, edge.z, e), h = edge.fh + wrapAngle(edge.h - edge.fh) * e, s = Math.sin(h) * 1.6, c = Math.cos(h) * 1.6, a = ground(G, x + s, z + c), b = ground(G, x - s, z - c); quieto(vic, x, k < 1 ? (a + b) / 2 : edge.y, z, h, Math.atan2(b - a, 3.2) * (1 - k * k)); };
  const hang = () => { const s = slip * slip; quieto(vic, edge.x + I.bend.ox * s * 1.7, edge.y - s * 0.25 + Math.sin(t * 2.3) * 0.015 * (1 + 4 * s), edge.z + I.bend.oz * s * 1.7, edge.h, 0.09 + s * 0.32 + Math.sin(t * 1.9) * 0.012 * (1 + 3 * s), Math.sin(t * 1.3) * 0.02); };
  const scene0 = (lines, then, cast) => { run.cam = 0; M._scene(lines, then, cast); };
  return {
    intro: [
      ['Olvido', 'Siéntese, Gael. Que van a quemarme el local.'],
      ['Gael', '¿Quién?'],
      ['Olvido', 'Aldana ha salido a las diez con su abogado. A las once Los Cromados han dejado de cobrar. Gente con gasolina y sin sueldo.'],
      ['Gael', '¿Y qué quieren de usted?'],
      ['Olvido', 'Mis libros. Treinta años de quién pagó, quién cobró y quién lloró en la mesa seis.'],
      ['Gael', 'Mándelos fuera.'],
      ['Olvido', 'Yo no mando cosas fuera. Yo contrato. Cuarenta mil. Y límpiese los pies.'],
    ],
    start() {
      run.quiet = true; const cp = run.from?.name;
      if (cp === 'La carretera del faro') { M._fadeTo(line, { hour: 21.6, title: 'LÍNEA ROJA', sub: 'La carretera del faro' }); return; }
      if (cp) { G.time.hour = 20.7; dark(); C.setLights('only'); M._goto(C.spot('floorFront')); arm(); P.heal?.(100); wait = 2; go('pausa'); return; }
      M._fadeTo(() => { dark(); C.setLights('only'); M._goto(C.spot('floorFront')); }, { hour: 20.4, title: 'LÍNEA ROJA', sub: 'La Medusa. Cerrado por inventario', then: () => { arm(); G.audio?.setClubTrack?.('club_grua'); wait = 5; go('pausa'); M._say([['Olvido', 'Desde la cabina le veo. He dejado solo los focos: ellos no conocen la pista y usted la fregó un verano.'], ['Gael', '¿Se acuerda de eso?'], ['Olvido', 'Me debe una fregona.']]); G.hud?.help?.('Usa la {barra} y las {cabinas} para cubrirte: los focos los ciegan a ellos', 6000); } });
    },
    update(dt) {
      t += dt; talk.tick(dt); cd -= dt; if (!stage || stage === 'fin' || stage === 'habla') return; if (edge) G.time.hour = 21.867; const pp = P.position;
      if (stage === 'pausa' || stage === 'oleada') {
        if (!C.inside && !G.interiors.busy) { off += dt; M.objective = '¡Vuelve a {La Medusa}!'; M.target = { x: C.outside.stop?.x ?? 367, z: C.outside.stop?.z ?? 678 }; if (off > 14) M._failStory('Has dejado a Doña Olvido sola con treinta años de papel'); return; } off = 0;
      }
      if (stage === 'pausa') {
        M.objective = wave ? `Respira. Vienen más · {${wave + 1}} de 3` : 'Se oyen motores. Ponte a {cubierto}'; M.target = null; M._arrowTargets = null; if ((wait -= dt) <= 0 && C.inside) start(wave);
      } else if (stage === 'oleada') {
        const live = foes.filter((p) => p.alive && !p.removed), torch = live.filter((p) => p.torch); let burning = 0;
        for (const p of torch) { if ((spark -= dt) <= 0) { spark = 0.09; M.burst.emit(p.position.x + 0.3, p.position.y + 1.7, p.position.z, 2, '#ff8a3d', 0.8, 1.6); } if (p.burning) burning++; else if (p.health < 60 && !p.gave) { p.gave = 1; p.controller = null; p.torch = false; M._hostile(p); M._say([['Cromado', '¡Vale, la suelto! ¡Que esto quema!', 1900]]); } }
        fire = clamp(fire + (burning ? burning * dt / 22 : -dt / 45), 0, 1); if (burning) { if (Math.random() < dt * 12) { const q = C.at(-11.6 + Math.random(), 7.8); M.burst.emit(q.x, q.y + 0.5, q.z, 4, '#ff6a3d', 1.6, 3.5); } talk.say('fuego', 'Olvido', ['Huelo a papel. Al pasillo de los camerinos, si es tan amable.', 'El año noventa y uno no tiene copia. Y en ése sale usted, en brazos.'], 6); }
        if (fire >= 1) { M._failStory('Los libros de Doña Olvido ya son humo. Mañana no ha pasado nada'); return; }
        M._arrowTargets = live; const first = torch[0] || live[0]; M.target = first?.position || null; M._goldTarget = torch[0] || null; M.objective = (torch.length ? '¡Para al de la {antorcha}! ' : 'Defiende la {pista} ') + `(${foes.length - live.length}/${foes.length})` + (fire > 0.02 ? ` · Libros ${M._bar(1 - fire, 5)}` : '');
        if (!live.length && t > 1) {
          M._goldTarget = null; M._arrowTargets = null; if (wave < 2) { wave++; wait = 6.5; go('pausa'); M._checkpoint(wave === 1 ? 'La segunda copa' : 'La última copa', { wave }); P.heal?.(45); arm(); M._sayNow([['Olvido', wave === 1 ? 'Hay un botiquín en la barra. Detrás del vermú, que es para lo mismo.' : 'Ahora entra Biela. Lleva subfusil y quince años de antigüedad. Beba agua.']]); return; }
          go('habla'); M.objective = ''; M.target = null; C.setFloor('ripple'); const call = () => M._later2(1.2, () => { G.audio?.play?.('phone', { volume: 0.7 }); M._scene([['Víctor', '¿Te pillo ocupado?'], ['Gael', 'Estaba despidiendo a tu gente.'], ['Víctor', 'Hice dos, Gael. Siempre hago dos.'], ['Gael', 'Se para a 8.200.'], ['Víctor', 'Eso dicen. Estoy en la puerta de tu taller. A las diez menos ocho quiero estar en la última curva.'], ['Gael', '¿Para qué?'], ['Víctor', 'Para saber si fue ella o fui yo. Trae el de tu padre, que hace ruido.']], () => { M._checkpoint('La carretera del faro', {}); M._fadeTo(line, { hour: 21.6, title: 'LÍNEA ROJA', sub: 'La carretera del faro' }); }); });
          if (B.dalia) { const q = C.spots.tunnel; dal = C.spawn([q[0], q[1], 0, q[3] || 0], { arch: 'casual', look: look(G, 'dalia'), idle: 'armsCrossed' }); if (dal) { run.peds.push(dal); dal.missionPed = true; N.faceTo?.(dal, pp.x, pp.z); } M._scene([['Cromo', 'He mandado a casa a los otros nueve.'], ['Gael', '¿Con qué?'], ['Cromo', 'Con la verdad. No les ha gustado, pero cabía en una frase.'], ['Gael', '¿Y Víctor?'], ['Cromo', 'Víctor me ha pedido que le revisara un coche. Le he dicho que no lo saque.']], call, { Cromo: dal }); } else M._scene([['Olvido', 'Cincuenta y ocho años y aún me tiembla la mano al apagar los focos.'], ['Gael', '¿Está usted bien?'], ['Olvido', 'Estoy en números rojos de moqueta. Le llaman.']], call);
        }
      } else if (stage === 'salida') {
        if (!M._vehOk(me) || !vic) { M._failStory('El Tronador no ha llegado a la línea'); return; } const c0 = Math.ceil(count); count -= dt; me.ctrl.accel = 0; me.velocity.set(0, 0, 0); me.speed = 0; M.target = null; M._goldTarget = vic; M.objective = count > 0 ? `Víctor ha bajado la ventanilla · {${Math.ceil(count)}}` : ''; if (Math.ceil(count) !== c0) G.audio?.play?.('beep', { volume: 0.5, pitch: count > 0 ? 1 : 1.5 }); if (t < 0.2) M._sayOnce('va', [['Víctor', '¿Has comido?', 1500], ['Gael', 'Sí.', 1000]]);
        if (count <= 0) { ear.start('candela', 2); rail(G, vic, R, (c, k) => { const d = progress(c.position, k), m = mine(), gap = d - m, u = d / tot; return stage !== 'duelo' ? 0 : u > 0.82 ? 46 : clamp(33 + (gap < 8 ? (8 - gap) * 0.7 : -(gap - 8) * 0.28), gap > 95 ? 9 : 15, 46); }); mk = 1; go('duelo'); G.hud?.help?.(`No le ganes: {no lo pierdas}. Con {${M._k('claxon')}} le avisas cuando el tercero se calla`, 8000); }
      } else if (stage === 'duelo') {
        if (!M._vehOk(me)) { M._failStory('El Tronador ha avisado tres veces. Tú, no'); return; } if (!M._playerIn(me)) { off += dt; M.objective = 'Vuelve al {Tronador}'; M.target = me.position; if (off > 9) M._failStory('Víctor ha llegado solo a la última curva'); return; } off = 0; vic.health = 1000;
        const d = progress(vic.position, vic.k), m = mine(), gap = d - m, u = d / tot; G.time.hour = 21.6 + 0.267 * clamp(u, 0, 1); const dist = hyp(vic.position.x - me.position.x, vic.position.z - me.position.z); heat = clamp(Math.max(heat, 0.25 + u * 0.25) + dt * (0.012 + 0.05 * u) * (Math.abs(vic.speed) > 24 ? 1 : -1), 0, u > 0.93 ? 1 : 0.93); lift(); const w = clamp((heat - 0.45) * 1.8, 0, 1); ear.set(vic.position, 3200 + Math.abs(vic.speed) * 118, w * (0.55 + 0.45 * Math.sin(t * (3 + 4 * heat))), 1.3, 14, 240);
        M.target = vic.position; M._goldTarget = vic; M.objective = `${dist > 95 ? '{Se te va}' : gap < -30 ? 'Vas {delante}: él te sigue' : 'Sigue a {Víctor}'} · Su tercer pistón ${M._bar(heat, 6)}` + (heat > 0.6 ? ` · {${M._k('claxon')}}: avísale` : ''); lost = dist > 170 ? lost + dt : 0; if (lost > 6) { M._failStory('Le has perdido. Y a ése no se le oye'); return; }
        const L = PALABRAS(B); if (said < L.length && u >= L[said][0]) { M._say(L[said][1]); said++; }
        if (hyp(vic.position.x - I.bend.x, vic.position.z - I.bend.z) < 15 || vic.done) { go('silencio'); letGo(vic); vic.driver = null; callar(vic); ear.stop(); vic.lightsOn = true; G.audio?.duckMusic?.(0, 12); G.hud?.clearSubtitles?.(); bend(); M._goldTarget = null; M.objective = ''; }
      } else if (stage === 'silencio') { // nothing breaks. It only stops sounding
        run.cam = t < 4 ? 1 : 0; const b = I.bend; wreck((t - 0.4) / edge.T); if (t < 4) cine(G, _p2.set(edge.x - b.ox * 3.5 - Math.sin(b.h) * 12.5, edge.y + 3.4, edge.z - b.oz * 3.5 - Math.cos(b.h) * 12.5), _p3.set(vic.position.x, vic.position.y + 0.7, vic.position.z), 44, t < 0.1); if (t > edge.T + 0.3 && !gone) { gone = 1; G.audio?.play?.('crash', { volume: 0.8, position: vic.position }); G.cameraRig?.shake?.(0.35, 0.5); M.burst.emit(vic.position.x, vic.position.y + 0.6, vic.position.z, 40, '#ffd9a0', 4, 3); }
        if (P.vehicle === me && t < 4) { me.ctrl.brake = 1; me.velocity.multiplyScalar(Math.exp(-3 * dt)); me.speed *= Math.exp(-3 * dt); } if (t > 4) { G.cameraRig?.clearCinematic?.(); G.cameraRig?.snapBehind?.(); if (hyp(me.position.x - vic.position.x, me.position.z - vic.position.z) > 60) { const q = I.road[Math.max(0, b.i - 2)]; me.position.set(q.x, ground(G, q.x, q.z), q.z); me.y = me.position.y; me.heading = b.h; } slip = 0; go('borde'); M._say([['Gael', 'Víctor.', 1300]]); }
      } else if (stage === 'borde') {
        const T = 26 + (warn >= 2 ? 9 : 0), q = { x: vic.position.x - Math.sin(vic.heading) * 0.4 + Math.cos(vic.heading) * 1.7, z: vic.position.z - Math.cos(vic.heading) * 0.4 - Math.sin(vic.heading) * 1.7 }, d = hyp(pp.x - q.x, pp.z - q.z), on = d < 2.6 && !P.vehicle && G.input?.held?.('interact'); if (!on) slip = Math.min(1, slip + dt / T); else slip = Math.min(1, slip + dt / T * 0.35); hang(); if ((spark -= dt) < 0) { spark = 0.12; V.smoke?.spawn(vic.position.x + Math.sin(vic.heading) * 1.5, vic.position.y + 0.9, vic.position.z + Math.cos(vic.heading) * 1.5, 0, 1.1, 0, 2.6, 0.4, 2.0, 0.4, 0.4, 0.4, 0.4, 0.6, 0.6, 0.6, -0.4, 0.6); if (Math.random() < 0.12 + slip * 0.3) G.audio?.play?.('creak', { position: vic.position, volume: 0.5 + slip * 0.5, pitch: 0.7 }); }
        M.target = q; pull = clamp(pull + (on ? dt / 3.4 : -dt / 5), 0, 1); M.objective = (P.vehicle ? 'Baja del {coche}' : d < 2.6 ? `Mantén {${M._k('usar')}} para sacarle · ${M._bar(pull, 6)}` : 'La puerta no se abre. El motor no suena. {Decide}') + ` · Cede ${M._bar(slip, 6)}`; if (d < 2.6 && !P.vehicle) M._sayOnce('b1', [['Víctor', '¿Ha llegado, Gael?', 2000], ['Gael', 'Dame el brazo.', 1500]]); if (warn >= 2 && t > 1.5) M._sayOnce('b2', [['Víctor', 'Me he soltado el cinturón antes de la curva. Te oí.', 3200]]);
        if (pull >= 1) { out(true); return; } if (slip >= 1 || t > 4 && !P.vehicle && d > 42 || P.vehicle && d > 80) { out(false); }
      } else if (stage === 'cae') {
        const g = 5.2 * t * t, k = Math.min(1, t / 1.6); quieto(vic, edge.x + I.bend.ox * (1.7 + t * 4.4), Math.max(sea ? -4 : edge.y - 0.2, edge.y - (sea ? g : 0)), edge.z + I.bend.oz * (1.7 + t * 4.4), edge.h, 0.4 + k * 0.8, 0); if (!gone && (sea ? vic.position.y < 0.1 : t > 0.5)) { gone = 1; G.audio?.play?.(sea ? 'splash' : 'explosion', { volume: 1, position: vic.position }); M.burst.emit(vic.position.x, Math.max(0.3, vic.position.y), vic.position.z, 70, sea ? '#dff3ff' : '#ff9a3d', 5, 8); if (!sea) { flames = [0, 1, 2, 3, 4].map((i) => ({ x: vic.position.x + Math.sin(i * 1.3) * 0.9, y: edge.y + 0.3, z: vic.position.z + Math.cos(i * 1.3) * 0.9, s: 1.9 + (i % 2) * 0.6, k: 1 })); F.set(flames); F.roar(0.6, vic.position); } }
        run.cam = 1; cine(G, _p2.set(edge.cx, Math.max(edge.y, ground(G, edge.cx, edge.cz)) + 3, edge.cz), _p3.set(vic.position.x, Math.max(0, vic.position.y) + 0.4, vic.position.z), 46, t < 0.05); if (t > 3.8) { if (sea) V.remove(vic); after(); }
      }
    },
    cleanup() {
      ear.stop(); F.clear(); K.clear(); if (calm) V.trafficTarget = calm; M._goldTarget = null; M._arrowTargets = null; ver(G, true); for (const p of run.peds) if (p && !p.removed) M._drop(p); G.audio?.setClubTrack?.('medusa'); C.reset(); if (vic && !vic.removed) V.remove(vic);
    },
  };
  function out(saved) {
    if (vped !== null) return; vped = 0; if (G.vida?.flags) G.vida.flags.victor = saved ? 'saca' : 'motor'; M.objective = ''; M.target = null; run.saved = saved; gone = 0; for (const p of run.peds) if (p?.seat && p.inVehicle === vic) M._drop(p);
    if (!saved) { go('cae'); return; }
    feel(G, 'valcarcel', 3); go('habla'); M._fade?.(1, 0.25); M._later2(0.35, () => { const b = I.bend, x = edge.x - b.ox * 5, z = edge.z - b.oz * 5, y = ground(G, x, z); vped = M._spawnPed(x, z, { y, look: look(G, 'valcarcel'), arch: 'business', idle: 'crouch', heading: Math.atan2(-b.ox, -b.oz), health: 900 }); if (vped) { vped.controller = () => {}; } M._goto({ x: x - b.ox * 1.7 + Math.sin(b.h) * 0.8, z: z - b.oz * 1.7 + Math.cos(b.h) * 0.8, y, heading: Math.atan2(b.ox, b.oz) }); M._fade?.(0, 0.4); go('cae'); });
  }
  function after() {
    go('habla'); run.cam = 0; G.cameraRig?.clearCinematic?.(); F.roar(0); if (run.saved) scene0([['Víctor', 'Ocho mil doscientas.'], ['Gael', 'Ya lo sé.'], ['Víctor', '¿Cómo lo sabes?'], ['Gael', 'Porque he dejado de oírte.'], ['Víctor', '... ¿Le dio tiempo a asustarse?', 2800], ['Gael', 'No.'], ['Víctor', 'Seis años y nadie me lo había querido decir.']], close, { 'Víctor': vped });
    else scene0([['Gael', 'Te he avisado.', 2200], ['Gael', '...', 1800], ['Gael', '(La puerta estaba abierta. Por dentro.)', 3600]], close);
  }
  function close() { // the tow truck comes up the hill; the two of them have a sentence pending
    let ber = null, na = null; M._fadeTo(() => {
      const b = I.bend, s = Math.sin(b.h), c = Math.cos(b.h), x = b.x - s * 4, z = b.z - c * 4, y = ground(G, x, z); G.time.hour = 22.2; for (const p of [...run.peds]) if (p && !p.removed) M._drop(p); F.clear(); const q = I.road[Math.max(0, b.i - 1)], v = M._spawnVeh('pickup', q.x - s * 6, q.z - c * 6, b.h, { color: '#c8322b', parked: true, locked: true }); if (v) { v.name = 'Grúas Ferrer'; v.lightsOn = true; } if (me && !me.removed) { if (P.vehicle) P.exitVehicle?.(true); me.position.set(x + Math.cos(b.h) * 3.2, y, z - Math.sin(b.h) * 3.2); me.y = me.position.y; me.heading = b.h; me.velocity.set(0, 0, 0); me.speed = 0; }
      ber = M._spawnPed(x + s * 2.6 + Math.cos(b.h) * 1.1, z + c * 2.6 - Math.sin(b.h) * 1.1, { y, arch: 'worker', look: look(G, 'tito'), idle: 'armsCrossed', heading: b.h + PI, health: 900 }); na = M._spawnPed(x + s * 2.4 - Math.cos(b.h) * 1.3, z + c * 2.4 + Math.sin(b.h) * 1.3, { y, arch: 'worker', look: look(G, 'marisol'), idle: 'stand', heading: b.h + PI, health: 900 }); for (const p of [ber, na]) if (p) p.controller = () => {}; M._goto({ x, z, y, heading: b.h });
    }, { hold: 0.8, then: () => M._scene([
      ['Nadia', 'Se te oía desde el puente.'],
      ['Gael', 'Es el coche.'],
      ['Nadia', 'No. El coche no decía «Víctor».'],
      ['Berta', 'Al Tronador le has quemado la junta.'],
      ['Gael', 'Ha avisado tres veces.'],
      ['Berta', 'Mañana a las ocho. Trae las manos limpias.'],
      ['Gael', 'Berta. Cerrado y frío.'],
      ['Berta', '... Cerrado y frío, niño.', 2600],
    ], () => { go('fin'); feel(G, 'tito', 2); M._passStory(run.def.reward, [], `Línea roja · +${formatMoney(run.def.reward)}`); }, { Berta: ber, Nadia: na }) });
  }
}
// ------------------------------------------------------------------------------------------------ Al otro lado
// A thermos, the people who are left, and the sun. What each of them says is what the player has done.
function solrojo(M, run) {
  const G = M.G, S = G.story4, W = G.world, V = G.vehicles, N = G.npcs, P = G.player, K = G.story2.kit, H = S.home, I = isla(G), F = flags(G), Y = ground(G, H.x, H.z), L = I.light, E0 = { v: [], p: [] };
  let stage = '', t = 0, car = null, nad = null, papa = null, asked = false, hold = 0, cups = 0, all = [], stopT = 0; const go = (s) => { stage = run.stage = s; t = 0; };
  const D = isla(G).bend, out = Math.atan2(L.x - H.x, L.z - H.z), east = HP;                        // the sun of this city rises over the sea, to the east
  /** What everybody says when the cup is in his hand. Two lines at most: it is six in the morning. */
  const GENTE = [
    ['tito', 'Berta', 'worker', () => [['Berta', '¿Esto es café?'], ['Gael', 'Es lo que había.'], ['Berta', F.padre === 'perdona' ? 'Tu padre lo hacía peor. No se lo digas, que me está oyendo.' : 'Tu padre lleva mirándote desde que has aparcado. Yo sólo digo dónde mira.']]],
    ['chispa', 'Sami', 'casual', () => [['Sami', 'Estoy emitiendo. En directo. Un amanecer por la radio.'], ['Gael', '¿Y qué se oye?'], ['Sami', 'Nada. Tengo más gente que nunca.']]],
    ['perla', 'Olvido', 'business', () => [['Olvido', 'La última vez que vi salir el sol, venía de cerrar. Es la primera que vengo a posta.'], ['Gael', '¿Y qué tal?'], ['Olvido', 'Le falta orquesta. Apúntemelo: le debo un café.']]],
    ['baldo', 'Prat', 'elder', () => [['Prat', 'Viento del este, tres nudos, techo ilimitado. Y yo, en tierra, con una taza.'], ['Gael', 'Le queda bien, comandante.'], ['Prat', 'No se acostumbre. A las ocho despego.']]],
    ['norma', 'Irene', 'casual', () => [['Irene', F.norma === 'gana' ? 'He vuelto a medir la tercera curva. Once metros. Sigo sin saber cómo.' : 'Te gané por once metros. Lo digo porque nadie lo ha preguntado.'], ['Gael', '¿Azúcar?'], ['Irene', 'Me quita tiempo.']]],
    ['ruiz', 'Pons', 'worker', () => [['Pons', F.lonja === 'ruiz' ? 'He quemado la libreta nueve. En la barbacoa, con sardinas. No me ha sabido a nada.' : 'La comisaria tiene mis libretas. Dice que escribo muy claro. Es lo peor que me han dicho.'], ['Gael', '¿Solo o con leche?'], ['Pons', 'Sin apuntar.']]],
    ...(F.dalia ? [['dalia', 'Cromo', 'casual', () => [['Cromo', F.elena === 'verdad' ? 'Hoy he subido por la curva. No había subido desde entonces.' : 'Al final me lo contó el informe. La página tres. Lo habría preferido de ti.'], ['Gael', F.elena === 'verdad' ? '¿Y?' : 'Ya.'], ['Cromo', F.elena === 'verdad' ? 'Y es una curva. Dame ese café.' : 'Pero me lo tomo.']]]] : []),
  ];
  const put = () => { // round the foot of the lighthouse, each one where he would stand
    all = GENTE.map(([key, name, arch, say], i) => { const a = east + (i - (GENTE.length - 1) / 2) * 0.62, r = 6 + (i % 3) * 1.5, q = M._findSpot(H.x + Math.sin(a) * r, H.z + Math.cos(a) * r, (x, z) => !W.isWater(x, z) && M._free(x, z, 0.7) && all.every?.((c) => hyp(c.p.position.x - x, c.p.position.z - z) > 1.7) !== false, 14), p = M._spawnPed(q.x, q.z, { y: ground(G, q.x, q.z), arch, look: look(G, key), heading: east + (i % 2 ? 0.5 : -0.4), idle: ['armsCrossed', 'phone', 'stand', 'look', 'armsCrossed', 'hang', 'stand'][i % 7], health: 900 }); if (!p) return null; p.controller = () => {}; p.arrowY = 2.4; return { p, name, say, done: false }; }).filter(Boolean);
    const q = M._findSpot(H.x + 3, H.z - 2.4, (x, z) => !W.isWater(x, z) && M._free(x, z, 0.7), 10); papa = M._spawnPed(q.x, q.z, { y: ground(G, q.x, q.z), arch: 'elder', look: look(G, 'celso'), heading: east, idle: 'stand', health: 900 }); if (papa) { papa.controller = () => {}; papa.arrowY = 2.4; }
  };
  const arrive = () => { if (!all.length) put(); if (car && !car.removed) { if (P.vehicle) P.exitVehicle?.(true); const b = roadside(G, H); car.position.set(b.x, ground(G, b.x, b.z), b.z); car.y = car.position.y; car.velocity.set(0, 0, 0); car.speed = 0; } if (!nad || nad.removed) nad = M._spawnPed(H.x - 1.4, H.z + 3.2, { y: Y, arch: 'worker', look: look(G, 'marisol'), health: 900 }); else { M._drop(nad); nad = M._spawnPed(H.x - 1.4, H.z + 3.2, { y: Y, arch: 'worker', look: look(G, 'marisol'), health: 900 }); } if (nad) { nad.controller = () => {}; M._pose(nad, 'cheer'); M._later2(1.2, () => nad && !nad.removed && M._pose(nad, 'stand')); } M._goto({ x: H.x - 3.2, z: H.z + 1.6, y: ground(G, H.x - 3.2, H.z + 1.6), heading: east }); };
  const coche = () => { const R = I.road, a = R[1] || R[0], b = R[2] || R[1]; car = M._tronador?.() || M._spawnVeh('muscle', a.x, a.z, 0, { color: '#b3122e', locked: false }); if (!car) { arrive(); go('cafe'); return; } const h = Math.atan2(b.x - a.x, b.z - a.z); if (P.vehicle) P.exitVehicle?.(true); car.locked = false; car.parked = false; car.sleep = false; car.fuel = 100; car.health = Math.max(car.health, 800); car.position.set(a.x + Math.cos(h) * 2.8, ground(G, a.x, a.z), a.z - Math.sin(h) * 2.8); car.y = car.position.y; car.heading = h; car.velocity.set(0, 0, 0); car.speed = 0; M._board(car); nad = M._spawnPed(a.x, a.z, { look: look(G, 'marisol'), health: 900 }); if (nad) { N.seatPed?.(nad, car, 0) || N.seatPed?.(nad, car, 1); nad.arrowY = 0; } go('sube'); };
  return {
    intro: [
      ['Nadia', 'Son las cinco de la mañana.'],
      ['Gael', 'Quiero enseñarte una cosa.'],
      ['Nadia', '¿Se rompe si duermo dos horas?'],
      ['Gael', 'Sale.'],
      ['Nadia', '... ¿Has hecho café?'],
      ['Gael', 'Tres termos.'],
      ['Nadia', '¿Tres?'],
      ['Gael', 'Vamos a ser unos cuantos.'],
    ],
    start() {
      run.quiet = true; const c = run.from?.name; if (c === 'Tres termos') { M._fadeTo(() => { G.interiors?.forceExit?.(); G.time.hour = 5.55; put(); arrive(); go('cafe'); }, {}); return; }
      M._fadeTo(() => { G.interiors?.forceExit?.(); G.gfx?.setWeather?.('clear', { seconds: 900 }); coche(); }, { hour: 5.2, title: 'AL OTRO LADO', sub: F.final === 'marcha' ? 'El barco sale a las nueve' : 'Isla Candela, antes que nadie' });
    },
    update(dt) {
      t += dt; if (!stage || stage === 'fin' || stage === 'habla') return; const p = M._ppos();
      if (stage === 'sube') { // slowly, for once
        if (!M._vehOk(car)) { M._failStory('El Tronador no ha visto amanecer'); return; } if (G.time.hour > 5.5) G.time.hour = 5.5; if (!M._playerIn(car)) { M.objective = 'Vuelve al {Tronador}'; M.target = car.position; return; } M.objective = 'Sube a {la última curva}'; M.target = D;
        if (t > 1.5) M._sayOnce('a', F.final === 'marcha' ? [['Nadia', '¿Llevas las llaves del local?'], ['Gael', 'Las tienes tú.'], ['Nadia', 'Ya. Quería oírtelo.']] : [['Nadia', 'Vas a treinta.'], ['Gael', 'Se ve mejor.'], ['Nadia', 'Es de noche, Montero.']]); if (t > 16) M._sayOnce('b', [['Nadia', '¿Tú sabes que te conozco desde los siete años y no me habías despertado nunca?'], ['Gael', 'Mandaba postales.'], ['Nadia', 'Con el matasellos al revés.']]);
        if (M._goal({ x: D.x, z: D.z, y: ground(G, D.x, D.z) }, { r: 9 }) && Math.abs(car.speed) < 2.5) { go('curva'); M._hideCps(); M._say([['Nadia', 'Aquí no sale el sol.', 1700], ['Gael', 'Aquí es un momento.', 1900]]); K.put('recuerdo', D.x + D.ox * 6.4, ground(G, D.x + D.ox * 6.4, D.z + D.oz * 6.4), D.z + D.oz * 6.4, Math.atan2(-D.ox, -D.oz)); }
      } else if (stage === 'curva') { // the last bend: he leaves the piston on the wall, next to a photograph
        const q = { x: D.x + D.ox * 5.4, z: D.z + D.oz * 5.4 }, d = hyp(p.x - q.x, p.z - q.z); M.target = q; M._cp(0, q.x, q.z, '#ffb38a', 1.0, ground(G, q.x, q.z)); if (P.vehicle) { M.objective = 'Baja del {coche}'; return; } if (d > 2) { M.objective = 'Acércate al {borde}'; return; } const on = G.input?.held?.('interact'); hold = clamp(hold + (on ? dt / 2.2 : -dt / 3), 0, 1); M.objective = `Mantén {${M._k('usar')}} para dejar el pistón · ${M._bar(hold, 6)}`;
        if (hold >= 1) { hold = 0; go('habla'); M._hideCps(); M.objective = ''; G.audio?.play?.('clunk', { volume: 0.3, pitch: 1.8 }); G.audio?.duckMusic?.(0.2, 8); M._later2(2.6, () => M._scene([['Nadia', '¿Era suyo?'], ['Gael', 'Era nuestro. El número está bien. Lo de alrededor, no.'], ...(F.victor === 'saca' ? [['Nadia', 'Víctor ha mandado flores. Desde el juzgado. Son las blancas.']] : [['Nadia', 'Las blancas no sé quién las trae. Hay unas nuevas cada lunes.']]), ['Gael', 'Vamos. Que se enfría.']], () => { M._checkpoint('Tres termos', {}); M._fadeTo(() => { G.time.hour = 5.55; arrive(); go('cafe'); }, { then: () => G.hud?.help?.('Reparte el {café}. Al último, a tu padre', 5000) }); })); }
      } else if (stage === 'cafe') {
        if (G.time.hour > 5.95) G.time.hour = 5.95; const left = all.filter((q) => !q.done && !q.p.removed); M._arrowTargets = left.length ? left.map((q) => q.p) : papa ? [papa] : null; let b = null, bd = 2.3; for (const q of left) { const d = hyp(q.p.position.x - p.x, q.p.position.z - p.z); if (d < bd) { bd = d; b = q; } } const dp = papa ? hyp(papa.position.x - p.x, papa.position.z - p.z) : 9;
        M.target = left[0]?.p.position || papa?.position || null; if (b) { M.objective = `Mantén {${M._k('usar')}}: café para {${b.name}}`; if (G.input?.held?.('interact')) { hold += dt / 0.7; if (hold >= 1) { hold = 0; b.done = true; cups++; N.faceTo?.(b.p, p.x, p.z); M._pose(b.p, 'drink', p); G.audio?.play?.('pickup', { volume: 0.4, pitch: 0.8 }); M._sayNow(b.say()); } } else hold = 0; }
        else if (dp < 2.4 && (!left.length || cups > 2)) { M.objective = `Mantén {${M._k('usar')}}: café para {tu padre}`; if (G.input?.held?.('interact')) { hold += dt / 0.7; if (hold >= 1) { hold = 0; porque(); } } else hold = 0; } else { hold = 0; M.objective = left.length ? `Reparte el {café} · ${cups} de ${all.length + 1}` : 'Queda una taza. Es la de {tu padre}'; }
      } else if (stage === 'sol') {
        run.cam = 1; G.time.hour = damp(G.time.hour, 6.72, 0.42, dt); const a = east, u = clamp(t / 16, 0, 1); cine(G, _p2.set(P.position.x - Math.sin(a) * lerp(4.4, 5.6, u) + 1.1, Y + lerp(1.5, 1.95, u), P.position.z - Math.cos(a) * 4.4 + lerp(1.7, 2.2, u)), _p3.set(P.position.x + 30, Y + 1.9 + u * 1.2, P.position.z - 5), 46, t < 0.1); M.objective = ''; if ((stopT += dt) > 5.5 && !asked) { asked = true; preguntar(); }
      }
    },
    cleanup() { M._askClose?.(); M._arrowTargets = null; P.setPose?.(null); ver(G, true); K.clear(); clean(); if (nad && !nad.removed) M._drop(nad); if (papa && !papa.removed) M._drop(papa); },
  };
  // the answer to a question somebody asked six years ago on this road
  function porque() {
    go('habla'); M._arrowTargets = null; M.objective = ''; N.faceTo?.(papa, P.position.x, P.position.z); M._scene([
      ['Gael', 'Me debes un porqué.'],
      ['Julián', 'El tercer pistón va más caliente que los otros. Le faltan dos décimas de pared. Lo vi una semana antes.'],
      ['Gael', '¿Y por qué no lo pusiste en el plano?'],
      ['Julián', 'Porque era un error mío. Y «no» se escribe más deprisa.'],
      ['Gael', '... ¿Ya está?', 2200],
      ['Julián', 'Ya está. Seis años, y cabe en una taza.'],
      ['Gael', F.padre === 'perdona' ? 'Dos décimas.' : 'Tenías que habérmelo dicho.'],
      ['Julián', F.padre === 'perdona' ? 'Dos décimas, hijo.' : 'Sí.'],
    ], () => { feel(G, 'celso', 1); const [x, z] = vista(), y = ground(G, x, z); M._fadeTo(() => { for (const q of all) if (q.p && !q.p.removed && q.p.position.x > x - 3 && Math.abs(q.p.position.z - z) < 3.4) q.p.position.z = z + (q.p.position.z < z ? -4.2 : 4.2); M._goto({ x, z, y, heading: east }); K.put('caja', x, y - 0.02, z, 0.2)?.scale.set(0.62, 0.55, 0.62); P.setPose?.('sitCup', { hold: true, seat: 0.44 }); papa.position.set(x + 0.05, ground(G, x, z - 1.1), z - 1.1); papa.heading = east; M._pose(papa, 'look'); if (nad && !nad.removed) { nad.position.set(x - 0.1, ground(G, x, z + 1.0), z + 1.0); nad.heading = east; M._pose(nad, 'stand'); } go('sol'); }, { hold: 0.2 }); }, { 'Julián': papa });
  }
  /** Where the three of them sit: the first place with nothing standing between them and the sun. */
  function vista() {
    for (const [a, b] of [[3.2, -1.2], [4.5, 2.6], [4.5, -4], [6.5, 0], [7, 5], [7, -6], [9, 2]]) { const x = H.x + a, z = H.z + b, y = ground(G, x, z); if (!M._free(x, z, 0.9) || W.isWater(x, z) || W.lamps?.some((l) => l.x > x - 3 && l.x < x + 15 && Math.abs(l.z - z) < 2.4)) continue; if (![-1.6, 0, 1.6].some((q) => W.raycast?.(_p2.set(x + 0.8, y + 1.9, z + q), _p3.set(1, 0.05, -0.1).normalize(), 40))) return [x, z]; }
    return [H.x + 3.2, H.z - 1.2];
  }
  function preguntar() {
    M._ask({ who: 'Nadia', text: '«¿Y ahora qué, Montero?»', options: [{ id: 'motor', label: 'Hacerlo bien. Con las dos décimas.', sub: 'El Candela, otra vez' }, { id: 'taller', label: 'Abrir a las ocho.', sub: 'Y cerrar a las ocho' }, { id: 'cafe', label: 'Ahora, otro café.', sub: 'Nada más' }], onPick: (o) => {
      const id = (o && o.id) || o || 'cafe'; F.epilogo = id; go('fin'); run.cam = 1;
      M._scene([...({ motor: [['Julián', '¿Hasta cuántas vueltas?'], ['Gael', 'Hasta las que ponga en el plano. Y al lado, el porqué.']], taller: [['Nadia', '¿A las ocho de cerrar o a las ocho de Berta?'], ['Gael', 'Berta cierra cuando se aburre.']], cafe: [['Nadia', 'Por fin alguien con un plan.'], ['Julián', 'Queda uno. Está frío.']] })[id], ...(F.final === 'marcha' ? [['Nadia', 'Tu barco sale a las nueve.'], ['Gael', 'Y vuelve el veinte. Te lo he apuntado.']] : []), ['Gael', 'Escucha.'], ['Nadia', 'No oigo nada.'], ['Gael', 'Ya.']], () => { run.cam = 0; G.cameraRig?.clearCinematic?.(); M._credits(cards(), () => M._fadeTo(() => { clean(); G.time.hour = 7.1; for (const q of [...run.peds]) if (q && !q.removed) M._drop(q); M._goto({ x: H.x + 2, z: H.z + 2, y: Y, heading: east }); ver(G, true); }, { then: () => M._passStory(run.def.reward, [['Nadia', '¿Quién recoge las tazas?'], ['Gael', 'El que las trajo.']], `Al otro lado · +${formatMoney(run.def.reward)}`, { title: 'FIN DE LA HISTORIA' }) })); }, null);
    } });
  }
  // ---- the last pictures: where everybody is, some time later
  function clean() { for (const p of E0.p) if (p && !p.removed) M._drop(p); E0.p.length = 0; for (const v of E0.v) if (v && !v.removed) V.remove(v); E0.v.length = 0; }
  /** Nobody who is not in the picture stands in it: strangers within rp metres and traffic within rv go away. */
  function sola(x, z, rp, rv) {
    const N = G.npcs.list; for (let i = N.length - 1; i >= 0; i--) { const p = N[i]; if (p && !p.removed && !E0.p.includes(p) && !run.peds.includes(p) && hyp(p.position.x - x, p.position.z - z) < rp) M._drop(p); }
    for (let i = V.list.length - 1; i >= 0; i--) { const v = V.list[i]; if (v.driver === 'ai' && !v.missionCar && !E0.v.includes(v) && hyp(v.position.x - x, v.position.z - z) < rv) V.remove(v); }
  }
  function cards() {
    const g = W.places.garage, C = G.club, at = (x, z, hour) => { clean(); K.clear(); ver(G, false); P.setPose?.(null); P.teleport(x, ground(G, x, z), z, 0); P.velocity.set(0, 0, 0); G.time.hour = hour; sola(x, z, 18, 85); };
    const man = (x, z, h, idle, key, o = {}) => { const p = M._spawnPed(x, z, { heading: h, idle, y: ground(G, x, z), look: look(G, key), ...o }); if (p) { p.heading = h; p.controller = () => {}; E0.p.push(p); } return p; };
    // a shot is drawn from a point, a direction and two numbers, so that it holds wherever the place is
    const shot = (o, h, d0, d1, up = 1.5, side = 0.9, fov = 44) => (tt, dt, snap) => { const u = clamp(tt / 5, 0, 1), k = u * u * (3 - 2 * u), d = lerp(d0, d1, k), y = ground(G, o.x, o.z), s = Math.sin(h), c = Math.cos(h); G.combat?.glowLight?.(_p0.set(o.x + s * 3.4 + c * 1.6, y + 2.6, o.z + c * 3.4 - s * 1.6), 0xffe2bd, (W.sunDir?.y ?? 1) > 0.05 ? 42 : 13, 11); cine(G, _p2.set(o.x + s * d + c * lerp(side, -side * 0.4, k), y + lerp(up, up * 1.15, k), o.z + c * d - s * lerp(side, -side * 0.4, k)), _p3.set(o.x - c * 0.5, y + 1.25, o.z + s * 0.5), fov, snap); };
    const front = (p, d = 4) => { const r = roadside(G, p), h = Math.atan2(r.x - p.x, r.z - p.z), q = M._findSpot(p.x + Math.sin(h) * d, p.z + Math.cos(h) * d, (x, z) => M._free(x, z, 0.9), 16); return { x: q.x, z: q.z, h }; };
    const gq = front(g), ps = front(W.places.policeStation), hd = front(W.places.hospital || g), st = C.outside?.stop || W.places.club || g, cl = front({ x: st.x, z: st.z }, 2), vl = isla(G), ha = front(W.places.port || W.places.marina || g), bnd = { x: D.x + D.ox * 5.6, z: D.z + D.oz * 5.6 }, gar = { x: gq.x - Math.cos(gq.h) * 1.6, z: gq.z + Math.sin(gq.h) * 1.6 };
    const one = (title, sub, q, hour, fn, o = {}) => ({ title, sub, enter: () => { at(q.x + Math.sin(q.h) * 9, q.z + Math.cos(q.h) * 9, hour); fn(q); }, shot: shot(q, q.h + (o.turn || 0), o.a ?? 5.4, o.b ?? 4.2, o.up, o.side, o.fov), ...(o.dur ? { dur: o.dur } : {}) });
    const L2 = (p, k) => ({ x: p.x + Math.cos(p.h) * k, z: p.z - Math.sin(p.h) * k });
    return [
      { title: 'SOL ROJO', sub: 'Línea roja', dur: 6, enter: () => { for (const p of [...run.peds]) if (p && !p.removed) M._drop(p); at(vl.faro.x, vl.faro.z, 6.75); }, shot: (tt, dt, snap) => { const u = clamp(tt / 6, 0, 1), T = W.lightTop || L; cine(G, _p2.set(T.x - 46 + u * 8, (T.y || 24) + 10 + u * 4, T.z + 40 - u * 10), _p3.set(T.x + 30, (T.y || 24) - 4, T.z - 6), 48, snap); } },
      one('BERTA QUINTANA', F.padre === 'perdona' ? 'Tiene un socio los jueves. Le ha vuelto a colgar la chaqueta donde estaba' : 'Guarda una silla libre los jueves. No ha dicho para quién', gq, 8.4, (q) => { man(q.x, q.z, q.h, 'armsCrossed', 'tito', { arch: 'worker' }); if (F.padre === 'perdona') { const k = L2(q, 1.5); man(k.x, k.z, q.h - 0.4, 'look', 'celso', { arch: 'elder' }); } }),
      one('DOÑA OLVIDO SANTACRUZ', 'Ha cerrado los libros. En la mesa seis ha puesto una placa: «Aquí no se llora a crédito»', cl, 21.6, (q) => { C.setQueue?.(true); C.setDoormen?.(true); man(q.x, q.z, q.h, 'armsCrossed', 'perla', { arch: 'business' }); }, { up: 1.6 }),
      one('SAMI HADDAD', 'La frecuencia ya es legal. Ha perdido la mitad de los oyentes y ha ganado una madre', hd, 13.2, (q) => { man(q.x, q.z, q.h, 'phone', 'chispa'); const k = L2(q, 1.4); man(k.x, k.z, q.h - 0.5, 'armsCrossed', 'haddad', { arch: 'business' }); }),
      one('COMANDANTE ULISES PRAT', 'Renovó la licencia. El examinador bajó andando', M0A(G), 10.5, (q) => { man(q.x, q.z, q.h, 'wave', 'baldo', { arch: 'elder' }); const k = L2(q, -5.5), v = M._spawnVeh('avioneta', k.x - Math.sin(q.h) * 4, k.z - Math.cos(q.h) * 4, q.h, { parked: true, locked: true }) || null; if (v) E0.v.push(v); }, { a: 8, b: 6.4, side: 1.4 }),
      one('IRENE VIDAL', F.norma === 'gana' ? 'Pide la revancha todos los martes. Por escrito' : 'Le ha puesto tu nombre a la tercera curva. No es un homenaje', front(isla(G).road[2] || gq, 9), 17.8, (q) => { man(q.x, q.z, q.h, 'armsCrossed', 'norma'); const k = L2(q, -2.4), v = M._spawnVeh('sports', k.x, k.z, q.h + 0.6, { color: '#f4f4f0', parked: true, locked: true }); if (v) E0.v.push(v); }, { a: 6.4, b: 5.2 }),
      one('AMADEO PONS', F.lonja === 'ruiz' ? 'Ya no apunta nada. Se le olvida todo y duerme mejor' : 'Declaró cuatro horas. Al salir, vendió pescado a los doce acusados', ha, 7.4, (q) => { man(q.x, q.z, q.h, 'drink', 'ruiz', { arch: 'worker' }); for (const s of [1.3, 2.1]) { const k = L2(q, s), x = k.x - Math.sin(q.h) * 0.9, z = k.z - Math.cos(q.h) * 0.9; K.put('caja', x, ground(G, x, z), z, q.h + s * 0.2)?.scale.setScalar(0.68); } }, { turn: 0.42 }),
      one('COMISARIA LIDIA ARCE', 'Su último informe tiene cuatro páginas. Las ha numerado a mano', ps, 9.1, (q) => { man(q.x, q.z, q.h, 'text', 'quiroga', { arch: 'business' }); }),
      one('EL EXSUBINSPECTOR COBOS', 'Compró una cocina nueva con el finiquito. Le trajeron la campana de otro', front(W.places.garage, 9), 12.6, (q) => { man(q.x, q.z, q.h, 'phone', 'ramos', { arch: 'business' }); const v = M._spawnVeh('van', q.x - Math.sin(q.h) * 4.4, q.z - Math.cos(q.h) * 4.4, q.h + HP, { parked: true, locked: true }); if (v) E0.v.push(v); }),
      one('DALIA REY', F.dalia ? 'Los Cromados son ahora un equipo de seis. Corren los domingos con el nueve en la puerta' : 'Vendió la chaqueta. Con lo que le dieron arregló el coche de Elena', W.places.curvaMeta ? { x: W.places.curvaMeta.x, z: W.places.curvaMeta.z, h: W.places.curvaMeta.heading } : front(I.road[Math.max(3, D.i - 6)] || gq, 8), 19.2, (q) => { man(q.x, q.z, q.h, 'armsCrossed', 'dalia'); const k = L2(q, 2.6), v = M._spawnVeh('sports', k.x, k.z, q.h - 0.5, { color: CROMO, parked: true, locked: true }); if (v) E0.v.push(v); }, { a: 6.4, b: 5 }),
      F.victor === 'saca' ? one('VÍCTOR ALDANA', 'Declara los martes. Ha pedido que conste que ella preguntó por qué', { ...ps, ...L2(ps, 5) }, 11.2, (q) => { man(q.x, q.z, q.h, 'stand', 'valcarcel', { arch: 'business' }); const k = L2(q, 1.3); man(k.x, k.z, q.h, 'guard', 'quiroga', { arch: 'cop', look: undefined }); })
        : { title: 'VÍCTOR ALDANA', sub: 'El coche estaba vacío. La puerta, abierta. Hay flores nuevas cada lunes', dur: 5.6, enter: () => { at(D.x, D.z, 18.9); K.put('recuerdo', bnd.x + D.ox, ground(G, bnd.x + D.ox, bnd.z + D.oz), bnd.z + D.oz, Math.atan2(-D.ox, -D.oz)); }, shot: shot(bnd, Math.atan2(-D.ox, -D.oz), 4.2, 2.6, 1.3, 0.8, 40) },
      { title: 'ELENA ALDANA', sub: 'Puso «Vuela» en el plano. En la última edición, debajo, pone por qué no', dur: 6, enter: () => { at(D.x, D.z, 21.55); }, shot: (tt, dt, snap) => { const u = clamp(tt / 6, 0, 1), y = ground(G, D.x, D.z), s = Math.sin(D.h), c = Math.cos(D.h); cine(G, _p2.set(D.x - s * lerp(24, 6, u), y + 1.4, D.z - c * lerp(24, 6, u)), _p3.set(D.x + D.ox * 6 + s * 9, y + 1.8, D.z + D.oz * 6 + c * 9), 50, snap); } },
      one('JULIÁN MONTERO', F.padre === 'perdona' ? 'Farero de lunes a miércoles. Los jueves, tarde' : 'Enciende la luz todas las noches. Una llamada a la semana. Contesta él', { x: H.x + Math.sin(out + PI) * 1.2, z: H.z + Math.cos(out + PI) * 1.2, h: S.homeH }, 20.6, (q) => { man(q.x, q.z, q.h, 'look', 'celso', { arch: 'elder' }); }, { up: 1.4 }),
      one('NADIA FERRER Y GAEL MONTERO', { motor: 'El Candela 2 pasa de ocho mil. Y avisa', taller: 'Abren a las ocho. A veces a las nueve', cafe: 'Todavía no han recogido las tazas' }[F.epilogo] || 'Todavía no han recogido las tazas', gar && gq, 17.9, (q) => { man(q.x, q.z, q.h, 'stand', 'marisol', { arch: 'worker' }); const k = L2(q, 1.2); ver(G, true); P.teleport(k.x, ground(G, k.x, k.z), k.z, q.h - 0.25); P.heading = q.h - 0.25; }, { a: 5.6, b: 3.9, dur: 6.4 }),
    ].map((c) => { const f = c.shot; c.shot = (tt, dt, snap) => { f(tt, dt, snap); if (!snap) sola(G.camera.position.x, G.camera.position.z, 4.5, 12); }; return c; });
  }
}
/** The apron of the aeroclub, with the hangars behind. */
const M0A = (G) => { const q = G.missions._findSpot(-186, 890, (x, z) => G.missions._free(x, z, 2.4), 30); return { x: q.x, z: q.z, h: 0.35 }; };

export class Story4 {
  constructor(G) { this.G = G; this.dark = false; this.a = 0; this.k = 0; this.flash = 0; this.home = { x: 0, z: 0 }; this.homeH = 0; this.viejoDoor = null; }
  init() {
    const G = this.G, M = G.missions, N = G.npcs, W = G.world, L = W.lightTop;
    try { this._beam(); } catch (e) { console.warn('[story4 beam]', e); }
    G.events.on('missions:spray', (e) => { if (e?.v) e.v.hot = 0; }); // new paint, new life
    if (!M?.addStory || !L) return;
    // the keeper waits at the door of the lighthouse, with his back to it
    const q = W.places.faro || { x: L.x - 8, z: L.z + 9 }, h = M._findSpot(q.x, q.z, (x, z) => !W.isWater(x, z) && !W.isRoad(x, z) && M._free(x, z, 1.1), 20); this.home = { x: h.x, z: h.z }; this.homeH = Math.atan2(h.x - L.x, h.z - L.z); poses(N);
    if (G.interiors?.registerKind) { this.viejoDoor = portal(G, 'taller_viejo', 'garage', 'Taller Montero y Quintana'); G.interiors.registerKind('taller_viejo', viejoRoom(G)); }
    M.addGiver('celso', { x: h.x, z: h.z, heading: this.homeH }, { name: 'Celso, el farero', speaker: 'Celso', idle: 'look', look: () => look(G, 'celso') });
    M.addStory({ id: 'apagado', title: 'El faro apagado', giver: 'celso', reward: 9000 }, apagado);
    if (this.viejoDoor) M.addStory({ id: 'padre', title: 'Lo que arde', giver: 'celso', reward: 0 }, padre);
    M.addStory({ id: 'puente', title: 'El último puente', giver: 'tito', reward: 14000 }, puente);
    M.addStory({ id: 'sol', title: 'Línea roja', giver: 'perla', reward: 40000 }, sol);
    M.addStory({ id: 'solrojo', title: 'Al otro lado', giver: 'marisol', reward: 20000 }, solrojo);
  }
  // two cones of light that turn over the bay, and the disc that dazzles when one points at the lens
  _beam() {
    const G = this.G, T = G.world.lightTop; if (!T) return; const g = this.beam = new THREE.Group(); g.position.set(T.x, T.y, T.z); g.rotation.order = 'YXZ';
    const geo = new THREE.CylinderGeometry(9, 0.7, 210, 18, 1, true); geo.translate(0, 105, 0); geo.rotateX(HP);
    this.bm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uK: { value: 0 } },
      vertexShader: 'varying float vZ; varying vec3 vN, vV; void main(){ vZ = position.z / 210.0; vec4 p = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-p.xyz); gl_Position = projectionMatrix * p; }',
      fragmentShader: 'varying float vZ; varying vec3 vN, vV; uniform float uK; void main(){ float e = pow(abs(dot(normalize(vN), normalize(vV))), 2.2); gl_FragColor = vec4(vec3(1.0, 0.93, 0.72) * uK * e * pow(1.0 - vZ, 1.7) * 0.75, 1.0); }' });
    for (const r of [0, Math.PI]) { const m = new THREE.Mesh(geo, this.bm); m.rotation.y = r; m.frustumCulled = false; m.renderOrder = 5; g.add(m); }
    this.glow = new THREE.Sprite(new THREE.SpriteMaterial({ color: '#fff0c0', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, map: (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), q = x.createRadialGradient(32, 32, 0, 32, 32, 32); q.addColorStop(0, 'rgba(255,255,255,1)'); q.addColorStop(0.25, 'rgba(255,240,200,.5)'); q.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = q; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })() }));
    g.add(this.glow); G.scene.add(g); g.visible = false; if (G.world.lightBeam) G.world.lightBeam.visible = false; // one light, and it can go out
  }
  update(dt) {
    const G = this.G, g = this.beam; if (!g) return; const night = G.world.nightFactor || 0, want = this.dark || G.world.space ? 0 : night; this.k = damp(this.k, want, this.flash ? 1.2 : 4, dt); this.flash = Math.max(0, this.flash - dt * 0.2); g.visible = this.k > 0.02; if (!g.visible) return;
    this.a += dt * 0.55; g.rotation.y = this.a; this.bm.uniforms.uK.value = this.k * (1 + 1.6 * this.flash); const c = G.camera.position, h = Math.atan2(c.x - g.position.x, c.z - g.position.z), f = Math.pow(Math.abs(Math.cos(h - this.a)), 60); this.glow.scale.setScalar(5 + 26 * f + 10 * this.flash); this.glow.material.opacity = this.k * (0.5 + 0.5 * f);
  }
  serialize() { return {}; }
  deserialize() { this.dark = false; }
}
