// Input (core): keyboard, mouse with pointer lock, gamepad, touch.
// See DESIGN.md "input" for the API.

const ACTIONS = {
  enter: { keys: ['KeyF'], pad: [3] },          // Y
  jump: { keys: ['Space'], pad: [0] },          // A
  sprint: { keys: ['ShiftLeft', 'ShiftRight'], pad: [10] },
  fire: { keys: [], mouse: 'left', pad: [7] },  // RT
  aim: { keys: [], mouse: 'right', pad: [6] },  // LT
  handbrake: { keys: ['Space'], pad: [0] },
  horn: { keys: ['KeyH'], pad: [11] },
  radio: { keys: ['KeyR'], pad: [12] },
  map: { keys: ['KeyM'], pad: [8] },
  pause: { keys: ['Escape', 'KeyP'], pad: [9] },
  camera: { keys: ['KeyC'], pad: [13] },
  weaponNext: { keys: ['KeyE', 'BracketRight'], pad: [5] },
  weaponPrev: { keys: ['KeyQ', 'BracketLeft'], pad: [4] },
  reload: { keys: ['KeyT'], pad: [2] },
  interact: { keys: ['KeyG'], pad: [1] },
  lookBack: { keys: ['KeyV'], pad: [15] },
  accelerate: { keys: ['KeyW', 'ArrowUp'], pad: [] },
  brake: { keys: ['KeyS', 'ArrowDown'], pad: [] },
  mission: { keys: ['Enter', 'NumpadEnter'], pad: [14] }, // D-pad left (A also skips cutscenes)
  gearUp: { keys: ['KeyX'], pad: [] },          // at the wheel only (on foot X swaps the shoulder). Controller: see SHIFT
  gearDown: { keys: ['KeyZ'], pad: [] },
};
// Other names of "use what is in front of you" (G, B, USAR). They are one press: whoever consumes it first (a door, a bonnet, a
// coupling) takes it from the others.
const SAME = { hood: 'interact', tow: 'interact' };
const SHIFT = { gearUp: 5, gearDown: 4 };       // RB / LB, with settings.gearbox 'manual': then they do not change weapons
// Keys the player may move to another place (settings.keys: { usual code: his code }). The change is made as the key arrives, so
// every reader keeps asking for the usual code. Menus, phone and dialogues listen to the page and keep their own keys.
export const BINDABLE = [
  ['KeyW', 'Adelante, acelerar'], ['KeyS', 'Atrás, frenar'], ['KeyA', 'Izquierda'], ['KeyD', 'Derecha'], ['Space', 'Saltar, freno de mano'], ['ShiftLeft', 'Correr'],
  ['KeyF', 'Subir y bajar de un vehículo'], ['KeyG', 'Usar: puertas, capó, enganche'], ['KeyX', 'Subir marcha, cambiar de hombro'], ['KeyZ', 'Bajar marcha'],
  ['KeyC', 'Cámara'], ['KeyV', 'Mirar atrás'], ['KeyH', 'Claxon'], ['KeyR', 'Emisora'], ['KeyT', 'Recargar'], ['KeyE', 'Arma siguiente'], ['KeyQ', 'Arma anterior'], ['KeyM', 'Mapa'], ['KeyP', 'Pausa'],
];
const FIXED = /^(Escape|Enter|NumpadEnter|Tab|Digit\d|Arrow\w+|KeyN|F\d+|Control\w+|Meta\w+|Alt\w+|ContextMenu|CapsLock)$/; // cannot be chosen: other uses, or the browser's own
const KEY_ES = { Space: 'Espacio', ShiftLeft: 'Mayús', ShiftRight: 'Mayús der.', Backspace: 'Retroceso', Delete: 'Supr', Insert: 'Ins', Home: 'Inicio', End: 'Fin', PageUp: 'Re Pág', PageDown: 'Av Pág', Comma: ',', Period: '.', Slash: '-', Minus: "'", Equal: '¡', Semicolon: 'Ñ', Quote: '´', BracketLeft: '`', BracketRight: '+', Backslash: 'Ç', Backquote: 'º', IntlBackslash: '<' };

// At the wheel the triggers are the pedals: shooting from the car is X, and LT does not aim.
const PAD_DRIVING = { fire: [2], aim: [], reload: [] };

// Discrete actions whose presses are buffered: a press that nobody could act on yet (e.g. F in the last frames of a
// cutscene, or Space a moment before landing) stays available for BUFFER_S and fires once, on the first frame a
// consumer reads it. Every reader of that frame sees it (same semantics as a live press), later frames do not.
// Older presses expire, so keys mashed during a long cutscene never fire afterwards.
const BUFFERED = { enter: 1, interact: 1, jump: 1, weaponNext: 1, weaponPrev: 1, mission: 1 };
const BUFFER_S = 0.35;
// sources that are not buffered: Q / LB taps are resolved by combat itself from pressed/released (tap vs hold-wheel)
const NO_BUFFER = { weaponPrev: { keys: ['KeyQ'], pad: [4] } };

export class Input {
  constructor(G) {
    this.G = G;
    this.keys = new Set();
    this.justDown = new Set();
    this.justUp = new Set();
    this.mouse = { dx: 0, dy: 0, wheel: 0, left: false, right: false, leftPressed: false, rightPressed: false, locked: false };
    this._acc = { dx: 0, dy: 0, wheel: 0, lp: false, rp: false };
    // pad: what gameplay reads; null while a shop or another in-game menu is open (G.state.uiOpen), so moving through a list
    // never drives, shoots or changes station. padRaw / padMenu / nav: the same controller for menus, always alive.
    this.pad = null; this.padPrev = [];
    this.padPressed = new Set();
    this.padRaw = null; this.padMenu = new Set();   // button indices pressed this frame
    this.nav = null; this._navDir = null; this._navT = 0; // 'up' | 'down' | 'left' | 'right' this frame (d-pad or left stick, repeats)
    this.device = 'kb';                              // last used: 'kb' | 'pad' | 'touch' (event 'input:device')
    this._touchMs = -1e9;
    this.touch = { active: false, stick: { x: 0, y: 0 }, look: { x: 0, y: 0 }, buttons: new Set(), pressed: new Set() };
    this._touchAccPressed = new Set();
    this._digit = 0; this._digitAcc = 0;
    this.enabled = true;
    this._muted = false; this._stash = null;
    this.lockUnavailable = false;   // pointer lock refused by the browser/sandbox -> unlocked mouse-look fallback
    this._lockFails = 0; this._gestureReq = false; this._swallow = false;
    // press buffer (see BUFFERED): clock in clamped frame seconds (real time at normal frame rates, frame-based
    // when the page crawls, so a buffered press survives at least ~7 rendered frames)
    this._clock = 0; this._frame = 0; this._lastMs = 0;
    this._buf = {};               // name -> { t, used: frame it fired on (-1 = not yet) }
    this._digitBuf = null;        // { d, t, used }
    this._consumed = new Set();   // actions consumed for the rest of this frame (input.consume)
    this._gearPad = new Set();    // gear changes from the controller this frame
    this._readKeys();
  }

  async init() {
    const canvas = this.G.renderer.domElement;
    addEventListener('gamepadconnected', () => this.G.events?.emit?.('input:pad', { on: true }));
    addEventListener('gamepaddisconnected', () => this.G.events?.emit?.('input:pad', { on: false, used: this.device === 'pad' }));
    // capture: menus stop the events they use. Browsers send fake mouse events after a touch: they do not count.
    const seen = (d) => (e) => { if (d === 'kb' && e?.sourceCapabilities?.firesTouchEvents) return; /* the mouse press a browser makes up after a tap, late on a slow phone */ if (d === 'touch') this._touchMs = performance.now(); else if (performance.now() - this._touchMs < 900) return; this._setDevice(d); };
    addEventListener('keydown', seen('kb'), true); addEventListener('mousedown', seen('kb'), true); addEventListener('touchstart', seen('touch'), { capture: true, passive: true });
    addEventListener('keydown', (e) => {
      if (e.target && /INPUT|SELECT|TEXTAREA/.test(e.target.tagName) || this.G.net?.keyTrap?.(e)) return;
      const code = this._from[e.code] || e.code;
      if (!this.keys.has(code)) this.justDown.add(code);
      this.keys.add(code);
      const m = /^Digit([1-6])$/.exec(e.code);
      if (m) this._digitAcc = +m[1];
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault();
    });
    addEventListener('keyup', (e) => { const code = this._from[e.code] || e.code; this.keys.delete(code); this.justUp.add(code); });
    addEventListener('blur', () => { this.keys.clear(); this.mouse.left = this.mouse.right = false; this._swallow = false; });
    canvas.addEventListener('mousedown', (e) => {
      const G = this.G;
      // a click that only (re)captures the mouse must not also shoot / punch
      if (G.state.phase === 'playing' && !this.mouse.locked && !this.touch.active && !G.state.uiOpen) {
        this._gestureReq = true;
        this.lock();
        if (!this.lockUnavailable) { this._swallow = true; return; }
      }
      if (e.button === 0) { this.mouse.left = true; this._acc.lp = true; }
      if (e.button === 2) { this.mouse.right = true; this._acc.rp = true; }
    });
    addEventListener('mouseup', (e) => {
      if (e.button === 0) this.mouse.left = false;
      if (e.button === 2) this.mouse.right = false;
      if (!e.buttons) this._swallow = false;
    });
    addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('mousemove', (e) => {
      const free = this.lockUnavailable && this.G.state.phase === 'playing';
      if (this.mouse.locked || free) { this._acc.dx += e.movementX || 0; this._acc.dy += e.movementY || 0; }
    });
    addEventListener('wheel', (e) => { this._acc.wheel += Math.sign(e.deltaY); }, { passive: true });
    document.addEventListener('pointerlockchange', () => {
      const was = this.mouse.locked;
      this.mouse.locked = document.pointerLockElement === canvas;
      if (this.mouse.locked) { this.lockUnavailable = false; this._lockFails = 0; }
      this._gestureReq = false;
      if (was !== this.mouse.locked) this.G.events?.emit?.('input:lock', { locked: this.mouse.locked });
    });
    document.addEventListener('pointerlockerror', () => this._lockError());
    this._setupTouch();
  }

  // ---- keys chosen by the player
  _readKeys() {
    const K = this.G.settings?.keys || {}; this._from = {};
    for (const usual in K) if (typeof K[usual] === 'string' && K[usual] !== usual) this._from[K[usual]] = usual;
  }
  /** The key on the keyboard that does what `usual` does (its code). */
  keyOf(usual) { return this.G.settings.keys?.[usual] || usual; }
  keyLabel(code) { return KEY_ES[code] || code.replace(/^Key|^Digit/, '').replace(/^Numpad/, 'Num '); }
  /** Puts what `usual` does on the key `code`; the action that was there takes the key that is left free. false = not allowed. */
  bind(usual, code) {
    if (FIXED.test(code) || !BINDABLE.some(([k]) => k === usual)) return false;
    const S = this.G.settings, K = { ...(S.keys || {}) }, old = K[usual] || usual, other = BINDABLE.find(([k]) => k !== usual && (K[k] || k) === code)?.[0];
    K[usual] = code; if (other) K[other] = old;
    for (const k in K) if (K[k] === k) delete K[k];
    S.keys = K; this._readKeys(); this.keys.clear(); this.G.saveSettings?.(); this.G.events?.emit?.('input:keys', {});
    return true;
  }
  resetKeys() { delete this.G.settings.keys; this._readKeys(); this.keys.clear(); this.G.saveSettings?.(); this.G.events?.emit?.('input:keys', {}); }
  /** True while the shoulder buttons of the controller are a gear lever. */
  get shifting() { const v = this.G.player?.vehicle; return !!v && !v.air && !v.boat && !this.G.player.passenger && this.G.settings.gearbox === 'manual'; }

  lock() {
    const c = this.G.renderer.domElement;
    if (!c.requestPointerLock) { this.lockUnavailable = true; return; }
    if (this.mouse.locked) return;
    try {
      const p = c.requestPointerLock();
      if (p && p.catch) p.catch(() => this._lockError());
    } catch (e) { this._lockError(); /* sandbox may refuse */ }
  }
  // only refusals of a click-initiated request count: requests made from the game loop are often refused
  // simply because they are outside a user gesture. Two in a row -> fall back to unlocked mouse-look.
  _lockError() {
    if (!this._gestureReq) return;
    this._gestureReq = false;
    this._swallow = false;
    if (++this._lockFails >= 2) this.lockUnavailable = true;
  }
  unlock() { try { document.exitPointerLock?.(); } catch (e) {} }

  // called first each frame
  update() {
    if (this._muted) this.mute(false);
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const rd = this.G.time?.realDt;
    const fdt = Number.isFinite(rd) && rd > 0 ? rd : (this._lastMs ? (nowMs - this._lastMs) / 1000 : 0);
    this._lastMs = nowMs;
    this._clock += Math.min(0.05, Math.max(0, fdt));
    this._frame++;
    this._consumed.clear();
    const m = this.mouse;
    m.dx = this._acc.dx; m.dy = this._acc.dy; m.wheel = this._acc.wheel;
    m.leftPressed = this._acc.lp; m.rightPressed = this._acc.rp;
    this._acc.dx = this._acc.dy = this._acc.wheel = 0; this._acc.lp = this._acc.rp = false;
    this._digit = this._digitAcc; this._digitAcc = 0;
    this._pressedNow = this.justDown; this.justDown = new Set();
    this._releasedNow = this.justUp; this.justUp = new Set();
    this.touch.pressed = this._touchAccPressed; this._touchAccPressed = new Set();

    // gamepad
    this.padPressed.clear();
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    this.pad = null;
    for (const p of pads) if (p && p.connected) { this.pad = p; break; }
    if (this.pad) {
      const b = this.pad.buttons.map((x) => x.pressed || x.value > 0.5);
      b.forEach((v, i) => { if (v && !this.padPrev[i]) this.padPressed.add(i); });
      this.padPrev = b;
    }
    this.padRaw = this.pad;
    this.padMenu = new Set(this.padPressed);
    this._updateNav();
    if (this.G.state?.uiOpen) { this.pad = null; this.padPressed.clear(); }
    this._gearPad.clear();
    if (this.shifting) for (const k in SHIFT) if (this.padPressed.delete(SHIFT[k])) this._gearPad.add(k);
    this._recordPresses();
    const ctl = this.context();
    if (ctl !== this._ctl) { this._ctl = ctl; document.body.dataset.ctl = ctl; }
  }

  // menu direction from the d-pad or the left stick, with key-like repeat
  _updateNav() {
    const p = this.padRaw;
    this.nav = null;
    if (!p) { this._navDir = null; return; }
    const on = (i) => !!p.buttons[i]?.pressed, x = p.axes?.[0] || 0, y = p.axes?.[1] || 0;
    let d = on(12) ? 'up' : on(13) ? 'down' : on(14) ? 'left' : on(15) ? 'right' : null;
    // hysteresis: a stick resting near the threshold must not chatter
    const th = this._navDir ? 0.4 : 0.6;
    if (!d && Math.max(Math.abs(x), Math.abs(y)) > th) d = Math.abs(y) >= Math.abs(x) ? (y < 0 ? 'up' : 'down') : (x < 0 ? 'left' : 'right');
    if (d !== this._navDir) { this._navDir = d; this._navT = this._clock + 0.38; this.nav = d; }
    else if (d && this._clock >= this._navT) { this._navT = this._clock + 0.11; this.nav = d; }
    if (this.padPressed.size || d || Math.hypot(p.axes?.[2] || 0, p.axes?.[3] || 0) > 0.5) this._setDevice('pad');
  }
  _setDevice(d) {
    if (d === this.device) return;
    this.device = d;
    document.body.dataset.dev = d;
    this.G.events?.emit?.('input:device', { device: d });
  }
  // short controller vibration: k 0..1. Only when the controller is the device in use and the setting is on.
  rumble(k = 0.5, ms = 160) {
    if (this.device !== 'pad' || this.G.settings.rumble === false) return;
    try { this.padRaw?.vibrationActuator?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: Math.min(1, k), weakMagnitude: Math.min(1, k * 0.7) })?.catch?.(() => {}); } catch (e) { /* unsupported */ }
  }

  // store this frame's discrete presses in the buffer (keyboard, gamepad, touch buttons, digit slots)
  _recordPresses() {
    const driving = !!this.G.player?.vehicle;
    for (const name in BUFFERED) {
      // Space / A is the handbrake while driving: a handbrake tap must not turn into a jump right after getting out
      if (name === 'jump' && driving) continue;
      const a = ACTIONS[name], ex = NO_BUFFER[name];
      let hit = a.keys.some((k) => this._pressedNow.has(k) && !(ex?.keys?.includes(k)));
      if (!hit && a.pad) hit = a.pad.some((i) => this.padPressed.has(i) && !(ex?.pad?.includes(i)));
      if (!hit) hit = this.touch.pressed.has(name);
      if (hit) this._buf[name] = { t: this._clock, used: -1 };
    }
    if (this._digit) this._digitBuf = { d: this._digit, t: this._clock, used: -1 };
  }
  // a buffered press is live if it is fresh and has not fired on an earlier frame
  _takeBuffered(e) {
    if (!e || this._muted) return false;
    if (e.used === this._frame) return true;
    if (e.used !== -1 || this._clock - e.t > BUFFER_S + 1e-6) return false;
    e.used = this._frame;
    return true;
  }
  // Drop pending (buffered) presses of the given actions and ignore them for the rest of this frame, e.g. the key
  // that skipped a cutscene must not also jump / skip again once control returns. No names = every action.
  consume(...names) {
    if (!names.length) names = Object.keys(ACTIONS);
    for (let n of names) {
      n = SAME[n] || n;
      this._consumed.add(n);
      const e = this._buf[n];
      if (e) e.used = -2;
    }
    if (names.includes('weaponNext') || names.length === Object.keys(ACTIONS).length) this._digitBuf = null;
  }
  // forget every buffered press (keeps this frame's live presses)
  clearBuffer() { this._buf = {}; this._digitBuf = null; }

  // Must be called at end of frame by main (no-op kept for API symmetry)
  endFrame() {}

  // While muted, edge-triggered input (pressed/released/action, wheel, mouse deltas, digit) reads as empty.
  // main.js mutes it for the extra sim sub-steps of a frame so a press is seen exactly once by the sim, and
  // unmutes it before camera/hud/audio run so those still see this frame's presses and mouse-look.
  mute(on) {
    on = !!on;
    if (on === this._muted) return;
    const m = this.mouse;
    if (on) {
      this._stash = { dx: m.dx, dy: m.dy, wheel: m.wheel, lp: m.leftPressed, rp: m.rightPressed, digit: this._digit, tp: this.touch.pressed, pp: new Set(this.padPressed) };
      m.dx = m.dy = m.wheel = 0; m.leftPressed = m.rightPressed = false; this._digit = 0;
      this.touch.pressed = new Set(); this.padPressed.clear();
    } else if (this._stash) {
      const S = this._stash;
      m.dx = S.dx; m.dy = S.dy; m.wheel = S.wheel; m.leftPressed = S.lp; m.rightPressed = S.rp; this._digit = S.digit;
      this.touch.pressed = S.tp; this.padPressed.clear(); for (const i of S.pp) this.padPressed.add(i);
      this._stash = null;
    }
    this._muted = on;
  }

  get actions() { return ACTIONS; }   // names that exist (vehicles.js asks before using a new one)
  down(code) { return this.keys.has(code); }
  pressed(code) { return !this._muted && !!this._pressedNow?.has(code); }
  released(code) { return !this._muted && !!this._releasedNow?.has(code); }

  _padOf(name) { return (this.G.player?.vehicle && PAD_DRIVING[name]) || ACTIONS[name].pad; }
  _padAxis(i) { const v = this.pad?.axes?.[i] || 0; return Math.abs(v) < 0.15 ? 0 : v; }
  _padBtn(i) { if ((i === 4 || i === 5) && this.shifting) return false; return !!this.pad?.buttons?.[i]?.pressed || (this.pad?.buttons?.[i]?.value || 0) > 0.5; }

  axis() {
    let x = 0, y = 0;
    if (this.down('KeyW') || this.down('ArrowUp')) y += 1;
    if (this.down('KeyS') || this.down('ArrowDown')) y -= 1;
    if (this.down('KeyD') || this.down('ArrowRight')) x += 1;
    if (this.down('KeyA') || this.down('ArrowLeft')) x -= 1;
    if (this.pad) { x += this._padAxis(0); y -= this._padAxis(1); }
    if (this.touch.active) { x += this.touch.stick.x; y += this.touch.stick.y; }
    const len = Math.hypot(x, y);
    if (len > 1) { x /= len; y /= len; }
    return { x, y };
  }

  look() {
    const s = this.G.settings.mouseSens || 1;
    let x = this.mouse.dx * 0.0025 * s, y = this.mouse.dy * 0.0025 * s;
    if (this.pad) { x += this._padAxis(2) * 0.05 * s; y += this._padAxis(3) * 0.05 * s; }
    if (this.touch.active) { x += this.touch.look.x; y += this.touch.look.y; this.touch.look.x = this.touch.look.y = 0; }
    if (this.G.settings.invertY) y = -y;
    return { x, y };
  }

  action(name) {
    name = SAME[name] || name;
    const a = ACTIONS[name];
    if (!a) return false;
    if (SHIFT[name]) { if (this._muted || this.context() !== 'car') return false; if (this._gearPad.has(name)) return true; }
    if (this._consumed.has(name)) return false;
    if (BUFFERED[name] && !this._muted) {
      const e = this._buf[name];
      if (this._takeBuffered(e)) return true;   // covers this frame's live presses too (recorded in update)
    }
    if (a.keys.some((k) => this.pressed(k))) return true;
    if (a.mouse === 'left' && this.mouse.leftPressed) return true;
    if (a.mouse === 'right' && this.mouse.rightPressed) return true;
    if (this._padOf(name)?.some((i) => this.padPressed.has(i))) return true;
    // contextual: A also skips a cutscene on a controller
    if (name === 'mission' && this.G.state.phase === 'cutscene' && this.padPressed.has(0)) return true;
    if (name === 'weaponNext' && this.mouse.wheel > 0) return true;
    if (name === 'weaponPrev' && this.mouse.wheel < 0) return true;
    if (this.touch.pressed.has(name)) return true;
    return false;
  }

  held(name) {
    name = SAME[name] || name;
    const a = ACTIONS[name];
    if (!a) return false;
    if (this._swallow && a.mouse) return false;
    if (a.keys.some((k) => this.down(k))) return true;
    if (a.mouse === 'left' && this.mouse.left) return true;
    if (a.mouse === 'right' && this.mouse.right) return true;
    if (this._padOf(name)?.some((i) => this._padBtn(i))) return true;
    if (name === 'accelerate' && this.pad && (this.pad.buttons[7]?.value || 0) > 0.2) return true;
    if (name === 'brake' && this.pad && (this.pad.buttons[6]?.value || 0) > 0.2) return true;
    if (name === 'accelerate' && this.touch.active && this.touch.stick.y > 0.3) return true;
    if (name === 'brake' && this.touch.active && this.touch.stick.y < -0.3) return true;
    if (this.touch.buttons.has(name)) return true;
    return false;
  }

  // analog throttle/steer for vehicles: {throttle:-1..1, steer:-1..1}
  drive() {
    let throttle = 0, steer = 0;
    if (this.held('accelerate')) throttle += 1;
    if (this.held('brake')) throttle -= 1;
    if (this.down('KeyA') || this.down('ArrowLeft')) steer -= 1;
    if (this.down('KeyD') || this.down('ArrowRight')) steer += 1;
    if (this.pad) {
      const rt = this.pad.buttons[7]?.value || 0, lt = this.pad.buttons[6]?.value || 0;
      if (rt || lt) throttle = rt - lt;
      steer += this._padAxis(0);
    }
    if (this.touch.active) steer += this.touch.stick.x;
    return { throttle: Math.max(-1, Math.min(1, throttle)), steer: Math.max(-1, Math.min(1, steer)) };
  }

  // Flight controls for aircraft and parachute (raw keys: the car aliases of the arrows and the weapon keys Q / E do not
  // apply here). pitch +1 = nose up, roll +1 = right, yaw +1 = right, power +1 = up / more, all -1..1. See DESIGN-V2.md, 8.
  fly() {
    const o = this._fly || (this._fly = { pitch: 0, roll: 0, yaw: 0, power: 0 });
    let p = 0, r = 0, y = 0, w = 0;
    if (this.down('KeyS') || this.down('ArrowDown')) p += 1;
    if (this.down('KeyW') || this.down('ArrowUp')) p -= 1;
    if (this.down('KeyD') || this.down('ArrowRight')) r += 1;
    if (this.down('KeyA') || this.down('ArrowLeft')) r -= 1;
    if (this.down('KeyE')) y += 1;
    if (this.down('KeyQ')) y -= 1;
    if (this.down('Space')) w += 1;
    if (this.down('ShiftLeft') || this.down('ShiftRight') || this.down('KeyZ')) w -= 1; // Z: tapping Shift opens Sticky Keys on Windows
    if (this.pad) {
      p += this._padAxis(1); r += this._padAxis(0);
      if (this._padBtn(5)) y += 1;
      if (this._padBtn(4)) y -= 1;
      w += (this.pad.buttons[7]?.value || 0) - (this.pad.buttons[6]?.value || 0);
    }
    if (this.touch.active) {
      const T = this.touch, B = T.buttons;
      p -= T.stick.y; r += T.stick.x;
      if (B.has('yawR')) y += 1;
      if (B.has('yawL')) y -= 1;
      if (B.has('up')) w += 1;
      if (B.has('down')) w -= 1;
    }
    if (this.G.settings.invertFly) p = -p;
    const c = (v) => Math.max(-1, Math.min(1, v));
    o.pitch = c(p); o.roll = c(r); o.yaw = c(y); o.power = c(w);
    return o;
  }
  // what the player is controlling: 'foot' | 'car' | 'plane' | 'heli' | 'chute' | 'ride' (passenger) (body[data-ctl]: touch button sets, HUD hints)
  context() {
    const P = this.G.player, v = P?.vehicle;
    if (P?.passenger) return 'ride';
    if (v) return v.air ? (v.air.kind === 'heli' ? 'heli' : 'plane') : 'car';
    return P?.motion?.kind === 'chute' ? 'chute' : 'foot';
  }

  weaponSlot() {
    if (this._muted) return 0;
    const b = this._digitBuf;
    if (b && this._takeBuffered(b)) return b.d;
    return this._digit;
  }

  // Feed a one-shot press of a named action, as if its touch button was tapped (used by on-screen UI such as the
  // HUD's "tap to skip" / "tap here" prompts). It is seen on the next frame, like any other press.
  touchPress(name) {
    name = SAME[name] || name;
    if (!ACTIONS[name]) return;
    this._touchAccPressed.add(name);
  }

  _setupTouch() {
    const isTouch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
    if (!isTouch) return;
    const root = document.getElementById('touch');
    if (!root) return;
    root.hidden = false;
    const top = document.getElementById('touch-top');
    if (top) top.hidden = false;
    this.touch.active = true;
    this._setDevice('touch');
    const stick = root.querySelector('.stick'), knob = root.querySelector('.knob');
    let stickId = null, lookId = null, lx = 0, ly = 0;
    const center = () => { const r = stick.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, r: r.width / 2 }; };
    stick.addEventListener('touchstart', (e) => { stickId = e.changedTouches[0].identifier; e.preventDefault(); }, { passive: false });
    addEventListener('touchmove', (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier === stickId) {
          const c = center();
          let dx = (t.clientX - c.x) / c.r, dy = (t.clientY - c.y) / c.r;
          const l = Math.hypot(dx, dy); if (l > 1) { dx /= l; dy /= l; }
          this.touch.stick.x = dx; this.touch.stick.y = -dy;
          knob.style.transform = `translate(${dx * 38}px, ${dy * 38}px)`;
        } else if (t.identifier === lookId) {
          this.touch.look.x += (t.clientX - lx) * 0.006; this.touch.look.y += (t.clientY - ly) * 0.006;
          lx = t.clientX; ly = t.clientY;
        }
      }
    }, { passive: true });
    const end = (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier === stickId) { stickId = null; this.touch.stick.x = this.touch.stick.y = 0; knob.style.transform = ''; }
        if (t.identifier === lookId) lookId = null;
      }
    };
    addEventListener('touchend', end); addEventListener('touchcancel', end);
    this.G.renderer.domElement.addEventListener('touchstart', (e) => {
      const t = e.changedTouches[0];
      if (lookId === null && t.clientX > innerWidth * 0.35) { lookId = t.identifier; lx = t.clientX; ly = t.clientY; }
    }, { passive: true });
    const btns = [...root.querySelectorAll('[data-act]'), ...(top ? top.querySelectorAll('[data-act]') : [])];
    for (const b of btns) {
      const act = b.dataset.act;
      b.addEventListener('touchstart', (e) => { e.preventDefault(); this.touch.buttons.add(act); this._touchAccPressed.add(act); b.classList.add('on'); }, { passive: false });
      const up = (e) => { e.preventDefault(); this.touch.buttons.delete(act); b.classList.remove('on'); };
      b.addEventListener('touchend', up, { passive: false }); b.addEventListener('touchcancel', up, { passive: false });
    }
  }
}
