// SOL ROJO — Puerto Palmera. Bootstrap + game loop (core).
import * as THREE from 'three';
import { Events, makeRng } from './util.js';
import { Input } from './input.js';
import { World } from './world.js';
import { CameraRig } from './camera.js';
import { Player } from './player.js';
import { Vehicles } from './vehicles.js';
import { NPCs } from './npcs.js';
import { Police } from './police.js';
import { Combat } from './combat.js';
import { Missions } from './missions.js';
import { HUD } from './hud.js';
import { Audio } from './audio.js';
import { Gfx } from './gfx.js';
import { Aircraft } from './aircraft.js';
import { Boats } from './boats.js';
import { Physics } from './physics.js';
import { Interiors } from './interiors.js';
import { Club } from './club.js';
import { Shopfronts } from './shopfronts.js';
import { Vida } from './vida.js';
import { Gps } from './gps.js';
import { Story4 } from './story4.js';
import { Campaign } from './campaign.js';
import { Vecinos } from './vecinos.js';
import { Ruta } from './ruta.js';
import { Tuning } from './tuning.js';
import { Workshop } from './workshop.js';
import { Averia } from './averia.js';
import { Surtidor } from './surtidor.js';
import { setup as setupQuality } from './quality.js';
import { Story2 } from './story2.js';
import { Intro } from './intro.js';
import { Net } from './net.js';

const SAVE_KEY = 'solrojo.save.v1';
const SETTINGS_KEY = 'solrojo.settings.v1';

function loadJSON(key) { try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch (e) { return null; } }
function saveJSON(key, v) { try { localStorage.setItem(key, JSON.stringify(v)); } catch (e) {} }

const progress = (pct, text) => {
  const bar = document.getElementById('load-bar');
  const label = document.getElementById('load-text');
  if (bar) bar.style.width = pct + '%';
  if (label && text) label.textContent = text;
};

// ---- WebGL: create the renderer with fallbacks ----
// Some browsers/GPUs refuse the first set of context options (or have WebGL blocked for the
// site after a GPU reset). Try progressively safer options before giving up, and remember a
// failure so the next load starts in a light "safe mode".
const SAFE_KEY = 'solrojo.safemode';
function webglAvailable() {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl') || c.getContext('experimental-webgl'));
  } catch (e) { return false; }
}
function createRenderer(safe) {
  const attempts = [
    { antialias: true, powerPreference: 'high-performance' },
    { antialias: false, powerPreference: 'default' },
    { antialias: false, powerPreference: 'low-power', precision: 'mediump', stencil: false },
  ];
  if (safe) attempts.shift();
  let lastErr = null;
  for (let i = 0; i < attempts.length; i++) {
    try {
      const r = new THREE.WebGLRenderer(attempts[i]);
      r.userData = { fallback: safe || i > 0 };
      return r;
    } catch (e) { lastErr = e; console.warn('[webgl] intento', i + 1, 'fallido:', e.message); }
  }
  const err = new Error((lastErr && lastErr.message) || 'WebGL no disponible');
  err.code = 'NO_WEBGL';
  throw err;
}
function showWebGLHelp(e) {
  const brave = !!navigator.brave;
  const nav = brave ? 'brave' : 'chrome';
  const box = document.createElement('div');
  box.id = 'webgl-help';
  box.style.cssText = 'position:fixed;inset:0;z-index:99;display:flex;align-items:center;justify-content:center;background:rgba(14,27,32,.86);font-family:Barlow,system-ui,sans-serif;color:#fff;padding:16px';
  box.innerHTML = `
    <div style="max-width:620px;background:#12252c;border:2px solid #f2402f;border-radius:14px;padding:24px 28px;box-shadow:0 10px 40px rgba(0,0,0,.5);line-height:1.45">
      <h2 style="margin:0 0 8px;font-family:Anton,Impact,sans-serif;font-weight:400;letter-spacing:1px;font-size:30px;color:#f6efe0">Tu navegador no deja usar los gráficos 3D</h2>
      <p style="margin:0 0 12px;opacity:.85">El juego necesita WebGL y el navegador lo ha bloqueado (${(e && e.message) || 'sin detalles'}). Suele arreglarse así:</p>
      <ol style="margin:0 0 14px 20px;padding:0">
        <li><b>Cierra el navegador del todo</b> (todas las ventanas) y vuelve a abrir el juego. Si la tarjeta gráfica se reinició, el navegador bloquea el 3D hasta que lo reinicias.</li>
        <li>Activa la aceleración gráfica: abre <code style="background:#0006;padding:1px 5px;border-radius:4px">${nav}://settings/system</code>, enciende <b>«Usar aceleración gráfica cuando esté disponible»</b> y pulsa <b>Reiniciar</b>.</li>
        <li>Si sigue igual, abre <code style="background:#0006;padding:1px 5px;border-radius:4px">${nav}://flags/#ignore-gpu-blocklist</code>, ponlo en <b>Enabled</b> y reinicia.</li>
        <li>Puedes comprobarlo en <code style="background:#0006;padding:1px 5px;border-radius:4px">${nav}://gpu</code>: «WebGL» debe decir <i>Hardware accelerated</i>.</li>
      </ol>
      <button id="webgl-retry" style="font:600 18px 'Barlow Condensed',sans-serif;letter-spacing:.5px;padding:10px 18px;border:0;border-radius:8px;cursor:pointer;color:#fff;background:#f2402f">Reintentar en modo ligero</button>
    </div>`;
  document.body.appendChild(box);
  box.querySelector('#webgl-retry').onclick = () => {
    try { sessionStorage.setItem(SAFE_KEY, '1'); } catch (err) {}
    location.reload();
  };
}

async function boot(hotData) {
  let safe = false;
  try { safe = sessionStorage.getItem(SAFE_KEY) === '1'; } catch (e) {}
  if (!webglAvailable()) {
    const err = new Error('Error creating WebGL context.'); err.code = 'NO_WEBGL'; throw err;
  }
  const renderer = createRenderer(safe);
  if (renderer.userData.fallback) safe = true;
  // GPU reset while playing: let three.js restore the context, and if it can't, offer a reload in safe mode
  renderer.domElement.addEventListener('webglcontextlost', (ev) => {
    ev.preventDefault();
    try { sessionStorage.setItem(SAFE_KEY, '1'); } catch (err) {}
    console.warn('[webgl] contexto perdido');
    setTimeout(() => {
      const gl = renderer.getContext();
      if (gl && gl.isContextLost && gl.isContextLost()) showWebGLHelp(new Error('se perdió el contexto gráfico'));
    }, 4000);
  });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  renderer.setSize(innerWidth, innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  document.getElementById('game').appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.1, 2500);

  const G = {
    THREE, scene, camera, renderer,
    settings: Object.assign({ quality: 'high', mouseSens: 1, volume: 0.8, invertY: false }, loadJSON(SETTINGS_KEY) || {}),
    time: { t: 0, dt: 0, hour: 17.5, daySpeed: 1 / 30 },
    state: { phase: 'title', money: 500, mode: 'foot' },
    events: new Events(),
    rng: makeRng(20261219),
    post: null,
  };
  window.G = G; // handy for debugging / tests
  G.simSteps = +(new URLSearchParams(location.search).get('steps') || 1);

  if (safe) { G.settings.quality = 'low'; G.safeMode = true; } // light mode after a WebGL failure (not saved)
  setupQuality(G); renderer.setPixelRatio(G.q.pr); renderer.shadowMap.enabled = G.q.shadows > 0;
  G.renderScale = renderer.getPixelRatio();

  const order = [
    ['input', Input, 'Leyendo controles'],
    ['world', World, 'Construyendo Puerto Palmera'],
    ['gfx', Gfx, 'Puliendo los reflejos'],
    ['cameraRig', CameraRig, 'Ajustando cámara'],
    ['player', Player, 'Despertando a Daniel'],
    ['tuning', Tuning, 'Ajustando válvulas'],
    ['vehicles', Vehicles, 'Llenando las calles de coches'],
    ['aircraft', Aircraft, 'Revisando los motores'],
    ['boats', Boats, 'Soltando amarras'],
    ['physics', Physics, 'Afinando la gravedad'],
    ['npcs', NPCs, 'Sacando a la gente a pasear'],
    ['police', Police, 'Avisando a la policía'],
    ['combat', Combat, 'Cargando armas'],
    ['interiors', Interiors, 'Abriendo las puertas'],
    ['club', Club, 'Encendiendo los neones'],
    ['fronts', Shopfronts, 'Levantando las persianas'],
    ['missions', Missions, 'Escribiendo la historia'],
    ['story2', Story2, 'Atando cabos'],
    ['story4', Story4, 'Subiendo al faro'],
    ['trama', Campaign, 'Abriendo la caja metálica'],
    ['vecinos', Vecinos, 'Preguntando por el barrio'],
    ['ruta', Ruta, 'Cobrando el peaje'],
    ['workshop', Workshop, 'Subiendo el elevador'],
    ['averia', Averia, 'Llenando los extintores'],
    ['surtidor', Surtidor, 'Abriendo la gasolinera'],
    ['net', Net, 'Tendiendo cables'],
    ['intro', Intro, 'Ensayando la entrada'],
    ['gps', Gps, 'Desplegando el mapa'],
    ['hud', HUD, 'Pintando la interfaz'],
    ['audio', Audio, 'Afinando la radio'],
    ['vida', Vida, 'Poniendo el calendario'],
  ];
  // systems added in v2: absent from old saves, so loading or resetting always calls their deserialize({})
  const V2 = ['tuning', 'workshop', 'averia', 'surtidor', 'gfx', 'aircraft', 'interiors', 'club', 'story2', 'vida', 'story4', 'trama', 'vecinos', 'intro'];
  const systems = [];
  for (const [key, Cls] of order) {
    try { G[key] = new Cls(G); systems.push(key); }
    catch (e) { console.error(`[construct ${key}]`, e); G[key] = null; }
  }
  for (let i = 0; i < systems.length; i++) {
    const key = systems[i];
    progress(Math.round((i / systems.length) * 100), order.find((o) => o[0] === key)[2] + '…');
    await new Promise((r) => setTimeout(r, 0));
    try { await G[key].init?.(); }
    catch (e) { console.error(`[init ${key}]`, e); }
  }
  // compile the shaders of the first street frame now (reflections included: they change the car programs), not when play starts
  progress(100, 'Encendiendo las farolas…');
  await new Promise((r) => setTimeout(r, 0));
  try {
    G.world?.update?.(0);
    G.vehicles?._updateEnv?.(10);
    if (G.post?.compile) G.post.compile(); else renderer.compile(scene, camera);
  } catch (e) { console.warn('[warm-up]', e); }
  progress(100, 'Listo');

  // ---- save / load ----
  G.save = () => {
    const data = { v: 1, savedAt: Date.now(), money: G.state.money, hour: G.time.hour };
    for (const key of systems) {
      try { const s = G[key]?.serialize?.(); if (s !== undefined) data[key] = s; } catch (e) { console.error(`[serialize ${key}]`, e); }
    }
    saveJSON(SAVE_KEY, data);
    return data;
  };
  G.load = (data) => {
    if (!data) return false;
    if (typeof data.money === 'number') G.state.money = data.money;
    if (typeof data.hour === 'number') G.time.hour = data.hour;
    for (const key of systems) {
      const part = data[key] ?? (V2.includes(key) ? {} : undefined);
      if (part !== undefined) { try { G[key]?.deserialize?.(part); } catch (e) { console.error(`[deserialize ${key}]`, e); } }
    }
    G.events.emit('game:load', { data });
    return true;
  };
  G.saveSettings = () => saveJSON(SETTINGS_KEY, G.settings);
  G.hasSave = () => !!loadJSON(SAVE_KEY);
  G.loadSaved = () => G.load(loadJSON(SAVE_KEY));
  G.newGame = () => {}; // the old game stays in its place until the new one saves for the first time
  // full reset to a fresh story (the world keeps running behind the title screen, so a previous session's
  // money, weapons, wanted level, story progress and position must be wiped explicitly). hud's "Nueva partida"
  // calls G.newGame() then G.resetGame().
  G.resetGame = () => {
    const step = (name, fn) => { try { fn(); } catch (e) { console.error(`[resetGame ${name}]`, e); } };
    endFlow(true);
    G.state.money = 500;
    G.state.mode = 'foot';
    G.time.hour = 17.5;
    G.time.scale = 1;
    step('interiors', () => G.interiors?.forceExit?.());
    for (const k of V2) step(k, () => G[k]?.deserialize?.({}));
    step('police', () => G.police?.clear?.(true));
    step('missions', () => {
      const M = G.missions; if (!M?.deserialize) return;
      const stats = {}; for (const k of Object.keys(M.data || {})) stats[k] = 0;
      M.deserialize({ storyIndex: 0, shells: [], jumps: [], raceBest: null, deliveryBest: 0, stats });
    });
    step('combat', () => G.combat?.deserialize?.({ weapons: { pistol: { clip: 12, ammo: 12 } }, current: 'fist', takenPickups: [] }));
    step('player', () => {
      const sp = G.world?.spawn || { x: 0, z: 0, heading: 0 }, P = G.player;
      if (!P) return;
      P.respawn?.(sp.x, sp.z);
      P.deserialize?.({ x: sp.x, z: sp.z, heading: Number.isFinite(sp.heading) ? sp.heading : 0, health: 100, armor: 0 });
      P.invuln = 0;
    });
    step('audio', () => G.audio?.deserialize?.({ station: 0 }));
    step('camera', () => G.cameraRig?.snapBehind?.());
    G.events.emit('game:new', {});
  };

  // live reload of the artifact keeps progress
  window.claude?.hot?.snapshot?.(() => { try { return G.save(); } catch (e) { return {}; } });
  if (hotData && hotData.v) G.load(hotData);

  // ---- phase machine ----
  // Pausing from a cutscene remembers it, so 'Reanudar' (which asks for 'playing') returns to the cutscene.
  let resumeTo = null;
  G.setPhase = (p) => {
    const prev = G.state.phase;
    if ((p === 'paused' || p === 'map') && (prev === 'cutscene' || prev === 'playing')) resumeTo = prev;
    else if (p === 'playing' && (prev === 'paused' || prev === 'map') && resumeTo === 'cutscene') {
      const M = G.missions;
      if (M?.cut || M?._seq || G.intro?.active) p = 'cutscene';
    }
    if (p !== 'paused' && p !== 'map') resumeTo = null;
    if (prev === p) return;
    G.state.phase = p;
    document.body.dataset.phase = p;
    G.events.emit('phase', { phase: p, prev });
    if (p === 'playing' || (p === 'cutscene' && (prev === 'paused' || prev === 'map'))) G.input.lock?.();
    else if (p === 'paused' || p === 'map' || p === 'title') G.input.unlock?.();
    if (p === 'title') endFlow(true);
  };
  document.body.dataset.phase = G.state.phase;

  // ---- auto-pause: lost pointer lock (Esc in Chrome is swallowed by the lock), window blur, hidden tab ----
  // (disabled under automation so headless playtests are not paused by focus changes; tests may set G.autoPause)
  G.autoPause = !navigator.webdriver;
  let autoPausedAt = -1;
  const autoPause = (why) => {
    const ph = G.state.phase;
    if (ph !== 'playing' && ph !== 'cutscene') return;
    if (G.state.uiOpen) return;
    G.setPhase('paused');
    autoPausedAt = performance.now();
    G.events.emit('autopause', { why });
  };
  G.events.on('input:lock', (e) => { if (!e.locked && G.autoPause) autoPause('lock'); });
  addEventListener('blur', () => { if (G.autoPause) autoPause('blur'); });
  document.addEventListener('visibilitychange', () => { if (document.hidden && G.autoPause) autoPause('hidden'); });

  // ---- full-screen fade (own DOM layer under the HUD so the big message stays readable over black) ----
  const fadeEl = document.createElement('div');
  fadeEl.id = 'sr-fade';
  fadeEl.style.cssText = 'position:fixed;inset:0;z-index:4;pointer-events:none;opacity:0;display:none;background:#000;' +
    'flex-direction:column;align-items:center;justify-content:center;text-align:center;color:#fff';
  fadeEl.innerHTML = '<div class="w" style="display:flex;flex-direction:column;align-items:center;transition:opacity .45s ease">' +
    '<div class="k" style="font:600 clamp(13px,1.3vw,17px)/1 \'Barlow Condensed\',\'Arial Narrow\',sans-serif;letter-spacing:.42em;color:#e9b44c;opacity:.95;margin-bottom:1.2vh"></div>' +
    '<div class="t" style="font:400 clamp(34px,5.2vw,72px)/1 Anton,Impact,sans-serif;letter-spacing:.06em;text-shadow:0 2px 0 #0e1b20"></div>' +
    '<div class="r" style="width:min(320px,30vw);height:3px;margin:1.6vh 0;background:linear-gradient(90deg,transparent,#f2402f,#e9b44c,transparent)"></div>' +
    '<div class="s" style="font:600 clamp(15px,1.6vw,22px)/1.3 Barlow,\'Barlow Condensed\',sans-serif;color:#f6efe0;opacity:.9"></div></div>';
  document.body.appendChild(fadeEl);
  const fade = { v: 0, to: 0, speed: 1, card: 0 };
  const setCard = (kicker, title, sub) => {
    fadeEl.querySelector('.k').textContent = kicker || '';
    fadeEl.querySelector('.t').textContent = title || '';
    fadeEl.querySelector('.s').textContent = sub || '';
    fadeEl.querySelector('.r').style.display = title ? '' : 'none';
    fadeEl.querySelector('.w').style.opacity = '1';
  };
  // G.fade(to 0..1, seconds)
  G.fade = (to, sec = 0.5) => { fade.to = Math.max(0, Math.min(1, to)); fade.speed = sec > 0 ? 1 / sec : 1e9; };
  const updateFade = (dt) => {
    if (fade.v === fade.to && !fade.dirty) return;
    fade.dirty = false;
    const d = fade.to - fade.v, st = fade.speed * dt;
    fade.v = Math.abs(d) <= st ? fade.to : fade.v + Math.sign(d) * st;
    fadeEl.style.display = fade.v > 0.001 ? 'flex' : 'none';
    fadeEl.style.opacity = fade.v.toFixed(3);
  };

  // ---- death / arrest flow: slow-motion beat + desaturated death cam, fade to black, respawn, location card,
  // fade back in. Timed in simulated time (respects ?steps and never runs while paused). ----
  const respawnAt = (place, fallback) => (G.world?.places?.[place]) || fallback || G.world?.spawn || { x: 0, z: 0 };
  const flow = { kind: null, t: 0, stage: 0, slow: 1, inT: 0 };
  const FLOW = { slowIn: 0.35, slowHold: 1.9, slowOut: 2.7, fadeOut: 3.5, black: 4.15, release: 5.2 };
  function endFlow(hard) {
    flow.kind = null; flow.stage = 0; flow.slow = 1; flow.t = 0;
    if (hard) { fade.v = 0; fade.to = 0; fade.dirty = true; flow.inT = 0; setCard(); updateFade(0); }
  }
  const startFlow = (kind) => {
    const M = G.missions;
    // a death during a cutscene / scripted sequence must end it (missions also does this on the event)
    if (M?.cut) { M.cut = null; G.hud?.clearSubtitles?.(); }
    G.cameraRig?.clearCinematic?.();
    flow.kind = kind; flow.t = 0; flow.stage = 0; flow.slow = 1; flow.inT = 0;
    G.setPhase(kind === 'busted' ? 'busted' : 'dead');
    if (kind === 'busted') G.hud?.bigMessage?.('ARRESTADO', `${(G.missions?.storyIndex ?? 0) > (G.missions?.story?.findIndex?.((m) => m.id === 'quiroga') ?? 99) ? 'El sargento Pardo' : 'El subinspector Cobos'} te suelta tras una "donación" · −$250`, 4200);
    else G.hud?.bigMessage?.('HAS CAÍDO', 'Te despiertas en el Hospital San Rafael · −$100', 4200);
    G.audio?.play?.('fail');
  };
  const canStartFlow = () => !flow.kind && !['title', 'dead', 'busted'].includes(G.state.phase);
  G.events.on('player:died', () => { if (canStartFlow()) startFlow('died'); });
  G.events.on('player:busted', () => { if (canStartFlow()) startFlow('busted'); });
  const flowStep = (dt) => {
    if (!flow.kind) return;
    const f = flow, T = FLOW;
    f.t += dt;
    // time-scale curve: quick drop into slow motion, hold, ease back before the fade
    if (f.t < T.slowIn) f.slow = 1 - 0.72 * (f.t / T.slowIn);
    else if (f.t < T.slowHold) f.slow = 0.28;
    else if (f.t < T.slowOut) f.slow = 0.28 + 0.72 * ((f.t - T.slowHold) / (T.slowOut - T.slowHold));
    else f.slow = 1;
    if (f.stage === 0 && f.t >= T.fadeOut) { f.stage = 1; G.fade(1, T.black - T.fadeOut - 0.05); }
    if (f.stage === 1 && f.t >= T.black) {
      f.stage = 2;
      fade.v = 1; fade.to = 1; fade.dirty = true;
      const busted = f.kind === 'busted';
      const fine = busted ? 250 : 100;
      G.state.money = Math.max(0, G.state.money - fine);
      G.police?.clear?.();
      const p = respawnAt(busted ? 'policeStation' : 'hospital');
      G.player?.respawn?.(p.x, p.z);
      if (G.player && Number.isFinite(p.heading)) G.player.heading = p.heading;
      const h = Math.floor(G.time.hour), m = Math.floor((G.time.hour % 1) * 60);
      setCard(String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0') + ' · PUERTO PALMERA',
        p.name || (busted ? 'Comisaría Central' : 'Hospital San Rafael'),
        busted ? `Fianza y "donaciones" · −$${fine}` : `Factura del hospital · −$${fine}`);
    }
    if (f.stage === 2 && f.t >= T.release) {
      const kind = f.kind;
      endFlow(false);
      flow.inT = 1.5;               // card stays a moment, then the picture fades back in
      G.setPhase('playing');
      G.cameraRig?.snapBehind?.();
      // after the phase switch, so follow-up messages (e.g. "ENCARGO FALLIDO") are not cleared by it
      G.events.emit('player:respawned', { reason: kind === 'busted' ? 'busted' : 'died' });
    }
  };
  // fade-in after a respawn (runs in any phase, real frame time)
  const fadeInStep = (dt) => {
    if (flow.inT <= 0) return;
    flow.inT -= dt;
    if (flow.inT <= 1.25) fadeEl.querySelector('.w').style.opacity = '0';   // card goes first (follow-up big messages)
    if (flow.inT <= 1.1 && fade.to !== 0) G.fade(0, 1.1);
    if (flow.inT <= 0) { flow.inT = 0; setTimeout(() => { if (!flow.kind && fade.v === 0) setCard(); }, 50); }
  };
  // failsafe: a dead player in a live phase with no death flow running (e.g. an event was missed)
  let deadIdle = 0;
  const failsafe = (dt) => {
    const ph = G.state.phase, P = G.player;
    if (!flow.kind && P && P.alive === false && (ph === 'playing' || ph === 'cutscene')) {
      deadIdle += dt;
      if (deadIdle > 0.75) { deadIdle = 0; G.events.emit('player:died', { source: 'failsafe' }); if (!flow.kind) startFlow('died'); }
    } else deadIdle = 0;
  };
  G.deathFlow = flow;

  // ---- resolution: base pixel ratio per quality + adaptive scaling (G.renderScale) ----
  const dpr = devicePixelRatio || 1;
  let prMax = G.q.pr, prMin = G.q.prMin; void dpr;
  G.renderScale = prMax;
  renderer.setPixelRatio(G.renderScale);
  // automation renders at ~1-3 fps by design: never downscale screenshots there
  G.dynamicResolution = G.settings.dynRes !== false && !navigator.webdriver && G.simSteps <= 1;
  const applyScale = (pr) => {
    pr = Math.round(Math.max(prMin, Math.min(prMax, pr)) * 100) / 100;
    if (pr === G.renderScale) return;
    G.renderScale = pr;
    renderer.setPixelRatio(pr);
    renderer.setSize(innerWidth, innerHeight);
    G.post?.setSize?.(innerWidth, innerHeight);
    G.events.emit('renderscale', { scale: pr });
  };
  G.setRenderScale = applyScale;
  G.refreshScale = () => { prMax = G.q.pr; prMin = G.q.prMin; G.dynamicResolution = G.settings.dynRes !== false && !navigator.webdriver && G.simSteps <= 1; applyScale(prMax); };
  const dyn = { acc: 0, n: 0, cool: 3 };
  const dynStep = (raw) => {
    if (!G.dynamicResolution) return;
    const ph = G.state.phase;
    if (ph === 'paused' || ph === 'map' || ph === 'title' || document.hidden) { dyn.acc = 0; dyn.n = 0; return; }
    if (raw > 0.25) return;                      // a hitch (tab switch, GC) is not a trend
    dyn.acc += raw; dyn.n++;
    if (dyn.acc < 2) return;
    const fps = dyn.n / dyn.acc;
    dyn.acc = 0; dyn.n = 0;
    if (dyn.cool > 0) { dyn.cool--; return; }   // let shaders warm up after load / a change
    // still slow at the smallest picture: say once what can be done about it
    dyn.slow = fps < 24 && G.renderScale <= prMin + 0.01 ? (dyn.slow || 0) + 1 : 0; if (dyn.slow === 6 && !G.settings.slowTold) { G.settings.slowTold = 1; G.saveSettings?.(); G.hud?.notify?.('¿Va lento? En Ajustes, Gráficos, prueba «Ordenador antiguo»', 7000); }
    const goal = G.q.fps ? G.q.fps * 0.85 : 50;
    if (fps < goal && G.renderScale > prMin) { applyScale(G.renderScale - (fps < 35 ? 0.15 : 0.1)); dyn.cool = 1; }
    else if (fps > (G.q.fps ? G.q.fps * 0.95 : 58) && G.renderScale < prMax) applyScale(G.renderScale + 0.05);
  };

  // ---- resize ----
  const onResize = () => {
    renderer.setSize(innerWidth, innerHeight);
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    G.post?.setSize?.(innerWidth, innerHeight);
  };
  addEventListener('resize', onResize);

  // ---- loop ----
  const clock = new THREE.Clock();
  const simOrder = ['world', 'player', 'vehicles', 'tuning', 'aircraft', 'boats', 'physics', 'npcs', 'police', 'combat', 'interiors', 'club', 'fronts', 'missions', 'story2', 'vida', 'story4', 'vecinos', 'surtidor', 'averia', 'ruta', 'workshop', 'intro'];
  const alwaysOrder = ['net', 'cameraRig', 'gfx', 'hud', 'gps', 'audio'];
  let fpsAcc = 0, fpsN = 0;
  G.fps = 60;
  G.time.scale = 1;          // gameplay time scale (other modules may set it, e.g. the weapon wheel)
  G.time.realDt = 0;
  let lastFrame = 0;
  // nobody is left in the dark: a fade whose scene was cut short opens by itself
  let darkT = 0;
  const openEyes = (dt) => {
    const M = G.missions, ov = M?._ov, dark = fade.to > 0.02 || ov && +ov.style.opacity > 0.02;
    if (!dark || G.state.phase !== 'playing' || M?._seq || M?.cut || G.deathFlow?.kind || G.interiors?.busy || G.intro?.active) { darkT = 0; return; }
    if ((darkT += dt) > 2) { darkT = 0; G.fade(0, 0.6); M?._fade?.(0, 0.6); }
  };
  const frame = (now) => {
    requestAnimationFrame(frame);
    if (G.q.fps && now) { if (now - lastFrame < 1000 / G.q.fps - 2) return; lastFrame = now; } // frame limiter: a steady 30 beats a shaky 40
    const raw = clock.getDelta();
    const dt = Math.min(raw, 0.05);
    fpsAcc += raw; fpsN++;
    if (fpsAcc > 0.5) { G.fps = Math.round(fpsN / fpsAcc); fpsAcc = 0; fpsN = 0; }
    dynStep(raw);
    G.time.realDt = dt;
    G.time.dt = dt;
    openEyes(dt);
    try { G.input?.update(); } catch (e) { console.error('[update input]', e); }
    // global keys (an Esc that both released the pointer lock and reached the page must not un-pause again)
    const ph0 = G.state.phase;
    if (G.input?.action('pause') && performance.now() - autoPausedAt > 350) {
      if (ph0 === 'playing' || ph0 === 'cutscene') G.setPhase('paused');
      else if (ph0 === 'paused' || ph0 === 'map') G.setPhase('playing');
    }
    if (G.input?.action('map') && !G.state.uiOpen) {
      if (ph0 === 'playing') G.setPhase('map');
      else if (ph0 === 'map') G.setPhase('playing');
    }
    const phase = G.state.phase;
    const sim = phase === 'playing' || phase === 'cutscene' || phase === 'dead' || phase === 'busted';
    if (sim) {
      // G.simSteps > 1 (URL ?steps=N) runs several fixed sim steps per rendered frame (test/fast-forward).
      // Input is sampled once per rendered frame: the first sub-step sees this frame's presses, later ones
      // see none (no double-fires), and camera/hud/audio below still get the frame's presses and mouse-look.
      const steps = Math.max(1, G.simSteps | 0);
      for (let i = 0; i < steps; i++) {
        if (i === 1) G.input?.mute?.(true);
        const ext = Number.isFinite(G.time.scale) ? Math.max(0, Math.min(2, G.time.scale)) : 1;
        const sdt = dt * ext * flow.slow;
        G.time.dt = sdt;
        G.time.t += sdt;
        G.time.hour = (G.time.hour + sdt * G.time.daySpeed) % 24;
        for (const key of simOrder) {
          const s = G[key];
          if (!s) continue;
          try { s.update?.(sdt); } catch (e) { reportOnce(key, e); }
        }
        try { flowStep(dt); failsafe(dt); } catch (e) { reportOnce('flow', e); }
        if (!['playing', 'cutscene', 'dead', 'busted'].includes(G.state.phase)) break;
      }
      G.input?.mute?.(false);
      G.time.dt = dt * flow.slow;
    } else if (phase === 'title') {
      // keep the world alive behind the title screen (sky, water)
      try { G.world?.update?.(dt * 0.5); } catch (e) { reportOnce('world', e); }
    }
    const fsteps = sim ? Math.max(1, G.simSteps | 0) : 1;
    try { fadeInStep(dt * fsteps); updateFade(dt * fsteps); } catch (e) { reportOnce('fade', e); }
    for (const key of alwaysOrder) {
      const s = G[key];
      if (!s) continue;
      try { s.update?.(dt); } catch (e) { reportOnce(key, e); }
    }
    try {
      if (G.post?.render) G.post.render();
      else renderer.render(scene, camera);
    } catch (e) { reportOnce('render', e); }
  };
  const reported = new Map();
  function reportOnce(key, e) {
    const k = key + ':' + (e && e.message);
    const n = (reported.get(k) || 0) + 1;
    reported.set(k, n);
    if (n === 1 || n === 100) console.error(`[update ${key}]`, e);
  }
  document.getElementById('loading')?.classList.add('done');
  G.events.emit('ready', {});
  frame();
}

// ---- instalación como app (PWA) ----
// Registra el service worker (solo en https o localhost; en entornos que lo
// bloquean simplemente se ignora) y muestra un botón "Instalar" en la pantalla
// de título y en la pausa cuando el navegador lo permite.
function setupInstall() {
  const secure = location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1';
  if (secure && 'serviceWorker' in navigator) {
    addEventListener('load', () => {
      try { navigator.serviceWorker.register('sw.js').catch(() => {}); } catch (e) {}
    });
  }
  const standalone = matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches || navigator.standalone;
  if (standalone) return;
  let deferred = null;
  const btn = document.createElement('button');
  btn.id = 'install-app';
  btn.type = 'button';
  btn.textContent = 'Instalar juego';
  btn.hidden = true;
  btn.style.cssText = 'position:fixed;right:16px;top:16px;z-index:60;min-height:44px;padding:10px 18px;border:0;border-radius:999px;' +
    'background:#f2402f;color:#fff;font:700 16px "Barlow Condensed",system-ui,sans-serif;' +
    'letter-spacing:.04em;box-shadow:0 4px 18px #0007;cursor:pointer';
  const sync = () => { btn.hidden = !deferred || !['title', 'paused'].includes(document.body.dataset.phase); };
  new MutationObserver(sync).observe(document.body, { attributes: true, attributeFilter: ['data-phase'] });
  addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e; sync(); });
  addEventListener('appinstalled', () => { deferred = null; sync(); });
  btn.addEventListener('click', async (e) => {
    e.stopPropagation();
    if (!deferred) return;
    deferred.prompt();
    try { await deferred.userChoice; } catch (err) {}
    deferred = null; sync();
  });
  document.body.appendChild(btn);
}
try { setupInstall(); } catch (e) { console.warn('[install]', e); }

const start = (d) => boot(d || {}).catch((e) => {
  console.error('[boot]', e);
  const t = document.getElementById('load-text');
  if (t) t.textContent = 'Error al cargar: ' + e.message;
  if (e && (e.code === 'NO_WEBGL' || /webgl/i.test(e.message || ''))) {
    try { sessionStorage.setItem(SAFE_KEY, '1'); } catch (err) {}
    showWebGLHelp(e);
  }
});
if (window.claude?.hot?.ready) window.claude.hot.ready(start);
else start(window.claude?.hot?.data ?? {});
