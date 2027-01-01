// SOL ROJO — Puerto Palmera. G.gfx: graphics quality tiers, budgets, reflection registry, post-processing chain, weather.
// Contract: DESIGN-V2.md, section 9.
//
// Post chain (high quality only). The scene is drawn once into an MSAA half-float target with a depth texture; every effect
// after that is a full-screen triangle that reads colour and depth:
//   half-res ambient occlusion + 2 blurs · quarter-res sun shafts (3, only when the sun is low and in view) ·
//   bloom pyramid (5 down, 4 up) · one full-res composite (sharpen, wet streets, sun haze, bloom, tone curve, grading by hour, dither).
// Wet streets: caps.ssr = steps of the mirrored ray through the depth of the picture (0 on medium: only the smeared lights).
// world._makePost stays as the fallback chain: it is used when a shader fails to compile or a pass throws.
// Low quality has no post chain at all. Rain is a plain transparent mesh and works in both tiers.
//
// For other modules
//   gfx.caps            what this tier may do. ao / shafts / interiorMapping go false while G.renderScale is at its minimum
//                       (event 'gfx:caps' { caps }), so read them every time instead of copying them.
//   gfx.grade           written by world.update every frame (day / night / indoors), read here.
//   gfx.weather         { kind: 'clear' | 'haze' | 'shower', rain, wet, haze } all 0..1. Event 'weather' { kind, prev }.
//   gfx.setWeather(kind, { seconds, instant })   · gfx.weatherLock = true keeps the sky clear (missions set and clear it)
//   gfx.look            tuning of the picture, safe to change live from the console.
import * as THREE from 'three';
import { makeRng, clamp, lerp, smoothstep } from './util.js';

// budgets per tier: draw calls / triangles are for the whole frame outdoors (shadow and post passes included)
export const TIERS = {
  low: { post: false, msaa: 0, maxPixelRatio: 1, shadows: false, ao: false, shafts: false, interiorMapping: false, detailNormals: false,
    cabinMirror: 'env', carLod: 0, // the player's own car still uses the near model while the interior view is on
    interiorLights: 2, calls: 260, tris: 350e3 },
  high: { post: true, msaa: 4, ssr: 15, maxPixelRatio: 1.25, shadows: true, ao: true, shafts: true, interiorMapping: true, detailNormals: true,
    cabinMirror: 'env', carLod: 8, interiorLights: 4, calls: 400, tris: 700e3 },
};
TIERS.medium = { ...TIERS.high, msaa: 0, ssr: 0, ao: false, shafts: false, interiorMapping: false, calls: 340, tris: 560e3 };
TIERS.max = { ...TIERS.high, msaa: 8, ssr: 26, maxPixelRatio: 2, calls: 560, tris: 1100e3 };
const SCALABLE = ['ao', 'shafts', 'interiorMapping']; // switched off first when the machine cannot keep up

// Looks by hour: tint of shadows / highlights (multipliers around 1), contrast around middle grey, saturation, exposure factor,
// cla = local contrast against the blurred brightness of the surroundings, and fill =
// how much the dark parts of the picture are opened (0 = as rendered). Fill follows the local brightness, like an eye that
// adapts to the shade: streets stay readable at night while lamps, neon and sky keep their level.
const LOOKS = {
  day: { sh: [0.97, 0.99, 1.045], hi: [1.045, 1.01, 0.94], con: 1.15, sat: 1.04, fill: 0.7, exp: 1.08, cla: 0.16 },
  sunset: { sh: [0.97, 0.93, 1.13], hi: [1.07, 0.99, 0.90], con: 1.08, sat: 1.0, fill: 1.8, exp: 1.06, cla: 0.12 },
  night: { sh: [1.01, 1.0, 0.99], hi: [1.04, 1.0, 0.96], con: 1.13, sat: 0.96, fill: 2.5, exp: 1.03, cla: 0.06 },
  indoors: { sh: [0.99, 0.98, 1.03], hi: [1.03, 1.0, 0.96], con: 1.06, sat: 1.0, fill: 0.6, exp: 1.05, cla: 0.08 },
  rain: { sh: [0.96, 1.0, 1.05], hi: [0.98, 1.0, 1.01], con: 1.03, sat: 0.9, fill: 1.5, exp: 1.05, cla: 0.14 },
};

export class Gfx {
  constructor(G) {
    this.G = G;
    this.tier = G.settings.quality === 'low' ? 'low' : TIERS[G.level] ? G.level : 'high';
    this.caps = { ...TIERS[this.tier] }; if (this.caps.post && G.q && !G.q.effects) this.caps.ao = this.caps.shafts = false;   // what the other modules ask: G.gfx.caps.interiorMapping, ...
    this.envMats = [];                     // [material, factor] that follow the shared sky reflection map
    this.envMap = null;
    // Grading of the current frame, written by world.update (day / night / interiors) and read by the post chain. A chain
    // made here reads it in render(); world's fallback chain gets it through world._applyGrade.
    this.grade = { bloom: 0.14, threshold: 1.25, radius: 0.4, sat: 1.16, vig: 0.26, night: 0, sunset: 0, indoors: false };
    // Weather: written only here, read by world.update -> world.U.uWet / uRain and fog. All 0..1.
    // The rain itself (streaks, splashes) is drawn by gfx.js; wet ground is a shader in world.js (package FACHADAS).
    this.weather = { kind: 'clear', rain: 0, wet: 0, haze: 0 };
    this.weatherLock = false;
    this.look = { ao: 1.0, aoRadius: 1.5, shafts: 1.0, scatter: 1.0, bloom: 1.0, fill: 1.0, sharpen: 0.35, wet: 1.0, overcast: true, clouds: 1, flare: 1, cones: 1, blur: 1, mist: 1, contact: 0.8, eye: 1, dof: 1, grain: 1, debug: 0 }; // debug: 1 occlusion, 2 bloom, 3 shafts
    this.chain = null; this.worldPost = null;
    this._wx = { rng: makeRng(0x5017), next: 0, end: 0, lastT: null, sky: 0, scripted: false };
    this._ov = new Map(); this._rel = new THREE.Vector3(); this._camPrev = null; this._cover = 0; this._coverT = 0;
    this._splashT = 0;
  }

  async init() {
    const G = this.G;
    this._scheduleWeather(420);
    this._makeRain(); if (this.caps.post) this._makeCones();
    if (this.caps.post) this._startChain();
    G.events.on('renderscale', () => this._scaleCaps());
  }

  // cones of lit air under the street lamps nearest to the eye: one draw call, at night only
  _makeCones() {
    const g = new THREE.CylinderGeometry(0.22, 3.1, 1, 14, 1, true); g.translate(0, -0.5, 0); const n = this.N_CONES = this.caps.ao ? 34 : 18;
    const m = this.coneMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uK: { value: 0 } },
      vertexShader: 'varying float vY, vF; varying vec3 vC; void main(){ vY = -position.y; vC = instanceColor; vec4 w = instanceMatrix * vec4(position, 1.0); vec3 n = normalize(vec3(position.x, 0.0, position.z)), e = normalize(cameraPosition - w.xyz); vF = pow(abs(dot(n, normalize(vec3(e.x, 0.0, e.z) + 1e-5))), 3.2); float d = distance(cameraPosition, w.xyz); vF *= smoothstep(3.0, 9.0, d) * (1.0 - smoothstep(70.0, 105.0, d)); gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: 'varying float vY, vF; varying vec3 vC; uniform float uK; void main(){ gl_FragColor = vec4(vC * uK * vF * pow(1.0 - vY, 2.3) * smoothstep(0.0, 0.03, vY), 1.0); }' });
    const I = this.cones = new THREE.InstancedMesh(g, m, n); I.frustumCulled = false; I.renderOrder = 4; I.setColorAt(0, new THREE.Color('#fff')); I.count = 0; I.visible = false; this.G.scene.add(I); this._coneT = 0;
  }
  _updateCones(dt) {
    const I = this.cones; if (!I) return; const G = this.G, W = G.world, nf = W.space ? 0 : W.nightFactor || 0, k = nf * 0.15 * (1 + this.weather.haze * 0.7 + this.weather.rain * 0.4) * this.look.cones; this.coneMat.uniforms.uK.value = k; I.visible = k > 0.008; if (!I.visible || (this._coneT -= dt) > 0) return; this._coneT = 0.4;
    const c = G.camera.position, L = []; for (const l of W.lamps) { if (l.small || l.big || l.size || l.y < 5) continue; const d = (l.x - c.x) ** 2 + (l.z - c.z) ** 2; if (d < 11000) L.push([d, l]); } L.sort((a, b) => a[0] - b[0]);
    const M = new THREE.Matrix4(), C = new THREE.Color(); let n = 0; for (const [, l] of L) { if (n >= this.N_CONES) break; if (l.off || l.broken || l.dead) continue; M.makeScale(1, l.y - 0.1, 1).setPosition(l.x, l.y - 0.12, l.z); I.setMatrixAt(n, M); I.setColorAt(n, C.set(l.col || '#ffd9a0')); n++; }
    I.count = n; I.instanceMatrix.needsUpdate = true; if (I.instanceColor) I.instanceColor.needsUpdate = true;
  }

  // ------------------------------------------------------------------------- reflections
  // MeshStandard / MeshPhysical materials of any module that should reflect the sky and the city lights.
  // vehicles.js renders the shared map and calls setEnv when it changes; k scales the reflection strength.
  registerEnvMaterial(mat, k = 1) {
    this.envMats.push([mat, k]);
    if (this.envMap) { mat.envMap = this.envMap; mat.needsUpdate = true; }
    return mat;
  }
  setEnv(tex, intensity = 1) {
    if (tex) this.envMap = tex;
    for (const [m, k] of this.envMats) {
      if (!m.envMap && this.envMap) m.needsUpdate = true;
      m.envMap = this.envMap; m.envMapIntensity = intensity * k;
    }
  }

  // true while the last rendered frame is within the tier's budget (tests and debug overlays)
  budget() {
    const r = this.G.renderer.info.render;
    return { calls: r.calls, tris: r.triangles, maxCalls: this.caps.calls, maxTris: this.caps.tris, ok: r.calls <= this.caps.calls && r.triangles <= this.caps.tris };
  }

  // ------------------------------------------------------------------------- chain start, fallback and scaling
  _startChain() {
    const G = this.G;
    this.worldPost = G.post;
    try {
      const chain = new PostChain(this);
      const err = chain.selfTest();
      if (err) { chain.dispose(); throw new Error(err); }
      this.chain = chain;
      G.post = {
        render: () => { try { chain.render(); } catch (e) { this._fallback(e); G.post?.render ? G.post.render() : G.renderer.render(G.scene, G.camera); } },
        setSize: (w, h) => chain.setSize(w, h),
        compile: () => chain.compile(),
      };
      try { G.world?._composer?.dispose?.(); } catch (e) { /* only frees the memory of the unused chain; three re-creates it on use */ }
    } catch (e) { this._fallback(e); }
  }
  _fallback(e) {
    console.warn('[gfx] post chain off, using the built-in one:', e?.message || e);
    try { this.chain?.dispose(); } catch (err) { /* already broken */ }
    const G = this.G;
    this.chain = null; this.caps.ao = this.caps.shafts = false;
    G.renderer.setRenderTarget(null); G.renderer.autoClear = true; G.renderer.info.autoReset = true;
    G.post = this.worldPost;
    this.worldPost?.setSize?.(innerWidth, innerHeight);
    G.events.emit('gfx:caps', { caps: this.caps });
  }
  // the adaptive resolution (main.js) has reached its floor: drop the expensive effects until it has clearly recovered
  _scaleCaps() {
    const G = this.G, T = TIERS[this.tier];
    if (!T.post) return;
    const max = G.q?.pr ?? 1.5, min = G.q?.prMin ?? 0.75, s = G.renderScale;
    if (min >= max) return;
    const off = s <= min + 0.005 ? true : s >= Math.min(max, min + 0.2) - 0.005 ? false : !!this.reduced;
    if (off === !!this.reduced) return;
    this.reduced = off;
    for (const k of SCALABLE) this.caps[k] = off ? false : T[k] && (k === 'interiorMapping' || G.q?.effects !== false);
    if (!this.chain) this.caps.ao = this.caps.shafts = false;
    G.events.emit('gfx:caps', { caps: this.caps });
  }

  // ------------------------------------------------------------------------- weather
  // kind: 'clear' | 'haze' | 'shower'. seconds = how long it lasts before it clears by itself (game time).
  setWeather(kind, { seconds = 90, instant = false } = {}) {
    const w = this.weather, prev = w.kind;
    w.kind = kind; this._wx.end = kind === 'clear' ? 0 : this.G.time.t + seconds;
    if (kind === 'clear') this._scheduleWeather();
    if (instant) { this._wx.sky = kind === 'shower' ? 1 : 0; w.rain = kind === 'shower' ? 1 : 0; w.wet = kind === 'shower' ? 1 : 0; w.haze = kind === 'haze' ? 0.4 : kind === 'shower' ? 0.6 : 0; }
    if (prev !== kind) this.G.events.emit('weather', { kind, prev });
  }
  _scheduleWeather(first) { const r = this._wx.rng; this._wx.next = this.G.time.t + (first ?? r.range(420, 840)); }
  // cutscenes, scripted sequences and the opening always play in clear weather
  _scripted() {
    const G = this.G, M = G.missions;
    return this.weatherLock || G.state.phase === 'cutscene' || G.state.phase === 'title' || !!G.intro?.active || !!M?.cut || !!M?._seq;
  }
  _updateWeather() {
    const G = this.G, w = this.weather, X = this._wx, t = G.time.t;
    let dt = X.lastT === null ? 0 : t - X.lastT; X.lastT = t;
    const scripted = this._scripted();
    if (scripted && (w.kind !== 'clear')) this.setWeather('clear');
    if (scripted && dt <= 0) dt = G.time.realDt || 0;
    if (dt <= 0) return;
    dt = Math.min(dt, 1);
    if (!scripted) {
      if (w.kind === 'clear' && t >= X.next) {
        // a shower never starts in the middle of a story mission; haze belongs to the morning and the late afternoon
        if (G.missions?.run) X.next = t + 60;
        else { const h = G.time.hour, hazy = (h > 5.5 && h < 9.5) || (h > 16 && h < 19.5); this.setWeather(X.rng() < (hazy ? 0.55 : 0.2) ? 'haze' : 'shower', { seconds: X.rng.range(75, 120) }); }
      } else if (w.kind !== 'clear' && t >= X.end) this.setWeather('clear');
    }
    const sh = w.kind === 'shower', go = (v, to, up, dn) => { const d = to - v, s = dt / (d > 0 ? up : dn); return Math.abs(d) <= s ? to : v + Math.sign(d) * s; };
    const fast = scripted ? 0.12 : 1;
    X.sky = go(X.sky, sh ? 1 : 0, 9, 14 * fast);                       // clouds close in first ...
    w.rain = go(w.rain, sh && X.sky > 0.6 ? 1 : 0, 5, 7 * fast);       // ... then it rains
    w.haze = go(w.haze, sh ? 0.6 : w.kind === 'haze' ? 0.4 : 0, 16, 18 * fast);
    w.wet = go(w.wet, w.rain > 0.3 ? 1 : 0, 9, 80);                    // streets dry slowly
  }

  // A shower dims the sun and greys the sky. world.update writes these values every sim step; the last value written here
  // is remembered, so a value that nobody rewrote (pause) is never dimmed twice.
  _dim(key, get, set, f) {
    let r = this._ov.get(key); const cur = get();
    if (!r) this._ov.set(key, r = { base: 0, out: NaN });
    if (cur !== r.out) r.base = cur;
    r.out = f(r.base); set(r.out);
  }
  _dimColor(key, c, target, k, scale = 1) {
    if (!c) return;
    let r = this._ov.get(key);
    if (!r) this._ov.set(key, r = { base: new THREE.Color(), out: new THREE.Color(-1, -1, -1) });
    if (!c.equals(r.out)) r.base.copy(c);
    c.copy(r.base);
    if (target) { const l = c.r * 0.2126 + c.g * 0.7152 + c.b * 0.0722; _c1.copy(target).multiplyScalar(l); c.lerp(_c1, k); }
    c.multiplyScalar(scale);
    r.out.copy(c);
  }
  _overcast() {
    // the low tier has no shadow fill and its tone curve crushes the darks: a little more ambient light at night and in the rain
    const W = this.G.world, low = this.tier === 'low' && !W?.space, lift = low ? 1 + 0.9 * (W?.nightFactor || 0) + 0.7 * this._wx.sky * (1 - (W?.nightFactor || 0)) : 1;
    const k = this.look.overcast && !W?.space ? this._wx.sky : 0;
    if (!W || W.space || (k <= 0 && lift <= 1 && !this._ovOn)) return;
    this._ovOn = k > 0 || lift > 1;
    if (W.sun) this._dim('sunI', () => W.sun.intensity, (v) => { W.sun.intensity = v; }, (v) => v * (1 - 0.86 * k));
    if (W.hemi) { this._dim('hemiI', () => W.hemi.intensity, (v) => { W.hemi.intensity = v; }, (v) => v * (1 + 0.25 * k) * lift); this._dimColor('hemiC', W.hemi.color, GREY, k * 0.55); }
    const S = W.skyU, U = W.U, O = W.waterU, fog = this.G.scene.fog;
    if (S) { this._dimColor('sZ', S.uZenith.value, GREY, k * 0.8, 1 - 0.1 * k); this._dimColor('sH', S.uHorizon.value, GREY, k * 0.75, 1 - 0.4 * k); this._dimColor('sG', S.uGround.value, GREY, k * 0.7, 1 - 0.35 * k); this._dimColor('sS', S.uSunCol.value, null, 0, 1 - 0.96 * k); }
    if (U) { this._dimColor('uZ', U.uSkyZenith.value, GREY, k * 0.8, 1 - 0.1 * k); this._dimColor('uH', U.uSkyHorizon.value, GREY, k * 0.75, 1 - 0.4 * k); this._dimColor('uS', U.uSunCol.value, null, 0, 1 - 0.95 * k); }
    if (O) { this._dimColor('wZ', O.uZenith.value, GREY, k * 0.7, 1 - 0.1 * k); this._dimColor('wH', O.uHorizon.value, GREY, k * 0.7, 1 - 0.4 * k); this._dimColor('wS', O.uSunCol.value, null, 0, 1 - 0.95 * k); this._dimColor('wF', O.fogColor?.value, GREY, k * 0.7, 1 - 0.35 * k); }
    if (fog) this._dimColor('fog', fog.color, GREY, k * 0.7, 1 - 0.35 * k);
  }

  _makeRain() {
    const low = this.tier === 'low', N = low ? 800 : 2600, rng = makeRng(0x9a1);
    const quad = [-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(quad, 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    const s = new Float32Array(N * 4); for (let i = 0; i < s.length; i++) s[i] = rng();
    g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(s, 4)); g.instanceCount = N;
    const U = this.rainU = { uT: { value: 0 }, uRain: { value: 0 }, uVel: { value: new THREE.Vector3(0, -17, 0) }, uRel: { value: new THREE.Vector3(0, -17, 0) }, uCol: { value: new THREE.Color() }, uCover: { value: 0 }, uOff: { value: new THREE.Vector3() } };
    const m = new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide, vertexShader: RAIN_VS, fragmentShader: RAIN_FS });
    m.name = 'rain';
    const R = this.rain = new THREE.Mesh(g, m); R.frustumCulled = false; R.renderOrder = 950; R.visible = false; R.name = 'gfx-rain';
    this.G.scene.add(R);
    // splashes: flat rings on whatever surface is highest at that point (streets, roofs, water)
    const M = this._splashN = low ? 80 : 260, h = new THREE.InstancedBufferGeometry();
    h.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, -1, 1, 0, -1, 1, 0, 1, -1, 0, 1], 3)); h.setIndex([0, 2, 1, 0, 3, 2]);
    this._splashA = new THREE.InstancedBufferAttribute(new Float32Array(M * 4).fill(-99), 4); this._splashA.setUsage(THREE.DynamicDrawUsage);
    h.setAttribute('aPos', this._splashA); h.instanceCount = M;
    const sm = new THREE.ShaderMaterial({ uniforms: { uT: U.uT, uRain: U.uRain, uCol: U.uCol }, transparent: true, depthWrite: false, fog: false, vertexShader: SPLASH_VS, fragmentShader: SPLASH_FS });
    const S = this.splash = new THREE.Mesh(h, sm); S.frustumCulled = false; S.renderOrder = 940; S.visible = false; S.name = 'gfx-splash';
    this.G.scene.add(S); this._splashI = 0;
  }
  _updateRain(dt) {
    const G = this.G, w = this.weather, R = this.rain; if (!R) return;
    const on = w.rain > 0.01 && !G.world?.space, roofed = !!G.cameraRig?.inCabin && G.player?.vehicle?.type !== 'bike';
    R.visible = on && !roofed; this.splash.visible = on;
    const cam = G.camera, p = cam.position;
    if (!on) { this._camPrev = null; return; }
    const U = this.rainU, live = G.state.phase !== 'paused' && G.state.phase !== 'map', step = live ? dt : 0;
    U.uT.value += step; U.uRain.value = w.rain;
    // streaks lean with the speed of the camera, as seen from a moving car
    if (!this._camPrev) this._camPrev = p.clone();
    if (step > 0) {
      _v1.copy(p).sub(this._camPrev).divideScalar(step); if (_v1.length() > 90) _v1.set(0, 0, 0);
      this._rel.lerp(_v1, 1 - Math.exp(-6 * step)); this._camPrev.copy(p);
    }
    const gust = Math.sin(U.uT.value * 0.37) * 1.4; U.uVel.value.set(2.2 + gust, -17, 1.2);
    U.uOff.value.addScaledVector(U.uVel.value, step); for (const a of ['x', 'y', 'z']) U.uOff.value[a] %= 7200;
    U.uRel.value.copy(U.uVel.value).addScaledVector(this._rel, -0.8);
    const L = G.world?.hemi, n = G.world?.nightFactor || 0;
    if (L) U.uCol.value.copy(L.color).multiplyScalar(lerp(0.75, 0.55, n)).lerp(WHITE, 0.25 * (1 - n));
    // under a canopy or an awning there is no rain close to the camera
    if ((this._coverT -= dt) <= 0) {
      this._coverT = 0.25; let hit = null;
      try { hit = G.world?.raycast?.(p, UP, 40); } catch (e) { /* no colliders yet */ }
      this._coverTo = hit ? 1 : 0;
    }
    this._cover += clamp((this._coverTo || 0) - this._cover, -dt * 3, dt * 3); U.uCover.value = this._cover;
    // splashes in front of the camera
    if (step > 0 && G.world?.supportAt) {
      cam.getWorldDirection(_v2); const l = Math.hypot(_v2.x, _v2.z) || 1, A = this._splashA, M = this._splashN;
      this._splashT = Math.min(this._splashT + step * M / 0.42 * w.rain, 32);
      for (; this._splashT >= 1; this._splashT--) {
        const d = 1.5 + Math.random() * Math.random() * 26, a = (Math.random() - 0.5) * 2.2, c = Math.cos(a), s = Math.sin(a), fx = _v2.x / l, fz = _v2.z / l;
        const x = p.x + (fx * c - fz * s) * d, z = p.z + (fz * c + fx * s) * d, S = G.world.supportAt(x, z, 480, 0.02, 0.45, _sup);
        if (S.y < p.y + 1) { const i = this._splashI = (this._splashI + 1) % M; A.setXYZW(i, x, S.y + (S.kind === 'ground' && G.world.isSidewalk?.(x, z) ? 0.17 : 0.03), z, U.uT.value); }
      }
      A.needsUpdate = true;
    }
  }

  deserialize() { // loading or resetting a game always starts dry
    const w = this.weather; if (w.kind !== 'clear') this.setWeather('clear');
    w.rain = w.wet = w.haze = 0; this._wx.sky = 0; this._scheduleWeather(420);
  }

  update(dt = 0) {
    this._updateCones(dt);
    this._updateWeather();
    this._overcast();
    this._updateRain(dt);
  }
}

const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _c1 = new THREE.Color(), _sup = { y: 0, kind: '', c: null, water: false };
const UP = new THREE.Vector3(0, 1, 0), GREY = new THREE.Color(0.92, 1.0, 1.1), WHITE = new THREE.Color(1, 1, 1);

// ------------------------------------------------------------------------------------------- rain shaders
const RAIN_VS = /* glsl */`
attribute vec4 aSeed; uniform vec3 uRel, uOff; uniform float uRain, uCover; varying vec2 vQ; varying float vA;
void main() {
  vec3 box = vec3(30.0, 18.0, 30.0);
  vec3 c = cameraPosition;
  vec3 p = mod(aSeed.xyz * box + uOff * (0.85 + 0.3 * aSeed.w) - c, box) - box * 0.5;
  float d = length(p);
  vec3 dir = normalize(uRel);
  float len = length(uRel) * (0.018 + 0.014 * aSeed.w);
  vec3 side = normalize(cross(dir, p + vec3(1e-4)));
  float wdt = 0.0035 + 0.00055 * d;                       // never thinner than about a pixel
  p += side * position.x * wdt - dir * position.y * len;
  vQ = vec2(position.x, position.y);
  vA = smoothstep(1.3, 3.0, d) * (1.0 - smoothstep(9.0, 15.0, d)) * step(aSeed.w, uRain) * (1.0 - uCover * (1.0 - smoothstep(8.0, 12.0, d)));
  gl_Position = projectionMatrix * viewMatrix * vec4(c + p, 1.0);
}`;
const RAIN_FS = /* glsl */`
uniform vec3 uCol; varying vec2 vQ; varying float vA;
void main() {
  float a = vA * (1.0 - vQ.x * vQ.x) * smoothstep(0.0, 0.25, vQ.y) * (1.0 - smoothstep(0.6, 1.0, vQ.y)) * 0.42;
  if (a < 0.004) discard;
  gl_FragColor = vec4(uCol, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
const SPLASH_VS = /* glsl */`
attribute vec4 aPos; uniform float uT; varying vec2 vQ; varying float vK;
void main() {
  float k = (uT - aPos.w) / 0.42; vK = k; vQ = position.xz;
  float r = mix(0.015, 0.085, sqrt(clamp(k, 0.0, 1.0)));
  gl_Position = (k < 0.0 || k > 1.0) ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(aPos.xyz + position * r, 1.0);
}`;
const SPLASH_FS = /* glsl */`
uniform vec3 uCol; varying vec2 vQ; varying float vK;
void main() {
  float r = length(vQ), a = smoothstep(0.6, 0.85, r) * (1.0 - smoothstep(0.85, 1.0, r)) * (1.0 - vK) * 0.4;
  if (a < 0.01) discard;
  gl_FragColor = vec4(uCol, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// ------------------------------------------------------------------------------------------- post chain
const VS = /* glsl */`varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
// linear view depth in metres and view-space position from the depth texture
const DEPTH = /* glsl */`
uniform highp sampler2D tDepth; uniform vec4 uCam; // near, far, tan(fovX / 2), tan(fovY / 2)
float linZ(float d) { return uCam.x * uCam.y / (uCam.y - d * (uCam.y - uCam.x)); }
vec3 vpos(vec2 uv, float z) { return vec3((uv * 2.0 - 1.0) * uCam.zw * z, -z); }`;
const PACK = /* glsl */`
vec2 packZ(float z) { float v = clamp(z / 260.0, 0.0, 1.0) * 255.0; return vec2(floor(v) / 255.0, fract(v)); }
float unpackZ(vec2 p) { return (p.x * 255.0 + p.y) / 255.0 * 260.0; }`;

const AO_FS = /* glsl */`
varying vec2 vUv; uniform vec2 uFull; uniform vec4 uAO; // radius, intensity, fade start, fade end
${DEPTH}${PACK}
vec3 at(ivec2 q) { q = clamp(q, ivec2(0), ivec2(uFull) - 1); return vpos((vec2(q) + 0.5) / uFull, linZ(texelFetch(tDepth, q, 0).x)); }
void main() {
  ivec2 q = ivec2(vUv * uFull);
  float d = texelFetch(tDepth, q, 0).x;
  float z = linZ(d);
  if (d >= 0.9999999 || z > uAO.w) { gl_FragColor = vec4(1.0, packZ(260.0), 1.0); return; }
  vec3 P = at(q);
  // normal from the flatter neighbour on each axis, so edges stay clean
  vec3 l = P - at(q - ivec2(1, 0)), r = at(q + ivec2(1, 0)) - P, b = P - at(q - ivec2(0, 1)), t = at(q + ivec2(0, 1)) - P;
  vec3 N = normalize(cross(abs(l.z) < abs(r.z) ? l : r, abs(b.z) < abs(t.z) ? b : t));
  float R = uAO.x + z * 0.022, R2 = R * R;                                     // wider far away: whole house bases darken
  float px = R / (z * uCam.w) * 0.5 * uFull.y;
  px = min(px, uFull.y * 0.14);
  float ph = 6.2831853 * fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715))));
  float sum = 0.0, bias = 0.03 + z * 0.0025;
  const int N_S = 12;
  for (int i = 0; i < N_S; i++) {
    float k = (float(i) + 0.5) / float(N_S), a = ph + k * 6.2831853 * 5.0;
    vec3 v = at(q + ivec2(vec2(cos(a), sin(a)) * max(px * k, 1.5))) - P;
    float vv = dot(v, v), f = max(R2 - vv, 0.0) / R2;
    sum += f * f * max((dot(v, N) - bias) / sqrt(vv + 0.0004), 0.0);
  }
  float ao = clamp(1.0 - sum / float(N_S) * 3.8 * uAO.y, 0.0, 1.0);
  ao = mix(ao, 1.0, smoothstep(uAO.z, uAO.w, z));
  gl_FragColor = vec4(ao, packZ(z), 1.0);
}`;
const AO_BLUR_FS = /* glsl */`
varying vec2 vUv; uniform sampler2D tMap; uniform vec2 uDir;
${PACK}
void main() {
  vec4 c = texture2D(tMap, vUv); float z = unpackZ(c.yz), s = c.x, w = 1.0;
  for (int i = -3; i <= 3; i++) {
    if (i == 0) continue;
    vec4 t = texture2D(tMap, vUv + uDir * float(i));
    float k = max(0.0, 1.0 - abs(unpackZ(t.yz) - z) / (0.12 + z * 0.02)) * (1.0 - abs(float(i)) * 0.12);
    s += t.x * k; w += k;
  }
  gl_FragColor = vec4(s / w, c.yz, 1.0);
}`;
const SHAFT_MASK_FS = /* glsl */`
varying vec2 vUv; uniform sampler2D tMap; uniform vec2 uTexel; uniform vec3 uSunV;
${DEPTH}
void main() {
  float sky = 0.0; vec3 c = vec3(0.0);
  for (int i = 0; i < 4; i++) {
    vec2 u = vUv + (vec2(float(i & 1), float(i >> 1)) - 0.5) * uTexel * 2.0;
    float s = step(0.9999999, texture2D(tDepth, u).x); sky += s * 0.25; c += min(texture2D(tMap, u).rgb, vec3(3.0)) * s * 0.25;
  }
  vec3 v = normalize(vpos(vUv, 1.0));
  if (!(c.r + c.g + c.b < 1e4)) c = vec3(0.0);
  gl_FragColor = vec4(c * pow(max(dot(v, uSunV), 0.0), 36.0), sky);
}`;
const SHAFT_BLUR_FS = /* glsl */`
varying vec2 vUv; uniform sampler2D tMap; uniform vec2 uSun; uniform float uStep, uAsp;
void main() {
  vec2 d = (uSun - vUv) * uStep, fd = (uSun - vUv) * vec2(uAsp, 1.0); vec3 s = vec3(0.0); float w = 0.0, k = 1.0; vec2 u = vUv;
  for (int i = 0; i < 8; i++) { s += texture2D(tMap, clamp(u, 0.001, 0.999)).rgb * k; w += k; k *= 0.93; u += d; }
  gl_FragColor = vec4(s / w * exp(-dot(fd, fd) * 0.9), 1.0); // rays die out away from the sun: no veil over the whole street
}`;
const DOWN_FS = /* glsl */`
varying vec2 vUv; uniform sampler2D tMap; uniform vec2 uTexel; uniform vec3 uThr; // threshold, knee, first pass
float lg = 0.0; // alpha carries the mean log brightness of the picture before the threshold (for the shadow fill)
vec3 g(vec2 o) {
  vec4 c = texture2D(tMap, vUv + o * uTexel);
  if (uThr.z > 0.5) { c.rgb = min(max(c.rgb, 0.0), vec3(40.0)); c.a = log2(dot(c.rgb, vec3(0.2126, 0.7152, 0.0722)) + 0.002); if (!(abs(c.a) < 50.0)) c.a = -4.0; }
  lg += c.a; return c.rgb;
}
float kw(vec3 c) { return 1.0 / (1.0 + max(c.r, max(c.g, c.b))); }
void main() {
  // 13 taps, five overlapping boxes; the first pass weights each box by its brightness so single hot pixels do not flicker
  vec3 a = g(vec2(-2, 2)), b = g(vec2(0, 2)), c = g(vec2(2, 2)), d = g(vec2(-2, 0)), e = g(vec2(0)), f = g(vec2(2, 0)),
    h = g(vec2(-2, -2)), i = g(vec2(0, -2)), j = g(vec2(2, -2)), k = g(vec2(-1, 1)), l = g(vec2(1, 1)), m = g(vec2(-1, -1)), n = g(vec2(1, -1));
  vec3 o;
  if (uThr.z > 0.5) {
    vec3 q0 = (k + l + m + n) * 0.25, q1 = (a + b + d + e) * 0.25, q2 = (b + c + e + f) * 0.25, q3 = (d + e + h + i) * 0.25, q4 = (e + f + i + j) * 0.25;
    float w0 = 0.5 * kw(q0), w1 = 0.125 * kw(q1), w2 = 0.125 * kw(q2), w3 = 0.125 * kw(q3), w4 = 0.125 * kw(q4);
    o = (q0 * w0 + q1 * w1 + q2 * w2 + q3 * w3 + q4 * w4) / (w0 + w1 + w2 + w3 + w4);
    float br = max(o.r, max(o.g, o.b)), s = clamp(br - uThr.x + uThr.y, 0.0, 2.0 * uThr.y);
    o *= max(s * s / (4.0 * uThr.y + 1e-4), br - uThr.x) / max(br, 1e-4);
    if (!(o.r + o.g + o.b < 1e5)) o = vec3(0.0);
  } else o = e * 0.125 + (a + c + h + j) * 0.03125 + (b + d + f + i) * 0.0625 + (k + l + m + n) * 0.125;
  gl_FragColor = vec4(o, lg / 13.0);
}`;
const UP_FS = /* glsl */`
varying vec2 vUv; uniform sampler2D tMap; uniform vec2 uTexel; uniform float uK;
void main() {
  vec3 s = texture2D(tMap, vUv).rgb * 4.0; vec2 t = uTexel;
  s += (texture2D(tMap, vUv + vec2(t.x, 0.0)).rgb + texture2D(tMap, vUv - vec2(t.x, 0.0)).rgb + texture2D(tMap, vUv + vec2(0.0, t.y)).rgb + texture2D(tMap, vUv - vec2(0.0, t.y)).rgb) * 2.0;
  s += texture2D(tMap, vUv + t).rgb + texture2D(tMap, vUv - t).rgb + texture2D(tMap, vUv + vec2(t.x, -t.y)).rgb + texture2D(tMap, vUv + vec2(-t.x, t.y)).rgb;
  gl_FragColor = vec4(s / 16.0 * uK, 1.0);
}`;
// the eye: average brightness of the whole picture, followed slowly (1 x 1 texel, last value blended with the new one)
const EYE_FS = /* glsl */`
varying vec2 vUv; uniform sampler2D tMap, tPrev; uniform float uRate;
void main() {
  float s = 0.0, w = 0.0; for (int j = 0; j < 6; j++) for (int i = 0; i < 8; i++) { vec2 u = (vec2(float(i), float(j)) + 0.5) / vec2(8.0, 6.0); float k = 1.15 - distance(u, vec2(0.5, 0.45)), a = textureLod(tMap, u, 0.0).a; if (a > -20.0 && a < 20.0) { s += min(a, 1.2) * k; w += k; } }
  float v = s / max(w, 0.01), p = texture2D(tPrev, vec2(0.5)).r; if (!(p > -20.0 && p < 20.0)) p = v; gl_FragColor = vec4(mix(p, v, uRate), 0.0, 0.0, 1.0);
}`;
// the lens of the scenes: what is not at the distance of the face melts into discs of light. Half resolution, 26 taps on a spiral
const DOF_FS = /* glsl */`
varying vec2 vUv; uniform sampler2D tMap; uniform vec2 uTexel; uniform vec4 uFoc;
${DEPTH}
float coc(float z) { return clamp(z > uFoc.x ? (1.0 - uFoc.x / z - uFoc.z) * 1.15 : (uFoc.x / z - 1.0 - uFoc.z) * 0.8, 0.0, 1.0) * uFoc.y; }
vec3 safe(vec3 c) { return (c.r + c.g + c.b < 1e5) ? clamp(c, 0.0, 14.0) : vec3(0.0); }
void main() {
  float z = linZ(texture2D(tDepth, vUv).x), c0 = coc(z), R = 15.0; vec3 s = safe(texture2D(tMap, vUv).rgb); float w = 1.0, a = c0;
  for (int i = 1; i < 27; i++) { float r = sqrt(float(i) / 27.0), t = float(i) * 2.39996; vec2 u = vUv + vec2(cos(t), sin(t)) * r * R * uTexel; float q = linZ(textureLod(tDepth, u, 0.0).x), c = coc(q); if (q > z) c = min(c, max(c0, 0.02) * 1.6); float k = smoothstep(0.0, 1.0, c * 1.5 - r + 0.35) * step(0.02, c); vec3 h = safe(textureLod(tMap, u, 0.0).rgb); s += h * k; w += k; a += c * k; }
  gl_FragColor = vec4(s / w, a / w);
}`;
const COMP_FS = /* glsl */`
varying vec2 vUv;
uniform sampler2D tMap, tAO, tBloom, tWet, tShaft, tLum; uniform vec2 uTexel, uAoSize; uniform vec3 uFx; // ao on, shafts, bloom
uniform vec3 uShaftCol, uSunV, uSunC, uUpV, uShT, uHiT, uAoTint; uniform vec4 uScat; // sun haze strength, scale (m), camera height, height falloff
uniform float uExp, uSat, uVig, uCon, uFill, uCla, uSharp, uAspect; uniform vec4 uWet; uniform mat3 uCamM; uniform mat4 uVP; uniform vec3 uCamP; uniform float uDbg; uniform vec4 uCloud; // overcast sky: colour, amount
uniform sampler2D tGrid; uniform vec4 uGrid; // lamp grid of world.js: blue = height of the ground / 32 m
uniform mat4 uPV; uniform vec4 uMB, uMist; uniform float uCT; // last frame's camera; motion blur: strength, nearest and farthest metres; morning mist: colour, amount; contact shadows
uniform sampler2D tDof, tEye; uniform vec4 uFoc; uniform vec3 uEye; uniform float uGrain; // lens of the scenes (distance, strength, margin); eye: how much it adapts, what it aims at, widest gain; grain
uniform vec4 uCS, uFl; // drifting cloud shadows: strength, time, wind; lens flare: sun on screen, strength
${DEPTH}${PACK}
vec3 safe(vec3 c) { return (c.r + c.g + c.b < 1e5) ? clamp(c, 0.0, 60.0) : vec3(0.0); } // false for NaN and infinity too
float aoAt(vec2 uv, float z) {
  // joint bilateral upsample: the four half-res texels weighted by how close their depth is
  vec2 p = uv * uAoSize - 0.5, f = fract(p); ivec2 b = ivec2(floor(p)), mx = ivec2(uAoSize) - 1;
  float s = 0.0, w = 0.0;
  for (int i = 0; i < 4; i++) {
    ivec2 o = ivec2(i & 1, i >> 1); vec4 t = texelFetch(tAO, clamp(b + o, ivec2(0), mx), 0);
    float k = (o.x == 1 ? f.x : 1.0 - f.x) * (o.y == 1 ? f.y : 1.0 - f.y) + 0.02;
    k /= 0.02 + abs(unpackZ(t.yz) - z) / (0.3 + z * 0.03);
    s += t.x * k; w += k;
  }
  return s / w;
}
// how much the surface at this pixel faces up (0..1): normal from the flatter depth neighbour on each axis, so edges stay clean
vec3 posAt(vec2 o) { vec2 u = vUv + o * uTexel; return vpos(u, linZ(textureLod(tDepth, u, 0.0).x)); }
float facesUp(float z) {
  vec3 P = vpos(vUv, z), l = P - posAt(vec2(-1, 0)), r = posAt(vec2(1, 0)) - P, b = P - posAt(vec2(0, -1)), t = posAt(vec2(0, 1)) - P;
  vec3 n = cross(abs(l.z) < abs(r.z) ? l : r, abs(b.z) < abs(t.z) ? b : t);
  return abs(dot(n, uUpV)) / max(length(n), 1e-9);
}
float hash2(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
float vnoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash2(i), hash2(i + vec2(1, 0)), f.x), mix(hash2(i + vec2(0, 1)), hash2(i + vec2(1, 1)), f.x), f.y); }
// wet streets: lamps, neon and headlights (the bloom picture holds only lights) smeared toward the eye on ground pixels,
// plus the blurred brightness of what stands behind (sky or house) at grazing angles. Only while the ground is wet.
vec3 wetGround(vec3 c, vec3 w, float dist, float up) {
  vec3 P = uCamP + w * dist;
  float gy = textureLod(tGrid, (P.xz - uGrid.xy) * uGrid.zw, 0.0).b * 32.0, hill = smoothstep(0.1, 0.5, gy), py = P.y - gy;
  float on = uWet.w * smoothstep(-0.25 - hill, -0.05 - hill, py) * (1.0 - smoothstep(0.19 + hill * 0.5, 0.27 + hill * 0.5, py)) * (1.0 - smoothstep(90.0, 160.0, dist)) * step(w.y, -0.004);
  // only what faces up: shoes, tyres and kerb sides stay as they are (far away the ground is all there is at this height)
  on *= mix(smoothstep(0.75, 0.95, up), 1.0, smoothstep(35.0, 70.0, dist));
  if (on < 0.01) return c;
  float pud = smoothstep(0.42, 0.62, vnoise(P.xz * 0.23) * 0.7 + vnoise(P.xz * 0.9) * 0.3), fr = 0.04 + 0.96 * pow(1.0 - min(-w.y, 1.0), 5.0);
  vec3 r = vec3(w.x, -w.y, w.z), s = vec3(0.0); float sl = 0.0;
  r.xz += (vnoise(P.xz * 5.0) - 0.5) * 0.02 * vec2(-w.z, w.x);
  // ten steps along the mirrored ray, shifted per pixel: the copies of a lamp join into one long streak
  // (a wider level of the bloom picture, so the per-pixel shift does not show as a dot pattern)
  float j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  for (int i = 0; i < 10; i++) {
    float t = 2.5 * exp2((float(i) + j) * 0.5); vec4 q = uVP * vec4(P + r * t, 1.0); vec2 u = q.xy / q.w * 0.5 + 0.5;
    if (q.w < 0.1) continue;
    vec2 e = smoothstep(vec2(0.0), vec2(0.06), u) * (1.0 - smoothstep(vec2(0.94), vec2(1.0), u)); float k = e.x * e.y;
    s += textureLod(tWet, u, 0.0).rgb * k * 0.62; sl += min(exp2(textureLod(tLum, clamp(u, 0.01, 0.99), 0.0).a), 1.2) * 0.1;
  }
  // what stands behind, mirrored for real: the ray goes through the depth of the picture until it is behind something
  vec4 m = vec4(0.0);
  if (SSR_STEPS > 0 && dist < 90.0) {
    vec3 a = P - uCamP, pv = vec3(dot(uCamM[0], a), dot(uCamM[1], a), dot(uCamM[2], a)), rv = vec3(dot(uCamM[0], r), dot(uCamM[1], r), dot(uCamM[2], r)); float t0 = 0.0, t1 = 0.3 * (1.0 + 0.3 * j) + dist * 0.01;
    for (int i = 0; i < SSR_STEPS; i++) {
      vec3 q = pv + rv * t1; if (q.z > -0.3) break;
      vec2 u = q.xy / (-q.z * uCam.zw) * 0.5 + 0.5; if (u.x < 0.0 || u.x > 1.0 || u.y > 1.0) break;
      float dz = -q.z - linZ(textureLod(tDepth, u, 0.0).x);
      if (dz > 0.0) {
        if (dz > 0.8 + (t1 - t0) * 1.5) { t0 = t1; t1 *= SSR_GROW; continue; } // behind something thin: go on
        for (int k = 0; k < 4; k++) { float tm = (t0 + t1) * 0.5; vec3 qm = pv + rv * tm; vec2 um = qm.xy / (-qm.z * uCam.zw) * 0.5 + 0.5; if (-qm.z > linZ(textureLod(tDepth, um, 0.0).x)) { t1 = tm; u = um; } else t0 = tm; }
        vec2 e = smoothstep(vec2(0.0), vec2(0.08), u) * (1.0 - smoothstep(vec2(0.92), vec2(1.0), u)); float b = (0.004 + 0.03 * (1.0 - pud)) * min(t1 * 0.12, 1.0);
        for (int k = 0; k < 4; k++) m.rgb += min(textureLod(tMap, clamp(u + vec2(0.0, (float(k) + j - 2.0) * b), 0.001, 0.999), 0.0).rgb, vec3(1.5 + 3.5 * pud)) * 0.25;
        m.a = e.x * e.y * (1.0 - smoothstep(60.0, 90.0, dist)); break;
      }
      t0 = t1; t1 *= SSR_GROW;
    }
  }
  c *= 1.0 - 0.38 * on;                                                       // wet asphalt and stone are darker
  return c + on * (s * mix(0.22, 0.6, pud) * (0.25 + 0.75 * fr) * (1.0 - 0.4 * m.a) + uWet.rgb * sl * fr * mix(0.25, 0.75, pud) * (1.0 - m.a) + m.rgb * m.a * fr * mix(0.3, 1.0, pud));
}
// filmic curve: soft toe, straight middle, exponential shoulder. ACES, used by the low tier, crushes the darks about four
// times harder. Half of it works on the brightest channel only, so neon and sunsets keep their hue instead of turning white
vec3 curve(vec3 x) {
  const float m = 0.20, s0 = 0.44;
  vec3 t = m * pow(x / m, vec3(1.16)), h = 1.0 - (1.0 - s0) * exp(-(x - s0) / (1.0 - s0));
  return mix(mix(t, x, smoothstep(0.0, m, x)), h, step(vec3(s0), x));
}
vec3 tone(vec3 c) {
  c = max(c, 0.0); float m = max(c.r, max(c.g, c.b)) + 1e-5, t = curve(vec3(m)).x;
  vec3 h = c / m * t; h = mix(h, vec3(t), smoothstep(2.0, 18.0, m));
  return mix(curve(c), h, 0.5);
}
void main() {
  vec3 c = safe(texture2D(tMap, vUv).rgb);
  float d = texture2D(tDepth, vUv).x, z = linZ(d);
  bool sky = d >= 0.9999999;
  if (uSharp > 0.0 && !sky) { // light sharpening, limited to the range of the neighbours: no halos
    vec3 n = safe(texture2D(tMap, vUv + vec2(0.0, uTexel.y)).rgb), s = safe(texture2D(tMap, vUv - vec2(0.0, uTexel.y)).rgb),
      e = safe(texture2D(tMap, vUv + vec2(uTexel.x, 0.0)).rgb), w = safe(texture2D(tMap, vUv - vec2(uTexel.x, 0.0)).rgb);
    vec3 lo = min(c, min(min(n, s), min(e, w))), hi = max(c, max(max(n, s), max(e, w)));
    c = clamp(c + (c - (n + s + e + w) * 0.25) * uSharp, lo, hi);
  }
  if (uFoc.y > 0.0) { vec4 D = texture2D(tDof, vUv); float k = clamp(z > uFoc.x ? (1.0 - uFoc.x / z - uFoc.z) * 1.15 : (uFoc.x / z - 1.0 - uFoc.z) * 0.8, 0.0, 1.0) * uFoc.y; c = mix(c, D.rgb, smoothstep(0.03, 0.22, max(k, z > uFoc.x ? 0.0 : D.a * 0.5))); }
  vec3 dir = normalize(vpos(vUv, 1.0));
  float EX = uExp * exp2(clamp((uEye.y - texture2D(tEye, vec2(0.5)).r) * uEye.x, -0.45, uEye.z));
  if (uMB.x > 0.0 && z > uMB.y) { // speed: what stands still in the world is smeared along the way the picture moves; the car itself is nearer than uMB.y
    vec3 wp = uCamP + uCamM * dir * (min(z, 900.0) / max(-dir.z, 0.05)); vec4 q = uPV * vec4(wp, 1.0); vec2 v = (vUv - (q.xy / q.w * 0.5 + 0.5)) * uMB.x * smoothstep(uMB.y, uMB.y + 4.0, z); float l = length(v); v *= min(1.0, 0.035 / max(l, 1e-5));
    if (l > 0.0008) { float jj = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5, w = 1.0; for (int i = 1; i <= 6; i++) { vec2 u = vUv - v * (float(i) + jj) / 6.0; if (u.x < 0.0 || u.y < 0.0 || u.x > 1.0 || u.y > 1.0) continue; if (linZ(textureLod(tDepth, u, 0.0).x) > uMB.y) { c += safe(textureLod(tMap, u, 0.0).rgb); w += 1.0; } } c /= w; }
  }
  if (!sky) {
    if (uFx.x > 0.0) {
      // occlusion belongs to the ambient light: sunlit and glowing surfaces keep most of their brightness
      float a = aoAt(vUv, z), l = dot(c, vec3(0.2126, 0.7152, 0.0722)) * uExp;
      a = mix(a, 1.0, 0.6 * smoothstep(0.35, 1.3, l) + 0.4 * smoothstep(1.3, 2.5, l));
      c *= mix(uAoTint, vec3(1.0), a) * a + (1.0 - a) * 0.06;
    }
    if (uCT > 0.0 && z < 60.0) { // contact shadows: a short walk toward the sun through the depth of the picture. Soles, tyres, sills, leaves and handles touch what they stand on
      vec3 P = vpos(vUv, z); float L = 0.10 + z * 0.022, jj = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))), hit = 0.0; P -= normalize(P) * 0.012 * z * 0.25;
      for (int i = 0; i < 9; i++) { float t = (float(i) + jj + 0.35) / 9.0; vec3 q = P + uSunV * L * t; if (q.z > -0.15) break; vec2 u = q.xy / (-q.z * uCam.zw) * 0.5 + 0.5; if (u.x < 0.0 || u.y < 0.0 || u.x > 1.0 || u.y > 1.0) break; float dz = -q.z - linZ(textureLod(tDepth, u, 0.0).x); if (dz > 0.006 + z * 0.0012 && dz < 0.12 + L * 0.6) { hit = 1.0 - t * 0.55; break; } }
      c *= mix(vec3(1.0), vec3(0.50, 0.55, 0.66), hit * uCT * (1.0 - smoothstep(40.0, 60.0, z)));
    }
    if (uCS.x > 0.0) { // clouds pass over the city: soft, cooler patches that drift with the wind
      vec3 wp = uCamP + uCamM * dir * (z / max(-dir.z, 0.05)); vec2 q = wp.xz * 0.0085 + uCS.y * uCS.zw; float n = vnoise(q) * 0.66 + vnoise(q * 2.7 + 9.0) * 0.34;
      c *= mix(vec3(1.0), vec3(0.60, 0.67, 0.80), uCS.x * smoothstep(0.50, 0.70, n));
    }
    if (uWet.w > 0.0) c = wetGround(c, uCamM * dir, z / max(-dir.z, 0.05), facesUp(z));
    // haze lit by the sun: warm air in front of distant things when looking toward it, thinner with height
    float dist = z / max(-dir.z, 0.05), hy = uScat.z + dot(dir, uUpV) * dist * 0.5;
    float am = (1.0 - exp(-max(dist - 12.0, 0.0) / uScat.y)) * exp(-max(hy, 0.0) * uScat.w), mu = max(dot(dir, uSunV), 0.0);
    if (uMist.a > 0.0) { float wy = uCamP.y + (uCamM * dir).y * dist, lo = exp(-max(wy, 0.0) * 0.045); c = mix(c, uMist.rgb * (1.0 + 1.6 * pow(mu, 8.0) * uScat.x), uMist.a * lo * (1.0 - exp(-max(dist - 45.0, 0.0) / 520.0))); }
    c += uSunC * am * uScat.x * (0.10 + 0.55 * pow(mu, 6.0) + 0.5 * pow(mu, 40.0));
  }
  if (uFx.y > 0.0) c += texture2D(tShaft, vUv).rgb * uShaftCol * uFx.y;
  c += texture2D(tBloom, vUv).rgb * uFx.z;
  if (uFl.z > 0.0) { // lens flare: only as much as the sun is really in sight
    float vis = 0.0; for (int i = 0; i < 6; i++) { float a = float(i) * 1.047; vis += step(0.9999999, textureLod(tDepth, uFl.xy + vec2(cos(a) / uAspect, sin(a)) * 0.012, 0.0).x); }
    vis = vis / 6.0 * uFl.z; if (vis > 0.0) {
      vec2 A = vec2(uAspect, 1.0), p = (vUv - 0.5) * A, s = (uFl.xy - 0.5) * A; vec3 f = vec3(0.0); float r = length(p - s);
      f += vec3(1.0, 0.72, 0.42) * exp(-r * 5.5) * 0.30; f += vec3(1.0, 0.62, 0.38) * exp(-abs(p.y - s.y) * 90.0) * exp(-abs(p.x - s.x) * 2.6) * 0.30;
      float g1 = length(p + s * 0.45), g2 = length(p + s * 0.95), g3 = length(p - s * 0.38), g4 = length(p + s * 1.45);
      f += vec3(0.35, 0.9, 0.75) * smoothstep(0.075, 0.055, g1) * 0.035; f += vec3(1.0, 0.45, 0.6) * smoothstep(0.17, 0.12, g2) * 0.03; f += vec3(1.0, 0.8, 0.4) * smoothstep(0.035, 0.02, g3) * 0.07;
      f += vec3(0.5, 0.6, 1.0) * smoothstep(0.02, 0.0, abs(g4 - 0.26)) * 0.03; c += f * vis;
    }
  }
  if (sky) c = mix(c, uCloud.rgb * (0.8 + 0.5 * smoothstep(0.0, 0.7, dot(dir, uUpV))), uCloud.a);
  c *= EX;
  { // shadow fill: gain from the brightness around the pixel and of the pixel itself
    float own = log2(dot(c, vec3(0.2126, 0.7152, 0.0722)) + 0.002), ar = texture2D(tLum, vUv).a + log2(EX);
    c *= 1.0 + uFill * (sky ? 0.25 : 1.0) / (1.0 + exp2(mix(own, ar, 0.45)) / 0.055);
    c *= exp2(clamp(own - ar, -1.6, 1.6) * uCla);
  }
  c = tone(c);
  // grading (display-linear): tinted shadows and highlights, contrast around middle grey, saturation that spares vivid colours
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722)), pl = pow(l, 0.4545);
  c *= mix(uShT, uHiT, smoothstep(0.12, 0.75, pl));
  vec3 g = pow(max(c, 0.0), vec3(0.4545));
  vec3 sc = g * g * (3.0 - 2.0 * g); g = mix(g, sc, (uCon - 1.0) * 2.5 * smoothstep(0.02, 0.35, g));
  float mx = max(g.r, max(g.g, g.b)), mn = min(g.r, min(g.g, g.b)), sv = mx - mn;
  g = mix(vec3(dot(g, vec3(0.2126, 0.7152, 0.0722))), g, 1.0 + (uSat - 1.0) * (1.0 - 0.6 * sv));
  vec2 q = (vUv - 0.5) * vec2(mix(1.0, uAspect, 0.35), 1.0); float vg = dot(q, q);
  g *= 1.0 - uVig * vg * 0.8 * (0.6 + vg);
  // sRGB is close to 1/2.2: go back to linear and use the exact curve, then dither to hide banding in the sky
  c = pow(clamp(g, 0.0, 1.0), vec3(2.2));
  c = mix(pow(c, vec3(0.41666)) * 1.055 - 0.055, c * 12.92, vec3(lessThanEqual(c, vec3(0.0031308))));
  if (uGrain > 0.0) c += (hash2(gl_FragCoord.xy * 0.73 + fract(uCS.y * 7.13) * 91.0) - 0.5) * uGrain * (1.0 - 0.6 * l);
  float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  if (uDbg > 0.5) c = uDbg < 1.5 ? vec3(aoAt(vUv, z)) : uDbg < 2.5 ? texture2D(tBloom, vUv).rgb : texture2D(tShaft, vUv).rgb;
  gl_FragColor = vec4(c + (n - 0.5) / 255.0, 1.0);
}`;

const LEVELS = 5;
class PostChain {
  constructor(gfx) {
    this.gfx = gfx; this.G = gfx.G; const r = this.r = gfx.G.renderer;
    if (!r.capabilities.isWebGL2) throw new Error('WebGL2 needed');
    if (!r.extensions.has('EXT_color_buffer_float') && !r.extensions.has('EXT_color_buffer_half_float')) throw new Error('no float targets');
    const half = { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
    const depth = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType);
    this.main = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: Math.min(gfx.caps.msaa, r.capabilities.maxSamples || 4), depthTexture: depth });
    this.main.texture.name = 'gfx.main';
    const byte = { type: THREE.UnsignedByteType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter };
    this.ao = [new THREE.WebGLRenderTarget(4, 4, byte), new THREE.WebGLRenderTarget(4, 4, byte)];
    this.sh = [new THREE.WebGLRenderTarget(4, 4, half), new THREE.WebGLRenderTarget(4, 4, half)];
    this.eye = [0, 1].map(() => new THREE.WebGLRenderTarget(1, 1, { ...half, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter })); this.dof = gfx.caps.ao ? new THREE.WebGLRenderTarget(4, 4, half) : null;
    this.mips = []; for (let i = 0; i < LEVELS; i++) this.mips.push(new THREE.WebGLRenderTarget(4, 4, half));
    const V2 = () => ({ value: new THREE.Vector2() }), V3 = () => ({ value: new THREE.Vector3() }), F = (v = 0) => ({ value: v }), T = (t = null) => ({ value: t });
    const D = this.shared = { tDepth: T(depth), uCam: { value: new THREE.Vector4() } }, main = T(this.main.texture), sunV = this.sunV = V3();
    this.mats = {
      ao: this._mat('ao', AO_FS, { ...D, uFull: V2(), uAO: { value: new THREE.Vector4() } }),
      aoBlur: this._mat('aoBlur', AO_BLUR_FS, { tMap: T(), uDir: V2() }),
      mask: this._mat('shaftMask', SHAFT_MASK_FS, { ...D, tMap: main, uTexel: V2(), uSunV: sunV }),
      shaft: this._mat('shaftBlur', SHAFT_BLUR_FS, { tMap: T(), uSun: V2(), uStep: F(), uAsp: F(1.7) }),
      eye: this._mat('eye', EYE_FS, { tMap: T(), tPrev: T(), uRate: F(1) }), ...(this.dof ? { dof: this._mat('dof', DOF_FS, { ...D, tMap: main, uTexel: V2(), uFoc: { value: new THREE.Vector4() } }) } : {}),
      down: this._mat('bloomDown', DOWN_FS, { tMap: T(), uTexel: V2(), uThr: V3() }),
      up: this._mat('bloomUp', UP_FS, { tMap: T(), uTexel: V2(), uK: F(1) }, { blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, transparent: true }),
      comp: this._mat('composite', COMP_FS.replaceAll('SSR_STEPS', String(gfx.caps.ssr || 0)).replaceAll('SSR_GROW', gfx.caps.ssr > 20 ? '1.26' : '1.42'), { tGrid: T(), uGrid: { value: new THREE.Vector4() }, ...D, tMap: main, tAO: T(this.ao[0].texture), tBloom: T(this.mips[0].texture), tShaft: T(this.sh[0].texture), tLum: T(this.mips[3].texture), tWet: T(this.mips[2].texture), tDof: T(this.dof?.texture || null), tEye: T(this.eye[0].texture), uFoc: { value: new THREE.Vector4() }, uEye: V3(), uGrain: F(0), uTexel: V2(), uAoSize: V2(), uFx: V3(),
        uShaftCol: V3(), uSunV: sunV, uSunC: V3(), uUpV: V3(), uShT: V3(), uHiT: V3(), uAoTint: V3(), uScat: { value: new THREE.Vector4() }, uExp: F(1), uSat: F(1), uVig: F(0), uCon: F(1), uFill: F(0), uCla: F(0), uCS: { value: new THREE.Vector4() }, uFl: { value: new THREE.Vector4() }, uCloud: { value: new THREE.Vector4() }, uWet: { value: new THREE.Vector4() }, uCamM: { value: new THREE.Matrix3() }, uVP: { value: new THREE.Matrix4() }, uCamP: V3(), uPV: { value: new THREE.Matrix4() }, uMB: { value: new THREE.Vector4() }, uMist: { value: new THREE.Vector4() }, uCT: F(0), uDbg: F(0), uSharp: F(0), uAspect: F(1.7) }),
    };
    // one big triangle, drawn with a plain camera: a single draw call per pass
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 3, 0, -1, -1, 0, 3, -1, 0], 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 2, 0, 0, 2, 0], 2));
    this.tri = new THREE.Mesh(g, this.mats.comp); this.tri.frustumCulled = false;
    this.quad = new THREE.Scene(); this.quad.add(this.tri); this.quad.matrixWorldAutoUpdate = false;
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.L = {}; for (const k in LOOKS.day) this.L[k] = Array.isArray(LOOKS.day[k]) ? [1, 1, 1] : 1;
    const s = r.getSize(new THREE.Vector2()); this.setSize(s.x, s.y);
  }
  _mat(name, fragmentShader, uniforms, extra = {}) {
    const m = new THREE.ShaderMaterial({ uniforms, vertexShader: VS, fragmentShader, depthTest: false, depthWrite: false, toneMapped: false, fog: false, blending: THREE.NoBlending, ...extra });
    m.name = 'gfx-' + name; return m;
  }
  setSize(w, h) {
    const pr = Math.min(this.r.getPixelRatio(), this.gfx.caps.maxPixelRatio), W = Math.max(8, Math.round(w * pr)), H = Math.max(8, Math.round(h * pr));
    if (W === this.W && H === this.H) return;
    this.W = W; this.H = H;
    const d = (n) => [Math.max(2, Math.ceil(W / n)), Math.max(2, Math.ceil(H / n))];
    this.main.setSize(W, H);
    for (const t of this.ao) t.setSize(...d(2));
    for (const t of this.sh) t.setSize(...d(4)); if (this.dof) { this.dof.setSize(...d(2)); this.mats.dof.uniforms.uTexel.value.set(1 / W, 1 / H).multiplyScalar(H / 720); }
    this.mips.forEach((t, i) => t.setSize(...d(2 << i)));
    const M = this.mats;
    M.ao.uniforms.uFull.value.set(W, H); M.comp.uniforms.uTexel.value.set(1 / W, 1 / H); M.comp.uniforms.uAoSize.value.set(this.ao[0].width, this.ao[0].height);
    M.mask.uniforms.uTexel.value.set(1 / W, 1 / H); M.comp.uniforms.uAspect.value = M.shaft.uniforms.uAsp.value = W / H;
  }
  _pass(mat, target) { this.tri.material = mat; this.r.setRenderTarget(target); this.r.render(this.quad, this.cam); }

  // compiles every pass once; returns a message when one of them does not work on this GPU
  selfTest() {
    const r = this.r, gl = r.getContext(), prev = r.debug.onShaderError, check = r.debug.checkShaderErrors, bad = [];
    r.debug.checkShaderErrors = true;
    r.debug.onShaderError = (g, prog, vs, fs) => { bad.push((g.getShaderInfoLog(fs) || g.getShaderInfoLog(vs) || g.getProgramInfoLog(prog) || 'shader').trim().slice(0, 300)); };
    const ac = r.autoClear, M = this.mats;
    try {
      while (gl.getError() !== gl.NO_ERROR) { /* forget older errors */ }
      r.setRenderTarget(this.main); r.clear();
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) bad.push('main target incomplete');
      r.autoClear = false;
      M.eye.uniforms.tMap.value = this.main.texture; M.eye.uniforms.tPrev.value = this.mips[2].texture; M.aoBlur.uniforms.tMap.value = M.shaft.uniforms.tMap.value = M.down.uniforms.tMap.value = M.up.uniforms.tMap.value = this.main.texture;
      // the composite goes to a target it does not read: a feedback loop would count as an error
      for (const [m, t] of [[M.ao, this.ao[0]], [M.aoBlur, this.ao[1]], [M.mask, this.sh[0]], [M.shaft, this.sh[1]], [M.down, this.mips[0]], [M.up, this.mips[1]], [M.eye, this.eye[1]], ...(this.dof ? [[M.dof, this.dof]] : []), [M.comp, this.sh[1]]]) {
        this._pass(m, t);
        if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) bad.push(m.name + ' target incomplete');
      }
      const e = gl.getError(); if (e !== gl.NO_ERROR && e !== gl.CONTEXT_LOST_WEBGL) bad.push('GL error ' + e);
    } finally { r.autoClear = ac; r.setRenderTarget(null); r.debug.onShaderError = prev; r.debug.checkShaderErrors = check; }
    return bad[0] || null;
  }
  // pre-warm the scene's programs for the variant actually used (drawn into the main target)
  compile() { const r = this.r, prev = r.getRenderTarget(); r.setRenderTarget(this.main); try { r.compile(this.G.scene, this.G.camera); } finally { r.setRenderTarget(prev); } }

  // looks by hour, weather and place blended into this.L
  _blend() {
    const g = this.gfx.grade, L = this.L, night = clamp(g.night, 0, 1), sun = clamp(g.sunset, 0, 1) * (1 - night), rain = g.indoors ? 0 : this.gfx._wx.sky * 0.8;
    for (const k in L) {
      const f = (i) => {
        const v = (n) => (i < 0 ? LOOKS[n][k] : LOOKS[n][k][i]);
        if (g.indoors) return v('indoors');
        return lerp(lerp(lerp(v('day'), v('sunset'), sun), v('night'), night), v('rain'), rain * (1 - night * 0.6));
      };
      if (Array.isArray(L[k])) for (let i = 0; i < 3; i++) L[k][i] = f(i); else L[k] = f(-1);
    }
    return L;
  }

  render() {
    const { r, G, gfx, mats: M } = this, inf = r.info, ar = inf.autoReset, ac = r.autoClear;
    // keep renderer.info meaningful (scene + post passes of this frame) instead of only the last pass
    if (ar) { inf.reset(); inf.autoReset = false; }
    try {
      r.setRenderTarget(this.main); r.render(G.scene, G.camera);
      r.autoClear = false;
      this._effects();
    } finally { inf.autoReset = ar; r.autoClear = ac; r.setRenderTarget(null); }
  }
  _effects() {
    const { G, gfx, mats: M } = this, cam = G.camera, W = G.world, look = gfx.look, g = gfx.grade, L = this._blend(), C = M.comp.uniforms;
    const ty = Math.tan(cam.fov * Math.PI / 360) / (cam.zoom || 1);
    this.shared.uCam.value.set(cam.near, cam.far, ty * cam.aspect, ty);
    const e = W?.sunDir ? W.sunDir.y : 1, out = !g.indoors, sky = gfx._wx.sky, haze = gfx.weather.haze;
    // sun in view space
    const sunV = this.sunV.value.copy(W?.sunDir || UP).transformDirection(cam.matrixWorldInverse);
    // --- ambient occlusion
    const aoOn = gfx.caps.ao && look.ao > 0;
    if (aoOn) {
      M.ao.uniforms.uAO.value.set(g.indoors ? 0.9 : look.aoRadius, look.ao, 120, 240); this._pass(M.ao, this.ao[0]);
      const B = M.aoBlur.uniforms, a = this.ao[0];
      B.tMap.value = this.ao[0].texture; B.uDir.value.set(1 / a.width, 0); this._pass(M.aoBlur, this.ao[1]);
      B.tMap.value = this.ao[1].texture; B.uDir.value.set(0, 1 / a.height); this._pass(M.aoBlur, this.ao[0]);
    }
    // --- sun shafts: only outdoors, with a low sun in front of the camera
    let sk = 0;
    if (out && gfx.caps.shafts && sunV.z < -0.12) {
      const low = smoothstep(-0.03, 0.04, e) * (1 - smoothstep(0.3, 0.6, e) * 0.85), sx = sunV.x / -sunV.z / (ty * cam.aspect), sy = sunV.y / -sunV.z / ty;
      const edge = 1 - smoothstep(1.0, 2.0, Math.max(Math.abs(sx), Math.abs(sy)));
      sk = low * edge * (1 + haze * 0.8) * (1 - 0.9 * sky) * look.shafts;
      if (sk > 0.02) {
        this._pass(M.mask, this.sh[0]);
        const S = M.shaft.uniforms; S.uSun.value.set(sx * 0.5 + 0.5, sy * 0.5 + 0.5);
        S.tMap.value = this.sh[0].texture; S.uStep.value = 0.9 / 8; this._pass(M.shaft, this.sh[1]);
        S.tMap.value = this.sh[1].texture; S.uStep.value = 0.9 / 64; this._pass(M.shaft, this.sh[0]);
      } else sk = 0;
    }
    // --- bloom pyramid
    const D = M.down.uniforms, thr = Math.max(0.05, g.threshold);
    let src = this.main;
    for (let i = 0; i < LEVELS; i++) {
      D.tMap.value = src.texture; D.uTexel.value.set(1 / src.width, 1 / src.height); D.uThr.value.set(thr, thr * 0.35, i === 0 ? 1 : 0);
      this._pass(M.down, this.mips[i]); src = this.mips[i];
    }
    const U = M.up.uniforms, wide = lerp(0.75, 1.0, clamp(g.radius, 0, 1)); let norm = 1, k = 1;
    for (let i = 1; i < LEVELS; i++) norm += (k *= wide);
    for (let i = LEVELS - 1; i > 0; i--) {
      const m = this.mips[i]; U.tMap.value = m.texture; U.uTexel.value.set(1 / m.width, 1 / m.height); U.uK.value = wide; this._pass(M.up, this.mips[i - 1]);
    }
    // --- the eye: in shade it opens, in the glare of the beach it closes. At once after a cut, slowly otherwise
    { const E = M.eye.uniforms, now = performance.now() / 1000, dt = clamp(now - (this._eyeT || 0), 0, 1), cp = cam.matrixWorld.elements, q = this._eyeP || (this._eyeP = new THREE.Vector3(1e9, 0, 0)), cut = Math.hypot(q.x - cp[12], q.y - cp[13], q.z - cp[14]) > 9; q.set(cp[12], cp[13], cp[14]); this._eyeT = now;
      E.tMap.value = this.mips[3].texture; E.tPrev.value = this.eye[0].texture; E.uRate.value = cut || !this._eyeOn ? 1 : 1 - Math.exp(-dt * 1.7); this._eyeOn = true; this._pass(M.eye, this.eye[1]); this.eye.reverse(); C.tEye.value = this.eye[0].texture;
      const nf = clamp(g.night, 0, 1); C.uEye.value.set(look.eye * (g.indoors ? 0.3 : lerp(lerp(0.42, 0.18, clamp(g.sunset, 0, 1)), 0.12, nf)), lerp(-1.25, -2.6, nf), g.indoors ? 0.5 : 0.75); }
    // --- the lens of the scenes
    { const rig = G.cameraRig, cin = rig?.cinematic, on = this.dof && look.dof && cin && (G.state.phase === 'cutscene' || G.missions?._seq || G.intro?.active) && G.settings.blur !== 'off'; let f = 0, k = 0; if (on) { const a = cin.lookAt, e = cam.matrixWorld.elements; f = Math.max(0.6, Math.hypot(a.x - e[12], a.y - e[13], a.z - e[14])); k = (1 - smoothstep(6, 15, f)) * look.dof; }
      this._foc = f ? (this._foc && Math.abs(this._foc - f) < 2.5 ? lerp(this._foc, f, 0.2) : f) : 0; C.uFoc.value.set(this._foc || 1, k > 0.05 ? k : 0, 0.13, 0); if (k > 0.05) { M.dof.uniforms.uFoc.value.copy(C.uFoc.value); this._pass(M.dof, this.dof); } C.uGrain.value = on ? 0.03 * look.grain : 0; }
    // --- composite
    C.uFx.value.set(aoOn ? 1 : 0, sk, g.bloom * 3.2 * look.bloom / norm);
    const sc = W?.U?.uSunCol?.value;
    if (sc) { C.uSunC.value.set(sc.r, sc.g, sc.b); C.uShaftCol.value.set(0.3 + sc.r * 0.7, 0.3 + sc.g * 0.7, 0.3 + sc.b * 0.7).multiplyScalar(0.32); }
    C.uAoTint.value.set(0.92, 0.94, 1.06);
    const day = out ? smoothstep(-0.05, 0.03, e) : 0;
    C.uScat.value.set(day * lerp(0.10, 0.50, clamp(g.sunset, 0, 1)) * (1 + haze * 0.4) * look.scatter, 520, cam.position.y, 0.012);
    C.uUpV.value.set(0, 1, 0).transformDirection(cam.matrixWorldInverse);
    C.uShT.value.fromArray(L.sh); C.uHiT.value.fromArray(L.hi); C.uCon.value = L.con; C.uFill.value = L.fill * look.fill; C.uCla.value = L.cla;
    C.uSat.value = 1 + (g.sat * L.sat - 1) * 1.0; C.uVig.value = g.vig; C.uExp.value = this.r.toneMappingExposure * L.exp; C.uSharp.value = look.sharpen;
    const fc = G.scene.fog?.color; if (fc) C.uCloud.value.set(fc.r, fc.g, fc.b, out ? sky * 0.82 : 0);
    const damp = gfx.caps.ao ? 0.3 * clamp(g.night || 0, 0, 1) : 0, wet = out ? Math.max(gfx.weather.wet * look.wet, damp) : 0; // warm nights leave the streets a little damp: neon and lamps show in them
    const cs = out && look.clouds ? smoothstep(0.02, 0.22, e) * (1 - sky) * 0.85 : 0; C.uCS.value.set(cs, G.time.t % 3600, 0.012, 0.0055);
    { const inF = out && gfx.caps.shafts && sunV.z < -0.12, fx = inF ? sunV.x / -sunV.z / (ty * cam.aspect) : 9, fy = inF ? sunV.y / -sunV.z / ty : 9; C.uFl.value.set(fx * 0.5 + 0.5, fy * 0.5 + 0.5, Math.max(Math.abs(fx), Math.abs(fy)) < 1.02 ? smoothstep(-0.02, 0.05, e) * (1 - sky) * look.flare : 0, 0); }
    if (fc) { const l = Math.max(fc.r * 0.2126 + fc.g * 0.7152 + fc.b * 0.0722, 1e-3); C.uWet.value.set(fc.r / l, fc.g / l, fc.b / l, wet); }
    if (wet > 0 && W?.lampGridTex) { C.tGrid.value = W.lampGridTex; C.uGrid.value.copy(W.U.uLampRect.value); }
    // speed: only at the wheel, from 60 km/h, never on cuts of the camera
    { const v = G.player?.vehicle, sp = v ? Math.abs(v.speed) : 0, m = this._pv || (this._pv = new THREE.Matrix4()), p = this._pp || (this._pp = new THREE.Vector3()), e = cam.matrixWorld.elements, jump = Math.hypot(p.x - e[12], p.y - e[13], p.z - e[14]); C.uPV.value.copy(m); m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); p.set(e[12], e[13], e[14]);
      const k = out && v && look.blur && G.settings.blur !== 'off' && jump < 6 ? smoothstep(15, 45, sp) * 0.85 : 0; C.uMB.value.set(k, v ? Math.hypot(v.position.x - e[12], v.position.y - e[13], v.position.z - e[14]) + (v.length || 4) * 0.62 : 0, 0, 0); }
    const hr = G.time.hour, mist = out && look.mist ? smoothstep(4.5, 6.2, hr) * (1 - smoothstep(7.6, 10.2, hr)) * 0.78 * (1 - sky * 0.5) : 0; if (fc) C.uMist.value.set(fc.r * 1.06, fc.g * 1.03, fc.b, mist);
    C.uCT.value = out && gfx.caps.ao && look.contact ? smoothstep(0.06, 0.2, e) * (1 - sky) * look.contact : 0;
    { C.uCamM.value.setFromMatrix4(cam.matrixWorld); C.uCamP.value.setFromMatrixPosition(cam.matrixWorld); C.uVP.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); }
    C.uDbg.value = look.debug;
    this._pass(M.comp, null);
  }
  dispose() {
    for (const t of [this.main, ...this.eye, ...(this.dof ? [this.dof] : []), ...this.ao, ...this.sh, ...this.mips]) t.dispose();
    this.main.depthTexture?.dispose(); for (const k in this.mats) this.mats[k].dispose(); this.tri.geometry.dispose();
  }
}
