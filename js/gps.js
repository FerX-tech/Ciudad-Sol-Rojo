// GPS: works out a route that keeps to the streets and paints it on the road ahead as moving arrows. The radar and the big map
// (hud.js) draw the same G.gps.route: flat [x, z, ...] from the player to the destination. `turn` = next bend, for the panel.
import * as THREE from 'three';
import { clamp, lerp, smoothstep } from './util.js';

const AHEAD = 150, MAXP = 190, STEP = 2.2;
const A0 = [0, 0], A1 = [0, 0], A2 = [0, 0], B0 = [0, 0], B1 = [0, 0], B2 = [0, 0]; // points of the line, written over and over
export class Gps {
  constructor(G) { this.G = G; this.route = []; this.dist = 0; this.turn = null; this.t = 0; this.key = ''; this.color = '#ffd23f'; this.fade = 0; }
  init() {
    const G = this.G; this.nodes = new Map(G.world.nodes.map((n) => [n.id, n]));
    const geo = this.geo = new THREE.BufferGeometry(), n = MAXP * 2, ix = [];
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage)); geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2).setUsage(THREE.DynamicDrawUsage));
    for (let i = 0; i < MAXP - 1; i++) { const a = i * 2; ix.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } geo.setIndex(ix);
    this.mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8, toneMapped: false,
      uniforms: { uT: { value: 0 }, uC: { value: new THREE.Color('#ffd23f') }, uA: { value: 0 }, uL: { value: AHEAD } },
      vertexShader: 'varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying vec2 vU; uniform float uT, uA, uL; uniform vec3 uC;
        void main(){ float x = abs(vU.x); float s = fract((vU.y + x * 1.5 - uT * 7.0) / 5.0);
          float ch = smoothstep(0.0, 0.05, s) * (1.0 - smoothstep(0.30, 0.36, s)) * (1.0 - smoothstep(0.80, 0.88, x));
          float ed = smoothstep(0.90, 0.93, x) * (1.0 - smoothstep(0.97, 1.0, x));
          float a = max(max(ch * 0.85, ed * 0.6), 0.13 * (1.0 - smoothstep(0.96, 1.0, x)));
          a *= uA * smoothstep(3.0, 11.0, vU.y) * (1.0 - smoothstep(uL * 0.6, uL, vU.y));
          gl_FragColor = vec4(uC * (0.9 + 0.5 * ch), a); if (a < 0.01) discard; }` });
    this.mesh = new THREE.Mesh(geo, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 3; this.mesh.visible = false; G.scene.add(this.mesh);
  }
  // closest street to a point: the foot of the perpendicular and the corners at its ends
  _snap(x, z) {
    let b = null, bd = 1e18;
    for (const r of this.G.world.roads) { const dx = r.bx - r.ax, dz = r.bz - r.az, L = dx * dx + dz * dz || 1, k = clamp(((x - r.ax) * dx + (z - r.az) * dz) / L, 0, 1), px = r.ax + dx * k, pz = r.az + dz * k, d = (px - x) ** 2 + (pz - z) ** 2; if (d < bd) { bd = d; b = { x: px, z: pz, r, k, d: 0 }; } }
    if (b) b.d = Math.sqrt(bd); return b;
  }
  find(sx, sz, tx, tz, heading = null) {
    const S = this._snap(sx, sz), T = this._snap(tx, tz); if (!S || !T) return [sx, sz, tx, tz];
    if (S.r === T.r || Math.hypot(tx - sx, tz - sz) < 25) return [sx, sz, S.x, S.z, T.x, T.z, tx, tz];
    const N = this.nodes, g = new Map(), from = new Map(), done = new Set(), open = [], end = new Map(), h = (n) => Math.hypot(n.x - T.x, n.z - T.z);
    for (const id of [T.r.a, T.r.b]) { const n = N.get(id); end.set(id, Math.hypot(n.x - T.x, n.z - T.z)); }
    // turning round in the middle of the street costs a little: at speed the way ahead is preferred
    for (const id of [S.r.a, S.r.b]) { const n = N.get(id); let c = Math.hypot(n.x - S.x, n.z - S.z); if (heading !== null && (n.x - S.x) * Math.sin(heading) + (n.z - S.z) * Math.cos(heading) < 0) c += 45; g.set(id, c); open.push(id); }
    let best = 1e18, last = null;
    while (open.length) {
      let bi = 0; for (let i = 1; i < open.length; i++) if (g.get(open[i]) + h(N.get(open[i])) < g.get(open[bi]) + h(N.get(open[bi]))) bi = i;
      const id = open.splice(bi, 1)[0], n = N.get(id), c = g.get(id); if (c + h(n) >= best) break; done.add(id);
      if (end.has(id) && c + end.get(id) < best) { best = c + end.get(id); last = id; }
      for (const l of n.links) { if (done.has(l)) continue; const m = N.get(l), q = c + Math.hypot(m.x - n.x, m.z - n.z); if (!g.has(l) || q < g.get(l)) { if (!g.has(l)) open.push(l); g.set(l, q); from.set(l, id); } }
    }
    if (last === null) return [sx, sz, tx, tz];
    const p = []; for (let id = last; id !== undefined; id = from.get(id)) { const n = N.get(id); p.push([n.x, n.z]); } p.reverse();
    return [sx, sz, S.x, S.z, ...p.flat(), T.x, T.z, tx, tz];
  }
  // called by hud.js several times a second with the destination (or null)
  plan(t, color, dt) {
    const P = this.G.player; if (color) this.color = color;
    if (!t || !P) { this.route.length = 0; this.turn = null; this.key = ''; return this.route; }
    this.t -= dt; const px = P.position.x, pz = P.position.z, v = P.vehicle;
    if (v?.air || v?.boat || P.motion) { this.route = [px, pz, t.x, t.z]; this.key = ''; this.dist = Math.hypot(t.x - px, t.z - pz); this.turn = null; return this.route; }
    const key = Math.round(t.x) + ',' + Math.round(t.z);
    if (this.t <= 0 || key !== this.key) { this.t = 1; this.key = key; this.route = this._clean(this.find(px, pz, t.x, t.z, v && Math.abs(v.speed) > 5 ? v.heading : null)); }
    const R = this.route; if (R.length >= 4) { R[0] = px; R[1] = pz; }
    let d = 0; this.turn = null;
    for (let i = 2; i < R.length; i += 2) { const ax = R[i] - R[i - 2], az = R[i + 1] - R[i - 1], l = Math.hypot(ax, az); d += l; if (!this.turn && i > 2 && i + 2 < R.length && l > 1) { const bx = R[i + 2] - R[i], bz = R[i + 3] - R[i + 1], m = Math.hypot(bx, bz); if (m > 8) { const s = (ax * bz - az * bx) / (l * m), c = (ax * bx + az * bz) / (l * m); if (Math.abs(s) > 0.5 || c < -0.3) this.turn = { d, dir: c < -0.5 ? 'back' : s > 0 ? 'right' : 'left' }; } } }
    this.dist = d; return R;
  }
  // drops repeated points and corners that are not corners
  _clean(r) {
    const o = [r[0], r[1]]; for (let i = 2; i < r.length; i += 2) if (Math.hypot(r[i] - o[o.length - 2], r[i + 1] - o[o.length - 1]) > 0.6) o.push(r[i], r[i + 1]);
    for (let i = 2; i + 2 < o.length;) { const ax = o[i] - o[i - 2], az = o[i + 1] - o[i - 1], bx = o[i + 2] - o[i], bz = o[i + 3] - o[i + 1]; if (i > 2 && Math.abs(ax * bz - az * bx) < 0.02 * Math.hypot(ax, az) * Math.hypot(bx, bz) && ax * bx + az * bz > 0) o.splice(i, 2); else i += 2; }
    return o;
  }
  update(dt) {
    const G = this.G, P = G.player, R = this.route, v = P?.vehicle, on = G.settings.gpsLine !== false && G.state.phase === 'playing' && !G.world.space && R.length >= 6 && !v?.air && !v?.boat && !P?.motion && this.dist > 18;
    this.fade = clamp(this.fade + (on ? dt : -dt) * 2.5, 0, 1); this.mesh.visible = this.fade > 0.01; if (!this.mesh.visible || !on) { this.mat.uniforms.uA.value = this.fade * 0.8; return; }
    this.mat.uniforms.uT.value += dt * (0.55 + Math.min(1.2, Math.abs(v?.speed || 0) * 0.03)); this.mat.uniforms.uA.value = this.fade * lerp(0.62, 0.85, 1 - (G.world.nightFactor || 0)); this.mat.uniforms.uC.value.set(this.color);
    const len = v ? AHEAD : 70, w = v ? 0.95 : 0.42; this.mat.uniforms.uL.value = Math.min(len, this.dist);
    // walk along the route with rounded corners, keeping to the right-hand lane when driving
    const pos = this.geo.attributes.position, uv = this.geo.attributes.uv, lane = v ? (G.world.laneOffset || 3) : 0; let n = 0, s = 0, px = 0, pz = 0;
    const pt = (d, o) => { let q = d; for (let i = 2; i < R.length; i += 2) { const ax = R[i] - R[i - 2], az = R[i + 1] - R[i - 1], l = Math.hypot(ax, az) || 1e-3; if (q <= l || i + 2 >= R.length) { const k = Math.min(1, q / l); o[0] = R[i - 2] + ax * k; o[1] = R[i - 1] + az * k; return o; } q -= l; } o[0] = R[0]; o[1] = R[1]; return o; };
    const mid = (d, o) => { const a = pt(Math.max(0, d - 4.5), A0), b = pt(d, A1), c = pt(d + 4.5, A2); o[0] = (a[0] + b[0] * 2 + c[0]) / 4; o[1] = (a[1] + b[1] * 2 + c[1]) / 4; return o; };
    for (let d = 0; n < MAXP && d <= Math.min(len, this.dist); d += STEP) {
      mid(d, B0); const x = B0[0], z = B0[1], a = mid(Math.max(0, d - 2), B1), b = mid(d + 2, B2); let tx = b[0] - a[0], tz = b[1] - a[1]; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
      const near = smoothstep(4, 16, d) * (1 - smoothstep(this.dist - 14, this.dist - 3, d)), nx = -tz, nz = tx, cx = x + nx * lane * near, cz = z + nz * lane * near; if (n) s += Math.hypot(cx - px, cz - pz); px = cx; pz = cz;
      const y = (G.world.groundHeightAt?.(cx, cz) || 0) + 0.05; pos.setXYZ(n * 2, cx - nx * w, y, cz - nz * w); pos.setXYZ(n * 2 + 1, cx + nx * w, y, cz + nz * w); uv.setXY(n * 2, -1, s); uv.setXY(n * 2 + 1, 1, s); n++;
    }
    this.geo.setDrawRange(0, Math.max(0, n - 1) * 6); pos.needsUpdate = uv.needsUpdate = true;
  }
}
