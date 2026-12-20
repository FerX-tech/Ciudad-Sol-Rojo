// SOL ROJO — Puerto Palmera. Third-person camera rig.
// Modes: 'foot' (orbit behind Nico), 'aim' (over the shoulder, zoomed), 'car' (chase / far / hood),
// plus a cinematic title flyover, a death/arrest orbit and an optional scripted override.
// Collision: cone of rays (≈ sphere cast) against buildings, props and vehicles, a lateral shoulder
// check (auto/manual shoulder swap, X), thin-prop proximity push, canopy/awning height caps,
// and a dithered fade of the player model when the camera is squeezed against him.
import * as THREE from 'three';
import { clamp, lerp, damp, dampAngle, wrapAngle, smoothstep } from './util.js';

const FOV_FOOT = 62, FOV_AIM = 46;
const CAR_VIEWS = [
  { name: 'cerca', dist: 6.2, height: 1.15, pitch: 0.17 },
  { name: 'lejos', dist: 9.5, height: 1.5, pitch: 0.2 },
  { name: 'capó', dist: 0, height: 0, pitch: 0.04 },
];
const FOOT_VIEWS = [
  { dist: 4.5, shoulder: 0.38 },
  { dist: 6.8, shoulder: 0.3 },
  { dist: 3.2, shoulder: 0.45 },
];
const AIM_DIST = 1.8, AIM_SHOULDER = 0.82;
const CAM_R = 0.22;          // camera "sphere" radius (near-plane half diagonal + margin)
const WALL_GAP = 0.25;       // distance kept from walls along the cast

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

const isThin = (c) => (c.maxX - c.minX) < 1.3 && (c.maxZ - c.minZ) < 1.3;

export class CameraRig {
  constructor(G) {
    this.G = G;
    this.mode = 'foot';
    this.yaw = 0;
    this.pitch = 0.2;
    this.fov = FOV_FOOT;
    this.carView = 0;
    this.footView = 0;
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
    this._viewPicked = false;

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
  }

  // On (re)spawn: turn Nico and the camera toward the most open direction (down the street rather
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
      // thin props (palms, poles) near the would-be camera spot or just past Nico, in the middle of the view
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
      if (v) { this.carView = (this.carView + 1) % CAR_VIEWS.length; G.hud?.notify?.('Cámara: ' + CAR_VIEWS[this.carView].name, 1000); }
      else this.footView = (this.footView + 1) % FOOT_VIEWS.length;
    }
    if (phase === 'playing' && !v && G.input?.pressed?.('KeyX')) this.swapShoulder();

    if (v) { this._setFade(1); this._carCam(dt, v, looking); }
    else this._footCam(dt, player, looking);
    this._finish(dt);
  }

  // ---------------------------------------------------------------- on foot / aim
  _footCam(dt, player, looking) {
    const G = this.G;
    player?.setModelVisible?.(true);
    this._hoodW = 0;
    const pos = player?.position || _tmp.set(0, 0, 0);
    const aimK = this.mode === 'aim' ? 1 : 0;
    const hipK = this._hipK;
    const fv = FOOT_VIEWS[this.footView];

    // gentle auto-follow: only when running (mostly) straight away from the camera without
    // touching the mouse — never for strafing / backing up (that made Nico run in circles)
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

    const distT = aimK ? AIM_DIST : fv.dist + (player?.isSprinting ? 0.5 : 0) - 0.45 * hipK;
    this._dist = damp(this._dist, distT, aimK ? 14 : 5, dt);
    // squeezed against a wall/car (exploring): come in over his head and look down past him
    this._shoulder = damp(this._shoulder, aimK ? AIM_SHOULDER : (fv.shoulder + 0.14 * hipK) * (1 - 0.7 * this._raise), 10, dt);
    const swimDrop = player?.swimming ? 1.0 : 0;
    const targetY = pos.y + (aimK ? 1.66 : 1.5) + swimDrop * 0.6;
    if (!this._pivotInit) { this._pivotS.set(pos.x, targetY, pos.z); this._pivotInit = true; this._sideS = this.side; }
    this._pivotS.x = pos.x; this._pivotS.z = pos.z;
    this._pivotS.y = damp(this._pivotS.y, targetY, player?.grounded === false && !player?.swimming ? 6 : 14, dt);

    // shoulder side: preferred side, or the other one while the preferred is pinned to a wall
    this._updateAutoSide(dt, this._pivotS, player);
    const effSide = this._autoSide || this.side;
    this._sideS = damp(this._sideS, effSide, 7, dt);

    const fovT = aimK ? FOV_AIM : FOV_FOOT + (player?.isSprinting ? 6 : 0) - 3 * hipK;
    this.fov = damp(this.fov, fovT, 8, dt);

    this._orbitYP(this._pivotS, this.yaw, this.pitch, this._dist, this._shoulder * this._sideS, aimK ? 0 : 0.28, dt, 0, player);
  }

  _updateAutoSide(dt, pivot, player) {
    this._autoSideT = Math.max(0, this._autoSideT - dt);
    if (!player || player.state !== 'foot') { if (this._autoSideT <= 0) this._autoSide = 0; return; }
    const pref = this.side;
    _right.set(-Math.cos(this.yaw), 0, Math.sin(this.yaw));
    const need = 0.62;
    const cPref = this._castLateral(pivot, pref, 1.2);
    if (this._autoSide === 0) {
      if (cPref < need) {
        const cOther = this._castLateral(pivot, -pref, 1.2);
        if (cOther > 1.05) { this._autoSide = -pref; this._autoSideT = 0.8; }
      }
    } else if (this._autoSideT <= 0 && cPref > 0.95) {
      this._autoSide = 0;
    }
  }

  // ---------------------------------------------------------------- car
  _carCam(dt, v, looking) {
    const G = this.G, cam = G.camera, player = G.player;
    const view = CAR_VIEWS[this.carView];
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
      this.pitch = damp(this.pitch, view.pitch, 6, dt);
    } else if (this._freeLook <= 0) {
      const k = 2.2 + Math.min(3, spd * 0.06);
      this.yaw = wrapAngle(dampAngle(this.yaw, targetYaw, k, dt));
      this.pitch = damp(this.pitch, view.pitch, 2, dt);
    }
    const lookBack = G.state.phase === 'playing' && !!G.input?.held?.('lookBack');
    this._lookBackW = lookBack ? 1 : 0;
    if (player) player._lookBackHead = lookBack ? 0.9 : 0;
    const yaw = lookBack ? (v.heading || 0) + Math.PI : this.yaw;
    const pitch = lookBack ? view.pitch : this.pitch;

    const lenScale = clamp((v.length || 4.4) / 4.4, 0.8, 2.2);
    const pivotH = (v.type === 'truck' || v.type === 'van' ? 1.9 : 1.15);
    _pivot.set(v.position.x, (v.position.y || 0) + pivotH, v.position.z);

    // hood camera
    const hood = this.carView === 2 && !lookBack;
    this._hoodW = hood ? 1 : 0;
    player?.setModelVisible?.(!hood);
    if (hood) {
      const h = v.heading || 0;
      const fx = Math.sin(h), fz = Math.cos(h);
      const fwdOff = (v.length || 4.4) * 0.12;
      const hy = v.type === 'truck' || v.type === 'van' ? 2.1 : 1.25;
      const pos = this.position.set(v.position.x + fx * fwdOff, (v.position.y || 0) + hy, v.position.z + fz * fwdOff);
      const hyaw = this._freeLook > 0 ? this.yaw : h;
      if (this._freeLook <= 0) this.yaw = wrapAngle(h);
      const cp = Math.cos(pitch);
      _look.set(pos.x + Math.sin(hyaw) * cp * 10, pos.y - Math.sin(pitch) * 10, pos.z + Math.cos(hyaw) * cp * 10);
      this.fov = damp(this.fov, 70 + clamp(spd * 0.2, 0, 14), 4, dt);
      cam.position.copy(pos);
      cam.lookAt(_look);
      this._setBasis(hyaw);
      this._collK = 1;
      return;
    }

    // speed pull-back with a little spring from acceleration
    const target = (view.dist + clamp(this._carSpeedSm * 0.055, 0, 3.6)) * lenScale + clamp(accel * 0.06, -0.6, 1.2);
    this._carDist = damp(this._carDist, target, this._enterSwing > 0 ? 6 : 2.5, dt);
    this.fov = damp(this.fov, FOV_FOOT + clamp(this._carSpeedSm * 0.32, 0, 20), 3, dt);
    this._dist = this._carDist;
    this._shoulder = damp(this._shoulder, 0, 6, dt);
    this._pivotS.copy(_pivot); this._pivotInit = true;
    this._orbitYP(_pivot, yaw, pitch, this._carDist, 0, view.height * 0.6, dt, 1.2, null, v);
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

    // 2b) thin props between the lens and Nico (or filling the frame right in front of the lens):
    // slide sideways around them, or pull in past them when there is no room to the side
    if (player && !car) {
      this._thinTargets(pos, sx, sy, sz, d, player);
      this._thinLat = damp(this._thinLat, this._tLat, 5, dt);
      this._thinPull = damp(this._thinPull, this._tPull, this._tPull > this._thinPull ? 7 : 3, dt);
      if (Math.abs(this._thinLat) > 0.002 || this._thinPull > 0.002) {
        const pull = Math.min(this._thinPull, Math.max(0, d - 1.4));
        d -= pull;
        pos.set(sx + _dir.x * d + _right.x * this._thinLat, sy + _dir.y * d, sz + _dir.z * d + _right.z * this._thinLat);
      }
    } else { this._thinLat = 0; this._thinPull = 0; }

    // 3) squeezed against the player: rise over the shoulder instead of entering his head
    const close = player ? 1 - smoothstep(0.7, 1.7, d) : 0;
    this._raise = damp(this._raise, close, 10, dt);
    if (this._raise > 0.001) pos.y += 0.7 * this._raise;

    // 4) proximity push out of thin props and vehicles (things the cast steps past or misses)
    this._pushOut(pos, sx, sz);

    // 5) height caps under tree canopies / shop awnings (they have no colliders)
    const capT = Math.min(this._heightCap(pos, sy), 999);
    const capCur = Math.min(this._capY, pos.y + 0.6);
    this._capY = capT < capCur ? damp(capCur, capT, 12, dt) : damp(capCur, capT, 2.5, dt);
    if (pos.y > this._capY) pos.y = Math.max(this._capY, sy + 0.05);

    // keep above ground / water
    const gy = G.world?.groundHeight?.(pos.x, pos.z) ?? 0;
    if (pos.y < gy + 0.3) pos.y = gy + 0.3;

    // fade the player model when the camera is almost inside him
    if (player) {
      const pp = player.position;
      // distance to the body's vertical axis segment (knees .. top of the head)
      const dy = pos.y - clamp(pos.y, pp.y + 0.4, pp.y + 1.75);
      const dh = Math.hypot(pos.x - pp.x, dy, pos.z - pp.z);
      // aiming keeps a ghost of him so the gun/shoulder still reads
      // (starts dithering well before the lens reaches him so his head never fills the screen)
      this._setFade(Math.max(smoothstep(0.4, 1.3, dh), this.mode === 'aim' ? 0.35 * smoothstep(0.06, 0.18, dh) : 0));
    }

    // orientation straight from yaw/pitch so the screen centre matches the aim ray
    _look.set(pos.x + _fwd.x * 10, pos.y + _fwd.y * 10, pos.z + _fwd.z * 10);
    if (lift) {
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
          const gy = W.groundHeight?.(hit.point.x, hit.point.z) ?? 0;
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
      if (!v || !v.position || v === this._skipV || v === P?.vehicle || v.sinking) continue;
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
        if (x > c.minX && x < c.maxX && z > c.minZ && z < c.maxZ && y < c.h) inside = true;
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
          if (pos.y > c.h + 0.25 || !isThin(c)) return;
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
      if (!v || !v.position || v === this._skipV || v === P?.vehicle) continue;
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
  // building cast, (sx,sy,sz) = shoulder pivot, d = boom length, player = Nico.
  // Two cases: a prop on the line of sight lens -> Nico (it would hide him), and a prop so close to the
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
        const tN = px * ux + pz * uz;           // depth along the sight line to Nico
        const lN = px * uz - pz * ux;           // offset from that line (sign irrelevant, see below)
        let need = 0, dirSign = 0;
        // (a) hides Nico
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
  _heightCap(pos, pivotY) {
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
    if (!W?._cellsAround) return cap;
    try {
      W._cellsAround(pos.x, pos.z, 2.8, (c) => {
        if (isThin(c)) {
          if (c.h < 3 || c.h > 5.5) return;                  // trees / palms (trunk colliders h≈4)
          const cx = (c.minX + c.maxX) / 2, cz = (c.minZ + c.maxZ) / 2;
          const dd = Math.hypot(pos.x - cx, pos.z - cz);
          if (dd > 2.7) return;
          cap = Math.min(cap, lerp(2.15, 9, smoothstep(1.1, 2.7, dd)));
        } else if (c.h > 5) {
          // awning band: about 2.4..4.3 m high, up to ~1.7 m out from shop facades
          if (pos.y < 2.35 || pos.y > 4.4) return;
          const px = clamp(pos.x, c.minX, c.maxX), pz = clamp(pos.z, c.minZ, c.maxZ);
          const dd = Math.hypot(pos.x - px, pos.z - pz);
          if (dd > 0 && dd < 1.75) cap = Math.min(cap, 2.3);
        }
      });
    } catch (e) { /* ignore */ }
    return Math.max(cap, pivotY + 0.05);
  }

  _thinAt(pt) {
    const W = this.G.world;
    if (!W?._cellsAround || !pt) return 0;
    let size = 0, found = false;
    try {
      W._cellsAround(pt.x, pt.z, 0.05, (c) => {
        if (found) return;
        if (pt.x < c.minX - 0.06 || pt.x > c.maxX + 0.06 || pt.z < c.minZ - 0.06 || pt.z > c.maxZ + 0.06 || pt.y > c.h + 0.06) return;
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
    const s = (t / shotLen) % 3;
    const idx = Math.floor(s), f = s - idx;
    const blend = smoothstep(0.82, 1, f);
    this._titleShot(idx, t, down, beach, _desired, _look);
    const pa = _tmp.copy(_desired), la = _pivot.copy(_look);
    if (blend > 0) {
      this._titleShot((idx + 1) % 3, t, down, beach, _desired, _look);
      pa.lerp(_desired, blend); la.lerp(_look, blend);
    }
    // keep a clear line of sight to the target (raise above towers if needed)
    let liftT = 0;
    for (let i = 0; i < 5; i++) {
      _dir.set(pa.x - la.x, pa.y + liftT - la.y, pa.z - la.z);
      const len = _dir.length();
      _dir.multiplyScalar(1 / len);
      const hit = G.world?.raycast?.(la, _dir, len);
      if (!hit || hit.normal?.y > 0.9) break;
      liftT += 40;
    }
    this._titleLift = damp(this._titleLift || 0, liftT, liftT > (this._titleLift || 0) ? 3 : 0.5, dt);
    pa.y += this._titleLift;
    this.position.copy(pa);
    cam.position.copy(pa);
    cam.lookAt(la);
    this.fov = 52;
    this.mode = 'foot';
  }

  _titleShot(i, t, down, beach, pos, look) {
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
    if (Math.abs(cam.fov - this.fov) > 0.01) { cam.fov = this.fov; cam.updateProjectionMatrix(); }
  }
}
