// SOL ROJO, Puerto Palmera. G.intro: the opening film and the guide of the first minutes.
//
// hud._startGame calls start() for a new game; if it returns true, hud skips its own opening.
// While `active` is true: story markers do not trigger, extras do not start, and resuming from pause returns to 'cutscene'.
//
// The film: a phrase on black; a burial beside the hermitage, four people and a car that does not come closer; a light on the top floor of a tower;
// the plane that brings Daniel home over the bay, at sunset; the door of the airport; the title. The first job begins on the same pavement (campaign.js).
// It is one table of shots (SHOTS) on simulated time, so it pauses with the game and ends in the same place at any frame rate. Every shot is filmed in
// the city itself: it places its own people in enter(), moves the lens in update() and takes them away in leave().
// There is one way out, _restore(), used by the last shot, by skipping and by abort().
//
// First minutes (the guide): GUIDE is a list of hints { id, when(), text(), times, ms, wait }. One at a time, only what the player has not done by
// himself, never during a job. Saved in `intro.guide` (list of finished ids); without that field (old saves) there is no guide.
import * as THREE from 'three';
import { clamp, lerp, smoothstep } from './util.js';
import { grave, graveSpot } from './campaign.js';

const START_HOUR = 19.2, SKIP_FROM = 0.6, hyp = Math.hypot, sin = Math.sin, cos = Math.cos, PI = Math.PI;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const ease = (k) => smoothstep(0, 1, clamp(k, 0, 1));
const LIME = '#f6efe0', BRASS = '#e9b44c', RED = '#f2402f', SEA = -0.6;
const _p = V(), _l = V();

const place = (I, k) => I.G.world.places[k], gy = (I, x, z) => I.G.world.groundHeightAt?.(x, z) || 0;
const BYE = [['elenav', 0, 2.2, PI], ['alex', 1.3, 2.6, PI - 0.2], ['marcos', -1.5, 3.1, PI + 0.3], ['consuelo', 2.5, 2.0, PI - 0.6]]; // who came to the burial, around the stone
const WAY = [{ x: 620, y: 150, z: 420 }, { x: 560, y: 96, z: 760 }, { x: 460, y: 58, z: 960 }, { x: 300, y: 26, z: 1000 }, { x: -60, y: 8, z: 1000 }]; // the approach: over the bay, then the runway

// { id, dur, hour: [from, to], say: [[second, who, text, ms]], enter(I, S), update(I, S, t, k, dt), leave(I, S) }
const SHOTS = [
  { id: 'negro', dur: 5.4, hour: [18.6, 18.6], say: [],
    enter(I) { I.G.fade(1, 0); I._phrase('Hay verdades que destruyen vidas.'); }, update(I, S, t) { I._lens(0, 300, 1400, 0, 300, 2000, 50); if (t > 2.7 && !S.a) { S.a = 1; I._phrase('Hay verdades que destruyen vidas.<br>Y mentiras que las destruyen todavía más.'); I._snd('thud', { volume: 0.35, pitch: 0.4 }); } }, leave(I) { I._phrase(null); I.G.fade(0, 1.2); } },
  { id: 'entierro', dur: 9.5, hour: [18.2, 18.35], say: [[1.2, 'Elena', 'No quiso cura. No quiso flores. Quiso que no viniera nadie.', 3800], [5.6, 'Álex', 'Alguien tendría que decírselo a Daniel.', 3200]],
    enter(I, S) { const { x, y, z } = graveSpot(I.G); S.c = { x, y, z }; I._here(x + 16, z + 20); const g = S.grave = S.grave || grave(I.G); g.position.set(x, y, z); I._title('ERMITA DE SAN TELMO', 'Once días antes'); for (const [k, dx, dz, h] of BYE) I._cast(k, x + dx, z + dz, h, 'stand'); },
    update(I, S, t, k) { const c = S.c, e = ease(k); I._lens(c.x + lerp(-4.6, -2.4, e), c.y + lerp(0.7, 1.9, e), c.z + lerp(-3.4, -5.2, e), c.x + 0.2, c.y + 1.2, c.z + 2.2, lerp(44, 36, e)); if (t > 3.6) I._title(null); }, leave(I, S) { I._title(null); I._still(S); } },
  { id: 'coche', dur: 6, hour: [18.4, 18.4], say: [[2.6, '', 'Un coche negro esperó en el camino hasta que se fue el último.', 3300]],
    enter(I, S) { const q = place(I, 'ermita'), G = I.G, r = G.vida?._road?.(q.x, q.z) || { x: q.x + 20, z: q.z + 20, h: 0 }; S.r = r; I._clear(r.x, r.z, 18); const v = G.vehicles.spawn('sedan', r.x, r.z, r.h || 0, { persistent: true, color: '#0b0c0e' }); if (v) { v.locked = true; v.parked = true; v.lightsOn = false; S.cars.push(v); } },
    update(I, S, t, k) { const r = S.r, y = gy(I, r.x, r.z), h = r.h || 0, e = ease(k), a = h + 0.7; I._lens(r.x + sin(a) * lerp(7.5, 5.2, e), y + lerp(1.1, 1.35, e), r.z + cos(a) * lerp(7.5, 5.2, e), r.x, y + 0.75, r.z, lerp(40, 34, e)); }, leave() {} },
  { id: 'torre', dur: 7.5, hour: [20.9, 20.95], say: [[1.0, 'Hombre', 'El hijo ha comprado un billete. Llega mañana.', 2700], [4.0, 'Roberto', 'Entonces que alguien vaya a recogerlo.', 3000]],
    enter(I, S) { const d = I.G.world.doorById('valcarcel') || { ox: -41, oz: -11, heading: 0 }; S.d = d; I._here(d.ox + 30, d.oz + 40); },
    update(I, S, t, k) { const d = S.d, e = ease(k), a = d.heading + 0.5; I._lens(d.ox + sin(a) * lerp(64, 50, e), lerp(5, 16, e), d.oz + cos(a) * lerp(64, 50, e), d.ox, lerp(26, 48, e), d.oz - cos(d.heading) * 8, lerp(52, 46, e)); }, leave() {} },
  { id: 'avion', dur: 11, hour: [18.72, 18.95], say: [[1.6, 'Daniel', 'Me fui con veintiún años y una bolsa. Dije que no volvería.', 3900], [6.6, 'Daniel', 'Lo dije en voz alta, para creérmelo.', 3000]],
    enter(I, S) { const G = I.G; I._here(330, 700); S.v = null; try { const v = G.vehicles.spawn('reactor', WAY[0].x, WAY[0].z, 0, { persistent: true }); if (v) { v.driver = 'script'; v.autopilot = () => {}; S.v = v; S.cars.push(v); } } catch (e) { console.warn('[intro plane]', e); } I._title('PUERTO PALMERA', '2027'); },
    update(I, S, t, k) { if (t > 3.2) I._title(null); const n = WAY.length - 1, f = Math.min(n - 0.001, k * n * 0.94), i = f | 0, u = f - i, a = WAY[Math.max(0, i - 1)], b = WAY[i], c = WAY[i + 1], d = WAY[Math.min(n, i + 2)], cr = (q) => 0.5 * (2 * b[q] + (c[q] - a[q]) * u + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * u * u + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * u * u * u), x = cr('x'), y = cr('y'), z = cr('z'), v = S.v, h = S.px === undefined ? 2.9 : Math.atan2(x - S.px, z - S.pz); if (S.px === undefined || hyp(x - S.px, z - S.pz) > 0.01) { S.h = h; S.px = x; S.pz = z; }
      if (v && !v.removed) { v.position.set(x, y, z); v.y = y; v.velocity.set(0, 0, 0); v.heading = S.h; v.object.position.set(x, y, z); v.object.rotation.set(-0.03, S.h, 0, 'YXZ'); v.object.visible = true; }
      const s = sin(S.h), q = cos(S.h); I._lens(x - s * 17 + q * lerp(14, 20, k), y + lerp(6, 2.5, k), z - q * 17 - s * lerp(14, 20, k), x + s * 16, y + 0.5, z + q * 16, 48, 0.3); }, leave(I, S) { I._title(null); S.px = undefined; } },
  { id: 'llegada', dur: 9, hour: [19.1, 19.2], say: [[0.8, 'Daniel', 'Siete años después, alguien me escribió una sola palabra: «ven».', 4000]],
    enter(I, S) { const d = I.G.world.doorById('terminal'); S.d = d; I._clear(d.ox, d.oz - 10, 16); const x = d.ox + sin(d.heading) * 1.2, z = d.oz + cos(d.heading) * 1.2; I._here(x, z, d.heading, true); S.o = { x, z }; },
    update(I, S, t, k) { const d = S.d, s = sin(d.heading), c = cos(d.heading), g = Math.min(t, 6.4) * 1.05, x = S.o.x + s * g, z = S.o.z + c * g, y = gy(I, x, z); if (t < 6.4) I._stroll(x, y, z, d.heading, 1.4); else I._stop(); const e = ease(k); I._lens(S.o.x + s * lerp(8.6, 11.5, e) + c * lerp(2.4, 1.1, e), y + lerp(1.35, 1.75, e), S.o.z + c * lerp(8.6, 11.5, e) - s * lerp(2.4, 1.1, e), x, y + 1.35, z, lerp(38, 30, e)); }, leave(I) { I._stop(); } },
  { id: 'titulo', dur: 5.4, hour: [18.72, 18.78], say: [],
    enter(I) { I._here(470, 700); I._snd('mission', { volume: 0.5 }); }, update(I, S, t, k) { const e = ease(k); I._lens(430, lerp(20, 30, e), 660, -300, lerp(16, 30, e), lerp(420, 380, e), 46, 0.3); if (t > 0.25 && !S.k) { S.k = 1; I._card(true); } }, leave(I) { I._card(false); I.G.fade(1, 0); } },
];

export class Intro {
  constructor(G) {
    this.G = G; this.ready = true; this.active = false; this.S = null;   // people, cars and flags of the running film
    this.t = 0; this.shot = -1; this.st = 0; this.dt = 0;
    this.cam = { on: false, p: V(), l: V(), fov: 45, near: 0.3 };
    this.guide = null;               // Set of finished hint ids; null = no guide in this game
    this._g = null; this._gT = 0;
  }
  get length() { return SHOTS.reduce((a, s) => a + s.dur, 0); }
  get shotId() { return SHOTS[this.shot]?.id || null; }

  init() {
    const G = this.G, rig = G.cameraRig;
    G.events.on('game:new', () => this.abort());
    G.events.on('game:load', () => this.abort());
    G.events.on('phase', (e) => { if (e?.phase === 'title') { this.abort(); this.guide = null; } });
    rig?.registerMode?.('intro', { when: () => this.cam.on, update: (r) => { const c = this.cam, cam = G.camera; r._nearT = c.near; r.fov = c.fov; r.position.copy(c.p); cam.position.copy(c.p); cam.up.set(0, 1, 0); cam.lookAt(c.l); if (c.roll) cam.rotateZ(c.roll); } });
    if (rig?._modes) { const L = rig._modes, i = L.findIndex((m) => m.id === 'intro'); L.unshift(L.splice(i, 1)[0]); } // before the cameras of cars and aircraft: he is a passenger here
    this._guideEvents();
  }

  // =========================================================================== start, skip, end
  /** Starts the film (phase is already 'playing'). Returns true if it took over. */
  start() {
    const G = this.G, P = G.player;
    if (!this.ready || !P || !G.world?.spawn || G.world.space) return false;
    this.abort();
    this.S = { heading: G.world.spawn.heading || 0, yaw: G.cameraRig.yaw, blocked: !!G.audio?.radioBlocked, people: [], cars: [] };
    this.active = true; this.t = 0; this.shot = -1; this.st = 0; this.guide = null;
    if (G.audio) G.audio.radioBlocked = true;
    try { G.audio?.playTrack?.('sr_memoria', { volume: 0.8 }); this.S.music = true; } catch (e) { /* the film is the same without it */ }
    G.input?.consume?.(); G.setPhase('cutscene'); G.events.emit('intro:start', {}); this._next(); return true;
  }
  /** Ends it now and leaves the game in the normal starting state. Safe to call at any time. */
  abort() { if (this.active) this._finish(false); }
  /** Same as pressing the skip key. */
  skip() { if (this.active) this._finish(true); }

  // loaded: a save has just been read over the running film: only the actors go, the place and the hour are already the right ones
  _finish(play, full = false, loaded = false) {
    const G = this.G; if (!this.active) return;
    this._restore(loaded); this._card(false, true); this._tEl?.remove(); this._tEl = null; this._pEl?.remove(); this._pEl = null;
    this.active = false; this.S = null; this.shot = -1; this.cam.on = false;
    if (!play) { G.fade(0, 0); if (loaded && G.state.phase === 'cutscene') G.setPhase('playing'); return; } // title, load or new game: whoever asked goes on from here
    G.input?.consume?.();                    // the key that skipped it must not also jump
    if (G.state.phase === 'cutscene') G.setPhase('playing');
    G.cameraRig.snapBehind(); G.cameraRig.yaw = this._yaw; G.player.heading = this._heading;
    this.guide = new Set(); this._g = null; this._gn = {}; this._mv = null; this._gT = 0.8;
    // the first job (campaign.js) begins on this event, at the door of the airport, and opens the eyes itself: until then, black
    // missions.js has a curtain of its own: as soon as it is down ours can go up behind it
    G.fade(1, 0); const t0 = performance.now(), look = () => {
      if (this.active) return; const M = G.missions, late = performance.now() - t0;
      if (+(M?._ov?.style.opacity || 0) > 0.9 && M._seq && late > 500 || M?.cut) { G.fade(0, 0); return; }
      if (late > 900 && !M?._seq && !G.deathFlow?.kind && !G.interiors?.busy) { G.fade(0, 0.5); return; }
      if (late < 20000) setTimeout(look, 80); else G.fade(0, 0.5);
    }; setTimeout(look, 80);
    G.events.emit('intro:done', { skipped: !full });
  }

  // back to the state of a new game
  _restore(loaded = false) {
    const G = this.G, S = this.S, P = G.player, sp = G.world.spawn, step = (f) => { try { f(); } catch (e) { console.error('[intro]', e); } };
    this._yaw = S.yaw; this._heading = S.heading;
    step(() => SHOTS[this.shot]?.leave?.(this, S));
    step(() => { this._stop(); P.setPose?.(null); P.setModelVisible?.(true); });
    step(() => { this._still(S); for (const v of S.cars) if (!v.removed) G.vehicles.remove(v); S.cars.length = 0; });
    step(() => { const g = S.grave; if (!g) return; g.removeFromParent(); g.traverse((o) => { o.geometry?.dispose(); for (const m of [].concat(o.material || [])) { m.map?.dispose(); m.dispose(); } }); });
    if (!loaded) { step(() => { P.respawn(sp.x, sp.z); P.deserialize({ x: sp.x, z: sp.z, heading: S.heading, health: 100, armor: 0 }); P.invuln = 0; P._exit = null; }); step(() => G.police?.clear?.(true)); step(() => this._street(sp)); }
    step(() => { G.hud?.clearSubtitles?.(true); G.hud?.help?.(null); });
    step(() => { if (G.audio) { if (S.music) G.audio.stopTrack?.(0.9); G.audio.radioBlocked = S.blocked; } });
    if (!loaded) G.time.hour = START_HOUR;
  }
  _street(sp) {
    const F = this.G.vehicles; let h = F.homeCar;
    if (!h || h.removed || h.wrecked || hyp(h.position.x - sp.x, h.position.z - sp.z) > 14) {
      if (h && !h.removed) F.remove(h);
      F._spawnHomeCar?.(); h = F.homeCar;
      if (h) for (const v of [...F.list]) if (v !== h && !v.persistent && !v.air && hyp(v.position.x - h.position.x, v.position.z - h.position.z) < 5) F.remove(v);
    }
    F._streamParked?.(sp, true); for (let i = 0; i < 8; i++) F._spawnTraffic?.(sp, true);
  }

  // =========================================================================== the sequence
  _next() {
    const S = this.S, old = SHOTS[this.shot]; old?.leave?.(this, S); this.shot++; this.st = 0; S.said = 0; S.a = S.k = 0;
    const s = SHOTS[this.shot]; if (!s) { this._finish(true, true); return; }
    this.G.time.hour = s.hour[0]; this.dt = 0; s.enter(this, S); this._play(0); this.cam.on = true;
  }
  _play(dt) {
    const s = SHOTS[this.shot], S = this.S, k = clamp(this.st / s.dur, 0, 1); this.dt = dt; this.G.time.hour = lerp(s.hour[0], s.hour[1], k);
    while (S.said < s.say.length && this.st >= s.say[S.said][0]) { const [, who, txt, ms] = s.say[S.said++]; this.G.hud?.subtitle?.(who, txt, ms, { priority: 2 }); }
    s.update(this, S, this.st, k, dt);
    const L = this.G.missions?.triggers; if (L) for (const m of L) { m.obj.visible = false; if (m.sign) m.sign.visible = false; } // no job markers in the picture
  }
  update(dt) {
    if (this.active) {
      const G = this.G, I = G.input;
      if (G.state.phase !== 'cutscene') return;
      this.t += dt; this.st += dt;
      if (this.t > SKIP_FROM && (I?.action?.('mission') || I?.action?.('jump') || I?.pressed?.('Space'))) { this._finish(true); return; }
      try { const s = SHOTS[this.shot]; if (this.st >= s.dur) { const over = this.st - s.dur; this._next(); if (this.active) this.st = over; } else this._play(dt); } catch (e) { console.error('[intro shot]', this.shotId, e); this._finish(true); } // never leave the player stuck in a film
      return;
    }
    if (this.guide) this._guideUpdate(dt);
  }

  // =========================================================================== lens, people, sound
  _lens(x, y, z, lx, ly, lz, fov, near = 0.1) { const c = this.cam, t = this.t, a = 0.007 * Math.min(1, hyp(lx - x, lz - z) / 3); c.p.set(x + sin(t * 0.9) * a, y + sin(t * 1.3 + 1) * a * 0.8, z + sin(t * 0.7 + 2) * a); c.l.set(lx + sin(t * 1.1) * a, ly + sin(t * 0.8) * a, lz); c.fov = fov; c.near = near; }
  // the city is drawn around the player: he comes along to every shot, seen or not
  _here(x, z, h = 0, seen = false) { const P = this.G.player; P.teleport(x, Math.max(0, gy(this, x, z)), z, h); P.setModelVisible?.(seen); }
  // he walks by himself; the shot says where he is, his legs believe it
  _stroll(x, y, z, h, v) { const P = this.G.player, S = this.S; if (!S.walk) { S.walk = { update: (dt, p) => { p.velocity.x = sin(S.wh) * S.wv; p.velocity.z = cos(S.wh) * S.wv; p.heading = S.wh; return true; } }; } S.wh = h; S.wv = v; if (P.motion !== S.walk) P.motion = S.walk; P.setModelVisible?.(true); P.position.set(x, y, z); P.velocity.y = 0; P.grounded = true; P.swimming = false; P.supportY = y; P.object.position.copy(P.position); P.object.rotation.y = h; }
  _stop() { const S = this.S, P = this.G.player; if (S?.walk && P.motion === S.walk) { P.motion = null; P.velocity.set(0, 0, 0); } }
  _cast(key, x, z, h, idle) { const G = this.G, p = G.npcs.spawnPed(x, z, { arch: 'casual', look: G.npcs.castLook?.(key) || G.npcs.makeLook('casual'), persistent: true, idle, heading: h, y: gy(this, x, z) }); if (p) { p.controller = (a) => { a.heading = h; }; p.heading = h; this.S.people.push(p); } return p; }
  _still(S) { for (const p of S.people) if (!p.removed) this.G.npcs.remove(p); S.people.length = 0; }
  _clear(x, z, r) { for (const v of [...this.G.vehicles.list]) if (!v.air && !v.homeCar && !v.boat && !this.S.cars.includes(v) && hyp(v.position.x - x, v.position.z - z) < r) this.G.vehicles.remove(v); }
  _snd(id, o) { this.G.audio?.play?.(id, o); }

  // =========================================================================== words on the picture
  _phrase(html) {
    let e = this._pEl; if (!e) { if (!html) return; e = this._pEl = document.createElement('div'); e.style.cssText = `position:fixed;inset:0;z-index:70;pointer-events:none;display:flex;align-items:center;justify-content:center;text-align:center;color:${LIME};font:500 clamp(18px,2.3vw,32px)/1.6 'Barlow Condensed','Arial Narrow',sans-serif;letter-spacing:.04em;opacity:0;transition:opacity .9s ease`; document.body.appendChild(e); void e.offsetWidth; }
    if (html) e.innerHTML = `<p style="margin:0;max-width:26em">${html}</p>`; e.style.opacity = html ? 1 : 0;
  }
  _title(big, small = '') {
    let e = this._tEl; if (!e) { if (!big) return; e = this._tEl = document.createElement('div'); e.id = 'sr-introt'; e.style.cssText = `position:fixed;inset:0;z-index:6;pointer-events:none;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;color:${LIME};opacity:0;transition:opacity .4s ease`; document.body.appendChild(e); }
    if (big) e.innerHTML = `<div style="font-size:clamp(17px,2.5vw,34px)">${this.G.hud?.lettering?.(big) || big}</div><i style="width:clamp(60px,9vw,130px);height:3px;margin:1.9vh 0 1.6vh;background:${RED}"></i><p style="margin:0;font:600 clamp(15px,1.7vw,23px)/1.3 'Barlow Condensed','Arial Narrow',sans-serif;letter-spacing:.05em;color:${BRASS}">${small}</p>`; void e.offsetWidth; e.style.opacity = big ? 1 : 0;
  }
  _card(on, now = false) {
    let e = this._cardEl; if (!e) { if (!on) return; e = this._cardEl = document.createElement('div'); e.id = 'sr-introcard'; document.body.appendChild(e); }
    if (on) { const L = this.G.hud?.lettering, w = (s) => (L ? L.call(this.G.hud, s) : s); e.innerHTML = `<style>#sr-introcard{position:fixed;inset:0;z-index:6;pointer-events:none;opacity:1;transition:opacity .55s ease;color:${LIME}}#sr-introcard .l{position:absolute;left:0;right:0;top:var(--hz);height:max(3px,.5vh);background:${RED};transform:scaleX(0);transform-origin:var(--sx) 50%;animation:srIl .9s cubic-bezier(.6,0,.2,1) forwards}#sr-introcard .n{position:absolute;left:0;right:0;bottom:calc(100% - var(--hz) + 2.2vh);display:flex;justify-content:center;font-size:clamp(46px,min(13vw,23vh),220px);clip-path:inset(-60% -30% 0 -30%)}#sr-introcard .n>div{transform:translateY(112%);animation:srIn .95s .55s cubic-bezier(.16,.8,.24,1) forwards;filter:drop-shadow(0 .03em .14em #0e1b2077)}#sr-introcard .s{position:absolute;left:0;right:0;top:calc(var(--hz) + 3.2vh);text-align:center;font:700 clamp(19px,3.1vw,42px)/1 "Barlow Condensed","Arial Narrow",sans-serif;letter-spacing:.62em;text-indent:.62em;opacity:0;animation:srIs .8s 1.35s ease forwards;text-shadow:0 1px 10px #0e1b20aa}@keyframes srIl{to{transform:scaleX(1)}}@keyframes srIn{to{transform:none}}@keyframes srIs{to{opacity:1}}</style><div class="l"></div><div class="n"><div>${w('SOL ROJO')}</div></div><div class="s">PUERTO PALMERA</div>`;
      const cam = this.G.camera, d = _p.copy(this.cam.l).sub(this.cam.p); d.y = 0; d.normalize().multiplyScalar(4000).add(this.cam.p); d.y = SEA; cam.updateMatrixWorld(); d.project(cam); const hz = clamp((1 - d.y) / 2 * 100, 34, 70), s = this.G.world.sunDir; _l.copy(this.cam.p).addScaledVector(s, 4000).project(cam); e.style.setProperty('--hz', hz.toFixed(2) + '%'); e.style.setProperty('--sx', clamp((_l.x + 1) * 50, 0, 100).toFixed(1) + '%'); this._snd('thud', { volume: 0.8, pitch: 0.45 }); return; }
    e.style.opacity = 0; if (now) { e.remove(); this._cardEl = null; }
  }

  // =========================================================================== first minutes
  serialize() { return this.guide ? { guide: [...this.guide] } : {}; }
  deserialize(o) { if (this.active) this._finish(false, false, true); this.guide = Array.isArray(o?.guide) ? new Set(o.guide.map(String)) : null; this._g = null; this._gn = {}; this._mv = null; this._gT = 4; }
  _guideEvents() {
    const E = this.G.events, on = (n, f) => E.on(n, (e) => { if (this.guide) f(e); }), did = (id) => this._did(id);
    on('interior:enter', (e) => { if (/^safehouse/.test(String(e?.id))) did('piso'); });
    on('interior:use', (e) => { if (/^safehouse/.test(String(e?.space))) did('casa'); });
    on('interior:exit', () => { if (this.guide.has('piso')) did('casa'); });
    on('player:enteredVehicle', (e) => { if (this.G.player?.passenger) return; did('mover'); did('coche'); this._view0 = this.G.cameraRig?.carView; this._st0 = this.G.audio?.stationIndex; this._carT = 0; });
    on('phase', (e) => { if (e?.phase === 'map') { did('mover'); did('mapa'); } });
    on('hood:open', (e) => { const p = this.G.player?.position, q = e?.v?.position; if (p && q && hyp(p.x - q.x, p.z - q.z) < 6) did('capo'); }); on('workshop:open', () => did('taller')); on('gear', (e) => { if (this.G.settings.gearbox === 'manual' && e?.v && e.v === this.G.player?.vehicle) did('marchas'); });
  }
  _did(id) { if (!this.guide || this.guide.has(id)) return; this.guide.add(id); if (this._g?.id === id) { this.G.hud?.unhint?.(this._g.shown); this._g = null; this._gT = 1.6; } }
  _guideUpdate(dt) {
    const G = this.G, P = G.player, M = G.missions, D = this.guide, n = M?.storyIndex | 0;
    if (G.state.phase !== 'playing' || !P?.alive) return;
    if (n > 6 || GUIDE.every((g) => D.has(g.id))) { this.guide = null; if (this._g) G.hud?.unhint?.(this._g.shown); this._g = null; return; }
    if (n > 0 && !D.has('fin')) { D.add('fin'); for (const g of GUIDE) if (!g.later) D.add(g.id); } // after the first job only the bonnet, the gears, the awning and the workshop are left to tell
    if (M.run || M.side || M.cut || M._seq || (G.police?.wanted | 0) > 0) { if (this._g) { G.hud?.unhint?.(this._g.shown); this._g = null; } this._gT = 3; return; }
    // what he does by himself counts, shown or not
    if (!D.has('mover')) { const m = this._mv || (this._mv = { x: P.position.x, z: P.position.z, d: 0 }); m.d += Math.min(1, hyp(P.position.x - m.x, P.position.z - m.z)); m.x = P.position.x; m.z = P.position.z; if (m.d > 5) this._did('mover'); }
    if (P.vehicle && !P.passenger && !P.vehicle.air && !P.vehicle.boat) {
      this._carT = (this._carT || 0) + dt;
      if (this._view0 !== undefined && G.cameraRig.carView !== this._view0) this._did('camara');
      if (this._st0 !== undefined && G.audio && G.audio.stationIndex !== this._st0) this._did('radio');
    }
    if ((this._scan = (this._scan || 0) - dt) <= 0) { this._scan = 0.5; const a = awningNear(this); if (a && this._awn === a && !!a.awnUp !== this._awnUp) this._did('toldo'); this._awn = a; this._awnUp = !!a?.awnUp; }
    this._gT -= dt;
    let g = this._g;
    if (g && !g.def.when(this)) { G.hud?.unhint?.(g.shown); g = this._g = null; this._gT = Math.max(this._gT, 1); }
    if (this._gT > 0) return;
    const def = g?.def || GUIDE.find((q) => !D.has(q.id) && q.when(this)); if (!def) { this._gT = 0.5; return; }
    if (!g) g = this._g = { id: def.id, def, n: this._gn?.[def.id] || 0, shown: '' };
    // each hint is offered a few times, with time to act between them; then it is his business
    if (g.n >= (def.times || 3)) { this._did(def.id); return; }
    const t = def.text(this); if (!G.hud?.hint?.(t, def.ms || 7500, def.id === 'mover' && !g.n)) { this._gT = 0.4; return; }
    g.shown = t; g.n++; (this._gn || (this._gn = {}))[def.id] = g.n; this._gT = (def.ms || 7500) / 1000 + (def.wait || 14);
  }
}

// ------------------------------------------------------------------------------------------------ first minutes, in the order they are offered
// later: still worth telling after the first job
const onFoot = (I) => !I.G.player.vehicle && !I.G.world.space, driving = (I) => { const P = I.G.player; return !!P.vehicle && !P.passenger && !P.vehicle.air && !P.vehicle.boat && (I._carT || 0) > 9; };
const nearTo = (I, p, r) => !!p && hyp(p.x - I.G.player.position.x, p.z - I.G.player.position.z) < r;
const awningNear = (I) => { if (!onFoot(I)) return null; const p = I.G.player.position; for (const v of I.G.vehicles?.list || []) if (v.meta?.awning && hyp(v.position.x - p.x, v.position.z - p.z) < 6 && Math.abs(v.speed) < 0.3) return v; return null; };
const garages = (I) => { const W = I.G.world.places; return ['garage', 'taller2', 'taller3', 'tallerIsla'].some((k) => nearTo(I, W[k], 45)); };
const GUIDE = [
  { id: 'mover', when: onFoot, text: (I) => { const d = I.G.input?.device; return d === 'touch' ? 'Mueve el {joystick} para andar y arrastra por la derecha de la pantalla para mirar. Mantén [CORRER] para correr.' : `Usa [W][A][S][D] para moverte, ${d === 'pad' ? 'el [Stick der.]' : 'el ratón'} para mirar y [Mayús] para correr.`; } },
  { id: 'piso', when: (I) => onFoot(I) && nearTo(I, I.G.world.places.safehouse, 45), times: 2, text: () => 'Tu piso está en {Apartamentos Miramar}. Ponte ante el portal y pulsa [G] para subir.' },
  { id: 'casa', when: (I) => /^safehouse/.test(I.G.world.space?.id || ''), times: 1, ms: 8500, wait: 0, text: () => 'En la {cama} duermes y guardas la partida, y en el {armario} te cambias. Pulsa [G] junto a cada cosa.' },
  { id: 'coche', when: (I) => onFoot(I) && nearTo(I, I.G.vehicles?.homeCar?.position, 60) && !I.G.vehicles.homeCar.wrecked && !I.G.vehicles.homeCar.removed, times: 2, text: () => 'El {Tronador} rojo de la acera era de tu padre, y ahora es tuyo. Acércate y pulsa [F] para conducirlo.' },
  { id: 'capo', later: 1, when: (I) => onFoot(I) && !!I.G.vehicles?.nearHood?.(I.G.player.position), times: 2, wait: 25, text: () => 'Delante de cualquier coche abierto, pulsa [G] para levantar el {capó} y ver qué le pasa. Ciérralo antes de salir.' },
  { id: 'camara', later: 1, when: driving, times: 1, ms: 6500, wait: 4, text: () => 'Pulsa [C] para cambiar de cámara. La última es desde {el asiento del conductor}.' },
  { id: 'radio', later: 1, when: driving, times: 1, ms: 5500, wait: 4, text: () => 'Pulsa [R] para cambiar de {emisora}. Apagada también cuenta: se oye mejor el motor.' },
  { id: 'marchas', later: 1, when: (I) => driving(I) && I.G.tuning?.stats?.(I.G.player.vehicle)?.fuel !== 'electrico' && (I._carT || 0) > 45, times: 1, ms: 7500, wait: 10, text: (I) => (I.G.settings.gearbox === 'manual' ? 'Cambio manual: [X] sube marcha y [Z] la baja. Antes de la {línea roja}, a ser posible.' : 'El coche cambia solo. Si prefieres hacerlo tú, pon el {cambio manual} en Ajustes, Conducción: [X] sube y [Z] baja.') },
  { id: 'mapa', when: (I) => !I.G.world.space && (!I.G.player.vehicle || I.guide.has('radio') && I.guide.has('camara')), times: 2, text: () => 'Pulsa [M] para abrir el {mapa}. Desde ahí puedes marcar un destino en el GPS.' },
  { id: 'historia', when: (I) => !I.G.world.space, times: 3, wait: 40, text: () => 'La siguiente misión empieza en la {M} del mapa. Ve cuando quieras: nadie te mete prisa.' },
  { id: 'toldo', later: 1, when: (I) => !!awningNear(I), times: 1, ms: 7000, text: () => 'Las autocaravanas y la caravana llevan {toldo}. Ponte a su lado y pulsa [G] para sacarlo.' },
  { id: 'taller', later: 1, when: (I) => (I.G.missions?.storyIndex | 0) > 1 && !I.G.world.space && !!I.G.player.vehicle && !I.G.player.passenger && garages(I), times: 2, wait: 30, ms: 8000, text: () => 'Entra con el coche en el {taller}: ahí se arregla, se mejora y se mide en el banco de potencia.' },
];
