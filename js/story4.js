// SOL ROJO, Puerto Palmera. The beam of the lighthouse of Isla Candela: two cones that turn over the bay, and the flash in the lens.
import * as THREE from 'three';
import { damp } from './util.js';

const HP = Math.PI / 2;

export class Story4 {
  constructor(G) { this.G = G; this.dark = false; this.a = 0; this.k = 0; this.flash = 0; this.home = { x: 0, z: 0 }; this.homeH = 0; this.viejoDoor = null; }
  init() {
    const G = this.G;
    try { this._beam(); } catch (e) { console.warn('[story4 beam]', e); }
    G.events.on('missions:spray', (e) => { if (e?.v) e.v.hot = 0; }); // new paint, new life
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
