// SOL ROJO trailer — per-shot scripts for the capture rig (in-page; needs window.RIG from rig.js).
// Camera keys, hours and timings come from trailer/shots.json (passed to RIG.prepare as `shot`); these
// scripts add what the JSON describes in prose: actors, driving paths, actions on the beat, camera
// overrides that track a moving subject (so a car that is 0.3 m/s off the plan still stays in frame).
//   setup(R)            once, after the hour + default anchor (shot.location.center) are set
//   frame(R, t, dt)     before every sim step (t = shot seconds, negative during the warm-up)
//   post(R, t, dt)      after the sim step, before the camera is computed
//   camera(R, t, dt)    optional: return {pos, look, fov} (else shots.json keys / chase settings)
//   postPolice(R,t,dt)  after police.update (helicopter pin)
//   warm                seconds of warm-up (default 2.0 from capture.mjs)
//   shake               handheld amplitude (number or (R,t)=>number), default shots.json camera.shake
(function () {
  'use strict';
  const PI = Math.PI;
  const S = (window.SHOT_SCRIPTS = {});

  // ---------------------------------------------------------------- shared helpers
  const H = {
    // spawn the hero at `t0` (default -0.5 s) so that at t=0 it sits at `at0` moving at `speed` along `path`
    heroOnPath(R, t, { at0, path, speed, t0 = -0.5, lock = true, empty = false, hb, look, gain, lights = 'on', overrun }) {
      if (!R.once('hero', t >= t0)) return R.heroCar;
      const dx = path[1][0] - path[0][0], dz = path[1][1] - path[0][1], l = Math.hypot(dx, dz) || 1;
      const sp = typeof speed === 'function' ? speed(0) : speed;
      const lead = sp * (0 - t);                        // metres travelled between now and t=0
      const x = at0[0] - dx / l * lead, z = at0[1] - dz / l * lead, h = Math.atan2(dx, dz);
      const v = R.hero(x, z, h, { speed: sp, empty });
      R.follow(v, [[x - dx / l * 30, z - dz / l * 30], ...path], { speed, lock, hb, look, gain, overrun });
      H.lights(v, lights);
      return v;
    },
    // force headlights: 'on' | 'off' | 'auto'
    lights(v, mode) {
      if (!v) return;
      if (!v.__lp) {
        let val = v.lightsOn;
        Object.defineProperty(v, 'lightsOn', { configurable: true, get() { return v.__lm === 'on' ? true : v.__lm === 'off' ? false : val; }, set(x) { val = x; } });
        v.__lp = true;
      }
      v.__lm = mode;
    },
    findProp(R, kind, x, z, maxD = 12) {
      let best = null, bd = maxD;
      for (const p of R.G.world.props || []) {
        if (p.k?.kind !== kind) continue;
        const d = Math.hypot(p.x - x, p.z - z);
        if (d < bd) { bd = d; best = p; }
      }
      return best;
    },
    // run fn once, on the frame G.world.brokenCount first goes up (a breakable prop was knocked over)
    onBreak(R, fn, key = 'brk') {
      const W = R.G.world;
      if (R.flags[key + '0'] == null) R.flags[key + '0'] = W.brokenCount || 0;
      if (R.once(key, (W.brokenCount || 0) > R.flags[key + '0'])) fn();
    },
    findRamp(R, x, z) {
      let best = null, bd = 1e9;
      for (const r of R.G.world.ramps || []) { const d = Math.hypot(r.x - x, r.z - z); if (d < bd) { bd = d; best = r; } }
      return best;
    },
    // remove non-scripted vehicles inside a box that moves with a car: [ahead0, ahead1] metres along its
    // heading, |lateral| < halfW around lateral offset `lat`
    clearAhead(R, v, a0, a1, halfW = 3, lat = 0) {
      if (!v) return;
      const G = R.G, h = v.heading, fx = Math.sin(h), fz = Math.cos(h), rx = -Math.cos(h), rz = Math.sin(h);
      for (const o of [...G.vehicles.list]) {
        if (o === v || o.persistent || R.actors.includes(o)) continue;
        const dx = o.position.x - v.position.x, dz = o.position.z - v.position.z;
        const al = dx * fx + dz * fz, la = dx * rx + dz * rz - lat;
        if (al > a0 && al < a1 && Math.abs(la) < halfW) G.vehicles.remove(o);
      }
    },
    // damped look-at helper (keeps a camera pointed at a moving subject without jitter)
    damp(R, key, target, k, dt) {
      const st = R.flags[key] || (R.flags[key] = target.clone());
      st.lerp(target, 1 - Math.exp(-k * dt));
      return st.clone();
    },
    slowmo(R, t, t0, t1, scale, ramp = 0.15) {
      let s = 1;
      if (t >= t0 - ramp && t < t1 + ramp) {
        const a = R.smooth(t0 - ramp, t0, t), b = 1 - R.smooth(t1, t1 + ramp, t);
        s = 1 - (1 - scale) * Math.min(a, b);
      }
      R.G.time.scale = s;
    },
    // rig-side water particles (soft round blue-white sprites, gravity + drag), added to the scene for one shot
    waterSpray(R, n = 900) {
      const THREE = R.THREE, G = R.G;
      const cv = document.createElement('canvas'); cv.width = cv.height = 64;
      const c = cv.getContext('2d'), gr = c.createRadialGradient(32, 32, 0, 32, 32, 32);
      gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(235,248,255,0.75)'); gr.addColorStop(1, 'rgba(220,240,255,0)');
      c.fillStyle = gr; c.fillRect(0, 0, 64, 64);
      const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
      const pos = new Float32Array(n * 3), vel = new Float32Array(n * 3), life = new Float32Array(n);
      for (let i = 0; i < n; i++) pos[i * 3 + 1] = -999;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
      const pts = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.4, map: tex, color: '#cfeaff', transparent: true, opacity: 0.6, depthWrite: false, sizeAttenuation: true }));
      pts.frustumCulled = false; pts.renderOrder = 8; G.scene.add(pts);
      let k = 0;
      return {
        pts,
        emit(x, y, z, count, spread, up) {
          for (let j = 0; j < count; j++) {
            const i = k; k = (k + 1) % n;
            const a = Math.random() * Math.PI * 2, sp = spread * (0.3 + Math.random() * 0.7);
            pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z;
            vel[i * 3] = Math.cos(a) * sp; vel[i * 3 + 1] = up * (0.75 + Math.random() * 0.35); vel[i * 3 + 2] = Math.sin(a) * sp;
            life[i] = 1.1 + Math.random() * 0.6;
          }
        },
        update(dt) {
          const d = Math.exp(-0.9 * dt);
          for (let i = 0; i < n; i++) {
            if (life[i] <= 0) continue;
            life[i] -= dt;
            if (life[i] <= 0 || pos[i * 3 + 1] < 0) { pos[i * 3 + 1] = -999; life[i] = 0; continue; }
            vel[i * 3 + 1] -= 9.81 * dt; vel[i * 3] *= d; vel[i * 3 + 2] *= d;
            pos[i * 3] += vel[i * 3] * dt; pos[i * 3 + 1] += vel[i * 3 + 1] * dt; pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
          }
          g.attributes.position.needsUpdate = true;
        },
      };
    },
    // polish pass: drop the triangles of one merged world mesh (by name) that lie entirely inside a sphere —
    // page memory only (like rig.tessellateGround), used to remove a single small prop from one shot
    hideGeomNear(R, name, c, r, dry = false) {
      let n = 0; const THREE = R.THREE, v = new THREE.Vector3(), bb = new THREE.Box3();
      R.G.scene.traverse((o) => {
        if (!o.isMesh || o.name !== name) return;
        const g = o.geometry, P = g.attributes.position, idx = g.index; o.updateMatrixWorld();
        const inside = (i) => { v.fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld); const ok = v.distanceTo(c) < r; if (ok) bb.expandByPoint(v); return ok; };
        if (idx) {
          const a = idx.array;
          for (let t = 0; t < a.length; t += 3) if (inside(a[t]) && inside(a[t + 1]) && inside(a[t + 2])) { if (!dry) { a[t + 1] = a[t]; a[t + 2] = a[t]; } n++; }
          idx.needsUpdate = true;
        } else {
          for (let t = 0; t < P.count; t += 3) if (inside(t) && inside(t + 1) && inside(t + 2)) { if (!dry) for (const k of [1, 2]) P.setXYZ(t + k, P.getX(t), P.getY(t), P.getZ(t)); n++; }
          P.needsUpdate = true;
        }
      });
      R.note(`hideGeomNear ${name}: ${n} triangles, box ${bb.min.toArray().map((x) => x.toFixed(2))} .. ${bb.max.toArray().map((x) => x.toFixed(2))}`);
      return n;
    },
    // polish pass: a rig-side practical light (PointLight, physical falloff) for faces the game's sun leaves dark.
    // Lives only in this shot's page; nothing in the game is changed.
    keyLight(R, x, y, z, color, intensity, distance = 8) {
      const L = new R.THREE.PointLight(color, intensity, distance, 2);
      L.position.set(x, y, z); L.castShadow = false; R.G.scene.add(L);
      return L;
    },
    // polish pass: tyre smoke that reads at night (soft grey puffs, normal blending, not lit by the sun),
    // emitted by the script from the rear wheels while the car slides
    tyreSmoke(R, n = 700) {
      const THREE = R.THREE, G = R.G;
      const cv = document.createElement('canvas'); cv.width = cv.height = 64;
      const c = cv.getContext('2d'), gr = c.createRadialGradient(32, 32, 0, 32, 32, 32);
      gr.addColorStop(0, 'rgba(255,255,255,0.9)'); gr.addColorStop(0.5, 'rgba(240,236,245,0.45)'); gr.addColorStop(1, 'rgba(230,225,240,0)');
      c.fillStyle = gr; c.fillRect(0, 0, 64, 64);
      const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
      const pos = new Float32Array(n * 3), vel = new Float32Array(n * 3), life = new Float32Array(n);
      for (let i = 0; i < n; i++) pos[i * 3 + 1] = -999;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
      const pts = new THREE.Points(g, new THREE.PointsMaterial({ size: 3.4, map: tex, color: '#cfc8dc', transparent: true, opacity: 0.26, depthWrite: false, sizeAttenuation: true, fog: false }));
      pts.frustumCulled = false; pts.renderOrder = 6; G.scene.add(pts);
      let k = 0;
      return {
        pts,
        emit(x, z, count, vx = 0, vz = 0) {
          for (let j = 0; j < count; j++) {
            const i = k; k = (k + 1) % n;
            pos[i * 3] = x + (Math.random() - 0.5) * 0.6; pos[i * 3 + 1] = 0.35 + Math.random() * 0.3; pos[i * 3 + 2] = z + (Math.random() - 0.5) * 0.6;
            vel[i * 3] = vx * 0.15 + (Math.random() - 0.5) * 1.6; vel[i * 3 + 1] = 0.5 + Math.random() * 0.7; vel[i * 3 + 2] = vz * 0.15 + (Math.random() - 0.5) * 1.6;
            life[i] = 1.6 + Math.random() * 0.8;
          }
        },
        update(dt) {
          const d = Math.exp(-1.6 * dt);
          for (let i = 0; i < n; i++) {
            if (life[i] <= 0) continue;
            life[i] -= dt;
            if (life[i] <= 0) { pos[i * 3 + 1] = -999; continue; }
            vel[i * 3] *= d; vel[i * 3 + 2] *= d; vel[i * 3 + 1] *= Math.exp(-0.5 * dt);
            pos[i * 3] += vel[i * 3] * dt; pos[i * 3 + 1] += vel[i * 3 + 1] * dt; pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
          }
          g.attributes.position.needsUpdate = true;
        },
      };
    },
    // fake-volumetric searchlight material: additive, brightest where the beam is seen face-on (soft edges)
    // and near the lamp (ConeGeometry uv.y = 1 at the apex), fading toward the ground
    softCone(R) {
      const THREE = R.THREE;
      return new THREE.ShaderMaterial({
        uniforms: { uOpacity: { value: 0.1 }, uColor: { value: new THREE.Color('#fff3d0') } },
        vertexShader: 'varying float vV; varying vec3 vN; varying vec3 vP;\n' +
          'void main() { vV = uv.y; vec4 mv = modelViewMatrix * vec4(position, 1.0); vP = mv.xyz; vN = normalize(normalMatrix * normal); gl_Position = projectionMatrix * mv; }',
        fragmentShader: 'uniform float uOpacity; uniform vec3 uColor; varying float vV; varying vec3 vN; varying vec3 vP;\n' +
          'void main() { float e = pow(abs(dot(normalize(vN), normalize(-vP))), 1.8); float a = 0.2 + 0.8 * pow(clamp(vV, 0.0, 1.0), 1.5);\n' +
          '  gl_FragColor = vec4(uColor * (uOpacity * e * a), 1.0); }',
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false,
      });
    },
    // keep the police helicopter where we want it, searchlight on a target
    heliPin(R, pin, target, faceTo) {
      const P = R.G.police, Hh = P.heli; if (!Hh) return;
      const THREE = R.THREE, M = Hh.mesh, g = M.group;
      Hh.pos.set(pin[0], pin[1], pin[2]); Hh.vel.set(0, 0, 0); Hh.state = 'orbit';
      const fx = faceTo ? faceTo[0] : target.x, fz = faceTo ? faceTo[2] : target.z;
      Hh.heading = Math.atan2(fx - pin[0], fz - pin[2]);
      g.position.set(pin[0], pin[1] + Math.sin(P.t * 1.3) * 0.25, pin[2]);
      g.rotation.order = 'YXZ'; g.rotation.set(0.06, Hh.heading, Math.sin(P.t * 0.7) * 0.03);
      Hh.spot.set(target.x, 0, target.z);
      const lx = pin[0] + Math.sin(Hh.heading) * 1.6, lz = pin[2] + Math.cos(Hh.heading) * 1.6, ly = g.position.y - 1.1;
      const d = new THREE.Vector3(target.x - lx, 0.05 - ly, target.z - lz); const L = d.length(); d.multiplyScalar(1 / L);
      M.cone.position.set(lx, ly, lz);
      M.cone.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), d);
      M.cone.scale.set(6.5, L, 6.5);
      const night = R.G.world.nightFactor || 0;
      const cp = R.G.camera.position, camIn = R.clamp(Math.hypot(cp.x - target.x, cp.z - target.z) / 14, 0.25, 1);
      M.coneM.opacity = R.lerp(0.022, 0.1, night) * 1.4 * camIn; M.cone.visible = true;
      M.spot.position.set(target.x, 0.08, target.z); M.spot.scale.set(6.5 * 2.4, 1, 6.5 * 2.4);
      M.spotM.opacity = R.lerp(0.12, 0.75, night); M.spot.visible = true;
    },
  };
  window.SHOT_HELPERS = H;

  // ================================================================ COLD OPEN
  S.s01_amanecer_mar = {
    setup(R) { R.anchor(430, 150); R.traffic(10); },
  };
  S.s02_muelle_vacio = {
    setup(R) { R.anchor(452, 96); R.clearZone({ x: 520, z: 96, r: 80, vehicles: false }); },
  };
  S.s03_bulevar_vacio = {
    setup(R) {
      R.anchor(400, -130); R.traffic(0);
      R.clearZone({ x: 385, z: -40, r: 250, parked: false });
    },
    frame(R, t) {
      // the hero car appears far north at 12.6 s (= shot t 3.0), a small pair of headlights by the cut
      if (R.once('far', t >= 3.0)) {
        const v = R.hero(388, 150, PI, { speed: 22, empty: true });
        R.follow(v, [[388, 160], [388, -200]], { speed: 22, lock: true });
        H.lights(v, 'on');
      }
    },
  };

  // ================================================================ CITY & CHARACTERS
  S.s04_skyline_dorado = {
    setup(R) { R.anchor(380, 0); },
  };
  S.s05_nico_paseo = {
    warm: 1.0,
    setup(R) {
      R.anchor(397.5, 67.2, { hide: false, exact: true, heading: PI });
      R.clearZone({ box: [393, 48, 402, 75], vehicles: false });
    },
    frame(R, t) {
      if (t >= -0.6) R.walk(PI, 1, true);
      if (R.once('place', t >= -0.6)) { const P = R.G.player; P.position.set(397.5, 0, 66 + 2 * 0.6); P.heading = PI; }
    },
    camera(R, t, dt) {
      const p = R.G.player.position;
      const look = H.damp(R, 'lk', new R.THREE.Vector3(p.x + 0.1, 1.55, p.z), 8, dt);
      return { pos: new R.THREE.Vector3(p.x + 1.1, 1.65, look.z - 3.5), look, fov: 35 };
    },
  };
  S.s06_tito_taller = {
    setup(R) {
      R.anchor(-190, -318);
      R.car('muscle', -203, -327, 0.3, { driver: null, color: '#f08a24', name: 'Toro Bravo V8' });
      R.ped(-196, -330, { look: 'tito', heading: 0.8, idle: 'hang' });
      R.clearZone({ x: -196, z: -328, r: 14, vehicles: false });
      // polish pass: the low sun sits behind Tito (face was black). A warm practical from the lens side
      // (like the workshop's open-door spill) keys his face; a dim cool fill keeps the shadow side alive.
      H.keyLight(R, -194.2, 2.3, -327.9, '#ffc08a', 22, 7);
      H.keyLight(R, -197.6, 1.6, -326.8, '#8fb4ff', 5, 5);
    },
  };
  S.s07_ramos_comisaria = {
    setup(R) {
      R.anchor(-112, -74);
      const pc = R.car('police', -108, -80, 0, { driver: null, sirenOn: true });
      pc.sirenOn = true;
      R.ped(-120, -86, { look: 'ramos', heading: 0.5, idle: 'hang' });
      R.clearZone({ x: -118, z: -84, r: 14, vehicles: false });
      // polish pass: the critic's "floating blue cube" beside Ramos' head is not a combat pickup (those are now
      // hidden in every shot by RIG._hideClutter) but a 0.6 m box in the merged world sign mesh at
      // (-128.0, 3.5, -93.9), 12 triangles; from this lens it floats in the lit window band. Drop it for this shot.
      H.hideGeomNear(R, 'w_sign', new R.THREE.Vector3(-128.0, 3.5, -93.88), 0.8);
    },
    post(R) { for (const v of R.actors) if (v.isPolice) v.sirenOn = true; },
  };
  S.s08_marisol_cine = {
    setup(R) {
      R.anchor(318, 296);
      // final-render note: with the 'hang' idle her white handbag (left hand) rose in front of her face and hid it
      // from the lens for the whole shot; drop the bag and turn her a little toward the camera so the face reads
      // under the L3 lower third.
      R.ped(311.8, 285.5, { look: Object.assign({}, R.lookOf('marisol'), { bag: false }), heading: 0.95, idle: 'hang' });
      R.clearZone({ x: 314, z: 288, r: 15, vehicles: false });
      // polish pass: she read as a dark magenta silhouette against the lit TAQUILLA posters. Key from the lens
      // side (soft pink-white, as if from the marquee), plus a cyan rim from behind for separation.
      H.keyLight(R, 313.3, 2.0, 286.4, '#ffe2ee', 14, 5);
      H.keyLight(R, 310.6, 2.2, 284.3, '#7ff3ff', 6, 4);
    },
  };
  S.s09_tiburones_puerto = {
    // editor note: the storyboard heading PI turned the gang's backs to the lens (camera is on the +z side).
    // Each member now faces the dolly (camera x 142 -> 149, z -395), re-asserted every frame because idling
    // peds drift; a car on Calle Ostra crossed the frame at t~1 s, so moving traffic is cleared too.
    setup(R) {
      R.anchor(144, -398);
      // polish pass: the gang is clustered (was 4 m apart over 12 m) in a wedge around the leader (centre,
      // SMG), every gun out, and the camera does a slow low-angle push-in on the leader (shots.json keys).
      const W = ['pistol', 'pistol', 'smg', 'pistol'];
      const POS = [[152.6, -410.6], [154.6, -409.6], [156.6, -408.6], [158.8, -409.8]];
      POS.forEach(([x, z], i) => R.ped(x, z, { kind: 'gang', heading: S.s09_tiburones_puerto.face(x, z, 0), idle: 'hang', weapon: W[i], weaponOut: true }));
      R.clearZone({ x: 156, z: -405, r: 20, vehicles: false });
      R.clearZone({ box: [95, -407, 215, -388], peds: false, parked: false });
      // backlight: warm sodium rim from behind the gang (port floodlight) + a cold violet fill from the street
      H.keyLight(R, 155.8, 3.4, -412.8, '#ffb070', 30, 9);
      H.keyLight(R, 155.6, 1.4, -404.2, '#9a8cff', 6, 7);
    },
    // heading toward the camera (keys in shots.json: (148.5,0.5,-396.5) -> (154.9,0.5,-403.6)), 85 %
    face(x, z, t) {
      const u = Math.min(1, Math.max(0, t / 4.8)), cx = 148.5 + 6.4 * u, cz = -396.5 - 7.1 * u;
      return 0.85 * Math.atan2(cx - x, cz - z);
    },
    post(R, t) {
      for (const p of R.peds) {
        p.weaponOut = true;
        const h = S.s09_tiburones_puerto.face(p.position.x, p.position.z, t);
        p.heading = h; if (p.ai) p.ai.wantH = h; p.object.rotation.y = h;
      }
    },
  };
  S.s10_nico_sube_al_coche = {
    warm: 1.2,
    setup(R) {
      R.anchor(247, 114, { hide: false, exact: true, heading: PI + 0.6 });
      const v = R.hero(243, 108, PI, { driver: null, empty: true });
      v.driver = null;
      H.lights(v, 'off');
      R.flags.door = null;
      R.clearZone({ x: 244, z: 110, r: 14, vehicles: false });
    },
    frame(R, t) {
      const G = R.G, P = G.player, v = R.heroCar;
      if (!v) return;
      if (t < -0.2) { P.position.set(247, 0, 114); P.velocity.set(0, 0, 0); R.axis = null; return; }
      if (!P.vehicle && !P._enter) {
        if (!R.flags.door) { v.object.updateMatrixWorld(); R.flags.door = v.object.localToWorld(P._doorLocal(v, new R.THREE.Vector3())); }
        const d = R.flags.door, dx = d.x - P.position.x, dz = d.z - P.position.z;
        if (Math.hypot(dx, dz) > 0.9 && t < 1.2) R.walk(Math.atan2(dx, dz), 1, true);
        else { R.axis = null; P.enterVehicle(v); }
      } else R.axis = null;
      if (R.once('lights', t >= 2.6)) H.lights(v, 'on');
    },
  };
  S.s11_cañon_centro = {
    setup(R) { R.anchor(12, -60); R.traffic(14); },
  };
  S.s12_escape_rugido = {
    warm: 1.0,
    setup(R) {
      R.anchor(200, 8);
      const v = R.hero(196, 3, PI / 2, {});
      v.ctrl.brake = 1; v.ctrl.handbrake = true;
      H.lights(v, 'on');
      R.clearZone({ x: 196, z: 3, r: 25, vehicles: true, peds: false });
    },
    frame(R, t) {
      const v = R.heroCar; if (!v) return;
      v.ctrl.accel = 0; v.ctrl.brake = 1; v.ctrl.handbrake = true; v.ctrl.steer = 0;
      for (const tb of [0.6, 1.2]) if (R.once('bf' + tb, t >= tb)) { R.G.vehicles._backfire(v); R.kick(0.35, 0.25); }
    },
    // storyboard camera (192.6,0.45,4.3) sat 1.4 m from the tail: the tail-light filled the frame
    camera: (R, t) => R.sampleKeys([{ t: 0, pos: [190.0, 0.55, 5.9], look: [195.2, 0.6, 3.0], fov: 36 }, { t: 1.8, pos: [190.6, 0.55, 5.5], look: [195.2, 0.6, 3.0], fov: 32 }], t, 'sineIn'),
    // (no body shudder: the vehicle module does not rewrite a parked car's rotation every frame, so additive
    //  offsets accumulated and flipped the car; the beat comes from the backfires + camera kicks)
  };

  // ================================================================ DROP
  S.s13_playa_atardecer = {
    setup(R) { R.anchor(400, -60); R.clearZone({ box: [369, -160, 395, 120], peds: false }); },
    frame(R, t) { H.heroOnPath(R, t, { at0: [378.6, -60], path: [[378.6, -80], [378.6, 60]], speed: 32 }); },
    // editor note: from the promenade (x 397.5) the car read small and the lamp posts at x=394.8 crossed
    // 2.7 m from the lens as black bars. The camera now rides the southbound lane at x=390.6 (lamps behind
    // the lens), 12 m from the car, fov 36: the car fills ~1/3 of the frame against the backlit shopfronts.
    camera(R, t, dt) {
      const v = R.heroCar; if (!v) return null;
      // the damped follow lags ~3.2 m at 32 m/s; aim 4.5 m ahead of it so the car sits just right of centre
      // with lead room on the left (it drives toward frame left)
      const z = H.damp(R, 'z', new R.THREE.Vector3(0, 0, v.position.z), 10, dt).z + 4.5;
      return { pos: new R.THREE.Vector3(390.6, 1.05, z + 1.4), look: new R.THREE.Vector3(378.6, 1.0, z), fov: 36 };
    },
  };
  S.s14_por_encima = {
    setup(R) { R.anchor(400, 30); R.clearZone({ box: [369, -60, 395, 120], peds: false }); },
    frame(R, t) {
      H.heroOnPath(R, t, { at0: [378.6, 17.6], path: [[378.6, -20], [378.6, 120]], speed: 32 });
      if (R.once('pass', t >= 0.68)) R.kick(1.0, 0.45);
    },
    camera(R, t, dt) {
      const v = R.heroCar, pos = new R.THREE.Vector3(381.0, 0.25, 40);
      if (!v) return { pos, look: new R.THREE.Vector3(378.6, 1.2, 0), fov: 62 };
      // whip-pan with the car, but never look behind more than it can follow
      const tgt = new R.THREE.Vector3(v.position.x, 1.2 + Math.max(0, 0.6 - Math.abs(v.position.z - 40) * 0.05), v.position.z + 2);
      return { pos, look: H.damp(R, 'lk', tgt, 14, dt), fov: 62 };
    },
  };
  S.s15_neon_persecucion = {
    setup(R) { R.anchor(200, -10); R.traffic(22); },
    frame(R, t) {
      // gentle weave into the outer lane and back (reads as overtaking), then a late swing out
      H.heroOnPath(R, t, { at0: [175, 3], path: [[150, 3], [186, 3], [200, 5.2], [214, 5.2], [228, 3], [330, 3]], speed: 26, look: 11, gain: 1.4 });
    },
    post(R) { H.clearAhead(R, R.heroCar, 3, 130, 2.6, 0); },
    camera(R, t, dt) {
      const v = R.heroCar; if (!v) return null;
      return R.chaseCam(v, { back: 7.5, up: 1.8, right: -0.5, lookAhead: 5, lookUp: 1.0, fov: 55, stiff: 4.5 }, dt);
    },
  };
  S.s16_derrape_cruce = {
    setup(R) { R.anchor(398, 14); R.clearZone({ x: 380, z: 0, r: 45, peds: false, parked: false }); },
    frame(R, t) {
      H.heroOnPath(R, t, {
        at0: [358, 3], path: [[330, 3], [372, 3], [389.4, -10], [389.4, -90]], speed: (tt) => (tt < 0.6 ? 22 : 15),
        lock: (tt) => tt < 0.5, hb: (tt, st) => st.s > 60 && st.s < 82, look: 7, gain: 2.4,
      });
      // polish pass: smoke that reads at night, from the rear wheels while the car slides (slip angle)
      const v = R.heroCar; if (!v) return;
      const sm = R.flags.smoke || (R.flags.smoke = H.tyreSmoke(R));
      const sp = Math.hypot(v.velocity.x, v.velocity.z);
      const slip = sp > 3 ? Math.abs(Math.sin(Math.atan2(v.velocity.x, v.velocity.z) - v.heading)) : 0;
      if (t > -0.2 && (v.drifting || slip > 0.18)) {
        const k = Math.floor(t * 60);
        if (R.once('sm' + k)) {
          const fx = Math.sin(v.heading), fz = Math.cos(v.heading);
          for (const side of [-1, 1]) sm.emit(v.position.x - fx * 1.5 + fz * side * 0.8, v.position.z - fz * 1.5 - fx * side * 0.8, 2, v.velocity.x, v.velocity.z);
        }
      }
    },
    post(R, t, dt) {
      R.flags.smoke?.update(dt);
    },
    // polish pass: was a high (16 m) wide crane at fov 50 where the car was a small dark shape and the
    // brightest thing was an empty headlight pool. Now a lower, tighter crane (13 -> 11 m, above the signal heads) that tracks the car at fov 32 -> 27,
    // so the car fills ~25 % of the frame width through the slide, with the promenade lights behind.
    camera(R, t, dt) {
      const v = R.heroCar; if (!v) return null;
      const u = R.smooth(0, 2.4, t);
      const look = H.damp(R, 'lk', new R.THREE.Vector3(v.position.x + Math.sin(v.heading) * 2.5, 0.6, v.position.z + Math.cos(v.heading) * 2.5), 6, dt);
      const pos = new R.THREE.Vector3(R.lerp(404, 402.5, u), R.lerp(8, 6.2, u), R.lerp(9, 2.5, u));
      return { pos, look, fov: R.lerp(32, 27, u) };
    },
  };
  S.s17_farola = {
    setup(R) {
      R.anchor(402, -60);
      const lamp = H.findProp(R, 'lamp', 394.8, -52) || { x: 394.8, z: -52 };
      R.flags.lamp = lamp; R.note(`lamp at ${lamp.x?.toFixed?.(2)},${lamp.z?.toFixed?.(2)}`);
      R.clearZone({ box: [384, -110, 396, 20], peds: false, parked: false });
    },
    // the lamp is a real breakable prop (G.world PROP_KINDS.lamp): the car just drives through it and the
    // game tips it over. Action runs 0.2 s ahead of the storyboard take so the hit lands on the 51.9 s clang
    // (shot t 0.3); a spark burst + camera kick sell the impact.
    frame(R, t) {
      const L = R.flags.lamp;
      H.heroOnPath(R, t + 0.2, { at0: [391.4, L.z + 12], path: [[391.4, 0], [391.4, L.z + 16], [L.x - 0.4, L.z], [391.4, L.z - 26], [391.4, -120]], speed: 20, lock: (tt) => tt < 0.35 });
      H.onBreak(R, () => {
        const B = R.G.missions?.burst; if (!B) return;
        B.emit(L.x, 0.7, L.z, 40, '#ffd23f', 7, 3.5); B.emit(L.x, 0.5, L.z, 16, '#fff2c0', 4, 2);
        R.kick(0.9, 0.45);
      });
    },
  };
  S.s18_rampa_salto = {
    warm: 2.0,
    setup(R) {
      R.anchor(440, -110);
      const r = H.findRamp(R, 426, -110) || { x: 426, z: -110, length: 12 };
      R.flags.lip = r.z + (r.length || 12) / 2; R.flags.rx = r.x;
      R.clearZone({ box: [410, -200, 445, -40] });
    },
    frame(R, t) {
      const lip = R.flags.lip, x = R.flags.rx;
      // lip reached at t~0.6 so the whole slow-motion window (0.7-1.9) is airtime across the frame
      H.heroOnPath(R, t, { at0: [x, lip - 18.5], path: [[x, -200], [x, -30]], speed: 30, t0: -0.6 });
      H.slowmo(R, t, 0.7, 1.9, 0.35);
    },
  };
  S.s19_aterrizaje = {
    warm: 2.5,
    setup(R) {
      R.anchor(440, -90);
      const r = H.findRamp(R, 426, -110) || { x: 426, z: -110, length: 12 };
      R.flags.lip = r.z + (r.length || 12) / 2; R.flags.rx = r.x;
      R.clearZone({ box: [410, -200, 445, -20] });
    },
    frame(R, t) {
      const lip = R.flags.lip, x = R.flags.rx;
      // same take as s18, started ~1.1 s earlier so the car lands just after t=0
      H.heroOnPath(R, t, { at0: [x, lip + 30 * 1.0], path: [[x, -200], [x, -20]], speed: 30, t0: -2.0, lock: (tt) => tt < -1.2 });
      if (R.once('land', R.heroCar && R.flags.wasAir && !R.heroCar.airborne)) R.kick(1.2, 0.5);
      if (R.heroCar?.airborne) R.flags.wasAir = true;
    },
  };
  S.s20_policia_cañon = {
    setup(R) { R.anchor(-14, -170); R.traffic(14); },
    frame(R, t) {
      const v = H.heroOnPath(R, t, { at0: [-4, -200], path: [[-4, -260], [-4, -40]], speed: 30, t0: -0.8 });
      if (v && R.once('cops', true)) {
        [[-5.5, 11], [-1.5, 18], [-5.5, 26]].forEach(([x, gap], i) => {    // pack tightened (was 18/30/42 m) so the light bars read
          const c = R.car('police', x, v.position.z - gap, 0, { speed: 30, sirenOn: true });
          c.sirenOn = true; R.chaseCar(c, v, { gap, lat: i === 1 ? -2.5 : 1.5 });
        });
      }
    },
    post(R, t) {
      for (const v of R.actors) if (v.isPolice) v.sirenOn = true;
      H.clearAhead(R, R.heroCar, -60, 160, 9, 0);
      // polish pass: the hero read grey-brown under the night grade and the light bars were small. A white
      // overhead light rides with the hero (streetlight wash, shows the red paint) and every cruiser gets a pair
      // of alternating red / blue strobes that wash the road and the towers.
      const F = R.flags, THREE = R.THREE;
      if (!F.lit && R.heroCar) {
        F.lit = true;
        F.heroL = H.keyLight(R, 0, 0, 0, '#fff1e6', 60, 12);
        F.strobes = R.actors.filter((v) => v.isPolice).map((v) => ({ v, r: H.keyLight(R, 0, 0, 0, '#ff2236', 0, 16), b: H.keyLight(R, 0, 0, 0, '#2a5bff', 0, 16) }));
      }
      if (F.heroL) { const p = R.heroCar.position; F.heroL.position.set(p.x - 1.2, 4.2, p.z + 2.5); }
      for (const [i, S2] of (F.strobes || []).entries()) {
        const p = S2.v.position, ph = Math.floor(t * 8 + i * 1.3) % 2;
        S2.r.position.set(p.x - 0.5, 2.1, p.z); S2.b.position.set(p.x + 0.5, 2.1, p.z);
        S2.r.intensity = ph ? 120 : 8; S2.b.intensity = ph ? 8 : 140;
      }
    },
    // editor note: from (-1.5, 0.9) dead ahead the patrol cars hid behind the hero. Higher and offset to the
    // west (editor: -9, 2.2, z+16 looking back at -4, 1, z-12). x=-9 is the kerb line: palms / lamp poles of
    // the west sidewalk whipped through the lens, so the camera keeps to the outer lane at x=-6.6, a touch
    // higher (2.5 m) so the roof light bars show over the hero.
    camera(R, t, dt) {
      const v = R.heroCar; if (!v) return null;
      const z = H.damp(R, 'z', new R.THREE.Vector3(0, 0, v.position.z), 12, dt).z;
      return { pos: new R.THREE.Vector3(-6.6, 2.5, z + 16), look: new R.THREE.Vector3(-3.6, 1.0, z - 12), fov: 48 };
    },
  };
  S.s21_helicoptero = {
    setup(R) {
      R.anchor(-14, -60);
      const P = R.G.police;
      P._heliLogic = () => {};               // keep it (no wanted level needed)
      P._spawnHeli({ x: 4, z: -40 });
      R.clearZone({ box: [-12, -160, 12, 20], peds: false, parked: false });
      // polish pass: a RADIO OLA ad panel (1.4 x 0.7 m, two faces of the merged world sign mesh at x -10.7..-9.3,
      // z -105.47) sits 5 m from the lens and filled the bottom-right corner, reading like a radio overlay of the
      // game's HUD. Dropped for this shot only (page memory; the game files are untouched).
      H.hideGeomNear(R, 'w_sign', new R.THREE.Vector3(-10.0, 1.55, -105.46), 1.2);
    },
    frame(R, t) { H.heroOnPath(R, t, { at0: [-3, -90], path: [[-3, -160], [-3, 60]], speed: 28, t0: -0.8 }); },
    // editor note: seen from below, the game's beam (uniform additive cone, both faces) read as a flat,
    // near-opaque white wedge. For this shot the rig swaps in a runtime material (no game file touched): soft
    // edges (view-angle falloff) and a length fade from the lamp to the ground. The heli flies side-on so its
    // silhouette (tail boom, rotor) reads against the sky instead of a head-on dot.
    postPolice(R) {
      const v = R.heroCar;
      const tgt = v ? v.position : new R.THREE.Vector3(-3, 0, -80);
      H.heliPin(R, [-4, 30, -60], tgt, [60, 0, -60]);  // 48 m from the lens (was 70: a dot), in the sky gap over the avenue
      const M = R.G.police.heli?.mesh; if (!M) return;
      const cm = R.flags.coneMat || (R.flags.coneMat = H.softCone(R));
      if (M.cone.material !== cm) M.cone.material = cm;
      const night = R.G.world.nightFactor || 0;
      const cp = R.G.camera.position, camIn = R.clamp(Math.hypot(cp.x - tgt.x, cp.z - tgt.z) / 14, 0.3, 1);
      cm.uniforms.uOpacity.value = R.lerp(0.08, 0.3, night) * camIn;
      M.cone.visible = true;
    },
  };
  S.s22_hidrante = {
    // the storyboard's hydrant at (198.5,-9.6) does not exist in the world data; the nearest one on the
    // south sidewalk of Libertad is (279.25,-9.6). Camera keeps the storyboard's framing relative to it.
    setup(R) {
      const hy = H.findProp(R, 'hydrant', 279.25, -9.6) || H.findProp(R, 'hydrant', 198.5, -9.6, 100) || { x: 279.25, z: -9.6 };
      R.flags.hy = hy; R.note(`hydrant at ${hy.x.toFixed(2)},${hy.z.toFixed(2)}`);
      R.anchor(hy.x - 8, hy.z - 6);
      R.clearZone({ box: [hy.x - 30, -12, hy.x + 45, 0], peds: true, parked: false });
    },
    // the hydrant is a real breakable prop: G.world.breakProp fires 'prop:broken' and the vehicles module
    // spawns its water jet, but that jet (grey smoke sprites, alpha 0.22) barely reads at night. The rig adds
    // a dense blue-white droplet column (H.waterSpray, its own Points) on top. Action runs 0.2 s ahead of the
    // storyboard take so the hit lands on the 61.5 s hydrant SFX (shot t 0.3).
    frame(R, t, dt) {
      const Y = R.flags.hy;
      H.heroOnPath(R, t + 0.2, { at0: [Y.x + 10, -3], path: [[Y.x + 60, -3], [Y.x + 13, -3], [Y.x, Y.z + 0.3], [Y.x - 18, -4], [Y.x - 100, -4]], speed: 20, lock: (tt) => tt < 0.25 });
      const W = R.flags.spray || (R.flags.spray = H.waterSpray(R));
      H.onBreak(R, () => { R.kick(0.8, 0.4); R.flags.sprayT = t; W.emit(Y.x, 0.5, Y.z, 60, 4.5, 3.5); });
      if (R.flags.sprayT != null && t - R.flags.sprayT < 2) {
        const k = Math.floor(t * 60);                              // 60 Hz regardless of substeps
        if (R.once('sp' + k)) { W.emit(Y.x, 0.55, Y.z, 5, 1.1, 10.5); W.emit(Y.x, 0.5, Y.z, 2, 2.6, 5); }
      }
    },
    post(R, t, dt) { R.flags.spray?.update(dt); },
    camera(R, t) {
      const Y = R.flags.hy, u = R.clamp(t / 1.2, 0, 1);
      return { pos: new R.THREE.Vector3(Y.x - 2.5, 0.9, Y.z + 8.6), look: new R.THREE.Vector3(Y.x + 0.5 - 2 * u, 1.5 + u, Y.z + 0.6), fov: 45 };
    },
  };
  S.s23_explosion = {
    // camera moved off the storyboard spot (230,2.5,-14): a traffic-light pole at (233.2,-9.9) cut the frame.
    // The hero now comes WESTBOUND out of the fireball and blasts past the lens (t~1.05).
    setup(R) {
      R.anchor(240, -22);
      const s = R.car('sedan', 255, 3, PI / 2, { driver: null });
      R.flags.sedan = s;
      R.clearZone({ box: [205, -8, 300, 9], peds: false, parked: false });
    },
    frame(R, t) {
      if (R.once('boom', t >= -2 / 30)) { R.G.vehicles.explode(R.flags.sedan); R.kick(1.2, 0.7); }
      H.heroOnPath(R, t, { at0: [262, -3], path: [[320, -3], [150, -3]], speed: 24, t0: -0.4 });
      if (R.once('pass', t >= 1.0)) R.kick(0.6, 0.35);
    },
    camera(R, t) {
      return R.sampleKeys([{ t: 0, pos: [236.5, 1.7, -12.5], look: [255, 2.3, 1], fov: 50 }, { t: 2.4, pos: [236.8, 1.65, -12.2], look: [254, 2.9, 1], fov: 47 }], t, 'linear');
    },
  };
  S.s24_tiroteo = {
    warm: 1.5,
    setup(R) {
      const G = R.G, P = G.player;
      R.anchor(151.5, -399.5, { hide: false, exact: true, heading: PI }); // 10 m from the gang (storyboard: 15.5 m)
      G.combat.give('smg', 400); G.combat.select('smg', true);
      R.clearZone({ x: 155, z: -400, r: 24, vehicles: false });
      R.clearZone({ x: 152, z: -398, r: 45, peds: false, parked: false }); // no traffic stopping for Nico
      R.traffic(8);
      const W = ['pistol', 'smg', 'pistol', 'smg'];
      [151, 155, 159, 163].forEach((x, i) => R.ped(x, -409.5, { kind: 'gang', heading: 0, weapon: W[i], health: 1e6 }));
      R.flags.hostile = false;
      // gang return fire whizzes past Nico instead of hitting him (no blood puffs on the hero; tracers stay)
      const C = G.combat, hs = C.hitscan.bind(C);
      C.hitscan = (origin, dir, range, damage, shooter, opts) => {
        if (shooter !== 'player' && dir) { const a = (Math.random() < 0.5 ? -1 : 1) * (0.05 + Math.random() * 0.05), c = Math.cos(a), sn = Math.sin(a); const x = dir.x * c + dir.z * sn, z = -dir.x * sn + dir.z * c; dir = dir.clone ? dir.clone().set(x, dir.y + 0.02, z).normalize() : dir; }
        return hs(origin, dir, range, damage, shooter, opts);
      };
    },
    frame(R, t) {
      const G = R.G, P = G.player, C = G.combat;
      P.heading = PI; G.cameraRig.yaw = PI; G.cameraRig.pitch = 0.05;
      P.setAiming(true);
      if (R.once('hostile', t >= -1.0)) for (const p of R.peds) { G.npcs.makeHostile(p); p.health = 1e6; }
      // Nico: SMG bursts on the 8th notes (every 0.3 s), 3 rounds each
      const k = Math.floor((t + 1e-6) / 0.3);
      if (t >= 0 && t < 1.85 && R.once('b' + k)) R.flags.burst = { t0: t, n: 0, tgt: R.peds[k % R.peds.length] };
      const b = R.flags.burst;
      if (b && b.n < 3 && t >= b.t0 + b.n * 0.07) {
        b.n++;
        const o = C._muzzleWorld('smg', new R.THREE.Vector3());
        const tp = b.tgt?.position || { x: 155, y: 0, z: -409.5 };
        const d = new R.THREE.Vector3(tp.x - o.x + (Math.random() - 0.5) * 0.8, 1.2 - o.y + (Math.random() - 0.5) * 0.5, tp.z - o.z).normalize();
        C.fireWeapon('smg', o, d, 'player', { damage: 3, spread: 0.03 });
        P.playAnim?.('shoot');
      }
    },
  };
  // tighter over-the-shoulder than the storyboard (fov 45 made the gang 15 m away read as specks)
  S.s24_tiroteo.camera = (R, t) => R.sampleKeys([{ t: 0, pos: [150.1, 1.8, -395.2], look: [156, 1.2, -409.5], fov: 34 }, { t: 2.4, pos: [150.4, 1.77, -395.4], look: [157.5, 1.2, -409.5], fov: 32 }], t, 'linear');
  S.s25_contraplano = Object.assign({}, S.s24_tiroteo, {
    // the storyboard spot (158,1.2,-410.8) sat right behind a gang member who filled the frame: keep only
    // the two left-hand gang members and shoot from past the right end of their line
    setup(R) { S.s24_tiroteo.setup(R); for (const p of [...R.peds]) if (p.position.x > 157) R.remove(p); },
    camera: (R, t) => R.sampleKeys([{ t: 0, pos: [161, 1.45, -411.5], look: [151.5, 1.35, -399.5], fov: 19 }, { t: 1.2, pos: [160.7, 1.45, -411.5], look: [151.5, 1.35, -399.5], fov: 17 }], t, 'linear'),
  });
  S.s26_lancha = {
    setup(R) { R.anchor(470, 132); const b = R.G.missions.boat; b.visible = true; b.rotation.order = 'YXZ'; },
    frame(R, t) {
      const M = R.G.missions, b = M.boat, tt = Math.max(0, t + 0.4);
      const x = 502 + 2 * tt + 1.6 * tt * tt;
      b.visible = true;
      b.position.set(x, -0.45 + Math.sin(t * 5) * 0.04, 140);
      b.rotation.set(-0.1 - Math.min(0.06, tt * 0.03), PI / 2, Math.sin(t * 3.1) * 0.02);
      const k = Math.floor(t / 0.08);
      if (R.once('w' + k)) { M.burst.emit(x - 3.6, -0.2, 140, 4, '#e8fbff', 2.2, 1.6); M.burst.emit(x - 1.2, -0.3, 140.9, 2, '#ffffff', 1.4, 1.0); M.burst.emit(x - 1.2, -0.3, 139.1, 2, '#ffffff', 1.4, 1.0); }
    },
  };
  S.s27_costa_noche = {
    setup(R) { R.anchor(398, -90); R.clearZone({ box: [369, -260, 395, 40], peds: false }); },
    frame(R, t) {
      const v = H.heroOnPath(R, t, { at0: [378.6, -120], path: [[378.6, -200], [378.6, 60]], speed: 30, t0: -0.8 });
      if (v && R.once('cops', true)) {
        [['police', 378.6, 18], ['police', 382, 29], ['police', 378.6, 40], ['suv', 382, 58]].forEach(([type, x, gap], i) => {
          const c = R.car(type, x, v.position.z - gap, 0, { speed: 30, sirenOn: true, isPolice: true });
          c.sirenOn = true; R.chaseCar(c, v, { gap, lat: i % 2 ? -3.4 : 0 });
        });
      }
    },
    post(R) { for (const v of R.actors) if (v.isPolice) v.sirenOn = true; },
  };
  S.s28_faros = {
    // editor note: the panning camera made the car tiny and ended on a parked white SUV. Now a locked-off
    // telephoto (fov 24) straight down the westbound lane: the headlights come out of the neon, the car grows
    // and blasts past the left of the lens at t~2.1 (75.3 s pass-by SFX), the light bars close the shot.
    // Parked cars on the south kerb between the lens and the car are cleared (they framed the old ending).
    setup(R) {
      R.anchor(250, -12);
      R.clearZone({ box: [200, -6.5, 400, 0.5], peds: false, parked: false });
      R.clearZone({ box: [244, -13, 345, 0.5], peds: false });
    },
    frame(R, t) {
      // starts 49 m out (was 59 m: a speck for the first second at fov 24) at 24 m/s: still passes at t~2.1
      const v = H.heroOnPath(R, t, { at0: [306, -3], path: [[400, -3], [150, -3]], speed: 24, t0: -0.8 });
      if (v && R.once('cops', true)) {
        [[16, 0], [26, 3.4]].forEach(([gap, lat]) => { const c = R.car('police', v.position.x + gap, -3 - lat, -PI / 2, { speed: 24, sirenOn: true }); c.sirenOn = true; R.chaseCar(c, v, { gap, lat: -lat }); });
      }
    },
    post(R) { for (const v of R.actors) if (v.isPolice) v.sirenOn = true; },
  };
  S.s29_nico_primer_plano = {
    warm: 1.0,
    setup(R) {
      R.anchor(262, 11, { hide: false, exact: true, heading: PI - 0.6 });
      const pc = R.car('police', 262, 4, -PI / 2, { driver: null, sirenOn: true }); pc.sirenOn = true;
      R.clearZone({ x: 262, z: 10, r: 10, vehicles: false });
    },
    frame(R, t) {
      const P = R.G.player;
      P.velocity.set(0, 0, 0); R.axis = null;
      P.heading = PI - 0.6 * (1 - R.EASE.sineInOut(R.clamp(t / 1.2, 0, 1)));
      if (t >= 0) R.G.time.scale = 0.3;
    },
    post(R) { for (const v of R.actors) if (v.isPolice) v.sirenOn = true; },
    camera: (R, t) => R.sampleKeys([{ t: 0, pos: [262.2, 1.52, 8.6], look: [262, 1.44, 11], fov: 32 }, { t: 1.2, pos: [262.2, 1.52, 8.8], look: [262, 1.46, 11], fov: 30 }], t, 'linear'),
  };

  // ================================================================ LOGO / END CARD BACKDROPS
  S.s31_logo = {
    setup(R) { R.anchor(390, 0); R.hour(19.62); },
    frame(R, t) { if (R.once('tl', t >= 0)) { R.hour(19.62); R.daySpeed(0.12 / 4.8); } },
  };
  S.s32_cierre = {
    setup(R) { R.anchor(390, 0); },
  };
})();
