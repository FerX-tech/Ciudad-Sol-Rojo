// SOL ROJO — Puerto Palmera. G.club: LA MEDUSA ELÉCTRICA, the nightclub of Doña Olvido Santacruz. An original venue inside an old
// salt warehouse: people climb aboard through a tunnel of light, look down on a sunken floor of light tiles, and a glass
// jellyfish hangs over it. Contract: DESIGN-V2.md, section 7. Tone: clothed variety artists, no sexual content.
//
// LAYOUT, local metres (origin = main door on the floor, +Z into the building, +X to the left of who walks in; the room is
// 44 x 29 x 9). Heights: entrance 0, terrace 0.6, dance floor 0, stage 1.3, mezzanine 3.8, office 3.4.
//   tunnel x -2..2 z 0..5 · dance floor x -6.5..6.5 z 8.5..23.5 · thrust x -1.5..1.5 z 17.6..23.5 (round head) · main stage z 23.5..29
//   DJ bell (10.4, 26) · bar x 18.2 z 7..20 · mezzanine x 12.6..22 · back of house x < -10: artists' door (-22, 15), corridor,
//   Olvido's dressing room z 7..13, dressing room z 17..29, light room (fuse box) z 0..6.6, office upstairs z 12.6..20.4
//
// ---------------------------------------------------------------- API FOR MISSIONS (everything is undone by club.reset())
//   club.inside · club.open (20:00-06:00, or club.forceOpen = true / false; null = by the clock)
//   club.beat, bpm, synced     music clock (audio.js drives it) · club.music(on)   the sound system
//   club.startShow(id, { now })   'marea' | 'farolillos' | 'perla' -> false if not inside. now: no wait for the timetable's announcement
//   club.stopShow({ bow })     ends it (bow: true lets them take their bow) · club.autoShow = false stops the timetable
//   club.show                  { id, name, t, dur, phase: 'wait' | 'run' | 'bow', beat } or null. Event 'club:show' { id, name }, 'club:showEnd' { id }
//   club.setLights(mode)       null (by the hour and the show) | 'out' power cut: emergency lamps only | 'only' dark room, show lights
//                              alone, moving slowly | 'red' the same in red | 'work' white working lights | 'club' | 'stage'
//   club.setFloor(pattern)     null | 'off' | 'ripple' | 'checks' | 'waves' | 'bars' | 'spiral' | 'sun'  · club.setScreen(name) null | keys of LED
//   club.setCrowd(on, { flee }) guests, background figures and the people on the floor. flee: the real ones run for the door
//                              (the background figures vanish at once: do it in the dark or under a fade)
//   club.setStaff(on)          bar, DJ, waiter, doorman, artists · club.setPerla(on)   the owner, Doña Olvido (switch her off when the
//                              mission brings its own) · club.people { dj, perla, bar[], floor[], cast[], ... } live peds
//   club.spots                 { name: [x, z, heading, y] } local places: actors, enemies, cover, dressing rooms, corridor (see SPOTS)
//   club.spot(name, { via })   -> world place { x, y, z, heading, space, door } for markers, givers, interiors.enter({ at })
//   club.at(x, z, y, h)        the same for any local point · club.local(pos) -> { x, y, z } local
//   club.spawn(name, opts)     npcs.spawnPed at a spot (room must be open) · club.enemySpots, coverSpots, exitSpots: lists of names
//   club.setFuse(on)           the big fuse in the light room (box at spot 'fuse') · club.setCable(on)  a glowing cable from the fuse box
//                              through the dressing room to the artists' door; club.cable = its local points
//   club.outside               places in the street for the door job: { doorL, doorR, queue: [...], stop, inside, fight: [...] } (world)
//   club.setQueue(on)          the guests waiting outside · club.setDoormen(on)
//   club.dance({ track, beats, level, name, rival, onDone(res) }) the dance game; res = { score, max, pct, combo, tips, cancelled }
//   club.addDrink(k)           blurred head (0..1), wears off by itself · club.reset()
import * as THREE from 'three';
import { CLUB, SPACE_Y } from './layout.js';
import { ClubFx } from './clubfx.js';
import { makeRng, canvasTexture, clamp, lerp, smoothstep, damp, wrapAngle, formatMoney, TAU } from './util.js';

export const CLUB_HOURS = [20, 6];   // opens, closes
const T = 0.6, STAGE = 1.3, MEZ = 3.8, OFF = 3.4, H = 9;                       // floor heights
const PIT = [-6.5, 6.5, 8.5, 23.5];
const PI = Math.PI;
const JELLY = { x: 0, y: 6.7, z: 12.6, r: 2.25 };
const BELL = { x: 10.4, z: 26, y: 1.2, r: 1.95, h: -2.5 };                      // DJ: heading of the booth (local)
const col = (h) => new THREE.Color(h);

// where people and things can be placed: [x, z, heading, height]
export const SPOTS = {
  entrance: [0, 1.6, 0, 0.2], tunnel: [0, 4, 0, 0.5], terrace: [0, 6.4, 0, T], cloak: [-5.6, 5.4, PI, T], floor: [0, 11.5, 0, 0], floorLeft: [4.6, 13, 0, 0], floorRight: [-4.6, 13, 0, 0],
  floorFront: [0, 15, 0, 0], floorBackL: [4.4, 21.6, 0, 0], floorBackR: [-4.4, 21.6, 0, 0], thrust: [0, 17.6, PI, STAGE], stage: [0, 25.4, PI, STAGE], stageL: [4.6, 25.4, PI, STAGE], stageR: [-4.6, 25.4, PI, STAGE], wing: [-9, 26.4, -PI / 2, STAGE], wingBack: [-12, 26.4, PI / 2, STAGE],
  dj: [8.1, 22.4, 0.5, T], bar: [17.1, 13.4, PI / 2, T], barLeft: [17.1, 18, PI / 2, T], barRight: [17.1, 8.8, PI / 2, T], lounge: [14.6, 21.6, PI, T], stairs: [6.2, 1.4, PI / 2, T], mezz: [13.6, 6, -PI / 2, MEZ], mezzFar: [13.6, 21, -PI / 2, MEZ], booth: [17, 13.2, PI / 2, MEZ],
  sideDoor: [-8.9, 15, PI / 2, T], corridor: [-15.4, 15, PI / 2, 0], corridorEnd: [-12.9, 15, PI / 2, 0], backDoor: [-20.4, 15, PI / 2, 0], spine: [-12.1, 19.4, 0, 0], perlaRoom: [-17.6, 10.4, PI, 0], perlaMirror: [-19.6, 9.6, -PI / 2, 0], perlaDoor: [-17, 12.4, PI, 0],
  dressing: [-17.8, 22.4, 0, 0], dressingDoor: [-17, 17.8, 0, 0], dressingFar: [-18, 27.2, PI, 0], mirrors: [-20.2, 23, -PI / 2, 0], racks: [-16.2, 26.6, PI / 2, 0], fuse: [-19.6, 1.7, PI, 0], lightRoom: [-15, 3.6, -PI / 2, 0], lightDoor: [-11.4, 7.6, PI, 0], officeStairs: [-11.4, 8, -PI / 2, 0],
  office: [-14.4, 16.6, -PI / 2, OFF], officeWindow: [-11.2, 16.4, PI / 2, OFF], desk: [-16.2, 16.4, -PI / 2, OFF], safe: [-19.4, 19.2, -PI / 2, OFF],
};
export const ENEMY_SPOTS = ['tunnel', 'cloak', 'terrace', 'sideDoor', 'wing', 'stairs', 'mezz', 'mezzFar', 'lounge', 'barLeft', 'stageL', 'stageR'];
export const COVER_SPOTS = ['floorBackL', 'floorBackR', 'barRight', 'barLeft', 'dj', 'cloak'];
export const EXIT_SPOTS = ['entrance', 'backDoor'];
// the cable a saboteur would leave: fuse box -> light room -> stairs hall -> dressing room -> corridor -> artists' door
export const CABLE = [[-19.6, 0.6], [-18.2, 2.4], [-14.6, 3.2], [-11.4, 5.2], [-11.2, 8.6], [-12.6, 12.6], [-12.4, 17.6], [-13.4, 19.8], [-15.4, 20], [-18.4, 21.8], [-18.6, 19.2], [-17, 17.2], [-17.2, 15.4], [-19.2, 14.7], [-21.6, 15]];

// ================================================================================================ music of the house (audio.registerTrack)
const TRACKS = [
  { id: 'club_marea', name: 'Marea alta (en directo)', genre: 'House', bpm: 122, swing: 0.1, seed: 12219, scale: 'minor', keys: [57, 60], progs: [[0, 3, 5, 4], [0, 5, 3, 4]], chord: 4, form: ['build', 'drop', 'drop2', 'break', 'drop', 'drop2'], hook: 'marea', pump: 0.18, perc: 1, vox: 1, delaySteps: 3, delayFb: 0.4, delayWet: 0.26, verb: 0.18 },
  { id: 'club_faro', name: 'Los Farolillos (en directo)', genre: 'Electro house', bpm: 126, swing: 0, seed: 12627, scale: 'minor', keys: [52, 55], progs: [[0, 0, 5, 6], [0, 2, 5, 6]], chord: 3, form: ['build', 'drop', 'drop2', 'break', 'drop2', 'drop'], hook: 'farol', pump: 0.12, perc: 0, bright: 1, verb: 0.12 },
  { id: 'club_perla', name: 'Olvido canta (en directo)', genre: 'Disco lento', bpm: 104, swing: 0.12, seed: 10409, scale: 'dorian', keys: [50, 52], progs: [[0, 3, 0, 3], [1, 4, 0, 5]], chord: 4, form: ['verse', 'drop', 'verse', 'drop2', 'drop'], hook: 'perla', pump: 0.45, perc: 1, sing: 1, delaySteps: 6, delayFb: 0.32, delayWet: 0.2, verb: 0.24, trim: 0.7 },
  { id: 'club_salitre', name: 'Salitre', genre: 'Deep house', bpm: 118, swing: 0.16, seed: 11831, scale: 'dorian', keys: [53, 58, 51], progs: [[0, 3, 1, 4], [0, 2, 3, 4]], chord: 4, form: ['groove', 'verse', 'drop', 'groove', 'break', 'build', 'drop2', 'drop'], pump: 0.3, perc: 1, verb: 0.24, delayWet: 0.3,
    hook: [[0, 4, 2], [3, 6, 1], [4, 7, 4], [10, 6, 2], [12, 4, 3], [16, 2, 2], [19, 4, 1], [20, 6, 4], [26, 7, 1], [27, 9, 2], [30, 7, 2]] },
  { id: 'club_grua', name: 'Grúa número nueve', genre: 'Electro', bpm: 128, swing: 0, seed: 12809, scale: 'minor', keys: [50, 53], progs: [[0, 0, 6, 5], [0, 6, 3, 4]], chord: 3, form: ['groove', 'build', 'drop2', 'drop', 'break', 'build', 'drop2', 'drop2'], pump: 0.1, perc: 0, bright: 1, verb: 0.1,
    hook: [[0, 7, 1], [2, 7, 1], [4, 7, 1], [6, 9, 1], [7, 8, 1], [10, 4, 2], [13, 6, 1], [16, 7, 1], [18, 7, 1], [20, 11, 2], [23, 9, 1], [24, 8, 2], [28, 6, 1], [30, 4, 2]] },
  { id: 'club_siesta', name: 'Siesta a ciento veinte', genre: 'Nu disco', bpm: 120, swing: 0.08, seed: 12041, scale: 'major', keys: [55, 53, 58], progs: [[0, 5, 3, 4], [3, 4, 2, 5]], chord: 4, form: ['verse', 'groove', 'drop', 'verse', 'break', 'build', 'drop2', 'drop'], pump: 0.24, perc: 1, vox: 1, verb: 0.2,
    hook: [[0, 9, 2], [3, 8, 1], [4, 7, 2], [7, 4, 1], [8, 5, 4], [14, 7, 2], [16, 9, 2], [19, 11, 1], [20, 9, 4], [26, 8, 2], [28, 7, 4]] },
];
const REQUESTS = [['medusa', 'La residente. Suena cuando nadie pide nada, y nadie se queja.'], ['club_salitre', 'Lenta y con sal. Para bailar mirando al suelo como si fuera el mar.'], ['club_grua', 'Compuesta con la grúa nueve del puerto. La grúa cobra derechos.'], ['club_siesta', 'Alegre como quien se despierta a las seis de la tarde.']];

// ================================================================================================ light of the room
// No three.js light touches the club: one block of uniforms describes 12 moving beams, a set of fixed lamps by zone, the big
// screen and the floor, and every surface adds them up in its shader. So nothing recompiles, beams cost nothing on the CPU and the
// same surfaces drawn again upside down under the glass floor are its reflection, lit exactly like the real ones.
const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const NS = 30, NH = 15;                                                                  // fixed lamps
const CU = {                                                                    // shared uniforms
  uT: { value: 0 }, uB: { value: 0 }, uPulse: { value: 0 }, uNeon: { value: 1 }, uWork: { value: 0 }, uEmer: { value: 0 }, uHouse: { value: 1 },
  uAmb: { value: col('#2a1a4a') }, uAmbG: { value: col('#120a1e') }, uC0: { value: col('#ff3d8b') }, uC1: { value: col('#2de2e6') }, uC2: { value: col('#ffb13d') },
  uLedA: { value: col('#000000') }, uFloorA: { value: col('#000000') }, uEye: { value: V3() }, uLed: { value: new THREE.Vector4(0, 0, 0, 1) }, uFloor: { value: new THREE.Vector4(0, 0, 0, 1) },
  uTrail: { value: new THREE.Vector4(0, 0, 0, 0) },                             // dancer on the floor: x, z, strength
  uLp: { value: [] }, uLd: { value: [] }, uLc: { value: [] }, uLl: { value: [] }, uSp: { value: [] }, uSc: { value: [] }, uAtlas: { value: null }, uCrowdHit: { value: 0 },
};
for (let i = 0; i < 12; i++) { CU.uLp.value.push(V3(0, 8, 14)); CU.uLd.value.push(V3(0, -1, 0)); CU.uLc.value.push(V3()); CU.uLl.value.push(new THREE.Vector2(12, 0.12)); }
for (let i = 0; i < NS; i++) { CU.uSp.value.push(new THREE.Vector4(0, -50, 0, 1)); CU.uSc.value.push(new THREE.Vector4(0, 0, 0, -1)); }

const GL_NOISE = `
float h21( vec2 p ) { p = fract( p * vec2( 123.34, 456.21 ) ); p += dot( p, p + 45.32 ); return fract( p.x * p.y ); }
float vno( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( h21( i ), h21( i + vec2( 1, 0 ) ), f.x ), mix( h21( i + vec2( 0, 1 ) ), h21( i + vec2( 1, 1 ) ), f.x ), f.y ); }
vec3 hue3( float h ) { return clamp( abs( mod( h * 6.0 + vec3( 0.0, 4.0, 2.0 ), 6.0 ) - 3.0 ) - 1.0, 0.0, 1.0 ); }
`;
const GL_UNI = `
uniform float uT, uB, uPulse, uNeon, uWork, uEmer, uHouse; uniform vec3 uAmb, uAmbG, uC0, uC1, uC2, uLedA, uFloorA, uEye; uniform vec4 uLed;
uniform vec3 uLp[NB], uLd[NB], uLc[NB]; uniform vec2 uLl[NB]; uniform vec4 uSp[NS], uSc[NS];
`;
// what the big screen shows. q.x -1..1, q.y 0..1. All drawn here: tide, lanterns, Olvido's fan, jellyfish, test card
const GL_LED = `
vec3 jellyPic( vec2 p, float b ) { // pink bell, cyan tentacles, amber heart
  float beat = pow( 1.0 - fract( b ), 2.0 ); vec3 c = vec3( 0.0 ); float w = 0.62 + 0.05 * beat, h = 0.42 - 0.03 * beat;
  float r = length( p / vec2( w, h ) ), top = step( 0.0, p.y + 0.02 );
  c += uC0 * top * ( smoothstep( 0.07, 0.0, abs( r - 1.0 ) ) * 1.3 + smoothstep( 1.0, 0.2, r ) * 0.22 );
  c += uC0 * top * smoothstep( 0.05, 0.0, abs( abs( p.x / w ) - 0.5 * sqrt( max( 0.0, 1.0 - p.y * p.y / ( h * h ) ) ) ) ) * step( r, 1.0 ) * 0.7;
  c += uC2 * smoothstep( 0.16, 0.02, length( p - vec2( 0.0, 0.12 ) ) ) * ( 0.7 + beat );
  for ( int i = 0; i < 8; i++ ) { float f = ( float( i ) - 3.5 ) / 3.5, s = clamp( -p.y / 0.62, 0.0, 1.0 ), x = f * w * 0.88 * ( 1.0 - 0.25 * s ) + sin( s * 5.0 + b * 0.8 + float( i ) * 0.7 ) * 0.075 * s;
    float on = 0.35 + 1.6 * pow( max( 0.0, 1.0 - fract( ( b - float( i ) ) / 8.0 ) ), 5.0 ); c += uC1 * smoothstep( 0.026, 0.004, abs( p.x - x ) ) * step( p.y, 0.0 ) * step( -0.62, p.y ) * on; }
  return c; }
vec3 screen( vec2 q, float prog ) {
  vec2 p = vec2( q.x, ( q.y - 0.5 ) * 0.95 ); vec3 c = vec3( 0.0 ); float e = uLed.w, bt = pow( 1.0 - fract( uB ), 2.0 );
  if ( prog < 0.5 ) { // the house picture: jellyfish over slow water
    float y = q.y; for ( int i = 0; i < 4; i++ ) { float f = float( i ), w = 0.12 + f * 0.1 + 0.035 * sin( q.x * ( 5.0 + f ) + uT * ( 0.5 + 0.2 * f ) + f * 2.0 ); c += mix( uC1, uC0, f / 3.0 ) * smoothstep( 0.03, 0.0, abs( y - w ) ) * ( 0.42 - 0.07 * f ); }
    c += jellyPic( ( p - vec2( 0.0, 0.1 ) ) * 1.25, uB ) * 0.95; c += uC1 * 0.05 * ( 1.0 - q.y );
  } else if ( prog < 1.5 ) { // Marea alta: the tide climbs the screen, foam on every bar, a low moon
    float lv = 0.2 + 0.16 * sin( uB * 0.196 ) + 0.1 * e; c = mix( vec3( 0.01, 0.02, 0.09 ), vec3( 0.1, 0.02, 0.13 ), q.y );
    float m = length( ( p - vec2( 0.42, 0.24 ) ) * vec2( 1.0, 1.05 ) ); c += vec3( 1.0, 0.83, 0.62 ) * smoothstep( 0.13, 0.12, m ) + vec3( 1.0, 0.35, 0.5 ) * 0.1 / ( 0.25 + m * 4.0 );
    for ( int i = 0; i < 6; i++ ) { float f = float( i ), k = f / 5.0, w = lv + 0.24 - k * 0.42 + ( 0.05 + 0.03 * k ) * sin( q.x * ( 3.0 + f * 1.3 ) + uB * ( 0.4 + 0.12 * f ) * ( mod( f, 2.0 ) < 0.5 ? 1.0 : -1.0 ) + f * 1.7 ) + 0.018 * sin( q.x * 17.0 + uB * 1.57 + f );
      float d = w - q.y; vec3 a = mix( mix( uC1, vec3( 0.04, 0.1, 0.5 ), 0.55 ), mix( uC0, vec3( 0.05, 0.02, 0.2 ), 0.5 ), k ); c = mix( c, a * ( 0.16 + 0.5 * k ) * exp( -max( d, 0.0 ) * 3.2 ) , smoothstep( 0.0, 0.008, d ) ); c += mix( vec3( 1.0 ), uC1, 0.35 ) * smoothstep( 0.014, 0.0, abs( d ) ) * ( 0.5 + 0.9 * bt * step( 0.5, k ) ); }
  } else if ( prog < 2.5 ) { // Los Farolillos: strings of lanterns that answer the kick
    vec2 g = vec2( q.x * 6.0, q.y * 5.0 ); g.y += 0.22 * cos( q.x * 3.0 ) ; vec2 id = floor( g ), f = fract( g ) - 0.5; float n = h21( id ), ph = mod( id.x + id.y + floor( uB ), 4.0 );
    float on = ph < 0.5 ? 1.0 : 0.1; vec3 a = n < 0.4 ? uC2 : n < 0.72 ? uC0 : uC1; float r = length( f * vec2( 1.25, 1.0 ) ); c += a * smoothstep( 0.34, 0.27, r ) * ( 0.22 + 1.25 * on * ( 0.35 + 0.65 * bt ) ) * ( 0.62 + 0.38 * smoothstep( 0.1, 0.0, abs( fract( f.y * 6.0 ) - 0.5 ) - 0.32 ) ); c += a * on * 0.05 / ( 0.06 + r * r * 3.0 ) * bt;
    c += vec3( 0.5, 0.35, 0.6 ) * smoothstep( 0.03, 0.0, abs( f.y - 0.44 + 0.05 * cos( f.x * 6.28 ) ) ) * 0.25; float sc = fract( uB / 8.0 ); c += uC1 * smoothstep( 0.05, 0.0, abs( q.x * 0.5 + 0.5 - sc ) ) * 0.5;
  } else if ( prog < 3.5 ) { // Olvido canta: a fan of gold and wine that opens with the phrase
    vec2 o = p + vec2( 0.0, 0.5 ); float a = atan( o.x, o.y ), r = length( o ), n = 15.0, k = a / 2.7 * n, f = abs( fract( k ) - 0.5 ) * 2.0, id = floor( k ); float open = 0.72 + 0.28 * sin( uB * 0.3927 );
    float in1 = smoothstep( 1.02, 1.0, abs( a ) / ( 1.45 * open ) ); float ed = 0.86 + 0.05 * sqrt( max( 0.0, 1.0 - f * f ) ); c = vec3( 0.09, 0.008, 0.03 ) * ( 1.2 - q.y );
    vec3 w = mix( vec3( 0.62, 0.03, 0.14 ), vec3( 0.95, 0.16, 0.24 ), 1.0 - f ); c = mix( c, w * ( 0.35 + 0.5 * r ), in1 * smoothstep( ed, ed - 0.01, r ) ); vec3 gold = vec3( 1.0, 0.68, 0.26 );
    c += gold * in1 * smoothstep( ed, ed - 0.01, r ) * smoothstep( 0.8, 1.0, f ) * 0.9; c += gold * in1 * smoothstep( 0.016, 0.0, abs( r - ed ) ) * 1.3; c += gold * in1 * smoothstep( 0.01, 0.0, abs( r - 0.4 ) ) + gold * smoothstep( 0.13, 0.1, r );
    vec2 sg = floor( q * vec2( 46.0, 26.0 ) ); c += gold * step( 0.985, h21( sg + floor( uB * 2.0 ) ) ) * 1.4;
  } else if ( prog < 4.5 ) { // DJ: rings of the bell sinking into the deep
    float r = length( p * vec2( 1.0, 1.15 ) ), z = fract( log( r + 0.02 ) * 1.6 - uB * 0.125 ), a = atan( p.y, p.x ); float s = step( 0.5, fract( a / 6.2832 * 12.0 + floor( log( r + 0.02 ) * 1.6 - uB * 0.125 ) * 0.5 + uB * 0.03 ) );
    c = mix( uC0, uC1, s ) * smoothstep( 0.5, 0.42, abs( z - 0.5 ) * ( 1.35 - 0.5 * bt * e ) ) * smoothstep( 0.03, 0.5, r ) * 0.75; c += uC2 * smoothstep( 0.12 + 0.05 * bt, 0.05, r );
  } else if ( prog < 5.5 ) { // working hours: test card
    vec2 g = floor( q * vec2( 4.0, 1.0 ) + vec2( 4.0, 0.0 ) ); c = hue3( g.x / 8.0 ) * 0.28 * step( 0.3, q.y ); c += vec3( 0.25 ) * smoothstep( 0.012, 0.0, abs( length( p ) - 0.38 ) ); c += vec3( 0.16 ) * step( q.y, 0.26 ) * step( 0.5, fract( q.x * 8.0 ) );
  } else if ( prog < 6.5 ) { // a red sun going down into the sea
    c = mix( vec3( 0.5, 0.09, 0.05 ), vec3( 0.1, 0.01, 0.08 ), smoothstep( 0.2, 1.0, q.y ) ); vec2 s = p - vec2( 0.0, 0.02 + 0.05 * sin( uT * 0.1 ) ); float r = length( s ); float cut = step( 0.0, sin( s.y * 60.0 + 1.2 ) + 0.55 + s.y * 5.0 ); c += vec3( 1.0, 0.16, 0.05 ) * smoothstep( 0.34, 0.33, r ) * cut * 1.5 + vec3( 1.0, 0.2, 0.05 ) * 0.05 / ( 0.1 + r * r * 2.5 );
    float d = q.y - 0.3 - 0.01 * sin( q.x * 20.0 + uT * 2.0 ); c = mix( c, vec3( 0.12, 0.01, 0.05 ) + vec3( 1.0, 0.22, 0.06 ) * step( 0.55, vno( vec2( q.x * 5.0, q.y * 40.0 - uT * 1.5 ) ) ) * smoothstep( 0.5, 0.0, abs( q.x ) - 0.1 ) * 0.8, step( d, 0.0 ) );
  }
  return c * uLed.z; }
`;
// sum of everything that shines on a point. e = eye, ro = roughness, zn = zone (0 = the hall). Returns diffuse, adds the glints to sp
const GL_LIGHT = `
vec3 clubLight( vec3 p, vec3 n, vec3 e, float ro, float zn, inout vec3 sp ) {
  float up = n.y * 0.5 + 0.5, hall = step( zn, 0.5 ); vec3 d = mix( uAmbG, uAmb, up ) * mix( 0.55, 1.0, hall ), v = normalize( e - p ); float gl = mix( 90.0, 7.0, ro ), gk = ( 1.0 - ro ) * ( 1.0 - ro );
  if ( hall > 0.5 ) {
    // the screen, a window of coloured light behind the stage
    vec3 q = vec3( clamp( p.x, -5.5, 5.5 ), clamp( p.y, 2.2, 7.0 ), 28.7 ) - p; float r2 = dot( q, q ); vec3 l = q / sqrt( r2 + 1e-4 ); d += uLedA * ( max( 0.0, dot( n, l ) ) * 0.8 + 0.2 ) * 26.0 / ( r2 + 26.0 ) * smoothstep( 29.0, 26.5, p.z );
    // the glass floor lights what is above it from below
    q = vec3( clamp( p.x, -6.0, 6.0 ), 0.0, clamp( p.z, 9.0, 23.0 ) ) - p; r2 = dot( q, q ) + 0.4; l = q / sqrt( r2 ); d += uFloorA * ( max( 0.0, dot( n, l ) ) * 0.85 + 0.12 ) * 5.0 / ( r2 + 4.0 );
    for ( int i = 0; i < NB; i++ ) { vec3 dl = p - uLp[ i ]; float r = length( dl ); l = dl / r; float c = dot( l, uLd[ i ] ), s = smoothstep( cos( uLl[ i ].y * 1.25 ), cos( uLl[ i ].y * 0.6 ), c ); if ( s > 0.0 ) { vec3 k = uLc[ i ] * s * 30.0 / ( 14.0 + r * r * 0.25 ); d += k * max( 0.0, -dot( n, l ) ); sp += k * gk * pow( max( 0.0, dot( reflect( l, n ), v ) ), gl ); } }
  }
  int i0 = hall > 0.5 ? 0 : NH, i1 = hall > 0.5 ? NH : NS; for ( int i = i0; i < i1; i++ ) { if ( abs( uSc[ i ].w - zn ) > 0.4 ) continue; vec3 q = uSp[ i ].xyz - p; float r2 = dot( q, q ), R = uSp[ i ].w, f = max( 0.0, 1.0 - r2 / ( R * R ) ); if ( f <= 0.0 ) continue; vec3 l = q / sqrt( r2 + 1e-4 ); vec3 k = uSc[ i ].rgb * f * f * 6.0 / ( r2 + 3.0 ); d += k * ( max( 0.0, dot( n, l ) ) * 0.85 + 0.15 ); sp += k * gk * pow( max( 0.0, dot( reflect( -l, n ), v ) ), gl ); }
  d += vec3( 0.9, 0.93, 1.0 ) * uWork * ( 0.3 + 0.42 * up ) * hall;
  return d; }
// what a polished surface sees of the room along r: screen, bar aquarium, ceiling glow
vec3 clubMirror( vec3 p, vec3 r ) { vec3 c = mix( uAmbG, uAmb, r.y * 0.5 + 0.5 ) * 0.6; float t = ( 28.7 - p.z ) / max( r.z, 1e-3 ); vec3 q = p + r * t; if ( r.z > 0.02 ) c += uLedA * 1.1 * smoothstep( 9.5, 3.0, abs( q.x ) ) * smoothstep( 0.0, 4.4, q.y ) * smoothstep( 11.0, 5.0, q.y );
  t = ( 20.4 - p.x ) / max( r.x, 1e-3 ); q = p + r * t; if ( r.x > 0.02 && p.x < 20.0 ) c += vec3( 0.05, 0.42, 0.6 ) * uNeon * uHouse * smoothstep( 6.4, 7.4, q.z ) * smoothstep( 20.6, 19.6, q.z ) * smoothstep( 1.3, 1.8, q.y ) * smoothstep( 3.7, 3.1, q.y );
  return c; }
`;
const GL_OUT = `
#include <tonemapping_fragment>
#include <colorspace_fragment>
`;
// ---- solid surfaces. aM: x = kind, y = roughness, z = glow, w = channel of the glow · aC.a = zone · aU = metres, or the atlas for kind 8
//  0 plain 1 velvet 2 planks 3 terrazzo 4 screen 6 carpet 7 lime wall 8 atlas 9 tiles 10 metal 12 glass block 13 deep water 14 sequins 15 stage boards
//  channels: 0 steady 1 pulse 2 chase along u 3 only with the house lights 4 mirror bulbs (always) 5 emergency 6 chase of the runway
const SOLID_VS = `
attribute vec4 aC, aM; attribute vec2 aU; varying vec3 vP, vN, vE; varying vec4 vC, vM; varying vec2 vU; uniform vec3 uEye;
void main() { vP = position; vN = normal; vC = aC; vM = aM; vU = aU; float f = modelMatrix[ 1 ][ 1 ] < 0.0 ? -1.0 : 1.0; vE = vec3( uEye.x, uEye.y * f, uEye.z ); gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }`;
const SOLID_FS = GL_UNI + GL_NOISE + GL_LED + GL_LIGHT + `
uniform sampler2D uAtlas; varying vec3 vP, vN, vE; varying vec4 vC, vM; varying vec2 vU;
void main() {
  vec3 n = normalize( vN ), alb = vC.rgb, em = vec3( 0.0 ), sp = vec3( 0.0 ); float k = floor( vM.x + 0.5 ), ro = vM.y, zn = floor( vC.a + 0.5 ); vec3 v = normalize( vE - vP ); if ( dot( n, v ) < 0.0 ) n = -n; float fr = pow( 1.0 - max( 0.0, dot( n, v ) ), 4.0 ); vec2 u = vU; float px = length( fwidth( u ) );
  if ( k == 1.0 ) { float s = pow( 1.0 - abs( dot( n, v ) ), 1.6 ); alb *= 0.55 + 1.5 * s + 0.12 * ( vno( u * vec2( 60.0, 9.0 ) ) - 0.5 ) * smoothstep( 0.05, 0.0, px ); }
  else if ( k == 2.0 || k == 15.0 ) { float w = k == 2.0 ? 0.16 : 0.22, id = floor( u.x / w ), f = fract( u.x / w ), g = h21( vec2( id, 3.0 ) ); float j = fract( u.y / 1.9 + g ); float ln = max( smoothstep( 0.06, 0.0, min( f, 1.0 - f ) ), smoothstep( 0.008, 0.0, min( j, 1.0 - j ) ) ) * smoothstep( 0.12, 0.02, px ); alb *= ( 0.8 + 0.35 * h21( vec2( id, floor( u.y / 1.9 + g ) ) ) ) * ( 0.88 + 0.24 * vno( vec2( u.x * 40.0, u.y * 2.5 + id * 7.0 ) ) * smoothstep( 0.05, 0.0, px ) ) * ( 1.0 - 0.6 * ln ); ro = clamp( ro + 0.12 * vno( u * 7.0 ), 0.0, 1.0 ); }
  else if ( k == 3.0 ) { vec2 g = u * 26.0; float a = h21( floor( g + 0.35 * vec2( vno( g * 1.3 ), vno( g * 1.3 + 9.0 ) ) ) ); vec3 chip = a > 0.93 ? uC0 * 0.35 + 0.12 : a > 0.86 ? uC1 * 0.3 + 0.1 : vec3( 0.42 ); float s = smoothstep( 0.035, 0.008, px ); alb = mix( alb, chip * vC.rgb * 7.0, step( 0.8, a ) * s * 0.75 ); vec2 t = abs( fract( u / 2.4 ) - 0.5 ); alb *= 1.0 - 0.5 * smoothstep( 0.4965, 0.499, max( t.x, t.y ) ) * smoothstep( 0.1, 0.01, px ); }
  else if ( k == 4.0 ) { vec2 q = vec2( u.x, u.y ), g = q * vec2( 210.0, 192.0 ), f = fract( g ) - 0.5; vec3 c = screen( vec2( ( floor( g.x ) + 0.5 ) / 210.0, ( floor( g.y ) + 0.5 ) / 192.0 ), uLed.x ); float far = smoothstep( 0.2, 0.6, length( fwidth( g ) ) ); c *= mix( smoothstep( 0.5, 0.3, length( f ) ) * 1.9, 1.0, far ); em = c * 1.55; alb = vec3( 0.01 ); ro = 0.35; vec2 pn = abs( fract( u * vec2( 6.5, 6.0 ) ) - 0.5 ); em *= 1.0 - 0.35 * smoothstep( 0.49, 0.497, max( pn.x, pn.y ) ); }
  else if ( k == 6.0 ) { vec2 g = u * 1.35; g.x += mod( floor( g.y ), 2.0 ) * 0.5; vec2 f = fract( g ) - vec2( 0.5, 0.0 ); float r = length( f * vec2( 1.0, 1.15 ) ), w = 0.0; for ( int i = 0; i < 4; i++ ) w = max( w, smoothstep( 0.022 + px, 0.008, abs( r - 0.16 - 0.115 * float( i ) ) ) ); alb = mix( alb, vec3( 0.5, 0.25, 0.09 ) * ( 0.4 + length( vC.rgb ) * 2.0 ), w * 0.7 * step( r, 0.53 ) ); alb *= 0.75 + 0.5 * vno( u * 90.0 ) * smoothstep( 0.02, 0.0, px ) + 0.1; }
  else if ( k == 7.0 ) { float a = vno( u * 1.1 ) * 0.5 + vno( u * 5.0 ) * 0.3 + vno( u * 23.0 ) * 0.2; vec2 b = vec2( u.x / 0.52 + mod( floor( u.y / 0.24 ), 2.0 ) * 0.5, u.y / 0.24 ), f = abs( fract( b ) - 0.5 ); float bare = smoothstep( 0.6, 0.72, vno( u * 0.6 + 3.0 ) ) , jn = max( smoothstep( 0.46, 0.49, f.x ), smoothstep( 0.42, 0.48, f.y ) ) * smoothstep( 0.1, 0.02, px ); alb *= 0.72 + 0.5 * a; alb = mix( alb, vec3( 0.32, 0.15, 0.1 ) * ( 0.6 + 0.7 * h21( floor( b ) ) ) * ( 1.0 - 0.6 * jn ), bare * 0.8 ); alb *= mix( 0.6, 1.0, smoothstep( 0.0, 1.3, u.y ) ); }
  else if ( k == 8.0 ) { vec4 t = texture2D( uAtlas, u ); if ( t.a < 0.4 ) discard; alb *= t.rgb; }
  else if ( k == 9.0 ) { vec2 g = u / 0.15, f = abs( fract( g ) - 0.5 ); float jn = smoothstep( 0.45, 0.48, max( f.x, f.y ) ) * smoothstep( 0.4, 0.1, length( fwidth( g ) ) ); alb *= ( 0.85 + 0.25 * h21( floor( g ) ) ) * ( 1.0 - 0.45 * jn ); ro = mix( ro, 0.9, jn ); }
  else if ( k == 10.0 ) { alb *= 0.75 + 0.4 * vno( vec2( u.x * 70.0, u.y * 1.5 ) ) * smoothstep( 0.05, 0.0, px ); }
  else if ( k == 12.0 ) { vec2 g = u / 0.3, id = floor( g ), f = fract( g ) - 0.5; float ed = max( abs( f.x ), abs( f.y ) ), jn = smoothstep( 0.44, 0.48, ed ), w = sin( u.x * 1.6 - uT * 0.9 + sin( u.y * 2.2 + uT * 0.6 ) ) * 0.5 + 0.5; float ch = pow( max( 0.0, 1.0 - fract( ( uB - u.x * 0.5 ) / 4.0 ) ), 4.0 ); float len = 0.6 + 0.6 * smoothstep( 0.1, 0.4, abs( length( f + 0.12 * vec2( sin( uT + id.x ), cos( uT * 0.8 + id.y ) ) ) - 0.05 ) ); em = mix( uC1, uC0, w ) * ( 0.16 + 0.8 * ch ) * len * ( 1.0 - jn ) * uNeon * uHouse; alb = mix( vec3( 0.12, 0.13, 0.17 ), vec3( 0.04 ), jn ); ro = 0.15; }
  else if ( k == 13.0 ) { float y = u.y; vec2 w = u * 1.7 + vec2( uT * 0.08, uT * 0.05 ); float ca = pow( 1.0 - abs( vno( w * 2.0 ) + vno( w * 3.3 - uT * 0.2 ) - 1.0 ), 9.0 ); float ray = pow( vno( vec2( u.x * 1.4 + ( 2.2 - y ) * 0.25 + uT * 0.12, 1.0 ) ), 2.0 ) * smoothstep( 0.0, 2.2, y ); em = mix( vec3( 0.006, 0.05, 0.14 ), vec3( 0.03, 0.38, 0.52 ), smoothstep( 0.0, 2.3, y ) ) * vC.rgb + vec3( 0.2, 0.75, 0.85 ) * ( ca * 0.1 + ray * 0.35 ) * vC.rgb; em *= uNeon * uHouse; alb *= 0.05; }
  else if ( k == 14.0 ) { vec2 g = u / 0.035, id = floor( g ); vec2 r = vec2( h21( id ), h21( id + 7.0 ) ) - 0.5; vec3 m = normalize( n + 0.55 * vec3( r.x, r.y, r.x * r.y ) ); alb *= 0.4 + 1.2 * pow( max( 0.0, dot( m, v ) ), 6.0 ) + 2.5 * step( 0.965, fract( h21( id + 3.0 ) + uT * 0.15 + dot( v, vec3( 3.0, 5.0, 2.0 ) ) ) ); ro = 0.35; }
  // ---- glow
  if ( vM.z > 0.0 ) { float c = floor( vM.w + 0.5 ), g = vM.z; if ( c < 0.5 ) g *= uNeon; else if ( c < 1.5 ) g *= uNeon * ( 0.55 + 0.75 * uPulse ); else if ( c < 2.5 ) g *= uNeon * ( 0.3 + 1.5 * pow( max( 0.0, 1.0 - fract( uB / 8.0 - u.x ) ), 5.0 ) ); else if ( c < 3.5 ) g *= uNeon * uHouse; else if ( c < 4.5 ) g *= uNeon; else if ( c < 5.5 ) g *= 0.45 + 0.9 * uEmer; else g *= uNeon * ( 0.35 + 1.4 * pow( max( 0.0, 1.0 - fract( uB / 2.0 - u.x * 0.25 ) ), 3.0 ) );
    em += alb * g; alb *= 1.0 - 0.8 * min( 1.0, g ); }
  vec3 df = clubLight( vP, n, vE, ro, zn, sp ), r = reflect( -v, n ); float gk = ( 1.0 - ro ) * ( 1.0 - ro ); vec3 f0 = k == 10.0 ? alb : vec3( 0.04 );
  vec3 c = alb * df * ( k == 10.0 ? 0.6 : 1.0 ) + sp * ( k == 10.0 ? alb * 2.0 : vec3( 0.5 ) ) + em;
  if ( zn < 0.5 ) c += clubMirror( vP, r ) * mix( f0, vec3( 1.0 ), fr * 0.8 ) * gk * ( k == 10.0 ? 1.6 : 1.0 ); else c += df * mix( f0, vec3( 0.6 ), fr ) * gk * 0.7;
  gl_FragColor = vec4( c, 1.0 );` + GL_OUT + '}';

// ---- the light-tile floor: 13 x 15 frosted glass tiles over the mirrored room
const FLOOR_VS = `varying vec3 vP; void main() { vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }`;
const FLOOR_FS = GL_UNI + GL_NOISE + GL_LIGHT + `
uniform vec4 uFloor, uTrail; uniform float uSolid; varying vec3 vP;
vec3 tile( vec2 id, float p ) { vec2 c = id - vec2( 6.0, 7.0 ); float r = length( c ), b = uB, fb = 1.0 - fract( b ), n = h21( id ); vec3 o = vec3( 0.0 );
  if ( p < 0.5 ) return o;
  if ( p < 1.5 ) { float w = fract( ( r - b * 3.0 ) / 12.0 ); float w2 = fract( ( r - b * 3.0 + 6.0 ) / 12.0 ); o = uC1 * pow( w, 6.0 ) * 1.3 + uC0 * pow( w2, 6.0 ) * 1.3 + mix( uC0, uC1, n ) * 0.07; }
  else if ( p < 2.5 ) { float s = mod( id.x + id.y + floor( b ), 2.0 ); o = mix( uC0, uC1, mod( floor( b / 4.0 ), 2.0 ) ) * s * ( 0.25 + 0.95 * fb * fb ) + uC2 * ( 1.0 - s ) * 0.12; }
  else if ( p < 3.5 ) { float w = sin( id.x * 0.55 + b * 0.785 ) + sin( id.y * 0.5 - b * 0.55 + id.x * 0.2 ); o = mix( vec3( 0.02, 0.06, 0.3 ), uC1, smoothstep( -0.6, 1.3, w ) ) * ( 0.25 + 0.6 * smoothstep( -0.4, 1.6, w ) ) + vec3( 0.8 ) * smoothstep( 1.45, 1.9, w ) + uC0 * smoothstep( -1.2, -1.9, w ) * 0.5; }
  else if ( p < 4.5 ) { float h = ( 0.35 + 0.65 * h21( vec2( id.x, floor( b * 2.0 ) ) ) ) * ( 0.55 + 0.45 * fb ) * 15.0; o = mix( uC1, uC0, id.y / 14.0 ) * smoothstep( h, h - 1.0, id.y ) * 0.9 + uC2 * step( abs( id.y - floor( h ) ), 0.5 ) * 0.9; }
  else if ( p < 5.5 ) { float a = atan( c.y, c.x ) / 6.2832 + r * 0.05 - b * 0.0625, f = fract( a * 3.0 ); o = mix( uC0, uC1, smoothstep( 0.3, 0.7, f ) ) * pow( abs( f - 0.5 ) * 2.0, 1.5 ) * 1.0; }
  else { float s = smoothstep( 7.5, 0.0, r + 0.6 * sin( b * 0.785 ) ); o = mix( vec3( 0.25, 0.01, 0.02 ), vec3( 1.0, 0.24, 0.05 ), s * s ) * ( 0.12 + 1.1 * s ); }
  return o; }
void main() { vec2 g = vec2( vP.x + 6.5, vP.z - 8.5 ), id = floor( g ), f = fract( g ) - 0.5; vec3 v = normalize( uEye - vP ); float ct = max( 0.0, v.y ), fr = pow( 1.0 - ct, 3.0 );
  float ed = max( abs( f.x ), abs( f.y ) ), aa = clamp( length( fwidth( g ) ), 0.002, 0.3 ), frame = smoothstep( 0.468 - aa * 0.5, 0.468 + aa * 0.5, ed );
  vec3 o = mix( tile( id, uFloor.x ), tile( id, uFloor.y ), uFloor.z ); float tw = pow( max( 0.0, sin( uB * 0.5 + h21( id + 3.0 ) * 40.0 ) ), 24.0 ); o += mix( uC0, uC2, h21( id + 1.0 ) ) * tw * 0.4 * step( 0.5, uFloor.x );
  if ( uTrail.z > 0.0 ) { float d = length( id + 0.5 - uTrail.xy ); o = mix( o, uC2 * ( smoothstep( 1.6, 0.2, d ) * ( 0.5 + 0.9 * uPulse ) + smoothstep( 0.9, 0.0, abs( d - fract( uB ) * 6.0 ) ) * ( 1.0 - fract( uB ) ) ) + o * 0.35, uTrail.z ); }
  // frosted glass: bright heart, a grid of small cells, a bevel that catches the beams
  float cell = 0.82 + 0.3 * smoothstep( 0.45, 0.1, length( fract( g * 9.0 ) - 0.5 ) ) * smoothstep( 0.08, 0.02, aa ), glow = ( 1.15 - 1.25 * dot( f, f ) * 1.6 ) * cell; vec3 em = o * glow * uFloor.w * 0.62; em *= 1.0 - 0.4 * smoothstep( 0.42, 0.466, ed );
  vec3 sp = vec3( 0.0 ), n = normalize( vec3( ( ed == abs( f.x ) ? sign( f.x ) : 0.0 ) * smoothstep( 0.43, 0.466, ed ) * 0.35 + 0.012 * ( vno( vP.xz * 9.0 ) - 0.5 ), 1.0, ( ed == abs( f.y ) ? sign( f.y ) : 0.0 ) * smoothstep( 0.43, 0.466, ed ) * 0.35 ) );
  vec3 df = clubLight( vP, n, uEye, 0.22, 0.0, sp ); vec3 c = mix( vec3( 0.075, 0.08, 0.1 ), vec3( 0.03 ), frame ) * df + sp * 0.35 + em * ( 1.0 - frame );
  float mir = mix( 0.42, 0.9, fr ) * ( 1.0 - 0.55 * frame ) * ( 0.93 + 0.07 * vno( vP.xz * 3.0 ) ); // how much of the mirrored room comes through
  if ( uSolid > 0.5 ) { c += clubMirror( vP, reflect( -v, n ) ) * mir; mir = 0.0; }
  gl_FragColor = vec4( c, 1.0 );` + GL_OUT.replace('gl_FragColor', 'gl_FragColor') + ' gl_FragColor.a = 1.0 - mir; }';

// ---- beams: one mesh, the vertex shader places every cone from the light uniforms
const BEAM_VS = GL_UNI + `attribute vec3 aB; varying vec3 vL, vW, vN, vE, vCol; varying float vA; varying vec3 vP;
void main() { int i = int( aB.x + 0.5 ); vec3 o = uLp[ i ], d = uLd[ i ], a = normalize( abs( d.y ) > 0.95 ? cross( d, vec3( 1, 0, 0 ) ) : cross( d, vec3( 0, 1, 0 ) ) ), b = cross( d, a ); float t = aB.z * uLl[ i ].x, r = 0.085 + t * tan( uLl[ i ].y ); vec3 s = cos( aB.y ) * a + sin( aB.y ) * b;
  vec3 p = o + d * t + s * r; vP = p; vN = s; vA = aB.z; vCol = uLc[ i ]; vL = vec3( t, r, 0.0 ); float f = modelMatrix[ 1 ][ 1 ] < 0.0 ? -1.0 : 1.0; vE = vec3( uEye.x, uEye.y * f, uEye.z );
  gl_Position = dot( uLc[ i ], vec3( 1.0 ) ) < 0.01 ? vec4( 2.0, 2.0, 2.0, 1.0 ) : projectionMatrix * modelViewMatrix * vec4( p, 1.0 ); }`;
const BEAM_FS = GL_UNI + GL_NOISE + `varying vec3 vL, vN, vE, vCol, vP; varying float vA;
void main() { vec3 v = normalize( vE - vP ); float e = abs( dot( normalize( vN ), v ) ); e = e * e * ( 3.0 - 2.0 * e ); float haze = 0.55 + 0.75 * vno( vP.xy * 0.75 + vec2( uT * 0.12, vP.z * 0.6 ) ) * vno( vP.zy * 1.3 - uT * 0.1 );
  float a = e * haze * ( 1.6 / ( 1.0 + vL.x * 0.45 ) ) * smoothstep( 1.0, 0.86, vA ) * smoothstep( 0.0, 0.5, distance( vE, vP ) - 0.4 ); vec3 c = vCol * a * 0.052 + vec3( 1.0 ) * dot( vCol, vec3( 0.33 ) ) * pow( e, 6.0 ) * exp( -vL.x * 1.4 ) * 0.25;
  gl_FragColor = vec4( c, 1.0 );` + GL_OUT + '}';

// ---- the glass jellyfish. aJ: x = part (0 bell, 1 rib, 2 tentacle, 3 frill, 4 heart, 5 rim), y = 0..1 along it, z = index
const JELLY_VS = GL_UNI + `attribute vec3 aJ; varying vec3 vN, vE, vP, vJ;
void main() { vec3 p = position, n = normal; float k = floor( aJ.x + 0.5 ), pu = 0.5 + 0.5 * cos( uB * 3.14159 ), sw = sin( uT * 0.5 );
  if ( k < 1.5 || k > 4.5 ) { float w = smoothstep( 1.75, 0.0, p.y ); p.xz *= 1.0 + ( 0.075 * pu - 0.03 ) * w; p.y += ( 0.10 - 0.16 * pu ) * w; }
  else if ( k < 3.5 ) { float t = aJ.y; p.xz *= 1.0 + 0.07 * pu * ( 1.0 - t ); float a = aJ.z * 1.7; p.x += ( sin( t * 4.4 - uB * 0.7854 + a ) * 0.16 + sw * 0.18 ) * t; p.z += cos( t * 3.7 - uB * 0.7854 + a * 1.3 ) * 0.16 * t; p.y += ( 0.10 - 0.16 * pu ) * ( 1.0 - 0.6 * t ); }
  vN = n; vP = p; vJ = aJ; float f = modelMatrix[ 1 ][ 1 ] < 0.0 ? -1.0 : 1.0; vE = vec3( uEye.x, uEye.y * f, uEye.z ) - vec3( ${JELLY.x.toFixed(2)}, ${JELLY.y.toFixed(2)}, ${JELLY.z.toFixed(2)} ); gl_Position = projectionMatrix * modelViewMatrix * vec4( p, 1.0 ); }`;
const JELLY_FS = GL_UNI + GL_NOISE + `varying vec3 vN, vE, vP, vJ;
void main() { vec3 v = normalize( vE - vP ), n = normalize( vN ); float k = floor( vJ.x + 0.5 ), f = pow( 1.0 - abs( dot( n, v ) ), 2.0 ), bt = uPulse, a = 0.0; vec3 c = vec3( 0.0 );
  if ( k < 0.5 ) { float ang = atan( vP.z, vP.x ), h = vP.y / 1.75; float veins = pow( abs( sin( ang * 8.0 + 0.6 * sin( h * 9.0 ) ) ), 24.0 ) * 0.35; c = mix( uC0, uC2, 0.25 * h ) * ( 0.07 + 0.85 * f + veins + 0.35 * bt * smoothstep( 0.6, 0.0, h ) ); c += uC2 * 0.16 * exp( -3.0 * length( vP - vec3( 0.0, 0.75, 0.0 ) ) ) * ( 1.0 + 2.0 * bt ); c += vec3( 1.0, 0.85, 0.95 ) * pow( max( 0.0, dot( reflect( -v, n ), normalize( vec3( 0.3, 0.8, -0.5 ) ) ) ), 40.0 ) * 0.5; a = 0.10 + 0.3 * f; }
  else if ( k < 1.5 ) { c = uC0 * ( 0.75 + 1.1 * bt * smoothstep( 1.0, 0.2, vJ.y ) ); a = 0.6; }
  else if ( k < 2.5 ) { float on = pow( max( 0.0, 1.0 - fract( ( uB - vJ.z ) / 8.0 ) ), 5.0 ), run = pow( max( 0.0, 1.0 - fract( uB * 0.5 - vJ.y * 1.2 + vJ.z * 0.125 ) ), 6.0 ); c = uC1 * ( 0.32 + 1.9 * on + 0.9 * run ) * ( 1.15 - 0.5 * vJ.y ); a = 0.5; }
  else if ( k < 3.5 ) { c = mix( uC1, uC0, 0.55 ) * ( 0.05 + 0.32 * f + 0.22 * pow( max( 0.0, sin( vJ.y * 14.0 - uB * 3.1416 ) ), 4.0 ) ) * ( 1.0 - 0.75 * vJ.y ); a = 0.04; }
  else if ( k < 4.5 ) { c = uC2 * ( 0.7 + 1.5 * bt ) * ( 1.35 - 0.6 * f ); a = 0.8; }
  else { c = mix( uC0, vec3( 1.0 ), 0.25 ) * ( 0.7 + 1.0 * bt ); a = 0.5; }
  gl_FragColor = vec4( c * uNeon * uHouse * 1.15, a );` + GL_OUT + '}';

// ---- small living things: fish, little jellyfish and bubbles of the aquarium, lanterns, stage bubbles. One instanced quad each
const SPRITE_VS = GL_UNI + `attribute vec4 aS, aT; attribute vec3 aK; varying vec2 vQ; varying vec4 vS; varying vec3 vK; uniform float uKind, uOn;
void main() { vQ = position.xy * 2.0; vS = aS; vK = aK; vec3 c = aT.xyz; float sz = aT.w, ph = aS.x, sp = aS.y; vec3 r = normalize( vec3( viewMatrix[ 0 ][ 0 ], viewMatrix[ 1 ][ 0 ], viewMatrix[ 2 ][ 0 ] ) ), u = vec3( 0, 1, 0 ), w;
  if ( uKind < 0.5 ) { // fish, along z in the tank
    float L = 12.2, z = mod( aT.z + uT * sp, 2.0 * L ), dir = z < L ? 1.0 : -1.0; z = z < L ? z : 2.0 * L - z; c = vec3( aT.x, aT.y + 0.07 * sin( uT * 0.7 + ph ), 7.4 + z ); vec3 q = vec3( 0.0, position.y * sz * 0.62, position.x * sz * dir ); q.x += sin( uT * 7.0 * ( 0.6 + abs( sp ) ) + ph - position.x * 3.0 ) * 0.10 * sz * ( position.x < 0.0 ? -position.x : 0.12 ); gl_Position = projectionMatrix * modelViewMatrix * vec4( c + q, 1.0 ); return; }
  if ( uKind < 1.5 ) { // paper lanterns over the stage: they climb and answer the beat
    float lift = smoothstep( 0.0, 1.0, uOn ), b = floor( uB / 2.0 ), h0 = h21v( vec2( ph, b ) ), h1 = h21v( vec2( ph, b + 1.0 ) ), k = smoothstep( 0.0, 0.35, fract( uB / 2.0 ) ); c.y = mix( 9.6, c.y + ( mix( h0, h1, k ) - 0.5 ) * 1.5, lift ); c.x += 0.05 * sin( uT + ph * 9.0 ); }
  else if ( uKind < 2.5 ) { // bubbles of the show
    float t = fract( ph + uT * sp ); c = vec3( aT.x + sin( uT * 0.9 + ph * 40.0 ) * 0.35, mix( 1.0, 8.6, t ), aT.z + cos( uT * 0.7 + ph * 30.0 ) * 0.35 ); sz *= smoothstep( 0.0, 0.08, t ) * smoothstep( 1.0, 0.94, t ) * uOn; }
  else { // glow of lamps and moving heads: always faces the eye
    sz *= 1.0; }
  if ( modelMatrix[ 1 ][ 1 ] < 0.0 ) u = -u;
  vec4 mv = modelViewMatrix * vec4( c, 1.0 ); mv.xy += position.xy * sz; gl_Position = projectionMatrix * mv; }`.replace('void main()', 'float h21v( vec2 p ) { p = fract( p * vec2( 123.34, 456.21 ) ); p += dot( p, p + 45.32 ); return fract( p.x * p.y ); }\nvoid main()');
const SPRITE_FS = GL_UNI + `varying vec2 vQ; varying vec4 vS; varying vec3 vK; uniform float uKind, uOn;
void main() { vec3 c = vec3( 0.0 ); float a = 1.0, r = length( vQ );
  if ( uKind < 0.5 ) { vec2 q = vQ; float body = length( ( q - vec2( 0.18, 0.0 ) ) / vec2( 0.62, 0.42 * ( 1.0 - 0.25 * q.x ) ) ), tail = step( q.x, -0.34 ) * step( abs( q.y ), ( -0.3 - q.x ) * 0.75 + 0.02 ), fin = step( abs( q.x - 0.05 - q.y * 0.5 ), 0.16 ) * step( 0.25, q.y ) * step( q.y, 0.62 ); if ( body > 1.0 && tail < 0.5 && fin < 0.5 ) discard;
    float st = vS.z > 0.5 ? step( 0.5, fract( q.x * 2.6 + 0.2 ) ) : smoothstep( 0.15, -0.2, q.y ); c = mix( vK, vec3( 0.95, 0.93, 0.85 ), st * 0.75 ) * ( 0.42 + 0.35 * q.y + 0.25 ); if ( length( q - vec2( 0.55, 0.08 ) ) < 0.07 ) c = vec3( 0.01 ); c *= uNeon * uHouse; }
  else if ( uKind < 1.5 ) { vec2 q = vQ * vec2( 1.12, 1.0 ); r = length( q ); float g = exp( -r * r * 3.2 ); float on = 0.3 + 1.2 * step( 0.6, fract( vS.x * 7.0 + floor( uB ) * 0.31 ) ) * ( 0.35 + 0.65 * uPulse ); float paper = smoothstep( 0.52, 0.47, r ), rib = 0.72 + 0.28 * smoothstep( 0.1, 0.25, abs( fract( q.y * 9.0 ) - 0.5 ) ); c = vK * ( paper * rib * ( 1.1 - r ) * 1.7 + g * 0.35 ) * on * uOn; a = paper * 0.85 * uOn; c += vec3( 0.0 ); }
  else if ( uKind < 2.5 ) { if ( r > 1.0 ) discard; float e = smoothstep( 0.7, 1.0, r ) * smoothstep( 1.0, 0.95, r ); c = ( mix( uC1, uC0, vQ.x * 0.5 + 0.5 ) * e * 0.9 + vec3( 1.0 ) * smoothstep( 0.2, 0.05, length( vQ - vec2( -0.4, 0.45 ) ) ) * 0.8 ) * uNeon; a = 0.0; }
  else { float g = max( 0.0, 1.0 - r ); c = vK * ( g * g * g * 0.8 + pow( max( 0.0, 1.0 - abs( vQ.y ) * 14.0 ), 2.0 ) * g * 0.35 ) * vS.z; a = 0.0; }
  gl_FragColor = vec4( c, a );` + GL_OUT + '}';

// ---- light ribbons of Marea alta: strips that follow the hands
const RIBBON_VS = `attribute vec3 aR; varying vec3 vR; void main() { vR = aR; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }`;
const RIBBON_FS = GL_UNI + `varying vec3 vR; void main() { float e = 1.0 - abs( vR.y ), t = vR.x; vec3 c = mix( uC1, uC0, fract( vR.z * 0.5 ) ) * ( 0.35 + 1.5 * pow( e, 3.0 ) ) * pow( 1.0 - t, 1.3 ) * ( 0.75 + 0.5 * sin( t * 30.0 - uB * 6.2832 ) ); gl_FragColor = vec4( c * uNeon * 1.7, 1.0 );` + GL_OUT + '}';
// ---- lasers: thin sheets from the truss, only on the strong bars
const LASER_VS = GL_UNI + `attribute vec3 aL; varying float vT, vS; uniform float uOn; varying vec3 vC; void main() { float s = aL.x < 11.5 ? -1.0 : 1.0, i = mod( aL.x, 12.0 ); vec3 o = vec3( s * 7.4, 7.7, 22.8 ); float a = ( i - 5.5 ) * 0.085 * ( 1.0 + 0.6 * sin( uB * 0.7854 ) ) - s * ( 0.5 + 0.22 * sin( uB * 0.3927 ) ), e = 0.32 + 0.2 * sin( uB * 0.3927 + s ); vec3 d = normalize( vec3( sin( a ), -e, -cos( a ) ) ); float len = d.y < 0.0 ? min( 24.0, o.y / -d.y ) : 24.0; vec3 p = o + d * len * aL.y, sd = normalize( cross( d, uEye - p ) ); p += sd * aL.z * 0.016; vT = aL.y; vS = aL.z; vC = mod( i, 2.0 ) < 0.5 ? uC1 : uC0; gl_Position = uOn < 0.01 ? vec4( 2.0, 2.0, 2.0, 1.0 ) : projectionMatrix * modelViewMatrix * vec4( p, 1.0 ); }`;
const LASER_FS = GL_UNI + `varying float vT, vS; varying vec3 vC; uniform float uOn; void main() { gl_FragColor = vec4( vC * ( 1.0 - 0.7 * vT ) * pow( 1.0 - abs( vS ), 1.5 ) * uOn * 1.5, 1.0 );` + GL_OUT + '}';
// ---- glass, contact shadows and washes. aM.x: 0 soft shade, 1 round glow, 2 glass, 3 wash of light on a wall
const SOFT_VS = `attribute vec4 aC, aM; attribute vec2 aU; varying vec4 vC, vM; varying vec2 vU; varying vec3 vP, vN, vE; uniform vec3 uEye; void main() { vC = aC; vM = aM; vU = aU; vP = position; vN = normal; vE = uEye; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }`;
const SOFT_FS = GL_UNI + `varying vec4 vC, vM; varying vec2 vU; varying vec3 vP, vN, vE;
void main() { vec3 c = vec3( 0.0 ); float a = 0.0, k = floor( vM.x + 0.5 ), g = vM.z; float ch = floor( vM.w + 0.5 ); float on = ch < 0.5 ? uNeon : ch < 1.5 ? uNeon * ( 0.5 + 0.8 * uPulse ) : ch < 3.5 ? uNeon * uHouse : ch < 4.5 ? uNeon : 0.4 + 0.9 * uEmer;
  if ( k < 0.5 ) { vec2 q = max( abs( vU ) - 0.55, 0.0 ) / 0.45; float d = clamp( 1.0 - length( q ), 0.0, 1.0 ); a = vM.y * d * d * ( 3.0 - 2.0 * d ); }
  else if ( k < 1.5 ) { float d = clamp( 1.0 - length( vU ), 0.0, 1.0 ); c = vC.rgb * d * d * g * on; }
  else if ( k < 2.5 ) { vec3 v = normalize( vE - vP ); float f = pow( 1.0 - abs( dot( v, normalize( vN ) ) ), 3.0 ), s = smoothstep( 0.05, 0.0, abs( fract( ( vU.x + vU.y * 0.6 ) * 0.3 + 0.15 ) - 0.5 ) - 0.05 ); c = ( uAmb + uLedA * 0.4 + vC.rgb * 0.25 * on ) * ( f * 0.9 + s * 0.10 ) + vC.rgb * vM.y * 0.12; a = vM.y + f * 0.2; }
  else { float d = 1.0 - vU.y; c = vC.rgb * g * on * d * d * smoothstep( 1.0, 0.1, abs( vU.x ) / ( 0.45 + 0.55 * vU.y ) ); }
  gl_FragColor = vec4( c, a );` + GL_OUT + '}';

const MAT = {};                                                                 // the materials, made once
function makeMaterials(low) {
  const defines = { NB: low ? 6 : 12, NS, NH };
  const add = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor };
  const pre = { ...add, blendDst: THREE.OneMinusSrcAlphaFactor };
  const mk = (name, vertexShader, fragmentShader, o = {}, u = {}) => (MAT[name] = new THREE.ShaderMaterial({ name: 'club-' + name, defines: { ...defines }, uniforms: { ...CU, ...u }, vertexShader, fragmentShader, ...o }));
  mk('solid', SOLID_VS, SOLID_FS, { side: THREE.FrontSide }); mk('floor', FLOOR_VS, FLOOR_FS, { ...pre, depthWrite: true }, { uSolid: { value: low ? 1 : 0 } });
  mk('beam', BEAM_VS, BEAM_FS, { ...add, side: THREE.DoubleSide }); mk('jelly', JELLY_VS, JELLY_FS, { ...pre, side: THREE.DoubleSide });
  mk('fish', SPRITE_VS, SPRITE_FS, { side: THREE.DoubleSide }, { uKind: { value: 0 }, uOn: { value: 1 } }); mk('lantern', SPRITE_VS, SPRITE_FS, pre, { uKind: { value: 1 }, uOn: { value: 0 } });
  mk('bubble', SPRITE_VS, SPRITE_FS, add, { uKind: { value: 2 }, uOn: { value: 0 } }); mk('flare', SPRITE_VS, SPRITE_FS, add, { uKind: { value: 3 }, uOn: { value: 1 } });
  mk('ribbon', RIBBON_VS, RIBBON_FS, { ...add, side: THREE.DoubleSide }); mk('laser', LASER_VS, LASER_FS, { ...add, side: THREE.DoubleSide }, { uOn: { value: 0 } }); mk('soft', SOFT_VS, SOFT_FS, { ...pre, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
}

// ================================================================================================ geometry writer
// Everything solid of the room goes into one buffer with its own material codes (SOLID_FS); glass and washes into a second one.
const S = (c, k = 0, r = 0.8, g = 0, ch = 0) => ({ c: col(c), k, r, g, ch });
class Mesher {
  constructor(zone = 0) { this.p = []; this.n = []; this.c = []; this.m = []; this.u = []; this.i = []; this.M = new THREE.Matrix4(); this.Q = new THREE.Matrix3(); this.st = []; this.zone = zone; this._v = V3(); this._e = new THREE.Euler(); }
  at(x, y, z, ry, fn, rx = 0, rz = 0) {
    const old = this.M.clone(); this.M.multiply(new THREE.Matrix4().makeRotationFromEuler(this._e.set(rx, ry, rz, 'YXZ')).setPosition(x, y, z)); this.Q.setFromMatrix4(this.M);
    fn(); this.M.copy(old); this.Q.setFromMatrix4(old); return this;
  }
  v(x, y, z, nx, ny, nz, u, v, s, k = 1) {
    const V = this._v; V.set(x, y, z).applyMatrix4(this.M); this.p.push(V.x, V.y, V.z); V.set(nx, ny, nz).applyMatrix3(this.Q).normalize(); this.n.push(V.x, V.y, V.z);
    this.c.push(s.c.r * k, s.c.g * k, s.c.b * k, this.zone); this.m.push(s.k, s.r, s.g, s.ch); this.u.push(u, v); return this.p.length / 3 - 1;
  }
  // corners counter-clockwise seen from the front. uv: metres by default, or [u0, v0, u1, v1]; k: shade per corner
  quad(a, b, c, d, s, uv = null, k = null) {
    const ex = b[0] - a[0], ey = b[1] - a[1], ez = b[2] - a[2], fx = d[0] - a[0], fy = d[1] - a[1], fz = d[2] - a[2], nx = ey * fz - ez * fy, ny = ez * fx - ex * fz, nz = ex * fy - ey * fx, w = Math.hypot(ex, ey, ez), h = Math.hypot(fx, fy, fz), U = uv || [0, 0, w, h], K = k || [1, 1, 1, 1];
    const q = [this.v(...a, nx, ny, nz, U[0], U[1], s, K[0]), this.v(...b, nx, ny, nz, U[2], U[1], s, K[1]), this.v(...c, nx, ny, nz, U[2], U[3], s, K[2]), this.v(...d, nx, ny, nz, U[0], U[3], s, K[3])]; this.i.push(q[0], q[1], q[2], q[0], q[2], q[3]); return this;
  }
  // box standing on y, centred in x and z. lo: how dark the foot of the sides is. skip: faces to leave out ('t' 'b' 'n' 's' 'e' 'w')
  box(x, y, z, w, h, d, s, { lo = 0.72, skip = 'b', top = null, bev = 0 } = {}) {
    const x0 = x - w / 2, x1 = x + w / 2, y1 = y + h, z0 = z - d / 2, z1 = z + d / 2, K = [lo, lo, 1, 1], q = bev && Math.min(bev, w / 2.2, h / 2.2, d / 2.2);
    if (q) { // chamfered top edges catch the light
      const a0 = x0 + q, a1 = x1 - q, b0 = z0 + q, b1 = z1 - q, yy = y1 - q; this.box(x, y, z, w, h - q, d, s, { lo, skip: skip + 't' });
      const t = top || s; this.quad([a0, y1, b1], [a1, y1, b1], [a1, y1, b0], [a0, y1, b0], t); this.quad([x0, yy, z1], [x1, yy, z1], [a1, y1, b1], [a0, y1, b1], t); this.quad([x1, yy, z0], [x0, yy, z0], [a0, y1, b0], [a1, y1, b0], t); this.quad([x1, yy, z1], [x1, yy, z0], [a1, y1, b0], [a1, y1, b1], t); this.quad([x0, yy, z0], [x0, yy, z1], [a0, y1, b1], [a0, y1, b0], t); return this;
    }
    if (!skip.includes('s')) this.quad([x0, y, z1], [x1, y, z1], [x1, y1, z1], [x0, y1, z1], s, null, K);
    if (!skip.includes('n')) this.quad([x1, y, z0], [x0, y, z0], [x0, y1, z0], [x1, y1, z0], s, null, K);
    if (!skip.includes('e')) this.quad([x1, y, z1], [x1, y, z0], [x1, y1, z0], [x1, y1, z1], s, null, K);
    if (!skip.includes('w')) this.quad([x0, y, z0], [x0, y, z1], [x0, y1, z1], [x0, y1, z0], s, null, K);
    if (!skip.includes('t')) this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], top || s);
    if (!skip.includes('b')) this.quad([x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1], s, null, [lo, lo, lo, lo]);
    return this;
  }
  // surface of revolution around y: profile [[r, y], ...] from the bottom up, seen from outside (flip: from inside)
  lathe(x, y, z, prof, s, { seg = 16, a0 = 0, a1 = TAU, flip = false, uv = null } = {}) {
    const base = this.p.length / 3, n = prof.length; let len = 0;
    for (let i = 0; i < n; i++) {
      const P = prof[Math.max(0, i - 1)], N = prof[Math.min(n - 1, i + 1)], dr = N[0] - P[0], dy = N[1] - P[1], l = Math.hypot(dr, dy) || 1; if (i) len += Math.hypot(prof[i][0] - prof[i - 1][0], prof[i][1] - prof[i - 1][1]);
      for (let j = 0; j <= seg; j++) { const a = a0 + (a1 - a0) * j / seg, c = Math.cos(a), q = Math.sin(a), f = flip ? -1 : 1; this.v(x + q * prof[i][0], y + prof[i][1], z + c * prof[i][0], q * dy / l * f, -dr / l * f, c * dy / l * f, uv ? j / seg * uv[0] : a * Math.max(prof[i][0], 0.2), uv ? len * uv[1] : len, s); }
    }
    for (let i = 0; i < n - 1; i++) for (let j = 0; j < seg; j++) { const a = base + i * (seg + 1) + j, b = a + seg + 1; if (flip) this.i.push(a, b, a + 1, a + 1, b, b + 1); else this.i.push(a, a + 1, b, a + 1, b + 1, b); }
    return this;
  }
  cyl(x, y, z, r, h, s, { r2 = r, seg = 12, cap = true } = {}) { this.lathe(x, y, z, [[r, 0], [r2, h]], s, { seg }); if (cap && r2 > 0) this.disc(x, y + h, z, r2, s, seg); return this; }
  disc(x, y, z, r, s, seg = 12, uv = null) { const c = this.v(x, y, z, 0, 1, 0, uv ? (uv[0] + uv[2]) / 2 : x, uv ? (uv[1] + uv[3]) / 2 : z, s); for (let j = 0; j <= seg; j++) { const a = j / seg * TAU, q = Math.sin(a), k = Math.cos(a); this.v(x + q * r, y, z + k * r, 0, 1, 0, uv ? lerp(uv[0], uv[2], 0.5 + q / 2) : x + q * r, uv ? lerp(uv[1], uv[3], 0.5 - k / 2) : z + k * r, s); if (j) this.i.push(c, c + j, c + j + 1); } return this; }
  ball(x, y, z, r, s, { sy = 1, seg = 12, from = 0, to = 1 } = {}) { const n = Math.max(4, Math.round(seg / 2)), P = []; for (let i = 0; i <= n; i++) { const a = -PI / 2 + PI * lerp(from, to, i / n); P.push([Math.cos(a) * r + 1e-4, Math.sin(a) * r * sy]); } return this.lathe(x, y, z, P, s, { seg }); }
  // tube through points (neon, rails, cables). u runs 0..1 along it (uLen: total), so chases follow the line
  tube(pts, r, s, { seg = 6, smooth = 0, closed = false, u0 = 0, u1 = 1 } = {}) {
    let P = pts.map((q) => V3(...q)); if (smooth) P = new THREE.CatmullRomCurve3(P, closed, 'centripetal').getPoints(smooth); const n = P.length, d = V3(), a = V3(), b = V3(), ref = V3(); let first = this.p.length / 3; const L = [0]; for (let i = 1; i < n; i++) L.push(L[i - 1] + P[i].distanceTo(P[i - 1]));
    for (let i = 0; i < n; i++) {
      d.subVectors(P[Math.min(n - 1, i + 1)], P[Math.max(0, i - 1)]).normalize(); if (!i) { ref.set(0, 1, 0); if (Math.abs(d.y) > 0.9) ref.set(1, 0, 0); } a.crossVectors(d, ref).normalize(); b.crossVectors(a, d).normalize(); ref.copy(b);
      for (let j = 0; j <= seg; j++) { const t = j / seg * TAU, c = Math.cos(t), q = Math.sin(t), nx = a.x * c + b.x * q, ny = a.y * c + b.y * q, nz = a.z * c + b.z * q; this.v(P[i].x + nx * r, P[i].y + ny * r, P[i].z + nz * r, nx, ny, nz, lerp(u0, u1, L[i] / (L[n - 1] || 1)), j / seg, s); }
    }
    for (let i = 0; i < n - 1; i++) for (let j = 0; j < seg; j++) { const q = first + i * (seg + 1) + j, w = q + seg + 1; this.i.push(q, w, q + 1, q + 1, w, w + 1); }
    return this;
  }
  rod(a, b, r, s, seg = 6) { return this.tube([a, b], r, s, { seg }); }
  // hanging cloth, facing +z, folds as real geometry. gather: how far it is pulled to one side at the middle (tied curtain)
  cloth(x, y, z, w, h, s, { folds = Math.max(3, Math.round(w / 0.28)), depth = 0.09, rows = 1, tie = 0, side = 1, both = false } = {}) {
    const nx = folds * 6, R = tie ? 10 : rows, base = this.p.length / 3; const X = (i, t) => { let q = (i / nx - 0.5) * w; if (tie) { const g = Math.exp(-Math.pow((t - 0.36) / 0.2, 2)) * tie; q = lerp(q, side * w * 0.46, g); } return q; };
    for (let j = 0; j <= R; j++) for (let i = 0; i <= nx; i++) { const t = j / R, a = i / nx * folds * TAU, k = depth * (tie ? 1 - 0.5 * Math.exp(-Math.pow((t - 0.36) / 0.2, 2)) : 1), dz = Math.cos(a) * k, sl = -Math.sin(a) * k * folds * TAU / w; this.v(x + X(i, t), y + t * h, z + dz, -sl, 0, 1, i / nx * w * 1.4, t * h, s, 0.62 + 0.38 * (0.5 + 0.5 * Math.cos(a))); }
    for (let j = 0; j < R; j++) for (let i = 0; i < nx; i++) { const a = base + j * (nx + 1) + i, b = a + nx + 1; this.i.push(a, a + 1, b, a + 1, b + 1, b); if (both) this.i.push(a, b, a + 1, a + 1, b, b + 1); }
    return this;
  }
  pic(id, x, y, z, w, h, s = null) { const R = ATLAS[id]; if (!R) return this; const q = s || S('#ffffff', 8, 0.6); return this.quad([x - w / 2, y - h / 2, z], [x + w / 2, y - h / 2, z], [x + w / 2, y + h / 2, z], [x - w / 2, y + h / 2, z], { ...q, k: 8 }, R); }
  // wall from a to b (seen from its left side when walking from a to b), with rectangular holes [from, to, y0, y1] in metres along it
  wall(ax, az, bx, bz, y0, y1, s, holes = [], step = 3) {
    const L = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / L, dz = (bz - az) / L, xs = new Set([0, L]), ys = new Set([y0, y1]); for (let q = step; q < L - 0.4; q += step) xs.add(q); if (y1 - y0 > 2.4) ys.add(y0 + 1.2); for (const o of holes) { xs.add(o[0]); xs.add(o[1]); ys.add(o[2]); ys.add(o[3]); }
    const X = [...xs].filter((q) => q >= 0 && q <= L).sort((a, b) => a - b), Y = [...ys].filter((q) => q >= y0 && q <= y1).sort((a, b) => a - b), P = (l, y) => [ax + dx * l, y, az + dz * l], sh = (y) => 0.7 + 0.3 * Math.min(1, (y - y0) / 1.2);
    for (let i = 0; i < X.length - 1; i++) for (let j = 0; j < Y.length - 1; j++) { const cx = (X[i] + X[i + 1]) / 2, cy = (Y[j] + Y[j + 1]) / 2; if (holes.some((o) => cx > o[0] && cx < o[1] && cy > o[2] && cy < o[3])) continue; this.quad(P(X[i], Y[j]), P(X[i + 1], Y[j]), P(X[i + 1], Y[j + 1]), P(X[i], Y[j + 1]), s, [X[i], Y[j], X[i + 1], Y[j + 1]], [sh(Y[j]), sh(Y[j]), sh(Y[j + 1]), sh(Y[j + 1])]); }
    return this;
  }
  floor(x0, x1, z0, z1, y, s, k = 1) { const n = Math.max(1, Math.round((x1 - x0) / 5)), m = Math.max(1, Math.round((z1 - z0) / 5)); for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const a = lerp(x0, x1, i / n), b = lerp(x0, x1, (i + 1) / n), c = lerp(z0, z1, j / m), d = lerp(z0, z1, (j + 1) / m); this.quad([a, y, d], [b, y, d], [b, y, c], [a, y, c], s, [a, d, b, c], [k, k, k, k]); } return this; }
  ceil(x0, x1, z0, z1, y, s, k = 1) { return this.quad([x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1], s, [x0, z0, x1, z1], [k, k, k, k]); }
  geometry(both = false) {
    const g = new THREE.BufferGeometry(), f = (a, k) => new THREE.BufferAttribute(new Float32Array(a), k); g.setAttribute('position', f(this.p, 3)); g.setAttribute('normal', f(this.n, 3)); g.setAttribute('aC', f(this.c, 4)); g.setAttribute('aM', f(this.m, 4)); g.setAttribute('aU', f(this.u, 2)); g.setIndex(this.i.length > 65535 * 3 || this.p.length / 3 > 65535 ? new THREE.BufferAttribute(new Uint32Array(this.i), 1) : new THREE.BufferAttribute(new Uint16Array(this.i), 1)); g.computeBoundingSphere(); return g;
  }
}
// second buffer: contact shadows, halos, glass and light washes (SOFT_FS)
class Soft extends Mesher {
  shade(x, z, w, d, y = 0, a = 0.5) { const s = { c: col('#000'), k: 0, r: a, g: 0, ch: 0 }; return this.quad([x - w / 2, y + 0.012, z + d / 2], [x + w / 2, y + 0.012, z + d / 2], [x + w / 2, y + 0.012, z - d / 2], [x - w / 2, y + 0.012, z - d / 2], s, [-1, -1, 1, 1]); }
  halo(x, y, z, w, h, c, g = 0.6, ch = 3) { return this.quad([x - w / 2, y - h / 2, z], [x + w / 2, y - h / 2, z], [x + w / 2, y + h / 2, z], [x - w / 2, y + h / 2, z], { c: col(c), k: 1, r: 0, g, ch }, [-1, -1, 1, 1]); }
  spot(x, y, z, w, d, c, g = 0.6, ch = 3) { return this.quad([x - w / 2, y, z + d / 2], [x + w / 2, y, z + d / 2], [x + w / 2, y, z - d / 2], [x - w / 2, y, z - d / 2], { c: col(c), k: 1, r: 0, g, ch }, [-1, -1, 1, 1]); }
  wash(x, y, z, w, h, c, g = 0.6, ch = 3) { return this.quad([x - w / 2, y, z], [x + w / 2, y, z], [x + w / 2, y + h, z], [x - w / 2, y + h, z], { c: col(c), k: 3, r: 0, g, ch }, [-1, 0, 1, 1]); }
  glass(a, b, c, d, tint = '#8fd8e8', al = 0.06, ch = 3) { return this.quad(a, b, c, d, { c: col(tint), k: 2, r: al, g: 0, ch }); }
}

// ================================================================================================ painted sheet: signs, posters, boards, screens
const ATLAS = {};
function makeAtlas() {
  const W = 2048, HH = 2048; let cx = 4, cy = 4, row = 0; const slots = [];
  const put = (id, w, h, fn) => { if (cx + w > W - 4) { cx = 4; cy += row + 6; row = 0; } slots.push([id, cx, cy, w, h, fn]); ATLAS[id] = [(cx + 1) / W, 1 - (cy + h - 1) / HH, (cx + w - 1) / W, 1 - (cy + 1) / HH]; cx += w + 6; row = Math.max(row, h); };
  const F = '"Barlow Condensed","Arial Narrow",Arial,sans-serif', A = 'Anton,Impact,"Arial Black",sans-serif';
  const txt = (x, s, X, Y, px, c, o = {}) => { x.font = `${o.w || 400} ${px}px ${o.f || A}`; x.textAlign = o.a || 'center'; x.textBaseline = 'middle'; x.fillStyle = c; if (o.glow) { x.shadowColor = o.glow; x.shadowBlur = px * 0.35; x.fillText(s, X, Y, o.max); x.shadowBlur = px * 0.12; } x.fillText(s, X, Y, o.max); x.shadowBlur = 0; };
  const jelly = (x, X, Y, k, c = ['#ff5aa0', '#2de2e6', '#ffb13d'], lw = 5) => { x.lineWidth = lw; x.lineCap = 'round'; x.strokeStyle = c[0]; x.beginPath(); x.arc(X, Y, 60 * k, PI, 0); x.quadraticCurveTo(X, Y + 16 * k, X - 60 * k, Y); x.stroke(); x.beginPath(); x.ellipse(X, Y, 28 * k, 60 * k, 0, PI, 0); x.stroke(); x.strokeStyle = c[1]; for (let i = 0; i < 8; i++) { const u = (i - 3.5) / 3.5, bx = X + u * 52 * k; x.beginPath(); x.moveTo(bx, Y + 8 * k); x.bezierCurveTo(bx + 16 * k, Y + 34 * k, bx - 18 * k, Y + 58 * k, bx + 6 * k * u, Y + 92 * k); x.stroke(); } x.fillStyle = c[2]; x.beginPath(); x.arc(X, Y - 24 * k, 9 * k, 0, 7); x.fill(); };
  const sign = (id, s, c, bg = '#120a1c', w = 256, h = 64) => put(id, w, h, (x) => { x.fillStyle = bg; x.fillRect(0, 0, w, h); x.strokeStyle = c; x.lineWidth = 3; x.strokeRect(5, 5, w - 10, h - 10); txt(x, s, w / 2, h / 2 + 2, h * 0.52, c, { max: w - 26, glow: c }); });
  put('logo', 1024, 200, (x) => { x.fillStyle = '#0b0612'; x.fillRect(0, 0, 1024, 200); jelly(x, 96, 84, 1.0); txt(x, 'LA MEDUSA', 420, 100, 118, '#ff6aa8', { glow: '#ff3d8b', max: 480 }); txt(x, 'ELÉCTRICA', 846, 100, 74, '#7df3f5', { glow: '#2de2e6', max: 320 }); });
  const poster = (id, fn) => put(id, 232, 340, (x) => { fn(x); x.globalAlpha = 0.12; for (let i = 0; i < 260; i++) { x.fillStyle = i % 2 ? '#000' : '#fff'; x.fillRect((i * 97) % 232, (i * 53) % 340, 2, 1 + i % 3); } x.globalAlpha = 1; });
  poster('po_perla', (x) => { x.fillStyle = '#5a0c22'; x.fillRect(0, 0, 232, 340); for (let i = 0; i < 13; i++) { x.fillStyle = i % 2 ? '#c8203f' : '#8f1330'; x.beginPath(); x.moveTo(116, 262); x.arc(116, 262, 210, -PI + i * PI / 13, -PI + (i + 1) * PI / 13); x.fill(); } x.fillStyle = '#f0b64a'; x.beginPath(); x.arc(116, 262, 46, PI, 0); x.fill(); x.fillStyle = '#5a0c22'; x.fillRect(0, 262, 232, 80); x.fillStyle = '#f6e7e9'; x.beginPath(); x.arc(116, 128, 24, 0, 7); x.fill(); x.beginPath(); x.ellipse(116, 108, 34, 24, 0, 0, 7); x.fill(); x.fillStyle = '#7a1fa2'; x.beginPath(); x.moveTo(74, 232); x.quadraticCurveTo(116, 116, 158, 232); x.fill(); txt(x, 'OLVIDO CANTA', 116, 288, 40, '#ffd98a', { max: 212 }); txt(x, 'Y EL MAR SE CALLA', 116, 320, 18, '#fff', { f: F, w: 700 }); });
  poster('po_marea', (x) => { const g = x.createLinearGradient(0, 0, 0, 340); g.addColorStop(0, '#170a3a'); g.addColorStop(1, '#0a5c78'); x.fillStyle = g; x.fillRect(0, 0, 232, 340); x.fillStyle = '#ffd9a8'; x.beginPath(); x.arc(160, 76, 34, 0, 7); x.fill(); for (let i = 0; i < 6; i++) { x.fillStyle = ['#2de2e6', '#1890b8', '#ff3d8b', '#7a2dff', '#1890b8', '#0a3a68'][i]; x.beginPath(); x.moveTo(0, 340); for (let k = 0; k <= 232; k += 8) x.lineTo(k, 142 + i * 30 + Math.sin(k * 0.035 + i * 1.9) * 15); x.lineTo(232, 340); x.fill(); } txt(x, 'MAREA', 116, 34, 48, '#fff', { max: 210 }); txt(x, 'ALTA', 62, 84, 48, '#ff8ab8'); });
  poster('po_faro', (x) => { x.fillStyle = '#0c0b14'; x.fillRect(0, 0, 232, 340); for (let j = 0; j < 4; j++) for (let i = 0; i < 5; i++) { const c = ['#ffb13d', '#ff3d8b', '#2de2e6'][(i + j * 2) % 3], X = 26 + i * 45, Y = 78 + j * 50 + Math.sin(i * 0.8) * 9; x.shadowColor = c; x.shadowBlur = 16; x.fillStyle = c; x.beginPath(); x.ellipse(X, Y, 15, 18, 0, 0, 7); x.fill(); x.shadowBlur = 0; x.fillStyle = 'rgba(0,0,0,.25)'; for (let q = -14; q < 16; q += 6) x.fillRect(X - 15, Y + q, 30, 1.5); } txt(x, 'LOS', 116, 26, 26, '#fff'); txt(x, 'FAROLILLOS', 116, 292, 44, '#ffd98a', { max: 208 }); txt(x, 'NO TOCAR: DAN CALAMBRE', 116, 324, 16, '#7df3f5', { f: F, w: 700 }); });
  poster('po_sal', (x) => { x.fillStyle = '#e9dcc0'; x.fillRect(0, 0, 232, 340); x.fillStyle = '#c8553d'; x.fillRect(0, 230, 232, 110); x.fillStyle = '#fbf8f0'; x.beginPath(); x.moveTo(20, 230); x.lineTo(90, 96); x.lineTo(150, 230); x.fill(); x.beginPath(); x.moveTo(108, 230); x.lineTo(168, 130); x.lineTo(222, 230); x.fill(); x.fillStyle = '#35b3aa'; x.beginPath(); x.arc(178, 62, 28, 0, 7); x.fill(); txt(x, 'ALMACÉN Nº 1', 116, 264, 30, '#fff', { max: 206 }); txt(x, 'SAL DE LAS SALINAS · 1931', 116, 294, 17, '#ffe6c7', { f: F, w: 700, max: 212 }); txt(x, 'AHORA, CON MENOS SAL Y MÁS BAILE', 116, 318, 13, '#ffe6c7', { f: F, w: 700, max: 212 }); });
  poster('po_coctel', (x) => { x.fillStyle = '#ff7a9c'; x.fillRect(0, 0, 232, 340); x.fillStyle = '#ffd98a'; x.beginPath(); x.arc(116, 150, 88, 0, 7); x.fill(); x.fillStyle = '#2de2e6'; x.beginPath(); x.moveTo(60, 104); x.lineTo(172, 104); x.lineTo(120, 178); x.lineTo(120, 236); x.lineTo(150, 244); x.lineTo(82, 244); x.lineTo(112, 236); x.lineTo(112, 178); x.fill(); jelly(x, 116, 82, 0.5, ['#7a1fa2', '#7a1fa2', '#ffb13d'], 4); txt(x, 'CÓCTELES MEDUSA', 116, 278, 34, '#5a0c22', { max: 206 }); txt(x, 'PICAN SOLO LA PRIMERA VEZ', 116, 310, 17, '#5a0c22', { f: F, w: 700, max: 206 }); });
  poster('po_trompeta', (x) => { x.fillStyle = '#f4efe4'; x.fillRect(0, 0, 232, 340); txt(x, 'SE BUSCA', 116, 44, 50, '#17151d'); txt(x, 'TROMPETISTA', 116, 92, 40, '#c81e4a', { max: 206 }); txt(x, 'El anterior se fue', 116, 142, 23, '#17151d', { f: F, w: 700 }); txt(x, 'a comprar una boquilla', 116, 168, 23, '#17151d', { f: F, w: 700, max: 210 }); txt(x, 'en 2011.', 116, 194, 23, '#17151d', { f: F, w: 700 }); txt(x, 'Se conserva su abrigo.', 116, 236, 20, '#5a5560', { f: F, w: 600 }); txt(x, 'RAZÓN: DOÑA OLVIDO', 116, 296, 34, '#17151d'); });
  sign('s_cam', 'CAMERINOS', '#ffb13d'); sign('s_out', 'SALIDA', '#5dff9b', '#06180f'); sign('s_staff', 'SOLO ARTISTAS', '#ff5aa0'); sign('s_coat', 'GUARDARROPA', '#7df3f5'); sign('s_office', 'DESPACHO', '#ffd98a'); sign('s_light', 'CUADRO DE LUCES', '#ffb13d'); sign('s_perla', 'P. MONTIEL', '#ffd98a', '#3a0c1c'); sign('s_bar', 'BARRA DEL FONDO', '#7df3f5', '#07131c', 512, 70); sign('s_risk', 'PELIGRO: ALTA MAREA', '#1a1206', '#ffb13d'); sign('s_up', 'PALCOS', '#ff5aa0'); sign('s_quiet', 'SILENCIO. O NO.', '#ff5a5a', '#1c0808');
  put('menu', 300, 380, (x) => { x.fillStyle = '#0d1a22'; x.fillRect(0, 0, 300, 380); x.strokeStyle = '#2de2e6'; x.lineWidth = 4; x.strokeRect(8, 8, 284, 364); txt(x, 'BARRA DEL FONDO', 150, 40, 34, '#7df3f5', { max: 260 }); [['Calambre rosa', 14], ['Agua viva', 9], ['Marea negra', 16], ['Salmuera sour', 12], ['Farolillo', 11], ['Agua (de la otra)', 2]].forEach(([a, p], i) => { txt(x, a, 28, 96 + i * 42, 25, '#fff', { f: F, w: 700, a: 'left' }); txt(x, '$' + p, 272, 96 + i * 42, 25, '#ffb13d', { f: F, w: 700, a: 'right' }); }); txt(x, 'El hielo es del barco de alguien.', 150, 350, 17, '#8fb9c4', { f: F, w: 600 }); });
  put('board', 300, 380, (x) => { x.fillStyle = '#1b0f26'; x.fillRect(0, 0, 300, 380); txt(x, 'PROGRAMA', 150, 42, 46, '#ff6aa8', { glow: '#ff3d8b' }); [['MAREA ALTA', 'cinco bailarines y mucha agua'], ['LOS FAROLILLOS', 'trajes de luz. No tocar'], ['OLVIDO CANTA', 'y se acabó la discusión']].forEach(([a, b], i) => { txt(x, a, 150, 108 + i * 78, 34, '#ffd98a', { max: 270 }); txt(x, b, 150, 138 + i * 78, 19, '#e8d8f0', { f: F, w: 600, max: 270 }); }); txt(x, 'CADA CINCO MINUTOS, HASTA LAS SEIS', 150, 348, 18, '#7df3f5', { f: F, w: 700, max: 270 }); });
  put('decks', 512, 210, (x) => { x.fillStyle = '#0c0c12'; x.fillRect(0, 0, 512, 210); for (const X of [108, 404]) { x.fillStyle = '#1c1c26'; x.beginPath(); x.arc(X, 104, 82, 0, 7); x.fill(); x.strokeStyle = '#2de2e6'; x.lineWidth = 4; x.beginPath(); x.arc(X, 104, 86, 0, 7); x.stroke(); x.strokeStyle = '#33334a'; x.lineWidth = 1.5; for (let r = 30; r < 78; r += 7) { x.beginPath(); x.arc(X, 104, r, 0, 7); x.stroke(); } x.fillStyle = '#ff3d8b'; x.beginPath(); x.arc(X, 104, 22, 0, 7); x.fill(); x.fillStyle = '#fff'; x.fillRect(X - 2, 24, 4, 22); } x.fillStyle = '#17171f'; x.fillRect(206, 10, 100, 190); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { x.fillStyle = ['#ffb13d', '#8a8a9a', '#8a8a9a', '#2de2e6'][j]; x.beginPath(); x.arc(220 + i * 24, 26 + j * 24, 7, 0, 7); x.fill(); } for (let i = 0; i < 4; i++) for (let j = 0; j < 9; j++) { x.fillStyle = j > 6 ? '#ff3d3d' : j > 4 ? '#ffb13d' : '#5dff9b'; if (j < 4 + (i * 7) % 5) x.fillRect(215 + i * 24, 188 - j * 8, 10, 5); } });
  put('fusebox', 256, 340, (x) => { x.fillStyle = '#3c4350'; x.fillRect(0, 0, 256, 340); x.fillStyle = '#262b34'; x.fillRect(16, 16, 224, 308); for (let j = 0; j < 4; j++) for (let i = 0; i < 6; i++) { x.fillStyle = '#d9d3c4'; x.fillRect(28 + i * 34, 122 + j * 50, 26, 38); x.fillStyle = (i * 5 + j * 3) % 7 ? '#17151d' : '#c81e4a'; x.fillRect(35 + i * 34, 128 + j * 50, 12, 16); } txt(x, 'FOCOS · BARRA · PECERA · NEVERA (¡NO!)', 128, 40, 15, '#ffd98a', { f: F, w: 700, max: 216 }); x.strokeStyle = '#ffb13d'; x.lineWidth = 3; x.strokeRect(72, 56, 112, 54); });
  put('photos', 620, 380, (x) => { x.clearRect(0, 0, 620, 380); const R = makeRng(77), fr = (X, Y, w, h, d) => { x.fillStyle = '#c9963c'; x.fillRect(X, Y, w, h); x.fillStyle = '#f3ead6'; x.fillRect(X + 5, Y + 5, w - 10, h - 10); x.save(); x.beginPath(); x.rect(X + 11, Y + 11, w - 22, h - 22); x.clip(); x.translate(X + w / 2, Y + h / 2); d(w - 22, h - 22); x.restore(); };
    const who = (X, Y, k, c, hair, hat) => { x.fillStyle = c; x.beginPath(); x.moveTo(X - 24 * k, Y + 60 * k); x.quadraticCurveTo(X, Y - 6 * k, X + 24 * k, Y + 60 * k); x.fill(); x.fillStyle = '#d9a37c'; x.beginPath(); x.arc(X, Y, 12 * k, 0, 7); x.fill(); x.fillStyle = hair; x.beginPath(); x.ellipse(X, Y - 8 * k, 15 * k, 10 * k, 0, 0, 7); x.fill(); if (hat) { x.fillStyle = hat; x.fillRect(X - 18 * k, Y - 14 * k, 36 * k, 4 * k); x.fillRect(X - 10 * k, Y - 28 * k, 20 * k, 16 * k); } };
    fr(6, 10, 190, 240, (w, h) => { x.fillStyle = '#4a1030'; x.fillRect(-w, -h, w * 2, h * 2); x.fillStyle = 'rgba(255,220,160,.35)'; x.beginPath(); x.moveTo(0, -h); x.lineTo(80, h); x.lineTo(-80, h); x.fill(); who(0, -20, 1.8, '#d8b04a', '#1c120c'); }); fr(210, 6, 200, 150, () => { x.fillStyle = '#2a6f80'; x.fillRect(-120, -90, 240, 180); x.fillStyle = '#e8c98a'; x.fillRect(-120, 24, 240, 80); who(-34, 4, 1, '#c81e4a', '#241812'); who(24, 0, 1.05, '#f4f4f4', '#8a8a8a', '#17151d'); }); fr(424, 14, 186, 150, () => { x.fillStyle = '#20183a'; x.fillRect(-120, -90, 240, 180); for (let i = 0; i < 5; i++) who(-66 + i * 33, 8, 0.9, i % 2 ? '#2de2e6' : '#ff3d8b', '#17110c'); });
    fr(210, 170, 130, 180, () => { x.fillStyle = '#e8dcc0'; x.fillRect(-80, -100, 160, 200); who(0, -6, 1.5, '#35506a', '#e8e2ee'); }); fr(354, 178, 256, 180, () => { x.fillStyle = '#7fb8c8'; x.fillRect(-140, -100, 280, 200); x.fillStyle = '#f6f2ea'; x.fillRect(-90, -40, 180, 90); x.fillStyle = '#35b3aa'; x.fillRect(-90, -48, 180, 8); x.fillStyle = '#d9b98a'; x.fillRect(-140, 50, 280, 60); who(-14, 34, 0.7, '#7a1fa2', '#17110c'); }); fr(6, 262, 190, 112, () => { x.fillStyle = '#17151d'; x.fillRect(-100, -60, 200, 120); jelly(x, 0, -8, 0.5); }); void R; });
  put('ledger', 300, 200, (x) => { x.fillStyle = '#efe6d0'; x.fillRect(0, 0, 300, 200); x.fillStyle = '#c9b893'; x.fillRect(146, 0, 8, 200); x.strokeStyle = '#9fb4c4'; for (let y = 24; y < 196; y += 14) { x.beginPath(); x.moveTo(8, y); x.lineTo(140, y); x.moveTo(160, y); x.lineTo(292, y); x.stroke(); } const R = makeRng(5); x.fillStyle = '#26304a'; for (let y = 20; y < 190; y += 14) for (const X of [12, 164]) { x.fillRect(X, y, 30 + R() * 50, 2.5); x.fillStyle = R() < 0.3 ? '#b8203a' : '#26304a'; x.fillRect(X + 96, y, 24, 2.5); x.fillStyle = '#26304a'; } });
  put('notes', 200, 150, (x) => { x.clearRect(0, 0, 200, 150); [['#ffe27a', 'ensayo 17:00', 6, 8], ['#ff9fc0', 'pilas trajes!!', 104, 4], ['#9fe8ea', 'cobrar a Cobos', 10, 78], ['#ffe27a', 'NO DAR CAFÉ\nAL DJ', 106, 74]].forEach(([c, s, X, Y]) => { x.fillStyle = c; x.fillRect(X, Y, 86, 64); s.split('\n').forEach((q, i) => txt(x, q, X + 43, Y + 26 + i * 18, 17, '#2a2030', { f: F, w: 700, max: 78 })); }); });
  put('label', 256, 64, (x) => { for (let i = 0; i < 8; i++) { x.fillStyle = ['#ff3d8b', '#f4efe4', '#ffb13d', '#1f8f8a', '#17151d', '#c8553d', '#e9c46a', '#7a1fa2'][i]; x.fillRect(i * 32, 0, 31, 64); x.fillStyle = 'rgba(255,255,255,.75)'; x.fillRect(i * 32 + 5, 18, 22, 4); x.fillStyle = 'rgba(0,0,0,.45)'; x.fillRect(i * 32 + 8, 30, 16, 16); } });
  put('safe', 200, 200, (x) => { x.fillStyle = '#46505e'; x.fillRect(0, 0, 200, 200); x.strokeStyle = '#2b323c'; x.lineWidth = 6; x.strokeRect(12, 12, 176, 176); x.fillStyle = '#c9ccd2'; x.beginPath(); x.arc(100, 92, 36, 0, 7); x.fill(); x.fillStyle = '#17151d'; x.beginPath(); x.arc(100, 92, 26, 0, 7); x.fill(); x.fillStyle = '#fff'; for (let i = 0; i < 20; i++) { const a = i / 20 * TAU; x.fillRect(100 + Math.cos(a) * 22, 92 + Math.sin(a) * 22, 2, 2); } x.fillStyle = '#e9c46a'; x.fillRect(82, 146, 36, 12); });
  put('kilim', 256, 256, (x) => { x.fillStyle = '#4a0f24'; x.fillRect(0, 0, 256, 256); x.strokeStyle = '#d8a44a'; x.lineWidth = 6; x.strokeRect(12, 12, 232, 232); x.lineWidth = 2; x.strokeRect(24, 24, 208, 208); for (let i = 0; i < 6; i++) { x.strokeStyle = i % 2 ? '#2a9aa0' : '#e86a8a'; x.lineWidth = 5; x.beginPath(); x.ellipse(128, 128, 16 + i * 15, 12 + i * 14, 0, 0, 7); x.stroke(); } jelly(x, 128, 112, 0.42, ['#ffd98a', '#ffd98a', '#ffd98a'], 4); });
  const tex = canvasTexture(W, HH, (x) => { for (const [, X, Y, w, h, fn] of slots) { x.save(); x.translate(X, Y); x.beginPath(); x.rect(0, 0, w, h); x.clip(); fn(x); x.restore(); } }); tex.anisotropy = 8; CU.uAtlas.value = tex; CU.uAtlas.height = cy + row;
}

// ================================================================================================ the room
const C = { salt: '#d8cbb8', dark: '#120d1c', ink: '#0a0711', plum: '#2a1238', wine: '#6a1028', wine2: '#8c1634', velvet: '#4a1160', teal: '#0f6a70', brass: '#c79a4e', chrome: '#a9afbb', wood: '#6b4429', deck: '#3a2620', pink: '#ff3d8b', cyan: '#2de2e6', amber: '#ffb13d', gold: '#e9b95a' };
const brass = S(C.brass, 10, 0.28), chrome = S(C.chrome, 10, 0.2), black = S(C.ink, 0, 0.45), gloss = S('#0d0a14', 0, 0.12), lime = S(C.salt, 7, 0.95), neon = (c, g = 3.2, ch = 0) => S(c, 0, 0.5, g, ch);
const COL = [], USES = [];                                                      // colliders and things to use, filled by the builder
const block = (x0, x1, z0, z1, h, y0 = 0, o = {}) => { COL.push({ x0: Math.min(x0, x1), x1: Math.max(x0, x1), z0: Math.min(z0, z1), z1: Math.max(z0, z1), h, y0, ...o }); };

function buildHall(low) {
  const K = new Mesher(0), F = new Soft(0), seg = low ? 8 : 14;
  const terra = S('#241c30', 3, 0.22), stepS = S('#1c1526', 3, 0.3), carpet = S('#3a0f34', 6, 0.95), boards = S('#241a22', 15, 0.18);
  // ---- shell: old lime walls, timber roof trusses, dark ceiling
  K.wall(-10, 0, 22, 0, 0, H, lime, [[7.85, 12.15, 0, 3.25]]);                     // front (seen from inside)
  K.wall(22, 0, 22, 29, 0, H, lime); K.wall(22, 29, -10, 29, 0, H, S('#0c0912', 0, 0.95)); K.wall(-10, 29, -10, 0, T, H, S('#b9a896', 7, 0.95), [[1, 4.4, STAGE, 4.3], [13, 15, T, 2.95], [9.6, 15.6, 4.35, 6.2]]);
  K.ceil(-10, 22, 0, 29, H, S('#0b0810', 2, 0.9));
  for (let z = 3.2; z < 29; z += 4.1) { K.box(6, H - 0.42, z, 31.9, 0.34, 0.26, S('#2c1c14', 2, 0.85), { lo: 0.8, skip: '' }); for (const x of [-9.82, 21.82]) K.box(x, T, z, 0.3, H - T - 0.4, 0.34, S('#2c1c14', 2, 0.85), { lo: 0.6, skip: 'tb' }); }
  // ---- terrace (0.6) round the pit, three steps of light down to the glass
  K.floor(-10, 22, 5, 7.6, T, terra); K.floor(-10, -2.3, 0, 5, T, terra); K.floor(2.3, 22, 0, 5, T, terra); K.floor(7.5, 12.6, 7.6, 23.5, T, terra); K.floor(-10, -7.5, 7.6, 23.5, T, terra); K.floor(12.6, 22, 7.6, 29, T, carpet); K.floor(8.3, 12.6, 23.5, 29, T, terra);
  const ring = (d, y) => { const x = 7.5 - d * 0.5, z = 7.6 + d * 0.45, n = 7.5 - (d + 1) * 0.5, m = 7.6 + (d + 1) * 0.45; K.floor(-x, x, z, m, y, stepS); K.floor(n, x, m, 23.5, y, stepS); K.floor(-x, -n, m, 23.5, y, stepS); };
  ring(0, 0.4); ring(1, 0.2);
  for (const [d, y] of [[0, 0.4], [1, 0.2], [2, 0]]) { const x = 7.5 - d * 0.5, z = 7.6 + d * 0.45; K.wall(-x, z, x, z, y, y + 0.2, stepS, [], 30); K.wall(x, z, x, 23.5, y, y + 0.2, stepS, [], 30); K.wall(-x, 23.5, -x, z, y, y + 0.2, stepS, [], 30);
    const g = neon(d === 1 ? C.cyan : C.pink, 2.6, 1); K.box(0, y + 0.13, z + 0.012, 2 * x, 0.035, 0.03, g, { skip: 'nbew' }); for (const s of [-1, 1]) K.box(s * (x - 0.012), y + 0.13, (z + 23.5) / 2, 0.03, 0.035, 23.5 - z, g, { skip: 'nsb' }); }
  block(-10, -2.3, -0.2, 5, T, -0.4, { walk: true }); block(2.3, 22, -0.2, 5, T, -0.4, { walk: true }); block(-10, 22, 5, 7.6, T, -0.4, { walk: true }); block(7.5, 22, 7.6, 29, T, -0.4, { walk: true }); block(-10, -7.5, 7.6, 23.5, T, -0.4, { walk: true });
  block(-7.5, 7.5, 7.6, 8.05, 0.4, -0.4, { walk: true }); block(-7.5, 7.5, 8.05, 8.5, 0.2, -0.4, { walk: true }); for (const s of [-1, 1]) { block(s * 7.5, s * 7, 8.05, 23.5, 0.4, -0.4, { walk: true }); block(s * 7, s * 6.5, 8.5, 23.5, 0.2, -0.4, { walk: true }); }
  // ---- boarding tunnel: glass-block walls that ripple, hoops of light, a floor that rises like a gangway
  K.quad([-2.3, T, 5.2], [2.3, T, 5.2], [2.3, 0, 0.4], [-2.3, 0, 0.4], S('#140f1c', 3, 0.16), [0, 0, 4.6, 5]); K.floor(-2.3, 2.3, 0, 0.4, 0, S('#140f1c', 3, 0.16)); for (let i = 0; i < 12; i++) block(-2.3, 2.3, 0.4 + i * 0.4, 5, 0.05 * (i + 1), -0.4, { walk: true });
  const gb = S('#ffffff', 12, 0.15), hoopP = [[-2.05, 0, 0], [-2.05, 2.2, 0], [-1.5, 2.95, 0], [0, 3.12, 0], [1.5, 2.95, 0], [2.05, 2.2, 0], [2.05, 0, 0]];
  K.wall(-2.15, 5, -2.15, 0, 0, 3.2, gb, [], 9); K.wall(2.15, 0, 2.15, 5, 0, 3.2, gb, [], 9); K.ceil(-2.15, 2.15, 0, 5, 3.2, S('#0b0810', 0, 0.4)); K.box(-2.25, 0, 2.5, 0.16, 3.4, 5, black, { skip: 'b' }); K.box(2.25, 0, 2.5, 0.16, 3.4, 5, black, { skip: 'b' }); K.box(0, 3.24, 2.5, 4.66, 0.16, 5, black, { skip: '' });
  for (let i = 0; i < 5; i++) K.at(0, 0.05 + i * 0.11, 0.7 + i * 1.02, 0, () => K.tube(hoopP, 0.035, neon(i % 2 ? C.cyan : C.pink, 3.4, 6), { smooth: low ? 18 : 30, seg: 5, u0: i * 1.3, u1: i * 1.3 + 0.4 }));
  // mouth of the tunnel towards the hall: a brass hatch ring with bolts
  K.at(0, T, 5.06, 0, () => { K.tube([[-2.2, 0, 0], [-2.2, 1.7, 0], [-1.6, 2.65, 0], [0, 2.9, 0], [1.6, 2.65, 0], [2.2, 1.7, 0], [2.2, 0, 0]], 0.13, brass, { smooth: 26, seg: 8 }); for (let i = 1; i < 12; i++) { const a = PI * i / 12; K.ball(Math.cos(a) * 2.24, 0.3 + Math.sin(a) * 2.55, 0.12, 0.045, brass, { seg: 6 }); } });
  block(-2.4, -2.02, 0, 5.1, 3.4); block(2.02, 2.4, 0, 5.1, 3.4); block(-2.4, 2.4, 0, 5.1, 3.4, 3.12, { walk: false });
  K.pic('logo', 0, 4.35, 5.12, 6.4, 1.25, S('#ffffff', 8, 0.5, 1.9, 1)); K.box(0, 3.66, 5.02, 6.7, 1.38, 0.14, black); F.halo(0, 4.35, 5.2, 9, 3.6, C.pink, 0.22, 1);
  // ---- cloakroom, right of the tunnel
  K.box(-6.4, T, 3.7, 6.6, 1.05, 0.6, S('#4a1230', 1, 0.8), { top: S('#2a1a12', 2, 0.2) }); K.box(-6.4, T + 1.05, 3.7, 6.8, 0.06, 0.8, S('#2a1a12', 2, 0.18), { skip: '' }); K.tube([[-9.6, T + 0.28, 4.02], [-3.1, T + 0.28, 4.02]], 0.02, neon(C.amber, 2.6), { seg: 4 }); block(-9.8, -3, 3.3, 4.1, T + 1.1); block(-9.8, -2.4, 0, 3.3, 3); K.box(-6.4, T + 2.75, 3.7, 7.2, 0.5, 0.2, black); K.pic('s_coat', -6.4, T + 3.0, 3.81, 1.9, 0.44, S('#fff', 8, 0.5, 1.7, 0));
  for (let r = 0; r < 2; r++) { const z = 0.8 + r * 1.2; K.rod([-9.5, T + 1.85, z], [-3.2, T + 1.85, z], 0.02, chrome); const R = makeRng(40 + r); for (let i = 0; i < 24; i++) { const x = -9.3 + i * 0.255, h = 0.8 + R() * 0.45, c = R.pick(['#1c1a26', '#3b2f52', '#6a2a3a', '#c9b79c', '#24404f', '#0f0f14', '#7a4a2a', '#b8432f']); K.at(x, T + 1.8 - h, z, 0, () => { K.box(0, 0, 0, 0.11, h - 0.16, 0.46, S(c, 0, 0.95), { lo: 0.45 }); K.box(0, h - 0.16, 0, 0.09, 0.14, 0.3, S(c, 0, 0.95)); }); } }
  // programme board, posters and the saloon left of the tunnel, under the stairs
  K.pic('board', 3.4, 2.35, 0.06, 1.35, 1.72, S('#fff', 8, 0.5, 0.9)); K.box(3.4, 1.42, 0.0, 1.5, 1.86, 0.1, brass); [['po_perla', 4.95], ['po_faro', 6.1]].forEach(([p, x]) => { K.box(x, 1.55, 0.02, 1.0, 1.5, 0.05, black); K.pic(p, x, 2.3, 0.06, 0.92, 1.36, S('#fff', 8, 0.4, 0.35)); });
  sofa(K, 4.6, T, 3.6, 0, 3.0, C.velvet); block(3.1, 6.1, 3.1, 4.1, T + 0.8);
  // ---- stairs to the boxes along the front wall
  for (let i = 0; i < 16; i++) { const x = 7.1 + i * 0.34, y = T + i * 0.2; K.box(x + 0.17, y, 1.45, 0.34, 0.2, 1.9, S('#1c1526', 3, 0.3), { skip: 'b', lo: 0.7, top: carpet }); K.box(x + 0.006, y + 0.14, 1.45, 0.02, 0.03, 1.8, neon(C.pink, 2.2), { skip: 'ebns' }); block(x, 12.7, 0.5, 2.4, T + (i + 1) * 0.2, T + i * 0.2 - 0.3, { walk: true }); }
  K.quad([12.54, T, 2.42], [12.54, T + 3.2, 2.42], [7.1, T, 2.42], [7.1, T, 2.42], S('#1a1222', 0, 0.8)); K.quad([7.1, T, 2.41], [12.54, T, 2.41], [12.54, T + 3.1, 2.41], [7.12, T + 0.02, 2.41], S('#241633', 0, 0.75));
  for (const z of [0.5, 2.42]) { K.rod([7.1, T + 0.95, z], [12.5, T + 4.15, z], 0.035, brass, 8); for (let i = 0; i <= 8; i++) K.rod([7.15 + i * 0.67, T + 0.1 + i * 0.4, z], [7.15 + i * 0.67, T + 0.96 + i * 0.4, z], 0.014, brass, 4); } block(7.0, 12.6, 2.36, 2.5, 5, T); block(7.0, 12.6, 0.3, 0.5, 5, T); block(9.2, 12.6, 0.4, 2.4, T + 1.2, T - 0.2, { walk: false }); K.pic('s_up', 7.9, 3.3, 0.06, 1.3, 0.34, S('#fff', 8, 0.5, 1.6));
  // ---- mezzanine: slab, fascia with a wave of light, glass rail, booths
  K.floor(12.6, 22, 0, 23.4, MEZ, carpet); K.ceil(12.6, 22, 2.5, 23.4, MEZ - 0.24, S('#170f22', 0, 0.35)); K.wall(12.6, 2.5, 12.6, 23.4, MEZ - 0.42, MEZ + 0.1, S('#2a1238', 0, 0.35), [], 30); K.wall(12.6, 23.4, 22, 23.4, MEZ - 0.42, MEZ + 0.1, S('#2a1238', 0, 0.35), [], 30);
  { const P = []; for (let i = 0; i <= 60; i++) P.push([12.55, MEZ - 0.16 + Math.sin(i * 0.63) * 0.12, 2.6 + i * 0.3466]); K.tube(P, 0.03, neon(C.cyan, 3.2, 2), { seg: 5 }); K.tube(P.map((q, i) => [12.55, MEZ - 0.16 - Math.sin(i * 0.63) * 0.12, q[2]]), 0.022, neon(C.pink, 2.8, 2), { seg: 5 }); }
  block(12.6, 22, 0, 23.4, MEZ, MEZ - 0.24, { walk: true }); block(12.5, 12.68, 2.5, 23.4, MEZ + 1.05, MEZ - 0.2); block(12.5, 22, 23.3, 23.5, MEZ + 1.05, MEZ - 0.2); block(12.5, 22, 0, 0.45, MEZ + 2.5, MEZ);
  K.rod([12.6, MEZ + 1.02, 2.5], [12.6, MEZ + 1.02, 23.4], 0.04, brass, 8); K.rod([12.6, MEZ + 1.02, 23.4], [22, MEZ + 1.02, 23.4], 0.04, brass, 8); for (let z = 2.5; z < 23.5; z += 2.09) K.box(12.6, MEZ, z, 0.05, 1.0, 0.07, brass); for (let x = 14.6; x < 22; x += 2) K.box(x, MEZ, 23.4, 0.07, 1.0, 0.05, brass);
  F.glass([12.6, MEZ + 0.1, 2.5], [12.6, MEZ + 0.1, 23.4], [12.6, MEZ + 0.98, 23.4], [12.6, MEZ + 0.98, 2.5], '#e05a9a', 0.10); F.glass([12.6, MEZ + 0.1, 23.4], [22, MEZ + 0.1, 23.4], [22, MEZ + 0.98, 23.4], [12.6, MEZ + 0.98, 23.4], '#e05a9a', 0.10);
  for (let i = 0; i < 4; i++) { const z = 5.6 + i * 4.7; booth(K, F, 20.1, MEZ, z, i % 2 ? C.wine2 : C.velvet); block(18.9, 22, z - 1.65, z + 1.65, MEZ + 0.95, MEZ); }
  for (const z of [5, 12, 19]) for (const x of [12.9]) { K.cyl(x, T, z, 0.14, MEZ - 0.24 - T, S('#1a1024', 0, 0.3), { seg: 10, cap: false }); K.lathe(x, T + 1.2, z, [[0.16, 0], [0.19, 0.03], [0.16, 0.06]], neon(C.pink, 2.6, 1), { seg: 10 }); block(x - 0.18, x + 0.18, z - 0.18, z + 0.18, MEZ, T, { walk: false }); }
  for (const z of [4, 8.6, 13.3, 18, 22]) { K.cyl(14.7, MEZ - 0.32, z, 0.2, 0.08, S('#ffd9a0', 0, 0.5, 2.4), { seg: 10, cap: false }); F.spot(14.7, T + 0.015, z, 3.4, 3.4, '#ff9a5a', 0.16); }
  // ---- bar with the aquarium behind it
  bar(K, F, low);
  // ---- lounge at the far end: three portholes to the deep, a curtain, long sofas, a wave of light
  K.at(17.3, 0, 28.95, PI, () => { K.cloth(0, T + 0.02, 0.02, 9.2, 7.8, S('#3a0c38', 1, 0.9), { folds: 34, depth: 0.09 }); for (let i = 0; i < 3; i++) K.at((i - 1) * 2.75, 2.35, 0.2, 0, () => { K.at(0, 0, 0, 0, () => { K.lathe(0, 0, 0, [[0.8, 0], [1.0, 0.03], [1.02, 0.16], [0.82, 0.2]], brass, { seg: 28 }); K.disc(0, 0.05, 0, 0.84, S('#ffffff', 13, 0.9), 28, [i * 2, 0.2, i * 2 + 1.9, 2.1]); for (let q = 0; q < 10; q++) K.at(Math.sin(q / 10 * TAU) * 0.92, 0.16, Math.cos(q / 10 * TAU) * 0.92, 0, () => K.ball(0, 0, 0, 0.045, brass, { seg: 6 })); }, PI / 2); }); { const P = []; for (let i = 0; i <= 40; i++) P.push([-4.4 + i * 0.22, 3.9 + Math.sin(i * 0.5) * 0.16, 0.18]); K.tube(P, 0.032, neon(C.pink, 3, 2), { seg: 5 }); K.tube(P.map((q) => [q[0], q[1] + 0.42 - Math.sin((q[0] + 4.4) * 2.27) * 0.1, q[2]]), 0.024, neon(C.amber, 2.6, 2), { seg: 5 }); } F.at(17.3, 0, 28.95, PI, () => { for (let i = 0; i < 3; i++) F.halo((i - 1) * 2.75, 2.35, 0.3, 3.6, 3.2, '#2ab8d8', 0.22); }); });
  sofa(K, 15.4, T, 27.9, PI, 3.0, '#5a1540'); sofa(K, 19.2, T, 27.9, PI, 3.0, '#5a1540'); block(13.8, 20.8, 27.4, 28.9, T + 0.8); for (const x of [15.4, 19.2]) { K.cyl(x, T, 26.6, 0.28, 0.03, brass, { seg: 12 }); K.cyl(x, T, 26.6, 0.04, 0.4, brass, { seg: 6, cap: false }); K.cyl(x, T + 0.4, 26.6, 0.45, 0.04, gloss, { seg: 18 }); K.cyl(x, T + 0.44, 26.6, 0.05, 0.1, S('#ffb070', 0, 0.4, 2.6), { seg: 8 }); F.spot(x, T + 0.46, 26.6, 1.1, 1.1, '#ff9a50', 0.5); F.shade(x, 26.6, 1, 1, T, 0.4); block(x - 0.45, x + 0.45, 26.15, 27.05, T + 0.45, T); }
  // ---- viewing rail with the guests of the left side (background figures behind it)
  K.rod([7.75, T + 1.02, 9.5], [7.75, T + 1.02, 21.4], 0.035, brass, 8); for (let z = 9.5; z < 21.6; z += 1.7) K.cyl(7.75, T, z, 0.03, 1.02, brass, { seg: 6, cap: false }); K.rod([7.75, T + 0.5, 9.5], [7.75, T + 0.5, 21.4], 0.016, brass, 5); K.rod([9.7, T + 0.92, 9.5], [9.7, T + 0.92, 21.4], 0.03, S(C.wine2, 1, 0.8), 6); for (let z = 9.5; z < 21.6; z += 2.98) K.cyl(9.7, T, z, 0.035, 1.0, brass, { seg: 8 }); block(7.68, 9.78, 9.4, 21.5, T + 2, T, { walk: false }); F.shade(8.7, 15.4, 2.4, 12.2, T, 0.45);
  // ---- right side: the great wave of glass over the doors, posters, a bench
  K.wall(-9.93, 13.4, -9.93, 5.6, T, T + 0.5, S('#1a1222', 0, 0.5));
  { const cs = [C.pink, C.cyan, C.amber, C.cyan, C.pink]; for (let j = 0; j < 5; j++) { const P = []; for (let i = 0; i <= 40; i++) { const t = i / 40; P.push([-9.86, 6.95 + j * 0.27 + Math.sin(t * 9 + j * 0.5) * 0.26 * (1 - 0.2 * j), 27.5 - t * 25]); } K.tube(P, 0.03, neon(cs[j], 2.9, 2), { seg: 5 }); } }
  [['po_marea', 11.9], ['po_sal', 10.6], ['po_trompeta', 9.3], ['po_coctel', 8.0]].forEach(([p, z]) => K.at(-9.94, 0, z, PI / 2, () => { K.box(0, 1.5, 0, 1.02, 1.5, 0.06, black); K.pic(p, 0, 2.25, 0.06, 0.94, 1.38, S('#fff', 8, 0.4, 0.4)); K.box(0, 3.14, 0.12, 0.5, 0.06, 0.16, brass); F.at(-9.94, 0, z, PI / 2, () => F.wash(0, 1.5, 0.09, 1.1, 1.65, '#ffcf90', 0.3)); }));
  K.at(-9.98, 0, 15, PI / 2, () => { for (const s of [-1, 1]) K.box(s * 1.08, T, 0.02, 0.16, 2.45, 0.14, brass); K.box(0, 2.98, 0.02, 2.3, 0.16, 0.14, brass); K.pic('s_staff', 0, 3.42, 0.1, 1.5, 0.38, S('#fff', 8, 0.5, 1.8, 0)); K.cloth(-0.62, T + 0.02, -0.12, 0.8, 2.3, S(C.wine2, 1, 0.9), { folds: 4, both: true }); });
  K.at(-9.98, 0, 26.3, PI / 2, () => { for (const s of [-1, 1]) K.box(s * 1.78, STAGE, 0.02, 0.16, 3.0, 0.14, black); });
  // window of the office: warm light behind a row of portholes
  K.wall(-9.98, 19.4, -9.98, 13.4, 4.2, 4.36, brass, [], 9); K.wall(-9.98, 19.4, -9.98, 13.4, 6.18, 6.34, brass, [], 9); for (let i = 0; i <= 4; i++) K.box(-9.97, 4.3, 13.4 + i * 1.5, 0.1, 1.95, 0.12, brass, { skip: 'bt' }); F.glass([-9.95, 4.35, 19.4], [-9.95, 4.35, 13.4], [-9.95, 6.2, 13.4], [-9.95, 6.2, 19.4], '#ffc070', 0.08);
  // ---- stage
  K.floor(-10, 8.3, 23.5, 29, STAGE, boards); K.floor(-1.5, 1.5, 17.8, 23.5, STAGE, boards); K.disc(0, STAGE, 17.6, 2.4, boards, 28); K.disc(0, STAGE + 0.004, 17.6, 1.05, S('#1f8f98', 0, 0.12, 0.5, 1), 24); K.disc(0, STAGE + 0.006, 17.6, 0.96, boards, 24);
  const skirt = S('#15101e', 0, 0.3), rib = (P) => { for (let i = 0; i < P.length - 1; i++) K.wall(P[i][0], P[i][1], P[i + 1][0], P[i + 1][1], P[i][2] ?? 0, STAGE, skirt, [], 30); };
  rib([[8.3, 23.5], [1.5, 23.5]]); rib([[-1.5, 23.5], [-7.5, 23.5]]); K.wall(8.3, 29, 8.3, 23.5, T, STAGE, skirt); const hd = []; for (let i = 0; i <= 26; i++) { const a = -0.895 + i / 26 * (PI + 1.79); hd.push([2.4 * Math.cos(a), 17.6 - 2.4 * Math.sin(a)]); } // round head, from the left side of the runway round the front to the right one
  rib([[1.5, 23.5], [1.5, 19.47]]); rib(hd); rib([[-1.5, 19.47], [-1.5, 23.5]]);
  const edge = [[8.2, STAGE - 0.05, 23.46], [1.54, STAGE - 0.05, 23.46], [1.54, STAGE - 0.05, 19.5], ...hd.map(([x, z]) => [x * 1.012, STAGE - 0.05, 17.6 + (z - 17.6) * 1.012]), [-1.54, STAGE - 0.05, 19.5], [-1.54, STAGE - 0.05, 23.46], [-7.4, STAGE - 0.05, 23.46]];
  K.tube(edge, 0.034, neon(C.cyan, 3.4, 2), { seg: 5, u1: 3 }); K.tube(edge.map((q) => [q[0], q[1] - 0.5, q[2]]), 0.022, neon(C.pink, 2.6, 1), { seg: 5 });
  for (let i = 0; i < 26; i += 2) { const [x, z] = hd[i]; K.ball(x * 0.95, STAGE + 0.03, 17.6 + (z - 17.6) * 0.95, 0.05, S('#ffe0a8', 0, 0.5, 2.6, 6), { seg: 8, from: 0.5 }); } for (let i = 0; i < 7; i++) for (const s of [-1, 1]) { K.ball(s * 1.36, STAGE + 0.03, 20 + i * 0.56, 0.05, S('#ffe0a8', 0, 0.5, 2.6, 6), { seg: 8, from: 0.5 }); K.ball(s * (2.1 + i * 0.86), STAGE + 0.03, 23.66, 0.055, S('#ffe0a8', 0, 0.5, 2.2, 3), { seg: 8, from: 0.5 }); }
  block(-10, 8.3, 23.5, 29, STAGE, -0.4, { walk: true }); block(-1.5, 1.5, 19, 23.5, STAGE, -0.4, { walk: true }); block(-1.35, 1.35, 15.62, 19.5, STAGE, -0.4, { walk: true }); block(-2.02, 2.02, 16.3, 18.9, STAGE, -0.4, { walk: true }); block(-2.36, 2.36, 17.1, 18.1, STAGE, -0.4, { walk: true });
  for (const [z, y] of [[22.5, 0.83], [23, 1.07]]) { K.box(-8.75, T, z + 0.25, 2.5, y - T, 0.5, stepS); block(-10, -7.5, z, z + 0.5, y, 0, { walk: true }); K.box(-8.75, y - 0.06, z + 0.004, 2.3, 0.03, 0.02, neon(C.amber, 2.2), { skip: 'sbew' }); }
  // screen, slightly curved, in a frame of brushed steel; proscenium like the lip of a shell with bulbs
  { const N = 12, W2 = 6.7; for (let i = 0; i < N; i++) { const a = -1 + 2 * i / N, b = -1 + 2 * (i + 1) / N, za = 28.72 - 0.75 * a * a, zb = 28.72 - 0.75 * b * b; K.quad([b * W2, 1.75, zb], [a * W2, 1.75, za], [a * W2, 7.85, za], [b * W2, 7.85, zb], S('#fff', 4, 0.4), [-b, 0, -a, 1]); } K.box(0, 1.55, 28.6, 13.7, 0.2, 0.3, black, { skip: '' }); K.box(0, 7.85, 28.6, 13.7, 0.16, 0.3, black, { skip: '' }); for (const s of [-1, 1]) K.box(s * 6.78, STAGE, 28.0, 0.16, 6.7, 0.5, black); }
  { const A = [], B2 = []; for (let i = 0; i <= 44; i++) { const t = i / 44, a = PI * t, sc = 1 + 0.045 * Math.abs(Math.sin(t * PI * 6)); A.push([Math.cos(a) * 8.05 * sc, STAGE + 1.4 + Math.pow(Math.sin(a), 0.6) * 5.5 * sc, 24.2]); } A[0][1] = A[44][1] = STAGE; for (const q of A) B2.push([q[0] * 1.09, STAGE + (q[1] - STAGE) * 1.07, 23.9]);
    const vs = S('#3a0c4a', 14, 0.4); for (let i = 0; i < 44; i++) { K.quad([A[i][0], A[i][1], A[i][2]], [A[i + 1][0], A[i + 1][1], A[i + 1][2]], [B2[i + 1][0], B2[i + 1][1], B2[i + 1][2]], [B2[i][0], B2[i][1], B2[i][2]], vs); K.quad([B2[i][0], B2[i][1], B2[i][2]], [B2[i + 1][0], B2[i + 1][1], B2[i + 1][2]], [B2[i + 1][0], B2[i + 1][1], B2[i + 1][2] + 0.8], [B2[i][0], B2[i][1], B2[i][2] + 0.8], black); }
    K.tube(A.map((q) => [q[0], q[1], q[2] - 0.03]), 0.045, neon(C.pink, 3.2, 1), { seg: 6 }); K.tube(B2.map((q) => [q[0], q[1], q[2] - 0.03]), 0.05, brass, { seg: 6 }); for (let i = 1; i < 44; i++) { const x = (A[i][0] + B2[i][0]) / 2, y = (A[i][1] + B2[i][1]) / 2; K.ball(x, y, 23.98, 0.075, S('#ffdf9e', 0, 0.5, 2.8, 2), { seg: 8 }); const p = K.u.length; for (let q = p - 2 * 45; q < p; q += 2) if (q > 0) K.u[q] = i / 11; } }
  for (const s of [-1, 1]) { K.cloth(s * 6.75, STAGE + 0.02, 25.1, 2.7, 7.2, S(C.wine, 1, 0.85), { folds: 9, depth: 0.12, tie: 0.55, side: s, both: true }); K.cloth(s * 8.0, STAGE + 0.02, 26.6, 2.4, 7.2, S('#2a0a26', 1, 0.9), { folds: 8, depth: 0.1, both: true }); } K.cloth(0, 7.5, 24.7, 15, 1.3, S(C.wine, 1, 0.85), { folds: 40, depth: 0.1, both: true });
  // scallops of the valance in gold
  for (let i = 0; i < 12; i++) { const P = []; for (let j = 0; j <= 8; j++) P.push([-7.2 + (i + j / 8) * 1.2, 7.5 - Math.sin(j / 8 * PI) * 0.22, 24.56]); K.tube(P, 0.03, S(C.gold, 10, 0.3), { seg: 5 }); }
  // loudspeakers, monitors, truss with the moving heads
  for (const s of [-1, 1]) { for (let i = 0; i < 5; i++) K.at(s * 9.15 + (s > 0 ? 0.1 : 0.15), 7.7 - i * 0.44, 23.2 - i * i * 0.028, 0, () => { K.box(0, 0, 0, 1.25, 0.41, 0.6, black, { skip: '' }); K.box(0, 0.05, -0.31, 1.12, 0.31, 0.02, S('#1d1a26', 10, 0.6), { skip: 's' }); }, -0.07 * i); K.box(s * 5.6, T * 0, 23.0, 1.5, 1.1, 0.9, black, { bev: 0.03 }); for (const x of [-0.36, 0.36]) K.at(s * 5.6 + x, 0.55, 22.54, 0, () => K.at(0, 0, 0, 0, () => { K.lathe(0, 0, 0, [[0.05, 0.05], [0.27, 0], [0.31, 0.02]], S('#2a2634', 0, 0.5), { seg: 14 }); }, -PI / 2)); block(s * 5.6 - 0.75, s * 5.6 + 0.75, 22.5, 23.5, 1.12, 0); }
  truss(K, -7.4, 7.4, 7.75, 22.6); truss(K, -7.4, 7.4, 7.75, 8.6); K.at(-7.4, 0, 0, 0, () => { truss2(K, -7.4 + 7.4, 7.75, 8.6, 22.6); truss2(K, 14.8, 7.75, 8.6, 22.6); });
  // the mooring of the jellyfish
  K.cyl(JELLY.x, JELLY.y + 1.78, JELLY.z, 0.16, H - JELLY.y - 1.9, brass, { seg: 10, cap: false }); K.lathe(JELLY.x, JELLY.y + 1.62, JELLY.z, [[0.5, 0], [0.42, 0.12], [0.16, 0.2]], brass, { seg: 16 });
  // ---- diving bell of the DJ
  bell(K, F, low); block(8.3, 12.6, 23.6, 29, BELL.y, T, { walk: true }); block(9.0, 12.4, 24.4, 28.6, BELL.y + 3, BELL.y, { walk: false }); K.box(10.45, T, 26.3, 4.3, BELL.y - T, 5.4, S('#1a1024', 0, 0.3), { top: stepS }); K.box(10.45, BELL.y - 0.1, 23.59, 4.2, 0.035, 0.02, neon(C.cyan, 2.6, 1), { skip: 'sbew' }); K.box(9.4, T, 23.3, 1.6, 0.3, 0.6, stepS); block(8.6, 10.2, 23.0, 23.6, 0.9, 0, { walk: true });
  // high tables of the terrace, fire exits, lamps on the walls
  for (const [x, z] of [[11.2, 7.0], [-8.8, 9.2], [-8.8, 12.4], [11.3, 22.6], [15.2, 22], [15.3, 5.6]]) { K.cyl(x, T, z, 0.26, 0.03, brass, { seg: 14 }); K.cyl(x, T, z, 0.03, 1.05, brass, { seg: 6, cap: false }); K.cyl(x, T + 1.05, z, 0.33, 0.04, gloss, { seg: 16 }); K.cyl(x, T + 1.09, z, 0.045, 0.1, S('#ffb070', 0, 0.4, 2.6), { seg: 8 }); F.spot(x, T + 1.1, z, 0.8, 0.8, '#ff9a50', 0.5); F.shade(x, z, 0.8, 0.8, T, 0.4); block(x - 0.26, x + 0.26, z - 0.26, z + 0.26, T + 1.1, T); }
  K.at(-9.92, 0, 6.4, PI / 2, () => K.pic('s_out', 0, 3.35, 0.02, 0.9, 0.23, S('#fff', 8, 0.5, 2.2, 5))); K.pic('s_out', 2.95, 3.4, 5.13, 0.9, 0.23, S('#fff', 8, 0.5, 2.2, 5)); K.box(2.95, 3.27, 5.05, 0.98, 0.28, 0.1, black); K.at(21.9, 0, 26, -PI / 2, () => K.pic('s_out', 0, 3.2, 0.02, 0.9, 0.23, S('#fff', 8, 0.5, 2.2, 5)));
  return [K, F];
}
function truss(K, x0, x1, y, z) { const t = S('#4a4d58', 10, 0.35), a = 0.16; for (const [dy, dz] of [[a, a], [a, -a], [-a, a], [-a, -a]]) K.rod([x0, y + dy, z + dz], [x1, y + dy, z + dz], 0.025, t, 4); const n = Math.round((x1 - x0) / 0.62); for (let i = 0; i < n; i++) { const p = lerp(x0, x1, i / n), q = lerp(x0, x1, (i + 1) / n), s = i % 2 ? 1 : -1; K.rod([p, y - a * s, z - a], [q, y + a * s, z - a], 0.013, t, 3); K.rod([p, y - a * s, z + a], [q, y + a * s, z + a], 0.013, t, 3); K.rod([p, y - a, z - a * s], [q, y - a, z + a * s], 0.013, t, 3); } }
function truss2(K, x, y, z0, z1) { K.at(x, y, z0, -PI / 2, () => truss(K, 0, z1 - z0, 0, 0)); }
function sofa(K, x, y, z, ry, w, c) { const v = S(c, 1, 0.85); K.at(x, y, z, ry, () => { K.box(0, 0.08, 0, w, 0.36, 0.9, v, { bev: 0.05, lo: 0.5 }); const n = Math.round(w / 0.75); for (let i = 0; i < n; i++) { const X = -w / 2 + (i + 0.5) * w / n; K.box(X, 0.4, 0.06, w / n - 0.03, 0.13, 0.76, v, { bev: 0.045 }); K.box(X, 0.5, -0.36, w / n - 0.03, 0.42, 0.18, v, { bev: 0.06 }); } for (const s of [-1, 1]) K.box(s * (w / 2 + 0.06), 0.08, 0, 0.16, 0.58, 0.92, v, { bev: 0.06, lo: 0.5 }); K.box(0, 0.03, 0.4, w * 0.96, 0.03, 0.02, neon(C.amber, 1.6)); }); }
// a curved bench round a low table, open to the west (the hall)
function booth(K, F, x, y, z, c) {
  const v = S(c, 1, 0.85); K.at(x, y, z, -PI / 2, () => {
    for (const [r0, r1, y0, y1] of [[0.95, 1.5, 0, 0.44], [1.36, 1.6, 0.44, 0.98]]) { K.lathe(0, 0, 0, [[r0, y0 + 0.02], [r0, y1 - 0.05], [r0 + 0.05, y1], [r1 - 0.05, y1], [r1, y1 - 0.05], [r1, y0]], v, { seg: 18, a0: PI * 0.42, a1: PI * 1.58 }); }
    for (let i = 0; i <= 12; i++) { const a = PI * lerp(0.44, 1.56, i / 12); K.rod([Math.sin(a) * 1.352, 0.5, Math.cos(a) * 1.352], [Math.sin(a) * 1.355, 0.92, Math.cos(a) * 1.355], 0.012, S(C.gold, 10, 0.3), 4); }
    K.cyl(0, 0, 0, 0.3, 0.03, brass, { seg: 12 }); K.cyl(0, 0, 0, 0.04, 0.62, brass, { seg: 6, cap: false }); K.cyl(0, 0.62, 0, 0.52, 0.04, gloss, { seg: 18 }); K.cyl(0, 0.66, 0, 0.05, 0.12, S('#ff9ac0', 0, 0.4, 2.6), { seg: 8 }); K.cyl(0.2, 0.66, 0.12, 0.035, 0.09, S('#2de2e6', 0, 0.3, 0.8), { seg: 6 }); K.cyl(-0.18, 0.66, 0.16, 0.035, 0.11, S('#ffb13d', 0, 0.3, 0.8), { seg: 6 });
  }); F.shade(x, z, 3.6, 3.6, y, 0.4); F.spot(x, y + 0.67, z, 1.3, 1.3, '#ff7aa8', 0.5);
}
function bar(K, F, low) {
  const X = 18.2, z0 = 7, z1 = 20, m = (z0 + z1) / 2, L = z1 - z0, R = makeRng(31);
  // counter: ribbed front with light behind, polished top, brass rail
  for (let i = 0; i < 44; i++) K.at(X, T, z0 + (i + 0.5) * L / 44, 0, () => K.cyl(-0.02, 0.06, 0, 0.135, 0.92, S('#241433', 0, 0.22), { seg: 6, cap: false }));
  K.box(X + 0.28, T, m, 0.4, 1.02, L, black); K.box(X + 0.1, T + 1.0, m, 0.86, 0.09, L + 0.2, S('#0d0a14', 3, 0.08), { skip: '', bev: 0.02 }); K.box(X - 0.2, T + 0.945, m, 0.03, 0.045, L, neon(C.cyan, 3.4, 1), { skip: '' }); K.box(X - 0.14, T + 0.02, m, 0.03, 0.04, L, neon(C.pink, 3, 1), { skip: '' }); K.rod([X - 0.42, T + 0.24, z0 + 0.1], [X - 0.42, T + 0.24, z1 - 0.1], 0.03, brass, 8); F.spot(X - 0.7, T + 0.014, m, 1.9, L + 2, C.pink, 0.22, 1);
  block(X - 0.3, X + 0.52, z0, z1, T + 1.08); for (const z of [z0, z1]) { K.box(X + 1.35, T, z, 1.8, 1.02, 0.14, black); block(X + 0.4, 22, z - 0.1, z + 0.1, T + 1.1); }
  for (let i = 0; i < 9; i++) { const z = z0 + 0.9 + i * 1.4; K.cyl(X - 0.72, T, z, 0.2, 0.025, chrome, { seg: 12 }); K.cyl(X - 0.72, T, z, 0.028, 0.7, chrome, { seg: 6, cap: false }); K.lathe(X - 0.72, T + 0.68, z, [[0.15, 0], [0.2, 0.03], [0.2, 0.09], [0.14, 0.12], [0.001, 0.125]], S(C.wine2, 1, 0.7), { seg: 14 }); K.lathe(X - 0.72, T + 0.26, z, [[0.15, 0], [0.165, 0.012], [0.15, 0.024]], chrome, { seg: 12 }); F.shade(X - 0.72, z, 0.55, 0.55, T, 0.4); }
  // back cabinet, bottles, the tank: a box with depth, reeds, rocks and a wreck
  K.box(20.5, T, m, 0.5, 0.86, L, S('#1c1228', 2, 0.35), { top: gloss }); K.box(20.3, T + 0.86, m, 0.06, 0.03, L, neon(C.amber, 2.2)); block(20.2, 22, z0, z1, MEZ - 0.3, T, { walk: false }); K.box(21.3, T, m, 1.4, 0.9, L, black);
  const y0 = 1.52, y1 = 3.42; K.wall(21.85, z0 + 0.15, 21.85, z1 - 0.15, y0, y1, S('#ffffff', 13, 0.9), [], 30); K.wall(20.62, z0 + 0.15, 21.85, z0 + 0.15, y0, y1, S('#9fc8d8', 13, 0.9), [], 30); K.wall(21.85, z1 - 0.15, 20.62, z1 - 0.15, y0, y1, S('#9fc8d8', 13, 0.9), [], 30); K.floor(20.62, 21.85, z0 + 0.15, z1 - 0.15, y0 + 0.02, S('#e8c98a', 0, 0.9, 0.5, 3));
  K.box(20.62, y1, m, 0.14, 0.16, L, brass, { skip: '' }); K.box(20.62, y0 - 0.1, m, 0.14, 0.12, L, brass, { skip: '' }); for (let i = 0; i <= 5; i++) K.box(20.62, y0, z0 + 0.1 + i * (L - 0.2) / 5, 0.12, y1 - y0, 0.09, brass, { skip: 'tb' }); F.glass([20.6, y0, z0 + 0.1], [20.6, y0, z1 - 0.1], [20.6, y1, z1 - 0.1], [20.6, y1, z0 + 0.1], '#7fe6f0', 0.03);
  for (let i = 0; i < 34; i++) { const z = z0 + 0.5 + R() * (L - 1), x = 21 + R() * 0.7, h = 0.5 + R() * 1.1, c = R.pick(['#1f9a5a', '#2ab87a', '#c8407a', '#7a3dc8', '#e08a3a']); const P = []; for (let j = 0; j <= 5; j++) P.push([x + Math.sin(j * 1.1 + i) * 0.06, y0 + j / 5 * h, z + Math.cos(j * 0.9 + i) * 0.09]); K.tube(P, 0.028, S(c, 0, 0.8, 0.55, 3), { seg: 4 }); }
  for (let i = 0; i < 14; i++) K.ball(20.9 + R() * 0.8, y0 + 0.03, z0 + 0.6 + R() * (L - 1.2), 0.1 + R() * 0.2, S(R.pick(['#6a5a7a', '#8a5a6a', '#4a5a7a', '#d8607a']), 0, 0.9, 0.3, 3), { seg: 8, sy: 0.7, from: 0.4 });
  K.at(21.25, y0 + 0.06, 14.6, 0.25, () => { const w = S('#5a4030', 2, 0.9, 0.35, 3); K.lathe(0, 0.16, 0, [[0.02, -0.2], [0.2, -0.12], [0.26, 0.05], [0.25, 0.12]], w, { seg: 10 }); K.rod([0, 0.1, 0], [0.08, 0.85, 0.1], 0.02, w); K.rod([0.04, 0.55, -0.25], [0.06, 0.6, 0.32], 0.014, w); K.at(0, 0.18, 0.4, 0, () => K.lathe(0, 0, 0, [[0.02, -0.2], [0.17, -0.1], [0.22, 0.1]], w, { seg: 8 }), 0.5); }, 0, 0.35);
  for (let i = 0; i < (low ? 46 : 74); i++) { const z = z0 + 0.35 + i * (L - 0.7) / (low ? 46 : 74), h = 0.2 + R() * 0.12, c = R.pick(['#0f5a30', '#8a4a10', '#c8d8e0', '#7a1030', '#1a3a7a', '#d89a30', '#e05a8a', '#30b0b0']); K.lathe(20.42 + R() * 0.1, T + 0.89, z, [[0.036, 0], [0.038, h * 0.62], [0.013, h * 0.8], [0.013, h]], S(c, 0, 0.12, 0.35, 0), { seg: 6 }); }
  K.at(X + 0.1, T + 1.09, 10.2, -PI / 2, () => { K.box(0, 0, 0, 0.5, 0.03, 0.34, chrome); for (const x of [-0.14, 0, 0.14]) { K.cyl(x, 0.03, 0, 0.05, 0.13, chrome, { seg: 8 }); } }); K.at(X + 0.12, T + 1.09, 16.8, 0, () => { K.cyl(0, 0, 0, 0.1, 0.16, S('#dff4f8', 0, 0.1, 0.2), { seg: 10, cap: false }); for (let i = 0; i < 7; i++) K.ball(Math.sin(i * 2.4) * 0.05, 0.05 + i * 0.022, Math.cos(i * 2.4) * 0.05, 0.035, S('#e8d23a', 0, 0.5), { seg: 6 }); });
  K.at(18.0, 0, m, -PI / 2, () => { K.pic('s_bar', 0, 3.28, 0.0, 3.0, 0.4, S('#fff', 8, 0.5, 1.8, 1)); K.box(0, 3.04, -0.08, 3.2, 0.48, 0.1, black); }); K.at(18.0, 0, m + 4.4, -PI / 2, () => { K.pic('menu', 0, 2.72, 0.01, 0.92, 1.16, S('#fff', 8, 0.5, 0.95)); K.box(0, 2.12, -0.05, 1.0, 1.22, 0.06, brass); });
  for (let i = 0; i < 6; i++) { const z = z0 + 1.2 + i * 2.12; K.rod([X, MEZ - 0.24, z], [X, 3.0, z], 0.012, black, 4); K.ball(X, 2.86, z, 0.15, S('#ffc890', 0, 0.4, 2.0), { seg: 12 }); K.lathe(X, 2.84, z, [[0.17, 0], [0.13, 0.12], [0.03, 0.2]], brass, { seg: 12 }); F.halo(X - 0.2, 2.86, z, 0.01, 0.01, '#ffb070', 0.1); F.spot(X + 0.1, T + 1.1, z, 1.5, 1.5, '#ffb070', 0.35); }
}
function bell(K, F, low) {
  const seg = low ? 16 : 28, B = S('#b98a42', 10, 0.3), inn = S('#3a2214', 0, 0.7), a0 = 0.95, a1 = TAU - 0.95;
  K.at(BELL.x, BELL.y, BELL.z, BELL.h, () => {
    const P = [[1.72, 0], [1.8, 0.12], [1.84, 0.7], [1.82, 1.5], [1.66, 2.15], [1.28, 2.72], [0.72, 3.08], [0.3, 3.2]]; K.lathe(0, 0, 0, P.map(([r, y]) => [r, y]), B, { seg, a0, a1 }); K.lathe(0, 0, 0, P.map(([r, y]) => [r - 0.07, y]), inn, { seg, a0, a1, flip: true });
    K.lathe(0, 0, 0, [[1.18, 2.8], [0.72, 3.085], [0.3, 3.2]], B, { seg }); K.lathe(0, 0, 0, [[1.1, 2.78], [0.66, 3.02], [0.25, 3.12]], inn, { seg, flip: true });
    for (const s of [-1, 1]) { const R0 = P.slice(0, 6).map(([r, y]) => [Math.sin(s * a0) * r, y, Math.cos(s * a0) * r]); K.tube([...R0, [Math.sin(s * a0 * 0.5) * 1.24, 2.8, Math.cos(s * a0 * 0.5) * 1.24], [0, 2.84, 1.22]], 0.075, B, { smooth: 20, seg: 7 }); K.tube([...R0, [Math.sin(s * a0 * 0.5) * 1.26, 2.8, Math.cos(s * a0 * 0.5) * 1.26], [0, 2.84, 1.24]].map((q) => [q[0] * 0.95, q[1], q[2] * 0.95 + 0.12]), 0.02, neon(C.pink, 3, 1), { smooth: 20, seg: 4 }); }
    for (const y of [0.3, 1.5, 2.15]) { const r = y < 1 ? 1.86 : y < 2 ? 1.86 : 1.7; K.lathe(0, y, 0, [[r - 0.03, -0.06], [r + 0.02, -0.05], [r + 0.02, 0.05], [r - 0.03, 0.06]], brass, { seg, a0, a1 }); for (let i = 0; i <= 14; i++) { const a = lerp(a0 + 0.08, a1 - 0.08, i / 14); K.ball(Math.sin(a) * (r + 0.03), y, Math.cos(a) * (r + 0.03), 0.028, brass, { seg: 5 }); } }
    for (const a of [1.75, 2.65, TAU - 1.75, TAU - 2.65]) K.at(Math.sin(a) * 1.83, 1.02, Math.cos(a) * 1.83, a, () => { K.at(0, 0, 0, 0, () => { K.lathe(0, 0, 0, [[0.24, 0], [0.33, 0.02], [0.33, 0.1], [0.24, 0.12]], brass, { seg: 16 }); K.disc(0, 0.03, 0, 0.25, S('#ffb86a', 0, 0.3, 1.8, 1), 16); }, PI / 2); });
    // rig on top and the hanging chain
    K.lathe(0, 3.18, 0, [[0.32, 0], [0.3, 0.16], [0.12, 0.2]], brass, { seg: 14 }); for (let i = 0; i < 22; i++) K.at(0, 3.42 + i * 0.2, 0, i % 2 ? PI / 2 : 0, () => K.tube([[-0.055, 0, 0], [-0.055, 0.17, 0], [0, 0.22, 0], [0.055, 0.17, 0], [0.055, 0, 0], [0, -0.05, 0], [-0.055, 0, 0]], 0.018, chrome, { seg: 4 }));
    K.tube([[0.2, 3.3, 0], [0.9, 3.7, -0.4], [1.2, 5.2, -0.8], [0.8, 7.7, -1.2]], 0.06, S('#1c1a22', 0, 0.6), { smooth: 18, seg: 6 });
    // desk
    K.box(0, 0, 1.02, 2.3, 0.94, 0.62, S('#17101f', 0, 0.3), { lo: 0.8 }); K.at(0, 0.945, 1.02, PI, () => { K.box(0, 0, 0, 2.36, 0.05, 0.7, black); K.quad([-1.05, 0.056, 0.27], [1.05, 0.056, 0.27], [1.05, 0.056, -0.27], [-1.05, 0.056, -0.27], S('#fff', 8, 0.35, 0.8), ATLAS.decks); }); for (const s of [-1, 1]) K.cyl(s * 0.6, 1.005, 1.02, 0.19, 0.02, S('#101016', 0, 0.2), { seg: 20 });
    for (let i = 0; i < 13; i++) { const x = -1.08 + i * 0.18; K.box(x, 0.08, 1.335, 0.1, 0.78, 0.02, S(i % 3 ? '#2de2e6' : '#ff3d8b', 0, 0.4, 2.0, 6), { skip: 'nb' }); const p = K.u.length; for (let q = p - 32; q < p; q += 2) K.u[q] = Math.abs(i - 6) * 0.6; }
    K.disc(0, 0.012, 0, 1.66, S('#1a1420', 10, 0.5), 20); K.at(0.95, 0.99, 1.0, 0.4, () => { K.box(0, 0, 0, 0.34, 0.02, 0.24, black); K.quad([0.16, 0.03, -0.12], [-0.16, 0.03, -0.12], [-0.16, 0.24, -0.19], [0.16, 0.24, -0.19], S('#7df3f5', 0, 0.4, 1.4)); });
  }); F.at(BELL.x, BELL.y, BELL.z, BELL.h, () => F.halo(0, 1.4, 1.5, 4.6, 3.6, C.amber, 0.12, 1));
}

// ---- back of house: another world, warm bulbs and worn paint. Zones: 1 corridor and stairs, 2 Olvido's room, 3 dressing room, 4 light room, 5 office
function mirrorDesk(K, x, y, z, ry, w, zn, sit = 1) {
  K.at(x, y, z, ry, () => {
    K.box(0, 0.7, 0.24, w, 0.05, 0.5, S('#c9b79c', 2, 0.4), { skip: '' }); for (const s of [-1, 1]) K.box(s * (w / 2 - 0.05), 0, 0.24, 0.06, 0.7, 0.44, S('#8a5a3a', 2, 0.6));
    K.box(0, 0.86, 0.03, w - 0.1, 1.02, 0.05, S('#7a4a2a', 2, 0.5)); K.quad([-w / 2 + 0.16, 0.97, 0.062], [w / 2 - 0.16, 0.97, 0.062], [w / 2 - 0.16, 1.78, 0.062], [-w / 2 + 0.16, 1.78, 0.062], S('#8f9fb0', 10, 0.05));
    const n = Math.max(3, Math.round(w / 0.3)); for (let i = 0; i <= n; i++) K.ball(-w / 2 + 0.1 + i * (w - 0.2) / n, 1.835, 0.09, 0.034, S('#ffe2b0', 0, 0.5, 3.2, 4), { seg: 7 }); for (const s of [-1, 1]) for (let i = 0; i < 3; i++) K.ball(s * (w / 2 - 0.1), 1.08 + i * 0.27, 0.09, 0.034, S('#ffe2b0', 0, 0.5, 3.2, 4), { seg: 7 });
    const R = makeRng(Math.round(x * 31 + z * 17) + zn); for (let i = 0; i < 7; i++) { const px = (R() - 0.5) * (w - 0.3), c = R.pick(['#ff5d8f', '#f4efe4', '#ffb13d', '#2a9d8f', '#c81e4a', '#7a5cff']); K.cyl(px, 0.75, 0.2 + R() * 0.2, 0.018 + R() * 0.02, 0.05 + R() * 0.09, S(c, 0, 0.3), { seg: 6 }); }
    if (sit) { K.cyl(0, 0, 0.86, 0.17, 0.02, chrome, { seg: 10 }); K.cyl(0, 0, 0.86, 0.022, 0.42, chrome, { seg: 5, cap: false }); K.cyl(0, 0.42, 0.86, 0.18, 0.07, S(C.wine2, 1, 0.8), { seg: 12 }); }
  });
}
function rack(K, x, y, z, ry, w, seed, pal) { K.at(x, y, z, ry, () => { K.rod([-w / 2, 1.72, 0], [w / 2, 1.72, 0], 0.018, chrome, 6); for (const s of [-1, 1]) { K.rod([s * w / 2, 0.06, 0], [s * w / 2, 1.72, 0], 0.016, chrome, 5); K.rod([s * w / 2, 0.06, -0.26], [s * w / 2, 0.06, 0.26], 0.016, chrome, 5); } const R = makeRng(seed), n = Math.round(w / 0.13); for (let i = 0; i < n; i++) { const c = R.pick(pal), h = 0.7 + R() * 0.55, q = R(); K.at(-w / 2 + 0.1 + i * (w - 0.2) / (n - 1), 1.66 - h, 0, (R() - 0.5) * 0.25, () => { K.box(0, 0, 0, 0.07, h - 0.12, 0.42 + R() * 0.12, S(c, q < 0.5 ? 14 : 1, 0.6), { lo: 0.55 }); K.box(0, h - 0.12, 0, 0.06, 0.12, 0.28, S(c, 0, 0.9)); }); } }); }
function buildBack(low) {
  const K = new Mesher(1), F = new Soft(1), HC = 3.2, pale = S('#8a7f8c', 0, 0.9), dado = S('#2f5a5c', 0, 0.35), floorC = S('#5a4a44', 2, 0.55), rose = S('#7a3048', 0, 0.9), tiles = S('#c9d4d0', 9, 0.25);
  const Z = (n, fn) => { const a = K.zone, b = F.zone; K.zone = F.zone = n; fn(); K.zone = a; F.zone = b; };
  // both faces of a wall, with the skirting painted up to 1.1 m. sides: [style towards the left when walking a -> b, right, zones]
  const wall2 = (ax, az, bx, bz, y0, y1, holes, za, zb, sa, sb, low1 = true) => { const L = Math.hypot(bx - ax, bz - az), nx = -(bz - az) / L * 0.09, nz = (bx - ax) / L * 0.09, back = holes.map(([a, b, c, d]) => [L - b, L - a, c, d]); Z(za, () => { K.wall(ax + nx, az + nz, bx + nx, bz + nz, y0, y1, sa, holes); }); Z(zb, () => K.wall(bx - nx, bz - nz, ax - nx, az - nz, y0, y1, sb, back)); void low1;
    for (const [a, b, c, d] of holes) { const dx = (bx - ax) / L, dz = (bz - az) / L, ry = Math.atan2(-dz, dx), jamb = S('#6b4429', 2, 0.5); Z(1, () => { for (const q of [a, b]) K.at(ax + dx * q, c, az + dz * q, ry, () => K.box(0, 0, 0, 0.1, d - c + 0.08, 0.3, jamb)); K.at(ax + dx * (a + b) / 2, d, az + dz * (a + b) / 2, ry, () => K.box(0, 0, 0, b - a + 0.1, 0.1, 0.3, jamb, { skip: '' })); }); }
    // colliders between the holes, and lintels above them
    const cuts = [0, ...holes.flatMap(([a, b]) => [a, b]), L], put = (p, q, h0, h1) => { if (q - p < 0.02) return; const dx = (bx - ax) / L, dz = (bz - az) / L, x0 = ax + dx * p, x1 = ax + dx * q, w0 = az + dz * p, w1 = az + dz * q; block(Math.min(x0, x1) - (dx ? 0 : 0.1), Math.max(x0, x1) + (dx ? 0 : 0.1), Math.min(w0, w1) - (dz ? 0 : 0.1), Math.max(w0, w1) + (dz ? 0 : 0.1), h1, h0, { walk: false }); };
    for (let i = 0; i < cuts.length; i += 2) put(cuts[i], cuts[i + 1], y0, y1); for (const [a, b, , d] of holes) put(a, b, d, y1); };
  // ---- floors, ceilings, outer walls
  Z(1, () => { K.floor(-22, -10, 13.1, 16.9, 0, floorC); K.floor(-14, -10, 6.7, 13.1, 0, floorC); K.floor(-14, -10, 16.9, 29, 0, floorC); K.ceil(-22, -10, 13.1, 16.9, HC, pale); K.ceil(-14, -10, 16.9, 20.5, HC, pale); K.ceil(-14, -10, 20.5, 29, 4.2, pale, 0.7); K.wall(-14, 20.5, -10, 20.5, HC, 4.2, pale); K.wall(-13.9, 29, -13.9, 20.5, HC, 4.2, pale); K.ceil(-12.2, -10, 6.7, 13.1, HC, pale); K.ceil(-14, -10, 6.7, 12.6, 6.5, pale, 0.6);
    K.wall(-22, 16.9, -22, 13.1, 0, HC, pale, [[0.95, 2.85, 0, 2.3]]); K.wall(-10.02, 6.7, -10.02, 20.5, 0, HC, pale, [[7.3, 9.3, T, 2.95]]); K.wall(-10.02, 20.5, -10.02, 29, 0, 4.2, pale, [[4.1, 7.5, STAGE, 4.2]]); K.wall(-10, 29, -14, 29, 0, 4.2, pale); K.wall(-10.02, 6.7, -10.02, 12.6, HC, 6.5, pale); K.wall(-13.9, 12.6, -13.9, 6.7, HC, 6.5, pale); K.wall(-14, 6.76, -10, 6.76, HC, 6.5, pale); });
  Z(2, () => { K.floor(-22, -14, 6.7, 13.1, 0, S('#5a3a2a', 2, 0.4)); K.ceil(-22, -14, 6.7, 13.1, HC, S('#8a6a70', 0, 0.9)); K.wall(-21.98, 13.1, -21.98, 6.7, 0, HC, rose); }); Z(3, () => { K.floor(-22, -14, 16.9, 29, 0, S('#4a4048', 2, 0.6)); K.ceil(-22, -14, 16.9, 29, HC, pale); K.wall(-21.98, 29, -21.98, 16.9, 0, HC, S('#3f6a70', 0, 0.85)); K.wall(-14, 28.98, -22, 28.98, 0, HC, S('#3f6a70', 0, 0.85)); }); Z(4, () => { K.floor(-22, -10, 0, 6.7, 0, S('#4a4a50', 0, 0.8)); K.ceil(-22, -10, 0, 6.7, HC, S('#4a4850', 0, 0.9)); K.wall(-21.98, 6.7, -21.98, 0, 0, HC, lime); K.wall(-22, 0.02, -10, 0.02, 0, HC, lime); K.wall(-10.02, 0, -10.02, 6.7, 0, HC, lime); });
  wall2(-22, 13.1, -14, 13.1, 0, HC, [[4.4, 5.6, 0, 2.2]], 1, 2, pale, rose); wall2(-22, 16.9, -14, 16.9, 0, HC, [[4.4, 5.7, 0, 2.2]], 3, 1, S('#3f6a70', 0, 0.85), pale); wall2(-14, 29, -14, 16.9, 0, HC, [[8.6, 10.0, 0, 2.2]], 1, 3, pale, S('#3f6a70', 0, 0.85)); wall2(-14, 13.1, -14, 6.7, 0, HC, [], 1, 2, pale, rose); wall2(-22, 6.7, -10, 6.7, 0, HC, [[9.9, 11.3, 0, 2.2]], 1, 4, rose, lime);
  Z(2, () => K.wall(-22, 6.8, -14.1, 6.8, 0, HC, rose)); // the wall of Olvido's room is hers, not of the stairs hall
  // hall side wall, in one block with its doors
  block(-10.2, -10, -0.2, 14, H, -0.4, { walk: false }); block(-10.2, -10, 16, 24.6, H, -0.4, { walk: false }); block(-10.2, -10, 28, 29, H, -0.4, { walk: false }); block(-10.2, -10, 14, 16, H, 2.95, { walk: false }); block(-10.2, -10, 24.6, 28, H, 4.3, { walk: false });
  // office slab with the stair well open
  block(-22, -10.2, -0.2, 6.7, OFF, HC, { walk: true }); block(-22, -10.2, 12.6, 20.6, OFF, HC, { walk: true }); block(-22, -14, 20.6, 29, OFF, HC, { walk: true }); block(-14, -10.2, 20.6, 29, 4.5, 4.2, { walk: false }); block(-22, -14, 6.7, 12.6, OFF, HC, { walk: true }); block(-12.15, -10.2, 6.7, 12.6, OFF, HC, { walk: true });
  // ---- corridor: pipes, cables, notes, lockers; four steps up to the hall, seven to the wing of the stage
  Z(1, () => {
    for (let i = 0; i < 4; i++) { const x = -11.65 + i * 0.36; K.box(x + 0.18, 0, 15, 0.36, 0.15 * (i + 1), 2.2, S('#4a3a34', 2, 0.5)); K.box(x + 0.004, 0.15 * (i + 1) - 0.03, 15, 0.012, 0.03, 2.2, S(C.amber, 0, 0.5, 0.5, 4), { skip: 'ebns' }); block(x, -10, 13.9, 16.1, 0.15 * (i + 1), -0.4, { walk: true }); } K.box(-10.1, 0, 15, 0.3, T, 2.2, S('#4a3a34', 2, 0.5));
    for (let i = 0; i < 7; i++) { const z = 21.7 + i * 0.33, h = STAGE * (i + 1) / 7; K.box(-12, 0, z + 0.165, 3.9, h, 0.33, S('#33282a', 15, 0.5)); block(-14, -10, z, 29, h, -0.4, { walk: true }); } K.floor(-14, -10, 24, 29, STAGE + 0.004, S('#33282a', 15, 0.5));
    K.tube([[-22, 2.92, 13.35], [-14.2, 2.92, 13.35], [-14.2, 2.92, 13.35]], 0.06, S('#8a9aa0', 10, 0.4)); K.tube([[-22, 2.78, 13.32], [-14.2, 2.78, 13.32]], 0.035, S('#b8432f', 0, 0.4)); K.rod([-13.7, 3.0, 17], [-13.7, 3.0, 29], 0.05, S('#8a9aa0', 10, 0.4), 7);
    K.pic('notes', -15.4, 1.62, 13.21, 0.9, 0.68, S('#fff', 8, 0.8)); K.pic('s_perla', -17, 2.42, 13.21, 0.9, 0.22, S('#fff', 8, 0.6, 0.9, 4)); K.at(-17, 0, 16.79, PI, () => K.pic('s_cam', 0, 2.44, 0, 1.0, 0.25, S('#fff', 8, 0.6, 0.9, 4))); K.at(-10.14, 0, 15, -PI / 2, () => K.pic('s_quiet', 0, 3.02, 0, 1.0, 0.24, S('#fff', 8, 0.6, 1.4, 4))); K.pic('s_light', -11.4, 2.44, 6.81, 1.1, 0.27, S('#fff', 8, 0.6, 0.9, 4)); K.pic('s_office', -13, 5.75, 6.84, 1.1, 0.27, S('#fff', 8, 0.6, 0.9, 4)); K.at(-21.93, 0, 15, PI / 2, () => K.pic('s_out', 0, 2.52, 0, 0.9, 0.23, S('#fff', 8, 0.5, 2.0, 5)));
    K.at(-21.95, 0, 15, PI / 2, () => { K.box(0, 0, 0, 1.6, 2.2, 0.06, S('#5a2340', 0, 0.5)); K.box(0, 1.0, 0.05, 1.5, 0.07, 0.06, brass); });
    for (let i = 0; i < 5; i++) K.at(-21 + i * 0.62, 0, 13.42, 0, () => { K.box(0, 0.08, 0, 0.6, 1.95, 0.45, S(['#c8553d', '#2f6a70', '#c9963c', '#2f6a70', '#c8553d'][i], 0, 0.45), { bev: 0.015 }); K.box(0.2, 1.05, 0.235, 0.03, 0.12, 0.02, chrome); for (let q = 0; q < 3; q++) K.box(0, 1.7 + q * 0.06, 0.228, 0.3, 0.02, 0.01, black); }); block(-21.35, -18.2, 13.1, 13.66, 2, 0, { walk: false });
    for (const [x, z, s, c] of [[-13.4, 14.0, 0.7, '#1f2430'], [-13.5, 28.2, 0.9, '#1f2430'], [-10.8, 28.3, 0.7, '#2a1f30']]) { const y = z > 24 ? STAGE : 0; if (z < 24) continue; K.box(x, y, z, s, 0.62, 0.6, S(c, 0, 0.5), { bev: 0.02 }); for (const q of [-1, 1]) K.box(x + q * (s / 2 - 0.03), y, z, 0.05, 0.64, 0.63, chrome); block(x - s / 2, x + s / 2, z - 0.3, z + 0.3, y + 0.62, y); }
    for (const [x, z, y] of [[-20, 15, HC], [-16.5, 15, HC], [-12.4, 15, HC], [-12.2, 19.6, 4.2], [-12, 26, 4.2], [-11.2, 9.4, HC], [-13, 8.4, 6.5], [-13, 11.8, 6.5]]) { K.cyl(x, y - 0.12, z, 0.12, 0.12, S('#5a5560', 10, 0.4), { seg: 10, cap: false }); K.ball(x, y - 0.14, z, 0.075, S('#ffdca0', 0, 0.5, 3.0, 4), { seg: 8 }); }
    // stairs to the office
    for (let i = 0; i < 17; i++) { const z = 7.25 + i * 0.315, y = i * 0.2; K.box(-13, y, z + 0.1575, 1.6, 0.2, 0.315, S('#6b4429', 2, 0.5)); K.box(-13, y + 0.2, z + 0.1575, 0.9, 0.012, 0.33, S('#7a1a34', 1, 0.9)); block(-13.9, -12.2, z, 12.62, (i + 1) * 0.2, i * 0.2 - 0.35, { walk: true }); }
    K.quad([-12.19, 0, 12.6], [-12.19, 0, 7.25], [-12.19, 0.05, 7.25], [-12.19, 3.2, 12.6], S('#6b4429', 2, 0.6)); K.cyl(-12.17, 0, 8.3, 0.055, 1.72, S('#8a5a34', 2, 0.35), { seg: 8 }); K.rod([-12.17, 1.62, 8.3], [-12.17, 4.35, 12.6], 0.035, S('#8a5a34', 2, 0.35), 8); for (let i = 0; i < 7; i++) K.rod([-12.17, 0.8 + i * 0.4, 8.6 + i * 0.63], [-12.17, 1.78 + i * 0.4, 8.6 + i * 0.63], 0.013, black, 4); block(-12.24, -12.1, 8.3, 12.62, OFF + 1, 0); block(-13.9, -12.2, 9.6, 12.4, 0.9, -0.1, { walk: false });
  });
  // ---- Olvido's dressing room: a cabin of wine velvet, big round mirror, trunk, costumes, flowers
  Z(2, () => {
    K.quad([-19.7, 0.008, 11.4], [-16.3, 0.008, 11.4], [-16.3, 0.008, 8.6], [-19.7, 0.008, 8.6], S('#fff', 8, 0.95), ATLAS.kilim);
    K.at(-21.9, 0, 9.7, PI / 2, () => { K.box(0, 0.72, 0.28, 2.6, 0.06, 0.58, S('#4a2216', 2, 0.25), { skip: '', bev: 0.02 }); for (const s of [-1, 1]) { K.box(s * 0.98, 0, 0.28, 0.6, 0.72, 0.52, S('#4a2216', 2, 0.35)); for (let i = 0; i < 3; i++) { K.box(s * 0.98, 0.08 + i * 0.21, 0.545, 0.52, 0.18, 0.02, S('#5a2c1c', 2, 0.3)); K.ball(s * 0.98, 0.17 + i * 0.21, 0.57, 0.018, brass, { seg: 6 }); } }
      K.at(0, 1.62, 0.06, 0, () => { K.lathe(0, 0, 0, [[0.62, 0], [0.74, 0.02], [0.76, 0.08], [0.64, 0.1]], brass, { seg: 32 }); K.disc(0, 0.06, 0, 0.64, S('#9aa8b8', 10, 0.04), 32); }, PI / 2); for (let i = 0; i < 18; i++) { const a = i / 18 * TAU; K.ball(Math.sin(a) * 0.85, 1.62 + Math.cos(a) * 0.85, 0.12, 0.04, S('#ffe2b0', 0, 0.5, 3.2, 4), { seg: 8 }); }
      const R = makeRng(9); for (let i = 0; i < 12; i++) { const x = (R() - 0.5) * 2.2; K.cyl(x, 0.78, 0.2 + R() * 0.26, 0.02 + R() * 0.02, 0.05 + R() * 0.12, S(R.pick(['#ffd98a', '#ff5d8f', '#f4efe4', '#7a1fa2', '#2a9d8f']), 0, 0.15), { seg: 8 }); } K.cyl(1.05, 0.78, 0.3, 0.07, 0.24, S('#2f8f9a', 0, 0.1), { seg: 12, r2: 0.05 }); for (let i = 0; i < 16; i++) { const a = i * 2.4, r = 0.05 + 0.012 * i; K.ball(1.05 + Math.sin(a) * r, 1.1 + (i % 5) * 0.045, 0.3 + Math.cos(a) * r, 0.045, S(R.pick(['#ff3d6a', '#ff7a9c', '#fff0f4']), 0, 0.8), { seg: 6 }); K.rod([1.05, 1.0, 0.3], [1.05 + Math.sin(a) * r, 1.1 + (i % 5) * 0.045, 0.3 + Math.cos(a) * r], 0.005, S('#2a7a3a'), 3); }
      K.at(0, 0, 1.05, PI, () => { K.box(0, 0.36, 0, 0.56, 0.12, 0.5, S(C.wine2, 1, 0.8), { bev: 0.04 }); K.lathe(0, 0.42, 0.05, [[0.3, 0], [0.32, 0.3], [0.28, 0.42]], S(C.wine2, 1, 0.8), { seg: 14, a0: PI * 0.55, a1: PI * 1.45, flip: false }); for (const a of [-1, 1]) for (const b of [-1, 1]) K.rod([a * 0.22, 0, b * 0.2], [a * 0.24, 0.37, b * 0.21], 0.02, brass, 5); }); }); block(-22, -21.2, 8.35, 11.05, 1.2);
    rack(K, -15.9, 0, 7.4, 0, 2.6, 11, ['#7a1fa2', '#d8b04a', '#c81e4a', '#1f8f8a', '#f0e6d8', '#241433']); block(-17.3, -14.5, 7.1, 7.7, 1.8, 0, { walk: false }); K.at(-20, 0, 7.35, 0.0, () => { K.box(0, 0, 0, 1.3, 0.66, 0.7, S('#3a5a6a', 0, 0.5), { bev: 0.04 }); for (const x of [-0.42, 0, 0.42]) K.box(x, 0, 0, 0.06, 0.68, 0.73, brass); K.pic('label', 0, 0.36, 0.37, 0.5, 0.12, S('#fff', 8, 0.7)); }); block(-20.7, -19.3, 6.95, 7.75, 0.7);
    sofa(K, -14.75, 0, 10.6, -PI / 2, 2.0, '#8c1634'); block(-15.3, -14.1, 9.4, 11.8, 0.75); K.at(-14.13, 0, 10.6, -PI / 2, () => K.pic('photos', 0, 1.95, 0.0, 2.3, 1.41, S('#fff', 8, 0.5))); K.at(-18.6, 0, 6.82, 0, () => { K.pic('po_perla', 0, 1.85, 0.01, 0.9, 1.32, S('#fff', 8, 0.5)); K.box(0, 1.17, -0.02, 1.0, 1.36, 0.04, brass); });
    K.cyl(-14.7, 0, 12.5, 0.16, 0.03, brass, { seg: 10 }); K.cyl(-14.7, 0, 12.5, 0.018, 1.45, brass, { seg: 5, cap: false }); K.lathe(-14.7, 1.42, 12.5, [[0.24, 0], [0.13, 0.26]], S('#ffb0a0', 0, 0.8, 1.3, 4), { seg: 14 }); K.at(-21.93, 0, 12.2, PI / 2, () => { K.cloth(0, 0.05, 0.12, 1.3, 2.7, S(C.wine, 1, 0.85), { folds: 5 }); });
    for (const [x, z] of [[-18.4, 10]]) { K.rod([x, HC, z], [x, 2.75, z], 0.012, brass, 4); for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; K.tube([[x, 2.72, z], [x + Math.sin(a) * 0.22, 2.62, z + Math.cos(a) * 0.22], [x + Math.sin(a) * 0.36, 2.74, z + Math.cos(a) * 0.36]], 0.012, brass, { smooth: 6, seg: 4 }); K.ball(x + Math.sin(a) * 0.36, 2.8, z + Math.cos(a) * 0.36, 0.045, S('#ffe2b0', 0, 0.5, 2.6, 4), { seg: 7 }); } }
  });
  // ---- dressing room of the company
  Z(3, () => {
    for (let i = 0; i < 4; i++) mirrorDesk(K, -21.9, 0, 19 + i * 1.75, PI / 2, 1.6, 3); block(-22, -21.35, 18.1, 25.2, 1.2); rack(K, -15.2, 0, 26.9, PI / 2, 2.8, 21, ['#1fb6c9', '#ff3d8b', '#e9e2ea', '#1fb6c9', '#ffcf5a']); rack(K, -15.2, 0, 23.6, PI / 2, 2.4, 22, ['#0c0b12', '#17151d', '#241433', '#0c0b12', '#2de2e6']); block(-15.6, -14.1, 22.3, 28.4, 1.8, 0, { walk: false });
    K.box(-18.2, 0.4, 28.4, 3.6, 0.07, 0.42, S('#c9b79c', 2, 0.5), { skip: '' }); for (const x of [-19.8, -18.2, -16.6]) K.box(x, 0, 28.4, 0.06, 0.4, 0.36, chrome); block(-20, -16.4, 28.1, 28.7, 0.48); const R = makeRng(3); for (let i = 0; i < 7; i++) for (const q of [-1, 1]) K.at(-19.8 + i * 0.5 + q * 0.06, 0, 28.05, (R() - 0.5) * 0.5, () => { K.box(0, 0.0, 0, 0.09, 0.07, 0.25, S(R.pick(['#e9e2ea', '#ff3d8b', '#17151d']), 0, 0.4)); });
    K.at(-18.2, 0, 28.94, PI, () => { for (const [p, x] of [['po_marea', -1.3], ['po_faro', 0], ['po_sal', 1.3]]) K.pic(p, x, 2.05, 0, 0.92, 1.35, S('#fff', 8, 0.7)); });
    // lamps for the show drying on a rack: the lantern heads of Los Farolillos
    K.rod([-20.9, 2.35, 17.35], [-17.9, 2.35, 17.35], 0.02, chrome, 5); for (let i = 0; i < 7; i++) { const x = -20.7 + i * 0.44, c = ['#ffb13d', '#ff3d8b', '#2de2e6'][i % 3]; K.rod([x, 2.35, 17.35], [x, 2.05, 17.35], 0.006, black, 3); K.ball(x, 1.88, 17.35, 0.17, S(c, 0, 0.6, 0.85, 4), { seg: 10, sy: 1.1 }); }
    sofa(K, -18.2, 0, 24.6, 0, 2.2, '#2f6a70'); block(-19.4, -17, 24.1, 25.1, 0.75); K.box(-18.2, 0, 23.2, 0.9, 0.4, 0.55, S('#6b4429', 2, 0.4), { bev: 0.02 }); block(-18.7, -17.7, 22.9, 23.5, 0.42); K.cyl(-18.4, 0.4, 23.2, 0.04, 0.1, S('#f4efe4'), { seg: 8 }); K.box(-18, 0.4, 23.15, 0.26, 0.05, 0.2, S('#e8a13d', 0, 0.8));
    for (const z of [19.6, 23, 26.6]) { K.box(-18, HC - 0.1, z, 1.5, 0.07, 0.16, S('#d8dce4', 0, 0.5), { skip: '' }); K.box(-18, HC - 0.13, z, 1.4, 0.035, 0.06, S('#fff0d8', 0, 0.5, 2.4, 4), { skip: 't' }); }
  });
  // ---- light room: the board, flight cases, coils, spare neon
  Z(4, () => {
    K.at(-19.6, 0, 0.1, 0, () => { K.box(0, 0.55, 0.1, 1.5, 1.9, 0.24, S('#3c4350', 10, 0.5), { skip: '', bev: 0.02 }); K.pic('fusebox', 0, 1.52, 0.228, 1.3, 1.73, S('#fff', 8, 0.5)); K.box(0, 1.98, 0.232, 0.62, 0.34, 0.03, black, { skip: '' }); for (const s of [-1, 1]) K.box(s * 0.24, 2.05, 0.255, 0.05, 0.2, 0.05, brass, { skip: '' }); for (let i = 0; i < 5; i++) K.tube([[-0.5 + i * 0.25, 2.45, 0.12], [-0.5 + i * 0.25, 2.8, 0.1], [-0.4 + i * 0.4, 3.18, 0.1]], 0.03, S(['#17151d', '#c8553d', '#17151d', '#e9c46a', '#17151d'][i], 0, 0.6), { smooth: 8, seg: 5 }); }); K.pic('s_risk', -17.6, 1.8, 0.05, 1.2, 0.3, S('#fff', 8, 0.6, 0.3, 4)); block(-20.4, -18.8, 0, 0.36, 2.6);
    const cs = (x, z, w, h, d, ry = 0, y = 0) => { K.at(x, y, z, ry, () => { K.box(0, 0.1, 0, w, h, d, S('#1d2230', 0, 0.45), { bev: 0.015 }); for (const a of [-1, 1]) for (const b of [-1, 1]) K.box(a * (w / 2 - 0.02), 0.1, b * (d / 2 - 0.02), 0.05, h + 0.01, 0.05, chrome); K.box(0, 0.1 + h * 0.62, 0, w + 0.012, 0.04, d + 0.012, chrome); for (const a of [-1, 1]) K.cyl(a * w * 0.36, 0, d * 0.32, 0.05, 0.1, black, { seg: 6 }); }); };
    cs(-14, 1.0, 1.4, 0.8, 0.8); cs(-14.1, 1.0, 1.0, 0.6, 0.7, 0, 0.9); cs(-12.4, 1.1, 1.1, 1.1, 0.8, 0.12); cs(-16.6, 5.7, 1.6, 0.75, 0.8, 0); block(-14.7, -13.3, 0.5, 1.5, 1.7); block(-13, -11.8, 0.6, 1.6, 1.25); block(-17.4, -15.8, 5.3, 6.2, 0.86);
    for (let i = 0; i < 3; i++) K.at(-21.8, 1.2 + (i === 1 ? 0.55 : 0), 2.6 + i * 0.85, PI / 2, () => K.at(0, 0, 0, 0, () => { for (let j = 0; j < 4; j++) K.lathe(0, 0.02 + j * 0.045, 0, [[0.2, 0], [0.245, 0.022], [0.2, 0.044], [0.16, 0.022], [0.2, 0]], S(['#17151d', '#c8553d', '#1f6a70'][i], 0, 0.6), { seg: 16 }); }, PI / 2)); K.at(-10.12, 0, 3.4, -PI / 2, () => { const P = (a, b) => K.tube(a, 0.03, S(b, 0, 0.4, 0.9, 4), { smooth: 20, seg: 5 }); P([[-1.2, 1.2, 0.08], [-0.9, 1.9, 0.08], [-0.2, 2.1, 0.08], [0.3, 1.8, 0.08], [0.5, 1.2, 0.08]], '#7a3a5a'); P([[0.8, 0.4, 0.08], [0.9, 1.0, 0.08], [0.7, 1.5, 0.08], [0.95, 2.1, 0.08]], '#2a6a72'); });
    K.box(-21.4, 0, 5.6, 0.9, 0.9, 1.5, S('#6b4429', 2, 0.6)); K.box(-21.4, 0.9, 5.6, 0.95, 0.05, 1.6, S('#8a5a3a', 2, 0.4), { skip: '' }); block(-22, -20.9, 4.8, 6.4, 0.95); K.box(-21.4, 0.95, 5.4, 0.3, 0.12, 0.45, S('#c81e4a', 0, 0.4)); K.cyl(-21.3, 0.95, 6.0, 0.07, 0.22, S('#ffb13d', 0, 0.4), { seg: 8 });
    for (const [x, z] of [[-19, 3.2], [-13, 3.6]]) { K.rod([x, HC, z], [x, 2.6, z], 0.01, black, 3); K.ball(x, 2.54, z, 0.07, S('#ffdca0', 0, 0.5, 3.0, 4), { seg: 8 }); K.lathe(x, 2.56, z, [[0.24, 0], [0.05, 0.14]], S('#2f6a4a', 0, 0.4), { seg: 14 }); }
  });
  // ---- Olvido's office, bridge of the ship: the window over the floor, desk, safe, charts, a wheel
  Z(5, () => {
    const W5 = S('#5a2a34', 0, 0.85), panel = S('#5a321f', 2, 0.35), y1 = 6.5; K.floor(-22, -10, 12.6, 20.4, OFF, S('#5a3626', 2, 0.25)); K.ceil(-22, -10, 12.6, 20.4, y1, S('#c9a98a', 0, 0.9)); K.wall(-21.98, 20.4, -21.98, 12.6, OFF, y1, W5); K.wall(-10.02, 12.6, -10.02, 20.4, OFF, y1, W5, [[0.8, 6.8, 4.35, 6.2]]); K.wall(-10, 20.38, -22, 20.38, OFF, y1, W5); K.wall(-22, 12.7, -10, 12.7, OFF, y1, W5, [[8.1, 9.8, OFF, 5.9]]);
    for (const [a, b, c, d] of [[-21.95, 20.4, -21.95, 12.6], [-10, 20.33, -22, 20.33], [-22, 12.74, -13.9, 12.74], [-12.2, 12.74, -10, 12.74], [-10.05, 12.6, -10.05, 20.4]]) K.wall(a, b, c, d, OFF, OFF + 0.9, panel, [], 30); block(-22, -13.9, 12.5, 12.7, y1, OFF, { walk: false }); block(-12.2, -10, 12.5, 12.7, y1, OFF, { walk: false }); block(-13.9, -12.2, 12.5, 12.7, y1, 5.9, { walk: false }); block(-22, -10, 20.4, 20.6, y1, OFF, { walk: false }); block(-22, -10, 12.6, 20.6, y1 + 0.3, y1, { walk: false });
    K.at(-13.05, OFF, 12.66, 0, () => { for (const s of [-1, 1]) K.box(s * 0.92, 0, 0, 0.12, 2.5, 0.3, panel); K.box(0, 2.46, 0, 1.96, 0.12, 0.3, panel, { skip: '' }); });
    for (let i = 0; i <= 4; i++) K.box(-10.05, 4.32, 13.4 + i * 1.5, 0.16, 1.9, 0.12, brass, { skip: 'bt' }); K.box(-10.14, 4.27, 16.4, 0.3, 0.08, 6.3, brass, { skip: '' }); K.box(-10.05, 6.18, 16.4, 0.16, 0.08, 6.3, brass, { skip: '' });
    K.quad([-19.4, OFF + 0.008, 18.6], [-13.2, OFF + 0.008, 18.6], [-13.2, OFF + 0.008, 14.2], [-19.4, OFF + 0.008, 14.2], S('#fff', 8, 0.95), ATLAS.kilim);
    // desk facing the window
    K.at(-17.6, OFF, 16.4, PI / 2, () => { K.box(0, 0, 0, 2.3, 0.72, 0.9, S('#4a2216', 2, 0.3), { bev: 0.01 }); K.box(0, 0.72, 0, 2.5, 0.06, 1.06, S('#5a2c1c', 2, 0.18), { skip: '', bev: 0.02 }); K.quad([-0.3, 0.788, 0.28], [0.3, 0.788, 0.28], [0.3, 0.788, -0.12], [-0.3, 0.788, -0.12], S('#fff', 8, 0.9), ATLAS.ledger); K.cyl(0.85, 0.78, -0.2, 0.09, 0.03, brass, { seg: 12 }); K.cyl(0.85, 0.78, -0.2, 0.014, 0.34, brass, { seg: 5, cap: false }); K.at(0.85, 1.12, -0.12, 0, () => K.lathe(0, 0, 0, [[0.13, 0], [0.1, 0.08], [0.02, 0.11]], S('#1f8f6a', 0, 0.3, 1.0, 4), { seg: 12 })); K.box(-0.8, 0.78, 0, 0.24, 0.1, 0.2, S('#17151d', 0, 0.3)); K.tube([[-0.93, 0.92, 0.02], [-0.8, 0.96, 0.02], [-0.67, 0.92, 0.02]], 0.028, S('#17151d', 0, 0.3), { smooth: 8 }); K.cyl(0.45, 0.78, 0.2, 0.035, 0.09, S('#f4efe4', 0, 0.3), { seg: 8 }); }); block(-18.3, -16.9, 15.1, 17.7, OFF + 0.8, OFF);
    K.at(-19.2, OFF, 16.4, PI / 2, () => { K.box(0, 0.4, 0, 0.66, 0.14, 0.62, S(C.wine2, 1, 0.75), { bev: 0.05 }); K.box(0, 0.5, -0.3, 0.7, 0.95, 0.14, S(C.wine2, 1, 0.75), { bev: 0.06 }); for (const s of [-1, 1]) K.box(s * 0.36, 0.55, 0, 0.09, 0.14, 0.56, S(C.wine2, 1, 0.75), { bev: 0.03 }); K.cyl(0, 0.06, 0, 0.035, 0.36, brass, { seg: 6 }); for (let i = 0; i < 5; i++) { const a = i / 5 * TAU; K.rod([0, 0.09, 0], [Math.sin(a) * 0.32, 0.05, Math.cos(a) * 0.32], 0.022, brass, 4); } });
    // cabinet along the back wall (it also stands over the artists' door), wheel of the old salt boat, safe
    K.box(-21.55, OFF, 15, 0.8, 0.95, 4.2, S('#4a2216', 2, 0.3), { bev: 0.015 }); for (let i = 0; i < 5; i++) { K.box(-21.13, OFF + 0.1, 13.4 + i * 0.8, 0.02, 0.74, 0.7, S('#5a2c1c', 2, 0.3)); K.ball(-21.1, OFF + 0.5, 13.65 + i * 0.8, 0.02, brass, { seg: 6 }); } block(-22, -20.0, 12.7, 17.1, OFF + 1.0, OFF); for (let i = 0; i < 8; i++) K.lathe(-21.5, OFF + 0.95, 13.4 + i * 0.44, [[0.05, 0], [0.055, 0.12], [0.02, 0.18], [0.02, 0.28]], S(['#0f5a30', '#8a4a10', '#c8d8e0', '#7a1030'][i % 4], 0, 0.12, 0.2, 4), { seg: 8 });
    K.at(-21.8, 5.35, 15.2, PI / 2, () => K.at(0, 0, 0, 0, () => { K.lathe(0, 0, 0, [[0.62, 0], [0.7, 0.02], [0.7, 0.07], [0.62, 0.09]], S('#7a4a2a', 2, 0.35), { seg: 28 }); for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; K.rod([0, 0.05, 0], [Math.sin(a) * 0.92, 0.05, Math.cos(a) * 0.92], 0.025, S('#7a4a2a', 2, 0.35), 6); } K.cyl(0, 0, 0, 0.13, 0.12, brass, { seg: 14 }); }, PI / 2)); K.at(-21.4, OFF, 19.4, PI / 2, () => { K.box(0, 0, 0, 0.95, 1.15, 0.85, S('#46505e', 0, 0.4), { bev: 0.03 }); K.quad([-0.42, 0.12, 0.43], [0.42, 0.12, 0.43], [0.42, 1.04, 0.43], [-0.42, 1.04, 0.43], S('#fff', 8, 0.4), ATLAS.safe); }); block(-22, -20.9, 18.9, 19.9, OFF + 1.2, OFF);
    K.at(-16, 0, 20.33, PI, () => { K.pic('photos', 0, 5.4, 0.03, 2.6, 1.6, S('#fff', 8, 0.5)); K.pic('po_sal', 2.6, 5.35, 0.03, 0.9, 1.32, S('#fff', 8, 0.6)); K.pic('po_trompeta', -2.6, 5.35, 0.03, 0.9, 1.32, S('#fff', 8, 0.6)); }); sofa(K, -14.6, OFF, 19.75, PI, 2.4, C.velvet); block(-15.9, -13.3, 19.3, 20.3, OFF + 0.75, OFF);
    K.at(-10.9, OFF, 13.3, 0, () => { K.cyl(0, 0, 0, 0.24, 0.42, S('#c8553d', 0, 0.6), { seg: 12, r2: 0.3 }); for (let i = 0; i < 12; i++) { const a = i * 2.4, L = 0.7 + (i % 4) * 0.14; K.at(0, 0.4, 0, a, () => { const P = []; for (let j = 0; j <= 4; j++) P.push([0, j / 4 * L, Math.pow(j / 4, 2) * 0.4]); for (let j = 0; j < 4; j++) { const w = 0.07 * Math.sin((j + 0.7) / 5 * PI), w2 = 0.07 * Math.sin((j + 1.7) / 5 * PI); K.quad([-w, P[j][1], P[j][2]], [w, P[j][1], P[j][2]], [w2, P[j + 1][1], P[j + 1][2]], [-w2, P[j + 1][1], P[j + 1][2]], S('#2a8a4a', 0, 0.6)); K.quad([w, P[j][1], P[j][2]], [-w, P[j][1], P[j][2]], [-w2, P[j + 1][1], P[j + 1][2]], [w2, P[j + 1][1], P[j + 1][2]], S('#1f6a3a', 0, 0.6)); } }); } }); block(-11.2, -10.2, 12.9, 13.6, OFF + 1.2, OFF);
    K.rod([-15.5, y1, 16.4], [-15.5, 5.95, 16.4], 0.014, brass, 4); K.ball(-15.5, 5.8, 16.4, 0.2, S('#ffd9a0', 0, 0.5, 1.7, 4), { seg: 14 }); K.lathe(-15.5, 5.8, 16.4, [[0.205, -0.02], [0.215, 0], [0.205, 0.02]], brass, { seg: 16 });
  });
  void dado; void tiles; void low; return [K, F];
}

// ================================================================================================ moving parts, lights and the room record
// fixed lamps: x, y, z, reach, colour, strength, zone, group ('neon' off in a power cut, 'house' also off when only the show lights stay, 'dj')
const LAMPS = [
  [0, 2.6, 2.5, 4, '#ff5aa8', 0.7, 0, 'house'], [0, 4.4, 6.3, 6.5, '#ff5aa8', 0.45, 0, 'house'], [-6.4, 2.9, 2.6, 5, '#ffb060', 1.0, 0, 'house'], [4.6, 2.7, 3.2, 4.6, '#ffb060', 0.8, 0, 'house'],
  [18.4, 2.7, 9.6, 5.5, '#ffb070', 1.3, 0, 'house'], [18.4, 2.7, 17.4, 5.5, '#ffb070', 1.3, 0, 'house'], [19.4, 2.5, 13.5, 8, '#38d8e8', 1.1, 0, 'house'], [14.7, 3.1, 8, 5, '#ff8a50', 0.7, 0, 'house'], [14.7, 3.1, 19.5, 5, '#ff8a50', 0.7, 0, 'house'],
  [10.0, 3.4, 25.4, 4.6, '#ffb050', 1.7, 0, 'dj'], [19.6, 6.4, 8, 7.5, '#ff6aa0', 0.9, 0, 'house'], [19.6, 6.4, 18, 7.5, '#ff8a60', 0.9, 0, 'house'], [-8.6, 4.4, 10.5, 6, '#ffb070', 0.7, 0, 'house'], [-9, 4.2, 26.4, 4.4, '#ffa060', 0.8, 0, 'house'],
  [17.3, 2.8, 26, 6.5, '#5ad0e0', 0.9, 0, 'house'],
  [-18.4, 2.8, 15, 6.5, '#ffd9a0', 1.5, 1, 'neon'], [-12.6, 2.8, 14.6, 6, '#ffd9a0', 1.3, 1, 'neon'], [-12, 2.9, 19.6, 6.5, '#ffc890', 1.2, 1, 'neon'], [-12, 3.9, 26, 5.5, '#ff9a70', 1.0, 1, 'neon'], [-11.6, 2.9, 9.2, 5.5, '#ffd9a0', 1.2, 1, 'neon'], [-13, 6.2, 10.6, 5, '#ffd9a0', 1.1, 1, 'neon'],
  [-20.9, 1.8, 9.7, 7.5, '#ffd6a0', 2.0, 2, 'neon'], [-17, 2.7, 10.2, 7, '#ffb890', 1.5, 2, 'neon'], [-20.6, 1.9, 21.6, 8, '#ffe2b8', 1.9, 3, 'neon'], [-17.6, 2.9, 25.8, 8, '#fff0dc', 1.7, 3, 'neon'], [-19, 2.4, 3.2, 7.5, '#ffd9a0', 1.7, 4, 'neon'], [-13, 2.4, 3.6, 7, '#ffd9a0', 1.5, 4, 'neon'],
  [-15.5, 5.6, 16.4, 8.5, '#ffd3a0', 1.9, 5, 'neon'], [-20.6, 5.1, 15.2, 5, '#ffb070', 1.0, 5, 'neon'],
];
const LAMP_COL = LAMPS.map((l) => col(l[4]));
// what lights the people (pool of interiors.js: the nearest 4, 2 in low). dyn: colour and strength follow the show
const POOL = [
  { x: 0, y: 5.4, z: 19.6, color: '#ffffff', intensity: 34, dist: 15, dyn: 'stage' }, { x: 0, y: 5.6, z: 28, color: '#ffffff', intensity: 8, dist: 13, dyn: 'rim' }, { x: -4, y: 4.2, z: 12, color: '#ff3d8b', intensity: 22, dist: 13, dyn: 'a' }, { x: 4, y: 4.2, z: 13.5, color: '#2de2e6', intensity: 22, dist: 13, dyn: 'b' }, { x: 0, y: 4.2, z: 6.6, color: '#ff8ab8', intensity: 14, dist: 10, dyn: 'c' },
  { x: 17.4, y: 3.2, z: 10, color: '#ffb070', intensity: 13, dist: 9 }, { x: 17.4, y: 3.2, z: 17, color: '#ffb070', intensity: 13, dist: 9 }, { x: 9.75, y: 3.2, z: 25.1, color: '#ffb860', intensity: 15, dist: 8 }, { x: 17, y: 6.6, z: 8, color: '#ff8aa8', intensity: 16, dist: 11 }, { x: 17, y: 6.6, z: 18, color: '#ff9a80', intensity: 16, dist: 11 }, { x: -5.5, y: 3.4, z: 5.2, color: '#ffc080', intensity: 11, dist: 8 }, { x: -8.4, y: 3.8, z: 14, color: '#ffc080', intensity: 10, dist: 8 },
  { x: -18, y: 2.8, z: 15, color: '#ffdcae', intensity: 9, dist: 9, back: 1 }, { x: -12.4, y: 2.8, z: 14.8, color: '#ffdcae', intensity: 9, dist: 9, back: 1 }, { x: -12, y: 3.3, z: 21, color: '#ffc890', intensity: 9, dist: 10, back: 1 }, { x: -20, y: 2, z: 9.7, color: '#ffe0b4', intensity: 11, dist: 8, back: 1 }, { x: -16.4, y: 2.7, z: 10.4, color: '#ffc8a0', intensity: 9, dist: 8, back: 1 }, { x: -20, y: 2.2, z: 21.6, color: '#ffe6c4', intensity: 11, dist: 9, back: 1 }, { x: -17.4, y: 2.9, z: 25.8, color: '#fff0dc', intensity: 10, dist: 9, back: 1 }, { x: -18, y: 2.5, z: 3.3, color: '#ffdcae', intensity: 9, dist: 9, back: 1 }, { x: -13, y: 2.5, z: 3.6, color: '#ffdcae', intensity: 8, dist: 9, back: 1 }, { x: -15.4, y: 5.6, z: 16.6, color: '#ffd9ae', intensity: 14, dist: 10, up: 1 },
];
// moving heads: hung from the trusses (front row, back row) and two follow spots over the entrance. In low quality the first six
const HEADS = [[-4.6, 7.5, 8.7], [4.6, 7.5, 8.7], [-4.2, 7.5, 22.5], [4.2, 7.5, 22.5], [-7, 7.3, 4.6], [7, 7.3, 4.6], [-1.6, 7.5, 8.7], [1.6, 7.5, 8.7], [-6.8, 7.5, 22.5], [-1.5, 7.5, 22.5], [1.5, 7.5, 22.5], [6.8, 7.5, 22.5]];
const FOLLOW = [4, 5];

function jellyGeometry(low) {
  const P = [], N = [], J = [], I = [], v = (x, y, z, nx, ny, nz, k, t, i) => { P.push(x, y, z); const l = Math.hypot(nx, ny, nz) || 1; N.push(nx / l, ny / l, nz / l); J.push(k, t, i); return P.length / 3 - 1; }, R = JELLY.r, HB = 1.75, seg = low ? 28 : 48, rows = low ? 7 : 11, prof = (t) => { const a = t * PI / 2; return [R * Math.pow(Math.cos(a), 0.72) * (1 + 0.04 * Math.sin(t * PI)), HB * Math.sin(a)]; };
  let b = 0; for (let i = 0; i <= rows; i++) { const t = i / rows * 0.985, [r, y] = prof(t), [r2, y2] = prof(Math.min(1, t + 0.02)); for (let j = 0; j <= seg; j++) { const a = j / seg * TAU, sc = 1 + 0.035 * Math.cos(a * 16) * (1 - t) * (1 - t); v(Math.sin(a) * r * sc, y, Math.cos(a) * r * sc, Math.sin(a) * (y2 - y), r - r2, Math.cos(a) * (y2 - y), 0, t, 0); } }
  for (let i = 0; i < rows; i++) for (let j = 0; j < seg; j++) { const a = i * (seg + 1) + j, c = a + seg + 1; I.push(a, a + 1, c, a + 1, c + 1, c); }
  const tube = (pts, r, k, idx, sg = 5, ruff = 0) => { b = P.length / 3; const n = pts.length; for (let i = 0; i < n; i++) { const p = pts[i], q = pts[Math.min(n - 1, i + 1)], o = pts[Math.max(0, i - 1)], d = V3(q[0] - o[0], q[1] - o[1], q[2] - o[2]).normalize(), a = V3().crossVectors(d, Math.abs(d.y) > 0.9 ? V3(1, 0, 0) : V3(0, 1, 0)).normalize(), c = V3().crossVectors(a, d); const t = i / (n - 1), rr = r * (k === 2 ? 1.25 - 0.85 * t : 1); for (let j = 0; j <= sg; j++) { const w = j / sg * TAU, x = Math.cos(w), y = Math.sin(w), m = [a.x * x + c.x * y, a.y * x + c.y * y, a.z * x + c.z * y]; v(p[0] + m[0] * rr, p[1] + m[1] * rr, p[2] + m[2] * rr, ...m, k, t, idx); } } for (let i = 0; i < n - 1; i++) for (let j = 0; j < sg; j++) { const a = b + i * (sg + 1) + j, c = a + sg + 1; I.push(a, c, a + 1, a + 1, c, c + 1); } void ruff; };
  for (let k = 0; k < 16; k++) { const a = k / 16 * TAU, pts = []; for (let i = 0; i <= 10; i++) { const [r, y] = prof(i / 10 * 0.97); pts.push([Math.sin(a) * r * 1.01, y, Math.cos(a) * r * 1.01]); } tube(pts, 0.016, 1, k, 4); }
  { const pts = []; for (let i = 0; i <= 96; i++) { const a = i / 96 * TAU, r = R * (1 + 0.035 * Math.cos(a * 16)); pts.push([Math.sin(a) * r, -0.05 - 0.09 * Math.cos(a * 16), Math.cos(a) * r]); } tube(pts, 0.032, 5, 0, 5); }
  for (let k = 0; k < 8; k++) { const a = (k + 0.5) / 8 * TAU, pts = [], n = low ? 14 : 24; for (let i = 0; i <= n; i++) { const t = i / n, r = R * (0.86 - 0.35 * t); pts.push([Math.sin(a + t * 0.5) * r, -0.05 - t * 2.75, Math.cos(a + t * 0.5) * r]); } tube(pts, 0.042, 2, k, 6); }
  for (let k = 0; k < 5; k++) { b = P.length / 3; const a0 = k / 5 * TAU, n = low ? 18 : 34; for (let i = 0; i <= n; i++) { const t = i / n, w = 0.27 * (1 - 0.75 * t), tw = a0 + t * 5 + Math.sin(t * 22) * 0.35; for (const s of [-1, 1]) v(Math.sin(a0) * 0.55 * (1 - 0.4 * t) + Math.sin(tw) * w * s, 0.35 - t * 2.3, Math.cos(a0) * 0.55 * (1 - 0.4 * t) + Math.cos(tw) * w * s, Math.cos(tw), 0.2, -Math.sin(tw), 3, t, k); if (i) { const q = b + i * 2; I.push(q - 2, q, q - 1, q - 1, q, q + 1); } } }
  { b = P.length / 3; const n = 10; for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) { const a = -PI / 2 + PI * i / n, c = TAU * j / n, x = Math.cos(a) * Math.sin(c), y = Math.sin(a), z = Math.cos(a) * Math.cos(c); v(x * 0.34, 0.72 + y * 0.42, z * 0.34, x, y, z, 4, 0, 0); if (i && j) { const q = b + i * (n + 1) + j; I.push(q - n - 2, q - 1, q - n - 1, q - n - 1, q - 1, q); } } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('aJ', new THREE.Float32BufferAttribute(J, 3)); g.setIndex(I); return g;
}
function beamGeometry(n, low) { const A = [], I = [], seg = low ? 14 : 24, rows = [0, 0.04, 0.12, 0.3, 0.6, 1]; for (let k = 0; k < n; k++) { const b = A.length / 3; for (const t of rows) for (let j = 0; j <= seg; j++) A.push(k, j / seg * TAU, t); for (let i = 0; i < rows.length - 1; i++) for (let j = 0; j < seg; j++) { const a = b + i * (seg + 1) + j, c = a + seg + 1; I.push(a, a + 1, c, a + 1, c + 1, c); } } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(A.length), 3)); g.setAttribute('aB', new THREE.Float32BufferAttribute(A, 3)); g.setIndex(I); return g; }
function spriteGeometry(list) { // [[x, y, z, size, phase, speed, flag, colour]]
  const g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1); g.setIndex(q.index); g.setAttribute('position', q.attributes.position); const T4 = [], S4 = [], K3 = []; for (const s of list) { const c = col(s[7]); T4.push(s[0], s[1], s[2], s[3]); S4.push(s[4], s[5], s[6], 0); K3.push(c.r, c.g, c.b); }
  g.setAttribute('aT', new THREE.InstancedBufferAttribute(new Float32Array(T4), 4)); g.setAttribute('aS', new THREE.InstancedBufferAttribute(new Float32Array(S4), 4)); g.setAttribute('aK', new THREE.InstancedBufferAttribute(new Float32Array(K3), 3)); g.instanceCount = list.length; return g;
}
function laserGeometry() { const A = [], I = []; for (let k = 0; k < 24; k++) { const b = A.length / 3; for (const t of [0, 1]) for (const s of [-1, 1]) A.push(k, t, s); I.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(A.length), 3)); g.setAttribute('aL', new THREE.Float32BufferAttribute(A, 3)); g.setIndex(I); return g; }

// the whole set is built once and kept: entering costs only the people
class Stage {
  constructor(low) {
    this.low = low; makeAtlas(); makeMaterials(low); COL.length = 0;
    const g = this.group = new THREE.Group(); g.name = 'club';
    const mesh = (geo, mat, ro = 0, parent = g) => { const m = new THREE.Mesh(geo, mat); m.renderOrder = ro; m.frustumCulled = false; parent.add(m); return m; };
    const [K, F] = buildHall(low), [B, BF] = buildBack(low); for (const p of HEADS.slice(0, low ? 6 : 12)) K.at(p[0], p[1] - 0.05, p[2], 0, () => { K.box(0, 0, 0, 0.3, 0.12, 0.26, S('#14121c', 0, 0.4), { skip: '' }); for (const s of [-1, 1]) K.box(s * 0.17, -0.3, 0, 0.04, 0.36, 0.14, S('#14121c', 0, 0.4), { skip: '' }); K.cyl(0, -0.4, 0, 0.12, 0.3, S('#1c1a26', 0, 0.35), { seg: 10 }); });
    this.colliders = COL.slice(); this.tris = [K, F, B, BF].map((q) => q.i.length / 3);
    const hall = K.geometry(), hs = F.geometry(); this.hall = mesh(hall, MAT.solid); this.hallSoft = mesh(hs, MAT.soft, 3); this.back = mesh(B.geometry(), MAT.solid); this.backSoft = mesh(BF.geometry(), MAT.soft, 3);
    // glass floor
    const fg = new THREE.PlaneGeometry(13, 15, 6, 6); fg.rotateX(-PI / 2); fg.translate(0, 0, 16); this.floor = mesh(fg, MAT.floor, 2);
    const jg = jellyGeometry(low); this.jelly = mesh(jg, MAT.jelly, 4); this.jelly.position.set(JELLY.x, JELLY.y, JELLY.z);
    const bg = beamGeometry(low ? 6 : 12, low); this.beams = mesh(bg, MAT.beam, 5); this.lasers = mesh(laserGeometry(), MAT.laser, 6);
    const R = makeRng(12), fishC = ['#ff8a3d', '#ff5d8f', '#ffd23f', '#5d7cff', '#2de2e6', '#f4efe4', '#c86aff']; const fish = []; for (let i = 0; i < (low ? 16 : 34); i++) fish.push([20.85 + R() * 0.8, 1.75 + R() * 1.45, R() * 24, 0.16 + R() * R() * 0.34, R() * 9, (0.12 + R() * 0.42) * (R() < 0.5 ? -1 : 1), R() < 0.4 ? 1 : 0, R.pick(fishC)]); this.fish = mesh(spriteGeometry(fish), MAT.fish, 0);
    const lan = []; for (let i = 0; i < 26; i++) { const a = i / 26, row = i % 2; lan.push([(a - 0.5) * 15.5, 5.6 - row * 0.9 + Math.sin(a * 9) * 0.5, 26.9 - row * 1.9 - (i % 3) * 0.5, 0.62, R(), 0, 0, ['#ffb13d', '#ff3d8b', '#2de2e6'][i % 3]]); } for (let i = 0; i < 12; i++) lan.push([(i - 5.5) * 1.15, 5.4 + (i % 2) * 0.8, 10.4 + (i % 4) * 2.4, 0.5, R(), 0, 0, ['#ffb13d', '#ff3d8b', '#2de2e6'][(i + 1) % 3]]); this.lanterns = mesh(spriteGeometry(lan), MAT.lantern, 6);
    const bub = []; for (let i = 0; i < (low ? 40 : 90); i++) bub.push([(R() - 0.5) * 14, 0, 9 + R() * 18, 0.06 + R() * 0.17, R(), 0.05 + R() * 0.07, 0, '#ffffff']); this.bubbles = mesh(spriteGeometry(bub), MAT.bubble, 7);
    this.flares = mesh(spriteGeometry(HEADS.slice(0, low ? 6 : 12).map((p) => [p[0], p[1] - 0.42, p[2], 1.3, 0, 0, 1, '#ffffff'])), MAT.flare, 7);
    // ribbons: up to 12 hands x 18 points
    this.rib = { n: 12, len: low ? 14 : 24, at: 0, used: 0 }; { const n = this.rib.n, L = this.rib.len, A = [], I = []; for (let k = 0; k < n; k++) for (let i = 0; i < L; i++) { for (const s of [-1, 1]) A.push(i / (L - 1), s, k); if (i) { const q = (k * L + i) * 2; I.push(q - 2, q - 1, q, q - 1, q + 1, q); } } const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * L * 6), 3).setUsage(THREE.DynamicDrawUsage)); rg.setAttribute('aR', new THREE.Float32BufferAttribute(A, 3)); rg.setIndex(I); this.ribbons = mesh(rg, MAT.ribbon, 6); this.ribbons.visible = false; this.rib.P = new Float32Array(n * L * 3); }
    // the show power of the missions: a fuse in its holder and a cable on the floor
    const X = new Mesher(4); X.cyl(-19.6, 2.06, 0.38, 0.07, 0.2, S('#e8dcc0', 0, 0.3), { seg: 10 }); X.cyl(-19.6, 2.02, 0.38, 0.08, 0.05, brass, { seg: 10 }); X.cyl(-19.6, 2.24, 0.38, 0.08, 0.05, brass, { seg: 10 }); this.fuse = mesh(X.geometry(), MAT.solid);
    const Y = new Mesher(1); Y.tube([[-19.6, 1.9, 0.4], [-19.5, 0.9, 0.5], ...CABLE.map(([x, z]) => [x, 0.035, z])], 0.03, S('#ff8a1e', 0, 0.5, 1.4, 5), { smooth: 110, seg: 5, u1: 12 }); this.cable = mesh(Y.geometry(), MAT.solid); this.cable.visible = false;
    // the reflection: the same buffers with y turned over, seen through the glass. Low quality mirrors nothing (FLOOR_FS fakes it)
    this.mirror = []; if (!low) { const flip = (o, ro) => { const m = mesh(o.geometry, o.material, ro); m.scale.y = -1; m.position.copy(o.position); m.position.y = -o.position.y; this.mirror.push(m); return m; }; flip(this.hall, 0); flip(this.jelly, 1); flip(this.beams, 1); this.mLan = flip(this.lanterns, 1); this.mRib = flip(this.ribbons, 1); this.mRib.visible = false; }
    this.world = new THREE.Group(); this.world.name = 'club-mirror'; this.world.matrixAutoUpdate = false; this.world.matrixWorldAutoUpdate = false; this.copies = []; // people, in world space
    g.traverse((o) => { if (o.isMesh) o.matrixAutoUpdate = false, o.updateMatrix(); });
  }
  // the crowd renderer of npcs.js and Gael, drawn once more below the floor
  mirrorPeople(G) {
    if (this.low || this._mp) return; this._mp = true; const M = new THREE.Matrix4().makeScale(1, -1, 1); M.elements[13] = 2 * SPACE_Y; this.MIR = M;
    const add = (geo, mat, src, hero) => { const sk = !!src.isSkinnedMesh, m = sk ? new THREE.SkinnedMesh(geo, mat) : new THREE.Mesh(geo, mat); if (sk) { m.bindMode = 'detached'; m.bind(src.skeleton, src.bindMatrix); m.bindMatrixInverse.identity(); m.morphTargetInfluences = src.morphTargetInfluences; } m.frustumCulled = false; m.matrixAutoUpdate = false; m.matrixWorldAutoUpdate = false; m.matrix.copy(M); m.matrixWorld.copy(M); m.visible = false; /* (the scene forces its children's world matrices: the local one has to be right too) */ this.world.add(m); this.copies.push([m, src, hero]); if (hero && !sk) m.onBeforeRender = () => { m.matrixWorld.multiplyMatrices(M, src.matrixWorld); }; };
    for (const [k, p] of Object.entries(G.npcs?.people?.parts || {})) if (!/glasses|badge|beard|propL|bag|gun|towel|bandana|phones|toque|hardhat|copcap|cap$/.test(k)) add(p.g, p.m.material, p.m, false); this.hero = []; G.player?.model?.traverse((o) => { if (!o.isMesh) return; if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere(); if (o.geometry.boundingSphere.radius * Math.max(o.scale.x, o.scale.y, o.scale.z) > 0.085) add(o.geometry, o.material, o, true); });
  }
  dispose() {}
}

// ================================================================================================ the three shows
// Blocks of 8 beats: [move, how]. how: 0 together, 1 canon (each one half a beat after the last), 2 mirrored by turns, 3 waves of two beats
const SHOWS = {
  marea: { id: 'marea', name: 'Marea alta', track: 'club_marea', beats: 144, cast: 'dancer', led: 1, floor: 3, light: 'tide', ribbons: true, pal: ['#ff4f98', '#22d6ea', '#cfe9ff'],
    intro: [['Megafonía', 'Señoras, señores y gente del puerto: sube la marea. Aparten los bolsos.'], ['Megafonía', 'Cinco bailarines, diez cintas y ninguna toalla. ¡Marea alta!']],
    steps: [['ola', 1], ['tide', 0], ['tide', 2], ['foam', 0], ['red', 0], ['red', 1], ['tide', 3], ['spin', 0], ['foam', 2], ['ola', 3], ['tide', 1], ['red', 2], ['foam', 0], ['tide', 0], ['spin', 1], ['ola', 1], ['tide', 2], ['sol', 0]],
    forms: ['line', 'vee', 'diag', 'runway', 'ring', 'vee2', 'rows', 'line', 'vee'] },
  carnaval: { id: 'carnaval', name: 'Carnaval de la Bahía', track: 'club_marea', beats: 160, cast: 'dancer', carnival: true, led: 2, floor: 5, light: 'tide', lasers: true, bubbles: true, pal: ['#ff3d8b', '#2de2e6', '#ffd23f'],
    intro: [['Megafonía', 'Abróchense el sombrero. Lo que viene tiene plumas, chispas y un seguro carísimo.'], ['Megafonía', 'Cinco artistas, una luna colgada de dos cables y mucha fe en los cables: ¡Carnaval de la Bahía!']],
    steps: [['sol', 0], ['ola', 1], ['salsa', 0], ['spin', 0], ['salsa', 2], ['up', 0], ['tide', 1], ['disco', 0], ['ola', 3], ['salsa', 1], ['spin', 1], ['up', 2], ['tide', 0], ['disco', 2], ['salsa', 0], ['clap', 0], ['ola', 1], ['spin', 0], ['up', 0], ['sol', 0]],
    forms: ['vee', 'line', 'sides', 'sides', 'backW', 'sides', 'backW', 'vee', 'runway', 'vee'], talk: [[40, 'Megafonía', 'No miren los cables. Miren a Nerea.'], [100, 'Megafonía', '¡Un aplauso para los cables!']] },
  farolillos: { id: 'farolillos', name: 'Los Farolillos', track: 'club_faro', beats: 160, cast: 'performer', led: 2, floor: 2, light: 'lantern', lanterns: true, lasers: true, pal: ['#ff3d8b', '#27e0ea', '#ffae34'],
    intro: [['Megafonía', 'Se ruega no tocar a los artistas. No es por educación: es por el voltaje.'], ['Megafonía', 'Recién cargados, recién planchados… ¡Los Farolillos!']],
    steps: [['lantern', 0], ['lantern', 1], ['circuit', 0], ['circuit', 2], ['lantern', 2], ['up', 0], ['circuit', 1], ['lantern', 0], ['step', 0], ['circuit', 2], ['lantern', 3], ['twist', 0], ['circuit', 0], ['lantern', 1], ['up', 2], ['circuit', 3], ['lantern', 0], ['circuit', 1], ['clap', 0], ['sol', 0]],
    forms: ['line', 'rows', 'runway', 'vee2', 'diag', 'ring', 'line', 'rows', 'runway', 'vee'] },
  perla: { id: 'perla', name: 'Olvido canta', track: 'club_perla', beats: 128, cast: 'dancer', led: 3, floor: 1, light: 'perla', bubbles: true, pal: ['#ff5470', '#ffb347', '#ffd98a'],
    intro: [['Megafonía', 'Silencio en la barra, por favor. El hielo también.'], ['Megafonía', 'La dueña de la casa y de casi todas las deudas del barrio: ¡Doña Olvido Santacruz!']],
    steps: [['step', 0], ['salsa', 0], ['salsa', 2], ['step', 1], ['disco', 0], ['tide', 0], ['salsa', 0], ['spin', 0], ['step', 2], ['disco', 2], ['tide', 3], ['salsa', 1], ['clap', 0], ['spin', 1], ['disco', 0], ['sol', 0]],
    forms: ['back', 'backW', 'back', 'sides', 'backW', 'back', 'sides', 'back'], talk: [[26, 'Doña Olvido', 'Esta va por los que se fueron en barco… y por los que han vuelto a preguntar.'], [74, 'Doña Olvido', '¡Esa barra! ¡Que no os oigo tragar!'], [118, 'Doña Olvido', 'Gracias. Las propinas, en el casco. Los piropos, por escrito.']] },
};
// Wardrobe of each number, everybody dressed from neck to toe: sea gowns and boatmen's suits, carnival frock coats and ruffled skirts, a dance
// band of the good years for Doña Olvido. wear(i, female) -> fields of the look (npcs.js) over the archetype; Los Farolillos bring their own suits of light
const WEAR = {
  marea: (i, f) => f ? { shirt: ['#0f8fa3', '', '#e9eef2', '', '#0f8fa3'][i], pants: ['#0b6f8c', '', '#13a3b5', '', '#0b6f8c'][i], acc: '#ff5a96', skirt: true, skirtLen: 0.74, flare: 0.13, neck: 1, hairStyle: ['P', '', 'B', '', 'L'][i], earrings: true } : { shirt: '#f1f0ea', print: 'stripes', acc: '#0f7f95', sequin: 0.25, pants: '#12384f', pantW: 0.03, neck: 0, hem: -0.02, hat: 'beret', hatCol: '#ff5a96', shoe: '#12384f' },
  carnaval: (i, f) => { const c = [['#ff3d8b', '#ffc93d'], ['#1597ab', '#ffc93d'], ['#ff8a2a', '#c8207a'], ['#6a48e0', '#2de2e6'], ['#f4efe4', '#e0357f']][i]; return f ? { shirt: c[0], pants: c[1], acc: c[1], print: 'tux', neck: 3, skirt: true, skirtLen: 0.62, flare: 0.17, hairStyle: ['B', '', 'P', '', 'W'][i], earrings: true, scarf: i === 4, scarfCol: '#ffc93d' } : { shirt: c[0], acc: c[1], print: 'tux', neck: 3, coat: true, skirt: true, skirtLen: 0.5, flare: 0.07, legEnd: -0.9, pants: '#1b1630', hem: -0.12, belt: c[1], shoe: c[1], hat: 'cap', hatCol: c[1] }; },
  perla: (i, f) => f ? { shirt: '#b3372c', pants: '#b3372c', acc: '#ffd98a', sequin: 0.8, skirt: true, skirtLen: 0.7, flare: 0.08, hairStyle: ['W', '', 'B', '', 'M'][i], earrings: true, neck: 1 } : { shirt: '#f3ead6', print: 'tux', acc: '#b3372c', sequin: 0.12, neck: 3, hem: -0.13, pants: '#1c1720', pantW: 0.022, belt: '#1c1720', hairStyle: 'Q', shoe: '#17130f' },
};
const ORDER = ['carnaval', 'marea', 'farolillos', 'perla'];
const FORMS = {
  line: (i, n) => [(i - (n - 1) / 2) * 2.3, 25], vee: (i, n) => { const k = i - (n - 1) / 2; return [k * 2, 24.2 + Math.abs(k) * 0.95]; }, vee2: (i, n) => { const k = i - (n - 1) / 2; return [k * 1.9, 26.6 - Math.abs(k) * 0.95]; }, diag: (i, n) => [(i - (n - 1) / 2) * 1.9, 24.3 + i * 0.62],
  runway: (i) => [[0, 17], [0.75, 19.3], [-0.75, 19.3], [0.75, 21.8], [-0.75, 21.8], [0, 23.8]][i], ring: (i, n) => { const a = i / n * TAU; return [Math.sin(a) * 1.55, 17.6 - Math.cos(a) * 1.55, a + PI]; }, rows: (i) => [[-1.7, 24.4], [1.7, 24.4], [-3.4, 26.4], [0, 26.4], [3.4, 26.4], [0, 24.4]][i],
  back: (i, n) => [(i - (n - 1) / 2) * 1.9 + (i >= n / 2 ? 0.7 : -0.7), 25.8], backW: (i, n) => [(i - (n - 1) / 2) * 2.7, 25 + (i % 2) * 1.1], sides: (i) => [[-4.8, 24.4], [4.8, 24.4], [-3, 26], [3, 26], [0, 26.8], [0, 27]][i],
};
// moves of the house, on top of the vocabulary of npcs.js (npcs.kit.MOVES)
const MOVES = {
  ola: { len: 8, dip: 0.02, ease: 1.8, fw: 0.6, L: [[0, 0.17, 0.02, 0.3, 0]], R: [[0, -0.17, 0.02, 0.3, 0]], root: [[0, 0, -0.1, 0], [3, 0, 0, 0], [5, 0, 0.01, 0]], spi: [[0, 0.3, 0, 0], [3, -0.12, 0, 0], [6, 0, 0, 0]], che: [[0, 0.1, 0, 0], [3, -0.1, 0, 0]], look: [[0, 0.35, 0, 0], [3, -0.3, 0, 0], [6, 0, 0, 0]], hL: [[0, 0.16, -0.5, 0.3, 0.6], [2, 0.5, -0.02, 0.2, 0.9], [4, 0.16, 0.55, 0.06, 0.1], [6, 0.52, 0.1, 0.06, 0.9]], hR: [[0, -0.16, -0.5, 0.3, 0.6], [2, -0.5, -0.02, 0.2, 0.9], [4, -0.16, 0.55, 0.06, 0.1], [6, -0.52, 0.1, 0.06, 0.9]] },
  red: { len: 4, dip: 0.02, ease: 1.1, fw: 0.7, L: [[0, 0.14, 0.27, 0.2, 0]], R: [[0, -0.16, -0.25, 0.5, 0.1]], root: [[0, 0, -0.07, 0.13], [2, 0, -0.1, -0.12]], pel: [[0, 0.1, 0.15, 0], [2, -0.05, -0.2, 0]], spi: [[0, 0.3, 0.1, 0], [2, -0.12, -0.15, 0]], che: [[0, 0.08, 0.1, 0], [2, -0.05, -0.18, 0]], hL: [[0, 0.1, -0.06, 0.46, 0.6], [2, 0.16, -0.34, 0.1, 0.6]], hR: [[0, -0.04, -0.14, 0.4, 0.6], [2, -0.12, -0.38, 0.08, 0.6]] },
  sol: { len: 8, dip: 0, ease: 2.6, fw: 0.8, L: [[0, 0.1, 0.02, 0.25, 0], [4, 0.24, 0.02, 0.4, 0]], R: [[0, -0.1, 0.02, 0.25, 0], [4, -0.24, 0.02, 0.4, 0]], root: [[0, 0, -0.16, 0], [4, 0, 0, 0]], spi: [[0, 0.35, 0, 0], [4, -0.1, 0, 0]], look: [[0, 0.4, 0, 0], [4, -0.25, 0, 0]], hL: [[0, 0.06, -0.2, 0.3, 0.2], [4, 0.44, 0.44, 0.1, -0.6]], hR: [[0, -0.06, -0.2, 0.3, 0.2], [4, -0.44, 0.44, 0.1, -0.6]] },
};
// light programmes: where head i looks at beat b, its strength and which of the three colours it wears. out = { x, y, z, k, c }
const LIGHTS = {
  club(i, b, t, o) { const p = Math.floor(b / 32) % 3, s = i % 2 ? -1 : 1; if (p === 0) { const a = b * 0.196 + i * 0.9; o.x = Math.sin(a) * 5.2; o.y = 0; o.z = 14 + Math.cos(a * 0.8) * 5; } else if (p === 1) { const a = Math.sin(b * 0.3927 + (i >> 1) * 0.4) * 5.6; o.x = s * a; o.y = 0; o.z = 11 + (i % 4) * 2.4; } else { o.x = HEADS[i][0] * -0.9 + Math.sin(b * 0.3927 + i) * 1.6; o.y = 0; o.z = 12 + 4 * Math.cos(b * 0.196 + i); } o.k = 0.75 + 0.5 * (Math.floor(b) % 4 === i % 4 ? 1 - (b % 1) : 0); o.c = (i + Math.floor(b / 8)) % 2; },
  tide(i, b, t, o) { const a = Math.sin(b * 0.196 + i * 0.32); o.x = a * 6 + HEADS[i][0] * 0.25; o.y = STAGE; o.z = i % 4 < 2 && i < 8 && i !== 4 && i !== 5 ? 25 : 15 + 4 * Math.cos(b * 0.147 + i); o.k = 0.9 + 0.35 * a; o.c = b % 32 < 16 ? 1 : i % 3 ? 1 : 0; },
  lantern(i, b, t, o) { const h = Math.floor(b / 2), q = (h * 7 + i * 5) % 11, k = 1 - (b % 1); o.x = (q - 5) * 1.35; o.y = STAGE; o.z = i % 2 ? 25.5 : 13 + (q % 4) * 2.6; o.k = Math.floor(b) % 2 === i % 2 ? 0.55 + 1.1 * k * k : 0.35; o.c = (i + h) % 3; },
  perla(i, b, t, o) { const s = i % 2 ? -1 : 1; o.x = s * (3 + 2.4 * Math.sin(b * 0.196 + i * 0.6)); o.y = i < 2 ? 0 : STAGE; o.z = i < 2 ? 12 : 24.5 + Math.sin(b * 0.196 + i); o.k = 0.55; o.c = i % 3 === 0 ? 0 : 1; },
  stage(i, b, t, o) { o.x = HEADS[i][0] * 0.55; o.y = STAGE; o.z = i % 2 ? 24.8 : 20; o.k = 1; o.c = 2; },
  only(i, b, t, o) { const a = t * 0.35 + i * 1.7; o.x = Math.sin(a) * 5.5; o.y = 0; o.z = 15.5 + Math.cos(a * 0.7) * 6; o.k = i % 2 ? 1.25 : 0.7; o.c = i % 2; },
  dance(i, b, t, o) { const a = b * 0.3927 + i * TAU / 12; o.x = Math.sin(a) * 2.4; o.y = 0; o.z = 13.5 + Math.cos(a) * 3; o.k = i < 2 || i > 5 && i < 8 ? 0.22 : 0.55; o.c = i % 2; },
  off(i, b, t, o) { o.x = HEADS[i][0]; o.y = 0; o.z = HEADS[i][2]; o.k = 0; o.c = 0; },
};
const PALS = { club: [['#ff3d8b', '#22d6ea', '#ffb13d'], ['#a44dff', '#ff5a7a', '#2de2e6'], ['#2f7dff', '#ff8a34', '#ff3d8b'], ['#ff3d8b', '#8a5cff', '#ffd23f']], red: ['#ff2a18', '#ff5a1e', '#ffb13d'], only: ['#bfe6ff', '#ff3d8b', '#ffffff'], stage: ['#ff3d8b', '#ffe2b8', '#fff1dc'], work: ['#ff3d8b', '#2de2e6', '#ffb13d'] };
const FLOORS = { off: 0, ripple: 1, checks: 2, waves: 3, bars: 4, spiral: 5, sun: 6 }, SCREENS = { medusa: 0, marea: 1, farolillos: 2, perla: 3, dj: 4, carta: 5, sol: 6 };
// average light of each picture, as weights of the three colours + a constant
const LEDAVG = [[0.16, 0.14, 0.03, 0], [0.12, 0.34, 0.05, 0.03], [0.2, 0.14, 0.26, 0], [0, 0, 0, 0], [0.24, 0.24, 0.03, 0], [0, 0, 0, 0.12], [0, 0, 0, 0]];

const LINES = {
  bar: ['¿Qué te pongo? Si dices "lo de siempre", me invento qué es lo de siempre.', 'La pecera lleva aquí más años que yo. Y tiene mejor contrato.', 'Los peces no beben. Los demás, todos.'], bar2: ['El hielo viene de un barco. No preguntes qué más venía.', 'Si ves nadar un limón, no es tuyo.'],
  dj: ['¿Que ponga "algo movido"? Vivo en una campana de buzo. Todo se mueve.', 'Aquí dentro huele a 1931. Y a mí.', 'Acepto peticiones. También acepto silencios, pero no los pongo.'], guard: ['Camina despacio, baila rápido y no te apoyes en la medusa.', 'La lista la llevo en la cabeza. Tú estabas en la parte borrada.', 'Prohibido correr. Salvo hacia la barra.'],
  waiter: ['Voy cargado. De copas y de razones.', 'Mesa cuatro, dos calambres y una disculpa. Paso.'], floor: ['¡No oigo nada! ¡Da igual! ¡Sí!', 'Vengo todos los jueves. ¿Hoy es jueves?', 'Ese foco me sigue. Tenemos algo.', '¡El suelo me ha guiñado un azulejo!', 'Llevo aquí desde la inauguración. Del turno de ayer.'],
  cast: ['Si pisas una cinta, bailas tú.', 'Ensayamos ocho horas para que parezca que no ensayamos.', 'El traje pesa siete kilos. Las pilas, seis.', 'Salimos en un momento. Llevo diez años diciendo eso.', '¿Has visto un zapato izquierdo? Del cuarenta y dos. Con luces.'],
  perla: ['Este local era un almacén de sal. Yo solo cambié lo que conserva.', 'Desde esta ventana veo quién paga, quién baila y quién miente. Suelen ser tres personas distintas.', 'Me llamo Olvido y no olvido una deuda. Ríete ahora, que luego no toca.', 'Fui la voz de un verano entero. El invierno lo pagué yo.', 'No me llames señora. Llámame cuando hayas pagado.'], clean: ['De día se ve el suelo. Por eso abrimos de noche.', 'He barrido purpurina de tres décadas. Va por capas, como la geología.'], desk: ['El abrigo que no se recoge en un año pasa a ser atrezo. El que llevas me suena.'],
};

// ================================================================================================ the module
const _o = { x: 0, y: 0, z: 0, k: 0, c: 0 }, _v = V3(), _w = V3(), _c = new THREE.Color(), _e = new THREE.Euler(), _q = new THREE.Quaternion(), _Tg = new Float32Array(48);
const HERO = { ai: {}, scale: 1, rnd: [0.2, 0.5, 0.4, 0.6, 0.1, 0.9], look: {} };
const pickOf = (a) => a[(Math.random() * a.length) | 0];

export class Club {
  constructor(G) {
    this.G = G;
    this.bpm = 122;
    this.beat = 0;                   // beats since boot (float). audio.js overwrites it with the exact music clock
    this.synced = false;             // true while audio.js drives `beat`
    this.show = null;                // current stage show, see the API at the top
    this.forceOpen = null; this.autoShow = true; this.nextShow = 40; this.lastShow = -1; this.resident = 'medusa';
    this.people = { cast: [], floor: [], bar: [] }; this.crowds = []; this.cable = CABLE;
    this._crowdOn = true; this._staffOn = true; this._perlaOn = true; this._lights = null; this._floorP = null; this._screenP = null; this._music = true; this._queueOn = true; this._doorOn = true;
    this.tipsy = 0; this.best = 0; this.dance_ = null; this.stage = null; this.t = 0; this._lv = { neon: 1, house: 1, work: 0, emer: 0, beam: 1, led: 1, floor: 1, power: 1, amb: 1 }; this._beam = [];
  }

  init() {
    const G = this.G, low = G.settings?.quality === 'low'; this.low = low; this.nb = low ? 6 : 12;
    for (let i = 0; i < 12; i++) this._beam.push({ d: V3(0, -1, 0), c: V3(), k: 0 });
    this.stage = new Stage(low);
    G.interiors?.registerKind('club', (ctx) => this._room(ctx));
    this._poses(); this.outdoor = new Front(this); this.game = new DanceGame(this);
    G.events.on('ready', () => { try { for (const d of TRACKS) G.audio?.registerTrack?.(d); } catch (e) { console.warn('[club tracks]', e); } try { this._warm(); } catch (e) { console.warn('[club warm]', e); } });
    for (const n of ['game:new', 'game:load']) G.events.on(n, () => this.reset());
    G.events.on('phase', (e) => { if (e?.phase === 'title') this.reset(); });
    for (const n of ['shot', 'explosion']) G.events.on(n, () => { if (this.inside) this.panic = 14; }); // gunfire: the number stops and the people behind the rails duck
    G.events.on('player:died', () => { this.game.stop(true); this._sober(); });
  }
  // compiles the materials of the club while the loading screen is still up, in the format the post chain draws in
  _warm() {
    const G = this.G, r = G.renderer, S0 = this.stage; S0.mirrorPeople(G); const g = new THREE.Group(); g.add(S0.group); G.scene.add(g, this.outdoor.group); const rt = G.post ? new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 }) : null, prev = r.getRenderTarget(), vis = []; S0.group.traverse((o) => { if (o.isMesh && !o.visible) { vis.push(o); o.visible = true; } });
    const root = G.interiors?.root, on = root?.visible; // the number of lights is part of every program: as in the street for the front, as indoors for the room
    try { r.setRenderTarget(rt); r.compile(this.outdoor.group, G.camera, G.scene); if (root) root.visible = true; r.compile(g, G.camera, G.scene); for (const o of [G.npcs?.people?.group, G.player?.object, root]) if (o) r.compile(o, G.camera, G.scene); } finally { if (root) root.visible = on; r.setRenderTarget(prev); rt?.dispose(); for (const o of vis) o.visible = false; G.scene.remove(g); g.remove(S0.group); }
  }

  get spec() { return CLUB; }
  get inside() { return this.G.world?.space?.id === CLUB.id; }
  // public hours of the main door. The artists' door (clubBack) has no hours: Olvido can always be reached.
  get open() { if (this.forceOpen !== null) return !!this.forceOpen; const h = this.G.time.hour, [a, b] = CLUB_HOURS; return h >= a || h < b; }
  get spots() { return SPOTS; }
  get enemySpots() { return ENEMY_SPOTS; }
  get coverSpots() { return COVER_SPOTS; }
  get exitSpots() { return EXIT_SPOTS; }
  get outside() { return this.outdoor.places; }

  // ---------------------------------------------------------------- places
  at(x, z, y = 0, h = 0, opts = {}) { return this.G.interiors.spot(CLUB.id, x, z, h, y, opts); }
  spot(name, opts = {}) { const s = SPOTS[name]; return s ? this.at(s[0], s[1], s[3], s[2], opts) : null; }
  // the same without allocating (one shared result): local x, z, height, heading -> world
  _wp(x, z, y = 0, h = 0) { const f = this._frame || (this._frame = this.G.interiors.frame(this.G.world.doorById(CLUB.id))), o = this._wo || (this._wo = {}); o.x = f.x + x * f.c + z * f.s; o.z = f.z - x * f.s + z * f.c; o.y = SPACE_Y + y; o.heading = f.a + h; return o; }
  local(p, out = {}) { const f = this._frame || (this._frame = this.G.interiors.frame(this.G.world.doorById(CLUB.id))), dx = p.x - f.x, dz = p.z - f.z; out.x = dx * f.c - dz * f.s; out.z = dx * f.s + dz * f.c; out.y = p.y - SPACE_Y; return out; }
  spawn(name, opts = {}) { const s = Array.isArray(name) ? name : SPOTS[name]; if (!s || !this.inside) return null; const p = this.at(s[0], s[1], s[3] || 0, s[2] || 0), N = this.G.npcs; const ped = N.spawnPed(p.x, p.z, { y: p.y, heading: p.heading, persistent: true, ...opts }); if (ped) { ped.heading = p.heading; if (ped.home) ped.home.heading = p.heading; ped.homeH = p.heading; } return ped; }

  // ---------------------------------------------------------------- control
  setLights(mode = null) { this._lights = mode; if (mode === 'out') this.G.audio?.play?.('door', { volume: 0.8, pitch: 0.5 }); this._applyMusic(); }
  setFloor(p = null) { this._floorP = p; }
  setScreen(p = null) { this._screenP = p; }
  music(on = true) { this._music = !!on; this._applyMusic(); }
  setCrowd(on = true, { flee = false } = {}) { if (this._crowdOn === !!on) return; this._crowdOn = !!on; if (!this.inside) return; const P = this.G.player.position; if (on) this._spawnGuests(); else { for (const c of this.crowds.splice(0)) c.dispose(); } if (!on) for (const p of this.people.floor.splice(0)) { if (flee && p.alive && !p.removed) { p.keep = false; p.room.lines = null; this.G.npcs._flee?.(p, P.x, P.z, 12, true); } else this._drop(p); } }
  setStaff(on = true) { if (this._staffOn === !!on) return; this._staffOn = !!on; if (!this.inside) return; if (!on && this.show) this.stopShow(); this._clearPeople(['dj', 'guard', 'waiter', 'desk', 'clean'], ['bar', 'cast']); if (on) this._spawnStaff(); }
  setPerla(on = true) { if (this._perlaOn === !!on) return; this._perlaOn = !!on; if (!this.inside) return; if (on) this._spawnPerla(); else { this._drop(this.people.perla); this.people.perla = null; } }
  setFuse(on = true) { this.fuseIn = !!on; if (this.stage) this.stage.fuse.visible = this.fuseIn; }
  setCable(on = true) { if (this.stage) this.stage.cable.visible = !!on; }
  setQueue(on = true) { this._queueOn = !!on; }
  setDoormen(on = true) { this._doorOn = !!on; }
  addDrink(k = 0.25) { this.tipsy = clamp(this.tipsy + k, 0, 1); }
  dance(opts = {}) { return this.game.start(opts); }
  reset() {
    this.game?.stop(true); if (this.show) this._endShow(); this.forceOpen = null; this.autoShow = true; this._lights = null; this._floorP = null; this._screenP = null; this._music = true; this._queueOn = this._doorOn = true; this.setFuse(true); this.setCable(false); this._sober();
    if (this.inside && this.G.player.alive !== false) { this.setCrowd(true); this.setStaff(true); this.setPerla(true); } else this._crowdOn = this._staffOn = this._perlaOn = true; this._applyMusic();
  }
  _applyMusic() { this._mute = !this._music || this._lights === 'out'; }
  _sober() { this.tipsy = 0; this._blur(0); }

  // ---------------------------------------------------------------- room record for interiors.js
  _room() {
    const S0 = this.stage, lamps = POOL.map((l) => ({ ...l, base: l.intensity })), U = [], use = (x, z, y, r, label, fn, o = {}) => { const u = { x, z, r, y, label, fn, ...o }; U.push(u); return u; }, say = (who, a) => (I) => I.say(who, Array.isArray(a) ? I.pick(a) : a); this.lamps = lamps;
    for (const z of [8.6, 13.4, 18.4]) use(17.3, z, T, 1.25, 'pedir en la barra', () => this.bar());
    use(8.9, 22.7, T, 1.5, 'pedir un tema al DJ', () => this.request()); use(0, 12.3, 0, 2.6, 'bailar', () => this.dance({}), { id: 'dance' });
    use(3.4, 1.0, T, 1.4, 'ver el programa', (I) => I.say(null, this._programme())); use(-6.4, 4.7, T, 1.3, 'dejar el abrigo', say('Guardarropa', LINES.desk)); use(4.6, 4.2, T, 1.1, 'sentarte un momento', (I) => I.sit('Terciopelo. Mi espalda acaba de pedir asilo aquí.'));
    use(16.9, 21.2, T, 1.2, 'mirar la pecera', say(null, ['Un pez con mi cara. Y con mejor piso.', 'Hay un barquito hundido. En el fondo, todos los bares tienen uno.', 'El de rayas lleva toda la noche dando vueltas. Será el encargado.'])); use(18.6, 10.3, MEZ, 1.2, 'mirar desde el palco', say(null, 'Desde aquí la medusa parece viva. Desde abajo también, pero da menos vértigo.'));
    use(0, 25.6, STAGE, 1.6, 'saludar al público', (I) => { if (this.show) { I.say('Megafonía', 'El señor mecánico, bájese del número, gracias.'); return; } this.G.player.playAnim?.('cheer'); this.G.audio?.play?.('cheer', { volume: 0.5 }); I.say(null, I.pick(['¡Gracias, Puerto Palmera! Estaré aquí hasta que me echen.', 'Un aplauso. Educado, pero aplauso.'])); });
    // back of house
    use(-20.6, 9.7, 0, 1.2, 'mirarte en el espejo de Doña Olvido', say(null, ['Con estas bombillas hasta yo tengo pasado artístico.', 'El espejo es enorme. Cabe el ego con holgura.'])); use(-15.9, 8.2, 0, 1.0, 'curiosear los trajes', say(null, ['Lentejuelas. Cinco kilos. Esto no es un vestido, es un ancla.', 'Una etiqueta: "Gala de la Sal, 1992. No lavar. Jamás".'])); use(-20, 8.1, 0, 0.9, 'abrir el baúl', (I, u) => I.search(u, 'drawer')); use(-15.6, 10.6, 0, 1.0, 'mirar las fotos', say(null, 'Doña Olvido con un domador de pulpos. El pulpo firmó también.'));
    for (const z of [19, 22.5]) use(-20.9, z, 0, 1.0, 'mirar el tocador', say(null, ['Purpurina, aspirinas y un bocadillo. El arte.', 'Una nota: "Quien se lleve mi pestaña izquierda, que devuelva las dos".'])); use(-15.9, 23.6, 0, 1.0, 'tocar un traje de luces', (I) => { I.sfx('empty'); I.say(null, 'Me ha dado calambre. Lo ponía bien claro.'); }); use(-18.2, 23.8, 0, 1.0, 'comer algo del camerino', (I, u) => I.fridge(u, false)); use(-18.2, 27.7, 0, 0.9, 'mirar los zapatos', say(null, 'Catorce zapatos. Trece, si cuentas pares.'));
    use(-19.6, 1.2, 0, 1.2, 'mirar el cuadro de luces', (I) => I.say(null, this.fuseIn === false ? 'Falta el fusible gordo. Sin él, esto es otra vez un almacén.' : '"Focos, barra, pecera, nevera (¡NO!)". No pienso tocar la nevera.'), { id: 'fusebox' }); use(-21, 5.6, 0, 1.1, 'registrar el banco de herramientas', (I, u) => I.search(u, 'tool')); use(-14, 1.9, 0, 1.0, 'mirar las cajas', say(null, 'Pone "FRÁGIL" en cinco idiomas y "ya no" en el sexto.'));
    use(-17.6, 17.9, OFF, 1.1, 'mirar el libro de cuentas', (I) => I.say(null, 'Ingresos en azul, gastos en rojo y una columna que pone "no preguntes".'), { id: 'ledger' }); use(-20.4, 19.4, OFF, 1.0, 'mirar la caja fuerte', (I) => I.say(null, 'Cuatro ruedas, diez mil combinaciones y Doña Olvido con buen oído. No.'), { id: 'safe' }); use(-11.2, 16.6, OFF, 1.5, 'mirar por el ventanal', say(null, ['Desde aquí se ve todo. Ahora entiendo por qué Doña Olvido no baja.', 'La pista parece una caja de bombones con gente.'])); use(-14.6, 19.0, OFF, 1.0, 'sentarte en el sofá de Doña Olvido', (I) => I.sit('Muelles nuevos. Aquí se negocia sentado y se firma de pie.'));
    this.uses = U;
    const plan = [[-10.3, -9.9, 0, 14], [-10.3, -9.9, 16, 24.6], [-22, -17.6, 13, 13.2], [-16.4, -14, 13, 13.2], [-22, -17.6, 16.8, 17], [-16.3, -14, 16.8, 17], [-14.1, -13.9, 6.7, 13], [-14.1, -13.9, 17, 19], [-14.1, -13.9, 20.4, 29], [-22, -12.1, 6.6, 6.8], [-2.3, -2.1, 0, 5], [2.1, 2.3, 0, 5], [18, 18.7, 7, 20], [20.4, 22, 7, 20], [-1.5, 1.5, 19.5, 23.5], [-2, 2, 15.6, 19.5], [-10, 8.3, 23.5, 23.7], [8.7, 12.2, 24.4, 28.6]];
    return { group: S0.group, size: [44, 29, H], x0: -22, colliders: S0.colliders, plan, light: { sky: '#6a4a9a', ground: '#2a1838', intensity: 0.9, bloom: 0.42, clear: '#030206' }, lamps, uses: U, day: 0,
      spots: Object.fromEntries(Object.entries(SPOTS).map(([k, s]) => [k, [s[0], s[1], s[2]]])), update: (dt) => void dt, onEnter: () => this._enter(), onExit: () => this._leave() };
  }
  _enter() {
    const G = this.G, S0 = this.stage; this.room = G.interiors.room; this._frame = null; this.local(G.player.position); G.scene.add(S0.world); S0.mirrorPeople(G); if (this.fuseIn === undefined) this.fuseIn = true; S0.fuse.visible = this.fuseIn; this.nextShow = Math.min(this.nextShow, 32); this._wasOpen = this.open; this._phase0 = true;
    this._snap = true; this.panic = 0; this._ducked = false; if (this._staffOn) this._spawnStaff(); if (this._perlaOn) this._spawnPerla(); if (this._crowdOn) this._spawnGuests(); G.audio?.setClubTrack?.(this.resident);
    if (!this._been && this.open && !G.missions?.run) { this._been = true; setTimeout(() => { if (this.inside && !G.missions?.run && !this.show) G.hud?.subtitle?.('Gael', 'Un almacén de sal con una medusa colgada del techo. Y yo seis años en salas de máquinas, sin ventanas.', 4600, { priority: -1 }); }, 2600); }
  }
  _leave() {
    this.game.stop(true); if (this.show) this._endShow(); for (const c of this.crowds.splice(0)) c.dispose(); this.people = { cast: [], floor: [], bar: [] }; this.G.scene.remove(this.stage.world); this.room = null; const A = this.G.audio; if (A) { A.setClubTrack?.(this.resident = 'medusa'); if (A.clubMix) { A.clubMix.level = 1; A.clubMix.lp = 20000; } }
    this.stage.ribbons.visible = false; if (this.stage.mRib) this.stage.mRib.visible = false;
  }

  // ---------------------------------------------------------------- people. Real ones (16, 10 in low): bar 2, DJ, waiter, doorman, Olvido, artists 5, floor 5
  _add(x, z, y, h, arch, idle, name, lines, o = {}) {
    const N = this.G.npcs, r = this.room; if (!N?.spawnPed || !r) return null; let look; try { look = N.makeLook(arch, o.look || null); } catch (e) { look = undefined; }
    if (look) look.bag = false; const p = this.at(x, z, y, h), ped = N.spawnPed(p.x, p.z, { y: p.y, arch, name, look, heading: p.heading, persistent: true, keep: o.keep ?? true, idle, seatH: o.seatH, deskH: o.deskH, cue: o.cue, mirror: o.mirror }); if (!ped) return null;
    ped.position.x = p.x; ped.position.z = p.z; ped.heading = p.heading; if (ped.object) ped.object.rotation.y = p.heading; if (ped.home) { ped.home.x = p.x; ped.home.z = p.z; ped.home.heading = p.heading; } ped.homeH = p.heading; ped.room = { name, lines, idle, fixed: o.fixed ?? true, talkR: o.talkR ?? 1.6, y }; ped.ai.still = !!o.still; r.peds.push(ped); return ped;
  }
  _drop(p) { if (!p) return; const L = this.room?.peds, i = L ? L.indexOf(p) : -1; if (i >= 0) L.splice(i, 1); if (!p.removed) this.G.npcs?.remove?.(p); }
  _clearPeople(keys, lists) { for (const k of keys) { this._drop(this.people[k]); this.people[k] = null; } for (const k of lists) for (const p of this.people[k].splice(0)) this._drop(p); }
  _spawnStaff() {
    const Q = this.people, open = this.open; Q.bar.push(this._add(19.4, 11, T, -PI / 2, 'bartender', 'bartend', 'Barman del fondo', LINES.bar, { deskH: 1.09, look: { female: false, hairStyle: 'Q', beard: true }, talkR: 2.3 }));
    if (!open) { Q.clean = this._add(-2.6, 11.2, 0, 0.8, 'worker', 'sweep', 'Señora Paquita', LINES.clean, { look: { female: true, hairStyle: 'B', hat: null, print: 'overall', shirt: '#5c677d', pants: '#2f6a70', acc: '#2f6a70' } }); this._cast('dancer'); return; }
    Q.bar.push(this._add(19.4, 16.2, T, -PI / 2, 'bartender', 'bartend', 'Camarera del fondo', LINES.bar2, { deskH: 1.09, look: { female: true, hairStyle: 'P' }, talkR: 2.3 }));
    Q.dj = this._add(BELL.x + Math.sin(BELL.h) * 0.42, BELL.z + Math.cos(BELL.h) * 0.42, BELL.y, BELL.h, 'dj', 'dj', 'DJ Escafandra', LINES.dj, { deskH: 1.0, look: { female: false, hairStyle: 'C' }, still: true, talkR: 3.2 });
    Q.guard = this._add(-3.4, 6.4, T, 2.5, 'bouncer', 'bouncer', 'Olegario', LINES.guard, { look: { print: 'suit' } });
    if (!this.low) { Q.waiter = this._add(15.4, 19, T, 0, 'waiter', 'serve', 'Camarero', LINES.waiter, { look: { female: false }, fixed: false }); if (Q.waiter && this.G.npcs.setRoute) { Q.waiter.route = true; this.G.npcs.setRoute(Q.waiter, [[15.4, 19.6, PI / 2], [15.8, 9, PI / 2], [11.6, 6.6, PI], [5.4, 6.3, PI], [11.4, 22.2, 0]].map(([x, z, h]) => { const p = this.at(x, z, T, h); return { x: p.x, z: p.z, heading: p.heading, idle: 'serve', dur: 5 + (x % 3) }; }), { speed: 1.05 }); } }
    this._cast('dancer');
  }
  _spawnPerla() { if (this.show?.id === 'perla') return; const o = this.open; this.people.perla = o ? this._add(-11.6, 17.6, OFF, PI / 2 - 0.2, 'perla', 'armsCrossed', 'Doña Olvido', LINES.perla, { fixed: true }) : this._add(-19.2, 16.4, OFF, PI / 2, 'perla', 'sitDesk', 'Doña Olvido', LINES.perla, { seatH: 0.56, deskH: 0.78, still: true, talkR: 2.4 }); }
  // the company waits in the dressing room, dressed for the next number
  _cast(kind) {
    const Q = this.people, n = this.low ? 4 : 5, pos = [[-20.65, 20.75, -PI / 2, 'sitChair', 0.48], [-20.65, 24.25, -PI / 2, 'sitChair', 0.48], [-17, 21.4, 2.4, 'chat', 0], [-16.6, 20.2, -0.9, 'chat', 0], [-18.7, 24.65, 0, 'sitSofa', 0.46]]; for (const p of Q.cast.splice(0)) this._drop(p);
    const next = this.show?.D || SHOWS[ORDER[(this.lastShow + 1) % ORDER.length]], wear = kind === 'dancer' ? WEAR[next.id] || WEAR.marea : null, acc = ['#2de2e6', '#ff3d8b', '#ffb13d', '#ff3d8b', '#2de2e6'], names = ['Nerea', 'Iván', 'Celia', 'Bruno', 'Amparo'];
    for (let i = 0; i < n; i++) { const s = pos[i], fem = i % 2 === 0, look = wear ? { female: fem, ...wear(i, fem) } : { female: fem, acc: acc[i], glow: 1.15 }; const p = this._add(s[0], s[1], 0, s[2], kind, s[3], names[i], LINES.cast, { seatH: s[4] || undefined, still: true, look }); if (p) { p.cast = i; Q.cast.push(p); } } this.castKind = kind;
  }
  _spawnGuests() {
    if (!this.room || !this.open) return; const Q = this.people, n = this.low ? 3 : 5, pos = [[-3.7, 11.4, 0.2], [3.6, 10.8, -0.3], [-2.7, 14.2, 0.5], [4.7, 14.4, -0.6], [-4.9, 17.2, 0.6]]; for (let i = 0; i < n; i++) { const s = pos[i]; const p = this._add(s[0], s[1], 0, s[2], 'clubber', 'dance', pickOf(['Clienta', 'Cliente', 'Alguien que baila']), LINES.floor, { keep: false, look: { female: i % 2 === 0 } }); if (p) { p.room.name = p.look.female ? 'Bailona' : 'Bailón'; Q.floor.push(p); } }
    this._crowd();
  }
  // background figures: the viewing rail, the boxes, the bar stools, the cloakroom
  _crowd() {
    const N = this.G.npcs; if (!N?.makeCrowd || this.crowds.length) return; const R = makeRng(91), A = [], poses = ['cheer', 'dance', 'cheer', 'drink', 'dance'], low = this.low;
    for (let i = 0; i < (low ? 6 : 13); i++) { const z = 9.9 + i * (low ? 1.9 : 0.89), x = 8.15 + (i % 2) * 0.8 + R() * 0.1; A.push({ x, y: T, z, heading: Math.atan2(-2 - x, 17.6 - z) + (R() - 0.5) * 0.5, arch: 'party', pose: poses[i % 5] }); }
    for (let i = 0; i < (low ? 3 : 7); i++) A.push({ x: 13.05, y: MEZ, z: 4.6 + i * (low ? 6 : 2.7) + R() * 0.5, heading: -PI / 2 + (R() - 0.5) * 0.7, arch: 'party', pose: ['cheer', 'drink', 'dance'][i % 3] });
    for (let b = 0; b < 4; b++) for (let k = 0; k < (low ? 1 : 3); k++) { const a = PI * (0.68 + k * 0.32), h = -PI / 2, lx = Math.sin(a) * 1.17, lz = Math.cos(a) * 1.17; A.push({ x: 20.1 + lx * Math.cos(h) + lz * Math.sin(h), y: MEZ, z: 5.6 + b * 4.7 - lx * Math.sin(h) + lz * Math.cos(h), heading: h + a + PI, arch: R() < 0.5 ? 'party' : 'business', pose: 'sitSofa', seatH: 0.46 }); }
    for (const i of low ? [1, 6] : [0, 2, 5, 6]) A.push({ x: 17.48, y: T, z: 7.9 + i * 1.4, heading: PI / 2, arch: i % 2 ? 'party' : 'tourist', pose: 'sitBar', seatH: 0.8, deskH: 1.09 });
    A.push({ x: -6.6, y: T, z: 2.95, heading: 0, arch: 'receptionist', pose: 'counter', deskH: 1.1 });
    try { this.crowds.push(N.makeCrowd(this.stage.group, A, { rate: Math.max(5, Math.ceil(A.length / 3)) })); } catch (e) { console.warn('[club crowd]', e); }
  }

  // ---------------------------------------------------------------- shows
  startShow(id, { now = false } = {}) {
    const D = SHOWS[id]; if (!D || !this.inside || this.show && this.show.phase !== 'bow') return false; if (this.show) this._endShow(); this.game.stop(true);
    this.show = { id, name: D.name, t: 0, dur: D.beats * 60 / (TRACKS.find((q) => q.id === D.track)?.bpm || 122), phase: 'wait', beat: 0, D, b0: null, wt: 0, need: now ? 0.6 : 5.2, said: 0, asked: false, talk: 0 };
    if (!now) this.G.hud?.subtitle?.(D.intro[0][0], D.intro[0][1], 3600, { priority: 0 }); return true;
  }
  stopShow({ bow = false } = {}) { const s = this.show; if (!s) return; if (bow && s.phase === 'run') this._bow(); else this._endShow(); }
  _placeCast(D) {
    const Q = this.people; this._cast(D.cast); if (D.id === 'perla' && this._perlaOn) { this._drop(Q.perla); Q.perla = this._add(0, 26.2, STAGE, PI, 'perla', 'sing', 'Doña Olvido', null, { still: true }); if (Q.perla) Q.perla.stageAt = [0, 26.2]; }
    for (const p of Q.cast) { p.ai.idle = 'clubShow'; p.ai.t = 0; p.extName = null; p.room.lines = null; p.ai.seatH = undefined; this._putCast(p, D, 0, 1); }
    for (const c of Q.cast) c.dirty = true;
  }
  _putCast(p, D, beat, snap) {
    const n = this.people.cast.length, k = Math.floor(beat / 16), F = D.forms, f = FORMS[F[clamp(k, 0, F.length - 1)]](p.cast, n), g = FORMS[F[clamp(k + 1, 0, F.length - 1)]](p.cast, n), u = snap ? 0 : smoothstep(11.5, 16, beat % 16), x = lerp(f[0], g[0], u), z = lerp(f[1], g[1], u), h0 = f[2] ?? PI, h1 = g[2] ?? PI, w = this._wp(x, z, STAGE, h0 + wrapAngle(h1 - h0) * u);
    p.position.x = w.x; p.position.z = w.z; p.position.y = w.y; p.groundY = w.y; p.heading = w.heading; p.vx = p.vz = 0; if (p.home) { p.home.x = w.x; p.home.z = w.z; p.home.heading = w.heading; p.home.idle = 'clubShow'; }
  }
  _bow() { const s = this.show; s.phase = 'bow'; s.bt = 0; for (const p of [...this.people.cast, this.people.perla?.stageAt ? this.people.perla : null]) if (p && p.alive && !p.removed) { p.ai.idle = 'showBow'; p.ai.t = 0; p.extName = null; } this.G.audio?.play?.('cheer', { volume: 0.9 }); }
  _endShow() {
    const s = this.show; if (!s) return; this.show = null; this.lastShow = ORDER.indexOf(s.id); this.nextShow = 300 - s.dur; this.G.audio?.setClubTrack?.(this.resident); this.stage.ribbons.visible = false; if (this.stage.mRib) this.stage.mRib.visible = false; this.stage.rib.used = 0;
    if (this.room && this._staffOn) this._cast(SHOWS[ORDER[(this.lastShow + 1) % ORDER.length]].cast); if (this.room && s.D.id === 'perla') { this._drop(this.people.perla); this.people.perla = null; if (this._perlaOn) this._spawnPerla(); }
    this.G.events.emit('club:showEnd', { id: s.id });
  }
  _show(dt) {
    const s = this.show, G = this.G, D = s.D, A = G.audio, playing = G.state.phase === 'playing'; s.wt += dt;
    if (s.phase === 'wait') {
      if (!s.said && s.wt > s.need - 1.4 && s.need > 1) { s.said = 1; if (!G.missions?.run) G.hud?.subtitle?.(D.intro[1][0], D.intro[1][1], 3800, { priority: 0 }); }
      if (s.wt < s.need) return; if (!s.asked) { s.asked = true; s.at = s.wt; this._placeCast(D); A?.setClubTrack?.(D.track); }
      const m = this.synced ? A?.musicClock?.() : null; if (m && m.id === D.track) s.b0 = m.start ?? this.beat; else if (s.b0 === null && (s.wt - s.at > 6 || !this.synced && s.wt - s.at > 0.5)) { s.b0 = Math.ceil(this.beat / 4) * 4; if (!this.synced) this.bpm = TRACKS.find((q) => q.id === D.track).bpm; }
      if (s.b0 !== null && this.beat >= s.b0) { s.phase = 'run'; s.t = 0; G.events.emit('club:show', { id: s.id, name: s.name }); G.audio?.play?.('cheer', { volume: 0.7 }); if (playing) G.hud?.notify?.(`En escena: {${s.name}}`, 2600); }
      return;
    }
    if (s.phase === 'run') {
      s.beat = this.beat - s.b0; s.t = s.beat * 60 / this.bpm; if (s.beat >= D.beats) { this._bow(); return; }
      for (const p of this.people.cast) if (p.alive && !p.removed && !p.bodyOn && p.state === 'idle') this._putCast(p, D, Math.max(0, s.beat), 0);
      const P = this.people.perla; if (P?.stageAt && P.alive && !P.bodyOn) { const b = s.beat, z = b < 8 ? 26 : b < 32 ? lerp(26, 21.4, smoothstep(8, 32, b)) : b < 56 ? lerp(21.4, 17.4, smoothstep(34, 54, b)) : b < 100 ? 17.4 : lerp(17.4, 20.6, smoothstep(100, 122, b)), w = this._wp(0.25 * Math.sin(b * 0.196), z, STAGE, PI + 0.45 * Math.sin(b * 0.147)); P.position.x = w.x; P.position.z = w.z; P.groundY = P.position.y = w.y; P.heading = w.heading; P.stageAt[1] = z; if (P.home) { P.home.x = w.x; P.home.z = w.z; P.home.idle = 'sing'; } }
      const tk = D.talk?.[s.talk]; if (tk && s.beat > tk[0]) { s.talk++; if (playing && !G.missions?.run) G.hud?.subtitle?.(tk[1], tk[2], 4200, { priority: -1 }); }
      if (D.ribbons) this._ribbons(dt);
    } else { s.bt += dt; if (D.ribbons) this._ribbons(dt); if (s.bt > 5.2) this._endShow(); }
  }
  _ribbons(dt) {
    const S0 = this.stage, R = S0.rib, N = this.G.npcs, L = R.len, P = R.P, pos = S0.ribbons.geometry.attributes.position, A = pos.array; R.at += dt; const first = !S0.ribbons.visible, push = first || R.at > 0.045; if (push) R.at = 0;
    let k = 0; for (const p of this.people.cast) for (const j of ['HANDL', 'HANDR']) { if (k >= R.n) break; N.jointPos?.(p, j, _v, 0, -0.16, 0); this.local(_v, _w); const o = k * L * 3; if (first) for (let i = 0; i < L; i++) { P[o + i * 3] = _w.x; P[o + i * 3 + 1] = _w.y; P[o + i * 3 + 2] = _w.z; } else if (push) P.copyWithin(o + 3, o, o + (L - 1) * 3); P[o] = _w.x; P[o + 1] = _w.y; P[o + 2] = _w.z; k++; }
    const t = this.t; for (let q = 0; q < R.n; q++) for (let i = 0; i < L; i++) { const o = (q * L + i) * 3, a = (q * L + i) * 6, u = i / (L - 1), on = q < k ? 1 : 0; const nx = P[o + (i ? -3 : 3)] - P[o], ny = P[o + (i ? -2 : 4)] - P[o + 1], l = Math.hypot(nx, ny) || 1, w = 0.1 * (1 - 0.55 * u) * on, sx = -ny / l * w, sy = nx / l * w, dy = -u * u * 0.95 + Math.sin(u * 10 - t * 6 + q) * 0.09 * u, dz = -u * 0.55 + Math.cos(u * 8 - t * 5 + q) * 0.12 * u; const wx = Math.sin(u * 7 - t * 4.4 + q * 1.3) * 0.16 * u; A[a] = P[o] + sx + wx; A[a + 1] = P[o + 1] + sy + dy; A[a + 2] = P[o + 2] - dz * 0.4; A[a + 3] = P[o] - sx + wx; A[a + 4] = P[o + 1] - sy + dy; A[a + 5] = P[o + 2] - dz * 0.4; if (!on) { A[a + 1] = A[a + 4] = -50; } }
    pos.needsUpdate = true; S0.ribbons.visible = true; if (S0.mRib) S0.mRib.visible = true;
  }
  _poses() {
    const N = this.G.npcs; if (!N?.registerPose) return; Object.assign(N.kit.MOVES, Object.fromEntries(Object.entries(MOVES).filter(([k]) => !N.kit.MOVES[k])));
    N.registerPose('clubShow', (p, t, Tg) => {
      const s = this.show, K = N.kit, D = s?.D || SHOWS.marea, n = this.people.cast.length, i = p.cast || 0; let b = s && s.b0 !== null ? this.beat - s.b0 : -1; if (b < 0) return K.rig(p, Tg, { root: [0, -0.01, 0], fL: { x: 0.09, z: 0, yaw: 0.2 }, fR: { x: -0.09, z: 0, yaw: 0.2 }, look: [0.35, 0, 0], hL: K.hand(0.27, -0.55, 0.06, 0.2), hR: K.hand(-0.27, -0.55, 0.06, 0.2) });
      const L = D.steps, st0 = L[Math.floor(b / 8) % L.length], how = st0[1]; if (how === 1) b -= i * 0.5; else if (how === 3) b -= (i % 2) * 2; b = Math.max(0, b); const st = L[Math.floor(b / 8) % L.length], loc = st[0] === 'sol' ? Math.min(b % 8, 7.2) : b; void n;
      return K.dance(p, Tg, K.MOVES[st[0]] ? st[0] : 'step', loc, { mirror: how === 2 && i % 2 === 1, late: 0 });
    });
  }
  // Gael dances: the joint angles of the crowd's vocabulary on his own skeleton (the player module writes his pose before this one)
  _hero(move, beat, amp = 1, mirror = false) {
    const P = this.G.player, J = P?.J, K = this.G.npcs?.kit; if (!J || !K || P.state !== 'foot' || P.speed > 0.6) return; const Tg = _Tg; Tg.fill(0); const o = K.dance(HERO, Tg, move, beat, { amp, mirror });
    const set = (j, q) => { if (!j) return; _e.set(Tg[q * 3], Tg[q * 3 + 1], Tg[q * 3 + 2], 'XYZ'); j.quaternion.setFromEuler(_e); }; set(J.hips, 0); set(J.spine, 1); set(J.chest, 2); if (J.neck) J.neck.rotation.set(Tg[9] * 0.35, Tg[10] * 0.35, 0); if (J.head) J.head.rotation.set(Tg[9] * 0.65, Tg[10] * 0.65, Tg[11]);
    set(J.lSh, 4); set(J.lEl, 5); set(J.lWr, 6); set(J.rSh, 7); set(J.rEl, 8); set(J.rWr, 9); set(J.lTh, 10); set(J.lKn, 11); set(J.lAn, 12); set(J.rTh, 13); set(J.rKn, 14); set(J.rAn, 15);
    J.hips.position.y = 0.97 + (o.rootY || 0) + 0.012; if (J.model || P.model) { const m = P.model; m.position.x = o.rootX || 0; m.position.z = o.rootZ || 0; m.rotation.y = o.rootYaw || 0; } this._heroOn = 2;
  }

  // ---------------------------------------------------------------- bar, DJ, programme
  _programme() { if (!this.open) return 'Cierra de día. "Abrimos cuando el sol se rinde. A las ocho".'; if (this.show) return `Ahora mismo: ${this.show.name}. Quien lea esto se lo está perdiendo.`; const d = SHOWS[ORDER[(this.lastShow + 1) % ORDER.length]], s = Math.max(0, Math.round(this.nextShow)); return `Siguiente: ${d.name}, ${s < 75 ? 'en nada' : `en unos ${Math.round(s / 60)} minutos`}.`; }
  bar() {
    const I = this.G.interiors; if (this._lights === 'out') { I.say('Barman del fondo', 'A oscuras solo sirvo agua. Y a tientas.'); return; } const d = (label, price, heal, k, desc, line) => ({ label, price, desc, heal, k, line });
    const L = [d('Calambre rosa', 14, 18, 0.3, 'Pica en la lengua y en el orgullo. Vida +18.', 'Se me ha dormido una ceja. Repetiría.'), d('Agua viva', 9, 12, 0.18, 'Pepino, lima y un gas de origen desconocido. Vida +12.', 'Fresca. Y me ha guiñado un ojo.'), d('Marea negra', 16, 30, 0.5, 'Sube despacio y luego no se ve la orilla. Vida +30.', 'Noto la marea. Está en las rodillas.'), d('Salmuera sour', 12, 16, 0.25, 'Sal de la casa. Literalmente: raspada de la pared. Vida +16.', 'Sabe a mudanza en la playa.'), d('Farolillo', 11, 14, 0.22, 'Viene encendido. Se apaga soplando, no bebiendo. Vida +14.', 'Me he quemado el bigote que no tengo.'), d('Agua (de la otra)', 2, 5, -0.6, 'Aclara la cabeza. El barman la sirve con cara de luto. Vida +5.', 'Ah. Así que esto era ver bien.')];
    I.menu('BARRA DEL FONDO', this.open ? 'La pecera mira. Bebe con dignidad.' : 'Aún no hemos abierto. Pero tú ya estás dentro.', L.map((q) => ({ ...q }))); const Sx = this.G.hud?._shop; if (!Sx) return; Sx.opts.menu = false; Sx.opts.exitText = 'El hielo se queda aquí. Es de confianza.';
    Sx.onBuy = (it) => { if ((this.G.state.money || 0) < it.price) return false; this.G.state.money -= it.price; I.heal(it.heal); I.sfx('clink'); I.closeMenu(); this.addDrink(it.k); I.say(null, this.tipsy > 0.85 ? I.pick(['La medusa me ha llamado por mi nombre.', 'Esta sala tiene más esquinas que hace un rato.']) : it.line); this.G.events.emit('club:drink', { id: it.label }); return true; };
  }
  request() {
    const I = this.G.interiors; if (!this.open || !this.people.dj || this._lights === 'out') { I.say(null, 'La campana está vacía. Dentro queda un bocadillo y mucho eco.'); return; } if (this.show) { I.say('DJ Escafandra', 'Durante el número no se toca nada. Ni los botones ni a mí.'); return; }
    I.menu('LA CAMPANA', 'DJ Escafandra acepta peticiones y billetes', REQUESTS.map(([id, desc]) => { const t = TRACKS.find((q) => q.id === id); return { label: (t ? t.name : 'Marea alta (residente)') + (this.resident === id ? ' · sonando' : ''), price: this.resident === id || id === 'medusa' ? 0 : 5, desc: `${desc} ${t ? t.bpm : 122} pulsos por minuto.`, id }; })); const Sx = this.G.hud?._shop; if (!Sx) return; Sx.opts.menu = false; Sx.opts.exitText = 'Pues sigue lo que hay.';
    Sx.onBuy = (it) => { if ((this.G.state.money || 0) < it.price) return false; this.G.state.money -= it.price; this.resident = it.id; this.G.audio?.setClubTrack?.(it.id); I.closeMenu(); I.say('DJ Escafandra', I.pick(['Buena elección. Mala suerte si no.', 'Entra en el próximo compás. No parpadees.', 'Esta la compuse con el casco puesto. Se nota.'])); this.G.events.emit('club:track', { id: it.id }); return true; };
  }

  // ---------------------------------------------------------------- frame
  update(dt) {
    if (!this.synced) this.beat += dt * this.bpm / 60; this.t += dt; const inside = this.inside && !!this.room; CU.uT.value = this.t % 3600; CU.uB.value = this.beat % 3072; this.pulse = Math.pow(1 - (((this.beat % 1) + 1) % 1), 2); CU.uPulse.value = this.pulse;
    this.outdoor.update(dt, inside); if (this.tipsy > 0) this._drunk(dt);
    if (!inside) { if (this.G.player?.model && this._heroOn) this._heroOff(); return; }
    // opening and closing time while he is inside
    const forced = this.forceOpen !== null || !!this.G.missions?.run, told = !forced && !this._wasForced; this._wasForced = forced;
    if (this.open !== this._wasOpen && this.G.player.alive !== false) { this._wasOpen = this.open; if (!this.open && this.show) this._endShow(); this._clearPeople(['dj', 'guard', 'waiter', 'desk', 'clean', 'perla'], ['bar', 'cast', 'floor']); for (const c of this.crowds.splice(0)) c.dispose(); if (this._staffOn) this._spawnStaff(); if (this._perlaOn) this._spawnPerla(); if (this._crowdOn) this._spawnGuests(); if (told) this.G.hud?.subtitle?.('Megafonía', this.open ? 'Buenas noches. La Medusa enciende los tentáculos.' : 'Son las seis. La Medusa se apaga. Los que bailan, que lo hagan hacia la puerta.', 4200); }
    const G = this.G, P = G.player, L = this.local(P.position, this._pl || (this._pl = {})), lev = L.y; this.back = L.x < -10.1;
    for (const u of this.uses) u.hidden = Math.abs(lev - u.y) > 1.1 || !!u.off || u.id === 'dance' && (!!this.show || this.panic > 0 || !this.open || !!this._lights && this._lights !== 'club' || !!G.missions?.run); for (const p of this.room.peds) if (p.room.y !== undefined) { const rr = p.room.r0 ?? (p.room.r0 = p.room.talkR); p.room.talkR = Math.abs(p.position.y - P.position.y) > 1.9 ? 0 : rr; }
    if (this.panic > 0) { this.panic -= dt; if (this.show) this._endShow(); this.nextShow = Math.max(this.nextShow, 60); if (!this._ducked) { this._ducked = true; for (const c of this.crowds) for (const p of c.peds) { p.idle0 = p.idle; p.idle = p.ai.seatH ? 'coverEyes' : 'hide'; } } } else if (this._ducked) { this._ducked = false; for (const c of this.crowds) for (const p of c.peds) if (p.idle0) p.idle = p.idle0; }
    if (this.show?.D?.carnival && !this.fx) { try { this.fx = new ClubFx(this); } catch (e) { console.warn('[club fx]', e); this.fx = { update() {} }; } }
    // timetable
    if (this.show) this._show(dt); else if (this.open && this.autoShow && this._staffOn && !this._lights && !G.missions?.run && !this.game.on && G.state.phase === 'playing' && (this.nextShow -= dt) <= 0) this.startShow(ORDER[(this.lastShow + 1) % ORDER.length]);
    this.fx?.update(dt);
    this._frameLight(dt, L); this.game.update(dt); if (this._heroOn && !--this._heroOn) this._heroOff();
    // sound: full on the floor, muffled behind the doors of the corridor, only bass in the office
    const A = G.audio; if (A?.clubMix) { const door = this.back ? clamp(Math.hypot(L.x + 10, L.z - 15) / 9, 0, 1) : 0, off = lev > 3 && this.back; const lv = this._mute ? 0 : this.back ? off ? 0.5 : lerp(0.75, 0.3, door) : L.z < 5 && Math.abs(L.x) < 2.3 ? lerp(0.6, 0.95, L.z / 5) : 1, lp = this.back ? off ? 750 : lerp(2600, 420, door) : L.z < 5 && Math.abs(L.x) < 2.3 ? lerp(1600, 12000, L.z / 5) : 20000; A.clubMix.level = damp(A.clubMix.level, lv, 5, dt); A.clubMix.lp = damp(A.clubMix.lp, lp, 6, dt); }
  }
  _heroOff() { const m = this.G.player.model; m.position.set(0, m.position.y, 0); m.rotation.y = 0; this._heroOn = 0; }
  _drunk(dt) { this.tipsy = Math.max(0, this.tipsy - dt / 70); if (this.G.state.phase !== 'playing' && this.G.state.phase !== 'cutscene') { this._blur(0); return; } this._blur(this.tipsy); }
  _blur(k) { const c = this.G.renderer?.domElement; if (!c) return; if (k < 0.02) { if (this._blurOn) { c.style.filter = ''; c.style.transform = ''; this._blurOn = false; } return; } this._blurOn = true; const t = this.t; c.style.filter = `blur(${(k * (1.6 + 0.8 * Math.sin(t * 1.3))).toFixed(2)}px) saturate(${(1 + k * 0.35).toFixed(2)})`; c.style.transform = `scale(${(1 + 0.045 * k).toFixed(3)}) rotate(${(Math.sin(t * 0.8) * 1.3 * k).toFixed(2)}deg) translate(${(Math.sin(t * 0.61) * 0.8 * k).toFixed(2)}%, ${(Math.cos(t * 0.73) * 0.7 * k).toFixed(2)}%)`; }

  _frameLight(dt, L) {
    const G = this.G, s = this.show, V = this._lv, b = this.beat, S0 = this.stage, snap = this._snap, mode = this._lights || (s && s.phase !== 'wait' ? 'show' : s && s.asked ? 'hush' : this.game.on ? 'dance' : this.open ? 'club' : 'work'), run = mode === 'show'; this._snap = false; this.lightMode = mode;
    const W = { club: [1, 1, 0, 0, 1, 1, 1, 1, 1], work: [0.85, 0.75, 1, 0.3, 0, 0.55, 0, 1, 1.3], out: [0, 0, 0, 1, 0, 0, 0, 0, 0.6], only: [0.05, 0, 0, 0.45, 1.1, 0, 0, 0.12, 0.42], red: [0.05, 0, 0, 0.45, 1.1, 0.8, 0.55, 0.12, 0.42], hush: [0.5, 0.2, 0, 0.2, 0.05, 0.06, 0.05, 1, 0.45], show: [1, 0.42, 0, 0, 1.15, 1.1, 0.85, 1, 0.75], dance: [1, 0.7, 0, 0, 0.9, 0.8, 1.1, 1, 0.9], stage: [1, 0.45, 0, 0, 1, 0.8, 0.5, 1, 0.8] }[mode] || [1, 1, 0, 0, 1, 1, 1, 1, 1];
    const K = ['neon', 'house', 'work', 'emer', 'beam', 'led', 'floor', 'power', 'amb'], rate = mode === 'out' ? 14 : 3.2; for (let i = 0; i < 9; i++) V[K[i]] = snap ? W[i] : damp(V[K[i]], W[i], rate, dt); CU.uNeon.value = Math.max(V.neon, this.back ? V.power : 0); CU.uHouse.value = V.house; CU.uWork.value = V.work; CU.uEmer.value = V.emer;
    const pal = mode === 'red' ? PALS.red : mode === 'only' ? PALS.only : mode === 'stage' ? PALS.stage : mode === 'work' || mode === 'out' ? PALS.work : s && s.phase !== 'wait' ? s.D.pal : PALS.club[Math.floor(b / 64) % 4 + (b < 0 ? 4 : 0)] || PALS.club[0]; const kc = snap ? 1 : 1 - Math.exp(-2.5 * dt); const c3 = [CU.uC0.value, CU.uC1.value, CU.uC2.value]; for (let i = 0; i < 3; i++) c3[i].lerp(_c.set(pal[i]), kc);
    // screen and floor
    const led = this._screenP ? SCREENS[this._screenP] ?? 0 : mode === 'red' ? 6 : mode === 'work' ? 5 : run ? s.D.led : mode === 'stage' ? 3 : this.game.on ? 4 : Math.floor(b / 64) % 2 ? 4 : 0, U = CU.uLed.value; if (U.x !== led) { U.z = Math.max(0, U.z - (snap ? 9 : dt * 3)); if (U.z <= 0) U.x = led; } else U.z = Math.min(V.led, U.z + (snap ? 9 : dt * 2)); U.w = run ? Math.max(0, Math.min(1, s.beat / s.D.beats)) : 0.5 + 0.5 * Math.sin(b * 0.05); U.w = clamp(U.w, 0, 1);
    const w = LEDAVG[U.x], A = CU.uLedA.value; if (U.x === 3) A.set('#a03020').multiplyScalar(0.6); else if (U.x === 6) A.set('#ff3010').multiplyScalar(0.55); else { A.setRGB(w[3], w[3], w[3]); for (let i = 0; i < 3; i++) { _c.copy(c3[i]).multiplyScalar(w[i]); A.add(_c); } } A.multiplyScalar(1.5 * U.z * (0.8 + 0.35 * this.pulse));
    const seq = [1, 3, 2, 5, 4], fp = this._floorP ? FLOORS[this._floorP] ?? 1 : mode === 'red' ? 6 : mode === 'out' || mode === 'work' ? 0 : run ? (s.D.id === 'marea' ? 3 : s.D.id === 'farolillos' ? (Math.floor(s.beat / 32) % 2 ? 4 : 2) : 1) : seq[(Math.floor(b / 32) % 5 + 5) % 5], Fl = CU.uFloor.value; if (Fl.y !== fp && Fl.z >= 1 || snap) { Fl.x = Fl.y; Fl.y = fp; Fl.z = snap ? 1 : 0; } Fl.z = Math.min(1, Fl.z + dt * 1.2); Fl.w = V.floor * 1;
    const FA = CU.uFloorA.value; FA.copy(c3[0]).lerp(c3[1], 0.5 + 0.4 * Math.sin(b * 0.196)).multiplyScalar(fp ? 0.42 * Fl.w * (0.75 + 0.5 * this.pulse) : 0); if (fp === 6) FA.set('#ff4010').multiplyScalar(0.32 * Fl.w);
    const Tr = CU.uTrail.value; Tr.z = damp(Tr.z, this.game.on ? 1 : 0, 4, dt); Tr.x = L.x + 6.5; Tr.y = L.z - 8.5;
    // ambient
    _c.copy(c3[0]).lerp(c3[1], 0.45).lerp(new_, 0.55); CU.uAmb.value.copy(_c).multiplyScalar(0.17 * V.amb); CU.uAmbG.value.copy(_c).multiplyScalar(0.075 * V.amb); if (mode === 'out') { CU.uAmb.value.setRGB(0.024, 0.06, 0.062); CU.uAmbG.value.setRGB(0.012, 0.03, 0.032); }
    // beams
    const prog = this._lights === 'only' || mode === 'red' ? LIGHTS.only : run ? LIGHTS[s.phase === 'bow' ? 'stage' : s.D.light] : mode === 'dance' ? LIGHTS.dance : mode === 'stage' ? LIGHTS.stage : mode === 'club' ? LIGHTS.club : LIGHTS.off, aimK = snap ? 1 : 1 - Math.exp(-(prog === LIGHTS.lantern ? 16 : 5) * dt), bb = run ? Math.max(0, s.beat) : b; const LP = CU.uLp.value, LD = CU.uLd.value, LC = CU.uLc.value, LL = CU.uLl.value, FK = S0.flares.geometry.attributes.aK;
    let fx = 0, fz = 17, fy = STAGE + 1.1, follow = 0; if (run) { follow = 1; const q = this.people.perla?.stageAt ? this.people.perla : null; if (q) { this.local(q.position, _w); fx = _w.x; fz = _w.z; } else { let n = 0; fz = 0; for (const p of this.people.cast) { this.local(p.position, _w); fx += _w.x; fz += _w.z; n++; } fx /= n || 1; fz /= n || 1; } } else if (this.game.on) { follow = 1; fx = L.x; fz = L.z; fy = 1.1; }
    for (let i = 0; i < this.nb; i++) {
      prog(i, bb, this.t, _o); const h = HEADS[i], isF = FOLLOW.includes(i) && follow, B = this._beam[i]; if (isF) { const s2 = i === FOLLOW[0] ? -1 : 1, single = run && s.D.id === 'perla' || this.game.on; _o.x = fx + (single ? 0 : s2 * 2.1); _o.y = fy; _o.z = fz; _o.k = this.game.on ? 0.6 : single ? 1.5 : 1.15; _o.c = 3; }
      LP[i].set(h[0], h[1] - 0.42, h[2]); _v.set(_o.x - h[0], _o.y - h[1] + 0.42, _o.z - h[2]).normalize(); B.d.lerp(_v, isF ? Math.max(aimK, 0.25) : aimK).normalize(); LD[i].copy(B.d); const cc = _o.c === 3 ? white_ : c3[_o.c]; B.c.lerp(_w.set(cc.r, cc.g, cc.b), aimK); B.k = snap ? _o.k : damp(B.k, _o.k, 12, dt); const k = B.k * V.beam * (this.low ? 1.5 : 1); LC[i].copy(B.c).multiplyScalar(k * 1.25);
      let len = 20; const d = B.d; if (d.y < -0.04) { let y0 = 0, x = 0, z = 0; for (let q = 0; q < 2; q++) { len = (y0 - LP[i].y) / d.y; x = LP[i].x + d.x * len; z = LP[i].z + d.z * len; y0 = z > 23.5 || Math.hypot(x, z - 17.6) < 2.4 || Math.abs(x) < 1.5 && z > 17.6 ? STAGE : Math.abs(x) > 7 || z < 8 ? T : 0; } } if (d.z > 0.01) len = Math.min(len, (28.4 - LP[i].z) / d.z); LL[i].set(clamp(len, 2, 24), isF ? 0.075 : 0.105);
      _v.subVectors(G.camera.position, _w.set(0, 0, 0)); this.local(G.camera.position, _w); _v.set(_w.x - LP[i].x, _w.y - LP[i].y, _w.z - LP[i].z).normalize(); const look = 0.25 + 2.6 * Math.pow(Math.max(0, _v.dot(d)), 14); FK.setXYZ(i, LC[i].x * look, LC[i].y * look, LC[i].z * look);
    }
    FK.needsUpdate = true; this.local(G.camera.position, _w); CU.uEye.value.set(_w.x, _w.y, _w.z);
    // fixed lamps
    const SP = CU.uSp.value, SC = CU.uSc.value; for (let i = 0; i < LAMPS.length; i++) { const l = LAMPS[i], g = l[7], k = l[5] * (g === 'neon' ? V.power : g === 'house' ? V.house * V.power : V.power * (0.75 + 0.5 * this.pulse)); SP[i].set(l[0], l[1], l[2], l[3]); const c = LAMP_COL[i]; SC[i].set(c.r * k, c.g * k, c.b * k, l[6]); }
    // moving parts
    MAT.lantern.uniforms.uOn.value = damp(MAT.lantern.uniforms.uOn.value, run && s.D.lanterns && s.phase === 'run' ? 1 : 0, 1.6, dt); MAT.bubble.uniforms.uOn.value = damp(MAT.bubble.uniforms.uOn.value, run && s.D.bubbles && s.beat > 40 ? 1 : 0, 1.5, dt); const lz = run && s.D.lasers && s.phase === 'run' && Math.floor(s.beat / 16) % 3 !== 0 ? 0.55 + 0.45 * this.pulse : 0; MAT.laser.uniforms.uOn.value = damp(MAT.laser.uniforms.uOn.value, lz, 9, dt);
    const far = this.back && L.y < 3 && L.x < -14; S0.lanterns.visible = MAT.lantern.uniforms.uOn.value > 0.02 && !far; if (S0.mLan) S0.mLan.visible = S0.lanterns.visible; S0.bubbles.visible = MAT.bubble.uniforms.uOn.value > 0.02 && !far; S0.lasers.visible = MAT.laser.uniforms.uOn.value > 0.02 && !far; S0.beams.visible = S0.flares.visible = V.beam > 0.02 && !far; S0.jelly.visible = S0.fish.visible = S0.hallSoft.visible = S0.floor.visible = S0.hall.visible = !far; for (const c of this.crowds) c.group.visible = !far; S0.back.visible = S0.backSoft.visible = L.x < 2 || this._lights === 'out';
    for (const m of S0.mirror) if (m !== S0.mLan && m !== S0.mRib) m.visible = !this.back || L.y > 3; const refl = !this.back && !this.low, near = refl && L.x > -9 && L.x < 9 && L.z > 6; for (const [m, src, hero] of S0.copies) m.visible = hero ? near && L.y < 1.5 && src.visible && G.player.model.visible && !G.player._fpOff : refl && src.visible;
    // light of the people: the pool of interiors.js, coloured by the show
    const lt = this.room.space.light; _c.copy(c3[0]).lerp(c3[1], 0.5).lerp(new_, 0.62); const back = this.back; lt.sky = '#' + (back ? _c.set('#ffe6cc') : _c).getHexString(); lt.ground = back ? '#5a463c' : '#3a2850'; lt.intensity = back ? 1.15 * Math.max(0.08, V.power) : (0.55 * V.amb + 1.1 * V.work) * (this.low ? 1.25 : 1); lt.bloom = back ? 0.26 : 0.4; lt.exposure = 1;
    // in a number the front light hangs over the first rows and follows the artists, and a coloured one behind cuts them out of the scenery. (The strength also decides which lamps
    // of the pool are lit: these two come first)
    const key = this.lamps[0], rim = this.lamps[1]; const sky = run && s.D.carnival; key.intensity = sky ? 250 : run ? 150 : 34; /* (the carnival's moon hangs where the light would be: there it shines from over the hall) */ rim.intensity = run ? 240 : 8; if (key.w) { const w = this._wp(run ? fx * 0.5 : 0, sky ? 14.6 : run ? fz - 5.4 : 19.6, sky ? STAGE + 3 : run ? STAGE + 4.1 : 5.4); key.w.x = w.x; key.w.y = w.y; key.w.z = w.z; }
    for (const l of G.interiors.lights) { const q = l.userData.lamp; if (!q) continue; if (q === key) { l.position.copy(q.w); l.distance = sky ? 24 : q.dist; } if (q === rim) { l.color.copy(c3[0]).lerp(white_, 0.3); l.intensity *= run ? 0.55 * V.beam : V.beam; continue; } if (q.dyn) { const c = q.dyn === 'stage' ? (run && s.D.id !== 'marea' ? white_ : c3[1]) : q.dyn === 'a' ? c3[0] : q.dyn === 'b' ? c3[1] : c3[0]; l.color.copy(c); if (q.dyn === 'stage') l.color.lerp(white_, 0.55); else l.color.lerp(white_, 0.22); l.intensity *= q.dyn === 'stage' ? (run ? 1.05 : 0.55) * V.beam + V.led * 0.25 : (0.65 + 0.5 * this.pulse) * Math.max(V.beam, V.floor * 0.7); if (this.game.on && q.dyn === 'c') { l.color.copy(white_); l.intensity *= 2.6; } if (mode === 'work') l.intensity = 9; } else l.intensity *= q.back || q.up ? V.power : V.house * V.power; }
  }
  serialize() { return { best: Math.round(this.best), seen: this._been ? 1 : 0 }; }
  deserialize(o = {}) { this.best = Number.isFinite(o?.best) ? o.best : 0; this._been = !!o?.seen; }
}
const new_ = col('#b8b0d8'), white_ = col('#fff1e0');

// ================================================================================================ «Contra la corriente»: the dance game
// Bubbles rise through four currents and have to be burst at the surface, on the beat. Arrows or WASD, d-pad, stick or ABXY, or a tap
// on the current. It runs on club.beat, the clock of what is really sounding. Own DOM and styles, nothing shared with the HUD.
const ARROW = [PI, PI / 2, -PI / 2, 0], LANE_C = ['#ff5aa0', '#2de2e6', '#ffb13d', '#a77bff'], KEYS = { ArrowLeft: 0, KeyA: 0, ArrowDown: 1, KeyS: 1, ArrowUp: 2, KeyW: 2, ArrowRight: 3, KeyD: 3 }, PADS = { 14: 0, 13: 1, 12: 2, 15: 3, 2: 0, 0: 1, 3: 2, 1: 3 };
const LEVELS = [null, { name: 'Vaivén', desc: 'Una burbuja por pulso. Para calentar tobillos.', pay: 40 }, { name: 'Marejada', desc: 'Contratiempos y cambios de corriente. Se suda.', pay: 90 }, { name: 'Temporal', desc: 'Dobles, corcheas y ninguna piedad. Traiga toalla.', pay: 170 }];
const W_PERFECT = 0.075, W_GOOD = 0.135, W_OK = 0.2;                            // seconds either side
class DanceGame {
  constructor(club) {
    this.club = club; this.G = club.G; this.on = false; const G = this.G;
    this._key = (e) => { if (!this.on || G.state.phase !== 'playing') return; const l = KEYS[e.code]; if (l !== undefined) { e.preventDefault(); e.stopImmediatePropagation(); if (!e.repeat) this.press(l); } else if (['Escape', 'KeyF', 'Backspace'].includes(e.code)) { e.preventDefault(); e.stopImmediatePropagation(); this.stop(false); } else if (['KeyG', 'Space', 'KeyM', 'KeyQ', 'KeyE', 'KeyR', 'KeyT', 'KeyC', 'KeyV', 'Enter'].includes(e.code)) { e.preventDefault(); e.stopImmediatePropagation(); if (this.over) this._close(); } };
    G.cameraRig?.registerMode?.('clubDance', { when: () => this.on && this.club.inside, update: (rig, dt) => this._cam(rig, dt) });
  }
  // opts: { track, beats = 64, level 1..3 (without it he chooses), name, rival: { name, skill 0..1 }, onDone(res) }. false if it cannot start
  start(o = {}) {
    const C = this.club, G = this.G; if (this.on || !C.inside || C.show || C._lights === 'out') { if (!this.on && C.show) G.hud?.notify?.('Ahora hay un número en escena', 2000); return false; }
    if (!C.open && !o.force) { G.interiors?.say?.(null, 'Sin música y con luz de almacén no bailo. Tengo principios.'); return false; }
    if (!o.level) { G.interiors.menu('CONTRA LA CORRIENTE', C.best ? `Tu mejor marca: ${C.best} puntos` : 'Revienta las burbujas al llegar a la superficie', [1, 2, 3].map((l) => ({ label: LEVELS[l].name, desc: `${LEVELS[l].desc} Propinas de hasta ${formatMoney(LEVELS[l].pay)}.`, act: () => { G.interiors.closeMenu(); this.start({ ...o, level: l }); } }))); return true; }
    const P = G.player, level = clamp(Math.round(o.level), 1, 3), p = C.local(P.position), x = clamp(p.x, -2.2, 2.2), z = clamp(p.z, 10.6, 13.2), w = C.at(x, z, 0, PI); P.teleport(w.x, w.y, w.z, w.heading);
    if (o.track && o.track !== C.resident) { C.resident = o.track; G.audio?.setClubTrack?.(o.track); }
    this.on = true; this.over = 0; this.o = o; this.level = level; this.n = o.beats || 64; this.b0 = Math.ceil((C.beat + 6) / 4) * 4; this.notes = this._chart(level, this.n, (o.seed ?? Math.floor(C.beat)) * 7 + level); this.max = this.notes.length * 100; this.score = 0; this.pts = 0; this.combo = 0; this.top = 0; this.hits = [0, 0, 0, 0]; this.fx = []; this.flash = [0, 0, 0, 0]; this.word = null; this.move = 'step'; this.moveB = 0; this.amp = 0.7; this.rs = 0; this._ms = performance.now(); this._stick = -1; this._yaw = 0; this._pf = -1; this.ended = false;
    G.state.uiOpen = true; G.input?.unlock?.(); G.input?.clearBuffer?.(); document.body.classList.add('sr-dancing'); this._dom(); addEventListener('keydown', this._key, true); G.events.emit('club:dance', { level, track: C.resident }); return true;
  }
  _chart(level, beats, seed) {
    const R = makeRng(seed + 17), L = []; let last = 1, prev = 2; const put = (b, n) => { L.push({ b, l: n, s: 0 }); prev = last; last = n; };
    const next = () => { let n; do n = R.int(0, 3); while (n === last && R.chance(0.75) || n === last && n === prev); return n; };
    for (let bar = 0; bar < beats / 4; bar++) { const ph = bar % 8, calm = ph === 7, b = bar * 4; if (level === 1) { for (const q of calm ? [0, 2] : bar < 2 ? [0, 2] : [0, 1, 2, 3]) if (q % 2 === 0 || R.chance(0.72)) put(b + q, next()); } else { const pats = level === 2 ? [[0, 1, 2, 3], [0, 1, 1.5, 2, 3], [0, 0.5, 1, 2, 3], [0, 1, 2, 2.5, 3], [0, 1.5, 2, 3, 3.5]] : [[0, 0.5, 1, 1.5, 2, 3], [0, 1, 1.5, 2, 2.5, 3], [0, 0.5, 1, 2, 2.5, 3, 3.5], [0, 0.75, 1.5, 2, 2.75, 3.5], [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5]]; const p = calm ? [0, 1, 2] : R.pick(pats); for (const q of p) { put(b + q, next()); if (level === 3 && q === 0 && ph % 2 === 0 || level === 2 && q === 0 && ph === 4) L.push({ b: b + q, l: (last + (R.chance(0.5) ? 1 : 3)) % 4, s: 0 }); } } }
    return L.sort((a, b2) => a.b - b2.b);
  }
  _dom() {
    if (!document.getElementById('sr-dance-css')) { const s = document.createElement('style'); s.id = 'sr-dance-css'; s.textContent = `#sr-dance{position:fixed;z-index:8;right:max(3vw,env(safe-area-inset-right));top:50%;transform:translateY(-50%);width:min(400px,44vw);height:min(88vh,640px);touch-action:none;user-select:none;-webkit-user-select:none;font-family:"Barlow Condensed","Arial Narrow",Arial,sans-serif}#sr-dance canvas{position:absolute;inset:0;width:100%;height:100%;display:block;border-radius:22px}#sr-dance .x{position:absolute;left:-58px;top:2px;width:46px;height:46px;border-radius:50%;border:2px solid #7df3f5;background:#0a0714e6;color:#fff;font:700 22px/1 inherit;font-family:inherit;pointer-events:auto;cursor:pointer}#sr-dance-top{position:fixed;z-index:8;left:max(3vw,env(safe-area-inset-left));top:max(3vh,env(safe-area-inset-top));color:#fff;font-family:"Barlow Condensed","Arial Narrow",Arial,sans-serif;pointer-events:none;text-shadow:0 2px 8px #000b}#sr-dance-top h3{margin:0;font:400 clamp(24px,3.4vw,40px)/1 Anton,Impact,"Arial Black",sans-serif;letter-spacing:.03em;color:#ff6aa8}#sr-dance-top p{margin:4px 0 0;font-weight:600;font-size:clamp(14px,1.5vw,19px);color:#c9f6f7}#sr-dance-top .pt{font:400 clamp(34px,5vw,60px)/1.05 Anton,Impact,"Arial Black",sans-serif;color:#fff;margin-top:8px}#sr-dance-top .rv{font-weight:700;font-size:clamp(15px,1.6vw,20px);color:#ffd98a}body.sr-dancing #hud,body.sr-dancing #touch,body.sr-dancing #touch-top{opacity:0!important;visibility:hidden}body:not([data-phase=playing]) #sr-dance,body:not([data-phase=playing]) #sr-dance-top{visibility:hidden}@media (orientation:portrait){#sr-dance{right:3vw;left:3vw;width:auto;top:auto;bottom:max(10px,env(safe-area-inset-bottom));transform:none;height:62vh}#sr-dance .x{left:auto;right:0;top:-56px}}`; document.head.append(s); }
    this.el?.remove(); this.hud?.remove(); const el = this.el = document.createElement('div'); el.id = 'sr-dance'; el.innerHTML = '<canvas></canvas><button class="x" type="button" aria-label="Dejar de bailar">✕</button>'; const cv = this.cv = el.querySelector('canvas'); this.cx = cv.getContext('2d'); el.querySelector('.x').addEventListener('click', (e) => { e.stopPropagation(); this.over ? this._close() : this.stop(false); });
    cv.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); if (this.over) { if (performance.now() - this.over > 900) this._close(); return; } const r = cv.getBoundingClientRect(); this.press(clamp(Math.floor((e.clientX - r.left - r.width * 0.05) / (r.width * 0.9) * 4), 0, 3)); }); el.addEventListener('contextmenu', (e) => e.preventDefault());
    const h = this.hud = document.createElement('div'); h.id = 'sr-dance-top'; const t = TRACKS.find((q) => q.id === this.club.resident), dev = this.G.input?.device; h.innerHTML = `<h3></h3><p></p><div class="pt">0</div><div class="rv"></div>`; h.querySelector('h3').textContent = this.o.name || LEVELS[this.level].name.toUpperCase(); h.querySelector('p').textContent = `${t ? t.name : 'Marea alta'} · ${dev === 'touch' ? 'toca cada corriente' : dev === 'pad' ? 'cruceta, stick o A B X Y' : 'flechas o WASD · Esc para salir'}`; this.ptEl = h.querySelector('.pt'); this.rvEl = h.querySelector('.rv'); document.body.append(el, h);
  }
  now() { const C = this.club; return C.beat + Math.min(0.05, Math.max(0, (performance.now() - this._ms) / 1000)) * C.bpm / 60; }
  press(l) {
    if (!this.on || this.over || this.G.state.phase !== 'playing') return; const spb = 60 / this.club.bpm, t = this.now() - this.b0; this.flash[l] = 1; let best = null, bd = 0.26; for (const n of this.notes) { if (n.s || n.l !== l) continue; const d = Math.abs(n.b - t) * spb; if (d < bd) { bd = d; best = n; } if (n.b - t > 1) break; }
    if (!best) { if (t > -1) this.combo = Math.max(0, this.combo - 4); return; }
    const q = bd < W_PERFECT ? 0 : bd < W_GOOD ? 1 : bd < W_OK ? 2 : 3; best.s = 2; this.hits[q]++; if (q === 3) { this._miss('Pronto'); return; } this.combo++; this.top = Math.max(this.top, this.combo); const v = [100, 70, 40][q]; this.pts += v; this.score += Math.round(v * (1 + Math.min(this.combo, 40) / 40)); this.word = { s: ['¡CLAVADA!', 'BIEN', 'JUSTA'][q], c: ['#fff3c4', '#7df3f5', '#c9b8e8'][q], t: 1 };
    this.fx.push({ l, t: 0, q }); this.move = ['disco', 'house', 'up', 'step'][l]; if (this.combo && this.combo % 16 === 0) { this.move = 'spin'; this.moveB = this.club.beat; this.G.audio?.play?.('cheer', { volume: 0.35 }); this.word = { s: `RACHA DE ${this.combo}`, c: '#ffb13d', t: 1.6 }; } this.amp = Math.min(1.1, this.amp + 0.04);
  }
  _miss(s = 'SE ESCAPÓ') { this.combo = 0; this.amp = Math.max(0.45, this.amp - 0.09); this.word = { s, c: '#ff7a7a', t: 0.8 }; }
  update(dt) {
    if (!this.on) return; const G = this.G, C = this.club, In = G.input; if (!C.inside || !['playing', 'paused', 'map'].includes(G.state.phase) || G.player.alive === false) { this.stop(true); return; } if (G.state.phase !== 'playing') return; this._ms = performance.now();
    // pad: d-pad and buttons once per rendered frame, the stick by its own edges (it must not repeat)
    if (In && this._pf !== In._frame) { this._pf = In._frame; if (In.padMenu?.size) for (const b of In.padMenu) { if (this.over) { if (performance.now() - this.over > 900) { this._close(); return; } } else if (b === 8) { this.stop(false); return; } else if (PADS[b] !== undefined) this.press(PADS[b]); } const a = In.padRaw?.axes; if (a) { const x = a[0] || 0, y = a[1] || 0, m = Math.max(Math.abs(x), Math.abs(y)), s = m < 0.45 ? -1 : m < 0.62 && this._stick < 0 ? -1 : Math.abs(x) > Math.abs(y) ? (x < 0 ? 0 : 3) : y < 0 ? 2 : 1; if (s !== this._stick) { this._stick = s; if (s >= 0 && !this.over) this.press(s); } } }
    const t = C.beat - this.b0, spb = 60 / C.bpm; for (const n of this.notes) { if (n.b > t) break; if (!n.s && (t - n.b) * spb > W_OK) { n.s = 1; this.hits[3]++; this._miss(); } }
    const rv = this.o.rival; if (rv && t > 0 && t < this.n) this.rs = Math.round(this.notes.length * 150 * (rv.skill ?? 0.6) * smoothstep(0, 1, Math.min(1, t / this.n) * 0.98 + 0.01) * (0.97 + 0.03 * Math.sin(t))); if (!this.ended && t > this.n + 2) this._finish();
    const sp = this.move === 'spin' && C.beat - this.moveB < 4; if (this.move === 'spin' && !sp) this.move = 'step'; C._hero(this.over ? (this.res?.pct > 0.5 ? 'clap' : 'step') : this.move, sp ? C.beat - this.moveB : C.beat, this.amp); this._draw(dt, t);
  }
  _finish() {
    this.ended = true; const C = this.club, pct = this.max ? this.pts / this.max : 0, tips = this.o.noTips ? 0 : Math.round(LEVELS[this.level].pay * Math.pow(pct, 1.6) / 5) * 5, win = this.o.rival ? this.score > this.rs : undefined; this.res = { score: this.score, max: this.max, pct, combo: this.top, level: this.level, tips, win, hits: this.hits.slice(), cancelled: false, record: this.score > C.best }; if (this.score > C.best) C.best = this.score; if (tips) this.G.state.money += tips; this.over = performance.now(); this.G.audio?.play?.('cheer', { volume: 0.4 + pct * 0.6 }); if (tips) this.G.audio?.play?.('cash', { volume: 0.7 });
  }
  _close() { const r = this.res, o = this.o; this._teardown(); this.G.events.emit('club:danceEnd', r); if (o.onDone) try { o.onDone(r); } catch (e) { console.error('[club dance]', e); } else this.G.interiors?.say?.(null, r.pct > 0.92 ? 'Que alguien llame a mi madre. O a un médico. He bailado perfecto.' : r.pct > 0.6 ? 'No ha estado mal. La medusa ha asentido.' : 'He luchado contra el suelo. Ha ganado el suelo.'); }
  stop(silent = false) { if (!this.on) return; if (this.over && !silent) { this._close(); return; } const o = this.o, res = { score: this.score, max: this.max, pct: this.max ? this.pts / this.max : 0, combo: this.top, level: this.level, tips: 0, cancelled: true }; this._teardown(); this.G.events.emit('club:danceEnd', res); if (o.onDone) try { o.onDone(res); } catch (e) { console.error('[club dance]', e); } else if (!silent) this.G.interiors?.say?.(null, 'Me retiro en lo más bajo.'); }
  _teardown() { this.on = false; this.over = 0; this.G.state.uiOpen = false; removeEventListener('keydown', this._key, true); this.el?.remove(); this.hud?.remove(); this.el = this.hud = null; document.body.classList.remove('sr-dancing'); this.G.input?.clearBuffer?.(); }
  _cam(rig, dt) { const C = this.club, cam = this.G.camera, p = C.local(this.G.player.position, this._p || (this._p = {})); this._yaw += dt; const a = PI + Math.sin(this._yaw * 0.16) * 0.42, d = 3.9, x = clamp(p.x + Math.sin(a) * d - 0.2, -9, 9), z = Math.max(5.6, p.z + Math.cos(a) * d), w = C._wp(x, z, 1.25 + 0.25 * Math.sin(this._yaw * 0.21)), side = innerWidth > innerHeight ? 0.95 : 0; cam.position.set(w.x, w.y, w.z); const k = C._wp(p.x - Math.cos(a) * -side, p.z, 1.45); cam.lookAt(k.x, k.y, k.z); rig.fov = damp(rig.fov, 58, 5, dt); rig.yaw = Math.atan2(k.x - w.x, k.z - w.z); }
  _draw(dt, t) {
    const cv = this.cv, x = this.cx, r = cv.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1), W = Math.max(60, Math.round(r.width * dpr)), H2 = Math.max(60, Math.round(r.height * dpr)); if (cv.width !== W || cv.height !== H2) { cv.width = W; cv.height = H2; }
    const m = W * 0.05, lw = (W - 2 * m) / 4, top = H2 * 0.15, bot = H2 * 0.965, R = Math.min(lw * 0.36, H2 * 0.062), ahead = this.level === 1 ? 4 : 3.4, pu = this.club.pulse; x.clearRect(0, 0, W, H2); x.save(); x.beginPath(); x.roundRect?.(0, 0, W, H2, 22 * dpr); x.clip();
    const g = this._g && this._gh === H2 ? this._g : (this._gh = H2, this._g = (() => { const q = x.createLinearGradient(0, 0, 0, H2); q.addColorStop(0, 'rgba(20,8,34,.88)'); q.addColorStop(0.16, 'rgba(12,42,66,.84)'); q.addColorStop(1, 'rgba(4,8,24,.92)'); return q; })()); x.fillStyle = g; x.fillRect(0, 0, W, H2);
    for (let l = 0; l < 4; l++) { const cx = m + (l + 0.5) * lw; x.globalAlpha = 0.06 + 0.22 * this.flash[l]; x.fillStyle = LANE_C[l]; x.fillRect(cx - lw * 0.44, top, lw * 0.88, bot - top); x.globalAlpha = 0.3; x.strokeStyle = LANE_C[l]; x.lineWidth = 1.5 * dpr; x.beginPath(); for (let y = top; y <= bot; y += H2 * 0.03) x.lineTo(cx + Math.sin(y / H2 * 14 + t * 0.8 + l) * lw * 0.05, y); x.stroke(); x.globalAlpha = 1; this.flash[l] = Math.max(0, this.flash[l] - dt * 5); }
    // the surface: a wave with a ring for each current
    x.strokeStyle = '#d8fbff'; x.lineWidth = (2 + pu * 2.5) * dpr; x.beginPath(); for (let q = 0; q <= 40; q++) x.lineTo(q / 40 * W, top + Math.sin(q * 0.7 + t * 1.57) * H2 * 0.006); x.stroke(); for (let l = 0; l < 4; l++) { const cx = m + (l + 0.5) * lw; x.lineWidth = 3 * dpr; x.strokeStyle = LANE_C[l]; x.beginPath(); x.arc(cx, top, R * (1.04 + 0.08 * pu + 0.14 * this.flash[l]), 0, 7); x.stroke(); this._arrow(x, cx, top, R * 0.5, l, 'rgba(255,255,255,.55)'); }
    for (const n of this.notes) { const d = n.b - t; if (d > ahead) break; if (n.s === 2 || d < -1.2) continue; const cx = m + (n.l + 0.5) * lw + Math.sin(d * 2.1 + n.b) * lw * 0.045 * clamp(d, 0, 1), y = top + d / ahead * (bot - top), a = n.s === 1 ? 0.25 : clamp((ahead - d) * 2, 0, 1); x.globalAlpha = a; const c = LANE_C[n.l]; x.fillStyle = c; x.globalAlpha = a * 0.34; x.beginPath(); x.arc(cx, y, R, 0, 7); x.fill(); x.globalAlpha = a; x.strokeStyle = c; x.lineWidth = 3 * dpr; x.beginPath(); x.arc(cx, y, R, 0, 7); x.stroke(); x.fillStyle = 'rgba(255,255,255,.85)'; x.beginPath(); x.ellipse(cx - R * 0.42, y - R * 0.45, R * 0.2, R * 0.12, -0.7, 0, 7); x.fill(); this._arrow(x, cx, y, R * 0.52, n.l, '#fff'); } x.globalAlpha = 1;
    for (let i = this.fx.length - 1; i >= 0; i--) { const f = this.fx[i]; f.t += dt * 2.6; if (f.t >= 1) { this.fx.splice(i, 1); continue; } const cx = m + (f.l + 0.5) * lw; x.globalAlpha = 1 - f.t; x.strokeStyle = f.q ? LANE_C[f.l] : '#fff3c4'; x.lineWidth = 3 * dpr; x.beginPath(); x.arc(cx, top, R * (1 + f.t * 1.1), 0, 7); x.stroke(); for (let q = 0; q < 7; q++) { const a = q / 7 * TAU + f.l; x.beginPath(); x.arc(cx + Math.cos(a) * R * (0.9 + f.t * 1.5), top + Math.sin(a) * R * (0.9 + f.t * 1.5), R * 0.12 * (1 - f.t), 0, 7); x.stroke(); } } x.globalAlpha = 1;
    const F = 'Anton,Impact,"Arial Black",sans-serif', tx = (s, y, px, c, al = 1) => { x.globalAlpha = al; x.font = `400 ${Math.round(px)}px ${F}`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineWidth = px * 0.16; x.strokeStyle = 'rgba(8,4,16,.85)'; x.lineJoin = 'round'; x.strokeText(s, W / 2, y, W * 0.92); x.fillStyle = c; x.fillText(s, W / 2, y, W * 0.92); x.globalAlpha = 1; };
    if (this.word && !this.over) { tx(this.word.s, H2 * 0.36, W * 0.12 * (1 + Math.max(0, this.word.t - 0.85) * 0.8), this.word.c, clamp(this.word.t * 1.6, 0, 1)); this.word.t -= dt * 1.5; if (this.word.t <= 0) this.word = null; } if (this.combo > 3 && !this.over) tx('x' + this.combo, H2 * 0.45, W * 0.1, '#ffffff', 0.85); if (t < 0) tx(t < -4 ? 'AL RITMO' : String(Math.ceil(-t)), H2 * 0.5, W * (t < -4 ? 0.15 : 0.32 * (1 + 0.25 * pu)), '#ffd98a');
    if (this.over) { const q = this.res; x.fillStyle = 'rgba(8,4,18,.82)'; x.fillRect(0, H2 * 0.2, W, H2 * 0.6); tx(q.win === undefined ? (q.pct > 0.92 ? '¡PLEAMAR!' : q.pct > 0.7 ? '¡BUENA MAR!' : q.pct > 0.45 ? 'MAR RIZADA' : 'NAUFRAGIO') : q.win ? '¡GANAS!' : 'PIERDES', H2 * 0.29, W * 0.15, q.pct > 0.45 && q.win !== false ? '#ffd98a' : '#ff9a9a'); tx(`${q.score} puntos`, H2 * 0.4, W * 0.105, '#fff'); tx(`${Math.round(q.pct * 100)} % · racha ${q.combo}`, H2 * 0.485, W * 0.065, '#7df3f5'); tx(q.tips ? `Propinas ${formatMoney(q.tips)}` : 'Sin propinas', H2 * 0.57, W * 0.085, '#8dffb0'); if (q.record) tx('Récord personal', H2 * 0.645, W * 0.06, '#ff8ab8'); tx(this.G.input?.device === 'touch' ? 'Toca para seguir' : 'Pulsa G o A', H2 * 0.73, W * 0.055, '#c9b8e8', 0.6 + 0.4 * pu); }
    x.restore(); const s = String(this.score); if (this.ptEl._s !== s) { this.ptEl._s = s; this.ptEl.textContent = s; } if (this.o.rival) { const q = `${this.o.rival.name}: ${this.rs}`; if (this.rvEl._s !== q) { this.rvEl._s = q; this.rvEl.textContent = q; } }
  }
  _arrow(x, cx, cy, r, l, c) { x.save(); x.translate(cx, cy); x.rotate(ARROW[l]); x.fillStyle = c; x.beginPath(); x.moveTo(r, 0); x.lineTo(-r * 0.1, -r * 0.9); x.lineTo(-r * 0.1, -r * 0.35); x.lineTo(-r * 0.95, -r * 0.35); x.lineTo(-r * 0.95, r * 0.35); x.lineTo(-r * 0.1, r * 0.35); x.lineTo(-r * 0.1, r * 0.9); x.closePath(); x.fill(); x.restore(); }
}

// ================================================================================================ the front: nine metres of neon, the marquee, the rope and the queue
const FRONT_VS = `attribute vec4 aC, aM; attribute vec2 aU; varying vec4 vC, vM; varying vec2 vU; varying vec3 vN, vP; void main() { vC = aC; vM = aM; vU = aU; vN = normalize( mat3( modelMatrix ) * normal ); vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }`;
const FRONT_FS = `uniform float uB, uPulse, uNight, uOnF, uT; uniform sampler2D uAtlas; varying vec4 vC, vM; varying vec2 vU; varying vec3 vN, vP;
void main() { float k = floor( vM.x + 0.5 ), ch = floor( vM.w + 0.5 ); vec3 alb = vC.rgb, n = normalize( vN ); if ( k == 8.0 ) alb *= texture2D( uAtlas, vU ).rgb;
  if ( k == 20.0 ) { float d = clamp( 1.0 - length( vU ), 0.0, 1.0 ); gl_FragColor = vec4( alb * d * d * vM.z * uNight * uOnF * ( 0.65 + 0.5 * uPulse ), 0.0 ); }
  else { vec3 day = vec3( 1.0, 0.95, 0.88 ) * ( 0.42 + 0.5 * max( 0.0, dot( n, normalize( vec3( 0.55, 0.7, 0.35 ) ) ) ) + 0.12 * n.y ), night = vec3( 0.10, 0.075, 0.14 ) + vec3( 0.5, 0.12, 0.3 ) * uOnF * ( 0.25 + 0.2 * uPulse ) * ( 0.5 + 0.5 * n.y ); vec3 c = alb * mix( day, night, uNight );
    if ( vM.z > 0.0 ) { float g = vM.z; if ( ch < 0.5 ) g *= 1.0; else if ( ch < 1.5 ) g *= 0.6 + 0.7 * uPulse; else { float on = pow( max( 0.0, 1.0 - fract( ( uB - vM.y ) / 8.0 ) ), 4.0 ), run = pow( max( 0.0, 1.0 - fract( uB * 0.5 - vU.x * 1.1 ) ), 5.0 ); g *= 0.4 + 1.3 * on + 0.55 * run; } vec3 glow = alb * g * uOnF * mix( 0.35, 1.0, uNight ); c = k == 8.0 ? c * 0.35 + glow : c * mix( 0.75, 0.25, uOnF * uNight ) + glow; }
    gl_FragColor = vec4( c, 1.0 ); }` + GL_OUT + '}';
class Front {
  constructor(club) {
    this.club = club; this.G = club.G; const D = CLUB.door, low = club.low, sg = low ? 5 : 7, K = new Mesher(0), F = new Mesher(0); this.peds = []; this.doormen = []; this.t = 0;
    this.u = { uB: CU.uB, uPulse: CU.uPulse, uT: CU.uT, uAtlas: CU.uAtlas, uNight: { value: 0 }, uOnF: { value: 0 } }; const g = this.group = new THREE.Group(); g.name = 'club-front'; g.position.set(D.x, 0, D.z); g.rotation.y = PI / 2; // local +z = the street, local x = -(z - 678)
    const N = (c, gl, ch = 0, r = 0) => ({ c: col(c), k: 0, r, g: gl, ch }), tube = (P, r, s, sm) => K.tube(P, r, s, { seg: sg, smooth: sm });
    // bell: double outline, ribs, scalloped rim, a heart
    const bellP = (w, h, y0, z) => { const P = []; for (let i = 0; i <= 14; i++) { const a = PI * i / 14; P.push([Math.cos(a) * w * (1 + 0.04 * Math.sin(a * 2) * Math.sign(Math.cos(a))), y0 + Math.pow(Math.sin(a), 0.82) * h, z]); } return P; };
    tube(bellP(4.25, 4.5, 9.8, 0.34), 0.085, N('#ff3d8b', 3.4, 1), 44); tube(bellP(3.85, 4.1, 9.8, 0.3), 0.05, N('#ff8ac0', 2.6, 1), 40); for (const w of [2.6, 1.25]) tube(bellP(w, 4.0, 9.7, 0.3), 0.045, N('#ff3d8b', 2.4, 1), 34); tube([[0, 9.6, 0.3], [0, 11.0, 0.3]], 0.04, N('#ff3d8b', 2.4, 1)); tube([[0, 12.6, 0.3], [0, 13.75, 0.3]], 0.04, N('#ff3d8b', 2.4, 1));
    { const P = []; for (let i = 0; i <= 48; i++) { const t = i / 48; P.push([lerp(-4.25, 4.25, t), 9.72 - Math.abs(Math.sin(t * PI * 8)) * 0.42, 0.36]); } tube(P, 0.07, N('#ff3d8b', 3.2, 1)); } K.at(0, 11.8, 0.34, 0, () => { const P = []; for (let i = 0; i <= 24; i++) { const a = i / 24 * TAU; P.push([Math.sin(a) * (0.52 + 0.1 * Math.cos(a * 5)), Math.cos(a) * (0.62 + 0.1 * Math.cos(a * 5)), 0]); } tube(P, 0.07, N('#ffb13d', 3.6, 1)); K.ball(0, 0, 0, 0.24, N('#ffc46a', 2.6, 1), { seg: 12 }); });
    // eight tentacles down the wall and out over the pavement as a canopy
    for (let i = 0; i < 8; i++) { const u = (i - 3.5) / 3.5, x = u * 3.75, P = [[x, 9.4, 0.36], [x * 1.02 + 0.3 * Math.sin(i * 1.7), 8.2, 0.42], [x * 0.98 - 0.32 * Math.sin(i * 1.7 + 0.5), 6.9, 0.4], [x * 1.0 + 0.2 * Math.sin(i), 5.75, 0.55], [x * 1.0, 5.1, 1.25], [x * 1.0 + 0.12 * Math.sin(i * 2), 4.85, 2.6], [x * 1.02, 4.95, 3.9], [x * 1.05, 5.45, 4.7], [x * 1.09 + 0.15 * u, 5.95, 4.55], [x * 1.1 + 0.2 * u, 5.95, 4.15]]; tube(P, 0.062, N('#2de2e6', 3.3, 2, i), low ? 34 : 56); tube(P.slice(0, 7).map((q) => [q[0] + 0.17, q[1] + 0.02, q[2] - 0.05]), 0.028, N('#ff8ac0', 2.0, 2, i), low ? 22 : 34); }
    // marquee on two posts
    K.box(0, 3.55, 4.75, 7.9, 1.42, 0.26, S('#0d0916', 0, 0.4), { skip: '' }); K.pic('logo', 0, 4.27, 4.89, 7.4, 1.26, { c: col('#ffffff'), k: 8, r: 0, g: 1.7, ch: 0 }); K.at(0, 0, 0, PI, () => K.pic('logo', 0, 4.27, -4.61, 7.4, 1.26, { c: col('#ffffff'), k: 8, r: 0, g: 1.4, ch: 0 })); for (let i = 0; i <= 26; i++) for (const y of [3.5, 5.03]) K.ball(-3.9 + i * 0.3, y, 4.86, 0.05, { c: col('#ffe0a0'), k: 0, r: i % 8, g: 2.6, ch: 2 }, { seg: 6 });
    for (const s of [-1, 1]) { K.cyl(s * 3.55, 0, 4.75, 0.11, 3.6, S('#c79a4e'), { seg: 10, cap: false }); K.cyl(s * 3.55, 0, 4.75, 0.22, 0.3, S('#c79a4e'), { seg: 12 }); }
    // carpet, rope, posts
    K.quad([-1.5, 0.035, 9.2], [1.5, 0.035, 9.2], [1.5, 0.035, 0.15], [-1.5, 0.035, 0.15], S('#7a1038')); for (const s of [-1, 1]) K.box(s * 1.56, 0.02, 4.7, 0.07, 0.035, 9.0, N('#ff3d8b', 2.2, 1)); const post = (x, z) => { K.cyl(x, 0, z, 0.15, 0.035, S('#c79a4e'), { seg: 12 }); K.cyl(x, 0, z, 0.028, 0.95, S('#c79a4e'), { seg: 8, cap: false }); K.ball(x, 0.98, z, 0.05, S('#e0b868'), { seg: 8 }); }, rope = (a, b) => K.tube([a, [(a[0] + b[0]) / 2, Math.min(a[1], b[1]) - 0.24, (a[2] + b[2]) / 2], b], 0.026, S('#a01838'), { seg: 5, smooth: 8 }); for (let i = 0; i < 6; i++) { const x = -2.4 - i * 1.9; post(x, 2.65); if (i) rope([x, 0.9, 2.65], [x + 1.9, 0.9, 2.65]); } for (const z of [2.6, 4.4, 6.2]) { post(2.1, z); if (z > 2.6) rope([2.1, 0.9, z], [2.1, 0.9, z - 1.8]); }
    const q = (a, b, c, d, cc, gl) => F.quad(a, b, c, d, { c: col(cc), k: 20, r: 0, g: gl, ch: 0 }, [-1, -1, 1, 1]); q([-9, 4.6, 0.12], [9, 4.6, 0.12], [9, 17.5, 0.12], [-9, 17.5, 0.12], '#ff2f80', 0.30); q([-7.5, 0.045, 10.5], [7.5, 0.045, 10.5], [7.5, 0.045, 0.1], [-7.5, 0.045, 0.1], '#ff4a94', 0.34); q([-5.5, 1.6, 4.96], [5.5, 1.6, 4.96], [5.5, 6.9, 4.96], [-5.5, 6.9, 4.96], '#ff5aa0', 0.13);
    const m = new THREE.ShaderMaterial({ name: 'club-front', uniforms: this.u, vertexShader: FRONT_VS, fragmentShader: FRONT_FS }), h = new THREE.ShaderMaterial({ name: 'club-halo', uniforms: this.u, vertexShader: FRONT_VS, fragmentShader: FRONT_FS, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor }); g.add(new THREE.Mesh(K.geometry(), m), this.halo = new THREE.Mesh(F.geometry(), h)); this.halo.renderOrder = 3; g.updateMatrixWorld(true); g.traverse((o) => { o.matrixAutoUpdate = false; }); this.G.scene.add(g);
    this.G.world?.addColliders?.([-1, 1].map((s) => ({ minX: D.x + 4.55, maxX: D.x + 4.95, minZ: D.z + s * 3.55 - 0.2, maxZ: D.z + s * 3.55 + 0.2, y0: 0, h: 3.6, walk: false, tag: 'club' })));
    const at = (x, z, hd) => ({ x: D.x + z, y: 0, z: D.z - x, heading: hd + PI / 2 }); this.at = at;
    this.places = { doorL: at(2.35, 1.5, 0), doorR: at(-2.35, 1.5, 0), stop: at(-1.0, 3.6, PI), check: at(0, 2.6, 0), queue: Array.from({ length: 8 }, (_, i) => at(-3.5 - i * 1.1, 1.75, PI / 2)), leave: at(-9, 8.6, PI), inside: at(0, 0.6, PI), fight: [at(-3, 6.4, PI), at(0, 7.4, PI), at(3, 6.4, PI), at(5.4, 7.4, PI), at(-5.4, 7.4, PI)], car: at(0, 14.5, PI / 2) };
  }
  update(dt, inside) {
    const G = this.G, P = G.player, sp = G.world?.space, C = this.club, d = P ? Math.hypot(P.position.x - CLUB.door.x, P.position.z - CLUB.door.z) : 1e9, cam = G.camera.position, dc = Math.hypot(cam.x - CLUB.door.x, cam.z - CLUB.door.z); this.group.visible = !sp && dc < 420; if (sp || inside) { if (this.peds.length || this.doormen.length) this._clear(); return; }
    const h = G.time.hour, night = G.world?.nightFactor ?? (h > 20 || h < 6 ? 1 : 0); this.u.uNight.value = clamp(night, 0, 1); this.u.uOnF.value = damp(this.u.uOnF.value, C.open && C._lights !== 'out' ? 1 : night > 0.3 ? 0.55 : 0, 1.4, dt);
    if ((this.t -= dt) > 0) return; this.t = 0.5; const N = G.npcs, near = d < 90 && (P.position.y || 0) < 60 && ['playing', 'cutscene'].includes(G.state.phase); if (!N?.spawnPed) return;
    const wantD = near && C.open && C._doorOn && !((G.police?.wanted || 0) > 3), wantQ = near && C.open && C._queueOn; if (d > 115 || !C.open) { this._clear(); return; }
    if (wantD && !this.doormen.length) for (const [p, fem] of [[this.places.doorL, false], [this.places.doorR, true]]) { const q = this._ped(p, 'bouncer', 'bouncer', { female: fem, print: 'suit' }); if (q) this.doormen.push(q); } if (!wantD && this.doormen.length && !C._doorOn) for (const p of this.doormen.splice(0)) N.remove(p);
    if (wantQ && !this.peds.length && !this._qd) { this._qd = true; const n = C.low ? 4 : 6; for (let i = 0; i < n; i++) { const p = this.places.queue[i], q = this._ped({ ...p, heading: p.heading + (Math.random() - 0.5) * 0.7 }, 'party', i % 3 === 1 ? 'chat' : 'queue'); if (q) this.peds.push(q); } } if (!C._queueOn && this.peds.length) { for (const p of this.peds.splice(0)) N.remove(p); this._qd = false; }
    if (this.doormen.length && d < 5 && !G.missions?.run && !(this.said > G.time.t) && this.doormen[0].alive && this.doormen[0].state === 'idle') { this.said = G.time.t + 240; G.hud?.subtitle?.('Portero', pickOf(['Pasa. La chaqueta del taller siempre entra. No preguntes por qué.', 'Buenas. Dentro se baila, se bebe y se respeta al pulpo. A la medusa. A todos.', 'Tú no haces cola. Órdenes de arriba. Muy de arriba: tiene un despacho con ventana.']), 3400, { priority: -1 }); }
  }
  _ped(p, arch, idle, look) { const N = this.G.npcs; let L; try { L = N.makeLook(arch, look || null); } catch (e) { L = undefined; } if (L) L.bag = false; const q = N.spawnPed(p.x, p.z, { arch, look: L, heading: p.heading, persistent: true, idle }); if (q) { q.heading = p.heading; } return q; }
  _clear() { const N = this.G.npcs; for (const L of [this.peds, this.doormen]) for (const p of L.splice(0)) if (!p.removed) N?.remove?.(p); this._qd = false; }
}
