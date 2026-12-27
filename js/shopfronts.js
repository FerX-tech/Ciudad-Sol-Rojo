// Real shop fronts. The facades far away are painted; the premises near the player are not: this module opens a hole in the wall
// (world.U.uHole, cut in the facade shader) and puts there what belongs in it: frame, glass, a door leaf that swings as somebody
// comes near and, behind them, the very room interiors.js builds for that door (interiors.preview, cropped to what can be
// seen). Walking through the door leads to the same room (interiors._walkThrough), so nothing changes on the way in.
import * as THREE from 'three';
import { clamp, damp, lerp } from './util.js';

const _box = new THREE.Box3();
const Y0 = 0.15, HW = 1.865, TOP = 3.41, DOOR_T = -1.355; // half width of the opening, its top, and the door axis from its centre
const RANGE = 30, _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1), _c = new THREE.Color(), HID = new THREE.Matrix4().makeScale(0, 0, 0);

function merge(list) { // [w, h, d, x, y, z, colour]
  const p = [], n = [], c = [];
  for (const [w, h, d, x, y, z, col] of list) { const g = new THREE.BoxGeometry(w, h, d).toNonIndexed(); g.translate(x, y, z); _c.set(col); p.push(...g.attributes.position.array); n.push(...g.attributes.normal.array); for (let i = 0; i < 36; i++) c.push(_c.r, _c.g, _c.b); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); return g;
}
// frames: +x = to the right seen from the street, +z = out of the wall. s = side of the door (-1 left, 1 right)
const ALU = '#4d545b', STONE = '#bdb5a8', POST = '#ece6da';
const frameGeo = (s) => { const d = s * -DOOR_T, w0 = s < 0 ? -0.82 : -HW, w1 = s < 0 ? HW : 0.82, wc = (w0 + w1) / 2, ww = w1 - w0; return merge([
  [ww, 0.4, 0.3, wc, Y0 + 0.17, -0.1, STONE], [ww + 0.04, 0.05, 0.42, wc, Y0 + 0.395, -0.06, '#e9e4dc'], // riser and sill
  [0.1, TOP - 0.1, 0.2, d + s * -0.53, (TOP + 0.1) / 2, -0.06, POST], [0.05, TOP - 0.1, 0.2, d + s * 0.49, (TOP + 0.1) / 2, -0.06, POST],
  [ww, 0.07, 0.1, wc, TOP - 0.035, -0.05, ALU], [ww, 0.05, 0.08, wc, 0.6, -0.05, ALU], [0.05, TOP - 0.6, 0.08, w0 + 0.03, 2.0, -0.05, ALU], [0.05, TOP - 0.6, 0.08, w1 - 0.03, 2.0, -0.05, ALU], [0.045, TOP - 0.6, 0.07, wc, 2.0, -0.05, ALU],
  [0.98, 0.07, 0.14, d, 2.37, -0.06, POST], [0.98, 0.06, 0.14, d, TOP - 0.03, -0.06, POST], [0.94, 0.03, 0.34, d, Y0 + 0.012, -0.12, '#8a8478'],
]); };
const leafGeo = () => merge([[0.1, 2.14, 0.05, 0.05, 1.07, 0, '#ffffff'], [0.1, 2.14, 0.05, 0.85, 1.07, 0, '#ffffff'], [0.7, 0.12, 0.05, 0.45, 2.08, 0, '#ffffff'], [0.7, 0.42, 0.05, 0.45, 0.21, 0, '#ffffff'], [0.7, 0.05, 0.055, 0.45, 1.0, 0, '#d8d8d8'],
  [0.03, 0.5, 0.03, 0.82, 1.1, 0.07, '#ffd98a'], [0.03, 0.5, 0.03, 0.82, 1.1, -0.07, '#ffd98a'], [0.03, 0.03, 0.14, 0.82, 0.86, 0, '#ffd98a'], [0.03, 0.03, 0.14, 0.82, 1.34, 0, '#ffd98a']]);
const pane = (w, h, x, y, z) => { const g = new THREE.PlaneGeometry(w, h); g.translate(x, y, z); return g.toNonIndexed(); };
const join = (gs) => { const g = new THREE.BufferGeometry(); for (const [k, n] of [['position', 3], ['normal', 3], ['uv', 2]]) g.setAttribute(k, new THREE.Float32BufferAttribute(gs.flatMap((q) => [...q.attributes[k].array]), n)); return g; };
const glassGeo = (s) => { const d = s * -DOOR_T, w0 = s < 0 ? -0.82 : -HW, w1 = s < 0 ? HW : 0.82; return join([pane(w1 - w0, TOP - 0.6, (w0 + w1) / 2, (TOP + 0.6) / 2, -0.05), pane(0.92, 0.98, d, 2.88, -0.06)]); };
const shutterGeo = () => { const L = [[3.74, 0.42, 0.34, 0, 3.2, -0.2, '#8d9399'], [0.07, 2.9, 0.12, -1.83, 1.55, -0.08, '#70767c'], [0.07, 2.9, 0.12, 1.83, 1.55, -0.08, '#70767c'], [3.66, 0.06, 0.06, 0, 2.52, -0.1, '#5a6066']]; for (let i = 0; i < 6; i++) L.push([3.66, 0.075, 0.05, 0, 2.6 + i * 0.09, -0.1, i & 1 ? '#8d9399' : '#a3a9ae']); return merge(L); };

export class Shopfronts {
  constructor(G) { this.G = G; this.bays = []; this.root = new THREE.Group(); this.cache = new Map(); this._t = 0; this._wait = 0; this.ready = false; this.enabled = true; }

  init() {
    const G = this.G, W = G.world, low = this.low = G.settings?.quality === 'low'; if (!W?.U?.uHole || !G.interiors?.preview) return;
    this.max = Math.min(12, G.q?.shops ?? (low ? 5 : 9)); if (!this.max) return; this.budget = low ? 26e3 : G.level === 'max' ? 80e3 : 42e3; this.root.name = 'shopfronts'; G.scene.add(this.root);
    // every painted bay with its opening, in a grid of 40 m
    this.grid = new Map(); let n = 0;
    for (const d of W.doors) {
      if (!d.bay) continue; const nx = Math.sin(d.heading), nz = Math.cos(d.heading), k = d.bay === 'l' ? 1 : d.bay === 'r' ? -1 : 0, o = k * -DOOR_T; // from the door to the centre, to the right seen from the street
      const b = { d, x: d.x + nz * o, z: d.z - nx * o, nx, nz, s: -k, room: null, open: 0, vis: false }; const key = Math.floor(b.x / 40) + ',' + Math.floor(b.z / 40); (this.grid.get(key) || this.grid.set(key, []).get(key)).push(b); n++;
    }
    this.count = n;
    // the rooms seen from outside keep their own light: neither the sun nor the street lamps reach them
    const base = G.interiors.roomMaterials(), M = base[0].clone(); M.name = 'interior-street'; this.uIn = { value: new THREE.Color(0.8, 0.76, 0.7) }; const prev = base[0].onBeforeCompile;
    M.onBeforeCompile = (sh, r) => { prev(sh, r); sh.uniforms.uIn = this.uIn; sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uIn;').replace('#include <opaque_fragment>', '{ vec3 nn = normalize( vWN ); outgoingLight = diffuseColor.rgb * uIn * ( 0.62 + 0.3 * nn.y + 0.12 * abs( nn.x ) ) + totalEmissiveRadiance; }\n#include <opaque_fragment>'); };
    M.customProgramCacheKey = () => 'interior-street' + low; this.mat = M; this.blend = base[1];
    const env = (m, k) => G.gfx?.registerEnvMaterial?.(m, k) || m, S = (o) => new THREE.MeshStandardMaterial(o);
    const trim = S({ vertexColors: true, roughness: 0.7 }), leaf = S({ vertexColors: true, roughness: 0.45 }), glass = env(S({ color: '#a8c4cc', transparent: true, opacity: 0.2, roughness: 0.03, metalness: 0.25, depthWrite: false, side: THREE.DoubleSide }), 1.5);
    const I = (g, m, ord = 0) => { const q = new THREE.InstancedMesh(g, m, this.max); q.count = 0; q.frustumCulled = false; q.renderOrder = ord; q.castShadow = false; q.receiveShadow = true; this.root.add(q); return q; };
    this.fr = { [-1]: I(frameGeo(-1), trim), 1: I(frameGeo(1), trim), 0: I(shutterGeo(), trim) }; this.gl = { [-1]: I(glassGeo(-1), glass, 4), 1: I(glassGeo(1), glass, 4) }; this.leaf = I(leafGeo(), leaf); this.lg = I(pane(0.7, 1.55, 0.45, 1.24, 0), glass, 4);
    this.leaf.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(this.max * 3).fill(1), 3);
    this.ready = true;
  }

  nearestEmpty(p) { let b = null, bd = 1e9; for (const L of this.grid.values()) for (const q of L) { if (q.d.kind !== 'local') continue; const d = Math.hypot(q.x - p.x, q.z - p.z); if (d < bd) { bd = d; b = q.d; } } return b; }

  // the bays to show: near, on the side of the wall he can see, open for business (empty units always are)
  _choose() {
    const G = this.G, P = G.player.position, C = G.camera.position, L = [], gx = Math.floor(P.x / 40), gz = Math.floor(P.z / 40);
    if (!G.world.space && P.y < 40) for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const b of this.grid.get(gx + i + ',' + (gz + j)) || []) {
      const dx = P.x - b.x, dz = P.z - b.z, r = Math.hypot(dx, dz); if (r > RANGE || dx * b.nx + dz * b.nz < -0.5 || (C.x - b.x) * b.nx + (C.z - b.z) * b.nz < 0) continue;
      if (b.bad || b.d.bay !== 'm' && !G.interiors.isOpen(b.d)) continue; b.r = r - (this.bays.includes(b) ? 3 : 0); L.push(b);
    }
    L.sort((a, b) => a.r - b.r); if (L.length > this.max) L.length = this.max;
    // the three nearest always; the others while the rooms fit in the budget of triangles (one not built yet counts as a typical one)
    let t = 0; for (let i = 0; i < L.length; i++) { t += this.cache.get(L[i].d.id)?.tris ?? 7000; if (i > 2 && t > this.budget) { L.length = i; break; } } return L;
  }
  _room(b) {
    const id = b.d.id; let c = this.cache.get(id); if (c) { this.cache.delete(id); this.cache.set(id, c); return c; }
    c = this.G.interiors.preview(b.d, this.mat, this.blend); if (!c) c = { group: new THREE.Group() }; c.tris = 0; c.group.traverse((m) => { const g = m.geometry; if (g) c.tris += (g.index || g.attributes.position).count / 3; });
    c.group.position.set(b.d.x, Y0, b.d.z); c.group.rotation.y = c.a || 0; c.group.visible = false; this.root.add(c.group); this.cache.set(id, c);
    if (b.bad = this._out(c.group)) { c.group.traverse((m) => m.geometry?.dispose()); this.root.remove(c.group); this.cache.delete(id); return null; }
    const cap = this.low ? 10 : 22; for (const [k, o] of this.cache) { if (this.cache.size <= cap) break; if (this.bays.some((q) => q.d.id === k)) continue; o.group.traverse((m) => m.geometry?.dispose()); this.root.remove(o.group); this.cache.delete(k); }
    return c;
  }

  // does this room stick out of its building? At corners and passages it would stand out in the open: that front stays painted
  _out(g) {
    const W = this.G.world, B = _box.setFromObject(g), a = B.min, b = B.max, m = 0.45; if (B.isEmpty()) return false;
    for (let x = a.x + m; x <= b.x - m + 0.01; x += Math.max(0.5, (b.x - a.x - 2 * m) / 5)) for (let z = a.z + m; z <= b.z - m + 0.01; z += Math.max(0.5, (b.z - a.z - 2 * m) / 5)) if (!W.collideAt(x, z, 0.05, 1.5).hit && this._seen(x, z)) return true;
    return false;
  }
  // is there pavement or road within two metres, with no wall between? A closed courtyard has none: nobody sees what stands there
  _seen(x, z) { const W = this.G.world; for (const [i, j] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) for (let d = 0; d < 2; d += 0.6) { const a = x + i * d, b = z + j * d; if (W.collideAt(a, b, 0.05, 1.5).hit) break; if (W.isSidewalk(a, b) || W.isRoad(a, b)) return true; } return false; }

  update(dt) {
    if (!this.ready || !(dt >= 0)) return; const G = this.G, U = G.world.U, space = !!G.world.space; this.root.visible = !space && this.enabled; if (space || !this.enabled) { U.uHoleN.value = 0; return; }
    this._t -= dt; if (this._t <= 0) { this._t = 0.25; this._next = this._choose(); }
    // a new room is built only every few frames (4-20 ms each); the painted front stays until it is ready
    const next = this._next || [], fast = Math.abs(G.player.vehicle?.speed || 0) > 14; for (const b of next) { if (b.bad || this.bays.includes(b)) continue; if (!this.cache.has(b.d.id)) { if (this._wait > 0 || fast) continue; this._wait = 3; } const room = this._room(b); if (!room) continue; b.room = room; this.bays.push(b); }
    this._wait--; for (let i = this.bays.length - 1; i >= 0; i--) if (!next.includes(this.bays[i])) { const b = this.bays[i]; b.room.group.visible = false; b.room = null; b.open = 0; this.bays.splice(i, 1); }
    while (this.bays.length > this.max) { const b = this.bays.shift(); b.room.group.visible = false; b.room = null; }
    const night = G.world.nightFactor || 0; this.uIn.value.setRGB(lerp(0.86, 0.95, night), lerp(0.82, 0.8, night), lerp(0.76, 0.62, night));
    const P = G.player, px = P.position.x, pz = P.position.z, onFoot = !P.vehicle && P.position.y < 2; let hn = 0, k = { [-1]: 0, 0: 0, 1: 0 }, ln = 0;
    for (const b of this.bays) {
      U.uHole.value[hn++].set(b.x, b.z, b.nx, b.nz); b.room.group.visible = true;
      _q.setFromEuler(_e.set(0, b.d.heading, 0)); _m.compose(_v.set(b.x, 0, b.z), _q, _s); this.fr[b.s].setMatrixAt(k[b.s], _m); if (b.s) this.gl[b.s].setMatrixAt(k[b.s], _m); k[b.s]++; if (!b.s) continue;
      const near = onFoot ? Math.hypot(px - b.d.x, pz - b.d.z) : 9, was = b.open; b.open = damp(b.open, clamp((2.3 - near) / 1.1, 0, 1), 7, dt); if (was < 0.08 && b.open >= 0.08) G.audio?.play?.('door', { position: { x: b.d.x, y: 1, z: b.d.z }, volume: 0.25, pitch: 1.3 });
      // hinge on the side away from the window; the leaf opens inwards
      const hx = b.s * (-DOOR_T + 0.45); _q.setFromEuler(_e.set(0, b.d.heading + (b.s > 0 ? Math.PI : 0) + b.s * -b.open * 1.45, 0)); _m.compose(_v.set(b.x + b.nz * hx - b.nx * 0.07, Y0 + 0.02, b.z - b.nx * hx - b.nz * 0.07), _q, _s);
      this.leaf.setMatrixAt(ln, _m); this.lg.setMatrixAt(ln, _m); _c.set(b.d.band || '#8a5a2b'); const l = _c.getHSL({}).l; if (l < 0.18) _c.lerp(new THREE.Color('#8a7a90'), 0.4); this.leaf.setColorAt(ln++, _c);
    }
    U.uHoleN.value = hn; const fin = (m, n) => { m.count = n; m.visible = n > 0; if (n) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; } };
    for (const s of [-1, 0, 1]) { fin(this.fr[s], k[s]); if (s) fin(this.gl[s], k[s]); } fin(this.leaf, ln); fin(this.lg, ln);
  }
}
