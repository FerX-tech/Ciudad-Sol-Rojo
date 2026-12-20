// SOL ROJO — Puerto Palmera. Player: Nico Varela.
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
function drawHibiscus(ctx, x, y, r, rot, petal, center) {
  ctx.save();
  ctx.translate(x, y); ctx.rotate(rot);
  for (let i = 0; i < 5; i++) {
    ctx.save();
    ctx.rotate((i / 5) * TAU);
    ctx.fillStyle = petal;
    ctx.beginPath();
    ctx.ellipse(0, -r * 0.55, r * 0.42, r * 0.6, 0, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = 'rgba(120,20,30,0.35)';
    ctx.lineWidth = Math.max(1, r * 0.06);
    ctx.beginPath(); ctx.moveTo(0, -r * 0.1); ctx.lineTo(0, -r * 0.95); ctx.stroke();
    ctx.restore();
  }
  ctx.fillStyle = center;
  ctx.beginPath(); ctx.arc(0, 0, r * 0.22, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#ffd23a'; ctx.lineWidth = Math.max(1, r * 0.08);
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(r * 0.35, -r * 0.45); ctx.stroke();
  ctx.fillStyle = '#ffe066';
  ctx.beginPath(); ctx.arc(r * 0.37, -r * 0.48, r * 0.08, 0, TAU); ctx.fill();
  ctx.restore();
}
function drawLeaf(ctx, x, y, len, rot, col) {
  ctx.save();
  ctx.translate(x, y); ctx.rotate(rot);
  ctx.fillStyle = col;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(len * 0.35, -len * 0.28, len, 0);
  ctx.quadraticCurveTo(len * 0.35, len * 0.28, 0, 0);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(len * 0.95, 0); ctx.stroke();
  for (let i = 1; i < 6; i++) {
    const t = i / 6;
    ctx.beginPath(); ctx.moveTo(len * t, 0); ctx.lineTo(len * (t + 0.08), -len * 0.1); ctx.moveTo(len * t, 0); ctx.lineTo(len * (t + 0.08), len * 0.1); ctx.stroke();
  }
  ctx.restore();
}

// Open floral shirt: the cylinder seam (u=0/1) is the body's front, so the
// white tee + shirt placket are painted at both horizontal edges.
function makeShirtTexture(teeStrip) {
  return canvasTexture(512, 256, (ctx, w, h) => {
    let s = 7;
    const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#c22a22'); g.addColorStop(1, '#9c1d1a');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 34; i++) drawLeaf(ctx, rnd() * w, rnd() * h, 22 + rnd() * 20, rnd() * TAU, rnd() < 0.5 ? '#1f6b3a' : '#2f8a45');
    for (let i = 0; i < 18; i++) {
      const pal = rnd();
      drawHibiscus(ctx, rnd() * w, rnd() * h, 13 + rnd() * 10, rnd() * TAU, pal < 0.45 ? '#fff1d6' : pal < 0.8 ? '#ff9e6b' : '#ffd0e0', '#b0102a');
    }
    // fabric weave
    ctx.globalAlpha = 0.06; ctx.fillStyle = '#000';
    for (let y = 0; y < h; y += 2) ctx.fillRect(0, y, w, 1);
    ctx.globalAlpha = 1;
    if (teeStrip) {
      const tw = Math.round(w * 0.058);
      const tee = (x0, x1) => {
        const tg = ctx.createLinearGradient(x0, 0, x1, 0);
        tg.addColorStop(0, '#f4f1ea'); tg.addColorStop(1, '#e7e2d8');
        ctx.fillStyle = tg; ctx.fillRect(x0, 0, x1 - x0, h);
      };
      tee(0, tw); tee(w - tw, w);
      // placket edges with buttons
      ctx.fillStyle = '#7d1512';
      ctx.fillRect(tw, 0, 4, h); ctx.fillRect(w - tw - 4, 0, 4, h);
      ctx.fillStyle = '#efe6cf';
      for (let y = 30; y < h; y += 52) { ctx.beginPath(); ctx.arc(w - tw - 10, y, 3.2, 0, TAU); ctx.fill(); }
      // slight shadow inside the shirt
      ctx.fillStyle = 'rgba(0,0,0,0.12)';
      ctx.fillRect(tw - 6, 0, 6, h); ctx.fillRect(w - tw, 0, 6, h);
    }
  });
}
function makeDenimTexture() {
  return canvasTexture(128, 128, (ctx, w, h) => {
    ctx.fillStyle = '#34507c'; ctx.fillRect(0, 0, w, h);
    let s = 3;
    const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    for (let i = 0; i < 1400; i++) {
      const x = rnd() * w, y = rnd() * h;
      ctx.fillStyle = rnd() < 0.5 ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,20,0.12)';
      ctx.fillRect(x, y, 2, 1);
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.05)'; ctx.lineWidth = 1;
    for (let i = -h; i < w; i += 3) { ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i + h, h); ctx.stroke(); }
    // faded knees / thighs (centre of the texture is the front of the leg cylinders)
    const fg = ctx.createRadialGradient(w * 0.0, h * 0.5, 2, w * 0.0, h * 0.5, w * 0.3);
    fg.addColorStop(0, 'rgba(200,220,255,0.22)'); fg.addColorStop(1, 'rgba(200,220,255,0)');
    ctx.fillStyle = fg; ctx.fillRect(0, 0, w, h);
    const fg2 = ctx.createRadialGradient(w, h * 0.5, 2, w, h * 0.5, w * 0.3);
    fg2.addColorStop(0, 'rgba(200,220,255,0.22)'); fg2.addColorStop(1, 'rgba(200,220,255,0)');
    ctx.fillStyle = fg2; ctx.fillRect(0, 0, w, h);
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
    this.name = 'Nico Varela';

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
      skin: M({ color: 0xc8895f, roughness: 0.65 }),
      face: M({ map: makeFaceTexture(), roughness: 0.65 }),
      hair: M({ map: makeHairTexture(), color: 0xffffff, roughness: 0.55 }),
      shirt: M({ map: makeShirtTexture(true), roughness: 0.75 }),
      sleeve: M({ map: makeShirtTexture(false), roughness: 0.75 }),
      tee: M({ color: 0xf0ede6, roughness: 0.85 }),
      jeans: M({ map: makeDenimTexture(), roughness: 0.9 }),
      belt: M({ color: 0x2b1b12, roughness: 0.5 }),
      buckle: M({ color: 0xd8b25a, roughness: 0.3, metalness: 0.8 }),
      shoe: M({ map: makeSneakerTexture(), roughness: 0.6 }),
      sole: M({ color: 0xe8e4da, roughness: 0.9 }),
      gold: M({ color: 0xe8c063, roughness: 0.25, metalness: 0.9 }),
      watch: M({ color: 0x222222, roughness: 0.4, metalness: 0.6 }),
      dark: M({ color: 0x15100c, roughness: 0.6 }),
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
    model.name = 'nico';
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
    // seat
    add(hips, sphLo, mats.jeans, 0.065, -0.06, -0.05, 0, 0, 0, 0.09, 0.09, 0.08);
    add(hips, sphLo, mats.jeans, -0.065, -0.06, -0.05, 0, 0, 0, 0.09, 0.09, 0.08);

    // ---------- spine (belly) + chest
    const spine = J.spine = grp(hips, 0, 0.08, 0, 'YXZ');
    // untucked shirt hem flares a little over the belt
    add(spine, new THREE.CylinderGeometry(0.175, 0.182, 0.24, 16, 2, true), mats.shirt, 0, 0.09, 0.0, 0, 0, 0, 1, 1, 0.7);
    add(spine, new THREE.CylinderGeometry(0.17, 0.17, 0.02, 16, 1), mats.tee, 0, -0.025, 0, 0, 0, 0, 0.98, 1, 0.68);
    const chest = J.chest = grp(spine, 0, 0.2, 0, 'YXZ');
    const torsoGeo = new THREE.CylinderGeometry(0.205, 0.178, 0.29, 16, 3, false);
    // shape the chest: slightly broader at pecs, flatter back
    {
      const p = torsoGeo.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
        const t = (y + 0.145) / 0.29;
        let zz = z * 0.66;
        if (z > 0) zz *= 1 + 0.16 * Math.sin(t * Math.PI) ; // pecs
        const xx = x * (1 + 0.05 * t);
        p.setXYZ(i, xx, y, zz);
      }
      torsoGeo.computeVertexNormals();
    }
    add(chest, torsoGeo, mats.shirt, 0, 0.14, 0);
    // shoulders yoke (rounded top)
    add(chest, sph, mats.shirt, 0, 0.27, 0, 0, 0, 0, 0.2, 0.06, 0.13);
    // open collar lapels
    const collar = new THREE.TorusGeometry(0.1, 0.02, 6, 18, Math.PI * 1.45);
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
    const armGeoSleeve = new THREE.CylinderGeometry(0.068, 0.062, 0.16, 12, 1);
    const armGeoUpper = new THREE.CapsuleGeometry(0.045, 0.17, 4, 10);
    const armGeoFore = new THREE.CapsuleGeometry(0.04, 0.19, 4, 10);
    const handGeo = new THREE.BoxGeometry(1, 1, 1);
    const buildArm = (side) => {
      // side: +1 = left (+X), -1 = right (-X)
      const sh = grp(chest, side * 0.205, 0.215, -0.005, 'YXZ');
      add(sh, sph, mats.sleeve, side * 0.005, -0.01, 0, 0, 0, 0, 0.074, 0.07, 0.072);
      add(sh, armGeoSleeve, mats.sleeve, 0, -0.08, 0);
      add(sh, armGeoUpper, mats.skin, 0, -0.17, 0);
      const el = grp(sh, 0, -0.29, 0, 'YXZ');
      add(el, sphLo, mats.skin, 0, 0, 0, 0, 0, 0, 0.043, 0.043, 0.043);
      add(el, armGeoFore, mats.skin, 0, -0.13, 0.0);
      const wr = grp(el, 0, -0.265, 0, 'YXZ');
      // palm/fist + fingers + thumb
      add(wr, handGeo, mats.skin, 0, -0.045, 0.005, 0, 0, 0, 0.042, 0.085, 0.078);
      add(wr, handGeo, mats.skin, 0, -0.092, 0.012, 0.35, 0, 0, 0.04, 0.03, 0.07);
      add(wr, handGeo, mats.skin, -side * 0.0, -0.04, 0.045, 0.4, 0, 0, 0.022, 0.05, 0.022);
      if (side > 0) {
        // watch on the left wrist
        add(wr, new THREE.CylinderGeometry(0.044, 0.044, 0.025, 12), mats.watch, 0, 0.005, 0);
        add(wr, new THREE.CylinderGeometry(0.018, 0.018, 0.01, 12), mats.gold, side * 0.044, 0.005, 0, 0, 0, Math.PI / 2);
      }
      return { sh, el, wr };
    };
    const L = buildArm(1), R = buildArm(-1);
    J.lSh = L.sh; J.lEl = L.el; J.lWr = L.wr;
    J.rSh = R.sh; J.rEl = R.el; J.rWr = R.wr;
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

  // Night lift + view-space rim light (so Nico reads against dark streets) and a dithered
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
      m.customProgramCacheKey = () => 'nico-hero-1';
      m.needsUpdate = true;
    });
    // shadows: only the big body parts cast (hands, shoes, face details, jewellery don't)
    let casters = 0;
    this.model.traverse((o) => {
      if (!o.isMesh) return;
      if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
      const r = o.geometry.boundingSphere?.radius || 0;
      const small = ['lWr', 'rWr', 'lAn', 'rAn', 'neck'].some((k) => this.J[k] === o.parent);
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
    if (!this._deathEmitted) {
      this._deathEmitted = true;
      this.G.events.emit('player:died', { source, position: this.position.clone() });
    }
  }

  respawn(x, z) {
    if (this.vehicle) this.exitVehicle(true);
    this._enter = null; this._exit = null;
    this._attachModelToSelf();
    this.position.set(x, 0, z);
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
    const s = v.seat || v.seatOffset || v.driverSeat;
    if (s) return out.set(s.x, s.y ?? 0.45, s.z ?? 0);
    const w = v.width || 1.9, l = v.length || 4.4;
    if (v.type === 'bike') return out.set(0, 0.75, -0.15);
    const big = v.type === 'truck' || v.type === 'van';
    return out.set(w * 0.21, big ? 0.85 : 0.42, big ? l * 0.22 : -l * 0.04);
  }
  _doorLocal(v, out) {
    this._seatLocal(v, out);
    const w = v.width || 1.9;
    out.x = w / 2 + 0.5; out.y = 0;
    return out;
  }

  enterVehicle(v) {
    if (!v || this.vehicle || this._enter || !this.alive || v.wrecked) return false;
    if (v.driver === 'player') return false;
    const hadDriver = v.driver === 'ai' || v.driver === 'police';
    const door = this._doorLocal(v, new THREE.Vector3());
    // the AI brakes and waits; the driver is pulled out when Nico opens the door
    if (hadDriver) v.stopRequested = true;
    this.setAiming(false);
    this._exitQueued = false;
    this._enter = { v, t: 0, stage: 'walk', door, sitFrom: new THREE.Vector3(), sitT: 0, hadDriver, ejected: false };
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
    if (!E) return;
    if (E.stage === 'sit') this._attachModelToSelf();
    if (E.hadDriver && !E.ejected && E.v && (E.v.driver === 'ai' || E.v.driver === 'police')) E.v.stopRequested = false;
    this._enter = null;
    this._exitQueued = false;
    if (this.state === 'entering') this.state = this.alive ? 'foot' : 'dead';
  }

  _attachModelToSelf() {
    if (this.model.parent !== this.object) {
      this.model.parent?.remove(this.model);
      this.object.add(this.model);
    }
    this.model.position.set(0, 0, 0);
    this.model.rotation.set(0, 0, 0);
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
        E.stage = 'open'; E.t = 0;
        this.G.audio?.play?.('door', { position: this.position });
        this._carjackDriver(E);
      } else {
        const sp = Math.min(RUN * 0.8, d / dt);
        this.velocity.x = dx / d * sp; this.velocity.z = dz / d * sp;
        this.position.x += this.velocity.x * dt; this.position.z += this.velocity.z * dt;
        this.heading = wrapAngle(dampAngle(this.heading, Math.atan2(dx, dz), 14, dt));
        this.speed = Math.min(RUN * 0.8, d / Math.max(dt, 1e-3));
      }
    }
    if (E.stage === 'open') {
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
      const k = easeInOut(clamp(E.t / 0.38, 0, 1));
      const seat = this._seatLocal(v, _v2);
      this.model.position.set(
        lerp(E.sitFrom.x, seat.x, k),
        lerp(E.sitFrom.y, seat.y - SEAT_BUTT, k) + Math.sin(k * Math.PI) * 0.1,
        lerp(E.sitFrom.z, seat.z, k));
      this.model.rotation.set(0, lerp(E.sitYaw, 0, k), 0);
      this.seatW = Math.max(this.seatW, k);
      this.position.copy(v.position); this.position.y = 0;
      if (E.t >= 0.38) this._finishEnter(v);
    }
  }

  _finishEnter(v) {
    this._enter = null;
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

  exitVehicle(force = false, bail = false) {
    const v = this.vehicle;
    if (!v) return false;
    this._exitPending = 0; this._exitQueued = false;
    if (v.stopRequested && v.driver === 'player') v.stopRequested = false;
    const spd = Math.abs(v.speed || 0);
    v.object?.updateMatrixWorld?.();
    // seat world position (for the slide-out transition)
    const seatW = v.object ? v.object.localToWorld(this._seatLocal(v, new THREE.Vector3())) : v.position.clone();
    // candidate exit points: left door, right door, behind, front, roof-level fallback
    const w = v.width || 1.9, l = v.length || 4.4;
    const cands = [[w / 2 + 0.75, 0], [-(w / 2 + 0.75), 0], [0, -(l / 2 + 0.9)], [0, l / 2 + 0.9], [w / 2 + 1.6, 0], [-(w / 2 + 1.6), 0]];
    let best = null;
    const h = v.heading || 0, ch = Math.cos(h), sh = Math.sin(h);
    for (const [lx, lz] of cands) {
      const x = v.position.x + lx * ch + lz * sh;
      const z = v.position.z - lx * sh + lz * ch;
      const c = this.G.world?.collideCircle?.(x, z, this.radius);
      const moved = c ? Math.hypot(c.x - x, c.z - z) : 0;
      const water = this.G.world?.isWater?.(x, z);
      if (moved < 0.05 && !water && !this._insideOtherVehicle(x, z, v)) { best = { x, z }; break; }
      if (!best && c) best = { x: c.x, z: c.z, bad: true };
    }
    if (!best || best.bad) {
      const x = v.position.x + (w / 2 + 0.75) * ch, z = v.position.z - (w / 2 + 0.75) * sh;
      const c = this.G.world?.collideCircle?.(x, z, this.radius);
      best = c ? { x: c.x, z: c.z } : { x, z };
    }
    if (v.driver === 'player') v.driver = null;
    this.vehicle = null;
    this.G.state.mode = 'foot';
    this._attachModelToSelf();
    this.position.set(best.x, 0, best.z);
    this.heading = h;
    this.object.rotation.set(0, h, 0);
    this.velocity.set(0, 0, 0);
    // slide-out offset (world delta from the standing spot to the seat)
    this._exit = { t: 0, from: new THREE.Vector3(seatW.x - best.x, (seatW.y - SEAT_BUTT) - 0, seatW.z - best.z) };
    this.seatW = 1;
    this.state = this.alive ? 'exiting' : 'dead';
    this.G.audio?.play?.('door', { position: this.position });
    if (!force && (spd > 9 || (bail && spd > 3)) && this.alive) {
      // bail out of a moving car
      const fx = Math.sin(h), fz = Math.cos(h);
      this.velocity.set(fx * spd * 0.45 + ch * 3, 2.5, fz * spd * 0.45 - sh * 3);
      this._exit = null; this.seatW = 0; this.state = 'foot';
      this.grounded = false;
      this.hitT = 0;
      this.damage(Math.min(30, Math.max(0, spd - 3) * 0.9), { type: 'fall' });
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
    const canControl = phase === 'playing' && this.alive && !uiOpen;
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
    U.uRim.value.setRGB(0.32 + 0.25 * dusk, 0.42, 0.78 - 0.2 * dusk).multiplyScalar(0.3 * nf + 0.03);
  }

  // Keeps the root following the car; called again by the camera after vehicles moved.
  syncToVehicle() {
    const v = this.vehicle;
    if (!v || !v.position) return;
    this.position.set(v.position.x, 0, v.position.z);
    this.heading = wrapAngle(v.heading || 0);
    this.object.rotation.y = this.heading;
  }

  _updateInCar(dt, canControl) {
    const v = this.vehicle;
    if (!v || !v.object || v.wrecked && v.exploded) { this.exitVehicle(true); return; }
    this.syncToVehicle();
    this.speed = Math.abs(v.speed || 0);
    this.velocity.copy(v.velocity || _v1.set(0, 0, 0));
    this.seatW = 1;
    if (this.model.parent !== v.object) { v.object.add(this.model); }
    const seat = this._seatLocal(v, _v2);
    this.model.position.set(seat.x, seat.y - SEAT_BUTT, seat.z);
    this.model.rotation.set(0, 0, 0);
    const input = this.G.input;
    if (this._exitQueued) { this._exitQueued = false; if (canControl) { this.exitVehicle(); return; } }
    const spd = Math.abs(v.speed || 0);
    if (canControl && input?.action?.('enter')) {
      if (this._exitPending > 0) { this.exitVehicle(false, true); return; }      // second tap: jump out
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
    const sprintHeld = canControl && input.held?.('sprint');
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
    const c = world?.collideCircle?.(px, pz, this.radius, feet + 0.45);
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
        if (!n || !n.alive || !n.position) continue;
        const dx = px - n.position.x, dz = pz - n.position.z;
        const rr = this.radius + (n.radius || 0.35);
        const d2 = dx * dx + dz * dz;
        if (d2 < rr * rr && d2 > 1e-6) { const d = Math.sqrt(d2), push = (rr - d) * 0.5; px += dx / d * push; pz += dz / d * push; }
      }
    }
    px = clamp(px, -598, 598); pz = clamp(pz, -598, 598);
    this.position.x = px; this.position.z = pz;

    // ---------- ground / water
    const water = world?.isWater?.(px, pz);
    let groundY = world?.groundHeight?.(px, pz) ?? 0;
    if (!water) groundY = Math.max(groundY, this._lowColliderTop(px, pz, feet));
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
        this.swimming = false;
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
        if (px > 585 || Math.abs(pz) > 590 || px < -590) {
          const b = world?.places?.beach || { x: 432, z: 150 };
          this.G.hud?.notify?.('La corriente te arrastra de vuelta a la orilla', 2600);
          this.respawnKeep(b.x, b.z);
        }
      }
    }
    if (!this.swimming) {
      this.velocity.y -= GRAVITY * dt;
      this.position.y += this.velocity.y * dt;
      if (this.position.y <= groundY) {
        if (!this.grounded) {
          const impact = -this.velocity.y;
          if (impact > 3) {
            this.land = clamp(impact / 12, 0.25, 1);
            this.G.audio?.play?.('step', { position: this.position, volume: 0.6 });
            this.puffs.emit(px, groundY + 0.05, pz, 6, 1.6, 0.5, 0.78, 0.72, 0.62, 0.4, 0.7);
          }
          if (impact > 16 && alive) this.damage((impact - 16) * 6, { type: 'fall' });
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
    this._finishOnFoot(dt, canControl);
  }

  _finishOnFoot(dt, canControl) {
    const G = this.G, input = G.input;
    // ---------- vehicle enter
    if (canControl && this.state === 'foot' && !this.swimming && !this.climb) {
      const near = G.vehicles?.nearest?.(this.position, 3.5, (v) => !v.wrecked && v.driver !== 'player') || null;
      this.nearVehicle = near;
      this._helpCooldown -= dt;
      if (near && near !== this._helpVeh && this._helpCooldown <= 0) {
        this._helpVeh = near; this._helpCooldown = 6;
        G.hud?.help?.(near.driver === 'ai' || near.driver === 'police' ? 'Pulsa F para sacar al conductor y robar el vehículo' : 'Pulsa F para entrar al vehículo', 2500);
      }
      if (!near) this._helpVeh = null;
      if (near && input.action('enter')) this.enterVehicle(near);
    } else this.nearVehicle = null;
  }

  _combatOwnsMelee() {
    // The combat module is expected to call playAnim('punch'); if it's a stub
    // (no hitscan/melee implementation) the player punches on its own.
    const c = this.G.combat;
    return !!(c && (c.hitscan || c.melee || c.fire));
  }

  respawnKeep(x, z) {
    this.position.set(x, 0, z); this.velocity.set(0, 0, 0);
    this.swimming = false; this.grounded = true;
    this.G.cameraRig?.snapBehind?.();
  }

  _lowColliderTop(x, z, feet) {
    const W = this.G.world;
    if (!W || !W._cellsAround) return 0;
    let top = 0;
    const r = this.radius * 0.7;
    try {
      W._cellsAround(x, z, r, (c) => {
        if (c.h > feet + 0.45 || c.h > 1.6) return;
        if (x + r < c.minX || x - r > c.maxX || z + r < c.minZ || z - r > c.maxZ) return;
        if (c.h > top) top = c.h;
      });
    } catch (e) { return 0; }
    return top;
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
      if (!v || !v.position || v === this.vehicle || v.type === 'bike' || v.sinking) continue;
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
          if (rel < 0.5 || rel > 1.75 || c.h > 1.6) return;      // taller tops aren't walkable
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
      tx = px + fx * d; tz = pz + fz * d; ty = W?.groundHeight?.(tx, tz) ?? 0;
      const c = W?.collideCircle?.(tx, tz, this.radius, ty + 0.45);
      if (c && (Math.hypot(c.x - tx, c.z - tz) > 0.05 || W?.isWater?.(tx, tz))) vault = false; else vault = true;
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
      if (this.position.y > top - 0.4) continue;           // on (or above) the roof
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
      mix('sx', bike ? 0.3 : -0.12); mix('sy', 0); mix('cx', 0.04); mix('cy', -steer * 0.08);
      mix('lsx', bike ? -1.1 : -0.95 + steer * 0.25); mix('rsx', bike ? -1.1 : -0.95 - steer * 0.25);
      mix('lsy', -0.3); mix('rsy', 0.3);
      mix('lsz', 0.22); mix('rsz', -0.22);
      mix('lex', bike ? -0.4 : -0.85); mix('rex', bike ? -0.4 : -0.85);
      mix('hdx', 0.08); mix('hdy', -steer * 0.35 + (this._lookBackHead || 0));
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
  serialize() {
    const p = this.position;
    return { x: +p.x.toFixed(2), z: +p.z.toFixed(2), heading: +this.heading.toFixed(3), health: Math.round(this.health), armor: Math.round(this.armor) };
  }
  deserialize(o) {
    if (!o || typeof o !== 'object') return;
    if (this.vehicle) this.exitVehicle(true);
    if (Number.isFinite(o.x) && Number.isFinite(o.z)) {
      this.position.set(clamp(o.x, -598, 598), 0, clamp(o.z, -598, 598));
      const c = this.G.world?.collideCircle?.(this.position.x, this.position.z, this.radius);
      if (c) { this.position.x = c.x; this.position.z = c.z; }
    }
    if (Number.isFinite(o.heading)) this.heading = wrapAngle(o.heading);
    if (Number.isFinite(o.health)) this.health = clamp(o.health, 1, 100);
    if (Number.isFinite(o.armor)) this.armor = clamp(o.armor, 0, 100);
    this.alive = true; this.state = 'foot'; this._deathEmitted = false;
  }
}
