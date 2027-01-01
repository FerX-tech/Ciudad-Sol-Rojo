// SOL ROJO — Puerto Palmera. Third-person camera rig.
// Modes: 'foot' (orbit behind Daniel), 'aim' (over the shoulder, zoomed), 'car' (chase / far / bonnet / driver's seat),
// over an open bonnet ('bay': close to his shoulder, framing the engine while he stands there), behind a caravan, along slopes,
// plus a cinematic title flyover, a death/arrest orbit and an optional scripted override.
// Collision: cone of rays (≈ sphere cast) against buildings, props and vehicles, a lateral shoulder
// check (auto/manual shoulder swap, X), thin-prop proximity push, canopy/awning height caps,
// and a dithered fade of the player model when the camera is squeezed against him.
import * as THREE from 'three';
import { clamp, lerp, damp, dampAngle, wrapAngle, smoothstep } from './util.js';

const FOV_FOOT = 62, FOV_AIM = 46;
const CAR_VIEWS = [
  { name: 'cerca', kind: 'chase', dist: 6.2, height: 1.15, pitch: 0.17 },
  { name: 'lejos', kind: 'chase', dist: 9.5, height: 1.5, pitch: 0.2 },
  { name: 'capó', kind: 'hood', dist: 0, height: 0, pitch: 0.04 },
  { name: 'interior', kind: 'cockpit', dist: 0, height: 0, pitch: 0.06 },
];
const FOV_CABIN = 72, NEAR_CABIN = 0.06, CABIN_LOOK = 2.4;
const FOOT_VIEWS = [
  { dist: 4.5, shoulder: 0.38 },
  { dist: 6.8, shoulder: 0.3 },
  { dist: 3.2, shoulder: 0.45 },
];
const AIM_DIST = 1.8, AIM_SHOULDER = 0.82;
const CAM_R = 0.22;          // camera "sphere" radius (near-plane half diagonal + margin)
const WALL_GAP = 0.25;       // distance kept from walls along the cast
const WALL_MIN = 0.3;        // final clearance kept from any wall face (the lens never sits flush on a wall)
const NEAR_DEF = 0.1, NEAR_MIN = 0.06;
const SWING_OFFS = [0.35, -0.35, 0.7, -0.7, 1.05, -1.05, 1.4, -1.4];

const _fwd = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3();
const _pivot = new THREE.Vector3();
const _desired = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _rdir = new THREE.Vector3();
const _tmp = new THREE.Vector3();
const _tmp2 = new THREE.Vector3();
const _look = new THREE.Vector3();
const _o = new THREE.Vector3();
const _castRes = { d: Infinity, thin: false };
const _po = new THREE.Vector3();
const _pd = new THREE.Vector3();
const _saveR = new THREE.Vector3();
const _bay = new THREE.Vector3(), _bayP = new THREE.Vector3(), _bayQ = new THREE.Quaternion(), _m4 = new THREE.Matrix4(), _UP = new THREE.Vector3(0, 1, 0);
const BAY_R = 1.5, BAY_SIDE = 0.5, BAY_PITCH = 0.62, FOV_BAY = 50, FLAP_SIDE = 0.95, FLAP_PITCH = 0.14;   // over an open bonnet, and under a flap that swings up over his head
const _qa = new THREE.Quaternion(), _qb = new THREE.Quaternion(), _qc = new THREE.Quaternion();
const _eu = new THREE.Euler(0, 0, 0, 'YXZ');
const _probeRes = { d: 0, len: 1, vis: 1, dHead: 9, q: 0, sh: 0 };

const isThin = (c) => (c.maxX - c.minX) < 1.3 && (c.maxZ - c.minZ) < 1.3;
// Street-tree crowns have no colliders. Measured underside of the three tree templates (world units at
// scale 1): bottom(dd) ≈ B0 + K·dd² up to a radius A from the trunk.
const CROWN_B0 = [2.6, 3.4, 2.0], CROWN_K = [0.19, 0.17, 0.1], CROWN_A = [2.9, 3.0, 3.4];
const _crownTmp = { b0: 0, k: 0, a: 0 };

export class CameraRig {
  constructor(G) {
    this.G = G;
    this.mode = 'foot';
    this.yaw = 0;
    this.pitch = 0.2;
    this.fov = FOV_FOOT;
    this.carView = 0;
    this.footView = 0;
    this.inCabin = false;       // the frame is drawn from a car's driver's seat (vehicles, gfx, audio and hud may ask)
    this.carKind = null;        // 'chase' | 'hood' | 'cockpit' while in a car, else null
    this._cab = { yaw: 0, pitch: 0, idle: 0, last: 0, lastP: 0, v: null, ax: 0, az: 0, ay: 0, vx: 0, vz: 0, lean: 0, back: 0, vh: 0 };
    this.side = 1;              // preferred shoulder: 1 = right, -1 = left (X swaps)
    this.forward = new THREE.Vector3(0, 0, 1);
    this.right = new THREE.Vector3(-1, 0, 0);
    this.position = new THREE.Vector3(0, 30, -30);

    this._dist = 4.5;
    this._shoulder = 0.38;
    this._sideS = 1;            // smoothed effective shoulder side
    this._autoSide = 0;         // temporary automatic swap (0 = none)
    this._autoSideT = 0;
    this._shAllow = 1;          // lateral clearance for the shoulder offset (m)
    this._hipK = 0;
    this._pivotY = 1.55;
    this._pivotS = new THREE.Vector3();
    this._pivotInit = false;
    this._collK = 1;            // fraction of the desired distance kept after collision
    this._capY = 999;           // smoothed canopy / awning height cap
    this._raise = 0;            // smoothed lift when squeezed close to the player
    this._freeLook = 0;         // seconds of manual look left in a car
    this._idleLook = 0;         // seconds without mouse on foot
    this._carDist = 6.2;
    this._carSpeedSm = 0;
    this._prevCarSpeed = 0;
    this._lookBackW = 0;
    this._hoodW = 0;
    this._enterSwing = 0;       // seconds left of the fast swing behind a car we just got into
    this._fade = 1;
    this._thinLat = 0;          // smoothed sideways nudge around thin props (palms, poles)
    this._thinPull = 0;         // smoothed pull-in past a thin prop
    this._spikes = 0;           // dropped bogus pointer-lock mouse deltas (debug)
    // tight spaces: automatic orbit swing toward open space (on foot), boom-aware shoulder choice,
    // aim-mode crosshair clearance
    this._swingTarget = null;   // absolute yaw the camera is swinging to (null = none)
    this._swingEval = 0;
    this._blockT = 0;           // seconds the current framing has been blocked / occluded
    this._swingAccum = 0;       // total automatic swing since the user last looked around
    this._sideEval = 0;
    this._sideBoom = 0;         // 1 when the preferred shoulder's boom is blocked and the other is clear
    this._aimExtra = 0;         // extra shoulder offset in aim mode so Daniel stays off the crosshair
    this._aimCover = 0;         // 1 while Daniel would cover the crosshair (ghosted)
    this._wallDist = 9;
    this._nearT = NEAR_DEF;
    this.debug = null;          // last tight-space solver decision (inspect in tests)
    this._viewPicked = false;
    this.bay = null;            // vehicle whose open bonnet he is working on (hood:open .. hood:close)
    this._bayW = 0; this._bayOut = 0;
    this._slope = 0;            // smoothed pitch of the ground along the view (rad, + uphill)
    this._skipT = null;         // caravan of the car we follow: it never blocks the boom
    this._towW = 0;

    this._shakeI = 0; this._shakeT = 0; this._shakeDur = 0; this._shakeSeed = Math.random() * 100;
    this._trauma = 0;

    this._titleT = 0;
    this._deathYaw = 0;
    this._deathTarget = 0;
    this._deathEval = 0;
    this._deathH = 3.6;
    this._deathD = 6.5;
    this.cinematic = null;      // {position:Vector3, lookAt:Vector3, fov?}
    this._cin = { pos: new THREE.Vector3(), look: new THREE.Vector3(), init: false };
  }

  async init() {
    const sp = this.G.world?.spawn;
    if (sp) this.yaw = sp.heading || 0;
    // Pointer-lock mouse deltas sometimes arrive with bogus huge jumps (Chromium reports the cursor's
    // offset from the lock point on the first move / on clicks). One such event flung the aim camera
    // to the sky after firing. Drop them before the input module accumulates them.
    if (typeof addEventListener === 'function') {
      addEventListener('mousemove', (e) => {
        if (!document.pointerLockElement) return;
        const mx = Math.abs(e.movementX || 0), my = Math.abs(e.movementY || 0);
        if (mx > 260 || my > 170) { this._spikes++; e.stopImmediatePropagation(); }
      }, true);
    }
    this.G.events?.on?.('phase', (e) => {
      if (e?.phase === 'playing' && (e.prev === 'title' || e.prev === 'dead' || e.prev === 'busted')) {
        this.snapBehind();
        if (!this.G.player?.vehicle) this.pickOpenView();
      }
      if (e?.phase === 'dead' || e?.phase === 'busted') { this._deathYaw = this.yaw; this._deathTarget = this.yaw; this._deathEval = 0; }
    });
    this.G.events?.on?.('hood:open', (e) => { const P = this.G.player, v = e?.v; if (v && P && !P.vehicle && Math.hypot(P.position.x - v.position.x, P.position.z - v.position.z) < (v.length || 4.4) / 2 + 2) { this.bay = v; this._bayOut = 0; } });
    this.G.events?.on?.('hood:close', (e) => { if (e?.v === this.bay) this.bay = null; });
    this.G.events?.on?.('player:exitedVehicle', () => { this._freeLook = 0; this._enterSwing = 0; });
    this.G.events?.on?.('player:enteredVehicle', (e) => {
      const v = e?.v || this.G.player?.vehicle;
      this._freeLook = 0;
      this._enterSwing = 0.75;
      if (v) {
        const view = CAR_VIEWS[this.carView];
        const lenScale = clamp((v.length || 4.4) / 4.4, 0.8, 2.2);
        this._carDist = Math.max(this._carDist, view.dist * lenScale);
        this._collK = Math.min(this._collK, 1);
      }
    });
  }

  // ---------------------------------------------------------------- public API
  shake(intensity = 0.5, duration = 0.35) {
    const cur = this._shakeDur > 0 ? this._shakeI * (this._shakeT / this._shakeDur) : 0;
    if (intensity >= cur) { this._shakeI = clamp(intensity, 0, 3); this._shakeDur = Math.max(0.05, duration); this._shakeT = this._shakeDur; }
  }

  snapBehind() {
    const p = this.G.player;
    if (!p) return;
    this.yaw = wrapAngle(p.vehicle ? (p.vehicle.heading || 0) : (p.heading || 0));
    this.pitch = p.vehicle ? CAR_VIEWS[this.carView].pitch : 0.2;
    this._pivotInit = false;
    this._collK = 1;
    this._autoSide = 0;
    this._shAllow = 1;
    this._thinLat = 0; this._thinPull = 0;
    this._raise = 0;
    this._swingTarget = null; this._blockT = 0; this._swingAccum = 0;
    this._sideBoom = 0; this._aimExtra = 0; this._aimCover = 0;
  }

  // On (re)spawn: turn Daniel and the camera toward the most open direction (down the street rather
  // than into a facade or a palm right behind/in front of the lens). Prefers small turns.
  pickOpenView() {
    const G = this.G, p = G.player;
    if (!p || p.vehicle || !G.world?.raycast) return;
    const base = wrapAngle(p.heading || 0);
    const piv = _pivot.set(p.position.x, p.position.y + 1.5, p.position.z);
    const saveThin = this._thinFrom, saveSkip = this._skipV;
    this._thinFrom = Infinity; this._skipV = null;
    let best = base, bestS = -1e9;
    for (let i = 0; i < 16; i++) {
      const off = (i % 2 ? 1 : -1) * Math.ceil(i / 2) * (Math.PI / 8);
      const yaw = wrapAngle(base + off);
      const fx = Math.sin(yaw), fz = Math.cos(yaw);
      // how far can we see ahead (buildings/cars only), and is there room for the camera behind?
      _dir.set(fx, -0.02, fz);
      const ahead = Math.min(90, this._cast(piv, _dir, 90, false).d);
      _dir.set(-fx, 0.2, -fz).normalize();
      const back = Math.min(5, this._cast(piv, _dir, 5, false).d);
      // thin props (palms, poles) near the would-be camera spot or just past Daniel, in the middle of the view
      _desired.set(piv.x - fx * 4.5, piv.y + 0.6, piv.z - fz * 4.5);
      let thinPen = 0;
      G.world._cellsAround?.(piv.x, piv.z, 6, (c) => {
        if (!isThin(c) || c.h < 2) return;
        const px = (c.minX + c.maxX) / 2 - _desired.x, pz = (c.minZ + c.maxZ) / 2 - _desired.z;
        const t = px * fx + pz * fz, l = Math.abs(px * fz - pz * fx);
        if (t < -0.5 || t > 9) return;
        if (l < 0.5 + Math.min(Math.max(0, t), 4.6) * 0.45) thinPen += 12 * (1 - clamp(t / 9.5, 0, 1));
      });
      // facing straight along the street (perpendicular to the spawn facade) reads best
      const along = Math.pow(Math.abs(Math.sin(off)), 6) * 3;
      const s = Math.min(ahead, 60) * 0.35 + Math.min(back, 4.5) * 3 - thinPen - Math.abs(off) * 1.2 + along;
      if (s > bestS) { bestS = s; best = yaw; }
    }
    this._thinFrom = saveThin; this._skipV = saveSkip;
    this.yaw = best;
    p.heading = best;
    if (p.object) p.object.rotation.y = best;
    this._viewPicked = true;
  }

  swapShoulder() { this.side = -this.side; this._autoSide = 0; }

  getAimRay() {
    const cam = this.G.camera;
    const dir = new THREE.Vector3();
    cam.getWorldDirection(dir);
    const origin = cam.position.clone();
    // start the ray at the player's depth so walls/cars behind the player never catch bullets
    const p = this.G.player?.position;
    if (p && !this.G.player?.vehicle) {
      const along = _tmp.set(p.x - origin.x, p.y + 1.4 - origin.y, p.z - origin.z).dot(dir);
      if (along > 0) origin.addScaledVector(dir, Math.min(along, 8));
    }
    return { origin, dir };
  }

  // Modes added by other modules: rig.registerMode(id, { when(player) -> bool, update(rig, dt, player, looking) }).
  // The first registered mode whose when() is true replaces the car / foot camera for that frame (aircraft.js: plane,
  // helicopter and parachute cameras). update() must set rig.fov and G.camera position + orientation, and rig.yaw.
  registerMode(id, mode) { const L = this._modes || (this._modes = []); mode.id = id; const i = L.findIndex((m) => m.id === id); if (i >= 0) L[i] = mode; else L.push(mode); }
  setCinematic(position, lookAt, fov, snap = false) {
    if (!position) { this.cinematic = null; return; }
    if (snap) this._cin.init = false;
    this.cinematic = { position: position.clone ? position.clone() : new THREE.Vector3(position.x, position.y, position.z), lookAt: lookAt?.clone ? lookAt.clone() : new THREE.Vector3(lookAt?.x || 0, lookAt?.y || 0, lookAt?.z || 0), fov };
  }
  clearCinematic() { this.cinematic = null; this._cin.init = false; }

  // ---------------------------------------------------------------- update
  update(dt) {
    const G = this.G;
    const phase = G.state.phase;
    const player = G.player;

    this._nearT = NEAR_DEF;
    this.inCabin = false; this.carKind = null;
    if (phase === 'title') { this._setFade(1); this._titleCam(dt); this._finish(dt); return; }
    if (this.cinematic) { this._setFade(1); this._cinematicCam(dt); this._finish(dt); return; }

    // make sure the player root follows its car after vehicles moved this frame
    if (player?.vehicle) player.syncToVehicle?.();

    if ((phase === 'dead' || phase === 'busted') && player) { this._deathCam(dt); this._finish(dt); return; }

    // look input
    let lx = 0, ly = 0;
    if (phase === 'playing' && G.input?.look) { const l = G.input.look(); lx = l.x; ly = l.y; }
    const looking = Math.abs(lx) + Math.abs(ly) > 1e-5;
    const onFootAim = !!player?.isAiming && !player?.vehicle;
    // zoom only for the aim button; hip-fire keeps the exploration framing (no FOV pumping)
    const aimHeld = phase === 'playing' && !!G.input?.held?.('aim');
    const aiming = onFootAim && aimHeld;
    const hip = onFootAim && !aimHeld;
    const sensMul = aiming ? 0.65 : 1;
    this.yaw = wrapAngle(this.yaw - lx * sensMul);
    this.pitch = clamp(this.pitch + ly * sensMul, -0.75, 1.15);

    const v = player?.vehicle || null;
    this.mode = v ? 'car' : aiming ? 'aim' : 'foot';
    this._hipK = damp(this._hipK, hip ? 1 : 0, 8, dt);

    if (phase === 'playing' && G.input?.action?.('camera')) {
      if (v?.air) this.airView = ((this.airView | 0) + 1) % 3; // 0 chase, 1 far, 2 cockpit (drawn by aircraft.js)
      else if (v) { this.carView = (this.carView + 1) % CAR_VIEWS.length; G.hud?.notify?.('Cámara: ' + CAR_VIEWS[this.carView].name, 1000); }
      else this.footView = (this.footView + 1) % FOOT_VIEWS.length;
    }
    if (phase === 'playing' && !v && G.input?.pressed?.('KeyX')) this.swapShoulder();

    const ext = this._modes && this._modes.find((m) => m.when(player));
    if (ext) { this._setFade(1); this.mode = ext.id; ext.update(this, dt, player, looking); }
    else if (v) { this._setFade(1); this._carCam(dt, v, looking); }
    else { this._footCam(dt, player, looking); this._bayCam(dt, player, looking, aiming || hip); }
    if (v || ext) { this.bay = null; this._bayW = 0; }
    this._finish(dt);
  }

  setCarView(i) { this.carView = typeof i === 'string' ? Math.max(0, CAR_VIEWS.findIndex((c) => c.kind === i)) : clamp(i | 0, 0, CAR_VIEWS.length - 1); this._cab.v = null; }

  // ---------------------------------------------------------------- driver's seat
  // The eye rides on the sprung body (v.bodyMatrix * meta.eye). The head is not bolted to it: it filters part of the pitch
  // and roll, leans with braking and cornering, and looks a little into the bend.
  _cockpitCam(dt, v, looking) {
    const G = this.G, cam = G.camera, P = G.player, M = v.meta, C = this._cab, B = v.bodyMatrix || v.object.matrixWorld, spd = v.speed || 0;
    const first = C.v !== v;
    if (first) { C.v = v; C.yaw = C.pitch = C.ax = C.az = C.lean = 0; C.idle = 9; C.vx = v.velocity.x; C.vz = v.velocity.z; }
    // free look, relative to the car
    if (looking && !first) { C.yaw = clamp(C.yaw + wrapAngle(this.yaw - C.last), -CABIN_LOOK, CABIN_LOOK); C.pitch = clamp(C.pitch + this.pitch - C.lastP, -0.95, 0.85); C.idle = 0; } else C.idle += dt;
    if (C.idle > (Math.abs(spd) > 4 ? 1.4 : 5)) { C.yaw = damp(C.yaw, 0, 3, dt); C.pitch = damp(C.pitch, 0, 3, dt); }
    // body forces on the neck
    const h = v.heading || 0, sh = Math.sin(h), ch = Math.cos(h), k = 1 / Math.max(dt, 1e-3);
    if (dt > 0) {
      const ax = clamp((v.velocity.x - C.vx) * k, -40, 40), az = clamp((v.velocity.z - C.vz) * k, -40, 40); C.vx = v.velocity.x; C.vz = v.velocity.z;
      C.az = damp(C.az, clamp((ax * sh + az * ch) * 0.0042, -0.075, 0.05), 6, dt); C.ax = damp(C.ax, clamp((ax * ch - az * sh) * 0.0035, -0.05, 0.05), 5, dt);
    }
    const slide = Math.abs(spd) > 6 ? clamp(wrapAngle(Math.atan2(v.velocity.x, v.velocity.z) - h), -0.6, 0.6) : 0;
    C.lean = damp(C.lean, spd > 3 ? clamp((v.steer || 0) * 0.75, -0.2, 0.2) + slide * 0.4 : 0, 3.5, dt);
    const back = G.state.phase === 'playing' && !!G.input?.held?.('lookBack');
    this._lookBackW = back ? 1 : 0; if (P) P._lookBackHead = 0;
    const pas = P?.passenger?.pos, eye = pas ? (pas === M.pass ? _tmp.set(pas.x, pas.y + 0.68, pas.z + 0.06) : _tmp.set(pas.x * 0.12, pas.y + 0.78, pas.z - 0.13)) : _tmp.set(M.eye[0], M.eye[1] + (M.bike || M.H > 2.2 ? 0 : 0.06), M.eye[2]); // sitting tall: more road over the wheel
    // (on the back seat he leans to the middle, to see the road between the headrests)
    let yaw = C.yaw + C.lean, pitch = C.pitch + (M.bike ? 0.2 : CAR_VIEWS[3].pitch);
    if (back) {
      yaw = Math.PI; pitch = 0.05;
      if (M.H > 2.2) eye.set(0, 1.5, -M.L / 2 - 0.12);           // vans and trucks have no rear window: reversing camera
      else if (M.bike) eye.set(-0.25, eye.y, eye.z);
      else eye.set(0.03, eye.y + 0.05, eye.z + 0.02);              // between the two headrests
    } else {
      eye.x -= C.ax; eye.z -= C.az;
      // looking over the shoulder moves the head too, away from the seat behind it
      const t = smoothstep(1.2, 2.2, Math.abs(C.yaw)); eye.z += 0.06 * t; eye.x += Math.sign(C.yaw) * 0.05 * t;
      if (M.bike) { eye.y -= 0.05 * smoothstep(15, 45, spd); eye.z += 0.05 * smoothstep(15, 45, spd); }
    }
    const pos = this.position.copy(eye).applyMatrix4(B);
    // orientation: heading only, blended towards the full tilt of the body
    _qa.setFromRotationMatrix(B); _eu.setFromQuaternion(_qa, 'YXZ');
    const tilt = Math.max(Math.abs(_eu.x), Math.abs(_eu.z)), keep = lerp(M.bike ? 0.55 : 0.72, 1, smoothstep(0.35, 0.9, tilt));
    _qb.setFromEuler(_eu.set(0, tilt > 1.2 ? h : _eu.y, 0)); _qb.slerp(_qa, keep);
    _qc.setFromEuler(_eu.set(-pitch, Math.PI + yaw, 0)); // cameras look along -Z
    cam.position.copy(pos); cam.quaternion.copy(_qb).multiply(_qc);
    // road texture through the seat
    const buzz = v.airborne ? 0 : clamp(Math.abs(spd) / 60, 0, 1) * 0.0012; if (buzz) cam.position.y += (Math.sin(G.time.t * 47) + Math.sin(G.time.t * 71.3)) * buzz;
    this.fov = damp(this.fov, FOV_CABIN + clamp(Math.abs(spd) * 0.14, 0, 7), first ? 60 : 4, dt);
    if (first) this.fov = FOV_CABIN;
    this._nearT = NEAR_CABIN;
    cam.getWorldDirection(_fwd);
    this.yaw = Math.atan2(_fwd.x, _fwd.z); this.pitch = clamp(-Math.asin(clamp(_fwd.y, -1, 1)), -0.75, 1.15);
    C.last = this.yaw; C.lastP = this.pitch;
    this._setBasis(this.yaw); this._collK = 1; this._hoodW = 0;
    // shooting from the seat: the gun is in his hand (combat.js hides it in cars)
    if (P?._drv?.gunOn) { const g = G.combat?.guns?.[G.combat._driveByWeapon?.()]; if (g?.mesh && g.mesh.parent === P.weaponHand) g.mesh.visible = true; }
  }

  // ---------------------------------------------------------------- over an open bonnet
  // where the engine is, in world metres (written into out)
  _bayPoint(v, out) {
    const h = this.G.vehicles?.hoodCam?.(v)?.look; if (h) return out.copy(h);
    const b = v.meta?.bay?.pos, s = Math.sin(v.heading || 0), c = Math.cos(v.heading || 0), z = b ? b[2] : (v.length || 4.4) * 0.34, x = b ? b[0] : 0;
    return out.set(v.position.x + x * c + z * s, (v.position.y || 0) + (b ? b[1] + 0.12 : 0.72), v.position.z - x * s + z * c);
  }
  // Laid over the walking camera: comes in beside his shoulder and looks down on the engine. The mouse still turns round it a little;
  // two steps away, a run or a drawn gun and it lets go. Coming back to the same bonnet brings it back.
  _bayCam(dt, player, looking, armed) {
    const v = this.bay; let on = false;
    if (v && player) {
      const E = this._bayPoint(v, _bay), dx = E.x - player.position.x, dz = E.z - player.position.z, d = Math.hypot(dx, dz);
      if (v.removed || v.exploded || v.hoodUp === false || d > 14) this.bay = null;
      else {
        on = !armed && player.state === 'foot' && d < (this._bayOut > 0.25 ? 1.95 : 2.7) && (player.speed || 0) < (this._bayOut > 0.25 ? 0.6 : 2.4); this._bayOut = on ? Math.max(0, this._bayOut - dt * 2) : Math.min(1, this._bayOut + dt * 4);
        if (on) {
          const to = Math.atan2(dx, dz), flap = !!v.meta?.hood?.flap; if (!looking) this.yaw = wrapAngle(dampAngle(this.yaw, to, 4, dt)); else this.yaw = wrapAngle(to + clamp(wrapAngle(this.yaw - to), -0.95, 0.95));
          this.pitch = looking ? clamp(this.pitch, flap ? -0.05 : 0.3, flap ? 0.26 : 1.1) : damp(this.pitch, flap ? FLAP_PITCH : BAY_PITCH, 3, dt); this._swingTarget = null;
        }
      }
    }
    this._bayW = damp(this._bayW, on ? 1 : 0, on ? 3.6 : 5, dt); const w = this._bayW < 0.002 ? this._bayW = 0 : smoothstep(0, 1, this._bayW); if (!w || !v) { if (!v) this._bayW = 0; return; }
    const cam = this.G.camera, E = _bay, cp = Math.cos(this.pitch), sp = Math.sin(this.pitch), sd = this._sideS * (v.meta?.hood?.flap ? FLAP_SIDE : BAY_SIDE), fx = Math.sin(this.yaw) * cp, fz = Math.cos(this.yaw) * cp;
    _bayP.set(E.x - fx * BAY_R - Math.cos(this.yaw) * sd, E.y + sp * BAY_R + 0.05, E.z - fz * BAY_R + Math.sin(this.yaw) * sd);
    // a wall right behind him, or a garage door half down: slide along the line to the engine
    _dir.subVectors(_bayP, E); const l = _dir.length(); _dir.multiplyScalar(1 / l); this._skipV = v; this._thinFrom = 0; const r = this._cast(E, _dir, l + WALL_GAP, false); if (r.d < l + WALL_GAP) _bayP.copy(E).addScaledVector(_dir, Math.max(0.7, r.d - WALL_GAP));
    _m4.lookAt(_bayP, E, _UP); _bayQ.setFromRotationMatrix(_m4); cam.position.lerp(_bayP, w); cam.quaternion.slerp(_bayQ, w); this.position.copy(cam.position); this.fov = lerp(this.fov, FOV_BAY, w * (1 - Math.exp(-8 * dt)));
    const pp = player.position, dh = Math.hypot(cam.position.x - pp.x, cam.position.z - pp.z, Math.max(0, cam.position.y - pp.y - 1.8)); this._setFade(Math.min(this._fade, smoothstep(0.12, 0.42, dh))); this._nearT = NEAR_MIN;
  }

  // Slope of the land along the view, so that uphill the lens does not stare at the grass nor downhill at the sky
  _slopeAt(dt, x, z, yaw, reach, on) {
    const W = this.G.world; let s = 0;
    if (on && W?.terrainHeight && !W.space && (W.terrainHeight(x, z) > 0.05 || W.terrainHeight(x + Math.sin(yaw) * reach, z + Math.cos(yaw) * reach) > 0.05)) { const fx = Math.sin(yaw) * reach, fz = Math.cos(yaw) * reach; s = clamp(Math.atan2(W.terrainHeight(x + fx, z + fz) - W.terrainHeight(x - fx * 0.7, z - fz * 0.7), reach * 1.7), -0.55, 0.55); }
    this._slope = damp(this._slope, s, 2.2, dt); if (Math.abs(this._slope) < 1e-4) this._slope = 0; return this._slope;
  }

  // ---------------------------------------------------------------- on foot / aim
  _footCam(dt, player, looking) {
    const G = this.G;
    player?.setModelVisible?.(true);
    this._hoodW = 0; this._skipT = null; this._towW = 0;
    const pos = player?.position || _tmp.set(0, 0, 0);
    const aimK = this.mode === 'aim' ? 1 : 0;
    const hipK = this._hipK;
    const fv = FOOT_VIEWS[this.footView];

    // gentle auto-follow: only when running (mostly) straight away from the camera without
    // touching the mouse — never for strafing / backing up (that made Daniel run in circles)
    if (looking) this._idleLook = 0; else this._idleLook += dt;
    if (!aimK && hipK < 0.05 && player && this._idleLook > 3 && player.speed > 2.5 && player.state === 'foot') {
      const ax = G.input?.axis?.() || { x: 0, y: 0 };
      const fwdIn = ax.y > 0.5 && Math.abs(ax.x) < ax.y * 0.6;
      const align = Math.cos(wrapAngle((player.heading || 0) - this.yaw));
      if (fwdIn && align > 0.7) {
        const k = smoothstep(3, 5, this._idleLook) * 0.9 * clamp(player.speed / 6, 0, 1) * smoothstep(0.7, 0.95, align);
        this.yaw = wrapAngle(dampAngle(this.yaw, player.heading, k, dt));
        this.pitch = damp(this.pitch, 0.2, k * 0.6, dt);
      }
    }

    // indoors: a shorter boom that fits the room, never turns by itself, and becomes his own eyes when there is no space behind him
    const room = G.world?.space || null, rb = room?.bounds, small = rb ? clamp(Math.min(rb[1] - rb[0], rb[3] - rb[2]) * 0.3, 1.9, 3.3) : 0; this._indoor = !!room;
    const distT = aimK ? AIM_DIST : room ? Math.min(small, fv.dist) : fv.dist + (player?.isSprinting ? 0.5 : 0) - 0.45 * hipK;
    this._dist = damp(this._dist, distT, aimK ? 14 : 5, dt);
    // squeezed against a wall/car (exploring): come in over his head and look down past him
    this._shoulder = damp(this._shoulder, aimK ? AIM_SHOULDER : (fv.shoulder + 0.14 * hipK) * (1 - 0.7 * this._raise), 10, dt);
    const swimDrop = player?.swimming ? 1.0 : 0;
    const targetY = pos.y + (aimK ? 1.66 : 1.5) + swimDrop * 0.6;
    if (!this._pivotInit) { this._pivotS.set(pos.x, targetY, pos.z); this._pivotInit = true; this._sideS = this.side; }
    this._pivotS.x = pos.x; this._pivotS.z = pos.z;
    this._pivotS.y = damp(this._pivotS.y, targetY, player?.grounded === false && !player?.swimming ? 6 : 14, dt);

    // tight spaces (exploring): swing the orbit toward open space when the boom stays blocked or a
    // wall / palm hides Daniel — before pulling in and fading him
    if (!aimK && hipK < 0.05 && !room) this._swingSolve(dt, this._pivotS, player, looking, fv.dist, this._shoulder * this._sideS);
    else { this._swingTarget = null; this._blockT = 0; }

    // shoulder side: preferred side, or the other one while the preferred is pinned to a wall
    // (lateral room) or its boom is blocked while the other side's is clear
    this._updateAutoSide(dt, this._pivotS, player, aimK ? AIM_DIST : room ? small : fv.dist, aimK ? AIM_SHOULDER : fv.shoulder, aimK ? 0 : 0.28);
    const effSide = this._autoSide || this.side;
    this._sideS = damp(this._sideS, effSide, 7, dt);
    // aim: push the shoulder out further while Daniel would sit on the crosshair (short boom near walls)
    this._aimExtra = damp(this._aimExtra, aimK && this._aimCover ? 0.38 : 0, aimK && this._aimCover ? 6 : 3, dt);

    const fovT = aimK ? FOV_AIM : (room ? FOV_FOOT + 5 : FOV_FOOT) + (player?.isSprinting ? 6 : 0) - 3 * hipK;
    this.fov = damp(this.fov, fovT, 8, dt);

    const slope = this._slopeAt(dt, pos.x, pos.z, this.yaw, 4, !aimK && hipK < 0.5 && player?.grounded !== false); // (never while aiming: the crosshair is the pitch)
    this._orbitYP(this._pivotS, this.yaw, clamp(this.pitch - (aimK || hipK > 0.05 ? 0 : slope * 0.62), -0.75, 1.2), this._dist, (this._shoulder + this._aimExtra * aimK) * this._sideS, aimK ? 0 : room ? 0.28 + 0.34 * (1 - smoothstep(0.45, 0.95, this._collK)) : 0.28, dt, 0, player);
  }

  // Cheap what-if of the on-foot boom: for a yaw / signed shoulder offset, how long the boom can be and
  // how much of Daniel (head, chest, hips) is visible from the resulting lens spot (walls, palms, poles and
  // cars block). Leaves the rig's shared basis untouched. Returns the shared _probeRes.
  _probe(pivot, yaw, pitch, dist, shoulder, lift, player) {
    const cp = Math.cos(pitch), sp = Math.sin(pitch);
    const fx = Math.sin(yaw) * cp, fy = -sp, fz = Math.cos(yaw) * cp;
    const rx = -Math.cos(yaw), rz = Math.sin(yaw);
    _saveR.copy(_right);
    const saveSkip = this._skipV, saveThin = this._thinFrom;
    _right.set(rx, 0, rz);
    this._skipV = null;
    let sh = shoulder;
    if (Math.abs(sh) > 0.01) {
      const sg = Math.sign(sh);
      const cl = this._castLateral(pivot, sg, Math.abs(sh) + 0.4);
      sh = sg * Math.max(0, Math.min(Math.abs(sh), cl - 0.36));
    }
    const sx = pivot.x + rx * sh, sy = pivot.y, sz = pivot.z + rz * sh;
    const ex = -fx * dist, ey = -fy * dist + lift, ez = -fz * dist;
    const len = Math.hypot(ex, ey, ez) || 1e-3;
    this._thinFrom = Infinity;            // like the real boom: thin props are dodged, not pulled in for
    let d = len;
    for (let i = 0; i < 3; i++) {
      const off = i === 1 ? CAM_R : i === 2 ? -CAM_R : 0;
      _po.set(sx, sy, sz);
      _pd.set(ex + rx * off, ey, ez + rz * off);
      const l = _pd.length(); _pd.multiplyScalar(1 / l);
      const r = this._cast(_po, _pd, l + WALL_GAP, true);
      if (r.d < l + WALL_GAP) d = Math.min(d, Math.max(0, r.d - WALL_GAP) * len / l);
    }
    const k = d / len;
    const cx = sx + ex * k, cz = sz + ez * k;
    const cy = sy + ey * k + 0.7 * (1 - smoothstep(0.7, 1.7, d));
    this._thinFrom = 0;
    let vis = 0;
    const p = player.position;
    for (let i = 0; i < 3; i++) {
      const hy = i === 0 ? 1.62 : i === 1 ? 1.2 : 0.85;
      _pd.set(p.x - cx, p.y + hy - cy, p.z - cz);
      const l = _pd.length();
      if (l < 0.05) { vis++; continue; }
      _pd.multiplyScalar(1 / l);
      _po.set(cx, cy, cz);
      const r = this._cast(_po, _pd, l, false);
      if (r.d >= l - 0.2) vis++;
    }
    this._skipV = saveSkip; this._thinFrom = saveThin;
    _right.copy(_saveR);
    const R = _probeRes;
    R.d = d; R.len = len; R.vis = vis / 3; R.sh = sh;
    R.dHead = Math.hypot(cx - p.x, cy - (p.y + 1.6), cz - p.z);
    R.q = 2 * Math.min(d / Math.max(dist, 0.5), 1) + 2 * R.vis + 0.6 * smoothstep(0.9, 1.6, R.dHead);
    return R;
  }

  // On foot, exploring: when the boom has been blocked (wall right behind Daniel, narrow alley) or a
  // wall / palm has hidden him for a moment, orbit the camera toward the most open side (prefers
  // small swings). The user's own mouse/stick input always wins and cancels the swing.
  _swingSolve(dt, pivot, player, looking, dist, shoulder) {
    if (!player || player.state !== 'foot' || player.swimming || !this.G.world?.raycast || this.G.state?.phase !== 'playing') { this._swingTarget = null; this._blockT = 0; return; }
    if (looking) { this._swingTarget = null; this._blockT = 0; this._swingAccum = 0; this._swingEval = 0.25; return; }
    if (this._swingTarget !== null) {
      const diff = wrapAngle(this._swingTarget - this.yaw);
      const maxRate = (player.speed > 1.5 ? 1.3 : 2.0) * dt;
      const step = clamp(diff * (1 - Math.exp(-5 * dt)), -maxRate, maxRate);
      this.yaw = wrapAngle(this.yaw + step);
      if (Math.abs(diff) < 0.02) this._swingTarget = null;
    }
    this._swingEval -= dt;
    if (this._swingEval > 0) return;
    this._swingEval = 0.1;
    const pitch = this.pitch;
    const q0 = this._probe(pivot, this.yaw, pitch, dist, shoulder, 0.28, player).q;
    if (q0 >= 3.5) { this._blockT = 0; if (this._swingTarget === null) this._swingAccum = 0; this.debug = { q0, swing: 0 }; return; }
    this._blockT += 0.1;
    if (this._swingTarget !== null || this._blockT < 0.3) return;
    let best = 0, bestS = q0 + 0.45;
    for (let i = 0; i < SWING_OFFS.length; i++) {
      const off = SWING_OFFS[i];
      if (Math.abs(this._swingAccum + off) > 1.75) continue;   // never spin around on its own
      const pr = this._probe(pivot, this.yaw + off, pitch, dist, shoulder, 0.28, player);
      const s = pr.q - 0.45 * Math.abs(off);
      if (s > bestS) { bestS = s; best = off; }
    }
    this.debug = { q0: +q0.toFixed(2), swing: best, score: +bestS.toFixed(2) };
    if (best) { this._swingTarget = wrapAngle(this.yaw + best); this._swingAccum += best; this._blockT = 0; }
  }

  _updateAutoSide(dt, pivot, player, dist = 4.5, shoulder = 0.4, lift = 0.28) {
    this._autoSideT = Math.max(0, this._autoSideT - dt);
    if (!player || player.state !== 'foot') { if (this._autoSideT <= 0) this._autoSide = 0; return; }
    const pref = this.side;
    // boom check (a few times a second): the preferred shoulder's boom runs into a wall behind it
    // while the other shoulder's is clearly longer (e.g. a wall diagonally behind the right shoulder)
    this._sideEval -= dt;
    if (this._sideEval <= 0 && this.G.world?.raycast) {
      this._sideEval = 0.12;
      const a = this._probe(pivot, this.yaw, this.pitch, dist, shoulder * pref, lift, player);
      const dA = a.d, vA = a.vis, shA = Math.abs(a.sh);
      const b = this._probe(pivot, this.yaw, this.pitch, dist, -shoulder * pref, lift, player);
      const better = (b.d > dA + 0.35 && dA < dist * 0.8) || (b.vis > vA + 0.3) || (shA < shoulder * 0.4 && Math.abs(b.sh) > shoulder * 0.8 && b.d >= dA - 0.2);
      const prefOk = dA >= Math.min(dist * 0.85, b.d - 0.15) && vA >= b.vis && shA >= shoulder * 0.7;
      if (better) this._sideBoom = 1;
      else if (prefOk) this._sideBoom = 0;
    }
    _right.set(-Math.cos(this.yaw), 0, Math.sin(this.yaw));
    const need = 0.62;
    const cPref = this._castLateral(pivot, pref, 1.2);
    if (this._autoSide === 0) {
      if (this._sideBoom) { this._autoSide = -pref; this._autoSideT = 0.8; }
      else if (cPref < need) {
        const cOther = this._castLateral(pivot, -pref, 1.2);
        if (cOther > 1.05) { this._autoSide = -pref; this._autoSideT = 0.8; }
      }
    } else if (this._autoSideT <= 0 && cPref > 0.95 && !this._sideBoom) {
      this._autoSide = 0;
    }
  }

  // ---------------------------------------------------------------- car
  _carCam(dt, v, looking) {
    const G = this.G, cam = G.camera, player = G.player;
    const view = CAR_VIEWS[this.carView];
    this.carKind = view.kind;
    // sinking or burnt out: step outside
    const seat = view.kind === 'cockpit' && !!v.meta?.eye && !v.exploded && !v.sinking;
    if (seat) { this.inCabin = true; player?.setModelVisible?.(true); this._cockpitCam(dt, v, looking); return; }
    if (view.kind === 'cockpit') this.carKind = 'chase';
    if (this._cab.v) { this._cab.v = null; this.yaw = wrapAngle(v.heading || 0); this.pitch = 0.17; }
    const far = view.kind === 'cockpit' ? CAR_VIEWS[0] : view;
    const spd = Math.abs(v.speed || 0);
    this._carSpeedSm = damp(this._carSpeedSm, spd, 3, dt);
    const accel = (spd - this._prevCarSpeed) / Math.max(dt, 1e-4);
    this._prevCarSpeed = spd;

    if (looking) { this._freeLook = 1.5; this._enterSwing = 0; } else this._freeLook -= dt;
    // target yaw: car heading, nudged toward the velocity direction while drifting
    let targetYaw = v.heading || 0;
    const vel = v.velocity;
    if (vel && spd > 6 && (v.speed || 0) > 0) {
      const vh = Math.atan2(vel.x, vel.z);
      targetYaw = targetYaw + wrapAngle(vh - targetYaw) * 0.35;
    }
    if (this._enterSwing > 0) {
      // quick eased swing behind the car right after getting in / carjacking
      this._enterSwing -= dt;
      this.yaw = wrapAngle(dampAngle(this.yaw, targetYaw, 8, dt));
      this.pitch = damp(this.pitch, far.pitch, 6, dt);
    } else if (this._freeLook <= 0) {
      const k = 2.2 + Math.min(3, spd * 0.06);
      this.yaw = wrapAngle(dampAngle(this.yaw, targetYaw, k, dt));
      this.pitch = damp(this.pitch, far.pitch, 2, dt);
    }
    const lookBack = G.state.phase === 'playing' && !!G.input?.held?.('lookBack');
    this._lookBackW = lookBack ? 1 : 0;
    if (player) player._lookBackHead = lookBack ? 0.9 : 0;
    const yaw = lookBack ? (v.heading || 0) + Math.PI : this.yaw;
    const pitch = lookBack ? far.pitch : this.pitch;

    // towing: back and up until the whole rig fits, looking over the roof of the caravan
    const tr = v.trailer || null; this._skipT = tr; this._towW = damp(this._towW, tr ? 1 : 0, 2.5, dt); if (this._towW < 0.002) this._towW = 0;
    const lenScale = clamp((v.length || 4.4) / 4.4, 0.8, 2.2);
    const pivotH = (v.type === 'truck' || v.type === 'van' ? 1.9 : 1.15);
    _pivot.set(v.position.x, (v.position.y || 0) + pivotH, v.position.z);
    if (tr && !lookBack) { const k = this._towW * 0.3; _pivot.x = lerp(_pivot.x, tr.position.x, k); _pivot.z = lerp(_pivot.z, tr.position.z, k); _pivot.y += 0.55 * this._towW; }

    // bonnet camera: on the sprung body just ahead of the windscreen (meta.hood, measured from the shape)
    const hood = view.kind === 'hood' && !lookBack;
    this._hoodW = hood ? 1 : 0;
    player?.setModelVisible?.(!hood);
    if (hood) {
      const h = v.heading || 0, H = Number.isFinite(v.meta?.hood?.z) ? v.meta.hood : { x: 0, y: v.type === 'truck' || v.type === 'van' ? 2.1 : 1.25, z: (v.length || 4.4) * 0.12 };
      const pos = this.position.set(H.x, H.y, H.z).applyMatrix4(v.bodyMatrix || v.object.matrixWorld);
      const hyaw = this._freeLook > 0 ? this.yaw : h;
      if (this._freeLook <= 0) this.yaw = wrapAngle(h);
      const cp = Math.cos(pitch);
      _look.set(pos.x + Math.sin(hyaw) * cp * 10, pos.y - Math.sin(pitch) * 10, pos.z + Math.cos(hyaw) * cp * 10);
      this.fov = damp(this.fov, 70 + clamp(spd * 0.2, 0, 14), 4, dt);
      cam.position.copy(pos);
      cam.lookAt(_look);
      if (!v.tiltX && !v.tiltZ) cam.rotateZ(-(v.roll || 0) * 0.6 + (v.meta?.bike ? (v.lean || 0) * 0.6 : 0));
      this._setBasis(hyaw);
      this._collK = 1;
      return;
    }

    // speed pull-back with a little spring from acceleration
    const target = (far.dist + clamp(this._carSpeedSm * 0.055, 0, 3.6)) * lenScale + clamp(accel * 0.06, -0.6, 1.2);
    this._carDist = damp(this._carDist, target + (tr && !lookBack ? (tr.length || 4) * 0.85 + 1 : 0), this._enterSwing > 0 ? 6 : 2.5, dt);
    this.fov = damp(this.fov, FOV_FOOT + clamp(this._carSpeedSm * 0.32, 0, 20), 3, dt);
    this._dist = this._carDist;
    this._shoulder = damp(this._shoulder, 0, 6, dt);
    this._pivotS.copy(_pivot); this._pivotInit = true;
    const slope = this._slopeAt(dt, v.position.x, v.position.z, yaw, 9, !v.airborne);
    this._orbitYP(_pivot, yaw, clamp(pitch + (lookBack ? 0 : 0.13 * this._towW) - slope * 0.8, -0.75, 1.15), this._carDist, 0, far.height * 0.6, dt, 1.2, null, v);
  }

  // ---------------------------------------------------------------- shared orbit + collision
  _orbit(pivot, dist, shoulder, lift, dt) {
    this._orbitYP(pivot, this.yaw, this.pitch, dist, shoulder, lift, dt, 0, this.G.player);
  }

  _orbitYP(pivot, yaw, pitch, dist, shoulder, lift, dt, lookAhead, player = null, car = null) {
    const G = this.G, cam = G.camera;
    const cp = Math.cos(pitch), sp = Math.sin(pitch);
    _fwd.set(Math.sin(yaw) * cp, -sp, Math.cos(yaw) * cp);
    _right.set(-Math.cos(yaw), 0, Math.sin(yaw));
    _up.crossVectors(_right, _fwd).normalize();
    if (_up.y < 0) _up.negate();
    this._skipV = car || null;
    // on foot thin props (palms, poles, signs) never pull the camera in: they are dodged in step 2b
    this._thinFrom = car ? (car.length || 4.4) * 0.5 + 0.8 : Infinity;

    // 1) lateral check: never shift the pivot over the shoulder into a wall / prop / car
    let sh = shoulder;
    if (Math.abs(shoulder) > 0.01) {
      const sgn = Math.sign(shoulder);
      const clear = this._castLateral(pivot, sgn, Math.abs(shoulder) + 0.4);
      const allow = Math.max(0, clear - 0.36);
      this._shAllow = allow < this._shAllow ? allow : damp(this._shAllow, allow, 4, dt);
      sh = sgn * Math.min(Math.abs(shoulder), this._shAllow);
    } else this._shAllow = damp(this._shAllow, 1, 4, dt);
    let sx = pivot.x + _right.x * sh, sy = pivot.y, sz = pivot.z + _right.z * sh;
    // cast origin inside something (should not happen after the lateral check): fall back to the pivot
    if (this._pointInside(sx, sy, sz)) { sx = pivot.x; sz = pivot.z; sh = 0; }
    _desired.set(sx - _fwd.x * dist, sy - _fwd.y * dist + lift, sz - _fwd.z * dist);

    // 2) cone of rays from the (shifted) pivot to the desired camera spot (≈ sphere cast of CAM_R)
    _dir.set(_desired.x - sx, _desired.y - sy, _desired.z - sz);
    const len = _dir.length();
    let k = 1, thinLimited = false;
    if (len > 0.01) {
      _dir.multiplyScalar(1 / len);
      _o.set(sx, sy, sz);
      for (let i = 0; i < 5; i++) {
        const ox = i === 1 ? CAM_R : i === 2 ? -CAM_R : 0;
        const oy = i === 3 ? CAM_R : i === 4 ? -CAM_R * 0.7 : 0;
        _tmp2.copy(_desired).addScaledVector(_right, ox).addScaledVector(_up, oy).sub(_o);
        const l = _tmp2.length();
        if (l < 0.01) continue;
        _rdir.copy(_tmp2).multiplyScalar(1 / l);
        const r = this._cast(_o, _rdir, l + WALL_GAP, i === 0);
        if (r.d < l + WALL_GAP) {
          const kk = clamp((r.d - WALL_GAP) / l, 0.02, 1);
          if (kk < k) { k = kk; thinLimited = r.thin; }
        }
      }
    }
    // pull in instantly for walls (gently for thin props), ease back out
    if (k < this._collK) this._collK = thinLimited ? damp(this._collK, k, 16, dt) : k;
    else this._collK = damp(this._collK, k, 3.5, dt);
    let d = len * this._collK;
    const pos = this.position.set(sx + _dir.x * d, sy + _dir.y * d, sz + _dir.z * d);

    // 2b) thin props between the lens and Daniel (or filling the frame right in front of the lens):
    // slide sideways around them, or pull in past them when there is no room to the side
    if (player && !car) {
      this._thinTargets(pos, sx, sy, sz, d, player);
      if (this.mode === 'aim') {
        // aiming: keep the tight shoulder framing — only small sideways dodges, never pull into Daniel
        this._tLat = clamp(this._tLat, -0.35, 0.35); this._tPull = 0;
      }
      this._thinLat = damp(this._thinLat, this._tLat, 5, dt);
      this._thinPull = damp(this._thinPull, this._tPull, this._tPull > this._thinPull ? 7 : 3, dt);
      if (Math.abs(this._thinLat) > 0.002 || this._thinPull > 0.002) {
        const pull = Math.min(this._thinPull, Math.max(0, d - 1.4));
        d -= pull;
        pos.set(sx + _dir.x * d + _right.x * this._thinLat, sy + _dir.y * d, sz + _dir.z * d + _right.z * this._thinLat);
      }
    } else { this._thinLat = 0; this._thinPull = 0; }

    // 3) squeezed against the player: rise over the shoulder instead of entering his head
    const inside = player && !car && this._indoor && this.mode !== 'aim', close = inside ? 0 : player ? 1 - smoothstep(0.7, 1.7, d) : 0;
    this._raise = damp(this._raise, close, 10, dt);
    if (this._raise > 0.001) pos.y += 0.7 * this._raise;
    this._eyes = damp(this._eyes || 0, inside && d < (this._eyes > 0.5 ? 1.25 : 0.95) ? 1 : 0, 9, dt);
    if (!player) this._eyes = 0; else if (this._eyes > 0.002) { const e = this._eyes; pos.set(lerp(pos.x, pivot.x + _fwd.x * 0.1, e), lerp(pos.y, player.position.y + 1.62, e), lerp(pos.z, pivot.z + _fwd.z * 0.1, e)); }

    // 3b) backed against a wall in a car: slide up over the roof instead of into the cabin
    if (car) {
      const H = car.height || 1.45, cy = car.position.y || 0, dx = pos.x - car.position.x, dz = pos.z - car.position.z, ch = Math.cos(car.heading || 0), sn = Math.sin(car.heading || 0);
      const lx = Math.abs(dx * ch - dz * sn), lz = Math.abs(dx * sn + dz * ch), out = Math.max(lx - (car.width || 1.9) / 2, lz - (car.length || 4.4) / 2);
      const need = cy + H + 0.5, w = 1 - smoothstep(0.15, 0.9, out);
      if (w > 0 && pos.y < need) pos.y = lerp(pos.y, need, w);
    }

    // 4) proximity push out of thin props and vehicles (things the cast steps past or misses)
    this._pushOut(pos, sx, sz);

    // 5) height caps under tree canopies / shop awnings (they have no colliders)
    const capT = Math.min(this._heightCap(pos, sy, sx, sz, !!player && !car), 1e6);
    const capCur = Math.min(this._capY, pos.y + 0.6);
    this._capY = capT < capCur ? damp(capCur, capT, 12, dt) : damp(capCur, capT, 2.5, dt);
    if (pos.y > this._capY) pos.y = Math.max(this._capY, sy - 0.3);

    // 6) never sit flush on a wall face: keep WALL_MIN of clearance from every building box
    this._wallDist = this._wallMargin(pos, sx, sy, sz);

    // keep above ground / water
    const gy = G.world?.floorAt?.(pos.x, pos.z, sy, 0.05) ?? 0;
    if (pos.y < gy + 0.3) pos.y = gy + 0.3;
    // over the brow of a hill: up until the land between the lens and him no longer cuts the view
    if (this._slope && G.world?.terrainHeight) for (let i = 1; i < 4; i++) { const t = i * 0.25, g = G.world.terrainHeight(lerp(sx, pos.x, t), lerp(sz, pos.z, t)) + 0.22; if (lerp(sy, pos.y, t) < g) pos.y = Math.min(sy + (g - sy) / t, pos.y + 2.5); }

    // fade the player model only as a last resort, when the lens is within ~1 m of his head/body
    let dh = 9;
    if (player) {
      const pp = player.position;
      // distance to the body's vertical axis segment (knees .. top of the head)
      const dy = pos.y - clamp(pos.y, pp.y + 0.4, pp.y + 1.75);
      dh = Math.hypot(pos.x - pp.x, dy, pos.z - pp.z);
      let f = smoothstep(0.35, 0.95, dh); if (this._eyes > 0.4) f = 0;
      if (this.mode === 'aim') {
        // aiming: ghost him while he would sit on the crosshair (boom squeezed by a wall), and keep
        // a ghost of the gun/shoulder when very close
        // (hysteresis: judged without the extra shoulder offset this very rule adds)
        const m = this._crosshairMargin(pos, pp, 0), m0 = this._crosshairMargin(pos, pp, this._aimExtra);
        this._aimCover = m0 < 0.12 ? 1 : (m0 > 0.2 ? 0 : this._aimCover);
        if (m < 0.1) f = Math.min(f, 0.4);
        // boom squeezed by a wall: a light ghost so he does not wall off a big part of the view
        const dxz = Math.hypot(pos.x - pp.x, pos.z - pp.z);
        f = Math.min(f, lerp(0.5, 1, smoothstep(0.8, 1.35, dxz)));
        f = Math.max(f, 0.35 * smoothstep(0.06, 0.18, dh));
      } else this._aimCover = 0;
      this._setFade(f);
    }
    // near plane: pull it in when the lens is squeezed against a wall or Daniel (no see-through walls)
    this._nearT = (this._wallDist < 0.5 || dh < 0.7) ? NEAR_MIN : NEAR_DEF;

    // orientation straight from yaw/pitch so the screen centre matches the aim ray
    _look.set(pos.x + _fwd.x * 10, pos.y + _fwd.y * 10, pos.z + _fwd.z * 10);
    if (lift && !(this._eyes > 0.5)) {
      // the camera was lifted: aim at the pivot instead (third-person framing)
      _look.set(sx + _fwd.x * (4 + lookAhead * 2), sy + _fwd.y * 4 + 0.15 * lookAhead, sz + _fwd.z * (4 + lookAhead * 2));
      if (player && this._raise > 0.01) {
        // squeezed: tilt down over his shoulder so he stays in frame
        // (only a slight tilt: looking straight down onto his head made it fill the frame)
        const r = this._raise * 0.4;
        _look.x = lerp(_look.x, pivot.x + _fwd.x * 1.0, r);
        _look.y = lerp(_look.y, pivot.y - 0.45, r);
        _look.z = lerp(_look.z, pivot.z + _fwd.z * 1.0, r);
      }
    }
    cam.position.copy(pos);
    cam.lookAt(_look);
    this._setBasis(yaw);
  }

  // Push the lens out of building boxes so it keeps WALL_MIN from every face below the roof line;
  // if it is stuck in a corner, slide it back toward the boom origin (sx,sy,sz). Returns the final
  // clearance to the nearest wall (for the near plane).
  _wallMargin(pos, sx, sy, sz) {
    const W = this.G.world;
    if (!W?._cellsAround) return 9;
    let best = 9;
    const near = (x, y, z) => {
      let m = 9, nx = 0, nz = 0;
      W._cellsAround(x, z, WALL_MIN + 0.3, (c) => {
        if (y > c.h + 0.15 || (c.y0 !== undefined && y < c.y0 - 0.15) || isThin(c)) return;
        const px = clamp(x, c.minX, c.maxX), pz = clamp(z, c.minZ, c.maxZ);
        let dx = x - px, dz = z - pz, dd = Math.hypot(dx, dz);
        if (dd < 1e-5) {
          // inside: distance to the nearest face, as negative clearance
          const l = x - c.minX, r = c.maxX - x, t = z - c.minZ, b = c.maxZ - z;
          const mm = Math.min(l, r, t, b);
          dd = -mm;
          if (mm === l) { dx = -1; dz = 0; } else if (mm === r) { dx = 1; dz = 0; } else if (mm === t) { dx = 0; dz = -1; } else { dx = 0; dz = 1; }
        } else { dx /= dd; dz /= dd; }
        if (dd < m) { m = dd; nx = dx; nz = dz; }
      });
      return { m, nx, nz };
    };
    try {
      for (let it = 0; it < 3; it++) {
        const r = near(pos.x, pos.y, pos.z);
        best = r.m;
        if (r.m >= WALL_MIN - 1e-3) return best;
        const push = WALL_MIN - r.m;
        const tx = pos.x + r.nx * push, tz = pos.z + r.nz * push;
        // do not push the lens to the other side of the boom origin plane / through another wall
        if (!this._pointInside(tx, pos.y, tz)) { pos.x = tx; pos.z = tz; }
        else break;
      }
      const r = near(pos.x, pos.y, pos.z);
      best = r.m;
      if (r.m < WALL_MIN - 1e-3) {
        // corner: slide back toward the (clear) boom origin until the margin holds
        const ox = pos.x, oy = pos.y, oz = pos.z;
        for (let i = 1; i <= 6; i++) {
          const k = i / 6;
          const x = lerp(ox, sx, k), y = lerp(oy, sy, k), z = lerp(oz, sz, k);
          const q = near(x, y, z);
          if (q.m >= WALL_MIN - 1e-3 || i === 6) { pos.set(x, y, z); best = q.m; break; }
        }
      }
    } catch (e) { /* ignore */ }
    return best;
  }

  // Aim mode: free screen space between Daniel's inner silhouette edge and the crosshair, as a fraction
  // of the half screen width (< ~0.12 = he sits on / right next to the crosshair). `less` = lateral
  // offset to discount (to judge the framing without an extra offset already applied).
  _crosshairMargin(pos, pp, less) {
    const cam = this.G.camera;
    const vx = pp.x - pos.x, vz = pp.z - pos.z;
    const depth = vx * _fwd.x + vz * _fwd.z + (pp.y + 1.3 - pos.y) * _fwd.y;
    if (depth < 0.05) return -1;
    const lat = Math.abs(vx * _right.x + vz * _right.z) - less;
    const tanV = Math.tan(THREE.MathUtils.degToRad((this.fov || cam.fov || 46) * 0.5));
    const tanH = tanV * (cam.aspect || 1.78);
    // body half width incl. the arms ≈ 0.34 m
    return (lat - 0.34) / (depth * tanH);
  }

  _setFade(f) {
    if (Math.abs(f - this._fade) < 0.004 && f !== 1) return;
    this._fade = f;
    this.G.player?.setCameraFade?.(f);
  }

  // lateral clearance from the pivot along side * _right (walls, props, cars), capped at maxD
  _castLateral(pivot, side, maxD) {
    _rdir.set(_right.x * side, 0, _right.z * side);
    _tmp.copy(pivot);
    const saveSkip = this._skipV, saveThin = this._thinFrom;
    this._thinFrom = 0;
    let best = maxD;
    // two heights: head and chest
    for (let i = 0; i < 2; i++) {
      _tmp.y = pivot.y - i * 0.45;
      const r = this._cast(_tmp, _rdir, maxD, false);
      if (r.d < best) best = r.d;
    }
    this._skipV = saveSkip; this._thinFrom = saveThin;
    return best;
  }

  // World (with thin-prop rule) + vehicles. Returns the shared {d, thin} result.
  _cast(origin, dir, maxDist, groundSolid) {
    const res = _castRes;
    res.d = Infinity; res.thin = false;
    const W = this.G.world;
    if (W?.raycast) {
      let start = 0;
      const o = this._castO || (this._castO = new THREE.Vector3());
      o.copy(origin);
      for (let i = 0; i < 4; i++) {
        const hit = W.raycast(o, dir, maxDist - start);
        if (!hit) break;
        if (hit.normal && hit.normal.y > 0.9) {
          // the open ground plane never shortens the boom (the camera slides along it instead, see the
          // ground clamp), but the top of a box (roof, platform) is solid
          const gy = W.space ? W.space.y : W.groundHeight?.(hit.point.x, hit.point.z) ?? 0;
          if (hit.point.y > gy + 0.25 || groundSolid === 'plane') res.d = start + hit.dist;
          break;
        }
        const thin = this._thinAt(hit.point);
        const at = start + hit.dist;
        if (!thin || at >= this._thinFrom) { res.d = at; res.thin = !!thin; break; }
        // a prop right next to the pivot: step past it and keep looking
        const step = hit.dist + thin + 0.05;
        start += step;
        o.addScaledVector(dir, step);
        if (start >= maxDist) break;
      }
    }
    const vd = this._castVehicles(origin, dir, Math.min(maxDist, res.d));
    if (vd < res.d) { res.d = vd; res.thin = false; }
    return res;
  }

  _castVehicles(o, dir, maxDist) {
    const list = this.G.vehicles?.list;
    if (!list || !list.length || !(maxDist > 0)) return Infinity;
    const P = this.G.player;
    let best = Infinity;
    for (let i = 0; i < list.length; i++) {
      const v = list[i];
      if (!v || !v.position || v === this._skipV || v === this._skipT || v === P?.vehicle || v.sinking) continue;
      const vx = v.position.x - o.x, vz = v.position.z - o.z;
      const br = (v.radius || 2.4) + 0.5;
      if (vx * vx + vz * vz > (maxDist + br) * (maxDist + br)) continue;
      const h = v.heading || 0, ch = Math.cos(h), sh = Math.sin(h);
      // into vehicle local frame (x lateral, z forward)
      const rx = o.x - v.position.x, rz = o.z - v.position.z;
      const lox = rx * ch - rz * sh, loz = rx * sh + rz * ch, loy = o.y - (v.position.y || 0);
      const ldx = dir.x * ch - dir.z * sh, ldz = dir.x * sh + dir.z * ch, ldy = dir.y;
      const hw = (v.width || 1.9) / 2 + 0.05, hl = (v.length || 4.4) / 2 + 0.05;
      const H = (v.height || (v.type === 'truck' || v.type === 'van' ? 2.5 : 1.45)) + 0.05;
      let t0 = 0, t1 = maxDist;
      let ok = true;
      const slab = (oo, dd, mn, mx) => {
        if (Math.abs(dd) < 1e-9) { if (oo < mn || oo > mx) ok = false; return; }
        let a = (mn - oo) / dd, b = (mx - oo) / dd;
        if (a > b) { const t = a; a = b; b = t; }
        if (a > t0) t0 = a;
        if (b < t1) t1 = b;
        if (t0 > t1) ok = false;
      };
      slab(lox, ldx, -hw, hw); if (!ok) continue;
      slab(loz, ldz, -hl, hl); if (!ok) continue;
      slab(loy, ldy, -0.2, H); if (!ok) continue;
      if (t0 <= 0) continue;               // origin inside this vehicle: ignore it
      if (t0 < best) best = t0;
    }
    return best;
  }

  _pointInside(x, y, z) {
    const W = this.G.world;
    if (!W?._cellsAround) return false;
    let inside = false;
    try {
      W._cellsAround(x, z, 0.02, (c) => {
        if (inside) return;
        if (x > c.minX && x < c.maxX && z > c.minZ && z < c.maxZ && y < c.h && y > (c.y0 || 0)) inside = true;
      });
    } catch (e) { return false; }
    return inside;
  }

  _pushOut(pos, sx, sz) {
    const W = this.G.world;
    const R = 0.7;
    if (W?._cellsAround) {
      try {
        W._cellsAround(pos.x, pos.z, R + 0.1, (c) => {
          if (pos.y > c.h + 0.25 || (c.y0 || 0) > pos.y + 0.25 || !isThin(c)) return;
          const px = clamp(pos.x, c.minX, c.maxX), pz = clamp(pos.z, c.minZ, c.maxZ);
          let dx = pos.x - px, dz = pos.z - pz;
          let dd = Math.hypot(dx, dz);
          if (dd >= R) return;
          if (dd < 1e-4) {
            // centre inside the prop: push away from it, toward the pivot side
            const cx = (c.minX + c.maxX) / 2, cz = (c.minZ + c.maxZ) / 2;
            dx = sx - cx; dz = sz - cz; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
            const half = Math.max(c.maxX - c.minX, c.maxZ - c.minZ) / 2;
            pos.x = cx + dx * (half + R); pos.z = cz + dz * (half + R);
            return;
          }
          pos.x = px + dx / dd * R; pos.z = pz + dz / dd * R;
        });
      } catch (e) { /* ignore */ }
    }
    const list = this.G.vehicles?.list;
    if (!list) return;
    const P = this.G.player;
    for (let i = 0; i < list.length; i++) {
      const v = list[i];
      if (!v || !v.position || v === this._skipV || v === this._skipT || v === P?.vehicle) continue;
      const dx = pos.x - v.position.x, dz = pos.z - v.position.z;
      const br = (v.radius || 2.4) + 0.6;
      if (dx * dx + dz * dz > br * br) continue;
      const H = (v.height || (v.type === 'truck' || v.type === 'van' ? 2.5 : 1.45));
      if (pos.y > (v.position.y || 0) + H + 0.25) continue;
      const h = v.heading || 0, ch = Math.cos(h), sh = Math.sin(h);
      const lx = dx * ch - dz * sh, lz = dx * sh + dz * ch;
      const hw = (v.width || 1.9) / 2 + 0.25, hl = (v.length || 4.4) / 2 + 0.25;
      if (Math.abs(lx) >= hw || Math.abs(lz) >= hl) continue;
      // low cars: hop over the roof; tall ones: slide out sideways
      const overRoof = (v.position.y || 0) + H + 0.3 - pos.y;
      const penX = hw - Math.abs(lx), penZ = hl - Math.abs(lz);
      if (H < 1.7 && overRoof < Math.min(penX, penZ) + 0.4) { pos.y += overRoof; continue; }
      let nlx = 0, nlz = 0, pen;
      if (penX < penZ) { nlx = Math.sign(lx) || 1; pen = penX; } else { nlz = Math.sign(lz) || 1; pen = penZ; }
      pos.x += (nlx * ch + nlz * sh) * pen; pos.z += (-nlx * sh + nlz * ch) * pen;
    }
  }

  // Targets for the thin-prop dodge (sets this._tLat / this._tPull). pos = camera spot after the
  // building cast, (sx,sy,sz) = shoulder pivot, d = boom length, player = Daniel.
  // Two cases: a prop on the line of sight lens -> Daniel (it would hide him), and a prop so close to the
  // lens that it fills the middle of the frame. Each can be solved by sliding the lens sideways
  // (lateral shift moves a prop at depth tN off the sight line by shift * (1 - tN / dist)) or by
  // pulling the lens in past it; the cheaper option wins.
  _thinTargets(pos, sx, sy, sz, d, player) {
    this._tLat = 0; this._tPull = 0;
    const W = this.G.world;
    if (!W?._cellsAround || !player) return;
    const fl = Math.hypot(_fwd.x, _fwd.z) || 1;
    const fx = _fwd.x / fl, fz = _fwd.z / fl;
    const rx = _right.x, rz = _right.z;
    const nx = player.position.x - pos.x, nz = player.position.z - pos.z;
    const nL = Math.hypot(nx, nz) || 1, ux = nx / nL, uz = nz / nL;
    const maxPull = Math.max(0, d - 1.6);
    let latR = 0, latL = 0, pull = 0, pullOk = true;
    try {
      W._cellsAround((pos.x + sx) / 2, (pos.z + sz) / 2, nL / 2 + 2.4, (c) => {
        if (!isThin(c) || c.h < pos.y - 0.7) return;
        const px = (c.minX + c.maxX) / 2 - pos.x, pz = (c.minZ + c.maxZ) / 2 - pos.z;
        const r = 0.5 * Math.hypot(c.maxX - c.minX, c.maxZ - c.minZ);
        const t = px * fx + pz * fz;            // depth in front of the lens
        const l = px * rx + pz * rz;            // offset from the view axis (+ = right)
        if (t < -r) return;                     // behind the lens
        const tN = px * ux + pz * uz;           // depth along the sight line to Daniel
        const lN = px * uz - pz * ux;           // offset from that line (sign irrelevant, see below)
        let need = 0, dirSign = 0;
        // (a) hides Daniel
        if (tN > 0 && tN < nL - 0.3) {
          const clear = r + 0.38;
          if (Math.abs(lN) < clear) {
            const gain = Math.max(0.25, 1 - tN / nL);
            need = (clear - Math.abs(lN)) / gain;
            dirSign = l >= 0 ? -1 : 1;
          }
        }
        // (b) fills the middle of the frame right in front of the lens
        if (t < 2.4) {
          const band = r + Math.max(0, t) * 0.4;
          if (Math.abs(l) < band) { need = Math.max(need, band - Math.abs(l)); dirSign = dirSign || (l >= 0 ? -1 : 1); }
        }
        if (!need) return;
        if (dirSign < 0) latL = Math.max(latL, need); else latR = Math.max(latR, need);
        const pp = t + r + 0.3;
        if (pp > maxPull) pullOk = false;
        pull = Math.max(pull, pp);
      });
    } catch (e) { return; }
    if (!(latL > 0 || latR > 0)) return;
    const conflict = latL > 0 && latR > 0;
    const side = latL > latR ? -1 : 1;
    const need = Math.max(latL, latR);
    const pullCost = pullOk ? pull * 0.4 : Infinity;
    if (!conflict && need < 1.3 && need <= pullCost) {
      const saveThin = this._thinFrom; this._thinFrom = 0;
      _rdir.set(rx * side, 0, rz * side);
      const room = this._cast(pos, _rdir, need + 0.4, false).d;
      this._thinFrom = saveThin;
      if (room > need + 0.3) { this._tLat = side * need; return; }
    }
    if (pullOk) { this._tPull = pull; return; }
    // nothing clean: best effort sideways
    if (!conflict) this._tLat = side * Math.min(need, 1.3);
  }

  // Height limit for the camera under foliage (trees/palms have thin h≈4 trunk colliders) and the
  // awning band along tall facades. Returns Infinity when nothing limits it.
  // Crown underside model for a trunk collider (null = no low crown: palms, lamps, unknown poles).
  _crown(c) {
    if (c.h < 3.4 || c.h > 4.6) return null;
    const w = Math.max(c.maxX - c.minX, c.maxZ - c.minZ);
    if (w < 0.5 || w > 1.0) return null;
    const W = this.G.world, rec = c.brk, T = W?.T;
    const out = _crownTmp;
    if (rec && rec.T && T) {
      if (rec.broken) return null;
      const ti = T.trees ? T.trees.indexOf(rec.T) : -1;
      if (ti < 0) return null;                       // palm / other prop: fronds are far above the lens
      const sc = rec.sc || 1;
      out.b0 = CROWN_B0[ti] * sc; out.k = CROWN_K[ti] / sc; out.a = CROWN_A[ti] * sc;
      return out;
    }
    if (rec) return null;
    // unrecorded trunk (park tree / planter tree / park palm): assume the lowest crown
    const sc = w > 0.75 ? 1.15 : 0.7;
    out.b0 = 2.0 * sc; out.k = 0.1 / sc; out.a = 3.4 * sc;
    return out;
  }

  _heightCap(pos, pivotY, px = pos.x, pz = pos.z, foot = false) {
    const W = this.G.world;
    let cap = Infinity;
    const custom = W?.cameraBlockers;
    if (Array.isArray(custom)) {
      for (let i = 0; i < custom.length; i++) {
        const b = custom[i];
        if (!b || pos.x < b.minX - 0.3 || pos.x > b.maxX + 0.3 || pos.z < b.minZ - 0.3 || pos.z > b.maxZ + 0.3) continue;
        if (pos.y > (b.minY ?? 0) - 0.3 && pos.y < (b.maxY ?? 99) + 0.3) cap = Math.min(cap, (b.minY ?? 0) - 0.3);
      }
    }
    if (!W?._cellsAround || W.space) return cap; // the rest is about street trees and shop awnings
    const segL = Math.hypot(pos.x - px, pos.z - pz);
    let capLow = Infinity;
    try {
      W._cellsAround((pos.x + px) / 2, (pos.z + pz) / 2, segL / 2 + 4.2, (c) => {
        if (isThin(c) && !foot) {
          // car: simple cap right next to tree trunks (h≈4)
          if (c.h < 3 || c.h > 5.5) return;
          const cx = (c.minX + c.maxX) / 2, cz = (c.minZ + c.maxZ) / 2;
          const dd = Math.hypot(pos.x - cx, pos.z - cz);
          if (dd > 2.7) return;
          cap = Math.min(cap, lerp(2.15, 9, smoothstep(1.1, 2.7, dd)));
        } else if (isThin(c)) {
          // tree crowns: keep the lens, and its line of sight down to Daniel's head, under the leaves
          const cr = this._crown(c);
          if (!cr) return;
          const cx = (c.minX + c.maxX) / 2, cz = (c.minZ + c.maxZ) / 2;
          for (let i = 0; i < 5; i++) {
            const t = i === 0 ? 1 : i === 1 ? 0.8 : i === 2 ? 0.6 : i === 3 ? 0.42 : 0.28;
            const x = px + (pos.x - px) * t, z = pz + (pos.z - pz) * t;
            const dd = Math.hypot(x - cx, z - cz);
            if (dd >= cr.a) continue;
            const room = cr.b0 + cr.k * dd * dd - 0.22 - pivotY;
            // very low crown over the lens: drop it to shoulder height rather than into the leaves
            if (room <= 0.02) { if (t === 1) capLow = Math.min(capLow, Math.max(pivotY + room, pivotY - 0.3)); continue; }
            cap = Math.min(cap, pivotY + room / t);
          }
        } else if (c.h > 5) {
          // awning band: about 2.4..4.3 m high, up to ~1.7 m out from shop facades
          if (pos.y < 2.35 || pos.y > 4.4) return;
          const px = clamp(pos.x, c.minX, c.maxX), pz = clamp(pos.z, c.minZ, c.maxZ);
          const dd = Math.hypot(pos.x - px, pos.z - pz);
          if (dd > 0 && dd < 1.75) cap = Math.min(cap, 2.3);
        }
      });
    } catch (e) { /* ignore */ }
    return Math.min(Math.max(cap, pivotY + 0.05), capLow);
  }

  _thinAt(pt) {
    const W = this.G.world;
    if (!W?._cellsAround || !pt) return 0;
    let size = 0, found = false;
    try {
      W._cellsAround(pt.x, pt.z, 0.05, (c) => {
        if (found) return;
        if (pt.x < c.minX - 0.06 || pt.x > c.maxX + 0.06 || pt.z < c.minZ - 0.06 || pt.z > c.maxZ + 0.06 || pt.y > c.h + 0.06 || pt.y < (c.y0 || 0) - 0.06) return;
        found = true;
        size = isThin(c) ? Math.hypot(c.maxX - c.minX, c.maxZ - c.minZ) : 0;
      });
    } catch (e) { return 0; }
    return size;
  }

  _setBasis(yaw) {
    this.forward.set(Math.sin(yaw), 0, Math.cos(yaw));
    this.right.set(-Math.cos(yaw), 0, Math.sin(yaw));
  }

  // ---------------------------------------------------------------- death / arrest orbit
  _deathCam(dt) {
    const G = this.G, cam = G.camera, p = G.player.position;
    this.mode = 'foot';
    G.player?.setModelVisible?.(true);
    this._setFade(1);
    this._skipV = null; this._thinFrom = 0;
    _pivot.set(p.x, p.y + 0.6, p.z);
    // every second: pick the clearest direction around the body (prefers small turns)
    this._deathEval -= dt;
    if (this._deathEval <= 0) {
      this._deathEval = 1;
      let bestScore = -1e9, bestYaw = this._deathTarget, bestH = 3.6, bestD = 6.5;
      for (let i = 0; i < 12; i++) {
        const off = (i % 2 ? 1 : -1) * Math.ceil(i / 2) * (Math.PI / 6);
        const yaw = this._deathTarget + off;
        for (const [h, d] of [[3.6, 6.5], [5.6, 5.2], [7.5, 3.8]]) {
          _dir.set(-Math.sin(yaw) * d, h - 0.6, -Math.cos(yaw) * d);
          const len = _dir.length(); _dir.multiplyScalar(1 / len);
          const r = this._cast(_pivot, _dir, len, true);
          const clear = Math.min(len, r.d);
          const score = Math.min(clear, 6.5) * 1.0 - Math.abs(off) * 0.35 - (h - 3.6) * 0.25 + (clear >= len - 0.01 ? 1.5 : 0);
          if (score > bestScore) { bestScore = score; bestYaw = yaw; bestH = h; bestD = d; }
          if (clear >= len - 0.01) break;   // lowest clear height wins for this yaw
        }
      }
      this._deathTarget = bestYaw; this._deathH = bestH; this._deathD = bestD;
    }
    this._deathTarget += dt * 0.18;
    this._deathYaw = dampAngle(this._deathYaw, this._deathTarget, 1.6, dt);
    const d = this._deathD, h = this._deathH;
    _desired.set(p.x - Math.sin(this._deathYaw) * d, p.y + h, p.z - Math.cos(this._deathYaw) * d);
    _dir.subVectors(_desired, _pivot);
    const len = _dir.length(); _dir.normalize();
    const r = this._cast(_pivot, _dir, len, true);
    if (r.d < len) _desired.copy(_pivot).addScaledVector(_dir, Math.max(1.2, r.d - 0.35));
    // never frame from closer than ~3 m: look down from higher instead
    const hd = Math.hypot(_desired.x - p.x, _desired.z - p.z);
    if (hd < 3 && _desired.y < p.y + 6) _desired.y = Math.max(_desired.y, p.y + lerp(6, 3.6, clamp(hd / 3, 0, 1)));
    this.position.lerp(_desired, 1 - Math.exp(-3 * dt));
    if (this.position.distanceTo(_desired) > 30) this.position.copy(_desired);
    this.fov = damp(this.fov, 50, 2, dt);
    cam.position.copy(this.position);
    cam.lookAt(_pivot);
  }

  // ---------------------------------------------------------------- title flyover
  _titleCam(dt) {
    const G = this.G, cam = G.camera, W = G.world;
    this._titleT += dt;
    const t = this._titleT;
    const down = W?.places?.downtown || { x: 12, z: 12 };
    const beach = W?.places?.beach || { x: 432, z: 150 };
    // three slow shots that blend into each other: downtown orbit, coast flyover, high overview
    const shotLen = 18;
    // titleShots (set by the title screen, see DESIGN-V2.md 11) replaces the built-in ones: [(t, pos, look, G) => void]
    const L = this.titleShots?.length ? this.titleShots : null, N = L ? L.length : 3;
    const s = (t / shotLen) % N;
    const idx = Math.floor(s), f = s - idx;
    const blend = smoothstep(0.82, 1, f);
    this._titleShot(idx, t, down, beach, _desired, _look);
    const pa = _tmp.copy(_desired), la = _pivot.copy(_look);
    if (blend > 0) {
      this._titleShot((idx + 1) % N, t, down, beach, _desired, _look);
      pa.lerp(_desired, blend); la.lerp(_look, blend);
    }
    // keep a clear line of sight to the target (raise above towers if needed)
    let liftT = 0;
    for (let i = 0; i < 5 && !L; i++) { // hand-made shots are taken as they are
      _dir.set(pa.x - la.x, pa.y + liftT - la.y, pa.z - la.z);
      const len = _dir.length();
      _dir.multiplyScalar(1 / len);
      const hit = G.world?.raycast?.(la, _dir, len);
      if (!hit || hit.normal?.y > 0.9) break;
      liftT += 40;
    }
    if (L) this._titleLift = 0;
    this._titleLift = damp(this._titleLift || 0, liftT, liftT > (this._titleLift || 0) ? 3 : 0.5, dt);
    pa.y += this._titleLift;
    this.position.copy(pa);
    cam.position.copy(pa);
    cam.lookAt(la);
    this.fov = 52;
    this.mode = 'foot';
  }

  _titleShot(i, t, down, beach, pos, look) {
    if (this.titleShots?.length) { this.titleShots[i](t, pos, look, this.G); return pos; }
    if (i === 0) {
      const a = t * 0.05 + 0.6, r = 330 + 40 * Math.sin(t * 0.07);
      pos.set(down.x + Math.sin(a) * r, 125 + 25 * Math.sin(t * 0.09), down.z + Math.cos(a) * r);
      look.set(down.x, 45, down.z);
    } else if (i === 1) {
      // along the shoreline at low altitude, looking at the city skyline at sunset
      const z = beach.z - 260 + ((t * 9) % 520);
      pos.set(beach.x + 70, 24, z);
      look.set(down.x + 60, 35, z * 0.6 + down.z * 0.4);
    } else {
      const a = -t * 0.035;
      pos.set(down.x + Math.sin(a) * 380, 190, down.z + Math.cos(a) * 380);
      look.set(down.x + 60, 0, down.z);
    }
    return pos;
  }

  _cinematicCam(dt) {
    const G = this.G, cam = G.camera, c = this.cinematic, C = this._cin;
    if (!C.init) { C.pos.copy(c.position); C.look.copy(c.lookAt); C.init = true; }
    C.pos.lerp(c.position, 1 - Math.exp(-3 * dt));
    C.look.lerp(c.lookAt, 1 - Math.exp(-4 * dt));
    if (c.fov) this.fov = damp(this.fov, c.fov, 3, dt);
    this.position.copy(C.pos);
    cam.position.copy(C.pos);
    cam.lookAt(C.look);
  }

  // ---------------------------------------------------------------- shake + projection
  _finish(dt) {
    const cam = this.G.camera;
    this.G.player?.setFirstPerson?.(this.inCabin); // whatever the mode, his head comes back when the view leaves the seat
    if (this._shakeT > 0) {
      this._shakeT = Math.max(0, this._shakeT - dt);
      const k = this._shakeT / this._shakeDur;
      const a = this._shakeI * k * k;
      const t = this.G.time.t * 1 + performance.now() * 0.001;
      const s = this._shakeSeed;
      const nx = Math.sin(t * 37.1 + s) * 0.6 + Math.sin(t * 61.7 + s * 2) * 0.4;
      const ny = Math.sin(t * 43.3 + s * 3) * 0.6 + Math.sin(t * 71.9 + s) * 0.4;
      const nr = Math.sin(t * 29.3 + s * 5);
      cam.position.x += nx * a * 0.12;
      cam.position.y += ny * a * 0.12;
      cam.rotateZ(nr * a * 0.03);
      cam.rotateX(ny * a * 0.015);
      cam.rotateY(nx * a * 0.015);
    }
    const nearT = this.inCabin ? NEAR_CABIN : (this.mode === 'car' || this.cinematic || this.G.state?.phase === 'title') ? NEAR_DEF : this._nearT;
    let proj = false;
    if (Math.abs(cam.near - nearT) > 1e-4) { cam.near = nearT; proj = true; }
    if (Math.abs(cam.fov - this.fov) > 0.01) { cam.fov = this.fov; proj = true; }
    if (proj) cam.updateProjectionMatrix();
  }
}
