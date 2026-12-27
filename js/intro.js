// SOL ROJO, Puerto Palmera. G.intro: the opening of "Línea Roja" and the guide of the first minutes. Contract: DESIGN-V4.md, section 12.
//
// hud._startGame calls start() for a new game; if it returns true, hud skips its own opening.
// While `active` is true: story markers do not trigger, extras do not start, and resuming from pause returns to 'cutscene'.
//
// The film: a ship's engine room at three in the morning (Gael, a screwdriver and a cylinder that lies), a parcel, a piston with a mark; the fire of six
// years ago, seen only in what reflects it; dawn, the ferry under the bridge, three people who hear its horn, the quay, three lines, the title.
// It is one table of shots (SHOTS) on simulated time, so it pauses with the game and ends in the same place at any frame rate. A shot places its own
// actors in enter(), moves the lens in update() and takes its people away in leave(); what lasts longer lives in this.S and this.set.
//
// The sets are made when the film starts and destroyed when it ends: the engine room and the fire live in a pocket of their own (world.setSpace, 1000 m up,
// nothing of the city is drawn meanwhile), the ferry and the crane of the tow truck in the bay. There is one way out, _restore(), used by the last shot, by
// skipping and by abort(): sets, lights, textures, colliders, actors and sounds gone, Gael on foot at world.spawn, no lens, no music.
//
// The lens is a camera mode of cameraRig ('intro'): exact positions without smoothing, a near plane and a tilt of its own.
//
// First minutes (the guide): GUIDE is a list of hints { id, when(), text(), times, ms, wait }. One at a time, only what the player has not done by
// himself, never during a job. Saved in `intro.guide` (list of finished ids); without that field (old saves) there is no guide.
import * as THREE from 'three';
import * as ENGINES from './engines.js';
import { clamp, lerp, damp, smoothstep, wrapAngle, TAU } from './util.js';

const HP = Math.PI / 2, START_HOUR = 9.1, SKIP_FROM = 0.6, hyp = Math.hypot, sin = Math.sin, cos = Math.cos;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const ease = (k) => smoothstep(0, 1, k), seg = (t, a, b) => smoothstep(a, b, t), pulse = (t, a, w) => { const k = (t - a) / w; return k <= 0 || k >= 1 ? 0 : sin(k * Math.PI); };
const HULL = '#0e1b20', LIME = '#f6efe0', BRASS = '#e9b44c', RED = '#f2402f', SEA = -0.6;

// ================================================================================================ the forge: triangles with colour and surface per vertex
// aMat = roughness, metalness, kind, occlusion · kind 0 painted or bare metal, 1 open grating, 2 chequer plate, 3 lamp (roughness = strength), 4 cloth, paper, rope
const _c = new THREE.Color();
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], crs = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const nrm = (a) => { const l = hyp(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, mad = (a, b, k) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const frame = (d) => { const w = nrm(d), u = nrm(Math.abs(w[1]) > 0.92 ? crs([1, 0, 0], w) : crs([0, 1, 0], w)); return [u, crs(w, u), w]; };
const X = [1, 0, 0], Y = [0, 1, 0], Z = [0, 0, 1];
class Forge {
  constructor(low) { this.low = low; this.P = []; this.N = []; this.C = []; this.A = []; this.o = [0, 0, 0]; this.s = 0; this.k = 1; this.use('#888888'); }
  use(hex, rough = 0.55, metal = 0.1, kind = 0) { _c.set(hex); this.col = [_c.r, _c.g, _c.b]; this.mat = [rough, metal, kind]; return this; }
  // run fn with its origin at (x, y, z), turned ry about the vertical
  at(x, y, z, ry, fn) { const o = this.o, s = this.s, k = this.k; this.o = [o[0] + x * k + z * s, o[1] + y, o[2] - x * s + z * k]; this.s = s * cos(ry) + k * sin(ry); this.k = k * cos(ry) - s * sin(ry); fn(); this.o = o; this.s = s; this.k = k; return this; }
  v(p, n) { const { o, s, k, col, mat } = this; this.P.push(o[0] + p[0] * k + p[2] * s, o[1] + p[1], o[2] - p[0] * s + p[2] * k); this.N.push(n[0] * k + n[2] * s, n[1], n[2] * k - n[0] * s); this.C.push(col[0], col[1], col[2]); this.A.push(mat[0], mat[1], mat[2], 1); }
  // flat face, turned towards n (its own normal if there is none)
  face(q, n) { let g = crs(sub(q[1], q[0]), sub(q[2], q[0])); if (n && dot(g, n) < 0) { q = q.slice().reverse(); g = g.map((v) => -v); } n = n || nrm(g); for (let i = 2; i < q.length; i++) { this.v(q[0], n); this.v(q[i - 1], n); this.v(q[i], n); } return this; }
  box(x, y, z, w, h, d, b = 0.012) {
    const H = [w / 2, h / 2, d / 2], c = [x, y, z], S = [1, -1]; b = this.low ? 0 : Math.min(b, H[0] * 0.8, H[1] * 0.8, H[2] * 0.8);
    const pt = (a, va, e, ve, f, vf) => { const p = [0, 0, 0]; p[a] = c[a] + va; p[e] = c[e] + ve; p[f] = c[f] + vf; return p; };
    for (let a = 0; a < 3; a++) { const e = (a + 1) % 3, f = (a + 2) % 3, he = H[e] - b, hf = H[f] - b; for (const s of S) { const n = [0, 0, 0]; n[a] = s; this.face([pt(a, s * H[a], e, -he, f, -hf), pt(a, s * H[a], e, he, f, -hf), pt(a, s * H[a], e, he, f, hf), pt(a, s * H[a], e, -he, f, hf)], n); }
      if (b) for (const s of S) for (const t of S) { const n = [0, 0, 0]; n[a] = s * 0.707; n[e] = t * 0.707; const A = [s * H[a], t * (H[e] - b)], B = [s * (H[a] - b), t * H[e]]; this.face([pt(a, A[0], e, A[1], f, -hf), pt(a, A[0], e, A[1], f, hf), pt(a, B[0], e, B[1], f, hf), pt(a, B[0], e, B[1], f, -hf)], n); } }
    if (b) for (const s of S) for (const t of S) for (const u of S) this.face([[x + s * H[0], y + t * (H[1] - b), z + u * (H[2] - b)], [x + s * (H[0] - b), y + t * H[1], z + u * (H[2] - b)], [x + s * (H[0] - b), y + t * (H[1] - b), z + u * H[2]]], [s, t, u]); return this;
  }
  // profile [[radius, height], …] turned about an axis from o; round across, sharp along
  lathe(o, ax, prof, n = 16, a0 = 0, a1 = TAU) {
    const [u, v, w] = frame(ax); n = this.low ? Math.max(5, Math.round(n * 0.55)) : n; const at = (r, h, a) => mad(mad(mad(o, u, cos(a) * r), v, sin(a) * r), w, h);
    for (let i = 1; i < prof.length; i++) { const [r0, h0] = prof[i - 1], [r1, h1] = prof[i], l = hyp(r1 - r0, h1 - h0) || 1, nr = (h1 - h0) / l, nh = (r0 - r1) / l; if (r0 < 1e-5 && r1 < 1e-5) continue;
      for (let j = 0; j < n; j++) { const a = a0 + (a1 - a0) * j / n, b = a0 + (a1 - a0) * (j + 1) / n, na = mad(mad(mad([0, 0, 0], u, cos(a) * nr), v, sin(a) * nr), w, nh), nb = mad(mad(mad([0, 0, 0], u, cos(b) * nr), v, sin(b) * nr), w, nh), p = at(r0, h0, a), q = at(r0, h0, b), r = at(r1, h1, b), s = at(r1, h1, a); if (r0 > 1e-5) { this.v(p, na); this.v(q, nb); this.v(r, nb); } if (r1 > 1e-5) { this.v(p, na); this.v(r, nb); this.v(s, na); } } } return this;
  }
  cyl(o, ax, r, len, n = 16, b = 0.01) { b = Math.min(b, r * 0.4, len * 0.4); return this.lathe(o, ax, this.low ? [[0, 0], [r, 0], [r, len], [0, len]] : [[0, 0], [r - b, 0], [r, b], [r, len - b], [r - b, len], [0, len]], n); }
  bolts(o, ax, R, n, r, h, a0 = 0) { const [u, v] = frame(ax); if (this.low && r < 0.02) return this; for (let i = 0; i < n; i++) { const a = a0 + i / n * TAU; this.lathe(mad(mad(o, u, cos(a) * R), v, sin(a) * R), ax, [[r, 0], [r, h * 0.8], [r * 0.75, h], [0, h]], this.low ? 8 : 6); } return this; }
  // a pipe through points, with soft corners
  tube(pts, r, n = 8, o = {}) {
    if (o.soft !== 0 && pts.length > 2) { const R = o.soft ?? r * 4, q = [pts[0]]; for (let i = 1; i < pts.length - 1; i++) { const a = sub(pts[i - 1], pts[i]), b = sub(pts[i + 1], pts[i]), la = hyp(...a), lb = hyp(...b), d = Math.min(R, la * 0.48, lb * 0.48), p0 = mad(pts[i], a, d / la), p1 = mad(pts[i], b, d / lb), m = this.low ? 2 : 5; for (let j = 0; j <= m; j++) { const t = j / m; q.push([0, 1, 2].map((k) => (1 - t) * (1 - t) * p0[k] + 2 * t * (1 - t) * pts[i][k] + t * t * p1[k])); } } q.push(pts[pts.length - 1]); pts = q; }
    n = this.low ? Math.max(4, Math.round(n * 0.6)) : n; let U = null; const ring = pts.map((p, i) => { const d = nrm(sub(pts[Math.min(i + 1, pts.length - 1)], pts[Math.max(i - 1, 0)])); if (!U) U = frame(d)[0]; U = nrm(mad(U, d, -dot(U, d))); const W = crs(d, U); return Array.from({ length: n + 1 }, (_, j) => { const a = j / n * TAU, m = mad(mad([0, 0, 0], U, cos(a)), W, sin(a)); return [mad(p, m, r), m]; }); });
    for (let i = 1; i < ring.length; i++) for (let j = 0; j < n; j++) { const a = ring[i - 1][j], b = ring[i - 1][j + 1], c = ring[i][j + 1], d = ring[i][j]; this.v(...a); this.v(...b); this.v(...c); this.v(...a); this.v(...c); this.v(...d); } return this;
  }
  hoop(o, ax, R, r, n = 20, m = 6) { const [u, v] = frame(ax), p = []; if (this.low) n = Math.max(8, n >> 1); for (let i = 0; i <= n; i++) { const a = i / n * TAU; p.push(mad(mad(o, u, cos(a) * R), v, sin(a) * R)); } return this.tube(p, r, m, { soft: 0 }); }
  wheel(o, ax, R, r = 0.012) { const [u, v] = frame(ax); this.hoop(o, ax, R, r); for (let i = 0; i < 3; i++) { const a = i / 3 * Math.PI; this.tube([mad(mad(o, u, cos(a) * R), v, sin(a) * R), mad(mad(o, u, -cos(a) * R), v, -sin(a) * R)], r * 0.7, 5, { soft: 0 }); } return this.cyl(mad(o, ax, -r * 2), ax, R * 0.22, r * 4, 10); }
  // outline [[a, b], …] in the plane across ax, from h0 to h1
  slab(o, ax, poly, h0, h1) { const [u, v, w] = frame(ax), at = (q, h) => mad(mad(mad(o, u, q[0]), v, q[1]), w, h), tri = THREE.ShapeUtils.triangulateShape(poly.map((q) => new THREE.Vector2(q[0], q[1])), []); for (const [h, s] of [[h0, -1], [h1, 1]]) for (const t of tri) this.face(t.map((i) => at(poly[i], h)), w.map((k) => k * s)); const area = poly.reduce((a, p, i) => { const q = poly[(i + 1) % poly.length]; return a + p[0] * q[1] - q[0] * p[1]; }, 0); for (let i = 0; i < poly.length; i++) { const p = poly[i], q = poly[(i + 1) % poly.length], e = area > 0 ? [q[1] - p[1], p[0] - q[0]] : [p[1] - q[1], q[0] - p[0]]; this.face([at(p, h0), at(q, h0), at(q, h1), at(p, h1)], mad(mad([0, 0, 0], u, e[0]), v, e[1])); } return this; }
  /** cell: size in metres of the grid that darkens the corners; 0 = none. */
  geo(cell = 0) {
    const P = new Float32Array(this.P), N = new Float32Array(this.N), A = new Float32Array(this.A), g = new THREE.BufferGeometry(); if (cell) occlude(P, N, A, cell); this.tris = P.length / 9;
    g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(this.C), 3)); g.setAttribute('aMat', new THREE.BufferAttribute(A, 4)); g.computeBoundingSphere(); this.P = this.N = this.C = this.A = null; return g;
  }
}
// how much metal there is around each vertex: a coarse grid, blurred, read a little way out
function occlude(P, N, A, cell) {
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = 0; i < P.length; i++) { const k = i % 3; if (P[i] < lo[k]) lo[k] = P[i]; if (P[i] > hi[k]) hi[k] = P[i]; }
  const n = [0, 1, 2].map((k) => Math.ceil((hi[k] - lo[k]) / cell) + 7), S1 = n[0], S2 = n[0] * n[1], o = lo.map((v) => v - 3 * cell); let D = new Float32Array(S2 * n[2]), T = new Float32Array(D.length); const id = (x, y, z) => ((x - o[0]) / cell | 0) + ((y - o[1]) / cell | 0) * S1 + ((z - o[2]) / cell | 0) * S2;
  for (let i = 0; i < P.length; i += 9) { const a = [P[i + 3] - P[i], P[i + 4] - P[i + 1], P[i + 5] - P[i + 2]], b = [P[i + 6] - P[i], P[i + 7] - P[i + 1], P[i + 8] - P[i + 2]], ar = hyp(...crs(a, b)) / 2 / (cell * cell), m = Math.min(160, Math.ceil(ar * 2)), q = Math.min(1, ar / m); for (let k = 0; k < m; k++) { let u = (k * 0.618034 + 0.31) % 1, v = (k + 0.5) / m; if (u + v > 1) { u = 1 - u; v = 1 - v; } D[id(P[i] + a[0] * u + b[0] * v, P[i + 1] + a[1] * u + b[1] * v, P[i + 2] + a[2] * u + b[2] * v)] += q; } }
  for (let i = 0; i < D.length; i++) D[i] = Math.min(1.3, D[i]); for (const s of [1, S1, S2]) { for (let i = s; i < D.length - s; i++) T[i] = D[i - s] * 0.27 + D[i] * 0.46 + D[i + s] * 0.27; [D, T] = [T, D]; }
  const rd = (x, y, z) => { const a = (x - o[0]) / cell - 0.5, b = (y - o[1]) / cell - 0.5, c = (z - o[2]) / cell - 0.5, i = a | 0, j = b | 0, k = c | 0, u = a - i, v = b - j, w = c - k, q = i + j * S1 + k * S2; if (q < 0 || q + S1 + S2 + 1 >= D.length) return 0; const l = (p) => (D[p] * (1 - u) + D[p + 1] * u) * (1 - v) + (D[p + S1] * (1 - u) + D[p + S1 + 1] * u) * v; return l(q) * (1 - w) + l(q + S2) * w; };
  for (let i = 0, j = 3; i < P.length; i += 3, j += 4) { const r = (d) => rd(P[i] + N[i] * d, P[i + 1] + N[i + 1] * d, P[i + 2] + N[i + 2] * d); A[j] = clamp(1.1 - r(cell * 1.4) * 0.62 - r(cell * 3) * 0.55, 0.14, 1); }
}

const GN = `float gh(vec3 p) { p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float gn(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f); return mix(mix(mix(gh(i), gh(i + vec3(1., 0., 0.)), f.x), mix(gh(i + vec3(0., 1., 0.)), gh(i + vec3(1., 1., 0.)), f.x), f.y), mix(mix(gh(i + vec3(0., 0., 1.)), gh(i + vec3(1., 0., 1.)), f.x), mix(gh(i + vec3(0., 1., 1.)), gh(i + vec3(1.)), f.x), f.y), f.z); }
float gf(vec3 p) { return gn(p) * .55 + gn(p * 2.1 + 3.7) * .3 + gn(p * 4.3 + 9.1) * .15; }`;
// one material for everything the forge makes. o: env, wear 0..1, haze [colour, per metre], lamp (strength of kind 3)
function plate(o = {}) {
  const U = { uWear: { value: o.wear ?? 1 }, uHaze: { value: new THREE.Color(o.haze?.[0] || 0) }, uHazeK: { value: o.haze?.[1] || 0 }, uLamp: { value: o.lamp ?? 1 } };
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.5, envMap: o.env || null, envMapIntensity: o.envK ?? 1, side: o.side || THREE.FrontSide }); m.userData.U = U;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U);
    s.vertexShader = 'attribute vec4 aMat; varying vec4 vGA; varying vec3 vGP, vGN;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvGA = aMat; vGP = position; vGN = normal;');
    s.fragmentShader = `varying vec4 vGA; varying vec3 vGP, vGN; uniform float uWear, uHazeK, uLamp; uniform vec3 uHaze;\n${GN}\n` + s.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
        float gK = floor(vGA.z + .5), gA = vGA.w, gR = vGA.x, gM = vGA.y, gF = gf(vGP * 1.7), gS = gf(vec3(vGP.x * 5., vGP.y * .7, vGP.z * 5.)), gD = clamp((1. - gA) * .75 + smoothstep(.45, .8, gS) * .55, 0., 1.) * uWear;
        if (gK > .5 && gK < 1.5) { vec2 q = abs(vGN.y) > .5 ? vGP.zx : abs(vGN.x) > .5 ? vGP.zy : vGP.xy; vec2 w = fwidth(q) / vec2(.034, .105); if (w.x < .55) { if (fract(q.x / .034) > .24 && fract(q.y / .105) > .1) discard; } else if (fract(sin(dot(floor(gl_FragCoord.xy), vec2(12.99, 78.23))) * 43758.5) > .45) discard; else diffuseColor.rgb *= .38; }
        if (gK > 1.5 && gK < 2.5) { vec2 q = vGP.xz / .055, i = floor(q); q = fract(q) - .5; if (mod(i.x + i.y, 2.) > .5) q.x = -q.x; vec2 r = vec2(q.x + q.y, q.x - q.y) * .707; float f = smoothstep(.13, .05, abs(r.y)) * smoothstep(.42, .3, abs(r.x)) * smoothstep(.6, .1, fwidth(vGP.x) / .055 + fwidth(vGP.z) / .055); diffuseColor.rgb *= .82 + .5 * f; gR = mix(gR, gR * .6, f); }
        if (gK < .5) { float ch = smoothstep(.7, .76, gn(vGP * 31.) * .5 + gn(vGP * 83.) * .3 + gn(vGP * 3.1) * .2 + (1. - gA) * .05) * uWear * (1. - gM) * .7 * smoothstep(.05, .02, max(fwidth(vGP.x), max(fwidth(vGP.y), fwidth(vGP.z)))); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.085, .05, .034), ch); gR = mix(gR, .8, ch); }
        if (gK > 3.5) diffuseColor.rgb *= .86 + .2 * gn(vGP * 90.);
        if (gK < 2.5 || gK > 3.5) { diffuseColor.rgb *= .84 + .3 * gF; diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(.3, .25, .2) + vec3(.004, .003, .002), gD * .8); }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(gR + (gF - .5) * .25 + gD * .16, .05, 1.);').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = gM * (1. - gD * .6);')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nif (gK < .5) normal = normalize(normal + (vec3(gn(vGP * 27.), gn(vGP * 27. + 7.), gn(vGP * 27. + 13.)) - .5) * .11 * (1. - gM * .6));')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\nif (gK > 2.5 && gK < 3.5) { totalEmissiveRadiance += vColor.rgb * vGA.x * uLamp; diffuseColor.rgb *= .2; }')
      .replace('#include <aomap_fragment>', '#include <aomap_fragment>\nreflectedLight.indirectDiffuse *= gA; reflectedLight.indirectSpecular *= gA * gA; reflectedLight.directDiffuse *= mix(.45, 1., gA); reflectedLight.directSpecular *= mix(.3, 1., gA);')
      .replace('#include <opaque_fragment>', 'outgoingLight = mix(outgoingLight, uHaze * (gK > 2.5 && gK < 3.5 ? 0. : 1.) + outgoingLight * step(2.5, gK) * step(gK, 3.5), 1. - exp(-length(vViewPosition) * uHazeK));\n#include <opaque_fragment>');
  };
  m.customProgramCacheKey = () => 'sr-intro-plate'; return m;
}

// ================================================================================================ words painted on things: one sheet for the whole film
// name: [x, y, w, h] in a sheet of 1024
const TAG = { n1: [0, 0, 128, 160], n2: [128, 0, 128, 160], n3: [256, 0, 128, 160], n4: [384, 0, 128, 160], n5: [512, 0, 128, 160], n6: [640, 0, 128, 160], maker: [768, 0, 256, 160], label: [0, 160, 384, 256], ears: [384, 160, 192, 256], dial: [576, 160, 256, 256], slate: [832, 160, 192, 256],
  ferrer: [0, 416, 640, 144], phone: [640, 416, 384, 72], stripes: [640, 488, 384, 72], boat: [0, 560, 640, 112], port: [640, 560, 384, 112], board: [0, 672, 512, 256], stamp: [512, 672, 192, 192], mark: [768, 672, 256, 256] };
function words() {
  const c = document.createElement('canvas'); c.width = c.height = 1024; const x = c.getContext('2d'), F = (w, s, f = 1) => { x.font = `${w} ${s}px ${f ? '"Barlow Condensed","Arial Narrow",Arial' : 'Anton,Impact,"Arial Black"'},sans-serif`; }; x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineCap = x.lineJoin = 'round';
  const on = (k, f) => { const [a, b, w, h] = TAG[k]; x.save(); x.translate(a, b); x.beginPath(); x.rect(0, 0, w, h); x.clip(); f(w, h); x.restore(); }, fill = (col, w, h) => { x.fillStyle = col; x.fillRect(0, 0, w, h); };
  let q = 7; const r = () => (q = (q * 16807) % 2147483647) / 2147483647;
  for (let i = 1; i < 7; i++) on('n' + i, (w, h) => { F(400, 132, 0); x.fillStyle = LIME; x.fillText(String(i), w / 2, h / 2 + 6); });
  on('maker', (w, h) => { fill('#b98d3c', w, h); x.strokeStyle = '#3a2a10'; x.lineWidth = 5; x.strokeRect(9, 9, w - 18, h - 18); x.fillStyle = '#2a1e0b'; F(700, 34); x.fillText('TALLERES LEVANTE', w / 2, 38, w - 40); F(400, 50, 0); x.fillText('LV 6-560', w / 2, 86); F(600, 24); x.fillText('Nº 0417 · 2.940 CV · 132 r.p.m.', w / 2, 132, w - 34); });
  on('label', (w, h) => { fill('#efe6d2', w, h); x.fillStyle = '#28323a'; x.textAlign = 'left'; F(600, 24); x.fillText('PARA', 22, 34); F(700, 46); x.fillText('GAEL MONTERO', 22, 76); F(600, 31); x.fillText('Sala de máquinas', 22, 120); x.fillText('Carguero «Brisa de Poniente»', 22, 156, 340); x.strokeStyle = '#28323a'; x.lineWidth = 2; x.beginPath(); x.moveTo(20, 184); x.lineTo(w - 20, 184); x.stroke(); F(600, 24); x.fillText('REMITE', 22, 212); x.beginPath(); x.moveTo(104, 222); x.lineTo(w - 24, 222); x.stroke(); x.textAlign = 'center'; });
  on('stamp', (w, h) => { x.strokeStyle = 'rgba(200,48,34,.8)'; x.fillStyle = 'rgba(200,48,34,.8)'; x.lineWidth = 7; x.translate(w / 2, h / 2); x.rotate(-0.28); x.beginPath(); x.arc(0, 0, 78, 0, TAU); x.stroke(); x.lineWidth = 3; x.beginPath(); x.arc(0, 0, 62, 0, TAU); x.stroke(); F(700, 27); x.fillText('PUERTO', 0, -24); x.fillText('PALMERA', 0, 26); x.fillRect(-60, -4, 120, 5); });
  on('ears', (w, h) => { fill('#23566e', w, h); x.strokeStyle = LIME; x.lineWidth = 13; x.beginPath(); x.arc(w / 2, 104, 50, Math.PI, 0); x.stroke(); x.fillStyle = LIME; for (const s of [-1, 1]) { x.beginPath(); x.ellipse(w / 2 + s * 50, 118, 17, 29, 0, 0, TAU); x.fill(); } F(700, 31); x.fillText('PROTEJA', w / 2, 188); x.fillText('SUS OÍDOS', w / 2, 222); });
  on('dial', (w, h) => { x.fillStyle = '#efe9da'; x.beginPath(); x.arc(w / 2, h / 2, 120, 0, TAU); x.fill(); for (let i = 0; i <= 30; i++) { const a = 0.75 * Math.PI + i / 30 * 1.5 * Math.PI, b = i % 5 === 0; x.strokeStyle = i > 24 ? RED : '#1c2428'; x.lineWidth = b ? 7 : 3; x.beginPath(); x.moveTo(w / 2 + cos(a) * 110, h / 2 + sin(a) * 110); x.lineTo(w / 2 + cos(a) * (b ? 84 : 95), h / 2 + sin(a) * (b ? 84 : 95)); x.stroke(); } x.fillStyle = '#1c2428'; F(700, 30); x.fillText('bar', w / 2, 186); });
  on('slate', (w, h) => { fill('#1b2523', w, h); x.fillStyle = 'rgba(240,238,225,.85)'; F(600, 30); ['Rumbo 045', 'Agua 82º', 'Aceite 61º', 'Cil. 4  ¿?'].forEach((t, i) => x.fillText(t, w / 2, 44 + i * 54)); });
  on('ferrer', (w, h) => { x.fillStyle = RED; F(400, 104, 0); x.fillText('GRÚAS FERRER', w / 2, h / 2 + 8, w - 20); });
  on('phone', (w, h) => { x.fillStyle = HULL; F(700, 52); x.fillText('Día, noche y domingos', w / 2, h / 2 + 2, w - 16); });
  on('stripes', (w, h) => { fill(BRASS, w, h); x.fillStyle = HULL; for (let i = -1; i < 9; i++) { x.beginPath(); x.moveTo(i * 56, h); x.lineTo(i * 56 + 28, h); x.lineTo(i * 56 + 76, 0); x.lineTo(i * 56 + 48, 0); x.fill(); } });
  on('boat', (w, h) => { x.fillStyle = LIME; F(400, 92, 0); x.fillText('LA PUNTUAL', w / 2, h / 2 + 6); }); on('port', (w, h) => { x.fillStyle = LIME; F(700, 58); x.fillText('PUERTO PALMERA', w / 2, h / 2, w - 12); });
  on('board', (w, h) => { fill(HULL, w, h); x.fillStyle = RED; x.fillRect(0, h - 22, w, 22); x.fillStyle = LIME; F(400, 72, 0); x.fillText('FERRY', w / 2, 60); F(700, 44); x.fillText('Isla Candela · Poniente', w / 2, 126, w - 40); x.fillStyle = BRASS; x.fillText('Llegada 07:00. Es puntual', w / 2, 184, w - 40); });
  // stamped by hand: the M of the Monteros, with the nick of the punch on its last leg (the same strokes as on the table of the first morning)
  on('mark', (w, h) => { for (const [o, col] of [[4, 'rgba(255,255,255,.62)'], [0, '#1c1917']]) { x.strokeStyle = x.fillStyle = col; x.lineWidth = 17; x.beginPath(); x.moveTo(56, 204 + o); x.lineTo(66, 58 + o); x.lineTo(128, 146 + o); x.lineTo(190, 58 + o); x.lineTo(200, 204 + o); x.moveTo(196, 150 + o); x.lineTo(226, 138 + o); x.stroke(); } });
  void r; const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
// flat labels: list of [name, matrix-ready centre, right vector, up vector, width, height]
function tags(map, list, o = {}) {
  const P = [], N = [], T = [], I = []; for (const [k, c, r, u, w, h] of list) { const q = TAG[k], i = P.length / 3, n = nrm(crs(r, u)); for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { P.push(...mad(mad(c, r, a * w / 2), u, b * h / 2)); N.push(...n); T.push((q[0] + (a + 1) / 2 * q[2]) / 1024, 1 - (q[1] + (1 - b) / 2 * q[3]) / 1024); } I.push(i, i + 1, i + 2, i, i + 2, i + 3); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(N), 3)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(T), 2)); g.setIndex(I);
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map, transparent: true, roughness: o.rough ?? 0.7, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2, depthWrite: false })); m.renderOrder = 1; return m;
}

// ================================================================================================ the engine room
// Engine along z, its crank at x 0; six cylinders, number i at CZ(i). Plates of the hull at x ±6.2; the gallery where people stand at y GY.
const GY = 2.6, CZ = (i) => (i - 2.5) * 1.7, ORDER = [0, 4, 2, 5, 1, 3], BENCH = { x: 4.72, z: 5.4, h: 0.93 };
const PAINT = '#6f8a84', PAINT2 = '#58736f', STEEL = '#aeb4b6', DARK = '#2a3336';
function marineEngine(K, low) {
  // bed and crankcase, with a door per cylinder and side
  K.use(PAINT2, 0.6, 0.15).box(0, 0.35, 0, 3.0, 0.7, 11.6, 0.05).box(0, 0.78, 0, 2.7, 0.16, 11.3, 0.03).box(0, 1.75, 0, 2.2, 1.9, 10.7, 0.04);
  for (const s of [-1, 1]) for (let i = 0; i < 6; i++) {
    const z = CZ(i), x = s * 1.1, ax = [s, 0, 0];
    K.use(PAINT2, 0.6, 0.15).box(x + s * 0.06, 1.75, z - 0.85, 0.16, 1.9, 0.16, 0.03); if (i === 5) K.box(x + s * 0.06, 1.75, z + 0.85, 0.16, 1.9, 0.16, 0.03);
    K.use(PAINT, 0.5, 0.15).box(x + s * 0.05, 1.68, z, 0.1, 1.24, 1.16, 0.04); K.use('#86a099', 0.45, 0.15).box(x + s * 0.11, 1.68, z, 0.05, 1.02, 0.92, 0.02);
    K.use(BRASS, 0.3, 0.9).lathe([x + s * 0.13, 1.72, z], ax, [[0, 0.09], [0.1, 0.085], [0.17, 0.05], [0.2, 0.05], [0.2, 0]], 20); K.use(STEEL, 0.35, 0.9).bolts([x + s * 0.13, 1.72, z], ax, 0.225, 8, 0.02, 0.04);
    for (const [a, b] of [[-0.42, 1.22], [0.42, 1.22], [-0.42, 2.14], [0.42, 2.14]]) { K.use(DARK, 0.5, 0.5).box(x + s * 0.14, b, z + a, 0.05, 0.05, 0.16, 0.012); K.use(STEEL, 0.3, 0.9).cyl([x + s * 0.13, b, z + a], ax, 0.02, 0.08, 6); }
  }
  // block, jackets, a head per cylinder with eight studs
  K.use(PAINT, 0.5, 0.15).box(0, 2.82, 0, 2.46, 0.24, 10.9, 0.05).box(0, 3.4, 0, 1.7, 1.0, 10.5, 0.05).box(0, 3.96, 0, 1.95, 0.14, 10.6, 0.03);
  K.use('#9a3a2c', 0.5, 0.15).box(0, 2.96, 0, 2.5, 0.05, 10.92, 0.01);
  for (let i = 0; i < 6; i++) {
    const z = CZ(i); K.use(PAINT, 0.48, 0.15); for (const s of [-1, 1]) K.lathe([0, 2.94, z], Y, [[0.62, 0], [0.98, 0.04], [1.0, 0.1], [1.0, 0.86], [0.95, 0.94], [0.6, 0.96]], 28, s > 0 ? -1.05 : Math.PI - 1.05, s > 0 ? 1.05 : Math.PI + 1.05);
    K.use('#7d968f', 0.45, 0.2).lathe([0, 4.03, z], Y, [[0.84, 0], [0.84, 0.05], [0.72, 0.09], [0.72, 0.4], [0.68, 0.44], [0, 0.44]], 8); K.use(STEEL, 0.28, 0.95).bolts([0, 4.1, z], Y, 0.78, 8, 0.055, 0.2, 0.2); K.use('#8b9294', 0.4, 0.9).bolts([0, 4.28, z], Y, 0.78, 8, 0.026, 0.12, 0.2);
    // rocker pedestal, injector, indicator cock
    K.use('#8fa59e', 0.45, 0.25).box(0.06, 4.6, z, 0.3, 0.3, 0.78, 0.04); K.use(STEEL, 0.25, 0.95).cyl([0.06, 4.78, z - 0.48], Z, 0.055, 0.96, 14); for (const s of [-1, 1]) K.use(DARK, 0.5, 0.6).cyl([0.06, 4.78, z + s * 0.48 - 0.03], Z, 0.085, 0.06, 6);
    K.use(BRASS, 0.3, 0.9).lathe([-0.28, 4.47, z], Y, [[0.09, 0], [0.09, 0.1], [0.06, 0.12], [0.06, 0.34], [0.035, 0.36], [0.035, 0.44], [0, 0.44]], 12); K.use('#a96a3e', 0.35, 0.85).tube([[-0.28, 4.88, z], [-0.28, 5.02, z], [-0.28, 5.02, z + 0.7], [1.06, 5.02, z + 0.7], [1.22, 4.7, z + 0.62], [1.22, 3.62, z + 0.5]], 0.02, 6);
    K.use(BRASS, 0.35, 0.85).tube([[0.72, 4.3, z + 0.18], [0.98, 4.3, z + 0.18], [0.98, 4.42, z + 0.18]], 0.024, 8); K.use('#b8352a', 0.45, 0.1).box(1.0, 4.31, z + 0.28, 0.03, 0.03, 0.2, 0.01);
    // camshaft side: fuel pump, tappet guides
    K.use(PAINT2, 0.5, 0.2).box(1.18, 3.24, z + 0.5, 0.3, 0.32, 0.3, 0.03); K.use(STEEL, 0.3, 0.9).cyl([1.18, 3.4, z + 0.5], Y, 0.085, 0.24, 14); for (const a of [-0.32, 0]) K.use(STEEL, 0.32, 0.9).lathe([1.14, 3.2, z + a], Y, [[0.09, 0], [0.09, 0.16], [0.06, 0.2], [0, 0.2]], 12);
    // exhaust branch and lagging
    K.use('#9fa39c', 0.75, 0.05, 4).tube([[-0.7, 4.24, z], [-1.25, 4.24, z], [-1.5, 4.5, z]], 0.2, 14); K.use(DARK, 0.5, 0.6).lathe([-0.74, 4.24, z], [-1, 0, 0], [[0.27, 0], [0.27, 0.06], [0, 0.06]], 16);
    K.use('#c9a24e', 0.35, 0.8).tube([[-1.0, 3.3, z], [-1.0, 3.9, z], [-0.75, 4.12, z]], 0.05, 8);
  }
  // camshaft casing, exhaust main to the turbocharger, air receiver, pumps at the free end
  K.use(PAINT, 0.5, 0.15).box(1.14, 3.04, 0, 0.44, 0.34, 10.5, 0.05); for (let i = 0; i < 7; i++) K.use(STEEL, 0.35, 0.9).bolts([1.37, 3.04, -5.1 + i * 1.7], X, 0.1, 4, 0.02, 0.03);
  K.use('#a8aca4', 0.8, 0.05, 4).cyl([-1.62, 4.72, -4.95], Z, 0.4, 10.6, 24, 0.03); for (let i = 0; i < 12; i++) K.use('#c9ccc4', 0.35, 0.85).lathe([-1.62, 4.72, -4.7 + i * 0.9], Z, [[0.4, 0], [0.415, 0.004], [0.415, 0.05], [0.4, 0.054]], 24);
  K.use(PAINT2, 0.55, 0.15).cyl([-1.55, 3.3, -5.0], Z, 0.34, 10.0, 22, 0.05); for (let i = 0; i < 6; i++) K.lathe([-1.18, 3.3, CZ(i)], [-1, 0, 0], [[0, -0.36], [0.2, -0.36], [0.2, 0.12], [0, 0.12]], 14);
  K.use('#7f8d8c', 0.42, 0.5).lathe([-0.9, 4.75, 5.95], X, [[0, -0.5], [0.36, -0.5], [0.55, -0.42], [0.66, -0.25], [0.66, 0.05], [0.5, 0.2], [0.36, 0.26], [0.36, 0.62], [0.5, 0.7], [0.62, 0.86], [0.62, 1.12], [0.42, 1.28], [0, 1.28]], 30); K.tube([[-1.62, 4.72, 5.6], [-1.62, 4.72, 5.95], [-1.3, 4.72, 5.95]], 0.36, 18, { soft: 0.3 });
  K.use('#c9ccc4', 0.35, 0.85).tube([[0.1, 5.2, 5.95], [0.1, 6.3, 5.95], [-0.7, 7.2, 5.95], [-0.7, 9.4, 5.95]], 0.34, 18, { soft: 0.6 });
  K.use(PAINT2, 0.5, 0.2).box(0, 1.5, 5.75, 1.9, 1.5, 0.7, 0.06); for (const [x, y, r] of [[-0.5, 1.9, 0.32], [0.45, 1.8, 0.26], [0.1, 1.15, 0.22]]) { K.use('#8fa59e', 0.4, 0.3).lathe([x, y, 6.08], Z, [[r, 0], [r, 0.16], [r * 0.75, 0.24], [r * 0.3, 0.28], [0, 0.28]], 20); K.use(STEEL, 0.3, 0.9).bolts([x, y, 6.24], Z, r * 0.86, 8, 0.022, 0.04); }
  // pipes with the colours of what runs in them: oil brown, fuel yellow, water green, air white
  const run = (hex, x, y, r, z0 = -5.3, z1 = 5.3) => { K.use(hex, 0.45, 0.15).cyl([x, y, z0], Z, r, z1 - z0, 12); K.use(DARK, 0.5, 0.6); for (let i = 0; i < 7; i++) K.lathe([x, y, CZ(i) - 0.85], Z, [[r, -0.03], [r * 1.5, -0.03], [r * 1.5, 0.03], [r, 0.03]], 12); };
  run('#7a4b28', 1.42, 2.6, 0.075); run('#d2a02a', 1.44, 3.5, 0.04); run('#3f8a5a', -1.4, 2.55, 0.09); run('#d8d4c6', 1.28, 2.42, 0.045); for (let i = 0; i < 6; i++) { K.use('#7a4b28', 0.45, 0.15).tube([[1.42, 2.6, CZ(i) - 0.5], [1.24, 2.74, CZ(i) - 0.5], [1.18, 2.95, CZ(i) - 0.5]], 0.03, 6); if (!low) { K.use('#b8352a', 0.4, 0.1).wheel([1.62, 2.6, CZ(i) + 0.3], X, 0.09, 0.009); K.use(BRASS, 0.35, 0.85).cyl([1.45, 2.6, CZ(i) + 0.3], X, 0.022, 0.17, 8); } }
}
// a gallery of open grating along z, with its rail on side `s`
function gallery(K, x0, x1, z0, z1, y, rail, gaps = []) {
  const xm = (x0 + x1) / 2, zm = (z0 + z1) / 2; K.use('#76837f', 0.5, 0.6, 1); K.face([[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]], Y); K.face([[x0, y - 0.035, z0], [x1, y - 0.035, z0], [x1, y - 0.035, z1], [x0, y - 0.035, z1]], [0, -1, 0]);
  K.use(DARK, 0.6, 0.3); for (const x of [x0 + 0.03, x1 - 0.03]) K.box(x, y - 0.06, zm, 0.06, 0.16, z1 - z0, 0.01); for (let z = z0; z <= z1 + 0.01; z += 1.7) K.box(xm, y - 0.1, z, x1 - x0, 0.12, 0.07, 0.01);
  for (const x of rail) { const c = z0 + 0.03, d = z1 - 0.03, n = Math.max(1, Math.round((d - c) / 1.42)); for (let i = 0; i < n; i++) { const a = c + (d - c) * i / n, b = c + (d - c) * (i + 1) / n; if (gaps.some((g) => a < g[1] && b > g[0])) continue; K.use('#d9b04a', 0.45, 0.15).tube([[x, y + 1.02, a], [x, y + 1.02, b]], 0.021, 8); K.tube([[x, y + 0.56, a], [x, y + 0.56, b]], 0.014, 6); for (const z of [a, b]) K.tube([[x, y, z], [x, y + 1.02, z]], 0.019, 6); } }
}
function cage(K, x, y, z, s = 1) { K.use('#39433f', 0.5, 0.5).cyl([x, y + 0.16 * s, z], Y, 0.07 * s, 0.1 * s, 12); K.use('#ffd59a', 1, 0, 3).lathe([x, y, z], Y, [[0, -0.12 * s], [0.045 * s, -0.1 * s], [0.06 * s, -0.02 * s], [0.055 * s, 0.1 * s], [0.03 * s, 0.17 * s]], 14); K.use('#20282a', 0.5, 0.6); for (let i = 0; i < 6; i++) { const a = i / 6 * TAU, c = cos(a) * s, d = sin(a) * s; K.tube([[x + c * 0.06, y + 0.17 * s, z + d * 0.06], [x + c * 0.1, y + 0.05 * s, z + d * 0.1], [x + c * 0.1, y - 0.1 * s, z + d * 0.1], [x, y - 0.18 * s, z]], 0.006 * s, 4, { soft: 0.04 }); } K.hoop([x, y - 0.02 * s, z], Y, 0.1 * s, 0.006 * s, 18, 4); }

function buildRoom(low, env, map) {
  const g = new THREE.Group(), K = new Forge(low), L = new Forge(low); g.name = 'intro-maquinas';
  marineEngine(K, low);
  // hull: plating in two colours, frames, stringers; the plates of the floor and the dark of the bilge between them
  for (const s of [-1, 1]) {
    K.use('#1d4a48', 0.6, 0.15).face([[s * 6.2, -0.6, -11], [s * 6.2, -0.6, 11], [s * 6.2, 3.4, 11], [s * 6.2, 3.4, -11]], [-s, 0, 0]); K.use('#cfc8b4', 0.65, 0.05).face([[s * 6.2, 3.4, -11], [s * 6.2, 3.4, 11], [s * 6.2, 9.6, 11], [s * 6.2, 9.6, -11]], [-s, 0, 0]); K.use('#9a3a2c', 0.6, 0.1).box(s * 6.17, 3.4, 0, 0.04, 0.1, 22, 0);
    for (let i = 0; i < 14; i++) { const z = -10.4 + i * 1.6; K.use('#265653', 0.6, 0.15).box(s * 6.02, 1.4, z, 0.34, 4, 0.1, 0.02); K.use('#d8d2c0', 0.65, 0.05).box(s * 6.02, 6.5, z, 0.34, 6.2, 0.1, 0.02); if (!low) K.slab([s * 5.86, 8.6, z], Z, [[0, 0], [s * 0.3, 0], [s * 0.3, 0.98], [-s * 0.7, 0.98]], -0.04, 0.04); }
    for (const y of [0.9, 5.2, 7.2]) K.use(y < 3 ? '#265653' : '#d8d2c0', 0.62, 0.1).box(s * 5.98, y, 0, 0.42, 0.1, 22, 0.02);
    K.use('#5b6764', 0.45, 0.6, 2).face([[s * 1.7, 0.05, -11], [s * 6.2, 0.05, -11], [s * 6.2, 0.05, 11], [s * 1.7, 0.05, 11]], Y);
    // cables and pipes along the side
    K.use('#1b2022', 0.7, 0); for (let i = 0; i < (low ? 2 : 5); i++) K.cyl([s * (5.55 - i * 0.07), 5.42, -11], Z, 0.026, 22, 6); K.use('#8a9492', 0.5, 0.6).box(s * 5.42, 5.36, 0, 0.5, 0.03, 22, 0); for (const [y, r, c] of [[4.55, 0.1, '#3f8a5a'], [4.25, 0.07, '#d8d4c6'], [6.1, 0.16, '#a8aca4']]) { K.use(c, 0.55, 0.12).cyl([s * 5.66, y, -11], Z, r, 22, 12); for (let i = 0; i < 9; i++) K.use(DARK, 0.5, 0.5).lathe([s * 5.66, y, -10 + i * 2.5], Z, [[r, -0.04], [r * 1.45, -0.04], [r * 1.45, 0.04], [r, 0.04]], 12); }
  }
  for (const s of [-1, 1]) { K.use('#cfc8b4', 0.65, 0.05).face([[-6.2, 0, s * 11], [6.2, 0, s * 11], [6.2, 9.6, s * 11], [-6.2, 9.6, s * 11]], [0, 0, -s]); for (let i = 0; i < 8; i++) K.use('#d8d2c0', 0.65, 0.05).box(-5.4 + i * 1.55, 5, s * 10.9, 0.1, 9.4, 0.2, 0.02); }
  K.use('#b9b3a2', 0.7, 0.05).face([[-6.2, 9.6, -11], [6.2, 9.6, -11], [6.2, 9.6, 11], [-6.2, 9.6, 11]], [0, -1, 0]); for (let i = 0; i < 14; i++) K.use('#d8d2c0', 0.65, 0.05).box(0, 9.35, -10.4 + i * 1.6, 12.2, 0.4, 0.12, 0.02); K.use('#e0a93a', 0.5, 0.2).box(0.5, 8.7, 0, 0.3, 0.42, 21.8, 0.03); // the rail of the travelling hoist
  // aft: door, gland and shaft tunnel
  K.use('#1d4a48', 0.55, 0.2).box(0, 1.3, -10.86, 2.6, 2.2, 0.16, 0.05); K.use('#050708', 0.9, 0).lathe([0, 1.2, -10.76], Z, [[0.52, 0], [0, 0]], 28); K.use(BRASS, 0.3, 0.9).lathe([0, 1.2, -10.78], Z, [[0.66, 0], [0.66, 0.12], [0.44, 0.14], [0.44, 0]], 28); K.use(STEEL, 0.3, 0.9).bolts([0, 1.2, -10.66], Z, 0.56, 10, 0.03, 0.05);
  for (const z of [-8.3, -9.7]) { K.use(PAINT2, 0.55, 0.15).box(0, 0.6, z, 1.1, 1.0, 0.44, 0.05).cyl([0, 1.2, z - 0.24], Z, 0.42, 0.48, 22, 0.04); K.use(BRASS, 0.3, 0.9).lathe([0, 1.2, z + 0.24], Z, [[0.42, 0], [0.42, 0.03], [0.24, 0.03]], 22); }
  // galleries: right, where people stand (wider at the control place), and left; ladders down
  gallery(K, 1.5, 3.4, -7.4, 8.2, GY, [3.37], [[3.2, 7.4]]); gallery(K, 3.4, 5.9, 3.3, 7.6, GY, []); gallery(K, -3.5, -2.1, -7.4, 8.2, GY, [-3.47]);
  K.use('#d9b04a', 0.45, 0.15).tube([[3.4, GY + 1.02, 3.33], [5.85, GY + 1.02, 3.33]], 0.021, 8).tube([[3.4, GY + 0.56, 3.33], [5.85, GY + 0.56, 3.33]], 0.014, 6);
  K.at(2.45, 0, -7.4, 0, () => { for (const x of [-0.36, 0.36]) K.use('#d9b04a', 0.45, 0.15).tube([[x, 0.05, -2.1], [x, GY, 0]], 0.03, 6).tube([[x, 1.0, -2.1], [x, GY + 1.0, 0]], 0.02, 6); for (let i = 1; i < 10; i++) K.use('#76837f', 0.5, 0.6).box(0, GY * i / 10, -2.1 + 2.1 * i / 10, 0.72, 0.03, 0.2, 0.005); });
  // the bench by the hull: vice, rags, a mug, cans; above it the gauges
  const B = BENCH, by = GY + B.h; K.use('#74533a', 0.75, 0).box(B.x, by - 0.03, B.z, 0.86, 0.06, 1.9, 0.01); K.use('#3c5552', 0.5, 0.3).box(B.x + 0.05, by - 0.12, B.z, 0.7, 0.14, 1.8, 0.01); for (const s of [-1, 1]) for (const t of [-1, 1]) K.box(B.x + s * 0.36, GY + (B.h - 0.06) / 2, B.z + t * 0.86, 0.07, B.h - 0.06, 0.07, 0.01); K.use('#9a3a2c', 0.5, 0.2).box(B.x + 0.06, GY + 0.36, B.z + 0.4, 0.6, 0.5, 0.8, 0.02); for (const y of [0.24, 0.42]) K.use(STEEL, 0.3, 0.9).box(B.x - 0.26, GY + y, B.z + 0.4, 0.03, 0.02, 0.3, 0.004);
  K.at(B.x - 0.18, by, B.z - 0.72, 0, () => { K.use('#2f6b8a', 0.45, 0.3).box(0, 0.05, 0, 0.2, 0.1, 0.16, 0.02).box(0.02, 0.15, 0, 0.13, 0.12, 0.13, 0.02).box(-0.13, 0.17, 0, 0.07, 0.09, 0.15, 0.015); K.use(STEEL, 0.3, 0.9).cyl([-0.28, 0.14, 0], X, 0.016, 0.2, 10).cyl([-0.27, 0.14, -0.11], Z, 0.009, 0.22, 8).box(-0.085, 0.2, 0, 0.012, 0.05, 0.15, 0.002).box(-0.05, 0.2, 0, 0.012, 0.05, 0.15, 0.002); });
  K.use('#c9c2ae', 0.8, 0).lathe([B.x + 0.24, by, B.z + 0.66], Y, [[0, 0], [0.036, 0], [0.04, 0.012], [0.04, 0.095], [0.035, 0.095], [0.034, 0.02], [0, 0.02]], 20).hoop([B.x + 0.24, by + 0.05, B.z + 0.712], X, 0.026, 0.006, 14, 6); K.use('#8f3027', 0.95, 0, 4); for (let i = 0; i < 5; i++) K.box(B.x + 0.18 + sin(i * 2.1) * 0.05, by + 0.012 + i * 0.012, B.z - 0.42 + cos(i * 1.7) * 0.05, 0.2 - i * 0.02, 0.02, 0.15, 0.008); K.use('#d2a02a', 0.4, 0.2).cyl([B.x + 0.3, by, B.z + 0.45], Y, 0.05, 0.15, 14).tube([[B.x + 0.3, by + 0.15, B.z + 0.45], [B.x + 0.3, by + 0.2, B.z + 0.45], [B.x + 0.18, by + 0.27, B.z + 0.4]], 0.007, 5);
  K.use('#234845', 0.5, 0.3).box(5.88, GY + 1.75, B.z, 0.1, 1.0, 2.1, 0.03); const T = [];
  for (let i = 0; i < 8; i++) { const y = GY + 1.98 - (i >> 2) * 0.46, z = B.z - 0.78 + (i & 3) * 0.52; K.use(BRASS, 0.28, 0.9).lathe([5.83, y, z], [-1, 0, 0], [[0.2, 0], [0.2, 0.05], [0.175, 0.06], [0.175, 0.03]], 26); T.push(['dial', [5.795, y, z], [0, 0, 1], Y, 0.35, 0.35]); }
  // lamps in their cages along the galleries, two tubes of cold light far off
  for (const [x, y, z] of [[5.7, 4.9, 1.2], [5.7, 4.9, -4.6], [-5.7, 4.9, -2], [-5.7, 4.9, 5], [2.4, 2.32, -3.4], [2.4, 2.32, 3.2], [-2.8, 2.32, -5], [-2.8, 2.32, 2]]) cage(K, x, y, z, 1.25); K.use('#cfe9ff', 0.8, 0, 3).box(-3.4, 8.9, -9.4, 0.08, 0.06, 1.3, 0).box(-4.6, 7.6, 9.6, 1.3, 0.06, 0.08, 0);
  K.use('#ff3a24', 1.6, 0, 3).cyl([5.86, 6.6, -8.2], [-1, 0, 0], 0.07, 0.1, 12);
  const mat = plate({ env, envK: 0.55, haze: ['#141a19', 0.021], lamp: 5 }); const room = new THREE.Mesh(K.geo(0.17), mat); room.receiveShadow = !low; room.castShadow = !low; g.add(room);
  for (let i = 0; i < 6; i++) T.push(['n' + (i + 1), [1.015, 3.5, CZ(i)], [0, 0, -1], Y, 0.3, 0.375], ['n' + (i + 1), [-1.015, 3.72, CZ(i)], [0, 0, 1], Y, 0.24, 0.3]); T.push(['maker', [1.373, 3.04, CZ(1) + 0.85], [0, 0, -1], Y, 0.38, 0.24], ['ears', [5.835, GY + 1.75, 3.9], [0, 0, 1], Y, 0.3, 0.4], ['slate', [5.835, GY + 1.75, 7.0], [0, 0, 1], Y, 0.42, 0.56]);
  g.add(tags(map, T, { rough: 0.55 }));
  // what moves: rockers, push rods and springs (instanced), needles, flywheel with its shaft
  const inst = (f, n) => { const q = new Forge(low); f(q); const m = new THREE.InstancedMesh(q.geo(0), mat, n); m.castShadow = m.receiveShadow = !low; m.frustumCulled = false; g.add(m); return m; };
  const rock = inst((q) => { q.use('#93a9a2', 0.4, 0.35).slab([0, 0, 0], Z, [[-0.4, -0.03], [-0.1, -0.075], [0.1, -0.075], [0.98, -0.02], [1.04, 0.03], [0.98, 0.07], [0.1, 0.11], [-0.1, 0.11], [-0.4, 0.05]], -0.045, 0.045); q.use(STEEL, 0.25, 0.95).cyl([0, 0, -0.07], Z, 0.095, 0.14, 16).cyl([-0.36, -0.09, 0], Y, 0.03, 0.18, 10).cyl([1.0, -0.06, 0], Y, 0.032, 0.18, 6); }, 12);
  const rods = inst((q) => { q.use('#c9ced0', 0.18, 1).cyl([0, 0, 0], Y, 0.027, 1.42, 12); q.use(BRASS, 0.3, 0.9).cyl([0, 1.32, 0], Y, 0.036, 0.06, 6); }, 12);
  const spring = inst((q) => { const p = []; for (let i = 0; i <= 44; i++) { const a = i / 44 * TAU * 5; p.push([cos(a) * 0.075, i / 44 * 0.24, sin(a) * 0.075]); } q.use('#b9502f', 0.4, 0.4).tube(p, 0.013, 6, { soft: 0 }); q.use(STEEL, 0.3, 0.9).cyl([0, 0.24, 0], Y, 0.095, 0.03, 16).cyl([0, 0, 0], Y, 0.02, 0.29, 8); }, 12);
  const needle = inst((q) => { q.use('#14181a', 0.4, 0.2).box(0, 0.05, 0, 0.01, 0.15, 0.004, 0).cyl([0, 0, -0.004], Z, 0.016, 0.012, 10); }, 8);
  const W = new Forge(low); W.use('#4b5a58', 0.45, 0.5).lathe([0, 0, -0.16], Z, [[0.3, 0], [0.3, 0.1], [0.95, 0.1], [0.98, 0], [1.24, 0], [1.24, 0.32], [0.98, 0.32], [0.95, 0.22], [0.3, 0.22], [0.3, 0.34], [0, 0.34]], 48); for (let i = 0; i < 60; i++) { const a = i / 60 * TAU; W.use(STEEL, 0.3, 0.9).at(cos(a) * 1.25, sin(a) * 1.25, 0, 0, () => { W.box(0, 0, 0, 0.05, 0.05, 0.3, 0); }); }
  for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; W.use('#0c1213', 0.9, 0).lathe([cos(a) * 0.64, sin(a) * 0.64, -0.062], [0, 0, -1], [[0.17, 0], [0, 0]], 20).lathe([cos(a) * 0.64, sin(a) * 0.64, 0.062], Z, [[0.17, 0], [0, 0]], 20); } W.use(RED, 0.5, 0.1).slab([0, 0, 0], Z, [[-0.06, 1.0], [0.06, 1.0], [0.06, 1.23], [-0.06, 1.23]], -0.17, 0.17); W.use(LIME, 0.5, 0.1).slab([0, 0, 0], Z, [[-0.06, -1.23], [0.06, -1.23], [0.06, -1.0], [-0.06, -1.0]], -0.17, 0.17); W.use(STEEL, 0.25, 0.95).cyl([0, 0, -5], Z, 0.21, 5.6, 26).bolts([0, 0, -0.2], [0, 0, -1], 0.27, 8, 0.03, 0.08); W.lathe([0, 0, -2.2], Z, [[0.21, 0], [0.36, 0], [0.36, 0.22], [0.21, 0.22]], 26);
  const fly = new THREE.Mesh(W.geo(0), mat); fly.position.set(0, 1.2, -6.35); fly.castShadow = fly.receiveShadow = !low; g.add(fly);
  // a lamp on a cable, that swings with the sea and moves every shadow in the room
  const H = new Forge(low); H.use('#16191b', 0.7, 0).tube([[0, 0, 0], [0, -2.0, 0]], 0.012, 5); H.use('#1f3b3a', 0.4, 0.5).lathe([0, -2.24, 0], Y, [[0.06, 0.26], [0.09, 0.2], [0.3, 0.02], [0.32, 0]], 26); H.use('#e9e0c8', 0.6, 0.1).lathe([0, -2.24, 0], Y, [[0.315, 0], [0.295, 0.02], [0.08, 0.19]], 26); H.use('#ffd9a0', 1.6, 0, 3).lathe([0, -2.2, 0], Y, [[0, -0.06], [0.05, -0.03], [0.055, 0.03], [0.03, 0.12]], 14);
  const lamp = new THREE.Group(), hm = new THREE.Mesh(H.geo(0), mat); lamp.add(hm); lamp.position.set(2.55, 8.0, 3.4); g.add(lamp);
  // its light in the thick air: two open cones
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 2.0, 3.4, low ? 18 : 36, 1, true).translate(0, -3.95, 0), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uT: { value: 0 }, uC: { value: new THREE.Color('#ffc27a') }, uK: { value: 0.085 } },
    vertexShader: 'varying vec3 vP, vN, vE; void main() { vP = position; vN = normalMatrix * normal; vec4 m = modelViewMatrix * vec4(position, 1.); vE = -m.xyz; gl_Position = projectionMatrix * m; }',
    fragmentShader: `varying vec3 vP, vN, vE; uniform float uT, uK; uniform vec3 uC; ${GN} void main() { float h = clamp((-2.25 - vP.y) / 3.4, 0., 1.), e = pow(abs(dot(normalize(vN), normalize(vE))), 1.6); float n = .55 + .9 * gn(vP * 1.6 + vec3(uT * .12, uT * .3, 0.)); gl_FragColor = vec4(uC * uK * e * n * pow(1. - h, 1.6) * smoothstep(0., .03, h) * smoothstep(.2, 1.4, length(vE)), 1.); }` })); beam.renderOrder = 6; lamp.add(beam);
  const steam = mist(low ? 14 : 34); g.add(steam);
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), p = V(), s = V(1, 1, 1), E = new THREE.Euler(), J = [];
  return { group: g, mat, lamp, steam, turn: 0, hz: 1.05, dispose() { sweep(g); },
    /** One step of the machine. hard: how much cylinder 4 suffers. */
    update(t, dt, hard = 0.3) {
      this.turn += dt * this.hz; fly.rotation.z = -this.turn * TAU * 1.6; beam.material.uniforms.uT.value = t; steam.material.uniforms.uT.value = t;
      lamp.rotation.set(0.05 * sin(t * 0.63 + 1), 0, 0.16 * sin(t * 0.92));
      for (let i = 0; i < 12; i++) { // two valves per cylinder: rocker, rod and spring go together
        const c = i >> 1, ph = this.turn - ORDER.indexOf(c) / 6 - (i & 1) * 0.36, f = ph - Math.floor(ph), l = f < 0.34 ? sin(f / 0.34 * Math.PI) ** 1.4 : 0, j = c === 3 ? hard * 0.012 * sin(t * 61) : 0, z = CZ(c) + (i & 1 ? 0 : -0.32) + 0.02;
        rock.setMatrixAt(i, M.compose(p.set(0.06, 4.78 + j, z), Q.setFromEuler(E.set(0, 0, l * 0.13)), s)); rods.setMatrixAt(i, M.compose(p.set(1.1, 3.34 + l * 0.13 + j, z), Q.identity(), s)); spring.setMatrixAt(i, M.compose(p.set(-0.3, 4.46, z), Q, s.set(1, 1 - l * 0.17, 1))); s.set(1, 1, 1);
      }
      for (let i = 0; i < 8; i++) { const a = -0.6 + (i * 37 % 11) * 0.12 + 0.05 * sin(t * (1.3 + i * 0.3) + i) + (i === 2 ? 0.25 * hard * sin(t * 13) : 0); needle.setMatrixAt(i, M.compose(p.set(5.785, GY + 1.98 - (i >> 2) * 0.46, BENCH.z - 0.78 + (i & 3) * 0.52), Q.setFromEuler(E.set(a, -HP, 0, 'YXZ')), s)); } void J;
      rock.instanceMatrix.needsUpdate = rods.instanceMatrix.needsUpdate = spring.instanceMatrix.needsUpdate = needle.instanceMatrix.needsUpdate = true;
    } };
}
// slow breaths of steam in the room
function mist(n) {
  const P = new Float32Array(n * 3), S = new Float32Array(n * 2), g = new THREE.BufferGeometry(); for (let i = 0; i < n; i++) { const a = (i * 0.618) % 1, b = (i * 0.381 + 0.2) % 1; P.set([i % 3 ? 1.4 + a * 2.2 : -3.4 + a * 1.6, i % 4 ? 0.3 + b * 2.4 : 4.6, -8 + ((i * 0.734) % 1) * 15], i * 3); S.set([a, b], i * 2); }
  g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('aS', new THREE.BufferAttribute(S, 2)); const m = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uT: { value: 0 }, uK: { value: 0.075 }, uC: { value: new THREE.Color('#c9a988') } },
    vertexShader: 'attribute vec2 aS; uniform float uT, uK; varying float vA; void main() { float t = fract(aS.x + uT * (.05 + aS.y * .05)); vec3 p = position + vec3(sin(aS.y * 40. + t * 5.) * .3, t * 2.2, cos(aS.x * 60. + t * 3.) * .3); vec4 q = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * q; gl_PointSize = min(520., (.5 + t * 1.5) * projectionMatrix[1][1] * 420. / max(.4, -q.z)); vA = smoothstep(0., .2, t) * (1. - t) * uK * smoothstep(.6, 2., -q.z); }',
    fragmentShader: 'uniform vec3 uC; varying float vA; void main() { vec2 q = gl_PointCoord - .5; float a = smoothstep(.5, .0, length(q)); a *= a * vA; if (a < .002) discard; gl_FragColor = vec4(uC * a, 1.); }', blending: THREE.AdditiveBlending })); m.frustumCulled = false; m.renderOrder = 5; return m;
}
// geometry, materials and textures of a set, gone
function sweep(g) { g.removeFromParent(); g.traverse((o) => { o.geometry?.dispose(); if (o.isInstancedMesh) o.dispose(); for (const m of Array.isArray(o.material) ? o.material : o.material ? [o.material] : []) m.dispose(); }); g.clear(); }

// what metal sees in there: a dark room with a few warm lamps, a strip of cold light and the glow of the plates
function studio(renderer) {
  const s = new THREE.Scene(), G = new THREE.BoxGeometry(1, 1, 1), M = [], add = (hex, k, x, y, z, w, h, d, side) => { const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(hex).multiplyScalar(k), side: side || THREE.FrontSide }); M.push(m); const b = new THREE.Mesh(G, m); b.position.set(x, y, z); b.scale.set(w, h, d); s.add(b); };
  add('#1a2322', 1, 0, 0, 0, 20, 20, 20, THREE.BackSide); add('#3a3227', 1, 0, -9.9, 0, 20, 0.1, 20); add('#ffc27a', 26, 2, 7, 1, 1.6, 0.2, 1.6); add('#ffb060', 9, 9, 2, -4, 0.2, 1.4, 1.2); add('#ffb060', 9, -9, 2.5, 3, 0.2, 1.4, 1.2); add('#bfe2ff', 7, -5, 8.5, -6, 0.5, 0.2, 7); add('#8a7a60', 1.2, 0, 1, 9.9, 9, 4, 0.1);
  const pm = new THREE.PMREMGenerator(renderer), rt = pm.fromScene(s, 0.03); pm.dispose(); G.dispose(); for (const m of M) m.dispose(); return rt;
}

// ================================================================================================ the fire of six years ago: never seen, only what reflects it
// facade: red = openings, green = letters of the sign, blue = walls; 12 m wide, 9 m high
function facade() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 384; const x = c.getContext('2d'), px = (m) => 256 + m * 42.67, py = (m) => 384 - m * 42.67, box = (col, a, b, w, h) => { x.fillStyle = col; x.fillRect(px(a), py(b + h), w * 42.67, h * 42.67); };
  x.fillStyle = '#000'; x.fillRect(0, 0, 512, 384); x.fillStyle = '#00f'; x.beginPath(); x.moveTo(px(-4.6), py(0)); x.lineTo(px(-4.6), py(5.4)); x.lineTo(px(-1.4), py(5.4)); x.lineTo(px(0), py(6.3)); x.lineTo(px(1.4), py(5.4)); x.lineTo(px(4.6), py(5.4)); x.lineTo(px(4.6), py(0)); x.fill();
  box('#f0f', -1.7, 0, 3.4, 3.1); for (const a of [-4.1, 2.5]) box('#f0f', a, 1.1, 1.6, 1.7); for (const a of [-3.9, 2.9]) box('#f0f', a, 4.35, 1.0, 0.7); x.fillStyle = '#008'; for (const a of [-3.35, 3.25]) x.fillRect(px(a), py(2.8), 4, 73); for (const b of [0.8, 1.6, 2.4]) x.fillRect(px(-1.7), py(b), 146, 4);
  x.globalCompositeOperation = 'lighter'; x.fillStyle = '#0f0'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = '400 33px Anton,Impact,"Arial Black",sans-serif'; x.fillText('MONTERO Y QUINTANA', 256, py(3.72), 330); return new THREE.CanvasTexture(c);
}
const FIRE = `${GN}
uniform sampler2D tF; uniform float uT, uZ, uRun, uX, uK;
vec3 ember(float k) { return vec3(1., .2, .03) * k * 1.7 + vec3(1., .55, .12) * k * k * 1.6 + vec3(1., .9, .5) * k * k * k * k * 2.; }
float bar(vec2 p, vec2 a, vec2 b, float r) { vec2 q = p - a, d = b - a; return length(q - d * clamp(dot(q, d) / dot(d, d), 0., 1.)) - r; }
vec3 blaze(vec2 p) {
  vec2 u = vec2(p.x / 12. + .5, p.y / 9.); vec3 T = step(0., p.y) * step(abs(u.x - .5), .5) * step(u.y, 1.) * texture2D(tF, u).rgb;
  float a = gf(vec3(p.x * .8, p.y * .5 - uT * 2.6, uT * .5)), b = gf(vec3(p.x * 2.3, p.y * 1.5 - uT * 5.2, uT)), r = p.y - 5.4 + abs(p.x) * .06, tip = clamp(a * 1.5 + b * .7 - .55 - max(r, 0.) * .26, 0., 1.) * smoothstep(-.5, .5, r) * smoothstep(5.6, 3.4, abs(p.x)) * step(0., p.y), op = T.r * clamp(a * 1.1 + b * .7 - .28, 0., 1.);
  float s = gf(vec3(p.x * .35 - uT * .2, p.y * .3 - uT * .5, 4.)); vec3 c = vec3(.01, .011, .018) + vec3(.62, .15, .03) * exp(-max(r, 0.) * .3) * s * s * 1.5 * step(0., p.y);
  c = mix(c, vec3(.085, .034, .018) * (.5 + b) * (1.2 - .1 * p.y), T.b); c += ember(op) * 1.5 + ember(tip); c = mix(c, vec3(1., .42, .12) * (.5 + b * .9), T.g * .9);
  if (uRun > 0.) { vec2 q = p - vec2(uX, 0.); float w = sin(uT * 13.), d = bar(q, vec2(0., .95), vec2(-.12, 1.42), .15); d = min(d, bar(q, vec2(-.17, 1.68), vec2(-.17, 1.7), .13)); d = min(d, bar(q, vec2(0., .95), vec2(.24 * w, .5), .085)); d = min(d, bar(q, vec2(.24 * w, .5), vec2(.24 * w + .22 + .1 * w, .1), .07)); d = min(d, bar(q, vec2(0., .95), vec2(-.24 * w, .5), .085)); d = min(d, bar(q, vec2(-.24 * w, .5), vec2(-.24 * w + .22 - .1 * w, .1), .07)); d = min(d, bar(q, vec2(-.1, 1.38), vec2(.2 * w - .1, 1.05), .055)); d = min(d, bar(q, vec2(-.1, 1.38), vec2(-.2 * w - .1, 1.05), .055)); c = mix(vec3(.006, .004, .004), c, smoothstep(0., .06, d)); }
  return c * uK;
}
vec3 mirror(vec3 P, vec3 r) { float s = (uZ - P.z) / (abs(r.z) < 1e-4 ? 1e-4 : r.z); if (s < 0.) return vec3(.008, .009, .014); vec3 h = P + r * s; return blaze(vec2(uZ > 0. ? -h.x : h.x, h.y)); }`;
function buildFire(low, env) {
  const g = new THREE.Group(), tF = facade(), U = { tF: { value: tF }, uT: { value: 0 }, uZ: { value: 9 }, uRun: { value: 0 }, uX: { value: 0 }, uK: { value: 1 }, uS: { value: -9 } }; g.name = 'intro-fuego';
  const VS = 'varying vec3 vW, vNw; varying vec2 vU; void main() { vU = uv; vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; vNw = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * w; }', END = '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n';
  // everything is written in the space of the set: uO is its origin
  const O = { value: V() }, mk = (fs, extra = {}) => new THREE.ShaderMaterial({ uniforms: { ...U, uO: O }, vertexShader: VS, fragmentShader: 'varying vec3 vW, vNw; varying vec2 vU; uniform vec3 uO; uniform float uS;\n' + FIRE + fs, ...extra });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(26, 20).rotateX(-HP), mk(`
    vec3 rings(vec2 p, vec2 c, float t0, float k) { float a = uT - t0; if (a < 0. || a > 3.5) return vec3(0.); vec2 d = p - c; float r = length(d), w = r - a * 1.05; float h = cos(w * 26.) * exp(-abs(w) * 9.) * exp(-a * 1.4) * k; return vec3(d / max(r, .01) * h, h); }
    void main() {
      vec3 P = vW - uO, v = normalize(vW - cameraPosition); vec2 p = P.xz; float d = length(vW - cameraPosition);
      float m = gf(vec3(p * .85, 2.3)) + .3 * exp(-dot(p - vec2(.1, .2), p - vec2(.1, .2)) * .33), wet = smoothstep(.565, .585, m), rim = smoothstep(.54, .565, m) - wet;
      vec2 n = vec2(gn(vec3(p * 3.2, uT * 1.1)) - .5, gn(vec3(p * 3.2 + 9., uT * 1.1)) - .5) * .02; for (int i = 0; i < 5; i++) { float k = float(i); n += rings(p, vec2(fract(k * .755) * 2.6 - 1.3, fract(k * .57) * 1.8 - .8), fract(k * .53) * 1.4 + 1.2 * floor(uT / 2.6), .05).xy; } n += rings(p, vec2(.22, .55), uS, .9).xy;
      vec3 N = normalize(vec3(n.x, 1., n.y)), r = reflect(v, N); r.y = abs(r.y); float F = .04 + .96 * pow(1. - max(dot(-v, N), 0.), 4.);
      vec3 water = mirror(P, r) * (.25 + .85 * F) + vec3(.004, .005, .008);
      float g1 = gn(vec3(p * 70., 1.)), g2 = gn(vec3(p * 19., 5.)); vec3 N2 = normalize(vec3((g1 - .5) * .55 + (g2 - .5) * .2, 1., (gn(vec3(p * 70., 8.)) - .5) * .55)), r2 = reflect(v, N2); r2.y = abs(r2.y); vec3 road = vec3(.011, .011, .013) * (.5 + g1) + mirror(P, r2) * (.05 + .3 * F) * (.35 + g2);
      vec3 c = mix(road * (1. - rim * .5), water, wet); gl_FragColor = vec4(mix(c, vec3(.012, .009, .009), smoothstep(5., 11., d)), 1.);${END}}`)); g.add(ground);
  // the welding mask he had just put down
  const K = new Forge(low), sh = (u, v) => { const a = u * 1.25, y = v * 0.3, r = 0.125 + 0.02 * sin(v * Math.PI) - (v < 0.35 ? (0.35 - v) * 0.12 : 0) - (v > 0.8 ? (v - 0.8) * 0.2 : 0), f = 1 + 0.22 * (1 - Math.abs(u)) * (v < 0.5 ? 1 : 1 - (v - 0.5) * 0.8); return [sin(a) * r, y, cos(a) * r * f - 0.02]; };
  const nu = low ? 10 : 26, nv = low ? 7 : 16; K.use('#1a1e21', 0.32, 0.2); for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const f = (a, b) => sh(a / nu * 2 - 1, b / nv), n = (a, b) => { const e = 0.6, q = nrm(crs(sub(f(a + e, b), f(a - e, b)), sub(f(a, b + e), f(a, b - e)))); return q; }, A = [f(i, j), n(i, j)], B = [f(i + 1, j), n(i + 1, j)], C = [f(i + 1, j + 1), n(i + 1, j + 1)], D = [f(i, j + 1), n(i, j + 1)]; K.v(...A); K.v(...B); K.v(...C); K.v(...A); K.v(...C); K.v(...D); }
  K.use('#0c0e10', 0.4, 0.3).box(0, 0.185, 0.15, 0.142, 0.018, 0.03, 0.005).box(0, 0.075, 0.156, 0.142, 0.018, 0.03, 0.005); for (const s of [-1, 1]) K.box(s * 0.066, 0.13, 0.153, 0.016, 0.1, 0.03, 0.005); for (const s of [-1, 1]) K.use(STEEL, 0.3, 0.9).cyl([s * 0.12, 0.2, 0.045], [s, 0, 0.3], 0.014, 0.02, 10); K.use('#c9862e', 0.55, 0.05).box(0.075, 0.262, 0.09, 0.05, 0.03, 0.01, 0.002);
  const mask = new THREE.Group(), shell = new THREE.Mesh(K.geo(0), plate({ env, envK: 0.12, wear: 0.7, side: THREE.DoubleSide })); mask.add(shell);
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(0.118, 0.094, 1, 1).translate(0, 0.13, 0.164), mk(`void main() { vec3 P = vW - uO, v = normalize(vW - cameraPosition), N = normalize(vNw + vec3((vU.x - .5) * .34, (vU.y - .5) * .26, 0.)), r = reflect(v, N); float sc = smoothstep(.62, .66, gn(vec3(vU * vec2(9., 60.), 3.))) * .25; vec3 c = mirror(P, r) * vec3(1., .86, .62) * (.95 - sc) + vec3(.006, .016, .009); vec2 e = smoothstep(vec2(0.), vec2(.03), vU) * smoothstep(vec2(0.), vec2(.03), 1. - vU); gl_FragColor = vec4(c * (.35 + .65 * e.x * e.y), 1.);${END}}`)); mask.add(glass); mask.position.set(0.1, 0.012, 0); mask.rotation.set(-0.2, 0.12, 0.1); g.add(mask);
  const n = low ? 26 : 70, P = new Float32Array(n * 3), S = new Float32Array(n), eg = new THREE.BufferGeometry(); for (let i = 0; i < n; i++) { P.set([((i * 0.7549) % 1 - 0.5) * 3.4, (i * 0.27) % 1 * 0.2, ((i * 0.5698) % 1 - 0.5) * 3], i * 3); S[i] = (i * 0.733) % 1; } eg.setAttribute('position', new THREE.BufferAttribute(P, 3)); eg.setAttribute('aS', new THREE.BufferAttribute(S, 1));
  const sparks = new THREE.Points(eg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: U, vertexShader: 'attribute float aS; uniform float uT; varying float vA; void main() { float t = fract(aS + uT * (.16 + aS * .2)); vec3 p = position + vec3(sin(t * 7. + aS * 30.) * .16 + t * .5, t * 1.5, cos(t * 6. + aS * 50.) * .14); vec4 q = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * q; gl_PointSize = clamp((.004 + .008 * aS) * projectionMatrix[1][1] * 420. / max(.2, -q.z), 1.5, 15.); vA = (1. - t) * smoothstep(0., .08, t) * (.5 + .5 * sin(uT * 22. + aS * 90.)); }', fragmentShader: 'varying float vA; void main() { float a = smoothstep(.5, .1, length(gl_PointCoord - .5)) * vA; gl_FragColor = vec4(vec3(1., .42, .1) * a * 3., 1.); }' })); sparks.frustumCulled = false; g.add(sparks);
  return { group: g, mask, U, O, dispose() { tF.dispose(); sweep(g); } };
}

// ================================================================================================ things of the dawn: the ferry, the crane of the tow truck, an aerial
// «La Puntual»: bow to +z, the water at y 0, the open deck for cars at y DECK
const DECK = 1.9, HB = (z) => (z > 9 ? lerp(4, 3.1, (z - 9) / 7) : z < -13 ? lerp(4, 3.6, (-13 - z) / 3) : 4);
function buildFerry(low, map) {
  const g = new THREE.Group(), K = new Forge(low), st = []; g.name = 'intro-ferry'; for (let z = -16; z <= 16; z += low ? 4 : 2) st.push(z);
  for (let i = 1; i < st.length; i++) for (const s of [-1, 1]) { const a = st[i - 1], b = st[i], wa = HB(a), wb = HB(b), bow = (z) => (z > 13 ? 0.45 : 0), f = (y0, y1, k0, k1) => K.face([[s * wa * k0, y0, a], [s * wb * k0, y0, b], [s * wb * k1, y1, b], [s * wa * k1, y1, a]], [s, 0, 0]); K.use(RED, 0.6, 0.1); f(-1.4, 0.35, 0.86, 0.97); K.use(LIME, 0.5, 0.05); f(0.35, 0.47, 0.97, 0.975); K.use(HULL, 0.45, 0.15); f(0.47, DECK, 0.975, 1); K.use(LIME, 0.5, 0.05); f(DECK, DECK + 1.0 + bow(b), 1, 1); K.face([[s * (wa - 0.12), DECK, a], [s * (wb - 0.12), DECK, b], [s * (wb - 0.12), DECK + 1.0, b], [s * (wa - 0.12), DECK + 1.0, a]], [-s, 0, 0]); K.use('#7a5230', 0.6, 0).tube([[s * (wa - 0.06), DECK + 1.04, a], [s * (wb - 0.06), DECK + 1.04, b]], 0.07, 8, { soft: 0 }); K.use('#3f4f4d', 0.7, 0.3, 2).face([[0, DECK, a], [s * wa, DECK, a], [s * wb, DECK, b], [0, DECK, b]], Y); K.use('#14181a', 0.8, 0).tube([[s * wa * 1.01, DECK - 0.25, a], [s * wb * 1.01, DECK - 0.25, b]], 0.09, 6, { soft: 0 }); }
  K.use(HULL, 0.45, 0.15).face([[-3.45, -1.4, -16], [3.45, -1.4, -16], [3.6, DECK + 1, -16], [-3.6, DECK + 1, -16]], [0, 0, -1]).face([[-2.9, -1.4, 16], [2.9, -1.4, 16], [3.1, DECK, 16], [-3.1, DECK, 16]], Z);
  for (const s of [-1, 1]) K.use(LIME, 0.5, 0.05).box(s * 2.72, DECK + 0.75, 15.9, 0.55, 1.5, 0.3, 0.04); K.use(BRASS, 0.6, 0, 0); for (const x of [-1.2, 1.2]) K.box(x, DECK + 0.006, 5.5, 0.1, 0.012, 19, 0);
  // deckhouse with lit windows, wheelhouse, funnel with the red line, mast, rafts
  K.use(LIME, 0.5, 0.05).box(0, DECK + 1.25, -9.8, 7.0, 2.5, 9.6, 0.08).box(0, DECK + 2.56, -9.6, 7.5, 0.14, 10.6, 0.04).box(0, DECK + 3.45, -6.6, 4.6, 1.7, 2.8, 0.1).box(0, DECK + 4.36, -6.5, 5.3, 0.14, 3.4, 0.04); K.use('#123039', 0.2, 0.2);
  const pane = (x, y, z, w, h, d) => { K.use('#0e1b20', 0.35, 0.3).box(x, y, z, w + (w > 0.05 ? 0.14 : 0), h + 0.14, d + (d > 0.05 ? 0.14 : 0), 0); K.use('#ffc873', 0.85, 0, 3).box(x, y, z, w + (w > 0.05 ? 0 : 0.03), h, d + (d > 0.05 ? 0 : 0.03), 0); };
  for (const s of [-1, 1]) for (let i = 0; i < 6; i++) pane(s * 3.5, DECK + 1.5, -13.6 + i * 1.5, 0.03, 0.72, 0.95); for (let i = 0; i < 4; i++) if (i !== 1) pane(-2.4 + i * 1.6, DECK + 1.5, -5.0, 0.95, 0.72, 0.03); K.use('#6b4a2c', 0.6, 0).box(-0.8, DECK + 1.0, -4.98, 0.9, 2.0, 0.06, 0.02);
  for (let i = 0; i < 5; i++) { K.use('#0b1518', 0.12, 0.3).box(-1.8 + i * 0.9, DECK + 3.62, -5.19, 0.76, 0.8, 0.04, 0.01); K.use('#ffb35c', 0.16, 0, 3).box(-1.8 + i * 0.9, DECK + 3.5, -5.17, 0.7, 0.46, 0.02, 0); } for (const s of [-1, 1]) for (const z of [-5.9, -7.1]) K.use('#0b1518', 0.12, 0.3).box(s * 2.3, DECK + 3.62, z, 0.04, 0.8, 0.96, 0.01);
  K.use(HULL, 0.45, 0.2).lathe([0, DECK + 2.6, -11.6], Y, [[0.95, 0], [0.85, 1.7], [0.7, 1.7], [0.7, 1.4], [0, 1.4]], 24); K.use(RED, 0.5, 0.1).lathe([0, DECK + 2.6, -11.6], Y, [[0.925, 0.8], [0.93, 0.8], [0.91, 1.16], [0.89, 1.16]], 24); K.use(LIME, 0.5, 0.1).cyl([0, DECK + 4.4, -7.2], Y, 0.06, 0.85, 8).box(0, DECK + 4.8, -7.2, 1.3, 0.06, 0.06, 0.01); K.use('#fff2cf', 2.4, 0, 3).box(0, DECK + 5.24, -7.2, 0.16, 0.16, 0.16, 0); K.use('#39ff7a', 1.6, 0, 3).box(-2.72, DECK + 4.1, -5.4, 0.1, 0.16, 0.2, 0); K.use('#ff3a24', 1.6, 0, 3).box(2.72, DECK + 4.1, -5.4, 0.1, 0.16, 0.2, 0);
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) K.use('#eef0ea', 0.5, 0).cyl([s * 3.1, DECK + 2.95, -13.6 + i * 1.7], Z, 0.3, 1.1, 14, 0.06); for (const s of [-1, 1]) for (const z of [-2, 4.6]) K.use('#d9602a', 0.6, 0).hoop([s * (HB(z) - 0.2), DECK + 0.62, z], X, 0.29, 0.065, 20, 8); K.use('#6b4a2c', 0.65, 0); for (const z of [0.4, 2.6]) K.box(3.35, DECK + 0.44, z, 0.42, 0.06, 1.7, 0.01).box(3.35, DECK + 0.21, z, 0.3, 0.42, 0.1, 0.01);
  K.use('#c9a46a', 0.9, 0, 4); for (let i = 0; i < 4; i++) K.hoop([-3.1, DECK + 0.05 + i * 0.07, 12.4], Y, 0.36 - i * 0.02, 0.04, 22, 6); K.use(DARK, 0.5, 0.5); for (const s of [-1, 1]) for (const z of [11.4, -14.6]) K.cyl([s * (HB(z) - 0.42), DECK, z - 0.2], Y, 0.09, 0.42, 10).cyl([s * (HB(z) - 0.42), DECK, z + 0.2], Y, 0.09, 0.42, 10); K.use('#8b5a3a', 0.8, 0, 4).box(-2.6, DECK + 0.36, 1.2, 1.1, 0.72, 0.9, 0.02).box(-2.5, DECK + 0.98, 1.3, 0.8, 0.5, 0.7, 0.02); K.use('#3f8a8a', 0.6, 0.1).box(-2.7, DECK + 0.3, 2.6, 0.9, 0.6, 1.0, 0.03);
  const mat = plate({ wear: 0.45, lamp: 1.6 }), hull = new THREE.Mesh(K.geo(0.42), mat); hull.castShadow = hull.receiveShadow = !low; g.add(hull);
  g.add(tags(map, [['boat', [-3.97, 1.18, 7.2], [0, 0, 1], Y, 3.6, 0.63], ['boat', [3.97, 1.18, 7.2], [0, 0, -1], Y, 3.6, 0.63], ['boat', [0, 1.6, -16.03], [-1, 0, 0], Y, 3.4, 0.6], ['port', [0, 1.05, -16.03], [-1, 0, 0], Y, 2.1, 0.6]]));
  const R = new Forge(low); R.use('#53605d', 0.6, 0.4, 2).box(0, -0.06, 2.3, 4.7, 0.12, 4.6, 0.02); R.use(BRASS, 0.55, 0.05).box(0, 0.006, 4.4, 4.7, 0.01, 0.3, 0); for (const s of [-1, 1]) R.use(DARK, 0.5, 0.5).box(s * 2.3, 0.1, 2.3, 0.1, 0.2, 4.6, 0.02); const ramp = new THREE.Group(), rm = new THREE.Mesh(R.geo(0), mat); rm.castShadow = rm.receiveShadow = !low; ramp.add(rm); ramp.position.set(0, DECK, 16); ramp.rotation.x = -1.25; g.add(ramp);
  // white water: along the sides and behind
  const wk = new THREE.Mesh(new THREE.PlaneGeometry(26, 74, 1, 1).rotateX(-HP).translate(0, 0.1, -20), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uT: { value: 0 }, uK: { value: 1 }, uC: { value: new THREE.Color('#e9dcd2') } }, vertexShader: 'varying vec3 vP; void main() { vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `varying vec3 vP; uniform float uT, uK; uniform vec3 uC; ${GN} void main() { float z = vP.z, x = abs(vP.x), s = 16. - z, w = 3.4 + s * .12; float n = gf(vec3(vP.x * .9, z * .5 + uT * 3., uT * .3)), v = smoothstep(.9 + s * .02, 0., abs(x - w)) * smoothstep(0., 3., s) * exp(-s * .045), t = z < -15. ? smoothstep(3.4 - z * .02, 0., x) * exp((z + 15.) * .045) : 0.; float a = smoothstep(.42, .78, n + (v + t) * .42) * clamp(v * 1.4 + t, 0., 1.) * uK; a *= smoothstep(-57., -40., z); if (a < .01) discard; gl_FragColor = vec4(uC, a * .85);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}` })); wk.renderOrder = 2; g.add(wk);
  return { group: g, ramp, wake: wk, mat, dispose() { sweep(g); } };
}
// what turns a Dromedario into a crane: jib, winch, hook, lights on the roof (axes of the car)
function buildCrane(low, map) {
  const K = new Forge(low), g = new THREE.Group(); K.use(RED, 0.4, 0.15); for (const s of [-1, 1]) { K.tube([[s * 0.52, 0.95, -0.95], [s * 0.3, 2.2, -1.25]], 0.05, 8, { soft: 0 }).tube([[s * 0.3, 0.95, -1.7], [s * 0.2, 2.1, -2.5], [s * 0.1, 2.5, -3.05]], 0.06, 8, { soft: 0.2 }).tube([[s * 0.3, 2.2, -1.25], [s * 0.15, 2.35, -2.7]], 0.035, 6, { soft: 0 }); K.box(s * 0.92, 1.24, -1.62, 0.1, 0.3, 1.7, 0.02); } K.box(0, 1.0, -1.35, 1.5, 0.16, 0.9, 0.03).box(0, 2.18, -1.25, 0.75, 0.1, 0.1, 0.02).box(0, 2.48, -3.02, 0.3, 0.14, 0.2, 0.03);
  K.use(DARK, 0.45, 0.6).cyl([-0.24, 1.26, -1.35], X, 0.16, 0.48, 18); K.use('#9aa1a3', 0.35, 0.9); for (let i = 0; i < 7; i++) K.hoop([-0.18 + i * 0.06, 1.26, -1.35], X, 0.165, 0.014, 18, 5); K.tube([[0, 1.42, -1.38], [0, 2.52, -3.0], [0, 2.5, -3.14], [0, 1.5, -3.14]], 0.012, 5, { soft: 0.06 }); K.use(BRASS, 0.35, 0.8).box(0, 1.46, -3.14, 0.1, 0.16, 0.07, 0.02).tube([[0, 1.38, -3.14], [0, 1.26, -3.14], [0.07, 1.18, -3.14], [0.13, 1.25, -3.14], [0.11, 1.3, -3.14]], 0.018, 7, { soft: 0.05 });
  K.use('#15181a', 0.5, 0.2).box(0, 1.875, 0.2, 1.14, 0.05, 0.24, 0.01); const D = new Forge(low); D.use('#ff9a1c', 1, 0, 3); for (const s of [-1, 1]) D.box(s * 0.4, 1.95, 0.2, 0.3, 0.11, 0.2, 0.02); const mat = plate({ wear: 0.4, lamp: 1 }), glow = plate({ wear: 0, lamp: 0.5 }), a = new THREE.Mesh(K.geo(0), mat), b = new THREE.Mesh(D.geo(0), glow); a.castShadow = !low; g.add(a, b);
  g.add(tags(map, [['ferrer', [0.975, 1.24, -1.62], [0, 0, -1], Y, 1.32, 0.29], ['ferrer', [-0.975, 1.24, -1.62], [0, 0, 1], Y, 1.32, 0.29], ['ferrer', [1.012, 0.86, 0.6], [0, 0, -1], [0, 1, 0], 1.0, 0.225], ['ferrer', [-1.012, 0.86, 0.6], [0, 0, 1], [0, 1, 0], 1.0, 0.225]])); return { group: g, glow, dispose() { sweep(g); } };
}
// Gael's whole luggage, the same he left with
function buildBag(low) {
  const K = new Forge(low), geo = new THREE.BoxGeometry(0.23, 0.26, 0.52, 5, 5, 8), a = geo.attributes.position, g = new THREE.Group(); for (let i = 0; i < a.count; i++) { const y = a.getY(i) / 0.13, z = a.getZ(i) / 0.26, e = 1 - 0.3 * Math.abs(z) ** 4; a.setX(i, a.getX(i) * (y > 0 ? 1 - 0.42 * y * y : 1 - 0.16 * y * y) * e); a.setY(i, a.getY(i) * (y > 0 ? 1 - 0.22 * Math.abs(z) ** 3 : 1)); } geo.computeVertexNormals(); g.add(new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: '#4d5a49', roughness: 0.95 })));
  K.use('#a9804e', 0.85, 0, 4); for (const z of [-0.13, 0.13]) for (let i = 0; i < 9; i++) { const f = (k) => { const y = k / 9 * 2 - 1, w = 0.115 * (y > 0 ? 1 - 0.42 * y * y : 1 - 0.16 * y * y) + 0.004; return [w, y * 0.131]; }, [x0, y0] = f(i), [x1, y1] = f(i + 1); for (const s of [-1, 1]) K.face([[s * x0, y0, z - 0.017], [s * x0, y0, z + 0.017], [s * x1, y1, z + 0.017], [s * x1, y1, z - 0.017]], [s, 0.2, 0]); } for (const s of [-1, 1]) K.tube([[s * 0.045, 0.125, -0.13], [s * 0.03, 0.26, -0.07], [s * 0.01, 0.275, 0], [s * 0.03, 0.26, 0.07], [s * 0.045, 0.125, 0.13]], 0.009, 6, { soft: 0.05 }); K.use(BRASS, 0.35, 0.8).box(0, 0.128, 0, 0.012, 0.01, 0.42, 0);
  g.add(new THREE.Mesh(K.geo(0), plate({ wear: 0.3 }))); g.traverse((o) => { if (o.isMesh) o.castShadow = true; }); return g;
}
// a long screwdriver: tip at the origin, handle towards +y
function buildDriver(low) { const K = new Forge(low); K.use('#c6cbcd', 0.18, 1).cyl([0, 0.012, 0], Y, 0.0042, 0.29, 10).box(0, 0.006, 0, 0.009, 0.013, 0.002, 0); K.use('#d8341f', 0.16, 0.05).lathe([0, 0.3, 0], Y, [[0.006, 0], [0.011, 0.006], [0.0125, 0.02], [0.0155, 0.035], [0.0165, 0.07], [0.015, 0.1], [0.0125, 0.113], [0, 0.118]], 8); K.use(BRASS, 0.3, 0.9).cyl([0, 0.292, 0], Y, 0.0085, 0.012, 12); return K; }
// brown paper, string, a label: the lid opens in four flaps; wood shavings and the piston inside
function buildParcel(low, map, env, C) {
  const g = new THREE.Group(), W = 0.27, D = 0.19, H = 0.15, paper = plate({ wear: 0.35 }), K = new Forge(low); g.name = 'intro-paquete'; K.use('#a8763f', 0.85, 0, 4).box(0, 0.004, 0, W, 0.008, D, 0); for (const s of [-1, 1]) K.box(s * W / 2, H / 2, 0, 0.005, H, D, 0).box(0, H / 2, s * D / 2, W, H, 0.005, 0);
  const box = new THREE.Mesh(K.geo(0), paper), flaps = []; box.castShadow = box.receiveShadow = !low; g.add(box); for (const [ax, s, l, w] of [['x', 1, D / 2, W], ['x', -1, D / 2, W], ['z', 1, W / 2, D], ['z', -1, W / 2, D]]) { const F = new Forge(low), sl = l * 0.98; F.use(ax === 'x' ? '#b5824a' : '#9d6d38', 0.85, 0, 4); if (ax === 'x') F.face([[-w / 2, 0, 0], [w / 2, 0, 0], [w / 2 - 0.006, 0, -s * sl], [-w / 2 + 0.006, 0, -s * sl]], Y); else F.face([[0, 0, -w / 2], [0, 0, w / 2], [-s * sl * 0.55, 0, w / 2 - 0.01], [-s * sl * 0.55, 0, -w / 2 + 0.01]], Y); const m = new THREE.Mesh(F.geo(0), plate({ wear: 0.3, side: THREE.DoubleSide })), p = new THREE.Group(); m.castShadow = !low; p.position.set(ax === 'z' ? s * W / 2 : 0, H + (ax === 'x' ? 0.002 : 0), ax === 'x' ? s * D / 2 : 0); p.add(m); g.add(p); flaps.push([p, ax, s]); }
  const S = new Forge(low); S.use('#d9c69a', 0.9, 0, 4); for (const s of [-1, 1]) { S.tube([[s * W / 2 + s * 0.004, 0, 0.012], [s * W / 2 + s * 0.004, H + 0.006, 0.012], [0, H + 0.007, 0.012]], 0.0022, 5, { soft: 0.004 }); S.tube([[-0.03, 0, s * D / 2 + s * 0.004], [-0.03, H + 0.008, s * D / 2 + s * 0.004], [-0.03, H + 0.009, 0]], 0.0022, 5, { soft: 0.004 }); S.tube([[-0.03, H + 0.01, 0.012], [-0.03 + s * 0.03, H + 0.026, 0.03], [-0.03 + s * 0.036, H + 0.01, 0.05]], 0.002, 5, { soft: 0.02 }); } const string = new THREE.Mesh(S.geo(0), paper); g.add(string);
  const lab = tags(map, [['label', [0.052, 0, 0], [1, 0, 0], [0, 0, -1], 0.135, 0.09], ['stamp', [-0.085, 0, 0.012], [1, 0, 0], [0, 0, -1], 0.06, 0.06]]); // on the near flap, it opens with it
  lab.position.set(0, 0.0015, -0.045); flaps[0][0].add(lab);
  const N = new Forge(low), n = low ? 40 : 110; for (let i = 0; i < n; i++) { const a = (i * 0.7549) % 1, b = (i * 0.5698) % 1, r = 0.008 + 0.008 * ((i * 0.27) % 1), x = (a - 0.5) * (W - 0.04), z = (b - 0.5) * (D - 0.04), y = 0.052 + 0.03 * ((i * 0.77) % 1) - 0.03 * Math.exp(-(x * x + z * z) * 500), t = [], h = i * 2.4; for (let j = 0; j <= 9; j++) { const q = j / 9 * 5.4; t.push([x + cos(h) * cos(q) * r + sin(h) * j * 0.0016, y + sin(q) * r, z + sin(h) * cos(q) * r - cos(h) * j * 0.0016]); } N.use(['#d8b37a', '#c99a5c', '#e3c794'][i % 3], 0.8, 0, 4).tube(t, 0.0017, 4, { soft: 0 }); } const curls = new THREE.Mesh(N.geo(0), plate({ wear: 0.2 })); curls.receiveShadow = !low; g.add(curls);
  const piece = buildPiece(env, C); g.add(piece);
  return { group: g, flaps, string, piece, H, open(k) { for (let i = 0; i < 4; i++) { const [p, ax, s] = flaps[i], e = ease(clamp(k * 1.7 - (i < 2 ? 0 : 0.5), 0, 1)) * (2.1 + i * 0.12); p.rotation[ax] = ax === 'x' ? s * e : -s * e; } } };
}
// the piston of the story: engines.js makes it; the crown is turned here, close enough for the lens, with the mark and the nick of the punch
function crown(low) {
  const n = low ? 256 : 768, mk = (srgb, f) => { const c = document.createElement('canvas'); c.width = c.height = n; const x = c.getContext('2d'); x.scale(n / 768, n / 768); f(x); const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; }; let q = 7; const r = () => (q = (q * 16807) % 2147483647) / 2147483647;
  const M = (x, dx, dy) => { x.beginPath(); x.moveTo(262 + dx, 508 + dy); x.lineTo(278 + dx, 262 + dy); x.lineTo(384 + dx, 410 + dy); x.lineTo(490 + dx, 262 + dy); x.lineTo(506 + dx, 508 + dy); x.moveTo(500 + dx, 420 + dy); x.lineTo(548 + dx, 402 + dy); x.stroke(); }, rings = (x, a, b, k) => { for (let i = 0; i < 190; i++) { const v = a + r() * b | 0; x.strokeStyle = `rgba(${v},${v},${v},${k})`; x.lineWidth = 0.7 + r() * 2.2; x.beginPath(); x.arc(384, 384, 4 + i * 2, r() * 6.3, r() * 6.3 + 3 + r() * 4); x.stroke(); } }, scr = (x, col, m) => { x.strokeStyle = col; for (let i = 0; i < m; i++) { const a = r() * 768, b = r() * 768, t = r() * 6.3, l = 14 + r() * 90; x.lineWidth = 0.6 + r() * 1.4; x.beginPath(); x.moveTo(a, b); x.lineTo(a + cos(t) * l, b + sin(t) * l); x.stroke(); } };
  const map = mk(true, (x) => { x.fillStyle = '#b9b7b0'; x.fillRect(0, 0, 768, 768); rings(x, 130, 110, 0.4); const g = x.createRadialGradient(384, 384, 210, 384, 384, 384); g.addColorStop(0, 'rgba(40,30,20,0)'); g.addColorStop(1, 'rgba(38,27,18,.62)'); x.fillStyle = g; x.fillRect(0, 0, 768, 768); for (let i = 0; i < 26; i++) { const a = r() * 768, b = r() * 768, s = 16 + r() * 70, h = x.createRadialGradient(a, b, 0, a, b, s); h.addColorStop(0, 'rgba(48,32,20,.3)'); h.addColorStop(1, 'rgba(48,32,20,0)'); x.fillStyle = h; x.fillRect(0, 0, 768, 768); } scr(x, 'rgba(235,232,222,.5)', 46); scr(x, 'rgba(40,34,30,.4)', 30); x.lineCap = x.lineJoin = 'round'; x.lineWidth = 34; x.strokeStyle = 'rgba(30,24,19,.55)'; M(x, 0, 0); x.lineWidth = 25; x.strokeStyle = '#1d1814'; M(x, 0, 0); }), bump = mk(false, (x) => { x.fillStyle = '#a0a0a0'; x.fillRect(0, 0, 768, 768); rings(x, 120, 80, 0.45); scr(x, 'rgba(70,70,70,.5)', 40); x.lineCap = x.lineJoin = 'round'; for (const [w, c] of [[42, '#c4c4c4'], [32, '#7a7a7a'], [22, '#0a0a0a']]) { x.lineWidth = w; x.strokeStyle = c; M(x, 0, 0); } });
  return { map, bumpMap: bump, bumpScale: 2.4, roughness: 0.44, metalness: 0.5 };
}
function buildPiece(env, C) {
  const g = new THREE.Group(), m = ENGINES.buildPiston({ mark: false, env, envK: 0.9 }); m.castShadow = true; g.add(m); g.add(new THREE.Mesh(new THREE.CircleGeometry(0.0398, 56).rotateX(-HP).translate(0, 0.0368, 0), new THREE.MeshStandardMaterial({ ...C, envMap: env, envMapIntensity: 0.9 }))); return g;
}

// ================================================================================================ the shots
// { dur, hour: [from, to], enter(I, S), update(I, S, t, k, dt), leave(I, S), say: [[second, speaker, text, ms]] } · t = seconds of the shot, k = 0..1
// In the engine room I._in() takes coordinates of the set. HERE: where Gael stands to listen, and where he stands at the bench.
const ROOT = [520, 1000, -200], HERE = { x: 1.8, z: CZ(3) + 0.35, h: Math.PI }, AT = { x: 4.0, z: BENCH.z + 0.02, h: HP }, FIRE_AT = [60, 0, 0];
const FERRY_X = 658.5, QUAY = { x: 470, z: -394 }, FERRY_IN = QUAY.x + 16.6, FOOT = QUAY.x - 3.75; // the ramp comes down on the quay at x FOOT
const rampY = (x) => (x < FOOT ? 0 : x < QUAY.x + 0.6 ? (x - FOOT) / (QUAY.x + 0.6 - FOOT) * (SEA + DECK) : SEA + DECK);
const SHOTS = [
  { // black, and an engine
    id: 'negro', dur: 1.9, hour: [3.2, 3.2], say: [],
    enter(I) { I.G.fade(1, 0); I._title('SALA DE MÁQUINAS', 'Carguero «Brisa de Poniente», 03:12'); }, update(I, S, t) { I._in(4.5, 1.1, -8.4, 1.0, 3.3, 0, 40, 0.2); I._beat(0.8); if (t > 1.5 && !S.in) { S.in = 1; I._title(null); I.G.fade(0, 0.8); } }, leave(I) { I._title(null); I.G.fade(0, 0.4); },
  },
  { // the size of it: from the flywheel up to the man on the gallery
    id: 'sala', dur: 4.8, hour: [3.2, 3.2], say: [],
    enter(I) { I._at(HERE.x, HERE.z, HERE.h); I._light('sala'); },
    update(I, S, t, k) { const e = ease(k); I._in(lerp(4.55, 4.35, e), lerp(0.95, 4.9, e), lerp(-8.7, -5.4, e), lerp(0.4, 1.35, e), lerp(2.3, 3.7, e), lerp(-3.4, 1.0, e), lerp(50, 38, e), 0.2); I._listen(1); I._beat(1); },
  },
  { // valve gear, near enough to smell it
    id: 'valvulas', dur: 1.7, hour: [3.2, 3.2], say: [],
    enter(I) { I._light('valvulas'); }, update(I, S, t, k) { I._in(lerp(1.25, 1.2, k), lerp(5.75, 5.6, k), lerp(-3.5, -2.7, k), 0.95, 4.45, 0.6, 38, 0.1); I._listen(1); I._beat(1.25); },
  },
  { // he listens. The rest of the ship goes away
    id: 'oido', dur: 5.9, hour: [3.2, 3.2], say: [[2.2, 'Jefe', '¿Qué dice?', 1200], [3.55, 'Gael', 'El cuatro. Nos dura hasta el jueves.', 2250]],
    enter(I, S) { I._light('oido'); S.open = 0; I._muffle(0.22, 1.1); },
    update(I, S, t, k) { const e = ease(k); I._in(lerp(1.62, 1.72, e), lerp(4.3, 4.27, e), lerp(-0.62, -0.12, e), lerp(1.46, 1.56, e), 4.17, 1.2, lerp(31, 28, e), 0.05); S.open = seg(t, 3.15, 3.35); I._listen(1 - seg(t, 4.5, 5.5), S.open); if (S.open > 0) I._look(4.6, 1.7, -0.3); if (t > 3.2 && !S.back) { S.back = 1; I._muffle(1, 0.12); } I._beat(t < 3.2 ? 0.22 : 1); if ((S.kn = (S.kn || 0.5) - I.dt) <= 0) { S.kn = 0.95; I._snd('clunk', { volume: t < 3.2 ? 0.6 : 0.25, pitch: 0.62 }); } },
  },
  { // the parcel lands on the bench; string, paper, shavings
    id: 'paquete', dur: 5.2, hour: [3.2, 3.2], say: [[0.35, 'Jefe', 'Ha subido con el práctico. Viene sin remite.', 2500]],
    enter(I, S) { I._light('banco'); I._at(AT.x, AT.z, AT.h); I._boss(2.75, 6.7, 1.9); const p = I.set.parcel; p.group.visible = true; p.piece.visible = true; p.piece.rotation.set(0.25, 0.5, 1.25); p.piece.quaternion.premultiply(_q.setFromAxisAngle(UP, Math.PI)); p.piece.position.set(0, 0.045, 0).applyQuaternion(p.piece.quaternion); p.piece.position.y += 0.072; p.string.visible = true; p.open(0); },
    update(I, S, t, k) {
      const p = I.set.parcel, e = ease(k), h = t < 0.16 ? 0.13 * (1 - (t / 0.16) ** 2) : 0.012 * pulse(t, 0.16, 0.12); p.group.position.set(ROOT[0] + BENCH.x - 0.1, ROOT[1] + GY + BENCH.h + h, ROOT[2] + BENCH.z); p.group.rotation.y = -HP - 0.1;
      if (t >= 0.16 && !S.hit) { S.hit = 1; I._snd('thud', { volume: 1, pitch: 0.8 }); } if (t > 2.35 && !S.cut) { S.cut = 1; p.string.visible = false; I._snd('ratchet', { volume: 0.35, pitch: 1.7 }); I._snd('page', { volume: 0.8 }); } p.open(clamp((t - 2.45) / 1.35, 0, 1));
      I._in(lerp(4.42, 4.5, e), GY + lerp(1.62, 1.42, e), BENCH.z + lerp(0.5, 0.3, e), BENCH.x - 0.09, GY + BENCH.h + lerp(0.05, 0.09, e), BENCH.z + 0.01, lerp(36, 28, e), 0.05); I._beat(0.7);
      const u = seg(t, 1.0, 1.9), w = seg(t, 2.5, 3.2), m = 0.012 * sin(t * 9) * pulse(t, 1.75, 0.6); // the tip of the screwdriver under the string, a twist; then his hands go to the paper
      I._head(0.55, 0.1); I._reach('r', BENCH.x - lerp(0.42, lerp(0.2, 0.3, w), u), BENCH.h + lerp(0.12, lerp(0.27, 0.16, w), u) + m, BENCH.z + lerp(0.34, lerp(0.05, 0.2, w), u), 0.5, 1); I._reach('l', BENCH.x - lerp(0.36, 0.22, u), BENCH.h + 0.1 + 0.03 * u, BENCH.z - lerp(0.3, 0.19, u), 0.4, 0); I._drive('r', V3.set(BENCH.x - 0.1, GY + BENCH.h + 0.15, BENCH.z - 0.02 + m), w < 0.5);
    },
  },
  { // he holds it up to the lamp
    id: 'pieza', dur: 2.4, hour: [3.2, 3.2], say: [],
    enter(I) { I._light('pieza'); I.set.parcel.string.visible = false; I.set.parcel.open(1); I.set.parcel.piece.visible = false; I.set.piece.visible = true; },
    update(I, S, t, k) { const e = ease(clamp(t / 1.3, 0, 1)), px = lerp(4.5, 4.42, e), py = GY + lerp(1.12, 1.5, e), pz = AT.z + 0.02, g = I.set.piece; g.position.set(ROOT[0] + px, ROOT[1] + py, ROOT[2] + pz); g.rotation.set(0.35 - k * 0.5, -0.9 + k * 1.5, 0.25 - 0.35 * k, 'YXZ'); I._in(5.04 - k * 0.05, GY + 1.39 + k * 0.03, AT.z - lerp(0.56, 0.4, k), 4.26, GY + lerp(1.48, 1.585, e), AT.z + 0.03, 36, 0.05); I._look(px, py - GY + 0.05, pz); I._head(-0.02, 0.05); I._reach('r', px - 0.03, py - GY - 0.13, pz + 0.05, 0.5, 0); I._reach('l', px - 0.05, py - GY - 0.11, pz - 0.09, 0.45, 0); I._beat(0.6); },
  },
  { // the mark. Then the light in the metal is another light
    id: 'marca', dur: 3.6, hour: [3.2, 3.2], say: [],
    enter(I, S) { I._light('marca'); I.set.piece.visible = true; S.fl = 0; I._muffle(0.35, 0.6); },
    update(I, S, t, k) { const g = I.set.piece, L = I.set.L, f = seg(t, 2.1, 3.2), q = 0.6 + 0.4 * sin(t * 17) * sin(t * 7.3) + 0.25 * sin(t * 41); g.position.set(ROOT[0] + 4.42, ROOT[1] + GY + 1.5, ROOT[2] + AT.z); g.rotation.set(HP - 0.5, Math.PI - 0.12 + k * 0.1, 0, 'YXZ'); // the crown looks at the lens and a little up
      I._in(4.42 - 0.005, GY + 1.5 + 0.155 - k * 0.012, AT.z - 0.215 + k * 0.03, 4.42, GY + 1.518, AT.z - 0.016, 25, 0.02, 0.02); const a = lerp(-1.1, 0.5, ease(clamp(t / 2.1, 0, 1))); L.a.position.set(ROOT[0] + 4.42 + sin(a) * 0.5, ROOT[1] + GY + 1.95, ROOT[2] + AT.z - 0.12 + cos(a) * 0.25); L.a.color.set('#ffd6a0').lerp(FLAME, f); L.a.intensity = lerp(1.7, 1.9 * q, f); L.b.color.set('#8fb6d6').lerp(FLAME, f); L.b.position.set(ROOT[0] + 4.42 - 0.35, ROOT[1] + GY + 1.45, ROOT[2] + AT.z - 0.3); L.b.intensity = lerp(0.12, 0.7 * q, f); I._reach('r', 4.37, 1.3, AT.z + 0.09, 0.5, 0); I._beat(0.4 * (1 - f)); I._crackle(f); },
  },
  { // six years ago, in the glass of a welding mask
    id: 'mascara', dur: 1.9, hour: [3.2, 3.2], say: [],
    enter(I) { I._light('fuego'); I.set.fire.group.visible = true; I.set.room.group.visible = false; I.set.fire.mask.visible = true; const U = I.set.fire.U; U.uZ.value = 8.5; U.uRun.value = 0; U.uK.value = 1.1; I._muffle(0, 0.05); },
    update(I, S, t, k) { I._burn(t + 4); I._fireLens(lerp(0.2, 0.15, k), lerp(0.2, 0.18, k), lerp(0.7, 0.56, k), 0.105, 0.142, 0.1, 27, 0.05); I._crackle(1); },
  },
  { // in a puddle: the workshop, its name, somebody running in; a boot
    id: 'charco', dur: 3.4, hour: [3.2, 3.2], say: [],
    enter(I) { const F = I.set.fire; F.mask.visible = false; F.U.uZ.value = -6.5; F.U.uK.value = 1.25; F.U.uRun.value = 1; F.U.uS.value = -9; },
    update(I, S, t, k) { const U = I.set.fire.U; I._burn(t + 9); U.uX.value = lerp(5.4, 0.2, clamp(t / 2.6, 0, 1)); I._fireLens(lerp(-0.12, 0.06, k), 0.92, 2.5, 0.05, -0.16, 0.05, 37, 0.1); I._crackle(1); if (t > 2.65 && !S.boot) { S.boot = 1; U.uS.value = U.uT.value; U.uRun.value = 0; I._snd('splash', { volume: 0.7, pitch: 1.3 }); } if (t > 3.05 && !S.dk) { S.dk = 1; I.G.fade(1, 0.25); } },
    leave(I) { I.set.fire.group.visible = false; I.set.room.group.visible = true; I.G.fade(0, 0.55); I._muffle(1, 0.5); },
  },
  { // back
    id: 'jefe', dur: 5.6, hour: [3.2, 3.2], say: [[0.45, 'Jefe', '¿Malas noticias?', 1300], [1.95, 'Gael', 'Un repuesto. De un motor que ardió hace seis años.', 3200]],
    enter(I, S) { I._light('jefe'); I.set.piece.visible = true; I._boss(2.9, 6.55, 1.75); },
    update(I, S, t, k) { const g = I.set.piece, d = seg(t, 4.3, 5.3), px = 4.36, py = GY + lerp(1.24, 1.02, d), pz = AT.z + 0.04; g.position.set(ROOT[0] + px, ROOT[1] + py, ROOT[2] + pz); g.rotation.set(0.5, 0.4, 0.3, 'YXZ'); I._in(lerp(5.04, 4.96, k), GY + 1.6, AT.z - lerp(0.66, 0.54, k), 3.95, GY + 1.6, AT.z + 0.12, 34, 0.05); I._head(lerp(0.34, 0.05, seg(t, 1.6, 2.1)), lerp(0, 0.15, seg(t, 4.0, 5.0))); I._reach('r', px - 0.02, py - GY - 0.12, pz + 0.05, 0.5, 0); I._beat(0.9); if (t > 5.1 && !S.dk) { S.dk = 1; I.G.fade(1, 0.45); } },
    leave(I, S) { I._still(S); I._roomOff(); I.G.fade(1, 0); },
  },
  { // before the sun: the last ferry of the night reaches the bridge, and somebody puts the lighthouse out
    id: 'puente', dur: 4.4, hour: [6.12, 6.2], say: [],
    enter(I, S) { I.G.player.teleport(640, 0, 540, 0); S.fz = 533; I._ferry(FERRY_X, S.fz, Math.PI, 1); I.G.fade(1, 0); I.G.fade(0, 1.3); I._score(); I._horn(0.9, 0.35); I._beamOn(1); },
    update(I, S, t, k) { S.fz = 533 - t * 7.4; I._hide(); if (t > 2.95 && !S.up) { S.up = 1; I._beamOn(0); I._snd('clunk', { volume: 0.5, pitch: 0.5 }); } I._ferry(FERRY_X, S.fz, Math.PI, 1); const e = ease(k); I._lens(lerp(609, 615, e), lerp(4.4, 3.2, e), lerp(560, 551, e), lerp(709, 698, e), lerp(10.5, 9.5, e), lerp(462, 456, e), lerp(41, 37, e), 0.3); },
  },
  { // on deck. The bridge goes over like an eyelid; when it opens it is day
    id: 'cubierta', dur: 5.4, hour: [6.22, 6.3], say: [],
    enter(I, S) { S.fz = 497.5; I._deck(); I._bag(true); S.day = 0; },
    update(I, S, t) { S.fz = 497.5 - t * 5.6; const z = S.fz, d = seg(z, 486, 477); I._ferry(FERRY_X, z, Math.PI, 0.8); I._stand(FERRY_X + 2.6, SEA + DECK, z - 9.4, 2.0 + 0.1 * sin(t * 0.7)); I.G.time.hour = lerp(6.22, 6.62, d) + 0.2 * seg(t, 3.9, 5.4); I._lens(FERRY_X + 5.0 - t * 0.06, 2.72, z - 11.7 + t * 0.05, FERRY_X + 2.05, 3.13, z - 9.15, 33, 0.1); I._head(0.12 - 0.16 * d, 0.12 * d); },
    leave(I) { I._bag(false); I._deckOff(); },
  },
  { // whoever put it out
    id: 'farero', dur: 2.6, hour: [6.86, 6.9], say: [],
    enter(I, S) { const L = I.G.world.lightTop || KEEPER, y = S.ky = L.y - 2.2; S.L = L; S.cols = I.G.world.addColliders?.([{ minX: L.x - 3.4, maxX: L.x + 3.4, minZ: L.z - 3.4, maxZ: L.z + 3.4, h: y, walk: true }]); I.G.player.teleport(L.x + 2.6, y, L.z, 0); I._cast('celso', 'Farero', L.x - 2.42, L.z + 1.13, -1.92, 'holdCup', { y }); },
    update(I, S, t, k) { I._hide(); const L = S.L, a = 1.3 - k * 0.04; I._ferry(FERRY_X, 418 - t * 7, Math.PI, 1); I._lens(L.x - cos(a) * 2.3, S.ky + 1.76, L.z + sin(a) * 2.3, L.x - 60, S.ky - 2.2, L.z - 7, 43, 0.1); },
    leave(I, S) { I._still(S); I._deckOff(); },
  },
  { // the horn goes through the city: whoever has slept little hears it. The porter
    id: 'portera', dur: 1.8, hour: [6.98, 7.0], say: [],
    enter(I, S) { const d = I.G.world.doorById('safehouse'); S.d = d; I.G.player.teleport(d.x - 14, 0, d.z + 9, 0); I._clear(d.x - 5, d.z, 11); S.p = I._cast('paquita', 'Paquita', d.x - 2.0, d.z + 0.9, -HP - 0.5, 'sweep'); I._horn(0.8, 0.5, 0.55); I._ferryOff(); },
    update(I, S, t, k) { I._hide(); const d = S.d; if (t > 0.75 && !S.up) { S.up = 1; if (S.p) { I.G.npcs.faceTo(S.p, d.x - 9, d.z - 3); I.G.npcs.setIdle(S.p, 'stand'); } } I._lens(d.x - 5.2 + k * 0.25, 1.4, d.z - 1.5, d.x - 1.7, 1.42, d.z + 0.95, 36, 0.1); }, leave(I, S) { I._still(S); },
  },
  { // Berta, who has heard two ferries in her life worth looking up for
    id: 'taller', dur: 1.7, hour: [7.02, 7.04], say: [],
    enter(I, S) { const d = I.G.world.doorById('garage'); S.d = d; I.G.player.teleport(d.x + 9, 0, d.z + 10, 0); I._clear(d.x, d.z + 6, 12); S.p = I._cast('berta', 'Berta', d.x + 1.5, d.z + 2.6, 0.35, 'holdCup'); },
    update(I, S, t, k) { I._hide(); const d = S.d; if (t > 0.5 && !S.up) { S.up = 1; if (S.p) I.G.npcs.faceTo(S.p, d.x + 12, d.z + 7); } I._lens(d.x + 3.9 - k * 0.25, 1.5, d.z + 6.5, d.x + 0.9, 1.75, d.z + 1.6, 35, 0.1); }, leave(I, S) { I._still(S); },
  },
  { // Sami, on a roof, closing the night's programme for eleven listeners
    id: 'azotea', dur: 1.7, hour: [6.84, 6.86], say: [],
    enter(I, S) { const r = S.r = ROOF(I.G); I.G.player.teleport(r.x + 3, r.y, r.z + 3, 0); const a = I.set.aerial; a.position.set(r.x + 1.7, r.y, r.z - 1.2); a.visible = true; S.p = I._cast('sami', 'Sami', r.x, r.z, HP + 0.35, 'phone', { y: r.y }); I._horn(0.6, 0.3, 0.62); },
    update(I, S, t, k) { I._hide(); const r = S.r; if (t > 0.6 && !S.up) { S.up = 1; if (S.p) { I.G.npcs.setIdle(S.p, 'look'); I.G.npcs.faceTo(S.p, r.x + 9, r.z - 4); } } I._lens(r.x - 3.5 + k * 0.4, r.y + 1.15, r.z + 2.5, r.x + 2.6, r.y + 2.05, r.z - 1.2, 40, 0.1); }, leave(I, S) { I.set.aerial.visible = false; I._still(S); },
  },
  { // the quay. She has been there for a while
    id: 'muelle', dur: 3.4, hour: [6.92, 6.94], say: [],
    enter(I, S) { I._quay(S); I._horn(0.5, 0.2, 0.42); },
    update(I, S, t, k) { I._hide(); const e = clamp(t / 3.2, 0, 1), x = FERRY_IN + 22 * (1 - e) ** 2; I._ferry(x, QUAY.z, -HP, 1 - e); I.set.ferry.ramp.rotation.x = lerp(-1.25, 0.15, seg(t, 1.7, 3.4)); I._lens(lerp(450.0, 450.9, k), 1.32, lerp(-389.9, -390.3, k), 474, 2.55, -395.6, 37, 0.1); },
  },
  { // he comes down with the sun behind
    id: 'rampa', dur: 2.7, hour: [6.95, 6.97], say: [],
    enter(I, S) { I._ferry(FERRY_IN, QUAY.z, -HP, 0); I._plank(); I._bag(true); S.gx = 471.8; I._snd('clank', { volume: 0.9, pitch: 0.5 }); },
    update(I, S, t, k) { S.gx -= I.dt * 1.42; I._ferry(FERRY_IN, QUAY.z, -HP, 0); I.set.ferry.ramp.rotation.x = 0.292; I._stroll(S.gx, rampY(S.gx), QUAY.z, -HP, 1.42); I._lens(462.2, lerp(0.75, 1.15, k), -392.2, lerp(471.4, 467.4, k), lerp(2.35, 1.3, k), -394.1, lerp(34, 30, k), 0.1); },
    leave(I) { I._stop(); },
  },
  { // six years, a metre and a half
    id: 'cara', dur: 8.6, hour: [6.98, 7.02], say: [[0.95, 'Nadia', 'Me ha avisado el del ferry.', 1900], [3.3, 'Gael', 'Iba a llamarte.', 1400], [5.05, 'Nadia', 'Ya. Seis años marcando.', 2100]],
    enter(I, S) { S.gx = 463.4; I._ferry(FERRY_IN, QUAY.z, -HP, 0); I.set.ferry.ramp.rotation.x = 0.292; if (S.nadia) { I.G.npcs.setIdle(S.nadia, 'armsCrossed'); S.nadia.position.x = 459.7; S.nadia.position.z = QUAY.z; I.G.npcs.faceTo(S.nadia, 465, QUAY.z); } },
    update(I, S, t) {
      I._ferry(FERRY_IN, QUAY.z, -HP, 0); const N = I.G.npcs, n = S.nadia; if (S.gx > 461.5) { S.gx -= I.dt * 1.42; I._stroll(S.gx, 0, QUAY.z, -HP, 1.42); } else { I._stop(); I._stand(461.5, 0, QUAY.z, -HP); }
      if (t < 3.0) I._lens(462.5 - t * 0.03, 1.72, QUAY.z + 0.6, 459.6, 1.52, QUAY.z - 0.08, 29, 0.1); // over his shoulder
      else if (t < 4.8) I._lens(458.75, 1.62, QUAY.z - 0.62, 461.6, 1.58, QUAY.z + 0.12, 27, 0.1); // over hers: the sun is behind him
      else I._lens(460.5, lerp(1.32, 1.38, (t - 4.8) / 3.8), QUAY.z + lerp(4.7, 5.2, (t - 4.8) / 3.8), 460.5, 1.2, QUAY.z, 31, 0.1); // the metre and a half
      if (t > 4.8) I._head(lerp(0, 0.22, seg(t, 5.9, 6.5)), 0); if (t > 7.1 && n && !S.go) { S.go = 1; N.setIdle(n, 'stand'); n.controller = (e) => { const m = e.ai.move || (e.ai.move = {}); m.x = 457.8; m.z = -397.6; m.speed = 1.5; e.ai.aim = null; }; }
    },
    leave(I) { I._stop(); I._bag(false); },
  },
  { // the tow truck takes him home; the horizon is the red line
    id: 'titulo', dur: 6.2, hour: [6.8, 6.84], say: [],
    enter(I, S) { I._aboard(S); I._ferry(FERRY_IN, QUAY.z, -HP, 0); S.card = 0; },
    update(I, S, t, k) { I._ferry(FERRY_IN, QUAY.z, -HP, 0); const e = ease(k); I._lens(lerp(444.2, 443.2, e), lerp(1.2, 2.5, e), lerp(-388.6, -387.8, e), 480, lerp(2.4, 4.6, e), lerp(-393.5, -391, e), lerp(38, 42, e), 0.1); if (t > 1.5 && !S.card) { S.card = 1; I._card(true); } if (t > 5.45 && !S.dk) { S.dk = 1; I.G.fade(1, 0.7); I._card(false); } },
  },
];
const FLAME = new THREE.Color('#ff7a28'), V3 = V(), KEEPER = { x: 936, y: 53.5, z: 352 };
// a flat roof with a view of the bay, the same in every game
const ROOF = (G) => { let b = null, bs = 1e9; for (const q of G.world.buildings || []) { const r = q.rect, h = q.roofY || q.h; if (!r || !(h > 14 && h < 34) || r[1] - r[0] < 12 || r[3] - r[2] < 12) continue; const s = Math.abs(r[1] - 372) + Math.abs((r[2] + r[3]) / 2 - 20) * 0.4; if (s < bs) { bs = s; b = q; } } if (!b) return { x: 300, y: 20, z: 20 }; const r = b.rect, x = r[1] - 4.5, z = (r[2] + r[3]) / 2, y = G.world.supportAt(x, z, 400, 0.3).y; return { x, z, y: y > 3 ? y : b.roofY || b.h }; };
const _p = V(), _l = V(), _m = V(), _q = new THREE.Quaternion();

export class Intro {
  constructor(G) {
    this.G = G; this.ready = true; this.active = false;
    this.S = null; this.set = null;  // actors and flags of the running film; its sets
    this.low = G.settings.quality === 'low';
    this.t = 0; this.shot = -1; this.st = 0; this.dt = 0;
    this.cam = { on: false, p: V(), l: V(), fov: 45, near: 0.3, roll: 0 };
    this.guide = null;               // Set of finished hint ids; null = no guide in this game
    this._g = null; this._gT = 0;
  }
  get length() { return SHOTS.reduce((a, s) => a + s.dur, 0); }
  get shotId() { return SHOTS[this.shot]?.id || null; }

  init() {
    const G = this.G, rig = G.cameraRig;
    G.events.on('game:new', () => this.abort());
    G.events.on('game:load', () => this.abort());
    G.events.on('phase', (e) => { if (e?.phase === 'title') { this.abort(); this.guide = null; } });
    rig?.registerMode?.('intro', { when: () => this.cam.on, update: (r) => { const c = this.cam, cam = G.camera; r._nearT = c.near; r.fov = c.fov; r.position.copy(c.p); cam.position.copy(c.p); cam.up.set(0, 1, 0); cam.lookAt(c.l); if (c.roll) cam.rotateZ(c.roll); } });
    if (rig?._modes) { const L = rig._modes, i = L.findIndex((m) => m.id === 'intro'); L.unshift(L.splice(i, 1)[0]); } // before the cameras of cars and aircraft: he is a passenger here
    this._guideEvents();
  }

  // =========================================================================== start, skip, end
  /** Starts the film (phase is already 'playing'). Returns true if it took over. */
  start() {
    const G = this.G, P = G.player;
    if (!this.ready || !P || !G.world?.spawn || !G.world.setSpace || G.world.space) return false;
    this.abort();
    // the first view of the game: the open direction of the spawn, chosen without the traffic of the moment so that it is always the same
    const cars = G.vehicles.list; G.vehicles.list = []; try { P.heading = G.world.spawn.heading || 0; G.cameraRig.pickOpenView?.(); } finally { G.vehicles.list = cars; }
    this.S = { yaw: G.cameraRig.yaw, heading: P.heading, blocked: !!G.audio?.radioBlocked, people: [], cols: null, cars: [] };
    G.fade(1, 0); try { this._build(); } catch (e) { console.error('[intro sets]', e); this._strike(); this.S = null; G.fade(0, 0.3); return false; }
    this.active = true; this.t = 0; this.shot = -1; this.st = 0; this.guide = null;
    if (G.audio) G.audio.radioBlocked = true;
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

  // loaded: a save has just been read over the running film: only the actors go, the place and the hour are already the right ones
  _finish(play, full = false, loaded = false) {
    const G = this.G; if (!this.active) return;
    this._restore(loaded); this._card(false, true); this._tEl?.remove(); this._tEl = null;
    this.active = false; this.S = null; this.shot = -1; this.cam.on = false;
    if (!play) { G.fade(0, 0); if (loaded && G.state.phase === 'cutscene') G.setPhase('playing'); return; } // title, load or new game: whoever asked goes on from here
    G.input?.consume?.();                    // the key that skipped it must not also jump
    if (G.state.phase === 'cutscene') G.setPhase('playing');
    G.cameraRig.snapBehind(); G.cameraRig.yaw = this._yaw; G.player.heading = this._heading;
    this.guide = new Set(); this._g = null; this._gn = {}; this._mv = null; this._gT = 0.8;
    // the first morning (story3.js) begins on this event and opens the eyes itself: until then, black
    if (G.story3?.morning && !(G.missions?.storyIndex | 0)) { G.fade(1, 0); setTimeout(() => { if (!G.story3.morning.on && !this.active && !G.deathFlow?.kind && !G.interiors?.busy) G.fade(0, 0.5); }, 700); } else G.fade(0, 0.7);
    G.events.emit('intro:done', { skipped: !full });
  }

  // back to the state of a new game
  _restore(loaded = false) {
    const G = this.G, S = this.S, P = G.player, sp = G.world.spawn, step = (f) => { try { f(); } catch (e) { console.error('[intro]', e); } };
    this._yaw = S.yaw; this._heading = S.heading;
    step(() => SHOTS[this.shot]?.leave?.(this, S));
    step(() => { this._stop(); this._bag(false); P.setPose?.(null); P.lookAtPoint = null; P.setModelVisible?.(true); });
    step(() => { if (P.vehicle && S.cars.includes(P.vehicle)) P.exitVehicle(true); P._exit = null; });
    step(() => { this._still(S); if (S.nadia && !S.nadia.removed) G.npcs.remove(S.nadia); for (const v of S.cars) if (!v.removed) G.vehicles.remove(v); S.cars.length = 0; S.nadia = null; });
    step(() => this._deckOff()); step(() => this._strike()); step(() => { this._beamOn(1); this._muffle(1, 0.05); });
    if (!loaded) step(() => { P.respawn(sp.x, sp.z); P.deserialize({ x: sp.x, z: sp.z, heading: S.heading, health: 100, armor: 0 }); P.invuln = 0; P._exit = null; });
    if (!loaded) { step(() => G.police?.clear?.(true)); step(() => this._street(sp)); }
    step(() => { G.hud?.clearSubtitles?.(true); G.hud?.help?.(null); });
    step(() => { if (G.audio) { if (S.music) G.audio.stopTrack?.(0.9); G.audio.radioBlocked = S.blocked; } });
    if (!loaded) G.time.hour = START_HOUR;
  }
  // The street of the flat as a new game has it: he was far away, so the red Tronador and the traffic may be gone
  _street(sp) {
    const F = this.G.vehicles; let h = F.homeCar;
    if (!h || h.removed || h.wrecked || hyp(h.position.x - sp.x, h.position.z - sp.z) > 14) {
      if (h && !h.removed) F.remove(h);
      F._spawnHomeCar?.(); h = F.homeCar;
      if (h) for (const v of [...F.list]) if (v !== h && !v.persistent && !v.air && hyp(v.position.x - h.position.x, v.position.z - h.position.z) < 5) F.remove(v);
    }
    F._streamParked?.(sp, true); for (let i = 0; i < 8; i++) F._spawnTraffic?.(sp, true);
  }

  // =========================================================================== the sets
  _build() {
    const G = this.G, low = this.low, W = G.world, A = G.audio, env = studio(G.renderer), map = words(), T = { env, map, L: null }; this.set = T; const e = env.texture, put = (g, x, y, z, on = false) => { g.position.set(x, y, z); g.visible = on; G.scene.add(g); return g; };
    T.room = buildRoom(low, e, map); put(T.room.group, ...ROOT, true); T.fire = buildFire(low, e); put(T.fire.group, ROOT[0] + FIRE_AT[0], ROOT[1], ROOT[2]); T.fire.O.value.copy(T.fire.group.position);
    const C = T.crown = crown(low); T.parcel = buildParcel(low, map, e, C); put(T.parcel.group, ...ROOT); T.piece = put(buildPiece(e, C), ...ROOT);
    { const K = buildDriver(low), m = new THREE.Mesh(K.geo(0), plate({ env: e, wear: 0.15 })); m.name = 'intro-destornillador'; m.castShadow = !low; T.driver = put(m, ...ROOT); }
    T.ferry = buildFerry(low, map); put(T.ferry.group, FERRY_X, SEA, 560); T.crane = buildCrane(low, map); T.bag = buildBag(low); T.bag.visible = false; G.scene.add(T.bag);
    { const K = new Forge(low); K.use('#7f8a8c', 0.4, 0.5).tube([[0, 0, 0], [0, 4.6, 0]], 0.03, 7); for (let i = 0; i < 6; i++) K.tube([[-0.75 + i * 0.07, 2.6 + i * 0.34, 0], [0.75 - i * 0.07, 2.6 + i * 0.34, 0]], 0.012, 5); for (const [a, b] of [[1.6, 0.9], [-1.5, 1.1], [0.2, -1.7]]) K.tube([[0, 3.2, 0], [a, 0, b]], 0.007, 4); K.use('#d9602a', 0.6, 0).box(0.95, 0.2, 0.5, 0.5, 0.4, 0.34, 0.02); K.use('#1b2022', 0.6, 0).box(0.95, 0.5, 0.5, 0.44, 0.2, 0.3, 0.02); K.use('#ffb35c', 1.2, 0, 3).box(0.9, 0.52, 0.66, 0.16, 0.06, 0.01, 0); const m = new THREE.Mesh(K.geo(0), plate({ wear: 0.4 })); m.castShadow = !low; T.aerial = put(m, 0, 0, 0); }
    // three lights for everything that happens in the pocket: their number never changes, so nothing is compiled twice
    const key = new THREE.SpotLight('#ffcf94', 60, 26, 0.86, 0.55, 1.5), tg = new THREE.Object3D(), a = new THREE.PointLight('#ffb866', 6, 14, 1.6), b = new THREE.PointLight('#9cc7e6', 6, 18, 1.6); key.target = tg; if (!low) { key.castShadow = true; key.shadow.mapSize.setScalar(G.level === 'max' ? 2048 : 1024); key.shadow.bias = -0.0006; key.shadow.normalBias = 0.02; key.shadow.camera.near = 0.35; key.shadow.camera.far = 14; key.shadow.radius = 3; }
    T.L = { key, tg, a, b }; for (const l of [key, tg, a, b]) G.scene.add(l);
    if (A?.registerRoomTone && !this._tone) { this._tone = true; A.registerRoomTone('intro_maquinas', { wet: 0.75, live: 1.35, rt: 1.3, floor: 'metal', beds: [{ hum: 26, h: [1, 0.7, 0.55, 0.4, 0.3, 0.2, 0.12], g: 0.085, lfo: [6.3, 0.55] }, { n: 'brown', t: 'lowpass', f: 210, q: 0.8, g: 0.34, lfo: [6.3, 0.6] }, { n: 'pink', t: 'bandpass', f: 1250, q: 0.6, g: 0.05, lfo: [2.1, 0.7] }, { hum: 391, h: [1, 0.2], g: 0.006 }], ev: [['drip', 3, 8, 0.25], ['creak', 7, 15, 0.35, 0.5]] }); }
    W.setSpace({ id: 'intro_maquinas', kind: 'intro_maquinas', name: '', y: ROOT[1] + GY, door: null, bounds: [ROOT[0] - 6, ROOT[0] + 6, ROOT[2] - 11, ROOT[2] + 11], light: { sky: '#4a5a60', ground: '#2a2119', intensity: 0.5, clear: '#020304', exposure: 1.12, bloom: 0.34 } }); T.pocket = true;
    this._at(HERE.x, HERE.z, HERE.h); this._light('sala'); for (const g of [T.room.group, T.fire.group, T.parcel.group, T.piece, T.driver]) { const v = g.visible; g.visible = true; G.renderer.compile?.(g, G.camera, G.scene); g.visible = v; } // only these: the whole city would be compiled again for three lamps
  }
  _roomOff() { const T = this.set; if (!T) return; for (const k of ['room', 'fire']) { T[k]?.dispose(); T[k] = null; } for (const k of ['parcel', 'piece', 'driver']) if (T[k]) { sweep(T[k].group || T[k]); T[k] = null; } T.crown?.map.dispose(); T.crown?.bumpMap.dispose(); T.crown = null; if (T.L) { for (const k in T.L) { T.L[k].removeFromParent(); T.L[k].dispose?.(); } T.L = null; } if (T.pocket) { T.pocket = false; if (this.G.world.space?.id === 'intro_maquinas') this.G.world.setSpace(null); } }
  _strike() { const T = this.set; if (!T) return; this._roomOff(); T.ferry?.dispose(); T.crane?.dispose(); if (T.bag) sweep(T.bag); if (T.aerial) sweep(T.aerial); T.map?.dispose(); T.env?.dispose(); this.set = null; }

  // =========================================================================== the sequence
  _next() {
    const S = this.S, old = SHOTS[this.shot]; old?.leave?.(this, S);
    this.shot++; this.st = 0; S.said = 0; S.in = S.hit = S.cut = S.back = S.dk = S.up = S.boot = S.go = 0;
    const s = SHOTS[this.shot]; if (!s) { this._finish(true, true); return; }
    this.G.time.hour = s.hour[0]; this.dt = 0;
    this.G.player.lookAtPoint = null; s.enter(this, S); this._play(0); this.cam.on = true;
  }
  _play(dt) {
    const s = SHOTS[this.shot], S = this.S, k = clamp(this.st / s.dur, 0, 1), T = this.set; this.dt = dt;
    this.G.time.hour = lerp(s.hour[0], s.hour[1], k);
    while (S.said < s.say.length && this.st >= s.say[S.said][0]) { const [, who, txt, ms] = s.say[S.said++]; this.G.hud?.subtitle?.(who, txt, ms, { priority: 2 }); }
    if (T?.room) { T.driver.visible = false; T.room.update(this.t, dt, 0.35); const L = T.L; if (this._swing) { const q = T.room.lamp; q.updateMatrixWorld(true); q.localToWorld(L.key.position.set(0, -2.22, 0)); q.localToWorld(L.tg.position.set(0, -8, 0)); L.tg.updateMatrixWorld(); } }
    s.update(this, S, this.st, k, dt);
    const L = this.G.missions?.triggers; if (L) for (const m of L) { m.obj.visible = false; if (m.sign) m.sign.visible = false; } // no job markers in the picture
  }
  update(dt) {
    if (this.active) {
      const G = this.G, I = G.input;
      if (G.state.phase !== 'cutscene') return;
      this.t += dt; this.st += dt;
      if (this.t > SKIP_FROM && (I?.action?.('mission') || I?.action?.('jump') || I?.pressed?.('Space'))) { this._finish(true); return; }
      try { const s = SHOTS[this.shot]; if (this.st >= s.dur) { const over = this.st - s.dur; this._next(); if (this.active) this.st = over; } else this._play(dt); } catch (e) { console.error('[intro shot]', this.shotId, e); this._finish(true); } // never leave the player stuck in a film
      return;
    }
    if (this.guide) this._guideUpdate(dt);
  }

  // =========================================================================== lens and light
  _lens(x, y, z, lx, ly, lz, fov, near = 0.1, roll = 0) { const c = this.cam, t = this.t, a = 0.007 * Math.min(1, hyp(lx - x, lz - z) / 3); c.p.set(x + sin(t * 0.9) * a, y + sin(t * 1.3 + 1) * a * 0.8, z + sin(t * 0.7 + 2) * a); c.l.set(lx + sin(t * 1.1) * a, ly + sin(t * 0.8) * a, lz); c.fov = fov; c.near = near; c.roll = roll; }
  // in the engine room: coordinates of the set, and the whole ship leans a little
  _in(x, y, z, lx, ly, lz, fov, near = 0.1, roll) { this._lens(ROOT[0] + x, ROOT[1] + y, ROOT[2] + z, ROOT[0] + lx, ROOT[1] + ly, ROOT[2] + lz, fov, near, (roll ?? 0) + 0.016 * sin(this.t * 0.92 + 0.8)); }
  _fireLens(x, y, z, lx, ly, lz, fov, near) { const g = this.set.fire.group.position; this._lens(g.x + x, g.y + y, g.z + z, g.x + lx, g.y + ly, g.z + lz, fov, near); }
  _light(id) {
    const { key, tg, a, b } = this.set.L, at = (l, x, y, z, hex, k) => { l.position.set(ROOT[0] + x, ROOT[1] + y, ROOT[2] + z); l.color.set(hex); l.intensity = k; }, W = '#ffb866', C = '#9cc7e6'; this._swing = id !== 'fuego'; key.color.set('#ffcf94'); key.intensity = 95; this.set.room.group.visible = id !== 'fuego';
    if (id === 'sala') { at(a, 5.2, 4.6, 0.6, W, 16); at(b, -3.2, 7.6, -7, C, 30); }
    else if (id === 'valvulas') { at(a, 2.6, 5.4, -1.2, W, 9); at(b, -2.4, 6.4, 1.5, C, 16); }
    else if (id === 'oido') { at(a, 2.75, 4.75, -0.25, W, 2.6); at(b, 0.4, 5.0, 2.7, C, 5); }
    else if (id === 'banco') { at(a, 5.0, GY + 2.0, 4.6, W, 4.4); at(b, 3.4, GY + 1.9, 6.6, '#d8b890', 3.4); }
    else if (id === 'pieza' || id === 'marca') { at(a, 4.95, GY + 2.0, 6.0, W, 1.7); at(b, 3.1, GY + 2.2, 4.2, C, 4); key.intensity = 70; }
    else if (id === 'jefe') { at(a, 5.05, GY + 1.95, 4.75, W, 1.5); at(b, 2.6, GY + 2.2, 4.4, C, 5); }
    else if (id === 'fuego') { const g = this.set.fire.group.position; key.position.set(g.x + 1.4, g.y + 3.2, g.z + 4.2); tg.position.set(g.x, g.y, g.z); tg.updateMatrixWorld(); key.color.copy(FLAME); a.color.copy(FLAME); b.color.set('#5a7fa8'); a.position.set(g.x - 0.5, g.y + 0.7, g.z + 1.0); b.position.set(g.x + 0.5, g.y + 0.9, g.z - 0.8); b.intensity = 0.25; }
  }
  _burn(t) { const T = this.set, q = 0.75 + 0.25 * sin(t * 17) * sin(t * 7.3) + 0.12 * sin(t * 41); T.fire.U.uT.value = t; T.L.key.intensity = 26 * q; T.L.a.intensity = 0.55 * (1.5 - q); }

  // =========================================================================== actors
  _hide() { this.G.player.setModelVisible?.(false); }
  _at(x, z, h) { const P = this.G.player; P.teleport(ROOT[0] + x, ROOT[1] + GY, ROOT[2] + z, h); P.setModelVisible?.(true); }
  _stand(x, y, z, h) { const P = this.G.player; P.setModelVisible?.(true); P.position.set(x, y, z); P.velocity.set(0, 0, 0); P.supportY = y; P.grounded = true; P.swimming = false; P.heading = h; P.object.position.copy(P.position); P.object.rotation.y = h; }
  // he walks by himself; the shot says where he is, his legs believe it
  _stroll(x, y, z, h, v) { const P = this.G.player, S = this.S; if (!S.walk) { S.walk = { update: (dt, p) => { p.velocity.x = sin(S.wh) * S.wv; p.velocity.z = cos(S.wh) * S.wv; p.heading = S.wh; return true; } }; } S.wh = h; S.wv = v; if (P.motion !== S.walk) P.motion = S.walk; P.setModelVisible?.(true); P.position.set(x, y, z); P.velocity.y = 0; P.grounded = true; P.swimming = false; P.supportY = y; P.object.position.copy(P.position); P.object.rotation.y = h; }
  _stop() { const S = this.S, P = this.G.player; if (S?.walk && P.motion === S.walk) { P.motion = null; P.velocity.set(0, 0, 0); } }
  _head(pitch, yaw) { const J = this.G.player.J; if (!J) return; J.neck.rotation.x += pitch * 0.4; J.head.rotation.x += pitch * 0.6; J.neck.rotation.y += yaw * 0.4; J.head.rotation.y += yaw * 0.6; }
  _look(x, y, z) { (this._lk || (this._lk = V())).set(ROOT[0] + x, ROOT[1] + GY + y, ROOT[2] + z); this.G.player.lookAtPoint = this._lk; }
  // a palm at a point of the engine room (height over the gallery)
  _reach(side, x, y, z, swivel, fist) { const P = this.G.player, J = P.J; if (!J || !P._solveArm) return; P.object.updateMatrixWorld(true); _m.set(ROOT[0] + x, ROOT[1] + GY + y, ROOT[2] + z); P._solveArm(J[side + 'Sh'], J[side + 'El'], 0.29, 0.32, _m, side === 'l' ? swivel : -swivel, 1, side); P._fist?.(side, !!fist); }
  // the screwdriver in a hand, its tip towards a point of the engine room
  _drive(side, tip, on = true) { const D = this.set.driver, P = this.G.player, J = P.J; D.visible = on; if (!on || !J) return; P.object.updateMatrixWorld(true); J[side + 'Wr'].localToWorld(_p.set(0, -0.075, 0.012)); _l.set(ROOT[0] + tip.x, ROOT[1] + tip.y, ROOT[2] + tip.z); _m.copy(_p).sub(_l).normalize(); D.quaternion.setFromUnitVectors(_q.identity() && UP, _m); D.position.copy(_p).addScaledVector(_m, -0.36); }
  // ear, screwdriver, engine. k: how far he leans; open: his eyes
  _listen(k, open = 0) {
    const G = this.G, P = G.player, J = P.J, D = this.set.driver; if (!J) return; const e = ease(k), t = this.t;
    J.hips.rotation.z -= 0.2 * e; J.spine.rotation.z -= 0.2 * e; J.chest.rotation.z -= 0.12 * e; J.lTh.rotation.z += 0.2 * e; J.rTh.rotation.z += 0.2 * e; J.neck.rotation.z -= 0.1 * e; J.head.rotation.z -= 0.16 * e; J.spine.rotation.x += 0.1 * e; J.head.rotation.x += 0.08 * e + 0.012 * sin(t * 1.7); J.head.rotation.y -= 0.1 * e;
    P.object.updateMatrixWorld(true); const f = P._head?.morphTargetInfluences; if (f) { f[0] = Math.max(f[0], (1 - open) * e); f[3] = 0.35 * e; }
    // handle on the ear, tip on the block; the hand closes round the handle
    J.head.localToWorld(_p.set(0.094, 0.075, -0.008)); _l.set(ROOT[0] + 0.985, ROOT[1] + 3.97, ROOT[2] + CZ(3) + 0.3); _m.copy(_p).sub(_l); _m.normalize(); D.visible = k > 0.5; D.quaternion.setFromUnitVectors(UP, _m); D.position.copy(_p).addScaledVector(_m, -0.418);
    _l.copy(_p).addScaledVector(_m, -0.085); _l.y -= 0.02; const hold = _l; P._solveArm(J.lSh, J.lEl, 0.29, 0.32, V3.copy(hold).lerp(_m.set(ROOT[0] + 1.62, ROOT[1] + GY + 1.0, ROOT[2] + HERE.z - 0.3), 1 - e), 0.75, 1, 'l'); P._fist?.('l', true);
    _m.set(ROOT[0] + 1.42, ROOT[1] + 3.98, ROOT[2] + CZ(3) - 0.2); P._solveArm(J.rSh, J.rEl, 0.29, 0.32, _m, -0.4, 0.0, 'r');
  }
  _cast(key, name, x, z, h, idle, o = {}) { const N = this.G.npcs, p = N.spawnPed(x, z, { arch: 'casual', look: N.castLook?.(key) || N.makeLook('casual'), name, persistent: true, idle, heading: h, ...o }); if (p) { p.controller = () => {}; p.heading = h; this.S.people.push(p); } return p; }
  _still(S) { for (const p of S.people) if (!p.removed) this.G.npcs.remove(p); S.people.length = 0; }
  // the chief engineer, by the stairs
  _boss(x, z, h) { const S = this.S, N = this.G.npcs; if (S.boss && !S.boss.removed) { S.boss.position.x = ROOT[0] + x; S.boss.position.z = ROOT[2] + z; S.boss.heading = h; return; } S.boss = this._cast('', 'Jefe', ROOT[0] + x, ROOT[2] + z, h, 'armsCrossed', { y: ROOT[1] + GY, arch: 'mechanic', look: N.makeLook('mechanic', { female: false, scale: 1.03, gT: 1.2, gH: 1.1, skin: '#b07a55', hair: '#8f8a84', hairStyle: 'S', beard: true, hat: 'cap', hatCol: '#1d3a4a', shirt: '#c9c2ae', longSleeve: true, pants: '#2b3f4a', shoe: '#1c1c1c', glasses: false, bag: false }) }); }
  _clear(x, z, r) { for (const v of [...this.G.vehicles.list]) if (!v.air && !v.homeCar && !v.boat && !this.S.cars.includes(v) && hyp(v.position.x - x, v.position.z - z) < r) this.G.vehicles.remove(v); }
  _bag(on) { const T = this.set, b = T?.bag, P = this.G.player; if (!b) return; b.visible = !!on; if (on && P.J) { P.J.rWr.add(b); b.position.set(0, -0.35, 0.02); b.rotation.set(0, 0, 0); } else this.G.scene.add(b); }

  // =========================================================================== dawn
  _ferry(x, z, h, way) { const F = this.set.ferry, g = F.group, t = this.t; g.visible = true; g.position.set(x, SEA + 0.05 * sin(t * 0.8), z); g.rotation.set(0.006 * sin(t * 0.7), h, 0.012 * sin(t * 0.55), 'YXZ'); F.wake.visible = way > 0.02; F.wake.material.uniforms.uT.value = t; F.wake.material.uniforms.uK.value = way; F.mat.userData.U.uLamp.value = lerp(0.35, 1.6, this.G.world.nightFactor || 0); }
  _ferryOff() { if (this.set?.ferry) this.set.ferry.group.visible = false; }
  _beamOn(k) { const s = this.G.story4; if (!s) return; if (k) { if (this._put !== undefined) s.dark = this._put; this._put = undefined; if (this.active && this.shotId === 'puente') { s.k = 1; } } else { if (this._put === undefined) this._put = !!s.dark; s.dark = true; } }
  // something under his feet out at sea and on the ramp
  _deck() { this._deckOff(); this.S.cols = this.G.world.addColliders?.([{ minX: FERRY_X - 3.4, maxX: FERRY_X + 3.4, minZ: 440, maxZ: 520, h: SEA + DECK, walk: true }]); }
  _plank() { this._deckOff(); const L = []; for (let x = FOOT; x < QUAY.x + 7; x += 0.4) L.push({ minX: x, maxX: x + 0.4, minZ: QUAY.z - 1.6, maxZ: QUAY.z + 1.6, h: Math.max(0.02, rampY(x + 0.2)), walk: true }); this.S.cols = this.G.world.addColliders?.(L); }
  _deckOff() { const S = this.S; if (S?.cols) { this.G.world.removeColliders?.(S.cols); S.cols = null; } }
  _quay(S) {
    const G = this.G, F = G.vehicles; G.player.teleport(452, 0, -389, HP); this._clear(456, -395, 24); const v = F.spawn('pickup', 459.4, -399.0, -HP + 0.12, { persistent: true, color: LIME }); if (v) { v.driver = 'script'; v.autopilot = (c) => { const q = c.ctrl; q.steer = q.accel = q.reverse = 0; q.brake = 1; q.handbrake = true; }; v.lightsOn = false; v.passenger = false; S.cars.push(v); S.truck = v; v.object.add(this.set.crane.group); }
    const p = S.nadia = this._cast('nadia', 'Nadia', 460.2, -394.3, HP + 0.1, 'armsCrossed'); S.people.splice(S.people.indexOf(p), 1);
  }
  _aboard(S) {
    const G = this.G, v = S.truck, P = G.player; if (!v || v.removed) return; if (S.nadia && !S.nadia.removed && !G.npcs.seatPed(S.nadia, v, 'driver')) this._hide(); v.driver = 'script'; try { P.rideAs(v, { seat: 0 }); } catch (e) { this._hide(); }
    v.position.set(457.4, 0, -398.2); v.heading = -HP + 0.1; v.object.rotation.y = v.heading; v.sleep = false; v.lightsOn = true; v.autopilot = (c) => { const q = c.ctrl; q.reverse = q.brake = 0; q.handbrake = false; q.accel = clamp((7 - c.speed) * 0.4, 0, 0.6); q.steer = clamp(wrapAngle(c.heading + HP + 0.02) * -1.2, -0.3, 0.3); };
  }

  // =========================================================================== sound: everything is a request; without audio the film is the same
  _snd(id, o) { this.G.audio?.play?.(id, o); }
  _beat(v) { const S = this.S; if ((S.bt = (S.bt || 0) - this.dt) > 0 || v < 0.03) return; S.bt += 1 / 3.15; if (S.bt < 0) S.bt = 0.1; S.bn = (S.bn | 0) + 1; this._snd(S.bn & 1 ? 'thud' : 'clank', { volume: (S.bn & 1 ? 0.3 : 0.07) * v, pitch: S.bn & 1 ? 0.5 : 0.7 }); }
  _muffle(k, tc) { const A = this.G.audio; try { const g = A?._tone?.out?.gain; if (g && A.ctx) { g.cancelScheduledValues(A.ctx.currentTime); g.setTargetAtTime(k, A.ctx.currentTime, tc); } } catch (e) { /* only a colour */ } }
  _crackle(k) { const S = this.S, A = this.G.audio; if (k < 0.05 || (S.ck = (S.ck || 0) - this.dt) > 0) return; S.ck = 0.05 + ((S.cn = (S.cn || 0) + 0.618) % 1) * 0.16; try { if (!A?.ctx || !A._live?.()) return; const t = A.ctx.currentTime + 0.01; A.noise(A.fxBus, t, { dur: 0.03 + 0.05 * (S.cn % 1), peak: (0.1 + 0.22 * ((S.cn * 7) % 1)) * k, filt: { type: 'bandpass', f: 1200 + 3800 * ((S.cn * 3) % 1), Q: 1.4 } }); if ((S.cb = (S.cb || 0) - 0.12) < 0) { S.cb = 0.6; A.noise(A.fxBus, t, { type: 'brown', a: 0.4, dur: 1.4, hold: 0.3, peak: 0.55 * k, filt: { type: 'lowpass', f: 420 } }); } } catch (e) { /* silence is also good */ } }
  // the horn of the ferry: two pipes that do not quite agree
  _horn(vol, delay = 0, far = 0) { const A = this.G.audio; try { if (!A?.ctx || !A._live?.()) return; const t = A.ctx.currentTime + delay, out = A.fxBus; for (const [f, p] of [[87, 1], [130.5, 0.75], [174.8, 0.4]]) A.tone(out, t, { type: 'sawtooth', f: f * 0.985, f2: f, glide: 0.35, a: 0.16, hold: 1.5, dur: 1.1, peak: 0.16 * p * vol * (1 - far * 0.5), filt: { type: 'lowpass', f: lerp(1100, 380, far), Q: 0.8 } }); A.noise(out, t, { type: 'pink', a: 0.2, hold: 1.4, dur: 0.8, peak: 0.05 * vol, filt: { type: 'bandpass', f: 500, Q: 0.6 } }); } catch (e) { /* no horn */ } }
  _score() { const A = this.G.audio, S = this.S; if (!A?.playTrack) return; try { if (!this._track && A.registerTrack) this._track = A.registerTrack({ id: 'alba', name: 'Primer ferri', genre: 'Tema', bpm: 78, swing: 0, seed: 40417, style: 'theme', scale: 'minor', keys: [50], progs: [[0, 5, 2, 6], [3, 0, 5, 4]], chord: 4, form: ['verse', 'chorus', 'verse', 'chorus'], pump: 0, delaySteps: 3, delayFb: 0.4, delayWet: 0.32, verb: 0.46, trim: 1.1, hook: [[0, 4, 3], [3, 7, 5], [8, 6, 2], [10, 4, 6], [16, 5, 3], [19, 9, 5], [24, 8, 4], [28, 7, 4]] }); S.music = A.playTrack(this._track || 'puerto', { level: 0.85, restart: true, fade: 1.6 }) !== false; } catch (e) { S.music = A.playTrack('puerto', { level: 0.8 }) !== false; } }

  // =========================================================================== words on the picture
  _title(big, small = '') {
    let e = this._tEl; if (!e) { if (!big) return; e = this._tEl = document.createElement('div'); e.id = 'sr-introt'; e.style.cssText = `position:fixed;inset:0;z-index:6;pointer-events:none;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;color:${LIME};opacity:0;transition:opacity .4s ease`; document.body.appendChild(e); }
    if (big) e.innerHTML = `<div style="font-size:clamp(17px,2.5vw,34px)">${this.G.hud?.lettering?.(big) || big}</div><i style="width:clamp(60px,9vw,130px);height:3px;margin:1.9vh 0 1.6vh;background:${RED}"></i><p style="margin:0;font:600 clamp(15px,1.7vw,23px)/1.3 'Barlow Condensed','Arial Narrow',sans-serif;letter-spacing:.05em;color:${BRASS}">${small}</p>`; void e.offsetWidth; e.style.opacity = big ? 1 : 0;
  }
  // the horizon turns into the red line and the name stands on it
  _card(on, now = false) {
    let e = this._cardEl; if (!e) { if (!on) return; e = this._cardEl = document.createElement('div'); e.id = 'sr-introcard'; document.body.appendChild(e); }
    if (on) { const L = this.G.hud?.lettering, w = (s) => (L ? L.call(this.G.hud, s) : s); e.innerHTML = `<style>#sr-introcard{position:fixed;inset:0;z-index:6;pointer-events:none;opacity:1;transition:opacity .55s ease;color:${LIME}}#sr-introcard .l{position:absolute;left:0;right:0;top:var(--hz);height:max(3px,.5vh);background:${RED};transform:scaleX(0);transform-origin:var(--sx) 50%;animation:srIl .9s cubic-bezier(.6,0,.2,1) forwards}#sr-introcard .n{position:absolute;left:0;right:0;bottom:calc(100% - var(--hz) + 2.2vh);display:flex;justify-content:center;font-size:clamp(46px,min(13vw,23vh),220px);clip-path:inset(-60% -30% 0 -30%)}#sr-introcard .n>div{transform:translateY(112%);animation:srIn .95s .55s cubic-bezier(.16,.8,.24,1) forwards;filter:drop-shadow(0 .03em .14em #0e1b2077)}#sr-introcard .s{position:absolute;left:0;right:0;top:calc(var(--hz) + 3.2vh);text-align:center;font:700 clamp(19px,3.1vw,42px)/1 "Barlow Condensed","Arial Narrow",sans-serif;letter-spacing:.62em;text-indent:.62em;opacity:0;animation:srIs .8s 1.35s ease forwards;text-shadow:0 1px 10px #0e1b20aa}@keyframes srIl{to{transform:scaleX(1)}}@keyframes srIn{to{transform:none}}@keyframes srIs{to{opacity:1}}</style><div class="l"></div><div class="n"><div>${w('SOL ROJO')}</div></div><div class="s">LÍNEA ROJA</div>`;
      const cam = this.G.camera, d = _p.copy(this.cam.l).sub(this.cam.p); d.y = 0; d.normalize().multiplyScalar(4000).add(this.cam.p); d.y = SEA; cam.updateMatrixWorld(); d.project(cam); const hz = clamp((1 - d.y) / 2 * 100, 34, 70), s = this.G.world.sunDir; _l.copy(this.cam.p).addScaledVector(s, 4000).project(cam); e.style.setProperty('--hz', hz.toFixed(2) + '%'); e.style.setProperty('--sx', clamp((_l.x + 1) * 50, 0, 100).toFixed(1) + '%'); this._snd('thud', { volume: 0.8, pitch: 0.45 }); return; }
    e.style.opacity = 0; if (now) { e.remove(); this._cardEl = null; }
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
    on('hood:open', (e) => { const p = this.G.player?.position, q = e?.v?.position; if (p && q && hyp(p.x - q.x, p.z - q.z) < 6) did('capo'); }); on('workshop:open', () => did('taller')); on('gear', (e) => { if (this.G.settings.gearbox === 'manual' && e?.v && e.v === this.G.player?.vehicle) did('marchas'); });
  }
  _did(id) { if (!this.guide || this.guide.has(id)) return; this.guide.add(id); if (this._g?.id === id) { this.G.hud?.unhint?.(this._g.shown); this._g = null; this._gT = 1.6; } }
  _guideUpdate(dt) {
    const G = this.G, P = G.player, M = G.missions, D = this.guide, n = M?.storyIndex | 0;
    if (G.state.phase !== 'playing' || !P?.alive) return;
    if (n > 6 || GUIDE.every((g) => D.has(g.id))) { this.guide = null; if (this._g) G.hud?.unhint?.(this._g.shown); this._g = null; return; }
    if (n > 0 && !D.has('fin')) { D.add('fin'); for (const g of GUIDE) if (!g.later) D.add(g.id); } // after the first job only the bonnet, the gears, the awning and the workshop are left to tell
    if (M.run || M.side || M.cut || M._seq || (G.police?.wanted | 0) > 0) { if (this._g) { G.hud?.unhint?.(this._g.shown); this._g = null; } this._gT = 3; return; }
    // what he does by himself counts, shown or not
    if (!D.has('mover')) { const m = this._mv || (this._mv = { x: P.position.x, z: P.position.z, d: 0 }); m.d += Math.min(1, hyp(P.position.x - m.x, P.position.z - m.z)); m.x = P.position.x; m.z = P.position.z; if (m.d > 5) this._did('mover'); }
    if (P.vehicle && !P.passenger && !P.vehicle.air && !P.vehicle.boat) {
      this._carT = (this._carT || 0) + dt;
      if (this._view0 !== undefined && G.cameraRig.carView !== this._view0) this._did('camara');
      if (this._st0 !== undefined && G.audio && G.audio.stationIndex !== this._st0) this._did('radio');
    }
    if ((this._scan = (this._scan || 0) - dt) <= 0) { this._scan = 0.5; const a = awningNear(this); if (a && this._awn === a && !!a.awnUp !== this._awnUp) this._did('toldo'); this._awn = a; this._awnUp = !!a?.awnUp; }
    this._gT -= dt;
    let g = this._g;
    if (g && !g.def.when(this)) { G.hud?.unhint?.(g.shown); g = this._g = null; this._gT = Math.max(this._gT, 1); }
    if (this._gT > 0) return;
    const def = g?.def || GUIDE.find((q) => !D.has(q.id) && q.when(this)); if (!def) { this._gT = 0.5; return; }
    if (!g) g = this._g = { id: def.id, def, n: this._gn?.[def.id] || 0, shown: '' };
    // each hint is offered a few times, with time to act between them; then it is his business
    if (g.n >= (def.times || 3)) { this._did(def.id); return; }
    const t = def.text(this); if (!G.hud?.hint?.(t, def.ms || 7500, def.id === 'mover' && !g.n)) { this._gT = 0.4; return; }
    g.shown = t; g.n++; (this._gn || (this._gn = {}))[def.id] = g.n; this._gT = (def.ms || 7500) / 1000 + (def.wait || 14);
  }
}
const UP = V(0, 1, 0);

// ------------------------------------------------------------------------------------------------ first minutes, in the order they are offered
// later: still worth telling after the first job
const onFoot = (I) => !I.G.player.vehicle && !I.G.world.space, driving = (I) => { const P = I.G.player; return !!P.vehicle && !P.passenger && !P.vehicle.air && !P.vehicle.boat && (I._carT || 0) > 9; };
const nearTo = (I, p, r) => !!p && hyp(p.x - I.G.player.position.x, p.z - I.G.player.position.z) < r;
const awningNear = (I) => { if (!onFoot(I)) return null; const p = I.G.player.position; for (const v of I.G.vehicles?.list || []) if (v.meta?.awning && hyp(v.position.x - p.x, v.position.z - p.z) < 6 && Math.abs(v.speed) < 0.3) return v; return null; };
const garages = (I) => { const W = I.G.world.places; return ['garage', 'taller2', 'taller3', 'tallerIsla'].some((k) => nearTo(I, W[k], 45)); };
const GUIDE = [
  { id: 'mover', when: onFoot, text: (I) => { const d = I.G.input?.device; return d === 'touch' ? 'Mueve el {joystick} para andar y arrastra por la derecha de la pantalla para mirar. Mantén [CORRER] para correr.' : `Usa [W][A][S][D] para moverte, ${d === 'pad' ? 'el [Stick der.]' : 'el ratón'} para mirar y [Mayús] para correr.`; } },
  { id: 'piso', when: (I) => onFoot(I) && nearTo(I, I.G.world.places.safehouse, 45), times: 2, text: () => 'El piso de tu padre está en {Apartamentos Miramar}. Ponte ante el portal y pulsa [G] para subir.' },
  { id: 'casa', when: (I) => /^safehouse/.test(I.G.world.space?.id || ''), times: 1, ms: 8500, wait: 0, text: () => 'En la {cama} duermes y guardas la partida, y en el {armario} te cambias. Pulsa [G] junto a cada cosa.' },
  { id: 'coche', when: (I) => onFoot(I) && nearTo(I, I.G.vehicles?.homeCar?.position, 60) && !I.G.vehicles.homeCar.wrecked && !I.G.vehicles.homeCar.removed, times: 2, text: () => 'El {Tronador} rojo de la acera era de tu padre. Acércate y pulsa [F] para conducirlo.' },
  { id: 'capo', later: 1, when: (I) => onFoot(I) && !!I.G.vehicles?.nearHood?.(I.G.player.position), times: 2, wait: 25, text: () => 'Delante de cualquier coche abierto, pulsa [G] para levantar el {capó} y ver qué le pasa. Ciérralo antes de salir.' },
  { id: 'camara', later: 1, when: driving, times: 1, ms: 6500, wait: 4, text: () => 'Pulsa [C] para cambiar de cámara. La última es desde {el asiento del conductor}.' },
  { id: 'radio', later: 1, when: driving, times: 1, ms: 5500, wait: 4, text: () => 'Pulsa [R] para cambiar de {emisora}. Apagada también cuenta: se oye mejor el motor.' },
  { id: 'marchas', later: 1, when: (I) => driving(I) && I.G.tuning?.stats?.(I.G.player.vehicle)?.fuel !== 'electrico' && (I._carT || 0) > 45, times: 1, ms: 7500, wait: 10, text: (I) => (I.G.settings.gearbox === 'manual' ? 'Cambio manual: [X] sube marcha y [Z] la baja. Antes de la {línea roja}, a ser posible.' : 'El coche cambia solo. Si prefieres hacerlo tú, pon el {cambio manual} en Ajustes, Conducción: [X] sube y [Z] baja.') },
  { id: 'mapa', when: (I) => !I.G.world.space && (!I.G.player.vehicle || I.guide.has('radio') && I.guide.has('camara')), times: 2, text: () => 'Pulsa [M] para abrir el {mapa}. Desde ahí puedes marcar un destino en el GPS.' },
  { id: 'marisol', when: (I) => !I.G.world.space, times: 3, wait: 40, text: () => 'Nadia te espera en la {M} del radar. Cuando quieras empezar, ve a verla.' },
  { id: 'toldo', later: 1, when: (I) => !!awningNear(I), times: 1, ms: 7000, text: () => 'Las autocaravanas y la caravana llevan {toldo}. Ponte a su lado y pulsa [G] para sacarlo.' },
  { id: 'taller', later: 1, when: (I) => (I.G.missions?.storyIndex | 0) > 1 && !I.G.world.space && !!I.G.player.vehicle && !I.G.player.passenger && garages(I), times: 2, wait: 30, ms: 8000, text: () => 'Entra con el coche en el {taller}: ahí se arregla, se mejora y se mide en el banco de potencia.' },
];
