// SOL ROJO — Puerto Palmera. G.intro: opening sequence and guided first minutes. Contract: DESIGN-V2.md, section 11.
//
// hud._startGame calls start() for a new game; if it returns true, hud skips its own (v1) opening.
// While `active` is true: story markers do not trigger, extras do not start, and resuming from pause returns to 'cutscene'.
//
// The opening is one table of shots (SHOTS) played on simulated time, so it pauses with the game and ends in the same place at any
// frame rate. Each shot places its own actors when it starts and moves the lens every step; nothing carries over but this.S (the
// actors). There is one way out, _restore(), used by the last shot, by skipping and by abort(): player on foot at world.spawn with the
// same view every time, hour 17:30, fade 0, no cinematic camera, no helper actors, club and radio as they were.
//
// The lens is a camera mode of cameraRig ('intro'), not setCinematic: exact positions without smoothing, and a near plane of its own.
//
// First minutes (the guide): GUIDE is a list of hints { id, when(), text(), times, ms, wait }. One at a time, only what the player has not done
// by himself, never during a job. Saved in `intro.guide` (list of finished ids); without that field (old saves) there is no guide.
import * as THREE from 'three';
import { clamp, lerp, damp, smoothstep, wrapAngle, TAU } from './util.js';
import { AIRPORT, CLUB } from './layout.js';

const HP = Math.PI / 2, START_HOUR = 17.5, SKIP_FROM = 0.6, hyp2 = Math.hypot;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const ease = (k) => smoothstep(0, 1, k);

// ------------------------------------------------------------------------------------------------ neon credits on the sea front
// Rooftop signs along the hotels of the promenade, read from the sea. z: centre, y: foot (just over that row of roofs), w: metres.
const CREDITS = [
  { z: -41, y: 21, w: 46, top: 'UNA HISTORIA DE', big: 'PUERTO PALMERA', c: '#ff9a4a', t: '#ffe2b0' },
  { z: 41, y: 20, w: 44, top: 'VUELVE A CASA', big: 'TELMO VARELA', c: '#35e6ea', t: '#ff7ab0' },
  { z: 120, y: 35, w: 46, top: 'MANDA Y NO REPITE', big: 'MARISOL DUARTE', c: '#ff3d8b', t: '#ffd08a' },
  { z: 200, y: 25, w: 42, top: 'ARREGLA COCHES', big: 'TITO BRAVA', c: '#ffc23d', t: '#6ff0e0' },
  { z: 279, y: 32, w: 42, top: 'HOY PILOTA', big: 'BALDO REY', c: '#7dffa0', t: '#ff9a4a' },
];
const SIGN_X = 366, SIGN_H = 10;

function signTexture(low) {
  const W = low ? 1024 : 2048, H = W, k = W / 2048, c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d'); x.scale(k, k); x.lineJoin = x.lineCap = 'round'; x.textAlign = 'center'; x.textBaseline = 'middle';
  const tube = (txt, font, px, py, col, lw, maxW) => {
    x.font = font; const m = x.measureText(txt).width, s = Math.min(1, maxW / m);
    x.save(); x.translate(px, py); x.scale(s, 1);
    x.globalCompositeOperation = 'lighter';
    x.shadowColor = col; x.shadowBlur = 46 * k; x.strokeStyle = col; x.globalAlpha = 0.55; x.lineWidth = lw * 1.7; x.strokeText(txt, 0, 0);
    x.shadowBlur = 16 * k; x.globalAlpha = 1; x.lineWidth = lw; x.strokeText(txt, 0, 0);
    x.shadowBlur = 0; x.globalCompositeOperation = 'source-over'; x.strokeStyle = '#fff6ea'; x.globalAlpha = 0.92; x.lineWidth = lw * 0.36; x.strokeText(txt, 0, 0);
    x.restore();
  };
  CREDITS.forEach((q, i) => {
    const oy = i * 400;
    // the small line is a lit box letter, not a tube: strokes that thin would only be a blur from the plane
    x.font = '700 116px "Barlow Condensed","Arial Narrow",Arial,sans-serif'; x.fillStyle = q.t; x.shadowColor = q.t; x.shadowBlur = 14 * k; const m = Math.min(1500, x.measureText(q.top).width) / 2 + 50; x.fillText(q.top, 1024, oy + 80, 1500);
    tube(q.big, '400 196px Anton,Impact,"Arial Black",sans-serif', 1024, oy + 272, q.c, 13, 1860);
    x.strokeStyle = q.t; x.globalAlpha = 0.9; x.lineWidth = 7; x.shadowColor = q.t; x.shadowBlur = 20 * k;
    for (const s of [-1, 1]) { x.beginPath(); x.moveTo(1024 + s * m, oy + 80); x.lineTo(1024 + s * 930, oy + 80); x.stroke(); }
    x.shadowBlur = 0; x.globalAlpha = 1;
  });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

function buildSigns(G) {
  const g = new THREE.Group(); g.name = 'intro-credits';
  const map = signTexture(G.settings.quality === 'low'), steel = [], box = (w, h, d, x, y, z) => { const b = new THREE.BoxGeometry(w, h, d); b.translate(x, y, z); steel.push(b); };
  const lamps = CREDITS.map((q, i) => {
    const geo = new THREE.PlaneGeometry(q.w, SIGN_H), uv = geo.attributes.uv, v0 = 1 - (i * 400 + 400) / 2048;
    for (let j = 0; j < 4; j++) uv.setY(j, v0 + uv.getY(j) * 400 / 2048);
    // black counts as nothing: the tubes add their light to whatever is behind
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, side: THREE.FrontSide }));
    const y = q.y + SIGN_H / 2; m.position.set(SIGN_X + 0.35, y, q.z); m.rotation.y = HP; m.renderOrder = 4; g.add(m);
    // a dark board in a frame, on short legs over the roofs, with stays behind
    box(0.12, SIGN_H, q.w, SIGN_X, y, q.z); for (const e of [-1, 1]) { box(0.5, 0.35, q.w + 0.8, SIGN_X, y + e * (SIGN_H / 2 + 0.1), q.z); box(0.5, SIGN_H + 0.5, 0.35, SIGN_X, y, q.z + e * (q.w / 2 + 0.2)); }
    for (let p = 0; p <= 6; p++) box(0.4, 9, 0.4, SIGN_X - 0.4, q.y - 4.4, q.z + (p / 6 - 0.5) * (q.w - 2));
    return m;
  });
  const n = steel.reduce((a, b) => a + b.attributes.position.count, 0), P = new Float32Array(n * 3), N = new Float32Array(n * 3), I = []; let o = 0;
  for (const b of steel) { P.set(b.attributes.position.array, o * 3); N.set(b.attributes.normal.array, o * 3); for (const k of b.index.array) I.push(k + o); o += b.attributes.position.count; b.dispose(); }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(P, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(N, 3)); geo.setIndex(I);
  g.add(new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: '#17101f', roughness: 0.8, metalness: 0.2 })));
  return { group: g, lamps, map };
}

// Telmo's whole luggage
function buildBag() {
  const g = new THREE.Group(), cloth = new THREE.MeshStandardMaterial({ color: '#7a2c2a', roughness: 0.95 }), strap = new THREE.MeshStandardMaterial({ color: '#d9b27a', roughness: 0.9 });
  // canvas holdall: narrower at the zip, round at the ends, two straps that end in the handle
  const geo = new THREE.BoxGeometry(0.22, 0.25, 0.5, 4, 4, 6), a = geo.attributes.position;
  for (let i = 0; i < a.count; i++) { const y = a.getY(i) / 0.125, z = a.getZ(i) / 0.25, e = 1 - 0.3 * Math.abs(z) ** 4, w = (y > 0 ? 1 - 0.42 * y * y : 1 - 0.16 * y * y) * e; a.setX(i, a.getX(i) * w); a.setY(i, a.getY(i) * (y > 0 ? 1 - 0.22 * Math.abs(z) ** 3 : 1)); }
  geo.computeVertexNormals(); g.add(new THREE.Mesh(geo, cloth));
  for (const z of [-0.12, 0.12]) { const r = new THREE.Mesh(new THREE.BoxGeometry(0.232, 0.256, 0.032, 4, 4, 1), strap), q = r.geometry.attributes.position; for (let i = 0; i < q.count; i++) { const y = q.getY(i) / 0.128; q.setX(i, q.getX(i) * (y > 0 ? 1 - 0.42 * y * y : 1 - 0.16 * y * y)); } r.position.z = z; g.add(r); }
  const h = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.012, 5, 14, Math.PI), strap); h.position.y = 0.115; h.rotation.y = HP; g.add(h);
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; }); return g;
}

// the glass wall of the club is always lit at night: this sheet, just in front of it and behind the tubes, multiplies it down to black
// and opens from the door outwards (uK: metres already lit)
function buildBlind() {
  const [, x1, z0, z1] = CLUB.building, m = new THREE.Mesh(new THREE.PlaneGeometry(z1 - z0, 9.9), new THREE.ShaderMaterial({ uniforms: { uK: { value: 0 } }, transparent: true, depthWrite: false, blending: THREE.MultiplyBlending,
    vertexShader: 'varying float vX; void main() { vX = position.x; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }',
    fragmentShader: 'varying float vX; uniform float uK; void main() { float d = floor( abs( vX ) / 1.8 ) * 1.8, k = smoothstep( 0.0, 2.5, uK - d ); gl_FragColor = vec4( mix( vec3( 0.07, 0.06, 0.13 ), vec3( 1.0 ), k ), 1.0 ); }' }));
  m.position.set(x1 + 0.12, 5.05, (z0 + z1) / 2); m.rotation.y = HP; m.renderOrder = 2; return m;
}

const BALDO = { female: false, scale: 1.02, gT: 1.14, gH: 1.05, skin: '#c48a62', hair: '#d9d3c6', hairStyle: 'S', beard: true, shirt: '#7a4a26', longSleeve: true, pants: '#4a4236', shoe: '#2a1c12', hat: 'cap', hatCol: '#c22f22', glasses: true, glassCol: '#241408', bag: false, shorts: false, dress: false, towel: false, bandana: false, jog: false };

// ------------------------------------------------------------------------------------------------ the shots
// { dur, hour: [from, to], enter(I, S), update(I, S, t, k, dt) }: t = seconds of the shot, k = 0..1. say: [second, speaker, text, ms]
const SHOTS = [
  { // 0a. weeks later: the bridge at night, a silent car and half the city behind it (job 24, story4.js)
    id: 'puente', dur: 7.4, hour: [0.45, 0.47], say: [[0.7, 'Telmo', 'Marisol me pidió una sola cosa el día que volví.', 2700], [3.7, 'Telmo', '«No llames la atención».', 2600]],
    enter(I, S) {
      const G = I.G, F = G.vehicles, P = G.player; S.sky = G.gfx?.weather?.kind; try { G.gfx.weatherLock = false; G.gfx.setWeather('shower', { seconds: 60, instant: true }); } catch (e) { /* dry night */ }
      I._unride(); P.teleport(700, 0, 477, -HP); for (const v of [...F.list]) if (!v.air && !v.homeCar && !v.boat && v.position.x > 470 && Math.abs(v.position.z - 480) < 9) F.remove(v);
      const run = (type, x, z, sp, o) => { const v = F.spawn(type, x, z, -HP, { persistent: true, ...o }); if (!v) return null; v.driver = 'script'; v.velocity.set(-sp, 0, 0); v.speed = sp; v.sleep = false; v.lightsOn = true; v.autopilot = (c) => { const q = c.ctrl, w = z + (type === 'centella' ? Math.sin(I.st * 1.3) * 1.6 : 0); q.steer = clamp((c.position.z - w) * 0.05 * -1 - wrapAngle(c.heading + HP) * 1.4, -0.35, 0.35) ; q.accel = clamp((sp - c.speed) * 0.5, 0, 1); q.brake = 0; q.reverse = 0; q.handbrake = false; }; S.cast.push(v); return v; };
      S.cast = []; S.hero = run('centella', 676, 478, 27, { color: '#e9ecef' }); S.cops = [run('police', 694, 482.4, 26.6), run('police', 703, 477.4, 26.8), run('suv', 716, 482, 26.4, { police: true, color: '#1b2a4a' })].filter(Boolean); for (const v of S.cops) v.sirenOn = true;
      const d = G.npcs.spawnPed(676, 470, { arch: 'casual', look: G.npcs.makeLook('casual', { female: false, shirt: '#157a7a', hair: '#17110d', hairStyle: 'S', skin: '#b97f57', beard: false, hat: null, bag: false }), persistent: true, idle: 'stand' }); S.extra = d; if (d && S.hero && !G.npcs.seatPed(d, S.hero, 'driver')) G.npcs.remove(d);
      if (S.hero) { S.hero.driver = 'script'; P.rideAs(S.hero); } if (G.story4) { G.story4.k = 1; G.story4.a = 1.1; } G.audio?.play?.('thud', { volume: 0.9, pitch: 0.5 });
    },
    update(I, S, t, k) {
      const v = S.hero; if (!v) return; I.G.player.setModelVisible?.(false); const p = v.position, F = I.G.vehicles; for (const c of S.cops) c.sirenOn = true; for (const c of [...F.list]) if (!S.cast.includes(c) && !c.air && !c.homeCar && !c.boat && c.position.x > 400 && Math.abs(c.position.z - 480) < 9) F.remove(c); // the bridge is closed to everybody else
      if (t < 3.5) { const e = t / 3.5; I._lens(p.x - lerp(11, 6.2, ease(e)), 0.75 + e * 0.2, p.z + lerp(-2.4, -1.6, e), p.x + 14, 1.5, 480.5, 36, 0.3); }
      else if (t < 5.6) I._lens(p.x + 1.5, 1.1, p.z + 3.4, p.x - 5, 1.0, p.z - 1.2, 56, 0.2);
      else I._lens(p.x - 36, 17, 489, p.x + 24, 1, 479, 40, 0.5);
      if (t > 6.9 && !S.cut) { S.cut = 1; I.G.fade(1, 0.35); }
    },
    leave(I, S) { const G = I.G; I._unride(); for (const v of S.cast || []) if (!v.removed) G.vehicles.remove(v); if (S.extra && !S.extra.removed) G.npcs.remove(S.extra); S.cast = []; S.extra = null; G.player.setModelVisible?.(true); try { G.gfx.setWeather('clear', { seconds: 900, instant: true }); } catch (e) { /* keeps the rain */ } if (G.story4) G.story4.k = 0; },
  },
  { // 0b. black
    id: 'antes', dur: 2.3, hour: [18.9, 18.9], say: [],
    enter(I) { I.G.fade(1, 0); I._title('SEIS SEMANAS ANTES', 'A mil metros sobre la bahía'); }, update(I, S, t) { I._lens(1100, 60, 420, 900, 40, 400, 40, 0.5); if (t > 1.9 && !S.in) { S.in = 1; I._title(null); I.G.fade(0, 0.8); } }, leave(I) { I._title(null); I.G.fade(0, 0.5); },
  },
  { // 0c. the lighthouse of the key: the old plane comes out of the sun and leans round it
    id: 'faro', dur: 5.4, hour: [19.05, 19.12], say: [[0.6, 'Baldo', 'A su izquierda, Cayo Faro. A su derecha, la puerta. No la toque, que se abre.', 4200]],
    enter(I) { I._plane(1040, 40, 352, -HP + 0.02, 40, [{ x: 560, y: 46, z: 340, speed: 42 }]); },
    update(I, S, t, k) { const p = S.plane.position, e = ease(k); I._lens(lerp(862, 846, e), lerp(30, 34, e), lerp(424, 432, e), lerp(p.x, 905, 0.42), S.plane.y - 2.5, lerp(p.z, 384, 0.42), lerp(46, 40, e), 0.5); },
  },
  { // 1. the red bay: the old plane goes home into the sun
    id: 'bahia', dur: 5.6, hour: [19.33, 19.37], say: [[0.9, 'Telmo', 'Veinte meses contando merluzas a treinta bajo cero. Puerto Palmera sigue oliendo a salitre, gasolina y promesas rotas.', 4300]],
    enter(I) { I._plane(1010, 74, 120, -HP + 0.05, 42, [{ x: 200, y: 66, z: 150, speed: 42 }]); },
    update(I, S, t, k) {
      const p = S.plane.position, y = S.plane.y, e = ease(k);
      I._lens(p.x + lerp(13, 30, e), y + lerp(3.2, 0.4, e), p.z + lerp(12, 9, e), p.x - 40, y + lerp(-1, 7, e), p.z - lerp(4, 9, e), lerp(44, 40, e), 0.4);
    },
  },
  { // 2. in the cabin
    id: 'cabina', dur: 3.7, hour: [19.37, 19.39], say: [[0.25, 'Baldo', 'Avísame cuando se acabe el agua. Yo no miro: tengo vértigo desde lo del loro.', 3300]],
    enter(I) { I._plane(760, 70, 130, -HP + 0.05, 42, [{ x: -200, y: 64, z: 150, speed: 42 }]); },
    update(I, S, t, k) { I._lensOn(S.plane, -0.3 + k * 0.25, 2.02, 2.55, -0.02, 1.68, 0.3, 40, 0.1); },
  },
  { // 3. along the sea front: the credits
    id: 'neones', dur: 10.2, hour: [19.5, 19.62], say: [[0.8, 'Telmo', 'Mismo sol rojo sobre la bahía. Distintos dueños en cada esquina.', 3800]],
    enter(I, S) { I._plane(448, 56, -118, 0, 42, [{ x: 448, y: 52, z: 450, speed: 42 }]); S.lit = CREDITS.map(() => 0); I.signs.group.visible = true; },
    update(I, S, t, k, dt) {
      const p = S.plane.position, y = S.plane.y;
      I._lens(p.x + 52, y + lerp(5, 1, k), p.z + lerp(4, 16, k), p.x - 70, y - lerp(17, 14, k), p.z + lerp(6, 14, k), 44, 0.6);
      CREDITS.forEach((q, i) => { // each one stutters on as the plane comes level with it
        const a = (p.z - q.z + 58) / 42; let b = a <= 0 ? 0 : a < 0.62 ? (Math.sin(a * 47 + i) + Math.sin(a * 83) > 0.2 ? 0.75 : 0.06) : 1;
        if (a > 0 && !S.lit[i]) { S.lit[i] = 1; I.G.audio?.play?.('ui', { volume: 0.12, pitch: 0.55 }); }
        const m = I.signs.lamps[i]; m.material.color.setScalar(b * (I.low ? 0.8 : 1.45)); m.visible = b > 0;
      });
    },
    leave(I) { I.signs.group.visible = false; },
  },
  { // 4. touchdown on 27, into what is left of the sun
    id: 'pista', dur: 4.5, hour: [19.4, 19.42], say: [[1.75, 'Baldo', '¿Eso era el suelo? ¡Pues era mi último vuelo! Desde mañana enseño desde abajo.', 3000]],
    enter(I, S) { const R = AIRPORT.runway; I._plane(496, 6.2, R.z, -HP, 32, [{ x: R.touchdown27 + 62, y: 0, z: R.z, speed: 31, land: true }, { x: -300, y: 0, z: R.z, speed: 12 }]); },
    update(I, S, t, k) { const p = S.plane.position, R = AIRPORT.runway; I._lens(424 - k * 5, 1.5 + k * 0.4, R.z + 14, p.x - 3, S.plane.y + 1.9, R.z, 42 - 10 * smoothstep(0.55, 1, k), 0.3); },
  },
  { // 4b. somebody else was waiting for that plane
    id: 'tiburones', dur: 5.6, hour: [19.5, 19.52], say: [[0.5, 'Tiburón', 'Señor letrado, ha aterrizado. Lleva una bolsa y cara de sueño.', 2700], [3.2, 'El Letrado', 'Que nadie le toque. Un hombre sin nada que perder siempre acaba encontrando algo. Quiero que lo encuentre para mí.', 4700]],
    enter(I, S) {
      const G = I.G, N = G.npcs, x = 58, z = 737; I._unride(); if (S.baldo) { N.remove(S.baldo); S.baldo = null; } if (S.plane) { G.vehicles.remove(S.plane); S.plane = null; } G.player.teleport(x + 16, 0, z + 1, 0); for (const v of [...G.vehicles.list]) if (!v.air && !v.homeCar && !v.boat && hyp2(v.position.x - x, v.position.z - z) < 13) G.vehicles.remove(v);
      const a = G.vehicles.spawn('sedan', x, z, HP, { persistent: true, color: '#0d0e12' }); S.cast = [a].filter(Boolean); const M = (dx, dz, h, idle, o) => { const p = N.spawnPed(x + dx, z + dz, { arch: 'business', look: N.makeLook('business', { female: false, bag: false, ...o }), persistent: true, idle, heading: h }); if (p) { p.controller = () => {}; S.crew.push(p); } return p; }; S.crew = [];
      M(-0.4, -1.55, 2.9, 'phone', { shirt: '#20222c', pants: '#20222c', hair: '#17110d', hairStyle: 'S', beard: true, glasses: true, glassCol: '#0c0c10', scale: 1.05 }); M(1.25, -1.75, 3.4, 'armsCrossed', { shirt: '#f1ede2', pants: '#e4dfd0', hair: '#c9c4ba', beard: false, glasses: true, glassCol: '#b3122e', scale: 1.0 });
    },
    update(I, S, t, k) { const e = ease(k); I._lens(58 + lerp(-2.6, 1.6, e), lerp(1.25, 1.5, e), 737 - lerp(4.6, 3.5, e), 58 + lerp(0.2, 1.1, e), lerp(1.3, 1.5, e), 737 - 1.6, lerp(42, 34, e), 0.1); },
    leave(I, S) { const G = I.G; for (const v of S.cast || []) if (!v.removed) G.vehicles.remove(v); for (const p of S.crew || []) if (!p.removed) G.npcs.remove(p); S.cast = []; S.crew = []; },
  },
  { // 5. the arrivals hall, one bag
    id: 'terminal', dur: 3.8, hour: [19.6, 19.62], say: [[0.5, 'Marisol', '¿Telmo? Casi dos años sin una postal y me entero por la radio de que has vuelto.', 4100]],
    enter(I, S) {
      const G = I.G; I._unride(); G.interiors.enter('terminal', { instant: true, at: [0.55, 22.4, Math.PI] });
      S.walk = I._walk(0, -1.5); I._bag(true); I._phone(1); G.audio?.play?.('phone', {});
    },
    update(I, S, t, k) { const d = I.G.world.doorById('terminal'), p = I.G.player.position; const q = I.G.interiors.toWorld(d, 2.0 - k * 0.5, 1.2, 13.0); I._lens(q.x, q.y, q.z, p.x + 0.55, p.y + 1.45, p.z, 40, 0.1); },
  },
  { // 6. the taxi
    id: 'taxi', dur: 5.3, hour: [19.6, 19.62], say: [[0.55, 'Telmo', 'Las malas noticias corren rápido, Marisol.', 2500], [3.3, 'Marisol', 'Y las buenas pagan bien. Instálate en el piso franco y pásate a verme.', 4100]],
    enter(I, S) { I._bag(false); if (I.G.interiors.inside) I.G.interiors.forceExit(); I._taxi(236, 723, HP, 11.5, 'x', 723); I._phone(-1); },
    update(I, S, t, k) {
      if (I.low && I.G.world.hemi) I.G.world.hemi.intensity *= 2.6;   // without bloom and grading the cabin would be black (world.js sets it again every step)
      I._lensOn(S.taxi, -2.7, 1.42, lerp(1.5, 0.75, ease(k)), -0.2, 1.06, -0.45, 33, 0.15);
    },
  },
  { // 7. somebody switches the jellyfish on
    id: 'medusa', dur: 4.9, hour: [20.02, 20.04], say: [[2.6, 'Marisol', 'Y, por favor, no llames la atención el primer día. Los Tiburones tienen ojos en todas partes.', 4500]],
    enter(I, S) { I.G.club.forceOpen = true; I._taxi(388, 712, Math.PI, 11, 'z', 388); I._phone(-1); S.on = 0; I.blind.visible = true; },
    update(I, S, t, k) {
      const G = I.G, D = CLUB.door, e = ease(k), a = t - 1.0, u = G.club?.outdoor?.u;
      // the tubes stutter and catch; then the light runs along the glass wall from the door to both ends
      const f = a <= 0 ? 0 : a < 0.55 ? (Math.sin(a * 51) + Math.sin(a * 88 + 1) > 0.3 ? 0.8 : 0.05) : 1; if (u) u.uOnF.value = f * (1 + 0.8 * Math.exp(-Math.max(0, a - 0.55) * 3) * (a > 0.55 ? 1 : 0));
      I.blind.material.uniforms.uK.value = Math.max(0, a - 0.5) * 17;
      if (a > 0 && !S.on) { S.on = 1; G.audio?.play?.('clunk', { volume: 0.8, pitch: 0.7 }); } if (a > 0.55 && S.on === 1) { S.on = 2; G.audio?.play?.('thud', { volume: 0.7, pitch: 0.6 }); }
      I._lens(lerp(400.5, 398, e), lerp(1.4, 2.0, e), D.z + lerp(11.5, 9, e), D.x + 6, lerp(6.0, 7.0, e), D.z - lerp(0, 1.5, e), 48, 0.2);
    },
    leave(I) { I.blind.visible = false; if (I.G.club) I.G.club.forceOpen = null; },
  },
  { // 8. home
    id: 'piso', dur: 4.1, hour: [20.3, 20.32], say: [],
    enter(I, S) { // the taxi leaves, he stays with his bag in front of the door
      const P = I.G.player; I._phone(0); I._taxi(242.4, 114, Math.PI, 2.5, 'z', 242, 13); I._unride(); P.teleport(244.7, 0, 121.7, 2.27); S.walk = I._walk(1.0, -0.84); I._bag(true);
    },
    update(I, S, t, k) {
      const D = I.G.world.doorById('safehouse'), e = ease(k); I._lens(lerp(240.6, 241.4, e), lerp(1.35, 1.5, e), lerp(125.6, 124.4, e), D.x - 1.6, lerp(2.5, 4.2, e), D.z - 4.2, 50, 0.1); // (Marisol waits at her corner, just out of the picture on the right)
      if (t > 3.3 && !S.dark) { S.dark = true; I.G.fade(1, 0.7); }
    },
  },
  { // 9. black card; the state of a new game is already back underneath
    id: 'cartel', dur: 2.9, hour: [START_HOUR, START_HOUR], say: [],
    enter(I) { I._restore(true); I.G.fade(1, 0); I._card(true); },
    update(I, S, t) { if (t > 2.35 && !S.off) { S.off = true; I._card(false); } },
  },
];

const _p = V(), _l = V(), _m = V();

export class Intro {
  constructor(G) {
    this.G = G;
    this.ready = true;
    this.active = false;
    this.S = null;                 // actors and flags of the running opening
    this.low = G.settings.quality === 'low';
    this.t = 0; this.shot = -1; this.st = 0;
    this.cam = { on: false, p: V(), l: V(), fov: 45, near: 0.3 };
    this.guide = null;             // Set of finished hint ids; null = no guide in this game
    this._g = null; this._gT = 0;
  }
  get length() { return SHOTS.reduce((a, s) => a + s.dur, 0); }
  get shotId() { return SHOTS[this.shot]?.id || null; }

  init() {
    const G = this.G, rig = G.cameraRig;
    G.events.on('game:new', () => this.abort());
    G.events.on('game:load', () => this.abort());
    G.events.on('phase', (e) => { if (e?.phase === 'title') { this.abort(); this.guide = null; } });
    rig?.registerMode?.('intro', { when: () => this.cam.on, update: (r) => {
      const c = this.cam, cam = G.camera; r._nearT = c.near; r.fov = c.fov; r.position.copy(c.p); cam.position.copy(c.p); cam.up.set(0, 1, 0); cam.lookAt(c.l);
    } });
    if (rig?._modes) { const L = rig._modes, i = L.findIndex((m) => m.id === 'intro'); L.unshift(L.splice(i, 1)[0]); } // before the aircraft cameras: he flies as a passenger here
    try {
      this.signs = buildSigns(G); G.scene.add(this.signs.group);
      this.blind = buildBlind(); G.scene.add(this.blind); this.phone = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.14, 0.066), new THREE.MeshStandardMaterial({ color: '#15161c', roughness: 0.4 })); this.phone.position.y = -60; G.scene.add(this.phone);
      this.bag = buildBag(); this.bag.visible = true; this.bag.position.y = -60; G.scene.add(this.bag);
      G.events.on('ready', () => { if (!this.active) { this.signs.group.visible = this.bag.visible = this.blind.visible = this.phone.visible = false; } }); // visible until the shaders are compiled
    } catch (e) { console.error('[intro]', e); this.ready = false; }
    this._guideEvents();
  }

  // =========================================================================== start, skip, end
  /** Starts the opening (phase is already 'playing'). Returns true if it took over. */
  start() {
    const G = this.G, P = G.player;
    if (!this.ready || !P || !G.world?.spawn || !G.aircraft?.spawn || G.world.space) return false;
    this.abort();
    // the first view of the game: the open direction of the spawn, chosen without the traffic of the moment so that it is always the same
    const cars = G.vehicles.list; G.vehicles.list = []; try { P.heading = G.world.spawn.heading || 0; G.cameraRig.pickOpenView?.(); } finally { G.vehicles.list = cars; }
    this.S = { yaw: G.cameraRig.yaw, heading: P.heading, blocked: !!G.audio?.radioBlocked };
    this.active = true; this.t = 0; this.shot = -1; this.st = 0; this.guide = null;
    if (G.audio) G.audio.radioBlocked = true;
    G.audio?.playTrack?.(G.audio.titleTrack || 'puerto', { level: 0.75, restart: true, fade: 0.8 });
    G.input?.consume?.();
    G.setPhase('cutscene');
    G.events.emit('intro:start', {});
    this._next();
    return true;
  }
  /** Ends it now and leaves the game in the normal starting state. Safe to call at any time. */
  abort() { if (this.active) this._finish(false); }
  /** Same as pressing the skip key. */
  skip() { if (this.active) this._finish(true); }

  // loaded: a save has just been read over the running opening: only the actors go, the place and the hour are already the right ones
  _finish(play, full = false, loaded = false) {
    const G = this.G;
    if (!this.active) return;
    this._restore(false, loaded);
    this._card(false); this._title(null);
    this.active = false; this.S = null; this.shot = -1;
    if (!play) { G.fade(0, 0); if (loaded && G.state.phase === 'cutscene') G.setPhase('playing'); return; }     // title, load or new game: whoever asked goes on from here
    G.fade(0, 0.7);
    G.input?.consume?.();                    // the key that skipped it must not also jump
    if (G.state.phase === 'cutscene') G.setPhase('playing');
    G.cameraRig.snapBehind(); G.cameraRig.yaw = this._yaw; G.player.heading = this._heading;
    this.guide = new Set(); this._g = null; this._gn = {}; this._mv = null; this._gT = full ? 1.2 : 0.8;
    G.events.emit('intro:done', { skipped: !full });
  }

  // back to the state of a new game. keep: the card is still to come (camera and phase stay)
  _restore(keep, loaded = false) {
    const G = this.G, S = this.S, P = G.player, sp = G.world.spawn, step = (f) => { try { f(); } catch (e) { console.error('[intro]', e); } };
    S.restored = true; this._yaw = S.yaw; this._heading = S.heading;
    step(() => SHOTS[this.shot]?.leave?.(this, S));
    step(() => { this._bag(false); this._phone(0); if (P.motion === S.walk) P.motion = null; });
    step(() => { if (!loaded) G.interiors?.forceExit?.(); });
    step(() => { if (P.vehicle && (P.vehicle === S.plane || P.vehicle === S.taxi)) P.exitVehicle(true); });
    step(() => { if (S.baldo) G.npcs.remove(S.baldo); if (S.cabbie) G.npcs.remove(S.cabbie); if (S.plane) { G.aircraft.autopilot(S.plane, null); S.plane.driver = null; G.vehicles.remove(S.plane); } if (S.taxi) G.vehicles.remove(S.taxi); S.baldo = S.cabbie = S.plane = S.taxi = null; });
    step(() => { if (G.club) G.club.forceOpen = null; });
    step(() => { this.signs.group.visible = this.blind.visible = false; this.signs.map.dispose(); });
    if (!loaded) step(() => { P.respawn(sp.x, sp.z); P.deserialize({ x: sp.x, z: sp.z, heading: S.heading, health: 100, armor: 0 }); P.invuln = 0; P._exit = null; });
    if (!loaded) { step(() => { G.police?.clear?.(true); if (G.aircraft) G.aircraft.pack = 0; }); step(() => this._street(sp)); }
    step(() => { G.hud?.clearSubtitles?.(true); G.hud?.help?.(null); });
    step(() => { if (!S.quiet) G.audio?.stopTrack?.(keep ? 2.4 : 0.8); S.quiet = true; if (G.audio) G.audio.radioBlocked = S.blocked; });
    if (!loaded) G.time.hour = START_HOUR;
    this.cam.on = keep;
    if (keep) { G.cameraRig.snapBehind(); this._lens(sp.x, 1.8, sp.z, sp.x - 9, 1.5, sp.z, 60, 0.3); }
  }

  // The street of the flat as a new game has it: the ride took him out of streaming range, so the red Tronador and the traffic may be gone
  _street(sp) {
    const F = this.G.vehicles; let h = F.homeCar;
    if (!h || h.removed || h.wrecked || Math.hypot(h.position.x - sp.x, h.position.z - sp.z) > 14) {
      if (h && !h.removed) F.remove(h);
      F._spawnHomeCar?.(); h = F.homeCar;
      if (h) for (const v of [...F.list]) if (v !== h && !v.persistent && !v.air && Math.hypot(v.position.x - h.position.x, v.position.z - h.position.z) < 5) F.remove(v);
    }
    F._streamParked?.(sp, true); for (let i = 0; i < 8; i++) F._spawnTraffic?.(sp, true);
  }

  // =========================================================================== the sequence
  _next() {
    const S = this.S, old = SHOTS[this.shot]; old?.leave?.(this, S);
    this.shot++; this.st = 0; S.said = 0;
    const s = SHOTS[this.shot]; if (!s) { this._finish(true, true); return; }
    if (S.walk) { if (this.G.player.motion === S.walk) this.G.player.motion = null; S.walk = null; }
    this.G.time.hour = s.hour[0];
    s.enter(this, S); this._play(0); this.cam.on = true;
  }
  _play(dt) {
    const s = SHOTS[this.shot], S = this.S, k = clamp(this.st / s.dur, 0, 1);
    this.G.time.hour = lerp(s.hour[0], s.hour[1], k);
    while (S.said < s.say.length && this.st >= s.say[S.said][0]) { const [, who, txt, ms] = s.say[S.said++]; this.G.hud?.subtitle?.(who, txt, ms, { priority: 2 }); }
    s.update(this, S, this.st, k, dt);
    if (this._call) this._armUpdate();
    const L = this.G.missions?.triggers; if (L) for (const m of L) { m.obj.visible = false; if (m.sign) m.sign.visible = false; } // no job markers in the picture
  }
  update(dt) {
    if (this.active) {
      const G = this.G, I = G.input;
      if (G.state.phase !== 'cutscene') return;
      this.t += dt; this.st += dt;
      if (this.t > SKIP_FROM && (I?.action?.('mission') || I?.action?.('jump') || I?.pressed?.('Space'))) { this._finish(true); return; }
      try {
        const s = SHOTS[this.shot];
        if (this.st >= s.dur) { const over = this.st - s.dur; this._next(); if (this.active) { this.st = over; } } else this._play(dt);
      } catch (e) { console.error('[intro shot]', this.shotId, e); this._finish(true); } // never leave the player stuck in a film
      return;
    }
    if (this.guide) this._guideUpdate(dt);
  }

  // =========================================================================== lens and actors
  _lens(x, y, z, lx, ly, lz, fov, near) {
    const c = this.cam, t = this.t; c.p.set(x + Math.sin(t * 0.9) * 0.02, y + Math.sin(t * 1.3 + 1) * 0.016, z + Math.sin(t * 0.7 + 2) * 0.02); c.l.set(lx, ly, lz); c.fov = fov; c.near = near;
  }
  // a lens bolted to a vehicle, in its own axes
  _lensOn(v, x, y, z, lx, ly, lz, fov, near) {
    const o = v.object; o.updateMatrixWorld(); o.localToWorld(_p.set(x, y, z)); o.localToWorld(_l.set(lx, ly, lz)); this._lens(_p.x, _p.y, _p.z, _l.x, _l.y, _l.z, fov, near);
  }
  // Baldo's plane in flight at a place, with him at the controls and Telmo beside him
  _plane(x, y, z, h, speed, path) {
    const G = this.G, S = this.S, A = G.aircraft;
    if (!S.plane) {
      this._unride();
      S.plane = A.spawn('avioneta', x, z, { y, heading: h, driver: 'script', persistent: true, speed, livery: 0 });
      if (S.plane.bone?.pilot) { S.plane.bone.pilot.scale.setScalar(1e-4); delete S.plane.bone.pilot; } // Baldo himself sits there
      const look = G.npcs.makeLook('casual', { ...BALDO }); S.baldo = G.npcs.spawnPed(x, z, { arch: 'casual', look, persistent: true, idle: 'stand' });
      S.plane.driver = null; if (S.baldo && !G.npcs.seatPed(S.baldo, S.plane, 'driver')) { G.npcs.remove(S.baldo); S.baldo = null; }
      S.plane.driver = 'script';
    }
    const v = S.plane; v.position.set(x, y, z); v.y = y; v.heading = h; v.object.rotation.y = h; A.launch(v, { speed, throttle: 0.55 }); A.autopilot(v, path);
    if (G.player.vehicle !== v) G.player.rideAs(v, { seat: 0 });
    G.player.syncToVehicle();
  }
  _taxi(x, z, h, speed, axis, lane, cruise = speed) {
    const G = this.G, S = this.S, F = G.vehicles;
    this._unride();
    if (S.baldo) { G.npcs.remove(S.baldo); S.baldo = null; } if (S.plane) { G.vehicles.remove(S.plane); S.plane = null; }
    // his way is free: nobody waits in his lane nor parks in the shot
    const dx = Math.sin(h), dz = Math.cos(h);
    for (const v of [...F.list]) { if (v === S.taxi || v.air || v.homeCar) continue; const ax = v.position.x - x, az = v.position.z - z, a = ax * dx + az * dz, b = Math.abs(ax * dz - az * dx); if (a > -30 && a < 110 && b < 4.2) F.remove(v); }
    if (!S.taxi) {
      S.taxi = F.spawn('taxi', x, z, h, { persistent: true, color: '#f4c21b' });
      const look = G.npcs.makeLook('worker', { female: false, hat: 'cap', hatCol: '#2b2d42', shirt: '#e9e2cf', hair: '#2a1a10', hairStyle: 'S', beard: false, bag: false }); S.cabbie = G.npcs.spawnPed(x, z, { arch: 'casual', look, persistent: true, idle: 'stand' });
      if (S.cabbie && !G.npcs.seatPed(S.cabbie, S.taxi, 'driver')) { G.npcs.remove(S.cabbie); S.cabbie = null; }
    }
    const v = S.taxi; v.position.set(x, 0, z); v.y = 0; v.vy = 0; v.heading = h; v.yawRate = 0; v.velocity.set(dx * speed, 0, dz * speed); v.speed = speed; v.sleep = false; v.driver = 'script'; v.health = 1000; v.object.rotation.y = h; v.steer = 0;
    v.autopilot = (c) => { // keeps to its lane at its speed
      const q = c.ctrl, off = axis === 'z' ? (lane - c.position.x) * dz : (c.position.z - lane) * dx * -1, s = off * 0.09 - wrapAngle(c.heading - h) * 1.4; q.steer = clamp(axis === 'z' ? -s * -1 : s, -0.4, 0.4);
      const e = cruise - c.speed; q.accel = clamp(e * 0.5, 0, 0.7); q.brake = e < -0.3 ? clamp(-e * 0.25, 0, 0.8) : 0; q.reverse = 0; q.handbrake = false;
    };
    G.player.rideAs(v); const M = v.meta; if (G.player.passenger && M.rearPass) G.player.passenger.pos = M.rearPass;
    v.passenger = false;
    for (let i = 0; i < 9; i++) F._spawnTraffic?.(v.position, true);
  }
  _unride() { const P = this.G.player; if (P.vehicle) P.exitVehicle(true); P._exit = null; if (P.state === 'exiting') { P.state = 'foot'; P.seatW = 0; } }
  // Telmo walks by himself at (vx, vz) metres a second
  _walk(vx, vz) {
    const P = this.G.player, h = Math.atan2(vx, vz); P.heading = h; P.object.rotation.y = h;
    const m = { update: (dt, p) => { p.velocity.x = vx; p.velocity.z = vz; p.heading = h; return true; } }; P.motion = m; return m;
  }
  _bag(on) {
    const b = this.bag, P = this.G.player; if (!b) return; b.visible = !!on;
    if (on) { const w = P.J?.rWr; (w || P.object).add(b); w ? b.position.set(0, -0.32, 0.02) : b.position.set(-0.36, 0.52, 0.05); } else this.G.scene.add(b);
  }
  // the phone at his ear. side: 1 left hand, -1 right hand, 0 none. The arm is set every step, after his own animation (_armUpdate)
  _phone(side) {
    const p = this.phone, J = this.G.player.J; this._call = side; if (!p) return; p.visible = !!side;
    if (side && J) { (side > 0 ? J.lWr : J.rWr).add(p); p.position.set(0, -0.09, 0.02); p.rotation.set(0, 0, 0); } else this.G.scene.add(p);
  }
  _armUpdate() {
    const s = this._call, P = this.G.player, J = P?.J; if (!s || !J?.head || !P._solveArm) return;
    J.head.updateWorldMatrix(true, false); _m.set(s * 0.13, -0.02, 0.07); J.head.localToWorld(_m);
    P._solveArm(s > 0 ? J.lSh : J.rSh, s > 0 ? J.lEl : J.rEl, 0.29, 0.265, _m, s * 0.5, 1, s > 0 ? 'l' : 'r');
    const w = s > 0 ? J.lWr : J.rWr; w.rotation.set(0, 0, -s * 0.15);
  }
  // words on black, between two times
  _title(big, small = '') {
    let e = this._tEl; if (!e) { if (!big) return; e = this._tEl = document.createElement('div'); e.style.cssText = 'position:fixed;inset:0;z-index:6;pointer-events:none;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;color:#fff0d6;opacity:0;transition:opacity .4s ease'; document.body.appendChild(e); }
    if (big) e.innerHTML = `<div style="font:400 clamp(30px,5vw,66px)/1 Anton,Impact,sans-serif;letter-spacing:.07em">${big}</div><p style="margin:1.6vh 0 0;font:600 clamp(15px,1.7vw,23px)/1.3 'Barlow Condensed','Arial Narrow',sans-serif;letter-spacing:.05em;color:#ff9a4a">${small}</p>`; void e.offsetWidth; e.style.opacity = big ? 1 : 0;
  }
  _card(on) {
    let e = this._cardEl;
    if (!e) {
      if (!on) return;
      e = this._cardEl = document.createElement('div'); e.id = 'sr-introcard';
      e.style.cssText = 'position:fixed;inset:0;z-index:6;pointer-events:none;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;color:#fff0d6;opacity:0;transition:opacity .45s ease';
      const mark = document.querySelector('#loading .sr-brand') ? document.querySelector('#loading .sr-brand').outerHTML.replace(/\bsl(c|g\d)\b/g, 'si$1') : '<h1>SOL ROJO</h1>';
      e.innerHTML = `<style>#sr-introcard .sr-brand{position:static;width:min(44vw,58vh);--bw:min(44vw,58vh)}#sr-introcard .sr-brand svg{display:block;width:100%;height:auto}</style><div class="mk">${mark}</div><p style="margin:2.4vh 0 0;font:600 clamp(16px,1.9vw,25px)/1.35 'Barlow Condensed','Arial Narrow',sans-serif;letter-spacing:.03em"></p>`;
      document.body.appendChild(e);
    }
    e.lastElementChild.textContent = 'Telmo durmió veinte horas seguidas. Nadie le hizo contar merluzas.';
    e.style.opacity = on ? '1' : '0';
  }

  // =========================================================================== first minutes
  serialize() { return this.guide ? { guide: [...this.guide] } : {}; }
  deserialize(o) { if (this.active) this._finish(false, false, true); this.guide = Array.isArray(o?.guide) ? new Set(o.guide.map(String)) : null; this._g = null; this._gn = {}; this._mv = null; this._gT = 4; }
  _guideEvents() {
    const E = this.G.events, on = (n, f) => E.on(n, (e) => { if (this.guide) f(e); }), did = (id) => this._did(id);
    on('interior:enter', (e) => { if (/^safehouse/.test(String(e?.id))) did('piso'); });
    on('interior:use', (e) => { if (/^safehouse/.test(String(e?.space))) did('casa'); });
    on('interior:exit', () => { if (this.guide.has('piso')) did('casa'); });
    on('player:enteredVehicle', (e) => { if (this.G.player?.passenger) return; did('mover'); did('coche'); this._view0 = this.G.cameraRig?.carView; this._st0 = this.G.audio?.stationIndex; this._carT = 0; });
    on('phase', (e) => { if (e?.phase === 'map') { did('mover'); did('mapa'); } });
  }
  _did(id) {
    if (!this.guide || this.guide.has(id)) return;
    this.guide.add(id);
    if (this._g?.id === id) { this.G.hud?.unhint?.(this._g.shown); this._g = null; this._gT = 1.6; }
  }
  _guideUpdate(dt) {
    const G = this.G, P = G.player, M = G.missions, D = this.guide;
    if (G.state.phase !== 'playing' || !P?.alive) return;
    if ((M?.storyIndex | 0) > 0 || GUIDE.every((g) => D.has(g.id))) { this.guide = null; if (this._g) G.hud?.unhint?.(this._g.shown); this._g = null; return; }
    if (M.run || M.side || M.cut || M._seq || (G.police?.wanted | 0) > 0) { if (this._g) { G.hud?.unhint?.(this._g.shown); this._g = null; } this._gT = 3; return; }
    // what he does by himself counts, shown or not
    if (!D.has('mover')) { const m = this._mv || (this._mv = { x: P.position.x, z: P.position.z, d: 0 }); m.d += Math.min(1, Math.hypot(P.position.x - m.x, P.position.z - m.z)); m.x = P.position.x; m.z = P.position.z; if (m.d > 5) this._did('mover'); }
    if (P.vehicle && !P.passenger && !P.vehicle.air && !P.vehicle.boat) {
      this._carT = (this._carT || 0) + dt;
      if (this._view0 !== undefined && G.cameraRig.carView !== this._view0) this._did('camara');
      if (this._st0 !== undefined && G.audio && G.audio.stationIndex !== this._st0) this._did('radio');
    }
    this._gT -= dt;
    let g = this._g;
    if (g && !g.def.when(this)) { G.hud?.unhint?.(g.shown); g = this._g = null; this._gT = Math.max(this._gT, 1); }
    if (this._gT > 0) return;
    const def = g?.def || GUIDE.find((q) => !D.has(q.id) && q.when(this)); if (!def) { this._gT = 0.5; return; }
    if (!g) g = this._g = { id: def.id, def, n: this._gn?.[def.id] || 0, shown: '' };
    // each hint is offered three times, with time to act between them; then it is his business
    if (g.n >= (def.times || 3)) { this._did(def.id); return; }
    const t = def.text(this); if (!G.hud?.hint?.(t, def.ms || 7500, def.id === 'mover' && !g.n)) { this._gT = 0.4; return; }
    g.shown = t; g.n++; (this._gn || (this._gn = {}))[def.id] = g.n; this._gT = (def.ms || 7500) / 1000 + (def.wait || 14);
  }
}

// ------------------------------------------------------------------------------------------------ first minutes, in the order they are offered
const onFoot = (I) => !I.G.player.vehicle && !I.G.world.space, driving = (I) => { const P = I.G.player; return !!P.vehicle && !P.passenger && !P.vehicle.air && !P.vehicle.boat && (I._carT || 0) > 9; };
const nearTo = (I, p, r) => !!p && Math.hypot(p.x - I.G.player.position.x, p.z - I.G.player.position.z) < r;
const GUIDE = [
  { id: 'mover', when: onFoot, text: (I) => { const d = I.G.input?.device; return d === 'touch' ? 'Mueve el {joystick} para andar y arrastra por la derecha de la pantalla para mirar. Mantén [CORRER] para correr.' : `Usa [W][A][S][D] para moverte, ${d === 'pad' ? 'el [Stick der.]' : 'el ratón'} para mirar y [Mayús] para correr.`; } },
  { id: 'piso', when: (I) => onFoot(I) && nearTo(I, I.G.world.places.safehouse, 45), times: 2, text: () => 'Tu piso está encima de la frutería. Ponte ante el portal de {Apartamentos Miramar} y pulsa [G] para subir.' },
  { id: 'casa', when: (I) => /^safehouse/.test(I.G.world.space?.id || ''), times: 1, ms: 8500, wait: 0, text: () => 'Esta es tu casa. En la {cama} duermes y guardas la partida, y en el {armario} te cambias de camisa. Pulsa [G] junto a cada cosa.' },
  { id: 'coche', when: (I) => onFoot(I) && nearTo(I, I.G.vehicles?.homeCar?.position, 60) && !I.G.vehicles.homeCar.wrecked, times: 2, text: () => 'El {Tronador} rojo aparcado en la acera es tuyo. Acércate y pulsa [F] para conducirlo.' },
  { id: 'camara', when: driving, times: 1, ms: 6500, wait: 4, text: () => 'Pulsa [C] para cambiar de cámara. La última es desde {el asiento del conductor}.' },
  { id: 'radio', when: driving, times: 1, ms: 5500, wait: 4, text: () => 'Pulsa [R] para cambiar de {emisora}. En el dial también cabe el silencio.' },
  { id: 'mapa', when: (I) => !I.G.world.space && (!I.G.player.vehicle || I.guide.has('radio') && I.guide.has('camara')), times: 2, text: () => 'Pulsa [M] para abrir el {mapa}. Desde ahí puedes marcar un destino en el GPS.' },
  { id: 'marisol', when: (I) => !I.G.world.space, times: 3, wait: 40, text: () => 'Marisol te espera en la {M amarilla} del radar. Cuando quieras empezar, ve a verla.' },
];
