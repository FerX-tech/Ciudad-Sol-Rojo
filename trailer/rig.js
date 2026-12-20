// SOL ROJO trailer capture rig (in-page helper). Injected by trailer/capture.mjs after the game booted.
// Never edits game files: everything here is runtime monkey-patching of the live `window.G` instance.
//
// Contract with capture.mjs:
//   * an init script (before any game code) seeds Math.random, virtualises performance.now and swallows
//     requestAnimationFrame callbacks into window.__rig.raf (the game loop is frozen until RIG.step drains it).
//   * RIG.install(opts)          once per page: new game, hide DOM/markers, max graphics, hooks
//   * RIG.prepare(shot, script)  per shot: hour, anchor, traffic, actors (script.setup)
//   * RIG.step({t, render, capture, substeps}) advance one output frame (1/fps) -> dataURL | null
// Camera: the shot camera is computed AFTER the simulation of each frame (post-sim hook = after
// missions.update, the last sim system), handed to cameraRig.setCinematic(pos, look, fov, snap=true) so the
// game's own camera shake (explosions, impacts) still applies in cameraRig._finish, then RIG adds its own
// handheld noise right before the composer renders.
(function () {
  'use strict';
  const G = window.G;
  if (!G) throw new Error('rig.js: window.G missing');
  const THREE = G.THREE;
  const V3 = (a, b, c) => (Array.isArray(a) ? new THREE.Vector3(a[0], a[1], a[2]) : a && a.isVector3 ? a.clone() : new THREE.Vector3(a || 0, b || 0, c || 0));
  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const wrap = (a) => { a = (a + Math.PI) % (Math.PI * 2); if (a < 0) a += Math.PI * 2; return a - Math.PI; };
  const VC = window.__rig; // virtual clock + raf queue from the init script

  const EASE = {
    linear: (u) => u, none: (u) => u, spring: (u) => u,
    sineIn: (u) => 1 - Math.cos((u * Math.PI) / 2),
    sineOut: (u) => Math.sin((u * Math.PI) / 2),
    sineInOut: (u) => -(Math.cos(Math.PI * u) - 1) / 2,
    quadIn: (u) => u * u, quadOut: (u) => 1 - (1 - u) * (1 - u),
    quadInOut: (u) => (u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2),
    cubicInOut: (u) => (u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2),
    expoOut: (u) => (u >= 1 ? 1 : 1 - Math.pow(2, -10 * u)),
  };

  const R = (window.RIG = {
    G, THREE, V3, clamp, lerp, smooth, wrap, EASE,
    t: 0, fps: 30, shot: null, script: null, actors: [], peds: [], zones: [], flags: {}, onceKeys: new Set(),
    drive: null, hold: null, axis: null, cam: null, camOverride: null, noise: 0, kicks: [], log: [],
    skipRender: false, installed: false,
  });

  // ------------------------------------------------------------------ helpers
  R.once = (key, cond = true) => { if (!cond || R.onceKeys.has(key)) return false; R.onceKeys.add(key); return true; };
  R.note = (msg) => { R.log.push(`[${R.t.toFixed(2)}] ${msg}`); };
  R.err = (where, e) => { R.log.push(`ERR ${where}: ${(e && e.stack) || e}`); };
  R.lookOf = (name) => (R.shotsMeta && R.shotsMeta.looks && R.shotsMeta.looks[name]) || null;

  // seeded, deterministic smooth noise for handheld moves (independent of Math.random)
  const NZ = [];
  for (let i = 0; i < 12; i++) NZ.push({ f: 0.35 + i * 0.41 + (i % 3) * 0.13, p: i * 1.7 + 0.3 });
  R.nz = (t, ch, hi = false) => {
    let s = 0, w = 0;
    for (let i = 0; i < 4; i++) {
      const k = NZ[(ch * 4 + i) % NZ.length], f = hi ? k.f * 7 : k.f, a = 1 / (i + 1);
      s += Math.sin(t * f * Math.PI * 2 + k.p + ch * 2.1 + (R.seedPhase || 0)) * a; w += a;
    }
    return s / w;
  };
  R.kick = (amp, dur = 0.4) => R.kicks.push({ t0: R.t, amp, dur });

  // ------------------------------------------------------------------ install
  R.install = (opts = {}) => {
    if (R.installed) return;
    R.installed = true;
    R.opts = opts;
    // DOM: only the WebGL canvas
    const st = document.createElement('style');
    st.textContent = 'body > *:not(#game){display:none!important} #game, #game canvas{display:block!important}' +
      ' body{cursor:none!important;background:#000!important}';
    document.head.appendChild(st);
    G.autoPause = false;
    G.dynamicResolution = false;
    G.settings.quality = 'high';
    G.settings.volume = 0;
    try { G.input.lock = () => {}; G.input.unlock = () => {}; } catch (e) { R.err('input', e); }
    // fresh story, straight into gameplay (no title, no intro)
    try { G.newGame?.(); G.resetGame?.(); } catch (e) { R.err('resetGame', e); }
    G.setPhase('playing');
    G.time.daySpeed = 0;
    G.time.scale = 1;
    // graphics: pixel ratio, sizes, shadow map
    const pr = opts.pixelRatio || 1;
    G.renderer.setPixelRatio(pr);
    G.renderScale = pr;
    G.renderer.setSize(innerWidth, innerHeight);
    G.camera.aspect = innerWidth / innerHeight; G.camera.updateProjectionMatrix();
    G.post?.setSize?.(innerWidth, innerHeight);
    G.renderer.shadowMap.enabled = true;
    const sun = G.world?.sun;
    if (sun && opts.shadowMap && opts.shadowMap !== sun.shadow.mapSize.x) {
      sun.shadow.mapSize.set(opts.shadowMap, opts.shadowMap);
      if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
    }
    // missions: no contacts walking in, no markers / shells / arrows; keep the boat + burst particles
    const M = G.missions;
    if (M) {
      M._updateContacts = () => {};
      M._idleObjective = () => {};
      for (const c of Object.values(M.contacts || {})) { if (c?.ped) { try { G.npcs.remove(c.ped); } catch (e) {} c.ped = null; } }
      for (const tr of M.triggers || []) tr.hidden = true;
      const keep = new Set([M.boat, M.burst?.points, M.burst?.mesh, M.burst?.obj].filter(Boolean));
      R.keepFx = keep;
      const upd = M.update.bind(M);
      M.update = (dt) => {
        try { upd(dt); } catch (e) { R.err('missions.update', e); }
        try { for (const ch of M.fx?.root?.children || []) if (!keep.has(ch) && !(R.keepFx && R.keepFx.has(ch))) ch.visible = false; } catch (e) {}
        R._postSim(dt);
      };
    } else {
      // no missions module: hook after combat instead
      const C = G.combat; const upd = C.update.bind(C);
      C.update = (dt) => { upd(dt); R._postSim(dt); };
    }
    // police: optional post hook (pinning the helicopter etc.)
    if (G.police) {
      const pu = G.police.update.bind(G.police);
      G.police.update = (dt) => { pu(dt); try { R.script?.postPolice?.(R, R.t, dt); } catch (e) { R.err('postPolice', e); } };
    }
    // scripted controls
    const I = G.input;
    const oDrive = I.drive.bind(I), oHeld = I.held.bind(I), oAxis = I.axis.bind(I);
    I.drive = () => (R.drive ? { throttle: R.drive.throttle || 0, steer: R.drive.steer || 0 } : oDrive());
    I.held = (name) => (R.hold && name in R.hold ? !!R.hold[name] : oHeld(name));
    I.axis = () => (R.axis ? { x: R.axis.x || 0, y: R.axis.y || 0 } : oAxis());
    I.look = () => ({ x: 0, y: 0 });
    // render hook: skip frames we do not need, add handheld noise to the final camera
    const wrapRender = (orig) => function () {
      if (R.skipRender) { G.scene.updateMatrixWorld(); G.camera.updateMatrixWorld(); return; }
      R._applyNoise();
      R._hideClutter();
      return orig.apply(this, arguments);
    };
    if (G.post && G.post.render) G.post.render = wrapRender(G.post.render.bind(G.post));
    else { const rr = G.renderer.render.bind(G.renderer); R._rawRender = rr; G.renderer.render = wrapRender(rr); }
    try { R.tessellateGround(); } catch (e) { R.err('tessellateGround', e); }
    R.note(`installed pr=${pr} size=${innerWidth}x${innerHeight} post=${!!G.post} shadow=${sun?.shadow.mapSize.x}`);
  };

  // SwiftShader drops huge ground triangles that pass under a low camera at some positions (s03 f5-f7: the
  // 400 m boulevard quad vanished and the base grass at y=-0.08 showed through for three frames). Runtime fix:
  // split every long triangle of the static ground meshes (longest-edge bisection, shared midpoints -> no
  // T-junctions; new vertices appended so existing vertex offsets, e.g. breakable-prop ranges, stay valid).
  R.tessellateGround = (maxLen = 32) => {
    const W = G.world; if (!W?.group) return;
    let added = 0, meshes = 0;
    for (const m of W.group.children) {
      if (!m.isMesh || m.material !== W.mats?.[0]) continue; // the atlas ground (roads, pavements, grass)
      const g = m.geometry, idx = g.index; if (!idx) continue;
      const names = Object.keys(g.attributes), A = {}, size = {};
      for (const n of names) { A[n] = Array.from(g.attributes[n].array); size[n] = g.attributes[n].itemSize; }
      const P = A.position, base = g.attributes.position.count;
      let nv = base;
      const mids = new Map(), out = [];
      const len2 = (a, b) => { const dx = P[a * 3] - P[b * 3], dy = P[a * 3 + 1] - P[b * 3 + 1], dz = P[a * 3 + 2] - P[b * 3 + 2]; return dx * dx + dy * dy + dz * dz; };
      const mid = (a, b) => {
        const k = a < b ? a * 4194304 + b : b * 4194304 + a;
        let v = mids.get(k); if (v != null) return v;
        for (const n of names) { const s = size[n], arr = A[n]; for (let i = 0; i < s; i++) arr.push((arr[a * s + i] + arr[b * s + i]) / 2); }
        if (A.normal) { const o = nv * 3, N = A.normal, l = Math.hypot(N[o], N[o + 1], N[o + 2]) || 1; N[o] /= l; N[o + 1] /= l; N[o + 2] /= l; }
        v = nv++; mids.set(k, v); return v;
      };
      const M2 = maxLen * maxLen, src = idx.array, stack = [];
      for (let t = 0; t < src.length; t += 3) {
        stack.push(src[t], src[t + 1], src[t + 2]);
        while (stack.length) {
          const c = stack.pop(), b = stack.pop(), a = stack.pop();
          const ab = len2(a, b), bc = len2(b, c), ca = len2(c, a), mx = Math.max(ab, bc, ca);
          if (mx <= M2) { out.push(a, b, c); continue; }
          if (mx === ab) { const q = mid(a, b); stack.push(a, q, c, q, b, c); }
          else if (mx === bc) { const q = mid(b, c); stack.push(a, b, q, a, q, c); }
          else { const q = mid(c, a); stack.push(a, b, q, q, b, c); }
        }
      }
      if (nv === base) continue;
      g.dispose(); // drop the uploaded GPU buffers; the renderer re-uploads the new arrays on the next draw
      for (const n of names) {
        const old = g.attributes[n], Ctor = old.array.constructor;
        g.setAttribute(n, new THREE.BufferAttribute(new Ctor(A[n]), size[n], old.normalized));
      }
      g.setIndex(nv > 65535 ? new THREE.Uint32BufferAttribute(out, 1) : new THREE.Uint16BufferAttribute(out, 1));
      g.computeBoundingSphere(); g.computeBoundingBox();
      added += nv - base; meshes++;
    }
    R.note(`tessellateGround: ${meshes} meshes, +${added} vertices`);
  };

  // ------------------------------------------------------------------ per-shot preparation
  R.prepare = (shot, script, meta) => {
    R.shot = shot; R.script = script || {}; R.shotsMeta = meta || R.shotsMeta;
    R.onceKeys.clear(); R.flags = {}; R.kicks = []; R.cam = null; R.camOverride = null; R.chaseState = null;
    R.drive = null; R.hold = null; R.axis = null; R.zones = [];
    let h = 0; for (const ch of shot.id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    R.seedPhase = (h % 1000) / 159;
    const P = G.player;
    P.invuln = 1e9;
    G.police?.clear?.(true);
    if (shot.hour != null) R.hour(shot.hour);
    const sc = R.script;
    // default anchor: the shot location (the shadow box, traffic and peds stream around the player)
    const c = shot.location?.center || [0, 0, 0];
    R.anchor(c[0], c[2]);
    try { sc.setup?.(R); } catch (e) { R.err('setup', e); }
    R.refill();
  };

  R.hour = (h) => { G.time.hour = h; G.time.daySpeed = 0; };
  R.daySpeed = (gameHoursPerSec) => { G.time.daySpeed = gameHoursPerSec; };

  // move the (hidden) player somewhere off the road so streaming / shadows centre on the action
  R.anchor = (x, z, { hide = true, heading = 0, exact = false } = {}) => {
    const P = G.player, W = G.world;
    if (P.vehicle) { try { P.exitVehicle(true); } catch (e) {} }
    let px = x, pz = z;
    if (!exact && W?.isRoad) {
      const bad = (qx, qz) => W.isRoad(qx, qz) || W.isWater?.(qx, qz) || W.collideCircle(qx, qz, 0.5).hit;
      if (bad(px, pz)) {
        let found = false;
        for (let r = 2; r < 60 && !found; r += 2) for (let a = 0; a < 16 && !found; a++) {
          const qx = x + Math.cos(a / 16 * Math.PI * 2) * r, qz = z + Math.sin(a / 16 * Math.PI * 2) * r;
          if (!bad(qx, qz)) { px = qx; pz = qz; found = true; }
        }
      }
    }
    P.respawn?.(px, pz);
    P.position.set(px, 0, pz);
    P.velocity?.set?.(0, 0, 0);
    P.heading = heading;
    P.invuln = 1e9;
    P.setModelVisible?.(!hide);
    R.anchorPos = { x: px, z: pz };
  };

  // re-stream traffic / peds / parked cars immediately around the new anchor
  R.refill = () => {
    const VH = G.vehicles, N = G.npcs, P = G.player;
    const c = { x: P.position.x, z: P.position.z };
    try {
      for (const v of [...VH.list]) {
        if (v.persistent || v === P.vehicle) continue;
        if (Math.hypot(v.position.x - c.x, v.position.z - c.z) > 230) VH.remove(v);
      }
      const want = Math.round((VH.trafficTarget || 30) * (VH._density?.(c.x, c.z) ?? 1));
      for (let i = 0; i < want * 2 && (VH.trafficCount || 0) < want; i++) { VH._spawnTraffic?.(c, true); VH.trafficCount = (VH.trafficCount || 0) + 1; }
      VH._streamParked?.(c, true);
    } catch (e) { R.err('refill vehicles', e); }
    try {
      for (const p of [...N.list]) if (!p.persistent && Math.hypot(p.position.x - c.x, p.position.z - c.z) > 160) N.remove(p);
      N._initialFill = false;
    } catch (e) { R.err('refill peds', e); }
  };
  R.traffic = (n) => { if (G.vehicles) G.vehicles.trafficTarget = n; };

  // remove ambient peds / vehicles in a zone every frame
  R.clearZone = (z) => { R.zones.push(Object.assign({ peds: true, vehicles: true, r: 30 }, z)); };
  R._applyZones = () => {
    if (!R.zones.length) return;
    const VH = G.vehicles, N = G.npcs, P = G.player;
    for (const z of R.zones) {
      const zx = z.follow ? z.follow.position.x : z.x, zz = z.follow ? z.follow.position.z : z.z;
      const inZ = (p) => (z.box ? p.x > z.box[0] && p.x < z.box[2] && p.z > z.box[1] && p.z < z.box[3] : Math.hypot(p.x - zx, p.z - zz) < z.r);
      if (z.vehicles) for (const v of [...VH.list]) {
        if (v.persistent || v === P.vehicle || R.actors.includes(v)) continue;
        if (z.parked === false && v.parked) continue;
        if (inZ(v.position)) VH.remove(v);
      }
      if (z.peds) for (const p of [...N.list]) {
        if (p.persistent || R.peds.includes(p)) continue;
        if (inZ(p.position)) N.remove(p);
      }
    }
  };

  // ------------------------------------------------------------------ actors
  R.car = (type, x, z, heading = 0, o = {}) => {
    const VH = G.vehicles;
    const v = VH.spawn(type, x, z, heading, Object.assign({ persistent: true, driver: o.driver === undefined ? 'ai' : o.driver }, o));
    v.persistent = true;
    if (o.name) { v.name = v.model = o.name; }
    if (v.driver === 'ai' || v.driver === 'police') { v.ai.mode = o.aiMode || 'none'; v._extT = VH.t; v.sleep = false; }
    if (o.sirenOn) v.sirenOn = true;
    if (o.speed) { v.velocity.set(Math.sin(heading) * o.speed, 0, Math.cos(heading) * o.speed); v.speed = o.speed; v.sleep = false; }
    R.actors.push(v);
    return v;
  };
  // the red Relámpago GT; Nico (the player model) sits in it unless o.empty
  R.hero = (x, z, heading = 0, o = {}) => {
    const look = R.shotsMeta?.hero || {};
    const v = R.car('sports', x, z, heading, Object.assign({ color: look.color || '#e01e37', name: look.modelName || 'Relámpago GT' }, o));
    R.heroCar = v;
    if (!o.empty) R.seat(v);
    return v;
  };
  // put Nico in the driver seat instantly; the car stays script-driven (driver 'ai', ai.mode 'none')
  R.seat = (v) => {
    const P = G.player;
    if (P.vehicle && P.vehicle !== v) { try { P.exitVehicle(true); } catch (e) {} }
    P.setModelVisible?.(true);
    P.position.set(v.position.x, 0, v.position.z);
    const drv = v.driver;
    v.driver = null;
    P.enterVehicle(v);
    P._finishEnter(v);
    v.driver = drv || 'ai';
    if (v.ai) v.ai.mode = 'none';
    v.lightsOn = true;
    P.invuln = 1e9;
  };
  R.ped = (x, z, o = {}) => {
    const look = typeof o.look === 'string' ? R.lookOf(o.look) : o.look;
    const opts = Object.assign({ kind: 'ped', persistent: true, idle: o.hostile ? undefined : (o.idle || 'stand'), state: o.hostile ? undefined : 'idle' }, o, { look: look || undefined });
    const p = G.npcs.spawnPed(x, z, opts);
    if (!p) { R.note('ped spawn failed'); return null; }
    p.persistent = true;
    if (o.heading != null) { p.heading = o.heading; p.ai.wantH = o.heading; p.object.rotation.y = o.heading; G.npcs._place?.(p); }
    if (o.weaponOut) p.weaponOut = true;
    R.peds.push(p);
    return p;
  };
  R.remove = (a) => {
    if (!a) return;
    if (a.object && R.actors.includes(a)) { R.actors.splice(R.actors.indexOf(a), 1); G.vehicles.remove(a); }
    else if (R.peds.includes(a)) { R.peds.splice(R.peds.indexOf(a), 1); G.npcs.remove(a); }
  };

  // ------------------------------------------------------------------ driving
  // Pure-pursuit path follower writing straight into v.ctrl (cars are driver 'ai' with ai.mode 'none').
  // path: [[x,z],...]; o.speed: number | (t)=>number (m/s); o.hb: (t, st)=>bool; o.lock: hold the speed
  // exactly (rescales velocity after physics, not while airborne); o.gain steering gain; o.look lookahead.
  R.follow = (v, path, o = {}) => {
    const st = { v, path: path.map((p) => ({ x: p[0], z: p[1] })), i: 0, o, done: false };
    // cumulative lengths
    st.L = [0];
    for (let k = 1; k < st.path.length; k++) st.L.push(st.L[k - 1] + Math.hypot(st.path[k].x - st.path[k - 1].x, st.path[k].z - st.path[k - 1].z));
    v._follow = st;
    v.ai && (v.ai.mode = 'none');
    return st;
  };
  const _proj = (st, x, z) => { // closest point on path from segment st.i onward -> {s (arc length), seg}
    const P = st.path;
    let best = { d: Infinity, s: 0, seg: st.i };
    for (let k = Math.max(0, st.i); k < P.length - 1 && k < st.i + 4; k++) {
      const ax = P[k].x, az = P[k].z, bx = P[k + 1].x, bz = P[k + 1].z;
      const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1;
      const u = clamp(((x - ax) * dx + (z - az) * dz) / l2, 0, 1);
      const qx = ax + dx * u, qz = az + dz * u, d = Math.hypot(x - qx, z - qz);
      if (d < best.d) best = { d, s: st.L[k] + u * Math.sqrt(l2), seg: k };
    }
    return best;
  };
  R.pathPoint = (st, s) => {
    const P = st.path, L = st.L;
    if (s <= 0) { const dx = P[1].x - P[0].x, dz = P[1].z - P[0].z, l = Math.hypot(dx, dz) || 1; return { x: P[0].x + dx / l * s, z: P[0].z + dz / l * s }; }
    for (let k = 0; k < P.length - 1; k++) if (s <= L[k + 1]) { const u = (s - L[k]) / (L[k + 1] - L[k] || 1); return { x: lerp(P[k].x, P[k + 1].x, u), z: lerp(P[k].z, P[k + 1].z, u) }; }
    const n = P.length, dx = P[n - 1].x - P[n - 2].x, dz = P[n - 1].z - P[n - 2].z, l = Math.hypot(dx, dz) || 1, e = s - L[n - 1];
    return { x: P[n - 1].x + dx / l * e, z: P[n - 1].z + dz / l * e };
  };
  const _ctl = (st, t, dt) => {
    const v = st.v, o = st.o, S = v.spec, c = v.ctrl, VH = G.vehicles;
    if (v.wrecked || v.removed) return;
    v._extT = VH.t; v.sleep = false; v.stopRequested = false;
    const pr = _proj(st, v.position.x, v.position.z);
    st.i = pr.seg; st.s = pr.s;
    const sp = Math.abs(v.speed);
    const look = typeof o.look === 'function' ? o.look(t, st) : (o.look ?? Math.max(5, sp * 0.45));
    const tp = R.pathPoint(st, pr.s + look);
    const ang = wrap(Math.atan2(tp.x - v.position.x, tp.z - v.position.z) - v.heading);
    const gain = o.gain ?? 1.8;
    c.steer = clamp(ang * gain + (o.steerBias ? o.steerBias(t, st) : 0), -S.steer, S.steer);
    let want = typeof o.speed === 'function' ? o.speed(t, st) : (o.speed ?? 20);
    if (st.L.length && pr.s > st.L[st.L.length - 1] + (o.overrun ?? 1e9)) want = 0;
    c.reverse = 0;
    if (v.speed < want - 0.3) { c.accel = clamp((want - v.speed) * 0.35, 0.25, 1); c.brake = 0; }
    else if (v.speed > want + 0.8) { c.accel = 0; c.brake = clamp((v.speed - want) * 0.15, 0, 1); }
    else { c.accel = 0.2; c.brake = 0; }
    c.handbrake = o.hb ? !!o.hb(t, st) : false;
    st.want = want;
  };
  const _lock = (st, t) => {
    const v = st.v, o = st.o;
    if (!o.lock || v.airborne || v.wrecked) return;
    if (typeof o.lock === 'function' && !o.lock(t, st)) return;
    const want = st.want; if (!(want > 0)) return;
    const vl = Math.hypot(v.velocity.x, v.velocity.z);
    if (vl < 0.5) { v.velocity.set(Math.sin(v.heading) * want, 0, Math.cos(v.heading) * want); v.speed = want; return; }
    const k = want / vl;
    v.velocity.x *= k; v.velocity.z *= k; v.speed *= k;
  };
  // simple formation follower: keep `gap` metres behind `target` along its path (police pack)
  R.chaseCar = (v, target, o = {}) => {
    v._chase = { target, o };
    v.ai && (v.ai.mode = 'none');
    return v;
  };
  const _chaseCtl = (v, t) => {
    const { target, o } = v._chase, c = v.ctrl, S = v.spec;
    if (v.wrecked || v.removed || !target) return;
    v._extT = G.vehicles.t; v.sleep = false;
    const th = target.heading, fx = Math.sin(th), fz = Math.cos(th), rx = -Math.cos(th), rz = Math.sin(th);
    const gap = o.gap ?? 12, lat = o.lat ?? 0;
    const gx = target.position.x - fx * gap + rx * lat, gz = target.position.z - fz * gap + rz * lat;
    const lx = gx + fx * (6 + Math.abs(v.speed) * 0.4), lz = gz + fz * (6 + Math.abs(v.speed) * 0.4);
    const ang = wrap(Math.atan2(lx - v.position.x, lz - v.position.z) - v.heading);
    c.steer = clamp(ang * 1.7, -S.steer, S.steer);
    // along-track error: positive = we are behind the slot
    const along = (gx - v.position.x) * fx + (gz - v.position.z) * fz;
    const want = Math.max(0, Math.abs(target.speed) + clamp(along * 0.6, -8, 10));
    c.reverse = 0; c.handbrake = false;
    if (v.speed < want) { c.accel = clamp((want - v.speed) * 0.4, 0.2, 1); c.brake = 0; } else { c.accel = 0; c.brake = clamp((v.speed - want) * 0.2, 0, 1); }
    if (o.lock !== false && !v.airborne) { // keep formation tight (rescale speed toward want)
      const vl = Math.hypot(v.velocity.x, v.velocity.z);
      if (vl > 2) { const k = lerp(1, want / vl, 0.25); v.velocity.x *= k; v.velocity.z *= k; v.speed *= k; }
    }
  };

  // on-foot walk for the player (scripted stick): heading direction + speed mode
  R.walk = (heading, mag = 1, walkMode = true) => {
    const P = G.player;
    P.walkMode = !!walkMode;
    G.cameraRig.yaw = heading;
    R.axis = { x: 0, y: mag };
  };

  // ------------------------------------------------------------------ camera
  // keys: [{t, pos, look, fov}] (t in shot seconds); ease over the whole key span; catmull-rom between keys
  const crom = (p0, p1, p2, p3, u) => {
    const u2 = u * u, u3 = u2 * u;
    return 0.5 * ((2 * p1) + (-p0 + p2) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u2 + (-p0 + 3 * p1 - 3 * p2 + p3) * u3);
  };
  const sampleArr = (keys, field, tt) => {
    const n = keys.length;
    if (n === 1) return keys[0][field].slice();
    let k = 0; while (k < n - 2 && tt > keys[k + 1].t) k++;
    const k0 = keys[Math.max(0, k - 1)], k1 = keys[k], k2 = keys[k + 1], k3 = keys[Math.min(n - 1, k + 2)];
    const u = clamp((tt - k1.t) / ((k2.t - k1.t) || 1), 0, 1);
    const out = [];
    for (let i = 0; i < k1[field].length; i++) {
      const a1 = k1[field][i], a2 = k2[field][i];
      const a0 = k0 === k1 ? 2 * a1 - a2 : k0[field][i], a3 = k3 === k2 ? 2 * a2 - a1 : k3[field][i];
      out.push(crom(a0, a1, a2, a3, u));
    }
    return out;
  };
  R.sampleKeys = (keys, t, ease = 'linear') => {
    if (!keys || !keys.length) return null;
    const t0 = keys[0].t, t1 = keys[keys.length - 1].t;
    const u = t1 > t0 ? clamp((t - t0) / (t1 - t0), 0, 1) : 0;
    const tt = t0 + (EASE[ease] || EASE.linear)(u) * (t1 - t0);
    const pos = sampleArr(keys, 'pos', tt), look = sampleArr(keys, 'look', tt);
    const fk = keys.map((k) => ({ t: k.t, f: [k.fov ?? 50] }));
    const fov = sampleArr(fk, 'f', tt)[0];
    return { pos: V3(pos), look: V3(look), fov };
  };
  // damped chase camera behind a vehicle
  R.chaseCam = (v, o = {}, dt = 1 / 30) => {
    const s = R.chaseState || (R.chaseState = { init: false, pos: new THREE.Vector3(), look: new THREE.Vector3(), dir: new THREE.Vector3() });
    const vel = v.velocity, sp = Math.hypot(vel.x, vel.z);
    const hx = Math.sin(v.heading), hz = Math.cos(v.heading);
    const dx = sp > 3 ? lerp(hx, vel.x / sp, 0.5) : hx, dz = sp > 3 ? lerp(hz, vel.z / sp, 0.5) : hz;
    const dl = Math.hypot(dx, dz) || 1;
    const fx = dx / dl, fz = dz / dl, rx = -fz, rz = fx;
    const back = o.back ?? 7, up = o.up ?? 2, right = o.right ?? 0;
    const want = new THREE.Vector3(v.position.x - fx * back + rx * right, (v.position.y || 0) + up, v.position.z - fz * back + rz * right);
    const lk = new THREE.Vector3(v.position.x + fx * (o.lookAhead ?? 4), (v.position.y || 0) + (o.lookUp ?? 1.0), v.position.z + fz * (o.lookAhead ?? 4));
    if (!s.init) { s.pos.copy(want); s.look.copy(lk); s.init = true; }
    const kp = 1 - Math.exp(-(o.stiff ?? 6) * dt), kl = 1 - Math.exp(-(o.lookStiff ?? 10) * dt);
    // velocity feed-forward: the camera moves with the car, the damping only absorbs turns / speed changes
    s.pos.addScaledVector(vel, dt); s.look.addScaledVector(vel, dt);
    s.pos.lerp(want, kp); s.look.lerp(lk, kl);
    if (o.minY != null) s.pos.y = Math.max(s.pos.y, o.minY);
    return { pos: s.pos.clone(), look: s.look.clone(), fov: o.fov ?? 55 };
  };
  R.orbitCam = (center, o = {}, t = R.t) => {
    const c = center.position || V3(center);
    const u = clamp((t - (o.t0 ?? 0)) / ((o.t1 ?? R.shot.duration) - (o.t0 ?? 0)), 0, 1);
    const a = lerp(o.a0 ?? 0, o.a1 ?? 1, (EASE[o.ease] || EASE.sineInOut)(u));
    const r = lerp(o.r0 ?? 8, o.r1 ?? o.r0 ?? 8, u), y = lerp(o.y0 ?? 2, o.y1 ?? o.y0 ?? 2, u);
    return { pos: new THREE.Vector3(c.x + Math.sin(a) * r, (c.y || 0) + y, c.z + Math.cos(a) * r), look: new THREE.Vector3(c.x, (c.y || 0) + (o.lookUp ?? 1), c.z), fov: lerp(o.fov0 ?? 45, o.fov1 ?? o.fov0 ?? 45, u) };
  };
  // relative tracking: camera at target + offset (world axes), looking at target + lookOff
  R.trackCam = (v, o = {}) => {
    const p = v.position;
    const off = o.offset || [0, 2, -8], lo = o.lookOff || [0, 1, 0];
    if (o.local) {
      const h = v.heading, f = [Math.sin(h), Math.cos(h)], r = [-Math.cos(h), Math.sin(h)];
      return { pos: new THREE.Vector3(p.x + r[0] * off[0] + f[0] * off[2], p.y + off[1], p.z + r[1] * off[0] + f[1] * off[2]),
        look: new THREE.Vector3(p.x + r[0] * lo[0] + f[0] * lo[2], p.y + lo[1], p.z + r[1] * lo[0] + f[1] * lo[2]), fov: o.fov ?? 50 };
    }
    return { pos: new THREE.Vector3(p.x + off[0], (o.absY ? 0 : p.y) + off[1], p.z + off[2]), look: new THREE.Vector3(p.x + lo[0], p.y + lo[1], p.z + lo[2]), fov: o.fov ?? 50 };
  };

  R._computeCamera = (dt) => {
    const sh = R.shot, sc = R.script, t = R.t;
    let cam = null;
    try { if (sc.camera) cam = sc.camera(R, t, dt); } catch (e) { R.err('camera', e); }
    if (!cam) {
      const C = sh.camera || {};
      if (C.type === 'chase' && R.heroCar) cam = R.chaseCam(R.heroCar, { back: C.offset?.back, up: C.offset?.up, right: C.offset?.right, lookAhead: C.lookAhead, fov: C.fov }, dt);
      else cam = R.sampleKeys(C.keys, t, C.ease);
    }
    if (!cam) return;
    if (!cam.pos.isVector3) cam.pos = V3(cam.pos);
    if (!cam.look.isVector3) cam.look = V3(cam.look);
    R.cam = cam;
    // never under the ground / water surface
    const gy = (G.world?.groundHeight?.(cam.pos.x, cam.pos.z) ?? 0) + 0.12;
    if (cam.pos.y < gy) cam.pos.y = gy;
    G.cameraRig.setCinematic(cam.pos, cam.look, cam.fov, true);
    G.cameraRig.fov = cam.fov;
  };
  R._applyNoise = () => {
    const cam = G.camera, t = R.t;
    // re-assert the exact framing (cameraRig._finish may have added the game's own shake: keep it unless disabled)
    if (R.cam && R.script.gameShake === false) { cam.position.copy(R.cam.pos); cam.lookAt(R.cam.look); }
    const sh = (typeof R.script.shake === 'function' ? R.script.shake(R, t) : R.script.shake) ?? R.shot.camera?.shake ?? 0;
    let kick = 0;
    for (const k of R.kicks) { const e = (t - k.t0) / k.dur; if (e >= 0 && e < 1) kick += k.amp * (1 - e) * (1 - e); }
    if (sh > 0 || kick > 0) {
      const a = sh;
      cam.position.x += R.nz(t, 0) * a * 0.05;
      cam.position.y += R.nz(t, 1) * a * 0.04;
      cam.rotateY(R.nz(t, 2) * a * 0.014 + R.nz(t, 5, true) * kick * 0.02);
      cam.rotateX(R.nz(t, 3) * a * 0.011 + R.nz(t, 6, true) * kick * 0.02);
      cam.rotateZ(R.nz(t, 4) * a * 0.008 + R.nz(t, 7, true) * kick * 0.012);
    }
    if (Math.abs(cam.fov - (R.cam?.fov ?? cam.fov)) > 0.01) { cam.fov = R.cam.fov; }
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
  };

  // game clutter that must never show in a trailer frame: combat pickups (armour / weapon / cash cubes) with their
  // light beams and ground rings. combat.update re-enables them every frame, so hide right before each render.
  R._hideClutter = () => {
    const C = G.combat; if (!C || R.script?.keepPickups) return;
    if (!R._hcN) { R._hcN = 1; R.note('hideClutter active'); }
    try {
      for (const k in C.pickupMeshes || {}) C.pickupMeshes[k].visible = false;
      if (C.beamMesh) C.beamMesh.visible = false;
      if (C.glowMesh) C.glowMesh.visible = false;
    } catch (e) { R.err('hideClutter', e); }
  };

  // ------------------------------------------------------------------ post-sim hook (after missions.update)
  R._postSim = (dt) => {
    try {
      for (const v of R.actors) { if (v._follow) _lock(v._follow, R.t); }
      R._applyZones();
      if (R.shot?.wanted == null && G.police?.wanted > 0 && !R.script.keepWanted) G.police.clear(true);
      const P = G.player; P.invuln = 1e9; if (P.health < 50) P.health = 100;
      R.script.post?.(R, R.t, dt);
    } catch (e) { R.err('postSim', e); }
    R._computeCamera(dt);
  };
  // pre-sim: scripted controllers + per-frame script logic
  R._preSim = (dt) => {
    try { R.script.frame?.(R, R.t, dt); } catch (e) { R.err('frame', e); }
    for (const v of R.actors) {
      try { if (v._follow) _ctl(v._follow, R.t, dt); else if (v._chase) _chaseCtl(v, R.t); else if (v.ai?.mode === 'none' && !v.wrecked) v._extT = G.vehicles.t; } catch (e) { R.err('ctl', e); }
    }
  };

  // ------------------------------------------------------------------ one output frame
  R.step = (o) => {
    const fps = o.fps || 30, n = Math.max(1, o.substeps | 0 || 1), dt = 1 / fps / n;
    const tEnd = o.t;
    let out = null;
    for (let i = 0; i < n; i++) {
      R.t = tEnd - (n - 1 - i) * dt;
      R._preSim(dt);
      VC.t += dt;
      R.skipRender = !(o.render && i === n - 1);
      const q = VC.raf.splice(0);
      for (const cb of q) { try { cb(VC.base + VC.t * 1000); } catch (e) { R.err('raf', e); } }
    }
    R.t = tEnd;
    if (o.render && o.capture) {
      const t0 = performance.__real();
      out = G.renderer.domElement.toDataURL('image/png');
      R.lastEncodeMs = performance.__real() - t0;
    }
    return out;
  };

  R.state = () => {
    const P = G.player, h = R.heroCar;
    const r1 = (n) => Math.round(n * 100) / 100;
    return {
      t: r1(R.t), hour: r1(G.time.hour), scale: G.time.scale, veh: G.vehicles.list.length, peds: G.npcs.list.length, wanted: G.police?.wanted,
      player: [r1(P.position.x), r1(P.position.z)], inCar: !!P.vehicle,
      hero: h ? { x: r1(h.position.x), y: r1(h.position.y), z: r1(h.position.z), h: r1(h.heading), sp: r1(h.speed), air: !!h.airborne, wrecked: !!h.wrecked } : null,
      cam: R.cam ? [r1(R.cam.pos.x), r1(R.cam.pos.y), r1(R.cam.pos.z)] : null, calls: G.renderer.info.render.calls, tris: G.renderer.info.render.triangles,
      broken: G.world?.brokenCount,
    };
  };
})();
