// SOL ROJO — Puerto Palmera. Player: Telmo Varela.
// Procedural low-poly character with a joint hierarchy, procedural animation
// (idle / walk / run / sprint / jump / swim / punch combo / aim / hit / death / seated),
// camera-relative movement, collisions, water, vehicle enter/exit, health & armor.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp, lerp, damp, dampAngle, wrapAngle, smoothstep, canvasTexture, TAU } from './util.js';

const WALK = 2, RUN = 6, SPRINT = 8, AIM_RUN = 3.4, SWIM = 2.3;
const GRAVITY = 22, JUMP_V = 6.6;
const WATER_Y = -0.6;
const HIP_H = 0.97;          // hip joint height above the soles
const SEAT_BUTT = 0.88;      // butt height above the soles in the seated pose
const LONG_GUNS = { smg: 1, shotgun: 1, rifle: 1 };

const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _q1 = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _e1 = new THREE.Euler(0, 0, 0, 'YXZ');
const _v3 = new THREE.Vector3();
const _v4 = new THREE.Vector3();
const _v5 = new THREE.Vector3();
const _ikA = new THREE.Vector3();
const _ikB = new THREE.Vector3();
const _ikC = new THREE.Vector3();
const _ikD = new THREE.Vector3();
const _ikE = new THREE.Vector3();
const _ikT = new THREE.Vector3();
const _ikF = new THREE.Vector3();
const _ikG = new THREE.Vector3();
const _m1 = new THREE.Matrix4();

const easeOut = (t) => 1 - (1 - t) * (1 - t);
const easeInOut = (t) => t * t * (3 - 2 * t);

// ------------------------------------------------------------------ textures
// ---------------------------------------------------------------- arms and hands
// tube through points [[x, y, z, r], ...] with rounded ends; pushes triangles into out { p, n }
function limb(out, pts, seg = 7) {
  const P = [], v = (a) => new THREE.Vector3(a[0], a[1], a[2]);
  const first = pts[0], last = pts[pts.length - 1], n = pts.length;
  const d0 = v(pts[1]).sub(v(first)).normalize(), d1 = v(last).sub(v(pts[n - 2])).normalize();
  const at = (a, d, k, r) => [a[0] + d.x * k, a[1] + d.y * k, a[2] + d.z * k, r];
  P.push(at(first, d0, -first[3], 0.0005), at(first, d0, -first[3] * 0.7, first[3] * 0.71), ...pts, at(last, d1, last[3] * 0.7, last[3] * 0.71), at(last, d1, last[3], 0.0005));
  const rings = []; let up = Math.abs(d0.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
  for (let i = 0; i < P.length; i++) {
    const t = v(P[Math.min(P.length - 1, i + 1)]).sub(v(P[Math.max(0, i - 1)])).normalize();
    const sx = new THREE.Vector3().crossVectors(up, t).normalize(), sy = new THREE.Vector3().crossVectors(t, sx); up = sy.clone();
    const c = v(P[i]), r = P[i][3], ring = [];
    for (let k = 0; k <= seg; k++) { const a = k / seg * TAU, nn = sx.clone().multiplyScalar(Math.cos(a)).addScaledVector(sy, Math.sin(a)); ring.push([c.clone().addScaledVector(nn, r), i === 0 ? t.clone().negate() : i === P.length - 1 ? t.clone() : i === 1 ? nn.clone().addScaledVector(t, -0.8).normalize() : i === P.length - 2 ? nn.clone().addScaledVector(t, 0.8).normalize() : nn]); }
    rings.push(ring);
  }
  const put = ([q, m]) => { out.p.push(q.x, q.y, q.z); out.n.push(m.x, m.y, m.z); };
  for (let i = 0; i < rings.length - 1; i++) for (let k = 0; k < seg; k++) { const a = rings[i][k], b = rings[i][k + 1], c = rings[i + 1][k + 1], d = rings[i + 1][k]; put(a); put(b); put(c); put(a); put(c); put(d); }
}
function limbGeo(list, seg = 7) {
  const o = { p: [], n: [] }; for (const l of list) limb(o, l, l.seg || seg);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(o.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(o.n, 3));
  const n = o.p.length / 3; g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(n * 2), 2)); g.setIndex([...Array(n).keys()]); return g; // same layout as the built-in shapes, so they merge
}
const mirrorX = (list) => list.map((l) => l.map(([x, y, z, r]) => [-x, y, z, r]));
// Left hand closed round a bar. Origin = centre of the bar; +Y = along the bar on the thumb side, +X = outwards (the heel of
// the hand), +Z = away from the driver, where the fingers go over. The wrist joint is at GRIP_WRIST.
const GRIP_WRIST = [0.052, -0.05, -0.058];
function gripHand() {
  const W = GRIP_WRIST, L = [];
  for (let i = 0; i < 4; i++) { // index first (top)
    const y = 0.031 - i * 0.0205, r = [0.0098, 0.0102, 0.0097, 0.0086][i], k = [1, 1.04, 0.98, 0.86][i], dx = [0, 0.002, 0.001, -0.003][i];
    const kn = [0.034 + dx, y, 0.016 - i * 0.002];
    // back of the hand to the knuckle, then three finger bones around the bar
    L.push([[W[0] - 0.004, W[1] + 0.016 - i * 0.008, W[2] + 0.006, 0.0165], [lerp(W[0], kn[0], 0.55) + 0.006, lerp(W[1], y, 0.6), lerp(W[2], kn[2], 0.55), 0.0155], [kn[0], kn[1], kn[2], r * 1.24]]);
    L.push([[kn[0], y, kn[2], r * 1.18], [0.017 * k, y - 0.001, 0.0315 * k + 0.002, r * 1.04], [-0.007, y - 0.0015, 0.0275 * k, r], [-0.0215, y - 0.002, 0.0085, r * 0.92], [-0.019, y - 0.002, -0.004, r * 0.84]]);
  }
  // heel of the hand, then the thumb lying along the bar on the driver's side
  L.push([[W[0] - 0.002, W[1] + 0.006, W[2] + 0.004, 0.0215], [0.036, -0.026, -0.024, 0.0195], [0.03, 0.002, -0.014, 0.0165]]);
  L.push([[0.04, -0.03, -0.034, 0.0165], [0.025, -0.006, -0.0335, 0.014], [0.0045, 0.014, -0.0295, 0.0118], [-0.0145, 0.0265, -0.0205, 0.01]]);
  return L;
}
const GRIP_NAIL = [[[-0.0115, 0.0255, -0.0285, 0.0052], [-0.0165, 0.0295, -0.0255, 0.0046]]];
const GRIP_RING = [[[0.0265, -0.0105, 0.0245, 0.0122], [0.0225, -0.0105, 0.028, 0.0122]]];
// Relaxed fist hanging from the wrist (origin), fingers down -Y and curled to +Z; the weapon socket is in its middle
function fistHand(side) {
  const L = []; L.push([[0, 0, 0, 0.0265], [0, -0.03, 0.006, 0.027], [0, -0.055, 0.004, 0.026]]);
  for (let i = 0; i < 4; i++) { const z = 0.036 - i * 0.021, r = 0.0108 - i * 0.0004; L.push([[side * 0.016, -0.03, z * 0.8, 0.015], [side * 0.019, -0.079, z, r * 1.25], [side * 0.006, -0.104, z + 0.002, r], [-side * 0.016, -0.094, z + 0.003, r * 0.95], [-side * 0.019, -0.072, z + 0.002, r * 0.88]]); }
  L.push([[-side * 0.004, -0.022, 0.024, 0.0155], [-side * 0.014, -0.048, 0.042, 0.0125], [-side * 0.022, -0.074, 0.043, 0.0105]]);
  return L;
}
const FOREARM = [[0, 0.0, 0, 0.0425], [0, -0.05, 0.003, 0.0445], [0, -0.11, 0.003, 0.041], [0, -0.18, 0.001, 0.0325], [0, -0.235, 0, 0.0268], [0, -0.262, 0, 0.0262]];
const _mB = new THREE.Matrix4(), _mW = new THREE.Matrix4(), _mI = new THREE.Matrix4();

// The hero's shirt: washed petrol-blue linen with a hand-printed red sun over three waves on the back, piping and a chest pocket.
// The cylinder seam (u = 0/1) is the body's front, so the white tee and the placket are painted at both edges and the sun sits
// at u = 0.5. The belly shows the lower 45 % of the picture and the chest the rest (see _buildModel), so nothing repeats.
function makeShirtTexture(teeStrip) {
  return canvasTexture(512, 512, (ctx, w, h) => {
    let s = 7;
    const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#2c7f88'); g.addColorStop(0.6, '#266f79'); g.addColorStop(1, '#1f5d67');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    // slub linen: threads of uneven tone both ways
    for (let i = 0; i < 900; i++) { const x = rnd() * w, y = rnd() * h, L = 14 + rnd() * 60; ctx.fillStyle = rnd() < 0.5 ? 'rgba(210,240,236,0.05)' : 'rgba(6,30,40,0.07)'; if (rnd() < 0.5) ctx.fillRect(x, y, L, 1); else ctx.fillRect(x, y, 1, L); }
    // soft creases
    for (let i = 0; i < 16; i++) { const x = rnd() * w, y = h * (0.45 + rnd() * 0.5), a = ctx.createLinearGradient(x - 9, 0, x + 9, 0); a.addColorStop(0, 'rgba(5,30,38,0)'); a.addColorStop(0.5, 'rgba(5,30,38,0.13)'); a.addColorStop(0.62, 'rgba(210,240,240,0.09)'); a.addColorStop(1, 'rgba(210,240,240,0)'); ctx.fillStyle = a; ctx.fillRect(x - 9, y - 30, 18, 60 + rnd() * 50); }
    if (!teeStrip) { // sleeves, yoke and collar: plain cloth with a cream piping at the hem
      ctx.fillStyle = '#f0dfbd'; ctx.fillRect(0, h * 0.87, w, h * 0.045); ctx.fillStyle = 'rgba(5,30,38,.25)'; ctx.fillRect(0, h * 0.915, w, 3); return;
    }
    // block print on the back (1 px is 2 mm across and 1 mm down)
    const X = w * 0.5, Y = h * 0.29, k = 0.52, R = 74;
    ctx.save(); ctx.translate(X, Y); ctx.scale(k, 1);
    ctx.fillStyle = '#e8432e'; ctx.beginPath(); ctx.arc(0, 0, R, 0, TAU); ctx.fill();
    ctx.lineCap = 'round'; for (let i = 0; i < 13; i++) { const a = Math.PI * (1 + i / 12); ctx.strokeStyle = i % 2 ? '#f6b04a' : '#e8432e'; ctx.lineWidth = i % 2 ? 7 : 9; const r0 = R + 13, r1 = R + (i % 2 ? 27 : 38); ctx.beginPath(); ctx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0); ctx.lineTo(Math.cos(a) * r1, Math.sin(a) * r1); ctx.stroke(); }
    // three waves cover the lower part of the sun
    for (let i = 0; i < 3; i++) { const y0 = 34 + i * 21; ctx.beginPath(); ctx.moveTo(-124, y0 + 30); for (let q = -124; q <= 124; q += 4) ctx.lineTo(q, y0 + Math.sin(q * 0.076 + i * 2.1) * 8); ctx.lineTo(124, y0 + 30); ctx.closePath(); ctx.fillStyle = '#266f79'; ctx.fill(); ctx.strokeStyle = '#f0dfbd'; ctx.lineWidth = 7 - i; ctx.beginPath(); for (let q = -112 + i * 16; q <= 112 - i * 16; q += 4) ctx[q === -112 + i * 16 ? 'moveTo' : 'lineTo'](q, y0 + Math.sin(q * 0.076 + i * 2.1) * 8); ctx.stroke(); }
    // worn ink
    for (let i = 0; i < 420; i++) { ctx.fillStyle = 'rgba(38,111,121,0.55)'; ctx.fillRect(-125 + rnd() * 250, -118 + rnd() * 215, 1 + rnd() * 4, 1 + rnd() * 2); }
    ctx.restore();
    const tw = Math.round(w * 0.05);
    const tee = (x0, x1) => { ctx.fillStyle = '#efe9dd'; ctx.fillRect(x0, 0, x1 - x0, h); ctx.fillStyle = 'rgba(80,70,60,0.10)'; for (let y = 0; y < h; y += 5) ctx.fillRect(x0, y, x1 - x0, 1); };
    tee(0, tw); tee(w - tw, w);
    // placket with cream piping and wooden buttons, chest pocket
    ctx.fillStyle = '#1c545e'; ctx.fillRect(tw, 0, 12, h); ctx.fillRect(w - tw - 12, 0, 12, h);
    ctx.fillStyle = '#f0dfbd'; ctx.fillRect(tw + 12, 0, 3, h); ctx.fillRect(w - tw - 15, 0, 3, h);
    ctx.fillStyle = '#b98246'; for (let y = 60; y < h; y += 74) { ctx.beginPath(); ctx.ellipse(w - tw - 6, y, 2.6, 5, 0, 0, TAU); ctx.fill(); }
    ctx.strokeStyle = '#1a4f58'; ctx.lineWidth = 2; ctx.strokeRect(w * 0.115, h * 0.2, 36, 74); ctx.fillStyle = '#f0dfbd'; ctx.fillRect(w * 0.115, h * 0.2, 36, 6);
    ctx.fillStyle = 'rgba(0,0,0,0.16)'; ctx.fillRect(tw - 5, 0, 5, h); ctx.fillRect(w - tw, 0, 5, h);
    // hem
    ctx.fillStyle = 'rgba(5,30,38,.35)'; ctx.fillRect(0, h * 0.972, w, 2);
  });
}
// canvas trousers: neutral cloth, the colour comes from the material (outfits change it)
function makeCanvasTexture() {
  return canvasTexture(128, 256, (ctx, w, h) => {
    ctx.fillStyle = '#ece8e0'; ctx.fillRect(0, 0, w, h);
    let s = 3; const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    for (let i = 0; i < 2600; i++) { ctx.fillStyle = rnd() < 0.5 ? 'rgba(255,255,255,0.10)' : 'rgba(60,40,20,0.08)'; const x = rnd() * w, y = rnd() * h; if (rnd() < 0.5) ctx.fillRect(x, y, 3, 1); else ctx.fillRect(x, y, 1, 3); }
    // side seams, faint crease and folds towards the knee end
    ctx.fillStyle = 'rgba(70,48,24,0.28)'; ctx.fillRect(w * 0.25, 0, 1.5, h); ctx.fillRect(w * 0.75, 0, 1.5, h);
    for (let i = 0; i < 9; i++) { const y = h * (0.62 + rnd() * 0.36), x = rnd() * w; ctx.strokeStyle = 'rgba(70,48,24,0.13)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + 14, y + 7, x + 30, y - 2 + rnd() * 6); ctx.stroke(); }
  });
}
// Head sphere: u = 0.25 is the face (+Z). Top of canvas = top of head.
function makeFaceTexture() {
  return canvasTexture(512, 256, (ctx, w, h) => {
    ctx.fillStyle = '#c4865c'; ctx.fillRect(0, 0, w, h);
    const fx = w * 0.25;
    // cheeks / jaw stubble
    const sg = ctx.createRadialGradient(fx, h * 0.8, 10, fx, h * 0.8, w * 0.13);
    sg.addColorStop(0, 'rgba(60,40,30,0.34)'); sg.addColorStop(0.7, 'rgba(60,40,30,0.22)'); sg.addColorStop(1, 'rgba(60,40,30,0)');
    ctx.fillStyle = sg; ctx.fillRect(0, h * 0.55, w * 0.5, h * 0.45);
    for (let i = 0; i < 500; i++) {
      const a = (Math.random() - 0.5) * w * 0.22, b = h * (0.63 + Math.random() * 0.33);
      ctx.fillStyle = 'rgba(40,25,18,0.35)'; ctx.fillRect(fx + a, b, 1.2, 1.2);
    }
    // lips
    ctx.fillStyle = '#9b5848';
    ctx.beginPath(); ctx.ellipse(fx, h * 0.705, w * 0.026, h * 0.016, 0, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#5a2f27'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(fx - w * 0.027, h * 0.703); ctx.quadraticCurveTo(fx, h * 0.712, fx + w * 0.027, h * 0.701); ctx.stroke();
    // eyes
    for (const sx of [-1, 1]) {
      const ex = fx + sx * w * 0.034, ey = h * 0.5;
      ctx.fillStyle = '#f3ede4';
      ctx.beginPath(); ctx.ellipse(ex, ey, w * 0.017, h * 0.022, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = '#3b2414';
      ctx.beginPath(); ctx.arc(ex + sx * 0.5, ey + 0.5, h * 0.019, 0, TAU); ctx.fill();
      ctx.fillStyle = '#0d0806';
      ctx.beginPath(); ctx.arc(ex + sx * 0.5, ey + 0.5, h * 0.009, 0, TAU); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.8)';
      ctx.fillRect(ex - 2, ey - 3, 2, 2);
      // upper lid
      ctx.strokeStyle = '#2a1810'; ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.ellipse(ex, ey + 1, w * 0.019, h * 0.025, 0, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke();
      // brows
      ctx.strokeStyle = '#1d130d'; ctx.lineWidth = 5; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(ex - sx * w * 0.018, h * 0.425); ctx.quadraticCurveTo(ex, h * 0.405, ex + sx * w * 0.022, h * 0.43); ctx.stroke();
    }
    // nose shadow
    ctx.fillStyle = 'rgba(110,60,35,0.35)';
    ctx.beginPath(); ctx.ellipse(fx, h * 0.62, w * 0.014, h * 0.02, 0, 0, TAU); ctx.fill();
    // ear shading
    for (const ux of [0.0, 0.5]) {
      ctx.fillStyle = 'rgba(120,60,40,0.25)';
      ctx.beginPath(); ctx.ellipse(w * ux, h * 0.52, w * 0.02, h * 0.06, 0, 0, TAU); ctx.fill();
    }
    ctx.fillStyle = 'rgba(120,60,40,0.25)';
    ctx.beginPath(); ctx.ellipse(w, h * 0.52, w * 0.02, h * 0.06, 0, 0, TAU); ctx.fill();
    // hairline at top/back (hair cap covers most of it)
    const hg = ctx.createLinearGradient(0, 0, 0, h * 0.42);
    hg.addColorStop(0, '#1a120d'); hg.addColorStop(0.8, '#1a120d'); hg.addColorStop(1, 'rgba(26,18,13,0)');
    ctx.fillStyle = hg; ctx.fillRect(0, 0, w, h * 0.42);
    // back of head: short faded hair down to the nape
    const bg = ctx.createLinearGradient(0, h * 0.3, 0, h * 0.85);
    bg.addColorStop(0, '#1a120d'); bg.addColorStop(1, 'rgba(40,28,20,0.0)');
    ctx.fillStyle = bg; ctx.fillRect(w * 0.55, h * 0.3, w * 0.4, h * 0.55);
  });
}
function makeHairTexture() {
  return canvasTexture(128, 64, (ctx, w, h) => {
    ctx.fillStyle = '#1b130e'; ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 260; i++) {
      const x = Math.random() * w, y = Math.random() * h;
      ctx.strokeStyle = Math.random() < 0.5 ? 'rgba(90,60,40,0.35)' : 'rgba(0,0,0,0.4)';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (Math.random() - 0.5) * 4, y + 6 + Math.random() * 6); ctx.stroke();
    }
  });
}
function makeSneakerTexture() {
  return canvasTexture(128, 64, (ctx, w, h) => {
    ctx.fillStyle = '#f4f4f2'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#e23a3f';
    ctx.beginPath(); ctx.moveTo(w * 0.2, h * 0.75); ctx.quadraticCurveTo(w * 0.5, h * 0.2, w * 0.85, h * 0.35); ctx.lineTo(w * 0.85, h * 0.5); ctx.quadraticCurveTo(w * 0.5, h * 0.4, w * 0.3, h * 0.8); ctx.fill();
    ctx.fillStyle = '#1d2a44'; ctx.fillRect(0, h * 0.86, w, h * 0.14);
    ctx.strokeStyle = 'rgba(0,0,0,0.15)';
    for (let x = 8; x < w; x += 10) { ctx.beginPath(); ctx.moveTo(x, h * 0.86); ctx.lineTo(x, h); ctx.stroke(); }
  });
}

// ------------------------------------------------------------------ dust / splash particles
class Puffs {
  constructor(scene, n = 64) {
    this.n = n; this.i = 0;
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(n * 3);
    this.vel = new Float32Array(n * 3);
    this.life = new Float32Array(n);
    this.max = new Float32Array(n).fill(1);
    this.size = new Float32Array(n);
    this.col = new Float32Array(n * 3);
    for (let k = 0; k < n; k++) this.pos[k * 3 + 1] = -999;
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute('aLife', new THREE.BufferAttribute(this.life, 1));
    g.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1));
    g.setAttribute('aColor', new THREE.BufferAttribute(this.col, 3));
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { uScale: { value: 400 } },
      vertexShader: `attribute float aLife; attribute float aSize; attribute vec3 aColor; varying float vL; varying vec3 vC; uniform float uScale;
        void main(){ vL=aLife; vC=aColor; vec4 mv=modelViewMatrix*vec4(position,1.0); gl_Position=projectionMatrix*mv;
          gl_PointSize = aLife<=0.0 ? 0.0 : aSize*(1.6-aLife*0.6)*uScale/max(0.5,-mv.z); }`,
      fragmentShader: `varying float vL; varying vec3 vC; void main(){ vec2 c=gl_PointCoord-0.5; float d=length(c); if(d>0.5) discard;
          float a=smoothstep(0.5,0.1,d)*clamp(vL,0.0,1.0)*0.55; gl_FragColor=vec4(vC,a); }`,
    });
    this.points = new THREE.Points(g, m);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
    this.geo = g;
    scene.add(this.points);
  }
  emit(x, y, z, count, spread, up, r, gcol, b, size = 0.35, life = 0.8) {
    for (let k = 0; k < count; k++) {
      const i = this.i; this.i = (this.i + 1) % this.n;
      const a = Math.random() * TAU, s = spread * (0.4 + Math.random() * 0.6);
      this.pos[i * 3] = x + Math.cos(a) * 0.15; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z + Math.sin(a) * 0.15;
      this.vel[i * 3] = Math.cos(a) * s; this.vel[i * 3 + 1] = up * (0.5 + Math.random() * 0.8); this.vel[i * 3 + 2] = Math.sin(a) * s;
      this.life[i] = 1; this.max[i] = life * (0.7 + Math.random() * 0.6);
      this.size[i] = size * (0.7 + Math.random() * 0.6);
      this.col[i * 3] = r; this.col[i * 3 + 1] = gcol; this.col[i * 3 + 2] = b;
    }
    this.active = true;
  }
  update(dt) {
    if (!this.active) return;
    let any = false;
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) continue;
      any = true;
      this.life[i] -= dt / this.max[i];
      const k = i * 3;
      this.pos[k] += this.vel[k] * dt; this.pos[k + 1] += this.vel[k + 1] * dt; this.pos[k + 2] += this.vel[k + 2] * dt;
      const dr = Math.exp(-3 * dt);
      this.vel[k] *= dr; this.vel[k + 2] *= dr; this.vel[k + 1] = this.vel[k + 1] * dr - 1.5 * dt;
      if (this.life[i] <= 0) { this.life[i] = 0; this.pos[k + 1] = -999; }
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.aLife.needsUpdate = true;
    this.geo.attributes.aSize.needsUpdate = true;
    this.geo.attributes.aColor.needsUpdate = true;
    this.active = any;
  }
}

// ------------------------------------------------------------------ Player
export class Player {
  constructor(G) {
    this.G = G;
    this.object = new THREE.Group();
    this.object.name = 'player';
    this.position = this.object.position;
    this.heading = 0;
    this.velocity = new THREE.Vector3();
    this.radius = 0.4;
    this.height = 1.8;
    this.health = 100;
    this.armor = 0;
    this.alive = true;
    this.vehicle = null;
    this.isAiming = false;
    this.state = 'foot';          // 'foot' | 'entering' | 'car' | 'exiting' | 'dead'
    this.swimming = false;
    this.grounded = true;
    this.nearVehicle = null;
    this.speed = 0;               // horizontal speed m/s
    this.isSprinting = false;
    this.walkMode = false;
    this.invuln = 0;
    this.name = 'Telmo Varela';

    // animation state
    this.phase = 0;
    this.animSpeed = 0;
    this.turnRate = 0;
    this.lean = 0;
    this.accLean = 0;
    this.land = 0;
    this.airT = 0;
    this.aimW = 0;
    this.guardW = 0;
    this.seatW = 0;
    this.swimW = 0;
    this.swimMoveW = 0;
    this.punch = { t: 1, idx: 0, hand: 1, queued: false, hit: false, combo: 0, lastEnd: -9 };
    this.shootT = 1;
    this.hitT = 1; this.hitDir = 0;
    this.reloadT = 1; this.reloadDur = 1.2;
    this.throwT = 1;
    this.cheerT = 1;
    this.carryW = 0;
    this.ikW = 0;
    this.skidT = 0; this.skidDir = 0;
    this.climb = null;
    this.onVehicle = null;
    this.cameraFade = 1;
    this._exitPending = 0;
    this._exitQueued = false;
    this.deathT = 0; this.deathDir = 1; this.deathSide = 0;
    this.lookYaw = 0; this.lookTarget = 0; this.lookTimer = 2;
    this.stepSide = 0;
    this._lastStepPhase = 0;
    this._aimCtl = false;
    this._prevHeading = 0;
    this._prevSpeed = 0;
    this._enter = null;
    this._exit = null;
    this.passenger = null;        // { v, pos, canLeave } while riding as a passenger, see rideAs
    this._stray = 0;              // > 0 while he is being brought back from outside the map
    this._helpCooldown = 0;
    this._helpVeh = null;
    this._deathEmitted = false;
    this._tmpOffset = new THREE.Vector3();
    this.P = {};
    this._resetPose(this.P);

    this._buildModel();
    G.scene.add(this.object);
    this.puffs = new Puffs(G.scene);
  }

  async init() {
    const sp = this.G.world?.spawn || { x: 0, z: 0, heading: 0 };
    this.position.set(sp.x, 0, sp.z);
    this.heading = sp.heading || 0;
    this.object.rotation.y = this.heading;
    this.G.events?.on?.('vehicle:exploded', (e) => {
      const v = e?.v || e;
      if (v && this.vehicle === v) {
        this.exitVehicle(true);
        this.damage(200, { type: 'explosion', position: v.position });
      } else if (v && this._enter?.v === v) { this._cancelEnter(); }
    });
    this.G.events?.on?.('phase', (e) => {
      if (e?.phase === 'title') this.setAiming(false);
    });
  }

  // ================================================================ model
  _buildModel() {
    const M = (opts) => new THREE.MeshStandardMaterial(Object.assign({ roughness: 0.8, metalness: 0 }, opts));
    const mats = this.mats = {
      skin: M({ color: 0xb98766, roughness: 0.62 }),
      face: M({ map: makeFaceTexture(), roughness: 0.65 }),
      hair: M({ map: makeHairTexture(), color: 0xffffff, roughness: 0.96 }),
      shirt: M({ map: makeShirtTexture(true), roughness: 0.75 }),
      sleeve: M({ map: makeShirtTexture(false), roughness: 0.75 }),
      tee: M({ color: 0xf0ede6, roughness: 0.85 }),
      jeans: M({ map: makeCanvasTexture(), color: 0xcdae7c, roughness: 0.92 }),
      belt: M({ color: 0x2b1b12, roughness: 0.5 }),
      buckle: M({ color: 0xd8b25a, roughness: 0.3, metalness: 0.8 }),
      shoe: M({ map: makeSneakerTexture(), roughness: 0.6 }),
      sole: M({ color: 0xe8e4da, roughness: 0.9 }),
      gold: M({ color: 0xe8c063, roughness: 0.25, metalness: 0.9 }),
      watch: M({ color: 0x222222, roughness: 0.4, metalness: 0.6 }),
      dark: M({ color: 0x15100c, roughness: 0.6 }),
      nail: M({ color: 0xe0a98c, roughness: 0.4 }),
    };
    const add = (parent, geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.scale.set(sx, sy, sz);
      m.castShadow = true; m.receiveShadow = false;
      parent.add(m);
      return m;
    };
    const grp = (parent, x = 0, y = 0, z = 0, order = 'XYZ') => {
      const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.order = order; parent.add(g); return g;
    };
    const J = this.J = {};
    const model = J.model = new THREE.Group();
    model.name = 'hero';
    this.model = model;
    this.object.add(model);

    // --- shared geometries
    const sph = new THREE.SphereGeometry(1, 14, 10);
    const sphLo = new THREE.SphereGeometry(1, 10, 8);

    // ---------- hips / pelvis
    const hips = J.hips = grp(model, 0, HIP_H, 0, 'YXZ');
    add(hips, new THREE.CylinderGeometry(0.165, 0.155, 0.2, 14, 1), mats.jeans, 0, -0.01, 0, 0, 0, 0, 1, 1, 0.72);
    add(hips, new THREE.CylinderGeometry(0.168, 0.168, 0.045, 14, 1), mats.belt, 0, 0.085, 0, 0, 0, 0, 1, 1, 0.74);
    add(hips, new THREE.BoxGeometry(0.06, 0.04, 0.02), mats.buckle, 0, 0.085, 0.122);
    // seat: one soft volume, no pair of spheres
    add(hips, sph, mats.jeans, 0, -0.052, -0.028, 0, 0, 0, 0.158, 0.115, 0.103);
    add(hips, sph, mats.jeans, 0, -0.045, 0.01, 0, 0, 0, 0.15, 0.115, 0.098);

    // ---------- spine (belly) + chest
    const spine = J.spine = grp(hips, 0, 0.08, 0, 'YXZ');
    // untucked shirt hem flares a little over the belt
    // (the belly shows the lower 45 % of the shirt texture, the chest the rest; both overlap at the same section)
    const vRange = (g, a, b) => { const u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setY(i, a + (b - a) * u.getY(i)); return g; };
    add(spine, vRange(new THREE.CylinderGeometry(0.1765, 0.186, 0.25, 20, 2, true), 0, 0.46), mats.shirt, 0, 0.095, 0.0, 0, 0, 0, 1, 1, 0.68);
    add(spine, new THREE.CylinderGeometry(0.17, 0.17, 0.02, 16, 1), mats.tee, 0, -0.025, 0, 0, 0, 0, 0.98, 1, 0.68);
    const chest = J.chest = grp(spine, 0, 0.2, 0, 'YXZ');
    const torsoGeo = vRange(new THREE.CylinderGeometry(0.2, 0.1775, 0.31, 20, 4, true), 0.42, 1);
    // shape the chest: slightly broader at pecs, flatter back
    {
      const p = torsoGeo.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
        const t = (y + 0.155) / 0.31;
        let zz = z * 0.68;
        if (z > 0) zz *= 1 + 0.16 * Math.sin(t * Math.PI) ; // pecs
        const xx = x * (1 + 0.05 * t);
        p.setXYZ(i, xx, y, zz);
      }
      torsoGeo.computeVertexNormals();
    }
    add(chest, torsoGeo, mats.shirt, 0, 0.13, 0);
    // shoulders yoke (rounded top)
    add(chest, sph, mats.sleeve, 0, 0.262, -0.002, 0, 0, 0, 0.212, 0.07, 0.137);
    // open collar lapels
    const collar = new THREE.TorusGeometry(0.083, 0.015, 6, 20, Math.PI * 1.45);
    add(chest, collar, mats.sleeve, 0, 0.275, -0.005, Math.PI / 2 - 0.2, 0, Math.PI * 0.775, 1.05, 0.85, 1.2);
    // tee neckline + gold chain
    add(chest, new THREE.TorusGeometry(0.062, 0.012, 6, 16), mats.tee, 0, 0.285, 0.015, Math.PI / 2 - 0.25, 0, 0);
    add(chest, new THREE.TorusGeometry(0.07, 0.0045, 5, 20), mats.gold, 0, 0.27, 0.03, Math.PI / 2 - 0.55, 0, 0);

    // ---------- neck / head
    const neck = J.neck = grp(chest, 0, 0.285, 0.0, 'YXZ');
    add(neck, new THREE.CylinderGeometry(0.052, 0.058, 0.12, 10, 1), mats.skin, 0, 0.04, 0.005);
    const head = J.head = grp(neck, 0, 0.09, 0.01, 'YXZ');
    add(head, new THREE.SphereGeometry(1, 20, 14), mats.face, 0, 0.1, 0, 0, 0, 0, 0.098, 0.118, 0.11);
    // jaw / chin
    add(head, sph, M({ color: 0xa97253, roughness: 0.85 }), 0, 0.05, 0.018, 0, 0, 0, 0.08, 0.06, 0.085);
    add(head, sph, mats.skin, 0, 0.032, 0.058, 0, 0, 0, 0.038, 0.032, 0.042);
    // nose (bridge + tip + nostrils)
    add(head, sph, mats.skin, 0, 0.09, 0.104, -0.25, 0, 0, 0.013, 0.03, 0.016);
    add(head, sphLo, mats.skin, 0, 0.068, 0.114, 0, 0, 0, 0.017, 0.014, 0.015);
    add(head, sphLo, mats.skin, 0.012, 0.064, 0.108, 0, 0, 0, 0.011, 0.009, 0.01);
    add(head, sphLo, mats.skin, -0.012, 0.064, 0.108, 0, 0, 0, 0.011, 0.009, 0.01);
    // ears
    add(head, sphLo, mats.skin, 0.097, 0.095, -0.005, 0, 0, 0, 0.016, 0.03, 0.022);
    add(head, sphLo, mats.skin, -0.097, 0.095, -0.005, 0, 0, 0, 0.016, 0.03, 0.022);
    // hair: cap tilted back + quiff + sides
    const cap = new THREE.SphereGeometry(1, 18, 10, 0, TAU, 0, Math.PI * 0.52);
    add(head, cap, mats.hair, 0, 0.125, -0.01, -0.42, 0, 0, 0.106, 0.112, 0.118);
    add(head, sph, mats.hair, 0, 0.19, 0.06, -0.35, 0, 0, 0.078, 0.026, 0.05);
    add(head, sph, mats.hair, 0.088, 0.13, -0.02, 0, 0, 0, 0.022, 0.05, 0.075);
    add(head, sph, mats.hair, -0.088, 0.13, -0.02, 0, 0, 0, 0.022, 0.05, 0.075);
    // eyebrows ridge shading (tiny dark boxes help the face read from distance)
    const brow = new THREE.BoxGeometry(0.03, 0.007, 0.01);
    add(head, brow, mats.dark, 0.034, 0.128, 0.104, 0, 0.25, -0.1);
    add(head, brow, mats.dark, -0.034, 0.128, 0.104, 0, -0.25, 0.1);

    // ---------- arms
    const armGeoSleeve = new THREE.CylinderGeometry(0.0745, 0.066, 0.17, 14, 1, true);
    const armGeoUpper = limbGeo([[[0, -0.05, 0, 0.05], [0, -0.13, 0.002, 0.0485], [0, -0.21, 0.002, 0.0445], [0, -0.29, 0, 0.0425]]], 14);   // runs into the elbow without a step
    const armGeoFore = limbGeo([FOREARM], 14);
    const buildArm = (side) => {
      // side: +1 = left (+X), -1 = right (-X)
      const sh = grp(chest, side * 0.205, 0.215, -0.005, 'YXZ');
      add(sh, sph, mats.sleeve, -side * 0.008, -0.008, 0, 0, 0, 0, 0.0835, 0.08, 0.078);
      add(sh, armGeoSleeve, mats.sleeve, 0, -0.082, 0);
      add(sh, armGeoUpper, mats.skin);
      const el = grp(sh, 0, -0.29, 0, 'YXZ');
      add(el, sph, mats.skin, 0, 0, 0, 0, 0, 0, 0.0432, 0.0432, 0.0432);
      add(el, armGeoFore, mats.skin, 0, 0, 0);
      const wr = grp(el, 0, -0.265, 0, 'YXZ');
      const hand = grp(wr); hand.name = 'hand';   // hidden while a driving grip is drawn instead (see _updateGrips)
      add(hand, limbGeo(fistHand(side), 6), mats.skin);
      if (side > 0) {
        // watch on the left wrist
        add(wr, new THREE.CylinderGeometry(0.0305, 0.0315, 0.019, 18, 1), mats.watch, 0, 0.024, 0);
        add(wr, new THREE.CylinderGeometry(0.0185, 0.02, 0.009, 18), mats.gold, 0.0315, 0.024, -0.004, 0, 0.12, -Math.PI / 2);
        add(wr, new THREE.CylinderGeometry(0.0155, 0.0155, 0.0098, 18), mats.tee, 0.0325, 0.024, -0.004, 0, 0.12, -Math.PI / 2);
        add(wr, new THREE.BoxGeometry(0.002, 0.012, 0.0014), mats.dark, 0.0378, 0.028, -0.004);
        add(wr, new THREE.BoxGeometry(0.002, 0.0014, 0.009), mats.dark, 0.0378, 0.0235, -0.0075);
      }
      return { sh, el, wr, hand };
    };
    const L = buildArm(1), R = buildArm(-1);
    J.lSh = L.sh; J.lEl = L.el; J.lWr = L.wr;
    J.rSh = R.sh; J.rEl = R.el; J.rWr = R.wr;
    // driving grips: children of the model, placed on the wheel every step
    for (const k of ['l', 'r']) {
      const H = this['_' + k + 'Hand'] = { rest: (k === 'l' ? L : R).hand, g: new THREE.Group(), side: k === 'l' ? 1 : -1, ang: null, t: 1, pos: new THREE.Vector3(), q: new THREE.Quaternion(), p0: new THREE.Vector3(), q0: new THREE.Quaternion(), mode: '' };
      const f = k === 'l' ? (x) => x : mirrorX;
      add(H.g, limbGeo(f(gripHand()), 7), mats.skin); add(H.g, limbGeo(f(GRIP_NAIL), 6), mats.nail);
      if (k === 'r') add(H.g, limbGeo(f(GRIP_RING), 10), mats.gold);
      H.g.visible = false; H.g.matrixAutoUpdate = false; model.add(H.g);
    }
    // weapon socket: +Z = barrel direction when the arm points forward, +Y = up
    const wh = this.weaponHand = new THREE.Object3D();
    wh.name = 'weaponHand';
    wh.position.set(0, -0.055, 0.01);
    wh.rotation.set(Math.PI / 2, 0, 0);
    J.rWr.add(wh);
    this._whRest = wh.quaternion.clone();
    const lh = this.leftHand = new THREE.Object3D();
    lh.position.set(0, -0.055, 0.01); lh.rotation.set(Math.PI / 2, 0, 0);
    J.lWr.add(lh);

    // ---------- legs
    const thighGeo = new THREE.CylinderGeometry(0.083, 0.062, 0.44, 12, 2);
    const shinGeo = new THREE.CylinderGeometry(0.06, 0.054, 0.42, 12, 2);
    const cuffGeo = new THREE.CylinderGeometry(0.062, 0.066, 0.06, 12, 1);
    const shoeGeo = new THREE.BoxGeometry(0.105, 0.08, 0.25);
    {
      // round the toe of the sneaker
      const p = shoeGeo.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
        if (z > 0) p.setXYZ(i, x * 0.85, y > 0 ? y * 0.55 : y, z);
        else if (y > 0) p.setXYZ(i, x * 0.92, y * 1.25, z);
      }
      shoeGeo.computeVertexNormals();
    }
    const soleGeo = new THREE.BoxGeometry(0.112, 0.028, 0.27);
    const buildLeg = (side) => {
      const th = grp(hips, side * 0.095, -0.03, 0);
      add(th, sphLo, mats.jeans, 0, -0.005, 0, 0, 0, 0, 0.085, 0.08, 0.085);
      add(th, thighGeo, mats.jeans, 0, -0.22, 0);
      const kn = grp(th, 0, -0.45, 0);
      add(kn, sphLo, mats.jeans, 0, 0, 0.005, 0, 0, 0, 0.064, 0.064, 0.066);
      add(kn, shinGeo, mats.jeans, 0, -0.21, 0);
      add(kn, cuffGeo, mats.jeans, 0, -0.39, 0);
      const an = grp(kn, 0, -0.43, 0);
      add(an, shoeGeo, mats.shoe, 0, -0.012, 0.045);
      add(an, soleGeo, mats.sole, 0, -0.058, 0.045);
      return { th, kn, an };
    };
    const LL = buildLeg(1), RL = buildLeg(-1);
    J.lTh = LL.th; J.lKn = LL.kn; J.lAn = LL.an;
    J.rTh = RL.th; J.rKn = RL.kn; J.rAn = RL.an;
    this._mergeStatic();
    this._patchMaterials();
  }

  // Night lift + view-space rim light (so Telmo reads against dark streets) and a dithered
  // camera-proximity fade, shared by every material of the hero.
  _patchMaterials() {
    const U = this._shU = { uNightLift: { value: 0 }, uRim: { value: new THREE.Color(0, 0, 0) }, uFade: { value: 1 } };
    const seen = new Set();
    this.model.traverse((o) => {
      if (!o.isMesh || !o.material || seen.has(o.material)) return;
      const m = o.material; seen.add(m);
      m.onBeforeCompile = (sh) => {
        sh.uniforms.uNightLift = U.uNightLift; sh.uniforms.uRim = U.uRim; sh.uniforms.uFade = U.uFade;
        sh.fragmentShader = 'uniform float uNightLift;\nuniform vec3 uRim;\nuniform float uFade;\n' + sh.fragmentShader
          .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n\tif (uFade < 0.995) { float dz = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))); if (dz > uFade) discard; }')
          .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n\ttotalEmissiveRadiance += diffuseColor.rgb * uNightLift;\n\t{ float rimF = 1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0); totalEmissiveRadiance += uRim * (rimF * rimF * rimF); }');
      };
      m.customProgramCacheKey = () => 'sol-hero-2';
      m.needsUpdate = true;
    });
    // shadows: only the big body parts cast (hands, shoes, face details, jewellery don't)
    let casters = 0;
    this.model.traverse((o) => {
      if (!o.isMesh) return;
      if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
      const r = o.geometry.boundingSphere?.radius || 0;
      const small = ['lWr', 'rWr', 'lAn', 'rAn', 'neck'].some((k) => this.J[k] === o.parent) || o.parent?.name === 'hand' || o.parent === this._lHand.g || o.parent === this._rHand.g;
      o.castShadow = !small && r > 0.125;
      if (o.castShadow) casters++;
    });
    this.shadowCasters = casters;
  }

  setCameraFade(f) {
    this.cameraFade = f;
    if (this._shU) this._shU.uFade.value = f;
  }

  // Merge the meshes rigidly attached to each joint by material -> far fewer draw calls.
  _mergeStatic() {
    let before = 0, after = 0;
    for (const key in this.J) {
      const joint = this.J[key];
      const byMat = new Map();
      for (const c of joint.children) {
        if (!c.isMesh) continue;
        before++;
        if (!byMat.has(c.material)) byMat.set(c.material, []);
        byMat.get(c.material).push(c);
      }
      for (const [mat, list] of byMat) {
        if (list.length < 2) { after++; continue; }
        const geos = [];
        for (const m of list) {
          m.updateMatrix();
          const g = m.geometry.clone();
          g.applyMatrix4(m.matrix);
          for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal' && name !== 'uv') g.deleteAttribute(name);
          geos.push(g.index ? g : g.toNonIndexed());
        }
        let merged = null;
        try { merged = mergeGeometries(geos, false); } catch (e) { merged = null; }
        if (!merged) { after += list.length; continue; }
        for (const m of list) joint.remove(m);
        const mesh = new THREE.Mesh(merged, mat);
        mesh.castShadow = true;
        joint.add(mesh);
        after++;
      }
    }
    this.meshCount = after;
  }

  setModelVisible(b) { if (this.model) this.model.visible = !!b; }

  // Driver's seat: only his head is hidden (cameraRig calls this every frame)
  setFirstPerson(on) {
    if (!!on === !!this._fpOff) return;
    const J = this.J, back = (k) => { for (const j of ['chest', 'spine']) for (const o of J[j].children) if (o.isMesh) { o.position.z -= 0.13 * k; o.position.y -= 0.05 * k; } }; // the shirt out of the way of the road
    if (!on) { for (const o of this._fpOff) o.visible = true; this._fpOff = null; back(-1); return; }
    back(1);
    const L = this._fpOff = [], off = (o) => { if (o.visible) { o.visible = false; L.push(o); } };
    off(J.head); for (const o of J.neck.children) if (o.isMesh) off(o);
  }

  // ================================================================ public API
  setAiming(b) { this._aimCtl = true; this.isAiming = !!b && this.alive && !this.vehicle; }

  playAnim(name, duration) {
    switch (name) {
      case 'punch':
        // combat reuses 'punch' for the grenade throw: play a proper overhand throw instead
        if (this.G.combat?.current === 'grenade') this.throwT = 0; else this._startPunch();
        break;
      case 'throw': this.throwT = 0; break;
      case 'shoot': this.shootT = 0; break;
      case 'hit': this.hitT = 0; this.hitDir = (Math.random() - 0.5) * 2; break;
      case 'reload': {
        const d = Number.isFinite(duration) ? duration : this.G.combat?._reloadDur;
        this.reloadDur = clamp(Number.isFinite(d) ? d : 1.2, 0.4, 4);
        this.reloadT = 0;
        break;
      }
      case 'cheer': case 'celebrate': this.cheerT = 0; break;
      default: break;
    }
  }
  get isPunching() { return this.punch.t < 1; }

  _startPunch() {
    const p = this.punch;
    if (p.t < 0.55) { p.queued = true; return; }
    const t = this.G.time.t;
    // chaining inside the current punch (or within 0.45 s of the last one) advances the combo
    const chaining = p.t < 1 || (t - p.lastEnd < 0.45);
    p.combo = chaining ? (p.combo + 1) % 3 : 0;
    if (p.t < 1) p.lastEnd = t;
    p.idx = p.combo;
    p.hand = p.idx === 1 ? 1 : -1;   // right, left, right hook
    p.t = 0; p.hit = false; p.queued = false;
    p.dur = p.idx === 2 ? 0.46 : 0.34;
  }

  damage(amount, source) {
    if (!this.alive || amount <= 0) return;
    if (this.invuln > 0 && !(source && source.type === 'explosion')) return;
    let a = amount;
    if (this.armor > 0) {
      const absorbed = Math.min(this.armor, a * 0.85);
      this.armor -= absorbed; a -= absorbed;
    }
    this.health = Math.max(0, this.health - a);
    this.G.hud?.flash?.(this.armor > 0 && a < amount * 0.5 ? 'rgba(60,140,255,0.35)' : 'rgba(255,30,30,0.4)');
    this.G.cameraRig?.shake?.(Math.min(1, 0.25 + amount / 60), 0.3);
    const sp = source?.position;
    if (sp && sp.x !== undefined) {
      const dx = sp.x - this.position.x, dz = sp.z - this.position.z;
      const rel = wrapAngle(Math.atan2(dx, dz) - this.heading);
      this.hitDir = Math.abs(rel) < Math.PI / 2 ? -1 : 1;   // -1 hit from the front -> bend back
      this._hitFromFront = Math.abs(rel) < Math.PI / 2;
    } else { this.hitDir = (Math.random() - 0.5) * 2; this._hitFromFront = true; }
    if (this.state !== 'car') this.hitT = 0;
    if (this.health <= 0) this._die(source);
  }

  heal(n) { this.health = clamp(this.health + n, 0, 100); }
  addArmor(n) { this.armor = clamp(this.armor + n, 0, 100); }

  _die(source) {
    if (!this.alive) return;
    this.alive = false;
    this.isAiming = false;
    if (this.vehicle) this.exitVehicle(true);
    if (this._enter) this._cancelEnter();
    if (this.climb) { this.climb = null; this.grounded = false; }
    this.state = 'dead';
    this.deathT = 0;
    this.deathDir = this._hitFromFront === false ? 1 : -1;     // fall away from the hit
    this.deathSide = (Math.random() - 0.5) * 0.6;
    this.velocity.set(0, Math.min(this.velocity.y, 0), 0);
    this._stray = 0;
    if (!this._deathEmitted) {
      this._deathEmitted = true;
      this.G.events.emit('player:died', { source, position: this.position.clone() });
    }
  }

  respawn(x, z) {
    this.G.interiors?.forceExit?.();
    this.motion = null; this.airPose = null; this._stray = 0; this._adrift = 0;
    if (this.vehicle) this.exitVehicle(true);
    this._enter = null; this._exit = null;
    this._attachModelToSelf();
    this.position.set(x, 0, z); this._safe = null;
    this.velocity.set(0, 0, 0);
    this.health = 100;
    this.armor = 0;
    this.alive = true;
    this._deathEmitted = false;
    this.state = 'foot';
    this.swimming = false; this.swimW = 0;
    this.deathT = 0; this.hitT = 1; this.punch.t = 1; this.shootT = 1; this.reloadT = 1; this.throwT = 1;
    this.climb = null; this.skidT = 0; this.onVehicle = null; this._exitPending = 0; this._exitQueued = false;
    this.isAiming = false; this.aimW = 0; this.seatW = 0;
    this.invuln = 2;
    this.grounded = true;
    this.G.state.mode = 'foot';
    // face away from the nearest building wall if possible
    const place = Object.values(this.G.world?.places || {}).find((p) => p && Math.abs(p.x - x) < 0.5 && Math.abs(p.z - z) < 0.5);
    if (place && typeof place.heading === 'number') this.heading = place.heading;
    this.object.rotation.set(0, this.heading, 0);
    this.model.rotation.set(0, 0, 0);
    this.model.position.set(0, 0, 0);
    this.model.visible = true;
    this.G.cameraRig?.snapBehind?.();
  }

  // ================================================================ vehicles
  _seatLocal(v, out) {
    const s = (v === this.vehicle && this.passenger?.pos) || v.seat || v.seatOffset || v.driverSeat;
    if (s) return out.set(s.x, s.y ?? 0.45, s.z ?? 0);
    const w = v.width || 1.9, l = v.length || 4.4;
    if (v.type === 'bike') return out.set(0, 0.75, -0.15);
    const big = v.type === 'truck' || v.type === 'van';
    return out.set(w * 0.21, big ? 0.85 : 0.42, big ? l * 0.22 : -l * 0.04);
  }
  _doorLocal(v, out) {
    this._seatLocal(v, out);
    const w = v.width || 1.9, D = v.meta?.door; // meta.door [x, y, z] (local): aircraft, whose width is the wingspan
    if (D) return out.set(D[0], D[1], D[2]);
    out.x = w / 2 + 0.5; out.y = 0;
    return out;
  }

  /**
   * Puts Telmo in a passenger seat at once (call it under a cut or a fade). Whoever drives keeps driving: an AI, an
   * aircraft.autopilot, or v.driver = 'script' + v.autopilot. All of his controls are off except the camera.
   * opts: { seat: index in meta.seats (default 0; without meta.seats: meta.pass), canLeave: false = F does nothing,
   * 'jump' = F leaves in the air (parachute missions), true = F always leaves }. Leave by script with exitVehicle().
   */
  rideAs(v, opts = {}) {
    if (!v || !this.alive || v.wrecked || v.driver === 'player' || this.G.world?.space || this.G.interiors?.busy) return false;
    if (this._enter) this._cancelEnter();
    if (this.vehicle) this.exitVehicle(true);
    const M = v.meta || {}, pos = M.seats?.[opts.seat || 0] || M.pass;
    if (!pos) return false;
    this.setAiming(false);
    this.motion = null; this.climb = null; this.swimming = false; this.onVehicle = null; this._exit = null;
    this.passenger = { v, pos, canLeave: opts.canLeave || false };
    if (v.driver == null) v.driver = 'script';
    this.vehicle = v; this.state = 'car'; this.seatW = 1; this._exitPending = 0; this._exitQueued = false;
    this.velocity.set(0, 0, 0);
    this.G.state.mode = 'car';
    this.syncToVehicle();
    this.G.events.emit('player:enteredVehicle', { v, passenger: true });
    return true;
  }

  enterVehicle(v, opts = {}) {
    if (!v || this.vehicle || this._enter || !this.alive || v.wrecked || v.driver === 'script' || this.G.interiors?.busy) return false;
    if (v.driver === 'player') return false;
    const hadDriver = v.driver === 'ai' || v.driver === 'police';
    const door = this._doorLocal(v, new THREE.Vector3());
    if (v.boat) { v.object.updateMatrixWorld(); v.object.worldToLocal(door.copy(this.position)); this.swimming = false; } // boarded from wherever he is: quay, beach or water
    // the AI brakes and waits; the driver is pulled out when Telmo opens the door
    if (hadDriver) v.stopRequested = true;
    this.setAiming(false);
    this._exitQueued = false;
    const shut = !!this.G.vehicles?.shut?.(v);
    this._enter = { shut, pick: !!opts.pick || shut && !!v.meta?.bike, v, t: 0, stage: 'walk', door, sitFrom: new THREE.Vector3(), sitT: 0, hadDriver, ejected: false };
    this.state = 'entering';
    return true;
  }

  _carjackDriver(E) {
    const v = E.v;
    if (!E.hadDriver || E.ejected) return;
    E.ejected = true;
    if (v.driver !== 'ai' && v.driver !== 'police') return;      // driver already gone
    v.object.updateMatrixWorld();
    const dw = v.object.localToWorld(_v1.copy(E.door));
    // raise the crime first so a cop pulled out of his own car gets up hostile
    this.G.events.emit('crime', { type: 'carjack', position: this.position.clone(), severity: 1, vehicle: v, police: !!v.isPolice });
    v.driver = null;
    v.stopRequested = true;
    try { this.G.npcs?.eject?.(dw.x, dw.z, v); } catch (e) { console.error('[player eject]', e); }
    this.G.hud?.notify?.(v.isPolice ? '¡Has robado un coche patrulla!' : 'Robo de vehículo', 1800);
    this.G.cameraRig?.shake?.(0.15, 0.15);
  }

  _cancelEnter() {
    const E = this._enter;
    if (!E) return; this.G.vehicles?.swingDoor?.(null, 0);
    if (E.stage === 'sit') this._attachModelToSelf();
    if (E.hadDriver && !E.ejected && E.v && (E.v.driver === 'ai' || E.v.driver === 'police')) E.v.stopRequested = false;
    this._enter = null;
    this._exitQueued = false;
    if (this.state === 'entering') this.state = this.alive ? 'foot' : 'dead';
  }

  _attachModelToSelf() {
    this.J.lKn.visible = this.J.rKn.visible = true;
    if (this.model.parent !== this.object) {
      this.model.parent?.remove(this.model);
      this.object.add(this.model);
    }
    this.model.position.set(0, 0, 0);
    this.model.rotation.set(0, 0, 0);
    this.model.scale.setScalar(1);
    for (const H of [this._lHand, this._rHand]) this._grip(H, false);
    this.model.visible = true;
  }

  _updateEnter(dt, canControl) {
    const E = this._enter, v = E.v;
    if (!v || v.wrecked || !v.object || (this.G.vehicles?.list && !this.G.vehicles.list.includes(v))) { this._cancelEnter(); return; }
    E.t += dt;
    v.object.updateMatrixWorld();
    // F pressed again while getting in: get straight back out once seated
    if (canControl && this.G.input?.action?.('enter') && E.t > 0.05) this._exitQueued = true;
    if (E.stage === 'walk') {
      const dw = v.object.localToWorld(_v1.copy(E.door));
      const dx = dw.x - this.position.x, dz = dw.z - this.position.z;
      const d = Math.hypot(dx, dz);
      // moving away from the door with the stick/keys cancels the attempt
      if (canControl && E.t > 0.12 && this.G.input?.axis) {
        const a = this.G.input.axis();
        const yaw = this.G.cameraRig?.yaw ?? this.heading;
        const mx = Math.sin(yaw) * a.y - Math.cos(yaw) * a.x, mz = Math.cos(yaw) * a.y + Math.sin(yaw) * a.x;
        if (Math.hypot(a.x, a.y) > 0.6 && d > 0.05 && (mx * dx + mz * dz) / (Math.hypot(mx, mz) * d) < -0.2) { this._cancelEnter(); return; }
      }
      if (d < 0.3 || E.t > 1.3) {
        E.stage = E.shut ? 'break' : 'open'; E.t = 0;
        if (!E.shut) this.G.audio?.play?.('door', { position: this.position });
        this._carjackDriver(E);
      } else {
        const sp = Math.min(RUN * 0.8, d / dt);
        this.velocity.x = dx / d * sp; this.velocity.z = dz / d * sp;
        this.position.x += this.velocity.x * dt; this.position.z += this.velocity.z * dt;
        this.heading = wrapAngle(dampAngle(this.heading, Math.atan2(dx, dz), 14, dt));
        this.speed = Math.min(RUN * 0.8, d / Math.max(dt, 1e-3));
      }
    }
    if (E.stage === 'break') { // F: elbow through the glass · G: down on one knee with a piece of wire, slower and silent
      const G = this.G; this.velocity.set(0, 0, 0); this.speed = 0; const s = v.object.localToWorld(_v1.copy(E.door)); this.position.x = damp(this.position.x, s.x, 12, dt); this.position.z = damp(this.position.z, s.z, 12, dt);
      const cx = v.position.x - this.position.x, cz = v.position.z - this.position.z, fw = Math.cos(v.heading || 0) * cx - Math.sin(v.heading || 0) * cz; this.heading = wrapAngle(dampAngle(this.heading, (v.heading || 0) + (fw > 0 ? Math.PI / 2 : -Math.PI / 2), 14, dt));
      if (canControl && E.t > 0.25 && G.input?.axis) { const a = G.input.axis(); if (Math.hypot(a.x, a.y) > 0.6 && E.pick) { G.hud?.help?.('', 1); this._cancelEnter(); return; } }
      if (E.pick) {
        const T = v.meta?.bike ? 1.8 : 3.4, k = clamp(E.t / T, 0, 1), n = Math.floor(k * 8); if (n !== E.n) { E.n = n; G.hud?.help?.(`Forzando la cerradura {${'●'.repeat(n)}${'○'.repeat(8 - n)}}`, 900); G.audio?.play?.('ui', { pitch: 0.5 + Math.random() * 0.4, volume: 0.35 }); }
        if (k >= 1) { G.audio?.play?.('door', { position: this.position }); G.hud?.help?.('', 1); v.hot = G.vehicles.t + 150; G.events.emit('crime', { type: 'carTheft', position: this.position.clone(), severity: 0.5, vehicle: v, quiet: true }); E.stage = 'open'; E.t = 0; }
      } else {
        if (E.t > 0.12 && !E.swing) { E.swing = 1; this.playAnim('punch'); } if (E.t > 0.36 && !E.hit) { E.hit = 1; const h = this.heading; G.vehicles.smashWindow(v, this.position.x + Math.sin(h) * 0.55, this.position.z + Math.cos(h) * 0.55); }
        if (E.t > 0.95) { G.audio?.play?.('door', { position: this.position }); E.stage = 'open'; E.t = 0; }
      }
    }
    if (E.stage === 'open') {
      this.G.vehicles?.swingDoor?.(v, easeInOut(clamp(E.t / 0.22, 0, 1)), E.side ?? (E.side = E.door.x >= 0 ? 1 : -1));
      this.velocity.set(0, 0, 0); this.speed = 0;
      const dw = v.object.localToWorld(_v1.copy(E.door));
      this.position.x = damp(this.position.x, dw.x, 12, dt);
      this.position.z = damp(this.position.z, dw.z, 12, dt);
      // face the car's rear-left (turning to slide in)
      this.heading = wrapAngle(dampAngle(this.heading, (v.heading || 0) + Math.PI, 12, dt));
      if (!E.ejected) this._carjackDriver(E);
      if (E.t > 0.22) {
        // re-parent the model into the car, starting from where it stands
        E.stage = 'sit'; E.t = 0;
        this.object.updateMatrixWorld();
        this.model.updateMatrixWorld();
        const local = v.object.worldToLocal(this.model.getWorldPosition(_v1));
        this.object.remove(this.model);
        v.object.add(this.model);
        this.model.position.copy(local);
        E.sitFrom.copy(local);
        E.sitYaw = wrapAngle(this.heading - (v.heading || 0));
        this.model.rotation.set(0, E.sitYaw, 0);
      }
    }
    if (E.stage === 'sit') {
      const k = easeInOut(clamp(E.t / 0.38, 0, 1)); this.G.vehicles?.swingDoor?.(v, 1 - easeInOut(clamp((E.t - 0.16) / 0.2, 0, 1)), E.side ?? 1);
      const seat = _v2; let sc = 1;
      if (v.meta?.eye) sc = this._carSeat(v, seat); else { this._seatLocal(v, seat); seat.y -= SEAT_BUTT; }
      this.model.scale.setScalar(lerp(1, sc, k));
      this.model.position.set(
        lerp(E.sitFrom.x, seat.x, k),
        lerp(E.sitFrom.y, seat.y, k) + Math.sin(k * Math.PI) * 0.1,
        lerp(E.sitFrom.z, seat.z, k));
      this.model.rotation.set(0, lerp(E.sitYaw, 0, k), 0);
      this.seatW = Math.max(this.seatW, k);
      this.position.copy(v.position);
      if (E.t >= 0.38) this._finishEnter(v);
    }
  }

  _finishEnter(v) {
    this._enter = null; this.G.vehicles?.swingDoor?.(null, 0);
    this.vehicle = v;
    this.state = 'car';
    v.driver = 'player';
    v.stopRequested = false;
    this._exitPending = 0;
    this.G.state.mode = 'car';
    this.velocity.set(0, 0, 0);
    this.seatW = 1;
    this.G.events.emit('player:enteredVehicle', { v });
  }

  // Exits land on whatever supports the exit point (street, roof, helipad). In the air (more than 3 m above the support)
  // Telmo leaves with the vehicle's velocity and 'player:bailed' {v, height} is emitted (aircraft.js: parachute), except
  // when force is set (death, loading, mission reset).
  exitVehicle(force = false, bail = false) {
    const v = this.vehicle;
    if (!v) return false;
    const W = this.G.world, vy = v.position?.y || 0;
    this._exitPending = 0; this._exitQueued = false;
    if (v.stopRequested && v.driver === 'player') v.stopRequested = false;
    const spd = Math.abs(v.speed || 0);
    v.object?.updateMatrixWorld?.();
    // seat world position (for the slide-out transition)
    const seatW = v.object ? v.object.localToWorld(this._seatLocal(v, new THREE.Vector3())) : v.position.clone();
    // candidate exit points: left door, right door, behind, front, roof-level fallback
    const w = v.width || 1.9, l = v.length || 4.4;
    const D = v.meta?.door;
    const cands = [...(D ? [[D[0], D[2]], [-D[0], D[2]]] : []), [w / 2 + 0.75, 0], [-(w / 2 + 0.75), 0], [0, -(l / 2 + 0.9)], [0, l / 2 + 0.9], [w / 2 + 1.6, 0], [-(w / 2 + 1.6), 0]];
    let best = null;
    const h = v.heading || 0, ch = Math.cos(h), sh = Math.sin(h);
    for (const [lx, lz] of cands) {
      const x = v.position.x + lx * ch + lz * sh;
      const z = v.position.z - lx * sh + lz * ch;
      const c = W?.collideAt?.(x, z, this.radius, vy, !!v.air);
      const moved = c ? Math.hypot(c.x - x, c.z - z) : 0;
      const water = W?.supportAt?.(x, z, vy + 0.5).water;
      if (moved < 0.05 && !water && !this._insideOtherVehicle(x, z, v)) { best = { x, z }; break; }
      if (!best && c) best = { x: c.x, z: c.z, bad: true };
    }
    if (!best || best.bad) {
      const x = v.position.x + (w / 2 + 0.75) * ch, z = v.position.z - (w / 2 + 0.75) * sh;
      const c = W?.collideAt?.(x, z, this.radius, vy, !!v.air);
      best = c ? { x: c.x, z: c.z } : { x, z };
    }
    if (v.boat) { // ashore if there is anything to step on nearby, else into the water beside it
      let dry = null;
      for (let r = w / 2 + 0.8; r < w / 2 + 3.4 && !dry; r += 0.8) for (let k = 0; k < 12 && !dry; k++) {
        const a = h + Math.PI / 2 + k * Math.PI / 6, x = v.position.x + Math.sin(a) * r, z = v.position.z + Math.cos(a) * r;
        if (!W.supportAt(x, z, 0.6, 0.2).water && !W.collideAt(x, z, this.radius, 0).hit) dry = { x, z };
      }
      if (dry) best = dry;
    }
    if (v.driver === 'player') v.driver = null;
    this.G.input?.consume?.('enter');          // the press that takes him out must not put him back in
    this.vehicle = null; this.passenger = null;
    this.G.state.mode = 'foot';
    this._attachModelToSelf();
    const supY = Math.max(0, W?.supportAt?.(best.x, best.z, vy + 0.5).y ?? 0), drop = vy - supY, inAir = drop > 3;
    const py = inAir ? vy : supY;
    this.position.set(best.x, py, best.z);
    this.heading = h;
    this.object.rotation.set(0, h, 0);
    this.velocity.set(0, 0, 0);
    // slide-out offset (world delta from the standing spot to the seat)
    this._exit = { t: 0, from: new THREE.Vector3(seatW.x - best.x, (seatW.y - SEAT_BUTT) - py, seatW.z - best.z) };
    this.seatW = 1;
    this.state = this.alive ? 'exiting' : 'dead';
    this.G.audio?.play?.('door', { position: this.position });
    if (inAir) {
      this._exit = null; this.seatW = 0; this.grounded = false; this.airT = 0;
      if (this.alive) this.state = 'foot';
      if (v.velocity) this.velocity.copy(v.velocity);
      this.velocity.y = v.vy || 0;
      this.onVehicle = null;
      this._bailV = v; this._bailT = 1;       // no collision with the aircraft just left
      if (!force) this.G.events.emit('player:bailed', { v, height: drop });
    } else if (!force && (spd > 9 || (bail && spd > 3)) && this.alive) {
      // bail out of a moving car
      const fx = Math.sin(h), fz = Math.cos(h);
      this.velocity.set(fx * spd * 0.45 + ch * 3, 2.5, fz * spd * 0.45 - sh * 3);
      this._exit = null; this.seatW = 0; this.state = 'foot';
      this.grounded = false;
      this.hitT = 0;
      if (!v.boat) this.damage(Math.min(30, Math.max(0, spd - 3) * 0.9), { type: 'fall' });
      this.G.cameraRig?.shake?.(0.6, 0.4);
    }
    this.G.events.emit('player:exitedVehicle', { v });
    return true;
  }

  _insideOtherVehicle(x, z, except) {
    const list = this.G.vehicles?.list;
    if (!list) return false;
    for (const o of list) {
      if (!o || o === except || !o.position) continue;
      if (Math.hypot(o.position.x - x, o.position.z - z) < (o.radius || 2.2) * 0.8) return true;
    }
    return false;
  }

  // ================================================================ update
  update(dt) {
    const G = this.G;
    const phase = G.state.phase;
    const uiOpen = !!(G.state.uiOpen || G.hud?.shopOpen);
    const canControl = phase === 'playing' && this.alive && !uiOpen && !G.interiors?.busy;
    if (uiOpen && this.state === 'foot') { this.velocity.x = 0; this.velocity.z = 0; }
    this.invuln = Math.max(0, this.invuln - dt);
    if (!this._aimCtl && canControl) this.isAiming = !!G.input?.held?.('aim') && !this.vehicle && this.state === 'foot';
    if (!this.alive || this.vehicle || this.state !== 'foot') { if (this.isAiming && !this.alive) this.isAiming = false; }

    if (this.state === 'car' && this.vehicle) {
      this._updateInCar(dt, canControl);
    } else if (this.state === 'entering' && this._enter) {
      this._updateEnter(dt, canControl);
    } else {
      this._updateOnFoot(dt, canControl);
    }

    if (this.state !== 'car' && !(this._enter && this._enter.stage === 'sit')) {
      this.object.rotation.y = this.heading;
    }
    this._animate(dt);
    if (this._enter?.stage === 'break' && this._enter.pick && this.model.parent === this.object) { // on one knee at the lock
      const J = this.J, k = clamp(this._enter.t * 4, 0, 1), w = Math.sin(this._enter.t * 9) * 0.03; this.model.position.y -= 0.46 * k; J.lTh.rotation.x = -1.55 * k; J.lKn.rotation.x = 1.6 * k; J.rTh.rotation.x = 0.12 * k; J.rKn.rotation.x = 1.75 * k; J.rAn.rotation.x = 0.7 * k; this.object.updateMatrixWorld(true);
      for (const q of [1, -1]) { _v1.set(q * 0.07 + w * q, 0.86 + w, 0.44); this.object.localToWorld(_v1); this._solveArm(q > 0 ? J.lSh : J.rSh, q > 0 ? J.lEl : J.rEl, 0.29, 0.265, _v1, q * 0.4, k, q > 0 ? 'l' : 'r'); }
    }
    if (this.holding && this.model.parent === this.object) { // both hands under what he carries
      const h = G.physics?.held, J = this.J, w = h ? Math.min(0.26, h.h[0] + 0.02) : 0.2; this.object.updateMatrixWorld(true);
      for (const q of [1, -1]) { _v1.set(q * w, 1.02, 0.34); this.object.localToWorld(_v1); this._solveArm(q > 0 ? J.lSh : J.rSh, q > 0 ? J.lEl : J.rEl, 0.29, 0.265, _v1, q * 0.35, 1, q > 0 ? 'l' : 'r'); }
    }
    // pavements are drawn 15 cm above the physics floor: the figure goes up with them, not the body
    if (this.model.parent === this.object) {
      const W = G.world, r = !W?.space && !this.swimming && this.position.y < 0.1 && W?._rast ? W._rast(this.position.x, this.position.z) : 0, up = this.grounded && (r === 2 || r === 7 && this.position.x < 402) ? 0.15 : 0;
      this._kerb = damp(this._kerb || 0, up, 14, dt); this.model.position.y += this._kerb;
    }
    this.puffs.update(dt);
    this._updateShading();
  }

  _updateShading() {
    const U = this._shU;
    if (!U) return;
    const nf = clamp(this.G.world?.nightFactor ?? (this.G.world?.isNight?.() ? 1 : 0), 0, 1);
    U.uNightLift.value = 0.1 * nf;
    // cool moonlight rim, warmer toward dusk so the silhouette pops against dark streets
    const dusk = nf * (1 - nf) * 4;
    U.uRim.value.setRGB(0.32 + 0.25 * dusk, 0.42, 0.78 - 0.2 * dusk).multiplyScalar((0.075 * nf + 0.022) * (this._fpOff ? 0.25 : 1)); // from the driver's seat the rim light would glare
  }

  // Keeps the root following the car; called again by the camera after vehicles moved.
  syncToVehicle() {
    const v = this.vehicle;
    if (!v || !v.position) return;
    this.position.set(v.position.x, v.position.y || 0, v.position.z);
    this.heading = wrapAngle(v.heading || 0);
    this.object.rotation.y = this.heading;
  }

  // ================================================================ behind the wheel
  // Telmo in a car seat, in the space of the sprung body. Seen from outside he sinks into the cushion like the other drivers;
  // from the driver's seat his head joint goes to the eye, so his arms start where they should.
  _carSeat(v, out) {
    const M = v.meta, pas = this.passenger?.pos, bike = v.type === 'bike', fp = !!this._fpOff;
    const e = pas ? _v3.set(pas.x, pas.y + (pas === M.pass ? 0.68 : 0.74), pas.z + (pas === M.pass ? 0.06 : -0.13)) : _v3.set(M.eye[0], M.eye[1], M.eye[2]);
    const sc = bike ? 0.98 : fp ? 0.97 : M.H < 1.3 ? 0.88 : 0.93;
    // height of the eyes over the soles in the seated pose is about 1.70 (upright) to 1.68 (leaning back)
    const y = fp ? e.y - 1.7 * sc : Math.max(e.y + 0.035 - 1.69 * sc, (pas?.y ?? v.seat.y) - 0.9 * sc - 0.06), z = fp ? e.z + 0.05 : bike ? v.seat.z : e.z + 0.05;
    out.set(e.x, y, z); return sc;
  }
  _sitCar(v) {
    // closed cars, seen from outside: his shins would hang through the floor pan, and nobody can see them behind the doors
    this.J.lKn.visible = this.J.rKn.visible = v.type === 'bike' || !!v.air || !!this._fpOff;
    const m = this.model, B = v.bodyMatrix; m.scale.setScalar(this._carSeat(v, _v4));
    if (B && v.object) { // sprung body relative to the vehicle group the model hangs from
      _m1.copy(v.object.matrixWorld).invert().multiply(B); m.position.copy(_v4).applyMatrix4(_m1); m.quaternion.setFromRotationMatrix(_m1);
    } else { m.position.copy(_v4); m.rotation.set(0, 0, 0); }
  }
  _grip(H, on) { if (H.on === on) return; H.on = on; H.g.visible = on; H.rest.visible = !on; if (!on) { H.ang = null; H.mode = ''; } }

  // Called by vehicles.js after the car has moved and v.bodyMatrix is new. Hands on the wheel: each one holds its spot on the rim
  // while it turns, lets go when the arm would cross and takes a new grip further round, one hand at a time. The right hand also
  // works the gear lever of manual cars, the radio and the horn, and holds the gun out when he shoots.
  poseInVehicle(v, dt) {
    if (v !== this.vehicle || this.model.parent !== v.object || !v.meta?.eye) return;
    this._sitCar(v);
    const L = this._lHand, R = this._rHand, driving = !this.passenger && this.alive && this.model.visible, wp = v.meta.wheelPos;
    if (!driving || !wp || !v.bodyMatrix) { this._grip(L, false); this._grip(R, false); return; }
    const bike = v.type === 'bike', A = v.wheelA || 0, G = this.G;
    // --- what the right hand is busy with
    const D = this._drv || (this._drv = { v: null, shifts: 0, lever: 0, radio: 0, station: null, horn: 0, gun: 0 });
    if (D.v !== v) { D.v = v; D.shifts = v.shifts || 0; D.lever = D.radio = D.horn = D.gun = 0; D.station = G.audio?.stationName; L.ang = R.ang = null; }
    const lever = v.meta.lever || null;
    if ((v.shifts || 0) !== D.shifts) { D.shifts = v.shifts || 0; if (lever && !lever[3] && Math.abs(A) < 0.9 && D.lever <= 0) D.lever = 0.62; }
    if (lever && (v.gear === -1) !== D.rev) { D.rev = v.gear === -1; D.lever = 0.62; }
    const st = G.audio?.stationName; if (st !== D.station) { D.station = st; D.radio = bike ? 0 : 0.75; }
    D.lever -= dt; D.radio -= dt; D.horn = v.hornOn && !bike ? 0.16 : D.horn - dt; D.gun = this.shootT < 1 ? 0.55 : D.gun - dt;
    // --- frames of the body and of the wheel (wheel: +x his left, +y up, +z away)
    _mB.copy(v.bodyMatrix);
    _mW.makeTranslation(wp.x, wp.y, wp.z);
    if (bike) _mW.multiply(_m1.makeRotationX(1.226)).multiply(_m1.makeRotationZ(-A)).multiply(_m1.makeRotationX(-1.226)); else _mW.multiply(_m1.makeRotationX(wp.tilt));
    for (const H of [L, R]) {
      const s = H.side; let task = '';
      if (!bike && s < 0 && Math.abs(A) < 1.3) task = D.gun > 0 ? 'gun' : D.horn > 0 ? 'horn' : D.radio > 0 && v.meta.radioPos ? 'radio' : D.lever > 0 && lever ? 'lever' : '';
      if (bike && s < 0 && D.gun > 0) task = 'gun';
      // target of the hand in body space: _v1 position, _q1 orientation of the grip frame
      if (task === 'gun') {
        const cam = G.camera; cam.getWorldDirection(_v2); _q2.setFromRotationMatrix(_mB).invert(); _v2.applyQuaternion(_q2);
        if (!this._fpOff) _v2.y = clamp(_v2.y, -0.4, 0.4);
        const f = Math.atan2(_v2.x, _v2.z); _v1.set(v.meta.eye[0], v.meta.eye[1], v.meta.eye[2]).addScaledVector(_v2, 0.5); _v1.x -= Math.cos(f) * 0.13; _v1.z += Math.sin(f) * 0.13; _v1.y -= 0.075;
        _e1.set(-Math.asin(clamp(_v2.y, -1, 1)), f, 0, 'YXZ'); _q1.setFromEuler(_e1); // bar upright, fingers forwards
      } else if (task === 'horn') { _v1.set(0.02, 0.035, -0.075); _q1.setFromEuler(_e1.set(0.35, 0, 0.9)); _v1.applyMatrix4(_mW); _q2.setFromRotationMatrix(_mW); _q1.premultiply(_q2); }
      else if (task === 'radio') { const p = v.meta.radioPos; _v1.set(p.x + 0.055, p.y - 0.012, p.z - 0.05); _q1.setFromEuler(_e1.set(0.5, 0.35, 1.15)); }
      else if (task === 'lever') { const k = Math.sin(clamp(1 - D.lever / 0.62, 0, 1) * Math.PI); _v1.set(lever[0], lever[1] + 0.012, lever[2] + 0.035 * k * (v.gear % 2 ? 1 : -1)); _q1.setFromEuler(_e1.set(0.25, 0.25, 1.35)); }
      else if (bike) {
        _v1.set(s * (wp.r - 0.05), 0, 0).applyMatrix4(_mW);
        // bar runs sideways: thumb inwards, palm behind it
        _m1.set(0, -s, 0, 0, s * 0.35, 0, 0.94, 0, -s * 0.94, 0, 0.35, 0, 0, 0, 0, 1); _q1.setFromRotationMatrix(_m1); _q2.setFromRotationMatrix(_mW); _q1.premultiply(_q2);
      } else {
        // angle on the rim, 0 = his left, growing upwards; a hand keeps `ang` (angle on the wheel) while it holds
        const home = 0.28, lo = -0.85, hi = 1.2, sp = (a) => (s > 0 ? a : Math.PI - a); // same numbers for both hands, mirrored
        const rot = -A, own = (H.ang ?? home) + s * rot, other = s > 0 ? R : L; let a = own;
        if (H.ang === null) { H.ang = home - s * rot; a = home; }
        else if (H.t >= 1 && other.t >= 1) {
          const cross = own > hi || own < lo, idle = Math.abs(own - home) > 0.12 && Math.abs(A) < 0.12 && (H.idle = (H.idle || 0) + dt) > 0.35;
          if (cross || idle) { const to = idle && !cross ? home : own > hi ? lo + 0.35 : hi - 0.35; H.ang = to - s * rot; a = to; this._regrip(H, 0.2); H.idle = 0; }
        }
        if (Math.abs(A) >= 0.12) H.idle = 0;
        a = (H.ang + s * rot);
        if (a > hi + 0.12 || a < lo - 0.12) { a = clamp(a, lo - 0.12, hi + 0.12); H.ang = a - s * rot; } // the rim slides through his fingers
        a = sp(a);
        _v1.set(Math.cos(a) * wp.r, Math.sin(a) * wp.r, 0).applyMatrix4(_mW);
        _q1.setFromAxisAngle(_v2.set(0, 0, 1), s > 0 ? a : a - Math.PI); _q2.setFromRotationMatrix(_mW); _q1.premultiply(_q2);
      }
      if (H.mode !== task) { if (H.on) this._regrip(H, task === 'horn' ? 0.09 : 0.17); H.mode = task; }
      // blend from the last place, lifting the hand off a little on the way
      if (H.t < 1 && H.on) {
        H.t = Math.min(1, H.t + dt / H.dur); const k = easeInOut(H.t);
        _v2.copy(_v1); _v1.lerpVectors(H.p0, _v2, k); const d = H.p0.distanceTo(_v2), up = Math.sin(k * Math.PI) * Math.min(0.055, d * 0.4); _v1.z -= up; _v1.y += up * 0.3;
        _q1.slerp(_q2.copy(H.q0), 1 - k);
      } else H.t = 1;
      H.pos.copy(_v1); H.q.copy(_q1); this._grip(H, true); if (H.mode === '' && task) H.mode = task;
    }
    // --- arms: the wrists go where the grips need them
    this.model.updateWorldMatrix(true, true);
    _mI.copy(this.model.matrixWorld).invert();
    for (const H of [L, R]) {
      _m1.compose(H.pos, H.q, _v2.set(1, 1, 1)).premultiply(_mB);          // grip frame in the world
      const w = _v1.set(GRIP_WRIST[0] * H.side, GRIP_WRIST[1], GRIP_WRIST[2]).applyMatrix4(_m1), k = H.side > 0 ? 'l' : 'r';
      this._solveArm(this.J[k + 'Sh'], this.J[k + 'El'], 0.29, 0.265, w, H.side * (bike ? 0.55 : 0.34), 1, k);
      // out of reach (wide wheels, long levers): bring the grip back to where the wrist got to
      this.J[k + 'Sh'].updateWorldMatrix(true, true); _v2.setFromMatrixPosition(this.J[k + 'Wr'].matrixWorld).sub(w);
      if (_v2.lengthSq() < 0.09) { _m1.elements[12] += _v2.x; _m1.elements[13] += _v2.y; _m1.elements[14] += _v2.z; }
      H.gap = _v2.length(); H.g.matrix.multiplyMatrices(_mI, _m1); H.g.matrixWorldNeedsUpdate = true;
    }
    // the gun in his hand, drawn only while he fires from the seat
    if (R.mode === 'gun') { this.J.rWr.updateWorldMatrix(true, false); this.G.camera.getWorldDirection(_v2); this._orientWeaponHand(_v2, 1); } else if (D.gunOn) this.weaponHand.quaternion.copy(this._whRest);
    D.gunOn = R.mode === 'gun';
  }
  _regrip(H, dur) { H.p0.copy(H.pos); H.q0.copy(H.q); H.t = 0; H.dur = dur; }

  _updateInCar(dt, canControl) {
    const v = this.vehicle;
    if (!v || !v.object || v.wrecked && v.exploded) { this.exitVehicle(true); return; }
    this.syncToVehicle();
    this.speed = Math.abs(v.speed || 0);
    this.velocity.copy(v.velocity || _v1.set(0, 0, 0));
    this.seatW = 1;
    if (this.model.parent !== v.object) { v.object.add(this.model); }
    if (v.meta?.eye) this._sitCar(v);
    else { const seat = this._seatLocal(v, _v2); this.model.position.set(seat.x, seat.y - SEAT_BUTT, seat.z); this.model.rotation.set(0, 0, 0); this.model.scale.setScalar(1); }
    const input = this.G.input;
    if (this.passenger) {
      const L = this.passenger.canLeave;
      if (L && canControl && input?.action?.('enter')) {
        const high = v.position.y - (this.G.world?.supportAt?.(v.position.x, v.position.z, v.position.y).y ?? 0) > 6;
        if (L === true || high) this.exitVehicle(false, true);
      }
      return;
    }
    if (this._exitQueued) { this._exitQueued = false; if (canControl) { this.exitVehicle(); return; } }
    const spd = Math.abs(v.speed || 0);
    if (canControl && input?.action?.('enter')) {
      if (this._exitPending > 0) { this.exitVehicle(false, true); return; }      // second tap: jump out
      if (v.air) { this.exitVehicle(false, true); return; }                     // aircraft: step out / jump
      if (spd < 0.6 || spd > 9) { this.exitVehicle(); return; }                 // stopped, or bail at speed
      this._exitPending = 3;                                                     // brake to a stop first
      v.stopRequested = true;
      this.G.hud?.help?.('Frenando para bajar… (pulsa F otra vez para saltar)', 1600);
    }
    if (this._exitPending > 0) {
      this._exitPending -= dt;
      if (canControl && input?.action?.('accelerate')) { this._exitPending = 0; v.stopRequested = false; return; }
      // brake the car ourselves too (works whether or not the vehicle module honours stopRequested)
      const k = Math.exp(-3.2 * dt);
      if (v.velocity) { v.velocity.x *= k; v.velocity.z *= k; }
      if (Number.isFinite(v.speed)) v.speed *= k;
      if (spd < 0.6 || this._exitPending <= 0) this.exitVehicle();
    }
  }

  _updateOnFoot(dt, canControl) {
    const G = this.G, input = G.input, world = G.world;
    const alive = this.alive;
    // ---------- exit transition
    if (this._exit) {
      this._exit.t += dt;
      const k = clamp(this._exit.t / 0.32, 0, 1);
      this.seatW = 1 - easeInOut(k);
      if (k >= 1) { this._exit = null; if (this.state === 'exiting') this.state = alive ? 'foot' : 'dead'; }
    } else if (this.state === 'exiting') this.state = alive ? 'foot' : 'dead';

    // ---------- desired velocity
    let ax = 0, ay = 0;
    if (canControl && this.state === 'foot') { const a = input.axis(); ax = a.x; ay = a.y; }
    const mag = Math.min(1, Math.hypot(ax, ay));
    const yaw = G.cameraRig?.yaw ?? this.heading;
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    const rx = -Math.cos(yaw), rz = Math.sin(yaw);
    let mx = fx * ay + rx * ax, mz = fz * ay + rz * ax;
    const ml = Math.hypot(mx, mz);
    if (ml > 1e-4) { mx /= ml; mz /= ml; }

    if (canControl && (input.pressed?.('CapsLock') || input.pressed?.('AltLeft'))) this.walkMode = !this.walkMode;
    const sprintHeld = canControl && !this.tired && !this.holding && input.held?.('sprint');
    let maxSpeed = RUN;
    if (this.walkMode || (mag > 0 && mag < 0.45)) maxSpeed = WALK;
    if (sprintHeld && !this.isAiming) maxSpeed = SPRINT;
    if (this.isAiming) maxSpeed = sprintHeld ? AIM_RUN + 1 : AIM_RUN;
    if (this.punch.t < 1) maxSpeed = Math.min(maxSpeed, 1.2);
    if (this.throwT < 1) maxSpeed = Math.min(maxSpeed, AIM_RUN);
    if (this.climb) maxSpeed = 0;
    if (this.swimming) maxSpeed = sprintHeld ? SWIM * 1.5 : SWIM;
    if (!alive || this.state !== 'foot' || this.reloadT < 1 && this.isAiming) maxSpeed = this.reloadT < 1 ? Math.min(maxSpeed, AIM_RUN) : 0;
    if (!alive) maxSpeed = 0;
    this.isSprinting = maxSpeed === SPRINT && mag > 0.5;

    const tvx = mx * maxSpeed * (mag > 0 ? Math.max(mag, maxSpeed === WALK ? 1 : 0) : 0);
    const tvz = mz * maxSpeed * (mag > 0 ? Math.max(mag, maxSpeed === WALK ? 1 : 0) : 0);
    // 180° plant / skid turn when reversing direction at run speed
    this.skidT = Math.max(0, this.skidT - dt);
    const curSp = Math.hypot(this.velocity.x, this.velocity.z);
    if (alive && this.state === 'foot' && this.grounded && !this.swimming && !this.isAiming && this.skidT <= 0 && curSp > 4.6 && mag > 0.5) {
      const dot = (this.velocity.x * mx + this.velocity.z * mz) / curSp;
      if (dot < -0.7) {
        this.skidT = 0.34;
        this.skidDir = Math.atan2(mx, mz);
        this.puffs.emit(this.position.x, this.position.y + 0.05, this.position.z, 6, 1.4, 0.35, 0.78, 0.72, 0.64, 0.38, 0.6);
        this.G.audio?.play?.('step', { position: this.position, volume: 0.5, pitch: 0.7 });
      }
    }
    let accel = this.grounded || this.swimming ? (mag > 0 ? 11 : 13) : 1.8;
    if (this.skidT > 0.12) accel = 16;
    // jumped out of an aircraft: he keeps its speed, the air brakes him slowly and he can steer a little
    const sky = this.airPose === 'fall' && !this.grounded && !this.swimming && !this.motion;
    if (sky) { accel = 0.2; this.velocity.x += mx * mag * 7 * dt; this.velocity.z += mz * mag * 7 * dt; }
    const skidHold = this.skidT > 0.16 ? 0.15 : 1;          // plant first, then push off
    this.velocity.x = damp(this.velocity.x, tvx * skidHold, accel, dt);
    this.velocity.z = damp(this.velocity.z, tvz * skidHold, accel, dt);

    // punch lunge
    if (this.punch.t < 0.5 && alive) {
      const k = Math.sin(this.punch.t / 0.5 * Math.PI) * 1.6;
      this.velocity.x += Math.sin(this.heading) * k * dt * 10;
      this.velocity.z += Math.cos(this.heading) * k * dt * 10;
    }

    // ---------- facing
    const prevHeading = this.heading;
    if (alive && this.state === 'foot') {
      if (this.climb) { /* scripted */ }
      else if (this.isAiming) this.heading = dampAngle(this.heading, yaw, 18, dt);
      else if (this.skidT > 0) this.heading = dampAngle(this.heading, this.skidDir, this.skidT > 0.16 ? 4 : 16, dt);
      else if (ml > 1e-4 && mag > 0.05) {
        const sp = Math.hypot(this.velocity.x, this.velocity.z);
        const target = Math.atan2(mx, mz);
        this.heading = dampAngle(this.heading, target, sp > 6.5 ? 7 : 11, dt);
      }
      this.heading = wrapAngle(this.heading);
    }
    this.turnRate = damp(this.turnRate, wrapAngle(this.heading - prevHeading) / Math.max(dt, 1e-4), 8, dt);

    // ---------- jump / gravity
    if (this.climb) this._updateClimb(dt);
    else if (canControl && this.state === 'foot' && this.grounded && !this.swimming && input.action('jump') && this.punch.t >= 1 && !this._tryClimb(mag)) {
      this.velocity.y = JUMP_V;
      this.grounded = false;
      this.airT = 0;
      this._jumped = true;
      this.puffs.emit(this.position.x, this.position.y + 0.05, this.position.z, 5, 1.2, 0.4, 0.78, 0.72, 0.62, 0.35, 0.6);
    }
    // ---------- punch input fallback (when the combat module doesn't drive melee)
    if (canControl && this.state === 'foot' && !this.swimming && (!G.combat?.current || G.combat.current === 'fist') && !this._combatOwnsMelee()) {
      if (input.action('fire')) this._startPunch();
    }
    if (this.punch.queued && this.punch.t >= 0.55) this._startPunch();

    // ---------- external motion (parachute, ladders...): this.motion = { update(dt, player, canControl), onLand?(impact) }.
    // update() sets velocity (y included) and heading; return false to end it. Collisions and landing stay here.
    let ext = false;
    if (this.motion) {
      try { ext = this.motion.update(dt, this, canControl) !== false; } catch (e) { console.error('[player motion]', e); }
      if (!ext) this.motion = null;
    }
    if (this._bailT > 0) this._bailT -= dt; else this._bailV = null;

    // ---------- integrate
    if (this.climb) { this.speed = 0; this._finishOnFoot(dt, canControl); return; }
    // standing on a (moving) car roof: ride along
    const ride = this.onVehicle;
    if (ride && ride.velocity && this.grounded) { this.position.x += ride.velocity.x * dt; this.position.z += ride.velocity.z * dt; }
    const nx = this.position.x + this.velocity.x * dt;
    const nz = this.position.z + this.velocity.z * dt;
    let px = nx, pz = nz;
    // world colliders (low ones can be stepped/jumped over)
    const feet = this.position.y;
    // in the air (parachute, bail-out): the invisible map limits do not apply; landing outside is handled below
    const aloft = !this.grounded && !this.swimming && !world?.space && (!!this.motion || feet - (this.supportY || 0) > 3);
    const c = world?.collideCircle?.(px, pz, this.radius, feet + 0.45, feet + 1.8, aloft || !!world?.inBounds && !world.inBounds(this.position.x, this.position.z, 2));
    if (c) {
      if (c.hit) {
        // remove velocity into the wall
        const vn = this.velocity.x * c.nx + this.velocity.z * c.nz;
        if (vn < 0) { this.velocity.x -= c.nx * vn; this.velocity.z -= c.nz * vn; }
      }
      px = c.x; pz = c.z;
    }
    // vehicles
    const vp = this._collideVehicles(px, pz, dt);
    px = vp.x; pz = vp.z;
    // pedestrians (soft)
    const peds = G.npcs?.list;
    if (peds && peds.length) {
      for (let i = 0; i < peds.length; i++) {
        const n = peds[i];
        if (!n || !n.alive || !n.position || Math.abs(n.position.y - feet) > 1.8) continue;
        const dx = px - n.position.x, dz = pz - n.position.z;
        const rr = this.radius + (n.radius || 0.35);
        const d2 = dx * dx + dz * dz;
        if (d2 < rr * rr && d2 > 1e-6) { const d = Math.sqrt(d2), push = (rr - d) * 0.5; px += dx / d * push; pz += dz / d * push; }
      }
    }
    const outside = !!world?.inBounds && !world.inBounds(px, pz, 2);
    if (outside && !aloft && !this._stray && !this.swimming && !world.supportAt(px, pz, feet).water) {   // (at sea the current takes care of him, below)
      // a step over the edge is just clamped; far outside (landed on the hills) he is brought back
      const qx = world.clampX(px), qz = world.clampZ(pz);
      // (next to the aircraft that brought him he may stretch his legs)
      const near = G.aircraft?.list?.some?.((v) => !v.exploded && !v.sinking && Math.hypot(v.position.x - px, v.position.z - pz) < 26);
      if (near) { if (this._outV !== 1) { this._outV = 1; G.hud?.help?.('Fuera de la ciudad: no te alejes de tu aparato', 4200); } }
      else if (Math.hypot(qx - px, qz - pz) < 3) { px = qx; pz = qz; } else this._stray = 1e-3;
    }
    if (!outside) this._outV = 0;
    if (this._stray && this._strayStep(dt)) return;
    this.position.x = px; this.position.z = pz;

    // ---------- ground / water
    // support is searched from the previous feet height, so a fast fall cannot tunnel through a thin floor
    const sup = world?.supportAt?.(px, pz, feet, this.radius * 0.7);
    const water = !!sup?.water;
    let groundY = sup ? sup.y : 0;
    const roof = this._vehicleTop(px, pz, feet);
    this.onVehicle = roof.v && roof.y >= groundY - 0.01 ? roof.v : null;
    if (roof.v) groundY = Math.max(groundY, roof.y);
    const swimY = WATER_Y - 1.32;
    if (water) {
      if (!this.swimming && this.position.y <= 0.3) {
        this.swimming = true; this.grounded = false;
        this.G.audio?.play?.('splash', { position: this.position, volume: 0.8 });
        this.puffs.emit(px, WATER_Y + 0.05, pz, 12, 2.2, 2.6, 0.9, 0.97, 1.0, 0.28, 0.8);
      }
    }
    if (this.swimming) {
      if (!water) {
        // climb out
        this.swimming = false; this._adrift = 0;
        this.position.y = Math.max(this.position.y, groundY - 0.4);
        this.velocity.y = 3.5;
        this.grounded = false;
      } else {
        this.velocity.y = 0;
        this.position.y = damp(this.position.y, swimY + Math.sin(G.time.t * 2.2) * 0.04 + this.swimMoveW * 0.32, 4, dt);
        this.grounded = false;
        // ripples
        if (this.speed > 0.6 && Math.random() < dt * 6) this.puffs.emit(px - Math.sin(this.heading) * 0.5, WATER_Y + 0.03, pz - Math.cos(this.heading) * 0.5, 1, 0.5, 0.25, 0.9, 0.97, 1, 0.22, 0.6);
        // too far out: the current returns you to the beach
        if (world && (px > world.bounds.x1 - 15 || !world.inBounds(px, pz, 10))) this._adrift = Math.max(this._adrift || 0, 1e-3);
        // first the splash and a few strokes, then a fade to the nearest shore
        if (this._adrift) {
          const t0 = this._adrift; this._adrift += dt;
          if (t0 < 2 && this._adrift >= 2 && alive) { this.G.hud?.notify?.('La corriente te arrastra de vuelta a la orilla', 2800); }
          if (t0 < 2.6 && this._adrift >= 2.6 && alive) this.G.fade?.(1, 0.6);
          if (this._adrift >= 3.3) { this._adrift = 0; if (alive) { const b = this._shoreAt(pz); this.respawnKeep(b.x, b.z); this.G.fade?.(0, 0.8); return; } }
        }
      }
    }
    if (!this.swimming) {
      if (!ext) this.velocity.y = Math.max(-55, this.velocity.y - GRAVITY * dt);
      this.position.y += this.velocity.y * dt;
      // coming down out of the air he lands as soon as he enters the step band below: waiting for the exact ground level would let the
      // snap branch swallow the impact (no fall damage, a parachute that never ends), depending on where the frames fall
      const lands = !this.grounded && this.velocity.y <= 0 && this.position.y <= groundY + 0.25 && (this.velocity.y < -3 || !!this.motion);
      if (this.position.y <= groundY || lands) {
        if (!this.grounded) {
          const impact = -this.velocity.y;
          if (impact > 3) {
            this.land = clamp(impact / 12, 0.25, 1);
            this.G.audio?.play?.('step', { position: this.position, volume: 0.6 });
            this.puffs.emit(px, groundY + 0.05, pz, 6, 1.6, 0.5, 0.78, 0.72, 0.62, 0.4, 0.7);
          }
          if (impact > 16 && alive) this.damage((impact - 16) * 6, { type: 'fall' });
          if (this.motion) { const m = this.motion; this.motion = null; try { m.onLand?.(impact); } catch (e) { console.error('[player motion]', e); } }
        }
        this.position.y = groundY;
        this.velocity.y = 0;
        this.grounded = true;
        this.airT = 0;
      } else if (this.position.y > groundY + 0.25 || this.velocity.y > 0) {
        this.grounded = false;
        this.airT += dt;
      } else {
        // small step down (e.g. off a curb-height collider) — snap
        this.position.y = damp(this.position.y, groundY, 20, dt);
        this.grounded = true;
      }
    }

    this.speed = Math.hypot(this.velocity.x, this.velocity.z);
    // height above the support (HUD, camera, parachute offer)
    this.supportY = groundY;
    if (this.grounded && alive && !world?.space && this.position.y < 1.7 && !outside) {
      const S = this._safe || (this._safe = { x: 0, z: 0, heading: 0 }); S.x = px; S.z = pz; S.heading = this.heading;
    }
    this._finishOnFoot(dt, canControl);
  }

  _finishOnFoot(dt, canControl) {
    const G = this.G, input = G.input;
    // ---------- vehicle enter
    if (canControl && this.state === 'foot' && !this.climb && !this.motion && !G.world?.space && (this.grounded || this.swimming || this.airPose !== 'fall' && !(G.aircraft?.pack > 0) && this.position.y - this.supportY < 2)) {
      const near = G.vehicles?.nearest?.(this.position, this.swimming ? 4.5 : 3.5, (v) => (!this.swimming || v.boat) && !v.wrecked && v.driver !== 'player' && v.driver !== 'script') || null;
      this.nearVehicle = near;
      this._helpCooldown -= dt;
      if (near && near !== this._helpVeh && this._helpCooldown <= 0) {
        this._helpVeh = near; this._helpCooldown = 6;
        G.hud?.help?.(near.boat ? 'Pulsa F para subir a la embarcación' : near.driver === 'ai' || near.driver === 'police' ? 'Pulsa F para sacar al conductor y robar el vehículo' : G.vehicles.shut?.(near) ? (near.meta?.bike ? 'Pulsa [G] para hacerle el puente a la moto' : 'Cerrado. {[F]} romper el cristal · {[G]} forzar la cerradura sin ruido') : 'Pulsa F para entrar al vehículo', 3600);
      }
      if (!near) this._helpVeh = null;
      if (near && input.action('enter')) this.enterVehicle(near);
      else if (near && !this.holding && G.vehicles.shut?.(near) && input.action('interact')) { input.consume('interact'); this.enterVehicle(near, { pick: true }); }
    } else this.nearVehicle = null;
  }

  _combatOwnsMelee() {
    // The combat module is expected to call playAnim('punch'); if it's a stub
    // (no hitscan/melee implementation) the player punches on its own.
    const c = this.G.combat;
    return !!(c && (c.hitscan || c.melee || c.fire));
  }

  // He is standing far outside the map: short fade and back to the nearest street. Returns true once he has been moved.
  _strayStep(dt) {
    const G = this.G, W = G.world, first = this._stray < 0.01;
    this._stray += dt;
    if (first && this.alive) { G.fade?.(1, 0.5); G.hud?.notify?.('Una furgoneta de forestales te acerca a la ciudad', 3200); }
    if (this._stray < 0.7) return false;
    this._stray = 0;
    if (!this.alive) return false;                 // the death flow owns the fade and the respawn
    const n = W.nearestNode?.(W.clampX(this.position.x, 20), W.clampZ(this.position.z, 20)) || W.spawn, s = W.randomSidewalkPoint?.(n, 60) || n;
    this.teleport(s.x, 0, s.z, s.heading ?? 0);
    G.fade?.(0, 0.6);
    return true;
  }
  // dry, free ground on the coast at the same latitude (or the closest one that has any)
  _shoreAt(z) {
    const W = this.G.world, B = W.bounds, z0 = clamp(z, B.z0 + 40, Math.min(B.z1 - 40, 930));
    for (let k = 0; k < 24; k++) {
      const q = clamp(z0 + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 12, B.z0 + 40, B.z1 - 40);
      for (let x = B.x1 - 20; x > 360; x -= 2) {
        const s = W.supportAt(x, q, 1.5, 0.3); if (s.water) continue;
        if (s.y < 0.6 && !W.supportAt(x - 3, q, 1.5, 0.3).water && !W.collideAt(x - 3, q, 0.5, 0).hit) return { x: x - 3, z: q };
        break; // a quay or a wall: try another latitude
      }
    }
    return W.places?.beach || { x: 432, z: 150 };
  }
  respawnKeep(x, z) { this.teleport(x, 0, z); }
  // Instant move on foot (interiors, lifts, missions). Always call it under a fade.
  teleport(x, y, z, heading = this.heading) {
    if (this._enter) this._cancelEnter();
    if (this.vehicle) this.exitVehicle(true);
    this._exit = null; this._stray = 0; this._adrift = 0; if (this.state === 'exiting') { this.state = 'foot'; this.seatW = 0; }
    this.position.set(x, y, z); this.velocity.set(0, 0, 0);
    this.heading = wrapAngle(heading); this.object.rotation.y = this.heading;
    this.swimming = false; this.grounded = true; this.climb = null; this.motion = null; this.onVehicle = null; this.supportY = y;
    this.G.cameraRig?.snapBehind?.();
  }

  _vehH(v) { return v.height || (v.type === 'truck' || v.type === 'van' ? 2.5 : v.type === 'bike' ? 1.1 : 1.45); }

  // roof height of a vehicle under (x,z) when the feet are near/above it
  _vehicleTop(x, z, feet) {
    const out = this._vt || (this._vt = { y: 0, v: null });
    out.y = 0; out.v = null;
    const list = this.G.vehicles?.list;
    if (!list) return out;
    for (let i = 0; i < list.length; i++) {
      const v = list[i];
      if (!v || !v.position || v === this.vehicle || v === this._bailV || v.type === 'bike' || v.sinking) continue;
      const dx = x - v.position.x, dz = z - v.position.z;
      if (dx * dx + dz * dz > 16) continue;
      const top = (v.position.y || 0) + this._vehH(v);
      if (feet < top - 0.45) continue;
      const h = v.heading || 0, ch = Math.cos(h), sh = Math.sin(h);
      const lx = dx * ch - dz * sh, lz = dx * sh + dz * ch;
      if (Math.abs(lx) < (v.width || 1.9) / 2 - 0.08 && Math.abs(lz) < (v.length || 4.4) / 2 - 0.15 && top > out.y) { out.y = top; out.v = v; }
    }
    return out;
  }

  // Jump pressed in front of a waist/chest-high obstacle: vault over it or climb on top (cars too).
  _tryClimb(mag) {
    const W = this.G.world;
    const h = this.heading, fx = Math.sin(h), fz = Math.cos(h);
    const px = this.position.x, pz = this.position.z, feet = this.position.y;
    if (mag < 0.2 && this.speed < 0.5) return false;
    let best = null;
    const reach = 0.75 + this.radius;
    // static low colliders
    if (W?._cellsAround) {
      try {
        W._cellsAround(px + fx * 0.8, pz + fz * 0.8, 1.2, (c) => {
          const rel = c.h - feet;
          if (rel < 0.5 || rel > 1.75 || c.walk === false || (c.h > 1.6 && feet < 1.2 && !c.walk)) return; // from the street only low tops
          // 2D slab along the facing ray
          let t0 = 0, t1 = 6;
          const sl = (o, d, mn, mx) => { if (Math.abs(d) < 1e-6) return o >= mn && o <= mx; let a = (mn - o) / d, b = (mx - o) / d; if (a > b) { const tt = a; a = b; b = tt; } t0 = Math.max(t0, a); t1 = Math.min(t1, b); return t0 <= t1; };
          if (!sl(px, fx, c.minX, c.maxX) || !sl(pz, fz, c.minZ, c.maxZ)) return;
          if (t0 > reach) return;
          if (!best || t0 < best.t0) best = { t0, t1, top: c.h, rel };
        });
      } catch (e) { return false; }
    }
    // vehicles (climb onto the roof / hood)
    const list = this.G.vehicles?.list;
    if (list) for (const v of list) {
      if (!v || !v.position || v === this.vehicle || v.wrecked && v.exploded || v.type === 'bike') continue;
      const dx = px - v.position.x, dz = pz - v.position.z;
      if (dx * dx + dz * dz > 25) continue;
      const top = (v.position.y || 0) + this._vehH(v), rel = top - feet;
      if (rel < 0.5 || rel > 1.75 || Math.abs(v.speed || 0) > 3) continue;
      const vh = v.heading || 0, ch = Math.cos(vh), sh = Math.sin(vh);
      const lox = dx * ch - dz * sh, loz = dx * sh + dz * ch, ldx = fx * ch - fz * sh, ldz = fx * sh + fz * ch;
      let t0 = 0, t1 = 6;
      const sl = (o, d, mn, mx) => { if (Math.abs(d) < 1e-6) return o >= mn && o <= mx; let a = (mn - o) / d, b = (mx - o) / d; if (a > b) { const tt = a; a = b; b = tt; } t0 = Math.max(t0, a); t1 = Math.min(t1, b); return t0 <= t1; };
      const hw = (v.width || 1.9) / 2, hl = (v.length || 4.4) / 2;
      if (!sl(lox, ldx, -hw, hw) || !sl(loz, ldz, -hl, hl)) continue;
      if (t0 > reach) continue;
      if (!best || t0 < best.t0) best = { t0, t1: t0 + 0.5, top, rel, v, onTop: true };
    }
    if (!best) return false;
    const depth = best.t1 - best.t0;
    let tx, tz, ty, vault = false;
    if (!best.onTop && best.rel < 1.3 && depth < 1.1) {
      // vault: land on the far side if it's free
      const d = best.t1 + this.radius + 0.25;
      tx = px + fx * d; tz = pz + fz * d; const s2 = W?.supportAt?.(tx, tz, feet); ty = s2?.y ?? 0;
      const c = W?.collideCircle?.(tx, tz, this.radius, ty + 0.45);
      if (c && (Math.hypot(c.x - tx, c.z - tz) > 0.05 || s2.water)) vault = false; else vault = true;
    }
    if (!vault) {
      const d = best.t0 + Math.min(0.5, Math.max(0.25, depth * 0.5));
      tx = px + fx * d; tz = pz + fz * d; ty = best.top;
    }
    const dur = vault ? 0.55 : 0.42 + best.rel * 0.2;
    this.climb = { t: 0, dur, vault, fx: px, fz: pz, fy: feet, tx, tz, ty, peak: Math.max(feet, best.top) + (vault ? 0.25 : 0.05), v: best.v || null, top: best.top };
    this.velocity.set(0, 0, 0);
    this.grounded = false;
    this.G.audio?.play?.('step', { position: this.position, volume: 0.5, pitch: 0.8 });
    return true;
  }

  _updateClimb(dt) {
    const C = this.climb;
    C.t += dt;
    const k = clamp(C.t / C.dur, 0, 1);
    // horizontal: slow start (hands plant), quick finish; vertical: up to the top early
    const kh = C.vault ? easeInOut(k) : smoothstep(0.35, 1, k);
    const up = C.vault ? Math.sin(Math.min(1, k * 1.15) * Math.PI) : easeOut(clamp(k / 0.7, 0, 1));
    let x = lerp(C.fx, C.tx, kh), z = lerp(C.fz, C.tz, kh);
    if (C.v && C.v.velocity) { C.fx += C.v.velocity.x * dt; C.fz += C.v.velocity.z * dt; C.tx += C.v.velocity.x * dt; C.tz += C.v.velocity.z * dt; }
    let y;
    if (C.vault) { const base = lerp(C.fy, C.ty, k); y = base + (C.peak - base) * up; }
    else y = lerp(C.fy, C.ty, up);
    this.position.set(x, y, z);
    this.climbK = k;
    if (k >= 1) {
      this.position.set(C.tx, C.ty, C.tz);
      this.climb = null; this.climbK = 0;
      this.grounded = true; this.velocity.set(0, 0, 0);
      this.land = 0.35;
      this.G.audio?.play?.('step', { position: this.position, volume: 0.55 });
    }
  }

  _collideVehicles(px, pz, dt) {
    const out = this._cv || (this._cv = { x: 0, z: 0 });
    out.x = px; out.z = pz;
    const list = this.G.vehicles?.list;
    if (!list || !list.length) return out;
    const r = this.radius;
    for (let i = 0; i < list.length; i++) {
      const v = list[i];
      if (!v || !v.position || v === this.vehicle || (this._enter && this._enter.v === v)) continue;
      const dx = out.x - v.position.x, dz = out.z - v.position.z;
      const br = (v.radius || 2.2) + r + 0.5;
      if (dx * dx + dz * dz > br * br) continue;
      const top = (v.position.y || 0) + this._vehH(v);
      if (this.position.y > top - 0.4 || (v.position.y || 0) > this.position.y + 1.8 || v === this._bailV) continue; // on / above the roof, or passing overhead
      const h = v.heading || 0, ch = Math.cos(h), sh = Math.sin(h);
      // local: x lateral, z forward
      const lx = dx * ch - dz * sh;
      const lz = dx * sh + dz * ch;
      const hw = (v.width || 1.9) / 2 + r, hl = (v.length || 4.4) / 2 + r;
      if (Math.abs(lx) >= hw || Math.abs(lz) >= hl) continue;
      const penX = hw - Math.abs(lx), penZ = hl - Math.abs(lz);
      let nlx = 0, nlz = 0, pen;
      if (penX < penZ) { nlx = Math.sign(lx) || 1; pen = penX; } else { nlz = Math.sign(lz) || 1; pen = penZ; }
      // back to world
      const nwx = nlx * ch + nlz * sh, nwz = -nlx * sh + nlz * ch;
      out.x += nwx * pen; out.z += nwz * pen;
      // getting hit by a moving car
      const vv = v.velocity, vs = vv ? (vv.x * nwx + vv.z * nwz) : (v.speed || 0) * (Math.sin(h) * nwx + Math.cos(h) * nwz);
      const vmag = vv ? Math.hypot(vv.x, vv.z) : Math.abs(v.speed || 0);
      if (vs > 5 && vmag > 5 && this.alive && !this.swimming && (this._carHitCd || 0) <= 0) {
        this._carHitCd = 0.8;
        const dmg = Math.min(120, (vmag - 4) * 4.5);
        this.velocity.x = nwx * vmag * 0.8; this.velocity.z = nwz * vmag * 0.8; this.velocity.y = Math.min(7, 2 + vmag * 0.2);
        this.grounded = false;
        this.G.audio?.play?.('crash', { position: this.position, volume: 0.6 });
        this.damage(dmg, { type: 'vehicle', position: v.position, vehicle: v });
        if (v.driver === 'player') { /* no-op: the player can't hit themselves */ }
      } else {
        const vn = this.velocity.x * nwx + this.velocity.z * nwz;
        if (vn < 0) { this.velocity.x -= nwx * vn; this.velocity.z -= nwz * vn; }
      }
    }
    this._carHitCd = Math.max(0, (this._carHitCd || 0) - dt);
    return out;
  }

  // ================================================================ animation
  _resetPose(P) {
    P.hy = 0; P.hx = 0; P.hyaw = 0; P.hz = 0;
    P.sx = 0; P.sy = 0; P.sz = 0;
    P.cx = 0; P.cy = 0; P.cz = 0;
    P.nx = 0; P.ny = 0;
    P.hdx = 0; P.hdy = 0; P.hdz = 0;
    P.lsx = 0; P.lsy = 0; P.lsz = 0.08; P.lex = -0.15; P.lwx = 0; P.lwz = 0;
    P.rsx = 0; P.rsy = 0; P.rsz = -0.08; P.rex = -0.15; P.rwx = 0; P.rwz = 0;
    P.ltx = 0; P.lty = 0; P.ltz = 0.02; P.lkx = 0; P.lax = 0;
    P.rtx = 0; P.rty = 0; P.rtz = -0.02; P.rkx = 0; P.rax = 0;
    P.mx = 0; P.mz = 0; P.my = 0;
  }

  _animate(dt) {
    const G = this.G, P = this.P, t = G.time.t;
    this._resetPose(P);
    const alive = this.alive;

    // smoothed values
    this.animSpeed = damp(this.animSpeed, this.speed, 10, dt);
    const s = this.animSpeed;
    const accel = (this.speed - this._prevSpeed) / Math.max(dt, 1e-4);
    this._prevSpeed = this.speed;
    this.accLean = damp(this.accLean, clamp(accel * 0.02, -0.15, 0.2), 6, dt);
    this.land = Math.max(0, this.land - dt * 3.2);
    const inSeat = this.state === 'car' || (this._enter && this._enter.stage === 'sit');
    const aimTarget = (this.isAiming && alive && this.state === 'foot' && !this.swimming) ? 1 : 0;
    const cur = G.combat?.current;
    const fist = !cur || cur === 'fist';
    const nade = cur === 'grenade';
    this.aimW = damp(this.aimW, aimTarget && !fist && !nade ? 1 : 0, 14, dt);
    this.guardW = damp(this.guardW, aimTarget && fist ? 1 : 0, 12, dt);
    this.nadeW = damp(this.nadeW || 0, aimTarget && nade && this.throwT >= 1 ? 1 : 0, 10, dt);
    if (!inSeat && !this._exit) this.seatW = damp(this.seatW, 0, 10, dt);
    this.swimW = damp(this.swimW, this.swimming ? 1 : 0, 5, dt);
    this.swimMoveW = damp(this.swimMoveW, this.swimming && s > 0.5 ? 1 : 0, 3, dt);

    // ---------- locomotion
    const wIdle = 1 - smoothstep(0.08, 1.4, s);
    const moveW = 1 - wIdle;
    const wRun = smoothstep(2.4, 5.4, s);
    const wSprint = smoothstep(6.3, 7.9, s);
    const wWalk = 1 - wRun;
    const cycleLen = lerp(1.55, 2.9, smoothstep(2, 6, s)) + wSprint * 0.55;
    if (s > 0.05) this.phase += dt * TAU * Math.max(s, 0.6) / cycleLen;
    const ph = this.phase;
    const sn = Math.sin(ph), cs = Math.cos(ph);

    // moving direction relative to facing (strafe support)
    let fwdK = 1, latK = 0;
    if (this.speed > 0.2 && (this.aimW > 0.05 || this.guardW > 0.05)) {
      const vx = this.velocity.x / this.speed, vz = this.velocity.z / this.speed;
      fwdK = vx * Math.sin(this.heading) + vz * Math.cos(this.heading);
      latK = vx * Math.cos(this.heading) - vz * Math.sin(this.heading);
    }
    const legA = (lerp(0.45, 0.82, wRun) + 0.12 * wSprint) * moveW;
    const swingL = sn * legA, swingR = -sn * legA;
    P.ltx = -swingL * fwdK; P.rtx = -swingR * fwdK;
    P.ltz += 0.35 * legA * sn * latK; P.rtz += 0.35 * legA * -sn * latK;
    // knees
    const kWalkL = 0.06 + 0.62 * Math.max(0, cs) + 0.08 * Math.max(0, -cs);
    const kWalkR = 0.06 + 0.62 * Math.max(0, -cs) + 0.08 * Math.max(0, cs);
    const cL = Math.max(0, Math.cos(ph - 0.45)), cR = Math.max(0, Math.cos(ph + Math.PI - 0.45));
    const kRunL = 0.3 + (1.45 + 0.3 * wSprint) * cL * cL;
    const kRunR = 0.3 + (1.45 + 0.3 * wSprint) * cR * cR;
    P.lkx = lerp(kWalkL, kRunL, wRun) * moveW;
    P.rkx = lerp(kWalkR, kRunR, wRun) * moveW;
    P.lax = -(P.ltx + P.lkx) * 0.55 + 0.25 * moveW * Math.max(0, -sn) * wRun;
    P.rax = -(P.rtx + P.rkx) * 0.55 + 0.25 * moveW * Math.max(0, sn) * wRun;
    // hips
    P.hy = -(0.035 * sn * sn * wWalk + 0.07 * cs * cs * wRun) * moveW;
    P.hyaw = -0.14 * sn * moveW * lerp(1, 0.7, wRun) * Math.abs(fwdK);
    P.hz = 0.045 * sn * moveW * wWalk;
    // torso
    P.sx = (0.05 * wWalk + 0.2 * wRun + 0.1 * wSprint) * moveW + this.accLean;
    P.cy = 0.2 * sn * moveW * Math.abs(fwdK);
    P.cx = 0.02 * Math.sin(ph * 2) * moveW;
    // arms
    const armA = lerp(0.38, 0.95, wRun) * moveW;
    P.lsx = armA * sn; P.rsx = -armA * sn;
    P.lsz = 0.08 + 0.1 * wRun * moveW; P.rsz = -0.08 - 0.1 * wRun * moveW;
    P.lsy = -0.15 * wRun * moveW; P.rsy = 0.15 * wRun * moveW;
    const eBase = lerp(0.22, 1.5, wRun);
    P.lex = -(eBase + 0.3 * Math.max(0, -sn) * moveW) * moveW - 0.12 * wIdle;
    P.rex = -(eBase + 0.3 * Math.max(0, sn) * moveW) * moveW - 0.12 * wIdle;
    // head stays level
    P.hdx = -P.sx * 0.6;
    P.hdy = -P.cy * 0.6 - P.hyaw * 0.4;

    // idle: breathing, weight shift, glance around
    if (wIdle > 0.001) {
      const br = Math.sin(t * 1.7);
      P.cx += -0.025 * br * wIdle;
      P.lsz += 0.015 * br * wIdle; P.rsz -= 0.015 * br * wIdle;
      P.lsx += 0.03 * Math.sin(t * 0.9) * wIdle; P.rsx += 0.03 * Math.sin(t * 0.9 + 1) * wIdle;
      const shift = Math.sin(t * 0.45);
      P.hz += 0.035 * shift * wIdle;
      P.ltz += 0.035 * shift * wIdle * -1; P.rtz += 0.035 * shift * wIdle * -1;
      P.sz -= 0.05 * shift * wIdle;
      P.hy -= 0.01 * (1 + br) * 0.5 * wIdle;
      this.lookTimer -= dt;
      if (this.lookTimer <= 0) { this.lookTimer = 2.5 + Math.random() * 3.5; this.lookTarget = Math.random() < 0.4 ? 0 : (Math.random() - 0.5) * 1.4; }
      this.lookYaw = damp(this.lookYaw, this.lookTarget, 3, dt);
      P.hdy += this.lookYaw * wIdle * (1 - this.aimW);
      P.hdx += 0.04 * Math.sin(t * 0.7) * wIdle;
    }
    // turn lean (whole body like a bike)
    this.lean = damp(this.lean, clamp(-this.turnRate * s * 0.012, -0.22, 0.22), 8, dt);
    P.mz = this.lean * (1 - this.swimW);

    // ---------- air
    const airW = (!this.grounded && !this.swimming && alive && !inSeat) ? smoothstep(0.02, 0.15, this.airT + (this._jumped ? 0.2 : 0)) : 0;
    this.airW = damp(this.airW || 0, airW, 14, dt);
    if (this.grounded) this._jumped = false;
    if (this.airW > 0.001) {
      const up = clamp(this.velocity.y / JUMP_V, -1, 1);
      const w = this.airW;
      const mix = (k, v) => { P[k] += (v - P[k]) * w; };
      mix('ltx', -0.75 + 0.2 * up); mix('lkx', 1.2); mix('lax', 0.2);
      mix('rtx', 0.15 - 0.25 * up); mix('rkx', 0.55 + 0.3 * up); mix('rax', 0.3);
      mix('lsx', 0.4); mix('rsx', -0.7); mix('lsz', 0.5 - up * 0.2); mix('rsz', -0.5 + up * 0.2);
      mix('lex', -0.6); mix('rex', -0.9); mix('sx', 0.12 - up * 0.06);
    }
    // ---------- long falls and parachute (airPose is set by aircraft.js: 'fall' | 'chute')
    const pose = !this.grounded && !this.swimming && alive && !inSeat ? this.airPose : null;
    this.fallW = damp(this.fallW || 0, pose === 'fall' ? 1 : 0, pose === 'fall' ? 3.2 : 7, dt);
    this.chuteW = damp(this.chuteW || 0, pose === 'chute' ? 1 : 0, 5, dt);
    if (this.fallW > 0.002) { // belly to the wind, back arched, arms out and up, shins up; the limbs flutter with speed
      const w = this.fallW, fl = 0.05 * clamp(-this.velocity.y / 30, 0, 1.4), a = t * 21, bank = clamp(this.turnRate * 0.25, -0.35, 0.35);
      const mix = (k, v) => { P[k] += (v - P[k]) * w; };
      mix('hx', 1.36); mix('hy', 0); mix('hz', bank); mix('sx', -0.2); mix('cx', -0.24); mix('cy', 0); mix('sy', 0); mix('hdx', -0.75); mix('hdy', 0);
      mix('lsx', -0.5 + Math.sin(a) * fl); mix('rsx', -0.5 + Math.sin(a + 1.3) * fl); mix('lsy', 0); mix('rsy', 0); mix('lsz', 1.5 + Math.sin(a * 1.1) * fl); mix('rsz', -1.5 - Math.sin(a * 1.1 + 2) * fl);
      mix('lex', -1.05 + Math.sin(a + 0.6) * fl); mix('rex', -1.05 + Math.sin(a + 2.1) * fl);
      mix('ltx', 0.12 + Math.sin(a * 0.9) * fl); mix('rtx', 0.12 + Math.sin(a * 0.9 + 1.7) * fl); mix('ltz', 0.34); mix('rtz', -0.34); mix('lkx', 0.95 + Math.sin(a + 3) * fl); mix('rkx', 0.95 + Math.sin(a + 4.2) * fl); mix('lax', 0.55); mix('rax', 0.55);
    }
    if (this.chuteW > 0.002) { // sitting in the harness, legs swinging with the turn and braced before touching down
      const w = this.chuteW, M = this.motion || {}, turn = M.turn || 0, fl = Math.max(0, M.flare || 0), sw = Math.sin(t * 1.7) * 0.07;
      const mix = (k, v) => { P[k] += (v - P[k]) * w; };
      mix('hx', -0.1 + (M.flare || 0) * -0.16 + sw * 0.4); mix('hz', turn * 0.32 + sw * 0.35); mix('sx', 0.06); mix('cx', -0.02); mix('cy', turn * -0.12);
      mix('hdx', 0.22); mix('hdy', -turn * 0.45);
      mix('ltx', lerp(-0.42 + sw, -0.85, fl)); mix('rtx', lerp(-0.24 - sw, -0.72, fl)); mix('lkx', lerp(0.62 + sw, 0.75, fl)); mix('rkx', lerp(0.44 - sw, 0.68, fl)); mix('ltz', 0.1 - turn * 0.12); mix('rtz', -0.1 - turn * 0.12); mix('lax', 0.35); mix('rax', 0.35);
      mix('lsx', -2.75); mix('rsx', -2.75); mix('lsz', 0.3); mix('rsz', -0.3); mix('lex', -0.35); mix('rex', -0.35); // hands on the toggles (refined by aircraft.js)
    }
    // landing squash
    if (this.land > 0) {
      const k = Math.sin(clamp(this.land, 0, 1) * Math.PI * 0.5) * this.land;
      P.hy -= 0.16 * k; P.lkx += 0.5 * k; P.rkx += 0.5 * k; P.ltx -= 0.3 * k; P.rtx -= 0.3 * k;
      P.lax -= 0.2 * k; P.rax -= 0.2 * k; P.sx += 0.25 * k;
    }

    // ---------- swim
    if (this.swimW > 0.001) {
      const w = this.swimW, mw = this.swimMoveW;
      const st = t * (mw > 0.5 ? 4.2 : 2.6);
      const mix = (k, v) => { P[k] += (v - P[k]) * w; };
      // treading water
      const tread = {
        lsx: -0.3 + 0.25 * Math.sin(st), rsx: -0.3 + 0.25 * Math.sin(st + 1),
        lsz: 0.9 + 0.25 * Math.sin(st * 1.3), rsz: -0.9 - 0.25 * Math.sin(st * 1.3),
        lex: -0.6, rex: -0.6,
        ltx: -0.4 + 0.35 * Math.sin(st), rtx: -0.4 - 0.35 * Math.sin(st), lkx: 0.8 + 0.3 * Math.cos(st), rkx: 0.8 - 0.3 * Math.cos(st),
      };
      // front crawl (shoulders spin)
      const cr = t * 4.4;
      const crawl = {
        lsx: -((cr % TAU)) + 0.0, rsx: -(((cr + Math.PI) % TAU)),
        lsz: 0.25, rsz: -0.25, lex: -0.25, rex: -0.25,
        ltx: 0.22 * Math.sin(cr * 3), rtx: -0.22 * Math.sin(cr * 3), lkx: 0.25, rkx: 0.25,
      };
      for (const k in tread) mix(k, lerp(tread[k], crawl[k], mw));
      P.hx = lerp(P.hx, 1.38, w * mw);       // body pitched forward
      P.hdx = lerp(P.hdx, -1.05, w * mw);    // head up out of the water
      P.sx = lerp(P.sx, 0, w);
      P.hy = lerp(P.hy, 0, w);
      P.cy = lerp(P.cy, 0.35 * Math.sin(cr), w * mw);
    }

    // ---------- seated (car)
    if (this.seatW > 0.001) {
      const w = this.seatW;
      const v = this.vehicle || this._enter?.v;
      const bike = v?.type === 'bike';
      const steer = clamp(v?.steer ?? v?.steering ?? v?.steerAngle ?? 0, -1, 1);
      const mix = (k, val) => { P[k] += (val - P[k]) * w; };
      mix('hy', 0); mix('hyaw', 0); mix('hz', 0);
      mix('ltx', bike ? -0.9 : -1.42); mix('rtx', bike ? -0.9 : -1.38);
      mix('ltz', bike ? 0.35 : 0.08); mix('rtz', bike ? -0.35 : -0.1);
      mix('lkx', bike ? 1.3 : 1.35); mix('rkx', bike ? 1.3 : 1.25);
      mix('lax', -0.05); mix('rax', 0.1);
      const pass = !!this.passenger;
      mix('sx', bike ? 0.3 : this._fpOff ? 0.02 : -0.2); mix('sy', 0); mix('cx', 0.04); mix('cy', -steer * 0.08);
      mix('lsx', bike ? -1.1 : -0.95 + steer * 0.25); mix('rsx', bike ? -1.1 : -0.95 - steer * 0.25);
      mix('lsy', -0.3); mix('rsy', 0.3);
      mix('lsz', 0.22); mix('rsz', -0.22);
      mix('lex', bike ? -0.4 : -0.85); mix('rex', bike ? -0.4 : -0.85);
      mix('hdx', bike ? -0.12 : 0.16); mix('hdy', (v?.meta?.eye ? steer * 0.45 : -steer * 0.35) + (this._lookBackHead || 0));
      if (pass && !v?.air) { mix('lsx', -0.62); mix('rsx', -0.6); mix('lsy', 0); mix('rsy', 0); mix('lsz', 0.1); mix('rsz', -0.12); mix('lex', -0.62); mix('rex', -0.66); } // hands on his knees
    }

    // ---------- guard stance (aim with fists)
    if (this.guardW > 0.001) {
      const w = this.guardW;
      const bob = Math.sin(t * 6) * 0.03;
      const mix = (k, v) => { P[k] += (v - P[k]) * w; };
      mix('lsx', -1.05); mix('lsy', -0.35); mix('lsz', 0.15); mix('lex', -2.05);
      mix('rsx', -0.85); mix('rsy', 0.35); mix('rsz', -0.2); mix('rex', -2.2);
      P.sx += 0.12 * w; P.cy += 0.18 * w; P.hdy -= 0.15 * w;
      P.hy -= (0.05 + bob) * w; P.lkx += 0.2 * w; P.rkx += 0.2 * w; P.ltx -= 0.12 * w; P.rtx -= 0.12 * w;
    }

    // ---------- aim with a gun
    const pitch = clamp(G.cameraRig?.pitch ?? 0, -0.9, 1.0) - 0.06;
    if (this.aimW > 0.001) {
      const w = this.aimW;
      const long = !!LONG_GUNS[G.combat?.current];
      const mix = (k, v) => { P[k] += (v - P[k]) * w; };
      // bladed stance for long guns (left shoulder forward), square stance for the pistol;
      // the arms themselves are placed by the IK pass in _armIK (stock in the right shoulder pocket)
      if (long) {
        mix('rsx', -0.9 + pitch); mix('rsy', 0.2); mix('rsz', -0.5); mix('rex', -1.6);
        mix('lsx', -1.2 + pitch); mix('lsy', -0.4); mix('lsz', 0.1); mix('lex', -1.0);
        mix('cy', -0.22); mix('hyaw', -0.12);
      } else {
        mix('rsx', -Math.PI / 2 + pitch); mix('rsy', 0.0); mix('rsz', 0); mix('rex', -0.1);
        mix('lsx', -Math.PI / 2 + pitch + 0.1); mix('lsy', -0.5); mix('lsz', 0); mix('lex', -0.4);
        mix('cy', -0.06);
      }
      mix('hdy', -(P.cy + P.hyaw) * 0.9);
      mix('sx', 0.06 + pitch * 0.25); mix('hdx', pitch * 0.55);
      if (this.shootT < 1) {
        const k = Math.exp(-this.shootT * 9) * (1 - this.shootT);
        P.cx -= 0.05 * k * w; P.sx -= 0.03 * k * w;
      }
    } else if (this.shootT < 1) {
      // hip-fire / drive-by recoil
      const k = Math.exp(-this.shootT * 9) * (1 - this.shootT);
      P.rsx -= 0.3 * k; P.rex -= 0.3 * k;
    }

    // ---------- grenade: cocked, ready to throw (aim held)
    if (this.nadeW > 0.001) {
      const w = this.nadeW;
      const mix = (k, v) => { P[k] += (v - P[k]) * w; };
      mix('rsx', -2.2 + pitch * 0.5); mix('rsy', 0.25); mix('rsz', -0.35); mix('rex', -1.75);
      mix('lsx', -1.25 + pitch); mix('lsy', -0.2); mix('lsz', 0.12); mix('lex', -0.25);
      mix('cy', -0.35); mix('hdy', 0.3); mix('sx', -0.04);
    }
    // ---------- overhand throw (release ≈ 0.2 s, matching combat's grenade release)
    if (this.throwT < 1) {
      this.throwT = Math.min(1, this.throwT + dt / 0.6);
      const T = this.throwT;
      const env = T < 0.08 ? T / 0.08 : T > 0.75 ? (1 - T) / 0.25 : 1;
      const wind = T < 0.22 ? easeOut(T / 0.22) : 1;                 // 0 -> 0.13 s: arm back over the shoulder
      const fling = T < 0.22 ? 0 : easeOut(clamp((T - 0.22) / 0.16, 0, 1));   // 0.13 -> 0.23 s: whip forward
      const mix = (k, v) => { P[k] += (v - P[k]) * env; };
      mix('rsx', lerp(lerp(-0.6, -2.75, wind), -0.75, fling)); mix('rsy', lerp(0.35, 0.05, fling)); mix('rsz', lerp(-0.45, -0.15, fling));
      mix('rex', lerp(lerp(-0.6, -1.9, wind), -0.25, fling));
      mix('lsx', lerp(-1.35, -0.4, fling)); mix('lsy', -0.25); mix('lsz', lerp(0.15, 0.35, fling)); mix('lex', lerp(-0.2, -0.9, fling));
      P.cy += (lerp(-0.55 * wind, 0.5, fling)) * env;
      P.sx += (lerp(-0.12 * wind, 0.28, fling)) * env;
      P.hdy -= P.cy * 0.6 * env;
      P.ltx -= 0.25 * env * wind; P.lkx += 0.2 * env; P.rtx += 0.25 * env * fling; P.rkx += 0.25 * env;
    }
    // ---------- skid / 180° plant
    if (this.skidT > 0) {
      const k = Math.sin(clamp(this.skidT / 0.34, 0, 1) * Math.PI);
      P.sx -= 0.45 * k; P.hy -= 0.12 * k; P.lkx += 0.55 * k; P.rkx += 0.35 * k; P.ltx -= 0.55 * k; P.rtx += 0.1 * k;
      P.lsx -= 0.5 * k; P.rsx -= 0.3 * k; P.lsz += 0.4 * k; P.rsz -= 0.4 * k; P.mz += 0.18 * k * Math.sign(this.turnRate || 1);
    }
    // ---------- vault / climb: hands planted, knees tucked
    if (this.climb) {
      const k = this.climbK || 0;
      const w = Math.sin(clamp(k, 0, 1) * Math.PI) * 0.6 + 0.4 * (k < 0.85 ? 1 : (1 - k) / 0.15);
      const mix = (key, v) => { P[key] += (v - P[key]) * w; };
      const plant = this.climb.vault ? 1 - smoothstep(0.55, 0.85, k) : 1 - smoothstep(0.6, 0.95, k);
      mix('lsx', lerp(-0.6, -1.3, plant)); mix('rsx', lerp(-0.6, -1.3, plant)); mix('lsz', 0.25); mix('rsz', -0.25);
      mix('lex', -0.3); mix('rex', -0.3);
      mix('ltx', this.climb.vault ? -1.35 : -1.6); mix('rtx', this.climb.vault ? -0.9 : -0.6);
      mix('lkx', 1.9); mix('rkx', this.climb.vault ? 1.2 : 1.7);
      mix('sx', 0.45); mix('hdx', -0.35);
      if (this.climb.vault) { P.mz += 0.25 * w; mix('ltz', 0.4); }
    }

    // ---------- reload
    if (this.reloadT < 1) {
      const k = Math.sin(clamp(this.reloadT, 0, 1) * Math.PI);
      const mix = (key, v) => { P[key] += (v - P[key]) * k; };
      mix('lsx', -0.9); mix('lsy', -0.7); mix('lex', -1.6);
      mix('rsx', -0.8); mix('rex', -1.2); mix('rsy', 0.2);
      P.hdx += 0.25 * k;
    }

    // ---------- punch combo
    const pu = this.punch;
    if (pu.t < 1) {
      pu.t = Math.min(1, pu.t + dt / (pu.dur || 0.34));
      if (!pu.hit && pu.t >= 0.42) {
        pu.hit = true;
        const hx = this.position.x + Math.sin(this.heading) * 0.75, hz = this.position.z + Math.cos(this.heading) * 0.75;
        G.events.emit('player:punch', { position: new THREE.Vector3(hx, this.position.y + 1.35, hz), heading: this.heading, combo: pu.idx, hand: pu.hand > 0 ? 'right' : 'left' });
      }
      if (pu.t >= 1) pu.lastEnd = t;
      const T = pu.t;
      // envelope: wind-up 0-0.25, strike 0.25-0.45, hold, recover 0.6-1
      const strike = T < 0.25 ? -0.35 * easeOut(T / 0.25) : T < 0.45 ? lerp(-0.35, 1, easeOut((T - 0.25) / 0.2)) : T < 0.6 ? 1 : lerp(1, 0, easeInOut((T - 0.6) / 0.4));
      const env = T < 0.12 ? T / 0.12 : T > 0.8 ? (1 - T) / 0.2 : 1;
      const w = Math.max(this.guardW, env);
      const mix = (k, v) => { P[k] += (v - P[k]) * w; };
      // both arms to guard first
      mix('lsx', -1.0); mix('lsy', -0.35); mix('lsz', 0.12); mix('lex', -2.0);
      mix('rsx', -0.9); mix('rsy', 0.35); mix('rsz', -0.15); mix('rex', -2.1);
      const sPos = Math.max(0, strike), sNeg = Math.min(0, strike);
      const R = pu.hand < 0;   // right hand strikes
      if (pu.idx === 2) {
        // right hook: wide arc + strong body twist
        P.rsx += (-0.15 - P.rsx) * sPos * w; P.rsz += (-1.35 - P.rsz) * sPos * w; P.rsy += (1.15 - P.rsy) * sPos * w; P.rex += (-1.6 - P.rex) * sPos * w;
        P.rsy += -0.5 * -sNeg * w;
        P.cy += (-0.75 * sPos + 0.35 * -sNeg) * w; P.sy += -0.25 * sPos * w;
      } else if (R) {
        P.rsx += (-1.55 - P.rsx) * sPos * w; P.rsy += (0.3 - P.rsy) * sPos * w; P.rex += (-0.12 - P.rex) * sPos * w; P.rsx += 0.3 * -sNeg * w;
        P.cy += (-0.55 * sPos + 0.25 * -sNeg) * w;
      } else {
        P.lsx += (-1.55 - P.lsx) * sPos * w; P.lsy += (-0.3 - P.lsy) * sPos * w; P.lex += (-0.12 - P.lex) * sPos * w; P.lsx += 0.3 * -sNeg * w;
        P.cy += (0.55 * sPos - 0.25 * -sNeg) * w;
      }
      P.sx += 0.15 * w + 0.08 * sPos; P.hy -= 0.05 * w;
      P.ltx -= 0.25 * w; P.lkx += 0.25 * w; P.rtx += 0.2 * w; P.rkx += 0.2 * w;
      P.hdy -= P.cy * 0.5;
    }

    // ---------- cheer
    if (this.cheerT < 1) {
      this.cheerT = Math.min(1, this.cheerT + dt / 1.6);
      const k = Math.sin(this.cheerT * Math.PI);
      const pump = Math.sin(this.cheerT * 18) * 0.25;
      const mix = (key, v) => { P[key] += (v - P[key]) * k; };
      mix('lsx', -2.6 + pump); mix('rsx', -2.7 - pump); mix('lsz', 0.35); mix('rsz', -0.35); mix('lex', -0.3); mix('rex', -0.3);
      P.hdx -= 0.25 * k;
    }

    // ---------- hit reaction (additive)
    if (this.hitT < 1) {
      this.hitT = Math.min(1, this.hitT + dt / 0.42);
      const k = Math.sin(Math.min(1, this.hitT * 2.2) * Math.PI * 0.5) * (1 - this.hitT);
      const back = this.hitDir < 0 ? -1 : 1;
      P.sx += 0.35 * k * -back * 0.8; P.cx += 0.25 * k * -back; P.hdx += 0.4 * k * -back;
      P.sz += 0.15 * k * this.hitDir; P.lsz += 0.4 * k; P.rsz -= 0.4 * k; P.lsx -= 0.3 * k; P.rsx -= 0.2 * k;
      P.hy -= 0.06 * k; P.lkx += 0.25 * k; P.rkx += 0.25 * k;
    }

    // ---------- death
    if (!alive) {
      this.deathT += dt;
      const dT = this.deathT;
      const buckle = smoothstep(0, 0.3, dT);
      const fall = clamp((dT - 0.15) / 0.55, 0, 1);
      const fk = fall * fall;
      const bounce = dT > 0.7 ? Math.exp(-(dT - 0.7) * 10) * Math.sin((dT - 0.7) * 25) * 0.06 : 0;
      const dir = this.deathDir;   // -1 falls backward, 1 forward
      const inWater = this.swimming;
      if (!inWater) {
        P.mx = dir * (Math.PI / 2 - 0.08) * fk + bounce * dir;
        P.mz = this.deathSide * fk;
        P.my = 0.1 * fk;
      }
      const mix = (k, v, w) => { P[k] += (v - P[k]) * w; };
      mix('hy', -0.2, buckle * (1 - fk)); mix('lkx', 0.9, buckle * (1 - fk)); mix('rkx', 1.1, buckle * (1 - fk));
      mix('ltx', -0.3, fk); mix('rtx', 0.15, fk); mix('lkx', 0.35, fk); mix('rkx', 0.1, fk);
      mix('ltz', 0.25, fk); mix('rtz', -0.15, fk);
      mix('lsx', dir < 0 ? -2.2 : 0.4, fk); mix('rsx', dir < 0 ? -1.6 : -0.3, fk);
      mix('lsz', 0.9, fk); mix('rsz', -1.2, fk); mix('lex', -0.6, fk); mix('rex', -0.2, fk);
      mix('sx', 0, fk); mix('cx', dir * 0.15, fk); mix('hdy', 0.6, fk); mix('hdx', -dir * 0.3, fk);
      if (inWater) { P.hx = lerp(P.hx, 1.4, smoothstep(0, 1.5, dT)); }
    }

    // ---------- shoot timer
    if (this.shootT < 1) this.shootT = Math.min(1, this.shootT + dt / 0.18);
    if (this.reloadT < 1) this.reloadT = Math.min(1, this.reloadT + dt / (this.reloadDur || 1.2));

    this._applyPose(P);
    this._armIK(dt, pitch);
    this._footsteps(dt, moveW, ph);
  }

  _applyPose(P) {
    const J = this.J;
    J.hips.position.y = HIP_H + P.hy;
    J.hips.rotation.set(P.hx, P.hyaw, P.hz);
    J.spine.rotation.set(P.sx, P.sy, P.sz);
    J.chest.rotation.set(P.cx, P.cy, P.cz);
    J.neck.rotation.set(P.nx + P.hdx * 0.35, P.ny + P.hdy * 0.35, 0);
    J.head.rotation.set(P.hdx * 0.65, P.hdy * 0.65, P.hdz);
    J.lSh.rotation.set(P.lsx, P.lsy, P.lsz);
    J.rSh.rotation.set(P.rsx, P.rsy, P.rsz);
    J.lEl.rotation.set(P.lex, 0, 0);
    J.rEl.rotation.set(P.rex, 0, 0);
    J.lWr.rotation.set(P.lwx, 0, P.lwz);
    J.rWr.rotation.set(P.rwx, 0, P.rwz);
    J.lTh.rotation.set(P.ltx, P.lty, P.ltz);
    J.rTh.rotation.set(P.rtx, P.rty, P.rtz);
    J.lKn.rotation.set(P.lkx, 0, 0);
    J.rKn.rotation.set(P.rkx, 0, 0);
    J.lAn.rotation.set(P.lax, 0, 0);
    J.rAn.rotation.set(P.rax, 0, 0);
    // model root (only when standing in the world; seated transforms are set by vehicle code)
    const seated = this.state === 'car' || (this._enter && this._enter.stage === 'sit');
    if (!seated) {
      const m = this.model;
      m.rotation.set(P.mx, 0, P.mz);
      let ox = 0, oy = P.my, oz = 0;
      if (this._exit) {
        const k = 1 - easeInOut(clamp(this._exit.t / 0.32, 0, 1));
        // world offset -> object local
        const f = this._exit.from, h = this.heading, ch = Math.cos(h), sh = Math.sin(h);
        ox = (f.x * ch - f.z * sh) * k; oz = (f.x * sh + f.z * ch) * k; oy += f.y * k;
      }
      m.position.set(ox, oy, oz);
    }
  }

  // ================================================================ arm IK (guns)
  // Two-bone analytic IK for both arms: places the weapon socket (right hand) and the support hand
  // for aiming (stock in the right shoulder pocket / two-handed pistol), long-gun low-ready carry
  // and the reload (mag out to the belt pouch and back in, shells for the shotgun).
  _armIK(dt, pitch) {
    const G = this.G, J = this.J, wh = this.weaponHand;
    const cur = G.combat?.current;
    const gun = !!cur && cur !== 'fist' && cur !== 'grenade';
    const ok = gun && this.alive && this.state === 'foot' && !this.swimming && this.seatW < 0.3 && !this.climb && this.model.parent === this.object;
    const long = !!LONG_GUNS[cur];
    this.carryW = damp(this.carryW, ok && long ? 1 : 0, 8, dt);
    const rT = this.reloadT;
    const wRel = ok && rT < 1 ? smoothstep(0, 0.1, rT) * (1 - smoothstep(0.9, 1, rT)) : 0;
    const wAim = ok ? this.aimW : 0;
    const wCarry = ok ? this.carryW * (1 - this.aimW) : 0;
    const cheer = this.cheerT < 1 ? Math.sin(this.cheerT * Math.PI) : 0;
    const wR = Math.max(wAim, wRel, wCarry) * (1 - cheer) * clamp(1 - this.skidT * 2.5, 0, 1);
    this.ikW = wR;
    if (wR < 0.01) { wh.quaternion.copy(this._whRest); return; }

    this.object.updateMatrixWorld(true);
    const yawA = G.cameraRig?.yaw ?? this.heading, pA = pitch + 0.06;
    const h = this.heading;
    const S = _v1.set(0, 0, 0), D = _v2.set(0, 0, 0);
    const sh = J.rSh.getWorldPosition(_ikA);
    const rightH = _ikB.set(-Math.cos(h), 0, Math.sin(h)), fwdH = _ikC.set(Math.sin(h), 0, Math.cos(h));
    const recoil = this.shootT < 1 ? Math.exp(-this.shootT * 9) * (1 - this.shootT) : 0;
    let acc = 0;
    const addT = (w, sx, sy, sz, dx, dy, dz) => { if (w <= 0) return; S.x += sx * w; S.y += sy * w; S.z += sz * w; D.x += dx * w; D.y += dy * w; D.z += dz * w; acc += w; };
    // carry (long guns): muzzle down-forward, gun across the body at the right hip
    if (wCarry > 0) {
      const dh = h + 0.35, pc = 0.75;
      const dx = Math.sin(dh) * Math.cos(pc), dy = -Math.sin(pc), dz = Math.cos(dh) * Math.cos(pc);
      addT(wCarry, sh.x - rightH.x * 0.02 + fwdH.x * 0.2, sh.y - 0.36, sh.z - rightH.z * 0.02 + fwdH.z * 0.2, dx, dy, dz);
    }
    // aim
    if (wAim > 0) {
      const cp = Math.cos(pA), spp = Math.sin(pA);
      const dx = Math.sin(yawA) * cp, dy = -spp, dz = Math.cos(yawA) * cp;
      const ux = Math.sin(yawA) * spp, uy = cp, uz = Math.cos(yawA) * spp;
      const rx = -Math.cos(yawA), rz = Math.sin(yawA);
      const fw = (long ? 0.36 : 0.5) - recoil * 0.06, side = long ? -0.01 : 0.0, upo = (long ? 0.05 : 0.1) + recoil * 0.03;
      addT(wAim, sh.x + rx * side + ux * upo + dx * fw, sh.y + uy * upo + dy * fw, sh.z + rz * side + uz * upo + dz * fw, dx, dy, dz);
    }
    // reload: gun held up in front of the chest, tilted toward the support hand
    if (wRel > 0) {
      const dh = h + 0.45, pr = 0.35;
      const dx = Math.sin(dh) * Math.cos(pr), dy = -Math.sin(pr), dz = Math.cos(dh) * Math.cos(pr);
      addT(wRel * 2, sh.x - rightH.x * 0.1 + fwdH.x * 0.3, sh.y - 0.14, sh.z - rightH.z * 0.1 + fwdH.z * 0.3, dx, dy, dz);
    }
    if (acc <= 0) return;
    S.multiplyScalar(1 / acc); D.multiplyScalar(1 / acc).normalize();

    // right arm -> socket
    const swR = long ? -0.55 * wAim - 0.25 * (1 - wAim) : -0.2;
    this._solveArm(J.rSh, J.rEl, 0.29, 0.32, S, swR, wR, 'r');
    J.rSh.updateMatrixWorld(true);
    this._orientWeaponHand(D, wR);
    wh.updateMatrixWorld(true);
    const sock = wh.getWorldPosition(_ikA);

    // support hand
    const wL = long ? wR : Math.max(wAim, wRel) * (1 - cheer);
    if (wL > 0.01) {
      // gun frame from the socket orientation
      const q = wh.getWorldQuaternion(_q1);
      const gF = _ikF.set(0, 0, 1).applyQuaternion(q), gU = _ikG.set(0, 1, 0).applyQuaternion(q);
      const L = _ikD;
      if (long) { const gf = cur === 'shotgun' ? 0.28 : cur === 'smg' ? 0.12 : 0.15; L.copy(sock).addScaledVector(gF, gf).addScaledVector(gU, cur === 'shotgun' ? 0.0 : -0.06); }
      else { const gR = _ikE.crossVectors(gF, gU); L.copy(sock).addScaledVector(gR, -0.045).addScaledVector(gU, -0.03).addScaledVector(gF, -0.015); }
      if (wRel > 0.01) {
        // magazine beats: out to the pouch on the left hip, back into the magwell, rack/slap
        const mag = _ikE.copy(sock).addScaledVector(gU, -0.13).addScaledVector(gF, cur === 'pistol' ? -0.02 : 0.08);
        J.hips.getWorldPosition(_v3);
        const pouch = _v4.set(_v3.x - rightH.x * 0.17 + fwdH.x * 0.06, _v3.y + 0.05, _v3.z - rightH.z * 0.17 + fwdH.z * 0.06);
        let a, b, f;
        if (cur === 'shotgun') {
          // shell by shell: pouch <-> loading port
          const c = (clamp((rT - 0.08) / 0.8, 0, 1) * 4) % 1;
          if (c < 0.5) { a = mag; b = pouch; f = easeInOut(c / 0.5); } else { a = pouch; b = mag; f = easeInOut((c - 0.5) / 0.5); }
          _v5.copy(a).lerp(b, f);
        } else if (rT < 0.18) { _v5.copy(L).lerp(mag, easeInOut(rT / 0.18)); }
        else if (rT < 0.42) { _v5.copy(mag).lerp(pouch, easeInOut((rT - 0.18) / 0.24)); }
        else if (rT < 0.68) { _v5.copy(pouch).lerp(mag, easeInOut((rT - 0.42) / 0.26)); }
        else if (rT < 0.82) { _v5.copy(mag).lerp(_v3.copy(sock).addScaledVector(gU, 0.07).addScaledVector(gF, -0.03), easeInOut((rT - 0.68) / 0.14)); }
        else { _v3.copy(sock).addScaledVector(gU, 0.07).addScaledVector(gF, -0.03); _v5.copy(_v3).lerp(L, easeInOut((rT - 0.82) / 0.18)); }
        L.lerp(_v5, clamp(wRel * 1.2, 0, 1));
      }
      this._solveArm(J.lSh, J.lEl, 0.29, 0.32, L, long ? 0.35 : 0.25, wL, 'l');
    }
  }

  // Solve shoulder (YXZ euler) + elbow (x) so the hand point reaches `target` (world), blended by w.
  _solveArm(shJ, elJ, a, b, target, swivel, w, side) {
    const chest = shJ.parent;
    const T = _ikT.copy(target);
    chest.worldToLocal(T);
    T.sub(shJ.position);
    let Dd = T.length();
    if (Dd < 1e-4) return;
    const Dc = clamp(Dd, 0.12, a + b - 0.004);
    T.multiplyScalar(Dc / Dd);
    const cosI = clamp((a * a + b * b - Dc * Dc) / (2 * a * b), -1, 1);
    const e = -(Math.PI - Math.acos(cosI));
    const hy0 = -a - b * Math.cos(e), hz0 = -b * Math.sin(e);
    const sz = Math.sin(swivel), cz = Math.cos(swivel);
    const x1 = -hy0 * sz, y1 = hy0 * cz, z1 = hz0;
    const R = Math.hypot(y1, z1);
    const phi = Math.atan2(z1, y1);
    const ac = Math.acos(clamp(T.y / Math.max(R, 1e-6), -1, 1));
    let best = null;
    for (const sgn of [1, -1]) {
      const x = sgn * ac - phi;
      const X = x1, Z = y1 * Math.sin(x) + z1 * Math.cos(x);
      const y = Math.atan2(T.x, T.z) - Math.atan2(X, Z);
      // elbow position in chest space: prefer low, outward elbows, not flipped up/behind
      const ex0 = a * sz, ey = -a * cz * Math.cos(x), ez0 = -a * cz * Math.sin(x);
      const ex = ex0 * Math.cos(y) + ez0 * Math.sin(y);
      const score = -ey + 0.6 * (side === 'r' ? -ex : ex) - 0.4 * Math.abs(wrapAngle(y));
      if (!best || score > best.score) best = { x, y, score };
    }
    const cx = shJ.rotation.x, cy = shJ.rotation.y, czr = shJ.rotation.z;
    shJ.rotation.set(cx + wrapAngle(best.x - cx) * w, cy + wrapAngle(best.y - cy) * w, czr + wrapAngle(swivel - czr) * w);
    elJ.rotation.x = elJ.rotation.x + (e - elJ.rotation.x) * w;
    if (side === 'r') this._ikDebugR = Dd - Dc; else this._ikDebugL = Dd - Dc;
  }

  // point the weapon socket along direction d (world), blended by w
  _orientWeaponHand(d, w) {
    const wh = this.weaponHand;
    if (w < 0.01 || !d) { wh.quaternion.copy(this._whRest); return; }
    wh.parent.updateWorldMatrix(true, false);
    _e1.set(-Math.asin(clamp(d.y, -1, 1)), Math.atan2(d.x, d.z), 0, 'YXZ');
    _q1.setFromEuler(_e1);                               // desired world orientation
    wh.parent.getWorldQuaternion(_q2);
    _q2.invert().multiply(_q1);                          // to parent-local
    wh.quaternion.copy(this._whRest).slerp(_q2, w);
  }

  _footsteps(dt, moveW, ph) {
    if (!this.grounded || this.swimming || this.state !== 'foot' || moveW < 0.3) return;
    // feet plant at sin(ph) = +-1  -> phase crossing multiples of PI offset by PI/2
    const k = Math.floor((ph - Math.PI / 2) / Math.PI);
    if (k !== this._lastStepPhase) {
      this._lastStepPhase = k;
      const vol = 0.18 + 0.25 * smoothstep(2, 8, this.speed);
      this.G.audio?.play?.('step', { position: this.position, volume: vol, pitch: 0.9 + Math.random() * 0.2 });
      if (this.speed > 6.5 && this.G.world?.isBeach?.(this.position.x, this.position.z)) {
        this.puffs.emit(this.position.x, 0.05, this.position.z, 2, 0.6, 0.3, 0.85, 0.78, 0.6, 0.3, 0.6);
      } else if (this.speed > 7.3) {
        this.puffs.emit(this.position.x, 0.05, this.position.z, 1, 0.4, 0.25, 0.72, 0.7, 0.66, 0.25, 0.5);
      }
    }
  }

  // ================================================================ save
  // Saves always hold a street-level point: the door while indoors, the last safe spot on a roof or in the air.
  _savePoint() {
    const W = this.G.world, p = this.position;
    if (W?.space) { const o = W.outdoorPos(p); return { x: o.x, z: o.z, heading: W.space.door?.heading ?? this.heading }; }
    if (p.y < 1.7 && !this.vehicle?.air) return { x: p.x, z: p.z, heading: this.heading };
    return this._safe || W?.spawn || { x: p.x, z: p.z, heading: this.heading };
  }
  serialize() {
    const p = this._savePoint();
    return { x: +p.x.toFixed(2), z: +p.z.toFixed(2), heading: +(p.heading || 0).toFixed(3), health: Math.round(this.health), armor: Math.round(this.armor) };
  }
  deserialize(o) {
    if (!o || typeof o !== 'object') return;
    const W = this.G.world;
    this.G.interiors?.forceExit?.();
    if (this._enter) this._cancelEnter();
    if (this.vehicle) this.exitVehicle(true);
    this.motion = null; this.airPose = null; this._safe = null; this._exit = null; this._stray = 0; this.seatW = 0;
    this.velocity.set(0, 0, 0); this.grounded = true; this.swimming = false; this.climb = null; this.onVehicle = null; this.supportY = 0;
    if (Number.isFinite(o.x) && Number.isFinite(o.z)) {
      this.position.set(W ? W.clampX(o.x) : o.x, 0, W ? W.clampZ(o.z) : o.z);
      const c = W?.collideCircle?.(this.position.x, this.position.z, this.radius);
      if (c) { this.position.x = c.x; this.position.z = c.z; }
    }
    if (Number.isFinite(o.heading)) this.heading = wrapAngle(o.heading);
    if (Number.isFinite(o.health)) this.health = clamp(o.health, 1, 100);
    if (Number.isFinite(o.armor)) this.armor = clamp(o.armor, 0, 100);
    this.alive = true; this.state = 'foot'; this._deathEmitted = false;
  }
}
