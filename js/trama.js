// SOL ROJO, Puerto Palmera. The tools of the campaign (campaign.js): a job is a list of steps, and every step is an object
//   { cp?: name of a checkpoint, home?: spot for a retry, car?: type given on a retry, obj?: text | (S) => text, target?, chat?: [[sec, lines]],
//     enter?(S), tick(S, dt) -> true when it is over, leave?(S) }
// The factories below make the usual ones: reach, meet, search, show, ask, tail, escape, fight, sneak, tune, code, photo.
// All of it stands on the toolbox of missions.js (M): whatever a job leaves behind is cleared by M._cleanupRun and S.end().
import * as THREE from 'three';
import { clamp, damp, wrapAngle } from './util.js';
import { streets, rail, letGo } from './story2.js';

const hyp = Math.hypot, V3 = (x, y, z) => new THREE.Vector3(x, y, z);
export const NAMES = { D: 'Daniel', E: 'Elena', A: 'Álex', L: 'Lucía', R: 'Roberto', M: 'Marcos', J: 'Javier', B: 'Balta', C: 'Consuelo', X: 'Vigilante', T: 'Desconocido' };
const KEY = { E: 'elenav', A: 'alex', L: 'lucia', R: 'roberto', M: 'marcos', J: 'javier', B: 'balta', C: 'consuelo' };
/** ['D', 'text'] -> ['Daniel', 'text'] */
export const say = (L) => L.map((l) => [NAMES[l[0]] ?? l[0], ...l.slice(1)]);
const val = (f, S) => (typeof f === 'function' ? f(S) : f);

// ---------------------------------------------------------------------------------------------- panels over the picture
const CSS = `#sr-pan{position:fixed;inset:0;z-index:8;display:flex;align-items:center;justify-content:center;background:radial-gradient(ellipse at center,rgba(6,9,12,.55),rgba(6,9,12,.9));font-family:Barlow,"Barlow Condensed",Arial,sans-serif;color:#efe9dd;user-select:none;-webkit-user-select:none;animation:srPan .35s ease}
@keyframes srPan{from{opacity:0}}#sr-pan.hid{visibility:hidden}#sr-pan .in{max-width:min(880px,94vw);max-height:90vh;display:flex;flex-direction:column;align-items:center;gap:14px}
#sr-pan .hoja{background:linear-gradient(160deg,#efe7d4,#dfd3b8);color:#2a241c;padding:clamp(16px,3.4vh,38px) clamp(18px,3.4vw,46px);width:min(620px,86vw);max-height:70vh;overflow:auto;box-shadow:0 24px 70px #000c;transform:rotate(-.6deg);font:500 clamp(15px,1.5vw,18px)/1.5 Georgia,"Times New Roman",serif;white-space:pre-line}
#sr-pan .hoja.mano{font:italic 500 clamp(17px,1.9vw,22px)/1.55 "Segoe Script","Bradley Hand","Comic Sans MS",cursive;color:#1d2b45}#sr-pan .hoja h3{margin:0 0 12px;font:700 clamp(17px,1.8vw,22px)/1.15 "Barlow Condensed",Arial,sans-serif;letter-spacing:.1em;text-transform:uppercase;border-bottom:2px solid #2a241c55;padding-bottom:8px}
#sr-pan .hoja mark{background:#e9b44c88;color:inherit;padding:0 3px}#sr-pan .hoja s{background:#1b1814;color:#1b1814;text-decoration:none}
#sr-pan .foto{background:#f6f0e2;padding:12px 12px 14px;box-shadow:0 24px 70px #000c;transform:rotate(1deg);color:#2a241c;text-align:center;font:italic 500 17px/1.3 Georgia,serif}#sr-pan .foto canvas{display:block;width:min(680px,80vw,96vh);height:auto;background:#1a1613;margin-bottom:9px}
#sr-pan .pie{font:600 17px/1.2 "Barlow Condensed",Arial,sans-serif;letter-spacing:.04em;color:#efe9dd}#sr-pan .pie b{color:#e9b44c}#sr-pan button{cursor:pointer;border:1px solid #e9b44c88;background:#0e1b20ee;color:#fff;border-radius:8px;min-width:54px;min-height:50px;font:700 24px/1 "Barlow Condensed",Arial,sans-serif}#sr-pan button.on,#sr-pan button:hover{border-color:#e9b44c;background:#1c343c}
#sr-pan .num{display:flex;gap:10px}#sr-pan .num div{width:clamp(38px,6vw,58px);text-align:center;font:400 clamp(34px,5vw,52px)/1.2 Anton,Impact,sans-serif;background:#0b1417;border:1px solid #ffffff22;border-radius:8px}#sr-pan .num div.on{border-color:#e9b44c;color:#e9b44c}
#sr-visor{position:fixed;inset:0;z-index:5;pointer-events:none}#sr-visor:before{content:"";position:absolute;left:50%;top:50%;width:min(46vw,70vh);height:min(31vw,47vh);transform:translate(-50%,-50%);border:2px solid #fff9;box-shadow:0 0 0 200vmax #0007}#sr-visor.ok:before{border-color:#3ddc84}#sr-visor p{position:absolute;left:0;right:0;top:calc(50% + min(16vw,24vh) + 14px);margin:0;text-align:center;color:#fff;font:600 19px/1.2 "Barlow Condensed",Arial,sans-serif;text-shadow:0 1px 6px #000}
body.sr-panel #sr-obj,body.sr-panel #sr-radar,body.sr-panel #sr-help,body.sr-panel #sr-prompt,body.sr-panel #sr-purse,body.sr-panel #sr-loc,body.sr-panel #sr-weapon,body.sr-panel #touch{visibility:hidden}`;
/** One panel at a time. build(el) fills it; key(code) answers the keyboard, d-pad and stick ('left', 'right', 'up', 'down', 'ok', digits). */
export class Panel {
  constructor(G, html, key, o = {}) {
    Panel.now?.close(); Panel.now = this; this.G = G; this.key = key; this.t = 0; this.o = o; if (!document.getElementById('sr-pan-css')) { const s = document.createElement('style'); s.id = 'sr-pan-css'; s.textContent = CSS; document.head.append(s); }
    const el = this.el = document.createElement('div'); el.id = 'sr-pan'; el.innerHTML = `<div class="in">${html}</div>`; document.body.append(el); document.body.classList.add('sr-panel');
    this.on = (e) => { if (G.state.phase !== 'playing') return; const k = e.code; if (k === 'Escape' || k === 'KeyP') return; e.preventDefault(); e.stopImmediatePropagation(); if (e.repeat && !/Arrow|Key[AD]/.test(k)) return; const d = /^(Digit|Numpad)(\d)$/.exec(k); this.hit(d ? d[2] : { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', Enter: 'ok', NumpadEnter: 'ok', Space: 'ok', KeyG: 'ok', KeyF: 'ok' }[k]); };
    addEventListener('keydown', this.on, true); el.addEventListener('pointerdown', (e) => { e.stopPropagation(); const b = e.target.closest('[data-k]'); if (b) { e.preventDefault(); this.hit(b.dataset.k); } else if (o.tap) this.hit('ok'); });
    G.state.uiOpen = true; G.input?.unlock?.(); G.input?.clearBuffer?.();
  }
  hit(k) { if (!k || this.t < 0.35 || Panel.now !== this) return; try { this.key(k, this); } catch (e) { console.error('[panel]', e); this.close(); } }
  update(dt) {
    const G = this.G, play = G.state.phase === 'playing'; this.el.classList.toggle('hid', !play); if (!play) return; G.state.uiOpen = true; this.t += dt; const In = G.input, B = In?.padMenu;
    if (B && this.pf !== In._frame) { this.pf = In._frame; if (B.has(0) || B.has(1)) this.hit('ok'); else if (B.has(14)) this.hit('left'); else if (B.has(15)) this.hit('right'); else if (B.has(12)) this.hit('up'); else if (B.has(13)) this.hit('down'); } this.o.tick?.(dt, this);
  }
  close() { if (Panel.now !== this) return; Panel.now = null; removeEventListener('keydown', this.on, true); this.el.remove(); document.body.classList.remove('sr-panel'); this.G.state.uiOpen = false; this.G.input?.clearBuffer?.(); if (this.G.state.phase === 'playing') this.G.input?.lock?.(); }
}
const esc = (t) => String(t).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]).replace(/\*([^*]+)\*/g, '<mark>$1</mark>').replace(/#([^#]+)#/g, '<s>$1</s>');
const pie = (G) => `<div class="pie">${G.input?.device === 'touch' ? '<button data-k="ok">Guardar</button>' : G.input?.device === 'pad' ? '<b>A</b> guardar' : '<b>G</b> guardar'}</div>`;
/** A piece of evidence in the hand. e = { title, text, hand?, photo?: canvas, foot? } */
export const evidence = (G, e, then) => { const P = new Panel(G, (e.photo ? `<div class="foto">${esc(e.foot || '')}</div>` : `<div class="hoja ${e.hand ? 'mano' : ''}">${e.hand ? '' : `<h3>${esc(e.title)}</h3>`}${esc(e.text)}</div>`) + pie(G), (k, p) => { if (k === 'ok') { p.close(); then?.(); } }); if (e.photo) P.el.querySelector('.foto').prepend(e.photo); G.audio?.play?.('ui', { volume: 0.5, pitch: 0.7 }); return P; };

// ---------------------------------------------------------------------------------------------- pictures taken inside the world
/** Draws what a lens sees into a canvas, with the same pass as the game. tone: 'vieja' (faded print), 'bn'. */
export const shot = (G, from, look, fov, o = {}) => {
  const cam = G.camera, r = G.renderer, W = 720, H = 480, cv = document.createElement('canvas'); cv.width = W; cv.height = H; const c = cv.getContext('2d'), p = cam.position.clone(), q = cam.quaternion.clone(), f = cam.fov, n = cam.near, fx = G.missions.fx.root, on = fx.visible, me = G.player.object, mv = me?.visible; let pts = [];
  try {
    fx.visible = false; if (me && !o.hero) me.visible = false; cam.position.copy(from); cam.lookAt(look); cam.fov = fov; cam.near = 0.4; cam.updateProjectionMatrix(); cam.updateMatrixWorld(true); if (G.post?.render) G.post.render(); else r.render(G.scene, cam);
    const s = r.domElement, k = Math.min(s.width / W, s.height / H), w = W * k, h = H * k; c.drawImage(s, (s.width - w) / 2, (s.height - h) / 2, w, h, 0, 0, W, H); const ax = (s.width / 2) / (w / 2), ay = (s.height / 2) / (h / 2);
    pts = (o.points || []).map((v) => { const u = v.clone().project(cam); return { x: W / 2 + u.x * ax * W / 2, y: H / 2 - u.y * ay * H / 2 }; });
  } catch (e) { console.warn('[foto]', e?.message || e); } finally { fx.visible = on; if (me) me.visible = mv; cam.position.copy(p); cam.quaternion.copy(q); cam.fov = f; cam.near = n; cam.updateProjectionMatrix(); cam.updateMatrixWorld(true); }
  if (o.tone) {
    c.globalCompositeOperation = 'saturation'; c.fillStyle = o.tone === 'bn' ? '#888' : 'rgba(120,120,120,.62)'; c.fillRect(0, 0, W, H); c.globalCompositeOperation = 'soft-light'; c.fillStyle = '#e0a860'; c.fillRect(0, 0, W, H); c.globalCompositeOperation = 'source-over'; c.fillStyle = 'rgba(230,200,150,.13)'; c.fillRect(0, 0, W, H);
    const g = c.createRadialGradient(W / 2, H / 2, H * 0.4, W / 2, H / 2, H * 0.95); g.addColorStop(0, 'rgba(30,16,6,0)'); g.addColorStop(1, 'rgba(30,16,6,.62)'); c.fillStyle = g; c.fillRect(0, 0, W, H); let s = 7; const R = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 260; i++) { c.fillStyle = `rgba(${R() < 0.5 ? '255,245,220' : '40,24,10'},${R() * 0.22})`; c.fillRect(R() * W, R() * H, 1 + R() * 2, 1 + R() * 2); } c.strokeStyle = 'rgba(255,244,220,.28)'; c.lineWidth = 1.2; for (const x of [0.31, 0.72]) { c.beginPath(); c.moveTo(W * x, 0); c.lineTo(W * (x + 0.02), H); c.stroke(); }
  }
  if (o.burn && pts[o.burn - 1]) { const q = pts[o.burn - 1], g = c.createRadialGradient(q.x, q.y, 6, q.x, q.y, 44); g.addColorStop(0, '#120a05'); g.addColorStop(0.55, '#2a160a'); g.addColorStop(0.8, 'rgba(110,60,20,.75)'); g.addColorStop(1, 'rgba(150,90,40,0)'); c.fillStyle = g; c.beginPath(); c.arc(q.x, q.y, 46, 0, 7); c.fill(); }
  if (o.date) { c.font = '600 26px "Courier New",monospace'; c.textAlign = 'right'; c.fillStyle = '#ff9a3c'; c.shadowColor = '#ff5a1a'; c.shadowBlur = 6; c.fillText(o.date, W - 24, H - 22); c.shadowBlur = 0; }
  cv.pts = pts; return cv;
};

// ---------------------------------------------------------------------------------------------- the state of one job
const SEG = (armed) => ({ kind: 'gang', arch: 'guard', weapon: armed, health: 90, armor: 0 });
export class Job {
  constructor(M, run, J) { this.M = M; this.G = M.G; this.run = run; this.J = J; this.ped = {}; this.veh = {}; this.t = 0; this.i = -1; this.mem = { ...(run.from?.data || {}) }; this.peds = []; this.over = false; this.F = M.G.vida?.flags || {}; run.S = this; }
  // ---- places
  /** Outdoor place on dry free ground near (x, z). */
  at(x, z, r = 24, room = 0.9) { const G = this.G, W = G.world, M = this.M, s = M._findSpot(x, z, (a, b) => !W.isWater?.(a, b) && M._free(a, b, room), r, 1); return { x: s.x, z: s.z, y: this.y(s.x, s.z), heading: 0 }; }
  y(x, z) { const W = this.G.world, y = W.groundHeightAt?.(x, z); return Number.isFinite(y) ? y : 0; }
  place(k) { const P = this.G.world.places[k]; return P ? this.at(P.x, P.z) : null; }
  road(x, z) { const r = this.G.vida?._road?.(x, z) || this.M._roadNear(x, z, 80); return { x: r.x, z: r.z, heading: r.h ?? r.heading ?? 0, y: this.y(r.x, r.z) }; }
  /** Inside a building, local coordinates of its plan. Once he is there it moves to free floor if something stands on it. */
  inn(door, x, z, h = 0) { const s = this.G.interiors.spot(door, x, z, h); if (s) s.inn = 1; return s; }
  fix(s) { const W = this.G.world; if (!s?.inn || s.fixed || W.space?.id !== s.space) return s; s.fixed = 1; if (!W.collideAt(s.x, s.z, 0.34, s.y)?.hit) return s; for (let r = 0.4; r < 4; r += 0.4) for (let a = 0; a < 6.28; a += 0.5) { const x = s.x + Math.cos(a) * r, z = s.z + Math.sin(a) * r, b = W.space.bounds; if (b && (x < b[0] + 0.5 || x > b[1] - 0.5 || z < b[2] + 0.5 || z > b[3] - 0.5)) continue; if (!W.collideAt(x, z, 0.34, s.y)?.hit) { s.x = x; s.z = z; return s; } } return s; }
  here(s, r = 140) { const sp = this.G.world.space?.id || null, p = this.M._ppos(); return s.space ? sp === s.space : !sp && hyp(p.x - s.x, p.z - s.z) < r; }
  // ---- people
  who(k, s, idle = 'stand', o = {}) {
    let p = this.ped[k]; if (p && !p.removed && p.alive) return p; if (!this.here(s, 170)) return null; this.fix(s); const q = this.M._ppos(); p = this.M._spawnPed(s.x, s.z, { kind: 'ped', look: this.M.contactLook(KEY[k] || k) || undefined, y: s.y || 0, idle, heading: s.heading || Math.atan2(q.x - s.x, q.z - s.z), health: 400, ...o }); if (!p) return null; p.invuln = true; p.controller = (a) => { const P = this.G.player.position; a.ai.move = null; a.ai.aim = hyp(P.x - a.position.x, P.z - a.position.z) < 9 ? P : null; }; this.ped[k] = p; this.peds.push(p); return p;
  }
  drop(k) { const p = this.ped[k]; if (p) { this.M._drop(p); delete this.ped[k]; } }
  cast() { const c = {}; for (const k in this.ped) if (this.ped[k] && !this.ped[k].removed && this.ped[k].alive) c[NAMES[k] || k] = this.ped[k]; return c; }
  scene(L, then, o) { const c = this.cast(); this.M._scene(say(L), then, Object.keys(c).length ? c : null, o); }
  say(L) { return this.M._say(say(L)); }
  now(L) { return this.M._sayNow(say(L)); }
  once(k, L) { return this.M._sayOnce(k, say(L)); }
  /** Seats somebody beside him in the car he is driving. */
  ride(k, seat = 0) { const P = this.G.player, v = P.vehicle, p = this.ped[k]; if (!v || !p || p.removed) return false; if (p.seat?.v === v) return true; p.controller = null; return this.G.npcs.seatPed(p, v, seat); }
  off(k) { const p = this.ped[k]; if (p?.seat) this.G.npcs.unseatPed(p); if (p) { p.controller = null; this.M._pose(p, 'stand'); } return p; }
  // ---- cars
  car(key, type, s, o = {}) { const v = this.M._spawnVeh(type, s.x, s.z, s.heading || 0, { locked: false, parked: true, ...o }); if (v) { v.fuel = 80; v.locked = !!o.locked; this.veh[key] = v; } return v; }
  drives() { const v = this.G.player.vehicle; return v && !v.air && !v.boat && !this.G.player.passenger ? v : null; }
  gun() { const B = this.G.combat, w = B?.weapons; if (!w) return; const n = Object.entries(w).reduce((k, [id, q]) => k + (id === 'fist' || id === 'grenade' ? 0 : (q.ammo || 0) + (q.clip || 0)), 0); if (n < 48) { B.give('pistol', 60 - n); B.select('pistol', true); } }
  dark(type, near = 60, far = 120) { const c = this.M._chrome(type, this.M._laneSpot(this.M._ppos(), near, far), { color: '#15181c' }); if (c) { c.arrowY = 3; this.chase.push(c); } return c; }
  chase = [];
  music(id, level = 0.8) { if (this._mus === id) return; this._mus = id; if (id) this.G.audio?.playTrack?.(id, { level, fade: 1.2 }); else this.G.audio?.stopTrack?.(1.5); }
  fail(r) { this.over = true; this.M._failStory(r); }
  // ---- running
  start() {
    const J = this.J, M = this.M, n = this.run.from?.name, i = n ? J.steps.findIndex((s) => s && val(s.cp, this) === n) : -1; if (J.quiet) this.run.quiet = true;
    if (i < 0) { const go = () => this.go(0); J.setup?.(this); if (J.fade) M._fadeTo(() => J.fade(this), { hour: J.hour, title: J.title, sub: J.sub, then: go }); else { if (J.hour !== undefined && !this.hourOk(J.hour)) M._fadeTo(null, { hour: J.hour, then: go }); else go(); } return; }
    const s = J.steps[i]; M._fadeTo(() => { J.setup?.(this); J.restore?.(this, s); const h = val(s.home, this); if (h) { M._goto(h); this.fix(h); } if (s.car) { const q = M._ppos(), r = this.road(q.x, q.z), v = this.car('mine', s.car, r); if (v) M._board(v); } }, { hour: J.hour, then: () => this.go(i) });
  }
  hourOk(h) { const d = Math.abs(wrapAngle((this.G.time.hour - h) / 24 * Math.PI * 2)) * 24 / (Math.PI * 2); return d < 2.2; }
  go(i) {
    const L = this.J.steps; L[this.i]?.leave?.(this); this.M._hideCps(); this.M._hideRings?.(); this.M.target = null; this.M._goldTarget = null; this.M._arrowTargets = null; this.i = i; this.t = 0; this.said = 0; let s = L[i]; if (!s) { this.finish(); return; } this.run.stage = val(s.cp, this) || this.run.stage; this.mem.step = i; if (s.cp) this.M._checkpoint(val(s.cp, this), { ...this.mem }); this.M.objective = '';
    try { s.enter?.(this); } catch (e) { console.error('[campaña]', this.run.def.id, i, e); }
  }
  next() { if (!this.over) this.go(this.i + 1); }
  finish() { if (this.over) return; this.over = true; const J = this.J, L = val(J.pass, this) || []; if (J.end) J.end(this); else this.M._passStory(this.run.def.reward, say(L), undefined); }
  update(dt) {
    if (this.over || this.i < 0) return; const s = this.J.steps[this.i]; if (!s) return; this.t += dt; Panel.now?.update(dt);
    if (s.chat) { const c = s.chat[this.said | 0]; if (c && this.t > c[0] && (!s.drive || this.drives())) { this.said++; this.say(c[1]); } }
    for (const c of this.chase) this.M._tail(c, this.M._vehOk(c)); if (this.J.watch?.(this, dt) || this.over) return; if (s.obj !== undefined) this.M.objective = val(s.obj, this) || ''; if (s.tick?.(this, dt) && !this.over) this.next();
  }
  end() { this.over = true; Panel.now?.close(); visor(this.G, null); if (this._mus) this.G.audio?.stopTrack?.(2); for (const c of this.chase) this.M._tail(c, false); for (const k in this.veh) { const v = this.veh[k]; if (v && !v.removed) { v.noBrakes = false; if (v.autopilot) letGo(v, true); } } this.G.story2?.kit?.clear?.(); for (const p of this.peds) this.M._drop(p); this.J.cleanup?.(this); }
}
export const job = (J) => (M, run) => { const d = typeof J === 'function' ? J(M) : J, S = new Job(M, run, d); return { intro: d.intro ? say(d.intro) : null, start: () => S.start(), update: (dt) => S.update(dt), cleanup: () => S.end() }; };

// ---------------------------------------------------------------------------------------------- the usual steps
/** Get to a place. o: { r, foot, car (needs wheels), stop, with: [keys who must be on board], ...step } */
export const reach = (spot, obj, o = {}) => ({ obj, ...o, tick(S, dt) {
  const s = S._s = val(spot, S), M = S.M, v = S.drives(); S.fix(s); o.each?.(S, dt);
  if (o.car && !v) { S.M.objective = o.need || 'Consigue un {coche}'; const c = S.veh.mine || S.veh.his; if (S.M._vehOk(c)) { M.target = c.position; M._goldTarget = c; } return false; } M._goldTarget = null;
  for (const k of o.with || []) { const p = S.ped[k]; if (p && p.seat?.v !== v && v) { const d = hyp(v.position.x - p.position.x, v.position.z - p.position.z); if (d < 9 && Math.abs(v.speed) < 2) S.ride(k, o.with.indexOf(k)); else { M.objective = `Recoge a {${NAMES[k]}}`; M.target = p.position; return false; } } }
  return M._goal(s, { r: o.r ?? (o.car ? 7 : 2.4), foot: o.foot }) && (!o.stop || Math.abs(v?.speed || 0) < 1.5) && (!o.when || o.when(S));
} });
/** Somebody waits at a place: walk up to them and the conversation starts. who: key or { key: [dx, dz, idle] }. */
export const meet = (who, spot, obj, lines, o = {}) => ({ obj, ...o, tick(S, dt) {
  const s = val(spot, S), L = typeof who === 'string' ? { [who]: [0, 0, o.idle || 'stand'] } : who; if (S._talk === S.i) return S._done === S.i; S.fix(s); if (o.each) o.each(S, dt); let p = null; for (const k in L) { const [dx, dz, idle] = L[k]; const q = S.who(k, dx || dz ? { ...s, x: s.x + dx, z: s.z + dz } : s, idle); p = p || q; }
  const P = S.M._goal(s, { r: o.r ?? (s.space ? 2.0 : 3), foot: true, disc: !p }); if (!P || !p || S.G.state.uiOpen) return false; const i = S._talk = S.i; S.M._hideCps(); S.M.objective = ''; S.scene(val(lines, S), () => { if (o.ask) S.M._ask({ ...say1(val(o.ask, S)), onPick: (id) => { o.ask.pick?.(S, id); const r = val(o.ask.then, S)?.[id]; if (r) S.scene(r, () => { S._done = i; }); else S._done = i; } }); else S._done = i; }); return false;
} });
const say1 = (a) => ({ who: NAMES[a.who] || a.who, text: a.text, options: a.options });
/** A conversation that starts by itself (phone, or whoever is present). */
export const talk = (lines, o = {}) => ({ ...o, enter(S) { o.enter?.(S); S._ok = false; const go = () => S.scene(val(lines, S), () => { const a = val(o.ask, S); if (a) S.M._ask({ ...say1(a), onPick: (id) => { a.pick?.(S, id); const r = a.then?.[id]; if (r) S.scene(r, () => { S._ok = true; }); else S._ok = true; } }); else S._ok = true; }); if (o.wait) S.M._later2(o.wait, () => { if (!S.over) go(); }); else go(); }, tick: (S) => S._ok });
/** Black, then people and things are somewhere else. */
export const cut = (fn, o = {}) => ({ enter(S) { S._ok = false; S.M._fadeTo(() => fn?.(S), { ...o, title: val(o.title, S), then: () => { S._ok = true; } }); }, tick: (S) => S._ok });
/** Look at things: points [{ at, label, ev | say, fn }]; all of them, in any order, unless o.need. */
export const search = (points, obj, o = {}) => ({ ...o, enter(S) { S._pts = val(points, S).map((p) => ({ ...p })); o.enter?.(S); }, tick(S, dt) {
  const L = S._pts, M = S.M, G = S.G, left = L.filter((p) => !p.ok), need = o.need || L.length, n = L.length - left.length; o.each?.(S, dt); if (Panel.now || S._busy || G.state.uiOpen) return false; if (n >= need) return true; M.objective = `${val(obj, S)} · ${n}/${need}`; let b = null, bd = 1e9; const q = M._ppos();
  left.forEach((p, i) => { S.fix(p.at); const d = hyp(p.at.x - q.x, p.at.z - q.z); if (d < bd) { bd = d; b = p; } if (i < 5 && S.here(p.at, 1e9)) M._cp(i + 1, p.at.x, p.at.z, '#2de2e6', p.at.space ? 0.45 : 0.9, p.at.y || 0); }); for (let i = left.length; i < 6; i++) { const g = M.cpPool[i + 1]; if (g) g.visible = false; }
  const on = M._goal(b.at, { r: b.at.space ? 1.1 : 1.9, foot: true, disc: !S.here(b.at, 1e9) }); if (on) { M.wantsG = G.time.t; G.hud?.prompt?.(M._k('usar'), b.label); if (G.input.action('interact')) { G.input.consume('interact'); b.ok = true; G.audio?.play?.('pickup', { volume: 0.5 }); const fin = () => { S._busy = false; b.fn?.(S); if (b.say) S.say(b.say); }; if (b.ev) { S._busy = true; evidence(G, val(b.ev, S), fin); } else fin(); } } return false;
} });
/** Puts a piece of evidence in front of him. */
export const show = (e, o = {}) => ({ ...o, enter(S) { S._ok = false; o.enter?.(S); S.M._later2(0.3, () => { if (!S.over) evidence(S.G, val(e, S), () => { S._ok = true; }); }); }, tick: (S) => S._ok });
/** A question. then: { id: lines } */
export const ask = (a) => ({ enter(S) { S._ok = false; S.M._ask({ ...say1(val(a, S)), onPick: (id) => { a.pick?.(S, id); const r = a.then?.[id]; if (r) S.scene(r, () => { S._ok = true; }); else S._ok = true; } }); }, tick: (S) => S._ok });
/** Lose whoever follows him. */
export const escape = (types, o = {}) => ({ music: 1, ...o, enter(S) { S.chase.length = 0; S._far = 0; for (const t of types) S.dark(t, o.near || 45, o.far || 110); S.music('sr_persecucion'); o.enter?.(S); }, tick(S, dt) {
  const M = S.M, p = M._ppos(), L = S.chase.filter((c) => M._vehOk(c)), d = L.reduce((a, c) => Math.min(a, M._dist(c.position, p)), 999); M._arrowTargets = L; M.objective = d < 150 ? `${val(o.obj, S) || 'Pierde a los {coches negros}'} · ${Math.round(d)} m` : 'Aguanta: {te están perdiendo}'; M.target = null; S._far = d > 150 || !L.length ? S._far + dt : Math.max(0, S._far - dt); if (S.t > 75) S._far += dt * 0.35; return S._far > 4.5 && S.t > 6;
}, leave(S) { for (const c of S.chase) S.M._tail(c, false); S.chase.length = 0; S.music(null); o.leave?.(S); } });
/** Armed men at points around a place. o.waves: [[dx, dz, weapon], ...][] */
export const fight = (spot, waves, obj, o = {}) => ({ ...o, enter(S) { S._w = -1; S._foes = []; S.gun(); S.music('sr_persecucion'); o.enter?.(S); }, tick(S, dt) {
  const s = val(spot, S), M = S.M, live = S._foes.filter((g) => g.alive && !g.removed); o.each?.(S, dt); if (!S.here(s, 120)) { M.objective = `Vuelve: {${NAMES[o.who] || 'te necesitan'}}`; M.target = s; if ((S._far = (S._far || 0) + dt) > 14) S.fail(o.gone || 'Te has alejado demasiado'); return false; } S._far = 0;
  if (!live.length && S._w < waves.length) { S._w++; const w = waves[S._w]; if (!w) return true; for (const [dx, dz, g, h] of w) { const q = s.space ? { x: s.x + dx, z: s.z + dz, y: s.y } : S.at(s.x + dx, s.z + dz, 14, 0.7), p = M._spawnPed(q.x, q.z, { ...SEG(g || 'pistol'), y: q.y, health: h || 85 }); if (p) { p.arrowY = 2.4; M._hostile(p); S._foes.push(p); S.peds.push(p); } } if (S._w && o.cry) S.say(o.cry[S._w - 1] || []); }
  const n = S._foes.filter((g) => g.alive && !g.removed); M._arrowTargets = n; M.target = n[0]?.position || null; M.objective = `${val(obj, S)} · quedan ${n.length}`; return false;
}, leave(S) { S.M._arrowTargets = null; S.music(null); o.leave?.(S); } });
/** Follow a car that keeps its own way, without being noticed. o: { type, color, from, via: [spots], name } */
export const tail = (o) => ({ ...o, enter(S) {
  const pts = val(o.route, S); let R = []; for (let i = 1; i < pts.length; i++) { const L = streets(S.G, pts[i - 1], pts[i]); R = R.concat(i > 1 ? L.slice(1) : L); } const a = R[0], b = R[1], v = S.M._spawnVeh(o.type || 'sedan', a.x, a.z, Math.atan2(b.x - a.x, b.z - a.z), { driver: 'script', color: o.color || '#2b3a4a', locked: true }); if (v) { v.arrowY = 2.6; rail(S.G, v, R, (c) => { const p = S.M._ppos(), d = hyp(p.x - c.position.x, p.z - c.position.z); return d > 120 ? 9 : 14.5; }); } S._car = v; S.veh.target = v; S._sus = 0; S._lost = 0; S.music('sr_tension', 0.7);
}, tick(S, dt) {
  const M = S.M, v = S._car, p = M._ppos(); if (!v || v.removed || v.exploded) { S.fail('Ya no hay a quién seguir'); return false; } v.health = Math.max(v.health, 500); const d = hyp(p.x - v.position.x, p.z - v.position.z); M.target = v.position; M._goldTarget = v; S._sus = clamp(S._sus + (d < 15 ? 0.34 : d < 24 ? 0.1 : -0.12) * dt, 0, 1); S._lost = d > 170 ? S._lost + dt : Math.max(0, S._lost - dt * 2);
  M.objective = d > 130 ? `Se aleja: {acércate} · ${Math.round(d)} m` : d < 24 ? `Demasiado cerca: {deja distancia} · ${M._bar(S._sus, 6)}` : `${val(o.obj, S)} · ${Math.round(d)} m`; if (S._sus >= 1) { S.fail('Te ha visto por el retrovisor'); return false; } if (S._lost > 14) { S.fail('Lo has perdido entre el tráfico'); return false; } return v.done;
}, leave(S) { S.M._goldTarget = null; S.music(null); if (S._car) { S._car.autopilot = null; S._car.driver = null; S._car.ai.mode = 'park'; } } });
/** Guards on their rounds: points to reach or things to take without being seen. wrap = another step. rounds: [[ [x, z], ... ], ...] relative to o.at */
export const sneak = (wrap, o) => ({ ...wrap, ...o.step, enter(S) {
  const s = val(o.at, S); S._al = S._al0 = 0; S._g = val(o.rounds, S).map((L, i) => { const pts = L.map(([x, z]) => (s.space ? { x: s.x + x, z: s.z + z, y: s.y } : S.at(s.x + x, s.z + z, 10, 0.7))), p = S.M._spawnPed(pts[0].x, pts[0].z, { arch: 'guard', y: pts[0].y, health: 90, persistent: true }); if (!p) return null; S.peds.push(p); let k = 1 % pts.length, w = 0; p.controller = (a, dt = 1 / 60) => { const q = pts[k]; if (w > 0) { w -= dt; a.ai.move = null; return; } if (hyp(q.x - a.position.x, q.z - a.position.z) < 0.9) { k = (k + 1) % pts.length; w = 1.4 + i * 0.3; return; } a.ai.move = { x: q.x, z: q.z, speed: 1.25 }; a.ai.aim = null; }; return p; }).filter(Boolean); S.music('sr_tension', 0.7); wrap.enter?.(S);
}, tick(S, dt) {
  const K = S.G.story2?.kit, P = S.G.player, W = S.G.world, R = o.range || 12; let see = 0; S._g.forEach((g, i) => { if (!g.alive || g.removed) { K?.cone(i, null); return; } const dx = P.position.x - g.position.x, dz = P.position.z - g.position.z, d = hyp(dx, dz), a = Math.abs(wrapAngle(Math.atan2(dx, dz) - g.heading)); let on = d < R && a < 0.66 && Math.abs(P.position.y - g.position.y) < 3; if (on) { const f = V3(g.position.x, g.position.y + 1.5, g.position.z), v = V3(P.position.x, P.position.y + 1.1, P.position.z).sub(f), l = v.length(), h = W.raycast?.(f, v.normalize(), l); if (h && h.dist < l - 0.5) on = false; } if (on) see = Math.max(see, 1.15 - d / R); K?.cone(i, g.position, g.heading, R, on ? '#ff3048' : S._al > 0.3 ? '#ffd23f' : '#3ddc84'); });
  S._al = clamp(S._al + (see ? (0.35 + see) * dt * (P.vehicle ? 1.6 : 1) : -0.22 * dt), 0, 1); if (S._al >= 1) { S.fail(o.caught || 'Te han visto'); return false; } const r = wrap.tick.call(wrap, S, dt); if (S._al > 0.05 && !Panel.now) S.M.objective += ` · Alerta ${S.M._bar(S._al, 6)}`; return r;
}, leave(S) { for (let i = 0; i < 6; i++) S.G.story2?.kit?.cone(i, null); for (const g of S._g) S.M._drop(g); S.music(null); wrap.leave?.(S); } });

// ---- a recording that has to be tuned: keep the needle on the voice while the band drifts
export const tune = (title, lines, o = {}) => ({ enter(S) {
  S._ok = false; const G = S.G; let x = 0.15, k = 0, n = 0, aim = 0.62, t = 0; const W = 640, H = 190;
  const P = S._p = new Panel(G, `<div class="pie" style="font-size:22px"><b>${esc(title)}</b></div><canvas width="${W}" height="${H}" style="width:min(640px,90vw);background:#071013;border:1px solid #e9b44c55;border-radius:10px"></canvas><div class="pie" id="sr-voz" style="min-height:54px;max-width:640px;text-align:center"></div><div class="pie"><button data-k="left">◀</button> mueve el dial hasta oír la voz y mantenlo ahí <button data-k="right">▶</button></div>`, (c) => { if (c === 'left') x = clamp(x - 0.022, 0, 1); else if (c === 'right') x = clamp(x + 0.022, 0, 1); }, { tick: (dt) => {
    const In = G.input, hx = In?.padRaw?.axes?.[0] || 0; if (Math.abs(hx) > 0.2) x = clamp(x + hx * dt * 0.35, 0, 1); t += dt; aim = 0.5 + 0.33 * Math.sin(t * 0.33 + n * 1.9); const q = clamp(1 - Math.abs(x - aim) / 0.1, 0, 1); k = clamp(k + (q > 0.25 ? dt * (0.1 + q * 0.16) : -dt * 0.05), 0, 1);
    const c = P.el.querySelector('canvas').getContext('2d'); c.fillStyle = '#071013'; c.fillRect(0, 0, W, H); c.strokeStyle = '#3c6a70'; c.beginPath(); for (let i = 0; i <= W; i += 3) { const u = i / W, a = Math.exp(-(((u - aim) / 0.05) ** 2)), y = H * 0.45 + (Math.sin(i * 0.33 + t * 21) * 46 * Math.abs(Math.sin(i * 0.05 + t * 3)) * a + (Math.random() - 0.5) * 20 * (1 - a * 0.7)) * (0.35 + q * 0.65); i ? c.lineTo(i, y) : c.moveTo(i, y); } c.stroke(); c.fillStyle = q > 0.25 ? '#3ddc84' : '#f2402f'; c.fillRect(x * W - 1.5, 10, 3, H - 46); c.fillStyle = '#ffffff22'; c.fillRect(20, H - 22, W - 40, 8); c.fillStyle = '#e9b44c'; c.fillRect(20, H - 22, (W - 40) * k, 8);
    const i = Math.min(lines.length - 1, Math.floor(k * lines.length)), l = lines[i]; if (k > 0.03) P.el.querySelector('#sr-voz').innerHTML = `<b>${esc(NAMES[l[0]] || l[0])}</b>: ${esc(q > 0.25 ? l[1] : l[1].replace(/[a-záéíóúñ]{3,}/gi, (m, j) => (j % 3 ? '····' : m)))}`; if (i > n) { n = i; G.audio?.play?.('tick', { volume: 0.4 }); } if (k >= 1) { P.close(); S._ok = true; }
  } }); o.enter?.(S);
}, tick: (S) => S._ok });
/** A lock with digits. */
export const code = (title, answer, hint, o = {}) => ({ enter(S) {
  S._ok = false; const n = answer.length, d = Array(n).fill(0); let i = 0, miss = 0; const draw = () => { P.el.querySelector('.num').innerHTML = d.map((q, j) => `<div class="${j === i ? 'on' : ''}">${q}</div>`).join(''); };
  const P = new Panel(S.G, `<div class="pie" style="font-size:24px"><b>${esc(title)}</b></div><div class="num"></div><div class="pie" id="sr-pista" style="max-width:600px;text-align:center">${esc(hint)}</div><div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:center"><button data-k="left">◀</button><button data-k="up">▲</button><button data-k="down">▼</button><button data-k="right">▶</button><button data-k="ok">Abrir</button></div>`, (k) => {
    if (/^\d$/.test(k)) { d[i] = +k; i = Math.min(n - 1, i + 1); } else if (k === 'left') i = (i + n - 1) % n; else if (k === 'right') i = (i + 1) % n; else if (k === 'up') d[i] = (d[i] + 1) % 10; else if (k === 'down') d[i] = (d[i] + 9) % 10; else if (k === 'ok') { if (d.join('') === answer) { S.G.audio?.play?.('clunk', { volume: 0.8 }); P.close(); S._ok = true; return; } miss++; S.G.audio?.play?.('fail', { volume: 0.35 }); if (miss > 1) P.el.querySelector('#sr-pista').innerHTML = esc(o.help || hint); } S.G.audio?.play?.('tick', { volume: 0.3 }); draw();
  }); draw();
}, tick: (S) => S._ok });

// ---- through the lens of a camera: first person, near the eye; the picture counts when the subject is in the frame
let VIS = null; const _d = V3(0, 0, 1);
function visor(G, v) { if (v && !VIS) { const e = document.createElement('div'); e.id = 'sr-visor'; e.innerHTML = '<p></p>'; document.body.append(e); VIS = { e }; G.missions._fists(); G.player.setModelVisible?.(false); } if (!v && VIS) { VIS.e.remove(); VIS = null; G.player.setModelVisible?.(true); } if (v) Object.assign(VIS, v); return VIS; }
export const lensMode = (G) => G.cameraRig?.registerMode?.('visor', { when: () => !!VIS, update: (r, dt) => { const p = G.player.position, cp = Math.cos(r.pitch); VIS.fov = damp(VIS.fov || 50, VIS.zoom || 32, 5, dt); r.fov = VIS.fov; _d.set(Math.sin(r.yaw) * cp, -Math.sin(r.pitch), Math.cos(r.yaw) * cp); r._nearT = 0.2; r.position.set(p.x, p.y + 1.66, p.z); G.camera.position.copy(r.position); G.camera.up.set(0, 1, 0); G.camera.lookAt(p.x + _d.x, p.y + 1.66 + _d.y, p.z + _d.z); } });
/** subjects: [{ name, at: {x, y, z} | (S) => it, caption, cone?: rad }]. Each is kept in S.album. spot: where he must stand (if any). */
export const photo = (spot, subjects, obj, o = {}) => ({ ...o, enter(S) { S.album = S.album || []; S._n = 0; S._L = val(subjects, S); o.enter?.(S); }, tick(S, dt) {
  const M = S.M, G = S.G, s = val(spot, S), q = S._L[S._n]; if (!q) return true; o.each?.(S, dt); if (s && !S._in && !M._goal(s, { r: o.r || 2.4, foot: true })) { M.objective = val(obj, S); return false; } if (G.player.vehicle) { visor(G, null); M.objective = 'Baja del vehículo para usar la {cámara}'; return false; }
  if (s && hyp(M._ppos().x - s.x, M._ppos().z - s.z) > (o.leash || 9)) { S._in = false; visor(G, null); return false; } if (!S._in) { S._in = true; M._hideCps(); const a = val(q.at, S), p = G.player.position; if (o.face !== false) { G.cameraRig.yaw = Math.atan2(a.x - p.x, a.z - p.z) + 0.5; G.cameraRig.pitch = 0; } }
  const a = val(q.at, S), p = G.player.position, v = V3(a.x - p.x, (a.y || 0) - p.y - 1.66, a.z - p.z), l = v.length(), e = visor(G, { zoom: q.zoom || clamp(60 - l * 0.1, 14, 42) }), ang = v.normalize().angleTo(_d), ok = ang < (q.cone || Math.max(0.05, VIS.zoom * 0.0042)); e.e.classList.toggle('ok', ok); e.e.firstChild.textContent = ok ? `${G.input?.device === 'touch' ? 'Dispara' : 'Clic o G'} · ${q.name}` : `Busca: ${q.name}`; M.objective = `Fotografía: {${q.name}} · ${S._n}/${S._L.length}`; M.target = a;
  const I = G.input, press = I.action('interact') || I.mouse?.leftPressed || I.action('fire'); if (press) { I.consume?.('interact', 'fire'); if (ok) { const cv = shot(G, G.camera.position.clone(), G.camera.position.clone().add(_d), G.camera.fov); G.audio?.play?.('shutter', { volume: 0.9 }); G.hud?.flash?.('#ffffff'); S.album.push(cv); G.story2?.kit?.card?.(cv, q.caption || q.name, 2600); S._n++; if (q.say) S.say(q.say); } else if ((S._hint = (S._hint || 0) + 1) < 4) G.hud?.help?.('Centra el motivo en el {recuadro}', 2200); } return false;
}, leave(S) { S._in = false; visor(S.G, null); o.leave?.(S); } });
